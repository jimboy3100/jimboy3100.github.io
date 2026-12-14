# Daily Trophy SDK changelog

## 1.13.0 (2026-12-14, #238, #251)

Additions and fixes; no capability, family bit, message, schema or adapter version changed (the Legend Mod adapter stays
version 10, `supportedMinor` 11: negotiation requests min(13, 11)).

- DC-R07: a closing group's final write (`detach()`, UTC midnight, a clock set back, a scope change) that throws is tried
  again under the same lease, key, prepared checkpoint, award ids and seq check, at most 3 more times 0.5, 1 and 2 s
  apart; a conflict ends it at once as before. Still unsaved, the group ends `saveFailed` with reason `final`
  (`detached` with reason `final` after `detach()`) instead of the clean state it reported before; nothing unsaved is
  announced (`trophy-sdk.js` R07).
- DC-R08: the observation `board.unknown` (a committed leaderboard of the life that proves no rank: no rows, or the
  own row past them) ends the last board: `rank.fresh` is not fresh and never `outside` until the next listed board.
  The Legend Mod adapter maps the collector's `rank` record with `listed` 0 to it; a `board` with `listed` 0 stays
  malformed (`trophy-sdk.js` R08).
- DC-R09 (correction of 1.13.0, same day): a final write the store refuses (`conflict`: another writer saved a
  newer record) while a close is already running (`detach()`, UTC midnight, a clock set back, a scope change) is the
  group's outcome: `conflict` (reason `write`) for its own date, set before the next date or scope activates, and
  `detached` with reason `conflict` after `detach()`. Before, that close reported its clean outcome (`detached` with no
  reason, `idle` `rollover` or `scope`). Nothing is retried, merged or overwritten, nothing unsaved is announced, the
  lease is released once (`trophy-sdk.js` R09).
- #251 DC-251-R05 (correction of 1.13.0, same day): `detach()` settles only after an activation still running (its
  lease request, ledger open or read pending) has released the lease; before, it settled at once and a host that
  attached again for the same scope was refused by this attachment's own lease (`otherTab`). After a scope change the
  next activation waits until the invalidated one released what it took. No message, state or reason changed
  (`trophy-sdk.js` DC-251-R05).
## 1.12.0 (2026-12-14, #238)

An addition to the authoring library only; no capability, family bit, message, schema or adapter changed (the Legend Mod
adapter stays version 10, `supportedMinor` 11: negotiation requests min(12, 11)).

- `defineGroupedDay` takes an optional `hooks.attempt(machine, slot)`: rows of the attempt running now (a hold's credited
  seconds, the units or actions of a run, a phase), shown after the durable rows of `progress(slot)`. The SDK makes every
  such row not done (it never becomes a completed stage), leaves out a row that breaks the row rule or repeats an id, shows
  none when the hook throws or returns no array, and keeps all rows within `limits.objectivesPerSlot`. A display row never
  faults the machine, changes a mask or reaches a checkpoint (`trophy-sdk.js` AT1).
- Every published category but 3, 4 and 29 has a new revision using it (`../../INVENTORY.md` R-ATTEMPT); January 13 r3 also
  keeps the hold of the same qualifying units when a surplus unit crosses the mass threshold (DC-C04).

## 1.11.1 (2026-12-12, #223)

A fix; no capability, family bit, message, schema or adapter changed (the Legend Mod adapter stays version 10,
`supportedMinor` 11).

- A day revision published while its date is live no longer disables that day for players with progress of the
  older revision. `defineGroupedDay`'s `create` gives an older revision's checkpoint of the same date to the new
  optional `hooks.migrate` (its result checked by `hooks.restore`) and, without it, starts that progress from the
  initial state on purpose; it threw `Incompatible checkpoint` before. Another date or envelope version, a newer
  revision and another schema of the same revision are still refused.
- The runtime refuses a stored checkpoint of a newer revision than the one served (`faulted`, reason `restore`,
  record kept) before the day sees it, and after a migration restarts a faulted machine from the migrated
  checkpoint. Awards and completed stages are kept across revisions as before.

## 1.11.0 (2026-12-12, #223)

Additions only; every 1.0.0-1.10.0 adapter and day keeps working unchanged (no new id or family bit).

- `observe.source` revision 2: `border` is the server's map border in the frame of every observe.* position
  whenever known, so own-cell, cell-delta and eat positions can be placed on the map and in canonical
  coordinates (capabilities.md). Revision 1 days receive the same field (it was always allowed).
