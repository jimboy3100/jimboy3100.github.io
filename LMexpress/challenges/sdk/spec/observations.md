# Raw observation contract (version 1, contract 1.2.0)

An adapter has two ways to give the SDK its evidence (adapter.md):

1. **Canonical**: it implements `TrophyGameEvidenceAdapter` itself (`descriptor` + `subscribe`) and
   publishes the canonical messages of evidence.md. Nothing changes for such an adapter.
2. **Observations**: it reports what its game committed, as the raw observations below, to the SDK's
   evidence builder (`DailyTrophies.evidenceBuilder(options)`), which implements `subscribe` and builds
   every canonical message. The adapter attaches `builder.adapter` as usual.

Both are equal before the SDK: the builder's output is ordinary canonical evidence and goes through
the same ingress, validation and day machine. Days never see which way was used.

The builder exists so that every mod derives the canonical evidence the same way: two adapters that
report the same observations publish byte-identical evidence, and score identically. What stays with
the adapter is everything that depends on its game and engine: which local cells and lives are its
own, what role the other party of an eat had, which mode and account it plays, when an update is
complete, and what it cannot know. Types: `trophy-sdk.d.ts` (`TrophyEvidenceBuilderOptions`,
`TrophyObservation`, `TrophyEvidenceBuilder`). Fixtures: `../conformance/observations.json`.

## Options: what the adapter declares

| Option | Meaning |
| --- | --- |
| `version` | `1`: the observation contract written here |
| `descriptor` | the adapter's descriptor (adapter.md), returned as `builder.adapter.descriptor` |
| `session` | random id of the page's observation session; every token starts with it |
| `mono()` | the monotonic clock of the observations; status messages are stamped with it |
| `status()` | the authoritative status (`scope`, `mode`, `eligible`, `reason`, lifecycle-and-clocks.md), read at subscribe and at `statusChanged()` |
| `cellsMax` | the most own cells of one `cells` observation (1..`limits.ownCellsMax`, default `limits.ownCellsMax`); more is an overflow |
| `splitMs`, `popMs` | `split.confirmed` / `virus.remote`: the new own cells of a split request arrive within `splitMs` of it; new own cells within `popMs` after an own virus eat may be the pop's |
| `rankFreshMs` | `rank.fresh`: a board observation stays fresh this long |

The game-specific numbers are never assumed: without `splitMs` and `popMs` a request for
`split.confirmed` or `virus.remote` is refused (`subscribe` throws `Unsupported request`, the
attachment is `incompatible`), and likewise `rank.fresh` without `rankFreshMs`. Invalid options throw
`Invalid evidence builder options` at once. The builder does not check the request against the
offers: what an adapter offers is its promise (adapter.md), and the SDK only requests what the day
negotiated.

## Calls

All synchronous, never throwing for an observation, bounded by the observations of one update, and
publishing nothing without an open subscription (a closed or replaced subscription publishes nothing
more; its `close()` is idempotent). A sink that throws is ignored.

| Call | When |
| --- | --- |
| `observe(o)` | each observation, in the order the game committed it |
| `wants()` | true while the subscription needs the detail observations (`eat.detail`, `cells`, `split.sent`): `ownership`, `world.cells`, `combat.eats`, `combat.accounting`, `merge.natural`, `rank.fresh`, `split.confirmed`, `virus.remote` or `interference`. An adapter may build them only then |
| `flush()` | the board observation of an update ended without a `board.interval`: the held board is published (interval 0) |
| `statusChanged()` | eligibility, scope or mode may have changed |

## Observations

Times are milliseconds of `mono()`'s clock; masses are the contract's (trophy-sdk.d.ts "Units").
Every observation of the game's committed state has a header:

| Header field | Meaning |
| --- | --- |
| `t` | commit time |
| `connection` | connection generation (1, 2, ...): a new socket is a new generation |
| `epoch` | world epoch: increases when the world is flushed or reset |
| `life` | the earning life's number in the session (1, 2, ...; 0 when none runs) |
| `packet` | ordinal of the committed world update in the session (0: not from a world update) |

A change of `connection` or `epoch` is a reset: the builder publishes `reset` (reason `connection`
or `world`) and every token of the old stream is void.

