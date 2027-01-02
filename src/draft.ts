import { compileSpellForms, orderedSpellComponents, validSpellComponentId as id, type SpellForm } from "./composition.js";
import type { SpellcraftCaster, SpellcraftEngineLimits, SpellcraftParameters } from "./execution.js";
import type { SpellcraftAccessState, SpellcraftGuidanceHandoff } from "./index.js";

/** Trusted edition-specific template registry, never model-authored declarations. */
export interface SpellDraftTemplate {
  readonly templateId: string;
  readonly revision: string;
  readonly form: SpellForm;
}
/** The host resolves current authoring access and selected actor facts independently. */
export interface SpellDraftContext {
  readonly actorId: string;
  readonly actorRevision: number;
  readonly editionRevision: string;
  readonly featureFlagEnabled: boolean;
  readonly capabilityAllowed: boolean;
  /** The game owns Evolution IV admission; this is not a player-supplied threshold. */
  readonly evolutionIV: boolean;
  readonly access: SpellcraftAccessState;
  readonly handoff: SpellcraftGuidanceHandoff;
  readonly allowedTemplateIds: readonly string[];
  readonly learnedComponents: readonly string[];
  readonly stats: Pick<SpellcraftCaster, "memory" | "power" | "concurrency" | "mastery">;
}
export interface SpellDraftSelection {
  readonly editionRevision: string;
  readonly templateId: string;
  readonly templateRevision: string;
  readonly components: readonly string[];
}
export interface SpellDraftDefinition extends SpellDraftSelection {
  readonly spellId: string;
  readonly parameters: SpellcraftParameters;
}
type Reason = "not-authorized" | "disabled" | "stale-template" | "unsupported" | "needs-detail" | "not-learned" | "invalid-request" | "invalid-preview" | "stale-preview";
type Rejected = Readonly<{ status: "rejected"; reason: Reason }>;
export type SpellDraftPreview = Readonly<{ status: "validated"; draft: SpellDraftDefinition }> | Rejected;
export type SpellDraftSave = Readonly<{ status: "save-candidate"; actorId: string; expectedActorRevision: number; draft: SpellDraftDefinition }> | Rejected;
const reject = (reason: Reason): Rejected => Object.freeze({ status: "rejected", reason });

/** Read bounded, detached data without invoking user-provided getters. */
function readIds(raw: unknown, max: number): string[] | null {
  if (!Array.isArray(raw) || Object.getPrototypeOf(raw) !== Array.prototype || raw.length > max || Object.getOwnPropertySymbols(raw).length) return null;
  const fields = Object.getOwnPropertyDescriptors(raw), values: string[] = [];
  if (Object.keys(fields).length !== raw.length + 1) return null;
  for (let i = 0; i < raw.length; i++) {
    const field = fields[String(i)];
    if (!field?.enumerable || !Object.hasOwn(field, "value") || !id(field.value)) return null;
    values.push(field.value);
  }
  return values;
}
function selection(raw: unknown): SpellDraftSelection | null {
  if (!raw || typeof raw !== "object" || (Object.getPrototypeOf(raw) !== Object.prototype && Object.getPrototypeOf(raw) !== null)) return null;
  const keys = ["editionRevision", "templateId", "templateRevision", "components"];
  const fields = Object.getOwnPropertyDescriptors(raw);
  if (Reflect.ownKeys(raw).length !== keys.length
    || keys.some(key => !fields[key]?.enumerable || !Object.hasOwn(fields[key]!, "value"))) return null;
  const { editionRevision, templateId, templateRevision, components } = Object.fromEntries(keys.map(key => [key, fields[key]!.value]));
  const parts = readIds(components, 64);
  if (!id(editionRevision) || !id(templateId) || !id(templateRevision) || !parts) return null;
  return Object.freeze({ editionRevision, templateId, templateRevision, components: Object.freeze(parts) });
}

/**
 * Compile a trusted edition's existing authored forms. Preview and save never
 * create a cast proposal, teach an ability or change authoritative resources.
 */
