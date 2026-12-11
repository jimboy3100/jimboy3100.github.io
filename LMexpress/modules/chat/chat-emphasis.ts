// @ts-check
/* Chat emphasis (OChatBetter message highlights) & Discord webhook configuration.
 * Extracted from LMexpress.js (L3454-3490, L4299-4418).
 */
(function () {
    'use strict';
    if (window._lmChatEmphasisLoaded) return;
    window._lmChatEmphasisLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    /** @param {number} slot */
    function setDiscordWebhook(slot: number) {
        var val: string = String($('#discwebhook' + slot).val() || '');
        var varName = 'discwebhook' + slot;
        window.lmWinSet(varName, val);
        if (~val.indexOf('discordapp.com/api/webhooks/') || ~val.indexOf('discord.com/api/webhooks/')) {
            /* false when full or blocked: a throw here skipped the Discord SIP load */
            window.lmUtil.lsSet(varName, val);
            /* once per session, through the one feature loader (feature-loaders.js) */
            var L = window._lmLoader;
            if (slot === 1 && L && L.load) L.load('discordSip', 'https://www.legendmod.ml/LMexpress/utils/DiscordSIP.user.js?v=' + (window.OgVer || ''));
        } else if (val === '') {
            window.lmUtil.lsSet(varName, val);
        } else if (window.toastr && window.Premadeletter36) {
            toastr.error(window.Premadeletter36).css('width', '210px');
        }
    }

    function setdiscwebhook1() { setDiscordWebhook(1); }
    function setdiscwebhook2() { setDiscordWebhook(2); }

    /** Observe #chat-box and #message-box to emphasize newly arrived messages. */
    function emphasischat() {
        var global = window;
        /* the handlers below are added after the literal (hist_add ... inpt_hide) */
        /** @typedef {{ name: string, log: (msg: string) => void, hist_add: (nodes: NodeList) => void,
         *     hist_show: (withTimer: boolean) => void, inpt_show: () => void, inpt_hide: () => void }} OChatMy */
        type OChatMy = { name: string, log: (msg: string) => void, hist_add: (nodes: NodeList) => void,
    hist_show: (withTimer: boolean) => void, inpt_show: () => void, inpt_hide: () => void };
        var my = /** @type {OChatMy} */ (({
            name: 'OChatBetter', // i18n-ok: internal module name
            log: function (msg) { console.log(this.name + ':' + msg); }
        }) as OChatMy);
        /** @type {{ obs_hist?: MutationObserver, obs_inpt?: MutationObserver, histhide_timeID?: number | null, histhide_enable?: boolean }} */
        var stat: { obs_hist?: MutationObserver, obs_inpt?: MutationObserver, histhide_timeID?: number | null, histhide_enable?: boolean } = {};
        /** @type {{ emphasis_bgcolor?: string, emphasis_time?: number, histhide_time?: number, scroll_dulation?: number }} */
        var cfg: { emphasis_bgcolor?: string, emphasis_time?: number, histhide_time?: number, scroll_dulation?: number } = {};
        var cfgOrg = {
            emphasis_bgcolor: 'rgba(128,128,128,0.9)',
            emphasis_time: 5000,
            histhide_time: 10000,
            scroll_dulation: 200
        };

        function initialize() {
            cfg = cfgOrg;
            global.lmWinSet(my.name, { my: my, stat: stat, cfg: cfg });
            stat.obs_hist = new MutationObserver(function (mutations) {
                mutations.forEach(function (mutation) { my.hist_add(mutation.addedNodes); });
            });
            var chatBoxNode = $('#chat-box').get(0);
            if (chatBoxNode) stat.obs_hist.observe(chatBoxNode, { childList: true });

            stat.obs_inpt = new MutationObserver(function (mutations) {
                mutations.forEach(function (mutation) {
                    if (mutation.attributeName !== 'style') return;
                    var displayValue = /** @type {HTMLElement} */ ((mutation.target) as HTMLElement).style.display;
                    if (displayValue === 'block') my.inpt_show();
                    else if (displayValue === 'none') my.inpt_hide();
                });
            });
            var msgBoxNode = $('#message-box').get(0);
            if (msgBoxNode) stat.obs_inpt.observe(msgBoxNode, { attributes: true });
        }

        function preLoop() {
            if (document.getElementById('top5-hud')) { initialize(); return; }
            var obs = new MutationObserver(function (_m, observer) {
                if (document.getElementById('top5-hud')) {
                    observer.disconnect();
                    initialize();
                }
            });
            obs.observe(document.body, { childList: true, subtree: true });
        }

        my.hist_add = function (nodes) {
            my.hist_show(true);
            nodes.forEach(function (nodeElem) {
                var node = $(nodeElem);
                if (node.hasClass('message')) {
                    var bgOrg = node.css('background-color');
                    node.css('background-color', cfg.emphasis_bgcolor);
                    setTimeout(function () { node.css('background-color', bgOrg); }, cfg.emphasis_time);
                }
            });
            var chatBox = $('#chat-box');
            chatBox.perfectScrollbar('update');
            chatBox.animate({ scrollTop: chatBox.prop('scrollHeight') }, cfg.scroll_dulation);
        };
        my.hist_show = function (withTimer) {
            if (stat.histhide_timeID) {
                clearTimeout(stat.histhide_timeID);
                stat.histhide_timeID = null;
            }
            if ($('#chat-box').css('display') === 'none') stat.histhide_enable = true;
            if (stat.histhide_enable && withTimer) {
                stat.histhide_timeID = setTimeout(function () { stat.histhide_enable = false; }, cfg.histhide_time);
            }
        };
        my.inpt_show = function () { my.hist_show(false); };
        my.inpt_hide = function () { };

        preLoop();
    }

    LM.chat.setDiscordWebhook = setDiscordWebhook;
    LM.chat.emphasisChat      = emphasischat;

    if (typeof window.setdiscwebhook1 !== 'function') window.setdiscwebhook1 = setdiscwebhook1;
    if (typeof window.setdiscwebhook2 !== 'function') window.setdiscwebhook2 = setdiscwebhook2;
    if (typeof window.emphasischat !== 'function')    window.emphasischat    = emphasischat;
})();
