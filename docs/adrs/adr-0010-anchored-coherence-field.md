# ADR-0010: Finite reversible anchored coherence preparation

Status: Accepted for candidate package scope (Task #71; release and consumer
authority/adoption remain separate).

## Context

MCC canonical docs (site Design/Isekai/19 §8.4 and 17 §16.1) describe an
Anchored Stabiliser Field: fixed marked-point local suppression, one
sustained thread and finite duration. The mobile attached aura is a different
declaration (§8.5/16.2) and is not implemented here. Doctrine of Chaos §XIV
requires that chaos cannot be eliminated, only buffered/damped/redistributed;
environmental chaos differs from caster fatigue. Existing committed cast
ports return effect identity, target, reach, duration and caster debit,
but do not own anchored spatial region state, active thread leases or
world instability buffering. Those are not rendered labels.

## Decision

Add independent pure anchored coherence preparation driven exclusively by
a trusted, already committed reviewed effect and host-authored profile.
No new compact spell, price, class/radius mapping, skill grant or authority.
The host verifies anchor/source, fixed cell geometry/coverage, actor and
effect identity and maintains world/caster/receipt revisions. Cast reach is
not field radius. Region has a bounded sorted list of integer-millimetre
cells. Validate exact covered positions (including after serializing), radius
using integer squared distance, bounded IDs/quantity/rate/duration, caster
commit and expected revisions. Reject unsupported unstable cast, invalid
anchor, insufficient thread capacity, active overlap/relocation, missing or
moved coverage, malformed input, stale clocks and replay.

Prepare a reversible, rate- and capacity-bounded per-source integer buffer
as conservative candidate local suppression: active+buffered total remains
exact; only reviewed cells may buffer, in deterministic sorted order. At
expiry or cancellation return exact buffered units to their original cells
and release the field's precisely reserved threads. No global chaos
destruction or permanent redistribution is inferred. One region/actor field
supported; host owns overlapping-field arbitration, actual chaos emissions,
leyline redistribution and any downstream fatigue/routing effects. The
helper neither discharges autonomous forces nor assigns wall occlusion rules.
A host must settle the active field before moving covered cells or applying
external changes on an advanced clock.

Preparation is pure and returns immutable detached records. Source caster
revision and sequence watermarks remain after field expiry; duplicate
activation of the same cast cannot reacquire threads. Host still atomically
compares whole authoritative region and caster records with a durable
operation receipt, and owns rollback/replay. No refund of a committed cast.
Technical bounds: 4096 cells, ±1e9mm coordinates, 1e9 units/cell, 1e6 units/ms,
3.6e6ms maximum duration, exactly checked integer arithmetic. These bounds
are not MCC balance values.

## Evidence

Requirement-first tests for finite suppression/saturation, split clock,
expiry/cancel, copy/serialize, geometry movement, wrong/missing coverage,
identity, unauthorized/unstable input, capacity/threads, clock, stale
watermarks and aborted operations. Fresh installed ESM/CJS native consumer
uses an explicitly synthetic compact declaration (existing test arithmetic,
never a real learned spell) with the real spell engine, native VoxelChunk
collision and native query marked-point anchor, and actual physics sphere
sweeps along a corridor. Movement stops at the physical wall; measured
active environmental units along identical positions change 500/100/200/
400/400 → 500/0/50/400/400 → original, 250 buffered, total2100 unchanged,
thread occupancy 1→2→1, existing fixture cast reserve100→69 once. Serialized
restore and independent direct replica agree; canceled and rolled-back
operations restore/retain exact state. Actual native GPU raster diagnostic
observes altered intensity values on existing physical floor cells with
unchanged collision geometry and identical restored pixels. No force,
fatigue, targeting or wall-crossing mechanic invented. All source proof
is local and does not change live flags or a player registry.

### Mobile Mantle extension

The canonical self-attached Mobile Coherence Aura (declaration format §8.5)
uses exactly two sustained threads. An additive typed mobile wrapper binds the
existing validated field/region to a current host body revision and position.
Only an actual self-targeted committed cast enters the wrapper. Host-supplied
verified loaded-world movement evidence binds its previous/new body revisions
and endpoints to the same aggregate clock/region. No teleport, collision
solver, movement execution or class-rate mapping is added.

A movement settles old coverage to its timestamp, restores the exact local
buffer of departing cells, retains overlap, and does not retroactively buffer
new cells. Unknown, empty/out-of-range coverage and blocked/missing or stale
body evidence fail closed. The host must migrate/cancel when it cannot supply
complete current coverage. Expiry/cancel use the existing shared conservation
and thread release, including movement exactly at expiry. Host-owned durable
CAS must store the body, actor debit, aggregate and operation receipt together.
Round-trip exact decimal millisecond conversion normalizes floating
multiplication error such as 1.001 seconds; genuine sub-ms values reject.
