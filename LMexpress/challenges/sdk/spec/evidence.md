# Evidence catalogue

Two message layers exist. The adapter publishes `TrophyEvidenceMessage`s to the SDK; the SDK
validates them once and delivers `TrophyDayMessage`s (frames and boundaries) to the active day's
machine. Declarations: `trophy-sdk.d.ts`. Schemas: `schemas/evidence-message.schema.json`,
`schemas/day-message.schema.json`.

## Units and conventions

| Quantity | Unit and rule |
| --- | --- |
| mass | `floor(r * r / 100)` of the radius the server committed; never an interpolated drawing size. Finite, 0 to 1e9. A value that is not a radius is invalid: the adapter sends `gap: invalid` instead |
| `at`, `lo`, `hi`, `intervalMs` | milliseconds of one monotonic clock (`performance.now`); never the wall clock |
| date | the actual UTC date `MM-DD`; the host may map it to a reusable package ID (Legend Mod: `01-DD` monthly). Awards and records retain the actual date |
| tokens | 1-160 characters, opaque, compared for equality within their scope only |
| counts | integers |

Every number is finite. A field that cannot be known is absent, `null` or replaced by a gap, as
each entry below says. Unknown is never "zero", "outside" or "independent".

## Header (every adapter message)

| Field | Meaning |
| --- | --- |
| `generation` | the subscription generation; a message of another generation is rejected |
| `seq` | 1, 2, ... per generation over every kind. A repeated or smaller seq is a duplicate (rejected); a skipped number is a gap (the SDK breaks continuity, then accepts the message) |
| `at` | the commit time. It never decreases; a smaller `at` is a clock fault: the message is dropped and continuity breaks |

Commit time is not action time: two records with the same `at` were committed together, which does
not prove which happened first. Chronology is known only from record order inside one transaction,
or from `event.time-bounds` intervals.

## status

| Field | Meaning |
| --- | --- |
| `session` | random per page load; never reused after a reload |
| `scope` | the earning account scope: stable per account, never a nickname; `''` when none. Scopes never merge |
| `mode` | the adapter mode now (`''` when none); capability offers apply per mode |
| `eligible` | the adapter verified source, mode, assistance and player policy |
| `reason` | why not eligible: `idle`, `source`, `server`, `mode`, `practice`, `replay`, `assisted`, `spectating`, `account`, `unsupported` |

Becoming ineligible ends unfinished attempts at once (boundary `ineligible`); progress already
validated stays. Counterexample: an autoplay or bot toggle MUST produce `eligible: false` before any
transaction it influenced.

## lifecycle

| transition | Fields | Rule |
| --- | --- | --- |
| `life.start` | `stream`, `life`, `spawnConfirmed` | `spawnConfirmed` only for a genuinely new spawn of the earning player; a life already running when observation began is `false` (whole-life objectives must not count it) |
| `life.end` | `stream`, `life`, `cause` | once per life, after its last transaction; `death` comes after the losses of the packet that killed it |
| `reset` | `reason` | world flush, server change or new connection: every token of the old stream is void |
| `combat.settled` | `stream`, `life`, `complete` | `combat.accounting` only. `complete: true` certifies that every loss of that segment was delivered |

## gap

`reason`: `stall` (the update stream stalled longer than the adapter's gap threshold), `fault` (a
packet failed to parse or apply; nothing of it is published), `overflow` (a bound was hit),
`invalid` (a value was not valid), `clock` (time went backwards), `capability` (a promised
guarantee could not be kept). Every sequence that needs complete evidence restarts.

## transaction

One committed world update (`source: 'world'`) or leaderboard packet (`source: 'board'`), whole or
not at all.

| Field | Meaning |
| --- | --- |
| `session`, `scope` | as in status at commit |
| `server`, `connection`, `epoch`, `packet` | opaque server identity, connection generation, world epoch, packet ordinal |
| `stream` | continuity segment: changes at every gap, reset and eligibility change |
| `life` | the earning life |
| `owners` | `local` (the earning life), `units` (every other local life, inactive ones included), `complete` (all local lives listed; only with `ownership`) |
| `complete` | the adapter observed everything its offered capabilities promise for this packet |
| `spawnConfirmed` | the first transaction of a genuinely new life |
| `time` | `{lo, hi}` physical bounds of the packet's events (only with `event.time-bounds`), else `null` |

