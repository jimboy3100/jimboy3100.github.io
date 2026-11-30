// @ts-check
/* Legend Mod — canonical HTML escaping.
 *
 * Replaces the 3 independent implementations in LMexpress.js:
 *   _lmEscHtml (L2018)   — full escape with null guard
 *   _lmxE      (L10)     — wraps _lmxT then escapes &<>"
 *   _lmEscLang (L3551)   — escapes &<> only
 * and the similar escH() in LMmobile.js (L1818).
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
     * @param {*} value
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
     * @param {*} value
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
