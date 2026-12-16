# Legend Mod architecture

How the game client is put together today, and which code owns which state. Working rules:
[developers/REPOSITORY.md](developers/REPOSITORY.md), tests: [developers/tests/README.md](developers/tests/README.md). Folder map: [developers/LIFECYCLE.md](developers/LIFECYCLE.md).
Paths are relative to the repository root.

## Layers

Each folder belongs to one layer. The third column names the dependency directions each layer keeps
(conventions for review: no new use in a forbidden direction, and the existing ones only go down).
The rule names (`world-dom`, `core-ui`, `raw-gl` and the others) are the ids of the boundary checker removed with
the ratchet checks in 85d11316c: no test enforces them now (the ledger's `moduleBoundaries` gate is outstanding).
Engine paths are under `LMexpress/engine/`.

| Layer | Folders and files | Dependency rules |
| --- | --- | --- |
| Platform and boot | `play.html`, `core/boot/`, `core/loader/`, `engine/master/`, `ogario.v4.static.js`, `captcha.js`, the phone layer `LMmobile/`, the userscript `LMexpress/LMexpress.user.js` (since 1.10.0 a small starter that downloads, keeps and runs the hosted loader `LMexpress/userscript-loader.js`, so loader fixes need no userscript version) and the extension `LMexpress/extension/` (their shared bootstrap: `developers/loader/`) | none of its own; the order is checked by `loader-contract.js` (`core-features` counts the names of `LMmobile/` as feature code: the engine core does not call the phone layer) |
| Domain core | `core/world/`, `core/protocols/`, `core/multibox/`, `core/spectator/`, `spect.js` and `engine/spect/`, `core/settings/` (the settings definitions), `core/replay/`, `quadtree.js`, `wasm_quadtree.js` | `world-dom`, `world-ui-functions`, `parsers-ui`, `settings-dom`, `multibox-render`, `core-ui` (no call into `core/ui/` or `core/app/`), `domain-dom`, `world-app-quick`, and the owner rules `state-*` (State ownership below) |
| Render | `core/render/`: PixiJS (the only game renderer) with the Canvas2D painters `render-2d-*` as the input of its canvas backend; `render-pixi-gl.js` holds the only raw GL calls; the overlay canvas is a PixiJS top layer, the background canvas and Dying Light stay DOM canvases ([render README](LMexpress/engine/core/render/README.md)) | `render-network`, `render-engine-privates`, `engine-render-privates`, `raw-gl` |
| UI | `core/ui/`, `core/app/` (menus, HUD, skins, profiles, chat), `core/input/`, `hotkeysCommand.js`, `gamepad.js`, `skinresolver.js`, `LMexpress/modules/ui/` | `input-no-protobuf-reader`; the domain core reaches it only through state, `LMEvents` or `_lmHooks` (`core-ui`) |
| Features | `LMexpress/modules/*` (the domain modules and lazy features; `modules/utils/` and `modules/i18n/` are shared), `core/economy/`, `core/account/`, `core/rooms/`, `core/stats/`, `core/agar-config/`, `mergetimer.js`, `autoplay.js`, `anti.js`, `LMexpress/utils/` | `feature-dom-debt` (agar-config, stats, rooms), `feature-feature`, `engine-feature-privates`, `modules-engine-privates`; from the engine core: `core-features`, `core-mergetimer` |
| Compatibility | `LMexpress/LMexpress.js` (`window.init`), the thin `lm_extended_ui.js`, `skinsAndDeals.js` loaders (the old `LMexpress.sniff*.js` and `legend.sniff2.js` were deleted on 2026-12-08), the bootloaders `ogario.v4.js` and `ogario.v4.master.js` of the old URLs, the `window.*` globals and `window.LMEvents` | the public contract: `public-url-contract.js` |

- **Boot and loaders.** `play.html` lists the scripts in order (below; `developers/tests/loader-contract.js`);
  the old game page `LMexpress/LMexpress.html` is a redirect to it since 2026-12-08.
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
  `modules/utils/css-color.ts` is the explicit module pilot (#253): a TypeScript module with named exports
  that `build-typescript.js` still emits as the same classic script with its facade
  ([pattern and rollback](developers/REPOSITORY.md#explicit-module-sources-pilot)).
  Domain modules are queued in order by `LMexpress/LMexpress.js`; optional features load through
  `L.load` ([loader README](LMexpress/engine/core/loader/README.md)).
- **Compatibility layer.** Public entry points other code loads by URL: the userscript
  `LMexpress/LMexpress.user.js` with its hosted loader `LMexpress/userscript-loader.js`, and the extension
  `LMexpress/extension/content.js` (one shared bootstrap, `developers/loader/shared.js`), `LMexpress/LMexpress.js` (`window.init(modVersion,
  loaderName)` stays synchronous), the thin `lm_extended_ui.js` / `skinsAndDeals.js` loaders (the old
  `LMexpress.sniff*.js` / `legend.sniff2.js` were deleted on 2026-12-08), the `window.*` globals scripts use (`window.core`,
  `window.legendmod`, `window.application`, `window.drawRender`) and `window.LMEvents`
  ([developers/LMEvents.md](developers/LMEvents.md)). Public URLs: `developers/audit/public-urls.json`,
  checked by `developers/tests/public-url-contract.js`. Every public contract, where it is recorded and what
  checks it: the [public compatibility manifest](developers/REPOSITORY.md#public-compatibility-manifest).

## play.html load order (short)

All tags are parser-blocking classic scripts, in this order:

1. delt.io P2P socket, `LMexpress/standby-server.js`, vendor libraries (jQuery, protobuf, jQuery UI
   draggable, Bootstrap, colour picker, toastr, Switchery, rangeslider, perfect-scrollbar), small utils.
2. Translations: `languages/lm-i18n.js`, `languages/lm-en.js`, then `modules/utils/_namespace.js` and a
   few early modules, `LMexpress/i18n.js`, `LMexpress/proto.decoder.js`.
3. Master: `engine/ogario.v4.master.regionobj.js`, `engine/master/master-config.js`, `master-client.js`,
   `master-oauth.js`, `engine/ogario.v4.master.js`.
4. Emoji and animation vendors, `modules/boot/launch-params.js`, `engine/quadtree.js`,
   `engine/wasm_quadtree.js`, `engine/skinregistry.js`, `engine/skinresolver.js`.
5. Engine core: `boot/lib-guard.js`, `multibox/mb-players.js`, `stats/`, `rooms/`, `multibox/mb-ghosts.js`,
   the reconciliation family `mb-feed-match.js` .. `mb-food-dedup.js` (see the multibox README),
   `mb-camera-hud.js`, `agar-config/agar-identity.js`, `agar-auth.js`,
   `boot/runtime-globals.js`, `agar-config/agar-actions.js`, `world/byte-reader.js`, `world/native-proto.js`, `app/xp-panel.js`,
   `app/video-skins.js`, `agar-config/config-*.js` (index, values, catalog, evaluators, party, challenges,
   products, events, economy), `settings/theme-presets.js`, `world/el-teams.js`,
   `map-settings.js`, `render-backend-pref.js`, `settings-theme.js`, `app/*` (theme-controls, theme-apply, helpers, core, menu, skins, ppv7, chat-upload),
   `world/*` (cell-index, cell-pool, cell-entity, cell-jelly, cell-motion, cell-labels, cell-model),
   `protocols/*` (world-reader, opcode-readers, the team relay codec ppv7, then the protocol adapters registry, agario, garix, sigmally, senpa),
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
   `loader/feature-loaders.js` (starts the `L.load` features). On `play.html` the modules before `feature-loaders.js` load as the
   few comment-free files of `LMexpress/engine/bundle/` (`developers/tools/build-core-bundle.js`, the `lm-core-bundle` region, #233),
   in the same order; when none of them ran, `core-bundle-fallback.js` writes the modules' own tags. Every module keeps its own URL.
6. `engine/ogario.v4.js` (bootloader), `hotkeysCommand.js`, `captcha.js`, the Spect unit (`spect/unit-profile.js`,
   `coords.js`, `orientation.js`, `anchors.js`, `viewport-plan.js`, `net-tick.js` (`lmNetTick`, the one 40 ms
   run of every connection's cursor and Full Map tile tick, PERF-09; `LM.init` adds the main connection's
   cursor at the boot), `spect.js`, `spect/unit-transform.js`, `spect/unit-own.js`, `spect/unit-socket.js`, `spect/unit-spawn.js`,
   `spect/unit-send.js`, `spect/mb-login.js`,
   `factories.js`, `fullmap-health.js`), `autoplay.js`,
   `mergetimer.js`, `anti.js`, `ogario.v4.static.js` (runs `thelegendmodproject()`).
7. `LMexpress/LMexpress.js` (queues the domain modules in order), `modules/voice/voice-chat.js`,
   `modules/boot/post-boot.js`, reCAPTCHA.

Nothing may need a global at load time that an earlier script does not define, and no load-time
dependency cycle may be added (none today). `core/boot/lib-guard.js` creates the shared
engine objects (`window.legendmod`, `window.application`, `Settings`, `drawRender`, `hotkeysSetup`, `core`); a later engine
file takes them (`var application = window.application`, `var LM = window.legendmod`) and does not create them again, so the files do
not depend on each other through them (#80 A10, A15). Do not add a global that more than one file creates.

On agar.io the userscript and the extension write this page with its scripts as inert placeholders; their
ordered runner (`developers/loader/shared.ts` `lmxPrepareOrderedWrite`) adds them batch by batch in the same
order (an inline tag ends a batch) and preloads the scripts of the later batches as soon as the first batch
starts (#121).

Startup milestones are user timing marks (`performance.getEntriesByType('mark')`, #121); add a missing one
here rather than a second timer. Once per page: `lm:engine-start`, `lm:boot:<step>` at the end of each
`core-init.js` step (`input handlers`, `Settings.init`, `application.init`, `hotkeysSetup.init`, `LM.init`,
`drawRender.init`, ...), `lm:engine-ready`, `lm:menu-ready` (`modules/boot/init.js` startLM),
`lm:boot-screen-hidden`; `lm:renderer-ready` at each PixiJS adoption; once per main connection (flags in
its `_lmND` record): `lm:connection-open`, `lm:first-world-update`, `lm:first-world-frame` (the first frame
drawn after it) and `lm:play-allowed` (the play gate on an open game socket). The local boot cost ends at
`lm:menu-ready`; the server search, captcha and handshake waits come after it, so measure them apart.

## State ownership

One owner per state domain; other code reads it or calls the owner. Files are under
`LMexpress/engine/` unless the path says otherwise. Write an owner as `` `file`: `symbol`, ... `` (several
separated by `;`, comments in parentheses); each such file must define the symbols named with it. The #80 report (file sizes, load-time graph, what was removed and kept, appendix mapping):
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
| Player lifecycle | no single owner yet (owner's decision): flags `LM.play`, `Spect.player` / `active`, read through `lmMbAlive`, `lmMbStatus` | describe, don't add new respawn timers or flags. Each spawn counts a life (`_lmLife`, per source). P1's death is finalised once per life (#232 ARCH-03): `application.onPlayerDeath` records the life it ends (`_lmDeathOf`) and drops a later report of it, however late; a life that ends without a death (`flushData`: a server change, a replay's world reset) is lost, not dead, and clears the record |
| Socket lifecycle | `core/world/ws-client.js`: `connect`, `_lmConnResolve`, `_lmConnBind`, `_finishConnect`, `onOpen`; `core/protocols/registry.js`: `lmProtocolAdapterFor` (the Garix, Sigmally and Senpa `connect` step); `ws-lifecycle.js`: `onClose`; `ws-close.js`: `closeConnection`; `spect.js`: `Spect.connect` / `closeConnection` (units and tiles) | each `connect` bumps `_connectSeq`; callbacks of a replaced socket or older connect are dropped (counter `obsoleteSocketCallbacks`); one reconnect path per disconnect (`master.onDisconnect` in `master/master-client.js` or the private-server reconnect in `onClose`); the main connection's state `LM._lmConnState` has one writer `_lmConnTo`, which refuses a step not in `_lmConnTable` (escape `window._lmConnLenient = true`), read with `_lmConnIs('live')` ([world README](LMexpress/engine/core/world/README.md#connection-state)) |
| Region and server token | `master/master-client.js`: `master.setRegion`, `master.setRegionCopies`, `master.setServerToken` | `window.region` (the `r=` of a launch link or a search, null when none), `master.region` (the bouncer region) and `application.region` (the team relay's) are copies written by these only: `setRegion` saves the region, shows it in `#region` and reconnects; `setRegionCopies(region, to, app)` writes exactly the copies named in `to` (`'launch'`, `'master'`, `'list'` the `#region` list, `'app'`) without a save or reconnect; the launch, search and menu code (`modules/boot/boot-state.js`, `modules/server/`, `core/app/`) sets `#region` and `#server-token` through `setRegionCopies` and `setServerToken` |
| Game mode and session | `core/world/world-state.js`: `lmSetGameMode(mode, why, also)`, `lmSetLegendWorld(on, why, conn)` | `legendmod.gameMode` and the session's Expanding Land flag `isLegendWorld` are written through these; `lmSetGameMode` writes `master.gameMode` / `application.gameMode` only when `also` names them (`'master'`, `'app'`), `lmSetGameMode.copy(mode, to, holder)` only that copy (master's own in `master.setGameMode`, the chat server's in `sendServerData`), never `#gamemode` (a Private list entry there plays the mode `_lmPrivateGameMode` gives), and sends `gameModeChange` once per change while a script listens (the only sender: no per-frame compare is left, EV-10a; `replaystudio.js` puts a carried mode back through it too); the modules (`boot/init.js`, `practice.js`, `server/auto-join.js`, `server/server-search.js`) and the engine (`ws-client.js`, `ws-lifecycle.js`, `packet-dispatcher.js`, `runtime-globals.js`, `private-rooms.js`, `app-ui-bindings.js`, `app-party-state.js`, `app-ppv7.js`, `master-client.js`) call them; there is no other writer |
| Account identity | `core/agar-config/agar-identity.js`: `lmIdentitySet`, `captureOfficialUser`, `inspectExistingOfficialUser`, `checkUserLoggedIn`, `checkUserUID`, `_lmNormalizeOfficialUID` | `window.loggedIn`, `window.agarioUID`, `window.agarioEncodedUID`, `window.agarioID`, `window.agarioProfileName`, `window.expandingLandUID`, and (STATE-9b) the account's `window.LMscore`, `window.agarioLEVEL`, `window.agarioXP`, `window.agarioNextXP` (finite numbers >= 0; the level triple stays undefined until the first level), the this-week `window.lastLeaguesResponse` and the friend list `window._friendListData` (an object or null) belong to `agar-identity.js`: one `lmStateCell` each (`identity.<name>`), written only by `lmIdentitySet(partial, why)` (STATE-9a), which applies them in a fixed order and returns what changed; the window names are configurable accessors whose getter reads the cell and whose setter goes through `lmIdentitySet` (why `window`), so a plain assignment by Delta or a user script still works. It takes them from the official client's user (its login events, its user object, a short poll), never keeps the two UIDs in `localStorage` (it removes any old copy), sets `loggedIn` only once both exist and clears them on the page's `logout` event; the logins and logouts of `core/agar-config/agar-auth.js`, `core/world/proto-account.js` (the login 11, which then sends the `_lmHooks` `accountChanged` for the profile tab), `master/master-client.js` and `master/master-oauth.js` call `lmIdentitySet`, and so do the level, XP, score, leagues and friend-list writers (`core/account/user-info.js`, `core/app/xp-panel.js`, `core/world/proto-arena.js` (`_lmSetAgarioLevel`), `core/world/proto-account.js`, `core/agar-config/config-economy.js`, `core/world/ws-client.js`, `modules/profile/profile-sync.js`, `modules/leagues/leagues-modal.js`, `modules/social/friends.js`); no other file writes them (the relay payload's own `state.agarioUID` in `modules/server/snez-relay.js` is its own field) |
| Protocol adapters | `core/protocols/registry.js`: `lmProtocolAdapterFor` (one adapter per family: `agario.js` agario / legacy, `garix.js`, `sigmally.js`, `senpa.js`; `onOpen` / `onMessage` / `onClose` given the connection, called by `LM.onOpen`, `LM.onMessage`, `_clearKeepalives`); `ws-packet-guard.js`: `handleMessage`, `_lmBadPacket`; `core/world/packet-dispatcher.js`: `_lmHandlePacket`; `core/world/proto-account.js`: `unpackageMessage` | a packet read past its end throws a RangeError that `_lmBadPacket` counts (`invalidPackets`) and drops; protocol families stay separate |
| World update | `core/protocols/world-reader.js`: `lmWalkWorldLayout` (the one reader, bytes only); `core/world/agar-world-updates.js`: `_lmWorldWalk` (its wrapper, picks the layout) with `_lmWuLay` (agar, legacy, garix, sigmally), `updateCells`; `private-world-updates.js`: `garixUpdateCells`, `_handleSigmallyCellUpdate` | all or nothing: the packet is walked whole first, else nothing changes |
| Shared opcode reads | `core/protocols/opcode-readers.js`: `lmOpcodeReaders` (bytes only); `core/world/packet-dispatcher.js`: `_lmHandlePacket`; `spect.js`: `Spect.handleMessage` | opcodes 17, 32, 49, 53/54, 64, 69, 241 and 242 are read by `lmOpcodeReaders` for the main connection and every `Spect`; each connection keeps its own checks, state and errors |
| Coordinates | `spect/coords.js`: `lmRawToWorld`, `lmWorldToRaw`, `lmDisplayFlip`; `spect/unit-transform.js`: `Spect._lmXf`, `detectOrientation`, `_lmCalibrate`; `core/world/world-cell-updates.js`: `LM.translateX/Y` (Rotate Map) | one transform per connection, `world = s*k*(raw - C) + d`; orientation `_lmOri` WAITING_BORDER -> PROVISIONAL -> VERIFIED (<-> CONFLICTED); raw and world values are never flipped or rounded, rounding only when sent |
| Ghost identity | `core/multibox/mb-ghosts.js`: `lmGhost*` (`lmGhostOfRow`, `lmGhostOfName`, `lmGhostObsAtRow`, `lmGhostListExpired`), `lmCellIdentity` | one resolver for every consumer; an agar.io ghost list older than `LM_GHOST_LIST_MAX_AGE` (3 s) is unavailable |
| Cell model | `core/world/cell-index.js`: `quickSwapDelete`, `indexedPush`, `lmIdxOf`, `lmIdxRemove`, `lmIdxFilter`, `lmIdxClear`; `cell-pool.js`: `lmMainFoodPool`, `lmPelletPut`, `lmPelletTake`; `cell-entity.js`: `ogarbasicassembly` (the `Cell` constructor, `reset`, `_lmRenew`); `cell-motion.js`: `removeCell`, `moveCell` | a list keeps each cell's slot on the cell, so a removal is O(1) and a lookup does not scan; a removed pellet nothing holds is made into its connection's next pellet (`_lmRenew`); `cell-model.js` keeps the window aliases of all of them ([world README](LMexpress/engine/core/world/README.md)) |
| Food reconciliation | `core/multibox/mb-food-store.js`: `lmFoodAdd`, `lmFoodRemove`, `lmObsResetAll`; `mb-food-frame.js`: `lmFoodFrame`, `lmFoodDrawList`; `mb-food-dedup.js`: `lmFoodStats` | one food store `_lmFood` for every connection; one world reset `lmObsResetAll` (index, food, looks in that order) ([multibox README](LMexpress/engine/core/multibox/README.md)) |
| Multibox rings | `core/multibox/mb-camera-hud.js`: `lmMultiboxRing`, `lmMultiboxRingPlayer` | every path takes a player cell's ring from `lmMultiboxRing`: the Canvas2D painter `Cell.draw`, the scene gate `canUseWebGLScene` (`render-scene-gate.js`) and PixiJS through the packer `buildWebGLMultiboxRingData` of `render-pixi-shape-pack.js`, drawn by `render-pixi-fx.js` as one mesh over the bodies (`_lmPixiMbRings`) or per cell in the label pass order (`_lmPixiRingOne`) |
| Full Map coverage | `core/spectator/spect-controller.js`: `LM._lmSpecReconcile`, `_lmSpecSetMode`; `spect/factories.js`: `addFullSpectator`; `spect.js`: `_lmTileStateNow`; `core/multibox/mb-feed-match.js`: `lmSrcContributes` | tiles open only from the validated main border; tiles are `Spect` with `player` false (never slots); a source contributes from its first world update, not while stalled or dead |
| Spects collection | `core/boot/lib-guard.js`: `lmSpects` | `window.spects` is the one list of every `Spect` (multibox units, the in-game spectator, Full Map tiles); `core/boot/lib-guard.js`, the first core module, creates it, and only its owner `lmSpects` changes it (`add`, `remove`, `retain(pred, why)`, `clear(why)`), always in place: the units and tiles join it through the factories of `spect/factories.js` (`addBox`, `addSpectator`, `addFullSpectator`; `addBox` takes a unit out again when its slot cannot be attached), and they leave it through `lmSpects` in the spectator and Full Map code (`core/spectator/spect-controller.js`), the world flushes (`_lmMbStop`, `flushSpecsData` in `core/world/world-session.js`), `lmMbRemoveUnit` (`core/multibox/mb-players.js`) and the captcha of `spect.js`; the array never changes identity, so a reference held across a flush (`var spects` of `spect.js` and `mb-players.js`, a script's) stays the live list |
| Spectator follow target | `core/spectator/follow-target.js`: `targetingLead`, `_lmSpecLbGhost`, `_lmSpecCellPick`, `_lmSpecClickAt`, `_lmSpecCellPos`, `_lmWatchKiller` | the spectator follows a leaderboard row's ghost (`_lmSpecLbGhost`), a clicked cell (`_lmSpecCellPick`) or the killer (`_lmWatchKiller`) |
| Free spectate | `core/boot/lib-guard.js`: `lmSetFreeSpectate` | the one writer of `isFreeSpectate`, on the main connection and on each `Spect` unit (its callers: `core/world/ws-actions.js`, `ws-client.js`, `world-session.js`, `core/app/app-play-controls.js`, `spect.js`); a change, and only a change, emits the internal hook `freeSpectateChange` (`window._lmHooks`, `{ conn, on }`), which the phone's free spectate button (`LMmobile/LMmobile.js`) follows instead of polling; no other file assigns it |
| Pause (R) | `core/app/app-spectator-controls.js`: `setPause` | the one writer of `application.pause` and `ogario.pause`: no argument toggles (the R key, the phone's Pause button; it ends autoplay first), a boolean sets (`core/app/app-life-events.js` `_lmLifeInputEnd`, `app-visibility.js` `setAutoPlay`); a change, and only a change, emits the internal hook `pauseChange` (`{ on }`), which the phone's AI and Pause buttons (`LMmobile/LMmobile.js` `syncAiPause`) follow at once |
| Autoplay (J) | `core/boot/lib-guard.js`: `lmSetAutoPlay` | the one writer of `window.autoPlay` (its callers: `core/app/app-visibility.js` `setAutoPlay`, `modules/server/auto-join.js`); every set to off clears the `'autoplay'` session overrides of `core/settings/setting-writer.js` (the `?autoplayplayer=` launch settings of `auto-join.js`), so the player's values come back and are never saved (STATE-10); autoplay forces no display (it reads the server's record of each cell, #129); a change, and only a change, emits the internal hook `autoPlayChange` (`{ on }`), which `LMmobile/LMmobile.js` `syncAiPause` follows. One autoplay (`engine/autoplay.js` `_apDecide`) drives every player (#137): the main player at each main world update (`calcTarget`, also while you steer a unit) and each multibox unit you do not control from its own cursor loop (`spect/unit-send.js` `sendCursor` -> `lmApUnitTick`: its own cells, what its own socket saw, its own sends and cooldowns, one decision per world update of that socket); the unit you control follows you; a player that makes no progress for 3 s takes a new heading (stuck detection) |
| Map borders | `spect/coords.js`: `lmCoords` (`borderValid`: the one border rule of the main client, every unit and every tile, #266 FX-MB-19); `core/world/map-bounds.js`: `_lmBorderValid`, `_lmOnServerBorder`, `_lmServerBorderNow`, `_lmReapplyServerBorder`, `_lmApplyFullBorder`, `_lmFullBorderNow`, `setMapOffset` | opcode 64 is kept as a frozen snapshot of the connection (`_lmServerBorder`, epoch = connect sequence); a NaN, infinite, reversed or empty border is dropped before the map changes; a tab return re-applies only that snapshot, never a box derived from food, camera or viewport |
| World flush | `core/world/world-session.js`: `flushCellsData`, `_lmWorldReset`, `_lmMbStop`, `flushSpecsData` | `_lmWorldReset(scope, why)` is the one place that empties the world collections (cells, food, viruses, own cells and ids, removed cells, colours per nick, cell identities, jelly index; for a replay also the ghost rows and a new `_lmProtoEpoch`), with the scopes `'connection'`, `'connection-keep-spect'`, `'replay'` and `'main-only'` (the main connection's world with its socket open: Play under the spawn gate, the main death beside a living unit; the units' cells and the identity keep rule stay); `flushCellsData`, `lmReplayResetWorld`, `onPlay` and `onPlayerDeath` call it. `flushCellsData()` without an argument is the connection-change flush (connect, socket error or close); packet flushes (ClearAll 18/20, Expanding Land respawn) pass a boolean and keep the multibox and spectator sockets; `_lmMbStop` closes only the multibox units, `flushSpecsData` every unit, spectator and tile (server change, lost main connection), except that with living units the units stay (`'main-lost'`, `flushSpecsData('keep' / 'move')`, multibox README) |
| Leaderboard | `core/world/leaderboard.js`: `handleLeaderboard`, `_lmRefreshLbGhostData`, `_lmRefreshPredictedGhosts` | the main connection's leaderboard (`LMEvents` `leaderboard`) and its leaderboard and predicted ghosts are built here only; rows keep `wireId` / `hasWireId` beside `id` |
| Account and economy packets | `core/world/economy-handlers.js`: `updateWalletInfo`, `updateEvents`, `freeCoinTimeLeft`; `core/economy/potions.js`, `boosts.js`, `quests.js`; `core/account/user-settings.js`, `user-info.js`; `core/ui/match-results.js`: `showSessionStats` | merged into `LM` in that load order right after `economy-handlers.js`; `unpackageMessage` (`proto-account.js`) hands each protobuf response to its `_lmProto*` method (`proto-economy.js`, `proto-account.js`, `proto-skins.js`, `proto-arena.js`) ([world README](LMexpress/engine/core/world/README.md)); these do not touch the page: their toasts, DOM events and the login's UID go out as the `_lmHooks` `uiNotice`, `uiDocEvent` and `accountChanged`, which `core/ui/match-results.js` shows (EV-8) |
| Keyboard bindings | `hotkeysCommand.js`: `hotkeysCommand`; `core/input/hotkeys-setup.js`: `hotkeysSetup.loadHotkeys` / `saveHotkeys` / `migrateMouseControls`; `core/input/input-handlers.js`: `window.onkeydown` / `onkeyup` (key dispatch) | every binding is a `hotkeysCommand` entry, edited only in the Hotkeys window |
| Settings values | `core/settings/map-settings.js`: `defaultmapsettings`, `LM_SETTINGS_SCHEMA`, `lmSettingValue`, `lmSettingsCommit` | [settings README](LMexpress/engine/core/settings/README.md) |
| Settings writer | `core/app/app-settings-storage.js`: `saveSettings`, `loadSettings`; `core/settings/map-settings.js`: `lmSettingsUserView`, `lmSettingsCommit`; `core/settings/setting-writer.js`: `lmSettingSet`, `lmSettingsOverride`, `lmSettingsClearOverrides`; `core/app/app-menu.js`: `setSettings` | a gameplay setting is changed in `defaultmapsettings` and kept by `application.saveSettings(defaultmapsettings, 'ogarioSettings')`, the one save path: it stores `lmSettingsUserView()` and then `lmSettingsCommit` sends `settingsChange` once per changed key while a script listens, also when the storage refuses the save (the change is in effect; the player is told once); `loadSettings` takes each stored value through `lmSettingValue` (a value it refuses keeps the default); the menu's `setSettings` applies one value and sends the `_lmHooks` `settingApplied` to the setting's owners; the one writer is `lmSettingSet(key, value, why, save)` (STATE-11, `core/settings/setting-writer.js`, loaded just after `map-settings.js`): it takes the value through `lmSettingValue` (a refused value changes nothing and returns false), writes it and saves through `application.saveSettings` unless `save` is false (the load, a rollback, the import, a live preview, the hotkey toggles and the listeners inside `setSettings`, which saves itself); the chat, quick panels, menu, profiles, UI buttons, hotkeys, merge timer, Dying Light and gamepad window call it; a session override (STATE-10, the same file: `lmSettingsOverride(owner, map)` / `lmSettingsClearOverrides(owner)`) forces values for a while: readers see them, `lmSettingsUserView()` (the save, the load commit, the export, the preset Undo snapshot) reports the player's value, so a forced value is never saved and sends no `settingsChange`, and a held key the player changes meanwhile is his choice (saved, kept after the clear); its one owner is autoplay (`lmSetAutoPlay` and `auto-join.js`, which write no setting directly); `engine/gamepad.js` `applyOpts` still writes through its `settings()` alias, and `settings.js` S9 checks each setting's owner and consumers |
| Textures | `core/app/app-skins.js`: `application.loadSkin`; `core/app/app-skin-jobs.js`: `cacheSkin`; `core/app/app-core.js`: `customSkinsCache`; `skinresolver.js`: `window.LMSkinResolver`; `core/render/render-pixi-skin-upload.js`: `_lmQueueSkinUpload`; `core/render/render-pixi-skin-gpu.js`: `_lmScheduleSkinUploads`, `uploadSkinTexture`, `_lmSkinGpuPut`, `_lmGlSkinArrayMake`, `_lmSkinBankAdd`; `core/render/render-pixi-gl.js`: `_lmSkinGl`; `core/render/render-pixi-text.js`: `_lmPixiTexArray` | skin canvases are uploaded into PixiJS texture arrays (`_lmPixiTexArray`: the skin arrays and their second bank, also the label atlas pages) on the PixiJS context only (`_lmSkinGl`, the raw calls in `render-pixi-gl.js`); there is no other GPU context (#74 R) ([app README](LMexpress/engine/core/app/README.md), [render README](LMexpress/engine/core/render/README.md)) |
| Camera | `core/render/render-frame.js`: `drawRender.setView`, `drawRender.getMultiboxFrame` | `setView` is called once per frame by the world frame step (`lmWorldFrameStep`, `core/world/frame-step.js`) before anything is drawn, scaled by the frame time; it follows the player, the multibox frame `getMultiboxFrame` gives (the focused unit or the middle of both players) or World Spectate's pan |
| World frame step | `core/world/frame-step.js`: `lmWorldFrameStep`, its chat phase `lmWorldChatFrame` (over `lmWorldChatLookup`) | the part of a frame that draws nothing (cell moves, game mode event, camera and view box, cursor, sort, multibox hide step, Dying Light, `compareCells`, chat lookup), once a frame from `renderFrame` before it draws; each phase timed in `clientProfiler` (`recordPhase`, `recordStep`) while the profiler is on |
| Cell labels | `core/world/cell-labels.js`: `irenderfromagario` (Canvas2D label raster); `core/render/render-pixi-label-atlas.js`: `_lmTextAtlasGet`, `_lmTextPassCells`, `_lmLabelBase`; `core/render/render-scene-gate.js`: `_lmLabelExt`, `_lmLabelExt2D` | the PixiJS labels are drawn where `Cell.draw`'s Canvas2D label is (`_lmLabelBase`), so a backend switch or a frame drawn by the Canvas2D painters does not move them ([render README](LMexpress/engine/core/render/README.md)) |
| Frame scheduling | `core/render/render-2d-overlays.js`: `drawRender.render` (started by `drawRender.init`); `render-frame.js`: `renderFrame` (its drawing phases `_lmFrame*` there and in `render-frame-layers.js`); `render-pixi-init.js`: `_lmPixiBoot`, `_lmPixiChain`, `_lmPixiAdopt`, `_lmPixiFrameStart` | the one `requestAnimationFrame` loop; it always schedules the next frame, also after an exception. PixiJS draws every frame it can (WebGL2 by default, opt-in WebGPU, the canvas backend without WebGL2); `_lmPixiChain` always ends with the canvas backend, then the Canvas2D painters alone ([render README](LMexpress/engine/core/render/README.md#pixijs-the-game-renderer)) |
| Frame stages (#267) | `render-frame.js`: `renderFrame` and its phase methods `_lmFrame*` (the order is in the [render README](LMexpress/engine/core/render/README.md)); the cell scene `_lmFrameCellScene` with `render-pixi-cell-pack.js` | `renderFrame` is the one owner of a frame's stages: each phase takes what an earlier one decided as arguments and returns what a later one needs. The per-cell marks `_webglRendered`, `_webglCellIdx` and `_webglZ` are the cell scene's output for this frame only: the scene writes them, the Canvas2D cell pass (`_lmFrameCells`, `Cell.draw`) reads them to skip what the GPU drew, and every frame resets them for the cells it keeps ("RESET PREVIOUS FRAME OWNERSHIP"). They stay on the cell because that pass already walks the cells; moving them into a frame object is a per-frame hot-path change, which needs the Chrome A/B. The pack and run records are owned by `render-pixi-cell-pack.js` alone |
| Feature loading | `core/loader/feature-loaders.js`: `window._lmLoader`, `L.load` / `isLoaded` / `retry`, `lazy(load, ready, run, failKey)` | feature scripts and the on-demand scripts of modules and engine load through `_lmLoader.load` (module lists through `add`); never a new `<script>` injector; Replay Studio, Practice, Discover features and Theme workshop load on first use. [loader README](LMexpress/engine/core/loader/README.md) |
| Replay recording | `core/world/packet-dispatcher.js`: `_lmHandlePacket`; `core/replay/replay-runtime.js`: `LM_REPLAY_PROTOCOLS` | a game is recorded from the packets `handleMessage` hands to `_lmHandlePacket`; Sigmally and Senpa are read by their protocol adapters (`core/protocols/sigmally.js`, `senpa.js`) and not recorded (not in `LM_REPLAY_PROTOCOLS`; `LmUnrecordedServerType` in `developers/types/connection.d.ts`, checked by `typecheck.js`) |
| Replay flags | `core/world/ws-replay.js`: `lmSetRecLive`, `replayfunctions`; `core/replay/replay-runtime.js`: `lmSetReplayPaused`, `lmSetReplayQuiet`, `lmReplayBarTick` | `window._lmRecLive` (a live game is being recorded), `window._lmReplayPaused` (public; the phone layer reads it) and `window._lmReplayQuiet` are plain data properties, typed readonly on Window, each with one writer (STATE-14): `lmSetRecLive(on, why)` (`core/world/ws-replay.js`, which also sets its start value) and `lmSetReplayPaused(on)` / `lmSetReplayQuiet(q)` (`core/replay/replay-runtime.js`). `replayfunctions` sets them on each connect: a recorded live server gets a new recording slot and `_lmRecLive` true, a replay, Practice or an unrecorded server none and false, and leaving a replay for a live server sets `_lmReplayPaused` false; `closeConnection` (`core/world/ws-close.js`), the Practice session (`modules/practice.js`, which sets the live recording aside and back), `playReplayLM` and Replay Studio's pause call the setters; `_lmReplayQuiet` is set only around one packet of a Replay Studio seek (`handle`: 1, or 2 while that packet's chat lines are still shown) and put back to 0 in its `finally`: the game then changes only the world (`LMEvents` stay quiet, `_lmHooks` listeners still run). No other file writes them. The replay bar's 250 ms tick (`lmReplayBarTick.run`) starts at Replay Studio's take-over in `playReplayLM` and clears itself on the tick that hides the bar once no replay is driven (LC-7) |
| HTML escaping | `LMexpress/modules/utils/html-escape.js`: `LM.utils.escapeHtml` (`&`, `<`, `>`, `"`, `'` and the backtick), `escapeBasic` (`&`, `<`, `>`) | the translate-and-escape helpers use it; modules take it by name |
| Phone mouse input | `LMmobile/LMmobile.js`: `window.lmIsEmulatedMouse(e)` | on phones (`LM_IS_MOBILE`) the mouse listeners (`input-handlers.js`, `render-scene-gate.js`, `world-init.js`) ignore only the browser's emulated mouse events after a tap (`sourceCapabilities.firesTouchEvents`, else within 700 ms of a touch); a real mouse and the joystick still work |
| Diagnostics | `core/world/profiler.js`: `window.clientProfiler` (its role timing `clientProfiler.net`: `profiler-net.js`; the one capture contract and its versioned report: `clientProfiler.capture`, #225; frame stability in `net.report().frames`; the opt-in freeze recorder `clientProfiler.freeze`), `window.lmCounters` (`inc`, `report`), `window.lmProtocolAudit` | counts only; the protocol audit is off unless `window._lmProtocolAuditEnabled` |
| Script events | `core/boot/lib-guard.js`: `window.LMEvents` | non-writable; emit only while a script listens (`_has`) |

## Resource lifecycle

Every resource that is made again and again (a socket, a worker, a cache, a GPU object) has one owner that
makes it and one release path. Write the owner as in the State ownership table (`` `file`: `symbol`, ... ``,
several separated by `;`) and the test that proves the release by its file name (`reconnect.js`, a file under
`developers/tests`; its `.ts` source counts), or `none` when no test proves it.

| Resource | Owner (file: symbol) | Release path | Proving test |
| --- | --- | --- | --- |
| Main socket | `core/world/ws-client.js`: `connect`, `_lmConnBind`, `_finishConnect`; `ws-close.js`: `closeConnection` | `connect` closes the socket before it (`closeConnection`) and bumps `_connectSeq`, so the callbacks of a replaced socket are dropped; `closeConnection` also stops the reconnect, watchdog, keepalive and login timers of the connection | `reconnect.js` |
| Multibox and spectator sockets | `spect.js`: `Spect.connect`, `closeConnection`; `core/world/world-session.js`: `_lmMbStop`, `flushSpecsData` | each `Spect` closes its own socket (`closeConnection`); `_lmMbStop` closes the multibox units, `flushSpecsData` every spectator and Full Map tile, and every unit when the main session ends (with living units a lost main socket or a same-URL reconnect keeps them, a server change of the same game moves them: multibox README "Main connection lost, server change") | none |
| Bots worker | `core/agar-config/agar-actions.js`: `LMBotsWorkerSocket`, `close`, `_end`, `_stopWorker` | Stop (`close`), the page's `pagehide` and a worker error end the socket through `_end`: the `pagehide` listener is removed, the worker stopped (`_stopWorker`: terminated, after its bots are closed when Stop asked for it) and the blob URL revoked; the end of a bots session stops the worker alone | none |
| PNG8 encoder worker | `LMexpress/modules/shop/shop-uploader.js`: `getOrCreatePNG8Worker`, `terminatePNG8Worker` | `terminatePNG8Worker` drops the handlers, terminates the worker and clears its idle timer: 30 s after the last job, or at once on a worker or message error (the pending jobs are rejected); the one blob URL is reused by the next worker | none |
| Video skins | `core/app/video-skins.js`: `lmVideoSkinRegistry`, `pauseVideos` | the registry's tick pauses a video not drawn for a while and frees one not drawn for longer (the skin of one of our players stays): its frame clock is stopped, the element emptied and taken out of `window.videoSkinPlayer`; the tick stops itself when no video is left | none |
| Skin cache | `core/app/app-skin-lookup.js`: `_lmTrimSkinCache`, `_lmSkinTrimLater`; `core/app/app-helpers.js`: `lmSkinCachePickEvict` | `_lmTrimSkinCache` drops the skins not used lately once the cache holds more URLs or bytes than its limits (the skins our players are assigned count as used), at most once a second during a burst of loads (`_lmSkinTrimLater` runs the skipped pass) | none |
| IndexedDB skin and audio stores | `core/agar-config/agar-identity.js`: `LMSkinStorage`, `evictIfNeeded`, `clear` | each write evicts the oldest entries (by timestamp) over 1,000 skins or 100 sounds, down to 600 or 60 when a write was aborted (a full store); one eviction per store at a time; `clear` empties both | none |
| Replay memory | `core/boot/runtime-globals.js`: `_lmRecBudgetCheck`, `_lmRecKeepLatest`, `lmRecDrop`, `lmRecCanEvict` | `_lmRecBudgetCheck` (every MiB of a recording) frees older recordings over the device's byte budget and stops the current one at it; `_lmRecKeepLatest` (the 11th packet of a recording) frees every other one; `lmRecCanEvict` keeps the current recording, a replay that is playing and one being saved | none |
| PixiJS resources | `core/render/render-pixi-init.js`: `_lmPixiDrop`, `_lmPixiWaitEnd`, `_lmPixiDisposeInit`, `_lmPixiFreeOwnedDraws` | `_lmPixiDrop` (another backend chosen, a failure) frees the skin arrays, label atlas and caches, the owned draws (`_lmPixiFreeOwnedDraws`, each once, no shared buffer or foreign texture), the big textures, stage, renderer and canvas; `_lmPixiWaitEnd` and `_lmPixiDisposeInit` free a PixiJS that was never adopted | none |

## Adding a feature with the owner objects

Owners are small classes with private state behind one instance and a thin global (#267). Use them; do not
copy what they do.

1. **Find the owner first** (the State ownership table above, then the area README). Extend it; never add a
   second implementation or a local wrapper around it.
2. **Settings:** add the key to `LM_SETTINGS_DEFAULTS` / `LM_SETTINGS_SCHEMA` (`core/settings/map-settings.js`).
   Read it with `lmSetting(key)`: `effective()` is the value in use, `saved()` the player's, and `fit(v)` /
   `orDefault(v)` check a value. All are typed by the key. Write it with `lmSettingSet` (`setting-writer.js`). The
   Settings rows come from the schema (`addChoiceBox` / `addSliderBox`).
3. **Stored data:** one section of `window.lmStore` (`LmStoreDoc`, `modules/utils/_namespace.js`): `get(k)` and
   `set(k, v)`, a section declared with its rule. Never add a `localStorage` key.
4. **Player actions:** what an aim, a split, a feed or a spawn packet means comes from `lmActionPolicy`
   (`core/boot/runtime-globals.js`: `lineAim`, `multiSplitOp`, `actionKind`, `spawnView`, ...). Each player
   (P1 `legendmod`, a `Spect` unit) keeps its own socket, frame, pacing and checks.
5. **Coordinates:** convert through `lmCoords` (`spect/coords.js`: raw, world, display, screen; the camera
   projection, the map circle and border, Rotate Map's reflection, the border rule, the minimap projection
   `minimapFrame`, the Replay recording's camera `recordedCamera`). Never write the maths again.
6. **Timers, listeners and teardown:** take a scope with `lmUtil.scope(id)` (`LmFeatureScope`). Add every
   subscription, timer, DOM listener and request (`request()`: its signal goes to the `fetch`, `done()` when it
   answered) to it and end them all with its one `dispose()`. A part that starts and stops on its own (one attempt,
   one on / off) takes its own id (`'musicFx.attempt'`). A 5 s menu tick goes on `window.lmMenuClock`.
7. **Windows and menus:** `LM.ui.windowControl` (`LmWindowControl`), `LmCloseRoute` and
   `LM.ui.createModalOverlay` (`theme/modal-chrome.js`). The menu is shown and hidden only through
   `application.showMenu` / `hideMenu` (`app-menu-visibility.js`). Every input binding is a Hotkeys entry.
8. **Loading:** load the script on first use through `window._lmLoader.load` (or `lazy()`), never a `<script>`
   of your own.
9. **State with steps** (a life, a connection, a unit): add a `lmStateCell` or `lmStateTable`
   (`core/boot/lib-guard.js`), not a new flag.
10. **Text and tests:** new text in English through `developers/i18n/add.js` and `lmT`. Add one quick check to
    the area's existing node test (the README's Verification section).

## Sessions per connection slot (staged plan, #253 RC-01/02)

Goal: one session object per connection slot, owning that slot's socket, login, world and life, for the main
player (P1), the Multibox units (P2-P6), the Full Map tiles and the in-game spectator, Replay and Practice. Each
session stays separate: its own socket, generation, life, readiness and recovery (LM-R01); a failure of one never
resets another. The public fields (`legendmod.play`, `Spect.active`, `spects` ...) stay as the session's public
view, so scripts and Delta keep working.

What exists (stage 0, done): the shared transition engine `lmStateTable` (`core/boot/lib-guard.js`) under three
written states with one writer each: P1's connection `LM._lmConnState` (`_lmConnTo`, `ws-lifecycle.js`), a unit's
life `_lmUnitState` (`lmMbPlayers.unitTo`, `core/multibox/mb-players.js`) and a tile's `_lmTileState`
(`Spect#_lmTileTo`, `spect.js`); the slot registry `lmMbPlayers` (`reserve` / `attach` / `release`, one unit per
slot for life); the one list `lmSpects`; the shared world reset `_lmWorldReset(scope, why)`; Replay and Practice as
session types of the main connection (`lmSessionType`).

| Stage | Change | Behaviour | Proof |
| --- | --- | --- | --- |
| 1 | The unit's written state leads (#266 FX-MB-07): each unit step writes `unitTo(u, next, why)` first and its flags follow from the step, in the order the step has today. Starts with the steps whose flags no reader sees in between (death, removal, give-up); the write before `onclose`'s focus move stays until `lmSetMbUnit`'s takes read the written state. | unchanged | `mbswap.js` / `reconnect.js` lifecycle cases, `stateDrift()` 0 |
| 2 | A read-only session view per slot (`lmMbPlayers.session(slot)`: kind, connection, written state, life, generation) over the three writers above, used by the readers that now combine flags (`lmMbStatus`, `lmMbAlive`, the HUD and roster). | unchanged | the same cases, one reader at a time |
| 3 | P1's life as a written state (`LM._lmLifeState`, the owner decision of the State ownership table's "Player lifecycle" row), so P1 and the units answer the same questions the same way. | needs the owner's decision | `reconnect.js` death / respawn cases |
| 4 | The socket steps of a unit and a tile (`Spect.connect` / `onclose` / `closeConnection`) and of P1 (`connect` / `onClose`) behind one session interface (`open`, `close(why)`, `retire`), each implementation its own (protocol families, Full Map tiles, Replay and Practice stay separate). | unchanged | `reconnect.js`, `malformed.js` |
| 5 | Replay and Practice as their own session kinds instead of flags of the main connection (`_lmEvReplayOn`, `LMPractice.on`). | unchanged | `replaystudio.js`, `practice.js` |

Each stage is its own commit with its generated outputs and can be reverted alone. Stage 1 starts with the
transitions that have no reader between the flag write and the state write. Done: the removal
(`lmMbRemoveUnit` writes REMOVED before every effect, `terminate` no longer writes it). Not done yet:
`onclose` and `_lmOwnLost` write flags that other owners read before the step ends (#266 FX-MB-07: the
reasons are in the row).

## Remaining loose globals

The `window.*` names that are not an owner instance, by group, with the reason each stays (#267). A new feature
adds none: it uses the owners above.

| Group | Names (examples) | Why it stays |
| --- | --- | --- |
| Public script API | `legendmod` / `LM` / `ogario` (the main connection), `application`, `drawRender` / `legendmod2`, `core`, `master`, `defaultmapsettings`, `spects`, `LMEvents`, `LM.utils` | Userscripts, Delta, the extension, Expanding Land and older installed copies read and call them by name (public URL contract). Their fields stay; new state goes into an owner object kept on them (for example `drawRender._lmMapBg`, `LM.server.search`). |
| Connection fields on `legendmod` | `play`, `playerCells`, `_connectSeq`, `_lmLife`, `socket`, `mapOffsetX` ... | They are the main connection's own record, which every protocol family, Replay and Practice share. Each domain has one writer (State ownership table). A per-slot session object over P1, units and Full Map tiles is the planned replacement (#253 RC-01/02); it keeps these as the public view. |
| `drawRender` render state | `camX`, `camY`, `overlayCanvas`, the PixiJS handles | The render files are classic scripts that share them every frame. Moving them behind an accessor is a per-frame hot-path change: it needs the Chrome A/B and `glbatch --pixi` evidence. |
| `application` UI flags | `pause`, `mbSlots`, `_lmMenuRev`, `_lmAutoRespAt` ... | They are the UI owner's own fields (`app-*.js` are its members), and scripts read `application.pause` and friends. |
| Single-writer data properties | `multiboxPlayerEnabled`, `mainPlayerDeadMbActive`, `_lmMbDeathMenuAt`, `autoPlay`, `_lmRecLive`, `_lmReplayPaused`, `_lmReplayQuiet`, `region`, `lmSpecMode`, `fullSpectator`, `ingameSpectator` | Each has one writer (STATE-9..14 in the table above). They stay plain properties because scripts, the phone layer and Delta read them. |
| Account identity | `loggedIn`, `agarioUID`, `agarioLEVEL`, `LMscore` ... | Accessors over `lmStateCell`s (`lmIdentitySet`). A plain assignment by Delta or a script still works. |
| Expanding Land death screen | `_elDeathUiLockedUntil`, `_elDeathVisual`, `_screenShakeStart`, `_elGameOverStatsTimer`, `_elPendingGameSessionStats`, `_forceGameOverStats` | The public view of their owners: `lmElDeathUiLock` and `lmClearElDeathEffects` (`render-pixi-deathfx.js`), and `LM._lmElGameOverCancel` (`proto-arena.js`). `_forceGameOverStats` is a console switch. |
| Owner instances | `lmStore`, `lmCoords`, `lmActionPolicy`, `lmMbPlayers`, `lmSpects`, `lmMenuClock`, `lmUtil`, `_lmLoader`, `lmCounters`, `clientProfiler`, `_lmHooks` | The thin global name of one owner object (private state inside). Kept so that classic scripts loaded by URL can reach it. |
| Classic-script functions | `lmMbAlive`, `lmMainCentre`, `lmSettingValue`, `lmT` ... | No modules on the site: a function one script defines and another calls is global. Many are thin wrappers over an owner (`lmMainCentre` over `lmCoords`, `lmSettingValue` over `lmSetting`). |
| Load markers | `_lmCore_<file>`, `_lmCoreBundleRan` | Feature loading and the core bundle fallback check them (`feature-loaders.js`, `core-bundle-fallback.js`). |
| Third-party globals | `$` / `jQuery`, `toastr`, `PIXI`, `MC`, `grecaptcha`, agar.io's own | They are not ours. They are read where needed and never extended. |

## Known debts

- **Shared globals.** Modules still read and write each other's state on `window` (`legendmod`,
  `application`, `drawRender`, `spects`, `defaultmapsettings`, ...). The owners above are a
  convention; only setting owners (`settings.js` S9) and the script order of the pages
  (`loader-contract.js`) are checked.
- **Native TypeScript build & strict checking (#82).** GitHub Pages still serves committed classic `.js` files with no on-site build or bundler. Maintained first-party browser scripts (engine, modules, loaders, userscripts, addons, extension runtime, mobile, website helpers) are written in native TypeScript, registered in `developers/typescript.sources.json` (plus `developers/loader/` for loader/extension entrypoints), and compiled locally to classic `.js` by `developers/tools/build-typescript.js` and `developers/loader/build.js`; Node tools, bots, test suites and the deployed relay and monitor backend (`server/lm-server/server.ts`, its own `tsconfig.lm-server.json`) compile cleanly via `developers/tools/build-node-typescript.js`. All eight TypeScript configs enforce `strict: true`, `noUnusedLocals`, `noUnusedParameters`, `allowUnreachableCode: false`, `allowUnusedLabels: false`, `allowJs: false`, `checkJs: false`, and transitive JS exclusion (`developers/tools/typecheck.js` pinned to TypeScript `5.7.3`; `--contracts-only` prints SKIP). Checker directives (`@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`) stay at `0`, and `any` only with a commented compatibility boundary. Only third-party vendor bundles (the socket.io-client builds `socket-io.min.js` and `socket.io_agar.js` among them), upstream `agario/` client captures, and generated `skinregistry.js`/`extension/texts.js`/i18n outputs remain non-TS `.js`.
- **Large files.** 9 engine files are above 2,000 lines (24 at #80's baseline): four renderer files
  (`render-pixi-cells`, `render-el-map`, `render-pixi-land-pack`, `render-pixi-cell-pack`),
  `engine/spect.js`, `packet-dispatcher.js`, `cell-model.js`, `app-ppv7.js` and `agar-actions.js`; the
  list is in the [report](developers/ARCHITECTURE-REPORT.md#1-file-sizes); do not let a file or function grow.
- **Repeated creation of `drawRender` and `legendmod`.** The render files (and `settings-theme.js` for
  `legendmod`) still create `window.drawRender` / `window.legendmod` again
  (`window.drawRender = window.legendmod2 = window.drawRender || {}`), so each of them defines it at load
  time; no load-time cycle remains ([report](developers/ARCHITECTURE-REPORT.md#2-load-time-dependency-graph-and-cycles)).

Migration plan (phases in order) and status:

| Phase | Status |
| --- | --- |
| 1. Canonical source and module extraction | engine split by domain into `engine/core/` and `LMexpress/modules/` as classic scripts; no ES modules and no build step on the site (GitHub Pages serves the files as they are, by owner decision); explicit module sources emitted as classic scripts: pilot `modules/utils/css-color.ts` (#253) |
| 2. TypeScript | 100% of maintained first-party application scripts, addons, loaders, mobile, bots, website helpers, developer tools, and tests migrated to native strict TypeScript (`allowJs: false`, `checkJs: false`, pinned TypeScript `5.7.3` via `developers/tools/typecheck.js`, `build-typescript.js`, `build-node-typescript.js`, and `developers/loader/build.js`); generated `.js`/`.cjs` outputs remain committed for GitHub Pages and Node CLI parity. Only third-party vendor bundles (`vendor/`, `senpa_module.js`, `jquery*`, `socket-io.min.js`, `socket.io_agar.js`), archived snapshots (`quarantine/`, `agario/`), and pure generator outputs remain non-TS `.js`. |
| 3. State ownership and lifecycle | main connection: `LM._lmConnState` with one writer `_lmConnTo` and the table `_lmConnTable` (ws-lifecycle.js); players: one writer `lmMbPlayers.unitTo` with `unitTable`, one selection operation `lmMbPlayers.selectPlayer(target, why)`; Full Map tiles / the in-game spectator: one writer `Spect#_lmTileTo` with `Spect._lmTileTable` (spect.js) ([multibox README](LMexpress/engine/core/multibox/README.md)); illegal steps are counted (`lmCounters`); the main connection refuses them (escape `window._lmConnLenient = true`: count and apply, [world README](LMexpress/engine/core/world/README.md#connection-state)), so do units (escape `window._lmMbLenient = true`; the actions that would revive a removed or failed unit ask `lmMbPlayers.unitCan` first and are not taken), tiles still apply them |
| 4. Agent infrastructure | these documents and the architecture checks |
| 5. Startup and rendering | lazy features through `L.load` (Replay Studio, Practice, Discover features, Theme workshop on first open); program cache of the PixiJS raw context `_lmGlProgram` |
| 6. Data-oriented optimisation | measured first; done: packed jelly points (`_lmJp`, about 18% faster jelly stages, identical output), food in typed arrays; the bench tools of `developers/bench/` |
| 7. Workers and WebAssembly | not started: `engine/wasm_quadtree.js` is a plain JS index now (the name stays), `wasm/` (one kept binary, `quadtree.wasm`) is not loaded and the cell-parser glue `engine/wasm_cells.js` and its `cell_parser.wasm` were retired (only `engine/senpa_module.js` runs Senpa's own `.wasm`); workers only where measured |
