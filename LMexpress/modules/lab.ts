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
    /** @param {unknown} v @param {number} max @returns {string} */
    function cleanText(v: unknown, max: number): string {
        if (v == null) return '';
        var s = String(v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
        return s.length > max ? s.slice(0, max).trim() : s;
    }
    /* stored switches -> { v: 1, on: { id: true } } (only valid ids that are on) */
    /** @param {unknown} raw JSON text or an object (any: localStorage / caller data, checked here) @returns {LabStore} */
    function validateStore(raw: unknown): LabStore {
        var o = raw, out = /** @type {LabStore} */ (({ v: 1, on: {} }) as LabStore), n = 0;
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
        var id = typeof (x as Record<string, unknown>).id === 'string' && ID_RE.test((x as Record<string, unknown>).id as string) ? (x as Record<string, unknown>).id as string : '';
        var name = cleanText((x as Record<string, unknown>).name, 60);
        if (!id || !name) return null;
        return {
            id: id, name: name, description: cleanText((x as Record<string, unknown>).description, 300),
            onEnable: typeof (x as Record<string, unknown>).onEnable === 'function' ? (x as Record<string, unknown>).onEnable as () => void : null,
            onDisable: typeof (x as Record<string, unknown>).onDisable === 'function' ? (x as Record<string, unknown>).onDisable as () => void : null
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

    function load() { var raw = null; try { raw = window.localStorage.getItem(STORE_KEY); } catch (e) { } return validateStore(raw); }
    /** @param {LabStore} st */
    function save(st: LabStore) { try { window.localStorage.setItem(STORE_KEY, JSON.stringify(validateStore(st))); } catch (e) { } }

    var list = /** @type {LabExperiment[]} */ (([]) as LabExperiment[]), byId = /** @type {Record<string, LabExperiment>} */ (({}) as Record<string, LabExperiment>), active = /** @type {Record<string, boolean>} */ (({}) as Record<string, boolean>);
    /** @param {LabExperiment} x @param {'onEnable' | 'onDisable'} fn */
    function call(x: LabExperiment, fn: 'onEnable' | 'onDisable') {
        if (!x[fn]) return;
        try { /** @type {() => void} */ ((x[fn]) as () => void)(); } /* checked above */ catch (e) { try { console.warn('[LM Lab] "' + x.id + '" ' + fn + ' failed:', e); } catch (e2) { } }
    }
    /** @param {LabExperiment} x @param {boolean} on */
    function apply(x: LabExperiment, on: boolean) {
        if (!!active[x.id] === on) return;
        active[x.id] = on;
        call(x, on ? 'onEnable' : 'onDisable');
    }

    /** @param {unknown} def a plugin's registration (any: caller data, checked by validateExperiment) */
    function register(def: unknown) {
        var x = validateExperiment(def);
        if (!x || hasOwn(byId, x.id)) return false;
        x.builtIn = !!(def && (def as Record<string, unknown>)._builtIn);
        /* a built-in experiment names its texts by key, so they follow a language change */
        if (x.builtIn && typeof (def as Record<string, unknown>)._key === 'string') x.key = (def as Record<string, unknown>)._key as string;
        x.slot = x.builtIn ? 0 : slotOfCaller();
        byId[x.id] = x;
        list.push(x);
        if (load().on[x.id]) apply(x, true);
        notify();
        return true;
    }
    /** @param {string} id @param {unknown} on */
    function set(id: string, on: unknown) {
        var x = byId[id];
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
    function isEnabled(id: string) { return !!active[id]; }
    /** @param {unknown} [skipConfirm] */
    function reset(skipConfirm?: unknown) {
        if (!skipConfirm && !window.confirm(tx2('pkg.lb2.confirmReset'))) return false;
        list.forEach(function (x) { apply(x, false); });
        try { window.localStorage.removeItem(STORE_KEY); } catch (e) { }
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
    /* the User Scripts slot (1-5) whose script registers it now (its top level), 0 otherwise */
    function slotOfCaller() {
        var cs = /** @type {HTMLScriptElement | null} */ ((document.currentScript) as HTMLScriptElement | null), text = cs && typeof cs.text === 'string' ? cs.text : '';
        var ran = window._lmUsRan;
        if (!text || !ran) return 0;
        for (var n = 1; n <= 5; n++) if (ran[n] === text) return n;
        return 0;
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
        list: function () { return list.map(function (x) { return { id: x.id, name: nameOf(x), description: descOf(x), enabled: !!active[x.id], slot: x.slot || 0, builtIn: !!x.builtIn }; }); },
        /* kept for scripts that called it: the switches are redrawn in the User Scripts window */
        _mount: function () { notify(); return true; },
        _pure: pure
    };

    /* ---------- built-in experiments ----------
     * none now: the old "Frame time in the FPS counter" experiment is the stats option
     * showStatsFrameTime (Settings > Stats; a switch left on here is ignored) */

    /* the User Scripts window may be drawn already (the two files load in any order) */
    notify();
})();
