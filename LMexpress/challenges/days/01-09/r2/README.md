# January 9, revision 2: Conquer & Survive (published; replaces r1)

Revision 2 of the #223 per-slot reachability review (INVENTORY.md R9-1); revision 1 stays as released, superseded.
Tests: `tests.js` (node LMexpress/challenges/days/01-09/r2/tests.js).

- **Win streak (slot 5).** Revision 1 counted two wins as consecutive only in one stream, but the Legend Mod collector
  gives every Battle Royale round its own life and stream (and the end of a life between rounds is a gap), so the
  streak could never be earned. Two eligible wins are now consecutive when the day observed no other round start,
  result or abort, no unfinished round and no Teams play between them, and the second round started at most five
  minutes after the first one's result.
- **A running round** survives a boundary of the day machine that leaves its stream and life unchanged; its result
  still needs the round token, starting population, stream and life of its observed start. The collector drops the
  round itself at a real break (ineligibility, reconnect, an invalid phase, 30 minutes).
- **Teams per life.** The observed spawn (slot 1) and the low point under 20% share (slot 3, with its team) belong to
  the life token. In Teams a stall is a gap of the competition family and no `combat.accounting` is offered in Teams
  or Battle Royale; neither is a hold, and no lost update can fake an observed spawn, low point or recovery. The
  dominance hold still restarts at every break.
- Thresholds, objectives and checkpoint (schema 2) unchanged; a revision 1 checkpoint is migrated as it is.

## Revision 1 text (superseded where the list above differs)

January 9, revision 1: Conquer & Survive (published 2026-12-12; superseded)

Grouped day (API 3) of the Daily Trophy SDK. **Published** with the January calendar (#223, 2026-12-12), since superseded by a later revision that
`../../../manifest.json` lists; kept unchanged as the released record. Certification on official Teams and Battle Royale captures (`../../../INVENTORY.md` D15) is pending. Five
trials, 15 trophies; the canonical text is `description.json`, the rules are `day.ts` (built to `day.js` by
`developers/tools/build-typescript.js`).

## Origin

From the candidate `../../../sdk/candidates/01-09-r1/` (dfc900654a), which stays at its address as the
candidate record with its collector and integration tests.

## Eligible modes and evidence

Only official Agar.io Teams and Battle Royale: the day requires `observe.mode-competition`, which the Legend Mod
adapter offers in `agario.teams` and `agario.battleroyale` only. Every frame must be eligible, continuous,
owned by one local life and carry complete competition evidence; anything else resets the attempt and the
win streak.

- Teams: the server's team identity and fresh share, verified hostile captures, personal mass.
- Battle Royale, no fake victories: a result counts only for a round whose start was observed in the same
  stream with the same starting population, at most once per round, and only with at least 20 starting
  players (a lower bound from the server's count, not proof of distinct humans). Two wins are consecutive only
  when no other result, abort, unfinished round, Teams play, gap, reset or eligibility change lies between them.

## Changes from the candidate (INVENTORY.md decision log B2-6)

- frames must be eligible, continuous and validly owned (the candidate checked the competition family only);
- a finished round is never credited again (the last 64 round tokens are kept, not only the last one);
- the result of an ineligible round (fewer than 20 players) and a stream change break the win streak;
- slot 5 no longer repeats slot 4's wins: 10,000 mass in Teams, five minutes of 60% share with 3,000 mass,
  and two consecutive eligible wins; the wins counter stops at three. Checkpoint schema 2.

## Tests

`node LMexpress/challenges/days/01-09/r1/tests.js` (seconds; shared harness
`developers/tests/lib/trophy-day-kit.js`): every slot below, at and above its threshold; small rounds,
results without a start, repeated rounds, aborts, a changed population, a reconnect, ineligible frames and
Multibox give no win; the streak breaks on a loss, a small round, a reconnect, an abort, an unfinished round
and Teams play; duplicate, older and unknown evidence, sequence gaps, boundaries, deaths, reloads, foreign
checkpoints; negotiation (Teams and Battle Royale only); the SDK runtime and ledger over two page loads and a
replay. The candidate's `tests.js` and `integration-tests.js` still cover its collector.

## Certification still needed (D15)

Official Teams and Battle Royale captures with permission (both modes must still exist on the official
servers): server team colours, opcode order, the population bound, the thresholds and the evaluator cost on
the packet path. Banner: `banner/` (original artwork, 1200 x 400 WebP).
