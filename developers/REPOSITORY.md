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
| `LMexpress/` | The core mod directory: userscript (`LMexpress.user.js`), browser extension (`extension/`), Android app (`mobileApp/`), modular engine (`engine/core/` loaded in strict order via `play.html`, `LMexpress/LMexpress.html`, and compatibility bootloader `engine/ogario.v4.js`; master/OAuth split under `engine/master/` with compatibility bootloader `engine/ogario.v4.master.js`; small compatibility shims like `engine/ogario.v4.static.js`; `engine/spect.js`, `engine/hotkeysCommand.js`, `engine/skinresolver.js`, `engine/skinregistry.js`), domain modules (`modules/` with bootloaders `LMexpress.js`, `lm_extended_ui.js`, `skinsAndDeals.js`, `LMexpress.sniff*.js`, `legend.sniff2.js`), standalone utils (`utils/`), assets/skins/css (`assets/`, `skins/`, `css/`, `themes/`), and bots (`bots/`). |
| `LMmobile/` | Mobile controls and layout. |
| `lib/` | One shared copy of each library (see `lib/README.md`); `lib/lm-i18n.js` and `lib/lm-theme-bridge.js` are shared with the other sites. |
| `languages/` | Language packs. `lm-*.js` are generated from `developers/i18n/src/*.json` by `node developers/i18n/build.js` and `node developers/i18n/extension.js` (committed on purpose, never edit them by hand); `LanguagePack*.js` are kept for old URLs. |
| `vanillaskins/`, `lowresskins/`, `skins/`, `banners/`, `cursors/`, `sounds/`, `img/`, `fonts/`, `css/`, `themes/` | Skins, pictures, sounds, fonts, styles and the themes page. Saved settings, profiles, cloud configs and replays hold many of these addresses. |
| `agario/` | Copies of agar.io's client; `agario/live/` is in use (see `agario/README.md`). |
| `Lc/` | The Legend Clan site: `Lc.html`, `index.html`, rules, members, articles, the Discord sign-in relay (`auth/`). |
| `quarantine/extras-old/`, `LMexpress/utils/` | Smaller tools and helpers opened by the game or the site (`LMexpress/utils/dyinglight.js`, `LMexpress/utils/legendhelper.js`, `LMexpress/utils/LanguagePackHandler.js`) and quarantined legacy pages (`quarantine/extras-old/`); old redirects/archives stay at compatibility URLs where noted in `developers/audit/public-urls.json`. |
| `ExampleScripts/`, `LMexpress/addons/` | Userscripts. `LMexpress/addons/` holds the current ones: `gamepad.user.js` (the /mobile mode of `LMexpress.user.js`), `LMTiny.user.js` and `BleedingMod.user.js` (home page), `Voicechat.user.js`, `VidMod.user.js`, `expanding-land.user.js`, `LmAddonForDelta.user.js`, `expanding-land-description.html` (in the sitemap), `compatibility/` (`Neoprivate.js`, loaded by the /neo mode; the AgarTool bridge `LMAgartool*.js`, `LMtoAgartool*.js`, `libLM.user.js`, `socket-io.min.js`) and `packet-sniffer/AgarPacketSniffer/`. `ExampleScripts/` keeps only copies at the old addresses for copies people installed by them (compatibility entries in `developers/audit/public-urls.json`, records in `developers/audit/manifest.json`): `LMAgartool.user.js` and `LMAgartool.js`, `LMtoAgartool.user.js` and `LMtoAgartool.js`, `socket-io.min.js`, `libLM.user.js`, `LmAddonForDelta.user.js`, `Neoprivate.js` and `AgarPacketSniffer/` (`AgarPacketSniffer.user.js`, `socket.io_agar.js`); no page links them. The bot servers' code `agario-bots2/` is in `LMexpress/bots/`. |
| `agarscripts/` | Old Legend userscripts that pages still link (`DiscordSIP.user.js`, `VidMod.user.js`, `Voicechat.user.js`, `legendmod.user.js`, `goodoldlegendmod.user.js`) and `icon16.png`. |
| `server-side/` | Source of the small servers behind the site (socket and monitor server, settings store, clan server and extension), kept as reference for redeploying them; the site never loads them. |
| `knowledge/`, `.well-known/` | Facts for search engines and assistants, app links, security contact, certificate validation. |
| `developers/` | The developers page, `i18n/` (language sources, scanner, build), `tests/` (local test suite, see `tests/README.md`), `tools/`, `types/` (contracts and page globals of the type check: the types are JSDoc comments in the plain .js files, checked by `tools/typecheck.js`, whose checker `package.json` pins), `bench/`, `audit/manifest.json`. |
| `wasm/`, `monitor/`, `nicks/`, `AjaxData/` | WebAssembly parser sources and builds, the player monitor pages, nickname tools, old licence data. |

## Deletion rules

1. Deleting or moving a file is a dependency migration. Fix every consumer in the same change: the game
   (`LMexpress/engine/`), `LMexpress/`, `LMmobile/`, the extension, the userscript, `skins/`, shop and rotator, the
   site pages, `knowledge/`, the language sources and generated packs, the tests and `scripts/`.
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
   at it (`node developers/tests/repo-integrity.js`). Archived and deleted pages are also listed in
   `developers/i18n/scan-config.json`.
