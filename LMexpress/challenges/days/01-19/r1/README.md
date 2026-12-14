# Category 01-19 r1: Mass Economy (published 2026-12-12; superseded)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B4. Published with the January calendar (#223, 2026-12-12), since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification of the Legend Mod adapter's offers on official captures (D15).

## Evidence

`combat.eats`, `consumption.own`, `interference`, `lifecycle`, `observe.input`, `ownership`,
`source.agario.live`, `world.mass`, all offered on `agario.ffa` (Legend Mod adapter version 6).

## Rules

- **Accumulations** ("at least X in one life") count what committed, complete, eligible updates show and
  continue across gaps of the same life token: a gap can only undercount them. **Conditions** ("without X",
  "at most X lost", "observed from a spawn") need every update of their run, so a gap, a reset, ineligibility,
  a death or an update whose required evidence is incomplete ends the run.
- Slot 1: each `consumption.own` eat of `food` is one pellet, summed over the day. Slot 2: the food mass of one
  life (the best life counts). Ejected mass is never food.
- Slot 3: a run starts at the first update of a confirmed spawn at 300 mass or less and is credited when the
  committed mass reaches 3,000 plus every ejected mass eaten in the run. Eating a player cell (`combat`
  `enemy` or `consumption` `cell`) or an own unit, any eject request of a local life (`observe.input`, an
  intent: never sent is the safe reading) or an update whose inputs are incomplete ends it. Food and viruses
  count.
- Slots 4 and 5 use one gap-free run of complete updates. Hostile loss is every `loss` and `unknown-loss` of
  an own cell plus every `own.removed` (an unexplained disappearance): an unknown loss never improves
  efficiency. Slot 4: at least 20,000 enemy mass and at most 2,000 lost in the run. Slot 5: the run began at a
  confirmed spawn, reaches 25,000 mass, 20,000 enemy mass and enemy mass at least ten times the loss
  (`enemy >= 10 * loss`, so zero loss needs no division), with no `ownUnit` feeding; it is credited at the
  update where all hold (a later death does not take it back: the death's own loss would end every life's
  efficiency).
- Thresholds are inclusive; durable progress is the five counters only.

## Balancing notes (B4.5-B4.7 in INVENTORY.md)

- Organic Growth was proposed at 5,000 without player cells. Agar.io decays mass in proportion to it, so
  food alone barely outpaces decay at a few thousand; viruses help but split the cell. 3,000 (with food and
  viruses) is kept as a competence trial, provisional until official captures measure it.
- Resourcefulness counts food only: counting ejected mass would reward ejecting and re-eating one's own mass
  (voluntary loss) and feeding by friends, which no evidence can tell apart.
- Efficient Predator and Master of Economy do not wait for `combat.accounting`'s settlement: that closes only
  at a death (whose loss always breaks the ratio) or a stall. A run of complete, continuous updates already
  delivers every loss of its updates (`interference`, `ownership`).
- Day 1 slot 2 asks 3:1 over the whole day; this day asks 10:1 in one run (slot 4) and from a spawn (slot 5).

Tests: `node LMexpress/challenges/days/01-19/r1/tests.js`.
