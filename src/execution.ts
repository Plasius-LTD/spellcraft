import { createSchema, field } from "@plasius/schema";

/** Authored policy; declarations are registered by the trusted host, never a model. */
export interface SpellcraftDeclaration {
  readonly type: "spellcraftDeclaration"; readonly version: "1.0.0";
  readonly spellId: string; readonly effectId: string; readonly targetKind: "self" | "entity" | "point";
  readonly reserve: { readonly base: number; readonly masteryDiscount: number; readonly minimumCost: number; readonly minimumReserve: number; readonly floor: number };
  readonly range: { readonly base: number; readonly memory: number; readonly power: number; readonly maximum: number };
  readonly duration: { readonly base: number; readonly concurrency: number; readonly maximum: number };
  readonly chaos: { readonly overdrawFactor: number; readonly maximum: number };
  readonly mastery: { readonly gain: number; readonly maximum: number };
  readonly readiness: { readonly memory: number; readonly power: number; readonly concurrency: number };
}
/** The authenticated host resolves this state; clients cannot assert their own authority. */
export interface SpellcraftCaster {
  readonly actorId: string; readonly revision: number; readonly focusEpoch: number;
  readonly reserve: number; readonly chaos: number; readonly mastery: number;
  readonly memory: number; readonly power: number; readonly concurrency: number;
  readonly knownSpellIds: readonly string[];
}
/** Target visibility and distance are observations from the host world. */
export interface SpellcraftTarget { readonly targetId: string; readonly kind: "self" | "entity" | "point"; readonly distance: number; readonly visible: boolean }
export interface SpellcraftCastRequest {
  readonly type: "spellcraftCast"; readonly version: "1.0.0"; readonly decisionId: string;
  readonly featureFlagEnabled: boolean; readonly capabilityAllowed: boolean; readonly cancelled: boolean; readonly spellId: string; readonly targetId: string;
  readonly expectedRevision: number; readonly expectedFocusEpoch: number; readonly caster: SpellcraftCaster; readonly targets: readonly SpellcraftTarget[];
}
export interface SpellcraftParameters { readonly cost: number; readonly range: number; readonly seconds: number }
export type SpellcraftRejection = "invalid-request" | "disabled" | "not-authorized" | "cancelled" | "unknown-spell" | "not-learned" | "stale-revision" | "stale-focus" | "readiness" | "unknown-target" | "target-kind" | "target-range" | "target-hidden" | "counter-exhausted" | "invalid-proposal" | "stale-state";
export interface SpellcraftAdmission { readonly featureFlagEnabled: boolean; readonly capabilityAllowed: boolean; readonly cancelled: boolean }
export interface SpellcraftRejected { readonly status: "rejected"; readonly reason: SpellcraftRejection }
export interface SpellcraftProposal extends SpellcraftParameters { readonly status: "admitted"; readonly decisionId: string; readonly actorId: string; readonly spellId: string; readonly effectId: string; readonly targetId: string; readonly unstable: boolean }
export interface SpellcraftCommitted { readonly status: "committed"; readonly caster: SpellcraftCaster; readonly effect: { readonly effectId: string; readonly targetId: string; readonly range: number; readonly seconds: number; readonly unstable: boolean }; readonly cost: number }
/** Host/shard allocation policy, independent of casting permission or MCC balance. */
export interface SpellcraftEngineLimits { readonly maxDeclarations: number; readonly maxKnownSpellIds: number; readonly maxTargets: number }

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> => record(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const id = () => field.string().min(1).max(64).validator((v) => /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/.test(v));
const number = (min = 0, max = 10000) => field.number().validator((v) => Number.isFinite(v) && v >= min && v <= max);
const integer = (min = 0, max = Number.MAX_SAFE_INTEGER) => field.number().validator((v) => Number.isSafeInteger(v) && v >= min && v <= max);
const mcc = () => integer(1, 20);
// Both parsing entry points enforce the copied instance bounds before this schema.
const casterFields = { actorId: id(), revision: integer(), focusEpoch: integer(), reserve: number(-1e6, 1e6), chaos: number(), mastery: integer(0, 10000), memory: mcc(), power: mcc(), concurrency: mcc(), knownSpellIds: field.array(id()).validator((v) => Array.isArray(v) && new Set(v).size === v.length) };
const targetFields = { targetId: id(), kind: field.string().enum(["self", "entity", "point"]), distance: number(0, 1e6), visible: field.boolean() };
const declarationFields = {
  spellId: id(), effectId: id(), targetKind: field.string().enum(["self", "entity", "point"]),
  reserve: field.object({ base: number(), masteryDiscount: number(), minimumCost: number(), minimumReserve: number(-1e6, 1e6), floor: number(-1e6, 0) }),
  range: field.object({ base: number(), memory: number(), power: number(), maximum: number(0, 1e6) }),
  duration: field.object({ base: number(), concurrency: number(), maximum: number(0, 3600) }),
  chaos: field.object({ overdrawFactor: number(0, 100), maximum: number() }), mastery: field.object({ gain: integer(0, 10000), maximum: integer(0, 10000) }),
  readiness: field.object({ memory: mcc(), power: mcc(), concurrency: mcc() }),
};
const options = { version: "1.0.0", identity: "exact" as const, unknownFields: "reject" as const };
const declarationSchema = createSchema(declarationFields, "spellcraftDeclaration", options);
const requestFields = { decisionId: id(), featureFlagEnabled: field.boolean(), capabilityAllowed: field.boolean(), cancelled: field.boolean(), spellId: id(), targetId: id(), expectedRevision: integer(), expectedFocusEpoch: integer(), caster: field.object(casterFields), targets: field.array(field.object(targetFields)) };
// Shared contracts never change when another engine is constructed. Instance
// count guards remain authoritative; this is only the intrinsic schema budget.
const boundedOptions = { ...options, strictValidationLimits: { maxNodes: 65536 + 6 * 4096 + 128, maxDepth: 256 } };
const requestSchema = createSchema(requestFields, "spellcraftCast", boundedOptions);
const casterSchema = createSchema({ caster: field.object(casterFields) }, "spellcraftCasterCheck", boundedOptions);
const statsSchema = createSchema({ memory: mcc(), power: mcc(), concurrency: mcc(), mastery: integer(0, 10000) }, "spellcraftStatsCheck", options);
const declarationKeys = ["type", "version", ...Object.keys(declarationFields)];
const requestKeys = ["type", "version", ...Object.keys(requestFields)];
function configuredLimits(raw: unknown): SpellcraftEngineLimits {
  if (raw === undefined) return Object.freeze({ maxDeclarations: 256, maxKnownSpellIds: 256, maxTargets: 256 });
  const keys = ["maxDeclarations", "maxKnownSpellIds", "maxTargets"];
  try {
    if (!record(raw) || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))
      || Reflect.ownKeys(raw).length !== keys.length) throw new TypeError();
    const descriptors = Object.getOwnPropertyDescriptors(raw);
    if (keys.some((key) => !descriptors[key]?.enumerable || !Object.hasOwn(descriptors[key]!, "value"))) throw new TypeError();
    const p = Object.fromEntries(keys.map((key) => [key, descriptors[key]!.value])) as unknown as SpellcraftEngineLimits;
    if (!keys.every((key) => Number.isSafeInteger(p[key as keyof SpellcraftEngineLimits]) && p[key as keyof SpellcraftEngineLimits] > 0)
      || p.maxDeclarations > 65536 || p.maxKnownSpellIds > 65536 || p.maxTargets > 4096) throw new TypeError();
    return Object.freeze(p);
  } catch {
    throw new TypeError("invalid-spellcraft-limits");
  }
}
const ownData = (raw: object, key: string): unknown => Object.getOwnPropertyDescriptor(raw, key)?.value;
function boundedArray(raw: unknown, maximum: number): raw is unknown[] {
  if (!Array.isArray(raw)) return false;
  const length = ownData(raw, "length");
  return typeof length === "number" && Number.isSafeInteger(length) && length >= 0 && length <= maximum;
}
function validCasterShape(raw: unknown, maxKnownSpellIds: number) { return exact(raw, Object.keys(casterFields)) && boundedArray(ownData(raw, "knownSpellIds"), maxKnownSpellIds); }
function createParsers(limits: SpellcraftEngineLimits) {
  function parseCaster(raw: unknown): SpellcraftCaster | null {
    try {
      if (!validCasterShape(raw, limits.maxKnownSpellIds)) return null;
      const result = casterSchema.validate({ caster: raw });
      if (!result.valid) return null;
      const parsed = (result.value as unknown as { caster: SpellcraftCaster }).caster;
      return parsed.knownSpellIds.length <= limits.maxKnownSpellIds ? parsed : null;
    } catch { return null; }
  }
  function parseRequest(raw: unknown): SpellcraftCastRequest | null {
    try {
      if (!exact(raw, requestKeys) || ownData(raw, "type") !== "spellcraftCast" || ownData(raw, "version") !== "1.0.0" || !validCasterShape(ownData(raw, "caster"), limits.maxKnownSpellIds) || !boundedArray(ownData(raw, "targets"), limits.maxTargets)) return null;
      const result = requestSchema.validate(raw);
      if (!result.valid) return null;
      const parsed = result.value as unknown as SpellcraftCastRequest;
      if (parsed.caster.knownSpellIds.length > limits.maxKnownSpellIds || parsed.targets.length > limits.maxTargets) return null;
      return new Set(parsed.targets.map((t) => t.targetId)).size === parsed.targets.length ? parsed : null;
    } catch { return null; }
  }
  return { parseCaster, parseRequest };
}
const rejected = (reason: SpellcraftRejection): SpellcraftRejected => Object.freeze({ status: "rejected", reason });
const copyCaster = (caster: SpellcraftCaster): SpellcraftCaster => Object.freeze({ ...caster, knownSpellIds: Object.freeze([...caster.knownSpellIds]) });

