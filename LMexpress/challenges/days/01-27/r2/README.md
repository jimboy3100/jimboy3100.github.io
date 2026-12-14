# Category 01-27 r2: The Art of Defense (published; replaces r1)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 1 (`../r1/`) stays unchanged
as the released record (superseded); its awards count here (award keys are per scope, year, date and slot) and its
checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 1: the longest running survival of a threatened fragment whose hostile is not yet credited (seconds of 10);
- slot 2: the running four-cell formation hold (seconds of 20);
- slot 3: the running fortress hold (seconds of 60) and the different hostiles that threatened its cells (of 3);
- slot 4: the longest running survival of a threat not yet countered (seconds of 10) and the time left in the
  longest open counter window of a survived threat not yet countered (seconds of 60);
- slot 5: the survived threats (of 5) and the enemy mass (of 5,000) of the running guardian run.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they
restart at 0 wherever the rules drop the attempt (a gap, an ineligible frame, a loss, another cell set). A
completed trial shows only its durable row. Every rule, threshold, key and the schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-27/r2/tests.js`: revision 1's checks, the C05 rows of every slot during an
attempt, after the break that ends it and once the trial is complete, the migration of a revision 1 checkpoint
and the refusal of a revision 2 checkpoint by revision 1.
