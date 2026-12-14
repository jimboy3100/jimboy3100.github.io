# January 4, revision 1: The Art of the Counterattack (published 2026-12-12; superseded)

Grouped day (API 3) of the Daily Trophy SDK. **Published** with the January calendar (#223, 2026-12-12), since superseded by a later revision that
`../../../manifest.json` lists; kept unchanged as the released record. Certification on official FFA captures (`../../../INVENTORY.md` D15) is pending. Five trials, 15 trophies;
the canonical text is `description.json`, the rules are `day.ts` (built to `day.js` by
`developers/tools/build-typescript.js`).

## Origin

From the candidate `../../../sdk/candidates/01-04-r1/` (b43de29cb3), which stays at its address as the
candidate record (its README describes the observable rule in full). The recognition rule is unchanged.

## The rule (an observable proxy, not proof)

A real reverse tricksplit intercepts an opponent's fragmented donation. The protocol reports no remote
membership, split ancestry, intent or server time, so the day recognises a conservative signature in official
FFA with one local life (no Multibox):

1. a nearby remote cell of at least 3,000 mass shrinks to at most 35% while 3 to 15 similar newly visible cells
   that account for its lost mass appear in the same committed update (a recent remote virus eater excludes it);
2. one confirmed own split (`split.confirmed`, never a key press) creates one child within 350 ms of that batch;
3. a remote cell larger than the player's starting mass eats one of the fragments, and the child eats at
   least two others;
4. within 2 seconds of the batch the same child captures that same remote cell.

An ambiguous batch, a virus pop, a lost child, missing or incomplete observations, a gap, a reset, a death, a
new stream or a second local life gives no credit. The attempt is transient (a reload during it loses it);
the counters are durable.

## Thresholds (changed: INVENTORY.md decision log B2-2)

| Slot | Candidate | Package |
| --- | --- | --- |
| 1 | 10 reversals | 1 reversal |
| 2 | 15 within 750 ms | 2 within 750 ms |
| 3 | 10 capturing 5,000+ and 2x starting mass | 2 |
| 4 | 25 without an own-cell loss | 3 |
| 5 | 60 reversals, 15 triple, 10 of 10,000+ | 6 reversals, 2 triple, 1 of 10,000+ |

Each qualifying reversal needs a nearby opponent's fragmentation that the player happens to intercept; the
candidate's counters (60 in one UTC day) were not achievable. The new values are provisional until
certification on real FFA play. Checkpoint schema 2 (nothing was published, so no conversion).

## Tests

`node LMexpress/challenges/days/01-04/r1/tests.js` (seconds; shared harness
`developers/tests/lib/trophy-day-kit.js`): every slot below, at and above its threshold; the rule's negative
cases; duplicate, older, out-of-order and unknown evidence; gaps, `gap`/`life-end`/`reset`/`ineligible`
boundaries, ineligible and incomplete frames, a new stream, reloads, foreign checkpoints; negotiation (FFA
only); the SDK runtime and ledger over two page loads and a replay (five awards once, 15 trophies).
`developers/tests/trophy-jan04.js` still covers the candidate.

## Certification still needed (D15)

Official FFA captures with permission: whether real reversals are recognised (precision and coverage of the
batch inference), that the thresholds are achievable in a day, and the evaluator cost on the packet path.
Banner: `banner/` (original artwork, 1200 x 400 WebP).
