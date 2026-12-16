# Application and skins

The `window.application` object: menus, settings UI, profiles, minimap, stats overlays, chat upload and
the skin pipeline. Each file adds its methods with `window._lmMergeDescriptors(application, {...})`.
Overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `app-core.js`: the one base state of the application and the targeting getters (`name` ..
  `getghostY`, `lastMessageSentTime` still set from the clock at load). The rest of the old app-core.js,
  loaded right after it in this order (#80 E2, moved unchanged): `app-input-actions.js` (feed, macro,
  split and eject: `feed` .. `split16`), `app-visibility.js` (display toggles and setters, zoom:
  `toggleSkins` .. `toggleDeath`), `app-respawn.js` (the menu Play trigger, quick and auto respawn:
  `_lmPlayButton` .. `toggleAutoResp`), `app-spectator-controls.js` (`boardText`, `copyLb`,
  `changeSpectatorMode`, `setPause`), `app-multibox.js` (player actions and focus on `lmMbPlayers`:
  `multiboxswap` .. `multiboxback`, `_lmMbFocus`), `app-multibox-roster.js` (`_lmMbRosterHtml` ..
  `_lmMbRosterFree`), `app-visual-controls.js` (`multiboxFollowMouse` .. `tempUnblockPopups`, and the 3D HUD tilt with the Web Animations API),
  `app-hud.js` (leaderboard, stats, clock, parties, top 5: `displayLeaderboard` .. `_lmTop5Write`; the
  Expanding Land Teams board from the `elTeamsBoard` hook and the team pie position `_lmPieX`),
  `app-chat-state.js` (`displayChatHistory` .. `enterChatMessage`), `app-menu-visibility.js` (`showMenu`,
  `hideMenu`, `escapeHTML`, `checkSkinURL`) and `app-settings-storage.js` (`loadSettings`, `saveSettings`,
  `exportSettings`).
- `app-menu.js`: the menu's settings: import, restore and live application (`importSettings`,
  `setSettings`), the skin preview. The rest of the menu, loaded right after it in this order (#80 E2,
  moved unchanged): `app-menu-controls.js` (the setting controls: `addOption` .. `setLang`),
  `app-menu-build.js` (`setMenu`, the starter setups `lmPresets`; the Settings tab's six categories, #226: one
  `#og-options`, each section in one category by its class in `CATS`, a section no category names in General,
  shown by one class on `#og-options` and its stylesheet rule; the search looks in every category;
  `_lmSettingsCategory`, `_lmSettingsReveal` for jumps), `app-ui-bindings.js` (`setUI`),
  `app-menu-panels.js` (tabs, default settings, quality, canvas scale, stream mode, quick panels:
  `switchMenuTabs` .. `_lmQuickSwitchBR`) and `app-play-controls.js` (`setShowSkinsPanel`,
  `unlockButtons`, `setMainButtons`).
- The menu's user actions, loaded right after `app-play-controls.js` (#80 A9, moved unchanged): `app-play-entry.js`
  (Play, Spectate, Join, Create: `play`, `onPlay`, `onSpectate`, `join`, `onJoin`, `create`, `onCreate`),
  `app-life-events.js` (the main player's spawn and death: `onPlayerSpawn`, `onPlayerDeath`, the input a
  life ends: `_lmLifeInputEnd`, `_lmFocusInputEnd`) and `app-profile-identity.js` (the identity sent from
  the selected profile: `findOwnedVanillaSkin`, `saveProfileFields`, `sendElClanTag`, `setPlayerSettings`).
- `app-profiles.js`: player profiles: the list (`loadProfiles`, `setProfileCount`, hidden profiles and
  their storage), switching, glow and badges, the multibox slot profile allocator `ensureMbSlots`.
- `app-skins.js`: skin loading (`loadSkin`). The rest of the old app-skins.js, loaded right after it in this
  order (#80 E2, moved unchanged): `app-skin-jobs.js` (skin jobs, decode scheduling, CPU skin canvases and
  cache, active keys: `checkgraphics` .. `_lmActiveSkinKeys`), `app-skin-lookup.js` (skin identity,
  cache trimming, custom skin cache and map, `customSkinKey`: `_lmSkinKeys` .. `_lmSkinCacheKey`),
  `app-minimap.js` (`calculateMapSector` .. `dTok`, `drawMiniMap`), `app-cell-style.js` (virus colours,
  `setAutoHideCellInfo`), `app-party-state.js` (party, data flush and resync: `setParty` ..
  `flushChatData`) and `app-server-session.js` (server tokens, replay joins and the game server connection:
  `getWS` .. `gameServerJoin`; the replay state `replayJoinSeq` / `_lmPendingReplay` is private to its one
  closure, shared by `getWS` and `recreateWS`).
