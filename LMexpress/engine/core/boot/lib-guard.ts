/* lib-guard.js — Library guards, console ad filter, LMEvents bus, _lmHooks (internal hooks) & core engine object setup.
 * Extracted from LMexpress/engine/ogario.v4.js (L1-L224).
 */
interface LmGuardCollection {
    toggleClass(name: string, on: boolean): unknown;
    addClass(name: string): unknown;
    removeClass(name: string): unknown;
}
type LmGuardPlugin = ((this: LmGuardCollection, ...args: unknown[]) => unknown) & {
    _lmStandIn?: boolean;
};
interface LmGuardJQuery {
    (): LmGuardCollection;
    fn: Record<string, LmGuardPlugin | undefined>;
}
type LmGuardToastName = 'info' | 'success' | 'warning' | 'error';
/* the stand-in toastr and the real one read back (LmToastr is assignable to it: its calls are
 * methods, so the real ones, which take a message string, fit). window.toastr takes the stand-in as
 * an LmToastr once its four calls, clear, remove and options are set */
type LmGuardToast = {
    options?: Record<string, unknown>;
    _lmStandIn?: boolean;
    clear?: () => void;
    remove?: () => void;
    info?(this: LmGuardToast, ...args: unknown[]): unknown;
    success?(this: LmGuardToast, ...args: unknown[]): unknown;
    warning?(this: LmGuardToast, ...args: unknown[]): unknown;
    error?(this: LmGuardToast, ...args: unknown[]): unknown;
};
/* the vendor download function (window._lmLibGuardLoad); _lmLibGuard marks this file's own */
type LmGuardLoad = ((file: string, done: (ok: unknown) => void) => void) & { _lmLibGuard?: boolean };
interface LmGuardSwitchInstance {
    element: Element;
}
type LmGuardSwitchBind = ((this: LmGuardSwitchInstance, ...args: unknown[]) => unknown) & {
    _lmLabelFix?: boolean;
    apply(receiver: LmGuardSwitchInstance, args: IArguments): unknown;
};
interface LmGuardSwitchConstructor {
    new(el: Element, opts: unknown): LmGuardSwitchInstance;
    prototype: {
        bindClick?: LmGuardSwitchBind;
        setPosition?: () => void;
        handleOnchange?: () => void;
        disable?: () => void;
        enable?: () => void;
    };
    _lmStandIn?: boolean;
}
/* Library guard. On agar.io the extension writes play.html with document.write, and Chrome may
 * refuse such cross-site parser-blocking scripts on a slow connection ("A parser-blocking, cross
 * site script ... invoked via document.write"). A missing plugin then stopped the whole start
 * ($(...).perfectScrollbar is not a function). Missing plugins get a stand-in that remembers its
 * calls, the real file is loaded with a normal (non-blocking) script tag, and the remembered calls
 * are replayed on it once it is there. With every library present this does nothing. */
