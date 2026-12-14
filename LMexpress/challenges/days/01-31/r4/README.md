# Category 01-31 r4: The Legend of Legends (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 3 (`../r3/`) stays unchanged as
the released record (superseded), as do revisions 1 and 2; their awards count here (award keys are per scope, year,
date and slot). Revision 3 and revision 2 checkpoints are migrated as they are (same keys, schema 1); a revision 1
checkpoint still starts fresh, as in revision 3.

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable rows (SDK contract 1.12.0 `attempt`):

- slot 1: the mass now (of 10,000) and the enemy mass (of 5,000) of the running life, only for a life from a
  confirmed spawn at 300 or less (the mass now is a display-only field of the machine, read by no rule);
- slot 2: no attempt row; its durable rows are the day's running totals;
- slot 3: the enemy mass of the running life (of 50,000) and its climb (1: confirmed outside the board, 2: then first);
- slot 4: the credited seconds of the running first-place hold (of 300) and the life's peak mass (of 25,000), 0 for a
  life that already counted;
- slot 5: only while the life is uninterrupted: its credited seconds in first place (of 600), its enemy mass (of
  100,000) and its confirmed split captures (of 20); the peak mass, the 16-to-1 cycle, the 5:1 ratio and a claim
  waiting for its settlement get no row (three rows at most).

These rows are display only: never stored, never a completed stage, never part of the checkpoint. They restart
where the rules restart the attempt (a new life; for the hold and the uninterrupted life a break that is not a
settled stall) and keep their values across a settled stall. A completed trial shows only its durable rows. Every
rule, threshold, key and the schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-31/r4/tests.js`: revision 3's checks, the C05 rows of slots 1, 3, 4 and 5 during
an attempt, after the break that ends it and once the trial is complete (slot 2: only its durable rows), the
migration of a revision 3 checkpoint and the refusal of a revision 4 checkpoint by revision 3.
