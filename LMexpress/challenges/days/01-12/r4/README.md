# Category 01-12 r4: The Art of Multibox (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 2 and 3 (`../r2/`, `../r3/`)
stay unchanged as released records (superseded); their awards count here and their checkpoints are migrated as they are
(same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable rows (SDK contract 1.12.0 `attempt`):

- **Slot 1:** the current two-unit hold at 1,000+ each, in seconds (toward 180), and the units that sent a focused
  split/eject during it (toward 2).
- **Slot 5:** the turns of this run to the unit with fewer of them (toward 10), the combined mass of the pair (toward
  30,000) and the smaller unit's mass (toward 5,000).
- Slots 2 to 4 show none: a turn lasts at most 5 s, a recovery attempt at most 10 s and a growth window at most 8 s.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they restart at 0
wherever the rules restart the attempt. Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-12/r4/tests.js`: revision 3's checks, the C05 rows, the migration of a revision 3
checkpoint and the refusal of a revision 4 checkpoint by revision 3.
