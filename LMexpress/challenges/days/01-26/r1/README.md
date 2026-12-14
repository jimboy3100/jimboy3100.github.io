# Category 01-26 r1: The Comeback King (released; superseded by r2)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B5. Published with the January calendar (#223, owner approval 2026-12-12); superseded by r2 (#238), which
`../../../manifest.json` lists. Kept unchanged as the released record: its awards count there and its checkpoint is
migrated. Certification of the Legend Mod adapter's offers on official captures is pending (`../../../MATRIX.md`).

## Evidence

combat.eats, lifecycle, ownership, rank.fresh (revision 2), source.agario.live, world.interval, world.mass. All are offered on `agario.ffa` by the Legend Mod adapter.

## Rules

- Ranks are fresh leaderboard ranks of at least ten listed rows; **outside** is the rank.fresh revision 2 marker
  (alive, fresh, ten or more listed rows, none of them the player's). An unknown rank is never outside.
- A **fall** starts at the first confirmed hostile loss (combat kind `loss`: an independent player cell ate an
  own cell) in an update whose adjacent previous update had a fresh rank of 10 or better; that rank and mass
  are its start. It is **confirmed** when, within 10 s of the first loss, hostile losses reach 25% of the start
  mass and the mass is at most 75% of it, and a later update within 30 s of the first loss is outside.
  `unknown-loss` (eater out of view), ejecting and disconnects never count. A fall in progress ends at any
  break. A confirmed fall stays with its life (a gap only loses observations), ends with the life, and is
  replaced when the next fall starts (falls never overlap).
- Returns are fresh ranks after the confirmation in the same life; each slot credits a fall once:
  slot 1 back to the Top 10 (from a Top 10 fall, no time limit; 3); slot 2 Top 5 within 180 s of the
  confirmation (3); slot 3 from a Top 3 fall, back to the Top 3 within 300 s (2); slot 4 from first place with
  at least 50% lost and the mass at 50% or less, first place again (1).
- Slot 5: in one life, two falls from the Top 3 that each come back to first place, then three consecutive
  minutes in first place after the second return (adjacent updates of one rank epoch; anything but first
  place or a break restarts the hold).

## Balancing notes (B5.2)

The fall rule is the Day 18 r1 comeback candidate's ("Back in Business": 25% within 10 s, outside within 30 s),
so the comeback candidates of 17 r2 and 18 r1 (decision D12) are absorbed here instead of being published as
duplicates. Mass recoveries without a rank (Day 1 slot 4, Day 17 r2) stay theirs: every Day 26 trial is a
leaderboard comeback. A friend eating the player's cells is a hostile loss for the protocol; such collusion
is not provable either way (as on every combat day). Provisional until calibrated on official captures (D15).

Tests: `node LMexpress/challenges/days/01-26/r1/tests.js` (positive and negative fixtures for every slot, thresholds
below, at and above, continuity breaks, duplicate messages, faults, checkpoint restore).
