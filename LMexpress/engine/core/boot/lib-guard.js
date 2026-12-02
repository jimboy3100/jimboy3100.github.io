// @ts-check
/* lib-guard.js — Library guards, console ad filter, LMEvents bus & core engine object setup.
 * Extracted from LMexpress/engine/ogario.v4.js (L1-L224).
 */
/* Library guard. On agar.io the extension writes play.html with document.write, and Chrome may
 * refuse such cross-site parser-blocking scripts on a slow connection ("A parser-blocking, cross
 * site script ... invoked via document.write"). A missing plugin then stopped the whole start
 * ($(...).perfectScrollbar is not a function). Missing plugins get a stand-in that remembers its
 * calls, the real file is loaded with a normal (non-blocking) script tag, and the remembered calls
 * are replayed on it once it is there. With every library present this does nothing. */
(function () {
    var $ = window.jQuery;
    var base = 'https://www.legendmod.ml/LMexpress/vendor/';
    var ver = window.OgVer ? '?v=' + window.OgVer : '';
    /** @type {Record<string, ((ok: unknown) => void)[]>} callbacks awaiting a file */
    var loading = Object.create(null);
    /** @type {Record<string, boolean>} terminal results, no retained callback references */
    var settled = Object.create(null);
    /**
     * @param {string} file
     * @param {(ok: unknown) => void} done
     */
    function load(file, done) {
        if (Object.prototype.hasOwnProperty.call(settled, file)) {
            try { done(settled[file]); } catch (er) { console.warn('[LM] ' + file + ':', er); }
            return;
        }
        if (loading[file]) { loading[file].push(done); return; }
        var pending = loading[file] = [done];
        /** @type {HTMLScriptElement | null} */
        var s = null;
        /** @param {boolean} ok */
        function finish(ok) {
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
            s.onload = s.onerror = function (e) { finish(!!e && /** @type {Event} */ (e).type === 'load'); };
            (document.head || document.documentElement).appendChild(s);
        } catch (e) { finish(false); }
    }
    window._lmLibGuardLoad = load;
    if (!$ || !$.fn) return;
    /* jQuery plugins used while the mod starts: name -> file */
    /** @type {Record<string, string>} */
    var plugins = { perfectScrollbar: 'perfect-scrollbar.jquery.min.js', colorpicker: 'bootstrap-colorpicker.min.js', rangeslider: 'rangeslider.min.js', tooltip: 'bootstrap-3.4.1.min.js', popover: 'bootstrap-3.4.1.min.js', modal: 'bootstrap-3.4.1.min.js' };
    Object.keys(plugins).forEach(function (name) {
        if (typeof $.fn[name] === 'function') return;
        /** @type {[any, any[]][]} the jQuery collection (untyped library) and the arguments of each call */
        var calls = [];
        var ps = name === 'perfectScrollbar', awaiting = true;
        /** @this {any} the jQuery collection the plugin is called on (untyped library) */
        var stand = function () {
            if (awaiting) calls.push([this, Array.prototype.slice.call(arguments)]);
            /* until the real scrollbar is there (or when it never comes) the box scrolls natively:
             * without it the settings list had no overflow rule and ran thousands of px over the footer */
            if (ps && this && this.toggleClass) {
                var a0 = arguments[0];
                this.toggleClass('lm-ps-native', a0 !== 'destroy');
                if (a0 && typeof a0 === 'object' && a0.suppressScrollX) this.addClass('lm-ps-native-y');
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
            if (!ok || typeof real !== 'function' || real._lmStandIn) { calls.length = 0; return; }
            /* the real plugin hides the native scrollbar itself (.ps-container): no second scrollbar */
            if (ps) calls.forEach(function (c) { try { c[0].removeClass('lm-ps-native lm-ps-native-y'); } catch (er) { } });
            calls.forEach(function (c) { try { real.apply(c[0], c[1]); } catch (er) { } });
            calls.length = 0;
        });
    });
    /* globals the mod uses at start */
    if (typeof window.toastr === 'undefined') {
        /** @type {[string, any[]][]} toastr method and its arguments (untyped library) */
        var queued = [];
        var awaitingToast = true;
        /** @type {Record<string, unknown>} */
        var t = {};
        ['info', 'success', 'warning', 'error'].forEach(function (m) { t[m] = function () { if (awaitingToast) queued.push([m, Array.prototype.slice.call(arguments)]); return $(); }; });
        t.clear = t.remove = function () { };
        t.options = {};
        t._lmStandIn = true;
        window.toastr = t;
        console.warn('[LM] toastr was not loaded by the page: loading it again');
        load('toastr.min.js', function (ok) {
            var real = window.toastr;
            awaitingToast = false;
            if (!ok || !real || real._lmStandIn) { queued.length = 0; return; }
            try { real.options = Object.assign(real.options || {}, t.options); } catch (er) { }
            queued.forEach(function (q) { try { real[q[0]].apply(real, q[1]); } catch (er) { } });
            queued.length = 0;
        });
    }
    /* A click on a switch whose box is in a <label> (every Settings switch): Switchery sent a
     * change with the box's OLD value, then the label ticked the box and sent the real one, so
     * each click ran its setting twice, first backwards. The label's own change is the only one now. */
    /** @param {any} Sw the Switchery constructor (untyped vendor library) */
    var fixSwitchery = function (Sw) {
        var p = Sw && Sw.prototype, orig = p && p.bindClick;
        if (typeof orig !== 'function' || orig._lmLabelFix) return;
        p.bindClick = function () {
            var par = this.element && this.element.parentNode;
            if (par && par.tagName && par.tagName.toLowerCase() === 'label') return;
            return orig.apply(this, arguments);
        };
        p.bindClick._lmLabelFix = true;
    };
    fixSwitchery(window.Switchery);
    if (typeof window.Switchery === 'undefined') {
        /** @type {[Element, unknown][]} */
        var made = [];
        var awaitingSwitch = true;
        /**
         * @this {any} the stand-in instance (Switchery is an untyped vendor library)
         * @param {Element} el
         * @param {unknown} opts
         */
        var S = function (el, opts) { if (awaitingSwitch) made.push([el, opts]); this.element = el; };
        S.prototype.setPosition = S.prototype.handleOnchange = S.prototype.disable = S.prototype.enable = function () { };
        S._lmStandIn = true;
        window.Switchery = S;
        console.warn('[LM] Switchery was not loaded by the page: loading it again');
        load('switchery.min.js', function (ok) {
            var real = window.Switchery;
            awaitingSwitch = false;
            if (!ok || !real || real._lmStandIn) { made.length = 0; return; }
            fixSwitchery(real);
            made.forEach(function (m) { try { if (m[0] && m[0].parentNode) new real(m[0], m[1]); } catch (er) { } });
            made.length = 0;
        });
    }
})();
/* Suppress noisy ad-SDK console spam from agar.io's AdinPlay/prebid scripts */
(function() {
    var _adFilter = /adinplay|prebid|properlib|ads\s*by|adserver|googletag|gpt\.js/i;
    /** @type {('log' | 'warn' | 'info' | 'debug')[]} */
    var _methods = ['log', 'warn', 'info', 'debug'];
    for (var i = 0; i < _methods.length; i++) {
        (/** @param {'log' | 'warn' | 'info' | 'debug'} method */ function(method) {
            /** @type {Function} the browser's console method */
            var _orig = console[method];
            if (!_orig) return;
            console[method] = function() {
                for (var j = 0; j < arguments.length; j++) {
                    var a = arguments[j];
                    if (typeof a === 'string' && _adFilter.test(a)) return;
                }
                return _orig.apply(console, arguments);
            };
        })(_methods[i]);
    }
})();
/* LMEvents: hooks for user scripts (developers/LMEvents.md). Listeners get frozen plain
 * data, a throwing listener is logged once and never stops the game or the next listener.
 * Emit sites check _has(name) first, so nothing is built while nobody listens. */
