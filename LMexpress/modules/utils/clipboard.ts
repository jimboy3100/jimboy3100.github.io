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

    var LM: LmModules = window.LM || (window.LM = {});
    LM.utils = LM.utils || {};

    /**
     * Copy plain text to the clipboard.
     * done (optional) gets the final answer once: true when the clipboard API wrote the text, else
     * the answer of the hidden text box copy (where the API is missing, throws or refuses: http,
     * iframes); the callers show their 'Copied' / 'Could not copy' feedback from it.
     * @param {string} text
     * @param {(ok: boolean) => void} [done]
     * @returns {boolean} true if the copy succeeded (best-effort: true once the API write started)
     */
    var copyIntent = 0;
    function copyText(text: string, done?: (ok: boolean) => void): boolean {
        var mine = ++copyIntent;
        var settled = false;
        function report(ok: boolean): boolean {
            if (settled) return false;
            settled = true;
            var current = mine === copyIntent && ok;
            if (typeof done === 'function') done(current);
            return current;
        }
        function fallback(): boolean {
            if (mine !== copyIntent) return report(false);
            var ok = false;
            try { ok = legacyCopy(text); } catch (e) { }
            return report(ok);
        }
        var started = false;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(text).then(function () { report(true); }, fallback);
                started = true;
            }
        } catch (e) { }
        return started ? true : fallback();
    }

    /**
     * Legacy copy via a hidden textarea and execCommand.
     * @param {string} text
     * @returns {boolean}
     */
    function legacyCopy(text: string): boolean {
        /* its own off-screen textarea: the #tempCopy input dropped the line breaks, and inside the
         * hidden leaderboard HUD nothing could be selected (#tempCopy stays for addons) */
        /* select() focuses the temporary box: remember the focused field (and its caret) so typing
         * after a copy stays in the chat or form box instead of falling through to the game keys
         * (#146 B67) */
        var prev = document.activeElement as HTMLElement | null;
        var prevStart: number | null = null, prevEnd: number | null = null;
        var prevDir: 'forward' | 'backward' | 'none' | null = null;
        try {
            if (prev && (prev.tagName === 'INPUT' || prev.tagName === 'TEXTAREA')) {
                prevStart = (prev as HTMLInputElement).selectionStart;
                prevEnd = (prev as HTMLInputElement).selectionEnd;
                prevDir = (prev as HTMLInputElement).selectionDirection;
            }
        } catch (e) { prevStart = prevEnd = null; prevDir = null; } /* input types without a selection throw */
        var el = document.createElement('textarea');
        var ok = false;
        try {
            el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
            document.body.appendChild(el);
            el.value = text;
            el.select();
            try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        } finally {
            /* restore only when the focus is still the copy's own (the box, or the body after its removal) */
            var cur = document.activeElement;
            el.remove();
            var after = document.activeElement;
            if (prev && prev !== document.body && prev.isConnected && (cur === el || after === document.body || after === null) &&
                typeof prev.focus === 'function') {
                try {
                    prev.focus();
                    if (prevStart !== null && prevEnd !== null) {
                        if (prevDir === 'forward' || prevDir === 'backward' || prevDir === 'none') {
                            (prev as HTMLInputElement).setSelectionRange(prevStart, prevEnd, prevDir);
                        } else {
                            (prev as HTMLInputElement).setSelectionRange(prevStart, prevEnd);
                        }
                    }
                } catch (e) { /* a field that refuses focus or a selection keeps the browser's state */ }
            }
        }
        return ok;
    }

    /**
     * Copy an element's HTML content (with <br> → newlines) to clipboard.
     * Drop-in replacement for the old copyToClipboard(element).
     * @param {string|Element} element — CSS selector or DOM element
     */
    function copyHtml(element: string | Element): boolean {
        var el = typeof element === 'string' ? document.querySelector(element) : element;
        if (!el) return false;
        /* the page's jQuery, when it has loaded (window.$ / jQuery are tested before use) */
        var $: LmJQueryStatic | null | undefined = window.jQuery || window.$;
        var html = $ ? $(el).html() : el.innerHTML;
        html = html.replace(/<br\s*\/?>/gi, '\n');
        /* Decode HTML entities */
        var decoder = document.createElement('textarea');
        decoder.innerHTML = html;
        return copyText(decoder.value);
    }

    /** @param {string} id @returns {string} */
    function boardHtml(id: string): string {
        var t: string = window.application && typeof window.application.boardText === 'function'
            ? window.application.boardText(id)
            : (window.jQuery ? (window.jQuery as LmJQueryStatic)('#' + id).text() : '');
        /* LM.utils: seeded above (this module's load) */
        var esc: (v: unknown) => string = ((LM.utils!).escapeHtml || window._lmEscHtml || function (v: unknown) { return String(v == null ? '' : v); });
        return (t.indexOf('\n') !== -1 ? '<br>' : '') + esc(t).replace(/\n/g, '<br>');
    }

    /**
     * Legacy synchronous copy(text) contract used across settings/server copy handlers.
     * Returns true when document.execCommand('copy') succeeded synchronously.
     * @param {string} text
     * @returns {boolean}
     */
    function copySync(text: string): boolean {
        ++copyIntent;
        return legacyCopy(text);
    }

    function copyToClipboardAll(): boolean {
        /* the page's jQuery, when it has loaded (window.$ / jQuery are tested before use) */
        var $: LmJQueryStatic | null | undefined = window.jQuery || window.$;
        if (!$) return false;
        $('#CopyTkPwLb').remove();
        /* LM.utils: seeded above; escapeHtml from utils/html-escape.js */
        var tokenText = ((LM.utils!).escapeHtml || window._lmEscHtml || String)(window.CopyTkPwLb2 || '');
        var nickText = ((LM.utils!).escapeHtml || window._lmEscHtml || String)($('#nick').val());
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
