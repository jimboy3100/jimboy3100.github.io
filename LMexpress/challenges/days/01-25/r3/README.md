# Category 01-25 r3: The Minimalist (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 2 of #223's per-slot
reachability review (INVENTORY.md, decision R25); `../../../manifest.json` lists r3 (revision 3, below; r2 in `../r2/` superseded). Revision 1 (`../r1/`)
stays unchanged as the published record; its awards count for r2 (award keys are per scope, year, date and slot),
and an r1 checkpoint is never restored into r2 (the SDK runtime starts another revision's record fresh; no
date of this category was reached before r2).

## Evidence

combat.accounting (r2), combat.eats, lifecycle, ownership, rank.fresh (revision 2), source.agario.live, world.cells, world.interval. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- A **settled stall** is a gap of reason `stall` (the collector saw an update arrive more than 250 ms after the previous one at the official 40 ms rate, or 6 times the measured cadence, at most 1 s) after which combat.accounting settled the segment complete: no update was lost, only delayed, so the next update continues the previous one. Revision 1 ended the attempt at it.
- A **run** is a stretch of adjacent committed updates (at most 2 s apart, or the two updates around a settled
  stall) in which the earning life
  has one or two cells. A third cell ends it: an update with more than two cells, or one whose births together
  with the cells of the previous update exceed two (a third cell may have existed inside the packet, for
  example two cells and one split). Any other gap, a reset, death, ineligibility or foreign ownership ends it too.
- A **whole life** is a life observed from its confirmed spawn without a break (settled stalls are none) and
  without a third cell. A joined life or a life with any other gap is never whole: nothing is assumed about what was not observed.
- Slot 1: enemy player cells of 100+ mass eaten in an update whose previous adjacent update was also in the run
  (both bounding updates had one or two cells). Cumulative, 20.
- Slot 2: one whole life reaching 3,000 mass (r1: three lives reaching 5,000).
- Slot 3: time as exactly two cells of 2,000+ each, summed over one run (world.interval between two adjacent
  pair updates). Best run kept; 120 s.
- Slot 4: enemy mass of one whole life. Best life kept; 20,000.
- Slot 5: one whole life with a peak of 20,000 mass and five minutes in total in a fresh Top 3 (at least ten
  listed rows, credited between adjacent updates of one rank epoch).

## Balancing notes (B5.1)

Issue #223 proposed 25,000 mass and "hold Top 3 for five minutes" for slot 5 and "two consecutive minutes" for
slot 3. Agar.io's single-cell maximum is 22,500 mass: 25,000 with at most two cells needs two big cells that
merge into one over the maximum, which splits again, so the target is 20,000 (reachable with one cell). Two
cells merge once their cooldown ends, so two consecutive minutes of a pair is not under the player's control:
slot 3 sums the pair time over one run instead (split and merge again inside it), and slot 5 sums the Top 3
time over the whole life. The 100-mass capture floor keeps fresh spawns from counting as prey. Provisional
until calibrated on official captures (D15).

Tests: `node LMexpress/challenges/days/01-25/r3/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).

## Revision 2 (#223 per-slot reachability, R25)

- Settled stalls no longer end a run or a whole life. Simulation through the real adapter and SDK (INVENTORY.md
  R-SIM): a 40-minute one-cell life with 21,000 enemy mass completed slot 4 in 0 of 4 seeds under r1 once spikes
  came every 20 minutes (2 stalls per life), in 4 of 4 under r2 at every spike rate up to one a minute.
- Slot 2 was harder than slot 3 (three whole two-cell lives to 5,000, against one run with two cells of 2,000 and
  no whole life): one whole two-cell life to 3,000.

## Revision 3 (#223 settled-stall review, R25-2)

Only the update right after the settled boundary (no message between them: its seq is the previous accepted
update's seq + 2) continues across a settled stall. Revision 2 kept the settled state across a further break
with no update accepted, so an incomplete update (or a sequence gap) right after the boundary was bridged by the
next update when that came within 2 s; it now ends the attempt, as any other break (the rule of Days 14-24,
INVENTORY.md R-STALL). Revision 2 (`../r2/`) stays as released (superseded); its awards count here and its
checkpoint is migrated as it is (SDK 1.11.1 `migrate`: thresholds and keys unchanged). No date of this category
was live before r3. INVENTORY.md, decision R25-2.