Families (present only when requested; on a world transaction a requested family is always present,
an empty array meaning "complete, nothing happened"):

### world (`world.mass`, `world.cells`, `world.interval`)

`mass` and `count` of the earning life after the commit. `world.cells` adds `births` (own
incarnations new in this packet) and `cells` (`id` incarnation token, `mass`, `owner`). `world.interval`
adds `intervalMs`, the eligible monotonic time since the previous world transaction of the same
life and stream: 0 at the first one and after a gap, never more than the adapter's gap threshold.
Counterexample: a cell count rising by one is not a split.

### rank (`rank.fresh`)

On every world transaction: `owner` (the life the rank belongs to, or `null`), `rank` (integer >= 1
or `null` = unknown), `fresh`, `population` (ranked players known to exist), `epoch` (changes at
any rank, freshness, population, outside-marker or eligibility transition). `null` is never
"outside the top".

Revision 2 adds two fields, delivered only to days requiring `rank.fresh` at revision 2:

| Field | Meaning |
| --- | --- |
| `listed` | the rows of the fresh leaderboard the rank comes from; 0 when not fresh |
| `outside` | `true` only when the leaderboard is fresh, was committed during this life while the earning life was alive, lists `listed` rows and none of them is the earning life's, and the earning life is alive at this commit (it has own cells). `rank` stays `null`: only `rank > listed` is proven, never the exact rank |

Counterexamples: a leaderboard seen before the life started, between two lives or after a death is
never `outside` (a spawn or a death is not a rank); a stale leaderboard is `fresh: false`,
`listed: 0`, `outside: false`; a leaderboard listing fewer rows than a day's threshold proves only
`rank > listed`, not a rank above that threshold.

### board (`rank.listed`)

Board transactions only. `rank` 1..`listed`, or 0 = the packet lists `listed` rows and none is the
player's (confirmed outside them; the exact rank stays unknown). `intervalMs` and `worst`: eligible
time between two listed observations of the same life and stream with a fresh world at both ends,
and the worse of the two ranks; 0 when not credited. Time at rank 1 is also top-3 and top-10 time;
never add one interval twice to one metric.

### consumption (`consumption.own`)

What the earning life's cells consumed or lost, by category only, in packet order: `eat` (`target`
food, virus, ejected, cell, ownUnit), `loss` (`by` cell, virus, ownUnit, unknown), `merge`, and
`own.added` / `own.removed` (cells that appeared or left without an eat record; cause unknown).
`mass` is the victim's mass before the eat (first or last mass for own.added / own.removed).
Counterexamples: an `eat` of a `cell` is a consumed cell, not a killed player; `ownUnit` is the
player feeding himself, never combat; `own.removed` is not a merge.

### combat (`combat.eats`, `combat.accounting`, `merge.natural`)

Records `{victim, eater, victimOwner, eaterOwner, kind, mass}` with incarnations and owners resolved
before the commit mutated anything. `enemy`: a local cell ate an independent player's cell; `loss`:
an independent cell ate a local cell; `merge`: local ate local; `unknown-loss`: a local cell was
consumed by an eater that is not known (`eaterOwner: null`). Independent means "not any local
life", proven by the protocol, never by a name. Same-account feeding is never independent combat.
An adapter may give each remote cell incarnation its own owner token: unequal remote owners then
prove only that neither is a local life, never that they are different players, and a day must not
read more into them.

### splitInteractions (`split.confirmed`, `virus.remote`, `interference`)

