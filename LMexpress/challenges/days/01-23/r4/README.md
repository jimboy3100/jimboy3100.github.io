# Category 01-23 r4: Mobile Legends (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r4.
Revisions 1 to 3 (`../r1/` to `../r3/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).
The rules are those of revision 2 (`../r2/README.md`) with the change below.

## Changes (#238 MATRIX F11)

- **The control run (slots 1 to 5).** A run ends after "ten seconds without a pointer input". Revision 3 measured
  those 10 s to the update's time before reading the update's own inputs, so an update arriving more than 10 s after
  the run's last pointer input (a settled stall longer than 10 s, or an update just after the 10 s mark) ended the
  run even when it carried pointer inputs sent within 10 s of the last one (the inputs made during a stall arrive
  with the late update). Revision 4 measures them to the update's earliest pointer input sent at or before the
  update's time, and to the update's time when it carries none. A keyboard input still ends the run.
- Every other rule, threshold, key, attempt row (revision 3, #238 DC-C05) and schema 1 is unchanged.

## Tests

`node LMexpress/challenges/days/01-23/r4/tests.js`: revision 3's checks, the F11 checks (revision 3 loaded beside it
ends the run at a settled 12 s stall whose late update carries a pointer input sent 5 s after the last one, and at an
update 10.5 s after it carrying one sent at 9.9 s; revision 4 keeps both runs; a pointer input sent 11 s or 10.1 s
after the last one, a keyboard input, and a late update without a pointer input still end it), the migration of
revision 1 to 3 checkpoints and the refusal of a revision 4 checkpoint by revisions 2 and 3.
