// @ts-check
/* Search Log HUD helpers & quick play-submit trigger.
 * Extracts appendLog, appendLog2, appendLog3, appendLog4, bumpLog, newsubmit
 * from LMexpress.js (L2505-2694, L2726-2730, L3659-3663).
 *
 * Depends on: utils/html-escape.js (_lmEscHtml), server/server-search.js (connectto*)
 */
(function () {
    'use strict';
    if (window._lmHudLogsLoaded) return;
    window._lmHudLogsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    var esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    function bumpLog() {
        $('#log').animate({ scrollTop: 0 }, 'slow');
    }

    /* Shared builder for appendLog2/3/4 trusted markup entries */
    /** @param {unknown} markup trusted HTML @param {() => void} onClick */
    function prependLogLink(markup: unknown, onClick: () => void) {
        var paragraph = document.createElement('p');
        paragraph.style.display = 'none';
        paragraph.style.whiteSpace = 'nowrap';
        paragraph.style.marginBottom = '10px';

        var link = document.createElement('a');
        link.href = '#'; // i18n-ok: DOM element attribute
        link.className = 'logEntry';
        link.setAttribute('data-token', window.currentToken || '');
        link.style.color = 'lightgrey';
        link.style.fontSize = '14px';
        link.innerHTML = String(markup == null ? '' : markup);
        link.addEventListener('click', function (event) {
            event.preventDefault();
            onClick();
        });
        paragraph.appendChild(link);

        var log = document.getElementById('log');
        if (!log) return;
        log.insertBefore(paragraph, log.firstChild);
        $(paragraph).show(100);
        bumpLog();
    }

    /** @param {unknown} message */
    function appendLog(message: unknown) {
        var region = String($('#region').val() || '');
        $('#log').prepend(
            '<p style="display: none;white-space: nowrap;margin-bottom: 10px;">' +
            '<span class="main-color">' + esc(region.substring(0, 2)) + '</span> &nbsp;' +
            '<a href="javascript:void(0);" class="logEntry" data-token="' + esc(window.currentToken) + '" style="color: lightgrey; font-size: 14px;">' + esc(message) + '</a></p>'
        );
        $('#log p').first().show(100);
        bumpLog();
    }

    /** @param {unknown} message @param {unknown} message2 */
    function appendLog2(message: unknown, message2: unknown) {
        prependLogLink(message, function () {
            if (!message2) return;
            if (typeof window.connectto === 'function') window.connectto(String(message2));
        });
    }

    /** @param {unknown} message @param {unknown} message2 @param {unknown} message3 @param {unknown} message4 */
    function appendLog3(message: unknown, message2: unknown, message3: unknown, message4: unknown) {
        prependLogLink(message, function () {
            if (typeof window.connectto === 'function')  window.connectto(String(message2 || ''));
            if (typeof window.connectto2 === 'function') window.connectto2(String(message3 || ''));
            if (typeof window.connectto3 === 'function') window.connectto3(String(message4 || ''));
        });
    }

    /** @param {unknown} message @param {unknown} message2 */
    function appendLog4(message: unknown, message2: unknown) {
        prependLogLink(message, function () {
            if (typeof window.connectto1a === 'function') window.connectto1a(String(message2 || ''));
        });
    }

    function newsubmit() {
        if (window.legendmod && window.legendmod.play == true) {
            $('*[data-itr="page_play"]').click();
        }
    }

    LM.ui.appendLog  = appendLog;
    LM.ui.appendLog2 = appendLog2;
    LM.ui.appendLog3 = appendLog3;
    LM.ui.appendLog4 = appendLog4;
    LM.ui.bumpLog    = bumpLog;
    LM.ui.newsubmit  = newsubmit;

    if (typeof window.appendLog !== 'function')  window.appendLog  = appendLog;
    if (typeof window.appendLog2 !== 'function') window.appendLog2 = appendLog2;
    if (typeof window.appendLog3 !== 'function') window.appendLog3 = appendLog3;
    if (typeof window.appendLog4 !== 'function') window.appendLog4 = appendLog4;
    if (typeof window.bumpLog !== 'function')    window.bumpLog    = bumpLog;
    if (typeof window.newsubmit !== 'function')  window.newsubmit  = newsubmit;
})();
