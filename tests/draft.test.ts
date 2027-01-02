import { expect, it } from "vitest";
import { createSpellcraftEngine, createSpellDraftEditor, createSpellcraftAccessState, createSpellcraftGuidanceHandoff, type SpellcraftDeclaration, type SpellDraftContext } from "../src/index.js";

const declaration: SpellcraftDeclaration = {
  type: "spellcraftDeclaration", version: "1.0.0", spellId: "point-mark", effectId: "reveal", targetKind: "entity",
  reserve: { base: 31, masteryDiscount: 2, minimumCost: 14, minimumReserve: -40, floor: -45 },
  range: { base: 9, memory: 4, power: 2, maximum: 1000 },
  duration: { base: 3, concurrency: 1, maximum: 60 },
  chaos: { overdrawFactor: 0.36, maximum: 100 }, mastery: { gain: 1, maximum: 9 }, readiness: { memory: 1, power: 1, concurrency: 1 },
};
const parts = ["Cognitive", "Attach", "Projectile", "pointed-target"];
const template = { templateId: "mark-template", revision: "r2", form: { declaration, layers: [{ principle: parts[0]!, behaviour: parts[1]!, carrier: parts[2]!, control: parts[3]! }], minimumMastery: 1, maximumFatigue: 5 } };
const selection = { editionRevision: "edition-1", templateId: template.templateId, templateRevision: template.revision, components: parts };
function context(): SpellDraftContext {
  return {
    actorId: "disposable-actor", actorRevision: 8, editionRevision: "edition-1", featureFlagEnabled: true, capabilityAllowed: true, evolutionIV: true,
    access: createSpellcraftAccessState({ academyEligible: true, authoringMode: "guided", declarationFormatVersion: "1.0.0" }),
    handoff: createSpellcraftGuidanceHandoff({ authorityOwner: "spellcraft", featureFlagId: "harmony.player-system.companion-spells.enabled", guidanceSource: "player-system",
      academyTrack: "academy", readiness: "eligible", declarationFormatVersion: "1.0.0", requestedAuthoringMode: "guided", handoffSummary: "fixture" }),
    allowedTemplateIds: [template.templateId], learnedComponents: parts, stats: { memory: 1, power: 1, concurrency: 1, mastery: 1 },
  };
}
it("lists only the current allowed edition, previews compiler cost without a learned spell/target, and explicitly saves an inert draft once", () => {
  const editor = createSpellDraftEditor("edition-1", [template]);
  const current = context();
  const templates = editor.listTemplates(current);
  expect(templates).toEqual([{ editionRevision: "edition-1", templateId: template.templateId, templateRevision: "r2", components: parts }]);
  const preview = editor.preview(selection, current);
  expect(preview).toMatchObject({ status: "validated", draft: { spellId: "point-mark", components: parts, parameters: { cost: 29, range: 15, seconds: 4 } } });
  expect(JSON.stringify(preview)).not.toMatch(/effectId|targetId|knownSpellIds|reserve|mastery/);
  const saved = editor.save(preview, selection, current);
  expect(saved).toMatchObject({ status: "save-candidate", actorId: current.actorId, expectedActorRevision: 8, draft: { spellId: "point-mark", components: parts } });
  expect(editor.save(preview, selection, current)).toMatchObject({ status: "rejected", reason: "invalid-preview" });
  // A valid, explicitly saved draft is not a learned spell or casting proposal.
  const engine = createSpellcraftEngine([declaration]);
  const caster = { actorId: current.actorId, revision: 8, focusEpoch: 1, reserve: 100, chaos: 0, memory: 1, power: 1, concurrency: 1, mastery: 1, knownSpellIds: [] };
  expect(engine.evaluate({ type: "spellcraftCast", version: "1.0.0", decisionId: "cast", spellId: "point-mark", targetId: "oak",
    featureFlagEnabled: true, capabilityAllowed: true, cancelled: false, expectedRevision: 8, expectedFocusEpoch: 1, caster,
    targets: [{ targetId: "oak", kind: "entity", distance: 2, visible: true }] })).toMatchObject({ reason: "not-learned" });
  expect(engine.commit(saved, caster, { featureFlagEnabled: true, capabilityAllowed: true, cancelled: false })).toMatchObject({ reason: "invalid-proposal" });
  expect(caster.reserve).toBe(100);
});

it("rejects below-Evolution-IV, unavailable current academy, capability, flag, mismatched format and withdrawn template", () => {
  const editor = createSpellDraftEditor("edition-1", [template]);
  for (const change of [
    { evolutionIV: false }, { capabilityAllowed: false }, { featureFlagEnabled: false },
    { access: { ...context().access, academyEligible: false } },
    { handoff: { ...context().handoff, readiness: "blocked" as const } },
    { handoff: { ...context().handoff, declarationFormatVersion: "future" } },
    { handoff: { ...context().handoff, requestedAuthoringMode: "advanced" as const } },
    { allowedTemplateIds: [] },
  ]) {
    const current = { ...context(), ...change };
    expect(editor.listTemplates(current)).toEqual([]);
    expect(editor.preview(selection, current).status).toBe("rejected");
    const review = editor.preview(selection, context());
    expect(editor.save(review, selection, current).status).toBe("rejected");
    expect(editor.save(review, selection, context()).status).toBe("rejected");
  }
});

