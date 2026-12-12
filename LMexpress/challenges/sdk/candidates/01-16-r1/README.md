# January 16 — The Art of Virus Warfare

Unpublished API 3 candidate; 5 slots, 15 trophies. See description.json for the exact rules. The pure day.ts reducer has no gameplay changes, DOM, network, timers or additional collector. Run tests.js from this directory. The manifest is intentionally untouched.

Evidence decisions:
- Official FFA only, a single local life. Require complete observation families, reject uncertain losses and mismatch between own virus counts and incarnation-based observed eats. The SDK supplies committed evidence and rejects duplicate messages. A missing family, discontinuity, changed source revision or ineligible state resets transient attempts; checkpoint stores capped durable counters only.
- Controlled Explosion uses a same-commit virus eat and cell-count crossing, not attribution of the physical cause. Confirmed split or ambiguous evidence cannot be credited. Survival retains 85% on every credited commit.
- Virus Shield uses observable geometry, not a claim that the virus caused retreat or that a nonlocal cell's owner is independently identified. Same own cell, same observed enemy cell and tracked virus, with freshness windows, bounded 64-virus cache and a five-second cooldown. Static viruses not recently observed may be missed. Never awards disappearance alone. Single cell restriction is conservative.
- Maximum Capacity uses the advertised rule profile, not a hardcoded 16. The threshold is three subsequent eats without losing or merging cells or creating replacements.
- Predator uses the exact independently identified eater incarnation, not guessed sibling fragments, with a later matching capture within three seconds. One match per episode, eight pending max. Both targets must be reached within one continuous life; best counters may display separately, but the master bit requires both in one run.
- No claims about who fired a virus. No additional capabilities, adapter changes, or public deployment. Official captures, balancing, banner review, adapter certification, and publication registry/manifest integration remain release gates.

## Verification

TypeScript 5.7.3 strict check with the public declarations and real SDK core, generated classic JavaScript syntax check, and 39 deterministic checks passed. The real evidence builder and award runtime driven by synthetic raw FFA observations awarded slots 1-5 exactly once (15 trophies), with zero malformed messages and evaluator faults. This is not an official server capture or live browser certification.
