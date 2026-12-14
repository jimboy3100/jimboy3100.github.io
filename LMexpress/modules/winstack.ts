// @ts-check
/* Legend Mod window stacking: the window opened or touched last is in front.
 * Each module window has a fixed z-index tier (999990 standard, 999992 stacking windows, panels at
 * 100000-100005; the menu #overlays 100), so a window opened later could open behind one already
 * open (User Scripts, a menu page, behind another window).
 * While two or more of these windows are open, their z-index follows the order they were opened or
 * touched in: the last one gets the highest value among the open ones, each older one stays at most
 * at its own value and below the newer ones. Nothing goes above 999992, so the full-screen editors
 * (999993: HUD editor, Discover), the gamepad window, the toasts and the notification
 * bell stay above as before; with one window open every value is back to its own.
 * Windows: direct children of <body> that are or hold a .lm-modal-container, z-index up to 999992.
 * The menu takes part only when a page of it is opened from outside it (LMWinStack.front from the
 * script API LMPlugins.open). It keeps its own value (the Hotkeys window, colour
 * pickers and tooltips stay above it): the older windows go just under it until it closes or
 * another window is opened or touched, or Esc is pressed in the menu, then everything is as usual
 * again. Opened from the menu's own tabs, Esc or menu button, the menu stays under the windows.
 * A window's backdrop of its own (an empty full-screen element just before it, taking taps, under
 * it) moves with it. A z-index a window's module sets while it is stacked becomes its own value.
 * Nothing runs per frame: a MutationObserver on <body>'s children and the windows' attributes,
 * pointerdown and focusin listeners, and one Esc keydown listener. */
