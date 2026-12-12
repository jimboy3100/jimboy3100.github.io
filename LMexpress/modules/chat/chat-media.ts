// @ts-check
/* Chat Media Slots — canonical single source of truth for the 6 chat image/GIF
 * shortcuts and 6 YouTube video shortcuts (sendicon1-6, setpic1data/url-6,
 * sendyt1-6, setyt1data/url-6) + default slot URLs/labels.
 *
 * Replaces duplicate chat-icons.js + old chat-media.js and preserves exact
 * localStorage keys (pic1-6urlimg, pic1-6dataimg, yt1-6urlimg, yt1-6dataimg).
 *
 * Load order: after _namespace.js, before boot/init.js.
 */
(function () {
    'use strict';
    if (window._lmChatMediaLoaded) return;
    window._lmChatMediaLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    /* Default presets when localStorage slots are blank */
    /** @type {Record<string, string>} */
    var DEFAULT_MEDIA: Record<string, string> = {
        pic1urlimg: 'https://i.imgur.com/RVBi3T1.gif',
        pic2urlimg: 'https://i.imgur.com/p2T29QE.gif',
        pic3urlimg: 'https://i.imgur.com/EucIfYY.gif',
        pic4urlimg: 'https://i.imgur.com/KOoBDaK.gif',
        pic5urlimg: 'https://i.imgur.com/CS03xWv.gif',
        pic6urlimg: 'https://i.imgur.com/tfMUu2J.gif',
        pic1dataimg: 'Bad Choice!',
        pic2dataimg: 'Why?',
        pic3dataimg: 'Yow!!',
        pic4dataimg: 'Death!',
        pic5dataimg: 'Relax!',
        pic6dataimg: 'Legend Mod!',
        yt1url: 'dQw4w9WgXcQ',
        yt2url: 'btPJPFnesV4',
        yt3url: 'UD-MkihnOXg',
        yt4url: 'vpoqWs6BuIY',
        yt5url: 'VUvfn5-BLM8',
        yt6url: 'CnIfNSpCf70',
        yt1data: 'Rick Astley - Never Gonna Give You Up',
        yt2data: 'Survivor - Eye Of The Tiger',
        yt3data: 'Lion king - The Lion Sleeps Tonight',
        yt4data: 'Agario - Jumbo Solo vs Teams',
        yt5data: 'Agario - Kill3r vs Teams',
        yt6data: 'Promotional'
    };

    Object.keys(DEFAULT_MEDIA).forEach(function (k) {
        if (typeof window.lmWinGet(k) === 'undefined') window.lmWinSet(k, DEFAULT_MEDIA[k]);
    });

    if (!window._lmChatDefaults) {
        window._lmChatDefaults = {
            pic1urlimg: DEFAULT_MEDIA['pic1urlimg'], pic2urlimg: DEFAULT_MEDIA['pic2urlimg'],
            pic3urlimg: DEFAULT_MEDIA['pic3urlimg'], pic4urlimg: DEFAULT_MEDIA['pic4urlimg'],
            pic5urlimg: DEFAULT_MEDIA['pic5urlimg'], pic6urlimg: DEFAULT_MEDIA['pic6urlimg'],
            yt1url: DEFAULT_MEDIA['yt1url'], yt2url: DEFAULT_MEDIA['yt2url'],
            yt3url: DEFAULT_MEDIA['yt3url'], yt4url: DEFAULT_MEDIA['yt4url'],
            yt5url: DEFAULT_MEDIA['yt5url'], yt6url: DEFAULT_MEDIA['yt6url']
        };
    }
    /* a video id as the chat shows it ([yt]id[/yt]: app-chat-upload.js parseMessage) */
    var YT_ID = /^[\w-]{11}$/;
    var SAFE_IMG_FALLBACK_RE = /^https?:\/\/(?:i\.(?:imgur|hizliresim)\.com\/\w{5,12}|i\.(?:ibb\.co|postimg\.cc)\/\w{5,12}\/[\w.-]{1,120})\.(?:jpg|jpeg|png|gif|webp)\??\d*$/i;

    function normalizeSafeImgUrl(raw: unknown): string | null {
        if (LM.chat && typeof LM.chat.safeChatImgUrl === 'function') {
            return LM.chat.safeChatImgUrl(raw);
        }
        var s = String(raw == null ? '' : raw).trim();
        if (!s || s.length > 255 || /[\s"'<>`\\]/.test(s)) return null;
        var norm = s.replace(/^http:\/\//i, 'https://');
        return SAFE_IMG_FALLBACK_RE.test(norm) ? norm : null;
    }

    function isElTeamChatMode(): boolean {
        return !!(window.legendmod && window.legendmod.isLegendWorld && window.legendmod.gameMode === ':teams');
    }

    function warnNotConnected(): void {
        if (window.toastr && typeof window.toastr.warning === 'function') {
            var prefix = window.Premadeletter123 ? '<b>[' + window.Premadeletter123 + ']:</b> ' : '';
            var msg = typeof window.lmT === 'function' ? window.lmT('game1.chat.notConnected') : '';
            if (!msg || msg === 'game1.chat.notConnected') msg = 'Chat is not connected, message not sent.';
            window.toastr.warning(prefix + msg);
        }
    }

    function getActiveChatNick(): string {
        var nick = (window.ogarcopythelb && window.ogarcopythelb.nick) || 'Unnamed';
        if (window.multiboxPlayerEnabled && typeof window.profiles !== 'undefined' && window.profiles &&
            typeof window.getActiveSpect === 'function' && typeof window.lmMbProfileIdx === 'function') {
            var pIdx = window.lmMbProfileIdx(window.getActiveSpect(window.multiboxPlayerEnabled) || ({} as LmMbUnit));
            if (window.profiles[pIdx] && window.profiles[pIdx]!.nick) nick = String(window.profiles[pIdx]!.nick);
        }
        return nick;
    }

    function sendMediaShortcut(cmdType: 13 | 14, tag: 'img' | 'yt', payload: string): boolean {
        var app = window.application;
        if (!app) { warnNotConnected(); return false; }
        var sentAgile = typeof app.sendAgileCommand === 'function'
            ? app.sendAgileCommand(cmdType, payload)
            : false;
        var ws = window.ogarioWS;
        var needDeltaCompat = !!(ws && typeof ws.hasLegacyDeltaPeers === 'function' && ws.hasLegacyDeltaPeers());
        var elTeamOnly = !!(isElTeamChatMode() && !sentAgile);
        var legacyMsg = '[' + tag + ']' + payload + '[/' + tag + ']';
        var sentLegacy = false;
        if ((needDeltaCompat || !sentAgile || elTeamOnly) && typeof app.sendChatMessage === 'function') {
            sentLegacy = app.sendChatMessage(101, legacyMsg) !== false;
        }
        if (sentAgile && !sentLegacy && typeof app.displayChatMessage === 'function') {
            var timeStr = new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1');
            var nick = getActiveChatNick();
            app.displayChatMessage(timeStr, 101, app.playerID, nick + ': ' + legacyMsg, null, nick, true, true);
        }
        var sent = !!(sentAgile || sentLegacy);
        if (!sent) warnNotConnected();
        return sent;
    }

    /** @param {number | string} n slot 1-6 */
    function sendIcon(n: number | string): boolean {
        var url = normalizeSafeImgUrl(window.lmWinGet('pic' + n + 'urlimg'));
        if (!url) {
            if (window.toastr && typeof window.toastr.warning === 'function' && typeof window.lmT === 'function') {
                window.toastr.warning(window.lmT('modules.chat.imgInvalid'));
            }
            return false;
        }
        return sendMediaShortcut(13, 'img', url);
    }

    /* Store a slot's value (#212). The fields are written on blur: a field marked data-lm-unread holds
     * nothing read from storage (boot/init.js marks it when that read was refused), so its value applies
     * for this session and the key is written only once it reads as not there (lmUtil.lsWritable). */
    /** @param {string} fieldId @param {string} key @param {string} val */
    function saveSlot(fieldId: string, key: string, val: string) {
        var $: LmJQueryStatic | undefined = window.jQuery || window.$;
        var $f = $ ? $('#' + fieldId) : null;
        if ($f && $f.length && typeof $f.attr === 'function' && $f.attr('data-lm-unread')) { if (!window.lmUtil.lsWritable(key)) return; $f.removeAttr('data-lm-unread'); }
        window.lmUtil.lsSet(key, val);
    }

    /** @param {number | string} n slot 1-6 */
    function setPicData(n: number | string) {
        var $: LmJQueryStatic | undefined = window.jQuery || window.$;
        if ($ && typeof document !== 'undefined' && document && typeof document.getElementById === 'function' && !document.getElementById('pic' + n + 'data') && !$('#pic' + n + 'data').length) return;
        var raw = $ ? $('#pic' + n + 'data').val() : '';
        var val: string = raw != null ? String(raw) : '';
        window.lmWinSet('pic' + n + 'dataimg', val);
        saveSlot('pic' + n + 'data', 'pic' + n + 'dataimg', val);
        if ($ && $('#sendicon' + n).length) {
            $('#sendicon' + n).attr('data-original-title', val);
        }
    }

    /** @param {number | string} n slot 1-6 */
    function setPicUrl(n: number | string) {
        var $: LmJQueryStatic | undefined = window.jQuery || window.$;
        var defaults = window._lmChatDefaults || DEFAULT_MEDIA;
        var raw = $ ? String($('#pic' + n + 'url').val() || '').trim() : '';
        if (!raw) {
            var defVal = defaults['pic' + n + 'urlimg'] || '';
            window.lmWinSet('pic' + n + 'urlimg', defVal);
            saveSlot('pic' + n + 'url', 'pic' + n + 'urlimg', defVal);
            return defVal;
        }
        var val = normalizeSafeImgUrl(raw);
        if (!val) {
            var kept = normalizeSafeImgUrl(window.lmWinGet('pic' + n + 'urlimg'));
            if (window.toastr && typeof window.toastr.warning === 'function' && typeof window.lmT === 'function') {
                window.toastr.warning(window.lmT('modules.chat.imgInvalid'));
            }
            return kept || defaults['pic' + n + 'urlimg'] || '';
        }
        window.lmWinSet('pic' + n + 'urlimg', val);
        saveSlot('pic' + n + 'url', 'pic' + n + 'urlimg', val);
        return val;
    }

    /** @param {number | string} n slot 1-6 */
    function sendYt(n: number | string): boolean {
        /* no clan tag needed (as sendIcon): a player without a tag sends videos to the relay room it is
         * in; the video-id check below, the relay's size and rate checks and the receivers' mute and
         * repeat handling stay */
        var url = String(window.lmWinGet('yt' + n + 'url') || '').trim();
        /* only a video id the chat shows (YT_ID), as setYtUrl keeps it */
        if (url && YT_ID.test(url)) {
            return sendMediaShortcut(14, 'yt', url);
        }
        if (window.toastr && typeof window.toastr.warning === 'function' && typeof window.lmT === 'function') {
            window.toastr.warning(window.lmT('modules.chat.ytInvalid'));
        }
        return false;
    }

    /** @param {number | string} n slot 1-6 */
    function setYtData(n: number | string) {
        var $: LmJQueryStatic | undefined = window.jQuery || window.$;
        if ($ && typeof document !== 'undefined' && document && typeof document.getElementById === 'function' && !document.getElementById('yt' + n + 'data') && !$('#yt' + n + 'data').length) return;
        var raw = $ ? $('#yt' + n + 'data').val() : '';
        var val: string = raw != null ? String(raw) : '';
        window.lmWinSet('yt' + n + 'data', val);
        saveSlot('yt' + n + 'data', 'yt' + n + 'dataimg', val);
        if ($ && $('#sendyt' + n).length) {
            $('#sendyt' + n).attr('data-original-title', val);
        }
    }

    /** @param {number | string} n slot 1-6 */
    function setYtUrl(n: number | string) {
        var $: LmJQueryStatic | undefined = window.jQuery || window.$;
        var defaults = window._lmChatDefaults || DEFAULT_MEDIA;
        var raw = ($ ? String($('#yt' + n + 'url').val() || '').trim() : '') || defaults['yt' + n + 'url'] || '';
        /* the video id of any YouTube link (chat-embeds.js youtubeId: watch?v=, youtu.be/, shorts/, embed/,
         * live/): only watch?v= was read, so a share link (youtu.be/<id>) was sent as [yt]<link>[/yt],
         * which no chat shows as a video (parseMessage takes an 11-character id) */
        var ytId = LM.chat && typeof LM.chat.youtubeId === 'function' ? LM.chat.youtubeId : null;
        var parsed = ytId ? ytId(raw) : null;
        /* only an id the chat shows as a video (YT_ID: exactly 11 characters) is kept (#146
         * LM-SOFT-MEDIA-01): any other text (an id of 6 or 20 characters, another site's link) was stored
         * and sent as [yt]text[/yt], which every chat shows as that text. It changes nothing: the slot
         * keeps the video it had (also when the value stored before is read at start) */
        var val = YT_ID.test(String(parsed || '')) ? String(parsed) : YT_ID.test(raw) ? raw : '';
        if (!val) {
            var kept = String(window.lmWinGet('yt' + n + 'url') || '');
            if (window.toastr && typeof window.toastr.warning === 'function' && typeof window.lmT === 'function') window.toastr.warning(window.lmT('modules.chat.ytInvalid'));
            return YT_ID.test(kept) ? kept : defaults['yt' + n + 'url'] || '';
        }
        window.lmWinSet('yt' + n + 'url', val);
        saveSlot('yt' + n + 'url', 'yt' + n + 'urlimg', val);
        return val;
    }

    for (var i = 1; i <= 6; i++) {
        (function (n) {
            if (typeof window.lmWinGet('sendicon' + n) !== 'function')    window.lmWinSet('sendicon' + n, function () { return sendIcon(n); });
            if (typeof window.lmWinGet('setpic' + n + 'data') !== 'function') window.lmWinSet('setpic' + n + 'data', function () { setPicData(n); });
            if (typeof window.lmWinGet('setpic' + n + 'url') !== 'function')  window.lmWinSet('setpic' + n + 'url', function () { return setPicUrl(n); });
            if (typeof window.lmWinGet('sendyt' + n) !== 'function')      window.lmWinSet('sendyt' + n, function () { return sendYt(n); });
            if (typeof window.lmWinGet('setyt' + n + 'data') !== 'function')  window.lmWinSet('setyt' + n + 'data', function () { setYtData(n); });
            if (typeof window.lmWinGet('setyt' + n + 'url') !== 'function')   window.lmWinSet('setyt' + n + 'url', function () { return setYtUrl(n); });
        })(i);
    }

    LM.chat.DEFAULT_MEDIA = DEFAULT_MEDIA;
    LM.chat.sendIcon      = sendIcon;
    LM.chat.sendYt        = sendYt;
    LM.chat.setPicData    = setPicData;
    LM.chat.setPicUrl     = setPicUrl;
    LM.chat.setYtData     = setYtData;
    LM.chat.setYtUrl      = setYtUrl;
})();
