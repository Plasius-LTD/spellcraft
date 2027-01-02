import { it, expect } from "vitest";
import {
  advanceSpellWaterPhase,
  resolveSpellWaterImpact,
  createSpellcraftEngine,
  type SpellcraftDeclaration,
  type SpellcraftCaster,
  type SpellImpact,
  type SpellWaterPhaseProfile,
  type SpellWaterPhaseState,
} from "../src/index.js";

const definition = (effectId: string): SpellcraftDeclaration => ({
  type: "spellcraftDeclaration",
  version: "1.0.0",
  spellId: "thermal-mark",
  effectId,
  targetKind: "entity",
  reserve: {
    base: 31,
    masteryDiscount: 2,
    minimumCost: 14,
    minimumReserve: -40,
    floor: -45,
  },
  range: { base: 9, memory: 4, power: 2, maximum: 1000 },
  duration: { base: 3, concurrency: 1, maximum: 60 },
  chaos: { overdrawFactor: 0.36, maximum: 100 },
  mastery: { gain: 1, maximum: 9 },
  readiness: { memory: 1, power: 1, concurrency: 1 },
});
const admission = {
  featureFlagEnabled: true,
  capabilityAllowed: true,
  cancelled: false,
};
const caster: SpellcraftCaster = {
  actorId: "traveller",
  revision: 0,
  focusEpoch: 1,
  reserve: 100,
  chaos: 0,
  mastery: 0,
  memory: 1,
  power: 1,
  concurrency: 1,
  knownSpellIds: ["thermal-mark"],
};
function cast(effectId = "cold", targetId = "wet-plot") {
  const engine = createSpellcraftEngine([definition(effectId)]);
  const proposal = engine.evaluate({
    type: "spellcraftCast",
    version: "1.0.0",
    decisionId: "one",
    ...admission,
    spellId: "thermal-mark",
    targetId,
    expectedRevision: 0,
    expectedFocusEpoch: 1,
    caster,
    targets: [{ targetId, kind: "entity", distance: 2, visible: true }],
  });
  const result = engine.commit(proposal, caster, admission);
  if (result.status !== "committed") throw Error(result.reason);
  return result;
}
const profile: SpellWaterPhaseProfile = {
  freezeId: "cold",
  thawId: "warm",
  freezeUnitsPerMs: 3,
  thawUnitsPerMs: 2,
};
const wet: SpellWaterPhaseState = {
  targetId: "wet-plot",
  atMs: 0,
  sequence: 0,
  liquidWaterUnits: 9000,
  iceWaterUnits: 0,
  freezeMs: 0,
};
const event: SpellImpact = {
  sequence: 1,
  atMs: 0,
  contact: "hit",
  cast: cast(),
};
const resolve = (state = wet, e = event) =>
  resolveSpellWaterImpact(profile, state, e);
const tick = (state: SpellWaterPhaseState, atMs: number) =>
  advanceSpellWaterPhase(profile, state, atMs);
const quantity = (state: SpellWaterPhaseState) =>
  state.liquidWaterUnits + state.iceWaterUnits;

it("settles existing cold to a finite wet phase without a renderer and preserves exact quantity", () => {
  expect(event.cast.caster.reserve).toBe(69);
  const first = resolve();
  expect(first).toEqual({
    outcome: "cooling",
    state: { ...wet, sequence: 1, freezeMs: 4000 },
  });
  expect(Object.isFrozen(first.state)).toBe(true);
  expect(Object.isFrozen(first)).toBe(true);
  const partial = tick(first.state, 1000);
  expect(partial).toMatchObject({
    liquidWaterUnits: 6000,
    iceWaterUnits: 3000,
    freezeMs: 3000,
  });
  const ice = tick(partial, 4000);
  expect(ice).toMatchObject({
    liquidWaterUnits: 0,
    iceWaterUnits: 9000,
    freezeMs: 0,
  });
  const recovered = tick(ice, 8500);
  expect(recovered).toMatchObject({
    liquidWaterUnits: 9000,
    iceWaterUnits: 0,
    freezeMs: 0,
  });
  expect([wet, first.state, partial, ice, recovered].map(quantity))
    .toEqual([9000, 9000, 9000, 9000, 9000]);
  expect(wet.freezeMs).toBe(0);
});

it("uses absolute simulation time; split ticks, serialized recovery and replicas agree", () => {
  const first = resolve().state;
  const saved = tick(first, 1300);
  const resumed = JSON.parse(JSON.stringify(saved)) as SpellWaterPhaseState;
  const split = tick(tick(resumed, 3500), 6000);
  const replica = tick(first, 6000);
  expect(split).toEqual(replica);
  expect(split).toMatchObject({ liquidWaterUnits: 4000, iceWaterUnits: 5000 });
  expect(tick(split, 6000)).toEqual(split);
  expect(tick(first, Number.MAX_SAFE_INTEGER)).toMatchObject({
    atMs: Number.MAX_SAFE_INTEGER, liquidWaterUnits: 9000, iceWaterUnits: 0,
    freezeMs: 0,
  });
});

it("does not refresh active cold; a distinct committed warm impact ends it and passively thaws", () => {
  const first = resolve().state;
  expect(resolve(first).outcome).toBe("stale");
  const partial = tick(first, 1000);
  const repeat = { ...event, sequence: 2, atMs: 1000 };
  expect(resolve(partial, repeat)).toEqual({
    outcome: "unaffected", state: { ...partial, sequence: 2 },
  });
  const warmed = resolve(partial, { ...repeat, cast: cast("warm") });
  expect(warmed).toEqual({
    outcome: "warming", state: { ...partial, sequence: 2, freezeMs: 0 },
  });
  expect(resolve(warmed.state, { ...repeat, cast: cast("warm") }).outcome)
    .toBe("stale");
  expect(tick(warmed.state, 2000)).toMatchObject({
    liquidWaterUnits: 8000, iceWaterUnits: 1000, freezeMs: 0,
  });
});

