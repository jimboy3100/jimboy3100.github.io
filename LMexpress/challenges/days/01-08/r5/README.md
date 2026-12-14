# Category 01-08 r5: Party Domination (published; replaces r4)

Five grouped objectives (API 3, `day.ts`, `description.json`). Revisions 1 to 4 (`../r1/` to `../r4/`) stay unchanged as
released records (superseded); their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable rows (SDK contract 1.12.0 `attempt`):

- slot 1: the credited seconds of the running survival at 1,000 mass;
- slot 2 (while this life is observed from its spawn and not yet credited): the eject requests of this life;
- slot 3: no attempt row (its durable rows add the captures of every adjacent update);
- slot 4: the eject requests since taking first place, while that window runs;
- slot 5: the credited seconds of the running top-three hold.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they restart
at 0 wherever the rules restart the attempt. Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-08/r5/tests.js`: revision 4's checks, the C05 rows, the migration of a revision 4
checkpoint and the refusal of a revision 5 checkpoint by revision 4.