(function () {
    var $: LmGuardJQuery = window.jQuery;
    var base = 'https://www.legendmod.ml/LMexpress/vendor/';
    var ver = window.OgVer ? '?v=' + window.OgVer : '';
    var loading: Record<string, ((ok: unknown) => void)[]> = Object.create(null);
    var settled: Record<string, boolean> = Object.create(null);
    function loadOwn(file: string, done: (ok: unknown) => void) {
        if (Object.prototype.hasOwnProperty.call(settled, file)) {
            try { done(settled[file]); } catch (er) { console.warn('[LM] ' + file + ':', er); }
            return;
        }
        if (loading[file]) { loading[file].push(done); return; }
        var pending = loading[file] = [done];
        var s: HTMLScriptElement | null = null;
        function finish(ok: boolean) {
            if (loading[file] !== pending) return;
            delete loading[file];
            settled[file] = ok;
            if (s) {
                try { s.onload = s.onerror = null; } catch (e) { }
            }
            if (!ok) console.warn('[LM] Could not load ' + file);
            pending.forEach(function (f) { try { f(ok); } catch (er) { console.warn('[LM] ' + file + ':', er); } });
            pending.length = 0;
        }
        try {
            s = document.createElement('script');
            s.src = base + file + (file === 'bootstrap-3.4.1.min.js' ? '?v=61a984c5b092' : ver);
            s.charset = 'utf-8';
            s.async = false;
            s.onload = s.onerror = function (e) { finish(!!e && ((e) as Event).type === 'load'); };
            (document.head || document.documentElement).appendChild(s);
        } catch (e) { finish(false); }
    }
    loadOwn._lmLibGuard = true;
    /* one owner of the vendor downloads per page: when this file runs again (a second loader or an
     * older cached copy), the first run's function stays (its waiters and settled results), so no file
     * is requested twice. No early return: the stand-ins below are still put in place for what is
     * missing now (jQuery can arrive after the first run; what a run already replaced is left alone) */
    var prior: LmGuardLoad | undefined = window._lmLibGuardLoad;
    var load: LmGuardLoad = typeof prior === 'function' && prior._lmLibGuard === true ? prior : loadOwn;
    window._lmLibGuardLoad = load;
    if (!$ || !$.fn) return;
    /* jQuery plugins used while the mod starts: name -> file */
    var plugins: Record<string, string> = { perfectScrollbar: 'perfect-scrollbar.jquery.min.js', colorpicker: 'bootstrap-colorpicker.min.js', rangeslider: 'rangeslider.min.js', tooltip: 'bootstrap-3.4.1.min.js', popover: 'bootstrap-3.4.1.min.js', modal: 'bootstrap-3.4.1.min.js' };
    /* boot recovery (owner decision 2026-12-12): the boot screen holds a failed page tag of these files
     * (its recoverableVendor list) until this download's verdict, given to its one recovery owner as the
     * language fallback does: recovered only when everything of the file is really there after it */
    var bootVerdict = function (file: string, ok: boolean) {
        var recover = window._lmBootRecover;
        if (typeof recover !== 'function') return;
        try { recover('/LMexpress/vendor/' + file, ok); } catch (er) { console.warn('[LM] ' + file + ':', er); }
    };
    var pluginsReal = function (file: string) {
        return Object.keys(plugins).every(function (n) {
            var f = $.fn[n];
            return plugins[n] !== file || (typeof f === 'function' && !f._lmStandIn);
        });
    };
    Object.keys(plugins).forEach(function (name) {
        if (typeof $.fn[name] === 'function') return;
        var calls: [LmGuardCollection, unknown[]][] = [];
        var ps = name === 'perfectScrollbar', awaiting = true;
        var stand: LmGuardPlugin = function (this: LmGuardCollection) {
            if (awaiting) calls.push([this, Array.prototype.slice.call(arguments)]);
            /* until the real scrollbar is there (or when it never comes) the box scrolls natively:
             * without it the settings list had no overflow rule and ran thousands of px over the footer */
            if (ps && this && this.toggleClass) {
                var a0 = arguments[0];
                this.toggleClass('lm-ps-native', a0 !== 'destroy');
                if (a0 && typeof a0 === 'object' && (a0 as { suppressScrollX?: unknown }).suppressScrollX) this.addClass('lm-ps-native-y');
            }
            return this;
        };
        stand._lmStandIn = true;
        $.fn[name] = stand;
        if (ps) {
            try {
                var st = document.createElement('style');
                st.id = 'lm-ps-native-css';
                st.textContent = '.lm-ps-native{overflow:auto;-webkit-overflow-scrolling:touch}.lm-ps-native.lm-ps-native-y{overflow-x:hidden}';
                (document.head || document.documentElement).appendChild(st);
            } catch (e) { console.warn('[LM] Native scrollbar style could not be installed:', e); }
        }
        console.warn('[LM] ' + name + ' was not loaded by the page: loading it again');
        load(plugins[name], function (ok) {
            var real = $.fn[name];
            awaiting = false;
            if (!ok || typeof real !== 'function' || real._lmStandIn) { calls.length = 0; bootVerdict(plugins[name], false); return; }
            /* the real plugin hides the native scrollbar itself (.ps-container): no second scrollbar */
            if (ps) calls.forEach(function (c) { try { c[0].removeClass('lm-ps-native lm-ps-native-y'); } catch (er) { } });
            calls.forEach(function (c) { try { real!.apply(c[0], c[1]); } catch (er) { } });
            calls.length = 0;
            bootVerdict(plugins[name], pluginsReal(plugins[name]));
        });
    });
    /* globals the mod uses at start */
    if (typeof window.toastr === 'undefined') {
        var queued: [LmGuardToastName, unknown[]][] = [];
        var awaitingToast = true;
        var t: LmGuardToast = {};
        (['info', 'success', 'warning', 'error'] as LmGuardToastName[]).forEach(function (m) { t[m] = function () { if (awaitingToast) queued.push([m, Array.prototype.slice.call(arguments)]); return $(); }; });
        t.clear = t.remove = function () { };
        t.options = {};
        t._lmStandIn = true;
        window.toastr = t as LmToastr;
        console.warn('[LM] toastr was not loaded by the page: loading it again');
        load('toastr.min.js', function (ok) {
            var real: LmGuardToast | undefined = window.toastr;
            awaitingToast = false;
            if (!ok || !real || real._lmStandIn) { queued.length = 0; bootVerdict('toastr.min.js', false); return; }
            try { real.options = Object.assign(real.options || {}, t.options); } catch (er) { }
            queued.forEach(function (q) { try { real![q[0]]!.apply(real!, q[1]); } catch (er) { } });
            queued.length = 0;
            bootVerdict('toastr.min.js', true);
        });
    }
    /* A click on a switch whose box is in a <label> (every Settings switch): Switchery sent a
     * change with the box's OLD value, then the label ticked the box and sent the real one, so
     * each click ran its setting twice, first backwards. The label's own change is the only one now. */
    var fixSwitchery = function (Sw: LmGuardSwitchConstructor | undefined) {
        var p = Sw && Sw.prototype, orig = p && p.bindClick;
        if (typeof orig !== 'function' || orig._lmLabelFix) return;
        p!.bindClick = function (this: LmGuardSwitchInstance) {
            var par = this.element && this.element.parentNode as Element | null;
            if (par && par.tagName && par.tagName.toLowerCase() === 'label') return;
            return orig!.apply(this, arguments);
        };
        p!.bindClick!._lmLabelFix = true;
    };
    fixSwitchery(window.Switchery);
    if (typeof window.Switchery === 'undefined') {
        var made: [Element, unknown][] = [];
        var awaitingSwitch = true;
        var S = function (this: LmGuardSwitchInstance, el: Element, opts: unknown) { if (awaitingSwitch) made.push([el, opts]); this.element = el; } as unknown as LmGuardSwitchConstructor;
        S.prototype.setPosition = S.prototype.handleOnchange = S.prototype.disable = S.prototype.enable = function () { };
        S._lmStandIn = true;
        window.Switchery = S;
        console.warn('[LM] Switchery was not loaded by the page: loading it again');
        load('switchery.min.js', function (ok) {
            var real: LmGuardSwitchConstructor | undefined = window.Switchery;
            awaitingSwitch = false;
            if (!ok || !real || real._lmStandIn) { made.length = 0; bootVerdict('switchery.min.js', false); return; }
            fixSwitchery(real);
            made.forEach(function (m) { try { if (m[0] && m[0].parentNode) new real!(m[0], m[1]); } catch (er) { } });
            made.length = 0;
            bootVerdict('switchery.min.js', true);
        });
    }
})();
/* Suppress noisy ad-SDK console spam from agar.io's AdinPlay/prebid scripts */
(function() {
    var _adFilter = /adinplay|prebid|properlib|ads\s*by|adserver|googletag|gpt\.js/i;
    var _methods: ('log' | 'warn' | 'info' | 'debug')[] = ['log', 'warn', 'info', 'debug'];
    for (var i = 0; i < _methods.length; i++) {
        (function(method: 'log' | 'warn' | 'info' | 'debug') {
            var _orig: {
                apply(receiver: Console, args: IArguments): unknown;
                _lmAdFilter?: boolean;
            } = console[method];
            /* wrapped once: this file running again adds no second filter around the first */
            if (!_orig || _orig._lmAdFilter) return;
            var filtered: ((...args: unknown[]) => unknown) & { _lmAdFilter?: boolean } = function() {
                for (var j = 0; j < arguments.length; j++) {
                    var a = arguments[j];
                    if (typeof a === 'string' && _adFilter.test(a)) return;
                }
                return _orig.apply(console, arguments);
            };
            filtered._lmAdFilter = true;
            console[method] = filtered;
        })(_methods[i]);
    }
})();
/* LMEvents: hooks for user scripts (developers/LMEvents.md). Listeners get frozen plain
 * data, a throwing listener is logged once and never stops the game or the next listener.
 * Emit sites check _has(name) first, so nothing is built while nobody listens. */
