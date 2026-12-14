# Category 01-19 r3: Mass Economy (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r3.
Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 2: the food mass of this life (the durable row keeps the best life);
- slot 3: while an organic run from a confirmed spawn runs, the committed mass now minus the ejected mass eaten
  in it, against 3,000;
- slot 4: the enemy mass and the mass lost in this stretch (at most 2,000);
- slot 5: while the run began at a confirmed spawn and no own unit fed it, the peak mass, the enemy mass and
  the mass lost since the spawn against a tenth of that enemy mass.

Slot 1 counts every pellet at its update and has no attempt row. These rows are display only: never stored,
never a completed stage, never part of the checkpoint, and they restart at 0 wherever the rules end the run (any
break other than a settled stall, a death, a new life). Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-19/r3/tests.js`: revision 2's checks, the C05 rows (during a run, after a
break, across a settled stall, a completed slot), the migration of a revision 2 checkpoint and the refusal of a
revision 3 checkpoint by revision 2.
