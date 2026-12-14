# Category 01-18 r2: The Art of Recombination (published; replaces r1)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r2.
Revision 1 (`../r1/`) stays unchanged as the released record (superseded); its awards count here (award keys are
per scope, year, date and slot) and its checkpoint is migrated as it is (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 1: a two-cell cycle waiting to merge and, while it runs, the committed mass now against 90% of its start;
- slot 2: the merges done in the four-cell cycle before it reaches two cells and, while it runs, the mass now
  against 90% of its start;
- slot 3: the merges done in the eight-cell cycle that started at 5,000 or more;
- slot 4: the enemy mass and the merges done in the eight-cell cycle before it reaches two cells;
- slot 5: the four-to-one cycles from 10,000 of this life, the enemy mass of this life and the merges done in
  the running four-cell cycle from 10,000.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they
restart at 0 wherever the rules end a cycle (a stall, gap, reset, death or impure update; slot 5's life
counters at a new life). Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-18/r2/tests.js`: revision 1's checks, the C05 rows (during a cycle, after a
break, a completed slot), the migration of a revision 1 checkpoint and the refusal of a revision 2 checkpoint by
revision 1.
