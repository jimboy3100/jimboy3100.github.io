# World: connection, protocol, world update

The main client's game connection (`window.legendmod`, `LM`), its packet parsers and the world they
build. Multibox units and Full Map tiles have their own parser in `../../spect.js`
([multibox README](../multibox/README.md)). Server protocols: `LMexpress/protocols/`.

## Owner

- `ws-client.js`: socket lifecycle, senders, `handleMessage`. Classic-script slices loaded one after the
  other (#80 C1), each merging its methods into `LM` in the original order: `ws-client.js` (`connect` and
  its owner steps `_lmConnResolve`, `_lmConnAccountSwitch`, `_lmConnResetOrientation`, `_lmConnResetLink`,
  `_lmConnResetServer`, the one socket binding `_lmConnAdopt` / `_lmConnBind` and post-connect step
  `_lmConnAfterSocket` (ARCH-A8), `_finishConnect`, `onOpen`), `ws-receive.js` (`onMessage`, `_lmSenpaWorldWalk`), `ws-lifecycle.js`
  (`onError`, `onClose`, connection state `_lmConnTo` / `_lmConnIs`), `ws-replay.js` (the recording slot and
  its live flag: the one hold `lmRecSuspend(why)` / `lmRecResume(hold, why)` that Practice and the replay modes
  use; a resume gives them back only while no new slot was opened meanwhile), `ws-close.js`
  (`closeConnection`, `isSocketOpen`), `ws-actions.js` (`sendBuffer`, `sendMessage`, `sendAction`, the
  split and eject senders), `ws-spawn.js` (`sendNick`), `ws-aim-auth.js` (`sendPosition`, login tokens),
  `ws-codec.js` (`decompressMessage`, client key), `map-event.js` (`handleMapEvent`), `ws-packet-guard.js`
  (`handleMessage`, `_lmBadPacket`).
- `packet-dispatcher.js`: opcode dispatch (`_lmHandlePacket`, `_lmClearOwned`, `_lmParseBr178`, the string
  reader `_lmPacketStr`). `_lmHandlePacket` records the packet, then calls the method of its opcode,
  `_lmOp<N>`, from two frozen tables with disjoint keys, `_lmOpsAgar` (agar.io and the Ogar servers) and
  `_lmOpsPrivate` (private servers and Expanding Land); 54 is read as 53 and any other opcode goes to
  `_lmOpDefault`. Opcode 102 is `_lmOp102` with `_lmOp102Raw`, `_lmOp102Node`, the message type ranges
  `_lmOp102Msg1` / `Msg60` / `Msg100` and `_lmOp102GameOver`. Its
  protobuf and sub message handlers are four files loaded just after it (ARCH-A5), each merging its methods
  into `LM` in the original order:
  - `proto-economy.js`: `updateProducts`, `_lmRefreshPurchaseUi` and the economy responses (in-app
    purchase, wallet, offer bundle, gifts, timed events, boosts, quests, rewards, potions, action counters,
    reward links, video ad reward tokens);
  - `proto-account.js`: the protobuf (102) channel `onMobileData` (decode, inflate, `_lmProtoStillCurrent`,
    `_lmAccountResponseContext`), `unpackageMessage` (one switch over the message type that hands each
    message's field to its handler method, `_lmProto*`), `disconnectMessage` and the account responses
    (`_lmProtoLogin` (11), `_lmProtoDisconnect` (20), pong, configuration, settings, stats, friends,
    `_lmProtoLeaguesInfo` (131), leagues pass, party, match history, daily challenges, server events), and the
    one writer of the main connection's ping `_lmMainPingRecord(rtt, at, approx, jitter, samples)` (the agar.io
    pong here, the Sigmally pong in `../protocols/sigmally.js`);
  - `proto-skins.js`: soft purchase (71), skin create (151) and delete (152);
  - `proto-arena.js`: `countPps`, compressed sub messages (`handleSubmessage`), safe area (66), arena
    phase (68) and `_lmProtoGameOver` (62).

  The shop and the profile tab follow these responses through the internal hooks (`window._lmHooks`,
  typed by `LmHookMap` in `developers/types/modules.d.ts`; DEP-D3b), not through calls into the modules:
  `shopSkinsChanged` and `shopDealsChanged` (`_lmRefreshPurchaseUi` and `_lmShopHookLater` of
  `proto-economy.js`, used by `proto-skins.js`; `modules/shop/skin-equip.js` and `shop-deals-grid.js`
  refresh), `profileDataChanged` (`packet-dispatcher.js`: the raw 102 login, 101, 118; `proto-account.js`:
  login 11 when `_lmRefreshIdentityUI` is absent; `modules/profile/profile-sync.js` syncs). The window
  functions (`refreshSkinGrid`, `refreshDealsTab`, `syncProfileTabUI`) stay for the public API.
  The other engine senders do the same (DEP-D3a): `shopAccountChanged` (`agar-config/agar-identity.js`
  `refreshIdentityUI`, which also sends `profileDataChanged`; `agar-actions.js` `_lmFinishSkinUploadUi`;
  `economy-handlers.js` `updateWalletInfo` for coins and DNA; `modules/shop/shop-auth-state.js` runs
  `updateShopLoginState`), `profileDataChanged` after a boost purchase (`agar-actions.js`),
  `equippedSkinChanged` (`account/user-settings.js`, setting 1; `modules/shop/skin-equip.js` runs
  `updateEquippedSkinUI`) and `shopOpen` (`app/app-ui-bindings.js` tab `skins`, `app/app-skin-upload.js`
  tab `upload`; `modules/shop/shop-loader.js` calls `window.SpecialDeals` or `window.BeforeSpecialDeals`,
  and the sender toasts when nothing listens). The purchase guards stay direct calls.
  The four files show nothing themselves (event-driven EV-8, ARCH-A7): a toast is `this._lmUiNotice(kind,
  message[, title, options])` and a DOM event of the page's contract `this._lmUiDocEvent(name, detail)`
  (`proto-economy.js`), the `uiNotice` and `uiDocEvent` hooks; the login 11 announces the agar.io UID as
  `accountChanged`. `../ui/match-results.js` subscribes: `toastr[kind](...)`, `document.dispatchEvent(new
  CustomEvent(name, { detail }))` (noProperResponse, friendListUpdate, leaguesInfoUpdate, leaguesPassUpdate,
  partyMembershipUpdate, userRewardsActivated, lm-potion-reward, lm-potions-updated, battleRoyalePhaseUpdate:
  same names, details and order as before) and the profile tab's `#UserProfileUUID1`. Left in them: the
  ad reward button reset (`proto-economy.js`), the skin uploader fade (`proto-skins.js`) and the Expanding Land
  Game Over panels (`proto-arena.js`). `packet-dispatcher.js` does the same (ARCH-A7a): its toasts (250 admin
  notice, 251 command reply, 128 client outdated, 180 Battle Royale ranks, the Garix captcha) go through
  `this._lmUiNotice`, and the raw 102 login sends the agar.io UID or the Expanding Land fallback UID as
  `accountChanged`. Left in it: two box reads, `#clantag` (once per chat line, opcode 99) and `#server-token`
  (the Expanding Land capability reply).
