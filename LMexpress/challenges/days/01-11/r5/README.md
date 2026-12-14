# Category 01-11 r5: The Master Strategist (published; replaces r4)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 2 to 4 (`../r2/` to `../r4/`)
stay unchanged as released records (superseded); their awards count here and their checkpoints are migrated as they are
(same keys, schema 1).

## Changes (#238 DC-C05)

The durable rows of the timed trials are the best hold so far, so a second attempt after a good first one showed
nothing until it passed the old best. The hold going on now is shown after the durable row (SDK contract 1.12.0
`attempt`):

- **Slot 4:** the current continuous Top 5 hold, in seconds (toward 300).
- **Slot 5:** the current continuous #1 hold at 20,000+ mass, in seconds (toward 180).
- Slots 1 to 3 show none: slots 1 and 2 count one capture per eat, slot 3's best mass already rises with the current mass.

These rows are display only: never stored, never a completed stage, never part of the checkpoint. They restart at 0
wherever the rules restart the hold (a settled stall and the wait for the strategy sample keep it without credit, as the
rules do). Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-11/r5/tests.js`: revision 4's checks, the C05 rows, the migration of a revision 4
checkpoint and the refusal of a revision 5 checkpoint by revision 4.
