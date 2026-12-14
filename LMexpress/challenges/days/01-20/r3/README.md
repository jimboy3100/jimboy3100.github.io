# Category 01-20 r3: Territorial Control (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r3.
Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 1: the sectors held this life;
- slot 3: the sectors with 1,000 enemy mass this life;
- slot 4: the outer sectors held in the running circuit and the circuit time used (10 minutes at most);
- slot 5: the circuit and then the centre held this life (two phases), the enemy mass of this life and the
  sectors with 1,000 enemy mass this life.

Slot 2 counts every corner capture at its update and has no attempt row. The 5 s sector hold in progress is not
shown (it would only flash). These rows are display only: never stored, never a completed stage, never part of
the checkpoint, and they restart at 0 wherever the rules restart the attempt (the circuit at any break other than
a settled stall, below 3,000 mass, a wrong step or after 10 minutes; the life rows at a new life or source
revision). Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-20/r3/tests.js`: revision 2's checks, the C05 rows (during an attempt, after a
break, across a settled stall, a completed slot), the migration of a revision 2 checkpoint and the refusal of a
revision 3 checkpoint by revision 2.
