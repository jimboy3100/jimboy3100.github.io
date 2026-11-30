// @ts-check
/* Legend Mod — canonical clipboard utility.
 *
 * Replaces the 2 implementations in LMexpress.js:
 *   copy(text)                (L1548) — #tempCopy textarea + execCommand
 *   copyToClipboard(element)  (L1174) — creates a <textarea>, copies HTML
 * and similar patterns in skins.js (L31, L38) and skinrotator.html.
 *
 * This module exposes:
 *   LM.utils.copyText(text)       — copy plain text to clipboard
 *   LM.utils.copyHtml(element)    — copy an element's decoded HTML
 *
 * Uses navigator.clipboard.writeText when available, falls back to
 * the execCommand approach for older browsers.
 */
(function () {
    'use strict';
    if (window._lmClipboardLoaded) return;
    window._lmClipboardLoaded = true;

    /** @type {LmModules} */
    var LM = window.LM || (window.LM = {});
    LM.utils = LM.utils || {};

    /**
     * Copy plain text to the clipboard.
     * @param {string} text
     * @returns {boolean} true if the copy succeeded (best-effort)
     */
    function copyText(text) {
        /* Modern path */
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).catch(function () {
                legacyCopy(text);
            });
            return true;
        }
        /* Legacy path */
        return legacyCopy(text);
    }

    /**
     * Legacy copy via a hidden textarea and execCommand.
     * @param {string} text
     * @returns {boolean}
     */
    function legacyCopy(text) {
        /* Prefer the existing #tempCopy element if present (created by LMexpress.js) */
        var el = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('tempCopy'));
        var created = false;
        if (!el) {
            el = document.createElement('textarea');
            el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
            document.body.appendChild(el);
            created = true;
        }
        el.style.display = '';
        el.value = text;
        el.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        el.style.display = 'none';
        el.value = '';
        if (created) el.remove();
        return ok;
    }

    /**
     * Copy an element's HTML content (with <br> → newlines) to clipboard.
     * Drop-in replacement for the old copyToClipboard(element).
     * @param {string|Element} element — CSS selector or DOM element
     */
    function copyHtml(element) {
        var el = typeof element === 'string' ? document.querySelector(element) : element;
        if (!el) return false;
        var $ = window.jQuery || window.$;
        var html = $ ? $(el).html() : el.innerHTML;
        html = html.replace(/<br\s*\/?>/gi, '\n');
        /* Decode HTML entities */
        var decoder = document.createElement('textarea');
        decoder.innerHTML = html;
        return copyText(decoder.value);
    }

    /** @param {string} id @returns {string} */
    function boardHtml(id) {
        var t = window.application && typeof window.application.boardText === 'function'
            ? window.application.boardText(id)
            : (window.jQuery ? window.jQuery('#' + id).text() : '');
        /* LM.utils: seeded above (this module's load) */
        var esc = /** @type {(v: unknown) => string} */ (/** @type {Record<string, unknown>} */ (LM.utils).escapeHtml || window._lmEscHtml || function (/** @type {unknown} */ v) { return String(v == null ? '' : v); });
        return (t.indexOf('\n') !== -1 ? '<br>' : '') + esc(t).replace(/\n/g, '<br>');
    }

    /**
     * Legacy synchronous copy(text) contract used across settings/server copy handlers.
     * Returns true when document.execCommand('copy') succeeded synchronously.
     * @param {string} text
     * @returns {boolean}
     */
    function copySync(text) {
        return legacyCopy(text);
    }

    function copyToClipboardAll() {
        var $ = window.jQuery || window.$;
        if (!$) return false;
        $('#CopyTkPwLb').remove();
        /* LM.utils: seeded above; escapeHtml from utils/html-escape.js */
        var tokenText = /** @type {(v: unknown) => string} */ (/** @type {Record<string, unknown>} */ (LM.utils).escapeHtml || window._lmEscHtml || String)(window.CopyTkPwLb2 || '');
        var nickText = /** @type {(v: unknown) => string} */ (/** @type {Record<string, unknown>} */ (LM.utils).escapeHtml || window._lmEscHtml || String)($('#nick').val());
        if ($('#top5-pos').text() !== '') {
            $('#server-join').after('<er id="CopyTkPwLb" style="display: none;">Server: ' + tokenText + '<br>Leaderboard: ' + boardHtml('leaderboard-positions') + '<br>Teamboard:' + boardHtml('top5-pos') + '<br>My Game Name: ' + nickText + '</er>'); // i18n-ok: copied text is pasted to teammates/Discord, kept the same for everyone
        } else {
            $('#server-join').after('<er id="CopyTkPwLb" style="display: none;">Server: ' + tokenText + '<br>Leaderboard: ' + boardHtml('leaderboard-positions') + '<br>My Game Name: ' + nickText + '</er>'); // i18n-ok: copied text is pasted to teammates/Discord, kept the same for everyone
        }
        return copyHtml('er#CopyTkPwLb');
    }

    LM.utils.copyText  = copyText;
    LM.utils.copyHtml  = copyHtml;
    LM.utils.copySync  = copySync;
    LM.utils.boardHtml = boardHtml;

    if (typeof window.copy !== 'function')               window.copy               = copySync;
    if (typeof window.copyToClipboard !== 'function')    window.copyToClipboard    = copyHtml;
    if (typeof window._lmBoardHtml !== 'function')       window._lmBoardHtml       = boardHtml;
    if (typeof window.copyToClipboardAll !== 'function') window.copyToClipboardAll = copyToClipboardAll;
})();
