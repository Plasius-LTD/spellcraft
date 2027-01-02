# ADR-0013: Native spatial effect plans and dynamic anchored burn-zone settlement

Status: Proposed, package source only. Reuses ADR-0011/0012 shared trusted
current cast validation. Contributes to
[Hearthward #2655](https://github.com/Plasius-LTD/plasius-ltd-site/issues/2655).
MCC interpretation matrix §5.3 includes Spatial reversed Pull and silence
and §5.1 includes Thermal Sustain. Declaration format §8.3 includes a
projectile-to-burn-zone example. This is the discrete native host effect
substrate, not the full canonical stage compiler.

## Decision
No physics/audio provider dependencies or duplicate solvers. The trusted
native world supplies actual collision/path and material contact evidence.
The package validates immutable aggregate candidates, current actor and cast,
profile, capability/cancellation, contact/eligibility, revision/clock/sequence
and durable decision fence.

- Spatial repulsion: the body snapshot uses a stable actor-target/body identity,
  current body revision and exact integer-millimetre position. The native host
  supplies its independently verified loaded path, swept collision and clear
  occupancy endpoint. The actual result follows the reviewed intended
  displacement with positive, exact collinear bounded progress (BigInt
  cross/dot checks), with no teleport or overshoot. Anchoring, incomplete
  coverage and unverified/zero displacement reject. This is a checked
  discrete displacement, not physical force integration or arbitrary movement.
- Silence: store a finite reviewed nontrivial local acoustic material envelope
  around the current stable emitter, with half-extents, transmission,
  absorption and low-pass coefficients. No global mute, voice access, player
  control or actual audio rendering is owned here. Host uses the real native
  collision/acoustic direct path and derives envelope bounds from emitter
  transform. Absolute expiry or independently authorized cancellation releases
  only this envelope.
- Dynamic burn zone: store fixed anchor and radius, finite current reviewed
  field/thread occupancy and actual committed cast receipt in private host
  state. Host supplies complete sorted unique current native target contacts
  and eligible material roster; check integer geometry radius and target
  membership independently. On a clock tick, reuse advanceSpellMaterial on
  every admitted material and resolveSpellImpact only for newly entered
  current-eligible visible contacts, capped by remaining zone duration.
  An impact has a fresh target-local sequence, cannot refresh existing
  burning, and does not emit a new actor charge. Still-burning reentry does
  not restart duration. Leaving does not undo already applied material fire.
  Expiry, anchor loss or explicit authorized cancel releases exactly the
  field's thread count; previously applied finite material damage continues
  through normal material engine clock. Same-tick unchanged membership no-op.
  A native anchor location stays fixed until release; no moving area authority.

All world snapshots validate bounded own enumerable data, including explicit
dense arrays with no hidden/accessor records. The actor's actual current
learned proof and genuine engine commit remain independently host-supplied;
typed receipt shapes are not authentication. Commit actor debit, current
shared body/material/thread state, actual component revisions, profile
revision and durable receipt in one real host transaction/CAS. Do not write
any subset if native preparation or CAS fails. Revalidate restored actor and
world state against actual authority; do not serialize proposals as permission
or pass full private cast receipt to unauthorized observers. Quantity/time and
member bounds are explicit; no time-dependent loops. Current thread
availability, eligibility/rights and body/anchor physics are host-owned.

## Verification
Unit tests cover exact direction/stop and anti-teleport, hidden/invalid inputs,
stale revisions, occluded/ineligible/canceled cast, no-effect/expiry and
release. Dynamic field tests cover native roster eligibility, entry/exit and
same-clock replay, still-burning reentry, exact finite health/fuel and rounding
of remaining integer milliseconds, stable anchor and thread release on expiry,
cancel and loss. Native consumer uses actual published swept voxel path,
actual game-audio-spatial material path, moving PVOX target contacts and
released Game Runtime lost ACK/restart per effect. No authored spell/rates,
player grants, provider calls, deployments or version bump.
