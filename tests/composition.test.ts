import { it, expect } from "vitest";
import {
  createSpellComposer,
  type SpellcraftDeclaration,
} from "../src/index.js";
// MCC declaration format §8.1. Fixture balance is not canon.
const declaration: SpellcraftDeclaration = {
  type: "spellcraftDeclaration",
  version: "1.0.0",
  spellId: "point-mark",
  effectId: "reveal",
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
};
const parts = ["Cognitive", "Attach", "Projectile", "pointed-target"];
const form = {
  declaration,
  layers: [
    {
      principle: parts[0]!,
      behaviour: parts[1]!,
      carrier: parts[2]!,
      control: parts[3]!,
    },
  ],
  minimumMastery: 1,
  maximumFatigue: 5,
};
const context = { academyEligible: true, learned: parts, fatigue: 2 };
const cast = {
  type: "spellcraftCast",
  version: "1.0.0",
  decisionId: "a",
  featureFlagEnabled: true,
  capabilityAllowed: true,
  cancelled: false,
  targetId: "oak",
  expectedRevision: 1,
  expectedFocusEpoch: 2,
  caster: {
    actorId: "pilot",
    revision: 1,
    focusEpoch: 2,
    reserve: 100,
    chaos: 0,
    memory: 1,
    power: 1,
    concurrency: 1,
    mastery: 1,
    knownSpellIds: ["point-mark"],
  },
  targets: [{ targetId: "oak", kind: "entity", distance: 4, visible: true }],
} as const;
it("derives the exact registered spell from ordered learned components and commits once", () => {
  const c = createSpellComposer([form]);
  const review = c.preview(context, parts, cast);
  expect(review).toMatchObject({
    status: "admitted",
    targetId: "oak",
    cost: 29,
    effectId: "reveal",
  });
  expect(c.confirm(review, context, parts, cast)).toMatchObject({
    status: "committed",
    caster: { reserve: 71 },
    effect: { effectId: "reveal", targetId: "oak" },
  });
  expect(c.confirm(review, context, parts, cast).status).toBe("rejected");
  expect(cast.caster.reserve).toBe(100);
});
it("denies unlearned components, wrong layers, fatigue, gates, targets and stale confirmations", () => {
  const c = createSpellComposer([form]);
  for (const state of [
    { ...context, academyEligible: false },
    { ...context, learned: parts.slice(1) },
    { ...context, fatigue: 6 },
    { ...context, fatigue: NaN },
  ]) {
    expect(c.preview(state, parts, cast).status).toBe("rejected");
    expect(
      c.confirm(c.preview(context, parts, cast), state, parts, cast).status,
    ).toBe("rejected");
  }
  for (const input of [
    [],
    parts.slice(1),
    [...parts].reverse(),
    [...parts, "Heat"],
  ])
    expect(c.preview(context, input, cast).status).toBe("rejected");
  for (const update of [
    { cancelled: true },
    { capabilityAllowed: false },
    { caster: { ...cast.caster, mastery: 0 } },
    { caster: { ...cast.caster, reserve: -45 } },
    { targets: [{ ...cast.targets[0], visible: false }] },
  ]) {
    expect(
      c.confirm(c.preview(context, parts, cast), context, parts, {
        ...cast,
        ...update,
      }).status,
    ).toBe("rejected");
  }
  expect(() => createSpellComposer([form, form])).toThrow();
  expect(() => createSpellComposer([{ ...form, layers: [] }])).toThrow();
});

it("requires fresh focus, identity, range and an original review, including after cancellation", () => {
  const c = createSpellComposer([form]);
  for (const next of [
    { ...cast, decisionId: "b" },
    { ...cast, targetId: "other" },
    { ...cast, caster: { ...cast.caster, actorId: "other" } },
    {
      ...cast,
      expectedFocusEpoch: 3,
      caster: { ...cast.caster, focusEpoch: 3 },
    },
    { ...cast, targets: [{ ...cast.targets[0], distance: 1001 }] },
    { ...cast, cancelled: true },
  ]) {
    const review = c.preview(context, parts, cast);
    expect(c.confirm(review, context, parts, next).status).toBe("rejected");
    expect(c.confirm(review, context, parts, cast).status).toBe("rejected");
  }
  const review = c.preview(context, parts, cast);
  expect(c.confirm({ ...review }, context, parts, cast).status).toBe(
    "rejected",
  );
  expect(c.confirm(review, context, [...parts].reverse(), cast).status).toBe(
    "rejected",
  );
  expect(
    c.confirm(c.preview(context, [], cast), context, [], cast).status,
  ).toBe("rejected");
});
it("refuses invalid layer slots, ambiguous mappings and unsafe gates at registration", () => {
  for (const bad of [
    { minimumMastery: -1 },
    { maximumFatigue: Infinity },
    { layers: Array(17).fill(form.layers[0]) },
    { layers: [{ ...form.layers[0]!, carrier: "" }] },
  ]) {
    expect(() => createSpellComposer([{ ...form, ...bad }])).toThrow();
  }
  expect(() =>
    createSpellComposer([
      form,
      { ...form, declaration: { ...declaration, spellId: "alias" } },
    ]),
  ).toThrow(/ambiguous/);
});
it("retains full host knowledge, form and target limits in preview and confirmation", () => {
  const knownSpellIds = Array.from({ length: 30000 }, (_, i) => "skill-" + i);
  knownSpellIds[29999] = "point-mark";
  const request = { ...cast, caster: { ...cast.caster, knownSpellIds } };
  expect(
    createSpellComposer([form]).preview(context, parts, request),
  ).toMatchObject({ reason: "invalid-request" });
  const forms = Array.from({ length: 256 }, (_, i) => ({
    ...form,
    declaration: { ...declaration, spellId: "skill-" + i },
    layers: [{ ...form.layers[0]!, control: "control-" + i }],
  }));
  const composer = createSpellComposer([...forms, form], {
    maxDeclarations: 257,
    maxKnownSpellIds: 30000,
    maxTargets: 1,
  });
  const proposal = composer.preview(context, parts, request);
  expect(proposal).toMatchObject({ status: "admitted", effectId: "reveal" });
  expect(composer.confirm(proposal, context, parts, request)).toMatchObject({
    status: "committed",
  });
  expect(
    composer.preview(context, parts, {
      ...request,
      targets: [...cast.targets, { ...cast.targets[0], targetId: "another" }],
    }),
  ).toMatchObject({ reason: "invalid-request" });
});
