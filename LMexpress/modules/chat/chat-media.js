/* Legend Mod — unified chat media slot helpers.
 *
 * Consolidates the 36 copy-pasted functions in LMexpress.js:
 *   sendicon1..6     (L2744–2779)  — send [img] chat shortcode
 *   setpic1data..6   (L2781–2809)  — save pic tooltip label
 *   setpic1url..6    (L3418–3452)  — save + load pic URL
 *   sendyt1..6       (L2812–2858)  — send [yt] chat shortcode
 *   setyt1data..6    (L2860–2888)  — save yt tooltip label
 *   setyt1url..6     (L2889–2941)  — save + load yt URL
 *
 * Each family differs only in the slot index (1–6). This module
 * provides parameterized versions and generates the 36 backward-
 * compat global function names for the frozen LMexpress.js.
 *
 * Exposes:
 *   LM.chat.sendIcon(index)
 *   LM.chat.sendYt(index)
 *   LM.chat.setPicData(index)
 *   LM.chat.setPicUrl(index)
 *   LM.chat.setYtData(index)
 *   LM.chat.setYtUrl(index)
 */
(function () {
    'use strict';
    if (window._lmChatMediaLoaded) return;
    window._lmChatMediaLoaded = true;

    var LM = window.LM || (window.LM = {});
    LM.chat = LM.chat || {};

    /* ── Icon (image) slots ── */

    /**
     * Send a chat image shortcode for slot N.
     * Reads the global picNurlimg variable (set by LMexpress.js).
     * @param {number} index — 1 through 6
     */
    function sendIcon(index) {
        var url = window['pic' + index + 'urlimg'] || '';
        if (window.application && typeof window.application.sendChatMessage === 'function') {
            window.application.sendChatMessage(101, '[img]' + url + '[/img]');
        }
    }

    /**
     * Save the tooltip/data label for a pic slot.
     * @param {number} index — 1 through 6
     */
    function setPicData(index) {
        var $ = window.jQuery || window.$;
        if (!$) return;
        var val = $('#pic' + index + 'data').val() || '';
        localStorage.setItem('pic' + index + 'dataimg', val);
        $('#sendicon' + index).attr('data-original-title', val);
    }

    /**
     * Save + load the URL for a pic slot.
     * Falls back to the default from _lmChatDefaults.
     * @param {number} index — 1 through 6
     * @returns {string} the resolved URL
     */
    function setPicUrl(index) {
        var $ = window.jQuery || window.$;
        var defaults = window._lmChatDefaults || {};
        var val = $ ? String($('#pic' + index + 'url').val() || '').trim() : '';
        val = val || defaults['pic' + index + 'urlimg'] || '';
        window['pic' + index + 'urlimg'] = val;
        localStorage.setItem('pic' + index + 'urlimg', val);
        return val;
    }

    /* ── YouTube slots ── */

    /**
     * Send a chat YouTube shortcode for slot N.
     * Requires a clan tag or the ℄ symbol in the nick.
     * @param {number} index — 1 through 6
     */
    function sendYt(index) {
        var $ = window.jQuery || window.$;
        var url = window['yt' + index + 'url'] || '';
        var hasClan = false;
        if ($) {
            hasClan = ($('#clantag').val() || '') !== '' ||
                      (document.getElementById('nick') && document.getElementById('nick').value.indexOf('℄') !== -1);
        }
        if (hasClan) {
            if (window.application && typeof window.application.sendChatMessage === 'function') {
                window.application.sendChatMessage(101, '[yt]' + url + '[/yt]');
            }
        } else {
            /* Premadeletter39 is the "you need a clan tag" i18n text */
            var msg = window.Premadeletter39 || 'You need a clan tag to send YouTube links.';
            if (window.toastr && typeof window.toastr.info === 'function') {
                window.toastr.info(msg);
            }
        }
    }

    /**
     * Save the tooltip/data label for a YT slot.
     * @param {number} index — 1 through 6
     */
    function setYtData(index) {
        var $ = window.jQuery || window.$;
        if (!$) return;
        var val = $('#yt' + index + 'data').val() || '';
        localStorage.setItem('yt' + index + 'dataimg', val);
        $('#sendyt' + index).attr('data-original-title', val);
    }

    /**
     * Save + load the URL for a YT slot.
     * Falls back to the default from _lmChatDefaults.
     * @param {number} index — 1 through 6
     * @returns {string} the resolved URL
     */
    function setYtUrl(index) {
        var $ = window.jQuery || window.$;
        var defaults = window._lmChatDefaults || {};
        var val = $ ? String($('#yt' + index + 'url').val() || '').trim() : '';
        val = val || defaults['yt' + index + 'url'] || '';
        window['yt' + index + 'url'] = val;
        localStorage.setItem('yt' + index + 'url', val);
        return val;
    }

    /* ── Register on namespace ── */

    LM.chat.sendIcon   = sendIcon;
    LM.chat.sendYt     = sendYt;
    LM.chat.setPicData = setPicData;
    LM.chat.setPicUrl  = setPicUrl;
    LM.chat.setYtData  = setYtData;
    LM.chat.setYtUrl   = setYtUrl;

    /* ── Backward-compat globals ──
     * The frozen LMexpress.js defines these 36 functions at the top level.
     * We do NOT overwrite them (the frozen file's definitions win on pages
     * that load LMexpress.js). These are provided for any entry point that
     * loads the modules WITHOUT loading the frozen file (e.g. a future
     * modular LMexpress.html), and for new code that wants LM.chat.*. */
    for (var i = 1; i <= 6; i++) {
        if (typeof window['sendicon' + i] !== 'function')   window['sendicon' + i]   = sendIcon.bind(null, i);
        if (typeof window['sendyt' + i]   !== 'function')   window['sendyt' + i]     = sendYt.bind(null, i);
        if (typeof window['setpic' + i + 'data'] !== 'function') window['setpic' + i + 'data'] = setPicData.bind(null, i);
        if (typeof window['setpic' + i + 'url']  !== 'function') window['setpic' + i + 'url']  = setPicUrl.bind(null, i);
        if (typeof window['setyt' + i + 'data']  !== 'function') window['setyt' + i + 'data']  = setYtData.bind(null, i);
        if (typeof window['setyt' + i + 'url']   !== 'function') window['setyt' + i + 'url']   = setYtUrl.bind(null, i);
    }
})();