- `byte-reader.js` (DEP-DECODE): `LmByteReader`, a `Uint8Array` over a packet's bytes with the readers the
  parsers call (`readUInt8`, `readUInt16LE`, `readUInt32LE`, `readInt32LE`, `readDoubleLE`, `writeUInt8`), every
  read through a `DataView` (a `RangeError` past the end); `decompressMessage` returns one and the opcode 16
  updates of `_lmOp16` and spect.js wrap their bytes in one (no copy). It replaced `utils/buffer.js` on
  play.html (the file was retired with the old `LMexpress/LMexpress.html` page on 2026-12-08). Loaded right before native-proto.js.
- `native-proto.js`: the agar.io protobuf message types (`mesega`, the compressed request decoder
  `decodeCompressedMobileData`) taken from the one schema parse of `LMexpress/proto.decoder.js`
  (`window._lmProtoRoot`; its `window.decodeMobileData` is the one envelope decoder), the pending opcode-130
  league requests, `encodeProtoVarint`, the native ping (`ReqPing`, `lmNativePongRtt`) and `LmPbNode`
  (`window._lmPbNode`), the opcode 102 message reader with the strict uint32 varint (`readU32Varint`: at
  most 5 bytes, the 5th at most 15) that the envelope walk of `_lmOp102Raw` shares; loaded with the early
  core scripts, right after `../agar-config/agar-actions.js` and `byte-reader.js`.
