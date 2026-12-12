# Day 17: The Art of Survival

**Staged package (#223 B3):** the canonical day is [days/01-17/r1](../../../days/01-17/r1/) (day.ts, description.json, banner and tests.js). This folder is the frozen candidate snapshot it came from; the staged package holds the current rules, and the changes are listed in the decision log of INVENTORY.md.

Monthly category 17, unpublished API 3 candidate. Five slots, 15 trophies. See description.json for the rules. No adapter, renderer, game input, storage or calendar changes. The manifest is untouched.

- Official FFA, one local unit, no known party. Unknown party membership is not proof of no collusion or absence of external helpers.
- Time is credited world interval, not elapsed wall time. Every discontinuity resets unfinished attempts; a joined life can earn an observed uninterrupted interval. A fresh own rank in the same continuous run is required for Unbreakable.
- Escape recognition uses committed positions of the same nonlocal cell and the same own-cell incarnation set. Nonlocal owner null does not prove a distinct human opponent. Do not award removals, enemy retreat alone, lost/merged/replaced cells, ambiguous ownership, stale evidence or missing families. One pending encounter, 5-second observation window and cooldown; one encounter can satisfy both escape slots when all conditions hold. Counters represent qualifying encounters, not unique players. Sparse remote updates can miss valid escapes.
- Comeback requires a baseline of 1,000 mass and matching hostile combat/consumption evidence over at most 10 seconds, followed by recovery in the same continuous life. Decay, feeding, own units, unknown losses and cross-life recovery do not establish it.
- Checkpoints store only capped best times, completed escape counts and the completed comeback flag. No live attempts, remote identities or partial loss windows persist. Best times display previous achievements but never resume an unfinished run.
- Candidate JS is compiled from day.ts against the public SDK declarations using the pinned TypeScript compiler, like the other unpublished candidates. Run node tests.js. Real official captures and balancing, banner review, registry integration and publication are separate release gates.

## Verification

Pinned TypeScript strict compile against the actual core and public types, generated script syntax checks, and 44 deterministic tests passed. The real evidence builder and award runtime granted all five slots once (15 trophies) on simulated February 17, with no malformed messages or evaluator faults. This is synthetic evidence, not official server certification.
