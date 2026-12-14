# Category 01-21 r1: Against the Clock (published 2026-12-12; superseded)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, #223 batch B4. Owner decision D5: the
Five-Minute Gauntlet candidate (`../../../sdk/candidates/01-10-r1`, unchanged in its folder) folds into this day;
Day 10 is Expanding Land. Published with the January calendar (#223, 2026-12-12), since superseded by a later revision that `../../../manifest.json` lists; kept unchanged as the released record. Still pending: certification on official captures (D15).

## Evidence

`combat.eats`, `consumption.own`, `interference`, `lifecycle`, `ownership`, `rank.fresh` (revision 2),
`source.agario.live`, `world.mass`, all offered on `agario.ffa` (Legend Mod adapter version 6).

## Rules

- **Time** is the monotonic commit clock (`at`) between committed updates of one continuous stream. Two
  updates more than 2 s apart, a sequence gap, a reset, ineligibility, a death or an `ownUnit` eat ends every
  running attempt; a deadline never spans an interruption and is never extrapolated. Limits are inclusive.
- A **capture** is a `combat.eats` `enemy` record. **Growth** is the committed mass minus every ejected mass
  eaten during the attempt (feeding is not a race).
- Slot 1 Fast Start: from the first update of a confirmed spawn at 300 mass or less, growth reaches 1,000
  within 120 s, once per life, three lives.
- Slot 2 Rapid Fire: four captures of at least 100 mass within 20 s (first to fourth); a credited burst clears
  the window (bursts never overlap), five bursts.
- Slot 3 Thirty-Second Hunter: captures worth 3,000 within 30 s; a credited hunt clears the window, three hunts.
- Slot 4 The Five-Minute Gauntlet: from a confirmed spawn at 300 or less, growth reaches 10,000 within 300 s with
  at least 5,000 enemy mass captured after the spawn update.
- Slot 5 Lightning Legend: any update at 5,000 mass or more is a possible start (one sampled every 0.5 s, at most
  256 kept for 90 s); credited at an update within 90 s of a start whose growth is at least twice the start,
  whose captures since the start are at least 75% of it, and whose fresh rank (the earning life's, at least ten
  listed rows) is 1 to 3.

## Balancing notes (B4.9-B4.11 in INVENTORY.md)

- The Gauntlet candidate asked three five-minute 10,000 runs as slot 1. Here it is slot 4, once.
- One-Minute Wonder (5,000 in 60 s without loss) nearly duplicated Thirty-Second Hunter and gave way to the
  Gauntlet. Rapid Fire is four captures in 20 s (five in 15 s was proposed) and Fast Start two minutes (one
  was proposed): a new cell starts at about ten mass and pellets give about one mass each, so a 1,000 start
  needs captures; both are provisional until official captures measure them.
- Day 1 slot 2's clean sequences take 90 s without loss; this day is about pace, not cleanliness.

## Limitations

No evidence can prove that the cells captured belong to players acting independently of the captor; the
growth trials subtract ejected mass and own-unit feeding ends them, but a friend letting himself be eaten is
not detectable.

Tests: `node LMexpress/challenges/days/01-21/r1/tests.js`.
