# Category 01-23 r5: Mobile Legends (published; replaces r4)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. `../../../manifest.json` lists r5.
Revisions 1 to 4 (`../r1/` to `../r4/`) stay unchanged as released records (superseded); their awards count here
(award keys are per scope, year, date and slot) and their checkpoints are migrated as they are (same keys, schema 1).
The rules are those of revision 4 (`../r4/README.md`) with the change below.

## Changes (#238 review DC-R06)

- **The control run (slots 1 to 5).** A run ends after "ten seconds without a pointer input". Revision 4 checked only
  the update's earliest pointer input against the run's last one and then took the update's time as the run's last
  pointer input. A late update (a settled stall of 20 s) carrying one pointer input sent 5 s after the last one and
  15 s before the update so kept a run through 15 s without a pointer input (10,000 enemy mass from two runs of
  5,000 awarded Pocket Predator), and two pointer inputs 14 s apart in one late update kept it too.
- Revision 5 keeps the actual send time of the run's last pointer input and checks every interval in order of send
  time: from the run's last pointer input to the update's first, between the update's pointer inputs, and from its
  last one to the update's time. An interval over 10 s ends the run (exactly 10 s keeps it). A pointer input after
  such an interval starts a new run at the update's time, which counts after 3 s as before, so nothing captured in
  that update counts. Only pointer inputs sent at or before the update's time keep or start a run.
- The collector reports one aim per update, with the send time of the last cursor message (`core/live-game.ts`,
  never later than the update), and each split and eject at its send time. A stall over 10 s therefore keeps the
  run only when its late update carries pointer inputs no more than 10 s apart; the inputs it does not report are
  never assumed.
- A keyboard input still ends the run. Every other rule, threshold, key, attempt row and schema 1 is unchanged.

## Tests

`node LMexpress/challenges/days/01-23/r5/tests.js`: revision 4's checks and the R06 checks. Revision 4, loaded
beside it, is shown to keep the run (fail-first) and revision 5 to end it for: 15 s from the last pointer input to
the late update (`touch` 10 and `pocket` 1 on r4, 7 and 0 on r5), 14 s between two pointer inputs of one late
update, a capture in the late update itself, a pointer input stamped after its update, a pointer split 14.5 s after
the last pointer input (slot 2), a running four-to-one merge (slot 3) and a running top-three streak (slot 5).
Several inputs within 10 s keep the run in any listed order; the exact 10 s boundaries (to the update's first input
and to the update) keep it and 10.001 s ends it; the reviewer's controls (one pointer input 1 s before the late
update: 8 and 0 on both; the 12 s stall with a pointer input 5 s into it: the run goes on) hold. Then the migration
of a revision 4 checkpoint and the refusal of a revision 5 checkpoint by revisions 2, 3 and 4.