- `world-cell-updates.js`: world updates of every protocol family, Rotate Map flip, death detection, `LM.init`.
  Slices in load order (#80 C1): `world-cell-updates.js` (Rotate Map `translateX/Y`, waves),
  `private-world-updates.js` (Garix / Sigmally), `cell-identity-scan.js`, `agar-world-updates.js`
  (`_lmWorldWalk`, `updateCells`), `own-cell-lifecycle.js` (death check), `player-metrics.js` (mass,
  position, cell order, cumulative FFA mass via megaFFAscore), `aim-controller.js` (Scan Trick, line split), `world-init.js` (`setZoom`, `LM.init`).
- `../protocols/world-reader.js`: `lmWalkWorldLayout(view, offset, onRec, lay)`, the binary walk of a world
  update in one `_lmWuLay` layout (bytes only: no connection, world or page state); `_lmWorldWalk` wraps it.
- `../protocols/opcode-readers.js` (ARCH-A13): `lmOpcodeReaders`, the byte readers of the opcodes both
  `_lmHandlePacket` and `Spect.handleMessage` (spect.js) decode: `camera17`, `ownCell32`, `board49`,
  `board53` (53 and a raw 54), `border64`, `ghosts69`, `cipher241`, `clock242`. Bytes only, null (or `cut`)
  for a packet too short; names go to the caller's decoder. What a packet means stays with each caller and
  connection (checks, state, warnings or `_lmDecodeError`). 18, 20 and 85 carry no payload.
- Protocol adapters (#80 A6), loaded right after it: `../protocols/registry.js` (`lmProtocolAdapterFor(conn)`:
  Sigmally, Senpa, Garix by `serverType`, else `agario` with `connectionIntegrity`, `legacy` without; the
  stream step `lmProtocolStreamMessage`: cipher, then `handleMessage`), `agario.js` (`agario`: 254 /
  255 with the keys and the ReqPing timer; `legacy`: protocol 5-10, `customProtol` / `customClient`,
  cellz.io 80; `raga`: Raga.pw's hello, then 254 / 255 with the keys, `../../../protocols/Raga.md`), `garix.js` (opcode 171), `deltio.js` (delt.io: Delta's own protocol, translated to the agar.io packets `handleMessage` reads), `sigmally.js` (hello, opcode map, its parsers), `senpa.js` (its
  reader and opcodes). One stable object per family, `window.lmProtocolAdapters`: `onOpen(conn)` the
  handshake and keepalive (from `LM.onOpen`), `onMessage(conn, message)` one socket message (from
  `LM.onMessage`), `onClose(conn)` stops its keepalives (from `_clearKeepalives`, every family's). They
  keep no state: the connection given holds it. Garix, Sigmally and Senpa open their socket in their
  adapter's `connect(conn, url, seq)` step, which `connect()` calls after its resets; the other families
  in `_finishConnect`. `connect()` touches no page element: the page follows the `connectTarget` hook
  (`../app/app-play-controls.js`: the Private region, the social login and Spectate buttons).
- `world-state.js` (base state, jelly preparation, the viewport test `isInView`), the `Cell` class in files
  loaded in this order (split unchanged out of `cell-model.js`, #80 B2 / A7; tests read them as one text through
  `developers/tests/lib/source-paths.js`): `cell-index.js` (the indexed cell lists `quickSwapDelete`,
  `indexedPush`, `lmIdx*`), `cell-pool.js` (the pellet pools: `lmMainFoodPool`, `lmPelletPut`, `lmPelletTake`), `cell-entity.js` (the
  constructor `ogarbasicassembly`, `reset`, `_lmRenew`), `cell-jelly.js` (jelly physics), `cell-motion.js`
  (`update`, `removeCell`, `moveCell`), `cell-labels.js` (`irenderfromagario`, the nick / mass / chat
  labels), `cell-accessory.js` (the #208 accessory spring tilt) and `cell-model.js` (the cell's Canvas2D drawing, the window aliases of all of them,
  `window.legendmod1`, `window.lmCellIdx`),
  `economy-handlers.js` (wallet `updateWalletInfo`, timed events and free coin
  `updateEvents`, `freeCoinTimeLeft`), `leaderboard.js` (`handleLeaderboard`, leaderboard ghosts and
  predicted ghosts), `world-session.js` (world flush `flushCellsData`, the world reset `_lmWorldReset` it,
  `lmReplayResetWorld`, `onPlay` and `onPlayerDeath` call, `_lmMbStop`, `flushSpecsData`),
  `map-bounds.js` (server and Full Map borders, `setMapOffset`),
  `profiler.js` (`lmCounters`, `lmProtocolAudit`, auto-reconnect helper, the phase times of the world
  frame step), `profiler-net.js` (`clientProfiler.net`, the role timing; loaded right before
  `profiler.js`), `frame-step.js` (`lmWorldFrameStep`: the part of each frame that draws nothing, called once
  a frame by `drawRender.renderFrame` before it draws: cell moves, camera and view box,
  cursor, cell sort, multibox hide step, Dying Light, `compareCells`, the chat phase `lmWorldChatFrame` (the
  bubbles' lookup `lmWorldChatLookup`, their anchors, the voice and typing marks; a failing phase leaves the
  bubbles out of that frame and does not stop it);
  `gameModeChange` is sent by the game mode's writer `lmSetGameMode` in `world-state.js`, not per frame).
- `el-teams.js` (loaded right after `../settings/theme-presets.js`): the Expanding Land Teams state of a
  connection `_lmElTeamsActive`, the label of a nickless guest's chat lines (`_lmElChatSender`,
  `_lmElChatRelabel`), the team chat choice `_lmElTeamChat` and the one Expanding Land client test
  `_isExpandingLandClient`, and the Teams board rows `_lmElTeamsBoard` (the teams biggest first, sent on
  the `elTeamsBoard` hook). No DOM and no application call: `../app/app-hud.js` lists the rows in the
  Leaderboard box and places the team pie (`_lmPieX`).
- Spectators: `../spectator/follow-target.js` (follow target: `targetingLead`, `_lmSpecCellPick`, ...),
  `../spectator/spect-controller.js` (spectator and Full Map mode: `_lmSpecSetMode`, `_lmSpecReconcile`,
  `addSpect`; open to every player).
- Account and economy packets applied to `LM` (same object, merged in this load order right after
  `economy-handlers.js`): `../ui/match-results.js` (Game Over card, `showSessionStats`),
  `../economy/potions.js`, `../economy/boosts.js`, `../economy/quests.js`, `../account/user-settings.js`
  (account settings and skin links), `../account/user-info.js` (profile and stats).
- The agar.io reconnect after a drop: `master.onDisconnect` in `../../master/master-client.js`.

## Responsibilities

- Open, replace and close the one main socket for every server family (agar.io, Expanding Land /
  LegendWorld, delt.io, Raga.pw, Imsolo / Agar2, Garix, Senpa, Sigmally, MultiOgar, private servers).
- Parse each incoming packet once and apply it to `LM` state; send input and login packets.

## Invariants

- Each `connect` bumps `this._connectSeq` and closes the old socket first. Socket callbacks check that
  their socket and `_connectSeq` are still current; stale ones are dropped and counted
  (`lmCounters` `obsoleteSocketCallbacks`).
- One reconnect path per disconnect (`onClose`): `master.onDisconnect` for official agar.io servers,
  the private-server auto reconnect otherwise. Do not restructure `onClose`; observe it.
- Network away and back: a drop or findServer failure while `navigator.onLine` is false is not counted
  toward master's new arena, give-up or findServer limit (one quiet retry per 15 s, `_lmDropTimer`,
  state `reconnect-wait`; the same for a multibox unit or spectator in `Spect#onclose`). The one
  `'online'` listener (`profiler.js`) asks each owner once: `_lmReopenLost` (private server),
  `master._lmNetworkBack` (P1's agar.io arena, only from `reconnect-wait` / `gave-up` after such a
  failure) and `Spect._lmNetworkBack` (units in 1 s, tiles one per `LM_TILE_RENEW_GAP_MS`); an open or
  connecting socket and a source the player closed are untouched. Tests: `reconnect.js` "network",
  `mbswap.js` "NET".
- Every game packet (live and replay) enters `handleMessage`, except Sigmally's and Senpa's, which
  their adapters' `onMessage` (`../protocols/sigmally.js`, `senpa.js`) reads itself. `_lmHandlePacket` records the packets it gets for replays; Sigmally and
  Senpa games are therefore not recorded (`LM_REPLAY_PROTOCOLS` in `../replay/replay-runtime.js` leaves
  them out; `LmUnrecordedServerType` in `developers/types/connection.d.ts`, compared by `typecheck.js`).
  A handler that reads past the end throws a RangeError; `_lmBadPacket` counts it (`invalidPackets`),
  logs it at most once per 5 s and drops the packet. Any other error is rethrown. The Sigmally and Senpa
  parsers of their adapters use the same guard.
- World updates (opcode 16) are all or nothing: `updateCells`, `garixUpdateCells` and
  `_handleSigmallyCellUpdate` first walk the whole packet with `_lmWorldWalk` and the family's layout
  (`_lmWuLay`: `agar`, `legacy` (protocol 6-10), `garix`, `sigmally`); if any section does not fit,
  nothing changes (no eat, record, removal or own death) and the packet is counted once
  (`_lmWuIncomplete`, or `handleMessage`).
  A fault while a whole packet is applied (a callback of a record or removal throws, #119; `updateCells` and
  `_handleSigmallyCellUpdate`, Garix not) leaves it
  uncommitted and still throws, after `_lmWuFault` applied its eats and removals (a delta sends each
  once; a lost one kept the cell for good); Expanding Land also asks for its resync (opcode 206).
  `_lmWorldWalk` is the one walk over that layout (it picks the default layout and calls the reader
  `lmWalkWorldLayout`, `../protocols/world-reader.js`): a new family adds a layout, not a second walker.
  spect.js connections use it too (`Spect.updateCells`): in their server's layout (`Spect._lmWuLayout`,
  the main client's choice with the connection's own integrity) and, where that is another one, in the
  agar.io layout its parser reads; a refused update changes nothing and is counted (`_lmBadWorldUpdate`:
  `_lmBadUpdates`, `invalidPackets`; on the agar.io layout the third in a row renews an in-game spectator's socket,
  and the first renews a passive Full Map tile's (#116: `_lmQuarantineTileDelta` latches its socket in `_lmTQShut`, so
  nothing it still delivers is applied or counted as coverage until its close event flushes it; a fault while a delta
  is applied and an unreadable payload do the same; a playing unit or an in-game spectator keeps its socket and,
  after such a fault, still applies the delta's eats and removals, `_lmWuFaultDrops`, #119; developer diagnostics: `lmFmFaultSnapshot()`).
  Senpa's world update (its adapter's `onMessage`, opcode 20) is all or nothing too, with its own layout (counted
  records with a type byte, not flags): `_lmSenpaWorldWalk(raw, on)` checks the whole packet first and
  then, given `on`, hands each eat, cell, move and removal to the handler, so the check and the parse
  are one walk; a packet that does not fit changes nothing and its RangeError is counted once by
  `_lmBadPacket` (`invalidPackets`).
