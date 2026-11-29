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

    var LM = window.LM || (window.LM = {});
    LM.theme = LM.theme || {};

    /* shortcuts to theme-data.js exports */
    var td = LM.theme;
    var ORIGINS = function () { return td.ORIGINS || window.LM_THEME_ORIGINS || []; };
    var themeData = function () { return (td.themeData || window.lmThemeData)(); };
    var themeUrl  = function (u) { return (td.themeUrl || window.lmThemeUrl)(u); };

    /* ---- link interception --------------------------------------------- */

    function onLink(ev) {
        var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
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

    /** The origins a Legend page can have; empty for other sites. */
    function themeOrigins(url) {
        try {
            var o = new URL(url, location.href).origin;
            if (ORIGINS().indexOf(o) >= 0) return ORIGINS().slice();
            if (o === location.origin && location.protocol === 'https:') return [o];
        } catch (e) { }
        return [];
    }

    var peers = [], timer = 0;

    function findPeer(win) {
        for (var i = 0; i < peers.length; i++) if (peers[i].win === win) return peers[i];
        return null;
    }

    /** Send theme to a specific iframe element. */
    function themeSend(iframeEl) {
        if (!iframeEl || !iframeEl.contentWindow) return;
        var p = findPeer(iframeEl.contentWindow);
        var to = p ? [p.origin] : themeOrigins(iframeEl.src || '');
        if (!to.length) return;
        var msg = { type: 'lm-theme', theme: themeData() };
        to.forEach(function (o) {
            try { iframeEl.contentWindow.postMessage(msg, o); } catch (e) { }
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
        if (!peers || !peers.length) return;
        clearTimeout(timer);
        timer = setTimeout(broadcast, 150);
    }

    /* ---- message listener ---------------------------------------------- */

    window.addEventListener('message', function (ev) {
        var d = ev && ev.data;
        if (!d || typeof d !== 'object' || d.type !== 'lm-theme-ready' || !ev.source || ev.source === window) return;
        if (ORIGINS().indexOf(ev.origin) < 0) return;
        var p = findPeer(ev.source);
        if (p) {
            if (++p.n > 50) return;
            p.origin = ev.origin;
        } else {
            if (peers.length >= 16) peers.shift();
            peers.push({ win: ev.source, origin: ev.origin, n: 1 });
        }
        try { ev.source.postMessage({ type: 'lm-theme', theme: themeData() }, ev.origin); } catch (e) { }
    });

    /* i18n language changes should re-broadcast theme */
    try { if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(themeChanged); } catch (e) { }

    /** Send theme to all iframes inside a modal selector (after build). */
    function themeSendToModalIframes(sel) {
        setTimeout(function () {
            $(sel).find('iframe').each(function () {
                themeSend(this);
                var el = this;
                $(this).on('load', function () { themeSend(el); });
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

    var globals = {
        lmThemeOrigins:             themeOrigins,
        lmThemeSend:                themeSend,
        lmThemeChanged:             themeChanged,
        lmThemeSendToModalIframes:  themeSendToModalIframes,
        _lmSyncThemeVars:           syncThemeVars
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window[name] !== 'function') window[name] = globals[name];
    });
    /* lmThemeChanged is also assigned in the frozen file; always keep ours */
    window.lmThemeChanged = themeChanged;
})();
