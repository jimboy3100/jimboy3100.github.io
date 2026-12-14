# Raw observation contract (version 1, contract 1.3.0)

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
| `wants()` | true while the subscription needs the detail observations (`eat.detail`, `cells`, `split.sent`): `ownership`, `world.cells`, `combat.eats`, `combat.accounting`, `merge.natural`, `rank.fresh`, `split.confirmed`, `virus.remote`, `interference` or an observation family naming local lives (`observe.units`, `own-cells`, `cell-deltas`, `consumption`, `input`). An adapter may build them only then |
| `wants(family)` | contract 1.3.0: true while the subscription requests that family of `DailyTrophies.families` (Families below) |
| `plan()` | contract 1.3.0: the demand plan `{ generation, families }` of the current subscription (`{ 0, 0 }` without one): read it once per update and compute only the families whose bit is set |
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
| `board.unknown` | none | contract 1.13.0 (#238 DC-R08): a committed leaderboard of this life that proves no rank (no rows, or the own row past them): the last board ends (`rank.fresh` not fresh, never `outside`); no `board` transaction |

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

## Families (contract 1.3.0)

The observation families give a day the committed facts of an update in a game-neutral form, beyond
the derived views above: what the adapter saw, never what it inferred. Each family is one capability
(`observe.*`, capabilities.md, view `observed`) and one bit of the demand plan, in the order of
`DailyTrophies.families`: `records` (bit 0: the headed observations), `detail` (bit 1: `eat.detail`,
`cells`, `split.sent`), then `source`, `units`, `own-cells`, `cell-deltas`, `consumption`, `input`,
`party` (bits 2-8), `clan-ffa` (bit 9, contract 1.4.0), `dyinglight` (bit 10, contract 1.6.0), `strategy-local`
(bit 11, contract 1.7.0).

**Demand.** The SDK subscribes with what the day still needs. A day may list per slot the capabilities
only that slot needs (`slotCapabilities`, authoring.md); once a slot is awarded its own families are
no longer requested from the next continuity boundary (a gap, a life end, a reset: no running attempt
is cut), and once every slot is awarded the subscription requests nothing (released at once). The
builder makes the plan once per subscription (`plan()`, a new `generation` each time). An adapter
reads it once per committed update and computes, reads and allocates nothing for a family whose bit
is clear; a plan with a generation and no families means "nothing": the adapter's per-update work
may stop there (status and lifecycle observations continue). The families naming local lives
(`units`, `own-cells`, `cell-deltas`, `consumption`, `input`) also turn on the detail: their tokens
need the earning life and its incarnations.

**Provenance.** Every value is the game's committed state of the update (server values after the
update, never an interpolated drawing, a prediction or a rotated view), an input the client sent (an
intent, never proof that the server acted on it), or a local setting. Positions are in one coordinate
frame per source (the adapter's choice, stated in its README). Units: masses as `world.mass`
(floor(r² / 100) for Agar.io-like games), radii and positions in the game's own units, times on
`mono()`'s clock. A number the adapter does not know is `NaN` in the observation and absent in the
view; never 0.

| Kind (family) | Fields | Means |
| --- | --- | --- |
| `source` (source) | `game`, `protocol`, `mode`, `cellsMax`, `features`, `border` | the source's profile whenever any of it may have changed; the builder keeps the last one (its `revision` rises at each change). `border` `[minX, minY, maxX, maxY]` or `null`; `features`: the mode's mechanics in adapter words (`split`, `eject`, `virus`, `merge`, `teams`, ...) |
| `units` (units) | `packet`, `keys`, `data` | after the commit: every local life, `''` the earning one, a unit key for each other; 4 numbers each: state (1 alive, 2 dead, 3 connecting, 4 reconnecting, 0 unknown), input (1: the player's input goes to it now), cells, mass (as its own connection committed them) |
| `own.cells` (own-cells) | `packet`, `cells` | after the commit: the earning life's cells, 5 numbers each: incarnation, x, y, radius, mass |
| `cell.deltas` (cell-deltas) | `packet`, `deltas`, `overflow` | the cells the update changed, 8 numbers each: incarnation, change (1 add: a new incarnation, 2 update, 3 removed without an eat: it left the view or ended, the same code for both when the source does not say which, 4 eaten), type (1 player, 2 virus, 3 ejected, 4 food, 5 other), owner (1 the earning life, 0 unknown), x, y, radius, mass (removed and eaten: the last committed values). `overflow`: the adapter dropped some |
| `eats` (consumption) | `packet`, `eats`, `overflow` | the eats of the update before it changed anything, 12 numbers each: victim, eater (0: not in view), victim type, eater type (0: unknown), victim owner, eater owner, mass, eater mass (-1: unknown), victim x, y, eater x, y. An adapter may leave out eats it names in its README (Legend Mod: pellets, which `consumption.own` counts for the player) |
| `input` (input) | `t`, `action`, `unit`, `x`, `y`, `device` (optional, contract 1.11.0) | a split, eject or aim of a local life went out at `t` (`unit` `''`: the earning life); `x`, `y` its target (NaN: none); `device` the input that produced it (`touch`, `mouse`, `pen`, `keyboard`, `unknown`; absent or invalid: `unknown` for a day requiring revision 2). Collected until the next world transaction |
| `party` (party) | `mode`, `token`, `relayClaims` | the local party state whenever it may have changed: a party token is set locally; `relayClaims`: players a relay lists as party members (claims, never proof) |
| `clan` (clan-ffa) | `mode`, `scope`, `serial`, `t`, `complete`, `keys`, `data` | one sample of the earning player's same-room clan participants whenever a new one exists (about 1 Hz): `scope` an opaque key (1-40 of `A-Za-z0-9_-`) of the exact clan, arena and relay generation, never a raw tag or server token; `serial` rising per scope; `t` the sample time; `keys` `''` for the earning player (exactly once) and an opaque key for each other participant (at most 31); `data` 7 numbers per key: life number (0 for the earning player), flags (1 primary, 2 eligible, 4 alive), committed mass, age of that report at `t` (the receiver's clock), rank (0: none), rank age, players listed. `complete: false`: the source excluded conflicting reports or could not send its own. Remote values are client claims |
| `dyinglight` (dyinglight) | `packet`, `active`, `generation`, `clockMs` | the local Dying Light cycle at the commit, once per update (a second one voids it) |
| `strategy.local` (strategy-local) | `packet`, `sample` (`sampleAt`, `mapReady`, `voiceConnected`, `audioActive`) | the last local Full Map and voice sample, once per update; older than 1,000 ms at the commit, from the future or a second one is no sample (`missing`) |
| `incomplete` (any) | `packet`, `family`, `reason` | the source has no such facts for this update (`unavailable`) or dropped some (`overflow`) |

The update's `world` transaction then carries `observed`: `incomplete` (every requested family the
update lacks: `missing` when no observation came, `overflow`, `unavailable`), and for each requested
family its view (evidence.md "observed"): `source`, `party` and `clanFfa` (the last known; `clanFfa`
only for the earning life that was live when it came), `units`, `ownCells`
(none after a death, and not missing then), `cells`, `eats` and `inputs` (since the previous
transaction). Codes become tokens: owner 1 the life token, 0 `null`; incarnation `n` `<session>.i<n>`
(the token `cells` and `eat.detail` give it too); unit key `k` `<session>.<k>`. A malformed entry is
dropped and its family is `missing` for the update; nothing is repaired or guessed. Observations of
a family not requested are ignored.

