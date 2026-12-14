# Category 01-21 r3: Against the Clock (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r3.
Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 1: while the two minutes after a confirmed spawn run and this spawn has no fast start yet, the mass now
  minus the ejected mass eaten since the spawn (against 1,000) and the time since the spawn;
- slot 2: the captures of 100 or more in the last 20 seconds;
- slot 3: the enemy mass captured in the last 30 seconds;
- slot 4: while the five minutes after a confirmed spawn run, the mass now minus the ejected mass, the enemy mass
  since the spawn and the time since the spawn;
- slot 5: for the 5,000+ start of the last 90 seconds closest to a doubling, the mass now minus the ejected mass
  since it (against twice its mass), the enemy mass since it (against three quarters of its mass) and the time
  since it.

The windows are counted up to the time of the last update, never with stale entries. These rows are display
only: never stored, never a completed stage, never part of the checkpoint, and they restart at 0 wherever the
rules end the attempt (any break other than a settled stall, a death, own-unit feeding, a new spawn, a credited
window). Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-21/r3/tests.js`: revision 2's checks, the C05 rows (during an attempt, the
window pruning, after a break, across a settled stall, a completed slot), the migration of a revision 2
checkpoint and the refusal of a revision 3 checkpoint by revision 2.
