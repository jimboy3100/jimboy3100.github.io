# Category 01-22 r3: PRO GAMING: The Art of Precision (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r3.
Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 3: the precision captures of 300 or more in the last 30 seconds;
- slot 4: the different own cells with a precision capture in the last 30 seconds;
- slot 5: the precision captures and the enemy mass of the run without a hostile loss.

Slot 1 counts every precision capture at its update and has no attempt row; slot 2's 5 s clean check is not
shown (it would only flash). The windows are counted up to the time of the last update, never with stale
entries. These rows are display only: never stored, never a completed stage, never part of the checkpoint, and
they restart at 0 wherever the rules end the attempt (any break other than a settled stall, a death, own-unit
feeding, a hostile loss for slot 5, a credited window). Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-22/r3/tests.js`: revision 2's checks, the C05 rows (during an attempt, the
window pruning, after a break, across a settled stall, a completed slot), the migration of a revision 2
checkpoint and the refusal of a revision 3 checkpoint by revision 2.
