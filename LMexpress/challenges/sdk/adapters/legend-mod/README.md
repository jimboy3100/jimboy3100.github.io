# Legend Mod adapter

`legend-mod-adapter.ts` (generated `legend-mod-adapter.js`, global `LMTrophyAdapter`) is the only
Legend Mod part of the Daily Trophy SDK. `createLegendModAdapter(observation)` returns a
`TrophyGameEvidenceAdapter` plus three calls for the collector of `../../../core/live-game.ts`:
`record(evidence)` (each API 2 collector record, in order), `flush()` (end of the leaderboard hook)
and `statusChanged()`. It reads nothing of the engine itself; the collector's hooks (world update,
leaderboard, lifecycle) stay where they are and work exactly as for API 2.

`LMTrophyAdapter.v2Descriptor` holds the API 2 collector's offers (`source.agario.ffa`, `evidence.*`),
negotiated by `live-game.ts` for API 2 days, so Legend Mod's offers have one place.

## Offers (mode `agario.ffa`, revision 1)

| Capability | From the collector |
| --- | --- |
| `source.agario.live` | P1 (the main connection) of an official Agar.io FFA server; Practice, replay, autoplay, bots, other servers and modes, and the time between lives are `eligible: false` (`statusNow` in live-game.ts) |
| `lifecycle` | `life.start` (`spawnConfirmed` = not `joined`), `life.end` with the collector's cause, `reset` when the connection generation or world epoch changes |
| `world.mass` | own mass and cell count of every committed update (`world` records) |
| `world.interval` | the collector's credited interval `dt` (gap-bounded: 6 update intervals, 250 ms to 1 s) |
| `consumption.own` | the update's `eat`, `loss`, `merge`, `own.added`, `own.removed` records, staged before the eat mutates the victim and published after the commit |
| `rank.listed` | the own row of a committed leaderboard packet with the collector's credited `rank.time` interval |

These are the guarantees API 2 already relies on. **Certification is outstanding**: real protocol
captures and browser measurements (`../../spec/adapter.md` "Certification",
`../../spec/performance.md` "Measuring") must confirm each offer before a day relying on it is
published.

## Declared unavailable

| Capability | Why Legend Mod cannot prove it today |
| --- | --- |
| `ownership` | no complete registry of every local life as incarnation tokens: Multibox units and spectator tiles are separate connections; `owners.complete` is always false |
| `world.cells` | cells are known by reused wire ids, not incarnation tokens; needs `ownership` |
| `combat.eats` | the protocol does not send the owner of a remote cell; owners would be inferred from names or skins |
| `combat.accounting` | needs `combat.eats`; no certified loss accounting per segment |
| `merge.natural` | a merge record cannot be told from other own-cell consumption without split lineage |
| `rank.fresh` | rank comes only from leaderboard packets (`rank.listed`), not as a fresh snapshot on every world update |
| `split.confirmed` | the server does not confirm splits; only key presses and new own cells are seen |
| `virus.remote` | which independent cell consumed a virus is not proven |
| `interference` | negative and unknown events of the split and cooperative families are not observed |
| `party.ownership` | party members are not server-proven identities |
| `split.lineage` | no parent and child lineage of splits |
| `jump.motion` | no ordered cooperative motion observations |
| `event.time-bounds` | only packet arrival times are known, not physical event bounds |
| `source.agario.party` | the collector observes FFA only |

Nothing is inferred to fill these gaps; a day that needs one is `unavailable` on Legend Mod with
these reasons (`diagnostics().missing`, reason `declared`).

## January 1-3 candidates (`../../candidates/`)

| Day | Offered | Missing (all declared unavailable) |
| --- | --- | --- |
| 01-01 | `lifecycle`, `source.agario.live` | `combat.accounting`, `combat.eats`, `merge.natural`, `ownership`, `rank.fresh`, `world.cells` |
| 01-02 | `lifecycle`, `source.agario.live`, `world.mass` | `combat.eats`, `interference`, `ownership`, `split.confirmed`, `virus.remote` |
| 01-03 | `lifecycle`, `source.agario.live` | `combat.eats`, `event.time-bounds`, `interference`, `jump.motion`, `ownership`, `party.ownership`, `source.agario.party`, `split.confirmed`, `split.lineage` |

All three are unavailable on Legend Mod. Making any of them available needs collector work in the
engine (incarnation tokens, a complete local ownership registry across P1-P6, protocol-proven
remote owners or none, split confirmation and lineage, party identities, time bounds), each proven
by captures; the days themselves must not be relaxed.

## Translation

- Tokens: life `<session>.l<life>`; stream `<session>.c<connection>.e<epoch>.s<segment>`; server
  `<session>.c<connection>` (opaque; the connection generation, not a host name). The segment
  changes at every life start, gap, reset and status change.
- A world record becomes one `transaction` with the consumption records of the same packet. A
  packet whose records overflowed (more than 256) or whose evidence was invalid publishes no
  transaction (a gap instead). A death publishes the packet's losses as a transaction with mass 0,
  then `life.end`.
- A `rank` record and the `rank.time` that follows it become one `board` transaction (`flush()`
  publishes a rank without a credited interval).
- `at` is the record's commit time, never smaller than the previous message's.
- Families are built only when the subscription requests them; status and lifecycle always.

Tests: `node developers/tests/trophy-sdk.js` (offers, unavailable reasons, January 1-3 gaps,
translation of collector records into canonical messages accepted by the SDK).
