# Category 01-16 r3: The Art of Virus Warfare (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 and 2 (`../r1/`, `../r2/`)
stay unchanged as released records (superseded); their awards count here (award keys are per scope, year, date and
slot). A revision 2 checkpoint is migrated as it is (same keys, schema 2); a revision 1 checkpoint (Virus Farmer at
10 viruses) still starts from the initial state, as in revision 2.

## Changes (#238)

- **DC-C05, objectives.** The attempt running now is shown after the durable rows (SDK contract 1.12.0 `attempt`):
  - slot 2, Controlled Explosion: a virus pop recovery running (`pop-recovery`, of 1) and the cells merged back
    since the pop (`pop-merged`, of the pop's cell count minus one);
  - slot 4, Virus Farmer: the extra viruses of the current maximum-cell run (`cap-run-viruses`, of 5) and its mass
    once the run has an extra virus (`cap-run-mass`, of 15,000).

  Two in-memory fields that no rule reads keep the cell count right after the pop and the latest committed mass.
  These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they
  restart at 0 wherever the rules end the attempt (any break, a loss, a split, a birth, leaving the cap). Slot 1
  counts each eat at once, slot 3's escape lasts at most 3 s and slot 5 credits one capture within 10 s of a pop at
  that capture: no rows.
- Rules, thresholds, keys and schema 2 are unchanged.

## Tests

`node LMexpress/challenges/days/01-16/r3/tests.js`: revision 2's checks, the C05 rows (a pop recovery, a manual split
and a gap ending it, a cap run, leaving the cap and a loss ending it, completed slots), the migration of revision 2 and
the fresh start of revision 1 checkpoints and the refusal of a revision 3 checkpoint by revision 2.