- `app-helpers.js`: skin layer table (`lmSkinLayersNew`), text atlas, jelly index and mass label budgets.
- `xp-panel.js` (official and Legend XP state, the `#exp-bar` progress bars) and `video-skins.js`
  (`lmVideoSkinRegistry`, video skin ownership, `checkVideos*` / `pauseVideos`, the volume helpers
  `_lmVol01` / `lmSoundVolume`): early core scripts, loaded right after `../agar-config/agar-actions.js`.
- `app-ppv7.js` (team relay `/ws` + Agile reader: what its records mean, its bytes are `../protocols/ppv7.js`; waves, shop special effects, Rotate Map), `app-chat-upload.js` (Delta and
  Legend chat: protocols, users, muting, display). The rest of the old app-chat-upload.js, loaded right
  after it in this order (#80 E2, moved unchanged): `app-audio.js` (`preloadChatSounds` ..
  `_lmSoundChannel`), `app-targeting.js` (`setFBIDs` .. `updateTarget`) and `app-skin-upload.js` (skin
  metadata and custom skin upload: `generateStrictFooter`, `parseSkinMeta`, `uploadCustomSkin`,
  `setupSkinUploadInterface` with the one XML escaper of their closure `_lmEscapeSkinXml`; the account
  request APIs, `sendProto`, `application.init` and, installed once after its merge, the
  `application.user` accessor).
- Skin URLs and identities: `LMexpress/engine/skinresolver.js` (`window.LMSkinResolver`) with the
  generated registry `LMexpress/engine/skinregistry.js`.

## Skins pipeline

1. Which skin: `customSkinKey(nick, color, skinKey, nameOnly, own)` gives the `customSkinsCache` key and
   starts the download when needed; Canvas2D (`getCustomSkin`) and the WebGL batch share it. A player's
   profile skin comes from `lmMbProfileIdx` ([multibox README](../multibox/README.md)).
2. Where from: `LMSkinResolver.resolve` / `key` / `next` (the URL to load, the identity it is cached
   under, real fallbacks). Identical files under several names are one resource.
3. Load and decode: `loadSkin(img, url, animated, isPriority)` queues one job per URL
   (`_lmSkinJobAdd`, `_lmSkinJobsSchedule`, `_lmSkinDecodeNext`: a frame budget, at most
   `_lmSkinDecodeMax` decodes at once, on-screen skins first). A `decode()` not settled after
   `_lmSkinDecodeMs` (8 s) frees its slot and its job goes to the canvases; after the first one no
   `decode()` starts again in the session. A `_skinMemoryCache` hit passes the same picture test as a
   download (an unfinished entry is forgotten and the URL loads as usual) and becomes the most recent.
