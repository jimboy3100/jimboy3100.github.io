declare var module: { exports: unknown } | undefined;
// @ts-check
/* Legend Mod Lab: experimental features with a switch each, shown in the User Scripts window
 * (plugins.js: next to the plugin that added one, the others under "Experiments"; its hotkey,
 * and the Tools tab button open it).
 *
 * Every experiment is off until the player turns it on. The switches are kept in their own
 * localStorage key 'lmLab' ({ v: 1, on: { id: true } }, checked on read), apart from the
 * settings: they are not exported, and "Turn all experiments off" there turns everything off.
 *
 * Modules and plugins add experiments with
 *   LMLab.register({ id, name, description, onEnable, onDisable })
 * onEnable runs when the switch goes on (and at start when it was left on), onDisable when it
 * goes off. A failing callback is logged and does not stop the others.
 *
 * The pure helpers are tested in developers/tests/plugins.js.
 */
(function () {
    'use strict';

    /* ------------------------------------------------------------------------------------
     * Pure logic (no DOM)
     * ------------------------------------------------------------------------------------ */

    /** @typedef {{ v: number, on: Record<string, true> }} LabStore */
    /** @typedef {{ id: string, name: string, description: string, onEnable: (() => void) | null, onDisable: (() => void) | null,
     *   builtIn?: boolean, key?: string, slot?: number }} LabExperiment */

    type LabStore = { v: number, on: Record<string, true> };
    type LabExperiment = { id: string, name: string, description: string, onEnable: (() => void) | null, onDisable: (() => void) | null,
  builtIn?: boolean, key?: string, slot?: number };
    var STORE_KEY = 'lmLab';
    var MAX = 100;
    var ID_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;

    /** @param {object} o @param {string} k */
    function hasOwn(o: object, k: string) { return Object.prototype.hasOwnProperty.call(o, k); }
    /** @template T @returns {Record<string, T>} */
    function dict<T>(): Record<string, T> { return Object.create(null); }
    /** @param {unknown} v @param {number} max @returns {string} */
    function cleanText(v: unknown, max: number): string {
        if (v == null) return '';
        var s = String(v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
        return s.length > max ? s.slice(0, max).trim() : s;
    }
    /* stored switches -> { v: 1, on: { id: true } } (only valid ids that are on) */
    /** @param {unknown} raw JSON text or an object (any: localStorage / caller data, checked here) @returns {LabStore} */
    function validateStore(raw: unknown): LabStore {
        var o = raw, out = /** @type {LabStore} */ (({ v: 1, on: dict<true>() }) as LabStore), n = 0;
        if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch (e) { o = null; } }
        if (!o || typeof o !== 'object' || !(o as {on: Record<string, unknown>}).on || typeof (o as {on: Record<string, unknown>}).on !== 'object' || Array.isArray((o as {on: Record<string, unknown>}).on)) return out;
        for (var k in (o as {on: Record<string, unknown>}).on) {
            if (!hasOwn((o as {on: Record<string, unknown>}).on, k) || n >= MAX) continue;
            if (ID_RE.test(k) && (o as {on: Record<string, unknown>}).on[k] === true) { out.on[k] = true; n++; }
        }
        return out;
    }
    /* a registration -> the cleaned experiment, or null */
    /** @param {unknown} x a plugin's registration (any: caller data, checked here) @returns {LabExperiment | null} */
    function validateExperiment(x: unknown): LabExperiment | null {
        if (!x || typeof x !== 'object') return null;
        var id = typeof (x as Record<string, unknown>)['id'] === 'string' && ID_RE.test((x as Record<string, unknown>)['id'] as string) ? (x as Record<string, unknown>)['id'] as string : '';
        var name = cleanText((x as Record<string, unknown>)['name'], 60);
        if (!id || !name) return null;
        return {
            id: id, name: name, description: cleanText((x as Record<string, unknown>)['description'], 300),
            onEnable: typeof (x as Record<string, unknown>)['onEnable'] === 'function' ? (x as Record<string, unknown>)['onEnable'] as () => void : null,
            onDisable: typeof (x as Record<string, unknown>)['onDisable'] === 'function' ? (x as Record<string, unknown>)['onDisable'] as () => void : null
        };
    }

    var pure = { validateStore: validateStore, validateExperiment: validateExperiment, cleanText: cleanText, STORE_KEY: STORE_KEY };

    if (typeof window === 'undefined') {
        if (typeof module === 'object' && module.exports) module.exports = pure;
        return;
    }

    /* ------------------------------------------------------------------------------------
     * In the page
     * ------------------------------------------------------------------------------------ */

    if (window._lmLabLoaded) return;
    window._lmLabLoaded = true;

    /* texts: developers/i18n/src (modules.lab.*, pkg.lb2.*) */
    var P = 'modules.lab.';
    /** @param {string} k @param {object} [vars] */
    function tx(k: string, vars?: object) { return typeof window.lmT === 'function' ? window.lmT(P + k, vars) : k; }
    /** @param {string} k */
    function tx2(k: string) { return typeof window.lmT === 'function' ? window.lmT(k) : k; }

    function load() { var raw = null; try { raw = (window.lmStore || window.localStorage).getItem(STORE_KEY); } catch (e) { } return validateStore(raw); }
    /** @param {LabStore} st */
    function save(st: LabStore) { try { (window.lmStore || window.localStorage).setItem(STORE_KEY, JSON.stringify(validateStore(st))); } catch (e) { } }

    var list = /** @type {LabExperiment[]} */ (([]) as LabExperiment[]), byId = dict<LabExperiment>(), active = dict<boolean>();
    /** @param {LabExperiment} x @param {'onEnable' | 'onDisable'} fn */
    function call(x: LabExperiment, fn: 'onEnable' | 'onDisable') {
        if (!x[fn]) return;
        try { /** @type {() => void} */ ((x[fn]) as () => void)(); } /* checked above */ catch (e) { try { console.warn('[LM Lab] "' + x.id + '" ' + fn + ' failed:', e); } catch (e2) { } }
    }
    /** @param {LabExperiment} x @param {boolean} on */
    function apply(x: LabExperiment, on: boolean) {
        var cur = hasOwn(active, x.id) && active[x.id] === true;
        if (cur === on) return;
        if (on) active[x.id] = true;
        else delete active[x.id];
        call(x, on ? 'onEnable' : 'onDisable');
    }

    /** @param {unknown} def a plugin's registration (any: caller data, checked by validateExperiment) */
    function register(def: unknown) {
        var x = validateExperiment(def);
        if (!x || hasOwn(byId, x.id)) return false;
        x.builtIn = !!(def && (def as Record<string, unknown>)['_builtIn']);
        /* a built-in experiment names its texts by key, so they follow a language change */
        if (x.builtIn && typeof (def as Record<string, unknown>)['_key'] === 'string') x.key = (def as Record<string, unknown>)['_key'] as string;
        x.slot = x.builtIn ? 0 : slotOfCaller();
        if (x.slot && parked[x.slot]) {
            var regId = x.id;
            parked[x.slot] = parked[x.slot].filter(function (p) { return p.id !== regId; });
            if (!parked[x.slot].length) delete parked[x.slot];
        }
        byId[x.id] = x;
        list.push(x);
        var st = load();
        if (hasOwn(st.on, x.id) && st.on[x.id] === true) apply(x, true);
        notify();
        return true;
    }
    /** @param {string} id @param {unknown} on */
    function set(id: string, on: unknown) {
        var x = hasOwn(byId, id) ? byId[id] : null;
        if (!x) return false;
        var st = load();
        if (on) st.on[id] = true; else delete st.on[id];
        save(st);
        apply(x, !!on);
        notify();
        return !!on;
    }
    /* the name / description shown: built-ins in the chosen language, plugins as they gave them */
    /** @param {LabExperiment} x */
    function nameOf(x: LabExperiment) { return x.key ? tx(x.key) : x.name; }
    /** @param {LabExperiment} x */
    function descOf(x: LabExperiment) { return x.key ? tx(x.key + 'Desc') : x.description; }
    /** @param {string} id */
    function isEnabled(id: string) { return hasOwn(active, id) && active[id] === true; }
    /** @param {unknown} [skipConfirm] */
    function reset(skipConfirm?: unknown) {
        if (!skipConfirm && !window.confirm(tx2('pkg.lb2.confirmReset'))) return false;
        list.forEach(function (x) { apply(x, false); });
        try { (window.lmStore || window.localStorage).removeItem(STORE_KEY); } catch (e) { }
        notify();
        try { if (window.toastr) window.toastr.info(tx2('pkg.lb2.resetDone')); } catch (e) { }
        return true;
    }

    /* The switches are shown in the User Scripts window (plugins.js): next to the plugin that
     * registered one, the others in its "Experiments" group. It reads list() and asks set() /
     * reset(); a change here redraws it. */
    function notify() {
        var M = window.LMPlugins;
        if (M && typeof M._refresh === 'function') { try { M._refresh(); } catch (e) { } }
    }
    /* the User Scripts slot (1-5) whose script registers it now (its top level), 0 otherwise: the slot
     * the script element names (userscripts.js data-lm-slot, as plugins.js reads it), else the slot that
     * ran this text (the same code in two slots was the first one's) */
    function slotOfCaller() {
        var cs = /** @type {HTMLScriptElement | null} */ ((document.currentScript) as HTMLScriptElement | null), text = cs && typeof cs.text === 'string' ? cs.text : '';
        var attr = cs && typeof cs.getAttribute === 'function' ? +(cs.getAttribute('data-lm-slot') || 0) : 0;
        if (Number.isInteger(attr) && attr >= 1 && attr <= 5) return attr;
        var ran = window._lmUsRan;
        if (!text || !ran) return 0;
        for (var n = 1; n <= 5; n++) if (ran[n] === text) return n;
        return 0;
    }
    /* The experiments of a slot's plugin follow its script (plugins.js): they kept running with the
     * callbacks of a script that was turned off, erased or replaced, and the new script's register()
     * was refused (the id was taken), so its switch ran the old code. 'off': the plugin was turned off
     * without a reload: its experiments end (onDisable while on) and wait; 'on': it is back without a
     * reload: they come back with their stored switches; 'gone': the script ended for good (a new run
     * replaces it, or Erase): they end and go, so the next run registers its own. The stored switches
     * are kept. */
    var parked: Record<number, LabExperiment[]> = {};
    /** @param {number} n */
    function takeSlot(n: number): LabExperiment[] {
        var out: LabExperiment[] = [];
        list = list.filter(function (x) { if (x.builtIn || x.slot !== n) return true; out.push(x); return false; });
        out.forEach(function (x) { delete byId[x.id]; apply(x, false); delete active[x.id]; });
        return out;
    }
    /** @param {number} n @param {'off' | 'on' | 'gone'} state */
    function slotState(n: number, state: 'off' | 'on' | 'gone') {
        if (!Number.isInteger(n) || n < 1 || n > 5) return;
        if (state === 'off') {
            var taken = takeSlot(n);
            if (taken.length) {
                var prev = parked[n] || [], takenIds = dict<true>();
                taken.forEach(function (x) { takenIds[x.id] = true; });
                parked[n] = prev.filter(function (x) { return !hasOwn(takenIds, x.id); }).concat(taken);
            }
        } else if (state === 'on') {
            var back = parked[n] || [], st = load(), kept: LabExperiment[] = [];
            delete parked[n];
            back.forEach(function (x) {
                if (hasOwn(byId, x.id)) {
                    kept.push(x);
                    try { console.warn('[LM Lab] skipped parked experiment "' + x.id + '" (already registered)'); } catch (eWarn) { }
                    return;
                }
                byId[x.id] = x;
                list.push(x);
                if (hasOwn(st.on, x.id) && st.on[x.id] === true) apply(x, true);
            });
            if (kept.length) parked[n] = kept;
        } else {
            takeSlot(n);
            delete parked[n];
        }
        notify();
    }
    /* opens the User Scripts window at the experiments (the Lab section in Settings is gone) */
    function open() {
        var M = window.LMPlugins;
        if (M && typeof M.open === 'function') M.open('experiments');
    }

    window.LMLab = {
        register: register,
        set: set,
        isEnabled: isEnabled,
        reset: reset,
        open: open,
        /* slot: the User Scripts slot whose plugin registered it (0: none); builtIn: a Legend Mod one */
        list: function () { return list.map(function (x) { return { id: x.id, name: nameOf(x), description: descOf(x), enabled: hasOwn(active, x.id) && active[x.id] === true, slot: x.slot || 0, builtIn: !!x.builtIn }; }); },
        /* kept for scripts that called it: the switches are redrawn in the User Scripts window */
        _mount: function () { notify(); return true; },
        /* plugins.js: the plugin of User Scripts slot n was turned off, is back or ended (slotState) */
        _slot: slotState,
        _pure: pure
    };

    /* ---------- built-in experiments ----------
     * none now: the old "Frame time in the FPS counter" experiment is the stats option
     * showStatsFrameTime (Settings > Stats; a switch left on here is ignored) */

    /* the User Scripts window may be drawn already (the two files load in any order) */
    notify();
})();
