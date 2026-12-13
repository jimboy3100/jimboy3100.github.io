# January 7 r3: Masters of Experimental (published; replaces r2)

Revision 3 of the #223 settled-stall review (INVENTORY.md R7-2, R-MODES); revisions 1 and 2 stay as released, superseded.
Tests: `tests.js` (node LMexpress/challenges/days/01-07/r3/tests.js).

- **Settled stalls keep the timed runs.** The day requires `combat.accounting` (and `combat.eats`, which it requires),
  offered in `agario.experimental` since adapter 11. A stall (one world update more than 250 ms late) that the accounting
  settled complete no longer ends Controlled Chaos or King of Experimental. Only the update right after the settled
  boundary (its seq is the previous accepted update's seq + 2) continues them; anything in between, an unsettled or
  incomplete stall, or any other break ends them as in r2. The stalled interval is never credited.
- **Unknown rank after a stall.** Until the new stream's first board the rank is unknown: the first-place run is kept
  without credit and counts no heavy eat; a fresh rank other than first ends it.
- **Incomplete updates.** With the accounting requested, an update in which an own cell left without an eat record or
  a spiked cell ate an own cell is incomplete: the day does not see it (its eats are not counted) and it ends both runs.
- The two collection trials stay per life (r2). Thresholds, keys, caps and schema 1 unchanged; an r1 or r2 checkpoint
  is migrated as it is.

Simulation (INVENTORY.md R-MODES: the real adapter in the day's mode, the SDK runtime and this package; spikes of 300-3,000 ms as a Poisson process; 8 attempts): Controlled Chaos 8/8, 5/8, 1/8 in r2 against 8/8 in r3 at 0, 1/5 and 1 spike a minute; King of Experimental
8/8, 5/8, 0/8 against 8/8.

## Revision 2 text

See `../r2/README.md` (superseded where the list above differs).
