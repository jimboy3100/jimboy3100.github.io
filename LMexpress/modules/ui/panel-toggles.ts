// @ts-check
/* Legend Mod — Panel toggle system (extracted from LMexpress.js L2944-3051).
 *
 * Replaces 12 duplicated functions (4 toggle functions × 3 patterns each)
 * with a single data-driven toggle system.
 *
 * The original had:
 *   seticonfunction, setmessagecomfunction, setytfunction, setscriptingfunction
 *   NoseticonReturn, YesseticonReturn, NosetMsgComReturn, YessetMsgComReturn,
 *   NosetytReturn, YessetytReturn, NosetScriptingComReturn, YessetScriptingComReturn
 *
 * Pattern: each panel has a global flag ("YES"/"NO"), a HUD selector, and
 * toggling one panel resets all others to "YES" (hidden).
 *
 * One row is open at a time; an outside click or tap, Escape or a mode change closes it (#199).
 *
 * The same dismissal closes the Team Target actions (#257, application.closeTargetMenu).
 *
 * Exposes on LM.ui:  togglePanel(name), showPanel(name), hidePanel(name), closePanels(), fitToolbar(), fitToolbarSoon(), dismissSync()
 * Depends on: jQuery ($), LM namespace (_namespace.js)
 */
(function () {
    'use strict';
    if (window._lmPanelTogglesLoaded) return;
    window._lmPanelTogglesLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.ui = LM.ui || {};

    /* ---- panel definitions --------------------------------------------- */

    /**
     * Each panel: { flag: global variable name, sel: HUD jQuery selector }
     * "YES" = hidden, "NO" = visible (legacy convention from the original code)
     */
    /** @type {Record<string, { flag: 'seticon' | 'setmessagecom' | 'setyt' | 'setscriptingcom', sel: string, btn: string }>} */
    var PANELS: Record<string, { flag: 'seticon' | 'setmessagecom' | 'setyt' | 'setscriptingcom', sel: string, btn: string }> = {
        icon:      { flag: 'seticon',        sel: '#images-hud',      btn: '#Images' },
        msgcom:    { flag: 'setmessagecom',  sel: '#msgcommands-hud', btn: '#SendCommands' },
        yt:        { flag: 'setyt',          sel: '#yt-hud',          btn: '#yout' },
        scripting: { flag: 'setscriptingcom', sel: '#scripting-hud',   btn: '#MiniScripts' }
    };

    var PANEL_NAMES = Object.keys(PANELS);

    /** Show a panel (set flag = "NO", show element, sync trigger state): one row at a time, so the
     * open one closes first (#199). */
    /** @param {string} name */
    function showPanel(name: string) {
        var p = PANELS[name];
        if (!p) return;
        PANEL_NAMES.forEach(function (n) { if (n !== name && window[PANELS[n].flag] === 'NO') hidePanel(n); });
        /* the rows take the menu's theme (--lm-w-bg ...: theme/ui-kit.js) */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        $(p.sel).show();
        $(p.btn).addClass('active').attr('aria-expanded', 'true');
        window[p.flag] = 'NO';
        bindDismiss();
        fitToolbar();
    }

    /** Hide a panel (set flag = "YES", hide element, sync trigger state). */
    /** @param {string} name */
    function hidePanel(name: string) {
        var p = PANELS[name];
        if (!p) return;
        $(p.sel).hide();
        $(p.btn).removeClass('active').attr('aria-expanded', 'false');
        window[p.flag] = 'YES';
        /* the Mini Scripts panel (#195) closes with its row; a recording in it goes on */
        if (name === 'scripting' && LM.ui && LM.ui.miniScripts) LM.ui.miniScripts.closeView();
        /* a focused button of the row or its trigger gives the keys back to the game (Space must not
         * press it again instead of splitting) */
        if (typeof document !== 'undefined' && document.activeElement && typeof document.querySelector === 'function') {
            var ae = document.activeElement as HTMLElement;
            var row = document.querySelector(p.sel), btn = document.querySelector(p.btn);
            if ((row && row.contains(ae)) || ae === btn) { try { ae.blur(); } catch (e) { } }
        }
        scheduleUnbind();
    }

    /**
     * Toggle a panel: hide all OTHER panels first, then toggle this one.
     * This matches the original behaviour where clicking one panel's button
     * closes all other panels before toggling the selected one.
     */
    /** @param {string} name */
    function togglePanel(name: string) {
        var p = PANELS[name];
        if (!p) return;

        /* Close all other panels */
        PANEL_NAMES.forEach(function (n) {
            if (n !== name && window[PANELS[n].flag] === 'NO') {
                hidePanel(n);
            }
        });

        /* Toggle this panel */
        if (window[p.flag] === 'YES') {
            showPanel(name);
        } else if (window[p.flag] === 'NO') {
            hidePanel(name);
        }
    }

    /* ---- dismissal (#199): an outside click or tap, Escape or a mode change closes the open row ----
     * Bound only while a row is open (and for the swallow window after an outside close): nothing runs
     * for the game's input otherwise. A click or tap on the game itself that closes a row is that row's
     * only: it is stopped before the game's handlers (window.onmousedown, the phone joystick), so it
     * never splits, feeds or moves; that press's mousedown / touchstart / click too (within SWALLOW_MS).
     * MM-R04: also its contextmenu (a right click or a long press opened the team's tactical menu at the
     * press) and for as long as that press is held (a long press outlasts SWALLOW_MS): until its pointerup
     * or pointercancel and TAIL_MS after it (the click, and Windows' contextmenu after the mouseup). A new
     * press (another pointerdown: a second finger, the next click) is never swallowed.
     * MM-R08: a new press does not take the closing press's ownership: that press's own later events (its
     * contextmenu, its click) are still swallowed until it ends. An event is the closing press's by its pointerId
     * (pointer events, and click / contextmenu in current browsers), else (the compatibility mousedown / touchstart
     * that follow their pointerdown at once, an older browser's click) when the latest press is the closing one.
     * MM-R09: the closing press is given up when the window loses the focus or the page is hidden (no pointerup comes
     * then: the input owner, input-handlers.js, releases its held inputs on the same events) and after HOLD_MAX_MS
     * without its pointerup / pointercancel, so the listeners always go.
     * MM-R10: after its release a closing press keeps its tail (TAIL_MS): all of its click and contextmenu (in either
     * order) are swallowed, not only the first one. A new pointerdown with the same pointerId (a mouse reuses its id) is a
     * new press: it retires the released one, so neither that press nor its click is swallowed.
     * MM-R11: each closing press is its own gesture (at most GESTURE_MAX, the oldest dropped): a later row opened and
     * closed by another press does not take the first one's events, and a closing press's late event is matched before
     * an open row is looked at (it never closes or reaches that row). */
    var SWALLOW_MS = 500, TAIL_MS = 300, HOLD_MAX_MS = 4000, GESTURE_MAX = 4;
    var INSIDE = '#minimap-hud > .lm-shortcut-row, #lm-mini-panel, #lm-pip-btn';
    /* #257: the Team Target actions (#lm-target-actions, opened by #lm-target-btn: app-targeting.js) are one more
     * disclosure of this dismissal, not another manager: open while application._lmTargetMenuOpen, closed only
     * through their owner (closeTargetMenu: the HUD sync, aria-expanded; the selection, targeting and the private
     * minimap stay). A press outside both closes them; a press in them or on the opener is theirs (the opener
     * toggles, an action runs). On the game surface that press is swallowed as for a row: no split, feed or move. */
    var TARGET_INSIDE = '#lm-target-actions, #lm-target-btn';
    function targetOpen(): boolean {
        var a = window.application;
        return !!(a && a._lmTargetMenuOpen);
    }
    function closeTarget() {
        var a = window.application;
        if (a && a._lmTargetMenuOpen && typeof a.closeTargetMenu === 'function') a.closeTargetMenu();
    }
    /** a row or the Team Target actions are open */
    function anyOpen(): boolean { return !!openName() || targetOpen(); }
    var dismissBound = false, unbindTimer = 0, eventsBound = false;
    /** a press on the game that closed a row: its pointer (null: a press without pointer events), whether it is still
     *  held (no pointerup / pointercancel yet), when its swallow window or tail ends, its hold watchdog */
    type LmDismissGesture = { id: number | null; held: boolean; until: number; timer: number };
    var gestures: LmDismissGesture[] = [];
    /** the latest press (pointerdown) is that closing press: its compatibility events and pointerId-less ones are its */
    var lastOwn: LmDismissGesture | null = null;

    /** the open row's name, '' when none is open */
    function openName(): string {
        for (var i = 0; i < PANEL_NAMES.length; i++) if (window[PANELS[PANEL_NAMES[i]].flag] === 'NO') return PANEL_NAMES[i];
        return '';
    }
    function closeAll() {
        PANEL_NAMES.forEach(function (n) { if (window[PANELS[n].flag] === 'NO') hidePanel(n); });
    }
    /** @param {EventTarget | null} t */
    function asEl(t: EventTarget | null): Element | null {
        return t && typeof (t as Element).closest === 'function' ? t as Element : null;
    }
    /* the game's own surface: its canvases (not the minimap's) and the bare page */
    /** @param {Element | null} t */
    function gameSurface(t: Element | null): boolean {
        if (!t) return false;
        if (t === document.body || t === document.documentElement) return true;
        return t.tagName === 'CANVAS' && !t.closest('#minimap-hud');
    }
    /** @param {Event} e */
    function swallow(e: Event) {
        if (e.cancelable) e.preventDefault();
        e.stopImmediatePropagation();
    }
    /** a closing press still owns its events: held, or its window / tail not over */
    function ownsNow(g: LmDismissGesture, now: number): boolean { return g.held || now < g.until; }
    function dropGesture(g: LmDismissGesture) {
        if (g.timer) { clearTimeout(g.timer); g.timer = 0; }
        var i = gestures.indexOf(g);
        if (i >= 0) gestures.splice(i, 1);
        if (lastOwn === g) lastOwn = null;
    }
    /** @param {number} pid */
    function gestureOf(pid: number): LmDismissGesture | null {
        for (var i = 0; i < gestures.length; i++) if (gestures[i]!.id === pid) return gestures[i]!;
        return null;
    }
    function anyHeld(): boolean {
        for (var i = 0; i < gestures.length; i++) if (gestures[i]!.held) return true;
        return false;
    }
    /** @param {Event} e */
    function onPointer(e: Event) {
        var t = asEl(e.target), ty = e.type, now = Date.now();
        var pid = typeof (e as PointerEvent).pointerId === 'number' ? (e as PointerEvent).pointerId : null;
        /* the presses whose window or tail is over are let go */
        for (var gi = gestures.length - 1; gi >= 0; gi--) if (!ownsNow(gestures[gi]!, now)) dropGesture(gestures[gi]!);
        if (ty === 'pointerup' || ty === 'pointercancel') {
            /* a closing press ends: its click / contextmenu may follow shortly (its tail) */
            var up = pid !== null ? gestureOf(pid) : null;
            if (up && up.held) {
                up.held = false;
                if (up.timer) { clearTimeout(up.timer); up.timer = 0; }
                up.until = Math.max(up.until, now + TAIL_MS);
                scheduleUnbind();
            }
            return;
        }
        if (ty === 'pointerdown') {
            /* a new press is never a closing press's own event. MM-R10: the same pointer pressed again (a mouse reuses
             * its id) is a new press: the released one with that id retires; a press without pointer events is reached
             * only as the latest press, which this one now is */
            for (var di = gestures.length - 1; di >= 0; di--) {
                var dg = gestures[di]!;
                if (dg.id === null || (pid !== null && dg.id === pid)) dropGesture(dg);
            }
            lastOwn = null;
        } else {
            /* MM-R11: a closing press's own event (its mousedown / touchstart / click / contextmenu) is matched first, also
             * while another row is open: by its pointerId, else (no pointerId) when the latest press is that closing press */
            var own = pid !== null ? gestureOf(pid) : lastOwn;
            if (own && ownsNow(own, now) && gameSurface(t)) {
                swallow(e);
                return;
            }
        }
        if (!anyOpen()) {
            if (ty === 'pointerdown') scheduleUnbind();
            return;
        }
        if (ty === 'click' || ty === 'contextmenu') return;
        /* #276 A4-HUD-10: an open row not drawn (a HUD layout hides the minimap it stands on) closes without taking
         * the press: nothing on screen to dismiss */
        var shownName = openName(), shownRow = shownName ? document.querySelector(PANELS[shownName].sel) : null;
        if (shownRow && typeof shownRow.getClientRects === 'function' && !shownRow.getClientRects().length) {
            closeAll();
            if (!anyOpen()) return;
        }
        /* each open disclosure by its own inside: a press in a row closes the Team Target actions, and back */
        var outRow = !!openName() && !(t && t.closest(INSIDE));
        var outTarget = targetOpen() && !(t && t.closest(TARGET_INSIDE));
        if (!outRow && !outTarget) return;
        var surface = gameSurface(t);
        if (surface) {
            /* this press closes the row: its own gesture (MM-R11), the oldest let go past GESTURE_MAX */
            var g: LmDismissGesture = { id: ty === 'pointerdown' ? pid : null, held: false, until: now + SWALLOW_MS, timer: 0 };
            if (ty === 'pointerdown' && pid !== null) {
                g.held = true;
                g.timer = window.setTimeout(function () { g.timer = 0; dropGesture(g); scheduleUnbind(); }, HOLD_MAX_MS);
            }
            gestures.push(g);
            while (gestures.length > GESTURE_MAX) dropGesture(gestures[0]!);
            lastOwn = g;
        }
        /* #265 CRIT-HUD-DISMISS-ISOLATION: the game press is taken before the closes run, so a close that throws (the
         * actions' HUD refresh) cannot let it reach the game; a row's failed close still closes the actions */
        if (surface) swallow(e);
        try { if (outRow) closeAll(); } finally { if (outTarget) closeTarget(); }
    }
    /** @param {KeyboardEvent} e */
    function onKey(e: KeyboardEvent) {
        /* the Hotkeys window's "Close window" key (Escape by default, LMWinStack.closeKey; Escape without the stack) */
        var ws = window.LMWinStack;
        if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(e) : e.key === 'Escape' || e.keyCode === 27)) return;
        var name = openName();
        if (!name && !targetOpen()) return;
        var t = asEl(e.target);
        if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (t as HTMLElement).isContentEditable)) return;
        if (!name) {
            /* #257: only the Team Target actions are open: Escape closes them as it closes a row */
            if (ws && typeof ws.escFor === 'function' && !ws.escFor(document.getElementById('lm-target-actions'), e)) return;
            var ovT = document.getElementById('overlays');
            if (ovT && ovT.getClientRects().length) return;
            swallow(e);
            closeTarget();
            return;
        }
        /* the Mini Scripts panel is closed first (on Escape while that is the "Close window" key, #233), then its row */
        if (name === 'scripting' && LM.ui && LM.ui.miniScripts && LM.ui.miniScripts.current() && !(ws && typeof ws.closeKey === 'function' && !ws.closeKey(e))) return;
        var row = document.querySelector(PANELS[name].sel) as HTMLElement | null;
        if (ws && typeof ws.escFor === 'function' && !ws.escFor(row, e)) return;
        /* the menu takes its own Escape */
        var ov = document.getElementById('overlays');
        if (ov && ov.getClientRects().length) return;
        swallow(e);
        closeAll();
    }
    function onModeChange() { if (openName()) closeAll(); closeTarget(); }
    /** @param {Event} e MM-R09: the closing presses are given up (no pointerup comes after a focus loss) */
    function onFocusLoss(e: Event) {
        if (e.type === 'visibilitychange' && !document.hidden) return;
        if (!gestures.length) return;
        while (gestures.length) dropGesture(gestures[0]!);
        scheduleUnbind();
    }
    var TYPES = ['pointerdown', 'mousedown', 'touchstart', 'click', 'contextmenu', 'pointerup', 'pointercancel'];
    function bindDismiss() {
        if (unbindTimer) { clearTimeout(unbindTimer); unbindTimer = 0; }
        if (typeof window.addEventListener !== 'function' || typeof document === 'undefined') return;
        if (!dismissBound) {
            dismissBound = true;
            TYPES.forEach(function (ty) { window.addEventListener(ty, onPointer, { capture: true, passive: false }); });
            window.addEventListener('keydown', onKey, true);
            window.addEventListener('blur', onFocusLoss);
            if (typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', onFocusLoss);
        }
        var ev = window.LMEvents;
        if (!eventsBound && ev && typeof ev.on === 'function') {
            eventsBound = true;
            ev.on('serverChange', onModeChange);
            ev.on('gameModeChange', onModeChange);
            ev.on('disconnect', onModeChange);
            ev.on('replayStart', onModeChange);
            ev.on('replayStop', onModeChange);
        }
    }
    function unbindDismiss() {
        if (!dismissBound || anyOpen() || anyHeld()) return;
        dismissBound = false;
        while (gestures.length) dropGesture(gestures[0]!);
        lastOwn = null;
        TYPES.forEach(function (ty) { window.removeEventListener(ty, onPointer, true); });
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('blur', onFocusLoss);
        if (typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', onFocusLoss);
    }
    /* after the last row closes: at once, or when the swallow window of an outside close ends */
    function scheduleUnbind() {
        if (!dismissBound || anyOpen() || anyHeld()) return;
        if (unbindTimer) clearTimeout(unbindTimer);
        var end = 0;
        for (var i = 0; i < gestures.length; i++) end = Math.max(end, gestures[i]!.until);
        var wait = Math.max(0, end - Date.now());
        if (!wait) { unbindDismiss(); return; }
        unbindTimer = window.setTimeout(function () { unbindTimer = 0; unbindDismiss(); }, wait + 20);
    }
    /* #257: another disclosure's owner (the Team Target HUD sync) after it opened or closed: bound while anything is
     * open (bindDismiss adds its listeners only when not bound: never twice), let go after */
    function dismissSync() {
        if (anyOpen()) bindDismiss();
        else scheduleUnbind();
    }

    /* ---- placement on the screen (#199 MM-R01 / MM-R02) ----------------------------------------------
     * MM-R01: the minimap is drawn scaled (phones 0.5, tablets 0.65, 1 after a tap, a HUD layout's size), so its
     * toolbar's touch height (ogario.v3.css, pointer:coarse) is divided by that scale: --lm-mm-s on #minimap-hud,
     * measured here (its box on the screen / its own width).
     * MM-R02: the bar (#shortcuts-hud) and the picture-in-picture button stand on the sector label's line, left of
     * the label and partly outside the minimap's box. Where that line has no room (the screen's edge, a control
     * left of the minimap on that line: the phone's Split / Feed column), the bar and the button go above the
     * minimap (lm-tb-above), at its side's edge, raised above such a control when that gives them one line
     * (--lm-tb-lift), wrapped to the room left (lm-tb-fit) when nothing does. The open row goes above them the
     * same way (--lm-tb-up). A minimap in the screen's left half has them grow to the right (lm-tb-ltr). Where the
     * line has the room, nothing changes. Controls over the minimap's own width (4x / 16x) are placed above these
     * by their owner (LMmobile.js repositionButtons), so they are not in the way here. Runs on a show, a resize, a
     * change of the label's band and in the phone's layout pass: never per frame; a fixed few measurements.
     * MM-R07: the arrangements are computed from the buttons' measured size in both axes (a wrapped row is as many
     * lines high as it has, and gets an explicit width: a wrapping box would shrink to the minimap's width, one button
     * per line), the widest that fits first; the HUD boxes and the phone's controls on any side are in the way, the
     * screen's margins on all four; a row moves along its line past one in the way (--lm-tb-gx for the bar and the
     * button, --lm-tb-sx for the open row); the open row likewise above the bar or below it. The boxes as drawn are measured
     * after: one off the screen tries the next arrangement (at most 8), else the least off one stays. */
    var FIT_MARGIN = 4;
    /** css px a wrapped row is wider than its c buttons: rounding never pushes the last one to the next line */
    var WRAP_SLACK = 0.5;
    /* #228: the Team Target box's lines too (the teammate and its distance, shown only with a selected teammate), not its open
     * actions: those keep off the toolbar themselves (app-targeting.js), and with them the box left the toolbar no place */
    /* #276 A4-HUD-09: the phone's compact stats line (#lm-stats) too */
    var OBSTACLES = '#leaderboard-hud, #top5-hud, #stats-hud, #lm-stats, #time-hud, #target-panel-hud, #target-player, #target-summary';
    var fitTimer = 0;
    type LmTbBox = { left: number; right: number; top: number; bottom: number; width: number; height: number };
    /** a row's buttons on the screen: n of them bw x bh, gap g, the row's frame fw / fh (padding and border), and a
     * column ew x eh beside them at the anchor (the picture-in-picture button and its gap) */
    type LmTbMetrics = { n: number; bw: number; bh: number; g: number; fw: number; fh: number; ew: number; eh: number };
    /** an arrangement: c buttons per line, the box on the screen, growing from its anchor to the right (ltr), moved dx
     * (screen px) further that way past what is in the way on its line */
    type LmTbPlan = { c: number; box: LmTbBox; ltr: boolean; dx: number };
    /** @param {Element | null} el */
    function shownRect(el: Element | null): LmTbBox | null {
        if (!el || typeof el.getBoundingClientRect !== 'function') return null;
        var q = el.getBoundingClientRect();
        return q.width >= 1 && q.height >= 1 ? q : null;
    }
    function boxOf(left: number, top: number, width: number, height: number): LmTbBox {
        return { left: left, top: top, width: width, height: height, right: left + width, bottom: top + height };
    }
    function meets(p: LmTbBox, q: LmTbBox): boolean {
        return p.left < q.right - 0.5 && p.right > q.left + 0.5 && p.top < q.bottom - 0.5 && p.bottom > q.top + 0.5;
    }
    /** MM-R07: what the toolbar must not cover: the HUD boxes and the phone's controls shown outside the minimap (not
     * 4x / 16x: their owner places them above the toolbar after it; not one over the minimap itself) */
    function obstacles(mm: Element, r: LmTbBox): LmTbBox[] {
        var out: LmTbBox[] = [], els: Element[] = [];
        document.querySelectorAll(OBSTACLES).forEach(function (el) { els.push(el); });
        var host = window._lmMobileHost;
        var c: Record<string, Element | null | undefined> = host && typeof host.controls === 'function' ? host.controls() as Record<string, Element | null | undefined> : {};
        for (var k in c) { var el = c[k]; if (el && k !== 'x4' && k !== 'x16') els.push(el); }
        els.forEach(function (el) {
            if (mm.contains(el)) return;
            var q = shownRect(el);
            if (q && !meets(q, r)) out.push(q);
        });
        return out;
    }
    /** a row's metrics, measured on one line (before any wrap) @param {HTMLElement} row */
    function metricsOf(row: HTMLElement, q: LmTbBox, s: number, extra: LmTbBox | null): LmTbMetrics | null {
        var kids: LmTbBox[] = [], ch = row.children;
        for (var i = 0; ch && i < ch.length; i++) { var k = shownRect(ch[i] || null); if (k) kids.push(k); }
        if (!kids.length) return null;
        var n = kids.length, first = kids[0]!, last = kids[n - 1]!, span = last.right - first.left;
        var g = n > 1 ? Math.max(0, (span - n * first.width) / (n - 1)) : s;
        return { n: n, bw: first.width, bh: first.height, g: g, fw: Math.max(0, q.width - span), fh: Math.max(0, q.height - first.height),
            ew: extra ? extra.width + g : 0, eh: extra ? extra.height : 0 };
    }
    /** the widest arrangement (the fewest lines) of m from the anchor a, its bottom at y (its top at y with fromTop), on the
     * screen and, with avoid, off every obstacle: at the anchor, or moved along its line past an obstacle in the way (the
     * nearest first); null when there is none */
    function fitBlock(m: LmTbMetrics, obs: LmTbBox[], a: number, ltr: boolean, y: number, fromTop: boolean, avoid: boolean, shift: boolean, vw: number, vh: number, s: number): LmTbPlan | null {
        for (var c = m.n; c >= 1; c--) {
            var lines = Math.ceil(m.n / c);
            var w = c * m.bw + (c - 1) * m.g + m.fw + m.ew + (c < m.n ? WRAP_SLACK * s : 0), h = Math.max(lines * m.bh + (lines - 1) * m.g + m.fh, m.eh);
            var top = fromTop ? y : y - h, x0 = ltr ? a : a - w, xs = [x0];
            if (avoid && shift) obs.forEach(function (o) {
                if (o.bottom <= top + 0.5 || o.top >= top + h - 0.5) return;
                var x = ltr ? o.right + 2 : o.left - 2 - w;
                if (ltr ? x > x0 : x < x0) xs.push(x);
            });
            xs.sort(function (p, q) { return Math.abs(p - x0) - Math.abs(q - x0); });
            for (var i = 0; i < xs.length; i++) {
                var q = boxOf(xs[i]!, top, w, h);
                if (q.left < FIT_MARGIN - 0.5 || q.right > vw - FIT_MARGIN + 0.5 || q.top < FIT_MARGIN - 0.5 || q.bottom > vh - FIT_MARGIN + 0.5) continue;
                if (avoid && obs.some(function (o) { return meets(o, q); })) continue;
                return { c: c, box: q, ltr: ltr, dx: Math.abs(xs[i]! - x0) };
            }
        }
        return null;
    }
    /** the arrangements above a line at y0 (its bottom there, then raised above what is in the way: at most 4 steps), the
     * widest first (the lowest of equals, at the edge before moved along the line), then below the line from y1 (over the minimap), on each side, the preferred
     * side first; off the obstacles first, then on the screen only */
    function plansFor(m: LmTbMetrics, obs: LmTbBox[], r: LmTbBox, y0: number, y1: number, pref: boolean, vw: number, vh: number, s: number): LmTbPlan[] {
        var out: LmTbPlan[] = [];
        [true, false].forEach(function (avoid) {
            [pref, !pref].forEach(function (ltr) {
                var a = ltr ? r.left : r.right, ys = [y0];
                obs.forEach(function (o) { if (o.top - 2 < y0) ys.push(o.top - 2); });
                ys.sort(function (p, q) { return q - p; });
                /* at the minimap's edge (raised if need be), moved along the line only for more buttons per line */
                var best: LmTbPlan | null = null;
                [false, true].forEach(function (shift) {
                    for (var i = 0; i < ys.length && i < 5; i++) {
                        var p = fitBlock(m, obs, a, ltr, ys[i]!, false, avoid, shift, vw, vh, s);
                        if (p && (!best || p.c > best.c)) best = p;
                    }
                });
                if (best) out.push(best);
            });
            [pref, !pref].forEach(function (ltr) {
                var p = fitBlock(m, obs, ltr ? r.left : r.right, ltr, y1, true, avoid, true, vw, vh, s);
                if (p) out.push(p);
            });
        });
        return out;
    }
    /** a wrap to c buttons per line (an explicit width: a wrapping box would shrink to the minimap's) @param {HTMLElement} row */
    function wrapTo(row: HTMLElement, m: LmTbMetrics, c: number, s: number) {
        if (c >= m.n) return;
        var px = ((c * m.bw + (c - 1) * m.g + m.fw) / s + WRAP_SLACK).toFixed(2) + 'px';
        row.style.setProperty('width', px);
        row.style.setProperty('max-width', px);
        row.classList.add('lm-tb-fit');
    }
    /** how far a box is off the screen (0 when on it) */
    function offBy(q: LmTbBox | null, vw: number, vh: number): number {
        if (!q) return 0;
        return Math.max(0, FIT_MARGIN - 1 - q.left) + Math.max(0, q.right - vw + FIT_MARGIN - 1) + Math.max(0, FIT_MARGIN - 1 - q.top) + Math.max(0, q.bottom - vh + FIT_MARGIN - 1);
    }
    function fitToolbar() {
        var run = function () {
            if (fitTimer) { clearTimeout(fitTimer); fitTimer = 0; }
            if (typeof document === 'undefined' || typeof document.getElementById !== 'function' || typeof document.querySelectorAll !== 'function') return;
            var mm = document.getElementById('minimap-hud');
            var r = shownRect(mm);
            if (!mm || !r) return;
            var ow = mm.offsetWidth;
            var s = ow > 0 ? Math.round(r.width / ow * 100) / 100 : 1;
            if (!(s > 0.05) || !isFinite(s)) s = 1;
            if (mm.style.getPropertyValue('--lm-mm-s') !== String(s)) mm.style.setProperty('--lm-mm-s', String(s));
            var de = document.documentElement;
            var vw = window.innerWidth || (de && de.clientWidth) || 0, vh = window.innerHeight || (de && de.clientHeight) || 0;
            if (!vh) vh = Infinity;
            var pref = !!vw && r.left + r.width / 2 < vw / 2;
            var bar = document.getElementById('shortcuts-hud');
            var pip = document.getElementById('lm-pip-btn');
            if (pip && pip.parentNode !== mm) pip = null;
            var sub: HTMLElement | null = null;
            PANEL_NAMES.forEach(function (n) {
                if (window[PANELS[n].flag] === 'NO') sub = document.querySelector(PANELS[n].sel) as HTMLElement | null;
            });
            var mmEl = mm, rr = r;
            /* the natural place first: the label's line, every row on one line */
            function reset() {
                ['lm-tb-above', 'lm-tb-ltr', 'lm-tb-up'].forEach(function (c) { mmEl.classList.remove(c); });
                ['--lm-tb-lift', '--lm-tb-up', '--lm-tb-gx', '--lm-tb-sx'].forEach(function (k) { mmEl.style.removeProperty(k); });
                [bar, sub].forEach(function (row) {
                    if (!row) return;
                    row.classList.remove('lm-tb-fit');
                    row.style.removeProperty('max-width');
                    row.style.removeProperty('width');
                });
            }
            reset();
            var bq = shownRect(bar), pq = shownRect(pip), sq = shownRect(sub);
            var obs = obstacles(mm, r);
            /* (the button alone when the bar is hidden) */
            var bm = bar && bq ? metricsOf(bar, bq, s, pq) : pq ? { n: 1, bw: pq.width, bh: pq.height, g: s, fw: 0, fh: 0, ew: 0, eh: 0 } : null;
            var sm = sub && sq ? metricsOf(sub, sq, s, null) : null;
            /* MM-R02 / MM-R07: the bar and the button: their line where it has the room, else above the minimap at its edge
             * (raised above what is in the way, wrapped to the fewest lines the room allows), else over it below the line */
            var gq: LmTbBox[] = [];
            if (bq) gq.push(bq);
            if (pq) gq.push(pq);
            var line = gq.length ? boxOf(Math.min.apply(null, gq.map(function (q) { return q.left; })), Math.min.apply(null, gq.map(function (q) { return q.top; })), 0, 0) : null;
            if (line) line = boxOf(line.left, line.top, Math.max.apply(null, gq.map(function (q) { return q.right; })) - line.left, Math.max.apply(null, gq.map(function (q) { return q.bottom; })) - line.top);
            var lineFits = !!line && !offBy(line, vw, vh) && !obs.some(function (o) { return meets(o, line!); });
            var groups: Array<LmTbPlan | null> = [];
            if (!bm || !line || lineFits) groups.push(null);
            if (bm && line) groups = groups.concat(plansFor(bm, obs, r, r.top, line.bottom + 2 * s, pref, vw, vh, s));
            if (!groups.length) groups.push(null);
            /* the open row above them the same way (else below them, over the minimap) */
            var best: { off: number; apply: () => void } | null = null;
            for (var gi = 0; gi < groups.length && gi < 8; gi++) {
                var gp = groups[gi]!;
                var gBox: LmTbBox = gp ? gp.box : line || boxOf(r.left, r.top, r.width, 0);
                var sp: LmTbPlan | null = null;
                if (sm) {
                    /* (nor over the minimap's label band: the bar may be below it) */
                    var sobs = obs.concat([gBox], line && line.bottom > r.top ? [boxOf(r.left, r.top, r.width, line.bottom - r.top)] : []);
                    /* (below them: under the label's line too, never over the label) */
                    var sps = plansFor(sm, sobs, r, gBox.top - 2 * s, Math.max(gBox.bottom, line ? line.bottom : r.top) + 2 * s, gp ? gp.ltr : pref, vw, vh, s);
                    sp = sps.length ? sps[0]! : null;
                }
                var apply = (function (g: LmTbPlan | null, u: LmTbPlan | null, top: number) {
                    return function () {
                        reset();
                        if (g) {
                            mmEl.classList.add('lm-tb-above');
                            mmEl.style.setProperty('--lm-tb-lift', Math.round((rr.top - g.box.bottom) / s) + 'px');
                            if (g.dx) mmEl.style.setProperty('--lm-tb-gx', Math.round(g.dx / s) + 'px');
                            if (bar && bq && bm) wrapTo(bar, bm, g.c, s);
                        }
                        if (g ? g.ltr : u ? u.ltr : pref) mmEl.classList.add('lm-tb-ltr');
                        var b0 = u ? u.box.bottom : top - 2 * s;
                        if (u && sub && sm) wrapTo(sub, sm, u.c, s);
                        if (u && u.dx) mmEl.style.setProperty('--lm-tb-sx', Math.round(u.dx / s) + 'px');
                        mmEl.style.setProperty('--lm-tb-up', Math.round((rr.top - b0) / s - 2) + 'px');
                        mmEl.classList.add('lm-tb-up');
                    };
                })(gp, sp, gBox.top);
                apply();
                /* the boxes as drawn: every one on the screen, or the next arrangement */
                var off = offBy(shownRect(bar), vw, vh) + offBy(shownRect(pip), vw, vh) + offBy(shownRect(sub), vw, vh) + (sm && !sp ? 1 : 0);
                if (!best || off < best.off) best = { off: off, apply: apply };
                if (!off) break;
            }
            if (best && best.off && groups.length > 1) best.apply();
        };
        var app = window.application;
        if (app && typeof app._lmHudWithoutTilt === 'function') app._lmHudWithoutTilt(run);
        else run();
    }
    /* coalesced: a resize or a band change places them once */
    function fitToolbarSoon() {
        if (fitTimer || typeof window.setTimeout !== 'function') return;
        fitTimer = window.setTimeout(function () { fitTimer = 0; fitToolbar(); }, 60);
    }
    if (typeof window.addEventListener === 'function') window.addEventListener('resize', fitToolbarSoon);

    /* ---- namespace registration ---------------------------------------- */

    LM.ui.togglePanel = togglePanel;
    LM.ui.showPanel   = showPanel;
    LM.ui.hidePanel   = hidePanel;
    LM.ui.PANELS      = PANELS;
    /* the hides from code (Show Everything off, Show/hide HUD, minimap off: app-visibility.js) close the open row and the
     * Team Target actions alike (#257 TT-R22: the actions stayed open, hidden, with their dismissal bound) */
    LM.ui.closePanels = function () { closeAll(); closeTarget(); };
    LM.ui.fitToolbar  = fitToolbar;
    LM.ui.fitToolbarSoon = fitToolbarSoon;
    LM.ui.dismissSync = dismissSync;

    /* ---- backward-compat window globals -------------------------------- */

    /* The 4 toggle functions */
    if (typeof window.seticonfunction      !== 'function') window.seticonfunction      = function () { togglePanel('icon'); };
    if (typeof window.setmessagecomfunction !== 'function') window.setmessagecomfunction = function () { togglePanel('msgcom'); };
    if (typeof window.setytfunction        !== 'function') window.setytfunction        = function () { togglePanel('yt'); };
    if (typeof window.setscriptingfunction !== 'function') window.setscriptingfunction = function () { togglePanel('scripting'); };

    /* The 8 show/hide returns */
    if (typeof window.NoseticonReturn        !== 'function') window.NoseticonReturn        = function () { showPanel('icon');      return window.seticon = 'NO'; };
    if (typeof window.YesseticonReturn       !== 'function') window.YesseticonReturn       = function () { hidePanel('icon');      return window.seticon = 'YES'; };
    if (typeof window.NosetMsgComReturn      !== 'function') window.NosetMsgComReturn      = function () { showPanel('msgcom');    return window.setmessagecom = 'NO'; };
    if (typeof window.YessetMsgComReturn     !== 'function') window.YessetMsgComReturn     = function () { hidePanel('msgcom');    return window.setmessagecom = 'YES'; };
    if (typeof window.NosetytReturn          !== 'function') window.NosetytReturn          = function () { showPanel('yt');        return window.setyt = 'NO'; };
    if (typeof window.YessetytReturn         !== 'function') window.YessetytReturn         = function () { hidePanel('yt');        return window.setyt = 'YES'; };
    if (typeof window.NosetScriptingComReturn !== 'function') window.NosetScriptingComReturn = function () { showPanel('scripting'); return window.setscriptingcom = 'NO'; };
    if (typeof window.YessetScriptingComReturn !== 'function') window.YessetScriptingComReturn = function () { hidePanel('scripting'); return window.setscriptingcom = 'YES'; };
})();
