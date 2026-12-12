# Day 16: The Art of Virus Warfare

**Staged package (#223 B3):** the canonical day is [days/01-16/r1](../../../days/01-16/r1/) (day.ts, description.json, banner and tests.js). This folder is the frozen candidate snapshot it came from; change the rules only there.

Consolidated unpublished grouped SDK API 3 candidate, stable category 01-16 revision 1. Five trials, 15 trophies, recurring on the 16th UTC day of each month. No new collectors, dependencies, networking, timers, gameplay mutations, or shared SDK changes. The manifest is intentionally untouched.

## Final proposed rules and evidence

| Slot | Trial | Rule |
| --- | --- | --- |
| 1 | Virus Eater | 15 distinct committed own virus eats. |
| 2 | Controlled Explosion | 3 same-commit virus-to-8-cell crossings followed exclusively by natural merges to one surviving cell. |
| 3 | Green Shield | 5 geometric cover escapes against a nonlocal cell at least twice the local mass, with a tracked virus between both cells. |
| 4 | Virus Farmer | 10 subsequent distinct virus eats at the declared cell cap, then 15,000 total mass in that same uninterrupted cap run. |
| 5 | Virus Punisher | 5 captures of the same independently identified cell within 10 seconds after observed ordinary-virus consumption, at 50–80% of its pre-virus cell mass. |

The initial two implementations are consolidated: the original difficulty targets (15/3/5/10/5, 15,000 mass) are restored; the remote candidate's geometric cover detector and incarnation-based raw-eat crosscheck are preserved. The alternate loss-based escape would require deliberately sacrificing mass and was dropped. The former 20-second post-pop survival, reduced count thresholds and 2,500 total capture-mass objective are superseded.

The protocol does not certify the shooter of a virus, enemy intent or total mass/identity of all an opponent's fragments. Green Shield measures positioning and retreat, not intent or causal protection. Virus Punisher is an explicitly renamed observable replacement for Virus Assassin: its 50–80% range concerns one cell, not a whole player, and does not prove a virus shot or physical fragmentation. Official FFA only: the current adapter does not certify Party or Experimental. Additional local units, known party participation, ineligible sources, uncertain losses and incomplete observations are refused. Unseen collusion and bot identity cannot be certified.

The geometric detector deliberately requires one own cell and fresh remote geometry and continuously tracked visible viruses; stale or crowded observations may miss valid play. Its virus cache is bounded to 128 and opportunities to 8. The distinct-credit sets are bounded by the objective thresholds, not by session duration. Only durable counters and the best farming run count persist; unfinished sequences never persist across gaps, lives, reloads or source changes. The farming award still requires both targets in the same run. The checkpoint schema is 2 because the unpublished predecessor's fields and semantics were changed; old schema-1 candidate checkpoints are incompatible. No public checkpoint migration is necessary.

## Verification

Run `node LMexpress/challenges/sdk/candidates/01-16-r1/tests.js` from the repository root. Pinned TypeScript 5.7.3 strict isolated compilation against the public SDK declarations (ES2022, classic script), generated JavaScript syntax check, and 89 deterministic checks passed before the follow-up review. The real Legend Mod adapter and SDK award runtime accept synthetic raw observations for all five trials, awarding 15 trophies exactly once, with zero malformed messages and evaluator faults. February 16 uses category 01-16 and March 16 has independent progress and a distinct actual-date ledger. The test also rejects duplicate records, interrupted attempts, false cover escapes, mismatched captures, ambiguous virus contact, invalid checkpoints and missing evidence. Both existing SDK and live-trophy regression suites passed on the monthly-category base. The live-trophy suite also replayed 1,026 recorded private-server packets through the collector and verified the observation families. The Day 16 awards themselves are synthetic observations, not live official-server captures.

## Publication gates

The candidate remains in the same review area as the other unpublished days. Official gameplay feasibility (especially the maximum-cell virus availability and the same-cell 50–80% capture range), balance, owner approval of the two evidence-limited substitutes, the dedicated banner, package registration and manifest activation remain release gates. Do not claim live certification or activate a revision solely from synthetic tests.

## Presentation and completion review

Original 1200 x 630 optimized WebP artwork (banner-art.webp) and its reproducible Pillow source (banner-art.py), responsive metadata-only preview (preview.html, preview.css, preview.js), and preview-tests.js. The preview renders all five canonical rules from description.json. Run node preview-tests.js. For publication, copy the approved artwork as banner/banner.webp and use the shared metadata-only reader specified in days/README.md. No manifest entry has been added.

Follow-up: unchanged visible viruses are retained through complete deltas, erased on removal/eat/invalid update, and forgotten at a gap; the cache is bounded to 128. Departed enemy targets cannot be credited later; a later commit at the same receipt timestamp can match a capture. All consolidated rules, thresholds, monthly identity and schema 2 are retained.

Release blocker: the existing shared live-trophies.js suite on branch base 511b05b10 reported G9 and G10 (cross-tab sequence conflict and next-spawn recovery). Those cases use the separate June 15 fixture and do not load this candidate. No shared source or test was modified by the candidate. A later consolidation reported both suites passed; independently verify the shared behavior before publication. Official server captures and live threshold calibration are not available in this offline synthetic test run.