`split` (server-confirmed physical split: `owner`, `action`, `children` incarnations, `beforeMass`,
`beforeCount`), `loss` (with `eaterMass`), `virus` (an independent cell consumed a pre-existing
ordinary virus: `ordinaryNearby`, `beforeMass`), `capture`, `unknown-loss`. A split request is not a
split; a virus seen near a cell is not a pop. When the protocol does not confirm splits itself, a
`split` is reported only for new own cells that the server sent and that exactly one split step of
the pending requests, and nothing else the adapter can observe, explains; new own cells that more
than one cause or no cause explains make the transaction `complete: false`. Exactly one step is
proven by one pending request and no more new cells than cells before, or, with more than one
request pending, by one own cell before and one new cell (a split makes at most one new cell of each
cell, so two steps of one cell make two or three); the split then answers the oldest request and the
later ones stay pending. A split names no request: which one the server acted on is never claimed.
A confirmed split comes first in its transaction.

### cooperativeMotion (`jump.motion`, `party.ownership`, `split.lineage`, `event.time-bounds`)

Ordered `begin`, `donor-split`, `jump`, `transfer`, `kill` and `interference` observations, each with
`[lo, hi]` bounds, plus `alive` (post-commit living owners) and `donorLeaves` (the donor's remaining
fragments). `begin` selects a correlated candidate (attacker, donor, target), not a maneuver: the
day decides. A bound qualifies a timing condition only when `latest.hi - earliest.lo` is within the
limit and the order is proven; equal packet timestamps never prove chronology.

### observed (`observe.*`, contract 1.3.0)

World transactions only, when the day requires at least one observation family (observations.md
"Families"). `incomplete`: `{family, reason}` for every requested family the packet lacks (`missing`:
not observed for this packet, or a malformed entry was dropped; `overflow`: some were dropped;
`unavailable`: the source has no such facts now); an empty array means every requested family is
whole. Then, per requested family:

| Field (capability) | Content |
| --- | --- |
| `source` (`observe.source`) | `revision`, `game`, `protocol`, `mode`, `cellsMax`, `features`, `border` (`{minX, minY, maxX, maxY}` or `null`): the last profile the source reported; `revision` changes when any of it changes |
| `units` (`observe.units`) | per local life after the commit: `life` token, `earning`, `state` (`alive`, `dead`, `connecting`, `reconnecting`, `unknown`), `input` (the player's input goes to it now), `cells`, `mass` |
| `ownCells` (`observe.own-cells`) | the earning life's cells after the commit: `id` incarnation token, `x`, `y`, `r`, `mass`; empty after a death |
| `cells` (`observe.cell-deltas`) | the cells the packet changed: `id`, `change` (`add`, `update`, `removed`, `eaten`), `type` (`player`, `virus`, `ejected`, `food`, `other`), `owner` (the earning life or `null`), and `x`, `y`, `r`, `mass` when known (removed and eaten: the last committed values) |
| `eats` (`observe.consumption`) | the packet's eats before it changed anything: `victim`, `eater` (`null`: not in view), `victimType`, `eaterType`, `victimOwner`, `eaterOwner`, `mass`, `eaterMass` (`null`: unknown), and `vx`, `vy`, `ex`, `ey` when known |
| `inputs` (`observe.input`) | the inputs sent since the previous world transaction: `action` (`split`, `eject`, `aim`), `life`, `t`, and the target `x`, `y` when known; revision 2 (contract 1.11.0): `device` (`touch`, `mouse`, `pen`, `keyboard`, `unknown`) |
| `party` (`observe.party`) | `mode`, `token`, `relayClaims`, `membership` (`claimed` when a relay lists members, else `unknown`) |
| `clanFfa` (`observe.clan-ffa`) | `mode`, `provenance` (`relay-claimed`), `scope` and `localParticipant` tokens, `serial`, `at`, `intervalMs` (a difference of `mono()` times, so possibly fractional; 0 unless the previous sample was of the same scope and life, serial one less, both `complete`, at most 2,000 ms before), `complete`, `members` (at most 32: `participant`, `life`, `primary`, `eligible`, `alive`, `mass`, `ageMs`, `rank` 1..`listed` or `null`, `rankAgeMs`, `listed`; exactly one is the `localParticipant`, whose `life` is the earning life) |

Owners are the earning life's token or `null`: `null` is unknown, never "independent" (a day proves
independence with `ownership` and `combat`). An input is an intent: nothing proves that the server
acted on it. A family is never derived from another, and a position is never a drawing.
Counterexamples: a `removed` cell was not eaten (it left the view or ended: a source that cannot tell
them apart, as Agar.io, never says which); `relayClaims` never proves a party
member; a `clanFfa` member other than the local participant is a client claim carried by a relay (its
account, clan and arena are what its own client reported; nothing proves it played honestly), and a
day must treat stale (`ageMs`), incomplete or conflicting samples as no evidence; an `eats` entry with an `eater` of `type` `player` and owner `null` may still be a local unit's
cell when the frame's `ownedLives` lists units.

