# Category 01-25 r1: The Minimalist (published 2026-12-12; superseded)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B5. Published with the January calendar (#223, 2026-12-12), since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification of the Legend Mod adapter's offers on official captures (D15).

## Evidence

combat.eats, lifecycle, ownership, rank.fresh (revision 2), source.agario.live, world.cells, world.interval. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- A **run** is a stretch of adjacent committed updates (one stream, at most 2 s apart) in which the earning life
  has one or two cells. A third cell ends it: an update with more than two cells, or one whose births together
  with the cells of the previous update exceed two (a third cell may have existed inside the packet, for
  example two cells and one split). A gap, reset, death, ineligibility or foreign ownership ends it too.
- A **whole life** is a life observed from its confirmed spawn without a break and without a third cell. A
  joined life or a life with a gap is never whole: nothing is assumed about what was not observed.
- Slot 1: enemy player cells of 100+ mass eaten in an update whose previous adjacent update was also in the run
  (both bounding updates had one or two cells). Cumulative, 20.
- Slot 2: whole lives reaching 5,000 mass (once per life). Cumulative, 3.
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

Tests: `node LMexpress/challenges/days/01-25/r1/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).
