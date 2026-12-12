# Category 01-30 r3: The Ultimate Predator (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies. Revision 2 of #223's per-slot
reachability review (INVENTORY.md, decision R30); `../../../manifest.json` lists r3 (revision 3, below; r2 in `../r2/` superseded). Revision 1 (`../r1/`)
stays unchanged as the published record; its awards count for r2 (award keys are per scope, year, date and slot),
and an r1 checkpoint is never restored into r2 (the SDK runtime starts another revision's record fresh; no
date of this category was reached before r2).

## Evidence

combat.accounting, combat.eats, interference, lifecycle, ownership, rank.fresh (revision 2), source.agario.live, world.mass. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- A **catch** is one enemy player cell (combat kind `enemy`) weighed by its committed mass before the eat:
  cells, not eliminated players; a cell of one of the player's own units is never an enemy.
- Life totals belong to the earning life's token: a gap loses observations but never adds any, so they
  continue over a gap of the same life and restart with a new life.
- Slot 1: 25 enemy cells of 500+ (cumulative). Slot 2: 10 enemy cells of 1,000+ (cumulative; r1: in one life).
  Slot 3: three enemy cells of 5,000+ (cumulative).
- A **settled stall** is a gap of reason `stall` (the collector saw an update arrive more than 250 ms after the previous one at the official 40 ms rate, or 6 times the measured cadence, at most 1 s) after which combat.accounting settled the segment complete: no update was lost, only delayed, so the next update continues the previous one. Revision 1 ended the attempt at it.
- Slot 4: in one chain of a life (its stretches settled complete, joined at settled stalls; any other break
  restarts the chain), 50,000 enemy mass with enemy mass at least five
  times the hostile and unknown losses (zero losses included). It is a candidate at the update where it is
  reached and becomes progress only at a complete `combat-settled` boundary; any other break drops it.
- Slot 5: in one life, 100,000 enemy mass including 10 cells of 3,000+, then a fresh first place.

## Balancing notes (B5.5)

Issue #223 proposed 15 cells of 1,000+ (cumulative) and five of 5,000+: Day 1 slot 2 already counts 25 cells
of 1,000+ and five of 3,000+ over the day, so slot 2 asks for one life and slot 3 for three monsters (a
5,000-mass victim needs an eater of about 6,500). The issue's Day 19 proposal (batch B4) asks 10:1 on 20,000 enemy mass;
slot 4 is a larger, longer segment at 5:1. 100,000 enemy mass in one life is exceptional and the reason slot 5 is the
day's top. Provisional until calibrated on official captures (D15).

Tests: `node LMexpress/challenges/days/01-30/r3/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).

## Revision 2 (#223 per-slot reachability, R30)

- Slot 2 asked for 10 cells of 1,000+ in one life (a life of roughly 5,000-10,000 mass): harder than slot 3's
  three cells of 5,000+ eaten at any time by one cell of about 6,250+. It counts over the day now.
- Slot 4 needed 50,000 enemy mass inside one stream. Simulation through the real adapter and SDK (INVENTORY.md
  R-SIM): a 45-minute life with 67,500 enemy mass at 10% losses completed it in 2 of 4 seeds under r1 with a
  spike every 20 minutes and 0 of 4 at one every 5 minutes; 4 of 4 under r2 at every rate up to one a minute.

## Revision 3 (#223 settled-stall review, R30-2)

Only the update right after the settled boundary (no message between them: its seq is the previous accepted
update's seq + 2) continues across a settled stall. Revision 2 kept the settled state across a further break
with no update accepted, so an incomplete update (or a sequence gap) right after the boundary was bridged by the
next update when that came within 2 s; it now ends the attempt, as any other break (the rule of Days 14-24,
INVENTORY.md R-STALL). Revision 2 (`../r2/`) stays as released (superseded); its awards count here and its
checkpoint is migrated as it is (SDK 1.11.1 `migrate`: thresholds and keys unchanged). No date of this category
was live before r3. INVENTORY.md, decision R30-2.