| Kind | Fields | Means |
| --- | --- | --- |
| `life.start` | `joined` | a confirmed spawn (`joined: false`) or the first observation of a life already running (`joined: true`: its earlier evidence is unknown, its cells are not births) |
| `life.end` | `cause` | once per life, after all its observations: `death`, `disconnect`, `reset`, `ineligible`, `rollover`, `stop` |
| `gap` | `reason` | something may have been missed: `stall` (no update lost), `fault`, `overflow`, `invalid` (an update was lost; `overflow` and `invalid` also void the next update), `clock` |
| `eat` | `target`, `mass` | an own cell ate food, a virus, ejected mass, another player's cell or an own unit's cell (`ownUnit`, never a kill) |
| `loss` | `by`, `mass` | an own cell was eaten by a cell, a virus, an own unit or an eater out of view (`unknown`) |
| `merge`, `own.added`, `own.removed` | `mass` | own ate own; an own cell appeared or left without an eat record |
| `world` | `mass`, `count`, `intervalMs` | the committed update: own mass and cells after it, eligible ms credited since the previous one of the life (0 at its first and after a gap) |
| `board` | `rank`, `listed` | the own row of a committed leaderboard of this life: rank 1..listed, or 0 when it lists `listed` rows and none is the player's |
| `board.interval` | `intervalMs`, `worst` | the credited time between this board and the previous listed one (consecutive, both listed, no gap); `worst` the worse rank |

Detail observations (only while `wants()`), without a header:

