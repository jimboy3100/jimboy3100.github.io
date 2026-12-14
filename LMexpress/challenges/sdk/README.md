# Daily Trophy SDK: getting started

The Daily Trophy SDK turns committed live-game evidence into daily trophies (five slots a day,
slot n = n trophies, 15 a day). It is engine neutral: a mod plugs in through one adapter, and the
same SDK build and the same daily packages run on every mod that implements that adapter. This
file is the tour; the normative specification is [spec/](spec/README.md).

Status: contract 1.12.0 (#143; #238: 1.12.0 the optional authoring hook `attempt`, display rows of the running attempt; #221: 1.4.0 `observe.clan-ffa`; #223: 1.5.0 `observe.mode-competition` and `source.agario.party-local`, 1.6.0 `observe.dyinglight`, 1.7.0 `observe.strategy-local`, 1.8.0 `assistance.none`, 1.9.0 `source.agario.experimental`, 1.10.0 `source.expandingland.live`, 1.11.0 revision 2 of `observe.source` and `observe.input`, 1.11.1 the migration of an older day revision's checkpoint). The publication manifest (`../manifest.json`) lists January 1 and 2
(`../days/01-01/r1/`, `../days/01-02/r1/`, published with the owner's approval of 2026-12-08, before
the Legend Mod adapter's certification on official captures); January 3 is a candidate only
(`candidates/01-03-r1/`, not published); January 6 (Clan Warfare, `../days/01-06/r1/`) is staged
in its date folder, not published until its thresholds are calibrated in real clan play.

## Paths

| Path | Part | Engine neutral |
| --- | --- | --- |
| `spec/` | specification: documents, `trophy-sdk.d.ts`, `capabilities.json`, `schemas/` | yes |
| `conformance/` | host-neutral conformance cases, raw observation cases and synthetic host stories | yes |
| `src/core/trophy-core.ts` | `DailyTrophies`: negotiation, the evidence builder, ingress, the day machine runtime, awards | yes (no DOM) |
| `src/platform/browser/trophy-browser.ts` | `DailyTrophiesBrowser`: IndexedDB ledger, Web Locks lease, clock, scheduler, notices and HUD models | yes (web APIs only) |
| `adapters/legend-mod/legend-mod-adapter.ts` | `createLegendModAdapter`: Legend Mod's offers, Agar.io's numbers and the translation of its collector's records into raw observations | no (the only Legend Mod part) |
| `candidates/01-03-r1/day.ts` | the January 3 portable candidate as a grouped day (not published) | yes |
| `../days/MM-DD/rN/` | the 31 monthly categories (stable IDs 01-01 through 01-31) where an approved day is published: `01-01/r1/` and `01-02/r1/` (`day.ts`, `description.json`, `banner/`) are | yes |

Every `.ts` is compiled to the committed classic `.js` beside it by
`node developers/tools/build-typescript.js --write` (no modules, no bundler).

## Adapters: what a mod provides, what the core derives

A mod attaches one `TrophyGameEvidenceAdapter`. It can build the canonical evidence itself
([spec/adapter.md](spec/adapter.md)), or report raw observations to the core's evidence builder
([spec/observations.md](spec/observations.md)) and attach `builder.adapter`:

| The adapter provides | The core derives |
| --- | --- |
| its descriptor: offers per mode and the reasons for what it cannot prove | subscriptions, generations, `seq`, `at` |
| its numbers: most own cells per update, split and pop windows, rank freshness | status messages and new streams at every change |
| the status: account scope, mode, eligibility and why not | streams, lives, resets, gaps, `life.start` / `life.end` order |
| life start (spawn or joined) and end with its cause, gaps with their reason, connection and world changes | one atomic transaction per committed update: staging, bounds, overflow and missing-detail gaps |
| per committed update: consumption records, own cells with masses, other local lives, uncertainty (`remoteUnproven`, `unexplained`) | own-cell incarnation tokens, births, owners |
| eats with the victim's and eater's roles and masses | combat records, remote owner tokens, unknown losses, accounting segments |
| leaderboard own row and credited interval | board transactions, the fresh rank view (listed, outside, epoch) |
| split requests sent (intent only) | split confirmation only for exactly one proven split step and no pop (one request, or one own cell before and one new cell), else incomplete |

The Legend Mod adapter reports observations; its evidence streams are identical to its own former
implementation (`trophy-sdk.js` E1) except where contract 1.2.2 now proves a split step of
overlapping requests. A Delta Mod adapter would provide the left column from Delta's
own hooks.

## Five-minute tour

A mod attaches once, with its adapter:

```ts
const sdk = DailyTrophies.create(DailyTrophiesBrowser.platform({ resolveDay, onAward, onChange }));
const attachment = await sdk.attach(createLegendModAdapter(observation).adapter);
attachment.diagnostics(); // state, missing capabilities, counters, slot progress
await attachment.detach(); // idempotent; nothing about the game changes either way
```

`attach` is the only call a host makes. A host without an adapter never calls it, and nothing of the
SDK runs; an adapter that is missing, malformed, throwing or refusing its subscription leaves the
attachment `incompatible`: no task, no lease, no write, no award (`trophy-sdk.js` Z1-Z4). In Legend
Mod a missing adapter script leaves the day untracked without a collector (`live-trophies.js` G13).

The SDK subscribes to status and lifecycle at once (available before any day is active). When the
status says the player is eligible, the SDK resolves today's published day, negotiates its required
capabilities against the adapter's offers for the current mode, takes the tracking lease, opens the
ledger and atomically resubscribes with the day's requirements (a new generation; messages of the
old one are rejected). A day that needs evidence the adapter cannot prove is `unavailable`, and
`diagnostics().missing` names every missing capability and why.

A day package registers one grouped day:

```ts
DailyTrophies.registerDay(DailyTrophies.authoring.defineGroupedDay({
    date: 'MM-DD', revision: 1, schema: 1, capabilities: ['lifecycle', 'world.mass'],
    create: initial => new MyMachine(initial), restore: restoreProgress,
    project: frame => frame, objectives: (progress, slot) => rows(progress, slot)
}));
```

It sees only `TrophyDayMessage`s and returns a five-bit completion-candidate mask. The SDK writes
new awards and the checkpoint in one ledger transaction and announces an award only after it
committed. See [spec/authoring.md](spec/authoring.md).

## Testing

```sh
node developers/tests/trophy-sdk.js
```

runs, in seconds, without a browser: the engine-neutrality compile of core and days (ES2022 library
only), the schemas against the registry and the fixtures, every conformance case through the
reference fake adapter, the raw observation cases through the evidence builder, two intentionally
different synthetic host models reporting through it that must produce identical outcomes,
checkpoints and awards, an adapter missing or broken (Z1-Z4), the ledger (rollback, retry, duplicates, API 2
migration, corruption), the published January 1 and 2 days and the January 3 candidate (K1-K4,
January 1's `climbs` D12-D16, January 2's doubles D17), the Legend Mod adapter's offers and E1:
its evidence streams and SDK results against the golden recorded from its implementation before the
evidence builder (`developers/tests/fixtures/trophy-adapter-golden.json`).
`node developers/tests/live-trophies.js` keeps testing API 2 and runs API 3 days in the game
adapter: the collector idles while another tab tracks and takes over at the next spawn (G9-G12),
and each published day loads only on its UTC date (J, fake clock).

## What is not done here

Real protocol captures, browser performance measurements (p50/p95/p99 cost, allocations, queue
pressure, frame time on low-end machines, Full Map, Multibox, Party and bursts) and a Delta Mod
adapter need a browser, live servers or Delta's source; they are listed as outstanding in #143.
Nothing claims drop-in Delta compatibility before a Delta adapter is certified.
