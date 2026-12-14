# Category 01-18 r1: The Art of Recombination (released; superseded by r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B4. Owner decision D12:
Day 18 is a new Recombination package; the comeback candidate `../../../sdk/candidates/01-18-r1` is input for
Day 26 (batch B5). Published with the January calendar (#223, owner approval 2026-12-12); superseded by r2 (#238), which
`../../../manifest.json` lists. Kept unchanged as the released record: its awards count there and its checkpoint is
migrated. Certification of the Legend Mod adapter's offers on official captures is pending (`../../../MATRIX.md`).

## Evidence

`combat.eats`, `consumption.own`, `interference`, `lifecycle`, `merge.natural`, `ownership`,
`source.agario.live`, `world.cells`. All are offered on `agario.ffa` by the Legend Mod adapter (version 6).

## Rules

- A **cycle** starts at the committed update where the own cell count is seen arriving at exactly 2, 4 or 8
  (from the adjacent previous update of the same stream, at most 2 s earlier). Its exact incarnations
  (`world.cells` tokens) and committed mass are the baseline. A set first seen after a gap, a reset or an
  impure update starts nothing until the count changes again.
- It lives while every later update is a **pure natural recombination** of that set: no own birth (split or
  virus pop), no new incarnation, no `loss` or `unknown-loss`, no `own.added` / `own.removed`, no feeding
  between own units (`ownUnit`), and every incarnation that disappears is the victim of a `merge` into a cell
  of the set. Anything else, a gap of more than 2 s, a boundary (gap, reset, life end, ineligibility) or a
  death ends every running cycle without credit.
- Slot 1 credits a 2-cycle at one cell with at least 90% of its baseline mass; slot 2 a 4-cycle at exactly two
  cells with 90% of baseline and each cell at least 35% of the total (a 4-to-1 jump in one update passes no
  two-cell state and is not credited); slot 3 an 8-cycle from 5,000 mass at one cell; slot 4 an 8-cycle at
  two cells or fewer after 3,000 enemy mass eaten while it ran; slot 5 three 4-to-1 cycles from 10,000 in one
  life plus 15,000 enemy mass in that life (counted across gaps of the same life token, reset at a new life).
- One merge may advance several slots (an 8-cycle passes 4 and 2 and starts those cycles); each slot credits a
  cycle once. Thresholds are inclusive. Durable progress is the five counters; a running cycle is never
  restored after a reload.

## Balancing notes

Day 1 slot 3 already owns 16-to-1 recombination, so this day uses 2, 4 and 8 cells only. The retention (90%)
and share (35%) bounds allow normal decay during Agar.io's merge cooldown (about 30 s plus a mass-dependent
part) while rejecting feeding and recombinations after heavy losses. 10,000 mass in four cells stays far
below the per-cell maximum. Provisional until calibrated on official captures.

## Limitations

A cycle is credited on committed facts only: a merge the protocol does not report, a set entered while the
stream was interrupted, or a 4-to-1 merge in one update receive no credit. Independence of enemy cells is the
protocol's (`combat.eats`), never a name.

Tests: `node LMexpress/challenges/days/01-18/r1/tests.js` (positive and negative fixtures for every slot,
continuity breaks, duplicate and older messages, faults, checkpoint restore).
