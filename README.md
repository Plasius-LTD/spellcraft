# @plasius/spellcraft

[![npm version](https://img.shields.io/npm/v/@plasius/spellcraft.svg)](https://www.npmjs.com/package/@plasius/spellcraft)
[![Build Status](https://img.shields.io/github/actions/workflow/status/Plasius-LTD/spellcraft/ci.yml?branch=main&label=build&style=flat)](https://github.com/Plasius-LTD/spellcraft/actions/workflows/ci.yml)
[![coverage](https://img.shields.io/codecov/c/github/Plasius-LTD/spellcraft)](https://codecov.io/gh/Plasius-LTD/spellcraft)
[![License](https://img.shields.io/github/license/Plasius-LTD/spellcraft)](./LICENSE)
[![Code of Conduct](https://img.shields.io/badge/code%20of%20conduct-yes-blue.svg)](./CODE_OF_CONDUCT.md)
[![Security Policy](https://img.shields.io/badge/security%20policy-yes-orange.svg)](./SECURITY.md)
[![Changelog](https://img.shields.io/badge/changelog-md-blue.svg)](./CHANGELOG.md)

Academy-gated spellcraft access, authoring, and validation boundary contracts for Plasius.

Factory helpers reject blank identifiers, unsupported enums, invalid timestamps, and malformed budget metadata at runtime before freezing public contract payloads.

Apache-2.0. ESM + CJS builds. TypeScript types included.

## Installation

```bash
npm install @plasius/spellcraft
```

## Scope

`@plasius/spellcraft` owns the authority-side boundary for:

- spellcraft access state
- academy-gated authoring readiness
- declaration preview metadata
- Player System to spellcraft authority handoff payloads
- spellcraft-owned validation and execution authority metadata
- privacy-safe specialization payloads and spellcraft throughput assumptions
- specialization decision telemetry records
- performance budget metadata for decision evaluation paths
- deterministic execution of already learned, host-authored spells

## Learned spell execution

`createSpellcraftEngine(declarations)` validates a bounded authored registry.
Omitting limits retains the 256-declaration/known-ID/target defaults. Hosts can
set independent allocation bounds when building an engine:

```ts
const engine = createSpellcraftEngine(declarations, {
  maxDeclarations: 30000,
  maxKnownSpellIds: 30000,
  maxTargets: 4096,
});
```

All three fields are required positive safe integers when supplied. Intrinsic
ceilings are 65536 declarations, 65536 known IDs and 4096 target facts; these
bound library allocations and are not fixed game balancing or population limits.
Settings are copied, so changing the caller's object cannot reconfigure an engine.
Overflow rejects without truncating. Pass the complete authenticated learned set;
selecting only the requested spell would lose knowledge when committing returned
state. Known-set equality is order-independent, while returned knowledge retains
its original order. Build/register policies outside the request path where the
host can do so safely; any construction performed after a request arrives counts
against its original deadline. These bounds neither interpret language nor grant
learned abilities, consent, world authority or calibrated confidence.

`describe(spellId, stats)` returns read-only cost, range and duration;
`evaluate(request)` checks host-resolved learned skills, MCC readiness, visible
targets, resource limits, revision/focus, cancellation and the current rollout
and capability decisions. The registered effect identifier selects host code;
declarations contain no executable expressions or model-generated resource math.

Call `commit(proposal, currentCaster, admission)` with the latest caster and
`{ featureFlagEnabled, capabilityAllowed, cancelled }` decisions. Only a proposal
minted by that engine instance can commit, once. A rejected commit consumes it.
The result contains the next caster and effect parameters, without changing the
world. The authenticated host must recheck current world/target authority and
atomically apply that state, its registered effect and the actor settlement.
Do not persist proposals or treat browser-provided caster facts as authority.

This path executes learned spells; it does not grant skills or bypass academy
authoring gates. Hosts evaluate `isekai.spellcraft.enabled` remotely. A library
installation does not enable companion spell UI or change any live control.
See [the execution decision](docs/adrs/adr-0004-learned-spell-execution.md).
See also [configured bounds](docs/adrs/adr-0005-configured-execution-bounds.md).

## Player System Handoff

The Player System may explain readiness, route a player toward academy gates,
and collect intent, but it does not become the source of truth for spell
authoring. Once a user crosses the academy gate, the handoff into
`@plasius/spellcraft` must carry the feature flag, guidance source, academy
track, readiness outcome, and requested authoring mode so spellcraft remains
the authoritative validation and execution boundary.

## Demo

```bash
npm run build
node demo/example.mjs
```

## Usage

```ts
import {
  createSpecializationDecisionTelemetryEvent,
  createSpellcraftAccessState,
  createSpellcraftGuidanceHandoff,
  createSpellcraftPerformanceBudget,
  createSpellcraftSpecializationRecord,
  defaultSpellcraftThroughputAssumptions,
  spellcraftAuthorityBoundary,
  spellcraftPrivacyScaleRollout,
} from "@plasius/spellcraft";

const access = createSpellcraftAccessState({
  academyEligible: true,
  authoringMode: "guided",
  declarationFormatVersion: "1.0.0",
});

const handoff = createSpellcraftGuidanceHandoff({
  authorityOwner: spellcraftAuthorityBoundary.authorityOwner,
  featureFlagId: spellcraftAuthorityBoundary.featureFlagId,
  guidanceSource: "player-system",
  academyTrack: "academy.evocation",
  readiness: "eligible",
  declarationFormatVersion: access.declarationFormatVersion,
  requestedAuthoringMode: access.authoringMode,
  handoffSummary:
    "Player System guidance has confirmed academy readiness and is yielding authority to spellcraft.",
});

const specialization = createSpellcraftSpecializationRecord({
  casterSubjectId: "caster-sub-1",
  academyNodeId: "academy-1",
  specializationId: "sigil-weaving",
  authoringMode: access.authoringMode,
  declarationFormatVersion: access.declarationFormatVersion,
  updatedAtIso: new Date().toISOString(),
});

const budget = createSpellcraftPerformanceBudget({
  stage: "declaration-validation",
  targetP95Ms: 75,
  hardTimeoutMs: 150,
  cacheable: false,
  maxDependencyCalls: 2,
});

const event = createSpecializationDecisionTelemetryEvent({
  decisionId: "decision-1",
  stage: "authoring-mode-selection",
  outcome: "allowed",
  durationMs: 32,
  academyEligible: access.academyEligible,
  authoringMode: access.authoringMode,
  declarationFormatVersion: access.declarationFormatVersion,
  observedAt: new Date().toISOString(),
});

console.log(spellcraftPrivacyScaleRollout.featureFlagId);
console.log(defaultSpellcraftThroughputAssumptions.maxDeclarationValidationsPerMinute);
console.log(handoff.guidanceSource, specialization.specializationId);
console.log(budget.targetP95Ms, event.stage);
```

## Privacy And Throughput Baseline

The package exports an inherited rollout descriptor for the cross-repo feature
flag `isekai.training-progression.privacy-scale.enabled`.

When that rollout is enabled, package consumers should prefer the minimal
`SpellcraftSpecializationRecord` contract:

- `casterSubjectId` is the only player-linked identifier and is expected to be
  pseudonymous
- profile names, chat text, raw spell declarations, and contact data are
  outside the package contract
- `spellcraftFieldPolicies` documents the retention and sensitivity expectation
  for every exported specialization field
- `defaultSpellcraftThroughputAssumptions` publishes the validated authoring,
  specialization, and declaration-validation envelope used by the package docs
  and tests

## Governance

- ADRs: [docs/adrs](./docs/adrs)
- TDRs: [docs/tdrs](./docs/tdrs)
- Design notes: [docs/design](./docs/design)

<!-- BEGIN PLASIUS RELEASE INTEGRITY -->
## Release integrity

CI keeps the administrative contributor registry outside Git and npm package
artifacts using exact, case-normalised path checks. Reviewed CI runs on explicit
GitHub-hosted runners with package-manager caching disabled; fork PR code is
denied. Publication uses the GitHub-hosted `production` job with Node 24 and
pinned npm 11.6.2. It is token-free and proceeds only while the prepared SHA
is the exact `main` head after successful push-triggered CI. Do not dispatch CD
until the npm trusted-publisher binding is verified.
<!-- END PLASIUS RELEASE INTEGRITY -->

## Authoritative material response

After admission, resolve the first physical target on the host. Apply the committed result once at the current simulation time. Use zero fuel for inert materials. Damage and health are integer units selected by the host. One unit per millisecond could represent a thousandth of a hit point. Duration is rounded down to whole milliseconds with a one-hour maximum. An active fire never stacks or restarts.

```ts
import { advanceSpellMaterial, resolveSpellImpact, type SpellcraftCommitted, type SpellMaterialState } from "@plasius/spellcraft";
const profile = { heatId: "heat", quenchId: "water", damagePerMs: 1 };
export function applyHit(state: SpellMaterialState, nowMs: number, sequence: number, cast: SpellcraftCommitted) {
  const current = advanceSpellMaterial(profile, state, nowMs);
  return resolveSpellImpact(profile, current, { atMs: nowMs, sequence, contact: "hit", cast });
}
```

Initialise each target with targetId, atMs, sequence 0, health, fuelMs and burnMs 0. Persist the profile version. Advance to the authoritative simulation clock even when a target is invisible or muted. A hit requires a matching target and clock and a strictly newer, stable target sequence. Misses and blocked casts consume their sequence without applying heat. Invalid and stale impacts leave state unchanged. Invalid state, profile or backwards advance throws RangeError. A spent or destroyed target cannot reignite.

Only call this API with trusted host data. The host must enforce the existing capabilities, order events, and atomically store the settlement, target state and retry receipt. Return the previous receipt on duplicate requests. A new sequence for the same command would defeat replay protection. On reconnect advance from the last stored clock without replaying ignition audio. See [design and scope](docs/design/material-response.md).

### Learned spellbook receipt preparation

Use `createSpellbook(maxEntries?)` for a bounded, detached private spellbook
snapshot and grant/revoke candidate preparation. This does not depend on
the optional companion rollout. The world/academy must independently issue
and authenticate a versioned `spellbookAuthorityReceipt` with immutable
evidence reference, actor, spell definition revision, and expected actor and
book revisions. Retrieve that trusted receipt separately from any proposed
request. Then call `prepare(committedBook, requestedReceipt, authenticatedReceipt, current)`.
The current host context supplies Evolution II-or-later eligibility,
prerequisites, canonical capability and declaration revision for new learning.

A prepared next snapshot is **not a grant or commit**. The host must validate
current authority and atomically compare and store the actor/book revision and
receipt. Identical committed receipt redelivery reconciles without awarding
again. Conflicting receipts, old actor or declaration revisions and duplicate
spell identities are rejected. An independently authenticated revocation
retains the grant and its withdrawal evidence; it can remove eligibility even
after the actor loses the prerequisites for new learning. No implicit
definition upgrade or regrant is performed.

Supply the actual committed snapshot and current authenticated declaration revision
registry to `knownSpellIds(book, definitions)` for the existing execution engine;
revoked, missing and outdated definition IDs are excluded. A saved draft or preview is
not a receipt. Preserve complete historical evidence (capacity exhaustion
fails closed), and never treat parsing or candidate preparation as authority.
Alias confirmation/collision and native storage integration remain host work.

See [ADR-0009](docs/adrs/adr-0009-evidence-bound-spellbook.md).

### Academy spell draft editor (no casting)

Use `createSpellDraftEditor(editionRevision, templates, limits?)` with the
existing trusted registered SpellForm declarations and ordered components.
The host resolves the current Evolution IV and academy readiness, the existing
Spellcraft access/handoff, the companion feature and capability decisions, the
allowed template IDs, learned component IDs, current actor/root revision and
MCC stats. A local template choice supplies only the exact edition/template
revision and ordered component IDs. `listTemplates(current)` shows available
approved templates. `preview(selection, current)` validates a complete allowed
selection and describes compiler-derived cost/range/duration without a target,
learned spell ID, casting resource settlement or world mutation.

Explicit `save(review, selection, current)` consumes its original preview and
revalidates current actor, edition, readiness, selection and parameters. A valid
result is an inert save candidate, not a learned spell, skill award, cast
proposal or persistence receipt. The host must atomically store that candidate
against its expected revisions and use a separate authorized academy grant
before the execution engine recognizes the learned spell. Missing detail,
unsupported/forged components, changed template and withdrawn readiness fail
closed. Do not persist/replay the in-process preview object. No new spell
grammar, authored cost or canonical threshold is added.

See [ADR-0008](docs/adrs/adr-0008-authoring-only-draft-editor.md). The existing
learned composition and Stage I authored casting stay unchanged.

### Learned composition

Register each authored form with `createSpellComposer(forms, limits?)`. Supply the same host-controlled `SpellcraftEngineLimits` as the cast engine for complete knowledge and target snapshots. Omitting them preserves the engine defaults. Flatten its ordered
layers as principle, behaviour, carrier and control IDs. Call
`preview(study, ids, cast)` and, after explicit confirmation,
`confirm(review, currentStudy, currentIds, currentCast)`. The trusted host
supplies current learning, eligibility, fatigue, target visibility and caster
state on both calls. A rejected confirmation consumes its review.

Persist the ordered IDs, never a review object. The host must atomically
commit the returned caster and applicable world change against the expected
revision, deduplicate the decision and revalidate restored data. Registration
does not teach a spell, authorize arbitrary combinations or mutate a world.

### Finite wet-surface cooling and recovery

The same committed impact boundary supports cold/warm settlement of a finite,
host-owned surface water quantity. This is a discrete water/ice phase witness,
not a fluid or heat-transfer solver. A dry target is an inert control.
`freezeUnitsPerMs` and `thawUnitsPerMs` are authored, positive integers (up to
1,000,000); combined liquid and ice cannot exceed 1,000,000,000 integer units.
Only the game chooses their physical scale, target inventory, rates and consequences.

```ts
import {
  advanceSpellWaterPhase,
  resolveSpellWaterImpact,
  type SpellImpact,
  type SpellWaterPhaseState,
} from "@plasius/spellcraft";

const profile = {
  freezeId: "cold", thawId: "warm",
  freezeUnitsPerMs: 3, thawUnitsPerMs: 2,
};

export function applyWaterContact(state: SpellWaterPhaseState, impact: SpellImpact) {
  // impact must be created by the trusted host after current capability,
  // learned declaration, resource and first-solid contact checks.
  const current = advanceSpellWaterPhase(profile, state, impact.atMs);
  return resolveSpellWaterImpact(profile, current, impact);
}
```

Initialise a target-local state with stable targetId, sequence, atMs,
liquidWaterUnits, iceWaterUnits and freezeMs. A fresh authorized cold hit on
liquid starts a finite cooling interval, without refreshing an active one.
During that interval liquid converts to ice at the authored rate; after expiry,
or a distinct warm hit that ends cooling early, ice returns to liquid at the
authored recovery rate. No water is created, removed or implicitly transferred.
The returned phase quantities are authoritative state outputs: hosts may use
them for collision/friction, navigation, environmental rendering and sounds,
without allowing observers to change settlement. All effects are bounded,
absolute-clock and integer; serialization/recovery, sequenced event replay and
replicas produce the same result irrespective of rendering or time partitioning.
Persist the profile version, host sequence, state and exactly-once cast receipt
in the same host transaction; retries reuse that receipt, not a fresh event.
A sequence is target-local: never reuse it for a new impact on that target or
use it as a cross-target transaction guarantee. Do not infer a contact from pixels.
This does not register a spell, update a live game, model a volumetric pool,
or count distinct spell catalogue rows without host consequence and presentation
evidence. See [ADR-0007](docs/adrs/adr-0007-bounded-water-phase.md).

### Finite anchored coherence settlement

`prepareAnchoredCoherenceFieldV1`, `advanceAnchoredCoherenceFieldV1` and
`cancelAnchoredCoherenceFieldV1` prepare detached region/thread/field
snapshots from **already host-reviewed** committed effect data. They do not
register spells, derive a field radius from cast reach, admit a client cast,
or grant an ability. The host supplies a verified marked-point anchor,
immutable region cells and explicitly reviewed coverage with a bounded
integer radius, buffer rate, capacity and thread cost. Coordinates are
integer millimetres; the approved membership must fit the supplied radius.
No wall occlusion or force rule is inferred. The effect is fixed at its
marked point; changing a covered cell's position or removing it fails
closed. An active field cannot be overwritten or relocated.

The finite candidate implementation uses a **reversible per-source buffer**:
canonical sorted covered cells transfer exact integer active environmental
intensity to bounded buffered intensity until the host-reviewed capacity
saturates. The region's sum of active and buffered units is unchanged;
outside cells and the caster's fatigue/chaos channels are not changed.
Duration is based on the existing committed effect's finite seconds
converted to simulation milliseconds, not wall time. One field per admitted
region/actor is supported; the host arbitrates overlapping fields. The
canonical anchored example reserves one reviewed thread; the generic helper
checks the exact supplied cost against the existing actor thread capacity.
Unstable overdraw is unsupported and rejects rather than inventing its
field failure dynamics.

```ts
const prepared = prepareAnchoredCoherenceFieldV1(region, reviewedActivation, {signal});
// Atomically persist prepared + existing cast.caster + operation receipt
// at the host's expected region/caster revision. No debit is done here.
const advanced = advanceAnchoredCoherenceFieldV1(prepared, reviewedTick);
// At the already-advanced simulation clock, host can explicitly cancel:
const cancelled = cancelAnchoredCoherenceFieldV1(advanced, reviewedCancellation);
```

An elapsed interval moves no more than the remaining capacity and authored
units/ms. Splitting an interval without external world changes yields the
same material/field quantity. Expiry or cancellation releases only the
field's reserved threads and returns its exact buffered intensity to the
source cells; no chaos disappears or cast reserve is refunded. This
reversible buffering is a conservative candidate settlement policy, not a
new canonical chaos redistribution formula. The host owns effects on
reliability, fatigue and leyline circulation, actual member/geometry
eligibility, and external chaos emissions. Step the field to the exact
host clock before applying those changes; never remove a buffered source
or move its geometry without first settling/cancelling.

Each operation compares an expected revision; repeated unchanged-time
advance does not advance it. The region retains monotonic sequence and
committed caster revision watermarks after expiration. Prepare from the
same base deterministically for recovery, and let the authoritative host
persist caster/region/thread state and deduplicate durable operation IDs
atomically. This library does not replace authority, save storage, effect
registration or actual game transport. See
[ADR-0010](docs/adrs/adr-0010-anchored-coherence-field.md).

Independent native qualification: install the candidate archive in a clean
folder with published `@plasius/gpu-world-generator@0.2.0`,
`@plasius/gpu-physics@0.2.0`, `@plasius/gpu-model-renderer@0.9.0`,
`@plasius/game-runtime@0.3.0`, and optionally `@plasius/gpu-renderer@0.3.1`.
Copy and run `demo/anchored-coherence-native-consumer.mjs` with Node24+.
The optional physical WebGPU diagnostic uses existing Playwright via
`PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node anchored-coherence-physical-probe.mjs`
after copying that demo script alongside the generated native-batches.json.
The fixture declaration, radius, rates and values are synthetic only,
never registration or game-balance proposals.

### Mobile self-attached coherence aura

The additive mobile region wraps the same validated environmental ledger with
the authoritative host body revision and millimetre position. The canonical
self-attached Mantle reserves two sustained threads; numeric radius, finite
rate/capacity, duration and compact cast cost remain explicit trusted host
inputs, never class-derived defaults. The host supplies a genuine committed
self-targeted cast and verified loaded-world body move. A move settles the
previous coverage through the current host clock, restores each departing
cell's own buffered intensity, preserves overlap and begins new coverage only
at the new position; no retroactive reduction, relocation or destruction of
chaos. Same-clock moves still advance the aggregate revision once. Expiry or
cancel returns local buffers and only this aura's threads, with no cast refund.
Missing/blocked paths, stale body or region, and fixed/non-self fields reject.
Persist the body transition, actor cost, region and operation receipt together
using the host's authoritative CAS; this port neither moves a body nor supplies
a collision or canonical spell registration. See ADR-0010.

### Finite world effect preparations

Use `prepareWorldEffectV1(snapshot, request)` for a bounded Vitality
restoration, timed Spatial anchor or finite illumination settlement. Profile
IDs and amounts come from the trusted current authored declaration, not this
package. The host supplies a genuine committed execution result, its current
pre-cast actor, current capability and cancellation decision, an independently
checked native contact/target eligibility and the aggregate world revision.

The candidate is immutable and pure. The host must atomically compare and swap
the actor, source stock, target/body/emitter, effect state and durable decision
receipt. A failed preparation or failed host write does not commit the caster.
Do not expose the preparation as a client-authority endpoint. The aggregate
snapshot is scoped to one source actor and target; shared resources across
targets require the host's actual source revision/transaction. The package does
not authenticate client-shaped committed cast objects.

Vitality transfers integer units from the finite source to a living target up
to its declared missing health and profile limit; no resurrection, free
healing, or implicit resource regeneration. The timed anchor is a current-body
state; the native movement/collision host must enforce it, rather than inferring
a force or a permanent world edit. Illumination deducts finite integer energy
into a cumulative emitted ledger and declares a bounded active interval;
the native visibility/light/occlusion host determines actual perception.
`advanceWorldEffectV1` expires timed states on the absolute simulation clock.
`cancelWorldEffectV1` releases an independently authorized active state without
refunding consumed stock. A current learned spell remains distinct from a
saved draft. No canonical spell, price, balance or game grant is introduced.

See [ADR-0011](docs/adrs/adr-0011-finite-world-effects.md).

### Finite sustained Vitality regeneration

The interpretation matrix's Vitality + Sustain regeneration is distinct from
instantaneous restoration: one genuine learned cast admits a finite current
window and host-approved thread reservation; no healing occurs until actual
simulation time passes. Integer source stock transfers only to missing living
health at the host-approved rate, preserving total source plus transferred
units. Full health spends nothing, with the thread held until expiry; actual
later health changes can be treated only in subsequent elapsed time. Host must
advance to the injury timestamp and provide independently verified current
external health receipt (no package damage/health authority or resurrection).
Depletion/death/cancel/expiry release exactly this effect's threads and no
committed cast refund. No default canonical rate, price, ID or entitlement is
introduced. Persist the actual actor, target, source and durable operation
receipt together under host CAS.

### Finite material and water world settlements

`prepareMaterialFluidWorldEffectV1(snapshot, request)` checks a host-prepared,
revisioned material placement/salvage or bounded water draw/release projection.
The host first uses the actual authorized inventory, collision/placement and
fluid ports; the package checks the resulting full aggregate projection and
current learned committed cast. It does not implement a stock exchange,
generate solids, solve flow or create/destroy water. The stable target is the
host's versioned grid/region identity, with independently reviewed selected
cell indices on the trusted receipt. Grid identity binds dimensions, ordering,
capacity and material kind; never use a renderer shell or visual water sample
as authoritative collision/volume.

A dry placement consumes exactly the selected new owned material units and
cannot overlap bodies or existing/wet solids. Salvage restores exactly the
selected whole owned placement and its units; no free terrain extraction,
partial orphan or arbitrary ownership claim. Water draw/release transfers only
one eligible open native cell's finite integer volume and a finite vessel,
leaving material and all other cells unchanged. The host's actual fluid
transport and subsequent interaction determine resulting world behavior.
Inventory, placement, boundary, fluid and vessel revisions are checked
independently; actual component CAS and authentic receipt/decision journal
remain the host's responsibility. `restoreMaterialFluidWorldSnapshotV1`
validates and copies persisted projections for revalidation. No authored spell,
cost or live grant is introduced. See [ADR-0012](docs/adrs/adr-0012-finite-material-fluid-effects.md).

### Native spatial plans and dynamic anchored burning

`prepareSpatialWorldEffectV1` checks a trusted host's actual collision-prepared
repulsion path or finite emitter-local silence profile. Repulsion checks
current body and aggregate revisions, bounded exact integer-millimetre
collinearity, positive progress, loaded swept path and clear endpoint. The host
owns the actual native collision query and must reject an anchored body,
missing tiles or invalid occupancy before committing the checked position.
It is not a general force/impulse solver. Silence stores a reviewed finite
local attenuation envelope with a nontrivial acoustic change and bounded
duration; actual spatial audio/perception uses the current emitter transform
and native collision acoustic path. No global audio or microphone controls.
`advanceSpatialSilenceV1` and `cancelSpatialSilenceV1` clear only that envelope.

`prepareBurnZoneV1` starts a fixed native anchor, with an explicit finite
reserved thread count and reviewed coverage, from a genuine committed cast.
On each `advanceBurnZoneV1`, advance all admitted material clocks through
the existing material engine, then apply one matching impact to newly entered
eligible native contacts within radius. Existing contacts and still-burning
reentrants do not refresh fire. Exit is not healing or undoing damage already
applied; expiry, anchor loss or `cancelBurnZoneV1` releases only the reserved
threads. The trusted host supplies actual current native contacts and
authoritative material roster; no new fire solver or full canonical
projectile/decay stage chain is declared.

These pure preparations share the current learned cast/contact/actor
validator and revision fences. Commit actual actor cost, current body or
material state, thread/field state, profile revision and durable decision
receipt in the host's real CAS; discard if any actual native or storage gate
fails. Use restore helpers to validate serialized snapshots, never treat
saved client shape as authority. No authored ID/rate or live grant is
introduced. See [ADR-0013](docs/adrs/adr-0013-spatial-burn-zone-effects.md).

### Cognitive wakefulness preparation

The authoritative interpretation matrix allows a Cognitive wakefulness state;
this additive provisional host effect is not a registered compact spell or
pricing rule. A current learned, committed, eligible cast may temporarily make
a naturally sleeping but wake-capable actor awake, only for self or a separately
consent-authorized target (prior permission for a sleeping target). The genuine
host target-state revision and existing aggregate/actor receipt fences apply.
Natural rest remains independently host-owned: actual natural waking persists
after the effect expires; loss of wake capability removes the overlay. Cancel
and expiry do not refund the settled cast. No sleep deprivation rate, world
mind control, new observation truth, knowledge grant or actor permission is
inferred. Ordinary host native visibility and knowledge rights remain required
for current observations; a pure helper rejects stale observer/body/world/time.
Persist the actor debit, cognitive state and operation receipt atomically via
the host's existing CAS. See ADR-0014.
