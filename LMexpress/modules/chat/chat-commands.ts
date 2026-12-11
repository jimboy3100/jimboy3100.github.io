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
    var chatApi = LM.chat = LM.chat || {};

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
    /** @type {Record<string, number>} */
    var INVITE_CMD_TYPES: Record<string, number> = {
        tag: 8,
        url: 9,
        yut: 10,
        discord: 11,
        srv: 12
    };

    function warnNeedTag(): void {
        if (window.toastr && window.Premadeletter123 && window.Premadeletter39) {
            window.toastr.warning('<b>[' + window.Premadeletter123 + ']:</b> ' + window.Premadeletter39);
        }
    }

    function warnNotConnected(): void {
        if (window.toastr) {
            var prefix = window.Premadeletter123 ? '<b>[' + window.Premadeletter123 + ']:</b> ' : '';
            var msg = typeof window.lmT === 'function' ? window.lmT('game1.chat.notConnected') : '';
            window.toastr.warning(prefix + msg);
        }
    }

    function isElTeamChatMode(): boolean {
        return !!(window.legendmod && window.legendmod.isLegendWorld && window.legendmod.gameMode === ':teams');
    }

    function hasActiveTeamScope(): boolean {
        var hasTag = !!(window.application && window.application.lastSentClanTag &&
            window.application.lastSentClanTag !== '' &&
            (!window.jQuery || $('#clantag').val() !== ''));
        return isElTeamChatMode() || hasTag;
    }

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
            warnNeedTag();
            return;
        }
        var cmdKey = commandMsg ? String(commandMsg) : '';
        var cmdType = cmdKey && Object.prototype.hasOwnProperty.call(CMD_TYPES, cmdKey) ? CMD_TYPES[cmdKey] || 0 : 0;
        var sent = cmdType && typeof window.application.sendAgileCommand === 'function'
            ? window.application.sendAgileCommand(cmdType, String(otherMsg))
            : false;
        if (!sent) warnNotConnected();
    }

    /**
     * Send a structured invite/tag/media command ([tag], [url], [yut], [discord], [srv]) over
     * Agile opcode 47 primary transport, with explicit Delta team-chat fallback only when legacy
     * pure-Delta peers are present on the room relay (or EL team chat has no Agile relay).
     */
    function sendInvite(tag: string | null | undefined, payload: string | null | undefined): boolean {
        var normTag = String(tag || '').trim().toLowerCase();
        var cmdType = Object.prototype.hasOwnProperty.call(INVITE_CMD_TYPES, normTag) ? INVITE_CMD_TYPES[normTag] || 0 : 0;
        if (!cmdType) return false;
        var rawPayload = String(payload || '').trim();
        if (!rawPayload) return false;
        if (typeof chatApi.parseInvite === 'function') {
            var parsed = chatApi.parseInvite('[' + normTag + ']' + rawPayload + '[/' + normTag + ']');
            if (!parsed || parsed.tag !== normTag) return false;
            rawPayload = parsed.payload;
        }
        /* a YouTube video ([yut]) needs no clan tag (as the video shortcuts, chat-media.js sendYt):
         * it goes to the relay room the player is in; the other invites stay team-only */
        if (!window.application) {
            warnNotConnected();
            return false;
        }
        if (normTag !== 'yut' && !hasActiveTeamScope()) {
            warnNeedTag();
            return false;
        }
        var sentAgile = typeof window.application.sendAgileCommand === 'function'
            ? window.application.sendAgileCommand(cmdType, rawPayload)
            : false;
        var ws = window.ogarioWS;
        var needDeltaCompat = !!(ws && typeof ws.hasLegacyDeltaPeers === 'function' && ws.hasLegacyDeltaPeers() && normTag !== 'srv');
        var elTeamOnly = !!(isElTeamChatMode() && !sentAgile);
        var sentLegacy = false;
        if ((needDeltaCompat || (!sentAgile && normTag !== 'srv') || elTeamOnly) &&
            typeof window.application.sendChatMessage === 'function') {
            sentLegacy = window.application.sendChatMessage(101, '[' + normTag + ']' + rawPayload + '[/' + normTag + ']') !== false;
        }
        var sent = !!(sentAgile || sentLegacy);
        if (!sent) warnNotConnected();
        return sent;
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
    chatApi.sendCommand = dosendmsgcommand;
    chatApi.sendInvite  = sendInvite;
    chatApi.msgcommand  = msgcommand;
})();
