/* Chat of Expanding Land players without a nick, with real code cut out of ogario/ogario.v4.js:
 * the opcode 99 (chat) method of the packet handler with its string reader, displayChatMessage and
 * the chat-bubble lookup of the frame (the map cell.lmChatLine reads), plus fancyCount2 from
 * ogario.v4.master.js. LegendWorld sends no player or cell id with a chat line (pkt_chat_message:
 * flags, colour, name, text); a guest with no nick comes as "An unnamed cell". Checked: such a
 * line reaches the chat box under a translated label (also a label longer than the 15-character
 * nick limit), it never becomes a bubble (also not over a player really named like the
 * placeholder), named lines and agar.io / other servers behave as before. Also: a logged-in
 * player without a nick (sent under the account name, which can be longer than 15 characters) is
 * shown with the full name kept, while relay / team / other-server lines keep the nick limit.
 * And: with Settings > Disable chat on, opcode 99 lines are dropped like relay lines.
 * node developers/tests/chatunnamed.js [ogario.v4.js] */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import i18n = require('./lib/i18n-env');
import sourceAst = require('./lib/source-ast');
import testHelpers = require('./lib/test-helpers');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const _root = path.join(__dirname, '..', '..');
void _root;
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const master = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.master.js'))).replace(/\r\n/g, '\n');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const mainAst = sourceAst.symbols(src, 'ogario.v4.js');
let failed = 0;
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

/* a function from its header to the matching closing brace */
function fnFrom(text: string, header: string): string {
    const i = text.indexOf(header);
    if (i < 0) throw new Error('function not found: ' + header);
    let d = 0, k = text.indexOf('{', i);
    for (; k < text.length; k++) {
        if (text[k] === '{') d++;
        else if (text[k] === '}' && --d === 0) return text.slice(i, k + 1);
    }
    throw new Error('unbalanced: ' + header);
}

const helpers = (() => {
    const i = src.indexOf('var LM_EL_UNNAMED_SENDER');
    /* (the range ends before _lmElTeamChat: the team chat choice _lmOp99 asks too) */
    return i < 0 ? '' : mainAst.members('LM_EL_UNNAMED_SENDER', '_lmElTeamChat') + '\n' + mainAst.symbol('_lmElTeamChat');
})();
/* the opcode 99 method of the packet handler (packet-dispatcher.js _lmOp99) */
const op99 = mainAst.members('_lmOp99');
const dcm = mainAst.members('displayChatMessage');
/* the repeat grouping displayChatMessage calls as this._lmChatRepeat (app-chat-upload.js) */
const repeat = mainAst.members('_lmChatRepeat');
/* the chat lookup of the world frame step (core/world/frame-step.js lmWorldChatLookup) */
const lookup = (src.indexOf('function lmWorldChatSuppressed(') >= 0 ? mainAst.symbol('lmWorldChatSuppressed') + '\n' : '') + mainAst.symbol('lmWorldChatLookup');
const fancy = fnFrom(master, 'function fancyCount2(');
/* the relay (agar.io / Delta chat) packet reader */
const rcm = mainAst.members('readChatMessage');
/* the nick mute both chat readers use (relay and AgarTool) */
const nickMuted = mainAst.members('isChatNickMuted');
/* knows the echo of a line this socket just sent (Expanding Land own lines) */
const scm = mainAst.members('sendChatMessage');
/* the "/fr text" sender every chat sender (enterChatMessage, sendChatMessage, LMEvents sendChat) goes through */
const sendTr = 'application._lmSendTranslated = function ' + mainAst.members('_lmSendTranslated').replace(/^_lmSendTranslated/, '') + ';\n';
/* the one sender of a chat line enterChatMessage and the dictation (voice-chat.js) go through */
const sendLineSrc = 'application.lmSendChatLine = function ' + mainAst.members('lmSendChatLine').replace(/^lmSendChatLine/, '') + ';\n';
/* the relay socket can send (the standby-server wrapper only while one of its sockets is open) */
const relayOpenSrc = mainAst.members('_lmRelayOpen');
/* the application's relay socket as open (readyState 1) or closed (3) while open() says so */
const relaySocket = (app: ChatApp, open: () => boolean): void => {
    Object.defineProperty(app, 'socket', { configurable: true, get: () => ({ readyState: open() ? 1 : 3 }) });
};
const ownEcho = fnFrom(src, '        _lmElOwnChatEcho(text, socket) {').trim();

interface ChatHistoryItem {
    ownCellChat?: boolean;
    noBubble?: boolean;
    nick: string;
    message?: string;
    count?: number;
}

interface ChatSentEcho {
    text: string;
    at: number;
    socket: unknown;
    team?: boolean;
}

interface ChatApp {
    playerID: number;
    chatHistory: ChatHistoryItem[];
    commandHistory: unknown[];
    chatUsers: Record<string, string>;
    escapeHTML: (t: string) => string;
    parseMessage: (t: string) => string;
    addChatUser: (id: number | string, nick: string) => void;
    isChatUserMuted: (id: number | string) => boolean;
    isChatNickMuted?: (id: number | string | null, nick: string) => boolean;
    serverChatUserId: (nick: string) => number;
    displayChatMessage: (time: string, caseof: number, plId: number | null, msg: string, a?: unknown, b?: unknown, replay?: boolean) => void;
    readChatMessage: (v: DataView) => void;
    sendChatMessage: (type: number, msg: string) => boolean;
    prepareCommand: (command: number) => string;
    sendCommand: (command: number) => boolean;
    getChatUserNick: (id: number) => string;
    muteChatUser: (id: number | string) => void;
    unmuteChatUser: (id: number | string) => void;
    chatUserIdOf?: (attr: unknown) => number | string;
    lmLegendChatTooSoon: () => boolean;
    _lmElOwnChatEcho?: (text: string, socket: unknown) => boolean;
    _lmElSentChat?: ChatSentEcho[];
    _lmMutedNicks?: Set<string>;
    _lmLegendChatLast?: number;
    _lmSrvChatIds?: Map<string, number>;
    _lmAskedToast?: () => void;
    chatMutedUsers?: Record<string, unknown>;
    chatMutedUserIDs?: number[];
    lastMessageSentTime?: number;
    lastSentClanTag?: string;
    isSocketOpen?: () => boolean;
    createView?: (n: number) => DataView;
    sendBuffer?: (v: DataView) => void;
    currentSector?: string;
}

interface ChatCtx extends Record<string, unknown> {
    window: ChatCtx;
    $: (sel: string) => unknown;
    _tag: string;
    _nick: string;
    toastr: { success: (h: string) => void; warning: (h: string) => void };
    document: Record<string, unknown>;
    defaultmapsettings: Record<string, unknown>;
    legendmod: {
        cellcolors?: Record<string, string>;
        isSocketOpen?: () => boolean;
        socket?: unknown;
        createView?: (n: number) => DataView;
        sendMessage?: (v: DataView) => boolean | void;
    };
    LM: Record<string, unknown>;
    consoleMsgLM: string;
    _lmElTeamsActive: () => boolean;
    chatLimit: number;
    LMEvents: { _has: () => boolean; emit?: (n: string, d: unknown) => void };
    application: ChatApp;
    setTimeout: (fn: () => void, ms: number) => number;
    clearTimeout: () => void;
    chatCommand?: Record<string, string>;
    _lmG1tag?: (a: unknown, t: string) => string;
    ogarcopythelb?: { nick: string; clanTag?: string };
    _lmElTeamChat?: () => boolean;
    textLanguage?: Record<string, string>;
    _lmRpAt?: number;
    _lmRpSess?: number;
}

interface ChatBubbleEntry {
    message: string;
}

function boot(lang?: string) {
    const box: string[] = [], toasts: string[] = [];
    const jq = (sel: string) => {
        const o = {
            val: () => (sel === '#clantag' ? ctx._tag : sel === '#nick' ? ctx._nick : ''),
            append: (html: string) => { if (sel === '#chat-box') box.push(html); return o; },
            slice: () => o, remove: () => o, perfectScrollbar: () => o, stop: () => o, animate: () => o, prop: () => 0
        };
        return o;
    };
    const app = {
        playerID: 1, chatHistory: [], commandHistory: [], chatUsers: {},
        escapeHTML: (t: string) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
        parseMessage(this: ChatApp, t: string) { return this.escapeHTML(t); },
        addChatUser(this: ChatApp, id: number, nick: string) { this.chatUsers[id] = nick; },
        isChatUserMuted: () => false,
        serverChatUserId: (nick: string) => 0x40000000 + nick.length
    } as unknown as ChatApp;
    const ctxObj = {
        console, Date, Math, JSON, String, Array, Object, Map, Uint8Array, DataView, TextDecoder,
        $: jq, _tag: '', _nick: 'Me', ogarcopythelb: { nick: 'Me', clanTag: '' },
        toastr: { success: (h: string) => { toasts.push(h); }, warning: (h: string) => { toasts.push(h); } },
        document: { getElementById: () => null, hidden: false, createElement: () => ({}), head: { appendChild() { } } },
        defaultmapsettings: { showChat: true, showChatBox: true, hideChat: true, chatSounds: false, coloredNicks: false, chatShowId: false, showChatMyOwn: false },
        legendmod: { cellcolors: {} },
        LM: { time: 0 },
        consoleMsgLM: '',
        _lmElTeamsActive: () => false,
        chatLimit: 15,
        LMEvents: { _has: () => false },
        application: app
    } as unknown as ChatCtx;
    ctxObj.window = ctxObj;
    const ctx = vm.createContext(ctxObj) as vm.Context & ChatCtx;
    i18n(ctx, lang);
    vm.runInContext(fancy + '\n' + helpers, ctx);
    vm.runInContext(sendTr, ctx);
    vm.runInContext('application.displayChatMessage = function ' + dcm + ';', ctx);
    vm.runInContext('application._lmChatScope = function ' + mainAst.members('_lmChatScope') + ';', ctx);
    vm.runInContext('application._lmTrimChatBox = function ' + mainAst.members('_lmTrimChatBox').replace(/^_lmTrimChatBox/, '') + ';', ctx);
    vm.runInContext('application._lmChatRepeatKey = function ' + mainAst.members('_lmChatRepeatKey') + ';', ctx);
    vm.runInContext('application._lmChatRepeat = function ' + repeat + ';', ctx);
    vm.runInContext('application._lmElOwnChatEcho = function ' + ownEcho.replace(/^_lmElOwnChatEcho/, '') + ';', ctx);
    vm.runInContext('application.isChatNickMuted = function ' + nickMuted.replace(/^isChatNickMuted/, '') + ';', ctx);
    vm.runInContext('application.readChatMessage = function ' + rcm.replace(/^readChatMessage/, '') + ';', ctx);
    /* can the relay socket send (app-ppv7.js): sendChatMessage's relay path asks it */
    vm.runInContext('application._lmRelayOpen = function ' + relayOpenSrc.replace(/^_lmRelayOpen/, '') + ';', ctx);
    /* the opcode 99 method run as the packet handler runs it */
    const onChat = (vm.runInContext('({' + op99 + '})', ctx) as { _lmOp99: (this: unknown, dv: DataView) => void })._lmOp99;
    const bubbles = vm.runInContext(lookup + '\n(function (now, myNick) {\n var _chatMap = new Map();\n lmWorldChatLookup(_chatMap, now, myNick);\n return _chatMap;\n})', ctx) as (now: number, myNick: string) => Map<string, ChatBubbleEntry>;
    /* the packet string reader the handler calls as this._lmPacketStr (packet-dispatcher.js) */
    const strReader = (vm.runInContext('({' + mainAst.members('_lmPacketStr') + '})', ctx) as { _lmPacketStr: unknown })._lmPacketStr;
    const client = { _lmPacketStr: strReader, serverType: 'legendworld', isLegendWorld: true, ws: 'wss://x', socket: {}, rgb2Hex: (r: number, g: number, b: number) => '#' + [r, g, b].map(v => (v < 16 ? '0' : '') + v.toString(16)).join('') };
    return {
        ctx, app, box, toasts, client,
        send(name: string, text: string, flags?: number, c?: Record<string, unknown>) {
            const enc = (t: string) => Array.from(Buffer.from(t, 'utf8')).concat([0]);
            const bytes = [99, flags || 0, 10, 200, 30].concat(enc(name), enc(text));
            onChat.call(c || client, new DataView(new Uint8Array(bytes).buffer));
        },
        bubbles: () => bubbles(Date.now(), 'Me'),
        /* a relay chat packet: [op][type][u32 player id][u32 target][UTF-16LE "nick: text"] */
        relay(line: string, plId?: number) {
            const v = new DataView(new ArrayBuffer(10 + 2 * line.length + 2));
            v.setUint8(0, 100); v.setUint8(1, 101); v.setUint32(2, plId || 7, true); v.setUint32(6, 0, true);
            for (let i = 0; i < line.length; i++) v.setUint16(10 + 2 * i, line.charCodeAt(i), true);
            app.readChatMessage(v);
        }
    };
}

/* The actual frame selector, including distinct owners and the renderer's
 * visible-copy policy. No network or browser session is required. */
{
    const b = boot();
    b.app.displayChatMessage('10:00', 101, 1, 'Me: hello');
    b.app.displayChatMessage('10:00', 101, 7, 'Me: other');
    check('own bubble provenance is based on sender id, not nickname',
        b.app.chatHistory[0].ownCellChat === true && b.app.chatHistory[1].ownCellChat === false);
    /* #270 CHAT-04: Show my own chat off (boot's default) hides only our own line; another player with our nick (a
     * relay id that is not ours) keeps his bubble. A line without a sender id (server chat 99) still goes by the nick. */
    const sameNick = b.bubbles().get('Me');
    b.send('Me', 'server line');
    const srvSelf = b.bubbles().get('Me');
    check('#270 CHAT-04: Show my own chat off keeps the bubble of another player with the same nick (by sender id); a line with no sender id goes by the nick',
        !!sameNick && sameNick.message === 'other' && !!srvSelf && srvSelf.message === 'other', JSON.stringify({ sameNick, srvSelf }));
    /* #270 CHAT-05: Clear chat (hk-clearChat: clearChatHistory(true)) takes the chat popups only (a nick in them); an
     * ordinary notice stays and toastr.clear() is not called. The chat box mode still empties the box and the history. */
    {
        type T = { name: string; nick: boolean };
        const removed: string[] = []; let clearedAll = 0;
        const toastEls: T[] = [{ name: 'chat', nick: true }, { name: 'notice', nick: false }, { name: 'cmd', nick: true }];
        const coll = (list: T[]): Record<string, unknown> => ({
            length: list.length,
            filter(fn: (this: T, i: number, t: T) => boolean) { return coll(list.filter((t, i) => fn.call(t, i, t))); },
            remove() { list.forEach((t) => removed.push(t.name)); return this; }
        });
        const jq5 = (sel: unknown) => {
            if (sel === '#toast-container > .toast') return coll(toastEls);
            if (sel && typeof sel === 'object') return { find: () => ({ length: (sel as T).nick ? 1 : 0 }) };
            return { empty() { return this; }, remove() { removed.push(String(sel)); return this; } };
        };
        const cc = vm.runInContext('({' + mainAst.members('clearChatHistory') + '})', vm.createContext({
            $: jq5, document: { getElementById: () => null }, defaultmapsettings: { showChatBox: true },
            toastr: { clear() { clearedAll++; } }
        })) as { clearChatHistory(on: boolean): void; chatHistory: unknown[] };
        cc.chatHistory = [1, 2];
        cc.clearChatHistory(true);
        check('#270 CHAT-05: Clear chat removes only the chat popups, not other notices; the chat box and its history are still cleared',
            removed.join() === 'chat,cmd,#chat-box .message' && clearedAll === 0 && cc.chatHistory.length === 0,
            JSON.stringify({ removed, clearedAll }));
    }
    const lm = { _playerCellIDSet: new Set([1, 2, 3]), camMinX: -100, camMaxX: 100, camMinY: -100, camMaxY: 100,
        screenMinX: -100, screenMaxX: 100, screenMinY: -100, screenMaxY: 100 };
    const owner = {}, otherOwner = {};
    const voice = { speakingSince: 1000 };
    const win = { legendmod: lm, voiceStarted: true, LM: { voice }, multiboxPlayerEnabled: 0, _lmReplayQuiet: 0 };
    const settings = { showChat: true, showChatMyOwn: true };
    const ctx = vm.createContext({ window: win, defaultmapsettings: settings,
        getActiveSpect: () => owner, lmMbUnitValid: () => true,
        _lmMbOwnLive: (c: { live?: boolean } | null) => !!c && c.live === true });
    const helpers = ['lmWorldChatCellOwner', 'lmWorldChatBetterAnchor', 'lmWorldChatActivityAnchor'].map(n => mainAst.symbol(n)).join('\n');
    const fn = vm.runInContext(helpers + '\n' + mainAst.symbol('lmWorldChatAnchors') + '\nlmWorldChatAnchors', ctx) as
        (map: Map<string, { ownCellChat?: boolean }>, anchors: Map<string, unknown>, cells: unknown[]) => void;
    const c = (id: number, size: number, extra: Record<string, unknown> = {}) =>
        ({ id, size, targetNick: 'Me', x: 0, y: 0, isInView: () => true, ...extra });
    const a = c(1, 80, { isPlayerCell: true }), bigger = c(2, 120, { isPlayerCell: true }),
        offscreen = c(3, 500, { isPlayerCell: true, x: 300, isInView: () => false }),
        enemy = c(4, 600), stale = c(8, 900, { isPlayerCell: true }),
        multi = c(5, 150, { live: true, _lmOwner: owner }),
        multiSplit = c(6, 90, { live: true, _lmOwner: owner }),
        multiOther = c(7, 200, { live: true, _lmOwner: otherOwner }),
        proxy = c(9, 170, { _lmOwnProxy: multi });
    const map = new Map([['Me', { ownCellChat: true }]]);
    const anchors = new Map<string, unknown>();
    fn(map, anchors, [a, bigger, offscreen, enemy, stale]);
    check('own split: select largest visible live piece, ignoring same-nick enemies and stale ownership', anchors.get('Me') === bigger);
    fn(map, anchors, [a, { ...bigger, invisible: true }, offscreen]);
    check('hidden and offscreen pieces do not take a visible bubble', anchors.get('Me') === a);
    /* #253 ROOT-A09-07: a piece centred in the processing box (grown by the server view) but off screen does not
     * win over a smaller one on screen */
    lm.camMaxX = 400;
    fn(map, anchors, [a, c(2, 120, { isPlayerCell: true, x: 300 })]);
    lm.camMaxX = 100;
    check('#253 ROOT-A09-07 the bubble prefers a piece on screen (visible box), not one only inside the grown processing box', anchors.get('Me') === a);
    fn(map, anchors, [multi, multiSplit, proxy]);
    check('multibox: current owner and visible proxy share one bubble', anchors.get('Me') === proxy);
    fn(map, anchors, [multi, multiSplit, multiOther]);
    check('same nick on separate local units retains legacy display', !anchors.has('Me'));
    fn(map, anchors, [enemy, stale]);
    check('own message with no verified live cell does not attach to an enemy', anchors.has('Me') && anchors.get('Me') === null);
    fn(new Map([['Me', { ownCellChat: false }]]), anchors, [a, bigger]);
    check('unverified remote lines are not grouped; old anchors cleared', !anchors.has('Me'));
    /* #309 B-CHAT-01: an aborted anchor scan releases both scratch collections. */
    const scratch = fn as typeof fn & { _lmOwners?: Map<string, unknown>; _lmAmbiguous?: Set<string> };
    let anchorError = '';
    try {
        fn(new Map([['Me', { ownCellChat: true }], ['Other', { ownCellChat: true }]]), anchors,
            [multi, multiOther, c(1, 80, { targetNick: 'Other', isPlayerCell: true, isInView() { throw new Error('anchor'); } })]);
    } catch (e: unknown) { anchorError = e instanceof Error ? e.message : String(e); }
    const cleanAnchor = scratch._lmOwners?.size === 0 && scratch._lmAmbiguous?.size === 0;
    fn(new Map(), anchors, []);
    const idleAnchor = !anchors.size && scratch._lmOwners?.size === 0 && scratch._lmAmbiguous?.size === 0;
    fn(map, anchors, [a, bigger]);
    check('#309 B-CHAT-01: failed and idle anchor scans retain no owners or ambiguity; next frame recovers',
        anchorError === 'anchor' && cleanAnchor && idleAnchor && anchors.get('Me') === bigger);
    const voiceFn = vm.runInContext(mainAst.symbol('lmWorldVoiceIndicator') + '\nlmWorldVoiceIndicator', ctx) as
        (map: Map<string, { voiceActivity?: boolean; message?: string }>, anchors: Map<string, unknown>, cells: unknown[], now: number) => void;
    const voiceMap = new Map<string, { voiceActivity?: boolean; message?: string }>();
    const frame = (cells: unknown[], now = 1100, chat?: string) => {
        voiceMap.clear(); anchors.clear();
        if (chat) voiceMap.set('Me', { message: chat });
        voiceFn(voiceMap, anchors, cells, now);
    };
    frame([a, bigger, enemy, multiOther]);
    check('voice marker uses the active main owner, not a larger same-name cell',
        voiceMap.get('Me')?.voiceActivity === true && anchors.get('Me') === bigger);
    win.multiboxPlayerEnabled = 2;
    frame([a, bigger, enemy, multi, multiOther, proxy]);
    check('voice marker follows the selected multibox owner and proxy', anchors.get('Me') === proxy);
    frame([multi, proxy], 1100, 'real message');
    check('voice marker never replaces a real chat message', voiceMap.get('Me')?.message === 'real message' && !anchors.size);
    settings.showChatMyOwn = false; frame([multi]);
    const hidden = !voiceMap.size;
    settings.showChatMyOwn = true; win._lmReplayQuiet = 1; frame([multi]);
    const replay = !voiceMap.size;
    win._lmReplayQuiet = 0; frame([multi], 61000);
    const expired = !voiceMap.size;
    voice.speakingSince = 0; frame([multi]);
    check('voice marker clears for settings, replay, timeout and stopped speech', hidden && replay && expired && !voiceMap.size);
    const typingFn = vm.runInContext(mainAst.symbol('lmWorldTypingIndicator') + '\nlmWorldTypingIndicator', ctx) as
        (map: Map<string, { typingActivity?: boolean; message?: string }>, anchors: Map<string, unknown>, cells: unknown[], now: number, since: number) => void;
    const typingMap = new Map<string, { typingActivity?: boolean; message?: string; voiceActivity?: boolean }>();
    const typeFrame = (cells: unknown[], now = 1100, since = 1000, line?: { message?: string; voiceActivity?: boolean }) => {
        typingMap.clear(); anchors.clear();
        if (line) typingMap.set('Me', line);
        typingFn(typingMap, anchors, cells, now, since);
    };
    win.multiboxPlayerEnabled = 0;
    typeFrame([a, bigger, enemy, multiOther]);
    check('typing marker: only three dots on one verified local cell', typingMap.get('Me')?.typingActivity === true &&
        typingMap.get('Me')?.message === '\u2026' && anchors.get('Me') === bigger);
    win.multiboxPlayerEnabled = 2;
    typeFrame([a, bigger, enemy, multi, multiOther, proxy]);
    check('typing marker follows verified active multibox ownership', anchors.get('Me') === proxy);
    typeFrame([multi], 1100, 1000, { message: 'actual chat' });
    const preservesChat = typingMap.get('Me')?.message === 'actual chat' && !anchors.size;
    typeFrame([multi], 1100, 1000, { voiceActivity: true });
    check('typing cannot replace chat or speech', preservesChat && typingMap.get('Me')?.voiceActivity === true && !anchors.size);
    typeFrame([multi], 4000); const inactive = !typingMap.size;
    typeFrame([multi], 999); const backwards = !typingMap.size;
    typeFrame([multi], 1100, 0); const stopped = !typingMap.size;
    settings.showChatMyOwn = false; typeFrame([multi]); const disabled = !typingMap.size;
    settings.showChatMyOwn = true; win._lmReplayQuiet = 1; typeFrame([multi]); const replayTyping = !typingMap.size;
    win._lmReplayQuiet = 0; typeFrame([enemy, stale]);
    check('typing clears after inactivity, time reversal, disabled settings, replay or missing owner',
        inactive && backwards && stopped && disabled && replayTyping && !typingMap.size);

    /* Legend Voice, show who is speaking: the marker goes on a remote cell only while exactly one cell
     * of the world carries the speaking nick and it is not an own cell; Replay, the setting, a stale
     * list and a real chat line leave it out. */
    const remoteFn = vm.runInContext(mainAst.symbol('lmWorldRemoteVoiceIndicator') + '\n' + mainAst.symbol('lmWorldVoiceWaves') +
        '\nlmWorldRemoteVoiceIndicator', ctx) as
        (map: Map<string, RemoteLine>, anchors: Map<string, unknown>, cells: unknown[], now: number) => void;
    type RemoteLine = { voiceActivity?: boolean; typingActivity?: boolean; message?: string; time?: number; voiceLevel?: number };
    const rv = voice as { remoteSpeakers?: Array<{ nick: string; since: number; level?: number; at?: number }>; remoteSpeakersAt?: number };
    rv.remoteSpeakers = [{ nick: 'Mate', since: 1000, level: 2, at: 1050 }];
    rv.remoteSpeakersAt = 1050;
    win.multiboxPlayerEnabled = 0;
    const remoteMap = new Map<string, RemoteLine>();
    const rFrame = (cells: unknown[], now = 1100, chat?: string | RemoteLine, anchorTo?: unknown) => {
        remoteMap.clear(); anchors.clear();
        if (chat) remoteMap.set('Mate', typeof chat === 'string' ? { message: chat } : chat);
        if (anchorTo !== undefined) anchors.set('Mate', anchorTo);
        remoteFn(remoteMap, anchors, cells, now);
    };
    const mate = c(20, 120, { targetNick: 'Mate' }), mate2 = c(21, 90, { targetNick: 'Mate' }),
        mateFood = c(22, 10, { targetNick: 'Mate', isFood: true }),
        ownMate = c(1, 100, { targetNick: 'Mate', isPlayerCell: true }),
        multiMate = c(23, 100, { targetNick: 'Mate', live: true, _lmOwner: owner });
    const remoteScratch = remoteFn as typeof remoteFn & { _lmMatch?: Map<string, unknown> };
    const speakers = rv.remoteSpeakers;
    let voiceError = '';
    try { rFrame([{ ...mate, isInView() { throw new Error('speaker'); } }]); }
    catch (e: unknown) { voiceError = e instanceof Error ? e.message : String(e); }
    const cleanVoice = remoteScratch._lmMatch?.size === 0;
    rv.remoteSpeakers = []; rFrame([mate]);
    const idleVoice = !remoteMap.size && !anchors.size && remoteScratch._lmMatch?.size === 0;
    rv.remoteSpeakers = speakers; rFrame([mate]);
    check('#309 B-CHAT-01: failed remote speaker scan releases cell refs even if next frame has no speakers',
        voiceError === 'speaker' && cleanVoice && idleVoice && anchors.get('Mate') === mate &&
        remoteMap.get('Mate')?.voiceLevel === 2 && remoteScratch._lmMatch?.size === 0);
    rFrame([a, mate, mateFood, enemy]);
    const uniqueGlow = remoteMap.get('Mate')?.voiceActivity === true && remoteMap.get('Mate')?.voiceLevel === 2 &&
        anchors.get('Mate') === mate;
    rFrame([mate, mate2]); const twoCells = !remoteMap.size && !anchors.size;
    rFrame([mate, ownMate]); const ownNick = !remoteMap.size;
    rFrame([mate, multiMate]); const multiNick = !remoteMap.size;
    check('remote speaking marker: one unique remote cell gets it; same-nick cells (split, own or multibox) are ambiguous',
        uniqueGlow && twoCells && ownNick && multiNick, JSON.stringify({ uniqueGlow, twoCells, ownNick, multiNick }));
    /* #262: with a chat line or the typing dots the speaker goes before them (a frame copy, the history line
     * unchanged); a local speech marker or a line anchored to another cell keeps precedence */
    const histLine: RemoteLine = { message: 'real line', time: 900 };
    rFrame([mate], 1100, histLine);
    const withText = remoteMap.get('Mate')!;
    const keepsChat = withText !== histLine && withText.message === 'real line' && withText.time === 900 && withText.voiceLevel === 2 &&
        !withText.voiceActivity && histLine.voiceLevel === undefined && anchors.get('Mate') === mate;
    rFrame([mate], 1100, { message: '…', typingActivity: true, time: 1000 });
    const withTyping = remoteMap.get('Mate')?.typingActivity === true && remoteMap.get('Mate')?.message === '…' &&
        remoteMap.get('Mate')?.voiceLevel === 2;
    const localSpeech: RemoteLine = { message: '\u{1F3A4}', voiceActivity: true, time: 1000 };
    rFrame([mate], 1100, localSpeech); const localKept = remoteMap.get('Mate') === localSpeech && !anchors.size;
    rFrame([mate, enemy], 1100, 'line', enemy); const otherAnchor = remoteMap.get('Mate')?.voiceLevel === undefined && anchors.get('Mate') === enemy;
    rFrame([mate, mate2], 1100, 'line'); const ambiguousText = remoteMap.get('Mate')?.voiceLevel === undefined && !anchors.size;
    const sp0 = rv.remoteSpeakers![0]!;
    sp0.at = -500; rFrame([mate]); const staleSample = !remoteMap.size;
    sp0.at = 1200; rFrame([mate]); const futureSample = !remoteMap.size;
    sp0.at = 1050; sp0.level = 0; rFrame([mate]); const silentNone = !remoteMap.size;
    sp0.level = 4; rFrame([mate]); const invalidNone = !remoteMap.size;
    sp0.level = 3; rFrame([mate], 1100, 'line'); const louder = remoteMap.get('Mate')?.voiceLevel === 3;
    sp0.level = 2;
    check('#262 speaker with text: same line before a chat line or typing dots (history unchanged); local speech, other anchors and same-nick cells keep the old display; stale, future, silent or invalid samples show nothing',
        keepsChat && withTyping && localKept && otherAnchor && ambiguousText && staleSample && futureSample && silentNone && invalidNone && louder,
        JSON.stringify({ keepsChat, withTyping, localKept, otherAnchor, ambiguousText, staleSample, futureSample, silentNone, invalidNone, louder }));
    rFrame([{ ...mate, isInView: () => false }]); const offView = !remoteMap.size;
    win._lmReplayQuiet = 1; rFrame([mate]); const replayRemote = !remoteMap.size;
    win._lmReplayQuiet = 0;
    (settings as Record<string, unknown>)['voiceShowSpeaking'] = false; rFrame([mate]); const settingOff = !remoteMap.size;
    (settings as Record<string, unknown>)['voiceShowSpeaking'] = true;
    rFrame([mate], 3100); const staleList = !remoteMap.size;
    rv.remoteSpeakers = []; rFrame([mate]); const noSpeakers = !remoteMap.size;
    check('remote speaking marker: chat combined (#262), off-view, Replay, setting off, stale and empty lists show nothing',
        keepsChat && offView && replayRemote && settingOff && staleList && noSpeakers,
        JSON.stringify({ keepsChat, offView, replayRemote, settingOff, staleList, noSpeakers }));

    const draftFocused = vm.runInContext(mainAst.symbol('_lmChatDraftFocused') + '\n_lmChatDraftFocused', ctx) as (doc: unknown) => boolean;
    const draft = { id: 'message', value: 'private draft', getClientRects: () => [1] };
    const doc = { activeElement: draft, hidden: false, hasFocus: () => true };
    const validDraft = draftFocused(doc);
    draft.value = ''; const emptyDraft = !draftFocused(doc);
    draft.value = 'private draft'; draft.id = 'nick'; const wrongField = !draftFocused(doc);
    draft.id = 'message'; doc.hidden = true; const hiddenPage = !draftFocused(doc);
    doc.hidden = false; doc.hasFocus = () => false; const unfocused = !draftFocused(doc);
    doc.hasFocus = () => true; draft.getClientRects = () => [];
    check('draft focus guard clears empty, unrelated, hidden and unfocused inputs',
        validDraft && emptyDraft && wrongField && hiddenPage && unfocused && !draftFocused(doc));

    const menuSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'app', 'app-menu-build.js'), 'utf8');
    const bind = vm.runInNewContext(fnFrom(menuSrc, 'function _lmBindChatTypingInput(') + '\n_lmBindChatTypingInput') as
        (input: unknown, app: Record<string, unknown>) => void;
    const events: Record<string, () => void> = {};
    let bound = 0;
    const input = { value: '', addEventListener: (type: string, fn: () => void) => { bound++; events[type] = fn; } };
    const local: Record<string, unknown> = {};
    bind(input, local); bind(input, local);
    check('typing input listeners are bound once per element', bound === 2);
    input.value = 'private draft'; events['input']!();
    const recorded = Number(local['_lmChatTypingAt']) > 0 && Object.keys(local).join() === '_lmChatTypingAt';
    input.value = '  '; events['input']!(); const erased = local['_lmChatTypingAt'] === 0;
    input.value = 'private draft'; events['input']!(); events['blur']!();
    check('typing input retains a timestamp only and clears on erase or blur', recorded && erased && local['_lmChatTypingAt'] === 0);
}

const label = (lang?: string): string => i18n.t('pkg.z2.unnamedSender', null, lang);
check('the label is in the language packs (English and Greek differ)', label() && label() !== 'pkg.z2.unnamedSender' && label('el') && label('el') !== label());

{
    const b = boot();
    b.send('An unnamed cell', 'Bob is a noob');
    const last = b.box[b.box.length - 1] || '';
    check('guest line in the chat box, under the label', b.box.length === 1 && last.indexOf(label() + ': </span>') !== -1 && last.indexOf('Bob is a noob') !== -1 && last.indexOf('An unnamed cell') === -1, last);
    check('guest line kept in the history, marked as no bubble', b.app.chatHistory.length === 1 && b.app.chatHistory[0].noBubble === true && b.app.chatHistory[0].nick === label());
    const map = b.bubbles();
    check('guest line never becomes a bubble', map.size === 0);
    b.send('An unnamed cell', 'second line');
    check('same guest id for the mute list (from the server name, not the label)', Object.keys(b.app.chatUsers).length === 1);
}
{
    /* a player really named like the placeholder: his own cells would match a bubble keyed by it */
    const b = boot();
    b.send('Bob', 'hi all');
    b.send('An unnamed cell', 'I eat Bob');
    const map = b.bubbles();
    check('named line: bubble as before', map.has('Bob') && map.get('Bob')!.message === 'hi all' && !b.app.chatHistory[0].noBubble);
    check('no bubble under the placeholder name or the label', !map.has('An unnamed cell') && !map.has(label()));
}
{
    const b = boot('el');
    b.send('An unnamed cell', 'geia');
    const last = b.box[b.box.length - 1] || '';
    check('Greek label (longer than the 15-character nick limit) still shown', label('el').length > 15 && last.indexOf(label('el') + ': </span>') !== -1, last);
}

{
    /* #58: truncated opcode 99 chat (missing NUL terminator on name or message) must abort before any
     * side effect: chatableServer, echo queue consumption, chatHistory/#chat-box, restart reconnect timer */
    const b = boot();
    const c99 = Object.assign({}, b.client, { chatableServer: false, _reconnAttempts: 2, _restartReconnTimer: undefined });
    const timers: number[] = [];
    b.ctx.setTimeout = (_fn, ms) => { timers.push(ms); return 123; };
    b.ctx.clearTimeout = () => { };
    b.ctx.window['_lmIsRoomUrl'] = () => false;
    b.ctx.window['_lmReplayQuiet'] = false;
    b.app._lmElSentChat = [{ text: 'hello', at: Date.now(), socket: c99.socket, team: true }];
    const onChatFn = (vm.runInContext('({' + op99 + '})', b.ctx) as { _lmOp99: (this: unknown, dv: DataView) => void })._lmOp99;
    const feed99 = (bytes: number[]) => onChatFn.call(c99, new DataView(new Uint8Array(bytes).buffer));
    feed99([99, 128, 10, 200, 30, 83, 69, 82]); // unterminated name
    feed99([99, 0, 10, 200, 30, 65, 0]); // terminated name, missing message
    feed99([99, 128, 10, 200, 30, 83, 69, 82, 86, 69, 82, 0, 114, 101, 115, 116, 97, 114, 116, 105, 110, 103]); // unterminated "restarting" message
    feed99([99, 0, 10, 200, 30, 66, 111, 98, 0, 104, 101, 108, 108, 111]); // unterminated normal message (must not consume echo)
    const noSideFx = !c99.chatableServer && b.app.chatHistory.length === 0 && b.box.length === 0 &&
        b.app._lmElSentChat.length === 1 && timers.length === 0 && !c99._restartReconnTimer;
    feed99([99, 0, 10, 200, 30, 65, 0, 0]); // valid empty message accepts cleanly (chatableServer set, no crash)
    const emptyAccepted = c99.chatableServer === true;
    feed99([99, 0, 10, 200, 30, 65, 0, 104, 105, 0]); // valid terminated chat appends history
    check('#58: truncated opcode 99 chat leaves chatableServer, echo queue, history and restart timer untouched; valid messages work',
        noSideFx && emptyAccepted && b.app.chatHistory.length === 1,
        JSON.stringify({ noSideFx, emptyAccepted, hist: b.app.chatHistory.length, box: b.box.length, echo: b.app._lmElSentChat.length, timers: timers.length }));
}
{
    /* owner 2026-12-15: a server picked from the list (Delta EU Party) while logged in logs out and connects 500 ms
     * later (_lmConnAccountSwitch); the server left (Garix) is still open in that wait and its server notice came
     * up as "[SERVER] : d... SERVER". A line of the server being left is not shown; the same line is otherwise */
    const b = boot();
    const garix = { serverType: 'garix', isLegendWorld: false, ws: 'wss://instant.garix.io' };
    b.send('SERVER', 'Welcome', 128, Object.assign({}, b.client, garix, { _accountDomainSwitchTimer: 41 }));
    const leaving = b.box.length + b.app.commandHistory.length + b.app.chatHistory.length;
    b.send('SERVER', 'Welcome', 128, Object.assign({}, b.client, garix, { _accountDomainSwitchTimer: null }));
    check('owner 12-15: a chat line of the server being left (logout wait before the next server) is not shown; on the server itself it is',
        leaving === 0 && b.app.commandHistory.length === 1, JSON.stringify({ leaving, cmd: b.app.commandHistory.length }));
}
{
    /* a recorded "[SERVER] ... restarting" line played back in a replay reconnects nothing: the replay
     * socket (imsolo.pro.replay) is never open, so the 5 s timer connected to the replay URL, which
     * flushed the world and stopped the replay; a live server's line still arms the reconnect */
    const b = boot();
    const timers: Array<() => void> = [];
    const connects: string[] = [];
    b.ctx.setTimeout = (fn: () => void) => { timers.push(fn); return timers.length; };
    b.ctx.clearTimeout = () => { };
    b.ctx.window['_lmIsRoomUrl'] = () => false;
    b.ctx.window['_lmReplayQuiet'] = false;
    b.ctx['core'] = { connect: (u: string) => { connects.push(u); } };
    b.ctx['lmIsReplayConn'] = (l: { _lmConnState?: string; ws?: string }) => !!l && (l._lmConnState === 'replay' || String(l.ws || '').indexOf('imsolo.pro.replay') !== -1);
    const restart = [99, 128, 10, 200, 30].concat(Array.from(Buffer.from('SERVER\0Server restarting in 10s\0', 'utf8')));
    const fn99 = (vm.runInContext('({' + op99 + '})', b.ctx) as { _lmOp99: (this: unknown, dv: DataView) => void })._lmOp99;
    const replayConn = Object.assign({}, b.client, { serverType: 'imsolo', isLegendWorld: false, ws: 'wss://imsolo.pro.replay:2000', _lmConnState: 'replay', socket: { readyState: 3 } });
    fn99.call(replayConn, new DataView(new Uint8Array(restart).buffer));
    timers.splice(0).forEach((f) => f());
    const replayConnects = connects.length;
    const liveConn = Object.assign({}, b.client, { serverType: 'imsolo', isLegendWorld: false, ws: 'wss://imsolo.pro:2102', _lmConnState: 'reconnect-wait', socket: { readyState: 3 } });
    fn99.call(liveConn, new DataView(new Uint8Array(restart).buffer));
    timers.splice(0).forEach((f) => f());
    check('a server restart line played back in a replay arms no reconnect to the replay URL (a live server\'s still does)',
        replayConnects === 0 && connects.join() === 'wss://imsolo.pro:2102', JSON.stringify({ replayConnects, connects }));
    /* #146 LM-B37: the restart reconnect is the notice's connection's: the server then rejecting this client
     * version (opcode 128 on that connection) or a newer connect() to the same URL (its socket dropped
     * too) leaves it nothing to reopen */
    connects.length = 0;
    const outdated = Object.assign({}, b.client, { serverType: 'imsolo', isLegendWorld: false, ws: 'wss://imsolo.pro:2102', _connectSeq: 4, socket: { readyState: 1 } as { readyState: number }, _lmClientOutdated: undefined as number | undefined });
    fn99.call(outdated, new DataView(new Uint8Array(restart).buffer));
    outdated._lmClientOutdated = 4; outdated.socket = { readyState: 3 };
    timers.splice(0).forEach((f) => f());
    const newer = Object.assign({}, b.client, { serverType: 'imsolo', isLegendWorld: false, ws: 'wss://imsolo.pro:2102', _connectSeq: 4, socket: { readyState: 1 } as { readyState: number } });
    fn99.call(newer, new DataView(new Uint8Array(restart).buffer));
    newer._connectSeq = 5; newer.socket = { readyState: 3 };
    timers.splice(0).forEach((f) => f());
    check('#146 B37: a restart notice reconnects nothing after the server rejected the client version or a newer connect owns the connection',
        connects.length === 0, JSON.stringify(connects));
    /* master's own delayed reconnect after the drop (onDisconnect's backoff, master._lmDropTimer) is pending: the
     * restart timer leaves the connection to it (it connected beside it, and master's retry then replaced
     * that connection); none pending: it still reconnects */
    connects.length = 0;
    const dropped = Object.assign({}, b.client, { serverType: 'imsolo', isLegendWorld: false, ws: 'wss://imsolo.pro:2102', _connectSeq: 6, socket: { readyState: 1 } as { readyState: number } });
    fn99.call(dropped, new DataView(new Uint8Array(restart).buffer));
    dropped.socket = { readyState: 3 };
    b.ctx.window['master'] = { _lmDropTimer: 77 };
    timers.splice(0).forEach((f) => f());
    const withMaster = connects.length;
    /* the same for master's realm refusal recovery (reason 11, _lmRealmTimer: the token refresh or the
     * recovery server): core.connect superseded it and went back to the restarting server */
    fn99.call(dropped, new DataView(new Uint8Array(restart).buffer));
    b.ctx.window['master'] = { _lmDropTimer: null, _lmRealmTimer: 78 };
    timers.splice(0).forEach((f) => f());
    const withRealm = connects.length;
    fn99.call(dropped, new DataView(new Uint8Array(restart).buffer));
    b.ctx.window['master'] = { _lmDropTimer: null, _lmRealmTimer: null };
    timers.splice(0).forEach((f) => f());
    check('a restart notice\'s reconnect defers to master\'s pending delayed reconnect or realm recovery (none pending: it reconnects)',
        withMaster === 0 && withRealm === 0 && connects.join() === 'wss://imsolo.pro:2102', JSON.stringify({ withMaster, withRealm, connects }));
}
{
    const b = boot();
    b.send('An unnamed cell', 'restart soon', 128);
    const last = b.box[b.box.length - 1] || '';
    check('a server line is not relabelled', last.indexOf('[SERVER] An unnamed cell') !== -1, last);
}
{
    /* agar.io and other private servers: the name is a nick like any other */
    const b = boot();
    b.send('An unnamed cell', 'hello', 0, Object.assign({}, b.client, { serverType: 'imsolo', isLegendWorld: false }));
    const last = b.box[b.box.length - 1] || '';
    check('other servers unchanged: name kept, bubble keyed by it', last.indexOf('An unnamed cell: </span>') !== -1 && b.bubbles().has('An unnamed cell'), last);
}
{
    /* team chat with a clan tag comes back as 99 with "nick: text" */
    const b = boot();
    b.ctx._tag = 'LM';
    b.send('An unnamed cell', 'An unnamed cell: go left');
    const last = b.box[b.box.length - 1] || '';
    check('team line of a guest: labelled, no bubble', last.indexOf(label() + ': </span>') !== -1 && last.indexOf('go left') !== -1 && b.bubbles().size === 0, last);
}

/* Expanding Land with a stored clan tag (ogarcopythelb.clanTag: team chat 202 goes out, _lmElTeamChat) and an
 * empty clan-tag box (edited, or only spaces): a team mate's team line comes back as 99 "Bob: text" under his
 * name, and was shown as "Bob: Bob: text" (a nickless one as "An unnamed cell: Unnamed: text") */
{
    const b = boot();
    (b.ctx.ogarcopythelb as { clanTag: string }).clanTag = 'LM';
    b.send('Bob', 'Bob: go left');
    b.send('An unnamed cell', 'Unnamed: help');
    const all = JSON.stringify(b.box);
    check('EL stored tag, empty tag box: a team mate\'s team line is "Bob: go left", not "Bob: Bob: go left"',
        (b.box[0] || '').indexOf('Bob: </span>') !== -1 && (b.box[0] || '').indexOf('Bob: go left') === -1 && (b.box[0] || '').indexOf('go left') !== -1, all);
    check('EL stored tag, empty tag box: a nickless team mate\'s line is labelled once, without "Unnamed: "',
        (b.box[1] || '').indexOf(label() + ': </span>') !== -1 && (b.box[1] || '').indexOf('Unnamed: ') === -1 && (b.box[1] || '').indexOf('help') !== -1, all);
}
/* Expanding Land without a tag, before the first chat 99 of the connection (chatableServer false): the relay's
 * echo of our first line is shown (readChatMessage), then the server's 99 echo of it was shown too (grouped ×2) */
{
    const b = boot();
    Object.assign(b.client, { integrity: false, cellcolors: {} });
    b.ctx.LM = b.client as unknown as Record<string, unknown>;
    b.ctx.legendmod = b.client as unknown as ChatCtx['legendmod'];
    b.app._lmElSentChat = [{ text: 'hello', at: Date.now(), socket: b.client.socket }];
    b.relay('Me: hello', 1);
    b.send('Me', 'hello');
    b.send('Ann', 'hi');
    check('EL first own line: the relay echo shows it once, the 99 echo adds no second line or ×2 (the next line shows)',
        b.app.chatHistory.length === 2 && !(Number(b.app.chatHistory[0].count) > 1) && b.box.length === 2 && (b.app._lmElSentChat || []).length === 0,
        JSON.stringify({ hist: b.app.chatHistory, box: b.box, echo: b.app._lmElSentChat }));
}

/* Expanding Land names longer than the 15-character nick limit: a logged-in player without a nick
 * is sent under the account name (LegendWorld server_send_chat: nick, else display_name), which
 * the server does not cut to 15 characters (player_set_identity only cuts nicks). */
const LONG = 'Christopher Alexander Smith';
const nickText = (html: string): string | null => {
    const m = /<span class="message-nick"[^>]*>(.*?: )<\/span><span class="message-text" data-lm-chat-source="(?:team|public|replay)">/.exec(html);
    return m ? m[1].replace(/<[^>]+>/g, '') : null;
};
{
    const b = boot();
    b.send(LONG, 'anyone up for teams?');
    const last = b.box[b.box.length - 1] || '';
    check('account name over 15 characters: line shown', b.box.length === 1 && last.indexOf('anyone up for teams?') !== -1, last);
    check('the full name stays in the nick text (click to reply), cut short only on screen', nickText(last) === LONG + ': ' && /class="lm-chat-longnick"[^>]*title="Christopher Alexander Smith"[^>]*text-overflow:ellipsis/.test(last), last);
    check('history and bubble keyed by the full name (the cells carry it too)', b.app.chatHistory.length === 1 && b.app.chatHistory[0].nick === LONG && b.bubbles().has(LONG) && b.bubbles().get(LONG)!.message === 'anyone up for teams?');
    check('mute list under the full name', Object.keys(b.app.chatUsers).map(k => b.app.chatUsers[k]).indexOf(LONG) !== -1);
    b.send('Bob', 'hi');
    const bob = b.box[b.box.length - 1] || '';
    check('short nick: no cut-short markup', nickText(bob) === 'Bob: ' && bob.indexOf('lm-chat-longnick') === -1, bob);
}
{
    const b = boot();
    b.send('Dr: Who of Gallifrey', 'exterminate');
    const last = b.box[b.box.length - 1] || '';
    check('account name holding ": " kept whole', nickText(last) === 'Dr: Who of Gallifrey: ' && b.app.chatHistory[0].nick === 'Dr: Who of Gallifrey' && b.app.chatHistory[0].message === 'exterminate', last);
}
{
    const b = boot();
    b.send(LONG, 'server notice', 64);
    const last = b.box[b.box.length - 1] || '';
    check('admin with a long account name shown', b.box.length === 1 && nickText(last) === '[ADMIN] ' + LONG + ': ', last);
    b.send('An <b>unnamed</b> xxxxxxxxxxx', 'x');
    check('long name escaped in the text and the tooltip', b.box[1] && b.box[1].indexOf('<b>') === -1 && b.box[1].indexOf('title="An &lt;b&gt;') !== -1, b.box[1]);
}
{
    /* the name is only trusted from the packet's name field: text that looks like a long nick is not */
    const b = boot();
    b.send('Bob', 'ThisNameIsWayTooLongForChat: spam');
    const last = b.box[b.box.length - 1] || '';
    check('a long "nick" inside the text is just text', nickText(last) === 'Bob: ' && last.indexOf('ThisNameIsWayTooLongForChat: spam') !== -1, last);
}
{
    /* team chat with a clan tag: the nick is the one the sender's client wrote into the text */
    const b = boot();
    b.ctx._tag = 'LM';
    b.send('Bob', 'ThisNameIsWayTooLongForChat: spam');
    check('team line with a long nick in the text: still dropped', b.box.length === 0);
}
{
    /* agar.io / Delta / chat relay lines and other private servers keep the 15-character limit */
    const b = boot();
    b.relay('ThisNameIsWayTooLongForChat: spam');
    check('relay line with a long nick: still dropped', b.box.length === 0);
    b.relay('Tom: hello there');
    check('relay line with a normal nick: shown as before', b.box.length === 1 && nickText(b.box[0]) === 'Tom: ' && b.box[0].indexOf('lm-chat-longnick') === -1, b.box[0]);
    b.send(LONG, 'spam', 0, Object.assign({}, b.client, { serverType: 'imsolo', isLegendWorld: false }));
    check('other private servers: long name still dropped', b.box.length === 1);
}

/* Team chat (202) of a player without a nick: his client writes "Unnamed: text" (sendChatMessage),
 * the server forwards it as 99 under its own name for him (account name, or the guest placeholder;
 * LegendWorld server_send_team_chat) */
const msgText = (html: string): string | null => {
    const m = /<span class="message-text" data-lm-chat-source="(?:team|public|replay)">(.*?)<\/span>/.exec(html);
    return m ? m[1] : null;
};
{
    const b = boot();
    b.ctx._lmElTeamsActive = () => true;
    b.send(LONG, 'Unnamed: push left');
    let last = b.box[b.box.length - 1] || '';
    check('Teams, no tag: account-name team mate shown under the account name, no "Unnamed:" in the text', nickText(last) === LONG + ': ' && msgText(last) === 'push left', last);
    check('... bubble and mute list under the account name', b.bubbles().has(LONG) && Object.keys(b.app.chatUsers).map(k => b.app.chatUsers[k]).indexOf(LONG) !== -1);
    b.send('An unnamed cell', 'Unnamed: hi');
    last = b.box[b.box.length - 1] || '';
    check('Teams, no tag: guest team mate under the label, no bubble', nickText(last) === label() + ': ' && msgText(last) === 'hi' && !b.bubbles().has(label()), last);
    b.send('Bob', 'Bob: hi');
    last = b.box[b.box.length - 1] || '';
    check('Teams, no tag: named team mate as before', nickText(last) === 'Bob: ' && msgText(last) === 'hi', last);
    b.send('Unnamed', 'Unnamed: me');
    last = b.box[b.box.length - 1] || '';
    check('a player really named Unnamed: as before', nickText(last) === 'Unnamed: ' && msgText(last) === 'me', last);
    b.send('Bob', 'Alice: I am Alice');
    last = b.box[b.box.length - 1] || '';
    check('another nick written in the text is not taken as the sender', nickText(last) === 'Bob: ' && msgText(last) === 'Alice: I am Alice', last);
}
{
    const b = boot();
    b.ctx._tag = 'LM';
    b.send(LONG, 'Unnamed: go');
    const last = b.box[b.box.length - 1] || '';
    check('clan tag: no-nick account team mate under the account name (not one shared "Unnamed")', nickText(last) === LONG + ': ' && msgText(last) === 'go' && Object.keys(b.app.chatUsers).map(k => b.app.chatUsers[k]).indexOf(LONG) !== -1, last);
    b.send('Bob', 'Bob: hi');
    check('clan tag: named team mate as before', nickText(b.box[b.box.length - 1]) === 'Bob: ' && msgText(b.box[b.box.length - 1]) === 'hi', b.box[b.box.length - 1]);
}
{
    const b = boot();
    b.ctx._lmElTeamsActive = () => true;
    b.send('Bob', 'Unnamed: hi', 0, Object.assign({}, b.client, { serverType: 'imsolo', isLegendWorld: false }));
    const last = b.box[b.box.length - 1] || '';
    check('other servers: text untouched', nickText(last) === 'Bob: ' && msgText(last) === 'Unnamed: hi', last);
}

{
    /* Expanding Land echoes your public line under the server's name with no sender id: the line this
     * socket just sent is your own (no mute button, own:true), the same text from anyone else is not */
    const b = boot();
    const seen: { own?: boolean }[] = [];
    b.ctx.window.LMEvents = { _has: () => true, emit: (_n, d) => seen.push(d as { own?: boolean }) };
    b.app._lmElSentChat = [{ text: 'gg all', at: Date.now(), socket: b.client.socket }];
    b.send('MyAccountName', 'gg all');
    let last = b.box[b.box.length - 1] || '';
    check('own echo: no mute button, reported own', last.indexOf('mute-user') === -1 && msgText(last) === 'gg all' && seen[0] && seen[0].own === true, last + ' ' + JSON.stringify(seen));
    b.send('Stranger', 'gg all');
    last = b.box[b.box.length - 1] || '';
    check('same text again (not sent again): a stranger, with a mute button', last.indexOf('mute-user') !== -1 && seen[1] && seen[1].own === false, last);
    b.app._lmElSentChat = [{ text: 'old', at: Date.now() - 6000, socket: b.client.socket }, { text: 'other', at: Date.now(), socket: {} }];
    b.send('MyAccountName', 'old');
    b.send('MyAccountName', 'other');
    check('older than 5 s or sent on another socket: not own', b.box.slice(-2).every(h => h.indexOf('mute-user') !== -1) && b.app._lmElSentChat.length === 0, b.box.slice(-2).join(' | '));
}

{
    /* Settings > Disable chat: Expanding Land / private server chat (99) is dropped like relay chat,
     * no hidden chat box lines, no history (bubbles), no events (notifications) */
    const b = boot();
    const seen: unknown[] = [];
    b.ctx.window.LMEvents = { _has: () => true, emit: (_n, d) => seen.push(d) };
    b.ctx.defaultmapsettings['disableChat'] = true;
    b.send('Bob', 'hi all');
    b.send('Admin', 'notice', 64);
    b.ctx._tag = 'LM';
    b.send('Bob', 'Bob: team line');
    b.relay('Tom: hello there');
    check('Disable chat: no line from opcode 99 or the relay', b.box.length === 0 && b.toasts.length === 0 && b.app.chatHistory.length === 0 && b.bubbles().size === 0 && seen.length === 0,
        b.box.length + ' ' + b.app.chatHistory.length + ' ' + seen.length);
    b.ctx.defaultmapsettings['disableChat'] = false;
    b.ctx._tag = '';
    b.send('Bob', 'back on');
    check('Disable chat off again: lines shown', b.box.length === 1 && b.bubbles().has('Bob'));
}

{
    /* "#id before chat nicks" (chatShowId, off by default): a dim #id before the nick of relay lines,
     * none for server lines (their ids are made up from 0x40000001) or with the option off */
    const b = boot();
    b.relay('Tom: hello there', 4242);
    const off = b.box[0] || '';
    b.ctx.defaultmapsettings['chatShowId'] = true;
    b.relay('Tom: hello again', 4242);
    const on = b.box[1] || '';
    b.send('Bob', 'server line');
    const srv = b.box[2] || '';
    check('#id before chat nicks: shown only with the option on and for relay ids', off.indexOf('lm-chat-id') === -1 && on.indexOf('#4242</span>') !== -1 && on.indexOf('#4242') < on.indexOf('message-nick') && srv.indexOf('lm-chat-id') === -1, on);
}

{
    /* muting a player by nick (_lmMutedNicks) who has your nick: his relay lines are dropped, your own
     * (your relay id: shown only through the relay echo) are not */
    const b = boot();
    b.app._lmMutedNicks = new Set(['Me']);
    b.relay('Me: from the namesake', 9);
    check('nick mute: the muted namesake is dropped', b.box.length === 0, b.box.join(' | '));
    b.relay('Me: my own line', b.app.playerID);
    check('nick mute: your own relay line with the same nick is shown', b.box.length === 1 && msgText(b.box[0]) === 'my own line', b.box.join(' | '));
}

{
    /* #237 review 7686345660 R237-03: the line of a teammate heard over Agile only reaches the chat reader with its
     * Agile id (the relay wrapper passes the frame unchanged, reconnect.js #237), so an id mute and a nick mute drop it
     * as any relay line; another teammate's line is shown */
    const b = boot();
    b.app.isChatUserMuted = (id: number | string) => Number(id) === 777;
    b.relay('AgileOnly: muted by id', 777);
    const byId = b.box.length === 0;
    b.app._lmMutedNicks = new Set(['Quiet']);
    b.relay('Quiet: muted by nick', 778);
    const byNick = b.box.length === 0;
    b.relay('Other: hello', 779);
    check('#237: an Agile-only teammate\'s line is dropped by an id mute (its Agile id) and a nick mute; others are shown', byId && byNick && b.box.length === 1 && msgText(b.box[0]) === 'hello', b.box.join(' | '));
}

{
    /* AgarTool chat (LMexpress/modules/agartool.js) uses the same nick mute: a muted AgarTool player who
     * reconnected (a new AgarTool id, so a chat id the mute list does not have) stays muted */
    const b = boot();
    b.ctx._tag = 'team'; /* always on (no setting): on agar.io with a clan tag */
    Object.assign(b.ctx.document, { getElementById: (id: string) => (id === 'clantag' ? { value: 'team' } : null) });
    Object.assign(b.ctx.legendmod, { integrity: true, ws: 'wss://live-arena-abc.agar.io:443' });
    const atSocks: Array<{ readyState: number; onopen: (() => void) | null; onmessage: ((e: { data: ArrayBuffer }) => void) | null }> = [];
    Object.assign(b.ctx, {
        TextEncoder, TextDecoder, ArrayBuffer, Uint8Array, DataView, RangeError, setTimeout, clearTimeout, setInterval, clearInterval,
        WebSocket: class { readyState = 0; binaryType = ''; onopen = null; onmessage = null; onclose = null; onerror = null; constructor() { atSocks.push(this); } send() { } close() { } }
    });
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'agartool.js'), 'utf8'), b.ctx);
    const at = (b.ctx as unknown as { LMAgarTool: { _test: { state: { members: Map<string, unknown> }, onMessage: (d: ArrayBuffer) => void } } }).LMAgarTool._test;
    if (atSocks[0]) { atSocks[0].readyState = 1; if (atSocks[0].onopen) atSocks[0].onopen(); }
    at.onMessage(new Uint8Array([0x9b, 109, 101, 0]).buffer);
    const line = (nick: string, text: string) => {
        const bytes = [0x42, 0].concat(Array.from(Buffer.from(nick, 'utf8')), [0], Array.from(Buffer.from(text, 'utf8')), [0]);
        at.onMessage(new Uint8Array(bytes).buffer);
    };
    at.state.members.set('new-id', { id: 'new-id', nick: 'Bob', skin: '', alive: true, x: 0, y: 0, mass: 0, og: null, hasPos: false });
    b.app._lmMutedNicks = new Set(['Bob']);
    line('Bob', 'back again');
    check('AgarTool chat: a nick-muted player with a new id stays muted', b.box.length === 0, b.box.join(' | '));
    line('Ann', 'hello');
    check('AgarTool chat: other players are shown', b.box.length === 1 && msgText(b.box[0]) === 'hello', b.box.join(' | '));
    // #299: the real AgarTool reader resolves the published Delta id, not a nick guess.
    Object.assign(b.app, { teamPlayers: [{ id: 42, nick: 'Bridge' }] });
    b.ctx['ogarioWS'] = { getRelayState: () => ({ mode: 'primary', deltaID: 1, agileID: 0 }) };
    at.state.members.set('bridge-id', { id: 'bridge-id', nick: 'Bridge', og: { a: 43, d: 42, all: [42, 43] } });
    b.relay('Bridge: same logical send', 42);
    line('Bridge', 'same logical send');
    const paired = b.box.length === 2;
    line('Bridge', 'reverse order');
    b.relay('Bridge: reverse order', 42);
    const reverse = b.box.length === 3;
    at.state.members.set('other-bridge', { id: 'other-bridge', nick: 'Bridge', og: null });
    b.relay('Bridge: ambiguous', 42);
    line('Bridge', 'ambiguous');
    check('#299: actual AgarTool receiver pairs a relay alias in both orders, retains ambiguous senders',
        paired && reverse && b.box.length === 5, JSON.stringify(b.box));
    // The existing dual-ID record can identify a dead or spectating player
    // even before the relay publishes a live team row.
    at.state.members.delete('other-bridge');
    Object.assign(b.app, { teamPlayers: [] });
    const beforeNoRow = b.box.length;
    line('Bridge', 'spectating');
    b.relay('Bridge: spectating', 42);
    const noRow = b.box.length === beforeNoRow + 1;
    // Alias metadata arrives between the two copies. Retain the actual AT
    // member id, re-resolve it on relay arrival, then preserve genuine repeats.
    at.state.members.set('bridge-id', { id: 'bridge-id', nick: 'Bridge', og: null });
    line('Bridge', 'late alias');
    at.state.members.set('bridge-id', { id: 'bridge-id', nick: 'Bridge', og: { a: 43, d: 42, all: [42, 43] } });
    b.relay('Bridge: late alias', 42);
    const late = b.box.length === beforeNoRow + 2;
    line('Bridge', 'late alias');
    b.relay('Bridge: late alias', 42);
    const repeat = b.box.length === beforeNoRow + 2 && b.app.chatHistory[b.app.chatHistory.length - 1]!.count === 2;
    // Unknown route, conflicting claims and conflicting rows cannot prove a match.
    const beforeConflict = b.box.length;
    Object.assign(b.app, { teamPlayers: [{ id: 43, nick: 'Bridge' }] });
    b.relay('Bridge: wrong namespace', 43);
    line('Bridge', 'wrong namespace');
    const namespace = b.box.length === beforeConflict + 2;
    Object.assign(b.app, { teamPlayers: [] });
    at.state.members.set('conflict', { id: 'conflict', nick: 'Different', og: { a: 99, d: 42, all: [42,99] } });
    b.relay('Bridge: conflicting ID', 42);
    line('Bridge', 'conflicting ID');
    const conflict = b.box.length === beforeConflict + 4;
    at.state.members.delete('conflict');
    b.ctx.defaultmapsettings['disableChat'] = true;
    const beforeDisabled = b.app.chatHistory.length;
    line('Bridge', 'disabled');
    b.ctx.defaultmapsettings['disableChat'] = false;
    const disabled = b.app.chatHistory.length === beforeDisabled;
    check('#299: actual AgarTool receiver accepts explicit IDs without live rows, resolves delayed aliases, preserves repeats and rejects wrong namespace/conflicting claims',
        noRow && late && repeat && namespace && conflict && disabled,
        JSON.stringify({ noRow, late, repeat, namespace, conflict, disabled }));
    const beforeFailover = b.box.length;
    b.ctx['ogarioWS'] = { getRelayState: () => ({ mode: 'primary', deltaID: 1, agileID: 2 }),
        agileTeamPid: (pid: number) => pid === 43 || pid === 99 ? 44 : 0 };
    Object.assign(b.app, { teamPlayers: [{ id: 44, nick: 'Bridge' }] });
    b.relay('Bridge: remapped', 44);
    line('Bridge', 'remapped');
    const remapped = b.box.length === beforeFailover + 1;
    at.state.members.set('other-claim', { id: 'other-claim', nick: 'Other', og: { a: 99, d: 45, all: [45,99] } });
    b.relay('Bridge: remapped conflict', 44);
    line('Bridge', 'remapped conflict');
    const remappedConflict = b.box.length === beforeFailover + 3;
    check('#299: live Agile mapping supersedes stale Delta id, conflicting mapped claims remain distinct',
        remapped && remappedConflict, JSON.stringify({ remapped, remappedConflict }));
    const atApi = b.ctx['LMAgarTool'] as { sendChat(text: string, echoed: boolean): boolean };
    const ownNick = String(b.ctx._nick || 'Me');
    // Simulate an own echo while chat is disabled, then a later line of
    // identical text. A stale record must not consume the later line.
    b.ctx.ogarcopythelb = { nick: ownNick };
    const beforeEcho = b.box.length;
    const queued = atApi.sendChat('disabled echo', true);
    b.ctx.defaultmapsettings['disableChat'] = true;
    line(ownNick, 'disabled echo');
    b.ctx.defaultmapsettings['disableChat'] = false;
    line(ownNick, 'disabled echo');
    check('#299: AgarTool clears obsolete own echo when chat is disabled', queued && b.box.length === beforeEcho + 1);
}

{
    /* #146 AgarTool team transport (the real agartool.js on a fake socket and timers): a join not sent is no room
     * (LM-MED-AT-JOIN); a message cut short changes no member (LM-MED-AT-ATOMIC); a new life at the same place
     * sends its position (LM-MED-AT-RESPAWN) */
    const sent: number[][] = [];
    let throwOn = -1;
    const socks: Array<{ readyState: number; onopen: (() => void) | null; onmessage: ((e: { data: ArrayBuffer }) => void) | null }> = [];
    class FakeWs {
        readyState = 0; binaryType = ''; onopen: (() => void) | null = null; onmessage: ((e: { data: ArrayBuffer }) => void) | null = null; onclose: (() => void) | null = null; onerror: (() => void) | null = null;
        constructor() { socks.push(this); }
        send(b: ArrayBuffer) { const u = Array.from(new Uint8Array(b)); if (u[0] === throwOn) throw new Error('send refused'); sent.push(u); }
        close() { }
    }
    const ticks: Array<() => void> = [];
    const game = { play: true, mapOffsetX: 0, mapOffsetY: 0, playerMass: 100 };
    const ctx: Record<string, unknown> = {
        TextEncoder, TextDecoder, ArrayBuffer, Uint8Array, DataView, RangeError, Object, Math, JSON, Date, Number, String, Array, Map, console,
        setTimeout: () => 0, clearTimeout() { }, setInterval: (f: () => void) => { ticks.push(f); return 1; }, clearInterval() { },
        WebSocket: FakeWs, legendmod: { integrity: true, ws: 'wss://live-arena-abc.agar.io:443' },
        ogario: game, application: { teamPlayers: [], getPlayerX: () => 10, getPlayerY: () => 20 },
        document: { getElementById: (id: string) => ({ value: id === 'clantag' ? 'team' : id === 'nick' ? 'Me' : '' }) }
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'agartool.js'), 'utf8'), ctx);
    type AtM = { nick: string; mass: number };
    const AT = ctx['LMAgarTool'] as { status(): { ready: boolean; room: string }; sendChat(t: string, e?: boolean): boolean; _test: { state: { members: Map<string, AtM> }; onMessage(d: ArrayBuffer): void } };
    const str = (s: string): number[] => Array.from(Buffer.from(s, 'utf8')).concat([0]);
    const le = (n: number, k: number): number[] => { const o: number[] = []; for (let i = 0; i < k; i++) o.push((n >>> (8 * i)) & 255); return o; };
    const msg = (a: number[]): void => AT._test.onMessage(new Uint8Array(a).buffer);
    const ws = socks[0]!;
    ws.readyState = 1; if (ws.onopen) ws.onopen();
    throwOn = 0x9d;
    msg([0x9b].concat(str('me')));
    const refused = AT.status(), stateSent = sent.some((p) => p[0] === 0xa1), chatRefused = AT.sendChat('hello', false);
    throwOn = -1;
    ticks[0]!();
    const joined = AT.status(), chatOk = AT.sendChat('hello', false);
    check('#146 LM-MED-AT-JOIN AgarTool: a join that did not go out is no room (no state, no chat); the next tick joins',
        refused.ready && refused.room === '' && !stateSent && !chatRefused && joined.room === 'team @ abc' && sent.filter((p) => p[0] === 0x9d).length === 1 && chatOk,
        JSON.stringify({ refused, stateSent, chatRefused, joined, chatOk }));
    /* respawn at the same place: alive, x, y and mass (120), not alive and mass only (72) */
    const flags = (): number => { const s = sent.filter((p) => p[0] === 0xa1); return s.length ? s[s.length - 1]![1]! : -1; };
    const first = flags();
    game.play = false; ticks[0]!(); const death = flags();
    game.play = true; ticks[0]!(); const respawn = flags();
    check('#146 LM-MED-AT-RESPAWN AgarTool: a new life at the same place sends its position (alive + x + y + mass)', first === 255 && death === 72 && respawn === 120, [first, death, respawn].join());
    // A changed identity is sent ahead of the chat packet, without waiting
    // for the periodic state tick; unchanged state sends no extra packet.
    const chatStart = sent.length;
    (ctx['application'] as { playerID?: number }).playerID = 123;
    const stateChat = AT.sendChat('alias before chat', false);
    const firstChat = sent.slice(chatStart).map(p => p[0]).join();
    const nextChatStart = sent.length;
    const nextChat = AT.sendChat('unchanged alias', false);
    check('#299: AgarTool sends changed relay identity before chat and does not resend unchanged state',
        stateChat && nextChat && firstChat === '161,66' && sent.slice(nextChatStart).map(p => p[0]).join() === '66', firstChat);
    /* a whole player, then a cut update and a cut roster: neither changes the member */
    msg([0xc9].concat(str('p'), str('Original'), str(''), str(''), [1], le(5, 4), le(6, 4), le(100, 4), str('{}')));
    msg([0xc8].concat(le(1, 2), str('p'), [65], str('Changed'), [7]));
    msg([0x82].concat(le(1, 2), str('q')));
    const m = AT._test.state.members.get('p');
    const kept = AT._test.state.members.size === 1 && !!m && m.nick === 'Original' && m.mass === 100;
    msg([0xc8].concat(le(1, 2), str('p'), [64], le(300, 4)));
    const whole = !!m && m.mass === 300;
    check('#146 LM-MED-AT-ATOMIC AgarTool: a cut update or roster changes no member; a whole update still applies',
        kept && whole, JSON.stringify({ size: AT._test.state.members.size, m }));
    /* PR #247 review 7696502941 R247-03: the player joining the room again (0xc9, perhaps from a new game connection)
     * starts its frame votes again (team-frames forget); an update (0xc8) keeps them */
    {
        const forgot: unknown[] = [];
        /* the frames interface agartool.js calls (#255 review 7720683191: a stub with forget only threw
         * "f.isOwn is not a function" in the team sync); none of it is what this check is about */
        ctx['LMTeamFrames'] = {
            forget: (p: unknown) => { forgot.push(p); }, reset() { }, isOwn: () => false, twinOf: () => null,
            toLocal: (_p: unknown, x: number, y: number, out: number[]) => { out[0] = x; out[1] = y; return out; }, verified: () => true, calibrate: () => false, updateFrame() { }
        };
        msg([0xc8].concat(le(1, 2), str('p'), [64], le(300, 4)));
        const keptByUpdate = forgot.length === 0;
        msg([0xc9].concat(str('p'), str('Original'), str(''), str(''), [1], le(5, 4), le(6, 4), le(300, 4), str('{}')));
        delete ctx['LMTeamFrames'];
        check('PR #247 review 7696502941 AgarTool: a player joining the room again starts its frame votes again, an update keeps them',
            keptByUpdate && forgot.length === 1 && forgot[0] === AT._test.state.members.get('p'), String(forgot.length));
    }
    /* owner report 2026-12-14 (our player three times on the team list): AgarTool giving us back under an id that is
     * not S.id, by our relay id in its ogIds or by our nick at the place we sent (the real team-frames.js), is no
     * member, and that id stays out once it moves; a real player stays */
    {
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'team-frames.js'), 'utf8'), ctx);
        (ctx['application'] as { playerID?: number }).playerID = 77;
        ticks[0]!();
        msg([0xc9].concat(str('e1'), str('Me'), str(''), str(''), [1], le(900, 4), le(900, 4), le(100, 4), str('{"wss://chat.delt.io/ws":77}')));
        msg([0xc9].concat(str('e2'), str('Me'), str(''), str(''), [1], le(10, 4), le(20, 4), le(100, 4), str('{}')));
        ticks[0]!();
        msg([0xc8].concat(le(1, 2), str('e2'), [48], le(4000, 4), le(4000, 4)));
        ticks[0]!();
        const mem = AT._test.state.members;
        /* #255 R04: e2 (our nick at our place, no id) is held out of the list and the votes, not removed for good */
        type ERow = { id: string; nick: string; alive: boolean; x: number; y: number; mass: number };
        const eApp = ctx['application'] as { teamPlayers: ERow[]; checkPlayerID?: (id: string) => number | null };
        const hadCell = ctx['minimapCell'];
        eApp.checkPlayerID = (id: string) => { const i = eApp.teamPlayers.findIndex((p) => p.id === id); return i < 0 ? null : i; };
        ctx['minimapCell'] = function (this: ERow, id: string, nick: string) { this.id = id; this.nick = nick; this.alive = false; this.x = 0; this.y = 0; this.mass = 0; };
        (ctx['minimapCell'] as { prototype: object }).prototype = { setColor() { }, setPosition(this: ERow, x: number, y: number) { this.x = x; this.y = y; } };
        ticks[0]!();
        const shownIds = (): string => eApp.teamPlayers.filter((p) => p.alive).map((p) => String(p.id)).filter((id) => id.indexOf('at:') === 0).sort().join();
        const echoOk = !mem.has('e1') && mem.has('p') && shownIds().indexOf('at:e2') < 0;
        /* after OWN_HOLD_MS (5 s) without our place it is a player again (another player of our nick); e1 (our id) stays out */
        const RealDate = Date;
        let fake = RealDate.now() + 6000;
        ctx['Date'] = class extends RealDate { static override now(): number { return fake; } };
        let laterShown = '';
        try {
            ticks[0]!();
            fake += 10;
            ticks[0]!();
            laterShown = shownIds();
        } finally { ctx['Date'] = RealDate; }
        const heldOk = laterShown.indexOf('at:e2') >= 0 && !mem.has('e1') && laterShown.indexOf('at:e1') < 0;
        mem.delete('e2');
        eApp.teamPlayers.length = 0;
        delete eApp.checkPlayerID;
        ctx['minimapCell'] = hadCell;
        delete ctx['LMTeamFrames'];
        delete (ctx['application'] as { playerID?: number }).playerID;
        check('AgarTool: our own echo under another id (our relay id in its ogIds, or our nick at the place we sent) is no member, also after it moves; a real player stays; #255 R04: by our nick and place alone it is held out 5 s, not for good (then a player of that nick is one again), by our id for good',
            echoOk && heldOk, JSON.stringify({ members: Array.from(mem.keys()), echoOk, heldOk, laterShown }));
    }
    /* owner report 2026-12-14 (relay teammates two and three times on the team list, copies at the mirrored sector): a
     * relay teammate's AgarTool copy under another id and without the relay id in its ogIds (the list fed by the
     * alternative socket), direct and mirrored, is one row, the relay's; an AgarTool-only player is one row (no dot
     * while its frame is not known); two players of one nick far apart are two rows (the real team-frames.js) */
    {
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'team-frames.js'), 'utf8'), ctx);
        type Row = { id: string | number; nick: string; alive: boolean; x: number; y: number; mass: number; positionInitialized?: boolean; _lmNoDot?: boolean };
        const app = ctx['application'] as { teamPlayers: Row[]; checkPlayerID?: (id: string) => number | null };
        app.checkPlayerID = (id: string) => { const i = app.teamPlayers.findIndex((p) => p.id === id); return i < 0 ? null : i; };
        ctx['minimapCell'] = function (this: Row, id: string, nick: string) { this.id = id; this.nick = nick; this.alive = false; this.x = 0; this.y = 0; this.mass = 0; this.positionInitialized = false; };
        (ctx['minimapCell'] as { prototype: object }).prototype = { setColor() { }, setPosition(this: Row, x: number, y: number) { this.x = x; this.y = y; this.positionInitialized = true; } };
        app.teamPlayers.length = 0;
        app.teamPlayers.push({ id: 141, nick: 'D3', alive: true, x: -4000, y: 3000, mass: 1700, positionInitialized: true });
        const rows = (nick: string): string => app.teamPlayers.filter((p) => p.nick === nick).map((p) => String(p.id)).sort().join();
        msg([0xc9].concat(str('d1'), str('D3'), str(''), str(''), [1], le(-4000, 4), le(3000, 4), le(1700, 4), str('{}')));
        ticks[0]!();
        const direct = rows('D3');
        /* the copy at the mirrored place (its frame not known yet). #255 R04: the same copy (d1); a second AgarTool
         * player of that nick there (another id) is a player of his own (the check below) */
        msg([0xc8].concat(le(1, 2), str('d1'), [48], le(4020, 4), le(-3000, 4)));
        ticks[0]!();
        const mirrored = rows('D3');
        msg([0xc9].concat(str('o1'), str('Solo'), str(''), str(''), [1], le(2000, 4), le(-1000, 4), le(500, 4), str('{}')));
        ticks[0]!(); ticks[0]!();
        const solo = rows('Solo'), soloRow = app.teamPlayers.find((p) => p.id === 'at:o1');
        msg([0xc9].concat(str('d3'), str('D3'), str(''), str(''), [1], le(300, 4), le(200, 4), le(1700, 4), str('{}')));
        ticks[0]!();
        const far = rows('D3');
        delete ctx['LMTeamFrames'];
        app.teamPlayers.length = 0;
        /* #255 (the owner: "why are you showing it twice for each?"): the copy is one row, the relay's */
        check('AgarTool: a relay teammate\'s copy under another id (direct and mirrored) is one row, the relay\'s; an AgarTool-only player is one row with no minimap dot while its frame is not known; two players of one nick far apart are two rows',
            direct === '141' && mirrored === '141' && solo === 'at:o1' && !!soloRow && soloRow._lmNoDot === true && soloRow.alive && far === '141,at:d3',
            JSON.stringify({ direct, mirrored, solo, soloRow, far }));
    }
    /* owner report 2026-12-14 ("Socket down, alternative socket open"; a Legend Mod teammate twice, the second row
     * without a sector), the culprit without team-frames.js: our list keys the teammate by its Agile id (we failed over)
     * while its AgarTool ogIds named only its Delta id, so its AgarTool copy was a row of its own. Its ogIds now carry
     * both relay ids (ownRelayIds: the relay wrapper's deltaID and agileID), and that copy is no row */
    {
        type Row = { id: string | number; nick: string; alive: boolean; x: number; y: number; mass: number; positionInitialized?: boolean };
        const app = ctx['application'] as { teamPlayers: Row[] };
        /* the ids alone: no name and place match (a delete on the sandbox leaves the context's global) */
        vm.runInContext('LMTeamFrames = null', ctx);
        app.teamPlayers.push({ id: 141, nick: 'Vn', alive: true, x: -4000, y: 3000, mass: 3900, positionInitialized: true });
        const rows = (): string => app.teamPlayers.filter((p) => p.nick === 'Vn').map((p) => String(p.id)).sort().join();
        msg([0xc9].concat(str('v1'), str('Vn'), str(''), str(''), [1], le(-4000, 4), le(3000, 4), le(3900, 4), str('{"wss://chat.delt.io/ws":55}')));
        ticks[0]!();
        const deltaOnly = rows();
        msg([0xc9].concat(str('v1'), str('Vn'), str(''), str(''), [1], le(-4000, 4), le(3000, 4), le(3900, 4), str('{"wss://chat.delt.io/ws":55,"agile":141}')));
        ticks[0]!();
        const both = rows();
        ctx['ogarioWS'] = { getRelayState: () => ({ mode: 'alt', roomRev: 0, deltaID: 12, agileID: 34 }) };
        ticks[0]!();
        const ourOg = String((AT._test.state as unknown as { last: Record<string, unknown> }).last['og']);
        delete ctx['ogarioWS'];
        AT._test.state.members.delete('v1');
        app.teamPlayers.length = 0;
        ticks[0]!();
        check('AgarTool failover: a teammate keyed by its Agile id whose ogIds name only its Delta id was a second row (reproduced); with both relay ids in its ogIds it is one row; ours carry both',
            deltaOnly === '141,at:v1' && both === '141' && ourOg === '{"wss://chat.delt.io/ws":12,"agile":34}', JSON.stringify({ deltaOnly, both, ourOg }));
    }
    /* #255 R04 (review 7707671366): a name and a place are no identity (the real team-frames.js twinOf); relay ids
     * are compared within their own relay (agartool.js: our echo, a teammate on the relay too) */
    {
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'team-frames.js'), 'utf8'), ctx);
        type TRow = { id: number | string; nick: string; alive: boolean; positionInitialized: boolean; x: number; y: number };
        type TVoter = { nick: string; x: number; y: number; mass: number; alive: boolean; hasPos: boolean };
        const TF = ctx['LMTeamFrames'] as { twinOf(p: TVoter, list: TRow[], skip: string[], now: number): TRow | null };
        const relay: TRow = { id: 42, nick: 'Twin', alive: true, positionInitialized: true, x: 1000, y: 1000 };
        const v = (x: number, y: number, pos = true): TVoter => ({ nick: 'Twin', x, y, mass: 100, alive: true, hasPos: pos });
        const id = (r: TRow | null): string => (r ? String(r.id) : '-');
        let T = 1e9;
        const at = (p: TVoter, list: TRow[] = [relay], skip: string[] = ['at:', 'ovh:']): string => { T += 2000; return id(TF.twinOf(p, list, skip, T)); };
        const unknown = at(v(0, 0, false)), apart = at(v(1500, 1500)), near = at(v(1200, 1100)), same = at(v(1000, 1000)), mirrored = at(v(-1000, -1000));
        const unplacedRow = at(v(1000, 1000), [{ ...relay, alive: false }]);
        /* two AgarTool players of that name at that place (two ids): one is the copy, the other his own row; once
         * the first one is gone (no renewal for 1.5 s) the other may be */
        const A = v(1000, 1000), B = v(1000, 1000), C = v(1000, 1000);
        T += 2000;
        const a1 = id(TF.twinOf(A, [relay], ['at:', 'ovh:'], T)), b1 = id(TF.twinOf(B, [relay], ['at:', 'ovh:'], T + 10));
        const a2 = id(TF.twinOf(A, [relay], ['at:', 'ovh:'], T + 500)), c1 = id(TF.twinOf(C, [relay], ['ovh:'], T + 510));
        const b2 = id(TF.twinOf(B, [relay], ['at:', 'ovh:'], T + 2100));
        const tf = { unknown, apart, near, same, mirrored, unplacedRow, a1, b1, a2, c1, b2 };
        check('#255 R04 team-frames twinOf: one name is the same player only by a close place (any mirror, 600): not with no place (either side) and not 707 away (both gave relay id 42); near, at the same and the mirrored place it is; a second player of that name and network (another id) is his own row while the first one is the copy, another network\'s player may be the copy too, and once the first is gone the second may be',
            unknown === '-' && apart === '-' && near === '42' && same === '42' && mirrored === '42' && unplacedRow === '-' &&
            a1 === '42' && b1 === '-' && a2 === '42' && c1 === '42' && b2 === '42', JSON.stringify(tf));

        /* the ids: our list is keyed by Agile ids (application.playerID 34 is our Agile id; Delta's is 12) */
        vm.runInContext('LMTeamFrames = null', ctx);
        type NRow = { id: string | number; nick: string; alive: boolean; x: number; y: number; mass: number; positionInitialized?: boolean };
        const app = ctx['application'] as { teamPlayers: NRow[]; playerID?: number };
        app.teamPlayers.length = 0;
        app.teamPlayers.push({ id: 55, nick: 'Carl', alive: true, x: 0, y: 0, mass: 100, positionInitialized: true });
        app.playerID = 34;
        ctx['ogarioWS'] = { getRelayState: () => ({ mode: 'alt', roomRev: 0, deltaID: 12, agileID: 34 }) };
        /* n1: his Delta id is 34 (our Agile id): not our echo; n2: our ids: our echo; n3: his Delta id 55 is Carl's
         * Agile id: not Carl, a row of his own; n4: his Agile id 55: Carl's copy */
        msg([0xc9].concat(str('n1'), str('Bob'), str(''), str(''), [1], le(2000, 4), le(2000, 4), le(300, 4), str('{"wss://chat.delt.io/ws":34,"agile":99}')));
        msg([0xc9].concat(str('n2'), str('Me2'), str(''), str(''), [1], le(2500, 4), le(2500, 4), le(300, 4), str('{"wss://chat.delt.io/ws":12,"agile":34}')));
        msg([0xc9].concat(str('n3'), str('Dan'), str(''), str(''), [1], le(3000, 4), le(-3000, 4), le(300, 4), str('{"wss://chat.delt.io/ws":55,"agile":77}')));
        msg([0xc9].concat(str('n4'), str('Eve'), str(''), str(''), [1], le(-3000, 4), le(3000, 4), le(300, 4), str('{"wss://chat.delt.io/ws":66,"agile":55}')));
        ticks[0]!();
        const memIds = Array.from(AT._test.state.members.keys()).filter((k) => /^n\d$/.test(k)).sort().join();
        const shown = app.teamPlayers.map((p) => String(p.id)).filter((s) => /^(55|at:n\d)$/.test(s)).sort().join();
        for (const k of ['n1', 'n2', 'n3', 'n4']) AT._test.state.members.delete(k);
        app.teamPlayers.length = 0;
        delete ctx['ogarioWS'];
        delete app.playerID;
        ticks[0]!();
        check('#255 R04 AgarTool ids by relay: a player whose Delta id equals our Agile id is no echo of ours (it was dropped for good), ours by our ids is; a player whose Delta id equals a teammate\'s Agile id is no copy of that teammate (it was hidden), one whose Agile id is that teammate\'s is',
            memIds === 'n1,n3,n4' && shown === '55,at:n1,at:n3', JSON.stringify({ memIds, shown }));
    }
    /* #255 review 7721706832: R30 the list's route is the relay wrapper's (our two ids may be equal); R35 a selected player
     * whose ids now name a relay row keeps the selection there; R32 a place whose send failed is no echo evidence; R33 a
     * living P3 keeps us alive on AgarTool while P1 and the focused P2 are dead (the relay's own choice of our player) */
    {
        vm.runInContext('LMTeamFrames = null', ctx);
        type NRow = { id: string | number; nick: string; alive: boolean; x: number; y: number; mass: number; positionInitialized?: boolean };
        const app = ctx['application'] as Record<string, unknown> & { teamPlayers: NRow[]; playerID?: number };
        app.teamPlayers.length = 0;
        app.teamPlayers.push({ id: 99, nick: 'Row99', alive: true, x: 0, y: 0, mass: 100, positionInitialized: true });
        app.playerID = 42;
        ctx['ogarioWS'] = { getRelayState: () => ({ mode: 'alt', roomRev: 0, deltaID: 42, agileID: 42 }) };
        msg([0xc9].concat(str('r30'), str('Zed'), str(''), str(''), [1], le(1000, 4), le(1000, 4), le(300, 4), str('{"wss://chat.delt.io/ws":99,"agile":77}')));
        ticks[0]!();
        const r30 = app.teamPlayers.map((p) => String(p.id)).filter((s) => s === '99' || s === 'at:r30').sort().join();
        /* R35: he is selected; his ids now name the relay row 99 (Agile 99): the selection moves there, it does not end */
        const moved: unknown[] = [];
        app['targetID'] = 'at:r30';
        app['setTarget'] = (id: unknown) => { moved.push(id); app['targetID'] = id; };
        app['_lmTargetLeft'] = () => { moved.push('left'); app['targetID'] = 0; };
        app['setTargetStatus'] = () => { };
        msg([0xc9].concat(str('r30'), str('Zed'), str(''), str(''), [1], le(1000, 4), le(1000, 4), le(300, 4), str('{"wss://chat.delt.io/ws":5,"agile":99}')));
        ticks[0]!();
        const r35 = moved.join();
        AT._test.state.members.delete('r30');
        /* R30 mixed roster: Delta carries the list and shows an Agile-only teammate by his Agile id 77; an AgarTool member
         * with Agile 77 and no Delta id is that row (the wrapper verifies it), one with Agile 88 that the wrapper does not
         * verify keeps his own row although a row 88 exists */
        for (const k of ['targetID', 'setTarget', '_lmTargetLeft', 'setTargetStatus']) delete app[k];
        app.teamPlayers.length = 0;
        app.teamPlayers.push({ id: 77, nick: 'Ag77', alive: true, x: 0, y: 0, mass: 100, positionInitialized: true });
        app.teamPlayers.push({ id: 88, nick: 'D88', alive: true, x: 0, y: 0, mass: 100, positionInitialized: true });
        ctx['ogarioWS'] = { getRelayState: () => ({ mode: 'primary', roomRev: 0, deltaID: 42, agileID: 43 }), agileTeamPid: (pid: number) => (pid === 77 ? 77 : 0) };
        msg([0xc9].concat(str('m77'), str('Ag77'), str(''), str(''), [1], le(1000, 4), le(1000, 4), le(300, 4), str('{"agile":77}')));
        msg([0xc9].concat(str('m88'), str('Other'), str(''), str(''), [1], le(1000, 4), le(1000, 4), le(300, 4), str('{"agile":88}')));
        ticks[0]!();
        const mixed = app.teamPlayers.map((p) => String(p.id)).filter((s) => ['77', '88', 'at:m77', 'at:m88'].indexOf(s) >= 0).sort().join();
        AT._test.state.members.delete('m77');
        AT._test.state.members.delete('m88');
        app.teamPlayers.length = 0;
        for (const k of ['targetID', 'setTarget', '_lmTargetLeft', 'setTargetStatus']) delete app[k];
        delete ctx['ogarioWS'];
        delete app.playerID;
        app.teamPlayers.length = 0;
        /* R32 and R33 with the frames' own-place notes recorded */
        const notes: string[] = [];
        ctx['LMTeamFrames'] = {
            forget() { }, reset() { }, isOwn: () => false, twinOf: () => null, verified: () => true, calibrate: () => false, updateFrame() { },
            toLocal: (_p: unknown, x: number, y: number, out: number[]) => { out[0] = x; out[1] = y; return out; },
            fromLocal: (_n: string, x: number, y: number, out: number[]) => { out[0] = x; out[1] = y; return out; },
            noteOwn: (_n: string, _k: string, x: number, y: number) => { notes.push(x + ',' + y); }
        };
        game.play = true;
        app['getPlayerX'] = () => 500; app['getPlayerY'] = () => 600;
        throwOn = 0xa1;
        ticks[0]!();
        throwOn = -1;
        const failedNoted = notes.indexOf('500,600') >= 0;
        ticks[0]!();
        const sentNoted = notes.indexOf('500,600') >= 0;
        game.play = false;
        app['_lmTeamLivePoint'] = () => ({ x: 700, y: 800, mass: 400, slot: 3 });
        ticks[0]!();
        const last = (AT._test.state as unknown as { last: Record<string, unknown> }).last;
        const r33 = last['alive'] + '/' + last['mass'] + '/' + last['x'];
        game.play = true;
        delete app['_lmTeamLivePoint'];
        app['getPlayerX'] = () => 10; app['getPlayerY'] = () => 20;
        delete ctx['LMTeamFrames'];
        check('#255 R30 / R35 / R32 / R33 AgarTool (review 7721706832): with our Delta and Agile ids equal, the wrapper\'s route (Agile) decides: a member whose Delta id is a row\'s Agile id is no copy of it (it was hidden); a selected member whose Agile id comes to name a relay row keeps the selection on that row (it ended as "left"); a place whose send failed is not noted as ours (it was), a sent one is; a living P3 keeps us alive with its mass while P1 and the focused P2 are dead (we were sent dead)',
            r30 === '99,at:r30' && r35 === '99' && !failedNoted && sentNoted && r33 === 'true/400/700', JSON.stringify({ r30, r35, failedNoted, sentNoted, notes, r33 }));
        check('#255 R30 mixed roster AgarTool: with Delta carrying the list, a member with only an Agile id is the Agile-only row the relay wrapper verifies for it (he had a second row "at:"), and one the wrapper does not verify keeps his own row',
            mixed === '77,88,at:m88', JSON.stringify({ mixed }));
    }
    /* bhskinurl: an AgarTool player's skin (update flag 2) passes the team relay's test (the real checkSkinURL and
     * _lmTeamSkinUrl): a data: URL of any type and a word ("doge" -> https://doge) were taken as its skin and
     * written under its nick, in place of the good one; now they keep the last good skin */
    type AtTeamMate = { id: string; skinURL: string };
    const appT = ctx['application'] as { teamPlayers: AtTeamMate[]; [k: string]: unknown };
    const cachedAt: string[] = [];
    ctx['_lmBlankSkins'] = {};
    ctx['minimapCell'] = function (this: AtTeamMate & { nick: string }, id: string, nick: string, _skinID: string, skinURL: string) { this.id = id; this.nick = nick; this.skinURL = skinURL; };
    (ctx['minimapCell'] as { prototype: object }).prototype = { setColor() { }, setPosition() { } };
    vm.runInContext('application.checkSkinURL = ({' + mainAst.members('checkSkinURL') + '}).checkSkinURL;\n' +
        'application._lmTeamSkinUrl = ({' + mainAst.members('_lmTeamSkinUrl') + '})._lmTeamSkinUrl;', ctx);
    appT['checkPlayerID'] = (id: string): number | null => { const i = appT.teamPlayers.findIndex((p) => p.id === id); return i < 0 ? null : i; };
    appT['cacheCustomSkin'] = (nick: string, _color: string, url: string): void => { cachedAt.push(nick + '=' + url); };
    const syncTeam = (AT._test as unknown as { syncTeam(): void }).syncTeam;
    const goodAt = 'https://i.imgur.com/goodSkin.png';
    const shownAt: string[] = [];
    for (const skin of [goodAt, 'data:text/html,<b>x</b>', 'doge', 'https://%corrupt']) {
        msg([0xc8].concat(le(1, 2), str('p'), [2], str(skin)));
        syncTeam();
        const tp = appT.teamPlayers.find((p) => p.id === 'at:p');
        shownAt.push(tp ? tp.skinURL : '?');
    }
    check('bhskinurl AgarTool: a skin that is no loadable skin URL (data:, a word, a malformed host) keeps the player\'s last good skin and its nick entry',
        shownAt.every((s) => s === goodAt) && cachedAt.length === 1 && cachedAt[0] === 'Original=' + goodAt, JSON.stringify({ shownAt, cachedAt }));
    /* AgarTool skins: the agar.io skin name (player field, update flag 4) was read and dropped; it is now the row's game
     * skin (_lmGameSkin, the relay's flag 16 path to customSkinKey), a value that is no skin name keeps the last good one.
     * An emptied skin URL kept the old picture; it now clears the row's skinURL and the nick entries agartool.js set (a
     * foreign entry stays). A player on the relay too: the relay row takes AgarTool's skin only while it has none */
    {
        type SRow = { id: string | number; nick: string; skinURL: string; _lmGameSkin?: string };
        const rowsS = appT.teamPlayers as unknown as SRow[];
        const rowP = (): SRow | undefined => rowsS.find((p) => p.id === 'at:p');
        const map: Record<string, string> = { 'Original': goodAt, 'Original#000000': goodAt, 'Other': goodAt };
        appT['customSkinsMap'] = map;
        appT['vanillaSkinKeys'] = {};
        appT['_lmSkinKeys'] = (n: string, c: string, h: string) => ({ cn: n, n0: n + '#000000', c0: n + '#000000', hx: h, nh: n + h, ch: n + h, col: c, nc: n + c });
        const names: string[] = [];
        for (const nm of ['%doge', 'https://i.imgur.com/x.png', 'a b', '']) {
            msg([0xc8].concat(le(1, 2), str('p'), [4], str(nm)));
            syncTeam();
            names.push(String(rowP() && rowP()!._lmGameSkin));
        }
        msg([0xc9].concat(str('jn'), str('Joiner'), str(''), str('skin_custom_ab1'), [0], le(0, 4), le(0, 4), le(0, 4), str('{}')));
        syncTeam();
        const joinGame = (rowsS.find((p) => p.id === 'at:jn') || { _lmGameSkin: '?' })._lmGameSkin;
        AT._test.state.members.delete('jn');
        msg([0xc8].concat(le(1, 2), str('p'), [2], str('')));
        syncTeam();
        const cleared = rowP() ? rowP()!.skinURL : '?';
        const mapLeft = Object.keys(map).sort().join();
        msg([0xc8].concat(le(1, 2), str('p'), [2], str(goodAt)));
        syncTeam();
        const restored = rowP() ? rowP()!.skinURL : '?';
        /* relay rows 141 (no skin) and 142 (its own skin); AgarTool copies q (of 141) and r (of 142) */
        const atSkin2 = 'https://i.imgur.com/atSkin2.png', relayOwn = 'https://i.imgur.com/relayOwn.png';
        rowsS.push({ id: 141, nick: 'Rel', skinURL: '', _lmGameSkin: '' }, { id: 142, nick: 'Rel2', skinURL: relayOwn, _lmGameSkin: '%own' });
        msg([0xc9].concat(str('q'), str('Rel'), str(atSkin2), str('%cat'), [0], le(0, 4), le(0, 4), le(0, 4), str('{"wss://chat.delt.io/ws":141}')));
        msg([0xc9].concat(str('r'), str('Rel2'), str(atSkin2), str('%cat'), [0], le(0, 4), le(0, 4), le(0, 4), str('{"wss://chat.delt.io/ws":142}')));
        syncTeam();
        const r141 = rowsS.find((p) => p.id === 141)!, r142 = rowsS.find((p) => p.id === 142)!;
        const given = r141.skinURL + '|' + r141._lmGameSkin, kept = r142.skinURL + '|' + r142._lmGameSkin;
        const copyRows = rowsS.filter((p) => p.id === 'at:q' || p.id === 'at:r').length;
        msg([0xc8].concat(le(1, 2), str('q'), [6], str(''), str('')));
        syncTeam();
        const relayCleared = r141.skinURL + '|' + r141._lmGameSkin;
        AT._test.state.members.delete('q');
        AT._test.state.members.delete('r');
        for (let i = rowsS.length - 1; i >= 0; i--) if (typeof rowsS[i]!.id === 'number') rowsS.splice(i, 1);
        syncTeam();
        for (const k of ['customSkinsMap', 'vanillaSkinKeys', '_lmSkinKeys']) delete appT[k];
        check('AgarTool skins: an official skin name is the row\'s game skin (a URL or a name with a space keeps the last good one, empty clears it; a joining player\'s too); an emptied skin URL clears the row and the nick entries agartool.js set (another stays); a relay row without a skin takes AgarTool\'s, one with its own keeps it, and AgarTool\'s clear empties only what it gave',
            names.join() === '%doge,%doge,%doge,' && joinGame === 'skin_custom_ab1' && cleared === '' && mapLeft === 'Other' && restored === goodAt &&
            given === atSkin2 + '|%cat' && kept === relayOwn + '|%own' && copyRows === 0 && relayCleared === '|',
            JSON.stringify({ names, joinGame, cleared, mapLeft, restored, given, kept, copyRows, relayCleared }));
    }
    /* owner 2026-12-14: the selected AgarTool player leaving the team list (here the room change below) clears the
     * Team Target at once (setTargetStatus(0), as readPlayerRemove), not at the next team tick */
    const tgCleared: unknown[] = [];
    appT['targetID'] = 'at:p';
    appT['setTargetStatus'] = (n: number): void => { tgCleared.push([n, appT.teamPlayers.some((p) => p.id === 'at:p')]); appT['targetID'] = 0; };
    /* #146 RA-13-01: desired vs committed room ownership quarantines obsolete roster and blocks state/chat/updates */
    throwOn = 0xa3;
    const beforeSwitchSent = sent.length;
    (ctx['legendmod'] as { ws: string }).ws = 'wss://live-arena-xyz.agar.io:443';
    game.playerMass = 250;
    ticks[0]!();
    const quarantinedMembers = AT._test.state.members.size;
    msg([0xc9].concat(str('late'), str('LatePlayer'), str(''), str(''), [1], le(9, 4), le(9, 4), le(50, 4), str('{}')));
    const lateBlocked = AT._test.state.members.size === 0;
    const staleStateBlocked = sent.slice(beforeSwitchSent).every((p) => p[0] !== 0xa1);
    const staleChatBlocked = !AT.sendChat('wrong room', false);
    throwOn = -1;
    ticks[0]!();
    const afterRejoin = AT.status();
    const rejoinedSentState = sent.slice(beforeSwitchSent).some((p) => p[0] === 0x9d) && sent.slice(beforeSwitchSent).some((p) => p[0] === 0xa1);
    check('#146 RA-13-01 AgarTool: room mismatch quarantines obsolete roster, drops stale updates/state/chat until leave+join succeeds',
        quarantinedMembers === 0 && lateBlocked && staleStateBlocked && staleChatBlocked && afterRejoin.room === 'team @ xyz' && rejoinedSentState,
        JSON.stringify({ quarantinedMembers, lateBlocked, staleStateBlocked, staleChatBlocked, afterRejoin, rejoinedSentState }));
    check('AgarTool: the selected player gone from the team list clears the Team Target at once (the entry already removed)',
        JSON.stringify(tgCleared) === '[[0,false]]' && appT['targetID'] === 0 && !appT.teamPlayers.some((p) => p.id === 'at:p'), JSON.stringify(tgCleared));

    /* #309 the one owner of "the selected teammate left" (app-targeting _lmTargetLeft(id)): another id leaves the selection
     * alone, the selected id clears it (status 0, left flag, HUD sync); agartool, ovh and readPlayerRemove all call it */
    {
        const tgOwner = sourceAst.symbols(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'app', 'app-targeting.js'), 'utf8'), 'app-targeting.js').symbol('_lmTargetLeft');
        const owner = (new Function('return ({' + tgOwner + '})'))()._lmTargetLeft as (this: Record<string, unknown>, id?: unknown) => boolean;
        const calls: string[] = [];
        const o: Record<string, unknown> = { targetID: 'at:p', setTargetStatus: (n: number) => { calls.push('s' + n); o['targetID'] = 0; }, _lmTargetHudSync: () => { calls.push('hud'); } };
        const other = owner.call(o, 'at:q');
        const gone = owner.call(o, 'at:p');
        check('#309 _lmTargetLeft(id): only the selected teammate leaving clears the selection',
            other === false && gone === true && o['_lmTgLeft'] === true && calls.join() === 's0,hud', calls.join());
    }

    /* #146 / #184 LM-MED-AT-READY AgarTool: wedged CONNECTING or open-without-0x9b sockets time out cleanly and schedule retry */
    {
        const timeouts: Array<{ fn: () => void; ms: number }> = [];
        const rSocks: Array<{ readyState: number; closed: number; onopen: (() => void) | null; onmessage: ((e: { data: ArrayBuffer }) => void) | null; onclose: (() => void) | null; onerror: (() => void) | null }> = [];
        class WedgedWs {
            readyState = 0; binaryType = ''; closed = 0;
            onopen: (() => void) | null = null; onmessage: ((e: { data: ArrayBuffer }) => void) | null = null; onclose: (() => void) | null = null; onerror: (() => void) | null = null;
            constructor() { rSocks.push(this); }
            send() { }
            close() { this.closed++; this.readyState = 3; }
        }
        let nextT = 1;
        const rCtx: Record<string, unknown> = {
            TextEncoder, TextDecoder, ArrayBuffer, Uint8Array, DataView, RangeError, Object, Math, JSON, Date, Number, String, Array, Map, console,
            setTimeout: (fn: () => void, ms: number) => { timeouts.push({ fn, ms }); return nextT++; },
            clearTimeout() { }, setInterval: () => 1, clearInterval() { },
            WebSocket: WedgedWs, legendmod:{ integrity: true, ws: 'wss://live-arena-rdy.agar.io:443' },
            ogario: { play: false, mapOffsetX: 0, mapOffsetY: 0, playerMass: 0 },
            application: { teamPlayers: [], getPlayerX: () => 0, getPlayerY: () => 0 },
            document: { getElementById: () => ({ value: 't' }) }
        };
        rCtx['window'] = rCtx;
        vm.createContext(rCtx);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'agartool.js'), 'utf8'), rCtx);
        const rAT = rCtx['LMAgarTool'] as { status(): { open: boolean; ready: boolean }; _test: { state: { ws: unknown }; onMessage(d: ArrayBuffer): void } };
        const connectingWatchdog = timeouts.shift()!;
        const s0 = rSocks[0]!;
        connectingWatchdog.fn();
        const connectingTimedOut = connectingWatchdog.ms === 10000 && s0.closed === 1 && !rAT._test.state.ws && timeouts.length >= 1;
        timeouts.shift()!.fn(); /* retry connects second socket */
        const s1 = rSocks[1]!;
        s1.readyState = 1;
        if (s1.onopen) s1.onopen();
        const openBeforeWatchdog = rAT.status().open === true && rAT.status().ready === false;
        const handshakeWatchdog = timeouts[timeouts.length - 1]!;
        handshakeWatchdog.fn();
        const handshakeTimedOut = handshakeWatchdog.ms === 10000 && s1.closed === 1 && rAT.status().open === false && rAT.status().ready === false && timeouts.length >= 2;
        timeouts.pop()!.fn(); /* third attempt receives 0x9b cleanly */
        const s2 = rSocks[2]!;
        s2.readyState = 1;
        if (s2.onopen) s2.onopen();
        rAT._test.onMessage(new Uint8Array([0x9b, 0x69, 0x64, 0x00]).buffer);
        const recovered = rAT.status().open === true && rAT.status().ready === true;
        check('#146 LM-MED-AT-READY AgarTool: stalled CONNECTING and open-without-0x9b sockets abort after 10s watchdog and recover via retry',
            connectingTimedOut && openBeforeWatchdog && handshakeTimedOut && recovered,
            JSON.stringify({ connectingTimedOut, openBeforeWatchdog, handshakeTimedOut, recovered, socks: rSocks.length }));
    }
}

{
    /* AgarTool team is always on, with no setting (owner 2026-12-14): on agar.io it joins, with or without a clan
     * tag (no tag: the server's untagged room, as AgarTool does); off agar.io there is no socket and no timer. The
     * page's signals (connectionReady, spawn, a change of the tag box) look again, deferred (the game's own work
     * never waits for it); an old saved switch is ignored. */
    const eSocks: Array<{ url: string; closed: number }> = [];
    class EWs { readyState = 0; binaryType = ''; closed = 0; url = ''; onopen = null; onmessage = null; onclose = null; onerror = null; constructor(url: string) { this.url = url; eSocks.push(this); } send() { } close() { this.closed++; } }
    const later: Array<() => void> = [];
    const listeners: Record<string, Array<(d?: unknown) => void>> = {};
    const docListeners: Array<(e: { target: { id: string } }) => void> = [];
    let intervals = 0, cleared = 0;
    const box = { value: '' };
    const eCtx: Record<string, unknown> = {
        TextEncoder, TextDecoder, ArrayBuffer, Uint8Array, DataView, RangeError, Object, Math, JSON, Date, Number, String, Array, Map, console,
        /* only the deferred looks (0 ms) are kept: the 10 s ready watchdog and the retries are not this check's */
        setTimeout: (fn: () => void, ms?: number) => { if (!ms) later.push(fn); return 1; }, clearTimeout() { },
        setInterval: () => { intervals++; return 7; }, clearInterval: () => { cleared++; },
        WebSocket: EWs, defaultmapsettings: { agarToolTeam: false }, legendmod: { integrity: false, ws: 'wss://eu.expanding.land:443' },
        ogario: { play: false }, application: { teamPlayers: [] },
        LMEvents: { on: (n: string, f: (d?: unknown) => void) => { (listeners[n] = listeners[n] || []).push(f); } },
        document: { getElementById: (id: string) => (id === 'clantag' ? box : null), addEventListener: (n: string, f: (e: { target: { id: string } }) => void) => { if (n === 'change') docListeners.push(f); } }
    };
    eCtx['window'] = eCtx;
    vm.createContext(eCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'agartool.js'), 'utf8'), eCtx);
    const eAT = eCtx['LMAgarTool'] as { status(): { on: boolean } };
    const flush = () => { while (later.length) later.shift()!(); };
    const offAtLoad = eSocks.length === 0 && intervals === 0 && !eAT.status().on;
    const hooked = !!(listeners['connectionReady'] && listeners['spawn'] && docListeners.length === 1);
    docListeners[0]!({ target: { id: 'nick' } });
    const otherBoxIgnored = later.length === 0;
    /* agar.io with no tag: joins (the untagged room), deferred */
    Object.assign(eCtx['legendmod'] as object, { integrity: true, ws: 'wss://live-arena-elg.agar.io:443' });
    for (const f of listeners['connectionReady'] || []) f({});
    const deferred = eSocks.length === 0 && later.length === 1;
    flush();
    const agarNoTag = eSocks.length === 1 && eSocks[0]!.url === 'wss://minimap.agartool.io:443' && intervals === 1 && eAT.status().on;
    /* a tag typed later keeps the same socket */
    box.value = 'CLAN';
    docListeners[0]!({ target: { id: 'clantag' } });
    flush();
    const tagged = eSocks.length === 1 && eSocks[0]!.closed === 0 && intervals === 1 && eAT.status().on;
    Object.assign(eCtx['legendmod'] as object, { integrity: false, ws: 'wss://eu.expanding.land:443' });
    for (const f of listeners['connectionReady'] || []) f({});
    flush();
    const offAgar = eSocks[0]!.closed === 1 && cleared === 1 && !eAT.status().on;
    for (const f of listeners['spawn'] || []) f({});
    flush();
    const staysOff = eSocks.length === 1 && intervals === 1;
    check('AgarTool always on: off agar.io -> no socket or timer; agar.io with no tag -> joins (deferred); a tag later keeps the socket; leaving agar.io -> socket and timer end; an old saved agarToolTeam changes nothing',
        offAtLoad && hooked && otherBoxIgnored && deferred && agarNoTag && tagged && offAgar && staysOff,
        JSON.stringify({ offAtLoad, hooked, otherBoxIgnored, deferred, agarNoTag, tagged, offAgar, staysOff, socks: eSocks.length, intervals, cleared }));
}

{
    /* Expanding Land team chat (opcode 202): the server does not send your line back, so the local copy
     * is shown with the type you sent: a command (102) as a command (commandHistory, no chat bubble) */
    const b = boot();
    const sent: DataView[] = [];
    Object.assign(b.ctx, { ogarcopythelb: { nick: 'Me' }, _lmElTeamChat: () => true });
    Object.assign(b.ctx.legendmod, { isSocketOpen: () => true, socket: {}, createView: (n: number) => new DataView(new ArrayBuffer(n)), sendMessage: (v: DataView) => sent.push(v) });
    b.app.lmLegendChatTooSoon = () => false;
    vm.runInContext('application.sendChatMessage = function ' + scm.replace(/^sendChatMessage/, '') + ';', b.ctx);
    b.app.sendChatMessage(102, 'Feed me!');
    check('EL team chat 202: your command is sent as type 102 and shown as a command', sent.length === 1 && sent[0].getUint8(0) === 202 && sent[0].getUint8(1) === 102 &&
        b.app.commandHistory.length === 1 && b.app.chatHistory.length === 0 && (b.box[0] || '').indexOf('command-text') !== -1, b.box.join(' | '));
    b.app.lastMessageSentTime = 0;
    b.app.sendChatMessage(101, 'hello team');
    check('EL team chat 202: your chat line is shown as chat', sent.length === 2 && sent[1].getUint8(1) === 101 && b.app.chatHistory.length === 1 && msgText(b.box[1] || '') === 'hello team', b.box.join(' | '));
}

{
    /* EN-4: one Up/Down recall of the chat box (gui-context-chat.js over app._lmSentHist, which the real
     * enterChatMessage fills with each line it sent). private-rooms.js had a second one (a window keydown
     * capture listener with its own list) on the same key: Up while editing replaced the typed text and
     * the two lists drifted apart. Run on an Expanding Land private room connection. */
    const recalls = (src.match(/(?:'#message'|id !== 'message')[\s\S]{0,600}?(?:keyCode|k) === 38/g) || []).length;
    check('EN-4: the rebuilt source has one Up/Down recall of the chat box', recalls === 1, recalls);
    const ecm = mainAst.members('enterChatMessage');
    const recall = mainAst.members('/$(document).on(\'keydown\')');
    const roomTail = mainAst.members('window._lmTrimChatToasts', 'window._lmRecentErrors');
    const box = { id: 'message', value: '', setSelectionRange() { } };
    const capture: Array<(ev: unknown) => void> = [];
    let delegated: ((this: unknown, ev: unknown) => void) | null = null;
    const jq = (sel: string) => {
        if (sel === '#message-box') return { is: () => true, hide() { }, show() { } };
        if (sel === '#message') return { val: (v?: unknown) => v === undefined ? box.value : (box.value = String(v)), blur() { }, focus() { } };
        if (sel === '#clantag') return { val: () => '' };
        return { on: (t: string, s: string, f: (this: unknown, ev: unknown) => void) => { if (t === 'keydown' && s === '#message') delegated = f; } };
    };
    const sent: unknown[] = [];
    const appObj: {
        lastMessageSentTime: number;
        lmLegendChatTooSoon: () => boolean;
        buildChat99View: (v: unknown) => unknown;
        sendChatMessage: () => boolean;
        enterChatMessage?: () => void;
        _lmSentHist?: string[];
    } = { lastMessageSentTime: 0, lmLegendChatTooSoon: () => false, buildChat99View: (v) => v, sendChatMessage: () => false };
    const eCtxObj: Record<string, unknown> = {
        console, Date, Math, JSON, String, Array, Object, $: jq, document: {}, toastr: { warning() { } }, _lmG1tag: (_a: unknown, b: unknown) => b, _lmElTeamChat: () => false,
        LM: { integrity: false, serverType: 'expandingland', isLegendWorld: true, ws: 'wss://api.legendmod.ml/el-room/ABCDEF?t=x' },
        legendmod: { sendMessage: (v: unknown) => sent.push(v) },
        addEventListener: (t: string, f: (ev: unknown) => void) => { if (t === 'keydown') capture.push(f); },
        application: appObj
    };
    eCtxObj['window'] = eCtxObj;
    const ctx = vm.createContext(eCtxObj);
    vm.runInContext(sendTr + sendLineSrc + 'application.enterChatMessage = function ' + ecm.replace(/^enterChatMessage/, '') + ';\n' + recall + '\n' + roomTail, ctx);
    const key = (kc: number) => {
        const ev = { keyCode: kc, target: box, preventDefault() { } };
        capture.forEach((f) => f(ev));
        if (delegated) delegated.call(box, ev);
    };
    /* each line outside the previous one's 500 ms window (a chat 99 line starts it too) */
    ['a', 'b', 'c'].forEach((m) => { appObj.lastMessageSentTime = 0; box.value = m; key(13); appObj.enterChatMessage!(); });
    check('EN-4: lines sent in a private room are kept for Up/Down (sent as opcode 99), the box is cleared',
        sent.join() === 'a,b,c' && JSON.stringify(appObj._lmSentHist) === '["a","b","c"]' && box.value === '', JSON.stringify([sent, appObj._lmSentHist, box.value]));
    check('EN-4: the code after the room window adds no keydown listener of its own for the chat box', capture.length === 0, capture.length);
    key(38);
    const up1 = box.value;
    key(38);
    check('EN-4: Up in the empty chat box recalls the newest line, Up again the one before', up1 === 'c' && box.value === 'b', up1 + ' ' + box.value);
    box.value = 'hello there';
    key(38);
    const typed = box.value;
    key(40); key(40); key(40);
    check('EN-4: Up / Down while editing your own text leave the typed text as it is', typed === 'hello there' && box.value === 'hello there', JSON.stringify([typed, box.value]));
    box.value = '';
    key(38);
    check('EN-4: after a recalled line was not sent, Up in the empty box recalls the newest line again', box.value === 'c', box.value);
}

{
    /* the sent lines are kept across reloads: _lmSentHistory reads localStorage lmChatSentHist once (only
     * non-empty strings, the newest 100), _lmSentHistSave writes the list back */
    const store: Record<string, string> = { lmChatSentHist: JSON.stringify(['old1', 2, '', 'old2']) };
    const lmUtil = testHelpers.realLmUtil({ getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } });
    const hctx = vm.createContext({ window: { lmUtil }, JSON, Array });
    const happ = vm.runInContext('({ ' + mainAst.members('_lmSentHistory') + ',\n' + mainAst.members('_lmSentHistSave') + ' })', hctx) as {
        _lmSentHistory(): string[]; _lmSentHistSave(): void; _lmSentHist?: string[];
    };
    const h1 = happ._lmSentHistory();
    check('chat history: the saved lines load once after a reload (strings only)', JSON.stringify(h1) === '["old1","old2"]' && happ._lmSentHistory() === h1, JSON.stringify(h1));
    h1.push('new');
    happ._lmSentHistSave();
    check('chat history: a sent line is saved for the next session', store['lmChatSentHist'] === '["old1","old2","new"]', store['lmChatSentHist']);
    store['lmChatSentHist'] = JSON.stringify(Array.from({ length: 150 }, (_v, i) => 'm' + i));
    delete happ._lmSentHist;
    const h2 = happ._lmSentHistory();
    check('chat history: at most the newest 100 lines are loaded', h2.length === 100 && h2[0] === 'm50' && h2[99] === 'm149', h2.length + ' ' + h2[0]);
}

{
    /* a click on a chat nick adds it to the chat box only within the box's 80 characters (maxlength): a
     * value set by script is not cut, so a long line got past the limit */
    const nickClick = mainAst.members('/$(document).on(\'click\',\'#chat-box .message-nick, #chat-box .command-nick\')');
    const box = { value: '', maxLength: 80 };
    let handler: ((this: unknown) => void) | null = null;
    let nickText = 'Bob';
    const jq = (sel: unknown) => {
        if (sel === '#message-box') return { length: 1, is: () => true };
        if (sel === '#message') return Object.assign([box], { length: 1, val: (v?: unknown) => v === undefined ? box.value : (box.value = String(v), { focus() { } }), focus() { } });
        if (sel === document) return { on: (_t: string, _s: string, f: (this: unknown) => void) => { handler = f; } };
        return { text: () => nickText };
    };
    const document = {};
    vm.runInContext(nickClick, vm.createContext({ $: jq, document, window: { getSelection: () => '' }, String }));
    box.value = 'hi';
    handler!.call({});
    const short = box.value;
    box.value = 'x'.repeat(76);
    nickText = 'Bobby:';
    handler!.call({});
    check('chat nick click: the nick is added to the chat box, and not past its 80 characters', short === 'hi Bob ' && box.value === 'x'.repeat(76), JSON.stringify([short, box.value.length]));
    /* a quick chat row's name follows its command text (the "lost its key" notice, the settings history) */
    const hkSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'hotkeysCommand.js'), 'utf8');
    const hctx = vm.createContext({ window: {}, chatCommand: { comm1: 'Hello' }, textLanguage: {}, keyBlind: {}, hotkeys: {}, hotkeysCommand: {}, lmT: (k: string) => k });
    vm.runInContext(hkSrc, hctx);
    vm.runInContext('chatCommand = { comm1: "Split now" };', hctx);
    const lbl = vm.runInContext('hotkeysCommand["hk-comm1"].label', hctx) as unknown;
    check('quick chat row: its name is its command text now, not the text when the file loaded', lbl === 'Split now', String(lbl));
}

/* ── #60, #61, #62, #66: sendChatMessage failed send, sendCommand rate limit/cooldown,
 * serverChatUserId bounded cache with muted preservation, unmuteChatUser shared nickname ── */
{
    const realTooSoon = fnFrom(src, '        lmLegendChatTooSoon() {').trim();
    const realB99 = fnFrom(src, '        buildChat99View(text) {').trim();
    const mPrepare = mainAst.members('/application/prepareCommand');
    const mCmd = mainAst.members('sendCommand');
    const mAdd = mainAst.members('addChatUser');
    const mSrvId = mainAst.members('serverChatUserId');
    const mGetNick = mainAst.members('getChatUserNick');
    const mMute = mainAst.members('muteChatUser');
    const mUnmute = mainAst.members('unmuteChatUser');
    const mIsMuted = mainAst.members('isChatUserMuted');

    // #60: EL team-chat sendMessage returning false must abort before cooldown/echo/display and return false
    {
        const b = boot();
        let allowSend = false;
        const sent: DataView[] = [];
        Object.assign(b.ctx, { ogarcopythelb: { nick: 'Me' }, _lmElTeamChat: () => true });
        Object.assign(b.ctx.legendmod, {
            isSocketOpen: () => true,
            socket: {},
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendMessage: (v: DataView) => { if (!allowSend) return false; sent.push(v); return true; }
        });
        vm.runInContext('application.lmLegendChatTooSoon = function ' + realTooSoon.replace(/^lmLegendChatTooSoon/, '') + ';', b.ctx);
        vm.runInContext('application.sendChatMessage = function ' + scm.replace(/^sendChatMessage/, '') + ';', b.ctx);
        const rFail = b.app.sendChatMessage(101, 'team hi');
        const cleanAfterFail = rFail === false && !b.app._lmLegendChatLast && b.app.lastMessageSentTime === undefined &&
            (!b.app._lmElSentChat || b.app._lmElSentChat.length === 0) && b.box.length === 0 && b.app.chatHistory.length === 0;
        allowSend = true;
        const rOk = b.app.sendChatMessage(101, 'team hi');
        check('#60: failed team-chat sendMessage returns false with no cooldown, echo or local render; retry succeeds',
            cleanAfterFail && rOk === true && sent.length === 1 && b.app.chatHistory.length === 1 && !!b.app._lmElSentChat && b.app._lmElSentChat.length === 1);
    }

    // a translated line ("/de text") with no chat path returns false before translating (enterChatMessage keeps
    // the text and warns); it returned true and the line was lost after the translation
    {
        const b = boot();
        const relayOpen = [false];
        let translations = 0;
        Object.assign(b.ctx, { ogarcopythelb: { nick: 'Me' }, _lmElTeamChat: () => false });
        b.ctx.LM['i18n'] = {
            translateOutgoing: (_l: string, t: string) => { translations++; return { then: () => t }; },
            parseOutgoing: (t: string) => { const m = /^\/([a-z]{2})\s+(.+)$/i.exec(t); return m ? { lang: m[1], body: m[2] } : null; }
        };
        relaySocket(b.app, () => relayOpen[0]);
        vm.runInContext('application.sendChatMessage = function ' + scm.replace(/^sendChatMessage/, '') + ';', b.ctx);
        const rClosed = b.app.sendChatMessage(101, '/de hi');
        relayOpen[0] = true;
        const rOpen = b.app.sendChatMessage(101, '/de hi');
        check('a translated line with no chat path is not sent (false, not translated); with the relay open it is',
            rClosed === false && rOpen === true && translations === 1);
        /* the player joined another server while the line waited for its translation: the translated
         * line is sent nowhere (it went to the new server's team chat and relay), the player is told */
        let settle: (s: string) => void = () => { };
        b.ctx.LM['i18n'] = {
            translateOutgoing: () => ({ then: (f: (s: string) => void) => { settle = f; } }),
            parseOutgoing: (t: string) => { const m = /^\/([a-z]{2})\s+(.+)$/i.exec(t); return m ? { lang: m[1], body: m[2] } : null; }
        };
        b.ctx._lmG1tag = (_a, t) => t;
        const conn = b.ctx.legendmod as Record<string, unknown>;
        conn['_connectSeq'] = 7;
        const resent: string[] = [];
        const rMove = b.app.sendChatMessage(101, '/de bye');
        const realScm = b.app.sendChatMessage;
        b.app.sendChatMessage = (_t: number, m: string) => { resent.push(m); return true; };
        conn['_connectSeq'] = 8;
        const toasts0 = b.toasts.length;
        settle('tschuess');
        const movedNowhere = rMove === true && resent.length === 0 && b.toasts.length === toasts0 + 1;
        b.app.sendChatMessage = realScm;
        b.app.sendChatMessage(101, '/de bye');
        b.app.sendChatMessage = (_t: number, m: string) => { resent.push(m); return true; };
        settle('tschuess');
        check('a translated line whose connection changed while it waited is sent nowhere, with a warning; on the same connection it is sent',
            movedNowhere && resent.join() === 'tschuess', JSON.stringify({ rMove, resent, toasts: b.toasts.length - toasts0 }));
    }

    // the relay wrapper (standby-server) says it is open (readyState 1) while its socket reconnects and drops
    // chat then: a line was reported as sent (the typed text cleared) and lost; it is not sent until a socket of it opens
    {
        const b = boot();
        const relaySent: DataView[] = [];
        const inner = { readyState: 3 };
        Object.assign(b.ctx, { ogarcopythelb: { nick: 'Me' }, _lmElTeamChat: () => false });
        Object.defineProperty(b.app, 'socket', { configurable: true, value: { readyState: 1, OPEN: 1, isFake: true, sockets: [inner] } });
        b.app.isSocketOpen = () => true;
        b.app.createView = (n: number) => new DataView(new ArrayBuffer(n));
        b.app.sendBuffer = (v: DataView) => { relaySent.push(v); };
        b.app.lastMessageSentTime = 0;
        vm.runInContext('application.sendChatMessage = function ' + scm.replace(/^sendChatMessage/, '') + ';', b.ctx);
        const rDown = b.app.sendChatMessage(101, 'hi team');
        inner.readyState = 0;
        const rConnecting = b.app.sendChatMessage(101, 'hi team');
        inner.readyState = 1;
        const rUp = b.app.sendChatMessage(101, 'hi team');
        check('relay chat: not sent (false) while the relay wrapper\'s socket is closed or connecting; sent once it is open',
            rDown === false && rConnecting === false && rUp === true && relaySent.length === 1, JSON.stringify({ rDown, rConnecting, rUp, sent: relaySent.length }));
    }

    // #184 SOCK-07: legacy sendChatInvisibleData, encodeLMInvisibleData and decodeLMInvisibleData retired after Agile #182 migration;
    // genuine game chat (sendChatMessage) remains functional
    {
        const ppv7Src = fs.readFileSync(path.join(_root, 'LMexpress/engine/core/app/app-ppv7.js'), 'utf8');
        const tpSrc = fs.readFileSync(path.join(_root, 'LMexpress/engine/core/ui/team-panels.js'), 'utf8');
        const retiredOk = !/sendChatInvisibleData/.test(ppv7Src) && !/encodeLMInvisibleData|decodeLMInvisibleData/.test(tpSrc);
        check('#184 SOCK-07: obsolete sendChatInvisibleData and invisible encoders retired from app-ppv7 and team-panels',
            retiredOk, JSON.stringify({ retiredOk }));
    }

    // #61: sendCommand shares 500ms rate limit, works with relay absent + game open, updates EL 2s cooldown only on success, obeys tag
    {
        let fakeNow = 10000;
        const realDate = Date;
        const b = boot();
        b.ctx['Date'] = class extends realDate { static override now() { return fakeNow; } };
        const relayOpen = [false];
        let gameOk = true;
        const gameSent: DataView[] = [], relaySent: DataView[] = [];
        b.ctx.chatCommand = { comm1: 'Split @ %currentSector%', comm2: '' };
        b.ctx._tag = '';
        b.ctx._lmG1tag = (_a, t) => t;
        b.ctx.ogarcopythelb = { nick: 'Me', clanTag: '' };
        b.ctx._lmElTeamChat = () => false;
        b.ctx['TextEncoder'] = TextEncoder;
        b.ctx.LM = { integrity: false, serverType: 'expandingland', isLegendWorld: true, socket: {} };
        b.ctx.legendmod = {
            isSocketOpen: () => true,
            socket: b.ctx.LM['socket'],
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendMessage: (v: DataView) => { if (!gameOk) return false; gameSent.push(v); return true; }
        };
        relaySocket(b.app, () => relayOpen[0]);
        b.app.createView = (n: number) => new DataView(new ArrayBuffer(n));
        b.app.sendBuffer = (v: DataView) => relaySent.push(v);
        b.app.currentSector = 'B4';
        b.app.lastMessageSentTime = 0;
        vm.runInContext([
            'application.lmLegendChatTooSoon = function ' + realTooSoon.replace(/^lmLegendChatTooSoon/, ''),
            'application.buildChat99View = function ' + realB99.replace(/^buildChat99View/, ''),
            'application.sendChatMessage = function ' + scm.replace(/^sendChatMessage/, ''),
            'application.prepareCommand = function ' + mPrepare.replace(/^prepareCommand/, ''),
            'application.sendCommand = function ' + mCmd.replace(/^sendCommand/, '')
        ].join(';\n') + ';', b.ctx);

        const g1 = b.app.sendCommand(1); // game-only open
        fakeNow += 200; // within 500ms
        const g2 = b.app.sendCommand(1); // blocked by 500ms rate limit
        fakeNow += 1500; // within EL 2s cooldown (1700ms < 2100ms)
        const g3 = b.app.sendCommand(1); // blocked by EL 2s cooldown
        fakeNow += 1000; // past EL 2s cooldown -> test failed sendMessage
        gameOk = false;
        const gFail = b.app.sendCommand(1);
        const afterG1Len = gameSent.length;
        const noCooldownAfterFail = gFail === false && b.app._lmLegendChatLast === 10000 && (!b.app._lmElSentChat || b.app._lmElSentChat.length === 1);
        // Test dual delivery (both relay and game open) + tag blocks public op99
        fakeNow += 3000;
        relayOpen[0] = true; gameOk = true; (b.ctx.LM as { isLegendWorld: boolean }).isLegendWorld = false; b.app._lmLegendChatLast = 0;
        const dual1 = b.app.sendCommand(1);
        fakeNow += 200;
        const dualBlocked = b.app.sendCommand(1);
        fakeNow += 600;
        b.ctx._tag = 'TEAM';
        const tagged = b.app.sendCommand(1);
        check('#61: sendCommand enforces 500ms rate limit, EL 2s cooldown only on sent, dual delivery, and tag exclusion',
            g1 === true && g2 === false && g3 === false && afterG1Len === 1 && noCooldownAfterFail &&
            dual1 === true && dualBlocked === false && relaySent.length === 2 && gameSent.length === 2 && tagged === true,
            JSON.stringify({ g1, g2, g3, afterG1Len, noCooldownAfterFail, dual1, dualBlocked, relay: relaySent.length, game: gameSent.length, tagged }));

        /* bh17: a wall clock set back a minute after a line gave a negative time since it, which the 500 ms
         * window and Expanding Land's 2 s window counted as too soon: chat and command hotkeys were refused
         * until the clock caught up. Now a line goes out at once; the windows still hold after it. */
        b.ctx._tag = '';
        (b.ctx.LM as { isLegendWorld: boolean }).isLegendWorld = true;
        relayOpen[0] = false;
        fakeNow += 5000;
        const back0 = b.app.sendCommand(1);
        fakeNow -= 60000;
        const backTooSoon = b.app.lmLegendChatTooSoon();
        const back1 = b.app.sendCommand(1);
        fakeNow += 200;
        const backHeld = b.app.sendCommand(1);
        (b.ctx.LM as { isLegendWorld: boolean }).isLegendWorld = false;
        relayOpen[0] = true;
        fakeNow += 1000;
        const relay0 = b.app.sendChatMessage(101, 'hi');
        fakeNow -= 60000;
        const relay1 = b.app.sendChatMessage(101, 'hi again');
        check('bh17: a wall clock set back after a line does not block the next one (sendCommand, sendChatMessage, Expanding Land 2 s window); the 500 ms window still holds after it',
            back0 === true && backTooSoon === false && back1 === true && backHeld === false && relay0 === true && relay1 === true,
            JSON.stringify({ back0, backTooSoon, back1, backHeld, relay0, relay1 }));
    }

    // #141 item 13: a received team command that is a default command text of any language is shown in
    // the receiver's language (its sector kept); a customised command and plain chat stay as they came
    {
        const mLocal = mainAst.members('lmLocalCommand');
        const run = (lang: string, line: string, caseof: number): string => {
            const b = boot(lang);
            b.ctx.chatCommand = { comm1: 'x', comm3: 'y', comm7: 'z' };
            vm.runInContext('application.lmLocalCommand = function ' + mLocal.replace(/^lmLocalCommand/, '') + ';', b.ctx);
            b.app.displayChatMessage('12:00', caseof, 7, line);
            return b.box[b.box.length - 1] || '';
        };
        const plFromEn = run('pl', 'Bob: Feed me!', 102);
        const enFromPl = run('en', 'Ola: Pomocy na C2!', 102);
        const plSector = run('pl', 'Bob: Need backup at E5!', 102);
        const custom = run('pl', 'Bob: hold the left side', 102);
        const chat = run('pl', 'Bob: Feed me!', 101);
        const same = run('en', 'Bob: Eat the virus!', 102);
        check('#141: team commands in the receiver\'s language (sector kept), customised commands and chat unchanged',
            plFromEn.indexOf('>Feeduj!<') !== -1 && enFromPl.indexOf('>Need backup at C2!<') !== -1 &&
            plSector.indexOf('>Pomocy na E5!<') !== -1 && custom.indexOf('>hold the left side<') !== -1 &&
            chat.indexOf('>Feed me!<') !== -1 && same.indexOf('>Eat the virus!<') !== -1,
            JSON.stringify({ plFromEn, enFromPl, plSector, custom, chat, same }));
    }

    // #62 & #66: serverChatUserId bounded at 1000 while keeping muted IDs, and unmuteChatUser preserves shared nickname mute
    {
        const b = boot();
        b.ctx.textLanguage = { userMuted: '%user% muted', userUnmuted: '%user% unmuted', unmute: 'Unmute' };
        b.app.chatMutedUsers = {}; b.app.chatMutedUserIDs = [];
        b.app._lmAskedToast = () => { };
        vm.runInContext([
            'application.addChatUser = function ' + mAdd.replace(/^addChatUser/, ''),
            'application.serverChatUserId = function ' + mSrvId.replace(/^serverChatUserId/, ''),
            'application.getChatUserNick = function ' + mGetNick.replace(/^getChatUserNick/, ''),
            'application.muteChatUser = function ' + mMute.replace(/^muteChatUser/, ''),
            'application.unmuteChatUser = function ' + mUnmute.replace(/^unmuteChatUser/, ''),
            'application.isChatUserMuted = function ' + mIsMuted.replace(/^isChatUserMuted/, '')
        ].join(';\n') + ';', b.ctx);

        const mutedIds: number[] = [];
        for (let i = 0; i < 1000; i++) {
            const id = b.app.serverChatUserId('M' + i);
            b.app.addChatUser(id, 'M' + i);
            b.app.muteChatUser(id);
            mutedIds.push(id);
        }
        for (let j = 0; j < 100; j++) b.app.serverChatUserId('U' + j);
        const bounded = !!b.app._lmSrvChatIds && b.app._lmSrvChatIds.size <= 1000;
        const mutedPreserved = b.app.serverChatUserId('M0') === mutedIds[0] && b.app.serverChatUserId('M999') === mutedIds[999] &&
            b.app.isChatUserMuted(mutedIds[0]) && b.app.isChatUserMuted(mutedIds[999]);

        // #66 shared nickname unmute
        b.app.addChatUser(201, 'DupNick'); b.app.muteChatUser(201);
        b.app.addChatUser(202, 'DupNick'); b.app.muteChatUser(202);
        b.app.addChatUser(203, 'OtherNick'); b.app.muteChatUser(203);
        b.app.unmuteChatUser(201);
        const sharedKept = !b.app.isChatUserMuted(201) && b.app.isChatUserMuted(202) && !!b.app._lmMutedNicks && b.app._lmMutedNicks.has('DupNick') && b.app._lmMutedNicks.has('OtherNick');
        b.app.unmuteChatUser(202);
        const lastCleared = !b.app.isChatUserMuted(202) && !!b.app._lmMutedNicks && !b.app._lmMutedNicks.has('DupNick') && b.app._lmMutedNicks.has('OtherNick');
        b.app.addChatUser(204, ''); b.app.muteChatUser(204); b.app.unmuteChatUser(204);
        check('#62/#66: srv chat id cache stays <=1000 keeping muted IDs; unmute preserves shared _lmMutedNicks until last ID unmuted',
            bounded && mutedPreserved && sharedKept && lastCleared);
    }
    /* the mute / unmute buttons (app-ui-bindings.js) read the chat id from data-user-id: an AgarTool
     * player's is text ('at:' + id, agartool.js), which parseInt made NaN, so its mute button did nothing */
    {
        const b = boot();
        b.ctx.textLanguage = { userMuted: '%user% muted', userUnmuted: '%user% unmuted', unmute: 'Unmute' };
        b.app.chatMutedUsers = {}; b.app.chatMutedUserIDs = [];
        b.app._lmAskedToast = () => { };
        vm.runInContext([
            'application.addChatUser = function ' + mAdd.replace(/^addChatUser/, ''),
            'application.getChatUserNick = function ' + mGetNick.replace(/^getChatUserNick/, ''),
            'application.muteChatUser = function ' + mMute.replace(/^muteChatUser/, ''),
            'application.unmuteChatUser = function ' + mUnmute.replace(/^unmuteChatUser/, ''),
            'application.isChatUserMuted = function ' + mIsMuted.replace(/^isChatUserMuted/, ''),
            'application.chatUserIdOf = function ' + mainAst.members('chatUserIdOf').replace(/^chatUserIdOf/, '')
        ].join(';\n') + ';', b.ctx);
        const idOf = b.app.chatUserIdOf!;
        b.app.addChatUser('at:x9', 'AtBob');
        b.app.muteChatUser(idOf('at:x9'));
        const atMuted = b.app.isChatUserMuted('at:x9') && !!b.app._lmMutedNicks && b.app._lmMutedNicks.has('AtBob');
        b.app.unmuteChatUser(idOf('at:x9'));
        const atUnmuted = !b.app.isChatUserMuted('at:x9');
        b.app.addChatUser(77, 'Relay77');
        b.app.muteChatUser(idOf('77'));
        const relayMuted = idOf('77') === 77 && b.app.isChatUserMuted(77) && idOf(1073741825) === 1073741825;
        const bindings = src.indexOf('app.muteChatUser(app.chatUserIdOf(') !== -1 && src.indexOf('app.unmuteChatUser(app.chatUserIdOf(') !== -1 &&
            !/muteChatUser\(parseInt\(/.test(src);
        check('mute buttons: an AgarTool player (text id) is muted and unmuted; relay ids stay numbers; the buttons read the id with chatUserIdOf',
            atMuted && atUnmuted && relayMuted && bindings, JSON.stringify({ atMuted, atUnmuted, relayMuted, bindings }));
    }
}

/* Chat markup boundary: preserve valid colours and render invalid values as no colour. */
{
    const b = boot();
    b.ctx.defaultmapsettings['coloredNicks'] = true;
    b.ctx.legendmod.cellcolors!['Alice'] = '#aBc123';
    b.app.displayChatMessage('12:34', 101, 2, 'Alice: hello');
    check('chat colour and timestamp: valid values preserved', b.box[0].includes('color:#aBc123') && b.box[0].includes('[12:34]'));
    b.ctx.legendmod.cellcolors!['Alice'] = 'red; invalid="label"';
    b.app.displayChatMessage('<time>', 102, 2, 'Alice: command');
    check('command chat: invalid colour dropped and timestamp escaped', b.box[1].includes('color:"') && !b.box[1].includes('invalid=') && b.box[1].includes('[&lt;time&gt;]'));
    b.ctx.defaultmapsettings['showChatBox'] = false;
    b.ctx.defaultmapsettings['hideChat'] = false;
    /* a text not sent before: the same line again would be a repeat, counted on its first line */
    for (const kind of [101, 102]) b.app.displayChatMessage('12:34', kind, 2, 'Alice: hello in a popup');
    check('chat and command toasts: invalid colour dropped in both paths', b.toasts.length === 2 && b.toasts.every(t => t.includes('color:"') && !t.includes('invalid=')));
    b.ctx.legendmod.cellcolors!['Alice'] = 'rgb(12, 34, 56)';
    b.app.displayChatMessage('12:34', 101, 2, 'Alice: hello in rgb');
    check('chat toast: CSS rgb colour preserved', b.toasts[2].includes('color:rgb(12, 34, 56)'));
}

/* #266 FX-UI-23: the legacy OGARio relay server's notices are decided where the command line comes in (observers of
 * the chat box and the popups rewrote them after display): its line shows Legend Mod's notice; "old version" adds the
 * error popup to its popup, the welcome shows no popup */
{
    const b = boot();
    const errors: string[] = [];
    (b.ctx as unknown as Record<string, unknown>)['Premadeletter0'] = 'Update <Legend Mod>';
    (b.ctx.toastr as unknown as Record<string, unknown>)['error'] = (h: string) => { errors.push(h); };
    b.app.displayChatMessage('12:34', 102, 2, 'Srv: You are using an old version of OGARio by szymy');
    b.app.displayChatMessage('12:34', 102, 2, 'Srv: Welcome! You are connected to the OGARio by szymy server. Have a nice mass!');
    const lines = b.box.slice(-2);
    b.ctx.defaultmapsettings['showChatBox'] = false;
    b.ctx.defaultmapsettings['hideChat'] = false;
    const t0 = b.toasts.length;
    b.app.displayChatMessage('12:35', 102, 2, 'Srv: Welcome! You are connected to the OGARio by szymy server.');
    const welcomeToasts = b.toasts.length - t0;
    b.app.displayChatMessage('12:35', 102, 2, 'Srv: You are using an old version of OGARio by szymy, update');
    const res = { lines: lines.map((l) => l.includes('<span class="command-text">Update &lt;Legend Mod&gt;</span>')), welcomeToasts, oldToasts: b.toasts.length - t0 - welcomeToasts, errors };
    check('#266 FX-UI-23: OGARio server notices at receive: both lines show the Legend Mod notice; the welcome makes no popup, "old version" its popup and the error popup',
        JSON.stringify(res) === JSON.stringify({ lines: [true, true], welcomeToasts: 0, oldToasts: 1, errors: ['Update <Legend Mod>'] }), JSON.stringify(res));
}

/* Chat source provenance must come from the input path, not a nick or numeric sender ID. */
{
    const b = boot();
    const source = (h: string | undefined) => (/data-lm-chat-source="(team|public|replay)"/.exec(h || '') || [])[1];
    b.send('Bob', 'ordinary text');
    check('public opcode 99: not trusted even with a numeric generated id', source(b.box.at(-1)) === 'public');
    b.ctx._tag = 'LM';
    b.send('Bob', 'Bob: tagged team text');
    check('tagged game team line: provenance retained', source(b.box.at(-1)) === 'team');
    b.send('Bob', 'official text', 64);
    check('official game notice: public even with a clan tag', source(b.box.at(-1)) === 'public');
    b.ctx._tag = '';
    b.ctx._lmElTeamsActive = () => true;
    b.send('Bob', 'Bob: no-tag team text');
    check('ambiguous no-tag opcode 99: ordinary chat, not a trusted command', source(b.box.at(-1)) === 'public');
    b.relay('Bob: no tag');
    check('untagged relay: public', source(b.box.at(-1)) === 'public');
    b.ctx._tag = 'LM'; b.app.lastSentClanTag = 'LM';
    b.relay('Bob: tagged relay');
    check('tagged relay: team provenance', source(b.box.at(-1)) === 'team');
    b.ctx._tag = 'NEW';
    b.relay('Bob: stale relay room');
    check('changed tag: old relay room is not trusted', source(b.box.at(-1)) === 'public');
    b.ctx.defaultmapsettings['showChatBox'] = false;
    b.ctx.defaultmapsettings['hideChat'] = false;
    b.ctx._lmRpAt = 12; b.ctx._lmRpSess = 1;
    b.app.displayChatMessage('12:34', 101, 2, 'Bob: replay', null, null, true);
    check('replay provenance survives queued toast delivery', source(b.toasts.at(-1)) === 'replay');
    b.ctx._lmRpAt = -1;
    b.app.displayChatMessage('12:34', 101, null, 'Bob: unknown');
    check('unknown caller with no mute button: public', source(b.toasts.at(-1)) === 'public');
}

/* #266 FX-CHAT-01: displayChatMessage hands each chat line it shows to the chat owner once (LM.chat.lineShown: its
 * chat box row or popup, the sender and the source), after it handled the line's Legend Mod codes itself. Observers
 * of #chat-box and #toast-container read the shown text again 50 ms later (and ran the codes a second time); no
 * line was handed. A command line and a code line are not handed. */
{
    const b = boot();
    const shown: string[] = [];
    const rowEl = { id: 'row' }, toastEl = { id: 'toast' };
    (b.ctx.LM as Record<string, unknown>)['chat'] = {
        isLegacyProtocolMessage: (t: string) => /^\[DosRun\]/.test(t), handleCommand: () => { },
        lineShown: (row: { id: string } | null, nick: string, source: string) => { shown.push((row ? row.id : 'null') + ':' + nick + ':' + source); }
    };
    b.ctx.document['getElementById'] = (id: string) => (id === 'chat-box' ? { lastElementChild: rowEl, scrollHeight: 0, scrollTop: 0, clientHeight: 0 } : null);
    b.app.displayChatMessage('12:00', 101, 7, 'Ana: hello there');
    b.app.displayChatMessage('12:00', 102, 7, 'Ana: go left');
    b.app.displayChatMessage('12:00', 101, 7, 'Ana: [DosRun]1,2[/DosRun]', null, null, true);
    b.ctx.defaultmapsettings['showChatBox'] = false;
    b.ctx.defaultmapsettings['hideChat'] = false;
    (b.ctx.toastr as unknown as { success: () => unknown }).success = () => [toastEl];
    b.app.displayChatMessage('12:00', 101, 7, 'Ana: in a popup', null, null, true);
    check('#266 FX-CHAT-01: a shown chat line (box row or popup) goes to LM.chat.lineShown once with its nick and source; a command or code line does not',
        shown.join('|') === 'row:Ana:public|toast:Ana:team', JSON.stringify(shown));
}

/* #229 F6: media need no clan tag, so in a room without one the Delta copy of an Agile picture is a public
 * line: it is paired with its Agile copy (chat-embeds.js) as a tagged one is, not shown a second time. */
{
    const b = boot();
    const pic = '[img]https://i.imgur.com/abcdefg.png[/img]';
    const asked: string[] = [], marked: string[] = [];
    (b.ctx.LM as Record<string, unknown>)['chat'] = {
        consumeAgileMediaSeen: (_n: string, body: string) => { asked.push(body); return body === pic; },
        markAgileMediaSeen: (_n: string, body: string) => { marked.push(body); }
    };
    const before = b.box.length;
    b.relay('Bob: ' + pic);
    const dupHidden = b.box.length === before;
    const other = '[img]https://i.imgur.com/hijklmn.png[/img]';
    b.relay('Bob: ' + other);
    check('#229 F6: in a room without a clan tag the Delta copy of an Agile picture is shown once (paired), another picture is shown and remembered',
        dupHidden && asked.join() === pic + ',' + other && marked.join() === other && b.box.length === before + 1,
        JSON.stringify({ dupHidden, asked, marked, lines: b.box.length - before }));
}

/* #299: a logical send delivered through different correlated routes is
 * accepted once, while same-route repeated sends remain separate events. */
{
    for (const order of [[1,2,4], [4,2,1], [2,1,4]]) {
        const b = boot();
        const events: unknown[] = [];
        b.ctx.LMEvents._has = () => true;
        b.ctx.LMEvents.emit = (_n, d) => { events.push(d); };
        const receive = (route: number, peer: number, id: number | string, msg = 'Bob: hello') => {
            (b.app.displayChatMessage as (...args: unknown[]) => void)('12:00', 101, id, msg, null, null, false, false, route, peer);
        };
        const id = (route: number) => route === 1 ? 9 : route === 2 ? 'at:9' : 'ovh:9';
        for (const route of order) receive(route, 9, id(route));
        check('#299: correlated transport copies in order ' + order + ' produce one history line, one box row and one event',
            b.box.length === 1 && b.app.chatHistory.length === 1 && events.length === 1, JSON.stringify({ box: b.box.length, events: events.length }));
        for (const route of order) receive(route, 9, id(route));
        check('#299: genuine repeat over the same three routes increments count once',
            b.app.chatHistory.length === 1 && b.app.chatHistory[0]!.count === 2 && events.length === 2);
        receive(4, 0, 'ovh:other');
        receive(1, 10, 10);
        check('#299: unknown and different same-name senders are not swallowed', b.box.length === 3);
    }
    const b = boot();
    b.ctx.defaultmapsettings['showChatBox'] = false;
    b.ctx.defaultmapsettings['hideChat'] = false;
    const rx = (route: number, id: unknown) => (b.app.displayChatMessage as (...args: unknown[]) => void)('12:00', 101, id, 'Bob: popup', null, null, false, false, route, 9);
    rx(1, 9); rx(2, 'at:9'); rx(4, 'ovh:9');
    check('#299: one popup for correlated copies', b.toasts.length === 1);
    (b.ctx.legendmod as Record<string, unknown>)['_connectSeq'] = 1;
    rx(4, 'ovh:9');
    check('#299: room/connection changes do not consume new messages', b.toasts.length === 2);
    const c = boot();
    let roomRev = 1;
    c.ctx['ogarioWS'] = { getRelayState: () => ({ roomRev, mode: 'primary', deltaID: c.app.playerID }) };
    c.relay('Bob: same text', 9);
    roomRev++;
    c.relay('Bob: same text', 9);
    check('#299: a relay-room revision change on the same game connection retires repeat groups', c.box.length === 2 && c.app.chatHistory.length === 2);
}
/* Repeated lines: the same text again from the same sender is counted on its first line (×N): one chat
 * box line, one history entry, one popup, also with other lines in between; another text, another
 * sender or 30 s of quiet start a new line; replayed lines are never grouped. */
{
    type Groups = Map<string, { count: number; at: number; row: unknown; toast: unknown }>;
    const b = boot();
    for (let i = 0; i < 6; i++) b.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    check('six identical lines: one chat box line', b.box.length === 1, b.box.length);
    check('six identical lines: one history entry counting 6', b.app.chatHistory.length === 1 && b.app.chatHistory[0]!.count === 6, JSON.stringify(b.app.chatHistory));
    b.app.displayChatMessage('12:00', 101, 8, 'Other: hello');
    b.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    check('a repeat after another line still joins its group', b.box.length === 2 && b.app.chatHistory[0]!.count === 7, b.box.length);
    b.app.displayChatMessage('12:00', 101, 9, 'Spammer: something else');
    b.app.displayChatMessage('12:00', 101, 5, 'Spammer: buy gold');
    check('another text, or another sender with the same nick and text, is a new line', b.box.length === 4, b.box.length);
    b.app.displayChatMessage('12:00', 102, 9, 'Spammer: buy gold');
    check('a command is not grouped with a chat line of the same text', b.app.commandHistory.length === 1);
    const groups = (b.app as unknown as { _lmChatRepeats: Groups })._lmChatRepeats;
    groups.forEach(g => { g.at -= 31000; });
    b.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    check('after 30 s of quiet the same text is a new line', b.box.length === 6 && b.app.chatHistory.at(-1)!.count === undefined, b.box.length);

    /* the popups (chat box off): one popup for six repeats */
    const p = boot();
    p.ctx.defaultmapsettings['showChatBox'] = false;
    p.ctx.defaultmapsettings['hideChat'] = false;
    for (let i = 0; i < 6; i++) p.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    check('six identical lines: one popup', p.toasts.length === 1, p.toasts.length);
    for (let i = 0; i < 3; i++) p.app.displayChatMessage('12:00', 102, 9, 'Spammer: split now');
    check('three identical commands: one popup', p.toasts.length === 2 && p.app.commandHistory.length === 1, p.toasts.length);

    /* the ×N mark: put once after the line's text, then only its count changes */
    const made: { style: Record<string, string>; className: string; textContent: string }[] = [];
    p.ctx.document['createElement'] = () => { const e = { style: {}, className: '', textContent: '' }; made.push(e); return e; };
    let placed: unknown = null;
    const row = {
        isConnected: true,
        querySelector: (s: string) => (s === '.lm-chat-repeat' ? made[0] || null : { insertAdjacentElement: (_w: string, e: unknown) => { placed = e; } }),
        appendChild() { }
    };
    const gold = Array.from((p.app as unknown as { _lmChatRepeats: Groups })._lmChatRepeats.values())[0]!;
    gold.row = row;
    p.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    p.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    check('the row shows ×8 after the text, one mark', made.length === 1 && placed === made[0] && made[0]!.textContent === '×8' && made[0]!.className === 'lm-chat-repeat', JSON.stringify(made));
    check('the repeats added no popup', p.toasts.length === 2, p.toasts.length);
    gold.row = { isConnected: false, querySelector: () => { throw new Error('a removed row is not touched'); } };
    const shownBefore = p.toasts.length;
    p.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    /* the line left the screen (the box dropped its row, its popup closed): a repeat counted on it was
     * never seen, so it is shown again as a new line */
    const regrouped = Array.from((p.app as unknown as { _lmChatRepeats: Groups })._lmChatRepeats.values()).at(-1)!;
    check('a row the box dropped is left alone; the repeat is a new line', gold.count === 8 && p.toasts.length === shownBefore + 1 && regrouped !== gold && regrouped.count === 1,
        JSON.stringify({ count: gold.count, toasts: p.toasts.length - shownBefore }));
    regrouped.toast = { isConnected: false };
    p.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    check('a repeat after its popup closed is shown again', p.toasts.length === shownBefore + 2, p.toasts.length - shownBefore);

    /* replayed lines keep one line each (Replay seeking cuts them by packet) */
    const r = boot();
    r.ctx._lmRpAt = 3; r.ctx._lmRpSess = 1;
    for (let i = 0; i < 3; i++) r.app.displayChatMessage('12:00', 101, 9, 'Spammer: buy gold');
    check('replayed repeats are not grouped', r.box.length === 3, r.box.length);
}

/* chat bubbles: a Script command line (Legend.Mod&?player=...) leaves the chat, so no bubble shows it */
{
    const b = boot();
    b.relay('Bob: Legend.Mod&?player=Bob&?com=Hello&?do=', 12);
    b.relay('Ann: hi', 13);
    check('Script command line: no chat bubble over the sender', !b.bubbles().has('Bob') && b.bubbles().has('Ann'), JSON.stringify(Array.from(b.bubbles().keys())));
}

/* enterChatMessage: a chat 99 line the game socket did not take is not counted as sent (the text stays,
 * "not connected" is shown, no Expanding Land 2 s window, no echo waiting for it) */
{
    const ecm = mainAst.members('enterChatMessage');
    const realB99 = fnFrom(src, '        buildChat99View(text) {').trim();
    let gameOk = false;
    const box = { value: 'hello' };
    const warned: string[] = [];
    const jq = (sel: string) => {
        if (sel === '#message-box') return { is: () => true, hide() { }, show() { } };
        if (sel === '#message') return { val: (v?: unknown) => v === undefined ? box.value : (box.value = String(v)), blur() { }, focus() { } };
        return { val: () => '' };
    };
    const appObj: Record<string, unknown> & { _lmElSentChat?: ChatSentEcho[]; _lmLegendChatLast?: number; enterChatMessage?: () => void } = {
        lastMessageSentTime: 0, lmLegendChatTooSoon: () => false, sendChatMessage: () => false,
        createView: (n: number) => new DataView(new ArrayBuffer(n))
    };
    const lmConn = { integrity: false, serverType: 'expandingland', isLegendWorld: true, socket: {}, sendMessage: () => gameOk };
    const eCtxObj: Record<string, unknown> = {
        console, Date, Math, JSON, String, Array, Object, TextEncoder, DataView, ArrayBuffer, $: jq,
        toastr: { warning: (t: string) => { warned.push(t); } }, _lmG1tag: (_a: unknown, t: string) => t, _lmElTeamChat: () => false,
        LM: lmConn, legendmod: lmConn, application: appObj
    };
    eCtxObj['window'] = eCtxObj;
    const ctx = vm.createContext(eCtxObj);
    vm.runInContext(sendTr + sendLineSrc + 'application.enterChatMessage = function ' + ecm.replace(/^enterChatMessage/, '') + ';\n' +
        'application.buildChat99View = function ' + realB99.replace(/^buildChat99View/, '') + ';', ctx);
    appObj.enterChatMessage!();
    check('chat 99 not sent: text kept, "not connected" shown, no 2 s window, no echo kept',
        box.value === 'hello' && warned.join() === 'game1.chat.notConnected' && !appObj._lmLegendChatLast && (appObj._lmElSentChat || []).length === 0,
        JSON.stringify({ box: box.value, warned, last: appObj._lmLegendChatLast, echo: appObj._lmElSentChat }));
    gameOk = true;
    appObj.enterChatMessage!();
    check('chat 99 sent: text cleared, 2 s window started, echo kept', box.value === '' && !!appObj._lmLegendChatLast && (appObj._lmElSentChat || []).length === 1,
        JSON.stringify({ box: box.value, last: appObj._lmLegendChatLast, echo: appObj._lmElSentChat }));
}

/* the phone's chat (LMmobile.js chatOpen / chatClose with the real enterChatMessage): Enter in the chat box
 * runs the game's chat command (input-handlers.js document.onkeydown: preventDefault, then hk-chatMessage),
 * and the phone's own Enter listener closes the phone's chat 50 ms later. A line the game refused (too soon,
 * not connected) keeps its box and text: the phone ran the chat command again (a second identical
 * warning) and set its chat closed over the open box. It now stays open with the text, Enter armed again;
 * a line that went out closes it, sent once */
{
    const mob = fs.readFileSync(path.join(_root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
    const from = mob.indexOf('var chatOn = false;'), to = mob.indexOf('/* Tap canvas while chatting');
    if (from < 0 || to < from) throw new Error('LMmobile.js chat section not found');
    const ecm = mainAst.members('enterChatMessage');
    type Ev = { keyCode: number; key: string; isComposing: boolean; defaultPrevented: boolean; preventDefault(): void };
    class FakeInput { value = ''; focused = false; ls: Array<(e: Ev) => void> = []; addEventListener(_t: string, f: (e: Ev) => void) { this.ls.push(f); } removeEventListener(_t: string, f: (e: Ev) => void) { this.ls = this.ls.filter((x) => x !== f); } focus() { this.focused = true; } blur() { this.focused = false; } }
    const inp = new FakeInput();
    let shown = false, now = 10000;
    const timers: Array<{ at: number; fn: () => void }> = [];
    const warned: string[] = [], relay: string[] = [];
    let chatBtn: ((e: unknown) => void) | null = null;
    const jq = (sel: string) => {
        if (sel === '#message-box') return { is: () => shown, hide() { shown = false; }, show() { shown = true; } };
        if (sel === '#message') return { val: (v?: unknown) => v === undefined ? inp.value : (inp.value = String(v)), blur() { inp.blur(); }, focus() { inp.focus(); } };
        return { val: () => '' };
    };
    const appObj: Record<string, unknown> & { lastMessageSentTime: number; enterChatMessage?: () => void } = {
        lastMessageSentTime: 0, lmLegendChatTooSoon: () => false, _lmSentHist: [],
        sendChatMessage: (_t: number, text: string) => { relay.push(text); appObj.lastMessageSentTime = now; return true; }
    };
    const conn = { integrity: true, serverType: 'agario', isLegendWorld: false };
    const mctx: Record<string, unknown> = {
        console, Math, JSON, String, Array, Object, $: jq, Date: { now: () => now },
        setTimeout: (fn: () => void, ms: number) => { timers.push({ at: now + (ms || 0), fn }); return timers.length; },
        clearTimeout: (id: number) => { if (timers[id - 1]) timers[id - 1].fn = () => { }; },
        toastr: { warning: (t: string) => { warned.push(t); } }, _lmG1tag: (_a: unknown, t: string) => t, _lmElTeamChat: () => false,
        LM: conn, legendmod: conn, application: appObj, HTMLInputElement: FakeInput,
        document: { getElementById: (id: string) => (id === 'message' ? inp : id === 'message-box' ? { getClientRects: () => (shown ? [1] : []) } : null) },
        bChat: { addEventListener: (_t: string, f: (e: unknown) => void) => { chatBtn = f; } },
        releaseActions() { }
    };
    mctx['window'] = mctx;
    const mvm = vm.createContext(mctx);
    vm.runInContext(sendTr + sendLineSrc + 'application.enterChatMessage = function ' + ecm.replace(/^enterChatMessage/, '') + ';\n' +
        fnFrom(mob, 'function mmAsType(') + '\n' + mob.slice(from, to), mvm);
    const run = (ms: number) => { now += ms; for (const t of timers) if (t.at <= now) { const f = t.fn; t.fn = () => { }; f(); } };
    const tap = () => chatBtn!({ preventDefault() { }, stopPropagation() { } });
    /* Enter on the phone keyboard: the input's listeners, then the game's document keydown */
    const enter = () => {
        const ev: Ev = { keyCode: 13, key: 'Enter', isComposing: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
        inp.ls.slice().forEach((f) => f(ev));
        ev.preventDefault(); appObj.enterChatMessage!();
    };
    tap(); run(200);
    inp.value = 'one'; enter(); run(100);
    const first = { relay: relay.join(), shown, warned: warned.length };
    /* a second line within the 500 ms window: refused, the text kept */
    tap(); run(200);
    inp.value = 'two'; enter(); run(100);
    const refused = { warned: warned.slice(), shown, text: inp.value, listening: inp.ls.length };
    /* Enter again once the window is over: it goes out, the phone's chat closes; the 💬 button then opens it */
    run(400);
    enter(); run(100);
    const later = { relay: relay.join(), shown, warned: warned.length };
    const all = JSON.stringify({ first, refused, later });
    check('phone chat: a line that went out is sent once and closes the chat box', first.relay === 'one' && !first.shown && first.warned === 0, all);
    check('phone chat: a refused line (too soon) warns once, keeps its box, text and the phone\'s Enter; the next Enter sends it',
        refused.warned.join() === 'game1.chat.slowDown' && refused.shown && refused.text === 'two' && refused.listening === 1 &&
        later.relay === 'one,two' && !later.shown && later.warned === 1, all);
    /* #179 A06-H03: replacing the chat #message input cleanly detaches old owner, preserves new listener, and drops stale Enter continuation */
    {
        const inpB = new FakeInput();
        let curInp: FakeInput = inp;
        mctx['document'] = { getElementById: (id: string) => (id === 'message' ? curInp : id === 'message-box' ? { getClientRects: () => (shown ? [1] : []) } : null) };
        tap(); run(200); /* chatOpen arms curInp (inp) */
        const capturedOldFn = inp.ls[0]!;
        curInp = inpB;
        (mctx as { chatArmEnter: (el: FakeInput, g: number) => void }).chatArmEnter(inpB, (mctx as { _chatGen: number })._chatGen);
        const inpDetached = inp.ls.length === 0 && inpB.ls.length === 1;
        const relayBeforeStale = relay.length;
        /* Invoke captured listener from old inp after B is armed, plus flush timers */
        const isShown = (): boolean => shown;
        const fakeEv: Ev = { keyCode: 13, key: 'Enter', isComposing: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
        capturedOldFn(fakeEv); run(100);
        const oldFnIgnored = relay.length === relayBeforeStale && isShown() && inpB.ls.length === 1;
        /* Switch DOM input back away before chatClose() -> chatClose still detaches inpB via chatEnterOwner */
        const inpC = new FakeInput();
        curInp = inpC;
        (mctx as { chatClose: (s: boolean) => void }).chatClose(false);
        const ownerDetachedOnClose = inpB.ls.length === 0;
        /* ABA same-element Enter then refused/re-armed before 50ms timeout -> old continuation cancelled */
        curInp = inpB;
        tap(); run(200);
        const prevInpBCount = inpB.ls.length;
        const firstEnterEv: Ev = { keyCode: 13, key: 'Enter', isComposing: false, defaultPrevented: true, preventDefault() { } };
        inpB.ls[0]!(firstEnterEv);
        (mctx as { chatArmEnter: (el: FakeInput, g: number) => void }).chatArmEnter(inpB, (mctx as { _chatGen: number })._chatGen);
        run(100);
        const abaStaleDropped = prevInpBCount === 1 && inpB.ls.length === 1 && isShown() && relay.length === relayBeforeStale;
        check('#179 A06-H03: mobile chat Enter owner tracks replaced #message element, cleans up owner, and cancels ABA continuations',
            inpDetached && oldFnIgnored && ownerDetachedOnClose && abaStaleDropped,
            JSON.stringify({ inpDetached, oldFnIgnored, ownerDetachedOnClose, abaStaleDropped }));
    }
}

/* #146 LM-C13: the chat size (setChatScale, the Theme slider 1..2): the widths it writes are capped to the
 * screen by the stylesheet it adds, the chosen size stays */
{
    const scs = mainAst.members('setChatScale');
    const widths: Record<string, number> = {};
    const jq = (sel: string) => {
        const o = { css() { return o; }, width(v: number) { widths[sel] = v; return o; }, height() { return o; } };
        return o;
    };
    const c: Record<string, unknown> = { Number, Math, $: jq, defaultSettings: { chatScale: 2, chatTextScale: 1 } };
    c['window'] = c;
    vm.createContext(c);
    vm.runInContext('var app = { addCustomCSS: function (n, css) { this.out = css; }, setChatScale: function ' + scs.replace(/^setChatScale\s*/, '') + ' };\napp.setChatScale();', c);
    const out = String((c['app'] as { out?: string }).out || '');
    check('#146 LM-C13: chat size 2 keeps its 700px line box and 560px chat, both capped to the screen width (max-width calc(100vw - 36px / 20px))',
        widths['#message-box'] === 700 && widths['#messages, #toast-container, #chat-box'] === 560 &&
        out.indexOf('#messages,#toast-container,#chat-box{max-width:calc(100vw - 20px)}') !== -1 && out.indexOf('#message-box{max-width:calc(100vw - 36px)}') !== -1, out);
}

/* #146 LM-C01, C02, C06, C07, C08: the phone HUD layout (the real LMmobile.js functions, fake boxes) */
{
    const mob = fs.readFileSync(path.join(_root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
    type St = Record<string, string> & { getPropertyValue(n: string): string; setProperty(n: string, v: string): void; removeProperty(n: string): void };
    const mkStyle = (): St => {
        const s = {} as St;
        Object.defineProperties(s, {
            getPropertyValue: { value: (n: string) => s[n] || '' },
            setProperty: { value: (n: string, v: string) => { s[n] = v; } },
            removeProperty: { value: (n: string) => { delete s[n]; } }
        });
        return s;
    };
    type Rect = { top: number; bottom: number; left: number; right: number; width: number; height: number };
    const rect = (left: number, top: number, w: number, h: number): Rect => ({ left, top, right: left + w, bottom: top + h, width: w, height: h });
    const helpers = fnFrom(mob, 'function mmNeed(') + '\n' + fnFrom(mob, 'function mmAsType(') + '\n';
    /* C01 / C02: the compact leaderboard (fitLeaderboard, applyLbCompact and the tap setup; uiRel: the #219
     * interface scale, 1 here without window.lmUiScale) */
    {
        type Row = { tagName: string; style: { display: string }; classList: { contains(c: string): boolean } };
        const rows = (n: number): Row[] => Array.from({ length: n }, () => ({ tagName: 'SPAN', style: { display: '' }, classList: { contains: () => false } }));
        /* a column: writing its HTML makes 20 new rows, all shown */
        const column = () => ({ rows: rows(20), get children() { return this.rows; }, set innerHTML(_v: string) { this.rows = rows(20); } });
        const pos = column(), dta = column();
        let observers = 0, tap: ((e: unknown) => void) | null = null;
        const lb = {
            _lmExpanded: 0, style: mkStyle(), dataset: {}, classList: { add() { }, remove() { } },
            querySelector: (s: string) => (s === '#leaderboard-positions' ? pos : s === '#leaderboard-data' ? dta : null),
            getBoundingClientRect: () => rect(0, 0, 0, 0),
            addEventListener: (t: string, f: (e: unknown) => void) => { if (t === 'touchstart') tap = f; }
        };
        const prefs = { lbCompact: true };
        const ctx: Record<string, unknown> = {
            prefs, _lmmTouchOnly: true, Element: class { }, Math, Number, Array,
            MutationObserver: class { constructor() { observers++; } observe() { } },
            document: { getElementById: (id: string) => (id === 'leaderboard-hud' ? lb : null), body: { classList: { contains: () => false } } }
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        /* #266 FX-UI-09: the leaderboard's writer (the real app-hud.js members) applies the row limit after each write */
        const app = vm.runInContext('({' + mainAst.through('application/displayLeaderboard', '_lmLbApplyRows') + '})', ctx) as Record<string, unknown> & { displayLeaderboardData(d: string): void };
        Object.assign(app, { leaderboardPositionsHUD: pos, leaderboardDataHUD: dta });
        ctx['application'] = app;
        const m5 = mob.slice(mob.indexOf('/* M5: Tap leaderboard'), mob.indexOf('/* ═══', mob.indexOf('/* M5: Tap leaderboard')));
        vm.runInContext(helpers + ['function uiRel(', 'function fitLeaderboard(', 'function applyLbCompact(', 'function hudTaps('].map((h) => fnFrom(mob, h)).join('\n') +
            (mob.indexOf('function lbRows(') >= 0 ? '\n' + fnFrom(mob, 'function lbRows(') : '') + '\n' + m5, ctx);
        const shown = (list: Row[]) => list.filter((r) => r.style.display !== 'none').length;
        const start = [shown(pos.rows), shown(dta.rows)].join('/');
        /* a ghost list: the core writes only the mass/sector column again (new HTML, every row shown) */
        app.displayLeaderboardData('<span>new</span>');
        const afterData = [shown(pos.rows), shown(dta.rows)].join('/');
        check('#146 LM-C01, #266 FX-UI-09: the phone\'s compact leaderboard keeps 5/5 rows when the core rewrites the mass/sector column (its writer applies the limit; no observer of the leaderboard)',
            start === '5/5' && afterData === '5/5' && observers === 0, start + ' then ' + afterData + ', observers ' + observers);
        const run = (code: string) => vm.runInContext(code, ctx);
        const touch = () => (tap as unknown as (e: unknown) => void)({ target: null, stopPropagation() { } });
        touch(); touch();
        const all = shown(pos.rows);
        prefs.lbCompact = false; run('applyLbCompact()');
        prefs.lbCompact = true; run('applyLbCompact()');
        const again = [shown(pos.rows), shown(dta.rows), lb._lmExpanded].join('/');
        check('#146 LM-C02: compact leaderboard tapped to "all", switched off and on again: it starts at 5 rows (it kept all 20)',
            all === 20 && again === '5/5/0', all + ', then ' + again);
    }
    /* C06: the stats line below a teamboard that covers its place (position:fixed: offsetParent is null) */
    {
        let t5r = rect(4, 30, 150, 90);
        const t5 = { style: { display: '' } as Record<string, string>, offsetParent: null, offsetTop: 30, offsetHeight: 120, dataset: {}, getBoundingClientRect: () => t5r };
        const mStats = { style: { display: '', top: '', left: '' }, offsetHeight: 14, offsetWidth: 90 };
        const ctx: Record<string, unknown> = { defaultmapsettings: { showStats: true }, mStats, innerWidth: 640, innerHeight: 360, document: { getElementById: (id: string) => (id === 'top5-hud' ? t5 : null) } };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext('var _prevTop = "", _prevLeft = "", _prevVis = "";\n' + fnFrom(mob, 'function positionStats('), ctx);
        vm.runInContext('positionStats()', ctx);
        const usual = mStats.style.top;
        t5r = rect(4, 4, 150, 90);
        vm.runInContext('positionStats()', ctx);
        const covered = mStats.style.top;
        t5.style['visibility'] = 'hidden';
        vm.runInContext('positionStats()', ctx);
        const visHidden = mStats.style.top;
        delete (t5.style as Record<string, unknown>)['visibility'];
        ctx['getComputedStyle'] = () => ({ display: 'block', visibility: 'hidden' });
        vm.runInContext('positionStats()', ctx);
        const compHidden = mStats.style.top;
        check('#146 LM-C06 / RA-19-02: the phone stats line stays at 4px over the usual teamboard (top 30px), goes below a visible covering teamboard (98px), and stays at 4px when visibility:hidden',
            usual === '4px' && covered === '98px' && visHidden === '4px' && compHidden === '4px', [usual, covered, visHidden, compHidden].join(', '));
        /* #276 A4-HUD-05: a HUD layout's teamboard as high as the 640x360 screen: the line goes beside it at the top (it went to
         * 364px, below the screen); a teamboard wide and high leaves it at the screen's bottom; the usual one puts it back */
        delete ctx['getComputedStyle'];
        t5r = rect(0, 0, 440, 360);
        vm.runInContext('positionStats()', ctx);
        const beside = mStats.style.top + ' ' + mStats.style.left;
        t5r = rect(0, 0, 640, 360);
        vm.runInContext('positionStats()', ctx);
        const low = mStats.style.top + ' ' + mStats.style.left;
        t5r = rect(4, 30, 150, 90);
        vm.runInContext('positionStats()', ctx);
        const back = mStats.style.top + ' ' + mStats.style.left;
        check('#276 A4-HUD-05: the phone stats line beside a screen-high teamboard (4px 444px), at the bottom when there is no side room (342px), back at 4px after',
            beside === '4px 444px' && low === '342px ' && back === '4px ', [beside, low, back].join(' | '));
    }
    /* #276 A4-HUD-06: the phone leaderboard fit counts the minimap's open toolbar (a row drawn above the minimap), not the
     * minimap alone: the leaderboard (drawn 150x180 at 0.75) ended 34 px over the toolbar */
    {
        const tb = { id: '', classList: { contains: (c: string) => c === 'hud' }, getBoundingClientRect: () => rect(435, 150, 201, 60) };
        const mm = { children: [tb], getBoundingClientRect: () => rect(516, 224, 120, 132) };
        const lb = { dataset: {}, classList: { add() { }, remove() { } }, style: mkStyle(), offsetWidth: 200, offsetHeight: 240, getBoundingClientRect: () => rect(486, 4, 150, 180) };
        const ctx: Record<string, unknown> = { _lmmTouchOnly: true, prefs: {}, Math, isFinite, parseFloat, document: { getElementById: (id: string) => (id === 'leaderboard-hud' ? lb : id === 'minimap-hud' ? mm : null) } };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(helpers + ['function uiRel(', 'function fitLeaderboard(', 'function lbRows('].map((h) => fnFrom(mob, h)).join('\n') + '\nfitLeaderboard();', ctx);
        check('#276 A4-HUD-06: the phone leaderboard fit ends above the minimap\'s open toolbar (scale 0.583; it stayed 0.75)',
            lb.style.getPropertyValue('transform') === 'scale(0.583)', lb.style.getPropertyValue('transform'));
    }
    /* C07: the tablet sizes follow a change of screen class (1024x768 -> 640x360 -> 1024x768) */
    {
        const el = () => ({ style: mkStyle(), dataset: {} as Record<string, string> });
        const els: Record<string, ReturnType<typeof el>> = { '#leaderboard-hud': el(), '#top5-hud': el(), '#stats-hud': el(), '#time-hud': el(), '#minimap-hud': el() };
        const ctx: Record<string, unknown> = { _lmmTouchOnly: true, _tabletOn: false, innerWidth: 1024, innerHeight: 768, document: { querySelector: (s: string) => els[s] || null } };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(['function uiRel(', 'function uiScaleTf(', 'function tabletAware('].map((h) => fnFrom(mob, h)).join('\n'), ctx);
        const snap = () => [els['#leaderboard-hud'].style['transform'] || '-', els['#leaderboard-hud'].dataset['lmBaseScale'] || '-', els['#minimap-hud'].style['transform'] || '-', els['#minimap-hud'].dataset['lmBaseScale'] || '-', els['#time-hud'].style['transform'] || '-'].join(' ');
        vm.runInContext('tabletAware()', ctx);
        const tab = snap();
        ctx['innerWidth'] = 640; ctx['innerHeight'] = 360;
        vm.runInContext('tabletAware()', ctx);
        const phone = snap();
        ctx['innerWidth'] = 1024; ctx['innerHeight'] = 768;
        els['#minimap-hud'].style['transform'] = 'scale(1)'; /* enlarged by a tap */
        vm.runInContext('tabletAware()', ctx);
        const back = snap();
        /* #146 RA-19-01: HUD Editor-owned transforms are left untouched, while late-mounted nodes on same screen class still reconcile */
        const lateEl = el();
        let statsNode: ReturnType<typeof el> | null = null;
        const editorTime = el();
        editorTime.style['transform'] = 'translate(-50%, 0) scale(1.2)';
        const ctx2: Record<string, unknown> = {
            _lmmTouchOnly: true, _tabletOn: null, innerWidth: 1024, innerHeight: 768,
            LMHudEditor: { owns: (id: string) => id === 'time' },
            document: { querySelector: (s: string) => (s === '#stats-hud' ? statsNode : s === '#time-hud' ? editorTime : els[s] || null) }
        };
        ctx2['window'] = ctx2;
        vm.createContext(ctx2);
        vm.runInContext(['function uiRel(', 'function uiScaleTf(', 'function tabletAware('].map((h) => fnFrom(mob, h)).join('\n'), ctx2);
        vm.runInContext('tabletAware()', ctx2);
        const ownedBefore = editorTime.style['transform'];
        statsNode = lateEl;
        vm.runInContext('tabletAware()', ctx2);
        const lateMounted = lateEl.style['transform'];
        ctx2['innerWidth'] = 640; ctx2['innerHeight'] = 360;
        vm.runInContext('tabletAware()', ctx2);
        const ownedAfter = editorTime.style['transform'];
        check('#146 LM-C07 / RA-19-01: tablet HUD sizes track transitions, enlarged minimap stays, HUD Editor ownership is preserved and late-mounted HUDs reconcile',
            tab === 'scale(0.9) 0.9 scale(0.65) 0.65 translateX(-50%) scale(0.9)' && phone === '- - - - -' &&
            back === 'scale(0.9) 0.9 scale(1) 0.65 translateX(-50%) scale(0.9)' &&
            ownedBefore === 'translate(-50%, 0) scale(1.2)' && ownedAfter === 'translate(-50%, 0) scale(1.2)' &&
            lateMounted === 'scale(0.9)', [tab, phone, back, ownedBefore, ownedAfter, lateMounted].join(' | '));
    }
    /* a tablet whose screen drops to phone size while a HUD layout owns the leaderboard (split screen): when the
     * layout ends, the tablet scale(0.9) the editor put back (the real stashInline of hudeditor.js) is taken off by
     * the next tabletAware pass (phoneRefit); it stayed, the owned pass had cleared its flag. On a tablet it stays */
    {
        const heJs = fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'hudeditor.js'), 'utf8').replace(/\r\n/g, '\n');
        const prioStyle = () => {
            const v: Record<string, string> = {}, pr: Record<string, string> = {};
            return {
                v, getPropertyValue: (n: string) => v[n] || '', getPropertyPriority: (n: string) => pr[n] || '',
                setProperty: (n: string, x: string, p?: string) => { v[n] = x; pr[n] = p || ''; },
                removeProperty: (n: string) => { delete v[n]; delete pr[n]; }
            };
        };
        const end = (phone: boolean): string => {
            const lb = { style: prioStyle(), dataset: {} as Record<string, string> };
            const owned: Record<string, boolean> = {};
            const ctx: Record<string, unknown> = {
                _lmmTouchOnly: true, _tabletOn: null, innerWidth: 1024, innerHeight: 768,
                LMHudEditor: { owns: (id: string) => !!owned[id] },
                document: { querySelector: (s: string) => (s === '#leaderboard-hud' ? lb : null) }
            };
            ctx['window'] = ctx;
            vm.createContext(ctx);
            vm.runInContext(['function uiRel(', 'function uiScaleTf(', 'function tabletAware('].map((h) => fnFrom(mob, h)).join('\n') + '\n' + fnFrom(heJs, 'function stashInline('), ctx);
            vm.runInContext('tabletAware()', ctx);
            owned['leaderboard'] = true;
            vm.runInContext('stashInline(document.querySelector("#leaderboard-hud"), true); tabletAware()', ctx);
            if (phone) { ctx['innerWidth'] = 640; ctx['innerHeight'] = 360; vm.runInContext('tabletAware()', ctx); }
            delete owned['leaderboard'];
            vm.runInContext('stashInline(document.querySelector("#leaderboard-hud"), false); tabletAware()', ctx);
            return (lb.style.v['transform'] || '-') + ' ' + (lb.dataset['lmMobileTabTransform'] || '-');
        };
        const r = { phone: end(true), tablet: end(false) };
        check('HUD layout ended after a tablet became phone-sized: the tablet scale(0.9) it put back is taken off (it stayed); on a tablet it stays',
            r.phone === '- -' && r.tablet === 'scale(0.9) 1', JSON.stringify(r));
        /* #276 A4-HUD-07: the last layout ends (Default HUD) after it drew the phone minimap elsewhere by CSS alone (no inline
         * transform to put back): the phone controls are placed again (the real render of hudeditor.js); none drawn: no refit */
        const release = (css: string): number => {
            let refits = 0;
            const style = { textContent: css, parentNode: { removeChild() { style.parentNode = null as never; } } };
            const ctx: Record<string, unknown> = {
                D: { createElement() { } }, styleEl: style, timer: 0, eff: {},
                comps: () => null, hasWork: () => false, watch() { }, restoreAll: () => false, lbRefit() { }, phoneRefit: () => { refits++; }
            };
            vm.createContext(ctx);
            vm.runInContext(fnFrom(heJs, 'function render(') + '\nrender();', ctx);
            return refits;
        };
        const rel = [release('html body #minimap-hud{left:40px!important}'), release('')];
        check('#276 A4-HUD-07: Default HUD after a layout that moved the phone minimap by CSS: the phone controls are placed again (1 refit; it was 0), an empty layout none (' + rel.join('/') + ')',
            rel.join('/') === '1/0', rel.join('/'));
    }
    /* releaseHeld (blur, a hidden tab, pagehide): the left and right buttons lose their press look (class p), whose
     * touchend may never come; it stayed lit */
    {
        const mkBtn = () => { const c = new Set(['lm-b', 'p']); return { c, classList: { remove: (x: string) => { c.delete(x); } } }; };
        const l = mkBtn(), r = mkBtn();
        const group = (b: ReturnType<typeof mkBtn>) => ({ querySelectorAll: (sel: string) => (sel === '.p' && b.c.has('p') ? [b] : []) });
        const noop = () => { };
        const ctx: Record<string, unknown> = {
            rootL: group(l), rootR: group(r), jId: null, cancelPen: noop, mbMod: () => ({ cancel: noop }), mbClearAim: noop, mbStopClear: noop,
            feedStop: noop, jHide: noop, _cancelPing: noop
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(fnFrom(mob, 'function releaseHeld(') + '\nreleaseHeld();', ctx);
        check('releaseHeld (blur, hidden tab, pagehide) clears the press look (p) of the left and right buttons',
            !l.c.has('p') && !r.c.has('p') && l.c.has('lm-b'), [...l.c, '|', ...r.c].join(' '));
    }
    /* #265 MED-MOBILE-QUALITY-01, #266 FX-UI-13: Power Saver limits the canvas to 0.75 under the Quality chosen (the real
     * application.setCanvasScale / _lmSetPowerCap); when it ends the choice applies again: High comes back, a Low
     * chosen meanwhile stays 0.75, a High chosen meanwhile is 0.75 until it ends (it was 1 at once: no limit) */
    {
        const app = vm.runInContext('({' + mainAst.symbol('setCanvasScale') + ',\n' + mainAst.symbol('_lmSetPowerCap') + '})', vm.createContext({ window: {}, isFinite })) as {
            canvasScale?: number; setCanvasScale(v: number): void; _lmSetPowerCap(c: number | null): void;
        };
        let saver = false;
        const pick = (q: string) => { app.setCanvasScale(({ High: 1, Medium: 0.9, Low: 0.75 } as Record<string, number>)[q] as number); };
        const ctx: Record<string, unknown> = { application: app, _powerSaverActive: false, shouldUsePowerSaver: () => saver, document: { body: { classList: { toggle() { } } } } };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(fnFrom(mob, 'function syncPowerSaver('), ctx);
        const sync = ctx['syncPowerSaver'] as () => void;
        pick('High');
        saver = true; sync();
        const capped = app.canvasScale;
        pick('High');
        const highUnder = app.canvasScale;
        saver = false; sync();
        const back = app.canvasScale;
        saver = true; sync();
        pick('Low');
        saver = false; sync();
        const lowKept = app.canvasScale;
        check('#265 MED-MOBILE-QUALITY-01 / #266 FX-UI-13: Power Saver limits the scale under the Quality chosen; when it ends the choice applies (High back, Low stays 0.75; High chosen under it stays 0.75)',
            capped === 0.75 && highUnder === 0.75 && back === 1 && lowKept === 0.75, JSON.stringify({ capped, highUnder, back, lowKept }));
    }    /* C08: no minimap, buttons at 150%: 4x / 16x above the drawn Split / Feed column */
    {
        const mkEl = (r: Rect) => ({ style: {} as Record<string, string>, getBoundingClientRect: () => r });
        const rootR = mkEl(rect(640 - 14 - 108, 360 - 4 - 231, 108, 231)), smallR = mkEl(rect(0, 0, 0, 0)), drawer = mkEl(rect(4, 300, 200, 50));
        const noop = () => { };
        const ctx: Record<string, unknown> = {
            /* _lmmTouchOnly false: the menu refit beside the controls (#233 DLM-R03) is not under test here */
            innerWidth: 640, innerHeight: 360, rootR, smallR, drawer, prefs: { btnScale: 1.5 }, _lmmTouchOnly: false,
            document: { getElementById: () => null }, mobileSegments: () => [], tabletAware: noop, uiScaleSync: noop, layoutRefresh: noop, fitLeaderboard: noop, mbMod: () => ({ place: noop })
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(fnFrom(mob, 'function repositionButtons('), ctx);
        vm.runInContext('repositionButtons()', ctx);
        check('#146 LM-C08: no minimap, Split / Feed drawn 231px high (150%): 4x / 16x go above them (bottom 241px, it was a fixed 160px inside the column)',
            smallR.style['bottom'] === '241px' && rootR.style['bottom'] === '4px', smallR.style['bottom']);
    }
    /* #199 browser check (phone 915x412): the picture-in-picture button stands on the minimap's label line, partly above
     * its box (the phone has no shortcut row since 2026-12-12); 4x / 16x went above the box only, over that button */
    {
        /* (querySelectorAll: no drawn buttons in the groups, so drawnBox of 65ef53e042 finds none and moves nothing) */
        const mkEl = (r: Rect, extra?: Record<string, unknown>) => Object.assign({ style: {} as Record<string, string>, getBoundingClientRect: () => r, querySelectorAll: () => [] }, extra || {});
        const pip = mkEl(rect(850, 253, 46, 44), { id: 'lm-pip-btn', classList: { contains: () => false } });
        const mm = mkEl(rect(800, 286, 111, 122), { children: [pip] });
        const rootR = mkEl(rect(690, 180, 102, 228)), smallR = mkEl(rect(0, 0, 0, 0)), drawer = mkEl(rect(4, 360, 200, 50));
        const noop = () => { };
        const ctx: Record<string, unknown> = {
            innerWidth: 915, innerHeight: 412, rootR, smallR, drawer, prefs: { btnScale: 1 }, _lmmTouchOnly: false,
            document: { getElementById: (id: string) => (id === 'minimap-hud' ? mm : null) }, mobileSegments: () => [], tabletAware: noop, uiScaleSync: noop,
            layoutRefresh: noop, fitLeaderboard: noop, mbMod: () => ({ place: noop }), mmNeed: <T>(v: T) => v, rpWatch: noop
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(fnFrom(mob, 'function drawnBox(') + '\n' + fnFrom(mob, 'function repositionButtons('), ctx);
        vm.runInContext('repositionButtons()', ctx);
        check('#199 phone: 4x / 16x go above the picture-in-picture button that stands partly above the minimap (bottom 165px; 132px put them over it)',
            smallR.style['bottom'] === '165px', smallR.style['bottom']);
    }
    /* #199 browser check: the tooltip a press leaves on a shortcut button sits on the row, over its neighbours, and took
     * the next press on them (with a mouse during its fade, on a touch screen until another press) */
    {
        const css = fs.readFileSync(path.join(_root, 'LMexpress', 'css', 'ogario.v3.css'), 'utf8');
        check('#199 tooltips never take a press (pointer-events:none on .tooltip): a press on a button a tooltip covers reaches it',
            /(^|\n)\.tooltip\{[^}]*pointer-events:none/.test(css.replace(/\r/g, '')), 'no pointer-events:none in the .tooltip rule');
        /* #193 review 7657291984: YouTube's embedded player needs a viewport of at least 200 x 200 px; a 16:9 box in the
         * narrow (260 px) portrait chat is only 146 px tall, so the box keeps 200 px at least (the video letterboxed) */
        check('#193 chat YouTube box: at least 200 px tall (YouTube\'s minimum player viewport) also in a narrow chat',
            /(^|\n)\.lm-chat-yt-wrap\{[^}]*aspect-ratio:16\/9;[^}]*min-height:200px/.test(css.replace(/\r/g, '')), 'no min-height:200px in the .lm-chat-yt-wrap rule');
    }
    /* the minimap tap (the real tap-to-toggle section): it enlarges what is drawn small and shrinks what is
     * drawn enlarged. A flag kept from the last tap was the wrong way round after a HUD layout took the
     * minimap (its inline enlargement put aside) or a layout picked ended the boost: that tap did nothing */
    {
        const from = mob.indexOf('MINIMAP TAP-TO-TOGGLE'), to = mob.indexOf('/* HUD auto-fade removed', from);
        const sect = mob.slice(mob.lastIndexOf('/*', from), to);
        let tapFn: ((e: unknown) => void) | null = null, owned = false, boost = 0;
        const mm = { style: mkStyle(), dataset: {} as Record<string, string>, addEventListener: (t: string, f: (e: unknown) => void) => { if (t === 'touchstart') tapFn = f; } };
        const he = { owns: (id: string) => owned && id === 'minimap', boost: (_id: string, f: number) => { boost = f || 0; }, boosted: (id: string) => id === 'minimap' && boost > 0 };
        const ctx: Record<string, unknown> = {
            _lmmTouchOnly: true, Element: class { }, LMHudEditor: he, hudTaps() { }, repositionButtons() { }, uiScaleTf: (b: number) => 'scale(' + b + ')',
            setTimeout: () => 0, clearTimeout() { }, document: { getElementById: (id: string) => (id === 'minimap-hud' ? mm : null) }
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(helpers + sect, ctx);
        const tap = () => (tapFn as unknown as (e: unknown) => void)({ target: null, stopPropagation() { } });
        tap();
        const big = mm.style['transform'] === 'scale(1)';
        /* a HUD layout takes the minimap: its inline enlargement goes aside (stashInline) */
        owned = true; delete mm.style['transform'];
        tap();
        const layoutTap = boost === 2;
        /* a layout picked again (applyLayout empties the boosts) */
        boost = 0;
        tap();
        const afterPick = boost === 2;
        tap();
        const shrinks = boost === 0;
        check('phone minimap tap: enlarges what is drawn small also after a HUD layout took the minimap or a layout picked ended its boost (a kept flag made that tap do nothing), and shrinks what is enlarged',
            !!tapFn && big && layoutTap && afterPick && shrinks, JSON.stringify({ big, layoutTap, afterPick, shrinks, boost }));
    }
}

/* a mouse button bound to a command (MOUSE LEFT: split) in the chat (the real input-handlers.js window.onmousedown):
 * a click on chat box text (a nick, the scrollbar rail) or on a chat popup split while playing, as only links
 * and buttons were left out; a click on the game (the canvas) still splits */
{
    const ihSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'input', 'input-handlers.js'), 'utf8');
    type El = { tagName: string; id?: string; className?: string; parent?: El | undefined; closest?(sel: string): El | null };
    /* closest() for the selectors input-handlers uses: tag, #id, .class and "A > B" */
    const one = (e: El, s: string): boolean => s[0] === '#' ? e.id === s.slice(1) : s[0] === '.' ? (' ' + (e.className || '') + ' ').indexOf(' ' + s.slice(1) + ' ') >= 0 : e.tagName.toLowerCase() === s.toLowerCase();
    const matches = (e: El, sel: string): boolean => {
        const parts = sel.split('>').map((p) => p.trim());
        return parts.length === 2 ? one(e, parts[1]) && !!e.parent && one(e.parent, parts[0]) : one(e, parts[0]);
    };
    const el = (tagName: string, o: Partial<El>, parent?: El): El => {
        const e: El = Object.assign({ tagName, parent }, o);
        e.closest = (sel: string) => { for (let c: El | undefined = e; c; c = c.parent) if (sel.split(',').some((s) => matches(c!, s.trim()))) return c; return null; };
        return e;
    };
    const log: string[] = [];
    const winOn: Record<string, Array<() => void>> = {};
    const hkSetup = { inputClassName: 'custom-key-in', _lmShiftPending: '', getPressedKey: () => '', mouseKey: (w: number) => (w === 1 ? 'MOUSE LEFT' : '') };
    const c: Record<string, unknown> = {
        console, Object, Number, String, Math, isFinite, parseFloat, performance: { now: () => 1000 },
        setTimeout: () => 0, document: { hidden: false, addEventListener() { }, activeElement: null, getElementById: () => null },
        addEventListener(t: string, f: () => void) { (winOn[t] = winOn[t] || []).push(f); }, location: { pathname: '/' }, requestAnimationFrame: () => 0, screen: { height: 1000 },
        keyBlind: {}, hotkeys: { 'MOUSE LEFT': 'hk-split' },
        hotkeysCommand: { 'hk-split': { keyDown() { log.push('split'); }, keyUp: null } },
        hotkeysSetup: hkSetup,
        legendmod: { play: true, _lmSpecClickAt() { } }, application: { protocolMode: true, showMenu() { } }, drawRender: { resizeCanvas() { } },
        $: () => ({ is: () => false, hide() { }, length: 0 }), defaultmapsettings: {}, defaultSettings: {}, ogario: {}
    };
    c['window'] = c;
    vm.createContext(c);
    vm.runInContext(ihSrc, c);
    (c['_lmInitInputHandlers'] as () => void)();
    const down = c['onmousedown'] as (e: unknown) => void, up = c['onmouseup'] as (e: unknown) => void;
    const body = el('BODY', {});
    const chatBox = el('DIV', { id: 'chat-box' }, body);
    const row = el('DIV', { className: 'message' }, chatBox);
    const toasts = el('DIV', { id: 'toast-container' }, body);
    const popup = el('DIV', { className: 'toast toast-success' }, toasts);
    const targets: Array<[string, El]> = [
        ['nick', el('SPAN', { className: 'message-nick' }, row)],
        ['rail', el('DIV', { className: 'ps-scrollbar-y-rail' }, chatBox)],
        ['popup', el('SPAN', { className: 'message-text' }, popup)],
        /* #265 CRIT-INPUT-CONTROL-DESCENDANT: the text inside a HUD button (the camera row's Stop) */
        ['buttonText', el('SPAN', {}, el('BUTTON', {}, body))],
        ['canvas', el('CANVAS', { id: 'canvas' }, body)]
    ];
    const got: string[] = [];
    for (const [name, target] of targets) {
        log.length = 0;
        down({ which: 1, button: 0, target, preventDefault() { } });
        up({ which: 1, button: 0, target, preventDefault() { } });
        got.push(name + ':' + (log.join() || 'none'));
    }
    check('mouse hotkey: a click on chat box text, its scrollbar, a chat popup or the text inside a button runs no MOUSE LEFT command; a click on the game does',
        got.join(' ') === 'nick:none rail:none popup:none buttonText:none canvas:split', got.join(' '));
    /* #265 MED-HOTKEY-CAPTURE-LIFETIME: a bare modifier waiting on a hotkey field (bound on its keyup) is
     * forgotten when the window loses focus: the Alt keyup after Alt+Tab back bound ALT to the field */
    hkSetup._lmShiftPending = 'hk-feed';
    (winOn['blur'] || []).forEach((f) => f());
    check('hotkey field: a bare Shift / Ctrl / Alt waiting for its keyup is forgotten on blur (no binding from a keyup after Alt+Tab)',
        (winOn['blur'] || []).length > 0 && hkSetup._lmShiftPending === '', JSON.stringify({ blur: (winOn['blur'] || []).length, pending: hkSetup._lmShiftPending }));
}

/* LMEvents.api.sendChat (lib-guard.js): a chat 99 line that did not go out (delt.io takes none, sendMessage
 * gives false) is not sent: sendChat answered true with the relay closed, and on Expanding Land started
 * the 2 s window and kept an echo that never comes, as the chat box's line did before (310fb869ee) */
{
    const lg = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'boot', 'lib-guard.js'), 'utf8').replace(/\r\n/g, '\n');
    const from = lg.indexOf('/* LMEvents: hooks for user scripts'), to = lg.indexOf('/* _lmHooks:');
    let gameOk = false;
    const appObj: Record<string, unknown> & { _lmElSentChat?: ChatSentEcho[], _lmLegendChatLast?: number } = {
        lastMessageSentTime: 0, lmLegendChatTooSoon: () => false, sendChatMessage: () => false
    };
    const conn: Record<string, unknown> = { integrity: false, serverType: 'deltio', isLegendWorld: false, socket: {}, isSocketOpen: () => true, sendMessage: () => gameOk };
    const sObj: Record<string, unknown> = {
        console, Date, Object, String, WeakSet, DataView, ArrayBuffer, TextEncoder, $: () => ({ val: () => '' }), _lmElTeamChat: () => false,
        legendmod: conn, application: appObj
    };
    sObj['window'] = sObj;
    const sctx = vm.createContext(sObj);
    vm.runInContext(sendTr + sendLineSrc + 'application.buildChat99View = function ' + fnFrom(src, '        buildChat99View(text) {').trim().replace(/^buildChat99View/, '') + ';\nvar LM = legendmod;\n' +
        'application.createView = function (n) { return new DataView(new ArrayBuffer(n)); };', sctx);
    vm.runInContext(lg.slice(from, to), sctx);
    const api = (sObj['LMEvents'] as { api: { sendChat(t: string): boolean } }).api;
    const deltio = api.sendChat('hello');
    conn['serverType'] = 'expandingland'; conn['isLegendWorld'] = true;
    (sObj as { Date: DateConstructor }).Date = class extends Date { static override now() { return 1e13; } } as DateConstructor;
    const el = api.sendChat('hello');
    const elState = { last: appObj._lmLegendChatLast, echo: (appObj._lmElSentChat || []).length };
    gameOk = true;
    (sObj as { Date: DateConstructor }).Date = class extends Date { static override now() { return 2e13; } } as DateConstructor;
    const sent = api.sendChat('hello');
    check('LMEvents sendChat: a chat 99 line that did not go out (relay closed) is not sent: false, no 2 s window, no echo kept; one that went out is',
        deltio === false && el === false && !elState.last && elState.echo === 0 && sent === true && !!appObj._lmLegendChatLast && (appObj._lmElSentChat || []).length === 1,
        JSON.stringify({ deltio, el, elState, sent, last: appObj._lmLegendChatLast, echo: appObj._lmElSentChat }));
}

/* #253 ROOT-A01-01: LMEvents.api.sendChat is the chat box's own sender (the real lmSendChatLine, quiet). It had its
 * own copy that drifted: a script's "[tag]" invite went to public chat 99 and the relay, a line only chat 99 took
 * left lastMessageSentTime unset, and AgarTool never got a script's line. Each case: the chat box, then the API. */
{
    const lg = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'boot', 'lib-guard.js'), 'utf8').replace(/\r\n/g, '\n');
    let now = 1e6, clan = '', relayOk = true;
    const sent: string[] = [], warned: string[] = [];
    const appObj: Record<string, unknown> & { lastMessageSentTime: number } = {
        lastMessageSentTime: 0, lmLegendChatTooSoon: () => false, _lmRelayOpen: () => relayOk, socket: {},
        sendChatMessage: (_t: number, m: string) => { if (relayOk) { sent.push('relay101:' + m); appObj.lastMessageSentTime = now; } return relayOk; },
        buildChat99View: (m: string) => 'chat99:' + m
    };
    const conn: Record<string, unknown> = {
        integrity: false, serverType: 'agario', isLegendWorld: false, socket: {}, isSocketOpen: () => true,
        sendMessage: (v: string) => { sent.push(v); return true; },
        chat: {
            parseInvite: (t: string) => { const m = /^\[tag\](.+)$/.exec(t); return m ? { tag: 'tag', payload: m[1] } : null; },
            sendInvite: (tag: string, p: string) => { sent.push('invite47:' + tag + ':' + p); return true; }
        }
    };
    const sObj: Record<string, unknown> = {
        console, Object, String, Math, WeakSet, Promise,
        Date: class extends Date { static override now() { return now; } },
        $: () => ({ val: () => clan }), _lmElTeamChat: () => false,
        toastr: { warning: (t: string) => { warned.push(t); } }, _lmG1tag: (_a: unknown, t: string) => t,
        LMAgarTool: { status: () => ({ ready: true, room: 'r' }), sendChat: (t: string) => { if (!clan) return false; sent.push('agartool:' + t); return true; } },
        LM: conn, legendmod: conn, application: appObj
    };
    sObj['window'] = sObj;
    const sctx = vm.createContext(sObj);
    vm.runInContext(sendTr + sendLineSrc, sctx);
    vm.runInContext(lg.slice(lg.indexOf('/* LMEvents: hooks for user scripts'), lg.indexOf('/* _lmHooks:')), sctx);
    const api = (sObj['LMEvents'] as { api: { sendChat(t: string): boolean } }).api;
    const box = appObj['lmSendChatLine'] as (v: string, q?: boolean) => boolean;
    const one = (how: 'box' | 'api', line: string) => {
        sent.length = 0; now += 5000; appObj.lastMessageSentTime = 0;
        const ret = how === 'box' ? box.call(appObj, line) : api.sendChat(line);
        return JSON.stringify({ ret, sent: sent.slice(), stamped: appObj.lastMessageSentTime === now });
    };
    const cases: Record<string, [string, string]> = {};
    relayOk = true; clan = '';
    cases['S1 invite, relay open'] = [one('box', '[tag]ABC'), one('api', '[tag]ABC')];
    relayOk = false;
    cases['S2 plain line, relay closed'] = [one('box', 'hello'), one('api', 'hello')];
    clan = 'TAG';
    cases['S3 clan tag, AgarTool ready'] = [one('box', 'hello'), one('api', 'hello')];
    const differ = Object.keys(cases).filter((k) => cases[k]![0] !== cases[k]![1]);
    /* refused by the chat box's 500 ms window: the box warns, a script's line is only false */
    clan = ''; relayOk = true; now += 5000; appObj.lastMessageSentTime = now - 100; warned.length = 0;
    const boxSoon = box.call(appObj, 'again'), boxWarned = warned.length;
    now += 2000; appObj.lastMessageSentTime = now - 100; warned.length = 0;
    const apiSoon = api.sendChat('again'), apiWarned = warned.length;
    check('#253 ROOT-A01-01: LMEvents sendChat sends what the chat box sends (invite, chat 99 window stamp, AgarTool: 0/3 differ); refused in the 500 ms window without a warning',
        differ.length === 0 && boxSoon === false && boxWarned === 1 && apiSoon === false && apiWarned === 0,
        JSON.stringify({ differ, cases, boxSoon, boxWarned, apiSoon, apiWarned }));
    /* B13: an invite ([tag] ...) is in the 500 ms window like a plain line: it went out on every Enter */
    clan = ''; relayOk = true; sent.length = 0; warned.length = 0; now += 5000; appObj.lastMessageSentTime = 0;
    const inv1 = box.call(appObj, '[tag]ABC');
    now += 100;
    const inv2 = box.call(appObj, '[tag]ABC');
    now += 600;
    const inv3 = box.call(appObj, '[tag]ABC');
    check('B13: an invite sent again within 500 ms is refused with the slow-down warning and not sent; after the window it goes',
        inv1 === true && inv2 === false && inv3 === true && warned.length === 1 && sent.filter((x) => x.indexOf('invite47:') === 0).length === 2,
        JSON.stringify({ inv1, inv2, inv3, warned, sent }));
}

/* a video slot (chat-media.js setytNurl) keeps the video id of a YouTube link: only watch?v= was read, so a share
 * link (youtu.be/<id>) or a shorts link was sent as [yt]<link>[/yt], which parseMessage shows as text, not a video */
{
    const store: Record<string, unknown> = {};
    const input = { value: '' };
    const mObj: Record<string, unknown> = { console, String, Number, Object, RegExp, URL, decodeURIComponent };
    mObj['window'] = mObj; mObj['self'] = mObj;
    mObj['lmWinGet'] = (k: string) => store[k];
    mObj['lmWinSet'] = (k: string, v: unknown) => { store[k] = v; };
    mObj['lmUtil'] = testHelpers.realLmUtil({ getItem: () => null, setItem() { } });
    mObj['jQuery'] = mObj['$'] = (sel: string) => ({ val: () => (sel === '#yt1url' ? input.value : sel === '#clantag' ? 'TAG' : ''), length: 0 });
    const warned: string[] = [], chat: string[] = [];
    mObj['toastr'] = { warning: (m: string) => { warned.push(m); }, info: () => { } };
    mObj['lmT'] = (k: string) => k;
    mObj['application'] = { sendChatMessage: (_op: number, s: string) => { chat.push(s); } };
    const mctx = vm.createContext(mObj);
    vm.runInContext(mainAst.symbol('getParameterByName') + '\nwindow.getParameterByName = getParameterByName;', mctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'chat', 'chat-embeds.js'), 'utf8'), mctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'chat', 'chat-media.js'), 'utf8'), mctx);
    const setYt = (v: string): unknown => { input.value = v; (store['setyt1url'] as () => string)(); return store['yt1url']; };
    const got = [setYt('https://youtu.be/dQw4w9WgXcQ?si=abc'), setYt('https://www.youtube.com/watch?v=btPJPFnesV4&t=3'),
        setYt('https://youtube.com/shorts/UD-MkihnOXg'), setYt('vpoqWs6BuIY')];
    check('video slot: the id of a youtu.be, watch?v= or shorts link, or the id typed, is what goes into [yt]',
        got.join() === 'dQw4w9WgXcQ,btPJPFnesV4,UD-MkihnOXg,vpoqWs6BuIY', JSON.stringify(got));
    /* #146 LM-SOFT-MEDIA-01: only an id the chat shows as a video (11 characters, parseMessage) is kept: a 6, 10, 12
     * or 20 character id or plain text was stored and sent as [yt]text[/yt], shown as text; it changes nothing
     * (the slot keeps its video, one warning each); an empty field is the slot's default; a value stored by an
     * older version that no chat shows is not sent */
    const bad = ['https://youtu.be/abcdef', 'abcdefghij', 'abcdefghijkl', 'https://youtu.be/abcdefghijklmnopqrst', 'not a video'].map(setYt);
    const setWarnCount = warned.length;
    const empty = setYt('');
    store['yt2url'] = 'abcdef';
    (store['sendyt2'] as () => void)();
    (store['sendyt1'] as () => void)();
    check('#146 LM-SOFT-MEDIA-01 video slot: an id of 6, 10, 12 or 20 characters or plain text keeps the slot\'s video (a warning each); an empty field gives the default; a stored value no chat shows is not sent',
        bad.every((v) => v === 'vpoqWs6BuIY') && setWarnCount === 5 && warned.length === 6 && warned.every((w) => w === 'modules.chat.ytInvalid') && empty === 'dQw4w9WgXcQ' && chat.join() === '[yt]dQw4w9WgXcQ[/yt]',
        JSON.stringify({ bad, warned, empty, chat }));
    /* #146 RA-15-07: unrelated websites sharing a ?v= query or path segment are rejected as YouTube links */
    const foreignBefore = warned.length;
    const foreign = ['https://example.test/?v=abcdefghijk', 'https://evil.test/youtu.be/dQw4w9WgXcQ', 'https://evil.test/shorts/UD-MkihnOXg'].map(setYt);
    const nocookieOk = setYt('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    check('#146 RA-15-07 video slot: non-YouTube URLs with ?v= or path segments keep the slot unchanged and warn; youtube-nocookie works',
        foreign.every((v) => v === 'dQw4w9WgXcQ') && warned.length === foreignBefore + 3 && nocookieOk === 'dQw4w9WgXcQ',
        JSON.stringify({ foreign, warned: warned.slice(foreignBefore), nocookieOk }));

    /* #193 SH-R04: image slot validation (setpic1url) keeps supported hosts only + normalizes http->https */
    const picInput = { value: '' };
    const origDollar = mObj['$'];
    mObj['$'] = mObj['jQuery'] = (sel: string) => sel === '#pic1url' ? { val: () => picInput.value, length: 1 } : (origDollar as (s: string) => unknown)(sel);
    const setPic = (v: string): unknown => { picInput.value = v; (store['setpic1url'] as () => string)(); return store['pic1urlimg']; };
    const picBeforeWarn = warned.length;
    const okImg = setPic('http://i.ibb.co/AbC12xy/skin.webp');
    const badImgs = ['https://evil.example/a.png', 'javascript:alert(1)', 'not-a-url', 'https://i.imgur.com/abc.svg'].map(setPic);
    const emptyPic = setPic('');
    check('#193 SH-R04 image slot: accepts supported HTTPS/HTTP hosts, rejects invalid URLs without overwriting, warns imgInvalid, resets empty to default',
        okImg === 'https://i.ibb.co/AbC12xy/skin.webp' && badImgs.every((v) => v === okImg) && warned.length === picBeforeWarn + 4 &&
        warned.slice(picBeforeWarn).every((w) => w === 'modules.chat.imgInvalid') && emptyPic === 'https://i.imgur.com/RVBi3T1.gif',
        JSON.stringify({ okImg, badImgs, warned: warned.slice(picBeforeWarn), emptyPic }));

    /* #193 SH-R02: media shortcuts route over Agile opcode 47 (13/14) primary, Delta compat only when legacy peers exist, accurate failure warning */
    const agileMedia: Array<{ c: number; p: string }> = [], localDisplayed: string[] = [];
    let agileAllow = true, deltaPeers = false, legacyAllow = true;
    mObj['ogarioWS'] = { hasLegacyDeltaPeers: () => deltaPeers };
    mObj['application'] = {
        playerID: 42,
        sendAgileCommand: (c: number, p: string) => { if (!agileAllow) return false; agileMedia.push({ c, p }); return true; },
        sendChatMessage: (_op: number, s: string) => { if (!legacyAllow) return false; chat.push(s); return true; },
        displayChatMessage: (_t: string, _op: number, _id: number, m: string) => { localDisplayed.push(m); }
    };
    chat.length = 0;
    const warnMediaBefore = warned.length;
    const sentIconAgile = (store['sendicon1'] as () => boolean)();
    const sentYtAgile = (store['sendyt1'] as () => boolean)();
    const agileOnlyMediaOk = sentIconAgile === true && sentYtAgile === true && chat.length === 0 &&
        agileMedia.length === 2 && agileMedia[0]!.c === 13 && agileMedia[0]!.p === 'https://i.imgur.com/RVBi3T1.gif' &&
        agileMedia[1]!.c === 14 && agileMedia[1]!.p === 'dQw4w9WgXcQ' && localDisplayed.length === 2 && warned.length === warnMediaBefore;
    deltaPeers = true;
    chat.length = 0; agileMedia.length = 0;
    const sentMixedIcon = (store['sendicon1'] as () => boolean)();
    const sentMixedYt = (store['sendyt1'] as () => boolean)();
    const mixedMediaOk = sentMixedIcon === true && sentMixedYt === true && agileMedia.length === 2 && chat.length === 2;
    agileAllow = false; legacyAllow = false; deltaPeers = false;
    const failedIcon = (store['sendicon1'] as () => boolean)();
    const failedYt = (store['sendyt1'] as () => boolean)();
    const failReportedOk = failedIcon === false && failedYt === false && warned.length === warnMediaBefore + 2;
    check('#193 SH-R02 media shortcuts: Agile op 47 (13/14) primary without Delta leak, Delta compat when legacy peers exist, failure warning when disconnected',
        agileOnlyMediaOk && mixedMediaOk && failReportedOk,
        JSON.stringify({ agileOnlyMediaOk, mixedMediaOk, failReportedOk, warned: warned.slice(warnMediaBefore) }));

    /* owner 2026-12-11: a video shortcut needs no clan tag (as a picture): no "Due to spamming issues"
     * toast, the video goes over Agile op 47 (14) only, never as a Delta chat line */
    const tagDollar = mObj['$'] as (s: string) => unknown;
    mObj['$'] = mObj['jQuery'] = (sel: string) => sel === '#clantag' ? { val: () => '', length: 1 } : tagDollar(sel);
    const infos: string[] = [];
    mObj['toastr'] = { warning: (m: string) => { warned.push(m); }, info: (m: string) => { infos.push(m); } };
    mObj['Premadeletter39'] = 'TagReq';
    agileAllow = true; legacyAllow = true; deltaPeers = false;
    chat.length = 0; agileMedia.length = 0;
    const noTagWarnBefore = warned.length;
    const noTagYt = (store['sendyt1'] as () => boolean)();
    check('owner 12-11 video shortcut without a clan tag: sent over Agile op 47 (14), no tag toast, no Delta chat line',
        noTagYt === true && agileMedia.length === 1 && agileMedia[0]!.c === 14 && agileMedia[0]!.p === 'dQw4w9WgXcQ' &&
        chat.length === 0 && infos.length === 0 && warned.length === noTagWarnBefore,
        JSON.stringify({ noTagYt, agileMedia, chat, infos, warned: warned.slice(noTagWarnBefore) }));
}

/* chat pictures (parseMessage of app-chat-upload.js): the skin hosts (Imgur, Hizliresim, ImgBB,
 * Postimages) also as webp, the text around the picture kept and escaped; pictures off keeps only
 * the text; another host stays escaped text; imgurProxy sends an Imgur picture through the proxy */
{
    const pmSrc = mainAst.members('parseMessage') + ',\n' + mainAst.members('_lmChatText');
    const ms: Record<string, boolean> = { showChatImages: true, chatEmoticons: false, imgurProxy: false };
    const pmCtx = vm.createContext({
        defaultmapsettings: ms, String, window: {}, encodeURIComponent, location: { origin: 'https://agar.io' },
        _lmSkinRes: () => ({ resolve: (u: string) => ({ kind: 'proxy', cands: ['https://wsrv.nl/?url=' + u] }) })
    });
    const pm = vm.runInContext('({' + pmSrc + ',\n escapeHTML: function (t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); },\n' +
        ' parseEmoticons: function (t) { return t; }, _lmChatImgFallback: function () { }, _lmYtWatch: function () { this.ytWatched = (this.ytWatched || 0) + 1; } })', pmCtx) as { parseMessage: (s: string) => string; ytWatched?: number };
    const out1 = pm.parseMessage('look <b> [img]https://i.ibb.co/AbC12xy/my-skin.webp[/img] nice & big');
    check('chat picture: ImgBB webp shown, the text before and after kept and escaped',
        out1.indexOf('look &lt;b&gt; <img src="https://i.ibb.co/AbC12xy/my-skin.webp"') === 0 && / nice &amp; big$/.test(out1), out1);
    const out2 = pm.parseMessage('[img]https://i.postimg.cc/Xy12AbCd/skin.png[/img]');
    check('chat picture: a Postimages picture alone gives only the picture', /^<img src="https:\/\/i\.postimg\.cc\/Xy12AbCd\/skin\.png"[^>]*>$/.test(out2), out2);
    const out3 = pm.parseMessage('x [img]https://evil.example/a.png[/img]');
    check('chat picture: another host stays text', out3.indexOf('<img') < 0 && out3.indexOf('[img]') > 0, out3);
    ms['imgurProxy'] = true;
    const out4 = pm.parseMessage('[img]https://i.imgur.com/abcdefg.png[/img]');
    check('chat picture: imgurProxy keeps the proxy with the own URL as fallback',
        out4.indexOf('src="https://wsrv.nl/') > 0 && out4.indexOf('data-lm-fallback-src="https://i.imgur.com/abcdefg.png"') > 0, out4);
    ms['showChatImages'] = false;
    const out5 = pm.parseMessage('hi [img]https://i.imgur.com/abcdefg.png[/img] there');
    check('chat picture: pictures off keeps only the text around it', out5.indexOf('<img') < 0 && out5.indexOf('hi') === 0 && /there$/.test(out5), out5);
    check('chat picture: pictures off and no text gives nothing', pm.parseMessage('[img]https://i.imgur.com/abcdefg.png[/img]') === '');

    /* #193 SH-R01: YouTube embed sets strict-origin-when-cross-origin referrer policy, no height="auto" or ?vq=tiny, preserves surrounding text;
     * owner 12-11: no "Watch on YouTube" link under the embed, and the parsed (history) embed never autoplays */
    ms['showChatVideos'] = true;
    const ytOut = pm.parseMessage('look <b> [yt]dQw4w9WgXcQ[/yt] nice & loud');
    const ytEmbedOk = ytOut.indexOf('look &lt;b&gt; ') === 0 && / nice &amp; loud$/.test(ytOut) &&
        ytOut.indexOf('referrerpolicy="strict-origin-when-cross-origin"') !== -1 &&
        ytOut.indexOf('src="https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&amp;playsinline=1&amp;enablejsapi=1&amp;origin=https%3A%2F%2Fagar.io"') !== -1 &&
        (pm.ytWatched || 0) >= 1 &&
        ytOut.indexOf('watch?v=') === -1 && ytOut.indexOf('<a ') === -1 && ytOut.indexOf('lm-chat-yt-link') === -1 &&
        ytOut.indexOf('autoplay=1') === -1 && ytOut.indexOf('allow="accelerometer; autoplay;') !== -1 &&
        ytOut.indexOf('height="auto"') === -1 && ytOut.indexOf('vq=tiny') === -1;
    ms['showChatVideos'] = false;
    const ytOffOut = pm.parseMessage('look <b> [yt]dQw4w9WgXcQ[/yt] nice');
    const ytOffBare = pm.parseMessage('[yt]dQw4w9WgXcQ[/yt]');
    check('#193 SH-R01 chat YouTube embed: strict referrer policy fixes Error 153, no Watch on YouTube link, surrounding text preserved and disabled when off',
        ytEmbedOk && ytOffOut === 'look &lt;b&gt;  nice' && ytOffBare === '',
        JSON.stringify({ ytOut, ytOffOut, ytOffBare }));

    /* owner 12-11: a new live video autoplays muted (_lmYtAutoplay); the one that autoplayed before
     * goes back to its plain src unless the user is in it; other lines are unchanged */
    const mkFrame = (src: string) => {
        const attrs: Record<string, string> = { src, 'data-lm-yt-auto': '1' };
        return { attrs, getAttribute: (k: string) => attrs[k] ?? null, setAttribute: (k: string, v: string) => { attrs[k] = v; }, removeAttribute: (k: string) => { delete attrs[k]; } };
    };
    const oldF = mkFrame('https://www.youtube.com/embed/btPJPFnesV4?rel=0&playsinline=1&autoplay=1&mute=1');
    const focusF = mkFrame('https://www.youtube.com/embed/UD-MkihnOXg?rel=0&playsinline=1&autoplay=1&mute=1');
    const autoFrames = [oldF, focusF];
    const autoDoc: { activeElement: unknown; querySelectorAll(q: string): unknown[] } = {
        activeElement: focusF, querySelectorAll: (q: string) => q === 'iframe[data-lm-yt-auto], iframe[data-lm-yt-user]' ? autoFrames.filter((f) => 'data-lm-yt-auto' in f.attrs || 'data-lm-yt-user' in f.attrs) : []
    };
    const auto = vm.runInContext('({' + mainAst.members('_lmYtAutoplay') + '})', vm.createContext({ String, document: autoDoc })) as { _lmYtAutoplay(h: string): string };
    ms['showChatVideos'] = true;
    const liveOut = auto._lmYtAutoplay(pm.parseMessage('[yt]dQw4w9WgXcQ[/yt]'));
    const plainOut = auto._lmYtAutoplay('hello &amp; bye');
    /* #193 SH-V04 (review 7657291984): the user is in a player (kept): the new line does not autoplay (one playing video) */
    check('owner 12-11 chat YouTube autoplay: the previous autoplay stops, a focused player is left alone and then the new embed does not autoplay (#193 SH-V04), text lines unchanged',
        liveOut.indexOf('src="https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&amp;playsinline=1&amp;enablejsapi=1&amp;origin=https%3A%2F%2Fagar.io"') !== -1 &&
        liveOut.indexOf('autoplay=1') === -1 && liveOut.indexOf('data-lm-yt-auto') === -1 &&
        liveOut.indexOf('referrerpolicy="strict-origin-when-cross-origin"') !== -1 &&
        oldF.attrs['src'] === 'https://www.youtube.com/embed/btPJPFnesV4?rel=0&playsinline=1' && !('data-lm-yt-auto' in oldF.attrs) &&
        focusF.attrs['src'] === 'https://www.youtube.com/embed/UD-MkihnOXg?rel=0&playsinline=1&autoplay=1&mute=1' && focusF.attrs['data-lm-yt-user'] === '1' &&
        plainOut === 'hello &amp; bye',
        JSON.stringify({ liveOut, oldF: oldF.attrs, focusF: focusF.attrs, plainOut }));
    /* #193 SH-V02 (owner 2026-12-12): one playing video. The player the user clicked into is kept only while the
     * user is in it; after the user clicked away (blur) the next video stops it too, also a plain (history) player
     * the watcher marked data-lm-yt-user: its src is set again (a reload stops it) */
    const newF = mkFrame('https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&autoplay=1&mute=1');
    const userSrcSets: string[] = [];
    const userAttrs: Record<string, string> = { src: 'https://www.youtube.com/embed/9jK-NcRmVcw?rel=0&playsinline=1&enablejsapi=1', 'data-lm-yt-user': '1' };
    const userF = { attrs: userAttrs, getAttribute: (k: string) => userAttrs[k] ?? null,
        setAttribute: (k: string, v: string) => { if (k === 'src') userSrcSets.push(v); userAttrs[k] = v; }, removeAttribute: (k: string) => { delete userAttrs[k]; } };
    autoFrames.push(newF, userF);
    autoDoc.activeElement = null;
    const afterBlurOut = auto._lmYtAutoplay(pm.parseMessage('[yt]btPJPFnesV4[/yt]'));
    check('#193 SH-V02: after the user clicked away the next video stops the player the user had clicked into (and the previous autoplay) and autoplays muted itself; one playing video',
        afterBlurOut.indexOf('src="https://www.youtube.com/embed/btPJPFnesV4?rel=0&amp;playsinline=1&amp;autoplay=1&amp;mute=1&amp;enablejsapi=1&amp;origin=https%3A%2F%2Fagar.io" data-lm-yt-auto="1"') !== -1 &&
        newF.attrs['src'] === 'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1' && !('data-lm-yt-auto' in newF.attrs) &&
        focusF.attrs['src'] === 'https://www.youtube.com/embed/UD-MkihnOXg?rel=0&playsinline=1' && !('data-lm-yt-auto' in focusF.attrs) && !('data-lm-yt-user' in focusF.attrs) &&
        userSrcSets.length === 1 && userSrcSets[0] === 'https://www.youtube.com/embed/9jK-NcRmVcw?rel=0&playsinline=1&enablejsapi=1' && !('data-lm-yt-user' in userAttrs),
        JSON.stringify({ afterBlurOut, newF: newF.attrs, focusF: focusF.attrs, userAttrs, userSrcSets }));
    /* owner 2026-12-13: with sound by default once the page has had a user gesture (navigator.userActivation);
     * the next video stops a with-sound autoplay as it stops a muted one */
    const soundF = mkFrame('https://www.youtube.com/embed/UD-MkihnOXg?rel=0&playsinline=1&autoplay=1&mute=0');
    const soundDoc = { activeElement: null as unknown, querySelectorAll: (q: string) => q === 'iframe[data-lm-yt-auto], iframe[data-lm-yt-user]' ? [soundF].filter((f) => 'data-lm-yt-auto' in f.attrs) : [] };
    const autoSound = vm.runInContext('({' + mainAst.members('_lmYtAutoplay') + '})', vm.createContext({ String, document: soundDoc, navigator: { userActivation: { hasBeenActive: true } } })) as { _lmYtAutoplay(h: string): string };
    const soundOut = autoSound._lmYtAutoplay(pm.parseMessage('[yt]dQw4w9WgXcQ[/yt]'));
    const autoNoGesture = vm.runInContext('({' + mainAst.members('_lmYtAutoplay') + '})', vm.createContext({ String, document: { activeElement: null, querySelectorAll: () => [] }, navigator: { userActivation: { hasBeenActive: false } } })) as { _lmYtAutoplay(h: string): string };
    const mutedOut = autoNoGesture._lmYtAutoplay(pm.parseMessage('[yt]dQw4w9WgXcQ[/yt]'));
    check('owner 12-13 chat YouTube autoplay with sound after a user gesture, muted before one; the next video stops a with-sound autoplay',
        soundOut.indexOf('autoplay=1&amp;mute=0&amp;enablejsapi=1') !== -1 && soundOut.indexOf('mute=1') === -1 &&
        mutedOut.indexOf('autoplay=1&amp;mute=1&amp;enablejsapi=1') !== -1 &&
        soundF.attrs['src'] === 'https://www.youtube.com/embed/UD-MkihnOXg?rel=0&playsinline=1' && !('data-lm-yt-auto' in soundF.attrs),
        JSON.stringify({ soundOut, mutedOut, soundF: soundF.attrs }));

    /* #193 SH-V02 / SH-V03 (owner 2026-12-12): the chat players' watcher (_lmYtWatch). A focus into a chat player
     * marks it; a player that reports onError, or never answers the player API's handshake (10 tries, 1 s apart),
     * gets one Watch on YouTube link to the same video (noopener noreferrer, new tab); a player that answers, a
     * message of another origin, a removed or reloaded player, videos off or Streamer Mode get none */
    {
        const timers: Array<() => void> = [];
        const docL: Record<string, (e: unknown) => void> = {}, winL: Record<string, (e: unknown) => void> = {};
        const wmSettings: Record<string, boolean> = { showChatVideos: true };
        let streamerActive = false;
        const wdoc = {
            activeElement: null as unknown,
            addEventListener: (t: string, fn: (e: unknown) => void, cap?: boolean) => { if (t === 'load' && cap) docL[t] = fn; },
            querySelectorAll: () => allFrames,
            createElement: (tag: string) => { const a: Record<string, unknown> = { tag, attrs: {} as Record<string, string> }; a['setAttribute'] = (k: string, v: string) => { (a['attrs'] as Record<string, string>)[k] = v; }; return a; }
        };
        const allFrames: unknown[] = [];
        const mkWatchFrame = (id: string) => {
            const posts: Array<{ m: string; o: string }> = [];
            const kids: Array<Record<string, unknown>> = [];
            const box = { kids, querySelector: (q: string) => q === '.lm-chat-yt-fallback' ? kids.find((k) => k['className'] === 'lm-chat-yt-fallback') || null : null, appendChild: (n: Record<string, unknown>) => { kids.push(n); n['parentNode'] = { removeChild: (c: Record<string, unknown>) => { kids.splice(kids.indexOf(c), 1); } }; } };
            const attrs: Record<string, string> = { src: 'https://www.youtube.com/embed/' + id + '?rel=0&playsinline=1&enablejsapi=1&origin=https%3A%2F%2Fagar.io' };
            const f = { tagName: 'IFRAME', isConnected: true, attrs, box, posts, contentWindow: { postMessage: (m: string, o: string) => { posts.push({ m, o }); } },
                getAttribute: (k: string) => attrs[k] ?? null, setAttribute: (k: string, v: string) => { attrs[k] = v; },
                closest: (q: string) => q === '.lm-chat-yt-box' ? box : null };
            allFrames.push(f);
            return f;
        };
        const watcher = vm.runInContext('({' + mainAst.members('_lmYtWatch') + ',\n' + mainAst.members('_lmYtFallback') + '})', vm.createContext({
            String, JSON, WeakMap, defaultmapsettings: wmSettings, document: wdoc,
            setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; },
            window: { addEventListener: (t: string, fn: (e: unknown) => void) => { winL[t] = fn; }, lmT: (k: string) => k === 'modules.chat.ytWatch' ? 'Watch on YouTube' : k,
                LM: { ui: { streamer: { isActive: () => streamerActive } } } }
        })) as { _lmYtWatch(): void; _lmYtWatchOn?: boolean };
        const runTimers = () => { for (let n = 0; n < 50 && timers.length; n++) timers.shift()!(); };
        const yt = (f: { contentWindow: unknown }, data: string, origin = 'https://www.youtube.com') => winL['message']!({ origin, data, source: f.contentWindow });
        const linkOf = (f: { box: { kids: Array<Record<string, unknown>> } }) => f.box.kids.filter((k) => k['className'] === 'lm-chat-yt-fallback');
        watcher._lmYtWatch(); watcher._lmYtWatch();
        const once = !!docL['load'] && !!winL['message'] && !!winL['blur'] && watcher._lmYtWatchOn === true;
        /* answers: no link */
        const okF = mkWatchFrame('dQw4w9WgXcQ');
        docL['load']!({ target: okF });
        yt(okF, '{"event":"onReady","id":1,"channel":"widget"}');
        runTimers();
        const handshake = okF.posts.length === 1 && okF.posts[0]!.o === 'https://www.youtube.com' && /"event":"listening"/.test(okF.posts[0]!.m) && linkOf(okF).length === 0;
        /* onError (private, deleted, not embeddable): one link to the same video; a second error adds none;
         * an onError from another origin does nothing */
        const errF = mkWatchFrame('btPJPFnesV4');
        docL['load']!({ target: errF });
        yt(errF, '{"event":"onError","info":150,"id":2,"channel":"widget"}', 'https://evil.example');
        const foreignIgnored = linkOf(errF).length === 0;
        yt(errF, '{"event":"onError","info":150,"id":2,"channel":"widget"}');
        yt(errF, '{"event":"onError","info":150,"id":2,"channel":"widget"}');
        const errLinks = linkOf(errF);
        const errLink = errLinks[0] || {};
        const onErrorLink = errLinks.length === 1 && errLink['href'] === 'https://www.youtube.com/watch?v=btPJPFnesV4' && errLink['target'] === '_blank' &&
            errLink['rel'] === 'noopener noreferrer' && errLink['textContent'] === 'Watch on YouTube' &&
            (errLink['attrs'] as Record<string, string>)['data-i18n'] === 'modules.chat.ytWatch';
        /* refused or blocked (no answer): the link after the 10th try, never before */
        runTimers();
        const silentF = mkWatchFrame('UD-MkihnOXg');
        docL['load']!({ target: silentF });
        for (let n = 0; n < 9; n++) timers.shift()!();
        const noEarlyLink = linkOf(silentF).length === 0 && silentF.posts.length === 10;
        runTimers();
        const silentLink = linkOf(silentF).length === 1 && silentF.posts.length === 10 && linkOf(silentF)[0]!['href'] === 'https://www.youtube.com/watch?v=UD-MkihnOXg';
        /* removed before the end: no link; reloaded: the old tries stop (one chain per load) */
        const goneF = mkWatchFrame('9jK-NcRmVcw');
        docL['load']!({ target: goneF });
        goneF.isConnected = false;
        runTimers();
        const reF = mkWatchFrame('aaaaaaaaaaa');
        docL['load']!({ target: reF });
        docL['load']!({ target: reF });
        yt(reF, '{"event":"initialDelivery","id":6,"channel":"widget"}');
        runTimers();
        const lifecycle = linkOf(goneF).length === 0 && goneF.posts.length === 1 && linkOf(reF).length === 0 && reF.posts.length === 2 && timers.length === 0;
        /* videos off, Streamer Mode: no link */
        wmSettings['showChatVideos'] = false;
        const offF = mkWatchFrame('bbbbbbbbbbb');
        docL['load']!({ target: offF });
        yt(offF, '{"event":"onError","info":100,"id":7}');
        wmSettings['showChatVideos'] = true; streamerActive = true;
        const strF = mkWatchFrame('ccccccccccc');
        docL['load']!({ target: strF });
        yt(strF, '{"event":"onError","info":101,"id":8}');
        streamerActive = false;
        runTimers();
        const respected = linkOf(offF).length === 0 && linkOf(strF).length === 0;
        /* SH-V02: the focus goes into a chat player: it is marked for the next video */
        wdoc.activeElement = okF;
        winL['blur']!({});
        runTimers();
        const focusMarked = okF.attrs['data-lm-yt-user'] === '1';
        /* #193 SH-V05 (review 7657291984): a message counts only for the player's current load (its id) and only
         * onReady / initialDelivery end the tries. Two loads of one player (the same WindowProxy): an onError
         * with the first load's id, a message without an id, an unrelated event (infoDelivery, onStateChange)
         * of the current id: no link, the tries go on; the current id's onError: one link; a reload that then
         * answers onReady takes that link away. A ready of an earlier load does not end the new load's tries. */
        const v5F = mkWatchFrame('ddddddddddd');
        docL['load']!({ target: v5F }); /* id 9 */
        docL['load']!({ target: v5F }); /* id 10 */
        yt(v5F, '{"event":"onError","info":150,"id":9,"channel":"widget"}');
        yt(v5F, '{"event":"onError","info":150,"channel":"widget"}');
        yt(v5F, '{"event":"infoDelivery","info":{"currentTime":1},"id":10,"channel":"widget"}');
        yt(v5F, '{"event":"onStateChange","info":1,"id":10,"channel":"widget"}');
        yt(v5F, '{"event":"onReady","id":9,"channel":"widget"}');
        const staleIgnored = linkOf(v5F).length === 0;
        timers.shift()!(); timers.shift()!();
        const stillTrying = v5F.posts.length === 3;
        yt(v5F, '{"event":"onError","info":150,"id":10,"channel":"widget"}');
        const currentErr = linkOf(v5F).length === 1;
        runTimers();
        const errStopsTries = v5F.posts.length === 3 && timers.length === 0;
        docL['load']!({ target: v5F }); /* id 11 */
        yt(v5F, '{"event":"onReady","id":11,"channel":"widget"}');
        runTimers();
        const readyClears = linkOf(v5F).length === 0 && v5F.box.kids.length === 0;
        /* an onError after onReady (the player failed once ready) still gives the link, for its current id only */
        yt(v5F, '{"event":"onError","info":101,"id":10,"channel":"widget"}');
        const lateStale = linkOf(v5F).length === 0;
        yt(v5F, '{"event":"onError","info":101,"id":11,"channel":"widget"}');
        const lateErr = linkOf(v5F).length === 1;
        check('#193 SH-V05: a chat player\'s messages count only for its current load: stale error / ready ids, a missing id and other events change nothing; onReady / initialDelivery end the tries and take an earlier load\'s link away; the current onError (also after onReady) shows one link',
            staleIgnored && stillTrying && currentErr && errStopsTries && readyClears && lateStale && lateErr,
            JSON.stringify({ staleIgnored, stillTrying, currentErr, errStopsTries, readyClears, lateStale, lateErr, posts: v5F.posts.length, kids: v5F.box.kids.length }));
        check('#193 SH-V03: a chat player whose embed fails (onError, or no answer to the handshake) gets one Watch on YouTube link to the same video; none when it answers, for another origin, a removed or reloaded player, videos off or Streamer Mode; SH-V02: a focus into a player marks it',
            once && handshake && foreignIgnored && onErrorLink && noEarlyLink && silentLink && lifecycle && respected && focusMarked,
            JSON.stringify({ once, handshake, foreignIgnored, onErrorLink, noEarlyLink, silentLink, lifecycle, respected, focusMarked, errLinks }));
    }

    /* #193 SH-V01 (review 7644391626): media switched off after the lines came. The history (displayChatHistory)
     * parses such a line again with the settings of now: its text only; switched on again, the media come back
     * (the history's video never autoplays). Switching a setting off (app-menu.js) takes the media already shown
     * away at once (_lmHideChatMedia): the video's player is disposed with its box, the picture removed. */
    ms['showChatVideos'] = true; ms['showChatImages'] = true; ms['imgurProxy'] = false;
    const histLines = ['see [yt]dQw4w9WgXcQ[/yt] now', 'pic [img]https://i.imgur.com/abcdefg.png[/img] here', 'plain & text']
        .map((raw) => ({ nick: 'Bob', nickHtml: 'Bob', rawText: raw, messageHtml: pm.parseMessage(raw), message: raw }));
    const shownAtReceipt = histLines[0]!.messageHtml.indexOf('<iframe') !== -1 && histLines[1]!.messageHtml.indexOf('class="lm-chat-img"') !== -1;
    const appended: string[] = [];
    const hist = vm.runInContext('({' + mainAst.members('displayChatHistory') + '})', vm.createContext({
        String, $: (sel: string) => ({ append(h: string) { if (sel === '#messages') appended.push(h); return this; } })
    })) as { displayChatHistory(on: boolean): void };
    Object.assign(hist, { chatHistory: histLines, clearChatHistory() { }, escapeHTML: (t: string) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
        parseMessage: (t: string) => pm.parseMessage(t) });
    ms['showChatVideos'] = false; ms['showChatImages'] = false;
    hist.displayChatHistory(true);
    const offHist = appended.join('\n');
    const histOff = offHist.indexOf('<iframe') === -1 && offHist.indexOf('<img') === -1 && /see.*now/.test(offHist) && /pic.*here/.test(offHist) &&
        offHist.indexOf('plain &amp; text') !== -1;
    appended.length = 0;
    ms['showChatVideos'] = true; ms['showChatImages'] = true;
    hist.displayChatHistory(true);
    const onHist = appended.join('\n');
    const histOn = onHist.indexOf('<iframe') !== -1 && onHist.indexOf('autoplay=1') === -1 && onHist.indexOf('class="lm-chat-img"') !== -1;
    const removedEls: string[] = [];
    const node = (name: string, inner: unknown[] = []) => ({ name, querySelectorAll: () => inner, parentNode: { removeChild(n: { name: string }) { removedEls.push(n.name); } } });
    const liveFrame = { tagName: 'IFRAME', src: 'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&autoplay=1&mute=1', attrs: {} as Record<string, string>,
        setAttribute(k: string, v: string) { this.attrs[k] = v; }, parentNode: { removeChild() { } } };
    const ytBoxEl = node('ytbox', [liveFrame]), imgEl = node('img');
    const mediaRoot = { querySelectorAll: (q: string) => q === '.lm-chat-yt-box' ? [ytBoxEl] : q === 'img.lm-chat-img' ? [imgEl] : [] };
    const hider = vm.runInContext('({' + mainAst.members('_lmHideChatMedia') + ',\n' + mainAst.members('_lmDisposeChatMedia') + '})', vm.createContext({
        String, Array, document: { getElementById: (id: string) => id === 'chat-box' || id === 'toast-container' ? mediaRoot : null }
    })) as { _lmHideChatMedia(k: string): void };
    hider._lmHideChatMedia('video');
    const videosGone = liveFrame.attrs['src'] === 'about:blank' && removedEls.indexOf('ytbox') !== -1 && removedEls.indexOf('img') === -1;
    hider._lmHideChatMedia('image');
    const picturesGone = removedEls.indexOf('img') !== -1;
    const menuSrc = fs.readFileSync(path.join(_root, 'LMexpress/engine/core/app/app-menu.js'), 'utf8');
    const menuWired = /case 'showChatVideos':\s*case 'showChatImages':\s*if \(!checked && typeof this\._lmHideChatMedia === 'function'\)/.test(menuSrc);
    check('#193 SH-V01: media switched off after receipt: the history shows the text only (media again when on, no autoplay); switching off disposes of the shown videos and removes the shown pictures',
        shownAtReceipt && histOff && histOn && videosGone && picturesGone && menuWired,
        JSON.stringify({ shownAtReceipt, histOff, histOn, videosGone, picturesGone, menuWired, offHist }));
    /* #193 SH-V06 (review 7657291984): a line with text and a video or picture that came while they were off
     * (kept as its text, its shortcode in the raw text): the history shows its text while they stay off and its
     * media once they are on again; a media-only line that came while off gives nothing (it is never kept) */
    ms['showChatVideos'] = false; ms['showChatImages'] = false;
    const offLines = ['before [yt]btPJPFnesV4[/yt] after', 'pic [img]https://i.imgur.com/abcdefg.png[/img] here']
        .map((raw) => ({ nick: 'Ann', nickHtml: 'Ann', rawText: raw, messageHtml: pm.parseMessage(raw), message: raw }));
    const keptAsText = offLines[0]!.messageHtml.indexOf('<iframe') === -1 && /before/.test(offLines[0]!.messageHtml) && /after/.test(offLines[0]!.messageHtml) &&
        offLines[1]!.messageHtml.indexOf('<img') === -1 && pm.parseMessage('[yt]btPJPFnesV4[/yt]') === '' && pm.parseMessage('[img]https://i.imgur.com/abcdefg.png[/img]') === '';
    (hist as unknown as { chatHistory: unknown[] }).chatHistory = offLines;
    appended.length = 0;
    hist.displayChatHistory(true);
    const stillOff = appended.join('\n');
    const offStaysText = stillOff.indexOf('<iframe') === -1 && stillOff.indexOf('<img') === -1 && /before.*after/.test(stillOff) && /pic.*here/.test(stillOff);
    ms['showChatVideos'] = true; ms['showChatImages'] = true;
    appended.length = 0;
    hist.displayChatHistory(true);
    const nowOn = appended.join('\n');
    const offThenOn = nowOn.indexOf('embed/btPJPFnesV4?') !== -1 && nowOn.indexOf('autoplay=1') === -1 && /before/.test(nowOn) && /after/.test(nowOn) &&
        nowOn.indexOf('class="lm-chat-img"') !== -1 && /pic/.test(nowOn) && /here/.test(nowOn);
    check('#193 SH-V06: a text + video / picture line that came while media were off shows its media in the history once they are on again (no autoplay), its text while off; media-only lines that came while off are not kept',
        keptAsText && offStaysText && offThenOn, JSON.stringify({ keptAsText, offStaysText, offThenOn, nowOn }));
}
/* pictures off: the line keeps the text around the picture, and its bubble does not show the raw
 * [img] link (a shown picture has no bubble either); a plain line keeps its bubble */
{
    const b = boot();
    const ms = (b.ctx as unknown as { defaultmapsettings: Record<string, unknown> }).defaultmapsettings;
    ms['showChatImages'] = false; ms['chatEmoticons'] = false; ms['imgurProxy'] = false;
    vm.runInContext('(function () { var m = ({' + mainAst.members('parseMessage') + ',\n' + mainAst.members('_lmChatText') + '});\n' +
        ' application.parseMessage = m.parseMessage; application._lmChatText = m._lmChatText; application.parseEmoticons = function (t) { return t; }; })();', b.ctx);
    b.send('Bob', 'hi [img]https://i.imgur.com/abcdefg.png[/img] there');
    b.send('Ann', 'hello & bye');
    const map = b.bubbles();
    check('chat picture off: the text stays in the chat, no bubble with the [img] link; a plain line keeps its bubble',
        b.box.length === 2 && (b.box[0] || '').indexOf('[img]') === -1 && (b.box[0] || '').indexOf('hi') !== -1 &&
        !map.has('Bob') && map.has('Ann') && map.get('Ann')!.message === 'hello & bye',
        JSON.stringify({ box: b.box, hist: b.app.chatHistory }));
}

/* chat links (chat-embeds.js linkify / joinFromChat, used by _lmChatText): plain links open in a new tab,
 * party links/codes and server addresses are join links that ask first and join through _lmAcceptServer
 * (#party-token + #join-party-btn-2, #server-token + #server-join); other schemes and markup stay text */
{
    type Clicks = { fn: () => void };
    const vals: Record<string, string> = { '#nick': 'Me', '#clantag': '' };
    const clicked: string[] = [];
    const toasts: Array<{ html: string, accept: Clicks[], cleared: boolean }> = [];
    const jq = (sel: string) => {
        const o: Record<string, unknown> = {
            val: (v?: unknown) => v === undefined ? (vals[sel] || '') : (vals[sel] = String(v), o),
            first: () => o, trigger: () => o, click: () => { clicked.push(sel); return o; }
        };
        return o;
    };
    let replay = false;
    const lObj: Record<string, unknown> = {
        console, String, Number, Object, RegExp, URL, $: jq,
        lmReplayActive: () => replay, Premadeletter24: 'Accept', Premadeletter25: 'No way',
        legendmod: { socket: {}, _connectSeq: 1, ws: 'wss://a' }, application: {}
    };
    lObj['toastr'] = {
        warning: (html: string) => {
            const rec = { html, accept: [] as Clicks[], cleared: false };
            toasts.push(rec);
            const t = { 0: undefined, css: () => t, find: (s: string) => ({ attr() { }, click(fn: () => void) { if (s === '#acceptServer') rec.accept.push({ fn }); } }), rec };
            return t;
        },
        clear: (t: { rec: { cleared: boolean } }) => { t.rec.cleared = true; }
    };
    lObj['window'] = lObj; lObj['self'] = lObj;
    const lctx = vm.createContext(lObj);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'chat', 'chat-embeds.js'), 'utf8'), lctx);
    type LinkTarget = { kind: string, token?: string, href?: string, pass?: string };
    const chatApi = (lObj['LM'] as { chat: { linkify(raw: string, plain: (s: string) => string): string, linkTarget(t: string): LinkTarget | null, joinFromChat(t: string): boolean } }).chat;
    const lk = (s: string) => chatApi.linkify(s, (x: string) => '{' + x.replace(/</g, '&lt;') + '}');
    const kinds = ['https://example.com/a?b=1', 'https://agar.io/#ABC123', 'agar.io/#XYZ789', 'https://r.agar.io/?party=QWE456', '#PRT123',
        'wss://ffa.legendmod.ml:8080', 'https://agar.io/?sip=wss://ffa.legendmod.ml:8080&pass=tg', 'https://agar.io/#battle', '#lowerc']
        .map((s) => { const t = chatApi.linkTarget(s); return t ? t.kind + ':' + (t.token || t.href) + (t.pass ? '/' + t.pass : '') : 'text'; });
    check('chat links: a plain link, party links (#, ?party=, a #CODE) and server addresses (wss://, ?sip=) are told apart',
        kinds.join(' ') === 'url:https://example.com/a?b=1 party:ABC123 party:XYZ789 party:QWE456 party:PRT123 server:wss://ffa.legendmod.ml:8080 server:wss://ffa.legendmod.ml:8080/tg url:https://agar.io/#battle text',
        kinds.join(' '));
    const h1 = lk('see https://example.com/x. and <b>');
    check('chat links: a plain link opens in a new tab without the opener, the text around it goes through the line\'s own escaping',
        h1 === '{see }<a class="lm-chat-link" href="https://example.com/x" target="_blank" rel="noopener noreferrer">https://example.com/x</a>{. and &lt;b>}', h1);
    const h2 = lk('join agar.io/#ABC123 or wss://ffa.legendmod.ml:8080');
    check('chat links: a party link and a server address are join links (no href, no inline handler)',
        (h2.match(/data-lm-join="1"/g) || []).length === 2 && h2.indexOf('href') === -1 && h2.indexOf('onclick') === -1 && h2.indexOf('>agar.io/#ABC123</a>') > 0, h2);
    const h3 = lk('javascript:alert(1) data:text/html,x https://x.io/"onmouseover="alert(1) ftp://a.b');
    check('chat links: javascript:, data: and ftp: stay text; a quote ends a link, so no attribute is injected',
        (h3.match(/<a [^>]*>/g) || []).join() === '<a class="lm-chat-link" href="https://x.io/" target="_blank" rel="noopener noreferrer">' && h3.indexOf('{javascript:alert(1) data:text/html,x }') === 0 && h3.indexOf('{"onmouseover="alert(1) ftp://a.b}') > 0, h3);
    const many = lk(Array.from({ length: 9 }, (_v, i) => 'https://e.com/' + i).join(' '));
    check('chat links: at most 4 links in a line, the rest stays text', (many.match(/<a /g) || []).length === 4, many);
    check('chat links: a line without links is the plain text', lk('hi <3') === '{hi &lt;3}');
    /* the click asks first; only Accept joins, through the existing owners */
    check('chat join: a plain link asks nothing', chatApi.joinFromChat('https://example.com/') === false && toasts.length === 0);
    const asked = chatApi.joinFromChat('https://agar.io/#ABC123');
    check('chat join: a party link asks in a toast and joins nothing before Accept',
        asked === true && toasts.length === 1 && toasts[0].html.indexOf('ABC123') > 0 && toasts[0].html.indexOf('id="acceptServer"') > 0 && clicked.length === 0 && !vals['#party-token'],
        JSON.stringify({ toasts, clicked, vals }));
    toasts[0].accept[0].fn();
    check('chat join: Accept joins the party through #party-token and Join party (as _lmAcceptServer)',
        vals['#party-token'] === 'ABC123' && clicked.join() === '#join-party-btn-2', JSON.stringify({ clicked, vals }));
    clicked.length = 0;
    chatApi.joinFromChat('https://agar.io/?sip=wss://ffa.legendmod.ml:8080&pass=tg');
    check('chat join: a second question replaces the first', toasts.length === 2 && toasts[0].cleared);
    toasts[1].accept[0].fn();
    check('chat join: Accept of a ?sip= link joins the server through #server-token and Join, with its pass as the tag',
        vals['#server-token'] === 'wss://ffa.legendmod.ml:8080' && vals['#clantag'] === 'tg' && clicked.join() === '#server-join', JSON.stringify({ clicked, vals }));
    clicked.length = 0;
    toasts[1].accept[0].fn();
    check('chat join: Accept works once', clicked.length === 0);
    replay = true;
    check('chat join: nothing is asked while a replay plays', chatApi.joinFromChat('#PRT123') === false && toasts.length === 2);
    replay = false;
    chatApi.joinFromChat('#PRT123');
    (lObj['legendmod'] as { _connectSeq: number })._connectSeq = 2;
    toasts[2].accept[0].fn();
    check('chat join: Accept after the connection changed does nothing', clicked.length === 0);
    /* LM-B10: a ?sip= value is normalised only when it is a legacy agar.io server name
     * (live-arena-<id>.agar.io -> <id>); a full ws:// / wss:// address, and a host that merely holds
     * ".agar.io" or "live-arena-", reach #server-token unchanged (the old replace() on the whole value
     * gave wss://abc:443 and my.example.net); the pass is decoded once (%26, +) */
    const sipKinds = ['https://agar.io/?sip=wss://live-arena-abc.agar.io:443', 'https://agar.io/?sip=live-arena-abc123.agar.io',
        'https://agar.io/?sip=my.agar.io.example.net', 'https://agar.io/?sip=ws%3A%2F%2Flive-arena-x.tech.agar.io%3A80&pass=a%26b+c',
        'https://agar.io/?sip=wss://srv.example.net/live-arena-1.agar.io']
        .map((s) => { const t = chatApi.linkTarget(s); return t ? t.kind + ':' + (t.token || t.href) + (t.pass ? '/' + t.pass : '') : 'text'; });
    check('chat links LM-B10: ?sip= keeps a full ws/wss address and any other host unchanged, only live-arena-<id>.agar.io becomes <id>, the pass decoded',
        sipKinds.join(' ') === 'server:wss://live-arena-abc.agar.io:443 server:abc123 server:my.agar.io.example.net server:ws://live-arena-x.tech.agar.io:80/a&b c server:wss://srv.example.net/live-arena-1.agar.io',
        sipKinds.join(' '));
    /* the [srv] invite (MsgServCommandsreturner) takes the same token */
    const gpn = (name: string, url: string): string | null => {
        const r = new RegExp('[?&]' + name + '(=([^&#]*)|&|#|$)').exec(url);
        return !r ? null : !r[2] ? '' : decodeURIComponent(r[2].replace(/\+/g, ' '));
    };
    lObj['getParameterByName'] = gpn; lObj['MSGNICK'] = 'Bob';
    const srvTokens: string[] = [];
    for (const cmd of ['[srv]agar.io/?sip=wss://live-arena-abc.agar.io:443&pass=tg[/srv]', '[srv]agar.io/?sip=live-arena-abc123.agar.io[/srv]']) {
        lObj['MSGCOMMANDS'] = cmd;
        (lObj['LM'] as { chat: { parseServerCommand(): unknown } }).chat.parseServerCommand();
        const last = toasts[toasts.length - 1];
        clicked.length = 0;
        if (last && last.accept[0]) last.accept[0].fn();
        srvTokens.push(clicked.join() === '#server-join' ? vals['#server-token'] : 'not joined');
    }
    check('[srv] invite LM-B10: a full wss address joins unchanged, a legacy live-arena name as its id',
        srvTokens.join(' ') === 'wss://live-arena-abc.agar.io:443 abc123', srvTokens.join(' '));
    /* the end of a link: a sentence's . , ) ends it, a ")" that closes the link's own "(" stays */
    const h4 = lk('see https://en.wikipedia.org/wiki/A_(b)). or (https://x.io/a), https://agar.io/#ABC123.');
    check('chat links LM-B10: trailing . , ) are not part of a link, a balanced ")" of the link is',
        (h4.match(/href="[^"]*"/g) || []).join() === 'href="https://en.wikipedia.org/wiki/A_(b)",href="https://x.io/a"' && h4.indexOf('>agar.io/#ABC123</a>') === -1 &&
        h4.indexOf('>https://agar.io/#ABC123</a>{.}') > 0 && h4.indexOf('</a>{). or (}') > 0, h4);
    /* #146 RA-15-06: nested ?sip= allows valid ws/wss URL punctuation such as parentheses, while rejecting unsafe schemes */
    const sipParens = chatApi.linkTarget('https://agar.io/?sip=wss%3A%2F%2Fexample.test%2Fa_(b)');
    const sipUnsafe = chatApi.linkTarget('https://agar.io/?sip=javascript:alert(1)');
    check('chat links #146 RA-15-06: nested ?sip= preserves valid wss parentheses and rejects non-ws schemes',
        !!sipParens && sipParens.kind === 'server' && sipParens.token === 'wss://example.test/a_(b)' && (!sipUnsafe || sipUnsafe.kind === 'url'),
        JSON.stringify({ sipParens, sipUnsafe }));
}
/* the chat commands of other players (chat-embeds.js) show the sender's nick as it is, escaped once (the real
 * escaper and translations): the [srv] invite escaped it twice, so "A&B" was shown as "A&amp;B" */
{
    const nToasts: string[] = [];
    const nObj: Record<string, unknown> = {
        console, String, Number, Object, RegExp, URL, Math, isFinite, parseFloat, decodeURIComponent,
        $: (sel: string) => { const o: Record<string, unknown> = { val: () => (sel === '#nick' ? 'Me' : ''), first: () => o, click: () => o, attr: () => o }; return o; },
        Premadeletter22: 'Player', Premadeletter24: 'Accept', Premadeletter25: 'No way', Premadeletter67: 'invites',
        legendmod: { socket: {}, _connectSeq: 1, mapOffsetX: -7071, mapOffsetY: -7071 },
        application: { calculateMapSector: () => 'C3' },
        toastr: { warning: (h: string) => { nToasts.push(h); const t = { css: () => t, find: () => ({ attr() { }, click() { } }) }; return t; } }
    };
    nObj['window'] = nObj; nObj['self'] = nObj;
    nObj['lmWinGet'] = (k: string) => nObj[k]; nObj['lmWinSet'] = (k: string, v: unknown) => { nObj[k] = v; };
    const nctx = vm.createContext(nObj);
    i18n(nObj);
    for (const f of ['utils/html-escape.js', 'i18n/i18n-bridge.js', 'chat/chat-embeds.js']) vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', f), 'utf8'), nctx);
    vm.runInContext(mainAst.symbol('getParameterByName') + '\nwindow.getParameterByName = getParameterByName;', nctx);
    const nChat = (nObj['LM'] as { chat: { parseServerCommand(): unknown } }).chat;
    nObj['MSGNICK'] = 'A&B<i>'; nObj['MSGCOMMANDS'] = '[srv]agar.io/?sip=wss://x.y:1[/srv]';
    nChat.parseServerCommand();
    check('[srv] invite: the sender\'s nick is escaped once ("A&B<i>" shown as it is, not as "A&amp;B&lt;i&gt;")',
        nToasts.length === 1 && nToasts[0].indexOf('Player A&amp;B&lt;i&gt; invites') > 0, nToasts[0]);
    /* the one escaping owner (utils/html-escape.js, loaded above): escapeHtml for text and either quoted attribute,
     * escapeBasic for & < > only */
    const nEsc = (nObj['LM'] as { utils: { escapeHtml(v: unknown): string; escapeBasic(v: unknown): string } }).utils;
    const escOut = [nEsc.escapeHtml('<a title="x" alt=\'y\'>`&`</a>'), nEsc.escapeBasic('<b>"q" \'s\' & `t`</b>'),
        nEsc.escapeHtml(null), nEsc.escapeBasic(undefined), nEsc.escapeHtml(0)];
    check('html-escape: escapeHtml escapes & < > " \' ` and escapeBasic only & < >; null and undefined give ""',
        escOut[0] === '&lt;a title=&quot;x&quot; alt=&#39;y&#39;&gt;&#96;&amp;&#96;&lt;/a&gt;' && escOut[1] === '&lt;b&gt;"q" \'s\' &amp; `t`&lt;/b&gt;' &&
        escOut[2] === '' && escOut[3] === '' && escOut[4] === '0', JSON.stringify(escOut));
    /* i18n-bridge looks the escaper up when called: with LM.utils.escapeHtml/escapeBasic missing (failed or stale
     * html-escape.js) _lmxE still works and gives the same output */
    const savedEsc = { h: nEsc.escapeHtml, b: nEsc.escapeBasic };
    const lmxE = nObj['_lmxE'] as (k: string) => string;
    const withEsc = lmxE('<a "x" \'y\' `z` &>');
    delete (nEsc as Partial<typeof nEsc>).escapeHtml; delete (nEsc as Partial<typeof nEsc>).escapeBasic;
    const withoutEsc = lmxE('<a "x" \'y\' `z` &>');
    nEsc.escapeHtml = savedEsc.h; nEsc.escapeBasic = savedEsc.b;
    check('i18n-bridge _lmxE: escaper missing at call time gives the same output as with LM.utils.escapeHtml',
        withEsc === withoutEsc && withEsc.indexOf('&lt;a &quot;x&quot;') === 0, withEsc + ' | ' + withoutEsc);
    /* the admin's reconnect and a team mate's [DosAttack] put the nick into the text with replace(): a nick with
     * "$&" or "$$" was read as a replacement pattern ("$&x$$" was shown as "\u0001amp;x$") */
    const handle = (nObj['LM'] as { chat: { handleCommand(c: string, n: string, el: null, trusted: boolean): void; receiveAgileCommand(cmd: number, nick: string, p?: string): void } }).chat.handleCommand;
    const recvAgile = (nObj['LM'] as { chat: { receiveAgileCommand(cmd: number, nick: string, p?: string): void } }).chat.receiveAgileCommand;
    nToasts.length = 0;
    handle('https://agar.io/sip=151.80.91.73:1511', '$&x$$', null, true);
    const legacyAdminIgnored = nToasts.length === 0;
    handle('[DosAttack]100,200[/DosAttack]', '$&x$$', null, true);
    recvAgile(6, '$&x$$', 'EU-London');
    check('R03 admin reconnect + [DosAttack]: unauthenticated legacy sip reconnect ignored, Agile op 47 and [DosAttack] escape $&/$$ nick',
        legacyAdminIgnored && nToasts.length === 2 && nToasts.every((h) => h.indexOf('<b>$&amp;x$$</b>') !== -1), JSON.stringify(nToasts));
    nToasts.length = 0;
    handle('[tag]EVIL[/tag]', 'Stranger', null, false);
    handle('[url]https://example.com[/url]', 'Stranger', null, false);
    handle('[yut]https://youtu.be/dQw4w9WgXcQ[/yut]', 'Stranger', null, false);
    handle('[discord]https://discord.gg/test[/discord]', 'Stranger', null, false);
    handle('[srv]agar.io/?sip=wss://x.y:1[/srv]', 'Stranger', null, false);
    handle('[url]unclosed', 'Teammate', null, true);
    handle('[srv]agar.io/?sip=wss://x.y:1', 'Teammate', null, true);
    handle('prose [url]https://example.com[/url]', 'Teammate', null, true);
    nObj['MSGCOMMANDS'] = 'prose [srv]agar.io/?sip=wss://x.y:1[/srv]';
    (nObj['LM'] as { chat: { parseServerCommand(): unknown } }).chat.parseServerCommand();
    const blockedUntrusted = nToasts.length === 0;
    handle('[tag]ALLY[/tag]', 'Teammate', null, true);
    handle('[srv]agar.io/?sip=wss://x.y:1[/srv]', 'Teammate', null, true);
    const savedJQuery = nObj['$'];
    nObj['$'] = () => ({ val: () => undefined, length: 0, remove() { }, first() { return this; }, click() { }, attr() { return this; } });
    handle('[tag]NO_NICK_DOM[/tag]', 'Teammate', null, true);
    nObj['$'] = savedJQuery;
    const allowedTrustedTag = nToasts.length === 3 && nToasts[0]!.indexOf('ALLY') !== -1 && nToasts[1]!.indexOf('Teammate') !== -1 && nToasts[2]!.indexOf('NO_NICK_DOM') !== -1;
    check('#182 R05 chat-embeds trust boundary: untrusted/unclosed [tag]/[url]/[yut]/[discord]/[srv] blocked, trusted closed [tag]/[srv] and undefined #nick allowed',
        blockedUntrusted && allowedTrustedTag, JSON.stringify(nToasts));
}
/* #182 opcode 47 command migration: chat-commands (1..5) and admin disconnect2min/disconnectnow (6..7) dispatch exclusively via sendAgileCommand;
 * Hello never mutates #nick or submits Play without consent; lone surrogates/emojis remain bounded UTF-8 without throws. */
{
    const agileOut: Array<{ buf: ArrayBuffer; cmd: number; payload: string }> = [];
    let legacyChat101 = 0;
    let keySimCount = 0;
    const toastsCmd: Array<{ type: string; html: string }> = [];
    let nick = 'Me';
    let clanVal = 'T';
    let hudBg = 'url("orig.png")';
    let hudOpacity = '1';
    let submitCount = 0;
    let rejoinClicks = 0;
    let agileConnected = true;
    /* the engine hooks chat-embeds.js subscribes to (#193 SH-V07: worldFlush) */
    const hookOn: Record<string, (d: unknown) => void> = {};
    const cMain = { cMain: true };
    const cObj: Record<string, unknown> = {
        _lmHooks: { on: (n: string, fn: (d: unknown) => void) => { hookOn[n] = fn; }, off() { }, has: () => false, emit() { } },
        legendmod: cMain,
        console, String, Array, Number, Object, DataView, ArrayBuffer, Uint8Array, TextEncoder, TextDecoder, URL, Date, Math, RegExp, decodeURIComponent, encodeURIComponent,
        setTimeout: () => 1, clearTimeout() { },
        lmT: (k: string) => k,
        _lmxT: (k: string) => k,
        _lmxE: (k: string) => k,
        jQuery: {},
        KeyEvent: { simulate: () => { keySimCount++; } },
        newsubmit: () => { submitCount++; },
        settrolling: () => { },
        AdminRights: 1,
        Premadeletter22: 'Player', Premadeletter23: 'hide', Premadeletter24: 'Yes', Premadeletter25: 'No',
        Premadeletter26: 'name', Premadeletter27: 'troll', Premadeletter123: 'SERVER', Premadeletter39: 'TagReq',
        $: (sel: string) => {
            if (sel === '#nick') return { val: (v?: string) => (v !== undefined ? (nick = String(v), {}) : nick) };
            if (sel === '#clantag') return { val: () => clanVal };
            if (sel === '#top5-hud') return {
                length: 1, 0: { id: 'top5-hud' },
                css: (a: unknown, b?: unknown) => {
                    if (typeof a === 'string' && b !== undefined) { hudBg = String(b); return { css: (o: { opacity?: number }) => { if (o && o.opacity !== undefined) hudOpacity = String(o.opacity); } }; }
                    return a === 'background-image' ? hudBg : hudOpacity;
                }
            };
            if (sel === '#server-join') return { click: () => { rejoinClicks++; } };
            return { val: () => '', css: () => 'none', show: () => { }, attr: () => 'false', click: () => { } };
        },
        toastr: {
            info: (m: string) => { toastsCmd.push({ type: 'info', html: m }); return { css: () => ({}), find: () => ({ click: () => { }, attr: () => { } }) }; },
            warning: (m: string) => { toastsCmd.push({ type: 'warn', html: m }); return { css: () => ({}), find: () => ({ click: () => { }, attr: () => { } }) }; },
            success: (m: string) => { toastsCmd.push({ type: 'success', html: m }); return { css: () => ({}), find: () => ({ click: () => { }, attr: () => { } }) }; }
        },
        ogarioWS: {
            sendAltCmdNow: (buf: ArrayBuffer) => {
                if (!agileConnected) return false;
                const dv = new DataView(buf);
                const plen = dv.getUint8(2);
                const payload = new TextDecoder().decode(new Uint8Array(buf, 3, plen));
                agileOut.push({ buf, cmd: dv.getUint8(1), payload });
                return true;
            }
        }
    };
    cObj['window'] = cObj;
    cObj['lmWinGet'] = (k: string) => cObj[k]; cObj['lmWinSet'] = (k: string, v: unknown) => { cObj[k] = v; };
    cObj['application'] = Object.assign({
        lastSentClanTag: 'T',
        sendChatMessage: () => { legacyChat101++; }
    }, {});
    const cctx = vm.createContext(cObj);
    vm.runInContext(
        mainAst.symbol('getParameterByName') + '\nwindow.getParameterByName = getParameterByName;\n' +
        'application.socket = ogarioWS;\n' +
        'application.sendAgileCommand = ({' + mainAst.symbol('application/sendAgileCommand') + '}).sendAgileCommand;',
        cctx
    );
    for (const f of ['utils/html-escape.js', 'i18n/i18n-bridge.js', 'chat/chat-embeds.js', 'chat/chat-commands.js', 'admin/admin.js']) {
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', f), 'utf8'), cctx);
    }

    const msgCmd = cObj['LM'] as {
        chat: {
            sendCommand(c: string, o?: string): void;
            sendInvite(t: string, p: string): boolean;
            parseInvite(raw: string): { tag: string; payload: string } | null;
            isLegacyProtocolMessage(raw: string): boolean;
            msgcommand(n: number): void;
            receiveAgileCommand(c: number, n: string, p?: string, pid?: number): void;
            consumeAgileMediaSeen?(n: string, b: string): boolean;
        };
        admin: { disconnect2min(): void; disconnectnow(): void; banAdminKey?: (f?: boolean) => string };
    };
    for (const n of [1, 2, 3, 4, 6]) msgCmd.chat.msgcommand(n);
    msgCmd.admin.disconnect2min();
    msgCmd.admin.disconnectnow();
    const sentTypes = agileOut.map((x) => x.cmd).join(',');
    const adminPayloads = agileOut.slice(5).map((x) => x.payload).join(',');

    /* With server admin key set (>64B too), disconnect2min/disconnectnow attach "\t<key>" within 255B admin limit */
    const longAdmKey = 'adm_' + 'k'.repeat(70);
    msgCmd.admin.banAdminKey = () => longAdmKey;
    agileOut.length = 0;
    msgCmd.admin.disconnect2min();
    msgCmd.admin.disconnectnow();
    const adminAuthPayloadsOk = agileOut.length === 2 &&
        agileOut[0]!.payload === 'EU-London\t' + longAdmKey &&
        agileOut[1]!.payload === 'RU-Russia\t' + longAdmKey;

    /* Unavailable Agile warns without ever falling back to chat 101 or KeyEvent */
    agileConnected = false;
    const warnBefore = toastsCmd.length;
    msgCmd.chat.msgcommand(1);
    msgCmd.admin.disconnect2min();
    const unavailWarned = toastsCmd.length === warnBefore + 2 && toastsCmd.slice(warnBefore).every((t) => t.type === 'warn') && legacyChat101 === 0 && keySimCount === 0;

    /* Lone surrogates / emojis truncate cleanly to <= 64 UTF-8 bytes without throwing */
    agileConnected = true;
    agileOut.length = 0;
    const appSend = (cObj['application'] as { sendAgileCommand(c: number, p: string): boolean });
    const surrOk = appSend.sendAgileCommand(1, 'Bob\uD83D') && appSend.sendAgileCommand(2, '😀'.repeat(20)) &&
        agileOut.length === 2 && agileOut[0]!.payload === 'Bob\uFFFD' && Buffer.byteLength(agileOut[1]!.payload, 'utf8') <= 64;

    /* Receive opcode 47: Hello does NOT mutate #nick or call newsubmit(), Team5 banners HUD, 6 vs 7 distinct prompts */
    toastsCmd.length = 0;
    msgCmd.chat.receiveAgileCommand(1, 'Alice', '');
    const helloNonMutating = nick === 'Me' && submitCount === 0 && toastsCmd.length === 1 && toastsCmd[0]!.type === 'info' && toastsCmd[0]!.html.indexOf('Alice') !== -1;
    msgCmd.chat.receiveAgileCommand(2, 'Alice', '');
    const team5HudOk = hudBg.indexOf('icogeneral.gif') !== -1;
    msgCmd.chat.receiveAgileCommand(3, 'Alice', '');
    msgCmd.chat.receiveAgileCommand(4, 'Alice', '');
    msgCmd.chat.receiveAgileCommand(5, 'Alice', '');
    msgCmd.chat.receiveAgileCommand(6, 'AdminA', 'EU-London');
    msgCmd.chat.receiveAgileCommand(7, 'AdminA', 'RU-Russia');
    const consentToastsOk = toastsCmd.length === 6 &&
        toastsCmd[4]!.html.indexOf('data-lm-rejoin="2min"') !== -1 &&
        toastsCmd[4]!.html.indexOf('data-lm-rejoin-cd="120"') !== -1 &&
        toastsCmd[5]!.html.indexOf('data-lm-rejoin="now"') !== -1 &&
        rejoinClicks === 0;

    /* #182 disconnect2min countdown & consent behavior vs disconnectnow immediate reconnect */
    const cdIntervals = new Map<number, () => void>();
    let cdNextId = 1;
    const mkBtnMock = () => {
        const handlers: Array<() => void> = [];
        return {
            click: (fn?: () => void) => { if (fn) handlers.push(fn); else handlers.slice().forEach((f) => f()); },
            attr: () => ({}),
            text: () => ''
        };
    };
    const cdToasts: Array<{ rejoin: ReturnType<typeof mkBtnMock>; norejoin: ReturnType<typeof mkBtnMock>; cdAttr: string; cdText: string }> = [];
    (cObj['window'] as Record<string, unknown>)['setInterval'] = (fn: () => void) => { const id = cdNextId++; cdIntervals.set(id, fn); return id; };
    (cObj['window'] as Record<string, unknown>)['clearInterval'] = (id: number) => { cdIntervals.delete(id); };
    (cObj as Record<string, unknown>)['setInterval'] = (cObj['window'] as Record<string, unknown>)['setInterval'];
    (cObj as Record<string, unknown>)['clearInterval'] = (cObj['window'] as Record<string, unknown>)['clearInterval'];
    ((cObj['toastr'] as Record<string, unknown>)['warning'] as unknown) = (m: string) => {
        toastsCmd.push({ type: 'warn', html: m });
        const rec = { rejoin: mkBtnMock(), norejoin: mkBtnMock(), cdAttr: '120', cdText: '2:00' };
        if (m.indexOf('btn-lm-rejoin') !== -1) cdToasts.push(rec);
        return {
            css: () => ({
                find: (sel: string) => sel === '.btn-lm-rejoin' ? rec.rejoin
                    : sel === '.btn-lm-norejoin' || sel.indexOf('.btn-lm-norejoin') !== -1 ? rec.norejoin
                        : sel === '.lm-rejoin-cd' ? { text: (v: string) => { rec.cdText = v; }, attr: (_a: string, v: string) => { rec.cdAttr = v; } }
                            : { click: () => { }, attr: () => { } }
            })
        };
    };
    rejoinClicks = 0;
    msgCmd.chat.receiveAgileCommand(6, 'AdminA', 'EU-London');
    const rec2Min = cdToasts[cdToasts.length - 1]!;
    const tickAll = () => { cdIntervals.forEach((f) => f()); };
    tickAll(); /* 119s without click -> must NOT auto-reconnect */
    const cdTickedNoAuto = rec2Min.cdAttr === '119' && rec2Min.cdText === '1:59' && rejoinClicks === 0;
    rec2Min.rejoin.click(); /* accepted while 119s remain -> scheduled, not immediate */
    const cdAcceptedWaits = rejoinClicks === 0;
    for (let s = 0; s < 119; s++) tickAll();
    const cdExecutedAtZero = rejoinClicks === 1 && cdIntervals.size === 0;
    /* Cancel on .btn-lm-norejoin aborts countdown cleanly even if accepted earlier */
    msgCmd.chat.receiveAgileCommand(6, 'AdminA', 'EU-London');
    const rec2Cancel = cdToasts[cdToasts.length - 1]!;
    rec2Cancel.rejoin.click();
    rec2Cancel.norejoin.click();
    for (let s = 0; s < 120; s++) tickAll();
    const cdCancelWorks = rejoinClicks === 1 && cdIntervals.size === 0;
    /* Immediate reconnect (cmd 7) runs right on Accept */
    msgCmd.chat.receiveAgileCommand(7, 'AdminA', 'RU-Russia');
    cdToasts[cdToasts.length - 1]!.rejoin.click();
    const nowImmediateOk = rejoinClicks === 2 && consentToastsOk && cdTickedNoAuto && cdAcceptedWaits && cdExecutedAtZero && cdCancelWorks;

    /* R01 Invite migration (8..12) + Delta compatibility policy + Agile/Delta dedup */
    let hasDeltaPeers = false;
    const legacyInvitesSent: string[] = [];
    (cObj['ogarioWS'] as Record<string, unknown>)['hasLegacyDeltaPeers'] = () => hasDeltaPeers;
    (cObj['application'] as Record<string, unknown>)['sendChatMessage'] = (_t: number, m: string) => { legacyInvitesSent.push(m); return true; };
    agileOut.length = 0;
    const invAgileOnlyOk = msgCmd.chat.sendInvite('tag', 'ALLY') &&
        msgCmd.chat.sendInvite('url', 'https://example.com/a') &&
        msgCmd.chat.sendInvite('yut', 'https://youtu.be/dQw4w9WgXcQ') &&
        msgCmd.chat.sendInvite('discord', 'https://discord.gg/abc123') &&
        msgCmd.chat.sendInvite('srv', 'agar.io/?sip=wss://x.y:1') &&
        agileOut.map((x) => x.cmd).join(',') === '8,9,10,11,12' &&
        legacyInvitesSent.length === 0;
    hasDeltaPeers = true;
    agileOut.length = 0;
    legacyInvitesSent.length = 0;
    const invMixedOk = msgCmd.chat.sendInvite('url', 'https://example.com/b') &&
        msgCmd.chat.sendInvite('srv', 'agar.io/?sip=wss://x.y:2') &&
        agileOut.map((x) => x.cmd).join(',') === '9,12' &&
        legacyInvitesSent.length === 1 && legacyInvitesSent[0] === '[url]https://example.com/b[/url]';
    const toastBeforeInv = toastsCmd.length;
    msgCmd.chat.receiveAgileCommand(8, 'Ally', 'DEDUPTAG');
    msgCmd.chat.receiveAgileCommand(9, 'Ally', 'https://example.com/dedup');
    msgCmd.chat.receiveAgileCommand(10, 'Ally', 'https://youtu.be/dQw4w9WgXcQ');
    msgCmd.chat.receiveAgileCommand(11, 'Ally', 'https://discord.gg/abc123');
    msgCmd.chat.receiveAgileCommand(12, 'Ally', 'agar.io/?sip=wss://x.y:1');
    const invRecvCount = toastsCmd.length - toastBeforeInv;
    msgCmd.chat.receiveAgileCommand(8, 'Ally', 'DEDUPTAG'); /* same window duplicate suppressed */
    const invDedupOk = invRecvCount === 5 && toastsCmd.length - toastBeforeInv === 5;
    agileOut.length = 0;
    msgCmd.chat.sendCommand('toString');
    const protoCmdBlocked = agileOut.length === 0 && msgCmd.chat.sendInvite('constructor', 'abc') === false && agileOut.length === 0;
    const protoHelperOk = msgCmd.chat.isLegacyProtocolMessage('[tag]ALLY[/tag]') &&
        msgCmd.chat.isLegacyProtocolMessage('[DosAttack]1,2[/DosAttack]') &&
        !msgCmd.chat.isLegacyProtocolMessage('[img]https://example.com/a.png[/img]') &&
        !msgCmd.chat.isLegacyProtocolMessage('[yt]dQw4w9WgXcQ[/yt]') &&
        !msgCmd.chat.isLegacyProtocolMessage('hello world');

    /* #193 receiveAgileCommand(13/14): renders valid media once, rejects spoofed hosts/IDs, deduplicates mixed Agile+Delta */
    const mediaChatShown: string[] = [];
    (cObj['application'] as Record<string, unknown>)['displayChatMessage'] = (_t: string, _op: number, _id: number | null, m: string) => { mediaChatShown.push(m); };
    msgCmd.chat.receiveAgileCommand(13, 'Ally', 'https://i.imgur.com/abcdefg.png', 501);
    msgCmd.chat.receiveAgileCommand(13, 'Attacker', 'https://evil.example/bad.png', 502);
    msgCmd.chat.receiveAgileCommand(14, 'Ally', 'dQw4w9WgXcQ', 501);
    msgCmd.chat.receiveAgileCommand(14, 'Attacker', 'short6', 502);
    const agileMediaRecvOk = mediaChatShown.length === 2 &&
        mediaChatShown[0] === 'Ally: [img]https://i.imgur.com/abcdefg.png[/img]' &&
        mediaChatShown[1] === 'Ally: [yt]dQw4w9WgXcQ[/yt]' &&
        msgCmd.chat.consumeAgileMediaSeen!('Ally', '[yt]dQw4w9WgXcQ[/yt]') === true &&
        msgCmd.chat.consumeAgileMediaSeen!('Ally', '[yt]dQw4w9WgXcQ[/yt]') === false;
    /* #193 SH-V07 (review 7657291984): each copy pairs with one copy over the other relay. A A (Agile) then
     * B B (Delta) of a video sent twice: shown twice, not three times; both arrival orders; two senders with
     * the same nick (one copy each over both relays) are shown once each; a connection change forgets them
     * (no pairing across rooms); a copy older than the window pairs nothing */
    const seenChat = msgCmd.chat as typeof msgCmd.chat & { markAgileMediaSeen?(n: string, b: string): void; resetMediaSeen?(): void };
    const deltaShows = (nick: string, body: string) => { if (seenChat.consumeAgileMediaSeen!(nick, body)) return false; seenChat.markAgileMediaSeen!(nick, body); return true; };
    const V7 = '[yt]btPJPFnesV4[/yt]';
    if (seenChat.resetMediaSeen) seenChat.resetMediaSeen();
    let v7Shown = 0;
    msgCmd.chat.receiveAgileCommand(14, 'Twice', 'btPJPFnesV4', 601); msgCmd.chat.receiveAgileCommand(14, 'Twice', 'btPJPFnesV4', 601);
    const aaShown = mediaChatShown.length;
    v7Shown += deltaShows('Twice', V7) ? 1 : 0; v7Shown += deltaShows('Twice', V7) ? 1 : 0;
    const aabbOk = v7Shown === 0;
    /* Delta first, then Agile */
    v7Shown = 0;
    v7Shown += deltaShows('Rev', V7) ? 1 : 0; v7Shown += deltaShows('Rev', V7) ? 1 : 0;
    const revBefore = mediaChatShown.length;
    msgCmd.chat.receiveAgileCommand(14, 'Rev', 'btPJPFnesV4', 602); msgCmd.chat.receiveAgileCommand(14, 'Rev', 'btPJPFnesV4', 602);
    const bbaaOk = v7Shown === 2 && mediaChatShown.length === revBefore;
    /* two players named Same: each sends over both relays (Agile, Agile, Delta, Delta) */
    const sameBefore = mediaChatShown.length;
    msgCmd.chat.receiveAgileCommand(14, 'Same', 'btPJPFnesV4', 603); msgCmd.chat.receiveAgileCommand(14, 'Same', 'btPJPFnesV4', 604);
    v7Shown = 0;
    v7Shown += deltaShows('Same', V7) ? 1 : 0; v7Shown += deltaShows('Same', V7) ? 1 : 0;
    const sameNickOk = mediaChatShown.length - sameBefore === 2 && v7Shown === 0;
    /* a connection change of the main connection (worldFlush, connection level): nothing pairs across it */
    msgCmd.chat.receiveAgileCommand(14, 'Room', 'btPJPFnesV4', 605);
    const flushFn = hookOn['worldFlush'];
    /* another connection's flush (a unit) or a packet-level flush keeps them */
    if (flushFn) { flushFn({ conn: {}, connectionLevel: true }); flushFn({ conn: cMain, connectionLevel: false }); }
    const keptOther = seenChat.consumeAgileMediaSeen!('Room', V7) === true;
    msgCmd.chat.receiveAgileCommand(14, 'Room', 'btPJPFnesV4', 605);
    if (flushFn) flushFn({ conn: cMain, connectionLevel: true });
    const roomOk = !!flushFn && keptOther && deltaShows('Room', V7) === true;
    if (seenChat.resetMediaSeen) seenChat.resetMediaSeen();
    /* #229 F7: a Multibox P2 sends: the Delta line carries the P2 profile nick, the Agile copy the relay's nick */
    const p2Before = mediaChatShown.length;
    msgCmd.chat.receiveAgileCommand(13, 'MainNick', 'https://i.imgur.com/p2pairs.png', 606);
    const p2Ok = mediaChatShown.length - p2Before === 1 && deltaShows('UnitTwo', '[img]https://i.imgur.com/p2pairs.png[/img]') === false;
    if (seenChat.resetMediaSeen) seenChat.resetMediaSeen();
    check('#229 F7: the Delta copy of a Multibox P2 picture (P2 profile nick) pairs with its Agile copy (relay nick): shown once', p2Ok);
    check('#193 SH-V07: Agile / Delta media copies pair one to one (A A B B shown twice, both orders), same-nick senders each shown once, a connection change forgets the copies',
        aaShown >= 2 && aabbOk && bbaaOk && sameNickOk && roomOk,
        JSON.stringify({ aaShown, aabbOk, bbaaOk, sameNickOk, roomOk, hasHook: !!flushFn }));

    /* a muted chat user (by its id or its nick) sends no prompt, invite, Hello, banner or media through
     * op 47 either: its chat lines, pictures, videos and drawings are already held back */
    const appMute = cObj['application'] as Record<string, unknown>;
    const savedUserMuted = appMute['isChatUserMuted'], savedNickMuted = appMute['isChatNickMuted'];
    appMute['isChatUserMuted'] = (id: unknown) => id === 913;
    appMute['isChatNickMuted'] = (_id: unknown, n: string) => n === 'MutedNick';
    const muteToastsBefore = toastsCmd.length, muteMediaBefore = mediaChatShown.length, muteHudBefore = hudBg;
    hudBg = '';
    for (const [c, p] of [[1, ''], [2, ''], [3, ''], [4, ''], [5, ''], [6, 'EU-London'], [7, 'RU-Russia'], [8, 'MUTETAG'],
        [9, 'https://example.com/muted'], [10, 'https://youtu.be/btPJPFnesV4'], [11, 'https://discord.gg/muted1'],
        [12, 'agar.io/?sip=wss://m.u:1'], [13, 'https://i.imgur.com/mutedim.png'], [14, 'btPJPFnesV4']] as Array<[number, string]>) {
        msgCmd.chat.receiveAgileCommand(c, 'ById', p, 913);
        msgCmd.chat.receiveAgileCommand(c, 'MutedNick', p, 914);
        msgCmd.chat.receiveAgileCommand(c, 'MutedNick', p);
    }
    const mutedSilent = toastsCmd.length === muteToastsBefore && mediaChatShown.length === muteMediaBefore && hudBg === '';
    msgCmd.chat.receiveAgileCommand(9, 'Unmuted', 'https://example.com/unmuted', 915);
    const unmutedShown = toastsCmd.length === muteToastsBefore + 1;
    hudBg = muteHudBefore;
    appMute['isChatUserMuted'] = savedUserMuted; appMute['isChatNickMuted'] = savedNickMuted;
    check('op 47 from a muted chat user (id or nick): none of the 14 commands, prompts, invites or media is shown; an unmuted sender still is',
        mutedSilent && unmutedShown, JSON.stringify({ toasts: toastsCmd.slice(muteToastsBefore), media: mediaChatShown.slice(muteMediaBefore), hudBg }));

    check('#182 op 47 commands + R01 invites + #193 media cmds (chat-commands + admin + chat-embeds): all 14 commands/invites/media route cleanly over Agile op 47, Delta compat only when legacy peers exist, server admin key framing, disconnect2min 120s countdown vs disconnectnow immediate, non-mutating Hello, unavailable warning, zero chat/KeyEvent leaks',
        sentTypes === '1,2,3,4,5,6,7' && adminPayloads === 'EU-London,RU-Russia' && adminAuthPayloadsOk && unavailWarned && surrOk && helloNonMutating && team5HudOk && nowImmediateOk && invAgileOnlyOk && invMixedOk && invDedupOk && protoCmdBlocked && protoHelperOk && agileMediaRecvOk,
        JSON.stringify({ sentTypes, adminPayloads, adminAuthPayloadsOk, unavailWarned, surrOk, helloNonMutating, team5HudOk, nowImmediateOk, consentToastsOk, cdTickedNoAuto, cdAcceptedWaits, cdExecutedAtZero, cdCancelWorks, legacyChat101, keySimCount, invAgileOnlyOk, invMixedOk, invDedupOk, protoCmdBlocked, protoHelperOk, agileMediaRecvOk, mediaChatShown }));

    /* owner 12-12: no invite or command needs a clan tag (the "Due to spamming issues" block is gone) */
    const appRec = cObj['application'] as Record<string, unknown>;
    const savedClan = clanVal, savedLast = appRec['lastSentClanTag'], savedConn = agileConnected;
    clanVal = ''; appRec['lastSentClanTag'] = ''; agileConnected = true; hasDeltaPeers = false;
    agileOut.length = 0; legacyInvitesSent.length = 0;
    const noTagToastBefore = toastsCmd.length;
    const noTagYut = msgCmd.chat.sendInvite('yut', 'https://youtu.be/btPJPFnesV4');
    const noTagUrl = msgCmd.chat.sendInvite('url', 'https://example.com/c');
    msgCmd.chat.sendCommand('Hello', '');
    const noTagToasts = toastsCmd.slice(noTagToastBefore);
    clanVal = savedClan; appRec['lastSentClanTag'] = savedLast; agileConnected = savedConn;
    check('owner 12-12 without a clan tag: [yut] (10), [url] (9) and Hello (1) go over Agile op 47 with no Delta line and no tag toast',
        noTagYut === true && noTagUrl === true && agileOut.map((x) => x.cmd).join(',') === '10,9,1' && legacyInvitesSent.length === 0 &&
        noTagToasts.every((t) => t.html.indexOf('TagReq') === -1),
        JSON.stringify({ noTagYut, noTagUrl, sent: agileOut.map((x) => x.cmd), legacyInvitesSent, noTagToasts }));

    /* R01 enterChatMessage routes structured invites via sendInvite instead of chat 99 / AgarTool */
    const ecmSrc = mainAst.members('enterChatMessage');
    let invBoxVal = '[tag]ALLY[/tag]';
    let inv99Calls = 0, invAtCalls = 0;
    const invRouted: Array<[string, string]> = [];
    let sendInvRet = true;
    const invStateCtx: Record<string, unknown> = {
        console, Date, Math, String, Number,
        $: (sel: string) => sel === '#message-box' ? { is: () => true, hide() { } }
            : sel === '#message' ? { val: (v?: string) => v !== undefined ? (invBoxVal = v) : invBoxVal, blur() { } }
                : { val: () => '' },
        toastr: { warning() { } },
        _lmG1tag: (_a: unknown, t: string) => t,
        _lmElTeamChat: () => false,
        legendmod: { _connectSeq: 1, sendMessage: () => { inv99Calls++; return true; }, isSocketOpen: () => true },
        LM: {
            isLegendWorld: false, integrity: false, serverType: 'agar',
            chat: {
                parseInvite: msgCmd.chat.parseInvite,
                sendInvite: (t: string, p: string) => { invRouted.push([t, p]); return sendInvRet; }
            }
        },
        LMAgarTool: { sendChat: () => { invAtCalls++; return true; }, status: () => ({ ready: true, room: 'r' }) },
        application: {
            lastMessageSentTime: 0, lmLegendChatTooSoon: () => false, _lmRelayOpen: () => true, socket: {},
            buildChat99View: () => ({}), sendChatMessage: () => { inv99Calls++; return true; }, _lmSendTranslated: () => null
        }
    };
    invStateCtx['window'] = invStateCtx;
    vm.createContext(invStateCtx);
    vm.runInContext(sendLineSrc + '(application.enterChatMessage = function ' + ecmSrc.replace(/^enterChatMessage/, '') + '); application.enterChatMessage();', invStateCtx);
    const invClearedOk = invBoxVal === '' && invRouted.length === 1 && invRouted[0]![0] === 'tag' && invRouted[0]![1] === 'ALLY' && inv99Calls === 0 && invAtCalls === 0;
    invBoxVal = '[url]https://example.com/z[/url]';
    (invStateCtx['application'] as { lastMessageSentTime: number }).lastMessageSentTime = 0; /* the first invite started the 500 ms window */
    sendInvRet = false;
    vm.runInContext('application.enterChatMessage();', invStateCtx);
    const invKeptOnFail = invBoxVal === '[url]https://example.com/z[/url]' && invRouted.length === 2;
    check('R01 enterChatMessage: structured invites route through LM.chat.sendInvite without public chat 99 / AgarTool fan-out and preserve input on failure',
        invClearedOk && invKeptOnFail, JSON.stringify({ invClearedOk, invKeptOnFail, invBoxVal, invRouted, inv99Calls, invAtCalls }));
}

/* R02 ordinary chat transmission accuracy: sendChatMessage checks sendBuffer() boolean return and _lmRelayOpen honors canSendChat() */
{
    const scmSrc = mainAst.members('sendChatMessage');
    const roSrc = mainAst.members('_lmRelayOpen');
    let canChat = false, sendBufRet = true, partial = false, bufCalls = 0;
    const warned: string[] = [];
    const relayWrap = { readyState: 1, OPEN: 1, isFake: true, canSendChat: () => canChat, chatSendPartial: () => partial };
    const scmCtx: Record<string, unknown> = {
        console, Date, Math, DataView, ArrayBuffer,
        LM: { isLegendWorld: false, teamChat: false },
        _lmElTeamChat: () => false,
        legendmod: { isSocketOpen: () => false },
        ogarcopythelb: { nick: 'Sender' },
        profiles: [],
        getActiveSpect: () => null,
        toastr: { warning(t: string) { warned.push(t); } },
        _lmG1tag: (_a: unknown, t: string) => t,
        ogarioWS: relayWrap,
        application: {
            lastMessageSentTime: 0,
            playerID: 7,
            socket: relayWrap,
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendBuffer: () => { bufCalls++; return sendBufRet; },
            _lmSendTranslated: () => null,
            lmLegendChatTooSoon: () => false
        }
    };
    scmCtx['window'] = scmCtx;
    vm.createContext(scmCtx);
    vm.runInContext('application._lmRelayOpen = function ' + roSrc.replace(/^_lmRelayOpen/, '') + '; application.sendChatMessage = function ' + scmSrc.replace(/^sendChatMessage/, '') + ';', scmCtx);
    const scmApp = scmCtx['application'] as { lastMessageSentTime: number; sendChatMessage(t: number, m: string): boolean };
    const blockedByCanChat = scmApp.sendChatMessage(101, 'hello') === false && scmApp.lastMessageSentTime === 0;
    canChat = true; sendBufRet = false;
    const blockedBySendBuf = scmApp.sendChatMessage(101, 'hello') === false && scmApp.lastMessageSentTime === 0;
    sendBufRet = true;
    const sentWhenDelivered = scmApp.sendChatMessage(101, 'hello') === true && scmApp.lastMessageSentTime > 0 && warned.length === 0;
    /* #237 review 7696426429 R237-05: a line some relays took before a needed one failed (the wrapper's chatSendPartial)
     * went out: sent (true, the 500 ms window starts, the typed text goes), once (no automatic resend), and the player
     * is told it may have reached only some teammates. Refused before any send (sendBuffer false): not sent, no such
     * warning. A manual retry is an ordinary new line: within 500 ms refused, after it sent again */
    scmApp.lastMessageSentTime = 0; partial = true; bufCalls = 0; warned.length = 0;
    const partialSent = scmApp.sendChatMessage(101, 'hello') === true && scmApp.lastMessageSentTime > 0 && bufCalls === 1 &&
        warned.join() === 'game1.chat.partialSent';
    const retrySoon = scmApp.sendChatMessage(101, 'hello') === false && bufCalls === 1;
    scmApp.lastMessageSentTime = 0; partial = false; warned.length = 0;
    const retryLater = scmApp.sendChatMessage(101, 'hello') === true && bufCalls === 2 && warned.length === 0;
    scmApp.lastMessageSentTime = 0; partial = true; sendBufRet = false; warned.length = 0;
    const refusedNoPartial = scmApp.sendChatMessage(101, 'hello') === false && scmApp.lastMessageSentTime === 0 && warned.length === 0;
    check('R02 sendChatMessage & _lmRelayOpen: false transmission prevents cooldown activation and returns false until sendBuffer delivers; #237 R237-05: a partial send counts as sent once, with a warning and no automatic resend',
        blockedByCanChat && blockedBySendBuf && sentWhenDelivered && partialSent && retrySoon && retryLater && refusedNoPartial,
        JSON.stringify({ blockedByCanChat, blockedBySendBuf, sentWhenDelivered, partialSent, retrySoon, retryLater, refusedNoPartial, warned }));

    /* #237 review 7701309747 R237-06: the partial-send warning only presents a committed outcome. With the real
     * enterChatMessage, lmSendChatLine, sendChatMessage and _lmRelayOpen, a warning that throws (fault injection)
     * must not keep the typed text or skip the history line of a line that went out; an ordinary refusal keeps
     * the text with the "not connected" warning and records nothing */
    const ecm6 = mainAst.members('enterChatMessage');
    let box6 = 'partial line', boxShown6 = true, throwWarn = false, buf6 = 0, buf6Ret = true, partial6 = true;
    const warned6: string[] = [];
    const wrap6 = { readyState: 1, OPEN: 1, isFake: true, canSendChat: () => true, chatSendPartial: () => partial6 };
    const ctx6: Record<string, unknown> = {
        console, Date, Math, String, Number, DataView, ArrayBuffer,
        $: (sel: string) => sel === '#message-box' ? { is: () => boxShown6, hide() { boxShown6 = false; }, show() { boxShown6 = true; } }
            : sel === '#message' ? { val: (v?: string) => v !== undefined ? (box6 = v) : box6, blur() { }, focus() { } }
                : { val: () => 'TAG' },
        toastr: { warning(t: string) { warned6.push(t); if (throwWarn) throw new Error('toast failed'); } },
        _lmG1tag: (_a: unknown, t: string) => t,
        _lmElTeamChat: () => false,
        LM: { isLegendWorld: false, integrity: false, serverType: 'agar', teamChat: false },
        legendmod: { isSocketOpen: () => false, sendMessage: () => false },
        ogarcopythelb: { nick: 'Sender' },
        profiles: [],
        getActiveSpect: () => null,
        ogarioWS: wrap6,
        application: {
            lastMessageSentTime: 0, playerID: 7, socket: wrap6, _lmSentHist: [] as string[],
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendBuffer: () => { buf6++; return buf6Ret; },
            _lmSendTranslated: () => null,
            lmLegendChatTooSoon: () => false
        }
    };
    ctx6['window'] = ctx6;
    vm.createContext(ctx6);
    vm.runInContext(sendLineSrc + 'application._lmRelayOpen = function ' + roSrc.replace(/^_lmRelayOpen/, '') +
        '; application.sendChatMessage = function ' + scmSrc.replace(/^sendChatMessage/, '') +
        '; application.enterChatMessage = function ' + ecm6.replace(/^enterChatMessage/, '') + ';', ctx6);
    const app6 = ctx6['application'] as { lastMessageSentTime: number; _lmSentHist: string[]; enterChatMessage(): void };
    const enter6 = (): string => { try { app6.enterChatMessage(); return ''; } catch (e) { return String((e as Error).message); } };
    /* ordinary refusal (nothing went out): text and box kept, no history, no window, "not connected" */
    buf6Ret = false; partial6 = false;
    const refErr = enter6();
    const refusedKept = refErr === '' && box6 === 'partial line' && boxShown6 && app6._lmSentHist.length === 0 &&
        app6.lastMessageSentTime === 0 && buf6 === 1 && warned6.join() === 'game1.chat.notConnected';
    /* partial send whose warning throws: sent once, text cleared, box hidden, one history line, window started */
    buf6Ret = true; partial6 = true; throwWarn = true; warned6.length = 0; buf6 = 0;
    const partErr = enter6();
    const partialCompleted = partErr === '' && box6 === '' && !boxShown6 && app6._lmSentHist.join() === 'partial line' &&
        app6.lastMessageSentTime > 0 && buf6 === 1 && warned6.join() === 'game1.chat.partialSent';
    /* the same with a working warning: unchanged normal behaviour */
    box6 = 'second line'; boxShown6 = true; throwWarn = false; warned6.length = 0; buf6 = 0; app6.lastMessageSentTime = 0;
    const normErr = enter6();
    const partialNormal = normErr === '' && box6 === '' && !boxShown6 && app6._lmSentHist.join() === 'partial line,second line' &&
        buf6 === 1 && warned6.join() === 'game1.chat.partialSent';
    check('#237 review 7701309747 R237-06: a throwing partial-send warning cannot undo a committed send (text cleared, history once, window started); an ordinary refusal keeps the text',
        refusedKept && partialCompleted && partialNormal,
        JSON.stringify({ refusedKept, partialCompleted, partialNormal, refErr, partErr, normErr, box6, boxShown6, hist: app6._lmSentHist, buf6, warned6 }));
}

/* #184 / #182 LM-SNEZ-TIMEOUT: stalled /lm-ws presence and search/lookup sockets time out cleanly, reconnect reconciles moderation state */
{
    interface SnezWsStub { readyState: number; closed: number; onopen: (() => void) | null; onclose: (() => void) | null; onerror: ((e: unknown) => void) | null; onmessage: ((e: unknown) => void) | null; send(d: string): void; close(): void }
    const sSocks: SnezWsStub[] = [];
    const sTimers: Array<{ id: number; fn: () => void; ms: number; cleared: boolean }> = [];
    const sIntervals: Array<() => void> = [];
    let sTimerId = 1;
    let refreshCalls = 0;
    const sClock = { now: 1e12 };
    const sSearchClosed: number[] = [];
    const sWsCtor = class {
        static OPEN = 1;
        readyState = 0; closed = 0;
        onopen: (() => void) | null = null; onclose: (() => void) | null = null; onerror: ((e: unknown) => void) | null = null; onmessage: ((e: unknown) => void) | null = null;
        constructor() { sSocks.push(this); }
        send() { }
        close() { this.closed++; this.readyState = 3; }
    };
    const sCtx: Record<string, unknown> = {
        console, String, Array, Number, Object, JSON, Date: { now: () => sClock.now }, Math, RegExp, encodeURIComponent,
        URL, WebSocket: sWsCtor,
        agarioUID: 'uid-test-1234',
        localStorage: { getItem: () => 'sess-1', setItem() { } },
        setTimeout: (fn: () => void, ms: number) => { const rec = { id: sTimerId++, fn, ms, cleared: false }; sTimers.push(rec); return rec.id; },
        clearTimeout: (id: number) => { const t = sTimers.find((x) => x.id === id); if (t) t.cleared = true; },
        setInterval: (fn: () => void) => { sIntervals.push(fn); return sIntervals.length; }, clearInterval() { },
        addEventListener() { }, removeEventListener() { },
        document: {
            readyState: 'complete',
            cookie: '',
            getElementById: (id: string) => ({ value: id === 'nick' ? 'Me' : id === 'clantag' ? 'TAG' : '', addEventListener() { } })
        },
        $: () => ({ val: () => 'Bob' }),
        toastr: { info() { }, warning() { } },
        _lmxT: (k: string) => k,
        _lmTokenBoxValue: () => 'abc',
        _lmServerKey: (t: string) => String(t || '').toLowerCase(),
        LM: { admin: { refreshOwnStatus: () => { refreshCalls++; } }, server: {} }
    };
    sCtx['window'] = sCtx;
    sCtx['lmUtil'] = testHelpers.realLmUtil({ getItem: () => 'sess-1', setItem() { } });
    vm.createContext(sCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'server', 'snez-relay.js'), 'utf8'), sCtx);
    const sApi = sCtx['LM'] as { server: { startRelay(): void; searchRelay(ifcalled?: string, term?: string | null): { onCloseCallback?: () => void; connect(): void } } };
    sApi.server.startRelay();
    sIntervals[0]!(); /* finish onUILoaded polling tick -> starts presence socket */
    const pSock1 = sSocks[0]!;
    const pTimeout1 = sTimers.find((t) => !t.cleared && t.ms === 10000);
    pTimeout1!.fn(); /* stalled CONNECTING closes pSock1 and schedules retry */
    const pRetry = sTimers.find((t) => !t.cleared && t.id > pTimeout1!.id);
    pRetry!.fn(); /* reconnect opens pSock2 */
    const pSock2 = sSocks[1]!;
    pSock2.readyState = 1; pSock2.onopen!(); /* initial open -> reconnectedOnce = true */
    pSock2.readyState = 3; pSock2.onclose!();
    const pRetry2 = sTimers.find((t) => !t.cleared && t.id > pRetry!.id);
    pRetry2!.fn(); /* second connect -> reconnect reconciliation fires refreshOwnStatus */
    const pSock3 = sSocks[2]!;
    pSock3.readyState = 1; pSock3.onopen!();

    const searchClient = sApi.server.searchRelay('NoText', null);
    searchClient.onCloseCallback = () => { sSearchClosed.push(1); };
    searchClient.connect();
    const searchSock = sSocks[sSocks.length - 1]!;
    const sTimeout = sTimers.find((t) => !t.cleared && t.ms === 15000);
    sTimeout!.fn(); /* stalled search settles failure & closes socket */

    check('#184 / #182 LM-SNEZ-TIMEOUT: presence CONNECTING watchdog recovers, reconnect reconciles refreshOwnStatus, stalled search closes after 15s',
        pSock1.closed === 1 && sSocks.length >= 3 && refreshCalls === 1 && searchSock.closed === 1 && sSearchClosed.length === 1,
        JSON.stringify({ p1Closed: pSock1.closed, sockCount: sSocks.length, refreshCalls, sClosed: searchSock.closed, sSearchClosed }));

    /* #194: the presence socket starts its backoff again only after it stayed open over 60 s (as the
     * Spect units, d3cccee177). A server that accepts and closes at once was retried every 5-8 s for
     * good, because the open reset the delay. Here 5 s, 10 s, then 20 s; a 61 s connection: 5 s again. */
    const retryAfter = (fromId: number) => sTimers.find((t) => !t.cleared && t.id >= fromId && t.ms >= 5000 && t.ms !== 10000 && t.ms !== 15000);
    let mark = sTimerId;
    pSock3.readyState = 3; pSock3.onclose!(); /* opened and closed at once */
    const shortRetry = retryAfter(mark);
    shortRetry!.fn();
    const pSock4 = sSocks[sSocks.length - 1]!;
    pSock4.readyState = 1; pSock4.onopen!();
    sClock.now += 61000;
    mark = sTimerId;
    pSock4.readyState = 3; pSock4.onclose!(); /* closed after a stable minute */
    const stableRetry = retryAfter(mark);
    check('#194 presence backoff: a connection that opens and closes at once keeps the growing delay (20 s, not 5 s); one open over 60 s starts it again at 5 s',
        !!shortRetry && shortRetry.ms >= 20000 && shortRetry.ms < 23000 && pSock4 !== pSock3 && !!stableRetry && stableRetry.ms >= 5000 && stableRetry.ms < 8000,
        JSON.stringify({ shortMs: shortRetry && shortRetry.ms, stableMs: stableRetry && stableRetry.ms }));
}
/* a chat line with a link keeps its bubble, in its raw text (the link markup is not shown on the cell) */
{
    const b = boot();
    const ms = (b.ctx as unknown as { defaultmapsettings: Record<string, unknown> }).defaultmapsettings;
    ms['showChatImages'] = false; ms['chatEmoticons'] = false;
    (b.ctx as unknown as { URL: typeof URL }).URL = URL;
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'chat', 'chat-embeds.js'), 'utf8'), b.ctx);
    vm.runInContext('(function () { var m = ({' + mainAst.members('parseMessage') + ',\n' + mainAst.members('_lmChatText') + '});\n' +
        ' application.parseMessage = m.parseMessage; application._lmChatText = m._lmChatText; application.parseEmoticons = function (t) { return t; }; })();', b.ctx);
    b.send('Bob', 'join https://agar.io/#ABC123 now');
    b.send('Ann', 'hi [img]https://i.imgur.com/abcdefg.png[/img] see https://example.com');
    const map = b.bubbles();
    check('chat link line: a join link in the chat box, the bubble keeps the raw text; pictures off still has no bubble',
        (b.box[0] || '').indexOf('data-lm-join="1"') > 0 && map.has('Bob') && map.get('Bob')!.message === 'join https://agar.io/#ABC123 now' && !map.has('Ann'),
        JSON.stringify({ box: b.box, hist: b.app.chatHistory }));
    /* a team command (102) with a link: its bubble is the raw text too. The command history kept the
     * line's HTML whenever it held a "<", so the bubble over the sender's cell showed the link markup
     * (<a class="lm-chat-link ...">) as text */
    b.app.displayChatMessage('12:00', 102, 9, 'Cid: party at agar.io/#XYZ789 go');
    const cmdLine = b.bubbles().get('Cid');
    check('chat link command: the bubble of a command with a link is its raw text, not the link markup',
        !!cmdLine && cmdLine.message === 'party at agar.io/#XYZ789 go' && (b.box[b.box.length - 1] || '').indexOf('data-lm-join="1"') > 0,
        JSON.stringify({ cmdLine, box: b.box[b.box.length - 1] }));
}
/* a team command (102) with an emoticon (chatEmoticons, on by default): the command history keeps its
 * HTML (the emoticon <img>), and the command bubble lookup took it with no markup check, so the bubble
 * over the sender's cell showed the <img ...> markup as text. A chat line with an emoticon has no bubble;
 * a command with one has none either, a plain command keeps its bubble */
{
    const b = boot();
    const ms = (b.ctx as unknown as { defaultmapsettings: Record<string, unknown> }).defaultmapsettings;
    ms['showChatImages'] = false; ms['chatEmoticons'] = true;
    const themeSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'settings', 'theme-presets.js'), 'utf8').replace(/\r\n/g, '\n');
    vm.runInContext(fnFrom(themeSrc, 'var emoticonicons = {') + ';\n(function () { var m = ({' + mainAst.members('parseMessage') + ',\n' + mainAst.members('_lmChatText') + ',\n' + mainAst.members('parseEmoticons') + '});\n' +
        ' application.parseMessage = m.parseMessage; application._lmChatText = m._lmChatText; application.parseEmoticons = m.parseEmoticons; })();', b.ctx);
    b.app.displayChatMessage('12:00', 102, 9, 'Cid: help me :)');
    b.app.displayChatMessage('12:00', 102, 10, 'Dan: go left');
    const map = b.bubbles();
    check('emoticon command: raw history retained, Unicode on-cell text, no markup; plain command unchanged',
        (b.box[0] || '').indexOf('class="emoticon"') > 0 && map.get('Cid')?.message === 'help me :)' &&
        (map.get('Cid') as { cellText?: string } | undefined)?.cellText === 'help me \u{1F642}' &&
        !!map.get('Dan') && map.get('Dan')!.message === 'go left',
        JSON.stringify({ cid: map.get('Cid'), dan: map.get('Dan'), box: b.box }));
    b.app.displayChatMessage('12:00', 101, 11, 'Eve: :D');
    b.app.displayChatMessage('12:00', 102, 12, 'Frank: Need backup at A1!', null, null, true);
    b.app.displayChatMessage('12:00', 101, 13, 'Gail: ' + 'word '.repeat(30));
    const updated = b.bubbles();
    check('on-cell reaction: known token retains raw message and gains Unicode display',
        updated.get('Eve')?.message === ':D' && (updated.get('Eve') as { cellText?: string } | undefined)?.cellText === '\u{1F604}');
    const frank = updated.get('Frank') as { command?: boolean; urgent?: boolean } | undefined;
    check('on-cell tactical command retains command provenance and urgency', frank?.command === true && frank.urgent === true);
    const gail = updated.get('Gail') as { message?: string; cellText?: string } | undefined;
    check('on-cell long message: raw chat is preserved, display bounded to two lines',
        gail?.message === 'word '.repeat(30) && gail.cellText?.split('\n').length === 2 &&
        gail.cellText.length <= 65);
}

/* Execute the shared production cell painter with a deterministic label raster.
 * No browser/GPU required: check anchoring, fade, aspect ratio and alpha restoration. */
{
    const labelSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'world', 'cell-labels.js'), 'utf8');
    const labelFn = fnFrom(labelSrc, 'this.drawChat = function').replace(/^this\.drawChat = /, '');
    const draws: Array<{ x: number; y: number; w: number; h: number; alpha: number }> = [];
    let img = { width: 100, height: 14 };
    const ctx = { globalAlpha: 0.8, drawImage(_img: unknown, x: number, y: number, w: number, h: number) {
        draws.push({ x, y, w, h, alpha: this.globalAlpha });
    } };
    const icons: number[] = [], texts: string[] = [];
    const cell = {
        x: 50, y: 100, size: 100, margin: 20, scale: 1, massSize: 20, redrawChat: false, _lmChatIc: undefined as boolean | undefined,
        chatCanvas: { setDrawing() {}, setFontSize() {}, setScale() {}, setIcon(n: number) { icons.push(n); }, setTxt() {},
            drawTxt(t?: string) { texts.push(t || ''); return img; } }
    };
    const clock = { time: 1075 };
    const paint = vm.runInNewContext('(' + labelFn + ')', {
        LM: clock, window: { LM_DPR: 1 }, defaultSettings: { massColor: '#ffffff' }
    }) as (this: typeof cell, c: typeof ctx, ce: { time: number; message: string; command?: boolean; cellText?: string; voiceActivity?: boolean; voiceLevel?: number }) => void;
    paint.call(cell, ctx, { time: 1000, message: 'Help!', command: true });
    const first = draws[0]!;
    check('cell chat: command at 75 ms is half opaque, original anchor retained, alpha restored',
        first.x === 0 && first.y === 20 && first.w === 100 && first.h === 14 &&
        Math.abs(first.alpha - 0.4) < 0.0001 && ctx.globalAlpha === 0.8);
    paint.call(cell, ctx, { time: 1000, message: 'hello' });
    check('cell chat: ordinary conversation retains original two-second fade',
        Math.abs(draws[1]!.alpha - 0.03) < 0.0001 && ctx.globalAlpha === 0.8);
    img = { width: 500, height: 100 };
    clock.time = 1500;
    paint.call(cell, ctx, { time: 1000, message: 'long', cellText: 'long\\nmessage', command: true });
    const fit = draws[2]!;
    check('cell chat: long label fits diameter without stretching or changing anchor',
        fit.w === 200 && fit.h === 40 && fit.x === -50 && fit.y === 20 && ctx.globalAlpha === 0.8);
    /* #262: a speaker before a chat line keeps the line's fade and anchor; a speaker alone has no text and no
     * fade; the speaker leaving restores the plain line (the drawn width is marked with or without it) */
    img = { width: 100, height: 14 };
    clock.time = 1075;
    icons.length = texts.length = 0;
    paint.call(cell, ctx, { time: 1000, message: 'hello', voiceLevel: 2 });
    const withVoice = icons[0] === 2 && texts[0] === 'hello' && Math.abs(draws[3]!.alpha - 0.03) < 0.0001 &&
        draws[3]!.y === 20 && cell._lmChatIc === true;
    paint.call(cell, ctx, { time: 1000, message: '\u{1F50A}', voiceActivity: true, voiceLevel: 3 });
    const speakerAlone = icons[1] === 3 && texts[1] === '' && Math.abs(draws[4]!.alpha - 0.8) < 0.0001 && cell._lmChatIc === true;
    paint.call(cell, ctx, { time: 1000, message: 'hello' });
    const plainAgain = icons[2] === 0 && texts[2] === 'hello' && cell._lmChatIc === false && ctx.globalAlpha === 0.8;
    check('#262 cell chat: speaker + text keeps the text fade and anchor, speaker alone has no text or fade, its end restores the plain line',
        withVoice && speakerAlone && plainAgain, JSON.stringify({ withVoice, speakerAlone, plainAgain, icons, texts }));
}

/* #208 ACC-R04: a label raster (cell-labels.js drawTxt, text only) is marked clean for each revision it
 * draws, so the Pixi stand-in's drawImage (_lmMkClean, render-pixi-label-atlas.js) never probes it with a
 * 1x1 getImageData (a GPU readback of about 6 ms): a cell on the 2D route whose mass changes redrew its
 * mass label, and every new revision was probed (500 tilted-accessory bodies: 7 fps against 53) */
{
    const labelSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'world', 'cell-labels.js'), 'utf8');
    const atlasSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-label-atlas.js'), 'utf8');
    const drawTxtSrc = fnFrom(labelSrc.slice(labelSrc.indexOf('this.drawTxt = ')), 'function (customTxt)');
    const drawTxt = vm.runInNewContext('(' + drawTxtSrc + ')', { window: { LM_DPR: 1, _lmFontRev: 0 } }) as (this: object, customTxt?: string) => { width: number; height: number; _lmDrawn?: number };
    let probes = 0;
    const probe = { width: 0, height: 0, getContext: () => ({ drawImage() { }, getImageData() { probes++; return { data: [0, 0, 0, 0] }; } }) };
    const mk = vm.runInNewContext('({' + fnFrom(atlasSrc, '_lmMkClean(src) {') + ',\n' + fnFrom(atlasSrc, '_lmLabelBase(px) {') + '})', {
        document: { createElement: () => probe }, HTMLImageElement: function () { }
    }) as { _lmMkClean(src: object): boolean; _lmLabelBase(px: number): number };
    const cv: { width: number; height: number; _lmDrawn?: number } = { width: 0, height: 0 };
    const tctx = { scale() { }, strokeText() { }, fillText() { }, measureText: () => ({ width: 10 }) };
    const label = {
        txt: '1234', redraw: true, remeasure: true, fontSize: 16, margin: 0, strokeWidth: 2, stroke: true, font: '700 16px Ubuntu',
        color: '#fff', strokeColor: '#000', txtCanvas: cv, txtCtx: tctx, createCanvas() { }, measureWidth() { return 40; }, measureWidthCustom() { return 40; }
    };
    const r1 = drawTxt.call(label), ok1 = mk._lmMkClean(r1);
    label.txt = '1250'; label.redraw = true;
    const r2 = drawTxt.call(label), ok2 = mk._lmMkClean(r2), again = mk._lmMkClean(r2);
    check('#208 ACC-R04: a mass label redrawn twice is clean for each revision without a getImageData probe (' + probes + ' probes)',
        r1 === cv && r2 === cv && r2._lmDrawn === 2 && ok1 && ok2 && again && probes === 0);
    /* the PixiJS label baseline (_lmLabelBase) is where drawTxt puts the text in its raster: below the box middle by
     * the same whole pixels, for the margin setFontSize gives each size (~~(px / 5)) */
    const baseRows: Array<[number, number, number]> = [];
    for (const px of [12, 16, 23, 40]) {
        let fy = NaN;
        const bctx = { ...tctx, fillText(_t: string, _x: number, y: number) { fy = y; } };
        const bl = { ...label, fontSize: px, margin: ~~(0.2 * px), txtCtx: bctx, redraw: true, txtCanvas: { width: 0, height: 0 } as typeof cv };
        const r = drawTxt.call(bl);
        baseRows.push([px, fy - r.height / 2, mk._lmLabelBase(px)]);
    }
    check('label baseline: _lmLabelBase(px) equals the text baseline of the Canvas2D label raster below its middle (12, 16, 23, 40 px)',
        baseRows.every((b) => b[1] === b[2]), JSON.stringify(baseRows));
    /* #262: the speaker is drawn in the same raster before the text, in a slot of one width for 1-3 waves (the
     * text never moves with the volume); no speaker: the raster is as before */
    let arcs = 0, textX = -1;
    const ictx = { ...tctx, beginPath() { }, moveTo() { }, lineTo() { }, closePath() { }, stroke() { }, fill() { }, arc() { arcs++; },
        fillText(_t: string, x: number) { textX = x; } };
    const chat = { ...label, txt: '', txtCtx: ictx, icon: 2, redraw: true, txtCanvas: { width: 0, height: 0 } as typeof cv };
    const ras = (waves: number) => { arcs = 0; textX = -1; chat.icon = waves; chat.redraw = true; const r = drawTxt.call(chat, 'hi'); return { w: r.width, arcs, textX }; };
    const two = ras(2), three = ras(3), one = ras(1), none = ras(0);
    check('#262: the speaker slot keeps one width for 1-3 waves, the text after it; no speaker draws the plain text',
        two.w === 64 && three.w === 64 && one.w === 64 && two.arcs === 2 && three.arcs === 3 && one.arcs === 1 &&
        two.textX === 26 && three.textX === 26 && none.w === 40 && none.arcs === 0 && none.textX === 2,
        JSON.stringify({ one, two, three, none }));
}

/* "/fr text" (app-chat-upload.js sendChatMessage) sends the line once translateOutgoing settles
 * (i18n/chat-translation.js): a translation request that never answers sends it untranslated after
 * the wait, instead of never; an answer in time sends the translation */
async function outgoingTranslation(): Promise<void> {
    const code = fs.readFileSync(path.join(_root, 'LMexpress/modules/i18n/chat-translation.js'), 'utf8');
    const timers: Array<{ at: number, fn: () => void }> = [];
    let clock = 0;
    type FakeXhr = { onload: (() => void) | null, status: number, responseText: string, sent: boolean };
    const xhrs: FakeXhr[] = [];
    const ctx: Record<string, unknown> = {
        console, navigator: { languages: [] },
        setTimeout: (fn: () => void, ms: number) => { timers.push({ at: clock + (ms || 0), fn }); return timers.length; },
        clearTimeout: (id: number) => { if (timers[id - 1]) timers[id - 1].fn = () => { }; },
        XMLHttpRequest: function (this: FakeXhr) {
            this.onload = null; this.status = 0; this.responseText = ''; this.sent = false;
            Object.assign(this, { open() { }, setRequestHeader() { }, send(this: FakeXhr) { this.sent = true; } });
            xhrs.push(this);
        },
        document: { createElement: () => ({ value: '', set innerHTML(v: string) { this.value = v; } }) }
    };
    ctx['window'] = ctx; ctx['self'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    const tr = ((ctx['LM'] as { i18n: { translateOutgoing: (l: string, t: string) => Promise<string> } }).i18n).translateOutgoing;
    const advance = async (ms: number) => {
        clock += ms;
        for (const t of timers) if (t.at <= clock) { const f = t.fn; t.fn = () => { }; f(); }
        for (let i = 0; i < 5; i++) await Promise.resolve();
    };
    let out: string | null = null;
    tr('fr', 'hello there').then((v) => { out = v; });
    await advance(0);
    check('outgoing translation: the request is sent', xhrs.length === 1 && xhrs[0].sent);
    await advance(60000);
    check('outgoing translation: a request that never answers settles with the line untranslated', out === 'hello there', String(out));
    let out2: string | null = null;
    tr('fr', 'good game').then((v) => { out2 = v; });
    await advance(0);
    const x = xhrs[1];
    x.status = 200; x.responseText = JSON.stringify([['bien joué']]);
    if (x.onload) x.onload();
    await advance(0);
    check('outgoing translation: an answer in time is sent translated', out2 === 'bien joué', String(out2));

    /* #146 LM-CHAT-TR-02 / TR-03, the browser's own translator present: a line confidently detected in the target
     * language, or the local translator's answer (also an unchanged one), is the result, with no request to the
     * remote one; no local result still asks it. A detection still pending at the 8 s deadline starts no
     * request when it settles after the caller got its line; a request still out at the deadline is aborted */
    const local = async (detect: () => Promise<Array<{ confidence: number, detectedLanguage: string }>>, translate: ((t: string) => string) | null, createThrows = false) => {
        const lt: Array<{ at: number, fn: () => void }> = [];
        let lclock = 0, cleared = 0;
        type LXhr = { onload: (() => void) | null, sent: string | null, aborted: boolean };
        const lx: LXhr[] = [];
        const lctx: Record<string, unknown> = {
            console, navigator: { languages: [] }, userLanguage: 'en',
            setTimeout: (fn: () => void, ms: number) => { lt.push({ at: lclock + (ms || 0), fn }); return lt.length; },
            clearTimeout: (id: number) => { if (lt[id - 1]) { lt[id - 1].fn = () => { }; cleared++; } },
            XMLHttpRequest: function (this: LXhr) {
                this.onload = null; this.sent = null; this.aborted = false;
                Object.assign(this, { open() { }, setRequestHeader() { }, send(this: LXhr, b: string) { this.sent = b; }, abort(this: LXhr) { this.aborted = true; } });
                lx.push(this);
            },
            LanguageDetector: { create: () => { if (createThrows) throw new Error('detector creation refused'); return Promise.resolve({ detect }); } },
            Translator: { create: () => (translate ? Promise.resolve({ translate: (t: string) => Promise.resolve(translate(t)) }) : Promise.reject(new Error('no model'))) },
            document: { createElement: () => ({ value: '', set innerHTML(v: string) { this.value = v; } }) }
        };
        lctx['window'] = lctx; lctx['self'] = lctx;
        vm.createContext(lctx);
        vm.runInContext(code, lctx);
        const ltr = ((lctx['LM'] as { i18n: { translateOutgoing: (l: string, t: string) => Promise<string> } }).i18n).translateOutgoing;
        const ladvance = async (ms: number) => {
            lclock += ms;
            for (const t of lt) if (t.at <= lclock) { const f = t.fn; t.fn = () => { }; f(); }
            for (let i = 0; i < 50; i++) await Promise.resolve();
        };
        return { ltr, lx, ladvance, cleared: () => cleared };
    };
    const sure = (lang: string) => () => Promise.resolve([{ confidence: 0.99, detectedLanguage: lang }]);
    const same = await local(sure('fr'), (t) => 'X' + t);
    let o1: string | null = null;
    same.ltr('fr', 'bonjour').then((v) => { o1 = v; });
    await same.ladvance(0);
    const unchanged = await local(sure('en'), (t) => t);
    let o2: string | null = null;
    unchanged.ltr('fr', 'Paris').then((v) => { o2 = v; });
    await unchanged.ladvance(0);
    const noModel = await local(sure('en'), null);
    let o3: string | null = null;
    noModel.ltr('fr', 'hello').then((v) => { o3 = v; });
    await noModel.ladvance(0);
    check('outgoing translation (#146 LM-CHAT-TR-02): a line detected in the target language and an unchanged local translation go out as they are, with no remote request; no local model still asks it',
        o1 === 'bonjour' && same.lx.length === 0 && o2 === 'Paris' && unchanged.lx.length === 0 && noModel.lx.length === 1 && noModel.lx[0].sent === '&q=hello' && o3 === null,
        JSON.stringify({ o1, x1: same.lx.length, o2, x2: unchanged.lx.length, x3: noModel.lx.length, o3 }));
    const refusedDetector = await local(sure('en'), (t) => 'FR:' + t, true);
    let refusedResult = '';
    refusedDetector.ltr('fr', 'hello').then((v) => { refusedResult = v; }, () => { refusedResult = 'rejected'; });
    await refusedDetector.ladvance(0);
    check('#146 RA-15-03: synchronous detector creation failure falls back locally and clears the deadline',
        refusedResult === 'FR:hello' && refusedDetector.lx.length === 0 && refusedDetector.cleared() === 1,
        { refusedResult, requests: refusedDetector.lx.length, cleared: refusedDetector.cleared() });
    let settleDetect: (v: Array<{ confidence: number, detectedLanguage: string }>) => void = () => { };
    const late = await local(() => new Promise((r) => { settleDetect = r; }), null);
    let o4: string | null = null;
    late.ltr('fr', 'bonjour').then((v) => { o4 = v; });
    await late.ladvance(8000);
    const atDeadline = o4;
    settleDetect([{ confidence: 0.99, detectedLanguage: 'en' }]);
    await late.ladvance(0);
    let o5: string | null = null;
    noModel.ltr('fr', 'see you').then((v) => { o5 = v; });
    await noModel.ladvance(0);
    const pending = noModel.lx[1];
    await noModel.ladvance(8000);
    check('outgoing translation (#146 LM-CHAT-TR-03): a detection that settles after the 8 s deadline starts no request; a request still out at the deadline is aborted',
        atDeadline === 'bonjour' && late.lx.length === 0 && !!pending && pending.aborted && o5 === 'see you',
        JSON.stringify({ atDeadline, lateXhr: late.lx.length, aborted: pending && pending.aborted, o5 }));
}

/* incoming chat translation (chat-translation.js translateChatRow, after startTranslating): a chat box line is translated whole.
 * It read only the first node of the line's text, so a line with a chat link (chat-embeds.js linkify) or
 * an emoticon picture in it was translated up to there ("mira " of "mira https://x.io es genial"), and a
 * line starting with one was not translated */
async function incomingTranslation(): Promise<void> {
    const code = fs.readFileSync(path.join(_root, 'LMexpress/modules/i18n/chat-translation.js'), 'utf8');
    type FakeNode = { nodeType: number, textContent: string, firstChild: FakeNode | null, lastChild: FakeNode | null, className?: string, kids: FakeNode[], appendChild(n: FakeNode): void };
    const node = (cls: string, kids: FakeNode[], text?: string): FakeNode => {
        const n: FakeNode = {
            nodeType: text === undefined ? 1 : 3, className: cls, kids,
            get textContent() { return text !== undefined ? text : this.kids.map((k) => k.textContent).join(''); },
            get firstChild() { return this.kids[0] || null; }, get lastChild() { return this.kids[this.kids.length - 1] || null; },
            appendChild(c: FakeNode) { this.kids.push(c); }
        } as FakeNode;
        return n;
    };
    const box = { nodeType: 1, scrollHeight: 0, scrollTop: 0, clientHeight: 0 };
    const row = (body: FakeNode[]) => {
        const textEl = node('message-text', body);
        const attrs: Record<string, string> = {};
        const el = Object.assign(node('message', [node('message-time', [], '[12:00] '), node('message-nick', [], 'Bob: '), textEl]), {
            classList: { contains: (c: string) => c === 'message' }, parentElement: box,
            getAttribute: (k: string) => attrs[k] || null, setAttribute: (k: string, v: string) => { attrs[k] = v; },
            querySelector: (s: string) => (s === '.message-text' ? textEl : null)
        });
        return { el, textEl };
    };
    const detected: string[] = [];
    const ctx: Record<string, unknown> = {
        console, setTimeout, userLanguage: 'en', defaultmapsettings: { showChatTranslation: true },
        Translator: { create: () => Promise.resolve({ translate: (t: string) => Promise.resolve('EN(' + t + ')') }) },
        LanguageDetector: { create: () => Promise.resolve({ detect: (t: string) => { detected.push(t); return Promise.resolve([{ confidence: 1, detectedLanguage: 'es' }]); } }) },
        document: {
            querySelector: (s: string) => (s === '#chat-box' ? box : null),
            createElement: () => ({ nodeType: 1, style: {}, textContent: '', kids: [] })
        }
    };
    ctx['window'] = ctx; ctx['self'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    const tr = (ctx['LM'] as { i18n: { startTranslating: () => void, translateChatRow: (r: unknown) => void } }).i18n;
    const link = node('lm-chat-link', [node('', [], 'https://x.io')]);
    const a = row([node('', [], 'mira '), link, node('', [], ' es genial')]);
    const emo = row([node('emoticon', [], ''), node('', [], ' hola amigo')]);
    /* nothing before boot started the translation (window.startTranslating with a user language) */
    tr.translateChatRow(a.el);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    const before = detected.length;
    tr.startTranslating();
    tr.translateChatRow(a.el); tr.translateChatRow(emo.el);
    /* a row is translated once */
    tr.translateChatRow(a.el);
    for (let i = 0; i < 50; i++) await Promise.resolve();
    check('incoming translation: a line with a link or an emoticon is translated whole',
        before === 0 && detected.join('|') === 'mira https://x.io es genial| hola amigo' && /\[EN\(mira https:\/\/x\.io es genial\)\]$/.test(a.textEl.textContent),
        JSON.stringify({ before, detected, a: a.textEl.textContent, emo: emo.textEl.textContent }));
}

/* Translate chat bubbles on cells (translateChatBubbles, off by default; chat-translation.js translateBubble
 * from displayChatMessage): off, the bubble is the original and nothing is translated; on, the bubble shows
 * the original at once and the translation once it is there, the chat box's translation of the same text
 * is the same request; own lines, LM code lines and Streamer Mode ask none; a translation that lands after
 * a newer line of the same nick replaced the bubble is dropped */
async function bubbleTranslation(): Promise<void> {
    const b = boot();
    const ctx = b.ctx as unknown as Record<string, unknown> & { defaultmapsettings: Record<string, unknown>; LM: Record<string, unknown> };
    const asked: string[] = [];
    const slow: Array<() => void> = [];
    ctx['userLanguage'] = 'en';
    ctx['self'] = ctx;
    ctx['document'] = Object.assign({}, ctx['document'] as object, { createElement: () => ({ style: {}, textContent: '' }) });
    ctx['LanguageDetector'] = { create: () => Promise.resolve({ detect: () => Promise.resolve([{ confidence: 1, detectedLanguage: 'es' }]) }) };
    ctx['Translator'] = {
        create: () => Promise.resolve({
            translate: (t: string) => {
                asked.push(t);
                return t.indexOf('slow') === 0 ? new Promise<string>((r) => { slow.push(() => r('EN(' + t + ')')); }) : Promise.resolve('EN(' + t + ')');
            }
        })
    };
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress/modules/i18n/chat-translation.js'), 'utf8'), b.ctx);
    const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
    type Bubble = { message: string; cellText?: string };
    const bubble = (nick: string) => b.bubbles().get(nick) as Bubble | undefined;
    /* off: the original, no request */
    b.app.displayChatMessage('12:00', 101, 9, 'Ana: hola amigos');
    await flush();
    const off = bubble('Ana');
    check('bubble translation off: the bubble shows the original and no translation is requested',
        !!off && off.cellText === 'hola amigos' && asked.length === 0, JSON.stringify({ off, asked }));
    /* on: the original at once, then the translation; the chat box's translation of the text is the same request */
    ctx.defaultmapsettings['translateChatBubbles'] = true;
    b.app.displayChatMessage('12:00', 101, 9, 'Ana: buenos dias');
    const first = bubble('Ana');
    const firstText = first && first.cellText;
    await flush();
    const appended: string[] = [];
    const host = { textContent: 'buenos dias', appendChild(n: { textContent: string }) { appended.push(n.textContent); } };
    const row = { isConnected: true, querySelector: () => host, lastChild: host, contains: (n: unknown) => n === host };
    const box = { nodeType: 0, isConnected: true, lastChild: row, lastElementChild: row, contains: (n: unknown) => n === row };
    (ctx.LM['i18n'] as { translateMessage(bx: unknown, t: string, r: unknown): void }).translateMessage(box, 'buenos dias', row);
    await flush();
    const on = bubble('Ana');
    check('bubble translation on: the original at once, then the translation; one request shared with the chat box',
        firstText === 'buenos dias' && !!on && on.cellText === 'EN(buenos dias)' && on.message === 'buenos dias' &&
        appended.join() === ' [EN(buenos dias)]' && asked.join('|') === 'buenos dias',
        JSON.stringify({ firstText, on, appended, asked }));
    /* own lines (sender id, nick) and LM code lines ask nothing */
    b.app.displayChatMessage('12:00', 101, 1, 'Me: hola soy yo');
    b.app.displayChatMessage('12:00', 101, 5, 'Me: hola otra vez');
    b.app.displayChatMessage('12:00', 101, 9, 'Bo: mira [yt]abcdefghijk[/yt]');
    ctx.LM['ui'] = { streamer: { isActive: () => true } };
    b.app.displayChatMessage('12:00', 101, 9, 'Cy: hola desde el stream');
    delete ctx.LM['ui'];
    await flush();
    check('bubble translation: own lines, LM code lines and Streamer Mode request nothing',
        asked.join('|') === 'buenos dias' && bubble('Bo')?.cellText === 'mira [yt]abcdefghijk[/yt]', JSON.stringify({ asked, bo: bubble('Bo') }));
    /* a translation that lands after a newer line of the nick replaced the bubble is dropped */
    b.app.displayChatMessage('12:00', 101, 9, 'Dee: slow primera');
    await flush();
    const older = b.app.chatHistory[b.app.chatHistory.length - 1] as ChatHistoryItem & Bubble;
    b.app.displayChatMessage('12:00', 101, 9, 'Dee: segunda linea');
    await flush();
    slow.forEach((r) => r());
    await flush();
    const dee = bubble('Dee');
    check('bubble translation: a stale translation for a replaced bubble is dropped, the new bubble gets its own',
        older.message === 'slow primera' && older.cellText === 'slow primera' && slow.length === 1 &&
        !!dee && dee.cellText === 'EN(segunda linea)', JSON.stringify({ older, dee, asked }));
}

/* enterChatMessage "/fr text": every copy of the line (chat 99 to the game server, the relay, AgarTool) is
 * the translation once it settles, not the typed "/fr text"; a translation that settles inside the 500 ms
 * window of a line sent meanwhile waits for that window instead of being dropped */
async function translatedTypedLine(): Promise<void> {
    const ecm = mainAst.members('enterChatMessage');
    const realB99 = fnFrom(src, '        buildChat99View(text) {').trim();
    let fakeNow = 10000;
    const realDate = Date;
    const box = { value: '' };
    const warned: string[] = [];
    const timers: Array<{ fn: () => void, ms: number }> = [];
    const game99: string[] = [], relay: string[] = [], agarTool: string[] = [];
    let resolveTr: (s: string) => void = () => { };
    let tag = '';
    const jq = (sel: string) => {
        if (sel === '#message-box') return { is: () => true, hide() { }, show() { } };
        if (sel === '#message') return { val: (v?: unknown) => v === undefined ? box.value : (box.value = String(v)), blur() { }, focus() { } };
        if (sel === '#clantag') return { val: () => tag };
        return { val: () => '' };
    };
    const decode99 = (v: DataView) => { let s = ''; for (let i = 2; i + 1 < v.byteLength; i += 2) { const c = v.getUint16(i, true); if (!c) break; s += String.fromCharCode(c); } return s; };
    const appObj: Record<string, unknown> & { lastMessageSentTime: number, enterChatMessage?: () => void } = {
        lastMessageSentTime: 0, lmLegendChatTooSoon: () => false, isSocketOpen: () => true, _lmRelayOpen: () => true,
        /* the real one's 500 ms window */
        sendChatMessage: (_t: number, text: string) => {
            if (fakeNow - appObj.lastMessageSentTime < 500) return false;
            relay.push(text); appObj.lastMessageSentTime = fakeNow; return true;
        },
        createView: (n: number) => new DataView(new ArrayBuffer(n))
    };
    const lmConn = {
        integrity: false, serverType: 'imsolo', isLegendWorld: false, socket: {}, isSocketOpen: () => true,
        sendMessage: (v: DataView) => { game99.push(decode99(v)); return true; },
        /* window.LM is this object in the extracted context (LM is the connection there) */
        i18n: {
            parseOutgoing: (t: string) => { const m = /^\/([a-z]{2})\s+(.+)$/i.exec(t); return m ? { lang: m[1], body: m[2] } : null; },
            translateOutgoing: () => new Promise<string>((r) => { resolveTr = r; })
        }
    };
    const eCtxObj: Record<string, unknown> = {
        console, Math, JSON, String, Array, Object, TextEncoder, DataView, ArrayBuffer, $: jq,
        Date: class extends realDate { static override now() { return fakeNow; } },
        setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; },
        toastr: { warning: (t: string) => { warned.push(t); } }, _lmG1tag: (_a: unknown, t: string) => t, _lmElTeamChat: () => false,
        LMAgarTool: { sendChat: (t: string) => { agarTool.push(t); return true; }, status: () => ({ ready: true, room: 'tag @ arena' }) },
        LM: lmConn, legendmod: lmConn, application: appObj
    };
    eCtxObj['window'] = eCtxObj;
    const ctx = vm.createContext(eCtxObj);
    vm.runInContext(sendTr + sendLineSrc + 'application.enterChatMessage = function ' + ecm.replace(/^enterChatMessage/, '') + ';\n' +
        'application.buildChat99View = function ' + realB99.replace(/^buildChat99View/, '') + ';', ctx);
    box.value = '/fr hello';
    appObj.enterChatMessage!();
    const nothingYet = game99.length === 0 && relay.length === 0 && agarTool.length === 0 && box.value === '';
    fakeNow = 10600;
    box.value = 'ok';
    appObj.enterChatMessage!();
    fakeNow = 10700;
    resolveTr('bonjour');
    for (let i = 0; i < 5; i++) await Promise.resolve();
    const waited = relay.join() === 'ok' && timers.length === 1 && timers[0].ms > 0 && timers[0].ms <= 500;
    fakeNow = 11200;
    timers.forEach((t) => t.fn());
    const all = JSON.stringify({ game99, relay, agarTool, warned, timers: timers.length });
    check('"/fr text": nothing is sent before the translation, not the typed "/fr text" on any path', nothingYet, all);
    check('"/fr text": a translation inside the 500 ms window of another line waits for it', waited, all);
    check('"/fr text": chat 99, the relay and AgarTool all get the translation',
        game99.join() === 'ok,bonjour' && relay.join() === 'ok,bonjour' && agarTool.join() === 'ok,bonjour' && warned.length === 0, all);
    /* the player joined another server while the line waited for its translation: it goes nowhere
     * (it went to the new server's chat 99, relay and AgarTool), the player is told */
    const connObj: Record<string, unknown> = lmConn;
    connObj['_connectSeq'] = 4;
    timers.length = 0;
    fakeNow = 20000;
    box.value = '/fr salut';
    appObj.enterChatMessage!();
    connObj['_connectSeq'] = 5;
    resolveTr('bonjour 2');
    for (let i = 0; i < 5; i++) await Promise.resolve();
    timers.forEach((t) => t.fn());
    const moved = JSON.stringify({ game99, relay, agarTool, warned });
    check('"/fr text": a line whose connection changed while it waited is sent nowhere, with a warning',
        game99.indexOf('bonjour 2') < 0 && relay.indexOf('bonjour 2') < 0 && agarTool.indexOf('bonjour 2') < 0 && warned.length === 1, moved);
    /* #146 LM-CHAT-TR-01: the tag was emptied while a team line waited for its translation (same connection):
     * it went to the public chat 99 as well; now it goes nowhere, with a warning. An unchanged tag still
     * sends it to the relay and AgarTool only */
    const sendTagged = async (after: string, text: string): Promise<string> => {
        timers.length = 0; warned.length = 0; game99.length = 0; relay.length = 0; agarTool.length = 0;
        fakeNow += 5000; tag = 'TEAM';
        box.value = '/fr ' + text;
        appObj.enterChatMessage!();
        tag = after;
        resolveTr('T:' + text);
        for (let i = 0; i < 5; i++) await Promise.resolve();
        timers.forEach((t) => t.fn());
        return JSON.stringify({ game99, relay, agarTool, warned });
    };
    const emptied = await sendTagged('', 'secret');
    check('"/fr text" (#146 LM-CHAT-TR-01): a team line whose tag was emptied while it waited goes nowhere (not to the public chat 99), with a warning',
        game99.length === 0 && relay.length === 0 && agarTool.length === 0 && warned.join() === 'game1.chat.routeChanged', emptied);
    const kept = await sendTagged('TEAM', 'plan');
    check('"/fr text" (#146 LM-CHAT-TR-01): an unchanged tag sends the translation to the relay and AgarTool, not chat 99',
        game99.length === 0 && relay.join() === 'T:plan' && agarTool.join() === 'T:plan' && warned.length === 0, kept);
    /* #146 RA-15-01: relay socket replacement, late relay opening, and Multibox unit switch during translation
     * must not dispatch silently onto a changed route or under the new player slot */
    const runRa1501 = async (mutate: () => void, text: string): Promise<string> => {
        timers.length = 0; warned.length = 0; game99.length = 0; relay.length = 0; agarTool.length = 0;
        fakeNow += 5000; tag = 'TEAM';
        box.value = '/fr ' + text;
        appObj.enterChatMessage!();
        mutate();
        resolveTr('T:' + text);
        for (let i = 0; i < 5; i++) await Promise.resolve();
        timers.forEach((t) => t.fn());
        return JSON.stringify({ game99, relay, agarTool, warned });
    };
    const origRelayOpen = appObj['_lmRelayOpen'];
    const sockA = { readyState: 1 }, sockB = { readyState: 1 };
    let relayIsOpen = true;
    appObj['socket'] = sockA;
    appObj['_lmRelayOpen'] = () => relayIsOpen;
    const swRelay = await runRa1501(() => { appObj['socket'] = sockB; }, 'swap-relay');
    relayIsOpen = false;
    const openRelayLate = await runRa1501(() => { relayIsOpen = true; appObj['socket'] = sockA; }, 'late-open');
    relayIsOpen = true; appObj['socket'] = sockA;
    let activeMbSlot = 2;
    (eCtxObj as Record<string, unknown>)['multiboxPlayerEnabled'] = { slotId: 2 };
    (eCtxObj as Record<string, unknown>)['getActiveSpect'] = () => ({ slotId: activeMbSlot });
    (eCtxObj as Record<string, unknown>)['lmMbSlotOf'] = (u: { slotId?: number }) => u.slotId || 2;
    (eCtxObj as Record<string, unknown>)['lmMbProfileIdx'] = (u: { slotId?: number }) => (u.slotId || 2) - 1;
    (eCtxObj as Record<string, unknown>)['profiles'] = [{ nick: 'P1Nick' }, { nick: 'P2Nick' }, { nick: 'P3Nick' }];
    const swUnit = await runRa1501(() => {
        activeMbSlot = 3;
        (eCtxObj as Record<string, unknown>)['multiboxPlayerEnabled'] = { slotId: 3 };
    }, 'swap-unit');
    delete (eCtxObj as Record<string, unknown>)['multiboxPlayerEnabled'];
    delete appObj['socket'];
    appObj['_lmRelayOpen'] = origRelayOpen;
    check('"/fr text" (#146 RA-15-01): relay socket change, late relay open, and active Multibox unit change warn and send nowhere',
        swRelay === '{"game99":[],"relay":[],"agarTool":[],"warned":["game1.chat.routeChanged"]}' &&
        openRelayLate === '{"game99":[],"relay":[],"agarTool":[],"warned":["game1.chat.routeChanged"]}' &&
        swUnit === '{"game99":[],"relay":[],"agarTool":[],"warned":["game1.chat.routeChanged"]}',
        JSON.stringify({ swRelay, openRelayLate, swUnit }));
}

/* "/fr text" sent by a script (the real sendChatMessage and LMEvents.api.sendChat of lib-guard.js): a translation
 * that settled inside the 500 ms window of a line sent meanwhile was dropped without a word (the chat box's line
 * waits for it), and LMEvents sendChat sent the typed "/fr text" untranslated as chat 99 */
async function scriptTranslatedLine(): Promise<void> {
    let fakeNow = 10000;
    const realDate = Date;
    const timers: Array<{ fn: () => void, at: number }> = [];
    const warned: string[] = [], game99: string[] = [], relay: string[] = [];
    let resolveTr: (s: string) => void = () => { };
    const decode = (v: DataView, from: number) => { let s = ''; for (let i = from; i + 1 < v.byteLength; i += 2) { const c = v.getUint16(i, true); if (!c) break; s += String.fromCharCode(c); } return s; };
    const conn: Record<string, unknown> = {
        integrity: false, serverType: 'imsolo', isLegendWorld: false, socket: {}, _connectSeq: 3, isSocketOpen: () => true,
        sendMessage: (v: DataView) => { game99.push(decode(v, 2)); return true; },
        i18n: {
            parseOutgoing: (t: string) => { const m = /^\/([a-z]{2})\s+(.+)$/i.exec(t); return m ? { lang: m[1], body: m[2] } : null; },
            translateOutgoing: () => new Promise<string>((r) => { resolveTr = r; })
        }
    };
    const appObj: Record<string, unknown> & { sendChatMessage?: (t: number, m: string) => boolean } = {
        lastMessageSentTime: 0, playerID: 5, lmLegendChatTooSoon: () => false, _lmRelayOpen: () => true, socket: { readyState: 1 },
        createView: (n: number) => new DataView(new ArrayBuffer(n)),
        sendBuffer: (v: DataView) => { relay.push(decode(v, 10)); }
    };
    const sObj: Record<string, unknown> = {
        console, Object, String, Math, WeakSet, DataView, ArrayBuffer, TextEncoder, Promise,
        Date: class extends realDate { static override now() { return fakeNow; } },
        setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, at: fakeNow + (ms || 0) }); return timers.length; },
        $: () => ({ val: () => '' }), _lmElTeamChat: () => false, ogarcopythelb: { nick: 'Me' },
        toastr: { warning: (t: string) => { warned.push(t); } }, _lmG1tag: (_a: unknown, t: string) => t,
        LM: conn, legendmod: conn, application: appObj
    };
    sObj['window'] = sObj;
    const sctx = vm.createContext(sObj);
    const lg = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'boot', 'lib-guard.js'), 'utf8').replace(/\r\n/g, '\n');
    vm.runInContext(sendTr + sendLineSrc + 'application.sendChatMessage = function ' + scm.replace(/^sendChatMessage/, '') + ';\n' +
        'application.buildChat99View = function ' + fnFrom(src, '        buildChat99View(text) {').trim().replace(/^buildChat99View/, '') + ';', sctx);
    vm.runInContext(lg.slice(lg.indexOf('/* LMEvents: hooks for user scripts'), lg.indexOf('/* _lmHooks:')), sctx);
    const run = async (ms: number) => {
        for (let i = 0; i < 5; i++) await Promise.resolve();
        fakeNow += ms;
        for (const t of timers) if (t.at <= fakeNow) { const f = t.fn; t.fn = () => { }; f(); }
    };
    /* sendChatMessage: a line, then "/fr good game" whose translation comes 200 ms after that line */
    appObj.sendChatMessage!(101, 'hello');
    fakeNow += 100;
    const accepted = appObj.sendChatMessage!(101, '/fr good game');
    fakeNow += 100;
    resolveTr('bien joué');
    await run(0);
    await run(400);
    const scmState = JSON.stringify({ accepted, relay, warned });
    check('"/fr text" by sendChatMessage: a translation inside the 500 ms window of another line waits for it (not dropped)',
        accepted === true && relay.join() === 'Me: hello,Me: bien joué' && warned.length === 0, scmState);
    /* LMEvents sendChat: the chat 99 copy is the translation too, never the typed "/fr text" */
    relay.length = 0;
    fakeNow += 5000;
    const api = (sObj['LMEvents'] as { api: { sendChat(t: string): boolean } }).api;
    const apiOk = api.sendChat('/fr see you');
    const before = game99.slice();
    resolveTr('à plus');
    await run(0);
    await run(600);
    const apiState = JSON.stringify({ apiOk, before, game99, relay, warned });
    check('"/fr text" by LMEvents sendChat: nothing untranslated goes out; chat 99 and the relay get the translation',
        apiOk === true && before.length === 0 && game99.join() === 'à plus' && relay.join() === 'Me: à plus' && warned.length === 0, apiState);
}

/* Unnamed players on the leaderboard (the real handleLeaderboard of leaderboard.js with findOcc of
 * replay-runtime.js): agar.io sends '' for every unnamed player, and a top 10 often has several.
 * They were counted like a repeated bot name (3 rows: "Bots: 3", one fewer "Players" each) and
 * "Hide bots" folded them into one "×3" row. An empty nick is a bot group only above 10 rows;
 * a named nick on 3 rows stays a bot group. */
function unnamedLeaderboard(): void {
    const replaySrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'replay', 'replay-runtime.js'), 'utf8').replace(/\r\n/g, '\n');
    type Row = { nick: string; id: number | string };
    interface LbConn { leaderboard: Row[]; handleLeaderboard(): void; botNicks: { nick: unknown; occurrence: number }[] }
    const run = (rows: Row[]): { names: string; foot: string; bots: string } => {
        let shown = '';
        const lm: Record<string, unknown> = {
            leaderboard: rows, playerPosition: 0, gameMode: ':ffa', ws: 'wss://x', integrity: true, botNicks: [],
            multiBoxPlayerExists: false, isLegendWorld: false, _lmSpecLb: null,
            _lmFullMapCrowdCheck() { }, _lmRefreshPredictedGhosts() { }
        };
        const env: Record<string, unknown> = {
            performance: { now: () => 0 }, Date, Set, Object, Array, Map, JSON, String,
            legendmod: lm, LM: lm, ogario: {}, LMEvents: { _has: () => false },
            application: { top5: [], escapeHTML: (s: string) => s, checkSkinURL: (s: string) => s, displayLeaderboard: (t: string) => { shown = t; } },
            defaultmapsettings: { lbHideBots: true, leaderboardlimit: 10, showLbTotal: true, showLbBots: true },
            ogarcopythelb: { clanTag: '' }, lmTeamSkinMap: () => ({}), lmMbLeaderboardRows() { },
            lmT: (k: string) => (k === 'game2.bots' ? 'Bots' : k), Languageletter313: 'Players', Premadeletter130: 'Total'
        };
        env['window'] = env;
        const ctx = vm.createContext(env);
        vm.runInContext(fnFrom(replaySrc, 'function findOcc(') + '\nlegendmod.handleLeaderboard = ({' + mainAst.members('handleLeaderboard') + '}).handleLeaderboard;', ctx);
        (lm as unknown as LbConn).handleLeaderboard();
        const names = shown.split('<span class="me">')[0];
        const foot = (shown.split('<span class="me">')[1] || '').replace(/<[^>]+>/g, '');
        return { names, foot, bots: JSON.stringify((lm as unknown as LbConn).botNicks.map((b) => [b.nick, b.occurrence])) };
    };
    const row = (nick: string): Row => ({ nick, id: 1 });
    const unnamed = run([row('A'), row(''), row('B'), row(''), row(''), row('C'), row(''), row('D')]);
    check('leaderboard: 4 unnamed players are players, not bots (footer and the "Hide bots" fold)',
        unnamed.foot === 'Total: 8' && unnamed.bots === '[]' && (unnamed.names.match(/<bdi><\/bdi>/g) || []).length === 4 && unnamed.names.indexOf('×') < 0, JSON.stringify(unnamed));
    const many: Row[] = [];
    for (let i = 0; i < 11; i++) many.push(row(''));
    many.push(row('A'));
    const flood = run(many);
    check('leaderboard: 11 unnamed rows are still a bot group (Bots: 11)', flood.foot === 'Players: 1 Bots: 11' && flood.bots === '[["",11]]', JSON.stringify(flood));
    const named = run([row('bot'), row('A'), row('bot'), row('bot'), row('B')]);
    check('leaderboard: a name on 3 rows is still a bot group, folded to one "×3" row by "Hide bots"',
        named.foot === 'Players: 2 Bots: 3' && named.names.indexOf('×3') >= 0 && (named.names.match(/<bdi>bot<\/bdi>/g) || []).length === 1, JSON.stringify(named));
}
unnamedLeaderboard();

{
    /* Own chat messages (101) and chat warnings/commands (102) play messageSound/commandSound
     * in both chat box and popup toast modes unless hideChat or chatSounds disables them */
    const b = boot();
    const played: string[] = [];
    const ext = b.app as unknown as {
        messageSound: string;
        commandSound: string;
        playSound(a: unknown): void;
        displayChatMessage(t: string, c: number, id: number, m: string): void;
    };
    ext.messageSound = 'msg-sfx';
    ext.commandSound = 'cmd-sfx';
    ext.playSound = (a: unknown) => { played.push(String(a)); };

    b.ctx.defaultmapsettings['hideChat'] = false;
    b.ctx.defaultmapsettings['chatSounds'] = true;
    b.ctx.defaultmapsettings['showChatBox'] = true;
    ext.displayChatMessage('12:00', 101, b.app.playerID, 'Me: own chat box');
    ext.displayChatMessage('12:00', 102, b.app.playerID, 'Me: own cmd box');

    b.ctx.defaultmapsettings['showChatBox'] = false;
    ext.displayChatMessage('12:01', 101, b.app.playerID, 'Me: own chat toast');
    ext.displayChatMessage('12:01', 102, b.app.playerID, 'Me: own cmd toast');

    b.ctx.defaultmapsettings['hideChat'] = true;
    ext.displayChatMessage('12:02', 101, b.app.playerID, 'Me: hidden silent');
    ext.displayChatMessage('12:02', 102, b.app.playerID, 'Me: hidden cmd silent');

    check('own chat messages & warnings play messageSound/commandSound in box and toast modes (and mute when hideChat is on)',
        played.join(',') === 'msg-sfx,cmd-sfx,msg-sfx,cmd-sfx', played.join(','));
}

{
    /* #270 CHAT-01: a live line kept in the hidden chat box (Chat box on, Hide chat on) does not start its video
     * (_lmYtAutoplay); the chat on screen does. CHAT-03: Disable chat takes the bubbles of lines that came before */
    const b = boot();
    const ext = b.app as unknown as { _lmYtAutoplay(h: string): string; displayChatMessage(t: string, c: number, id: number, m: string): void };
    let auto = 0;
    ext._lmYtAutoplay = (h: string) => { auto++; return h; };
    b.ctx.defaultmapsettings['showChatBox'] = true;
    b.ctx.defaultmapsettings['hideChat'] = true;
    ext.displayChatMessage('12:00', 101, 7, 'Other: hidden box');
    const hiddenAuto = auto;
    b.ctx.defaultmapsettings['hideChat'] = false;
    ext.displayChatMessage('12:00', 101, 7, 'Other: shown box');
    const shownAuto = auto - hiddenAuto;
    const before = b.bubbles().size;
    b.ctx.defaultmapsettings['disableChat'] = true;
    const disabled = b.bubbles().size;
    b.ctx.defaultmapsettings['disableChat'] = false;
    const again = b.bubbles().size;
    check('#270 CHAT-01/03: a line in the hidden chat box starts no video (the shown chat does); Disable chat takes the bubbles of earlier lines and gives them back when off (the history stays)',
        hiddenAuto === 0 && shownAuto === 1 && before === 1 && disabled === 0 && again === 1, JSON.stringify({ hiddenAuto, shownAuto, before, disabled, again }));
}

{
    /* #270 CHAT-02 & #292 CFG-01: Disable chat is gated through _lmChatHidden() and NEVER overwrites
     * the player's saved hideChat preference. Enabling/disabling Disable chat keeps saved hideChat
     * intact across hotkey toggles, explicit hideChat writes (true/false), cinematic locked overrides,
     * and both release orderings. */
    const dms: Record<string, unknown> = { hideChat: false, disableChat: false, showChatBox: true };
    const og: Record<string, unknown> = {};
    const shown: string[] = [];
    const jq = (sel: string) => ({ hide() { shown.push(sel + ':hide'); }, show() { shown.push(sel + ':show'); } });
    const cc: Record<string, unknown> = {
        console, Map, Set, Object, Array, Number, String, Boolean, Math, JSON, Date,
        defaultmapsettings: dms, LM_SETTINGS_DEFAULTS: { hideChat: false, disableChat: false, showChatBox: true },
        lmSettingValue: (_k: string, v: unknown) => v,
        lmSchemaBoolean: (v: unknown) => (typeof v === 'boolean' ? v : undefined),
        lmSetting: (k: string) => ({ saved: () => (cc['lmSettingsOverrideView'] as () => Record<string, unknown>)()[k] }),
        ogario: og, $: jq, document: { getElementById: () => null },
        toastr: { info() { }, error() { } }, textLanguage: {}
    };
    cc['window'] = cc;
    vm.createContext(cc);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'settings', 'setting-writer.js'), 'utf8'), cc);
    const st = vm.runInContext('({' + mainAst.through('_lmChatHidden', 'setShowChatBox') + '})', cc) as Record<string, unknown> &
        { _lmChatHidden(): boolean; setDisableChat(): void; hideChat(): void; setHideChat(): void; displayChatInfo?(): void };
    st['displayChatInfo'] = () => { };
    const savedHide = () => (cc['lmSetting'] as (k: string) => { saved(): unknown })('hideChat').saved();
    /* Case A: hideChat=true -> disableChat=true -> off -> saved stays true */
    (cc['lmSettingWrite'] as (k: string, v: unknown, w: string) => void)('hideChat', true, 'user');
    dms['disableChat'] = true; st.setDisableChat();
    const keepTrue = savedHide() === true && dms['hideChat'] === true && shown[shown.length - 1] === '#chat-box:hide';
    dms['disableChat'] = false; st.setDisableChat();
    const stillTrue = savedHide() === true && dms['hideChat'] === true && shown[shown.length - 1] === '#chat-box:hide';
    /* Case B: hideChat=false -> disableChat=true -> stays hideChat=false in saved view while box hides */
    (cc['lmSettingWrite'] as (k: string, v: unknown, w: string) => void)('hideChat', false, 'user');
    st.setHideChat();
    dms['disableChat'] = true; st.setDisableChat();
    const nonMutated = savedHide() === false && dms['hideChat'] === false && st._lmChatHidden() === true && shown[shown.length - 1] === '#chat-box:hide';
    /* Explicit write hideChat=true while disableChat=true survives when disableChat returns to false */
    (cc['lmSettingWrite'] as (k: string, v: unknown, w: string) => void)('hideChat', true, 'user');
    st.setHideChat();
    dms['disableChat'] = false; st.setDisableChat();
    const keptExplicitTrue = savedHide() === true && dms['hideChat'] === true && shown[shown.length - 1] === '#chat-box:hide';
    /* Hotkey while disableChat=true toggles saved hideChat=false -> still hidden until disableChat=false -> then shown */
    dms['disableChat'] = true; st.setDisableChat();
    st.hideChat();
    const keyWhileOff = savedHide() === false && dms['hideChat'] === false && st._lmChatHidden() === true && shown[shown.length - 1] === '#chat-box:hide';
    dms['disableChat'] = false; st.setDisableChat();
    const shownAfter = savedHide() === false && dms['hideChat'] === false && st._lmChatHidden() === false && shown[shown.length - 1] === '#chat-box:show';
    /* #276 A7-LIFE-02 / -03 + #292 CFG-01: under locked cinematic mask (hideChat forced true), hotkey toggles
     * saved choice (false -> true -> false) and disableChat on/off preserves saved=false */
    (cc['lmSettingsOverride'] as (o: string, m: Record<string, unknown>, l: boolean) => void)('replayCinematic', { hideChat: true }, true);
    const turns: unknown[] = [];
    st.hideChat(); turns.push(savedHide());
    st.hideChat(); turns.push(savedHide());
    dms['disableChat'] = true; st.setDisableChat();
    dms['disableChat'] = false; st.setDisableChat();
    (cc['lmSettingsClearOverrides'] as (o: string) => void)('replayCinematic');
    check('#270 CHAT-02 / #276 A7-LIFE-02/03 / #292 CFG-01: Disable chat separates effective hiding from saved Hide chat, preserves explicit writes/hotkeys, and coexists with locked cinematic mask',
        keepTrue && stillTrue && nonMutated && keptExplicitTrue && keyWhileOff && shownAfter &&
        turns.join() === 'true,false' && savedHide() === false && dms['hideChat'] === false,
        JSON.stringify({ keepTrue, stillTrue, nonMutated, keptExplicitTrue, keyWhileOff, shownAfter, turns, dms }));
}

/* #146 LM-B11 & LM-B15: URL scanner preserves balanced parens, query/fragment '!', and bracketed IPv6;
 * join links carry tabindex="0" and respond to Enter/Space keydown activation via delegated listener */
{
    const docHandlers: Record<string, (e: Record<string, unknown>) => void> = {};
    const jToasts: Array<{ html: string }> = [];
    const jVals: Record<string, string> = { '#nick': 'Me', '#clantag': '', '#party-token': '', '#server-token': '' };
    const jq = (sel: string) => ({
        val: (v?: string) => (v !== undefined ? (jVals[sel] = v, jq(sel)) : jVals[sel] || ''),
        click: () => jq(sel), focus: () => jq(sel), trigger: () => jq(sel)
    });
    const jObj: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } },
        document: {
            addEventListener(type: string, fn: (e: Record<string, unknown>) => void) { docHandlers[type] = fn; },
            removeEventListener() { },
            querySelectorAll() { return []; }
        },
        URL, RegExp, Math, Number, String, Array, Object, Error, decodeURIComponent,
        $: jq, legendmod: { _connectSeq: 1 }, application: {}, LM: {},
        Premadeletter24: 'Yes', Premadeletter25: 'No', window: null, self: null
    };
    jObj['toastr'] = {
        warning(html: string) { jToasts.push({ html }); const t = { 0: undefined, css: () => t, find: () => ({ attr() { }, click() { } }) }; return t; },
        clear() { }
    };
    jObj['window'] = jObj; jObj['self'] = jObj;
    const jCtx = vm.createContext(jObj);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'chat', 'chat-embeds.js'), 'utf8'), jCtx);
    const jApi = (jObj['LM'] as { chat: { linkify(raw: string, plain?: (s: string) => string): string, linkTarget(t: string): { kind: string, href?: string, token?: string } | null } }).chat;
    const parensH = jApi.linkify('see https://example.com/a_(b) and (https://example.com/x_(y))!');
    const queryBangH = jApi.linkify('check https://example.com/?q=abc! now');
    const querySemiH = jApi.linkify('query https://example.com/?q=a,b; and sentence https://example.com; end');
    const ipv6H = jApi.linkify('open https://[2001:db8::1]/p or wss://[::1]:8080/ws or https://agar.io/?sip=wss://[::1]:8080 ok');
    const parensOk = parensH.indexOf('href="https://example.com/a_(b)"') > 0 && parensH.indexOf('href="https://example.com/x_(y)"') > 0;
    const queryBangOk = queryBangH.indexOf('href="https://example.com/?q=abc!"') > 0;
    const querySemiOk = querySemiH.indexOf('href="https://example.com/?q=a,b;"') > 0 && querySemiH.indexOf('>https://example.com</a>;') > 0;
    const ipv6Ok = ipv6H.indexOf('href="https://[2001:db8::1]/p"') > 0 &&
        ipv6H.indexOf('data-lm-join="1"') > 0 && ipv6H.indexOf('>wss://[::1]:8080/ws</a>') > 0 &&
        ipv6H.indexOf('>https://agar.io/?sip=wss://[::1]:8080</a>') > 0 &&
        jApi.linkTarget('https://[2001:db8::1]')?.href === 'https://[2001:db8::1]';
    check('chat links LM-B11: URL scanner preserves balanced parens, query "!" / ";", and bracketed IPv6',
        parensOk && queryBangOk && querySemiOk && ipv6Ok, JSON.stringify({ parensH, queryBangH, querySemiH, ipv6H }));

    const joinHtml = jApi.linkify('join #ABC123');
    const hasTabindex = joinHtml.indexOf('tabindex="0"') > 0 && joinHtml.indexOf('role="button"') > 0;
    let prevented = 0;
    const mkTarget = () => ({
        textContent: '#ABC123',
        closest(sel: string) {
            if (sel === 'a[data-lm-join]' || sel.indexOf('a[data-lm-join]') >= 0) return this;
            if (sel === '#chat-box, #toast-container') return {};
            return null;
        }
    });
    const kd = docHandlers['keydown'];
    if (kd) {
        kd({ key: 'Enter', target: mkTarget(), preventDefault() { prevented++; } });
        kd({ key: ' ', target: mkTarget(), preventDefault() { prevented++; } });
        kd({ key: 'Enter', repeat: true, target: mkTarget(), preventDefault() { prevented++; } });
    }
    check('chat links LM-B15: join anchor has tabindex="0" and keyboard Enter/Space opens prompt once per key press',
        hasTabindex && typeof kd === 'function' && prevented === 2 && jToasts.length === 2, JSON.stringify({ joinHtml, prevented, toasts: jToasts.length }));

    /* #146 B15-R1: focused interactive chat join link keeps Tab/Space/Enter ownership across input-handlers.js + chat-embeds.js in both dispatch orders */
    const ihSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'input', 'input-handlers.js'), 'utf8');
    const fnUiIdx = ihSrc.indexOf('function _lmKeyTake');
    const fnUpIdx = ihSrc.indexOf('document.onkeyup = function', fnUiIdx);
    const keySlice = ihSrc.slice(fnUiIdx, fnUpIdx);
    const cmdsFired: string[] = [];
    const ihCtx: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Object, Array,
        document: {} as Record<string, unknown>,
        application: {},
        $: () => ({ is: () => false, hide() { } }),
        keyBlind: {} as Record<string, boolean>,
        _lmBrowserKeys: {} as Record<string, boolean>,
        _lmHeldByCode: {} as Record<number, string>,
        /* the press records (#266 FX-INPUT-01): the player you control never changes here */
        _lmKeyPress: {} as Record<string, unknown>,
        _lmPressNew: () => ({ focus: 0, epoch: 0 }),
        hotkeys: { SPACE: 'hk-split', ENTER: 'hk-chat', TAB: 'hk-mb' } as Record<string, string>,
        hotkeysCommand: {
            'hk-split': { keyDown() { cmdsFired.push('split'); } },
            'hk-chat': { keyDown() { cmdsFired.push('chat'); } },
            'hk-mb': { keyDown() { cmdsFired.push('mb'); } }
        },
        hotkeysSetup: {
            inputClassName: 'hotkey-box',
            getPressedKey: (ev: { key: string }) => (ev.key === ' ' ? 'SPACE' : ev.key === 'Enter' ? 'ENTER' : ev.key === 'Tab' ? 'TAB' : ev.key.toUpperCase())
        }
    };
    /* the join-link test is chat-embeds.js's own (lmChatJoinTarget), loaded above */
    ihCtx['window'] = { lmChatJoinTarget: jObj['lmChatJoinTarget'] };
    vm.createContext(ihCtx);
    vm.runInContext(keySlice, ihCtx);
    const ihDown = (ihCtx['document'] as { onkeydown?: (ev: Record<string, unknown>) => void }).onkeydown!;
    /* both handlers sit on document: stopPropagation stops neither (the DOM runs every listener of the target) */
    const runPair = (first: 'ih' | 'chat', key: string, keyCode: number, where?: 'canvas' | 'hud') => {
        const tgt = where === 'canvas'
            ? { id: 'canvas', tagName: 'CANVAS', closest: () => null }
            : where === 'hud'
                /* a HUD icon (#RotateLeft, <a href="#">) keeps the focus after its click */
                ? { id: 'RotateLeft', tagName: 'A', closest(sel: string) { return /a\[href\]|^a$|^a,/.test(sel) ? this : null; } }
                : Object.assign({ id: '', tagName: 'A' }, mkTarget());
        let defPrev = false;
        const ev = {
            key, keyCode, target: tgt, repeat: false, defaultPrevented: false,
            preventDefault() { defPrev = true; this.defaultPrevented = true; },
            stopPropagation() { }
        };
        if (first === 'ih') { ihDown(ev); if (kd) kd(ev); }
        else { if (kd) kd(ev); ihDown(ev); }
        return { defPrev };
    };
    const tBefore = jToasts.length;
    const sp1 = runPair('ih', ' ', 32), en1 = runPair('ih', 'Enter', 13), tb1 = runPair('ih', 'Tab', 9);
    const sp2 = runPair('chat', ' ', 32), en2 = runPair('chat', 'Enter', 13), tb2 = runPair('chat', 'Tab', 9);
    const b15NoGame = cmdsFired.length === 0 && !tb1.defPrev && !tb2.defPrev && sp1.defPrev && en1.defPrev && sp2.defPrev && en2.defPrev && (jToasts.length - tBefore) === 4;
    runPair('ih', ' ', 32, 'canvas');
    const canvasSplits = cmdsFired.join() === 'split';
    /* a focused HUD link is not a join link: Space splits, Enter opens the chat, Tab switches and is cancelled
     * (the wider test of e883247fd2 sent all three to the link: no split, the icon clicked again, focus moved) */
    cmdsFired.length = 0;
    /* the canvas Space above is still held (the slice has no keyup): released */
    for (const k of Object.keys(ihCtx['keyBlind'] as Record<string, boolean>)) delete (ihCtx['keyBlind'] as Record<string, boolean>)[k];
    ihCtx['_lmHeldByCode'] = {}; ihCtx['_lmKeyPress'] = {};
    const hSp = runPair('ih', ' ', 32, 'hud'), hEn = runPair('ih', 'Enter', 13, 'hud'), hTb = runPair('ih', 'Tab', 9, 'hud');
    const hudKeysPlay = cmdsFired.join() === 'split,chat,mb' && hTb.defPrev && (jToasts.length - tBefore) === 4;
    check('chat links LM-B15-R1: focused chat join link suppresses Space/Enter/Tab gameplay hotkeys in both dispatch orders while canvas Space still splits and a focused HUD link keeps every game key',
        b15NoGame && canvasSplits && hudKeysPlay, JSON.stringify({ b15NoGame, canvasSplits, hudKeysPlay, cmdsFired, toastsDelta: jToasts.length - tBefore, tb1, tb2, hSp, hEn, hTb }));
    /* #197 review R06: a keyboard control of the shown menu (a Hotkeys heading's help: tabindex 0 in #overlays) owns Tab
     * (the focus moves), Enter and Space (no gameplay command); another key bound there still plays; with the menu
     * hidden every key plays from it */
    {
        const ovMock = { style: { display: 'block' }, rects: 1, getClientRects() { return { length: this.rects }; } };
        const headMock = {
            id: '', tagName: 'H5',
            matches: (sel: string) => /\[tabindex\]/.test(sel),
            closest: (sel: string) => (sel === '#overlays' ? ovMock : null)
        };
        const fireOn = (key: string, keyCode: number) => {
            let defPrev = false;
            ihDown({ key, keyCode, target: headMock, repeat: false, preventDefault() { defPrev = true; }, stopPropagation() { } });
            for (const k of Object.keys(ihCtx['keyBlind'] as Record<string, boolean>)) delete (ihCtx['keyBlind'] as Record<string, boolean>)[k];
            ihCtx['_lmHeldByCode'] = {}; ihCtx['_lmKeyPress'] = {};
            return defPrev;
        };
        (ihCtx['hotkeys'] as Record<string, string>)['W'] = 'hk-split';
        cmdsFired.length = 0;
        const tabMenu = fireOn('Tab', 9), spMenu = fireOn(' ', 32), enMenu = fireOn('Enter', 13);
        const menuOwns = !tabMenu && !spMenu && !enMenu && cmdsFired.length === 0;
        fireOn('W', 87);
        const otherPlays = cmdsFired.join() === 'split';
        cmdsFired.length = 0;
        ovMock.rects = 0;
        const tabHidden = fireOn('Tab', 9); fireOn(' ', 32);
        const hiddenPlays = tabHidden && cmdsFired.join() === 'mb,split';
        /* #197 follow-up (review 7650730377): "shown" is the menu's effective visibility (application._lmMenuVisibleNow,
         * app-menu-visibility.js): the overlay still laid out but the menu inside it hidden (MC's hideMenu) is hidden,
         * every key plays; the menu effectively shown again, the control owns Tab / Enter / Space */
        ovMock.rects = 1;
        const appMv = ihCtx['application'] as { _lmMenuVisibleNow?: () => boolean };
        let effShown = false;
        appMv._lmMenuVisibleNow = () => effShown;
        cmdsFired.length = 0;
        const tabChildHidden = fireOn('Tab', 9); fireOn(' ', 32); fireOn('Enter', 13);
        const childHiddenPlays = tabChildHidden && cmdsFired.join() === 'mb,split,chat';
        effShown = true; cmdsFired.length = 0;
        const tabEff = fireOn('Tab', 9); fireOn(' ', 32);
        const effOwns = !tabEff && cmdsFired.length === 0;
        /* #253 ROOT-A12-01: a browser key (F1) is cancelled by the same effective visibility: with the menu inside hidden
         * (MC) the game plays and F1 is cancelled, with the menu shown it is the browser's (it read #overlays alone) */
        (ihCtx['_lmBrowserKeys'] as Record<string, boolean>)['F1'] = true;
        effShown = false;
        const f1Playing = fireOn('F1', 112);
        effShown = true;
        const f1Menu = fireOn('F1', 112);
        delete (ihCtx['_lmBrowserKeys'] as Record<string, boolean>)['F1'];
        check('#253 ROOT-A12-01: a browser key is cancelled while playing by the menu\'s effective visibility (the menu inside hidden by MC, #overlays laid out) and left to the browser with the menu shown',
            f1Playing && !f1Menu, JSON.stringify({ f1Playing, f1Menu }));
        delete appMv._lmMenuVisibleNow;
        /* #218: a control of the open Mod Info (#legendhelper, outside #overlays) owns Tab / Enter / Space; Mod Info closed, every key plays */
        const miMock = { rects: 1, getClientRects() { return { length: this.rects }; } };
        const miBtn = {
            id: '', tagName: 'BUTTON',
            matches: (sel: string) => /button/.test(sel),
            closest: (sel: string) => (sel === '#legendhelper' ? miMock : null)
        };
        const fireMi = (key: string, keyCode: number) => {
            let defPrev = false;
            ihDown({ key, keyCode, target: miBtn, repeat: false, preventDefault() { defPrev = true; }, stopPropagation() { } });
            for (const k of Object.keys(ihCtx['keyBlind'] as Record<string, boolean>)) delete (ihCtx['keyBlind'] as Record<string, boolean>)[k];
            ihCtx['_lmHeldByCode'] = {}; ihCtx['_lmKeyPress'] = {};
            return defPrev;
        };
        cmdsFired.length = 0;
        const tabMi = fireMi('Tab', 9); fireMi(' ', 32); fireMi('Enter', 13);
        const miOwns = !tabMi && cmdsFired.length === 0;
        miMock.rects = 0; cmdsFired.length = 0;
        const tabMiClosed = fireMi('Tab', 9);
        const miClosedPlays = tabMiClosed && cmdsFired.join() === 'mb';
        cmdsFired.length = 0;
        check('#218: a focused control of the open Mod Info owns Tab / Enter / Space (no multibox swap, Tab not cancelled); Mod Info closed, Tab plays',
            miOwns && miClosedPlays, JSON.stringify({ tabMi, miOwns, tabMiClosed, miClosedPlays }));
        /* the same for the other windows: a control of a shown modal dialog (the Daily Challenges window, a Bootstrap .modal
         * that focuses its tab when it opens) owns Tab / Enter / Space while it is shown; a control of a menu page's window
         * (.lm-modal-container: Practice) owns them while the menu is shown. Tab there ran the multibox swap (with no
         * unit: a unit and Play). The menu hidden, the window's control lets every key play */
        const WIN_SEL = '.modal, [aria-modal="true"], .lm-modal-container, .lm-modal-overlay, #exp-imp', MODAL_SEL = '.modal, [aria-modal="true"]';
        const winCtl = (modal: boolean, box: { rects: number }) => ({
            id: '', tagName: 'BUTTON',
            matches: (sel: string) => /button/.test(sel),
            getClientRects: () => ({ length: box.rects }),
            closest: (sel: string) => (sel === WIN_SEL || (modal && sel === MODAL_SEL) ? box : null)
        });
        const fireOnCtl = (ctl: object, key: string, keyCode: number) => {
            let defPrev = false;
            ihDown({ key, keyCode, target: ctl, repeat: false, preventDefault() { defPrev = true; }, stopPropagation() { } });
            for (const k of Object.keys(ihCtx['keyBlind'] as Record<string, boolean>)) delete (ihCtx['keyBlind'] as Record<string, boolean>)[k];
            ihCtx['_lmHeldByCode'] = {}; ihCtx['_lmKeyPress'] = {};
            return defPrev;
        };
        const appWin = ihCtx['application'] as { _lmMenuVisibleNow?: () => boolean };
        let winMenu = false;
        appWin._lmMenuVisibleNow = () => winMenu;
        const dailyBox = { rects: 1 }, dailyBtn = winCtl(true, dailyBox);
        cmdsFired.length = 0;
        const tabDaily = fireOnCtl(dailyBtn, 'Tab', 9); fireOnCtl(dailyBtn, ' ', 32); fireOnCtl(dailyBtn, 'Enter', 13);
        const dailyOwns = !tabDaily && cmdsFired.length === 0;
        dailyBox.rects = 0; cmdsFired.length = 0;
        const dailyClosedPlays = fireOnCtl(dailyBtn, 'Tab', 9) && cmdsFired.join() === 'mb';
        const prBox = { rects: 1 }, prBtn = winCtl(false, prBox);
        winMenu = true; cmdsFired.length = 0;
        const tabPr = fireOnCtl(prBtn, 'Tab', 9); fireOnCtl(prBtn, ' ', 32); fireOnCtl(prBtn, 'Enter', 13);
        const prMenuOwns = !tabPr && cmdsFired.length === 0;
        winMenu = false; cmdsFired.length = 0;
        const tabPrPlay = fireOnCtl(prBtn, 'Tab', 9); fireOnCtl(prBtn, ' ', 32);
        const prPlayPlays = tabPrPlay && cmdsFired.join() === 'mb,split';
        /* #248 review HK248-R01: a focused category tab of the shown menu (a role tablist row: Settings, Hotkeys) owns the
         * tablist keys: the arrows (team commands by default), Home and End run no command from it and the dispatcher
         * cancels none of them (app-ui-bindings.js moves the category); Ctrl+Left still plays, another menu control's arrow
         * still plays, and with the menu hidden the tab's arrows play */
        const TAB_NAV = '.submenu-tabs[role="tablist"] a[role="tab"]';
        const catTab = { id: '', tagName: 'A', matches: (sel: string) => sel === TAB_NAV || /a\[href\]/.test(sel), closest: (sel: string) => (sel === '#overlays' ? ovMock : null) };
        const hkMap = ihCtx['hotkeys'] as Record<string, string>;
        const navKeys: [string, number, string][] = [['ArrowLeft', 37, 'hk-split'], ['ArrowRight', 39, 'hk-chat'], ['ArrowUp', 38, 'hk-mb'], ['ArrowDown', 40, 'hk-split'], ['Home', 36, 'hk-chat'], ['End', 35, 'hk-mb']];
        navKeys.forEach(([k, , cmd]) => { hkMap[k.toUpperCase()] = cmd; });
        const fireNav = (tgt: object, key: string, keyCode: number, ctrlKey?: boolean) => {
            let defPrev = false;
            ihDown({ key, keyCode, ctrlKey: !!ctrlKey, altKey: false, metaKey: false, shiftKey: false, target: tgt, repeat: false, preventDefault() { defPrev = true; }, stopPropagation() { } });
            for (const k of Object.keys(ihCtx['keyBlind'] as Record<string, boolean>)) delete (ihCtx['keyBlind'] as Record<string, boolean>)[k];
            ihCtx['_lmHeldByCode'] = {}; ihCtx['_lmKeyPress'] = {};
            return defPrev;
        };
        appWin._lmMenuVisibleNow = () => winMenu;
        winMenu = true; cmdsFired.length = 0;
        const navPrev = navKeys.map(([k, c]) => fireNav(catTab, k, c));
        const tabOwnsNav = cmdsFired.length === 0 && navPrev.every((p) => !p);
        const tabOwnedFired = cmdsFired.join();
        cmdsFired.length = 0;
        const ctrlPlays = fireNav(catTab, 'ArrowLeft', 37, true) && cmdsFired.join() === 'split';
        cmdsFired.length = 0;
        const headArrowPlays = fireNav(headMock, 'ArrowLeft', 37) && cmdsFired.join() === 'split';
        winMenu = false; cmdsFired.length = 0;
        navKeys.forEach(([k, c]) => fireNav(catTab, k, c));
        const tabHiddenPlays = cmdsFired.join() === 'split,chat,mb,split,chat,mb';
        delete appWin._lmMenuVisibleNow;
        navKeys.forEach(([k]) => { delete hkMap[k.toUpperCase()]; });
        cmdsFired.length = 0;
        check('#248 review HK248-R01: a focused category tab of the shown menu owns Left / Right / Up / Down / Home / End (no team command, none cancelled by the dispatcher); Ctrl+Left, another menu control\'s arrow and, with the menu hidden, the tab\'s arrows still play',
            tabOwnsNav && ctrlPlays && headArrowPlays && tabHiddenPlays, JSON.stringify({ tabOwnsNav, tabOwnedFired, navPrev, ctrlPlays, headArrowPlays, tabHiddenPlays }));
        /* #253 UI5-08: the row of the arbitration matrix not covered above: a typing target (a textarea, a select, a
         * contenteditable box) in a modeless window with the menu hidden takes Space / Enter / Tab / Up as text or a
         * choice: no gameplay command, none cancelled (a button there plays, as Practice's above: the #197 policy) */
        {
            hkMap['ARROWUP'] = 'hk-mb';
            const typing = (tag: string, ce: boolean) => ({ id: '', tagName: tag, className: '', isContentEditable: ce, matches: () => false, closest: (sel: string) => (sel === WIN_SEL ? prBox : null) });
            winMenu = false; prBox.rects = 1; cmdsFired.length = 0;
            const typPrev = [typing('TEXTAREA', false), typing('SELECT', false), typing('DIV', true)].map((t) =>
                ([[' ', 32], ['Enter', 13], ['Tab', 9], ['ArrowUp', 38]] as const).map(([k, c]) => fireNav(t, k, c)));
            const typingOwns = cmdsFired.length === 0 && typPrev.every((r) => r.every((p) => !p));
            const typFired = cmdsFired.join();
            delete hkMap['ARROWUP'];
            cmdsFired.length = 0;
            check('#253 UI5-08: a textarea, a select or a contenteditable box in a modeless window with the menu hidden runs no gameplay command for Space / Enter / Tab / Up and cancels none',
                typingOwns, JSON.stringify({ typPrev, typFired }));
        }
        delete appWin._lmMenuVisibleNow;
        cmdsFired.length = 0;
        check('windows: a focused control of a shown modal dialog (Daily Challenges) owns Tab / Enter / Space, of a menu page\'s window (Practice) while the menu is shown; closed, or the menu hidden, every key plays',
            dailyOwns && dailyClosedPlays && prMenuOwns && prPlayPlays, JSON.stringify({ tabDaily, dailyOwns, dailyClosedPlays, tabPr, prMenuOwns, tabPrPlay, prPlayPlays }));
        delete (ihCtx['hotkeys'] as Record<string, string>)['W'];
        cmdsFired.length = 0;
        check('#197 review R06: a focused keyboard control of the shown menu owns Tab / Enter / Space (no gameplay command, Tab not cancelled), another bound key still plays, the menu hidden every key plays',
            menuOwns && otherPlays && hiddenPlays, JSON.stringify({ tabMenu, spMenu, enMenu, menuOwns, otherPlays, hiddenPlays }));
        check('#197 follow-up: the menu keyboard guard reads the menu\'s effective visibility: the menu hidden inside a laid out #overlays (MC) lets every key play, shown again the control owns Tab / Enter / Space',
            childHiddenPlays && effOwns, JSON.stringify({ tabChildHidden, childHiddenPlays, tabEff, effOwns, cmdsFired }));
    }
    /* #197 item 4 (fast Esc / Play toggling, Esc in the death menu: the menu state does not stick), in node: the real key
     * handlers (input-handlers.js document.onkeydown / onkeyup and its window keyup fallback) with the real menu owner
     * (app-menu-visibility.js showMenu / hideMenu and its one menuVisibility detector). Esc only shows the menu (it never
     * hides it); every taken Esc marks the menu as opened by hand; a keyup that never reaches the document (a window
     * that keeps it) is released by the fallback, so the next Esc is not ignored */
    {
        type MEl = { style: { display: string }; parent: MEl | null; readonly offsetParent: object | null; readonly offsetHeight: number; getClientRects(): { length: number } };
        const upV = (e: MEl | null): boolean => { for (let x = e; x; x = x.parent) if (x.style.display === 'none') return false; return true; };
        const mkEl = (parent: MEl | null): MEl => ({ style: { display: '' }, parent,
            get offsetParent() { return upV(this) ? {} : null; }, get offsetHeight() { return upV(this) ? 600 : 0; }, getClientRects() { return { length: upV(this) ? 1 : 0 }; } });
        const ovEl = mkEl(null), hcEl = mkEl(ovEl);
        let pend = false, obsCb: (() => void) | null = null;
        const evs: boolean[] = [];
        /* the observer's callback once per task */
        const flush = () => { const p = pend; pend = false; if (p && obsCb) obsCb(); };
        type MQ = { show(): MQ; hide(): MQ; fadeIn(): MQ; fadeOut(): MQ; is(s: string): boolean };
        const jq = (sel: unknown): MQ => {
            const els = sel === '#overlays' ? [ovEl] : sel === '#helloContainer' ? [hcEl] : [];
            const set = (d: string) => () => { els.forEach((e) => { e.style.display = d; pend = true; }); return q; };
            const q: MQ = { show: set('block'), hide: set('none'), fadeIn: set('block'), fadeOut: () => q, is: (s: string) => s === ':visible' && els.length > 0 && els.every((e) => upV(e)) };
            return q;
        };
        let byHand = 0;
        const menuApp: Record<string, unknown> = { agarStatsAfterDeath: () => false, _lmMbMenuByHand() { byHand++; } };
        const getById = (id: string) => (id === 'overlays' ? ovEl : id === 'helloContainer' ? hcEl : null);
        const mvCtx: Record<string, unknown> = {
            console: { log() { } }, Date, Number, Map, setTimeout: () => 0, clearTimeout() { },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            application: menuApp, ogario: { play: false }, defaultmapsettings: { autoResp: false }, legendmod: {}, _isExpandingLandClient: () => false, $: jq,
            MutationObserver: class { constructor(cb: () => void) { obsCb = cb; } observe() { } },
            document: { getElementById: getById, addEventListener() { }, visibilityState: 'visible' },
            _lmHooks: { emit(n: string, d: { visible: boolean }) { if (n === 'menuVisibility') evs.push(d.visible); } }
        };
        mvCtx['window'] = mvCtx;
        vm.createContext(mvCtx);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'app', 'app-menu-visibility.js'), 'utf8'), mvCtx, { filename: 'app-menu-visibility.js' });
        const A = menuApp as { showMenu(v?: number): void; hideMenu(v?: number): void; _lmMenuVisibleNow(): boolean };
        const escSlice = ihSrc.slice(ihSrc.indexOf('function _lmKeyTake'), ihSrc.indexOf('function _lmReleaseHeldInputs'));
        const timers: Array<() => void> = [], winUp: Array<(e: unknown) => void> = [];
        const kDoc: Record<string, unknown> = { getElementById: getById };
        const kCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Object, Array, document: kDoc, application: menuApp, $: jq,
            keyBlind: {} as Record<string, boolean>, _lmHeldByCode: {}, _lmKeyPress: {}, _lmPressNew: () => ({ focus: 0, epoch: 0 }),
            hotkeys: {}, hotkeysCommand: {},
            hotkeysSetup: { inputClassName: 'custom-key-in', getPressedKey: (ev: { key: string }) => (ev.key === 'Escape' ? 'ESC' : ev.key.toUpperCase()) },
            setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
            addEventListener: (t: string, f: (e: unknown) => void) => { if (t === 'keyup') winUp.push(f); }
        };
        kCtx['window'] = kCtx;
        vm.createContext(kCtx);
        /* the real command list (owner 2026-12-15: Esc is "Close window"'s default key, no key of its own): its
         * keyPress opens the menu by hand */
        kCtx['chatCommand'] = {};
        vm.runInContext(_lmReadSource('LMexpress/engine/hotkeysCommand.js'), kCtx, { filename: 'hotkeysCommand.js' });
        kCtx['keyBlind'] = {};
        kCtx['hotkeys'] = { ESC: 'hk-closeWindow' };
        vm.runInContext(escSlice, kCtx, { filename: 'input-handlers.js#keys' });
        const onDown = kDoc['onkeydown'] as (e: unknown) => void, onUp = kDoc['onkeyup'] as (e: unknown) => void;
        const page = { id: '', tagName: 'BODY' };
        const escDown = (repeat?: boolean) => { onDown({ key: 'Escape', keyCode: 27, target: page, repeat: !!repeat, preventDefault() { }, stopPropagation() { } }); flush(); };
        /* the window's capture listener first, then the document's handler (unless a window kept the keyup), then the timers */
        const escUp = (kept?: boolean) => { const ev: Record<string, unknown> = { key: 'Escape', keyCode: 27, target: page }; winUp.forEach((f) => f(ev)); if (!kept) onUp(ev); timers.splice(0).forEach((f) => f()); flush(); };
        const shown = () => A._lmMenuVisibleNow();
        const blindEsc = () => !!(kCtx['keyBlind'] as Record<string, boolean>)['ESC'];
        const play = () => { A.hideMenu(); flush(); };
        /* fast Esc: six presses in a row, one held with its auto-repeat */
        play();
        const fast: boolean[] = [];
        for (let i = 0; i < 6; i++) { escDown(); if (i === 2) escDown(true); escUp(); fast.push(shown()); }
        const fastOk = fast.every(Boolean) && byHand === 6 && !blindEsc();
        /* Play / Esc toggling: each Play hides, each Esc shows again */
        const toggles: string[] = [];
        for (let i = 0; i < 5; i++) { play(); const h = shown(); escDown(); escUp(); toggles.push(String(h) + '>' + String(shown())); }
        const toggleOk = toggles.every((t) => t === 'false>true') && byHand === 11 && !blindEsc();
        /* the Esc keyup kept from the document (a window stops it): the fallback releases it, the next Esc still works */
        play(); escDown(); escUp(true);
        const keptReleased = shown() && !blindEsc();
        play(); escDown(); escUp();
        const afterKept = keptReleased && shown() && byHand === 13;
        /* the death menu: its fade in (showMenu(300)) while playing, Esc twice, then Play hides it and Esc shows it again */
        play(); A.showMenu(300); flush();
        escDown(); escUp(); escDown(); escUp();
        const deathShown = shown() && byHand === 15;
        play();
        const deathPlay = !shown();
        escDown(); escUp();
        const deathOk = deathShown && deathPlay && shown() && byHand === 16 && !blindEsc();
        /* the one detector sent each real change once (no two equal events in a row) and ends on "shown" */
        const evOk = evs.length > 0 && evs.every((v, i) => i === 0 || v !== evs[i - 1]) && evs[evs.length - 1] === true;
        check('#197 item 4: fast Esc (six presses, one auto-repeated), Play / Esc toggling and Esc in the death menu with the real key handlers and menu owner: Esc always shows the menu (never hides it) and marks it opened by hand, Play hides it, a keyup a window kept is released so the next Esc works; no stuck Esc or menu state, one menuVisibility per change',
            fastOk && toggleOk && afterKept && deathOk && evOk, JSON.stringify({ fast, toggles, keptReleased, afterKept, deathShown, deathPlay, byHand, evs }));
        /* owner 2026-12-15 ("all reserved buttons should just be default on hotkeys"): Esc bound to another command runs
         * only that command (no menu; typed in a text area nothing), and the key now on "Close window" opens the menu */
        const hcK = kCtx['hotkeysCommand'] as Record<string, { label: string; defaultKey: string; keyDown(): void; keyUp: null; type: string }>, hkK = kCtx['hotkeys'] as Record<string, string>;
        let ranK = 0;
        hcK['hk-escTest'] = { label: 'test', defaultKey: '', keyDown() { ranK++; }, keyUp: null, type: 'normal' };
        delete hkK['ESC'];
        hkK['ESC'] = 'hk-escTest';
        hkK['X'] = 'hk-closeWindow';
        play();
        const byK = byHand;
        escDown(); escUp();
        const escOther = ranK === 1 && !shown() && byHand === byK;
        onDown({ key: 'Escape', keyCode: 27, target: { id: '', tagName: 'TEXTAREA' }, repeat: false, preventDefault() { }, stopPropagation() { } }); escUp(); flush();
        const escTyped = ranK === 1 && !shown();
        onDown({ key: 'x', keyCode: 88, target: page, repeat: false, preventDefault() { }, stopPropagation() { } }); flush();
        onUp({ key: 'x', keyCode: 88, target: page }); flush();
        const xMenu = shown() && byHand === byK + 1 && ranK === 1;
        check('owner 2026-12-15 reserved keys: Esc bound to another command runs only that command (no menu, nothing typed in a text area); the key bound to Close window opens the menu by hand',
            escOther && escTyped && xMenu, JSON.stringify({ escOther, escTyped, xMenu, ranK, byHand, byK }));
    }
    /* a mouse click on a join link blurs it (the keys stay the game's); a keyboard activation (detail 0) keeps it */
    let blurred = 0;
    const ck = docHandlers['click'];
    const clickTgt = () => Object.assign({ blur() { blurred++; } }, mkTarget());
    if (ck) { ck({ detail: 1, target: clickTgt(), preventDefault() { } }); ck({ detail: 0, target: clickTgt(), preventDefault() { } }); }
    check('chat links LM-B15-R1: a mouse click on a join link leaves no focus on it', typeof ck === 'function' && blurred === 1, JSON.stringify({ blurred }));
}

/* #146 B56, B57: the real voice-chat.js (speech to chat). A start that cannot happen (no recognizer,
 * start() throws) leaves the microphone buttons and voiceStarted idle, so the next click tries again;
 * a recognizer that keeps failing (network) stops after a few restarts with a message instead of
 * restarting every 500 ms forever. */
{
    const voice = (mode: 'none' | 'throw' | 'ok') => {
        const css: Record<string, string> = {}, clicks: Record<string, () => void> = {}, timers: Array<() => void> = [], warns: string[] = [];
        const rec = { starts: 0, on: {} as Record<string, Array<(e?: unknown) => void>> };
        const jq = (sel: unknown) => {
            const s = String(sel);
            const o: Record<string, unknown> = {
                length: s === '#og-settings' ? 0 : 1,
                mousedown: () => o, append: () => o, blur: () => o, change: () => o, is: () => false, val: () => '',
                click: (f?: () => void) => { if (f) clicks[s] = f; return o; },
                css: (k: string, val?: string) => { if (val !== undefined) css[s + ' ' + k] = val; return o; }
            };
            return o;
        };
        function Rec(this: { lang: string; start(): void; abort(): void; addEventListener(t: string, f: (e?: unknown) => void): void }) {
            this.lang = '';
            this.start = () => { rec.starts++; if (mode === 'throw') throw new Error('not-allowed'); };
            this.abort = () => { };
            this.addEventListener = (t, f) => { (rec.on[t] = rec.on[t] || []).push(f); };
        }
        const c: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, $: jq, LM: {},
            document: { getElementById: (id: string) => (id === 'message-box' ? {} : null) },
            localStorage: { getItem: () => null, setItem() { } },
            setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
            toastr: { warning: (m: string) => { warns.push(m); }, info() { } },
            lmT: (k: string) => k, MutationObserver: function () { return { observe() { }, disconnect() { } }; }
        };
        if (mode !== 'none') c['SpeechRecognition'] = Rec;
        c['window'] = c;
        vm.createContext(c);
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'voice', 'voice-chat.js'), 'utf8'), c, { filename: 'voice-chat.js' });
        return {
            c, css, rec, warns,
            click: () => clicks['.voice-start']!(),
            fire: (t: string, e?: unknown) => (rec.on[t] || []).forEach((f) => f(e)),
            runTimers: () => { const t = timers.splice(0); t.forEach((f) => f()); }
        };
    };
    const rows: string[] = [];
    for (const mode of ['none', 'throw', 'ok'] as const) {
        const v = voice(mode);
        v.click();
        rows.push(mode + ':' + String(v.c['voiceStarted']) + ',' + (v.css['.voice-start background-color'] || '') + ',' + v.rec.starts);
    }
    check('#146 B56: voice chat stays idle (voiceStarted, both buttons) when there is no recognizer or start() throws; a real start is green',
        rows.join(' ') === 'none:null,,0 throw:null,,1 ok:true,green,1', rows.join(' '));
    const v = voice('ok');
    v.click();
    for (let i = 0; i < 5; i++) { v.fire('error', { error: 'network' }); v.fire('end'); v.runTimers(); }
    const failStarts = v.rec.starts, failState = v.c['voiceStarted'], failWarn = v.warns.indexOf('lmx.vo.failed') !== -1;
    /* no-speech is no failure: it restarts as before */
    const n = voice('ok');
    n.click();
    for (let i = 0; i < 5; i++) { n.fire('error', { error: 'no-speech' }); n.fire('end'); n.runTimers(); }
    check('#146 B57: a recognizer that keeps failing (network) stops after 3 starts with a message; no-speech keeps restarting',
        failStarts === 3 && failState === null && failWarn && n.rec.starts === 6 && n.c['voiceStarted'] === true,
        JSON.stringify({ failStarts, failState, failWarn, noSpeechStarts: n.rec.starts }));
    /* #229 Legend Voice audit: 'aborted' from the browser (another tab or app took recognition; our own abort
     * is never owned) restarted every 500 ms with no end */
    const ab = voice('ok');
    ab.click();
    for (let i = 0; i < 5; i++) { ab.fire('error', { error: 'aborted' }); ab.fire('end'); ab.runTimers(); }
    check('#229: a recognizer the browser keeps aborting stops after 3 starts with a message, as another failure',
        ab.rec.starts === 3 && ab.c['voiceStarted'] === null && ab.warns.indexOf('lmx.vo.failed') !== -1,
        JSON.stringify({ starts: ab.rec.starts, state: ab.c['voiceStarted'], warns: ab.warns }));
    /* #146 RA-15-02: stop + immediate restart before prior recognizer end fires ignores old results/end/errors,
     * and permission errors without an end event clear green UI immediately */
    const makePerInstanceVoice = () => {
        const css: Record<string, string> = {}, clicks: Record<string, () => void> = {}, timers: Array<() => void> = [], warns: string[] = [], sent: string[] = [];
        const instances: Array<{ aborted: number; started: number; on: Record<string, Array<(e?: unknown) => void>> }> = [];
        const jq = (sel: unknown) => {
            const s = String(sel);
            const o: Record<string, unknown> = {
                length: s === '#og-settings' ? 0 : 1,
                mousedown: () => o, append: () => o, blur: () => o, change: () => o, is: () => false, val: () => '',
                click: (f?: () => void) => { if (f) clicks[s] = f; return o; },
                css: (k: string, val?: string) => { if (val !== undefined) css[s + ' ' + k] = val; return o; }
            };
            return o;
        };
        function Rec(this: { lang: string; start(): void; abort(): void; addEventListener(t: string, f: (e?: unknown) => void): void }) {
            const inst = { aborted: 0, started: 0, on: {} as Record<string, Array<(e?: unknown) => void>> };
            instances.push(inst);
            this.lang = '';
            this.start = () => { inst.started++; };
            this.abort = () => { inst.aborted++; };
            this.addEventListener = (t, f) => { (inst.on[t] = inst.on[t] || []).push(f); };
        }
        const c: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, $: jq, LM: {},
            SpeechRecognition: Rec,
            application: { lmSendChatLine: (msg: string) => { sent.push(msg); return true; } },
            document: { getElementById: (id: string) => (id === 'message-box' ? {} : null) },
            localStorage: { getItem: () => null, setItem() { } },
            setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
            clearTimeout: (id: number) => { if (timers[id - 1]) timers[id - 1] = () => { }; },
            toastr: { warning: (m: string) => { warns.push(m); }, info() { } },
            lmT: (k: string) => k, MutationObserver: function () { return { observe() { }, disconnect() { } }; }
        };
        c['window'] = c;
        vm.createContext(c);
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'voice', 'voice-chat.js'), 'utf8'), c, { filename: 'voice-chat.js' });
        const fireInst = (idx: number, t: string, e?: unknown) => { (instances[idx]!.on[t] || []).forEach((f) => f(e)); };
        return { c, css, instances, warns, sent, click: () => clicks['.voice-start']!(), fireInst, runTimers: () => { const cp = timers.splice(0); cp.forEach((f) => f()); } };
    };
    /* One-shot tactical recognition owns exactly one existing recognizer session.
     * Results are delivered only to the caller, never as ordinary chat. */
    {
        const r = makePerInstanceVoice();
        r.c['LM_IS_MOBILE'] = true;
        const voice = (r.c['LM'] as { voice: { listenOnce(cb: (text: string) => void, lang: string): boolean; cancelOnce(): void;
            setTeamReading(on: boolean): boolean; readTeamMessage(nick: string, text: string): void } }).voice;
        const heard: string[] = [];
        const started = voice.listenOnce(t => heard.push(t), 'en-US');
        r.fireInst(0, 'result', { results: { item: () => ({ item: () => ({ transcript: 'attack' }) }) } });
        r.fireInst(0, 'end'); r.runTimers();
        const oneShot = started && heard.join() === 'attack' && r.sent.length === 0 && r.instances.length === 1 && r.c['voiceStarted'] === null;
        voice.listenOnce(t => heard.push(t), 'en-US'); voice.cancelOnce();
        r.fireInst(1, 'result', { results: { item: () => ({ item: () => ({ transcript: 'stale' }) }) } });
        r.click(); const dictationSafe = !voice.listenOnce(t => heard.push(t), 'en-US') && r.c['voiceStarted'] === true;
        r.click();
        check('mobile tactical recognition: one result, no chat leak, no automatic restart, cancelled callbacks ignored, dictation preserved',
            oneShot && heard.join() === 'attack' && dictationSafe, heard.join());
        let now = 10000;
        const spoken: Array<{ text: string; voice?: { localService: boolean }; onend?: () => void }> = [];
        const local = { lang: 'en-US', localService: true }, remote = { lang: 'en-US', localService: false };
        let voices = [remote, local];
        r.c['Date'] = { now: () => now }; r.c['navigator'] = { language: 'en-US' };
        r.c['SpeechSynthesisUtterance'] = function (this: { text: string }, text: string) { this.text = text; };
        r.c['speechSynthesis'] = { speaking: false, pending: false, getVoices: () => voices,
            speak: (u: typeof spoken[number]) => spoken.push(u), cancel() { } };
        const enabled = voice.setTeamReading(true);
        spoken[0]?.onend?.(); now += 2000;
        voice.readTeamMessage('Alpha', 'Help here');
        voice.readTeamMessage('Beta', 'Queued message');
        const bounded = spoken.length === 2 && spoken[1]?.text === 'Alpha: Help here' && spoken.every(u => u.voice?.localService === true);
        spoken[1]?.onend?.(); now += 2000; voices = [remote];
        voice.readTeamMessage('Alpha', 'No cloud voice');
        voices = [local]; voice.readTeamMessage('Alpha', 'https://example.com');
        voice.setTeamReading(false); voice.readTeamMessage('Alpha', 'Disabled');
        check('mobile team speech: opt-in, local-only voice, no queued flood, links skipped, disable respected', enabled && bounded && spoken.length === 2, spoken.map(u => u.text));
    }
    const r2 = makePerInstanceVoice();
    r2.click(); // attempt 1 start
    r2.click(); // stop -> abort attempt 1
    r2.click(); // immediate restart (attempt 2) BEFORE attempt 1's end fires
    r2.fireInst(0, 'result', { results: { item: () => ({ item: () => ({ transcript: 'old speech' }) }) } });
    r2.fireInst(0, 'end');
    r2.runTimers();
    r2.fireInst(1, 'result', { results: { item: () => ({ item: () => ({ transcript: 'fresh speech' }) }) } });
    const stopRestartOk = r2.instances.length === 2 && r2.instances[0]!.aborted === 1 && r2.instances[1]!.started === 1 &&
        r2.sent.join() === '🎤 fresh speech' && r2.c['voiceStarted'] === true && r2.css['.voice-start background-color'] === 'green';
    const speaking = (v: ReturnType<typeof makePerInstanceVoice>) =>
        (v.c['LM'] as { voice: { speakingSince: number } }).voice.speakingSince;
    const actual = makePerInstanceVoice();
    actual.click();
    const listeningOnly = speaking(actual) === 0;
    actual.fireInst(0, 'speechstart');
    const started = speaking(actual) > 0;
    actual.fireInst(0, 'speechend');
    const ended = speaking(actual) === 0;
    actual.fireInst(0, 'speechstart');
    actual.fireInst(0, 'audioend');
    const audioEnded = speaking(actual) === 0;
    actual.fireInst(0, 'speechstart');
    actual.fireInst(0, 'error', { error: 'network' });
    const errorEnded = speaking(actual) === 0;
    actual.click(); actual.click();
    actual.fireInst(0, 'speechstart');
    const staleIgnored = speaking(actual) === 0;
    actual.fireInst(1, 'speechstart');
    actual.fireInst(0, 'speechend');
    const currentUnaffected = speaking(actual) > 0;
    actual.click();
    check('voice activity is actual speech, cleared on terminal events, and scoped to current recognizer',
        listeningOnly && started && ended && audioEnded && errorEnded && staleIgnored && currentUnaffected && speaking(actual) === 0 && !actual.sent.length);
    const rPerm = makePerInstanceVoice();
    rPerm.click();
    rPerm.fireInst(0, 'error', { error: 'not-allowed' });
    const permCleared = rPerm.c['voiceStarted'] === null && rPerm.css['.voice-start background-color'] === '' && !('#VoiceBtn1 background-color' in rPerm.css) && rPerm.warns.indexOf('lmx.vo.micBlocked') !== -1;
    check('#146 RA-15-02: stop + immediate restart ignores stale attempt callbacks; not-allowed clears green UI without end event',
        stopRestartOk && permCleared, JSON.stringify({ stopRestartOk, permCleared, sent: r2.sent, css: rPerm.css }));
    /* #179 A06 V01 + RA-15-02: SpeechRecognition constructor throw stays caught/idle, and natural end + stale retry timer cannot corrupt newer run */
    {
        const css: Record<string, string> = {}, clicks: Record<string, () => void> = {}, warns: string[] = [];
        function ThrowRec() { throw new Error('ctor boom'); }
        const jq = (sel: unknown) => {
            const s = String(sel);
            const o: Record<string, unknown> = {
                length: 1, mousedown: () => o, append: () => o, blur: () => o, change: () => o, is: () => false, val: () => '',
                click: (f?: () => void) => { if (f) clicks[s] = f; return o; },
                css: (k: string, val?: string) => { if (val !== undefined) css[s + ' ' + k] = val; return o; }
            };
            return o;
        };
        const cThrow: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, $: jq, LM: {}, SpeechRecognition: ThrowRec,
            document: { getElementById: (id: string) => (id === 'message-box' ? {} : null) },
            localStorage: { getItem: () => null, setItem() { } },
            setTimeout: () => 1, clearTimeout() { },
            toastr: { warning: (m: string) => { warns.push(m); }, info() { } },
            lmT: (k: string) => k, MutationObserver: function () { return { observe() { }, disconnect() { } }; }
        };
        cThrow['window'] = cThrow;
        vm.createContext(cThrow);
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'voice', 'voice-chat.js'), 'utf8'), cThrow, { filename: 'voice-chat.js' });
        let threw = false;
        try { clicks['.voice-start']!(); } catch (e) { threw = true; }
        const ctorCaughtOk = !threw && cThrow['voiceStarted'] === null && warns.indexOf('lmx.vo.failed') !== -1;

        /* Natural end spawns fresh recognizer instance and rejects captured stale retry timer + stale result */
        const sentN: string[] = [], instN: Array<{ started: number; aborted: number; on: Record<string, Array<(e?: unknown) => void>> }> = [];
        const rawTimers: Array<() => void> = [];
        function RecN(this: { lang: string; start(): void; abort(): void; addEventListener(t: string, f: (e?: unknown) => void): void }) {
            const i = { started: 0, aborted: 0, on: {} as Record<string, Array<(e?: unknown) => void>> };
            instN.push(i);
            this.lang = '';
            this.start = () => { i.started++; };
            this.abort = () => { i.aborted++; };
            this.addEventListener = (t, f) => { (i.on[t] = i.on[t] || []).push(f); };
        }
        const cNat: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, $: (s: unknown) => {
                const key = String(s);
                const o: Record<string, unknown> = {
                    length: 1, mousedown: () => o, append: () => o, blur: () => o, change: () => o, is: () => false, val: () => '',
                    click: (f?: () => void) => { if (f) clicks[key] = f; return o; },
                    css: (k: string, val?: string) => { if (val !== undefined) css[key + ' ' + k] = val; return o; }
                };
                return o;
            },
            LM: {}, SpeechRecognition: RecN, application: { lmSendChatLine: (msg: string) => { sentN.push(msg); return true; } },
            document: { getElementById: (id: string) => (id === 'message-box' ? {} : null) },
            localStorage: { getItem: () => null, setItem() { } },
            setTimeout: (f: () => void) => { rawTimers.push(f); return rawTimers.length; },
            clearTimeout() { },
            toastr: { warning() { }, info() { } },
            lmT: (k: string) => k, MutationObserver: function () { return { observe() { }, disconnect() { } }; }
        };
        cNat['window'] = cNat;
        vm.createContext(cNat);
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'voice', 'voice-chat.js'), 'utf8'), cNat, { filename: 'voice-chat.js' });
        clicks['.voice-start']!(); /* starts instN[0] */
        (instN[0]!.on['end'] || []).forEach((f) => f()); /* schedules rawTimers[0] */
        clicks['.voice-start']!(); /* stop */
        clicks['.voice-start']!(); /* start fresh attempt -> instN[1] */
        rawTimers[0]!(); /* stale timer from attempt 1 invoked despite clearTimeout no-op */
        (instN[0]!.on['result'] || []).forEach((f) => f({ results: { item: () => ({ item: () => ({ transcript: 'ghost' }) }) } }));
        (instN[1]!.on['result'] || []).forEach((f) => f({ results: { item: () => ({ item: () => ({ transcript: 'live' }) }) } }));
        check('#179 A06 V01/RA-15-02: throwing SpeechRecognition ctor is caught safely and stale retry/result callbacks cannot hit new run',
            ctorCaughtOk && instN.length === 2 && sentN.join() === '🎤 live',
            JSON.stringify({ ctorCaughtOk, instCount: instN.length, sentN }));

        /* #192 VR-03/06 + VR-N06: dictation goes through the typed chat's own sender (the real
         * application.lmSendChatLine): solo FFA opcode 99 when the relay cannot send, empty transcript
         * ignored, continuous end does not clear the green indicator, VoiceBtn/VoiceMicIcon untouched */
        const sent99Views: DataView[] = [];
        const sharedLines: string[] = [];
        let relayCalls = 0;
        const voiceBtnMock: Record<string, string> = { untouched: 'yes' };
        let preventCalled = false;
        const cssSolo: Record<string, string> = {};
        const clicksSolo: Record<string, (ev?: { preventDefault?: () => void }) => void> = {};
        const timersSolo: Array<() => void> = [];
        const instSolo: Array<{ on: Record<string, Array<(e?: unknown) => void>> }> = [];
        function RecSolo(this: { lang: string; start(): void; abort(): void; addEventListener(t: string, f: (e?: unknown) => void): void }) {
            const inst = { on: {} as Record<string, Array<(e?: unknown) => void>> };
            instSolo.push(inst);
            this.lang = '';
            this.start = () => { };
            this.abort = () => { };
            this.addEventListener = (t, f) => { (inst.on[t] = inst.on[t] || []).push(f); };
        }
        const cSolo: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            $: (s: unknown) => {
                const key = String(s);
                const o: Record<string, unknown> = {
                    length: key === '#og-settings' ? 0 : 1,
                    mousedown: () => o, append: () => o, blur: () => o, change: () => o, is: () => false, val: () => '',
                    click: (f?: (ev?: { preventDefault?: () => void }) => void) => { if (f) clicksSolo[key] = f; return o; },
                    css: (k: string, val?: string) => { if (val !== undefined) cssSolo[key + ' ' + k] = val; return o; }
                };
                return o;
            },
            LM: {},
            SpeechRecognition: RecSolo,
            legendmod: {
                integrity: false, serverType: 'agario', isLegendWorld: false, gameMode: ':ffa',
                isSocketOpen: () => true,
                sendMessage: (v: DataView) => { sent99Views.push(v); return true; }
            },
            _lmG1tag: (_a: unknown, t: string) => t, _lmElTeamChat: () => false,
            application: {
                lastMessageSentTime: 0, lmLegendChatTooSoon: () => false, _lmRelayOpen: () => false, socket: null,
                sendChatMessage: () => { relayCalls++; return false; },
                buildChat99View: (line: string) => {
                    const b = new ArrayBuffer(2 + line.length * 2);
                    new DataView(b).setUint8(0, 99);
                    return new DataView(b);
                }
            },
            document: { getElementById: (id: string) => (id === 'message-box' ? {} : id === 'VoiceBtn' ? voiceBtnMock : null) },
            localStorage: { getItem: () => null, setItem() { } },
            setTimeout: (f: () => void) => { timersSolo.push(f); return timersSolo.length; },
            clearTimeout() { },
            toastr: { warning() { }, info() { } },
            lmT: (k: string) => k,
            MutationObserver: function () { return { observe() { }, disconnect() { } }; }
        };
        cSolo['window'] = cSolo;
        vm.createContext(cSolo);
        vm.runInContext(sendTr + sendLineSrc, cSolo);
        const soloApp = cSolo['application'] as { lmSendChatLine(v: string): boolean };
        const realSend = soloApp.lmSendChatLine;
        soloApp.lmSendChatLine = function (this: unknown, v: string) { sharedLines.push(v); return realSend.call(this, v); };
        const voiceChatJs = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'modules', 'voice', 'voice-chat.js'), 'utf8');
        vm.runInContext(voiceChatJs, cSolo, { filename: 'voice-chat.js' });
        clicksSolo['.voice-start']!({ preventDefault: () => { preventCalled = true; } });
        (instSolo[0]!.on['result'] || []).forEach((f) => f({ results: { item: () => ({ item: () => ({ transcript: '   ' }) }) } }));
        const emptyIgnored = sent99Views.length === 0 && sharedLines.length === 0;
        (instSolo[0]!.on['result'] || []).forEach((f) => f({ results: { item: () => ({ item: () => ({ transcript: 'go left' }) }) } }));
        (instSolo[0]!.on['end'] || []).forEach((f) => f());
        const greenKeptOnEnd = cssSolo['.voice-start background-color'] === 'green';
        /* no second chat sender: the dictation builds no chat packet and calls no chat socket itself */
        const noOwnSender = !/buildChat99View|sendChatMessage|\.sendMessage\(|LMAgarTool/.test(voiceChatJs);
        check('#192 VR-03/06 + VR-N06: .voice-start prevents anchor navigation; dictation uses the typed chat sender (lmSendChatLine) only, which sends FFA op99 when the relay is down; blank transcripts ignored; VoiceBtn untouched',
            preventCalled && emptyIgnored && sharedLines.join() === '🎤 go left' && relayCalls === 1 && noOwnSender &&
            sent99Views.length === 1 && sent99Views[0]!.getUint8(0) === 99 && greenKeptOnEnd && voiceBtnMock['untouched'] === 'yes' && !('#VoiceBtn1 background-color' in cssSolo),
            JSON.stringify({ preventCalled, emptyIgnored, sharedLines, relayCalls, noOwnSender, sent99: sent99Views.length, greenKeptOnEnd, cssSolo }));
        /* the line only chat 99 took (relay closed) started the 500 ms window, as a relay line and sendCommand do */
        const soloAt = (cSolo['application'] as { lastMessageSentTime: number }).lastMessageSentTime;
        const againKept = realSend.call(cSolo['application'], 'again') === false && sent99Views.length === 1 && relayCalls === 1;
        check('lmSendChatLine: a line sent only as the game server\'s chat 99 (relay closed) sets lastMessageSentTime; the next line within 500 ms is kept, not sent',
            soloAt > 0 && againKept, JSON.stringify({ soloAt, againKept, sent99: sent99Views.length, relayCalls }));
    }
}

/* The team command menu (right-click: Attack, Fight, Run, gui-context-chat.js openContextMenu, the real code)
 * opens in a live game, never in Practice or a replay: their points are on no teammate's server. */
{
    const openMenuSyms = mainAst.symbol('captureContextOwner') + '\n' + mainAst.symbol('contextOwnerCurrent') + '\n' + mainAst.symbol('openContextMenu');
    const opened = (session: string, hotkeys: Record<string, unknown> = {}, gameMode = ':ffa', integrity = false): number => {
        let shown = 0;
        const ctx = vm.createContext({
            window: { hotkeys, canvasElem: { addEventListener() { } } },
            legendmod: { play: true, gameMode, integrity, cursorX: 10, cursorY: 20 },
            $: () => ({ length: 0 }),
            menuLeftItems: [], lmCtxFresh() { }, lmCtxPlace() { }, menuLeft: { isOpen: () => false, hide() { }, show() { shown++; } },
            setTimeout: (f: () => void) => { f(); return 0; },
            hideContextMenu() { },
            lmSessionType: () => session
        });
        vm.runInContext(openMenuSyms + '\nopenContextMenu({ preventDefault() { }, pageX: 1, pageY: 2 });', ctx);
        return shown;
    };
    const live = opened('live'), practice = opened('practice'), replay = opened('replay');
    const leftBound = opened('live', { 'MOUSE LEFT': 'KeyW' });
    /* R04 input isolation: clicking inside .context-menu-default / .context-menu-blue must not fire MOUSE LEFT hotkey */
    const ihSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'input', 'input-handlers.js'), 'utf8');
    let menuHotkeyFired = 0;
    const ihCtx: Record<string, unknown> = {
        console, Object, Number, String, Math, isFinite, parseFloat, performance: { now: () => 10000 },
        setTimeout: () => 0, document: { hidden: false, addEventListener() { }, activeElement: null, getElementById: () => null },
        addEventListener() { }, removeEventListener() { }, location: { pathname: '/' }, requestAnimationFrame: () => 0, screen: { height: 1000 },
        keyBlind: {}, defaultSettings: {}, ogario: {},
        $: () => ({ is: () => false, hide() { }, length: 0 }),
        defaultmapsettings: { stickyCell: false },
        drawRender: { LMB: false, RMB: false, resizeCanvas() { } },
        LM: { _lmSpecClickAt() { } },
        hotkeys: { 'MOUSE LEFT': 'hk-split' },
        hotkeysCommand: { 'hk-split': { keyDown() { menuHotkeyFired++; }, keyUp() { } } },
        hotkeysSetup: { inputClassName: 'custom-key-in', getPressedKey: () => '', mouseKey: (w: number) => (w === 1 ? 'MOUSE LEFT' : '') },
        application: { protocolMode: true, showMenu() { } },
        legendmod: { play: true, isSocketOpen: () => true, _lmSpecClickAt() { } }
    };
    ihCtx['window'] = ihCtx;
    vm.createContext(ihCtx);
    vm.runInContext(ihSrc, ihCtx);
    (ihCtx['window'] as { _lmInitInputHandlers(): void })._lmInitInputHandlers();
    (ihCtx['window'] as { onmousedown(e: unknown): void }).onmousedown({
        which: 1, button: 0, preventDefault() { },
        target: { tagName: 'SPAN', closest: (s: string) => s.indexOf('.context-menu-default') !== -1 ? {} : null }
    });
    (ihCtx['window'] as { onmousedown(e: unknown): void }).onmousedown({
        which: 1, button: 0, preventDefault() { },
        target: { tagName: 'SPAN', closest: (s: string) => s.indexOf('.context-menu-blue') !== -1 ? {} : null }
    });
    const menuBlocked = menuHotkeyFired === 0;
    (ihCtx['window'] as { onmousedown(e: unknown): void }).onmousedown({
        which: 1, button: 0, preventDefault() { },
        target: { tagName: 'CANVAS', closest: () => null }
    });
    check('R04 team command menu (Attack, Fight, Run): opens in a live game even when MOUSE LEFT is bound, blocks Practice/Replay, and menu clicks isolate MOUSE LEFT hotkeys',
        live === 1 && leftBound === 1 && practice === 0 && replay === 0 && menuBlocked && menuHotkeyFired === 1,
        JSON.stringify({ live, leftBound, practice, replay, menuBlocked, menuHotkeyFired }));
    /* every agar.io mode (integrity: an official server), not party only: Rotate Map aligns Legend Mod teammates
     * (opcode 43, application.updatevnr) and the point goes out in world units of that shared frame */
    const agarModes = [':ffa', ':experimental', ':teams', ':party', ':battleroyale'].map((m) => opened('live', {}, m, true));
    const spectating = (() => { let shown = 0; const ctx = vm.createContext({
        window: { hotkeys: {}, canvasElem: { addEventListener() { } } }, legendmod: { play: false, gameMode: ':ffa', integrity: true, cursorX: 10, cursorY: 20 },
        $: () => ({ length: 0 }), menuLeftItems: [], lmCtxFresh() { }, lmCtxPlace() { }, menuLeft: { isOpen: () => false, hide() { }, show() { shown++; } }, setTimeout: (f: () => void) => { f(); return 0; },
        hideContextMenu() { }, lmSessionType: () => 'live' });
        vm.runInContext(openMenuSyms + '\nopenContextMenu({ preventDefault() { }, pageX: 1, pageY: 2 });', ctx); return shown; })();
    check('Rotate Map: the team command menu opens in every agar.io mode (FFA, Experimental, Teams, Party, Battle Royale), still not while only spectating',
        agarModes.every((n) => n === 1) && spectating === 0, JSON.stringify({ agarModes, spectating }));
    /* #146 RA-13-06: delayed show and menu item actions (leftClickAttack/Fight/Run) revalidate live
     * session type and connection ownership at execution time across mode/socket switches */
    const gcSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'ui', 'gui-context-chat.js'), 'utf8');
    const slice = gcSrc.slice(gcSrc.indexOf('var _lmCtxOwner'), gcSrc.indexOf('/** @param {MouseEvent} evt */\nfunction openContextMenu4'));
    const timersCtx = new Map<number, () => void>();
    let nextTid = 0;
        const sentCmds: Array<[string, number, number | undefined, number | undefined]> = [];
        let curSession = 'live', hiddenCount = 0, shownLate = 0;
        const sock1 = {}, sock2 = {};
        const gcWin: { hotkeys: Record<string, unknown>; lmActiveUnit?: () => unknown; canvasElem: { addEventListener(): void }; _lmContextMenuX: number; _lmContextMenuY: number } =
            { hotkeys: {}, canvasElem: { addEventListener() { } }, _lmContextMenuX: 0, _lmContextMenuY: 0 };
        const gcLm = { play: true, gameMode: ':ffa', integrity: false, cursorX: 10, cursorY: 20, mapOffsetX: 5, mapOffsetY: -5, _connectSeq: 1, _lmLife: 1, vnr: 0, socket: sock1 };
        const appGc = {
            lastSentClanTag: 'TEAM1',
            sendTeamWave: (x?: number, y?: number) => { sentCmds.push(['wave', 4, x, y]); },
            sendTeamPing: (type: number, x?: number, y?: number) => { sentCmds.push(['ping', type, x, y]); }
        };
        const gcCtx = vm.createContext({
            window: gcWin,
            legendmod: gcLm,
            application: appGc,
            $: () => ({ length: 0 }),
            menuLeftItems: [], lmCtxFresh() { }, lmCtxPlace() { }, menuLeft: { isOpen: () => false, hide() { }, show() { shownLate++; } },
            setTimeout: (f: () => void) => { const id = ++nextTid; timersCtx.set(id, f); return id; },
            clearTimeout: (id: number) => { timersCtx.delete(id); },
            hideContextMenu() { hiddenCount++; },
            lmSessionType: () => curSession
        });
        vm.runInContext(slice, gcCtx);
        const runOpen = (gcCtx as { openContextMenu(e: unknown): void }).openContextMenu;
        const runWave = (gcCtx as { leftClickWave(): void }).leftClickWave;
        const runAtk = (gcCtx as { leftClickAttack(): void }).leftClickAttack;
        const runFight = (gcCtx as { leftClickFight(): void }).leftClickFight;
        const runRun = (gcCtx as { leftClickRun(): void }).leftClickRun;
        const runCmd = (gcCtx as { sendTeamContextCmd(t: number): void }).sendTeamContextCmd;
        const runCancel = (gcCtx as { cancelContextOpen(): void }).cancelContextOpen;
    const flushTimers = () => { const fns = Array.from(timersCtx.values()); timersCtx.clear(); fns.forEach((f) => f()); };

    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    curSession = 'practice';
    flushTimers(); // delayed show now in practice -> must NOT show
    runAtk(); // already-queued action invoked in practice -> must NOT send, still hides
    const blockedPractice = shownLate === 0 && sentCmds.length === 0 && hiddenCount === 1;

    curSession = 'live';
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers(); // shown while live (shownLate === 1)
    gcLm._connectSeq = 2; gcLm.socket = sock2;
    runAtk(); // action invoked on replacement connection -> must NOT send
    const blockedReconnect = shownLate === 1 && sentCmds.length === 0 && hiddenCount === 2;

    /* TAC-F05: same-socket respawn (_lmLife change) and cancellation block stale show/action */
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers(); // shown (shownLate === 2)
    gcLm._lmLife = 2;
    runAtk(); // same-socket respawned life -> must NOT send
    const blockedRespawn = shownLate === 2 && sentCmds.length === 0 && hiddenCount === 3;

    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    runCancel(); // cancelled before timer fires -> stale show blocked
    flushTimers();
    runAtk();
    const blockedCancelled = shownLate === 2 && sentCmds.length === 0 && hiddenCount === 4;

    /* #181 Clan-room / game-mode switch between menu open and selection blocks stale dispatch */
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers(); // shown (shownLate === 3)
    appGc.lastSentClanTag = 'TEAM2';
    runAtk();
    appGc.lastSentClanTag = 'TEAM1';
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers(); // shown (shownLate === 4)
    gcLm.gameMode = ':teams';
    runAtk();
    gcLm.gameMode = ':ffa';
    const blockedClanOrMode = shownLate === 4 && sentCmds.length === 0 && hiddenCount === 6;

    /* Valid open -> Attack -> single-use consumption blocks un-reopened Fight -> reopen for Fight, Run, Wave & Help/Virus + MOUSE RIGHT precedence (AG-02) */
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    gcLm.cursorX = 999; gcLm.cursorY = 999; // moved cursor must NOT override captured (10,20)
    runAtk();
    runFight(); // second click without reopening -> consumed owner must block
    gcLm.cursorX = 30; gcLm.cursorY = 40;
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    runFight();
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    runRun();
    gcLm.cursorX = 50; gcLm.cursorY = 60;
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    runWave();
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    runCmd(5);
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    runCmd(8);
    gcWin.hotkeys['MOUSE RIGHT'] = 'hk-split';
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    runWave(); // MOUSE RIGHT bound -> menu did NOT open, so blocked!
    /* #181 Multibox P2 living while P1 dead + MOUSE LEFT bound still opens tactical menu and ignores background P1 life change */
    delete gcWin.hotkeys['MOUSE RIGHT'];
    gcWin.hotkeys['MOUSE LEFT'] = 'hk-split';
    gcLm.play = false;
    let p2Alive = 1;
    gcWin.lmActiveUnit = () => (p2Alive === 1
        ? { slotId: 2, gen: 1, life: 4, lifeGen: 1, alive: true }
        : p2Alive === 0
            ? { slotId: 0, gen: 0, life: 0, lifeGen: 0, alive: false }
            : null);
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    gcLm._lmLife = 3; // background P1 spawn/life does not invalidate living P2 owner
    runAtk();
    p2Alive = 0; // dead unit object ({ alive: false }) -> menu must stay closed
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    p2Alive = -1; // both dead/null -> menu must stay closed
    runOpen({ preventDefault() { }, pageX: 1, pageY: 2 });
    flushTimers();
    const expectedCmds = '[["ping",9,10,20],["ping",10,30,40],["ping",11,30,40],["wave",4,50,60],["ping",5,50,60],["ping",8,50,60],["ping",9,50,60]]';
    check('#146 RA-13-06 + TAC-F05 + AG-02 + #181: team commander context menu supports Wave/Attack/Fight/Run/pings, single-use owner, MOUSE RIGHT precedence, P2 living while P1 dead, and rejects stale actions across practice/reconnect/respawn/clan/mode',
        blockedPractice && blockedReconnect && blockedRespawn && blockedCancelled && blockedClanOrMode && shownLate === 11 && JSON.stringify(sentCmds) === expectedCmds,
        JSON.stringify({ blockedPractice, blockedReconnect, blockedRespawn, blockedCancelled, blockedClanOrMode, sentCmds, shownLate, hiddenCount }));
}
/* #181 TAC-F06: trusted control-only [DosAttack] suppresses ordinary chat messageSound without silencing normal chat */
{
    const cuSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'app', 'app-chat-upload.js'), 'utf8').replace(/\r\n/g, '\n');
    let soundCount = 0;
    const cuCtx = vm.createContext({
        window: { _lmReplayQuiet: 0, _lmRpAt: -1, LMEvents: { _has: () => false }, chatLimit: 50 },
        document: { getElementById: () => null, head: { appendChild() { } }, createElement: () => ({ id: '', textContent: '' }), hidden: false },
        LM: {},
        defaultmapsettings: { coloredNicks: false, showChatBox: false, hideChat: false, chatSounds: true, mentionNotify: false, chatShowId: false },
        legendmod: { cellcolors: {} },
        application: { teamPlayers: [] },
        $: () => ({ val: () => '' }),
        fancyCount2: (s: string) => s.length,
        toastr: { success: () => ({ addClass() { } }) }
    });
    const dcmMatch = cuSrc.match(/displayChatMessage\([^\)]*\)\s*\{[\s\S]*?\n\s{8}\},/);
    if (dcmMatch) {
        vm.runInContext('var obj = ({ ' + dcmMatch[0] + ' playerID: 42, chatHistory: [], commandHistory: [], escapeHTML: function(s){return String(s);}, parseMessage: function(s){return String(s);}, _lmChatText: function(s){return String(s);}, _lmChatRepeat: function(){return null;}, addChatUser: function(){}, messageSound: {}, playSound: function(){ soundCount++; } });', cuCtx);
        (cuCtx as { soundCount?: number }).soundCount = 0;
        vm.runInContext('obj.playSound = function(){ soundCount++; }; obj.displayChatMessage("12:00", 101, 99, "Mate: [DosAttack]100,200[/DosAttack]", null, null, true);', cuCtx);
        const silentTrusted = (cuCtx as { soundCount: number }).soundCount === 0;
        vm.runInContext('obj.displayChatMessage("12:00", 101, 99, "Mate: dont send [DosAttack]100,200[/DosAttack]", null, null, true);', cuCtx);
        const playsNormalMention = (cuCtx as { soundCount: number }).soundCount === 1;
        vm.runInContext('obj.displayChatMessage("12:00", 101, 99, "Mate: [DosAttack] , [/DosAttack]", null, null, true);', cuCtx);
        const playsWhitespaceBad = (cuCtx as { soundCount: number }).soundCount === 2;
        vm.runInContext('obj.displayChatMessage("12:00", 101, 99, "Mate: [DosAttack]100,200[/DosAttack]", null, null, false);', cuCtx);
        const playsUntrusted = (cuCtx as { soundCount: number }).soundCount === 3;
        void soundCount;
        check('#181 TAC-F06: legacy [DosAttack] skips messageSound only for trusted exact control-only lines',
            silentTrusted && playsNormalMention && playsWhitespaceBad && playsUntrusted,
            JSON.stringify({ silentTrusted, playsNormalMention, playsWhitespaceBad, playsUntrusted }));

        /* R07 with LM.chat loaded: legacy protocol lines never enter chatHistory/commandHistory or play sound while [img]/[yt]/normal chat stay intact */
        const handledCmds: Array<[string, boolean]> = [];
        const cuR7Win: Record<string, unknown> = {
            _lmReplayQuiet: 0, _lmRpAt: -1, LMEvents: { _has: () => false }, chatLimit: 50,
            LM: {}, URL, Date, RegExp, String, Number, Array, Object, decodeURIComponent, encodeURIComponent,
            setTimeout: () => 1, clearTimeout() { },
            Premadeletter123: 'S', Premadeletter39: 'T'
        };
        cuR7Win['window'] = cuR7Win;
        cuR7Win['lmWinGet'] = (k: string) => cuR7Win[k];
        cuR7Win['lmWinSet'] = (k: string, v: unknown) => { cuR7Win[k] = v; };
        const cuR7Ctx = vm.createContext({
            window: cuR7Win,
            URL, Date, RegExp, String, Number, Array, Object, decodeURIComponent, encodeURIComponent,
            setTimeout: () => 1, clearTimeout() { },
            lmWinGet: (k: string) => cuR7Win[k],
            lmWinSet: (k: string, v: unknown) => { cuR7Win[k] = v; },
            Premadeletter123: 'S', Premadeletter39: 'T',
            document: { getElementById: () => null, head: { appendChild() { } }, createElement: () => ({ id: '', textContent: '' }), hidden: false },
            defaultmapsettings: { coloredNicks: false, showChatBox: false, hideChat: false, chatSounds: true, mentionNotify: false, chatShowId: false },
            legendmod: { cellcolors: {} },
            application: { teamPlayers: [] },
            $: () => ({ val: () => '' }),
            fancyCount2: (s: string) => s.length,
            toastr: { info: () => ({ addClass() { } }), warning: () => ({ addClass() { } }), error: () => ({ addClass() { } }), success: () => ({ addClass() { } }) },
            lmT: (k: string) => k,
            _lmxT: (k: string) => k
        });
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'utils', 'html-escape.js'), 'utf8'), cuR7Ctx);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'i18n', 'i18n-bridge.js'), 'utf8'), cuR7Ctx);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'chat', 'chat-embeds.js'), 'utf8'), cuR7Ctx);
        vm.runInContext('var LM = window.LM; LM.chat.handleCommand = function(c, _n, _el, t) { handledRef.push([String(c), !!t]); };', Object.assign(cuR7Ctx, { handledRef: handledCmds, soundR7: 0 }));
        vm.runInContext('var objR7 = ({ ' + dcmMatch[0] + ' playerID: 42, chatHistory: [], commandHistory: [], escapeHTML: function(s){return String(s);}, parseMessage: function(s){return String(s);}, _lmChatText: function(s){return String(s);}, _lmChatRepeat: function(){return null;}, addChatUser: function(){}, messageSound: {}, playSound: function(){ soundR7++; } });', cuR7Ctx);
        vm.runInContext(
            'objR7.displayChatMessage("12:00", 101, 99, "Mate: [tag]ALLY[/tag]", null, null, true);' +
            'objR7.displayChatMessage("12:00", 101, 99, "Mate: [srv]agar.io/?sip=wss://x.y:1[/srv]", null, null, true);' +
            'objR7.displayChatMessage("12:00", 101, 99, "Mate: [img]https://example.com/a.png[/img]", null, null, false);' +
            'objR7.displayChatMessage("12:00", 101, 99, "Mate: [yt]dQw4w9WgXcQ[/yt]", null, null, false);' +
            'objR7.displayChatMessage("12:00", 101, 99, "Mate: hello world", null, null, false);',
            cuR7Ctx
        );
        const r7State = cuR7Ctx as { objR7: { chatHistory: Array<{ message: string }>; commandHistory: unknown[] }; soundR7: number };
        const r7SuppressedOk = r7State.objR7.chatHistory.length === 3 && r7State.objR7.commandHistory.length === 0 &&
            r7State.soundR7 === 3 && handledCmds.length === 2 &&
            r7State.objR7.chatHistory.map((h) => h.message).join('|') === '[img]https://example.com/a.png[/img]|[yt]dQw4w9WgXcQ[/yt]|hello world';
        check('R07 displayChatMessage suppression: legacy protocol/invite lines bypass chatHistory/sound while [img]/[yt]/normal chat remain intact',
            r7SuppressedOk, JSON.stringify({ histLen: r7State.objR7.chatHistory.length, soundR7: r7State.soundR7, handledCmds }));
    } else {
        check('#181 TAC-F06: displayChatMessage slice found', false, 'missing');
    }
}

/* R06 Delta compatibility add-on parser hardening (LmAddonForDelta.user.js) */
{
    const deltaSrc = fs.readFileSync(path.join(_root, 'ExampleScripts', 'LmAddonForDelta.user.js'), 'utf8').replace(/\r\n/g, '\n');
    const iifeStart = deltaSrc.lastIndexOf('/*', deltaSrc.indexOf('[LM] Delta Chat Commands'));
    const obsPos = deltaSrc.indexOf('__LM_DELTA_CHAT_OBS__', iifeStart);
    const iifeEnd = deltaSrc.indexOf('})();', obsPos) + 5;
    const dToasts: string[] = [];
    let dTagVal = '';
    const dCtx: Record<string, unknown> = {
        console: { log() { }, warn() { } },
        Date, Math, RegExp, URL, Array, String, Number, encodeURIComponent, Set, Map, Event,
        setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { },
        addEventListener() { },
        document: {
            body: {},
            querySelector: () => null,
            querySelectorAll: () => [],
            getElementById: (id: string) => id === 'clantag' ? { value: dTagVal } : null
        },
        MutationObserver: class { observe() { } disconnect() { } },
        toastr: { info: (m: string) => dToasts.push(m), warning: (m: string) => dToasts.push(m), error: (m: string) => dToasts.push(m), success: (m: string) => dToasts.push(m) },
        LOG_TAG: '[LM] ',
        LM_IMG_EXTS: /\.(png|jpe?g|gif|webp|avif|bmp|ico|svg)(\?|#|$)/i,
        lmEsc: (s: unknown) => String(s),
        lmDeltaInput: (_d: unknown, k: string) => k === 'tag' ? { value: dTagVal } : null
    };
    dCtx['window'] = dCtx;
    dCtx['win'] = dCtx;
    vm.createContext(dCtx);
    const exposedIife = deltaSrc.slice(iifeStart, iifeEnd).replace(
        'if (!win.__LM_DELTA_CHAT_OBS__)',
        'win.__testDeltaParse = LM_ParseChatCommand; if (!win.__LM_DELTA_CHAT_OBS__)'
    );
    vm.runInContext(exposedIife, dCtx);
    const parseDelta = (dCtx as { __testDeltaParse(t: string, n: string, e: null, l: null): boolean }).__testDeltaParse;
    dTagVal = '';
    const noTagBlocksInvite = !parseDelta('[url]https://example.com[/url]', 'Ally', null, null) &&
        !parseDelta('[tag]ALLY[/tag]', 'Ally', null, null) && dToasts.length === 0;
    const imgAllowedWithoutTag = parseDelta('[img]https://example.com/a.png[/img]', 'Someone', null, null) && dToasts.length === 1;
    dToasts.length = 0;
    dTagVal = 'CLAN';
    const spoofedBlocked = !parseDelta('[discord]https://evil.com/?discord.gg/abc[/discord]', 'Ally', null, null) &&
        !parseDelta('[yut]https://evil.com/?v=dQw4w9WgXcQ[/yut]', 'Ally', null, null) &&
        !parseDelta('[tag]' + 'X'.repeat(65) + '[/tag]', 'Ally', null, null) &&
        !parseDelta('ignore [url]https://example.com[/url]', 'Ally', null, null) &&
        !parseDelta('[url]https://example.com[/url] [tag]BAD[/tag]', 'Ally', null, null) &&
        dToasts.length === 0;
    const validAllowed = parseDelta('[discord]https://discord.gg/valid123[/discord]', 'Ally', null, null) &&
        parseDelta('[yut]https://youtu.be/dQw4w9WgXcQ[/yut]', 'Ally', null, null) &&
        parseDelta('[tag]ALLY[/tag]', 'Ally', null, null) &&
        dToasts.length === 3 && dToasts[1]!.indexOf('https://www.youtube.com/embed/dQw4w9WgXcQ') !== -1;
    const noToastrHook = !(dCtx['toastr'] as { __LM_CHATCMD_HOOKED__?: boolean }).__LM_CHATCMD_HOOKED__;
    check('R06 LmAddonForDelta.user.js hardening: strict YouTube/Discord hosts, no [yut]->URL fallback, active tag gate for team invites, tag length bound, no toastr command hook',
        noTagBlocksInvite && imgAllowedWithoutTag && spoofedBlocked && validAllowed && noToastrHook &&
        deltaSrc.indexOf('referrerpolicy="strict-origin-when-cross-origin"') !== -1,
        JSON.stringify({ noTagBlocksInvite, imgAllowedWithoutTag, spoofedBlocked, validAllowed, noToastrHook, dToastsLen: dToasts.length }));

    /* #193 SH-R03 + SH-R05: active iframe disposal on chat/toast teardown & modernized shortcut HUD toggle state */
    const disposeSrc = mainAst.members('_lmDisposeChatMedia');
    const ifr = { tagName: 'IFRAME', src: 'https://www.youtube.com/embed/dQw4w9WgXcQ', attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; }, parentNode: { removeChild(_n: unknown) { ifr.parentNode = null as never; } } };
    const boxRoot = { tagName: 'DIV', querySelectorAll: () => [ifr] };
    const dispObj = vm.runInContext('({' + disposeSrc + '})', vm.createContext({})) as { _lmDisposeChatMedia(r: unknown): void };
    dispObj._lmDisposeChatMedia(boxRoot);
    const disposedOk = ifr.src === 'about:blank' && ifr.attrs['src'] === 'about:blank' && !ifr.parentNode;

    const ptStates: Record<string, { shown: boolean; cls: Set<string>; attrs: Record<string, string> }> = {};
    const ptEl = (sel: string) => ptStates[sel] || (ptStates[sel] = { shown: false, cls: new Set(), attrs: {} });
    const ptCtx: Record<string, unknown> = {
        LM: {}, seticon: 'YES', setmessagecom: 'YES', setyt: 'YES', setscriptingcom: 'YES',
        $: (sel: string) => ({
            show() { ptEl(sel).shown = true; return this; },
            hide() { ptEl(sel).shown = false; return this; },
            addClass(c: string) { ptEl(sel).cls.add(c); return this; },
            removeClass(c: string) { ptEl(sel).cls.delete(c); return this; },
            attr(k: string, v: string) { ptEl(sel).attrs[k] = v; return this; }
        })
    };
    ptCtx['window'] = ptCtx;
    ptCtx['jQuery'] = ptCtx['$'];
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'ui', 'panel-toggles.js'), 'utf8'), vm.createContext(ptCtx));
    (ptCtx['seticonfunction'] as () => void)();
    const iconOpenOk = ptEl('#images-hud').shown && ptEl('#Images').cls.has('active') && ptEl('#Images').attrs['aria-expanded'] === 'true';
    (ptCtx['setytfunction'] as () => void)();
    const ytSwitchOk = !ptEl('#images-hud').shown && !ptEl('#Images').cls.has('active') && ptEl('#Images').attrs['aria-expanded'] === 'false' &&
        ptEl('#yt-hud').shown && ptEl('#yout').cls.has('active') && ptEl('#yout').attrs['aria-expanded'] === 'true';
    const domSetupSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'boot', 'dom-setup.js'), 'utf8');
    const domModernOk = domSetupSrc.indexOf('padding-center') === -1 && domSetupSrc.indexOf('lm-shortcut-row') !== -1;
    check('#193 SH-R03 + SH-R05: media disposal clears iframes before removal; panel-toggles syncs active & aria-expanded; dom-setup cleans shortcut HUD markup',
        disposedOk && iconOpenOk && ytSwitchOk && domModernOk,
        JSON.stringify({ disposedOk, iconOpenOk, ytSwitchOk, domModernOk }));

    /* #199: one row at a time; an outside click or tap, Escape or a mode change closes it; a click on the
     * game that closes it is stopped before the game (no split / feed), its follow-up mousedown and click
     * too; clicks in the toolbar (direct toggles: speaker, PiP) keep the row open; listeners only while open */
    {
        type Ev = { type: string; target: unknown; key: string | undefined; cancelable: boolean; prevented: boolean; stopped: boolean; preventDefault(): void; stopImmediatePropagation(): void };
        const mkEv = (type: string, target: unknown, key?: string): Ev => ({ type, target, key, cancelable: true, prevented: false, stopped: false,
            preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } });
        const mkEl = (tag: string, inToolbar: boolean, inMinimap = false) => {
            const n = { tagName: tag, blurred: 0, isContentEditable: false, closest(sel: string) { return sel === '#minimap-hud' ? (inMinimap ? {} : null) : (inToolbar ? {} : null); }, blur() { n.blurred++; }, contains: (_x: unknown) => false };
            return n;
        };
        const shown: Record<string, boolean> = {};
        const listeners: Record<string, Array<(e: Ev) => void>> = {};
        const evOn: Record<string, Array<() => void>> = {};
        const timers: Array<() => void> = [];
        const trigger = mkEl('BUTTON', true), canvas = mkEl('CANVAS', false), mmCanvas = mkEl('CANVAS', false, true), chatInput = mkEl('INPUT', false),
            speaker = mkEl('BUTTON', true), body = mkEl('BODY', false);
        let overlaysShown = false, miniView: string | null = null, miniClosed = 0;
        const doc = {
            body, documentElement: {}, activeElement: null as unknown,
            querySelector: (sel: string) => sel === '#Images' ? trigger : { contains: (x: unknown) => x === speaker && false },
            getElementById: (id: string) => id === 'overlays' ? { getClientRects: () => (overlaysShown ? [1] : []) } : null
        };
        const tc: Record<string, unknown> = {
            LM: { ui: { miniScripts: { current: () => miniView, closeView() { miniClosed++; } } } }, seticon: 'YES', setmessagecom: 'YES', setyt: 'YES', setscriptingcom: 'YES',
            $: (sel: string) => ({ show() { shown[sel] = true; return this; }, hide() { shown[sel] = false; return this; }, addClass() { return this; }, removeClass() { return this; }, attr() { return this; } }),
            document: doc,
            addEventListener(t: string, fn: (e: Ev) => void) { (listeners[t] = listeners[t] || []).push(fn); },
            removeEventListener(t: string, fn: (e: Ev) => void) { listeners[t] = (listeners[t] || []).filter((f) => f !== fn); },
            setTimeout(fn: () => void) { timers.push(fn); return timers.length; },
            clearTimeout() { },
            LMEvents: { on(n: string, fn: () => void) { (evOn[n] = evOn[n] || []).push(fn); } }
        };
        tc['window'] = tc;
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'ui', 'panel-toggles.js'), 'utf8'), vm.createContext(tc));
        const ui = (tc['LM'] as { ui: { showPanel(n: string): void; hidePanel(n: string): void; togglePanel(n: string): void } }).ui;
        const fire = (t: string, e: Ev) => { (listeners[t] || []).slice().forEach((f) => f(e)); return e; };
        const bound = () => ['pointerdown', 'mousedown', 'touchstart', 'click', 'keydown'].every((t) => (listeners[t] || []).length === 1);
        const none = () => ['pointerdown', 'mousedown', 'touchstart', 'click', 'keydown'].every((t) => !(listeners[t] || []).length);

        const idleNoListeners = none();
        ui.showPanel('icon'); ui.showPanel('yt');
        const oneAtATime = shown['#images-hud'] === false && shown['#yt-hud'] === true && tc['seticon'] === 'YES' && tc['setyt'] === 'NO' && bound();
        ui.togglePanel('msgcom');
        const toggleOne = shown['#yt-hud'] === false && shown['#msgcommands-hud'] === true && tc['setmessagecom'] === 'NO';
        /* inside the toolbar: a direct toggle (speaker, PiP) and the open row keep it open, nothing stopped */
        const inside = fire('pointerdown', mkEv('pointerdown', speaker));
        const insideKeeps = tc['setmessagecom'] === 'NO' && !inside.stopped && !inside.prevented;
        /* outside on another control (the chat input): closes, the control gets its click */
        const onChat = fire('pointerdown', mkEv('pointerdown', chatInput));
        const chatCloses = tc['setmessagecom'] === 'YES' && !onChat.stopped;
        /* outside on the game: closes and the press never reaches the game, nor its mousedown / touchstart / click */
        ui.showPanel('icon');
        doc.activeElement = trigger;
        const pd = fire('pointerdown', mkEv('pointerdown', canvas));
        const md = fire('mousedown', mkEv('mousedown', canvas));
        const ts = fire('touchstart', mkEv('touchstart', canvas));
        const ck = fire('click', mkEv('click', canvas));
        /* the next press on the game is the game's again */
        const next = fire('pointerdown', mkEv('pointerdown', canvas)), nextMd = fire('mousedown', mkEv('mousedown', canvas));
        const gameSwallowed = tc['seticon'] === 'YES' && shown['#images-hud'] === false && pd.stopped && pd.prevented && md.stopped && ts.stopped && ck.stopped && trigger.blurred === 1 &&
            !next.stopped && !nextMd.stopped;
        /* the minimap canvas is not the game surface: closes without stopping (its own click goes on) */
        while (timers.length) timers.shift()!();
        const unboundAfter = none();
        ui.showPanel('icon');
        const mmc = fire('pointerdown', mkEv('pointerdown', mmCanvas));
        const minimapNotSwallowed = tc['seticon'] === 'YES' && !mmc.stopped;
        /* #276 A4-HUD-10: an open row a HUD layout hides (its minimap display:none, no client rects) closes on the next game
         * press without taking it (the press was swallowed with nothing on screen) */
        ui.showPanel('icon');
        const qsWas = doc.querySelector, hidRow = { getClientRects: () => [] as number[], contains: (_x: unknown) => false as const };
        doc.querySelector = (sel: string) => sel === '#images-hud' ? hidRow : qsWas(sel);
        const hidPress = fire('pointerdown', mkEv('pointerdown', canvas));
        doc.querySelector = qsWas;
        check('#276 A4-HUD-10: a row whose minimap a HUD layout hides closes on a game press that reaches the game (not swallowed)',
            tc['seticon'] === 'YES' && !hidPress.stopped && !hidPress.prevented, JSON.stringify({ flag: tc['seticon'], stopped: hidPress.stopped }));
        /* Escape: closes and is taken (no menu toggle); not from a text field; not while the menu is open; the
         * Mini Scripts panel closes first (its own Escape) */
        ui.showPanel('yt');
        const escField = fire('keydown', mkEv('keydown', chatInput, 'Escape'));
        const fieldKeeps = tc['setyt'] === 'NO' && !escField.stopped;
        overlaysShown = true;
        const escMenu = fire('keydown', mkEv('keydown', body, 'Escape'));
        const menuKeeps = tc['setyt'] === 'NO' && !escMenu.stopped;
        overlaysShown = false;
        const esc = fire('keydown', mkEv('keydown', body, 'Escape'));
        const escCloses = tc['setyt'] === 'YES' && esc.stopped && esc.prevented;
        ui.showPanel('scripting'); miniView = 'diagnostics';
        const escMini = fire('keydown', mkEv('keydown', body, 'Escape'));
        const miniFirst = tc['setscriptingcom'] === 'NO' && !escMini.stopped;
        miniView = null;
        /* a mode change (server, game mode, disconnect, replay) closes it; the row's panel with it */
        const closedBefore = miniClosed;
        (evOn['serverChange'] || []).forEach((f) => f());
        const modeCloses = tc['setscriptingcom'] === 'YES' && miniClosed === closedBefore + 1;
        ui.showPanel('icon');
        (evOn['replayStart'] || []).forEach((f) => f());
        const replayCloses = tc['seticon'] === 'YES' && ['serverChange', 'gameModeChange', 'disconnect', 'replayStart', 'replayStop'].every((n) => (evOn[n] || []).length === 1);
        check('#199 toolbar rows: one at a time; outside click/tap, Escape and mode changes close the open row; a closing press on the game is stopped (pointerdown, mousedown, touchstart, click) and its trigger loses the focus; toolbar clicks (direct toggles) keep it; listeners only while open',
            idleNoListeners && oneAtATime && toggleOne && insideKeeps && chatCloses && gameSwallowed && unboundAfter && minimapNotSwallowed && fieldKeeps && menuKeeps && escCloses && miniFirst && modeCloses && replayCloses,
            JSON.stringify({ idleNoListeners, oneAtATime, toggleOne, insideKeeps, chatCloses, gameSwallowed, unboundAfter, minimapNotSwallowed, fieldKeeps, menuKeeps, escCloses, miniFirst, modeCloses, replayCloses }));

        /* #199 MM-R04: the closing press's contextmenu (right click, long press: it opened the team's tactical menu)
         * is swallowed too, and for as long as that press is held (past SWALLOW_MS) until shortly after its
         * pointerup / pointercancel; a new press (another finger, the next click) is the game's; the listeners stay
         * while the closing press is held and go after it */
        let clk = 1000;
        const l2: Record<string, Array<(e: Ev) => void>> = {};
        /* timers with their due time (the hold watchdog, MM-R09, is due after 4 s: runT runs those due within 2 s) */
        const t2: Array<{ fn: () => void; at: number; live: boolean }> = [];
        const dl2: Record<string, Array<(e: Ev) => void>> = {};
        const doc2 = Object.assign({}, doc, {
            hidden: false,
            addEventListener(t: string, fn: (e: Ev) => void) { (dl2[t] = dl2[t] || []).push(fn); },
            removeEventListener(t: string, fn: (e: Ev) => void) { dl2[t] = (dl2[t] || []).filter((f) => f !== fn); }
        });
        const tc2: Record<string, unknown> = Object.assign({}, tc, {
            seticon: 'YES', setmessagecom: 'YES', setyt: 'YES', setscriptingcom: 'YES', _lmPanelTogglesLoaded: false, document: doc2,
            addEventListener(t: string, fn: (e: Ev) => void) { (l2[t] = l2[t] || []).push(fn); },
            removeEventListener(t: string, fn: (e: Ev) => void) { l2[t] = (l2[t] || []).filter((f) => f !== fn); },
            setTimeout(fn: () => void, ms?: number) { t2.push({ fn, at: clk + (ms || 0), live: true }); return t2.length; },
            clearTimeout(id: number) { const e = t2[id - 1]; if (e) e.live = false; },
            Date: { now: () => clk }
        });
        tc2['window'] = tc2;
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'ui', 'panel-toggles.js'), 'utf8'), vm.createContext(tc2));
        const ui2 = (tc2['LM'] as { ui: { showPanel(n: string): void } }).ui;
        const f2 = (t: string, target: unknown, pointerId?: number) => { const e = Object.assign(mkEv(t, target), pointerId === undefined ? {} : { pointerId }); (l2[t] || []).slice().forEach((f) => f(e)); return e; };
        const types2 = ['pointerdown', 'mousedown', 'touchstart', 'click', 'contextmenu', 'pointerup', 'pointercancel', 'keydown', 'blur'];
        const none2 = () => types2.every((t) => !(l2[t] || []).length) && !(dl2['visibilitychange'] || []).length;
        const runT = (within = 2000) => {
            for (let more = true; more;) {
                more = false;
                for (const e of t2) if (e.live && e.at <= clk + within) { e.live = false; more = true; e.fn(); }
            }
        };
        /* a right click on the game: its mousedown and its contextmenu (after the mouseup on Windows) */
        ui2.showPanel('icon');
        const rPd = f2('pointerdown', canvas, 1), rMd = f2('mousedown', canvas); f2('pointerup', canvas, 1); clk += 50;
        const rCm = f2('contextmenu', canvas);
        const nPd = f2('pointerdown', canvas, 2), nCm = f2('contextmenu', canvas);
        const rightOk = tc2['seticon'] === 'YES' && rPd.stopped && rMd.stopped && rCm.stopped && rCm.prevented && !nPd.stopped && !nCm.stopped;
        runT(); const rightUnbound = none2();
        /* a long press (900 ms, past SWALLOW_MS): its contextmenu and the click after its release; the listeners wait */
        ui2.showPanel('yt');
        const lPd = f2('pointerdown', canvas, 5), lTs = f2('touchstart', canvas); runT();
        const heldBound = (l2['contextmenu'] || []).length === 1;
        clk += 900; const lCm = f2('contextmenu', canvas);
        clk += 100; f2('pointerup', canvas, 5); clk += 100; const lCk = f2('click', canvas);
        const longOk = tc2['setyt'] === 'YES' && lPd.stopped && lTs.stopped && heldBound && lCm.stopped && lCm.prevented && lCk.stopped;
        runT(); const longUnbound = none2();
        /* a cancelled press ends it: a later press on the game is the game's */
        ui2.showPanel('icon');
        f2('pointerdown', canvas, 7); f2('pointercancel', canvas, 7); clk += 1000;
        const cMd = f2('mousedown', canvas);
        runT(); const cancelOk = !cMd.stopped && none2();
        /* a second finger while the closing one is held: its own press goes to the game */
        ui2.showPanel('msgcom');
        const mPd = f2('pointerdown', canvas, 8), m2Pd = f2('pointerdown', canvas, 9), m2Ts = f2('touchstart', canvas);
        runT();
        /* MM-R08: the first finger keeps its own events (its contextmenu) after the second one's press; the second's are
         * the game's; the listeners stay until the first finger is up */
        const m8Cm = f2('contextmenu', canvas, 8), m9Cm = f2('contextmenu', canvas, 9), mMd = f2('mousedown', canvas);
        const mHeld = (l2['contextmenu'] || []).length === 1;
        f2('pointerup', canvas, 9); const m8Still = f2('contextmenu', canvas, 8);
        f2('pointerup', canvas, 8); clk += 50; const m8Ck = f2('click', canvas, 8), m9Ck = f2('click', canvas, 9);
        runT();
        const multiOk = mPd.stopped && !m2Pd.stopped && !m2Ts.stopped && m8Cm.stopped && !m9Cm.stopped && !mMd.stopped && mHeld && m8Still.stopped && m8Ck.stopped && !m9Ck.stopped && none2();
        /* MM-R09: a closing press that never ends (no pointerup / pointercancel) is given up when the window loses the
         * focus, when the page is hidden and after 4 s: its later events and a new press are the game's, the listeners go */
        ui2.showPanel('icon');
        f2('pointerdown', canvas, 13);
        (l2['blur'] || []).slice().forEach((f) => f(mkEv('blur', tc2)));
        const bCm = f2('contextmenu', canvas, 13); runT(); const blurOk = !bCm.stopped && none2();
        ui2.showPanel('yt');
        f2('pointerdown', canvas, 14); doc2.hidden = true;
        (dl2['visibilitychange'] || []).slice().forEach((f) => f(mkEv('visibilitychange', doc2)));
        doc2.hidden = false;
        const hCm = f2('contextmenu', canvas, 14); runT(); const hiddenOk = !hCm.stopped && none2();
        ui2.showPanel('msgcom');
        f2('pointerdown', canvas, 15); runT();
        const wHeld = (l2['contextmenu'] || []).length === 1;
        clk += 4100; runT(0);
        const wCm = f2('contextmenu', canvas, 15), wPd = f2('pointerdown', canvas, 16);
        const watchOk = wHeld && !wCm.stopped && !wPd.stopped && none2();
        /* a contextmenu inside the toolbar or while a row is open (keyboard menu key) does not close it */
        ui2.showPanel('icon');
        const kCm = f2('contextmenu', canvas);
        const keepOk = tc2['seticon'] === 'NO' && !kCm.stopped;
        /* #199 MM-R10 / MM-R11 (review 7657300212): the four sequences of the review. A closing press keeps both events of
         * its tail (click then contextmenu, and the other order); the same mouse pointer pressed again is a new press (it
         * and its click are the game's); a closing press's late event is matched before another open row (it neither
         * closes nor reaches that row) and keeps its own after that row is closed by another press; at most 4 closing
         * presses are tracked (the oldest let go), and the listeners go */
        clk += 1000; runT();
        const s1d = f2('pointerdown', canvas, 1); f2('pointerup', canvas, 1); clk += 50;
        const s1c = f2('click', canvas, 1), s1m = f2('contextmenu', canvas, 1);
        const seq1 = tc2['seticon'] === 'YES' && s1d.stopped && s1c.stopped && s1m.stopped;
        clk += 1000; runT();
        ui2.showPanel('icon');
        f2('pointerdown', canvas, 1); f2('pointerup', canvas, 1); clk += 50;
        const s2m = f2('contextmenu', canvas, 1), s2c = f2('click', canvas, 1);
        const seq2 = s2m.stopped && s2c.stopped;
        clk += 1000; runT();
        ui2.showPanel('icon');
        f2('pointerdown', canvas, 1); f2('pointerup', canvas, 1); clk += 50;
        const s3d = f2('pointerdown', canvas, 1), s3c = f2('click', canvas, 1);
        const seq3 = !s3d.stopped && !s3c.stopped;
        f2('pointerup', canvas, 1); clk += 1000; runT();
        ui2.showPanel('icon');
        const s4a = f2('pointerdown', canvas, 11);
        ui2.showPanel('yt');
        const s4late = f2('contextmenu', canvas, 11);
        const ytStill = tc2['setyt'] === 'NO';
        const s4b = f2('pointerdown', canvas, 12);
        const s4late2 = f2('contextmenu', canvas, 11), s4own12 = f2('contextmenu', canvas, 12);
        f2('pointerup', canvas, 11); f2('pointerup', canvas, 12); clk += 1000; runT();
        const seq4 = s4a.stopped && s4late.stopped && ytStill && s4b.stopped && tc2['setyt'] === 'YES' && s4late2.stopped && s4own12.stopped && none2();
        for (let i = 0; i < 6; i++) { ui2.showPanel('icon'); f2('pointerdown', canvas, 40 + i); }
        const gOldest = f2('contextmenu', canvas, 40), gKept = f2('contextmenu', canvas, 42), gNewest = f2('contextmenu', canvas, 45);
        for (let i = 0; i < 6; i++) f2('pointerup', canvas, 40 + i);
        clk += 1000; runT();
        const gBounded = !gOldest.stopped && gKept.stopped && gNewest.stopped && none2();
        check('#199 MM-R10 / MM-R11 toolbar dismissal: a closing press keeps both events of its tail (click and contextmenu in either order); the same pointer pressed again is a new press, not swallowed; a closing press\'s late events are matched before another open row and keep their owner after that row is closed by another press; at most 4 closing presses tracked; listeners go',
            seq1 && seq2 && seq3 && seq4 && gBounded, JSON.stringify({ seq1, seq2, seq3, seq4, gBounded }));
        check('#199 MM-R04 toolbar dismissal: the closing press\'s contextmenu (right click, long press) is swallowed, also past 500 ms while that press is held and its click after the release; pointercancel ends it; another finger\'s press and the next press are the game\'s; listeners stay while the press is held and go after',
            rightOk && rightUnbound && longOk && longUnbound && cancelOk && multiOk && keepOk,
            JSON.stringify({ rightOk, rightUnbound, longOk, longUnbound, cancelOk, multiOk, keepOk }));
        check('#199 review MM-R08 / MM-R09 toolbar dismissal: a second finger\'s press does not take the closing press\'s ownership (its contextmenu and click are still swallowed until it ends, the second finger\'s events are the game\'s); a closing press that never ends is given up on a focus loss, a hidden page or after 4 s, and the listeners go',
            multiOk && blurOk && hiddenOk && watchOk, JSON.stringify({ multiOk, blurOk, hiddenOk, watchOk }));
    }
}

async function a06ChatAndClipboardGuards(): Promise<void> {
    /* 1. #179 RA-15-01: _lmSendTranslated verifies live Multibox unit object, slotEpoch, connectionGeneration, and socket */
    const runTrCase = async (mutator: ((u: Record<string, unknown>, swap: (nu: Record<string, unknown>) => void) => void) | null) => {
        let resolveTr: (s: string) => void = () => { };
        let unit: Record<string, unknown> = { slotId: 2, slotEpoch: 1, connectionGeneration: 1, socket: { id: 1 } };
        const sent: string[] = [], warned: string[] = [];
        const appObj: Record<string, unknown> = {
            lastMessageSentTime: 0, lastSentClanTag: '', lastSentPartyToken: '', lastSentServerToken: '',
            _lmRelayOpen: () => true, socket: { id: 'relay' }, _lmSendingTranslated: false,
            _lmSendTranslated: null as unknown
        };
        const ctx: Record<string, unknown> = {
            console, JSON, Date, Math, Promise, setTimeout: (f: () => void) => { f(); return 1; },
            $: () => ({ val: () => '' }),
            toastr: { warning: (m: string) => { warned.push(m); } },
            _lmG1tag: (_a: unknown, t: string) => t,
            _lmElTeamChat: () => false,
            lmMbProfileIdx: () => 0, lmMbSlotOf: (u: { slotId?: number }) => u.slotId ?? -1,
            profiles: [{ nick: 'SameNick' }],
            getActiveSpect: () => unit,
            multiboxPlayerEnabled: 2,
            legendmod: { _connectSeq: 1, isLegendWorld: false, isSocketOpen: () => true, socket: { id: 'main' } },
            LM: {
                isLegendWorld: false,
                i18n: {
                    parseOutgoing: (t: string) => ({ lang: 'fr', body: t.slice(4) }),
                    translateOutgoing: () => new Promise<string>((r) => { resolveTr = r; })
                }
            },
            application: appObj
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(sendTr, ctx);
        (appObj['_lmSendTranslated'] as (v: string, o: () => boolean, s: (l: string) => boolean) => boolean)(
            '/fr hello', () => true, (line: string) => { sent.push(line); return true; }
        );
        if (mutator) mutator(unit, (nu) => { unit = nu; });
        resolveTr('bonjour');
        await Promise.resolve(); await Promise.resolve();
        return { sent: sent.length, warned: warned.slice() };
    };
    const rUnchanged = await runTrCase(null);
    const rObjReplaced = await runTrCase((_u, swap) => swap({ slotId: 2, slotEpoch: 1, connectionGeneration: 1, socket: { id: 1 } }));
    const rEpochInc = await runTrCase((u) => { u['slotEpoch'] = 2; });
    const rGenInc = await runTrCase((u) => { u['connectionGeneration'] = 2; });
    const rSockSwap = await runTrCase((u) => { u['socket'] = { id: 2 }; });
    check('#179 A06 RA-15-01: _lmSendTranslated rejects replaced Multibox unit object, incremented epoch/generation, or swapped socket',
        rUnchanged.sent === 1 && rUnchanged.warned.length === 0 &&
        rObjReplaced.sent === 0 && rObjReplaced.warned.join() === 'game1.chat.routeChanged' &&
        rEpochInc.sent === 0 && rEpochInc.warned.join() === 'game1.chat.routeChanged' &&
        rGenInc.sent === 0 && rGenInc.warned.join() === 'game1.chat.routeChanged' &&
        rSockSwap.sent === 0 && rSockSwap.warned.join() === 'game1.chat.routeChanged',
        JSON.stringify({ rUnchanged, rObjReplaced, rEpochInc, rGenInc, rSockSwap }));

    /* #265 CRIT-CHAT-QUEUE: two translated lines whose translations settle together inside the 500 ms window
     * go out 500 ms apart, each judged against the window when it goes out (before: both at 1501, the second
     * one inside the first one's window); a virtual clock and timer queue */
    {
        let now = 1000;
        const timers: Array<{ at: number, f: () => void }> = [];
        const resolvers: Array<(s: string) => void> = [];
        const sentAt: number[] = [];
        const appObj: Record<string, unknown> = {
            lastMessageSentTime: 0, lastSentClanTag: '', lastSentPartyToken: '', lastSentServerToken: '',
            _lmRelayOpen: () => true, socket: { id: 'relay' }, _lmSendingTranslated: false, _lmSendTranslated: null as unknown
        };
        const ctx: Record<string, unknown> = {
            console, JSON, Math, Promise, Date: { now: () => now },
            setTimeout: (f: () => void, ms: number) => { timers.push({ at: now + ms, f }); return timers.length; },
            $: () => ({ val: () => '' }), toastr: { warning() { } }, _lmG1tag: (_a: unknown, t: string) => t, _lmElTeamChat: () => false,
            multiboxPlayerEnabled: 0, ogarcopythelb: { nick: 'n' },
            legendmod: { _connectSeq: 1, isLegendWorld: false, isSocketOpen: () => true, socket: { id: 'main' } },
            LM: { isLegendWorld: false, i18n: { parseOutgoing: (t: string) => ({ lang: 'fr', body: t.slice(4) }), translateOutgoing: () => new Promise<string>((r) => { resolvers.push(r); }) } },
            application: appObj
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(sendTr, ctx);
        const send = (_line: string): boolean => { sentAt.push(now); appObj['lastMessageSentTime'] = now; return true; };
        const tr = (v: string): boolean => (appObj['_lmSendTranslated'] as (this: unknown, v: string, o: () => boolean, s: (l: string) => boolean) => boolean).call(appObj, v, () => true, send);
        tr('/fr a'); tr('/fr b');
        appObj['lastMessageSentTime'] = 1000;
        resolvers.forEach((r, i) => r('t' + i));
        await Promise.resolve(); await Promise.resolve();
        for (let n = 0; n < 20 && timers.length; n++) { timers.sort((x, y) => x.at - y.at); const t = timers.shift()!; now = t.at; t.f(); }
        check('#265 CRIT-CHAT-QUEUE: translated lines settling together go out at least 500 ms apart, each judged against the window when it goes out',
            sentAt.length === 2 && sentAt[1]! - sentAt[0]! >= 500, JSON.stringify({ sentAt }));
    }

    /* 2. #179 A06 T01: doMainTranslation drops stale output when setting off, language changed, row detached, or host text mutated */
    const trSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'i18n', 'chat-translation.js'), 'utf8');
    const runT01 = async (mode: 'valid' | 'disabled' | 'language' | 'detached' | 'text') => {
        let finish!: (s: string) => void;
        let started!: () => void;
        const ready = new Promise<void>((r) => { started = r; });
        const appended: string[] = [];
        let scroll = 0;
        const host = { textContent: 'hello', appendChild(n: { textContent: string }) { appended.push(n.textContent); } };
        const row = { isConnected: true, querySelector: () => host, lastChild: host, contains: (n: unknown) => n === host };
        const box = {
            nodeType: 1, isConnected: true, lastChild: row, lastElementChild: row,
            contains: (n: unknown) => n === row, scrollHeight: 100, clientHeight: 100,
            get scrollTop() { return scroll; }, set scrollTop(v: number) { scroll = v; }
        };
        const tCtx: Record<string, unknown> = {
            console, userLanguage: 'fr', defaultmapsettings: { showChatTranslation: true },
            document: { createElement: () => ({ style: {} }) },
            Translator: { create: async () => ({ translate: () => { started(); return new Promise<string>((r) => { finish = r; }); } }) },
            LanguageDetector: { create: async () => ({ detect: async () => [{ confidence: 1, detectedLanguage: 'en' }] }) }
        };
        tCtx['window'] = tCtx; tCtx['self'] = tCtx;
        vm.createContext(tCtx);
        vm.runInContext(trSrc, tCtx);
        (tCtx['LM'] as { i18n: { translateMessage(b: unknown, t: string, r: unknown): void } }).i18n.translateMessage(box, 'hello', row);
        await ready;
        if (mode === 'disabled') (tCtx['defaultmapsettings'] as { showChatTranslation: boolean }).showChatTranslation = false;
        if (mode === 'language') tCtx['userLanguage'] = 'el';
        if (mode === 'detached') row.isConnected = false;
        if (mode === 'text') host.textContent = 'replacement';
        finish('bonjour');
        await new Promise((r) => setImmediate(r));
        return { appended, scroll };
    };
    const tValid = await runT01('valid'), tDis = await runT01('disabled'), tLang = await runT01('language'), tDet = await runT01('detached'), tTxt = await runT01('text');
    check('#179 A06 T01: doMainTranslation rejects stale result across disabled setting, language change, detached row, and reused text host',
        tValid.appended.join() === ' [bonjour]' && tValid.scroll === 100 &&
        [tDis, tLang, tDet, tTxt].every((x) => x.appended.length === 0 && x.scroll === 0),
        JSON.stringify({ tValid, tDis, tLang, tDet, tTxt }));

    /* #265 MED-CHAT-TRANSLATION-RECOVERY: a detector or translator that could not be made (the model still
     * downloading) gave null for that text for the whole session; asked again once they work. A same-language
     * line (a real "no translation") stays one request. */
    {
        let detOk = false, trOk = false, detects = 0;
        const rCtx: Record<string, unknown> = {
            console, userLanguage: 'en', defaultmapsettings: { showChatTranslation: true }, document: { createElement: () => ({ style: {} }) },
            Translator: { create: async () => { if (!trOk) throw new Error('model'); return { translate: async (t: string) => 'EN(' + t + ')' }; } },
            LanguageDetector: { create: async () => { if (!detOk) throw new Error('model'); return { detect: async (t: string) => { detects++; return [{ confidence: 1, detectedLanguage: t === 'hello' ? 'en' : 'es' }]; } }; } }
        };
        rCtx['window'] = rCtx; rCtx['self'] = rCtx;
        vm.createContext(rCtx);
        vm.runInContext(trSrc, rCtx);
        const tt = (rCtx['LM'] as { i18n: { translateText(t: string): Promise<string | null> } }).i18n.translateText;
        const flush = () => new Promise((r) => setImmediate(r));
        const noDet = await tt('hola'); await flush();
        detOk = true;
        const noTr = await tt('hola'); await flush();
        trOk = true;
        const recovered = await tt('hola'); await flush();
        const same1 = await tt('hello'); await flush();
        const d0 = detects;
        const same2 = await tt('hello');
        check('#265 MED-CHAT-TRANSLATION-RECOVERY: a text whose detector or translator could not be made is asked again once they work (it stayed untranslated); a same-language text stays one request',
            noDet === null && noTr === null && recovered === 'EN(hola)' && same1 === null && same2 === null && detects === d0,
            JSON.stringify({ noDet, noTr, recovered, same1, same2, detects, d0 }));
    }

    /* 3. #179 A06 C01: superseded copyText rejection skips execCommand fallback and reports false */
    const clipSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'utils', 'clipboard.js'), 'utf8');
    const cbs: Array<boolean> = [], execCopied: string[] = [];
    let rejA!: (e: Error) => void, resB!: () => void;
    let writeN = 0;
    const makeTa = () => { const el = { value: '', style: { cssText: '' }, select() { }, remove() { } }; return el; };
    let lastTa: { value: string } | null = null;
    const cCtx: Record<string, unknown> = {
        document: {
            activeElement: null,
            body: { appendChild(el: { value: string }) { lastTa = el; } },
            createElement: () => makeTa(),
            execCommand: () => { if (lastTa) execCopied.push(lastTa.value); return true; }
        },
        navigator: {
            clipboard: {
                writeText: (_t: string) => writeN++ === 0
                    ? new Promise<void>((_r, rej) => { rejA = rej; })
                    : new Promise<void>((res) => { resB = res; })
            }
        }
    };
    cCtx['window'] = cCtx;
    vm.createContext(cCtx);
    vm.runInContext(clipSrc, cCtx);
    const utils = (cCtx['LM'] as { utils: { copyText(t: string, d?: (ok: boolean) => void): boolean; copySync(t: string): boolean } }).utils;
    utils.copyText('first', (ok) => cbs.push(ok));
    utils.copyText('second', (ok) => cbs.push(ok));
    resB(); await Promise.resolve(); await Promise.resolve();
    rejA(new Error('denied')); await Promise.resolve(); await Promise.resolve();
    utils.copySync('syncNow');
    check('#179 A06 C01: superseded copyText rejection skips fallback execCommand and reports false; copySync invalidates async pending write',
        cbs.length === 2 && cbs[0] === true && cbs[1] === false && execCopied.join() === 'syncNow',
        JSON.stringify({ cbs, execCopied }));
}

async function subsystemBugAuditChecks() {
    /* 1. snez-relay: finish() clears onCloseCallback & active owner; malformedMatch + NoText skips #log pollution */
    {
        const appended: string[] = [];
        let closeFired = 0, dataFired = 0;
        const madeWs: Array<{ readyState: number; url: string; close(): void; send(): void; onopen?(): void; onclose?(): void; onerror?(): void; onmessage?(e: { data: string }): void }> = [];
        class FakeSnezWs {
            static OPEN = 1;
            readyState = 1;
            url: string;
            constructor(u: string) { this.url = u; madeWs.push(this); }
            close() { this.readyState = 3; }
            send() { }
        }
        const mkNode = () => ({ style: {}, dataset: {}, setAttribute() { }, addEventListener() { }, appendChild() { } });
        const logNode = { firstChild: null, insertBefore(el: unknown) { appended.push(String(el)); }, appendChild(el: unknown) { appended.push(String(el)); } };
        const sWin: Record<string, unknown> = {
            WebSocket: FakeSnezWs,
            LM: {},
            lmUtil: testHelpers.realLmUtil(null),
            _lmxT: (k: string) => k,
            _lmServerKey: (t: string) => t,
            document: { getElementById: (id: string) => (id === 'log' ? logNode : null), createElement: mkNode, createTextNode: (s: string) => s },
            encodeURIComponent, decodeURIComponent, Object, Array, String, Number, Date, Math, RegExp, URL, console, setTimeout, clearTimeout,
            $: (sel: string) => ({
                val: () => (sel === '#searchInput' ? 'Bob' : ''),
                text: () => '',
                show() { return this; }
            }),
            toastr: { info() { }, warning() { } }
        };
        sWin['window'] = sWin; sWin['self'] = sWin;
        sWin['lmWinGet'] = (k: string) => sWin[k];
        sWin['lmWinSet'] = (k: string, v: unknown) => { sWin[k] = v; };
        vm.createContext(sWin);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'server', 'snez-relay.js'), 'utf8'), sWin);
        const searchRelay = (sWin['LM'] as { server: { searchRelay(c?: string, t?: string): { onCloseCallback: (() => void) | null; onDataReady: ((n: number) => void) | null; connect(): void; updatePlayers(p: unknown[]): void } } }).server.searchRelay;
        const c1 = searchRelay('NoText');
        c1.onCloseCallback = () => { closeFired++; };
        c1.onDataReady = () => { dataFired++; };
        c1.connect();
        c1.updatePlayers([{ nickname: 'Bob', server: 'wss://live-arena-good1.agar.io:443' }]);
        const c2 = searchRelay('NoText');
        c2.connect();
        const goodLogLen = appended.length;
        c2.updatePlayers([
            { nickname: 'Bob', server: 'wss://live-arena-good2.agar.io:443' },
            { nickname: 'Bob2', server: 'http://bad-scheme.example' }
        ]);
        check('snez-relay: finish() clears onCloseCallback before next search; malformedMatch+NoText leaves #log clean',
            dataFired === 1 && closeFired === 0 && goodLogLen === 1 && appended.length === 1,
            JSON.stringify({ dataFired, closeFired, goodLogLen, appendedLen: appended.length }));
    }
    /* 2. agartool: rapid echoed=false chat uses playerID without nick-mute drop + blocks [yt] */
    {
        const chatCalls: Array<{ id: unknown; msg: string }> = [];
        let sentCount = 0;
        class FakeAtWs {
            static OPEN = 1;
            readyState = 1;
            binaryType = '';
            onopen?: () => void; onmessage?: (e: { data: ArrayBuffer }) => void; onclose?: () => void; onerror?: () => void;
            constructor(_u: string) { }
            send() { sentCount++; }
            close() { this.readyState = 3; }
        }
        const fakeSockets: FakeAtWs[] = [];
        const atWin: Record<string, unknown> = {
            WebSocket: class extends FakeAtWs { constructor(u: string) { super(u); fakeSockets.push(this); } },
            ArrayBuffer, Uint8Array, DataView, TextEncoder, TextDecoder, Date, Map, Set, Math, Object, String, Number, console,
            setInterval: () => 1, clearInterval() { }, setTimeout: () => 1, clearTimeout() { },
            LM: { utils: { cleanNick: (s: string) => s } },
            legendmod: { ws: 'wss://live-arena-at.agar.io:443', serverName: 'EU', gameMode: ':ffa', integrity: true, playerCells: [] },
            ogario: { play: true, mapOffsetX: 0, mapOffsetY: 0, playerMass: 100 },
            ogarcopythelb: { nick: 'SameNick' },
            application: {
                playerID: 777,
                teamPlayers: [], getPlayerX: () => 10, getPlayerY: () => 20,
                displayChatMessage(_t: string, _op: number, plId: unknown, msg: string) { chatCalls.push({ id: plId, msg }); },
                isChatUserMuted: () => false,
                isChatNickMuted: (_id: unknown, nick: string) => nick === 'SameNick'
            },
            document: { getElementById: (id: string) => ({ value: id === 'clantag' ? 'CLAN' : id === 'nick' ? 'SameNick' : '' }) },
            $: () => ({ val: () => 'CLAN' })
        };
        atWin['window'] = atWin; atWin['self'] = atWin;
        atWin['lmWinGet'] = (k: string) => atWin[k];
        atWin['lmWinSet'] = (k: string, v: unknown) => { atWin[k] = v; };
        vm.createContext(atWin);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'agartool.js'), 'utf8'), atWin);
        const at = (atWin as { LMAgarTool: { sendChat(t: string, e?: boolean): boolean; sync(): void; _test: { onMessage(d: ArrayBuffer): void } } }).LMAgarTool;
        const makeMsg = (op: number, strs: string[]) => {
            const bytes: number[] = [op];
            if (op === 0x42) bytes.push(0);
            for (const s of strs) bytes.push(...Array.from(Buffer.from(s, 'utf8')), 0);
            return new Uint8Array(bytes).buffer;
        };
        const sock = fakeSockets[0]!;
        sock.readyState = 1;
        sock.onopen!();
        at._test.onMessage(makeMsg(0x9b, ['at1']));
        const ytBlocked = at.sendChat('[yt]dQw4w9WgXcQ[/yt]', false) === false;
        const firstSent = at.sendChat('first line', false);
        const secondSent = at.sendChat('second line', false);
        at._test.onMessage(makeMsg(0x42, ['SameNick', 'first line']));
        at._test.onMessage(makeMsg(0x42, ['SameNick', 'second line']));
        check('agartool: blocks [yt], keeps queued self-echoes under own playerID despite same-nick mute',
            ytBlocked && firstSent && secondSent && sentCount >= 2 &&
            chatCalls.length === 2 && chatCalls[0]!.id === 777 && chatCalls[1]!.id === 777,
            JSON.stringify({ ytBlocked, firstSent, secondSent, chatCalls }));
    }
    /* 3. app-chat-upload: sendChatMessage handles non-string message safely */
    {
        const cuSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'app', 'app-chat-upload.js'), 'utf8').replace(/\r\n/g, '\n');
        const scmMatch = cuSrc.match(/sendChatMessage\([^\)]*\)\s*\{[\s\S]*?\n\s{8}\},/);
        let safeRet: unknown = 'threw';
        if (scmMatch) {
            const c = vm.createContext({ Date, String, _lmSendingTranslated: false, lastMessageSentTime: 0 });
            vm.runInContext('var obj = ({ ' + scmMatch[0] + ' _lmRelayOpen: function(){ return true; } });', c);
            safeRet = vm.runInContext('obj.sendChatMessage(102, undefined)', c);
        }
        check('app-chat-upload: sendChatMessage rejects undefined/null message without TypeError', safeRet === false, String(safeRet));
    }
    /* 4. ban-system + admin: cross-UID supersede settles waiter, keyRejected closes modal, admin queues typed key during startup check & retains in-memory key */
    {
        const modReqCbs: Array<{ path: string; key: string; cb: (s: number, d: unknown) => void }> = [];
        let removedModal = false, hudDisplay = 'block', promptCount = 0;
        const sentCmds: Array<{ cmd: number; payload: string }> = [];
        const modalEl = { id: 'BannedUIDSModal', parentNode: { removeChild(_n: unknown) { removedModal = true; } } };
        const hudEl = { id: 'administrationtool-hud', style: { display: 'block' } };
        Object.defineProperty(hudEl.style, 'display', { get: () => hudDisplay, set: (v: string) => { hudDisplay = v; } });
        const docEls: Record<string, unknown> = { 'BannedUIDSModal': modalEl, 'administrationtool-hud': hudEl, 'nick': { value: 'Me' } };
        const bWin: Record<string, unknown> = {
            console, Object, Array, String, Number, Date, Math, JSON, Map, Set, RegExp, URL, encodeURIComponent, decodeURIComponent,
            setTimeout: () => 1, clearTimeout() { },
            LM: { theme: { themeUrl: (u: string) => u } },
            lmUtil: testHelpers.realLmUtil(null), /* blocked storage */
            _lmxT: (k: string) => k, _lmxE: (k: string) => k,
            _lmEscHtml: (s: unknown) => String(s),
            AdminRights: 0, AgarBannedUIDsAdded: true,
            _lmBanAdminKey: undefined,
            prompt: () => { promptCount++; return 'prompted'; },
            confirm: () => true,
            XMLHttpRequest: class {
                method = ''; url = ''; headers: Record<string, string> = {}; status = 0; responseText = '';
                onload?: () => void; onerror?: () => void; ontimeout?: () => void;
                open(m: string, u: string) { this.method = m; this.url = u; }
                setRequestHeader(k: string, v: string) { this.headers[k] = v; }
                send() {
                    const self = this;
                    modReqCbs.push({
                        path: this.url, key: this.headers['x-lm-admin'] || '',
                        cb: (s, d) => { self.status = s; self.responseText = JSON.stringify(d); if (self.onload) self.onload(); }
                    });
                }
            },
            document: {
                body: null,
                getElementById: (id: string) => docEls[id] || null,
                createElement: () => ({ id: '', style: { cssText: '' }, textContent: '', setAttribute() { }, appendChild() { }, addEventListener() { } })
            },
            application: { sendAgileCommand(cmd: number, payload: string) { sentCmds.push({ cmd, payload }); return true; } },
            toastr: { info() { }, warning() { }, success() { }, error() { } },
            $: Object.assign((sel: string) => ({
                val: () => (sel === '#AdminClanSymbol' ? 'TAG' : sel === '#nick' ? 'Me' : ''),
                blur() { return this; }, click() { return this; }, on() { return this; },
                prepend() { return this; }, append() { return this; }, after() { return this; },
                show() { return this; }, hide() { return this; }, remove() { if (sel === '#BannedUIDSModal') removedModal = true; },
                text() { return this; }, html() { return ''; }, css() { return this; }, is: () => false, length: 1
            }), {})
        };
        bWin['window'] = bWin; bWin['self'] = bWin;
        bWin['lmWinGet'] = (k: string) => bWin[k];
        bWin['lmWinSet'] = (k: string, v: unknown) => { bWin[k] = v; };
        vm.createContext(bWin);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'admin', 'ban-system.js'), 'utf8'), bWin);
        let typedVal = 'typed-secret-key';
        let adminKeyBlur!: () => void;
        bWin['$'] = Object.assign((sel: string) => ({
            val(v?: unknown) { if (v !== undefined) { if (sel === '#AdminKey') typedVal = String(v); return this; } return sel === '#AdminKey' ? typedVal : sel === '#AdminClanSymbol' ? 'TAG' : 'Me'; },
            blur(fn?: () => void) { if (sel === '#AdminKey' && fn) adminKeyBlur = fn; return this; },
            click() { return this; }, on() { return this; }, modal() { return this; },
            prepend() { return this; }, append() { return this; }, after() { return this; },
            show() { return this; }, hide() { return this; }, remove() { if (sel === '#BannedUIDSModal') removedModal = true; },
            text() { return this; }, html() { return ''; }, css() { return this; }, is: () => false, length: 1
        }), {});
        bWin['lmPromoChrome'] = () => { };
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'admin', 'admin.js'), 'utf8'), bWin);
        const origLm = bWin['LM'] as { admin: { banAdminKey(f?: boolean): string; verifyBanAdminKey(k: string, cb: (s: string) => void): void; adminStuff(): void; disconnect2min(): void } };
        const origVerify = origLm.admin.verifyBanAdminKey;
        const verifyCbs: Array<{ k: string; cb: (s: string) => void }> = [];
        origLm.admin.verifyBanAdminKey = (k: string, cb: (s: string) => void) => {
            if (!k) verifyCbs.push({ k, cb });
            else origVerify(k, cb);
        };
        origLm.admin.adminStuff();
        typedVal = 'typed-secret-key';
        adminKeyBlur();
        /* Finish the in-flight startup check -> must dequeue typed-secret-key cleanly */
        if (verifyCbs[0]) verifyCbs[0].cb('rejected');
        const typedReq = modReqCbs.find((r) => r.key === 'typed-secret-key');
        if (typedReq) typedReq.cb(200, { items: [] });
        origLm.admin.disconnect2min();
        /* Trigger BannedUIDS -> 401 rejected must close modal and hide HUD */
        (bWin as { BannedUIDS(): void }).BannedUIDS();
        const modalReq = modReqCbs[modReqCbs.length - 1]!;
        if (modalReq) modalReq.cb(401, {});
        check('ban-system + admin: queued typed key completes after startup check, blocked storage sends without prompt, 401 hides HUD & closes modal',
            !!typedReq && sentCmds.length === 1 && sentCmds[0]!.payload.includes('typed-secret-key') && promptCount === 0 && hudDisplay === 'none' && removedModal,
            JSON.stringify({ typedFound: !!typedReq, sentCmds, promptCount, hudDisplay, removedModal }));
    }

    /* 5. chat-emphasis setDiscordWebhook + chat-media setPicData/setYtData safely handle missing DOM inputs */
    {
        const empLs: Record<string, string> = {};
        const empWin: Record<string, unknown> = {
            console: { warn() { } },
            lmUtil: testHelpers.realLmUtil({ getItem: (k: string) => empLs[k] ?? null, setItem: (k: string, v: string) => { empLs[k] = v; } }),
            lmWinSet: (k: string, v: unknown) => { empWin[k] = v; },
            lmWinGet: (k: string) => empWin[k],
            $: () => ({ val: () => undefined, length: 0, attr() { } }),
            document: { getElementById: () => null },
            toastr: { error: () => ({ css() { } }), info() { }, warning() { } }
        };
        empWin['window'] = empWin; empWin['self'] = empWin;
        vm.createContext(empWin);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'chat', 'chat-emphasis.js'), 'utf8'), empWin);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'chat', 'chat-media.js'), 'utf8'), empWin);
        let chatGuardThrew = false;
        try {
            (empWin['LM'] as { chat: { setDiscordWebhook(n: number): void; setPicData(n: number): void; setYtData(n: number): void } }).chat.setDiscordWebhook(1);
            (empWin['LM'] as { chat: { setPicData(n: number): void; setYtData(n: number): void } }).chat.setPicData(1);
            (empWin['LM'] as { chat: { setYtData(n: number): void } }).chat.setYtData(1);
        } catch (_e) { chatGuardThrew = true; }
        check('chat-emphasis + chat-media: missing webhook/media inputs never throw or write undefined to storage',
            !chatGuardThrew && empWin['discwebhook1'] === '' && !('pic1dataimg' in empLs) && !('yt1dataimg' in empLs),
            JSON.stringify({ chatGuardThrew, wh: empWin['discwebhook1'], empLs }));
        /* the two webhook fields (setdiscwebhook1 / setdiscwebhook2): a webhook URL of slot 2 is kept for slot 2 and
         * loads no DiscordSIP (slot 1 does); a value that is not a Discord webhook URL is refused with the toast */
        const hookVals: Record<string, string> = { '#discwebhook2': ' https://discord.com/api/webhooks/1/mine ', '#discwebhook1': 'https://example.com/api/webhooks/1/mine' };
        const hookLoads: string[] = [];
        let hookToasts = 0;
        Object.assign(empWin, {
            $: (sel: string) => ({ val: () => hookVals[sel] }),
            _lmLoader: { load: (k: string) => { hookLoads.push(k); } },
            toastr: { error: () => { hookToasts++; return { css() { } }; } }, Premadeletter36: 'not a webhook'
        });
        (empWin['setdiscwebhook2'] as () => void)();
        (empWin['setdiscwebhook1'] as () => void)();
        check('chat-emphasis: a slot 2 webhook is stored for slot 2 without a DiscordSIP load; a non-Discord URL in slot 1 is refused with one toast',
            empWin['discwebhook2'] === 'https://discord.com/api/webhooks/1/mine' && empLs['discwebhook2'] === 'https://discord.com/api/webhooks/1/mine' &&
            empWin['discwebhook1'] === '' && hookLoads.length === 0 && hookToasts === 1,
            JSON.stringify({ wh1: empWin['discwebhook1'], wh2: empWin['discwebhook2'], empLs, hookLoads, hookToasts }));
        /* three functions nothing called are gone (owner decision 2026-12-12): the chat emphasis (emphasischat),
         * the hard-coded document.onkeydown of world-init.js (setKeys) and hotkeysSetup.deleteHotkey, with their types */
        const rdRoot = (p: string) => fs.readFileSync(path.join(_root, p), 'utf8');
        const gone = {
            emphasis: !('emphasischat' in empWin) && !('emphasisChat' in (empWin['LM'] as { chat: object }).chat),
            setKeys: !/\bsetKeys\b/.test(rdRoot('LMexpress/engine/core/world/world-init.ts')),
            deleteHotkey: !/\bdeleteHotkey\b/.test(rdRoot('LMexpress/engine/core/input/hotkeys-setup.ts')),
            types: !/\b(setKeys|deleteHotkey|emphasischat|emphasisChat)\b/.test(['connection', 'input', 'modules'].map((n) => rdRoot('developers/types/' + n + '.d.ts')).join('\n'))
        };
        check('unused functions removed: emphasischat, setKeys and deleteHotkey and their declarations', Object.values(gone).every(Boolean), JSON.stringify(gone));
    }
}

/* #195: the part of ui/mini-scripts.js these checks use (the page types are not in the node project) */
interface MiniReading { fps: unknown; ping: unknown; pingApprox: boolean; pps: unknown; worldAge: unknown; gameOpen: boolean; relay: string }
interface MiniStamps { fpsAt: number; pingAt: number; ppsAt: number; ppsWall: number }
interface MiniDiagEnv {
    now(): number; hidden(): boolean; live(): boolean; wallStart(): number; stamps(): MiniStamps; read(): MiniReading;
    setTimer(fn: () => void, ms: number): unknown; clearTimer(id: unknown): void; attach(): () => void; changed(): void;
}
interface MiniDiag {
    state(): string; start(seconds?: number): boolean; stop(): void; reset(): void; mark(): boolean;
    report(): { stopReason: string | null };
    _counts(): { samples: number; events: number; overflow: number; fps: number; ping: number; pps: number; timer: boolean; attached: boolean };
}
interface MiniBoardChange { kind: string; nick: string; from: number; to: number }
/* #195 MS-R05: a board of the Director's one leaderboard recorder (createBoardRecorder) */
interface MiniBoardObs {
    seq: number; prevSeq: number; gen: number; names: readonly string[];
    changes(): readonly MiniBoardChange[]; top(): readonly string[]; passes(): ReadonlyArray<{ nick: string; passed: string; rank: number }>;
}
interface MiniBoardRec { subscribe(fn: (o: MiniBoardObs) => void): (() => void) | null; _counts(): { subs: number; attached: boolean; last: boolean; seq: number } }
interface MiniBoardEnv { board(): string[] | null; generation(): number; listen(fn: () => void): (() => void) | null }
interface MiniDirectorPure {
    boardChanges(prev: readonly string[], next: readonly string[], depth?: number): MiniBoardChange[];
    rankSeries(hist: Array<{ t: number; r: string[] }>, nick: string): Array<[number, number]>;
    createBoardRecorder(env: MiniBoardEnv): MiniBoardRec;
}
interface MiniHistory {
    state(): string; start(): boolean; stop(): void; accept(obs: MiniBoardObs): void;
    read(): MiniBoardChange[]; _counts(): { items: number; attached: boolean; baseline: boolean };
}
interface MiniHistoryEnv { now(): number; live(): boolean; generation(): number; attach(h: MiniHistory): (() => void) | null; changed(): void }
interface MiniUi {
    miniScripts?: { _core: { createDiagRecorder(env: MiniDiagEnv): MiniDiag; createHistory(env: MiniHistoryEnv): MiniHistory } };
    streamer?: { isActive(): boolean; setActive(on: boolean): boolean; toggle(): boolean; sync(): void };
}
/* #195 (owner decision 2026-12-12): an element's inline style as the page has it (values and priorities
 * kept as own fields, so a JSON copy shows them) */
class MiniStyle {
    [prop: string]: unknown;
    getPropertyValue(p: string): string { return typeof this[p] === 'string' ? this[p] as string : ''; }
    getPropertyPriority(p: string): string { return typeof this[p + '!'] === 'string' ? this[p + '!'] as string : ''; }
    setProperty(p: string, v: string, prio?: string): void { this[p] = v; if (prio) this[p + '!'] = prio; else delete this[p + '!']; }
    removeProperty(p: string): void { delete this[p]; delete this[p + '!']; }
}

/* #195 Mini Scripts (modules/ui/mini-scripts.js): bounded recording and history, reset on a new
 * connection, Streamer Mode leaving every element as it found it, repeated toggles without leaked
 * timers or listeners, a report without secrets; Director's boardChanges; Copy Names retired */
function miniScriptsChecks(): void {
    const modDir = path.join(_root, 'LMexpress', 'modules');
    /* --- the module in a small page --- */
    const rootCls = new Set<string>();
    const created: Array<{ id: string; listeners: number }> = [];
    interface MiniEl {
        id: string; style: MiniStyle; attrs: Record<string, string>; classes: string[]; textContent: string;
        classList: { toggle(c: string, on?: boolean): void; add(c: string): void; remove(c: string): void; contains(c: string): boolean };
        setAttribute(k: string, v: string): void; getAttribute(k: string): string | null;
    }
    const els: Record<string, MiniEl> = {};
    const fakeEl = (id: string, classes: string[] = []): MiniEl => {
        if (els[id]) return els[id]!;
        const style = new MiniStyle();
        style.setProperty('display', 'block');
        const e: MiniEl = {
            id, style, attrs: {}, classes: classes.slice(), textContent: '',
            classList: {
                toggle(c, on) { const has = e.classes.indexOf(c) >= 0; if (on === undefined ? !has : on) { if (!has) e.classes.push(c); } else if (has) e.classes.splice(e.classes.indexOf(c), 1); },
                add(c) { this.toggle(c, true); }, remove(c) { this.toggle(c, false); }, contains: (c) => e.classes.indexOf(c) >= 0
            },
            setAttribute(k, v) { e.attrs[k] = String(v); }, getAttribute: (k) => (k in e.attrs ? e.attrs[k]! : null)
        };
        return (els[id] = e);
    };
    fakeEl('chat-box'); fakeEl('server-token');
    /* the eye by the nick, the Mini Scripts button, the fields the old Stream mode blurred (the nick with
     * an inline opacity of its own, which must come back exactly) */
    const eye = fakeEl('stream-mode', ['btn', 'active', 'ogicon-eye']), miniBtn = fakeEl('lm-mini-streamer', ['btn-link']);
    fakeEl('clantag'); fakeEl('nick').style.setProperty('opacity', '0.9'); fakeEl('skin');
    let fogCalls = 0, settingWrites: string[] = [], docListeners = 0;
    /* a private toast on screen (notifications.js marks it lm-private-toast) */
    const privateToast = { id: 'private-toast' };
    let toastRemoved = 0, blurred = 0;
    /* the page's HTMLElement: the focused chat input is one */
    class FakeHtml { }
    const chatInput = Object.assign(Object.create(FakeHtml.prototype) as Record<string, unknown>, {
        closest: (sel: string) => sel.indexOf('#message') >= 0 ? {} : null, blur() { blurred++; }
    });
    const mkNode = () => {
        const n: Record<string, unknown> & { listeners: number; children: unknown[] } = {
            listeners: 0, children: [], style: {}, attrs: {} as Record<string, string>,
            classList: { toggle() { }, add() { }, remove() { } },
            setAttribute(k: string, v: string) { (n['attrs'] as Record<string, string>)[k] = v; },
            addEventListener() { n.listeners++; }, appendChild(c: unknown) { n.children.push(c); return c; },
            querySelector: () => null
        };
        return n;
    };
    const doc = {
        hidden: false,
        documentElement: { classList: { toggle(c: string, on: boolean) { if (on) rootCls.add(c); else rootCls.delete(c); }, contains: (c: string) => rootCls.has(c) } },
        activeElement: chatInput,
        body: { appendChild(n: { id?: string; listeners: number }) { created.push({ id: String(n.id || ''), listeners: n.listeners }); return n; } },
        createElement: () => mkNode(),
        getElementById: (id: string) => created.some((c) => c.id === id) ? mkNode() : (els[id] || null),
        querySelectorAll: (sel: string) => (sel.indexOf('.lm-private-toast') >= 0 ? [privateToast] : []),
        addEventListener() { docListeners++; }, removeEventListener() { docListeners--; }
    };
    const mctx: Record<string, unknown> = {
        LM: {}, document: doc, performance: { now: () => 0 }, setTimeout: () => 1, clearTimeout() { },
        HTMLElement: FakeHtml, Element: FakeHtml,
        toastr: { remove(t: unknown) { if (t && (t as { node?: unknown }).node === privateToast) toastRemoved++; } },
        defaultmapsettings: { showChat: true, streamMode: false },
        /* setting-writer.js: the one writer of a setting */
        lmSettingSet(k: string, v: unknown) { (mctx['defaultmapsettings'] as Record<string, unknown>)[k] = v; settingWrites.push(k + '=' + String(v)); return true; },
        /* jQuery: foggy.js (the old blur: inline filter and opacity) and the toast handed to toastr.remove */
        $(sel: unknown) {
            return {
                node: sel,
                foggy() {
                    fogCalls++;
                    String(sel).split(',').forEach((s) => { const e = els[s.trim().replace(/^#/, '')]; if (e) { e.style.setProperty('-webkit-filter', 'blur(2px)'); e.style.setProperty('opacity', '0.8'); } });
                    return this;
                }
            };
        }
    };
    mctx['window'] = mctx;
    vm.runInContext(fs.readFileSync(path.join(modDir, 'ui', 'mini-scripts.js'), 'utf8'), vm.createContext(mctx));
    const mui = (mctx['LM'] as { ui: MiniUi }).ui;
    const core = mui.miniScripts!._core;

    /* --- Connection Diagnostics: a fake clock, timer and readings --- */
    let now = 0, live = true, hidden = false;
    const timers = new Map<number, () => void>();
    let timerSeq = 0, attached = 0, detached = 0;
    let st = { fpsAt: 0, pingAt: 0, ppsAt: 0, ppsWall: 0 };
    const reading: MiniReading & Record<string, unknown> = {
        fps: 60, ping: 40, pingApprox: false, pps: 25, worldAge: 30, gameOpen: true, relay: 'room',
        /* what a careless report would pick up: none of it may leave */
        server: 'wss://SECRET-HOST.example:443', token: 'PARTYSECRET', roomPass: 'ROOMPASS', playerID: 424242, nick: 'SecretNick'
    };
    const env: MiniDiagEnv = {
        now: () => now, hidden: () => hidden, live: () => live, wallStart: () => 0,
        stamps: () => st, read: () => reading,
        setTimer: (fn, _ms) => { const id = ++timerSeq; timers.set(id, fn); return id; },
        clearTimer: (id) => { timers.delete(id as number); },
        attach: () => { attached++; return () => { detached++; }; },
        changed: () => { }
    };
    const runTimers = () => { const fns = [...timers.values()]; timers.clear(); fns.forEach((f) => f()); };
    const rec = core.createDiagRecorder(env);
    const idleOk = rec.state() === 'idle' && timers.size === 0 && attached === 0;
    rec.start(120);
    /* 200 seconds of play: a window, a pong (each kept once) and a mark every second */
    let pongRepeats = 0;
    for (let s = 1; s <= 200; s++) {
        now = s * 1000;
        st = { fpsAt: now - 10, pingAt: s % 3 === 0 ? now - 5 : st.pingAt, ppsAt: now, ppsWall: now };
        if (s % 3 !== 0) pongRepeats++;
        rec.mark();
        runTimers();
    }
    const c1 = rec._counts();
    const bounded = rec.state() === 'stopped' && c1.samples <= 121 && c1.fps <= 121 && c1.events <= 64 && c1.overflow > 0 &&
        c1.ping <= 41 && !c1.timer && timers.size === 0 && attached === 1 && detached === 1;
    const report = JSON.stringify(rec.report());
    const noSecret = !/SECRET|PARTYSECRET|ROOMPASS|424242|SecretNick|wss:/.test(report) && report.length < 64 * 1024;
    check('#195 Connection Diagnostics: idle has no timer or listener; 120 s is at most 121 samples, 121 windows and 64 events (the rest counted), one pong kept once, stopped at the deadline with its timer and listeners gone',
        idleOk && bounded, JSON.stringify({ idleOk, c1, timers: timers.size, attached, detached, pongRepeats }));
    check('#195 Connection Diagnostics: the report has fixed fields only (no host, token, password, id or nick from the readings) and stays small',
        noSecret, report.slice(0, 300));
    /* repeated start / stop / reset: one timer and one listener set at most, all released */
    attached = detached = 0;
    for (let i = 0; i < 100; i++) { rec.start(30); rec.start(30); rec.stop(); rec.reset(); }
    const noLeak = attached === 100 && detached === 100 && timers.size === 0 && !rec._counts().attached;
    /* a context change (Replay, Practice, another server) ends the recording */
    rec.start(60); live = false; now += 1000; runTimers();
    const ctxStop = rec.state() === 'stopped' && rec.report().stopReason === 'context' && timers.size === 0;
    live = true; rec.reset();
    hidden = true;
    const noHiddenStart = !rec.start(60) && rec.state() === 'idle';
    hidden = false;
    check('#195 Connection Diagnostics: 100 start / stop / reset cycles leave no timer or listener; leaving the live game stops it; a hidden tab cannot start it',
        noLeak && ctxStop && noHiddenStart, JSON.stringify({ attached, detached, timers: timers.size, ctxStop, noHiddenStart }));

    /* #195 review MS-R04: a ping that stays high (native pongs) is the conclusion when nothing else went wrong;
     * an approximate pong is no point of the ping series */
    {
        let n2 = 0, st2 = { fpsAt: 0, pingAt: 0, ppsAt: 0, ppsWall: 0 };
        const t2 = new Map<number, () => void>();
        let seq2 = 0;
        const rd2: MiniReading = { fps: 60, ping: 180, pingApprox: false, pps: 10, worldAge: 50, gameOpen: true, relay: 'room' };
        const rec2 = core.createDiagRecorder({
            now: () => n2, hidden: () => false, live: () => true, wallStart: () => 0, stamps: () => st2, read: () => rd2,
            setTimer: (fn) => { const id = ++seq2; t2.set(id, fn); return id; }, clearTimer: (id) => { t2.delete(id as number); },
            attach: () => () => { }, changed: () => { }
        });
        const run2 = () => { const fns = [...t2.values()]; t2.clear(); fns.forEach((f) => f()); };
        rec2.start(60);
        for (let s2 = 1; s2 <= 4; s2++) { n2 = s2 * 1000; st2 = { fpsAt: n2 - 10, pingAt: n2 - 5, ppsAt: n2, ppsWall: n2 }; run2(); }
        rd2.pingApprox = true;
        n2 = 5000; st2 = { fpsAt: n2 - 10, pingAt: n2 - 5, ppsAt: n2, ppsWall: n2 }; run2();
        rec2.stop();
        const rp = rec2.report() as unknown as { summary: { conclusion: string }; samples: Array<{ ping: number | null }> };
        const latency = rp.summary.conclusion === 'latency';
        const approxOut = rp.samples.length >= 2 && rp.samples[rp.samples.length - 1]!.ping === null && rp.samples.slice(0, -1).some((x) => x.ping === 180);
        const why = fs.readFileSync(path.join(_root, 'developers/i18n/src/lmx.json'), 'utf8').indexOf('"lmx.mini.why.latency"') > 0;
        check('#195 review MS-R04: four high native pings with good frames, world and relay conclude "latency" (its own text), not "no lasting problem"; an approximate pong is not in the ping series',
            latency && approxOut && why, JSON.stringify({ conclusion: rp.summary.conclusion, approxOut, why, samples: rp.samples.map((x) => x.ping) }));
    }

    /* #195 MS-R10 / MS-R11 (review 7657291525): the conclusion counts every event, also those past the kept
     * timeline (64), and says the other measures were fine only when they were measured */
    {
        type R11Report = { summary: { conclusion: string; notMeasured: string[]; eventsNotKept: number } };
        const mkRec = (rd: MiniReading, hiddenFn: () => boolean = () => false) => {
            let n3 = 0, st3 = { fpsAt: 0, pingAt: 0, ppsAt: 0, ppsWall: 0 }, seq3 = 0;
            const t3 = new Map<number, () => void>();
            const r = core.createDiagRecorder({
                now: () => n3, hidden: hiddenFn, live: () => true, wallStart: () => 0, stamps: () => st3, read: () => rd,
                setTimer: (fn) => { const id = ++seq3; t3.set(id, fn); return id; }, clearTimer: (id) => { t3.delete(id as number); },
                attach: () => () => { }, changed: () => { }
            }) as MiniDiag & { onDisconnect(): void };
            /* one second: a new frame window, pong and packet window (or only some of them) */
            const sec = (o: { fps?: boolean; ping?: boolean } = {}) => {
                n3 += 1000;
                st3 = { fpsAt: o.fps === false ? st3.fpsAt : n3 - 10, pingAt: o.ping === false ? st3.pingAt : n3 - 5, ppsAt: n3, ppsWall: n3 };
                const fns = [...t3.values()]; t3.clear(); fns.forEach((f) => f());
            };
            return { r, sec, rep: () => r.report() as unknown as R11Report };
        };
        const good = (): MiniReading => ({ fps: 60, ping: 40, pingApprox: false, pps: 25, worldAge: 30, gameOpen: true, relay: 'room' });
        /* R10: 70 marks fill the timeline, then the game connection drops: 'game', not 'none' */
        const a = mkRec(good());
        a.r.start(120);
        for (let i = 0; i < 70; i++) { a.r.mark(); a.sec(); }
        a.r.onDisconnect(); a.sec();
        a.r.stop();
        const aRep = a.rep();
        const overflowGame = aRep.summary.eventsNotKept > 0 && aRep.summary.conclusion === 'game';
        /* R10: the same with a ping that stays high after the marks: 'latency' */
        const rdB = good();
        const b = mkRec(rdB);
        b.r.start(120);
        for (let i = 0; i < 70; i++) { b.r.mark(); b.sec(); }
        rdB.ping = 180;
        for (let i = 0; i < 4; i++) b.sec();
        b.r.stop();
        const bRep = b.rep();
        const overflowLatency = bRep.summary.eventsNotKept > 0 && bRep.summary.conclusion === 'latency';
        /* R11: started and stopped at once: nothing measured, 'insufficient', all three listed */
        const c = mkRec(good());
        c.r.start(60); c.r.stop();
        const cRep = c.rep();
        const instant = cRep.summary.conclusion === 'insufficient' && (cRep.summary.notMeasured || []).join() === 'frames,world,ping';
        /* R11: only approximate pongs with good frames and world: 'none', the ping listed as not measured */
        const rdD = good(); rdD.pingApprox = true;
        const d = mkRec(rdD);
        d.r.start(60); for (let i = 0; i < 5; i++) d.sec(); d.r.stop();
        const dRep = d.rep();
        const approxOnly = dRep.summary.conclusion === 'none' && (dRep.summary.notMeasured || []).join() === 'ping';
        /* R11: the tab hidden until the end: no readings, 'insufficient' */
        let hid = false;
        const e = mkRec(good(), () => hid);
        e.r.start(30); hid = true; for (let i = 0; i < 31; i++) e.sec();
        const eRep = e.rep();
        const hiddenEnd = e.r.state() === 'stopped' && eRep.summary.conclusion === 'insufficient';
        /* R11: a world gap with no frame window: 'worldOnly' (not "while the frames stayed smooth");
         * a high ping with no world reading: 'latencyOnly'; a world gap with frames measured: 'world' */
        const rdF = good();
        const f = mkRec(rdF);
        f.r.start(60); rdF.worldAge = 2000; for (let i = 0; i < 4; i++) f.sec({ fps: false }); f.r.stop();
        const worldOnly = f.rep().summary.conclusion === 'worldOnly' && (f.rep().summary.notMeasured || []).indexOf('frames') >= 0;
        const rdG = good(); rdG.gameOpen = false; rdG.ping = 180;
        const g = mkRec(rdG);
        g.r.start(60); for (let i = 0; i < 4; i++) g.sec(); g.r.stop();
        const latencyOnly = g.rep().summary.conclusion === 'latencyOnly';
        const rdH = good();
        const h = mkRec(rdH);
        h.r.start(60); for (let i = 0; i < 4; i++) h.sec(); rdH.worldAge = 2000; for (let i = 0; i < 2; i++) h.sec(); h.r.stop();
        const worldFull = h.rep().summary.conclusion === 'world' && (h.rep().summary.notMeasured || []).length === 0;
        const msSrc = fs.readFileSync(path.join(modDir, 'ui', 'mini-scripts.js'), 'utf8');
        const lmxSrc = fs.readFileSync(path.join(_root, 'developers/i18n/src/lmx.json'), 'utf8');
        const texts = ['worldOnly', 'framesOnly', 'latencyOnly', 'insufficient'].every((k) => lmxSrc.indexOf('"lmx.mini.why.' + k + '"') > 0) &&
            lmxSrc.indexOf('"lmx.mini.notMeasured"') > 0 && msSrc.indexOf("T('lmx.mini.notMeasured'") > 0;
        check('#195 MS-R10 / MS-R11: events past the 64 kept still decide the conclusion (game, latency); too little measured is "insufficient", not "no lasting problem"; a conclusion names other measures as fine only when measured; the not measured ones are listed',
            overflowGame && overflowLatency && instant && approxOnly && hiddenEnd && worldOnly && latencyOnly && worldFull && texts,
            JSON.stringify({ overflowGame, overflowLatency, instant, approxOnly, hiddenEnd, worldOnly, latencyOnly, worldFull, texts, a: aRep.summary, b: bRep.summary, c: cRep.summary, d: dRep.summary, e: eRep.summary, f: f.rep().summary, g: g.rep().summary, h: h.rep().summary }));
        /* #195 browser check (settings-menu probe): the panel opened by a minimap moved to the left or the top (a HUD
         * layout, the HUD Editor) stays on the screen: the real place() against minimap boxes, no resize needed */
        const pm = /function place\(\) \{[\s\S]*?\n    \}\r?\n(?=    (?:function onKey|\/\* the Hotkeys window))/.exec(msSrc);
        const placeAt = (vw: number, vh: number, mm: { left: number; top: number; right: number; bottom: number }) => {
            const style: Record<string, string> = {};
            const pctx: Record<string, unknown> = {
                panel: { offsetWidth: Math.min(290, vw - 16), style },
                window: { innerWidth: vw, innerHeight: vh },
                document: { getElementById: (id: string) => (id === 'minimap-hud' ? { getBoundingClientRect: () => ({ ...mm, width: mm.right - mm.left, height: mm.bottom - mm.top }) } : null) }
            };
            vm.runInContext((pm ? pm[0] : '') + '\nplace();', vm.createContext(pctx));
            const w = Math.min(290, vw - 16), right = parseFloat(style['right'] || 'NaN');
            const top = style['top'] ? parseFloat(style['top']) : vh - parseFloat(style['bottom'] || 'NaN') - parseFloat(style['maxHeight'] || 'NaN');
            const box = { left: vw - right - w, right: vw - right, top, bottom: top + parseFloat(style['maxHeight'] || 'NaN') };
            const on = box.left >= 0 && box.right <= vw && box.top >= 0 && box.bottom <= vh + 0.5;
            const overMm = !(box.right <= mm.left || box.left >= mm.right || box.bottom <= mm.top || box.top >= mm.bottom);
            return { on, overMm, box: [box.left, box.top, box.right, box.bottom].map(Math.round).join(',') };
        };
        const pTL = placeAt(1584, 749, { left: 4, top: 4, right: 230, bottom: 230 });
        const pTLphone = placeAt(915, 412, { left: 4, top: 4, right: 160, bottom: 160 });
        const pBR = placeAt(1584, 749, { left: 1354, top: 519, right: 1580, bottom: 745 });
        const pMid = placeAt(1584, 749, { left: 732, top: 314, right: 958, bottom: 540 });
        const placeOk = !!pm && pTL.on && !pTL.overMm && pTLphone.on && !pTLphone.overMm && pBR.on && !pBR.overMm && pMid.on && !pMid.overMm;
        check('#195 Mini Scripts panel: opened with the minimap moved to the top left (desktop and phone), the middle or its default corner, it is on the screen and off the minimap',
            placeOk, JSON.stringify({ found: !!pm, pTL, pTLphone, pBR, pMid }));
    }

    /* --- Leaderboard History with the Director's boardChanges --- */
    const dctx: Record<string, unknown> = {
        addEventListener() { }, removeEventListener() { }, requestAnimationFrame: () => 0, setTimeout: () => 0, clearTimeout() { },
        document: { addEventListener() { }, createElement: () => ({ style: {}, appendChild() { }, setAttribute() { } }), getElementById: () => null, body: { appendChild() { } } },
        localStorage: { getItem: () => null, setItem() { }, removeItem() { } }, performance: { now: () => 0 },
        lmT: (k: string) => k
    };
    /* the page's 'leaderboard' listeners (the Director's one recorder adds its one while anyone subscribes) */
    const lbListeners: Array<() => void> = [];
    dctx['LMEvents'] = {
        on(n: string, fn: () => void) { if (n === 'leaderboard') lbListeners.push(fn); },
        off(n: string, fn: () => void) { const i = lbListeners.indexOf(fn); if (n === 'leaderboard' && i >= 0) lbListeners.splice(i, 1); }
    };
    dctx['window'] = dctx;
    let dPure: MiniDirectorPure | null = null;
    try {
        /* utils/_namespace.js (window.lmUtil) loads before the master files on every page */
        const dvm = vm.createContext(dctx);
        vm.runInContext(fs.readFileSync(path.join(modDir, 'utils', '_namespace.js'), 'utf8'), dvm);
        vm.runInContext(fs.readFileSync(path.join(modDir, 'director.js'), 'utf8'), dvm);
        dPure = (dctx['LMDirector'] as { _pure: MiniDirectorPure })._pure;
    } catch (e) { check('#195 director.js loads in a small page', false, String(e)); }
    if (dPure) {
        const bc = dPure.boardChanges;
        const kinds = (a: string[], b: string[]) => bc(a, b).map((c) => c.kind + ':' + c.nick + ':' + c.from + '>' + c.to).join(',');
        const swap = kinds(['A', 'B', 'C'], ['B', 'A', 'C']);
        const enterExit = kinds(['A', 'B'], ['B', 'C']);
        /* X twice on the whole board (the second outside the top): never one X moving */
        const dupOutside = kinds(['X', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'X'], ['B', 'X', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'X']);
        const groupCount = kinds(['X', 'X'], ['X', 'X', 'X']);
        const blank = kinds(['', ' '], ['']);
        const proto = kinds(['__proto__'], ['a', '__proto__']);
        const series = dPure.rankSeries([{ t: 1, r: ['A', 'B', 'A'] }, { t: 2, r: ['B', 'A'] }], 'A');
        const pureOk = swap === 'rank:B:2>1,rank:A:1>2' && enterExit === 'rank:B:2>1,entry:C:0>2,exit:A:1>0' &&
            dupOutside === 'rank:B:2>1' && groupCount === 'group:X:2>3' && blank === 'group::2>1' && proto === 'entry:a:0>1,rank:__proto__:1>2' &&
            JSON.stringify(series) === '[[1,0],[2,2]]';
        check('#195 Director boardChanges: unique names move, enter and leave; a repeated or empty name is only counted (also when repeated outside the top 10); rankSeries leaves a repeated name out',
            pureOk, JSON.stringify({ swap, enterExit, dupOutside, groupCount, blank, proto, series }));

        /* #195 MS-R05 (owner decision 2026-12-12: one shared recorder): the real recorder in a fake page */
        let board: string[] | null = null, gen = 1, listens = 0, unlistens = 0;
        let fire: (() => void) | null = null;
        const rec = dPure.createBoardRecorder({
            board: () => board && board.slice(), generation: () => gen,
            listen: (fn) => { listens++; fire = fn; return () => { unlistens++; fire = null; }; }
        });
        /* a 'leaderboard' event with this board (of the connection g, by default the current one) */
        const feed = (names: string[] | null, g?: number) => { const keep = gen; if (g !== undefined) gen = g; board = names; if (fire) fire(); gen = keep; };
        let hNow = 0, hLive = true, hAttached = 0, hDetached = 0;
        const hist = core.createHistory({
            now: () => hNow, live: () => hLive, generation: () => gen,
            attach: (h) => { const off = rec.subscribe((o) => h.accept(o)); if (!off) return null; hAttached++; return () => { hDetached++; off(); }; },
            changed: () => { }
        });
        hist.start();
        feed(['A', 'B']);
        const baselineQuiet = hist.read().length === 0 && hist.state() === 'recording';
        /* churn: 600 boards, each two changes; at most 256 kept */
        for (let i = 0; i < 600; i++) { hNow = i * 100; feed(i % 2 ? ['A', 'B'] : ['B', 'A']); }
        const capped = hist.read().length === 256;
        hNow += 15 * 60 * 1000 + 1;
        const expired = hist.read().length === 0;
        feed(['A']);
        feed(['B', 'A'], 2); /* a board of a new connection */
        const resetOnNewConn = hist.state() === 'idle' && hist.read().length === 0 && hDetached === 1 && !hist._counts().attached;
        hist.start(); feed(['A']); /* gen() is still 1 here: started on 1 */
        gen = 2;
        hist.stop(); hist.start();
        const restartNewGen = hist.read().length === 0 && hist.state() === 'waiting';
        hist.stop();
        hAttached = hDetached = 0;
        for (let i = 0; i < 100; i++) { hist.start(); hist.start(); hist.stop(); }
        const histNoLeak = hAttached === 100 && hDetached === 100 && !hist._counts().attached;
        hLive = false;
        const noReplayStart = !hist.start();
        check('#195 Leaderboard History: the first board is a baseline; 256 changes and 15 minutes at most; a board of a new connection clears and disarms it; 100 start / stop cycles release every listener; no start outside a live game',
            baselineQuiet && capped && expired && resetOnNewConn && restartNewGen && histNoLeak && noReplayStart,
            JSON.stringify({ baselineQuiet, capped, expired, resetOnNewConn, restartNewGen, histNoLeak, noReplayStart }));
        /* #195 review MS-R03: a stopped history is dropped when read after a reconnect or outside the live game */
        const staleRun = (change: () => void) => {
            gen = 1; hLive = true; hNow = 0;
            hist.start(); feed(['A', 'B']); hNow = 1000; feed(['B', 'A']); hist.stop();
            const kept = hist.read().length === 2 && hist.state() === 'stopped';
            change();
            const out = kept && hist.read().length === 0 && hist.state() === 'idle';
            gen = 1; hLive = true;
            return out;
        };
        const staleGen = staleRun(() => { gen = 2; }), staleCtx = staleRun(() => { hLive = false; });
        const sameCtxKept = (() => { hist.start(); feed(['A', 'B']); feed(['B', 'A']); hist.stop(); return hist.read().length === 2 && hist.state() === 'stopped'; })();
        check('#195 review MS-R03: a stopped Leaderboard History is dropped when read after a new connection or a replay / practice, and kept in the same live game',
            staleGen && staleCtx && sameCtxKept, JSON.stringify({ staleGen, staleCtx, sameCtxKept }));

        /* #195 MS-R05: one recorder, two views. The Mini Scripts history and a second view (the Director's
         * onBoard reads top() and passes()) see the same boards through one listener; each board is read and
         * compared once; repeats, empty and oversized boards and a new connection are handled once for both */
        listens = unlistens = 0;
        hist.stop(); hist.start();
        const histBefore = hist.read().length;
        const seen: MiniBoardObs[] = [], mine: MiniBoardObs[] = [];
        let thrown = 0;
        const offA = rec.subscribe(() => { thrown++; throw new Error('a broken view'); });
        const offB = rec.subscribe((o) => { seen.push(o); });
        const offC = rec.subscribe((o) => { mine.push(o); });
        const oneListener = listens === 1 && rec._counts().subs === 4 && rec._counts().attached;
        feed(['A', 'B', 'C']);
        feed(['A', 'B', 'C']);                 /* the same whole board again (another unit's event): no board */
        feed(['B', 'A', 'C']);
        feed([]);                              /* an empty board says nothing: the next one still follows */
        feed(['B', 'C', 'A']);
        const big: string[] = []; for (let i = 0; i < 257; i++) big.push('n' + i);
        feed(big);                             /* over 256 rows: no board, the next one is a baseline */
        feed(['C', 'B', 'A']);
        const histSaw = hist.read().length === histBefore + 4 && hist._counts().attached;
        feed(['A', 'C', 'B'], 3);              /* another connection: a baseline (the history, started on 1, drops what it saw) */
        const histReset = hist.state() === 'idle' && !hist._counts().attached;
        const seqs = seen.map((o) => o.prevSeq ? o.prevSeq + '>' + o.seq : 'base' + o.seq).join(',');
        const sameObs = seen.length === 5 && mine.length === 5 && seen.every((o, i) => o === mine[i]) && thrown === 5;
        const s0 = seen[0]!, s1 = seen[1]!, s2 = seen[2]!, s3 = seen[3]!, s4 = seen[4]!;
        const chain = !s0.prevSeq && s1.prevSeq === s0.seq && s2.prevSeq === s1.seq && !s3.prevSeq && !s4.prevSeq && s4.gen === 3;
        const onceCompared = s1.changes() === s1.changes() && s1.passes() === s1.passes() && s1.top() === s1.top() &&
            s1.changes().map((c) => c.kind + ':' + c.nick + ':' + c.from + '>' + c.to).join(',') === 'rank:B:2>1,rank:A:1>2' &&
            s1.passes().map((e) => e.nick + '>' + e.passed + '@' + e.rank).join(',') === 'B>A@1' && s0.changes().length === 0 && s0.passes().length === 0;
        const frozen = Object.isFrozen(s1.names) && s1.names.join() === 'B,A,C';
        offA!(); offB!();
        const stillOne = listens === 1 && unlistens === 0 && rec._counts().subs === 1;
        offC!(); offC!();
        const released = unlistens === 1 && !rec._counts().attached && !rec._counts().last && rec._counts().subs === 0;
        check('#195 MS-R05 one shared leaderboard recorder: one listener for every view, the same board objects to each (a throwing view stops none), each board compared once (changes, passes), a repeated whole board and an empty one are no board, over 256 rows or a new connection start a baseline, the last view leaves no listener and no board',
            oneListener && sameObs && chain && onceCompared && frozen && histSaw && histReset && stillOne && released,
            JSON.stringify({ oneListener, sameObs, seqs, chain, onceCompared, frozen, histSaw, histReset, stillOne, released, counts: rec._counts() }));

        /* the live recorder (LMDirector.boards): the main connection's whole board, raw, one page listener */
        const live = (dctx['LMDirector'] as { boards?: MiniBoardRec }).boards;
        dctx['legendmod'] = { _connectSeq: 7, leaderboard: [{ nick: 'Al' }, { nick: 'B\u0007ob' }, { nick: 5 }] };
        const got: MiniBoardObs[] = [];
        const l1 = live ? live.subscribe((o) => { got.push(o); }) : null;
        const l2 = live ? live.subscribe(() => { }) : null;
        const oneLive = lbListeners.length === 1;
        lbListeners.slice().forEach((fn) => fn());
        if (l1) l1();
        if (l2) l2();
        const liveOk = !!live && oneLive && got.length === 1 && got[0]!.gen === 7 && got[0]!.names.join('|') === 'Al|B\u0007ob|' &&
            got[0]!.top().join('|') === 'Al|Bob|' && lbListeners.length === 0;
        /* the Director and Mini Scripts subscribe to the recorder, never to the event themselves */
        const dirJs = fs.readFileSync(path.join(modDir, 'director.js'), 'utf8'), miniJs = fs.readFileSync(path.join(modDir, 'ui', 'mini-scripts.js'), 'utf8');
        const oneSubscriber = (dirJs.match(/\.on\('leaderboard'/g) || []).length === 1 && !/'leaderboard'/.test(miniJs) &&
            /boards\.subscribe\(onBoard\)/.test(dirJs) && /src\.subscribe\(/.test(miniJs) && !/_onLeaderboard|boardChanges\(/.test(miniJs);
        check('#195 MS-R05 LMDirector.boards reads the main connection\'s whole board (raw nicks, its _connectSeq) with one page listener for two views; director.js has the one leaderboard subscription, mini-scripts.js none',
            liveOk && oneSubscriber, JSON.stringify({ live: !!live, oneLive, got: got.map((o) => o.names), liveOk, oneSubscriber }));
    }

    /* --- the one Streamer Mode (owner decision 2026-12-12): the saved streamMode is its state --- */
    const s = mui.streamer!;
    const settings = mctx['defaultmapsettings'] as Record<string, unknown>;
    const jsOf = (rel: string) => fs.readFileSync(path.join(_root, rel), 'utf8');
    /* the real handlers and setter, cut from their built files */
    const cut = (rel: string, re: RegExp, what: string): string => { const m = re.exec(jsOf(rel)); if (!m) throw new Error(what + ' not found in ' + rel); return m[1]!; };
    const hctx = vm.createContext({ window: { LM: mctx['LM'] }, LM: mctx['LM'] });
    const eyeClick = vm.runInContext('(' + cut('LMexpress/engine/core/app/app-ui-bindings.js', /on\("click", "#stream-mode", (function \(\) \{[\s\S]*?\n\s*\})\);/, 'the eye handler') + ')', hctx) as () => void;
    const miniClick = vm.runInContext('(' + cut('LMexpress/modules/boot/event-bindings.js', /\$\('#lm-mini-diagnostics, #lm-mini-history, #lm-mini-streamer'\)\.click\(\/\*\*[^*]*\*\/ (function \(e\) \{[\s\S]*?\n\s*\})\);/, 'the Mini Scripts handler') + ')', hctx) as (this: { id: string; blur(): void }, e: { detail: number }) => void;
    const setStreamMode = vm.runInContext('(function () {' + cut('LMexpress/engine/core/app/app-menu-panels.js', /setStreamMode\(\) \{([\s\S]*?)\n\s*\},/, 'setStreamMode') + '})', hctx) as () => void;
    const pressMini = () => miniClick.call({ id: 'lm-mini-streamer', blur() { } }, { detail: 0 });
    const label = (e: MiniEl) => [e.attrs['aria-pressed'], e.attrs['aria-label']].join('|');
    const same = () => label(eye) === label(miniBtn) && eye.attrs['title'] === miniBtn.attrs['data-original-title'];
    s.sync();
    const listenersBefore = docListeners;
    const before = JSON.stringify(els) + JSON.stringify(settings);

    /* the eye and the Mini Scripts button: one state, saved */
    eyeClick();
    const eyeOn = s.isActive() && settings['streamMode'] === true && rootCls.has('lm-streamer-active') && eye.classList.contains('ogicon-eye-blocked') &&
        miniBtn.classList.contains('active') && eye.attrs['aria-pressed'] === 'true' && same() && settingWrites.join() === 'streamMode=true';
    pressMini();
    const miniOff = !s.isActive() && settings['streamMode'] === false && !rootCls.has('lm-streamer-active') && !eye.classList.contains('ogicon-eye-blocked') &&
        !miniBtn.classList.contains('active') && miniBtn.attrs['aria-pressed'] === 'false' && same() && settingWrites.join() === 'streamMode=true,streamMode=false';
    pressMini();
    const miniOn = s.isActive() && settings['streamMode'] === true && eye.classList.contains('ogicon-eye-blocked') && same();
    eyeClick();
    const eyeOff = !s.isActive() && settings['streamMode'] === false && same();
    check('#195 one Streamer Mode: the eye by the nick and the Mini Scripts button switch the same state, saved as streamMode (only that setting is written); both show it (ogicon-eye-blocked / active, aria-pressed, the same label)',
        eyeOn && miniOff && miniOn && eyeOff, JSON.stringify({ eyeOn, miniOff, miniOn, eyeOff, settingWrites, eye: eye.classes, mini: miniBtn.classes, eyeAttrs: eye.attrs, miniAttrs: miniBtn.attrs }));

    /* the old blur of the nick, clan tag and skin URL: on with the mode, off puts each field's own style back */
    settingWrites = [];
    fogCalls = 0;
    s.setActive(true);
    s.sync();
    const fogOn = fogCalls === 1 && ['clantag', 'nick', 'skin'].every((id) => els[id]!.style.getPropertyValue('-webkit-filter') === 'blur(2px)' && els[id]!.style.getPropertyValue('opacity') === '0.8');
    s.setActive(false);
    const fogOff = els['nick']!.style.getPropertyValue('opacity') === '0.9' && !els['nick']!.style.getPropertyValue('-webkit-filter') &&
        !els['clantag']!.style.getPropertyValue('opacity') && !els['skin']!.style.getPropertyValue('-webkit-filter');
    check('#195 one Streamer Mode: the old Stream mode blur (foggy) of the nick, clan tag and skin URL comes with the mode, and off restores each field\'s own inline style exactly',
        fogOn && fogOff, JSON.stringify({ fogOn, fogOff, fogCalls, nick: els['nick']!.style }));

    /* the saved streamMode: application.setStreamMode (the start, an import) shows it without writing it */
    settingWrites = [];
    settings['streamMode'] = true;
    setStreamMode();
    const restoredOn = s.isActive() && rootCls.has('lm-streamer-active') && eye.classList.contains('ogicon-eye-blocked') && settingWrites.length === 0;
    settings['streamMode'] = false;
    setStreamMode();
    const restoredOff = !s.isActive() && !rootCls.has('lm-streamer-active') && settingWrites.length === 0;
    /* a page that starts with streamMode saved on hides from the moment mini-scripts.js loads */
    const lctx: Record<string, unknown> = {
        LM: {}, performance: { now: () => 0 }, setTimeout: () => 1, clearTimeout() { }, HTMLElement: FakeHtml, Element: FakeHtml,
        defaultmapsettings: { streamMode: true },
        document: {
            documentElement: { classList: { toggle(c: string, on: boolean) { if (on) loadCls.add(c); else loadCls.delete(c); } } },
            activeElement: null, body: null, getElementById: () => null, querySelectorAll: () => [], addEventListener() { }, removeEventListener() { }
        }
    };
    const loadCls = new Set<string>();
    lctx['window'] = lctx;
    vm.runInContext(fs.readFileSync(path.join(modDir, 'ui', 'mini-scripts.js'), 'utf8'), vm.createContext(lctx));
    const onAtLoad = loadCls.has('lm-streamer-active') && (lctx['LM'] as { ui: MiniUi }).ui.streamer!.isActive();
    check('#195 one Streamer Mode: a saved streamMode is the mode after a reload (on from the load of mini-scripts.js; application.setStreamMode shows the saved value both ways without writing it)',
        restoredOn && restoredOff && onAtLoad, JSON.stringify({ restoredOn, restoredOff, onAtLoad, settingWrites }));

    /* #195 review MS-R01/R02/R06/R07: the private room window's current room hidden by the layer; the server browser
     * masks its address and party code and draws again on streamerChange; its failed join toast is private; the
     * history is masked at once and kept up to date by one timer of the open panel */
    {
        const css = jsOf('LMexpress/css/ogario.v3.css');
        const sb = jsOf('LMexpress/engine/core/ui/server-browser.ts');
        const ms = jsOf('LMexpress/modules/ui/mini-scripts.ts');
        const roomIds = ['lm-room-curname', 'lm-room-curcode', 'lm-room-link', 'lm-room-qr', 'lm-room-copy', 'lm-room-copylink', 'lm-room-share', 'lm-room-qrbtn', 'lm-room-ownname'];
        const ruleOf = (id: string) => new RegExp('html\\.lm-streamer-active #' + id + '[,{][^}]*?visibility:hidden!important;pointer-events:none!important').test(css);
        const r = {
            room: roomIds.every(ruleOf),
            hostMasked: /function sbHostTail\(host: string\): string \{\s*\/\*[^*]*\*\/\s*if \(sbPrivate\(\)\) return/.test(sb),
            partyMasked: sb.indexOf("partyToken && !sbPrivate() ? lmT('game2.modeParty') + ' ' + partyToken") > 0,
            redraw: sb.indexOf("window._lmHooks.on('streamerChange', function () { sbRender(); })") > 0 &&
                /if \(changed && window\._lmHooks && window\._lmHooks\.has\('streamerChange'\)\) window\._lmHooks\.emit\('streamerChange', \{ on: on \}\);/.test(ms),
            joinFailPrivate: sb.indexOf("sbWarn(lmT('game2.sbJoinFailed', [sbJoin.alias]), true);") > 0 && sb.indexOf("priv ? { lmPrivate: 'server' } : undefined") > 0,
            maskNow: /if \(changed && view === 'history'\) paint\(\);/.test(ms),
            oneTimer: /histTimerOff\(\);\s*var wait = lbHist\.recording \|\| items\.length \|\| lbHist\.state\(\) === 'stopped' \? 1000 : 0;/.test(ms) &&
                /function closeView\(\) \{[^}]*\}\s*histTimerOff\(\);/.test(ms),
            /* #195 MS-R08: the synchronous switch failure carries the thrown message (it can name the endpoint): private */
            switchFailPrivate: /sbWarn\(lmT\('game2\.sbSwitchFailed', \[[^\n]*\), true\);/.test(sb) && !/sbWarn\(lmT\('game2\.sbSwitchFailed', \[[^\n]*\)\)\);/.test(sb),
            /* #195 MS-R09: every way into a replay or practice starts a new main connection generation, which a
             * stopped history compares when read (the open panel reads it each second): Replay Studio and replay
             * links join a replay connection (ws-client connect), Practice leaves through the main connection's
             * one exit (ws-close _lmLeave(true), #253 A6-08), which bumps _connectSeq */
            ctxGen: /this\._connectSeq = \/\*\* @type \{ConnectionGeneration\} \*\/ \(\(\(this\._connectSeq \|\| 0\) \+ 1\)/.test(jsOf('LMexpress/engine/core/world/ws-client.ts')) &&
                /_lmLeave\(newSession[^)]*\)[^{]*\{[\s\S]*?this\._connectSeq = \/\*\* @type \{ConnectionGeneration\} \*\/ \(\(\(this\._connectSeq \|\| 0\) \+ 1\)/.test(jsOf('LMexpress/engine/core/world/ws-close.ts')) &&
                /l\._lmLeave\(true\);/.test(jsOf('LMexpress/modules/practice.ts'))
        };
        check('#195 review MS-R01/R02/R06/R07: Streamer Mode hides the private room window\'s current room, code, link, QR and their buttons; the server browser masks addresses and the party code and redraws on the change; a failed join toast and a failed server switch (MS-R08) are private; the open history is masked at once and refreshed by one panel timer, each second while it holds a stopped history (MS-R09: a replay or practice is a new connection generation)',
            Object.values(r).every(Boolean), JSON.stringify(r));
    }

    /* the Streamer preset: its values through the preset's own setOpt (setSettings, then setStreamMode) */
    const buildJs = jsOf('LMexpress/engine/core/app/app-menu-build.js');
    const presetSet = vm.runInContext('(' + (/streamer: \{ key: 'lmPresetStreamer'[^\n]*?set: (\{[^}]*\})/.exec(buildJs) || ['', 'null'])[1] + ')', vm.createContext({})) as Record<string, unknown> | null;
    const pctx = vm.createContext({
        defaultmapsettings: settings,
        application: { setSettings(k: string, v: unknown) { settings[k] = v; }, setStreamMode, setHideSkinUrl() { } }
    });
    const setOpt = vm.runInContext('(' + cut('LMexpress/engine/core/app/app-menu-build.js', /var setOpt = (function \(k, v\) \{[\s\S]*?\n\s*\});/, 'the preset setOpt') + ')', pctx) as (k: string, v: unknown) => void;
    const savedSettings = JSON.stringify(settings);
    if (presetSet) Object.keys(presetSet).forEach((k) => setOpt(k, presetSet[k]));
    const presetOn = !!presetSet && presetSet['streamMode'] === true && s.isActive() && settings['streamMode'] === true && eye.classList.contains('ogicon-eye-blocked');
    /* back as it was (Undo writes the old values the same way) */
    const old = JSON.parse(savedSettings) as Record<string, unknown>;
    Object.keys(presetSet || {}).forEach((k) => setOpt(k, old[k]));
    const presetUndo = !s.isActive() && settings['streamMode'] === false;
    check('#195 one Streamer Mode: the Streamer preset turns it on (streamMode through setSettings and setStreamMode), its Undo turns it off',
        presetOn && presetUndo, JSON.stringify({ presetSet, presetOn, presetUndo }));

    /* 100 toggles: one chip, its listeners once, no page listener, every element and the setting as before */
    settingWrites = [];
    for (let i = 0; i < 100; i++) { s.setActive(true); s.setActive(true); s.toggle(); eyeClick(); pressMini(); }
    const offAfterToggles = !s.isActive() && !rootCls.has('lm-streamer-active');
    s.setActive(true);
    const onState = s.isActive() && rootCls.has('lm-streamer-active');
    s.setActive(false);
    const restored = JSON.stringify(els) + JSON.stringify(settings) === before && !rootCls.has('lm-streamer-active');
    const chips = created.filter((c) => c.id === 'lm-streamer-status');
    check('#195 Streamer Mode: 100 toggles (setActive, toggle, the eye, the Mini Scripts button) end where they started: every element, its style and attributes and the settings as before (streamMode the only setting written), one status chip (its listeners bound once), no page listener left; the chat focus and the private toasts on screen are retired',
        offAfterToggles && onState && restored && chips.length === 1 && docListeners === listenersBefore && settingWrites.every((w) => /^streamMode=/.test(w)) && blurred > 0 && toastRemoved > 0,
        JSON.stringify({ offAfterToggles, onState, restored, chips, docListeners, listenersBefore, blurred, toastRemoved, writes: settingWrites.length }));

    /* --- toasts: only the private ones are held (notifications.js, the one toastr wrapper) --- */
    let streamerActive = false;
    const shown: string[] = [];
    const marked: string[] = [];
    const mkShow = (type: string) => (msg: string) => { shown.push(type + ':' + msg); return { addClass(c: string) { marked.push(msg + '>' + c); } }; };
    const nctx: Record<string, unknown> = {
        console, Date, defaultmapsettings: { notificationCentre: false }, setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { },
        lmUtil: testHelpers.realLmUtil(),
        jQuery: () => ({ held: true }),
        LM: { ui: { streamer: { isActive: () => streamerActive } } },
        toastr: { success: mkShow('success'), info: mkShow('info'), warning: mkShow('warning'), error: mkShow('error') }
    };
    nctx['window'] = nctx;
    vm.runInContext(fs.readFileSync(path.join(modDir, 'notifications.js'), 'utf8'), vm.createContext(nctx), { filename: 'notifications.js' });
    const NT = nctx['toastr'] as Record<string, (m: string, t?: string, o?: object) => unknown>;
    const NA = nctx['LMNotifications'] as {
        showAlways(type: string, m: string, t?: string, o?: object): unknown;
        _core: { STREAMER_PRIVATE: string[]; namedCategory(o: unknown): string; makeItem(type: string, m: unknown, t: unknown, id: number, now: number, cat?: string): { c: string; m: string } };
    };
    const kinds = NA._core.STREAMER_PRIVATE;
    streamerActive = true;
    /* game and system notices: no lmPrivate, shown (also an unknown lmPrivate: the list decides) */
    NT['info']!('Brewing started');
    NT['warning']!('<b>[Multibox]:</b> game2.mbAcc.loginHold');
    NT['error']!('Connection lost');
    NT['info']!('respawn', '', { timeOut: 1000 });
    NT['info']!('unlisted', '', { lmPrivate: 'other' });
    const gameShown = shown.join('|') === 'info:Brewing started|warning:<b>[Multibox]:</b> game2.mbAcc.loginHold|error:Connection lost|info:respawn|info:unlisted';
    shown.length = 0;
    kinds.forEach((k) => { NT['success']!('private ' + k, '', { lmPrivate: k }); NT['warning']!('private ' + k, '', { lmPrivate: k }); });
    NA.showAlways('info', 'muted users', '', { lmPrivate: 'chat' });
    const privateHeld = shown.length === 0;
    streamerActive = false;
    NT['info']!('chat line', '', { lmPrivate: 'chat' });
    NT['info']!('plain');
    const offShown = shown.join('|') === 'info:chat line|info:plain' && marked.join('|') === 'chat line>lm-private-toast';
    /* every lmPrivate the page's scripts pass is one of the held kinds */
    const used = new Set<string>();
    const walk = (dir: string) => fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
        const f = path.join(dir, d.name);
        if (d.isDirectory()) { if (d.name !== 'vendor' && d.name !== 'addons') walk(f); return; }
        if (!/\.js$/.test(d.name)) return;
        const src = fs.readFileSync(f, 'utf8');
        const re = /['"]?lmPrivate['"]?\s*:\s*([^,}\n]+)/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(src))) (m[1]!.match(/'([^']*)'/g) || []).forEach((q) => used.add(q.slice(1, -1)));
    });
    walk(path.join(_root, 'LMexpress'));
    const unknownKinds = [...used].filter((k) => kinds.indexOf(k) < 0);
    const allKinds = ['chat', 'mention', 'invite', 'server', 'account', 'party'].every((k) => used.has(k));
    check('#195 Streamer Mode toasts: while on, only the toasts their callers name private (lmPrivate: chat, mention, invite, server, account, party) are held; game and system notices (Brewing, respawn, connection, the Multibox login notice, errors) still show; off, a private toast shows marked lm-private-toast; every lmPrivate in the page scripts is a held kind',
        gameShown && privateHeld && offShown && unknownKinds.length === 0 && allKinds,
        JSON.stringify({ gameShown, privateHeld, offShown, unknownKinds, used: [...used], shown, marked }));

    /* #223 B6: a toast filed by the category its caller names (lmCategory), whatever its translated text says; an
     * unknown one falls back to the words. The Daily Challenges unlock (live-game.js) names 'achievements'. */
    {
        const nc = NA._core;
        const named = nc.namedCategory({ lmCategory: 'achievements' }) === 'achievements' && nc.namedCategory({ lmCategory: 'nope' }) === '' && nc.namedCategory(null) === '';
        const filed = nc.makeItem('success', 'Abzeichen freigeschaltet: Tag 12', '', 1, 0, 'achievements').c === 'achievements' &&
            nc.makeItem('success', 'Abzeichen freigeschaltet: Tag 12', '', 2, 0, '').c === 'other' && nc.makeItem('success', 'Badge unlocked', '', 3, 0, 'bogus').c === 'achievements';
        const lg = fs.readFileSync(path.join(_root, 'LMexpress/challenges/core/live-game.ts'), 'utf8');
        const caller = /lmCategory: 'achievements'/.test(lg) && /toastr\.success\(html, '', opts\)/.test(lg);
        check('#223 B6 Notification centre: a toast naming its category (lmCategory) is filed there whatever its language; an unknown category falls back to its words; the Daily Challenges unlock names achievements',
            named && filed && caller, JSON.stringify({ named, filed, caller }));
    }

    /* --- panel-toggles closes the Mini Scripts panel with its row; Copy Names is gone --- */
    let closed = 0;
    const ptStates2: Record<string, boolean> = {};
    const pt: Record<string, unknown> = {
        LM: { ui: { miniScripts: { closeView() { closed++; } } } }, seticon: 'YES', setmessagecom: 'YES', setyt: 'YES', setscriptingcom: 'YES',
        $: (sel: string) => ({ show() { ptStates2[sel] = true; return this; }, hide() { ptStates2[sel] = false; return this; }, addClass() { return this; }, removeClass() { return this; }, attr() { return this; } })
    };
    pt['window'] = pt;
    vm.runInContext(fs.readFileSync(path.join(modDir, 'ui', 'panel-toggles.js'), 'utf8'), vm.createContext(pt));
    (pt['setscriptingfunction'] as () => void)();
    const openNoClose = ptStates2['#scripting-hud'] === true && closed === 0;
    (pt['setytfunction'] as () => void)();
    const closedWithRow = ptStates2['#scripting-hud'] === false && closed === 1;
    const domSrc = fs.readFileSync(path.join(modDir, 'boot', 'dom-setup.js'), 'utf8');
    const bindSrc = fs.readFileSync(path.join(modDir, 'boot', 'event-bindings.js'), 'utf8');
    const copySrc = fs.readFileSync(path.join(modDir, 'ui', 'copy-tools.js'), 'utf8');
    const retired = domSrc.indexOf('Cutnames') < 0 && bindSrc.indexOf('Cutnames') < 0 && copySrc.indexOf('tcm-names') < 0 &&
        copySrc.indexOf('fonts.googleapis') < 0 && /lm-mini-diagnostics[\s\S]*lm-mini-history[\s\S]*lm-mini-streamer/.test(domSrc);
    check('#195 Mini Scripts row: hiding the row closes its panel (opening does not); the Copy Names button, its binding, collector and web font are gone, the three actions are in the row',
        openNoClose && closedWithRow && retired, JSON.stringify({ openNoClose, closedWithRow, retired, closed }));
}

/* getPressedKey (hotkeys-setup.js, the real method): an IME or Android soft keyboard key (keyCode 229,
 * key 'Process', a composition) names no key (it was 'å', so a hotkey field bound 'å'); a real 'å' key
 * of a Nordic layout keeps its own keyCode's name */
{
    const gpCtx: Record<string, unknown> = { hotkeys: {} };
    vm.createContext(gpCtx);
    vm.runInContext('var hs = {' + mainAst.symbol('getPressedKey') + '};', gpCtx);
    const gp = (ev: Record<string, unknown>): string => (gpCtx['hs'] as { getPressedKey(e: unknown): string }).getPressedKey(ev);
    const got = [
        gp({ keyCode: 229, key: 'Process' }), gp({ keyCode: 229, key: 'Unidentified' }), gp({ keyCode: 229, ctrlKey: true }),
        gp({ keyCode: 65, key: 'a', isComposing: true }), gp({ keyCode: 221, key: 'å', code: 'BracketRight' }), gp({ keyCode: 65, key: 'a' })
    ];
    check('getPressedKey: keyCode 229 / Process / a composition is no key (no \'å\' binding or command); a real å key (221) and A stay',
        JSON.stringify(got) === JSON.stringify(['', '', '', '', ']', 'A']), JSON.stringify(got));
}


/* Team frames (LMexpress/modules/team-frames.js, the real file): an AgarTool or Agarbot.ovh player's
 * connection can be mirrored against ours; its frame is found from the cells with its name in view, from
 * its leaderboard ghost and (Agarbot.ovh) from its own ghost list, and it is then shown where it is. */
type TfVoter = { nick: string; x: number; y: number; mass: number; alive: boolean; hasPos: boolean; vx?: number; vy?: number; calT?: number };
type TfApi = {
    calibrate(list: Iterable<TfVoter>, now: number): boolean; alignByReference(p: TfVoter, ref: unknown): boolean;
    updateFrame(net: string, list: Iterable<TfVoter>, now: number): void; toLocal(p: TfVoter, x: number, y: number, out: number[]): number[];
    fromLocal(net: string, x: number, y: number, out: number[]): number[]; verified(p: TfVoter): boolean;
    reference(x: number, y: number, last: number): { x: number; y: number; stamp?: number; reference?: number[][] } | null; reset(net?: string): void;
};
function teamFramesCtx(lm: Record<string, unknown>): { ctx: Record<string, unknown>; tf: TfApi } {
    const ctx: Record<string, unknown> = {
        Object, Math, JSON, Date, Number, String, Array, Map, Set, console,
        legendmod: lm, ogario: lm, application: { lmTeamScale: () => 1 },
        lmMyPosition: () => ({ x: -5000, y: -5000, mass: 300 })
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'team-frames.js'), 'utf8'), ctx);
    return { ctx, tf: ctx['LMTeamFrames'] as TfApi };
}
{
    /* updateTime: each cell made here is a new world update record of it (a new packet time) */
    let ut = 0;
    const cell = (nick: string, x: number, y: number, size: number) => ({ nick, x, y, size, isFood: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, updateTime: ++ut });
    const lm: Record<string, unknown> = { vnr: 0, mapOffsetX: 0, mapOffsetY: 0, mapMinX: -7071, mapMaxX: 7071, mapMinY: -7071, mapMaxY: 7071, ghostCells: [], ghostCellsTime: 0, cells: [] };
    const { tf } = teamFramesCtx(lm);
    const out = [0, 0];
    /* Bob is at (3000, 2000) of our raw frame; his connection is mirrored on x, so he sends (-3000, 2000) */
    lm['cells'] = [cell('Bob', 3000, 2000, 200)];
    const bob: TfVoter = { nick: 'Bob', x: -3000, y: 2000, mass: 400, alive: true, hasPos: true };
    const before = tf.toLocal(bob, bob.x, bob.y, out).join();
    tf.calibrate([bob], 1000); tf.calibrate([bob], 1100); /* within 300 ms: not counted */
    const once = tf.verified(bob);
    /* PR #247 review 7696502941 R247-02: the same sample and the same cells read again are no new evidence */
    tf.calibrate([bob], 1400);
    const sameAgain = tf.verified(bob) || bob.vx !== -1;
    /* Bob moves (his cell and his sample): a new sample, the second vote */
    lm['cells'] = [cell('Bob', 3050, 2000, 200)]; bob.x = -3050;
    tf.calibrate([bob], 1700);
    const after = tf.toLocal(bob, bob.x, bob.y, out).join();
    check('team frames: a player mirrored on x is shown as sent until 2 votes from 2 new samples (not the same one read again), then where its cells are (name and mass in view)',
        before === '-3000,2000' && !once && !sameAgain && tf.verified(bob) && bob.vx === -2 && bob.vy === 2 && after === '3050,2000', JSON.stringify({ before, once, sameAgain, after, bob }));
    /* our own world mirrored on x by the team orientation (vnr 1): the cell is at -3000 here, and so is Bob */
    lm['vnr'] = 1;
    check('team frames: with our map mirrored (Rotate Map / team orientation) the player stays on its cell', tf.toLocal(bob, bob.x, bob.y, out).join() === '-3050,2000', out.join());
    lm['vnr'] = 0;
    /* Ann is out of view; her leaderboard ghost (raw 2000, -3000, mass 1000) shows her y mirrored */
    lm['cells'] = [];
    lm['ghostCells'] = [{ x: 2000, y: -3000, rawX: 2000, rawY: -3000, mass: 1000 }, { x: 0, y: 0, rawX: 0, rawY: 0, mass: 3000 }];
    lm['ghostCellsTime'] = Date.now();
    const ann: TfVoter = { nick: 'Ann', x: 2000, y: 3000, mass: 1000, alive: true, hasPos: true };
    tf.calibrate([ann], 5000); tf.calibrate([ann], 5400);
    /* R247-02: the same ghost list (its time stamp) twice is one vote; the next list is the second */
    const oneList = !tf.verified(ann) && ann.vy === -1;
    lm['ghostCellsTime'] = Number(lm['ghostCellsTime']) + 1;
    tf.calibrate([ann], 5800);
    check('team frames: the one leaderboard ghost of the player\'s mass votes too (y mirrored), once per ghost list', oneList && tf.verified(ann) && ann.vx === 2 && ann.vy === -2 && tf.toLocal(ann, ann.x, ann.y, out).join() === '2000,-3000', JSON.stringify(ann));
    /* AgarTool gets our place in the frame of its biggest lined-up player (Ann: y mirrored); with none, as before */
    const unknownOnly: TfVoter = { nick: 'X', x: 1, y: 1, mass: 50, alive: true, hasPos: true };
    tf.updateFrame('at', [unknownOnly], 6000);
    const plain = tf.fromLocal('at', 100, 200, out).join();
    tf.updateFrame('at', [unknownOnly, ann], 6000);
    const turned = tf.fromLocal('at', 100, 200, out).join();
    bob.mass = 5000; bob.alive = true;
    tf.updateFrame('at', [ann, bob], 7000);
    const waits = tf.fromLocal('at', 100, 200, out).join();
    tf.updateFrame('at', [ann, bob], 12000);
    const moved = tf.fromLocal('at', 100, 200, out).join();
    check('team frames: AgarTool gets our place as before with no lined-up player, else in its biggest one\'s frame (a change waits 1-4 s)',
        plain === '100,200' && turned === '100,-200' && waits === '100,-200' && moved === '-100,200', [plain, turned, waits, moved].join(' | '));
    /* Agarbot.ovh: the sender's own ghost list mirrored on both axes decides at once */
    const ghosts: Array<Record<string, number>> = [];
    const spots = [[1000, 2000, 500], [-3000, 1500, 800], [2500, -2500, 1200], [-1000, -4000, 2000]];
    for (const [x, y, m] of spots) ghosts.push({ x: x!, y: y!, rawX: x!, rawY: y!, mass: m! });
    lm['ghostCells'] = ghosts; lm['ghostCellsTime'] = Date.now();
    const ref = spots.map(([x, y, m]) => [-x! / 14142, -y! / 14142, m!]);
    const ovh: TfVoter = { nick: 'O', x: 0, y: 0, mass: 100, alive: true, hasPos: true };
    const decided = tf.alignByReference(ovh, ref);
    const noise = tf.alignByReference({ nick: 'N', x: 0, y: 0, mass: 1, alive: true, hasPos: true }, [[0.9, 0.9, 7], [0.8, -0.8, 9]]);
    const mine = tf.reference(707.1, -1414.2, -1);
    check('team frames: an Agarbot.ovh ghost list mirrored on both axes lines the player up at once; too little evidence changes nothing; our own list goes out over the border size',
        decided && ovh.vx === -5 && ovh.vy === -5 && !noise && !!mine && mine.x === 0.05 && mine.y === -0.1 && !!mine.reference && mine.reference.length === 4 && mine.reference[0]![2] === 2000 && tf.reference(0, 0, mine.stamp || 0)!.reference === undefined,
        JSON.stringify({ ovh, mine }));
}
{
    /* PR #247 review 7696502941 (team-frames.js, the real file). R247-01: same-name cells of the same mass at both
     * mirrored places on an axis (a duplicate name, a cut name) leave that axis unknown, the other axis still counts;
     * a split player (two cells) and one cell seen twice (overlapping Full Map views: one id) line up. R247-02: the
     * same sample and cells read again count once. R247-03: votes of an older game connection (_lmOriGen) count as
     * none until new evidence; Rotate Map (vnr) keeps them. Each step moves the cells and the sample by 20 (a new
     * sample) unless still */
    type TfV = TfVoter & { calGen?: number };
    let t = 100000;
    /* updateTime: the packet time of the cell's record, by default the step's (each step a new packet) */
    const cell = (nick: string, x: number, y: number, size: number, id?: number, updateTime?: number) => ({ id, nick, x, y, size, isFood: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, updateTime: updateTime ?? t });
    const lm: Record<string, unknown> = { vnr: 0, mapOffsetX: 0, mapOffsetY: 0, mapMinX: -7071, mapMaxX: 7071, mapMinY: -7071, mapMaxY: 7071, ghostCells: [], ghostCellsTime: 0, cells: [] };
    const { tf } = teamFramesCtx(lm);
    const run = (p: TfV, steps: number, place: (k: number) => { cells: unknown[]; x: number; y: number }) => {
        for (let k = 0; k < steps; k++) { const s = place(k); lm['cells'] = s.cells; p.x = s.x; p.y = s.y; t += 400; tf.calibrate([p], t); }
        return p;
    };
    const voter = (nick: string, mass: number): TfV => ({ nick, x: 0, y: 0, mass, alive: true, hasPos: true });
    const twins = run(voter('Bob', 400), 3, (k) => ({ cells: [cell('Bob', 3000 + 20 * k, 2000, 200, 1), cell('Bob', -3000 - 20 * k, 2000, 200, 2)], x: -3000 - 20 * k, y: 2000 }));
    const cut = run(voter('BobTheBuilder', 400), 3, (k) => ({ cells: [cell('BobTheBuilder', 3000 + 20 * k, 2000, 200, 3), cell('BobTheBuilder2', -3000 - 20 * k, 2000, 200, 4)], x: -3000 - 20 * k, y: 2000 }));
    const split = run(voter('Ann', 400), 2, (k) => ({ cells: [cell('Ann', 2900 + 20 * k, 2000, 141, 5), cell('Ann', 3100 + 20 * k, 2000, 141, 6)], x: -3000 - 20 * k, y: 2000 }));
    const dup = run(voter('Cy', 400), 2, (k) => { const c = cell('Cy', 3000 + 20 * k, 2000, 200, 7); return { cells: [c, c], x: -3000 - 20 * k, y: 2000 }; });
    const r1 = {
        twins: !tf.verified(twins) && (twins.vx || 0) === 0 && twins.vy === 3,
        cut: !tf.verified(cut) && (cut.vx || 0) === 0 && cut.vy === 3,
        split: tf.verified(split) && split.vx === -2 && split.vy === 2,
        dup: tf.verified(dup) && dup.vx === -2 && dup.vy === 2
    };
    /* R247-02: Dee stands still, nothing new arrives (one packet): five reads are one vote; then it moves: the second */
    const deeT = t;
    const dee = run(voter('Dee', 400), 5, () => ({ cells: [cell('Dee', 3000, 2000, 200, 8, deeT)], x: -3000, y: 2000 }));
    const still = !tf.verified(dee) && dee.vx === -1 && dee.vy === 1;
    run(dee, 1, () => ({ cells: [cell('Dee', 3040, 2000, 200, 8)], x: -3040, y: 2000 }));
    const moved = tf.verified(dee);
    /* R247-03: Rotate Map (vnr 1) mirrors what we show, not our raw frame: Dee stays lined up. A new game connection
     * (_lmOriGen 1): its votes count as none (shown as sent), new evidence lines it up again */
    lm['vnr'] = 1;
    const rotated = tf.verified(dee);
    lm['vnr'] = 0;
    lm['_lmOriGen'] = 1;
    const out = [0, 0];
    const dropped = !tf.verified(dee) && tf.toLocal(dee, dee.x, dee.y, out).join() === '-3040,2000';
    run(dee, 2, (k) => ({ cells: [cell('Dee', -3060 - 20 * k, 2000, 200, 8)], x: -3060 - 20 * k, y: 2000 }));
    const again = tf.verified(dee) && dee.vx === 2 && dee.calGen === 1;
    const r2 = { still, moved, rotated, dropped, again };
    check('PR #247 review 7696502941 team frames: R247-01 same-name, same-mass cells at both mirrored places (duplicate or cut name) vote no axis they cannot tell apart; a split player and one cell seen twice line up; R247-02 the same sample read again counts once, a new one counts; R247-03 Rotate Map keeps the votes, a new game connection starts them again',
        Object.values(r1).every((x) => x) && Object.values(r2).every((x) => x), JSON.stringify({ r1, r2, twins, cut, dee }));
}
{
    /* PR #247 review 7701355352 (team-frames.js and its Agarbot.ovh caller, the real files): R247-04..R247-09, and the
     * own-echo and one-row helpers (review 7707542695). Each scenario has its own copy of the file (no shared votes) */
    type TfV = TfVoter & { calGen?: number };
    type TfX = TfApi & {
        alignByReference(p: TfVoter, ref: unknown, ffa?: unknown): boolean;
        noteOwn(net: string, nick: string, x: number, y: number, now: number): void;
        isOwn(net: string, nick: string, x: number, y: number, now: number): boolean;
        twinOf(p: TfVoter, list: ArrayLike<Record<string, unknown>>, skip: string[], now: number): Record<string, unknown> | null;
    };
    const fresh = (): { lm: Record<string, unknown>; tf: TfX } => {
        const lm: Record<string, unknown> = { vnr: 0, mapOffsetX: 0, mapOffsetY: 0, mapMinX: -7071, mapMaxX: 7071, mapMinY: -7071, mapMaxY: 7071, ghostCells: [], ghostCellsTime: 0, cells: [] };
        return { lm, tf: teamFramesCtx(lm).tf as TfX };
    };
    const cell = (nick: string, x: number, y: number, size: number, id: number, updateTime: number) => ({ id, nick, x, y, size, updateTime, isFood: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false });
    const voter = (nick: string, x: number, y: number, mass: number): TfV => ({ nick, x, y, mass, alive: true, hasPos: true });
    const ghost = (x: number, y: number, mass: number) => ({ x, y, rawX: x, rawY: y, mass });
    const votes = (p: TfV) => (p.vx || 0) + ',' + (p.vy || 0);
    /* R247-04: Dee (mirrored on x) has one cell in view (one packet). A new sample of Dee alone, the cell gliding between
     * packets (x moves, no new record) or nothing new (a stalled cell) add nothing; a new packet of the cell with Dee
     * standing still (the same sample) is the second vote */
    {
        const { lm, tf } = fresh();
        const c = cell('Dee', 3000, 2000, 200, 9, 5000);
        lm['cells'] = [c];
        const dee = voter('Dee', -3000, 2000, 400);
        tf.calibrate([dee], 10000);
        const first = votes(dee);
        dee.x = -3030; tf.calibrate([dee], 10400);
        const remoteOnly = votes(dee);
        c.x = 3030; dee.x = -3060; tf.calibrate([dee], 10800);
        const glide = votes(dee);
        tf.calibrate([dee], 11200);
        const stalled = votes(dee);
        c.updateTime = 5100; tf.calibrate([dee], 11600);
        const packet = votes(dee);
        check('PR #247 review 7701355352 R247-04 team frames: a vote needs a new packet of the cells (cell.updateTime): a new remote sample alone, a cell gliding between packets or a stalled cell add none; a new packet of a player standing still counts',
            first === '-1,1' && remoteOnly === '-1,1' && glide === '-1,1' && stalled === '-1,1' && packet === '-2,2' && tf.verified(dee), JSON.stringify({ first, remoteOnly, glide, stalled, packet }));
    }
    /* R247-05: Ann (out of view, y mirrored) and one ghost list: a new sample of Ann against the same list adds nothing; the
     * next list is the second vote */
    {
        const { lm, tf } = fresh();
        lm['ghostCells'] = [ghost(2000, -3000, 1000), ghost(0, 0, 3000)];
        lm['ghostCellsTime'] = Date.now();
        const ann = voter('Ann', 2000, 3000, 1000);
        tf.calibrate([ann], 20000);
        const first = votes(ann);
        ann.x = 2040; ann.y = 3030; tf.calibrate([ann], 20400);
        const remoteOnly = votes(ann);
        lm['ghostCellsTime'] = Number(lm['ghostCellsTime']) + 1; tf.calibrate([ann], 20800);
        const nextList = votes(ann);
        check('PR #247 review 7701355352 R247-05 team frames: one ghost list is used once per player: a changed remote sample against the same list adds nothing, the next list counts',
            first === '1,-1' && remoteOnly === '1,-1' && nextList === '2,-2' && tf.verified(ann), JSON.stringify({ first, remoteOnly, nextList }));
    }
    /* R247-06: Cy's cell in view and Cy's ghost in one calibration are one player seen twice: one vote per axis, not a
     * verified frame; where the two disagree (Eve: the cell says x mirrored, the ghost x the same) no x vote at all */
    {
        const { lm, tf } = fresh();
        lm['cells'] = [cell('Cy', 3000, 2000, 200, 11, 7000)];
        lm['ghostCells'] = [ghost(3000, 2000, 400)];
        lm['ghostCellsTime'] = Date.now();
        const cy = voter('Cy', -3000, 2000, 400);
        tf.calibrate([cy], 30000);
        const both = votes(cy), oneCall = tf.verified(cy);
        const b = fresh();
        b.lm['cells'] = [cell('Eve', 3000, 2000, 200, 12, 7000)];
        b.lm['ghostCells'] = [ghost(-3000, 2000, 400)];
        b.lm['ghostCellsTime'] = Date.now();
        const eve = voter('Eve', -3000, 2000, 400);
        b.tf.calibrate([eve], 30000);
        const conflict = votes(eve);
        check('PR #247 review 7701355352 R247-06 team frames: a player\'s cell and its ghost in one calibration give at most one vote per axis (not verified at once); where they disagree the axis gets no vote',
            both === '-1,1' && !oneCall && conflict === '0,1', JSON.stringify({ both, oneCall, conflict }));
    }
    /* R247-07: an Agarbot.ovh ghost list counts each ghost of ours once: four overlapping references onto one ghost of ours
     * decide nothing; a reference two close ghosts of ours of similar mass fit counts for none; four distinct ones in any
     * order decide (mirrored on both axes) */
    {
        const { lm, tf } = fresh();
        const spots = [[1000, 2000, 500], [-3000, 1500, 800], [2500, -2500, 1200], [-1000, -4000, 2000]];
        lm['ghostCells'] = spots.map(([x, y, m]) => ghost(x!, y!, m!)).concat([ghost(-2900, 1500, 805)]);
        lm['ghostCellsTime'] = Date.now();
        const W = 14142;
        const overlap = [[1000 / W, 2000 / W, 500], [1000 / W + 0.002, 2000 / W, 505], [1000 / W - 0.002, 2000 / W + 0.001, 495], [1000 / W + 0.004, 2000 / W, 500]];
        const pOverlap = voter('O1', 0, 0, 100);
        const overlapDecided = tf.alignByReference(pOverlap, overlap);
        /* -2950 fits both -3000 (800) and -2900 (805): ambiguous; with two distinct ones that is 2, not 3 */
        const ambiguous = [[-2950 / W, 1500 / W, 802], [1000 / W, 2000 / W, 500], [2500 / W, -2500 / W, 1200]];
        const pAmb = voter('O2', 0, 0, 100);
        const ambDecided = tf.alignByReference(pAmb, ambiguous);
        const distinct = spots.map(([x, y, m]) => [-x! / W, -y! / W, m!]).reverse();
        const pOk = voter('O3', 0, 0, 100);
        const okDecided = tf.alignByReference(pOk, distinct);
        check('PR #247 review 7701355352 R247-07 team frames: a sender\'s ghost list needs 3 distinct one-to-one matches: overlapping references onto one ghost and an ambiguous match decide nothing; 4 distinct ones in reverse order line the player up',
            !overlapDecided && votes(pOverlap) === '0,0' && !ambDecided && votes(pAmb) === '0,0' && okDecided && votes(pOk) === '-5,-5', JSON.stringify({ overlapDecided, ambDecided, okDecided, pOverlap, pAmb, pOk }));
    }
    /* R247-08: the sender's ghost list with its stamp and referenceAge: a list made long before it was sent decides nothing;
     * a fresh one decides; the same list given back again (a repeated roster) after our new game connection (_lmOriGen)
     * does not line the player up again; the sender's next list does */
    {
        const { lm, tf } = fresh();
        const spots = [[1000, 2000, 500], [-3000, 1500, 800], [2500, -2500, 1200], [-1000, -4000, 2000]];
        lm['ghostCells'] = spots.map(([x, y, m]) => ghost(x!, y!, m!));
        lm['ghostCellsTime'] = Date.now();
        const ref = spots.map(([x, y, m]) => [-x! / 14142, -y! / 14142, m!]);
        const oldP = voter('Old', 0, 0, 100);
        const oldDecided = tf.alignByReference(oldP, ref, { stamp: 1, reference: ref, referenceAge: 60000 });
        const p = voter('Pat', 0, 0, 100);
        const ffa = { stamp: 2, reference: ref, referenceAge: 120 };
        const freshDecided = tf.alignByReference(p, ref, ffa) && tf.verified(p);
        lm['_lmOriGen'] = 1;
        const dropped = !tf.verified(p);
        const again = tf.alignByReference(p, ref, ffa) || tf.verified(p);
        const next = tf.alignByReference(p, ref, { stamp: 3, reference: ref, referenceAge: 80 }) && tf.verified(p) && p.calGen === 1;
        check('PR #247 review 7701355352 R247-08 team frames: an old sender list (referenceAge) decides nothing; the same list given back again after our new game connection does not re-verify the player; the sender\'s next list does',
            !oldDecided && votes(oldP) === '0,0' && freshDecided && dropped && !again && next, JSON.stringify({ oldDecided, freshDecided, dropped, again, next, p }));
    }
    /* R247-09: the frame AgarTool gets our place in (its verified player's: mirrored on both axes) is none at once in a new
     * game connection, before the next updateFrame */
    {
        const { lm, tf } = fresh();
        const spots = [[1000, 2000, 500], [-3000, 1500, 800], [2500, -2500, 1200], [-1000, -4000, 2000]];
        lm['ghostCells'] = spots.map(([x, y, m]) => ghost(x!, y!, m!));
        lm['ghostCellsTime'] = Date.now();
        const p = voter('Al', 0, 0, 900);
        tf.alignByReference(p, spots.map(([x, y, m]) => [-x! / 14142, -y! / 14142, m!]));
        tf.updateFrame('at', [p], 40000);
        const out = [0, 0];
        const turned = tf.fromLocal('at', 100, 200, out).join();
        lm['_lmOriGen'] = 1;
        const afterGen = tf.fromLocal('at', 100, 200, out).join();
        tf.updateFrame('at', [p], 40500);
        const afterUpdate = tf.fromLocal('at', 100, 200, out).join();
        check('PR #247 review 7701355352 R247-09 team frames: the frame AgarTool gets our place in belongs to its game connection: a new one sends in our frame at once, before updateFrame runs',
            turned === '-100,-200' && afterGen === '100,200' && afterUpdate === '100,200', JSON.stringify({ turned, afterGen, afterUpdate }));
    }
    /* review 7707542695: own echo (noteOwn / isOwn) and one row per player (twinOf). Our nick at a place we sent is us for
     * OWN_MS (5 s) only, not another nick, not another place, not after the network's reset; a row of the same name at the
     * mirrored place is the player's, one far away is held 3 s (TWIN_FAR_MS) then let go; a row of a skipped prefix and a
     * row of another name are never it */
    {
        const { tf } = fresh();
        tf.noteOwn('at', 'Me', 100, 200, 1000);
        const own = {
            same: tf.isOwn('at', ' me ', 100, 200, 3000), other: tf.isOwn('at', 'You', 100, 200, 3000), place: tf.isOwn('at', 'Me', 101, 200, 3000),
            net: tf.isOwn('ovh', 'Me', 100, 200, 3000), expired: tf.isOwn('at', 'Me', 100, 200, 6500)
        };
        tf.reset('at');
        const afterReset = tf.isOwn('at', 'Me', 100, 200, 1500);
        const rows = [{ id: 'at:x', nick: 'Bob', alive: true, x: 3000, y: 2000 }, { id: 5, nick: 'Bobby', alive: true, x: 3000, y: 2000 }, { id: 7, nick: 'Bob', alive: true, x: 3000, y: 2000 }];
        const bob = voter('Bob', -3000, 2000, 400);
        const t0 = tf.twinOf(bob, rows, ['at:'], 50000);
        bob.x = 100; bob.y = 100;
        const held = tf.twinOf(bob, rows, ['at:'], 51000);
        const gone = tf.twinOf(bob, rows, ['at:'], 54500);
        const unplaced = tf.twinOf(bob, [{ id: 8, nick: 'Bob', alive: false, x: 0, y: 0 }], ['at:'], 55000);
        const r = { own, afterReset, t0: t0 && t0['id'], held: held && held['id'], gone, unplaced: unplaced && unplaced['id'] };
        check('PR #247 review 7707542695 team frames: our own echo is our nick at a place we sent, within 5 s, per network, until its reset; one row per player: the same name at a mirrored place, held 3 s once far apart, skipped prefixes and other names never; #255 R04: a row with no place is no match by name alone',
            own.same && !own.other && !own.place && !own.net && !own.expired && !afterReset && r.t0 === 7 && r.held === 7 && gone === null && unplaced === null, JSON.stringify(r));
    }
    /* #255 review 7721706832: R31 a network's reset lets its claims of list rows go (a new room's player may be that row's
     * copy at once), another network's claims stay; R32 a place noted after now (the clock set back) is no echo */
    {
        const { tf } = fresh();
        const rows = [{ id: 42, nick: 'Bob', alive: true, x: 3000, y: 2000 }];
        const v1 = voter('Bob', 3000, 2000, 400), v2 = voter('Bob', 3000, 2000, 400), v3 = voter('Bob', 3000, 2000, 400);
        const first = tf.twinOf(v1, rows, ['at:'], 10000);
        tf.reset('at');
        const second = tf.twinOf(v2, rows, ['at:'], 10100);
        tf.reset('ovh');
        const third = tf.twinOf(v3, rows, ['at:'], 10200);
        tf.noteOwn('at', 'Me', 100, 200, 10000);
        const future = tf.isOwn('at', 'Me', 100, 200, 9000), later = tf.isOwn('at', 'Me', 100, 200, 10500);
        const r = { first: first && first['id'], second: second && second['id'], third: third && third['id'], future, later };
        check('#255 R31 / R32 team frames (review 7721706832): after AgarTool\'s reset a new player matching a row an old one claimed gets it at once (he was refused 1.5 s), another network\'s reset keeps AgarTool\'s claims; a place noted after now (a clock set back) is not our echo (it was), one in the last 5 s is',
            r.first === 42 && r.second === 42 && !r.third && !future && later, JSON.stringify(r));
    }
}

/* Agarbot.ovh team (LMexpress/modules/ovh.js, the real file with team-frames.js on a fake socket and timers):
 * the room is the game server's address, our place goes out, its players become teammates (not one a relay
 * teammate already shows), chat both ways without our own echo, another server is a new session, leaving agar.io closes */
{
    const sent: string[] = [];
    const socks: Array<{ readyState: number; closed: number; onopen: (() => void) | null; onmessage: ((e: { data: unknown }) => void) | null; onclose: (() => void) | null; send(t: string): void }> = [];
    class FakeWs {
        readyState = 0; closed = 0; onopen: (() => void) | null = null; onmessage: ((e: { data: unknown }) => void) | null = null; onclose: (() => void) | null = null; onerror: (() => void) | null = null;
        constructor() { socks.push(this); }
        send(t: string) { sent.push(t); }
        close() { this.closed++; this.readyState = 3; }
    }
    const ticks: Array<() => void> = [];
    const shown: Array<[unknown, string]> = [];
    type Mate = { id: string | number; nick: string; alive: boolean; x: number; y: number; mass: number; _lmOvh?: boolean; color?: string };
    const lm: Record<string, unknown> = {
        integrity: true, ws: 'wss://live-arena-abc.agar.io:443', play: true, playerColor: '#ff0000',
        vnr: 0, mapOffsetX: 0, mapOffsetY: 0, mapMinX: -7071, mapMaxX: 7071, mapMinY: -7071, mapMaxY: 7071, ghostCells: [], ghostCellsTime: 0, cells: []
    };
    const app = {
        teamPlayers: [] as Mate[], playerID: 77, lmTeamScale: () => 1,
        checkPlayerID(id: string): number | null { const i = this.teamPlayers.findIndex((p) => p.id === id); return i < 0 ? null : i; },
        displayChatMessage(_t: string, _c: number, id: unknown, msg: string) { shown.push([id, msg]); },
        isChatUserMuted: () => false, isChatNickMuted: () => false
    };
    const ctx: Record<string, unknown> = {
        Object, Math, JSON, Date, Number, String, Array, Map, Set, console,
        setTimeout: () => 1, clearTimeout() { }, setInterval: (f: () => void) => { ticks.push(f); return 1; }, clearInterval() { },
        WebSocket: FakeWs, defaultmapsettings: {}, legendmod: lm, ogario: lm, application: app,
        lmMyPosition: () => ({ x: 100, y: -200, mass: 400 }),
        minimapCell: function (this: Mate, id: string, nick: string) { this.id = id; this.nick = nick; this.alive = false; this.x = 0; this.y = 0; this.mass = 0; },
        document: { getElementById: (id: string) => ({ value: id === 'nick' ? 'Me' : '' }), documentElement: { dataset: {} } }
    };
    (ctx['minimapCell'] as { prototype: object }).prototype = { setColor(this: Mate, c: string) { this.color = c; }, setPosition(this: Mate, x: number, y: number) { this.x = x; this.y = y; } };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'team-frames.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'ovh.js'), 'utf8'), ctx);
    const O = ctx['LMOvh'] as { status(): { ready: boolean; room: string; members: number }; sendChat(t: string, e?: boolean): boolean; _test: { onMessage(s: string): void; tick(): void } };
    const ws = (): (typeof socks)[number] => socks[socks.length - 1]!;
    const srv = (t: string) => ws().onmessage!({ data: t });
    ws().readyState = 1; ws().onopen!();
    srv('0{"sid":"me1","upgrades":[],"pingInterval":25000,"pingTimeout":5000}');
    srv('40');
    const room = 'wss://live-arena-abc.agar.io';
    const joinOk = sent[0] === '42["room",{"room":"' + room + '","minimapVisible":true}]' && sent[1] === '42["minimapVisibility",true]' && O.status().room === room;
    O._test.tick();
    const pos = sent.filter((t) => t.indexOf('42["Pos"') === 0).map((t) => JSON.parse(t.slice(2))[1] as Record<string, unknown>);
    const p0 = pos[0] || {};
    check('Agarbot.ovh: joins the game server\'s room (no :443) and sends our place (raw frame), size and nick',
        joinOk && p0['isalive'] === true && p0['x'] === 100 && p0['y'] === -200 && p0['size'] === 200 && p0['name'] === 'Me' && !!p0['ffa'], JSON.stringify({ sent: sent.slice(0, 3), p0 }));
    srv('42' + JSON.stringify(['updatePos', { me1: { name: 'Me', isalive: true, x: 100, y: -200, size: 200, lasttime: 1, room },
        p1: { name: 'Pal', isalive: true, x: 500, y: 600, size: 100, lasttime: 1, room }, p2: { name: 'Twin', isalive: true, x: 1, y: 1, size: 100, lasttime: 1, room },
        p3: { name: 'Elsewhere', isalive: true, x: 1, y: 1, size: 100, lasttime: 1, room: 'wss://other' } }]));
    app.teamPlayers.push({ id: 5, nick: 'Twin', alive: true, x: 0, y: 0, mass: 10 });
    O._test.tick();
    const pal = app.teamPlayers.find((p) => p.id === 'ovh:p1');
    const ids = app.teamPlayers.map((p) => String(p.id)).sort().join();
    check('Agarbot.ovh: its players become teammates (ours, another room and a nick and place a relay teammate has left out)',
        !!pal && pal._lmOvh === true && pal.alive && pal.x === 500 && pal.y === 600 && pal.mass === 100 && ids === '5,ovh:p1', JSON.stringify({ ids, pal }));
    // #299: real OVH reader exposes a correlation only with unique, fresh
    // corroborating position/mass evidence (stub only the frame verification).
    {
        const keepRows = app.teamPlayers.slice(), keepDisplay = app.displayChatMessage;
        const frame = ctx['LMTeamFrames'] as { verified: (p: unknown) => boolean };
        const keepVerified = frame.verified;
        const peers: unknown[] = [];
        frame.verified = () => true;
        app.displayChatMessage = ((...args: unknown[]) => { peers.push(args[9]); }) as typeof keepDisplay;
        const row = { id: 42, nick: 'Pal', alive: true, x: 500, y: 600, mass: 100, updateTime: Date.now() };
        app.teamPlayers = [row];
        srv('42' + JSON.stringify(['updatePos', { p1: { name: 'Pal', isalive: true, x: 500, y: 600, size: 100, lasttime: 101, room } }]));
        const chat = () => srv('42' + JSON.stringify(['chatmsg', { name: 'Pal', text: 'a copy', srv: room }]));
        chat();
        app.teamPlayers.push({ ...row, id: 'ovh:p1' });
        chat();
        app.teamPlayers.push({ ...row, id: 'ovh:other' });
        chat();
        app.teamPlayers = [row];
        app.teamPlayers.push({ ...row, id: 43 });
        chat();
        app.teamPlayers = [{ ...row, x: 5000 }];
        chat();
        app.teamPlayers = [Object.assign({}, row, { updateTime: Date.now() - 4000 })];
        chat();
        app.teamPlayers = [row];
        frame.verified = () => false;
        chat();
        app.teamPlayers = keepRows;
        app.displayChatMessage = keepDisplay;
        frame.verified = keepVerified;
        check('#299: actual OVH receiver pairs only unique fresh aligned matching evidence, not ambiguous, distant, stale or unknown frames',
            JSON.stringify(peers) === '[42,42,0,0,0,0,0]', JSON.stringify(peers));
        const count = shown.length;
        srv('42' + JSON.stringify(['chatmsg', { name: 'Pal', text: 'wrong room', srv: 'wss://other' }]));
        (ctx['defaultmapsettings'] as Record<string, unknown>)['disableChat'] = true;
        chat();
        (ctx['defaultmapsettings'] as Record<string, unknown>)['disableChat'] = false;
        check('#299: OVH rejects a wrong-room packet and disabled chat before display', shown.length === count);
        srv('42' + JSON.stringify(['chatmsg', { name: 'Pal', text: 'same room explicit port', srv: room.replace('agar.io','agar.io:443') }]));
        check('#299: OVH canonical room accepts equivalent explicit default port', shown.length === count + 1);
        shown.length = count; // keep the existing later chat acceptance fixture independent
    }
    /* owner report 2026-12-14 (our player three times on the team list, its copies mirrored with Rotate Map on): our own
     * place given back under an id that is not our sid is no teammate, with Rotate Map off and on (vnr 3: our raw frame
     * goes out, y mirrored), and that id stays out once it moves or dies; a real teammate is still shown */
    {
        srv('42' + JSON.stringify(['updatePos', { me2: { name: 'Me', isalive: true, x: 100, y: -200, size: 200, lasttime: 2, room } }]));
        O._test.tick();
        const offOk = !app.teamPlayers.some((p) => p.id === 'ovh:me2');
        lm['vnr'] = 3;
        O._test.tick();
        const rawSent = sent.filter((t) => t.indexOf('42["Pos"') === 0).map((t) => JSON.parse(t.slice(2))[1] as Record<string, unknown>).pop() || {};
        srv('42' + JSON.stringify(['updatePos', { me3: { name: 'Me', isalive: true, x: 100, y: 200, size: 200, lasttime: 3, room } }]));
        O._test.tick();
        const onOk = rawSent['y'] === 200 && !app.teamPlayers.some((p) => p.id === 'ovh:me3');
        srv('42' + JSON.stringify(['updatePos', { me2: { name: 'Me', isalive: true, x: 3000, y: 3000, size: 200, lasttime: 4, room }, me3: { name: 'Me', isalive: false, lasttime: 5, room } }]));
        O._test.tick();
        const stickyOk = !app.teamPlayers.some((p) => p.id === 'ovh:me2' || p.id === 'ovh:me3') && app.teamPlayers.some((p) => p.id === 'ovh:p1');
        lm['vnr'] = 0;
        O._test.tick();
        /* #255 R09 (reviews 7711121540, 7715915028): our nick at our place is no identity: me2, now away from every place we
         * sent, is a player again once OWN_HOLD_MS (5 s) passed (it stayed out for the whole connection); our sid never is */
        const RealDate = Date;
        let fakeNow = RealDate.now() + 6000;
        ctx['Date'] = class extends RealDate { static override now(): number { return fakeNow; } };
        let recovered = false;
        try {
            srv('42' + JSON.stringify(['updatePos', { me2: { name: 'Me', isalive: true, x: 3100, y: 3100, size: 200, lasttime: 9, room }, me1: { name: 'Me', isalive: true, x: 100, y: -200, size: 200, lasttime: 9, room } }]));
            O._test.tick();
            fakeNow += 1000;
            O._test.tick();
            recovered = app.teamPlayers.some((p) => p.id === 'ovh:me2' && p.alive) && !app.teamPlayers.some((p) => p.id === 'ovh:me1');
        } finally { ctx['Date'] = RealDate; }
        srv('42' + JSON.stringify(['updatePos', { me2: { name: 'Me', isalive: false, lasttime: 10, room } }]));
        O._test.tick();
        check('Agarbot.ovh: our own place given back under another id is no teammate (Rotate Map off and on) and stays out while it moves or dies; a real teammate stays; #255 R09: once away from our places for 5 s it is a player again (not held for the whole connection), our sid never',
            offOk && onOk && stickyOk && recovered, JSON.stringify({ offOk, onOk, stickyOk, recovered, rawSent, ids: app.teamPlayers.map((p) => p.id) }));
    }
    /* PR #247 review 7696502941: a nick is all that links the networks (no shared id), so the relay's Twin hides the
     * Agarbot.ovh Twin; once the relay's one leaves, the Agarbot.ovh one is shown, and hidden again when it is back
     * (nothing remembered: looked at again on every tick) */
    const relayTwin = app.teamPlayers.splice(app.teamPlayers.findIndex((p) => p.id === 5), 1)[0]!;
    /* a new place of his (the 6 s step above made his last one stale) */
    srv('42' + JSON.stringify(['updatePos', { p2: { name: 'Twin', isalive: true, x: 2, y: 1, size: 100, lasttime: 11, room } }]));
    O._test.tick();
    const twinShown = app.teamPlayers.some((p) => p.id === 'ovh:p2' && p.alive);
    app.teamPlayers.push(relayTwin);
    O._test.tick();
    const twinHidden = !app.teamPlayers.some((p) => p.id === 'ovh:p2') && app.teamPlayers.some((p) => p.id === 5);
    check('Agarbot.ovh: a player whose nick a relay teammate has is shown once that teammate leaves the list, and hidden again when it is back',
        twinShown && twinHidden, JSON.stringify(app.teamPlayers.map((p) => p.id)));
    /* owner report 2026-12-15: a size that is not a believable radius (over 5000: mass over 250k) shows as unknown
     * (?), never as the old 250k cap; a normal radius still gives its mass */
    {
        srv('42' + JSON.stringify(['updatePos', { big: { name: 'BigOvh', isalive: true, x: 50, y: 50, size: 60600, lasttime: 21, room }, ok: { name: 'OkOvh', isalive: true, x: 60, y: 60, size: 2449, lasttime: 21, room } }]));
        O._test.tick();
        type OvhRow = Mate & { _lmMassUnknown?: boolean };
        const big = app.teamPlayers.find((p) => p.id === 'ovh:big') as OvhRow | undefined, ok = app.teamPlayers.find((p) => p.id === 'ovh:ok') as OvhRow | undefined;
        check('Agarbot.ovh: an unbelievable size is an unknown mass (?), not 250k; a normal radius keeps its mass',
            !!big && big._lmMassUnknown === true && big.mass === 1 && !!ok && !ok._lmMassUnknown && Math.abs(ok.mass - 59976) <= 1,
            JSON.stringify({ big: big && [big.mass, big._lmMassUnknown], ok: ok && [ok.mass, ok._lmMassUnknown] }));
    }
    /* owner report 2026-12-14 (relay teammates two and three times on the team list, copies mirrored): a relay teammate's
     * Agarbot.ovh copy at the mirrored place (Rotate Map off and on) is one row, the relay's; another player of that nick
     * far away in every orientation is its own row; a frame not known yet draws no minimap dot, the row stays */
    {
        const sch: Mate = { id: 6, nick: 'schAman', alive: true, x: -3000, y: 2500, mass: 345 };
        app.teamPlayers.push(sch);
        const rows = (): string => app.teamPlayers.filter((p) => p.nick === 'schAman').map((p) => String(p.id)).sort().join();
        srv('42' + JSON.stringify(['updatePos', { s1: { name: 'schAman', isalive: true, x: 3000, y: 2500, size: 185, lasttime: 6, room } }]));
        O._test.tick();
        const mirrored = rows();
        lm['vnr'] = 3;
        srv('42' + JSON.stringify(['updatePos', { s1: { name: 'schAman', isalive: true, x: -3010, y: -2500, size: 185, lasttime: 7, room } }]));
        O._test.tick();
        const rotated = rows();
        lm['vnr'] = 0;
        srv('42' + JSON.stringify(['updatePos', { s2: { name: 'schAman', isalive: true, x: 200, y: 100, size: 185, lasttime: 8, room } }]));
        O._test.tick();
        const far = rows(), s2 = app.teamPlayers.find((p) => p.id === 'ovh:s2') as (Mate & { _lmNoDot?: boolean }) | undefined;
        app.teamPlayers.splice(app.teamPlayers.indexOf(sch), 1);
        check('Agarbot.ovh: a relay teammate\'s copy (mirrored, Rotate Map off and on) is one row, the relay\'s; another player of that nick far away is its own row, with no minimap dot while its frame is not known',
            mirrored === '6' && rotated === '6' && far === '6,ovh:s2' && !!s2 && s2._lmNoDot === true, JSON.stringify({ mirrored, rotated, far, s2 }));
    }
    srv('42' + JSON.stringify(['chatmsg', { name: 'Pal', color: '#00ff00', text: 'hi team', srv: room }]));
    const chatIn = shown.length === 1 && shown[0]![0] === 'ovh:p1' && shown[0]![1] === 'Pal: hi team';
    const ovhState = (O._test as unknown as { state: { members: Map<string, { nick: string }> } }).state;
    for (const [id, m] of ovhState.members) if (m.nick === 'Me') ovhState.members.delete(id);
    const echoedSent = O.sendChat('from relay too', true), ownSent = O.sendChat('only here', false), media = O.sendChat('[img]https://x/y.png[/img]', false);
    srv('42' + JSON.stringify(['chatmsg', { name: 'Me', color: '#ff0000', text: 'from relay too', srv: room }]));
    srv('42' + JSON.stringify(['chatmsg', { name: 'Me', color: '#ff0000', text: 'only here', srv: room }]));
    O._test.tick(); /* the next tick gives the teammate its chat colour */
    const chatOut = sent.filter((t) => t.indexOf('42["chatmsg"') === 0).map((t) => JSON.parse(t.slice(2))[1] as Record<string, unknown>);
    check('Agarbot.ovh chat: shown under the player\'s id; ours goes out (not Legend Mod codes), its echo dropped when the relay showed it, else shown as ours',
        chatIn && echoedSent && ownSent && !media && chatOut.length === 2 && chatOut[0]!['srv'] === room && chatOut[0]!['color'] === '#ff0000' &&
        shown.length === 2 && shown[1]![0] === 77 && shown[1]![1] === 'Me: only here' && pal!.color === '#00ff00', JSON.stringify({ shown, chatOut }));
    O.sendChat('namesake', true);
    srv('42' + JSON.stringify(['updatePos', { otherMe: { name: 'Me', isalive: true, x: 5000, y: 6000, size: 100, lasttime: 44, room } }]));
    srv('42' + JSON.stringify(['chatmsg', { name: 'Me', text: 'namesake', srv: room }]));
    const namesake = shown.length === 3 && shown[2]![0] === 'ovh:otherMe';
    O.sendChat('stale echo', true);
    const before = socks.length;
    lm['ws'] = 'wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-west-2/5-6-7-8';
    O._test.tick();
    const newSession = socks.length === before + 1 && socks[before - 1]!.closed === 1 && !app.teamPlayers.some((p) => String(p.id).indexOf('ovh:') === 0);
    ws().readyState = 1; ws().onopen!();
    srv('0{"sid":"me-new"}'); srv('40');
    srv('42' + JSON.stringify(['chatmsg', { name: 'Me', text: 'stale echo', srv: O.status().room }]));
    check('#299: OVH preserves an ambiguous namesake and clears echo ownership on room replacement',
        namesake && shown.length === 4 && shown[3]![0] !== 77, JSON.stringify(shown));
    /* leaving agar.io (a non-agar.io game: no integrity) ends it */
    lm['integrity'] = false; lm['ws'] = 'wss://eu.expanding.land:443';
    O._test.tick();
    check('Agarbot.ovh: another game server is a new session (the old players go); leaving agar.io closes the socket',
        newSession && ws().closed === 1 && !O.status().ready, JSON.stringify({ socks: socks.length, status: O.status() }));
}

{
    /* Agarbot.ovh team is always on, with no setting (owner 2026-12-14, as AgarTool): on agar.io it joins; off
     * agar.io there is no socket and no timer. The page's signals (connectionReady, spawn) look again, deferred
     * (the game's own work never waits for it); an old saved ovhTeam switch is ignored. */
    const oSocks: Array<{ url: string; closed: number }> = [];
    class OWs { readyState = 0; closed = 0; url = ''; onopen = null; onmessage = null; onclose = null; onerror = null; constructor(url: string) { this.url = url; oSocks.push(this); } send() { } close() { this.closed++; } }
    const later: Array<() => void> = [];
    const listeners: Record<string, Array<(d?: unknown) => void>> = {};
    let intervals = 0, cleared = 0;
    const oCtx: Record<string, unknown> = {
        Object, Math, JSON, Date, Number, String, Array, Map, Set, console,
        /* only the deferred looks (0 ms) are kept: the 10 s ready watchdog and the retries are not this check's */
        setTimeout: (fn: () => void, ms?: number) => { if (!ms) later.push(fn); return 1; }, clearTimeout() { },
        setInterval: () => { intervals++; return 7; }, clearInterval: () => { cleared++; },
        WebSocket: OWs, defaultmapsettings: { ovhTeam: false }, legendmod: { integrity: false, ws: 'wss://eu.expanding.land:443' },
        ogario: { play: false }, application: { teamPlayers: [] },
        LMEvents: { on: (n: string, f: (d?: unknown) => void) => { (listeners[n] = listeners[n] || []).push(f); } },
        document: { getElementById: () => null, documentElement: { dataset: {} } }
    };
    oCtx['window'] = oCtx;
    vm.createContext(oCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'ovh.js'), 'utf8'), oCtx);
    const oO = oCtx['LMOvh'] as { status(): { on: boolean } };
    const flush = () => { while (later.length) later.shift()!(); };
    const offAtLoad = oSocks.length === 0 && intervals === 0 && !oO.status().on;
    const hooked = !!(listeners['connectionReady'] && listeners['spawn'] && !listeners['settingsChange']);
    /* agar.io (an old saved ovhTeam: false does not matter): joins, deferred */
    Object.assign(oCtx['legendmod'] as object, { integrity: true, ws: 'wss://live-arena-elg.agar.io:443' });
    for (const f of listeners['connectionReady'] || []) f({});
    const deferred = oSocks.length === 0 && later.length === 1;
    flush();
    const joined = oSocks.length === 1 && oSocks[0]!.url.indexOf('wss://minimap.agarbot.ovh:2096/') === 0 && intervals === 1 && oO.status().on;
    Object.assign(oCtx['legendmod'] as object, { integrity: false, ws: 'wss://eu.expanding.land:443' });
    for (const f of listeners['connectionReady'] || []) f({});
    flush();
    const offAgar = oSocks[0]!.closed === 1 && cleared === 1 && !oO.status().on;
    for (const f of listeners['spawn'] || []) f({});
    flush();
    const staysOff = oSocks.length === 1 && intervals === 1;
    check('Agarbot.ovh always on: off agar.io -> no socket or timer; agar.io -> joins (deferred); leaving agar.io -> socket and timer end; an old saved ovhTeam changes nothing',
        offAtLoad && hooked && deferred && joined && offAgar && staysOff,
        JSON.stringify({ offAtLoad, hooked, deferred, joined, offAgar, staysOff, socks: oSocks.length, intervals, cleared }));
}

/* #264 DCE-08f: the real mini-scripts.js panel in a recording page. Leaderboard History's Start in a live game while
 * its boards' source (the Director, director.js, loaded after the boot) is not there: the start is refused and the
 * status says why (it stayed "ready", Start did nothing); once the Director is there the same Start records */
{
    class MEl {
        textContent = ''; className = ''; id = ''; type = ''; disabled = false; value = ''; selected = false; readOnly = false; rows = 0;
        style: Record<string, string> = {}; attrs: Record<string, string> = {}; kids: MEl[] = [];
        listeners: Record<string, Array<(e: unknown) => void>> = {};
        classList = { toggle() { }, add() { }, remove() { }, contains: () => false };
        get offsetWidth() { return 290; }
        setAttribute(k: string, v: string) { this.attrs[k] = String(v); }
        getAttribute(k: string) { return k in this.attrs ? this.attrs[k]! : null; }
        appendChild(c: MEl) { this.kids.push(c); return c; }
        addEventListener(t: string, f: (e: unknown) => void) { (this.listeners[t] = this.listeners[t] || []).push(f); }
        closest(sel: string) { return sel === '[data-lm-mini]' && this.getAttribute('data-lm-mini') !== null ? this : null; }
        contains() { return true; } blur() { } focus() { }
        getBoundingClientRect() { return { width: 0, height: 0, top: 0, bottom: 0, right: 0 }; } getClientRects() { return []; }
    }
    const all: MEl[] = [];
    const body = new MEl();
    const mdoc = {
        hidden: false, body, activeElement: null,
        documentElement: { classList: { toggle() { }, contains: () => false } },
        createElement: () => { const n = new MEl(); all.push(n); return n; },
        getElementById: () => null, querySelectorAll: () => [], addEventListener() { }, removeEventListener() { }
    };
    const ctxM: Record<string, unknown> = {
        LM: {}, document: mdoc, Element: MEl, HTMLElement: MEl, performance: { now: () => 0 }, innerWidth: 800, innerHeight: 600,
        setTimeout: () => 1, clearTimeout() { }, addEventListener() { }, removeEventListener() { },
        LMEvents: { api: { getContext: () => 'live' }, on() { }, off() { } }, _lmxT: (k: string) => k,
        defaultmapsettings: { showChat: true, streamMode: false }, lmSettingSet: () => true, toastr: { remove() { } }, $: () => ({ foggy() { return this; } }),
        lmUtil: testHelpers.realLmUtil() /* the real window.lmUtil (its lifecycle scopes), first on every page */
    };
    ctxM['window'] = ctxM;
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'ui', 'mini-scripts.js'), 'utf8'), vm.createContext(ctxM));
    const msUi = (ctxM['LM'] as { ui: { miniScripts: { select(v: string): boolean } } }).ui.miniScripts;
    msUi.select('history');
    const panel = body.kids[body.kids.length - 1]!;
    const find = (pred: (n: MEl) => boolean) => all.filter(pred).pop();
    const status = () => (find((n) => n.className === 'lm-mini-status') || new MEl()).textContent;
    const pressStart = () => {
        const b = find((n) => n.getAttribute('data-lm-mini') === 'h-start');
        (panel.listeners['click'] || []).forEach((f) => f({ target: b, detail: 0, preventDefault() { } }));
    };
    const ready = status();
    pressStart();
    const refused = { status: status(), startOn: !(find((n) => n.getAttribute('data-lm-mini') === 'h-start') || new MEl()).disabled };
    /* the Director came: its board recorder (LMDirector.boards) takes the subscription */
    ctxM['LMDirector'] = { boards: { subscribe: () => () => { } } };
    pressStart();
    const started = status();
    check('#264 DCE-08f: Leaderboard History Start refused while its source (the Director) is not loaded says so and stays pressable (it showed "ready" and did nothing); with the Director it records',
        ready === 'lmx.mini.state.idle' && refused.status === 'lmx.mini.hist.noSource' && refused.startOn && started === 'lmx.mini.state.waiting',
        JSON.stringify({ ready, refused, started }));
}

/* #253 RC-11 / #267: the shared window controller (LM.ui.windowControl, the real modal-chrome.js): the close key closes
 * only the window in front (the stack's escFor) and takes the press; a modal window takes the focus on open, keeps
 * Tab inside and gives the focus back on close; closed() removes its listener; plainEsc refuses Ctrl+Escape;
 * fieldsKeepEsc leaves Escape to a text field; LM.ui.pressable makes Enter / Space click a div (the gamepad window's
 * close and tabs, the profile arrows). Before, every window repeated its own close key test and none of this existed. */
{
    type Ev = { type: string; key: string; keyCode: number; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; target?: unknown; _lmEscTaken?: boolean; prevented?: boolean; stopped?: boolean; preventDefault(): void; stopPropagation(): void };
    const winL: Record<string, Array<(e: Ev) => void>> = {}, docL: Record<string, Array<(e: Ev) => void>> = {};
    const add = (m: typeof winL) => (t: string, f: (e: Ev) => void) => { (m[t] = m[t] || []).push(f); };
    const rem = (m: typeof winL) => (t: string, f: (e: Ev) => void) => { m[t] = (m[t] || []).filter((g) => g !== f); };
    let active: unknown = null;
    const mkEl = (id: string) => {
        const attrs: Record<string, string> = {}, l: Record<string, Array<(e: Ev) => void>> = {};
        const el = {
            id, isConnected: true, style: { display: '' }, tabIndex: -1, clicks: 0, tagName: 'DIV',
            setAttribute(k: string, v: string) { attrs[k] = v; }, getAttribute(k: string) { return attrs[k]; }, hasAttribute(k: string) { return k in attrs; },
            focus() { active = el; }, contains(o: unknown) { return o === el; }, querySelectorAll() { return []; }, getClientRects() { return [1]; },
            addEventListener: add(l), click() { el.clicks++; }, fire(e: Ev) { (l[e.type] || []).forEach((f) => f(e)); }, attrs
        };
        return el;
    };
    const front = mkEl('front'), back = mkEl('back'), opener = mkEl('opener');
    const ctx: Record<string, unknown> = {
        console, setInterval() { return 0; }, clearInterval() { },
        document: { get activeElement() { return active; }, body: {}, addEventListener: add(docL), removeEventListener: rem(docL) },
        addEventListener: add(winL), removeEventListener: rem(winL),
        LMWinStack: { closeKey: (e: Ev, plain?: boolean) => (e.key === 'Escape') && !(plain && e.ctrlKey), escFor: (el: unknown, e?: Ev) => { if (el !== front) return false; if (e) e._lmEscTaken = true; return true; } }
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'theme', 'modal-chrome.js'), 'utf8'), ctx);
    const ui = (ctx['LM'] as { ui: { windowControl?: (o: Record<string, unknown>) => { opened(): void; closed(): void; isCloseKey(e: Ev): boolean }; pressable?: (b: unknown, r?: string) => void } }).ui;
    const closes: string[] = [];
    const press = (k: string, extra?: Partial<Ev>): Ev => {
        const e: Ev = Object.assign({ type: 'keydown', key: k, keyCode: k === 'Escape' ? 27 : 9, preventDefault() { e.prevented = true; }, stopPropagation() { e.stopped = true; } }, extra || {});
        (winL['keydown'] || []).slice().forEach((f) => f(e));
        return e;
    };
    let ok = typeof ui.windowControl === 'function' && typeof ui.pressable === 'function';
    let info: Record<string, unknown> = {};
    if (ok) {
        active = opener;
        const cf = ui.windowControl!({ root: () => front, close: () => { closes.push('front'); front.style.display = 'none'; }, modal: true, plainEsc: true });
        const cb = ui.windowControl!({ root: () => back, close: () => closes.push('back') });
        cb.opened(); cf.opened();
        const focusedIn = active === front && front.attrs['tabindex'] === '-1' && (docL['keydown'] || []).length === 1;
        const ctrl = press('Escape', { ctrlKey: true });
        const e1 = press('Escape');
        const afterFirst = closes.join();
        cf.closed();
        const focusBack = active === opener && (docL['keydown'] || []).length === 0;
        const e2 = press('Escape');
        const field = ui.windowControl!({ root: () => front, close: () => closes.push('field'), fieldsKeepEsc: true, shown: () => true });
        const inField = field.isCloseKey({ type: 'keydown', key: 'Escape', keyCode: 27, target: { tagName: 'INPUT' }, preventDefault() { }, stopPropagation() { } });
        const listeners = (winL['keydown'] || []).length;
        const btn = mkEl('x');
        ui.pressable!(btn, 'tab'); ui.pressable!(btn, 'tab');
        btn.fire({ type: 'keydown', key: 'Enter', keyCode: 13, preventDefault() { }, stopPropagation() { } });
        btn.fire({ type: 'keydown', key: ' ', keyCode: 32, preventDefault() { }, stopPropagation() { } });
        btn.fire({ type: 'keydown', key: 'a', keyCode: 65, preventDefault() { }, stopPropagation() { } });
        info = { focusedIn, ctrl: !!ctrl.prevented, afterFirst, e1: [e1.prevented, e1.stopped, e1._lmEscTaken], focusBack, e2: !!e2.prevented, inField, listeners, clicks: btn.clicks, role: btn.attrs['role'], tab: btn.tabIndex, closes: closes.join() };
        ok = focusedIn && !ctrl.prevented && afterFirst === 'front' && !!e1.prevented && !!e1.stopped && focusBack && !e2.prevented && !inField &&
            listeners === 1 && btn.clicks === 2 && btn.attrs['role'] === 'tab' && btn.tabIndex === 0 && closes.join() === 'front';
    }
    check('#253 RC-11 window controller: the close key closes only the window in front and is taken (Ctrl+Escape not with plainEsc, a text field keeps it), a modal window takes the focus, keeps Tab and gives the focus back, closed() stops listening; pressable: Enter and Space click a div once bound',
        ok, JSON.stringify(info));
}

/* B13: AgarTool's chat table (LMAgartool.js tgarChatAdd, chatParse) with real code cut from the file: the full history
 * table (#messageTableComplete) was never trimmed, and a typed quote followed by ")" (&quot;) showed a wink emoticon */
{
    const at = fs.readFileSync(path.join(_root, 'LMexpress', 'addons', 'compatibility', 'LMAgartool.js'), 'utf8').replace(/\r\n/g, '\n');
    const from = at.indexOf('my.chatParse_imgRe = ');
    const to = at.indexOf('my.tgarMinimapUpdate = ');
    const eh = at.indexOf('function escapeHtml(');
    if (from < 0 || to < from || eh < 0) throw new Error('LMAgartool.js: chat code not found');
    const escSrc = fnFrom(at.slice(eh), 'function escapeHtml(');
    const rows: string[] = [];
    const jq = (sel: string): Record<string, unknown> => ({
        append: (h: string) => { if (sel === '#messageTableComplete') rows.push(h); },
        hasClass: () => false, addClass: () => ({}), fadeOut: () => ({}), remove: () => ({}),
        height: () => 0, perfectScrollbar: () => ({}), length: 0,
        ...(sel === '#messageTableComplete tr' ? { slice: (a: number, b: number) => ({ remove: () => { rows.splice(a, rows.length - a + b); } }) } : {})
    });
    const aObj: Record<string, unknown> = {
        console, String, RegExp, Object, Array, Math, setTimeout: () => 0,
        $: jq, stat: { chatColorCommand: '#f40', chatColorNorm: '#0f0' }, cfg: { chat_slim: true, chat_emoticon: true, chat_image: true, chat_video: true },
        document: { getElementById: () => null },
        my: {}
    };
    aObj['window'] = aObj;
    const actx = vm.createContext(aObj);
    vm.runInContext(escSrc + '\n' + at.slice(from, to), actx);
    const my = aObj['my'] as { tgarChatAdd(ev: unknown): void; chatParse(m: string): string };
    for (let i = 0; i < 260; i++) my.tgarChatAdd({ nick: 'n' + i, message: 'm' + i, isCommand: false });
    const quote = my.chatParse('say "hi") and ;) ok');
    check('B13 AgarTool chat: the full history table keeps the last 200 lines (260 sent); an escaped quote before ")" is no wink, a real ;) still is',
        rows.length === 200 && /n259/.test(rows[199]!) && /n60</.test(rows[0]!) && /&quot;hi&quot;\)/.test(quote) && (quote.match(/wink\.svg/g) || []).length === 1,
        JSON.stringify({ rows: rows.length, first: (rows[0] || '').slice(0, 80), quote }));
}

testHelpers.finishPromise(
    outgoingTranslation().then(incomingTranslation).then(bubbleTranslation).then(translatedTypedLine).then(scriptTranslatedLine).then(a06ChatAndClipboardGuards).then(subsystemBugAuditChecks).then(miniScriptsChecks),
    () => {
        console.log(failed ? failed + ' FAILED' : 'all ok');
        process.exit(failed ? 1 : 0);
    },
    'chatunnamed translation'
);
