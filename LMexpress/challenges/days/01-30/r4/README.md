# Category 01-30 r4: The Ultimate Predator (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 3 (`../r3/`) stays unchanged as
the released record (superseded), as do revisions 1 and 2; their awards count here (award keys are per scope, year,
date and slot). Revision 3 and revision 2 checkpoints are migrated as they are (same keys, schema 1); a revision 1
checkpoint still starts fresh, as in revision 3.

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 4: the enemy mass of the running chain (of 50,000), its hostile and unknown losses (against the fifth of the
  enemy mass they may reach, at least 10,000) and whether a 5:1 claim waits for its complete settlement;
- slot 5: the enemy mass (of 100,000) and the enemy cells of 3,000+ (of 10) of the running life;
- slots 1-3: no attempt row; every catch counts at once in the durable row.

These rows are display only: never stored, never a completed stage, never part of the checkpoint. The chain rows
show 0 when the rules drop the chain (a break that is not a settled stall, an unattributable frame, a new life) and
keep their values across a settled stall; the life totals restart with a new life. A completed trial shows only its
durable row. Every rule, threshold, key and the schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-30/r4/tests.js`: revision 3's checks, the C05 rows of slots 4 and 5 during an
attempt, after the break that ends it and once the trial is complete, the migration of a revision 3 checkpoint and
the refusal of a revision 4 checkpoint by revision 3.
