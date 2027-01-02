import { validSpellComponentId as id } from "./composition.js";

interface ReceiptBase {
  readonly type: "spellbookAuthorityReceipt";
  readonly version: "1.0.0";
  readonly receiptId: string;
  readonly evidenceRef: string;
  readonly actorId: string;
  readonly spellId: string;
  readonly declarationRevision: string;
  readonly expectedActorRevision: number;
  readonly expectedBookRevision: number;
}
type Grant = ReceiptBase & { readonly kind: "grant" };
type Revocation = ReceiptBase & { readonly kind: "revoke"; readonly grantReceiptId: string };
/** World-issued, independently authenticated receipt. Parsing does not authenticate it. */
export type SpellbookAuthorityReceipt = Grant | Revocation;
export interface SpellbookDefinitionRevision {
  readonly spellId: string;
  readonly declarationRevision: string;
}
export interface SpellbookEntry {
  readonly grant: Grant;
  readonly revocation: Revocation | null;
}
export interface SpellbookSnapshot {
  readonly type: "spellbookSnapshot";
  readonly version: "1.0.0";
  readonly actorId: string;
  readonly revision: number;
  readonly entries: readonly SpellbookEntry[];
}
/** Current trusted world facts, independent of optional companion assistance. */
export interface SpellbookContext {
  readonly actorId: string;
  readonly actorRevision: number;
  readonly evolutionIIOrLater: boolean;
  readonly prerequisitesMet: boolean;
  readonly capabilityAllowed: boolean;
  readonly declarationRevision: string;
}
type Failure = "invalid-state" | "invalid-receipt" | "denied" | "conflict" | "stale" | "capacity";
export type SpellbookPreparation = Readonly<{ status: "prepared"; expectedActorRevision: number; expectedBookRevision: number; receipt: SpellbookAuthorityReceipt; next: SpellbookSnapshot }>
  | Readonly<{ status: "duplicate"; receipt: SpellbookAuthorityReceipt }>
  | Readonly<{ status: Failure }>;
const fail = (status: Failure): SpellbookPreparation => Object.freeze({ status });
const count = (raw: unknown): raw is number => typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0;
const same = (a: SpellbookAuthorityReceipt, b: SpellbookAuthorityReceipt) => JSON.stringify(a) === JSON.stringify(b);

function data(raw: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || (Object.getPrototypeOf(raw) !== Object.prototype && Object.getPrototypeOf(raw) !== null)) return null;
  const fields = Object.getOwnPropertyDescriptors(raw);
  if (Reflect.ownKeys(raw).length !== keys.length || keys.some(key => !fields[key]?.enumerable || !Object.hasOwn(fields[key]!, "value"))) return null;
  return Object.fromEntries(keys.map(key => [key, fields[key]!.value]));
}
const commonKeys = ["type", "version", "kind", "receiptId", "evidenceRef", "actorId", "spellId", "declarationRevision", "expectedActorRevision", "expectedBookRevision"];
function receipt(raw: unknown): SpellbookAuthorityReceipt | null {
  if (!raw || typeof raw !== "object") return null;
  const kind: unknown = Object.getOwnPropertyDescriptor(raw, "kind")?.value;
  if (kind !== "grant" && kind !== "revoke") return null;
  const p = data(raw, kind === "grant" ? commonKeys : [...commonKeys, "grantReceiptId"]);
  if (!p || p.type !== "spellbookAuthorityReceipt" || p.version !== "1.0.0" || p.kind !== kind
    || !id(p.receiptId) || !id(p.evidenceRef) || !id(p.actorId) || !id(p.spellId) || !id(p.declarationRevision)
    || !count(p.expectedActorRevision) || !count(p.expectedBookRevision)) return null;
  const base: ReceiptBase = { type: "spellbookAuthorityReceipt", version: "1.0.0", receiptId: p.receiptId, evidenceRef: p.evidenceRef,
    actorId: p.actorId, spellId: p.spellId, declarationRevision: p.declarationRevision, expectedActorRevision: p.expectedActorRevision, expectedBookRevision: p.expectedBookRevision };
  if (kind === "grant") return Object.freeze({ ...base, kind });
  if (!id(p.grantReceiptId) || p.grantReceiptId === p.receiptId) return null;
  return Object.freeze({ ...base, kind, grantReceiptId: p.grantReceiptId });
}
function entries(raw: unknown, maximum: number): unknown[] | null {
  if (!Array.isArray(raw) || Object.getPrototypeOf(raw) !== Array.prototype || raw.length > maximum || Object.getOwnPropertySymbols(raw).length) return null;
  const fields = Object.getOwnPropertyDescriptors(raw), result: unknown[] = [];
  if (Object.keys(fields).length !== raw.length + 1) return null;
  for (let i = 0; i < raw.length; i++) {
    const field = fields[String(i)];
    if (!field?.enumerable || !Object.hasOwn(field, "value")) return null;
    result.push(field.value);
  }
  return result;
}

