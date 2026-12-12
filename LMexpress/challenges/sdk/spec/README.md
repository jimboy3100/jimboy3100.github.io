# Daily Trophy SDK specification, contract 1.10.0

Status: normative for contract 1.10.0 (#143; #221 and #223 additions, sdk/spec/CHANGELOG.md). The publication manifest (`../../manifest.json`)
lists January 1 and 2 (`../../days/01-01/r1/`, `../../days/01-02/r1/`), published with the owner's
approval of 2026-12-08 (January 3 is a candidate only, `../candidates/01-03-r1/`); the certification of the Legend Mod adapter's offers on official captures
(`adapter.md` "Certification") is pending.

This folder is the public specification. It is written so that a contributor can implement a game
adapter or a daily package without reading any runtime source. The runtime (`../src/`) implements
it; where the two disagree, this specification wins and the runtime is a defect. Comments in source
files are not part of the specification.

The key words MUST, MUST NOT, SHOULD and MAY have their usual normative meaning.

## Documents

| Document | Read it to |
| --- | --- |
| [Getting started](../README.md) | see the parts, the paths and a five-minute tour |
| [Adapter contract](adapter.md) | implement `TrophyGameEvidenceAdapter` for a mod (Legend Mod, Delta Mod, ...) |
| [Raw observations](observations.md) | report a mod's raw observations to the SDK's evidence builder instead of building the canonical messages yourself |
| [Evidence catalogue](evidence.md) | know every message, field, unit, ordering rule and its counterexamples |
| [Capability registry](capabilities.md) and [capabilities.json](capabilities.json) | negotiate what evidence exists, by revision and mode |
| [Lifecycle and clocks](lifecycle-and-clocks.md) | understand attach, subscriptions, generations, lives, streams, gaps, UTC days and time |
| [Authoring](authoring.md) | write a grouped day package (one machine, five slots) |
| [Persistence](persistence.md) | know what is stored, when, how atomically, and how API 2 records migrate |
| [Performance limits](performance.md) | know every bound and what happens when it is hit |
| [Versioning and migration](versioning.md) | change the contract, a capability or a day without breaking anyone |
| [What cannot be known](unknowable.md) | know what a client can never prove, whatever an adapter claims |
| [Changelog](CHANGELOG.md) | see what changed per contract version |

Machine-readable parts:

| Path | What |
| --- | --- |
| `trophy-sdk.d.ts` | the public TypeScript declarations (global, classic-script style) |
| `capabilities.json` | the capability registry (ids, revisions, views, dependencies) |
| `schemas/evidence-message.schema.json` | adapter to SDK messages |
| `schemas/day-message.schema.json` | SDK to day machine messages |
| `schemas/adapter-descriptor.schema.json` | `TrophyAdapterDescriptor` |
| `schemas/group-checkpoint.schema.json` | the stored grouped checkpoint |
| `schemas/capability-registry.schema.json` | `capabilities.json` itself |
| `schemas/conformance-case.schema.json` | `../conformance/cases.json` |
| `../conformance/observations.json` | the raw observation contract's cases with their exact canonical messages |

## The layers

```
game engine (private)                       Legend Mod, Delta Mod, ...
   |  engine hooks, private types
adapter (one per mod)                       adapters/<mod>/: translation only
   |  TrophyObservation       (optional: the evidence builder of src/core/ derives the messages)
   |  TrophyEvidenceMessage   (one ingress: sink.publish)
SDK core (engine neutral)                   src/core/: negotiation, validation, ordering,
   |  TrophyDayMessage                      one day machine, awards, checkpoints
day package (engine neutral)                days/MM-DD/rN/: rules only
   |
browser services (engine neutral)          src/platform/browser/: ledger, lease, clock, notices, HUD model
host mount (per mod)                        where the HUD and notices appear
```

Rules that hold across every layer:

1. Only the SDK awards. A day returns completion candidates; an adapter returns evidence.
2. Nothing here changes gameplay, input, networking, drawing, matchmaking or any official wallet.
   If attach, loading or evaluation fails, the game plays exactly as without the SDK.
3. Core and day packages use no mod type, global, socket opcode, DOM, renderer or game import.
   The browser services use standard web APIs only (IndexedDB, Web Locks, timers, performance).
4. Unknown is never a value. What an adapter cannot prove is not offered; a day that needs it is
   unavailable, with diagnostics naming the missing capability.
5. The same SDK build and the same day artifact give the same outcomes on every certified adapter.
   Daily conditions are never relaxed per mod.

## Relation to the older APIs

- API 1 (`../core/sdk.ts`, Practice scenarios) is unchanged.
- API 2 (`../core/live-api.d.ts`, five independent slot evaluators over Legend Mod live evidence)
  keeps working and keeps its ledger records (`../LIVE.md`). Its capability ids are listed under
  `api2` in `capabilities.json` and are negotiated the same way.
- API 3 (this specification) is the grouped, portable API: one machine per day, one evidence
  ingress, one `attach(adapter)` integration point.
