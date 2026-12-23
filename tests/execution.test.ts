import { describe, expect, it } from "vitest";
import { createSpellcraftEngine } from "../src/execution.js";

const definition = () => ({ type: "spellcraftDeclaration", version: "1.0.0", spellId: "identify-mark", effectId: "reveal", targetKind: "self",
  reserve: { base: 31, masteryDiscount: 2, minimumCost: 14, minimumReserve: -40, floor: -45 },
  range: { base: 9, memory: 4, power: 2, maximum: 1000 }, duration: { base: 3, concurrency: 1, maximum: 60 },
  chaos: { overdrawFactor: .36, maximum: 100 }, mastery: { gain: 1, maximum: 9 }, readiness: { memory: 1, power: 1, concurrency: 1 } });
const admission = { featureFlagEnabled: true, capabilityAllowed: true, cancelled: false };
const caster = () => ({ actorId: "traveller", revision: 0, focusEpoch: 1, reserve: 100, chaos: 0, mastery: 0, memory: 1, power: 1, concurrency: 1, knownSpellIds: ["identify-mark"] });
const request = () => ({ type: "spellcraftCast", version: "1.0.0", decisionId: "one", featureFlagEnabled: true, capabilityAllowed: true, cancelled: false, spellId: "identify-mark", targetId: "traveller", expectedRevision: 0, expectedFocusEpoch: 1,
  caster: caster(), targets: [{ targetId: "traveller", kind: "self", distance: 0, visible: true }] });