(function () {
    'use strict';
    var W = window, D = W.document;
    if (W._lmWinStackLoaded) return;
    W._lmWinStackLoaded = true;

    var MAX = 999992;

    /** @typedef {{ base: number, menu: boolean, vis: boolean }} WsState  a tracked window: its own z-index, the menu, shown */
    /** @typedef {{ v: string, p: string, set?: string }} WsZ  its own inline z-index (value, priority) and the one set here */
    /** @typedef {HTMLElement & { _lmWs?: WsState | null, _lmWsZ?: WsZ | null, _lmWsBd?: WsEl | null, _lmEsc?: unknown, _lmEscTop?: unknown }} WsEl
     *  a window root (_lmEsc / _lmEscTop: set by the windows' modules) */

    /* z-index per window from their own values, oldest first: the newest gets the highest of them
     * (keepTop: its own, for the menu), each older one at most its own value and below the next
     * newer one */
    /** @param {number[]} bases @param {boolean} keepTop @returns {number[]} */
    type WsState = { base: number, menu: boolean, vis: boolean };
    type WsZ = { v: string, p: string, set?: string };
    type WsEl = HTMLElement & { _lmWs?: WsState | null, _lmWsZ?: WsZ | null, _lmWsBd?: WsEl | null, _lmEsc?: unknown, _lmEscTop?: unknown };
    function order(bases: number[], keepTop: boolean): number[] {
        var n = bases.length, out = new Array(n);
        if (!n) return out;
        out[n - 1] = keepTop ? bases[n - 1] : Math.min(MAX, Math.max.apply(null, bases));
        for (var i = n - 2; i >= 0; i--) out[i] = Math.max(1, Math.min(bases[i], out[i + 1] - 1));
        return out;
    }

    /** @type {WsEl[]} */
    var stack: WsEl[] = [];     /* tracked windows, oldest first */
    /** @type {MutationObserver | null} */
    var mo: MutationObserver | null = null;

    /** @param {WsEl | null} el @returns {WsEl | null} */
    function rootOf(el: WsEl | null): WsEl | null {
        var b = D.body;
        while (el && el.parentElement && el.parentElement !== b) el = el.parentElement;
        return el && el.parentElement === b ? el : null;
    }
    /** @param {Element} el */
    function baseZ(el: Element) {
        var z = parseInt(W.getComputedStyle(el).zIndex, 10);
        return isNaN(z) ? 0 : z;
    }
    /* a module window (not the menu, not the toasts, not a full-screen editor) */
    /** @param {WsEl | null} el */
    function eligible(el: WsEl | null) {
        if (!el || el.nodeType !== 1 || el.parentElement !== D.body || el.id === 'overlays') return false;
        if (!(el.classList.contains('lm-modal-container') || el.querySelector('.lm-modal-container'))) return false;
        var cs = W.getComputedStyle(el), z = parseInt(cs.zIndex, 10);
        return (cs.position === 'fixed' || cs.position === 'absolute') && z >= 1 && z <= MAX;
    }
    /** @param {WsEl} el */
    function visible(el: WsEl) {
        if (!el.isConnected) return false;
        var cs = W.getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
    }
    /* an empty full-screen element right before the window that takes taps and lies under it: its
     * backdrop (a layer above the window or one taps go through is something else, e.g. an effect) */
    /** @param {WsEl} el a tracked window @returns {WsEl | null} */
    function backdropOf(el: WsEl): WsEl | null {
        var p = /** @type {WsEl | null} */ ((el.previousElementSibling) as WsEl | null);
        if (!p || p.children.length) return null;
        var cs = W.getComputedStyle(p);
        if (cs.position !== 'fixed' || cs.pointerEvents === 'none' || baseZ(p) > /** @type {WsState} */ ((el._lmWs) as WsState).base) return null;
        var r = p.getBoundingClientRect();
        return r.width >= W.innerWidth - 2 && r.height >= W.innerHeight - 2 ? p : null;
    }
    /* the z-index on the element is still the one set here (not one its module set since) */
    /** @param {WsEl} el */
    function ours(el: WsEl) {
        var o = el._lmWsZ;
        return !!o && el.style.getPropertyValue('z-index') === o.set && el.style.getPropertyPriority('z-index') === 'important';
    }
    /** @param {WsEl | null} el @param {number} z */
    function setZ(el: WsEl | null, z: number) {
        if (!el) return;
        /* the element's own value, read again when its module changed it meanwhile */
        if (!el._lmWsZ || !ours(el)) el._lmWsZ = { v: el.style.getPropertyValue('z-index'), p: el.style.getPropertyPriority('z-index') };
        el._lmWsZ.set = String(z);
        if (el.style.getPropertyValue('z-index') !== String(z) || el.style.getPropertyPriority('z-index') !== 'important') el.style.setProperty('z-index', String(z), 'important');
    }
    /** @param {WsEl | null | undefined} el */
    function restoreZ(el: WsEl | null | undefined) {
        if (!el || !el._lmWsZ) return;
        var mine = ours(el), o = el._lmWsZ;
        el._lmWsZ = null;
        /* a value its module set meanwhile stays */
        if (!mine) return;
        if (o.v) el.style.setProperty('z-index', o.v, o.p); else el.style.removeProperty('z-index');
    }
    /** @param {WsEl} el */
    function untrack(el: WsEl) {
        var i = stack.indexOf(el);
        if (i >= 0) stack.splice(i, 1);
        restoreZ(el);
        if (el._lmWsBd) { restoreZ(el._lmWsBd); el._lmWsBd = null; }
        el._lmWs = null;
    }
    /** @param {WsEl} el @param {boolean} menu */
    function track(el: WsEl, menu: boolean) {
        if (!el._lmWs) {
            /* its own value, read before anything is changed */
            el._lmWs = { base: baseZ(el), menu: !!menu, vis: true };
            if (mo) try { mo.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] }); } catch (e) { }
        }
        var i = stack.indexOf(el);
        if (i >= 0) stack.splice(i, 1);
        stack.push(el);
    }
    function restack() {
        /** @type {WsEl[]} */
        var vis: WsEl[] = [];
        stack.slice().forEach(function (el) {
            if (!el.isConnected) { untrack(el); return; }
            var v = visible(el);
            /** @type {WsState} */ ((el._lmWs) as WsState).vis = v;
            /* the menu leaves the stack when it closes */
            if (!v && /** @type {WsState} */ ((el._lmWs) as WsState).menu) { untrack(el); return; }
            if (v) vis.push(el);
            else { restoreZ(el); if (el._lmWsBd) restoreZ(el._lmWsBd); }
        });
        /* the menu stays in front only until another window opens or is touched: then the windows
         * are above it again as usual */
        for (var i = vis.length - 2; i >= 0; i--) if (/** @type {WsState} */ ((vis[i]._lmWs) as WsState).menu) { untrack(vis[i]); vis.splice(i, 1); }
        if (vis.length < 2) {
            vis.forEach(function (el) { restoreZ(el); if (el._lmWsBd) restoreZ(el._lmWsBd); });
            return;
        }
        var menu = /** @type {WsState} */ ((vis[vis.length - 1]._lmWs) as WsState).menu;
        var z = order(vis.map(function (el) { return /** @type {WsState} */ ((el._lmWs) as WsState).base; }), menu);
        vis.forEach(function (el, i) {
            if (/** @type {WsState} */ ((el._lmWs) as WsState).menu) return;
            setZ(el, z[i]);
            /* its backdrop stays just under it (it would cover the window once the window goes lower) */
            var bd = el._lmWsBd || backdropOf(el);
            if (!bd) return;
            restoreZ(bd);
            if (baseZ(bd) >= z[i]) { el._lmWsBd = bd; setZ(bd, z[i]); } else el._lmWsBd = null;
        });
    }
    /* brings a window (or the menu, #overlays) to the front of the open windows */
    /** @param {WsEl | null} el */
    function front(el: WsEl | null) {
        var r = el && el.id === 'overlays' ? el : rootOf(el);
        if (!r) return;
        if (r.id === 'overlays') { if (!r._lmWs && !visible(r)) return; track(r, true); }
        else if (r._lmWs || eligible(r)) track(r, false);
        else return;
        restack();
    }

    /** @param {MutationRecord[]} list */
    function onMutations(list: MutationRecord[]) {
        var raise = /** @type {WsEl[]} */ (([]) as WsEl[]), changed = false;
        list.forEach(function (m) {
            if (m.type === 'childList') {
                Array.prototype.forEach.call(m.addedNodes, function (n) { if (eligible(n)) raise.push(n); });
                Array.prototype.forEach.call(m.removedNodes, function (n: WsEl) { if (n._lmWs) { untrack(n); changed = true; } });
            } else if (/** @type {WsEl} */ ((m.target) as WsEl)._lmWs) {
                var el = /** @type {WsEl} */ ((m.target) as WsEl), was = /** @type {WsState} */ ((el._lmWs) as WsState).vis, now = visible(el);
                /* its module set another z-index: that is its own value from now on */
                if (el._lmWsZ ? !ours(el) : !/** @type {WsState} */ ((el._lmWs) as WsState).menu && baseZ(el) !== /** @type {WsState} */ ((el._lmWs) as WsState).base) {
                    el._lmWsZ = null;
                    /** @type {WsState} */ ((el._lmWs) as WsState).base = baseZ(el);
                    changed = true;
                }
                /* shown again: opened last; hidden: the others may go back to their own values */
                if (now && !was) raise.push(el);
                else if (!now && was) changed = true;
            }
        });
        raise.forEach(function (el) { if (el.isConnected) track(el, el._lmWs ? el._lmWs.menu : false); });
        if (raise.length || changed) restack();
    }

    function init() {
        if (!D.body) return false;
        if (W.MutationObserver) {
            mo = new MutationObserver(onMutations);
            mo.observe(D.body, { childList: true });
        }
        /* a touch or click on a window, or the keyboard focus moving into one (Tab), brings it to
         * the front */
        /** @type {(e: Event) => void} */
        var touched: (e: Event) => void = function (e) {
            var r = rootOf(/** @type {WsEl | null} */ ((e.target) as WsEl | null));
            if (r && (r._lmWs || eligible(r)) && stack[stack.length - 1] !== r) front(r);
        };
        D.addEventListener('pointerdown', touched, true);
        D.addEventListener('focusin', touched, true);
        /* Esc while a menu page is in front of windows (opened over them from
         * a hotkey): the windows come back in front, instead of one of them closing unseen under the
         * menu (their own Esc handlers on window are added when they open, after this one). Only
         * for a key in the menu or on the page: not while typing in a field (a search box clears),
         * nor with anything above the windows open (HUD editor, gamepad window), whose Esc is
         * their own (the Hotkeys window is the menu's Hotkeys tab now, #197). */
        W.addEventListener('keydown', function (e) {
            /* the Escape default without a modifier (as before); a bound combination (#233 DLM-R04) as it is */
            var m = closeMatch(e);
            if (!m || (m === 1 && (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey))) return;
            /* t: any, the target may be the window or missing (not a Node): checked below */
            var top = stack[stack.length - 1], t = /** @type {EventTarget & {tagName?: string, isContentEditable?: boolean, nodeType?: number}} */ ((e.target || {}) as EventTarget & {tagName?: string, isContentEditable?: boolean, nodeType?: number});
            if (!top || !/** @type {WsState} */ ((top._lmWs) as WsState).menu || !visible(top)) return;
            if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) return;
            /* a target that is not a Node (window, from window.dispatchEvent, or none) is left to the
             * other Esc handlers: contains() throws on it */
            if (t !== D.body && t !== D.documentElement && t !== D && !(t.nodeType && top.contains(t as Node))) return;
            if (!stack.some(function (el) { return !/** @type {WsState} */ ((el._lmWs) as WsState).menu && el.isConnected && visible(el); })) return;
            for (var c = D.body.children, i = 0; i < c.length; i++) {
                var o = /** @type {WsEl} */ ((c[i]) as WsEl);
                if (o === top || o._lmWs) continue;
                var cs = W.getComputedStyle(o), z = parseInt(cs.zIndex, 10);
                if (z > MAX && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.pointerEvents !== 'none' && o.getClientRects().length) return;
            }
            e.preventDefault();
            e.stopImmediatePropagation();
            untrack(top);
            restack();
        }, true);
        /* windows already there when this loads, in the order they were added: the hidden ones too,
         * so their attributes are observed and showing one later brings it to the front, as for a
         * window added hidden after this (#146 B58); restack records which are shown */
        Array.prototype.forEach.call(D.body.children, function (el) { if (eligible(el)) track(el, false); });
        if (stack.length) restack();
        return true;
    }
    if (!init()) D.addEventListener('DOMContentLoaded', init);

    /* Windows that close on Esc (their root has _lmEsc) each listen on window, oldest first, so
     * with two of them open one Esc closed both, or only the one underneath. A window asks here
     * whether the Esc (e) is its own: yes when no newer open window that closes on Esc is in front
     * of it (or it is not tracked here), and only one window takes the same key press. */
    /* An .lm-modal-overlay closes on Esc too: modal-chrome.js closes every one of them, also those built
     * without its createModalOverlay (Leaderboards, the weekly results, shop-modal-factory.js), which
     * carry no _lmEsc: with such an overlay in front, Esc closed a window hidden under it instead. */
    /** @param {WsEl} el */
    function escOverlay(el: WsEl) { return !!el.classList && el.classList.contains('lm-modal-overlay'); }
    /** @param {WsEl} el */
    function closesOnEsc(el: WsEl) { return !!el._lmEsc || escOverlay(el); }
    /* above the windows' tier: its flag, or such an overlay with a z-index over it (createModalOverlay
     * sets _lmEscTop from the same limit) */
    /** @param {WsEl} el */
    function escAbove(el: WsEl) { return !!el._lmEscTop || (escOverlay(el) && baseZ(el) > MAX); }
    /** @param {HTMLElement | null} el its window @param {Event & { _lmEscTaken?: boolean }} [e] the Esc keydown @returns {boolean} */
    function escFor(el: HTMLElement | null, e?: Event & { _lmEscTaken?: boolean }): boolean {
        if (e && e._lmEscTaken) return false;
        var r = rootOf(el), mine = true, seenR = false;
        /* a full-screen window above all of these (Discover: root._lmEscTop) that is open takes the Esc
         * first: a window opened under it is hidden there, and that Esc closed the hidden one. Between
         * two of that layer (a store modal's detail over it) only the one in front does: a higher
         * z-index, or the same one later in the page; before, Esc closed neither */
        var kids = /** @type {ArrayLike<WsEl>} */ ((D.body ? D.body.children : []) as ArrayLike<WsEl>);
        for (var k = 0; k < kids.length; k++) {
            var top = kids[k];
            if (top === r) { seenR = true; continue; }
            if (!escAbove(top) || !visible(top)) continue;
            if (r && escAbove(r) && (baseZ(top) < baseZ(r) || (!seenR && baseZ(top) === baseZ(r)))) continue;
            return false;
        }
        if (r && r._lmWs) {
            for (var i = stack.length - 1; i >= 0; i--) {
                var o = stack[i];
                if (o === r) break;
                if (closesOnEsc(o) && o.isConnected && visible(o)) { mine = false; break; }
            }
        } else if (r) {
            /* #218: a window this stack does not track (Mod Info: a Bootstrap modal at z-index 1040) is behind every
             * tracked one with a higher z-index: such a window that closes on Esc takes it first (the Esc closed Mod
             * Info under a Small Tools window, which stayed open) */
            var rz = baseZ(r);
            for (var j = stack.length - 1; j >= 0; j--) {
                var t = stack[j];
                if (closesOnEsc(t) && t.isConnected && visible(t) && baseZ(t) > rz) { mine = false; break; }
            }
        }
        /* #233: a window this stack does not track that closes on the key (its root has _lmEsc: Mod Info, Nick
         * characters) is in front of one with a lower z-index: User Scripts in the menu (#overlays, 100) closed
         * under Mod Info (1040) */
        if (mine && r) {
            var rz2 = baseZ(r);
            for (var u = 0; u < kids.length; u++) {
                var o2 = kids[u];
                if (o2 === r || o2._lmWs || !o2._lmEsc || !visible(o2)) continue;
                if (baseZ(o2) > rz2) { mine = false; break; }
            }
        }
        if (mine && e) e._lmEscTaken = true;
        return mine;
    }

    /* #233: the key that closes the window in front is the "Close window" command of the Hotkeys window
     * (hotkeysCommand 'hk-closeWindow', Escape by default): every window that closed on a hard-coded Escape
     * asks closeKey instead, so a rebound key closes them all and Escape no longer does (unbound: no key
     * does). Each window keeps its own close function, escFor still picks the one in front.
     * - Escape while the command has it: true, as the old test (each window keeps its own modifier and
     *   field rules), so the default behaves exactly as before.
     * - another key: true only outside a text field (a letter typed in a field closed nothing before).
     * - no Hotkeys window on the page, or its keys not loaded yet: Escape, as before.
     * - a press the command sends for a mouse or gamepad button (closePress): true.
     * - the auto-repeat of a held key: false (one window per press).
     * - #233 DLM-R04: plainEsc (the windows whose old Escape test refused Ctrl, Alt and Meta: User Scripts, Mod
     *   Info, Nick characters, Director, Practice, Theme Workshop, the menu-front Esc here): that rule is the
     *   Escape default's only; a combination the player bound (ALT+X, CTRL+ESC) is the command's key and closes
     *   them as it closes every other window. Another modifier combination is not the binding: false.
     * - Tab, Enter or Space bound to it: not on a focused control (a button, a link, a focusable element), so
     *   the keyboard still moves and presses inside a window (its focus trap); on the page they close. */
    var CLOSE_CMD = 'hk-closeWindow';
    /** @param {Event | null | undefined} e a keydown (or a jQuery event: which) @returns {number} 0: not the
     *  close key; 1: the Escape default (the window's own modifier rule applies); 2: the bound key itself */
    function closeMatch(e: (Event & { key?: string, keyCode?: number, which?: number, _lmCloseCmd?: boolean }) | null | undefined): number {
        if (!e) return 0;
        if (e._lmCloseCmd) return 2;
        /* a held key's auto-repeat is the same press: it closed the next window, and the next, while held */
        if ((e as KeyboardEvent).repeat) return 0;
        var esc =e.key === 'Escape' || e.key === 'Esc' || e.keyCode === 27 || e.which === 27;
        var hk = W.hotkeys, hs = W.hotkeysSetup, cmds = W.hotkeysCommand;
        if (!hk || typeof hk !== 'object' || !hs || typeof hs.getPressedKey !== 'function' || hs._lmHotkeysLoadPending || !cmds || !cmds[CLOSE_CMD]) return esc ? 1 : 0;
        var name = '', ke = e as KeyboardEvent;
        var named = function () {
            try { name = hs.getPressedKey(ke); } catch (eKey) { }
            return !!name && name !== 'spec-messageKey' && name !== 'spec-freeSpectate' && Object.prototype.hasOwnProperty.call(hk, name) && hk[name] === CLOSE_CMD;
        };
        if (esc && hk['ESC'] === CLOSE_CMD) return ke.ctrlKey || ke.altKey || ke.metaKey ? (named() && name !== 'ESC' ? 2 : 1) : 1;
        var t = /** @type {{ tagName?: string, isContentEditable?: boolean, tabIndex?: number }} */ ((e.target || {}) as { tagName?: string, isContentEditable?: boolean, tabIndex?: number });
        if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) return 0;
        if (!named()) return 0;
        if ((name === 'TAB' || name === 'ENTER' || name === 'SPACE') && (t as unknown) !== D.body && (t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'SUMMARY' || (typeof t.tabIndex === 'number' && t.tabIndex >= 0))) return 0;
        return 2;
    }
    /** @param {Event | null | undefined} e @param {boolean} [plainEsc] the Escape default only without Ctrl, Alt, Meta */
    function closeKey(e: (Event & { key?: string, keyCode?: number, which?: number, _lmCloseCmd?: boolean }) | null | undefined, plainEsc?: boolean): boolean {
        var m = closeMatch(e);
        if (m !== 1 || !plainEsc) return m > 0;
        var ke = e as KeyboardEvent;
        return !(ke.ctrlKey || ke.altKey || ke.metaKey);
    }
    /* the command run by a mouse or gamepad button (no key press for the windows to read): one press of
     * the close key for them, at the focused element (or the page when that is a text field, whose own
     * rules would keep it) */
    function closePress() {
        var at = /** @type {HTMLElement | null} */ ((D.activeElement) as HTMLElement | null);
        if (!at || at.tagName === 'INPUT' || at.tagName === 'TEXTAREA' || at.tagName === 'SELECT' || at.isContentEditable) at = D.body;
        if (!at || typeof W.KeyboardEvent !== 'function') return;
        var ev = new W.KeyboardEvent('keydown', { bubbles: true, cancelable: true }) as KeyboardEvent & { _lmCloseCmd?: boolean };
        ev._lmCloseCmd = true;
        at.dispatchEvent(ev);
    }

    W.LMWinStack = { front: front, escFor: escFor, closeKey: closeKey, closePress: closePress, _core: { order: order }, _stack: function () { return stack.slice(); } };
})();
