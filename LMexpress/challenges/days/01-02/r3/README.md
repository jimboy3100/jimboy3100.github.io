# Category 01-02 r3: The Art of the Popsplit (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`). Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as
released records (superseded); their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

- Slot 5 (while fewer than four triple lives) shows the popsplits of this observed life after its durable rows
  (SDK contract 1.12.0 `attempt`): the rule's per-life count, kept across a break, 0 after a credited triple life,
  once the life's cells are gone and in a new life. One in-memory display field (`lifeOver`) that no rule reads.
- Slots 1 to 4 show no attempt row: a popsplit sequence lasts at most about 5 s, so a row would only flash.

The row is display only: never stored, never a completed stage, never part of the checkpoint. Rules, thresholds,
keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-02/r3/tests.js`: revision 2's checks, the C05 rows, the migration of a revision 2
checkpoint and the refusal of a revision 3 checkpoint by revision 2.
