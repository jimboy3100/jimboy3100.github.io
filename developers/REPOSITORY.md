# Repository structure and deletion rules

This repository is the Legend Mod website and game, served as it is by GitHub Pages at
https://www.legendmod.ml (also jimboy3100.github.io). There is no build step on the site: every tracked
file is a public URL, and players, userscripts, the extension, the mobile app, Expanding Land, its help
site and Delta may load any of them by that URL.

## What lives where

See [LIFECYCLE.md](LIFECYCLE.md) for the current folder map, maintenance responsibilities and
retirement candidates. See [tools/README.md](tools/README.md) for canonical build locations.

| Path | What it is |
| --- | --- |
| `play.html`, `index.html` and the other root pages | The game page, the home page and the site pages in `sitemap.xml`. Root files such as `CNAME`, `.nojekyll`, `google*.html`, `7e0ef7e8...txt` and `a1b2c3...indexnow.txt` (site verification and IndexNow keys), `robots.txt`, `opensearch.xml`, `rss.xml`, `manifest.json`, `llms.txt`, `llms-full.txt`, `LICENSE`, `MITlicence.txt` and `VERSION.txt` (asked for by old installed userscripts) stay. |
| `LMexpress/` | The core mod directory: userscript (`LMexpress.user.js`, a starter that runs the hosted loader `userscript-loader.js`), browser extension (`extension/`), mobile app installers and binaries (`mobileApp/`), modular engine (`engine/core/` loaded in strict order via `play.html` and compatibility bootloader `engine/ogario.v4.js`; master/OAuth split under `engine/master/` with compatibility bootloader `engine/ogario.v4.master.js`; small compatibility shims like `engine/ogario.v4.static.js`; `engine/spect.js`, `engine/hotkeysCommand.js`, `engine/skinresolver.js`, `engine/skinregistry.js`), domain modules (`modules/` with bootloaders `LMexpress.js`, `lm_extended_ui.js`, `skinsAndDeals.js`, `LMexpress.sniff*.js`, `legend.sniff2.js`), standalone utils (`utils/`), assets/skins/css (`assets/`, `skins/`, `css/`, `themes/`), and bots (`bots/`). |
| `apps/` | Native mobile WebView wrapper sources for Android (`apps/android/`, `ml.legendmod.android`) and iOS (`apps/ios/`, `ml.legendmod.ios`). |
| `LMmobile/` | Mobile controls and layout. |
| `lib/` | One shared copy of each library (see `lib/README.md`); `lib/lm-i18n.js` and `lib/lm-theme-bridge.js` are shared with the other sites. |
| `languages/` | Language packs. `lm-*.js` are generated from `developers/i18n/src/*.json` by `node developers/i18n/build.js` and `node developers/i18n/extension.js` (committed on purpose, never edit them by hand); `LanguagePack*.js` are kept for old URLs. |
| `LMexpress/skins/` (`vanilla/`, `lowres/`), `LMexpress/assets/` (`icons/`, `cursors/`, `sounds/`, `img/`, `fonts/`, `dyinglight/`), `skins/`, `css/`, `themes/` | Skins, pictures, sounds, fonts, styles and the themes page (moved under `LMexpress/` on 2026-11-29). Saved settings, profiles, cloud configs and replays hold many of these addresses; `lmThemeValue` maps the old `cursors/` and `banners/` ones. `banners/` and `cursors/` keep only kept copies (below). |
| `agario/` | Copies of agar.io's client; `agario/live/` is in use (see `agario/README.md`). |
| `Lc/` | The Legend Clan site: `Lc.html`, `index.html`, rules, members, articles, the Discord sign-in relay (`auth/`). |
| `extras/`, `LMexpress/utils/`, `quarantine/` | `extras/legendffa.html` (help.expanding.land shows it), `extras/nobots.html` (the Save Agar.io fair-play campaign page, #261) and the `extras/website/` forwarders; smaller tools and helpers opened by the game or the site (`LMexpress/utils/dyinglight.js`, `legendhelper.js`, `LanguagePackHandler.js`, `DiscordSIP.user.js`); `quarantine/` holds only the legacy pages that live pages still use (`extras-old/`; they keep their quarantine address as compatibility entries, listed in `quarantine/README.md`), none loaded by the game (the dead content was retired on 2026-12-06, records in `developers/audit/manifest.json`); `repo-integrity.js` does not check references inside `quarantine/` (`developers/audit/exceptions.json`). |
| `ExampleScripts/`, `LMexpress/addons/` | Userscripts. `LMexpress/addons/` holds the current ones: `gamepad.user.js` (the /mobile mode of `LMexpress.user.js`), `LMTiny.user.js` and `BleedingMod.user.js` (home page), `Voicechat.user.js` (since 3.0 only a launcher of the Legend Voice page `voice/`, #246), `legend-voice.user.js` (Legend Voice inside agar.io for players without Legend Mod, #246), `VidMod.user.js`, `expanding-land.user.js`, `LmAddonForDelta.user.js`, `expanding-land-description.html` (in the sitemap), `compatibility/` (`Neoprivate.js`, loaded by the /neo mode; the AgarTool bridge `LMAgartool*.js`, `LMtoAgartool*.js`, `libLM.user.js`, `socket-io.min.js`) and `packet-sniffer/AgarPacketSniffer/`. `ExampleScripts/` keeps only copies at the old addresses for copies people installed by them (compatibility entries in `developers/audit/public-urls.json`, records in `developers/audit/manifest.json`); its scripts are generated mirrors of the `LMexpress/addons/` TypeScript outputs (`COMPATIBILITY_MIRRORS` of `developers/tools/build-typescript.ts`; the AgarPacketSniffer copy keeps the metadata block it served), the two socket.io-client bundles are byte-identical vendor copies that `repo-integrity.js` pins: `LMAgartool.user.js` and `LMAgartool.js`, `LMtoAgartool.user.js` and `LMtoAgartool.js`, `socket-io.min.js`, `libLM.user.js`, `LmAddonForDelta.user.js`, `Neoprivate.js`, `AgarPacketSniffer/` (`AgarPacketSniffer.user.js`, `socket.io_agar.js`) and `agario-bots2/config.json` (the old bytes: installed bot servers fetch it as their update check); no page links them. The bot servers' code `agario-bots2/` is in `LMexpress/bots/`. |
| `server/` | Source of the deployed player relay and monitor backend (`lm-server/`; `server.ts` is the source, `server.js` the generated file the host runs), the older PHP settings store (`lmsettings-master/`) and notes on the private servers (`private-servers/`); the site never loads them, and `robots.txt` keeps the folder out of search. They moved out of `quarantine/` on 2026-12-06; two older variants of the PHP store and a screenshot left there as dead content were deleted the same day (Git history). The archived map server (`socket-master/`), the Legend Clan server and extension (`lc/`) and the settings-store example client were deleted on 2026-12-05 (Git history, records in `developers/audit/manifest.json`). |
| `knowledge/`, `.well-known/` | Facts for search engines and assistants, app links, security contact, certificate validation. |
| `developers/` | The developers page, `i18n/` (language sources, scanner, build), `tests/` (local test suite, see `tests/README.md`), `tools/` (`typecheck.js`, `build-typescript.js`, `verify.js`, etc.), `typescript.sources.json` (manifest of native classic `.ts` modules compiled to sibling `.js`), `types/` (contracts and page globals of the strict checker `tsconfig.check.json`, whose TypeScript version `package.json` pins), `bench/`, `audit/manifest.json`. |
| `releases/`, `news/` | Permanent public pages: one release note per released build (`releases/vNNNN.html`, written with `changelog.html`, `rss.xml` and `sitemap.xml` by `node developers/tools/changelog-releases.js`) and the editorial articles (sources in `developers/news/articles.json`, `developers/tools/site/editorial-news.js`). |
| `ogario/` | Only `ogario/protocols/botsAllowed.txt`, which installed bot installers read (a compatibility entry of `developers/audit/public-urls.json`); the old engine paths under `ogario/` are now in `LMexpress/engine/`. |
| `.github/` | The Tests workflow (`.github/workflows/tests.yml`, started by hand only), the Discord push notification (`discord-notify.yml`), and the iOS IPA build workflow (`build-ios.yml`, triggered on `apps/ios/**`). |
| `tools/` | Standalone tool pages that run only in the browser: `delta-legendmod-converter/index.html`, the Delta and Legend Mod settings converter by New Jack (#242), which converts a pasted or loaded settings export locally and makes no network request. Its two inline scripts are generated regions: edit `converter-core.ts` or `converter-ui.ts` and run `node developers/tools/build-typescript.js --write`. `mystery-skin-maker/index.html`: the Mystery Skin Maker by New Jack (English and French), which builds animated skins (GIF, APNG, PNG, template ZIP) from the player's own images in the browser and makes no network request. Its inline script is the generated region of `skin-maker.ts` (edit it and run `node developers/tools/build-typescript.js --write`); its Spine data is the page's `application/json` block `skin-db`. |
| `voice/` | Legend Voice (#246): `index.html` with its script `lib/lm-voice-page.js`, the standalone voice and camera rooms page for players without Legend Mod. A thin adapter of the shared core `LMexpress/modules/voice/voice-core.js` (the same mesh and opcode 48 signaling as the in-game voice of `voice-room.js`) on its own connection to the Agile relay (`server/lm-team-relay`); `LMexpress/addons/Voicechat.user.js` opens it from agar.io. `LMexpress/addons/legend-voice.user.js` runs the same adapter inside agar.io (its panel has the page's `vp-*` controls; it loads `lib/lm-i18n.js`, `ppv7.js`, `voice-core.js` and `lib/lm-voice-page.js` at the first press). |
| `wasm/`, `monitor/`, `nicks/` | The kept WebAssembly build `quadtree.wasm` (not loaded by the game; `developers/tests/bench-dense.js` reads it; `cell_parser.wasm` was retired on 2026-12-08, and both C sources, `build.sh` and the `engine/wasm_cells.js` glue are in the Git history, records in `developers/audit/manifest.json`), the player monitor pages, nickname tools. |

## Deletion rules

1. Deleting or moving a file is a dependency migration. Fix every consumer in the same change: the game
   (`LMexpress/engine/`), `LMexpress/`, `LMmobile/`, the extension, the userscript, `skins/`, shop and rotator, the
   site pages, `knowledge/`, the language sources and generated packs, the tests and the developer tools
   (`developers/tools/`, `developers/loader/`).
2. Search before deleting: every tracked text file here, also built paths (string concatenation, templates,
   maps, JSON), and the other repositories that load this site by URL (expandingland, legendworld-help,
   LegendWorld, deltav4). Search the git history too: an old installed userscript, extension zip or app may
   still ask for the address, and GitHub Pages cannot redirect a deleted file. "No reference found" alone is
   not enough evidence; say what you searched.
3. Old saved data must keep working: settings, profiles, cloud configs, replays and imported themes hold
   addresses. Resolve old paths where they are used; never rewrite saved data destructively.
4. Every deleted or moved file gets a record in `developers/audit/manifest.json` (`oldPath`,
   `canonicalPath`, `reason`, `internalReferencesMigrated`, `legacyResolverSupported`,
   `externalUrlSupported`, `legacyResolverNeeded`, `externalUrlNeeded`, `verification`,
   `approvedForDeletion`). A file leaves the tree only when its record is approved and nothing still points
   at it (`node developers/tests/repo-integrity.js`). After a bulk deletion, `node developers/audit/deletion-guard.js
   --compact` folds the records that differ only in their path into one `groups` entry (`prefix`, the exact
   sorted `names`, their `count` and `sha256`, one `record` whose `{path}`, `{name}` and `{dir}` stand for each
   file); every reader expands a group into the same per-file records, so a file missing from `names` has no
   record and its deletion fails. Archived and deleted pages are also listed in
   `developers/i18n/scan-config.json`. A file added, moved or deleted under the scope of
   `developers/audit/ownership.json` also needs its ownership record changed (`node developers/audit/audit.js --ownership`).
5. The git history is the archive for genuinely retired material. Do not add redundant historical
   copies or scratch code. Maintained upstream client references documented in agario/README.md are
   an exception while they support protocol research or existing tests; they are not abandoned files.
6. Never delete: `agario/live/`, the generated language packs and their sources, `languages/LanguagePack*.js`,
   the redirect pages (`skins/skins.html`, `skins/skins3.html`, `skins/skinsworking.html`, `extras/website/index.html`),
   the extension zips, `LMexpress/mobileApp/`, `knowledge/`, `llms*.txt`, `.well-known/`, `CNAME` and the
   verification files.
7. Kept copies at old addresses: when a move breaks an address that something outside this repository
   loads (another site, an installed userscript or bot server, saved data), a copy stays at the old
   address (the new file's content, or the old bytes where old installs need them), while every file
   here uses the new path. Each one is a `compatibility` entry of `developers/audit/public-urls.json`
   (its `why` names who loads it and what it is a copy of) and, for a moved file, a
   `developers/audit/manifest.json` record (`oldPath` the kept address, `canonicalPath` the new one,
   `externalUrlNeeded: true`, `approvedForDeletion: false`);
   `developers/audit/deletion-guard.js` refuses to remove a compatibility path. Restored on 2026-11-30
   after the 2026-11-29 reorganisation: `cursors/cursor_01|02|07.cur` (Delta), `banners/expanding*`
   (expanding.land, help.expanding.land), the `ExampleScripts/` userscripts and
   `ExampleScripts/agario-bots2/config.json`; `extras/legendffa.html` moved back from quarantine to its
   public address.

## Public compatibility manifest

What other code, older installations and external pages rely on. Each row names the one place that records
the contract and what checks it; change the record and the code together. The records are the manifest; this
table is only their index (no second list).

| Contract | What must stay | Recorded in | Checked by |
| --- | --- | --- | --- |
| Public addresses | every entry page, script, asset and download players, wrappers and old installs open: their path, response type and loading (no HTML redirect for a script) | `developers/audit/public-urls.json` (`entryPoints`, `compatibility`, `protectedPaths`, `dataDrivenCollections`, `externalConsumers`, `crossRepos`) | `public-url-contract.js`, `repo-integrity.js`, `deletion-guard.js` (section below) |
| Retired pages | the old address answers with a redirect that keeps the query and hash | the routes of `lib/lm-public-redirects.ts` | `public-url-contract.js` |
| Classic scripts | each registered source is served as one classic script at its sibling `.js` URL (no ES module, no bundler on the site), also an explicit module source ([below](#explicit-module-sources-pilot)) | `developers/typescript.sources.json`, `developers/tests/fixtures/generated.json` | `build-typescript.js --check`, `generated.js` |
| Script order of the pages | `play.html`'s parser-blocking order, the `lm-core-modules` list and its bundle files (each module keeps its own URL and its fallback tag) | `play.html`, `LMexpress/engine/ogario.v4.ts` (`lm-core-modules`), `developers/tools/build-core-bundle.ts` | `loader-contract.js`, `build-core-bundle.js --check` |
| Loaders | the `lm-loader bootstrap` copies, `window.init(modVersion, loaderName)` (synchronous), the userscript and extension bootstrap, the `_lmLoader` ids and the lazy stand-ins | [loader README](../LMexpress/engine/core/loader/README.md) (Entry points), `developers/loader/` | `loader-contract.js`, `node developers/loader/build.js --check` |
| Window facades | `window.core`, `legendmod`, `application`, `drawRender`, `Settings`, `spects`, the `window.LM` namespace and the old global names a module keeps for older scripts | ARCHITECTURE.md (Compatibility layer, State ownership), their declarations on `Window` in `developers/types/*.d.ts` | `typecheck.js`; the area tests |
| Script events | `window.LMEvents` names, payloads and the emit-while-listened rule | [LMEvents.md](LMEvents.md) | the area tests |
| Saved data | every storage key and family, its owner, export and sync policy | `developers/audit/storage.json` | `settings.js` (S10) |
| Release identity | `window.OgVer`, the `?v=` of the pages, content-hash vendor refs, `VERSION.txt`, the extension version | [RELEASE.md](RELEASE.md) | `release-identity.js` |
| Third-party scripts | pinned CDN scripts with `integrity`, the vendored files | `developers/audit/vendor.json`, `lib/README.md` | `thirdparty.js`, `repo-integrity.js` |
| Protocols | the LegendWorld protocol (changed only backward compatibly: Delta and Agar2 use it), the separate Legend Mod and Delta relay formats | `LMexpress/protocols/` | the world and multibox tests |

## Public URL and deletion safety gate

The static host is not the whole system. Keep separate inventories for static host aliases,
external wrappers, external consumers and service origins. Do not treat unknown domains as aliases.
The external consumer inventory in `developers/audit/public-urls.json` includes the observed
www.join.lc iframe target, the unverified join.lc apex, historical legendclan.ml, Expanding Land,
its help site, older installed clients and external plugins. The canonical site is www.legendmod.ml.
The API and game service origins are not static Pages aliases. DNS, TLS, redirects, framing, OAuth
origin configuration and live server routing must be checked independently before changing them.

Run the existing audit and inspect external-coverage.json. A missing checkout, unreadable
checkout or unknown external consumer is incomplete evidence, never a successful deletion review.
External dynamic URL patterns are retained as compatibility dependencies. Before cleanup:
```
node developers/audit/audit.js
node developers/tests/repo-integrity.js --require-cross
node developers/audit/deletion-guard.js BASE HEAD
```
Use the actual base commit in place of BASE. Commit the proposed changes before running the
diff guard. Do not use --no-cross for cleanup approval.

For every new removed or renamed path, update its manifest record with the existing approval
and compatibility flags plus a deletionEvidence object. It requires substantive descriptions
of internal, history, packages, dynamicPaths, savedData, runtime, publicUrl and rollback;
repositories maps each listed crossRepo name to {commit, result} (the inspected full Git SHA
and finding); consumers maps each registered external consumer id to {status: "verified", result}.
Evidence must be truthful, specific to the path, and include commands/results or references.
Unverified consumers block deletion until their dependency on that path is resolved. No
fabricated verification, guessed aliases, or absence-of-reference approval. The guard checks
the evidence fields, not whether an external claim is true; reviewers must inspect the evidence.

Protected paths and registered public entry/compatibility URLs from both sides of the diff
cannot be removed. Preserve the old address, including its response type and loading semantics.
Renaming a file is a deletion of its original URL. Do not use HTML redirects for JavaScript,
images, CSS, fonts, WebAssembly or downloadable binaries. A redirect or compatibility loader
must be tested by its real consumer, preserving query strings, fragments, origin restrictions
and synchronous loading where required. No runtime routing changes, DNS changes, broad origin
allowlists or public path removals should be bundled with an audit-only change.

### Domain topology (owner DNS snapshot, 2026-11-28)

The Legend Mod Pages repository uses the canonical www.legendmod.ml hostname. Its apex has
GitHub Pages A records and an ALIAS; a wildcard CNAME points to jimboy3100.github.io.
The api and ffa subdomains point to the separate server. Do not treat wildcard subdomains
as proven static site aliases or change them in bulk. GitHub recommends avoiding wildcard
Pages DNS because of domain takeover risks; inventory actual hostnames, check ownership
verification, export the DNS zone and test explicit records before a separately authorised migration.

The join.lc DNS zone points its apex to Pages and www to kyriakidisdimitrios.github.io.
The CNAME and index.html files of these four repositories confirm their specific bindings:

| Repository under kyriakidisdimitrios | Custom domain | Confirmed Legend Mod dependency |
| --- | --- | --- |
| joinlc | www.join.lc | Lc/Lc.html iframe |
| expandingland | expanding.land | play.html iframe, shared scripts, assets and auth relay |
| legendmodthemes | themes.expanding.land | themes/index.html iframe |
| legendworld-help | help.expanding.land | extras/legendffa.html iframe, shared scripts and resources |

The second registrar screenshot also shows www/themes/skins/help CNAMEs and a separate shop
server record in a zone whose heading is cropped (likely expanding.land). The skins wrapper
repository and actual shop deployment remain unknown. Keep these consumers unresolved in the
audit until verified. The GitHub Pages DNS target identifies the account's Pages infrastructure,
not the individual project repository. Preserve mail forwarding, SPF and verification records;
never copy opaque verification values into the public audit registry. No DNS changes are part
of repository cleanup. Do not remove any public path based on this topology alone.

### Cleanup order and implementation constraints

Retain the handoffs in `developers/handoffs/` until the work they describe is verified; keep new private
working notes outside the published repository (or in the git-ignored `developers/handoffs/temp/`) unless an
explicit public handoff is requested.
The old Agar.io snapshots may be used for protocol research and fixtures. Keep them pending the
fixture/history review. Do not remove the licence table or example replay: both have live consumers.
The Dying Light videos and large historical clan media have known references. Optimise in place
only after measuring decoded dimensions, animation frames/timing, video compatibility and visual quality.
Identical content at multiple skin names is a compatibility issue, not permission to delete the aliases.

The URL scanner now handles explicit refs/heads branch download URLs (including APK links in
Expanding Land and its help site), rejects unrelated jsDelivr repository prefixes, and retains
external dynamic folder references. The lightweight public-url-contract.js test runs in the Tests
workflow (`.github/workflows/tests.yml`, started by hand only), with loader-contract.js and deletion-guard.js.
The strict cross-repository mode rejects dirty checkouts, and coverage reports show the inspected
commit and working-tree status. A local commit is not proof of current remote deployment.

The old game page `LMexpress/LMexpress.html` is a redirect to play.html since 2026-12-08 (owner
decision): a page of the generated `lm-redirect` region of `lib/lm-public-redirects.ts` (route `game`) that
keeps the address's query and hash, with a `<noscript>` meta refresh and `rel=canonical` to play.html; it is
out of sitemap.xml. Its address stays (old bookmarks and the userscripts of 2020 that opened it);
public-url-contract.js checks the redirect, loader-contract.js the script order of play.html.

### Extracted modules (`LMexpress/modules/`)

The `LMexpress/modules/` directory contains extracted, deduplicated domain modules that power
`LMexpress.js`, `lm_extended_ui.js` and `skinsAndDeals.js`, or that `play.html` loads directly. Each module is a plain IIFE with a
load guard, registers its exports on the shared `window.LM` namespace, and sets backward-compatible
`window` globals. Registered modules in `developers/typescript.sources.json` are authored in classic `.ts` and compiled locally to their sibling `.js` scripts via `node developers/tools/build-typescript.js --write`; there is no on-site build or bundler. On `play.html` (a few early modules,
such as `utils/_namespace.js`, have their own tags) the thin loaders queue their lists in strict order
through `window._lmLoader`: `LMexpress.js` (its tag on the page), `lm_extended_ui.js` (started at boot by
`engine/core/loader/feature-loaders.js`) and `skinsAndDeals.js` (loaded on demand by `shop/shop-loader.js`);
`LMexpress.sniff*.js` and `legend.sniff2.js`, the old loaders that no page of this repository loads, became
comment-only stubs and were then deleted on 2026-12-08 (owner decision): older installations and saved
pages that still ask for them get a 404 (manifest.json records). `skins/skins.js` stays as a comment-only stub
at its address (`developers/audit/public-urls.json`; ARCHITECTURE.md, compatibility layer).

| Subdirectory | Modules | Purpose |
| --- | --- | --- |
| `utils/` | `_namespace.js`, `html-escape.js`, `clipboard.js`, `css-color.js`, `object.js`, `inject.js` | Shared namespace (`window.LM`), string/DOM/color utilities, script injection |
| `auth/` | `auth.js` | Canonical Agar.io account login, UID normalization, Facebook provider, server connection checks |
| `boot/` | `premium.js`, `boot-state.js`, `version.js`, `launch-params.js`, `dom-setup.js`, `event-bindings.js`, `init.js`, `post-boot.js` | Legacy premium & license grants, launch URL/state & param helpers (the read-only launch state `LM.launch`, `launch-params.js`), loader version notices, HUD/Tools/footer DOM builder, event wiring, `init`/`startLM`/`initializeLM` orchestrator, opt-in mobile gamepad & lazy twemoji |
| `chat/` | `chat-media.js`, `chat-panel-toggles.js`, `chat-commands.js`, `chat-emphasis.js`, `chat-embeds.js` | Canonical chat media slots, panel toggles, command dispatcher, Discord webhooks, chat embed shortcodes & observer |
| `skins/` | `skin-utils.js`, `animated-skins.js` | Skin helper functions & animated Imgur frame dictionary (`animatedskins`) |
| `theme/` | `hud-bg.js`, `theme-data.js`, `theme-sync.js`, `ui-kit.js`, `modal-chrome.js` | HUD backgrounds, theme serialization, cross-frame sync, window chrome CSS, shared modal chrome/close routing |
| `i18n/` | `i18n-bridge.js`, `chat-translation.js` | Language system bridge, translation helpers (`_lmxT` / `_lmxE`, also as `_lmUR` / `_lmUE`), selector options, on-device chat translation |
| `dyinglight/` | `dyinglight.js` | Dying Light game mode controller |
| `ui/` | `menu.js`, `panel-toggles.js`, `leaderboard-skins.js`, `button-hover.js`, `promo.js`, `skin-changer.js`, `effects.js`, `copy-tools.js`, `mini-scripts.js`, `hud-logs.js`, `hud-fixes.js`, `popup-queue.js`, `visual-config.js` | Menu visibility, data-driven panel toggles, leaderboard dispatchers, hover effects, promos, Report-as-fake forwarders to the fake detector window, visual easter eggs, rainbow canvas text (the old Copy Names panel is retired), Mini Scripts (Connection Diagnostics, Leaderboard History, Streamer Mode), search log helpers, DOM visibility/alignment fixes, config popup queue, BR visual config |
| `userscripts/` | `userscripts.js` | 5-slot User Scripts manager UI, persistence, and plugin version/permission gate |
| `voice/` | `voice-chat.js` | SpeechRecognition voice-to-chat controls & `#voice-config` UI |
| `settings/` | `settings-io.js`, `settings-ui.js`, `cloud-settings.js` | Data-driven settings export/import, export/import UI & file controls, cloud upload/download |
| `shop/` | `shop-modal-factory.js`, `shop-button-helpers.js`, `shop-deal-card.js`, `shop-loader.js`, `skin-config-resolver.js`, `shop-theme.js`, `shop-i18n.js`, `deal-utils.js`, `shop-image-loader.js`, `skin-ownership.js`, `deal-skin-helpers.js`, `skin-discovery.js`, `shop-balance.js`, `shop-promo.js`, `skin-equip.js`, `shop-config-validation.js`, `shop-payment.js`, `skin-grid-helpers.js`, `shop-buy-skin.js`, `shop-deals-grid.js`, `shop-config-loader.js`, `skin-shop-core.js`, `shop-auth-state.js`, `shop-uploader.js`, `shop-modal.js` | Modal factory, button enable/disable, deal card builder, shop loader, skin config lookup, theme helpers, i18n wrappers, HTML escape/letter count/lib config, lazy image loading, skin ownership checks, deal bundle skin entries/images, new-skin detection & deal-pack lookup, balance display, promo scanning/refresh, equip/unequip/delete lifecycle, IAP config validation, Xsolla payment flow & IAP purchase, skin grid pagination/image loading/language refresh, skin purchase confirmation flow, deals grid builder & refresh, config loading orchestrator, skin shop populateSkins & renderSkinPage, auth/UID/connection state sync, PNG8 Web Worker custom skin uploader, main SpecialDeals modal & CSS chrome |
| `leagues/` | `leagues-core.js`, `leagues-modal.js`, `leagues-views.js` | Weekly leagues tier/identity/prize logic, modal tabs & requests, More Prizes / Last Week / Rules views |
| `social/` | `friends.js` | Official Friends modal (opcode 147) & spectate helper |
| `economy/` | `potions-help.js`, `economy-helpers.js`, `rewards.js`, `economy-panel.js`, `challenges.js` | Potions help, economy timers/wallet helpers, Claim All & reward reveal, live economy panel, challenges modal |
| `store/` | `promo-capture.js`, `daily-deals.js`, `shop-hub.js`, `potions-store.js`, `boost-store.js` | Official promo capture, Daily Deals recovery/opener, Shop Hub & router, Premium Potions & Boost/Rush storefronts |
| `profile/` | `profile-stats.js`, `promo-banner.js`, `boost-dropdown.js`, `profile-sync.js` | Player stats modal, promo reward token banner, `#s-boost` selector, profile tab button injection & auto-sync |
| `server/` | `snez-api.js`, `snez-relay.js`, `server-search.js`, `auto-join.js`, `agar-versions.js` | SNEZ HTTP API, WebSocket player presence & search relay, URL/token/IP/player search, launch auto-joiners, Agar.io version history manager |
| `admin/` | `admin.js`, `ban-system.js` | Admin tools & moderator commands, UID ban CRUD & modal |

The files directly in `LMexpress/modules/` (`replaystudio.js`, `practice.js`, `discovery.js`,
`themeworkshop.js`, `hudeditor.js`, `notifications.js`, ...) are optional features that
`engine/core/loader/feature-loaders.js` loads through `_lmLoader.load`, at boot or on first use
([loader README](../LMexpress/engine/core/loader/README.md)); the window parts `gamepad-ui.js` and
`hudeditor-ui.js` are loaded by `engine/gamepad.js` / `hudeditor.js` through `_lmLoader.load` when their
window first opens, and the Replay Studio's window, `replaystudio/replaystudio-ui.js`, by the feature
loader right after `replaystudio.js` (`replayStudioUI`).

**Module convention:**
```js
(function () {
    'use strict';
    if (window._lmModuleNameLoaded) return;   // load guard
    window._lmModuleNameLoaded = true;
    var LM = window.LM || (window.LM = {});
    LM.sub = LM.sub || {};
    // ... implementation ...
    LM.sub.myFunction = myFunction;           // namespace registration
    if (typeof window.myFunction === 'undefined') {
        window.myFunction = myFunction;       // backward compat only
    }
})();
```

### Explicit module sources (pilot)

The module boundary of #253 workstream G, tried on one leaf first: `LMexpress/modules/utils/css-color.ts`
(pure colour helpers: no socket, world or render). Its source is a TypeScript module; the public URL still
serves the same classic script. The pattern for the next owner that follows it:

```ts
/* the owner's interface: named exports (a function, a small class, a typed factory object) */
export function hexToRgb(hex: number | string): string { ... }
/* an owner with state: export class Owner { private ...; method() { ... } } and one instance for the facade */

/* the classic facade, last: the namespace fields and old global names, as thin wrappers */
if (!window._lmCssColorLoaded) {
    window._lmCssColorLoaded = true;
    var LM: LmModules = window.LM || (window.LM = {});
    LM.utils = LM.utils || {};
    LM.utils.hexToRgb = hexToRgb;
}
```

- **Mark it:** `"module": true` on the source's row in `developers/typescript.sources.json`. `build-typescript.js`
  (`compileExplicitModule`, the existing owner of the classic emit) drops the `export` keywords and the
  `import type` / `export type` lines, compiles the rest as before and wraps it in one strict function, so no
  export becomes a global name: the page sees only what the facade assigns. An unmarked source with
  `import` / `export` is still refused.
- **No runtime import.** A classic script has no loader for it, so `import { x } from` is refused (no second
  loader, no ES modules on the site). A caller takes the code through the facade it already uses
  (`LM.utils.hexToRgb`) and its types from the module: `developers/types/lm-globals.d.ts` declares the
  `LM.utils` colour fields as `LmCssColorModule['hexToRgb']`, the `typeof import(...)` of the source, so the
  implementation's signature is the only declaration. A `.ts` caller that wants a type writes `import type`.
- **Object-oriented owners.** A class or typed factory with private state is exported the same way; the
  window name stays a thin wrapper over its one instance (old scripts and userscripts keep working).
  Composition, not inheritance trees; one owner per behaviour, so a repeated copy elsewhere is replaced by a
  call through the facade.
- **Same contract.** The output keeps its URL, load order, load guard (`_lmCssColorLoaded`), public names and
  behaviour; only its layout changes (the helpers before the facade, inside the wrapper). Proof for each
  converted file: `build-typescript.js --parity <base>` passes printer parity for every other output, and an
  existing test runs the emitted script (`loader-contract.js` `verifyExplicitModulePilot`: only the facade
  globals appear, the same `LM.utils` fields and results, a second load keeps the first one's functions, the
  refusals above).
- **Rollback:** take the commit back (`git revert`), or by hand remove `"module": true` from the row, put the
  body back into the old `(function () { 'use strict'; if (window._lmXxxLoaded) return; ... })();` form
  without `export`, restore the hand-written `LmUtils` field types, then `build-typescript.js --write`: the
  output is again the pre-pilot script (printer parity against the commit before the pilot).
- Not for socket, world or render orchestration yet; convert one small leaf at a time.

**Same-name helpers that are not clones (#80 A9 audit).** These names appear
in several modules; compared by behaviour, they stay separate (merging them would change a contract):

- Practice and Replay Studio `overlayOn` / `overlayClear` / `drawOverlay`: only the canvas setup is shared
  (`LM.ui.ensureOverlayCanvas` / `prepareOverlayCanvas`, `theme/ui-kit.js`). Practice starts its frame loop
  without option gates, retries while the game canvas is missing and clears without removing (`overlayRemove`
  removes); Replay draws only while driving with the cursor or split option on and removes the canvas in
  `overlayClear`. Their canvas ids, loops and drawing stay their own.
- `loadStore` / `saveStore` (Practice, Theme workshop), `cleanEntry` / `cleanStore` (HUD editor, Theme
  workshop, phone control editor) and `cleanLayout` (Theme workshop, phone control editor): each reads its own
  storage key and schema (HUD boxes, theme packages, touch control positions; Practice validates through
  `practice-sim.js`). Storage keys and validation are never merged.
- `snapRect`: the HUD editor snaps to the other boxes, the screen centre and an optional grid in its view
  coordinates; the phone editor snaps to a grid and the screen edges with a margin in viewport pixels.
- `clone`: the HUD editor's window (`hudeditor-ui.js`) takes `LMHudEditor.core.clone`; the Theme workshop's
  keeps `null` / `undefined` as they are (the HUD editor's throws on `undefined`), so it stays separate.
- `isObj` (smalltools, Theme workshop, phone control editor): the test of `LM.utils.isObject`, kept where the
  file can run before or without `utils/object.js`.
- `mmAsType` (phone script): the copy of `LM.utils.asType` (`utils/object.js`), the instanceof-checked form of a
  DOM cast (the node when it is an instance of `window.HTMLInputElement`, `window.Element`, ..., else null), kept
  because `LMmobile.js` runs by itself. A value a script needs set at that point
  is read through its own small `xxNeed(v)` (`rsNeed`, `mmNeed`, `dlNeed`, ...), which throws when it is missing:
  the checked form of a non-null cast; each is one generic function of its own file, with its own name.
- `mainColor` (Director, Discover features, #80 F6): the same saved-theme colour (`menuMainColor`, checked as hex or
  rgb/rgba) behind `var(--lm-mc,...)`. No existing owner has this contract (`theme/modal-chrome.js` reads the
  effective and shop theme without the check; Practice and Replay `accent` differ again), so each feature keeps
  its copy. Text direction: Practice, Replay Studio and the death recap call `LMi18n.dir()` directly
  (`languages/lm-i18n.js` is required before `feature-loaders.js`); the other modules keep their checked calls.
- `el` (phone control editor, `LMmobile/LMmobile-editor.ts`): not replaced by `LM.ui.el` (`theme/ui-kit.js`).
  `LMmobile.js` adds the editor with its own `<script>` tag (`loadEditor`), at start when a saved layout exists,
  and `LMmobile.js` itself comes through `_lmLoader.load('mobile', ...)`: neither is ordered after the module
  list that brings `theme/ui-kit.js`, so `LM.ui` may not exist yet when the editor builds its controls (its
  `toast` checks `LM.ui` at each call and shows nothing without it; `el` cannot). The contracts differ too:
  the editor's second argument is a class name, `LM.ui.el`'s is inline CSS. The local `el` builders of the
  modules that load after `ui-kit.js` are not covered by this exception.

### Splitting a file (recipe)

Moving part of a classic script into a new file is a load-order change on every page that loads it. Move the
code unchanged first, in its own commit, and keep the order in which it runs.

1. **Registration sites** of the new `<dir>/<name>.ts` (`developers/tests/loader-contract.js` reports a missing
   one for every `engine/core` and Spect script of `play.html`; `build-typescript.js` refuses to build while
   the three files of the first item disagree):
   - `developers/typescript.sources.json` (its `source` / `output` row), `developers/tsconfig.check.json`
     (`files`), and the outputs and inputs of the `native-typescript-classic` entry of
     `developers/tests/fixtures/generated.json`;
   - two `text eol=lf` lines (the `.ts` and the `.js`) in `.gitattributes`, and a `<dir>/<name>.js merge=ours` line in its
     generated-outputs block at the end (`generated.js` checks both);
   - its `<script>` tag (with the `?v=` of its neighbours) in `play.html`, right where the moved code ran; for `engine/core`, its `['_lmCore_<flag>', '<dir>/<name>.js']` row
     in the `lm-core-modules` list of `LMexpress/engine/ogario.v4.ts`, in the same order as the page
     (`developers/loader/build.js` refuses another order; `feature-loaders.js` stays last), and the
     `window._lmCore_<flag> = true;` line at the end of the file. `node developers/tools/build-typescript.js
     --write` then regenerates the `lm-required-core` copy of the list in `feature-loaders.js`;
   - the `_lmCore_<flag>` global: a declaration in `developers/types/config.d.ts`;
   - for a `LMexpress/modules/` script instead: its row in the module list of `LMexpress/LMexpress.ts`;
   - the `"strict"` list of `developers/i18n/scan-config.json` when the file it came from is in it.
2. **Merge call in the first 1,000 characters.** An engine core file adds its members inside
   `window._lmMergeDescriptors(<obj>, {` (`<obj>` one of `Settings`, `application`, `LM`, `drawRender`,
   `hotkeysSetup`, `core`), and that call starts within the first 1,000 characters of the file: only the
   header comment, `// @ts-check` and the typed head variables come before it. The call closes with a line
   `    });` and the file ends with its `_lmCore_` flag. `readEngineCore` of `developers/tests/lib/source-paths.js`
   stops with an error naming the file otherwise.
3. **Source-paths rules.** Tests read the engine as the old monolith (`readSource('ogario/ogario.v4.js')`,
   rebuilt from the files in `lm-core-modules` order by joining the merge blocks of each object), so a split
   inside one object needs no test change. Code split out of a family owner that tests slice by text joins
   back through its family list in `developers/tests/lib/source-paths.ts`, in load order: `CELL_FAMILY`
   (`world/cell-model.js`), `MB_FOOD_FAMILY` (`multibox/mb-food-dedup.js`) and `RENDER_2D_FAMILY`
   (`render/render-2d-overlays.js`). Spect helpers in `LMexpress/engine/spect/` whose tags sit next to the
   `spect.js` tag in `play.html` join the Spect unit without a list edit.
4. **Size and documents.** No new file over 1,000 lines and no function over 200 own lines. Name the
   file in the README of its area and, when a State ownership owner moved, in `ARCHITECTURE.md`.
5. **Checks:** `build-typescript.js --write` and `--check`, `node --check` on the new `.js`, `typecheck.js`,
   `generated.js`, `loader-contract.js` and the area tests.

### Development layout

Packaging implementations are now under developers/tools/packaging/, the bootstrap generator
(`build.js`) is beside its shared source in developers/loader/, and local knowledge and manual site tools
are in developers/tools/knowledge/ and developers/tools/site/. Run and import them there (or
through the developers/package.json scripts); the former root adapters of developers/ are retired
(REPO-O14) and only developers/indexnow.py remains as a compatibility entry point.
No runtime or generated download URL has moved. Unpublished handoffs stay local in the git-ignored
developers/handoffs/temp/; explicitly public handoffs belong in developers/handoffs/ by feature (such as
developers/handoffs/expanding-land/). The root temp/ and handoff/ folders were removed on 2026-12-05
(REPO-O1): their stale patches, results and notes are in the Git history with records in
developers/audit/manifest.json, the live server patches moved to developers/handoffs/expanding-land/.

The owner explicitly retired the 118 paths recorded in the manifest on 2026-11-29. Their prior public URLs are discontinued, and external use was not fully verified. This is a single owner-authorised retirement, not a general relaxation of the deletion rules. Historical copies remain in Git.