| Kind | Fields | Means |
| --- | --- | --- |
| `eat.detail` | `packet`, `victim`, `eater`, `victimRole`, `eaterRole`, `mass`, `eaterMass`, `ordinary` | one eat with an own cell or a virus involved, before the update changed anything. `victim`/`eater`: cell incarnation numbers, never reused in the session (a new cell object is a new number even when the wire id is reused); `eater` 0 when not in view. Roles: `own` (a cell of the earning life), `player` (another player's cell), `virus`, `unknown` (the eater is not in view), `other` (anything else that ate an own cell). Masses before the update; `eaterMass` -1 when unknown. `ordinary`: a virus victim that did not move at its last committed update |
| `cells` | `packet`, `cells`, `units`, `remoteUnproven`, `unexplained` | the own cells after the commit, flat `[incarnation, mass, ...]`; one key per other local life (unit; the token is `<session>.<key>`, so a key names the unit and its life); `remoteUnproven`: a remote cell may be a local unit's (independence not proven); `unexplained`: an own cell left without an eat record |
| `split.sent` | `t` | the earning life's split request went out: an intent, never proof of a split |

### Order

- The records of one update (`eat` ... `own.removed`, `eat.detail`, `cells`) come before its `world`,
  with the same `packet`. A `world` whose `packet` differs from the open records drops them.
- Only committed updates are observed: an update that failed is a `gap` instead of its records.
- A death: the losses of the update that ended the life (with a `packet` above the last `world`),
  then `life.end` with cause `death` and no `world`; or a `world` with `count` 0, then `life.end`.
  Both publish the same evidence.
- The status a life end changes is reported after the `life.end` (`statusChanged()`).
- `board` is followed by `board.interval` or `flush()`; any other observation publishes a held board
  first.

## What the builder derives

| Capability | From |
| --- | --- |
| status, `lifecycle` | `status()`, `life.start`, `life.end`, connection/epoch changes; a new stream (segment) at every life start, gap, reset and status change |
| `world.mass`, `world.interval`, `consumption.own` | one `transaction` per `world` with the update's consumption records, staged and published only at its `world` |
| `ownership`, `world.cells` | owners `{ local: <session>.l<life>, units, complete: true }` while the detail is requested (else `complete: false`); own cells as incarnation tokens owned by the life; births: incarnations absent from the previous transaction of the stream and life |
| `combat.eats`, `merge.natural`, `interference` | `eat.detail`: own ate player = `enemy`; player ate own = `loss`; own ate own = `merge` (the contract's merge; `merge.natural`, the adapter's offer, certifies it is natural); own eaten out of view = `unknown-loss` with a new eater token and owner null; remote owners are one token per remote incarnation (they prove only independence from the local lives) |
| `combat.accounting` | `combat.settled` at the end of every stream segment with transactions: complete only at a death or a stall after complete transactions only |
| `split.confirmed`, `virus.remote` | new own cells are a confirmed `split` only when no own virus eat happened within `popMs`, they are no more than the cells before and they are exactly one split step of the `split.sent` pending within `splitMs`: one request pending, or several pending and one own cell before (then exactly one new cell: two steps of one cell make two or three). The split takes the oldest request; the later ones stay pending for their own cells (#143). The split comes first in its transaction. Otherwise nothing is said, every pending request is dropped, and the transaction is incomplete when a request or nothing explains them (a pop alone is complete). A player eating a virus is a `virus` record; capture and loss records name the remote incarnation |
| `rank.fresh` (revision 2) | the own row of the last board of this stream and life at most `rankFreshMs` old; `listed`, `outside` (fresh, unlisted, the life alive in this transaction); the epoch changes at every change |
| `rank.listed` | one `board` transaction per `board` (with its `board.interval`, or interval 0 at `flush()`) |

A transaction is `complete: false` when an `eat.detail` has a role no kind describes (`other`, or,
with split interactions requested, a player eater of unknown mass), when `unexplained` is set while combat or splits are requested, when
new own cells are unexplained, and while `remoteUnproven` for an update with a remote cell. It is
never published partially: an update with more than `limits.consumptionMax` consumption records,
more combat and split records than the bound below, more than `cellsMax` cells or an odd cells list is a `gap`
(`overflow`); a `world` without the `cells` the subscription needs is a `gap` (`capability`).

Tokens: life `<session>.l<life>`; stream `<session>.c<connection>.e<epoch>.s<segment>`; server
`<session>.c<connection>`; own or remote cell `<session>.i<n>`; remote owner `<session>.p<n>`;
unknown eater `<session>.x<k>`; split action `<session>.a<k>`; unit `<session>.<key>`. `at` is the
observation's `t` (status: `mono()`), never smaller than the previous message's.

## Bounds

Per update: `limits.consumptionMax` (256) consumption records, 512 combat and split records together,
`cellsMax` cells; at most 8 split requests pending (the oldest is dropped). The work of each call is
proportional to the observation (a `world` to the update's cells and records). No timer, no queue,
no allocation that outlives the update except the previous update's own incarnations.

## Example: a minimal adapter

```ts
const builder = DailyTrophies.evidenceBuilder({
    version: 1, descriptor: MY_DESCRIPTOR, session: randomId(), mono: () => performance.now(),
    status: () => ({ scope: accountScope(), mode: 'mygame.ffa', eligible: playing && !assisted, reason: playing ? (assisted ? 'assisted' : '') : 'idle' }),
    cellsMax: 16, splitMs: 1000, popMs: 500, rankFreshMs: 3000
});
await DailyTrophies.create(platform).attach(builder.adapter);
const h = (t: number, packet: number) => ({ t, connection: socketGeneration, epoch: worldEpoch, life: lifeNumber, packet });
// spawn
builder.observe({ ...h(now(), 0), kind: 'life.start', joined: false });
// one committed world update n: its records, then the update
builder.observe({ ...h(now(), n), kind: 'eat', target: 'food', mass: 1 });
if (builder.wants()) builder.observe({ kind: 'cells', packet: n, cells: [7, 120], units: [], remoteUnproven: false, unexplained: false });
builder.observe({ ...h(now(), n), kind: 'world', mass: 120, count: 1, intervalMs: 40 });
// death after the last update's loss
builder.observe({ ...h(now(), n + 1), kind: 'loss', by: 'cell', mass: 120 });
builder.observe({ ...h(now(), 0), kind: 'life.end', cause: 'death' });
builder.statusChanged();
```

Counterexamples (what an adapter must not report): a `split.sent` for a key press that sent nothing;
`eaterRole: 'own'` for a cell that only looks like the player's (name, skin, colour, position); an
`eat.detail` from a spectator or Full Map copy of the world; a `world` for an update that failed its
end-of-packet checks; a `life.start` with `joined: false` for a life whose spawn was not observed; a
reused incarnation number.

## Versioning

The observation contract has its own version (`options.version`). A change of meaning of an
observation or a derivation is a new version; an SDK keeps serving the versions it lists. Additions
(a new optional observation kind) keep the version. The canonical contract, the capability revisions
and the day API are not changed by this contract: it only builds what evidence.md already defines.

## Testing

`node developers/tests/trophy-sdk.js` runs `../conformance/observations.json` (every case's exact
canonical messages), two synthetic host models that report the same stories through the builder in
two different ways (identical day messages, checkpoints and awards), and E1: the Legend Mod adapter's
streams and SDK results against the golden recorded from its own implementation before the builder.