/**
 * A bounded spellbook DTO/reducer. The host owns authentication, persistence,
 * grant/revoke decisions and the atomic actor/root/receipt transaction.
 */
export function createSpellbook(maxEntries = 256) {
  // Same allocation ceiling as the existing execution-engine learned-set bound.
  if (!count(maxEntries) || maxEntries < 1 || maxEntries > 65536) throw new TypeError("invalid-spellbook-limit");
  const maximumWireBytes = 2048 * maxEntries + 512;
  function restore(raw: unknown): SpellbookSnapshot {
    try {
      let value = raw;
      if (typeof raw === "string") {
        if (raw.length > maximumWireBytes || new TextEncoder().encode(raw).byteLength > maximumWireBytes) throw new TypeError();
        value = JSON.parse(raw);
      }
      const p = data(value, ["type", "version", "actorId", "revision", "entries"]);
      if (!p || p.type !== "spellbookSnapshot" || p.version !== "1.0.0" || !id(p.actorId) || !count(p.revision) || p.revision > maxEntries * 2) throw new TypeError();
      const rawEntries = entries(p.entries, maxEntries);
      if (!rawEntries) throw new TypeError();
      const actorId = p.actorId, revision = p.revision;
      const result: SpellbookEntry[] = [], spellIds = new Set<string>(), receipts = new Set<string>(), revisions = new Map<number, number>();
      function history(r: SpellbookAuthorityReceipt) {
        if (r.actorId !== actorId || receipts.has(r.receiptId) || revisions.has(r.expectedBookRevision) || r.expectedBookRevision >= revision) throw new TypeError();
        receipts.add(r.receiptId); revisions.set(r.expectedBookRevision, r.expectedActorRevision);
      }
      for (const rawEntry of rawEntries) {
        const e = data(rawEntry, ["grant", "revocation"]), grant = receipt(e?.grant);
        if (!e || grant?.kind !== "grant" || spellIds.has(grant.spellId)) throw new TypeError();
        spellIds.add(grant.spellId); history(grant);
        let revocation: Revocation | null = null;
        if (e.revocation !== null) {
          const revoked = receipt(e.revocation);
          if (revoked?.kind !== "revoke" || revoked.grantReceiptId !== grant.receiptId || revoked.spellId !== grant.spellId
            || revoked.declarationRevision !== grant.declarationRevision || revoked.expectedBookRevision <= grant.expectedBookRevision) throw new TypeError();
          history(revoked); revocation = revoked;
        }
        result.push(Object.freeze({ grant, revocation }));
      }
      // Exactly one contiguous book revision for every retained grant/revocation.
      if (revisions.size !== revision) throw new TypeError();
      let previousActorRevision = 0;
      for (let i = 0; i < revision; i++) {
        const actorRevision = revisions.get(i)!;
        if (actorRevision < previousActorRevision) throw new TypeError();
        previousActorRevision = actorRevision;
      }
      result.sort((a, b) => a.grant.expectedBookRevision - b.grant.expectedBookRevision);
      return Object.freeze({ type: "spellbookSnapshot", version: "1.0.0", actorId, revision, entries: Object.freeze(result) });
    } catch { throw new TypeError("invalid-spellbook-snapshot"); }
  }
  function create(actorId: string) { return restore({ type: "spellbookSnapshot", version: "1.0.0", actorId, revision: 0, entries: [] }); }
  function prepare(rawSnapshot: unknown, requestedReceipt: unknown, authenticatedReceipt: unknown, current: SpellbookContext): SpellbookPreparation {
    let snapshot: SpellbookSnapshot;
    try { snapshot = restore(rawSnapshot); } catch { return fail("invalid-state"); }
    let requested: SpellbookAuthorityReceipt | null, verified: SpellbookAuthorityReceipt | null;
    try { requested = receipt(requestedReceipt); verified = receipt(authenticatedReceipt); }
    catch { return fail("invalid-receipt"); }
    if (!requested || !verified) return fail("invalid-receipt");
    if (!same(requested, verified) || !current || current.actorId !== snapshot.actorId || verified.actorId !== snapshot.actorId
      || !count(current.actorRevision)) return fail("denied");
    if (snapshot.entries.some(entry => entry.grant.expectedActorRevision > current.actorRevision
      || (entry.revocation?.expectedActorRevision ?? 0) > current.actorRevision)) return fail("stale");
    // Reconcile an already committed exact receipt without granting again,
    // including a retained grant subsequently revoked. New work rechecks gates.
    for (const entry of snapshot.entries) {
      const prior = [entry.grant, entry.revocation].find(r => r?.receiptId === verified!.receiptId);
      if (prior) return same(prior, verified) ? Object.freeze({ status: "duplicate", receipt: prior }) : fail("conflict");
    }
    if (verified.expectedActorRevision !== current.actorRevision || verified.expectedBookRevision !== snapshot.revision) return fail("stale");
    const existing = snapshot.entries.find(entry => entry.grant.spellId === verified!.spellId);
    let nextEntries: SpellbookEntry[];
    if (verified.kind === "grant") {
      if (current.capabilityAllowed !== true || current.evolutionIIOrLater !== true || current.prerequisitesMet !== true) return fail("denied");
      if (current.declarationRevision !== verified.declarationRevision) return fail("stale");
      if (existing) return fail("conflict"); // No implicit version upgrade/regrant.
      if (snapshot.entries.length >= maxEntries) return fail("capacity");
      nextEntries = [...snapshot.entries, { grant: verified, revocation: null }];
    } else {
      if (!existing || existing.revocation || existing.grant.receiptId !== verified.grantReceiptId
        || existing.grant.declarationRevision !== verified.declarationRevision) return fail("conflict");
      // A separately authenticated withdrawal must not be blocked by lost learning eligibility.
      const withdrawal = verified;
      nextEntries = snapshot.entries.map(entry => entry === existing ? { ...entry, revocation: withdrawal } : entry);
    }
    const next = restore({ ...snapshot, revision: snapshot.revision + 1, entries: nextEntries });
    return Object.freeze({ status: "prepared", expectedActorRevision: verified.expectedActorRevision,
      expectedBookRevision: snapshot.revision, receipt: verified, next });
  }
  /** Supply the committed snapshot and current authenticated declaration registry,
   * never an uncommitted candidate or an old client catalogue. */
  function knownSpellIds(rawSnapshot: unknown, currentDefinitions: readonly SpellbookDefinitionRevision[]): readonly string[] {
    const snapshot = restore(rawSnapshot);
    const definitions = entries(currentDefinitions, 65536);
    if (!definitions) throw new TypeError("invalid-spellbook-definitions");
    const revisions = new Map<string, string>();
    for (const raw of definitions) {
      const definition = data(raw, ["spellId", "declarationRevision"]);
      if (!definition || !id(definition.spellId) || !id(definition.declarationRevision) || revisions.has(definition.spellId))
        throw new TypeError("invalid-spellbook-definitions");
      revisions.set(definition.spellId, definition.declarationRevision);
    }
    return Object.freeze(snapshot.entries.filter(entry => entry.revocation === null
      && revisions.get(entry.grant.spellId) === entry.grant.declarationRevision).map(entry => entry.grant.spellId).sort());
  }
  return Object.freeze({ create, restore, prepare, knownSpellIds });
}