4. CPU cache: `cacheSkin` draws the canvases into `customSkinsCache` (`_lmBuildSkinRaster`: published
   only when drawn). Every canvas carries its variant (`_lmVariant`, #74 PX-SKIN-VARIANT-DEMAND: purpose
   `cell-first` / `cell-second` / `thumbnail` / `badge` / `legacy-whole`, the picture, the part of it,
   the size and the quality revision, `_lmSkinVariantOf`); one of another graphics size is made again
   through the job queue when it is looked up (`_lmSkinRedepth`; on the GPU the new canvas takes its
   key's layer once it is uploaded, the old layer drawn until then: `drawRender._lmSkinLayerOf`). Which
   frame a cell draws: `drawRender._lmSkinFrame`, the two frames of a 2-frame sheet (a picture at least 1.5 x as
   wide as high) 60 s each with a 400 ms fade at each switch (`_lmSkinSheetClock`; the whole picture of a
   sheet is never drawn: its cell canvas is asked for instead),
   the one lookup of Canvas2D (`getCachedSkin`) and both PixiJS packers. A canvas missing while its
   picture is loaded (the Facebook badge `_cached4`) is made from it, no download (`_lmSkinVariantAsk`;
   a job of the URL that waits takes the ask: one job per URL, its demand merged). A download makes only
   what its kind draws: the 64 px thumbnail (`_cached2`) is made when asked for (`_lmSkinThumb`); the
   teamboard and the target panel show the URL and test readiness with `_lmSkinShown`, which makes nothing;
   the second frame of a 2-frame sheet (`_cached3`) is made only when a cell draws it, or 2 s before its switch
   (`_lmSkinFrameNeed`, asked by `_lmSkinFrame`): a skin that is not a sheet never makes one.
   `_lmTrimSkinCache` bounds it after a job's canvases exist, counting every picture once by object
   (published skins, job pictures, memory-cache pictures nothing else holds, which go first); a pass
   left over a limit by skins drawn in the last second runs once more when that second is over.
5. GPU: `drawRender._lmScheduleSkinUploads` and `_lmSkinGpuPut` put them into the skin texture array
   layers (`../render/render-pixi-skin-gpu.js`, [render README](../render/README.md)). A cell frame's
   upload is built from its variant (`_lmQueueSkinUpload`: its picture, crop and size, cut to its
   circle), one decode per variant; any other canvas is uploaded itself.
   Video skins: `lmVideoSkinRegistry` (`video-skins.js`): an element is registered only once made (a failed
   creation backs off 250 ms to 8 s, at most 200 URLs remembered), a play() not settled in 8 s is given up
   and its late settlement ignored, a media error (`element.error`) waits for a reload instead of play(),
   and a nick not drawing a URL for 3 s only lets its sound fade out. A decided volume is reached over a
   300 ms ramp on animation frames (set at once in a hidden tab), so a Multibox switch cross-fades the two
   videos; a closed unit's video fades out, then is paused and freed once its cells are no longer drawn,
   unless another of our players or another player still shows it (`mbswap.js` checks both).
   Live camera skins (#245, `modules/voice/camera-skins.js`, always shown while Video skins are on and No skins
   is off, owner 2026-12-16): `lmWorldSkinKey` asks `LmCameraSkins.keyFor(cell)` first; its key
   (`lmcam:<n>.webm`, never sent or stored) names a muted stream `<video>` the registry draws like any
   video skin (`createVideo` takes the element, it never loads the key as an address). Media and
   signalling are the Legend Voice core (`voice-core.js`) on a connection and room scope of their own:
   the clan tag room, or without a tag the server's untagged room (always relay-only through TURN);
   started only by the camera button of the minimap toolbar (`#shortcuts-hud`, after the microphone) after a confirmation, video
   only, at most 6 cameras, 250 kbit/s and 15 fps; P1's cells show the own camera, Multibox units,
   Practice and Replay keep the ordinary skin (`reconnect.js` checks it).

## Invariants

- One lookup (`customSkinKey`) for every renderer; no renderer keeps its own copy.
- One resolver (`LMSkinResolver`) for skin URLs; never edit `skinregistry.js` by hand
  (`node developers/skins/build-registry.js`, `--check` to verify).
- A player without a name shows no skin.
- A job dropped from the queue keeps its image in memory: asking again needs no download.
- One download request per URL (`app._lmSkinRequests`, #74 PX-SKIN-REQUEST-OWNERSHIP): only the
  URL's open request may publish, write the negative cache (once, after every place and a bounded
  IndexedDB copy failed) or release the pending flag; after its picture is handed to the CPU queue the
  pending flag belongs to that job. Each place runs as one attempt in one download slot with its own
  8 s deadlines (fetch and body, Blob image, direct Image, IndexedDB read and decode); a late or
  repeated callback of an ended attempt or request only frees its own resources.
- In-memory skin state lives for the page (#91): `customSkinsCache` with the derived `_cached` /
  `_cached2` / `_cached3` / `_cached4` canvases and a `glSkinMap` `-1` marker left by a tainted upload are not replaced inside a
  running page (only a canvas of another graphics size is made again, from the same picture). An official custom skin tainted by an older no-CORS load becomes clean on the next page
  load: the CORS fetch of `isOfficialCustomUrl` recovers a warm no-CORS HTTP cache entry with one
  `cache: 'no-store'` retry in the same queue slot (`loadSkin`).

## Entry points

`application.init()`, `loadSkin`, `customSkinKey`, `getCustomSkin`, `cacheCustomSkin`, `teamSkinUrl`,
`saveSettings`, `ensureMbSlots`, `_lmMbFocus`, `drawMiniMap`.

## Verification

`node developers/skins/build-registry.js --check`; the menu files (`app-menu*.js`) belong to the
`settings` feature (`node developers/tools/verify.js settings`). The files `reconnect.js` and `mbswap.js`
run (team relay, party, targeting, life events, input actions, respawn, spectator controls, multibox,
HUD, video skins, match results, server browser, team panels, captcha) are the `app` feature
(`node developers/tools/verify.js app`); the skin files `shopentry.js` runs are the `skins` feature and
the chat files `chatunnamed.js` runs the `chat` feature.
