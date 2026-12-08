# Daily Trophy SDK changelog

## 1.0.0 (2026-12-08, #140)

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
