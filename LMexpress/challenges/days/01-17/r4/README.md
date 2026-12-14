# Category 01-17 r4: The Art of Survival (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 to 3 (`../r1/` to `../r3/`)
stay unchanged as released records (superseded); their awards count here (award keys are per scope, year, date and
slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238)

- **DC-C05, objectives.** Slots 1, 3 and 5 keep the best run; the run going on now is shown after the durable best
  (SDK contract 1.12.0 `attempt`), so a run below an earlier best is visible too:
  - slot 1, Survivor: the current run's credited time (`survival-run`, seconds of 600);
  - slot 3, Untouchable: the current untouched hold at 3,000+ mass (`untouched-run`, seconds of 300);
  - slot 5, Unbreakable: the current run's credited time (`master-run`, seconds of 1,800) and whether a fresh Top 5
    was reached in this run (`master-top`, of 1).

  These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they
  restart at 0 wherever the rules end the run (a break that is no settled stall, a source revision change; a hostile
  loss or an update under 3,000 for the hold). Slots 2 and 4 are escapes of 0.5 to 5 s: no rows.
- Rules, thresholds, keys and schema 1 are unchanged.

## Tests

`node LMexpress/challenges/days/01-17/r4/tests.js`: revision 3's checks, the C05 rows (in a run, across a settled
stall, after a gap, before any Top 5, the hold and its end by a hostile loss or a dip, a completed slot), the migration
of revision 2 and 3 checkpoints and the refusal of a revision 4 checkpoint by revision 3.
