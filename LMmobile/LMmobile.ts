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
    function mmNeed<T>(v: T | null | undefined): T { /* the checked non-null cast: a missing value throws, as the cast did */
        if (v == null) throw new TypeError('LMmobile: a needed value is not set');
        return v;
    }
    function mmAsType<T>(node: unknown, type: (abstract new (...args: never[]) => T) | undefined): T | null {
        /* the checked DOM cast (node of type window.HTMLInputElement, ..., else null): LM.utils.asType of
         * utils/object.js, copied as the phone script runs by itself (helperowners.js keeps them equal) */
        return typeof type === 'function' && node instanceof type ? node : null;
    }
    /* Touch-only devices: Windows touch laptops (mouse + touchscreen) keep the desktop UI. A phone is a coarse
     * pointer without any hovering one (any-hover): a phone's stylus (Galaxy S Pen) counts as a fine pointer in
     * Chromium but does not hover, so such a phone stays a phone; a mouse, a trackpad, Samsung DeX with a mouse
     * and the hovering pens of Windows tablets do hover, so they keep the hybrid layout (the same query in
     * play.html's mobile loader, runtime-globals.js isMobile, map-settings.js and app-hud.js).
     * (an old WebView may have no matchMedia: the cast says it can be missing) */
    var _lmmTouchOnly = !!(/** @type {{ matchMedia?: Window['matchMedia'] }} */ ((window) as { matchMedia?: Window['matchMedia'] }).matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches);
    /* A hybrid touchscreen device (play.html's mobile-loader sets _lmTouchHybrid):
     * the controls appear at the first touch and mouse, keyboard and gamepad play stays active
     * simultaneously; the phone-only parts (forced fullscreen landscape, the portrait overlay, the
     * phone menu layout, LM_IS_MOBILE) stay on touch-only devices. */
    if (!_lmmTouchOnly && !window._lmTouchHybrid) return;

    /* ── Global flags for other scripts: touch controls on this page, and phone mode ── */
    /* loaded twice: two sets of buttons, every tap split twice */
    if (window.LM_TOUCH_CONTROLS || window.LM_IS_MOBILE) return;
    window.LM_TOUCH_CONTROLS = true;
    if (_lmmTouchOnly) window.LM_IS_MOBILE = true;
    /* The browser's emulated (compatibility) mouse events after a tap are trusted like a real mouse.
     * The one test of the mouse listeners (world-cell-updates.js, render-scene-gate.js,
     * input-handlers.js):
     * 1) Chromium / WebView: e.sourceCapabilities.firesTouchEvents identifies touch-emulated events directly.
     * 2) Firefox / WebKit (no sourceCapabilities): Pointer Events (pointerdown/pointermove/pointerup) fire
     *    before compatibility mouse events; genuine mouse or pen input sets _lmLastPtrType immediately,
     *    so switching from touch to mouse works with zero delay while synthetic mouse events right after a
     *    touch remain filtered for up to 700 ms.
     * 3) Legacy fallback (neither sourceCapabilities nor PointerEvent): within 700 ms of a touch. */
    var _lmLastTouchAt = 0;
    var _lmLastPtrType = '';
    var _lmTouchSeen = function () { _lmLastTouchAt = Date.now(); _lmLastPtrType = 'touch'; };
    window.addEventListener('touchstart', _lmTouchSeen, { capture: true, passive: true });
    window.addEventListener('touchmove', _lmTouchSeen, { capture: true, passive: true });
    window.addEventListener('touchend', _lmTouchSeen, { capture: true, passive: true });
    window.addEventListener('touchcancel', _lmTouchSeen, { capture: true, passive: true });
    if (typeof window.PointerEvent === 'function') {
        var _lmPtrSeen = function (e: PointerEvent) {
            if (e && e.isTrusted && e.pointerType) {
                _lmLastPtrType = e.pointerType;
                if (e.pointerType === 'touch') _lmLastTouchAt = Date.now();
            }
        };
        window.addEventListener('pointerdown', _lmPtrSeen, { capture: true, passive: true });
        window.addEventListener('pointermove', _lmPtrSeen, { capture: true, passive: true });
        window.addEventListener('pointerup', _lmPtrSeen, { capture: true, passive: true });
    }
    window.lmIsEmulatedMouse = function (e: MouseEvent): boolean {
        if (!e || !e.isTrusted) return false;
        var sc = /** @type {{ sourceCapabilities?: { firesTouchEvents?: boolean } | null }} */ (e as { sourceCapabilities?: { firesTouchEvents?: boolean } | null }).sourceCapabilities;
        if (sc && typeof sc.firesTouchEvents === 'boolean') return sc.firesTouchEvents;
        if (_lmLastPtrType === 'mouse' || _lmLastPtrType === 'pen') return false;
        return Date.now() - _lmLastTouchAt < 700;
    };
    /* drawRender.resizeCanvas gives phones their 2x backing store from this flag (LM_IS_MOBILE, set above). The
     * renderer's init sizes the canvas with it (drawRender.init -> resizeCanvas); a renderer that started before
     * this file sized it without the flag: once more now (#266 FX-UI-12: no 250 ms poll for up to 15 s; before its
     * canvas exists resizeCanvas does nothing and init reads the flag). Phones only: a touch laptop keeps its canvas. */
    if (_lmmTouchOnly) {
        var _lmmR = window.drawRender;
        if (_lmmR && typeof _lmmR.resizeCanvas === 'function') { try { _lmmR.resizeCanvas(); } catch (e) { } }
    }
    /* where this file came from (an HTML <script>, never an SVG one): LMmobile-editor.js and LMmobile-mb.js load from there */
    var _lmmCur = mmAsType(document.currentScript, window.HTMLScriptElement), _lmmSrc = (_lmmCur && _lmmCur.src) || '';
    var _lmmMb = lmmLoadMb();
    function lmmLoadMb(): { loaded: (() => void) | null } {
        /* the multibox switcher (LMmobile-mb.js): downloaded while boot waits for the canvas, installed
         * by boot or, when it arrives later, by loaded() (set by boot); one more try when it fails */
        var hook: { loaded: (() => void) | null } = { loaded: null }, L = window._lmLoader;
        if (L && L.load) {
            L.load('mobileMb', /\/LMmobile\.js(\?|$)/.test(_lmmSrc) ? _lmmSrc.replace(/\/LMmobile\.js/, '/LMmobile-mb.js')
                : 'https://www.legendmod.ml/LMmobile/LMmobile-mb.js')
                .catch(function () { return L && L.retry ? L.retry('mobileMb') : undefined; })
                .then(function () { if (hook.loaded) hook.loaded(); }, function () { });
        }
        return hook;
    }

    /* ═══════════════════════════════════════════════════════════
     *  CSS
     * ═══════════════════════════════════════════════════════════ */
    /* Phones only (touch-only devices): the menu, its windows, the dialogs and the HUD laid out for a
     * small screen. A touch laptop's menu and HUD stay exactly as they are (LM_IS_MOBILE: the core's
     * menu bounds too); it gets only the controls' own styles (css below). Nothing in css may hide,
     * move or rescale a desktop HUD element (loader-contract.js checks it). */
    var phoneCss =
        /* ── helloContainer: fit wider #skins-panel (370-550 px) without clipping or horizontal scrollbar ── */
        '#helloContainer{width:max-content!important;min-width:920px!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch!important}' +
        '.right-container{width:auto!important;min-width:280px!important}' +
        '#overlays{overflow-y:auto!important;-webkit-overflow-scrolling:touch!important}' +
        '#menu-footer{display:none!important}' +
        '#LMPromoLegendFFA,#LMPromo,.modal-backdrop,#leaderboard-menu{display:none!important}' +
        /* windows fit short landscape screens; close crosses big enough for a thumb */
        /* (the dialogs only: module windows with this class scroll inside their own body) */
        /* not the Game Over card: it scrolls inside itself, and a scrolling box around it cut off
         * the death recap shown beside it */
        '.lm-modal-overlay .lm-modal-container{max-height:96vh!important;overflow-y:auto!important}#lm-room-modal{max-height:94vh!important}' +
        /* #219 the windows follow the interface scale (--lm-win-scale, setHudScale: the pinch and the Theme
         * HUD scale; only smaller than designed, lm-ui-scaled is on only then), also those opened later. One
         * box per window, never the full-screen backdrop or overlay (they keep covering the screen), never a
         * window inside another one (no double scale), never the HUD editor or the touch controls editor (not
         * windows of this kind). The scale property comes after the window's own transform: from the top left
         * corner a window centred with translate(-50%,-50%) stays centred and a window placed or dragged by
         * its left / top (Replay Studio) keeps its place under the finger; a box centred by its overlay or
         * wrapper (flex) shrinks about its centre; a Bootstrap dialog (Mod Info) from its top centre. Taps and
         * drags inside keep working: the browser maps the touches through the scale. */
        'html.lm-ui-scaled .lm-modal-container:not(.lm-modal-container .lm-modal-container):not(.lm-promo .lm-modal-container){scale:var(--lm-win-scale,1)}' +
        'html.lm-ui-scaled body>.lm-modal-container{transform-origin:0 0}' +
        'html.lm-ui-scaled .modal.lm-promo .modal-dialog{scale:var(--lm-win-scale,1);transform-origin:50% 0}' +
        /* Export/Import (#exp-imp, a window of its own kind under body: UI219-R01) follows the same scale: from its
         * top left corner, so with its translateX(-50%) it stays centred at the top; its full-screen dim is
         * its own box shadow, which the scale shrinks too, so the shadow's spread grows by the same factor
         * and still covers the screen */
        'html.lm-ui-scaled #exp-imp{scale:var(--lm-win-scale,1);transform-origin:0 0;box-shadow:0 0 0 calc(100vmax / var(--lm-win-scale,1)) rgba(0,0,0,.55),0 8px 32px rgba(0,0,0,.5)}' +
        /* Settings History (UI219-R03, settings-ui.js: a dialog box in a full-screen backdrop of its own under body)
         * follows the same scale: the box only, centred by its backdrop (flex), so it shrinks about its centre; the
         * backdrop keeps covering the screen */
        'html.lm-ui-scaled #lm-history-box{scale:var(--lm-win-scale,1)}' +
        /* ── Export/Import modal: stacks cleanly and stays inside any phone viewport (Hotkeys is a menu tab, #197) ── */
        '#exp-imp{top:8px!important;bottom:8px!important;left:50%!important;right:auto!important;transform:translateX(-50%)!important;-webkit-transform:translateX(-50%)!important;width:min(700px,calc(100vw - 16px))!important;max-width:calc(100vw - 16px)!important;max-height:calc(100vh - 16px)!important;overflow-y:auto!important;overflow-x:hidden!important}' +
        '#exp-imp-menu,#exp-imp-settings{position:relative!important;top:auto!important;bottom:auto!important;left:auto!important;right:auto!important;width:100%!important;height:auto!important;box-sizing:border-box!important}' +
        '#exp-imp-menu{display:flex!important;flex-wrap:wrap!important;gap:6px!important;align-items:center!important}' +
        '#exp-imp-settings{padding-bottom:16px!important}' +
        '#exp-imp-settings textarea,#export-settings-btn,#import-settings-btn,#import-settings-btn2{width:calc(100% - 24px)!important;max-width:calc(100% - 24px)!important;box-sizing:border-box!important}' +
        '#lm-room-close,.lm-modal-close,#lm-challenges-modal .lm-modal-header>button{min-width:44px!important;min-height:44px!important}' +
        /* User Scripts window switches ("Runs at start"): the menu is drawn at about 0.6
         * on a phone, which made them 11 px; larger here, so they stay a thumb's size on the screen */
        'label.lm-us-tg{min-height:52px!important}label.lm-us-tg input{width:32px!important;height:32px!important}' +
        /* #233 DLM-17 the icon-only menu tabs, the quick buttons beside the skin and the side links (Themes,
         * Mod Info, Help): the menu drawn at about 0.5 on a portrait phone made them 29 x 18, 20 x 20 and
         * 30 x 20 px on the screen (0.49 at 360 px wide). A larger tap area (padding; the icons keep their
         * size) makes each at least 24 x 24 there; the two quick buttons of each side move 5 px apart, so
         * their circles keep a gap; the Tools tab's own 2 px offset is dropped so it is as tall as the others */
        '#main-menu>.menu-tabs{height:50px!important}#main-menu>.menu-tabs a{height:50px!important;margin-top:0!important;padding-top:16px!important;padding-bottom:0!important}' +
        '#main-panel>.quick{width:50px!important;height:50px!important;padding-top:17px!important;top:10px!important}' +
        '#main-panel>.quick-menu{left:6px!important}#main-panel>.quick-skins{right:6px!important}' +
        '#quick-menu a{height:50px!important;padding-top:13px!important}' +
        /* the HUD laid out for a phone (its safe area, sizes and places, the compact stats line, the
         * chat and popups, the target HUD and the menu-time taps): a touch laptop keeps its desktop HUD */
        '@supports(padding:env(safe-area-inset-top)){' +
        '#minimap-hud{margin-right:env(safe-area-inset-right)!important;' +
        'margin-bottom:env(safe-area-inset-bottom)!important}' +
        '}' +
        /* the leaderboard's mass/sector column (a tap targets that player) lies over the menu's tab bar
         * in portrait and over the skins panel in landscape and ate those taps: none while the menu is open */
        '.lm-menu #leaderboard-hud .lb-data{pointer-events:none!important}' +
        /* the button rows above the minimap (shortcuts, images, commands, scripts, administration)
         * keep their inline pointer-events:auto, so hudTaps' none on #minimap-hud left them taking
         * the menu's taps: none while the menu is open (still shown); the picture-in-picture button of that
         * line (hudhelpers.js #lm-pip-btn, not a .hud) the same (#199 MM-R03) */
        '.lm-menu #minimap-hud>.hud,.lm-menu #minimap-hud>.hud *,.lm-menu #minimap-hud>#lm-pip-btn,.lm-menu #minimap-hud>#lm-pip-btn *{pointer-events:none!important}' +
        /* keep target controls from overlaying or clipping the top of #main-menu when menu is open */
        '.lm-menu #target-panel-hud,.lm-menu #target-hud{visibility:hidden!important;pointer-events:none!important}' +
        /* prevent iOS auto-zoom on chat input focus (needs >=16px) */
        '#message{font-size:16px!important}' +

        /* the target HUD (shown with Targeting on) at the top centre below the clock and at the
         * phones' HUD scale, away from the touch buttons (it was hidden here for that overlap; a
         * HUD layout that places it wins, its rule is more specific) */
        /* the top centre column, one row below the other: the clock (or the Practice bar, above
         * everything, which covered the target buttons), the target HUD, and the event banner.
         * A row that is not shown takes no space (without :has the target
         * HUD keeps its space; the Practice bar is keyed on the body class practice.js
         * sets while it shows, so it never lies over the target buttons). */
        'body{--lm-ph-t0:24px;--lm-ph-tg:72px}' +
        'body.lm-pr-on{--lm-ph-t0:46px}' +
        'body:not(:has(#target-panel-hud:not([style*="display: none"]))){--lm-ph-tg:4px}' +
        '#target-panel-hud,#target-hud{position:fixed!important;top:var(--lm-ph-t0,24px)!important;bottom:auto!important;left:50%!important;right:auto!important;' +
        'transform:translate(-50%,0) scale(calc(0.75 * var(--lm-ui-scale,1)))!important;transform-origin:top center!important}' +
        /* its buttons a thumb's size: 37 px drawn at 0.75 (they were 16 x 11 px on the screen); the
         * hidden ones keep their inline display:none; one row (it wrapped onto the target's name on a narrow screen) */
        '#target-panel-hud{width:max-content!important;white-space:nowrap}' +
        '#target-panel-hud a{display:inline-block;min-width:37px;height:37px;line-height:37px;padding:0 4px!important;text-align:center;vertical-align:top;box-sizing:border-box}' +
        /* the target's name below those buttons (its desktop 20 px top space was the old row) */
        '#target-hud{padding-top:40px!important;padding-bottom:0!important}' +
        /* the Expanding Land event banner below the target HUD (it lay over the buttons); #257 TT-R28: below the
         * target box as drawn while it shows (--lm-ph-tgb, app-targeting.js _lmTargetBannerRoom) */
        '#lm-event-banner{top:var(--lm-ph-tgb,calc(var(--lm-ph-t0,24px) + var(--lm-ph-tg,72px)))!important}' +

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
        /* ── Lock HUD elements into fixed positions (prevent displacement) ── */
        /* #219 the HUD boxes' phone sizes times the interface scale (--lm-ui-scale, setHudScale): a pinch or the
         * Theme HUD scale resizes them with the menu and the windows (they kept their size); 1 at the default */
        '#minimap-hud{position:fixed!important;bottom:4px!important;right:4px!important;' +
        'transform:scale(calc(0.5 * var(--lm-ui-scale,1)))!important;transform-origin:bottom right!important;' +
        'pointer-events:none!important}' +
        '#leaderboard-hud{position:fixed!important;top:4px!important;right:4px!important;' +
        'transform:scale(calc(0.75 * var(--lm-ui-scale,1)))!important;transform-origin:top right!important;' +
        'pointer-events:none!important}' +
        '#top5-hud{position:fixed!important;top:30px!important;left:4px!important;' +
        'transform:scale(calc(0.75 * var(--lm-ui-scale,1)))!important;transform-origin:top left!important;' +
        'pointer-events:none!important}' +
        '#stats-hud{position:fixed!important;left:4px!important;' +
        'transform:scale(calc(0.75 * var(--lm-ui-scale,1)))!important;transform-origin:bottom left!important}' +
        /* folded until the phone stats are tapped (application._lmStatsToggle, #266 FX-UI-10); open: above the
         * teamboard (#top5-hud), which sits over its top rows */
        'html:not(.lm-stats-open) #stats-hud{display:none!important}' +
        'html.lm-stats-open #stats-hud{z-index:100!important}' +
        /* replay bar: taller for a thumb and above the buttons (!important beats its inline bottom) */
        '#lm-replay-bar{height:26px!important;bottom:64px!important}' +

        /* ── Compact mobile stats overlay ── */
        '#lm-stats{position:fixed;top:4px;left:4px;z-index:100001;' +
        'font:600 calc(12px * var(--lm-ui-scale,1))/1 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);color:rgba(255,255,255,.85);' +
        'text-shadow:0 1px 3px rgba(0,0,0,.6);pointer-events:auto;' +
        'user-select:none;-webkit-user-select:none;cursor:pointer;' +
        'transition:top .25s ease}' +
        /* the clock at the top centre: it had only a right edge here and the desktop top (below the
         * leaderboard), which on a phone is below the bottom of the screen. A HUD layout that places
         * the clock wins (its rule is more specific). */
        '#time-hud{position:fixed!important;top:4px!important;bottom:auto!important;left:50%!important;right:auto!important;' +
        'transform:translateX(-50%) scale(calc(0.75 * var(--lm-ui-scale,1)))!important;transform-origin:top center!important}' +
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
        /* Enlarge mobile management roster targets and keep remove/off separated from slot select */
        '#lm-mb-roster .lm-mb-chip{box-sizing:border-box;display:inline-flex;align-items:center;padding:0 6px;gap:4px;min-height:44px;line-height:24px;margin:2px 6px 2px 0}' +
        '#lm-mb-roster .lm-mb-x{box-sizing:border-box;display:inline-grid;place-items:center;padding:0;margin-left:4px;min-width:44px;min-height:44px;text-align:center}' +
        '#lm-mb-roster .lm-mb-add{min-width:44px;justify-content:center}' +
        '#lm-mb-roster .lm-mb-grip{padding:4px 8px 4px 2px;font-size:16px}';

    var css = document.createElement('style');
    css.id = 'lm-mobile-css';
    css.textContent =
        /* lock down browser zoom — only our JS pinch handler zooms */
        'html,body{touch-action:pan-x pan-y}' +
        'canvas{touch-action:none}' +
        /* Limit browser scroll chaining only while the touch-only game surface is active. */
        'html.lm-mobile-playing,html.lm-mobile-playing body{overscroll-behavior:none}' +
        '@media(prefers-reduced-motion:reduce){.lm-b,.lm-d,#lm-mb-mobile .lm-mb-mobile-face{transition:none!important}}' +

        /* ── Safe area insets for notched phones / iPads ── */
        ':root{--lm-sa-l:0px;--lm-sa-t:0px;--lm-sa-r:0px;--lm-sa-b:0px}' +
        '@supports(padding:env(safe-area-inset-top)){' +
        ':root{--lm-sa-l:env(safe-area-inset-left,0px);--lm-sa-t:env(safe-area-inset-top,0px);--lm-sa-r:env(safe-area-inset-right,0px);--lm-sa-b:env(safe-area-inset-bottom,0px)}' +
        '#lm-mc-l{padding:0!important}' +
        '#lm-mc-r{padding-right:env(safe-area-inset-right);padding-bottom:env(safe-area-inset-bottom)}' +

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
        /* left-row buttons that do nothing while the menu is open (wave, ping, zoom): on a
         * 640x360 phone the menu reaches under the row and they took its taps; keep only ☰ interactive
         * (the phone settings are in the menu: Settings > Mobile / Touch). #218: the drawer row itself too:
         * its buttons took no taps there, but the row (its gaps and its second line) still took the taps of
         * the menu or of Mod Info under it (landscape: the bottom of Mod Info's cards) */
        '.lm-menu #lm-drawer,.lm-menu .lm-nomenu,.lm-menu .lm-nomenu *,.lm-menu #lm-drawer>.lm-d,.lm-menu #lm-drawer>.lm-d *{pointer-events:none!important}' +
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

        /* Optional themed press ripple; no element allocation per touch or animation loop. */
        'body.lm-touch-ripple .lm-b{position:relative}' +
        'body.lm-touch-ripple .lm-b.p:after,body.lm-touch-ripple #lm-mb-mobile.p .lm-mb-mobile-face:after{content:"";position:absolute;inset:0;border:2px solid var(--lm-mc,#01d9cc);border-radius:50%;pointer-events:none;animation:lm-touch-ring .32s ease-out both}' +
        '@keyframes lm-touch-ring{from{transform:scale(.75);opacity:.85}to{transform:scale(1.35);opacity:0}}' +
        '@media(prefers-reduced-motion:reduce){body.lm-touch-ripple .lm-b.p:after,body.lm-touch-ripple #lm-mb-mobile.p .lm-mb-mobile-face:after{animation:none;opacity:0}}' +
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

        /* ── Settings > Mobile / Touch (#lm-sp, a section of the Settings tab, #198): the rows of the
         * other sections (12px text, 6px 12px padding, the switch at the right, a heading h5) with
         * rows of at least 44px for a finger. The switch is the checkbox itself in the menu colour
         * (--lm-mc, as Switchery's): presets, an import and a reload set .checked from code and a
         * native box always shows it, a Switchery would need a change event for each. ── */
        '#lm-sp{display:flex;flex-direction:column;min-width:0;padding-bottom:6px;user-select:none;-webkit-user-select:none}' +
        '#lm-sp>*{flex-shrink:0;min-width:0}' +
        '#lm-sp label{display:flex;gap:8px;min-width:0;min-height:44px;box-sizing:border-box;padding:6px 12px;margin:0;' +
        'justify-content:space-between;align-items:center;cursor:pointer}' +
        '#lm-sp label>input[type=checkbox]{order:2;flex:0 0 auto;-webkit-appearance:none;appearance:none;position:relative;' +
        'width:33px;height:20px;margin:0;border-radius:10px;border:1px solid rgba(255,255,255,.3);border:1px solid color-mix(in srgb,var(--lm-tc,#fff) 30%,transparent);' +
        'background:rgba(255,255,255,.12);background:color-mix(in srgb,var(--lm-tc,#fff) 12%,transparent);cursor:pointer;transition:background .2s}' +
        '#lm-sp label>input[type=checkbox]::before{content:"";position:absolute;top:1px;left:1px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .2s}' +
        '#lm-sp label>input[type=checkbox]:checked{background:var(--lm-mc,#01d9cc);border-color:var(--lm-mc,#01d9cc)}' +
        '#lm-sp label>input[type=checkbox]:checked::before{left:14px}' +
        '#lm-sp label>input[type=checkbox]:disabled{opacity:.4}' +
        '#lm-sp label>input[type=checkbox]:focus-visible{outline:2px solid var(--lm-mc,#01d9cc);outline-offset:2px}' +
        '#lm-sp label span{color:var(--lm-mc,#01d9cc);font-weight:700}' +
        /* a label's own text (lm-t) keeps the label colour; the value spans stay teal */
        '#lm-sp label span.lm-t{color:inherit;font-weight:inherit;min-width:0;overflow-wrap:anywhere}' +
        /* a slider: its name and value, the slider under them (as the slider rows of Settings) */
        '#lm-sp .lm-sp-sl{padding:6px 12px 8px}' +
        '#lm-sp .lm-sp-sl label{padding:0;min-height:20px}' +
        '#lm-sp input[type=range]{-webkit-appearance:none;appearance:none;display:block;width:100%;height:28px;margin:4px 0 0;' +
        'background:transparent;outline:none;cursor:pointer}' +
        '#lm-sp input[type=range]::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:rgba(1,217,204,.25);background:color-mix(in srgb,var(--lm-mc,#01d9cc) 25%,transparent)}' +
        '#lm-sp input[type=range]::-moz-range-track{height:4px;border-radius:2px;background:rgba(1,217,204,.25);background:color-mix(in srgb,var(--lm-mc,#01d9cc) 25%,transparent)}' +
        '#lm-sp input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;margin-top:-9px;' +
        'width:22px;height:22px;border-radius:50%;background:var(--lm-mc,#01d9cc);border:0;cursor:pointer}' +
        '#lm-sp input[type=range]::-moz-range-thumb{width:22px;height:22px;border-radius:50%;background:var(--lm-mc,#01d9cc);border:0;cursor:pointer}' +
        '#lm-sp input[type=range]:focus-visible::-webkit-slider-thumb{outline:2px solid var(--lm-tc,#fff)}' +
        '#lm-sp input[type=range]:focus-visible::-moz-range-thumb{outline:2px solid var(--lm-tc,#fff)}' +
        '#lm-sp #lm-ed-open{margin:6px 12px;min-height:44px;border-radius:var(--lm-radius,6px);border:1.5px solid rgba(1,217,204,.55);border:1.5px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 55%,transparent);' +
        'background:rgba(1,217,204,.16);background:color-mix(in srgb,var(--lm-mc,#01d9cc) 16%,transparent);color:var(--lm-tc,#fff);font:700 12px/1 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);cursor:pointer}' +
        '#lm-sp .lm-presets{display:flex;gap:6px;padding:4px 12px}' +
        '#lm-sp .lm-presets button{flex:1;min-width:0;min-height:44px;border-radius:var(--lm-radius,6px);border:1px solid rgba(1,217,204,.4);border:1px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 40%,transparent);' +
        'background:var(--lm-w-btn,rgba(255,255,255,.06));color:var(--lm-tc,#fff);font:600 11px/1.2 var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);cursor:pointer;white-space:normal}' +
        '#lm-sp .lm-presets button:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.14))}' +
        '#lm-sp button:focus-visible,#lm-sp select:focus-visible,#lm-sp #lm-share-box:focus{outline:2px solid var(--lm-mc,#01d9cc);outline-offset:1px}' +
        /* the share buttons and the code box are one block (.lm-sp-share): the settings search shows or hides them together */
        '#lm-sp #lm-share-box{margin:4px 12px 0;width:calc(100% - 24px)!important;min-height:36px;background:var(--lm-w-field,rgba(0,0,0,.22));color:var(--lm-tc,#fff);' +
        'border:1px solid rgba(1,217,204,.4);border:1px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 40%,transparent);border-radius:4px}' +
        '#lm-mb-manage[hidden]{display:none!important}' +
        '#lm-sp select{background:var(--lm-w-field,rgba(0,0,0,.22));color:var(--lm-tc,#fff);border:1px solid rgba(1,217,204,.4);border:1px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 40%,transparent);border-radius:4px;font-family:inherit;font-size:12px;line-height:1.2;min-width:0;min-height:32px;flex:0 1 130px;max-width:50%;padding:2px 4px;order:2}' +
        'body.lm-low-power .lm-b,body.lm-low-power .lm-u,body.lm-low-power .lm-s{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}' +
        'body.lm-gp-on #lm-mc-r,body.lm-gp-on #lm-mc-s{opacity:.25!important;transition:opacity .2s}' +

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


        /* Compact adaptive Multibox switcher & direct selector */
        '#lm-mb-mobile{position:fixed;z-index:100000;width:48px;height:48px;padding:0;display:grid;place-items:center;box-sizing:border-box;border:0;background:none;cursor:pointer;pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;transform-origin:center center;font-family:var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif)}' +
        '#lm-mb-mobile[hidden],#lm-mb-mobile-picker[hidden],#lm-mb-mobile-picker>button[hidden]{display:none!important}' +
        '#lm-mb-mobile .lm-mb-mobile-face{display:grid;place-items:center;width:32px;height:32px;box-sizing:border-box;border-radius:50%;border:1.5px solid var(--lm-mb-slot,#01d9cc);background:rgba(0,36,62,.62);background:color-mix(in srgb,var(--lm-pc,#00243e) 62%,transparent);color:var(--lm-mb-slot,#01d9cc);font-size:13px;font-weight:700;line-height:1;pointer-events:none;position:relative;transition:transform .1s,background .15s}' +
        '#lm-mb-mobile.p .lm-mb-mobile-face{transform:scale(.9);background:var(--lm-pc,#00243e)}' +
        '#lm-mb-mobile[data-pending]:not([data-pending=""]) .lm-mb-mobile-face,#lm-mb-mobile[data-connecting]:not([data-connecting=""]) .lm-mb-mobile-face{border-style:dashed}' +
        '#lm-mb-mobile[data-pending]:not([data-pending=""]) .lm-mb-mobile-face::after,#lm-mb-mobile[data-connecting]:not([data-connecting=""]) .lm-mb-mobile-face::after{content:"";position:absolute;width:7px;height:7px;right:-1px;top:-1px;border-radius:50%;background:#efc65a;border:1px solid var(--lm-pc,#00243e)}' +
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
        '.lm-menu #lm-mb-mobile,.lm-menu #lm-mb-mobile *,.lm-menu #lm-mb-mobile-picker,.lm-menu #lm-mb-mobile-picker *{pointer-events:none!important}';

    /* a touch laptop: the controls' styles with the controls, at its first touch (boot below) */
    if (_lmmTouchOnly) {
        css.textContent += phoneCss;
        /* the phone HUD is on: app-hud's displayStats skips the folded-away stats line only then */
        css.setAttribute('data-lm-phone', '');
        document.head.appendChild(css);
    }

    /* ═══════════════════════════════════════════════════════════
     *  INIT
     * ═══════════════════════════════════════════════════════════ */
    /* #253 ROOT-A10-04: the start waits for the game canvas (play.html has it before this file, so the first check
     * finds it) at most 60 s (240 checks), as the renderer and settings mounts above and below are bounded: a page
     * without a game canvas stops asking and starts nothing */
    var readyTries = 0;
    var readyTimer = setInterval(function () {
        if (!document.getElementById('canvas')) {
            if (++readyTries >= 240) {
                clearInterval(readyTimer);
                if (window.console) console.warn('[LMmobile] no game canvas after 60 s: the touch controls were not started');
            }
            return;
        }
        clearInterval(readyTimer);
        if (_lmmTouchOnly) { boot(); return; } /* Boot immediately — canvas is ready */
        /* a touch laptop: the controls at its first touch (Delta shows them at the first finger too);
         * until then nothing changes, and a mouse alone never shows them. The touch that starts them
         * already reaches their listeners (added while it is on its way to its target). */
        var firstTouch = function () {
            window.removeEventListener('touchstart', firstTouch, true);
            window.removeEventListener('pointerdown', firstPen, true);
            document.head.appendChild(css);
            boot();
        };
        /* A pen fires no touch events on Windows: with Stylus aiming turned on (boot's PREF_KEY), a pen
         * contact starts them too, so it aims at once after a reload; otherwise a pen stays a mouse. */
        var firstPen = function (e: PointerEvent) {
            if (!e.isTrusted || e.pointerType !== 'pen') return;
            try {
                var saved = JSON.parse((window.lmStore || localStorage).getItem('lm-mobile-prefs') || 'null') as { penAim?: unknown } | null;
                if (saved && saved.penAim === true) firstTouch();
            } catch (err) { }
        };
        window.addEventListener('touchstart', firstTouch, { capture: true, passive: true });
        if (typeof window.PointerEvent === 'function') window.addEventListener('pointerdown', firstPen, { capture: true, passive: true });
    }, 250);

    function boot() {
        var canvas = document.getElementById('canvas');
        if (!canvas) return;

        /* ── Lock down browser zoom ── */
        // Force viewport meta (iOS 10+ ignores user-scalable=no, so we also use gesturestart)
        /* (phones: a touch laptop's page keeps its own zoom) */
        var vp = _lmmTouchOnly ? document.querySelector('meta[name="viewport"]') : null;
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
        /* window._lm_fitHC: the public alias (LMEvents.md); this file calls lmMenuFit itself (#266 FX-UI-06) */
        window._lm_fitHC = function () { if (typeof window.lmMenuFit === 'function') window.lmMenuFit(); };
        if (typeof window.lmMenuFit === 'function') window.lmMenuFit();
        /* ── Phone visuals: a fainter grid and smaller food than the theme says. The core calls
         * window._lmPhoneVis(true) right before it draws a frame and (false) right after it, so the
         * theme keeps the player's own values: this wrote the reduced ones into the theme itself, so a
         * save or a Theme Workshop preview / Revert kept them (and each load reduced
         * them again), and the player's "Sectors background" setting was turned off. Phones only:
         * a touch laptop draws the theme as it is. ── */
        if (_lmmTouchOnly) (function phoneVisuals() {
            /* inGrid / grid: the theme's gridColor (a colour text); outGrid: its fainter colour */
            var inGrid: string | null = null, outGrid = '', keep = false, grid = '', food = 0;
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
         *  Only runs on mobile (touch-only devices: a touch laptop's fields keep their autofill).
         * ═══════════════════════════════════════════════════════ */
        if (_lmmTouchOnly) (function mobileInputFix() {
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

        ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
            document.addEventListener(type, function (e) { e.preventDefault(); }, { passive: false });
        });

        /* (HiDPI canvas requires changes to ogario.v4.js resizeCanvas — cannot be patched externally) */

        /* ── Fullscreen + Landscape helper ──
         * Works in browser; gracefully degrades in Google Play WebView/TWA
         * where fullscreen/orientation are handled by AndroidManifest instead.
         * Phones only: a touch laptop is never forced into fullscreen or landscape. */
        var fullscreenPending = false;
        /* the landscape lock asked by goFullscreenLandscape, released when a mouse makes it a desktop window */
        var landscapeLocked = false;
        /* #202 review R05: lockSeq moves on with each lock asked and each release (a mouse, DeX, the fullscreen
         * left); lockAsked is the newest lock this page asked. A lock that arrives after a release, or when it is
         * no longer wanted, is let go at once, and only while no newer lock was asked */
        var lockSeq = 0, lockAsked = 0;
        /* The phone-only parts (forced fullscreen landscape, the portrait overlay) only while no mouse or
         * trackpad is connected (any-hover, as _lmmTouchOnly; a stylus does not hover): a phone moved to
         * Samsung DeX or given a Bluetooth mouse plays in a desktop-style window of any shape (#202). Read
         * live: it changes without a reload. */
        function phoneOnlyUi(): boolean {
            if (!_lmmTouchOnly) return false;
            /* (an old WebView may have no matchMedia: the cast says it can be missing) */
            try { return !((window as { matchMedia?: Window['matchMedia'] }).matchMedia && matchMedia('(any-hover: hover)').matches); } catch (e) { return true; }
        }
        /* a landscape lock is wanted now: a phone (no mouse or DeX), the page shown in its fullscreen, and a phone-sized
         * window (on a tablet, short side 768 px or more, portrait play is kept). Read live, each time it is decided */
        function landscapeWanted(): boolean {
            return phoneOnlyUi() && !document.hidden && !!(document.fullscreenElement || document.webkitFullscreenElement) &&
                Math.min(window.innerWidth, window.innerHeight) < 768;
        }
        function unlockOrientation() {
            try {
                var orientation = screen.orientation as ScreenOrientation & { unlock?: () => void };
                if (orientation && typeof orientation.unlock === 'function') orientation.unlock();
            } catch (e) { }
        }
        /* the lock is no longer this page's to keep: a pending one is let go when it arrives; a held one is unlocked
         * here (unlock false: the browser already ended it with the fullscreen) */
        function releaseLandscape(unlock: boolean) {
            lockSeq++;
            if (!landscapeLocked) return;
            landscapeLocked = false;
            if (unlock) unlockOrientation();
        }
        function goFullscreenLandscape() {
            if (!phoneOnlyUi() || fullscreenPending || document.hidden) return;
            var el: HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void, msRequestFullscreen?: () => Promise<void> | void } = document.documentElement;
            var rfs = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
            if (!rfs || document.fullscreenElement || document.webkitFullscreenElement) return;
            fullscreenPending = true;
            try {
                Promise.resolve(rfs.call(el)).then(function () {
                    /* read again: a mouse, DeX or a tablet-sized window may have come while the fullscreen was asked (#202 review) */
                    if (!landscapeWanted()) return;
                    var orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
                    if (orientation && typeof orientation.lock === 'function') {
                        var gen = lockAsked = ++lockSeq;
                        return orientation.lock('landscape').then(function () {
                            /* #202 review R05: the lock is asynchronous too; what came meanwhile decides whether it is kept */
                            if (gen === lockSeq && landscapeWanted()) landscapeLocked = true;
                            else if (gen === lockAsked) { lockSeq++; unlockOrientation(); }
                        });
                    }
                    return undefined;
                }).catch(function () { /* Browser denied fullscreen or orientation lock. */ }).then(function () {
                    fullscreenPending = false;
                });
            } catch (e) { fullscreenPending = false; }
        }

        /* ── Auto-fullscreen on Play button tap (phones) ── */
        if (_lmmTouchOnly) (function hookPlayButtons() {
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
        var portIcon = mk('div'); portIcon.className = 'icon'; portIcon.textContent = '📱';
        var portRot = mk('span'); portRot.setAttribute('data-i18n-html', 'misc.mobile.rotate'); portRot.innerHTML = T('misc.mobile.rotate');
        var portLand = mk('div'); portLand.style.cssText = 'font-size:13px;opacity:.6;margin-top:8px';
        var portLandTx = mk('span'); portLandTx.setAttribute('data-i18n', 'misc.mobile.landscape'); portLandTx.textContent = T('misc.mobile.landscape');
        portLand.appendChild(portLandTx); portOv.append(portIcon, portRot, portLand); document.body.appendChild(portOv);

        function checkOrientation() {
            var isPortrait = window.innerHeight > window.innerWidth;
            var isPlaying = !isMenuVisible();
            /* tablets (short side 768 px or more) can play in portrait: no "rotate" overlay */
            var isTablet = Math.min(window.innerWidth, window.innerHeight) >= 768;
            /* phones only: a touch laptop (or a tablet-laptop turned upright) plays in any orientation */
            var on = isPortrait && isPlaying && !isTablet && phoneOnlyUi();
            portOv.classList.toggle('on', on);
            document.body.classList.toggle('lm-portrait-on', on);
        }
        /* #202 review R07: a resize or rotation that leaves the held lock unwanted (the window grew to tablet size, a
         * foldable opened) lets this page's lock go; the fullscreen stays. A phone-sized resize keeps it, a hidden page
         * decides nothing, and leaving the fullscreen is fullscreenLeft's (the browser ended the lock with it) */
        function viewportChanged() {
            checkOrientation();
            if (landscapeLocked && !document.hidden && (document.fullscreenElement || document.webkitFullscreenElement) && !landscapeWanted()) releaseLandscape(true);
        }
        window.addEventListener('resize', viewportChanged);
        window.addEventListener('orientationchange', function () { requestAnimationFrame(viewportChanged); });
        /* a mouse connected or removed (DeX, Bluetooth) without a resize: the overlay follows, and the landscape
         * lock this page asked is released (the fullscreen stays: the player may have asked for it, #202 review) */
        function hoverChanged() {
            checkOrientation();
            /* also while the lock is still pending (#202 review R05): it is let go when it arrives */
            if (!phoneOnlyUi()) releaseLandscape(true);
        }
        /* the fullscreen left: the browser ended the lock with it, so this page owns none (a later lock is its own) */
        function fullscreenLeft() {
            if (!document.fullscreenElement && !document.webkitFullscreenElement) releaseLandscape(false);
        }
        if (_lmmTouchOnly) try {
            var hoverMq = (window as { matchMedia?: Window['matchMedia'] }).matchMedia ? matchMedia('(any-hover: hover)') : null;
            if (hoverMq && typeof hoverMq.addEventListener === 'function') hoverMq.addEventListener('change', hoverChanged);
            else if (hoverMq && typeof hoverMq.addListener === 'function') hoverMq.addListener(hoverChanged);
            document.addEventListener('fullscreenchange', fullscreenLeft);
            document.addEventListener('webkitfullscreenchange', fullscreenLeft);
        } catch (e) { }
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
        var prefs: LmMobilePrefs = { jsSensitivity: 300, btnOpacity: 0.65, btnScale: 1.0, hudFade: 0.35, targetMode: false, swipeSplit: false, muteVibration: false, tapHaptic: false, quickCmds: false, mbMode: 'auto', mbSwipe: false, tacticalRadial: false, penAim: false, touchRipple: false, voiceTactical: false, stopOnRelease: false, pingBtn: false, fixedJoystick: false, lbCompact: false, jsResponseCurve: 'linear', zoomBtns: false, freeSpecBtn: false, jsSize: 1, jsOpacity: 1, respawnBtn: false, powerSaver: 'auto' };
        /* Vibration is possible: navigator.vibrate (phone browsers and the Android app's WebView), else the
         * haptic bridge of a native app whose WebView has none (iOS WebKit). */
        function canVibrate(): boolean {
            return typeof navigator.vibrate === 'function' || typeof window.lmxNative?.haptic === 'function';
        }
        /* Phones and tablets: the primary pointer is a finger. A phone with a Bluetooth mouse (or in DeX)
         * hovers, so it is not _lmmTouchOnly, and it got no vibration at all (#202); an S Pen phone is
         * _lmmTouchOnly since 0966d37e58 (a stylus does not hover). A touch laptop's primary pointer is
         * its trackpad. The native apps take this same path, settings and events (#202, owner 2026-12-12:
         * the phone features belong to the general mobile code, also in the Android app). */
        const browserFeedback = _lmmTouchOnly ||
            !!((window as { matchMedia?: Window['matchMedia'] }).matchMedia && matchMedia('(pointer: coarse)').matches);
        const feedbackOptions = [
            ['hapticSplit', 'split', false], ['hapticFeed', 'feed', false],
            ['hapticKill', 'kill', true], ['hapticDeath', 'death', true],
            ['hapticVirus', 'virus', true], ['hapticSwap', 'swap', true],
            ['hapticSpawn', 'spawn', true], ['hapticTactical', 'tactical', true],
            ['hapticDisconnect', 'disconnect', true], ['hapticChat', 'chat', true],
            ['hapticJoystick', 'joystick', false], ['hapticTap', 'tap', false]
        ] as const;
        if (browserFeedback) {
            for (const [key, , value] of feedbackOptions) prefs[key] = value;
            prefs['hapticDuration'] = 'normal';
        }
        /* removed option (a saved value is skipped): the joystick dead zone (always 8 px) */
        /* the built-in values; readPrefs() starts from them, so a key missing in storage (a
         * removed or older store) falls back to its default */
        var PREF_DEFAULTS: LmMobilePrefs = JSON.parse(JSON.stringify(prefs));
        /* the last read of lm-mobile-prefs failed (the storage threw, #212): the defaults serve this
         * session, and savePrefs replaces nothing that was not read (lmUtil.lsWritable) */
        var prefsUnread = false;
        /* reads lm-mobile-prefs into the same prefs object (the host API hands it out) */
        function readPrefs() {
            for (var dk in PREF_DEFAULTS) if (Object.prototype.hasOwnProperty.call(PREF_DEFAULTS, dk)) prefs[dk] = PREF_DEFAULTS[dk];
            var rd = window.lmUtil.lsRead(PREF_KEY), savedObj: Record<string, unknown> | null = null;
            prefsUnread = !rd.ok;
            try {
                /* nothing saved: JSON.parse(null) is null (the cast); stored JSON, each value
                 * checked below (any other truthy JSON reads undefined for every key) */
                var saved: Record<string, unknown> | null = JSON.parse(/** @type {string} */ ((rd.value) as string));
                if (saved) {
                    if (typeof saved === 'object' && !Array.isArray(saved)) savedObj = saved;
                    /* numbers within their slider's range (a settings import can bring these too):
                     * a string or NaN here broke the button layout */
                    var num = /** @param {unknown} v @param {number} min @param {number} max @param {number} def @returns {number} */ function (v: unknown, min: number, max: number, def: number): number {
                        v = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
                        return typeof v === 'number' && isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
                    };
                    /* #270 MOB-01: one policy for the on/off preferences: true or false (also an older or imported "true" /
                     * "false", 1 / 0); any other value keeps the default, so a wrong value never turns an optional control on */
                    var flag = function (v: unknown, def: boolean): boolean {
                        return v === true || v === 'true' || v === 1 ? true : v === false || v === 'false' || v === 0 ? false : def;
                    };
                    if (saved['jsSensitivity'] !== undefined) prefs.jsSensitivity = num(saved['jsSensitivity'], 100, 600, prefs.jsSensitivity);
                    if (saved['btnOpacity'] !== undefined) prefs.btnOpacity = num(saved['btnOpacity'], 0.2, 1, prefs.btnOpacity);
                    if (saved['btnScale'] !== undefined) prefs.btnScale = num(saved['btnScale'], 0.5, 1.5, prefs.btnScale);
                    if (saved['hudFade'] !== undefined) prefs.hudFade = num(saved['hudFade'], 0, 1, prefs.hudFade);
                    if (saved['targetMode'] !== undefined) prefs.targetMode = flag(saved['targetMode'], prefs.targetMode);
                    if (saved['swipeSplit'] !== undefined) prefs.swipeSplit = flag(saved['swipeSplit'], prefs.swipeSplit);
                    if (saved['muteVibration'] !== undefined) prefs.muteVibration = flag(saved['muteVibration'], prefs.muteVibration);
                    if (saved['tapHaptic'] !== undefined) prefs.tapHaptic = flag(saved['tapHaptic'], prefs.tapHaptic);
                    if (browserFeedback) {
                        prefs['hapticSplit'] = prefs.tapHaptic;
                        prefs['hapticFeed'] = prefs.tapHaptic;
                        /* "No vibration" chosen on the old path (the native apps until #202, pen phones): its
                         * events stay silent here too until switched on one by one (Split / Feed followed Tap vibration) */
                        if (prefs.muteVibration) for (const [key] of feedbackOptions) if (key !== 'hapticSplit' && key !== 'hapticFeed') prefs[key] = false;
                        for (const [key] of feedbackOptions) {
                            if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
                        }
                        if (typeof saved['hapticDuration'] === 'string' && /^(short|normal|long)$/.test(saved['hapticDuration'])) prefs['hapticDuration'] = saved['hapticDuration'];
                    }
                    if (saved['quickCmds'] !== undefined) prefs.quickCmds = flag(saved['quickCmds'], prefs.quickCmds);
                    if (typeof saved['mbMode'] === 'string' && /^(auto|instant|hold)$/.test(saved['mbMode'])) prefs.mbMode = saved['mbMode'];
                    if (saved['mbSwipe'] !== undefined) prefs.mbSwipe = saved['mbSwipe'] === true;
                    for (var k of ['tacticalRadial', 'penAim', 'touchRipple', 'voiceTactical']) {
                        if (saved[k] !== undefined) prefs[k] = saved[k] === true;
                    }
                    if (saved['stopOnRelease'] !== undefined) prefs.stopOnRelease = flag(saved['stopOnRelease'], prefs.stopOnRelease);
                    if (saved['pingBtn'] !== undefined) prefs.pingBtn = flag(saved['pingBtn'], prefs.pingBtn);
                    if (saved['fixedJoystick'] !== undefined) prefs.fixedJoystick = flag(saved['fixedJoystick'], prefs.fixedJoystick);
                    if (saved['lbCompact'] !== undefined) prefs.lbCompact = flag(saved['lbCompact'], prefs.lbCompact);
                    /* test() reads the stored value as text (a string in every stored prefs) */
                    if (saved['jsResponseCurve'] !== undefined && /^(linear|ease|aggressive)$/.test(saved['jsResponseCurve'] as string)) prefs.jsResponseCurve = saved['jsResponseCurve'] as string;
                    if (saved['jsSize'] !== undefined) prefs.jsSize = num(saved['jsSize'], 0.5, 2, prefs.jsSize);
                    if (saved['jsOpacity'] !== undefined) prefs.jsOpacity = num(saved['jsOpacity'], 0.2, 1, prefs.jsOpacity);
                    if (saved['respawnBtn'] !== undefined) prefs.respawnBtn = flag(saved['respawnBtn'], prefs.respawnBtn);
                    if (saved['zoomBtns'] !== undefined) prefs.zoomBtns = flag(saved['zoomBtns'], prefs.zoomBtns);
                    if (saved['freeSpecBtn'] !== undefined) prefs.freeSpecBtn = flag(saved['freeSpecBtn'], prefs.freeSpecBtn);
                    if (typeof saved['powerSaver'] === 'string' && /^(auto|on|off)$/.test(saved['powerSaver'])) prefs.powerSaver = saved['powerSaver'];
                }
            } catch (e) {
                /* #212: stored text that is not JSON reads as the defaults and the next save replaces it: one raw copy first */
                if (typeof window.lmUtil.lsKeepBroken === 'function') window.lmUtil.lsKeepBroken(PREF_KEY, rd.value);
            }
            /* #212: the store and this tab's preferences as read: what savePrefs compares with (map-settings.js lmBagText);
             * a stored preference this version does not know (a newer version's) is written back as it is */
            if (rd.ok && typeof lmBagLoad === 'function') lmBagLoad(PREF_KEY, rd.value, lmBagRows(prefs), savedObj);
        }
        readPrefs();
        /* #198 review UI198-R17: a save that did not reach the storage was told (once until a save works again) */
        var prefsSaveTold = false;
        /* true: stored. false: in effect for this visit only (storage full or blocked, or its read refused); the next
         * change saves them all again (#212: the preferences another tab changed stay, lmBagText) */
        function savePrefs(): boolean {
            var saved = false;
            try {
                if (prefsUnread) { if (!window.lmUtil.lsWritable(PREF_KEY)) throw new Error('unread'); prefsUnread = false; }
                /* a refused read or write notes nothing */
                if (typeof lmBagText === 'function') {
                    var rows = lmBagRows(prefs), w = lmBagText(PREF_KEY, (window.lmStore || localStorage).getItem(PREF_KEY), prefs, rows);
                    if (w.text !== null) (window.lmStore || localStorage).setItem(PREF_KEY, w.text);
                    lmBagNote(PREF_KEY, w.text, rows, w.kept, w.gone, w.extra);
                } else (window.lmStore || localStorage).setItem(PREF_KEY, JSON.stringify(prefs));
                saved = true;
            } catch (e) { }
            /* the same words as the Settings tab's own failed save (app-settings-storage.js) */
            if (!saved && !prefsSaveTold) shareToast('warning', 'modules.smalltools.storageFull');
            prefsSaveTold = !saved;
            return saved;
        }

        /* ── LEFT side: ☰ menu + hidden drawer ── */
        var rootL: LmMobileGroup = mk('div'); rootL.id = 'lm-mc-l';
        document.body.appendChild(rootL);

        /* drawer: secondary buttons (hidden by default, opens right) */
        var drawer = mk('div'); drawer.id = 'lm-drawer';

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
        /* minimap draw mode (the Hotkeys window's hk-minimapDraw): then a drag on the minimap draws */
        var bDraw = mkd('\u270F');
        bDraw.classList.add('lm-nomenu');
        
        drawer.appendChild(bAI);
        drawer.appendChild(bPaus);
        /* replay seek: shown only while a replay plays (see syncAiPause) */
        var bRwd = mkd('\u23EA'), bFwd = mkd('\u23E9');
        bRwd.style.display = 'none'; bFwd.style.display = 'none';
        drawer.appendChild(bRwd);
        drawer.appendChild(bFwd);
        drawer.appendChild(bChat);
        drawer.appendChild(bWave);
        drawer.appendChild(bDraw);

        /* ☰ menu button: leftmost, always visible, toggles helloContainer */
        var bMenu = mkb('☰', null, true);
        rootL.appendChild(bMenu);
        rootL.appendChild(drawer);

        /* Settings > Mobile / Touch: a section of the Settings tab (options-box, the search meets its rows) */
        var sp = mk('div'); sp.id = 'lm-sp'; sp.className = 'options-box mobileTouchGroup';
        function buildSettingsHtml() {
            function spLbl(k: string, c?: string) { return '<span' + (c ? ' class="' + escH(c) + '"' : '') + ' data-i18n="' + escH(k) + '">' + escH(T(k)) + '</span>'; }
            /* a slider row: its name and value, the slider under them (one row for the settings search) */
            function spRange(k: string, id: string, min: number, max: number, step: number, v: number, unit: string) {
                return '<div class="lm-sp-sl"><label for="' + id + '">' + spLbl(k, 'lm-t') + ' <span id="' + id + '-v">' + v + unit + '</span></label>' +
                    '<input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '"></div>';
            }
            return '<h5 class="menu-main-color" data-i18n="misc.mobile.section">' + escH(T('misc.mobile.section')) + '</h5>' +
                spRange('misc.mobile.joystick', 'lm-js', 100, 600, 25, Number(prefs.jsSensitivity), '') +
                spRange('misc.mobile.opacity', 'lm-op', 20, 100, 5, Math.round(prefs.btnOpacity * 100), '%') +
                spRange('misc.mobile.btnSize', 'lm-bs', 50, 150, 5, Math.round(prefs.btnScale * 100), '%') +
                spRange('misc.mobile.hudFade', 'lm-hf', 0, 100, 5, Math.round(prefs.hudFade * 100), '%') +
                '<label><input type="checkbox" id="lm-sw"' + (prefs.swipeSplit ? ' checked' : '') + '> ' + spLbl('misc.mobile.flickSplit', 'lm-t') + '</label>' +
                (_lmmTouchOnly ?
                    '<label><input type="checkbox" id="lm-mbswipe"' + (prefs.mbSwipe ? ' checked' : '') + '> ' + spLbl('misc.mobile.mbSwipe', 'lm-t') + '</label>' : '') +
                (_lmmTouchOnly && typeof window.DeviceOrientationEvent === 'function' ?
                    '<label><input type="checkbox" id="lm-tiltaim"> ' + spLbl('misc.mobile.tiltAim', 'lm-t') + '</label>' : '') +
                (_lmmTouchOnly && typeof window.DeviceMotionEvent === 'function' ?
                    '<label><input type="checkbox" id="lm-shakezoom"> ' + spLbl('misc.mobile.shakeZoom', 'lm-t') + '</label>' : '') +
                '<label' + (browserFeedback ? ' style="display:none"' : '') + '><input type="checkbox" id="lm-novib"' + (prefs.muteVibration ? ' checked' : '') + '> ' + spLbl('misc.mobile.noVibration', 'lm-t') + '</label>' +
                '<label><input type="checkbox" id="lm-stoprel"' + (prefs.stopOnRelease ? ' checked' : '') + '> ' + spLbl('misc.mobile.stopRelease', 'lm-t') + '</label>' +
                '<label' + (browserFeedback ? ' style="display:none"' : '') + '><input type="checkbox" id="lm-taphap"' + (prefs.tapHaptic ? ' checked' : '') + '> ' + spLbl('misc.mobile.tapHaptic', 'lm-t') + '</label>' +
                (browserFeedback ? '<div id="lm-browser-feedback">' +
                    '<label>' + spLbl('misc.mobile.feedback.title', 'lm-t') + '</label>' +
                    (!canVibrate() ? '<label>' + spLbl('misc.mobile.feedback.unsupported', 'lm-t') + '</label>' : '') +
                    '<label>' + spLbl('misc.mobile.feedback.duration', 'lm-t') + ' <select id="lm-haptic-duration"' + (!canVibrate() ? ' disabled' : '') + '>' +
                    ['short', 'normal', 'long'].map(function (v) { return '<option data-i18n="misc.mobile.feedback.' + v + '" value="' + v + '"' + (prefs['hapticDuration'] === v ? ' selected' : '') + '>' + escH(T('misc.mobile.feedback.' + v)) + '</option>'; }).join('') + '</select></label>' +
                    feedbackOptions.map(function ([key, label]) {
                        return '<label><input type="checkbox" id="lm-' + key + '"' + (prefs[key] ? ' checked' : '') +
                            (!canVibrate() ? ' disabled' : '') + '> ' + spLbl('misc.mobile.feedback.' + label, 'lm-t') + '</label>';
                    }).join('') +
                    '</div>' : '') +
                '<label><input type="checkbox" id="lm-qcmd"' + (prefs.quickCmds ? ' checked' : '') + '> ' + spLbl('misc.mobile.quickChat', 'lm-t') + '</label>' +
                '<label><input type="checkbox" id="lm-pingbtn"' + (prefs.pingBtn ? ' checked' : '') + '> ' + spLbl('misc.mobile.pingButton', 'lm-t') + '</label>' +
                (_lmmTouchOnly ?
                    '<label><input type="checkbox" id="lm-tactical-radial"' + (prefs.tacticalRadial ? ' checked' : '') + '> ' + spLbl('misc.mobile.tacticalRadial', 'lm-t') + '</label>' +
                    '<label><input type="checkbox" id="lm-touch-ripple"' + (prefs.touchRipple ? ' checked' : '') + '> ' + spLbl('misc.mobile.touchRipple', 'lm-t') + '</label>' +
                    (window.SpeechRecognition || window.webkitSpeechRecognition ?
                        '<label><input type="checkbox" id="lm-voice-tactical"' + (prefs.voiceTactical ? ' checked' : '') + '> ' + spLbl('misc.mobile.voiceTactical', 'lm-t') + '</label>' : '') +
                    (typeof window.SpeechSynthesisUtterance === 'function' && window.speechSynthesis ?
                        '<label><input type="checkbox" id="lm-read-team"> ' + spLbl('misc.mobile.readTeam', 'lm-t') + '</label>' : '') : '') +
                /* stylus aiming on phones and on hybrid pen devices (penMode) */
                (typeof window.PointerEvent === 'function' ?
                    '<label><input type="checkbox" id="lm-pen-aim"' + (prefs.penAim ? ' checked' : '') + '> ' + spLbl('misc.mobile.penAim', 'lm-t') + '</label>' : '') +
                '<label><input type="checkbox" id="lm-tdir"' + (prefs.targetMode ? ' checked' : '') + '> ' + spLbl('misc.mobile.touchDir', 'lm-t') + '</label>' +
                '<label><input type="checkbox" id="lm-fixjs"' + (prefs.fixedJoystick ? ' checked' : '') + '> ' + spLbl('misc.mobile.fixedJoystick', 'lm-t') + '</label>' +
                spRange('pkg.agm.jsSize', 'lm-jss', 50, 200, 10, Math.round(prefs.jsSize * 100), '%') +
                spRange('pkg.agm.jsOpacity', 'lm-jso', 20, 100, 5, Math.round(prefs.jsOpacity * 100), '%') +
                '<label><input type="checkbox" id="lm-lbc"' + (prefs.lbCompact ? ' checked' : '') + '> ' + spLbl('misc.mobile.lbCompact', 'lm-t') + '</label>' +
                '<label>' + spLbl('misc.mobile.responseCurve', 'lm-t') + ' <select id="lm-jrc">' + '<option value="linear"' + (prefs.jsResponseCurve === 'linear' ? ' selected' : '') + '>' + escH(T('misc.mobile.curveLinear')) + '</option>' + '<option value="ease"' + (prefs.jsResponseCurve === 'ease' ? ' selected' : '') + '>' + escH(T('misc.mobile.curveEase')) + '</option>' + '<option value="aggressive"' + (prefs.jsResponseCurve === 'aggressive' ? ' selected' : '') + '>' + escH(T('misc.mobile.curveAggressive')) + '</option></select></label>' +
                '<label><input type="checkbox" id="lm-zoombtn"' + (prefs.zoomBtns ? ' checked' : '') + '> ' + spLbl('misc.mobile.zoomBtns', 'lm-t') + '</label>' +
                '<label><input type="checkbox" id="lm-freespec"' + (prefs.freeSpecBtn ? ' checked' : '') + '> ' + spLbl('misc.mobile.freeSpec', 'lm-t') + '</label>' +
                '<label><input type="checkbox" id="lm-respbtn"' + (prefs.respawnBtn ? ' checked' : '') + '> ' + spLbl('pkg.agm.respawnBtn', 'lm-t') + '</label>' +
                '<label>' + spLbl('misc.mobile.powerSaver', 'lm-t') + ' <select id="lm-ps"><option value="auto"' + (prefs.powerSaver === 'auto' ? ' selected' : '') + '>' + escH(T('misc.mobile.powerAuto')) + '</option><option value="on"' + (prefs.powerSaver === 'on' ? ' selected' : '') + '>' + escH(T('misc.mobile.powerOn')) + '</option><option value="off"' + (prefs.powerSaver === 'off' ? ' selected' : '') + '>' + escH(T('misc.mobile.powerOff')) + '</option></select></label>' +
                '<div class="lm-presets">' +
                '<button type="button" id="lm-preset-std">' + spLbl('misc.mobile.presetStd') + '</button>' +
                '<button type="button" id="lm-preset-cmp">' + spLbl('misc.mobile.presetCompact') + '</button>' +
                '<button type="button" id="lm-preset-pro">' + spLbl('misc.mobile.presetPro') + '</button>' +
                '</div>' +
                '<div class="lm-sp-share"><div class="lm-presets">' +
                '<button type="button" id="lm-share-exp">' + spLbl('misc.mobile.shareExport') + '</button>' +
                (_lmmTouchOnly && typeof navigator.share === 'function' ?
                    '<button type="button" id="lm-share-native">' + spLbl('misc.mobile.shareNative') + '</button>' : '') +
                '<button type="button" id="lm-share-imp">' + spLbl('misc.mobile.shareImport') + '</button>' +
                '</div>' +
                '<input type="text" id="lm-share-box" style="display:none;width:100%;margin-top:4px;font-size:11px;padding:3px 6px;box-sizing:border-box;" placeholder="' + escH(T('misc.mobile.sharePh')) + '" aria-label="' + escH(T('misc.mobile.sharePh')) + '"></div>' +
                '<button type="button" id="lm-ed-open">' + spLbl('misc.mobile.editControls') + '</button>' +
                (_lmmTouchOnly ? '<div class="lm-presets"><button type="button" id="lm-left-preset">' + spLbl('pkg.agm.presetLeft') + '</button></div>' : '');
        }
        sp.innerHTML = buildSettingsHtml();
        /* a change here is a phone preference (lm-mobile-prefs, saved by its own handler below), not a
         * gameplay setting: the Settings tab's listeners on #og-options (application.setSettings by the
         * input's id, the "Needs: ..." refresh) never see it */
        sp.addEventListener('change', function (e) { e.stopPropagation(); });
        /* Settings > Mobile / Touch: the first section of the Settings tab (#198; the gear button and its
         * floating panel are gone). The menu may be built after the controls: tried now, on every menu
         * change and every 500 ms for 2 minutes at most (a stop once it is there).
         * The section belongs to the current #og-options: a section left in a removed or replaced
         * container is moved back (the same node: its handlers and values stay, never a second copy).
         * A mount while the settings search filters the tab runs that filter again through the search
         * box's own input path, so a late section is filtered like the others. */
        function mountMobileSettings(): boolean {
            var opts = document.getElementById('og-options');
            if (!opts) return false;
            if (sp.parentNode === opts) return true;
            opts.insertBefore(sp, opts.firstChild);
            var ss = document.getElementById('lm-settings-search');
            if (ss && ss instanceof HTMLInputElement && ss.value.trim()) ss.dispatchEvent(new Event('input', { bubbles: true }));
            return true;
        }
        if (!mountMobileSettings()) {
            var spMountTries = 0;
            var spMountTimer = setInterval(function () {
                if (mountMobileSettings() || ++spMountTries >= 240) clearInterval(spMountTimer);
            }, 500);
        }
        var drawerEnd = document.createComment('lm-drawer-end'); drawer.appendChild(drawerEnd);

        /* stable insertion point for drawer controls: drawerEnd (a comment node) is never moved
         * by the editor and never acts as a flex item, so insertBefore never meets a control the
         * editor moved to a slot. */
        function drawerInsert(el: Node) {
            drawer.insertBefore(el, drawerEnd);
        }
        /* the left button group's opacity (the buttons' opacity setting) */
        function leftOpacity() {
            return String(prefs.btnOpacity);
        }

        function applyPrefs() {
            rootL.style.opacity = leftOpacity();
            rootR.style.opacity = prefs.btnOpacity;
            smallR.style.opacity = prefs.btnOpacity;
            /* important: the stylesheet locks #lm-mc-l with transform:none!important, which beat a
             * plain inline scale, so Button size never reached the left group */
            rootL.style.setProperty('transform', 'scale(' + prefs.btnScale + ')', 'important');
            rootL.style.transformOrigin = 'bottom left';
            rootR.style.transform = 'scale(' + prefs.btnScale + ')';
            rootR.style.transformOrigin = 'bottom right';
            smallR.style.transform = 'scale(' + prefs.btnScale + ')';
            smallR.style.transformOrigin = 'bottom right';
            joystickLook();
            layoutRefresh();
            mbMod().resync(false);
        }
        /* joystick size and opacity (Settings > Mobile / Touch); at 100 % the stylesheet's own 120 / 50 px and full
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
        /* the panel's inputs, made by sp.innerHTML above (one that is missing or of another kind throws) */
        var ctl = function (sel: string): HTMLInputElement { return mmNeed(mmAsType(sp.querySelector(sel), window.HTMLInputElement)); };
        ctl('#lm-js').addEventListener('input', function () {
            prefs.jsSensitivity = parseInt(this.value, 10);
            mmNeed(sp.querySelector('#lm-js-v')).textContent = this.value;
        });
        mmNeed(sp.querySelector('#lm-js')).addEventListener('change', function () { savePrefs(); });
        ctl('#lm-op').addEventListener('input', function () {
            prefs.btnOpacity = parseInt(this.value, 10) / 100;
            mmNeed(sp.querySelector('#lm-op-v')).textContent = this.value + '%';
            applyPrefs();
        });
        mmNeed(sp.querySelector('#lm-op')).addEventListener('change', function () { savePrefs(); });
        /* #198 review UI198-R15: an editor asked for in Settings opens only while that request is the newest one and
         * the menu is still open (back in the game while it loads: nothing opens over the play); a failed download is
         * told and the next tap tries again. The triple tap of the menu button (gameplay) keeps its own route */
        var edAsk = 0;
        var edOff = function () { };
        /* #198 UI198-R18: a request made stale (a newer one, the menu closed) lets its watch go at once; each request
         * also lets its own watch go when it settles, never a newer request's */
        function edStale() { edAsk++; var off = edOff; edOff = function () { }; off(); }
        /* #198 review follow-up: a request waiting for something (the editor download, a share sheet) that came from a
         * control of this section is stale once that control is hidden, also when it is shown again before the answer
         * (another Settings tab, a search that filters it out, the menu closed). One ResizeObserver per kind, only while
         * it waits (a hidden element's box becomes 0 x 0); none without the API (the checks at the answer remain) */
        function watchHidden(el: Element | null, still: () => boolean, stale: () => void): () => void {
            var ro: ResizeObserver | null = null;
            var off = function () { if (ro) { try { ro.disconnect(); } catch (e) { } ro = null; } };
            if (!el || typeof ResizeObserver !== 'function') return off;
            try {
                ro = new ResizeObserver(function () {
                    if (!still()) { off(); return; }
                    if (!el.isConnected || !el.getClientRects().length) { stale(); off(); }
                });
                ro.observe(el);
            } catch (e) { off(); }
            return off;
        }
        /* from: the control that asked (UI198-R15 follow-up: the editor opens only while that control is still on screen
         * and has not been hidden since) */
        function settingsEditor(run: () => void, from?: Element | null) {
            edStale();
            var gen = edAsk;
            var myOff = from ? watchHidden(from, function () { return gen === edAsk; }, function () { edAsk++; }) : function () { };
            edOff = myOff;
            var settle = function () { myOff(); if (edOff === myOff) edOff = function () { }; };
            loadEditor(function () {
                settle();
                if (gen !== edAsk) return;
                if (!isMenuVisible() || (from && (!from.isConnected || !from.getClientRects().length))) return;
                run();
            }, function () {
                settle();
                if (gen !== edAsk) return;
                shareToast('warning', 'misc.mobile.editorLoadFailed');
            });
        }
        var edOpenBtn = mmNeed(sp.querySelector('#lm-ed-open'));
        edOpenBtn.addEventListener('click', function () {
            settingsEditor(function () { if (window.LMMobileEditor && window.LMMobileEditor.open) window.LMMobileEditor.open(); }, edOpenBtn);
        });
        var leftPreset = sp.querySelector('#lm-left-preset');
        if (leftPreset) leftPreset.addEventListener('click', function () {
            settingsEditor(function () {
                var ed = window.LMMobileEditor;
                if (ed && ed.openPreset) ed.openPreset('left');
            }, leftPreset);
        });
        function applyMobilePreset(kind: 'std' | 'cmp' | 'pro') {
            if (kind === 'std') {
                prefs.btnOpacity = 0.65; prefs.btnScale = 1.0; prefs.hudFade = 0.35;
                prefs.lbCompact = false; prefs.tapHaptic = false; prefs.zoomBtns = false;
                prefs.jsResponseCurve = 'linear'; prefs.fixedJoystick = false;
            } else if (kind === 'cmp') {
                prefs.btnOpacity = 0.55; prefs.btnScale = 0.85; prefs.hudFade = 0.2;
                prefs.lbCompact = true; prefs.zoomBtns = false;
            } else {
                prefs.btnOpacity = 0.75; prefs.btnScale = 1.05; prefs.hudFade = 0.3;
                prefs.lbCompact = true; prefs.tapHaptic = true; prefs.zoomBtns = true;
                prefs.jsResponseCurve = 'aggressive'; prefs.fixedJoystick = false;
            }
            var syncRange = function (id: string, vId: string, pct: number) {
                ctl(id).value = String(pct);
                mmNeed(sp.querySelector(vId)).textContent = pct + '%';
            };
            syncRange('#lm-op', '#lm-op-v', Math.round(prefs.btnOpacity * 100));
            syncRange('#lm-bs', '#lm-bs-v', Math.round(prefs.btnScale * 100));
            syncRange('#lm-hf', '#lm-hf-v', Math.round(prefs.hudFade * 100));
            ctl('#lm-lbc').checked = prefs.lbCompact;
            ctl('#lm-taphap').checked = prefs.tapHaptic;
            if (browserFeedback && kind !== 'cmp') {
                prefs['hapticSplit'] = prefs.tapHaptic;
                prefs['hapticFeed'] = prefs.tapHaptic;
                ctl('#lm-hapticSplit').checked = prefs.tapHaptic;
                ctl('#lm-hapticFeed').checked = prefs.tapHaptic;
            }
            ctl('#lm-zoombtn').checked = prefs.zoomBtns;
            ctl('#lm-fixjs').checked = prefs.fixedJoystick;
            mmNeed(mmAsType(sp.querySelector('#lm-jrc'), window.HTMLSelectElement)).value = prefs.jsResponseCurve;
            savePrefs(); applyPrefs(); applyLbCompact(); buildZoomButtons(); repositionButtons();
        }
        mmNeed(sp.querySelector('#lm-preset-std')).addEventListener('click', function () { applyMobilePreset('std'); });
        mmNeed(sp.querySelector('#lm-preset-cmp')).addEventListener('click', function () { applyMobilePreset('cmp'); });
        mmNeed(sp.querySelector('#lm-preset-pro')).addEventListener('click', function () { applyMobilePreset('pro'); });
        function shareToast(kind: 'success' | 'warning', key: string, vars?: unknown) {
            var u = window.LM && window.LM.ui;
            var msg = T(key, vars);
            if (u && typeof u.toast === 'function') u.toast(kind, msg);
            else if (window.toastr && typeof window.toastr[kind] === 'function') window.toastr[kind](msg);
        }
        function stripProtoArr(arr: unknown[], depth: number): unknown[] {
            if (depth > 8) return [];
            var out: unknown[] = [];
            for (var i = 0; i < arr.length; i++) {
                var v = arr[i];
                if (Array.isArray(v)) out.push(stripProtoArr(v, depth + 1));
                else if (v && typeof v === 'object') { var sub = stripProtoKeys(v, depth + 1); if (sub) out.push(sub); }
                else out.push(v);
            }
            return out;
        }
        function stripProtoKeys(obj: unknown, depth: number): Record<string, unknown> | null {
            if (depth > 8 || !obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
            var out: Record<string, unknown> = {};
            var src = obj as Record<string, unknown>;
            var keys = Object.keys(src);
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i];
                if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
                var v = src[k];
                if (Array.isArray(v)) {
                    out[k] = stripProtoArr(v, depth + 1);
                } else if (v && typeof v === 'object') {
                    var sub = stripProtoKeys(v, depth + 1);
                    if (sub) out[k] = sub;
                } else {
                    out[k] = v;
                }
            }
            return out;
        }
        function encodeShareCode(pObj: LmMobilePrefs, lObj: unknown): string {
            var raw = JSON.stringify({ v: 1, p: pObj, l: lObj || null });
            var bytes = encodeURIComponent(raw).replace(/%([0-9A-F]{2})/g, function (_m, hex: string) {
                return String.fromCharCode(parseInt(hex, 16));
            });
            return 'LM1:' + btoa(bytes);
        }
        function decodeShareCode(raw: string): { p: Record<string, unknown>, l: Record<string, unknown> | null } | null {
            if (typeof raw !== 'string') return null;
            var trimmed = raw.trim();
            if (trimmed.indexOf('LM1:') !== 0 || trimmed.length > 32768) return null;
            try {
                var bin = atob(trimmed.slice(4));
                var esc = '';
                for (var i = 0; i < bin.length; i++) {
                    var hx = bin.charCodeAt(i).toString(16);
                    esc += '%' + (hx.length < 2 ? '0' + hx : hx);
                }
                /* JSON: an object with v 1 is checked next */
                var parsed: { v?: unknown, p?: unknown, l?: unknown } | null = JSON.parse(decodeURIComponent(esc));
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.v !== 1) return null;
                var cleanP = stripProtoKeys(parsed.p, 0);
                if (!cleanP || !Object.keys(cleanP).length) return null;
                var cleanL = parsed.l != null ? stripProtoKeys(parsed.l, 0) : null;
                if (parsed.l != null && !cleanL) return null;
                return { p: cleanP, l: cleanL };
            } catch (e) {
                return null;
            }
        }
        var shareBox = mmNeed(mmAsType(sp.querySelector('#lm-share-box'), window.HTMLInputElement));
        var shareGen = 0;
        /* the watch of the pending native share's row (watchHidden) */
        var shareOff = function () { };
        /* #198 UI198-R18: a share made stale (an Import or Export tap, a newer share, the menu closed) lets its row watch go
         * at once; a share also lets its own watch go when it settles, never a newer share's */
        function shareStale() { shareGen++; var off = shareOff; shareOff = function () { }; off(); }
        shareBox.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); importFromBox(); }
        });
        shareBox.addEventListener('keyup', function (e) { e.stopPropagation(); });
        function readSavedLayout(): unknown {
            try {
                if (window.LMMobileEditor && typeof window.LMMobileEditor.store === 'function') return window.LMMobileEditor.store();
                var rawL = (window.lmStore || localStorage).getItem('lm-mobile-layouts');
                return rawL ? JSON.parse(rawL) : null;
            } catch (e) { return null; }
        }
        /* #212: a code's layouts over the stored ones. The code's current layout, active name, snap and bar place apply as
         * before; its named layouts are added to this device's (a code from a device without named layouts carried an empty
         * set, which wiped them). The code's go first, and on a name both have the code's wins. More named layouts than the
         * editor keeps (12, cleanStore) refuse the code in importFromBox (#212 F03): none of them is dropped.
         * A stored value without named layouts (none, damaged, an older one): the code's as it is. */
        function mergeShareLayouts(code: Record<string, unknown>, storedRaw: string | null): Record<string, unknown> {
            var stored: unknown = null;
            try { stored = storedRaw ? JSON.parse(storedRaw) : null; } catch (e) { stored = null; }
            var have = stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, unknown>)['named'] : null;
            if (!have || typeof have !== 'object' || Array.isArray(have)) return code;
            var mine = have as Record<string, unknown>, theirs = code['named'];
            var named: Record<string, unknown> = {}, out: Record<string, unknown> = {};
            Object.keys(code).forEach(function (k) { out[k] = code[k]; });
            if (theirs && typeof theirs === 'object' && !Array.isArray(theirs)) {
                var t = theirs as Record<string, unknown>;
                Object.keys(t).forEach(function (k) { named[k] = t[k]; });
            }
            Object.keys(mine).forEach(function (k) {
                if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && !Object.prototype.hasOwnProperty.call(named, k)) named[k] = mine[k];
            });
            out['named'] = named;
            return out;
        }
        function importFromBox() {
            /* any Import tap (also the one that only opens the empty box) makes a pending share's answer stale */
            shareStale();
            if (shareBox.style.display === 'none' || !shareBox.value.trim()) {
                shareBox.style.display = 'block';
                shareBox.focus();
                return;
            }
            var dec = decodeShareCode(shareBox.value);
            /* #212: the code's layouts per entry by the settings import's rule for the same key (map-settings.js
             * lmTouchLayoutsFit): a current or named layout the editor drops refuses the code before anything is written.
             * play.html loads map-settings.js before this file; without its rules (F06) layouts are not taken unchecked */
            if (!dec || (dec.l && (typeof lmTouchLayoutsFit !== 'function' || typeof lmTouchNamedKept !== 'function' || !lmTouchLayoutsFit(dec.l)))) { shareToast('warning', 'misc.mobile.shareInvalid'); return; }
            /* #198 review UI198-R14: the preferences and the layouts are stored together, or the code is kept to try again.
             * localStorage has no transaction: a refused write puts back what this import wrote, and what is stored then
             * is read again and said as it is */
            var oldP: string | null = null, oldL: string | null = null;
            /* a refused read cannot be told from a key that is not there, and nothing could be put back: nothing is written */
            try { oldP = (window.lmStore || localStorage).getItem(PREF_KEY); oldL = (window.lmStore || localStorage).getItem('lm-mobile-layouts'); } catch (e) { shareToast('warning', 'misc.mobile.shareImportFailed'); return; }
            /* #212 F03: the code's named layouts and this device's together are more than the editor keeps (its cleanStore
             * would drop the device's last ones): the editor's own message, nothing written, the code stays to try again */
            var newL = dec.l ? mergeShareLayouts(dec.l, oldL) : null;
            if (newL && lmTouchNamedKept(newL['named']) > LM_TOUCH_MAX_NAMED) {
                shareToast('warning', 'misc.editor.maxNamed', [LM_TOUCH_MAX_NAMED]);
                return;
            }
            var newP = JSON.stringify(dec.p), okP = true, okL = true;
            try { (window.lmStore || localStorage).setItem(PREF_KEY, newP); } catch (e) { okP = false; }
            /* a refused layouts write left the stored layouts as they were */
            if (okP && newL) { try { (window.lmStore || localStorage).setItem('lm-mobile-layouts', JSON.stringify(newL)); } catch (e) { okL = false; } }
            /* #269: both parts kept now (the store writes in batches); a refused batch is a refused layouts write */
            if (okP && okL && window.lmStore && !window.lmStore.flush()) {
                okL = false;
                if (newL) { try { if (oldL === null) window.lmStore.removeItem('lm-mobile-layouts'); else window.lmStore.setItem('lm-mobile-layouts', oldL); } catch (e) { } }
            }
            if (!okP || !okL) {
                /* the preferences are put back only while they are still what this import wrote (another tab's newer ones stay) */
                var back = true;
                if (okP && newP !== oldP) {
                    try {
                        if ((window.lmStore || localStorage).getItem(PREF_KEY) === newP) { if (oldP === null) (window.lmStore || localStorage).removeItem(PREF_KEY); else (window.lmStore || localStorage).setItem(PREF_KEY, oldP); }
                        back = (window.lmStore || localStorage).getItem(PREF_KEY) !== newP;
                    } catch (e) { back = false; }
                }
                if (back) { shareToast('warning', 'misc.mobile.shareImportFailed'); return; }
                /* not put back: the code's preferences are stored, its layouts are not. What is stored applies (as after a
                 * reload), the code stays in its box, and the player is told that only a part was saved */
                reloadPrefs();
                psSel.value = prefs.powerSaver;
                syncPowerSaver();
                shareToast('warning', 'misc.mobile.shareImportPartial');
                return;
            }
            if (dec.l) {
                if (window.LMMobileEditor && typeof window.LMMobileEditor.reload === 'function') window.LMMobileEditor.reload();
                else loadEditor(function () { if (window.LMMobileEditor && typeof window.LMMobileEditor.reload === 'function') window.LMMobileEditor.reload(); });
            }
            reloadPrefs();
            savePrefs();
            psSel.value = prefs.powerSaver;
            syncPowerSaver();
            shareBox.value = '';
            shareBox.style.display = 'none';
            shareToast('success', 'misc.mobile.shareImported');
        }
        mmNeed(sp.querySelector('#lm-share-exp')).addEventListener('click', function () {
            shareStale();
            showShareCode(encodeShareCode(prefs, readSavedLayout()));
        });
        var nativeShare = sp.querySelector('#lm-share-native');
        if (nativeShare) nativeShare.addEventListener('click', function () { shareNative(); });
        function shareNative() {
            /* #198 review UI198-R13: this share's own number: a later share, an export, an import or the menu closing
             * (menuVisibility) makes its late answer stale */
            shareStale();
            var gen = shareGen;
            var code = encodeShareCode(prefs, readSavedLayout());
            /* Invoke the share sheet before any focus or asynchronous operation. */
            try {
                var data: ShareData = { text: code };
                if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
                    var pend = navigator.share(data);
                    /* UI198-R13 follow-up: the share row hidden while the sheet is open (another tab, a search, the
                     * menu), even if shown again before the answer, makes the answer stale */
                    var myOff = watchHidden(sp.querySelector('.lm-sp-share'), function () { return gen === shareGen; }, function () { shareGen++; });
                    shareOff = myOff;
                    var settle = function () { myOff(); if (shareOff === myOff) shareOff = function () { }; };
                    pend.then(function () { settle(); }, function (err: unknown) {
                        settle();
                        if (err instanceof DOMException && err.name === 'AbortError') return;
                        /* No stale panel/keyboard changes after leaving the page, closing the menu or
                         * leaving the Settings tab (or the section filtered out) while the sheet was open. */
                        if (gen === shareGen && shareSectionShown()) showShareCode(code);
                    });
                    return;
                }
            } catch (e) { /* Fall back to the existing export control. */ }
            showShareCode(code);
        }
        /* the share row is on screen: the page shown, the menu open, the Settings tab active and the share
         * block itself not filtered out by the settings search (no box from a display:none ancestor) */
        function shareSectionShown(): boolean {
            var row = sp.querySelector('.lm-sp-share');
            return !document.hidden && isMenuVisible() && sp.isConnected && !!row && row.getClientRects().length > 0;
        }
        function showShareCode(code: string) {
            shareBox.style.display = 'block';
            shareBox.value = code;
            shareBox.focus();
            shareBox.select();
            var copy = window.LM && window.LM.utils && window.LM.utils.copyText;
            if (typeof copy === 'function') {
                /* not copied: the code stays selected in its box to copy by hand, and that is said */
                copy(code, function (ok: boolean) { shareToast(ok ? 'success' : 'warning', ok ? 'misc.mobile.shareCopied' : 'game2.copyFailed'); });
            } else if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(code).then(function () { shareToast('success', 'misc.mobile.shareCopied'); }, function () { shareToast('warning', 'game2.copyFailed'); });
            }
        }
        mmNeed(sp.querySelector('#lm-share-imp')).addEventListener('click', importFromBox);
        var psSel = mmNeed(mmAsType(sp.querySelector('#lm-ps'), window.HTMLSelectElement));
        psSel.addEventListener('change', function () {
            prefs.powerSaver = this.value;
            savePrefs();
            syncPowerSaver();
        });
        ctl('#lm-bs').addEventListener('input', function () {
            prefs.btnScale = parseInt(this.value, 10) / 100;
            mmNeed(sp.querySelector('#lm-bs-v')).textContent = this.value + '%';
            applyPrefs();
        });
        /* the left row's room is in screen pixels: refit it for the new size */
        mmNeed(sp.querySelector('#lm-bs')).addEventListener('change', function () { savePrefs(); repositionButtons(); });
        ctl('#lm-hf').addEventListener('input', function () {
            prefs.hudFade = parseInt(this.value, 10) / 100;
            mmNeed(sp.querySelector('#lm-hf-v')).textContent = this.value + '%';
        });
        mmNeed(sp.querySelector('#lm-hf')).addEventListener('change', function () { savePrefs(); });
        ctl('#lm-sw').addEventListener('change', function () {
            prefs.swipeSplit = this.checked;
            savePrefs();
        });
        ctl('#lm-novib').addEventListener('change', function () { if (!browserFeedback) { prefs.muteVibration = this.checked; savePrefs(); } });
        if (browserFeedback) {
            for (const [key] of feedbackOptions) {
                ctl('#lm-' + key).addEventListener('change', function () {
                    prefs[key] = this.checked;
                    if (!this.checked) stopBrowserFeedback();
                    savePrefs();
                });
            }
            const durationEl = mmNeed(mmAsType(sp.querySelector('#lm-haptic-duration'), window.HTMLSelectElement));
            durationEl.addEventListener('change', function () { prefs['hapticDuration'] = durationEl.value; savePrefs(); });
        }
        ctl('#lm-stoprel').addEventListener('change', function () { prefs.stopOnRelease = this.checked; savePrefs(); });
        /* Direction on touch (like agar.io): the touch point is the cursor, no joystick
         * (prefs.targetMode, also read by the joystick) */
        ctl('#lm-tdir').addEventListener('change', function () {
            prefs.targetMode = this.checked;
            if (prefs.targetMode) jHide();
            savePrefs();
        });
        ctl('#lm-taphap').addEventListener('change', function () { prefs.tapHaptic = this.checked; savePrefs(); });
        /* Quick chat: chat commands 1-4 (Hotkeys > command texts) with one tap instead of the
         * keyboard; sent like the desktop command hotkeys (Expanding Land 2 s window included) */
        var quickBtns: HTMLElement[] = [];
        function buildQuickCmds() {
            quickBtns.forEach(function (b) { if (b.parentNode) b.parentNode.removeChild(b); });
            quickBtns = [];
            if (!prefs.quickCmds) return;
            for (var qi = 1; qi <= 4; qi++) {
                (function (n) {
                    var b = mkd(String(n));
                    try {
                        var cmd = typeof chatCommand !== 'undefined' ? String(chatCommand['comm' + n] || '') : '';
                        if (cmd) {
                            b.title = cmd;
                            b.setAttribute('aria-label', cmd);
                            /* Show the actual configured command, not an unexplained number.
                             * Keep the existing button footprint and expose full text to AT. */
                            var label = cmd.replace(/%currentSector%/g, '').trim();
                            b.textContent = Array.from(label).slice(0, 9).join('').trim() || String(n);
                            b.style.fontSize = '10px';
                            b.style.whiteSpace = 'normal';
                            b.style.overflowWrap = 'anywhere';
                        }
                    } catch (e) { }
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
        ctl('#lm-qcmd').addEventListener('change', function () { prefs.quickCmds = this.checked; savePrefs(); buildQuickCmds(); layoutRefresh(); });
        ctl('#lm-pingbtn').addEventListener('change', function () { prefs.pingBtn = this.checked; savePrefs(); buildPingButton(); layoutRefresh(); });
        var radialToggle = mmAsType(sp.querySelector('#lm-tactical-radial'), window.HTMLInputElement);
        if (radialToggle) radialToggle.addEventListener('change', function () {
            prefs.tacticalRadial = this.checked;
            savePrefs(); buildPingButton(); layoutRefresh();
        });
        var rippleToggle = mmAsType(sp.querySelector('#lm-touch-ripple'), window.HTMLInputElement);
        if (rippleToggle) rippleToggle.addEventListener('change', function () { prefs.touchRipple = this.checked; savePrefs(); syncRipple(); });
        var penToggle = mmAsType(sp.querySelector('#lm-pen-aim'), window.HTMLInputElement);
        if (penToggle) penToggle.addEventListener('change', function () { cancelPen(); prefs.penAim = this.checked; savePrefs(); });
        var voiceToggle = mmAsType(sp.querySelector('#lm-voice-tactical'), window.HTMLInputElement);
        if (voiceToggle) voiceToggle.addEventListener('change', function () { prefs.voiceTactical = this.checked; savePrefs(); buildVoiceButton(); layoutRefresh(); });
        var readToggle = mmAsType(sp.querySelector('#lm-read-team'), window.HTMLInputElement);
        if (readToggle) readToggle.addEventListener('change', function () {
            var voice = window.LM && window.LM.voice;
            if (voice && voice.setTeamReading) this.checked = voice.setTeamReading(this.checked);
            else this.checked = false;
        });
        var swipeToggle = mmAsType(sp.querySelector('#lm-mbswipe'), window.HTMLInputElement);
        if (swipeToggle) swipeToggle.addEventListener('change', function () {
            mbMod().cancel();
            prefs.mbSwipe = this.checked;
            savePrefs();
        });
        ctl('#lm-fixjs').addEventListener('change', function () { prefs.fixedJoystick = this.checked; savePrefs(); });
        ctl('#lm-jss').addEventListener('input', function () {
            prefs.jsSize = parseInt(this.value, 10) / 100;
            mmNeed(sp.querySelector('#lm-jss-v')).textContent = this.value + '%';
            joystickLook();
        });
        mmNeed(sp.querySelector('#lm-jss')).addEventListener('change', function () { savePrefs(); });
        ctl('#lm-jso').addEventListener('input', function () {
            prefs.jsOpacity = parseInt(this.value, 10) / 100;
            mmNeed(sp.querySelector('#lm-jso-v')).textContent = this.value + '%';
            joystickLook();
        });
        mmNeed(sp.querySelector('#lm-jso')).addEventListener('change', function () { savePrefs(); });
        ctl('#lm-lbc').addEventListener('change', function () {
            prefs.lbCompact = this.checked;
            savePrefs();
            applyLbCompact();
        });
        mmNeed(mmAsType(sp.querySelector('#lm-jrc'), window.HTMLSelectElement)).addEventListener('change', function () {
            prefs.jsResponseCurve = this.value;
            savePrefs();
        });
        ctl('#lm-zoombtn').addEventListener('change', function () { prefs.zoomBtns = this.checked; savePrefs(); buildZoomButtons(); layoutRefresh(); });
        ctl('#lm-freespec').addEventListener('change', function () { prefs.freeSpecBtn = this.checked; savePrefs(); buildFreeSpecButton(); layoutRefresh(); });
        ctl('#lm-respbtn').addEventListener('change', function () { prefs.respawnBtn = this.checked; savePrefs(); buildActionButtons(); layoutRefresh(); });

        /* ── RIGHT side: SPLIT + FEED (positioned by JS relative to minimap) ── */
        var rootR: LmMobileGroup = mk('div'); rootR.id = 'lm-mc-r';
        document.body.appendChild(rootR);

        var bSplit = mkb('⚔', 'misc.mobile.split', false);
        var bFeed = mkb('⬤', 'misc.mobile.feed', false);
        rootR.appendChild(bSplit);
        rootR.appendChild(bFeed);

        /* ── SMALL ROW: 4× + 16× (positioned by JS above minimap) ── */
        var smallR: LmMobileGroup = mk('div'); smallR.id = 'lm-mc-sm';
        document.body.appendChild(smallR);

        var bDbl = mks('4×');
        var b16 = mks('16×');
        smallR.appendChild(bDbl);
        smallR.appendChild(b16);
        /* ═══════════════════════════════════════════════════════
         *  MULTIBOX — the slot model and viewport helpers; the switcher and direct selector are
         *  LMmobile-mb.js (loaded at the top of this file, installed below)
         * ═══════════════════════════════════════════════════════ */
        function mbRegistry() {
            var r = window.lmMbPlayers;
            return r && typeof r.get === 'function' ? r : null;
        }
        function mbPlayerNo(): number {
            var reg = window.lmMbPlayers;
            if (reg && typeof reg.activeSlot === 'number' && reg.activeSlot >= 1 && reg.activeSlot <= (typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6)) return reg.activeSlot;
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
        function mbPlayer(slot: number): LmConnection | LmMbUnit | null {
            var r = mbRegistry();
            /* #240: every slot there can be (LM_MB_MAX_PLAYERS; as many as profiles) */
            if (!r || slot < 1 || slot > (typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6) || slot % 1) return null;
            var p = r.get(slot);
            if (!p) return null;
            if (slot === 1) return p === window.legendmod ? p : null;
            var u = p;
            return u.player === true && !u._lmRemoved &&
                (typeof window.lmMbUnitValid !== 'function' || window.lmMbUnitValid(u)) ? u : null;
        }
        function mbGen(slot: number, p: LmConnection | LmMbUnit): number {
            return slot === 1 ? (+(p._connectSeq || 0)) : (+(p.connectionGeneration || 0));
        }
        function mbLife(p: LmConnection | LmMbUnit | null | undefined): number {
            return p ? (+(p._lmLife || 0)) : 0;
        }
        function mbSession(): LmMbSession {
            var m = window.legendmod;
            return { main: m, gen: m && m._connectSeq ? +m._connectSeq : 0 };
        }
        function mbSameSession(k: LmMbSession | null): boolean {
            var m = window.legendmod;
            return !!k && m === k.main && (m && m._connectSeq ? +m._connectSeq : 0) === k.gen;
        }
        function mbSnapshot(slot: number): LmMbSlotSnap | null {
            var p = mbPlayer(slot);
            if (!p) return null;
            return {
                slot: slot,
                p: p,
                epoch: slot === 1 ? 0 : (p.slotEpoch || 0),
                gen: mbGen(slot, p)
            };
        }
        function mbSnapshotValid(k: LmMbSlotSnap | null | undefined): boolean {
            if (!k || mbPlayer(k.slot) !== k.p) return false;
            var ep = k.slot === 1 ? 0 : (k.p.slotEpoch || 0);
            return ep === k.epoch && mbGen(k.slot, k.p) === k.gen;
        }
        function mbEditorOpen() {
            return !!(typeof document !== 'undefined' && document.body && document.body.classList.contains('lm-ed-on'));
        }
        function mbVisibleRectEl(el: HTMLElement | null): boolean {
            return !!(el && !el.hidden && el.style.visibility !== 'hidden' && el.getClientRects().length);
        }
        function mbVisibleRect(el: HTMLElement | null): DOMRect | null {
            if (!mbVisibleRectEl(el)) return null;
            var r = mmNeed(el).getBoundingClientRect();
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
        function mobileSegments(): DOMRectReadOnly[] {
            if (!_lmmTouchOnly) return [];
            var v = (window as Window & { viewport?: { segments?: readonly DOMRectReadOnly[] | null } }).viewport;
            var old = window.visualViewport as (VisualViewport & { segments?: readonly DOMRectReadOnly[] | null }) | null;
            var segments = v && v.segments || old && old.segments;
            if (!segments || segments.length < 2 || segments.length > 4) return [];
            return Array.from(segments).filter(function (r) {
                return Number.isFinite(r.left) && Number.isFinite(r.top) &&
                    Number.isFinite(r.width) && Number.isFinite(r.height) && r.width > 0 && r.height > 0;
            });
        }
        /* Choose the pane nearest the anchor (usually the control that opens a popup).
         * Intersect it with the visible/safe viewport so the keyboard and notches still win. */
        function mbViewport(anchor?: { x: number; y: number }) {
            var v = window.visualViewport;
            var sa = mbSafeInsets();
            var l = v ? v.offsetLeft : 0, t = v ? v.offsetTop : 0;
            var w = v ? v.width : window.innerWidth, h = v ? v.height : window.innerHeight;
            var bounds = {
                left: l + Math.max(6, sa.l + 4),
                top: t + Math.max(6, sa.t + 4),
                right: l + w - Math.max(6, sa.r + 4),
                bottom: t + h - Math.max(6, sa.b + 4)
            };
            var segments = mobileSegments();
            if (segments.length < 2) return bounds;
            var x = anchor ? anchor.x : bounds.right, y = anchor ? anchor.y : bounds.bottom;
            var best = bounds, score = Infinity;
            segments.forEach(function (r) {
                var q = { left: Math.max(bounds.left, r.left + 4), top: Math.max(bounds.top, r.top + 4),
                    right: Math.min(bounds.right, r.right - 4), bottom: Math.min(bounds.bottom, r.bottom - 4) };
                if (q.right <= q.left || q.bottom <= q.top) return;
                var dx = Math.max(q.left - x, 0, x - q.right), dy = Math.max(q.top - y, 0, y - q.bottom);
                var d = dx * dx + dy * dy;
                if (d < score) { best = q; score = d; }
            });
            return best;
        }
        function fitMobileSegment(r: LmMobileRect): LmMobileRect {
            if (mobileSegments().length < 2) return r;
            var v = mbViewport({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
            var scale = Math.min(1, (v.right - v.left) / r.w, (v.bottom - v.top) / r.h);
            if (!(scale > 0)) return r;
            var w = r.w * scale, h = r.h * scale;
            return {
                x: Math.max(v.left, Math.min(v.right - w, r.x + (r.w - w) / 2)),
                y: Math.max(v.top, Math.min(v.bottom - h, r.y + (r.h - h) / 2)), w: w, h: h
            };
        }
        /* the switcher (LMmobile-mb.js) once installed; until then (or when it failed to load) a
         * stand-in that does nothing: only the Multibox button is missing */
        var mbApi: LmMobileMbApi | null = null, mbNone: LmMobileMbApi | null = null;
        function mbMod(): LmMobileMbApi {
            var nop = function () { };
            return mbApi || mbNone || (mbNone = { build: nop, sync: nop, resync: nop, syncManage: nop, place: nop, cancel: nop,
                busy: function () { return false; }, button: function () { return null; } });
        }
        var mbHost: LmMobileMbHost = {
            prefs: function () { return prefs; }, T: T, mk: mk, asType: mmAsType, tById: tById,
            registry: mbRegistry, playerNo: mbPlayerNo, player: mbPlayer, session: mbSession, sameSession: mbSameSession,
            snapshot: mbSnapshot, snapshotValid: mbSnapshotValid, editorOpen: mbEditorOpen, visibleRect: mbVisibleRect, viewport: mbViewport,
            drawer: function () { return typeof drawer !== 'undefined' && drawer && typeof drawerInsert === 'function' ? drawer : null; },
            drawerInsert: function (el) { drawerInsert(el); },
            layoutRefresh: function () { if (typeof layoutRefresh === 'function') layoutRefresh(); },
            holdLeftRow: function () {
                if (typeof _fadeTimer !== 'undefined' && _fadeTimer) { clearTimeout(_fadeTimer); _fadeTimer = null; }
                if (typeof leftOpacity === 'function' && typeof rootL !== 'undefined' && rootL) rootL.style.opacity = leftOpacity();
            },
            menuVisible: function () { return isMenuVisible(); }, chatOn: function () { return chatOn; },
            replayBarShown: function () { return replayBarShown(); },
            hardControls: function () { return [bSplit, bFeed, bDbl, b16]; },
            joy: function () { return { zone: joyZone, r: JR, held: typeof jId !== 'undefined' && jId !== null && typeof org !== 'undefined' && org ? org : null }; },
            swapReset: function () {
                cancelPen();
                var voice = window.LM && window.LM.voice;
                if (voice && voice.cancelOnce) voice.cancelOnce();
                swStart = null; swFiredAt = 0; mbStopClear();
                /* A sensor gesture belongs to the player it began on. Manual held
                 * joystick input still uses the existing rebase policy. */
                if (tiltEnabled && tiltBase && tiltBase.stamp.joy === mbJoySeq) {
                    if (tiltMoved) mbAim = null;
                    tiltBlockedJoy = mbJoySeq; tiltBase = null; tiltMoved = false;
                }
                mbRebaseHeldAim();
            },
            stopPending: function () { return mbStopT !== null; }, stopClear: function () { mbStopClear(); }, clearAim: function () { mbClearAim(); }
        };
        /* installs LMmobile-mb.js once it is there: at the end of boot, or when it arrives later */
        function mbInstall(): boolean {
            if (mbApi || !window.LMMobileMb) return false;
            mbApi = window.LMMobileMb.install(mbHost);
            return true;
        }
        /* optional team ping (the desktop ping hotkeys): tap = "Go here"; hold (or slide) opens a
         * 4-way choice, slide the thumb towards one and lift to send it (lifting without sliding
         * sends nothing). The ping goes where the joystick aims. */
        var bPing: HTMLElement | null = null, bTactical: HTMLElement | null = null;
        var pingWheels: { button: HTMLElement; panel: HTMLElement; cancel: () => void }[] = [];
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
        function mobileTacticalOwner(): LmCtxOwner | null {
            if (mbDeferredBlocked() || typeof captureContextOwner !== 'function' || typeof contextOwnerCurrent !== 'function') return null;
            var lm = window.legendmod, app = window.application;
            /* every game mode, as the desktop context menu (openContextMenu) */
            if (!lm || !app || typeof app.lmMarkerPoint !== 'function') return null;
            var at = app.lmMarkerPoint();
            if (!at) return null;
            var captured = captureContextOwner(typeof lmSessionType === 'function' ? lmSessionType() : '', at[0], at[1]);
            return contextOwnerCurrent(captured) ? captured : null;
        }
        /* Both optional wheels share the original gesture implementation. Rebuild and
         * cancel them together; no extra observers or per-frame work. */
        function _cancelPing() {
            pingWheels.forEach(function (w) { w.cancel(); });
        }
        function buildPingButton() {
            pingWheels.forEach(function (w) { w.cancel(); w.button.remove(); w.panel.remove(); });
            pingWheels = [];
            bPing = prefs.pingBtn ? buildPingWheel(false) : null;
            bTactical = _lmmTouchOnly && prefs.tacticalRadial ? buildPingWheel(true) : null;
        }
        function buildPingWheel(tactical: boolean): HTMLElement {
            var b = mkd(tactical ? '\u2694' : '\uD83D\uDCCD');
            b.classList.add('lm-nomenu');
            if (tactical) {
                b.title = T('misc.mobile.tacticalRadial');
                b.setAttribute('data-i18n-title', 'misc.mobile.tacticalRadial');
            }
            var rad = mk('div'); rad.id = tactical ? 'lm-tactical-rad' : 'lm-ping-rad';
            rad.style.cssText = 'position:fixed;display:none;z-index:100002;pointer-events:none;width:0;height:0;transform-origin:0 0';
            var dirs: typeof PING_DIRS = tactical ?
                [[9, 0, -1, '\u2694', 'game2.ctxAttack'], [10, -1, 0, '\u2694', 'game2.ctxFight'], [11, 1, 0, '\u279C', 'game2.ctxRun']] : PING_DIRS;
            var owner: LmCtxOwner | null = null;
            var ownerFocus = 0;
            var items = dirs.map(function (d) {
                var it = mk('div'), itLbl = mk('span'); itLbl.setAttribute('data-i18n', d[4]); itLbl.textContent = T(d[4]); it.append(document.createTextNode(d[3] + ' '), itLbl);
                it.style.cssText = 'position:absolute;transform:translate(-50%,-50%);left:' + (d[1] * 64) + 'px;top:' + (d[2] * 46) + 'px;' +
                    'white-space:nowrap;padding:6px 10px;border-radius:14px;font:700 13px var(--lm-hud-font,Ubuntu\,Roboto\,sans-serif);color:var(--lm-tc,#fff);' +
                    'background:rgba(0,36,62,.88);background:color-mix(in srgb,var(--lm-pc,#00243e) 88%,transparent);border:1.5px solid rgba(1,217,204,.35);border:1.5px solid color-mix(in srgb,var(--lm-mc,#01d9cc) 35%,transparent)';
                rad.appendChild(it);
                return it;
            });
            document.body.appendChild(rad);
            var tid: number | null = null, sx = 0, sy = 0, holdT = 0, open = false, pick = 0;
            function openRad() {
                if (open || tid === null) return;
                open = true;
                clearTimeout(holdT);
                /* kept on screen: near the bottom edge it is drawn a little above the thumb */
                var x = Math.max(115, Math.min(window.innerWidth - 115, sx)), y = Math.max(70, Math.min(window.innerHeight - 70, sy));
                rad.style.left = x + 'px';
                rad.style.top = y + 'px';
                rad.style.transform = '';
                rad.style.display = 'block';
                /* a longer translation (Polish "Niebezpieczeństwo") reached past the screen edge:
                 * move the choice in by what its labels need (measured once, on opening) */
                var l = Infinity, r = -Infinity, t = Infinity, bt = -Infinity;
                items.forEach(function (it) {
                    var q = it.getBoundingClientRect();
                    l = Math.min(l, q.left); r = Math.max(r, q.right); t = Math.min(t, q.top); bt = Math.max(bt, q.bottom);
                });
                /* #146 LM-C04: inside the visible screen less a notch or rounded corner (the safe area
                 * the multibox picker keeps), not the whole layout viewport */
                var vp = mbViewport({ x: sx, y: sy });
                var scale = Math.min(1, (vp.right - vp.left) / Math.max(1, r - l), (vp.bottom - vp.top) / Math.max(1, bt - t));
                if (scale > 0 && scale < 1) {
                    rad.style.transform = 'scale(' + scale + ')';
                    l = x + (l - x) * scale; r = x + (r - x) * scale;
                    t = y + (t - y) * scale; bt = y + (bt - y) * scale;
                }
                var dx = l < vp.left ? vp.left - l : r > vp.right ? vp.right - r : 0;
                var dy = t < vp.top ? vp.top - t : bt > vp.bottom ? vp.bottom - bt : 0;
                if (dx) rad.style.left = (x + dx) + 'px';
                if (dy) rad.style.top = (y + dy) + 'px';
            }
            /** @param {number} x @param {number} y */
            function setPick(x: number, y: number) {
                var dx = x - sx, dy = y - sy;
                pick = 0;
                if (dx * dx + dy * dy >= 256) {
                    if (tactical) pick = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 10 : 11) : (dy < 0 ? 9 : 0);
                    else pick = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 6 : 7) : (dy < 0 ? 5 : 8);
                }
                items.forEach(function (it, i) { it.style.background = dirs[i][0] === pick ? 'var(--lm-mc,#01a096)' : 'var(--lm-pc,#00243e)'; });
            }
            /** @param {TouchEvent} e */
            function findT(e: TouchEvent) {
                for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === tid) return e.changedTouches[i];
                return null;
            }
            /** @param {boolean} send */
            function finish(send: boolean) {
                clearTimeout(holdT);
                var wasOpen = open, p = pick, captured = owner;
                owner = null;
                tid = null; open = false; pick = 0;
                rad.style.display = 'none';
                b.classList.remove('p');
                if (!send) return;
                if (tactical) {
                    if (ownerFocus === mbFocusSeq() && captured && contextOwnerCurrent(captured) && !mbDeferredBlocked()) {
                        if (wasOpen && p) window.application.sendTeamPing(p, captured.x, captured.y);
                    }
                } else if (!wasOpen) sendPing(7);
                else if (p) sendPing(p);
            }
            b.addEventListener('touchstart', function (e) {
                e.preventDefault(); e.stopPropagation();
                if (tid !== null || !e.changedTouches.length) return;
                _cancelPing();
                if (tactical) {
                    owner = mobileTacticalOwner();
                    ownerFocus = mbFocusSeq();
                    if (!owner) return;
                }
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
            pingWheels.push({ button: b, panel: rad, cancel: function () { finish(false); } });
            drawerInsert(b);
            return b;
        }
        buildPingButton();
        var bVoice: HTMLButtonElement | null = null;
        function buildVoiceButton() {
            if (bVoice) {
                var voice = window.LM && window.LM.voice;
                if (voice && voice.cancelOnce) voice.cancelOnce();
                bVoice.remove(); bVoice = null;
            }
            if (!_lmmTouchOnly || !prefs.voiceTactical || !(window.SpeechRecognition || window.webkitSpeechRecognition)) return;
            var b = bVoice = mk('button');
            b.type = 'button'; b.id = 'lm-voice-tactical-btn'; b.className = 'lm-d lm-b lm-nomenu'; b.textContent = '\uD83C\uDFA4';
            b.setAttribute('aria-pressed', 'false');
            b.setAttribute('data-i18n-title', 'misc.mobile.voiceTactical');
            b.setAttribute('data-i18n-aria-label', 'misc.mobile.voiceTactical');
            b.title = T('misc.mobile.voiceTactical'); b.setAttribute('aria-label', b.title);
            b.addEventListener('click', function () {
                var voice = window.LM && window.LM.voice;
                if (!voice || !voice.listenOnce || !prefs.voiceTactical) return;
                var owner = mobileTacticalOwner(), focus = mbFocusSeq();
                if (!owner) return;
                voice.listenOnce(function (text) {
                    if (!owner || bVoice !== b || !prefs.voiceTactical || mbDeferredBlocked() || focus !== mbFocusSeq() || !contextOwnerCurrent(owner)) return;
                    /* Exact phrases only; no arbitrary speech is sent as chat or a command. */
                    var word = text.trim().toLowerCase().replace(/[.!?]+$/, '').trim();
                    var type = word === 'attack' ? 9 : word === 'fight' ? 10 : word === 'run' ? 11 : 0;
                    if (type) window.application.sendTeamPing(type, owner.x, owner.y);
                }, 'en-US');
            });
            drawerInsert(b);
        }
        buildVoiceButton();
        /* optional zoom in/out buttons: dispatch WheelEvent like the pinch-to-zoom handler */
        var bZoomIn: HTMLElement | null = null, bZoomOut: HTMLElement | null = null;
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
        var bFreeSpec: HTMLElement | null = null;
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
        /* lit while free spectate is on; the game also ends it without this button (a spawn, the spectator
         * director, a server change): the main connection's freeSpectateChange hook (lmSetFreeSpectate) */
        function syncFreeSpec() {
            var on = !!(window.legendmod && window.legendmod.isFreeSpectate);
            if (bFreeSpec && bFreeSpec.classList.contains('lm-active') !== on) bFreeSpec.classList.toggle('lm-active', on);
        }
        if (window._lmHooks) window._lmHooks.on('freeSpectateChange', function (d) { if (d.conn === window.legendmod) syncFreeSpec(); });
        buildFreeSpecButton();
        /* optional Quick respawn button (the Y hotkey's command, application.quickResp: it works with
         * Settings > Quick respawn on, else the button says so) */
        var bResp: HTMLElement | null = null;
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
        var zT: number | null = null;

        /* apply initial prefs */
        applyPrefs();
        /* lm-mobile-prefs changed from outside (a script or check): read it
         * again and apply all of it at once, including the switches of this panel */
        function reloadPrefs() {
            releaseHeld();
            mbMod().cancel();
            readPrefs();
            /* the panel's inputs and its curve select (sp.innerHTML) */
            var q = /** @param {string} id */ function (id: string) { return mmAsType(sp.querySelector('#' + id), window.HTMLInputElement); };
            /* v: a number, the DOM turns it into text (the cast) */
            var setRange = /** @param {string} id @param {number} v @param {string} label */ function (id: string, v: number, label: string) { var el = q(id); if (el) el.value = /** @type {string} */ ((/** @type {unknown} */ (((v)) as unknown)) as string); var l = sp.querySelector('#' + id + '-v'); if (l) l.textContent = label; };
            setRange('lm-js', prefs.jsSensitivity, String(prefs.jsSensitivity));
            setRange('lm-op', Math.round(prefs.btnOpacity * 100), Math.round(prefs.btnOpacity * 100) + '%');
            setRange('lm-bs', Math.round(prefs.btnScale * 100), Math.round(prefs.btnScale * 100) + '%');
            setRange('lm-jss', Math.round(prefs.jsSize * 100), Math.round(prefs.jsSize * 100) + '%');
            setRange('lm-jso', Math.round(prefs.jsOpacity * 100), Math.round(prefs.jsOpacity * 100) + '%');
            setRange('lm-hf', Math.round(prefs.hudFade * 100), Math.round(prefs.hudFade * 100) + '%');
            [['lm-sw', 'swipeSplit'], ['lm-novib', 'muteVibration'], ['lm-stoprel', 'stopOnRelease'], ['lm-taphap', 'tapHaptic'],
                ['lm-qcmd', 'quickCmds'], ['lm-pingbtn', 'pingBtn'], ['lm-tdir', 'targetMode'],
                ['lm-fixjs', 'fixedJoystick'], ['lm-lbc', 'lbCompact'], ['lm-zoombtn', 'zoomBtns'], ['lm-freespec', 'freeSpecBtn'],
                ['lm-respbtn', 'respawnBtn'], ['lm-mbswipe', 'mbSwipe'],
                ['lm-tactical-radial', 'tacticalRadial'], ['lm-touch-ripple', 'touchRipple'],
                ['lm-pen-aim', 'penAim'], ['lm-voice-tactical', 'voiceTactical']
            ].forEach(function (c) { var el = q(c[0]); if (el) el.checked = !!prefs[c[1]]; });
            if (browserFeedback) {
                for (const [key] of feedbackOptions) { const el = q('lm-' + key); if (el) el.checked = !!prefs[key]; }
                const durationEl = mmAsType(sp.querySelector('#lm-haptic-duration'), window.HTMLSelectElement);
                if (durationEl) durationEl.value = String(prefs['hapticDuration']);
                stopBrowserFeedback();
            }
            /* sync response curve and power saver dropdowns */
            var jrcEl = mmAsType(sp.querySelector('#lm-jrc'), window.HTMLSelectElement); if (jrcEl) jrcEl.value = prefs.jsResponseCurve;
            var psEl = mmAsType(sp.querySelector('#lm-ps'), window.HTMLSelectElement); if (psEl) psEl.value = prefs.powerSaver;
            syncPowerSaver();
            if (prefs.targetMode) jHide();
            buildQuickCmds();
            mbMod().build();
            buildPingButton();
            buildVoiceButton();
            syncRipple();
            buildZoomButtons();
            buildFreeSpecButton();
            buildActionButtons();
            applyLbCompact();
            applyPrefs();
            repositionButtons();
        }

        function syncRipple() {
            document.body.classList.toggle('lm-touch-ripple', _lmmTouchOnly && prefs.touchRipple);
        }
        syncRipple();
        /* Press effects */
        [bMenu, bChat, bSplit, bFeed, bDbl, b16, bAI, bPaus, bRwd, bFwd, bWave, bDraw].forEach(function (b) {
            b.addEventListener('touchstart', function () {
                b.classList.add('p');
                if (browserFeedback && b !== bSplit && b !== bDbl && b !== b16 && b !== bFeed) browserPulse('tap', 10, 100);
            }, { passive: true });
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
        bDraw.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (isMenuVisible()) return;
            var on = typeof application !== 'undefined' && application && typeof application.lmMdToggle === 'function' ? application.lmMdToggle() : false;
            bDraw.classList.toggle('lm-active', on);
        }, { passive: false });

        /* ═══════════════════════════════════════════════════════
         *  MENU — toggles helloContainer (show/hide game menu)
         * ═══════════════════════════════════════════════════════ */
        /* B5: triple-tap the ☰ menu button to open the Mobile Controls Editor directly (its usual
         * way is Edit controls in Settings > Mobile / Touch). */
        var _menuTapCount = 0, _menuTapTimer: number | null = null;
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
                    if (typeof window.lmMenuFit === 'function') window.lmMenuFit(); /* scale instantly */
                    if (typeof application !== 'undefined' && application.showMenu) {
                        application.showMenu(0, 'user');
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
            if (!browserFeedback && prefs.tapHaptic) laptopVibrate(10);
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
            if (!browserFeedback && prefs.tapHaptic) laptopVibrate(10);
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
            if (!browserFeedback && prefs.tapHaptic) laptopVibrate(10);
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
            if (typeof application !== 'undefined' && application.setAutoPlay) application.setAutoPlay();
        }, { passive: false });

        // setAutoPlay/setPause change each other's state, and so do the J/R keys, the gamepad and a life
        // end: the pauseChange / autoPlayChange hooks (setPause, lmSetAutoPlay) relight both buttons from
        // the real state at once; the 500 ms poll below keeps the replay buttons in step.
        if (window._lmHooks) window._lmHooks.on('pauseChange', syncAiPause).on('autoPlayChange', syncAiPause);
        function syncAiPause() {
            bAI.classList.toggle('lm-active', !!window.autoPlay);
            bDraw.classList.toggle('lm-active', typeof application !== 'undefined' && !!(application && application._lmMd && application._lmMd.mode));
            bPaus.classList.toggle('lm-active', typeof application !== 'undefined' && !!application.pause);
            var rp = replayBarShown(), rd = rp ? '' : 'none';
            if (bRwd.style.display !== rd) { bRwd.style.display = rd; bFwd.style.display = rd; }
            if (!rp) return;
            bPaus.classList.toggle('lm-active', !!window._lmReplayPaused);
            /* the replay bar seeks on mousedown: a touch seeks the same way */
            var rb: (HTMLElement & { _lmTouch?: boolean }) | null = document.getElementById('lm-replay-bar');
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
        setInterval(function () { if (!document.hidden) { syncAiPause(); mbMod().sync(); } }, 500);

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
            if (typeof application !== 'undefined' && application.setPause) application.setPause();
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
         * loop: play.html loads this file after the core, so macroFeed is always there. */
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
        /* the life of the player you control ended without a death (lost: _lmLifeInputEnd's lifeInputEnd hook) */
        function feedLost(d: LmHookMap['lifeInputEnd']) { if (d.lost && feedMacroOn) feedStop(); }
        /** @param {boolean} on */
        function feedWatch(on: boolean) {
            var E = window.LMEvents;
            if (on === feedWatched || !E || typeof E.on !== 'function') return;
            feedWatched = on;
            E[on ? 'on' : 'off']('playerDied', feedDeath); E[on ? 'on' : 'off']('serverChange', feedStop);
            var H = window._lmHooks;
            if (H && on) H.on('lifeInputEnd', feedLost); else if (H) H.off('lifeInputEnd', feedLost);
        }
        /* true while the Feed button holds the game's macro feed: letting E go must not stop it */
        window._lmMobileFeedHeld = function () { return feedMacroOn; };
        bFeed.addEventListener('touchstart', function (e) {
            e.preventDefault(); e.stopPropagation();
            if (isMenuVisible()) return; /* B6 */
            if (!browserFeedback && prefs.tapHaptic) laptopVibrate(10);
            if (browserFeedback && !feedMacroOn && window.LMEvents?.api.isPlaying()) browserPulse('feed', 10, 160);
            feedStart();
        }, { passive: false });
        bFeed.addEventListener('touchend', function (e) {
            /* Keep feeding while another finger still rests on the button. */
            if (e && e.targetTouches && e.targetTouches.length > 0) return;
            feedStop();
        }, { passive: true });
        /* #276 A6-IN-17: a cancelled finger is let go as an ended one: another finger still on the button keeps feeding */
        bFeed.addEventListener('touchcancel', function (e) {
            if (e && e.targetTouches && e.targetTouches.length > 0) return;
            feedStop();
        }, { passive: true });
        /* also stop when the tab is hidden (touchend may never arrive) */
        /* Every input the phone controls hold (a held Feed, the joystick, a pinch, a flick, the ping
         * choice) is let go from this one place whenever something takes the screen or the game away:
         * the menu, a hidden tab, the window losing focus or being left (a call, the app switcher,
         * the page shade), a rotation, the stored controls read again, the control editor,
         * a replay starting or ending. Only the menu and the hidden tab did that before (the menu only
         * through a 2 s check when its change was missed), so a Feed held there kept feeding. Keys and
         * gamepad buttons are not touched (feedStop only ends the feed the Feed button started). */
        function releaseHeld() {
            cancelPen();
            var voice = window.LM && window.LM.voice;
            if (voice && voice.cancelOnce) voice.cancelOnce();
            mbMod().cancel();
            mbClearAim();
            mbStopClear();
            feedStop();
            if (jId !== null) { jId = null; jHide(); }
            pOn = false; pDist = 0; swStart = null; swFiredAt = 0; chatDismissId = null; downAt = {}; restIds = {};
            _cancelPing();
            if (window.application && typeof window.application._lmMbRosterTapCancel === 'function') window.application._lmMbRosterTapCancel();
            /* the press look of the left and right buttons: their touchend may never come */
            [rootL, rootR].forEach(function (g) { var ps = g.querySelectorAll('.p'); for (var i = 0; i < ps.length; i++) ps[i].classList.remove('p'); });
        }
        document.addEventListener('visibilitychange', function () { if (document.hidden) releaseHeld(); });
        window.addEventListener('blur', releaseHeld);
        window.addEventListener('pagehide', releaseHeld);
        window.addEventListener('orientationchange', releaseHeld);
        /* the held actions only (Feed, the ping choice), the steering thumb stays: the chat box
         * opening does not take the screen away, but a Feed held through it kept feeding under the
         * keyboard */
        function releaseActions() {
            cancelPen();
            var voice = window.LM && window.LM.voice;
            if (voice && voice.cancelOnce) voice.cancelOnce();
            mbMod().cancel();
            mbStopClear();
            swStart = null; swFiredAt = 0;
            feedStop();
            _cancelPing();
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
        var chatEnterFn: ((ev: KeyboardEvent) => void) | null = null;
        var chatEnterOwner: HTMLElement | null = null;
        var _chatArmGen = 0;
        var _chatFocusTimer: number | null = null;
        function disarmChatEnter() {
            ++_chatArmGen;
            if (chatEnterOwner && chatEnterFn) chatEnterOwner.removeEventListener('keydown', chatEnterFn);
            chatEnterOwner = null;
            chatEnterFn = null;
        }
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
                var inp0 = mmAsType(document.getElementById('message'), window.HTMLInputElement);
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
                var inp2 = document.getElementById('message');
                if (inp2) {
                    inp2.focus();
                    chatArmEnter(inp2, gen);
                }
            }, 120);
        }
        /* the phone's Enter listener of one open chat (generation gen) */
        function chatArmEnter(inp2: HTMLElement, gen: number) {
            disarmChatEnter();
            chatEnterOwner = inp2;
            chatEnterFn = function onEnter(ev) {
                if (!chatOn || gen !== _chatGen || chatEnterOwner !== inp2 || chatEnterFn !== onEnter ||
                    document.getElementById('message') !== inp2) return;
                /* B4: ignore Enter while an IME composition is in progress
                 * (CJK, Korean, etc. — the compositionend fires first on some
                 * keyboards, on others the Enter itself ends the composition) */
                if (ev.isComposing || ev.keyCode === 229) return;
                /* #276 A6-IN-09: another key the game's chat owns (Escape cancels, a chat key that types no character sends)
                 * closed its box: the phone's chat ends too (it stayed on, and the next touch only dismissed it) */
                if (!(ev.keyCode === 13 || ev.key === 'Enter')) {
                    setTimeout(function () {
                        if (chatOn && gen === _chatGen && chatEnterFn === onEnter && !chatShown()) chatClose(false);
                    }, 50);
                    return;
                }
                if (ev.keyCode === 13 || ev.key === 'Enter') {
                    disarmChatEnter();
                    var enterArm = _chatArmGen;
                    setTimeout(function () {
                        if (!chatOn || gen !== _chatGen || enterArm !== _chatArmGen ||
                            document.getElementById('message') !== inp2) return;
                        /* the game took this Enter (input-handlers.js: preventDefault, then its chat
                         * command) and kept its box open: it refused the line (too soon, not connected)
                         * and warned. The chat stays open with the text, Enter armed again: the chat
                         * command run again warned twice and the phone's chat closed over the open box */
                        if (ev.defaultPrevented && chatShown()) { chatArmEnter(inp2, gen); return; }
                        chatClose(true);
                    }, 50);
                }
            };
            inp2.addEventListener('keydown', chatEnterFn);
        }

        /**
         * Close the chat, optionally sending the message.
         * @param {boolean} send  true = send the text (Enter / 💬 button); false = dismiss, keep draft
         */
        function chatClose(send: boolean) {
            /* clear the stale focus timer so it does not refocus after dismiss */
            if (_chatFocusTimer) { clearTimeout(_chatFocusTimer); _chatFocusTimer = null; }
            var inp = mmAsType(document.getElementById('message'), window.HTMLInputElement);
            /* first: a leftover listener must not see the send below */
            disarmChatEnter();
            /* send: the game's chat command sends the text and closes its box (an empty box just
             * closes); when the Enter key already did that, the box is gone and nothing is sent twice.
             * Dismiss keeps the box and its text. */
            if (send && hasGameChat() && chatShown()) {
                application.enterChatMessage();
                /* #276 A6-IN-09: the game refused the line (too soon, not connected) and kept its box with the text: the
                 * chat stays open with the focus and Enter armed, as after a refused Enter */
                if (inp && inp.value.trim() && chatShown() && document.getElementById('message') === inp) {
                    var keepGen = ++_chatGen;
                    inp.focus();
                    chatArmEnter(inp, keepGen);
                    return;
                }
            }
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
        var chatDismissId: number | null = null;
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
        type LmMbSwipe = { x: number, y: number, id: number, t: number, focus: number, session: LmMbSession | null, snap: LmMbSlotSnap | null, life: number, legacyUnit: number };
        var swStart: LmMbSwipe | null = null;
        var swFiredAt = 0; /* last flick split (Stop on release waits for its second split) */
        var SW_THRESH = 50; // min px to count as swipe
        var SW_MAX_MS = 250; // a flick: lifted within this time
        var mbAim: LmMbAim | null = null;
        var mbJoySeq = 0;
        var mbStopT: number | null = null;
        var tiltBlockedJoy = -1;
        var tiltEnabled = false, tiltRequest = 0, tiltLast = 0, tiltMoved = false;
        var tiltBase: { beta: number, gamma: number, angle: number, stamp: LmMbInputStamp } | null = null;
        var tiltToggle = mmAsType(sp.querySelector('#lm-tiltaim'), window.HTMLInputElement);
        function tiltDisable() {
            ++tiltRequest;
            if (tiltMoved) mbAim = null;
            tiltEnabled = false; tiltBase = null; tiltMoved = false;
            window.removeEventListener('deviceorientation', tiltAim);
            if (tiltToggle) tiltToggle.checked = false;
        }
        function tiltAim(e: DeviceOrientationEvent) {
            if (!tiltEnabled || jId === null || pOn || prefs.targetMode ||
                mbDeferredBlocked() || tiltBlockedJoy === mbJoySeq) return;
            if (typeof mbRegistry === 'function' && mbRegistry() && typeof window.lmMbCanSteer === 'function') {
                var p = mbPlayer(mbPlayerNo());
                if (!p || !window.lmMbCanSteer(p)) return;
            }
            if (e.beta === null || e.gamma === null || !isFinite(e.beta) || !isFinite(e.gamma)) return;
            var now = performance.now();
            if (now - tiltLast < 33) return;
            tiltLast = now;
            var angle = screen.orientation ? screen.orientation.angle :
                (typeof window.orientation === 'number' ? window.orientation : 0);
            if (!tiltBase || tiltBase.stamp.joy !== mbJoySeq) {
                tiltBase = { beta: e.beta, gamma: e.gamma, angle: angle, stamp: mbInputStamp() };
                tiltMoved = false;
                return;
            }
            if (angle !== tiltBase.angle || !mbInputValid(tiltBase.stamp)) {
                tiltBlockedJoy = mbJoySeq;
                tiltBase = null;
                return;
            }
            var b = ((e.beta - tiltBase.beta + 540) % 360) - 180;
            var g = e.gamma - tiltBase.gamma;
            var a = angle * Math.PI / 180;
            var x = g * Math.cos(a) + b * Math.sin(a);
            var y = b * Math.cos(a) - g * Math.sin(a);
            var d = Math.sqrt(x * x + y * y);
            if (d < 3) {
                if (tiltMoved) { tiltMoved = false; mbAim = null; mouseAtCell(); }
                return;
            }
            var magnitude = Math.min(1, (d - 3) / 22) * JR * prefs.jsSensitivity;
            var dx = x / d * magnitude, dy = y / d * magnitude;
            tiltMoved = true;
            mbAim = { id: jId, target: false, x: dx, y: dy };
            mbAimAt(dx, dy);
        }
        if (tiltToggle) tiltToggle.addEventListener('change', function () {
            if (!this.checked) { tiltDisable(); return; }
            var request = ++tiltRequest;
            var sensor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
                requestPermission?: () => Promise<string>
            };
            function activate(result: string) {
                if (request !== tiltRequest || document.hidden || !tiltToggle || !tiltToggle.checked) return;
                if (result !== 'granted') { tiltDisable(); return; }
                tiltEnabled = true; tiltBase = null; tiltMoved = false;
                tiltBlockedJoy = mbJoySeq; /* fresh joystick grip required */
                window.addEventListener('deviceorientation', tiltAim, { passive: true });
            }
            try {
                if (typeof sensor.requestPermission === 'function') {
                    sensor.requestPermission().then(activate, function () { if (request === tiltRequest) tiltDisable(); });
                } else activate('granted');
            } catch (e) { tiltDisable(); }
        });
        var shakeToggle = mmAsType(sp.querySelector('#lm-shakezoom'), window.HTMLInputElement);
        var shakeEnabled = false, shakeRequest = 0, shakePeak = 0, shakeHigh = false, shakeLast = 0;
        function shakeDisable() {
            ++shakeRequest;
            shakeEnabled = false; shakePeak = 0; shakeHigh = false;
            window.removeEventListener('devicemotion', shakeZoom);
            if (shakeToggle) shakeToggle.checked = false;
        }
        function shakeZoom(e: DeviceMotionEvent) {
            if (!shakeEnabled || jId !== null || penId !== null || pOn || mbDeferredBlocked() || mbMod().busy()) {
                shakePeak = 0; shakeHigh = false;
                return;
            }
            var linear = e.acceleration;
            var gravity = e.accelerationIncludingGravity;
            function valid(v: DeviceMotionEventAcceleration | null): v is DeviceMotionEventAcceleration & {x: number; y: number; z: number} {
                return !!v && typeof v.x === 'number' && typeof v.y === 'number' && typeof v.z === 'number' &&
                    isFinite(v.x) && isFinite(v.y) && isFinite(v.z);
            }
            var v = valid(linear) ? linear : valid(gravity) ? gravity : null;
            if (!v) return;
            var high = Math.hypot(v.x, v.y, v.z) >= (v === linear ? 16 : 20);
            if (!high) { shakeHigh = false; return; }
            if (shakeHigh) return; /* only count the rising edge */
            shakeHigh = true;
            var now = performance.now();
            var span = now - shakePeak;
            if (shakePeak && span >= 100 && span <= 600 && now - shakeLast >= 1500) {
                shakePeak = 0; shakeLast = now;
                var app = window.application;
                if (app && typeof app.setZoom === 'function') app.setZoom(1);
            } else if (!shakePeak || span > 600) shakePeak = now;
        }
        if (shakeToggle) shakeToggle.addEventListener('change', function () {
            if (!this.checked) { shakeDisable(); return; }
            var request = ++shakeRequest;
            var sensor = window.DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };
            function activate(result: string) {
                if (request !== shakeRequest || document.hidden || !shakeToggle || !shakeToggle.checked) return;
                if (result !== 'granted') { shakeDisable(); return; }
                shakeEnabled = true; shakePeak = 0; shakeHigh = false; shakeLast = -1500;
                window.addEventListener('devicemotion', shakeZoom, { passive: true });
            }
            try {
                if (typeof sensor.requestPermission === 'function') {
                    sensor.requestPermission().then(activate, function () { if (request === shakeRequest) shakeDisable(); });
                } else activate('granted');
            } catch (e) { shakeDisable(); }
        });
        window.addEventListener('pagehide', function () { tiltDisable(); shakeDisable(); });
        function mbStopClear() {
            if (mbStopT !== null) { clearTimeout(mbStopT); mbStopT = null; }
        }
        /* #276 A6-IN-14: a real mouse moved after the flick (a hybrid device): its aim is newer than the pending Stop on
         * Release, which pointed the cell back at itself. The joystick's own mouseAt events (untrusted) and a tap's
         * emulated ones are no such move. */
        window.addEventListener('mousemove', function (e) {
            if (mbStopT !== null && e.isTrusted && !(window.lmIsEmulatedMouse && window.lmIsEmulatedMouse(e))) mbStopClear();
        }, { capture: true, passive: true });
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
                life: typeof mbLife === 'function' ? mbLife(p) : (p ? (+(p._lmLife || 0)) : 0),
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
            /* Manual thumb movement takes precedence for the remainder of this grip. */
            if (tiltEnabled) {
                tiltBlockedJoy = mbJoySeq;
                tiltBase = null; tiltMoved = false;
            }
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
                !!(window.LMPractice && window.LMPractice.on);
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
            if (!swStart || pOn) { if (pOn) swStart = null; return; }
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
        var jId: number | null = null;
        /* when each finger now on the canvas touched down (by identifier): the pinch starts only when
         * the two fingers came down together (a finger on a button never comes here) */
        var downAt: Record<number, number> = {};
        /* fingers that came down while another finger steered (a missed Split resting on the canvas):
         * never one finger of a pinch (a thumb put back just outside the joystick zone zoomed) */
        var restIds: Record<number, number> = {};
        // JS sensitivity now comes from prefs (live-updated by slider)
        var JR = 55 * (prefs.jsSize || 1); /* the knob's travel (joystickLook) */
        var penId: number | null = null, penStamp: LmMbInputStamp | null = null;
        /* Stylus aiming (opt-in) on touch-only devices and on hybrid touchscreen laptops and tablets
         * (Surface and other pen-capable Windows, ChromeOS or Android devices, #202); the native apps
         * too: their WebViews pass the pen's pointer events on and add no pen input of their own */
        function penMode() { return (_lmmTouchOnly || !!window._lmTouchHybrid) && prefs.penAim; }
        /* a compatibility mouse event of the pen on the canvas, which pen aiming owns: it must not steer
         * or run a second command. The pen's barrel (side) button reaches the page as the right mouse
         * button and the eraser end as another button: those presses pass on to the existing
         * mouse-button bindings of the Hotkeys window (MOUSE RIGHT ...), as a mouse's would. A real mouse
         * is never the pen's, also while the pen is down (#202 review): its pointer event comes before its
         * mouse event and sets _lmLastPtrType (a click carries its own pointerType), so its moves, presses
         * and releases reach their handlers; the pointer that moved last aims. */
        function penOwnsMouse(e: MouseEvent): boolean {
            if (!penMode() || !e.isTrusted) return false;
            if ((e.type === 'mousedown' || e.type === 'mouseup') && e.button !== 0) return false;
            var pt = (e as PointerEvent).pointerType || _lmLastPtrType;
            if (pt === 'mouse') return false;
            return pt === 'pen' || penId !== null;
        }
        function cancelPen() {
            var id = penId;
            penId = null; penStamp = null;
            if (id !== null) {
                try { if (mmNeed(canvas).hasPointerCapture(id)) mmNeed(canvas).releasePointerCapture(id); } catch (e) { }
            }
        }
        function penMove(e: PointerEvent) {
            if (penId !== e.pointerId) return;
            if (e.cancelable) e.preventDefault();
            e.stopImmediatePropagation();
            if (!penMode() || mbDeferredBlocked() || !mbInputValid(penStamp)) { cancelPen(); return; }
            var p = typeof window.lmPlayerPoint === 'function' ? window.lmPlayerPoint(false, true, cellPt) : null;
            var x = p ? p.x : window.innerWidth / 2, y = p ? p.y : window.innerHeight / 2;
            /* Pressure changes aim distance, never split/feed or the game's speed rules.
             * Non-pressure pens report the standard 0.5; keep their usual absolute aim. */
            var force = Number.isFinite(e.pressure) ? Math.max(0, Math.min(1, e.pressure)) : 0.5;
            var gain = Math.min(1.5, 0.5 + force);
            mouseAt(x + (e.clientX - x) * gain, y + (e.clientY - y) * gain);
        }
        if (typeof window.PointerEvent === 'function') {
            canvas.addEventListener('pointerdown', function (e: PointerEvent) {
                if (!penMode() || e.pointerType !== 'pen' || e.button !== 0 || jId !== null || pOn || mbDeferredBlocked()) return;
                if (penId !== null) return;
                if (e.cancelable) e.preventDefault();
                e.stopImmediatePropagation();
                mbClearAim(); swStart = null;
                penId = e.pointerId; penStamp = mbInputStamp();
                try { mmNeed(canvas).setPointerCapture(e.pointerId); } catch (err) { }
                penMove(e);
            }, true);
            canvas.addEventListener('pointermove', penMove, true);
            canvas.addEventListener('pointerup', function (e: PointerEvent) {
                if (e.pointerId !== penId) return;
                if (e.cancelable) e.preventDefault();
                e.stopImmediatePropagation();
                if (prefs.stopOnRelease && mbInputValid(penStamp) && !mbDeferredBlocked()) mouseAtCell();
                cancelPen();
            }, true);
            canvas.addEventListener('pointercancel', function (e: PointerEvent) { if (e.pointerId === penId) cancelPen(); }, true);
            canvas.addEventListener('lostpointercapture', function (e: PointerEvent) { if (e.pointerId === penId) cancelPen(); }, true);
            /* Compatibility events must not steer or fire a second command. A finger on
             * a separate action button is unaffected (the handlers are canvas-local). */
            ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (name) {
                mmNeed(canvas).addEventListener(name, function (e) {
                    if (penId === null) return;
                    if (e.cancelable) e.preventDefault();
                    e.stopImmediatePropagation();
                }, { capture: true, passive: false });
            });
            ['mousemove', 'mousedown', 'mouseup', 'click'].forEach(function (name) {
                mmNeed(canvas).addEventListener(name, function (e) {
                    if (penOwnsMouse(e as MouseEvent)) {
                        if (e.cancelable) e.preventDefault();
                        e.stopImmediatePropagation();
                    }
                }, true);
            });
        }

        window.addEventListener('resize', function () {
            /* rotated with the thumb down: the old centre is in the other orientation's
             * coordinates (the cell jumped to a wrong direction) - start again on the next touch */
            if (jId !== null) { jId = null; jHide(); }
            cancelPen();
            mbMod().cancel();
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
            if (browserFeedback && window.LMEvents?.api.isPlaying()) browserPulse('joystick', 12, 180);
            /* M4: Fixed joystick uses a constant origin at bottom-left quarter;
             * floating joystick appears where the thumb lands */
            if (prefs.fixedJoystick) {
                var jz = joyZone;
                org.x = jz ? (jz.l + jz.r) / 2 : window.innerWidth * 0.2;
                org.y = jz ? (jz.t + jz.b) / 2 : window.innerHeight * 0.7;
            } else {
                org.x = t.clientX; org.y = t.clientY;
            }
            /* Fixed joystick touches outside the neutral zone never become sensor steering. */
            if (tiltEnabled && Math.hypot(t.clientX - org.x, t.clientY - org.y) >= 8) tiltBlockedJoy = mbJoySeq;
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
                                /* #276 A6-IN-14: Stop on Release turned off meanwhile: nothing */
                                if (jId === null && prefs.stopOnRelease && mbInputValid(stopStamp) && !blocked) {
                                    mouseAtCell();
                                }
                            }, 120);
                        } else mouseAtCell();
                    }
                    break;
                }
            }
        }, { passive: true });

        canvas.addEventListener('touchcancel', function (e) {
            /* #276 A6-IN-11: a cancelled resting finger (no pinch) ends only itself: the steering thumb, still down, steers on */
            var ct = e && e.changedTouches;
            if (ct && ct.length && !pOn && jId !== null && !tById(ct, jId) && e.targetTouches && tById(e.targetTouches, jId)) {
                for (var ci = 0; ci < ct.length; ci++) { delete downAt[ct[ci]!.identifier]; delete restIds[ct[ci]!.identifier]; }
                return;
            }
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
        var tapSt: { id: number, x: number, y: number, t: number, moved: boolean } | null = null; /* {id, x, y, t, moved} of the one finger down, null when it cannot be a tap */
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
            if (t && (Math.abs(t.clientX - mmNeed(tapSt).x) > TAP_MOVE || Math.abs(t.clientY - mmNeed(tapSt).y) > TAP_MOVE)) mmNeed(tapSt).moved = true;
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
            if ((isTap ? L._lmSpecClickAt(e.target, mmNeed(t).clientX, mmNeed(t).clientY) : e.touches.length === 0 && L._lmSpecClickAt(e.target, NaN, NaN, true)) && e.cancelable) e.preventDefault();
        }, { passive: false });
        canvas.addEventListener('touchcancel', function () { tapSt = null; }, { passive: true });

        /* ═══════════════════════════════════════════════════════
         *  PINCH-TO-ZOOM  (dual mode)
         *    Menu visible  → scale HUD  (hudScale, 0.3 – the screen's top, _lmHudScaleLimit)
         *    In-game       → zoom map   (WheelEvent)
         *    Spread fingers = zoom IN for both
         * ═══════════════════════════════════════════════════════ */
        var pDist = 0, pOn = false;

        /* #219 A finger that starts an interface pinch: on the open menu (#overlays) or on a window (a
         * .lm-modal-container, its overlay, a Bootstrap dialog with the windows' chrome, Mod Info, or
         * Export/Import #exp-imp), not on a
         * form field or a slider (they keep their own touch), not on the HUD editor or the touch controls
         * editor (their own gestures; neither is such a window). Inside an iframe the touches stay the
         * iframe's. */
        /** @param {EventTarget | null} t the element the finger started on @param {boolean} menuOpen @returns {boolean} */
        function pinchUiTarget(t: EventTarget | null, menuOpen: boolean): boolean {
            var el = t && (t as Node).nodeType === 1 ? t as Element : t && (t as Node).parentElement ? (t as Node).parentElement : null;
            if (!el || typeof el.closest !== 'function') return false;
            if (el.closest('input,select,textarea,[contenteditable="true"]')) return false;
            if (menuOpen && el.closest('#overlays')) return true;
            return !!el.closest('.lm-modal-container,.lm-modal-overlay,.modal.lm-promo,#exp-imp,#lm-history-backdrop');
        }
        /* #197 R09: the menu's effective visibility has one owner, the core's detector
         * (app-menu-visibility.js, application._lmMenuVisibleNow: #overlays laid out and the menu inside it,
         * #helloContainer, shown), so an MC dismissal or the start of a Play fade (the menu inside hidden,
         * #overlays still laid out) is "hidden" here too. Before the core is there (early boot): the same test. */
        function isMenuVisible() {
            var app = window.application;
            if (app && typeof app._lmMenuVisibleNow === 'function') return !!app._lmMenuVisibleNow();
            var ov = document.getElementById('overlays');
            if (!ov) return false;
            if (ov.style.display === 'none') return false;
            var hc = document.getElementById('helloContainer');
            if (hc && hc !== ov && hc.style.display === 'none') return false;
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
                swStart = null;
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
                clearTimeout(zT);
                zT = setTimeout(function () { zP.classList.remove('on'); }, 400);
            }
        }, { passive: false });

        /* ── HUD scale mode (menu open) ── */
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
                /* the Theme > HUD scale owner (Settings.setHudScale(value), #266 FX-UI-14): it writes the value, the
                 * slider and its label (the scale drawn on this screen: a stored 1.1 above a 0.9 top is drawn at
                 * 0.9), the in-game HUD follows, the menu fit is queued and the theme is saved 600 ms after the
                 * last step (nothing changed: no save) */
                var S = window.Settings;
                if (S && typeof S.setHudScale === 'function') S.setHudScale(ns);
                else if (window.lmMenuFit && window.lmMenuFit.queue) window.lmMenuFit.queue(); /* once per frame while pinching */
                var shown = Math.min(ns, hi);
                zP.textContent = '🔍 ' + T('misc.mobile.hudZoom', [Math.round(shown * 100)]);
            }
        }
        /* The open menu (#overlays, the whole screen) and the windows lie over the canvas, so a pinch there
         * never reached the canvas handlers. #219: one owner for both: a two-finger pinch with both fingers
         * on the open menu or on a window (pinchUiTarget) changes the interface scale (hudPinch), never the
         * game camera; the game's own pinch stays on the canvas. Listened to on the document in the capture
         * phase: the windows stop their touchstart from reaching the page (LM.ui.shield). */
        var mDist = 0;
        document.addEventListener('touchstart', function (e) {
            mDist = e.touches.length === 2 && pinchUiTarget(e.touches[0].target, isMenuVisible()) && pinchUiTarget(e.touches[1].target, isMenuVisible())
                ? dist(e.touches[0], e.touches[1]) : 0;
        }, { capture: true, passive: true });
        document.addEventListener('touchmove', function (e) {
            if (!mDist) return;
            /* a third finger, or one finger lifted without a touchend: the gesture ends, nothing jumps */
            if (e.touches.length !== 2) { mDist = 0; return; }
            if (e.cancelable) e.preventDefault();
            var nd = dist(e.touches[0], e.touches[1]);
            if (Math.abs(nd - mDist) > 4) {
                hudPinch(nd - mDist);
                mDist = nd;
                zP.classList.add('on');
                clearTimeout(zT); /* (null clears nothing) */
                zT = setTimeout(function () { zP.classList.remove('on'); }, 400);
            }
        }, { capture: true, passive: false });
        document.addEventListener('touchend', function (e) { if (e.touches.length < 2) mDist = 0; }, { capture: true, passive: true });
        document.addEventListener('touchcancel', function () { mDist = 0; }, { capture: true, passive: true });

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
            } else if (pOn && e.targetTouches.length === 2) {
                /* a third finger was down during the pinch and one finger lifted: the pinch goes on with
                 * the two left, measured from here (the distance of the old pair made one zoom jump) */
                pDist = dist(e.targetTouches[0], e.targetTouches[1]);
            }
        }, { passive: true });

        /* ═══════════════════════════════════════════════════════
         *  HAPTIC FEEDBACK
         * ═══════════════════════════════════════════════════════ */
        /* The one vibration call (#202, owner 2026-12-12: the same in the browser and the native apps):
         * navigator.vibrate, which the Android app's WebView has too (VIBRATE permission); a WebView without
         * it (the iOS app's WebKit) hands the pattern to its haptic bridge. The callers own the settings,
         * cooldowns and events. still: asked again before the bridge's delayed second pulse (#202 review R06). */
        function vibrate(pattern: number | number[], still?: () => boolean): boolean {
            if (typeof navigator.vibrate === 'function') {
                try { return navigator.vibrate(pattern); } catch (e) { return false; }
            }
            try {
                var nat = window.lmxNative;
                if (!nat || typeof nat.haptic !== 'function') return false;
                /* a new pattern replaces the one still running, as navigator.vibrate does */
                cancelNativePulse();
                var p = Array.isArray(pattern) ? pattern : [pattern];
                var strength = function (ms: number) { return ms >= 50 ? 'heavy' : (ms >= 20 ? 'medium' : 'light'); };
                nat.haptic(strength(p[0] || 0));
                if (p.length >= 3) {
                    var second = strength(p[2] || 0);
                    var delay = Math.min(250, Math.max(40, (p[0] || 40) + (p[1] || 30)));
                    nativePulse = setTimeout(function () {
                        nativePulse = null;
                        /* what may have changed since the first pulse: Mobile vibration, the page shown, the caller's terms */
                        if (document.hidden || (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.mobileVibration === false)) return;
                        if (still && !still()) return;
                        try { if (window.lmxNative && typeof window.lmxNative.haptic === 'function') window.lmxNative.haptic(second); } catch (e2) { }
                    }, delay);
                }
                return true;
            } catch (e) { return false; }
        }
        /* A touch laptop (the primary pointer is its trackpad, no phone feedback section): "No vibration"
         * (the phone buzzed on every death and chat message with no way to stop it; 10 ms = the opt-in
         * Split/Feed tap) and Settings > Sounds > Mobile vibration, as browserPulse */
        function laptopVibrate(pattern: number | number[]) {
            if (prefs.muteVibration && pattern !== 10) return;
            if (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.mobileVibration === false) return;
            vibrate(pattern);
        }

        /* Phone feedback (browsers and the native apps): no render loop or packet polling. Priority prevents
         * low-value taps from cutting short a death or a connection warning. */
        let feedbackBusyUntil = 0, feedbackPriority = 0, feedbackVibratingUntil = 0;
        const feedbackLast: Record<string, number> = Object.create(null);
        /* #202 review R06: the haptic bridge's one pending second pulse (vibrate); a new pattern and every stop cancel
         * it (a pulse already given cannot be taken back) */
        let nativePulse: ReturnType<typeof setTimeout> | null = null;
        function cancelNativePulse() {
            if (nativePulse === null) return;
            clearTimeout(nativePulse);
            nativePulse = null;
        }
        function stopBrowserFeedback() {
            cancelNativePulse();
            if (!browserFeedback) return;
            try { if (performance.now() < feedbackVibratingUntil && typeof navigator.vibrate === 'function') navigator.vibrate(0); } catch (e) { }
            feedbackVibratingUntil = 0;
            feedbackBusyUntil = 0;
            feedbackPriority = 0;
        }
        function browserPulse(kind: string, pattern: number | number[], cooldown: number, priority = 1): boolean {
            if (!browserFeedback || document.hidden ||
                window.LMEvents?.api.getContext() === 'replay') return false;
            const key = 'haptic' + kind.charAt(0).toUpperCase() + kind.slice(1);
            if (!prefs[key]) return false;
            const canBuzz = (typeof defaultmapsettings === 'undefined' || defaultmapsettings.mobileVibration !== false) && canVibrate() &&
                (!navigator.userActivation || navigator.userActivation.hasBeenActive);
            if (!canBuzz) return false;
            const now = performance.now();
            if ((feedbackLast[kind] !== undefined && now - feedbackLast[kind] < cooldown) ||
                (now < feedbackBusyUntil && priority <= feedbackPriority)) return false;
            const scale = prefs['hapticDuration'] === 'short' ? 0.6 : prefs['hapticDuration'] === 'long' ? 1.5 : 1;
            const pulses = (Array.isArray(pattern) ? pattern : [pattern]).map(function (ms) { return Math.max(1, Math.round(ms * scale)); });
            feedbackLast[kind] = now;
            feedbackBusyUntil = now + pulses.reduce(function (a, b) { return a + b; }, 0);
            feedbackPriority = priority;
            /* the event's own switch and the replay, asked again before a delayed bridge pulse (R06) */
            const still = function () { return !!prefs[key] && window.LMEvents?.api.getContext() !== 'replay'; };
            if (vibrate(pulses, still)) feedbackVibratingUntil = feedbackBusyUntil;
            return true;
        }
        if (browserFeedback) {
            const E = window.LMEvents;
            if (E) {
                E.on('split', function (e) {
                    // The split event confirms the sent command; private servers can have other cell caps.
                    if (e.context === 'replay') return;
                    browserPulse('split', e.count > 1 ? [25, 45, 25] : 25, 100, 1);
                });
                E.on('kill', function (e) { if (e.context !== 'replay') browserPulse('kill', 40, 350, 2); });
                E.on('playerDied', function (e) {
                    if (e.context !== 'replay' && (e.active || e.scope === 'all'))
                        browserPulse('death', [80, 60, 100], 400, 5);
                });
                E.on('playerSpawned', function (e) { if (e.context !== 'replay' && e.active) browserPulse('spawn', 30, 180, 2); });
                E.on('multiboxSwap', function (e) { if (e.context !== 'replay' && E.api.isPlaying()) browserPulse('swap', 15, 120, 1); });
                E.on('disconnect', function (e) { if (e.context === 'live') browserPulse('disconnect', [100, 100, 100], 1500, 6); });
                E.on('playerDisconnected', function (e) { if (e.context === 'live' && e.active) browserPulse('disconnect', [100, 100, 100], 1500, 6); });
                E.on('chat', function (e) { if (e.context === 'live' && !e.own) browserPulse('chat', [30, 20, 30], 700, 1); });
                E.on('settingsChange', function (e) {
                    if (e.key === 'mobileVibration' && e.value === false) stopBrowserFeedback();
                });
                E.on('serverChange', stopBrowserFeedback);
                E.on('replayStart', stopBrowserFeedback);
                E.on('replayStop', stopBrowserFeedback);
            }
            window._lmMobileBrowserFeedback = function (kind, type) {
                // Optional feedback must never interrupt a game packet or team relay callback.
                try {
                if (document.hidden || window.LMEvents?.api.getContext() === 'replay') return;
                if (kind === 'virus') browserPulse('virus', [30, 30, 30, 30, 30], 400, 3);
                else if (kind === 'kill') browserPulse('kill', 40, 350, 2);
                else if (kind === 'tactical') {
                    const patterns: Record<number, number[]> = {5:[60,80,60],6:[80,40,80],7:[25,45,25],8:[20,40,20,40,20],9:[60,30,30],10:[40,30,40,30,40],11:[100,40,20]};
                    if (type !== undefined && patterns[type]) browserPulse('tactical', patterns[type], 500, 4);
                }
                } catch (e) { }
            };
            document.addEventListener('visibilitychange', function () { if (document.hidden) stopBrowserFeedback(); });
            window.addEventListener('pagehide', stopBrowserFeedback);
            window.addEventListener('blur', stopBrowserFeedback);
        }

        /* Death: the player you control died (LMEvents playerDied, as browserPulse's). The #stats box
         * this watched no longer exists, so a death never vibrated here. */
        if (!browserFeedback && window.LMEvents) window.LMEvents.on('playerDied', function (e) {
            if (e.context !== 'replay' && (e.active || e.scope === 'all')) laptopVibrate([100, 50, 100]); // double buzz — "ouch"
        });

        /* New chat message — watch #messages for new children */
        if (!browserFeedback) (function () {
            var msgList = document.getElementById('messages');
            if (!msgList) return;
            new MutationObserver(function (mutations) {
                for (var i = 0; i < mutations.length; i++) {
                    if (mutations[i].addedNodes.length > 0) {
                        laptopVibrate([30, 20, 30]); // light double tap
                        break;
                    }
                }
            }).observe(msgList, { childList: true });
        })();

        /* ═══════════════════════════════════════════════════════
         *  MINIMAP TAP-TO-TOGGLE (small ↔ full size)
         *  Phones only: a touch laptop's minimap keeps its desktop size.
         * ═══════════════════════════════════════════════════════ */
        if (_lmmTouchOnly) (function () {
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
                var t = mmAsType(e.target, window.Element);
                if (t && t.closest && t.closest('#minimap-hud > .hud, #minimap-hud > #lm-pip-btn')) {
                    clearTimeout(placeT);
                    placeT = setTimeout(repositionButtons, 300);
                    return;
                }
                /* enlarged now: read from what is drawn, not kept from the last tap. A HUD layout picked ends
                 * its boost (applyLayout), and a layout taking the minimap puts an enlarged one's inline
                 * scale aside (hudeditor.js stashInline): a kept flag was the wrong way round then and the
                 * next tap changed nothing */
                var he = window.LMHudEditor, owned = !!(he && he.owns && he.owns('minimap'));
                expanded = !(owned ? !!(he && typeof he.boosted === 'function' && he.boosted('minimap'))
                    : mmNeed(mm).style.getPropertyValue('transform') === 'scale(1)');
                /* Split / Feed and 4x / 16x are placed from the minimap's box: place them again once
                 * its .25 s scale change is done (a ResizeObserver does not see a transform, so the
                 * enlarged minimap covered them until the 5 s poll) */
                clearTimeout(placeT);
                placeT = setTimeout(repositionButtons, 300);
                /* a minimap moved by a HUD layout: 2x of its layout size, kept on screen */
                if (he && owned) { he.boost('minimap', expanded ? 2 : 0); return; }
                // collapse back to the base scale (0.5, or the tablet value set by tabletAware)
                /* (mm: checked above) #219: times the interface scale; a phone's collapsed minimap goes back to the
                 * stylesheet's size (it follows the interface scale without a write here) */
                var mmBase = mmNeed(mm).dataset['lmBaseScale'];
                if (expanded) mmNeed(mm).style.setProperty('transform', 'scale(1)', 'important');
                else if (mmBase) mmNeed(mm).style.setProperty('transform', uiScaleTf(parseFloat(mmBase) || 0.5), 'important');
                else mmNeed(mm).style.removeProperty('transform');
            }, { passive: true });
        })();


        /* HUD auto-fade removed — only mobile buttons fade, not leaderboard/teamboard/minimap */

        /* ═══════════════════════════════════════════════════════
         *  HELPERS
         * ═══════════════════════════════════════════════════════ */
        /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @returns {HTMLElementTagNameMap[K]} */
        function mk<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K] { return document.createElement(tag); }

        /* Texts come from the language packs (developers/i18n/src/misc.json). */
        /** @param {string} key @param {unknown} [vars] @returns {string} */
        function T(key: string, vars?: unknown): string { return window.lmT ? window.lmT(key, vars) : key; }
        /** @param {unknown} s */
        function escH(s: unknown) { return String(s).replace(/[&<>"]/g, function (c) { return /** @type {Record<string, string>} */ (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]; }); }

        /** @param {string} icon @param {string | null} label @param {boolean} isUtil */
        function mkb(icon: string, label: string | null, isUtil: boolean) {
            var b = mk('div');
            b.className = 'lm-b ' + (isUtil ? 'lm-u' : 'lm-a');
            if (label) { var bi = mk('div'), spI = mk('span'), spL = mk('span'); bi.className = 'lm-bi'; spI.className = 'i'; spI.textContent = icon; spL.className = 'l'; spL.setAttribute('data-i18n', label); spL.textContent = T(label); bi.append(spI, spL); b.appendChild(bi); }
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
            var me: LmSourcedMouse = new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true, cancelable: true });
            /* #225 PROF-12: the touch or pen event this move is made in (window.event while its handler runs) gives
             * the move its own time and kind, so the role timing measures from the real input; a move made later
             * (a timer, a deferred aim) has none and is counted as synthetic, never as a 0 ms dispatch */
            var src = window.event;
            if (src && src.timeStamp > 0 && src.type !== 'mousemove') {
                me._lmSrcTs = src.timeStamp;
                me._lmSrcKind = src.type.indexOf('touch') === 0 ? 'touch' : (src as PointerEvent).pointerType === 'pen' ? 'pen' : (src as PointerEvent).pointerType === 'touch' ? 'touch' : 'other';
            }
            /* (canvas: boot() returns without one) */
            mmNeed(canvas).dispatchEvent(me);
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
                var ff: Event & { detail?: number, axis?: number } = new Event('DOMMouseScroll', {bubbles:true, cancelable:true});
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

        /* inputs keep their long-press menu (paste a party code / nick); the target is an element.
         * A touch laptop: only a finger's long press, the mouse's right button keeps its menu. */
        document.addEventListener('contextmenu', function (e) {
            if (!_lmmTouchOnly && !(window.lmIsEmulatedMouse && window.lmIsEmulatedMouse(e))) return;
            var t = mmAsType(e.target, window.Element); if (!t || !/^(INPUT|TEXTAREA)$/.test(t.tagName)) e.preventDefault();
        });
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
        var _fadeTimer: number | null = null;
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
         *  COMPACT STATS OVERLAY + FPS DOT
         *  Replaces verbose #stats-hud with "mass · cells/16 🟢 60 FPS"
         *  Tap to expand shows original full stats.
         *  Automatically positions below #top5-hud (teamboard)
         *  when it is visible, so they never overlap.
         *  Respects desktop showStats toggle: hidden when stats off.
         * ═══════════════════════════════════════════════════════ */
        /* phones only: a touch laptop keeps its desktop stats line (shown, never replaced) */
        if (_lmmTouchOnly) (function compactStats() {
            var mStats = mk('div');
            mStats.id = 'lm-stats';
            document.body.appendChild(mStats);
            /* #266 FX-UI-07: a HUD layout that moves it measures it from now on */
            if (window.LMHudEditor) window.LMHudEditor.refresh();

            var massSpan = mk('span');
            var dot = mk('span');
            dot.style.cssText = 'margin-left:6px;opacity:.8';
            mStats.appendChild(massSpan);
            mStats.appendChild(dot);

            mStats.addEventListener('touchstart', function (e) {
                e.preventDefault();
                /* the full stats line (and the multibox roster in it) opens or folds: its owner (app-hud.js) */
                var app = window.application;
                if (app && typeof app._lmStatsToggle === 'function') app._lmStatsToggle();
            }, { passive: false });

            /* position #lm-stats below the teamboard (#top5-hud) when it is
             * visible, otherwise at the CSS default (top:4px).  Also respect
             * the desktop "Show game stats" toggle: hide the compact overlay
             * when stats are turned off.  Runs every 500 ms together with the
             * data refresh — cheap because DOM writes are skipped when the
             * value hasn't changed. */
            var _prevTop = '';
            var _prevLeft = '';
            var _prevVis = '';
            function positionStats() {
                /* desktop "Show game stats" toggle */
                var statsOff = typeof defaultmapsettings !== 'undefined' && defaultmapsettings.showStats === false;
                var vis = statsOff ? 'none' : '';
                if (_prevVis !== vis) { mStats.style.display = vis; _prevVis = vis; }
                if (statsOff) return;

                var t5 = document.getElementById('top5-hud');
                var newTop = '4px', newLeft = '';
                /* #146 LM-C06: the teamboard is position:fixed, whose offsetParent is always null, so
                 * this never ran and a teamboard placed at the top (a HUD layout) lay under the stats
                 * line. Its drawn box (any scale: 0.75, the tablet 0.9, a HUD layout's) is measured;
                 * the stats line goes below it only where it would cover the line's own place
                 * (top 4px, left 4px), so the usual teamboard at 30px keeps the line above it. */
                if (t5 && t5.style.display !== 'none' && t5.style.visibility !== 'hidden') {
                    var cs = typeof getComputedStyle === 'function' ? getComputedStyle(t5) : null;
                    if (!cs || (cs.display !== 'none' && cs.visibility !== 'hidden')) {
                        var q = t5.getBoundingClientRect();
                        var sh = Math.max(12, mStats.offsetHeight), sw = Math.max(12, mStats.offsetWidth);
                        if (q.width >= 1 && q.height >= 1 && q.top < 4 + sh && q.bottom > 4 && q.left < 4 + sw && q.right > 4) {
                            newTop = Math.round(q.bottom + 4) + 'px';
                            /* #276 A4-HUD-05: no room below a tall teamboard (a HUD layout's, scaled up): beside it at the
                             * top, on its right, else its left; else as low as the screen lets it (it stays tappable) */
                            var vw5 = window.innerWidth, vh5 = window.innerHeight;
                            if (q.bottom + 4 + sh > vh5) {
                                if (q.right + 4 + sw <= vw5) { newTop = '4px'; newLeft = Math.round(q.right + 4) + 'px'; }
                                else if (q.left - 4 - sw >= 0) { newTop = '4px'; newLeft = Math.round(q.left - 4 - sw) + 'px'; }
                                else newTop = Math.max(4, Math.round(vh5 - sh - 4)) + 'px';
                            }
                        }
                    }
                }
                if (_prevTop !== newTop) { mStats.style.top = newTop; _prevTop = newTop; }
                if (_prevLeft !== newLeft) { mStats.style.left = newLeft; _prevLeft = newLeft; }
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

                /* #214: the frames the renderer shows per second (drawRender.fps, the desktop FPS
                 * stat's own count: renderer caps, power saver and dropped frames included),
                 * not the ping. "--" until a second is counted, while the page is hidden, while
                 * no frame is counted and after a pause until a new second is counted: the
                 * count's owner says whether its value is live (fpsShown), also when this timer
                 * did not run while the page was hidden */
                var r = window.drawRender, fps = r && typeof r.fpsShown === 'function' ? r.fpsShown() : 0;
                var dotText = '-- FPS';
                if (fps > 0) {
                    var icon = fps >= 50 ? '\ud83d\udfe2' : fps >= 30 ? '\ud83d\udfe1' : '\ud83d\udd34';
                    dotText = icon + ' ' + Math.round(fps) + ' FPS';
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
        /* TABLET-AWARE SIZING: screen >= 768px = tablet, less aggressive HUD scaling.
         * #146 LM-C07: decided again when the screen changes class (tablet split screen, a foldable,
         * a resized window; repositionButtons runs on resize and rotation), not only at the start:
         * the tablet sizes stayed on a phone-sized screen, and a screen that grew kept the phone
         * ones. Only a change of class writes. */
        var _tabletOn: boolean | null = null, uiRaf = 0, uiShown = -1;
        /* #219 The interface scale (input-handlers.js _lmUiScale: the pinch and the Theme HUD scale, 1 at the
         * default): the inline sizes written here (tablet, fitted leaderboard, collapsed minimap) are their
         * phone size times it, as the stylesheet's (--lm-ui-scale), exactly once. */
        function uiRel(): number {
            var f = window.lmUiScale, r = typeof f === 'function' ? f() : 1;
            return isFinite(r) && r > 0 ? r : 1;
        }
        /** @param {number} base a phone size at the default interface scale @returns {string} */
        /* UI219-R02: windows placed by the player, back on screen after a scale change (their own owners) */
        function placedWindowsOnScreen() {
            var rs = window.LMReplayStudio, ui = rs && rs.ui;
            if (ui && typeof ui.keepOnScreen === 'function') { try { ui.keepOnScreen(); } catch (e) { } }
            /* UI219-R05: an open themed dialog (promo.js) the player did not drag is centred again for its new drawn height */
            var lmUi = window.LM && window.LM.ui;
            if (lmUi && typeof lmUi.promoRecentre === 'function') { try { lmUi.promoRecentre(); } catch (e) { } }
        }
        function uiScaleTf(base: number): string { return 'scale(' + Math.round(base * uiRel() * 1000) / 1000 + ')'; }
        /* A rotation or a resize can change the screen's HUD scale top (_lmHudScaleLimit) and so the interface
         * scale: the stylesheet's (--lm-ui-scale / --lm-win-scale) is published again through its owner
         * (setHudScale), only when it changed; the saved hudScale stays. */
        function uiScaleSync() {
            var rel = uiRel(), S = window.Settings;
            if (rel === uiShown) return;
            uiShown = rel;
            if (S && typeof S.setHudScale === 'function') S.setHudScale();
        }
        function tabletAware() {
            /* phones and tablets: a touch laptop keeps its desktop HUD scale */
            if (!_lmmTouchOnly) return;
            var tab = Math.min(window.innerWidth, window.innerHeight) >= 768;
            var changed = tab !== _tabletOn;
            _tabletOn = tab;
            var he = window.LMHudEditor;
            var huds: [string, string][] = [
                ['#leaderboard-hud', 'leaderboard'],
                ['#top5-hud', 'team'],
                ['#stats-hud', 'stats'],
                ['#time-hud', 'time']
            ];
            huds.forEach(function (pair) {
                var sel = pair[0], comp = pair[1];
                var el: HTMLElement | null = document.querySelector(sel);
                if (!el) return;
                if (he && he.owns && he.owns(comp)) {
                    /* preserve HUD Editor transform; clear only mobile-applied override (#146 RA-19-01).
                     * The flag stays while the editor holds that override aside (hudeditor.js stashInline,
                     * lmHeT): it puts it back when the layout ends and the pass after it (phoneRefit) must
                     * still know it as the tablet size, or a scale(0.9) stayed on a phone-sized screen */
                    if (el.dataset && el.dataset['lmMobileTabTransform'] === '1') {
                        el.style.removeProperty('transform');
                        if (el.dataset['lmHeT'] == null) delete el.dataset['lmMobileTabTransform'];
                    }
                    return;
                }
                // the base scale comes from an !important stylesheet rule, not the inline style
                /* the clock is centred on its left edge */
                if (tab) {
                    var tf = (sel === '#time-hud' ? 'translateX(-50%) ' : '') + uiScaleTf(0.9);
                    if (el.style.getPropertyValue('transform') !== tf) el.style.setProperty('transform', tf, 'important');
                    if (el.dataset) el.dataset['lmMobileTabTransform'] = '1';
                } else if (changed || (el.dataset && el.dataset['lmMobileTabTransform'] === '1')) {
                    el.style.removeProperty('transform'); /* back to the stylesheet's phone size */
                    if (el.dataset) delete el.dataset['lmMobileTabTransform'];
                }
            });
            /* fitLeaderboard shrinks from this size */
            var lbh: HTMLElement | null = document.querySelector('#leaderboard-hud');
            if (lbh) { if (tab) lbh.dataset['lmBaseScale'] = '0.9'; else delete lbh.dataset['lmBaseScale']; }
            var mm: HTMLElement | null = document.querySelector('#minimap-hud');
            if (mm) {
                if (he && he.owns && he.owns('minimap')) {
                    if (mm.dataset && mm.dataset['lmMobileTabTransform'] === '1') {
                        mm.style.removeProperty('transform');
                        if (mm.dataset['lmHeT'] == null) delete mm.dataset['lmMobileTabTransform'];
                    }
                    return;
                }
                if (tab) mm.dataset['lmBaseScale'] = '0.65'; else delete mm.dataset['lmBaseScale'];
                /* a minimap enlarged by a tap stays enlarged (its next tap collapses it to the new base) */
                if (mm.style.getPropertyValue('transform') !== 'scale(1)') {
                    if (tab) {
                        if (mm.style.getPropertyValue('transform') !== uiScaleTf(0.65)) mm.style.setProperty('transform', uiScaleTf(0.65), 'important');
                        if (mm.dataset) mm.dataset['lmMobileTabTransform'] = '1';
                    } else if (changed || (mm.dataset && mm.dataset['lmMobileTabTransform'] === '1')) {
                        mm.style.removeProperty('transform');
                        if (mm.dataset) delete mm.dataset['lmMobileTabTransform'];
                    }
                }
            }
        }
        /** the box its drawn buttons cover (a button's scale can draw it outside the group's own box), null without one */
        function drawnBox(el: ParentNode): { left: number, top: number, right: number, bottom: number } | null {
            var box: { left: number, top: number, right: number, bottom: number } | null = null;
            var bs = el.querySelectorAll('.lm-b');
            for (var i = 0; i < bs.length; i++) {
                var q = (bs[i] as HTMLElement).getBoundingClientRect();
                if (q.width < 1 || q.height < 1) continue;
                if (!box) box = { left: q.left, top: q.top, right: q.right, bottom: q.bottom };
                else { box.left = Math.min(box.left, q.left); box.top = Math.min(box.top, q.top); box.right = Math.max(box.right, q.right); box.bottom = Math.max(box.bottom, q.bottom); }
            }
            return box;
        }
        function repositionButtons() {
            var run = function () {
                uiScaleSync();
                tabletAware();
                var mm = document.getElementById('minimap-hud');
                var vw = window.innerWidth;
                var vh = window.innerHeight;
                var GAP = 8;

                /* the minimap toolbar first (#199 MM-R01 / MM-R02: its touch size by the minimap's scale, a wrap where
                 * Split / Feed stand on its line): 4x / 16x are placed above it below */
                var lmUi = window.LM && window.LM.ui;
                if (lmUi && typeof lmUi.fitToolbar === 'function') lmUi.fitToolbar();
                var r = mm ? mm.getBoundingClientRect() : null;
                /* a HUD layout moved the minimap away from the bottom right: the buttons keep their
                 * own corner instead of following it (they would end up off screen) */
                var he = window.LMHudEditor;
                if (r && he && he.owns && he.owns('minimap') && (r.left + r.width / 2 < vw / 2 || r.top + r.height / 2 < vh / 2)) r = null;
                /* A 0-sized or off-screen rect is a hidden minimap (option off, HUD hidden): the
                 * fallback, as without one. Returning kept the buttons around the old minimap spot.
                 * A minimap shown again is a size change (its ResizeObserver), so they move back once it shows. */
                if (r && !(r.width < 10 || r.height < 10 || r.right < 0 || r.bottom < 0)) {
                    // SPLIT/FEED: column to LEFT of minimap, bottom-aligned at 4px
                    var rRight = vw - r.left + GAP;
                    rootR.style.right = rRight + 'px';
                    rootR.style.bottom = '4px';

                    // 4×/16×: row ABOVE minimap, aligned to right edge
                    /* and above the button rows shown over its top edge (shortcuts, images, commands,
                     * scripts, administration: absolutely placed children, outside its own box), also one only
                     * partly above it: the picture-in-picture button stands on the label's line, partly inside
                     * the box (a phone has no shortcut row), and 4x / 16x were placed over it */
                    var top = r.top;
                    /* (r is only set with a minimap) */
                    for (var ci = 0, kids = mmNeed(mm!).children; ci < kids.length; ci++) {
                        if (!kids[ci].classList.contains('hud') && kids[ci].id !== 'lm-pip-btn') continue;
                        rpWatch(kids[ci]);
                        var kq = kids[ci].getBoundingClientRect();
                        if (kq.width >= 1 && kq.height >= 1 && kq.top < top) top = kq.top;
                    }
                    var smBottom = vh - top + 6;
                    smallR.style.right = Math.max(4, vw - r.right) + 'px';
                    smallR.style.left = 'auto';
                    smallR.style.bottom = smBottom + 'px';
                    /* #219: a minimap made smaller with the interface scale is narrower than the 4x / 16x row,
                     * which then reached left over the Split / Feed column (4x drawn over Split, a tap on one
                     * could hit the other): then the row goes above that column, as without a minimap */
                    var rq0 = drawnBox(rootR), sq0 = drawnBox(smallR);
                    if (rq0 && sq0 && sq0.left < rq0.right && sq0.right > rq0.left && sq0.bottom > rq0.top) {
                        smallR.style.bottom = Math.max(smBottom, Math.round(smBottom + sq0.bottom - rq0.top + 6)) + 'px';
                    }
                    /* #276 A4-HUD-02: a minimap as high as the screen (a HUD layout's, scaled up) leaves no room above it: the
                     * row goes above the Split / Feed column (as without a minimap), else beside that column at the bottom */
                    var sq1 = drawnBox(smallR), rq1 = drawnBox(rootR);
                    if (sq1 && rq1 && sq1.top < 0) {
                        smallR.style.right = rRight + 'px';
                        smallR.style.bottom = Math.round(vh - rq1.top + 6) + 'px';
                        sq1 = drawnBox(smallR);
                        if (sq1 && sq1.top < 0) {
                            smallR.style.right = Math.round(vw - rq1.left + GAP) + 'px';
                            smallR.style.bottom = '4px';
                        }
                    }
                } else {
                    // Fallback: no minimap, or a hidden one
                    rootR.style.right = '14px';
                    rootR.style.bottom = '4px';
                    smallR.style.right = '14px';
                    smallR.style.left = 'auto';
                    /* #146 LM-C08: above the drawn Split / Feed column (its button scale goes up to 1.5:
                     * 231 px high, and the fixed 160 px put 4x / 16x inside it), never lower than before */
                    var rq = rootR.getBoundingClientRect();
                    smallR.style.bottom = Math.max(160, rq.height >= 1 ? Math.round(vh - rq.top + 6) : 0) + 'px';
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
                var segmented = mobileSegments().length >= 2;
                if (segmented) lim = Math.min(lim, mbViewport({ x: 0, y: vh }).right);
                var dmw = Math.floor(Math.max(48, (lim - 8 - drawer.getBoundingClientRect().left) / (prefs.btnScale || 1))) + 'px';
                if (drawer.style.maxWidth !== dmw) drawer.style.maxWidth = dmw;
                /* The default groups keep their existing homes; on a segmented viewport only,
                 * shift a group that intersects a hinge into a fitting pane. */
                if (segmented) {
                    [rootR, smallR].forEach(function (el) {
                        var q = el.getBoundingClientRect();
                        if (q.width <= 0 || q.height <= 0) return;
                        var fitted = fitMobileSegment({ x: q.left, y: q.top, w: q.width, h: q.height });
                        if (fitted.w + 0.5 < q.width || fitted.h + 0.5 < q.height) return;
                        if (Math.abs(fitted.x - q.left) > 0.5) el.style.right = (vw - fitted.x - fitted.w) + 'px';
                        if (Math.abs(fitted.y - q.top) > 0.5) el.style.bottom = (vh - fitted.y - fitted.h) + 'px';
                    });
                }
                /* controls placed in the control editor are not in these groups: they only get
                 * clamped to the (maybe rotated or resized) screen */
                layoutRefresh();
                fitLeaderboard();
                mbMod().place();
                /* #233 DLM-R03: the open menu is fitted beside the controls (input-handlers.js _lmMenuFitAvoid):
                 * fitted again once when they moved (a rotation, the minimap, a button turned on) */
                if (_lmmTouchOnly && document.body.classList.contains('lm-menu')) {
                    var sig = menuAvoid().map(function (q) { return q.left + ',' + q.top + ',' + q.right + ',' + q.bottom; }).join(';');
                    if (sig !== menuAvoidSig) {
                        menuAvoidSig = sig;
                        var mf = window.lmMenuFit;
                        if (mf && typeof mf.queue === 'function') mf.queue();
                    }
                }
            };
            var app = window.application;
            if (app && typeof app._lmHudWithoutTilt === 'function') app._lmHudWithoutTilt(run);
            else run();
        }
        var menuAvoidSig = '';
        /* the drawn boxes of the touch controls (each button: the menu fits between them), phones only */
        function menuAvoid(): LmMenuFitRect[] {
            if (!_lmmTouchOnly) return [];
            var els: Element[] = [];
            var put = function (el: Element | null | undefined) { if (el && els.indexOf(el) < 0) els.push(el); };
            [rootL, rootR, smallR].forEach(function (g) { var bs = g.querySelectorAll('.lm-b'); for (var i = 0; i < bs.length; i++) put(bs[i]); });
            var c = window._lmMobileHost ? window._lmMobileHost.controls() : {};
            for (var k in c) put(c[k]);
            put(mbMod().button());
            var out: LmMenuFitRect[] = [];
            var box = function (el: Element | null, soft: boolean) {
                if (!el) return;
                var q = el.getBoundingClientRect();
                if (q.width < 1 || q.height < 1 || getComputedStyle(el).visibility === 'hidden') return;
                out.push({ left: Math.round(q.left), top: Math.round(q.top), right: Math.round(q.right), bottom: Math.round(q.bottom), soft: soft });
            };
            els.forEach(function (el) { box(el, false); });
            /* the HUD beside them (the Team list over the menu's side buttons when it moved left) */
            ['top5-hud', 'leaderboard-hud', 'minimap-hud'].forEach(function (id) { box(document.getElementById(id), true); });
            return out;
        }

        /* The leaderboard (top right) and its mass/sector column end above the touch controls
         * and the minimap below them. Expanding Land sends 20 rows: at the normal size they ran
         * down over SPLIT/FEED, 4x/16x and the minimap. Rows get tighter and the box smaller
         * until it fits, never below half size; every row stays. A HUD layout that places the
         * leaderboard sizes it itself. Runs with repositionButtons (resize, rotation, a size change of the leaderboard). */
        function fitLeaderboard() {
            /* phones only: a touch laptop's leaderboard keeps its desktop size and every row */
            if (!_lmmTouchOnly) return;
            var lb = /** @type {LmMobileLeaderboard | null} */ ((document.getElementById('leaderboard-hud')) as LmMobileLeaderboard | null);
            if (!lb) return;
            var he = window.LMHudEditor;
            var hudOwns = he && he.owns && he.owns('leaderboard');
            /* Done before the fit below, which measured the full height and drew a compact leaderboard
             * smaller than needed. */
            lbRows(lb);
            /* A4: compact leaderboard applies even when the HUD editor owns position —
             * scaling is skipped but row visibility still applies. The tighter rows of an earlier fit go too:
             * the layout's own size applies (they stayed with it); when the layout ends the fit below runs again */
            if (hudOwns) lb.classList.remove('lm-lb-fit');
            else {
                /* no data-lm-base-scale: parseFloat(undefined) is NaN, so 0.75 (the cast) */
                /* #219 its phone size times the interface scale; never below half of that */
                var rel = uiRel(), base = (parseFloat(/** @type {string} */ ((lb.dataset['lmBaseScale']) as string)) || 0.75) * rel, s = base;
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
                if (mm) {
                    els.push(mm);
                    /* #276 A4-HUD-06: and its button rows and picture-in-picture button drawn above it (the open toolbar),
                     * as the buttons around it count them (repositionButtons) */
                    for (var mi = 0, mk2 = mm.children; mk2 && mi < mk2.length; mi++) if ((mk2[mi].classList && mk2[mi].classList.contains('hud')) || mk2[mi].id === 'lm-pip-btn') els.push(mk2[mi] as HTMLElement);
                }
                for (var k in c) {
                    var ctlK = c[k];
                    if (ctlK && !(k === 'multibox' && (ctlK.parentNode === document.body || (typeof drawer !== 'undefined' && ctlK.parentNode === drawer)))) els.push(ctlK);
                }
                els.forEach(function (el) {
                    var q = el.getBoundingClientRect();
                    if (q.width >= 1 && q.height >= 1 && q.right > left && q.left < r.right && q.top > r.top + 8 && q.top < top) top = q.top;
                });
                /* (lb: checked above) */
                var height = function () { return Math.max(mmNeed(lb).offsetHeight, data ? data.offsetTop + data.offsetHeight : 0); };
                lb.classList.remove('lm-lb-fit');
                if (top < Infinity && height() * base > top - r.top - 6) {
                    lb.classList.add('lm-lb-fit');
                    s = Math.max(0.5 * rel, Math.min(base, (top - r.top - 6) / height()));
                }
                var t = 'scale(' + Math.round(s * 1000) / 1000 + ')';
                if (lb.style.getPropertyValue('transform') !== t) lb.style.setProperty('transform', t, 'important');
            }
        }
        /* Compact leaderboard (Settings > Mobile / Touch): 5 rows, a tap shows 10, then all, then 5 again.
         * The names (#leaderboard-positions) and the mass/sector column (#leaderboard-data) hide the
         * same rows. Your own rows stay: your place when you are lower down and the player / bot
         * count (class "me"; they were hidden from the 6th row on). The leaderboard's writer applies the limit
         * after each write (application._lmLbSetRows, app-hud.js, #266 FX-UI-09). */
        /** @param {LmMobileLeaderboard} lb */
        function lbRows(lb: LmMobileLeaderboard) {
            var app = window.application;
            if (!app || typeof app._lmLbSetRows !== 'function') return;
            app._lmLbSetRows(prefs.lbCompact && lb._lmExpanded < 2 ? (lb._lmExpanded === 1 ? 10 : 5) : 0);
        }
        /* the compact leaderboard preference, from one place (its switch, a preset, the stored preferences read again, the start):
         * with it on a tap on the leaderboard changes its rows, so the leaderboard takes taps then */
        function applyLbCompact() {
            var lb = /** @type {LmMobileLeaderboard | null} */ ((document.getElementById('leaderboard-hud')) as LmMobileLeaderboard | null);
            if (!lb) return;
            /* off: switched on again it starts at 5 rows (#146 LM-C02: top 10 or all, tapped before it
             * was switched off, stayed, and with all rows the switch seemed to do nothing) */
            if (!prefs.lbCompact) lb._lmExpanded = 0;
            hudTaps();
            fitLeaderboard();
        }
        /* The minimap (a tap enlarges it) and the compact leaderboard (a tap changes its rows) take
         * taps through inline !important styles, which a stylesheet rule cannot turn off: none while
         * the main menu is open, where on a 640x360 phone they lay over skin slots and buttons */
        function hudTaps() {
            /* phones only: a touch laptop's minimap and leaderboard keep their own taps */
            if (!_lmmTouchOnly) return;
            var menu = document.body.classList.contains('lm-menu');
            var pe = /** @param {HTMLElement | null} el @param {string | null} v */ function (el: HTMLElement | null, v: string | null) {
                if (!el) return;
                if (v === null) { if (el.style.getPropertyValue('pointer-events')) el.style.removeProperty('pointer-events'); }
                else if (el.style.getPropertyValue('pointer-events') !== v) el.style.setProperty('pointer-events', v, 'important');
            };
            pe(document.getElementById('minimap-hud'), menu ? 'none' : 'auto');
            pe(document.getElementById('leaderboard-hud'), prefs.lbCompact ? (menu ? 'none' : 'auto') : null);
        }
        /* M5: Tap leaderboard to toggle compact/expanded (phones) */
        if (_lmmTouchOnly) (function () {
            var lb = /** @type {LmMobileLeaderboard | null} */ ((document.getElementById('leaderboard-hud')) as LmMobileLeaderboard | null);
            if (!lb) return;
            lb._lmExpanded = 0;
            applyLbCompact();
            /* #146 LM-C01: a write of a column (displayLeaderboard, a ghost list's mass/sector column) keeps the
             * limit: its writer applies it (#266 FX-UI-09; an observer hid the rows again after each write) */
            lb.addEventListener('touchstart', function (e) {
                if (!prefs.lbCompact) return;
                /* a tap on a player's mass / sector entry targets that player (its click): it does not
                 * also change the rows (that hid the tapped row or took a second action) */
                var t = mmAsType(e.target, window.Element);
                if (t && t.closest && t.closest('.lb-data')) return;
                e.stopPropagation();
                /* cycle: compact (5) → top 10 → all → compact */
                /* (lb: checked above) */
                mmNeed(lb)._lmExpanded = (mmNeed(lb)._lmExpanded + 1) % 3;
                fitLeaderboard();
            }, { passive: true });
        })();

        /* ═══════════════════════════════════════════════════════
         *  CONTROL EDITOR HOOKS (LMmobile-editor.js)
         *  Without a saved layout ('lm-mobile-layouts') the editor file is not even loaded
         *  and nothing here changes how the controls behave.
         * ═══════════════════════════════════════════════════════ */
        var layoutHook: (() => void) | null = null; /* set by the editor while a custom layout is in use */
        var joyZone: LmMobileJoyZone | null = null;    /* {l, t, r, b} in px: the joystick starts only inside (null = anywhere) */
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
            else if (id === 'multibox') {
                if (el.parentNode !== document.body) document.body.appendChild(el);
                el.style.position = 'fixed';
                el.style.left = '';
                el.style.top = '';
                el.style.visibility = '';
                el.style.pointerEvents = '';
                el.style.opacity = '';
                el.style.transform = '';
                mbMod().place();
            }
            else drawerInsert(el);
        }
        var edLoading = false, edDirect = false, edTimer: ReturnType<typeof setTimeout> | 0 = 0, edWait: { ok?: () => void; fail?: () => void }[] = [];
        /** @param {() => void} [cb] @param {() => void} [onFail] a failed download (the next call loads again)
         * #253 A3-04: one load at a time through the shared feature loader (window._lmLoader.load: one script,
         * its 20 s deadline, a failed one loaded again by the next call); a script that ran without its export
         * (LMMobileEditor.ready) is a failure, not a success; at most 8 requests wait, each with its success and
         * failure together (the oldest goes: a tap repeated while it loads is one request). Without the shared
         * loader (an older direct entry) the script is added here and every waiting request is bounded by 20 s:
         * its callers fail then, and no second script is added while it is still on its way. ROOT-REVIEW-03: a
         * request made after that deadline, while the script is still on its way, gets a 20 s deadline of its own;
         * a late load or error serves only the requests still waiting, never the expired ones. */
        function loadEditor(cb?: () => void, onFail?: () => void) {
            if (window.LMMobileEditor && window.LMMobileEditor.ready) { if (cb) cb(); return; }
            /* the waiting callers settle: the success ones only when the editor is there */
            var settle = function (loaded: boolean) {
                if (edTimer) { clearTimeout(edTimer); edTimer = 0; }
                var ok = loaded && !!(window.LMMobileEditor && window.LMMobileEditor.ready), w = edWait;
                edWait = [];
                w.forEach(function (r) { var f = ok ? r.ok : r.fail; if (f) { try { f(); } catch (e) { } } });
            };
            /* the deadline of the requests waiting for the direct script (one at a time, made again for later ones) */
            var bound = function () {
                if (edDirect && !edTimer && edWait.length) edTimer = setTimeout(function () { edTimer = 0; settle(false); }, 20000);
            };
            if (cb || onFail) {
                var req: { ok?: () => void; fail?: () => void } = {};
                if (cb) req.ok = cb;
                if (onFail) req.fail = onFail;
                edWait.push(req);
                if (edWait.length > 8) edWait.shift();
            }
            if (edLoading) { bound(); return; }
            edLoading = true;
            var url = /\/LMmobile\.js(\?|$)/.test(_lmmSrc) ? _lmmSrc.replace(/\/LMmobile\.js/, '/LMmobile-editor.js')
                : 'https://www.legendmod.ml/LMmobile/LMmobile-editor.js';
            var L = window._lmLoader;
            if (L && L.load) {
                L.load('mobileEditor', url).then(function () { edLoading = false; settle(true); }, function () { edLoading = false; settle(false); });
                return;
            }
            var s = mk('script');
            s.src = url;
            s.charset = 'utf-8';
            edDirect = true;
            /* its callers fail at the deadline; the script stays on its way (the ones asking after that wait for it) */
            bound();
            s.onload = function () {
                edLoading = edDirect = false;
                settle(true);
            };
            s.onerror = function () {
                edLoading = edDirect = false;
                if (s.parentNode) s.parentNode.removeChild(s);
                settle(false);
            };
            document.head.appendChild(s);
        }
        function openEditor() {
            loadEditor(function () { if (window.LMMobileEditor && window.LMMobileEditor.open) window.LMMobileEditor.open(); }, function () { shareToast('warning', 'misc.mobile.editorLoadFailed'); });
        }
        window._lmMobileHost = {
            prefs: prefs,
            root: { left: rootL, right: rootR, small: smallR, drawer: drawer },
            controls: function () {
                return { split: bSplit, feed: bFeed, x4: bDbl, x16: b16, multibox: mbMod().button(),
                    q1: quickBtns[0] || null, q2: quickBtns[1] || null, q3: quickBtns[2] || null, q4: quickBtns[3] || null,
                    chat: bChat, ping: bPing || null, tactical: bTactical, voiceTactical: bVoice, wave: bWave, minimapDraw: bDraw, autoplay: bAI, pause: bPaus,
                    rewind: bRwd, forward: bFwd, menu: bMenu,
                    zoomIn: bZoomIn || null, zoomOut: bZoomOut || null, freeSpec: bFreeSpec || null,
                    respawn: bResp || null };
            },
            home: ctlHome,
            fitRect: fitMobileSegment,
            setJoyZone: /** @param {LmMobileJoyZone | null} z */ function (z: LmMobileJoyZone | null) { joyZone = z || null; },
            setHook: /** @param {(() => void) | null} fn */ function (fn: (() => void) | null) { layoutHook = typeof fn === 'function' ? fn : null; },
            reposition: function () { repositionButtons(); },
            menuAvoid: menuAvoid,
            /* #219 setHudScale: the interface scale changed (a pinch step, the Theme slider): the leaderboard
             * fit, the tablet sizes and the controls placed around the minimap follow, once in the next frame;
             * so does a window the player placed (Replay Studio, UI219-R02): its own placement keeps it on
             * screen by its new drawn size (not saved; only a drag saves its place) */
            uiScaleChanged: function () {
                uiShown = uiRel();
                if (uiRaf) return;
                uiRaf = requestAnimationFrame(function () { uiRaf = 0; repositionButtons(); placedWindowsOnScreen(); });
            },
            /* the stored preferences changed (a script or check): apply them now */
            reloadPrefs: function () { reloadPrefs(); },
            /* the editor covers the screen: no held feed, no joystick, the cell stops */
            pauseInput: function () {
                releaseHeld();
                mouseAtCell();
            },
            syncMultibox: function () { mbMod().resync(true); },
            openEditor: openEditor
        };
        try { if ((window.lmStore || localStorage).getItem('lm-mobile-layouts')) loadEditor(); } catch (e) { }

        mbInstall();
        mbMod().build();
        _lmmMb.loaded = function () { if (mbInstall()) { mbMod().build(); repositionButtons(); } };
        repositionButtons();
        /* M6 / #266 FX-UI-08: the controls are placed again when what they are placed from changes, once in the next
         * frame: a ResizeObserver on the canvas, the minimap, the leaderboard and the minimap's button rows drawn
         * outside its box (a row shown or hidden: a size from or to 0; each row once, when first met), the window's
         * resize and rotation, the menu shown or hidden, the interface scale (uiScaleChanged), a HUD layout drawing
         * the boxes elsewhere (hudeditor.js, a transform no ResizeObserver sees) and a minimap tap (300 ms: the end of
         * its 0.25 s scale change). The 5 s re-run that stood in for those is gone. Without a ResizeObserver
         * (old browsers) it stays. */
        var rpTimer: number | null = null;
        function debouncedReposition() {
            if (rpTimer) return;
            rpTimer = requestAnimationFrame(function () { rpTimer = null; repositionButtons(); });
        }
        var rpRo: ResizeObserver | null = null, rpSeen: Element[] = [];
        /** @param {Element} el observed once (observing it again would report its size again: a loop) */
        function rpWatch(el: Element) {
            var o = rpRo;
            if (!o || rpSeen.indexOf(el) >= 0) return;
            /* rows removed from the page are let go (a bound list) */
            if (rpSeen.length >= 40) {
                var gone = rpSeen.filter(function (k) { return !k.isConnected; });
                for (var gi = 0; gi < gone.length; gi++) o.unobserve(gone[gi]!);
                rpSeen = rpSeen.filter(function (k) { return k.isConnected; });
            }
            rpSeen.push(el);
            o.observe(el);
        }
        (function () {
            if (typeof ResizeObserver !== 'undefined') {
                rpRo = new ResizeObserver(debouncedReposition);
                rpWatch(canvas);
                var mm = document.getElementById('minimap-hud');
                if (mm) {
                    rpWatch(mm);
                    for (var i = 0; i < mm.children.length; i++) {
                        var k = mm.children[i]!;
                        if (k.classList.contains('hud') || k.id === 'lm-pip-btn') rpWatch(k);
                    }
                }
                var lb = document.getElementById('leaderboard-hud');
                if (lb) rpWatch(lb);
            } else setInterval(function () { if (!document.hidden) repositionButtons(); }, 5000);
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
         *  The menuVisibility hook (app-menu-visibility.js, EVT-5) fires once per
         *  real menu show/hide; no observer or poll of its own here.
         * ═══════════════════════════════════════════════════════ */
        var _prevMenuVisible = isMenuVisible();
        /* Split/Feed/4x/16x sat above the menu (z-index) and ate its taps; hide them there */
        document.body.classList.toggle('lm-menu', !!_prevMenuVisible);
        document.documentElement.classList.toggle('lm-mobile-playing', _lmmTouchOnly && !_prevMenuVisible);
        hudTaps();
        checkOrientation();

        /** @param {boolean} [shown] the menuVisibility event's state (the core's effective visibility) */
        function _syncMenuState(shown?: boolean) {
            var nowVisible = typeof shown === 'boolean' ? shown : isMenuVisible();
            document.body.classList.toggle('lm-menu', !!nowVisible);
            document.documentElement.classList.toggle('lm-mobile-playing', _lmmTouchOnly && !nowVisible);
            hudTaps();
            if (nowVisible !== _prevMenuVisible) {
                /* show/hide the portrait overlay on play/death too, not only on rotation */
                checkOrientation();
                if (!nowVisible && !chatOn) {
                    // Menu just hidden (playing/spectating) → fullscreen (the screen wake lock is the
                    // core's, app-menu-visibility.js, on every device)
                    goFullscreenLandscape();
                } else if (nowVisible) {
                    /* Menu appeared (died/opened). It no longer leaves fullscreen: getting back in
                     * needs a tap on Play, so with auto-respawn the phone stayed out of fullscreen
                     * (the browser's own back gesture still exits). A held Feed button stops here. */
                    /* held Feed, joystick (the cell does not drift in the menu), pinch, flick, ping */
                    releaseHeld();
                    /* Close chat if open */
                    if (chatOn) chatClose(false);
                }
                _prevMenuVisible = nowVisible;
            }
        }

        /* EVT-5: the core detector sends menuVisibility once per real change of the menu */
        /* #197 R09: the event's own state is used (the same predicate as isMenuVisible, read once) */
        if (window._lmHooks) window._lmHooks.on('menuVisibility', function (d) { var shown = d && typeof d.visible === 'boolean' ? d.visible : isMenuVisible(); mountMobileSettings(); _syncMenuState(shown); syncPowerSaver(); debouncedReposition(); /* #198 review: the menu closed: a pending share answer or Settings editor request is stale */ if (!shown) { shareStale(); edStale(); } });

        /* tilt aim and shake zoom stop when the tab is hidden (the wake lock is asked again by the core) */
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) { tiltDisable(); shakeDisable(); }
        });

        /* ═══════════════════════════════════════════════════════
         *  KEYBOARD HANDLING (virtual keyboard shifts layout)
         * ═══════════════════════════════════════════════════════ */
        if ('visualViewport' in window && window.visualViewport) {
            /* (the check above: this browser has one) */
            var vv: VisualViewport = window.visualViewport;
            vv.addEventListener('resize', function () {
                var kbHeight = window.innerHeight - vv.height;
                /* the chat input is #message-box: keep it above the
                 * keyboard where the keyboard only shrinks the visual viewport (iOS, new Chrome) */
                /* (phones: a touch laptop's chat input keeps its own place) */
                var mb = _lmmTouchOnly ? document.getElementById('message-box') : null;
                if (mbMod().busy()) mbMod().cancel();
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
                if (mbMod().busy()) mbMod().cancel();
                debouncedReposition();
            });
        }

        /* ═══════════════════════════════════════════════════════
         *  POWER / THERMAL AUTO-SCALER + CONTROLLER DIMMING
         * ═══════════════════════════════════════════════════════ */
        var _powerSaverActive = false;
        /* (a Quality the player chooses under the limit stays when it ends, #265 MED-MOBILE-QUALITY-01: the application keeps
         * the choice, application._lmSetPowerCap) */
        var _webBatteryLow = false;


        function shouldUsePowerSaver(): boolean {
            if (prefs.powerSaver === 'on') return true;
            if (prefs.powerSaver === 'off') return false;
            /* automatic: phones (a touch laptop's battery does not lower its canvas) */
            if (!_lmmTouchOnly) return false;
            var dev = window.lmxNative && typeof window.lmxNative.getDeviceState === 'function'
                ? window.lmxNative.getDeviceState()
                : window.__lmxDeviceState;
            if (dev) {
                if (dev.lowPowerMode) return true;
                if (dev.thermalState === 'serious' || dev.thermalState === 'critical') return true;
                if (typeof dev.batteryPct === 'number' && dev.batteryPct >= 0 && dev.batteryPct <= 20 && !dev.charging) return true;
                /* #270 MOB-02: the app's own battery report decides when it gives one (charging, or above 20%): the
                 * browser's Battery API is asked only when the app has no battery value */
                if (typeof dev.batteryPct === 'number' && dev.batteryPct >= 0) return false;
            }
            return _webBatteryLow;
        }

        function syncPowerSaver() {
            var active = shouldUsePowerSaver();
            if (active !== _powerSaverActive) {
                _powerSaverActive = active;
                document.body.classList.toggle('lm-low-power', active);
            }
            /* the canvas scale at most 0.75 while it is on: a limit the application applies under the Quality chosen
             * (#266 FX-UI-13: no saved scale put back here) */
            try {
                if (typeof application !== 'undefined' && application && typeof application._lmSetPowerCap === 'function') application._lmSetPowerCap(active ? 0.75 : null);
            } catch (e) { }
        }

        window.__lmxOnDeviceState = function (st) {
            window.__lmxDeviceState = st;
            syncPowerSaver();
        };

        (function initBatteryAndGamepadListeners() {
            try {
                var nav = navigator as NavigatorWithBattery;
                if (typeof nav.getBattery === 'function') {
                    nav.getBattery().then(function (bat) {
                        var upd = function () {
                            /* Enter at 20%, leave above 25% (or when charging): avoid repeatedly
                             * reallocating the canvas when a battery report oscillates. */
                            _webBatteryLow = !bat.charging && typeof bat.level === 'number' &&
                                bat.level <= (_webBatteryLow ? 0.25 : 0.2);
                            syncPowerSaver();
                        };
                        upd();
                        bat.addEventListener('levelchange', upd);
                        bat.addEventListener('chargingchange', upd);
                    }, function () { });
                }
            } catch (e) { }

            function syncGamepadDim() {
                try {
                    var pads = navigator.getGamepads ? navigator.getGamepads() : null;
                    var has = false;
                    if (pads) {
                        for (var gi = 0; gi < pads.length; gi++) {
                            if (pads[gi] && pads[gi]?.connected) { has = true; break; }
                        }
                    }
                    document.body.classList.toggle('lm-gp-on', has);
                } catch (e) { }
            }
            window.addEventListener('gamepadconnected', syncGamepadDim);
            window.addEventListener('gamepaddisconnected', syncGamepadDim);
            syncGamepadDim();
            syncPowerSaver();
        })();

        /* ═══════════════════════════════════════════════════════
         *  LOW-END DEVICE DETECTION
         *  Disable expensive effects on ≤ 4 CPU cores
         * ═══════════════════════════════════════════════════════ */
        (function lowEndCheck() {
            var cores = navigator.hardwareConcurrency || 4;
            if (cores <= 4) {
                // Disable backdrop-filter (expensive on GPU-weak devices)
                var lowCss = document.createElement('style');
                lowCss.textContent = '.lm-b,.lm-u,.lm-s{backdrop-filter:none!important;' +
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
            var tc: HTMLMetaElement | null = document.querySelector('meta[name="theme-color"]');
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
