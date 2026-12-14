# Category 01-28 r4: The Perfect Game (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 3 (`../r3/`) stays unchanged as
the released record (superseded), as do revisions 1 and 2; their awards count here (award keys are per scope, year,
date and slot). Revision 3 and revision 2 checkpoints are migrated as they are (same keys, schema 1); a revision 1
checkpoint still starts fresh, as in revision 3.

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 1: the peak mass of the running clean life (of 3,000);
- slot 2: the captures of 100+ mass in the running clean run (of 25);
- slot 3: the confirmed split captures (of 5) and the recombinations to one (of 5) in the running clean run;
- slot 4: the enemy mass (of 20,000) of the running clean run and whether it reached the Top 3;
- slot 5: the enemy mass (of 30,000), the confirmed split captures (of 10) and the credited seconds in first place
  (of 300) of the running clean life (its peak mass is not shown: three rows at most).

These rows are display only: never stored, never a completed stage, never part of the checkpoint. They show 0
when the rules drop the clean run or clean life (a loss, a break that is not a settled stall, a new life) and keep
their values across a settled stall, as the rules do. A claim waiting for its complete settlement keeps its reached
values shown. A completed trial shows only its durable row. Every rule, threshold, key and the schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-28/r4/tests.js`: revision 3's checks, the C05 rows of every slot during an
attempt, after the break that ends it and once the trial is complete, the migration of a revision 3 checkpoint
and the refusal of a revision 4 checkpoint by revision 3.
