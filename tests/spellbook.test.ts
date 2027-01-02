import { expect, it } from "vitest";
import { createSpellbook, createSpellcraftEngine, createSpellDraftEditor, createSpellcraftAccessState, createSpellcraftGuidanceHandoff, type SpellbookAuthorityReceipt, type SpellbookContext, type SpellcraftDeclaration } from "../src/index.js";
const actorId = "disposable-actor";
const definitions = [{ spellId: "identify-mark", declarationRevision: "definition-v1" }, { spellId: "another-spell", declarationRevision: "definition-v1" }];
const grant: SpellbookAuthorityReceipt = { type: "spellbookAuthorityReceipt", version: "1.0.0", kind: "grant", receiptId: "grant-one", evidenceRef: "world-practice-one",
  actorId, spellId: "identify-mark", declarationRevision: "definition-v1", expectedActorRevision: 10, expectedBookRevision: 0 };
const current: SpellbookContext = { actorId, actorRevision: 10, evolutionIIOrLater: true, prerequisitesMet: true, capabilityAllowed: true, declarationRevision: "definition-v1" };
const declaration: SpellcraftDeclaration = {
  type: "spellcraftDeclaration", version: "1.0.0", spellId: "identify-mark", effectId: "reveal", targetKind: "self",
  reserve: { base: 31, masteryDiscount: 2, minimumCost: 14, minimumReserve: -40, floor: -45 },
  range: { base: 9, memory: 4, power: 2, maximum: 1000 }, duration: { base: 3, concurrency: 1, maximum: 60 },
  chaos: { overdrawFactor: 0.36, maximum: 100 }, mastery: { gain: 1, maximum: 9 }, readiness: { memory: 1, power: 1, concurrency: 1 },
};
const revoke: SpellbookAuthorityReceipt = { ...grant, kind: "revoke", receiptId: "revoke-one", evidenceRef: "world-revocation-one",
  grantReceiptId: "grant-one", expectedActorRevision: 11, expectedBookRevision: 1 };
