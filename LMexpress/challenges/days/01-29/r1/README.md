# Category 01-29 r1: The Marathon (staged, not published)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B5. The package is
complete in its date folder but **not listed in `../../../manifest.json`**: publication needs certification of
the Legend Mod adapter's offers on official captures (D15) and the owner's approval. Until then nothing of it
loads.

## Evidence

combat.eats, consumption.own, lifecycle, ownership, rank.fresh (revision 2), source.agario.live, world.interval, world.mass. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- Everything is cumulative over the UTC day, across lives, servers and sessions (the checkpoint keeps five
  capped counters), so breaks cost nothing.
- **Active time**: the eligible interval world.interval credits between two adjacent committed updates (one
  stream, at most 2 s apart) of a living earning life, when the interval ends at most 15 s after an earlier
  update in which the life ate something itself (consumption.own `eat` of food, a virus, ejected mass or a
  player cell; never `ownUnit`). A cell that stops moving eats nothing, so idle, background or away time stops
  after 15 s; a break forgets the last eat. No time is extrapolated.
- Captures: enemy player cells of 100+ mass (combat.eats). Enemy mass: all enemy cells.
- Rank time: the interval between adjacent updates of one rank epoch with the same fresh rank (at least ten
  listed rows); time in first place is also Top 5 time.
- Slot 1: 20 active minutes. Slot 2: 40 active minutes and 50 captures. Slot 3: 60 active minutes and 50,000
  enemy mass. Slot 4: 30 minutes in the Top 5 and 75,000 enemy mass. Slot 5: 90 active minutes, 150,000 enemy
  mass, 200 captures and 15 minutes in first place.

## Balancing notes (B5.4)

The slots are one ladder of the same day's totals (intentional for a marathon: slot 4 is the rank-based
exception). Day 1 slot 5 asks for more rank time and mass over the day but has no activity rule; Day 29's own
measure is active time, which no other day uses. Category 01-29 runs on the 29th of each month and on February
29 in leap years only (README.md). Provisional until calibrated on official captures (D15).

Tests: `node LMexpress/challenges/days/01-29/r1/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).
