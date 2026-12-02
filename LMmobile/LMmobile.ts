// @ts-check
/**
 * LM Mobile Controls v4.0 — by Jimboy3100
 *
 * Touch-control overlay for Legend Mod mobile.
 * Matches the ogario HUD aesthetic (teal / navy / Ubuntu font).
 *
 * Features:
 *  • Virtual joystick  — drag on canvas to steer, cell keeps moving after release
 *  • Split  (⚔)        — tap to split (Space)
 *  • Feed   (⬤)        — hold to eject mass (W)
 *  • Menu   (☰)        — toggle main HUD / ESC
 *  • Chat   (💬)        — open chat, tap Send or anywhere else to send & close
 *  • Fullscreen        — entered when a game starts (Play)
 *  • Pinch-to-zoom      — two-finger pinch → WheelEvent
 */

(function () {
    'use strict';

    /* Touch-only devices: Windows touch laptops (mouse + touchscreen) keep the desktop UI.
     * (an old WebView may have no matchMedia: the cast says it can be missing) */
    if (!(/** @type {{ matchMedia?: Window['matchMedia'] }} */ ((window) as { matchMedia?: Window['matchMedia'] }).matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)) return;

    /* ── Global flag for other scripts to detect mobile mode ── */
    /* loaded twice: two sets of buttons, every tap split twice */
    if (window.LM_IS_MOBILE) return;
    window.LM_IS_MOBILE = true;
    /* The browser's emulated (compatibility) mouse events after a tap are trusted like a real mouse.
     * The one test of the mouse listeners (world-cell-updates.js, render-webgl-init.js,
     * input-handlers.js): a trusted event whose source fires touch events, or, where the browser has
     * no sourceCapabilities, one within 700 ms of a touch (start, move, end or cancel: a finger held
     * and dragged keeps the window open). A mouse or trackpad connected later still moves the cell;
     * the joystick's own (untrusted) mouseAt events always pass. */
    var _lmLastTouchAt = 0;
    var _lmTouchSeen = function () { _lmLastTouchAt = Date.now(); };
    window.addEventListener('touchstart', _lmTouchSeen, { capture: true, passive: true });
    window.addEventListener('touchmove', _lmTouchSeen, { capture: true, passive: true });
    window.addEventListener('touchend', _lmTouchSeen, { capture: true, passive: true });
    window.addEventListener('touchcancel', _lmTouchSeen, { capture: true, passive: true });
    /** @param {MouseEvent} e @returns {boolean} */
    window.lmIsEmulatedMouse = function (e: MouseEvent): boolean {
        if (!e || !e.isTrusted) return false;
        var sc = /** @type {{ sourceCapabilities?: { firesTouchEvents?: boolean } | null }} */ ((/** @type {unknown} */ (((e)) as unknown)) as { sourceCapabilities?: { firesTouchEvents?: boolean } | null }).sourceCapabilities;
        if (sc && typeof sc.firesTouchEvents === 'boolean') return sc.firesTouchEvents;
        return Date.now() - _lmLastTouchAt < 700;
    };
    /* drawRender.resizeCanvas gives phones their 2x backing store from this flag, but the canvas
     * was sized before the flag existed and stayed 1x until the first rotation, fullscreen or menu
     * resize. Apply it once as soon as the renderer is there (at most 15 s of polling). */
    (function () {
        var tries = 0;
        var t = setInterval(function () {
            tries++;
            var r = window.drawRender;
            if (r && typeof r.resizeCanvas === 'function') {
                clearInterval(t);
                try { r.resizeCanvas(); } catch (e) { }
            } else if (tries >= 60) clearInterval(t);
        }, 250);
    })();
    /* where this file came from: the control editor (LMmobile-editor.js) loads from the same place */
    /* (an HTML <script>: no SVG script loads this file) */
    var _lmmSrc = (document.currentScript && /** @type {HTMLScriptElement} */ ((document.currentScript) as HTMLScriptElement).src) || '';

    /* ═══════════════════════════════════════════════════════════
     *  CSS
     * ═══════════════════════════════════════════════════════════ */
    var css = document.createElement('style');
    css.id = 'lm-mobile-css';
    css.textContent =
        /* lock down browser zoom — only our JS pinch handler zooms */
        'html,body{touch-action:pan-x pan-y}' +
        'canvas{touch-action:none}' +

        /* ── Safe area insets for notched phones / iPads ── */
        ':root{--lm-sa-l:0px;--lm-sa-t:0px;--lm-sa-r:0px;--lm-sa-b:0px}' +
        '@supports(padding:env(safe-area-inset-top)){' +
        ':root{--lm-sa-l:env(safe-area-inset-left,0px);--lm-sa-t:env(safe-area-inset-top,0px);--lm-sa-r:env(safe-area-inset-right,0px);--lm-sa-b:env(safe-area-inset-bottom,0px)}' +
        '#lm-mc-l{padding:0!important}' +
        '#lm-mc-r{padding-right:env(safe-area-inset-right);padding-bottom:env(safe-area-inset-bottom)}' +
        '#minimap-hud{margin-right:env(safe-area-inset-right)!important;' +
        'margin-bottom:env(safe-area-inset-bottom)!important}' +

        '}' +

        '#lm-mc-l{position:fixed!important;left:2px!important;bottom:2px!important;z-index:100000;' +
        'margin:0!important;padding:0!important;transform:none!important;' +
        'pointer-events:none;user-select:none;-webkit-user-select:none;' +
        'display:flex;flex-direction:row;align-items:flex-end;gap:6px}' +

        /* ── Drawer: always visible, horizontal row to right of ☰ ── */
        /* wrap-reverse: a row that is too long for the space (repositionButtons sets max-width) goes on
         * upward in a second row, the menu button stays at the bottom */
        '#lm-drawer{display:flex;flex-direction:row;flex-wrap:wrap-reverse;align-items:flex-end;gap:8px;' + /* was 5px: mis-taps toggled AutoPlay */
        'pointer-events:auto}' +

        /* ── Drawer button: smaller than trigger, equal size ── */
        '.lm-d{pointer-events:auto;touch-action:none;cursor:pointer;' +
        'display:flex;align-items:center;justify-content:center;border-radius:50%;' +
        'width:40px;height:40px;font-size:16px;' + /* was 36px */
        'background:rgba(0,36,62,.50);background:color-mix(in srgb,var(--lm-pc,#00243e) 50%,transparent);border:1.5px solid rgba(1,217,204,.22);border:1.5px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 22%,transparent);' +
        'box-shadow:0 0 6px rgba(1,217,204,.06);box-shadow:0 0 6px color-mix(in srgb,var(--lm-mc,#01d9cc) 6%,transparent);' +
        'color:rgba(255,255,255,.8);font-family:var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);' +
        'font-weight:700;transition:transform .1s,background .15s;position:relative}' +
        /* a thumb-sized tap area (44 px) around the 40 px circle, drawn as before; half the
         * 8 px gap to the next button stays a gap */
        '.lm-d::after{content:"";position:absolute;top:-4px;right:-4px;bottom:-4px;left:-4px;border-radius:50%}' +
        '.lm-d.p{transform:scale(.88);background:rgba(1,217,204,.20);background:color-mix(in srgb,var(--lm-mc,#01d9cc) 20%,transparent)}' +
        '.lm-d.lm-active{background:rgba(1,217,204,.18)!important;background:color-mix(in srgb,var(--lm-mc,#01d9cc) 18%,transparent)!important;border-color:rgba(1,217,204,.55)!important;border-color:color-mix(in srgb,var(--lm-mc,#01d9cc) 55%,transparent)!important}' +

        /* ── RIGHT: SPLIT + FEED column (positioned by JS) ── */
        '#lm-mc-r{position:fixed;z-index:100000;' +
        'pointer-events:none;user-select:none;-webkit-user-select:none;' +
        'display:flex;flex-direction:column;align-items:center;gap:10px}' +

        /* ── SMALL ROW: 4× + 16× (positioned by JS above minimap) ── */
        /* Menu open: the buttons stay visible but take no taps (they sat above the menu and ate its
         * taps). Hiding them made players think they were gone. */
        '.lm-menu #lm-mc-r,.lm-menu #lm-mc-r *,.lm-menu #lm-mc-sm,.lm-menu #lm-mc-sm *{pointer-events:none!important}' +
        /* the leaderboard's mass/sector column (a tap targets that player) lies over the menu's tab bar
         * in portrait and over the skins panel in landscape and ate those taps: none while the menu is open */
        '.lm-menu #leaderboard-hud .lb-data{pointer-events:none!important}' +
        /* the button rows above the minimap (shortcuts, images, commands, scripts, administration)
         * keep their inline pointer-events:auto, so hudTaps' none on #minimap-hud left them taking
         * the menu's taps: none while the menu is open (still shown) */
        '.lm-menu #minimap-hud>.hud,.lm-menu #minimap-hud>.hud *{pointer-events:none!important}' +
        /* left-row buttons that do nothing while the menu is open (wave, ping, zoom): on a
         * 640x360 phone the menu reaches under the row and they took its taps; keep only ☰ and ⚙ interactive */
        '.lm-menu .lm-nomenu,.lm-menu .lm-nomenu *,.lm-menu #lm-drawer>.lm-d:not(.lm-keepmenu),.lm-menu #lm-drawer>.lm-d:not(.lm-keepmenu) *{pointer-events:none!important}' +
        /* keep target controls from overlaying or clipping the top of #main-menu when menu is open */
        '.lm-menu #target-panel-hud,.lm-menu #target-hud{visibility:hidden!important;pointer-events:none!important}' +
        '#lm-mc-sm{position:fixed;z-index:100000;' +
        'pointer-events:none;user-select:none;-webkit-user-select:none;' +
        'display:flex;flex-direction:row;align-items:center;gap:10px}' + /* was 6px, next to the minimap */

        /* ── Shared button base (clean, subtle) ── */
        '.lm-b{pointer-events:auto;touch-action:none;cursor:pointer;' +
        'display:flex;align-items:center;justify-content:center;border-radius:50%;' +
        'background:rgba(0,36,62,.55);background:color-mix(in srgb,var(--lm-pc,#00243e) 55%,transparent);border:2px solid rgba(1,217,204,.25);border:2px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 25%,transparent);' +
        'box-shadow:0 0 8px rgba(1,217,204,.08);box-shadow:0 0 8px color-mix(in srgb,var(--lm-mc,#01d9cc) 8%,transparent);' +
        'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
        'transition:transform .1s,background .15s,border-color .15s,box-shadow .15s;' +
        'color:rgba(255,255,255,.85);font-family:var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);' +
        'font-weight:700;text-shadow:0 1px 2px rgba(0,0,0,.4)}' +

        '.lm-b.p{transform:scale(.88);background:rgba(1,217,204,.25);background:color-mix(in srgb,var(--lm-mc,#01d9cc) 25%,transparent);' +
        'border-color:rgba(1,217,204,.65);border-color:color-mix(in srgb,var(--lm-mc,#01d9cc) 65%,transparent);box-shadow:0 0 14px rgba(1,217,204,.25);box-shadow:0 0 14px color-mix(in srgb,var(--lm-mc,#01d9cc) 25%,transparent)}' +

        /* action buttons: BIG, thumb-friendly */
        '.lm-a{width:clamp(72px,20vmin,100px);height:clamp(72px,20vmin,100px)}' +

        '.lm-u{width:clamp(48px,13vmin,60px);height:clamp(48px,13vmin,60px);font-size:20px;' +
        'background:rgba(0,47,82,.45);background:color-mix(in srgb,var(--lm-pc2,#002f52) 45%,transparent);border-color:rgba(1,140,246,.25);border-color:color-mix(in srgb,var(--lm-btn1,#018cf6) 25%,transparent);' +
        'box-shadow:0 0 6px rgba(1,140,246,.08);box-shadow:0 0 6px color-mix(in srgb,var(--lm-btn1,#018cf6) 8%,transparent)}' +
        '.lm-u.p{background:rgba(1,140,246,.20);background:color-mix(in srgb,var(--lm-btn1,#018cf6) 20%,transparent);border-color:rgba(1,140,246,.60);border-color:color-mix(in srgb,var(--lm-btn1,#018cf6) 60%,transparent)}' +

        '.lm-bi{display:flex;flex-direction:column;align-items:center;gap:1px;pointer-events:none}' +
        '.lm-bi .i{font-size:clamp(22px,6vmin,30px);line-height:1}' +
        '.lm-bi .l{font-size:clamp(8px,2.2vmin,11px);opacity:.55;letter-spacing:1.2px;text-transform:uppercase}' +

        '.lm-s{width:clamp(44px,10vmin,52px);height:clamp(44px,10vmin,52px);font-size:13px;' + /* min 44px touch target */
        'background:rgba(0,47,82,.50);background:color-mix(in srgb,var(--lm-pc2,#002f52) 50%,transparent);border-color:rgba(141,95,230,.35);border-color:color-mix(in srgb,var(--lm-btn3,#8d5fe6) 35%,transparent);' +
        'box-shadow:0 0 6px rgba(141,95,230,.10);box-shadow:0 0 6px color-mix(in srgb,var(--lm-btn3,#8d5fe6) 10%,transparent)}' +
        '.lm-s.p{background:rgba(141,95,230,.25);background:color-mix(in srgb,var(--lm-btn3,#8d5fe6) 25%,transparent);border-color:rgba(141,95,230,.75);border-color:color-mix(in srgb,var(--lm-btn3,#8d5fe6) 75%,transparent)}' +

        /* toggle-active glow for autoplay / pause */
        '.lm-active{background:rgba(1,217,204,.18)!important;background:color-mix(in srgb,var(--lm-mc,#01d9cc) 18%,transparent)!important;border-color:rgba(1,217,204,.55)!important;border-color:color-mix(in srgb,var(--lm-mc,#01d9cc) 55%,transparent)!important;' +
        'box-shadow:0 0 8px rgba(1,217,204,.25)!important;box-shadow:0 0 8px color-mix(in srgb,var(--lm-mc,#01d9cc) 25%,transparent)!important}' +

        '.lm-r{display:flex;gap:6px;pointer-events:none}' +

        /* ── Settings panel ── */
        '#lm-sp{background:rgba(0,36,62,.92);background:color-mix(in srgb,var(--lm-pc,#00243e) 92%,transparent);border:1px solid rgba(1,217,204,.35);border:1px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 35%,transparent);' +
        'border-radius:var(--lm-radius,6px);padding:14px 16px;width:200px;' +
        'max-height:50vh;overflow-y:auto;' +
        'backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);' +
        'pointer-events:auto;user-select:none;-webkit-user-select:none;' +
        'display:none;flex-direction:column;gap:10px}' +
        '#lm-sp.on{display:flex}' +
        '#lm-sp label{color:rgba(255,255,255,.75);font:600 11px/1.2 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);' +
        'letter-spacing:.5px;text-transform:uppercase;display:flex;' +
        'justify-content:space-between;align-items:center}' +
        '#lm-sp label span{color:var(--lm-mc,#01d9cc);font-weight:700}' +
        /* a label's own text (lm-t) keeps the label colour; the value spans stay teal */
        '#lm-sp label span.lm-t{color:inherit;font-weight:inherit}' +
        '#lm-sp input[type=range]{-webkit-appearance:none;width:100%;height:4px;' +
        'background:rgba(1,217,204,.25);background:color-mix(in srgb,var(--lm-mc,#01d9cc) 25%,transparent);border-radius:2px;outline:none;margin-top:4px}' +
        '#lm-sp #lm-ed-open,#lm-sp #lm-mb-manage{min-height:40px;border-radius:var(--lm-radius,6px);border:1.5px solid rgba(1,217,204,.55);border:1.5px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 55%,transparent);' +
        'background:rgba(1,217,204,.16);background:color-mix(in srgb,var(--lm-mc,#01d9cc) 16%,transparent);color:#fff;font:700 12px/1 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);cursor:pointer}' +
        '#lm-sp #lm-mb-manage{min-height:44px}' +
        '#lm-sp select{background:rgba(0,24,44,.9);color:#fff;border:1px solid rgba(1,217,204,.4);border-radius:4px;font:600 11px/1.2 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);max-width:110px;padding:2px 4px}' +
        '#lm-sp input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;' +
        'width:18px;height:18px;border-radius:50%;background:var(--lm-mc,#01d9cc);cursor:pointer;' +
        'box-shadow:0 0 6px rgba(1,217,204,.4);box-shadow:0 0 6px color-mix(in srgb,var(--lm-mc,#01d9cc) 40%,transparent)}' +

        '.lm-jo{width:120px;height:120px;border-radius:50%;' +
        'background:rgba(0,36,62,.18);background:color-mix(in srgb,var(--lm-pc,#00243e) 18%,transparent);border:2px solid rgba(1,217,204,.22);border:2px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 22%,transparent);' +
        'position:fixed;display:none;z-index:99998;transform:translate(-50%,-50%);pointer-events:none}' +

        '.lm-ji{width:50px;height:50px;border-radius:50%;' +
        'background:radial-gradient(circle,rgba(1,217,204,.28) 0%,rgba(1,217,204,.06) 100%);background:radial-gradient(circle,color-mix(in srgb,var(--lm-mc,#01d9cc) 28%,transparent) 0%,color-mix(in srgb,var(--lm-mc,#01d9cc) 6%,transparent) 100%);' +
        'border:2px solid rgba(1,217,204,.45);border:2px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 45%,transparent);box-shadow:0 0 8px rgba(1,217,204,.18);box-shadow:0 0 8px color-mix(in srgb,var(--lm-mc,#01d9cc) 18%,transparent);' +
        'position:fixed;display:none;z-index:99999;transform:translate(-50%,-50%);pointer-events:none}' +

        '.lm-z{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);' +
        'background:rgba(0,36,62,.82);background:color-mix(in srgb,var(--lm-pc,#00243e) 82%,transparent);border:1px solid rgba(1,217,204,.45);border:1px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 45%,transparent);' +
        'color:var(--lm-mc,#01d9cc);font:700 14px/1 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);' +
        'padding:6px 18px;border-radius:20px;pointer-events:none;z-index:100001;' +
        'opacity:0;transition:opacity .2s}.lm-z.on{opacity:1}' +

        /* prevent iOS auto-zoom on chat input focus (needs >=16px) */
        '#message{font-size:16px!important}' +

        /* the target HUD (shown with Targeting on) at the top centre below the clock and at the
         * phones' HUD scale, away from the touch buttons (it was hidden here for that overlap; a
         * HUD layout that places it wins, its rule is more specific) */
        /* the top centre column, one row below the other: the clock (or the Practice bar, above
         * everything, which covered the target buttons), the target HUD, the event banner, the plain
         * notices (.lm-ph-note below). A row that is not shown takes no space (without :has the target
         * HUD and the banner keep their space; the Practice bar is keyed on the body class practice.js
         * sets while it shows, so it never lies over the target buttons). */
        'body{--lm-ph-t0:24px;--lm-ph-tg:72px;--lm-ph-tb:26px}' +
        'body.lm-pr-on{--lm-ph-t0:46px}' +
        'body:not(:has(#target-panel-hud:not([style*="display: none"]))){--lm-ph-tg:4px}' +
        'body:not(:has(#lm-event-banner:not([style*="display: none"]))){--lm-ph-tb:0px}' +
        '#target-panel-hud,#target-hud{position:fixed!important;top:var(--lm-ph-t0,24px)!important;bottom:auto!important;left:50%!important;right:auto!important;' +
        'transform:translate(-50%,0) scale(0.75)!important;transform-origin:top center!important}' +
        /* its buttons a thumb's size: 37 px drawn at 0.75 (they were 16 x 11 px on the screen); the
         * hidden ones keep their inline display:none; one row (it wrapped onto the target's name on a narrow screen) */
        '#target-panel-hud{width:max-content!important;white-space:nowrap}' +
        '#target-panel-hud a{display:inline-block;min-width:37px;height:37px;line-height:37px;padding:0 4px!important;text-align:center;vertical-align:top;box-sizing:border-box}' +
        /* the target's name below those buttons (its desktop 20 px top space was the old row) */
        '#target-hud{padding-top:40px!important;padding-bottom:0!important}' +
        /* the Expanding Land event banner below the target HUD (it lay over the buttons) */
        '#lm-event-banner{top:calc(var(--lm-ph-t0,24px) + var(--lm-ph-tg,72px))!important}' +

        /* GPU acceleration for smooth rendering on mobile */
        'canvas,#minimap-hud,#leaderboard-hud,#top5-hud,#stats-hud{will-change:transform}' +

        /* smaller HUD text on mobile */
        '#leaderboard-hud{font-size:85%!important}' +
        '#leaderboard-hud h5{font-size:16px!important}' +
        '#leaderboard-positions{font-size:14px!important}' +
        /* the mass/sector column has the names' size, so its rows stay level with them (at its
         * desktop 17px each row was taller and the column ran far below the names) */
        '#leaderboard-data{font-size:14px!important}#leaderboard-data span{font-size:inherit!important}' +
        /* tighter rows while the leaderboard has to shrink to end above the right-hand controls */
        '#leaderboard-hud.lm-lb-fit #leaderboard-positions,#leaderboard-hud.lm-lb-fit #leaderboard-data{line-height:1.2!important}' +
        '#top5-hud{font-size:85%!important}' +
        '#top5-pos{font-size:13px!important}' +

        /* HUD fade transition */
        '#leaderboard-hud,#top5-hud,#stats-hud,#time-hud{transition:opacity .4s ease}' +

        /* minimap tap-to-expand transition */
        '#minimap-hud{transition:transform .25s ease!important}' +

        /* ── Persistent portrait overlay (blocks gameplay in portrait) ── */
        '#lm-portrait-ov{position:fixed;top:0;left:0;width:100%;height:100%;z-index:200000;' +
        'background:rgba(0,20,40,.92);display:none;align-items:center;justify-content:center;' +
        'flex-direction:column;gap:16px;color:var(--lm-mc,#01d9cc);font:600 18px/1.5 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);' +
        'text-align:center;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}' +
        '#lm-portrait-ov.on{display:flex}' +
        /* where the orientation cannot be locked (iPhone, the expanding.land iframe) the overlay
         * covered the ☰ button too: the left buttons stay above it, so the menu can be opened */
        'body.lm-portrait-on #lm-mc-l{z-index:200001!important}' +
        '#lm-portrait-ov .icon{font-size:60px;animation:lm-rotate 2s ease-in-out infinite}' +
        '@keyframes lm-rotate{0%,100%{transform:rotate(0deg)}50%{transform:rotate(90deg)}}' +

        /* ── helloContainer: fit wider #skins-panel (370-550 px) without clipping or horizontal scrollbar ── */
        '#helloContainer{width:max-content!important;min-width:920px!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch!important}' +
        '.right-container{width:auto!important;min-width:280px!important}' +
        '#overlays{overflow-y:auto!important;-webkit-overflow-scrolling:touch!important}' +

        /* ── Lock HUD elements into fixed positions (prevent displacement) ── */
        '#minimap-hud{position:fixed!important;bottom:4px!important;right:4px!important;' +
        'transform:scale(0.5)!important;transform-origin:bottom right!important;' +
        'pointer-events:none!important}' +
        '#leaderboard-hud{position:fixed!important;top:4px!important;right:4px!important;' +
        'transform:scale(0.75)!important;transform-origin:top right!important;' +
        'pointer-events:none!important}' +
        '#top5-hud{position:fixed!important;top:30px!important;left:4px!important;' +
        'transform:scale(0.75)!important;transform-origin:top left!important;' +
        'pointer-events:none!important}' +
        '#stats-hud{position:fixed!important;left:4px!important;' +
        'transform:scale(0.75)!important;transform-origin:bottom left!important;' +
        'display:none!important}' +
        '#menu-footer{display:none!important}' +
        '#LMPromoLegendFFA,#LMPromo,.modal-backdrop,#leaderboard-menu{display:none!important}' +
        /* replay bar: taller for a thumb and above the buttons (!important beats its inline bottom) */
        '#lm-replay-bar{height:26px!important;bottom:64px!important}' +
        /* windows fit short landscape screens; close crosses big enough for a thumb */
        /* (the dialogs only: module windows with this class scroll inside their own body) */
        /* not the Game Over card: it scrolls inside itself, and a scrolling box around it cut off
         * the death recap shown beside it */
        '.lm-modal-overlay .lm-modal-container{max-height:96vh!important;overflow-y:auto!important}#lm-room-modal{max-height:94vh!important}' +
        '#lm-room-close,.lm-modal-close,#lm-challenges-modal .lm-modal-header>button{min-width:44px!important;min-height:44px!important}' +

        /* ── Compact mobile stats overlay ── */
        '#lm-stats{position:fixed;top:4px;left:4px;z-index:100001;' +
        'font:600 12px/1 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);color:rgba(255,255,255,.85);' +
        'text-shadow:0 1px 3px rgba(0,0,0,.6);pointer-events:auto;' +
        'user-select:none;-webkit-user-select:none;cursor:pointer;' +
        'transition:top .25s ease}' +
        /* the clock at the top centre: it had only a right edge here and the desktop top (below the
         * leaderboard), which on a phone is below the bottom of the screen. A HUD layout that places
         * the clock wins (its rule is more specific). */
        '#time-hud{position:fixed!important;top:4px!important;bottom:auto!important;left:50%!important;right:auto!important;' +
        'transform:translateX(-50%) scale(0.75)!important;transform-origin:top center!important}' +
        '#chat-box,#messages{position:fixed!important;left:4px!important}' +
        /* the chat box (300 px high, 92 px from the bottom) ran off the top of a landscape phone
         * and took every touch on that part of the left side, where the joystick starts: it ends
         * below the top HUD, and while playing taps go through it (it still shows; in the menu
         * it scrolls and its mute links work) */
        '#chat-box{max-height:calc(100vh - 140px)!important}' +
        'body:not(.lm-menu) #chat-box{pointer-events:none!important}' +
        '#message-box{position:fixed!important;left:50%!important;bottom:72px!important;transform:translate(-50%,0)!important}' +
        '#toast-container{position:fixed!important}' +
        /* a chat popup's mute button: on desktop it shows on hover, which a touch never gives
         * (shown here, with a thumb-sized tap area around the icon) */
        '.toast .mute-user{display:block!important;padding:8px;margin:-8px}' +
        /* chat popups sit bottom left, where the left thumb starts the joystick: a thumb landing
         * on one closed it instead of steering. Taps go through them to the game (they still
         * show and time out); their links and buttons (mute) stay tappable. Other popups (a
         * challenge or a notice that opens something) keep their tap. (A browser without :has
         * drops the rule and keeps the old behaviour.) */
        '#toast-container>.toast:has(.message-nick,.command-nick){pointer-events:none!important}' +
        '#toast-container>.toast:has(.message-nick,.command-nick) :is(a,button){pointer-events:auto!important}' +
        /* the other popups (plain notices, which keep their tap) took the touch of a thumb landing
         * on one bottom left to steer: while playing they sit at the top centre below the event banner,
         * one below the other (phoneNotices marks them and gives each its place, --lm-ph-ny); chat
         * popups stay bottom left, and in the menu all do; the theme's popup width (inherit) */
        ':where(body:not(.lm-menu)) #toast-container>.lm-ph-note{position:fixed!important;' +
        'top:calc(var(--lm-ph-t0,24px) + var(--lm-ph-tg,72px) + var(--lm-ph-tb,26px) + 2px + var(--lm-ph-ny,0px))!important;' +
        'bottom:auto!important;left:50%!important;right:auto!important;transform:translateX(-50%)!important;width:inherit!important;margin:0!important}' +
        /* (portrait: below the leaderboard too) */
        '@media (orientation:portrait){:where(body:not(.lm-menu)) #toast-container>.lm-ph-note{' +
        'top:calc(max(140px,calc(var(--lm-ph-t0,24px) + var(--lm-ph-tg,72px) + var(--lm-ph-tb,26px) + 2px)) + var(--lm-ph-ny,0px))!important}}' +
        /* User Scripts window switches ("Runs at start"): the menu is drawn at about 0.6
         * on a phone, which made them 11 px; larger here, so they stay a thumb's size on the screen */
        'label.lm-us-tg{min-height:52px!important}label.lm-us-tg input{width:32px!important;height:32px!important}' +
        /* Compact adaptive Multibox switcher & direct selector */
        '#lm-mb-mobile{position:fixed;z-index:100000;width:48px;height:48px;padding:0;display:grid;place-items:center;box-sizing:border-box;border:0;background:none;cursor:pointer;pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;transform-origin:center center;font-family:var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif)}' +
        '#lm-mb-mobile[hidden],#lm-mb-mobile-picker[hidden],#lm-mb-mobile-picker>button[hidden]{display:none!important}' +
        '#lm-mb-mobile .lm-mb-mobile-face{display:grid;place-items:center;width:32px;height:32px;box-sizing:border-box;border-radius:50%;border:1.5px solid var(--lm-mb-slot,#01d9cc);background:rgba(0,36,62,.62);background:color-mix(in srgb,var(--lm-pc,#00243e) 62%,transparent);color:var(--lm-mb-slot,#01d9cc);font-size:13px;font-weight:700;line-height:1;pointer-events:none;position:relative;transition:transform .1s,background .15s}' +
        '#lm-mb-mobile.p .lm-mb-mobile-face{transform:scale(.9);background:var(--lm-pc,#00243e)}' +
        '#lm-mb-mobile[data-pending]:not([data-pending=""]) .lm-mb-mobile-face{border-style:dashed}' +
        '#lm-mb-mobile[data-pending]:not([data-pending=""]) .lm-mb-mobile-face::after{content:"";position:absolute;width:7px;height:7px;right:-1px;top:-1px;border-radius:50%;background:#efc65a;border:1px solid var(--lm-pc,#00243e)}' +
        '.lm-ed-slot #lm-mb-mobile{position:relative!important;left:auto!important;top:auto!important}' +
        '#lm-mb-mobile-picker{position:fixed;z-index:100001;display:grid;gap:8px;padding:6px;box-sizing:border-box;background:rgba(0,36,62,.95);background:color-mix(in srgb,var(--lm-pc,#00243e) 95%,transparent);border:1px solid var(--lm-mc,#01d9cc);border-radius:9px;pointer-events:auto;touch-action:none}' +
        '.lm-mb-mobile-chip{position:relative;width:44px;height:44px;padding:0;display:grid;place-items:center;border:1.5px solid var(--lm-mb-slot,#01d9cc);border-radius:7px;background:rgba(255,255,255,.06);color:var(--lm-mb-slot,#01d9cc);font:700 13px/1 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);touch-action:none;-webkit-user-select:none;user-select:none}' +
        '.lm-mb-mobile-chip.sel{box-shadow:inset 0 0 0 2px var(--lm-mb-slot,#01d9cc);background:rgba(255,255,255,.14)}' +
        '.lm-mb-mobile-chip.pend{border-style:dashed}' +
        '.lm-mb-mobile-chip.pick{background:rgba(255,255,255,.24)}' +
        '.lm-mb-mobile-chip[data-state=dead],.lm-mb-mobile-chip[data-state=offline]{opacity:.68}' +
        '.lm-mb-mobile-chip[data-state=offline]:not(.pend){border-style:dotted}' +
        '.lm-mb-mobile-chip::after{content:"";position:absolute;width:5px;height:5px;right:4px;top:4px;border-radius:50%;background:#59d56b}' +
        '.lm-mb-mobile-chip[data-state=dead]::after{background:#f44}' +
        '.lm-mb-mobile-chip[data-state=connecting]::after{background:#fc3}' +
        '.lm-mb-mobile-chip[data-state=offline]::after{background:#888}' +
        '.lm-menu #lm-mb-mobile,.lm-menu #lm-mb-mobile *,.lm-menu #lm-mb-mobile-picker,.lm-menu #lm-mb-mobile-picker *{pointer-events:none!important}' +
        /* Enlarge mobile management roster targets and keep remove/off separated from slot select */
        '#lm-mb-roster .lm-mb-chip{box-sizing:border-box;display:inline-flex;align-items:center;padding:0 6px;gap:4px;min-height:44px;line-height:24px;margin:2px 6px 2px 0}' +
        '#lm-mb-roster .lm-mb-x{box-sizing:border-box;display:inline-grid;place-items:center;padding:0;margin-left:4px;min-width:44px;min-height:44px;text-align:center}' +
        '#lm-mb-roster .lm-mb-add{min-width:44px;justify-content:center}' +
        '#lm-mb-roster .lm-mb-grip{padding:4px 8px 4px 2px;font-size:16px}';

    document.head.appendChild(css);

    /* ═══════════════════════════════════════════════════════════
     *  INIT
     * ═══════════════════════════════════════════════════════════ */
    var readyTimer = setInterval(function () {
        if (!document.getElementById('canvas')) return;
        clearInterval(readyTimer);
        boot(); /* Boot immediately — canvas is ready */
    }, 250);

    function boot() {
        var canvas = document.getElementById('canvas');
        if (!canvas) return;

        /* ── Lock down browser zoom ── */
        // Force viewport meta (iOS 10+ ignores user-scalable=no, so we also use gesturestart)
        var vp = document.querySelector('meta[name="viewport"]');
        if (vp) {
            vp.setAttribute('content',
                'width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no');
        }
        // Safari/iOS: prevent native pinch-zoom gesture

        /* ── #helloContainer size and place: the core's menu layout (window.lmMenuFit) owns them.
         * This file had its own fit here (740 px base width, centre origin, its own max-height
         * and a 4 s timer) that undid the core's layout every few seconds; the core refits on
         * resize, orientation, visualViewport and menu size changes, and keeps the layout while
         * the phone keyboard is open for a field in the menu. ── */
        window._lm_fitHC = function () { if (typeof window.lmMenuFit === 'function') window.lmMenuFit(); };
        window._lm_fitHC();
        /* ── Plain notices at the top centre while playing (the stylesheet's .lm-ph-note): each popup
         * without a chat nick (the marker the chat popups' tap rule uses) gets the class and its place
         * in the column below the ones above it (--lm-ph-ny). A HUD layout that places the popups
         * (#lm-hud-layout) keeps them all where it puts them: no popup is marked then. ── */
        (function phoneNotices() {
            var box = /** @type {HTMLElement | null} */ ((null) as HTMLElement | null), obs = /** @type {MutationObserver | null} */ ((null) as MutationObserver | null);
            /* a marked notice that grows or shrinks without a child change (a late image or font, a
             * style) moves the ones below it: a ResizeObserver on each marked notice (its callback
             * comes once per frame, with every notice that changed); a notice that is no longer
             * marked or no longer in the container is let go */
            var ro = typeof ResizeObserver === 'function' ? new ResizeObserver(function () { lmPhNotesPlace(); }) : null;
            var sized = /** @type {HTMLElement[]} */ (([]) as HTMLElement[]);
            function lmPhNotesPlace() {
                var c = document.getElementById('toast-container');
                var hl = document.getElementById('lm-hud-layout');
                var laid = !!hl && /#toast-container\{[^}]*position:fixed/.test(hl.textContent || '');
                var y = 0, marked = /** @type {HTMLElement[]} */ (([]) as HTMLElement[]);
                for (var i = 0; c && i < c.children.length; i++) {
                    var t = /** @type {HTMLElement} */ ((c.children[i]) as HTMLElement);
                    var note = !laid && !t.querySelector('.message-nick,.command-nick');
                    t.classList.toggle('lm-ph-note', note);
                    if (note) { t.style.setProperty('--lm-ph-ny', y + 'px'); y += t.offsetHeight + 6; marked.push(t); }
                }
                if (!ro) return;
                for (var j = 0; j < sized.length; j++) if (marked.indexOf(sized[j]) < 0) ro.unobserve(sized[j]);
                for (var k = 0; k < marked.length; k++) if (sized.indexOf(marked[k]) < 0) ro.observe(marked[k]);
                sized = marked;
            }
            /* toastr makes the container with the first popup and removes it with the last */
            function lmPhNotesWatch() {
                var c = document.getElementById('toast-container');
                if (c === box) return;
                box = c;
                if (obs) obs.disconnect();
                obs = null;
                if (c) { obs = new MutationObserver(lmPhNotesPlace); obs.observe(c, { childList: true, subtree: true }); }
                lmPhNotesPlace(); /* without a container: lets the notices of the old one go */
            }
            /* a HUD layout (#lm-hud-layout, hudeditor.js writeStyle, which has no event) added, changed
             * or removed while notices are up (an editor drag, LMHudEditor.refresh from the chat scale):
             * the notices are marked or let go at once (they waited for the next popup or resize) */
            var layout = /** @type {HTMLElement | null} */ ((null) as HTMLElement | null), layoutObs = new MutationObserver(lmPhNotesPlace);
            function lmPhNotesLayout() {
                var hl = document.getElementById('lm-hud-layout');
                if (hl === layout) return;
                layout = hl;
                layoutObs.disconnect();
                if (hl) layoutObs.observe(hl, { childList: true, characterData: true, subtree: true });
                lmPhNotesPlace();
            }
            new MutationObserver(lmPhNotesWatch).observe(document.body, { childList: true });
            new MutationObserver(lmPhNotesLayout).observe(document.head || document.documentElement, { childList: true });
            window.addEventListener('resize', lmPhNotesPlace);
            lmPhNotesLayout();
            lmPhNotesWatch();
        })();
        /* ── Phone visuals: a fainter grid and smaller food than the theme says. The core calls
         * window._lmPhoneVis(true) right before it draws a frame and (false) right after it, so the
         * theme keeps the player's own values: this wrote the reduced ones into the theme itself, so a
         * save or a Theme Workshop preview / Revert kept them (and each load reduced
         * them again), and the player's "Sectors background" setting was turned off. ── */
        (function phoneVisuals() {
            /* inGrid / grid: the theme's gridColor (a colour text); outGrid: its fainter colour */
            var inGrid = /** @type {string | null} */ ((null) as string | null), outGrid = /** @type {string | null} */ ((null) as string | null), keep = false, grid = /** @type {string | null} */ ((null) as string | null), food = 0;
            /** the player's grid colour at 0.3 of its opacity (a hex colour: 0.15, as before)
             * @param {string | null} gc @returns {string} */
            function fainter(gc: string | null): string {
                gc = String(gc || '');
                var m = /^rgba?\(([^)]*)\)$/i.exec(gc.trim());
                if (m) {
                    var p = m[1].split(',');
                    /* no alpha: parseFloat(1) is 1 (the cast below) */
                    if (p.length >= 3) return 'rgba(' + p[0].trim() + ',' + p[1].trim() + ',' + p[2].trim() + ',' + (parseFloat(/** @type {string} */ ((p[3] || 1) as string)) * 0.3).toFixed(2) + ')';
                }
                var h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(gc.trim());
                if (h) {
                    var x = h[1].length === 3 ? h[1].replace(/(.)/g, '$1$1') : h[1];
                    return 'rgba(' + parseInt(x.slice(0, 2), 16) + ',' + parseInt(x.slice(2, 4), 16) + ',' + parseInt(x.slice(4, 6), 16) + ',0.15)';
                }
                return 'rgba(0,36,62,.15)';
            }
            window._lmPhoneVis = /** @param {boolean} on */ function (on: boolean) {
                if (typeof defaultSettings === 'undefined' || !defaultSettings) return;
                /* a frame that threw before its end: the player's values back first */
                if (keep) { defaultSettings.gridColor = grid; defaultSettings.foodSize = food; keep = false; }
                if (!on) return;
                grid = defaultSettings.gridColor; food = defaultSettings.foodSize; keep = true;
                if (grid !== inGrid) { inGrid = grid; outGrid = fainter(grid); }
                defaultSettings.gridColor = outGrid;
                /* 60 % of the food size (at least 1; 0 stays 0) */
                if (food > 0) defaultSettings.foodSize = Math.max(1, Math.round(food * 0.6));
            };
        })();

        /* ═══════════════════════════════════════════════════════
         *  MOBILE INPUT FIX — disable autocomplete on ALL inputs/textareas
         *  Prevents browser from suggesting passwords/cards/GPS on mobile.
         *  Does NOT set readonly — inputs stay fully clickable and pasteable.
         *  Only runs on mobile (this file is gated by touch check).
         * ═══════════════════════════════════════════════════════ */
        (function mobileInputFix() {
            /** @param {Element & { _lmFixed?: boolean }} el */
            function fixInput(el: Element & { _lmFixed?: boolean }) {
                if (!el || el._lmFixed) return;
                el._lmFixed = true;
                /* Android Autofill Framework ignores autocomplete="off".
                 * Using "one-time-code" tricks it into suppressing all
                 * autofill suggestions (passwords, cards, GPS). Paste still works. */
                el.setAttribute('autocomplete', 'one-time-code');
                el.setAttribute('autocorrect', 'off');
                el.setAttribute('autocapitalize', 'off');
                el.setAttribute('spellcheck', 'false');
                /* Suppress third-party password managers */
                el.setAttribute('data-lpignore', 'true');      /* LastPass */
                el.setAttribute('data-1p-ignore', '');          /* 1Password */
                el.setAttribute('data-form-type', 'other');     /* Dashlane */
            }

            function scanAll() {
                var inputs = document.querySelectorAll('input, textarea');
                for (var i = 0; i < inputs.length; i++) fixInput(inputs[i]);
            }

            /* Remove autofocus from nick input so keyboard doesn't open on load */
            var nickInput = document.getElementById('nick');
            if (nickInput) { nickInput.removeAttribute('autofocus'); nickInput.blur(); }

            /* Scan now + re-scan for dynamically created inputs */
            scanAll();
            /* MutationObserver already re-scans on DOM changes — no extra delays needed */

            /* MutationObserver for inputs created after DOM ready (e.g. #skin by ogario) */
            var obs = new MutationObserver(function () { scanAll(); });
            obs.observe(document.body, { childList: true, subtree: true });
            /* stop observing after 30s to save resources */
            setTimeout(function () { obs.disconnect(); }, 30000);
        })();

        document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });
        document.addEventListener('gesturechange', function (e) { e.preventDefault(); }, { passive: false });
        document.addEventListener('gestureend', function (e) { e.preventDefault(); }, { passive: false });

        /* (HiDPI canvas requires changes to ogario.v4.js resizeCanvas — cannot be patched externally) */

        /* ── Fullscreen + Landscape helper ──
         * Works in browser; gracefully degrades in Google Play WebView/TWA
         * where fullscreen/orientation are handled by AndroidManifest instead */
        function goFullscreenLandscape() {
            try {
                /* the prefixed calls of older WebKit and IE */
                var el = /** @type {HTMLElement & { webkitRequestFullscreen?: () => Promise<void>, msRequestFullscreen?: () => Promise<void> }} */ ((document.documentElement) as HTMLElement & { webkitRequestFullscreen?: () => Promise<void>, msRequestFullscreen?: () => Promise<void> });
                var rfs = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
                if (rfs && !document.fullscreenElement && !document.webkitFullscreenElement) {
                    rfs.call(el).then(function () {
                        /* lock() is missing from the DOM types (not every browser has it: the try) */
                        try { /** @type {ScreenOrientation & { lock(o: string): Promise<void> }} */ ((screen.orientation) as ScreenOrientation & { lock(o: string): Promise<void> }).lock('landscape').catch(function () { }); } catch (e) { }
                    }).catch(function () { });
                }
            } catch (e) { }
        }

        /* ── Auto-fullscreen on Play button tap ── */
        (function hookPlayButtons() {
            /** @param {Element & { _lmHooked?: boolean }} btn */
            function hook(btn: Element & { _lmHooked?: boolean }) {
                if (!btn || btn._lmHooked) return;
                btn._lmHooked = true;
                btn.addEventListener('click', function () {
                    goFullscreenLandscape();
                }, { passive: true });
                btn.addEventListener('touchstart', function () {
                    goFullscreenLandscape();
                }, { passive: true });
            }
            function scan() {
                // Hook all Play-type buttons
                var selectors = ['.btn-play', '.btn-play-guest', '.btn-login-play',
                    '#btn-play', '#btn-play-guest', '#btn-login-play'];
                selectors.forEach(function (s) {
                    var btns = document.querySelectorAll(s);
                    for (var i = 0; i < btns.length; i++) hook(btns[i]);
                });
            }
            scan();
            /* MutationObserver handles late-loading buttons */
            /* Play buttons rebuilt after the first 30 s were never hooked. Keep watching, but only
             * the menu (#helloContainer), not every DOM change on the page. */
            var _btnObs = new MutationObserver(function() { scan(); });
            var _btnRoot = document.getElementById('helloContainer');
            _btnObs.observe(_btnRoot || document.body, { childList: true, subtree: true });
            if (!_btnRoot) setTimeout(function() { _btnObs.disconnect(); }, 30000);
        })();

        /* ── Persistent portrait overlay (replaces one-time toast) ── */
        var portOv = mk('div'); portOv.id = 'lm-portrait-ov';
        portOv.innerHTML = '<div class="icon">📱</div>' +
            '<span data-i18n-html="misc.mobile.rotate">' + T('misc.mobile.rotate') + '</span>' +
            '<div style="font-size:13px;opacity:.6;margin-top:8px">' + tx('misc.mobile.landscape') + '</div>';
        document.body.appendChild(portOv);

        function checkOrientation() {
            var isPortrait = window.innerHeight > window.innerWidth;
            var isPlaying = !isMenuVisible();
            /* tablets (short side 768 px or more) can play in portrait: no "rotate" overlay */
            var isTablet = Math.min(window.innerWidth, window.innerHeight) >= 768;
            var on = isPortrait && isPlaying && !isTablet;
            portOv.classList.toggle('on', on);
            document.body.classList.toggle('lm-portrait-on', on);
        }
        window.addEventListener('resize', checkOrientation);
        window.addEventListener('orientationchange', function () { requestAnimationFrame(checkOrientation); });
        /* No recurring fallback needed — resize + orientationchange events cover it */


        /* ═══════════════════════════════════════════════════════
         *  DOM — Game-controller layout
         *
         *  LEFT  (#lm-mc-l) — utilities:  ☰ 💬  /  🤖 ⏸
         *  RIGHT (#lm-mc-r) — actions:    [2×][16×] / ⚔ / ⬤
         *
         *  Left thumb  = joystick (canvas touch)
         *  Right thumb = combat actions (split / feed)
         * ═══════════════════════════════════════════════════════ */

        /* ═══════════════════════════════════════════════════════
         *  USER PREFERENCES (localStorage)
         * ═══════════════════════════════════════════════════════ */
        var PREF_KEY = 'lm-mobile-prefs';
        /** @type {LmMobilePrefs} */
        var prefs: LmMobilePrefs = { jsSensitivity: 300, btnOpacity: 0.65, btnScale: 1.0, hudFade: 0.35, targetMode: false, swipeSplit: false, muteVibration: false, tapHaptic: false, quickCmds: false, mbVisibility: 'auto', mbMode: 'auto', stopOnRelease: false, pingBtn: false, fixedJoystick: false, lbCompact: false, jsResponseCurve: 'linear', zoomBtns: false, freeSpecBtn: false, jsSize: 1, jsOpacity: 1, respawnBtn: false };
        /* removed option (a saved value is skipped): the joystick dead zone (always 8 px) */
        /* the built-in values; readPrefs() starts from them, so a key missing in storage (a
         * removed or older store) falls back to its default */
        var PREF_DEFAULTS = JSON.parse(JSON.stringify(prefs));
        /* reads lm-mobile-prefs into the same prefs object (the host API hands it out) */
        function readPrefs() {
            for (var dk in PREF_DEFAULTS) if (Object.prototype.hasOwnProperty.call(PREF_DEFAULTS, dk)) prefs[dk] = PREF_DEFAULTS[dk];
            try {
                /* nothing saved: JSON.parse(null) is null (the cast) */
                var saved = JSON.parse(/** @type {string} */ ((localStorage.getItem(PREF_KEY)) as string));
                if (saved) {
                    /* numbers within their slider's range (a settings import can bring these too):
                     * a string or NaN here broke the button layout */
                    var num = /** @param {unknown} v @param {number} min @param {number} max @param {number} def @returns {number} */ function (v: unknown, min: number, max: number, def: number): number {
                        v = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
                        return typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
                    };
                    if (saved.jsSensitivity !== undefined) prefs.jsSensitivity = num(saved.jsSensitivity, 100, 600, prefs.jsSensitivity);
                    if (saved.btnOpacity !== undefined) prefs.btnOpacity = num(saved.btnOpacity, 0.2, 1, prefs.btnOpacity);
                    if (saved.btnScale !== undefined) prefs.btnScale = num(saved.btnScale, 0.5, 1.5, prefs.btnScale);
                    if (saved.hudFade !== undefined) prefs.hudFade = num(saved.hudFade, 0, 1, prefs.hudFade);
                    if (saved.targetMode !== undefined) prefs.targetMode = !!saved.targetMode;
                    if (saved.swipeSplit !== undefined) prefs.swipeSplit = !!saved.swipeSplit;
                    if (saved.muteVibration !== undefined) prefs.muteVibration = !!saved.muteVibration;
                    if (saved.tapHaptic !== undefined) prefs.tapHaptic = !!saved.tapHaptic;
                    if (saved.quickCmds !== undefined) prefs.quickCmds = !!saved.quickCmds;
                    if (typeof saved.mbVisibility === 'string' && /^(auto|always|hidden)$/.test(saved.mbVisibility)) prefs.mbVisibility = saved.mbVisibility;
                    else if (typeof saved.mbButton === 'boolean') prefs.mbVisibility = saved.mbButton ? 'always' : 'hidden';
                    if (typeof saved.mbMode === 'string' && /^(auto|instant|hold)$/.test(saved.mbMode)) prefs.mbMode = saved.mbMode;
                    if (saved.stopOnRelease !== undefined) prefs.stopOnRelease = !!saved.stopOnRelease;
                    if (saved.pingBtn !== undefined) prefs.pingBtn = !!saved.pingBtn;
                    if (saved.fixedJoystick !== undefined) prefs.fixedJoystick = !!saved.fixedJoystick;
                    if (saved.lbCompact !== undefined) prefs.lbCompact = !!saved.lbCompact;
                    if (saved.jsResponseCurve !== undefined && /^(linear|ease|aggressive)$/.test(saved.jsResponseCurve)) prefs.jsResponseCurve = saved.jsResponseCurve;
                    if (saved.jsSize !== undefined) prefs.jsSize = num(saved.jsSize, 0.5, 2, prefs.jsSize);
                    if (saved.jsOpacity !== undefined) prefs.jsOpacity = num(saved.jsOpacity, 0.2, 1, prefs.jsOpacity);
                    if (saved.respawnBtn !== undefined) prefs.respawnBtn = !!saved.respawnBtn;
                    if (saved.zoomBtns !== undefined) prefs.zoomBtns = !!saved.zoomBtns;
                    if (saved.freeSpecBtn !== undefined) prefs.freeSpecBtn = !!saved.freeSpecBtn;
                }
            } catch (e) { }
        }
        readPrefs();
        function savePrefs() {
            try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { }
        }

        /* ── LEFT side: ☰ menu + hidden drawer ── */
        var rootL = /** @type {LmMobileGroup} */ ((mk('div')) as LmMobileGroup); rootL.id = 'lm-mc-l';
        document.body.appendChild(rootL);

        /* drawer: secondary buttons (hidden by default, opens right) */
        var drawer = mk('div'); drawer.id = 'lm-drawer';

        /** @param {string} label */
        function mkd(label: string) {
            var b = mk('div'); b.className = 'lm-d lm-b';
            b.textContent = label;
            return b;
        }
        var bChat = mkd('💬');
        var bAI = mkd('►');
        var bPaus = mkd('❚❚');
        /* wave button: sends an ordinary team wave (the hand-wave, type 4) */
        var bWave = mkd('👋');
        bWave.classList.add('lm-nomenu');
        
        drawer.appendChild(bAI);
        drawer.appendChild(bPaus);
        /* replay seek: shown only while a replay plays (see syncAiPause) */
        var bRwd = mkd('\u23EA'), bFwd = mkd('\u23E9');
        bRwd.style.display = 'none'; bFwd.style.display = 'none';
        drawer.appendChild(bRwd);
        drawer.appendChild(bFwd);
        drawer.appendChild(bChat);
        drawer.appendChild(bWave);

        /* ☰ menu button: leftmost, always visible, toggles helloContainer */
        var bMenu = mkb('☰', null, true);
        rootL.appendChild(bMenu);
        rootL.appendChild(drawer);

        /* ── Settings panel: inside drawer (no fixed position) ── */
        var sp = mk('div'); sp.id = 'lm-sp';
        sp.innerHTML =
            '<label>' + tx('misc.mobile.joystick', 'lm-t') + ' <span id="lm-js-v">' + prefs.jsSensitivity + '</span></label>' +
            '<input type="range" id="lm-js" min="100" max="600" step="25" value="' + prefs.jsSensitivity + '">' +
            '<label>' + tx('misc.mobile.opacity', 'lm-t') + ' <span id="lm-op-v">' + Math.round(prefs.btnOpacity * 100) + '%</span></label>' +
            '<input type="range" id="lm-op" min="20" max="100" step="5" value="' + Math.round(prefs.btnOpacity * 100) + '">' +
            '<label>' + tx('misc.mobile.btnSize', 'lm-t') + ' <span id="lm-bs-v">' + Math.round(prefs.btnScale * 100) + '%</span></label>' +
            '<input type="range" id="lm-bs" min="50" max="150" step="5" value="' + Math.round(prefs.btnScale * 100) + '">' +
            '<label>' + tx('misc.mobile.hudFade', 'lm-t') + ' <span id="lm-hf-v">' + Math.round(prefs.hudFade * 100) + '%</span></label>' +
            '<input type="range" id="lm-hf" min="10" max="80" step="5" value="' + Math.round(prefs.hudFade * 100) + '">' +
            '<label><input type="checkbox" id="lm-sw"' + (prefs.swipeSplit ? ' checked' : '') + '> ' + tx('misc.mobile.flickSplit', 'lm-t') + '</label>' +
            '<label><input type="checkbox" id="lm-novib"' + (prefs.muteVibration ? ' checked' : '') + '> ' + tx('misc.mobile.noVibration', 'lm-t') + '</label>' +
            '<label><input type="checkbox" id="lm-stoprel"' + (prefs.stopOnRelease ? ' checked' : '') + '> ' + tx('misc.mobile.stopRelease', 'lm-t') + '</label>' +
            '<label><input type="checkbox" id="lm-taphap"' + (prefs.tapHaptic ? ' checked' : '') + '> ' + tx('misc.mobile.tapHaptic', 'lm-t') + '</label>' +
            '<label><input type="checkbox" id="lm-qcmd"' + (prefs.quickCmds ? ' checked' : '') + '> ' + tx('misc.mobile.quickChat', 'lm-t') + '</label>' +
            '<label>' + tx('misc.mobile.mbVisibility', 'lm-t') + ' <select id="lm-mbvis">' +
                '<option value="auto"' + (prefs.mbVisibility === 'auto' ? ' selected' : '') + '>' + T('misc.mobile.mbVisAuto') + '</option>' +
                '<option value="always"' + (prefs.mbVisibility === 'always' ? ' selected' : '') + '>' + T('misc.mobile.mbVisAlways') + '</option>' +
                '<option value="hidden"' + (prefs.mbVisibility === 'hidden' ? ' selected' : '') + '>' + T('misc.mobile.mbVisHidden') + '</option>' +
            '</select></label>' +
            '<label>' + tx('misc.mobile.mbMode', 'lm-t') + ' <select id="lm-mbmode">' +
                '<option value="auto"' + (prefs.mbMode === 'auto' ? ' selected' : '') + '>' + T('misc.mobile.mbModeAuto') + '</option>' +
                '<option value="instant"' + (prefs.mbMode === 'instant' ? ' selected' : '') + '>' + T('misc.mobile.mbModeInstant') + '</option>' +
                '<option value="hold"' + (prefs.mbMode === 'hold' ? ' selected' : '') + '>' + T('misc.mobile.mbModeHold') + '</option>' +
            '</select></label>' +
            '<button type="button" id="lm-mb-manage">' + tx('misc.mobile.mbManageEnable') + '</button>' +
            '<label><input type="checkbox" id="lm-pingbtn"' + (prefs.pingBtn ? ' checked' : '') + '> ' + tx('misc.mobile.pingButton', 'lm-t') + '</label>' +
            '<label><input type="checkbox" id="lm-tdir"' + (prefs.targetMode ? ' checked' : '') + '> ' + tx('misc.mobile.touchDir', 'lm-t') + '</label>' +
            '<label><input type="checkbox" id="lm-fixjs"' + (prefs.fixedJoystick ? ' checked' : '') + '> ' + tx('misc.mobile.fixedJoystick', 'lm-t') + '</label>' +
            /* the joystick's drawn size (its knob's travel grows with it) and opacity; 100 % = as before */
            '<label>' + tx('pkg.agm.jsSize', 'lm-t') + ' <span id="lm-jss-v">' + Math.round(prefs.jsSize * 100) + '%</span></label>' +
            '<input type="range" id="lm-jss" min="50" max="200" step="10" value="' + Math.round(prefs.jsSize * 100) + '">' +
            '<label>' + tx('pkg.agm.jsOpacity', 'lm-t') + ' <span id="lm-jso-v">' + Math.round(prefs.jsOpacity * 100) + '%</span></label>' +
            '<input type="range" id="lm-jso" min="20" max="100" step="5" value="' + Math.round(prefs.jsOpacity * 100) + '">' +
            '<label><input type="checkbox" id="lm-lbc"' + (prefs.lbCompact ? ' checked' : '') + '> ' + tx('misc.mobile.lbCompact', 'lm-t') + '</label>' +
            '<label>' + tx('misc.mobile.responseCurve', 'lm-t') + ' <select id="lm-jrc">' +
                '<option value="linear"' + (prefs.jsResponseCurve === 'linear' ? ' selected' : '') + '>' + T('misc.mobile.curveLinear') + '</option>' +
                '<option value="ease"' + (prefs.jsResponseCurve === 'ease' ? ' selected' : '') + '>' + T('misc.mobile.curveEase') + '</option>' +
                '<option value="aggressive"' + (prefs.jsResponseCurve === 'aggressive' ? ' selected' : '') + '>' + T('misc.mobile.curveAggressive') + '</option>' +
            '</select></label>' +
            '<label><input type="checkbox" id="lm-zoombtn"' + (prefs.zoomBtns ? ' checked' : '') + '> ' + tx('misc.mobile.zoomBtns', 'lm-t') + '</label>' +
            '<label><input type="checkbox" id="lm-freespec"' + (prefs.freeSpecBtn ? ' checked' : '') + '> ' + tx('misc.mobile.freeSpec', 'lm-t') + '</label>' +
            '<label><input type="checkbox" id="lm-respbtn"' + (prefs.respawnBtn ? ' checked' : '') + '> ' + tx('pkg.agm.respawnBtn', 'lm-t') + '</label>' +
            /* move, resize, fade or hide each touch control (LMmobile-editor.js, loaded on the first tap) */
            '<button type="button" id="lm-ed-open">' + tx('misc.mobile.editControls') + '</button>';
        drawer.appendChild(sp);

        /* The panel only shows with class "on", and nothing ever added it, so joystick
         * sensitivity, opacity, button size and flick split could not be changed. */
        var bCfg = mkd('⚙');
        bCfg.classList.add('lm-keepmenu');
        drawer.insertBefore(bCfg, sp);
        /* stable insertion point for drawer controls: sp (the settings panel) is never moved
         * by the editor, so inserting before it always works. When the editor moves bCfg to a
         * slot, insertBefore(el, bCfg) would throw — this helper avoids that everywhere. */
        /** @param {Node} el */
        function drawerInsert(el: Node) {
            drawer.insertBefore(el, sp);
        }
        bCfg.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (!sp.classList.contains('on')) mbCancel();
            if (typeof syncMbManageBtn === 'function') syncMbManageBtn();
            sp.classList.toggle('on');
            rootL.style.opacity = leftOpacity();
        }, { passive: false });
        /* the left button group's opacity: the gear panel sits in that group, so while it is open
         * the group stays solid (Opacity, Button size and the fade timers faded the open panel) */
        function leftOpacity() {
            return sp.classList.contains('on') ? '1' : String(prefs.btnOpacity);
        }

        function applyPrefs() {
            rootL.style.opacity = leftOpacity();
            rootR.style.opacity = prefs.btnOpacity;
            smallR.style.opacity = prefs.btnOpacity;
            /* important: the stylesheet locks #lm-mc-l with transform:none!important, which beat a
             * plain inline scale, so Button size never reached the left group */
            rootL.style.setProperty('transform', 'scale(' + prefs.btnScale + ')', 'important');
            rootL.style.transformOrigin = 'bottom left';
            /* the gear panel sits in that group: it keeps its own size, so its texts and sliders
             * stay readable at every button size */
            /* (zoom is missing from the DOM types) */
            /** @type {CSSStyleDeclaration & { zoom: string }} */ ((sp.style) as CSSStyleDeclaration & { zoom: string }).zoom = prefs.btnScale === 1 ? '' : String(1 / prefs.btnScale);
            rootR.style.transform = 'scale(' + prefs.btnScale + ')';
            rootR.style.transformOrigin = 'bottom right';
            smallR.style.transform = 'scale(' + prefs.btnScale + ')';
            smallR.style.transformOrigin = 'bottom right';
            joystickLook();
            layoutRefresh();
            if (typeof syncMbIndicator === 'function') { mbSig = ''; syncMbIndicator(); }
        }
        /* joystick size and opacity (gear panel); at 100 % the stylesheet's own 120 / 50 px and full
         * opacity, as before */
        function joystickLook() {
            var k = prefs.jsSize || 1, o = prefs.jsOpacity;
            JR = 55 * k;
            /** @type {[HTMLElement, number][]} */ (([[jO, 120], [jI, 50]]) as [HTMLElement, number][]).forEach(function (j) {
                var px = k === 1 ? '' : Math.round(j[1] * k) + 'px';
                if (j[0].style.width !== px) { j[0].style.width = px; j[0].style.height = px; }
                var op = o >= 1 ? '' : String(o);
                if (j[0].style.opacity !== op) j[0].style.opacity = op;
            });
        }

        /* slider handlers — M6: save on 'change' (slider release) not every 'input' tick */
        /* (the panel's controls are made by sp.innerHTML above: each cast names the element's kind) */
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-js')) as HTMLInputElement).addEventListener('input', function () {
            prefs.jsSensitivity = parseInt(this.value, 10);
            /** @type {HTMLElement} */ ((sp.querySelector('#lm-js-v')) as HTMLElement).textContent = this.value;
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-js')) as HTMLInputElement).addEventListener('change', function () { savePrefs(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-op')) as HTMLInputElement).addEventListener('input', function () {
            prefs.btnOpacity = parseInt(this.value, 10) / 100;
            /** @type {HTMLElement} */ ((sp.querySelector('#lm-op-v')) as HTMLElement).textContent = this.value + '%';
            applyPrefs();
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-op')) as HTMLInputElement).addEventListener('change', function () { savePrefs(); });
        /** @type {HTMLElement} */ ((sp.querySelector('#lm-ed-open')) as HTMLElement).addEventListener('click', function () { openEditor(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-bs')) as HTMLInputElement).addEventListener('input', function () {
            prefs.btnScale = parseInt(this.value, 10) / 100;
            /** @type {HTMLElement} */ ((sp.querySelector('#lm-bs-v')) as HTMLElement).textContent = this.value + '%';
            applyPrefs();
        });
        /* the left row's room is in screen pixels: refit it for the new size */
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-bs')) as HTMLInputElement).addEventListener('change', function () { savePrefs(); repositionButtons(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-hf')) as HTMLInputElement).addEventListener('input', function () {
            prefs.hudFade = parseInt(this.value, 10) / 100;
            /** @type {HTMLElement} */ ((sp.querySelector('#lm-hf-v')) as HTMLElement).textContent = this.value + '%';
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-hf')) as HTMLInputElement).addEventListener('change', function () { savePrefs(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-sw')) as HTMLInputElement).addEventListener('change', function () {
            prefs.swipeSplit = this.checked;
            savePrefs();
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-novib')) as HTMLInputElement).addEventListener('change', function () { prefs.muteVibration = this.checked; savePrefs(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-stoprel')) as HTMLInputElement).addEventListener('change', function () { prefs.stopOnRelease = this.checked; savePrefs(); });
        /* Direction on touch (like agar.io): the touch point is the cursor, no joystick
         * (prefs.targetMode, also read by the joystick) */
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-tdir')) as HTMLInputElement).addEventListener('change', function () {
            prefs.targetMode = this.checked;
            if (prefs.targetMode) jHide();
            savePrefs();
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-taphap')) as HTMLInputElement).addEventListener('change', function () { prefs.tapHaptic = this.checked; savePrefs(); });
        /* Quick chat: chat commands 1-4 (Hotkeys > command texts) with one tap instead of the
         * keyboard; sent like the desktop command hotkeys (Expanding Land 2 s window included) */
        /** @type {HTMLElement[]} */
        var quickBtns: HTMLElement[] = [];
        function buildQuickCmds() {
            quickBtns.forEach(function (b) { if (b.parentNode) b.parentNode.removeChild(b); });
            quickBtns = [];
            if (!prefs.quickCmds) return;
            for (var qi = 1; qi <= 4; qi++) {
                (function (n) {
                    var b = mkd(String(n));
                    try { if (typeof chatCommand !== 'undefined' && chatCommand['comm' + n]) b.title = String(chatCommand['comm' + n]); } catch (e) { }
                    b.addEventListener('touchstart', function (e) {
                        e.preventDefault(); e.stopPropagation();
                        debounced(function () {
                            if (typeof application !== 'undefined' && application && typeof application.sendCommand === 'function') application.sendCommand(n);
                        }, 'qcmd' + n, 600);
                    }, { passive: false });
                    drawerInsert(b);
                    quickBtns.push(b);
                })(qi);
            }
        }
        buildQuickCmds();
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-qcmd')) as HTMLInputElement).addEventListener('change', function () { prefs.quickCmds = this.checked; savePrefs(); buildQuickCmds(); layoutRefresh(); });
        /** @type {HTMLSelectElement} */ ((sp.querySelector('#lm-mbvis')) as HTMLSelectElement).addEventListener('change', function () {
            prefs.mbVisibility = this.value;
            mbCancel();
            savePrefs();
            buildMbButton();
            layoutRefresh();
            if (typeof repositionButtons === 'function') repositionButtons();
        });
        /** @type {HTMLSelectElement} */ ((sp.querySelector('#lm-mbmode')) as HTMLSelectElement).addEventListener('change', function () {
            prefs.mbMode = this.value;
            mbCancel();
            savePrefs();
            buildMbButton();
            layoutRefresh();
            if (typeof repositionButtons === 'function') repositionButtons();
        });
        /** @type {HTMLButtonElement} */ ((sp.querySelector('#lm-mb-manage')) as HTMLButtonElement).addEventListener('click', function () {
            mbManageAction();
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-pingbtn')) as HTMLInputElement).addEventListener('change', function () { prefs.pingBtn = this.checked; savePrefs(); buildPingButton(); layoutRefresh(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-fixjs')) as HTMLInputElement).addEventListener('change', function () { prefs.fixedJoystick = this.checked; savePrefs(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-jss')) as HTMLInputElement).addEventListener('input', function () {
            prefs.jsSize = parseInt(this.value, 10) / 100;
            /** @type {HTMLElement} */ ((sp.querySelector('#lm-jss-v')) as HTMLElement).textContent = this.value + '%';
            joystickLook();
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-jss')) as HTMLInputElement).addEventListener('change', function () { savePrefs(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-jso')) as HTMLInputElement).addEventListener('input', function () {
            prefs.jsOpacity = parseInt(this.value, 10) / 100;
            /** @type {HTMLElement} */ ((sp.querySelector('#lm-jso-v')) as HTMLElement).textContent = this.value + '%';
            joystickLook();
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-jso')) as HTMLInputElement).addEventListener('change', function () { savePrefs(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-lbc')) as HTMLInputElement).addEventListener('change', function () {
            prefs.lbCompact = this.checked;
            savePrefs();
            applyLbCompact();
        });
        /** @type {HTMLSelectElement} */ ((sp.querySelector('#lm-jrc')) as HTMLSelectElement).addEventListener('change', function () {
            prefs.jsResponseCurve = this.value;
            savePrefs();
        });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-zoombtn')) as HTMLInputElement).addEventListener('change', function () { prefs.zoomBtns = this.checked; savePrefs(); buildZoomButtons(); layoutRefresh(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-freespec')) as HTMLInputElement).addEventListener('change', function () { prefs.freeSpecBtn = this.checked; savePrefs(); buildFreeSpecButton(); layoutRefresh(); });
        /** @type {HTMLInputElement} */ ((sp.querySelector('#lm-respbtn')) as HTMLInputElement).addEventListener('change', function () { prefs.respawnBtn = this.checked; savePrefs(); buildActionButtons(); layoutRefresh(); });

        /* ── RIGHT side: SPLIT + FEED (positioned by JS relative to minimap) ── */
        var rootR = /** @type {LmMobileGroup} */ ((mk('div')) as LmMobileGroup); rootR.id = 'lm-mc-r';
        document.body.appendChild(rootR);

        var bSplit = mkb('⚔', 'misc.mobile.split', false);
        var bFeed = mkb('⬤', 'misc.mobile.feed', false);
        rootR.appendChild(bSplit);
        rootR.appendChild(bFeed);

        /* ── SMALL ROW: 4× + 16× (positioned by JS above minimap) ── */
        var smallR = /** @type {LmMobileGroup} */ ((mk('div')) as LmMobileGroup); smallR.id = 'lm-mc-sm';
        document.body.appendChild(smallR);

        var bDbl = mks('4×');
        var b16 = mks('16×');
        smallR.appendChild(bDbl);
        smallR.appendChild(b16);
        /* ═══════════════════════════════════════════════════════
         *  MULTIBOX — compact adaptive switcher & direct selector
         * ═══════════════════════════════════════════════════════ */
        /** @typedef {{ main: LmConnection | undefined, gen: number }} LmMbSession */
        /** @typedef {{ slot: number, p: LmConnection | LmMbUnit, epoch: number, gen: number }} LmMbSlotSnap */
        /** @typedef {{ id: number, x: number, y: number, token: number, session: LmMbSession, instant: boolean, expanded: boolean, cancelled: boolean, committed: boolean, started: number, eventAt: number, roster: LmMbSlotSnap[] | null }} LmMbGesture */
        /** @typedef {{ id: number, x: number, y: number, session: LmMbSession }} LmMbChipTap */
        /** @typedef {{ session: LmMbSession, seq: number, slot: LmMbSlotSnap | null, life: number, joy: number, legacyUnit: number }} LmMbInputStamp */
        /** @typedef {{ id: number | null, target: boolean, x: number, y: number }} LmMbAim */
        type LmMbSession = { main: LmConnection | undefined, gen: number };
        type LmMbSlotSnap = { slot: number, p: LmConnection | LmMbUnit, epoch: number, gen: number };
        type LmMbGesture = { id: number, x: number, y: number, token: number, session: LmMbSession, instant: boolean, expanded: boolean, cancelled: boolean, committed: boolean, started: number, eventAt: number, roster: LmMbSlotSnap[] | null };
        type LmMbChipTap = { id: number, x: number, y: number, session: LmMbSession };
        type LmMbInputStamp = { session: LmMbSession, seq: number, slot: LmMbSlotSnap | null, life: number, joy: number, legacyUnit: number };
        type LmMbAim = { id: number | null, target: boolean, x: number, y: number };
        var bMb = /** @type {HTMLButtonElement | null} */ ((null) as HTMLButtonElement | null);
        var mbFace = /** @type {HTMLSpanElement | null} */ ((null) as HTMLSpanElement | null);
        var mbPanel = /** @type {HTMLDivElement | null} */ ((null) as HTMLDivElement | null);
        var mbGesture = /** @type {LmMbGesture | null} */ ((null) as LmMbGesture | null);
        var mbChipTap = /** @type {LmMbChipTap | null} */ ((null) as LmMbChipTap | null);
        var mbPanelSession = /** @type {LmMbSession | null} */ ((null) as LmMbSession | null);
        var mbOpen = false;
        var mbHoldT = /** @type {number | null} */ ((null) as number | null);
        var mbToken = 0;
        var mbHits = /** @type {DOMRect[]} */ (([]) as DOMRect[]);
        var mbChoices = /** @type {LmMbSlotSnap[]} */ (([]) as LmMbSlotSnap[]);
        var mbPick = -1;
        var mbSig = '';
        var mbLayoutSig = '';
        var mbAnchorRect = /** @type {{ left: number, top: number, right: number, bottom: number } | null} */ ((null) as { left: number, top: number, right: number, bottom: number } | null);
        var mbPanelRect = /** @type {{ left: number, top: number, right: number, bottom: number } | null} */ ((null) as { left: number, top: number, right: number, bottom: number } | null);
        var mbOpenSoft = /** @type {{ left: number, top: number, right: number, bottom: number }[]} */ (([]) as { left: number, top: number, right: number, bottom: number }[]);
        var mbListen = false;
        var mbOutsideOn = false;
        var MB_HOLD = 300;
        var MB_SLOP2 = 100; /* 10 CSS px radius */

        function mbRegistry() {
            var r = window.lmMbPlayers;
            return r && typeof r.get === 'function' ? r : null;
        }
        /** @returns {number} */
        function mbPlayerNo(): number {
            var reg = window.lmMbPlayers;
            if (reg && typeof reg.activeSlot === 'number' && reg.activeSlot >= 1 && reg.activeSlot <= 6) return reg.activeSlot;
            var n = window.multiboxPlayerEnabled, list = window.spects, k = 1;
            if (!n) return 1;
            var sp = reg && reg.bySource ? reg.bySource.get(n) : null;
            if (sp && sp.slotId >= 2) return sp.slotId;
            for (var i = 0; list && i < list.length; i++) {
                if (!list[i] || !list[i].player) continue;
                k++;
                if (list[i].number === n) return k;
            }
            return 2;
        }
        /** @param {number} slot @returns {LmConnection | LmMbUnit | null} */
        function mbPlayer(slot: number): LmConnection | LmMbUnit | null {
            var r = mbRegistry();
            if (!r || slot < 1 || slot > 6 || slot % 1) return null;
            var p = r.get(slot);
            if (!p) return null;
            if (slot === 1) return p === window.legendmod ? p : null;
            var u = /** @type {LmMbUnit} */ ((p) as LmMbUnit);
            return u.player === true && !u._lmRemoved &&
                (typeof window.lmMbUnitValid !== 'function' || window.lmMbUnitValid(u)) ? u : null;
        }
        /** @returns {number} attached players only (excludes unattached registry reservations) */
        function mbAttachedCount(): number {
            var r = mbRegistry();
            if (r) {
                var n = 0;
                for (var s = 1; s <= 6; s++) if (mbPlayer(s)) n++;
                return n;
            }
            var lm = window.legendmod;
            if (!lm || !lm.multiBoxPlayerExists) return lm ? 1 : 0;
            var list = window.spects, c = 1;
            for (var i = 0; list && i < list.length; i++) if (list[i] && list[i].player === true && !list[i]._lmRemoved) c++;
            return c;
        }
        /** @returns {number} */
        function mbPendingSlot(): number {
            var p = typeof window.lmMbPendingUnit === 'function' ? window.lmMbPendingUnit() : null;
            return p && p.slotId >= 2 && mbPlayer(p.slotId) === p ? p.slotId : 0;
        }
        /** @param {number} s @returns {string} */
        function mbColour(s: number): string {
            var c = typeof window.lmMbSlotColor === 'function' ? window.lmMbSlotColor(s) : '';
            return c || (s === 1 ? '#01d9cc' : '#ffa500');
        }
        /** @param {LmConnection | LmMbUnit} p @returns {'alive' | 'dead' | 'connecting' | 'offline'} */
        function mbStatus(p: LmConnection | LmMbUnit): 'alive' | 'dead' | 'connecting' | 'offline' {
            return typeof window.lmMbStatus === 'function' ? window.lmMbStatus(p, true) : 'offline';
        }
        /** @param {number} slot @param {LmConnection | LmMbUnit} p @returns {number} */
        function mbGen(slot: number, p: LmConnection | LmMbUnit): number {
            return slot === 1 ? (+(/** @type {LmConnection} */ ((p) as LmConnection)._connectSeq || 0)) : (+(/** @type {LmMbUnit} */ ((p) as LmMbUnit).connectionGeneration || 0));
        }
        /** @param {LmConnection | LmMbUnit | null | undefined} p @returns {number} */
        function mbLife(p: LmConnection | LmMbUnit | null | undefined): number {
            return p ? (+(/** @type {LmMbUnit} */ ((p) as LmMbUnit)._lmLife || 0)) : 0;
        }
        /** @returns {LmMbSession} */
        function mbSession(): LmMbSession {
            var m = window.legendmod;
            return { main: m, gen: m && m._connectSeq ? +m._connectSeq : 0 };
        }
        /** @param {LmMbSession | null} k @returns {boolean} */
        function mbSameSession(k: LmMbSession | null): boolean {
            var m = window.legendmod;
            return !!k && m === k.main && (m && m._connectSeq ? +m._connectSeq : 0) === k.gen;
        }
        /** @param {number} slot @returns {LmMbSlotSnap | null} */
        function mbSnapshot(slot: number): LmMbSlotSnap | null {
            var p = mbPlayer(slot);
            if (!p) return null;
            return {
                slot: slot,
                p: p,
                epoch: slot === 1 ? 0 : (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).slotEpoch || 0),
                gen: mbGen(slot, p)
            };
        }
        /** @param {LmMbSlotSnap | null | undefined} k @returns {boolean} */
        function mbSnapshotValid(k: LmMbSlotSnap | null | undefined): boolean {
            if (!k || mbPlayer(k.slot) !== k.p) return false;
            var ep = k.slot === 1 ? 0 : (+/** @type {LmMbUnit} */ ((k.p) as LmMbUnit).slotEpoch || 0);
            return ep === k.epoch && mbGen(k.slot, k.p) === k.gen;
        }
        function mbEditorOpen() {
            return !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('lm-ed-on'));
        }
        function mbPractising() {
            return !!(window.LMPractice && window.LMPractice.on);
        }
        /** @param {unknown} v @returns {boolean} */
        function mbZeroOpacity(v: unknown): boolean {
            return v !== undefined && v !== null && String(v).trim() !== '' && Number(v) === 0;
        }
        /** @param {HTMLElement | null} el @param {boolean} [ignorePointer] @returns {boolean} */
        function mbElVisible(el: HTMLElement | null, ignorePointer?: boolean): boolean {
            if (!el || el.hidden || (el.style && (el.style.visibility === 'hidden' || el.style.display === 'none' ||
                mbZeroOpacity(el.style.opacity) || (!ignorePointer && el.style.pointerEvents === 'none')))) return false;
            if (el.getClientRects && el.getClientRects().length === 0) return false;
            if (typeof getComputedStyle === 'function') {
                try {
                    var cs = getComputedStyle(/** @type {Element} */ ((el) as Element));
                    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' ||
                        mbZeroOpacity(cs.opacity) || (!ignorePointer && cs.pointerEvents === 'none'))) return false;
                } catch (e) { }
            }
            return true;
        }
        function mbTriggerVisible() {
            if (!mbElVisible(bMb)) return false;
            var p = bMb ? bMb.parentNode : null;
            while (p && p !== document.body && p !== document.documentElement) {
                var pel = /** @type {HTMLElement} */ ((p) as HTMLElement);
                if (pel.hidden || (pel.style && (pel.style.display === 'none' || pel.style.visibility === 'hidden' ||
                    mbZeroOpacity(pel.style.opacity)))) return false;
                if (pel.classList && pel.classList.contains('lm-ed-slot') && !mbElVisible(pel, true)) return false;
                p = p.parentNode;
            }
            return true;
        }
        /** @returns {LmMbSlotSnap[]} */
        function mbCaptureRoster(): LmMbSlotSnap[] {
            var out = /** @type {LmMbSlotSnap[]} */ (([]) as LmMbSlotSnap[]);
            for (var s = 1; s <= 6; s++) {
                var k = mbSnapshot(s);
                if (k) out.push(k);
            }
            return out;
        }
        /** @param {LmMbSlotSnap[] | null | undefined} snap @returns {boolean} */
        function mbRosterMatches(snap: LmMbSlotSnap[] | null | undefined): boolean {
            if (!snap) return true;
            var cur = mbCaptureRoster();
            if (cur.length !== snap.length) return false;
            for (var i = 0; i < snap.length; i++) {
                var a = snap[i], b = cur[i];
                if (!b || a.slot !== b.slot || a.p !== b.p || a.epoch !== b.epoch || a.gen !== b.gen) return false;
            }
            return true;
        }
        /** @param {{ left: number, top: number, right: number, bottom: number } | null | undefined} a @param {{ left: number, top: number, right: number, bottom: number } | null | undefined} b @param {number} [tol] @returns {boolean} */
        function mbSameRect(a: { left: number, top: number, right: number, bottom: number } | null | undefined, b: { left: number, top: number, right: number, bottom: number } | null | undefined, tol?: number): boolean {
            if (!a || !b) return false;
            var e = tol || 2;
            return Math.abs(a.left - b.left) <= e && Math.abs(a.top - b.top) <= e &&
                Math.abs(a.right - b.right) <= e && Math.abs(a.bottom - b.bottom) <= e;
        }
        function mbPickerGeometryValid() {
            if (!mbOpen || !bMb || !mbPanel || mbPanel.hidden || !mbCanInteract()) return false;
            if (!mbAnchorRect || !mbPanelRect) return false;
            if (!mbSameRect(bMb.getBoundingClientRect(), mbAnchorRect, 2)) return false;
            var pr = mbPanel.getBoundingClientRect ? mbPanel.getBoundingClientRect() : mbPanelRect;
            if (!pr || !mbSameRect(pr, mbPanelRect, 2)) return false;
            var v = mbViewport();
            if (!mbFits(pr, { left: v.left - 2, top: v.top - 2, right: v.right + 2, bottom: v.bottom + 2 })) return false;
            var H = window._lmMobileHost;
            var obs = mbCollectObstacles(H ? H.controls() : null, true);
            for (var i = 0; i < obs.length; i++) {
                var r = obs[i];
                if (r.hard) {
                    if (mbOverlaps(pr, r, 2)) return false;
                } else if (mbOverlaps(pr, r, 0)) {
                    var allowed = false;
                    for (var j = 0; j < mbOpenSoft.length; j++) {
                        if (mbSameRect(mbOpenSoft[j], r, 2)) { allowed = true; break; }
                    }
                    if (!allowed) return false;
                }
            }
            return true;
        }
        function mbCanInteract() {
            return !!window.application &&
                !document.hidden && !isMenuVisible() && !chatOn && !mbEditorOpen() &&
                !(typeof sp !== 'undefined' && sp && sp.classList && sp.classList.contains('on')) &&
                !replayBarShown() && !window._lmEvReplayOn && !mbPractising() &&
                mbTriggerVisible();
        }
        function mbInstant() {
            return prefs.mbMode === 'instant' || (prefs.mbMode === 'auto' && mbAttachedCount() <= 2);
        }
        function mbNextPlayer() {
            if (!mbCanInteract()) return;
            var app = window.application;
            if (!app) return;
            if (mbAttachedCount() < 2) {
                if (typeof app.mbEnable === 'function') app.mbEnable();
                else if (typeof app.multiboxswap === 'function') app.multiboxswap();
            } else {
                if (typeof app.mbSelectAdjacent === 'function') app.mbSelectAdjacent(1);
                else if (typeof app.multiboxswap === 'function') app.multiboxswap();
            }
            syncMbIndicator();
        }
        /** @param {LmMbSlotSnap | null} k @param {LmMbSession | null} session */
        function mbSelect(k: LmMbSlotSnap | null, session: LmMbSession | null) {
            if (!k || !(k.slot >= 1 && k.slot <= 6) || !mbCanInteract() || !mbSameSession(session) ||
                !mbSnapshotValid(k) || mbStatus(k.p) === 'offline') return;
            var app = window.application;
            if (app && typeof app.mbSelectPlayer === 'function') app.mbSelectPlayer(k.slot);
            syncMbIndicator();
        }
        function mbStopTimer() {
            if (mbHoldT !== null) { clearTimeout(mbHoldT); mbHoldT = null; }
        }
        function mbCloseSelector() {
            mbOpen = false;
            mbToken++;
            mbChipTap = null;
            mbPanelSession = null;
            mbAnchorRect = null;
            mbPanelRect = null;
            mbOpenSoft.length = 0;
            mbHits.length = 0;
            mbChoices.length = 0;
            mbPick = -1;
            if (mbPanel) {
                mbPanel.hidden = true;
                for (var i = 0; i < mbPanel.children.length; i++) mbPanel.children[i].classList.remove('pick');
            }
            if (bMb) bMb.setAttribute('aria-expanded', 'false');
            if (mbOutsideOn) {
                document.removeEventListener('touchstart', mbOutside, true);
                mbOutsideOn = false;
            }
        }
        function mbCancel() {
            mbStopTimer();
            mbGesture = null;
            if (bMb) bMb.classList.remove('p');
            mbCloseSelector();
        }
        /** @param {Event} e */
        function mbConsume(e: Event) {
            if (e.cancelable) e.preventDefault();
            e.stopPropagation();
        }
        /** @param {TouchEvent} e */
        function mbOutside(e: TouchEvent) {
            if (!mbOpen || !mbPanel || !bMb) return;
            var target = /** @type {Node | null} */ ((e.target) as Node | null);
            if (!mbPanel.contains(target) && !bMb.contains(target)) mbCancel();
        }
        /** @param {TouchEvent} e */
        function mbOnStart(e: TouchEvent) {
            mbConsume(e);
            if (!mbCanInteract() || mbGesture || !bMb || e.changedTouches.length !== 1) return;
            if (typeof drawer !== 'undefined' && drawer && bMb.parentNode === drawer && typeof rootL !== 'undefined' && rootL) {
                if (typeof _fadeTimer !== 'undefined' && _fadeTimer) { clearTimeout(_fadeTimer); _fadeTimer = null; }
                if (typeof leftOpacity === 'function') rootL.style.opacity = leftOpacity();
            }
            if (mbOpen) { mbCancel(); return; }
            var t = e.changedTouches[0];
            var tok = ++mbToken;
            var instant = mbInstant();
            /** @type {LmMbGesture} */
            var g: LmMbGesture = {
                id: t.identifier,
                x: t.clientX,
                y: t.clientY,
                token: tok,
                session: mbSession(),
                instant: instant,
                expanded: false,
                cancelled: false,
                committed: false,
                started: typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now(),
                eventAt: typeof e.timeStamp === 'number' && isFinite(e.timeStamp) && e.timeStamp > 0 ? e.timeStamp : -1,
                roster: instant || !mbRegistry() ? null : mbCaptureRoster()
            };
            mbGesture = g;
            bMb.classList.add('p');
            if (g.instant) {
                g.committed = true;
                mbNextPlayer();
                return;
            }
            mbHoldT = setTimeout(function () {
                mbHoldT = null;
                if (mbGesture !== g || g.token !== mbToken || g.cancelled || g.committed ||
                    !mbSameSession(g.session) || !mbCanInteract() || !mbRosterMatches(g.roster)) return;
                g.expanded = mbOpenSelector(g.session);
                if (!g.expanded) g.cancelled = true;
            }, MB_HOLD);
        }
        /** @param {TouchEvent} e */
        function mbOnMove(e: TouchEvent) {
            var g = mbGesture, t = g ? tById(e.changedTouches, g.id) : null;
            if (!g || !t) return;
            mbConsume(e);
            if (g.instant || g.cancelled) return;
            if (g.expanded) { mbSetPick(t.clientX, t.clientY); return; }
            var dx = t.clientX - g.x, dy = t.clientY - g.y;
            if (dx * dx + dy * dy > MB_SLOP2) {
                g.cancelled = true;
                mbStopTimer();
                if (bMb) bMb.classList.remove('p');
            }
        }
        /** @param {TouchEvent} e */
        function mbOnEnd(e: TouchEvent) {
            var g = mbGesture, t = g ? tById(e.changedTouches, g.id) : null;
            if (!g || !t) return;
            mbConsume(e);
            mbStopTimer();
            mbGesture = null;
            if (bMb) bMb.classList.remove('p');
            if (g.cancelled || !mbSameSession(g.session) || !mbCanInteract()) { mbCloseSelector(); return; }
            if (g.committed) return;
            if (g.expanded) {
                if (!mbPickerGeometryValid() || !mbRosterMatches(g.roster)) { mbCloseSelector(); return; }
                var index = mbHitForCommit(t.clientX, t.clientY);
                if (index === -2) { mbCloseSelector(); return; }
                var k = index >= 0 ? mbChoices[index] : null;
                if (k && mbStatus(k.p) !== 'offline') {
                    mbCloseSelector();
                    mbSelect(k, g.session);
                } else if (k) {
                    mbCloseSelector();
                } else if (!bMb || (!mbInside(bMb.getBoundingClientRect(), t.clientX, t.clientY) &&
                    (t.clientX - g.x) * (t.clientX - g.x) + (t.clientY - g.y) * (t.clientY - g.y) > MB_SLOP2)) {
                    mbCloseSelector();
                } else {
                    mbSetPick(-1e6, -1e6);
                }
                return;
            }
            if (!mbRosterMatches(g.roster)) { mbCloseSelector(); return; }
            var dx = t.clientX - g.x, dy = t.clientY - g.y;
            if (dx * dx + dy * dy > MB_SLOP2) return;
            var dt = e && typeof e.timeStamp === 'number' ? e.timeStamp - g.eventAt : NaN;
            var heldFor = g.eventAt >= 0 && isFinite(dt) && dt >= 0
                ? dt
                : ((typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()) - g.started);
            if (heldFor >= MB_HOLD) {
                mbOpenSelector(g.session);
                return;
            }
            mbNextPlayer();
        }
        /** @param {TouchEvent} e */
        function mbOnCancel(e: TouchEvent) {
            if (mbGesture && tById(e.changedTouches, mbGesture.id)) mbCancel();
        }
        /** @param {{ left: number, right: number, top: number, bottom: number }} r @param {number} x @param {number} y */
        function mbInside(r: { left: number, right: number, top: number, bottom: number }, x: number, y: number) {
            return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
        }
        /** @param {number} x @param {number} y @returns {number} */
        function mbHit(x: number, y: number): number {
            for (var i = 0; i < mbHits.length; i++) if (mbInside(mbHits[i], x, y)) return i;
            return -1;
        }
        /** @param {number} x @param {number} y @returns {number}
         * -2 means chip layout changed since opening: cancel rather than reinterpreting stale coordinates. */
        function mbHitForCommit(x: number, y: number): number {
            if (!mbOpen || !mbPanel || mbChoices.length !== mbHits.length) return -2;
            for (var i = 0; i < mbHits.length; i++) {
                var old = mbHits[i], el = /** @type {HTMLElement | undefined} */ ((mbPanel.children[i]) as HTMLElement | undefined);
                if (!el || el.hidden || typeof el.getBoundingClientRect !== 'function') return -2;
                var r = el.getBoundingClientRect();
                if (Math.abs(r.left - old.left) > 0.5 || Math.abs(r.right - old.right) > 0.5 ||
                    Math.abs(r.top - old.top) > 0.5 || Math.abs(r.bottom - old.bottom) > 0.5) return -2;
            }
            return mbHit(x, y);
        }
        /** @param {number} x @param {number} y */
        function mbSetPick(x: number, y: number) {
            var n = mbHit(x, y);
            if (n >= 0 && (!mbChoices[n] || mbStatus(mbChoices[n].p) === 'offline')) n = -1;
            if (n === mbPick || !mbPanel) return;
            var kids = mbPanel.children;
            if (mbPick >= 0 && kids[mbPick]) kids[mbPick].classList.remove('pick');
            mbPick = n;
            if (n >= 0 && kids[n]) kids[n].classList.add('pick');
        }
        /** @param {HTMLElement | null} el @returns {boolean} */
        function mbVisibleRectEl(el: HTMLElement | null): boolean {
            return !!(el && !el.hidden && el.style.visibility !== 'hidden' && el.getClientRects().length);
        }
        /** @param {HTMLElement | null} el @returns {DOMRect | null} */
        function mbVisibleRect(el: HTMLElement | null): DOMRect | null {
            if (!mbVisibleRectEl(el)) return null;
            var r = /** @type {HTMLElement} */ ((el) as HTMLElement).getBoundingClientRect();
            return r.width > 0 && r.height > 0 ? r : null;
        }
        function mbSafeInsets() {
            var sa = { l: 0, t: 0, r: 0, b: 0 };
            try {
                var cs = getComputedStyle(document.documentElement);
                sa.l = parseFloat(cs.getPropertyValue('--lm-sa-l')) || 0;
                sa.t = parseFloat(cs.getPropertyValue('--lm-sa-t')) || 0;
                sa.r = parseFloat(cs.getPropertyValue('--lm-sa-r')) || 0;
                sa.b = parseFloat(cs.getPropertyValue('--lm-sa-b')) || 0;
            } catch (e) { }
            return sa;
        }
        function mbViewport() {
            var v = window.visualViewport;
            var sa = mbSafeInsets();
            var l = v ? v.offsetLeft : 0, t = v ? v.offsetTop : 0;
            var w = v ? v.width : window.innerWidth, h = v ? v.height : window.innerHeight;
            return {
                left: l + Math.max(6, sa.l + 4),
                top: t + Math.max(6, sa.t + 4),
                right: l + w - Math.max(6, sa.r + 4),
                bottom: t + h - Math.max(6, sa.b + 4)
            };
        }
        /** @param {number} x @param {number} y @param {number} w @param {number} h */
        function mbRectAt(x: number, y: number, w: number, h: number) {
            return { left: x, top: y, right: x + w, bottom: y + h };
        }
        /** @param {{ left: number, top: number, right: number, bottom: number }} a @param {{ left: number, top: number, right: number, bottom: number }} v */
        function mbFits(a: { left: number, top: number, right: number, bottom: number }, v: { left: number, top: number, right: number, bottom: number }) {
            return a.left >= v.left && a.top >= v.top && a.right <= v.right && a.bottom <= v.bottom;
        }
        /** @param {{ left: number, top: number, right: number, bottom: number }} a @param {{ left: number, top: number, right: number, bottom: number }} b @param {number} gap */
        function mbOverlaps(a: { left: number, top: number, right: number, bottom: number }, b: { left: number, top: number, right: number, bottom: number }, gap: number) {
            return a.left < b.right + gap && a.right + gap > b.left && a.top < b.bottom + gap && a.bottom + gap > b.top;
        }
        /** @returns {string} */
        function mbOpacity(): string {
            return String(prefs.btnOpacity);
        }
        /** @returns {number} visible circle diameter inside fixed >=48px hitbox */
        function mbFaceSize(): number {
            return Math.max(24, Math.min(48, Math.round(32 * (prefs.btnScale || 1))));
        }
        function mbMakePanel() {
            if (mbPanel) return;
            var p = mk('div');
            p.id = 'lm-mb-mobile-picker';
            p.hidden = true;
            p.setAttribute('role', 'group');
            p.setAttribute('aria-label', T('misc.mobile.mbSelectTitle'));
            p.setAttribute('data-i18n-aria-label', 'misc.mobile.mbSelectTitle');
            document.body.appendChild(p);
            mbPanel = p;
            for (var i = 0; i < 6; i++) {
                var el = /** @type {HTMLButtonElement & { _mbSig?: string }} */ ((mk('button')) as HTMLButtonElement & { _mbSig?: string });
                el.type = 'button';
                el.className = 'lm-mb-mobile-chip';
                el.hidden = true;
                el.addEventListener('touchstart', function (e) {
                    mbConsume(e);
                    if (!mbOpen || mbGesture || mbChipTap || e.changedTouches.length !== 1) return;
                    var t = e.changedTouches[0];
                    mbChipTap = { id: t.identifier, x: t.clientX, y: t.clientY, session: mbPanelSession || mbSession() };
                    mbSetPick(t.clientX, t.clientY);
                }, { passive: false });
                el.addEventListener('touchmove', function (e) {
                    var t = mbChipTap ? tById(e.changedTouches, mbChipTap.id) : null;
                    if (!t) return;
                    mbConsume(e);
                    mbSetPick(t.clientX, t.clientY);
                }, { passive: false });
                el.addEventListener('touchend', function (e) {
                    var ct = mbChipTap, t = ct ? tById(e.changedTouches, ct.id) : null;
                    if (!ct || !t) return;
                    mbConsume(e);
                    mbChipTap = null;
                    mbSetPick(-1e6, -1e6);
                    if (!mbOpen || !mbSameSession(ct.session) || !mbPickerGeometryValid()) {
                        mbCloseSelector();
                        return;
                    }
                    var n = mbHitForCommit(t.clientX, t.clientY);
                    var choice = n >= 0 ? mbChoices[n] : null;
                    mbCloseSelector();
                    if (choice && mbStatus(choice.p) !== 'offline') mbSelect(choice, ct.session);
                }, { passive: false });
                el.addEventListener('touchcancel', function (e) {
                    if (mbChipTap && tById(e.changedTouches, mbChipTap.id)) mbCancel();
                }, { passive: true });
                el.addEventListener('click', function (e) {
                    mbConsume(e);
                    if (e.detail !== 0 || !mbOpen || !mbPanel || !mbPickerGeometryValid()) {
                        if (e.detail === 0 && mbOpen) mbCloseSelector();
                        return;
                    }
                    var n = Array.prototype.indexOf.call(mbPanel.children, this);
                    var k = mbChoices[n], session = mbPanelSession;
                    mbCloseSelector();
                    mbSelect(k, session);
                });
                p.appendChild(el);
            }
            p.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && mbOpen) {
                    mbConsume(e);
                    mbCancel();
                    if (bMb && typeof bMb.focus === 'function') bMb.focus();
                }
            });
        }
        function mbPaintChips() {
            if (!mbOpen || !mbPanel) return;
            var active = mbPlayerNo(), pending = mbPendingSlot();
            for (var i = 0; i < 6; i++) {
                var el = /** @type {HTMLButtonElement & { _mbSig?: string }} */ ((mbPanel.children[i]) as HTMLButtonElement & { _mbSig?: string });
                var k = mbChoices[i];
                if (!k) {
                    if (!el.hidden) { el.hidden = true; el._mbSig = ''; }
                    continue;
                }
                var state = mbStatus(k.p);
                var col = mbColour(k.slot);
                var sel = active === k.slot, pend = pending === k.slot;
                var sig = [k.slot, state, col, sel ? 1 : 0, pend ? 1 : 0].join('|');
                if (el.hidden) el.hidden = false;
                if (el._mbSig === sig) continue;
                el._mbSig = sig;
                var label = 'P' + k.slot;
                if (el.textContent !== label) el.textContent = label;
                el.style.setProperty('--lm-mb-slot', col);
                el.dataset.state = state;
                el.classList.toggle('sel', sel);
                el.classList.toggle('pend', pend);
                el.setAttribute('aria-pressed', String(sel));
                if (state === 'offline') el.setAttribute('aria-disabled', 'true');
                else el.removeAttribute('aria-disabled');
                var stText = T('game1.hud.mb' + state.charAt(0).toUpperCase() + state.slice(1));
                el.setAttribute('aria-label', label + ' ' + stText + (pend ? ', ' + T('misc.mobile.mbPending', [k.slot]) : ''));
            }
        }
        type LmMbObstacle = { left: number; top: number; right: number; bottom: number; hard?: boolean };
        /** @param {{ [k: string]: HTMLElement | null } | null} c @param {boolean} includeHeldJoystick @returns {LmMbObstacle[]} */
        function mbCollectObstacles(c: { [k: string]: HTMLElement | null } | null, includeHeldJoystick: boolean): LmMbObstacle[] {
            /** @type {LmMbObstacle[]} */
            var obstacles: LmMbObstacle[] = [];
            /** @type {HTMLElement[]} */
            var seenHard: HTMLElement[] = [];
            /** @param {HTMLElement | null | undefined} el */
            var addHardEl = function (el: HTMLElement | null | undefined) {
                if (!el || seenHard.indexOf(el) >= 0) return;
                seenHard.push(el);
                var r = mbVisibleRect(el);
                if (r) obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, hard: true });
            };
            if (c) Object.keys(c).forEach(function (id) {
                if (id === 'multibox') return;
                addHardEl(c[id]);
            });
            [typeof bSplit !== 'undefined' ? bSplit : null, typeof bFeed !== 'undefined' ? bFeed : null,
             typeof bDbl !== 'undefined' ? bDbl : null, typeof b16 !== 'undefined' ? b16 : null].forEach(addHardEl);
            ['minimap-hud', 'leaderboard-hud', 'leaderboard-data', 'top5-hud', 'lm-stats', 'lm-mb-roster', 'lm-replay-bar'].forEach(function (id) {
                var el = document.getElementById(id), r = mbVisibleRect(el);
                if (r) obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, hard: false });
                if (el && id === 'minimap-hud') {
                    for (var ci = 0; ci < el.children.length; ci++) {
                        var kd = /** @type {HTMLElement} */ ((el.children[ci]) as HTMLElement);
                        if (!kd.classList.contains('hud')) continue;
                        var kr = mbVisibleRect(kd);
                        if (kr) obstacles.push({ left: kr.left, top: kr.top, right: kr.right, bottom: kr.bottom, hard: false });
                    }
                }
            });
            if (joyZone && isFinite(joyZone.l) && isFinite(joyZone.t) && isFinite(joyZone.r) && isFinite(joyZone.b) &&
                joyZone.r > joyZone.l && joyZone.b > joyZone.t) {
                obstacles.push({ left: joyZone.l, top: joyZone.t, right: joyZone.r, bottom: joyZone.b, hard: true });
            } else if (prefs.fixedJoystick) {
                var fx = window.innerWidth * 0.2, fy = window.innerHeight * 0.7, fr = (JR || 55) + 10;
                obstacles.push({ left: fx - fr, top: fy - fr, right: fx + fr, bottom: fy + fr, hard: true });
            } else if (includeHeldJoystick && typeof jId !== 'undefined' && jId !== null && typeof org !== 'undefined' && org) {
                var jr = (JR || 55) + 10;
                obstacles.push({ left: org.x - jr, top: org.y - jr, right: org.x + jr, bottom: org.y + jr, hard: true });
            }
            return obstacles;
        }
        /** @param {number} cols @param {number} count @param {{ left: number, top: number, right: number, bottom: number }} v @param {{ left: number, top: number, right: number, bottom: number }} a @param {LmMbObstacle[]} obstacles @param {boolean} allowSoftOverlap */
        function mbFindPickerRect(cols: number, count: number, v: { left: number, top: number, right: number, bottom: number }, a: { left: number, top: number, right: number, bottom: number }, obstacles: LmMbObstacle[], allowSoftOverlap: boolean) {
            var rows = Math.max(1, Math.ceil(count / cols));
            var pw = cols * 44 + (cols - 1) * 8 + 14;
            var ph = rows * 44 + (rows - 1) * 8 + 14;
            var g = 8;
            if (pw > v.right - v.left || ph > v.bottom - v.top) return null;
            /** @param {number} x */
            var clampX = function (x: number) { return Math.max(v.left, Math.min(v.right - pw, x)); };
            /** @param {number} y */
            var clampY = function (y: number) { return Math.max(v.top, Math.min(v.bottom - ph, y)); };
            var cx = clampX((a.left + a.right - pw) / 2);
            var cy = clampY((a.top + a.bottom - ph) / 2);
            var cand = [
                mbRectAt(cx, a.top - g - ph, pw, ph),
                mbRectAt(cx, a.bottom + g, pw, ph),
                mbRectAt(clampX(a.right - pw), a.top - g - ph, pw, ph),
                mbRectAt(clampX(a.left), a.top - g - ph, pw, ph),
                mbRectAt(clampX(a.right - pw), a.bottom + g, pw, ph),
                mbRectAt(clampX(a.left), a.bottom + g, pw, ph),
                mbRectAt(a.left - g - pw, cy, pw, ph),
                mbRectAt(a.right + g, cy, pw, ph),
                mbRectAt(clampX(a.left), clampY(a.top - g - ph), pw, ph),
                mbRectAt(clampX(a.left), clampY(a.bottom + g), pw, ph)
            ];
            for (var i = 0; i < cand.length; i++) {
                var q = cand[i];
                if (!mbFits(q, v) || mbOverlaps(q, a, 2)) continue;
                if (obstacles.some(function (r) { return (!allowSoftOverlap || r.hard) && mbOverlaps(q, r, 4); })) continue;
                return q;
            }
            return null;
        }
        /** @returns {boolean} */
        function mbPositionPanel(): boolean {
            if (!mbPanel || !bMb) return false;
            var v = mbViewport(), a = bMb.getBoundingClientRect();
            if (!a || !(a.right > a.left) || !(a.bottom > a.top)) return false;
            var n = mbChoices.length, maxCols = Math.min(3, n);
            var H = window._lmMobileHost, c = H ? H.controls() : null;
            var obstacles = mbCollectObstacles(c, true);
            var chosen = null, chosenCols = maxCols;
            for (var pass = 0; pass < 2 && !chosen; pass++) {
                for (var cols = maxCols; cols >= 1; cols--) {
                    var q = mbFindPickerRect(cols, n, v, a, obstacles, pass === 1);
                    if (q) { chosen = q; chosenCols = cols; break; }
                }
            }
            if (!chosen) return false;
            mbPanel.style.gridTemplateColumns = 'repeat(' + chosenCols + ',44px)';
            mbPanel.style.left = Math.round(chosen.left) + 'px';
            mbPanel.style.top = Math.round(chosen.top) + 'px';
            return true;
        }
        /** @param {LmMbSession} session @returns {boolean} */
        function mbOpenSelector(session: LmMbSession): boolean {
            if (!bMb || !mbCanInteract() || !mbSameSession(session)) return false;
            mbMakePanel();
            if (!mbPanel) return false;
            mbChoices.length = 0;
            for (var s = 1; s <= 6; s++) {
                var k = mbSnapshot(s);
                if (k) mbChoices.push(k);
            }
            if (mbChoices.length < 2) return false;
            mbPanelSession = session;
            mbOpen = true;
            mbPanel.hidden = false;
            mbPaintChips();
            if (!mbPositionPanel()) {
                mbCloseSelector();
                return false;
            }
            mbAnchorRect = bMb.getBoundingClientRect();
            mbPanelRect = mbPanel.getBoundingClientRect ? mbPanel.getBoundingClientRect() : null;
            mbOpenSoft.length = 0;
            if (mbPanelRect) {
                var H0 = window._lmMobileHost;
                var obs0 = mbCollectObstacles(H0 ? H0.controls() : null, true);
                for (var oi = 0; oi < obs0.length; oi++) {
                    if (!obs0[oi].hard && mbOverlaps(mbPanelRect, obs0[oi], 0)) {
                        mbOpenSoft.push({ left: obs0[oi].left, top: obs0[oi].top, right: obs0[oi].right, bottom: obs0[oi].bottom });
                    }
                }
            }
            mbHits.length = 0;
            for (var i = 0; i < mbChoices.length; i++) mbHits.push(mbPanel.children[i].getBoundingClientRect());
            bMb.setAttribute('aria-expanded', 'true');
            if (!mbOutsideOn) {
                document.addEventListener('touchstart', mbOutside, { capture: true, passive: true });
                mbOutsideOn = true;
            }
            return true;
        }
        function mbPlaceTrigger() {
            if (!bMb || bMb.hidden || mbGesture || mbOpen) return;
            var inDrawer = typeof drawer !== 'undefined' && drawer && bMb.parentNode === drawer;
            if (bMb.parentNode !== document.body && !inDrawer) {
                bMb.style.position = 'relative';
                bMb.style.left = '';
                bMb.style.top = '';
                bMb.style.opacity = '';
                if (!mbEditorOpen()) { bMb.style.visibility = ''; bMb.style.pointerEvents = ''; }
                return;
            }
            var v = mbViewport(), w = 48, h = 48, g = 8;
            var H = window._lmMobileHost, c = H ? H.controls() : null;
            var obstacles = mbCollectObstacles(c, false);
            var f = mbVisibleRect(c && c.feed), s = mbVisibleRect(c && c.split);
            var a = f || s, cand = [];
            if (a) {
                cand.push(mbRectAt(a.left - g - w, a.top + (a.height - h) / 2, w, h));
                cand.push(mbRectAt(a.right + g, a.top + (a.height - h) / 2, w, h));
            }
            if (s) {
                cand.push(mbRectAt(s.left - g - w, s.top + (s.height - h) / 2, w, h));
                cand.push(mbRectAt(s.right + g, s.top + (s.height - h) / 2, w, h));
            }
            for (var row = 0; row < 3; row++) {
                for (var col = 0; col < 4; col++) cand.push(mbRectAt(v.right - w - col * (w + g), v.bottom - h - row * (h + g), w, h));
            }
            for (var ui = 0; ui < 4; ui++) cand.push(mbRectAt(v.left + ui * (w + g), v.bottom - h, w, h));
            var chosen = null;
            for (var j = 0; j < cand.length; j++) {
                var q = cand[j];
                if (mbFits(q, v) && !obstacles.some(function (r) { return mbOverlaps(q, r, 6); })) { chosen = q; break; }
            }
            if (chosen) {
                if (inDrawer) {
                    document.body.appendChild(bMb);
                    if (typeof layoutRefresh === 'function') layoutRefresh();
                }
                if (!mbEditorOpen()) { bMb.style.visibility = 'visible'; bMb.style.pointerEvents = ''; }
                bMb.style.position = 'fixed';
                bMb.style.left = Math.round(chosen.left) + 'px';
                bMb.style.top = Math.round(chosen.top) + 'px';
                bMb.style.opacity = mbOpacity();
            } else if (typeof drawerInsert === 'function' && typeof drawer !== 'undefined' && drawer) {
                if (!inDrawer) drawerInsert(bMb);
                bMb.style.position = 'relative';
                bMb.style.left = '';
                bMb.style.top = '';
                bMb.style.opacity = '';
                if (!mbEditorOpen()) { bMb.style.visibility = ''; bMb.style.pointerEvents = ''; }
                if (typeof layoutRefresh === 'function') layoutRefresh();
            } else {
                bMb.style.visibility = 'hidden';
                bMb.style.pointerEvents = 'none';
                bMb.style.opacity = mbOpacity();
            }
        }
        function syncMbManageBtn() {
            var btn = /** @type {HTMLButtonElement | null} */ ((sp.querySelector('#lm-mb-manage')) as HTMLButtonElement | null);
            if (!btn) return;
            var key = mbAttachedCount() >= 2 ? 'misc.mobile.mbManageRoster' : 'misc.mobile.mbManageEnable';
            var txt = T(key);
            if (btn.getAttribute('data-i18n') !== key) btn.setAttribute('data-i18n', key);
            if (btn.textContent !== txt) btn.textContent = txt;
        }
        function mbManageAction() {
            if (typeof mbCancel === 'function') mbCancel();
            sp.classList.remove('on');
            rootL.style.opacity = leftOpacity();
            if (document.hidden ||
                (typeof chatOn !== 'undefined' && chatOn) ||
                (typeof mbEditorOpen === 'function' && mbEditorOpen()) ||
                (typeof replayBarShown === 'function' && replayBarShown()) ||
                window._lmEvReplayOn ||
                (typeof mbPractising === 'function' && mbPractising())) return;
            var app = window.application;
            if (!app) return;
            if (mbAttachedCount() < 2) {
                if (typeof app.mbEnable === 'function') app.mbEnable();
                else if (typeof app.multiboxswap === 'function') app.multiboxswap();
                syncMbIndicator();
                return;
            }
            var statsOff = typeof defaultmapsettings !== 'undefined' && defaultmapsettings.showStats === false;
            var orig = document.getElementById('stats-hud');
            if (!statsOff && orig) {
                var next = orig.style.getPropertyValue('display') !== 'block';
                orig.style.setProperty('display', next ? 'block' : 'none', 'important');
                if (next) orig.style.setProperty('z-index', '100', 'important');
                else orig.style.removeProperty('z-index');
                if (typeof app.displayStats === 'function') app.displayStats();
                return;
            }
            app._lmMbMobileRoster = !app._lmMbMobileRoster;
            if (typeof app._lmMbRosterPaint === 'function') {
                var lm = window.legendmod;
                app._lmMbRosterPaint(app._lmMbMobileRoster && lm && lm.multiBoxPlayerExists && typeof app._lmMbRosterHtml === 'function' ? app._lmMbRosterHtml() : '');
            }
        }
        function syncMbIndicator() {
            if (!bMb || !mbFace) { syncMbManageBtn(); return; }
            var n = mbAttachedCount(), s = mbPlayerNo(), p = mbPendingSlot();
            var col = mbColour(s), label = n > 1 ? 'P' + s : '\u21C4';
            var enabled = prefs.mbVisibility !== 'hidden' && (prefs.mbVisibility === 'always' || n > 1);
            var ed = mbEditorOpen();
            var show = enabled || ed;
            if ((!show || !mbCanInteract()) && (mbGesture || mbOpen)) mbCancel();
            var fs = bMb.parentNode === document.body ? mbFaceSize() : 32;
            var op = bMb.parentNode === document.body ? mbOpacity() : '';
            var inBody = bMb.parentNode === document.body ? 1 : 0;
            var inDrawer = typeof drawer !== 'undefined' && drawer && bMb.parentNode === drawer ? 1 : 0;
            var sig = [label, col, p, show ? 1 : 0, ed ? 1 : 0, fs, op, inBody].join('|');
            var layoutSig = [show ? 1 : 0, ed ? 1 : 0, fs, op, inBody, inDrawer].join('|');
            if (sig !== mbSig) {
                mbSig = sig;
                if (mbFace.textContent !== label) mbFace.textContent = label;
                mbFace.style.width = fs === 32 ? '' : fs + 'px';
                mbFace.style.height = fs === 32 ? '' : fs + 'px';
                bMb.style.setProperty('--lm-mb-slot', col);
                bMb.dataset.pending = p ? String(p) : '';
                bMb.hidden = !show;
                bMb.setAttribute('aria-label', n > 1
                    ? T('misc.mobile.mbControlled', [label]) + (p ? ', ' + T('misc.mobile.mbPending', [p]) : '')
                    : T('misc.mobile.mbEnableAction'));
            }
            if (layoutSig !== mbLayoutSig) {
                mbLayoutSig = layoutSig;
                mbPlaceTrigger();
            }
            if (mbOpen) mbPaintChips();
            var app = window.application;
            if (app && app._lmMbMobileRoster) {
                if (n < 2) {
                    app._lmMbMobileRoster = false;
                    if (typeof app._lmMbRosterPaint === 'function') app._lmMbRosterPaint('');
                } else if (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.showStats === false &&
                    typeof app._lmMbRosterPaint === 'function' && typeof app._lmMbRosterHtml === 'function') {
                    app._lmMbRosterPaint(app._lmMbRosterHtml());
                }
            }
            syncMbManageBtn();
        }
        function mbOnSwap() {
            swStart = null;
            swFiredAt = 0;
            mbStopClear();
            mbRebaseHeldAim();
            syncMbIndicator();
        }
        /** @param {{ active?: boolean }} [e] */
        function mbOnLifecycle(e?: { active?: boolean }) {
            if (mbStopT !== null && e && e.active) mbStopClear();
            if (mbGesture && !mbGesture.committed && !mbGesture.instant &&
                (!mbSameSession(mbGesture.session) || !mbRosterMatches(mbGesture.roster))) {
                mbCancel();
            }
            if (mbOpen) {
                var liveN = 0;
                for (var s = 1; s <= 6; s++) if (mbPlayer(s)) liveN++;
                if (!mbSameSession(mbPanelSession) || mbChoices.some(function (k) { return !mbSnapshotValid(k); }) || liveN !== mbChoices.length) {
                    mbCancel();
                }
            }
            syncMbIndicator();
        }
        function buildMbButton() {
            if (!bMb) {
                bMb = mk('button');
                bMb.type = 'button';
                bMb.id = 'lm-mb-mobile';
                bMb.className = 'lm-mb-mobile-target lm-nomenu';
                bMb.setAttribute('aria-expanded', 'false');
                mbFace = mk('span');
                mbFace.className = 'lm-mb-mobile-face';
                bMb.appendChild(mbFace);
                document.body.appendChild(bMb);
                bMb.addEventListener('touchstart', mbOnStart, { passive: false });
                bMb.addEventListener('touchmove', mbOnMove, { passive: false });
                bMb.addEventListener('touchend', mbOnEnd, { passive: false });
                bMb.addEventListener('touchcancel', mbOnCancel, { passive: true });
                bMb.addEventListener('click', function (e) {
                    mbConsume(e);
                    if (e.detail === 0 && mbCanInteract()) mbNextPlayer();
                });
                bMb.addEventListener('keydown', function (e) {
                    if (!mbCanInteract()) return;
                    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !mbOpen) {
                        mbConsume(e);
                        if (mbOpenSelector(mbSession()) && mbPanel) {
                            for (var fi = 0; fi < mbPanel.children.length; fi++) {
                                var ch = /** @type {HTMLElement} */ ((mbPanel.children[fi]) as HTMLElement);
                                if (mbElVisible(ch) && typeof ch.focus === 'function') { ch.focus(); break; }
                            }
                        }
                    } else if (e.key === 'Escape' && mbOpen) {
                        mbConsume(e);
                        mbCancel();
                    }
                });
            } else {
                mbCancel();
            }
            if (!mbListen && window.LMEvents && typeof window.LMEvents.on === 'function') {
                mbListen = true;
                var E = window.LMEvents;
                E.on('multiboxSwap', mbOnSwap);
                E.on('playerAdded', function (e) { mbOnLifecycle(e); });
                E.on('playerRemoved', function (e) { mbOnLifecycle(e); });
                E.on('playerSpawned', function (e) { mbOnLifecycle(e); });
                E.on('playerDied', function (e) { mbOnLifecycle(e); });
                E.on('playerDisconnected', function (e) { mbOnLifecycle(e); });
                E.on('serverChange', function () {
                    mbCancel(); mbClearAim(); syncMbIndicator();
                    if (window.application && typeof window.application._lmMbRosterTapCancel === 'function') window.application._lmMbRosterTapCancel();
                });
            }
            mbSig = '';
            mbLayoutSig = '';
            syncMbIndicator();
        }
        /* optional team ping (the desktop ping hotkeys): tap = "Go here"; hold (or slide) opens a
         * 4-way choice, slide the thumb towards one and lift to send it (lifting without sliding
         * sends nothing). The ping goes where the joystick aims. */
        var bPing = /** @type {HTMLElement | null} */ ((null) as HTMLElement | null), pingRad = /** @type {HTMLElement | null} */ ((null) as HTMLElement | null);
        /* [ping type, x, y, icon, text key] */
        /** @type {[number, number, number, string, string][]} */
        var PING_DIRS: [number, number, number, string, string][] = [[5, 0, -1, '\u271A', 'misc.mobile.pingHelp'], [6, -1, 0, '\u26A0', 'misc.mobile.pingDanger'],
            [7, 1, 0, '\u279C', 'misc.mobile.pingGo'], [8, 0, 1, '\u2739', 'misc.mobile.pingVirus']];
        /** @param {number} type */
        function sendPing(type: number) {
            /* the ping goes where the joystick aims: with the menu open there is no aim (a ping button
             * moved out of the left row, or the open drawer, could still take the tap) */
            if (isMenuVisible()) return;
            if (typeof application !== 'undefined' && application && typeof application.sendTeamPing === 'function') application.sendTeamPing(type);
        }
        /* A3 fix: single theme-change observer for radial colors, disconnected on rebuild */
        var _pingThemeObs = /** @type {MutationObserver | null} */ ((null) as MutationObserver | null);
        /* Exposed cancel callback so _syncMenuState can cancel the radial from outside
         * buildPingButton's lexical scope (the holdT timer lives inside it). */
        var _cancelPing = /** @type {(() => void) | null} */ ((null) as (() => void) | null);
        function buildPingButton() {
            /* B3: cancel any active ping gesture before tearing down the button */
            if (_cancelPing) { _cancelPing(); _cancelPing = null; }
            if (bPing && bPing.parentNode) bPing.parentNode.removeChild(bPing);
            if (pingRad && pingRad.parentNode) pingRad.parentNode.removeChild(pingRad);
            /* A3: disconnect the previous observer before creating a new one */
            if (_pingThemeObs) { _pingThemeObs.disconnect(); _pingThemeObs = null; }
            bPing = null; pingRad = null;
            if (!prefs.pingBtn) return;
            var b = bPing = mkd('\uD83D\uDCCD');
            b.classList.add('lm-nomenu');
            var rad = pingRad = mk('div'); rad.id = 'lm-ping-rad';
            rad.style.cssText = 'position:fixed;display:none;z-index:100002;pointer-events:none;width:0;height:0';
            var items = PING_DIRS.map(function (d) {
                var it = mk('div');
                it.innerHTML = d[3] + ' ' + tx(d[4]);
                it.style.cssText = 'position:absolute;transform:translate(-50%,-50%);left:' + (d[1] * 64) + 'px;top:' + (d[2] * 46) + 'px;' +
                    'white-space:nowrap;padding:6px 10px;border-radius:14px;font:700 13px var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);color:var(--lm-tc,#fff);' +
                    'background:rgba(0,36,62,.88);background:color-mix(in srgb,var(--lm-pc,#00243e) 88%,transparent);border:1.5px solid rgba(1,217,204,.35);border:1.5px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 35%,transparent)';
                rad.appendChild(it);
                return it;
            });
            document.body.appendChild(rad);
            var tid = /** @type {number | null} */ ((null) as number | null), sx = 0, sy = 0, holdT = 0, open = false, pick = 0;
            function openRad() {
                if (open || tid === null) return;
                open = true;
                clearTimeout(holdT);
                /* kept on screen: near the bottom edge it is drawn a little above the thumb */
                var x = Math.max(115, Math.min(window.innerWidth - 115, sx)), y = Math.max(70, Math.min(window.innerHeight - 70, sy));
                rad.style.left = x + 'px';
                rad.style.top = y + 'px';
                rad.style.display = 'block';
                /* a longer translation (Polish "Niebezpieczeństwo") reached past the screen edge:
                 * move the choice in by what its labels need (measured once, on opening) */
                var l = Infinity, r = -Infinity, t = Infinity, bt = -Infinity, m = 4;
                items.forEach(function (it) {
                    var q = it.getBoundingClientRect();
                    l = Math.min(l, q.left); r = Math.max(r, q.right); t = Math.min(t, q.top); bt = Math.max(bt, q.bottom);
                });
                var dx = l < m ? m - l : r > window.innerWidth - m ? window.innerWidth - m - r : 0;
                var dy = t < m ? m - t : bt > window.innerHeight - m ? window.innerHeight - m - bt : 0;
                if (dx) rad.style.left = (x + dx) + 'px';
                if (dy) rad.style.top = (y + dy) + 'px';
            }
            /* M6: Cache radial colors — only refresh on theme change, not every touch move */
            var _cachedSelBg = '', _cachedDefBg = '';
            function refreshRadColors() {
                var _lmSt = getComputedStyle(document.documentElement);
                _cachedSelBg = 'rgba(1,160,150,.95)'; _cachedDefBg = 'rgba(0,36,62,.88)';
                try { var _mc = _lmSt.getPropertyValue('--lm-mc').trim(); if (_mc) _cachedSelBg = _mc; } catch(e){}
                try { var _pc = _lmSt.getPropertyValue('--lm-pc').trim(); if (_pc) _cachedDefBg = _pc; } catch(e){}
            }
            refreshRadColors();
            /* refresh on theme change (a theme changes --lm-mc and --lm-pc) */
            if (typeof MutationObserver !== 'undefined') {
                _pingThemeObs = new MutationObserver(refreshRadColors);
                _pingThemeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
            }
            /** @param {number} x @param {number} y */
            function setPick(x: number, y: number) {
                var dx = x - sx, dy = y - sy;
                pick = 0;
                if (dx * dx + dy * dy >= 256) pick = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 6 : 7) : (dy < 0 ? 5 : 8);
                items.forEach(function (it, i) { it.style.background = PING_DIRS[i][0] === pick ? _cachedSelBg : _cachedDefBg; });
            }
            /** @param {TouchEvent} e */
            function findT(e: TouchEvent) {
                for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === tid) return e.changedTouches[i];
                return null;
            }
            /** @param {boolean} send */
            function finish(send: boolean) {
                clearTimeout(holdT);
                var wasOpen = open, p = pick;
                tid = null; open = false; pick = 0;
                rad.style.display = 'none';
                b.classList.remove('p');
                if (!send) return;
                if (!wasOpen) sendPing(7);
                else if (p) sendPing(p);
            }
            b.addEventListener('touchstart', function (e) {
                e.preventDefault(); e.stopPropagation();
                if (tid !== null) return;
                var t = e.changedTouches[0];
                tid = t.identifier; sx = t.clientX; sy = t.clientY; open = false;
                setPick(sx, sy);
                b.classList.add('p');
                holdT = setTimeout(openRad, 350);
            }, { passive: false });
            b.addEventListener('touchmove', function (e) {
                var t = findT(e);
                if (!t) return;
                e.preventDefault();
                var dx = t.clientX - sx, dy = t.clientY - sy;
                if (!open && dx * dx + dy * dy >= 256) openRad();
                if (open) setPick(t.clientX, t.clientY);
            }, { passive: false });
            b.addEventListener('touchend', function (e) {
                var t = findT(e);
                if (!t) return;
                e.preventDefault();
                if (open) setPick(t.clientX, t.clientY);
                finish(true);
            }, { passive: false });
            b.addEventListener('touchcancel', function (e) { if (findT(e)) finish(false); }, { passive: true });
            /* expose finish(false) so the menu sync can cancel a held radial from outside */
            _cancelPing = function () { finish(false); };
            drawerInsert(b);
        }
        buildPingButton();
        /* optional zoom in/out buttons: dispatch WheelEvent like the pinch-to-zoom handler */
        var bZoomIn = /** @type {HTMLElement | null} */ ((null) as HTMLElement | null), bZoomOut = /** @type {HTMLElement | null} */ ((null) as HTMLElement | null);
        function buildZoomButtons() {
            if (bZoomIn && bZoomIn.parentNode) bZoomIn.parentNode.removeChild(bZoomIn);
            if (bZoomOut && bZoomOut.parentNode) bZoomOut.parentNode.removeChild(bZoomOut);
            bZoomIn = null; bZoomOut = null;
            if (!prefs.zoomBtns) return;
            bZoomIn = mkd('+'); bZoomOut = mkd('−');
            bZoomIn.classList.add('lm-nomenu'); bZoomOut.classList.add('lm-nomenu');
            /** @param {number} dir */
            function doZoom(dir: number) {
                var cx = window.innerWidth / 2, cy = window.innerHeight / 2;
                /* positive deltaY = zoom in (ogario convention, same as the pinch handler) */
                /* (canvas: boot() returns without one) */
                wheel(/** @type {HTMLElement} */ ((canvas) as HTMLElement), dir * 60, cx, cy);
            }
            bZoomIn.addEventListener('touchstart', function (e) {
                e.preventDefault(); e.stopPropagation();
                if (isMenuVisible()) return;
                doZoom(1);
            }, { passive: false });
            bZoomOut.addEventListener('touchstart', function (e) {
                e.preventDefault(); e.stopPropagation();
                if (isMenuVisible()) return;
                doZoom(-1);
            }, { passive: false });
            drawerInsert(bZoomIn); drawerInsert(bZoomOut);
        }
        buildZoomButtons();
        /* optional free spectate button: toggles free spectate mode */
        var bFreeSpec = /** @type {HTMLElement | null} */ ((null) as HTMLElement | null);
        function buildFreeSpecButton() {
            if (bFreeSpec && bFreeSpec.parentNode) bFreeSpec.parentNode.removeChild(bFreeSpec);
            bFreeSpec = null;
            if (!prefs.freeSpecBtn) return;
            bFreeSpec = mkd('\uD83D\uDD0D'); /* 🔍 */
            bFreeSpec.addEventListener('touchstart', function (e) {
                e.preventDefault(); e.stopPropagation();
                debounced(function () { freeSpecToggle(window.legendmod); syncFreeSpec(); }, 'fspec', 400);
            }, { passive: false });
            drawerInsert(bFreeSpec);
            syncFreeSpec();
        }
        /* free spectate off when on; from the follow camera (Spectate) or Expanding Land World Spectate
         * on the way the spectate follows switch (_lmSpecFree: from World Spectate a plain Q went to
         * the follow camera instead); else the plain toggle, as the menu button */
        /** @param {LmConnection | undefined} L */
        function freeSpecToggle(L: LmConnection | undefined) {
            if (!L || typeof L.sendFreeSpectate !== 'function') return;
            if (!L.isFreeSpectate && !L.play && (L.isSpectateEnabled || L._isWorldSpectating) && typeof L._lmSpecFree === 'function') { L._lmSpecFree(); return; }
            L.sendFreeSpectate();
        }
        /* lit while free spectate is on; the game also ends it without this button (a spawn, the
         * spectator director, a server change), so the buttons' 500 ms update checks it too */
        function syncFreeSpec() {
            if (!bFreeSpec) return;
            var on = !!(window.legendmod && window.legendmod.isFreeSpectate);
            if (bFreeSpec.classList.contains('lm-active') !== on) bFreeSpec.classList.toggle('lm-active', on);
        }
        buildFreeSpecButton();
        /* optional Quick respawn button (the Y hotkey's command, application.quickResp: it works with
         * Settings > Quick respawn on, else the button says so) */
        var bResp = /** @type {HTMLElement | null} */ ((null) as HTMLElement | null);
        function buildActionButtons() {
            if (bResp && bResp.parentNode) bResp.parentNode.removeChild(bResp);
            bResp = null;
            if (prefs.respawnBtn) {
                bResp = mkd('\u21BB');
                bResp.addEventListener('touchstart', function (e) {
                    e.preventDefault(); e.stopPropagation();
                    debounced(function () {
                        if (typeof defaultmapsettings !== 'undefined' && !defaultmapsettings.quickResp) {
                            if (window.toastr) toastr.info(escH(T('pkg.agm.respawnOff')));
                            return;
                        }
                        if (typeof application !== 'undefined' && application && typeof application.quickResp === 'function') application.quickResp();
                    }, 'resp', 1000);
                }, { passive: false });
                drawerInsert(bResp);
            }
        }
        buildActionButtons();

        var jO = mk('div'); jO.className = 'lm-jo'; document.body.appendChild(jO);
        var jI = mk('div'); jI.className = 'lm-ji'; document.body.appendChild(jI);

        var zP = mk('div'); zP.className = 'lm-z'; document.body.appendChild(zP);
        var zT = /** @type {number | null} */ ((null) as number | null);

        /* apply initial prefs */
        applyPrefs();
        /* lm-mobile-prefs changed from outside (a script or check): read it
         * again and apply all of it at once, including the switches of this panel */
        function reloadPrefs() {
            releaseHeld();
            mbCancel();
            readPrefs();
            /* the panel's inputs and its curve select (sp.innerHTML) */
            var q = /** @param {string} id */ function (id: string) { return /** @type {HTMLInputElement | null} */ ((sp.querySelector('#' + id)) as HTMLInputElement | null); };
            /* v: a number, the DOM turns it into text (the cast) */
            var setRange = /** @param {string} id @param {number} v @param {string} label */ function (id: string, v: number, label: string) { var el = q(id); if (el) el.value = /** @type {string} */ ((/** @type {unknown} */ (((v)) as unknown)) as string); var l = q(id + '-v'); if (l) l.textContent = label; };
            setRange('lm-js', prefs.jsSensitivity, String(prefs.jsSensitivity));
            setRange('lm-op', Math.round(prefs.btnOpacity * 100), Math.round(prefs.btnOpacity * 100) + '%');
            setRange('lm-bs', Math.round(prefs.btnScale * 100), Math.round(prefs.btnScale * 100) + '%');
            setRange('lm-jss', Math.round(prefs.jsSize * 100), Math.round(prefs.jsSize * 100) + '%');
            setRange('lm-jso', Math.round(prefs.jsOpacity * 100), Math.round(prefs.jsOpacity * 100) + '%');
            setRange('lm-hf', Math.round(prefs.hudFade * 100), Math.round(prefs.hudFade * 100) + '%');
            [['lm-sw', 'swipeSplit'], ['lm-novib', 'muteVibration'], ['lm-stoprel', 'stopOnRelease'], ['lm-taphap', 'tapHaptic'],
                ['lm-qcmd', 'quickCmds'], ['lm-pingbtn', 'pingBtn'], ['lm-tdir', 'targetMode'],
                ['lm-fixjs', 'fixedJoystick'], ['lm-lbc', 'lbCompact'], ['lm-zoombtn', 'zoomBtns'], ['lm-freespec', 'freeSpecBtn'],
                ['lm-respbtn', 'respawnBtn']
            ].forEach(function (c) { var el = q(c[0]); if (el) el.checked = !!prefs[c[1]]; });
            var mbVisEl = /** @type {HTMLSelectElement | null} */ ((sp.querySelector('#lm-mbvis')) as HTMLSelectElement | null);
            if (mbVisEl) mbVisEl.value = prefs.mbVisibility;
            var mbModeEl = /** @type {HTMLSelectElement | null} */ ((sp.querySelector('#lm-mbmode')) as HTMLSelectElement | null);
            if (mbModeEl) mbModeEl.value = prefs.mbMode;
            /* sync response curve dropdown */
            var jrcEl = q('lm-jrc'); if (jrcEl) jrcEl.value = prefs.jsResponseCurve;
            if (prefs.targetMode) jHide();
            buildQuickCmds();
            buildMbButton();
            buildPingButton();
            buildZoomButtons();
            buildFreeSpecButton();
            buildActionButtons();
            applyLbCompact();
            applyPrefs();
            repositionButtons();
        }

        /* ── Press effects ── */
        [bMenu, bChat, bSplit, bFeed, bDbl, b16, bAI, bPaus, bRwd, bFwd, bWave].forEach(function (b) {
            b.addEventListener('touchstart', function () { b.classList.add('p'); }, { passive: true });
            b.addEventListener('touchend', function () { b.classList.remove('p'); }, { passive: true });
            b.addEventListener('touchcancel', function () { b.classList.remove('p'); }, { passive: true });
        });

        /* wave button handler */
        bWave.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (isMenuVisible()) return; /* B6 */
            debounced(function () {
                if (typeof application !== 'undefined' && application && typeof application.sendTeamWave === 'function') application.sendTeamWave();
            }, 'wave', 600);
        }, { passive: false });

        /* ═══════════════════════════════════════════════════════
         *  MENU — toggles helloContainer (show/hide game menu)
         * ═══════════════════════════════════════════════════════ */
        /* B5: triple-tap the ☰ menu button to open the Mobile Controls Editor directly,
         * even when the ⚙ gear button is hidden.  Without this, hiding the gear in the
         * editor would lock the player out of their own configuration. */
        var _menuTapCount = 0, _menuTapTimer = /** @type {number | null} */ ((null) as number | null);
        bMenu.addEventListener('touchstart', function (e) {
            e.preventDefault();
            _menuTapCount++;
            if (_menuTapTimer) clearTimeout(_menuTapTimer);
            _menuTapTimer = setTimeout(function () { _menuTapCount = 0; }, 500);
            if (_menuTapCount >= 3) {
                _menuTapCount = 0;
                if (_menuTapTimer) { clearTimeout(_menuTapTimer); _menuTapTimer = null; }
                openEditor();
                return;
            }
            // Restore opacity immediately so button responds on first tap
            rootL.style.opacity = leftOpacity();
            var hc = document.getElementById('helloContainer');
            if (hc) {
                /* jQuery show() leaves display '' on a visible menu: judge by #overlays too */
                if (hc.style.display === 'none' || !isMenuVisible()) {
                    hc.style.display = 'block';
                    if (window._lm_fitHC) window._lm_fitHC(); /* scale instantly */
                    if (typeof application !== 'undefined' && application.showMenu) {
                        application.showMenu();
                    }
                } else if (typeof application !== 'undefined' && application.hideMenu) {
                    /* hides #overlays too: left visible it covers the canvas and blocks the joystick */
                    application.hideMenu();
                } else {
                    hc.style.display = 'none';
                }
            }
        }, { passive: false });

        /* ═══════════════════════════════════════════════════════
         *  BUTTON DEBOUNCE — prevents accidental double-fires
         * ═══════════════════════════════════════════════════════ */
        /* One shared 150 ms window dropped real taps: a fast second Split, or Split then 4x.
         * A finger cannot fire touchstart twice, so keep a separate time per button: 40 ms for
         * Split, 150 ms for 4x/16x (a 16-way split must not fire twice). */
        /** @type {Record<string, number>} */
        var lastActionByKey: Record<string, number> = {};
        var DEBOUNCE = 150; // ms (default)
        /** @param {() => void} fn @param {string} [key] @param {number} [ms] */
        function debounced(fn: () => void, key?: string, ms?: number) {
            var now = Date.now();
            key = key || 'any';
            ms = ms || DEBOUNCE;
            if (now - (lastActionByKey[key] || 0) < ms) return;
            lastActionByKey[key] = now;
            fn();
        }

        /* ═══════════════════════════════════════════════════════
         *  SPLIT — application.split (the Space command)
         * ═══════════════════════════════════════════════════════ */
        bSplit.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (isMenuVisible()) return; /* B6: no combat while menu is up */
            if (prefs.tapHaptic) vibrate(10);
            /* call the split command directly: Space follows the player's hotkey map, which
             * imported desktop settings may have changed */
            debounced(function () {
                if (typeof application !== 'undefined' && application.split) application.split();
            }, 'split', 40);
        }, { passive: false });

        /* ═══════════════════════════════════════════════════════
         *  DOUBLE SPLIT — calls application.doubleSplit()
         * ═══════════════════════════════════════════════════════ */
        bDbl.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (isMenuVisible()) return; /* B6 */
            debounced(function () {
                if (typeof application !== 'undefined' && application.doubleSplit)
                    application.doubleSplit();
            }, 'dbl');
        }, { passive: false });

        /* ═══════════════════════════════════════════════════════
         *  SPLIT 16 — calls application.split16()
         * ═══════════════════════════════════════════════════════ */
        b16.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (isMenuVisible()) return; /* B6 */
            debounced(function () {
                if (typeof application !== 'undefined' && application.split16)
                    application.split16();
            }, 's16');
        }, { passive: false });

        /* ═══════════════════════════════════════════════════════
         *  AUTOPLAY — calls application.setAutoPlay()
         * ═══════════════════════════════════════════════════════ */
        bAI.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (typeof application !== 'undefined' && application.setAutoPlay) {
                application.setAutoPlay();
                syncAiPause();
            }
        }, { passive: false });

        // setAutoPlay/setPause change each other's state and the J/R hotkeys change
        // them too, so highlight both buttons from the real state, not by toggling.
        function syncAiPause() {
            bAI.classList.toggle('lm-active', !!window.autoPlay);
            bPaus.classList.toggle('lm-active', typeof application !== 'undefined' && !!application.pause);
            var rp = replayBarShown(), rd = rp ? '' : 'none';
            if (bRwd.style.display !== rd) { bRwd.style.display = rd; bFwd.style.display = rd; }
            if (!rp) return;
            bPaus.classList.toggle('lm-active', !!window._lmReplayPaused);
            /* the replay bar seeks on mousedown: a touch seeks the same way */
            var rb = /** @type {(HTMLElement & { _lmTouch?: boolean }) | null} */ ((document.getElementById('lm-replay-bar')) as (HTMLElement & { _lmTouch?: boolean }) | null);
            if (rb && !rb._lmTouch) {
                rb._lmTouch = true;
                rb.addEventListener('touchstart', function (e) {
                    var t = e.changedTouches && e.changedTouches[0];
                    if (!t) return;
                    e.preventDefault(); e.stopPropagation();
                    /* (rb: checked above) */
                    /** @type {HTMLElement} */ ((rb) as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: t.clientX, clientY: t.clientY }));
                }, { passive: false });
            }
        }
        /* a replay is playing while its progress bar shows */
        function replayBarShown() {
            var rb = document.getElementById('lm-replay-bar');
            return !!(rb && rb.style.display !== 'none' && rb.getClientRects().length);
        }
        /* background timers skip work while the tab is hidden */
        setInterval(function () { if (!document.hidden) { syncAiPause(); syncMbIndicator(); syncFreeSpec(); } }, 500);

        /* ═══════════════════════════════════════════════════════
         *  PAUSE — calls application.setPause()
         * ═══════════════════════════════════════════════════════ */
        bPaus.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            /* setPause does nothing for a replay: pause or resume the replay instead */
            if (replayBarShown() && typeof window.lmReplayTogglePause === 'function') {
                window.lmReplayTogglePause();
                syncAiPause();
                return;
            }
            if (typeof application !== 'undefined' && application.setPause) {
                application.setPause();
                syncAiPause();
            }
        }, { passive: false });
        /* r: [button, packets to seek] (developers/tests/phoneextras.js finds this line as it is) */
        [[bRwd, -250], [bFwd, 250]].forEach(function (r) {
            /** @type {HTMLElement} */ ((r[0]) as HTMLElement).addEventListener('touchstart', function (e) {
                e.preventDefault(); e.stopPropagation();
                if (replayBarShown() && typeof window.lmReplaySeek === 'function') window.lmReplaySeek(/** @type {number} */ ((r[1]) as number));
            }, { passive: false });
        });

        /* ═══════════════════════════════════════════════════════
         *  FEED — application.macroFeed (the W command), held
         * ═══════════════════════════════════════════════════════ */
        var feedMacroOn = false;
        /* The game's own macro feed: it follows the player's feed-speed setting, pauses in a
         * hidden tab, and is the real feed command even if W was rebound. No simulated W key
         * loop: play.html loads this file with the core's own ?v=, so macroFeed is always there. */
        function feedStart() {
            feedWatch(true);
            if (typeof application !== 'undefined' && application.macroFeed) {
                feedMacroOn = true;
                application.macroFeed(true);
            }
        }
        function feedStop() {
            feedWatch(false);
            /* let go first: the game keeps feeding while a key, mouse or pad button still holds it
             * (window._lmMacroFeedHeld asks this button too) */
            var was = feedMacroOn;
            feedMacroOn = false;
            if (was && typeof application !== 'undefined' && application.macroFeed) application.macroFeed(false);
        }
        window._lmMobileFeedStop = feedStop;
        /* a death (with auto respawn it fed the new life) or another server ends a held Feed; the
         * game events are listened to only while it is held (nothing listens otherwise) */
        var feedWatched = false;
        /** @param {LmEventMap['playerDied']} [e] */
        function feedDeath(e?: LmEventMap['playerDied']) {
            /* the held Feed feeds the player you control: its death ('playerDied' active, the main
             * player or a multibox unit) or the game over (scope 'all') ends it; another player's
             * death while you steer a living one keeps it */
            if (!e || e.active || e.scope === 'all') feedStop();
        }
        /** @param {boolean} on */
        function feedWatch(on: boolean) {
            var E = window.LMEvents;
            if (on === feedWatched || !E || typeof E.on !== 'function') return;
            feedWatched = on;
            E[on ? 'on' : 'off']('playerDied', feedDeath);
            E[on ? 'on' : 'off']('serverChange', feedStop);
        }
        /* true while the Feed button holds the game's macro feed: letting E go must not stop it */
        window._lmMobileFeedHeld = function () { return feedMacroOn; };
        bFeed.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (isMenuVisible()) return; /* B6 */
            if (prefs.tapHaptic) vibrate(10);
            feedStart();
        }, { passive: false });
        bFeed.addEventListener('touchend', function (e) {
            /* Keep feeding while another finger still rests on the button. */
            if (e && e.targetTouches && e.targetTouches.length > 0) return;
            feedStop();
        }, { passive: true });
        bFeed.addEventListener('touchcancel', function () { feedStop(); }, { passive: true });
        /* also stop when the tab is hidden (touchend may never arrive) */
        /* Every input the phone controls hold (a held Feed, the joystick, a pinch, a flick, the ping
         * choice) is let go from this one place whenever something takes the screen or the game away:
         * the menu, a hidden tab, the window losing focus or being left (a call, the app switcher,
         * the page shade), a rotation, the stored controls read again, the control editor,
         * a replay starting or ending. Only the menu and the hidden tab did that before (the menu only
         * through a 2 s check when its change was missed), so a Feed held there kept feeding. Keys and
         * gamepad buttons are not touched (feedStop only ends the feed the Feed button started). */
        function releaseHeld() {
            mbCancel();
            mbClearAim();
            mbStopClear();
            feedStop();
            if (jId !== null) { jId = null; jHide(); }
            pOn = false; pDist = 0; swStart = null; swFiredAt = 0; chatDismissId = null; downAt = {}; restIds = {};
            if (_cancelPing) _cancelPing();
            if (window.application && typeof window.application._lmMbRosterTapCancel === 'function') window.application._lmMbRosterTapCancel();
        }
        document.addEventListener('visibilitychange', function () { if (document.hidden) releaseHeld(); });
        window.addEventListener('blur', releaseHeld);
        window.addEventListener('pagehide', releaseHeld);
        window.addEventListener('orientationchange', releaseHeld);
        /* the held actions only (Feed, the ping choice), the steering thumb stays: the chat box
         * opening does not take the screen away, but a Feed held through it kept feeding under the
         * keyboard */
        function releaseActions() {
            mbCancel();
            mbStopClear();
            swStart = null; swFiredAt = 0;
            feedStop();
            if (_cancelPing) _cancelPing();
            if (window.application && typeof window.application._lmMbRosterTapCancel === 'function') window.application._lmMbRosterTapCancel();
        }
        if (window.LMEvents && typeof window.LMEvents.on === 'function') {
            window.LMEvents.on('replayStart', releaseHeld);
            window.LMEvents.on('replayStop', releaseHeld);
        }

        /* (game menu is accessed via the drawer — ☰ now only toggles the drawer) */

        /* ═══════════════════════════════════════════════════════
         *  CHAT — application.enterChatMessage (the Enter command)
         * ═══════════════════════════════════════════════════════ */
        var chatOn = false;
        /* generation counter: every chatOpen and chatClose increments it; delayed
         * callbacks from an older generation are discarded, preventing stale closures
         * from interfering when the player reopens chat quickly. */
        var _chatGen = 0;

        bChat.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            chatOn ? chatClose(true) : chatOpen();
        }, { passive: false });

        /* One Enter listener at a time: closing chat with the 💬 button left the old one
         * attached, and chatClose's own synthetic Enter then ran chatClose again. */
        var chatEnterFn = /** @type {((ev: KeyboardEvent) => void) | null} */ ((null) as ((ev: KeyboardEvent) => void) | null);
        var _chatFocusTimer = /** @type {number | null} */ ((null) as number | null);
        /* the text of a dismissed message, in case the game hides its chat box meanwhile (opening
         * the box empties it) */
        var _chatDraft = '';
        function chatShown() {
            var mb = document.getElementById('message-box');
            return !!(mb && mb.getClientRects().length);
        }
        /* the game's own chat box command (the chat hotkey's), not a synthetic Enter: Enter may be
         * bound to something else, and on a box still open with a dismissed draft it SENT the draft */
        function hasGameChat() {
            return typeof application !== 'undefined' && !!application && typeof application.enterChatMessage === 'function';
        }
        function chatOpen() {
            releaseActions();
            chatOn = true;
            var gen = ++_chatGen;
            /* a dismissed message is still in the open box: only the focus comes back */
            if (!chatShown()) {
                if (hasGameChat()) application.enterChatMessage();
                /* #message: the chat's text input */
                var inp0 = /** @type {HTMLInputElement | null} */ ((document.getElementById('message')) as HTMLInputElement | null);
                if (inp0 && _chatDraft && !inp0.value) inp0.value = _chatDraft;
            }
            _chatDraft = '';
            // Focus immediately (user gesture context) for Firefox
            var inp = document.getElementById('message');
            if (inp) {
                inp.focus();
            }
            // Re-focus after game finishes setup + add Enter handler
            if (_chatFocusTimer) clearTimeout(_chatFocusTimer);
            _chatFocusTimer = setTimeout(function () {
                _chatFocusTimer = null;
                if (!chatOn || gen !== _chatGen) return; /* chat closed or reopened — stale */
                var inp2 = /** @type {HTMLInputElement | null} */ ((document.getElementById('message')) as HTMLInputElement | null);
                if (inp2) {
                    inp2.focus();
                    if (chatEnterFn) inp2.removeEventListener('keydown', chatEnterFn);
                    chatEnterFn = function onEnter(ev) {
                        /* B4: ignore Enter while an IME composition is in progress
                         * (CJK, Korean, etc. — the compositionend fires first on some
                         * keyboards, on others the Enter itself ends the composition) */
                        if (ev.isComposing || ev.keyCode === 229) return;
                        if (ev.keyCode === 13 || ev.key === 'Enter') {
                            /* (inp2: checked above) */
                            /** @type {HTMLInputElement} */ ((inp2) as HTMLInputElement).removeEventListener('keydown', onEnter);
                            chatEnterFn = null;
                            setTimeout(function () { if (gen === _chatGen) chatClose(true); }, 50);
                        }
                    };
                    inp2.addEventListener('keydown', chatEnterFn);
                }
            }, 120);
        }

        /**
         * Close the chat, optionally sending the message.
         * @param {boolean} send  true = send the text (Enter / 💬 button); false = dismiss, keep draft
         */
        function chatClose(send: boolean) {
            /* clear the stale focus timer so it does not refocus after dismiss */
            if (_chatFocusTimer) { clearTimeout(_chatFocusTimer); _chatFocusTimer = null; }
            var inp = /** @type {HTMLInputElement | null} */ ((document.getElementById('message')) as HTMLInputElement | null);
            /* first: a leftover listener must not see the send below */
            if (chatEnterFn && inp) inp.removeEventListener('keydown', chatEnterFn);
            chatEnterFn = null;
            /* send: the game's chat command sends the text and closes its box (an empty box just
             * closes); when the Enter key already did that, the box is gone and nothing is sent twice.
             * Dismiss keeps the box and its text. */
            if (send && hasGameChat() && chatShown()) application.enterChatMessage();
            if (!send && inp) _chatDraft = inp.value;
            if (inp) inp.blur();
            chatOn = false;
            /* B4: increment generation on close too — a delayed chatClose(true) from the
             * same open-generation that fires after dismissal is now stale */
            ++_chatGen;
        }

        /* Tap canvas while chatting → dismiss without sending (keeps draft).
         * The touch is consumed so it does not trigger steering/flick/split.
         * e.stopImmediatePropagation prevents joystick/swipe handlers on the same target. */
        /* the dismissing finger until it is lifted: a second finger put down meanwhile made a pinch
         * with it (the map zoomed) */
        var chatDismissId = /** @type {number | null} */ ((null) as number | null);
        canvas.addEventListener('touchstart', function (e) {
            if (chatOn) {
                e.preventDefault();
                e.stopImmediatePropagation();
                chatDismissId = e.changedTouches.length ? e.changedTouches[0].identifier : null;
                chatClose(false);
            }
        }, { passive: false });
        /** @param {TouchEvent} e */
        function chatDismissEnd(e: TouchEvent) {
            if (chatDismissId !== null && tById(e.changedTouches, chatDismissId)) chatDismissId = null;
        }
        canvas.addEventListener('touchend', chatDismissEnd, { passive: true });
        canvas.addEventListener('touchcancel', chatDismissEnd, { passive: true });

        /* ═══════════════════════════════════════════════════════
         *  SWIPE GESTURES (left half of canvas)
         *  swipe right → split | swipe up → double split
         * ═══════════════════════════════════════════════════════ */
        /* Every single-finger canvas touch is also the joystick, so a swipe only counts when the
         *  "Flick split" setting is on (off by default) and the finger is lifted quickly: a normal
         *  steering drag is held longer than SW_MAX_MS and never splits. */
        /** @typedef {{ x: number, y: number, id: number, t: number, focus: number, session: LmMbSession | null, snap: LmMbSlotSnap | null, life: number, legacyUnit: number }} LmMbSwipe */
        type LmMbSwipe = { x: number, y: number, id: number, t: number, focus: number, session: LmMbSession | null, snap: LmMbSlotSnap | null, life: number, legacyUnit: number };
        var swStart = /** @type {LmMbSwipe | null} */ ((null) as LmMbSwipe | null);
        var swFiredAt = 0; /* last flick split (Stop on release waits for its second split) */
        var SW_THRESH = 50; // min px to count as swipe
        var SW_MAX_MS = 250; // a flick: lifted within this time
        var mbAim = /** @type {LmMbAim | null} */ ((null) as LmMbAim | null);
        var mbJoySeq = 0;
        var mbStopT = /** @type {number | null} */ ((null) as number | null);
        function mbStopClear() {
            if (mbStopT !== null) { clearTimeout(mbStopT); mbStopT = null; }
        }
        function mbClearAim() {
            mbAim = null;
            mbJoySeq++;
            mbStopClear();
        }
        function mbFocusSeq() {
            var r = typeof mbRegistry === 'function' ? mbRegistry() : window.lmMbPlayers;
            return r ? (+r.focusSeq || 0) : 0;
        }
        /** @returns {LmMbInputStamp} */
        function mbInputStamp(): LmMbInputStamp {
            var hasReg = typeof mbRegistry === 'function' && !!mbRegistry();
            var slot = typeof mbPlayerNo === 'function' ? mbPlayerNo() : 1;
            var snap = typeof mbSnapshot === 'function' ? mbSnapshot(slot) : null;
            var p = snap ? snap.p : (typeof mbPlayer === 'function' ? mbPlayer(slot) : null);
            var lm = window.legendmod;
            return {
                session: typeof mbSession === 'function' ? mbSession() : { main: lm, gen: lm && lm._connectSeq ? +lm._connectSeq : 0 },
                seq: mbFocusSeq(),
                slot: snap,
                life: typeof mbLife === 'function' ? mbLife(p) : (p ? (+(/** @type {LmMbUnit} */ ((p) as LmMbUnit)._lmLife || 0)) : 0),
                joy: mbJoySeq,
                legacyUnit: hasReg ? 0 : (+(window.multiboxPlayerEnabled || 0))
            };
        }
        /** @param {LmMbInputStamp | null | undefined} k @returns {boolean} */
        function mbInputValid(k: LmMbInputStamp | null | undefined): boolean {
            if (!k || k.joy !== mbJoySeq || k.seq !== mbFocusSeq()) return false;
            if (typeof mbSameSession === 'function' && !mbSameSession(k.session)) return false;
            if (typeof mbRegistry === 'function' && mbRegistry()) {
                return !!k.slot && typeof mbSnapshotValid === 'function' && mbSnapshotValid(k.slot) &&
                    (typeof mbLife === 'function' ? mbLife(k.slot.p) : 0) === k.life;
            }
            return (+(window.multiboxPlayerEnabled || 0)) === k.legacyUnit;
        }
        /** @param {LmMbSwipe | null} s @returns {boolean} */
        function mbSwipeFocusValid(s: LmMbSwipe | null): boolean {
            if (!s || s.focus !== mbFocusSeq()) return false;
            if (typeof mbSameSession === 'function' && !mbSameSession(s.session)) return false;
            if (typeof mbRegistry === 'function' && mbRegistry()) {
                return !!s.snap && typeof mbSnapshotValid === 'function' && mbSnapshotValid(s.snap) &&
                    (typeof mbLife === 'function' ? mbLife(s.snap.p) : 0) === s.life;
            }
            return (+(window.multiboxPlayerEnabled || 0)) === s.legacyUnit;
        }
        /** @param {number} dx @param {number} dy */
        function mbAimAt(dx: number, dy: number) {
            var cp = typeof window.lmPlayerPoint === 'function' ? window.lmPlayerPoint(false, true, cellPt) : null;
            mouseAt((cp ? cp.x : window.innerWidth / 2) + dx, (cp ? cp.y : window.innerHeight / 2) + dy);
        }
        /** @param {Touch} t @returns {boolean} */
        function mbAimFromTouch(t: Touch): boolean {
            if (prefs.targetMode) {
                mbAim = { id: jId, target: true, x: t.clientX, y: t.clientY };
                mouseAt(t.clientX, t.clientY);
                return true;
            }
            var rx0 = t.clientX - org.x, ry0 = t.clientY - org.y;
            var rawD = Math.sqrt(rx0 * rx0 + ry0 * ry0);
            /* M4: Dead zone — movements inside the threshold are ignored */
            if (rawD < 8) return false;
            var dx = rx0 * prefs.jsSensitivity;
            var dy = ry0 * prefs.jsSensitivity;
            /* Response curve: modify distance scaling while preserving direction. */
            if (prefs.jsResponseCurve !== 'linear' && rawD > 0) {
                var maxR = JR > 0 ? JR : 55;
                var t0 = Math.min(rawD / maxR, 1);
                var curved = prefs.jsResponseCurve === 'ease' ? t0 * t0 * (3 - 2 * t0) : (t0 * t0);
                var factor = curved / t0;
                dx *= factor; dy *= factor;
            }
            mbAim = { id: jId, target: false, x: dx, y: dy };
            mbAimAt(dx, dy);
            return true;
        }
        function mbRebaseHeldAim() {
            var a = mbAim;
            if (!a || jId === null || a.id !== jId || pOn || chatOn || document.hidden ||
                (typeof isMenuVisible === 'function' && isMenuVisible()) ||
                (typeof mbEditorOpen === 'function' && mbEditorOpen()) ||
                (typeof replayBarShown === 'function' && replayBarShown()) ||
                window._lmEvReplayOn || (window.LMPractice && window.LMPractice.on)) return;
            if (typeof mbRegistry === 'function' && mbRegistry() && typeof window.lmMbCanSteer === 'function') {
                var p = typeof mbPlayer === 'function' && typeof mbPlayerNo === 'function' ? mbPlayer(mbPlayerNo()) : null;
                if (!p || !window.lmMbCanSteer(p)) return;
            }
            if (a.target) mouseAt(a.x, a.y);
            else mbAimAt(a.x, a.y);
        }
        function mbDeferredBlocked() {
            return !!(typeof document !== 'undefined' && document.hidden) ||
                (typeof isMenuVisible === 'function' && isMenuVisible()) ||
                (typeof chatOn !== 'undefined' && chatOn) ||
                (typeof mbEditorOpen === 'function' && mbEditorOpen()) ||
                (typeof replayBarShown === 'function' && replayBarShown()) ||
                !!window._lmEvReplayOn ||
                !!(window.LMPractice && window.LMPractice.on) ||
                (typeof sp !== 'undefined' && sp && sp.classList && sp.classList.contains('on'));
        }
        canvas.addEventListener('touchstart', function (e) {
            if (chatOn || e.targetTouches.length !== 1 || !prefs.swipeSplit) { swStart = null; return; }
            var t = e.changedTouches[0];
            if (t.clientX < window.innerWidth * 0.5) {
                var st = mbInputStamp();
                swStart = { x: t.clientX, y: t.clientY, id: t.identifier, t: Date.now(), focus: st.seq, session: st.session, snap: st.slot, life: st.life, legacyUnit: st.legacyUnit };
            } else {
                swStart = null;
            }
        }, { passive: true });

        canvas.addEventListener('touchend', function (e) {
            if (!swStart) return;
            for (var i = 0; i < e.changedTouches.length; i++) {
                var t = e.changedTouches[i];
                if (t.identifier !== swStart.id) continue;
                var dx = t.clientX - swStart.x;
                var dy = t.clientY - swStart.y;
                if (!prefs.swipeSplit || (typeof mbDeferredBlocked === 'function' && mbDeferredBlocked()) || Date.now() - swStart.t > SW_MAX_MS || !mbSwipeFocusValid(swStart)) { swStart = null; break; }
                // swipe right → split
                if (dx > SW_THRESH && Math.abs(dy) < dx) {
                    swFiredAt = Date.now();
                    /* like the Split button: Space can be remapped by imported hotkeys */
                    if (typeof application !== 'undefined' && application && typeof application.split === 'function') application.split();
                }
                // swipe up → double split
                else if (-dy > SW_THRESH && Math.abs(dx) < -dy) {
                    swFiredAt = Date.now();
                    if (typeof application !== 'undefined' && application.doubleSplit)
                        application.doubleSplit();
                }
                swStart = null;
                break;
            }
        }, { passive: true });

        /* ═══════════════════════════════════════════════════════
         *  JOYSTICK — direction persists after finger lift
         *  (canvas listeners only see fingers on the canvas; a thumb on FEED/SPLIT must not
         *   freeze steering or start a pinch-zoom)
         * ═══════════════════════════════════════════════════════ */
        var org = { x: 0, y: 0 }; // joystick origin
        var jId = /** @type {number | null} */ ((null) as number | null);
        /* when each finger now on the canvas touched down (by identifier): the pinch starts only when
         * the two fingers came down together (a finger on a button never comes here) */
        var downAt = /** @type {Record<number, number>} */ (({}) as Record<number, number>);
        /* fingers that came down while another finger steered (a missed Split resting on the canvas):
         * never one finger of a pinch (a thumb put back just outside the joystick zone zoomed) */
        var restIds = /** @type {Record<number, number>} */ (({}) as Record<number, number>);
        var asp = window.innerWidth / window.innerHeight;
        // JS sensitivity now comes from prefs (live-updated by slider)
        var JR = 55 * (prefs.jsSize || 1); /* the knob's travel (joystickLook) */

        window.addEventListener('resize', function () {
            asp = window.innerWidth / window.innerHeight;
            /* rotated with the thumb down: the old centre is in the other orientation's
             * coordinates (the cell jumped to a wrong direction) - start again on the next touch */
            if (jId !== null) { jId = null; jHide(); }
            if (typeof mbCancel === 'function') mbCancel();
            mbClearAim();
            pOn = false;
        });

        canvas.addEventListener('touchstart', function (e) {
            for (var di = 0; di < e.changedTouches.length; di++) {
                /* (a finger within 200 ms of the steering one came down with it: a pinch) */
                if (jId !== null && Date.now() - (downAt[jId] || 0) > 200) restIds[e.changedTouches[di].identifier] = 1;
                downAt[e.changedTouches[di].identifier] = Date.now();
            }
            /* one new finger: alone on the canvas, or next to fingers of which none steers and no
             * pinch runs. A finger resting on the canvas (a missed Split) no longer stops the thumb
             * steering again when it is lifted and put back (only one canvas finger was asked for:
             * the joystick did not start and that thumb zoomed instead) */
            if (chatOn || e.changedTouches.length !== 1) return;
            if (e.targetTouches.length !== 1 && (pOn || (jId !== null && tById(e.targetTouches, jId)))) return;
            var t = e.changedTouches[0];
            /* a joystick zone from the control editor: the joystick starts only inside it */
            if (!inJoyZone(t.clientX, t.clientY)) return;
            mbClearAim();
            jId = t.identifier;
            /* M4: Fixed joystick uses a constant origin at bottom-left quarter;
             * floating joystick appears where the thumb lands */
            if (prefs.fixedJoystick) {
                var jz = joyZone;
                org.x = jz ? (jz.l + jz.r) / 2 : window.innerWidth * 0.2;
                org.y = jz ? (jz.t + jz.b) / 2 : window.innerHeight * 0.7;
            } else {
                org.x = t.clientX; org.y = t.clientY;
            }
            /* Direction on touch: the cell goes toward the touch point, no joystick shown */
            if (prefs.targetMode) {
                mbAim = { id: jId, target: true, x: t.clientX, y: t.clientY };
                mouseAt(t.clientX, t.clientY);
                return;
            }
            /* no mouseAt(thumb position) here: it turned the cell toward wherever the thumb
             * landed (usually bottom-left) on every re-grip; keep the last direction until the
             * thumb moves */
            
            jShow(org.x, org.y, prefs.fixedJoystick ? t.clientX : org.x, prefs.fixedJoystick ? t.clientY : org.y);
            /* swStart is kept: the swipe touchend decides by duration (this listener runs after the swipe one) */
        }, { passive: true });

        canvas.addEventListener('touchend', function (e) {
            for (var di = 0; di < e.changedTouches.length; di++) { delete downAt[e.changedTouches[di].identifier]; delete restIds[e.changedTouches[di].identifier]; }
            for (var i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === jId) {
                    jId = null;
                    jHide();
                    mbClearAim();
                    /* optional (like agar.io "Stop on Release"): point at the cell you control (mouseAtCell) */
                    if (prefs.stopOnRelease && !(typeof mbDeferredBlocked === 'function' && mbDeferredBlocked())) {
                        if (Date.now() - swFiredAt < 50) {
                            /* a flick split just fired: its second (double) split is sent ~40 ms later
                             * toward the current pointer, so centre after it; skip if the thumb is back */
                            var stopStamp = mbInputStamp();
                            mbStopT = setTimeout(function () {
                                mbStopT = null;
                                var blocked = typeof mbDeferredBlocked === 'function'
                                    ? mbDeferredBlocked()
                                    : (typeof isMenuVisible === 'function' && isMenuVisible()) || document.hidden || (typeof mbEditorOpen === 'function' && mbEditorOpen());
                                if (jId === null && mbInputValid(stopStamp) && !blocked) {
                                    mouseAtCell();
                                }
                            }, 120);
                        } else mouseAtCell();
                    }
                    break;
                }
            }
        }, { passive: true });

        canvas.addEventListener('touchcancel', function () {
            jId = null;
            jHide();
            mbClearAim();
            /* system gesture / call during a pinch left it on (stale zoom jump, frozen steering) */
            pOn = false; pDist = 0; swStart = null; downAt = {}; restIds = {};
        }, { passive: true });

        canvas.addEventListener('touchmove', function (e) {
            /* a second finger resting on the canvas (missed Split) froze the steering; the
             * joystick finger is found by id, so only an actual pinch stops it */
            if (pOn) return;
            var t = tById(e.changedTouches, jId);
            if (!t) return;
            if (!mbAimFromTouch(t)) return;
            if (prefs.targetMode) return;

            var rx = t.clientX - org.x, ry = t.clientY - org.y;
            var d = Math.sqrt(rx * rx + ry * ry);
            if (d > JR) {
                var a = Math.atan2(ry, rx);
                jShow(org.x, org.y, org.x + Math.cos(a) * JR, org.y + Math.sin(a) * JR);
            } else {
                jShow(org.x, org.y, t.clientX, t.clientY);
            }
        }, { passive: true });

        /* ═══════════════════════════════════════════════════════
         *  TAP TO FOLLOW (spectating only)
         *  A short single tap on a player cell follows that player, as a desktop left click
         *  (legendmod._lmSpecClickAt: never while playing, so in the game every touch stays the
         *  joystick's). A drag, a pinch, a second finger, a long press or a tap on the fixed
         *  joystick never does.
         * ═══════════════════════════════════════════════════════ */
        var TAP_MOVE = 10, TAP_MS = 300; /* px the finger may move, ms it may stay down */
        var tapSt = /** @type {{ id: number, x: number, y: number, t: number, moved: boolean } | null} */ ((null) as { id: number, x: number, y: number, t: number, moved: boolean } | null); /* {id, x, y, t, moved} of the one finger down, null when it cannot be a tap */
        /** @param {{ x: number, y: number, t: number, moved: boolean } | null} st @param {number} x @param {number} y @param {number} now @param {number} fingersLeft */
        function tapFollowOk(st: { x: number, y: number, t: number, moved: boolean } | null, x: number, y: number, now: number, fingersLeft: number) {
            return !!st && !st.moved && fingersLeft === 0 && now - st.t <= TAP_MS &&
                Math.abs(x - st.x) <= TAP_MOVE && Math.abs(y - st.y) <= TAP_MOVE;
        }
        /** @param {number} x @param {number} y */
        function tapOnFixedJoy(x: number, y: number) {
            if (!prefs.fixedJoystick) return false;
            var jz = joyZone;
            var cx = jz ? (jz.l + jz.r) / 2 : window.innerWidth * 0.2, cy = jz ? (jz.t + jz.b) / 2 : window.innerHeight * 0.7;
            var dx = x - cx, dy = y - cy;
            return dx * dx + dy * dy <= (JR + 10) * (JR + 10);
        }
        canvas.addEventListener('touchstart', function (e) {
            /* e.touches: a finger anywhere (on a button too) makes it a two-finger touch */
            var t = e.changedTouches[0];
            tapSt = !chatOn && e.touches.length === 1 && t ? { id: t.identifier, x: t.clientX, y: t.clientY, t: Date.now(), moved: false } : null;
        }, { passive: true });
        canvas.addEventListener('touchmove', function (e) {
            var t = tapSt && tById(e.changedTouches, tapSt.id);
            /* (t is only set while tapSt is) */
            if (t && (Math.abs(t.clientX - /** @type {NonNullable<typeof tapSt>} */ ((tapSt) as NonNullable<typeof tapSt>).x) > TAP_MOVE || Math.abs(t.clientY - /** @type {NonNullable<typeof tapSt>} */ ((tapSt) as NonNullable<typeof tapSt>).y) > TAP_MOVE)) /** @type {NonNullable<typeof tapSt>} */ ((tapSt) as NonNullable<typeof tapSt>).moved = true;
        }, { passive: true });
        canvas.addEventListener('touchend', function (e) {
            var st = tapSt, t = st && tById(e.changedTouches, st.id);
            tapSt = null;
            var L = window.legendmod;
            if (!L || typeof L._lmSpecClickAt !== 'function') return;
            var isTap = !!t && tapFollowOk(st, t.clientX, t.clientY, Date.now(), e.touches.length) && !tapOnFixedJoy(t.clientX, t.clientY);
            /* taken: no emulated mouse click after it (it would run the same follow again). The last
             * finger lifted after a touch that was no tap (held, moved a few px, on the fixed joystick)
             * where a click would follow: the browser still sent its emulated left click, which followed
             * through the desktop click. Never while playing (_lmSpecClickAt is false then). */
            /* (isTap needs t) */
            if ((isTap ? L._lmSpecClickAt(e.target, /** @type {Touch} */ ((t) as Touch).clientX, /** @type {Touch} */ ((t) as Touch).clientY) : e.touches.length === 0 && L._lmSpecClickAt(e.target, NaN, NaN, true)) && e.cancelable) e.preventDefault();
        }, { passive: false });
        canvas.addEventListener('touchcancel', function () { tapSt = null; }, { passive: true });

        /* ═══════════════════════════════════════════════════════
         *  PINCH-TO-ZOOM  (dual mode)
         *    Menu visible  → scale HUD  (hudScale, 0.3 – the screen's top, _lmHudScaleLimit)
         *    In-game       → zoom map   (WheelEvent)
         *    Spread fingers = zoom IN for both
         * ═══════════════════════════════════════════════════════ */
        var pDist = 0, pOn = false;

        function isMenuVisible() {
            var ov = document.getElementById('overlays');
            if (!ov) return false;
            if (ov.style.display === 'none') return false;
            // overlays is hidden via .stop().hide() when in-game
            return ov.offsetParent !== null || ov.offsetHeight > 0;
        }

        canvas.addEventListener('touchstart', function (e) {
            if (e.targetTouches.length === 2) {
                /* A second finger that only missed the Split button stopped the steering.
                 * Pinch only when both fingers came down together (within 200 ms): the finger
                 * already down, steering or resting (a thumb put back next to a resting finger zoomed).
                 * Only when a finger steers or the other one could have (inside the control editor's
                 * joystick zone; no zone: anywhere): two fingers outside the zone never steer, a slow pinch zooms */
                var pOther = e.targetTouches[0].identifier === e.changedTouches[0].identifier ? e.targetTouches[1] : e.targetTouches[0];
                if ((jId !== null || inJoyZone(pOther.clientX, pOther.clientY)) && Date.now() - (downAt[pOther.identifier] || 0) > 200) return;
                /* a finger that came down while the other one steered rests (a thumb put back just
                 * outside the zone next to it zoomed) */
                if (restIds[e.targetTouches[0].identifier] || restIds[e.targetTouches[1].identifier]) return;
                /* one of them is the finger that closed the chat box */
                if (chatDismissId !== null && tById(e.targetTouches, chatDismissId)) return;
                pOn = true;
                pDist = dist(e.targetTouches[0], e.targetTouches[1]);
                jHide(); jId = null; mbClearAim();
            }
        }, { passive: true });

        canvas.addEventListener('touchmove', function (e) {
            if (!(e.targetTouches.length === 2 && pOn)) return;
            e.preventDefault();
            var nd = dist(e.targetTouches[0], e.targetTouches[1]);
            var delta = nd - pDist;   // >0 = spread, <0 = pinch
            if (Math.abs(delta) > 4) {
                if (isMenuVisible()) {
                    hudPinch(delta);
                } else {
                    /* ── Map zoom mode ── */
                    var cx = (e.targetTouches[0].clientX + e.targetTouches[1].clientX) / 2;
                    var cy = (e.targetTouches[0].clientY + e.targetTouches[1].clientY) / 2;
                    // spread (delta>0) → positive deltaY → zoom in (ogario convention)
                    wheel(/** @type {HTMLElement} */ ((canvas) as HTMLElement), delta * 2, cx, cy);
                    zP.textContent = delta > 0 ? '🔍 +' : '🔍 −';
                }
                pDist = nd;
                zP.classList.add('on');
                /* (null clears nothing, as undefined) */
                clearTimeout(/** @type {number | undefined} */ ((zT) as number | undefined));
                zT = setTimeout(function () { zP.classList.remove('on'); }, 400);
            }
        }, { passive: false });

        /* ── HUD scale mode (menu open) ── */
        var hudSaveT = 0;
        /** @param {number} delta */
        function hudPinch(delta: number) {
            var step = delta * 0.003;
            if (typeof defaultSettings !== 'undefined' && defaultSettings.hudScale !== undefined) {
                /* from the scale shown on this screen: a larger value saved on a bigger screen is shown
                 * at this screen's limit, so the gesture starts there (not from the saved value) */
                var cur = typeof window.lmHudScale === 'function' ? window.lmHudScale() : defaultSettings.hudScale;
                /* up to the Theme slider's top for this screen (input-handlers.js): a fixed 1 was below
                 * the default 1.1, so spreading the fingers shrank the HUD and saved that */
                var hi = typeof window._lmHudScaleLimit === 'function' ? window._lmHudScaleLimit() : 1.5;
                var ns = Math.min(hi, Math.max(0.3, cur + step));
                /* a spread never lowers the stored value: on a phone the top is 1 or 0.9, so a spread
                 * over a stored 1.1 (shown at the top) wrote and saved the top */
                var st = Number(defaultSettings.hudScale);
                if (step > 0 && isFinite(st) && st > ns) ns = st;
                defaultSettings.hudScale = ns;
                if (typeof ogario !== 'undefined') ogario.hudScale = ns;
                /* the Theme > HUD scale path: the in-game HUD follows (only the menu did) and the value
                 * is saved (it was lost on reload unless another theme change saved it) */
                var S = window.Settings;
                if (S && typeof S.setHudScale === 'function') S.setHudScale(); /* queues the menu fit */
                else if (window.lmMenuFit && window.lmMenuFit.queue) window.lmMenuFit.queue(); /* once per frame while pinching */
                /* the Theme tab's HUD scale range input; shown: a number, the DOM turns it into text (the
                 * cast). They and the label show the scale drawn on this screen: a stored 1.1 above a 0.9
                 * top is drawn at 0.9 (it showed 110%); the stored value stays */
                var shown = Math.min(ns, hi);
                var sl = /** @type {HTMLInputElement | null} */ ((document.getElementById('hudScale-slider')) as HTMLInputElement | null), sv = document.getElementById('hudScale-value');
                if (sl) sl.value = /** @type {string} */ ((/** @type {unknown} */ (((shown)) as unknown)) as string);
                if (sv) sv.textContent = String(Math.round(shown * 100) / 100);
                /* nothing changed: no save (a save queued by an earlier step stays) */
                if (ns !== st) {
                    clearTimeout(hudSaveT);
                    hudSaveT = setTimeout(function () { if (S && typeof S.saveThemeSettings === 'function') S.saveThemeSettings(); }, 600);
                }
                zP.textContent = '🔍 ' + T('misc.mobile.hudZoom', [Math.round(shown * 100)]);
            }
        }
        /* The open menu (#overlays, the whole screen) lies over the canvas, so a pinch there never
         * reached the canvas handlers and the HUD zoom did nothing: the menu layer takes it too. */
        var menuLayer = document.getElementById('overlays'), mDist = 0;
        if (menuLayer) {
            menuLayer.addEventListener('touchstart', function (e) {
                mDist = e.touches.length === 2 && isMenuVisible() ? dist(e.touches[0], e.touches[1]) : 0;
            }, { passive: true });
            menuLayer.addEventListener('touchmove', function (e) {
                if (!mDist || e.touches.length !== 2 || !isMenuVisible()) return;
                e.preventDefault();
                var nd = dist(e.touches[0], e.touches[1]);
                if (Math.abs(nd - mDist) > 4) {
                    hudPinch(nd - mDist);
                    mDist = nd;
                    zP.classList.add('on');
                    clearTimeout(/** @type {number | undefined} */ ((zT) as number | undefined)); /* (null clears nothing) */
                    zT = setTimeout(function () { zP.classList.remove('on'); }, 400);
                }
            }, { passive: false });
            menuLayer.addEventListener('touchend', function (e) { if (e.touches.length < 2) mDist = 0; }, { passive: true });
            menuLayer.addEventListener('touchcancel', function () { mDist = 0; }, { passive: true });
        }

        canvas.addEventListener('touchend', function (e) {
            if (e.targetTouches.length < 2) {
                /* pinch over with one finger still down: that finger steers again */
                if (pOn && e.targetTouches.length === 1 && jId === null && !chatOn && inJoyZone(e.targetTouches[0].clientX, e.targetTouches[0].clientY)) {
                    var t = e.targetTouches[0];
                    mbClearAim();
                    jId = t.identifier;
                    /* B2: use the same origin logic as the initial touchstart so a
                     * fixed joystick stays fixed after a pinch gesture ends */
                    if (prefs.fixedJoystick) {
                        var jz = joyZone;
                        org.x = jz ? (jz.l + jz.r) / 2 : window.innerWidth * 0.2;
                        org.y = jz ? (jz.t + jz.b) / 2 : window.innerHeight * 0.7;
                    } else {
                        org.x = t.clientX; org.y = t.clientY;
                    }
                    if (prefs.targetMode) mbAim = { id: jId, target: true, x: t.clientX, y: t.clientY };
                    else jShow(org.x, org.y, prefs.fixedJoystick ? t.clientX : org.x, prefs.fixedJoystick ? t.clientY : org.y);
                }
                pOn = false; pDist = 0;
            }
        }, { passive: true });

        /* ═══════════════════════════════════════════════════════
         *  HAPTIC FEEDBACK
         * ═══════════════════════════════════════════════════════ */
        /** @param {number | number[]} pattern */
        function vibrate(pattern: number | number[]) {
            /* "No vibration": the phone buzzed on every death and chat message with no way to stop it */
            if (prefs.muteVibration && pattern !== 10) return; /* 10 ms = the opt-in Split/Feed tap */
            try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { }
        }

        /* Death / losing — watch #stats becoming visible */
        (function () {
            var statsEl = document.getElementById('stats');
            if (!statsEl) return;
            var wasHidden = statsEl.style.display === 'none' || !statsEl.offsetParent;
            new MutationObserver(function () {
                /* (statsEl: checked above) */
                var isVisible = /** @type {HTMLElement} */ ((statsEl) as HTMLElement).style.display !== 'none' && /** @type {HTMLElement} */ ((statsEl) as HTMLElement).offsetParent !== null;
                if (isVisible && wasHidden) {
                    vibrate([100, 50, 100]); // double buzz — "ouch"
                }
                wasHidden = !isVisible;
            }).observe(statsEl, { attributes: true, attributeFilter: ['style', 'class'] });
        })();

        /* New chat message — watch #messages for new children */
        (function () {
            var msgList = document.getElementById('messages');
            if (!msgList) return;
            new MutationObserver(function (mutations) {
                for (var i = 0; i < mutations.length; i++) {
                    if (mutations[i].addedNodes.length > 0) {
                        vibrate([30, 20, 30]); // light double tap
                        break;
                    }
                }
            }).observe(msgList, { childList: true });
        })();

        /* ═══════════════════════════════════════════════════════
         *  MINIMAP TAP-TO-TOGGLE (small ↔ full size)
         * ═══════════════════════════════════════════════════════ */
        (function () {
            var mm = document.getElementById('minimap-hud');
            if (!mm) return;
            var expanded = false, placeT = 0;
            // The mobile stylesheet uses !important, so inline writes must be !important too
            hudTaps();
            mm.addEventListener('touchstart', function (e) {
                e.stopPropagation();
                /* a tap on a button row placed above the minimap (shortcuts, images, commands,
                 * scripts, administration: its .hud children) is only that button's; it may show
                 * or hide another row, so 4x / 16x are placed again above the rows */
                /* a touch's target is an element */
                var t = /** @type {Element | null} */ ((e.target) as Element | null);
                if (t && t.closest && t.closest('#minimap-hud > .hud')) {
                    clearTimeout(placeT);
                    placeT = setTimeout(repositionButtons, 300);
                    return;
                }
                expanded = !expanded;
                /* Split / Feed and 4x / 16x are placed from the minimap's box: place them again once
                 * its .25 s scale change is done (a ResizeObserver does not see a transform, so the
                 * enlarged minimap covered them until the 5 s poll) */
                clearTimeout(placeT);
                placeT = setTimeout(repositionButtons, 300);
                /* a minimap moved by a HUD layout: 2x of its layout size, kept on screen */
                var he = window.LMHudEditor;
                if (he && he.owns && he.owns('minimap')) { he.boost('minimap', expanded ? 2 : 0); return; }
                // collapse back to the base scale (0.5, or the tablet value set by tabletAware)
                /* (mm: checked above) */
                /** @type {HTMLElement} */ ((mm) as HTMLElement).style.setProperty('transform', expanded ? 'scale(1)' : 'scale(' + (/** @type {HTMLElement} */ ((mm) as HTMLElement).dataset.lmBaseScale || '0.5') + ')', 'important');
            }, { passive: true });
        })();


        /* HUD auto-fade removed — only mobile buttons fade, not leaderboard/teamboard/minimap */

        /* ═══════════════════════════════════════════════════════
         *  HELPERS
         * ═══════════════════════════════════════════════════════ */
        /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @returns {HTMLElementTagNameMap[K]} */
        function mk<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K] { return document.createElement(tag); }

        /* Texts come from the language packs (developers/i18n/src/misc.json). tx() marks them with
         * data-i18n, so a language change (LMi18n.setLang applies the whole page) updates them. */
        /** @param {string} key @param {unknown} [vars] @returns {string} */
        function T(key: string, vars?: unknown): string { return window.lmT ? window.lmT(key, vars) : key; }
        /** @param {unknown} s */
        function escH(s: unknown) { return String(s).replace(/[&<>"]/g, function (c) { return /** @type {Record<string, string>} */ (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]; }); }
        /** @param {string} key @param {string} [cls] */
        function tx(key: string, cls?: string) {
            return '<span' + (cls ? ' class="' + cls + '"' : '') + ' data-i18n="' + key + '">' + escH(T(key)) + '</span>';
        }

        /** @param {string} icon @param {string | null} label @param {boolean} isUtil */
        function mkb(icon: string, label: string | null, isUtil: boolean) {
            var b = mk('div');
            b.className = 'lm-b ' + (isUtil ? 'lm-u' : 'lm-a');
            if (label)
                b.innerHTML = '<div class="lm-bi"><span class="i">' + icon + '</span>' + tx(label, 'l') + '</div>';
            else
                b.textContent = icon;
            return b;
        }

        /** @param {string} icon */
        function mks(icon: string) {
            var b = mk('div');
            b.className = 'lm-b lm-s';
            b.textContent = icon;
            return b;
        }

        /** @param {number} x @param {number} y */
        function mouseAt(x: number, y: number) {
            /* (canvas: boot() returns without one) */
            /** @type {HTMLElement} */ ((canvas) as HTMLElement).dispatchEvent(new MouseEvent('mousemove', {
                clientX: x, clientY: y, bubbles: true, cancelable: true
            }));
        }

        /* the cell you control on screen (the core's lmPlayerPoint), filled again at each use */
        var cellPt = { x: 0, y: 0, mass: 0 };
        /* the cursor on the cell you control, so it stops ("Stop on release", the editor's pause):
         * the screen centre is the camera, between the players with "View on middle of the
         * players", and the cell ran on toward it */
        function mouseAtCell() {
            var p = typeof window.lmPlayerPoint === 'function' ? window.lmPlayerPoint(false, true, cellPt) : null;
            mouseAt(p ? p.x : window.innerWidth / 2, p ? p.y : window.innerHeight / 2);
        }

        /** @param {HTMLElement} t @param {number} dy @param {number} cx @param {number} cy */
        function wheel(t: HTMLElement, dy: number, cx: number, cy: number) {
            /** @type {WheelEventInit} */
            var o: WheelEventInit = { deltaY: dy, deltaMode: 0, clientX: cx, clientY: cy, bubbles: true, cancelable: true };
            t.dispatchEvent(new WheelEvent('wheel', o));
            o.detail = dy > 0 ? 1 : -1;
            t.dispatchEvent(new WheelEvent('mousewheel', o));
            // Firefox: game listens for DOMMouseScroll on document (ogario.v4.js:15358)
            try {
                /* Firefox's old scroll event: detail and axis are written on a plain Event */
                var ff = /** @type {Event & { detail?: number, axis?: number }} */ ((new Event('DOMMouseScroll', {bubbles:true, cancelable:true})) as Event & { detail?: number, axis?: number });
                /* same as the Chrome path: there the game reads wheelDelta (= -deltaY) / -120,
                 * i.e. dy / 120. A full +-1 step with the opposite sign zoomed the wrong way and
                 * far too fast on Firefox. */
                ff.detail = dy / 120;
                ff.axis = 2; // vertical
                document.dispatchEvent(ff);
            } catch(e) {}
        }

        /** @param {Touch} a @param {Touch} b */
        function dist(a: Touch, b: Touch) {
            var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
            return Math.sqrt(dx * dx + dy * dy);
        }

        /** @param {TouchList} list @param {number | null} id @returns {Touch | null} */
        function tById(list: TouchList, id: number | null): Touch | null {
            if (id === null) return null;
            for (var i = 0; i < list.length; i++) if (list[i].identifier === id) return list[i];
            return null;
        }

        /** @param {number} ox @param {number} oy @param {number} ix @param {number} iy */
        function jShow(ox: number, oy: number, ix: number, iy: number) {
            jO.style.display = 'block'; jO.style.left = ox + 'px'; jO.style.top = oy + 'px';
            jI.style.display = 'block'; jI.style.left = ix + 'px'; jI.style.top = iy + 'px';
        }
        function jHide() { jO.style.display = 'none'; jI.style.display = 'none'; }

        /* inputs keep their long-press menu (paste a party code / nick); the target is an element */
        document.addEventListener('contextmenu', function (e) { if (!e.target || !/^(INPUT|TEXTAREA)$/.test(/** @type {Element} */ ((e.target) as Element).tagName)) e.preventDefault(); });
        document.body.addEventListener('touchmove', function (e) {
            if (e.target === canvas || e.target === document.body) e.preventDefault();
        }, { passive: false });

        console.log('%c LM Mobile v4.0 %c Touch controls loaded ',
            'background:linear-gradient(135deg,#01d9cc,#00243e);color:#fff;font-weight:bold;padding:4px 10px;border-radius:4px 0 0 4px;font-family:Ubuntu,sans-serif',
            'background:#00243e;color:#01d9cc;padding:4px 10px;border-radius:0 4px 4px 0;font-family:Ubuntu,sans-serif');

        /* (double-tap split removed — user preference) */

        /* ═══════════════════════════════════════════════════════
         *  AUTO-HIDE LEFT BUTTONS DURING GAMEPLAY
         *  Fade to 10% when touching canvas, restore after 3s idle
         * ═══════════════════════════════════════════════════════ */
        var _fadeTimer = /** @type {number | null} */ ((null) as number | null);
        rootL.style.transition = 'opacity .4s ease';

        canvas.addEventListener('touchstart', function () {
            if (isMenuVisible()) return;
            rootL.style.opacity = String(prefs.hudFade);
            if (_fadeTimer) clearTimeout(_fadeTimer);
            _fadeTimer = setTimeout(function () {
                rootL.style.opacity = leftOpacity();
            }, 3000);
        }, { passive: true });
        canvas.addEventListener('touchend', function () {
            if (_fadeTimer) clearTimeout(_fadeTimer);
            _fadeTimer = setTimeout(function () {
                rootL.style.opacity = leftOpacity();
            }, 3000);
        }, { passive: true });
        // Any button tap instantly restores full opacity
        [bMenu, bChat, bAI, bPaus].forEach(function (b) {
            b.addEventListener('touchstart', function () {
                rootL.style.opacity = leftOpacity();
                if (_fadeTimer) clearTimeout(_fadeTimer);
            }, { passive: true });
        });

        /* ═══════════════════════════════════════════════════════
         *  COMPACT STATS OVERLAY + CONNECTION DOT
         *  Replaces verbose #stats-hud with "mass · cells/16 🟢 42ms"
         *  Tap to expand shows original full stats.
         *  Automatically positions below #top5-hud (teamboard)
         *  when it is visible, so they never overlap.
         *  Respects desktop showStats toggle: hidden when stats off.
         * ═══════════════════════════════════════════════════════ */
        (function compactStats() {
            var mStats = mk('div');
            mStats.id = 'lm-stats';
            document.body.appendChild(mStats);

            var massSpan = mk('span');
            var dot = mk('span');
            dot.style.cssText = 'margin-left:6px;opacity:.8';
            mStats.appendChild(massSpan);
            mStats.appendChild(dot);

            mStats.addEventListener('touchstart', function (e) {
                e.preventDefault();
                var orig = document.getElementById('stats-hud');
                if (orig) {
                    var expanded = orig.style.getPropertyValue('display') !== 'block';
                    orig.style.setProperty('display', expanded ? 'block' : 'none', 'important');
                    /* the expanded stats (and the multibox roster in it) above the teamboard
                     * (#top5-hud), which sits over their top rows */
                    if (expanded) orig.style.setProperty('z-index', '100', 'important');
                    else orig.style.removeProperty('z-index');
                    var app = window.application;
                    if (app && typeof app.displayStats === 'function') app.displayStats();
                }
            }, { passive: false });

            /* position #lm-stats below the teamboard (#top5-hud) when it is
             * visible, otherwise at the CSS default (top:4px).  Also respect
             * the desktop "Show game stats" toggle: hide the compact overlay
             * when stats are turned off.  Runs every 500 ms together with the
             * data refresh — cheap because DOM writes are skipped when the
             * value hasn't changed. */
            var _prevTop = '';
            var _prevVis = '';
            function positionStats() {
                /* desktop "Show game stats" toggle */
                var statsOff = typeof defaultmapsettings !== 'undefined' && defaultmapsettings.showStats === false;
                var vis = statsOff ? 'none' : '';
                if (_prevVis !== vis) { mStats.style.display = vis; _prevVis = vis; }
                if (statsOff) return;

                var t5 = document.getElementById('top5-hud');
                var newTop;
                if (t5 && t5.offsetParent !== null && t5.style.display !== 'none') {
                    /* t5 is scaled 0.75× with transform-origin: top left, so the
                     * visual bottom = top + offsetHeight × scale */
                    /* no data-lm-base-scale: parseFloat(undefined) is NaN, so 0.75 (the cast) */
                    var scale = parseFloat(/** @type {string} */ ((t5.dataset.lmBaseScale) as string)) || 0.75;
                    newTop = Math.round(t5.offsetTop + t5.offsetHeight * scale + 4) + 'px';
                } else {
                    newTop = '4px';
                }
                if (_prevTop !== newTop) { mStats.style.top = newTop; _prevTop = newTop; }
            }

            setInterval(function () {
                // Mass + cells
                var mass = 0, cells = 0, maxCells = 16;
                if (typeof ogario !== 'undefined') mass = ogario.playerMass || 0;
                else if (typeof legendmod !== 'undefined') mass = legendmod.playerMass || 0;
                if (typeof legendmod !== 'undefined' && legendmod.playerCells)
                    cells = legendmod.playerCells.length;
                else if (typeof LM !== 'undefined' && LM.playerCells)
                    cells = LM.playerCells.length;
                /* steering a multibox unit: that unit's mass and cells (lmActiveUnit), not the
                 * main player's (0 after the main player died) */
                var mbSel = window.multiboxPlayerEnabled && typeof window.lmActiveUnit === 'function' ? window.lmActiveUnit() : null;
                if (mbSel && mbSel.number) { mass = mbSel.mass; cells = mbSel.cells.length; }

                /* write only on change (500 ms timer; an unchanged write still relayouts) */
                var massText = mass > 0 ? mass + ' \u00b7 ' + cells + '/' + maxCells : '';
                if (massSpan.textContent !== massText) massSpan.textContent = massText;

                /* Ping: the value the desktop stats line shows (the controlled multibox
                 * unit's own ping, else the main connection's drawRender.ping); the
                 * desktop stats line is hidden on phones, so this is their only ping */
                var ping = 0;
                var mbUnit = window.multiboxPlayerEnabled && typeof getActiveSpect === 'function' ? getActiveSpect(window.multiboxPlayerEnabled) : null;
                if (mbUnit && mbUnit.ping != null) ping = +mbUnit.ping || 0;
                else if (window.drawRender) ping = +window.drawRender.ping || 0;
                /* no ping while a replay plays, like the desktop stats line: the replay
                 * socket answers no ping of this page (the value left is the old live one) */
                if (window.legendmod && String(window.legendmod.ws || '').indexOf('replay') !== -1) ping = 0;

                var dotText = '';
                if (ping > 0) {
                    var icon = ping <= 80 ? '\ud83d\udfe2' : ping <= 200 ? '\ud83d\udfe1' : '\ud83d\udd34';
                    dotText = icon + ' ' + Math.round(ping) + 'ms';
                }
                if (dot.textContent !== dotText) dot.textContent = dotText;

                positionStats();
            }, 500);
            /* initial position on load */
            positionStats();
        })();

        /* ═══════════════════════════════════════════════════════
         *  DYNAMIC BUTTON POSITIONING (collision-free)
         *  Reads minimap's actual position and places buttons
         *  relative to it. Adapts to any screen size.
         * ═══════════════════════════════════════════════════════ */
        function repositionButtons() {
            var mm = document.getElementById('minimap-hud');
            var vw = window.innerWidth;
            var vh = window.innerHeight;
            var GAP = 8;

            var r = mm ? mm.getBoundingClientRect() : null;
            /* a HUD layout moved the minimap away from the bottom right: the buttons keep their
             * own corner instead of following it (they would end up off screen) */
            var he = window.LMHudEditor;
            if (r && he && he.owns && he.owns('minimap') && (r.left + r.width / 2 < vw / 2 || r.top + r.height / 2 < vh / 2)) r = null;
            /* A 0-sized or off-screen rect is a hidden minimap (option off, HUD hidden): the
             * fallback, as without one. Returning kept the buttons around the old minimap spot.
             * This runs every 2.5 s and on resize/rotation, so they move back once it shows. */
            if (r && !(r.width < 10 || r.height < 10 || r.right < 0 || r.bottom < 0)) {
                // SPLIT/FEED: column to LEFT of minimap, bottom-aligned at 4px
                var rRight = vw - r.left + GAP;
                rootR.style.right = rRight + 'px';
                rootR.style.bottom = '4px';

                // 4×/16×: row ABOVE minimap, aligned to right edge
                /* and above the button rows shown over its top edge (shortcuts, images, commands,
                 * scripts, administration: absolutely placed children, outside its own box) */
                var top = r.top;
                /* (r is only set with a minimap) */
                for (var ci = 0, kids = /** @type {HTMLElement} */ ((mm) as HTMLElement).children; ci < kids.length; ci++) {
                    if (!kids[ci].classList.contains('hud')) continue;
                    var kq = kids[ci].getBoundingClientRect();
                    if (kq.width >= 1 && kq.height >= 1 && kq.top < top && kq.bottom <= r.top + 2) top = kq.top;
                }
                var smBottom = vh - top + 6;
                smallR.style.right = Math.max(4, vw - r.right) + 'px';
                smallR.style.left = 'auto';
                smallR.style.bottom = smBottom + 'px';
            } else {
                // Fallback: no minimap, or a hidden one
                rootR.style.right = '14px';
                rootR.style.bottom = '4px';
                smallR.style.right = '14px';
                smallR.style.left = 'auto';
                smallR.style.bottom = '160px';
            }
            /* The left row ends before the right-hand controls at the bottom (Split / Feed, the minimap)
             * and wraps upward from there: with the optional buttons on (quick chat, multibox, ping,
             * zoom, free spectate) it ran under Feed, and on a 640 px wide phone past the screen edge.
             * The usual row is shorter than the space, so it stays as it was. */
            var lim = vw - 4;
            [rootR, mm].forEach(function (el) {
                if (!el) return;
                var q = el.getBoundingClientRect();
                if (q.width >= 1 && q.height >= 1 && q.bottom > vh - 120 && q.left < lim) lim = q.left;
            });
            var dmw = Math.floor(Math.max(48, (lim - 8 - drawer.getBoundingClientRect().left) / (prefs.btnScale || 1))) + 'px';
            if (drawer.style.maxWidth !== dmw) drawer.style.maxWidth = dmw;
            /* controls placed in the control editor are not in these groups: they only get
             * clamped to the (maybe rotated or resized) screen */
            layoutRefresh();
            fitLeaderboard();
            if (typeof mbPlaceTrigger === 'function') mbPlaceTrigger();
        }

        /* The leaderboard (top right) and its mass/sector column end above the touch controls
         * and the minimap below them. Expanding Land sends 20 rows: at the normal size they ran
         * down over SPLIT/FEED, 4x/16x and the minimap. Rows get tighter and the box smaller
         * until it fits, never below half size; every row stays. A HUD layout that places the
         * leaderboard sizes it itself. Runs with repositionButtons (resize, rotation, 2.5 s). */
        function fitLeaderboard() {
            var lb = /** @type {LmMobileLeaderboard | null} */ ((document.getElementById('leaderboard-hud')) as LmMobileLeaderboard | null);
            if (!lb) return;
            var he = window.LMHudEditor;
            var hudOwns = he && he.owns && he.owns('leaderboard');
            /* Compact leaderboard (gear panel option): 5 rows, a tap shows 10, then all, then 5 again.
             * The names (#leaderboard-positions) and the mass/sector column (#leaderboard-data) hide the
             * same rows. Your own rows stay: your place when you are lower down and the player / bot
             * count (class "me"; they were hidden from the 6th row on). Done before the fit below, which
             * measured the full height and drew a compact leaderboard smaller than needed. */
            var pos = lb.querySelector('#leaderboard-positions');
            var dta = lb.querySelector('#leaderboard-data');
            /* the rows are spans */
            var posRows = /** @type {NodeListOf<HTMLElement> | HTMLElement[]} */ ((pos ? pos.querySelectorAll(':scope > span') : []) as NodeListOf<HTMLElement> | HTMLElement[]);
            var dtaRows = /** @type {NodeListOf<HTMLElement> | HTMLElement[]} */ ((dta ? dta.querySelectorAll(':scope > span') : []) as NodeListOf<HTMLElement> | HTMLElement[]);
            var rowCount = posRows.length;
            var compactOn = prefs.lbCompact && lb._lmExpanded < 2;
            var visibleCount = lb._lmExpanded === 1 ? 10 : 5;
            for (var ri = 0; ri < rowCount; ri++) {
                var hide = compactOn && ri >= visibleCount && !posRows[ri].classList.contains('me');
                var dsp = hide ? 'none' : '';
                if (posRows[ri].style.display !== dsp) posRows[ri].style.display = dsp;
                if (ri < dtaRows.length && dtaRows[ri].style.display !== dsp) dtaRows[ri].style.display = dsp;
            }
            /* A4: compact leaderboard applies even when the HUD editor owns position —
             * scaling is skipped but row visibility still applies */
            if (!hudOwns) {
                /* no data-lm-base-scale: parseFloat(undefined) is NaN, so 0.75 (the cast) */
                var base = parseFloat(/** @type {string} */ ((lb.dataset.lmBaseScale) as string)) || 0.75, s = base;
                var r = lb.getBoundingClientRect();
                if (!(r.width >= 1 && r.height >= 1)) return; /* leaderboard turned off */
                var data = document.getElementById('leaderboard-data');
                /* unscaled size; the mass column is drawn to the left of the box */
                var left = r.right - (lb.offsetWidth + (data ? data.offsetWidth : 0)) * base;
                var top = Infinity, c = window._lmMobileHost ? window._lmMobileHost.controls() : {};
                /* #minimap-hud and the controls below the box; a page without #minimap-hud skips it */
                /** @type {HTMLElement[]} */
                var els: HTMLElement[] = [];
                var mm = document.getElementById('minimap-hud');
                if (mm) els.push(mm);
                for (var k in c) {
                    if (!c[k] || (k === 'multibox' && (c[k].parentNode === document.body || (typeof drawer !== 'undefined' && c[k].parentNode === drawer)))) continue;
                    els.push(c[k]);
                }
                els.forEach(function (el) {
                    var q = el.getBoundingClientRect();
                    if (q.width >= 1 && q.height >= 1 && q.right > left && q.left < r.right && q.top > r.top + 8 && q.top < top) top = q.top;
                });
                /* (lb: checked above) */
                var height = function () { return Math.max(/** @type {LmMobileLeaderboard} */ ((lb) as LmMobileLeaderboard).offsetHeight, data ? data.offsetTop + data.offsetHeight : 0); };
                lb.classList.remove('lm-lb-fit');
                if (top < Infinity && height() * base > top - r.top - 6) {
                    lb.classList.add('lm-lb-fit');
                    s = Math.max(0.5, Math.min(base, (top - r.top - 6) / height()));
                }
                var t = 'scale(' + Math.round(s * 1000) / 1000 + ')';
                if (lb.style.getPropertyValue('transform') !== t) lb.style.setProperty('transform', t, 'important');
            }
        }
        /* the compact leaderboard preference, from one place (its switch, the stored preferences read again, the start):
         * with it on a tap on the leaderboard changes its rows, so the leaderboard takes taps then */
        function applyLbCompact() {
            if (!document.getElementById('leaderboard-hud')) return;
            hudTaps();
            fitLeaderboard();
        }
        /* The minimap (a tap enlarges it) and the compact leaderboard (a tap changes its rows) take
         * taps through inline !important styles, which a stylesheet rule cannot turn off: none while
         * the main menu is open, where on a 640x360 phone they lay over skin slots and buttons */
        function hudTaps() {
            var menu = document.body.classList.contains('lm-menu');
            var pe = /** @param {HTMLElement | null} el @param {string | null} v */ function (el: HTMLElement | null, v: string | null) {
                if (!el) return;
                if (v === null) { if (el.style.getPropertyValue('pointer-events')) el.style.removeProperty('pointer-events'); }
                else if (el.style.getPropertyValue('pointer-events') !== v) el.style.setProperty('pointer-events', v, 'important');
            };
            pe(document.getElementById('minimap-hud'), menu ? 'none' : 'auto');
            pe(document.getElementById('leaderboard-hud'), prefs.lbCompact ? (menu ? 'none' : 'auto') : null);
        }
        /* M5: Tap leaderboard to toggle compact/expanded */
        (function () {
            var lb = /** @type {LmMobileLeaderboard | null} */ ((document.getElementById('leaderboard-hud')) as LmMobileLeaderboard | null);
            if (!lb) return;
            lb._lmExpanded = 0;
            applyLbCompact();
            lb.addEventListener('touchstart', function (e) {
                if (!prefs.lbCompact) return;
                /* a tap on a player's mass / sector entry targets that player (its click): it does not
                 * also change the rows (that hid the tapped row or took a second action) */
                var t = /** @type {Element | null} */ ((e.target) as Element | null);
                if (t && t.closest && t.closest('.lb-data')) return;
                e.stopPropagation();
                /* cycle: compact (5) → top 10 → all → compact */
                /* (lb: checked above) */
                /** @type {LmMobileLeaderboard} */ ((lb) as LmMobileLeaderboard)._lmExpanded = (/** @type {LmMobileLeaderboard} */ ((lb) as LmMobileLeaderboard)._lmExpanded + 1) % 3;
                fitLeaderboard();
            }, { passive: true });
        })();

        /* ═══════════════════════════════════════════════════════
         *  CONTROL EDITOR HOOKS (LMmobile-editor.js)
         *  Without a saved layout ('lm-mobile-layouts') the editor file is not even loaded
         *  and nothing here changes how the controls behave.
         * ═══════════════════════════════════════════════════════ */
        var layoutHook = /** @type {(() => void) | null} */ ((null) as (() => void) | null); /* set by the editor while a custom layout is in use */
        var joyZone = /** @type {LmMobileJoyZone | null} */ ((null) as LmMobileJoyZone | null);    /* {l, t, r, b} in px: the joystick starts only inside (null = anywhere) */
        /** @param {number} x @param {number} y */
        function inJoyZone(x: number, y: number) {
            return !joyZone || (x >= joyZone.l && x <= joyZone.r && y >= joyZone.t && y <= joyZone.b);
        }
        function layoutRefresh() {
            if (layoutHook) { try { layoutHook(); } catch (e) { } }
        }
        /* a control's place when the layout does not move it */
        /** @param {string} id @param {HTMLElement | null} el */
        function ctlHome(id: string, el: HTMLElement | null) {
            if (!el) return;
            if (id === 'split') rootR.insertBefore(el, rootR.firstChild);
            else if (id === 'feed') rootR.appendChild(el);
            else if (id === 'x4') smallR.insertBefore(el, smallR.firstChild);
            else if (id === 'x16') smallR.appendChild(el);
            else if (id === 'menu') rootL.insertBefore(el, rootL.firstChild);
            else if (id === 'gear') drawer.insertBefore(el, sp);
            else if (id === 'multibox') {
                if (el.parentNode !== document.body) document.body.appendChild(el);
                el.style.position = 'fixed';
                el.style.left = '';
                el.style.top = '';
                el.style.visibility = '';
                el.style.pointerEvents = '';
                el.style.opacity = '';
                el.style.transform = '';
                mbPlaceTrigger();
            }
            else drawerInsert(el);
        }
        var edLoading = false, edQueue = /** @type {(() => void)[]} */ (([]) as (() => void)[]);
        /** @param {() => void} [cb] */
        function loadEditor(cb?: () => void) {
            if (window.LMMobileEditor && window.LMMobileEditor.ready) { if (cb) cb(); return; }
            if (cb) edQueue.push(cb);
            if (edLoading) return;
            edLoading = true;
            var s = mk('script');
            s.src = /\/LMmobile\.js(\?|$)/.test(_lmmSrc) ? _lmmSrc.replace(/\/LMmobile\.js/, '/LMmobile-editor.js')
                : 'https://www.legendmod.ml/LMmobile/LMmobile-editor.js?v=' + (window.OgVer || '');
            s.charset = 'utf-8';
            s.onload = function () {
                edLoading = false;
                var q = edQueue; edQueue = [];
                q.forEach(function (f) { try { f(); } catch (e) { } });
            };
            s.onerror = function () { edLoading = false; edQueue = []; };
            document.head.appendChild(s);
        }
        function openEditor() {
            sp.classList.remove('on');
            rootL.style.opacity = leftOpacity();
            loadEditor(function () { if (window.LMMobileEditor && window.LMMobileEditor.open) window.LMMobileEditor.open(); });
        }
        window._lmMobileHost = {
            prefs: prefs,
            root: { left: rootL, right: rootR, small: smallR, drawer: drawer },
            controls: function () {
                return { split: bSplit, feed: bFeed, x4: bDbl, x16: b16, multibox: bMb,
                    q1: quickBtns[0] || null, q2: quickBtns[1] || null, q3: quickBtns[2] || null, q4: quickBtns[3] || null,
                    chat: bChat, ping: bPing || null, wave: bWave, autoplay: bAI, pause: bPaus,
                    rewind: bRwd, forward: bFwd, gear: bCfg, menu: bMenu,
                    zoomIn: bZoomIn || null, zoomOut: bZoomOut || null, freeSpec: bFreeSpec || null,
                    respawn: bResp || null };
            },
            home: ctlHome,
            setJoyZone: /** @param {LmMobileJoyZone | null} z */ function (z: LmMobileJoyZone | null) { joyZone = z || null; },
            setHook: /** @param {(() => void) | null} fn */ function (fn: (() => void) | null) { layoutHook = typeof fn === 'function' ? fn : null; },
            reposition: function () { repositionButtons(); },
            /* the stored preferences changed (a script or check): apply them now */
            reloadPrefs: function () { reloadPrefs(); },
            /* the editor covers the screen: no held feed, no joystick, the cell stops */
            pauseInput: function () {
                releaseHeld();
                mouseAtCell();
            },
            syncMultibox: function () {
                mbSig = '';
                mbLayoutSig = '';
                syncMbIndicator();
            },
            openEditor: openEditor
        };
        try { if (localStorage.getItem('lm-mobile-layouts')) loadEditor(); } catch (e) { }

        buildMbButton();
        repositionButtons();
        /* M6: Use ResizeObserver on the minimap and canvas for immediate layout updates,
         * with a 5s fallback poll for edge cases (HUD editor, game state changes). */
        var rpTimer = /** @type {number | null} */ ((null) as number | null);
        function debouncedReposition() {
            if (rpTimer) return;
            rpTimer = requestAnimationFrame(function () { rpTimer = null; repositionButtons(); });
        }
        (function () {
            if (typeof ResizeObserver !== 'undefined') {
                var ro = new ResizeObserver(debouncedReposition);
                ro.observe(canvas);
                var mm = document.getElementById('minimap-hud');
                if (mm) ro.observe(mm);
                var lb = document.getElementById('leaderboard-hud');
                if (lb) ro.observe(lb);
            }
            /* Reduced fallback: 5s instead of 2.5s since ResizeObserver catches most changes */
            setInterval(function () { if (!document.hidden) repositionButtons(); }, 5000);
        })();
        window.addEventListener('resize', repositionButtons);
        window.addEventListener('orientationchange', function () {
            /* Single rAF ensures layout is complete after rotation */
            requestAnimationFrame(function() {
                repositionButtons();
                /* Second pass after browser settles */
                requestAnimationFrame(repositionButtons);
            });
        });

        /* ═══════════════════════════════════════════════════════
         *  FULLSCREEN ↔ MENU SYNC  (M1: event-driven, replaces 500ms poll)
         *  helloContainer hidden → enter fullscreen (always)
         *  helloContainer visible → exit fullscreen (browser only)
         *  A MutationObserver on #overlays fires immediately on menu show/hide,
         *  with a lightweight 2s fallback for edge cases (jQuery .stop().hide()).
         * ═══════════════════════════════════════════════════════ */
        var _prevMenuVisible = isMenuVisible();
        /* Split/Feed/4x/16x sat above the menu (z-index) and ate its taps; hide them there */
        document.body.classList.toggle('lm-menu', !!_prevMenuVisible);
        hudTaps();

        function _syncMenuState() {
            var nowVisible = isMenuVisible();
            document.body.classList.toggle('lm-menu', !!nowVisible);
            hudTaps();
            if (nowVisible !== _prevMenuVisible) {
                /* show/hide the portrait overlay on play/death too, not only on rotation */
                checkOrientation();
                if (!nowVisible && !chatOn) {
                    // Menu just hidden (playing/spectating) → fullscreen + wake lock
                    goFullscreenLandscape();
                    // Keep screen on while playing
                    if ('wakeLock' in navigator) {
                        navigator.wakeLock.request('screen').then(function (wl) {
                            /* died before the lock was granted: the menu is up, do not keep the screen on */
                            if (isMenuVisible()) { try { wl.release(); } catch (e) { } return; }
                            window._lmWakeLock = wl;
                        }).catch(function () { });
                    }
                } else if (nowVisible) {
                    /* Menu appeared (died/opened). It no longer leaves fullscreen: getting back in
                     * needs a tap on Play, so with auto-respawn the phone stayed out of fullscreen
                     * (the browser's own back gesture still exits). A held Feed button stops here. */
                    /* held Feed, joystick (the cell does not drift in the menu), pinch, flick, ping */
                    releaseHeld();
                    /* Close chat if open */
                    if (chatOn) chatClose(false);
                    // Release wake lock when not playing
                    if (window._lmWakeLock) {
                        try { window._lmWakeLock.release(); } catch (e) { }
                        window._lmWakeLock = null;
                    }
                }
                _prevMenuVisible = nowVisible;
            }
        }

        /* Primary: MutationObserver on the overlays element (immediate response) */
        (function () {
            var ov = document.getElementById('overlays');
            if (ov) {
                new MutationObserver(function () { _syncMenuState(); })
                    .observe(ov, { attributes: true, attributeFilter: ['style', 'class'] });
            }
            /* jQuery .stop().hide() animates display/opacity on overlays' children too */
            var hc = document.getElementById('helloContainer');
            if (hc && hc !== ov) {
                new MutationObserver(function () { _syncMenuState(); })
                    .observe(hc, { attributes: true, attributeFilter: ['style', 'class'] });
            }
        })();
        /* Fallback: 2s poll catches any transition the observer misses (e.g. jQuery animations
         * that change computed visibility without a style attribute mutation) */
        setInterval(function () {
            if (!document.hidden) _syncMenuState();
        }, 2000);

        // Re-acquire wake lock when tab becomes visible again (browser releases it on hidden)
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'visible' && !isMenuVisible() && 'wakeLock' in navigator) {
                navigator.wakeLock.request('screen').then(function (wl) {
                    /* died before the lock was granted: the menu is up, do not keep the screen on */
                    if (isMenuVisible()) { try { wl.release(); } catch (e) { } return; }
                    window._lmWakeLock = wl;
                }).catch(function () { });
            }
        });

        /* ═══════════════════════════════════════════════════════
         *  TABLET-AWARE SIZING
         *  Screen ≥ 768px = tablet — less aggressive HUD scaling
         * ═══════════════════════════════════════════════════════ */
        (function tabletAware() {
            var minDim = Math.min(window.innerWidth, window.innerHeight);
            if (minDim >= 768) {
                // Tablet: use gentler scaling
                var huds = ['#leaderboard-hud', '#top5-hud', '#stats-hud', '#time-hud'];
                huds.forEach(function (sel) {
                    var el = /** @type {HTMLElement | null} */ ((document.querySelector(sel)) as HTMLElement | null);
                    // the base scale comes from an !important stylesheet rule, not the inline style
                    /* the clock is centred on its left edge */
                    if (el) el.style.setProperty('transform', (sel === '#time-hud' ? 'translateX(-50%) ' : '') + 'scale(0.9)', 'important');
                });
                /* fitLeaderboard shrinks from this size */
                var lbh = /** @type {HTMLElement | null} */ ((document.querySelector('#leaderboard-hud')) as HTMLElement | null);
                if (lbh) lbh.dataset.lmBaseScale = '0.9';
                var mm = /** @type {HTMLElement | null} */ ((document.querySelector('#minimap-hud')) as HTMLElement | null);
                if (mm) {
                    mm.dataset.lmBaseScale = '0.65';
                    mm.style.setProperty('transform', 'scale(0.65)', 'important');
                }
            }
        })();

        /* ═══════════════════════════════════════════════════════
         *  TAP CANVAS TO CLOSE DRAWER
         * ═══════════════════════════════════════════════════════ */
        document.addEventListener('touchstart', function (e) {
            /* the settings panel (opened by the gear) also closes when tapping elsewhere */
            if (!sp.classList.contains('on')) return;
            // If tap is outside the drawer, menu button, and settings panel — close
            if (rootL.contains(/** @type {Node | null} */ ((e.target) as Node | null))) return;
            sp.classList.remove('on');
            rootL.style.opacity = leftOpacity();
        }, { passive: true });

        /* ═══════════════════════════════════════════════════════
         *  KEYBOARD HANDLING (virtual keyboard shifts layout)
         * ═══════════════════════════════════════════════════════ */
        if ('visualViewport' in window && window.visualViewport) {
            /* (the check above: this browser has one) */
            var vv = /** @type {VisualViewport} */ ((window.visualViewport) as VisualViewport);
            vv.addEventListener('resize', function () {
                var kbHeight = window.innerHeight - vv.height;
                /* the chat input is #message-box: keep it above the
                 * keyboard where the keyboard only shrinks the visual viewport (iOS, new Chrome) */
                var mb = document.getElementById('message-box');
                if (mbOpen || mbGesture) mbCancel();
                if (kbHeight > 100) {
                    // Keyboard is open — shift the chat input above it
                    if (mb) { mb.style.setProperty('bottom', (kbHeight + 8) + 'px', 'important'); mb.style.setProperty('top', 'auto', 'important'); }
                } else {
                    /* top: a HUD layout may place the chat input from the top */
                    if (mb) { mb.style.removeProperty('bottom'); mb.style.removeProperty('top'); }
                }
                debouncedReposition();
            });
            vv.addEventListener('scroll', function () {
                if (mbOpen || mbGesture) mbCancel();
                debouncedReposition();
            });
        }

        /* ═══════════════════════════════════════════════════════
         *  LOW-END DEVICE DETECTION
         *  Disable expensive effects on ≤ 4 CPU cores
         * ═══════════════════════════════════════════════════════ */
        (function lowEndCheck() {
            var cores = navigator.hardwareConcurrency || 4;
            if (cores <= 4) {
                // Disable backdrop-filter (expensive on GPU-weak devices)
                var lowCss = document.createElement('style');
                lowCss.textContent = '.lm-b,.lm-u,.lm-s,#lm-sp{backdrop-filter:none!important;' +
                    '-webkit-backdrop-filter:none!important}';
                document.head.appendChild(lowCss);
                // foodSize is not forced here: defaultSettings is the user's theme and gets
                // saved, so a 4-core phone would permanently store foodSize 1.
                console.log('[LM Mobile] Low-end mode: ' + cores + ' cores, blur disabled');
            }
        })();

        /* ═══════════════════════════════════════════════════════
         *  DARK STATUS BAR + THEME COLOR
         * ═══════════════════════════════════════════════════════ */
        (function setThemeColor() {
            var tc = /** @type {HTMLMetaElement | null} */ ((document.querySelector('meta[name="theme-color"]')) as HTMLMetaElement | null);
            if (!tc) {
                tc = document.createElement('meta');
                tc.name = 'theme-color';
                document.head.appendChild(tc);
            }
            tc.content = getComputedStyle(document.documentElement).getPropertyValue('--lm-pc').trim() || '#00243e';

            /* PWA manifest is now in play.html <head> — no need to inject here */
        })();
    }
})();
