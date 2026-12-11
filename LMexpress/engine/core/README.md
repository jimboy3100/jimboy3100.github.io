# Engine core

The engine of the game page, split by domain into classic scripts under `LMexpress/engine/core/`. Each
file is a TypeScript source (`.ts`, registered in `developers/typescript.sources.json`) built to the
committed `.js` that the pages load. Layers, load order and state owners: [ARCHITECTURE.md](../../../ARCHITECTURE.md).

- `play.html` loads every core file with its own parser-blocking tag, in
  the order of the `lm-core-modules` list of the compatibility bootloader `../ogario.v4.js` (which loads
  the same list itself only for a page that has no tags for them).
- `boot/lib-guard.js` creates the shared engine objects (`window.legendmod` = `LM`, `application`,
  `Settings`, `drawRender`, `hotkeysSetup`, `core`) and `window._lmMergeDescriptors`. Later files add
  their members to one of them inside `window._lmMergeDescriptors(obj, {...})` or define classic
  globals, and each ends by setting its own flag `window._lmCore_<name> = true`.
- Tests read the whole core as one text, `readSource('ogario/ogario.v4.js')`
  (`developers/tests/lib/source-paths.js`, from that list).

Edit the `.ts`, then `node developers/tools/build-typescript.js --write` and `--check`, and
`node developers/tools/typecheck.js` ([Verification in AGENTS.md](../../../AGENTS.md#verification)).

## Folders and their owning docs

| Folder | Owning doc | Contents |
| --- | --- | --- |
| [account](account/) | [this index](#account) | account profile, stats and settings packets |
| [agar-config](agar-config/) | this row | the agar.io identity (`agar-config/agar-identity.js`), website login (`agar-config/agar-auth.js`) and account actions (`agar-config/agar-actions.js`); the GameConfiguration index (`agar-config/config-index.js`) and its section builders (`agar-config/config-values.js`, `agar-config/config-catalog.js`, `agar-config/config-evaluators.js`, `agar-config/config-party.js`, `agar-config/config-challenges.js`, `agar-config/config-products.js`, `agar-config/config-events.js`, `agar-config/config-economy.js`). Tests: `shopentry.js`; feature `world` |
| [app](app/) | [app README](app/README.md) | `window.application`: menus, skins, profiles, minimap, HUD |
| [boot](boot/) | [this index](#boot) | the shared objects, guards and event bus, runtime helpers, `window.core` and the boot pipeline |
| [economy](economy/) | [this index](#economy) | potions, boosts and quests of the account |
| [input](input/) | [this index](#input) | the Hotkeys tab of the menu and the keyboard and mouse handlers |
| [loader](loader/) | [loader README](loader/README.md) | `window._lmLoader` and the features loaded with `L.load` |
| [multibox](multibox/) | [multibox README](multibox/README.md) | players P1-P6, focus, Full Map reconciliation |
| [protocols](protocols/) | this row | the protocol families of the main connection: the world update reader (`protocols/world-reader.js`), the opcode readers shared with every `Spect` connection (`protocols/opcode-readers.js`), the team relay codec (`protocols/ppv7.js`), the adapter registry (`protocols/registry.js`) and the families `protocols/agario.js`, `protocols/garix.js`, `protocols/sigmally.js`, `protocols/senpa.js`. Tests: `malformed.js`; feature `world` |
| [render](render/) | [render README](render/README.md) | `window.drawRender`: PixiJS and the Canvas2D painters it takes as inputs, the frame |
| [replay](replay/) | [this index](#replay) | Replay playback |
| [rooms](rooms/) | [this index](#rooms) | Expanding Land private rooms and the debug report |
| [settings](settings/) | [settings README](settings/README.md) | settings values, themes, the renderer preference |
| [spectator](spectator/) | [this index](#spectator) | the spectator modes and following a target |
| [stats](stats/) | [this index](#stats) | the version stamp, match history, personal bests, badges |
| [ui](ui/) | [this index](#ui) | Game Over card, context menus, team relay and panels, server browser |
| [world](world/) | [world README](world/README.md) | `window.legendmod`: connection, protocol, world update |

Outside `core/`: the `Spect` unit (`../spect.js` with `../spect/`): [Spect README](../spect/README.md);
the master API and login (`../master/`, `../ogario.v4.master.js`): [master README](../master/README.md).

The sections below are the owning doc of the small folders. Their files load in the order given (a
position in the core list in parentheses when it is apart from the rest of the folder).

## account

- `account/user-settings.js` (`LM`): the account settings packet (`updateUserSettings`) and the account skin
  links (`urlReplaces`, `getImg`, `getLink`, `createSkinsHTML`).
- `account/user-info.js` (`LM`): the account profile and stats (`displayStats`, `updateUserInfo`,
  `renderUserInfoPanel`, `agarExp`).

Both load among the economy files, after `ui/match-results.js` and before `world/leaderboard.js`. The
packet handlers of `world/` call them with decoded messages (`world/proto-account.js`, `world/proto-arena.js`).

## boot

- `boot/lib-guard.js` (first core file): the library guards (a vendor script the page did not load, such as
  toastr or Switchery, is loaded again; toasts wait for it), the `window.LMEvents` bus and the internal
  hooks `window._lmHooks` (both non-writable), the state helpers `lmStateCell` and `lmStateTable` (the
  transition body that the connection, unit and tile machines share), `lmSetFreeSpectate`, the shared
  engine objects and `window._lmMergeDescriptors`.
- `boot/runtime-globals.js` (after `agar-config/agar-auth.js`): shared runtime helpers: the replay recorder
  budgets (`lmRecBudgetPlan`, `lmRecDrop`, ...), the agar.io client key, cipher and send helpers
  that the main connection and `Spect` share (`lmGenerateClientKey`, `lmShiftKey`, `lmShiftMessage`,
  `lmSendViewBytes`), regions and game modes
  (`changeregion`, `deleteGamemode`, `_lmPrivateGameMode`, the server token box), own-colour and skin
  visibility helpers.
- `boot/core-init.js` (after `input/`): `window.core` (the API userscripts call: `connect`, `sendNick`,
  `split`, `eject`, ...) and `thelegendmodproject()`, the boot pipeline. Each step (`Settings.init`,
  `application.init`, `application.connect`, `hotkeysSetup.init`, `LM.init`, `drawRender.init`,
  `master.init`, ...) runs in its own `_lmBootStep` try/catch. `../ogario.v4.static.js` starts it
  and marks the request (`window._lmStaticInitPending`); while that request is open,
  `loader/feature-loaders.js` and `../ogario.v4.master.js` start it again once their scripts are ready.

The shared objects are created only in `boot/lib-guard.js`: a later file takes them (`var LM = window.legendmod`) and
never creates them again. Tests: `loader-contract.js`, `reconnect.js`.

## economy

- `economy/potions.js` (`LM`): potion slots from the server (`newPotion`, `updatePotions`), the brew-end timer
  and autobrew.
- `economy/boosts.js` (`LM`): the active boosts list and its countdown (`displayActiveBoosts`).
- `economy/quests.js` (`LM`): the active quests list and its repaint ticker (`displayActiveQuests`), and the
  in-game quest progress box `#quest-hud` (`_lmQuestHudSync`, setting `showQuestHud`).

They load after `ui/match-results.js`, interleaved with `account/` (potions, user-settings, boosts,
quests, user-info). The wallet and event packets stay in `world/economy-handlers.js`; the shop and
economy windows are feature modules (`LMexpress/modules/economy/`).

## input

- `input/hotkeys-setup.js` (`hotkeysSetup`): the hotkey table, its defaults and migrations
  (`loadDefaultHotkeys`, `loadHotkeys`, `addMissingDefaultHotkeys`), saving (`saveHotkeys`, `queueSave`,
  `flushSave`), the Hotkeys tab (`setHotkeysMenu` fills the native menu panel `#hotkeys` that
  `app-menu-build.js` registers; `setHotkey`, `deleteHotkey`, `resetHotkeys`) and
  the key capture (`getPressedKey`).
- `input/input-handlers.js`: the window keyboard and mouse handlers, held-key release (`_lmReleaseHeldKeys`),
  the menu fit (`window.lmMenuFit`) and the HUD scale (`window.lmHudScale`).

Every input binding lives in the Hotkeys tab only; the commands themselves are
`hotkeysCommand` (`../hotkeysCommand.js`). Checks: `node developers/tools/verify.js hotkeys`.

## replay

- `replay/replay-runtime.js` (one of the last core files, before `loader/feature-loaders.js`): playback
  (`playReplayLM`, `lmReplayTogglePause`, `lmReplaySeek`, `lmReplayWatchAt`, the bar `lmReplayBarTick`),
  the empty world before a replay (`lmReplayResetWorld`: the `'replay'` scope of
  `world/world-session.js` `_lmWorldReset`) and the protocol of a recording (`LM_REPLAY_PROTOCOLS`,
  `lmReplayGuessType`, `lmReplaySourceType`), the replay connection test `lmIsReplayConn` (the connection
  state `'replay'` or the exact host `imsolo.pro.replay`, never "replay" in a live address) and the
  checkpoint helpers of Replay Studio (`lmReplayCarryStamp`, `lmReplayCarryRestore`: orientation, full
  border epoch, Teams socket), and the one replay leave `lmReplayLeave` (Replay Studio `dispose('left')`,
  `replayStop` `'left'` once, the pause flag, `playingReplayServer`): `world/ws-replay.js` `replayfunctions` calls it
  when a live server is joined, `modules/practice.js` at a session's first start.

Replay joins (issue 115 P14): Replay Studio's pending request is a ticket (`RsPending`, compared by
identity). The Studio hands it to the app with `application.offerReplayTicket(token, ticket)` before it
joins (`app/app-server-session.js`; the next `recreateWS` of that token attaches it to the 500 ms
request) or passes it directly on the same socket; `playReplayLM(key, startAt, ticket)` asks
`LMReplayStudio.acceptJoin(key, ticket)` before it resets the world and never falls back to `watch`
for a tagged call. To drop a pending join: `application.cancelReplayJoin(ticket)` (no ticket: any;
`core.disconnect` calls it before closing the socket), and inside the Studio `rejectPendingJoin`
(through `cancelPendingSelection`: close, another recording, import, link, library, eviction; from
outside, e.g. a Practice start: `LMReplayStudio.rejectPendingJoin()`).
`LMReplayStudio.committedPosition(lm)` gives the packets handled between the slices of a rebuild
(`lmReplayClockMs` reads it).

Replay known limitations (kept, no format change): the legacy sidecar cursor `c` is stride 3 without
an orientation (recordings are not reinterpreted or migrated; raw-v1 `cFrame` excluded); a clip does not
rebase the time of opcode 242 by `cutInterval`; a carried map event keeps its time and centre as recorded
(`mapEvent.centerX/centerY` are not mirrored by a checkpoint's rotation), and carried ghost cells keep
their `Date.now()` expiry; without packet times `_lmMapEventElapsed` falls back to `Date.now()`
(`world/map-event.js`). Other host tests that still look for "replay" in an address (app-hud,
app-play-entry, mb-camera-hud, private-rooms, spect-controller, agar-world-updates, profiler,
proto-account) are a follow-up.

Recording budgets are in `boot/runtime-globals.js`; Replay Studio is the lazy feature
`LMexpress/modules/replaystudio.js` ([loader README](loader/README.md)). Tests:
`replaystudio.js`; `node developers/tools/verify.js replay`.

## rooms

- `rooms/private-rooms.js` (after `stats/`): Expanding Land private rooms (`_lmRoomJoin`, `_lmRoomLeave`,
  the room code, keys and share link), the way back to the last server (`_lmJoinPrevServer`), the
  vanilla preview, chat toast trimming, the failed-purchase toast and the debug report
  (`lmDebugReport`, `lmCopyDebugInfo`, `_lmRecentErrors`).

Tests: `reconnect.js`.

## spectator

- `spectator/follow-target.js` (`LM`, after `world/leaderboard.js`): following a target: leaderboard clicks
  (`_lmSpecLbCheck`, `_lmSpecLbGhost`), the cell pick and lock (`_lmSpecClickAt`, `_lmSpecCellPick`,
  `_lmSpecCellStop`), the killer lock (`_lmWatchKiller`).
- `spectator/spect-controller.js` (`LM`, after `world/world-session.js`): the spectator mode, set only by
  `_lmSpecSetMode` (`window.lmSpecMode`: `'off'`, `'ingame'` or `'full'`; `fullSpectator` and
  `ingameSpectator` follow it), the Full Map checks (`_lmFullMapCrowdCheck`, `_lmFullMapMissing`) and
  the reconciliation that opens and closes the tiles (`_lmSpecReconcile`, `addSpect`). Both modes
  are open to every player (no licence or clan tag).

The connections themselves are `Spect` objects ([Spect README](../spect/README.md)); free spectate is
`lmSetFreeSpectate` (`boot/lib-guard.js`). Checks: `node developers/tools/verify.js multibox`.

## stats

- `stats/history-badges.js` (after `multibox/mb-players.js`): `window.OgVer` (the version stamp that
  `node developers/tools/release.js --bump` writes), the engine's escaping helper `_lmG1e` (through
  `LM.utils.escapeHtml`, its owner) and the translated text helpers `_lmG1s`, `_lmG1a`, `_lmTH`, the
  login hint, session stats, the event banner (`window._lmEventBanner`), personal bests
  (`window._lmPersonalBests`), the match history (`window._lmMatchHistory`, with the server history)
  and the badges.

The version stamp: `node --test developers/tests/release-bump.test.cjs`.

## ui

- `ui/match-results.js` (`LM`, after `world/economy-handlers.js`): the Game Over session stats card, its
  share card and their timers (`showSessionStats`).
- `ui/gui-context-chat.js` (after `boot/core-init.js`): the Bots panel events (`setGUIEvents`), context
  menus (`openContextMenu`), the animated skin scheduler, `consoleNotice`, `getParameterByName`.
- `ui/team-panels.js`: team skin/special-effect repeaters, menu panel hide and
  restore (`lmMenuPanelsHide`, `lmMenuPanelsRestore`), the helper and name characters windows, the
  minimap sector rotation, full screen.
- `ui/server-browser.js`: the live server browser and its latency scanner (`window.LMServerBrowser`).

Tests: `chatunnamed.js`.
