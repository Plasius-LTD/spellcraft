import {
  createSpellcraftEngine,
  type SpellcraftCastRequest,
  type SpellcraftEngineLimits,
  type SpellcraftDeclaration,
  type SpellcraftProposal,
  type SpellcraftRejected,
} from "./execution.js";

/** Authored forms map ordered slots to registered declarations. No client effects or prices. */
export interface SpellForm {
  readonly declaration: SpellcraftDeclaration;
  readonly layers: readonly {
    readonly principle: string;
    readonly behaviour: string;
    readonly carrier: string;
    readonly control: string;
  }[];
  readonly minimumMastery: number;
  readonly maximumFatigue: number;
}
export interface SpellStudy {
  readonly academyEligible: boolean;
  readonly learned: readonly string[];
  readonly fatigue: number;
}
type Cast = Omit<SpellcraftCastRequest, "spellId">;
const reject = (reason: SpellcraftRejected["reason"]): SpellcraftRejected => ({
  status: "rejected",
  reason,
});
export function validSpellComponentId(key: unknown): key is string {
  return (
    typeof key === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,63}$/.test(key)
  );
}
function signature(parts: readonly string[]) {
  if (
    !Array.isArray(parts) ||
    !parts.length ||
    parts.length > 64 ||
    !parts.every(validSpellComponentId)
  )
    return "";
  return JSON.stringify(parts);
}
export function orderedSpellComponents(layers: SpellForm["layers"]) {
  return layers.flatMap((l) => [l.principle, l.behaviour, l.carrier, l.control]);
}

/** Internal shared compiler registration; package root exposes only the public editors. */
export function compileSpellForms(
  forms: readonly SpellForm[],
  limits?: SpellcraftEngineLimits,
) {
  const engine = createSpellcraftEngine(
    forms.map((f) => f.declaration),
    limits,
  );
  const registry = new Map<
    string,
    { spellId: string; minimumMastery: number; maximumFatigue: number }
  >();
  for (const { declaration, layers, minimumMastery, maximumFatigue } of forms) {
    if (
      !Array.isArray(layers) ||
      layers.length > 16 ||
      !Number.isSafeInteger(minimumMastery) ||
      minimumMastery < 0 ||
      !Number.isFinite(maximumFatigue) ||
      maximumFatigue < 0
    )
      throw Error("Invalid form");
    const key = signature(
      orderedSpellComponents(layers),
    );
    if (!key || registry.has(key))
      throw Error("Invalid or ambiguous composition");
    registry.set(key, {
      spellId: declaration.spellId,
      minimumMastery,
      maximumFatigue,
    });
  }
  return { engine, registry };
}
export function createSpellComposer(forms: readonly SpellForm[], limits?: SpellcraftEngineLimits) {
  const { engine, registry } = compileSpellForms(forms, limits);
  const tickets = new WeakMap<SpellcraftProposal, string>();
  function evaluate(study: SpellStudy, parts: readonly string[], cast: Cast) {
    const form = registry.get(signature(parts));
    if (!form) return reject("unknown-spell");
    if (study.academyEligible !== true) return reject("not-authorized");
    if (
      !Array.isArray(study.learned) ||
      study.learned.length > 1024 ||
      parts.some((part) => !study.learned.includes(part))
    )
      return reject("not-learned");
    if (
      !Number.isFinite(study.fatigue) ||
      study.fatigue < 0 ||
      study.fatigue > form.maximumFatigue ||
      cast.caster.mastery < form.minimumMastery
    )
      return reject("readiness");
    return engine.evaluate({ ...cast, spellId: form.spellId });
  }
  function preview(study: SpellStudy, parts: readonly string[], cast: Cast) {
    const proposal = evaluate(study, parts, cast);
    if (proposal.status === "admitted") tickets.set(proposal, signature(parts));
    return proposal;
  }
  function confirm(
    proposal: SpellcraftProposal | SpellcraftRejected,
    study: SpellStudy,
    parts: readonly string[],
    cast: Cast,
  ) {
    if (proposal.status !== "admitted") return reject("invalid-proposal");
    const original = tickets.get(proposal);
    tickets.delete(proposal);
    if (
      !original ||
      original !== signature(parts) ||
      proposal.targetId !== cast.targetId ||
      proposal.decisionId !== cast.decisionId
    )
      return reject("invalid-proposal");
    const fresh = evaluate(study, parts, cast);
    if (fresh.status !== "admitted") return fresh;
    return engine.commit(proposal, cast.caster, {
      cancelled: cast.cancelled,
      featureFlagEnabled: cast.featureFlagEnabled,
      capabilityAllowed: cast.capabilityAllowed,
    });
  }
  return Object.freeze({ preview, confirm });
}