- Protocol families stay separate: one adapter each (`../protocols/`); they share only code that is the
  same (`lmProtocolStreamMessage`, the world reader). The LegendWorld protocol changes only backward compatibly; relay
  packets of Legend Mod and Delta keep their own formats.
- Cells stay in this connection's raw frame; Rotate Map is a display flip (`translateX/Y`,
  `untranslateX/Y`) on top.

### Mass: what each value means and who keeps it (#253 WE-14)

- A cell's mass is `~~(size * size / 100)` of its server size. `cell-labels.js` `setMass(size)` writes `cell.size`
  and `cell.mass` and owns the mass label cache (`massCanvas`, `massTxt`, `redrawMass`, `_lmMassAt`): the label is
  drawn again only when `massUpdateInterval` allows it. For a virus, `mass` may be the shots left (`virMassType`);
  the raw value stays in `_virusSoundMass` for the virus sounds. HUD helpers (`massFormat` 3, relative mass) only
  change `massTxt`.
- A player's mass is the sum over its own cells of `targetSize²`, divided by 100 (`playerMass`, the size the
  server last sent, not the drawn one); `playerSize` is the sum of the drawn sizes; `playerMinMass` /
  `playerMaxMass` come from the smallest and biggest drawn own cell; `playerScore` is the best `playerMass` of the
  life. P1's are written only by `player-metrics.js` `calculatePlayerMassAndPosition` / `recalculatePlayerMass`
  (once per frame), a Multibox unit's only by `spect/unit-own.js` `calculatePlayerMassAndPosition` (same formulas,
  its own cells). Removed or non-finite own cells are left out of both.
- The thresholds derived from the controlled player's min or max mass (`STE`, `MTE`, `BMTE`, `BSTE`, `TTE`, `PTE`
  and the opponent colour caches) are rebuilt by `recalculatePlayerMass` / `lmApplyMassThresholds` from that mass
  each frame; nothing else writes them. Readers (HUD, team relay, Replay samples, LMEvents `massUpdate`) only read.

## Entry points

- `ws-client.js` and its slices: `connect`, `_finishConnect`, `onOpen` (ws-client.js), `onMessage`,
  `_lmSenpaWorldWalk` (ws-receive.js), `onClose` (ws-lifecycle.js), `closeConnection`, `isSocketOpen`
  (ws-close.js), `sendMessage`, `sendBuffer`, `sendSpectate` (ws-actions.js), `sendNick` (ws-spawn.js),
  `handleMessage`, `_lmBadPacket` (ws-packet-guard.js).
- `../protocols/registry.js`: `lmProtocolAdapterFor(conn)`, `lmProtocolStreamMessage(conn, message)`;
  `window.lmProtocolAdapters.<agario | legacy | raga | garix | sigmally | senpa>`: `onOpen(conn)`,
  `onMessage(conn, message)`, `onClose(conn)`.
- `packet-dispatcher.js`: `_lmHandlePacket(data)`; `proto-account.js`: `onMobileData(msg)`, `unpackageMessage(r)`.
- Connection state (<a id="connection-state"></a>): `LM._lmConnState`, one writer `_lmConnTo(next, why,
  onlyFrom)` with the table `_lmConnTable` (ws-lifecycle.js, the comment above it lists every row). A step
  not in the table is refused (the state stays), counted (`lmCounters` `illegalConnTransitions`) and
  warned once per pair. Escape: `window._lmConnLenient = true` (console or a userscript) counts and
  applies it, as before enforcement. Read it with `_lmConnIs('live')` (handshaking, open, Practice):
  `sendPosition`, onOpen's pending World Spectate and the World Spectate button (app-play-controls.js) use it
  next to `isSocketOpen()` instead of `connectionOpened`; `lmConnState()` is the diagnostics copy.
  `reconnect.js` 4c/4d: every `_lmConnTo` call names a row, every flow walks it with no illegal step.
  Its body is `lmStateTable` (core/boot/lib-guard.js, STATE-2, shared with the multibox units and the
  spectator tiles; `LM._lmConnStep`, made at the first step): a step to the same state needs its row.
