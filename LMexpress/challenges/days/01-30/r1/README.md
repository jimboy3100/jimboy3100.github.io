# Category 01-30 r1: The Ultimate Predator (published 2026-12-12; superseded)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B5. Published with the January calendar (#223, 2026-12-12), since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification of the Legend Mod adapter's offers on official captures (D15).

## Evidence

combat.accounting, combat.eats, interference, lifecycle, ownership, rank.fresh (revision 2), source.agario.live, world.mass. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- A **catch** is one enemy player cell (combat kind `enemy`) weighed by its committed mass before the eat:
  cells, not eliminated players; a cell of one of the player's own units is never an enemy.
- Life totals belong to the earning life's token: a gap loses observations but never adds any, so they
  continue over a gap of the same life and restart with a new life.
- Slot 1: 25 enemy cells of 500+ (cumulative). Slot 2: 10 enemy cells of 1,000+ in one life (best life kept).
  Slot 3: three enemy cells of 5,000+ (cumulative).
- Slot 4: in one accounting segment (one stream of a life), 50,000 enemy mass with enemy mass at least five
  times the hostile and unknown losses (zero losses included). It is a candidate at the update where it is
  reached and becomes progress only at a complete `combat-settled` boundary; any other break drops it.
- Slot 5: in one life, 100,000 enemy mass including 10 cells of 3,000+, then a fresh first place.

## Balancing notes (B5.5)

Issue #223 proposed 15 cells of 1,000+ (cumulative) and five of 5,000+: Day 1 slot 2 already counts 25 cells
of 1,000+ and five of 3,000+ over the day, so slot 2 asks for one life and slot 3 for three monsters (a
5,000-mass victim needs an eater of about 6,500). The issue's Day 19 proposal (batch B4) asks 10:1 on 20,000 enemy mass;
slot 4 is a larger, longer segment at 5:1. 100,000 enemy mass in one life is exceptional and the reason slot 5 is the
day's top. Provisional until calibrated on official captures (D15).

Tests: `node LMexpress/challenges/days/01-30/r1/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).
