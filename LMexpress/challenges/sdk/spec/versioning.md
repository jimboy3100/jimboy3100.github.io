# Versioning and migration

## What is versioned

| Thing | Version | Where |
| --- | --- | --- |
| the contract (messages, semantics, SDK API) | semantic `major.minor.patch`, now 1.13.0 | `DailyTrophies.contract`, `descriptor.contractMajor` / `supportedMinor` |
| the raw observation contract (observations.md) | integer, now 1 | `TrophyEvidenceBuilderOptions.version` |
| a capability | integer revision per id | `capabilities.json` |
| a day message | `version: 1` | every frame and boundary |
| a checkpoint envelope | `version: 1` | `TrophyGroupCheckpoint` |
| a day's durable data | `checkpointSchema` | the day |
| a day | revision `rN` | `days/MM-DD/rN/`, the manifest |
| the day API | `apiVersion` 1 (Practice), 2 (slot evaluators), 3 (grouped) | the day and `description.json` |

## Rules

- Patch: documentation and fixes that change no guarantee.
- Minor: additions only (a new optional family, a new capability id, a new message kind that older
  SDKs may ignore). An adapter reports the highest minor it understands; the SDK requests
  `min(sdk minor, supportedMinor)` and never sends a request beyond it.
- Major: anything that changes the meaning of an existing field or message. A new major is a new
  contract; adapters and days of the old major keep working with an SDK that still supports it, or
  are explicitly `incompatible`.
- Capability revision: strengthens a guarantee for the same id without invalidating days written
  for an older revision. Anything else needs a new id. Fields a revision adds are delivered only to
  days requiring that revision (example: `rank.fresh` revision 2, contract 1.1.0).
- Day revision: a new published behaviour is a new `rN+1`; a released revision is never changed.
  Awards are kept across revisions; a new revision migrates the older checkpoint in `create`, or
  starts fresh on purpose (contract 1.11.1: `defineGroupedDay` gives it to `hooks.migrate` and
  without one starts fresh; a newer revision's checkpoint is refused by the runtime).
- API 2 days stay valid; API 2 records migrate as described in persistence.md (no duplicate award).

## The 1.x version line (#223)

One additive line; a minor is assigned when its capability lands on the `challenges` branch, in that
order, and never reused. Three proposals all called themselves 1.4.0 on 2026-12-12; they were
reconciled into:

| Minor | Additions | Family bit | Legend Mod adapter |
| --- | --- | --- | --- |
| 1.3.0 | the seven `observe.*` families (#143) | 2-8 | 4 |
| 1.4.0 | `observe.clan-ffa` (#221, on master first) | 9 | 5 |
| 1.5.0 | `observe.mode-competition` (view `competition`), `source.agario.party-local` (eligibility) | none | 6, `6-party-local` |
| 1.6.0 | `observe.dyinglight` (view `observed`) | 10 | 7 |
| 1.7.0 | `observe.strategy-local` (view `observed`) | 11 | 7 |
| 1.8.0 | `assistance.none` (view `assistance`; its recovered draft said "since 1.3.0", which was wrong) | none | 7 |
| 1.9.0 | `source.agario.experimental` (eligibility; mode `agario.experimental`) | none | 8 |
| 1.10.0 | `source.expandingland.live` (eligibility; mode `expandingland.ffa`) | none | 9 |
| 1.11.0 | revision 2 of `observe.source` (the map border in the frame of the positions) and `observe.input` (`device`) | none | 10 |
| 1.12.0 | the optional authoring hook `attempt` (#238: display rows of the running attempt; no capability, message or schema) | none | 10 (`supportedMinor` 11 is enough) |
| 1.13.0 | the observation `board.unknown` (#238 DC-R08: a committed board that proves no rank ends the last one) and the reason `final` of `saveFailed` and `detached` (DC-R07: a closing group's final writes failed), and the reason `conflict` of `detached` (DC-R09: its final write refused by another writer's newer record); no capability, family bit, message or schema | none | 10 (`supportedMinor` 11 is enough) |

Still unregistered proposals (in local worktrees, not on any branch) take the next free minor and the
next free family bit when they land; they never reuse bit 9 or call themselves 1.4.0. The current
reservations are in `../../INVENTORY.md` ("SDK version reconciliation"). Old checkpoints stay valid:
no addition changes a checkpoint schema, a family bit or the meaning of an existing capability.

## Migrating an adapter

An adapter migrates by translating its new engine internals into the same messages; days are not
touched. A change of engine behaviour that weakens a guarantee requires withdrawing the offer (the
day becomes unavailable with diagnostics) until the adapter is fixed and re-certified. Automatic
compatibility with arbitrary future engine changes is not possible.

## Migrating the January 1-3 candidates

The candidates were staged against their own "candidate contract v1" (CommonJS, review branch of
#143, formerly #140). In this repository they are classic scripts on contract 1.0.0: the same state machines,
predicates and ownership checks, registered through `defineGroupedDay`, with day messages
structurally identical to the candidate frames (`version: 1`, same fields). Their requirements now
carry `minimumRevision` instead of `revision`. January 1 requires `rank.fresh` revision 2 for its
`climbs` objective (owner decision 2026-12-08, `../candidates/README.md`).
