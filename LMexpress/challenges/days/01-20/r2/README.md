# Category 01-20 r2: Territorial Control (published; replaces r1)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B4. A new package on the
positions of SDK contract 1.11.0 (`observe.source` revision 2). Published on 2026-12-13 (#223 R-STALL, ffa3692df), replacing r1, and since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification on official captures (D15).

## Evidence

`combat.eats`, `consumption.own`, `interference`, `lifecycle`, `observe.consumption`, `observe.own-cells`,
`observe.source` (revision 2), `ownership`, `rank.fresh` (revision 2), `source.agario.live`, `world.mass`, all
offered on `agario.ffa` (Legend Mod adapter version 10).

## Rules

- **Canonical position**: a raw position is placed on the map with the server border of `observe.source`
  revision 2: `(x - (minX + maxX) / 2) * 14142.135623730952 / (maxX - minX)`, y alike. Never the screen, the
  camera, Rotate Map or the minimap. An unknown border gives no position.
- **Sectors**: 3 x 3 (0 1 2 / 3 4 5 / 6 7 8). A position within 300 units of an inner sector line is in no
  sector, so standing on a line or a split's flicker across it counts for neither side.
- **Player position**: the mass-weighted centre of the earning life's own cells (a split piece thrown ahead
  moves it only by its share of the mass). **Capture position**: the eating cell's position before the eat,
  from the matching `observe.consumption` eat; without it a capture has no sector.
- **Hold**: the player position stays in one sector for 5 s of committed updates. Updates more than 2 s apart,
  a gap, a reset, ineligibility, a death, an own-unit eat or incomplete own-cell, consumption or source
  observations end a running hold and a circuit. A new source revision (another border or server) is a new
  life for the sector accumulations.
- Slot 1 Explorer: all nine sectors held in one life (holds accumulate across gaps of the same life).
- Slot 2 Border Patrol: three enemy captures in each of the four corners, over the whole day.
- Slot 3 Cross-Country Hunter: 1,000 enemy mass captured in each of the nine sectors in one life.
- Slot 4 World Traveller: the eight outer sectors held one after another in ring order, either way round
  (stops in the centre allowed), the last hold within 10 minutes of entering the first, at 3,000 mass or more at
  every update.
- Slot 5 Master of the Map: in one life, a World Traveller circuit, then the centre held, 15,000 enemy mass with
  at least 1,000 in each of six sectors, and a fresh rank 1 to 3 with at least ten listed rows.

## Balancing notes (B4.19-B4.20 in INVENTORY.md)

- The map is about 14,142 units wide and the ring through the eight outer sector centres about 38,000 units.
  By a rough estimate of the speed of a 3,000-mass cell that is about five minutes of travel, so ten minutes
  leaves room for detours and fights; the limit is provisional until official captures measure it.
- Holding is five seconds, not a touch: a dash across a corner does not count.

## Limitations

The captured players cannot be proved independent of the captor; a friend fed in a corner is not detectable.

Tests: `node LMexpress/challenges/days/01-20/r2/tests.js`.

## Revision 2 (#223 settled-stall review, R20-1)

A **settled stall** is a gap of reason `stall` (the collector saw an update arrive more than 250 ms after the previous one at
the official 40 ms rate, or 6 times the measured cadence, at most 1 s) after which combat.accounting settled the segment
complete: no update was lost, only delayed. The update right after the settled boundary (no message between them) continues
the outer circuit (its ten minutes keep running; a hold in progress restarts, so the stalled time never counts toward a 5 s hold). Any other break (an incomplete settlement, an incomplete update even right after the settled boundary, a fault, a
sequence gap, an unattributable update, a death) ends it as before. Revision 1 (`../r1/`) ended it at every stall and stays as
released (superseded); its awards count here, and its checkpoint is migrated as it is (SDK 1.11.1 `migrate`: thresholds and
keys unchanged). INVENTORY.md, decision R20-1.
