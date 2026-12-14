# Category 01-22 r4: PRO GAMING: The Art of Precision (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r4.
Revisions 1 to 3 (`../r1/` to `../r3/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 MATRIX F10)

- **Slot 2, Surgical Strike.** The trial asks for no new own cell and no loss "in the update of the capture and the
  five seconds after it". Revision 3 emptied the clean window at an update with a birth or a loss before crediting
  the captures whose five seconds had already passed by that update, so a split in the first update after a
  capture's 5 s mark wiped a capture that had completed its window. Revision 4 first credits every capture whose
  5 s passed (the same `>= 5000 ms` boundary), then a birth or a loss wipes only the captures still inside their
  window; a capture in the update of a birth or a loss still gets nothing.
- Every other rule, threshold, key, attempt row (revision 3, #238 DC-C05) and schema 1 is unchanged.

## Tests

`node LMexpress/challenges/days/01-22/r4/tests.js`: revision 3's checks, the F10 checks (revision 3 loaded beside
it misses the credit at a split or a loss of the update that passes the 5 s mark, revision 4 gives it; a birth or a
loss at 4.999 s and a birth in the capture's own update still wipe it), the migration of revision 1 to 3
checkpoints and the refusal of a revision 4 checkpoint by revisions 2 and 3.