- `../protocols/world-reader.js`: `lmWalkWorldLayout(view, offset, onRec, lay)` (layout required).
- `agar-world-updates.js`: `_lmWorldWalk(view, offset, onRec, lay)`, `updateCells`, which applies a walked
  packet in phases (`_lmUpdateCellsRun`): `_lmWuOwnIds` and `_lmWuTeamColours`, the eat records (`_lmWuEats`),
  the cell records (`_lmWuRecords`: each read whole into one reused record object, `_lmWuCur`, then
  `_lmWuRecIdentity`, `_lmWuRecLook`, `_lmWuRecCell`, `_lmWuRecApply`), the remove list (`_lmWuRemovals`),
  then the commit (`_lmLastWorldUpdate`, merge timing, own death check); while a live daily trophy day is
  tracked (#140, `LMexpress/challenges/LIVE.md`), the main connection's update also opens an evidence
  transaction (`window._lmLive.begin`), stages each eat before `_lmWuEat` changes the victim (`eat`) and
  publishes it after the own death check (`commit`) or drops it on a fault (`fault`); only while the
  day requests cell deltas (`deltas()`, read once per loop, #143) each applied record (`rec`) and each
  removal before it is applied (`gone`) are reported too; the 53/54 board reports its own row
  (`board`); `sendAction` emits the `ejectSent` hook for an eject that went out (only while it has a
  listener); one property check each while no day is tracked;
  `private-world-updates.js`: `garixUpdateCells`, `_handleSigmallyCellUpdate`, `_lmWuIncomplete`.
- `world-session.js`: `flushCellsData`, `_lmWorldReset(scope, why)` (scopes `'connection'`,
  `'connection-keep-spect'`, `'replay'`, `'main-only'`: the main connection's world with its socket open,
  for onPlay's spawn gate and onPlayerDeath beside a living unit; `'main-lost'`: the main socket lost or a server
  change with living multibox units, which keep their cells, see the multibox README); `map-bounds.js`: `setMapOffset`; `../spectator/spect-controller.js`:
  `_lmSpecSetMode`, `_lmSpecReconcile`, `addSpect`.
- `leaderboard.js`: `handleLeaderboard`.
- Diagnostics: `window.lmCounters.report()`; `window._lmProtocolAuditEnabled = true`, then
  `lmProtocolAudit.report()` (counts only, no payloads): also `breakdown` (102 type x role x mode: field
  presence, list record shapes) and `research` (opcode-69 last byte, raw-54 header correlations);
  `reset()` starts a new session. Research measures, it does not identify: `ghost69.ownOverlap`
  (`overlapOwn` / `noOverlap` / `notPlaying` / `unknown`) is geometry, a ghost point inside a main
  own cell at its last server position received at most `alignMs` before the ghost list (else, or if
  dated after it, `unknown`),
  so another player's ghost over an own cell counts too; it was `ghost69.owner` (`self` / `other`)
  until 2026-11-30, read by nothing but its test. `ghost69.ranks` transitions compare list slots, not
  the same physical ghost. Not established and not implemented (they need independent evidence):
  the 69 byte against verified viewport visibility, an independently complete piece count, or the
  same physical ghost across sockets; the byte and the rank are never ownership ground truth.
  Leaderboard rows (53/54) carry `wireId` / `hasWireId` beside `id`.
- Role timing (off by default; on with the developer mode or `clientProfiler.net.start()`):
  `clientProfiler.net.report()` (also in `printClientProfile()`): per connection role (main, unit in
  control, unit, spectator, Full Map tile) message and world-update ms with p50/p95/p99/max and the
  gap between updates, and the socket's outgoing backlog at each periodic aim run (`outBuffered`, KiB of
  `bufferedAmount`, its max the high-water mark; `outBufferedOver`, the runs at or over the 16 KiB aim
  backpressure threshold); the controlled player's cursor timer delay, input-to-send and input delay; a
  50 ms event-loop probe; render CPU and frame interval; the one reCAPTCHA v3 widget's checks
  (`captchaWait` request to execute, `captchaFgWait` the controlled player's, `captchaExec`). Synthetic baseline:
  `node developers/bench/netbench.js`.
- GPU scopes (115 P22; off by default, never with the HUD or the developer mode):
  `clientProfiler.gpu.start({ frames: 600, ms: 10000 })`, then `printClientProfile()` or
  `clientProfiler.gpu.report()`: the GPU time of three labelled partial scopes of the PixiJS present
  (`grid` render texture, `ghost` mask, main `stage`) from WebGL2 timer queries
  (`EXT_disjoint_timer_query_webgl2`, mostly desktop Chromium; elsewhere `reason: 'no-extension'`;
  WebGPU and the canvas backend: unavailable, never 0). Partial, not a frame's whole GPU cost, and
  not comparable with the CPU rows (`webglMs` is CPU submit time). The queries are render-pixi-gl.js'
  (`_lmTimerBegin`): a ring of 8 that skips when full, never waits and never causes a renderer
  fallback. A result counts only for the issue it was made for (an id per issue, #225 PROF-04); the
  window and its drain end by elapsed time also without frames (PROF-05); `report().status`:
  `not-started`, `capturing`, `draining`, `unavailable`, `no-samples` or `sealed`. A result first advances
  the time (#229 PROF-A03: a window end or seal whose timer has not run yet, as after a stall or in a
  background tab, or the renderer polling before `issue()`), then checks the slot's age: a result past the
  seal or more than 1 s after its issue is that slot's `timeout`, counted once (a result of a slot already
  dropped counts nothing more), never a sample.
- One capture (#225 section 2), independent of the HUD and the developer mode:
  `clientProfiler.capture.start({ ms: 30000, gpu: false })` (`ms`: optional bound; `gpu`: also a GPU
  capture), `capture.stop()`, `capture.reset()`, `capture.snapshot()`: the versioned report (`schema:
  'lm-profile'`, `version: 1`) with `net` (the role timing report), `gpu`, `legacy` (the HUD rows) and
  `counters` (lmCounters' changes in the capture), its `context` at start and end (build, renderer
  actually used, live / practice / replay, units and tiles, visibility, DPR and size, FPS cap, the
  refresh's source, a few graphics settings; no nick, address, token, room, chat or position) and
  `incomparable` (the keys that changed, and a hidden page, a Replay hold or a focus switch). A stopped
  capture is frozen. The old calls (`net.start / report / stop`, `gpu.*`, `printClientProfile()`) stay.
  #229 PROF-A01/A02: a stopped capture is one report made at its stop (`net`, `gpu`, `resources`, the context,
  the counters, the HUD rows and the freeze summary); every `snapshot()` returns a detached copy, so a later
  `net.start / reset`, GPU capture or resource snapshot never reaches it. Only its own GPU capture's drain (the
  same GPU epoch) may still complete `gpu`; a later `gpu.start()` or `reset()` before the seal leaves the last
  read and adds `gpuSuperseded`. A direct `net.start()` or `net.reset()` while the capture runs supersedes it at
  the next call or watch look: stopped, `net: null`, incomparable `superseded`, the direct capture left
  running. The compared context keys include `visibility` (also a page hidden at the start or the end, with no
  frame to count a break), `refreshHz` and `refreshSource`, and `settings` holds the effective cell physics
  mode (`lmCellPhysicsOf`: classic / jelly / liquid, not the old jelly switch). The watch looks once a second:
  a change and back between two looks is seen only through the existing breaks (visibility, Replay hold, focus).
- Measurement rules of the role timing (#225 PROF-01..12): percentiles are the largest sample of the
  bucket holding the q-th sample (8 buckets per octave, at most 9.05 % above the true value; `units`,
  `histogram`, `invalid` in the report; a sample that is not a finite number >= 0 is invalid, never 0);
  the committed-aim token, `inputToSend` and the Practice input are checked again at the send (age,
  focus, socket, generation, life: `aimDiscardedBy`); `applyToSubmit` only in the accepted world's own
  connection, from the newest of several (`applyCoalesced`, `applyToSubmitInvalidated`); a visible RAF
  gap past the cadence is a stall (`rafStall`, `rafBreaks`), hidden and clock breaks apart, skips by kind
  (`rafLimited`, `rafHeld`) and `rafFailed`; the loop probe leaves hidden ticks out (`loopInterrupted`);
  a stopped capture's duration and uploads are frozen; the developer mode's switch never replaces a
  capture made by hand; the frame step's phases are timed whenever a capture runs; a move LMmobile
  synthesizes is timed from its touch / pen event (`inputSources`). The legacy HUD rows: Render CPU
  Occupancy (frame CPU over its interval, not the CPU load) and per row one window of 120 samples
  with its n. The checks: `node developers/bench/netbench.js --profiler` (seconds).
- Frame stability (#225 3A, `net.report().frames`, so also in `capture.snapshot().net`), from the
  existing measurement points: `rafInterval` and `submitInterval` (`fgRaf`, `fgSubmit`: the visible
  forward intervals of the RAF callbacks and of the submitted or Canvas-shown frames, stalls included;
  a hidden page and a clock going backwards cut them, a Replay hold cuts the submission one),
  `callbackCpu` (`rafCpu`) and `renderCpu` apart, each with n / mean / P50 / P95 / P99 / max. `lows`:
  1 % and 0.1 % low FPS = 1000 / the P99 and P99.9 submission interval, null below 100 and 1000
  intervals (the percentile's bucket rule makes them a lower bound, at most 9.05 % low). `budgets`:
  per refresh class (60 / 120 / 144 / 165 / 240 Hz: 16.67 / 8.33 / 6.94 / 6.06 / 4.17 ms), the FPS cap
  (`fpsCap`) and the configured refresh (`setExpectedRafHz`): the submission intervals past the budget
  + min(1 ms, 15 %) and the callbacks whose CPU exceeded it, each with its denominator. `refresh`: the
  estimate is 1000 / the median steady RAF interval; `onClass` false means between classes (a cap,
  variable refresh or a throttled display); RAF and submission are never the physical presentation.
  `stalls`: foreground RAF intervals over 50 / 100 / 250 / 500 ms, the worst, the eligible foreground
  time (the sum of those intervals; a hidden page is not eligible) and `freezesPerMinute` (intervals
  over 250 ms per minute of it, null under 1 s). `outcomes`: submitted, Canvas, failed, FPS-limit
  skips and Replay holds apart. `exclusive`: per measured callback its exclusive CPU by scope (the net
  tick run inside it, the frame step's phases and `stepOther`, `grid`, `physics`, `cellScene`,
  `ringsHud`, `overlay`, `pixiSubmit`, `renderOther`, `afterFrame`, `callbackOther`: they add up to the
  callback CPU), `unattributedMs` = `renderOther` + `callbackOther` (the profiler's own cost included)
  and `clamped` (a parent shorter than its children). Socket messages, the Full Map tile queue and
  timers run in tasks of their own, never inside a frame callback.
- Freeze recorder (#225 3B; off by default, never with the HUD or the developer mode):
  `clientProfiler.freeze.start({ triggerMs: 250, maxIncidents: 4, preMs: 5000, postMs: 2000 })` (it starts a
  capture by hand when none runs, and stops it again with `freeze.stop()`; a capture stopped under it ends
  it). While on, the role timing's own hooks also fill two fixed rings with numbers only (2048 frame
  callbacks: RAF time, entry, foreground interval, CPU, kind, texture uploads, the exclusive scopes;
  8192 events: socket messages and world applies per role, accepted main worlds, the net tick and the
  tile queue slices in their own tasks, mousemove handlers with their dispatch delay, the send backlog,
  reCAPTCHA executes, visibility changes and long tasks where the browser reports them). A visible RAF
  interval of `triggerMs` or more opens an incident from `preMs` before the stall to `postMs` after it,
  sealed by one one-shot timer (a later stall inside it joins it); `freeze.mark()` opens one by hand
  around the largest interval of the last `preMs`. At most `maxIncidents` are kept (the smallest stall
  gives way: `dropped`). `freeze.report()` (also in `capture.snapshot().freeze`) gives each incident's
  analysis, made on demand, never in a frame: the stall's measured time (the overlapping spans merged,
  an apply inside its message never counted twice; a callback only partly in the stall gives its scopes
  their share), the unattributed rest (the idle wait for the next refresh included), the largest
  observed contributor with its share and `confidence` (high: half the stall or more; low when a ring
  was overwritten before the window's start or the contributor is a frame's unattributed rest), and
  the window's frames, socket messages, accepted-world age, tile queue depth, input delay, send backlog,
  texture uploads, visibility changes, long tasks and the context at the seal (renderer, visibility,
  units, tiles). `freeze.export()` returns the versioned local JSON (`schema: 'lm-freeze'`, times in ms
  from the stall's start); nothing is sent, stored or logged, and no packet body, chat, coordinate,
  nick, address or id is recorded.
- Input responsiveness (#225 3C, `net.report().actions`; no input behaviour changes and no packet is
  added): `window.core.act`, the one way a manual action reaches a player, reports each act by kind
  (`split`, `doubleSplit`, `tripleSplit`, `quadSplit`, `feed`, `botSplit`, `botFeed`): `queued` (the
  send queued it on the socket, `sendMessage` true: not delivered or applied by the server),
  `practice` (applied by a Practice stand-in socket) or refused by reason (`noTarget`, `cancelled`:
  bound to another player, socket, connection, life or focus than now, `socketClosed`, `notAlive`,
  `notReady`: place not verified, `sendRefused`); its input source (the event it ran in: keyboard,
  mouse, touch, pen; the gamepad sample, `Gamepad.timestamp`; `scheduled`: no input event, a macro
  step or a held feed's repeat; `synthetic`; `other`); `inputToEnqueue` per kind (the input event to
  the verified enqueue), `dispatch` (event to act) and `call` (act to enqueued). Split macros
  (`_lmSplitRun`) by kind: completed, cancelled, expired (a split over 150 ms late), refused, threw,
  and `macroStepLate`; the held feed's `release` (its key / button / touch up to the feed stopped,
  also released while another binding holds it or with none running) and `missedRepeats` (feeds a
  stall skipped); a focus switch (`lmSetMbUnit`) to the first queued aim of the new player in control
  (`toFirstAim`; `superseded` by another switch, `expired` with no aim within 1 s); `aim.coalesced`
  (moves folded into an open aim token). Mouse aim keeps its rows (`inputDispatch`,
  `inputToCommittedAim`, `aimDiscardedBy`); the held-back aims are lmCounters' `aimDeferred`.
- Multibox and Full Map scale (#225 3D, `net.report().scale`; no scheduling or handoff changes). `slots`, per
  local slot (`P1` the main connection, `P2`..`P6` the units by their `slotId`): `messages` and `cbMs` (a
  socket message from its receipt to the end of its synchronous handling), the part handled while the slot
  was the player in control (`activeMessages`, `activeCbMs`) and the rest (`inactiveCbMs`), `updates` and
  `applyMs` (P1: the accepted world updates inside a main socket message; a unit: its applied ones),
  received `bytes`, `generations` (connection generations after its first one in the capture), the costs
  per second of capture (null under 1 s), per message and per update, and `worldAge`: its last accepted
  world (P1: an accepted main world; a unit: its applied update) to its periodic aim run, only for a world
  of the generation it has then (none across a reconnect). `units`: now, measured, unit CPU per second and
  per unit. `tick`: the shared net tick's run, entry and `wait` per rank (`main`, `P2`..`P6`, `spect`,
  `tile`): the run's start to that entry's start, the time the earlier entries took. `handoffs`:
  lmCounters' `mbHandoffs`, `mbHandoffGaps` and `mbTransferRefused` in the capture and per minute of it.
  `tileQueue`: the tiles now, the queue's wait / depth / slice rows, overdue, `shed` and `renewals`
  (lmCounters, per minute too), tile CPU per second and per tile, ms per tile update, updates per
  second. `duplicates` (made when the report is made, never in a frame): over `LM.cells` (players,
  viruses, ejected mass; food is reconciled apart and not counted) `sharedIds` (server ids held by 2 or
  more connections: `_lmRawId`, the main connection's `id`) and `copies` (the copies beyond one per such
  id, `ratio` = copies / cells), with `hidden` (the copies the hide step hid as twins this frame) as the
  cross-check for a protocol whose ids are per connection. Counter deltas are frozen at the stop. The
  controlled comparison of 1 to 6 units, alone and with the 15 Full Map tiles: `node developers/bench/mbframe.js --scale`
  (interleaved rounds, median and spread per scene, the hidden copies, cost per connection and per
  added unit).
- Network and transport (#225 3E, `net.report().transport`; no new probe, heartbeat, getStats loop or
  packet). `scopes` per game connection role (`main`, `unitCtl`, `unit`, `spect`, `tile`): messages, bytes
  in and out (the messages `lmSendCipherSequence` queued) and per second, `receiptInterval` (browser
  callback arrival, not server send time) and `acceptedInterval` (main: accepted world updates; the others:
  applied ones), `backpressure` (the send backlog's peak KiB at the periodic aim runs, the runs at or over
  16 KiB and `episodes`: the first such run to the first one under it, about 40 ms resolution; local
  congestion, not TCP loss), and on main `rtt`: `verified` round trips of the native ping / pong whose pong
  names its ping (an `approximate` pong without an id is counted, not timed) and their `variation` (the
  change from the one before). `relay`: per relay socket of the wrapper (`delta`: Delta's primary relay,
  `agile`: the Agile relay) its messages, bytes in, receipt interval, closes, `recovery` (a close to the
  next open) and whether it is down; Agile's `rtt` from its existing 246 / 247 keepalive (every 25 s, the
  pong's id matched); the bytes the application handed to the relay; the wrapper's state flags only.
  `voice`: one anonymous aggregate of the Voice peers from voice-room.js' existing speaking poll (its one
  getStats pass per peer): inbound audio jitter, the selected candidate pair's round trip, the jitter-buffer
  delay per emitted sample, lost and received packets (deltas) and `lossRatio`; no peer id, address, SDP or
  audio; nothing while the poll does not run (the speaking indicator off). `connection`: the main
  connection's lmConnState steps in the capture (`interruptions`: closes by `socket close`; `intentional`:
  disconnects; `recovered` with `recovery`, the close to open again; `gaveUp`; `connectToOpen`) and its
  state now. `milestones`: per connection opened in the capture (the last 8) its first world update, first
  world frame and play allowed in ms after its open, from the page's own user timing marks.
- Rendering resources (#225 3F). GPU scopes: `gpu.report()` says why they are unavailable (`reason`:
  `webgpu` and `canvas`, whose PixiJS paths have no safe timestamp query; `no-extension` without
  EXT_disjoint_timer_query_webgl2), never 0, with the skip / disjoint / loss / stale / timeout counters
  as before; no synchronous wait or readback. Draw calls, instances, uploads and visible cells per frame
  stay with the bench (bench-client.js counts, bench-scene.js `instrumentGL` / its WebGPU twin); a live
  page has no per-frame draw counter. `clientProfiler.resources`: `snapshot(label)` by hand (no timer,
  listener or per-frame work; at most 32 records, the oldest dropped and counted) records the main
  connection's lists, `window.spects` by kind with their open sockets and send backlog, the Full Map tile
  queue (`Spect._lmTQ`), `_lmPixiTexMemEstimate` (an RGBA8 estimate, not GPU memory), the text, mass,
  picture and skin caches' sizes, the PixiJS stage's nodes and shown nodes (a walk bounded to 20000),
  lmCounters' texture uploads and `performance.memory` where Chromium has it (else null); `compare()`
  judges each key: `stable` (within its slack: 8 for counts, 256 KiB for bytes), `potentialLeak` (the
  lowest value of each third of the records rises by more than half the slack each time), otherwise
  `boundedRetention`, `cumulative` for totals that only grow (`cumulative.*`: texture uploads, tile messages
  ever queued), `insufficient` below 3 values; the heap (before any collection) is judged, never listed as a leak. Take them at comparable points of join / play /
  leave cycles; a hint where to look, not a proof. Counts and bytes only; the comparison goes into
  `capture.snapshot().resources` and `printReport()` once a snapshot was taken. #229 PROF-A05: `snapshot()`
  and `list()` return detached copies (a caller's change never reaches the history or `compare()`);
  `tileQ.peakBytes` is a high-water mark (`highWater`, never a leak); a lost renderer or no stage gives
  `pixi.*` null (unknown), never 0; a walk cut at 20000 nodes in any record makes `pixi.nodes` / `pixi.shown`
  `incomplete` (lower bounds, never a leak). Labels are the caller's text (32 characters, kept in the
  comparison and the export): use plain local names such as `join1`, never a nick or a server.
- Stopped captures and ownership (#225 review PROF-R13..R16). A stopped capture's `scale` and `transport`
  are made once at the stop and stay (`endpoint: 'stop'`: the unit and tile counts, the duplicate estimate,
  the relay and connection state and the timing marks up to the stop); idle (`endpoint: 'none'`) shows no
  live state. Per unit and per tile costs divide by the exposure (`exposureS`: unit and tile seconds present,
  sampled by the 50 ms loop probe), not by the count at the end; each slot lists its last 4 connection
  generations (`byGeneration`); the duplicate estimate is `eligible` only with 2 or more connections on
  agar.io's shared ids (else the hide step's count is the estimate). A stop of no running capture changes
  nothing (a stopped manual capture keeps its report and ownership). The freeze recorder stops only the
  capture it started (any other start takes it over). `maxIncidents` applies at the recorder's start (the
  smallest stalls give way, counted in `dropped`); incidents stay across runs, each with its `run`, until
  `freeze.reset()`. A new or closing connection starts a new round-trip baseline. The capture wrapper
  checks its context once a second (a change and back is incomparable), freezes the HUD rows' windows and
  the freeze summary at its stop, ends with a direct `net.stop()`, restarts its GPU capture on a reset and
  stops it when the next capture has no GPU. Voice deltas start again on a new capture or counters that went
  back (a replaced stream).
- Developer HUD rows and export (#225 3G). The existing developer HUD (`client-profiler-hud`, its Themes >
  HUD colours) adds six rows from the role timing, read by its existing 4 Hz update through `net.hud()` (no
  report built): FPS (the foreground submission intervals' mean), their P99, the main connection's verified
  round trip (p50), input to send (p50), foreground stalls over 100 ms per minute and the accepted-world age
  (p95) of the slot in control; `-` until a sample (never 0). The detailed report stays `printReport()` /
  `capture.snapshot()`. `capture.export()`, only when called (nothing sent or stored): `{ schema:
  'lm-profile-export', version: 1, report }`, the snapshot through a bounded copy (depth 10, 256 entries per
  array or object with the rest counted in `_cut`, strings of 200 characters; keys that may name a person or a
  place such as nick, url, ws, server, address, token, room, chat, skin, peer, sdp, candidate dropped; a
  string holding a URL, an address or an @ replaced), at most 512 KiB (the histogram tables go first). The
  bench side (comparable runs, interleaved A/B with median and spread, NOT RUN) is `bench-client.js --ab`
  ([developers/bench/README.md](../../../../developers/bench/README.md)).

## Verification

`node developers/tests/<name>.js`: `malformed.js`, `reconnect.js`, `fblogin.js`, `chatunnamed.js`
(`node developers/tools/verify.js world` runs them).
