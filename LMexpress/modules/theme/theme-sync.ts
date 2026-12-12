// @ts-check
/* Legend Mod — Theme cross-frame sync (extracted from LMexpress.js L7788-7884).
 *
 * Manages live theme distribution to Legend pages (embedded iframes and tabs)
 * via postMessage, and intercepts link clicks to append theme tokens.
 *
 * Depends on: theme-data.js (LM.theme.themeData, LM.theme.themeUrl,
 *             LM.theme.ORIGINS), jQuery ($), LM namespace (_namespace.js)
 */
(function () {
    'use strict';
    if (window._lmThemeSyncLoaded) return;
    window._lmThemeSyncLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.theme = LM.theme || {};

    /* shortcuts to theme-data.js exports */
    /* LM.theme: seeded on the line above; theme-data.js (loaded before) fills these */
    var td = /** @type {{ ORIGINS?: string[], themeData?: () => Record<string, string>, themeUrl?: (u: string) => string }} */ ((LM.theme) as { ORIGINS?: string[], themeData?: () => Record<string, string>, themeUrl?: (u: string) => string });
    var ORIGINS = function () { return td.ORIGINS || window.LM_THEME_ORIGINS || []; };
    var themeData = function () { return (td.themeData || window.lmThemeData)(); };
    var themeUrl  = function (/** @type {string} */ u: string) { return (td.themeUrl || window.lmThemeUrl)(u); };

    /* ---- link interception --------------------------------------------- */

    /** @param {Event} ev */
    function onLink(ev: Event) {
        /* the target as an Element: used only when it has closest (checked) */
        var a = ev.target && /** @type {Element} */ ((ev.target) as Element).closest ? /** @type {Element} */ ((ev.target) as Element).closest('a[href]') : null;
        if (!a) return;
        var href = a.getAttribute('href');
        if (!href || href.charAt(0) === '#' || /^(javascript|mailto|tel):/i.test(href)) return;
        var to = themeUrl(href);
        if (to !== href) a.setAttribute('href', to);
    }
    document.addEventListener('click', onLink, true);
    document.addEventListener('auxclick', onLink, true);
    document.addEventListener('contextmenu', onLink, true);

    /* ---- peer tracking ------------------------------------------------- */

    /** The origins a Legend page can have; empty for other sites.
     * @param {string} url @returns {string[]} */
    function themeOrigins(url: string): string[] {
        try {
            var o = new URL(url, location.href).origin;
            if (ORIGINS().indexOf(o) >= 0) return ORIGINS().slice();
            if (o === location.origin && location.protocol === 'https:') return [o];
        } catch (e) { }
        return [];
    }

    /* the frames that asked for the theme (their window, origin and how many times they asked in the
     * current window of PEER_WINDOW_MS: a burst is limited, a page reloaded or navigated to another
     * Legend origin later is answered again, #146 B58) */
    var PEER_WINDOW_MS = 10000, PEER_MAX_ASKS = 50;
    var /** @type {Array<{ win: Window, origin: string, n: number, t: number }>} */ peers: Array<{ win: Window, origin: string, n: number, t: number }> = [], timer = 0, hookTimer = 0;

    /** @param {unknown} win */
    function findPeer(win: unknown) {
        for (var i = 0; i < peers.length; i++) if (peers[i].win === win) return peers[i];
        return null;
    }

    /** Send theme to a specific iframe element.
     * @param {HTMLIFrameElement} iframeEl */
    function themeSend(iframeEl: HTMLIFrameElement) {
        if (!iframeEl || !iframeEl.contentWindow) return;
        var p = findPeer(iframeEl.contentWindow);
        var to = p ? [p.origin] : themeOrigins(iframeEl.src || '');
        if (!to.length) return;
        var msg = { type: 'lm-theme', theme: themeData() };
        to.forEach(function (o) {
            try { /** @type {Window} */ ((iframeEl.contentWindow) as Window).postMessage(msg, o); } catch (e) { } /* checked at the top */
        });
    }

    /** Broadcast theme to all known peers. */
    function broadcast() {
        peers = peers.filter(function (p) { try { return !!p.win && !p.win.closed; } catch (e) { return false; } });
        if (!peers.length) return;
        var msg = { type: 'lm-theme', theme: themeData() };
        peers.forEach(function (p) { try { p.win.postMessage(msg, p.origin); } catch (e) { } });
    }

    /** Called by theme setters; debounces rapid changes (e.g. colour dragging). */
    function themeChanged() {
        /* #200 review UI200-R01: the page's own windows that build their styles from the theme values (not from
         * the live variables) restyle once the change settles (the themeChange hook) */
        clearTimeout(hookTimer);
        hookTimer = setTimeout(function () {
            var H = window._lmHooks;
            if (H && H.has('themeChange')) H.emit('themeChange', undefined);
        }, 150);
        if (!peers || !peers.length) return;
        clearTimeout(timer);
        timer = setTimeout(broadcast, 150);
    }

    /* ---- message listener ---------------------------------------------- */

    window.addEventListener('message', function (ev) {
        var d: { type?: unknown } | null | undefined = ev && ev.data; /* posted by any frame: checked below */
        if (!d || typeof d !== 'object' || d.type !== 'lm-theme-ready' || !ev.source || ev.source === window) return;
        if (ORIGINS().indexOf(ev.origin) < 0) return;
        var p = findPeer(ev.source);
        var now = Date.now();
        if (p) {
            /* the frame's current page (an allowed origin, checked above) is where later sends go */
            p.origin = ev.origin;
            if (!(now - p.t < PEER_WINDOW_MS && now >= p.t)) { p.t = now; p.n = 0; }
            if (++p.n > PEER_MAX_ASKS) return;
        } else {
            if (peers.length >= 16) peers.shift();
            peers.push({ win: /** @type {Window} */ ((ev.source) as Window), origin: ev.origin, n: 1, t: now }); /* a frame's page posts it */
        }
        try { /** @type {Window} */ ((ev.source) as Window).postMessage({ type: 'lm-theme', theme: themeData() }, ev.origin); } catch (e) { }
    });

    /* i18n language changes should re-broadcast theme */
    try { if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(themeChanged); } catch (e) { }

    /** Send theme to all iframes inside a modal selector (after build).
     * @param {string} sel */
    function themeSendToModalIframes(sel: string) {
        setTimeout(function () {
            $(sel).find('iframe').each(/** @this {HTMLIFrameElement} */ function (this: HTMLIFrameElement) {
                themeSend(this);
                var el = this;
                $(this).off('load.lmTheme').on('load.lmTheme', function () { themeSend(el); });
            });
        }, 200);
    }

    /** Copy menu CSS custom properties to :root inline style. */
    function syncThemeVars() {
        try {
            var _td = themeData(), _r = document.documentElement.style;
            ['pc', 'pc2', 'mc', 'tc', 'tc2'].forEach(function (k) { _r.setProperty('--lm-' + k, _td[k]); });
        } catch (e) { }
    }
    /* Defer so ogario has parsed ogarioThemeSettings from localStorage */
    setTimeout(syncThemeVars, 500);

    /* ---- namespace registration ---------------------------------------- */

    LM.theme.themeOrigins           = themeOrigins;
    LM.theme.themeSend              = themeSend;
    LM.theme.themeChanged           = themeChanged;
    LM.theme.themeSendToModalIframes = themeSendToModalIframes;
    LM.theme.syncThemeVars          = syncThemeVars;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, unknown>} */
    var globals: Record<string, unknown> = {
        lmThemeOrigins:             themeOrigins,
        lmThemeSend:                themeSend,
        lmThemeChanged:             themeChanged,
        lmThemeSendToModalIframes:  themeSendToModalIframes,
        _lmSyncThemeVars:           syncThemeVars
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) !== 'function') window.lmWinSet(name, globals[name]);
    });
    /* lmThemeChanged is also assigned in the frozen file; always keep ours */
    window.lmThemeChanged = themeChanged;
})();
