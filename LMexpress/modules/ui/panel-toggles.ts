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
 * Exposes on LM.ui:  togglePanel(name), showPanel(name), hidePanel(name), closePanels()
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
     * never splits, feeds or moves; that press's mousedown / touchstart / click too (within SWALLOW_MS). */
    var SWALLOW_MS = 500;
    var INSIDE = '#minimap-hud > .lm-shortcut-row, #lm-mini-panel, #lm-pip-btn';
    var dismissBound = false, swallowUntil = 0, unbindTimer = 0, eventsBound = false;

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
        var t = asEl(e.target);
        if (!openName()) {
            /* the closing press's own mousedown / touchstart / click; a new press (pointerdown) or its
             * click ends that */
            if (e.type === 'pointerdown') swallowUntil = 0;
            else if (Date.now() < swallowUntil && gameSurface(t)) {
                swallow(e);
                if (e.type === 'click') swallowUntil = 0;
            }
            return;
        }
        if (e.type === 'click' || (t && t.closest(INSIDE))) return;
        var surface = gameSurface(t);
        if (surface) swallowUntil = Date.now() + SWALLOW_MS;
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
    var TYPES = ['pointerdown', 'mousedown', 'touchstart', 'click'];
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
        if (!dismissBound || openName()) return;
        dismissBound = false;
        TYPES.forEach(function (ty) { window.removeEventListener(ty, onPointer, true); });
        window.removeEventListener('keydown', onKey, true);
    }
    /* after the last row closes: at once, or when the swallow window of an outside close ends */
    function scheduleUnbind() {
        if (!dismissBound || openName()) return;
        if (unbindTimer) clearTimeout(unbindTimer);
        var wait = Math.max(0, swallowUntil - Date.now());
        if (!wait) { unbindDismiss(); return; }
        unbindTimer = window.setTimeout(function () { unbindTimer = 0; unbindDismiss(); }, wait + 20);
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.ui.togglePanel = togglePanel;
    LM.ui.showPanel   = showPanel;
    LM.ui.hidePanel   = hidePanel;
    LM.ui.PANELS      = PANELS;
    LM.ui.closePanels = closeAll;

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