it("does not create water or freeze dry material; consumes blocked and missed sequences", () => {
  expect(resolve(
    { ...wet, targetId: "dry-rock", liquidWaterUnits: 0 },
    { ...event, cast: cast("cold", "dry-rock") },
  )).toEqual({
    outcome: "unaffected",
    state: { ...wet, targetId: "dry-rock", liquidWaterUnits: 0, sequence: 1 },
  });
  for (const contact of ["blocked", "miss"] as const) {
    const result = resolve(wet, { ...event, contact });
    expect(result).toEqual({
      outcome: "unaffected", state: { ...wet, sequence: 1 },
    });
    expect(resolve(result.state).outcome).toBe("stale");
  }
  expect(resolve(wet, { ...event, cast: cast("light") }).outcome).toBe("unaffected");
  expect(resolve(wet, { ...event, cast: cast("warm") }).outcome).toBe("unaffected");
  expect(resolve(
    { ...wet, liquidWaterUnits: 0, iceWaterUnits: 9000 },
  ).outcome).toBe("unaffected");
});

it("rejects invalid casts, invalid metadata and stale clocks without mutating state", () => {
  const rejected = createSpellcraftEngine([definition("cold")]).evaluate({
    type: "spellcraftCast", version: "1.0.0", decisionId: "denied",
    ...admission, featureFlagEnabled: false, spellId: "thermal-mark",
    targetId: "wet-plot", expectedRevision: 0, expectedFocusEpoch: 1, caster,
    targets: [{ targetId: "wet-plot", kind: "entity", distance: 2, visible: true }],
  });
  expect(rejected).toMatchObject({ status: "rejected", reason: "disabled" });
  for (const bad of [
    { cast: rejected },
    { cast: null },
    { cast: cast("cold", "other") },
    { contact: "unknown" },
    { sequence: NaN },
    { atMs: -1 },
    ...[-1, Infinity, 3601].map((seconds) => ({
      cast: { ...event.cast, effect: { ...event.cast.effect, seconds } },
    })),
  ]) {
    expect(resolve(wet, { ...event, ...bad } as SpellImpact))
      .toEqual({ outcome: "invalid", state: wet });
  }
  expect(resolve(wet, { ...event, atMs: 1 }).outcome).toBe("stale");
  expect(resolve(wet, {
    ...event, cast: { ...event.cast, effect: { ...event.cast.effect, seconds: 0 } },
  }).outcome).toBe("unaffected");
});

it("rejects corrupt state/profile and invalid clocks, safely handles extreme bounds", () => {
  for (const invalidProfile of [
    { freezeId: "" }, { thawId: "cold" }, { thawId: "" },
    { freezeUnitsPerMs: 0 }, { thawUnitsPerMs: 0 },
    { freezeUnitsPerMs: Infinity }, { thawUnitsPerMs: 1000001 },
  ]) {
    expect(() => advanceSpellWaterPhase({ ...profile, ...invalidProfile }, wet, 1))
      .toThrow(RangeError);
  }
  for (const invalidState of [
    { targetId: "" }, { atMs: NaN }, { sequence: 0.1 },
    { liquidWaterUnits: -1 }, { iceWaterUnits: 0.5 }, { freezeMs: 3600001 },
    { liquidWaterUnits: 1000000000, iceWaterUnits: 1 },
    { liquidWaterUnits: 0, iceWaterUnits: 0, freezeMs: 1 },
  ]) {
    expect(() => tick({ ...wet, ...invalidState }, 1)).toThrow(RangeError);
  }
  for (const invalidTime of [-1, NaN, Infinity, 0.1, Number.MAX_SAFE_INTEGER + 1])
    expect(() => tick(wet, invalidTime)).toThrow(RangeError);
  expect(() => tick({ ...wet, atMs: 2 }, 1)).toThrow(RangeError);

  const extreme = advanceSpellWaterPhase(
    { ...profile, freezeUnitsPerMs: 1000000, thawUnitsPerMs: 1000000 },
    { ...wet, liquidWaterUnits: 1000000000, freezeMs: 3600000 },
    Number.MAX_SAFE_INTEGER,
  );
  expect(extreme).toMatchObject({
    liquidWaterUnits: 1000000000, iceWaterUnits: 0, freezeMs: 0,
  });
});

it("conserves finite water across different authored rates, partial stock and tick partitions", () => {
  for (const freezeUnitsPerMs of [1, 3, 17]) {
    for (const thawUnitsPerMs of [1, 2, 11]) {
      for (const liquidWaterUnits of [1, 55, 9000]) {
        const authored = { ...profile, freezeUnitsPerMs, thawUnitsPerMs };
        const initial = resolveSpellWaterImpact(authored, { ...wet, liquidWaterUnits }, event).state;
        const continuous = advanceSpellWaterPhase(authored, initial, 7913);
        const partitioned = [2, 17, 150, 3999, 4000, 4001, 5777, 7913]
          .reduce((state, now) => {
            const next = advanceSpellWaterPhase(authored, state, now);
            expect(quantity(next)).toBe(liquidWaterUnits);
            return JSON.parse(JSON.stringify(next)) as SpellWaterPhaseState;
          }, initial);
        expect(partitioned).toEqual(continuous);
      }
    }
  }
});