function cast(knownSpellIds: readonly string[]) {
  const engine = createSpellcraftEngine([declaration]);
  return engine.evaluate({ type: "spellcraftCast", version: "1.0.0", decisionId: "cast", spellId: "identify-mark", targetId: actorId,
    caster: { actorId, revision: 11, focusEpoch: 1, reserve: 100, chaos: 0, memory: 1, power: 1, concurrency: 1, mastery: 0, knownSpellIds },
    expectedRevision: 11, expectedFocusEpoch: 1, featureFlagEnabled: true, capabilityAllowed: true, cancelled: false,
    targets: [{ targetId: actorId, kind: "self", distance: 0, visible: true }] });
}
function fixture() {
  const book = createSpellbook(), empty = book.create(actorId);
  const prepared = book.prepare(empty, grant, structuredClone(grant), current);
  expect(prepared.status).toBe("prepared");
  if (prepared.status !== "prepared") throw Error("not prepared");
  return { book, empty, prepared, learned: book.restore(prepared.next) };
}
it("prepares a single authoritative grant, leaves original unchanged and derives learned IDs only after host commit", () => {
  const { book, empty, prepared, learned } = fixture();
  expect(prepared).toMatchObject({ expectedActorRevision: 10, expectedBookRevision: 0 });
  expect(empty.entries).toEqual([]);
  expect(book.knownSpellIds(empty, definitions)).toEqual([]);
  expect(cast(book.knownSpellIds(empty, definitions))).toMatchObject({ reason: "not-learned" });
  expect(book.knownSpellIds(learned, definitions)).toEqual(["identify-mark"]);
  const staleDefinitions = [{ spellId: "identify-mark", declarationRevision: "definition-v2" }];
  expect(book.knownSpellIds(learned, staleDefinitions)).toEqual([]);
  expect(cast(book.knownSpellIds(learned, staleDefinitions))).toMatchObject({ reason: "not-learned" });
  expect(book.knownSpellIds(learned, [])).toEqual([]);
  expect(() => book.knownSpellIds(learned, [definitions[0]!, definitions[0]!])).toThrow("invalid-spellbook-definitions");
  expect(() => book.knownSpellIds(learned, [{ ...definitions[0]!, declarationRevision: "" }])).toThrow("invalid-spellbook-definitions");
  expect(() => book.knownSpellIds(learned, new Array(1))).toThrow("invalid-spellbook-definitions");
  expect(book.prepare(learned, grant, grant, { ...current, actorRevision: 9 }).status).toBe("stale");
  expect(cast(book.knownSpellIds(learned, definitions))).toMatchObject({ status: "admitted", cost: 31 });
  expect(learned.entries[0]?.grant).toEqual(grant);
  expect(book.restore(JSON.parse(JSON.stringify(learned)))).toEqual(learned);
  expect(Object.isFrozen(learned.entries[0]?.grant)).toBe(true);
  expect(book.prepare(learned, grant, grant, { ...current, actorRevision: 11 })).toEqual({ status: "duplicate", receipt: grant });
  expect(book.prepare(learned, { ...grant, receiptId: "another", expectedBookRevision: 1, expectedActorRevision: 11 },
    { ...grant, receiptId: "another", expectedBookRevision: 1, expectedActorRevision: 11 }, { ...current, actorRevision: 11 })).toMatchObject({ status: "conflict" });
});
it("rejects fabricated, stale, draft/preview-shaped and unauthorized learning without granting anything", () => {
  const { book, empty } = fixture();
  for (const change of [{ evolutionIIOrLater: false }, { prerequisitesMet: false }, { capabilityAllowed: false }]) {
    expect(book.prepare(empty, grant, grant, { ...current, ...change }).status).toBe("denied");
  }
  expect(book.prepare(empty, grant, null, current).status).toBe("invalid-receipt");
  expect(book.prepare(empty, { ...grant, evidenceRef: "fabricated" }, grant, current).status).toBe("denied");
  expect(book.prepare(empty, { status: "save-candidate", actorId, expectedActorRevision: 10, draft: { spellId: "identify-mark" } }, grant, current).status).toBe("invalid-receipt");
  expect(book.prepare(empty, grant, grant, { ...current, actorRevision: 11 }).status).toBe("stale");
  expect(book.prepare(empty, grant, grant, { ...current, declarationRevision: "definition-v2" }).status).toBe("stale");
  expect(book.prepare(empty, grant, grant, { ...current, actorId: "other" }).status).toBe("denied");
  expect(book.knownSpellIds(empty, definitions)).toEqual([]);
});
it("preserves immutable historical revocation, reconciles redelivery and never resurrects old learned IDs", () => {
  const { book, learned } = fixture();
  // Withdrawal must remain possible even when current learning eligibility was lost.
  const blocked = { ...current, actorRevision: 11, capabilityAllowed: false, evolutionIIOrLater: false, prerequisitesMet: false };
  const result = book.prepare(learned, revoke, structuredClone(revoke), blocked);
  expect(result.status).toBe("prepared");
  if (result.status !== "prepared") throw Error("not prepared");
  const revoked = book.restore(JSON.stringify(result.next));
  expect(revoked.entries[0]).toEqual({ grant, revocation: revoke });
  expect(book.knownSpellIds(revoked, definitions)).toEqual([]);
  expect(cast(book.knownSpellIds(revoked, definitions))).toMatchObject({ reason: "not-learned" });
  expect(book.prepare(revoked, revoke, revoke, { ...blocked, actorRevision: 12 })).toEqual({ status: "duplicate", receipt: revoke });
  expect(book.prepare(revoked, grant, grant, { ...blocked, actorRevision: 12 })).toEqual({ status: "duplicate", receipt: grant });
  expect(book.knownSpellIds(revoked, definitions)).toEqual([]);
  const conflict = { ...revoke, evidenceRef: "different-evidence" };
  expect(book.prepare(revoked, conflict, conflict, { ...blocked, actorRevision: 12 }).status).toBe("conflict");
  const different = { ...revoke, receiptId: "revoke-two", expectedActorRevision: 12, expectedBookRevision: 2 };
  expect(book.prepare(revoked, different, different, { ...blocked, actorRevision: 12 }).status).toBe("conflict");
  expect(book.prepare(learned, { ...revoke, grantReceiptId: "foreign" }, { ...revoke, grantReceiptId: "foreign" }, blocked).status).toBe("conflict");
});
it("rejects malformed state, unknown evidence and exhausted bounded history without activating getters", () => {
  const { book, learned } = fixture();
  const limited = createSpellbook(1);
  const newGrant = { ...grant, receiptId: "grant-two", spellId: "other-spell", evidenceRef: "practice-two", expectedBookRevision: 1, expectedActorRevision: 11 };
  expect(limited.prepare(learned, newGrant, newGrant, { ...current, actorRevision: 11 }).status).toBe("capacity");
  const invalids = [
    { ...learned, actorId: "other" }, { ...learned, revision: 3 }, { ...learned, entries: [...learned.entries, ...learned.entries] },
    { ...learned, entries: [{ grant: { ...grant, expectedBookRevision: 1 }, revocation: null }] },
    { ...learned, revision: 2, entries: [{ grant, revocation: { ...revoke, expectedActorRevision: 9 } }] },
  ];
  for (const raw of invalids) expect(() => book.restore(raw)).toThrow();
  expect(book.prepare({ ...learned, revision: 3 }, grant, grant, current).status).toBe("invalid-state");
  expect(() => createSpellbook(0)).toThrow();
  let invoked = false;
  const active = Object.defineProperty({ ...grant }, "evidenceRef", { enumerable: true, get() { invoked = true;return "other"; } });
  expect(book.prepare(learned, active, grant, current).status).toBe("invalid-receipt");
  expect(invoked).toBe(false);
});


