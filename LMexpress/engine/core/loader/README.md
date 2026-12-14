# Feature loading

How scripts after the `play.html` tags are loaded: the shared loader `window._lmLoader`, its ordered
module lists and the lazy features. Overview and load order: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `feature-loaders.js`: the `L.load` feature path and the list of features started at boot; also the
  Expanding Land link rewriter.
- The `lm-loader bootstrap` block (`window._lmLoader`: `self`, `script`, `add`) is copied identically
  into every public loader that can run first: `LMexpress/LMexpress.js`, `LMexpress/lm_extended_ui.js`,
  `LMexpress/engine/ogario.v4.js` and this file (the old `LMexpress.sniff*.js` and `legend.sniff2.js`
  were deleted on 2026-12-08).
  The first one to run installs it, the others use it.

## Responsibilities

- `L.add(base, list, ver)`: ordered scripts (`async = false`) for a loader's module list
  (`LMexpress.js` queues `LMexpress/modules/`; `lm_extended_ui.js` likewise).
- `L.load(id, url)`: one optional feature script. The same id while it loads or after it loaded returns
  the same promise (counted as `duplicateLoadRequests`), and a 20 s caller timeout settles awaiting
  callers with `LmFeatureLoadTimeout` (`'timedout'` state) while leaving the pending `<script>` intact
  so late completion still transitions to `'loaded'` for future callers without duplicate execution or
  mirror injection; only a confirmed error (`'failed'`) loads again on `L.load` or `L.retry(id)`.
- Lazy features load on first use through one queueing stub, `lazy(load, ready, run, failKey)` (queue bounded at 128 pending actions):
  `window.lmReplayStudio(action, arg)` loads `modules/replaystudio.js` then its window
  `modules/replaystudio/replaystudio-ui.js` (`replayStudioUI`; a failed window download loads only it
  again), `window.lmPractice(action, arg)`
  loads `modules/practice-sim.js` then `modules/practice.js`; the stand-ins `window.LMDiscovery.open()`
  (`modules/discovery.js`: the Discover features window is removed, #218; the file opens the Mod Info window) and `window.LMThemeWorkshop.open()` / `toggle()` (`modules/themeworkshop.js`;
  its Theme tab button is made by `app-menu-build.js`) and `window.LMObsStats.open()` (`modules/obs-stats.js`,
  the OBS statistics output panel of #124; its one entry is the link at the end of Settings > Stats; its output
  starts only from the panel's Start button) load their file, which then puts its own object in
  their place. Calls made while loading run afterwards in order; a failed download says so and the
  next call loads it again. A call whose download takes longer than 400 ms shows a "Loading..." notice
  (`misc.modInfo.loading`) until the load ends (#233); `prepare()` shows none (its caller has its own state),
  but a call made while a `prepare()` load runs does (one notice per load).
- Scripts a module loads on demand go through `L.load` too, with their own id: `dyingLight`
  (modules/dyinglight), `specialDeals` (skinsAndDeals.js, shop/shop-loader.js), `legendHelper` then
  `legendHelperMirror` (Mod Info, engine/core/ui/team-panels.js), `bleedMod` / `rotatingMod`
  (ui/effects.js), `discordSip` (chat/chat-emphasis.js), `bannedUid` (admin/admin.js), `legacyGamepad`
  (boot/post-boot.js), `liveGame` (the live daily trophies of #140, at the main player's first spawn on an
  Agar.io server; it loads `challengeSdk`, and only for a published day `liveTrophies` and `liveDay:MM-DD/rN`:
  `LMexpress/challenges/LIVE.md`). `BeforeLegendmodShop` adds shop/shop.js again on every click on purpose (it
  builds the shop when it runs).
- Features started at boot: extended UI, HUD helpers, gamepad, notifications, director, AgarTool,
  death recap, analytics, HUD editor (it applies the saved HUD layout at start; its editor window,
  `hudeditor-ui.js`, loads on first open), small tools, accessibility, plugins, lab (`LMLab.register` is
  called by plugins as they start), window stacking.

## Invariants

- One load path: a feature script is loaded with `L.load`, never with its own `<script>` injector
  (the window parts too: `engine/gamepad.js` loads `modules/gamepad-ui.js` as `gamepadUI` and
  `modules/hudeditor.js` loads `modules/hudeditor-ui.js` as `hudEditorUI` with `_lmLoader.load`).
- Every URL gets `?v=` + `window.OgVer`, so an update never runs a stale cached copy.
- A feature started at boot stays idle while its option is off or its window closed (the comment at
  each `L.load` says what runs; analytics records every game, the gamepad reads only connected pads).
- The bootstrap copies stay identical (`loader-contract.js`); change all of them in one commit.
- Public loader URLs never move (`developers/audit/public-urls.json`). The userscript and extension share
  `developers/loader/shared.js` (generated into them by `node developers/loader/build.js`).
- `feature-loaders.js` sets `window._lmEngineBootReady` and starts `thelegendmodproject()` when
  `engine/ogario.v4.static.js` ran first.

## Entry points

`window._lmLoader.load(id, url)`, `isLoaded(id)`, `retry(id)`, `add(base, list, ver)`, `self(re, dflt)`;
`window.lmReplayStudio`, `window.lmPractice`, `window.LMDiscovery`, `window.LMThemeWorkshop` and `window.LMObsStats` (stand-ins until
loaded), `window._lmAnalyticsLoad`.

## Verification

`node developers/tests/<name>.js`: `loader-contract.js`, `public-url-contract.js` (update notice checks
are in `loader-contract.js`); `node developers/loader/build.js --check`.
`node developers/tools/verify.js loaders` runs the feature's set (with `repo-integrity.js` and
`release-identity.js`).
Some feature modules have their own tests ([developers/tests/README.md](../../../../developers/tests/README.md)).
