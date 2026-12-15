// @ts-check
/* Loader version notice & single-owner loader detection.
 * Extracted from LMexpress.js (L378-448).
 */
(function () {
    'use strict';
    if (window._lmBootVersionLoaded) return;
    window._lmBootVersionLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.boot = LM.boot || {};

    /** @type {Record<string, string>} */
    // Extension notices track the published Chrome Web Store release, not the repository ZIP.
    // 1.9.1 served by the official public Chrome update service on 2026-12-12 (knowledge/extension.json).
    var LMX_LATEST: Record<string, string> = { userscript: '1.9', extension: '1.9.1' };
    var LMX_OWNER_SINCE = '1.9';
    /** @type {Record<string, string>} */
    var LMX_UPDATE_URL: Record<string, string> = {
        userscript: 'https://www.legendmod.ml/LMexpress/LMexpress.user.js',
        extension: 'https://chromewebstore.google.com/detail/legend-express-agario-ext/nmkhchnpjlcnicfchpkhckidmmmondja' // i18n-ok: static URL
    };

    /** @param {unknown} a @param {unknown} b @returns {number} */
    function _lmxCompareVersions(a: unknown, b: unknown): number {
        var x = String(a == null ? '' : a).split('.');
        var y = String(b == null ? '' : b).split('.');
        for (var i = 0; i < Math.max(x.length, y.length); i++) {
            var p = parseInt(x[i], 10) || 0;
            var q = parseInt(y[i], 10) || 0;
            if (p !== q) return p < q ? -1 : 1;
        }
        return 0;
    }

    function _lmxOwnerLoader() {
        var origin = 0, seen = [];
        try { origin = performance.timeOrigin || performance.timing.navigationStart; } catch (e) { }
        try { seen.push(sessionStorage.getItem('lm-loader-owner')); } catch (e) { }
        try { seen.push(document.documentElement.getAttribute('data-lm-loader')); } catch (e) { }
        for (var i = 0; i < seen.length; i++) {
            var m = /^(extension|userscript):(.+)$/.exec(seen[i] || '');
            if (m && origin && Number(m[2]) === origin) return m[1];
        }
        return '';
    }

    /** @param {unknown} modVersion @param {string} [loaderName] @returns {string} */
    function _lmxLoaderKind(modVersion: unknown, loaderName?: string): string {
        if (loaderName === 'website' || _lmOnLegendWebsite()) return 'website';
        if (loaderName === 'userscript' || loaderName === 'extension') return loaderName;
        var owner = _lmxOwnerLoader();
        var v = String(modVersion == null ? '' : modVersion);
        if (_lmxCompareVersions(v, LMX_OWNER_SINCE) >= 0) return owner || 'userscript';
        if (owner) return owner === 'extension' ? 'userscript' : 'extension';
        if (v === '1.8.0' || v === '1.8.3') return 'extension';
        var mirror = null;
        try { mirror = localStorage.getItem('lmExpressEnabled'); } catch (e) { }
        if ((v === '1.8.4' || v === '1.8.5') && mirror != null) return 'extension';
        return 'userscript';
    }

    /** @param {unknown} modVersion @param {string} [loaderName] @returns {string} */
    function _lmxUpdateNotice(modVersion: unknown, loaderName?: string): string {
        var kind = _lmxLoaderKind(modVersion, loaderName);
        if (kind === 'website') return '';
        var latest = (LMX_LATEST || {})[kind];
        if (!latest || _lmxCompareVersions(modVersion, latest) >= 0) return '';
        try {
            if ((window.lmStore && window.lmStore.session || window.sessionStorage).getItem('lmUpdateNoticeShown') === kind + ' ' + latest) return '';
            (window.lmStore && window.lmStore.session || window.sessionStorage).setItem('lmUpdateNoticeShown', kind + ' ' + latest);
        } catch (e) { }
        var html = _lmEscHtml(_lmxT('lmx.ex.updateAvailable', ['\u0001', '\u0002']))
            .replace('\u0001', '<font color="yellow"><b>' + _lmEscHtml(latest) + '</b></font>')
            .replace('\u0002', '<font color="yellow"><b>v' + _lmEscHtml(modVersion) + '</b></font>');
        html += '<br><a target="_blank" rel="noopener" href="' + LMX_UPDATE_URL[kind] + '"><font color="yellow"><b><u>' + _lmxE('lmx.ex.updateLink') + '</u></b></font></a>';
        try {
            toastr.info(html, '', { timeOut: 20000, extendedTimeOut: 20000 }).css('width', '350px');
        } catch (e) { }
        return kind;
    }

    LM.boot.LMX_LATEST      = LMX_LATEST;
    LM.boot.LMX_OWNER_SINCE = LMX_OWNER_SINCE;
    LM.boot.LMX_UPDATE_URL  = LMX_UPDATE_URL;
    LM.boot.compareVersions = _lmxCompareVersions;
    LM.boot.ownerLoader     = _lmxOwnerLoader;
    LM.boot.loaderKind      = _lmxLoaderKind;
    LM.boot.updateNotice    = _lmxUpdateNotice;

    if (typeof window.LMX_LATEST === 'undefined')             window.LMX_LATEST          = LMX_LATEST;
    if (typeof window.LMX_OWNER_SINCE === 'undefined')        window.LMX_OWNER_SINCE     = LMX_OWNER_SINCE;
    if (typeof window.LMX_UPDATE_URL === 'undefined')         window.LMX_UPDATE_URL      = LMX_UPDATE_URL;
    if (typeof window._lmxCompareVersions !== 'function')     window._lmxCompareVersions = _lmxCompareVersions;
    if (typeof window._lmxOwnerLoader !== 'function')         window._lmxOwnerLoader     = _lmxOwnerLoader;
    if (typeof window._lmxLoaderKind !== 'function')          window._lmxLoaderKind      = _lmxLoaderKind;
    if (typeof window._lmxUpdateNotice !== 'function')        window._lmxUpdateNotice    = _lmxUpdateNotice;
})();