(function () {
    if (window.LMEvents && window.LMEvents._lm === 1) return;
    var L: Record<string, LmEventListener[]> = Object.create(null), failed = typeof WeakSet === 'function' ? new WeakSet<LmEventListener>() : null;
    function freeze<T>(o: T): T {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) freeze(o[k]);
        }
        return o;
    }
    function on(name: string, fn: LmEventListener) {
        if (typeof name !== 'string' || typeof fn !== 'function') return ev;
        (L[name] || (L[name] = [])).push(fn);
        return ev;
    }
    function off(name: string, fn: LmEventListener) {
        var a = L[name];
        if (!a) return ev;
        L[name] = a.filter(function (l: LmEventListener) { return l !== fn && l._lmOrig !== fn; });
        return ev;
    }
    function once(name: string, fn: LmEventListener) {
        if (typeof fn !== 'function') return ev;
        var w: LmEventListener = function (this: unknown, d: LmEventData) { off(name, w); return fn.call(this, d); };
        w._lmOrig = fn;
        return on(name, w);
    }
    function _has(name: string) {
        var a = L[name];
        return !!(a && a.length);
    }
    /* where the event comes from: 'practice' (the practice arena, LMexpress/modules/practice.js),
     * 'replay' (a recorded replay playing) or 'live' */
    function context() {
        if (window.LMPractice && window.LMPractice.on) return 'practice';
        return window._lmEvReplayOn ? 'replay' : 'live';
    }
    function emit(name: string, data: LmEventData) {
        var a = L[name];
        /* none from the packets Replay Studio handles again to rebuild (see lmReplayChatCut) */
        if (!a || !a.length || window._lmReplayQuiet) return;
        a = a.slice();
        if (data && typeof data === 'object' && !Object.isFrozen(data) && data['context'] === undefined) data['context'] = context();
        freeze(data);
        for (var i = 0; i < a.length; i++) {
            try { a[i].call(null, data); } catch (e) {
                var f = a[i]._lmOrig || a[i];
                if (failed && failed.has(f)) continue;
                if (failed) failed.add(f);
                try { console.warn('[LMEvents] a "' + name + '" listener failed:', e); } catch (e2) { }
            }
        }
    }
    function lm() { return window.legendmod || null; }
    var _lmEvChatAt = 0;
    var api = {
        /* the mass of the player getPosition reports (lmMyPosition: the player you control) */
        getMass: function () { var o = lm(), p = o && lmMyPosition(); return p ? Math.round(+p.mass || 0) : 0; },
        /* where you are (lmMyPosition: the player you control), not the camera centre */
        getPosition: function () {
            var o = lm(), p = o && lmMyPosition();
            return p ? { x: Math.round(+p.x + (+o.mapOffsetX || 0)) || 0, y: Math.round(+p.y + (+o.mapOffsetY || 0)) || 0 } : { x: 0, y: 0 };
        },
        isPlaying: function () { var o = lm(); return !!(o && o.play); },
        getContext: context,
        getServerType: function () { var o = lm(); return o ? String(o.serverType || '') : ''; },
        /* the chat box's own sender (application.lmSendChatLine, quiet: no warnings): invites, the 2 s and
         * 500 ms windows, chat 99, relay or team chat, AgarTool, Agarbot.ovh and "/fr" translation, as typed.
         * A script adds one line, an open game socket and one line per second; false when it was not sent */
        sendChat: function (text: string | number | boolean | null | undefined) {
            var app = window.application, o = lm();
            text = String(text == null ? '' : text).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
            if (!text || !app || typeof app.lmSendChatLine !== 'function' || !o || typeof o.isSocketOpen !== 'function' || !o.isSocketOpen()) return false;
            /* a wall clock set back since (a negative time) does not block until it caught up */
            var evSince = Date.now() - _lmEvChatAt;
            if (evSince >= 0 && evSince < 1000) return false;
            var sent = false;
            try { sent = !!app.lmSendChatLine(text, true); } catch (e) { sent = false; }
            if (sent) _lmEvChatAt = Date.now();
            return sent;
        },
        toast: function (text: string | number | boolean | null | undefined) {
            text = String(text == null ? '' : text).slice(0, 300);
            if (!text || typeof toastr === 'undefined') return;
            var s = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            toastr.info(s);
        }
    };
    var ev = { _lm: 1, on: on, off: off, once: once, emit: emit, _has: _has, api: Object.freeze(api) };
    Object.freeze(ev);
    try { Object.defineProperty(window, 'LMEvents', { value: ev, writable: false, enumerable: true, configurable: false }); } catch (e) { window.LMEvents = ev; }
})();
/* _lmHooks: the engine's internal hooks (event-driven EV-2), an extension of LMEvents for the mod's
 * own owners: one owner announces a step (emit) and the owners that must follow it subscribe (on)
 * instead of being called by it. Not for user scripts: not in developers/LMEvents.md or
 * public-api.json; names and payloads are typed by LmHookMap (developers/types/modules.d.ts). Unlike
 * LMEvents, payloads are passed as they are (not frozen, no context) and are delivered during the
 * quiet replay rebuild too (_lmReplayQuiet), since core resets must run then. As in LMEvents,
 * dispatch is synchronous and in registration order, a throwing listener is logged once and never
 * stops the next one, and emit returns at once while nobody listens.
 * Payload contract (#253 A1-06): LmHookMap types every payload field readonly, so typecheck refuses a
 * listener that writes one another listener would read. The two exceptions are answers the sender reads
 * right after emit, each with one listener (app-respawn.js): captchaPending.done, quickConnectScope.quick.
 * Cost: a per-update hook (worldCommitted, ownCellForgotten, unitSplitSent / unitEjectSent, ejectSent) is
 * sent only after has(), so it builds nothing while nobody listens; listeners stay synchronous by design
 * (ROOT-A14-12: no deferral without a #256 measurement). */
