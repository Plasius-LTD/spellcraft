import type { SpellcraftCommitted } from "./execution.js";

export interface SpellMaterialProfile {
  readonly heatId: string;
  readonly quenchId: string;
  /** Integer health units consumed per burning simulation millisecond. */
  readonly damagePerMs: number;
}
export interface SpellMaterialState {
  readonly targetId: string;
  readonly atMs: number;
  readonly sequence: number;
  readonly health: number;
  readonly fuelMs: number;
  readonly burnMs: number;
}
export interface SpellImpact {
  /** Durable target-local event number assigned once by the authoritative host. */
  readonly sequence: number;
  readonly atMs: number;
  readonly contact: "hit" | "blocked" | "miss";
  readonly cast: SpellcraftCommitted;
}
export interface SpellImpactResult {
  readonly state: SpellMaterialState;
  readonly outcome: "invalid" | "stale" | "unaffected" | "ignited" | "quenched";
}
const bounded = (x: number, limit = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(x) && x >= 0 && x <= limit;
const validId = (id: string) =>
  typeof id === "string" &&
  id.length <= 64 &&
  /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(id);
function validate(profile: SpellMaterialProfile, s: SpellMaterialState) {
  if (
    !validId(profile.heatId) ||
    !validId(profile.quenchId) ||
    profile.heatId === profile.quenchId ||
    !bounded(profile.damagePerMs, 1e6) ||
    !profile.damagePerMs
  )
    throw new RangeError("Invalid spell material profile");
  if (
    !validId(s.targetId) ||
    !bounded(s.atMs) ||
    !bounded(s.sequence) ||
    !bounded(s.health) ||
    !bounded(s.fuelMs) ||
    !bounded(s.burnMs, 3600000) ||
    s.burnMs > s.fuelMs ||
    (!s.health && s.burnMs)
  )
    throw new RangeError("Invalid spell material state");
}
/** Absolute simulation clock. Independent of visual/audio updates and time partitioning. */
export function advanceSpellMaterial(
  profile: SpellMaterialProfile,
  state: SpellMaterialState,
  atMs: number,
): SpellMaterialState {
  validate(profile, state);
  if (!bounded(atMs) || atMs < state.atMs)
    throw new RangeError("Invalid spell material clock");
  const elapsed = Math.min(
    atMs - state.atMs,
    state.burnMs,
    Math.ceil(state.health / profile.damagePerMs),
  );
  const health = Math.max(0, state.health - elapsed * profile.damagePerMs);
  return Object.freeze({
    targetId: state.targetId,
    sequence: state.sequence,
    atMs,
    health,
    fuelMs: state.fuelMs - elapsed,
    burnMs: health ? state.burnMs - elapsed : 0,
  });
}
/** Apply only a trusted host settlement at the already advanced target clock. */
export function resolveSpellImpact(
  profile: SpellMaterialProfile,
  state: SpellMaterialState,
  event: SpellImpact,
): SpellImpactResult {
  const current = advanceSpellMaterial(profile, state, state.atMs);
  const reject = (outcome: "invalid" | "stale") =>
    Object.freeze({ outcome, state: current });
  const effect = event?.cast?.effect;
  if (
    !effect ||
    event.cast.status !== "committed" ||
    effect.targetId !== state.targetId ||
    !validId(effect.effectId) ||
    !Number.isFinite(effect.seconds) ||
    effect.seconds < 0 ||
    effect.seconds > 3600 ||
    !bounded(event.sequence) ||
    !bounded(event.atMs) ||
    !["hit", "miss", "blocked"].includes(event.contact)
  )
    return reject("invalid");
  if (event.sequence <= current.sequence || event.atMs !== current.atMs)
    return reject("stale");
  let burnMs = current.burnMs;
  if (event.contact === "hit") {
    if (effect.effectId === profile.quenchId) burnMs = 0;
    else if (effect.effectId === profile.heatId && current.health && !burnMs)
      burnMs = Math.min(current.fuelMs, Math.floor(effect.seconds * 1000));
  }
  const outcome =
    burnMs === current.burnMs ? "unaffected" : burnMs ? "ignited" : "quenched";
  return Object.freeze({
    outcome,
    state: Object.freeze({ ...current, sequence: event.sequence, burnMs }),
  });
}
