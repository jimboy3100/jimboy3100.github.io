# Category 01-07 r5: Masters of Experimental (published; replaces r4)

Five grouped objectives (API 3, `day.ts`, `description.json`). Revisions 1 to 4 (`../r1/` to `../r4/`) stay unchanged as
released records (superseded); their checkpoints are migrated as they are (same keys, caps, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`); the
durable rows of slots 1, 2 and 4 show the best record, so a weaker running attempt was invisible before:

- slots 1 and 2: the heavy and the small spiked cells of this whole life (the rule's per-life count);
- slot 3: no attempt row (a single observed eat);
- slot 4: the credited seconds of the running survival run;
- slot 5: the credited seconds of the running first-place run and its heavy spiked cells.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they restart
at 0 wherever the rules restart the attempt. Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-07/r5/tests.js`: revision 4's checks, the C05 rows, the migration of a revision 4
checkpoint and the refusal of a revision 5 checkpoint by revision 4.
