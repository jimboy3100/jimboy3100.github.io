// @ts-check
/* Chat Message Commands — Agile opcode 47 replacement for msgcommand1f–msgcommand6f
 * and dosendmsgcommand() from frozen LMexpress.js (L3135–3192).
 *
 * All 5 script commands (Hello, Team5, NamePerm, dTroll2, HideAll) dispatch cleanly
 * over Agile opcode 47 instead of injecting hidden text into team chat 101 / Delta.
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
    /** @type {Record<string, number>} */
    var CMD_TYPES: Record<string, number> = {
        Hello: 1,
        Team5: 2,
        NamePerm: 3,
        dTroll2: 4,
        HideAll: 5
    };

    /**
     * Send a team command exclusively over Agile opcode 47 (never legacy chat 101 / Delta).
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
            return;
        }
        var cmdType = commandMsg ? CMD_TYPES[String(commandMsg)] || 0 : 0;
        var sent = cmdType && typeof window.application.sendAgileCommand === 'function'
            ? window.application.sendAgileCommand(cmdType, String(otherMsg))
            : false;
        if (!sent && window.toastr) {
            var prefix = window.Premadeletter123 ? '<b>[' + window.Premadeletter123 + ']:</b> ' : '';
            var msg = typeof window.lmT === 'function' ? window.lmT('game1.chat.notConnected') : '';
            window.toastr.warning(prefix + msg);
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
