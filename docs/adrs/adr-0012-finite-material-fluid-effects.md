# ADR-0012: Finite material and fluid settlement from trusted prepared receipts

Status: Proposed, additive package source only. Depends on ADR-0011's common
trusted-host world cast validation.

## Context
Hearthward [#2655](https://github.com/Plasius-LTD/plasius-ltd-site/issues/2655)
requires spells that actually affect world materials, collision and water.
MCC interpretation matrix §§5.3 and 5.7 describe Spatial retrieval/displacement
and Composition assembly/recovery. Prior private fixtures exercised finite
stock placement/removal, native collision support, actual physical WebGPU flow
and finite water inventory transfer; their fixture costs are not canon rates.

## Decision
Reuse existing world cast authority validation and add a separate pure
aggregate receipt checker, not another transfer or simulation engine. Do not
add dependencies on game-inventory, gpu-fluid, physics or renderer to
Spellcraft. The host uses actual package-specific preparation/conditional
revision ports and projects their checked results into an explicit bounded
immutable grid snapshot. The host-defined grid ID identifies exact dimensions,
indexing, unit scale and stable target/region. One profile has one reviewed
operation and maximum units; paired draw/release use one water profile.

A dense full grid projection distinguishes natural solid cells, owned
placement cells of an identified material and open cells containing finite
integer water. A source's material quantity is projected from actual
inventory, with capacity expressed in the same material units under current
host inventory policy (including other stock types). Inventory, placed
stock, collision/boundary, fluid and vessel revisions are independently
recorded. Max grid 4096 cells; quantities bounded at 10^9 integer units. Only
complete, trusted occupancy projections are accepted (not shell geometry or
rendering samples). No arbitrary material price or capacity is authored here.

- Place a new owned placement only in pre-reviewed clear dry open cells and
  move exactly the corresponding material units out of finite stock; no
  unreviewed relocation of water or body. All selected cells use the stable
  new identity, and all remaining cells are unchanged.
- Salvage exact whole prior owned placement: every cell returns to dry open,
  exact corresponding stock restored. Natural/foreign solids and partial
  orphaned or reused placement identities fail closed.
- Water draw/release transfers exactly one selected eligible open cell and
  vessel under finite capacities and fixed integer unit scale. Material
  stock and placement/collision are unchanged; nonselected cells unchanged.
  No arbitrary injection, freezing, draining unowned water, rounding or
  hidden motion. The actual fluid solver subsequently performs transport.
- Restore validates/copies the persisted projection without mutation. All
  prepare outputs deeply frozen. Intermediate component results are pure
  candidate inputs; never persist only a subset or treat this check as a
  database/permission grant.

## Host authority
The host must independently resolve actual current learned proof and cast,
current actor revision, contact/visibility, permitted cells, actual occupancy,
material/vessel ownership, finite source policies and mounting support. Pass
only a genuine cast from the released engine and actual prepared receipt; this
package cannot authenticate a client claim. The same aggregate world revision
and all underlying full inventory/placement/fluid/vessel revisions must be
conditionally committed with caster debit, projection, profile version, and
durable decision receipt. Shared stock accessed across different targets must
also use the actual common stock transaction/CAS. Rollback discards every
candidate, including local mutable fluid editor instance; read durable receipt
on lost acknowledgement, never reallocate a decision/sequence. Subsequent fluid
ticks or external world changes require fresh authoritative projections.

## Evidence and limits
Unit tests reject irregular records and descriptors, wrong operation/identity,
partial/foreign salvage, occupied/wet/solid cells, nonselected edits, stale
component revisions, incorrect stock/vessel changes, capacity and changed
actor/contact/capability. Candidate consumer uses actual released game-inventory
transfer and gpu-fluid revisioned boundary editor; native voxel generator and
swept collision queries verify material support, true physical GPU/CPU
transport verifies equal water quantities before/after, actual free-surface
query verifies finite vessel transfer and exact restored volume. Actual
Game Runtime CAS exercises one durable write after lost ACK and reopens the
same committed state. This is source qualification, not a published catalogue
or a claim of fully simulated hydrology, arbitrary terrain construction or
all material/effect mechanics.
