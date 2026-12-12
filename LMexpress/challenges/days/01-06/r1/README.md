# January 6 r1: Clan Warfare (staged, not published)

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

- Opt-in (`clanTrophyReports`, off by default; no menu control before publication), a logged-in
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

## Tests

`node developers/tests/trophy-sdk.js` (JAN6: rules R1-R26, negotiation N1-N2, the builder pipeline
through the Legend Mod adapter and the attachment P1-P4, the participants source S1-S9);
`node developers/tests/live-trophies.js` S6 (the staged folder); the relay's Rust test
`opcode47_clan_report_room_and_rate_bounds` (`server/lm-team-relay`).

## Before publication

1. Deploy the Agile relay with command 16 (`server/lm-team-relay`); the relay in service drops it,
   so no report reaches anyone (no progress, nothing else changes).
2. Calibrate the thresholds with real clan play (opted-in testers set `clanTrophyReports`), through the
   staging path (`../../../LIVE.md` "Staging": `LMLiveGame.stage('01-06', 1)` on each tester's page): no manifest
   entry and no production trophy. Intervals are fractional milliseconds (monotonic clock, #221 JAN6-R01): the
   evaluator accepts them, keeps the fraction in memory and persists whole milliseconds only.
3. Owner approval; then add the menu control for the opt-in and `{ "date": "01-06", "revision": 1 }`
   to the manifest.
