# Category 01-04 r3: The Art of the Counterattack (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r3.
Revisions 1 and 2 (`../r1/`, `../r2/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot). A revision 2 checkpoint is migrated as it is (same keys, schema 2);
a revision 1 checkpoint starts afresh, as it did in revision 2.

## Changes (#238)

- **DC-R01 (MATRIX.md F1), all slots.** Revision 2 ended a reversal at any eat of an own cell or of the attacker,
  dropped a pending split at any own eat and declined a fragmentation batch with an own eat in it, so eating a
  pellet or ejected mass (the Legend Mod collector reports ejected mass in `observe.consumption`; other adapters may
  report pellets) voided an otherwise observed reversal. Revision 3 treats a resource eat (victim type `food` or
  `ejected`, no owner, a player eater) by an own cell or by the episode's attacker as neutral: before the capture,
  in the capture's update after it, between a confirmed split and the batch, and in the batch update. Its mass is
  still bounded by the unchanged budget checks (the child's mass at the capture against half the starting mass plus
  the intercepted fragments, the capture against the attacker's mass plus what it was fed; 5% + 16 each), so a large
  resource gain earns nothing.
- Every other eat keeps its revision 2 meaning: a player or virus eaten by an own cell, an own loss, an unknown
  loss, an eat of or by the donor root or an uncounted fragment, the excluded virus eaters. Thresholds, counters,
  keys and checkpoint schema 2 are unchanged. No attempt rows: a reversal lasts at most 2 s.

## Tests

`node LMexpress/challenges/days/01-04/r3/tests.js`: revision 2's checks, then the F1 checks, each run on revision 3
and on revision 2 (which fails the positive ones): a pellet or ejected mass eaten by the child, the other own cell
or the attacker mid-episode, by the child after the capture in the same update, between a pre-fragment split and the
batch and in the batch update (all credited); a player, a virus, 2,000 of ejected mass over the budget, an uncounted
fragment or the root eating, an own loss, an unknown loss and no capture (still nothing); the migration of revision
1 and 2 checkpoints and the refusal of a revision 3 checkpoint by revision 2.