(function () {
    if (window._lmHooks && window._lmHooks._lm === 1) return;
    var L: Record<string, LmHookListener[]> = Object.create(null), failed = typeof WeakSet === 'function' ? new WeakSet<LmHookListener>() : null;
    function on(name: string, fn: LmHookListener) {
        if (typeof name !== 'string' || typeof fn !== 'function') return hooks;
        (L[name] || (L[name] = [])).push(fn);
        return hooks;
    }
    function off(name: string, fn: LmHookListener) {
        var a = L[name];
        if (!a) return hooks;
        a = a.filter(function (l: LmHookListener) { return l !== fn; });
        if (a.length) L[name] = a; else delete L[name];
        return hooks;
    }
    function listened(name: string) {
        var a = L[name];
        return !!(a && a.length);
    }
    function emit(name: string, data: unknown) {
        var a = L[name];
        if (!a || !a.length) return;
        a = a.slice();
        for (var i = 0; i < a.length; i++) {
            try { a[i].call(null, data); } catch (e) {
                if (failed && failed.has(a[i])) continue;
                if (failed) failed.add(a[i]);
                try { console.warn('[LM] a "' + name + '" hook listener failed:', e); } catch (e2) { }
            }
        }
    }
    var hooks = Object.freeze({ _lm: 1, on: on, off: off, emit: emit, has: listened });
    try { Object.defineProperty(window, '_lmHooks', { value: hooks, writable: false, enumerable: false, configurable: false }); } catch (e) { window._lmHooks = hooks; }
})();
/* lmStateCell: one owned value and its one writer, for new state stores (centralized-state STATE-1).
 * set(value, why) returns whether it was applied: the same value (Object.is) is a no-op (no
 * generation, no listener, no event); a value validate refuses (false or a throw) or a step not in
 * table ([from ('*': any), why, to], as _lmConnTable) is refused, counted in lmCounters (the counter
 * named, else stateCellRefused) and warned once per cell and step; the value stays. A change bumps
 * generation and sets why and at (Date.now()), then calls the owner's onChange listeners and emits
 * the event named (an LMEvents event, only while it has a listener: nothing is built otherwise)
 * with { cell, value, from, why, generation }; value and from are undefined when they are objects,
 * since LMEvents freezes what it passes. Not a second event bus: onChange is for the owner's own
 * follow-ups, user scripts listen on LMEvents. A classic script's top-level function: window.lmStateCell.
 * A set during a notification (#232 ARCH-07: an onChange or event listener that sets the cell again) is
 * applied at once (get, generation and why are current inside the listener, as before), but its
 * notification waits until the one in progress has reached every listener and the event: each change is
 * told whole and in generation order, so no listener sees a later value before an earlier one (it saw 2
 * and then 1). The waiting changes are told before the outermost set returns (synchronous for its
 * caller); a listener a change removes still gets that change (the list is taken when it starts), not the
 * ones after it. Bounded: one outermost set and the sets made during its notifications apply at most
 * NESTED_MAX changes; one more is refused like an invalid value (counted, warned once), so two listeners
 * that keep setting the cell end. The identity cells (agar-identity.ts) are the cells in use; none has an
 * onChange listener or an event yet, so no current consumer depended on the old order. lmStateTable below
 * has no listeners of its own (only the event, which no table names yet). */
