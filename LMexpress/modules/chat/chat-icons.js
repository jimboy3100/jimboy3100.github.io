/* Chat Icons & YouTube Slots — parameterised versions of sendicon1–6,
 * setpic1data–6, sendyt1–6, setyt1data–6, setyt1url–6.
 *
 * The frozen LMexpress.js (L2744–2942) defines 30 nearly identical functions
 * (6 image send + 6 tooltip save + 6 YT send + 6 YT tooltip + 6 YT URL parse).
 * This module collapses them into 5 parameterised helpers on LM.chat and also
 * re-registers the numbered globals so HTML onclick handlers keep working.
 *
 * Since LMexpress.js loads AFTER this module and re-declares the same globals,
 * the frozen versions will overwrite ours. That's fine — the canonical versions
 * live on LM.chat.* for other modules to use, and the HTML onclick calls go
 * through window.* (which end up being the frozen file's identical copies).
 *
 * Load order: after _namespace.js, before LMexpress.js.
 */
(function () {
    'use strict';
    if (window._lmChatIconsLoaded) return;
    window._lmChatIconsLoaded = true;

    var LM = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    /* ---- Image slots ---- */

    /** Send image N to chat. @param {number} n 1-6 */
    function sendIcon(n) {
        var urlVar = window['pic' + n + 'urlimg'];
        if (urlVar && window.application && window.application.sendChatMessage) {
            window.application.sendChatMessage(101, '[img]' + urlVar + '[/img]');
        }
    }

    /** Save tooltip for image slot N. @param {number} n 1-6 */
    function setPicData(n) {
        var val = window.jQuery && $('#pic' + n + 'data').val();
        if (val != null) {
            localStorage.setItem('pic' + n + 'dataimg', val);
            $('#sendicon' + n).attr('data-original-title', val);
        }
    }

    /* ---- YouTube slots ---- */

    /** Send YouTube link N to chat (requires clan tag or ℄). @param {number} n 1-6 */
    function sendYt(n) {
        var clantag = window.jQuery && $('#clantag').val();
        var nick = document.getElementById('nick');
        if ((clantag && clantag !== '') || (nick && nick.value && nick.value.includes('℄'))) {
            var url = window['yt' + n + 'url'];
            if (url && window.application && window.application.sendChatMessage) {
                window.application.sendChatMessage(101, '[yt]' + url + '[/yt]');
            }
        } else {
            if (window.toastr && window.Premadeletter39) {
                window.toastr.info(window.Premadeletter39);
            }
        }
    }

    /** Save tooltip for YT slot N. @param {number} n 1-6 */
    function setYtData(n) {
        var val = window.jQuery && $('#yt' + n + 'data').val();
        if (val != null) {
            localStorage.setItem('yt' + n + 'dataimg', val);
            $('#sendyt' + n).attr('data-original-title', val);
        }
    }

    /** Parse and save YouTube URL for slot N. @param {number} n 1-6 */
    function setYtUrl(n) {
        var defaults = window._lmChatDefaults || {};
        var raw = (window.jQuery && String($('#yt' + n + 'url').val() || '').trim()) || defaults['yt' + n + 'url'] || '';
        var parsed = raw;
        if (typeof window.getParameterByName === 'function') {
            var v = window.getParameterByName('v', raw);
            if (v != null) parsed = v;
        }
        window['yt' + n + 'url'] = parsed;
        localStorage.setItem('yt' + n + 'urlimg', parsed);
        return parsed;
    }

    /* ---- Register numbered globals (overwritten later by frozen LMexpress.js) ---- */
    for (var i = 1; i <= 6; i++) {
        (function (n) {
            if (typeof window['sendicon' + n] === 'undefined')  window['sendicon' + n]  = function () { sendIcon(n); };
            if (typeof window['setpic' + n + 'data'] === 'undefined') window['setpic' + n + 'data'] = function () { setPicData(n); };
            if (typeof window['sendyt' + n] === 'undefined')    window['sendyt' + n]    = function () { sendYt(n); };
            if (typeof window['setyt' + n + 'data'] === 'undefined') window['setyt' + n + 'data'] = function () { setYtData(n); };
            if (typeof window['setyt' + n + 'url'] === 'undefined')  window['setyt' + n + 'url']  = function () { setYtUrl(n); };
        })(i);
    }

    /* ---- Public API ---- */
    LM.chat.sendIcon  = sendIcon;
    LM.chat.setPicData = setPicData;
    LM.chat.sendYt    = sendYt;
    LM.chat.setYtData = setYtData;
    LM.chat.setYtUrl  = setYtUrl;
})();
