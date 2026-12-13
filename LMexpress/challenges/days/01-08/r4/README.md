# January 8, revision 4: Party Domination (published; replaces r3)

Revision 4 of the #223 dt-burst review (INVENTORY.md R-BURST); revisions 1 to 3 stay as released, superseded.
Tests: `tests.js` (node LMexpress/challenges/days/01-08/r4/tests.js).

- **The update after a settled stall.** The collector stamps a world update with the time its handling began, and
  the gap record of a stall with the time the stalled update was committed. The frame right after the settled
  stall's resumed frame therefore has an interval longer than its at difference by the stalled update's handling time.
  Revision 3 required the interval to be at most the at difference and ended the five-minute survival, the crown
  window and the top-three hold there, so the settled-stall rule (R8-2) did not continue them in practice. Revision 4
  continues them.
- **Bursts of queued updates.** After a stall the browser hands the queued messages over back to back; two updates
  handled within the clock's resolution (0.1 ms in Chrome, 1 ms in Firefox and Safari) carry the same stamp and an
  interval of 0. Revision 3 needed a positive at difference; such an equal-time update now continues the attempts and
  credits nothing.
- **Credit.** An update credits the smaller of its interval and its at difference: no time is credited twice or
  across a stall. An interval of 0 with a positive at difference still ends the attempts; the update right after the
  settled boundary still needs an interval of 0 and credits nothing (R8-2).
- Thresholds, keys and schema 1 unchanged; an r1, r2 or r3 checkpoint is migrated as it is.

## Revision 3 text

See `../r3/README.md` (superseded where the list above differs).
