// @ts-check
/* Discord webhook configuration (the file keeps its old name, a public URL).
 * Extracted from LMexpress.js (L3454-3490, L4299-4418).
 */
(function () {
    'use strict';
    if (window._lmChatEmphasisLoaded) return;
    window._lmChatEmphasisLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    var DISCORD_WEBHOOK_RE = /^https:\/\/(?:discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9_.-]+\/?$/i;

    /** @param {number} slot */
    function setDiscordWebhook(slot: number) {
        var val: string = String($('#discwebhook' + slot).val() || '').trim();
        var varName = 'discwebhook' + slot;
        if (DISCORD_WEBHOOK_RE.test(val)) {
            window.lmWinSet(varName, val);
            /* false when full or blocked: a throw here skipped the Discord SIP load */
            window.lmUtil.lsSet(varName, val);
            /* once per session, through the one feature loader (feature-loaders.js) */
            var L = window._lmLoader;
            if (slot === 1 && L && L.load) L.load('discordSip', 'https://www.legendmod.ml/LMexpress/utils/DiscordSIP.user.js?v=' + (window.OgVer || ''));
        } else if (val === '') {
            window.lmWinSet(varName, val);
            window.lmUtil.lsSet(varName, val);
        } else if (window.toastr && typeof window.toastr.error === 'function' && window.Premadeletter36) {
            var errToast = (window.toastr.error as unknown as (m: string) => { css?: (k: string, v: string) => void } | undefined)(window.Premadeletter36);
            if (errToast && typeof errToast.css === 'function') errToast.css('width', '210px');
        }
    }

    function setdiscwebhook1() { setDiscordWebhook(1); }
    function setdiscwebhook2() { setDiscordWebhook(2); }

    LM.chat.setDiscordWebhook = setDiscordWebhook;

    if (typeof window.setdiscwebhook1 !== 'function') window.setdiscwebhook1 = setdiscwebhook1;
    if (typeof window.setdiscwebhook2 !== 'function') window.setdiscwebhook2 = setdiscwebhook2;
})();