5. The git history is the archive for genuinely retired material. Do not add redundant historical
   copies or scratch code. Maintained upstream client references documented in agario/README.md are
   an exception while they support protocol research or existing tests; they are not abandoned files.
6. Never delete: `agario/live/`, the generated language packs and their sources, `languages/LanguagePack*.js`,
   the redirect pages (`skins/skins.html`, `skins/skins3.html`, `skins/skinsworking.html`, `extras/website/index.html`),
   the extension zips, `LMexpress/mobileApp/`, `knowledge/`, `llms*.txt`, `.well-known/`, `CNAME` and the
   verification files.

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

Retain existing temp handoffs until the work they describe is verified; keep new private working
notes outside the published repository unless an explicit public handoff is requested.
The old Agar.io snapshots may be used for protocol research and fixtures. Keep them pending the
fixture/history review. Do not remove the licence table or example replay: both have live consumers.
The Dying Light videos and large historical clan media have known references. Optimise in place
only after measuring decoded dimensions, animation frames/timing, video compatibility and visual quality.
Identical content at multiple skin names is a compatibility issue, not permission to delete the aliases.

The URL scanner now handles explicit refs/heads branch download URLs (including APK links in
Expanding Land and its help site), rejects unrelated jsDelivr repository prefixes, and retains
external dynamic folder references. The lightweight public-url-contract.js test runs in CI.
The strict cross-repository mode rejects dirty checkouts, and coverage reports show the inspected
commit and working-tree status. A local commit is not proof of current remote deployment.

The legacy game page LMexpress/LMexpress.html remains a supported public entry point.
Its skin registry/resolver load before the game engine, and its single reCAPTCHA API script
invokes both existing callbacks in the same order as play.html, retaining blocking loading
for the legacy page. The lightweight loader-contract.js CI check protects these invariants.

### Extracted modules (`LMexpress/modules/`)

The `LMexpress/modules/` directory contains extracted, deduplicated domain modules that power
`LMexpress.js`, `lm_extended_ui.js`, `skinsAndDeals.js`, and `LMexpress.sniff*.js`. Each module is a plain IIFE with a
load guard, registers its exports on the shared `window.LM` namespace, and sets backward-compatible
`window` globals. No build step is needed — all modules are loaded statically via `<script>` tags
in `LMexpress.html` (and dynamically in strict dependency order by the thin `LMexpress.js`,
`lm_extended_ui.js`, `skinsAndDeals.js`, and `LMexpress.sniff*.js` bootloaders on `play.html`).

| Subdirectory | Modules | Purpose |
| --- | --- | --- |
| `utils/` | `_namespace.js`, `html-escape.js`, `clipboard.js`, `css-color.js`, `object.js`, `inject.js` | Shared namespace (`window.LM`), string/DOM/color utilities, script injection |
| `auth/` | `auth.js` | Canonical Agar.io account login, UID normalization, Facebook provider, server connection checks |
| `boot/` | `premium.js`, `boot-state.js`, `version.js`, `launch-params.js`, `dom-setup.js`, `event-bindings.js`, `init.js`, `post-boot.js` | Legacy premium & license grants, launch URL/state & param helpers, loader version notices, HUD/Tools/footer DOM builder, event wiring, `init`/`startLM`/`initializeLM` orchestrator, opt-in mobile gamepad & lazy twemoji |
| `chat/` | `chat-media.js`, `chat-panel-toggles.js`, `chat-commands.js`, `chat-emphasis.js`, `chat-embeds.js` | Canonical chat media slots, panel toggles, command dispatcher, message emphasis & Discord webhooks, chat embed shortcodes & observer |
| `skins/` | `skin-utils.js`, `animated-skins.js` | Skin helper functions & animated Imgur frame dictionary (`animatedskins`) |
| `theme/` | `hud-bg.js`, `theme-data.js`, `theme-sync.js`, `ui-kit.js`, `modal-chrome.js` | HUD backgrounds, theme serialization, cross-frame sync, window chrome CSS, shared modal chrome/close routing |
| `i18n/` | `i18n-bridge.js`, `chat-translation.js` | Language system bridge, selector options, on-device chat translation |
| `dyinglight/` | `dyinglight.js` | Dying Light game mode controller |
| `ui/` | `menu.js`, `panel-toggles.js`, `leaderboard-skins.js`, `button-hover.js`, `promo.js`, `skin-changer.js`, `effects.js`, `copy-tools.js`, `hud-logs.js`, `hud-fixes.js`, `popup-queue.js`, `visual-config.js` | Menu visibility, data-driven panel toggles, leaderboard dispatchers, hover effects, promos, skin changer modal, visual easter eggs, copy tools panel, search log helpers, DOM visibility/alignment fixes, config popup queue, BR visual config |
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

### Development layout

Packaging implementations are now under developers/tools/packaging/, the bootstrap generator
is beside its shared source in developers/loader/, and local knowledge and manual site tools
are in developers/tools/knowledge/ and developers/tools/site/. Original CLI and import entry
points remain functional compatibility adapters; edit the canonical implementation only.
No runtime or generated download URL has moved. Unpublished handoffs stay local in
developers/handoffs/temp/ (temp/ was removed); new explicitly public handoffs belong in developers/handoffs/ by feature/date.

The owner explicitly retired the 118 paths recorded in the manifest on 2026-11-29. Their prior public URLs are discontinued, and external use was not fully verified. This is a single owner-authorised retirement, not a general relaxation of the deletion rules. Historical copies remain in Git.
