# lib/: shared libraries

One copy of each library for every Legend page. A page that needs a library loads it from here with an
absolute address (`https://www.legendmod.ml/lib/...`), so the game, the site pages and the old game page
share one file (and one browser cache entry). Before adding a copy somewhere else, use the one here; before
removing one, search every page, script, test and the other repositories (expandingland, legendworld-help,
LegendWorld, deltav4) and record the removal in `developers/audit/manifest.json`.

| Library | File | Version | Loaded by |
| --- | --- | --- | --- |
| jQuery | `jquery-3.7.1.min.js` | 3.7.1 | play.html, LMexpress/LMexpress.html (the site pages run native code without jQuery) |
| jQuery UI | `jquery-ui-1.13.3-draggable.js` | 1.13.3, Draggable only | play.html, LMexpress/LMexpress.html (Legend Mod uses only `.draggable()`) |
| Bootstrap (JS) | `bootstrap-3.4.1.min.js` | 3.4.1 | play.html, LMexpress/LMexpress.html, the library guard in LMexpress/engine/core/boot/lib-guard.js |
| Bootstrap Colorpicker | `bootstrap-colorpicker.min.js` / `.css` | 2.3.3 | play.html, LMexpress/LMexpress.html, library guard |
| perfect-scrollbar | `perfect-scrollbar.jquery.min.js` / `.min.css` | 0.6.12 | play.html, LMexpress/LMexpress.html, library guard |
| rangeslider.js | `rangeslider.min.js` / `rangeslider.css` | 2.2.1 | play.html, LMexpress/LMexpress.html, library guard |
| Switchery | `switchery.min.js` / `.css` | | play.html, LMexpress/LMexpress.html |
| toastr | `toastr.min.js` / `.css` | 2.1.2 | play.html, LMexpress/LMexpress.html |
| protobuf.js | `LMexpress/vendor/protobuf.min.js` (notice: `LMexpress/vendor/protobuf.LICENSE.txt`) | 7.6.5 | play.html, LMexpress/LMexpress.html |
| GSAP TweenMax | `TweenMax.min.js` | 1.20.2 | play.html, LMexpress/LMexpress.html (HUD tilt effect) |
| context-menu | `context-menu.min.js` / `.css` | | play.html, LMexpress/LMexpress.html |
| YouTube iframe API loader | `LMexpress/vendor/Youtubeiframe_api.js` (own code, generated from `Youtubeiframe_api.ts`; it loads https://www.youtube.com/iframe_api) | | no Legend page since the Youtube & Sounds tab was removed (d40101764); kept at its public address |
| PixiJS | `LMexpress/vendor/pixi-8.23.0.min.js` (MIT, notice in `pixi-8.23.0.LICENSE.txt`) | 8.23.0, `dist/pixi.min.js` of the npm package without its source map line | the only game renderer (#74 R): loaded lazily by `L.load('pixi')` (render-pixi-init.js `_lmPixiBoot`, started by `setCanvas`) for every `renderBackend` choice: WebGL2 by default (`auto`, `webgl`), WebGPU opt-in (`webgpu`), its canvas backend (`canvas`, and devices without WebGL2) |
| Legend language packs | `lm-i18n.js` | generated | the site pages, expanding.land, help.expanding.land |
| Legend theme bridge | `lm-theme-bridge.js` | own code | the site pages, expanding.land, help.expanding.land |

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
