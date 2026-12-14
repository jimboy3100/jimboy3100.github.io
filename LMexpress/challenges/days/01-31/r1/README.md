# Category 01-31 r1: The Legend of Legends (published 2026-12-12; superseded)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B5. Published with the January calendar (#223, 2026-12-12), since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification of the Legend Mod adapter's offers on official captures (D15).

## Evidence

combat.accounting, combat.eats, interference, lifecycle, merge.natural, ownership, rank.fresh (revision 2), source.agario.live, split.confirmed, world.cells, world.interval. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- Needs no badge of another day. Life totals belong to the earning life's token; an **uninterrupted life** is
  observed from its confirmed spawn at 300 mass or less without any break.
- Split captures and natural recombinations to one cell are those of Day 28 (README there). A **16-to-1
  cycle** starts where 16 cells are seen arriving (adjacent updates) and holds while every update is a pure
  natural merge of that exact set (no birth, no new incarnation, no loss, every vanished cell merged into the
  set) until one cell is left. A **climb**: confirmed outside the listed rows, then a fresh first place, in
  one life.
- Slot 1: one life from a confirmed spawn at 300 or less reaching 10,000 mass with 5,000 enemy mass.
- Slot 2: 20 split captures, 10 recombinations to one and 30,000 enemy mass over the day.
- Slot 3: 50,000 enemy mass and a climb in one life.
- Slot 4: two lives that each reach 25,000 mass and hold first place for five consecutive minutes (adjacent
  updates of one rank epoch credited; anything but first place or a break restarts the hold).
- Slot 5: one uninterrupted life with 100,000 enemy mass at 5:1 or better against its hostile and unknown
  losses, a 30,000 peak, 20 split captures, a 16-to-1 cycle and ten minutes in total in first place. A
  candidate when every condition holds; progress at a complete `combat-settled` boundary.

## Balancing notes (B5.6)

Issue #223 proposed 40,000 personal mass and ten minutes holding first place for slot 5. Next to 100,000 enemy
mass, a 16-to-1 cycle, 20 split captures and 5:1 in one unbroken life, 40,000 (beyond any single cell's
22,500) and ten consecutive minutes would make the trial possible only in theory; it asks for 30,000 (two or
more cells, 20% above Days 1 and 28) and ten minutes in total. Slot 4 repeats Day 5's "first place for five
minutes" twice at a higher mass on purpose: the capstone combines the calendar's peak feats. Provisional
until calibrated on official captures (D15).

Tests: `node LMexpress/challenges/days/01-31/r1/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).
