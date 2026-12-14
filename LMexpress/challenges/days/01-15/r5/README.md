# Category 01-15 r5: Pure Skill (published; replaces r4)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r5.
Revisions 1 to 4 (`../r1/` to `../r4/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).

## Changes (#238 MATRIX F7)

- **Slot 3, Natural Predator.** A split attack counts when a child of a confirmed split captures an enemy cell in a
  later update within 1 second, "with no other split, loss or virus between". Revision 4 cancelled the attack at any
  combat entry other than an enemy capture, so an own natural merge of older own cells in that second also cancelled
  it. Revision 5 cancels it only at another split, a combat `loss` or `unknown-loss`, or a split interaction loss,
  unknown loss or virus; a `merge` no longer cancels. The split's own update must still carry nothing else.
- Every other rule, threshold, key, attempt row (revision 4, #238 DC-C05) and schema 1 is unchanged.

## Tests

`node LMexpress/challenges/days/01-15/r5/tests.js`: revision 4's checks, the F7 checks (revision 4 loaded beside it
cancels the attack at an own natural merge and credits it without one, revision 5 credits it with the merge; another
split, a loss, an unknown loss and a virus still cancel it), the migration of revision 1 to 4 checkpoints and the
refusal of a revision 5 checkpoint by revisions 3 and 4.
