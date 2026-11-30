# Multibox

Several players of one person (P1-P6), each on its own connection, plus the Full Map and in-game
spectator connections they share code with. Layer and state overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `mb-players.js`: the player registry `lmMbPlayers`, the selection operation
  (`lmMbPlayers.selectPlayer`), the focus writer (`lmSetMbUnit`), the lifecycle state machine
  (`unitState`, `unitTo`, `unitTable`), death scope, status, the profile index (`lmMbProfileIdx`).
- `../app/app-core.js` `application._lmMbFocus` (the user branch of `selectPlayer`) and
  `../app/app-menu.js` `application.ensureMbSlots` (profile allocator).
- `mb-ghosts.js` (cell identity, source staleness, ghost cells), `mb-food-dedup.js` (frame hide step,
  food deduplication across connections, `lmSrcContributes`), `mb-camera-hud.js` (rings, play gate,
  camera boxes, `lmActiveUnit`).
- Units and tiles themselves: `Spect` in `../../spect.js` (`addBox` adds a player).

## Responsibilities

- Slots: P1 is the main client (`window.legendmod`); P2-P6 are `Spect` units with `player === true`.
- The selected player and the routing of input to it.
- One profile (skin, nickname) per player.
- Full Map / in-game spectators (`Spect` with `player` false) as world sources, never as players.

## Invariants

- `lmSetMbUnit` is the ONLY writer of `window.multiboxPlayerEnabled`. It also sets
  `lmMbPlayers.activeSlot`, bumps `lmMbPlayers.focusSeq` (an action bound at a key press ends at any
  switch) and emits LMEvents `multiboxSwap` once per real change.
- One selection operation, `lmMbPlayers.selectPlayer(target, why)` (target: slot id 1-6, a player
  object, or null for P1), with two explicit kinds by `why`:
  - the user's choice, `'roster'` (roster chip: `application.mbSelectPlayer`), `'switch'` (Tab,
    middle click, the pad: `application.mbSelectAdjacent`), `'api'` / `'user'` (scripts): goes to
    `application._lmMbFocus`, which may ask a dead unit's respawn and lets the choice wait for its
    spawn or its place on the map;
  - automatic, never a spawn: `'death'` (a unit's or P1's death, the switch after it), `'lost'`
    (the unit in focus has no life, beforecalculation), `'disconnect'` / `'removed'` (the camera
    fallback of a lost or removed unit), `'later'` (a focus due once the unit's place is known or
    its first spawn came: `lmMbFocusLater`, `_lmFocusWait`): `lmSetMbUnit`.
  Not selections and calling `lmSetMbUnit` directly: its own check `lmMbFocusCheck` (a focus left
  on a unit gone), and the resets to P1 when the session ends or P1 plays (server change and
  multibox off in `economy-handlers.js`, `sendNick` in `ws-client.js`, Practice). `selectWhy` /
  `selectCount` record the last selection.
- The focus goes only to a valid unit of ours that is not offline (`lmMbUnitValid`, `lmMbStatus`);
  otherwise it falls back (`lmMbFallbackUnit`).
- `lmMbProfileIdx` only reads and returns -1 for an unassigned slot (the player keeps the default look);
  `application.ensureMbSlots` is the one place that gives a slot a profile; no slot plays another
  slot's profile.
- At most `LM_MB_MAX_PLAYERS` (6) players; the setting `multiboxAmount` (default 2, range 2-6, read by
  `lmMbCapacity`) limits Add Player. A unit keeps its slot for its whole life, reconnects included;
  no slot is renumbered. `lmMbPlayers.attach` refuses a unit that is not `player === true`.
- Each connection has its own coordinate transform (`spect.js` "Coordinates" comment); a Full Map source
  contributes only from its first world update and not while stalled or dead (`lmSrcContributes`).
