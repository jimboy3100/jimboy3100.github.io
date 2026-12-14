# Category 01-01 r3: The First Legend (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`). Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as
released records (superseded); their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable rows (SDK contract 1.12.0 `attempt`):

- slot 1 (while fewer than two growth lives): the enemy mass and the mass of this life while it is a growth life;
- slot 2 (while fewer than five clean attacks): the cells and the mass of the running clean attack (entries of the
  last 90 s); the six durable rows leave room for two;
- slot 3: the merges and the fragments' enemy mass of the running 16-to-one cycle;
- slot 4: the mass lost in the running attack, then the mass and the enemy mass since the lowest point of the
  recovery (no rows while no attack runs);
- slot 5 (while fewer than three climbs): whether this observed life was confirmed outside the top ten.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they restart
at 0 wherever the rules restart the attempt. Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-01/r3/tests.js`: revision 2's checks, the C05 rows (running attempt, the break that
ends it, a completed slot), the migration of a revision 2 checkpoint and the refusal of a revision 3 checkpoint by
revision 2.
