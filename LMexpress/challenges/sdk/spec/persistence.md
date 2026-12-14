# Persistence

The ledger is local to one browser origin (IndexedDB database `lmLiveTrophies`, stores `days` and
`awards`), separate from every official wallet. Nothing is sent over the network. Types:
`TrophyLedgerStore`, `TrophyDayRecord`, `TrophyAward` in `trophy-sdk.d.ts`; schema of the grouped
part: `schemas/group-checkpoint.schema.json`. API 2 (`../../LIVE.md`) uses the same database and
records.

## Records

- Day record, key `scope|year|MM-DD`: `seq` (write counter), `slots` (always five; the API 2 slot
  checkpoints and completed stages), `group` (API 3: `{ api: 3, revision, schema, checkpoint }`),
  `updatedAt`. The key and record date use the actual UTC date; the grouped checkpoint's date
  identifies the reusable package (e.g. category 01-15 on 02-15). The platform's categoryDate mapping
  is used for checkpoint validation; changing month creates a new ledger key, not a reset of history.
- Award, key `scope|year|MM-DD|slot`: `trophies` = slot, `revision` and `at` as metadata. The
  revision and the API are not part of the key, so an award is unique per scope, year, date and slot
  across revisions, APIs and mods sharing the origin.

## Transactions

`write({ key, expectSeq, record, awards })` is one atomic transaction: when the stored `seq` is not
`expectSeq`, nothing is written and the result is `conflict`; otherwise the record is replaced and
each new award is inserted unless one with its key exists. Therefore:

- new awards and the checkpoint that produced them commit together or not at all;
- retries, duplicate candidates and reruns never add a second award;
- totals are derived from the unique awards (`DailyTrophies.totals`): 15 per day, at most 465 per 31-day month, 5475 per ordinary year and 5490 per leap year and scope;
- a second writer (another tab without the lease, a stale page) gets `conflict` and stops: stale
  in-memory state is never merged over newer stored state.

Reads: `read(key)` (one day and its awarded slots) and `awards(scope)` (every award of a scope). The
browser store also has the optional `page(scope, before, limit)`: at most `limit` (1-500) awards of a scope,
newest id first, from a cursor, so a host's history view reads a long history in pages. The SDK core
never calls it; rendering a history never writes. The optional `merge(awards)` adds a host's copy of
awards (another device of the same scope) in one transaction of the awards store: an id already stored
stays as it is, nothing is replaced or deleted and no day record is touched; the SDK core never calls it.

The API 3 runtime writes the record it read plus its own `group` and stages: API 2 slot checkpoints
are kept byte for byte, and the API 2 runtime keeps an existing `group` when it writes. Migration
from API 2 never duplicates an award, because both APIs use the same award keys.

## When it writes

- at once when new completion candidates appear (checkpoint and awards prepared from the same
  machine state);
- at life ends, gaps, resets and stops;
- otherwise at most every `limits.saveEveryMs` (5 s) while progress changed.

A crash or a closed tab loses at most the progress since the last committed write, never a shown
award: an award is announced only after its write committed. Uncommitted writes are not promised.

## Failures

| Failure | Behaviour |
| --- | --- |
| write throws (quota, blocked, aborted) | `saveFailed`; retried after 2 s, 4 s, ... at most 60 s apart, 8 times; tracking continues; pending awards are not shown |
| the final write of an ending group throws (detach, midnight, clock, scope change) | contract 1.13.0 (#238 DC-R07): tried again up to 3 times (0.5, 1, 2 s) with the same key, award ids and seq check under the same lease; still failing: `saveFailed` reason `final` (`detached` reason `final` after `detach()`), never a clean finish; nothing unsaved is announced |
| `conflict` | `conflict`; tracking stops; nothing is overwritten. A closing group's final write too (#238 DC-R09): `conflict` (`write`) for its date, `detached` with reason `conflict` after `detach()`, never the clean close; not retried |
| read fails or the database cannot open | `storage`; nothing runs |
| stored record invalid | `corrupt`; nothing runs and the record is never written (no destructive recovery without consent) |
| stored checkpoint rejected by the day | `faulted` (restore); the record is kept |
| stored checkpoint of a newer revision than the one served | `faulted` (restore), refused before the day sees it; the record is kept |
| stored checkpoint of an older revision of the date | given to the day's `create`, which migrates it or starts fresh (authoring.md); the day stays enabled, awards and completed stages are kept |

## Concurrency

One tracking tab per scope: a Web Locks lease (`lm-live-trophies|<scope>`, the same lease as API 2),
released by the browser when the tab closes or crashes. Without Web Locks the `seq` check still
prevents lost updates and double counting.

## Portability of data

Code is portable across mods; data is not automatically. IndexedDB is per origin: two mods served
from different origins keep separate ledgers, even for the same account scope. Merging ledgers
across origins would be a separate, explicitly designed feature. Local storage can be edited; the
ledger is not cryptographic proof of anything.
