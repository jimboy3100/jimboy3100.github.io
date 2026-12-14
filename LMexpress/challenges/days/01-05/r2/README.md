# January 5 r2: Solo Against the World (published; replaces r1)

Revision 2 of the #223 per-slot reachability review (INVENTORY.md R5-1); revision 1 stays as released, superseded.
Tests: `tests.js` (node LMexpress/challenges/days/01-05/r2/tests.js).

- **Settled stalls.** The day requires `combat.accounting`, offered by the Legend Mod adapter in official FFA, the
  day's only mode. A break right after a complete settlement (a stall: one world update arrived more than 250 ms late,
  none was lost) keeps the life and every running attempt, if the next update is the one right after the boundary;
  the interval across it is never credited, and the unknown rank until the next fresh board ends no first-place hold
  (a fresh rank other than first does). Any other break ends them as in revision 1.
- **Ejected mass.** Eaten ejected mass no longer ends the solo life; it is taken off the mass the Lone Wolf, Revenge
  and Last King goals read, so feeding earns nothing. Own-unit mass still ends the life.
- **Tiers.** Slot 1: three lives from 300 to 3,000 with 1,000 enemy mass (r1 5,000 and 3,000); slot 2: three
  sequences of 8 cells and 3,000 enemy mass within 90 s (r1 five of 10 cells and 5,000); slot 3: two counterattacks
  (r1 three); slot 4: three sequences of 5,000 enemy mass at 8+ cells (r1 10,000); slot 5 unchanged.
- Keys, schema 2 and the restore caps are unchanged; a revision 1 checkpoint is migrated as it is.

## Revision 1 text (superseded where the list above differs)

## January 5, revision 1: Solo Against the World (published 2026-12-12; superseded)

Grouped day (API 3) of the Daily Trophy SDK. **Published** with the January calendar (#223, 2026-12-12), since superseded by a later revision that
`../../../manifest.json` lists; kept unchanged as the released record. Certification on official FFA captures (`../../../INVENTORY.md` D15) is pending. Five trials, 15 trophies;
the canonical text is `description.json`, the rules are `day.ts` (built to `day.js` by
`developers/tools/build-typescript.js`).

## Origin

From the candidate `../../../sdk/candidates/01-05-r1/` (e5c4c44b64), which stays at its address as the
candidate record. The recognition rules are unchanged; the banner artwork is the candidate's own.

## What "solo" means (INVENTORY.md decision log B2-3)

Solo is what one client can see, and nothing more:

- one locally controlled unit: `observe.units` lists only the earning life (no Multibox);
- no party token, no relay-listed party member (`observe.party`);
- no consumed ejected mass and no eaten own-unit mass.

It is **not** a claim that nobody helped. Whether independent players cooperate can be neither proven nor
excluded from client evidence, so an absence of allies is never asserted (the description says so). An
unknown loss or an incomplete family interrupts the attempt instead of counting as solo; whole-life trials
need an observed spawn and no gap of more than 2 seconds in that life.

## Thresholds (changed: B2-3)

| Slot | Candidate | Package |
| --- | --- | --- |
| 3 The Revenge | 5 counterattacks | 3 |
| 5 The Last King | 3 lives | 1 life |

Slot 3's counterattack (a 40% loss to one identifiable cell, that cell captured and the mass recovered within
120 s) and slot 5's climb from outside the top ten to five minutes of first place with 30,000 enemy mass in
one life are rare; five and three of them in one UTC day were not achievable. Slots 1, 2 and 4 keep the
candidate's counts (3, 5, 3). Provisional until certification. Checkpoint schema 2.

## Tests

`node LMexpress/challenges/days/01-05/r1/tests.js` (seconds; shared harness
`developers/tests/lib/trophy-day-kit.js`): every slot below, at and above its threshold, what solo accepts
(unknown membership) and refuses (Multibox, party token, relay claim, fed mass, own-unit mass, unknown loss,
incomplete family, gap); duplicate, older and unknown evidence, sequence gaps, boundaries, deaths, a new
stream, reloads, foreign checkpoints; negotiation (FFA only); the SDK runtime and ledger over two page loads
and a replay. `developers/tests/trophy-sdk.js` still covers the candidate.

## Certification still needed (D15)

Official FFA captures with permission: recognition of the five patterns, achievable thresholds and the
evaluator cost on the packet path. Banner: `banner/` (original artwork, 1200 x 400 WebP).
