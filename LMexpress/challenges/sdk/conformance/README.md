# Conformance

Host-neutral fixtures that every SDK build and every adapter translation must satisfy. They contain
synthetic evidence only and no daily rule; the probe day they use is test-only and never published.

| File | What |
| --- | --- |
| `cases.json` | ingress, negotiation, lifecycle and delivery cases for the reference fake adapter (schema `../spec/schemas/conformance-case.schema.json`) |
| `stories.json` | host-neutral gameplay stories rendered by two intentionally different synthetic host models |
| `observations.json` | the raw observation contract (`../spec/observations.md`): observations reported to `DailyTrophies.evidenceBuilder` and the exact canonical messages each case must give |

Runner: `node developers/tests/trophy-sdk.js` (seconds, no browser).

## cases.json

The reference fake adapter publishes each case's messages through one sink after the SDK activated
the probe day. Defaults (a case sets only what differs):

- the first status: `session 's', scope 'u', mode 'm', eligible true, reason ''`; later `status`
  messages inherit the previous one;
- offers: `lifecycle`, `world.mass`, `consumption.own`, `rank.listed`, `source.agario.live`, revision 1,
  mode `m` (`offers` and `unavailable` replace them);
- a transaction: `source 'world', session 's', scope 'u', server 'srv', connection 1, epoch 1,
  stream 'st1', life 'l1', owners { local 'l1', units [], complete false }, complete true,
  spawnConfirmed false, time null, world { mass 100, count 1 }, consumption []`, packet counting up;
- `generation`, `seq` and `at` (+40 ms) are filled in order; `@seq: "repeat" | "skip"`,
  `@generation: "previous" | "unknown"` and `@omit: [fields]` break them on purpose; `repeat: n`
  publishes the message n times synchronously (no delivery in between);
- directives: `@detach` (detach the attachment), `@unpublished` (no day is published).

The probe day (test-only) requires `probeDay.requires` (or a case's `requires`), counts durable food
eats in eligible continuous frames (`food`), durable cell eats (`cells`) and the food streak of the
current continuity segment. Its mask: slot 1 when food >= 3, slot 2 when food >= 5, slot 3 when the
streak reaches 4, slot 4 when cells >= 1. `expect.delivered` lists the day messages it received:
`frame:<food after it>` or `boundary:<reason>`; `expect.awards` the committed award slots;
`expect.missing` the negotiation gaps as `id:reason`.

## stories.json

Two synthetic host models (`developers/tests/trophy-sdk.ts`): model A keeps numeric wire ids in a cell
table and calls hook functions per eat (like a callback engine); model B keeps string ids and a
per-tick event log (like an event-sourced engine). Each has its own adapter, which reports raw
observations to the one evidence builder of the core in its own way (A reports a death as an update
with no own cell, B as losses without a world observation); neither builds a canonical message. The same SDK build and the same day artifacts must produce identical day
messages, checkpoints and awards for every story. This proves the portability of the SDK and of the
days across hosts; it does not certify any real mod's evidence (`../spec/adapter.md`
"Certification").

## observations.json

Each case creates one evidence builder (the file's `session`, `options` and `status`; a case's
`options` replace them, `null` removes one), subscribes generation `g` with the case's capabilities
and reports its steps; the published messages must equal `expect` exactly (generation, seq, at, every
field), be frozen and valid against the evidence schema. The clock starts at 1000 and advances 40 ms per
step; a headed observation gets `t` = the clock and `connection 1, epoch 1, life 1, packet 0` for what
it omits; `split.sent` gets `t` = the clock. Directives: `@status`, `@flush`, `@clock`, `@repeat`.
`throws`: `subscribe` must throw that message. The expected messages were recorded from the builder
(`trophy-sdk.js --record-observations`) and reviewed case by case against `../spec/observations.md`.

## What else the runner checks

Engine-neutral compilation of the core and the days (ES2022 library only, no DOM, no mod
declarations), the schemas against `capabilities.json`, the fixtures and generated messages, the
ledger (atomic award plus checkpoint, rollback and retry, conflict, duplicates, corrupt records,
API 2 records and awards kept, API 2 migration without duplicate awards, a checkpoint the day cannot
restore), machine faults and restarts from the last checkpoint, midnight, scope changes, the tab
lease, detach idempotence, the January 1-3 grouped days (January 1 and 2 published, January 3 a
candidate: registration, their negotiation against the Legend Mod descriptor, a run through the SDK
with complete synthetic evidence, the published manifest and descriptions) and the Legend Mod
adapter's offers and translation, including its detail records (every published message validated
against the evidence schema).

A case may also set `requires` (the probe day's requirements), `status` (the first status) and
`unavailable` (the adapter's declared gaps).