(function () {
    if (window.LMEvents && window.LMEvents._lm === 1) return;
    var L = Object.create(null), failed = typeof WeakSet === 'function' ? new WeakSet() : null;
    /**
     * @template T
     * @param {T} o
     * @returns {T}
     */
    function freeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) freeze(o[k]);
        }
        return o;
    }
    /**
     * @param {string} name
     * @param {LmEventListener} fn
     */
    function on(name, fn) {
        if (typeof name !== 'string' || typeof fn !== 'function') return ev;
        (L[name] || (L[name] = [])).push(fn);
        return ev;
    }
    /**
     * @param {string} name
     * @param {LmEventListener} fn
     */
    function off(name, fn) {
        var a = L[name];
        if (!a) return ev;
        L[name] = a.filter(/** @param {LmEventListener} l */ function (l) { return l !== fn && l._lmOrig !== fn; });
        return ev;
    }
    /**
     * @param {string} name
     * @param {LmEventListener} fn
     */
    function once(name, fn) {
        if (typeof fn !== 'function') return ev;
        /**
         * @this {unknown}
         * @param {LmEventData} d
         */
        var w = function (d) { off(name, w); return fn.call(this, d); };
        w._lmOrig = fn;
        return on(name, w);
    }
    /** @param {string} name */
    function _has(name) {
        var a = L[name];
        return !!(a && a.length);
    }
    /* where the event comes from: 'practice' (the practice arena, LMexpress/modules/practice.js),
     * 'replay' (a recorded replay playing) or 'live' */
    function context() {
        if (window.LMPractice && window.LMPractice.on) return 'practice';
        return window._lmEvReplayOn ? 'replay' : 'live';
    }
    /**
     * @param {string} name
     * @param {LmEventData} data
     */
    function emit(name, data) {
        var a = L[name];
        /* none from the packets Replay Studio handles again to rebuild (see lmReplayChatCut) */
        if (!a || !a.length || window._lmReplayQuiet) return;
        a = a.slice();
        if (data && typeof data === 'object' && !Object.isFrozen(data) && data.context === undefined) data.context = context();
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
        /* same path and limits as typing into the chat box; false when it was not sent */
        /** @param {string | number | boolean | null | undefined} text what a user script passes (made a string) */
        sendChat: function (text) {
            var app = window.application, o = lm();
            text = String(text == null ? '' : text).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200);
            if (!text || !app || !o || typeof o.isSocketOpen !== 'function' || !o.isSocketOpen()) return false;
            if (Date.now() - _lmEvChatAt < 1000 || Date.now() - app.lastMessageSentTime < 500) return false;
            if (typeof app.lmLegendChatTooSoon === 'function' && app.lmLegendChatTooSoon()) return false;
            _lmEvChatAt = Date.now();
            var sent99 = false;
            try {
                if (!o.integrity && o.serverType !== 'sigmally' && o.serverType !== 'senpa' && $('#clantag').val() === '' && !_lmElTeamChat(o)) {
                    o.sendMessage(app.buildChat99View(text));
                    sent99 = true;
                    if (o.isLegendWorld) app._lmLegendChatLast = Date.now();
                }
                return !!app.sendChatMessage(101, text) || sent99;
            } catch (e) { return sent99; }
        },
        /** @param {string | number | boolean | null | undefined} text what a user script passes (made a string) */
        toast: function (text) {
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

/** @type {LmConnection} */
var legendmod = window.legendmod = (window.legendmod && typeof window.legendmod === 'object') ? window.legendmod : /** @type {LmConnection} */ ({});
if (window.ogario && window.ogario !== legendmod) {
    try { Object.assign(legendmod, window.ogario); } catch (e) { }
}
/** @type {LmConnection} */
var ogario = window.ogario = legendmod;
/** @type {Window['application']} */
var application = window.application = window.application || /** @type {Window['application']} */ ({});
/* Settings, drawRender, hotkeysSetup, core: filled by many files of other areas, typed there; any
 * keeps window.Settings ... what they were (the page's compatibility boundary) */
/** @type {any} */
var Settings = window.Settings = window.Settings || {};
/** @type {any} */
var drawRender = window.drawRender = window.legendmod2 = window.drawRender || {};
/** @type {any} */
var hotkeysSetup = window.hotkeysSetup = window.legendmod6 = window.hotkeysSetup || {};
/** @type {any} */
var core = window.core = window.core || {};
window._lmMergeDescriptors = function (target, source) {
    if (!target || !source) return target;
    Object.defineProperties(target, Object.getOwnPropertyDescriptors(source));
    return target;
};
window._lmCore_boot_lib_guard = true;
