# Category 01-13 r3: Multibox Mastery (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r3.
Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238)

- **DC-C04, slots 1 and 4.** Revision 2 keyed the three- and four-player holds on the set of all units at the
  mass threshold, so a surplus unit crossing the threshold restarted a valid hold of the same units. Revision 3
  keeps one run of credited time per living unit at the threshold (at most six units, the roster); the hold is
  the third (slot 1) or fourth (slot 4) longest run. A surplus unit crossing the threshold neither starts nor
  ends the hold; a required unit falling below it ends the hold unless enough other units held as long; a new
  unit starts its own run at 0. Slot 4 needs four of the holding players to each have a focused split/eject
  request inside the hold (a request of a unit outside the hold, or before the hold began, does not count).
  The same living roster, the action rules, every threshold and every other trial are unchanged; a roster
  change, a gap, a known party, an incomplete observation or a lost focus still ends every attempt.
- **DC-C05, objectives.** The attempt running now is shown after each unfinished trial's durable row (SDK
  contract 1.12.0 `attempt`): players at the threshold now and the hold's credited seconds (slots 1 and 4), the
  first request of a pair (slot 2), the players with two requests (slot 3), the holding players with a request
  (slots 4 and 5) and the six-player hold (slot 5). These rows are display only: never stored, never a completed
  stage, never part of the checkpoint, and they restart at 0 wherever the rules restart the attempt.

## Tests

`node LMexpress/challenges/days/01-13/r3/tests.js`: revision 2's checks, the C04 cases (surplus crossings at 500 and
2,500, a required unit dropping, a replacement unit, units reaching the threshold at different times, gap, roster
change, a request outside or before the hold, the exact 59/60 s boundary), the C05 rows, the migration of revision 1
and 2 checkpoints and the refusal of a revision 3 checkpoint by revision 2.
