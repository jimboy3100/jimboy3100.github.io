# Category 01-24 r1: The Giant Killer (published 2026-12-12; superseded)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B4. A new package: no
candidate existed for this date. Published with the January calendar (#223, 2026-12-12), since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification on official captures (D15).

## Evidence

`combat.eats`, `interference`, `lifecycle`, `observe.cell-deltas`, `ownership`, `rank.fresh` (revision 2),
`source.agario.live`, `world.mass`, all offered on `agario.ffa` (Legend Mod adapter version 6).

## Rules

- A **giant** is one exact remote cell incarnation: an `observe.cell-deltas` `add` of a `player` cell not owned
  by the earning life whose committed mass, against the player's committed total mass at that update, can
  satisfy some trial. Its first mass and the player's mass are kept; names, skins and colours never count.
- The **watch** ends when the cell is removed or eaten by anyone else, when an update shows it below 60% of its
  previous mass (a split or a loss that the day cannot follow) or without a mass, 10 minutes after it was
  added, at updates more than 2 s apart, a gap, a reset, ineligibility or a death, and whenever the cell-delta
  observations of an update are incomplete. At most 64 cells are watched; a cell that is not admitted when it
  appears is never watched later.
- A **kill** is a `combat.eats` `enemy` record of a watched cell (an independent player's cell, proven by the
  protocol) whose eaten mass is at least 60% of its last observed mass. Kills are applied before the update's
  admissions, so a cell added and eaten in the same update is no kill.
- Slot 1 Fearless: 5 kills of giants first seen at 125% or more of the player's mass.
- Slot 2 Giant Hunter: 5 kills of giants first seen at twice the player's mass or more.
- Slot 3 David and Goliath: 3 kills of giants of 5,000 or more first seen while the player was under 2,000.
- Slot 4 Titan Slayer: 3 kills of giants of 10,000 or more in one life (counted across gaps of the same life).
- Slot 5 King Slayer: a kill of a giant of 15,000 or more first seen while the player was under 5,000, at most
  5 minutes after it was first seen, then within 60 s a fresh rank 1 to 3 of the earning life with at least
  ten listed rows, in the same continuous stream.

## Balancing notes (B4.15-B4.17 in INVENTORY.md)

- Slots 1-2 compare with the player's mass, so they fit any size; slot 3 and 5 require a small player and an
  absolute giant, slot 4 an absolute giant of 10,000 (usually eaten with a split or a virus).
- The 60% rule lets a giant shed mass (ejecting, decay, a small loss) and still be the same giant, but a split
  half is a new, smaller target: eating half of a split giant is not eating the giant.
- Day 3 slot 3 (Giant Slayer: tricksplit captures of 5,000+ at twice the starting mass) and the Day 4 candidate's
  Against the Giants reward the same size relation for one technique only, measured at the start of a capture;
  here any capture counts, but the exact cell is followed from the moment it came into view and the slot names
  differ (Day 24 slot 4 is Titan Slayer, not a second Giant Slayer).

## Limitations

A watched giant could be a friend who lets himself be eaten; the protocol proves only that the cell belongs to
another player.

Tests: `node LMexpress/challenges/days/01-24/r1/tests.js`.