it("denies stale, unsupported and forged template/edition/components without accepting client costs", () => {
  const editor = createSpellDraftEditor("edition-1", [template]), current = context();
  expect(editor.preview({ ...selection, components: [] }, current)).toEqual({ status: "rejected", reason: "needs-detail" });
  expect(editor.preview({ ...selection, components: parts.slice(0, 2) }, current)).toMatchObject({ reason: "needs-detail" });
  for (const change of [
    { editionRevision: "old" }, { templateRevision: "r1" }, { templateId: "forged" }, { components: [...parts].reverse() },
    { components: [...parts, "extra"] }, { cost: 0 }, { effectId: "forged" },
  ]) expect(editor.preview({ ...selection, ...change }, current).status).toBe("rejected");
  expect(editor.preview(selection, { ...current, editionRevision: "new" })).toMatchObject({ reason: "stale-template" });
  expect(editor.preview(selection, { ...current, learnedComponents: parts.slice(1) })).toMatchObject({ reason: "not-learned" });
  expect(editor.preview(selection, { ...current, stats: { ...current.stats, memory: 0 } })).toMatchObject({ reason: "invalid-request" });
  expect(editor.preview(null, current)).toMatchObject({ reason: "invalid-request" });
  for (const bad of [{ actorId: "" }, { actorRevision: -1 }, { actorRevision: NaN }, { allowedTemplateIds: ["invalid id"] }, { learnedComponents: ["invalid id"] }]) {
    expect(editor.preview(selection, { ...current, ...bad })).toMatchObject({ reason: "invalid-request" });
    expect(editor.listTemplates({ ...current, ...bad })).toEqual([]);
  }
  expect(editor.preview(Object.assign(Object.create(null), selection), current).status).toBe("validated");
  let invoked = false;
  expect(editor.preview(Object.defineProperty({ ...selection }, "components", { enumerable: true, get() { invoked = true;return parts; } }), current)).toMatchObject({ reason: "invalid-request" });
  expect(invoked).toBe(false);
  const activeArray = [...parts];
  Object.defineProperty(activeArray, "0", { enumerable: true, get() { invoked = true;return parts[0]; } });
  expect(editor.preview({ ...selection, components: activeArray }, current)).toMatchObject({ reason: "invalid-request" });
  expect(editor.preview({ ...selection, components: new Array(4) }, current)).toMatchObject({ reason: "invalid-request" });
  expect(editor.preview({ ...selection, components: Object.assign([...parts], { extra: true }) }, current)).toMatchObject({ reason: "invalid-request" });
  expect(editor.preview({ ...selection, components: Array(65).fill("part") }, current)).toMatchObject({ reason: "invalid-request" });
  expect(editor.preview(new Proxy({}, { getPrototypeOf() { throw Error("unavailable"); } }), current)).toMatchObject({ reason: "invalid-request" });
  expect(invoked).toBe(false);
});

it("binds save to original preview, actor, revisions and derived parameters; rejection consumes review", () => {
  const editor = createSpellDraftEditor("edition-1", [template]), current = context();
  const preview = editor.preview(selection, current);
  expect(editor.save(structuredClone(preview), selection, current)).toMatchObject({ reason: "invalid-preview" });
  expect(editor.save(null, selection, current)).toMatchObject({ reason: "invalid-preview" });
  for (const next of [
    { ...current, actorId: "other" }, { ...current, actorRevision: 9 }, { ...current, stats: { ...current.stats, mastery: 2 } },
  ]) {
    const original = editor.preview(selection, current);
    expect(editor.save(original, selection, next)).toMatchObject({ reason: "stale-preview" });
    expect(editor.save(original, selection, current)).toMatchObject({ reason: "invalid-preview" });
  }
  const superseded = editor.preview(selection, current);
  expect(editor.save(superseded, { ...selection, templateRevision: "r3" }, current)).toMatchObject({ reason: "stale-template" });
  expect(editor.save(superseded, selection, current)).toMatchObject({ reason: "invalid-preview" });
  expect(createSpellDraftEditor("edition-1", [template]).save(preview, selection, current)).toMatchObject({ reason: "invalid-preview" });
  expect(editor.save(preview, selection, current).status).toBe("save-candidate");
});

it("detaches trusted registered templates, rejects duplicate identities and malformed forms", () => {
  const mutable = structuredClone(template), editor = createSpellDraftEditor("edition-1", [mutable]);
  mutable.form.layers[0]!.principle = "Changed";
  mutable.form.declaration = { ...mutable.form.declaration, reserve: { ...mutable.form.declaration.reserve, base: 0 } };
  expect(editor.preview(selection, context())).toMatchObject({ status: "validated", draft: { parameters: { cost: 29 } } });
  expect(() => createSpellDraftEditor("invalid edition", [template])).toThrow();
  expect(() => createSpellDraftEditor("edition-1", [template, { ...template, form: { ...template.form, declaration: { ...declaration, spellId: "other" }, layers: [{ ...template.form.layers[0]!, control: "different" }] } }])).toThrow();
  expect(() => createSpellDraftEditor("edition-1", [{ ...template, revision: "" }])).toThrow();
  const limits = { maxDeclarations: 1, maxKnownSpellIds: 1, maxTargets: 1 };
  const bounded = createSpellDraftEditor("edition-1", [template], limits);
  limits.maxDeclarations = 0;
  expect(bounded.preview(selection, context()).status).toBe("validated");
});
