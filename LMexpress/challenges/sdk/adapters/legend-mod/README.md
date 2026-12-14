# Legend Mod adapter

`legend-mod-adapter.ts` (generated `legend-mod-adapter.js`, global `LMTrophyAdapter`) is the only
Legend Mod part of the Daily Trophy SDK. `createLegendModAdapter(observation)` returns a
`TrophyGameEvidenceAdapter` (`.adapter`) plus six calls for the collector of `../../../core/live-game.ts`:
`record(evidence)` (each API 2 collector record, in order), `detail(x)` (the detail and family records
below), `wants()` (whether the subscription needs the detail), `plan()` (the demand plan, contract
1.3.0), `flush()` (end of the leaderboard hook) and `statusChanged()`. It reads nothing of the engine
itself; the collector's hooks (world update, leaderboard, lifecycle, the split and eject sends) stay
where they are and work exactly as for API 2.

It reports raw observations (`../../spec/observations.md`) to the core's evidence builder
(`DailyTrophies.evidenceBuilder`), which builds every canonical message. What stays here is Legend
Mod's and Agar.io's:

- the descriptor (offers, mode `agario.ffa` plus `agario.teams` and `agario.battleroyale` for competition, adapter version 11, `supportedMinor` 11; `agario.experimental` for Experimental days, `expandingland.ffa` for Expanding Land days) and the reasons
  for what is unavailable (below);
