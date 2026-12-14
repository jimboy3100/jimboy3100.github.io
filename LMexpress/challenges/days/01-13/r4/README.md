# Category 01-13 r4: Multibox Mastery (published; replaces r3)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r4.
Revisions 1 to 3 (`../r1/` to `../r3/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238)

- **DC-R04, slot 4 attempt rows.** Revision 3 showed the four-player hold and the holding players with a request
  from the four longest runs (in an arbitrary order among equal runs), while the award reads every group of four.
  With five players holding 2,500 and four of them having acted, the rows could read 3 of 4 acted although the
  award needed no further request. Revision 4 shows one group of four: the one the award is closest to (the most
  members with a request inside the group's hold, then the longest hold; at most 15 groups of the six-player
  roster). A group of four that all acted shows the same hold the award reads at 60 s.
- Display only: every rule, threshold, key and schema 1 is unchanged, as are the other attempt rows. Revision 3's
  changes (DC-C04 holds per unit, DC-C05 attempt rows) are kept as they are.

## Tests

`node LMexpress/challenges/days/01-13/r4/tests.js`: revision 3's checks, the R04 cases (the review's five-player
fixture, where revision 3 shows 3 of 4 and revision 4 shows 4 of 4 and awards at 60 s with no further request; no
request yet, the same rows as revision 3; six tied runs with five players acting; a player who acted dropping below
2,500; fewer than four players at 2,500), the migration of revision 1 to 3 checkpoints and the refusal of a revision 4
checkpoint by revision 3.
