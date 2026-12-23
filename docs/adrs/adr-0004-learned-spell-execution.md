# ADR 0004: Deterministic learned-spell execution

- Task: spellcraft #55; Story plasius-ltd-site #2655 / Feature #2595
- Authority gate: registered isekai.spellcraft.enabled, evaluated by the host

Add a learned-spell execution boundary alongside the existing academy authoring
handoff. Authored, validated declarations define resource/range/duration policy
and a registered effect identifier. Requests contain a known spell ID, caster
revision/focus and a target selected from host-supplied visible target facts.
There is no arbitrary script, expression evaluation, raw voice text or model
cost calculation. Use the released Schema package at the untrusted boundary.

Evaluation is bounded and deterministic, validates current learned skills and
readiness, and returns an immutable proposal. A proposal is local to its engine
instance and may be committed once. Commitment verifies the same current caster
and fencing state, consumes the proposal even if stale, and returns the next
caster plus effect parameters. It does not call a renderer, apply world damage,
write storage or bypass the host's authenticated actor/world transaction. Restored
or client-fabricated proposals cannot execute; the host revalidates after recovery.

Read-only description supplies the same cost/range/duration math for a spellbook.
Qualify the existing Hearthward Identify Mark vectors without changing balance.
Learning a spell and academy authoring remain separate authorities: neither an
utterance nor a valid declaration factory grants a skill. Existing access and
handoff APIs stay compatible. Companion-specific UI remains behind its proposed
default-off rollout; this engine library/direct-gameplay foundation uses the
canonical registered authority gate and does not add Stage I Harmony casting.

Run malformed/disabled/unknown/unlearned/target/resource/overflow/cancellation/
stale/replay tests, changed-source LCOV, lint/type/build/package/audit and a pinned
downstream consumer fixture. Publish only through approved GitHub CD before the
game consumes the released API. No production feature control is changed here.
