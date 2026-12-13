# January 8, revision 3: Party Domination (published; replaces r2)

Revision 3 of the #223 settled-stall review (INVENTORY.md R8-2, R-MODES); revisions 1 and 2 stay as released, superseded.
Tests: `tests.js` (node LMexpress/challenges/days/01-08/r3/tests.js).

- **Settled stalls keep the running attempts.** The day requires `combat.accounting` (and `combat.eats`), offered by the
  Party-local descriptor since version 7-party-local. A stall that the accounting settled complete no longer ends the
  five-minute survival, the life's eject count, the crown window or the top-three hold. Only the update right after the
  settled boundary (seq + 2) continues them; anything in between, an unsettled or incomplete stall, or any other break
  (a claim lapse, a missing family) ends them as in r2. The stalled interval is never credited.
- **Unknown rank after a stall.** Until the new stream's first board the crown window and the top-three hold are kept
  without credit (no time, no eject request for the crown; 5,000 mass still required for the hold); a fresh rank out of
  the top three or out of the listed rows ends them.
- A teammate's cell is a remote cell like any other for the accounting; nothing proves party membership (D4).
- The observed spawn stays with the life token (r2). Thresholds, keys and schema 1 unchanged; an r1 or r2 checkpoint is
  migrated as it is.

Simulation (INVENTORY.md R-MODES: the real adapter in the day's mode, the SDK runtime and this package; spikes of 300-3,000 ms as a Poisson process; 8 attempts): Brothers in Arms 8/8, 5/8, 0/8 in r2 against 8/8 in r3 at 0, 1/5 and 1 spike a minute; Total Domination 8/8,
6/8, 1/8 against 8/8 (a Party room of at least five players is still needed for slots 4 and 5).

## Revision 2 text

See `../r2/README.md` (superseded where the list above differs).