function lmStateCell<T>(name: string, initial: T, opts?: LmStateCellOptions<T>): LmStateCell<T> {
    var o: LmStateCellOptions<T> = opts || {};
    var value = initial, gen = 0, why = 'initial', at = Date.now();
    var subs: LmStateCellListener<T>[] = [];
    var warned: Record<string, boolean> = Object.create(null);
    /* the changes of the notification in progress (null: none), told one after the other */
    var NESTED_MAX = 32;
    var chain: Array<{ next: T; prev: T; why: string; gen: number }> | null = null;
    function notify(c: { next: T; prev: T; why: string; gen: number }) {
        var s = subs.slice();
        for (var i = 0; i < s.length; i++) {
            try { s[i](c.next, c.prev, c.why); } catch (e) {
                try { console.warn('[LM] state ' + name + ': a change listener failed:', e); } catch (e2) { }
            }
        }
        if (o.event) lmStateCell._event(o.event, name, c.next, c.prev, c.why, c.gen);
    }
    function refuse(step: string, reason: string): false {
        var c = window.lmCounters;
        if (c) c.inc(o.counter || 'stateCellRefused');
        if (!warned[step]) {
            warned[step] = true;
            try { console.warn('[LM] state ' + name + ': ' + step + ' (' + reason + ') refused'); } catch (e) { }
        }
        return false;
    }
    function inTable(next: T, reason: string) {
        var rows = o.table;
        if (!rows) return true;
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (r[2] === next && r[1] === reason && (r[0] === '*' || r[0] === value)) return true;
        }
        return false;
    }
    var cell: LmStateCell<T> = {
        name: name,
        get: function () { return value; },
        set: function (next: T, reason: string) {
            if (Object.is(next, value)) return false;
            var w = reason == null ? '' : String(reason), valid = true;
            if (o.validate) {
                try { valid = o.validate(next, value) === true; } catch (e) { valid = false; }
            }
            if (!valid) return refuse('invalid value', w);
            if (!inTable(next, w)) return refuse(String(value) + ' > ' + String(next), w);
            if (chain && chain.length >= NESTED_MAX) return refuse('nested change', w);
            var prev = value;
            value = next;
            var g = ++gen;
            why = w;
            at = Date.now();
            var c = { next: next, prev: prev, why: w, gen: g };
            /* during a notification: told after it (see above) */
            if (chain) { chain.push(c); return true; }
            chain = [c];
            try {
                for (var k = 0; k < chain.length; k++) notify(chain[k]!);
            } finally {
                chain = null;
            }
            return true;
        },
        get generation() { return gen; },
        get why() { return why; },
        get at() { return at; },
        onChange: function (fn: LmStateCellListener<T>) {
            if (typeof fn !== 'function') return function () { };
            subs.push(fn);
            return function () { subs = subs.filter(function (f) { return f !== fn; }); };
        }
    };
    return Object.freeze(cell);
}
/* the LMEvents event of a change, of an lmStateCell or an lmStateTable: emitted only while it has a
 * listener (nothing is built otherwise) with { cell, value, from, why, generation }; value and from
 * are undefined when they are objects, since LMEvents freezes what it passes */