Contract 1.6.0 and 1.7.0 add two fields:

| Field (capability) | Content |
| --- | --- |
| `dyingLight` (`observe.dyinglight`) | `active`, `generation` (a non-negative integer), `clockMs` (the cycle's own clock): the local cycle at the commit |
| `localStrategy` (`observe.strategy-local`) | `sampleAt` (`mono()` time, at most 1,000 ms before the commit, never after it), `mapReady`, `voiceConnected`, `audioActive` (true only with both others) |

### assistance (`assistance.none`, contract 1.8.0)

World transactions of a subscription requiring `assistance.none` carry `assistance`: `complete` and
`unassistedSinceSpawn`; `unassistedSinceSpawn` is true only with `complete`. `complete: false` is unknown
(no probe, a probe that threw or contradicted itself, a joined life, a gap the adapter could not audit
through, a hidden tab), never proof either way. A stall (a late update, none lost) is no such gap when the
adapter audited through it (Legend Mod since #238 DC-C01); the day's settlement still decides the stalled stretch. Frames of such a day carry the same `assistance`. No other day receives it.

### competition (`observe.mode-competition`, contract 1.5.0)

A transaction with `source: 'competition'` carries `competition` and no world, board or observed view;
a day requiring the capability gets only these frames (any other source breaks continuity).

- `mode: 'agario.teams'`: `team` (the server colour of all own cells), `share` (0..1, the team's part of
  the committed team pie, at most 3 s old), `captures` (masses of enemy-team cells eaten in this update,
  at most 256), `mass` and `count` (1..16) of the own cells, `intervalMs` (at most 1000; 0 after a gap).
- `mode: 'agario.battleroyale'`: `round` (opaque), `phase` (`start`, `playing`, `result`, `abort`),
  `startPlayers` (2..10000, the population when the round started), `place` (1..`startPlayers` only on
  `result`, else 0). A round may outlive the own cells; a reconnect or a world reset aborts it.

Both are committed facts of the main connection, never read from an FFA leaderboard; `complete` is always
true (an incomplete update is a gap). Negotiation refuses the capability to an adapter below minor 5.

## Day messages (SDK to day)

`frame`: `kind`, `version: 1`, `stream`, `life`, `seq` (1, 2, ... per machine, consecutive),
`at`, `localLife`, `ownedLives` (`[owners.local, ...owners.units]`), `eligible`, `continuity`
(= the transaction's `complete`), `spawnConfirmed` and exactly the families the day required.
The SDK enforces the promise of `ownership`: when the day requires it, directly or through a
capability that requires it, a transaction whose `owners.complete` is not `true` delivered less than
its offers promise, so its frame has `continuity: false`, exactly as an incomplete transaction.

`boundary`: the same identity header and `reason`: `gap`, `life-end`, `reset`, `ineligible` or
`combat-settled` (with `complete`). A boundary is delivered only after at least one frame since the
previous boundary, with that frame's identity; it resets unfinished attempts.

Ordering guarantee: day messages arrive in adapter order; inside a frame, records keep packet order.
A world transaction without a required family is malformed (dropped, a gap boundary instead); a
board transaction is delivered only to days that require `rank.listed`.

Every day message is a frozen copy: no engine object, cell or array of the adapter is ever passed
through.
