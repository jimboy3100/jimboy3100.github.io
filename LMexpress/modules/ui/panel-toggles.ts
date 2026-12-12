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
 * Exposes on LM.ui:  togglePanel(name), showPanel(name), hidePanel(name), closePanels(), fitToolbar(), fitToolbarSoon()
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
     * press (another pointerdown: a second finger, the next click) is never swallowed. */
    var SWALLOW_MS = 500, TAIL_MS = 300;
    var INSIDE = '#minimap-hud > .lm-shortcut-row, #lm-mini-panel, #lm-pip-btn';
    var dismissBound = false, swallowUntil = 0, unbindTimer = 0, eventsBound = false;
    /** the pointer of the press on the game that closed the row while it is held, null otherwise */
    var pressId: number | null = null;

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
    /** @param {Event} e */
    function onPointer(e: Event) {
        var t = asEl(e.target), ty = e.type;
        var pid = typeof (e as PointerEvent).pointerId === 'number' ? (e as PointerEvent).pointerId : null;
        if (ty === 'pointerup' || ty === 'pointercancel') {
            /* the closing press ends: its click / contextmenu may follow shortly */
            if (pressId !== null && pid === pressId) {
                pressId = null;
                swallowUntil = Math.max(swallowUntil, Date.now() + TAIL_MS);
                scheduleUnbind();
            }
            return;
        }
        if (!openName()) {
            /* the closing press's own mousedown / touchstart / click / contextmenu; a new press
             * (pointerdown) or its click / contextmenu ends that */
            if (ty === 'pointerdown') { swallowUntil = 0; pressId = null; scheduleUnbind(); }
            else if ((pressId !== null || Date.now() < swallowUntil) && gameSurface(t)) {
                swallow(e);
                if ((ty === 'click' || ty === 'contextmenu') && pressId === null) swallowUntil = 0;
            }
            return;
        }
        if (ty === 'click' || ty === 'contextmenu' || (t && t.closest(INSIDE))) return;
        var surface = gameSurface(t);
        if (surface) {
            swallowUntil = Date.now() + SWALLOW_MS;
            if (ty === 'pointerdown' && pid !== null) pressId = pid;
        }
        closeAll();
        if (surface) swallow(e);
    }
    /** @param {KeyboardEvent} e */
    function onKey(e: KeyboardEvent) {
        if (!(e.key === 'Escape' || e.keyCode === 27)) return;
        var name = openName();
        if (!name) return;
        var t = asEl(e.target);
        if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || (t as HTMLElement).isContentEditable)) return;
        /* the Mini Scripts panel is closed first (its own Escape), then its row */
        if (name === 'scripting' && LM.ui && LM.ui.miniScripts && LM.ui.miniScripts.current()) return;
        var row = document.querySelector(PANELS[name].sel) as HTMLElement | null;
        var ws = window.LMWinStack;
        if (ws && typeof ws.escFor === 'function' && !ws.escFor(row, e)) return;
        /* the menu takes its own Escape */
        var ov = document.getElementById('overlays');
        if (ov && ov.getClientRects().length) return;
        swallow(e);
        closeAll();
    }
    function onModeChange() { if (openName()) closeAll(); }
    var TYPES = ['pointerdown', 'mousedown', 'touchstart', 'click', 'contextmenu', 'pointerup', 'pointercancel'];
    function bindDismiss() {
        if (unbindTimer) { clearTimeout(unbindTimer); unbindTimer = 0; }
        if (typeof window.addEventListener !== 'function' || typeof document === 'undefined') return;
        if (!dismissBound) {
            dismissBound = true;
            TYPES.forEach(function (ty) { window.addEventListener(ty, onPointer, { capture: true, passive: false }); });
            window.addEventListener('keydown', onKey, true);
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
        if (!dismissBound || openName() || pressId !== null) return;
        dismissBound = false;
        TYPES.forEach(function (ty) { window.removeEventListener(ty, onPointer, true); });
        window.removeEventListener('keydown', onKey, true);
    }
    /* after the last row closes: at once, or when the swallow window of an outside close ends */
    function scheduleUnbind() {
        if (!dismissBound || openName() || pressId !== null) return;
        if (unbindTimer) clearTimeout(unbindTimer);
        var wait = Math.max(0, swallowUntil - Date.now());
        if (!wait) { unbindDismiss(); return; }
        unbindTimer = window.setTimeout(function () { unbindTimer = 0; unbindDismiss(); }, wait + 20);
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
     * change of the label's band and in the phone's layout pass: never per frame; a fixed few measurements. */
    var FIT_MARGIN = 4;
    var OBSTACLES = '#leaderboard-hud, #top5-hud, #stats-hud, #time-hud, #target-panel-hud';
    var fitTimer = 0;
    type LmTbBox = { left: number; right: number; top: number; bottom: number; width: number; height: number };
    /** @param {Element | null} el */
    function shownRect(el: Element | null): LmTbBox | null {
        if (!el || typeof el.getBoundingClientRect !== 'function') return null;
        var q = el.getBoundingClientRect();
        return q.width >= 1 && q.height >= 1 ? q : null;
    }
    /** the HUD boxes and the phone's controls shown outside the minimap, entirely on one side of it */
    function obstacles(mm: Element, r: LmTbBox, ltr: boolean): LmTbBox[] {
        var out: LmTbBox[] = [], els: Element[] = [];
        document.querySelectorAll(OBSTACLES).forEach(function (el) { els.push(el); });
        var host = window._lmMobileHost;
        var c: Record<string, Element | null | undefined> = host && typeof host.controls === 'function' ? host.controls() as Record<string, Element | null | undefined> : {};
        for (var k in c) { var el = c[k]; if (el) els.push(el); }
        els.forEach(function (el) {
            if (mm.contains(el)) return;
            var q = shownRect(el);
            if (q && (ltr ? q.left >= r.right - 1 : q.right <= r.left + 1)) out.push(q);
        });
        return out;
    }
    /** the room from the anchor a (the minimap's edge) to the screen's edge or the nearest obstacle on the band */
    function roomAt(obs: LmTbBox[], top: number, bottom: number, a: number, ltr: boolean, vw: number): number {
        var lim = ltr ? vw - FIT_MARGIN : FIT_MARGIN;
        obs.forEach(function (o) {
            if (o.bottom <= top || o.top >= bottom) return;
            lim = ltr ? Math.min(lim, o.left - 2) : Math.max(lim, o.right + 2);
        });
        return ltr ? lim - a : a - lim;
    }
    /** a row w x h (screen px) whose bottom starts at b0: there, or raised above what is in its way (at most 4 steps,
     * never off the top), or wrapped at b0 to the room there */
    function placeRow(obs: LmTbBox[], w: number, h: number, b0: number, a: number, ltr: boolean, vw: number): { b: number; room: number; wrap: boolean } {
        var b = b0;
        for (var i = 0; i < 4; i++) {
            if (roomAt(obs, b - h, b, a, ltr, vw) >= w - 0.5) return { b: b, room: Infinity, wrap: false };
            var up = Infinity;
            obs.forEach(function (o) {
                if (o.bottom <= b - h || o.top >= b) return;
                if (ltr ? o.left - 2 < a + w : o.right + 2 > a - w) up = Math.min(up, o.top - 2);
            });
            if (!(up < Infinity) || up - h < FIT_MARGIN) break;
            b = up;
        }
        return { b: b0, room: roomAt(obs, b0 - h, b0, a, ltr, vw), wrap: true };
    }
    /** @param {HTMLElement} row @param {number} px */
    function wrapTo(row: HTMLElement, px: number) {
        row.style.setProperty('max-width', px + 'px');
        row.classList.add('lm-tb-fit');
    }
    function fitToolbar() {
        if (fitTimer) { clearTimeout(fitTimer); fitTimer = 0; }
        if (typeof document === 'undefined' || typeof document.getElementById !== 'function' || typeof document.querySelectorAll !== 'function') return;
        var mm = document.getElementById('minimap-hud');
        var r = shownRect(mm);
        if (!mm || !r) return;
        var ow = mm.offsetWidth;
        var s = ow > 0 ? Math.round(r.width / ow * 100) / 100 : 1;
        if (!(s > 0.05) || !isFinite(s)) s = 1;
        if (mm.style.getPropertyValue('--lm-mm-s') !== String(s)) mm.style.setProperty('--lm-mm-s', String(s));
        var vw = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 0;
        var ltr = !!vw && r.left + r.width / 2 < vw / 2;
        var bar = document.getElementById('shortcuts-hud');
        var pip = document.getElementById('lm-pip-btn');
        if (pip && pip.parentNode !== mm) pip = null;
        /* the natural place first: the label's line */
        ['lm-tb-above', 'lm-tb-ltr', 'lm-tb-up'].forEach(function (c) { mm!.classList.remove(c); });
        mm.style.removeProperty('--lm-tb-lift');
        mm.style.removeProperty('--lm-tb-up');
        var rows: HTMLElement[] = [];
        if (bar) rows.push(bar);
        PANEL_NAMES.forEach(function (n) {
            if (window[PANELS[n].flag] !== 'NO') return;
            var row = document.querySelector(PANELS[n].sel) as HTMLElement | null;
            if (row) rows.push(row);
        });
        rows.forEach(function (row) { row.classList.remove('lm-tb-fit'); row.style.removeProperty('max-width'); });
        var bq = shownRect(bar), pq = shownRect(pip);
        var top = r.top, below = r.top;
        if (bq) {
            var lineTop = pq ? Math.min(bq.top, pq.top) : bq.top;
            var leftObs = obstacles(mm, r, false);
            /* (the room from 0 is minus the left limit: the screen's edge or a control on the line) */
            if (bq.left < -roomAt(leftObs, lineTop, bq.bottom, 0, false, vw) - 0.5) {
                /* no room on the line: above the minimap, at its side's edge */
                var obs = ltr ? obstacles(mm, r, true) : leftObs;
                var pw = pq ? pq.width + s : 0, w = bq.width + pw, h = Math.max(bq.height, pq ? pq.height : 0);
                var a = ltr ? r.left : r.right;
                var p = placeRow(obs, w, h, r.top, a, ltr, vw);
                /* no room above it either (a big minimap near the screen's top: an enlarged one on a landscape
                 * phone): just below the label's line, over the minimap */
                if (p.b - h < FIT_MARGIN) {
                    var bIn = bq.bottom + 2 * s + h, roomIn = roomAt(obs, bIn - h, bIn, a, ltr, vw);
                    p = { b: bIn, room: roomIn, wrap: roomIn < w - 0.5 };
                }
                mm.classList.add('lm-tb-above');
                if (ltr) mm.classList.add('lm-tb-ltr');
                mm.style.setProperty('--lm-tb-lift', Math.round((r.top - p.b) / s) + 'px');
                if (p.wrap && bar) {
                    var one = bar.firstElementChild ? shownRect(bar.firstElementChild) : null;
                    wrapTo(bar, Math.max(one ? Math.ceil(one.width / s) : 0, Math.floor((p.room - pw) / s)));
                }
                bq = shownRect(bar); pq = shownRect(pip);
            }
            if (bq) { top = pq ? Math.min(bq.top, pq.top) : bq.top; below = pq ? Math.max(bq.bottom, pq.bottom) : bq.bottom; }
        }
        /* the open row above them */
        var sub = rows.length && rows[rows.length - 1] !== bar ? rows[rows.length - 1]! : null;
        var sq = shownRect(sub);
        var b0 = top - 2 * s;
        if (sub && sq) {
            if (ltr) mm.classList.add('lm-tb-ltr');
            sq = shownRect(sub) || sq;
            var sobs = obstacles(mm, r, ltr);
            var ps = placeRow(sobs, sq.width, sq.height, b0, ltr ? r.left : r.right, ltr, vw);
            b0 = ps.b;
            /* no room above them (a big minimap near the screen's top: an enlarged one on a landscape phone): the
             * row opens below them, over the minimap, while it is open */
            if (b0 - sq.height < FIT_MARGIN) b0 = below + 2 * s + sq.height;
            else if (ps.wrap) {
                var one2 = sub.firstElementChild ? shownRect(sub.firstElementChild) : null;
                wrapTo(sub, Math.max(one2 ? Math.ceil(one2.width / s) : 0, Math.floor(ps.room / s)));
            }
        }
        mm.style.setProperty('--lm-tb-up', Math.round((r.top - b0) / s - 2) + 'px');
        mm.classList.add('lm-tb-up');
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
    LM.ui.closePanels = closeAll;
    LM.ui.fitToolbar  = fitToolbar;
    LM.ui.fitToolbarSoon = fitToolbarSoon;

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