- Which copy of a matched cell is drawn is decided apart from the matching (`_lmMbOutranks`, the hide
  step's ranks `_lmMbSrcQ.rank`): own cells always; then, of the sources whose world update is not
  more than `LM_SRC_STALE_MS` behind the newest one (`_lmMbSrcQ.low`), the controlled unit
  (`_lmMbSrcQ.ctl`), the main connection, the copy drawn last frame, the lower number; a source
  behind only after those, and its unmatched copies are not drawn inside a fresh view of a source in
  step. A change of the drawn copy keeps the drawn trajectory (`lmMbHandoff`). Input
  (`lmMbCanSteer`) does not read packet age.
- A Full Map tile stalled for `Spect.LM_TILE_RENEW_MS` (10 s) is renewed (its socket closed, onclose's
  backoff reconnects it). The grid's health is computed once per tile tick round (`Spect._lmTileGroupNow`,
  no timer of its own; `lmFullMapHealth().group`): when at least half of the tiles go silent together (3 or more, or 2 with the main socket
  silent too or after a gap in the ticks; silent: no world update,
  camera or ghost list for `LM_TILE_STALE_MS`: a frozen page, an outage) a silent tile's renewal waits
  `LM_TILE_GROUP_HOLD_MS` (10 s), then one per `LM_TILE_RENEW_GAP_MS` (1 s); an isolated stall is renewed
  as before. The tile states, coverage and contribution are not changed by it (stalled stays stalled), and
  failed / refused / captcha tiles and players are never counted or reconnected by it.
- The socket messages of the Full Map tiles (not the players, the main connection or the in-game
  spectator) wait in one queue in arrival order (`Spect#_lmTQPut`, from the socket's onmessage of
  `connect()`) and are handled in MessageChannel slices of `Spect.LM_TILE_Q_MS` (2 ms; 0: off, each
  handled in its own socket event), so the input, the cursor timers, the frame and the players' packets
  run between two slices. Every message is handled in order (world updates are deltas: nothing is
  dropped or merged); one of a socket closed or replaced since (onclose, connect, closeConnection: Full
  Map off, a server change) is not. Its stamps (`_lmWorldAt`, `_lmCamAt`, `_lmGhostTime`) are the time
  it is handled, as before the time the page ran its socket event; the wait is bounded: a message that
  waited `Spect.LM_TILE_Q_LAG_MS` (80 ms, under `LM_SRC_STALE_MS` and the stall rules) is handled in the
  current slice, `Spect.LM_TILE_Q_MAX` messages queued are handled at once. Timing:
  `developers/bench/netbench.js --loop`.
- Each unit's lifecycle state (`_lmUnitState`) has one writer, `lmMbPlayers.unitTo` (see
  "Lifecycle" below); do not write it anywhere else.

## Lifecycle

`lmMbPlayers.unitState(p)` (`mb-players.js`) derives one state number from the flags the code keeps;
it writes nothing. Each unit (`player === true`) also carries its written state `_lmUnitState`
(`_lmUnitWhy`, `_lmUnitAt`), with one writer, `lmMbPlayers.unitTo(u, next, why)`, built as the main
connection's `_lmConnTo` (ws-client.js): a step not in `unitTable` is counted (`lmCounters`
`mbIllegalUnitStep`, `lmMbPlayers.illegalSteps`, `illegalLast`), warned once per pair in developer
mode and still applied. spect.js calls it through `Spect._lmUnitSync(why)` (= `unitSync`: the state
the flags give now) right where those flags change: connect, onopen, the cipher key (241) and hello
(242), onerror's close, onclose (also its give-up), closeConnection, `_lmPendLogin` / the reconnect's
takeover / `_lmLoginEnd` / `lmMbLoginDone`, `_lmSpawn`, `_lmArmAutoResp` (and each run of its timer),
`_lmFocusDrop`, `_lmWorldReset`, `_lmOwnLost` (cells back, a death), `_lm102` (a game over),
`respawn`, the life start (`_lmAdoptOwn`); `lmMbRemoveUnit` after a removal. This round the flags
stay the source of every decision, so the written state equals `unitState(u)` after every step
(`lmMbPlayers.stateDrift()` counts the units where it does not). `stateNames[n]` / `stateName(p)` are
for debugging. P1 has no written state (its connection machine `_lmConnState` and `LM.play`); a
Full Map tile or the in-game spectator (`player` false) never has a life and is not written.

