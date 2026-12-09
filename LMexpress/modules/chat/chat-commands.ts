// @ts-check
/* Chat Message Commands — data-driven replacement for msgcommand1f–msgcommand6f
 * and dosendmsgcommand() from frozen LMexpress.js (L3135–3192).
 *
 * The frozen file has 5 functions (msgcommand1f through msgcommand6f, skipping 5)
 * that all do the same thing: set commandMsg, otherMsg="", call dosendmsgcommand().
 *
 * This module collapses them into a data table + single dispatcher.
 *
 * Load order: after _namespace.js, before LMexpress.js.
 */
(function () {
    'use strict';
    if (window._lmMsgCommandsLoaded) return;
    window._lmMsgCommandsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    /* ---- Command table ---- */
    /** @type {Record<number, string>} */
    var COMMANDS: Record<number, string> = {
        1: 'Hello',
        2: 'Team5',
        3: 'NamePerm',
        4: 'dTroll2',
        6: 'HideAll'
    };

    /**
     * Send a chat command message via the Legend Mod protocol.
     * @param {string} commandMsg  The command string
     * @param {string=} otherMsg   Optional extra data (defaults to "")
     */
    function dosendmsgcommand(commandMsg: string | null | undefined, otherMsg?: string | null) {
        otherMsg = otherMsg || '';
        if (!window.application || !window.application.lastSentClanTag ||
            window.application.lastSentClanTag === '' ||
            (window.jQuery && $('#clantag').val() === '')) {
            if (window.toastr && window.Premadeletter123 && window.Premadeletter39) {
                window.toastr.warning('<b>[' + window.Premadeletter123 + ']:</b> ' + window.Premadeletter39);
            }
        } else if (window.application && window.application.sendChatMessage) {
            /* a lone surrogate becomes U+FFFD (as the spawn packet's TextEncoder): encodeURIComponent threw
             * URIError on it; surrogate pairs and every other nick encode as before */
            var nick = String($('#nick').val()).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (m) {
                return m.length === 2 ? m : '�';
            });
            window.application.sendChatMessage(
                101,
                'Legend.Mod&?player=' + encodeURIComponent(nick) +
                '&?com=' + commandMsg + '&?do=' + otherMsg
            );
        }
    }

    /**
     * Dispatch a numbered command.
     * @param {number} n  Command number (1-6)
     */
    function msgcommand(n: number) {
        var cmd = COMMANDS[n];
        if (cmd) {
            /* Keep backward compat with the global variables the frozen file uses */
            window.commandMsg = cmd;
            window.otherMsg = '';
            dosendmsgcommand(cmd, '');
        }
    }

    /* ---- Register numbered globals ---- */
    for (var num in COMMANDS) {
        (function (n) {
            var fnName = 'msgcommand' + n + 'f';
            if (typeof window.lmWinGet(fnName) === 'undefined') {
                window.lmWinSet(fnName, function () { msgcommand(n); });
            }
        })(Number(num));
    }

    /* dosendmsgcommand global — the frozen file also defines it, so guard. */
    if (typeof window.dosendmsgcommand === 'undefined') {
        window.dosendmsgcommand = function () {
            dosendmsgcommand(window.commandMsg, window.otherMsg);
        };
    }

    /* ---- Public API ---- */
    LM.chat.sendCommand = dosendmsgcommand;
    LM.chat.msgcommand  = msgcommand;
})();
