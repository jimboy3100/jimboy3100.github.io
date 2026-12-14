# January 3, revision 1: The Art of the Tricksplit (published 2026-12-12; superseded)

Grouped day (API 3) of the Daily Trophy SDK. **Published** with the January calendar (#223, 2026-12-12), since superseded by a later revision that
`../../../manifest.json` lists; kept unchanged as the released record. Certification on official FFA captures (`../../../INVENTORY.md` D15) is pending. Five trials, 15 trophies;
the canonical text is `description.json`, the rules are `day.ts` (built to `day.js` by
`developers/tools/build-typescript.js`).

## Decision and origin

Owner decision D3 (2026-12-12): the measurable FFA alternative replaces the cooperative original. The
original (a teammate's donation, four donor split rounds, a jump) cannot be observed by any client: the
protocol carries no party membership, split lineage of other players or physical time. The rule comes from
the candidate `../../../sdk/candidates/01-03-r1/` (17eeef3b87; its `RULES.md` lists every difference from the
original), which stays at its address as the candidate record.

## The rule (unchanged from the candidate)

A qualifying capture, in official Agar.io FFA with one local life (no Multibox):

1. a confirmed split (`split.confirmed`, never a key press) from exactly one own cell creates one child; the
   split update has no capture and no unexplained growth;
2. within 1,000 ms of the split on the client's commit clock, that same child eats at least two distinct
   player cells of other owners (`authoring.independent`), each smaller than the total mass before the split
   (at most 15), while both own cells survive;
3. in a later committed update, the same child eats one target of at least 2,000 mass that is larger than that
   starting total, the child already being larger than the target; the child's mass never exceeds what it
   was born with plus what it ate (one unit per fragment and two for radius rounding).

A further split or birth, a loss, a merge, an unknown loss, another eater, a repeated victim, an own-unit
victim, a gap, a reset, a death, a new stream or an incomplete frame ends the attempt without credit. The
attempt is transient: a reload during it loses it; the counters are durable.

## Thresholds (changed: INVENTORY.md decision log B2-1)

| Slot | Candidate | Package |
| --- | --- | --- |
| 1 | 10 captures | 1 capture |
| 2 | 15 within 750 ms | 3 within 750 ms |
| 3 | 10 targets 5,000+ and 2x starting mass | 2 |
| 4 | 25 clean captures | 4 |
| 5 | 60 captures, 15 triple, 10 of 10,000+ | 8 captures, 3 triple, 2 of 10,000+ |

The candidate kept the cooperative original's counters, though each qualifying capture is a rare chain of
three committed updates within one second: 60 in one UTC day is not realistic and even slot 1 needed ten.
The new values are provisional until certification on real FFA play. Checkpoint schema 3 (the candidate's
schema 2 counters are never converted; nothing was published).

## Tests

`node LMexpress/challenges/days/01-03/r1/tests.js` (seconds; shared harness
`developers/tests/lib/trophy-day-kit.js`): every slot below, at and above its threshold; the recognition
rule's negative cases (no fragment, wrong child, Multibox, duplicate victim, unexplained growth, late
target, own-unit victim, second split, capture in the split update, oversize fragment, small target, loss,
unknown loss, merge, out-of-order target); duplicate and older sequence numbers, a reversed clock, gaps,
`gap`/`life-end`/`reset`/`ineligible` boundaries, ineligible and incomplete frames, a new stream, reloads,
foreign checkpoints; negotiation (FFA only); the SDK runtime and ledger over two page loads and a replay
(five awards once, 15 trophies). `developers/tests/trophy-sdk.js` K5-K13 still cover the candidate.

## Certification still needed (D15)

Official FFA captures with permission: that qualifying chains are recognised (precision and coverage of the
split, child and capture evidence of the Legend Mod adapter), that the thresholds are achievable in a day,
and the evaluator cost on the packet path. Banner: `banner/` (original artwork, 1200 x 400 WebP).