- `observe.input` revision 2: each intent carries `device` (`touch`, `mouse`, `pen`, `keyboard`, `unknown`) from the
  trusted input event that caused it, never the screen size or the user agent; only a day requiring revision 2
  receives it, and the builder makes a missing or invalid device `unknown`.
- Negotiation refuses either revision 2 to an adapter below minor 11, and `subscribe` refuses it below minor 11.
- The Legend Mod adapter is version 10 (`supportedMinor` 11) and offers both revisions (the Party-local descriptor
  stays at revision 1). January 20 (positions and border), 27 (positions of the changed cells and eats) and
  23 (input device) can use them.

## 1.10.0 (2026-12-12, #223)

Additions only; every 1.0.0-1.9.0 adapter and day keeps working unchanged.

- `source.expandingland.live` (eligibility, requires `lifecycle`): the official Expanding Land FFA server
  (LegendWorld protocol), offered in the new mode token `expandingland.ffa` only. Read-only: no protocol,
  server or Expanding Land reward change. Negotiation and the demand request refuse it below minor 10.
  January 10 (Expanding Land, owner decision D5) requires it.
- The Legend Mod adapter is version 9 (`supportedMinor` 10). In `expandingland.ffa` it offers `lifecycle`, `ownership`,
  `world.mass`, `world.cells`, `world.interval`, `consumption.own`, `rank.fresh`, `rank.listed`, `observe.source`
  (game `expandingland`), `observe.own-cells`, `observe.dyinglight` and `assistance.none`.

## 1.9.0 (2026-12-12, #223)

Additions only; every 1.0.0-1.8.0 adapter and day keeps working unchanged.

