// @ts-check
/* Legend Mod — Theme data serialisation (extracted from LMexpress.js L7669-7785).
 *
 * Pure functions that collect the current theme, serialise it as a base64url
 * token, and produce themed URLs for Legend pages.  No side-effects, no DOM
 * listeners — that is theme-sync.js.
 *
 * Exposes on LM.theme:
 *   ORIGINS, MAX, utf8ToBase64, themeColor, themeSafeImage,
 *   themeData, themeToken, themeQuery, themeHash, themeUrl
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js)
 */
(function () {
    'use strict';
    if (window._lmThemeDataLoaded) return;
    window._lmThemeDataLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.theme = LM.theme || {};

    /* ---- constants ----------------------------------------------------- */

    var ORIGINS = ['https://www.legendmod.ml', 'https://legendmod.ml', 'https://jimboy3100.github.io'];
    var MAX = 4000;

    /* ---- helpers -------------------------------------------------------- */

    /** UTF-8 safe base64url (btoa only handles Latin-1).
     * @param {string} str @returns {string} */
    function utf8ToBase64(str: string): string {
        try {
            return btoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, function (_, p) {
                return String.fromCharCode(parseInt(p, 16));
            })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        } catch (e) { return ''; }
    }

    /** Sanitise a CSS colour value; return default `d` on failure.
     * @param {unknown} v a settings value of any type (defaultSettings, a field); only a string is kept
     * @param {string} d @returns {string} */
    function themeColor(v: unknown, d: string): string {
        v = typeof v === 'string' ? v.trim() : '';
        return (v as string).length <= 64 && /^(#[0-9a-fA-F]{3,8}|(rgba?|hsla?)\([0-9.,%\s\/-]+\)|[a-zA-Z]{3,20})$/.test((v as string)) ? (v as string) : d;
    }

    /** Sanitise a background-image URL for embedding in a theme.
     * @param {unknown} v a settings value of any type; only a string is kept
     * @returns {string} */
    function themeSafeImage(v: unknown): string {
        if (typeof v !== 'string') return '';
        v = v.trim();
        if (!(v as string) || (v as string).length > 1024 || /[\s"'()\\\<\>\u0000-\u001f\u007f]/.test((v as string))) return '';
        var u;
        try { u = new URL((v as string)); } catch (e) { return ''; }
        if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return '';
        /** @type {string[]} */
        var q: string[] = [];
        (u.search ? u.search.slice(1).split('&') : []).forEach(function (p) {
            var kv = p.split('='), val = kv.length > 1 ? kv.slice(1).join('=') : '';
            if (/^(raw|v|ver|version|w|h|width|height|size|format|fm|fit|auto|quality|dpr)$/.test(kv[0]) && /^[A-Za-z0-9._-]{0,32}$/.test(val)) q.push(p);
        });
        u.search = q.length ? '?' + q.join('&') : '';
        u.hash = '';
        return u.href.length <= 1024 && !/[\s"'()\\\<\>]/.test(u.href) ? u.href : '';
    }

    /** Collect the full theme object from current settings + DOM (every value a string).
     * @returns {Record<string, string>} */
    function themeData(): Record<string, string> {
        var ds: Partial<LmThemeValues> | null = typeof lmThemeEffective === 'function' ? lmThemeEffective() : null;
        if (!ds) ds = typeof defaultSettings !== 'undefined' && defaultSettings ? defaultSettings : {};
        var c = themeColor;
        /** @type {Record<string, string>} */
        var d: Record<string, string> = {
            pc:  c(ds.menuPanelColor  || $('#menuPanelColor').val(),  '#00243e'),
            pc2: c(ds.menuPanelColor2 || $('#menuPanelColor2').val(), '#002f52'),
            mc:  c(ds.menuMainColor   || $('#hudMainColor').val(),    '#01d9cc'),
            tc:  c(ds.menuTextColor,   '#ffffff'),
            tc2: c(ds.menuTextColor2,  '#8096a7'),
            bg:  themeSafeImage(ds.menuBg || $('#menuBg').val() || ''),
            op:  String(ds.menuOpacity != null && isFinite(parseFloat(String(ds.menuOpacity))) ? parseFloat(String(ds.menuOpacity)) : '0.96'),
            btc: c(ds.menuBtnTextColor, '#ffffff'),
            b1:  c(ds.btn1Color,  '#018cf6'),
            b2:  c(ds.btn2Color,  '#00b9e8'),
            b3:  c(ds.btn3Color,  '#8d5fe6'),
            b4:  c(ds.btn4Color,  '#bf00aa'),
            b1b: c(ds.btn1Color2, '#0176ce'),
            b2b: c(ds.btn2Color2, '#0099c0'),
            b3b: c(ds.btn3Color2, '#814ee3'),
            b4b: c(ds.btn4Color2, '#a80096'),
            hm:  c(ds.hudMainColor,   '#01d9cc'),
            hb:  c(ds.hudColor,       'rgba(0,0,0,0.4)'),
            ht:  c(ds.hudTextColor,   '#ffffff'),
            hf:  String(ds.hudFontFamily || '').replace(/[^A-Za-z0-9 ,-]/g, '').trim().slice(0, 64),
            hw:  String(parseInt(String(ds.hudFontWeight), 10) || ''),
            hs:  (function (v) { return String(isFinite(v) ? v : ''); })(typeof window.lmHudScale === 'function' ? window.lmHudScale() : parseFloat(String(ds.hudScale)))
        };
        try {
            var st = getComputedStyle(document.documentElement);
            var rad = parseFloat(st.getPropertyValue('--lm-radius')), rs = parseFloat(st.getPropertyValue('--lm-radius-s'));
            if (isFinite(rad)) d['rad'] = String(rad);
            if (isFinite(rad) && isFinite(rs)) d['rs'] = String(rs);
        } catch (e) { }
        try {
            var chosen = window.LMi18n && typeof window.LMi18n.chosen === 'function'
                ? (window.LMi18n.chosen() || (typeof window.LMi18n.num === 'function' ? window.LMi18n.num() : null))
                : localStorage.getItem('languagemod');
            var lang = chosen && /^\s*(?:[1-9]|1[0-6])\s*$/.test(String(chosen)) ? parseInt(String(chosen), 10) : NaN;
            if (lang >= 1 && lang <= 16) d['lang'] = String(lang);
        } catch (e) { }
        return d;
    }

    /** The theme as one bounded base64url value. */
    function themeToken() {
        try {
            var d = themeData(), s = utf8ToBase64(JSON.stringify(d));
            if (s.length > MAX && d['bg']) { d['bg'] = ''; s = utf8ToBase64(JSON.stringify(d)); }
            return s && s.length <= MAX ? s : '';
        } catch (e) { return ''; }
    }

    function themeQuery() { var t = themeToken(); return t ? '?lm=' + t : ''; }
    function themeHash()  { var t = themeToken(); return t ? '#lm=' + t : ''; }

    /** Add theme hash to a Legend-origin URL; leave everything else unchanged.
     * @param {string} url @returns {string} */
    function themeUrl(url: string): string {
        try {
            var u = new URL(url, location.href);
            if (u.protocol !== 'https:' || ORIGINS.indexOf(u.origin) < 0) return url;
            if (/\.(js|css|json|png|jpe?g|gif|webp|svg|ico|mp3|txt|zip|xml|pdf)$/i.test(u.pathname) || /\/play\.html$/.test(u.pathname)) return url;
            var t = themeToken();
            if (!t) return url;
            var keep = u.hash.replace(/^#/, '').split('&').filter(function (p) { return p && p.indexOf('lm=') !== 0; });
            keep.push('lm=' + t);
            u.hash = keep.join('&');
            return u.href;
        } catch (e) { return url; }
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.theme.ORIGINS       = ORIGINS;
    LM.theme.MAX           = MAX;
    LM.theme.utf8ToBase64  = utf8ToBase64;
    LM.theme.themeColor    = themeColor;
    LM.theme.themeSafeImage = themeSafeImage;
    LM.theme.themeData     = themeData;
    LM.theme.themeToken    = themeToken;
    LM.theme.themeQuery    = themeQuery;
    LM.theme.themeHash     = themeHash;
    LM.theme.themeUrl      = themeUrl;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, unknown>} */
    var globals: Record<string, unknown> = {
        LM_THEME_ORIGINS:  ORIGINS,
        LM_THEME_MAX:      MAX,
        _lmUtf8ToBase64:   utf8ToBase64,
        _lmThemeColor:     themeColor,
        lmThemeSafeImage:  themeSafeImage,
        lmThemeData:       themeData,
        lmThemeToken:      themeToken,
        lmThemeQuery:      themeQuery,
        lmThemeHash:       themeHash,
        lmThemeUrl:        themeUrl
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) === 'undefined') window.lmWinSet(name, globals[name]);
    });
})();