| # | State | Unit (P2-P6) read from |
|---|---|---|
| 0 | NONE | no object (P1: connection idle, not playing) |
| 1 | CONNECTING | `socket.readyState` 0 |
| 2 | HANDSHAKE | open, `_lmSpawnReady()` false (agar.io: no client key or hello 242 yet) |
| 3 | LOGIN_WAIT | `window.MultiPending === unit && _lmPendBound()` |
| 4 | LOBBY | ready, no life pending or waiting (never lived, or dead without `_lmDeadIdle`) |
| 5 | SPAWN_REQUESTED | first spawn went out on this socket (`_lmLife` 0, `_lmSpawnGen === connectionGeneration`) |
| 6 | ALIVE | `active === true` |
| 7 | RESET_WAIT | alive, `_lmResetGen === connectionGeneration` (ClearAll 18 / ClearOwned 20; until the next accepted world update with own cells, or its death) |
| 8 | DEAD_IDLE | dead after a life, `_lmDeadIdle`, nothing pending |
| 9 | RESPAWN_REQUESTED | dead after a life: `_lmRecovered()`, an auto/manual respawn timer, or `_lmIdleReq` of this socket |
| 10 | RECONNECTING | no socket (or closing) and `reconnectTimer`, not `closedByUser` |
| 11 | FAILED | no socket, no timer (gave up after 8, not opened: private room / replay); tile `failed` / `refused` / `captcha` |
| 12 | REMOVED | `_lmRemoved`, or `closedByUser` without a socket |
| 13 | OBSERVING | spectator open and past its handshake |
| 14 | STALLED | spectator open, no fresh view for `LM_TILE_STALE_MS` |

Invariants: `lmMbPlayers.checkInvariants()` returns how many are broken now (0: none), per kind in
`invCounts` (names `invNames`), the first in `invFirst` / `invUnit`; it allocates nothing.
`lmMbPlayers.watchInvariants(ms)` runs it and `stateDrift()` on a timer (developer use, off by
default; 0 stops) and adds what they find to `lmCounters` `mbInvariantViolations`.

| Kind | Forbidden combination |
|---|---|
| deadIdleSpawnSent | dead, `_lmDeadIdle`, and a spawn request for this death already went out (`_lmRecovered()`) |
| removedHolds | a `_lmRemoved` unit still in `spects` (so still holding its socket, timers or slot) |
| slotMismatch | a slot's unit with another `slotId`, not a player, also reserved, not under its source in `bySource`, not in `ordered` or `spects`, in two slots; `ordered` / `bySource` sizes not the slot count |
| focusInvalid | the focus on a spectator, a REMOVED or FAILED unit, or `activeSlot` not naming the focused slot (1 without focus) |
| loginOrphan | `MultiPending` a unit removed, closed, without socket and reconnect, or not in `spects` |
| aliveNoCells | alive without own cells after an accepted world update (`_lmWorldAt`) outside the 5 s reset grace |
| staleReset | alive with `_lmResetGen` of another socket |
| aliveNoSocket | alive without a socket, or closed by the user |
| autoRespAlive | alive with the death's auto / manual respawn timer armed |
| genAhead | `_lmSpawnGen`, `_lmAutoRespGen`, `_lmIdleReq` or `_lmPendGen` newer than `connectionGeneration` |
| tokenSlotEmpty | `tokenSlot` naming an empty slot |

Event invariants (checked against the transition table, not a state): a world update the parser
rejected and a game over of an older life or socket change nothing (no row has them). Both were
broken on 0e2bc9166 (handoff 2026-11-30 sections 2-3, P0-A / P0-B) and are closed by HP0 (46bc751dd):
`mbdeath.js` section 10c (`LC_P0_OPEN` false) requires the step refused and no invariant broken.

