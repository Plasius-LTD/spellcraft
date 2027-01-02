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
function validImpact(event: SpellImpact, targetId: string): boolean {
  const effect = event?.cast?.effect;
  return !!effect &&
    event.cast.status === "committed" &&
    effect.targetId === targetId &&
    validId(effect.effectId) &&
    Number.isFinite(effect.seconds) &&
    effect.seconds >= 0 &&
    effect.seconds <= 3600 &&
    bounded(event.sequence) &&
    bounded(event.atMs) &&
    ["hit", "miss", "blocked"].includes(event.contact);
}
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
  if (!validImpact(event, state.targetId))
    return reject("invalid");
  const effect = event.cast.effect;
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

// A small host-owned phase witness. This is not a hydrology or heat-transfer
// solver: the host supplies finite surface water and authored rates.
const MAX_WATER_UNITS = 1_000_000_000;
const MAX_WATER_PHASE_RATE = 1_000_000;
const MAX_FREEZE_MS = 3_600_000;

export interface SpellWaterPhaseProfile {
  readonly freezeId: string;
  readonly thawId: string;
  /** Integer water units converted to ice in a cooling simulation millisecond. */
  readonly freezeUnitsPerMs: number;
  /** Integer ice units returned to liquid in an uncooled simulation millisecond. */
  readonly thawUnitsPerMs: number;
}
export interface SpellWaterPhaseState {
  readonly targetId: string;
  readonly atMs: number;
  readonly sequence: number;
  readonly liquidWaterUnits: number;
  readonly iceWaterUnits: number;
  readonly freezeMs: number;
}
export interface SpellWaterImpactResult {
  readonly state: SpellWaterPhaseState;
  /** Cooling and warming indicate lifecycle changes, not immediate full conversion. */
  readonly outcome: "invalid" | "stale" | "unaffected" | "cooling" | "warming";
}

function validateWaterPhase(profile: SpellWaterPhaseProfile, state: SpellWaterPhaseState): void {
  if (
    !validId(profile.freezeId) ||
    !validId(profile.thawId) ||
    profile.freezeId === profile.thawId ||
    !bounded(profile.freezeUnitsPerMs, MAX_WATER_PHASE_RATE) ||
    !profile.freezeUnitsPerMs ||
    !bounded(profile.thawUnitsPerMs, MAX_WATER_PHASE_RATE) ||
    !profile.thawUnitsPerMs
  )
    throw new RangeError("Invalid spell water phase profile");
  if (
    !validId(state.targetId) ||
    !bounded(state.atMs) ||
    !bounded(state.sequence) ||
    !bounded(state.liquidWaterUnits, MAX_WATER_UNITS) ||
    !bounded(state.iceWaterUnits, MAX_WATER_UNITS) ||
    state.liquidWaterUnits + state.iceWaterUnits > MAX_WATER_UNITS ||
    !bounded(state.freezeMs, MAX_FREEZE_MS) ||
    (!state.liquidWaterUnits && !state.iceWaterUnits && state.freezeMs)
  )
    throw new RangeError("Invalid spell water phase state");
}

/** Convert finite water between liquid and ice on the absolute host simulation clock.
 * Exact integer quantities survive tick partitioning, recovery and replica replay.
 */
export function advanceSpellWaterPhase(
  profile: SpellWaterPhaseProfile,
  state: SpellWaterPhaseState,
  atMs: number,
): SpellWaterPhaseState {
  validateWaterPhase(profile, state);
  if (!bounded(atMs) || atMs < state.atMs)
    throw new RangeError("Invalid spell water phase clock");
  const elapsed = atMs - state.atMs;
  const coolingMs = Math.min(elapsed, state.freezeMs);
  const frozen = Math.min(state.liquidWaterUnits, coolingMs * profile.freezeUnitsPerMs);
  const ice = state.iceWaterUnits + frozen;
  // Clamp elapsed before multiplication even after an arbitrarily long recovery.
  const thawingMs = Math.min(elapsed - coolingMs, Math.ceil(ice / profile.thawUnitsPerMs));
  const thawed = Math.min(ice, thawingMs * profile.thawUnitsPerMs);
  return Object.freeze({
    targetId: state.targetId,
    sequence: state.sequence,
    atMs,
    liquidWaterUnits: state.liquidWaterUnits - frozen + thawed,
    iceWaterUnits: ice - thawed,
    freezeMs: state.freezeMs - coolingMs,
  });
}

/** Start or end a finite cooling phase only from a trusted committed impact.
 * The host owns contact, event sequence, admission, world revision and persistence.
 */
export function resolveSpellWaterImpact(
  profile: SpellWaterPhaseProfile,
  state: SpellWaterPhaseState,
  event: SpellImpact,
): SpellWaterImpactResult {
  const current = advanceSpellWaterPhase(profile, state, state.atMs);
  const reject = (outcome: "invalid" | "stale") =>
    Object.freeze({ outcome, state: current });
  if (!validImpact(event, state.targetId)) return reject("invalid");
  if (event.sequence <= current.sequence || event.atMs !== current.atMs)
    return reject("stale");
  const effect = event.cast.effect;
  let freezeMs = current.freezeMs;
  if (event.contact === "hit") {
    if (effect.effectId === profile.thawId) freezeMs = 0;
    else if (effect.effectId === profile.freezeId && current.liquidWaterUnits && !freezeMs)
      freezeMs = Math.floor(effect.seconds * 1000);
  }
  const outcome =
    freezeMs === current.freezeMs ? "unaffected" : freezeMs ? "cooling" : "warming";
  return Object.freeze({
    outcome,
    state: Object.freeze({ ...current, sequence: event.sequence, freezeMs }),
  });
}
