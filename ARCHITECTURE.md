# Legend Mod architecture

How the game client is put together today, and which code owns which state. Working rules:
[developers/REPOSITORY.md](developers/REPOSITORY.md), tests: [developers/tests/README.md](developers/tests/README.md). Folder map: [developers/LIFECYCLE.md](developers/LIFECYCLE.md).
Paths are relative to the repository root.

## Layers

Each folder belongs to one layer. `node developers/tests/boundaries.js` checks the directions between
them with the rules of `developers/tests/fixtures/boundaries.json` (each rule's `from` folders and the
folders whose names or private members it forbids; the uses that existed when a rule came are its
`debt`, which only goes down). Engine paths are under `LMexpress/engine/`.

| Layer | Folders and files | Boundaries rules |
| --- | --- | --- |
| Platform and boot | `play.html`, `LMexpress/LMexpress.html`, `core/boot/`, `core/loader/`, `engine/master/`, `ogario.v4.static.js`, `captcha.js`, the phone layer `LMmobile/`, the userscript `LMexpress/LMexpress.user.js` and the extension `LMexpress/extension/` (their shared bootstrap: `developers/loader/`) | none of its own; the order is checked by `loadorder.js` and `loader-contract.js` (`core-features` counts the names of `LMmobile/` as feature code: the engine core does not call the phone layer) |
| Domain core | `core/world/`, `core/protocols/`, `core/multibox/`, `core/spectator/`, `spect.js` and `engine/spect/`, `core/settings/` (the settings definitions), `core/replay/`, `quadtree.js`, `wasm_quadtree.js` | `world-dom`, `world-ui-functions`, `parsers-ui`, `settings-dom`, `multibox-render`, `core-ui` (no call into `core/ui/` or `core/app/`), `domain-dom`, `world-app-quick`, and the owner rules `state-*` (State ownership below) |
| Render | `core/render/`: PixiJS (the only game renderer) with the Canvas2D painters `render-2d-*` as the input of its canvas backend; `render-pixi-gl.js` holds the only raw GL calls; the overlay canvas is a PixiJS top layer, the background canvas and Dying Light stay DOM canvases ([render README](LMexpress/engine/core/render/README.md)) | `render-network`, `render-engine-privates`, `engine-render-privates`, `raw-gl` |
| UI | `core/ui/`, `core/app/` (menus, HUD, skins, profiles, chat), `core/input/`, `hotkeysCommand.js`, `gamepad.js`, `skinresolver.js`, `LMexpress/modules/ui/` | `input-no-protobuf-reader`; the domain core reaches it only through state, `LMEvents` or `_lmHooks` (`core-ui`) |
| Features | `LMexpress/modules/*` (the domain modules and lazy features; `modules/utils/` and `modules/i18n/` are shared), `core/economy/`, `core/account/`, `core/rooms/`, `core/stats/`, `core/agar-config/`, `mergetimer.js`, `autoplay.js`, `anti.js`, `LMexpress/utils/` | `feature-dom-debt` (agar-config, stats, rooms), `feature-feature`, `engine-feature-privates`, `modules-engine-privates`; from the engine core: `core-features`, `core-mergetimer` |
| Compatibility | `LMexpress/LMexpress.js` (`window.init`), the thin `LMexpress.sniff*.js`, `legend.sniff2.js`, `lm_extended_ui.js`, `skinsAndDeals.js` loaders, the bootloaders `ogario.v4.js` and `ogario.v4.master.js` of the old URLs, the `window.*` globals and `window.LMEvents` | the public contract: `publicapi.js`, `public-url-contract.js`, `globals.js` |

- **Boot and loaders.** `play.html` lists the scripts in order (below); `LMexpress/LMexpress.html` is
  the legacy page with the same mandatory order (`developers/tests/loader-contract.js`).
  `engine/ogario.v4.js` and `engine/ogario.v4.master.js` are compatibility bootloaders for the old
  URLs; the code lives in `engine/core/` and `engine/master/`. `core/boot/lib-guard.js` sets up the
  library guards and the `LMEvents` bus, `core/boot/runtime-globals.js` shared runtime helpers,
  `core/boot/core-init.js` `window.core` and `thelegendmodproject()`, which `engine/ogario.v4.static.js`
  starts: each step (`Settings.init`, `application.init`, `application.connect`, `hotkeysSetup.init`,
  `LM.init`, `drawRender.init`, `master.init`) runs in its own try/catch.
- **Engine core.** Four shared objects carry the engine, each spread over several files through
  `window._lmMergeDescriptors(obj, {...})`:
  `window.legendmod` (`LM`: connection, protocol, world; `core/world/*`),
  `window.drawRender` (= `window.legendmod2`: canvases, PixiJS (the only game renderer: WebGL2, opt-in
  WebGPU, its canvas backend) with the Canvas2D painters as its inputs, frame; `core/render/*`),
  `window.application` (menus, skins, profiles, minimap; `core/app/*`),
  `window.Settings` (theme; data in `core/settings/settings-theme.js`, the Theme tab in
   `core/app/app-theme-controls.js`, the page appliers in `core/app/app-theme-apply.js`).
  Multibox units and Full Map tiles are `Spect` objects (`engine/spect.js`), each with its own socket,
  listed in `window.spects` and, for players, in the `lmMbPlayers` registry (`core/multibox/mb-players.js`).
  `engine/master/` is the agar.io master API (`window.master`: versions, regions, `findServer`, login).