/** Validate a bounded authored registry and expose deterministic learned casting. */
export function createSpellcraftEngine(rawDeclarations: readonly unknown[], rawLimits?: SpellcraftEngineLimits) {
  const limits = configuredLimits(rawLimits);
  const declarations = new Map<string, SpellcraftDeclaration>();
  if (!Array.isArray(rawDeclarations) || rawDeclarations.length === 0 || rawDeclarations.length > limits.maxDeclarations) throw new TypeError("invalid-spell-declaration");
  for (const raw of rawDeclarations) {
    if (!exact(raw, declarationKeys) || raw.type !== "spellcraftDeclaration" || raw.version !== "1.0.0") throw new TypeError("invalid-spell-declaration");
    const groups = { reserve: ["base", "masteryDiscount", "minimumCost", "minimumReserve", "floor"], range: ["base", "memory", "power", "maximum"], duration: ["base", "concurrency", "maximum"], chaos: ["overdrawFactor", "maximum"], mastery: ["gain", "maximum"], readiness: ["memory", "power", "concurrency"] };
    if (Object.entries(groups).some(([key, keys]) => !exact(raw[key], keys))) throw new TypeError("invalid-spell-declaration");
    const result = declarationSchema.validate(raw);if (!result.valid) throw new TypeError("invalid-spell-declaration");
    const d = result.value as unknown as SpellcraftDeclaration;
    if (declarations.has(d.spellId) || d.reserve.floor > d.reserve.minimumReserve || d.reserve.minimumCost > d.reserve.base) throw new TypeError("invalid-spell-declaration");
    declarations.set(d.spellId, Object.freeze({ ...d, reserve: Object.freeze({ ...d.reserve }), range: Object.freeze({ ...d.range }), duration: Object.freeze({ ...d.duration }), chaos: Object.freeze({ ...d.chaos }), mastery: Object.freeze({ ...d.mastery }), readiness: Object.freeze({ ...d.readiness }) }));
  }
  const { parseCaster, parseRequest } = createParsers(limits);
  const proposals = new WeakMap<object, { caster: SpellcraftCaster; next: SpellcraftCaster }>();
  function describe(spellId: string, raw: unknown): SpellcraftParameters | null {
    const d = declarations.get(spellId);if (!d || !record(raw)) return null;
    const result = statsSchema.validate({ memory: raw.memory, power: raw.power, concurrency: raw.concurrency, mastery: raw.mastery });if (!result.valid) return null;
    const stats = result.value as unknown as Pick<SpellcraftCaster, "memory" | "power" | "concurrency" | "mastery">;
    return Object.freeze({ cost: Math.max(d.reserve.minimumCost, d.reserve.base - stats.mastery * d.reserve.masteryDiscount), range: Math.min(d.range.maximum, d.range.base + stats.memory * d.range.memory + stats.power * d.range.power), seconds: Math.min(d.duration.maximum, d.duration.base + stats.concurrency * d.duration.concurrency) });
  }
  function evaluate(raw: unknown): SpellcraftProposal | SpellcraftRejected {
    const r = parseRequest(raw);if (!r) return rejected("invalid-request");
    if (!r.featureFlagEnabled) return rejected("disabled");if (!r.capabilityAllowed) return rejected("not-authorized");if (r.cancelled) return rejected("cancelled");
    const d = declarations.get(r.spellId);if (!d) return rejected("unknown-spell");
    const c = r.caster;if (!c.knownSpellIds.includes(r.spellId)) return rejected("not-learned");
    if (c.revision !== r.expectedRevision) return rejected("stale-revision");if (c.focusEpoch !== r.expectedFocusEpoch) return rejected("stale-focus");
    if (!Number.isSafeInteger(c.revision + 1)) return rejected("counter-exhausted");
    if (c.reserve <= d.reserve.minimumReserve || c.reserve < d.reserve.floor || c.memory < d.readiness.memory || c.power < d.readiness.power || c.concurrency < d.readiness.concurrency) return rejected("readiness");
    if (c.mastery > d.mastery.maximum || c.chaos > d.chaos.maximum) return rejected("invalid-request");
    const target = r.targets.find((t) => t.targetId === r.targetId);if (!target) return rejected("unknown-target");
    if (target.kind !== d.targetKind || target.kind === "self" && (target.targetId !== c.actorId || target.distance !== 0)) return rejected("target-kind");
    const parameters = describe(r.spellId, c)!;
    if (target.distance > parameters.range) return rejected("target-range");if (!target.visible) return rejected("target-hidden");
    const reserve = Math.max(d.reserve.floor, c.reserve - parameters.cost), unstable = reserve < 0;
    const next = copyCaster({ ...c, revision: c.revision + 1, reserve, chaos: unstable ? Math.min(d.chaos.maximum, c.chaos + Math.abs(reserve) * d.chaos.overdrawFactor) : c.chaos, mastery: Math.min(d.mastery.maximum, c.mastery + d.mastery.gain) });
    const proposal: SpellcraftProposal = Object.freeze({ status: "admitted", decisionId: r.decisionId, actorId: c.actorId, spellId: r.spellId, effectId: d.effectId, targetId: target.targetId, ...parameters, unstable });
    proposals.set(proposal, { caster: copyCaster(c), next });return proposal;
  }
  /** Consume a minted proposal once; the host commits the returned state/effect atomically. */
  function commit(proposal: unknown, rawCaster: unknown, admission: SpellcraftAdmission): SpellcraftCommitted | SpellcraftRejected {
    const admitted = record(proposal) ? proposals.get(proposal) : undefined;if (!admitted) return rejected("invalid-proposal");
    proposals.delete(proposal as object);
    if (!exact(admission, ["featureFlagEnabled", "capabilityAllowed", "cancelled"]) || typeof admission.featureFlagEnabled !== "boolean" || typeof admission.capabilityAllowed !== "boolean" || typeof admission.cancelled !== "boolean") return rejected("invalid-request");
    if (!admission.featureFlagEnabled) return rejected("disabled");if (!admission.capabilityAllowed) return rejected("not-authorized");if (admission.cancelled) return rejected("cancelled");
    const current = parseCaster(rawCaster);if (!current) return rejected("invalid-request");
    const before = admitted.caster;
    if (current.actorId !== before.actorId || current.revision !== before.revision || current.focusEpoch !== before.focusEpoch || ["reserve", "chaos", "mastery", "memory", "power", "concurrency"].some((k) => current[k as keyof SpellcraftCaster] !== before[k as keyof SpellcraftCaster]) || current.knownSpellIds.length !== before.knownSpellIds.length) return rejected("stale-state");
    const knownBefore = new Set(before.knownSpellIds);
    if (!current.knownSpellIds.every((key) => knownBefore.has(key))) return rejected("stale-state");
    const p = proposal as SpellcraftProposal;
    return Object.freeze({ status: "committed", caster: admitted.next, cost: p.cost, effect: Object.freeze({ effectId: p.effectId, targetId: p.targetId, range: p.range, seconds: p.seconds, unstable: p.unstable }) });
  }
  return Object.freeze({ describe, evaluate, commit });
}