lmStateCell._event = function (event: LmStateCellEventName, cell: string, value: unknown, from: unknown, why: string, generation: number) {
    var E = window.LMEvents;
    if (!E || !E._has(event)) return;
    function plain(x: unknown): LmStateCellPlain | undefined {
        return x === null || typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean' ? x : undefined;
    }
    /* LmStateCellEventName: only the events whose data is LmStateCellEvent, so this view of the
     * generic emit is the one that applies to them */
    var emit = E.emit as (name: LmStateCellEventName, data: Omit<LmStateCellEvent, keyof LmEventBase>) => void;
    emit.call(E, event, { cell: cell, value: plain(value), from: plain(from), why: why, generation: generation });
};
/* lmStateTable: the one transition writer for a state kept on each object, where lmStateCell keeps one
 * value (centralized-state STATE-2): the main connection (_lmConnState, ws-lifecycle.js _lmConnTo), a
 * multibox unit (_lmUnitState, mb-players.js lmMbPlayers.unitTo) and a spectator tile (_lmTileState,
 * spect.js Spect#_lmTileTo). Each domain keeps its table, counter, escape and words in opts; get / set
 * read and write the state on the object. to(obj, next, why, onlyFrom) returns whether it applied:
 * nothing when onlyFrom is given and is not the state; a step to the same state is a no-op unless
 * sameRows (then it needs a row like any other and is written again). A step not in table (rows
 * [from, why, to]; the from wildcard (default '*') matches every state, is(pattern, state) compares,
 * default ===) is illegal: counted in lmCounters (counter), passed to illegal(obj, pair), warned once per pair
 * (the record warned(obj) gives, default one per table; devOnly: only in developer mode,
 * window._lmCountersStrict or the profiler on) and refused, unless apply (the domain applies every
 * step) or lenient() (its escape) is true. An applied step calls set, raises generation and emits the
 * event named as lmStateCell does (cell: name), only while LMEvents has a listener. ok(from, why,
 * next): is the step legal (a step to the same state is, unless sameRows). Nothing allocated on a
 * legal step. A classic script's top-level function: window.lmStateTable. */
