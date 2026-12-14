# Category 01-22 r2: PRO GAMING: The Art of Precision (published; replaces r1)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B4. Owner decision D2:
PRO GAMING becomes Day 22 and keeps only its precision part, the ratio captures. The PRO GAMING candidate stays
unchanged in `../../../sdk/candidates/01-06-r1` (its description is dated 01-22). Published on 2026-12-13 (#223 R-STALL, ffa3692df), replacing r1, and since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification on official captures (D15).

## Evidence

`combat.eats`, `consumption.own`, `interference`, `lifecycle`, `observe.consumption`, `ownership`, `rank.fresh`
(revision 2), `source.agario.live`, `world.cells`, all offered on `agario.ffa` (Legend Mod adapter version 6).

## Rules

- A **precision capture** is a `combat.eats` `enemy` record of at least 100 mass whose victim weighs 40% to 60%
  (inclusive) of the eating cell's committed mass before the eat. The eater mass is read from the same eat
  (same victim and eater incarnations) in `observe.consumption`; an eat without a known eater mass, or an
  update whose consumption observations are incomplete, gives no credit. Never a drawn size.
- **Time** is the monotonic commit clock between committed updates of one continuous stream. Updates more than
  2 s apart, a gap, a reset, ineligibility, a death or an `ownUnit` eat end every running attempt; limits are
  inclusive. **Hostile loss** is every `loss`, `unknown-loss` and `own.removed`.
- Slot 1 Calculated Attack: 15 precision captures.
- Slot 2 Surgical Strike: 10 precision captures followed by no birth and no hostile loss in the capture's own
  update and the 5 s after it; credited at the first update 5 s after the capture.
- Slot 3 Target Selection: four precision captures of at least 300 within 30 s (first to fourth); a credited
  selection clears the window; five selections.
- Slot 4 Precision Under Pressure: precision captures by four different own cells within 30 s; a credited chain clears
  the window; three chains.
- Slot 5 The Professional: in one run without hostile loss, 20 precision captures and 15,000 enemy mass, then
  a fresh rank 1 to 3 of the earning life with at least ten listed rows before the run ends.

## Balancing notes (B4.12-B4.14 in INVENTORY.md)

- PRO GAMING's Double Impact and The Sixteen are split execution and 16-cell recombination, which Days 2-4,
  1 and 18 already reward; they are not carried.
- The 40-60% band is a meaningful target choice: a cell can eat what is under about 75% of it, so most
  ordinary captures are bigger or smaller than the band. The 100 mass floor keeps pellets of ejected-size
  cells out.
- The Professional adds the fresh top three so slot 5 is a full game, not 20 lucky captures.

## Limitations

No evidence can prove that the captured players act independently of the captor; a friend feeding himself at
half the captor's size is not detectable.

Tests: `node LMexpress/challenges/days/01-22/r2/tests.js`.

## Revision 2 (#223 settled-stall review, R22-1)

A **settled stall** is a gap of reason `stall` (the collector saw an update arrive more than 250 ms after the previous one at
the official 40 ms rate, or 6 times the measured cadence, at most 1 s) after which combat.accounting settled the segment
complete: no update was lost, only delayed. The update right after the settled boundary (no message between them) continues
every running attempt, The Professional's run without a hostile loss included. Any other break (an incomplete settlement, an incomplete update even right after the settled boundary, a fault, a
sequence gap, an unattributable update, a death) ends it as before. Revision 1 (`../r1/`) ended it at every stall and stays as
released (superseded); its awards count here, and its checkpoint is migrated as it is (SDK 1.11.1 `migrate`: thresholds and
keys unchanged). INVENTORY.md, decision R22-1.
