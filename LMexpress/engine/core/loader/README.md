# Feature loading

How scripts after the `play.html` tags are loaded: the shared loader `window._lmLoader`, its ordered
module lists and the lazy features. Overview and load order: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `feature-loaders.js`: the `L.load` feature path and the list of features started at boot; also the
  Expanding Land link rewriter.
- The `lm-loader bootstrap` block (`window._lmLoader`: `self`, `script`, `add`) is copied identically
  into every public loader that can run first: `LMexpress/LMexpress.js`, `LMexpress/LMexpress.sniff*.js`,
  `LMexpress/legend.sniff2.js`, `LMexpress/lm_extended_ui.js`, `LMexpress/engine/ogario.v4.js` and this file.
  The first one to run installs it, the others use it.

## Responsibilities

- `L.add(base, list, ver)`: ordered scripts (`async = false`) for a loader's module list
  (`LMexpress.js` queues `LMexpress/modules/`; `lm_extended_ui.js`, the sniff loaders likewise).
- `L.load(id, url)`: one optional feature script. The same id while it loads or after it loaded returns
  the same promise (counted as `duplicateLoadRequests`); a failed one loads again; `L.isLoaded(id)`,
  `L.retry(id)`.
- Lazy features load on first use through a queueing stub: `window.lmReplayStudio(action, arg)` loads
  `modules/replaystudio.js`, `window.lmPractice(action, arg)` loads `modules/practice-sim.js` then
  `modules/practice.js`; calls made while loading run afterwards in order.
- Features started at boot: extended UI, HUD helpers, gamepad, notifications, director, AgarTool,
  death recap, analytics, HUD editor, small tools, accessibility, plugins, lab, discovery,
  theme workshop, window stacking.

## Invariants

- One load path: a feature script is loaded with `L.load`, never with its own `<script>` injector.
- Every URL gets `?v=` + `window.OgVer`, so an update never runs a stale cached copy.
- A feature started at boot stays idle while its option is off or its window closed (the comment at
  each `L.load` says what runs; analytics records every game, the gamepad reads only connected pads).
- The bootstrap copies stay identical (`loader-contract.js`); change all of them in one commit.
- Public loader URLs never move (`developers/audit/public-urls.json`). The userscript and extension share
  `developers/loader/shared.js` (generated into them by `node developers/loader-build.js`).
- `feature-loaders.js` sets `window._lmEngineBootReady` and starts `thelegendmodproject()` when
  `engine/ogario.v4.static.js` ran first.

## Entry points

`window._lmLoader.load(id, url)`, `isLoaded(id)`, `retry(id)`, `add(base, list, ver)`, `self(re, dflt)`;
`window.lmReplayStudio`, `window.lmPractice`, `window._lmAnalyticsLoad`.

## Verification

`node developers/tests/<name>.js`: `loader-contract.js`, `loadorder.js`, `public-url-contract.js`,
`loadernotice.js`, `extension.js`, `helperowners.js`; `node developers/loader-build.js --check`.
The feature modules have their own tests ([developers/tests/README.md](../../../../developers/tests/README.md)).
