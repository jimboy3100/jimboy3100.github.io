// @ts-check
/* Legend Mod — canonical HTML escaping: the one owner (developers/tests/helperowners.js).
 *
 * The escaping set is & < > " ' ` : safe in text and in quoted attributes of either quote (' gives
 * &#39;, which reads back as ' in text and in attributes; / is not special in HTML and stays).
 * The translate-and-escape helpers use it: _lmxE / _lmEscLang (i18n/i18n-bridge.js), _lmUE
 * (theme/modal-chrome.js), the shop's _lmsdE and LM.shop.escHtml (shop/shop-i18n.js,
 * shop/deal-utils.js: the same function), and the modules take it by name. A script that can run
 * before this file (the engine's _lmG1e, the feature scripts started at boot) keeps a one-line
 * fallback with the same output, marked "owner: utils/html-escape.js".
 *
 * This module exposes:
 *   LM.utils.escapeHtml(value)  — canonical, escapes & < > " ' `
 *   LM.utils.escapeBasic(value) — lighter, escapes & < > only
 *
 * Backward-compat globals are set so frozen files keep working.
 */
(function () {
    'use strict';
    if (window._lmEscapeHtmlLoaded) return;
    window._lmEscapeHtmlLoaded = true;

    /* window.LM: the modules' namespace (utils/_namespace.js); only utils is used here */
    /** @type {{ utils?: Record<string, unknown> }} */
    var LM = window.LM || (window.LM = {});
    LM.utils = LM.utils || {};

    /** @type {Record<string, string>} */
    var ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
    var FULL_RE  = /[&<>"'`]/g;
    var BASIC_RE = /[&<>]/g;

    /**
     * Escape a value for safe insertion into HTML.
     * Handles null/undefined gracefully.
     * @param {unknown} value
     * @returns {string}
     */
    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(FULL_RE, function (c) {
            return ENTITIES[c];
        });
    }

    /**
     * Lighter escape: only &, <, >.
     * Used for language names and contexts where quotes are safe.
     * @param {unknown} value
     * @returns {string}
     */
    function escapeBasic(value) {
        return String(value == null ? '' : value).replace(BASIC_RE, function (c) {
            return ENTITIES[c];
        });
    }

    LM.utils.escapeHtml  = escapeHtml;
    LM.utils.escHtml     = escapeHtml;
    LM.utils.escapeBasic = escapeBasic;

    /* Backward-compat: expose canonical globals once so extracted callers share one implementation. */
    if (typeof window.escapeHtml !== 'function') {
        window.escapeHtml = escapeHtml;
    }
    if (typeof window._lmEscHtml !== 'function') {
        window._lmEscHtml = escapeHtml;
    }
})();
