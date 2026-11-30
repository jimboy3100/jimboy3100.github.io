# Multibox

Several players of one person (P1-P6), each on its own connection, plus the Full Map and in-game
spectator connections they share code with. Layer and state overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `mb-players.js`: the player registry `lmMbPlayers`, the focus (`lmSetMbUnit`), death scope, status,
  the profile index of a player (`lmMbProfileIdx`).
- `../app/app-core.js` `application._lmMbFocus` (user selection) and `../app/app-menu.js`
  `application.ensureMbSlots` (profile allocator).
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
- Two selection routes: `application._lmMbFocus` = user selection and manual respawn (a dead unit
  chosen to spawn again); `lmSetMbUnit` = any focus change, no spawn.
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
- Player lifecycle: observe-only today (see "Lifecycle" below). The owner approved the state machine
  for the next round; one canonical `selectPlayer` operation is still not decided. Today's selection
  routes are the two above; do not add another.

## Lifecycle (observe-only)

`lmMbPlayers.unitState(p)` (`mb-players.js`) derives one state number from the flags the code already
keeps; it writes nothing, so nothing behaves differently. `lmMbPlayers.stateNames[n]` /
`stateName(p)` are for debugging only. P1 is read from `LM._lmConnState` (ws-client.js) and `LM.play`;
a Full Map tile or the in-game spectator (`player` false) never has a life.

| # | State | Unit (P2-P6) read from |
|---|---|---|
| 0 | NONE | no object (P1: connection idle, not playing) |
| 1 | CONNECTING | `socket.readyState` 0 |
| 2 | HANDSHAKE | open, `_lmSpawnReady()` false (agar.io: no client key or hello 242 yet) |
| 3 | LOGIN_WAIT | `window.MultiPending === unit && _lmPendBound()` |
| 4 | LOBBY | ready, no life pending or waiting (never lived, or dead without `_lmDeadIdle`) |
| 5 | SPAWN_REQUESTED | first spawn went out on this socket (`_lmLife` 0, `_lmSpawnGen === connectionGeneration`) |
| 6 | ALIVE | `active === true` |
| 7 | RESET_WAIT | alive, no own cell, `_lmResetGen === connectionGeneration` (ClearAll 18 / ClearOwned 20) |
| 8 | DEAD_IDLE | dead after a life, `_lmDeadIdle`, nothing pending |
| 9 | RESPAWN_REQUESTED | dead after a life: `_lmRecovered()`, an auto/manual respawn timer, or `_lmIdleReq` of this socket |
| 10 | RECONNECTING | no socket (or closing) and `reconnectTimer`, not `closedByUser` |
| 11 | FAILED | no socket, no timer (gave up after 8, not opened: private room / replay); tile `failed` / `refused` / `captcha` |
| 12 | REMOVED | `_lmRemoved`, or `closedByUser` without a socket |
| 13 | OBSERVING | spectator open and past its handshake |
| 14 | STALLED | spectator open, no fresh view for `LM_TILE_STALE_MS` |

Invariants: `lmMbPlayers.checkInvariants()` returns how many are broken now (0: none), per kind in
`invCounts` (names `invNames`), the first in `invFirst` / `invUnit`; it allocates nothing.
`lmMbPlayers.watchInvariants(ms)` runs it on a timer (developer use, off by default; 0 stops) and adds
what it finds to `lmCounters` `mbInvariantViolations`.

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

Planned transitions: `lmMbPlayers.unitTable`, rows `[from, why, to]` (-1: any state), the shape of
ws-client.js `_lmConnTable`, for a later single writer `_lmUnitTo(next, why)` (an illegal step counted
and still applied, as `_lmConnTo`). A step from a state to itself is always legal.
`unitStepOk(from, why, to)` only reads it today. Main rows: `add` / `connect` -> CONNECTING;
`socket open` -> HANDSHAKE (a private server: straight to LOBBY / DEAD_IDLE / RESPAWN_REQUESTED);
`hello` -> LOBBY, SPAWN_REQUESTED, LOGIN_WAIT, DEAD_IDLE or RESPAWN_REQUESTED; `login answer` /
`login end` out of LOGIN_WAIT; `own cell` SPAWN_REQUESTED / RESPAWN_REQUESTED -> ALIVE; ALIVE
`world reset` -> RESET_WAIT, `cells back` -> ALIVE; ALIVE / RESET_WAIT `death`, `world update` or
`game over` (same life) -> DEAD_IDLE / RESPAWN_REQUESTED; DEAD_IDLE `respawn`, `auto-respawn`,
`game over` -> RESPAWN_REQUESTED; RESPAWN_REQUESTED `request refused` -> DEAD_IDLE; any
`socket close` -> RECONNECTING / FAILED; RECONNECTING `retry timer` -> CONNECTING, `retries over` ->
FAILED; any `remove` -> REMOVED. Not in the table (would be counted): a spawn nobody asked for
(DEAD_IDLE -> ALIVE), any change on `world rejected`, `game over (old life)`, `game over (old socket)`.

Tests: `mbdeath.js` 10c (real spect.js: respawn / drop / ClearAll / ClearOwned scenarios, the P0
reproductions), `mbswap.js` "LC" (the multibox scene: switches, deaths, respawn, reconnect, removal,
Add Player, Full Map off / on), `ingamespect.js` 27 (real spect.js and multibox start: socket, login
popup, give-up, guest unit, Full Map tiles, removal).

## Entry points

- `lmSetMbUnit(unit, sp)`, `application._lmMbFocus(sp)`, `lmActiveUnit(lite)`, `getActiveSpect(n)`.
- `lmMbPlayers.get(slot)`, `getBySource(n)`, `isCurrent(sp)`, `count()`, `reserve()`, `attach(sp)`,
  `release(slot, epoch)`.
- `lmMbAlive(p)`, `lmMbStatus(p)` ('alive', 'dead', 'connecting', 'offline'), `lmDeathScope(unit)`.
- `lmMbProfileIdx(p)`, `application.ensureMbSlots()`, `application.mbSlots`.
- Events for scripts: `multiboxSwap`, `death` ([developers/LMEvents.md](../../../../developers/LMEvents.md)).

## Verification

`node developers/tests/<name>.js`: `mbswap.js`, `mbring.js`, `mbdeath.js`, `mbtwin.js`, `linesplit.js`,
`mainflush.js`, `profiles.js`; Full Map and spectators: `fullmaplifecycle.js`, `fullmapfood.js`,
`fullmaptwin.js`, `ingamespect.js`, `spectcoords.js`, `debugviewports.js`.