- `source.agario.experimental` (eligibility, requires `source.agario.live`): official Agar.io Experimental mode
  only. Adapters offer it in the new mode token `agario.experimental` and nowhere else, so a day requiring it
  never negotiates in FFA, Teams, Party or Battle Royale; a day not requiring it is never tracked in
  Experimental. Negotiation and the demand request refuse it below minor 9. January 7 (candidate) must
  require it (it negotiated on `agario.ffa`, #223 L7).
- The Legend Mod adapter is version 8 (`supportedMinor` 9). In `agario.experimental` it offers only what does not
  depend on telling a virus from a mothercell (the protocol flags both as spiked cells); the combat,
  split and virus guarantees, the clan, party and competition views stay FFA's or their own modes'.

## 1.6.0, 1.7.0 and 1.8.0 (2026-12-12, #223)

Additions only; every 1.0.0-1.5.0 adapter and day keeps working unchanged (no existing message, field,
capability, capability revision, family bit or checkpoint changed). The three were reserved in local
recovery refs of #223 and land in this order; negotiation refuses each to an adapter whose
`supportedMinor` is lower, and `subscribe` refuses a request whose `contractMinor` is lower.

- 1.6.0 `observe.dyinglight` (view `observed`, requires `lifecycle`, family bit 10): the local Dying Light
  scenery cycle of the committed update (`active`, `generation`, `clockMs`; evidence.md "observed"). One
  sample per update; a second or malformed one is a `missing` gap. January 14 (candidate) requires it.
- 1.7.0 `observe.strategy-local` (view `observed`, requires `lifecycle`, family bit 11): a local Full Map and
  voice sample at most 1,000 ms old at the commit (`sampleAt`, `mapReady`, `voiceConnected`, `audioActive`;
  `audioActive` only with both others). A future, older or duplicate sample is a `missing` gap. January 11 r2
  (candidate) requires it.
- 1.8.0 `assistance.none` (eligibility, view `assistance`, requires `lifecycle` and `ownership`): every world
  transaction of a day requiring it carries `assistance` (`complete`, `unassistedSinceSpawn`): whether the
  earning life has played with no audited helper, spectator, locked position or feed macro since its
  own spawn. Latched: once broken it stays broken for the life; a joined life, a gap or a hidden tab is
  `complete: false`. The builder fails closed (`complete: false`) when the adapter's probe throws or
  contradicts itself. January 15 (candidate) requires it. Its recovered draft said "since 1.3.0"; the
  view did not exist before 1.8.0.
- The Legend Mod adapter is version 7 (`supportedMinor` 8); the Party-local descriptor stays
  `6-party-local` (minor 5).

## 1.5.0 (2026-12-12, #223)

Additions only; every 1.0.0-1.4.0 adapter and day keeps working unchanged (no existing message,
field, capability, capability revision, family bit or checkpoint changed). Both capabilities were first
proposed on the challenges branch as a second and third "1.4.0"; #223 reconciled the three into one
additive line: 1.4.0 stays `observe.clan-ffa` (#221, on master first), and these two become 1.5.0.

- `observe.mode-competition` (view `competition`, requires `ownership` and `source.agario.live`):
  committed Teams facts (own mass and count, interval, team colour affiliation, fresh team share,
  hostile captures) or a verified Battle Royale round (start population bound, own final place).
  Transactions with `source: 'competition'`; negotiation and the demand request refuse it below
  minor 5. It takes no observation family bit. January 9 (candidate) requires it.
- `source.agario.party-local` (eligibility, requires `source.agario.live` and `observe.party`):
  official Party mode with local-player evidence only; a party token and relay roster claims are
  context, never remote cell ownership. Offered only by the separate opt-in Legend Mod descriptor
  (`partyLocalDescriptor`, mode `agario.party`); FFA days and the strict cooperative
  `source.agario.party` / `party.ownership` keep their semantics. January 8 r2 (candidate) requires it.
- The Legend Mod adapter is version 6 (`supportedMinor` 5; Party-local descriptor `6-party-local`).

## 1.4.0 (2026-12-12, #221)

Additions only; every 1.0.0-1.3.0 adapter and day keeps working unchanged (no existing message,
field, capability, capability revision or checkpoint changed).

- `observe.clan-ffa` (view `observed`, requires `ownership`): the same-room clan participants of the
  earning player on one FFA arena, as relay-carried client claims (`provenance: 'relay-claimed'`,
  never server proof). Raw observation `clan` (observations.md "Families"), view `clanFfa`
  (evidence.md "observed"), bit 9 of `DailyTrophies.families`. The builder binds the local
  participant to the earning life, refuses replayed or out-of-scope samples, gives an `intervalMs`
  only between consecutive complete samples of the same scope and life at most 2 s apart, and
  canonical validation (`copyObserved`) rejects duplicate participants or lives, a missing or second
  local participant, ranks outside `1..listed` and more than 32 members. `observe.party` and
  `party.ownership` stay unrelated: neither is clan identity.
- The Legend Mod adapter (version 5, `supportedMinor` 4) offers it on `agario.ffa`
  (`../adapters/legend-mod/README.md` "Clan"); January 6 (`../../days/01-06/r1/`) requires it and is
  staged, not published.

## 1.3.0 (2026-12-09, #143)

Additions only; every 1.0.0-1.2.2 adapter and day keeps working unchanged. No existing message,
field, capability, capability revision or checkpoint changed; days of contract 1.2 receive exactly
what they received before (`trophy-sdk.js` E1 unchanged, January 1 and 2 byte-identical).

- Seven observation families, each a new capability of view `observed` (capabilities.md):
  `observe.source`, `observe.units`, `observe.own-cells`, `observe.cell-deltas`,
  `observe.consumption`, `observe.input`, `observe.party`. A world transaction of a day requiring one
  carries `observed` (evidence.md "observed"): the requested families' committed facts with
  incarnation and life tokens, and `incomplete` for what the packet lacks. Raw observations:
  observations.md "Families"; schemas and conformance cases (`families-*`) extended.
- Demand-driven subscriptions: the builder's `plan()` (`{ generation, families }`, bit order
  `DailyTrophies.families`) and `wants(family)` let an adapter compute only the requested families.
  A day may give `slotCapabilities` (one list per slot): an awarded slot's own capabilities are no
  longer requested from the next continuity boundary; a day with every slot awarded requests nothing.
- `DailyTrophies.authoring.watch(options)`: a bounded, transient lineage and motion store for a
  day's recognition code (authoring.md "Recognition helpers").
- `limits` adds `deltasMax` (512), `eatsMax` (256) and `inputsMax` (32).
- The Legend Mod adapter (version 4, `supportedMinor` 3) offers the seven families on `agario.ffa`
  (`../adapters/legend-mod/README.md` "Families"); the engine's world update reports each applied
  record and removal to the collector only while cell deltas are requested, and a new `ejectSent`
  hook reports the eject requests of the main connection.

## 1.2.2 (2026-12-08, #143)

A fix that changes no guarantee: a `split` is still reported only for new own cells that exactly
one split step explains. No message, field, capability, capability revision, day API, checkpoint or
raw observation (version 1) changed.

- The evidence builder confirms a split when more than one request is pending, if the count proves
  one step: one own cell before and one new cell (a split makes at most one new cell of each cell,
  so two steps of one cell make two or three). The split takes the oldest request and the later
  ones stay pending, so the next update's new cells can be the second split. Before, any second
  pending request made the update incomplete and dropped both, so a quick double split (Legend
  Mod's double-split hotkey sends its two requests 40 ms apart) was never two confirmed splits.
  With more than one own cell before, or more new cells than one step makes, nothing is confirmed,
  as before (evidence.md "splitInteractions", observations.md, conformance `split-overlapping`).
- Days are unchanged. Legend Mod's streams differ from 1.2.1 only in such updates (`trophy-sdk.js`
  E1, re-recorded; D17, J2, J6).

## 1.2.1 (2026-12-08, #143)

A fix that changes no guarantee: the SDK now enforces one capabilities.md already stated. No
message, field, capability, capability revision, day API or checkpoint changed.

- `ownership` promises `owners.complete: true` on every transaction. When the active day requires
  `ownership`, directly or through a capability that requires it (`world.cells`, `combat.eats`,
  `rank.fresh`, `split.confirmed`, `party.ownership`, ...), a transaction whose `owners.complete` is
  not `true` is now incomplete: its frame has `continuity: false` and every unfinished attempt
  restarts (evidence.md "Day messages"). Before, the field was validated and ignored, so an adapter
  breaking the promise could make an omitted local Multibox unit look like an independent player.
  Days that do not require `ownership` are unaffected. The Legend Mod adapter sends complete owners
  whenever ownership is requested; its streams are unchanged (`trophy-sdk.js` E1).

## 1.2.0 (2026-12-08, #143)

Additions only; every 1.0.0 and 1.1.0 adapter and day keeps working unchanged. No message, field,
capability, capability revision, day API or checkpoint changed; the capability registry is the one
of 1.1.0.

- `DailyTrophies.evidenceBuilder(options)`: the raw observation contract, version 1
  (observations.md). An adapter may report raw observations and let the SDK build its canonical
  evidence (subscription, generations, status, streams, lives, transactions, completeness, cells,
  combat, accounting, rank view, split correlation). Game-specific numbers are the adapter's options;
  a request needing one that was not declared is refused. Conformance fixtures:
  `../conformance/observations.json`. Implementing `subscribe` directly stays fully supported.
- `attach` reads the adapter's descriptor once; a missing, malformed or throwing adapter is
  `incompatible` instead of a rejected `attach`. An adapter refusing the day's subscription ends the
  group at once and releases its tracking lease (nothing is written).
- The Legend Mod adapter (still version 3, `supportedMinor` 1) reports observations to the builder;
  its published evidence is identical to before (`trophy-sdk.js` E1).

## 1.1.0 (2026-12-08, #143, formerly #140)

Additions only; every 1.0.0 adapter and day keeps working unchanged.

- `rank.fresh` revision 2: the rank view adds `listed` and the `outside` marker (fresh leaderboard
  of this life, the earning life alive and not among the listed rows; `rank` stays `null`). The SDK
  delivers the two fields only to days requiring revision 2; a revision 1 day sees the 1.0.0 view.
- `defineGroupedDay` accepts `revisions` (a minimum revision above 1 per capability).
- The SDK requests `min(own minor, supportedMinor)` as `contractMinor`, as versioning.md says.
- The Legend Mod adapter (version 3) offers `rank.fresh` revision 2 and `supportedMinor: 1`.

## 1.0.0 (2026-12-08, #143, formerly #140)

First public contract of the portable, engine-neutral SDK.

- One integration point, `TrophySdk.attach(adapter)`, and one evidence ingress, `sink.publish`, with
  generation-bound subscriptions, atomic resubscription, rejection of stale and late messages and
  idempotent close and detach.
- Messages: `status`, `lifecycle` (`life.start`, `life.end`, `reset`, `combat.settled`), `gap` and
  atomic `transaction`s with optional families `world`, `rank`, `combat`, `splitInteractions`,
  `cooperativeMotion`, `consumption` and `board`.
- Capability registry with revisions (`capabilities.json`), negotiation per mode, explicit
  missing-capability diagnostics.
- Grouped day API 3: one machine per day, five-bit completion-candidate mask, per-slot objectives,
  versioned checkpoint envelope, `defineGroupedDay`, `migrateV2`.
- Ledger shared with API 2: awards unique per scope, year, date and slot; atomic checkpoint and
  awards; API 2 records kept and migrated without duplicate awards.
- Browser services separated from the runtime: IndexedDB ledger, Web Locks lease, clock, scheduler,
  notices and HUD models.
- Schemas, conformance cases, a reference fake adapter and two synthetic host models.
- Day message version 1 is structurally the frame of the January 1-3 candidate contract v1.
- Evidence clarifications (no change to a message): remote owner tokens may be per remote cell
  incarnation and then prove only independence from every local life; a split the protocol does not
  confirm is reported only when exactly one request explains the new own cells, otherwise the
  transaction is incomplete; a confirmed split comes first in its transaction.
