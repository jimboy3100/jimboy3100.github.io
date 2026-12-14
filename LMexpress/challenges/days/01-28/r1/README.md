# Category 01-28 r1: The Perfect Game (published 2026-12-12; superseded)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B5. Published with the January calendar (#223, 2026-12-12), since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification of the Legend Mod adapter's offers on official captures (D15).

## Evidence

combat.accounting, combat.eats, interference, lifecycle, merge.natural, ownership, rank.fresh (revision 2), source.agario.live, split.confirmed, world.cells, world.interval. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- **Clean** means no combat record of kind `loss` or `unknown-loss` (and no split-interaction loss). A clean
  run is a stretch of adjacent committed updates of one life without one; a loss ends it, the next update
  starts a new one. A **clean life** is observed from its confirmed spawn at 300 mass or less without a break
  and without a loss.
- Every clean claim is a candidate of the current accounting segment. It becomes progress only at a complete
  `combat-settled` boundary of the same stream and life (combat.accounting: every loss of the segment was
  delivered; Legend Mod settles complete at a death or a stall after complete updates only). Any other break
  (gap, reset, ineligibility, incomplete update, mode change) drops the segment's candidates.
- A **confirmed split capture**: an enemy cell of 100+ mass eaten, in a later update within 2 s of a
  server-confirmed split of the earning life, by one of that split's new cells; one capture per split. A
  capture in the split's own update does not count.
- A **natural recombination to one**: an update with exactly one cell after an adjacent update with several,
  no birth, no loss, every vanished cell merged (merge.natural) into one of the previous cells.
- Slot 1: a clean life reaching 3,000. Slot 2: 25 enemy cells of 100+ in one clean run. Slot 3: five split
  captures and five recombinations to one in one clean run. Slot 4: 20,000 enemy mass and a fresh Top 3 rank
  in one clean run. Slot 5: a clean life with a 25,000 peak, 30,000 enemy mass, 10 split captures and five
  minutes in total in first place. All five need one success.

## Balancing notes (B5.3)

Issue #223 proposed "hold #1 five minutes" for slot 5; with no loss allowed for the whole life it is five
minutes in total (Day 31 slot 4 keeps a consecutive hold). Day 1 slot 2 (five-capture clean sequences in
90 s) and Day 5 slot 2 (ten captures in 90 s) are short windows; slot 2 here is a 25-capture streak with no
window, so it rewards a long careful hunt instead. Awards arrive when the segment settles (a death or a
stall), never at the moment of the claim: a player who closes the game before that keeps no credit, which
the introduction says. Provisional until calibrated on official captures (D15).

Tests: `node LMexpress/challenges/days/01-28/r1/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).
