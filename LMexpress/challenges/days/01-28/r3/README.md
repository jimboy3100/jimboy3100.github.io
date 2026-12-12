# Category 01-28 r3: The Perfect Game (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 2 of #223's per-slot
reachability review (INVENTORY.md, decision R28); `../../../manifest.json` lists r3 (revision 3, below; r2 in `../r2/` superseded). Revision 1 (`../r1/`)
stays unchanged as the published record; its awards count for r2 (award keys are per scope, year, date and slot),
and an r1 checkpoint is never restored into r2 (the SDK runtime starts another revision's record fresh; no
date of this category was reached before r2).

## Evidence

combat.accounting, combat.eats, interference, lifecycle, merge.natural, ownership, rank.fresh (revision 2), source.agario.live, split.confirmed, world.cells, world.interval. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- A **settled stall** is a gap of reason `stall` (the collector saw an update arrive more than 250 ms after the previous one at the official 40 ms rate, or 6 times the measured cadence, at most 1 s) after which combat.accounting settled the segment complete: no update was lost, only delayed, so the next update continues the previous one. Revision 1 ended the attempt at it.
- **Clean** means no combat record of kind `loss` or `unknown-loss` (and no split-interaction loss). A clean
  run is a stretch of adjacent committed updates of one life without one; a loss ends it, the next update
  starts a new one. A **clean life** is observed from its confirmed spawn at 300 mass or less without a break
  (settled stalls are none) and without a loss. A settled stall continues the clean run and the clean life.
- Every clean claim is a candidate of the current accounting segment. It becomes progress only at a complete
  `combat-settled` boundary of the same stream and life (combat.accounting: every loss of the segment was
  delivered; Legend Mod settles complete at a death or a stall after complete updates only). Any other break
  (gap, reset, ineligibility, incomplete update, mode change) drops the segment's candidates.
- A **confirmed split capture**: an enemy cell of 100+ mass eaten, in a later update within 2 s of a
  server-confirmed split of the earning life, by one of that split's new cells; one capture per split. A
  capture in the split's own update does not count.
- A **natural recombination to one**: an update with exactly one cell after an adjacent update with several,
  no birth, no loss, every vanished cell merged (merge.natural) into one of the previous cells.
- Slot 1: a clean life reaching 3,000. Slot 2: 25 enemy cells of 100+ in one clean run. Slot 3: five split
  captures and five recombinations to one in one clean run. Slot 4: 20,000 enemy mass and a fresh Top 3 rank
  in one clean run. Slot 5: a clean life with a 25,000 peak, 30,000 enemy mass, 10 split captures and five
  minutes in total in first place. All five need one success.

## Balancing notes (B5.3)

Issue #223 proposed "hold #1 five minutes" for slot 5; with no loss allowed for the whole life it is five
minutes in total (Day 31 slot 4 keeps a consecutive hold). Day 1 slot 2 (five-capture clean sequences in
90 s) and Day 5 slot 2 (ten captures in 90 s) are short windows; slot 2 here is a 25-capture streak with no
window, so it rewards a long careful hunt instead. Awards arrive when the segment settles (a death or a
stall), never at the moment of the claim: a player who closes the game before that keeps no credit, which
the introduction says. Provisional until calibrated on official captures (D15).

Tests: `node LMexpress/challenges/days/01-28/r3/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).

## Revision 2 (#223 per-slot reachability, R28)

Settled stalls no longer end a clean run or a clean life (slot 5 needs one clean life from a spawn to 25,000 mass,
usually well over half an hour). Simulation through the real adapter and SDK (INVENTORY.md R-SIM): a 10-minute
clean start to 3,000 completed slot 1 in 1 of 4 seeds under r1 with a spike every 5 minutes and 0 of 4 at one a
minute, 4 of 4 under r2 at every rate. Thresholds unchanged.

## Revision 3 (#223 settled-stall review, R28-2)

Only the update right after the settled boundary (no message between them: its seq is the previous accepted
update's seq + 2) continues across a settled stall. Revision 2 kept the settled state across a further break
with no update accepted, so an incomplete update (or a sequence gap) right after the boundary was bridged by the
next update when that came within 2 s; it now ends the attempt, as any other break (the rule of Days 14-24,
INVENTORY.md R-STALL). Revision 2 (`../r2/`) stays as released (superseded); its awards count here and its
checkpoint is migrated as it is (SDK 1.11.1 `migrate`: thresholds and keys unchanged). No date of this category
was live before r3. INVENTORY.md, decision R28-2.
