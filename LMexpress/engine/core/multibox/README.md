# Multibox

Several players of one person (P1-P6), each on its own connection, plus the Full Map and in-game
spectator connections they share code with. Layer and state overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `mb-players.js`: the player registry `lmMbPlayers`, the selection operation
  (`lmMbPlayers.selectPlayer`), the focus writer (`lmSetMbUnit`), the lifecycle state machine
  (`unitState`, `unitTo`, `unitTable`), death scope, status, the profile index (`lmMbProfileIdx`),
  and the one writer of the death flags: `lmMbPlayers.setMainHeld` (`window.mainPlayerDeadMbActive`;
  `unitTo` releases it at the step that leaves no unit of ours living, #266 FX-MB-05)
  and `lmMbPlayers.setDeathMenuAt` (`window._lmMbDeathMenuAt`, the death menu latch; STATE-13).
- `../app/app-multibox.js` `application._lmMbFocus` (the user branch of `selectPlayer`) and
  `../app/app-profiles.js` `application.ensureMbSlots` (profile allocator).
- `mb-ghosts.js` (cell identity, source staleness, ghost cells), `mb-camera-hud.js` (rings, play gate,
  camera boxes, `lmActiveUnit`).
- The reconciliation family (one classic script each, loaded in this order before `mb-camera-hud.js`;
  split unchanged out of `mb-food-dedup.js`, #80 D2): `mb-feed-match.js` (the frame's feed, draw-only
  and unplaced lists, the retained grids, `lmSrcContributes`, source quality, the twin test, the look
  share), `mb-looks.js` (the one look store `_lmMbLooks`, split-piece groups, raw names, generation-scoped retirement),
  `mb-twins.js` (candidate search, the frame hide step `lmMbFrameHide`, the hand-over `lmMbHandoff`,
  canonical repair, `lmMultiboxPositionTwin`), `mb-observations.js` (the per-connection index
  `_lmSrcObs` and its reset part `lmObsClearIndex`, `lmObsVelocity`), `mb-motion-conf.js` (`lmObsMotionConf`, `lmThrOwnConf`),
  `mb-food-store.js` (the one food store `_lmFood`, `lmFoodAdd` / `lmFoodRemove`, the one world reset
  `lmObsResetAll`: index, food, looks in that order), `mb-food-frame.js` (food freshness and sweep, `lmFoodFrame`, `lmFoodDrawList`) and
  `mb-food-dedup.js` (draw-only food, `lmFoodStats`; last, its `_lmCore_mb_food_dedup` flag marks the
  family loaded). Tests read the family as one text through `developers/tests/lib/source-paths.js`.
- Units and tiles themselves: `Spect` in `../../spect.js`, with its helpers in `../../spect/` (#80), loaded
  around it in this order: `unit-profile.js` (`lmUnitProfileIdx`), `coords.js` (the coordinate contract),
  `orientation.js` (orientation vote), `anchors.js` (food anchors, reference food), `viewport-plan.js`
  (server view, Full Map plan), `net-tick.js` (`lmNetTick`, PERF-09: one 40 ms timer for the main
  connection's cursor, then each unit's in slot order, the free spectators' and each tile's tick every
  100 ms by its own phase; none while no unit or tile and no main connection holds an entry), then
  `spect.js` (the class and its static state), its prototype merges including `unit-spawn.js` (`Spect#rejoin` opens a player again in its existing slot), `mb-login.js` (login
  popup ownership, `MultiTokenReady`, and the one store of the saved multibox accounts `lmMbAcc*`:
  localStorage `lmMbAccounts`, its list in Settings > MultiBox; each unit takes its own free account,
  never P1's; while its silent refresh runs, a respawn or auto-respawn of that socket waits for the login
  as under the popup (`Spect#_lmLoginWaits`), and a failed refresh says so in a notice before the unit goes
  on without it; on agar.io's own page (gapi.auth2, no silent Google refresh) an expired saved Google
  account waits up to 60 s for a click on a notice that opens Google's popup (`lmMbAccAskClick`), never
  while P1 plays with Google), `factories.js` (`addBox` adds a player, `addSpectator`,
  `lmFullMapTilePlan`, `addFullSpectator`) and `fullmap-health.js` (`lmFullMapHealth`, `lmFullMapRetry`).
  The factories come after the class, so no unit or tile exists before Spect is complete. Tests read the
  whole unit as `readSource('ogario/spect.js')` (`developers/tests/lib/source-paths.js`). Against the
  single spect.js the unit defines the same 77 globals, 12 `window` exports, 152 `Spect.prototype` and
  25 static members (same names, function bodies and descriptors); only the order in which globals and
  `window` keys are created differs. No first-party code depends on that order (the `Object.keys(self)`
  scan in `render-pixi-init.js` looks for WebGL contexts by type), so the class keeps no extra ordering.

## Responsibilities

- Slots: P1 is the main client (`window.legendmod`); P2-Pn (n: the profile count, #240) are `Spect` units with `player === true`.
- The selected player and the routing of input to it.
- One profile (skin, nickname) per player.
- Full Map / in-game spectators (`Spect` with `player` false) as world sources, never as players.
- Follow views (#137 gap 2): spectators centred on each own player where Full Map is refused
  (below).

### Follow views (#137 gap 2)

Where the Full Map grid cannot run on this connection (Teams / Battle Royale, `_lmFullMapModeOff`;
more than `LM_FULLMAP_MAX_PLAYERS` players by this connection's own leaderboard, `_lmFullMapCrowd`),
on agar.io only, Settings > MultiBox "Follow views" (`spectFollowViews`: 0 off, the default; 1 or 4
per player) gives each own living player (P1, then P2-P6 in slot order) that many free spectators
centred on it. Design:

- One owner, `LM._lmFollowSync` (`spectator/spect-controller.js`), a round every 250 ms on the shared
  net tick (`lmNetTick`, rank of the tiles: after the players' sends), started by `_lmFollowKick`
  (`addSpect`, every leaderboard, the setting's `settingApplied`) and stopping itself once the option
  is off and no view is left. Nothing waits on it (LM-R01): input, spawn, world and render never call it.
- A view is a `Spect` made by `addFollowSpectator` (`spect/factories.js`): `staticX` / `staticY` (its
  place, canonical world) and `_lmFollow` (`{ key, idx }`: `p1` or a unit's `u<slot>:<slotEpoch>`, its
  place in the group), no `tile`. It is held on its place by the tile sender (`_lmTileTick`) and is a
  passive view as a tile is (`Spect#_lmPassiveView`: the tile queue, the lost-delta renewal, a settled
  camera stays fresh, `moving` until it arrives, food coverage only once arrived). It is not a Full Map
  tile (no slot, grid, group health, `lmFullMapHealth` or `lmFullMapRetry`), not the in-game spectator
  (`_lmSpecReconcile` neither counts nor closes it) and never a player.
- Places: `lmFollowPlan` (`spect/viewport-plan.js`): 1 view, or a 2 x 2 group of free-spectator views
  overlapping by `LM_FULLMAP_MIN_SEAM`, centred on the player's centre and moved inside the map. A
  living player's views move once their place is `LM_FOLLOW_STEP` (48) off; the tile sender sends a
  changed place at once.
- Budget: `LM_FOLLOW_MAX` (8) views together, given in slot order (a player whose 4 do not fit gets 1,
  then none); slot order, not the player in control, so a Tab never moves sockets between players.
- Life: opened at a player's spawn (the first round that sees it alive with a centre); a dead player's
  views close on the next round (#186 MB-R06); a living player whose centre is briefly unknown keeps its
  views at its last place for up to 5 s (`LM_FOLLOW_LINGER_MS`); a unit whose socket is not open (lost, reconnecting,
  removed) closes its views at once; the server change / lost connection flush (`flushSpecsData`) closes
  them all, and the state of the last connection (`_lmFollowSeen`) is not reused on the next one.
- Independence: no spectator mode closes a follow view (`_lmSpecSetMode`; `_lmMbStart` turning the
  in-game spectator off, a Full Map try that is refused), nor `_lmMbStop`. Where Full Map does run
  (FFA, few players) or with the option off, every follow view closes. A view that failed, was refused
  (114) or asked for a captcha keeps its place until its player's views close (as a tile keeps its
  slot); its own reconnects run as a tile's (`_lmPassiveRetryAllowed`: while it is in `spects`). A view
  that cannot be made holds the opening for 3 s, doubled up to 3 min.
- Test: `mbswap.js` "#137 gap 2 follow views".

## Invariants

- `lmSetMbUnit` is the ONLY writer of `window.multiboxPlayerEnabled`. It also sets
  `lmMbPlayers.activeSlot` (read-only for everyone else: a getter over `_activeSlot`, which only
  `lmSetMbUnit` writes; a write to `activeSlot` throws in strict code, is ignored otherwise), bumps
  `lmMbPlayers.focusSeq` (an action bound at a key press ends at any switch) and emits LMEvents
  `multiboxSwap` once per real change.
- One selection operation, `lmMbPlayers.selectPlayer(target, why)` (target: slot id 1-6, a player
  object, or null for P1), with two explicit kinds by `why`:
  - the user's choice, `'roster'` (roster chip: `application.mbSelectPlayer`), `'switch'` (Tab,
    middle click, the pad, the phone: `application.mbSelectAdjacent`, to the next player in slot
    order, P1 -> P2 -> P3 -> P1, owner 2026-12-11; `lmMbPlayers.switchKind` says how: a living one,
    or a unit still connecting, logging in or with its spawn on the way, never a spawn of the key's
    own), `'switch-respawn'` (the same keys to a dead player that `lmMbPlayers.switchRecoverable`
    accepts, a unit DEAD_IDLE after a life on its open socket or P1 in its lobby on an open socket
    with no Play on the way, or P1 whose Play is on the way, joined; refused otherwise, #118). The
    keys pass only removed, failed or offline units, spectators and P1 without an open socket ready
    for a spawn or spectating; `'api'` / `'user'` (scripts): goes to
    `application._lmMbFocus`, which may ask a dead unit's respawn (P1: Play) and lets the choice wait
    for its spawn or its place on the map; `'select'` never spawns;
  - automatic, never a spawn: `'death'` (a unit's or P1's death, the switch after it), `'lost'`
    (the unit in focus has no life, beforecalculation), `'disconnect'` / `'removed'` (the camera
    fallback of a lost or removed unit), `'later'` (a focus due once the unit's place is known or
    its first spawn came: `lmMbFocusLater`, `_lmFocusWait`; also P1's lost socket while a unit
    lives, `LM._lmMbMainLost`), and the resets to P1: `'stop'`
    (multibox off, `LM._lmMbStop`), `'session'` (the session ended with the connection, every unit
    closed, or a server change of the same game whose units reconnect there: `LM.flushCellsData` /
    `flushSpecsData`, see "Main connection lost, server change"), `'play'` (P1 plays,
    `sendNick` in `ws-spawn.js`), `'practice'` (a Practice session starts); `'chosen'` is the focus
    write that ends a user's choice (`application._lmMbFocus`), counted as part of that choice:
    `lmSetMbUnit`.
  Every focus change goes through it; the one direct call of `lmSetMbUnit` is its own check
  `lmMbFocusCheck` (a focus left on a unit gone); a caller keeps `lmSetMbUnit` only as the `else`
  of a page without the registry (`mbswap.js` "SM" checks both, at run time and in the source).
  `selectWhy` / `selectCount` record the last selection.
- The focus goes only to a valid unit of ours that is not offline (`lmMbUnitValid`, `lmMbStatus`);
  otherwise it falls back (`lmMbFallbackUnit`).
- `lmMbProfileIdx` only reads and returns -1 for an unassigned slot (the player keeps the default look);
  `application.ensureMbSlots` is the one place that gives a slot a profile automatically; no slot plays
  another slot's profile. A fresh setup has P1 and P2 only; ordinary profile selection (`selectProfile`,
  `prevProfile`, `nextProfile` -> `application._lmPromoteProfile`) promotes the chosen profile to P1
  and shifts previously held profiles P2-Pn in most-recent-selection order (one slot per profile, #240) regardless of active
  focus. P3-P6 get explicit assignments by the user's choice (`assignMbSlot`: the right-click P1-P6 menu)
  or when a player opens in them, never because the maximum changed. Add Player (`application.mbAddPlayer`,
  `_lmMbStart`) opens the lowest free slot
  with its saved profile; a slot without one waits for the user's choice in the profile list first
  (`application._lmMbAskFirst` / `_lmMbAsk`: never another playing player's profile; none free: a
  new profile or the default look).
- One participation test, `application._lmMbSlotState(slot)` (P1 always; P2-P6 while
  `lmMbPlayers.get(slot)` passes `lmMbUnitValid`, a dead unit too): the profile badges, the glow and the
  right-click choices show controlled / playing / not playing (dimmed, dashed) from it.
- #240 (owner 2026-12-14): as many slots as profiles (`lmMbSlotCount`: 15 profiles = P1-P15, at most
  `LM_MB_MAX_PLAYERS`, 54); a slot is only a place, nothing opens, logs in or is allocated for it until a
  player is started in it. The setting `multiboxAmount` (default 2, range 2-54, read by `lmMbCapacity`,
  clamped to the slot count) limits Add Player and assigns nothing; a lower profile count or maximum closes
  no live player (`ensureMbSlots` keeps a slot that still plays). P7 and on reuse the P2-P6 ring colours;
  the P-number badges use the theme's menu main colour (`--lm-mc`). Team relay: the first five of P1-P6 in
  the version 1 block every build reads, the rest in a version 2 block of their own packet (older builds
  drop it whole). The units' compressed messages hold at most `LM_SPECT_INFLATE_ALL` places of the shared
  inflate queue together, so the main connection keeps its own. Wire limits left as they are: Music FX's
  slot mask (Agile command 17) carries P1-P6 only; Daily Challenges day 13 counts exactly six players.
  A unit keeps its slot for its whole life, reconnects included;
  no slot is renumbered. `lmMbPlayers.attach` refuses a unit that is not `player === true`.
- Each connection has its own coordinate transform (`spect/coords.js` "Coordinates" comment); a Full Map source
  contributes only from its first world update and not while stalled or dead (`lmSrcContributes`).
- Which copy of a matched cell is drawn is decided apart from the matching (`_lmMbOutranks`, the hide
  step's ranks `_lmMbSrcQ.rank`): own cells always; then, of the sources whose world update is not
  more than `LM_SRC_STALE_MS` behind the newest one (`_lmMbSrcQ.low`; one behind last frame stays behind
  until it is less than `LM_SRC_STALE_MS` - `_lmMbSrcQ.band`, 100 ms, behind), the controlled unit
  (`_lmMbSrcQ.ctl`), the main connection, the copy drawn last frame, the lower number; a source
  behind only after those, and its unmatched copies are not drawn inside a fresh view of a source in
  step. A change of the drawn copy keeps the drawn place and size (`lmMbHandoff`): the gap is eased
  out (`_lmMbEase`, at least half the animation time, also past the new copy's interpolation; its
  next packet goes on from where it is drawn); a size the other copy does not have yet (a split, a
  merge, an eat one packet apart) is drawn at once. Input
  (`lmMbCanSteer`) does not read packet age.
- The main view of the hide step (a tile copy that matches no copy well inside it is late or stale) and of
  the food stale sweep is `lmMainSrvView` (`mb-food-store.js`): the box of the main socket's own pellets
  now, from the same world updates as its cells. Not `LM.srvViewMin/Max`: calMinMax writes that under the
  cells, after the hide step, grown by the camera point, so a jump of the spectated view hid the cells the
  tiles alone saw in the old view for a frame, and a camera applied before its world update those between
  the two (FM-VIEW, `mbswap.js`).
- A Full Map tile stalled for `Spect.LM_TILE_RENEW_MS` (10 s) is renewed (its socket closed, onclose's
  backoff reconnects it). The grid's health is computed once per tile tick round (`Spect._lmTileGroupNow`,
  no timer of its own; `lmFullMapHealth().group`): when at least half of the tiles go silent together (3 or more, or 2 with the main socket
  silent too or after a gap in the ticks; silent: no world update,
  camera or ghost list for `LM_TILE_STALE_MS`: a frozen page, an outage) a silent tile's renewal waits
  `LM_TILE_GROUP_HOLD_MS` (10 s), then one per `LM_TILE_RENEW_GAP_MS` (1 s); an isolated stall is renewed
  as before. The tile states, coverage and contribution are not changed by it (stalled stays stalled), and
  failed / refused / captcha tiles and players are never counted or reconnected by it. That state is of
  one grid (`Spect._lmTileGroupScope`): a new main server (`ws`), a new main connection (`_connectSeq`,
  the same URL too) or a new grid (`Spect._lmGridEpoch`, raised by `addFullSpectator` when no tile is
  open: Full Map off and on, a grid closed and opened again) resets it before a cached round is returned;
  a tile's own reconnect or a tile reopened beside open ones does not.
- The socket messages of the Full Map tiles and the follow views (`Spect#_lmPassiveView`; not the
  players, the main connection or the in-game spectator) wait in one queue in arrival order (`Spect#_lmTQPut`, from the socket's onmessage of
  `connect()`) and are handled in MessageChannel slices of `Spect.LM_TILE_Q_MS` (2 ms; 0: off, each
  handled in its own socket event), so the input, the cursor timers, the frame and the players' packets
  run between two slices. Every message is handled in order (world updates are deltas: nothing is
  dropped or merged); one of a socket closed or replaced since (onclose, connect, closeConnection: Full
  Map off, a server change) is not. Overload (GQ-R01): a message that waited `Spect.LM_TILE_Q_LAG_MS`
  (80 ms) is handled past the slice's 2 ms, but a slice never runs past `Spect.LM_TILE_Q_HARD_MS` (8 ms);
  when the oldest message waited `Spect.LM_TILE_Q_SHED_MS` (1 s, the age at which a source stops being
  drawn) or `Spect.LM_TILE_Q_MAX` messages are queued (the memory backstop), the tile with the most
  queued messages is renewed (`Spect._lmTQShed`: its socket closed as a stalled tile's, its queued
  messages taken out unhandled and counted, at most one per `Spect.LM_TILE_RENEW_GAP_MS` except the
  backstop); no delta of a live socket is ever skipped. A tile whose messages wait in the queue
  (`Spect#_lmTQWaiting`: its server still sends, the page is behind) is not stale (`lmSrcStale` takes
  its newest receipt): its copies are drawn as a source behind (`_lmMbSrcQ.low`) until its applied
  update is `LM_MB_STALL_MS` old; before, a queue 400 ms behind the main socket hid every tile's cells
  until it caught up (`malformed.js` "FM-Q400"). Timing: `developers/bench/netbench.js --loop`.
- Freshness times of a spect.js connection (GQ-R02). The protocol has no server time, so a message's
  observation time is its receive time (the socket event; a queued tile message carries it in
  `_lmMsgRx` while it is handled). Receive / observation time: `_lmWorldAt` (`_lmWorldStamp`), `_lmCamAt`,
  `_lmGhostTime`; their readers: coverage (`_lmFresh`, `_lmCoverageOk`, `lmFullMapHealth`), the frame's
  source rules (`lmSrcContributes`, `_lmMbSrcQ.low` with its hysteresis, `_lmMbStalled`), the food
  stale sweep, the silence and group renewal rules (`_lmRxStamp`, `_lmSilent`, `_lmTileGroupNow`), the
  ghost list pairing (`detectOrientation`) and the own-cell vote. Apply time: `_lmWorldApplyAt` (when
  the world update was applied; `lmFullMapHealth().perTile[].worldWait` = apply - receive). Handling
  time: `this.time`, the clock of the cells' animation (`cell.time`, `updateTime`, `lmObsVelocity`) and
  of the calibration slots (`_lmCalibrate`): what a packet changes moves on screen from when it is
  applied, and pellets do not move. The queue wait itself: `clientProfiler.net` `tileQWait`.
  Clock (#125 NET-10): the receive and apply times, `_openedAt`, the stall start and the tile sender's
  times are `performance.now()`, so a wall-clock jump cannot keep a tile fresh; `_lmWorldStamp()` gives
  the world time on the `Date.now()` clock of the frame's readers and the main connection's stamps
  (`_lmLastWorldUpdate`, `ghostCellsTime`), and `detectOrientation` / the ghost skew compare the ghost
  times on that clock (`Spect._lmWallOff`).
- Each unit's lifecycle state (`_lmUnitState`) has one writer, `lmMbPlayers.unitTo` (see
  "Lifecycle" below); do not write it anywhere else.
- The physical-cell key (`lmCellIdentity`, `cell._lmCanonId`; owner mb-ghosts.js) is written only by
  its owner and carriers: `_lmCanonCarry`, the hide step of mb-twins.js (`_lmMbNoteHide`,
  `_lmMbDetachRematch`, `_lmMbCanonRepair`, the own-proxy copy) and cell-model.js (reset, the removeCell
  hand-over gated by `_lmMbHandSafe`). Its one reader is Dying Light's design cache (utils/dyinglight.js
  `byCell`, one design per key); the developer trace `developers/tools/mb-tab-trace.js` only prints it. No renderer (PixiJS, WebGL2, Canvas2D), body colour, position, skin
  cache or Replay reads it, so a key shared by two distinct cells shows only as one Dying Light design
  on both. Replay records packets and builds its world again: the keys are
  runtime-only and never recorded. `LM._lmCellIdentity` (`_lmCellIdentityScan` of cell-identity-scan.js,
  cleared by Replay, the session flush and the packet dispatcher) is a different thing: per-connection
  packet metadata by raw id. A new reader of the key is added to this list
  (consumer audit FM-C02, 2026-12-04).

## Main connection lost, server change

#137 gap 1 (design decision 2026-12-08). P1 (the main connection) is the anchor of the units' session:
its border and map offset give the world frame every unit draws in (`lmMainCentre` / `lmMainScale`,
`spect/coords.js`), its world holds the shared food store and the Full Map grid opens from its border.
The anchor state is kept alive across P1's reconnect; it is not moved to a unit. Each P2-P6 keeps its
own socket, slot, profile, saved account and recovery (LM-R01): a fault of P1's socket ends nothing of
theirs. One decision, `LM._lmMbCarryFor(next, nextType)` (`world/world-session.js`), read before the
main connection's world is flushed, gives the units' part (`LmMbCarry`):

| Case | Where | Units |
| --- | --- | --- |
| P1's socket lost (onClose / onError of the main socket, not a replay) | `ws-lifecycle.js` | `'keep'` |
| P1 reconnects to the same URL (`next === LM.ws`: its retry, master's same-server reconnect, the same server picked) | `connect` (`ws-client.js`) | `'keep'` |
| the same URL after a client, x-support or protocol version change (`master._lmVersionReconnect` -> `LM._lmMbHandshakeChanged`: the units' handshake is stale; read and cleared by the next connect's decision) | `connect` | `'move'` |
| another server of the same game (`nextType === LM.serverType`): another agar.io arena, a mode, region or party change (master's `'mode-change'`, `'region-change'`, `'create-party'`, a party join), another Expanding Land or private server. The units follow P1 there, as Delta's do | `connect` | `'move'` |
| another game or account domain, Sigmally / Senpa, a private room, a replay, Practice, a connect without a URL, no unit there, or the current server one where units do not play (`Spect._lmNoUnitServer`) | `connect`, Practice | `''` |

- `'keep'`: `LM._lmFlushConnection('keep')` flushes only the main connection's world (`_lmWorldReset`
  scope `'main-lost'`: the units' cells, pellets, viruses and fading cells stay, the main cell identities
  go), keeps the map geometry and border centre / scale (`_lmBorderCX` .. `_lmBorderKY`; `_lmConnResetLink`
  keeps them too, only `mapOffsetFixed` goes so that the new border is taken) and the camera, closes the
  Full Map tiles and the in-game spectator (`flushSpecsData('keep')`; `_lmSpecReconcile` opens them again
  from the new border) and does not select P1 (`'session'` is not used). The anchor (`LM._lmMbAnchor`, the
  main centre and scale the units' transforms use) is recorded once. P1's life ends (onClose, or
  `_lmConnResetLink` on a reconnect to the same URL while P1 played); while a unit lives the focus on P1
  goes to it (`LM._lmMbMainLost`: `lmMbFallbackUnit(LM, 'disconnect')`) and no death menu opens
  (`lmMbDeathMenuDue`, onClose). P1's life input (Pause, permanent feed, the aim lock:
  `application._lmLifeInputEnd(true)`) ends with it unless the focus moved (the focus change ended it) or
  you steer a living unit, as after P1's death. On the reconnect `connect` asks the decision before the
  orientation reset: with Rotate Map on (`vnr` not 0) the kept units' cells, pellets and held camera boxes
  turn back to the unmirrored frame through the orientation owner (`application._applyAbsoluteVnr(0)`,
  `_retranslateAllOnFlip`; `_lmConnResetOrientation('keep')`). The new connection's first border re-anchors the units
  (`LM.addSpect` -> `LM._lmMbReattach`, at a border of the current connection, `_lmServerBorderNow`: not a
  spectator toggle while P1 is lost; before the borders units kept pending): every unit with a fixed
  frame reprojects its cells from the recorded anchor to the new one (`Spect#_lmReproject`, affine: exact),
  and a unit that gave up reconnecting while P1 was lost (FAILED: no socket, no retry timer) tries again
  through its own reconnect with a new budget, once per such reconnect (`Spect#_lmReviveGaveUp`, the 1 s
  reconnect `_lmReconnectSoon` it shares with `_lmServerMove`). Its orientation state stays: a unit is steered through its own transform both ways (its cells and its
  cursor), so a mirror between the old and the new main socket only misplaces it against P1's view, and
  the orientation check that runs on every new pair of top-player lists (`detectOrientation`, VERIFIED ->
  CONFLICTED -> verified again) corrects it at the first evidence. Making it PROVISIONAL instead hid its
  own cells and held its cursor while P1, in the lobby, sees nothing to verify it with.
- `'move'`: P1 gets the focus (`'session'`), the main world and anchor are reset as for any new server,
  the tiles close, and each unit keeps its object, slot, profile and saved account and loses only its
  socket as a lost one (`Spect#_lmServerMove`: its `onclose` without the close event, `_reconnectAttempts`
  0: its life ends without a death, `playerDisconnected` 'reconnect'); its reconnect timer (1 s, also for a
  unit that had given up) opens `legendmod.ws`, the new server. What it does there is the unit's own
  reconnect rule (the hello's spawn: Background auto-respawn, the switch keys' `'switch-respawn'`).
- A reconnect never spawns a unit by itself (owner report 2026-12-08): a unit alive when its socket is
  lost (a drop, `_lmServerMove`, the network gone, Quick Respawn excepted: `Spect#rejoin` asks its spawn)
  waits as after a death (`Spect#onclose` sets `_lmDeadIdle`), so its next socket's hello or login answer
  leaves it connected and waiting (DEAD_IDLE, the roster chip "dead") until the switch key, its roster
  chip or Background auto-respawn spawns it. A unit that never lived (its Add Player not answered) still
  spawns at its hello (`mbswap.js` "MB-WAIT").
- `''`: the session ends as before: every unit closed and its slot released (`flushSpecsData()`,
  `'session'`, `playerRemoved` 'closed'). A manual logout that reconnects as a guest ends it
  (`agar-auth.js`: `flushSpecsData()` once `master.reconnect(true, 'logout')` returned true; on the website or
  a private region master reconnects nothing and the units play on, as before); multibox off is `_lmMbStop`.

Bounded: the decision reads the unit list; the re-anchoring walks each unit's cells once; nothing waits
on P1 (a unit keeps its own reconnect backoff) and P1's reconnect waits on no unit.
Network away and back: a unit's or spectator's close while the device is offline (`Spect._lmOffline`)
is not counted toward its give-up (one quiet retry per `Spect.LM_NET_OFFLINE_RETRY_MS`); the `'online'`
event (`profiler.js`) calls `Spect._lmNetworkBack`: each unit and spectator with no socket that the
player or session did not close reconnects with a new budget through its own `_lmReconnectSoon` (units
in 1 s, spectators one per `LM_TILE_RENEW_GAP_MS`), independent of P1's own reconnect (`mbswap.js` "NET"). Tests: `mbswap.js`
"CARRY" (the decision with a version change, the re-anchoring and the revive, P1's lost life and its life
input, `_lmServerMove` / `_lmReviveGaveUp`, `flushSpecsData('keep' / 'move')` in the multibox scene with the
lifecycle checks) and `reconnect.js` "#137" (onClose, `_lmConnResetLink` with the carry and P1's life,
`_lmConnResetOrientation` with `vnr` 2) and "BOT-09" (the version change marks the handshake stale).

## Lifecycle

`lmMbPlayers.unitState(p)` (`mb-players.js`) derives one state number from the flags the code keeps;
it writes nothing. Each unit (`player === true`) also carries its written state `_lmUnitState`
(`_lmUnitWhy`, `_lmUnitAt`), with one writer, `lmMbPlayers.unitTo(u, next, why)`, built like the main
connection's `_lmConnTo` (ws-lifecycle.js), and ENFORCING like it (owner decision 2026-12-01): a step
not in `unitTable` is refused (the written state stays), counted (`lmCounters` `mbIllegalUnitStep`,
`lmMbPlayers.illegalSteps`, `illegalLast`) and warned once per pair in developer mode. Escape:
`window._lmMbLenient = true` (console or a userscript) counts and applies it, as before enforcement
(the main connection's is `window._lmConnLenient`). Refusing the written step alone would stop
nothing, because the written state only mirrors the flags: the flags (and the behaviour) changed
already and it would just go stale. So the actions that would revive a unit ask
`lmMbPlayers.unitCan(u, why, next)` first (side-effect free) and are not taken when it says no,
before any flag changes: `Spect#_lmSpawn` (every spawn request: the hello, the login answer, the
game over's and the death's auto-respawn, the player's respawn and its timer), `Spect#respawn` (the
roster / Tab / `selectPlayer` choice: no focus mark, no connect), `Spect#rejoin` (Quick Respawn's
refresh of a unit while P1 lives, `engine/spect/factories.js`: asked as `connect`; the unit you
control, else the one chosen and waiting, else the one controlled most recently, `_lmCtlSeq` written
by `lmSetMbUnit`, else the lowest slot, gets a new connection and a spawn asked for on it, alive or
dead; P1 and the control stay) and `Spect#_lmAdoptOwn` (the own cell that starts a life). `unitCan` says no for a unit taken out of the roster (`_lmRemoved`) or no
longer in its slot (an old object), and for a unit REMOVED or FAILED (written, or by its flags)
unless the table has the row from there (a failed unit's respawn goes through `connect`: FAILED ->
CONNECTING). So a removed or failed player is never revived by a stray event or an old socket's
packet; the other paths keep their flag checks. P1's derived state (`p1State`) reads
the main connection's written `_lmConnState` directly, because it needs its finer states
(connecting / handshaking / closing / gave-up), not only `LM._lmConnIs('live')`. spect.js calls it through `Spect._lmUnitSync(why)` (= `unitSync`: the state
the flags give now) right where those flags change: connect, onopen, the cipher key (241) and hello
(242), onerror's close, onclose (also its give-up), closeConnection, `_lmPendLogin` / the reconnect's
takeover / `_lmLoginEnd` / `lmMbLoginDone`, `_lmSpawn`, `_lmArmAutoResp` (and each run of its timer),
`_lmFocusDrop`, `_lmWorldReset`, `_lmOwnLost` (cells back, a death), `_lm102` (a game over),
`respawn`, the life start (`_lmAdoptOwn`); `lmMbRemoveUnit` after a removal. The flags stay the
source of every decision but the reads listed under "Authority" below, and the written state equals
`unitState(u)` after every step
(`lmMbPlayers.stateDrift()` counts the units where it does not). `stateNames[n]` / `stateName(p)` are
for debugging. P1 has no written state (its connection machine `_lmConnState` and `LM.play`); a
Full Map tile or the in-game spectator (`player` false) never has a life and is not written.
Its own spectator state `_lmTileState` (`lmFullMapHealth`: connecting / stalled / calibrating / moving /
live / failed / refused / captcha) has one writer, `Spect#_lmTileTo(next, why, reason)`, with the table
`Spect._lmTileTable` (`new`, `connect`, `view`: `_lmTileStateNow`, `retries over`, `stop`: 114 / 85;
failed / refused / captcha leave only by `connect`); an illegal step is counted (`lmCounters`
`illegalTileSteps`, `Spect._lmTileIllegal`, `_lmTileIllegalLast`) and still applied.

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
broken on 0e2bc9166 (handoff 2026-11-30 sections 2-3, P0-A / P0-B) and are closed by HP0 (46bc751dd).

Transitions: `lmMbPlayers.unitTable`, rows `[from, why, to]` (-1: any state), the shape of
ws-lifecycle.js `_lmConnTable`; `unitStepOk(from, why, to)` reads it. A step from a state to itself is
always legal. `unitTo`, `unitStepOk` and spect.js `Spect#_lmTileTo` / `Spect._lmTileStepOk` run on
`lmStateTable` (core/boot/lib-guard.js, STATE-2), the transition body they share with `_lmConnTo`. Main rows: `connect` -> CONNECTING (refused: FAILED); `socket open` -> HANDSHAKE (a
private server: straight to LOBBY / DEAD_IDLE / RESPAWN_REQUESTED); `hello` -> LOBBY,
SPAWN_REQUESTED, LOGIN_WAIT, DEAD_IDLE or RESPAWN_REQUESTED; `login answer` / `login end` out of
LOGIN_WAIT; `own cell` SPAWN_REQUESTED / RESPAWN_REQUESTED / LOGIN_WAIT -> ALIVE; ALIVE
`world reset` -> RESET_WAIT, `cells back` -> ALIVE; ALIVE `death` or `world update`, RESET_WAIT
`world update` or `game over` (same life) -> DEAD_IDLE / RESPAWN_REQUESTED; DEAD_IDLE / LOBBY `respawn`,
`auto-respawn`, `game over` -> RESPAWN_REQUESTED (LOBBY: SPAWN_REQUESTED); RESPAWN_REQUESTED
`request refused` -> DEAD_IDLE (its socket closing meanwhile: RECONNECTING); any `socket close` ->
RECONNECTING / FAILED; RECONNECTING `retry timer` -> CONNECTING, `retries over` -> FAILED; any
`remove` -> REMOVED. Not in the table (refused and counted): a spawn nobody asked for (DEAD_IDLE ->
ALIVE), any change on `world rejected`, `game over (old life)`, `game over (old socket)`.
The events are the type `LmMbUnitWhy` (`developers/types/multibox.d.ts`, #253 ROOT-A02-09), as P1's
`LmConnWhy`: a misspelt event fails the type check. Rows no code drives today (`NONE add`, `ALIVE
death`) are kept for the table's completeness; `lib/lifecycle-cover.js` lists them.

Commit before notify (#253 ROOT-A02-01, -03): a life's start and end are written before their
effects and notifications. `Spect#_lmAdoptOwn` sets `active`, the new `_lmLife`, the dead wait and
the written state, then runs the game-over card retire, the death-effect clear, the main-only world
reset and `playerSpawned`; `Spect#terminate` writes a death (its caller's `world update` / `game
over`) or a removal (`remove`) before `playerDied`, the focus move and the menu. A listener of those
events reads the state of the step it is told about.

Two death authorities, kept deliberately (#253 ROOT-A02-05; the protocol has no life or death id, so
both match by the client's life count): P1's life ends at the first of its game-over packet
(`packet-dispatcher` opcode 102) or its last own cell (`_lmOwnDeathCheck`), deduplicated by
`_lmDeathOf {conn, life}`; a unit's ends only at an accepted world update without own cells outside
the 5 s reset grace (`_lmOwnLost`; a game over while it lives is not its death, `_lm102Kind`),
deduplicated by `active`, `_lmEvSeen` and `_lmRecovered()`. Aligning them is an owner decision.

Shared transitions of a unit (one method each, `spect/unit-spawn.js`): `_lmLifeMark()` /
`_lmOwnsLife(mark, living)` (the identity of one life: socket, generation, slot occupancy and life;
every spawn, respawn, nick and game-over step checks it again after a synchronous callback),
`_lmDeadWait(why, dead)` (a respawn request that went nowhere: the dead wait back) and
`_lmAutoRespOff()` (Background auto-respawn turned off: its armed automatic respawn ends).

Tests: `mbswap.js` "LC" / "SM" (the multibox scene: switches, deaths, respawn, reconnect, removal, Add
Player, Full Map off / on; every selection through `selectPlayer`; the operation itself) and
"AUTH-1" (profile swaps, the maximum changed): after every step the
written state equals the derived one, no illegal unit or tile step, no invariant broken
(`developers/tests/lib/lifecycle-cover.js`, which also prints the rows of `unitTable` /
`Spect._lmTileTable` used; `LM_LC_COVER=<file>` collects them across suites). A tile's live states
(`~`) are written where their inputs change (AUTH-3, `Spect#_lmTileSync` -> `_lmTileStateNow`, why
`view`): its socket opens or closes (`onopen`, `onclose`, `closeConnection`, the renewal's close), a
whole world update (`updateCells`: fresh, calibrated, arrived) and the tile tick (100 ms: what only
time changes, a view or camera getting old, the stall); `lmFullMapHealth` still writes when it reads.
A camera (17) alone, or a spectator's ClearAll (18), is written by the next world update or tick;
the in-game spectator has no tick, so a view that only gets old is written at its next world update
or socket event. `lib/lifecycle-cover.js` fails any tile whose written state is not the derived one
after a step. In the L1 case (a respawn whose socket dropped, the reconnect's login answer
within 2 s of that request; and the respawn asked for while that socket connects) the login answer
is a socket's first spawn as its hello is (`_lmSpawn`, `_lmSpawnGen`), not refused by the 2 s limit
of the last socket's request. Who may spawn is unchanged (MB-R12: dead with Background auto-respawn
off and nothing asked for, or asked for on an earlier socket: nothing).
Enforcement: every vm context of `mbswap.js` ends with 0 illegal
unit steps and 0 drift ("LC end", `lib/lifecycle-cover.js` `watch` / `end`; a fixture that sets a
unit's flags by hand writes the state they give, `put`).

### Authority

The machines become the source of decisions one read at a time (owner plan "authoritative
lifecycle"); an illegal step is refused and counted (`window._lmMbLenient`: applied), and the
revive gates above (`unitCan`) decide before the flags change. Every read switched
keeps a test that the old flag test and the written state agree after every step of the tests
above (`lib/lifecycle-cover.js`: a drift fails); a read inside a handler is
also compared with the flags at that moment (`lmMbStatus(u, true)`; the entry of `_lmSpawn` 'hello' /
'login' and `respawn`), so its state is written before it runs.

| Read | Source | Since |
|---|---|---|
| roster chip "offline" (`application._lmMbRosterHtml`, `lmMbStatus(p, true)`) | written: `_lmUnitState` FAILED or REMOVED (a unit not written yet: its flags) | AUTH-2 |
| `lmSetMbUnit`'s `takes` (a focus to an offline unit refused) | written: `lmMbStatus(s, true)`, FAILED or REMOVED. `Spect#onclose` writes the state without a socket (FAILED: no reconnect timer yet) before its focus move and `playerDisconnected`, then RECONNECTING once the timer is armed; compared with the flags at every read | AUTH-3 |
| `lmMbStatus(p)` (no second argument) | flags (no socket, no reconnect timer) | - |
| `_lmDeadIdle` (`_lmSpawn` 'hello' / 'login', `respawn`), spawn eligibility, the 2 s limit | flags; the state is written before them (AUTH-3: the hello, case 242, writes its step before its spawn or login), checked at their entry. Not switched: `_lmDeadIdle` is an input of the state, not a state (DEAD_IDLE is also "nothing pending, socket ready": the flag stays true through CONNECTING / HANDSHAKE / LOGIN_WAIT of a reconnect) | - |
| `_lmSpawn` / `respawn` / `_lmAdoptOwn` (the life start): may it be revived | `lmMbPlayers.unitCan`: `_lmRemoved`, the slot (`isCurrent`), the written and the derived state REMOVED / FAILED against `unitTable`; no: the action is not taken, no flag changes | ENF |
| P1 (`_lmConnState`, `LM.play`) | its own machine, as before | - |
| Full Map tiles / in-game spectator (`_lmTileState`, `lmFullMapHealth`) | their own machine; written where its inputs change (AUTH-3, above), not only when read | AUTH-3 (writes) |

## Rotate Map between teammates, spectating and Full Map

One transform owner: `application.updatevnr` / `setvnr` / `_applyAbsoluteVnr` (app-ppv7.js) turns the main
frame; `_retranslateAllOnFlip` moves what was drawn; each multibox unit and Full Map tile keeps its own raw ->
world transform under it (`spect.js` `getX` / `convertX` read `vnr`). Nothing else mirrors coordinates.

- Frame: positions (opcode 30 and its unit block), waves and pings (opcode 45) go out in world units of the
  frame we draw (`lmTeamWorldXY`, `lmWaveOffsetX/Y`, `lmTeamScale`), and are drawn as they come. Opcode 43
  (Agile only, never the Delta socket) carries our quadrant in that frame: `_lmShownBgpi(bgpi, vnr)`, the raw
  fingerprint with `vnr` applied. A teammate's `setvnr` turns its frame into ours. It carried the raw
  quadrant before: two players who turned to each other at their first exchange stayed mirrored for good,
  and a teammate of a manually rotated player was aligned to a frame that player did not draw in.
- Who follows (#213): one frame per team, set once per game connection. A pending player (`setrot` false: a new
  connection, `_lmConnResetOrientation`, which also counts `_lmOriGen` up) sends no quadrant (opcode 43 255), so
  only teammates in the team frame give evidence. Evidence is fresh only: the relay open, a living teammate
  heard in the last 3 s, its quadrant counted once per relay record that carried one (`_lmQSeq`, readPpv7) and came
  after our own `bgpi` last changed (a position packet or a record without a quadrant, a cached value read again,
  a dead or silent teammate's old quadrant and one from before our reference moved are no samples, ORI-R06).
  Opcode 43 goes out on a change; a locked player sends its unchanged quadrant again while a teammate heard alive
  shows none or one in another frame (`_lmQNeeds`: a pending newcomer, a founder nobody joined, a Delta player):
  once a second for 8 times, then once in 10 s per such teammate, restarted when its quadrant changes. One fresh
  record of a teammate in our frame marks a founder joined. When every such teammate leads to the same `vnr`, theirs in two records and our `bgpi`
  the same on two team ticks, on two ticks in a row, `setvnr` turns us into it once and locks (a no-op when we
  are in it already). Nobody with a quadrant for six ticks in a row while the relay is open and our `bgpi` is
  known on each: our frame is the team's (founder), nothing turns. Once locked nothing turns again
  in that connection: no bigger teammate (the mass rule is gone: it turned players again whenever a quadrant was
  read at another moment than ours), no mass, leaderboard or top-player change, death, late relay packet, lost
  relay, multibox focus or Full Map tile. Two founders at once: the one with the higher relay id gives way once,
  and never after a teammate joined it. State: `legendmod._lmOri` (`application._lmOriState`: why, commits,
  flips). Limits: a newcomer that arrives while every teammate in a frame is dead or spectating (they send no
  quadrant then) sets its own frame; a teammate with a lower relay id that is in another frame turns it once only
  while nobody joined it yet, else the two frames stay apart until the next connection. An older build that
  sends its quadrant is taken as a teammate in a frame; it may still turn itself after a bigger teammate.
  Opcode 43 carries a quadrant only, no reference identity: a teammate that reports, steadily and freshly, a
  quadrant of another reference than ours (another top player) cannot be told apart from a teammate in another
  frame, so we align to it (once). Proving the reference would need metadata the relay does not carry; the
  owner decided on 2026-12-12 that the client side is enough (no relay room epoch). A pending player still
  sends its positions (opcode 30) in its raw frame for the few ticks before it aligns, as a Delta player does.
  A manual rotation (`rotateminimapsectors`) is refused while a teammate shares a quadrant (a toast); for a team
  without one (Delta players) it still turns ours, locks it until the next connection and newcomers align to it.
  A second press while that toast shows replaces it. The Rotate Map icon (`#RotateLeft`) is not shown once a
  Legend Mod teammate's frame applies in the arena (`_lmOri.joined`: we joined a teammate's frame or one joined
  ours; class `lm-rotate-team-frame`, `application._lmRotateIconSync` once a team tick); a new connection,
  Practice and replays show it again (owner 2026-12-14). Everything sent to teammates (positions, waves, pings,
  opcode 43 through `_lmShownBgpi`, AgarTool and OVH places) is in the frame we draw, manual rotation included:
  that is what keeps a hand-aligned Delta teammate and a newcomer that aligned to us in the same frame as us.
- Not known: a teammate without opcode 43 (Delta, an older build) gives nothing to follow; its points are
  drawn in our frame as they come (Rotate Map by hand aligns them). Commands are still sent: the point is
  in world units of our frame, which every Legend Mod teammate aligns to within a team tick (1 s); a ping
  lives 4 s. Blocking them would leave teams with Delta players without commands.
- Commands in every mode: the right-click menu (Attack, Fight, Run, Help, Danger, Go here, Virus here, wave)
  and the phone's tactical wheel were party only on agar.io (an orientation concern); they open in every
  mode now. Kept: not in Practice or a replay, not while only spectating (the menu needs a living player),
  `MOUSE RIGHT` bound to a hotkey, the menu's captured owner (connection, life, unit, clan, mode and `vnr`:
  a rotation between opening and choosing drops the choice), and the send limits (500 ms ping, 300 ms wave).
- Rotating: our own pings and waves (`_lmPings` with `own`, `Waves` of `'wave:self'`) turn with the map as
  everything else we drew; a teammate's ping, wave and position stay in the team's frame (the frame we turn
  into), as `application.teamPlayers` always did.
- Spectating, Director, follow views: the spectated view is the main frame, so it follows the team as when
  playing (a spectator follows any living teammate). A wave key or phone ping while spectating goes out at
  the cursor in that frame: correct. The Director's own points turn through the `mapFlip` hook.
- Full Map and multibox units: the minimap and the main view draw the main frame; tiles and units are
  converted into it, so teammate dots, pings and waves land on both alike. A command sent with Full Map on
  uses the main frame's offset and scale, never a tile's. Rotating with tiles or units open moves their
  placed cells (`_retranslateAllOnFlip`); an unplaced tile keeps its raw cells until its border places them.
- Tests: `reconnect.js` "Rotate Map between Legend Mod players", `chatunnamed.js` "the team command menu
  opens in every agar.io mode", `mbswap.js` "Rotate Map with Full Map".

## Entry points

- `lmMbPlayers.selectPlayer(target, why)` (the selection), `application.mbSelectPlayer(slot)` /
  `mbSelectAdjacent(dir)` (its wrappers), `lmSetMbUnit(unit, sp)` (the focus writer),
  `application._lmMbFocus(sp)` (the user branch), `lmActiveUnit(lite)`, `getActiveSpect(n)`.
- `lmMbPlayers.get(slot)`, `getBySource(n)`, `isCurrent(sp)`, `count()`, `reserve()`, `attach(sp)`,
  `release(slot, epoch)`.
- Lifecycle: `lmMbPlayers.unitState(p)`, `stateName(p)`, `unitTo(u, next, why)`, `unitSync(u, why)`,
  `unitCan(u, why, next)`, `unitTable`, `unitStepOk`, `stateDrift()`, `checkInvariants()`,
  `watchInvariants(ms)`.
- `lmMbAlive(p)`, `lmMbStatus(p, written)` ('alive', 'dead', 'connecting', 'offline'; written: a
  unit's offline from its written state, see "Authority"), `lmDeathScope(unit)`.
- `lmMbProfileIdx(p)`, `application.ensureMbSlots()`, `application.mbSlots`.
- Events for scripts: `multiboxSwap`, `death` ([developers/LMEvents.md](../../../../developers/LMEvents.md)).

## Measurement and performance decisions

Handoff 2026-11-30 (gameplay quality), sections 5, 9, 12, 15. Synthetic numbers are of one machine;
compare runs of one machine only.

Live capture (the game's browser console): `clientProfiler.net.start()`, play the case 30-60 s,
`clientProfiler.net.report()` (`printClientProfile()` prints it with the rest), `clientProfiler.net.stop()`.
The developer mode starts and stops it with the profiler HUD; off, each hook is one `netOn` check.
Per role (`main` P1, `unitCtl` the unit in control, `unit`, `spect` the in-game spectator, `tile`):
`cb` (a socket message), `apply` (check + apply of a world update), `gap` (between two applied updates);
for spect.js connections also the stages `shift` (view + protocol shift), `lz4` (opcode 255) and
`check` (`Spect.updateCells`' walk with `LM._lmWorldWalk`); the rest of `cb` is parse + apply. P1's decoder is ws-client.js (`onMessage` in ws-receive.js)
and is not split. Input of the player in control: `cursorLate`, `inputToSend`, `inputDelay`; and
`loopLag`, `renderCpu`, `frameGap`. The Full Map tile queue (GQ-R05): `tileQWait` (receive to the
start of handling, ms), `tileQDepth` (messages queued at a slice's start), `tileQSlice` (a slice's ms),
`tileQSlices` (slices per frame) and `tileQOverdue` (messages handled past a slice's budget).
The role timing is `core/world/profiler-net.js` (115 P07). Each `start()` / `reset()` is a capture
(`epoch`): a span, a queued message or a per-connection baseline of an earlier capture never feeds it.
`frameGap` is the submission-end interval, not the display refresh. The frame's rows (`render()`):
`rafGap` (RAF timestamp interval), `rafCallbackLag`, `rafCpu` (the callback, D-02; a Replay hold or an
FPS-limit skip counts in `rafSkipped`), `submitGap` (frames submitted by PixiJS or shown by Canvas, not
physical presentation), `rafDiscontinuity` (a backwards or long gap, a hidden page), and the outer
scopes `overlay`, `pixiSubmit` (the main-thread `_lmPixiPresent`, not GPU completion) and
`afterFrame`. `setExpectedRafHz(hz)` (1-1000, `null` clears; a capture clears it) only feeds
`rafAligned` / `rafUnaligned`. With the profiler on, `phases` and `step` are histograms of the world
frame step. `problems`: `prepSceneCaught` (a scene that threw in a frame still counted as prepared),
`prepNoContext`, `invalidInputStamp`; `textureUploads` is the capture's share of
`lmCounters.textureUploads`; `labels` says what the ambiguous rows measure. No live draw counter or
texture memory estimate exists (no owner list of all textures).
Receipts: `received` and `rxGap` per role are the browser's socket callbacks (not server send time,
RTT or accepted-world jitter): the main socket in `onMessage` (ws-receive.js, whose whole synchronous
handling is main's `cb` and bytes), a spect.js socket in its binding before the tile queue; a
quarantined tile's (#116) count as `quarantined`, apart. Main's `apply` (the compressed opcode 16
only; the uncompressed one is not timed) and `commitGap` (between accepted world updates:
`net.commit` on its own line before each `onWorldCommit` in agar-world-updates.js,
private-world-updates.js and senpa.js) count only inside a main socket message, so Replay Studio
and Practice, which call `handleMessage` directly, do not feed them. `applyToSubmit`: an accepted
world to the first PixiJS submission after it (not input-to-photon). For cadence, use one
continuous capture, not netbench's alternating on/off rounds.
Input (an accepted mousemove, world-init.js): `inputDispatch` (event stamp to handler; a missing or
future stamp is an `invalidInputStamp`), `inputHandler`; `inputDelay` stays the legacy row. The
committed aim: the first accepted input opens a token on the player in control (`lmActiveUnit(true)`),
the send of that player consumes it (`net.aim` in `LM.sendPosition` and a unit's `sendCursor`):
`inputToCommittedAim` (oldest input) and `latestInputToCommittedAim` on a verified send (the agar.io
family, the units); Sigmally, Senpa and Garix sends are `aimUnverified`; a focus, socket, generation
or life change or a token older than 1 s is `aimDiscarded` (not network loss); a Practice socket's
send is `aimPractice` and starts `practiceInputToApply` (to the first applied world after it).
`lmCounters.report()` adds `mbHandoffs` (`lmMbHandoff`), `mbHandoffGaps` (a change of the drawn copy the
hand-over could not smooth; while the drawn places are only further apart than it eases, a verified old
copy whose source still feeds in step with its transform stays drawn first, at most the animation time,
`_lmMbKeepDrawn`), `mbTransferRefused` (a change of the drawn copy that carried no identity or
motion: the pair was not proven one physical cell, #112 C04-A; also a stalled drawn copy's proven
successor the loss step did not promote, FM-C07 T07), `mbLookConverged` (two looks of one
player, one with a piece drawn, met and that one recoloured its pieces once: the unavoidable late
convergence, never turned back), `mbLookApart` (a new piece of another account on a look of its
connection, out of split reach of that look's player, given a look of its own before it is drawn),
`mbLookKept` (one in reach, left on the look: no evidence which player it is; #112 FM-C01,
`_lmMbLookAccount`), `ghostRejudged` / `ghostHeld` (the ghost
verdict cache per frame), `calibChecks` (`_lmCalibrate`), `tileQOverdue`, `tileQRenewals` and
`tileQShed` (tiles the queue renewed and their messages not handled).
The Full Map fault ring (`lmFmFaultSnapshot()`, `mb-feed-match.js`; numbers only, no account, name or skin)
also notes the look provenance (#116 D2): `look-account-conflict` (a look's colour change reached a piece
of another account, `_lmMbLookSpread`; the colour still spreads) and `look-key-change` (a piece left the look
of its account for another look of the same parts, `_lmMbLookMoved`); in the developer mode only also
`look-converged` (D3: the share gave one look's colour to another; source, generation and raw id of the copy
whose look gave way, whether it had a piece drawn, the evidence of the order and both colours) and
`camera-jump` (B4: a valid zoom target or scale that changed by more than 1.5 times in one frame, with the
camera snapshot `cam`; `render-frame.js` `setScale`). The share gives a colour for good only on its
hide step's evidence (`_lmMbShareClear`: the pair's twin link and this step's search index, never an empty
one); C-share's skip (`_lmMbShareKept`) passes only pairs that never reach that test.

Synthetic (plain Node, the real code, `new Function` scope; `--help` of each):
`developers/bench/netbench.js` (packet cost per role; `--loop` the event loop with the tile queue;
`--check` every scenario in seconds), `mbframe.js` (frame start: moveCell, sort, hide step; `--food`
the food list under tile stall / recover turns), `calibbench.js` (calibration checks per frame). The
matrix of section 15: A single, B single-sp / single+sp, C single-fm / single+FM, D 2p, E 2p-fm,
F 6p, G 6p-fm, H spect (the main connection spectating + the in-game spectator), I fm-spect /
'FM spect' (spectating + the 15 tiles).

- Tile queue (see Invariants): the passive tiles' messages run in `Spect.LM_TILE_Q_MS` (2 ms) slices,
  overdue ones (`LM_TILE_Q_LAG_MS`, 80 ms) up to `LM_TILE_Q_HARD_MS` (8 ms) a slice; a queue a second
  behind (or `LM_TILE_Q_MAX` long) renews its heaviest tile. `netbench.js --loop` reports input, cursor,
  frame and apply lag per budget (0: off), the tiles renewed and the slices' p99 / max; `--model MS`
  gives every message a fixed simulated cost (deterministic: real-time runs move with the machine's
  load by more than the policies differ). GQ-R01, base vs bounded, `--model`, p95 / max ms: at 0.5 ms
  a message every mode is identical; 6p-fm at 1.5 ms (the page saturated) input 12.0 / 20.8 -> 8.2 /
  9.0, frame 21.3 / 27.2 -> 16.5 / 18.4, the controlled player's packets 23.8 / 27.9 -> 18.1 / 20.0,
  slices max 22.5 -> 9.0, tiles 106 -> 967 ms p95 (one renewed); at 2.5 ms (overloaded) the old queue
  ran 0.9-3 s slices and every lag went to seconds, the bounded one keeps input under 10 ms, slices at
  10 ms and renews 7-12 tiles. The controlled player and the frame come first; under overload the
  tiles are what falls behind.
- GP-12, passive decode in a worker: not done. A tile message costs ~0.16 ms on the main thread, its
  decode ~8 % of it (shift 0.006, LZ4 0.002, parse 0.005 ms; the stage split of `netbench.js`, means
  per role: shift 0.002-0.005, lz4 0.002-0.007, check 0.001 ms); the rest is applying the world update,
  which stays on the main thread in socket order. The socket comes from an external factory
  (`window.createLegendWebSocket`, spect.js `connect`), so a worker cannot own it: every packet would
  go to the worker and back, a round trip per packet that costs more than the ~0.013 ms it saves.
  Revisit only if live captures show `shift` + `lz4` + `check` dominating `cb`.
- GP-06, interpolating and sorting the hidden copies: kept. Skipping them saves at most ~0.2 ms a
  frame (`mbframe.js --skip-hidden`, 6P+FM), and an exact separation would change results: a copy
  drawn again would start its interpolation from another point (`lmMbHandoff` reads the interpolated
  places) and the draw order would change. The frame's cost is the identity search of the hide step
  (`lmMbFrameHide`, ~3 ms p50 at 6P+FM), not the hidden copies' interpolation.
- GP-09, food transitions (`mbframe.js --food`: tiles stalling and recovering by turns, a 15-tile
  outage every 12 s): `lmFoodDrawList` p50 ~0.01 ms, a frame where a stall starts or ends p95
  ~0.8 ms, `_lmFoodStaleSweep` (every 100 ms while a source is stale) p50 ~0.3 ms, p95 1.2-1.9 ms,
  max 3-4 ms (the first sweep of a stall). No change: no frame-sized spike. A pellet made before the
  cell class's fields settled is moved to the new shape by V8 at its first read (~5-10 us each): the
  bench reads every pellet once after its warm-up; a live session settles its shapes in its first
  frames.
- #112 FM-C04-C durable proof (the hidden copy's `_lmMbPhysicalEvidence`, mb-twins.js
  `_lmMbPhysicalNote` / `_lmMbPhysicalHeld`), measured before it was added: of a stable pair proven 1, 2,
  10 or 100 frames before its drawn copy's source stalled, with one or three hidden copies,
  only 1 frame / 1 copy eased, the 7 others jumped; with
  the record all 8 ease and the refusals hold (a transform change at the stall, a replaced socket, a
  rival near the drawn copy, an ambiguous pair, a link that cannot be proven again after a gap). It
  adds no search per stable pair (the record is carried while the link holds; a gap or a transform
  change proves the same pair again once). `mbframe.js` 6P+FM hide p50 / p95, the same machine back to
  back (other load on it): before 2.80-2.98 / 3.87-4.62 ms, after (with FM-C01's account check) 2.94-3.33
  / 4.24-5.95 ms; single+FM 1.10 / 2.22 -> 1.01 / 1.88 ms: within the run-to-run spread.
- #112 FM-C07 T14 measurement (15 tiles on a 5 x 3 grid, 180 players, a player of 16 pieces,
  the main socket; Node, this machine): the hide step with the identity reads 2.7-5.2 ms a frame (max
  5-20 ms), at most 2.1 index searches per copy a frame (an all-pairs pass would be ~65000 for its 360
  copies), the look registry at most 340 keys, at most one durable proof record per copy (checked).

## Verification

`node developers/tests/mbswap.js`; `node developers/tools/verify.js multibox` runs it.
