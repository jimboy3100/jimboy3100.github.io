# Category 01-25 r4: The Minimalist (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 to 3 (`../r1/` to `../r3/`)
stay unchanged as released records (superseded); their awards count here (award keys are per scope, year, date and
slot). A revision 2 or 3 checkpoint is migrated as it is (same keys, schema 1); a revision 1 checkpoint starts fresh,
as in revisions 2 and 3 (its slot 2 differs). The rules are those of revision 3 (`../r3/README.md`).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`). The life
rows are shown only while the life is whole (observed from its confirmed spawn, no break, never a third cell), the
only life the rules credit; they are 0 otherwise.

- slot 2: the peak mass of this whole two-cell life (out of 3,000);
- slot 3: the seconds as two cells of 2,000+ summed in the running run (out of 120); the durable best hides a
  shorter running run;
- slot 4: the enemy mass of this whole two-cell life (out of 20,000); the durable best hides a smaller one;
- slot 5: the peak mass (out of 20,000) and the seconds in a fresh top three (out of 300) of this whole two-cell life.

Slot 1 gets no row: each capture counts in its own update. The rows are display only: never stored, never a
completed stage, never part of the checkpoint, and they restart at 0 wherever the rules restart the attempt. Rules,
thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-25/r4/tests.js`: revision 3's checks, the C05 rows (during an attempt, after a break
that ends it, a completed slot), the migration of revision 2 and 3 checkpoints, the fresh start of a revision 1
checkpoint and the refusal of a revision 4 checkpoint by revision 3.
