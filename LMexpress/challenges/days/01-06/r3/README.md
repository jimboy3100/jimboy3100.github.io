# Category 01-06 r3: Clan Warfare (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`). Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as
released records (superseded); their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable rows (SDK contract 1.12.0 `attempt`):

- slot 1: the members of the running cohort that reached 2,000 mass;
- slot 2: the credited seconds of the running growth hold;
- slot 3 (while this observed life has no credited session): the running session's credited seconds and its
  members at 5,000 mass;
- slot 4: no attempt row (its durable rows add every credited sample);
- slot 5 (while this observed life has no credited hold): the running top-three hold's credited seconds.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they restart
at 0 wherever the rules restart the attempt. Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-06/r3/tests.js`: revision 2's checks, the C05 rows, the migration of a revision 2
checkpoint and the refusal of a revision 3 checkpoint by revision 2.