- **Features.** `LMexpress/modules/`: plain IIFEs with a load guard that register on `window.LM`
  (convention: [developers/REPOSITORY.md](developers/REPOSITORY.md#extracted-modules-lmexpressmodules)).
  Domain modules are queued in order by `LMexpress/LMexpress.js`; optional features load through
  `L.load` ([loader README](LMexpress/engine/core/loader/README.md)).
- **Compatibility layer.** Public entry points other code loads by URL: the userscript
  `LMexpress/LMexpress.user.js` and the extension `LMexpress/extension/content.js` (one shared
  bootstrap, `developers/loader/shared.js`), `LMexpress/LMexpress.js` (`window.init(modVersion,
  loaderName)` stays synchronous), the thin `LMexpress.sniff*.js` / `legend.sniff2.js` /
  `lm_extended_ui.js` / `skinsAndDeals.js` loaders, the `window.*` globals scripts use (`window.core`,
  `window.legendmod`, `window.application`, `window.drawRender`) and `window.LMEvents`
  ([developers/LMEvents.md](developers/LMEvents.md)). Public URLs: `developers/audit/public-urls.json`,
  checked by `developers/tests/public-url-contract.js`.

## play.html load order (short)

All tags are parser-blocking classic scripts, in this order:

1. delt.io P2P socket, `LMexpress/standby-server.js`, vendor libraries (jQuery, protobuf, jQuery UI
   draggable, Bootstrap, colour picker, toastr, Switchery, rangeslider, perfect-scrollbar), small utils.
2. Translations: `languages/lm-i18n.js`, `languages/lm-en.js`, then `modules/utils/_namespace.js` and a
   few early modules, `LMexpress/i18n.js`, `LMexpress/proto.decoder.js`.
3. Master: `engine/ogario.v4.master.regionobj.js`, `engine/master/master-config.js`, `master-client.js`,
   `master-oauth.js`, `engine/ogario.v4.master.js`.
4. Emoji and animation vendors, `utils/buffer.js`, `modules/boot/launch-params.js`, `engine/quadtree.js`,
   `engine/wasm_quadtree.js`, `engine/skinregistry.js`, `engine/skinresolver.js`.
5. Engine core: `boot/lib-guard.js`, `multibox/mb-players.js`, `stats/`, `rooms/`, `multibox/mb-ghosts.js`,
   the reconciliation family `mb-feed-match.js` .. `mb-food-dedup.js` (see the multibox README),
   `mb-camera-hud.js`, `agar-config/agar-identity.js`, `agar-auth.js`,
   `boot/runtime-globals.js`, `agar-config/agar-actions.js`, `world/native-proto.js`, `app/xp-panel.js`,
   `app/video-skins.js`, `agar-config/config-*.js` (index, values, catalog, evaluators, party, challenges,
   products, events, economy), `settings/theme-presets.js`, `world/el-teams.js`,
   `map-settings.js`, `render-backend-pref.js`, `settings-theme.js`, `app/*` (theme-controls, theme-apply, helpers, core, menu, skins, ppv7, chat-upload),
   `world/*` (cell-index, cell-pool, cell-entity, cell-jelly, cell-motion, cell-labels, cell-model),
   `protocols/*` (world-reader, opcode-readers, then the protocol adapters registry, agario, garix, sigmally, senpa),
   `world/*` (world-state, ws-client and its slices
   ws-receive .. ws-packet-guard, packet-dispatcher, proto-economy, proto-account, proto-skins, proto-arena,
   economy-handlers), `ui/match-results.js`,
   `economy/*` (potions, boosts, quests), `account/*` (user-settings, user-info), `world/leaderboard.js`,
   `spectator/follow-target.js`, `world/world-session.js`, `spectator/spect-controller.js`, `world/map-bounds.js`,
   `world/*` (world-cell-updates and its slices private-world-updates .. world-init, profiler, then
   frame-step), `render/*` (el-map, pixi-gl, scene-gate, pixi-glsl, pixi-skin-gpu, pixi-skin-upload,
   pixi-land-pack, pixi-shape-pack, pixi-label-atlas, pixi-cell-pack, pixi-init, pixi-cells, pixi-text,
   pixi-world, pixi-fx, frame, frame-layers, the stand-in 2D context 2d-pixi-ctx .. 2d-pixi-removed,
   the Canvas2D painters 2d-guides .. 2d-areas, 2d-overlays, pixi-deathfx; pixi-gl holds every raw GL
   call, pixi-glsl .. pixi-cell-pack the shared GLSL, packers and uploads the PixiJS meshes take, none
   of them a renderer of its own; PixiJS itself loads lazily through `L.load('pixi')`, started by
   `setCanvas`), `input/*`, `boot/core-init.js`, `ui/*`, `replay/replay-runtime.js`,
   `loader/feature-loaders.js` (starts the `L.load` features).
6. `engine/ogario.v4.js` (bootloader), `hotkeysCommand.js`, `captcha.js`, the Spect unit (`spect/unit-profile.js`,
   `coords.js`, `orientation.js`, `anchors.js`, `viewport-plan.js`, `net-tick.js` (`lmNetTick`, the one 40 ms
   run of every connection's cursor and Full Map tile tick, PERF-09; `LM.init` adds the main connection's
   cursor at the boot), `spect.js`, `spect/mb-login.js`, `factories.js`, `fullmap-health.js`), `autoplay.js`,
   `mergetimer.js`, `anti.js`, `ogario.v4.static.js` (runs `thelegendmodproject()`).
7. `LMexpress/LMexpress.js` (queues the domain modules in order), `modules/voice/voice-chat.js`,
   `modules/boot/post-boot.js`, reCAPTCHA.

`developers/tests/loadorder.js` checks that nothing needs a global at load time that an earlier
script does not define, and that no load-time dependency cycle is new or grew (baseline
`developers/tests/fixtures/loadorder-cycles.json`: none today). `core/boot/lib-guard.js` creates the shared
engine objects (`window.legendmod`, `window.application`, `Settings`, `drawRender`, `hotkeysSetup`, `core`); a later engine
file takes them (`var application = window.application`, `var LM = window.legendmod`) and does not create them again, so the files do
not depend on each other through them (#80 A10, A15). `developers/tests/globals.js` keeps the number of globals
created in more than one file, and the number of files that create them, at or below
`developers/tests/fixtures/globals-writers-baseline.json`.

## State ownership

One owner per state domain; other code reads it or calls the owner. Files are under
`LMexpress/engine/` unless the path says otherwise. Write an owner as `` `file`: `symbol`, ... `` (several
separated by `;`, comments in parentheses): `node developers/tools/architecture-inventory.js` checks that
each such file exists and defines the symbols named with it, and `--write` records the callers, state,
timers, script order and tests of every owner in [developers/ARCHITECTURE-INVENTORY.md](developers/ARCHITECTURE-INVENTORY.md)
(#80 A0). The #80 report (file sizes, load-time graph, what was removed and kept, appendix mapping):
[developers/ARCHITECTURE-REPORT.md](developers/ARCHITECTURE-REPORT.md).

A new store takes its writer from `lmStateCell(name, initial, {validate, table, event, counter})`
(`core/boot/lib-guard.js`, STATE-1): `set(value, why)` returns whether it was applied (the same value
is a no-op), a refused value or step is counted in `lmCounters` (`stateCellRefused` unless a counter is
named), each change raises `generation` and sets `why` / `at`, and the optional LMEvents event is
built only while it has a listener. `onChange` is for the owner's follow-ups, not a second event bus.
A state kept on each object (the main connection, a multibox unit, a spectator tile) takes its
transition body from `lmStateTable(name, table, {get, set, counter, pair, warn, ...})` (same file,
STATE-2): `to(obj, next, why, onlyFrom)` and `ok(from, why, next)` over the domain's own table
(`'*'` or the domain's wildcard, same-state rows with `sameRows`), an illegal step counted under the
domain's counter and refused, or applied with `apply` or its `lenient()` escape.

| Domain | Owner (file: function) | Invariants |
| --- | --- | --- |
| Selected player | `core/multibox/mb-players.js`: `lmMbPlayers.selectPlayer`, `lmSetMbUnit`; `core/app/app-multibox.js`: `application._lmMbFocus` | Every focus change is `lmMbPlayers.selectPlayer(target, why)` (only `lmMbFocusCheck` calls `lmSetMbUnit` itself). `lmSetMbUnit` is the only writer of `window.multiboxPlayerEnabled`; it sets `lmMbPlayers.activeSlot` (read-only getter), bumps `lmMbPlayers.focusSeq` and emits `multiboxSwap`. Routes: the user's whys go to `_lmMbFocus` (selection and manual respawn); the automatic ones to `lmSetMbUnit` (no spawn). Details: [multibox README](LMexpress/engine/core/multibox/README.md) |
| Multibox death flags | `core/multibox/mb-players.js`: `lmMbPlayers.setMainHeld`, `lmMbPlayers.setDeathMenuAt` | `window.mainPlayerDeadMbActive` (read through `lmMbMainHeld`) and `window._lmMbDeathMenuAt` (the death menu latch; Esc clears it through `application._lmMbMenuByHand`) are written only there (STATE-13); both stay plain window properties |
| Player slots | `core/multibox/mb-players.js`: `lmMbPlayers` (`reserve`, `attach`, `release`) | P1 = `window.legendmod`, P2-P6 = `Spect` units; at most `LM_MB_MAX_PLAYERS` (6); a slot keeps its unit for life; only `player === true` units get one |
| Profiles per player | `core/app/app-profiles.js`: `application.ensureMbSlots` (allocator of `application.mbSlots`); `core/multibox/mb-players.js`: `lmMbProfileIdx` (read-only) | `lmMbProfileIdx` returns -1 for an unassigned slot; no slot plays another slot's profile |
| Player lifecycle | no single owner yet (owner's decision): flags `LM.play`, `Spect.player` / `active`, read through `lmMbAlive`, `lmMbStatus` | describe, don't add new respawn timers or flags |
| Socket lifecycle | `core/world/ws-client.js`: `connect`, `_finishConnect`, `onOpen`; `ws-lifecycle.js`: `onClose`; `ws-close.js`: `closeConnection`; `spect.js`: `Spect.connect` / `closeConnection` (units and tiles) | each `connect` bumps `_connectSeq`; callbacks of a replaced socket or older connect are dropped (counter `obsoleteSocketCallbacks`); one reconnect path per disconnect (`master.onDisconnect` in `master/master-client.js` or the private-server reconnect in `onClose`); the main connection's state `LM._lmConnState` has one writer `_lmConnTo`, which refuses a step not in `_lmConnTable` (escape `window._lmConnLenient = true`), read with `_lmConnIs('live')` ([world README](LMexpress/engine/core/world/README.md#connection-state)) |
| Region and server token | `master/master-client.js`: `master.setRegion`, `master.setRegionCopies`, `master.setServerToken` | `window.region` (the `r=` of a launch link or a search, null when none), `master.region` (the bouncer region) and `application.region` (the team relay's) are copies written by these only (boundaries rule `state-region`): `setRegion` saves the region, shows it in `#region` and reconnects; `setRegionCopies(region, to, app)` writes exactly the copies named in `to` (`'launch'`, `'master'`, `'list'` the `#region` list, `'app'`) without a save or reconnect; the launch, search and menu code (`modules/boot/boot-state.js`, `modules/server/`, `core/app/`) sets `#region` and `#server-token` through `setRegionCopies` and `setServerToken` |
| Game mode and session | `core/world/world-state.js`: `lmSetGameMode(mode, why, also)`, `lmSetLegendWorld(on, why, conn)` | `legendmod.gameMode` and the session's Expanding Land flag `isLegendWorld` are written through these (boundaries rules `state-gameMode`, `state-isLegendWorld`); `lmSetGameMode` writes `master.gameMode` / `application.gameMode` only when `also` names them (`'master'`, `'app'`), `lmSetGameMode.copy(mode, to, holder)` only that copy (master's own in `master.setGameMode`, the chat server's in `sendServerData`), never `#gamemode` (a Private list entry there plays the mode `_lmPrivateGameMode` gives), and sends `gameModeChange` once per change while a script listens (the only sender: no per-frame compare is left, EV-10a; `replaystudio.js` puts a carried mode back through it too); the modules (`boot/init.js`, `practice.js`, `server/auto-join.js`, `server/server-search.js`) and the engine (`ws-client.js`, `ws-lifecycle.js`, `packet-dispatcher.js`, `runtime-globals.js`, `private-rooms.js`, `app-ui-bindings.js`, `app-party-state.js`, `app-ppv7.js`, `master-client.js`) call them; the rules have no debt |
| Account identity | `core/agar-config/agar-identity.js`: `lmIdentitySet`, `captureOfficialUser`, `inspectExistingOfficialUser`, `checkUserLoggedIn`, `checkUserUID`, `_lmNormalizeOfficialUID` | `window.loggedIn`, `window.agarioUID`, `window.agarioEncodedUID`, `window.agarioID`, `window.agarioProfileName` and `window.expandingLandUID` belong to `agar-identity.js`: one `lmStateCell` each (`identity.<name>`), written only by `lmIdentitySet(partial, why)` (STATE-9a), which applies them in a fixed order and returns what changed; the window names are configurable accessors whose getter reads the cell and whose setter goes through `lmIdentitySet` (why `window`), so a plain assignment by Delta or a user script still works. It takes them from the official client's user (its login events, its user object, a short poll), never keeps the two UIDs in `localStorage` (it removes any old copy), sets `loggedIn` only once both exist and clears them on the page's `logout` event; the logins and logouts of `core/agar-config/agar-auth.js`, `core/world/proto-account.js` (the login 11, which then sends the `_lmHooks` `accountChanged` for the profile tab), `master/master-client.js` and `master/master-oauth.js` call `lmIdentitySet`. The boundaries rules `state-loggedIn` and `state-agarioUID` have no debt (the relay payload's own `state.agarioUID` in `modules/server/snez-relay.js` is allowed); `state-identityIds` records the plain writes of the other four names left in `core/account/user-info.js`, `core/world/packet-dispatcher.js` and `core/world/ws-client.js`, which reach the owner through the accessors |
| Protocol adapters | `core/protocols/registry.js`: `lmProtocolAdapterFor` (one adapter per family: `agario.js` agario / legacy, `garix.js`, `sigmally.js`, `senpa.js`; `onOpen` / `onMessage` / `onClose` given the connection, called by `LM.onOpen`, `LM.onMessage`, `_clearKeepalives`); `ws-packet-guard.js`: `handleMessage`, `_lmBadPacket`; `core/world/packet-dispatcher.js`: `_lmHandlePacket`; `core/world/proto-account.js`: `unpackageMessage` | a packet read past its end throws a RangeError that `_lmBadPacket` counts (`invalidPackets`) and drops; protocol families stay separate |
| World update | `core/protocols/world-reader.js`: `lmWalkWorldLayout` (the one reader, bytes only); `core/world/agar-world-updates.js`: `_lmWorldWalk` (its wrapper, picks the layout) with `_lmWuLay` (agar, legacy, garix, sigmally), `updateCells`; `private-world-updates.js`: `garixUpdateCells`, `_handleSigmallyCellUpdate` | all or nothing: the packet is walked whole first, else nothing changes |
| Shared opcode reads | `core/protocols/opcode-readers.js`: `lmOpcodeReaders` (bytes only); `core/world/packet-dispatcher.js`: `_lmHandlePacket`; `spect.js`: `Spect.handleMessage` | opcodes 17, 32, 49, 53/54, 64, 69, 241 and 242 are read by `lmOpcodeReaders` for the main connection and every `Spect`; each connection keeps its own checks, state and errors |
| Coordinates | `spect/coords.js`: `lmRawToWorld`, `lmWorldToRaw`, `lmDisplayFlip`; `spect.js`: `Spect._lmXf`, `detectOrientation`, `_lmCalibrate`; `core/world/world-cell-updates.js`: `LM.translateX/Y` (Rotate Map) | one transform per connection, `world = s*k*(raw - C) + d`; orientation `_lmOri` WAITING_BORDER -> PROVISIONAL -> VERIFIED (<-> CONFLICTED); raw and world values are never flipped or rounded, rounding only when sent |
| Ghost identity | `core/multibox/mb-ghosts.js`: `lmGhost*` (`lmGhostOfRow`, `lmGhostOfName`, `lmGhostObsAtRow`, `lmGhostListExpired`), `lmCellIdentity` | one resolver for every consumer; an agar.io ghost list older than `LM_GHOST_LIST_MAX_AGE` (3 s) is unavailable |
| Cell model | `core/world/cell-index.js`: `quickSwapDelete`, `indexedPush`, `lmIdxOf`, `lmIdxRemove`, `lmIdxFilter`, `lmIdxClear`; `cell-pool.js`: `ogarCellPool`, `getPooledCell`; `cell-entity.js`: `ogarbasicassembly` (the `Cell` constructor, `reset`, `_lmRenew`); `cell-motion.js`: `removeCell`, `moveCell` | a list keeps each cell's slot on the cell, so a removal is O(1) and a lookup does not scan; a released cell is reused through its `reset`; `cell-model.js` keeps the window aliases of all of them ([world README](LMexpress/engine/core/world/README.md)) |
| Food reconciliation | `core/multibox/mb-food-store.js`: `lmFoodAdd`, `lmFoodRemove`, `lmObsResetAll`; `mb-food-frame.js`: `lmFoodFrame`, `lmFoodDrawList`; `mb-food-dedup.js`: `lmFoodStats` | one food store `_lmFood` for every connection; one world reset `lmObsResetAll` (index, food, looks in that order) ([multibox README](LMexpress/engine/core/multibox/README.md)) |
| Multibox rings | `core/multibox/mb-camera-hud.js`: `lmMultiboxRing`, `lmMultiboxRingPlayer` | every path takes a player cell's ring from `lmMultiboxRing`: the Canvas2D painter `Cell.draw`, the scene gate `canUseWebGLScene` (`render-scene-gate.js`) and PixiJS through the packer `buildWebGLMultiboxRingData` of `render-pixi-shape-pack.js`, drawn by `render-pixi-fx.js` as one mesh over the bodies (`_lmPixiMbRings`) or per cell in the label pass order (`_lmPixiRingOne`) |
| Full Map coverage | `core/spectator/spect-controller.js`: `LM._lmSpecReconcile`, `_lmSpecSetMode`; `spect/factories.js`: `addFullSpectator`; `spect.js`: `_lmTileStateNow`; `core/multibox/mb-feed-match.js`: `lmSrcContributes` | tiles open only from the validated main border; tiles are `Spect` with `player` false (never slots); a source contributes from its first world update, not while stalled or dead |
| Spects collection | `spect/factories.js`: `addBox`, `addSpectator`, `addFullSpectator` | `window.spects` is the one list of every `Spect` (multibox units, the in-game spectator, Full Map tiles); `core/multibox/mb-players.js` and `spect.js` create it when it is missing; a unit or tile joins it only through these factories (`addBox` takes it out again when its slot cannot be attached); the units leave it when the spectator and Full Map code (`core/spectator/spect-controller.js`) and the world flushes (`_lmMbStop`, `flushSpecsData` in `core/world/world-session.js`) replace it with a filtered copy (`flushSpecsData`: an empty one): the recorded debt of the boundaries rule `state-spects`, which refuses a new writer; so a caller reads `window.spects` again after a flush instead of keeping the old array |
| Spectator follow target | `core/spectator/follow-target.js`: `targetingLead`, `_lmSpecLbGhost`, `_lmSpecCellPick`, `_lmSpecClickAt`, `_lmSpecCellPos`, `_lmWatchKiller` | the spectator follows a leaderboard row's ghost (`_lmSpecLbGhost`), a clicked cell (`_lmSpecCellPick`) or the killer (`_lmWatchKiller`) |
| Free spectate | `core/boot/lib-guard.js`: `lmSetFreeSpectate` | the one writer of `isFreeSpectate`, on the main connection and on each `Spect` unit (its callers: `core/world/ws-actions.js`, `ws-client.js`, `world-session.js`, `core/app/app-play-controls.js`, `spect.js`); a change, and only a change, emits the internal hook `freeSpectateChange` (`window._lmHooks`, `{ conn, on }`), which the phone's free spectate button (`LMmobile/LMmobile.js`) follows instead of polling; `developers/tests/statehooks.js` fails on any other assignment |
| Map borders | `core/world/map-bounds.js`: `_lmBorderValid`, `_lmOnServerBorder`, `_lmServerBorderNow`, `_lmReapplyServerBorder`, `_lmApplyFullBorder`, `_lmFullBorderNow`, `setMapOffset` | opcode 64 is kept as a frozen snapshot of the connection (`_lmServerBorder`, epoch = connect sequence); a NaN, infinite, reversed or empty border is dropped before the map changes; a tab return re-applies only that snapshot, never a box derived from food, camera or viewport |
| World flush | `core/world/world-session.js`: `flushCellsData`, `_lmWorldReset`, `_lmMbStop`, `flushSpecsData` | `_lmWorldReset(scope, why)` is the one place that empties the world collections (cells, food, viruses, own cells and ids, removed cells, colours per nick, cell identities, jelly index; for a replay also the ghost rows and a new `_lmProtoEpoch`), with the scopes `'connection'`, `'connection-keep-spect'`, `'replay'` and `'main-only'` (the main connection's world with its socket open: Play under the spawn gate, the main death beside a living unit; the units' cells and the identity keep rule stay); `flushCellsData`, `lmReplayResetWorld`, `onPlay` and `onPlayerDeath` call it. `flushCellsData()` without an argument is the connection-change flush (connect, socket error or close); packet flushes (ClearAll 18/20, Expanding Land respawn) pass a boolean and keep the multibox and spectator sockets; `_lmMbStop` closes only the multibox units, `flushSpecsData` every unit, spectator and tile (server change, lost main connection) |
| Leaderboard | `core/world/leaderboard.js`: `handleLeaderboard`, `_lmRefreshLbGhostData`, `_lmRefreshPredictedGhosts` | the main connection's leaderboard (`LMEvents` `leaderboard`) and its leaderboard and predicted ghosts are built here only; rows keep `wireId` / `hasWireId` beside `id` |
| Account and economy packets | `core/world/economy-handlers.js`: `updateWalletInfo`, `updateEvents`, `freeCoinTimeLeft`; `core/economy/potions.js`, `boosts.js`, `quests.js`; `core/account/user-settings.js`, `user-info.js`; `core/ui/match-results.js`: `showSessionStats` | merged into `LM` in that load order right after `economy-handlers.js`; `unpackageMessage` (`proto-account.js`) hands each protobuf response to its `_lmProto*` method (`proto-economy.js`, `proto-account.js`, `proto-skins.js`, `proto-arena.js`) ([world README](LMexpress/engine/core/world/README.md)); these do not touch the page: their toasts, DOM events and the login's UID go out as the `_lmHooks` `uiNotice`, `uiDocEvent` and `accountChanged`, which `core/ui/match-results.js` shows (EV-8) |
| Keyboard bindings | `hotkeysCommand.js`: `hotkeysCommand`; `core/input/hotkeys-setup.js`: `hotkeysSetup.loadHotkeys` / `saveHotkeys` / `migrateMouseControls`; `core/input/input-handlers.js`: `window.onkeydown` / `onkeyup` (key dispatch) | every binding is a `hotkeysCommand` entry, edited only in the Hotkeys window |
| Settings values | `core/settings/map-settings.js`: `defaultmapsettings`, `LM_SETTINGS_SCHEMA`, `lmSettingValue`, `lmSettingsCommit` | [settings README](LMexpress/engine/core/settings/README.md) |
| Settings writer | `core/app/app-settings-storage.js`: `saveSettings`, `loadSettings`; `core/settings/map-settings.js`: `lmSettingsUserView`, `lmSettingsCommit`; `core/app/app-menu.js`: `setSettings` | a gameplay setting is changed in `defaultmapsettings` and kept by `application.saveSettings(defaultmapsettings, 'ogarioSettings')`, the one save path: it stores `lmSettingsUserView()` and then `lmSettingsCommit` sends `settingsChange` once per changed key while a script listens, also when the storage refuses the save (the change is in effect; the player is told once); `loadSettings` takes each stored value through `lmSettingValue` (a value it refuses keeps the default); the menu's `setSettings` applies one value and sends the `_lmHooks` `settingApplied` to the setting's owners; there is no single writer function yet: the direct writes outside `core/settings/map-settings.js` (menus, profiles, chat, hotkeys, autoplay, Dying Light, the gamepad window, auto-join) are the recorded debt of the boundaries rule `state-settings`, which refuses a new writer, and `settings.js` S9 checks each setting's owner and consumers |
| Textures | `core/app/app-skins.js`: `application.loadSkin`; `core/app/app-skin-jobs.js`: `cacheSkin`; `core/app/app-core.js`: `customSkinsCache`; `skinresolver.js`: `window.LMSkinResolver`; `core/render/render-pixi-skin-upload.js`: `_lmQueueSkinUpload`; `core/render/render-pixi-skin-gpu.js`: `_lmScheduleSkinUploads`, `uploadSkinTexture`, `_lmSkinGpuPut`, `_lmGlSkinArrayMake`, `_lmSkinBankAdd`; `core/render/render-pixi-gl.js`: `_lmSkinGl`; `core/render/render-pixi-text.js`: `_lmPixiTexArray` | skin canvases are uploaded into PixiJS texture arrays (`_lmPixiTexArray`: the skin arrays and their second bank, also the label atlas pages) on the PixiJS context only (`_lmSkinGl`, the raw calls in `render-pixi-gl.js`); there is no other GPU context (#74 R) ([app README](LMexpress/engine/core/app/README.md), [render README](LMexpress/engine/core/render/README.md)) |
| Camera | `core/render/render-frame.js`: `drawRender.setView`, `drawRender.getMultiboxFrame` | `setView` is called once per frame by the world frame step (`lmWorldFrameStep`, `core/world/frame-step.js`) before anything is drawn, scaled by the frame time; it follows the player, the multibox frame `getMultiboxFrame` gives (the focused unit or the middle of both players) or World Spectate's pan |
| World frame step | `core/world/frame-step.js`: `lmWorldFrameStep`, `lmWorldChatLookup` | the part of a frame that draws nothing (cell moves, game mode event, camera and view box, cursor, sort, multibox hide step, Dying Light, `compareCells`, chat lookup), once a frame from `renderFrame` before it draws; each phase timed in `clientProfiler` (`recordPhase`, `recordStep`) while the profiler is on |
| Cell labels | `core/world/cell-labels.js`: `irenderfromagario` (Canvas2D label raster); `core/render/render-pixi-label-atlas.js`: `_lmTextAtlasGet`, `_lmTextPassCells`, `_lmLabelBase`; `core/render/render-scene-gate.js`: `_lmLabelExt`, `_lmLabelExt2D` | the PixiJS labels are drawn where `Cell.draw`'s Canvas2D label is (`_lmLabelBase`), so a backend switch or a frame drawn by the Canvas2D painters does not move them ([render README](LMexpress/engine/core/render/README.md)) |
| Frame scheduling | `core/render/render-2d-overlays.js`: `drawRender.render` (started by `drawRender.init`); `render-frame.js`: `renderFrame` (its drawing phases `_lmFrame*` there and in `render-frame-layers.js`); `render-pixi-init.js`: `_lmPixiBoot`, `_lmPixiChain`, `_lmPixiAdopt`, `_lmPixiFrameStart` | the one `requestAnimationFrame` loop; it always schedules the next frame, also after an exception. PixiJS draws every frame it can (WebGL2 by default, opt-in WebGPU, the canvas backend without WebGL2); `_lmPixiChain` always ends with the canvas backend, then the Canvas2D painters alone ([render README](LMexpress/engine/core/render/README.md#pixijs-the-game-renderer)) |
| Feature loading | `core/loader/feature-loaders.js`: `window._lmLoader`, `L.load` / `isLoaded` / `retry`, `lazy(load, ready, run, failKey)` | feature scripts and the on-demand scripts of modules and engine load through `_lmLoader.load` (module lists through `add`); never a new `<script>` injector; Replay Studio, Practice, Discover features and Theme workshop load on first use. [loader README](LMexpress/engine/core/loader/README.md) |
| Replay recording | `core/world/packet-dispatcher.js`: `_lmHandlePacket`; `core/replay/replay-runtime.js`: `LM_REPLAY_PROTOCOLS` | a game is recorded from the packets `handleMessage` hands to `_lmHandlePacket`; Sigmally and Senpa are read by their protocol adapters (`core/protocols/sigmally.js`, `senpa.js`) and not recorded (not in `LM_REPLAY_PROTOCOLS`; `LmUnrecordedServerType` in `developers/types/connection.d.ts`, checked by `typecheck.js`) |
| Replay flags | `core/world/ws-replay.js`: `replayfunctions`; `LMexpress/modules/replaystudio.js`: `handle` (`_lmReplayQuiet`) | `window._lmRecLive` (a live game is being recorded) and `window._lmReplayPaused` (public; the phone layer reads it) are set by `replayfunctions` on each connect: a recorded live server gets a new recording slot and `_lmRecLive` true, a replay, Practice or an unrecorded server none and false, and leaving a replay for a live server sets `_lmReplayPaused` false; the other writes (the start value in `core/boot/runtime-globals.js`, `closeConnection` in `core/world/ws-close.js`, the Practice session in `modules/practice.js` that sets the live recording aside and back, `playReplayLM` in `core/replay/replay-runtime.js` and Replay Studio's pause) are the recorded debt of the boundaries rules `state-recLive` and `state-replayPaused`, which refuse a new writer; `window._lmReplayQuiet` is set only by Replay Studio's `handle` around one packet of a seek (1, or 2 while that packet's chat lines are still shown) and put back to 0 in its `finally`: the game then changes only the world (`LMEvents` stay quiet, `_lmHooks` listeners still run) |
| HTML escaping | `LMexpress/modules/utils/html-escape.js`: `LM.utils.escapeHtml` (`&`, `<`, `>`, `"`, `'` and the backtick), `escapeBasic` (`&`, `<`, `>`) | the translate-and-escape helpers use it; modules take it by name (`helperowners.js`) |
| Phone mouse input | `LMmobile/LMmobile.js`: `window.lmIsEmulatedMouse(e)` | on phones (`LM_IS_MOBILE`) the mouse listeners (`input-handlers.js`, `render-scene-gate.js`, `world-init.js`) ignore only the browser's emulated mouse events after a tap (`sourceCapabilities.firesTouchEvents`, else within 700 ms of a touch); a real mouse and the joystick still work (`scantrick.js`) |
| Diagnostics | `core/world/profiler.js`: `window.clientProfiler`, `window.lmCounters` (`inc`, `report`), `window.lmProtocolAudit` | counts only; the protocol audit is off unless `window._lmProtocolAuditEnabled` |
| Script events | `core/boot/lib-guard.js`: `window.LMEvents` | non-writable; emit only while a script listens (`_has`) |

## Resource lifecycle

Every resource that is made again and again (a socket, a worker, a cache, a GPU object) has one owner that
makes it and one release path, and a test that proves the release. Write the owner as in the State
ownership table (`` `file`: `symbol`, ... ``, several separated by `;`) and the test by its file name (`reconnect.js`,
a file under `developers/tests`; its `.ts` source counts), or `none` for a known gap:
`node developers/tools/architecture-inventory.js` fails when an owner file does not define a symbol named
with it, or a row names a test that does not exist or no test, and `--write` records each resource in
[developers/ARCHITECTURE-INVENTORY.md](developers/ARCHITECTURE-INVENTORY.md#resource-lifecycle).

| Resource | Owner (file: symbol) | Release path | Proving test |
| --- | --- | --- | --- |
| Main socket | `core/world/ws-client.js`: `connect`, `_finishConnect`; `ws-close.js`: `closeConnection` | `connect` closes the socket before it (`closeConnection`) and bumps `_connectSeq`, so the callbacks of a replaced socket are dropped; `closeConnection` also stops the reconnect, watchdog, keepalive and login timers of the connection | `reconnect.js` |
| Multibox and spectator sockets | `spect.js`: `Spect.connect`, `closeConnection`; `core/world/world-session.js`: `_lmMbStop`, `flushSpecsData` | each `Spect` closes its own socket (`closeConnection`); `_lmMbStop` closes the multibox units, `flushSpecsData` every unit, spectator and Full Map tile (server change, lost main connection) | `fullmaplifecycle.js`, `ingamespect.js` |
| Bots worker | `core/agar-config/agar-actions.js`: `LMBotsWorkerSocket`, `close`, `_end`, `_stopWorker` | Stop (`close`), the page's `pagehide` and a worker error end the socket through `_end`: the `pagehide` listener is removed, the worker stopped (`_stopWorker`: terminated, after its bots are closed when Stop asked for it) and the blob URL revoked; the end of a bots session stops the worker alone | `bots.js` |
| PNG8 encoder worker | `LMexpress/modules/shop/shop-uploader.js`: `getOrCreatePNG8Worker`, `terminatePNG8Worker` | `terminatePNG8Worker` drops the handlers, terminates the worker and clears its idle timer: 30 s after the last job, or at once on a worker or message error (the pending jobs are rejected); the one blob URL is reused by the next worker | `helperowners.js` |
| Video skins | `core/app/video-skins.js`: `lmVideoSkinRegistry`, `pauseVideos` | the registry's tick pauses a video not drawn for a while and frees one not drawn for longer (the skin of one of our players stays): its frame clock is stopped, the element emptied and taken out of `window.videoSkinPlayer`; the tick stops itself when no video is left | `videoskins.js` |
| Skin cache | `core/app/app-skin-lookup.js`: `_lmTrimSkinCache`, `_lmSkinTrimLater`; `core/app/app-helpers.js`: `lmSkinCachePickEvict` | `_lmTrimSkinCache` drops the skins not used lately once the cache holds more URLs or bytes than its limits (the skins our players are assigned count as used), at most once a second during a burst of loads (`_lmSkinTrimLater` runs the skipped pass) | `skincache.js` |
| IndexedDB skin and audio stores | `core/agar-config/agar-identity.js`: `LMSkinStorage`, `evictIfNeeded`, `clear` | each write evicts the oldest entries (by timestamp) over 1,000 skins or 100 sounds, down to 600 or 60 when a write was aborted (a full store); one eviction per store at a time; `clear` empties both | `indexeddb-stores.test.cjs` |
| Replay memory | `core/boot/runtime-globals.js`: `_lmRecBudgetCheck`, `_lmRecKeepLatest`, `lmRecDrop`, `lmRecCanEvict` | `_lmRecBudgetCheck` (every MiB of a recording) frees older recordings over the device's byte budget and stops the current one at it; `_lmRecKeepLatest` (the 11th packet of a recording) frees every other one; `lmRecCanEvict` keeps the current recording, a replay that is playing and one being saved | `replaymemory.js` |
| PixiJS resources | `core/render/render-pixi-init.js`: `_lmPixiDrop`, `_lmPixiWaitEnd`, `_lmPixiDisposeInit`, `_lmPixiFreeOwnedDraws` | `_lmPixiDrop` (another backend chosen, a failure) frees the skin arrays, label atlas and caches, the owned draws (`_lmPixiFreeOwnedDraws`, each once, no shared buffer or foreign texture), the big textures, stage, renderer and canvas; `_lmPixiWaitEnd` and `_lmPixiDisposeInit` free a PixiJS that was never adopted | `pixiscene.js` (headless Chrome) |

## Known debts

- **Shared globals.** Modules still read and write each other's state on `window` (`legendmod`,
  `application`, `drawRender`, `spects`, `defaultmapsettings`, ...). The owners above are a
  convention; only load-time dependencies (`loadorder.js`), call-time edges between units (`coupling.js`,
  a ratchet: no new edge, no larger cycle), the layer directions and state writers (`boundaries.js`,
  debt only goes down), duplicate names and bodies
  (`duplication.js`), helper owners (`helperowners.js`) and setting owners (`settings.js` S9) are checked.
- **Native TypeScript build & strict checking (#82).** GitHub Pages still serves committed classic `.js` files with no on-site build or bundler. Maintained first-party browser scripts (engine, modules, loaders, userscripts, addons, extension runtime, mobile, website helpers) are written in native TypeScript, registered in `developers/typescript.sources.json` (plus `developers/loader/` for loader/extension entrypoints), and compiled locally to classic `.js` by `developers/tools/build-typescript.js` and `developers/loader/build.js`; Node tools, bots, test suites and the deployed relay and monitor backend (`server/lm-server/server.ts`, its own `tsconfig.lm-server.json`) compile cleanly via `developers/tools/build-node-typescript.js`. All six TypeScript configs enforce `strict: true`, `noUnusedLocals`, `noUnusedParameters`, `allowJs: false`, `checkJs: false`, and transitive JS exclusion (`developers/tools/typecheck.js` pinned to TypeScript `5.4.5`; `--contracts-only` prints SKIP). `developers/tests/unsafetypes.js` keeps checker directives at `0` and each file's `any` count at or below its reviewed baseline (`fixtures/unsafetypes-baseline.json`), and each native source's type assertions (`as`, `as unknown as`, `<T>`, non-null `!`) at or below `fixtures/assertions-baseline.json`. Only third-party vendor bundles (the socket.io-client builds `socket-io.min.js` and `socket.io_agar.js` among them), upstream `agario/` client captures, and generated `skinregistry.js`/`extension/texts.js`/i18n outputs remain non-TS `.js`.
- **Large files.** 9 engine files are above 2,000 lines (24 at #80's baseline): four renderer files
  (`render-pixi-cells`, `render-el-map`, `render-pixi-land-pack`, `render-pixi-cell-pack`),
  `engine/spect.js`, `packet-dispatcher.js`, `cell-model.js`, `app-ppv7.js` and `agar-actions.js`; the
  generated list is in the [report](developers/ARCHITECTURE-REPORT.md#1-file-sizes), and the size ratchet of
  `architecture-inventory.js` (`developers/tests/fixtures/size-baseline.json`) keeps any file or function from growing.
- **Repeated creation of `drawRender` and `legendmod`.** The render files (and `settings-theme.js` for
  `legendmod`) still create `window.drawRender` / `window.legendmod` again
  (`window.drawRender = window.legendmod2 = window.drawRender || {}`), which makes them definers of it
  for `loadorder.js`; no cycle remains ([report](developers/ARCHITECTURE-REPORT.md#2-load-time-dependency-graph-and-cycles)).

Migration plan (phases in order) and status:

| Phase | Status |
| --- | --- |
| 1. Canonical source and module extraction | engine split by domain into `engine/core/` and `LMexpress/modules/` as classic scripts; no ES modules and no build step (GitHub Pages serves the files as they are, by owner decision) |
| 2. TypeScript | 100% of maintained first-party application scripts, addons, loaders, mobile, bots, website helpers, developer tools, and tests migrated to native strict TypeScript (`allowJs: false`, `checkJs: false`, pinned TypeScript `5.4.5` via `developers/tools/typecheck.js`, `build-typescript.js`, `build-node-typescript.js`, and `developers/loader/build.js`); generated `.js`/`.cjs` outputs remain committed for GitHub Pages and Node CLI parity. Only third-party vendor bundles (`vendor/`, `buffer.js`, `senpa_module.js`, `jquery*`, `socket-io.min.js`, `socket.io_agar.js`), archived snapshots (`quarantine/`, `agario/`), and pure generator outputs remain non-TS `.js`. |
| 3. State ownership and lifecycle | main connection: `LM._lmConnState` with one writer `_lmConnTo` and the table `_lmConnTable` (ws-lifecycle.js); players: one writer `lmMbPlayers.unitTo` with `unitTable`, one selection operation `lmMbPlayers.selectPlayer(target, why)`; Full Map tiles / the in-game spectator: one writer `Spect#_lmTileTo` with `Spect._lmTileTable` (spect.js) ([multibox README](LMexpress/engine/core/multibox/README.md)); illegal steps are counted (`lmCounters`); the main connection refuses them (escape `window._lmConnLenient = true`: count and apply, [world README](LMexpress/engine/core/world/README.md#connection-state)), so do units (escape `window._lmMbLenient = true`; the actions that would revive a removed or failed unit ask `lmMbPlayers.unitCan` first and are not taken), tiles still apply them |
| 4. Agent infrastructure | these documents and the architecture checks |
| 5. Startup and rendering | lazy features through `L.load` (Replay Studio, Practice, Discover features, Theme workshop on first open); program cache of the PixiJS raw context `_lmGlProgram` |
| 6. Data-oriented optimisation | measured first; done: packed jelly points (`_lmJp`, about 18% faster jelly stages, identical output), food in typed arrays; `developers/tests/bench.js` and `ghostbench.js` |
| 7. Workers and WebAssembly | not started: `engine/wasm_quadtree.js` is a plain JS index now (the name stays), `wasm/` (two kept binaries, `cell_parser.wasm` and `quadtree.wasm`) is not loaded and the cell-parser glue `engine/wasm_cells.js` was retired (only `engine/senpa_module.js` runs Senpa's own `.wasm`); workers only where measured |
