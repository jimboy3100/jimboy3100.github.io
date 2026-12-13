# January 6 r2: Clan Warfare (published; replaces r1)

Revision 2 of the #223 per-slot reachability review (INVENTORY.md R6-1); revision 1 stays as released, superseded.
Tests: `tests.js` (node LMexpress/challenges/days/01-06/r2/tests.js); revision 1 keeps its tests in
`developers/tests/trophy-sdk.js` (JAN6 R1-R26).

- **Settled stalls.** The day requires `combat.accounting` (and `combat.eats`), offered by the Legend Mod adapter in
  official FFA, the day's only mode. A break right after a complete settlement (a stall: one world update arrived
  more than 250 ms late, none was lost) keeps the cohorts and holds; the first new clan sample after it must still be
  the next one of the same scope and player and credits no time. Any other break (an incomplete settlement, a lost
  message, an ineligible or incomplete update, a new scope) ends them as in revision 1.
- **Per life.** The observed spawn and the once-per-life Brotherhood and Empire credits belong to the life token: a
  break inside the life no longer takes them away; a new or joined life starts over.
- **Member freshness.** A clan member counts while its last relay report (and rank) is at most 5 s old, the clan
  source's own staleness limit (revision 1: 2 s, so one late report ended a 20-minute session). The earning player's
  own report must still be at most 2 s old.
- **The Legendary Empire** needs 50,000 combined clan mass (revision 1: 100,000). Other thresholds unchanged.
- A revision 1 checkpoint is migrated as it is (same keys and schema).

## Revision 1 text (superseded where the list above differs)

January 6 r1: Clan Warfare (staged, not published)

Five grouped objectives (API 3, `day.ts`, `description.json`), 15 trophies, owner-approved design of
#221. The package is complete in its date folder but **not listed in `../../../manifest.json`**: the
thresholds (2,000 / 5,000 / 30,000 / 100,000 mass, 3 / 20 / 30 minutes) must first be calibrated in
real clan play on official Agar.io FFA. Until then the game reads the manifest at the first spawn of
the day, finds no January 6 and loads nothing of it; the banner page fails closed.

## Evidence: `observe.clan-ffa` (contract 1.4.0)

The day requires `lifecycle`, `observe.clan-ffa`, `ownership` and `source.agario.live`; it never
uses `observe.party` (a claimed count) or `party.ownership` (server-proven membership) as clan
identity. The family, its builder rules and its canonical validation are specified in
`../../../sdk/spec/evidence.md` ("clanFfa") and `../../../sdk/spec/observations.md` ("clan"); Legend
Mod's source is `../../../core/clan-ffa.ts` (`../../../sdk/adapters/legend-mod/README.md` "Clan").

- Opt-in (`clanTrophyReports`, off by default; its switch is in Settings > Gameplay > Team and clan), a logged-in
  Agar.io account, a clan tag and the official FFA server: otherwise the family is unavailable and
  nothing counts (fail closed).
- One report per account about once a second, from the earning player's main connection only (no
  Multibox unit), on the Agile relay only (opcode 47 command 16, room-scoped by the exact server token
  and clan tag; the relay assigns the sender id). Never on the Delta socket.
- Remote members are client claims, never official server identity and never cheat-proof. Ages use
  the receiver's clock only. Duplicate, replayed, stale (over 5 s in the source, over 2 s for the
  day), conflicting (one account twice, the player's own account elsewhere), disconnected and
  ineligible reports never count; rank objectives fail closed on conflicting or stale ranks.
- No raw account id, token, nick or chat reaches the SDK: the report carries a 16-hex SHA-256 digest
  salted with the date, server token and clan tag; the SDK sees only its own opaque tokens.
- The checkpoint holds validated cumulative counters only (no roster, account, server or attempt);
  a joined or reloaded life never earns a repeated Brotherhood or Empire episode; nothing crosses
  UTC midnight (the date is part of the room digest, the runtime ends the day at rollover).

## Identity contract: `relay-claimed` (owner decision 2026-12-12)

The owner accepted the narrower contract (#221, 2026-12-12): no account binding service and no new
service. Remote participants are identified only by what their own clients report through the Agile relay.

What is proven (to the earning player's client):

- the earning player's own life, mass, alive state and rank, from its own official game connection;
- that each remote report came over one distinct relay connection: the relay stamps the sender's relay id
  (a client cannot send under another connection's id), drops a sender's reports sooner than 400 ms after
  its previous one and relays them only inside the room of the exact server token and clan tag that
  connection registered;
- freshness and order on the receiver's own clock (age, serial, relay generation).

What is claimed (by each remote client, never verified):

- its account (the salted digest is computed by the sender: one report per account and one primary
  player per account hold only for clients that run Legend Mod unmodified), its clan membership (the tag it
  registered) and its arena (the server token it registered);
- its mass, alive state, rank, eligibility and primary role;
- that it is a distinct human: two accounts of one person, or a modified client, are not detected.

Clan Warfare trophies therefore mean "the earning player played these objectives with clan members whose
clients reported them", not verified unique humans, server-certified clan membership or cheat-proof play.
The protocol has no party or clan membership and the relay holds no account; `observe.party` and
`party.ownership` are never used instead. Everything that can be checked on the receiving side still
fails closed (conflicts, duplicates, stale, replayed or out-of-scope reports, no account, no clan tag,
no opt-in).

## Tests

`node developers/tests/trophy-sdk.js` (JAN6: rules R1-R26, negotiation N1-N2, the builder pipeline
through the Legend Mod adapter and the attachment P1-P4, the participants source S1-S9);
`node developers/tests/live-trophies.js` S6 (the staged folder); the relay's Rust test
`opcode47_clan_report_room_and_rate_bounds` (`server/lm-team-relay`).

## Publication (#223, 2026-12-12)

Published as revision 1 with the January calendar (owner decisions of 2026-12-12: D1 option (a), D15
automated certification; `../../../INVENTORY.md` "Certification"). The reports stay opt-in: the
switch "Clan Warfare trophies: send my progress to my clan room" (Settings > Gameplay > Team and clan) is off by default.
The steps that led there:

1. Agile relay with command 16 (`server/lm-team-relay`): **deployed 2026-12-12** (`lm-team-relay.service`,
   master source 0d3e35e269, its 31 Rust tests passing; an automated two-client check relayed command 16
   room-scoped with the sender's relay id, dropped a second report within 400 ms and still relayed the
   existing commands).
2. Calibrate the thresholds with real clan play (opted-in testers set `clanTrophyReports`), through the
   staging path (`../../../LIVE.md` "Staging": `LMLiveGame.stage('01-06', 1)` on each tester's page): no manifest
   entry and no production trophy. Intervals are fractional milliseconds (monotonic clock, #221 JAN6-R01): the
   evaluator accepts them, keeps the fraction in memory and persists whole milliseconds only.
3. Owner approval (2026-12-12); the menu control for the opt-in and `{ "date": "01-06", "revision": 1 }`
   in the manifest are in place. The thresholds were checked by the automated certification only: real
   clan play may still show they need tuning, which a revision 2 would do (a published revision never
   changes in place).