describe("learned-spell execution", () => {
  it("preserves the known Identify Mark vectors and commits once without mutating input", () => {
    const engine = createSpellcraftEngine([definition()]);
    expect(engine.describe("identify-mark", caster())).toEqual({ cost: 31, range: 15, seconds: 4 });
    expect(engine.describe("identify-mark", { ...caster(), mastery: 9, memory: 20, power: 20, concurrency: 20 })).toEqual({ cost: 14, range: 129, seconds: 23 });
    const input = request(), proposal = engine.evaluate(input);expect(proposal.status).toBe("admitted");
    const result = engine.commit(proposal, input.caster, admission);expect(result.status).toBe("committed");
    if (result.status !== "committed") throw Error("not committed");
    expect(result.caster).toMatchObject({ reserve: 69, chaos: 0, mastery: 1, revision: 1 });
    expect(result.effect).toMatchObject({ effectId: "reveal", targetId: "traveller", range: 15, seconds: 4, unstable: false });
    expect(input).toEqual(request());expect(engine.commit(proposal, input.caster, admission).status).toBe("rejected");
  });
  it("keeps overdraw floors, Chaos and mastery caps compatible", () => {
    const engine = createSpellcraftEngine([definition()]), input = request();input.caster.reserve = -39;input.caster.mastery = 9;input.caster.chaos = 99;
    const result = engine.commit(engine.evaluate(input), input.caster, admission);expect(result.status).toBe("committed");
    if (result.status !== "committed") throw Error("not committed");
    expect(result.caster).toMatchObject({ reserve: -45, chaos: 100, mastery: 9 });expect(result.effect.unstable).toBe(true);
    input.caster.reserve = -40;expect(engine.evaluate(input)).toMatchObject({ status: "rejected", reason: "readiness" });
  });
  it("rejects disabled, unlearned, stale and cancelled requests without proposals", () => {
    const engine = createSpellcraftEngine([definition()]);
    const cases = [
      [{ ...request(), featureFlagEnabled: false }, "disabled"], [{ ...request(), capabilityAllowed: false }, "not-authorized"], [{ ...request(), spellId: "fireball" }, "unknown-spell"],
      [{ ...request(), caster: { ...caster(), knownSpellIds: [] } }, "not-learned"], [{ ...request(), expectedRevision: 1 }, "stale-revision"],
      [{ ...request(), expectedFocusEpoch: 2 }, "stale-focus"], [{ ...request(), cancelled: true }, "cancelled"],
      [{ ...request(), targetId: "unknown" }, "unknown-target"], [{ ...request(), caster: { ...caster(), revision: Number.MAX_SAFE_INTEGER }, expectedRevision: Number.MAX_SAFE_INTEGER }, "counter-exhausted"],
    ] as const;
    for (const [input, reason] of cases) expect(engine.evaluate(input)).toMatchObject({ status: "rejected", reason });
  });
  it("checks known target kind, range and visibility from the host context", () => {
    const d = { ...definition(), targetKind: "entity" }, engine = createSpellcraftEngine([d]);
    expect(engine.evaluate(request())).toMatchObject({ reason: "target-kind" });
    const input = { ...request(), targetId: "mark", targets: [{ targetId: "mark", kind: "entity", distance: 16, visible: true }] };
    expect(engine.evaluate(input)).toMatchObject({ reason: "target-range" });input.targets[0]!.distance = 10;input.targets[0]!.visible = false;
    expect(engine.evaluate(input)).toMatchObject({ reason: "target-hidden" });input.targets[0]!.visible = true;expect(engine.evaluate(input).status).toBe("admitted");
  });
  it("consumes proposals after a stale commit and rejects cross-engine or fabricated proposals", () => {
    const engine = createSpellcraftEngine([definition()]), other = createSpellcraftEngine([definition()]), input = request();
    const first = engine.evaluate(input);expect(other.commit(first, caster(), admission)).toMatchObject({ status: "rejected" });
    expect(engine.commit(first, { ...caster(), reserve: 99 }, admission)).toMatchObject({ reason: "stale-state" });
    expect(engine.commit(first, caster(), admission)).toMatchObject({ status: "rejected" });
    expect(engine.commit(JSON.parse(JSON.stringify(engine.evaluate(input))), caster(), admission).status).toBe("rejected");
  });
  it("rechecks current admission at commit so revocation and cancellation cannot execute queued work", () => {
    const engine = createSpellcraftEngine([definition()]);
    for (const [gate, reason] of [[{ ...admission, featureFlagEnabled: false }, "disabled"], [{ ...admission, capabilityAllowed: false }, "not-authorized"], [{ ...admission, cancelled: true }, "cancelled"]] as const) {
      const proposal = engine.evaluate(request());expect(engine.commit(proposal, caster(), gate)).toMatchObject({ status: "rejected", reason });
      expect(engine.commit(proposal, caster(), admission)).toMatchObject({ reason: "invalid-proposal" });
    }
  });
  it("rejects malformed and oversized declarations/requests instead of accepting hidden costs or targets", () => {
    const d = definition();
    for (const invalid of [null, [], { ...d, version: "2.0.0" }, { ...d, spellId: "" }, { ...d, reserve: { ...d.reserve, base: -1 } }, { ...d, extra: true }, { ...d, duration: { ...d.duration, maximum: Infinity } }]) expect(() => createSpellcraftEngine([invalid])).toThrow("invalid-spell-declaration");
    expect(() => createSpellcraftEngine([d, d])).toThrow("invalid-spell-declaration");
    const engine = createSpellcraftEngine([d]);
    for (const invalid of [null, {}, { ...request(), type: undefined }, { ...request(), cost: 0 }, { ...request(), expectedRevision: -1 }, { ...request(), caster: { ...caster(), memory: 0 } }, { ...request(), targets: Array(257).fill(request().targets[0]) }]) expect(engine.evaluate(invalid)).toMatchObject({ status: "rejected", reason: "invalid-request" });
    expect(engine.describe("unknown", caster())).toBeNull();
  });
  it("rejects invalid registries, duplicate target facts, invalid current state and malformed commit gates", () => {
    const d = definition(), engine = createSpellcraftEngine([d]);
    for (const registry of [null, [], Array(257).fill(d)]) expect(() => createSpellcraftEngine(registry as never)).toThrow("invalid-spell-declaration");
    expect(() => createSpellcraftEngine([{ ...d, range: { ...d.range, hidden: 1 } }])).toThrow("invalid-spell-declaration");
    expect(engine.describe(d.spellId, { ...caster(), memory: 0 })).toBeNull();
    expect(engine.evaluate({ ...request(), targets: [...request().targets, ...request().targets] })).toMatchObject({ reason: "invalid-request" });
    expect(engine.evaluate({ ...request(), caster: { ...caster(), mastery: 10 } })).toMatchObject({ reason: "invalid-request" });
    expect(engine.evaluate({ ...request(), caster: { ...caster(), chaos: 101 } })).toMatchObject({ reason: "invalid-request" });
    expect(engine.commit(null, caster(), admission)).toMatchObject({ reason: "invalid-proposal" });
    for (const current of [null, { ...caster(), memory: 0 }]) expect(engine.commit(engine.evaluate(request()), current, admission)).toMatchObject({ reason: "invalid-request" });
    for (const gate of [null, {}, { ...admission, cancelled: "no" }]) expect(engine.commit(engine.evaluate(request()), caster(), gate as never)).toMatchObject({ reason: "invalid-request" });
  });
});
