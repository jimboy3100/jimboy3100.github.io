# Category 01-23 r3: Mobile Legends (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 and 2 (`../r1/`, `../r2/`)
stay unchanged as released records (superseded); their awards count here (award keys are per scope, year, date and
slot) and their checkpoints are migrated as they are (same keys, schema 1). The rules are those of revision 2
(`../r2/README.md`).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 3 Finger Control: the cells merged so far in the running four-to-one merge (out of 3);
- slot 4 Pocket Predator: the enemy mass of the running pointer run (out of 10,000);
- slot 5 Mobile Legend: the seconds of the running top-three streak at 20,000 mass (out of 180; the stalled time of
  a settled stall is not counted).

Slots 1 and 2 get no row: each capture counts in its own update, and the 3 s settling of a run and the 2 s window of a
pointer split's cells are too short to show. The rows are display only: never stored, never a completed stage, never
part of the checkpoint, and they restart at 0 wherever the rules restart the attempt. Rules, thresholds, keys and
schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-23/r3/tests.js`: revision 2's checks, the C05 rows (during an attempt, after a break
that ends it, a completed slot), the migration of revision 1 and 2 checkpoints and the refusal of a revision 3
checkpoint by revision 2.