it("keeps actual authoring preview/save output inert until a separate world learning receipt", () => {
  const parts = ["Cognitive", "Attach", "Projectile", "pointed-target"];
  const editor = createSpellDraftEditor("edition-1", [{ templateId: "mark", revision: "1", form: { declaration,
    layers: [{ principle: parts[0]!, behaviour: parts[1]!, carrier: parts[2]!, control: parts[3]! }], minimumMastery: 1, maximumFatigue: 5 } }]);
  const choice = { editionRevision: "edition-1", templateId: "mark", templateRevision: "1", components: parts };
  const author = { actorId, actorRevision: 10, editionRevision: "edition-1", featureFlagEnabled: true, capabilityAllowed: true, evolutionIV: true,
    access: createSpellcraftAccessState({ academyEligible: true, authoringMode: "guided", declarationFormatVersion: "1.0.0" }),
    handoff: createSpellcraftGuidanceHandoff({ authorityOwner: "spellcraft", featureFlagId: "harmony.player-system.companion-spells.enabled",
      guidanceSource: "player-system", academyTrack: "academy", readiness: "eligible", declarationFormatVersion: "1.0.0", requestedAuthoringMode: "guided", handoffSummary: "fixture" }),
    allowedTemplateIds: ["mark"], learnedComponents: parts, stats: { memory: 1, power: 1, concurrency: 1, mastery: 1 } };
  const preview = editor.preview(choice, author), saved = editor.save(preview, choice, author);
  expect(saved.status).toBe("save-candidate");
  const book = createSpellbook(), original = book.create(actorId);
  expect(book.prepare(original, saved, saved, current).status).toBe("invalid-receipt");
  expect(book.prepare(original, preview, preview, current).status).toBe("invalid-receipt");
  expect(book.knownSpellIds(original, definitions)).toEqual([]);
  expect(cast(book.knownSpellIds(original, definitions))).toMatchObject({ reason: "not-learned" });
  const accepted = book.prepare(original, grant, grant, current);
  expect(accepted.status).toBe("prepared");
});

it("separate grants remain independent when one is revoked; canonical storage reordering is stable", () => {
  const { book, learned } = fixture();
  const second = { ...grant, receiptId: "grant-two", evidenceRef: "world-practice-two", spellId: "another-spell", expectedBookRevision: 1, expectedActorRevision: 11 };
  const next = book.prepare(learned, second, second, { ...current, actorRevision: 11 });
  expect(next.status).toBe("prepared");
  if (next.status !== "prepared") throw Error("missing second receipt");
  const two = book.restore({ ...next.next, entries: [...next.next.entries].reverse() });
  expect(book.knownSpellIds(two, definitions)).toEqual(["another-spell", "identify-mark"]);
  const withdrawal = { ...revoke, expectedBookRevision: 2, expectedActorRevision: 12 };
  const after = book.prepare(two, withdrawal, withdrawal, { ...current, actorRevision: 12 });
  expect(after.status).toBe("prepared");
  if (after.status !== "prepared") throw Error("missing withdrawal");
  expect(book.knownSpellIds(after.next, definitions)).toEqual(["another-spell"]);
  const wrongDeclaration = { ...withdrawal, declarationRevision: "other" };
  expect(book.prepare(two, wrongDeclaration, wrongDeclaration, { ...current, actorRevision: 12 }).status).toBe("conflict");
  const oldBook = { ...withdrawal, expectedBookRevision: 1 };
  expect(book.prepare(two, oldBook, oldBook, { ...current, actorRevision: 12 }).status).toBe("stale");
  expect(book.restore(after.next)).toEqual(after.next);
});

it("fails closed for malformed or oversized receipt and snapshot representations", () => {
  const { book, learned } = fixture(), limited = createSpellbook(1);
  const badRevocation = { ...revoke, grantReceiptId: "wrong" };
  const malformed = [
    { ...learned, type: "other" }, { ...learned, entries: null },
    { ...learned, entries: new Array(1) },
    { ...learned, entries: Object.assign([...learned.entries], { other: true }) },
    { ...learned, entries: Object.defineProperty([...learned.entries], "0", { get() { throw Error("getter"); }, enumerable: true }) },
    { ...learned, entries: Object.assign([...learned.entries], { [Symbol("extra")]: true }) },
    { ...learned, entries: [{ grant, revocation: badRevocation }], revision: 2 },
    { ...learned, entries: [{ grant, revocation: { ...revoke, expectedBookRevision: 0 } }], revision: 2 },
  ];
  for (const value of malformed) expect(() => book.restore(value)).toThrow("invalid-spellbook-snapshot");
  expect(() => limited.restore(" ".repeat(2600))).toThrow();
  expect(() => limited.restore("é".repeat(1400))).toThrow();
  expect(() => createSpellbook(65537)).toThrow();
  const wrong = { ...revoke, grantReceiptId: revoke.receiptId };
  expect(book.prepare(learned, wrong, wrong, current).status).toBe("invalid-receipt");
  expect(book.prepare(learned, new Proxy({}, { getOwnPropertyDescriptor() { throw Error("unavailable"); } }), grant, current).status).toBe("invalid-receipt");
  expect(book.prepare(learned, grant, grant, { ...current, actorRevision: -1 }).status).toBe("denied");
  expect(book.restore(Object.assign(Object.create(null), learned))).toEqual(learned);
  expect(() => book.restore(Object.assign(Object.create({ prototype: "foreign" }), learned))).toThrow();
});
