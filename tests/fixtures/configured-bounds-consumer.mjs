import assert from "node:assert/strict";
import { createRequire } from "node:module";

const format = process.argv[2];
assert.ok(format === "esm" || format === "cjs");
const { createSpellcraftEngine } = format === "esm"
  ? await import("@plasius/spellcraft")
  : createRequire(import.meta.url)("@plasius/spellcraft");
const ids = Array.from({ length: 30000 }, (_, i) => `spell-${i}`);
const definitions = ids.map((spellId, i) => ({
  type: "spellcraftDeclaration", version: "1.0.0", spellId,
  effectId: i % 2 ? "electric" : "fire", targetKind: "self",
  reserve: { base: 31, masteryDiscount: 2, minimumCost: 14, minimumReserve: -40, floor: -45 },
  range: { base: 9, memory: 4, power: 2, maximum: 1000 },
  duration: { base: 3, concurrency: 1, maximum: 60 },
  chaos: { overdrawFactor: 0.36, maximum: 100 },
  mastery: { gain: 1, maximum: 9 }, readiness: { memory: 1, power: 1, concurrency: 1 },
}));
const caster = { actorId: "traveller", revision: 0, focusEpoch: 1, reserve: 100,
  chaos: 0, mastery: 0, memory: 1, power: 1, concurrency: 1, knownSpellIds: ids };
const admission = { featureFlagEnabled: true, capabilityAllowed: true, cancelled: false };
const engine = createSpellcraftEngine(definitions, { maxDeclarations: 30000, maxKnownSpellIds: 30000, maxTargets: 4096 });
for (const i of [0, 15000, 29999]) {
  const request = { type: "spellcraftCast", version: "1.0.0", decisionId: `decision-${i}`,
    ...admission, spellId: ids[i], targetId: caster.actorId, expectedRevision: 0,
    expectedFocusEpoch: 1, caster, targets: [{ targetId: caster.actorId, kind: "self", distance: 0, visible: true }] };
  const proposal = engine.evaluate(request);
  assert.equal(proposal.status, "admitted");
  const result = engine.commit(proposal, { ...caster, knownSpellIds: [...ids].reverse() }, admission);
  assert.equal(result.status, "committed");
  assert.deepEqual(result.caster.knownSpellIds, ids);
  assert.equal(result.effect.effectId, i % 2 ? "electric" : "fire");
  assert.equal(result.caster.reserve, 69);
  assert.equal(engine.commit(proposal, caster, admission).reason, "invalid-proposal");
  const stale = engine.evaluate(request);
  assert.equal(engine.commit(stale, { ...caster, knownSpellIds: ids.slice(1) }, admission).reason, "stale-state");
  assert.equal(engine.evaluate({ ...request, featureFlagEnabled: false }).reason, "disabled");
  assert.equal(engine.evaluate({ ...request, caster: { ...caster, knownSpellIds: [] } }).reason, "not-learned");
}
assert.throws(() => createSpellcraftEngine(definitions), /invalid-spell-declaration/);
assert.throws(() => createSpellcraftEngine(definitions, { maxDeclarations: 1, maxKnownSpellIds: 30000, maxTargets: 4096 }), /invalid-spell-declaration/);
assert.deepEqual(caster.knownSpellIds, ids);
console.log(JSON.stringify({ format, registeredDeclarations: ids.length, completeLearnedIds: ids.length,
  firstMiddleLastEffectsExact: true, completeReturnedOrderPreserved: true, staleAndOnceOnlyChecks: true,
  nativeWorldAuthorityQualified: false, fullHostDeadlineQualified: false, modelCalls: 0 }));
