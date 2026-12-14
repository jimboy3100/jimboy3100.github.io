# January 8, revision 2: Party Domination (published; replaces r1)

Revision 2 of the #223 per-slot reachability review (INVENTORY.md R8-1); revision 1 stays as released, superseded.
Tests: `tests.js` (node LMexpress/challenges/days/01-08/r2/tests.js).

- **The observed spawn belongs to the life token.** Revision 1 cleared it at every break (a stall, a teammate claim
  older than 3 s, a missing family), so a life could no longer count for The Lifeline once anything interrupted it
  before its 50th eject request. Party mode offers no `combat.accounting`, so a stall cannot be told from a lost
  update; a confirmed spawn is proven once per life and no lost update can fake it, so it is kept for the life. The
  eject count, the holds and the crown window still restart at every break; a joined life still earns nothing for
  slot 2; one life still counts once.
- Thresholds, objectives and checkpoint unchanged; a revision 1 checkpoint is migrated as it is.

## Revision 1 text (superseded where the list above differs)

January 8, revision 1: Party Domination (published 2026-12-12; superseded)

Grouped day (API 3) of the Daily Trophy SDK. **Published** with the January calendar (#223, 2026-12-12), since superseded by a later revision that
`../../../manifest.json` lists; kept unchanged as the released record. Certification on official Party captures (`../../../INVENTORY.md` D15) is pending. Five trials, 15 trophies;
the canonical text is `description.json`, the rules are `day.ts` (built to `day.js` by
`developers/tools/build-typescript.js`).

## Origin and decision

Owner decision D4: the candidate r2 design, personal contributions in Party context
(`../../../sdk/candidates/01-08-r2/` @ 83dff5e2b7), packaged as the first released revision (r1 here; the
candidates `01-08-r1` strict cooperation, never runnable, and `01-08-r2` stay as the candidate record).

## Party context, never proof

The day needs `source.agario.party-local` (the Legend Mod Party-local descriptor and mode only): official Party
mode, a party token and at least one fresh relay claim of a teammate (membership `claimed`). A relay claim is
what Legend Mod clients report about themselves, not server-proven membership: it gates the context and is
never treated as proof of who is in the party. No trial claims a recipient, a teammate's rank or an enemy:

- eject requests are intent, not delivered mass or a recipient;
- a captured player cell may belong to a teammate (the protocol does not tell, so a party could feed each other
  for slot 3; documented, not prevented);
- leaderboard ranks are the player's own.

One local life (no Multibox); an eaten or lost own-unit cell, an input of another life, a missing family or a
gap ends the attempt.

## Changes from the candidate r2 (INVENTORY.md decision log B2-5)

- slots 4 and 5 need a fresh leaderboard of at least 5 players: first or top three in a near-empty Party room
  proves nothing;
- slot 5 holds the top three with 5,000 personal mass for three consecutive minutes (the candidate's 3,000 for
  one minute was easier than slot 1's five minutes);
- the slot 3 objective id is `capture-mass`: the SDK refuses upper-case ids, so the candidate's `captureMass`
  row faulted the day at its first save through the ledger.

The other thresholds are the candidate's, provisional until certification. Checkpoint schema 1.

## Tests

`node LMexpress/challenges/days/01-08/r1/tests.js` (seconds; shared harness
`developers/tests/lib/trophy-day-kit.js`): every slot below, at and above its threshold; no claim, no
`claimed` membership, no token, an FFA source, Multibox, another life's input, own-unit mass or a missing
family give no credit; duplicate, older and unknown evidence, sequence gaps, boundaries, deaths, a new stream,
reloads, foreign checkpoints; negotiation (Party-local only); the SDK runtime and ledger in the Party-local
mode over two page loads and a replay. `developers/tests/live-trophies.js` P8 still drives the candidate
through the real collector.

## Certification still needed (D15)

Official Party captures with permission: the relay claim freshness, the board population of Party rooms, the
thresholds and the evaluator cost on the packet path. Banner: `banner/` (original artwork, 1200 x 400 WebP).
