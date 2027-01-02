# ADR-0011: Finite world effect preparations

Status: Proposed, package source qualification only.

## Context
[Hearthward real spell settlement #2655](https://github.com/Plasius-LTD/plasius-ltd-site/issues/2655)
requires actual world state consequences. MCC interpretation matrix §5.2 (EM),
§5.3 (Spatial), and §5.6 (Vitality) describe light, anchoring and restoration.
Independent private native fixtures exercised finite resource transfers, a
native collision-checked body pause/release and occlusion-aware illumination.
These fixtures do not define canonical balance or new learned spell identities.

## Decision
Add pure aggregate snapshot preparation; do not add any global registry or
change the existing draft, spellbook, casting, material or phase contracts.

- Vitality transfers at most the positive authored maximum, available source
  integer stock and missing living health; source decrement equals target
  increment. Dead/full/empty targets reject, no resurrection.
- Anchor uses a bounded current body interval. An existing anchor cannot
  stack or refresh; an actual movement/physics host checks the interval.
  This is an imposed spatial state, not a general gravity/constraint solver.
  Thread occupancy remains host-owned when an authored sustained form requires it.
- Illumination spends a positive finite authored energy allocation into a
  bounded cumulative emitted ledger, for a timed active interval. Neither the
  amount nor the ledger purports to be a physical radiometric quantity.
  The native renderer/perception host decides occlusion and light response.
- Absolute-clock advance and explicitly authorized cancellation clear only
  the active timed state. No energy refund or history rewrite, no rearming.

## Trust and concurrency
The package validates exact own enumerable data records and dense known-spell
IDs, current capability/cancel and learned status, actor/target/contact/clock,
stable cast and exact reserve debit, revision/sequence and prior cast fences.
The actual host must obtain a genuine engine commit through its existing
learned and capability gates. A typed committed cast is not an authenticated
credential; never accept a user's shape as proof. Hosts independently bind
profile revision, actual actor revision, body/source/target and native contact,
eligibility/consent and resource ownership at commit time.

The returned immutable aggregate candidate covers one actor and target. It is
not a database receipt. Commit actor debit, resource/target state, profile
revision and decision record under one actual transaction/CAS; if another
target accesses the same stock or body, the host must compare the underlying
shared source/body revision, not treat separate spell snapshots as independent
authority. A lost acknowledgement reads the persisted decision rather than
assigning new IDs/sequences. No asynchronous provider or GPU work is owned here.
Serialize snapshots, revalidate restored actor/authority, never serialize a cast
proposal as a reusable authorization. An expired timed state must be advanced
before applying a new effect. All quantities and duration are finite bounded
integers, with no iteration proportional to time/stock. No new rate, ID,
permission, deployment or save migration.

## Verification
Unit tests exercise real engine commits, exact conservation, cap and dead
targets, frozen pure preparation, both lifecycle paths, hidden accessors and
nonenumerable values, stale actor/contact/revision/clock/sequence, changed
knowledge, ineligible target, cancel, unsupported unstable/cost and invalid
structure. Independent installed package proof must use true native target
contact and actual movement/perception ports with persisted host CAS and
exactly-once replay. Passing package tests alone does not imply a published
playable game or complete spell catalogue.

### Sustained Vitality regeneration extension

Unlike instantaneous restoration, canonical Vitality + Sustain regeneration
keeps an independently reviewed finite rate, lifetime and thread reservation.
A genuine learned cast prepares the active interval without immediate healing.
Only elapsed simulation milliseconds transfer available finite source units to
missing living health. Full targets consume no source, but retain the active
reservation until expiry. Actual later independently authorized health
changes must be presented at the exact already-advanced clock with the
current health revision and trusted before/after receipt. They are not
fabricated by this reducer and cannot receive retroactive treatment. Death
or depletion terminates the effect, and cancellation/expiry releases only the
effect's reserved threads without refunding prior committed casting cost.
The actor, body/source state and receipt remain a single trusted host CAS;
no inferred canonical rate/price, progression, injury engine or resurrection.
