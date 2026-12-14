# Category 01-09 r3: Conquer & Survive (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 and 2 (`../r1/`, `../r2/`) stay
unchanged as released records (superseded); their awards count here and their checkpoints are migrated as they are
(same keys, schema 2).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable rows (SDK contract 1.12.0 `attempt`):

- **Slot 1:** the mass of the current Teams life observed from its spawn and not yet credited (toward 2,000).
- **Slot 3:** the low point of this life (observed, not yet recovered) and the mass gained since it (toward 2,000).
- **Slot 5:** the Teams mass now (toward 10,000), the current dominance hold in seconds (toward 300) and the eligible
  Battle Royale wins in a row (toward 2; 0 once the next round could no longer start within five minutes).
- Slots 2 and 4 show none: each counts a finished round.

These rows are display only: never stored, never a completed stage, never part of the checkpoint, and they restart at 0
wherever the rules restart the attempt. Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-09/r3/tests.js`: revision 2's checks, the C05 rows, the migration of a revision 2
checkpoint and the refusal of a revision 3 checkpoint by revision 2.
