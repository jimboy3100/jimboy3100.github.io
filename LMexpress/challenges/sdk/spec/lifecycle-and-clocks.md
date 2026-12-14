# Lifecycle and clocks

## Attachment states

`diagnostics().state`:

| State | Meaning |
| --- | --- |
| `attaching` | `attach` was called; the first subscription is being made |
| `idle` | subscribed to status and lifecycle; no eligible status yet, or the day ended |
| `unpublished` | no grouped day is published for today's UTC date |
| `unavailable` | today's day needs capabilities the adapter does not offer in this mode (`missing`) |
| `tracking` | today's day runs |
| `saveFailed` | tracking; the last ledger write failed and is retried (nothing new is shown as awarded). Reason `final` (contract 1.13.0, #238 DC-R07): a group that ended (midnight, clock, scope change) with progress or awards its final writes could not save; it evaluates nothing |
| `conflict` | another writer changed the day record; this attachment stopped tracking (no lost update). Also when the refused write was a closing group's final one (#238 DC-R09): named for that group's date before the next date or scope activates |
| `otherTab` | another tab holds the scope's tracking lease |
| `storage` | the ledger cannot be opened or read |
| `corrupt` | the stored record is invalid; it is never overwritten (no destructive recovery) |
| `faulted` | the day machine failed more than `limits.restartsMax` times, or its restore failed |
| `incompatible` | the descriptor is invalid or its contract major is not 1 |
| `detached` | `detach()` ran; reason `final` (contract 1.13.0): its group's final writes failed, the unsaved progress or awards are lost; reason `conflict` (#238 DC-R09): its final write was refused because another writer saved a newer record (kept, never overwritten) |

`reason` adds a short machine-readable detail. Every state other than `tracking` and `saveFailed`
means the day evaluates nothing; none of them affects the game.

## Activation

1. `attach` validates the descriptor and subscribes with `capabilities: []` (generation 1).
2. On an eligible status the SDK computes the UTC day from the wall clock and asks the platform for
   the published grouped day of that date (`resolveDay`). None: `unpublished` for that date.
3. It negotiates the day's requirements for the status mode (capabilities.md). Any gap:
   `unavailable` with `missing`.
4. It takes the scope's tracking lease (one tracking tab per scope), opens the ledger and reads the
   day record, then creates the day machine from the stored checkpoint.
5. It resubscribes with the day's requirements (a new generation) and closes the previous
   subscription. From then on only messages of the new generation are accepted; late callbacks of
   the old one are counted and dropped.

Each step is asynchronous and generation-checked: a step that finishes after a detach, a scope
change or another activation releases what it took and does nothing else. Nothing in the game
waits for any step. One activation runs at a time (#251 DC-251-R05): after a scope change the next
activation starts only once the invalidated one has released what it took, so an attachment never
asks for a lease it may still hold itself.

## Lives, streams and continuity

A life starts with `life.start` and ends with `life.end`. A stream is a continuity segment; it
changes at every gap, reset and eligibility change. The SDK turns every gap, `life.end`, `reset` and
ineligible status into a boundary, so the day machine can drop unfinished attempts. Durable progress
(the checkpoint) survives deaths, disconnects, server changes, gaps, reloads and assistance;
per-life and per-sequence state does not, and is never written to the checkpoint.

After a restore from a checkpoint nothing already credited is delivered again: the SDK never replays
evidence, and an adapter must not replay old packets.

## Account scope

Progress and awards belong to the status `scope`. A scope change stops tracking for the old scope
(saved first) and activation starts again for the new one; scopes never merge. A reconnect of the
same account keeps the scope.

## Clocks

- Durations use the monotonic clock only (`at`, `intervalMs`, event bounds). The wall clock is used
  for the UTC date and the award time only.
- An interval counts only between two fresh observations of the same life and stream with no gap
  between them. A stall longer than the adapter's gap threshold is a gap and counts zero. Nothing is
  extrapolated across offline, background or frozen time.
- The day is the UTC date. Tracking ends at the first transaction at or after UTC midnight
  (boundary `ineligible`, saved), and the new date activates at once if the status is still
  eligible. A wall clock that goes back by more than 2 seconds ends tracking for that activation.
  Nothing is credited across midnight, nothing retroactively.
- The client clock and the local ledger can be edited by the player: these are local trophies, not
  server-authoritative or cheat-proof (unknowable.md).

## Detach

`detach()` delivers what is queued, saves, closes the subscription, releases the lease and sets
`detached`. Calling it again returns the same promise. Messages published after it are counted as
late and dropped. It returns at once: the queued messages are delivered in the usual `budgetMs`
slices, in order, then the one final save runs, then the lease is released. An activation still
running (its lease request, ledger open or read pending) publishes nothing after `detach()`, and the
promise settles only after it has released the lease (#251 DC-251-R05): a host that waits for it
never asks for that lease while this attachment may still hold it. Ending a group at
midnight, on a clock set back or on a scope change works the same way. Contract 1.13.0 (#238 DC-R07): a
final write that throws is tried again under the same lease, key, checkpoint, award ids and seq check,
at most 3 more times 0.5, 1 and 2 s apart (the next date's or scope's activation follows it); a conflict still ends it at once. Still unsaved, the group
ends `saveFailed` (reason `final`; after `detach()`: `detached`, reason `final`), never as a clean
finish, and its unsaved awards are not announced.
