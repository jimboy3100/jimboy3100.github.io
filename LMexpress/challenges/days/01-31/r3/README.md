# Category 01-31 r3: The Legend of Legends (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 2 of #223's per-slot
reachability review (INVENTORY.md, decision R31); `../../../manifest.json` lists r3 (revision 3, below; r2 in `../r2/` superseded). Revision 1 (`../r1/`)
stays unchanged as the published record; its awards count for r2 (award keys are per scope, year, date and slot),
and an r1 checkpoint is never restored into r2 (the SDK runtime starts another revision's record fresh; no
date of this category was reached before r2).

## Evidence

combat.accounting, combat.eats, interference, lifecycle, merge.natural, ownership, rank.fresh (revision 2), source.agario.live, split.confirmed, world.cells, world.interval. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- A **settled stall** is a gap of reason `stall` (the collector saw an update arrive more than 250 ms after the previous one at the official 40 ms rate, or 6 times the measured cadence, at most 1 s) after which combat.accounting settled the segment complete: no update was lost, only delayed, so the next update continues the previous one. Revision 1 ended the attempt at it. Right after it the rank is unknown until
  the new stream's first board (rank.fresh is per stream); that wait ends no hold and is never credited.
- Needs no badge of another day. Life totals belong to the earning life's token; an **uninterrupted life** is
  observed from its confirmed spawn at 300 mass or less without any break other than settled stalls (an
  incomplete update, such as an ambiguous double split with several cells, is a break).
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

Tests: `node LMexpress/challenges/days/01-31/r3/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).

## Revision 2 (#223 per-slot reachability, R31)

Slot 4 (five consecutive minutes first, twice) and slot 5 (one uninterrupted life of usually an hour or more)
ended at every stall. Simulation through the real adapter and SDK (INVENTORY.md R-SIM): one 25,000-mass life
holding first for six minutes completed its hold in 0 of 4 seeds under r1 with a spike every 5 minutes; r2 keeps
the hold across settled stalls. Thresholds unchanged (slot 5 stays the calendar's hardest trial).

## Revision 3 (#223 settled-stall review, R31-2)

Only the update right after the settled boundary (no message between them: its seq is the previous accepted
update's seq + 2) continues across a settled stall. Revision 2 kept the settled state across a further break
with no update accepted, so an incomplete update (or a sequence gap) right after the boundary was bridged by the
next update when that came within 2 s; it now ends the attempt, as any other break (the rule of Days 14-24,
INVENTORY.md R-STALL). Revision 2 (`../r2/`) stays as released (superseded); its awards count here and its
checkpoint is migrated as it is (SDK 1.11.1 `migrate`: thresholds and keys unchanged). No date of this category
was live before r3. INVENTORY.md, decision R31-2.