- Agar.io's numbers: at most 16 own cells, a split request's new cells within 1 s, a virus pop's
  within 500 ms, the own row of a leaderboard fresh for 3 s (the collector's `RANK_GAP`);
- the translation of the collector's records: API 2 records are observations once `conn` is named
  `connection` (`world`: `cells` is `count`, `dt` is `intervalMs`; `rank` is `board`; `rank.time` is
  `board.interval` with `ms` as `intervalMs`); `x.eat` is `eat.detail`, `x.world` is `cells`
  (`multibox` is `remoteUnproven`), `x.split` is `split.sent`; each family record `x.<kind>` is the
  observation `<kind>` with the same fields (`x.source` is `source`, `x.own.cells` is `own.cells`, ...).

Everything that identifies own cells, lives and units, classifies the roles of an eat, decides
eligibility and detects uncertainty (an unexplained own cell, an eater no kind describes, a multibox
unit) is the collector's (`live-game.ts`). The streams this adapter publishes are identical to those of
its implementation before the builder (`trophy-sdk.js` E1: the A and D tests, seeded random sessions
and January 1 and 2 through the SDK; `live-trophies.js` the same streams, compared once in #143),
except for the split steps of overlapping requests that contract 1.2.2 confirms (E1 re-recorded:
one transaction in each of two seeded sessions, and D17's new steps).

`LMTrophyAdapter.v2Descriptor` holds the API 2 collector's offers (`source.agario.ffa`, `evidence.*`),
negotiated by `live-game.ts` for API 2 days, so Legend Mod's offers have one place.

## Offers (mode `agario.ffa`, revision 1 except `rank.fresh`, `observe.source` and `observe.input` revision 2, adapter version 11, `supportedMinor` 11)

| Capability | From the collector |
| --- | --- |
| `source.agario.live` | P1 (the main connection) of an official Agar.io FFA server; Practice, replay, autoplay, bots, other servers and modes and the time between lives are `eligible: false` (`statusNow` in live-game.ts); spectator and Full Map connections are never observed |
| `lifecycle` | `life.start` (`spawnConfirmed` = not `joined`), `life.end` with the collector's cause, `reset` when the connection generation or world epoch changes |
| `world.mass` | own mass and cell count of every committed update (`world` records) |
| `world.interval` | the collector's credited interval `dt` (gap-bounded: 6 update intervals, 250 ms to 1 s) |
| `consumption.own` | the update's `eat`, `loss`, `merge`, `own.added`, `own.removed` records, staged before the eat mutates the victim and published after the commit |
| `rank.listed` | the own row of a committed leaderboard packet with the collector's credited `rank.time` interval |
| `ownership` | P1's life and every living Multibox unit's life (`u<number>.g<connection generation>.l<life>`) are owner tokens; `owners.complete` is true; only P1's records are read (spectator and Full Map copies never) |
| `world.cells` | each own cell object gets an incarnation number on first sight (a `WeakMap` on the cell object: Agar.io cells other than pellets are a new object per incarnation, pellets are never numbered); `births` are cells absent from the previous transaction of the segment; a life joined running has no births |
| `combat.eats` | the eat records of a packet with an own cell on either side: `enemy` (own ate a player cell), `loss` (a player cell ate an own cell), `unknown-loss` (the eater is not in view), `merge` (own ate own) |
| `combat.accounting` | `combat-settled` is sent when a segment with transactions ends: complete at a death or a stall gap after complete transactions only, incomplete otherwise (fault, reset, status change, a new life) |
| `merge.natural` | an own cell eating an own cell is a recombination in Agar.io (the protocol has no other own-own eat) |
| `rank.fresh` | each world transaction carries the own row of the leaderboard of the same stream at most 3 s old; `rank` is null when the own row is not listed (Agar.io lists 10 rows and sends no position outside them). Revision 2: `listed` (the rows of that leaderboard, 0 when not fresh) and `outside`, true when that fresh leaderboard has no own row and the transaction has own cells. The leaderboard is always of the current life: the collector reads one only while the main player plays, and the adapter forgets it at every life start and reset, so a spawn, a death or the time between lives is never `outside` |
| `interference` | losses and unknown losses are always reported; nothing is filtered |
| `split.confirmed` | a `split` record when the new own cells are exactly one split step of the split requests (the `splitSent` hook of P1) pending within 1 s and no own virus eat happened within 500 ms: one request pending and no more new cells than cells before, or several pending, one own cell before and one new cell (the oldest request's; the later ones stay pending) |
| `virus.remote` | a player cell eating a virus that was in view: a `virus` record with the eater's mass; `ordinaryNearby` when the virus did not move in its last update |
| `observe.*` | the seven observation families of contract 1.3.0, below ("Families") |

**Certification is pending**: real protocol captures and browser measurements
(`../../spec/adapter.md` "Certification", `../../spec/performance.md` "Measuring") must confirm each
offer. The owner approved publishing January 1 and 2 on 2026-12-08 and the rest of January on 2026-12-12 (automated certification, #223) before it; the captures need an
official Agar.io session and a browser, which the offline node tests cannot provide. The one real recording in the repository,
`developers/tests/fixtures/jim.lm`, is from a private MultiOgar server (protocol 6 records), not the
offered mode: `live-trophies.js` W1-W6 replay it through the game's own world update, the collector,
this adapter and the SDK and hold for it (own cells claimed exactly, one token per own cell, food
eats and death losses once, a split credited only with its one request and incomplete without it,
accounting settled at the deaths only). It holds no merge, virus, enemy eat, Multibox unit or
leaderboard own row; official Agar.io FFA captures with them are still needed.

## Detail records (`detail(x)`)

The collector sends them only while `wants()` is true (a subscription requesting `world.cells`,
combat, splits or ranks), always after the API 2 records of the same packet:

- `x.eat` (before the victim mutates): wire ids, the victim's role (`own`, `player`, `virus`), the
  eater's role (`own`, `player`, `unknown` = not in view, `other`), masses, `ordinary`;
- `x.world` (before the `world` record): own cells as `[incarnation, mass]`, the living Multibox units,
  `multibox` (a unit exists or closed less than 60 s ago) and `unexplained` (an own cell went without
  an eat record);
- `x.split`: the time of a P1 split send.

The work is one pass over the packet's own cells and eat records (O(changed cells), bounded by the
256-record limit of the packet); nothing on the world update waits for it.

A packet is published with `complete: false` when an eat has an eater no kind describes, when an own
cell went unexplained while combat or splits are requested, when new own cells are not explained
(a pending request that is ambiguous, or no request and no pop), and, while Multibox is in use, when
a record involves another player's cell (a unit's cell can reach the main socket first, and a closed
unit's cells stay in the world). Missing detail while it is needed is a `gap` (reason `capability`).

## Families (contract 1.3.0, `observe.*`)

The collector reads the SDK's demand plan once per world update of P1 (`begin`) and builds only the
families it requests, each into a buffer reused for every update; a plan that requests nothing (every
slot of the day awarded) leaves the world update with that one check (no transaction, no read of the
connection). No family adds a timer, a parse, a world scan or a second packet path: the eats come
from the existing `eat` hook, the changed cells from two calls the world update makes per applied
record and per removal only while `deltas()` is true (read once per loop), the inputs from the
`splitSent` hook and a new `ejectSent` hook of `ws-actions.ts` (P1's eject request went out), and
the rest is read at the commit. Positions are the main connection's raw server coordinates
(`cell._lmRawX` / `_lmRawY`: never Rotate Map'd, never interpolated); masses as `world.mass`.

| Family | FFA (P1) | Multibox | Party | Expanding Land |
| --- | --- | --- | --- | --- |
| `observe.source` | available: game `agario` (`expandingland` on Expanding Land, below), protocol `p<protocolVersion>.c<clientVersion>`, mode, 16 cells, `split`, `eject`, `virus`, `merge`; border (revision 2, contract 1.11.0): the raw full map border (`_lmFullBorderNow()` of `map-bounds.ts`, the first opcode 64 over 14000 x 14000, never Rotate Map'd) in the frame of `_lmRawX` / `_lmRawY`; on Expanding Land the server border (`_lmServerBorderNow()`, it grows by tier); `null` before the first | same (P1's) | not offered (mode) | available for an Expanding Land day (contract 1.10.0) |
| `observe.units` | available: P1 (alive, input focus, own cells and mass of the commit) | derivable: each unit's state (`_lmUnitState`) and input focus (`multiboxPlayerEnabled`); a playing unit (one rule since #223 B1, for January 12 r2 and 13) counts only when its own connection's world update was received no more than 1 s before the commit and applied between the two, and its own-cell list is complete (1-16 cells, as many as its own ids, each live, adopted by the unit on its current socket under one of those ids); its cells and mass are then those cells and the sum of floor(r² / 100) of their committed radii (never the HUD's `playerMass`). Otherwise its state is unknown, with 0 cells and 0 mass, and the update's units evidence is incomplete | not offered | not offered |
| `observe.own-cells` | available: incarnation, raw position, radius, mass after the commit | P1's only (a unit's cells are its own connection's) | not offered | available for an Expanding Land day (contract 1.10.0) |
| `observe.cell-deltas` | available: every record (add: a new cell object, a pellet from the pool included; update) and removal (without an eat) of the update, and each eaten cell; owner P1 or unknown. A removal does not say whether the cell left the view or ended: Agar.io sends both in one list (the cause is unavailable) | a unit's cells are unknown owners here (P1's view) | not offered | not offered |
| `observe.consumption` | available: every eat whose victim is not a pellet (pellets: `consumption.own` counts P1's), local and remote, with types, owners (P1 or unknown), pre-eat masses and positions; an eater out of view is 0 | a unit's cell is an unknown owner | not offered | not offered |
| `observe.input` | available: P1's split and eject requests as sent (hooks) and the last aim target sent (`_lmLastCursorX` / `Y`, at its send time); revision 2 (contract 1.11.0): the device of each, from the last trusted `keydown`, `pointerdown` or `touchstart` at most 250 ms before a split or eject, and the last trusted `pointermove` or `touchmove` at most 250 ms from an aim's send time (`pointerType` `mouse`, `pen` or `touch`); otherwise `unknown` (gamepad, macro, script, synthetic event). Passive capture listeners only while a day requiring `observe.input` is tracked; never the screen size or user agent | available: each playing unit's split and eject requests (`unitSplitSent`, `unitEjectSent` on `unit-socket.ts`) and last aim sent (`_lmPosX` / `Y` at `_lmPosAt`, mapped to P1's raw server frame via `rawToMainX` / `Y` while `transformReady()`) | not offered | not offered |
| `observe.party` | available: whether a party token is set (`application.partyToken`) and the relay claims: the current, fresh, living peers of the relay roster (#238 DC-C03, "Party and solo" below); a roster that cannot be read is `incomplete` | same | not offered | not offered |

Privacy: no name, skin, account id, chat, party token value or server address is reported; the
party family carries only "a token is set" and a count of relay claims. Uncertain or unsupported
facts are reported as such (`incomplete`, `null`), never guessed. The families are offered for the
FFA mode only: lives and eligibility stay FFA's (no other earning mode without the owner's approval).

### Party and solo (#238 DC-C03, owner decision: the recommended option)

What a relay claim is: one other player the Legend Mod relay lists now in this page's relay room
(`application.teamPlayers`, the room's roster: emptied at every relay connect and room change, an entry removed
by the relay's opcode 12) that is a current, fresh, living peer by the roster owner's own rule (`app-ppv7.ts`
`updateTeamPlayers`: alive, mass above 0, a position under 3 s old; positions arrive once a second), never the
own relay id. A dead, zero-mass, stale (3 s without a position), chat-only (never positioned) or removed entry is
no current claim; the raw roster length is not used (before #238 it was, so a retained dead entry blocked solo
trials). Grace (owner 2026-12-14: 5 seconds, `PARTY_CLAIM_GRACE_MS` in `core/live-game.ts`): a peer
the collector last saw as a fresh living claim still counts for 5 s after it dies, reaches 0 mass or stops sending,
while its entry stays in the same roster, so a teammate who just died is still a teammate (no solo credit, the
Party-local claim kept) and is one again at its first position after its respawn. The grace belongs to one roster
generation: a removed entry (opcode 12), a new roster (relay connect, room change), another own relay id, another
party token, a new demand plan or a clock going back ends it at once, and it is checked only at the commit of an
update (no timer): the first update 5 s or more after the last fresh sighting no longer counts it. The 5 s run from
the last update that saw the peer as a fresh living claim, not from its death or its last position: a peer whose
positions stop is still a fresh claim while its last position is under 3 s old, then counts up to 5 s more (so up to
about 8 s after that position); after a death they run from the last update before the relay reported it (#238
review 7696447263). No relay roster on the page (no `application`, no
list): no claims. Unknown (an entry that is not a record, or a fresh living entry while the own relay id is not
known yet, so the own entry cannot be told apart): the family is `incomplete` for that update, which every strict
day treats as a break (never solo, never a party credit). Claims are what Legend Mod clients say about
themselves: context, never server-proven membership or game-cell identity (`party.ownership` stays unavailable).
No network request, probe or extra tracking: the collector reads the roster at the commit of an update while
`observe.party` is requested (at most its 250 entries).

AgarTool's players (`modules/agartool.ts`, owner 2026-12-14: its room of the server, with or without a clan tag)
share the roster but are no Legend Mod relay claim (#238 acceptance review): their entries have string ids
(`at:` and AgarTool's id), never a relay id, and the claim counts only positive numeric relay ids, so a fresh,
living AgarTool entry counts 0, tagged or untagged. A player on both relays is listed once, from its relay entry
(agartool.ts `syncTeam`: an AgarTool member whose Legend Mod ids are in the roster is not added), so it counts
once. The AgarTool entry's freshness is the time of its last change at this page (AgarTool sends changes only),
not a fresh authoritative position, which is one more reason it is not a claim. Whether a tagged AgarTool partner
should count as party play on the strict solo days is an owner decision (listed on #238); until then the
boundary is the Legend Mod relay (`live-trophies.js` DC-C03 "agartool", "mixed").

| Days | Rule (unchanged by #238) | What the claims mean there |
| --- | --- | --- |
| 5 Solo against the world (r2), 13 Multibox mastery (r2), 14 Dying light (r4), 16 Virus warfare (r2), 17 The art of survival (r3), 27 The art of defence (r1) | strict solo: no party token, `relayClaims === 0`, membership not `claimed`, no incomplete family | a current fresh living peer, a party token or an unreadable roster ends the attempt; a retained dead or stale entry does not once its 5 s grace has passed, a chat-only entry never |
| 12 Two-player multibox (r3) | no party token and no incomplete family (its rule does not read the claims) | only an unreadable roster (incomplete) changes it |
| 8 Party domination (Party-local) | a party token and `relayClaims > 0` of the token's room (`source.agario.party-local`) | the same rule, counted only with a token and the own relay id (a token without the own relay id claims nothing); a token change ends the observed life |
| 6 Clan warfare | `observe.clan-ffa` (the clan room's opted-in reports), never `observe.party` | not used |
| the other days | no party requirement | not requested (not read) |

## Clan (contract 1.4.0, `observe.clan-ffa`, #221)

Offered on `agario.ffa`. Only a day requiring it (January 6) loads `../../../core/clan-ffa.ts`
(`LMClanFfa`, feature `trophyClanFfa`); `live-game.ts` starts it after the attachment and pushes a
`clan` observation at the commit of a world update while the family is requested.

- Opt-in: setting `clanTrophyReports` (default off; its switch is in Settings > Gameplay > Team and clan since the day is published, #223).
  Off, logged out (no Agar.io account: `loggedIn`, `agarioUID`), without a clan tag or a server token:
  the family is `incomplete` `unavailable` and nothing counts (fail closed).
- Reports: P1's main connection only (Multibox units never report and never count as players), at
  most one a second while the day runs, on the Agile relay only: opcode 47 command 16 through
  `application.sendAgileCommand` (at most 64 ASCII bytes; the Delta socket gets no new opcode). The
  relay delivers it only within its room (the exact server token and clan tag), stamps the sender id
  and drops a report sooner than 400 ms after the sender's last one.
- Format `c1.<room>.<account>.<serial>.<life>.<flags>.<mass>.<rank>.<listed>`: `room` 8 hex of
  SHA-256 of the date, server token and clan tag; `account` 16 hex of SHA-256 of the same and the
  account id. No account id, token, nick, skin or chat is sent or reaches the SDK; a different date,
  server or clan gives other digests.
- Receiver: a report of another room or a malformed one is ignored; a peer is keyed by relay sender
  id, relay generation, room sequence and account digest; a serial not above the last one is a
  replay, and a report sooner than 400 ms after the peer's last one is dropped. Over 5 s old, a report
leaves the sample; a relay reconnect or room change starts a new
  scope. Two peers with one account digest, or another peer with the player's own digest, are
  conflicts: both are left out and the sample is `complete: false` (as when the own report could not
  be sent). At most 31 other peers are kept; a new one is dropped while 31 fresh ones are known.
- Cost: two hashes per new date, server, clan or account, a reused sample buffer, and one relay
  packet a second; nothing runs on the world update besides the sample copy.

## Declared unavailable

| Capability | Why Legend Mod cannot prove it |
| --- | --- |
| `party.ownership` | the Agar.io protocol sends no party membership: party members, donors and enemies are not told apart by the server (names, skins and colours are no evidence) |
| `source.agario.party` | needs `party.ownership`; the collector observes the official FFA mode only |
| `split.lineage` | needs `party.ownership` (a donor is a party member), and the protocol never says which cell a new cell split from (position and size are no proof) |
| `jump.motion` | needs `split.lineage` and `event.time-bounds` |
| `event.time-bounds` | the protocol carries no server time: only when an update arrived is known, never when inside or before its tick an event happened |

Nothing is inferred to fill these gaps; a day that needs one is `unavailable` on Legend Mod with
these reasons (`diagnostics().missing`, reason `declared`).

What January 3 could get on official Party servers (assessment for #143, nothing changed):

| Capability | Could Legend Mod collect it? |
| --- | --- |
| `source.agario.party` | The mode itself, yes: the connection knows its game mode, as for `source.agario.ffa`. It is declared unavailable because the registry makes it depend on `party.ownership`. |
| `party.ownership` | Not for another human: the protocol sends no party membership. For an own Multibox unit as donor (the donor policy, still an owner decision), each unit's own socket names its own cells. Linking them to the remote cells P1 eats needs one cell id on every connection, not certified on official servers (COVERAGE-01-02.md "Multibox"). |
| `split.lineage` | No parent is sent for a new cell. A Multibox donor's own socket would show its own cell count reach 16 after its split requests (its own `split.confirmed`), which is not lineage of a given fragment. |
| `jump.motion` | No. Positions arrive per update with no velocity, split impulse or action marker; a continuous jump read from positions is geometry. |
| `event.time-bounds` | No. The protocol carries no server time; receipt times bound only when an update arrived, not when its events happened. |

The original cooperative January 3 rules stay unavailable on Legend Mod, even with option A (an own Multibox unit as donor).
It needs `jump.motion` and `event.time-bounds` evidence the protocol does not send, or a new day
revision whose rules the owner approves. The unpublished [FFA alternative](../../candidates/01-03-r1/RULES.md) uses existing capabilities only and requires owner approval for material changes.

## January 1-3 and 6 (`../../../days/01-01/r1/`, `../../../days/01-02/r1/`, `../../candidates/01-03-r1/`, `../../../days/01-06/r1/`)

| Day | Negotiates on Legend Mod | Missing (declared unavailable) |
| --- | --- | --- |
| 01-01 | yes | none |
| 01-02 | yes | none |
| 01-03 original cooperative rules | no | `event.time-bounds`, `jump.motion`, `party.ownership`, `source.agario.party`, `split.lineage` |
| 01-03 FFA alternative (unpublished) | yes | none |
| 01-06 Clan Warfare | yes (staged, not published) | none |

Limits of what negotiates:

- 01-01: the `climbs` objective of slot 5 counts a rank 1 after a confirmed rank outside the top
  ten. Agar.io never sends a rank above 10, so revision 1 could never credit it and slot 5 could not
  complete. Owner decision 2026-12-08: `rank.fresh` revision 2's `outside` marker over at least 10
  listed rows counts as outside the top ten; January 1 requires revision 2, so a climb from unlisted
  to rank 1 in one life completes it (`trophy-sdk.js` D12).
- 01-02: owner decision 2026-12-08: double splits stay uncredited when ambiguous, as documented.
  A second request sent after the first split's cells arrived is a second confirmed split. Since
  contract 1.2.2 (#143) two requests pending together (the usual quick double split: the double-split
  hotkey sends them 40 ms apart) are not ambiguous when the cells come in two updates: from one cell,
  one new cell is exactly one split step, confirmed as the first split, and the second request stays
  pending for the next update's cells (`trophy-sdk.js` D17). They stay ambiguous, and nothing is
  confirmed or inferred, when both steps' cells arrive in one update (one cell becomes four: which
  new cell came from which step is not sent) or when more than one own cell was there before. Slot 2 (15
  double popsplits) is not relaxed for Legend Mod. An automatic split of an oversized cell with no
  request makes the packet incomplete. The genuine popsplits still uncredited (both steps in one
  update, the target's incarnation lost after its pop, receipt timing, Multibox and more) are listed and
  measured in [COVERAGE-01-02.md](COVERAGE-01-02.md) (`trophy-sdk.js` J1-J7).
- Remote owner tokens are per incarnation of the remote cell: they prove the eater is none of the
  local lives, not that two cells belong to different players.

January 1 and 2 are published (owner approval 2026-12-08, `../../../manifest.json`) and the other
January categories since #223 (owner approval 2026-12-12; January 3 publishes its package `days/01-03/r1`,
the measurable FFA rules), with this adapter's certification on official captures pending.

## Translation (built by the evidence builder from these observations)

- Tokens: life `<session>.l<life>`; unit life `<session>.u<n>.g<generation>.l<life>`; own cell
  `<session>.i<n>`; remote owner `<session>.p<n>` (one per remote cell incarnation); unknown eater
  `<session>.x<k>`; split action `<session>.a<k>`; stream `<session>.c<connection>.e<epoch>.s<segment>`;
  server `<session>.c<connection>` (opaque; the connection generation, not a host name). The segment
  changes at every life start, gap, reset and status change.
- A world record becomes one `transaction` with the consumption, combat and split records of the same
  packet (a confirmed split first: its request preceded the update). A packet whose records
  overflowed (more than 256) or whose evidence was invalid publishes no transaction (a gap instead).
  A death publishes the packet's losses as a transaction with mass 0 in the life's stream, then
  `combat-settled` (when requested), then `life.end`.
- A `rank` record and the `rank.time` that follows it become one `board` transaction (`flush()`
  publishes a rank without a credited interval). A `rank` record with `listed` 0 (#238 DC-R08: a committed
  board with no rows, or the own row past them, after a listed one of the life) is `board.unknown`: the
  last board ends (`rank.fresh` not fresh, never `outside`) and no `board` transaction is published.
- `at` is the record's commit time, never smaller than the previous message's.
- Families are built only when the subscription requests them; status and lifecycle always.

Tests: `node developers/tests/trophy-sdk.js` (offers, unavailable reasons, January 1-3 negotiation,
translation of collector and detail records into canonical messages accepted by the SDK, January 1
and 2 objectives through the real adapter, negative cases) and `node developers/tests/live-trophies.js`
(G5-G8: the real collector's detail records; W1-W6: the real recording above; G13: no adapter;
F1-F7: the families, none read while none is requested, idle once every slot is awarded).

## Local scenery, local strategy and unassisted play (contracts 1.6.0-1.8.0, #223)

Offered on `agario.ffa` (and `agario.experimental` from version 8) since adapter version 7; the collector builds each only for a day requiring it.

- `observe.dyinglight`: read at the commit from `LMDyingLightDirector.trophyCycle()` (`../../../../utils/dyinglight.ts`:
  running, generation, clock). Without the director the update is `incomplete` (`unavailable`).
- `observe.strategy-local`: `strategy-source.ts` (global `LMStrategySource`, loaded on demand only for a day
  requiring it) samples Full Map readiness and voice state on the HUD tick (the voice statistics are
  asynchronous, off the world update) and the commit reads the cached sample in O(1). A dead life or a
  hidden tab, no sample or one older than 1 s is `unavailable`; the builder also refuses a sample older
  than 1 s (`missing`).
- `assistance.none`: the collector audits a fixed list of helper settings (split ranges, opponent and virus
  helpers, merge timers and rings, the Full Map and minimap details while the minimap is on, ...) with their
  unassisted values, plus spectator modes, locked position, other spectators and feed macros. A life is
  `complete` only from its own spawn (a joined life is not) and is latched broken by any helper turned on,
  runtime assistance, a gap other than a stall, or a hidden tab. The settings are checked at the spawn, on each
  changed setting and on the 500 ms HUD tick (with the runtime flags since #238); the per-update probe reads only a
  few runtime flags (no scan, no storage). A stall (#238 DC-C01) is a late update over the same ordered socket, none
  lost: the audit ran through it and is checked again at the stall, so a stall alone keeps the latch; whether the
  stalled stretch was delivered whole is the SDK's `combat.accounting` settlement (an incomplete one still ends a
  Day 15 run). A fault, overflow, invalid update or clock gap breaks the latch at once. Without the probe the capability is not offered.

## Experimental (contract 1.9.0, `source.agario.experimental`, #223)

`source.agario.experimental` is offered in the mode `agario.experimental` only. The collector tracks a day requiring
it only while the main connection plays official Agar.io Experimental (`gameMode` `:experimental`; its status mode is
`agario.experimental`, anywhere else the reason is `mode`), and a day not requiring it is never tracked there.
The same hooks, lives and records as FFA apply. Offered there as well: `lifecycle`, `ownership`, `source.agario.live`,
`world.mass`, `world.cells`, `world.interval`, `consumption.own`, `rank.fresh`, `rank.listed`, the families `observe.source`,
`observe.units`, `observe.own-cells`, `observe.cell-deltas`, `observe.consumption`, `observe.input`, `observe.dyinglight`,
`observe.strategy-local` and `assistance.none`, and since adapter 11 (#223 stall-modes) `combat.eats` and `combat.accounting`.
Not offered there: `merge.natural`, `interference`, `split.confirmed` and `virus.remote` (their checks treat every spiked
cell as a virus, and Experimental's mothercells are spiked cells the protocol does not tell apart), `observe.clan-ffa`
(an FFA arena), `observe.party` and the competition view.

Why the accounting is correct in Experimental: its records name only player and own cells (`enemy`, `merge`, `loss`),
never a spiked cell, so the virus/mothercell ambiguity does not reach them. A spiked cell that eats an own cell is an
eater of role `other` (a flaw): that transaction, and the settlement of its segment, is incomplete. An own cell that
leaves without an eat record makes its update incomplete as well (`unexplained`). A stall is a late world update over
the same ordered WebSocket, never a lost one, so a stall after complete transactions settles complete exactly as in FFA.

## Expanding Land (contract 1.10.0, `source.expandingland.live`, #223)

`source.expandingland.live` is offered in the mode `expandingland.ffa` only. A day requiring it is tracked only on the
official Expanding Land FFA server: the LegendWorld beacon (`isLegendWorld`, opcode 240) and an official host name
(`_lmElTokenHost`, the same pair as the account token gate of `agar-auth.ts`), `gameMode` `:expandingland`; anywhere
else the reason is `server` or `mode`. Agar.io days are never tracked there, and say nothing there.

- Loading: `feature-loaders.ts` also loads the collector at the main player's spawn on that server (the same
  `spawnAcked` hook; nothing waits for it).
- World: the same world update hooks as Agar.io (opcode 16 through `updateCells`), own cells, eats and masses
  (floor(r² / 100), at most 16 own cells, as the server's `PLAYER_MAX_CELLS_LIMIT`). A death is the commit that ends
  `play` (the engine's `lifeEnded` comes about 650 ms later on Expanding Land and is not needed).
- Leaderboard: opcode 49 (once a second, the top rows with an own-row flag) calls the same board hook as opcode 53,
  for a whole board of a LegendWorld connection only (`packet-dispatcher.ts` `_lmOp49`); `rank.fresh` keeps its 3 s bound.
- Offered there: `lifecycle`, `ownership`, `world.mass`, `world.cells`, `world.interval`, `consumption.own`, `rank.fresh`,
  `rank.listed`, `observe.source` (game `expandingland`, border `null`: the map grows by tier), `observe.own-cells`,
  `observe.dyinglight` and `assistance.none`, and since adapter 11 (#223 stall-modes) `combat.eats` and
  `combat.accounting`: the same world update path as Agar.io (opcode 16 sends an eat record for every eat, merges
  included), so a stall after complete transactions settles complete and an own cell that leaves unseen, or is eaten
  by a spiked cell (a mothercell can eat player cells), makes the settlement incomplete. Caveat: `enemy` proves only a
  remote cell that is not food, a virus or ejected mass; a server bot's cell, and the rare potion loot cell (three per
  hourly wave, one minute each), arrive as ordinary cells and count as such (no published day reads Expanding Land
  combat records; Day 10 r3 requires the accounting only for its settled-stall rule). Not offered: the split and virus
  guarantees, `merge.natural` and `interference`, and the unit, cell delta, consumption and input families (not
  certified on Expanding Land), clan, party, competition and the Full Map strategy sample.
- Read only: the collector reads the connection as it does on Agar.io and sends nothing. Expanding Land's own daily
  rewards and challenges (`agar-actions.ts` `_lmDailyChallenges` / `claimDailyChallenge`, `proto-account.ts`,
  `modules/economy/`) are not touched, and neither is the LegendWorld protocol.

## Opt-in Party-local descriptor (contract 1.5.0, #223)

Only API 3 days explicitly requiring source.agario.party-local select partyLocalDescriptor and mode agario.party. Own mass, own rank, consumption and sent input observations use the same collector, with a party token and a count of recent alive non-self relay entries. Claims are not game ownership. A token change ends the current observed life; the FFA and API 2 paths are unchanged. Strict cooperative capabilities remain unavailable. Official Party capture certification is pending.

Version 7-party-local (#223 stall-modes) adds `combat.eats` and `combat.accounting`, from the same world update path as FFA: a teammate is a remote owner like any other (nothing proves party membership), a spiked eater of an own cell or an own cell that leaves without an eat record makes the transaction and its segment's settlement incomplete, and a stall after complete transactions settles complete. The collector still selects this descriptor only for a day requiring `source.agario.party-local`, so the static match of an FFA day's requirements here (Day 5 since 7-party-local) tracks nothing in Party.

## Competition (contract 1.5.0, `observe.mode-competition`, #223)

Offered in `agario.teams` and `agario.battleroyale` with `lifecycle`, `ownership` and `source.agario.live`; never
in `agario.ffa`. The collector (`../../../core/live-game.ts`) builds it only for a day requiring it, from the
same world update hooks: Teams from the committed team pie (`competitionPie`, at most 3 s old), the server
colour of every own cell and the enemy-team cells the own cells ate; Battle Royale from the round start,
state and result packets (`competitionBR`). A reconnect, world reset, ineligibility, a stale pie or a mixed
own colour is a gap. January 9 (`../../candidates/01-09-r1/`) requires it; it is a candidate, not published.

A Multibox unit in play sends no competition frame (`competitionReady`: none while a unit plays and for 60 s
after the last one, a gap at once). #238 (DC-R03, MATRIX F4): a unit seen during a Teams life also ends that
life's single-life evidence. The frames after it name a new life (a joined one, `spawnConfirmed` false), so a
day never joins the life's observed spawn or low point with mass gained while a unit was in play (January 9: the
2,000 of slot 1 and the comeback of slot 3 count only for a stretch with no unit). A stall or any other gap keeps
the life (the gap itself ends every running hold, R9-1). A unit closed before the spawn changes nothing
(`live-trophies.js` DC-R03).
