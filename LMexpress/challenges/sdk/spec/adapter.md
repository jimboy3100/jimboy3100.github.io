# Adapter contract

An adapter is the only mod-specific part. It translates a mod's own observations into
`TrophyEvidenceMessage`s and publishes them through one sink, either itself or, since contract 1.2.0,
through the SDK's evidence builder (observations.md, below). It contains no daily rule, never
decides an award and never changes the game. Types: `trophy-sdk.d.ts`; schema:
`schemas/adapter-descriptor.schema.json`, `schemas/evidence-message.schema.json`.

## The integration point

```ts
interface TrophySdk { attach(adapter: TrophyGameEvidenceAdapter): Promise<TrophyAttachment> }
interface TrophyGameEvidenceAdapter {
  readonly descriptor: TrophyAdapterDescriptor;
  subscribe(request: TrophyEvidenceRequest, sink: TrophyEvidenceSink): TrophySubscription;
}
```

`attach` is the only call a mod makes. It never throws and never rejects; a failure is a state in
`diagnostics()`. `detach()` is idempotent. Neither changes anything in the game.

## Two ways to implement it

- **Canonical**: the adapter implements `subscribe` and publishes the messages below itself. Every
  rule of this document is the adapter's.
- **Raw observations** (observations.md): the adapter creates
  `DailyTrophies.evidenceBuilder({ version: 1, descriptor, session, mono, status, ... })`, attaches
  `builder.adapter` and reports what its game committed with `builder.observe(...)`. The builder owns
  subscriptions, generations, `seq` and `at`, status, streams, lives, resets, transaction staging and
  bounds, completeness, own-cell incarnations and births, combat records and accounting, the rank view
  and split correlation. The adapter keeps everything that depends on its game: its descriptor and
  unavailable reasons, its modes, its numbers (most own cells, split and pop windows, rank freshness),
  which cells and lives are its own, the roles of an eat, eligibility, when an update committed, and
  what it cannot know (`remoteUnproven`, `unexplained`, an `other` eater). Two adapters reporting the
  same observations publish identical evidence.

Both attach the same way and are equal before the SDK; the builder is optional and its output is
ordinary canonical evidence. The Legend Mod adapter uses the builder
(`../adapters/legend-mod/README.md`).

## Descriptor

| Field | Meaning | Validity |
| --- | --- | --- |
| `adapterId` | a name for diagnostics only; never an account identity | 1-64 characters |
| `adapterVersion` | the adapter's own version, for diagnostics | 1-64 characters |
| `contractMajor` | the contract major implemented | must be `1`; another major is `incompatible` |
| `supportedMinor` | the highest minor the adapter understands | integer >= 0; the SDK requests `min(own, supported)` |
| `capabilities` | offers `{ id, revision, modes }` | ids from `capabilities.json` (unknown ids are ignored), revision >= 1, at least one mode, at most 64 offers |
| `unavailable` | `{ id, reason }` the adapter declares it cannot prove | shown to users and authors as the reason a day is unavailable |

An offer is a promise: in every listed mode, every transaction satisfies the guarantees of that
capability revision (capabilities.md). An adapter MUST NOT offer what it has only inferred.
Counterexamples that make an offer false: a split inferred from a key press or a rising cell count,
a merge inferred from a disappearance, a kill inferred from a deletion, an enemy owner inferred from
a nickname, colour, skin or position, a time inferred from packet arrival or animation length.

Modes are adapter-defined strings (`agario.ffa`, `agario.party`, ...). The status message names the
current mode; negotiation only counts offers that list it.

## Subscriptions and generations

1. `attach` subscribes immediately with `capabilities: []`. The adapter MUST then publish status
   and lifecycle messages (they are always available, before any day is active).
2. When a day becomes active the SDK subscribes again with the day's requirements and a new
   `generation`, then closes the previous subscription. The adapter MUST stamp every message with
   the generation of the subscription that produced it, and number them `seq` 1, 2, 3 ... per
   generation. It SHOULD publish a status message at once in every new subscription.
3. `close()` is idempotent. After it, the adapter MUST NOT publish for that generation; the SDK
   rejects such late messages anyway (`counters.late`), as well as messages of a generation it does
   not know (`counters.stale`).
4. Only requested families are built. Lifecycle, status, gaps, ownership and the negative records
   of a requested family (losses, unknown losses, interference) are never filtered out.
5. `subscribe` and `publish` are synchronous and cheap. The SDK never calls back into the adapter
   from `publish` and never makes the game wait.

## Messages

Every message has `generation`, `seq` and `at` (monotonic commit time). Kinds:

| kind | When | Notes |
| --- | --- | --- |
| `status` | at subscribe and on any change of session, scope, mode or eligibility | authoritative eligibility (lifecycle-and-clocks.md) |
| `lifecycle` `life.start` | a confirmed spawn, or the first observation of a running life (`spawnConfirmed: false`) | new life token, new stream token |
| `lifecycle` `life.end` | once per life after its last evidence | `cause` |
| `lifecycle` `reset` | world flush, server change, new connection | every token of the old stream is void |
| `lifecycle` `combat.settled` | only with `combat.accounting` | `complete` certifies complete loss accounting |
| `gap` | anything relevant may have been missed | stall, fault, overflow, invalid, clock, capability |
| `transaction` | one committed world update or leaderboard packet | atomic; families as requested |

The evidence catalogue (evidence.md) defines every field.

## Translation duties

With the evidence builder, the first duty below is the adapter's observation order (observations.md
"Order") and the rest stay the adapter's.

- Snapshot ownership, masses and identities before the engine mutates or removes anything, stage
  them per packet, and publish the transaction only after the packet parsed and survived its
  end-of-packet checks. A packet that failed publishes nothing of it and a `gap: fault` instead.
- Deduplicate observations seen through several local connections (spectator tiles, Full Map,
  Multibox) before publishing. Spectating never creates ownership.
- Identify the earning player and all locally controlled units by the engine's own ownership data,
  never by names, colours or skins. If that registry cannot be proven complete, `owners.complete` is
  false and `ownership` is not offered.
- Never reuse a token for a different incarnation, even when the engine reuses a wire id.
- Unknown stays unknown: an eater out of view is an unknown loss; an exact rank beyond the listed
  rows is unknown; a remote owner the protocol does not send is unknown (and then `combat.eats` is
  not offered).
- Keep the cost bounded and proportional to the relevant events of each packet (performance.md).

## Certification

An adapter is certified for a capability revision and mode when its translation passes the
conformance cases (`../conformance/`) AND real protocol captures of that mode show every guarantee
holds. Synthetic tests prove portability of the SDK and the days, not the truth of an adapter's
evidence. The Legend Mod adapter's offers and their status are in
`../adapters/legend-mod/README.md`.
