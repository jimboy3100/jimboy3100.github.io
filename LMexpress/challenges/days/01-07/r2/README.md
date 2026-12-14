# January 7 r2: Masters of Experimental (published; replaces r1)

Revision 2 of the #223 per-slot reachability review (INVENTORY.md R7-1); revision 1 stays as released, superseded.
Tests: `tests.js` (node LMexpress/challenges/days/01-07/r2/tests.js).

- **Per life.** Official Experimental offers no `combat.accounting`, so no stall can be shown to be settled. The two
  collection trials therefore count per life token: a stall, a gap or any other break of the stream ends no life's
  count; only eats the day sees are counted, so an unobserved stretch can only under-count. A new life, or an update
  the day sees outside the Experimental profile, with a second local life, an unknown loss, an unexplained own
  removal or an incomplete family, still ends the life's count.
- **Mothercell Country** asks for 10 heavy spiked cells (r1 25): about ten mothercells are on the map at a time and
  each pops the cell that eats it.
- Controlled Chaos and King of Experimental are unchanged: every break still ends those attempts, which restart.
- Keys, schema 1 and the restore caps are unchanged; a revision 1 checkpoint is migrated as it is.

## Revision 1 text (superseded where the list above differs)

## January 7, revision 1: Masters of Experimental (published 2026-12-12; superseded)

Grouped day (API 3) of the Daily Trophy SDK. **Published** with the January calendar (#223, 2026-12-12), since superseded by a later revision that
`../../../manifest.json` lists; kept unchanged as the released record. Certification on official Experimental captures (`../../../INVENTORY.md` D15) is pending. Five trials,
15 trophies; the canonical text is `description.json`, the rules are `day.ts` (built to `day.js` by
`developers/tools/build-typescript.js`).

## Origin

From the candidate `../../../sdk/candidates/01-07-r1/` (3c742d2ea1), which stays at its address as the
candidate record (`developers/tests/trophy-sdk.js` B1-6 reads it). The banner artwork is the candidate's own.

## Experimental only (INVENTORY.md L7, decision log B2-4)

The day requires `source.agario.experimental` (contract 1.9.0). The Legend Mod adapter offers it only in its
`agario.experimental` mode, so the day never negotiates in FFA, Teams, Battle Royale or Party; every frame must
also report the Experimental 16-cell profile in `observe.source`. Viruses and mothercells arrive alike as
spiked cells, so the trials use mass classes: heavy above 220, small 1 to 200, the 201-220 band in neither.

## Changes from the candidate (B2-4)

- `source.agario.experimental` is required (the candidate negotiated on FFA, where the day can never count);
- King of Experimental needs a full ten-player leaderboard (the candidate accepted three players), as Days 1
  and 5 do for first place.

The other thresholds are the candidate's (25 heavy, 30 small, one of 500, 120 s after reaching 16 cells, five
minutes of first place with five heavy eats), provisional until certification. Checkpoint schema 1 (the
counters are unchanged, nothing was published).

## Tests

`node LMexpress/challenges/days/01-07/r1/tests.js` (seconds; shared harness
`developers/tests/lib/trophy-day-kit.js`): every slot below, at and above its threshold; FFA source, another
game, a 32-cell profile, Multibox, incomplete source, ineligible frames, unknown losses and own removals give
no credit; duplicate, older and unknown evidence, sequence gaps, boundaries, deaths, a new stream, reloads,
foreign checkpoints; negotiation (Experimental only); the SDK runtime and ledger in `agario.experimental` over
two page loads and a replay. The candidate's own `tests.js` now fails its check that the real adapter refuses
Experimental (B1 added the mode since); this package's tests replace that expectation.

## Certification still needed (D15)

Official Experimental captures with permission: the 16-cell profile report, spiked-cell mass classes, the
thresholds and the evaluator cost on the packet path. Banner: `banner/` (original artwork, 1200 x 400 WebP).
