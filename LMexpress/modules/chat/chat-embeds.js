// @ts-check
/* Chat Embeds, Shortcodes & Protocol Command Handler.
 * Extracts _lmYoutubeId, _lmHostIs, _lmSafeChatUrl, MsgCommands1, isLegendExpress,
 * MsgServCommandsreturner2, MsgServCommandsreturner, Universalchatfix
 * from LMexpress.js (L2024-2448) plus the #toast-container / #chat-box embed observer
 * from initializeLM (L6540-6608).
 *
 * Depends on: utils/html-escape.js, i18n/i18n-bridge.js, theme/hud-bg.js,
 *             ui/hud-logs.js (newsubmit), ui/effects.js (settrolling)
 */
(function () {
    'use strict';
    if (window._lmChatEmbedsLoaded) return;
    window._lmChatEmbedsLoaded = true;

    /** @type {LmModules} */
    var LM = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    var xT = window._lmxT || String;
    var xE = window._lmxE || String;
    /** @param {unknown} s */
    function esc(s) { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); } /* owner: utils/html-escape.js */

    /** @param {string} url */
    function _lmYoutubeId(url) {
        var id = typeof window.getParameterByName === 'function' ? window.getParameterByName('v', url) : null;
        if (!id) {
            var m = String(url || '').match(/(?:youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{6,20})/);
            id = m ? m[1] : null;
        }
        return /^[A-Za-z0-9_-]{6,20}$/.test(String(id || '')) ? id : null;
    }

    /** @param {string} value @param {RegExp} re */
    function _lmHostIs(value, re) {
        try { return re.test(new URL(value).hostname.toLowerCase()); } catch (e) { return false; }
    }

    /** @param {unknown} value */
    function _lmSafeChatUrl(value) {
        return /^https?:\/\/[^\s"'<>`\\]+$/i.test(String(value || ''));
    }

    /** Process incoming Legend Mod chat shortcodes ([url], [tag], [yut], [discord], Legend.Mod, [Dos*]).
     *  trusted: false = the line is not from the team (an AgarTool chat line, a replayed line);
     *  the chat observer passes it (_lmTeamLine), direct callers leave it out.
     *  @param {string} MSGCOMMANDS @param {string} MSGNICK
     *  @param {any} MSGEL the line's jQuery element (jQuery is untyped) @param {boolean} [trusted] */
    function MsgCommands1(MSGCOMMANDS, MSGNICK, MSGEL, trusted) {
        MSGNICK = esc(MSGNICK);
        function _lmRemoveCmdMsg() {
            if (MSGEL && MSGEL.length) MSGEL.remove();
        }
        var toastOpts = { timeOut: 20000, extendedTimeOut: 20000 };
        var noBtn = /** @param {string} cls */ function (cls) {
            return '<br><button class="btn btn-sm btn-warning btn-spectate ' + cls + '" style="width: 100%;margin-top: -10px;">' + window.Premadeletter25 + '</button>';
        };

        /* below: split() returns at least one part, so pop() is a string */
        if (MSGCOMMANDS.includes('[url]')) {
            MSGCOMMANDS = /** @type {string} */ (MSGCOMMANDS.split('[url]').pop()).split('[/url]')[0];
            if (!/^https?:\/\//i.test(MSGCOMMANDS)) MSGCOMMANDS = 'https://' + MSGCOMMANDS;
            if (!_lmSafeChatUrl(MSGCOMMANDS)) return;
            if ($('#nick').val().includes('url') == false) _lmRemoveCmdMsg();
            var tUrl = toastr.warning(
                window.Premadeletter22 + ' ' + MSGNICK + ' ' + window.Premadeletter63 +
                ': <a id="visiturl" href="' + esc(MSGCOMMANDS) + '" target="_blank" rel="noopener"><font color="blue">' + esc(MSGCOMMANDS) + '</font></a></br>' +
                ' <button id="acceptURL" class="btn btn-block btn-info" style="margin-top: 10px;border-color: darkblue;">' + window.Premadeletter24 + '</button>' +
                noBtn('btn-nodo-hideall'), '', toastOpts
            ).css('width', '250px');
            tUrl.find('#acceptURL').click(function () { window.open(MSGCOMMANDS, '_blank', 'noopener'); });
        } else if (MSGCOMMANDS.includes('[tag]') && MSGCOMMANDS.includes('[/tag]')) {
            if ($('#nick').val().includes('tag') == false) _lmRemoveCmdMsg();
            MSGCOMMANDS = /** @type {string} */ (MSGCOMMANDS.split('[tag]').pop()).split('[/tag]')[0];
            var tagVerb = MSGCOMMANDS != '' ? xE('pack.wantsYouToUse') : xE('pack.wantsYouToRemove');
            var tTag = toastr.warning(
                window.Premadeletter22 + ' ' + MSGNICK + ' ' + tagVerb +
                ': <i id="visiturl"><font color="blue">' + esc(MSGCOMMANDS) + '</font></i></br>' +
                ' <button id="acceptURL" class="btn btn-block btn-info" style="margin-top: 10px;border-color: darkblue;">' + window.Premadeletter24 + '</button>' +
                noBtn('btn-nodo-hideall'), '', toastOpts
            ).css('width', '250px');
            tTag.find('#acceptURL').click(function () {
                $('#clantag').val(MSGCOMMANDS);
                $('#clantag').css('background-color', '#ff6347');
                if (typeof window.newsubmit === 'function') window.newsubmit();
            });
        } else if (MSGCOMMANDS.includes('[yut]')) {
            MSGCOMMANDS = /** @type {string} */ (MSGCOMMANDS.split('[yut]').pop()).split('[/yut]')[0];
            if (!/^https?:\/\//i.test(MSGCOMMANDS)) MSGCOMMANDS = 'https://' + MSGCOMMANDS;
            if (!_lmSafeChatUrl(MSGCOMMANDS)) return;
            var yutId = _lmYoutubeId(MSGCOMMANDS);
            if (!yutId) return;
            var yutList = typeof window.getParameterByName === 'function' ? window.getParameterByName('list', MSGCOMMANDS) : '';
            MSGCOMMANDS = 'https://www.youtube.com/watch?v=' + yutId +
                (/^[A-Za-z0-9_-]{6,64}$/.test(String(yutList || '')) ? '&list=' + yutList : '');
            if ($('#nick').val().includes('yut') == false) _lmRemoveCmdMsg();
            var tYut = toastr.warning(
                window.Premadeletter22 + ' ' + MSGNICK + ' ' + window.Premadeletter63 +
                ': <a id="visiturl" href="' + esc(MSGCOMMANDS) + '" target="_blank" rel="noopener"><font color="blue">' + esc(MSGCOMMANDS) + '</font></a></br>' +
                ' <button id="acceptURL" class="btn btn-block btn-info" style="margin-top: 10px;border-color: darkblue;">' + window.Premadeletter24 + '</button>' +
                noBtn('btn-nodo-hideall'), '', toastOpts
            ).css('width', '250px');
            tYut.find('#acceptURL').click(function () { window.open(MSGCOMMANDS, '_blank', 'noopener'); });
        } else if (MSGCOMMANDS.includes('[discord]')) {
            MSGCOMMANDS = /** @type {string} */ (MSGCOMMANDS.split('[discord]').pop()).split('[/discord]')[0];
            if (!/^https?:\/\//i.test(MSGCOMMANDS)) MSGCOMMANDS = 'https://' + MSGCOMMANDS;
            if (!_lmSafeChatUrl(MSGCOMMANDS)) return;
            if (_lmHostIs(MSGCOMMANDS, /(^|\.)(discord\.gg|discord\.com|discordapp\.com)$/)) {
                if ($('#nick').val().includes('discord') == false) _lmRemoveCmdMsg();
                var tDc = toastr.warning(
                    '<img src="https://www.legendmod.ml/LMexpress/assets/icons/icondiscord.png" style="float:left;width:100px;height:100px;">' +
                    window.Premadeletter22 + ' ' + MSGNICK + ' ' + window.Premadeletter66 +
                    ': <a id="visiturl" href="' + esc(MSGCOMMANDS) + '" target="_blank" rel="noopener"><font color="blue">' + esc(MSGCOMMANDS) + '</font></a></br>' +
                    ' <button id="acceptURL" class="btn btn-block btn-info" style="margin-top: 10px;border-color: darkblue;">' + window.Premadeletter24 + '</button>' +
                    noBtn('btn-nodo-hideall'), '', toastOpts
                ).css('width', '300px');
                tDc.find('#acceptURL').click(function () { window.open(MSGCOMMANDS, '_blank', 'noopener'); });
            }
        } else if (MSGCOMMANDS.includes('Legend.Mod&?player=')) {
            /* the Script commands (Team5, Hello, HideAll, NamePerm, dTroll2): team mates only, as
             * [Dos*]; a line not from the team (AgarTool, a replay) changed the team board and
             * asked to take a nick, hide everything or troll */
            /* the raw command line leaves the chat either way */
            if (trusted === false) { _lmRemoveCmdMsg(); return; }
            window.playerMsg  =window.getParameterByName('player', MSGCOMMANDS);
            window.commandMsg = window.getParameterByName('com', MSGCOMMANDS);
            window.otherMsg   = window.getParameterByName('do', MSGCOMMANDS);
            _lmRemoveCmdMsg();

            if (window.commandMsg == 'Team5') {
                $('#top5-hud').css('background-image', 'url(" https://www.legendmod.ml/LMexpress/assets/icons/icogeneral.gif ")').css({ opacity: 0.8 });
                setTimeout(function () {
                    if (typeof window.lmHudBgImage === 'function' && typeof window.lmHudBgSaved === 'function') {
                        window.lmHudBgImage('#top5-hud', window.lmHudBgSaved('teambimg'));
                    }
                }, 12000);
            } else if (window.commandMsg == 'Hello') {
                /* the commander's "Hello" (Script commands row, sent on the team chat): team mates
                 * only (the gate above), one at a time (a repeated Hello does not keep the nick or
                 * press Play again), and a toast says who renamed you */
                if (window._lmHelloNick == null && $('#message-box').css('display') == 'none' && $('#clantag').val() != '') {
                    window._lmHelloNick = $('#nick').val();
                    clearTimeout(window._lmHelloT);
                    $('#nick').val('Hello Team'); /* the command's nick (protocol value, not a text) */
                    toastr.info(window.Premadeletter22 + ' ' + esc(window.playerMsg) + ': ' + esc($('#nick').val()));
                    $('#helloContainer').show();
                    if (typeof window.newsubmit === 'function') window.newsubmit();
                    window._lmHelloT = setTimeout(function () {
                        $('#nick').val(window._lmHelloNick);
                        window._lmHelloNick = null;
                        $('#helloContainer').show();
                        if (typeof window.newsubmit === 'function') window.newsubmit();
                    }, 5000);
                }
            } else if (window.commandMsg == 'HideAll') {
                var tHide = toastr.warning(
                    window.Premadeletter22 + ' ' + esc(window.playerMsg) + ' ' + window.Premadeletter23 +
                    '</br> <button class="btn btn-sm btn-primary btn-play btn-do-hideall" style="margin-top: 10px;border-color: darkblue;">' + window.Premadeletter24 + '</button>' +
                    '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width: 100%;margin-top: 10px;">' + window.Premadeletter25 + '</button>', '', toastOpts
                ).css('width', '210px');
                tHide.find('.btn.btn-sm.btn-primary.btn-play.btn-do-hideall').click(function () {
                    /* Hide all toggles: pressed already (HUD hidden), a click would show the HUD again */
                    if ($('#HideAllBthn').attr('aria-pressed') !== 'true') $('#HideAllBthn').click();
                });
            } else if (window.commandMsg == 'NamePerm') {
                var permPlayer = window.playerMsg;
                var tName = toastr.warning(
                    window.Premadeletter22 + ' ' + esc(permPlayer) + ' ' + window.Premadeletter26 + ': ' + esc(permPlayer) +
                    ' </br> <button class="btn btn-sm btn-primary btn-play btn-do-NamePerm" style="margin-top: 10px;border-color: darkblue;">' + window.Premadeletter24 + '</button>' +
                    '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-NamePerm" style="width: 100%;margin-top: 10px;">' + window.Premadeletter25 + '</button>', '', toastOpts
                ).css('width', '210px');
                tName.find('.btn.btn-sm.btn-primary.btn-play.btn-do-NamePerm').click(function () {
                    $('#nick').val(permPlayer);
                    $('#helloContainer').show();
                    if (typeof window.newsubmit === 'function') window.newsubmit();
                });
            } else if (window.commandMsg == 'dTroll2') {
                var tTroll = toastr.warning(
                    window.Premadeletter22 + ' ' + esc(window.playerMsg) + ' ' + window.Premadeletter27 +
                    '</br> <button class="btn btn-sm btn-primary btn-play btn-do-troll" style="margin-top: 10px;border-color: darkblue;">' + window.Premadeletter24 + '</button>' +
                    '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-troll" style="width: 100%;margin-top: 10px;">' + window.Premadeletter25 + '</button>', '', toastOpts
                ).css('width', '210px');
                tTroll.find('.btn.btn-sm.btn-primary.btn-play.btn-do-troll').click(function () {
                    if (typeof window.settrolling === 'function') window.settrolling();
                });
            }
        } else if (MSGCOMMANDS.includes('https://agar.io/sip=151.80.91.73:1511')) {
            /* the admin's reconnect: team lines only, as the Script commands (a replayed or
             * AgarTool line asked to reconnect); the raw line leaves the chat either way */
            if (trusted === false) { _lmRemoveCmdMsg(); return; }
            window.commandMsg = window.getParameterByName('com', MSGCOMMANDS);
            window.otherMsg   = window.getParameterByName('do', MSGCOMMANDS);
            _lmRemoveCmdMsg();
            window.LegendClanSymbol = $('#nick').val();
            if (window.LegendClanSymbol.indexOf('℄') !== 0) {
                var tRejoin = toastr.warning(
                    xT('lmx.ex.asksReconnect', ['<b>' + MSGNICK + '</b>']) +
                    '<br><button class="btn btn-sm btn-primary btn-lm-rejoin" style="margin-top: 10px;border-color: darkblue;">' + xE('lmx.ex.reconnect') + '</button>' +
                    '<br><button class="btn btn-sm btn-warning btn-lm-norejoin" style="width: 100%;margin-top: 10px;">' + window.Premadeletter25 + '</button>', '', toastOpts
                ).css('width', '210px');
                tRejoin.find('.btn-lm-rejoin').click(function () { $('#server-join').click(); });
            }
        } else {
            var tactical = [
                { tag: 'DosAttack', nickFlag: 'DosAttack', key: 'lmx.ex.cmdAttack' },
                { tag: 'DosFight',  nickFlag: 'DosFight',  key: 'lmx.ex.cmdFight'  },
                { tag: 'DosRun',    nickFlag: 'DosRun',    key: 'lmx.ex.cmdRunFrom' }
            ];
            for (var ti = 0; ti < tactical.length; ti++) {
                var item = tactical[ti];
                if (!MSGCOMMANDS.includes('[' + item.tag + ']')) continue;
                if ($('#nick').val().includes(item.nickFlag) == false) _lmRemoveCmdMsg();
                /* team mates only (as Hello): a line not from the team (AgarTool, a replay) drew a
                 * commander target and its toast */
                if (trusted === false) return;
                var coords = /** @type {string} */ (MSGCOMMANDS.split('[' + item.tag + ']').pop()).split('[/' + item.tag + ']')[0].split(',');
                if (!isFinite(parseFloat(coords[0])) || !isFinite(parseFloat(coords[1]))) return;
                window.targetingLeadclientX = coords[0];
                window.targetingLeadclientY = coords[1];
                window.targetingLeadX = parseFloat(window.targetingLeadclientX) - window.legendmod.mapOffsetX;
                window.targetingLeadY = parseFloat(window.targetingLeadclientY) - window.legendmod.mapOffsetY;
                window.legendmod.drawCommander2 = true;
                toastr.warning(xT(item.key, ['<b>' + MSGNICK + '</b>', window.application.calculateMapSector(window.targetingLeadX, window.targetingLeadY, true)])).css('width', '210px');
                break;
            }
        }
    }

    function isLegendExpress() {
        return (window.messageone != '0' && window.messageone != '1') ? 'False' : 'True';
    }

    /** @template T @param {T} val @returns {T} */
    function MsgServCommandsreturner2(val) {
        return val;
    }

    /* Accept button of a server invite: take the sender's tag (pass) and join his party or server */
    /** @param {any} toast toastr's jQuery result (untyped) @param {string | null} partyToken
     *  @param {string | null} serverToken @param {unknown} pass */
    function _lmAcceptServer(toast, partyToken, serverToken, pass) {
        if (!toast || typeof toast.find !== 'function') return;
        toast.find('#acceptServer').click(function () {
            if (pass) $('#clantag').val(pass).trigger('change');
            if (partyToken) {
                $('#party-token').val(partyToken);
                $('#join-party-btn-2').first().click();
            } else if (serverToken) {
                $('#server-token').val(serverToken);
                $('#server-join').first().click();
            }
        });
    }

    function MsgServCommandsreturner() {
        window.MSGCOMMANDS2 = String(window.MSGCOMMANDS || '');
        window.MSGCOMMANDS3 = window.MSGCOMMANDS2;
        /* split() gives at least one part, so pop() has one */
        window.MSGCOMMANDS2 = /** @type {string} */ (window.MSGCOMMANDS2.split('[srv]').pop()).split('[/srv]')[0].trim();
        if (!window.MSGCOMMANDS2) return window.MSGCOMMANDS3;
        if (!/^https?:\/\//i.test(window.MSGCOMMANDS2)) window.MSGCOMMANDS2 = 'https://' + window.MSGCOMMANDS2;
        window.MSGCOMMANDS2a = window.MSGCOMMANDS2;

        var messageNick = esc(String(window.MSGNICK || ''));
        var serverSip    = window.getParameterByName('sip',  window.MSGCOMMANDS2);
        var serverRegion = window.getParameterByName('r',    window.MSGCOMMANDS2);
        var serverMode   = window.getParameterByName('mode', window.MSGCOMMANDS2);
        var serverPass   = window.getParameterByName('pass', window.MSGCOMMANDS2);

        if (window.MSGCOMMANDS2.includes('agar.io/#')) {
            MsgServCommandsreturner2(window.MSGCOMMANDS2a);
            window.MSGCOMMANDSA = '#' + window.MSGCOMMANDS2a.split('#').pop();
            var tParty = toastr.warning(
                '<div><img src="https://www.legendmod.ml/LMexpress/assets/icons/iconagario.png" style="float:left;width:100px;height:100px;">' +
                window.Premadeletter22 + ' ' + messageNick + ' ' + window.Premadeletter67 +
                '<br>' + xE('lmx.ex.serverPartyMode') + ': ' + esc(String(window.MSGCOMMANDSA)) +
                '<button id="acceptServer" class="btn btn-block btn-info" style="margin-top:10px;border-color:darkblue;">' + window.Premadeletter24 + '</button><br>' +
                '<button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width:100%;margin-top:-10px;">' + window.Premadeletter25 + '</button></div>',
                '', { timeOut: 10000, extendedTimeOut: 10000 }
            ).css('width', '300px');
            _lmAcceptServer(tParty, String(window.MSGCOMMANDSA).replace(/^#/, ''), null, serverPass);
            return window.MSGCOMMANDS3;
        }

        if (!serverSip) {
            console.warn('[LM] Rejected server command without sip:', window.MSGCOMMANDS2);
            return window.MSGCOMMANDS3;
        }

        var displayServer = String(serverSip).replace('live-arena-', '').replace('.agar.io', '');
        var displayMode   = serverMode || xT('lmx.ex.unknown');
        var displayPass   = serverPass || xT('lmx.ex.noPasswordLoaded');
        var detailsHtml =
            '<div><img src="https://www.legendmod.ml/LMexpress/assets/icons/iconagario.png" style="float:left;width:100px;height:100px;">' +
            window.Premadeletter22 + ' ' + messageNick + ' ' + window.Premadeletter67 +
            '<br>' + xE('mhServer') + ': ' + esc(displayServer);

        if (serverRegion) {
            detailsHtml += '<br>' + xE('roomMode') + ': ' + esc(displayMode) + '<br>' + xE('pack.region') + ': ' + esc(String(serverRegion));
        }
        detailsHtml +=
            '<br>' + xE('roomPass') + ': ' + esc(String(displayPass)) +
            '<button id="acceptServer" class="btn btn-block btn-info" style="margin-top:10px;border-color:darkblue;">' + window.Premadeletter24 + '</button><br>' +
            '<button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width:100%;margin-top:-10px;">' + window.Premadeletter25 + '</button></div>';

        var tServer = toastr.warning(detailsHtml, '', { timeOut: 10000, extendedTimeOut: 10000 }).css('width', '300px');
        _lmAcceptServer(tServer, null, displayServer, serverPass);
        return window.MSGCOMMANDS3;
    }

    function Universalchatfix() {
        if (window.LMBotsEnabled && typeof window.LegendModServerConnect === 'function') {
            window.LegendModServerConnect();
        }
    }

    /* A chat line from the team: our own line (no mute button), the Legend Mod relay (its room is the
     * clan tag; ids below 0x40000000) or game-server chat (ids from serverChatUserId; with a clan tag
     * only team chat and official lines are shown). Not: AgarTool chat ('at:' ids), replayed lines. */
    /** @param {any} $el the line's jQuery element (jQuery is untyped) */
    function _lmTeamLine($el) {
        if ($el.attr('data-lm-rp') != null) return false;
        if (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) return false;
        var id = $el.find('.mute-user').first().attr('data-user-id');
        return id == null || /^\d+$/.test(String(id));
    }

    /** Watch #toast-container and #chat-box via MutationObserver for shortcode processing. */
    function initEmbedObserver() {
        if (window._lmEmbedObserverInit) return;
        window._lmEmbedObserverInit = true;

        /** @type {Element[]} */
        var chatPending = [];
        /** @type {number | null} */
        var chatFlushTimer = null;
        /** @param {Element | null} el */
        function queueChatEl(el) {
            if (el && chatPending.indexOf(el) === -1) chatPending.push(el);
        }
        function flushChatEmbeds() {
            chatFlushTimer = null;
            var list = chatPending;
            chatPending = [];
            for (var i = 0; i < list.length; i++) {
                var $el = $(list[i]);
                if (!$el.closest(document.documentElement).length) continue;
                var isToast = $el.is('.toast');
                var msgEl = isToast ? $el : $el.find('.message-text').first();
                if (!msgEl.length || msgEl.attr('data-lm-done')) continue;
                window.MSGCOMMANDS = msgEl.text();
                window.MSGNICK = $el.find('.message-nick').first().text().replace(': ', '');
                if (!window.MSGCOMMANDS) continue;
                msgEl.attr('data-lm-done', '1');
                try { MsgCommands1(window.MSGCOMMANDS, window.MSGNICK, msgEl, _lmTeamLine($el)); }
                catch (e) { console.warn('[LM] chat command failed:', e); }
            }
        }
        /* mutations: MutationRecords, or one record-like entry for an existing container */
        /** @param {ArrayLike<{ target: Node, addedNodes: ArrayLike<Node> }>} mutations @param {string} selector */
        function processChatEmbeds(mutations, selector) {
            for (var i = 0; i < mutations.length; i++) {
                var m = mutations[i];
                var t = m.target && m.target.nodeType === 3 ? m.target.parentNode : m.target;
                if (t && t.nodeType === 1) queueChatEl(/** @type {Element} */ (t).closest(selector));
                for (var j = 0; j < m.addedNodes.length; j++) {
                    /** @type {Node | null} */
                    var n = m.addedNodes[j];
                    if (n && n.nodeType === 3) n = n.parentNode;
                    if (!n || n.nodeType !== 1) continue;
                    queueChatEl(/** @type {Element} */ (n).closest(selector));
                    var inner = /** @type {Element} */ (n).querySelectorAll(selector);
                    for (var q = 0; q < inner.length; q++) queueChatEl(inner[q]);
                }
            }
            if (chatPending.length && !chatFlushTimer) chatFlushTimer = setTimeout(flushChatEmbeds, 50);
        }

        var toastObs = new MutationObserver(function (mutations) {
            processChatEmbeds(mutations, '.toast.toast-success');
        });
        /** @type {HTMLElement | null} */
        var observedToastEl = null;
        var attachToastObs = function () {
            var el = document.getElementById('toast-container');
            if (el && el !== observedToastEl) {
                observedToastEl = el;
                toastObs.observe(el, { childList: true, subtree: true });
                processChatEmbeds([{ target: el, addedNodes: el.children }], '.toast.toast-success');
            }
        };
        attachToastObs();
        new MutationObserver(attachToastObs).observe(document.body, { childList: true, subtree: false });

        var chatBoxEl = document.getElementById('chat-box');
        if (chatBoxEl) {
            new MutationObserver(function (mutations) {
                processChatEmbeds(mutations, '.message');
            }).observe(chatBoxEl, { childList: true, subtree: true, characterData: true });
        }
    }

    LM.chat.youtubeId          = _lmYoutubeId;
    LM.chat.hostIs             = _lmHostIs;
    LM.chat.safeChatUrl        = _lmSafeChatUrl;
    LM.chat.handleCommand      = MsgCommands1;
    LM.chat.isLegendExpress    = isLegendExpress;
    LM.chat.parseServerCommand = MsgServCommandsreturner;
    LM.chat.universalChatFix   = Universalchatfix;
    LM.chat.initEmbedObserver  = initEmbedObserver;

    if (typeof window._lmYoutubeId !== 'function')           window._lmYoutubeId           = _lmYoutubeId;
    if (typeof window._lmHostIs !== 'function')              window._lmHostIs              = _lmHostIs;
    if (typeof window._lmSafeChatUrl !== 'function')         window._lmSafeChatUrl         = _lmSafeChatUrl;
    if (typeof window.MsgCommands1 !== 'function')           window.MsgCommands1           = MsgCommands1;
    if (typeof window.isLegendExpress !== 'function')        window.isLegendExpress        = isLegendExpress;
    if (typeof window.MsgServCommandsreturner2 !== 'function') window.MsgServCommandsreturner2 = MsgServCommandsreturner2;
    if (typeof window.MsgServCommandsreturner !== 'function')  window.MsgServCommandsreturner  = MsgServCommandsreturner;
    if (typeof window.Universalchatfix !== 'function')       window.Universalchatfix       = Universalchatfix;
})();
