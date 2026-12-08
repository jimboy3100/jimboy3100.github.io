# Daily Trophy SDK: getting started

The Daily Trophy SDK turns committed live-game evidence into daily trophies (five slots a day,
slot n = n trophies, 15 a day). It is engine neutral: a mod plugs in through one adapter, and the
same SDK build and the same daily packages run on every mod that implements that adapter. This
file is the tour; the normative specification is [spec/](spec/README.md).

Status: contract 1.1.0, infrastructure only (#140). The publication manifest is empty; no day is
active anywhere.

## Paths

| Path | Part | Engine neutral |
| --- | --- | --- |
| `spec/` | specification: documents, `trophy-sdk.d.ts`, `capabilities.json`, `schemas/` | yes |
| `conformance/` | host-neutral conformance cases and synthetic host stories | yes |
| `src/core/trophy-core.ts` | `DailyTrophies`: negotiation, ingress, the day machine runtime, awards | yes (no DOM) |
| `src/platform/browser/trophy-browser.ts` | `DailyTrophiesBrowser`: IndexedDB ledger, Web Locks lease, clock, scheduler, notices and HUD models | yes (web APIs only) |
| `adapters/legend-mod/legend-mod-adapter.ts` | `createLegendModAdapter`: Legend Mod's translation of its observation hooks | no (the only Legend Mod part) |
| `candidates/01-03-r1/day.ts` | the January 3 portable candidate as a grouped day (not published) | yes |
| `../days/MM-DD/rN/` | the 365 reserved folders where an approved day is published: `01-01/r1/` and `01-02/r1/` (`day.ts`, `description.json`, `banner/`) are | yes |

Every `.ts` is compiled to the committed classic `.js` beside it by
`node developers/tools/build-typescript.js --write` (no modules, no bundler).

## Five-minute tour

A mod attaches once, with its adapter:

```ts
const sdk = DailyTrophies.create(DailyTrophiesBrowser.platform({ resolveDay, onAward, onChange }));
const attachment = await sdk.attach(createLegendModAdapter(observation));
attachment.diagnostics(); // state, missing capabilities, counters, slot progress
await attachment.detach(); // idempotent; nothing about the game changes either way
```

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
reference fake adapter, two intentionally different synthetic host models that must produce
identical evidence, outcomes, checkpoints and awards, the ledger (rollback, retry, duplicates, API 2
migration, corruption), the published January 1 and 2 days and the January 3 candidate (K1-K4,
January 1's `climbs` D12-D16, January 2's doubles D17) and the Legend Mod adapter's offers.
`node developers/tests/live-trophies.js` keeps testing API 2 and runs API 3 days in the game
adapter: the collector idles while another tab tracks and takes over at the next spawn (G9-G12),
and each published day loads only on its UTC date (J, fake clock).

## What is not done here

Real protocol captures, browser performance measurements (p50/p95/p99 cost, allocations, queue
pressure, frame time on low-end machines, Full Map, Multibox, Party and bursts) and a Delta Mod
adapter need a browser, live servers or Delta's source; they are listed as outstanding in #140.
Nothing claims drop-in Delta compatibility before a Delta adapter is certified.