**Family bounds.** Per update: `limits.deltasMax` (512) changed cells, `limits.eatsMax` (256) eats,
`limits.ownersMax` local lives, `cellsMax` own cells; `limits.inputsMax` (32) inputs between two
transactions (more: `overflow`). A longer list is `overflow` with an empty view; the update is still
published (a family never voids the derived views).

**Recognition helpers.** Lineage across splits and motion over a few updates are left to the day, on
demand, with `DailyTrophies.authoring.watch` (authoring.md): bounded episodes (64 nodes, 4 at once,
256 identities, 8 samples each) that a day resets at every boundary. No adapter computes ancestry or
motion for a trophy.

### Example: families in an adapter

```ts
// once per committed update n, after its records
const plan = builder.plan(), bit = (name) => 1 << DailyTrophies.families.indexOf(name);
if (plan.generation && !plan.families) return;               // nothing requested: no work at all
if (plan.families & bit('own-cells')) builder.observe({ kind: 'own.cells', packet: n, cells: ownCellsFlat() });   // [inc, x, y, r, mass, ...]
if (plan.families & bit('units')) builder.observe({ kind: 'units', packet: n, keys: [''], data: [alive ? 1 : 2, 1, ownCount, ownMass] });
if ((plan.families & bit('input')) && aimChanged) builder.observe({ kind: 'input', t: aimSentAt, action: 'aim', unit: '', x: aimX, y: aimY });
builder.observe({ ...h(now(), n), kind: 'world', mass, count, intervalMs });
```

A game without some facts says so instead of inventing them: a game with no parties never reports
`party` (the view lists `observe.party` as `missing`, so a day needing it gets no complete view), and
a source whose local units' inputs are not observable reports
`{ kind: 'incomplete', packet: n, family: 'input', reason: 'unavailable' }` while such a unit plays.

**Migration.** Nothing changes for an adapter or a day of contract 1.2: the families are new optional
capabilities, and a subscription without them publishes exactly what it published before (no
`observed`). An adapter offers a family only when it observes it for the modes it lists, and raises
its `supportedMinor` to 3.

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
