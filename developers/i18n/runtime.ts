/*
 * Legend Mod translations: the runtime (window.LMi18n, window.lmT).
 *
 * Source of languages/lm-i18n.js (the mod) and lib/lm-i18n.js (the web pages): build.js copies this
 * file, puts the old-global table in for the mod, and sets SITE for the pages. Edit it here and run
 *   node developers/i18n/build.js
 * The texts are in developers/i18n/src/*.json; the per-language files languages/lm-<code>.js
 * (mod) and languages/lm-site-<code>.js (pages) only register them with LMi18n.add.
 * Keep this file ASCII: on agar.io the page is not UTF-8.
 */
(function () {
    'use strict';
    var W = window as unknown as LmI18nRuntimeWindow;
    var SITE = false; /* @SITE@ */
    var ALIASES: Record<string, string> = {}; /* @ALIASES@ */
    var VARIANTS: Record<string, string[]> = {}; /* @VARIANTS@ (the mod's copy only: every language's chat command texts) */
    if (W.LMi18n && W.LMi18n._runtime) {
        /* a second copy (the page loads both, or a script loads this again): keep the first one and
         * its dictionaries; the page copy only adds its page features */
        if (SITE && W.LMi18n._startSite) W.LMi18n._startSite();
        return;
    }
    /* languagemod number = index + 1 (the Choose Language list) */
    var CODES = ['en', 'el', 'es', 'bg', 'fr', 'ar', 'zh', 'ru', 'de', 'tr', 'pl', 'nl', 'pt', 'id', 'ja', 'it'];
    var NAMES = ['English', '\u0395\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac', 'Espa\u00f1ol', '\u0411\u044a\u043b\u0433\u0430\u0440\u0441\u043a\u0438',
        'Fran\u00e7ais', '\u0627\u0644\u0639\u0631\u0628\u064a\u0629', '\u7e41\u9ad4\u4e2d\u6587', '\u0420\u0443\u0441\u0441\u043a\u0438\u0439',
        'Deutsch', 'T\u00fcrk\u00e7e', 'Polski', 'Nederlands', 'Portugu\u00eas (Brasil)', 'Bahasa Indonesia', '\u65e5\u672c\u8a9e', 'Italiano'];
    /* www.legendmod.ml, then jsDelivr's copy of the repository (jimboy3100.github.io only redirects to
     * www.legendmod.ml; raw.githubusercontent.com serves text/plain with nosniff, which no script tag runs) */
    var HOSTS = ['https://www.legendmod.ml/', 'https://cdn.jsdelivr.net/gh/jimboy3100/jimboy3100.github.io@master/'];
    var BUNDLE = SITE ? 'site' : 'mod';
    var dicts: Record<string, Record<string, string>> = {};      /* code -> { key: text } */
    var have: Record<string, boolean> = {};                      /* 'el:mod' -> true once that file ran */
    var waiting: Record<string, (() => void)[]> = {};            /* 'el:mod' -> [callbacks] while it loads */
    var listeners: ((code: string, prev: string, from: string) => void)[] = [];
    var misses: Record<string, number> = {};
    var aliases: Record<string, string> = {};
    var current = 'en';
    var wanted: string | null = null;
    var langReqSeq = 0;
    var appliedSeq = 0;
    var explicitReqCount = 0;
    var pendingPublishCode: string | null = null;
    var memoryChosen: string | null = null;

    var cs = document.currentScript as HTMLScriptElement | null;
    /* the files this page needs per language: the mod: 'mod' (lm-<code>.js); a web page: 'site' (texts
     * shared by the pages, lm-site-<code>.js) and its own areas named in the script tag,
     * data-areas="site-index" -> lm-site-index-<code>.js (from developers/i18n/src/site-index.json);
     * data-areas may also name 'mod' for a page that shows the mod's texts */
    var bundles = (function () {
        var b = cs && cs.getAttribute && cs.getAttribute('data-areas');
        var list = b ? b.split(/[\s,]+/).filter(function (x) { return /^(mod|site(-[a-z0-9-]+)?)$/.test(x); }) : [];
        if (list.indexOf(BUNDLE) < 0) list.unshift(BUNDLE);
        return list;
    })();

    function toCode(x: unknown): string | null {
        if (x == null) return null;
        var s = String(x).toLowerCase();
        if (CODES.indexOf(s) >= 0) return s;
        var n = parseInt(s, 10);
        if (n >= 1 && n <= CODES.length && String(n) === s) return CODES[n - 1];
        var two = s.slice(0, 2);
        return CODES.indexOf(two) >= 0 ? two : null;
    }
    function stored(): string | null {
        try { return toCode(W.localStorage.getItem('languagemod')); } catch (e) { return null; }
    }
    function versionedSave(): ((raw: string) => boolean) | undefined {
        return W.LM && W.LM.settings && W.LM.settings.syncV2SaveLanguage;
    }
    function save(code: string, notifySync?: boolean): boolean {
        var nextVal = String(CODES.indexOf(code) + 1);
        var v2 = versionedSave();
        if (v2) {
            /* Boot and incoming legacy traffic have no user-edit provenance. */
            if (!notifySync) return stored() === code;
            try {
                if (!v2(nextVal)) return false;
                memoryChosen = code;
                return true;
            } catch (eV2) { return false; }
        }
        memoryChosen = code;
        var prevVal: string | null = null;
        if (notifySync) { try { prevVal = W.localStorage.getItem('languagemod'); } catch (eGet) { } }
        try {
            W.localStorage.setItem('languagemod', nextVal);
            if (notifySync && prevVal !== nextVal && W.LM && W.LM.settings && typeof W.LM.settings.syncPushNow === 'function') {
                W.LM.settings.syncPushNow(false);
            }
        } catch (e) { }
        return true; // legacy persistence remains best-effort
    }
    /* the first supported language of the browser's list (navigator.languages in order, then navigator.language:
     * "uk, ru" -> ru, "el-GR" -> el), else null (the same rule as play.html's loading screen) */
    function browserLang(): string | null {
        var nav = (W.navigator || {}) as { languages?: readonly string[]; language?: string; userLanguage?: string };
        var list: unknown[] = [];
        try { if (nav.languages && nav.languages.length) list = Array.prototype.slice.call(nav.languages); } catch (e) { }
        list.push(nav.language, nav.userLanguage);
        for (var i = 0; i < list.length; i++) {
            var two = String(list[i] || '').slice(0, 2).toLowerCase();
            if (!/^[a-z]{2}$/.test(two)) continue;
            /* older Android WebViews report Indonesian with the old code "in" */
            var code = toCode(two === 'in' ? 'id' : two);
            if (code) return code;
        }
        return null;
    }
    function own(o: object, k: string): boolean { return Object.prototype.hasOwnProperty.call(o, k); }

    /* the text of key in code, else English; undefined when neither has it */
    function lookup(key: string, code: string): string | undefined {
        var d = dicts[code];
        if (d && own(d, key) && d[key] !== '') return d[key];
        d = dicts['en'];
        if (d && own(d, key)) return d[key];
        return undefined;
    }
    function format(s: string, vars?: unknown): string {
        if (vars == null) return s;
        var bag = (typeof vars === 'object' ? vars : [vars]) as Record<string, unknown>;
        return s.replace(/\{([A-Za-z0-9_]+)\}/g, function (m, name) {
            return own(bag, name) && bag[name] != null ? String(bag[name]) : m;
        });
    }
    /* lmT(key, vars): the text in the chosen language, else English, else the key itself (counted as
     * a miss: LMi18n.missing()). Callers that pass their own English check for "=== key". vars: an
     * array for {0} {1}, an object for {name}, or one value for {0}. */
    function t(key: string, vars?: unknown): string {
        var s = lookup(key, current);
        if (s === undefined) {
            misses[key] = (misses[key] || 0) + 1;
            return String(key);
        }
        return format(String(s), vars);
    }
    (t as LmRuntimeTranslator)._lmi18n = 1;

    /* the old language-pack globals (Languageletter0, Premadeletter12, translator...) follow the language */
    function exportGlobals(): void {
        for (var name in aliases) {
            if (!own(aliases, name)) continue;
            var s = lookup(aliases[name], current);
            if (s !== undefined) W[name] = s;
        }
    }
    /* listeners get (code, prev, from): from is 'peer' when another Legend site passed this language (see echo).
     * seq: the applied transition sequence; a listener that asks for another language (or forces a repaint)
     * ends this delivery, while a same-language no-op call lets remaining listeners hear this change (#146 RA-20-08) */
    function fire(code: string, prev: string, seq: number): void {
        var list = listeners.slice(), from = echo && echo.code === code ? 'peer' : '';
        for (var i = 0; i < list.length && seq === appliedSeq && wanted === code; i++) {
            try { list[i](code, prev, from); } catch (e) { if (W.console) console.error('[LMi18n] onChange', e); }
        }
    }

    function add(codeInput: unknown, dict: Record<string, string> | null | undefined, bundle?: string): void {
        var code = toCode(codeInput);
        if (!code || !dict) return;
        var d = dicts[code] || (dicts[code] = {});
        for (var k in dict) if (own(dict, k)) d[k] = dict[k];
        if (bundle) markLoaded(code, bundle);
        if (code === current || code === 'en') exportGlobals();
    }
    /* a module's own table: { key: { en: '..', el: '..' } } or { key: ['en text', 'el text', ...] }
     * (array order = CODES). Keys must be namespaced ("mymodule.title"). */
    function table(map: Record<string, string[] | Record<string, string>>): void {
        for (var k in map) {
            if (!own(map, k)) continue;
            var row = map[k];
            for (var i = 0; i < CODES.length; i++) {
                var v = Array.isArray(row) ? row[i] : row && row[CODES[i]];
                if (typeof v === 'string' && v !== '') {
                    var one: Record<string, string> = {};
                    one[k] = v;
                    add(CODES[i], one);
                }
            }
        }
    }
    function markLoaded(code: string, bundle: string): void {
        var id = code + ':' + bundle;
        have[id] = true;
        finishLoad(id);
    }
    function finishLoad(id: string): void {
        var cbs = waiting[id];
        delete waiting[id];
        if (cbs) for (var i = 0; i < cbs.length; i++) { try { cbs[i](); } catch (e) { } }
    }
    function fileFor(code: string, bundle: string): string { return 'lm-' + (bundle === 'mod' ? '' : bundle + '-') + code + '.js'; }
    function urlFor(code: string, bundle: string, host?: string): string { return (host || HOSTS[0]) + 'languages/' + fileFor(code, bundle); }

    /* loads one language file (absolute URL, utf-8: on agar.io relative URLs point at agar.io and the
     * page is not UTF-8); www.legendmod.ml first, then the jsDelivr copy; cb runs either way */
    function loadOne(code: string, bundle: string, cb: () => void): void {
        var id = code + ':' + bundle;
        if (have[id]) { cb(); return; }
        if (waiting[id]) { waiting[id].push(cb); return; }
        waiting[id] = [cb];
        var ATTEMPT_TIMEOUT_MS = 8000;
        var tryHost = function (i: number): void {
            var s = document.createElement('script');
            var settled = false;
            s.charset = 'utf-8';
            s.src = urlFor(code, bundle, HOSTS[i]);
            var timer = setTimeout(function () { failed(); }, ATTEMPT_TIMEOUT_MS);
            var failed = function (): void {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                s.onload = s.onerror = null;
                if (s.parentNode) s.parentNode.removeChild(s);
                if (have[id]) { finishLoad(id); return; }
                if (i + 1 < HOSTS.length) tryHost(i + 1);
                else finishLoad(id); /* fallback now, but allow a later retry */
            };
            s.onerror = failed;
            /* HTTP success is not proof that a dictionary registered (stale or invalid script). */
            s.onload = function () {
                if (settled) return;
                if (have[id]) { settled = true; clearTimeout(timer); finishLoad(id); }
                else failed();
            };
            (document.head || document.documentElement).appendChild(s);
        };
        tryHost(0);
    }
    /* loads what code needs (English too, the fallback) for this page's bundles */
    function load(codeInput?: unknown, cb?: () => void): void {
        var code = toCode(codeInput) || 'en';
        var need: [string, string][] = [];
        for (var i = 0; i < bundles.length; i++) {
            need.push(['en', bundles[i]]);
            if (code !== 'en') need.push([code, bundles[i]]);
        }
        var left = need.length;
        var one = function (): void { if (--left === 0 && cb) cb(); };
        if (!left) { if (cb) cb(); return; }
        for (var j = 0; j < need.length; j++) loadOne(need[j][0], need[j][1], one);
    }
    function loaded(code: string, bundle?: string): boolean { return !!have[(toCode(code) || code) + ':' + (bundle || BUNDLE)]; }

    function setDocLang(): void {
        var h = document.documentElement;
        if (!h) return;
        h.setAttribute('lang', current === 'zh' ? 'zh-Hant' : current === 'pt' ? 'pt-BR' : current);
        /* the game page keeps its layout left to right (canvas, HUD); the web pages turn around */
        if (SITE) h.setAttribute('dir', current === 'ar' ? 'rtl' : 'ltr');
    }

    /* setLang(numberOrCode, { save: false }): switches the language, loads its file when needed,
     * then updates the old globals, runs the onChange listeners and LMi18n.apply(document).
     * Saved to localStorage 'languagemod' unless save is false. cb runs when everything is applied:
     * cb(code, ok), ok false when a file of code could not be loaded (both hosts failed or timed out:
     * its texts show in English; the next setLang of it tries again) (#146 LM-SOFT-LANG-01). */
    function setLang(x: unknown, opts?: LmSetLangOpts | ((code: string, ok?: boolean) => void) | null, cb?: (code: string, ok?: boolean) => void): boolean {
        var options: LmSetLangOpts | null | undefined;
        if (typeof opts === 'function') { cb = opts; options = null; }
        else { options = opts; }
        var maybeCode = toCode(x);
        if (!maybeCode) return false;
        var code: string = maybeCode;
        if (!options || !options._boot) explicitReqCount++;
        /* an explicit choice that is new (none saved, or another one): kept pending across duplicate
         * requests and force repaints so delayed dictionaries still publish once (#146 LM-B88 / RA-20-04) */
        var isExplicitSave = !options || options.save !== false;
        if (isExplicitSave) {
            var changedChoice = chosen() !== String(CODES.indexOf(code) + 1);
            if (!save(code, !(options && options._boot))) return false;
            if (changedChoice) pendingPublishCode = code;
        } else if (pendingPublishCode && pendingPublishCode !== code) {
            pendingPublishCode = null;
        }
        wanted = code;
        var mySeq = ++langReqSeq;
        var incomplete = bundles.some(function (b) { return !loaded(code!, b) || !loaded('en', b); });
        load(code, function () {
            /* two quick changes or ABA requests: only the latest request sequence counts (WEB-093). */
            if (mySeq !== langReqSeq || wanted !== code) return;
            var prev = current;
            current = code;
            setDocLang();
            exportGlobals();
            var ok = bundles.every(function (b) { return loaded(code!, b); });
            var shouldFire = prev !== code || !!(options && options.force) || (incomplete && ok && bundles.every(function (b) { return loaded('en', b); }));
            var fireSeq = shouldFire ? ++appliedSeq : appliedSeq;
            if (shouldFire) fire(code, prev, fireSeq);
            /* a listener asked for another language or forced repaint (#146 LM-B87 / RA-20-08): that request applies */
            if (wanted !== code || fireSeq !== appliedSeq) return;
            if (pendingPublishCode === code) {
                pendingPublishCode = null;
                publishChoice(code);
            } else if (prev === code && echo && echo.code === code) {
                echo = null;
            }
            if (document.body) apply(document);
            if (cb) cb(code, ok);
        });
        return true;
    }

    var ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'value', 'data-original-title'];
    var SELECTOR = '[data-i18n],[data-i18n-html]' + ATTRS.map(function (a) { return ',[data-i18n-' + a + ']'; }).join('');
    /* Fills elements marked in the HTML (pages, and menus built by the mod):
     *   data-i18n="key"        text (the element should hold only the text)
     *   data-i18n-html="key"   HTML: for texts from the packs only (trusted), never player input
     *   data-i18n-title / -placeholder / -aria-label / -alt / -value / -data-original-title="key"   that attribute (a title also
     *                          updates Bootstrap's data-original-title tooltip copy)
     *   data-i18n-vars='{"0":"5"}'   values for {0} / {name}
     * A key the packs do not have leaves the element as it is (its English stays). */
    function apply(root?: ParentNode | Element | Document | null): number {
        var scope = (root || document) as Element;
        if (!scope.querySelectorAll) return 0;
        var list = Array.prototype.slice.call(scope.querySelectorAll(SELECTOR)) as Element[];
        if (scope.matches && scope.matches(SELECTOR)) list.unshift(scope);
        var n = 0;
        for (var i = 0; i < list.length; i++) {
            var el = list[i], vars: unknown = null, k: string | null, s: string | undefined;
            var vj = el.getAttribute('data-i18n-vars');
            if (vj) { try { vars = JSON.parse(vj); } catch (e) { vars = null; } }
            if ((k = el.getAttribute('data-i18n')) && (s = lookup(k, current)) !== undefined) {
                s = format(String(s), vars);
                if (el.textContent !== s) el.textContent = s;
                n++;
            } else if (k) misses[k] = (misses[k] || 0) + 1;
            if ((k = el.getAttribute('data-i18n-html')) && (s = lookup(k, current)) !== undefined) {
                s = format(String(s), vars);
                if (el.innerHTML !== s) el.innerHTML = s;
                n++;
            } else if (k) misses[k] = (misses[k] || 0) + 1;
            for (var a = 0; a < ATTRS.length; a++) {
                k = el.getAttribute('data-i18n-' + ATTRS[a]);
                if (!k) continue;
                s = lookup(k, current);
                if (s === undefined) { misses[k] = (misses[k] || 0) + 1; continue; }
                s = format(String(s), vars);
                if (ATTRS[a] === 'value') (el as HTMLInputElement).value = s;
                el.setAttribute(ATTRS[a], s);
                if (ATTRS[a] === 'title' && el.hasAttribute('data-original-title')) el.setAttribute('data-original-title', s);
                n++;
            }
        }
        return n;
    }

    /* every text whose key starts with prefix, without it: prefixed('settings.') is textLanguage */
    function prefixed(prefix: string, code?: string): Record<string, string> {
        var resolved = toCode(code) || current;
        var out: Record<string, string> = {}, k: string, en = dicts['en'] || {}, d = dicts[resolved] || {};
        for (k in en) if (own(en, k) && k.indexOf(prefix) === 0) out[k.slice(prefix.length)] = en[k];
        if (resolved !== 'en') for (k in d) if (own(d, k) && k.indexOf(prefix) === 0 && d[k] !== '') out[k.slice(prefix.length)] = d[k];
        return out;
    }

    function onChange(fn: (code: string, prev: string, from: string) => void): () => void {
        if (typeof fn !== 'function') return function () { };
        listeners.push(fn);
        return function () { var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
    }
    function alias(map: Record<string, string>): void {
        for (var k in map) if (own(map, k)) aliases[k] = map[k];
        exportGlobals();
    }

    var api: LmI18nRuntimeObj = {
        _runtime: 1,
        codes: CODES.slice(),
        names: NAMES.slice(),
        t: t,
        lang: function () { return current; },
        num: function () { return String(CODES.indexOf(current) + 1); },
        dir: function (code?: string) { return (toCode(code) || current) === 'ar' ? 'rtl' : 'ltr'; },
        has: function (key: string, code?: string) { var d = dicts[toCode(code) || 'en']; return !!(d && own(d, key)); },
        code: toCode,
        add: add,
        table: table,
        alias: alias,
        load: load,
        loaded: loaded,
        url: function (code?: string, bundle?: string) { return urlFor(toCode(code) || 'en', bundle || BUNDLE); },
        setLang: setLang,
        apply: apply,
        onChange: onChange,
        prefixed: prefixed,
        variants: function (key: string) { return own(VARIANTS, key) ? VARIANTS[key].slice() : []; }, /* @VARIANTS-API@ (mod only) the distinct texts of a chat command key in all languages, English first */
        format: format,
        /* fn runs once the current language's files (and English) are there: for texts a page's own
         * script builds (lmT before that returns the key) */
        ready: function (fn: () => void) { load(current, fn); },
        missing: function () { var o: Record<string, number> = {}; for (var k in misses) if (own(misses, k)) o[k] = misses[k]; return o; },
        /* the language files call this (they may run before this file: see _lmI18nQueue) */
        _drain: function () {
            var q: [string, string, Record<string, string>][] = Array.isArray(W._lmI18nQueue) ? W._lmI18nQueue : [];
            W._lmI18nQueue = { push: function (e: [string, string, Record<string, string>]) { add(e[0], e[2], e[1]); return 0; } };
            for (var i = 0; i < q.length; i++) add(q[i][0], q[i][2], q[i][1]);
        }
    };
    W.LMi18n = api;
    /* keep a lmT another script defined only when there is none */
    if (typeof W.lmT !== 'function' || !(W.lmT as LmRuntimeTranslator)._lmi18n) { W.lmT = t; }

    alias(ALIASES);
    api._drain();

    /* The language Legend Mod passed with the Theme Bridge (#lm= / ?lm= base64 JSON {..., lang: n},
     * or a postMessage {type: 'lm-theme', theme: {..., lang: n}}): agar.io's storage is not visible here */
    function fromBridge(): string | null {
        var m = /[#&?]lm=([^&]+)/.exec((W.location.hash || '') + '&' + (W.location.search || ''));
        /* the bridge may have taken #lm= out of the address already (it keeps the page's own #anchor) */
        if (!m) {
            var B = W.lmThemeBridge;
            return B && typeof B.urlLang === 'function' ? toCode(B.urlLang() || null) : null;
        }
        if (m[1].length > 4096) return null;
        /* base64url (- and _) or the older base64 */
        try { var d = JSON.parse(atob(decodeURIComponent(m[1]).replace(/-/g, '+').replace(/_/g, '/'))) as { lang?: unknown } | null; return d && toCode(d.lang); } catch (e) { return null; }
    }
    /* an #lm= value that holds only { lang: 1-16 } (another Legend site's link), not a Theme Bridge theme */
    function langOnly(tok: string): boolean {
        if (!tok || tok.length > 64) return false;
        try {
            var d = JSON.parse(atob(decodeURIComponent(tok).replace(/-/g, '+').replace(/_/g, '/'))) as { lang?: unknown } | null;
            return !!d && typeof d === 'object' && Object.keys(d).length === 1 && langNum(d.lang) !== null;
        } catch (e) { return false; }
    }
    /* #lm= that carries only the language: taken out of the address after reading */
    function dropLangToken(): void {
        try {
            var h = (W.location.hash || '').replace(/^#/, '');
            if (!/(^|&)lm=/.test(h) || !W.history || !W.history.replaceState) return;
            var rest: string[] = [], only = false;
            h.split('&').forEach(function (p) {
                if (p.indexOf('lm=') !== 0) { if (p) rest.push(p); return; }
                only = langOnly(p.slice(3));
                if (!only) rest.push(p);
            });
            if (only) W.history.replaceState(W.history.state, '', W.location.pathname + W.location.search + (rest.length ? '#' + rest.join('&') : ''));
        } catch (e) { }
    }
    function pick(): string {
        var b = fromBridge();
        if (b) { save(b); dropLangToken(); return b; }
        return stored() || browserLang() || 'en';
    }
    /* [data-lm-lang-picker]: a list of the supported languages (native names, Choose Language numbers) that
     * switches the language; data-lm-lang-picker="manual" only shows the choice (the page reads
     * select.lm-lang-select's value, e.g. an OK button). The mod calls LMi18n.renderPickers(root). */
    function renderPickers(root?: ParentNode | Element | null): void {
        var els = (root || document).querySelectorAll('[data-lm-lang-picker]');
        for (var i = 0; i < els.length; i++) {
            var box = els[i], sel = box.querySelector('select.lm-lang-select') as HTMLSelectElement | null;
            if (!sel) {
                sel = document.createElement('select');
                sel.className = 'lm-lang-select';
                /* its name for screen readers, set again by apply() */
                var nameKey = SITE ? 'site.language' : 'pack.chooseALanguage';
                sel.setAttribute('data-i18n-aria-label', nameKey);
                var label = lookup(nameKey, current);
                if (label !== undefined) sel.setAttribute('aria-label', label);
                for (var j = 0; j < CODES.length; j++) {
                    var o = document.createElement('option');
                    o.value = String(j + 1);
                    o.textContent = NAMES[j];
                    o.setAttribute('lang', CODES[j] === 'pt' ? 'pt-BR' : CODES[j] === 'zh' ? 'zh-Hant' : CODES[j]);
                    sel.appendChild(o);
                }
                if (box.getAttribute('data-lm-lang-picker') !== 'manual') sel.addEventListener('change', function (this: HTMLSelectElement) { setLang(this.value); });
                box.appendChild(sel);
                sel.value = api.num();
            } else if (box.getAttribute('data-lm-lang-picker') !== 'manual') sel.value = api.num();
        }
    }
    api.renderPickers = renderPickers;

    /* ---------- the language across Legend sites (www.legendmod.ml, expanding.land, help.expanding.land) ----------
     * Their storage is separate, so a language the visitor chose (saved) is passed on explicitly, and nothing else:
     * a message { type: 'lm-lang', lang: 1-16 } to the embedding window and to iframes marked data-lm-lang-frame,
     * always to their exact origin, and #lm= { lang } on links to the other sites. Accepted only from those
     * windows and these origins; nothing else in the message is read. */
    var PEERS = ['https://www.legendmod.ml', 'https://jimboy3100.github.io', 'https://expanding.land', 'https://help.expanding.land'];
    function originOf(url: string): string { try { return new URL(url, W.location.href).origin; } catch (e) { return ''; } }
    /* GitHub Pages sends every jimboy3100.github.io address on to www.legendmod.ml (CNAME): a frame with such an
     * address runs on www.legendmod.ml, so that is the origin it is told with and the one its messages come from */
    function frameOrigin(f: HTMLIFrameElement): string { var o = originOf(f.getAttribute('src') || ''); return o === 'https://jimboy3100.github.io' ? 'https://www.legendmod.ml' : o; }
    function langNum(v: unknown): string | null { var s = String(v); return /^(?:[1-9]|1[0-6])$/.test(s) ? s : null; }
    /* the chosen (saved) language number, or null while the page only follows the browser */
    function chosen(): string | null { var c = memoryChosen || stored(); return c ? String(CODES.indexOf(c) + 1) : null; }
    api.chosen = chosen;
    function tell(win: Window | null | undefined, origin: string, n: string | null): void {
        if (versionedSave() || !win || !n || PEERS.indexOf(origin) < 0 || origin === W.location.origin) return;
        try { win.postMessage({ type: 'lm-lang', lang: Number(n) }, origin); } catch (e) { }
    }
    function parentOrigin(): string {
        var o = '';
        try { var a = (W.location as unknown as { ancestorOrigins?: DOMStringList }).ancestorOrigins; if (a && a.length) o = a[0]; } catch (e) { }
        return o || originOf(document.referrer || '');
    }
    function frames(): HTMLIFrameElement[] { return document.querySelectorAll ? Array.prototype.slice.call(document.querySelectorAll('iframe[data-lm-lang-frame]')) as HTMLIFrameElement[] : []; }
    function tellFrame(f: HTMLIFrameElement | null, n: string | null): void { if (f && f.contentWindow) tell(f.contentWindow, frameOrigin(f), n); }
    function fromFrame(src: MessageEventSource): HTMLIFrameElement | null {
        var list = frames();
        for (var i = 0; i < list.length; i++) if (list[i].contentWindow === src) return list[i];
        return null;
    }
    /* { code, win }: the language just received from win; it is not sent back there (two quick choices would
     * otherwise come back out of order and keep both windows switching between them) */
    var echo: { code: string; win: MessageEventSource } | null = null;
    function crossSite(): void {
        W.addEventListener('message', function (ev: MessageEvent) {
            var d = ev && (ev.data as { type?: unknown; lang?: unknown } | null);
            if (versionedSave() || !d || typeof d !== 'object' || d.type !== 'lm-lang' || PEERS.indexOf(ev.origin) < 0) return;
            var src = ev.source, frame = SITE && src ? fromFrame(src) : null;
            if (!src || !((W.parent !== W && src === W.parent) || (SITE && src === W.opener) || frame)) return;
            /* a frame only speaks for the origin its address points to */
            if (frame && frameOrigin(frame) !== ev.origin) return;
            var n = langNum(d.lang);
            if (!n) return;
            var targetCode = CODES[Number(n) - 1];
            var targetIntent = wanted || current;
            if (targetCode !== targetIntent) { echo = { code: targetCode, win: src }; setLang(n); }
            else { save(targetCode); }
        });
        /* a choice made here goes to the other windows (not the start-up language, not a browser fallback) */
        onChange(function (code, prev) {
            if (code === prev) return;
            if (pendingPublishCode === code) pendingPublishCode = null;
            publishChoice(code);
        });
    }
    /* the chosen language code to the other windows: not back to the window it came from (echo) */
    function publishChoice(code: string): void {
        var n = chosen(), from = echo && echo.code === code ? echo.win : null;
        echo = null;
        if (!n || CODES[Number(n) - 1] !== code) return;
        if (W.parent !== W && W.parent !== from) tell(W.parent, parentOrigin(), n);
        if (SITE) { var list = frames(); for (var i = 0; i < list.length; i++) if (list[i].contentWindow !== from) tellFrame(list[i], n); }
    }
    crossSite();
    api._peers = PEERS.slice();
    api._acted = function () { return explicitReqCount; };

    if (!SITE) {
        /* the game page: a language passed with the Theme Bridge (#lm= in its address, saved), else the one
         * chosen in Legend Mod; never chosen: the browser's language, else English. That one is not saved:
         * it follows the browser until the player picks one. */
        current = fromBridge() || stored() || browserLang() || 'en';
        if (fromBridge()) save(current);
        onChange(function () { renderPickers(document); });
        setDocLang();
        exportGlobals();
        /* its file must be there before the mod's scripts run: written into the page right after
         * this script while the page is still being parsed (www.legendmod.ml normally, agar.io through
         * document.write); else (loaded later) it comes asynchronously and is applied when it is there */
        if (current !== 'en' && !have[current + ':mod']) {
            if (document.readyState === 'loading' && cs && !cs.async && !cs.defer) {
                document.write('<script src="' + urlFor(current, 'mod') + '" charset="utf-8"><\/script>');
            } else {
                setLang(current, { save: false, force: true, _boot: true });
            }
        }
        return;
    }

    /* ---------- web pages (lib/lm-i18n.js) ---------- */
    var started = false;
    api._startSite = function () {
        if (started) return;
        started = true;
        var code = pick();
        current = code;
        setDocLang();
        if (!document.getElementById('lm-i18n-css')) {
            var st = document.createElement('style');
            st.id = 'lm-i18n-css';
            /* the open list in dark text on white whatever the page's colours: it inherited the page's
             * grey text (themes page) and showed it on the browser's white list.
             * The closed list: a page whose stylesheet gives fields the page's text colour but not a
             * background (normalize.css on the home page) showed the dark theme's white text on the
             * browser's white field, so the chosen language could not be seen. Its background now follows
             * its text: black behind light text, white behind dark text (the browser's own look when the
             * page leaves the field alone). :where() keeps it below any page, mod or theme rule that
             * styles the field itself (.agario-panel select, the theme bridge, the companion's setup). */
            st.textContent = ':where(.lm-lang-select){background-color:oklch(from currentColor calc((0.565 - l) * 1000) 0 0)}' +
                '.lm-lang-select{font:inherit;font-size:.85em;padding:2px 4px;border-radius:4px;max-width:9em;cursor:pointer}' +
                '.lm-lang-select option{background-color:#fff;color:#1a1a1a}.lm-lang-select option:checked{background-color:#d3e3fd}';
            (document.head || document.documentElement).appendChild(st);
        }
        var ready = function () {
            renderPickers(document);
            apply(document);
        };
        var whenDom = function (fn: () => void): void {
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
            else fn();
        };
        if (document.readyState === 'loading' && cs && !cs.async && !cs.defer) {
            /* parsed with the page: the texts are there before it is shown (no English flash), and
             * the page's own scripts can use lmT (English too: the fallback, and lmT on an English page) */
            for (var i = 0; i < bundles.length; i++) {
                document.write('<script src="' + urlFor('en', bundles[i]) + '" charset="utf-8"><\/script>');
                if (code !== 'en') document.write('<script src="' + urlFor(code, bundles[i]) + '" charset="utf-8"><\/script>');
            }
            whenDom(function () { load(code, ready); });
        } else {
            load(code, function () { whenDom(ready); });
        }
        onChange(function () { renderPickers(document); });
        /* an embedded Legend page gets the chosen language once it has loaded (load does not bubble: capture) */
        document.addEventListener('load', function (ev) {
            var f = ev.target as HTMLIFrameElement | null;
            if (f && f.tagName === 'IFRAME' && f.hasAttribute('data-lm-lang-frame')) tellFrame(f, chosen());
        }, true);
        /* links to the other Legend sites carry the chosen language (#lm= with only { lang }) */
        var onLink = function (ev: Event): void {
            var tgt = ev.target as Element | null;
            var a = tgt && tgt.closest ? tgt.closest('a[href]') as HTMLAnchorElement | null : null, n = chosen();
            if (!a || !n) return;
            try {
                var u = new URL(a.getAttribute('href') || '', W.location.href);
                if (PEERS.indexOf(u.origin) < 0 || u.origin === W.location.origin) return;
                /* not game routes (/play, /play.html) or binary/static files (WEB-038, WEB-039) */
                if (/^\/play(?:\.html)?\/?$/i.test(u.pathname) || /\.(js|css|json|png|jpe?g|gif|webp|svg|ico|mp3|wav|ogg|woff2?|txt|zip|xml|pdf|apk|exe|dmg|msi|tar|gz)$/i.test(u.pathname)) return;
                var parts = u.hash.replace(/^#/, '').split('&'), rest: string[] = [];
                for (var i = 0; i < parts.length; i++) {
                    if (parts[i].indexOf('lm=') !== 0) { if (parts[i]) rest.push(parts[i]); continue; }
                    /* a theme from the Theme Bridge (it has the language too) stays; an older language is replaced */
                    if (!langOnly(parts[i].slice(3))) return;
                }
                var tok = btoa(JSON.stringify({ lang: Number(n) })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
                rest.push('lm=' + tok);
                u.hash = rest.join('&');
                a.href = u.href;
            } catch (e) { }
        };
        document.addEventListener('click', onLink, true);
        document.addEventListener('auxclick', onLink, true);
        document.addEventListener('contextmenu', onLink, true);
        W.addEventListener('message', function (ev: MessageEvent) {
            var d = ev && (ev.data as { type?: unknown; theme?: { lang?: unknown } | null } | null);
            if (!d || d.type !== 'lm-theme' || !d.theme) return;
            /* as lib/lm-theme-bridge.js: only from the window that opened or embeds this page, on a Legend origin */
            if (ev.source !== W.parent && ev.source !== W.opener) return;
            if (!/^https:\/\/((www\.)?legendmod\.ml|jimboy3100\.github\.io|(www\.)?agar\.io)$/.test(ev.origin) && ev.origin !== W.location.origin) return;
            /* the visitor chose Restore website theme in this tab: the game no longer changes the page */
            if (W.lmThemeBridge && typeof W.lmThemeBridge.isOff === 'function' && W.lmThemeBridge.isOff()) return;
            var c = toCode(d.theme.lang);
            /* against the language asked for last (still loading), as the lm-lang message does (#146 LM-B89:
             * the shown one let a pending older choice win over the theme's newer language) */
            if (c && c !== (wanted || current)) setLang(c, { save: false });
        });
    };
    api._startSite();

    interface LmRuntimeTranslator {
        (key: string, vars?: unknown): string;
        _lmi18n?: number;
    }
    interface LmSetLangOpts {
        save?: boolean;
        force?: boolean;
        _boot?: boolean;
    }
    interface LmI18nQueueSink {
        push(item: [string, string, Record<string, string>]): number;
    }
    interface LmI18nRuntimeObj {
        _runtime: number;
        codes: string[];
        names: string[];
        t: LmRuntimeTranslator;
        lang(): string;
        num(): string;
        dir(code?: string): string;
        has(key: string, code?: string): boolean;
        code: typeof toCode;
        add: typeof add;
        table: typeof table;
        alias: typeof alias;
        load: typeof load;
        loaded: typeof loaded;
        url(code?: string, bundle?: string): string;
        setLang: typeof setLang;
        apply: typeof apply;
        onChange: typeof onChange;
        prefixed: typeof prefixed;
        variants(key: string): string[];
        format: typeof format;
        ready(fn: () => void): void;
        missing(): Record<string, number>;
        _drain(): void;
        renderPickers?: typeof renderPickers;
        chosen?: typeof chosen;
        _peers?: string[];
        _acted?: () => number;
        _startSite?: () => void;
    }
    interface LmI18nRuntimeWindow extends Record<string, unknown> {
        LM?: { settings?: { syncPushNow?: (immediate?: boolean) => void; syncV2SaveLanguage?: (raw: string) => boolean } };
        LMi18n?: LmI18nRuntimeObj;
        _lmI18nQueue?: [string, string, Record<string, string>][] | LmI18nQueueSink;
        lmT?: LmRuntimeTranslator | ((key: string, vars?: unknown) => string);
        lmThemeBridge?: { urlLang?(): string; isOff?(): boolean };
        localStorage: Storage;
        navigator?: Navigator;
        location: Location;
        history?: History;
        console?: Console;
        parent: Window & LmI18nRuntimeWindow; /* a window too, seen the same way: W.parent !== W compares like with like (Window has no index) */
        opener: Window | null;
        addEventListener: Window['addEventListener'];
    }
})();
