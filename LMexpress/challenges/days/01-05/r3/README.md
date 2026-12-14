# Category 01-05 r3: Solo Against the World (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`). Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as
released records (superseded); their checkpoints are migrated as they are (same keys, schema 2).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 1: the enemy mass and the mass (eaten ejected mass left out) of this qualifying life;
- slot 2: the cells and the enemy mass of the running sequence (captures of the last 90 s);
- slot 3: whether the attacker was eaten back and the mass against the mass before the loss (no rows while no
  counterattack runs);
- slot 4: the enemy mass of the running sequence at eight cells or more;
- slot 5: confirmed outside the top ten, the running first-place hold's credited seconds and the life's enemy mass.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they restart
at 0 wherever the rules restart the attempt. Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-05/r3/tests.js`: revision 2's checks, the C05 rows, the migration of a revision 2
checkpoint and the refusal of a revision 3 checkpoint by revision 2.
