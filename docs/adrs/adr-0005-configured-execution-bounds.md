# ADR0005: Configurable registry and learned-spell bounds

Status: Accepted; prospective release controls explicitly owner-approved and applied on 27 December 2026. Historical54/37 gaps remain open.
Story site2610 / Feature2604 / Epic2602; downstream site2618, related AI72/Story2614.
Inherit harmony.actor.knowledge.enabled(default off) for actor adoption; retain
the existing isekai.spellcraft.enabled casting authority contract unchanged.

## Gap and reuse

Released spellcraft0.2.0 already owns declared learned-cast validation, current
caster/resources/targets, one-use proposals and unchanged Identify Mark math.
Reuse that engine and Schema1.5.8. Its256 declaration/known-spell/target bounds
are hardcoded. An actor legitimately knowing more cannot be projected down to
the selected spell without risking lost abilities on commit. The intent work
targets a full30000-entry catalogue, including dynamic spells. Limits should
be game/host configuration rather than fixed prototype capacity.

## Decision

Add an optional full limits object to createSpellcraftEngine:
maxDeclarations, maxKnownSpellIds and maxTargets. Omission preserves256 defaults
and all existing valid/invalid behavior. Validate exact bounded positive integer
options, never coerce/default malformed settings or execute accessors. Copy the
configuration before use. Intrinsic implementation ceilings65536/65536/4096
bound allocations, not agreed production limits or MCC balance.

Bind request/caster array bounds to each engine's copied limits before invoking
Schema validators; no entry point may skip its explicit count guard. Requirements-
first tests exposed Schema's fixed10000-node strict budget even in public1.5.10.
Upstream Schema110/PR111 adds copied bounded strictValidationLimits; consume only
its qualified released version. Source review identified Schema's documented
global registration on every createSchema call; per-engine schema construction
would replace global contract references with whichever engine was built last.
Keep request/caster schemas shared and create them once with an explicit bounded
budget of maxNodes=65536+6*4096+128,maxDepth256, derived from intrinsic allocation
ceilings. This covers every complete supported snapshot; copied per-engine count
guards still enforce default256 or configured capacities before either schema.
Read count-bearing input properties through own data descriptors, without running
getters; leave whole-value/member checks to Schema. Recheck counts on the detached
validated output so changing proxy descriptors cannot escape per-engine bounds.
The larger strict complexity allocation applies only to these two Spellcraft
schemas, not unrelated Schema/feedback defaults. Declarations/stats stay shared.
No per-engine/per-request schema registration or construction,
selected-spell projection, chunk omission or strip-mode workaround. All earlier field,
target, authorization, cancellation, resource, focus, stale-state and proposal
ownership checks remain. Do not truncate declarations, target facts or learned
IDs; reject overflow explicitly. A returned caster preserves every known ID.
Replace quadratic known-set equality with linear membership while preserving
the prior order-insensitive set semantics and actual returned array order.
Registry/snapshot construction stays separate from inference. A host rebuilding
after request receipt must count that work in its original deadline; background
prepared data is not permission to omit actions or replace model predictions.

No new spell, world law, target shape, effect executor, resource transaction,
mastery grant, model call, catalogue provider or actor queue is added. Casting
readiness/range/cost/Chaos/mastery math and the existing root API remain stable.
The host authenticates the actual complete caster and current native world
admission, persists accepted outcomes atomically and binds registry generations.
These bounds cannot grant knowledge, consent or calibrated action confidence.

## Qualification and release

TDR0002 preserves original Identify Mark/regression vectors and declares full
30000-entry completeness, dynamic/revoked IDs, exact boundary/malformed options,
safe snapshot/once-only proposal behavior and independent native/semantic claims.
Retain actual first-run constructor/evaluate/commit timings separately; no warmup,
score cache or claim that an engine-only probe proves the full250ms host path.
All model/.90/full250ms/exact-clear/zero-wrong gates remain unchanged.

Source requires tests/strict changed-test types/lint/build/pack/audit, all coverage
metrics>=80% and every changed executable/config in real combined LCOV, docs and
source CI/review. Existing spellcraft54 records historical protected-merge/approval
gaps and forbids implicit settings/tag/approval changes. The owner explicitly approved the concrete future controls; native readbacks verify
their application, including no production admin bypass. Keep historical gaps open. No merge/release
or live adoption before prospective controls and approved main/cd.yml/production,
exact main CI and public artifact qualification. Actor controls stay off.
