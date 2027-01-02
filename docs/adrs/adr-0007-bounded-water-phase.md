# ADR-0007: Bounded wet-surface phase settlement

Status: Proposed, package source only.

## Context

The Hearthward acceptance [site #2637](https://github.com/Plasius-LTD/plasius-ltd-site/issues/2637#issuecomment-8216333545),
under [#2655](https://github.com/Plasius-LTD/plasius-ltd-site/issues/2655) and
[#2661](https://github.com/Plasius-LTD/plasius-ltd-site/issues/2661), requires
distinct real world consequences, not VFX aliases. Spellcraft #61 previously
delivered bounded heat/quench and finite fuel/damage in 0.4.0. The MCC
spellcasting canon (site docs/Design/Isekai/17-mcc-spellcasting-system.md,
§4.1 Thermal) explicitly includes cold, freezing and heat/cold transfer.
The private Hearthward encounter ADR-0234 already describes P11 cooling a wet
witness below freezing before recovery, with dry stone at ambient temperature.
The private fixture is not full thermal/hydrological simulation.

## Decision

Add an independent, backward-compatible pure water phase settlement to the
existing committed impact API. No changes to the existing heat/quench wire state
or casts. No authored game IDs or material rates in package code. The host chooses
cold and counter-heat effect IDs, finite integer water stock, freeze/thaw rates,
stable target and profile revision. The phase state has explicit liquid and ice
quantities. A fresh matching cold hit starts cooling for the committed duration
(maximum 3,600,000 ms, rounded down); on each absolute tick, convert liquid
to ice up to remaining stock. Cooling does not refresh during the active interval.
At expiry or an explicitly committed matching warm hit, recovery converts ice to
liquid at the authored rate. No phase transfer on dry/blocked/missed/inert
controls, no new stock, no unchecked or stale cast application.

This is an intentionally discrete finite phase witness, separate from
temperature/latent heat, geometry contact, volumetric hydrology, ice physics
and resource authority. It does not invent physical properties of water or
calibrated game rates. The host may use phase quantity for actual surface
contact/friction and visible state; rendering and SFX observe authoritative
lifecycle only. Cross-effects with a separate burn state, material transport,
seasonal temperatures and thaw in an intrinsically cold region will require an
authored host policy; they are not claimed here.

## Host integration contract

1. Admit a learned declaration via the existing engine and current rollout and
   capability/focus/caster authority. The host independently resolves first
   solid contact and stable target. Never accept client-supplied water amounts,
   material rates, impact clocks or sequences.
2. Advance a target from its authoritative persisted simulation time even
   without observers. Resolve only a committed impact matching target and
   clock and strictly increasing target-local durable sequence. Misses and
   blocked events consume their sequence without phase change; invalid/stale
   events change nothing. An active freeze is nonstacking; serialized
   quantities are bounded and conservation is exact.
3. Persist caster/resource settlement, phase state, profile version, sequence
   and command receipt atomically with existing conditional revisions. Lost
   acknowledgement must return the prior receipt, not allocate a new sequence.
   Replicate only authorized state projections; never expose private caster
   data. On reconnect advance at most once to the new simulation clock and
   do not replay historical audiovisual effects.
4. Derive actual relevant world consequence, e.g. reduced traction for a
   frozen wet witness; verify thaw restores it, dry/blocked/miss controls
   don't change traction, renderer/SFX off do not change state, and two
   eligible clients agree over recovery. No package-only evidence counts as
   that hosted world proof or as a complete playable spell.

## Bounds and verification

Water quantities are integer units with combined capacity <= 10^9; authored
rates are positive integer <= 10^6 units/ms. Duration is bounded and recovery
multiplication is clamped before multiplication even for a maximum safe clock.
No allocation or loop scales with elapsed time or quantity. State remains plain,
frozen and JSON-serializable. Corrupt profile/state or backwards clock throws;
malformed, stale, blocked and missed impact handling follows the existing
material boundary. Tests exercise actual admitted engine output, conservation,
finite cooling/expiry and early warm interruption, two replicas, JSON
recovery, replay/clock fences, dry/blocked/missed controls and overflow bounds.
Maintain existing release, protected CI and rollout gates. This is source
qualification only; no grants, provider calls, production release or live
save schema migration.
