# lib/: shared libraries

`lib/` holds the one jQuery copy of every Legend page and Legend's own shared page scripts; the other
third-party libraries of the game page are in `LMexpress/vendor/`. A page loads them with an absolute address
(`https://www.legendmod.ml/lib/...`, `https://www.legendmod.ml/LMexpress/vendor/...`), so the game, the site
pages and the old game page share one file (and one browser cache entry). Before adding a copy somewhere else,
use the one here; before removing one, search every page, script, test and the other repositories
(expandingland, legendworld-help, LegendWorld, deltav4) and record the removal in `developers/audit/manifest.json`.

Every third-party file (the ones below, `skins/jquery.lazyload.min.js`, `LMexpress/utils/buffer.js`,
`LMexpress/engine/senpa_module.js`, the socket.io copies, and the Twemoji CDN script with its SRI) is recorded in
`developers/audit/vendor.json`: version, upstream file, sha256, SPDX licence, licence notice and consumers.
`node developers/tests/vendor.js` checks it and checks that this table names the same files and versions.
Licence notices that the minified files lack are next to them as `LMexpress/vendor/*.LICENSE.txt`.

| Library | File | Version | Loaded by |
| --- | --- | --- | --- |
| jQuery | `lib/jquery-3.7.1.min.js` | 3.7.1 | play.html, LMexpress/LMexpress.html (the site pages run native code without jQuery) |
| jQuery UI | `LMexpress/vendor/jquery-ui-1.13.3-draggable.js` | 1.13.3, Draggable only | play.html, LMexpress/LMexpress.html (Legend Mod uses only `.draggable()`) |
| Bootstrap (JS) | `LMexpress/vendor/bootstrap-3.4.1.min.js` | 3.4.1, with the Legend Mod security patches its header names | play.html, LMexpress/LMexpress.html, the library guard in LMexpress/engine/core/boot/lib-guard.js |
| Bootstrap Colorpicker | `LMexpress/vendor/bootstrap-colorpicker.min.js`, `LMexpress/vendor/bootstrap-colorpicker.min.css` | 2.3.3 (Apache-2.0) | play.html, LMexpress/LMexpress.html, library guard |
| perfect-scrollbar | `LMexpress/vendor/perfect-scrollbar.jquery.min.js`, `LMexpress/vendor/perfect-scrollbar.min.css` | 0.6.12 | play.html, LMexpress/LMexpress.html, library guard |
| rangeslider.js | `LMexpress/vendor/rangeslider.min.js`, `LMexpress/vendor/rangeslider.css` | 2.2.1 | play.html, LMexpress/LMexpress.html, library guard |
| Switchery | `LMexpress/vendor/switchery.min.js`, `LMexpress/vendor/switchery.min.css` (notice: `LMexpress/vendor/switchery.LICENSE.txt`) | 0.8.1 | play.html, LMexpress/LMexpress.html, library guard |
| toastr | `LMexpress/vendor/toastr.min.js`, `LMexpress/vendor/toastr.min.css` (notice: `LMexpress/vendor/toastr.LICENSE.txt`) | 2.1.2 | play.html, LMexpress/LMexpress.html, library guard |
| protobuf.js | `LMexpress/vendor/protobuf.min.js` (notice: `LMexpress/vendor/protobuf.LICENSE.txt`) | 7.6.5 | play.html, LMexpress/LMexpress.html |
| GSAP TweenMax | `LMexpress/vendor/TweenMax.min.js` | 1.20.2 | play.html, LMexpress/LMexpress.html (HUD tilt effect) |
| context-menu | `LMexpress/vendor/context-menu.min.js`, `LMexpress/vendor/context-menu.min.css` (notice: `LMexpress/vendor/context-menu.LICENSE.txt`) | unversioned: a plain ES `class ContextMenu` (no jQuery) from a 2019 CodePen | play.html, LMexpress/LMexpress.html (the chat context menu of core/ui/gui-context-chat.ts) |
| DisMojiPicker | `LMexpress/vendor/DisMojiPicker.js` | 16b62f40d6bd, the one commit of Je7z/disMojiPicker (no release; no licence stated) | play.html, LMexpress/LMexpress.html, nicks/emoji/index.html |
| FingerprintJS | `LMexpress/vendor/fingerprintjs-3.4.1.min.js` (notice: `LMexpress/vendor/fingerprintjs-3.4.1.LICENSE.txt`) | 3.4.1 (MIT) | no page: developers/tools/build-typescript.js puts it at the head of LMexpress/standby-server.js |
| YouTube iframe API loader | `LMexpress/vendor/Youtubeiframe_api.js` (own code, generated from `Youtubeiframe_api.ts`; it loads https://www.youtube.com/iframe_api) | | no Legend page since the Youtube & Sounds tab was removed (d40101764); kept at its public address |
| PixiJS | `LMexpress/vendor/pixi-8.23.0.min.js` (MIT, notice in `pixi-8.23.0.LICENSE.txt`) | 8.23.0, `dist/pixi.min.js` of the npm package without its source map line | the only game renderer (#74 R): loaded lazily by `L.load('pixi')` (render-pixi-init.js `_lmPixiBoot`, started by `setCanvas`) for every `renderBackend` choice: WebGL2 by default (`auto`, `webgl`), WebGPU opt-in (`webgpu`), its canvas backend (`canvas`, and devices without WebGL2) |
| Legend language packs | `lib/lm-i18n.js` | generated | the site pages, expanding.land, help.expanding.land |
| Legend theme bridge | `lib/lm-theme-bridge.js` | own code | the site pages, expanding.land, help.expanding.land |

Libraries that belong to one page stay next to it: `skins/jquery.lazyload.min.js` (Lazy Load 1.9.7: the
shop window, which LMexpress/shop/shop.js loads once for LMexpress/shop/shopscript.js). The themes page's 2018 plugins (easing 1.3,
Waypoints, countTo, Magnific Popup, Modernizr) were deleted on 2026-12-05: no page loaded them.

## Why an older version is still here

- Lazy Load 1.9.7 has no newer jQuery-plugin release; it works with jQuery 3.7.1 (its `.bind()` and
  `jQuery.expr[':']` calls are deprecated in jQuery 3 but still supported).

## Removed

The old jQuery 1.11.1 copy of the site pages, the jQuery 3.2.1 copy `jquery.min.js` (the game page's address until
3.561, named last by the retired service worker's precache list), Bootstrap 3.3.7, the full jQuery UI 1.12.1 build and the
unused renderer libraries (PixiJS 3.0.10 with its canvas helper, litegl, Canvas2DtoWebGL and gl-matrix) are
removed; `developers/audit/manifest.json` says where each one went and why it was safe. None of the
renderers of that time (Canvas 2D, Legend Mod's own WebGL / WebGL2 batches, since replaced by PixiJS in
#74 R) used them, and no page, script or other repository loaded them.
