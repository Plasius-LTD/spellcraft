import { it, expect } from "vitest";
import {
  advanceSpellMaterial,
  resolveSpellImpact,
  createSpellcraftEngine,
} from "../src/index.js";
const definition = () => ({
  type: "spellcraftDeclaration",
  version: "1.0.0",
  spellId: "identify-mark",
  effectId: "reveal",
  targetKind: "self",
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
const caster = () => ({
  actorId: "traveller",
  revision: 0,
  focusEpoch: 1,
  reserve: 100,
  chaos: 0,
  mastery: 0,
  memory: 1,
  power: 1,
  concurrency: 1,
  knownSpellIds: ["identify-mark"],
});
const request = () => ({
  type: "spellcraftCast",
  version: "1.0.0",
  decisionId: "one",
  featureFlagEnabled: true,
  capabilityAllowed: true,
  cancelled: false,
  spellId: "identify-mark",
  targetId: "traveller",
  expectedRevision: 0,
  expectedFocusEpoch: 1,
  caster: caster(),
  targets: [
    { targetId: "traveller", kind: "self", distance: 0, visible: true },
  ],
});
const material = { heatId: "heat", quenchId: "water", damagePerMs: 2 };
const tree = {
  targetId: "tree",
  atMs: 0,
  sequence: 0,
  health: 24000,
  fuelMs: 6000,
  burnMs: 0,
};
function cast(effectId = "heat", targetId = "tree") {
  const engine = createSpellcraftEngine([
    { ...definition(), targetKind: "entity", effectId },
  ]);
  const start = request();
  const p = engine.evaluate({
    ...start,
    targetId,
    targets: [{ targetId, kind: "entity", distance: 2, visible: true }],
  });
  const result = engine.commit(p, start.caster, admission);
  if (result.status !== "committed") throw Error(result.reason);
  return result;
}
const event = { sequence: 1, atMs: 0, contact: "hit" as const, cast: cast() };
const ignite = (state = tree, e = event) =>
  resolveSpellImpact(material, state, e);
it("charges once, advances without observers, recovers across replicas and expires", () => {
  expect(event.cast.caster.reserve).toBe(69);
  const first = ignite();
  expect(first.outcome).toBe("ignited");
  const s = first.state;
  expect(s.burnMs).toBe(4000);
  expect(ignite(s).state).toEqual(s);
  const saved = advanceSpellMaterial(material, s, 1200);
  expect(saved.health).toBe(21600);
  expect(advanceSpellMaterial(material, saved, 1200)).toEqual(saved);
  const restored = advanceSpellMaterial(
    material,
    JSON.parse(JSON.stringify(saved)),
    5200,
  );
  expect(restored).toEqual(advanceSpellMaterial(material, s, 5200));
  expect(restored).toMatchObject({ health: 16000, burnMs: 0, fuelMs: 2000 });
  const spent = advanceSpellMaterial(
    material,
    ignite(restored, { ...event, sequence: 2, atMs: 5200 }).state,
    10000,
  );
  expect(spent).toMatchObject({ fuelMs: 0, health: 12000, burnMs: 0 });
  expect(ignite(spent, { ...event, sequence: 3, atMs: 10000 }).outcome).toBe(
    "unaffected",
  );
  expect(tree.health).toBe(24000);
});
it("quenches after elapsed damage, cannot refresh, and stops at destruction", () => {
  const s = advanceSpellMaterial(material, ignite().state, 700);
  const repeat = { ...event, sequence: 2, atMs: 700 };
  expect(ignite(s, repeat).state.burnMs).toBe(3300);
  expect(ignite(s, { ...repeat, cast: cast("water") }).state).toMatchObject({
    burnMs: 0,
    fuelMs: 5300,
    health: 22600,
  });
  expect(
    advanceSpellMaterial(material, ignite({ ...tree, health: 3 }).state, 9000),
  ).toMatchObject({ health: 0, burnMs: 0, fuelMs: 5998 });
});
it("rejects inadmissible impacts and consumes inert, blocked or missed events", () => {
  for (const contact of ["blocked", "miss"] as const) {
    const result = resolveSpellImpact(material, tree, { ...event, contact });
    expect(result.state).toEqual({ ...tree, sequence: 1 });
    expect(ignite(result.state).outcome).toBe("stale");
  }
  expect(
    ignite(
      { ...tree, targetId: "rock", fuelMs: 0 },
      { ...event, cast: cast("heat", "rock") },
    ).outcome,
  ).toBe("unaffected");
  for (const castResult of [
    { status: "rejected" },
    { status: "admitted" },
    cast("heat", "other"),
    null,
  ]) {
    expect(
      ignite(tree, {
        ...event,
        cast: castResult as unknown as typeof event.cast,
      }).outcome,
    ).toBe("invalid");
  }
  expect(ignite({ ...tree, atMs: 10 }).outcome).toBe("stale");
  expect(ignite(tree, { ...event, cast: cast("light") }).outcome).toBe(
    "unaffected",
  );
});
it("fails closed on corrupt clocks, impossible fuel and invalid event metadata", () => {
  for (const at of [NaN, -1, Infinity, 0.1, Number.MAX_SAFE_INTEGER + 1])
    expect(() => advanceSpellMaterial(material, tree, at)).toThrow();
  expect(() =>
    advanceSpellMaterial(material, { ...tree, atMs: 2 }, 1),
  ).toThrow();
  for (const bad of [
    { damagePerMs: 0 },
    { damagePerMs: Infinity },
    { heatId: "water" },
    { quenchId: "" },
  ])
    expect(() =>
      advanceSpellMaterial({ ...material, ...bad }, tree, 1),
    ).toThrow();
  for (const bad of [
    { health: -1 },
    { sequence: 0.5 },
    { targetId: "" },
    { fuelMs: -1 },
    { burnMs: 6001 },
    { burnMs: 1, health: 0 },
  ])
    expect(() => ignite({ ...tree, ...bad })).toThrow();
  for (const bad of [
    { contact: "unknown" },
    { sequence: NaN },
    { atMs: -1 },
    ...[-1, Infinity, 3601].map((seconds) => ({
      cast: { ...event.cast, effect: { ...event.cast.effect, seconds } },
    })),
  ])
    expect(ignite(tree, { ...event, ...bad } as typeof event).outcome).toBe(
      "invalid",
    );
  expect(ignite({ ...tree, health: 0 }).outcome).toBe("unaffected");
  expect(ignite(tree, { ...event, atMs: 1 }).outcome).toBe("stale");
});
