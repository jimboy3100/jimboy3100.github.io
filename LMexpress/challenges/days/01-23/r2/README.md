# Category 01-23 r2: Mobile Legends (published; replaces r1)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B4. A new package on the
input devices of SDK contract 1.11.0 (`observe.input` revision 2). Published on 2026-12-13 (#223 R-STALL, ffa3692df), replacing r1, and since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification on official captures (D15).

## D13 (recommended option (a), pending the owner's confirmation)

The day is a touch day with an equivalent manual path on a desktop: **pointer control**. Touch, mouse and pen
count alike; the desktop player puts split and feed on the mouse buttons in the Hotkeys window (right click is
split by default). Keyboard split or feed ends a run. The alternative (b), touch only, would exclude every
desktop player from all five slots of a monthly day.

## Evidence

`combat.eats`, `consumption.own`, `interference`, `lifecycle`, `merge.natural`, `observe.input` (revision 2),
`ownership`, `rank.fresh` (revision 2), `source.agario.live`, `world.cells`, all offered on `agario.ffa`
(Legend Mod adapter version 10).

## Rules

- **Device**: `observe.input` revision 2 names the device of each intent from the trusted input event that
  caused it, never the screen size, the user agent or a fingerprint. Only inputs routed to the earning life
  count; inputs of other local lives (multibox) are ignored.
- **Control run**: starts at a touch, mouse or pen input; ends at any keyboard input, 10 s without a pointer
  input, updates more than 2 s apart, a gap, a reset, ineligibility, a death, an own-unit eat or incomplete input
  observations. `unknown` (gamepad, macro, script) neither starts nor ends a run. A run counts after 3 s, so a
  keyboard split just before a run cannot pay into it.
- Slot 1 Touch Master: 20 enemy captures in counting runs.
- Slot 2 Mobile Reflexes: 10 captures by a cell born within 1 s after a pointer split (no virus eaten in that
  update), within 2 s of the split.
- Slot 3 Finger Control: from an update arriving at four cells (seen from the previous update), every later
  update until one cell loses exactly as many cells as it has natural merges, with no birth and no hostile loss
  (`loss`, `unknown-loss`, `own.removed`); three times.
- Slot 4 Pocket Predator: 10,000 enemy mass in one counting run.
- Slot 5 Mobile Legend: 20,000 mass or more and a fresh rank 1 to 3 with at least ten listed rows for 180 s;
  a fresh rank outside the top three, no fresh top-three rank for more than 5 s or less than 20,000 mass ends it.

## Balancing notes (B4.21-B4.22 in INVENTORY.md)

- The issue's Mobile Reflexes asked for confirmed split captures; this day credits captures by the newborn
  cells of a pointer split within two seconds, which needs no protocol confirmation of the split.
- Day 18 rewards 4-to-1 merges too; here they are a control exercise of slot 3 only.

## Limitations

A device is evidence of the input path, not of the person: a script that fires trusted events cannot be told
apart. No input history is stored; the day keeps only its five counters.

Tests: `node LMexpress/challenges/days/01-23/r2/tests.js`.

## Revision 2 (#223 settled-stall review, R23-1)

A **settled stall** is a gap of reason `stall` (the collector saw an update arrive more than 250 ms after the previous one at
the official 40 ms rate, or 6 times the measured cadence, at most 1 s) after which combat.accounting settled the segment
complete: no update was lost, only delayed. The update right after the settled boundary (no message between them) continues
the control run, its enemy mass, a running four-to-one sequence and the top-three streak (the stalled time is never credited to the streak). Any other break (an incomplete settlement, an incomplete update even right after the settled boundary, a fault, a
sequence gap, an unattributable update, a death) ends it as before. Revision 1 (`../r1/`) ended it at every stall and stays as
released (superseded); its awards count here, and its checkpoint is migrated as it is (SDK 1.11.1 `migrate`: thresholds and
keys unchanged). INVENTORY.md, decision R23-1.
