# January 5, revision 1: Solo Against the World (published 2026-12-12; superseded)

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
