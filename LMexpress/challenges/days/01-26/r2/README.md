# Category 01-26 r2: The Comeback King (published; replaces r1)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 1 (`../r1/`) stays unchanged
as the released record (superseded); its awards count here (award keys are per scope, year, date and slot) and its
checkpoint is migrated as it is (same keys, schema 1). The rules are those of revision 1 (`../r1/README.md`).

## Changes (#238 DC-C05)

The attempt running now is shown after each unfinished trial's durable row (SDK contract 1.12.0 `attempt`), only
while the life is observed (the last update was accepted and the player alive), and a row of a fall only while that
fall can still count for the slot:

- slots 1 to 4: a fall in progress, the mass lost to players so far against the share that confirms it (25%; slot 4:
  50%, from first place; slot 3: from the Top 3), while losses still count (10 s) or the share was reached;
- slot 1: a confirmed fall waiting to come back to the Top 10;
- slot 2: the seconds since a confirmed fall, while the Top 5 within 3 minutes is still open;
- slot 3: the seconds since a confirmed fall from the Top 3, while the Top 3 within 5 minutes is still open;
- slot 4: a confirmed half-mass fall from first place waiting for first place;
- slot 5: the returns to first place of this life (out of 2), a confirmed Top 3 fall waiting for first place, and
  after the second return the seconds of the running first-place hold (out of 180).

The rows are display only: never stored, never a completed stage, never part of the checkpoint, and they end
wherever the rules end the attempt (a break ends a fall in progress and the hold; a death or a new life ends a
confirmed fall and the returns). Rules, thresholds, keys and schema are unchanged.

## Tests

`node LMexpress/challenges/days/01-26/r2/tests.js`: revision 1's checks, the C05 rows (during an attempt, after a break
that ends it, a completed slot), the migration of a revision 1 checkpoint and the refusal of a revision 2 checkpoint
by revision 1.
