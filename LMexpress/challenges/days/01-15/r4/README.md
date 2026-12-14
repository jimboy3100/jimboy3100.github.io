# Category 01-15 r4: Pure Skill (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 to 3 (`../r1/` to `../r3/`)
stay unchanged as released records (superseded); their awards count here (award keys are per scope, year, date and
slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238)

- **DC-C05, objectives.** Each trial keeps the best of any unassisted life; the current life is now shown after each
  unfinished trial's durable best (SDK contract 1.12.0 `attempt`), so a life below an earlier best is visible too:
  survival this life (`survival-life`, seconds of 180), enemy cells this life (`cells-life`, of 10), split attacks
  this life (`attacks-life`, of 5), best mass this life (`mass-life`, of 10,000) and the current Top 3 hold this life
  (`rank-life`, seconds of 120). Each is the same run value the rule credits, shown only while the life still counts
  (an observed spawn, proven unassisted, not ended). A running split attack (at most 1 s) is not shown.

  These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they
  restart at 0 wherever the rules end the life's run (a break that is no settled stall, a helper, a death, a new life;
  a fresh rank over 3 restarts the Top 3 hold).
- Rules, thresholds, keys and schema 1 are unchanged.

## Tests

`node LMexpress/challenges/days/01-15/r4/tests.js`: revision 3's checks, the C05 rows (in a life, across a settled
stall, a fresh rank 4, a new life, an ineligible update and a helper, a completed slot), the migration of revision 2
and 3 checkpoints and the refusal of a revision 4 checkpoint by revision 3.
