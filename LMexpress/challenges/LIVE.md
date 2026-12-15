# Live daily trophies: external package API v2

Status (#143, #223, #238): `manifest.json` lists the whole calendar, January 1 to 31 (`days/01-DD/rN/`,
revision 5 for January 7, 8, 10, 11 and 14, revision 4 for January 12, 15, 17, 24, 25, 28, 30 and 31, revision 3 for January 1, 2, 5, 6, 9, 13,
16, 19, 20, 21, 22 and 23, revision 2 for January 3, 4, 18, 26 and 27, revision 1 for January 29. The latest revision of every category
but 3, 4 and 29 is #238's (INVENTORY.md R-ATTEMPT: the running attempts shown after the durable rows, SDK contract 1.12.0
`attempt`; January 13 r3 also DC-C04, the same qualifying units keep their hold); the revisions before it are the #223 dt-burst
review (R-BURST), the settled-stall review (R-MODES, R-STALL, R7-2, R8-2, R10-2, R11-1, R14-2, R24-2, R25-2 to R31-2) and the
reachability reviews (R1-1 to R10-1, R15-1 to R24-1, R25-R31); all grouped days of the Daily Trophy SDK (API 3,
`sdk/`). January 1 and 2 were published with the owner's approval of 2026-12-08, the other 29 days
with the approval of 2026-12-12 after their automated certification (INVENTORY.md "Certification": an
offline browser run of every staged package, the Practice engine's reachability estimates and the
cross-calendar balance check). Certification of the Legend Mod adapter's offers on official captures is
still pending (`sdk/adapters/legend-mod/README.md`). January 6 (Clan Warfare, #221) counts only for
players who turn its reports on (`clanTrophyReports`, Settings > Gameplay > Team and clan). No version 2 day is published. Each day's package
(rules, thresholds, tests, texts, banner) is authored separately and published only after owner
approval.

Live trophies are a passive observer of real Agar.io games. Nothing here changes gameplay, input,
physics, networking, drawing, matchmaking, the official wallet or any existing reward
(`modules/economy/challenges.ts`, quests, potions, leagues and Expanding Land stay independent).
This supersedes the Practice-only assumption of [README.md](README.md) for live trophies; version 1
(Practice scenarios, `LMChallengeSDK.play`) is unchanged, and neither version runs the other's code.

## Files

| Path | Owner | What |
| --- | --- | --- |
| `core/live-api.d.ts` | this API | the exact declarations a package is checked against (no engine types) |
| `core/live.ts` | runtime | `LMLiveTrophies`: registration, evaluator runtime over the shared ledger |
| `core/live-game.ts` | game adapter | Legend Mod only: the evidence collector (`window._lmLive`), eligibility, scope, its capability offers, the unlock notices (no progress on the game screen: the profile window shows it, owner 2026-12-12) |
| `sdk/src/core/trophy-core.ts` | Daily Trophy SDK | engine-neutral calendar, ledger keys, totals, capability negotiation ([sdk/](sdk/README.md)) |
| `sdk/src/platform/browser/trophy-browser.ts` | Daily Trophy SDK | browser services: IndexedDB ledger, Web Locks lease, clock, scheduler, notices and HUD models |
| `sdk/adapters/legend-mod/legend-mod-adapter.ts` | game adapter | Legend Mod's offers (API 2 and API 3) and the translation of the collector's records into the SDK's canonical evidence ([README](sdk/adapters/legend-mod/README.md)) |
| `core/sdk.ts` | metadata | `readCalendar`, `readDay` (version 1, 2 and 3 descriptions), `metadataTransport` |
| `days/MM-DD/rN/live.ts` + `live.js` | each day | one package: five evaluators |
| `days/MM-DD/rN/description.json` | each day | `apiVersion: 2`, the five trials (title, instructions, trophies = slot) |
| `days/MM-DD/rN/banner/` | each day | unchanged banner contract ([days/README.md](days/README.md)) |
| `developers/tests/live-trophies.ts` | tests | runtime, ledger and collector checks; API 3 tab takeover (G9-G12) and the published days on a fake clock (J); the package harness |
| `developers/tests/trophy-sdk.ts` | tests | SDK conformance (API 3): cases, two host models, ledger, the January 1-3 days, adapter ([sdk/conformance](sdk/conformance/README.md)) |

## A day package

`days/MM-DD/rN/live.ts`, compiled like every classic script (register it in
`developers/typescript.sources.json`, `developers/tests/fixtures/generated.json` output and input,
`developers/tsconfig.check.json`, `.gitattributes`; `node developers/tools/build-typescript.js --write`).
It is type checked against `core/live-api.d.ts` only. Module evaluation does exactly one thing:
`LMLiveTrophies.register(...)`. No timers, listeners, DOM, network, storage, globals, randomness or
wall clock, at evaluation or later. The shape (an example for documentation, not a package):

```ts
declare const LMLiveTrophies: LmLiveAuthoringApiV2;
(function () {
    'use strict';
    interface Count { readonly n: number }
    const slot1 = LMLiveTrophies.evaluator<Count>({
        initial: () => ({ n: 0 }),
        restore: cp => ({ n: typeof (cp.data as { n?: unknown }).n === 'number' ? (cp.data as { n: number }).n : 0 }),
        reduce: (s, ev) => ev.kind === 'eat' && ev.target === 'food' ? { state: { n: s.n + 1 }, completed: s.n + 1 >= 100 } : { state: s, completed: false },
        progress: s => [{ id: 'food', label: 'Food eaten', current: s.n, target: 100, done: s.n >= 100 }],
        checkpoint: s => ({ n: s.n })
    });
    /* ... four more, each written for its own objective ... */
    LMLiveTrophies.register({
        apiVersion: 2, date: 'MM-DD', revision: 1, checkpointSchema: 1,
        requiredCapabilities: ['evidence.eat', 'source.agario.ffa'],
        create: slot => [slot1, slot2, slot3, slot4, slot5][slot - 1]!
    });
})();
```

`register` is accepted only while the runtime loads that date and revision; `requiredCapabilities`
is sorted, unique and equal to `description.json` `capabilities`. Slot n awards exactly n trophies
(15 per day); a package can change neither the reward, the date, the account nor storage.

## Evaluator semantics

- `initial()`: no progress. `restore(checkpoint)`: `{ revision, schema, data }` as stored; migrate an
  older revision or schema here, or return `initial()` on purpose. A throw disables the slot for this
  session and leaves the stored checkpoint untouched.
- `reduce(state, evidence)`: synchronous and deterministic; returns `{ state, completed }`. Never mutate
  `state` or `evidence` (evidence is frozen). `completed: true` is an award candidate: the runtime
  awards it (engine-owned), stores it once and stops calling that slot.
- `checkpoint(state)`: the durable part only, JSON, at most 4096 characters. At every continuity
  break (`life.end`, `gap`) the runtime replaces the state with `restore(checkpoint(state))`, so a
  running streak or this life's counters never survive a death, disconnect, server change, gap,
  reload or assistance. Already validated cumulative counters and completed stages do.
- `progress(state)`: at most 8 lines `{ id, label, current, target, done }` (`id`
  `/^[a-z0-9][a-z0-9_-]{0,31}$/`, `label` 1-80 characters of plain text, `0 <= current`,
  `0 < target <= 1e9`). The generic HUD shows them as given; a `done` id is stored as a completed
  stage. No percentages are invented.
- Failures are isolated per slot: a throw, an invalid step, progress or checkpoint, one call over
  50 ms or more than 250 ms per 1000 calls disables that slot for the session (shown as not
  available); the other slots and the game go on.

## Evidence

Delivered in `seq` order (1, 2, ... per tracking session, `session` a random id that a reload never
reuses). Every record has `t` (monotonic ms, `performance.now`), `conn` (connection generation),
`life` (life id, 0 outside a life), `epoch` (world epoch) and `packet` (committed update ordinal,
0 when not from one). Mass is always `floor(r * r / 100)` of the radius the server last sent
(`targetSize`), never the interpolated drawing size; a value that is not a radius becomes a
`gap: invalid` instead.

| kind | fields | meaning |
| --- | --- | --- |
| `life.start` | `joined` | a confirmed spawn of the main player; `joined`: tracking began during the life |
| `world` | `mass`, `cells`, `dt`, `fed` | one committed update while alive and eligible; `dt`: eligible ms since the previous one of this life (0 at the start and after a gap); `fed`: an own multibox unit was eaten in this life |
| `eat` | `target`, `id`, `mass`, `eater` | an own cell consumed `food`, a `virus`, `ejected` mass, another player's `cell` or an `ownUnit` cell |
| `loss` | `by`, `id`, `mass` | an own cell was consumed by a `cell`, a `virus`, an `ownUnit` or an `unknown` eater; not a death by itself |
| `merge` | `id`, `mass`, `eater` | an own cell consumed another own cell |
| `own.added` / `own.removed` | `id`, `mass` | own cells that appeared or left without an eat record; cause unknown (not a split, pop or merge) |
| `rank` | `rank`, `listed` | the own row of a committed leaderboard packet: `1..listed`, or 0 = confirmed outside the listed top; rank 0 with `listed` 0 (#238 DC-R08): a committed board with no rows, or the own row past them, after a listed one of the life: no rank is known, the last one ends (once per change; never outside) |
| `rank.time` | `ms`, `worst` | time between two listed rank observations of one life with no gap and a fresh world at both ends; compare `worst` with the threshold (top 1 time is also top 3 and top 10 time) |
| `gap` | `reason` | `stall`, `fault`, `overflow`, `invalid`, `clock`: continuity broken |
| `life.end` | `cause`, `mass` | `death`, `disconnect`, `reset`, `ineligible`, `rollover`, `stop`; once per life, after its other evidence |

Order inside one update: its eats, losses and merges in packet order, then `own.removed` /
`own.added`, then `world`; when the update ended the life, its losses come first and then
`life.end: death` (no `world`). A failed or malformed update publishes nothing of it, only
`gap: fault`. A consumed cell is never a killed player, an own cell count increase is never a
split, and unknown is never "outside the top". No rank, mass or time is inferred from the DOM,
nicknames, ghosts, animation or Practice.

## Capabilities

| Capability | Agar.io FFA (P1) | Experimental, Teams, other servers, Practice, replay |
| --- | --- | --- |
| `source.agario.ffa`, `evidence.life`, `evidence.world`, `evidence.eat`, `evidence.loss`, `evidence.merge`, `evidence.cells`, `evidence.rank` | supported | not supported (not tracked) |

Not offered (a day needing them cannot be written yet): successful splits, ejections or virus pops
(the client sees only the intent, `splitSent`), kills of whole players, positions and movement,
secondary multibox units. Experimental needs captured protocol tests first. A day whose
`capabilities` include an unknown ID is never activated and the player is told it needs a newer version.

## Eligibility, ownership and identity

- Only the main connection (P1) of an official Agar.io FFA server. Full Map tiles, spectators and
  multibox units are other connections and never evidence; during TAB, P1 stays the source. A P1 cell
  eating an own unit's cell is `eat: ownUnit` and marks the life `fed`; a unit eating P1 is `loss: ownUnit`.
- Not counted: Practice, replays, private and other servers, Teams/other modes, spectate, autoplay
  and bots. Assistance ends the life as `ineligible` at once; progress already earned stays.
  Settings are never changed to enforce eligibility.
- Scope: `agario:<uid>` for a logged-in Agar.io account, else `local` (this browser profile). An
  account change or logout ends tracking; the next spawn starts the new scope. Scopes never merge.
- Tabs: one tracking tab per scope (Web Locks lease, released by the browser when the tab closes or
  crashes); the other tab is told and does not track. Without Web Locks, the ledger's write counter
  stops the second writer (`conflict`) and nothing is double counted. A tab that does not track has
  no collector installed (`window._lmLive` unset: the world update and the leaderboard pay one
  property check), for API 2 and API 3 alike (an API 3 attachment in `otherTab` or `conflict` is
  detached at once). Its next spawn activates again: it takes over once the other tab has closed or
  crashed, starting from the newest stored record, never from its own stale progress.

## Clocks and dates

The day is the actual UTC date (`MM-DD`) for ledger identity. The monthly manifest maps it to the reusable package `01-DD` (31 categories; short months skip nonexistent dates, leap-day uses category 29). Activation happens at a spawn;
the day ends at the first committed update at or after UTC midnight (`life.end: rollover`,
tracking stops; that update is not counted). A day whose five trials are all awarded requests nothing (no world
transaction): the begin of each update still checks the date (#238 DC-C02, `dayGoes` in `core/live-game.ts`, the
same owner as the commit; no timer), and on a competition day the readiness checks the date before the demand, so a
finished day ends at midnight too. While the player is still in the game the new day's category
then activates at once, without a respawn (#223): its first life is a joined one, so nothing before midnight
counts for it (February, leap days and 30-day months use the same UTC date; live-trophies.js G4r, DC-C02,
trophy-sdk.js B1-8). A wall clock that goes back by more than 2 s
ends tracking (`gap: clock`). Durations use `performance.now` only: an update interval counts when
it is at most 6 times the connection's measured update interval (250 ms to 1 s); a longer one is a
`gap: stall` and counts 0. A stall is a late update, none lost: it does not end an unassisted
(`assistance.none`) life by itself (#238 DC-C01); the helper audit runs through it and is checked again at the
stall, and whether the stalled stretch was delivered whole is the SDK's settlement (`combat.accounting`).
Nothing is extrapolated, nothing is credited across midnight, nothing
is awarded from replays. The client clock and storage can be edited: these are local Legend Mod
trophies, not server-authoritative or cheat-proof, and a client cannot prove opponents are humans.

## Ledger

IndexedDB database `lmLiveTrophies`: `days` (one record per scope, year and date: five slots'
checkpoints, revision, schema and completed stages, a write counter) and `awards` (id
`scope|year|MM-DD|slot`; the revision is metadata). One transaction writes the record and inserts
new awards; an award already stored is kept, so retries and duplicate candidates never add. Totals
come from the unique awards (`LMLiveTrophies.totals`): at most 15 per day, 465 per 31-day month, 5475 per ordinary year or 5490 per leap year and scope. Progress is saved at life ends and gaps, otherwise at most every 5 s;
a crash loses at most that, never an award that was shown (an award is shown only after its write).
A failed write shows "not saved yet" and retries (2 s, 4 s, ... up to 60 s); a corrupt record stops
tracking without touching it. Nothing is sent over the network.

The Profile shows these totals (#223 B6): opening the profile stats (the profile picture) adds one
Daily Challenges entry (`engine/core/stats/history-badges.ts`, `LMLiveGame.profile`) with the current
scope's trials today (of 5) and trophies (of 15), this month, this UTC year and all time. It opens the
Daily Challenges window (Today, Calendar, Collection, History; `LMLiveGame.daily`). Only then are
`core/live-game.js` and the SDK core and browser services loaded and the ledger read, page by page
(the browser store's `page`, at most 40 pages of 250 for the totals, 20 per History page), and only
today's description is read; nothing is written. Totals are cached per scope for a minute and dropped by
an award; a result is shown only while its scope is still the current one. Without the runtime or
IndexedDB the entry says "Not available" and the next open tries again. It is separate from the
official trophy wallet. The older profile badges are erased (owner order 2026-12-15): their store
`lmBadges` is deleted at start and nothing shows them.

Each badge is its category's emblem (the day of the month, 1-31: a small line drawing of that January
theme, such as the spiked cell of Virus Warfare or the stopwatch of Against the Clock) in the ring of its
trial's tier (bronze, silver, gold, platinum, ruby) with the tier mark; a locked badge is the same emblem,
dimmed, in a dashed ring. The 31 emblems are one SVG sprite of symbols in `core/live-game.ts` (about
8 KB, drawn in `currentColor`), put into the page the first time a badge is drawn and reused by every
badge and unlock notice after it: no image is requested.

An award is announced only after its write committed (`awarded`, the SDK's `onAward`): the awards of one
commit in one toast (Notification centre category `achievements`, named by `lmCategory`), each award id
once per page, never one of another scope or made more than 2 minutes before; with all five done the
toast adds "Day complete". Reopening, reconnecting, another tab and the profile only read the ledger.

## Activation and cost

`engine/core/loader/feature-loaders.ts` loads `core/live-game.js` at the main player's first spawn on
an Agar.io server or the official Expanding Land server (contract 1.10.0, `sdk/adapters/legend-mod/README.md`
"Expanding Land"; an Agar.io day says nothing there). It reads `manifest.json` and today's `description.json` once per UTC day
(metadata transport: 64 KiB, cancelled after 15 s); an unpublished day stops there. A published
version 2 day loads `core/live.js` and the day's `live.js` through `_lmLoader.load`, opens the
ledger, takes the lease and installs `window._lmLive`. Before the runtime it loads the Daily Trophy
SDK core and browser services (`sdk/src/`) and Legend Mod's adapter (`sdk/adapters/legend-mod/`),
which hold the calendar, the capability negotiation (the day's `capabilities` against the
collector's offers for `agario.ffa`), the ledger, the lease, the clock and the notice and HUD
models. A version 3 (grouped) day is negotiated with the adapter's offers before its package loads
and then runs in the SDK (`DailyTrophies.create(platform).attach(adapter)`, `sdk/spec/`): the same
collector records reach it through the adapter; `core/live.js` is not loaded. When the day requests
cells, combat, splits or ranks, the collector also sends the adapter detail records of the same
update (own cell incarnations, eat roles, Multibox units, P1 split sends; adapter README "Detail
records"). While no day is tracked, the world update and
the leaderboard pay one property check each. While one is, the work per update is proportional to
the own cells and the eat records (at most 256 staged per update, counted by what an eat stages: another player's
ordinary eat stages nothing and fails nothing, #251 DC-P04), evaluation runs later in 4 ms
slices from a queue of at most 1024 records (an overflow becomes one `gap`), an open Today view is told of a
change at most every 500 ms (no game-screen HUD since 2026-12-12), and storage is asynchronous. Collector errors never reach the parser.

### Readiness and the first life (#238 DC-V01)

The spawn never waits for any of this (LM-R01): activation runs after the spawn that started it, so the life
running when tracking begins is a joined one (`life.start` `joined`, no confirmed spawn). That is the first
life after a reload, after the first spawn of a UTC day, after a transient load failure and after a midnight
rollover in the game. Its evidence counts from then on, but trials that need a whole life from its spawn
(Pure Skill's `assistance.none`, `spawnConfirmed` rules) start only at the next spawn; nothing before tracking
began is ever invented. The next spawn of the main player is a confirmed one (on its first frame). A failed
activation (`loadFailed`: a script of the SDK, adapter or package did not load) tracks nothing and is tried again
through the same loader at the first spawn at least 5 minutes later; the spawns in between load nothing and wait
for nothing (live-trophies.js G13, DC-V01). The same holds for a transient failure inside the SDK's activation
(#251 DC-P01, DC-P02: the day package's download, the ledger's open or read, the lease request), after which no
day runs in the attachment: the first spawn at least 5 minutes after it attaches again through the same loader (the
old attachment detached first, one at a time); a package that did not register, missing capabilities, a corrupt
record, another tab and a day machine's fault are not retried. Until then Today names the state (DC-P03:
`faulted`, `storage`; never a counting slot) (live-trophies.js DC-P01, DC-P02). While such a state holds today and
no day runs, Today offers no trial as next (each unfinished one is held), and the state wins over a gameplay notice
(mode, source...) for that scope and date only; an open window reads Today again when the state starts or ends
(#251 DC-251-R01, R03). The retry's teardown is generation-checked: a `stop()`, an account or stage change or another
rollover during it ends its continuation, and any activation waits (at most 10 s) until the old attachment's stop
released its lease, so two attachments never hold the scope's lease at once (DC-251-R02). That stop includes the
old attachment's initial activation: its `detach()` settles only after a lease request, ledger open or read still
pending then has completed and its lease is released, and a stale attachment's detach is waited for too (DC-251-R05).
A stop that outlives the 10 s is this page's own lease, never another tab: the new activation then fails closed as
`storage` (nothing counts, the game goes on) and activates again by itself once that lease is released, only if
nothing else happened meanwhile (generation-checked; its first life is a joined one) (live-trophies.js DC-251-R05a-f,
trophy-sdk.js DC-251-R05). That host state is no attachment's, so an open Daily Challenges window (Today, a challenge's
page) reads Today again when it starts and when the retirement settles and the reason it replaced is back (one notice
per reason; DC-251-R06). An awaited `LMLiveGame.stop()` settles only once every stop still running has settled (its
final write done, its lease released), however many stops joined; the collector's own teardown never waits for it
(DC-251-R07). A cloud sync adds no award of a scope and day whose attachment is still stopping; the held awards are
added by one sync once every stop settled (DC-251-R08, with #238 DC-R04) (live-trophies.js DC-251-R06, R07, CS14).
Each held day is released on its own: when its stop settles, one sync adds it even while the next day activates or is
tracked (UTC midnight with a new life); the tracked or still stopping days stay held, and with only those left no read
is scheduled (DC-251-R09, live-trophies.js CS15, CS15b).
The engine announces a spawn once per life (`spawnAcked`, one
`_lmLife` step), and a spawn during an activation in progress starts nothing new (one activation at a time).
The profile's Daily Challenges window says it (#238 review): while this page tracks the day and the running life
is a joined one (`LMLiveGame.live().joined`, `today().joined`), Today shows a note that trials needing a whole
life count from the next spawn; the note goes at the next confirmed spawn. There is still no game-screen
indication (owner's decision of 2026-12-12). The Details page of today's tracked category shows the live
counters of each unfinished trial and updates them in place (DC-R05; another day, another scope or a
historical page shows none). No prewarming: loading before the spawn would put the activation on the Play path.

In Teams and Battle Royale the competition life also ends where a Multibox unit plays (#238 DC-R03): no
competition frame is sent while a unit plays or for a minute after it, and the frames after a unit played
during the life name a new joined competition life, so mass gained in the unit's stretch never counts for a
single-life trial (live-trophies.js DC-R03).

## Testing a package

`node developers/tests/live-trophies.js` runs the runtime, ledger and collector checks with a fake
test-only package (`developers/tests/fixtures/live-day-fixture.ts`, never published). An external
package is run against synthetic evidence (a JSON array of records without `seq` and `session`):

```sh
node developers/tests/live-trophies.js --package <path>/live.js --date MM-DD --revision 1 --evidence <path>/evidence.json
```

It prints the five slots' progress, the awards and the stored record. A package's own tests should
cover the known solutions, near misses, every continuity break it relies on, restore from each
schema it ever wrote, and that nothing is awarded twice.

### Staging (live play, no production trophies)

A grouped (API 3) package that is not in the manifest, or a published one on another date, is tried in live
play from the developer console of the game page:

```js
LMLiveGame.stage('01-06', 1)   // the next spawn tracks days/01-06/r1 today
LMLiveGame.stage(null)         // ends it (a reload ends it too)
```

The page then tracks that package with the same collector, adapter, SDK and sources (the clan relay of
`observe.clan-ffa` included) in place of today's published day. `manifest.json` is neither changed nor read for
it, the ledger is the separate IndexedDB database `lmLiveTrophiesStaging` (the Profile and the production
`lmLiveTrophies` are untouched), and an award shows no toast: it is no production trophy. Its progress is shown neither on the game screen nor in the
profile. A malformed date or revision is refused (`false`). Nothing exposes it in the menus.

## Publication

Add `{ "date": "MM-DD", "revision": N }` to `manifest.json` only after owner approval, with
`description.json` (`apiVersion: 2`), `live.js`, the banner and the package tests. A grouped day
(API 3) has `description.json` with `apiVersion: 3` and the capability ids its package requires, and
`day.ts` with its generated `day.js` registered in `developers/typescript.sources.json`
(`sdk/spec/authoring.md` "Publication"). Publish a new revision (`rN+1`) rather than changing a
released one; completed slots and their awards are kept across revisions and years. A revision
published while its date is live keeps that day enabled: the stored progress of the older revision
reaches the new grouped day's `create` (with `defineGroupedDay`: `hooks.migrate`, or the initial
state when the day declares none), and only a checkpoint of a newer revision than the one served is
refused (`faulted` for the session, the record kept); `sdk/spec/authoring.md` "Publication".
`live-trophies.js` J checks every published day on a fake clock: it loads and negotiates only on its
UTC date, and a date without a day reads the manifest once and loads nothing else.

A manifest entry may carry `summary`, the category's player-facing introduction (#234): plain text
of at most 600 characters, shown below the title in the Daily Challenges window and on the banner page,
the technical `introduction` of `description.json` staying in Details. It is presentation only: no day
or evaluator reads it, it changes no revision, and a missing or invalid one is left out without
refusing the day (`trophy-sdk.js` K4e, `live-trophies.js` S5b, P13c, P19b).