Transitions: `lmMbPlayers.unitTable`, rows `[from, why, to]` (-1: any state), the shape of
ws-client.js `_lmConnTable`; `unitStepOk(from, why, to)` reads it. A step from a state to itself is
always legal. Main rows: `connect` -> CONNECTING (refused: FAILED); `socket open` -> HANDSHAKE (a
private server: straight to LOBBY / DEAD_IDLE / RESPAWN_REQUESTED); `hello` -> LOBBY,
SPAWN_REQUESTED, LOGIN_WAIT, DEAD_IDLE or RESPAWN_REQUESTED; `login answer` / `login end` out of
LOGIN_WAIT; `own cell` SPAWN_REQUESTED / RESPAWN_REQUESTED / LOGIN_WAIT -> ALIVE; ALIVE
`world reset` -> RESET_WAIT, `cells back` -> ALIVE; ALIVE / RESET_WAIT `death`, `world update` or
`game over` (same life) -> DEAD_IDLE / RESPAWN_REQUESTED; DEAD_IDLE / LOBBY `respawn`,
`auto-respawn`, `game over` -> RESPAWN_REQUESTED (LOBBY: SPAWN_REQUESTED); RESPAWN_REQUESTED
`request refused` -> DEAD_IDLE; any `socket close` -> RECONNECTING / FAILED; RECONNECTING
`retry timer` -> CONNECTING, `retries over` -> FAILED; any `remove` -> REMOVED. Not in the table
(counted): a spawn nobody asked for (DEAD_IDLE -> ALIVE), any change on `world rejected`,
`game over (old life)`, `game over (old socket)`.

Tests: `mbdeath.js` 10c (real spect.js: respawn / drop / ClearAll / ClearOwned scenarios, the P0
reproductions; the written state equals the derived one after every step, no illegal step),
`mbswap.js` "LC" / "SM" (the multibox scene: switches, deaths, respawn, reconnect, removal, Add
Player, Full Map off / on; every selection through `selectPlayer`; the operation itself),
`ingamespect.js` 27 (real spect.js and multibox start: socket, login popup, give-up, guest unit,
Full Map tiles, removal; written equals derived, no illegal step).

## Entry points

- `lmMbPlayers.selectPlayer(target, why)` (the selection), `application.mbSelectPlayer(slot)` /
  `mbSelectAdjacent(dir)` (its wrappers), `lmSetMbUnit(unit, sp)` (the focus writer),
  `application._lmMbFocus(sp)` (the user branch), `lmActiveUnit(lite)`, `getActiveSpect(n)`.
- `lmMbPlayers.get(slot)`, `getBySource(n)`, `isCurrent(sp)`, `count()`, `reserve()`, `attach(sp)`,
  `release(slot, epoch)`.
- Lifecycle: `lmMbPlayers.unitState(p)`, `stateName(p)`, `unitTo(u, next, why)`, `unitSync(u, why)`,
  `unitTable`, `unitStepOk`, `stateDrift()`, `checkInvariants()`, `watchInvariants(ms)`.
- `lmMbAlive(p)`, `lmMbStatus(p)` ('alive', 'dead', 'connecting', 'offline'), `lmDeathScope(unit)`.
- `lmMbProfileIdx(p)`, `application.ensureMbSlots()`, `application.mbSlots`.
- Events for scripts: `multiboxSwap`, `death` ([developers/LMEvents.md](../../../../developers/LMEvents.md)).

## Verification

`node developers/tests/<name>.js`: `mbswap.js`, `mbring.js`, `mbdeath.js`, `mbtwin.js`, `linesplit.js`,
`mainflush.js`, `profiles.js`; Full Map and spectators: `fullmaplifecycle.js`, `fullmapfood.js`,
`fullmaptwin.js`, `ingamespect.js`, `spectcoords.js`, `debugviewports.js`.