function lmStateTable<S, O, P = S | '*', W extends string = string>(name: string, table: ReadonlyArray<LmStateTableRow<P, W>>, opts: LmStateTableOptions<S, O, P, W>): LmStateTable<S, O, W> {
    var o = opts, gen = 0, seen: Record<string, boolean> = Object.create(null);
    var wildcard: unknown = o.wildcard === undefined ? '*' : o.wildcard;
    var is: (p: P, st: S) => boolean = o.is || function (p: unknown, st: unknown) { return p === st; };
    /* #264 DCE-03: an illegal step is also a typed diagnostic code of its domain (private-rooms.ts lmDiagCode: counted
     * only, sent only while the reports are on): why the step's word, stage "from-to-next". Only on this rare branch:
     * a legal step does nothing more. */
    var diagCode = o.counter === 'illegalConnTransitions' ? 'world.illegal-step' : o.counter === 'mbIllegalUnitStep' ? 'multibox.illegal-step' :
        o.counter === 'illegalTileSteps' ? 'fullmap.illegal-step' : '';
    function ok(from: S, why: W, next: S): boolean {
        if (!o.sameRows && from === next) return true;
        for (var i = 0; i < table.length; i++) {
            var r = table[i];
            if (r[1] === why && is(r[2], next) && (r[0] === wildcard || is(r[0], from))) return true;
        }
        return false;
    }
    function devMode(): boolean {
        var p = window.clientProfiler;
        return window._lmCountersStrict === true || !!(p && typeof p.isEnabled === 'function' && p.isEnabled());
    }
    function to(obj: O, next: S, why: W, onlyFrom?: S): boolean {
        var from = o.get(obj);
        if (onlyFrom != null && from !== onlyFrom) return false;
        if (!o.sameRows && from === next) return false;
        if (!ok(from, why, next)) {
            var c = window.lmCounters;
            if (c) c.inc(o.counter);
            var applied = o.apply === true || (!!o.lenient && o.lenient() === true);
            var pair = o.pair(obj, from, next, why);
            if (o.illegal) o.illegal(obj, pair);
            if (diagCode && typeof window.lmDiagCode === 'function') {
                try {
                    var _stepEp = window.lmDiag && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                    if (window.lmDiag && typeof window.lmDiag.decision === 'function') {
                        window.lmDiag.decision(diagCode.split('.')[0] || 'lib-guard', 'state-table', applied ? 'deferred' : 'blocked', 'illegal-step', undefined, undefined, _stepEp || undefined);
                    }
                    var stepObj = diagCode.indexOf('multibox') === 0 ? 'unit' : diagCode.indexOf('fullmap') === 0 ? 'tile' : 'main';
                    var _stepOwner: LmDiagOwnerState | undefined = undefined;
                    if ((diagCode === 'multibox.illegal-step' || diagCode === 'fullmap.illegal-step') && obj && typeof obj === 'object') {
                        var _uRec = obj as unknown as { player?: unknown; active?: unknown; socket?: { readyState?: unknown } | null };
                        var _uRs = _uRec.socket ? _uRec.socket.readyState : -1;
                        var _uSs = _uRs === 0 ? 'connecting' : _uRs === 1 ? 'open' : _uRs === 2 ? 'closing' : _uRs === 3 ? 'closed' : 'none';
                        _stepOwner = {
                            subject: diagCode === 'multibox.illegal-step' ? 'unit' : 'fullmap',
                            life: _uRec.player ? (_uRec.active ? 'playing' : _uSs === 'open' ? 'menu' : 'offline') : (_uSs === 'open' ? 'spectating' : 'offline'),
                            sockState: _uSs
                        };
                    }
                    window.lmDiagCode(diagCode, String(why).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24),
                        { stage: pair.replace(/\s*\(.*$/, '').replace(/\s*>\s*/, '-to-') },
                        { stage: 'step', outcome: 'forbidden', obj: stepObj, applied: applied ? 'yes' : 'no' }, _stepEp || undefined, _stepOwner);
                } catch (eD) { }
            }
            var w = o.warned ? o.warned(obj) : seen;
            if (!w[pair] && (!o.devOnly || devMode())) {
                w[pair] = true;
                try { console.warn(o.warn(obj, pair, why, applied)); } catch (e) { }
            }
            if (!applied) return false;
        }
        o.set(obj, next, why);
        var g = ++gen;
        if (o.event) lmStateCell._event(o.event, name, next, from, why, g);
        return true;
    }
    return Object.freeze({ name: name, to: to, ok: ok, get generation() { return gen; } });
}
/* lmSetFreeSpectate: the one writer of a connection's free spectate flag (isFreeSpectate, event-driven
 * EV-6): the main connection (ws-actions.js, ws-client.js, world-session.js, app-play-controls.js) and
 * a spect.js unit or spectator. Returns whether the flag changed; a change, and only a change, emits
 * the freeSpectateChange hook (_lmHooks) with the connection and the new value, so an owner that shows
 * the mode (LMmobile.js's free spectate button) follows it without polling. A flag not set yet
 * (undefined: a unit before its first flush) is off: setting it off writes false and is no change.
 * A classic script's top-level function: window.lmSetFreeSpectate. */
function lmSetFreeSpectate(conn: LmFreeSpectateConn | null | undefined, on: boolean): boolean {
    if (!conn) return false;
    var next = !!on, prev = conn.isFreeSpectate === true;
    var w: LmFreeSpectateWrite = conn; w.isFreeSpectate = next; /* the one write: readonly on LmConnection, Spect */
    if (prev === next) return false;
    var H = window._lmHooks;
    if (H && H.has('freeSpectateChange')) H.emit('freeSpectateChange', { conn: conn, on: next });
    return true;
}
/* lmSetAutoPlay: the one writer of window.autoPlay (event-driven EV-6): application.setAutoPlay
 * (app-visibility.js, the J key and the phone's AI button) and the ?autoplayer= launch (auto-join.js).
 * Every set to off clears the 'autoplay' session overrides of setting-writer.js (the launch settings of
 * auto-join.js) (STATE-10); autoplay forces no display (#129 AP-07: it reads the server's record of each
 * cell, not the drawn masses and names). Returns whether the value changed; a change, and only a change, emits the
 * autoPlayChange hook (_lmHooks), so LMmobile.js's AI and Pause buttons follow it without polling.
 * A classic script's top-level function: window.lmSetAutoPlay. */
