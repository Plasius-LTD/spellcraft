# ADR-0009: Evidence-bound learned spellbook preparation

Proposed under Spellcraft #69, site Story #2596 / Feature #2595 / Task #2598.
This stacks on the authoring-only draft editor but does not make an editor
save a learning grant. Ordinary learned spellbook operation remains independent
of the companion rollout; no rollout or capability is activated.

The authoritative world/academy issues and independently authenticates a
versioned receipt with evidence/source, actor, spell identity and declaration
revision, and expected actor and book revisions. Prepare compares the complete
proposed receipt with the separately retrieved authenticated copy, then checks
current trusted actor identity/revision and the committed private snapshot.
New grants require world-supplied Evolution II-or-later eligibility, canonical
capability, prerequisites and current declaration revision. No new XP, learning
rate or evolution calculation is introduced.

A prepared snapshot is a candidate for a single durable host transaction;
neither parser equality nor the caller's own receipt fields authenticates it.
The host must independently check actual evidence and compare actor/book
revisions while storing the accepted receipt and snapshot. A duplicate
result refers only to an exact already-committed receipt and never performs
learning again. Every accepted operation retains its original history and
contiguous book revision. Actor revisions cannot regress. Capacity limits are
bounded by the execution learned-set allocation ceiling, with no silent eviction.

A separately authenticated revoke references the original grant. Revocation
preserves the learning record and adds withdrawal evidence, and is not blocked
by loss of prerequisites/capability for new learning. The known spell ID
projection requires an exact matching current declaration revision and excludes
revoked, missing or superseded definitions; direct execution still applies its latest
caster, target, resource and admission checks. No implicit regrant/version
upgrade, alias collision policy, actual cast, persistence or authority
delegation occurs inside this helper.

Use disposable actor contexts and exact durable candidates for qualification.
Live native progression/alias/consent integration and accepted transaction
recovery remain host acceptance gates, not claims of this pure module.
