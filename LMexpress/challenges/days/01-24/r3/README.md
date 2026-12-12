# Category 01-24 r3: The Giant Killer (published; replaces r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B4. Revision 2 of the
published category (INVENTORY.md R24-1, the per-slot reachability review): the absolute giants of slots 3-5 are
sizes an official server has in a cell that can be watched until it is eaten; revision 1 (`../r1/`) is superseded.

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
- Slot 3 David and Goliath: 3 kills of giants of 3,000 or more first seen while the player was under 2,000.
- Slot 4 Titan Slayer: 3 kills of giants of 5,000 or more in one life (counted across gaps of the same life).
- Slot 5 King Slayer: a kill of a giant of 10,000 or more first seen while the player was under 5,000 (within the
  watch of at most 10 minutes), then within 60 s a fresh rank 1 to 3 of the earning life with at least ten listed
  rows, in the same continuous stream.

## Balancing notes (B4.15-B4.17 in INVENTORY.md)

- Slots 1-2 compare with the player's mass, so they fit any size; slot 3 and 5 require a small player and an
  absolute giant, slot 4 an absolute giant of 5,000.
- A giant is eaten whole only by a cell about 1.3 times its mass, and a split or a virus pop of the giant ends its
  watch, so every kill means outgrowing a cell that stayed in view. Revision 1's giants (5,000 from under 2,000:
  growth of at least 3.3 times; three single cells of 10,000, eaten by a cell of 13,000 or more; 15,000 from under
  5,000 within 5 minutes: a cell of about 20,000 grown from under 5,000) made those slots depend on rare luck while
  following one intact cell; revision 2 asks for about 2 times (slot 3), a cell of 6,500 or more (slot 4) and
  about 2.6 times within the 10-minute watch (slot 5).
- The 60% rule lets a giant shed mass (ejecting, decay, a small loss) and still be the same giant, but a split
  half is a new, smaller target: eating half of a split giant is not eating the giant.
- Day 3 slot 3 (Giant Slayer: tricksplit captures of 5,000+ at twice the starting mass) and the Day 4 candidate's
  Against the Giants reward the same size relation for one technique only, measured at the start of a capture;
  here any capture counts, but the exact cell is followed from the moment it came into view and the slot names
  differ (Day 24 slot 4 is Titan Slayer, not a second Giant Slayer).

## Limitations

A watched giant could be a friend who lets himself be eaten; the protocol proves only that the cell belongs to
another player.

Tests: `node LMexpress/challenges/days/01-24/r3/tests.js`.

## Revision 3 (#223 settled-stall review, R24-2)

A **settled stall** is a gap of reason `stall` (the collector saw an update arrive more than 250 ms after the previous one at
the official 40 ms rate, or 6 times the measured cadence, at most 1 s) after which combat.accounting settled the segment
complete: no update was lost, only delayed. The update right after the settled boundary (no message between them) continues
every watch and King Slayer's minute (their time limits keep running through the stall). Any other break (an incomplete settlement, an incomplete update even right after the settled boundary, a fault, a
sequence gap, an unattributable update, a death) ends it as before. Revision 2 (`../r2/`) ended it at every stall and stays as
released (superseded); its awards count here, and its checkpoint is migrated as it is (SDK 1.11.1 `migrate`: thresholds and
keys unchanged). INVENTORY.md, decision R24-2.
