# lib/: shared libraries

`lib/` holds the one jQuery copy of every Legend page and Legend's own shared page scripts (see
[First-party page scripts](#first-party-page-scripts)); the other
third-party libraries of the game page are in `LMexpress/vendor/`. A page loads the libraries with an absolute address
(`https://www.legendmod.ml/lib/...`, `https://www.legendmod.ml/LMexpress/vendor/...`), so the game, the site
pages and the old game page share one file (and one browser cache entry). Before adding a copy somewhere else,
use the one here; before removing one, search every page, script, test and the other repositories
(expandingland, legendworld-help, LegendWorld, deltav4) and record the removal in `developers/audit/manifest.json`.

Every third-party file (the ones below, `skins/jquery.lazyload.min.js`, `LMexpress/utils/buffer.js`,
`LMexpress/engine/senpa_module.js`, the socket.io copies, and the Twemoji CDN script with its SRI) is recorded in
`developers/audit/vendor.json`: version, upstream file, sha256, SPDX licence, licence notice and consumers.
Licence notices that the minified files lack are next to them as `LMexpress/vendor/*.LICENSE.txt`.

| Library | File | Version | Loaded by |
| --- | --- | --- | --- |
| jQuery | `lib/jquery-3.8.0.min.js` | 3.8.0 | play.html, LMexpress/LMexpress.html (the site pages run native code without jQuery) |
| jQuery UI | `LMexpress/vendor/jquery-ui-1.14.2-draggable.js` | 1.14.2, Draggable only | play.html, LMexpress/LMexpress.html (Legend Mod uses only `.draggable()`) |
| Bootstrap (JS) | `LMexpress/vendor/bootstrap-3.4.1.min.js` | 3.4.1, with the Legend Mod security patches its header names | play.html, LMexpress/LMexpress.html, the library guard in LMexpress/engine/core/boot/lib-guard.js |
| Bootstrap Colorpicker | `LMexpress/vendor/bootstrap-colorpicker.min.js`, `LMexpress/vendor/bootstrap-colorpicker.min.css` | 2.3.6 (Apache-2.0) | play.html, LMexpress/LMexpress.html, library guard |
| perfect-scrollbar | `LMexpress/vendor/perfect-scrollbar.jquery.min.js`, `LMexpress/vendor/perfect-scrollbar.min.css` | 0.6.12 | play.html, LMexpress/LMexpress.html, library guard |
| rangeslider.js | `LMexpress/vendor/rangeslider.min.js`, `LMexpress/vendor/rangeslider.css` | 2.3.3 (without the window resize handler; see developers/audit/vendor.json) | play.html, LMexpress/LMexpress.html, library guard |
| Switchery | `LMexpress/vendor/switchery.min.js`, `LMexpress/vendor/switchery.min.css` (notice: `LMexpress/vendor/switchery.LICENSE.txt`) | 0.8.2 | play.html, LMexpress/LMexpress.html, library guard |
| toastr | `LMexpress/vendor/toastr.min.js`, `LMexpress/vendor/toastr.min.css` (notice: `LMexpress/vendor/toastr.LICENSE.txt`) | 2.1.4 | play.html, LMexpress/LMexpress.html, library guard |
| protobuf.js | `LMexpress/vendor/protobuf.min.js` (notice: `LMexpress/vendor/protobuf.LICENSE.txt`) | 7.6.6 | play.html, LMexpress/LMexpress.html |
| GSAP TweenMax | `LMexpress/vendor/TweenMax.min.js` | 1.20.5 (npm gsap 1.20.6) | LMexpress/LMexpress.html (legacy page only; no Legend Mod code calls it since the HUD tilt uses the Web Animations API) |
| context-menu | `LMexpress/vendor/context-menu.min.js`, `LMexpress/vendor/context-menu.min.css` (notice: `LMexpress/vendor/context-menu.LICENSE.txt`) | unversioned: a plain ES `class ContextMenu` (no jQuery) from a 2019 CodePen | play.html, LMexpress/LMexpress.html (the chat context menu of core/ui/gui-context-chat.ts) |
| DisMojiPicker | `LMexpress/vendor/DisMojiPicker.js` | 16b62f40d6bd, the one commit of Je7z/disMojiPicker (no release; no licence stated) | play.html, LMexpress/LMexpress.html, nicks/emoji/index.html |
| FingerprintJS | `LMexpress/vendor/fingerprintjs-3.4.2.min.js` (notice: `LMexpress/vendor/fingerprintjs-3.4.2.LICENSE.txt`) | 3.4.2 (MIT; v4 and later are under a source-available licence and stay out) | no page: developers/tools/build-typescript.js puts it at the head of LMexpress/standby-server.js |
| YouTube iframe API loader | `LMexpress/vendor/Youtubeiframe_api.js` (own code, generated from `Youtubeiframe_api.ts`; it loads https://www.youtube.com/iframe_api) | | no Legend page since the Youtube & Sounds tab was removed (d40101764); kept at its public address |
| PixiJS | `LMexpress/vendor/pixi-8.23.0.min.js` (MIT, notice in `pixi-8.23.0.LICENSE.txt`) | 8.23.0, `dist/pixi.min.js` of the npm package without its source map line | the only game renderer (#74 R): loaded lazily by `L.load('pixi')` (render-pixi-init.js `_lmPixiBoot`, started by `setCanvas`) for every `renderBackend` choice: WebGL2 by default (`auto`, `webgl`), WebGPU opt-in (`webgpu`), its canvas backend (`canvas`, and devices without WebGL2) |
| Legend language packs | `lib/lm-i18n.js` | generated | the site pages, expanding.land, help.expanding.land |
| Legend theme bridge | `lib/lm-theme-bridge.js` | own code | the site pages, expanding.land, help.expanding.land |

Libraries that belong to one page stay next to it: `skins/jquery.lazyload.min.js` (Lazy Load 1.9.7: the
shop window, which LMexpress/shop/shop.js loads once for LMexpress/shop/shopscript.js). The themes page's 2018 plugins (easing 1.3,
Waypoints, countTo, Magnific Popup, Modernizr) were deleted on 2026-12-05: no page loaded them.

## First-party page scripts

The other `.ts` files in `lib/` and `lib/home/` are Legend's own scripts for the public site pages and the
standalone helper pages (the one exception on the game page is `lib/lm-p2p-proxy.ts`, a region of `play.html`;
the game's own scripts are under `LMexpress/`). Each is registered in `developers/typescript.sources.json`: edit the `.ts` source and run
`node developers/tools/build-typescript.js --write`, which writes the `.js` next to it and, for an inline region,
the same code between the page's `<!-- name:start -->` and `<!-- name:end -->` markers. Never edit either copy by
hand. A page uses a script in one of two ways:

- **src**: `<script src="/lib/....js?v=<hash>">`. The hash follows the file content;
  `node developers/website/build-public-versions.cjs` restamps it, and its `--check` (generator `public-versions`)
  fails on a stale one. `lib/lm-theme-bridge.js` is the exception: the pages load it from its absolute address
  `https://www.legendmod.ml/lib/lm-theme-bridge.js`, without a hash, as the other sites do.
- **region**: the page carries the code inline in the named region and no page loads the `.js` file, which is the
  reference copy the region must equal.

Every row is also covered by `node developers/tests/generated.js` (`build-typescript.js --check`: each output and
each region equals its source) and `node developers/tools/typecheck.js` (all of them are in
`developers/tsconfig.check.json`). The Test column names the checks beyond
those; "none" means no behaviour test yet. `lib/lm-monitor-*.ts` belong to the monitor pages (`monitor/`) and are
not listed.

| Source | Purpose | Page that uses it | Test |
| --- | --- | --- | --- |
| `lib/lm-public-site.ts` | Shared site theme preference (`LMPublicTheme`) and the theme toolbar of the documentation pages | src on 18 pages: `index.html`, `404.html`, `changelog.html`, `compare.html`, `privacy.html`, `terms.html`, `skinrotator.html`, `knowledge/index.html`, `skins/index.html`, `skins/skinchecker.html`, `themes/index.html`, `nicks/index.html`, `Lc/Lc.html`, `extras/legendffa.html`, `LMexpress/olddeals.html`, `LMmobile/index.html`, `monitor/index.html`, `monitor/history.html` | `developers/tests/public-theme.test.cjs`, `developers/tests/csp.js`, `developers/tests/public-url-contract.js` |
| `lib/lm-theme-bridge.ts` | The game's theme names on Legend web pages (also expanding.land and help.expanding.land; see the library table) | src on 17 pages: those of `lib/lm-public-site.ts` except `404.html`, `Lc/Lc.html` and `LMmobile/index.html`, plus `LMexpress/pages/helper.html` and `releases/v3659.html` | none |
| `lib/lm-public-media.ts` | Iframe lifecycle of the site pages (`LMPublicMedia`) | src on `index.html`, `Lc/Lc.html`, `developers/videoskins.html` | `developers/tests/public-media.test.cjs`, `developers/tests/public-url-contract.js` |
| `lib/lm-server-status.ts` | Expanding Land server status (`LMServerStatus`) | src on `index.html`, `extras/legendffa.html` | `developers/tests/public-server-status.test.cjs`, `developers/tests/public-url-contract.js` |
| `lib/lm-public-utilities.ts` | Shared presentation of the skin utility pages | src on `skinrotator.html`, `skins/skinchecker.html`, `LMexpress/olddeals.html` | `developers/tests/public-url-contract.js` (Skin Rotator catalogue) |
| `lib/lm-public-galleries.ts` | The skin and theme galleries | src on `skins/index.html`, `themes/index.html` | none |
| `lib/lm-public-monitor.ts` | Theme button of the monitor pages (presentation only) | src on `monitor/index.html`, `monitor/history.html` | none |
| `lib/lm-news-changelog.ts` | Loads the release archive (`changelog.html`) when News opens | src on `index.html` | none |
| `lib/lm-knowledge-assistant.ts` | Site knowledge assistant (local retrieval, no external requests) | src on `index.html` | none |
| `lib/lm-public-redirects.ts` | Compatibility redirects of old addresses | region `lm-redirect` in `faq.html`, `features.html`, `Lc/index.html`, `developers/index.html`, `extras/website/index.html`, `extras/website/index2.html`, `extras/website/index3.html`, `skins/skins.html`, `skins/skins3.html`, `skins/skinsworking.html` | `developers/tests/public-url-contract.js` |
| `lib/lm-public-console-compat.ts` | The old no-op `console` fallback | regions `lm-members-console` in `Lc/members.html`, `lm-rules-console` in `Lc/rules.html`, `lm-ffa-console` in `extras/legendffa.html` | `developers/tests/public-url-contract.js` |
| `lib/lm-public-ffa-status.ts` | Expanding Land status badge | region `lm-ffa-status` in `extras/legendffa.html` | `developers/tests/public-url-contract.js` |
| `lib/lm-videoskins-page.ts` | Registers the video tutorial media with `LMPublicMedia` | region `lm-videoskins-media` in `developers/videoskins.html` | `developers/tests/public-url-contract.js` |
| `lib/lm-clan-theme.ts` | Early theme subscription of the Clan page | region `lm-clan-theme` in `Lc/Lc.html` | `developers/tests/public-url-contract.js` |
| `lib/lm-clan-page.ts` | Main script of the Clan page (tabs, video and gallery dialogs) | region `lm-clan-page` in `Lc/Lc.html` | `developers/tests/public-url-contract.js` |
| `lib/lm-clan-quote.ts` | Text scramble effect of the Clan banner | src on `Lc/Lc.html` | `developers/tests/public-url-contract.js` (load order only) |
| `lib/lm-clan-party-page.ts` | Clan Party title and icon timer | region `lm-clan-party` in `Lc/LcPartyMode.html` | `developers/tests/public-url-contract.js` |
| `lib/lm-themes-page.ts` | Download Theme of the theme submission form (`SNEZOgarDownload`, through `getSNEZ` of `LMexpress/modules/server/snez-api.js`, which the page loads first) | region `lm-themes-page` in `themes/index.html` | none |
| `lib/lm-nick-embedded.ts` | The compact embedded style of the nickname page shown in a frame | region `lm-nick-embedded` in `nicks/index.html` | none |
| `lib/lm-discord-relay.ts` | The Discord login relay: hands the one-time OAuth code to the game and closes (its policy pins the region's script hash) | region `lm-discord-relay` in `Lc/auth/discord/relay.html` | `developers/tests/csp.js` |
| `lib/lm-captcha-page.ts` | The bots' captcha helper page (reCAPTCHA v2 / v3 tokens for the extension and the bots; not the game's captcha) | region `lm-captcha-page` in `LMexpress/engine/captcha.html` | none |
| `lib/lm-p2p-proxy.ts` | Game page: `hash://` server addresses go through delt.io's `P2PWebSocket` (the helper itself is loaded by `LMexpress/modules/boot/inline/p2p-helper.ts`) | region `lm-p2p-proxy` in `play.html` | `developers/tests/loader-contract.js` (the optional P2P helper failing) |
| `lib/home/lm-home-manifest.ts` | Adds the web app manifest on legendmod.ml | region `lm-home-manifest` in `index.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-embed.ts` | Embed mode (`?type=embed`) resize message | regions `lm-home-embed` in `index.html`, `lm-members-embed` in `Lc/members.html`, `lm-rules-embed` in `Lc/rules.html`, `lm-ffa-embed` in `extras/legendffa.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-theme-body.ts` | Dark theme class of the body | region `lm-home-theme-body` in `index.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-presentation.ts` | Marks the presentation as loaded and restores page scrolling | region `lm-home-presentation` in `index.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-motion.ts` | Pauses the decorative animations while hidden or offscreen | region `lm-home-motion` in `index.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-replay.ts` | Opens and closes the homepage replay frame | region `lm-home-replay` in `index.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-analytics-compat.ts` | `ga` and `gtag` stubs that never replace existing ones | regions `lm-home-analytics-compat` in `index.html`, `lm-skins-analytics` in `skins/index.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-navigation.ts` | The homepage panels: tabs, URL hash and `nav` parameter | region `lm-home-navigation` in `index.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-status.ts` | Expanding Land status on the homepage (uses `LMServerStatus`) | region `lm-home-status` in `index.html` | `developers/tests/public-url-contract.js` |
| `lib/home/lm-home-referral.ts` | Stores a `?ref=` referrer and shows its welcome banner | region `lm-home-referral` in `index.html` | `developers/tests/public-url-contract.js` |

Run a test with `node <file>`, a `.test.cjs` one with `node --test <file>`. The page scripts of the skin pages and
of the nickname pages are listed in [skins/README.md](../skins/README.md#page-scripts) and
[nicks/README.md](../nicks/README.md#page-scripts).

## Why an older version is still here

- `lib/jquery-3.7.1.min.js` (jQuery 3.7.1) was the game page's jQuery until 3.7091; it stays at its public address for
  older installed copies and other sites that load it. The pages load `lib/jquery-3.8.0.min.js`.
- `LMexpress/vendor/jquery-ui-1.13.3-draggable.js` (the jQuery UI 1.13.3 Draggable build) likewise stays for older
  installed copies; the pages load `LMexpress/vendor/jquery-ui-1.14.2-draggable.js`.
- `LMexpress/vendor/fingerprintjs-3.4.1.min.js` (with its notice) stays at its public address; the build embeds
  `fingerprintjs-3.4.2.min.js` in `LMexpress/standby-server.js`.

- Lazy Load 1.9.7 has no newer jQuery-plugin release; it works with jQuery 3.7.1 (its `.bind()` and
  `jQuery.expr[':']` calls are deprecated in jQuery 3 but still supported).

## Removed

The old jQuery 1.11.1 copy of the site pages, the jQuery 3.2.1 copy `jquery.min.js` (the game page's address until
3.561, named last by the retired service worker's precache list), Bootstrap 3.3.7, the full jQuery UI 1.12.1 build and the
unused renderer libraries (PixiJS 3.0.10 with its canvas helper, litegl, Canvas2DtoWebGL and gl-matrix) are
removed; `developers/audit/manifest.json` says where each one went and why it was safe. None of the
renderers of that time (Canvas 2D, Legend Mod's own WebGL / WebGL2 batches, since replaced by PixiJS in
#74 R) used them, and no page, script or other repository loaded them.