export function createSpellDraftEditor(editionRevision: string, templates: readonly SpellDraftTemplate[], limits?: SpellcraftEngineLimits) {
  if (!id(editionRevision) || !Array.isArray(templates) || templates.length > 65536) throw new TypeError("invalid-draft-edition");
  const { engine } = compileSpellForms(templates.map(t => t.form), limits);
  const maximumTemplates = limits?.maxDeclarations ?? 256;
  const catalogue = new Map<string, Readonly<{ selection: SpellDraftSelection; spellId: string }>>();
  for (const template of templates) {
    if (!id(template.templateId) || !id(template.revision) || catalogue.has(template.templateId)) throw new TypeError("invalid-draft-template");
    catalogue.set(template.templateId, Object.freeze({
      selection: Object.freeze({ editionRevision, templateId: template.templateId, templateRevision: template.revision,
        components: Object.freeze(orderedSpellComponents(template.form.layers)) }),
      spellId: template.form.declaration.spellId,
    }));
  }
  const reviews = new WeakMap<object, { actorId: string; revision: number; draft: SpellDraftDefinition }>();
  function gate(current: SpellDraftContext): Reason | null {
    if (current?.featureFlagEnabled !== true) return "disabled";
    if (current.capabilityAllowed !== true || current.evolutionIV !== true || current.access?.academyEligible !== true
      || current.handoff?.authorityOwner !== "spellcraft" || current.handoff.readiness !== "eligible"
      || !["guided", "advanced"].includes(current.access.authoringMode)
      || current.handoff.requestedAuthoringMode !== current.access.authoringMode) return "not-authorized";
    if (current.editionRevision !== editionRevision || current.access.declarationFormatVersion !== "1.0.0"
      || current.handoff.declarationFormatVersion !== current.access.declarationFormatVersion) return "stale-template";
    if (!id(current.actorId) || !Number.isSafeInteger(current.actorRevision) || current.actorRevision < 0
      || !readIds(current.allowedTemplateIds, maximumTemplates) || !readIds(current.learnedComponents, 1024)) return "invalid-request";
    return null;
  }
  function listTemplates(current: SpellDraftContext): readonly SpellDraftSelection[] {
    if (gate(current)) return Object.freeze([]);
    const allowed = new Set(current.allowedTemplateIds), known = new Set(current.learnedComponents);
    return Object.freeze([...catalogue.values()].filter(t => allowed.has(t.selection.templateId)
      && t.selection.components.every(part => known.has(part))).map(t => t.selection));
  }
  function validate(raw: unknown, current: SpellDraftContext): SpellDraftPreview {
    try {
      const denied = gate(current);
      if (denied) return reject(denied);
      const request = selection(raw);
      if (!request) return reject("invalid-request");
      if (request.editionRevision !== editionRevision) return reject("stale-template");
      const template = catalogue.get(request.templateId);
      if (!template) return reject("unsupported");
      if (!current.allowedTemplateIds.includes(request.templateId)) return reject("not-authorized");
      if (request.templateRevision !== template.selection.templateRevision) return reject("stale-template");
      const expected = template.selection.components;
      if (request.components.some((part, index) => part !== expected[index])) return reject("unsupported");
      if (request.components.length < expected.length) return reject("needs-detail");
      if (expected.some(part => !current.learnedComponents.includes(part))) return reject("not-learned");
      const parameters = engine.describe(template.spellId, current.stats);
      if (!parameters) return reject("invalid-request");
      const draft: SpellDraftDefinition = Object.freeze({ ...request, spellId: template.spellId, parameters });
      return Object.freeze({ status: "validated", draft });
    } catch { return reject("invalid-request"); }
  }
  function preview(raw: unknown, current: SpellDraftContext): SpellDraftPreview {
    const checked = validate(raw, current);
    if (checked.status === "validated") reviews.set(checked, { actorId: current.actorId, revision: current.actorRevision, draft: checked.draft });
    return checked;
  }
  function save(review: unknown, raw: unknown, current: SpellDraftContext): SpellDraftSave {
    if (!review || typeof review !== "object") return reject("invalid-preview");
    const original = reviews.get(review);
    if (!original) return reject("invalid-preview");
    reviews.delete(review);
    const checked = validate(raw, current);
    if (checked.status !== "validated") return checked;
    if (current.actorId !== original.actorId || current.actorRevision !== original.revision
      || JSON.stringify(checked.draft) !== JSON.stringify(original.draft)) return reject("stale-preview");
    // The host must atomically compare the actor/edition revisions and persist
    // this candidate; only its separate academy grant path can teach the spell.
    return Object.freeze({ status: "save-candidate", actorId: original.actorId, expectedActorRevision: original.revision, draft: checked.draft });
  }
  return Object.freeze({ listTemplates, preview, save });
}
