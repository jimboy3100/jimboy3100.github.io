# Category 01-24 r4: The Giant Killer (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revisions 1 to 3 (`../r1/` to `../r3/`)
stay unchanged as released records (superseded); their awards count here (award keys are per scope, year, date and
slot) and their checkpoints are migrated as they are (same keys, schema 1). The rules are those of revision 3
(`../r3/README.md`).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`):

- slot 4 Titan Slayer: the giants of 5,000+ eaten in this life (out of 3; counted across gaps of the same life, as
  the rule does, and 0 again in a new life);
- slot 5 King Slayer: the watched giants of 10,000+ first seen while the player was under 5,000, and after the kill
  of one the seconds used of the minute for the fresh top three (out of 60).

Slots 1 to 3 get no row: each count rises at the kill of a watched giant, in its own update. The rows are display
only: never stored, never a completed stage, never part of the checkpoint, and they restart at 0 wherever the rules
restart the attempt. Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-24/r4/tests.js`: revision 3's checks, the C05 rows (during an attempt, after a break
that ends it, a completed slot), the migration of revision 2 and 3 checkpoints and the refusal of a revision 4
checkpoint by revision 3.