function lmSetAutoPlay(on: boolean): boolean {
    var next = !!on, prev = window.autoPlay === true;
    /* delt.io: autoplay is never switched on there (owner 2026-12-15, protocols/deltio.js noAuto: logged once) */
    if (next && window.lmDeltio && window.lmDeltio.noAuto('autoplay')) {
        next = false;
        if (typeof toastr !== 'undefined' && typeof lmT === 'function') toastr.warning(lmT('game2.deltioNoAuto'));
    }
    window.autoPlay = next; /* the one write */
    if (!next && typeof lmSettingsClearOverrides === 'function') lmSettingsClearOverrides('autoplay');
    if (prev === next) return false;
    var H = window._lmHooks;
    if (H && H.has('autoPlayChange')) H.emit('autoPlayChange', { on: next });
    return true;
}

var legendmod: LmConnection = window.legendmod = (window.legendmod && typeof window.legendmod === 'object') ? window.legendmod : (({}) as LmConnection);
if (window.ogario && window.ogario !== legendmod) {
    try { Object.assign(legendmod, window.ogario); } catch (e) { }
}
var ogario: LmConnection = window.ogario = legendmod;
/* application, Settings, drawRender, hotkeysSetup, core: made empty here (when absent) and filled by
 * the files of their areas (the app files, settings-theme.js, the render files, hotkeys-setup.js,
 * core-init.js), whose members their domain types declare (LmApplication, LmSettingsTheme,
 * DrawRender, LmHotkeysSetup, LmCore). blank() is the one cast: it names the object those files
 * complete before anything calls it. */
var application: Window['application'], Settings: LmSettingsTheme, drawRender: DrawRender, hotkeysSetup: LmHotkeysSetup, core: LmCore;
(function () {
    function blank<T extends object>(): T { return ({}) as T; }
    application = window.application = window.application || blank<Window['application']>();
    Settings = window.Settings = window.Settings || blank<LmSettingsTheme>();
    drawRender = window.drawRender = window.legendmod2 = window.drawRender || blank<DrawRender>();
    hotkeysSetup = window.hotkeysSetup = window.legendmod6 = window.hotkeysSetup || blank<LmHotkeysSetup>();
    core = window.core = window.core || blank<LmCore>();
})();
window._lmMergeDescriptors = function (target, source) {
    if (!target || !source) return target;
    Object.defineProperties(target, Object.getOwnPropertyDescriptors(source));
    return target;
};
/* lmSpects: the one owner of window.spects, the spect.js connections (multibox units, Full Map
 * tiles, the in-game spectator) (centralized-state STATE-12). The array is made below, by the first
 * core module, and never replaced: every change is in place, so a reference held across a flush or
 * a reconcile (var spects of spect.js and mb-players.js, a script's) stays the live list. Each method
 * reads window.spects when it is called. add: appends a connection not in it yet; remove: takes one
 * out; retain: keeps the entries pred accepts and drops the nulls (pred runs once for each entry of
 * a copy taken first, so a connection a close inside pred adds stays and one it removes stays
 * removed; a pred that throws keeps its entry, the list is still compacted and the error goes on);
 * clear: empties it. lastWhy: the reason of the last retain or clear. window.lmSpects. */
var lmSpects: LmSpectsOwner = window.lmSpects = {
    lastWhy: '',
    add(s: Spect): boolean {
        var a = window.spects;
        if (!s || a.indexOf(s) !== -1) return false;
        a.push(s);
        return true;
    },
    remove(s: object | null | undefined): boolean {
        var a = window.spects;
        for (var i = 0; s && i < a.length; i++) {
            if (a[i] === s) { a.splice(i, 1); return true; }
        }
        return false;
    },
    retain(pred: (s: Spect) => boolean, why: string): number {
        var a = window.spects, snap = a.slice(), drop: Spect[] = [], i, n = 0, s;
        lmSpects.lastWhy = why;
        try {
            for (i = 0; i < snap.length; i++) {
                s = snap[i];
                if (s && !pred(s)) drop.push(s);
            }
        } finally {
            for (i = 0; i < a.length; i++) {
                s = a[i];
                if (s && drop.indexOf(s) === -1) a[n++] = s;
            }
            i = a.length - n;
            a.length = n;
        }
        return i;
    },
    clear(why: string): void {
        lmSpects.lastWhy = why;
        window.spects.length = 0;
    }
};
window.spects = window.spects || [];
window._lmCore_boot_lib_guard = true;
