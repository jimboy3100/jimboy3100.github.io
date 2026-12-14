# Category 01-10 r5: Conquer Expanding Land (published; replaces r4)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 to 4 (`../r1/` to `../r4/`)
stay unchanged as released records (superseded); their awards count here and their checkpoints are migrated as they are
(same keys, schema 1).

## Changes (#238 DC-C05)

The durable rows of the timed trials are the best run so far, so a second attempt after a good first one showed nothing
until it passed the old best. The run going on now is shown after the durable row (SDK contract 1.12.0 `attempt`):

- **Slot 1:** the current uninterrupted run at 1,000+ mass, in seconds (toward 300).
- **Slot 4:** the current uninterrupted Top 3 hold, in seconds (toward 180).
- **Slot 5:** the current uninterrupted #1 hold at 10,000+ mass, in seconds (toward 300).
- Slots 2 and 3 show none: slot 2 counts one cell per eat, slot 3's best mass already rises with the current mass.

These rows are display only: never stored, never a completed stage, never part of the checkpoint. They restart at 0
wherever the rules restart the run (a settled stall keeps it, as the rules do). Rules, thresholds, keys and schema are
unchanged.

## Tests

`node LMexpress/challenges/days/01-10/r5/tests.js`: revision 4's checks, the C05 rows, the migration of a revision 4
checkpoint and the refusal of a revision 5 checkpoint by revision 4.
