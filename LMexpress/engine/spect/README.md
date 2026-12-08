# Spect unit

The `Spect` class (`../spect.js`) and the fourteen classic scripts of this folder that were split out of it
(#80, `net-tick.js` added by PERF-09). A `Spect` object is one extra game connection with its own
socket: a multibox player P2-P6 (`player === true`), the in-game spectator or a Full Map tile. What
those connections mean for the player (slots, focus, lifecycle, source ranking, the tile queue) is
the [multibox README](../core/multibox/README.md); layers and load order: [ARCHITECTURE.md](../../../ARCHITECTURE.md).

## Owner

Each file is a TypeScript source (`.ts`, registered in `developers/typescript.sources.json`) built to
the committed classic `.js` that the pages load.

| File | Owns |
| --- | --- |
| `unit-profile.js` | the profile a unit plays (`lmUnitProfileIdx`, through `lmMbProfileIdx`) and the preload of its skin (`loadMultiCellSkin`, `lmPreloadUnitSkin`) |
| `coords.js` | the coordinate contract of every connection: `LM_WORLD_SIZE`, `lmRawToWorld`, `lmWorldToRaw`, the main connection's centre and scale (`lmMainCentre`, `lmMainScale`), the Rotate Map flip `lmDisplayFlip`, the snapshot transforms `lmXfFwd` / `lmXfInv` |
| `orientation.js` | the orientation evidence against the main connection: `LM_ORI`, the top-player vote `lmGhostOrientationCounts`, `lmDecideOrientation` |
| `anchors.js` | the food anchor index of the calibration (`lmAnchorGrid`, `lmAnchorPut`, `lmAnchorResiduals`, `lmAnchorLive`), its robust offset (`lmMedian`, `lmRobustOffset`) and the shared reference food (`lmFoodReference`, `lmFoodRefInvalidate`) |
| `viewport-plan.js` | the server view of a connection (`lmServerViewSize`, `lmPlayerViewScale`) and the Full Map viewport planner (`lmFullMapAxis`, `lmFullMapPlan`) |
| `net-tick.js` | `lmNetTick`: one 40 ms timer for the periodic sends of every connection (the main connection's cursor, each unit's and free spectator's cursor, each tile's camera tick every 100 ms) |
| `unit-transform.js` | the orientation, calibration and transform members of `Spect` (merged into `Spect.prototype`, ARCH-A11): the orientation vote and state (`Spect#detectOrientation`, `_lmOriVote`, `_lmOwnCellVote`), the raw / world transform (`Spect#_lmXf`, `_lmApplyTransform`, `_lmReproject`, `getX` / `getY`), the food-anchor calibration (`Spect#_lmCalibrate`) and the map border (`Spect#setMapOffset`) |
| `unit-own.js` | the own-cell bookkeeping of `Spect` (merged into `Spect.prototype`, ARCH-A11): `Spect#getOwnPlayerCells`, `_lmOwnsId`, `_lmAdoptOwn`, `_lmOwnDrop`, `_lmOwnClear`, the unit's mass and position (`calculatePlayerMassAndPosition`, `recalculatePlayerMass`) |
| `unit-socket.js` | the socket lifecycle of `Spect` (merged into `Spect.prototype`, ARCH-A12): `Spect#connect`, `onopen`, `onmessage`, `onerror`, `onclose`, `_lmServerMove` (a unit follows the main connection to a new server) and the passive retry (`_lmRetryPassiveConnect`), `closeConnection`, `resetConnectionState`, `flushCellsData`, the buffers (`createView`, `sendBuffer`, `sendMessage`, `sendAction`) and the client key (`generateClientKey`, `shiftMessage`, `decompressMessage`) |
| `unit-spawn.js` | the login and spawn state of `Spect` (merged into `Spect.prototype`, ARCH-A12): the multibox login wait (`Spect#_lmPendLogin`, `_lmLoginEnd`), the Expanding Land startup stage, the spawn and auto respawn (`_lmSpawn`, `_lmSpawnOk`, `_lmArmAutoResp`), the selection and focus (`_lmUnitSync`, `_lmTileSync`, `_lmFocusTo`), `_lmWorldReset`, `_lmOwnLost` and the 102 login (`_lm102`) |
| `unit-send.js` | the sends of `Spect` (merged into `Spect.prototype`, ARCH-A12): the login tokens (`Spect#sendAccessToken`), the cursor and its aim (`sendCursor`, `_lmAimSend` .. `_lmAimTarget`), `sendSpectate`, `sendFreeSpectate`, the tile sender (`startStaticPositionController`), eject, the splits, freeze, `sendNick` and `sendPosition` |
| `mb-login.js` | the ownership of a multibox login popup (`lmMbLoginReq`, `lmMbLoginOwns`, `lmMbLoginDone`, `lmMbLoginCancelled`) and the token a unit logs in with (`MultiTokenReady`) |
| `factories.js` | the factories: `addBox` (a player in the lowest free slot) and `Spect#rejoin` (a player opened again in its slot: Quick Respawn's refresh of a unit while P1 lives, a new connection and a spawn asked on it), `addSpectator` (the in-game spectator), `addFullSpectator` with the tile plan cache `lmFullMapTilePlan` / `window.lmFullMapLastPlan` |
| `fullmap-health.js` | `window.lmFullMapHealth` (the tile states for the console and the HUD) and `window.lmFullMapRetry` (reconnects the spectators that gave up) |

`../spect.js` keeps the class, its constructor and its static state: `isSocketOpen`, the Full Map tile
message queue (`Spect#_lmTQPut`, `Spect._lmTQRun`), the Expanding Land startup toast and the social token
choice (`getTheOppositeSocialToken`), `handleMessage` and its `_lmOn*` cases, `terminate`, `respawn`,
`updateCells`, the `playerCellIDs` accessors, the tile state machine (`Spect#_lmTileTo`,
`Spect._lmTileTable`), the server view scratch arrays (`_lmSvSize`, `_lmSvWorld`), the population
thresholds and the tile and spawn timers.

## Load order

`play.html` and `LMexpress/LMexpress.html` load the unit as one block of parser-blocking scripts after
`../captcha.js` and before `LMexpress/LMexpress.js`:

1. `unit-profile.js`, `coords.js`, `orientation.js`, `anchors.js`, `viewport-plan.js`, `net-tick.js`;
2. `../spect.js`, then `unit-transform.js`, `unit-own.js`, `unit-socket.js`, `unit-spawn.js`, `unit-send.js` (the
   prototype merges, before any unit or tile exists);
3. `mb-login.js`, `factories.js`, `fullmap-health.js`.

## Invariants

- The files before `spect.js` read `Spect`, the connections (`window.spects`), the main client and the
  application only when a function is called, never while the file loads; `orientation.js` and
  `viewport-plan.js` are pure functions of their arguments and their constants.
- The `unit-*.js` files only merge methods into `Spect.prototype` at load (`window._lmMergeDescriptors`
  of `core/boot/lib-guard.js`); they create no connection and read no state. `unit-socket.js`,
  `unit-spawn.js` and `unit-send.js` run strict (`'use strict'`), as the class body their methods come from.
- The factories come after the class and the login helpers, so no unit or tile exists before `Spect`
  and its static state are complete; `fullmap-health.js` comes after the tile plan it reads. Callers
  test them before they open a unit or a tile: `core/app/app-multibox.js` (`window.addBox`) and
  `core/spectator/spect-controller.js` (`lmFullMapTilePlan`).
- The unit is one block in the same order on every page (`developers/tests/loader-contract.js`). Tests
  read the whole unit as one text, `readSource('ogario/spect.js')` (`developers/tests/lib/source-paths.js`
  `spectUnitFiles`: the `spect/` scripts next to `spect.js` in `play.html`), so a new helper goes into
  this block of both pages.
- One transform per connection: `world = s * k * (raw - C) + d` (the "Coordinates" comment of
  `coords.js`); a connection's raw positions never reach the world without it.
- `addBox` refuses before it holds a slot or makes a socket: where no unit can play
  (`Spect._lmNoUnitServer`: a private room's ticket, a replay, Practice, Sigmally, Senpa), at the
  Settings maximum (`lmMbCapacity`) and at six players. A unit takes the lowest free number
  (`Spect._lmFreeNumber`); callers use the number of the object returned.
- A login popup answers only the request that owns it (`lmMbLoginOwns`: the waiting unit, its request id
  and the provider); a popup of an earlier request, another unit or the other provider changes nothing.
- `lmNetTick` runs only while an entry is held, visits the main connection, the units in slot order,
  the other spectators and the tiles in that order, and keeps a 100 ms entry on its own phase; one entry
  that throws does not stop the others. Every connection sends only on its own socket. A busy main
  thread can hold its timer back (#136 LAT-01): runs are counted in 40 ms slots from the timer's start,
  one per slot; the start of each animation frame (`lmNetTick.due()`) runs a slot that began 2 ms ago or
  more when no run had it, and the timer's firing for that slot then does nothing. No run is added
  beyond one per slot and a missed slot is never made up.

## Entry points

`window.addBox()`, `window.addSpectator()`, `addFullSpectator(index)`, `lmFullMapTilePlan()`,
`window.lmFullMapHealth()`, `window.lmFullMapRetry()`, `lmNetTick.add(fn, every, rank)` /
`remove(id)` / `size()` / `due()`, `lmRawToWorld` / `lmWorldToRaw`, `lmFullMapPlan`, `MultiTokenReady`.
The player-facing operations (Add Player, select a player, Full Map on and off) are in the
[multibox README](../core/multibox/README.md#entry-points) and `core/spectator/spect-controller.js`
([engine core index](../core/README.md#spectator)).

## Verification

Edit the `.ts`, then `node developers/tools/build-typescript.js --write` and `--check`.
`node developers/tests/<name>.js`: `mbswap.js`; the page order:
`loader-contract.js`. `node developers/tools/verify.js multibox` plans `mbswap.js`. Timing:
`developers/bench/calibbench.js` (calibration checks per frame) and `developers/bench/netbench.js`
(packet cost per connection role).
