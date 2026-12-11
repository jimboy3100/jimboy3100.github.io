/* Connection drops and replays (ogario/ogario.v4.js, ogario/ogario.v4.master.js):
 * 1. a server picked while a private-server auto-reconnect is pending (account-domain logout
 *    wait of 500 ms) is the one joined, not the old server;
 * 2. after agar.io reconnects give up, Play is enabled and reconnects; a dead main player on a
 *    working socket whose world stream stalled is not locked out of Play / Spectate (#117);
 * 3. private-server retries last about 2 minutes, and the network coming back ('online')
 *    reopens the server after the retries gave up;
 * 4. the late error/close of the replay URL socket does not wipe a playing replay;
 * 5. text typed into the Join box does not stop the live recording.
 * (#123: the server finder, ui/server-browser.js: its sort, favourites store and join binding, at the end.)
 * The real LM.connect, _finishConnect, onClose, closeConnection, the 'online' listener,
 * master.onDisconnect / onConnect / setNick, lmPlayBlockReason and the recording step of
 * _lmHandlePacket run with stubs and a fake clock.
 * node developers/tests/reconnect.js */
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import testHelpers = require('./lib/test-helpers');
import util = require('util');
import sourcePaths = require('./lib/source-paths');
import hostHelpers = require('./lib/host-helpers');
import differential = require('./lib/differential');
import inlineFixture = require('./lib/inline-fixture');
import sourceAst = require('./lib/source-ast');
import fakedom = require('./lib/fakedom');

const _lmReadSource = sourcePaths.readSource;
/* the protocol adapters (#80 A6, engine/core/protocols/): LM.onOpen / onMessage / _clearKeepalives call them
 * through window, and lmStateTable of lib-guard.js (STATE-2), the body of LM._lmConnTo; each stubbed
 * scope below runs them once, so its window has them */
const protocolAdapters = sourcePaths.readProtocolAdapters() + '\n' + sourcePaths.readStateTable();
/* the same on a plain window object (no scope): returns it */
const adaptersOn = <T extends object>(win: T): T => { (new Function('window', protocolAdapters) as (w: T) => void)(win); return win; };
const installAdapters = (scope: unknown): void => { (new Function('scope', 'with (scope) {' + protocolAdapters + '}') as (sc: unknown) => void)(scope); };
/* the engine's address helpers (stats/history-badges.js, loaded before ws-client.js and app-menu.js):
 * global for the code cut into new Function(), in the scope of the stubbed ones */
const HOST = hostHelpers.hostHelpers();
Object.assign(global, HOST);
const root = path.join(__dirname, '..', '..');
/* ws-client.js and its #80 C1 slices, in load order */
const wsClientSrc = (): string => ['ws-client', 'ws-receive', 'ws-lifecycle', 'ws-replay', 'ws-close', 'ws-actions', 'ws-spawn', 'ws-aim-auth', 'ws-codec', 'map-event', 'ws-packet-guard']
    .map((f) => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', f + '.js'), 'utf8')).join('\n');
const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const msrc = _lmReadSource('ogario/ogario.v4.master.js').replace(/\r\n/g, '\n');
/* their code by symbol name (lib/source-ast.ts) */
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
const masterAst = sourceAst.symbols(msrc, 'ogario.v4.master.js');
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : ' (' + String(info) + ')'));
    if (!c) fail++;
};
/* checks that wait for promises (the Garix fingerprint, a Senpa module load): the result waits for them */
const pending: Array<Promise<void>> = [];
const tick = (): Promise<void> => new Promise((r) => setImmediate(r));

/* ---- LM connection methods in a stubbed scope ---- */
const methods = [
    srcAst.members('LM/connect', 'onOpen'),
    srcAst.members('LM/onClose', 'replayfunctions'),
    /* connect() ends the map event of the server before with it */
    srcAst.members('_lmResetMapEvent'),
    srcAst.members('LM/closeConnection', 'isSocketOpen')
].join(',\n');
/* the body of the file-level window.addEventListener('online', ...) of ogario.v4.js */
const onlineBody = srcAst.body('networkBack');
function mkStub(): unknown {
    const f = function (): unknown { return p; };
    const p: unknown = new Proxy(f, { get: (_t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 1 : k === 'then' ? undefined : p, set: () => true, apply: () => p });
    return p;
}

interface WorldTimer { id: number; fn: () => void; at: number }
interface WorldSocket {
    url?: string;
    readyState?: number;
    OPEN?: number;
    _lmPractice?: boolean;
    onopen?: () => void;
    onclose?: (ev: { code: number }) => void;
    onerror?: (ev: Record<string, unknown>) => void;
    onmessage?: (ev: { data: ArrayBuffer }) => void;
    send?(): void;
    close(): void;
}
interface WorldLM {
    ws: string | null;
    socket: WorldSocket | null;
    serverType?: string;
    gameMode?: string;
    integrity?: boolean;
    connectionIntegrity?: boolean;
    connectionOpened?: boolean;
    protocolVersion?: number;
    clientVersion?: number;
    garixFingerprint?: string;
    isLegendWorld?: boolean;
    _connectSeq: number;
    _reconnTimer?: number | null;
    _reconnAttempts?: number;
    _reconnStartTime?: number;
    _reconnStabilityTimer?: number | null;
    _lmReconnWs?: string | null;
    _lmReconnGaveUpWs?: string | null;
    _lmConnState?: string;
    _lmConnWatchTimer?: number | null;
    _lmConnFxTimer?: number | null;
    _lmLoginTimer?: number | null;
    _lmAutoReconnect?: boolean;
    _lmClientOutdated?: number;
    _accountDomainSwitchTimer?: number | null;
    _resumeAccountDomainSwitchTarget?: unknown;
    _lmLastWorldUpdate?: number;
    battleRoyale?: {
        state: number; players: number; startTime: number; shrinkTime: number; timeLeft: number;
        x: number; y: number; radius: number; targetX: number; targetY: number; targetRadius: number;
        maxRadius: number; rank: Array<{ place: number; name: string }>; playerRank: number;
        joined: boolean; started: boolean; countdown: boolean;
    };
    connect(t: string): void;
    onOpen(): void;
    onMessage(ev: { data: ArrayBuffer }): void;
    onClose(t?: { code?: number; wasClean?: boolean }): void;
    closeConnection(): void;
    handleMessage?: () => void;
    flushCellsData(): void;
    _lmConnTo(n: string, why: string, from?: string): boolean;
    _lmConnIs(state: string): boolean;
    _lmReopenLost(): boolean;
    _generateGarixFingerprint?: () => Promise<void>;
    [k: string]: unknown;
}
interface WorldWin {
    agarioUID: string;
    expandingLandUID: string;
    logout: () => void;
    _lmReplayQuiet: boolean;
    master: Record<string, unknown> | undefined;
    core: { connect: (u: string) => void };
    legendmod?: WorldLM | undefined;
    LMEvents?: { _has: () => boolean; emit: () => void } | undefined;
    lmCounters?: { inc: (k: string) => void } | undefined;
    _lmConnLenient?: boolean;
    _senpaTid?: string;
    _SenpaModule?: { create?: (u: string, onOpen: () => void, onClose: (ev: { code: number; reason: string }) => void) => WorldSocket } | undefined;
    _senpaModuleLoad?: { then: (ok: () => void, bad: (e: Error) => void) => void } | Promise<void> | undefined;
    gameBots?: { protocolVersion?: number };
    customProtol?: number;
    customClient?: number;
    [k: string]: unknown;
}
interface WorldResult {
    now: number;
    timers: WorldTimer[];
    tid: number;
    sockets: WorldSocket[];
    logouts: number[];
    flushes: number[];
    warns: string[];
    run: (t: number) => void;
    LM: WorldLM;
    win: WorldWin;
    online: () => void;
    failAll: () => void;
}
function world(opts: { loggedIn?: boolean }): WorldResult {
    const stub = mkStub();
    const timers: WorldTimer[] = [];
    const sockets: WorldSocket[] = [];
    const logouts: number[] = [];
    const flushes: number[] = [];
    const warns: string[] = [];
    let LM!: WorldLM;
    const w: WorldResult = {
        now: 0, timers, tid: 0, sockets, logouts, flushes, warns,
        run: (t: number) => {
            for (;;) {
                timers.sort((x, y) => x.at - y.at);
                if (!timers.length || timers[0].at > t) break;
                const x = timers.shift()!;
                w.now = x.at;
                x.fn();
            }
            w.now = t;
        },
        LM: null as unknown as WorldLM,
        win: null as unknown as WorldWin,
        online: () => {},
        failAll: () => {}
    };
    const setTimeout_ = (fn: () => void, ms?: number): number => { const id = ++w.tid; timers.push({ id, fn, at: w.now + (ms || 0) }); return id; };
    const clearTimeout_ = (id: number): void => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); };
    class WS implements WorldSocket {
        static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
        url: string; readyState = 0;
        onclose?: (ev: { code: number }) => void;
        /* as the browser's: a URL whose scheme is not ws: or wss: (an address typed without one) throws */
        constructor(u: string) { if (!/^wss?:\/\//i.test(u)) throw new SyntaxError("The URL's scheme must be either 'ws' or 'wss'."); this.url = u; sockets.push(this); }
        send(): void { }
        close(): void { this.readyState = 3; }
    }
    const winRaw: WorldWin = {
        agarioUID: opts.loggedIn ? 'uid' : '', expandingLandUID: '', logout: () => { logouts.push(w.now); },
        _lmReplayQuiet: false, master: undefined, core: { connect: (u: string) => LM.connect(u) }
    };
    const win = new Proxy(winRaw as Record<string, unknown>, {
        get: (t, k) => (typeof k === 'string' && k in t ? t[k] : stub),
        set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; }
    }) as WorldWin;
    const base: Record<string, unknown> = {
        window: win, WebSocket: WS, setTimeout: setTimeout_, clearTimeout: clearTimeout_, setInterval: () => 0, clearInterval: () => { },
        console: { log() { }, warn(m: unknown) { warns.push(String(m)); }, error() { } }, Date: { now: () => w.now },
        Math: Object.assign(Object.create(Math) as object, { random: () => 0.5 }),
        Object, Array, String, Number, Boolean, JSON, parseInt, URL, URLSearchParams, Promise, undefined, Error,
        _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs
    };
    /* the real writers onClose / connect reset isLegendWorld and the game mode through (world-state.js
     * lmSetLegendWorld and lmSetGameMode, STATE-5 / STATE-7), over this window: a stub would hide a
     * reset that is lost */
    const setters: { window: unknown; lmSetLegendWorld?: unknown; lmSetGameMode?: unknown } = { window: win };
    vm.runInNewContext(sourcePaths.readWorldSetters(), setters);
    base.lmSetLegendWorld = setters.lmSetLegendWorld;
    base.lmSetGameMode = setters.lmSetGameMode;
    /* the live recording flag's one writer (ws-replay.js lmSetRecLive, STATE-14) over this window */
    base.lmSetRecLive = (on: boolean): void => { win._lmRecLive = !!on; };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    win.lmProtocolAdapters = undefined; /* own, not the stub of a missing key: the adapters make their own */
    installAdapters(scope);
    const noop = (): void => { };
    const makeMethods = new Function('scope', 'with (scope) { return ({' + methods + '}); }') as (sc: unknown) => Record<string, unknown>;
    LM = Object.assign(makeMethods(scope), {
        flushCellsData() { flushes.push(w.now); }, replayfunctions: noop, flushMegaFFAscore: noop,
        _lmResetFreezeDetector: noop, _lmNetDiagEnd: noop, createView: () => stub, sendMessage: () => true, onOpen: noop, onMessage: noop,
        onError(this: WorldLM) { this.flushCellsData(); }, mapEvent: {}, decayInfo: {}
    }) as unknown as WorldLM;
    base.LM = LM;
    w.LM = LM;
    w.win = win;
    /* the main connection is window.legendmod, whose game mode lmSetGameMode writes */
    win.legendmod = LM;
    const makeOnline = new Function('scope', 'with (scope) { return function () {' + onlineBody + '}; }') as (sc: unknown) => () => void;
    w.online = makeOnline(scope);
    /* every socket opened from now on fails at once (network away) */
    w.failAll = (): void => {
        for (let i = 0; i < 30 && LM._reconnTimer; i++) {
            const t = timers.find((x) => x.id === LM._reconnTimer);
            if (t) w.run(t.at);
            if (LM.socket && LM.socket.readyState === 0) { LM.socket.readyState = 3; LM.socket.onclose!({ code: 1006 }); }
        }
    };
    return w;
}
const EL = 'wss://ffa.legendmod.ml:8080', AG = 'wss://live-arena-abcde.agar.io:443';

/* 1. agar.io picked during the logout wait while the old server's retry is pending */
(() => {
    const w = world({ loggedIn: true });
    w.LM.connect(EL); w.run(600);
    const s = w.LM.socket!; s.readyState = 1;
    w.now = 10000; s.readyState = 3; s.onclose!({ code: 1006 });
    const isPending = !!w.LM._reconnTimer;
    w.run(10600); w.LM.connect(AG);
    w.run(13000);
    const after = w.sockets.slice(1).map((x) => x.url);
    check('server picked during the logout wait: only it is opened, the old server\'s retry is dropped', isPending && after.length === 1 && after[0] === AG && w.LM.ws === AG, JSON.stringify(after));
    w.online();
    check("'online' afterwards opens nothing", w.sockets.length === 2);
})();

/* 3. private server: retries last about 2 minutes; 'online' after the give-up reopens it */
(() => {
    const w = world({ loggedIn: false });
    w.LM.connect(EL); w.LM.socket!.readyState = 1;
    w.now = 10000; w.LM.socket!.readyState = 3; w.LM.socket!.onclose!({ code: 1006 });
    w.failAll();
    const gaveUpAfter = (w.now - 10000) / 1000;
    check('retries go on for about 2 minutes (gave up after ' + gaveUpAfter + ' s, ' + (w.sockets.length - 1) + ' tries)', gaveUpAfter >= 100 && !w.LM._reconnTimer, gaveUpAfter);
    w.now += 40000; const n = w.sockets.length; w.online();
    check("'online' after the give-up reopens the server once", w.sockets.length === n + 1 && w.LM.ws === EL && w.sockets[n].url === EL);
    w.online();
    check("a second 'online' while that socket connects opens nothing", w.sockets.length === n + 1);
    /* a give-up, then the player joins another server: 'online' leaves it alone */
    w.LM.socket!.readyState = 3; w.LM.socket!.onclose!({ code: 1006 }); w.failAll();
    w.LM.connect('wss://imsolo.pro:2102/'); w.LM.socket!.readyState = 3;
    const m = w.sockets.length; w.online();
    check("'online' never reopens a server the player has left", w.sockets.length === m);
})();

/* 3b. Play after the private server's retries gave up (state gave-up, toast "Press Play to reconnect"):
 * the play gate lets it through and Play / Spectate (the real master.setNick / spectate and
 * _lmPlayReconnect) reopen that server once through the reopen of 'online' (LM._lmReopenLost), not
 * master's agar.io reconnect; nothing for a server the player has left */
(() => {
    const w = world({ loggedIn: false }), L = w.LM;
    const pbr = (new Function('window', srcAst.members('lmPlayBlockReason') + '\nreturn lmPlayBlockReason;') as (win: unknown) => (lm: WorldLM, a: number, m: unknown) => string)({ LMPractice: null });
    const play = masterAst.members('_lmPlayReconnect', 'spectate') + ',\n' + masterAst.members('spectate');
    interface MasterPlayObj {
        login(): void;
        reconnect(): void;
        setNick(): void;
        spectate(): void;
        _lmFindGaveUp: boolean;
    }
    const master = (new Function('self', '$', 'fancyCount2', 'return ({' + play + '});') as (s: unknown, jq: unknown, fc: (s: string) => number) => MasterPlayObj)(
        { core: { sendNick() { }, sendSpectate() { } }, legendmod: L }, () => ({ val: () => 'me' }), (s) => s.length
    );
    let mReconnects = 0;
    master.login = () => { }; master.reconnect = () => { mReconnects++; }; master._lmFindGaveUp = false;
    L.connect(EL); L.socket!.readyState = 1;
    w.flushes.length = 0; w.now = 10000; L.socket!.readyState = 3; L.socket!.onclose!({ code: 1006 });
    /* the drop flushed the connection (flushCellsData > flushSpecsData closes every multibox unit and
     * Full Map tile): no unit is left on the old connection for the reopen */
    const flushed = w.flushes.length > 0;
    w.failAll();
    check("gave-up: Play is not blocked ('closed' kept it off for good)", L._lmConnState === 'gave-up' && pbr(L, 0, master) === '', L._lmConnState + ' / ' + JSON.stringify(pbr(L, 0, master)));
    const n = w.sockets.length; master.setNick();
    check('Play after the give-up reopens the server once, not master\'s agar.io reconnect (the drop flushed the units)',
        flushed && w.sockets.length === n + 1 && w.sockets[n].url === EL && L.ws === EL && L._lmConnState === 'connecting' && !mReconnects, (w.sockets.length - n) + ' / ' + L._lmConnState + ' / ' + mReconnects);
    master.setNick(); master.spectate();
    check('    ... Play and Spectate while it connects open nothing (gate: connecting)', w.sockets.length === n + 1 && pbr(L, 0, master) === 'connecting');
    /* that fails too: a new retry round that gives up again; Spectate reopens it as well */
    L.socket!.readyState = 3; L.socket!.onclose!({ code: 1006 }); w.failAll();
    const k = w.sockets.length; master.spectate();
    check('    ... the next give-up: Spectate reopens it too', L._lmConnState === 'connecting' && w.sockets.length === k + 1 && w.sockets[k].url === EL, L._lmConnState);
    L.socket!.readyState = 3; L.socket!.onclose!({ code: 1006 }); w.failAll();
    L.connect('wss://imsolo.pro:2102/'); L.socket!.readyState = 3;
    const j = w.sockets.length; master.setNick();
    check('    ... Play never reopens a server the player has left', w.sockets.length === j && !mReconnects);
})();

/* 4. replay URL: its socket's late error/close does not flush the replayed world */
(() => {
    const w = world({ loggedIn: false });
    w.LM.connect('wss://imsolo.pro.replay:2000');
    const s = w.LM.socket!;
    w.flushes.length = 0;
    w.now = 700; s.readyState = 3; s.onerror!({}); s.onclose!({ code: 1006 });
    check('replay socket failing after playback started: no flush, no reconnect', w.flushes.length === 0 && !w.LM._reconnTimer, JSON.stringify(w.flushes));
    w.LM.connect(EL); const e = w.LM.socket!; w.flushes.length = 0; e.readyState = 3; e.onerror!({}); e.onclose!({ code: 1006 });
    check('a real server failing still flushes and retries', w.flushes.length === 2 && !!w.LM._reconnTimer);
})();

/* 4b. Expanding Land through another host name: the beacon's serverType makes it reconnect; the
 * beacon's game mode does not outlive the connection */
(() => {
    const w = world({ loggedIn: false }), PX = 'wss://el-proxy.example.net:443';
    w.LM.connect(PX); const s = w.LM.socket!; s.readyState = 1;
    w.LM.serverType = 'expandingland'; w.LM.gameMode = ':teams'; Object.assign(w.LM, { isLegendWorld: true });
    w.now = 5000; s.readyState = 3; s.onclose!({ code: 1006 });
    check('proxied Expanding Land (beacon seen): auto-reconnect is armed', !!w.LM._reconnTimer);
    check('    ... the closed connection is no Expanding Land world any more (onClose: lmSetLegendWorld)', w.LM.isLegendWorld === false, String(w.LM.isLegendWorld));
    w.LM.connect('wss://some-other.example.org:443');
    check('the Expanding Land game mode is reset on the next connect', w.LM.gameMode !== ':teams', w.LM.gameMode);
    w.LM.serverType = 'private'; const t = w.LM.socket!; t.readyState = 3; t.onclose!({ code: 1006 });
    check('an unknown private host (no beacon) still does not auto-reconnect', !w.LM._reconnTimer);
    /* Garix (garix.io, no integrity: master does not retry it): a drop is retried like the other
     * known private servers (it stayed idle with no retry, no toast and Play off) */
    const g = world({ loggedIn: false }), GX = 'wss://eu.garix.io:443';
    g.LM.connect(EL); const gs = g.LM.socket!; gs.readyState = 1;
    g.LM.ws = GX; g.LM.serverType = 'garix'; g.LM.integrity = false;
    g.now = 5000; gs.readyState = 3; gs.onclose!({ code: 1006 });
    check('Garix: a drop arms the auto-reconnect to the same server (reconnect-wait)', !!g.LM._reconnTimer && g.LM._lmReconnWs === GX && g.LM._lmConnState === 'reconnect-wait', g.LM._lmConnState);
    /* the real Garix connect path: connect(garix.io) waits for the fingerprint, then opens the socket
     * whose callbacks reach app; a drop of that socket is retried, and the retry goes through it again */
    const x = world({ loggedIn: false }), XL = x.LM;
    let prints = 0;
    XL._generateGarixFingerprint = async function () { prints++; XL.garixFingerprint = 'fp'; };
    pending.push((async () => {
        XL.connect(GX);
        const before = x.sockets.length, typed = XL.serverType;
        await tick();
        const xs = XL.socket!, opened = x.sockets.length === before + 1 && xs === x.sockets[before] && xs.url === GX;
        xs.readyState = 1; xs.onopen!();
        x.now = 5000; xs.readyState = 3; xs.onclose!({ code: 1006 });
        check('Garix through its own connect path (fingerprint, then the socket): a drop arms the auto-reconnect (reconnect-wait)',
            typed === 'garix' && prints === 1 && opened && !!XL._reconnTimer && XL._lmReconnWs === GX && XL._lmConnState === 'reconnect-wait',
            [typed, prints, opened, !!XL._reconnTimer, XL._lmReconnWs, XL._lmConnState].join(' / '));
        const n = x.sockets.length, tm = x.timers.find((y) => y.id === XL._reconnTimer);
        if (tm) x.run(tm.at);
        await tick();
        check('    ... the retry reopens Garix through the same path (fingerprint again, one new socket to the same server)',
            prints === 2 && x.sockets.length === n + 1 && x.sockets[n].url === GX && XL.socket === x.sockets[n] && XL.serverType === 'garix',
            [prints, x.sockets.length - n, XL.serverType].join(' / '));
    })());
})();

/* 4b2. A script's LMEvents 'disconnect' handler connects to another private server inside onClose:
 * the private retry is not armed for the closed one, and no later retry reopens either server (the
 * closed server and _connectSeq are read before the event, not after the handler's connect) */
(() => {
    const w = world({ loggedIn: false }), L = w.LM, PICK = 'wss://picked.legendmod.ml:8080';
    w.win.legendmod = L; /* LMEvents disconnect is the main connection's */
    L.connect(EL); const s = L.socket!; s.readyState = 1;
    w.win.LMEvents = { _has: () => true, emit: () => { w.win.LMEvents = undefined; L.connect(PICK); } };
    w.now = 10000; s.readyState = 3; s.onclose!({ code: 1006 });
    const opened = w.sockets.length;
    check("'disconnect' handler connects elsewhere inside onClose: no retry is armed", !L._reconnTimer && L.ws === PICK && w.sockets[opened - 1].url === PICK);
    w.sockets[opened - 1].readyState = 1; /* the picked server opened (else its 10 s connect timeout retries it) */
    w.run(200000);
    check('...and no retry opens a socket later (the handler\'s connection is left alone)', w.sockets.length === opened && L.ws === PICK, JSON.stringify(w.sockets.slice(opened).map((x) => x.url)));
})();

/* 4b3. A connection the server closed is no longer recorded (lmSetRecLive false, as closeConnection
 * does): Replay Studio showed it live and kept a save of it unsaved; a connect made inside onClose's
 * 'disconnect' handler records its own connection (its replayfunctions runs after the clear) */
(() => {
    const w = world({ loggedIn: false }), L = w.LM;
    w.win.legendmod = L;
    L.replayfunctions = (): void => { w.win._lmRecLive = true; };
    L.connect(EL); const s = L.socket!; s.readyState = 1;
    const recording = w.win._lmRecLive === true;
    w.now = 10000; s.readyState = 3; s.onclose!({ code: 1006 });
    const closed = w.win._lmRecLive;
    const x = world({ loggedIn: false }), X = x.LM;
    x.win.legendmod = X;
    X.replayfunctions = (): void => { x.win._lmRecLive = true; };
    X.connect(EL); const xs = X.socket!; xs.readyState = 1;
    x.win.LMEvents = { _has: () => true, emit: () => { x.win.LMEvents = undefined; X.connect('wss://picked.legendmod.ml:8080'); } };
    x.now = 10000; xs.readyState = 3; xs.onclose!({ code: 1006 });
    check('a connection the server closed is no longer recorded; a connect inside its disconnect handler records its own (' + [recording, closed, x.win._lmRecLive].join() + ')',
        recording && closed === false && x.win._lmRecLive === true && X.ws === 'wss://picked.legendmod.ml:8080');
})();

/* 4c. Connection state (ws-client _lmConnTable): the real connect, _finishConnect, onOpen, onMessage
 * and onClose walk connect > open > close > retries > give-up and a replay with no illegal step;
 * an illegal step is counted and still applied */
(() => {
    const w = world({ loggedIn: false }), L = w.LM, counts: Record<string, number> = {}, seq: string[] = [];
    w.win.lmCounters = { inc: (k) => { counts[k] = (counts[k] || 0) + 1; } };
    /* the real onOpen and onMessage (handleMessage, the packet switch, is not part of this) */
    const stub = mkStub(), noop = (): void => { };
    const base: Record<string, unknown> = { window: w.win, LM: L, console: { log: noop, warn: noop, error: noop }, Date: { now: () => w.now }, setTimeout: () => 0, clearTimeout: noop,
        setInterval: () => 0, clearInterval: noop, Object, Array, String, Number, Boolean, JSON, Math, DataView, undefined };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    const real = (new Function('scope', 'with (scope) { return ({' + srcAst.members('LM/onOpen', 'onError') + '}); }') as (sc: unknown) => { onOpen(): void; onMessage(e: { data: ArrayBuffer }): void })(scope);
    Object.assign(L, { onOpen: real.onOpen, onMessage: real.onMessage, handleMessage: noop, _lmNetDiagStart: noop });
    /* 115 P07: the real onMessage gives the main socket's receipt and cb to the role timing around the
     * family's reading (a reading that throws is still reported, and throws); off, nothing */
    const pnet = (): string => {
        const calls: string[] = [], ad = w.win.lmProtocolAdapterFor, sk = L.socket!;
        const prof = { netOn: true, net: { receive: (c: unknown) => { calls.push(c === L ? 'rx' : 'rx?'); return 7; }, packet: (c: unknown, t0: number, v: { byteLength?: number } | null) => { calls.push('pk' + (c === L ? '' : '?') + ':' + t0 + ':' + (v ? v.byteLength : -1)); } } };
        w.win.clientProfiler = prof;
        sk.onmessage!({ data: new ArrayBuffer(5) });
        w.win.lmProtocolAdapterFor = () => ({ onMessage: () => { calls.push('read'); throw new Error('read'); } });
        try { sk.onmessage!({ data: new ArrayBuffer(6) }); calls.push('no throw'); } catch (_e) { calls.push('threw'); }
        w.win.lmProtocolAdapterFor = ad; prof.netOn = false;
        sk.onmessage!({ data: new ArrayBuffer(3) });
        w.win.clientProfiler = undefined;
        return calls.join();
    };
    const to = L._lmConnTo;
    L._lmConnTo = function (this: WorldLM, n: string, why: string, from?: string): boolean { const r = to.call(this, n, why, from); if (r) seq.push(n); return r; };
    L.connect(EL); const s = L.socket!;
    /* step 4: _lmConnIs('live') next to an open socket says what connectionOpened said */
    const liveSame = (): boolean => { const so = !!L.socket && L.socket.readyState === 1; return (so && !!L.connectionOpened) === (so && L._lmConnIs('live')); };
    s.readyState = 1; s.onopen!();
    const opened = L._lmConnState, live1 = liveSame() && L._lmConnIs('live');
    s.onmessage!({ data: new ArrayBuffer(4) });
    check("state: after the real onOpen and the first packet, _lmConnIs('live') equals connectionOpened with the socket open", live1 && liveSame() && L._lmConnIs('live'));
    const pn = pnet();
    check('115 P07: the real onMessage reports receipt then cb (bytes) to the role timing, also when the reading throws (which still throws); off, nothing (' + pn + ')', pn === 'rx,pk:7:5,rx,read,pk:7:6,threw');
    w.now = 10000; s.readyState = 3; s.onclose!({ code: 1006 });
    w.failAll();
    const head = seq.slice(0, 5).join(), tail = seq.slice(-3).join(), mid = seq.slice(5, -3).join();
    check('state: connect > handshaking (onOpen) > open (first packet) > closing > reconnect-wait',
        opened === 'handshaking' && head === 'connecting,handshaking,open,closing,reconnect-wait', seq.join());
    check('state: each retry is connecting > closing > reconnect-wait, the last one ends in gave-up',
        tail === 'connecting,closing,gave-up' && /^(connecting,closing,reconnect-wait,?)*$/.test(mid) && L._lmConnState === 'gave-up' && !L._reconnTimer, seq.join());
    seq.length = 0;
    L.connect('wss://imsolo.pro.replay:2000');
    const rs = L.socket!; rs.readyState = 3; rs.onerror!({}); rs.onclose!({ code: 1006 });
    const inReplay = L._lmConnState;
    L.connect('wss://unknown-host.example.org:443');
    check('state: a replay is connecting > replay, its failing socket leaves it there, the next connect leaves it',
        inReplay === 'replay' && seq.join() === 'connecting,replay,connecting', seq.join());
    /* the server rejected the client version on this connection (opcode 128), no reconnect path */
    L._lmClientOutdated = L._connectSeq; const u = L.socket!; u.readyState = 3; u.onclose!({ code: 1000 });
    check('state: a close after opcode 128 of this connection is outdated', L._lmConnState === 'outdated', L._lmConnState);
    check('state: no illegal transition in all of the above', !counts.illegalConnTransitions, JSON.stringify(counts));
    L.connect(EL);
    w.warns.length = 0;
    const refused = L._lmConnTo('open', 'server data');
    check('state: an illegal step (connecting > open) is refused, counted once and warned', refused === false && counts.illegalConnTransitions === 1 && L._lmConnState === 'connecting' &&
        w.warns.length === 1 && /connecting > open .*refused/.test(w.warns[0]), w.warns.join(' | '));
    L._lmConnTo('open', 'server data');
    check('state: the same illegal pair again is refused and counted, not warned again', L._lmConnState === 'connecting' && counts.illegalConnTransitions === 2 && w.warns.length === 1);
    check('state: a master give-up only applies in reconnect-wait', L._lmConnTo('gave-up', 'master gave up', 'reconnect-wait') === false && L._lmConnState === 'connecting');
    check('state: a known pair with another event is illegal too', L._lmConnTo('reconnect-wait', 'master gave up') === false && counts.illegalConnTransitions === 3 && L._lmConnState === 'connecting');
    /* the escape: window._lmConnLenient = true counts and applies, as before enforcement */
    w.win._lmConnLenient = true;
    const applied = L._lmConnTo('open', 'server data');
    check('state: escape window._lmConnLenient: an illegal step is counted and applied', applied === true && counts.illegalConnTransitions === 4 && L._lmConnState === 'open');
    w.win._lmConnLenient = false;
    check('state: escape off again: refused', L._lmConnTo('replay', 'replay url') === false && L._lmConnState === 'open' && counts.illegalConnTransitions === 5);
    /* a script's 'disconnect' handler (LMEvents, emitted inside onClose) connects elsewhere: the new
     * connect owns the connection, onClose arms no retry for it and makes no state step after it */
    w.win.LMEvents = { _has: () => true, emit: () => L.connect('wss://picked.legendmod.ml:8080') };
    w.win.legendmod = L; /* LMEvents disconnect is the main connection's */
    L.connect(EL); const ev = L.socket!; ev.readyState = 1; L._lmConnTo('handshaking', 'socket open'); L._lmConnTo('open', 'server data');
    w.now = 60000; ev.readyState = 3; ev.onclose!({ code: 1006 });
    check('state: a connect inside onClose keeps connecting (onClose tries no retry step after it)', L._lmConnState === 'connecting' && L.ws === 'wss://picked.legendmod.ml:8080' && counts.illegalConnTransitions === 5 && !L._reconnTimer, L._lmConnState + ' ' + L.ws + ' ' + counts.illegalConnTransitions);
    w.win.LMEvents = undefined; w.win.legendmod = undefined;
})();

/* 4d. Connection state, the other flows: every _lmConnTo call in LMexpress/ names a row of
 * _lmConnTable and every row has a caller; a server switch while open, core.disconnect (open,
 * reconnect-wait), Practice (start from open and from reconnect-wait, its end, a connect replacing
 * it), the delt.io connect timeout, master's recovery and give-up at the end of onClose, a late
 * master give-up, a connect master makes inside onClose, and a replay all walk the table with no
 * illegal step */
(() => {
    const table = srcAst.symbol('_lmConnTable');
    const rows = [...table.matchAll(/\['([^']+)', '([^']+)', '([^']+)'\]/g)].map((m) => ({ from: m[1], why: m[2], to: m[3] }));
    const calls: Array<{ to: string; why: string; at: string }> = [];
    (function walk(d: string): void {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) { if (!/^(vendor|extension)$/.test(e.name)) walk(p); continue; }
            if (!/\.js$/.test(e.name) || /\.min\.js$|ogario\.v4\.js$/.test(e.name)) continue;
            const s = fs.readFileSync(p, 'utf8');
            for (const m of s.matchAll(/_lmConnTo\('([^']+)', '([^']+)'/g)) calls.push({ to: m[1], why: m[2], at: path.relative(root, p).replace(/\\/g, '/') });
        }
    })(path.join(root, 'LMexpress'));
    const unknown = calls.filter((c) => !rows.some((r) => r.to === c.to && r.why === c.why));
    const unused = rows.filter((r) => !calls.some((c) => c.to === r.to && c.why === r.why));
    check('state: every _lmConnTo call names a row of _lmConnTable (' + calls.length + ' calls, ' + rows.length + ' rows)', calls.length >= 15 && rows.length >= 17 && !unknown.length, JSON.stringify(unknown));
    check('state: every row of _lmConnTable has a caller', !unused.length, JSON.stringify(unused));

    const w = world({ loggedIn: false }), L = w.LM, counts: Record<string, number> = {}, seq: string[] = [];
    w.win.lmCounters = { inc: (k) => { counts[k] = (counts[k] || 0) + 1; } };
    const to = L._lmConnTo;
    L._lmConnTo = function (this: WorldLM, n: string, why: string, from?: string): boolean { const r = to.call(this, n, why, from); if (r) seq.push(n); return r; };
    /* step 4: after every action, with the socket open, _lmConnIs('live') says what connectionOpened says */
    const diff: string[] = [], probe = (at: string): void => { const so = !!L.socket && L.socket.readyState === 1; if ((so && !!L.connectionOpened) !== (so && L._lmConnIs('live'))) diff.push(at + ' ' + L._lmConnState + '/' + L.connectionOpened); };
    /* onOpen: handshaking, then connectionOpened (the handshake sent) */
    const open = (u: string): WorldSocket => { L.connect(u); probe('connect'); const s = L.socket!; s.readyState = 1; L._lmConnTo('handshaking', 'socket open'); L.connectionOpened = true; probe('open'); L._lmConnTo('open', 'server data'); probe('data'); return s; };
    const drop = (s: WorldSocket, code?: number): void => { s.readyState = 3; s.onclose!({ code: code || 1006 }); probe('close'); };
    /* the calls of core.disconnect (core-init.js) and of Practice's start / teardown (practice.js) */
    const disconnect = (): void => { L._connectSeq++; L.closeConnection(); L._lmConnTo('idle', 'disconnect'); probe('disconnect'); };
    const practiceStart = (): void => { L.closeConnection(); L.socket = { readyState: 1, OPEN: 1, _lmPractice: true, close() { } }; L.connectionOpened = true; L._lmConnTo('practice', 'practice start'); probe('practice'); };
    const practiceEnd = (): void => { L.socket = null; L.ws = null; L.connectionOpened = false; L._lmConnTo('idle', 'practice end'); probe('practice end'); };

    open(EL); open('wss://other.legendmod.ml:8080');
    check('state: a server switch while open is open > connecting', seq.join() === 'connecting,handshaking,open,connecting,handshaking,open', seq.join());
    seq.length = 0; disconnect();
    const s1 = open(EL); w.now = 20000; drop(s1); disconnect();
    check('state: core.disconnect from open and from reconnect-wait is idle', seq.join() === 'idle,connecting,handshaking,open,closing,reconnect-wait,idle' && L._lmConnState === 'idle', seq.join());
    seq.length = 0;
    open(EL); practiceStart(); practiceEnd();
    const s2 = open(EL); w.now = 40000; drop(s2); practiceStart(); L.connect(EL);
    check('state: Practice from open and from reconnect-wait, its end, a connect replacing it',
        seq.join() === 'connecting,handshaking,open,practice,idle,connecting,handshaking,open,closing,reconnect-wait,practice,connecting', seq.join());
    /* delt.io: its 8 s connect timeout calls onClose while still connecting */
    disconnect(); seq.length = 0; w.timers.length = 0;
    L.connect('wss://eu.delt.io:443');
    const dt = w.timers.find((x) => x.at - w.now === 8000);
    if (dt) w.run(dt.at);
    check('state: the delt.io connect timeout is connecting > closing > reconnect-wait', !!dt && seq.join() === 'connecting,closing,reconnect-wait', seq.join());
    disconnect();
    /* agar.io (master's reconnect): recovery, give-up and a connect made inside onClose */
    const m: {
        connectionGeneration: number;
        _unexpectedFails: number;
        _lmRealmTimer: unknown;
        _lmFindGaveUp: boolean;
        mode: string;
        onDisconnect(): void;
    } = {
        connectionGeneration: 1, _unexpectedFails: 0, _lmRealmTimer: null, _lmFindGaveUp: false, mode: 'recovery',
        onDisconnect() {
            if (this.mode === 'recovery') this._unexpectedFails++;
            else if (this.mode === 'give-up') this._lmFindGaveUp = true;
            else if (this.mode === 'reconnect') L.connect(AG);
        }
    };
    w.win.master = m;
    seq.length = 0;
    const a1 = open(AG); drop(a1);
    const recovered = L._lmConnState;
    const late = L._lmConnTo('gave-up', 'master gave up', 'reconnect-wait');
    check('state: master recovery in onClose is reconnect-wait, its late give-up gave-up', recovered === 'reconnect-wait' && late && L._lmConnState === 'gave-up', recovered + ' / ' + seq.join());
    m.mode = 'give-up'; m._lmFindGaveUp = false;
    const a2 = open(AG); drop(a2);
    check('state: master giving up in onClose is closing > gave-up', L._lmConnState === 'gave-up' && seq.slice(-2).join() === 'closing,gave-up', seq.join());
    check('state: a master give-up outside reconnect-wait is ignored (not illegal)', L._lmConnTo('gave-up', 'master gave up', 'reconnect-wait') === false);
    m.mode = 'reconnect'; m._lmFindGaveUp = false;
    const a3 = open(AG); seq.length = 0; drop(a3);
    check('state: a connect master makes inside onClose wins (closing > connecting, onClose ends without a step)', seq.join() === 'closing,connecting' && L._lmConnState === 'connecting', seq.join());
    m.mode = 'none'; w.win.master = undefined;
    seq.length = 0; L.connect('wss://imsolo.pro.replay:2000'); practiceStart(); practiceEnd(); L.connect('wss://imsolo.pro.replay:2000'); disconnect();
    check('state: a replay, Practice over it, a disconnect over it', seq.join() === 'connecting,replay,practice,idle,connecting,replay,idle', seq.join());
    check('state: no illegal transition in any of these flows', !counts.illegalConnTransitions, JSON.stringify(counts));
    check("state: _lmConnIs('live') next to an open socket equals connectionOpened in all of these flows", !diff.length, diff.join(' | '));
    const kinds = ['idle', 'connecting', 'replay', 'handshaking', 'open', 'closing', 'reconnect-wait', 'gave-up', 'outdated', 'practice'].filter((st) => { L._lmConnState = st; return L._lmConnIs('live'); });
    check("state: _lmConnIs('live') is handshaking, open and practice only", kinds.join() === 'handshaking,open,practice', kinds.join());
})();

/* 4e. Connection watchdog (_lmConnWatch) with the real connect, _finishConnect, onOpen, onMessage and onClose:
 * a socket of any server still connecting after 10 s, and an open one with no server data for 15 s, close
 * through onClose (connecting / handshaking > closing > reconnect-wait, no illegal step); the first data ends
 * it; a replay and Practice arm none (a black-holed server waited for the OS TCP timeout, or for ever) */
pending.push((async () => {
    const w = world({ loggedIn: false }), L = w.LM, counts: Record<string, number> = {}, seq: string[] = [];
    w.win.lmCounters = { inc: (k) => { counts[k] = (counts[k] || 0) + 1; } };
    const stub = mkStub(), noop = (): void => { };
    const base: Record<string, unknown> = { window: w.win, LM: L, console: { log: noop, warn: noop, error: noop }, Date: { now: () => w.now }, setTimeout: () => 0,
        clearTimeout: (id: number) => { const i = w.timers.findIndex((x) => x.id === id); if (i >= 0) w.timers.splice(i, 1); },
        setInterval: () => 0, clearInterval: noop, Object, Array, String, Number, Boolean, JSON, Math, DataView, undefined };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    const real = (new Function('scope', 'with (scope) { return ({' + srcAst.members('LM/onOpen', 'onError') + '}); }') as (sc: unknown) => { onOpen(): void; onMessage(e: { data: ArrayBuffer }): void })(scope);
    Object.assign(L, { onOpen: real.onOpen, onMessage: real.onMessage, handleMessage: noop, _lmNetDiagStart: noop });
    const to = L._lmConnTo;
    L._lmConnTo = function (this: WorldLM, n: string, why: string, from?: string): boolean { const r = to.call(this, n, why, from); if (r) seq.push(n); return r; };
    const reset = (): void => { L._connectSeq++; L.closeConnection(); L._lmConnTo('idle', 'disconnect'); w.timers.length = 0; seq.length = 0; };
    const after = (ms: number): void => w.run(w.now + ms);
    /* the real play gate (mb-camera-hud.js): Play waits while the closed socket is kept */
    const playGate = (new Function('window', srcAst.members('lmPlayBlockReason') + '\nreturn lmPlayBlockReason;') as (win: unknown) => (lm: WorldLM, a: number, m: unknown) => string)({ LMPractice: null });

    L.connect(EL); const s0 = L.socket!; after(9999); const early = seq.join(); after(1);
    check('watchdog: a private server still connecting after 10 s: connecting > closing > reconnect-wait (not at 9.999 s)',
        early === 'connecting' && seq.join() === 'connecting,closing,reconnect-wait', early + ' / ' + seq.join());
    check("watchdog: the closed socket stays LM.socket during the retry wait, as after any close (Play waits: 'closed')",
        L.socket === s0 && !!s0 && s0.readyState !== 1 && playGate(L, 0, null) === 'closed', (L.socket === s0) + ' / ' + JSON.stringify(playGate(L, 0, null)));
    /* every retry black-holed too: the 2-minute cap gives up; Play is enabled again (Play reopens, 3b) */
    after(600000);
    check("watchdog: retries black-holed until the give-up (gave-up): Play is not blocked any more",
        L._lmConnState === 'gave-up' && !L._reconnTimer && playGate(L, 0, null) === '', L._lmConnState + ' / ' + JSON.stringify(playGate(L, 0, null)));
    reset();
    L.connect(EL); let s = L.socket!; s.readyState = 1; s.onopen!(); after(14999); const opened = seq.join(); after(1);
    check('watchdog: open with no server data for 15 s: handshaking > closing > reconnect-wait (not at 14.999 s)',
        opened === 'connecting,handshaking' && seq.join() === 'connecting,handshaking,closing,reconnect-wait', opened + ' / ' + seq.join());
    reset();
    L.connect(EL); s = L.socket!; s.readyState = 1; s.onopen!(); after(3000); s.onmessage!({ data: new ArrayBuffer(4) });
    const cleared = L._lmConnWatchTimer === null; after(120000);
    check('watchdog: the first server data ends it (open, nothing closed 2 minutes later)', cleared && L._lmConnState === 'open' && seq.join() === 'connecting,handshaking,open', seq.join());
    reset();
    L.connect('wss://imsolo.pro.replay:2000');
    const replayArmed = !!L._lmConnWatchTimer; after(120000);
    check('watchdog: a replay arms none (replay, 2 minutes later still replay)', !replayArmed && L._lmConnState === 'replay' && seq.join() === 'connecting,replay', seq.join());
    reset();
    L.connect(EL); L.closeConnection(); L.socket = { readyState: 1, OPEN: 1, _lmPractice: true, close() { } }; L.connectionOpened = true; L._lmConnTo('practice', 'practice start');
    const practiceArmed = !!L._lmConnWatchTimer; after(120000);
    check('watchdog: Practice started while connecting ends it and arms none (practice, 2 minutes later still practice)', !practiceArmed && L._lmConnState === 'practice' && seq.join() === 'connecting,practice', seq.join());
    /* Senpa: the WASM socket's callbacks are closures given to create(); one whose close() calls its
     * close callback at once must not run onClose a second time (the watchdog detaches it first) */
    reset();
    w.win._senpaTid = 'x';
    w.win._SenpaModule = { create(_u, _onOpen, onClose) { return { readyState: 0, send() { }, close() { this.readyState = 3; onClose({ code: 1006, reason: '' }); } }; } };
    const oc = L.onClose; let closes = 0;
    L.onClose = function (this: WorldLM, t?: { code?: number; wasClean?: boolean }) { closes++; return oc.call(this, t); };
    L._reconnAttempts = 0; L._reconnStartTime = 0;
    L.connect('wss://eu.senpa.io:443'); const ss = L.socket!; ss.readyState = 1; L.onOpen(); after(15000);
    L.onClose = oc;
    check('watchdog: a Senpa socket whose close() calls its close callback: onClose once, one retry (handshaking > closing > reconnect-wait)',
        closes === 1 && L._reconnAttempts === 1 && !!L._reconnTimer && seq.join() === 'connecting,handshaking,closing,reconnect-wait',
        closes + ' / ' + L._reconnAttempts + ' / ' + seq.join());
    check("watchdog: the closed Senpa socket stays LM.socket during the retry wait (Play waits: 'closed')",
        L.socket === ss && playGate(L, 0, null) === 'closed', (L.socket === ss) + ' / ' + JSON.stringify(playGate(L, 0, null)));
    /* Senpa: a WASM socket that never opens (and has no readyState) is closed after 10 s like any other
     * (no watchdog was armed: connecting for good), its own close callback still not a second onClose */
    reset();
    L._reconnAttempts = 0; L._reconnStartTime = 0; closes = 0;
    w.win._SenpaModule = { create(_u, _onOpen, onClose) { return { send() { }, close() { onClose({ code: 1006, reason: '' }); } }; } };
    L.onClose = function (this: WorldLM, t?: { code?: number; wasClean?: boolean }) { closes++; return oc.call(this, t); };
    L.connect('wss://eu.senpa.io:443'); const sn = L.socket!; after(9999); const sEarly = seq.join(); after(1);
    L.onClose = oc;
    check('watchdog: a Senpa socket that never opens (no readyState): connecting > closing > reconnect-wait after 10 s, onClose once',
        sEarly === 'connecting' && seq.join() === 'connecting,closing,reconnect-wait' && closes === 1 && L.socket === sn && !!L._reconnTimer,
        sEarly + ' / ' + seq.join() + ' / ' + closes);
    /* a failed module load, and a loaded module without create(): this connect never opens a socket */
    reset();
    L._reconnAttempts = 0; L._reconnStartTime = 0;
    w.win._SenpaModule = undefined;
    w.win._senpaModuleLoad = { then(_ok: () => void, bad: (e: Error) => void) { bad(new Error('no load')); } };
    L.connect('wss://eu.senpa.io:443');
    const sFailed = seq.join(), sFailRetry = !!L._reconnTimer;
    reset();
    L._reconnAttempts = 0; L._reconnStartTime = 0;
    w.win._SenpaModule = {};
    w.win._senpaModuleLoad = { then(ok: () => void) { ok(); } };
    L.connect('wss://eu.senpa.io:443');
    check('Senpa: a failed module load and a module without create(): connecting > closing > reconnect-wait (retried), not connecting for good',
        sFailed === 'connecting,closing,reconnect-wait' && sFailRetry && seq.join() === 'connecting,closing,reconnect-wait' && !!L._reconnTimer, sFailed + ' / ' + seq.join());
    /* the load fails later, as in the browser (a real Promise rejected after connect() returned):
     * connecting until then, then the failure handler: closing > reconnect-wait, onClose once */
    reset();
    L._reconnAttempts = 0; L._reconnStartTime = 0; closes = 0;
    w.win._SenpaModule = undefined;
    let rejectLoad: (e: Error) => void = () => { };
    w.win._senpaModuleLoad = new Promise<void>((_ok, bad) => { rejectLoad = bad; });
    L.onClose = function (this: WorldLM, t?: { code?: number; wasClean?: boolean }) { closes++; return oc.call(this, t); };
    L.connect('wss://eu.senpa.io:443');
    const sReturned = seq.join(), cReturned = closes;
    await tick();
    const sStill = seq.join();
    rejectLoad(new Error('no load'));
    await tick();
    L.onClose = oc;
    check('Senpa: a module load rejected after connect() returned: connecting until then, then closing > reconnect-wait, onClose once',
        sReturned === 'connecting' && cReturned === 0 && sStill === 'connecting' && seq.join() === 'connecting,closing,reconnect-wait' && closes === 1 && !!L._reconnTimer,
        sReturned + ' / ' + sStill + ' / ' + seq.join() + ' / ' + closes);
    w.win._senpaModuleLoad = undefined;
    w.win._SenpaModule = undefined;
    /* the WebSocket constructor throws (World Spectate passed an address typed without its scheme): connect()
     * threw and the state stayed connecting with no socket, watchdog or retry; now it fails as a socket that
     * never opened, through onClose (once): closing > reconnect-wait, the retries fail the same way, then gave-up */
    reset();
    L._reconnAttempts = 0; L._reconnStartTime = 0; closes = 0;
    L.onClose = function (this: WorldLM, t?: { code?: number; wasClean?: boolean }) { closes++; return oc.call(this, t); };
    let ctorThrew = false;
    try { L.connect('ffa.legendmod.ml:8080'); } catch (e) { ctorThrew = true; }
    const ctorSeq = seq.join(), ctorCloses = closes, ctorRetry = !!L._reconnTimer, ctorSock = L.socket, ctorWatch = !!L._lmConnWatchTimer;
    after(600000);
    L.onClose = oc;
    check('a WebSocket constructor that throws: connect() does not throw; connecting > closing > reconnect-wait, onClose once, no socket or watchdog, a retry; gave-up after the retries',
        !ctorThrew && ctorSeq === 'connecting,closing,reconnect-wait' && ctorCloses === 1 && ctorRetry && !ctorSock && !ctorWatch && L._lmConnState === 'gave-up' && !L._reconnTimer,
        [ctorThrew, ctorSeq, ctorCloses, ctorRetry, !!ctorSock, ctorWatch, L._lmConnState].join(' / '));
    check('watchdog: no illegal transition in these flows', !counts.illegalConnTransitions, JSON.stringify(counts));
})());

/* 2. agar.io: after 8 failed reconnects Play is enabled and reconnects */
(() => {
    const od = masterAst.members('onDisconnect');
    const oc = masterAst.members('onConnect');
    const sn = masterAst.members('_lmPlayReconnect', 'spectate');
    const pbr = srcAst.members('lmPlayBlockReason');
    let now = 1e6; const timers: Array<{ f: () => void; at: number }> = []; let reconnects = 0;
    const self = { core: { sendNick() { } }, legendmod: { serverType: 'agario' } };
    const win = { LMPractice: null };
    interface MasterMock {
        reconnect: () => void;
        login: () => void;
        connectionGeneration: number;
        serverIP: string;
        _lastConnectAt: number;
        _lmFindGaveUp?: boolean;
        onDisconnect(): void;
        onConnect(): void;
        setNick(): void;
    }
    const master = (new Function('self', 'window', 'Date', 'setTimeout', 'clearTimeout', 'console', 'toastr', '_lmMTag', '_lmMT', '_lmG1e', '$', 'fancyCount2',
        'return ({' + od + ',\n' + oc + ',\n' + sn + '});') as (...a: unknown[]) => MasterMock)(
        self, win, { now: () => now }, (f: () => void, t: number) => { timers.push({ f, at: now + t }); return timers.length; }, () => { }, { log() { }, warn() { }, error() { } },
        { error() { }, warning() { } }, () => '', (_k: string, d: string) => d, (s: unknown) => String(s == null ? '' : s), () => ({ val: () => 'me' }), (s: string) => s.length
    );
    master.reconnect = () => { reconnects++; master._lastConnectAt = now; }; master.login = () => { }; master.connectionGeneration = 1; master.serverIP = 'x'; master._lastConnectAt = now;
    for (let i = 0; i < 9; i++) { master.onDisconnect(); timers.sort((a, b) => a.at - b.at); while (timers.length) { const t = timers.shift()!; now = t.at; t.f(); } }
    const lmPlayBlockReason = (new Function('window', pbr + '\nreturn lmPlayBlockReason;') as (w2: unknown) => (l: unknown, a: number, m: unknown) => string)(win);
    const LM = { socket: { readyState: 3 }, ws: 'wss://live-arena-x.agar.io', serverType: 'agario' };
    check('after the give-up the play buttons are enabled', lmPlayBlockReason(LM, 0, master) === '', lmPlayBlockReason(LM, 0, master));
    const r0 = reconnects; master.setNick();
    check('Play after the give-up reconnects once', reconnects - r0 === 1);
    master.setNick();
    check('the next Play does not reconnect again', reconnects - r0 === 1);
    for (let i = 0; i < 9; i++) { master.onDisconnect(); timers.sort((a, b) => a.at - b.at); while (timers.length) { const t = timers.shift()!; now = t.at; t.f(); } }
    master.onConnect(); const r1 = reconnects; master.setNick();
    check('a server joined after the give-up: Play does not reconnect', reconnects === r1 && !master._lmFindGaveUp);
})();

/* 2a. #117: the real play gate (lmPlayBlockReason, lmMenuPlayReason, lmPlayGate) and unlockButtons
 * of the death path, with fake menu buttons: P1 dead on an open, handshaken agar.io socket whose
 * last world update is old but whose other traffic is current gets Play / Spectate back; the
 * automatic respawn's guard (lmPlayGate's return) stays strict; a silent, older, unready, closed or
 * connecting main connection and a living player keep the buttons off; toast buttons are left alone */
(() => {
    interface Btn { toast: boolean; disabled: boolean; title: string; attrs: Record<string, string>; setAttribute(k: string, v: string): void; removeAttribute(k: string): void; hasAttribute(k: string): boolean }
    const mk = (toast: boolean): Btn => ({ toast, disabled: true, title: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; if (k === 'title') this.title = v; }, removeAttribute(k) { delete this.attrs[k]; if (k === 'title') this.title = ''; }, hasAttribute(k) { return k in this.attrs; } });
    const btns = [mk(false), mk(false), mk(false), mk(false), mk(true)];
    const $ = (sel: unknown): unknown => typeof sel === 'string'
        ? { each(f: (this: Btn) => void) { btns.forEach((b) => f.call(b)); }, prop(k: 'disabled', v: boolean) { btns.forEach((b) => { b[k] = v; }); } }
        : { closest: () => ({ length: (sel as Btn).toast ? 1 : 0 }) };
    let now = 14000, ready = true;
    const LM = {
        play: false, serverType: 'agario', gameMode: ':ffa', ws: 'wss://live-arena-x.agar.io', _lmConnState: 'open', _connectSeq: 3,
        socket: { readyState: 1 }, _lmND: { live: true, t0: 1000, hidden: false, visAt: 0, msgAt: 13900, wMsgAt: 10000, seq: 3 },
        _lmSpawnReady: () => ready
    };
    const logs: unknown[] = [];
    const win: Record<string, unknown> = { legendmod: LM, master: { _lmFindGaveUp: false }, LMPractice: null };
    const gate = (new Function('window', '$', 'lmT', 'performance', 'console',
        srcAst.members('lmPlayBlockReason') + '\n' + srcAst.members('lmMenuPlayReason') + '\n' + srcAst.members('/_lmPlayOff') + '\n' + srcAst.members('lmPlayGate') +
        '\nwindow.lmPlayGate = lmPlayGate; return lmPlayGate;') as (...a: unknown[]) => (force?: boolean) => string)(
        win, $, (k: string) => k, { now: () => now }, { log: (...a: unknown[]) => { logs.push(a); } });
    const app = (new Function('lmPlayGate', '$', 'return ({' + srcAst.members('unlockButtons') + '});') as (...a: unknown[]) => { unlockButtons(): void })(gate, $);
    const menuOff = (): string => btns.slice(0, 4).map((b) => (b.disabled ? 'D' : 'e') + (b.attrs['data-i18n-title'] ? ':' + b.attrs['data-i18n-title'] : '')).join(' ');
    const allOn = (): boolean => btns.slice(0, 4).every((b) => !b.disabled && !b.hasAttribute('data-lm-play-off') && !b.title);
    const allOff = (r: string): boolean => btns.slice(0, 4).every((b) => b.disabled && b.attrs['data-i18n-title'] === 'pkg.playdis.' + r);
    app.unlockButtons();
    check('#117 death unlock: P1 dead, socket open and spawn-ready, world update 4 s old, a message 100 ms ago: Play / Spectate enabled', allOn(), menuOff());
    check('#117 unlockButtons leaves a toast button of these classes alone', btns[4]!.disabled === true);
    check('#117 the automatic respawn guard (lmPlayGate return) stays strict: stalled', gate(false) === 'stalled');
    for (let i = 0; i < 900; i++) { now += 16.7; LM._lmND.msgAt = now - 50; gate(false); }
    check('#117 15 s of frames with control traffic and no world update: still enabled (no permanent lock)', allOn(), menuOff());
    LM._lmND.msgAt = now - 3000; gate(false);
    check('#117 last message exactly 3000 ms ago: enabled', allOn(), menuOff());
    LM._lmND.msgAt = now - 3001; gate(false);
    check('#117 genuinely silent main socket (3001 ms): disabled, "not responding"', allOff('stalled'), menuOff());
    check('#117 a change of what the menu shows is logged once, with no address', logs.length === 1 && !JSON.stringify(logs).includes('agar.io'), JSON.stringify(logs));
    gate(false);
    check('#117 the same reason: nothing logged again', logs.length === 1);
    LM._lmND.msgAt = now - 10; LM._lmND.seq = 2; gate(false);
    check('#117 diagnostics of an older connection: disabled', allOff('stalled'), menuOff());
    LM._lmND.seq = 3; ready = false; gate(false);
    check('#117 socket not ready to spawn (no key / handshake): disabled', allOff('stalled'), menuOff());
    ready = true; LM.play = true; gate(false);
    check('#117 a living main player with a stalled world: disabled (strict)', allOff('stalled'), menuOff());
    LM.play = false; gate(false);
    check('#117 dead again with current traffic: enabled', allOn(), menuOff());
    LM.socket.readyState = 3; gate(false);
    check('#117 closed socket: disabled, "not connected"', allOff('closed') && gate(false) === 'closed', menuOff());
    LM.socket.readyState = 0; gate(false);
    check('#117 connecting socket: disabled, "connecting"', allOff('connecting'), menuOff());
    LM.socket.readyState = 1; LM._lmND.wMsgAt = now - 10; gate(false);
    check('#117 world updates resume: enabled and the strict reason clears', allOn() && gate(false) === '', menuOff());
    btns.forEach((b) => { if (!b.toast) b.disabled = true; }); app.unlockButtons();
    check('#117 buttons rebuilt disabled: unlockButtons (forced gate) enables them', allOn(), menuOff());
})();

/* 2b. AP-18: a connection the server rejected as an outdated client (opcode 128,
 * _lmClientOutdated = its _connectSeq) closes without an automatic reconnect or server hop and
 * without the generic connection-lost handling; a connection the user starts afterwards works */
(() => {
    /* private server: no retry armed, nothing for 'online' to reopen */
    const w = world({ loggedIn: false });
    w.LM.connect(EL); const s = w.LM.socket!; s.readyState = 1;
    w.LM._lmClientOutdated = w.LM._connectSeq;
    w.now = 5000; s.readyState = 3; s.onclose!({ code: 1006 });
    check('AP-18 private server, outdated client: no auto-reconnect armed', !w.LM._reconnTimer && !w.LM._reconnAttempts && w.LM._lmReconnWs === null && w.LM._lmReconnGaveUpWs === null);
    const n = w.sockets.length; w.run(200000); w.online();
    check("AP-18 private server, outdated client: nothing reopens it later (timers, 'online')", w.sockets.length === n);
    w.LM.connect(EL);
    check('AP-18 a connect the user starts afterwards opens the server', w.sockets.length === n + 1 && w.LM.ws === EL && w.LM._lmClientOutdated !== w.LM._connectSeq);
    const s2 = w.LM.socket!; s2.readyState = 1; s2.readyState = 3; s2.onclose!({ code: 1006 });
    check('AP-18 that new connection dropping (not outdated): auto-reconnect as usual', !!w.LM._reconnTimer);
    /* an older connection's flag does not stop the reconnect of the current one */
    const w2 = world({ loggedIn: false });
    w2.LM.connect(EL); w2.LM._lmClientOutdated = w2.LM._connectSeq; w2.LM.connect(EL);
    const s3 = w2.LM.socket!; s3.readyState = 1; s3.readyState = 3; s3.onclose!({ code: 1006 });
    check('AP-18 the flag of an earlier connection is ignored', !!w2.LM._reconnTimer);
    /* agar.io: master.onDisconnect is told, so it still sees the close (connectionActive) */
    const w3 = world({ loggedIn: false }); const calls: Array<{ clientOutdated?: boolean }> = [];
    w3.win.master = { onDisconnect: (c: { clientOutdated?: boolean }) => calls.push(c) };
    w3.LM.connect(AG); w3.LM.integrity = true; const s4 = w3.LM.socket!; s4.readyState = 1;
    w3.LM._lmClientOutdated = w3.LM._connectSeq; s4.readyState = 3; s4.onclose!({ code: 1006 });
    w3.LM.connect(AG); w3.LM.integrity = true; const s5 = w3.LM.socket!; s5.readyState = 1; s5.readyState = 3; s5.onclose!({ code: 1006 });
    check('AP-18 agar.io: onClose tells master.onDisconnect which close was an outdated client',
        calls.length === 2 && calls[0].clientOutdated === true && calls[1].clientOutdated === false && !w3.LM._reconnTimer, JSON.stringify(calls.map((c) => c.clientOutdated)));

    /* master.onDisconnect: no reconnect, no give-up toast; an intended replacement still connects */
    const od = masterAst.members('onDisconnect');
    let now = 1e6; const timers: Array<{ f: () => void; at: number }> = []; let reconnects = 0; const toasts: string[] = [], connects: string[] = [];
    const self = { core: { connect: (u: string) => connects.push(u) }, legendmod: { serverType: 'agario' } };
    const win: { _lwReconnecting?: boolean } = {};
    interface OutdatedMaster {
        reconnect(): void;
        connectionGeneration: number;
        serverIP: string;
        _lastConnectAt: number;
        connectionActive?: boolean;
        _unexpectedFails?: number;
        intentionalDisconnect?: boolean;
        pendingConnection?: { ws: string; generation: number };
        onDisconnect(info: { ws: string; connectSeq: number; socket: Record<string, unknown>; clientOutdated: boolean }): void;
    }
    const master = (new Function('self', 'window', 'Date', 'setTimeout', 'clearTimeout', 'console', 'toastr', '_lmMTag', '_lmMT', '_lmG1e',
        'return ({' + od + '});') as (...a: unknown[]) => OutdatedMaster)(
        self, win, { now: () => now }, (f: () => void, t: number) => { timers.push({ f, at: now + t }); return timers.length; }, () => { }, { log() { }, warn() { }, error() { } },
        { error: (t: string) => toasts.push(t), warning: (t: string) => toasts.push(t) }, () => '', (_k: string, d: string) => d, (s: unknown) => String(s == null ? '' : s)
    );
    master.reconnect = () => { reconnects++; master._lastConnectAt = now; }; master.connectionGeneration = 1; master.serverIP = 'x'; master._lastConnectAt = now;
    const flush = (): void => { timers.sort((a, b) => a.at - b.at); while (timers.length) { const t = timers.shift()!; now = t.at; t.f(); } };
    for (let i = 0; i < 12; i++) { master.connectionActive = true; master.onDisconnect({ ws: AG, connectSeq: i + 1, socket: {}, clientOutdated: true }); flush(); }
    check('AP-18 master: outdated-client closes neither reconnect nor hop server nor toast', reconnects === 0 && toasts.length === 0 && !master._unexpectedFails && win._lwReconnecting !== true && master.connectionActive === false);
    master.onDisconnect({ ws: AG, connectSeq: 20, socket: {}, clientOutdated: false }); flush();
    check('AP-18 master: a normal drop afterwards reconnects as usual', reconnects === 1);
    master.intentionalDisconnect = true; master.pendingConnection = { ws: 'wss://picked.agar.io', generation: master.connectionGeneration };
    master.onDisconnect({ ws: AG, connectSeq: 21, socket: {}, clientOutdated: true });
    check('AP-18 master: a server the user picked still opens when the outdated socket closes', connects.length === 1 && connects[0] === 'wss://picked.agar.io' && reconnects === 1);
})();

/* 5. recording goes on while a replay token is typed into the Join box */
(() => {
    const a = src.indexOf('            /* every game is recorded; it stops at 100 MB'), b = src.indexOf('            var opcode = data.getUint8(0);', a);
    if (a < 0 || b < 0) throw new Error('code not found: recording step');
    const step = src.slice(a, b);
    /* the real writer (updateServerInfo's) and reader of the box */
    const tb = srcAst.members('_lmSetTokenBox', '_lmPrivateListUrls');
    const rf = srcAst.symbol('lmRecRoom') + '\n';
    const box = { value: '', _lmHeld: null as string | null, _lmTyped: false };
    const doc: { getElementById: () => typeof box; activeElement: typeof box | null; addEventListener(): void } = { getElementById: () => box, activeElement: null, addEventListener() { } };
    const $ = () => ({ val: (v?: string) => { if (v === undefined) return box.value; box.value = v; return undefined; }, each: (fn: (this: typeof box) => void) => fn.call(box) });
    const win = { _lmRecLive: true, RecordedProtocol: { 'ffa.legendmod.ml:8080': [] as unknown[] }, temporaryRecordedProtocol: 'ffa.legendmod.ml:8080', catholicCalculator: 0, _lmRecSlotBytes: 0, _lmRecFull: false, _lmRecChkAt: 1e9, _lmRecBudgetCheck() { }, _lmRecKeepLatest() { } };
    const f = new Function('window', '$', 'document', 'defaultmapsettings', 'lmRecPacketBytes', 'data', 'write',
        'var LM_REC_PKT_OVERHEAD = 64;\n' + rf + '\n' + tb + '\nif (write !== undefined) { _lmSetTokenBox("#server-token", write); return; }\n' + step) as (
        w: typeof win, jq: typeof $, d: typeof doc, cfg: Record<string, unknown>, pb: (() => number) | null, data: { byteLength: number } | null, write?: string
    ) => void;
    const rec = (): void => f(win, $, doc, {}, () => 10, { byteLength: 10 });
    const write = (v: string): void => f(win, $, doc, {}, null, null, v); /* updateServerInfo */
    const n = (): number => win.RecordedProtocol['ffa.legendmod.ml:8080'].length;
    write('ffa.legendmod.ml:8080');
    for (let i = 0; i < 5; i++) rec();
    /* playing (no connect meanwhile), the player pastes a replay token into the box, then leaves the box */
    box.value = 'replay^ffa.legendmod.ml:8080(1)'; box._lmTyped = true; doc.activeElement = box;
    for (let i = 0; i < 5; i++) rec();
    check('typing a replay token into the Join box: the live server is still recorded', n() === 10, n());
    doc.activeElement = null;
    for (let i = 0; i < 5; i++) rec();
    check('... also after the player left the box', n() === 15, n());
    /* a reconnect while the box keeps the typing (held value) */
    doc.activeElement = box; write('ffa.legendmod.ml:8080');
    rec();
    check('a connect while the player types: still recorded, the typing kept', n() === 16 && box.value === 'replay^ffa.legendmod.ml:8080(1)', n() + ' ' + box.value);
    /* joined replay lifecycle: _lmRecLive is cleared and box written with replay server; DOM writes alone do not resume */
    win._lmRecLive = false; box._lmTyped = false; doc.activeElement = null; write('imsolo.pro.replay:2000');
    rec();
    check('a replay joined is not recorded', n() === 16, n());
    box.value = 'wss://live-arena-x.agar.io'; rec();
    check('a live box write while _lmRecLive=false does not resume recording', n() === 16, n());
    /* the memory budget (runtime-globals.js, the real check, keep-latest and drop) and a connection that
     * got 10 packets or fewer (a failed reconnect): the last game, which reached the budget, stays in
     * memory until the new one is a game (its 11th packet); the new recording is not stopped */
    const budgetSrc = ['lmRecPacketBytes', 'lmRecArrBytes', 'lmRecBudgetPlan', 'lmRecCanEvict', 'lmRecDrop', 'window._lmRecBudgetCheck', 'window._lmRecKeepLatest']
        .map((s) => srcAst.symbol(s)).join('\n');
    const pkt = (n: number): DataView => new DataView(new ArrayBuffer(n));
    const game = Array.from({ length: 20 }, () => pkt(100));
    const bw: Record<string, unknown> = {
        _lmRecLive: true, RecordedProtocol: { 'old.example': game, 'new.example': [] }, RecordedProtocolArenas: ['old.example', 'new.example'],
        RecordedArenasSpecifications: { 'old.example': [1], 'new.example': [2] }, temporaryRecordedProtocol: 'new.example',
        catholicCalculator: 0, _lmRecSlotBytes: 0, _lmRecFull: false, _lmRecChkAt: 0, _lmRecBudget: 3000, legendmod: { playingReplayServer: null }
    };
    const bf = new Function('window', '$', 'document', 'navigator', 'isMobile', 'console', 'data',
        'var LM_REC_PKT_OVERHEAD = 64;\n' + rf + '\n' + budgetSrc + '\n' + step) as (w: typeof bw, jq: typeof $, d: typeof doc, nav: unknown, mob: boolean, con: unknown, data: DataView) => void;
    const brec = (): void => bf(bw, $, doc, {}, false, { info() { } }, pkt(10));
    const rp = bw.RecordedProtocol as Record<string, unknown[]>;
    for (let i = 0; i < 5; i++) brec();
    const keptEarly = !!rp['old.example'] && (bw.RecordedProtocolArenas as string[]).indexOf('old.example') === 0;
    for (let i = 0; i < 7; i++) brec();
    check('memory budget: a connection of 10 packets or fewer keeps the last game that reached the budget; the 11th frees it, the new one goes on (' +
        [keptEarly, !rp['old.example'], rp['new.example'].length, bw._lmRecFull].join() + ')',
        keptEarly && !rp['old.example'] && rp['new.example'].length === 12 && bw._lmRecFull === false);
})();

/* 6-10. Realm rejection (reason 11), direct-join logout, party rejoin, scoped disconnect, and stale OAuth callbacks */
(() => {
    const coreInitSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'core-init.js'), 'utf8').replace(/\r\n/g, '\n');
    const mcSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'master', 'master-client.js'), 'utf8').replace(/\r\n/g, '\n');
    const moSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'master', 'master-oauth.js'), 'utf8').replace(/\r\n/g, '\n');
    const pbr = srcAst.members('lmPlayBlockReason');

    interface HarnessEl {
        id: string;
        tag?: string;
        src?: string;
        value: string;
        listeners: Record<string, Array<() => void>>;
        style: Record<string, string>;
        parentNode: { insertBefore(): void };
        nextSibling: null;
        onload?: () => void;
        onerror?: () => void;
        addEventListener(t: string, fn: () => void): void;
    }
    interface HarnessXhr {
        key: string;
        msg: string;
        okCb: (res: { status?: string; endpoints: { https: string } }) => void;
        errCb: () => void;
    }
    interface HarnessToast { kind: string; msg: string }
    interface HarnessMaster {
        region: string;
        setRegionCopies(region: string | null, to: string[], app?: { region: string }): void;
        setServerToken(token: string): void;
        gameMode: string;
        context: string;
        accessToken: string | null;
        _lmTokenDropped?: string | null;
        _lmFbUserId?: string;
        ws: string;
        serverIP: string;
        partyToken: string;
        connectionGeneration: number;
        authGeneration?: number;
        _lastConnectAt: number;
        _unexpectedFails: number;
        _lmFindGaveUp: boolean;
        _lmNetDown?: boolean;
        _lmRealmTries: number;
        _lmRealmTimer: unknown;
        _lmDirectGen?: number;
        _lmDirectWs?: string;
        makeMasterRequest: (key: string, msg: string, okCb: HarnessXhr['okCb'], errCb: HarnessXhr['errCb']) => void;
        onDisconnect(info?: Record<string, unknown>): void;
        onConnect(): void;
        spectate(): void;
        setRegion(r: string, b?: boolean): void;
        logout(): void;
        reconnect(force?: boolean, reason?: string): boolean;
        refreshSocialToken(force: boolean, cb: (ok: boolean) => void): void;
        doLoginWithGPlus(tok: string): void;
        login(): void;
        setNick(): boolean;
    }
    interface HarnessSelf {
        _lmMaster_config: boolean;
        LMagarioheaders: Record<string, string | number>;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
        sessionStorage: { getItem(): null; setItem(): void; removeItem(): void };
        document: {
            readyState: string;
            docListeners: Record<string, Array<(e: { target: Record<string, unknown> }) => void>>;
            addEventListener(t: string, fn: (e: { target: Record<string, unknown> }) => void): void;
            URL: string;
            title: string;
            head: { appendChild(el: HarnessEl): void };
            getElementById(id: string): HarnessEl;
            createElement(tag: string): HarnessEl;
        };
        location: { hostname: string; hash: string; pathname: string; search: string };
        console: { log(): void; warn(): void; error(): void };
        Date: { now(): number };
        Math: Math; Object: ObjectConstructor; Array: ArrayConstructor; String: StringConstructor; Number: NumberConstructor; Boolean: BooleanConstructor; JSON: JSON;
        Promise: PromiseConstructor; RegExp: RegExpConstructor; Error: ErrorConstructor; Set: SetConstructor; Map: MapConstructor;
        encodeURIComponent: typeof encodeURIComponent; decodeURIComponent: typeof decodeURIComponent; escape: typeof escape; unescape: typeof unescape;
        atob: (b: string) => string; Uint8Array: Uint8ArrayConstructor; ArrayBuffer: ArrayBufferConstructor; DataView: DataViewConstructor; TextEncoder: typeof TextEncoder;
        parseInt: typeof parseInt; isFinite: typeof isFinite; NaN: number; undefined: undefined;
        setTimeout: (fn: () => void, ms?: number) => number;
        clearTimeout: (id: number) => void;
        setInterval: () => number;
        clearInterval: () => void;
        $: unknown; jQuery: unknown;
        toastr: { error(m: string): void; warning(m: string): void; info(m: string): void };
        consoleMsgLMMaster: string;
        _lmMT: (k: string, en: string) => string;
        _lmMTag: (w?: string) => string;
        _lmRememberMonitorProfile(): void; _lmRefreshMonitorProfile(): void; _lmSetProfileName(): void;
        setLevelProgressBar(): void; potionsLogout(): void; fancyCount2: (s: string) => number;
        regionobj: Record<string, unknown>; profiles: unknown[];
        legendmod: Record<string, unknown> & { ws: string; serverType: string; socket: { readyState: number }; accessTokenSent: boolean; loginConfirmed: boolean; connect(u: string): void; _lmLastWorldUpdate?: number; _reconnAttempts?: number; _reconnStartTime?: number; _lmClearWorldSpectatePending?: () => void };
        core: { connect(u: string): void; sendNick(): void; sendSpectate(): void; sendFbToken(t?: string): void; sendGplusToken(): void };
        FB: Record<string, unknown>;
        google: Record<string, unknown>;
        gapi: Record<string, unknown>;
        window?: HarnessSelf; self?: HarnessSelf;
        lmUtil?: { lsGet(k: string): string | null; lsSet(k: string, v: string): boolean };
        master?: HarnessMaster;
        region?: string | null;
        application?: { region: string };
        loggedIn?: boolean;
        agarioLEVEL?: number;
        agarioXP?: number;
        agarioNextXP?: number;
        legendModFromWebsite?: boolean;
        expandingLandUID?: string;
        MultiPending?: { unit: string } | null;
        _isUserManualLogout?: boolean;
        _lastScript?: HarnessEl;
        _lmLastDisconnect?: Record<string, unknown>;
        _lwAuth?: { provider: string | null; state: string };
        _lwResetAuthState?: () => void;
        _lmIsRoomUrl?: (u: unknown) => boolean;
        _lmRoomOpen?: (t: string) => void;
        fbAsyncInit?: () => void;
        facebookLogin?: () => void;
        gapiAsyncInit?: () => void;
        _lmGisRefresh?: (cb: (tok: string | null) => void, hint?: string, forUnit?: boolean) => void;
        logout?: () => void;
        [k: string]: unknown;
    }

    /* noFb: the Facebook SDK never loaded (window.FB without init / login: master-oauth.js runs no init of its own) */
    function createMasterHarness(opts?: { gisHost?: string; stored?: Record<string, unknown>; noFb?: boolean }) {
        const o = opts || {};
        let now = 1e6;
        let tid = 0;
        const timers: WorldTimer[] = [];
        const toasts: HarnessToast[] = [];
        const coreConnects: string[] = [];
        const coreSpectates: number[] = [];
        const xhrs: HarnessXhr[] = [];
        const domAttrs: Record<string, string> = {};
        const picSrcs: string[] = [];
        const storage = new Map<string, string>();
        const fbApiCalls: Array<{ ep: string; cb: (r: Record<string, unknown>) => void }> = [];
        const fbGetLoginCalls: Array<{ cb: (r: { status: string; authResponse?: { accessToken: string } }) => void; force: boolean }> = [];
        const fbLoginCalls: Array<{ cb: (r: { status: string; authResponse?: { accessToken: string } }) => void; opts: unknown }> = [];
        const createdEls: HarnessEl[] = [];
        let gisCfg: { callback: (r: { credential: string }) => void } | null = null;
        const gisPrompts: Array<(r: { isSkippedMoment(): boolean }) => void> = [];
        const gisCancels: number[] = [];
        const elemMap: Record<string, HarnessEl> = {};
        const mkEl = (id: string): HarnessEl => (elemMap[id] || (elemMap[id] = {
            id, value: '', listeners: {}, style: {}, parentNode: { insertBefore() { } }, nextSibling: null,
            addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
        }));
        const $ = (sel: string) => ({
            val(v?: string) { if (v === undefined) return elemMap[sel] ? elemMap[sel].value : 'me'; elemMap[sel] = elemMap[sel] || mkEl(sel); elemMap[sel].value = v; return this; },
            attr(k: string, v?: string) { if (v === undefined) return domAttrs[sel + ':' + k]; domAttrs[sel + ':' + k] = String(v); if (k === 'src' && sel === '.agario-profile-picture') picSrcs.push(String(v)); return this; },
            removeAttr(k: string) { delete domAttrs[sel + ':' + k]; return this; },
            width() { return this; }, text() { return this; }, html() { return this; },
            on() { return this; }, each() { return this; }, filter() { return this; }, append() { return this; }, toggle() { return this; }
        });
        const gapiListeners: unknown[] = [];
        const gapiClicks: Array<(err: { error: string }) => void> = [];
        const gapiReloads: Array<{ res: unknown; rej: unknown }> = [];
        let gapiSignedIn = false;
        const gapiUser = {
            getAuthResponse: () => ({ id_token: 'gapi-tok-1' }),
            getBasicProfile: () => ({ getImageUrl: () => 'https://img/gapi.png', getGivenName: () => 'G', getFamilyName: () => 'U' }),
            getId: () => 'gapi-1',
            reloadAuthResponse: () => new Promise((res, rej) => gapiReloads.push({ res, rej }))
        };
        let gapiAuthObj: Record<string, unknown> | null = null;
        const gapiAuth = (): Record<string, unknown> => (gapiAuthObj = gapiAuthObj || {
            isSignedIn: { get: () => gapiSignedIn },
            currentUser: { get: () => gapiUser, listen: (fn: unknown) => gapiListeners.push(fn) },
            attachClickHandler(_el: unknown, _o: unknown, _ok: unknown, errCb: (err: { error: string }) => void) { gapiClicks.push(errCb); },
            signIn() { }, signOut() { gapiSignedIn = false; }
        });
        const selfObj: HarnessSelf = {
            _lmMaster_config: true,
            LMagarioheaders: { endpoint_version: 'v4', master_url: 'master.example', fb_app_id: 'fb1', gplus_client_id: 'gp1', client_version: 31200, client_version_string: '3.12.0', proto_version: '1', protocolVersion: 23 },
            localStorage: { getItem: (k) => (storage.has(k) ? storage.get(k)! : null), setItem: (k, v) => { storage.set(k, String(v)); }, removeItem: (k) => { storage.delete(k); } },
            sessionStorage: { getItem: () => null, setItem() { }, removeItem() { } },
            document: {
                readyState: 'complete', docListeners: {},
                addEventListener(t, fn) { (this.docListeners[t] = this.docListeners[t] || []).push(fn); },
                URL: 'https://www.legendmod.ml/play.html',
                title: 'Legend Mod',
                head: { appendChild(el) { if (el && el.onload) selfObj._lastScript = el; } },
                getElementById: (id) => mkEl(id),
                createElement: (tag) => {
                    const el: HarnessEl = { tag, id: '', value: '', style: {}, listeners: {}, parentNode: { insertBefore() { } }, nextSibling: null, addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); } };
                    createdEls.push(el);
                    return el;
                }
            },
            location: { hostname: o.gisHost || 'www.legendmod.ml', hash: '', pathname: '/play.html', search: '' },
            console: { log() { }, warn() { }, error() { } },
            Date: { now: () => now },
            Math, Object, Array, String, Number, Boolean, JSON, Promise, RegExp, Error, Set, Map,
            encodeURIComponent, decodeURIComponent, escape, unescape, atob: (b) => Buffer.from(b, 'base64').toString('binary'), Uint8Array, ArrayBuffer, DataView, TextEncoder,
            parseInt, isFinite, NaN, undefined,
            setTimeout: (fn, ms) => { const id = ++tid; timers.push({ id, fn, at: now + (ms || 0) }); return id; },
            clearTimeout: (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); },
            setInterval: () => 1, clearInterval() { },
            $, jQuery: $,
            toastr: {
                error: (m) => { toasts.push({ kind: 'error', msg: m }); },
                warning: (m) => { toasts.push({ kind: 'warning', msg: m }); },
                info: (m) => { toasts.push({ kind: 'info', msg: m }); }
            },
            consoleMsgLMMaster: '[Master]',
            _lmMT: (k, en) => k + ':' + en,
            _lmMTag: (w2) => '[' + (w2 || 'master') + '] ',
            _lmG1e: (s: unknown) => String(s == null ? '' : s),
            _lmRememberMonitorProfile() { }, _lmRefreshMonitorProfile() { }, _lmSetProfileName() { },
            setLevelProgressBar() { }, potionsLogout() { }, fancyCount2: (s) => s.length,
            regionobj: {}, profiles: [],
            legendmod: { ws: 'wss://init.agar.io:443', serverType: 'agario', socket: { readyState: 3 }, accessTokenSent: false, loginConfirmed: false, connect(u) { this.ws = u; } },
            core: { connect(u) { coreConnects.push(u); }, sendNick() { }, sendSpectate() { coreSpectates.push(now); }, sendFbToken() { }, sendGplusToken() { } },
            FB: {
                init() { },
                getLoginStatus(cb: (r: { status: string; authResponse?: { accessToken: string } }) => void, force?: boolean) { fbGetLoginCalls.push({ cb, force: !!force }); },
                login(cb: (r: { status: string; authResponse?: { accessToken: string } }) => void, opts2: unknown) { fbLoginCalls.push({ cb, opts: opts2 }); },
                api(ep: string, a: unknown, b?: unknown) { const cb = (typeof a === 'function' ? a : b) as (r: Record<string, unknown>) => void; fbApiCalls.push({ ep, cb }); }
            },
            google: {
                accounts: {
                    id: {
                        initialize(c: { callback: (r: { credential: string }) => void }) { gisCfg = c; },
                        prompt(cb: (r: { isSkippedMoment(): boolean }) => void) { gisPrompts.push(cb); },
                        renderButton() { }, disableAutoSelect() { }, cancel() { gisCancels.push(now); }
                    }
                }
            },
            gapi: {
                load(name: string, cb: () => void) { if (name === 'auth2') cb(); },
                /* one GoogleAuth per page: init() and getAuthInstance() (master-client.js refreshSocialToken) give it */
                auth2: {
                    init() { return gapiAuth(); },
                    getAuthInstance() { return gapiAuth(); }
                }
            }
        };
        selfObj.window = selfObj;
        selfObj.self = selfObj;
        /* window.lmUtil of the real utils/_namespace.js (loaded before the master files on every page),
         * reading this harness's storage at each call */
        const nsWin: { localStorage?: HarnessSelf['localStorage']; lmUtil?: HarnessSelf['lmUtil'] } = Object.defineProperty({}, 'localStorage', { get: () => selfObj.localStorage });
        testHelpers.loadNamespace(vm.createContext({ window: nsWin }));
        if (nsWin.lmUtil) selfObj.lmUtil = nsWin.lmUtil;
        if (o.noFb) selfObj.FB = {};
        const winProxy = new Proxy(selfObj, {
            has: () => true,
            get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' ? t[k] : undefined)
        });
        const mcBoot = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'master', 'master-config.js'), 'utf8').replace(/\r\n/g, '\n');
        const modHelpers = mcBoot.slice(mcBoot.indexOf('function _lmMT('), mcBoot.indexOf('// ── Centralized URL constants'));
        /* the saved login of a returning player (master-oauth.js earlyRestore reads it at once) */
        if (o.stored) storage.set('storeObjectInfo', JSON.stringify(o.stored));
        /* the game mode's writer master.setGameMode keeps its own copy through (world-state.js, STATE-5) */
        vm.runInNewContext(sourcePaths.readWorldSetters() + sourcePaths.readIdentityOwner(), { window: selfObj });
        (new Function('scope', 'with (scope) {\n' + modHelpers + '\n' + mcSrc + '\n' + moSrc + '\n}') as (s: unknown) => void)(winProxy);
        const master = selfObj.master!;
        master.makeMasterRequest = (key, msg, okCb, errCb) => { xhrs.push({ key, msg, okCb, errCb }); };
        const ciConnect = (new Function('scope', 'with (scope) {\nreturn {' + coreInitSrc.slice(coreInitSrc.indexOf('        connect(url) {'), coreInitSrc.indexOf('        disconnect() {')) + '};\n}') as (s: unknown) => { connect(u: string): void })(
            new Proxy(Object.assign({}, selfObj, { LM: selfObj.legendmod, window: selfObj }), {
                has: () => true,
                get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' ? (k in selfObj ? selfObj[k] : t[k]) : undefined)
            })
        );
        selfObj.core.connect = ciConnect.connect;
        selfObj.legendmod.connect = (u) => { coreConnects.push(u); selfObj.legendmod.ws = u; selfObj.legendmod.serverType = 'agario'; };
        const lmPlayBlockReason = (new Function('window', pbr + '\nreturn lmPlayBlockReason;') as (w2: unknown) => (l: unknown, a: number, m: unknown) => string)(selfObj);
        return {
            s: selfObj,
            m: master,
            timers, toasts, coreConnects, coreSpectates, xhrs, picSrcs, domAttrs, storage, createdEls,
            fbApiCalls, fbGetLoginCalls, fbLoginCalls, elemMap,
            getGisCfg: () => gisCfg, gisPrompts, gisCancels, gapiListeners, gapiClicks, gapiReloads,
            setGapiSignedIn: (v: boolean) => { gapiSignedIn = v; },
            advance: (ms: number) => {
                const end = now + ms;
                for (;;) {
                    timers.sort((a, b) => a.at - b.at);
                    if (!timers.length || timers[0].at > end) break;
                    const t = timers.shift()!;
                    now = t.at;
                    t.fn();
                }
                now = end;
            },
            now: () => now,
            /* answers the last Facebook token refresh (FB.getLoginStatus): a fresh token, or none */
            fbRefresh: (tok?: string) => {
                const c = fbGetLoginCalls[fbGetLoginCalls.length - 1];
                c.cb(tok ? { status: 'connected', authResponse: { accessToken: tok } } : { status: 'unknown' });
            },
            setNow: (t: number) => { now = t; },
            playBlock: (lm?: unknown) => lmPlayBlockReason(lm || selfObj.legendmod, 0, master)
        };
    }

    /* STATE-8: master owns the region copies and the server token box. setRegionCopies writes only the
     * copies it is given (window.region may be null: no launch region), never saves the region nor
     * reconnects (setRegion does); 'app' takes the given object, else window.application. */
    {
        const h = createMasterHarness();
        h.s.application = { region: 'old' };
        const app = { region: '' };
        const xhr0 = h.xhrs.length, timers0 = h.timers.length, connects0 = h.coreConnects.length;
        h.m.setRegionCopies('EU-London', ['launch', 'master', 'list', 'app'], app);
        const all = h.s.region === 'EU-London' && h.m.region === 'EU-London' && h.elemMap['#region'].value === 'EU-London' &&
            app.region === 'EU-London' && h.s.application.region === 'old';
        const quiet = h.xhrs.length === xhr0 && h.timers.length === timers0 && h.coreConnects.length === connects0 && !h.storage.has('location');
        h.m.setRegionCopies(null, ['launch']);
        const launchOnly = h.s.region === null && h.m.region === 'EU-London' && h.elemMap['#region'].value === 'EU-London';
        h.m.setRegionCopies('US-Atlanta', ['app']);
        const defaultApp = h.s.application.region === 'US-Atlanta' && app.region === 'EU-London' && h.s.region === null;
        h.m.setServerToken('abc123');
        const token = h.elemMap['#server-token'].value === 'abc123';
        check('STATE-8: setRegionCopies writes exactly the named copies (window / master / application .region, #region) without saving or reconnecting; setServerToken fills #server-token',
            all && quiet && launchOnly && defaultApp && token, JSON.stringify({ all, quiet, launchOnly, defaultApp, token }));
    }

    /* STATE-5 / STATE-7: lmSetGameMode and lmSetLegendWorld (world-state.js) are the one writer of the
     * game mode and of isLegendWorld. lmSetGameMode writes legendmod.gameMode and the master /
     * application copies it is given, sends one gameModeChange per change (none for the same mode, none
     * while no script listens; EV-10a: no per-frame compare is left, so a script that listens again
     * gets the previous mode the setter replaced, not one it saw before); lmSetGameMode.copy writes only
     * the master / application copy (the given holder or window's), with no event; lmSetLegendWorld
     * writes legendmod's flag, or the holder it is given (a connection, window.LM). */
    {
        type GmEvent = { mode: string; previous: string };
        const sent: GmEvent[] = [];
        let listening = true;
        const sb: {
            window?: unknown;
            legendmod: { gameMode: string; isLegendWorld: boolean };
            master: { gameMode: string };
            application: { gameMode: string };
            LMEvents: { _has(n: string): boolean; emit(n: string, d: GmEvent): void };
            lmSetGameMode?: ((mode: string, why: string, also?: string[]) => boolean) & { copy(mode: string, to: string, holder?: { gameMode: string }): void };
            lmSetLegendWorld?: (on: boolean, why: string, conn?: { isLegendWorld: boolean }) => boolean;
        } = {
            legendmod: { gameMode: ':ffa', isLegendWorld: false },
            master: { gameMode: ':ffa' },
            application: { gameMode: ':ffa' },
            LMEvents: { _has: (n: string) => listening && n === 'gameModeChange', emit: (n: string, d: GmEvent) => { if (n === 'gameModeChange') sent.push(d); } }
        };
        sb.window = sb;
        vm.createContext(sb);
        vm.runInContext(sourcePaths.readWorldSetters(), sb);
        const setGm = sb.lmSetGameMode, setLw = sb.lmSetLegendWorld;
        if (!setGm || !setLw) throw new Error('world-state.js: lmSetGameMode / lmSetLegendWorld not defined');
        const lm = sb.legendmod;
        const changed = setGm(':party', 'test');
        const one = changed && lm.gameMode === ':party' && sent.length === 1 && sent[0].mode === 'party' && sent[0].previous === 'ffa' &&
            !('_lmEvGm' in lm) && sb.master.gameMode === ':ffa' && sb.application.gameMode === ':ffa';
        const same = setGm(':party', 'test') === false && sent.length === 1;
        setGm(':teams', 'test', ['master', 'app']);
        const copies = lm.gameMode === ':teams' && sb.master.gameMode === ':teams' && sb.application.gameMode === ':teams' && sent.length === 2;
        listening = false;
        setGm(':ffa', 'test');
        const quiet = lm.gameMode === ':ffa' && sent.length === 2;
        /* listening again: the next change names the mode it replaced (ffa), not the last one sent (teams) */
        listening = true;
        setGm(':party', 'test');
        const again = sent.length === 3 && sent[2].mode === 'party' && sent[2].previous === 'ffa';
        /* only the colon differs: written, no event */
        const colon = setGm('party', 'test') === true && lm.gameMode === 'party' && sent.length === 3;
        /* the copies alone: master's / the application's (or the given holder's), legendmod and the events untouched */
        const holder = { gameMode: ':ffa' };
        setGm.copy(':teams', 'master');
        setGm.copy(':experimental', 'app', holder);
        const copyOnly = sb.master.gameMode === ':teams' && holder.gameMode === ':experimental' && sb.application.gameMode === ':teams' &&
            lm.gameMode === 'party' && sent.length === 3;
        const lwOn = setLw(true, 'test') && lm.isLegendWorld === true && setLw(true, 'test') === false;
        const other = { isLegendWorld: true };
        const lwConn = setLw(false, 'close', other) && other.isLegendWorld === false && lm.isLegendWorld === true;
        check('STATE-5 / STATE-7: lmSetGameMode writes legendmod.gameMode and the named copies with one gameModeChange per change (none for the same mode or without a listener); lmSetLegendWorld writes legendmod\'s or the given connection\'s isLegendWorld',
            one && same && copies && quiet && again && colon && copyOnly && lwOn && lwConn, JSON.stringify({ one, same, copies, quiet, again, colon, copyOnly, lwOn, lwConn, sent }));
    }

    /* 6. AUTH-01 / AUTH-REALM11: the realm refuses a logged-in player (reason 11; owner report: Facebook,
     * EU-London FFA, every server of the region refused it until a logout). A token the realm refused is
     * never sent again: 1st refusal -> silent refresh and one reconnect with the fresh token; refused again
     * -> exactly one quiet logout (one toast) and one guest reconnect; a guest refusal after it stops (no
     * loop). Before, the same token went to the one recovery arena and to every later Join. */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':ffa';
        h.m.context = 'facebook';
        h.m.accessToken = 'refused-fb';
        h.s.loggedIn = true;
        h.storage.set('storeObjectInfo', JSON.stringify({ loginIntent: '1', context: 'facebook', userInfo: {} }));
        const sentTokens: string[] = [];
        h.s.core.sendFbToken = (t?: string) => { if (t) sentTokens.push(t); };
        const dc = () => {
            h.advance(600);   /* findServer runs at most every 500 ms */
            h.s._lmLastDisconnect = { reason: 11, time: h.now(), ws: h.s.legendmod.ws, socket: h.s.legendmod.socket, connectSeq: 1 };
            h.m.onDisconnect({ ws: h.s.legendmod.ws, socket: h.s.legendmod.socket, connectSeq: 1 });
        };
        dc();
        const refreshAsked = h.fbGetLoginCalls.length === 1 && h.fbGetLoginCalls[0].force === true;
        h.m.login();
        check('AUTH-REALM11: 1st reason 11 with a token: the refused token is dropped (never sent again), one silent refresh, no reconnect and no toast yet',
            refreshAsked && h.m.accessToken === null && !sentTokens.length && h.xhrs.length === 0 && h.toasts.length === 0,
            JSON.stringify({ refreshAsked, tok: h.m.accessToken, sentTokens, xhrs: h.xhrs.length, toasts: h.toasts }));
        h.fbRefresh('fresh-fb');
        const oneFind = h.xhrs.length === 1 && h.xhrs[0].key === 'v4/findServer';
        h.xhrs[0].okCb({ endpoints: { https: 'arena-2.agar.io:443' } });
        h.m.onConnect();
        h.m.login();
        check('AUTH-REALM11: the refresh brings a fresh token: one reconnect (findServer, same region and mode) whose login sends the fresh token',
            oneFind && h.coreConnects.indexOf('wss://arena-2.agar.io:443') >= 0 && sentTokens.join() === 'fresh-fb' && h.s.loggedIn === true && h.toasts.length === 0,
            JSON.stringify({ xhrs: h.xhrs.map((x) => x.key), connects: h.coreConnects, sentTokens, toasts: h.toasts }));
        /* refused again, while an auto-login retry chain runs (that guard blocks the SDK's logouts) */
        h.s._lwAuthRetrying = true;
        dc();
        h.s._lwAuthRetrying = false;
        const guestToasts = h.toasts.filter((t) => t.msg.indexOf('logged out and joined as guest') >= 0);
        check('AUTH-REALM11: 2nd reason 11 (the fresh token refused too): exactly one quiet logout (no "Logged out!"), one toast, one guest reconnect, no 2nd refresh',
            h.m.accessToken === null && h.m.context === '' && !h.s.loggedIn && !h.storage.has('storeObjectInfo') &&
            h.toasts.length === 1 && guestToasts.length === 1 && guestToasts[0].kind === 'warning' &&
            h.xhrs.length === 2 && h.xhrs[1].key === 'v4/findServer' && h.fbGetLoginCalls.length === 1,
            JSON.stringify({ tok: h.m.accessToken, ctx: h.m.context, toasts: h.toasts, xhrs: h.xhrs.length, refreshes: h.fbGetLoginCalls.length }));
        h.xhrs[1].okCb({ endpoints: { https: 'arena-3.agar.io:443' } });
        h.m.onConnect();
        h.m.login();
        const guestLogin = sentTokens.join() === 'fresh-fb' && h.coreConnects.indexOf('wss://arena-3.agar.io:443') >= 0;
        for (let i = 0; i < 4; i++) dc();
        h.advance(60000);
        check('AUTH-REALM11: the guest join sends no token; refused again it stops (one stop toast; no further findServer, refresh or logout: no loop)',
            guestLogin && h.xhrs.length === 2 && h.fbGetLoginCalls.length === 1 && h.m._lmFindGaveUp === true &&
            h.toasts.length === 2 && h.toasts[1].msg.indexOf('Not authorized by realm') >= 0 && h.toasts[1].msg.indexOf('Could not find a server') >= 0,
            JSON.stringify({ sentTokens, xhrs: h.xhrs.length, toasts: h.toasts }));
        check('AUTH-01: Play is unlocked in a recoverable UI state after the stop', h.playBlock() === '');
        h.toasts.length = 0;

        /* Spectate retry after give-up works once and clears _lmFindGaveUp; explicit setRegion resets episode */
        const x0 = h.xhrs.length;
        h.m.spectate();
        check('AUTH-01/P2: Spectate after reason-11 give-up clears _lmFindGaveUp and triggers reconnect once',
            h.xhrs.length === x0 + 1 && !h.m._lmFindGaveUp && h.coreSpectates.length === 1);
        h.m.spectate();
        check('    ... a second Spectate does not trigger another reconnect', h.xhrs.length === x0 + 1);

        /* Guest reason-11 refusal distinguishes guest fallback (noServer) from auth denial */
        h.advance(600);
        h.m.setRegion('US-Atlanta', false);
        h.m.context = '';
        h.m.accessToken = null;
        h.s.loggedIn = false;
        h.toasts.length = 0;
        const gx0 = h.xhrs.length;
        for (let i = 0; i < 3; i++) {
            h.s._lmLastDisconnect = { reason: 11, time: h.now() };
            h.m.onDisconnect();
        }
        check('AUTH-01: setRegion resets episode; guest reason-11 tries once then stops with guest noServer toast',
            h.xhrs.length === gx0 + 1 && h.m._lmFindGaveUp === true && h.toasts.length === 1 && h.toasts[0].msg.indexOf('Could not find a server') >= 0,
            JSON.stringify({ xhrs: h.xhrs.length - gx0, toasts: h.toasts }));
    }

    /* 6b. AUTH-REALM11: no fresh token (the refresh fails, or the SDK never answers: 15 s) -> the quiet
     * logout and one guest reconnect at once; a refusal recorded for another socket (a multibox unit's, or
     * an older one) neither refreshes nor logs out the main player. */
    {
        const mk = () => {
            const h = createMasterHarness();
            h.m.region = 'EU-London'; h.m.gameMode = ':ffa'; h.m.context = 'facebook'; h.m.accessToken = 'refused-fb'; h.s.loggedIn = true;
            h.s._lmLastDisconnect = { reason: 11, time: h.now() };
            h.m.onDisconnect();
            return h;
        };
        const guestNow = (h: ReturnType<typeof createMasterHarness>) => h.m.accessToken === null && h.m.context === '' && h.s.loggedIn === false &&
            h.toasts.length === 1 && h.toasts[0].msg.indexOf('logged out and joined as guest') >= 0 && h.xhrs.length === 1 && h.xhrs[0].key === 'v4/findServer';
        const a = mk();
        a.fbRefresh();
        const b = mk();
        b.advance(14000);
        const waiting = b.xhrs.length === 0 && b.toasts.length === 0;
        b.advance(1500);
        b.fbRefresh('too-late-fb');
        check('AUTH-REALM11: the refresh fails -> one quiet logout, one toast, one guest reconnect; an SDK that never answers -> the same after 15 s (a late answer changes nothing)',
            guestNow(a) && waiting && guestNow(b) && b.m.accessToken === null, JSON.stringify({ a: a.toasts, b: b.toasts, bx: b.xhrs.length, bt: b.m.accessToken }));
        /* FB.getLoginStatus answers with the token it holds until it expires: the refused one again is no fresh token */
        const same = mk();
        same.fbRefresh('refused-fb');
        check('AUTH-REALM11: the refresh answers with the refused token itself -> it is never sent again: the quiet logout and one guest reconnect at once',
            guestNow(same), JSON.stringify({ toasts: same.toasts, xhrs: same.xhrs.length, tok: same.m.accessToken }));
        const u = createMasterHarness();
        u.m.region = 'EU-London'; u.m.context = 'facebook'; u.m.accessToken = 'p1-fb'; u.s.loggedIn = true;
        u.s._lmLastDisconnect = { reason: 11, time: u.now(), ws: 'wss://unit.agar.io', socket: { id: 'unit' }, connectSeq: 7 };
        u.m.onDisconnect({ ws: 'wss://main.agar.io', socket: { id: 'main' }, connectSeq: 3 });
        check('AUTH-REALM11: a reason 11 recorded for another socket (a unit\'s) does not refresh or log out P1',
            u.fbGetLoginCalls.length === 0 && u.m.accessToken === 'p1-fb' && u.m.context === 'facebook' && u.s.loggedIn === true &&
            !u.toasts.some((t) => t.msg.indexOf('joined as guest') >= 0), JSON.stringify({ refreshes: u.fbGetLoginCalls.length, tok: u.m.accessToken, toasts: u.toasts }));
    }

    /* Mobile NetworkInformation is just a hint to the same guarded recovery owners.
     * Unchanged transport, native shell, desktop, hidden and offline states do not trigger it. */
    {
        const source = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'profiler.js'), 'utf8');
        const prefix = source.slice(0, source.indexOf('    /* Protocol inventory')) + '\n})();';
        let now = 10000, calls = 0;
        const handlers: Record<string, () => void> = {};
        const connection = { type: 'wifi', effectiveType: '4g', addEventListener(_n: string, f: () => void) { handlers.change = f; } };
        const c = { legendmod: { _lmReopenLost() { calls++; } }, application: {},
            master: { _lmNetworkBack() { calls++; } }, Spect: Object.assign(function () { }, { _lmNetworkBack() { calls++; } }),
            LM_IS_MOBILE: true, lmxNative: undefined as object | undefined, document: { hidden: false },
            navigator: { connection, onLine: true }, Date: { now: () => now },
            addEventListener(n: string, f: () => void) { handlers[n] = f; }, console,
            window: null as unknown };
        c.window = c;
        vm.runInNewContext(prefix, c);
        handlers.change!(); const unchanged = calls === 0;
        connection.type = 'cellular'; handlers.change!(); const mobile = calls === 3;
        connection.type = 'wifi'; now += 100; handlers.change!(); const limited = calls === 3;
        now += 2000; c.document.hidden = true; connection.type = 'cellular'; handlers.change!();
        c.document.hidden = false; c.lmxNative = {}; connection.type = 'wifi'; handlers.change!();
        c.lmxNative = undefined; c.navigator.onLine = false; connection.type = 'cellular'; handlers.change!();
        c.navigator.onLine = true; c.LM_IS_MOBILE = false; connection.type = 'wifi'; handlers.change!();
        const ignored = calls === 3;
        handlers.online!();
        check('mobile handover: changed transport calls existing owners once; unchanged, rapid, hidden, native, offline, desktop hints ignored; normal online still works',
            unchanged && mobile && limited && ignored && calls === 6, calls);
    }
    /* 6n. The network away and back on agar.io (a Wi-Fi drop, a phone between networks). While the device is
     * offline (navigator.onLine false) a reconnect fails at once: it counted toward the new arena (after 2) and
     * the give-up (after 8), so after a short outage P1 was in a random arena of the region or on the
     * "keeps dropping" toast, and 'online' reopened only private servers. Now: offline failures are not
     * counted (one quiet retry per 15 s, the same arena), and the real 'online' listener (profiler.js)
     * reconnects P1 to the same arena through master's reconnect (master._lmNetworkBack), once, only from
     * reconnect-wait / gave-up; a connection the player started meanwhile is left alone. */
    {
        const ARENA = 'wss://arena-1.agar.io:443';
        const errs: string[] = [];
        const mk = () => {
            const h = createMasterHarness();
            h.m.region = 'EU-London'; h.m.gameMode = ':ffa'; h.m.serverIP = 'arena-1.agar.io:443'; h.m.ws = ARENA;
            h.s.legendmod.ws = ARENA; h.s.legendmod._lmConnState = 'reconnect-wait'; h.s.legendmod._lmReopenLost = () => false;
            h.m._lastConnectAt = h.now();
            h.s.navigator = { onLine: true };
            const online = (new Function('scope', 'with (scope) { return function () {' + onlineBody + '}; }') as (sc: unknown) => () => void)(
                new Proxy({ LM: h.s.legendmod, window: h.s, console: { log() { }, warn() { }, error: (...a: unknown[]) => errs.push(a.join(' ')) } } as Record<string, unknown>,
                    { has: () => true, get: (t, k) => (k === Symbol.unscopables ? undefined : typeof k === 'string' ? t[k] : undefined) }));
            return { h, online, offline: (v: boolean) => { (h.s.navigator as { onLine: boolean }).onLine = !v; } };
        };
        /* 12 drops while offline, 16 s apart */
        const a = mk();
        a.offline(true);
        for (let i = 0; i < 12; i++) { a.h.m.onDisconnect(); a.h.advance(16000); }
        const sameArena = a.h.coreConnects.length === 12 && a.h.coreConnects.every((u) => u === ARENA);
        check('network: 12 drops while offline count no failure: no new arena (no findServer), no give-up or toast, one quiet retry of the same arena per drop',
            sameArena && a.h.xhrs.length === 0 && !a.h.m._unexpectedFails && a.h.m._lmFindGaveUp !== true && a.h.toasts.length === 0 && a.h.timers.length <= 1,
            JSON.stringify({ connects: a.h.coreConnects, xhrs: a.h.xhrs.map((x) => x.key), fails: a.h.m._unexpectedFails, gaveUp: a.h.m._lmFindGaveUp, toasts: a.h.toasts.length, timers: a.h.timers.length }));
        /* the network back 3 s into the next quiet retry's wait: P1 reconnects to that arena at once, the quiet retry is cancelled */
        a.h.m.onDisconnect(); a.h.advance(3000);
        const c0 = a.h.coreConnects.length;
        a.offline(false); a.online();
        const atOnce = a.h.coreConnects.length === c0 + 1 && a.h.coreConnects[c0] === ARENA;
        a.h.advance(60000);
        const noLate = a.h.coreConnects.length === c0 + 1;
        a.online();
        check("network: 'online' reconnects P1 to the same arena at once, once (the pending retry cancelled; a second 'online' connects nothing)",
            atOnce && noLate && a.h.coreConnects.length === c0 + 1 && !errs.length, JSON.stringify({ connects: a.h.coreConnects.slice(c0), errs }));
        /* a healthy connection, a connect on its way, the player gone idle or into Practice: nothing */
        const b = mk(); b.h.s.legendmod._lmConnState = 'open'; b.online();
        const c = mk(); c.offline(true); c.h.m.onDisconnect(); c.offline(false);
        const cBefore = c.h.coreConnects.length, states = ['connecting', 'handshaking', 'open', 'idle', 'practice', 'replay'];
        states.forEach((st) => { c.h.s.legendmod._lmConnState = st; c.online(); });
        check("network: 'online' leaves an open or connecting main socket, an idle connection, Practice and a replay alone",
            b.h.coreConnects.length === 0 && c.h.coreConnects.length === cBefore && !c.h.xhrs.length, JSON.stringify({ b: b.h.coreConnects, c: c.h.coreConnects.slice(cBefore) }));
        /* gave up during the outage (findServer's 3 or the realm watchdog): 'online' reconnects that arena with a new budget */
        const d = mk(); d.offline(true); d.h.m.onDisconnect(); d.offline(false);
        d.h.m._lmFindGaveUp = true; d.h.s.legendmod._lmConnState = 'gave-up';
        const d0 = d.h.coreConnects.length; d.online();
        check("network: given up after an offline failure: 'online' reconnects the same arena and clears the give-up",
            d.h.coreConnects.length === d0 + 1 && d.h.coreConnects[d0] === ARENA && !(d.h.m as { _lmFindGaveUp?: boolean })._lmFindGaveUp, JSON.stringify(d.h.coreConnects.slice(d0)));
        /* the player picked another server meanwhile (core.connect -> master._lmSupersede): 'online' leaves it to that connection */
        const e = mk(); e.offline(true); e.h.m.onDisconnect(); e.offline(false);
        e.h.s.core.connect(EL); const e0 = e.h.coreConnects.length; e.h.s.legendmod._lmConnState = 'reconnect-wait';
        e.online(); e.h.advance(60000);
        check("network: a server the player picked during the outage: 'online' does not take P1 back to the agar.io arena",
            e.h.coreConnects.length === e0 && e.h.coreConnects[e0 - 1] === EL, JSON.stringify(e.h.coreConnects));
        /* findServer failing offline: not counted toward its 3 (no "Could not find a server") */
        const f = mk(); f.offline(true); f.h.m.serverIP = ''; f.h.m.reconnect(false, 'test');
        for (let i = 0; i < 6; i++) { const x = f.h.xhrs[f.h.xhrs.length - 1]; x.errCb(); f.h.advance(31000); }
        check('network: findServer failing while offline is not counted: retries on (bounded backoff), no give-up or toast',
            f.h.xhrs.length === 7 && f.h.m._lmFindGaveUp !== true && f.h.toasts.length === 0 && f.h.m._lmNetDown === true,
            JSON.stringify({ xhrs: f.h.xhrs.length, gaveUp: f.h.m._lmFindGaveUp, toasts: f.h.toasts.length }));
    }
    /* the same in LM's state: master's quiet offline retry (no failure counted, a new _lmDropTimer) is
     * reconnect-wait at the end of onClose, so 'online' finds it (it was idle: nothing to reconnect) */
    {
        const w = world({ loggedIn: false });
        const fake = { connectionGeneration: 1, _unexpectedFails: 0, _lmRealmTimer: null, _lmFindGaveUp: false, _lmDropTimer: null as number | null, onDisconnect(this: { _lmDropTimer: number | null }) { this._lmDropTimer = 99; } };
        w.win.master = fake;
        w.LM.connect(AG); w.LM.integrity = true; const s = w.LM.socket!; s.readyState = 1; s.readyState = 3; s.onclose!({ code: 1006 });
        check('network: master\'s offline retry (no failure counted) leaves the main connection in reconnect-wait', w.LM._lmConnState === 'reconnect-wait', w.LM._lmConnState);
    }

    /* 6d. AUTH-REALM11 through the page's real logout: agar-auth.js wraps window.logout (account reset,
     * its own guest reconnect, its "unexpected logout" retry chain). The realm logout goes through it as
     * an intended one although an auto-login retry runs, keeps the caller's _lmQuietLogout (one toast:
     * the realm one, no "Logged out!") and makes no reconnect of its own: master's guest findServer is
     * the only one. */
    {
        const authJs = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
        const piece = (from: string) => { const a = authJs.indexOf(from), b = authJs.indexOf('\n    };', a); if (a < 0 || b < 0) throw new Error('agar-auth.js: ' + from + ' not found'); return authJs.slice(a, b + '\n    };'.length); };
        const wrapSrc = piece('    window._lmHasLoginSession = function') + '\n' + piece('    var _origLogout = window.logout;');
        const h = createMasterHarness();
        h.m.region = 'EU-London'; h.m.gameMode = ':ffa'; h.m.context = 'facebook'; h.m.accessToken = 'refused-fb'; h.s.loggedIn = true;
        /* the account's agar.io level and XP (the profile sync falls back to them for a guest) */
        h.s.agarioLEVEL = 57; h.s.agarioXP = 1200; h.s.agarioNextXP = 5000;
        const doc = { getElementById: () => null, dispatchEvent() { } };
        h.s._lwResetAuthState = () => { };
        vm.runInNewContext(wrapSrc, { window: h.s, document: doc, localStorage: h.s.localStorage, legendmod: h.s.legendmod, console: h.s.console,
            toastr: h.s.toastr, setTimeout: h.s.setTimeout, MAX_LOGIN_RETRIES: 3, _lmG1tag: () => '', CustomEvent: function CustomEvent() { } });
        const dc = () => { h.advance(600); h.s._lmLastDisconnect = { reason: 11, time: h.now() }; h.m.onDisconnect(); };
        dc();
        h.fbRefresh('fresh-fb');
        h.xhrs[0].okCb({ endpoints: { https: 'arena-w1.agar.io:443' } });
        h.m.onConnect();
        const connects0 = h.coreConnects.length;
        h.s._lwAuthRetrying = true;
        dc();
        check('AUTH-REALM11: through agar-auth\'s logout wrapper: an intended logout during an auto-login retry, one toast (no "Logged out!"), master\'s one guest findServer and no reconnect of the wrapper',
            h.m.accessToken === null && h.m.context === '' && !h.s.loggedIn && h.s._lwAuthRetrying === false &&
            h.toasts.length === 1 && h.toasts[0].msg.indexOf('joined as guest') >= 0 &&
            h.xhrs.length === 2 && h.coreConnects.length === connects0 && h.s._isUserManualLogout === false && h.s._lmQuietLogout === false,
            JSON.stringify({ tok: h.m.accessToken, ctx: h.m.context, retrying: h.s._lwAuthRetrying, toasts: h.toasts, xhrs: h.xhrs.length, connects: h.coreConnects.slice(connects0) }));
        check('    ... the logout forgets the account\'s agar.io level and XP (the guest\'s XP bar showed the old level again)',
            h.s.agarioLEVEL === 0 && h.s.agarioXP === 0 && h.s.agarioNextXP === 0, JSON.stringify({ level: h.s.agarioLEVEL, xp: h.s.agarioXP, next: h.s.agarioNextXP }));
    }

    /* 6c. AUTH-REALM11: after a realm stop every Join the player makes starts a new episode (tries and
     * toast reset): its refusal gets its one recovery server and is reported again, never silently. The
     * Reconnect button (gameServerReconnect) and a token / address Join of the arena master.ws already
     * names (core.connect does not supersede that one) did not reset it: the next refusal stopped at once
     * and its toast was skipped as already shown. A new login after the logout gets the refresh again. */
    {
        const sessSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-server-session.js'), 'utf8').replace(/\r\n/g, '\n');
        const joinSrc = sourceAst.symbols(sessSrc, 'app-server-session.js').through('gameServerConnect', 'gameServerReconnect');
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':ffa';
        h.s.legendmod.integrity = true;
        const app: { gameServerConnect(ws: string): void; gameServerReconnect(): void } = vm.runInNewContext('({' + joinSrc + '})',
            { window: h.s, legendmod: h.s.legendmod, $: h.s.$, console: h.s.console, clearTimeout: h.s.clearTimeout, _lmTokenBoxDone() { } });
        /* findServer runs at most every 500 ms (else it waits on a timer): each step 600 ms apart */
        const dc = () => { h.advance(600); h.s._lmLastDisconnect = { reason: 11, time: h.now() }; h.m.onDisconnect(); };
        const answer = (host: string) => { const x = h.xhrs[h.xhrs.length - 1]; x.okCb({ endpoints: { https: host } }); h.m.onConnect(); h.advance(600); };
        /* a guest stop: one recovery server, refused again -> one toast */
        dc(); answer('arena-a.agar.io:443'); dc();
        const stopped = h.m._lmFindGaveUp === true && h.toasts.length === 1;
        const episode = (join: () => void, host: string) => {
            const t0 = h.toasts.length, x0 = h.xhrs.length;
            h.advance(600);
            join();
            if (h.xhrs.length > x0) answer(host);
            dc();
            const recovered = h.xhrs.length > x0 && h.m._lmFindGaveUp !== true;
            if (h.xhrs.length > x0 && h.m._lmFindGaveUp !== true) answer('recovery-' + host);
            dc();
            return { recovered, toast: h.toasts.length === t0 + 1 && h.toasts[h.toasts.length - 1].msg.indexOf('Not authorized by realm') >= 0, gaveUp: h.m._lmFindGaveUp === true };
        };
        const play = episode(() => { h.m.setNick(); }, 'arena-play.agar.io:443');
        const button = episode(() => { app.gameServerReconnect(); }, 'arena-button.agar.io:443');
        const sameWs = String(h.m.ws);
        const sameJoin = episode(() => { app.gameServerConnect(sameWs); }, 'arena-same.agar.io:443');
        check('AUTH-REALM11: after a stop, Play, the Reconnect button and a Join of the same arena (master.ws) each start fresh: the refusal gets one recovery server and its own toast',
            stopped && play.recovered && play.toast && play.gaveUp && button.recovered && button.toast && button.gaveUp && sameJoin.recovered && sameJoin.toast && sameJoin.gaveUp,
            JSON.stringify({ stopped, play, button, sameJoin, toasts: h.toasts.map((t) => t.msg) }));
        /* logged in again after the realm logout: a Join refused starts with the refresh again */
        h.m.context = 'facebook';
        h.m.accessToken = 'new-login-fb';
        h.s.loggedIn = true;
        const r0 = h.fbGetLoginCalls.length;
        app.gameServerConnect(String(h.m.ws));
        dc();
        check('    ... a new login after the realm logout: its refusal is refreshed again (new episode), the refused token dropped',
            h.fbGetLoginCalls.length === r0 + 1 && h.m.accessToken === null, JSON.stringify({ refreshes: h.fbGetLoginCalls.length - r0, tok: h.m.accessToken }));
    }

    /* 7. Direct join regression: logout() + reconnect(true) returns to current direct arena instead of stale serverIP */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.serverIP = 'old-arena.agar.io:443';
        h.m.ws = 'wss://old-arena.agar.io:443';
        h.m.context = 'facebook';
        h.m.accessToken = 'tok-direct';
        h.s.core.connect('wss://direct.agar.io:443');
        h.coreConnects.length = 0;
        /* Queue a delayed unexpected disconnect callback before logout */
        h.m._lastConnectAt = h.now();
        h.m._unexpectedFails = 2;
        h.m.onDisconnect();
        h.m.logout();
        const r = h.m.reconnect(true, 'logout');
        h.advance(5000);
        check('Direct join: logout + reconnect(true) opens wss://direct instead of stale serverIP and clears token cleanly',
            r === true && h.coreConnects.join() === 'wss://direct.agar.io:443' && h.m.accessToken === null && h.s.loggedIn === false,
            JSON.stringify(h.coreConnects));
        /* Website / Private early returns */
        h.s.legendModFromWebsite = true;
        check('Reconnect returns false cleanly on legendModFromWebsite', h.m.reconnect(true) === false);
        h.s.legendModFromWebsite = false;
        h.m.region = 'Private';
        check('Reconnect returns false cleanly on Private region', h.m.reconnect(true) === false);
    }

    /* 7b. (4d's Practice flow with the real master) Practice started while master's agar.io recovery is
     * pending: the backoff of doReconnect, a findServer in flight, the realm (reason 11) retry. The real
     * cancel block of practice.js start(); none of them may connect afterwards (that tore Practice down
     * and dropped the player into an arena). The same supersede as core.connect (master._lmSupersede). */
    {
        const prSrc = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'practice.js'), 'utf8').replace(/\r\n/g, '\n');
        const cancel = sourceAst.symbols(prSrc, 'practice.js').members('if(window.master&&typeof window.master._lmSupersede===\'function\')', 'if(tok)');
        const practiceStart = (h: ReturnType<typeof createMasterHarness>) =>
            (new Function('l', 'window', 'document', cancel) as (l: unknown, w2: unknown, d: unknown) => void)(h.s.legendmod, h.s, { getElementById: () => null });
        const settle = (h: ReturnType<typeof createMasterHarness>): void => {
            for (let i = 0; i < 5; i++) { h.advance(60000); h.xhrs.splice(0).forEach((x) => x.okCb({ endpoints: { https: 'arena-new.agar.io:443' } })); }
        };
        const mk = () => { const h = createMasterHarness(); h.m.region = 'EU-London'; h.m.gameMode = ':ffa'; h.m._lastConnectAt = h.now(); return h; };
        /* backoff: the 3rd drop in a row waits 2 s before it reconnects */
        const a = mk();
        for (let i = 0; i < 3; i++) { a.m.onDisconnect(); if (i < 2) { a.xhrs.splice(0).forEach((x) => x.okCb({ endpoints: { https: 'arena-' + i + '.agar.io:443' } })); a.m._lastConnectAt = a.now(); } }
        const backoffPending = a.timers.length > 0;
        a.coreConnects.length = 0; practiceStart(a); settle(a);
        /* a findServer of the 1st drop still waiting for its answer */
        const b = mk(); b.m.onDisconnect();
        const inFlight = b.xhrs.length === 1;
        b.coreConnects.length = 0; practiceStart(b); b.xhrs.splice(0).forEach((x) => x.okCb({ endpoints: { https: 'arena-late.agar.io:443' } })); settle(b);
        /* reason 11: one recovery server and the 45 s realm watchdog */
        const c = mk(); c.s._lmLastDisconnect = { reason: 11, time: c.now() }; c.m.onDisconnect();
        const realmArmed = !!c.m._lmRealmTimer;
        c.coreConnects.length = 0; c.toasts.length = 0; practiceStart(c); settle(c);
        check('Practice start with master\'s reconnect pending (backoff, findServer in flight, realm retry): nothing connects to agar.io afterwards',
            backoffPending && inFlight && realmArmed && !a.coreConnects.length && !b.coreConnects.length && !c.coreConnects.length,
            JSON.stringify({ backoffPending, inFlight, realmArmed, a: a.coreConnects, b: b.coreConnects, c: c.coreConnects }));
        check('    ... and master shows no give-up (Play stays usable after Practice)', !c.m._lmFindGaveUp && !c.toasts.length && !a.m._lmFindGaveUp, JSON.stringify(c.toasts));
    }

    /* 8. Party mode reason 11: rejoins existing party once without overwriting partyToken or calling findServer */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':party';
        h.m.partyToken = 'PARTY_TEST';
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        const after1 = h.xhrs.map((x) => x.key + ':' + h.m.partyToken);
        if (h.xhrs[0]) h.xhrs[0].okCb({ status: 'ok', endpoints: { https: 'party-2.agar.io:443' } });
        h.m.onConnect();
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        check('Party reason 11: calls getToken rejoin (not findServer), preserves PARTY_TEST, and stops on 2nd rejection',
            after1.length === 1 && after1[0] === 'v4/getToken:PARTY_TEST' && h.xhrs.length === 1 && h.m.partyToken === 'PARTY_TEST' && h.m._lmFindGaveUp === true,
            JSON.stringify({ xhrs: h.xhrs.map((x) => x.key), token: h.m.partyToken, gaveUp: h.m._lmFindGaveUp }));
    }

    /* 9. AUTH-05: Stale Facebook (startup getLoginStatus, FB.login, /me, /me/picture), GIS, gapi, and refreshSocialToken callbacks cannot undo logout */
    {
        /* the saved Facebook login is there at load: the harness's FB is in the page, so master-oauth.js runs its
         * init at once (AUTH-FB-LOGIN); the SDK calling fbAsyncInit afterwards checks nothing twice */
        const h = createMasterHarness({ gisHost: 'www.legendmod.ml', stored: { loginIntent: '1', context: 'facebook', userInfo: { picture: 'old.png' } } });
        h.s.fbAsyncInit!();
        const staleStartupCb = h.fbGetLoginCalls[0].cb;
        /* User clicks Facebook login (attempt 1), then logs out manually before callbacks complete */
        h.s.facebookLogin!();
        const stalePopupCb = h.fbLoginCalls[0].cb;
        h.s._isUserManualLogout = true;
        h.s.logout!();
        h.s._isUserManualLogout = false;
        staleStartupCb({ status: 'connected', authResponse: { accessToken: 'stale-startup-fb' } });
        stalePopupCb({ status: 'connected', authResponse: { accessToken: 'stale-popup-fb' } });
        check('AUTH-05 (FB): stale startup getLoginStatus & FB.login after logout cannot restore token or UI',
            h.m.accessToken === null && h.m.context === '' && h.s.loggedIn === false && h.domAttrs['#helloContainer:data-logged-in'] === '0');

        /* Same-provider FB re-login: older /me/picture & /me callbacks from attempt A must not overwrite attempt B */
        h.s.facebookLogin!();
        const fbA = h.fbLoginCalls[1].cb;
        fbA({ status: 'connected', authResponse: { accessToken: 'fb-A' } });
        const picCbA = h.fbApiCalls.find((c) => c.ep.indexOf('/me/picture') === 0)!.cb;
        const meCbA = h.fbApiCalls.find((c) => c.ep === '/me')!.cb;
        h.fbApiCalls.length = 0;
        h.s.facebookLogin!();
        h.fbLoginCalls[2].cb({ status: 'connected', authResponse: { accessToken: 'fb-B' } });
        picCbA({ data: { url: 'https://stale-A.png' } });
        meCbA({ id: 'oldA', first_name: 'OldA' });
        check('AUTH-05 (FB same-provider re-login): stale /me and /me/picture from attempt A ignored after attempt B',
            h.m.accessToken === 'fb-B' && !h.picSrcs.includes('https://stale-A.png') && h.elemMap['#UserProfileUID1'].value !== 'oldA');

        /* GIS silent/click callbacks & refreshSocialToken after logout */
        h.s.gapiAsyncInit!();
        h.s._lastScript!.onload!();
        const gisCfg = h.getGisCfg()!;
        h.elemMap['gplusLogin'].listeners.click[0]();
        h.s._isUserManualLogout = true;
        h.s.logout!();
        h.s._isUserManualLogout = false;
        gisCfg.callback({ credential: 'stale-gis-jwt' });
        check('AUTH-05 (GIS): stale Google One-Tap callback after logout cannot restore session',
            h.m.accessToken === null && h.s.loggedIn === false && h.m.context === '');

        /* refreshSocialToken in-flight during logout must invoke cb(false) and not restore accessToken */
        h.m.context = 'facebook';
        h.m.accessToken = 'live-tok';
        let refreshResult = null as boolean | null;
        h.fbGetLoginCalls.length = 0;
        h.m.refreshSocialToken(true, (ok) => { refreshResult = ok; });
        const staleRefreshCb = h.fbGetLoginCalls[0].cb;
        h.m.logout();
        staleRefreshCb({ status: 'connected', authResponse: { accessToken: 'zombie-tok' } });
        check('AUTH-05 (refreshSocialToken): stale FB refresh after logout returns false and does not restore token',
            refreshResult === false && h.m.accessToken === null);
    }

    /* 10. Scoped _lmLastDisconnect: disconnect record from another socket/connectSeq is ignored */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.serverIP = 'arena-keep.agar.io:443';
        h.s._lmLastDisconnect = { reason: 11, time: h.now(), ws: 'wss://old.agar.io', socket: { id: 1 }, connectSeq: 1 };
        h.m.onDisconnect({ ws: 'wss://new.agar.io', socket: { id: 2 }, connectSeq: 2 });
        check('Scoped _lmLastDisconnect: mismatching connectSeq/socket does not trigger reason-11 recovery',
            h.m._lmRealmTries === 0 && !h.m._lmFindGaveUp && h.m.ws === 'wss://arena-keep.agar.io:443',
            JSON.stringify({ tries: h.m._lmRealmTries, gaveUp: h.m._lmFindGaveUp, ws: h.m.ws }));
    }

    /* 11. Reason 14/15: refreshSocialToken survives doReconnect's connectionGeneration bump, while logout still blocks it */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.serverIP = 'arena-14.agar.io:443';
        h.m.context = 'facebook';
        h.m.accessToken = 'expired-tok';
        h.s._lmLastDisconnect = { reason: 14, time: h.now() };
        const genBefore = h.m.connectionGeneration;
        h.m.onDisconnect();
        const genAfter = h.m.connectionGeneration;
        const droppedWhile = h.m._lmTokenDropped;
        h.fbGetLoginCalls[0].cb({ status: 'connected', authResponse: { accessToken: 'fresh-fb-tok' } });
        check('Reason 14 refresh: the dropped token is kept as the main account while the refresh runs (spect/mb-login.js gives it to no unit), released by its answer',
            droppedWhile === 'expired-tok' && h.m._lmTokenDropped === null, JSON.stringify({ droppedWhile, after: h.m._lmTokenDropped }));
        check('Reason 14 refresh: succeeds even after immediate doReconnect bumped connectionGeneration',
            genAfter > genBefore && h.m.accessToken === 'fresh-fb-tok' && h.s.loggedIn === true,
            JSON.stringify({ genBefore, genAfter, tok: h.m.accessToken, loggedIn: h.s.loggedIn }));

        h.s._lmLastDisconnect = { reason: 15, time: h.now() };
        h.m.onDisconnect();
        const cbAfterLogout = h.fbGetLoginCalls[1].cb;
        h.m.logout();
        cbAfterLogout({ status: 'connected', authResponse: { accessToken: 'post-logout-tok' } });
        check('Reason 15 refresh: still blocked if logout increments authGeneration before FB resolves',
            h.m.accessToken === null && h.s.loggedIn === false);

        h.m.context = 'facebook';
        h.m.accessToken = 'expired-again';
        h.s._lmLastDisconnect = { reason: 14, time: h.now() };
        h.m.onDisconnect();
        h.fbGetLoginCalls[h.fbGetLoginCalls.length - 1].cb({ status: 'unknown' });
        check('Reason 14 refresh failed: the provider no longer counts as logged in (context cleared), one warning',
            h.m.accessToken === null && h.m.context === '' && h.toasts.some((t) => t.kind === 'warning'), JSON.stringify(h.toasts));
    }

    /* 11a. Reason 14 refresh that never answers (FB.getLoginStatus never calls back): the dropped token stops
     * counting as the main account after the forced-refresh bound (15 s), so spect/mb-login.js lmMbAccMainId
     * (the real file) falls back to ''; it stayed until the logout */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.serverIP = 'arena-14.agar.io:443';
        h.m.context = 'facebook';
        h.m.accessToken = 'hung-tok';
        h.m._lmFbUserId = '42';
        const mbSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8');
        const mbCtx: Record<string, unknown> = {
            master: h.m, console, JSON, Date, Math, Array, Number, isFinite, setInterval() { return 0; }, setTimeout() { return 0; }, clearTimeout() { }, addEventListener() { },
            localStorage: { getItem: () => null, setItem() { }, removeItem() { } },
            document: { getElementById: () => null, addEventListener() { } }
        };
        mbCtx.window = mbCtx;
        vm.createContext(mbCtx);
        vm.runInContext(mbSrc, mbCtx);
        const mainId = mbCtx.lmMbAccMainId as () => string;
        h.s._lmLastDisconnect = { reason: 14, time: h.now() };
        h.m.onDisconnect();
        const asked = h.fbGetLoginCalls.length === 1;
        h.advance(14000);
        const before = { dropped: h.m._lmTokenDropped, id: mainId() };
        h.advance(1500);
        const after = { dropped: h.m._lmTokenDropped, id: mainId() };
        check('Reason 14 refresh that never answers: the dropped token is the main account for 15 s at most, then lmMbAccMainId falls back to \'\'',
            asked && before.dropped === 'hung-tok' && before.id === 'f:42' && after.dropped === null && after.id === '',
            JSON.stringify({ asked, before, after }));
    }

    /* 11b. Reason 12 (bad request; owner report 2026-12-07: the menu stayed logged in and the reconnect sent the
     * same login again): a logged-in player is logged out quietly (packet-dispatcher already showed the disconnect
     * toast, so master-client adds no second toast) and reconnects as a guest; a guest keeps the plain reconnect,
     * with no logout and no toast. */
    {
        const h = createMasterHarness();
        h.m.region = 'US-Atlanta';
        h.m.gameMode = ':ffa';
        h.m.serverIP = 'arena-12.agar.io:443';
        h.m.context = 'facebook';
        h.m.accessToken = 'fb-tok';
        h.s.loggedIn = true;
        h.storage.set('storeObjectInfo', JSON.stringify({ loginIntent: '1', context: 'facebook', userInfo: {} }));
        const sent: string[] = [];
        h.s.core.sendFbToken = (t?: string) => { if (t) sent.push(t); };
        const work0 = h.xhrs.length + h.coreConnects.length;
        h.s._lmLastDisconnect = { reason: 12, time: h.now() };
        h.m.onDisconnect();
        h.m.login();
        check('AUTH-12: reason 12 while logged in: one quiet logout (token, context, login state and stored account cleared), no second toast from master-client, one reconnect that sends no token',
            h.m.accessToken === null && h.m.context === '' && !h.s.loggedIn && !h.storage.has('storeObjectInfo') &&
            h.toasts.length === 0 &&
            h.xhrs.length + h.coreConnects.length > work0 && sent.length === 0 && h.fbGetLoginCalls.length === 0,
            JSON.stringify({ tok: h.m.accessToken, ctx: h.m.context, loggedIn: h.s.loggedIn, toasts: h.toasts, xhrs: h.xhrs.length, connects: h.coreConnects, sent }));
    }
    {
        const h = createMasterHarness();
        h.m.region = 'US-Atlanta';
        h.m.gameMode = ':ffa';
        h.m.serverIP = 'arena-12.agar.io:443';
        const work0 = h.xhrs.length + h.coreConnects.length;
        h.s._lmLastDisconnect = { reason: 12, time: h.now() };
        h.m.onDisconnect();
        check('AUTH-12: reason 12 for a guest: the plain reconnect, no logout and no toast',
            h.toasts.length === 0 && h.xhrs.length + h.coreConnects.length > work0,
            JSON.stringify({ toasts: h.toasts, xhrs: h.xhrs.length, connects: h.coreConnects }));
    }

    /* bh17: a wall clock set back a minute. findServer's 500 ms spacing took the negative time since the
     * last request as too soon and put the next one off by 500 ms plus the whole jump (Join and every
     * reconnect waited a minute); the 5-minute token refresh took the token's negative age as fresh and
     * skipped refreshes for the jump plus 40 min, past the Google token's hour. Both now run at once. */
    {
        const h = createMasterHarness();
        const fm = h.m as unknown as HarnessMaster & { _tokenTime: number; findServer(region?: string | null, mode?: string | null, generation?: number | null): void };
        fm.findServer('EU-London', ':ffa', fm.connectionGeneration);
        h.xhrs[0].okCb({ endpoints: { https: 'arena-1.agar.io:443' } });
        h.setNow(h.now() - 60000);
        fm.findServer('EU-London', ':ffa', fm.connectionGeneration);
        const askedAtOnce = h.xhrs.length === 2;
        fm.context = 'facebook';
        fm.accessToken = 'fb-tok';
        fm._tokenTime = h.now();
        const calls0 = h.fbGetLoginCalls.length;
        h.advance(60000);
        fm.refreshSocialToken(false, () => { });
        const freshSkipped = h.fbGetLoginCalls.length === calls0;
        h.setNow(h.now() - 120000);
        fm.refreshSocialToken(false, () => { });
        const backRefreshed = h.fbGetLoginCalls.length === calls0 + 1;
        check('bh17: a wall clock set back does not put findServer off by the jump nor skip the token refresh (a fresh token still skipped)',
            askedAtOnce && freshSkipped && backRefreshed, JSON.stringify({ xhrs: h.xhrs.length, freshSkipped, backRefreshed }));
    }

    /* 12. Reason 11 + 3x findServer failure deduplicates error toast and cleans watchdog */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':ffa';
        h.m.context = 'facebook';
        h.m.accessToken = 'valid-fb';
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        /* AUTH-REALM11: the refused token is refreshed first; the recovery server comes with the fresh one */
        h.fbRefresh('fresh-fb');
        h.xhrs[0].errCb();
        h.advance(1500);
        h.xhrs[1].errCb();
        h.advance(2500);
        h.xhrs[2].errCb();
        h.advance(50000);
        const errToasts = h.toasts.filter((t) => t.kind === 'error');
        check('Reason 11 + 3x findServer failure: settles on 1 deduplicated stop toast even after the 45s watchdog window',
            h.xhrs.length === 3 && h.m._lmFindGaveUp === true && errToasts.length === 1,
            JSON.stringify({ xhrs: h.xhrs.length, gaveUp: h.m._lmFindGaveUp, toasts: errToasts }));
    }

    /* 13. Reason 11 45s watchdog timeout invalidates stalled findServer response (not before: findServer's own 3 x 10 s budget) */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':ffa';
        h.m.accessToken = 'valid-fb';
        h.m.context = 'facebook';
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        h.fbRefresh('fresh-fb');   /* AUTH-REALM11: the watchdog arms with the reconnect that follows the refresh */
        h.advance(30000);
        const notYet = h.m._lmFindGaveUp !== true && h.toasts.filter((t) => t.kind === 'error').length === 0;
        h.advance(15000);
        const connectsBeforeLate = h.coreConnects.length;
        h.xhrs[0].okCb({ status: 'ok', endpoints: { https: 'stalled-late.agar.io:443' } });
        check('Reason 11 watchdog: still waiting at 30 s (findServer budget), at 45 s gives up and invalidates the stalled findServer XHR response',
            notYet &&
            h.m._lmFindGaveUp === true && h.coreConnects.length === connectsBeforeLate &&
            h.toasts.filter((t) => t.kind === 'error').length === 1);
    }

    /* 14. Party reason 11 getToken failure settles immediately without 5-retry storm */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':party';
        h.m.partyToken = 'PARTY_FAIL';
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        h.xhrs[0].errCb();
        h.advance(25000);
        check('Party reason 11: getToken failure stops cleanly on 1 request without leaving :party or double-toasting',
            h.xhrs.length === 1 && h.m._lmFindGaveUp === true && h.m.gameMode === ':party' &&
            h.m.partyToken === 'PARTY_FAIL' && h.toasts.filter((t) => t.kind === 'error').length === 1,
            JSON.stringify({ xhrs: h.xhrs.length, gaveUp: h.m._lmFindGaveUp, mode: h.m.gameMode, toasts: h.toasts }));
    }

    /* 15. GIS fallback #lm-gis-btn: One Tap skip clears userAsked for _lmGisRefresh, permits fallback click, and logout hides/invalidates it + clears MultiPending */
    {
        const h = createMasterHarness({ gisHost: 'www.legendmod.ml' });
        h.s.gapiAsyncInit!();
        h.s._lastScript!.onload!();
        const gisCfg = h.getGisCfg()!;

        /* Click Google -> One Tap skipped -> fallback #lm-gis-btn shown */
        h.elemMap['gplusLogin'].listeners.click[0]();
        h.gisPrompts[0]({ isSkippedMoment: () => true });
        const fbEl = h.createdEls.find((el) => el.id === 'lm-gis-btn')!;
        check('GIS One Tap skip creates & shows #lm-gis-btn fallback button',
            !!fbEl && fbEl.style.display === 'flex');

        /* _lmGisRefresh must NOT steal interactive login from the prior skipped click */
        let refreshedTok = null as string | null;
        h.s._lmGisRefresh!((tok) => { refreshedTok = tok; });
        gisCfg.callback({ credential: 'silent-refresh-only' });
        check('GIS _lmGisRefresh after skipped One Tap receives token without logging player in',
            refreshedTok === 'silent-refresh-only' && h.m.accessToken === null && h.s.loggedIn !== true);

        /* Clicking inside visible fallback button logs player in cleanly */
        gisCfg.callback({ credential: 'fallback-login-jwt' });
        check('GIS visible #lm-gis-btn fallback completes main-player login',
            h.m.accessToken === 'fallback-login-jwt' && h.m.context === 'google' && h.s.loggedIn === true);

        /* Logout hides #lm-gis-btn, clears MultiPending, and blocks stale fallback credential */
        h.s.logout!();
        h.m.accessToken = null; h.m.context = ''; h.s.loggedIn = false;
        h.elemMap['gplusLogin'].listeners.click[0]();
        h.gisPrompts[h.gisPrompts.length - 1]({ isSkippedMoment: () => true });
        h.s.MultiPending = { unit: 'mb1' };
        h.s._isUserManualLogout = true;
        h.s.logout!();
        h.s._isUserManualLogout = false;
        gisCfg.callback({ credential: 'stale-fallback-after-logout' });
        check('GIS logout hides #lm-gis-btn, clears MultiPending, and blocks post-logout fallback credential',
            fbEl.style.display === 'none' && h.s.MultiPending === null && h.m.accessToken === null && h.s.loggedIn === false);

        h.s.MultiPending = { unit: 'mb2' };
        h.m.logout();
        check('master.logout() directly clears window.MultiPending', h.s.MultiPending === null);
    }

    /* 15b. A saved multibox account's silent Google refresh (spect/mb-login.js, forUnit) never replaces
     * the main player's waiting one (a forced refresh after an expired login ended without a token and
     * logged the player out), and its One Tap left without an answer (15 s, or replaced by the main
     * player's refresh) is closed, so a late pick of that account is no main login */
    {
        const h = createMasterHarness({ gisHost: 'www.legendmod.ml' });
        h.s.gapiAsyncInit!();
        h.s._lastScript!.onload!();
        const gisCfg = h.getGisCfg()!;
        let mainTok: string | null | undefined, unitTok: string | null | undefined;
        h.s._lmGisRefresh!((t) => { mainTok = t; }, 'main@example.com');
        h.s._lmGisRefresh!((t) => { unitTok = t; }, 'unit@example.com', true);
        const yielded = unitTok === null && mainTok === undefined;
        gisCfg.callback({ credential: 'main-refreshed' });
        check('GIS: a multibox account refresh yields to the main player\'s waiting refresh (main gets its token)',
            yielded && mainTok === 'main-refreshed' && h.gisCancels.length === 0, JSON.stringify({ mainTok, unitTok }));
        unitTok = undefined;
        h.s._lmGisRefresh!((t) => { unitTok = t; }, 'unit@example.com', true);
        h.advance(15001);
        const timedOut = unitTok === null && h.gisCancels.length === 1;
        h.s._lmGisRefresh!((t) => { unitTok = t; }, 'unit@example.com', true);
        h.s._lmGisRefresh!((t) => { mainTok = t; }, 'main@example.com');
        check('GIS: a multibox account\'s One Tap is closed when it times out or the main refresh replaces it; the main refresh still runs',
            timedOut && unitTok === null && h.gisCancels.length === 2 && h.m.accessToken === null, JSON.stringify({ timedOut, cancels: h.gisCancels.length }));
        h.advance(15001);
        check('GIS: the main player\'s own refresh timing out closes no One Tap (as before)', h.gisCancels.length === 2 && mainTok === null);
    }

    /* 15c. The forced Google refresh after the server dropped the token (reason 14/15; realm 11 the same way)
     * asks One Tap for the account that was logged in (login hint) and takes no token of another account (a
     * saved multibox one): the token was taken away before the refresh, so the check read nothing and any
     * account picked in One Tap became the main player's */
    {
        const h = createMasterHarness({ gisHost: 'www.legendmod.ml' });
        h.s.gapiAsyncInit!();
        h.s._lastScript!.onload!();
        const jwt = (sub: string, email: string) => 'h.' + Buffer.from(JSON.stringify({ sub, email })).toString('base64').replace(/=+$/, '') + '.s';
        const hintNow = () => (h.getGisCfg() as unknown as { login_hint?: string }).login_hint;
        h.s.gapi = {};   /* our sites load no gapi.auth2 (google-sdk.ts): the refresh is One Tap's */
        h.m.region = 'EU-London';
        h.m.serverIP = 'arena-14.agar.io:443';
        h.m.context = 'google';
        h.m.accessToken = jwt('main-sub', 'main@example.com');
        h.s._lmLastDisconnect = { reason: 14, time: h.now() };
        h.m.onDisconnect();
        const hint1 = hintNow();
        h.getGisCfg()!.callback({ credential: jwt('unit-sub', 'unit@example.com') });
        const refused = h.m.accessToken === null && h.m.context === '';
        h.m.context = 'google';
        h.m.accessToken = jwt('main-sub', 'main@example.com');
        h.s._lmLastDisconnect = { reason: 15, time: h.now() };
        h.m.onDisconnect();
        const fresh = jwt('main-sub', 'main@example.com') + 'x';
        h.getGisCfg()!.callback({ credential: fresh });
        check('GIS: the forced refresh after reason 14/15 asks for the logged-in account and refuses a token of another account',
            hint1 === 'main@example.com' && refused && h.m.accessToken === fresh && h.m.context === 'google',
            JSON.stringify({ hint1, refused, tok: h.m.accessToken, ctx: h.m.context }));
    }

    /* 16. GAPI late attachClickHandler error after logout is ignored cleanly */
    {
        const h = createMasterHarness({ gisHost: 'agar.io' });
        h.s.localStorage.setItem('storeObjectInfo', JSON.stringify({ loginIntent: '1', context: 'facebook', userInfo: {} }));
        h.s.gapiAsyncInit!();
        h.elemMap['gplusLogin'].listeners.click[0]();
        h.s._isUserManualLogout = true;
        h.s.logout!();
        h.s._isUserManualLogout = false;
        h.gapiClicks[0]({ error: 'popup_closed_by_user' });
        const storedAfter = JSON.parse(h.s.localStorage.getItem('storeObjectInfo') || '{}') as { context?: string };
        check('GAPI stale attachClickHandler cancel after logout ignores toast and does not restore facebook context',
            h.toasts.filter((t) => t.kind === 'error').length === 0 && storedAfter.context !== 'facebook');
    }

    /* 16b. gapi.auth2 (agar.io) keeps one signed-in Google user: after a multibox sign-in (Settings > MultiBox
     * "Add Google account") it is that account. P1's Google token refresh (master-client.js refreshSocialToken,
     * its gapi branch) took that account's token, and P1 played as it from its next login on. A token of
     * another account is refused now (as the GIS branch's sameGoogle); P1's own still renews. Fails on the old code. */
    pending.push((async () => {
        const jwt = (p: object): string => 'h.' + Buffer.from(JSON.stringify(p)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.s';
        const p1 = jwt({ sub: 'p1', email: 'p1@example.com' }), unitTok = jwt({ sub: 'unit', email: 'unit@example.com' }), p1New = jwt({ sub: 'p1', email: 'p1@example.com', n: 2 });
        const run = async (answer: string): Promise<{ ok: boolean | null; tok: string; reloads: number }> => {
            const h = createMasterHarness({ gisHost: 'agar.io' });
            h.s.gapiAsyncInit!();
            h.setGapiSignedIn(true);
            h.m.context = 'google';
            h.m.accessToken = p1;
            let ok: boolean | null = null;
            h.m.refreshSocialToken(true, (r) => { ok = r; });
            const reload = h.gapiReloads[0] as { res(a: unknown): void } | undefined;
            if (reload) reload.res({ id_token: answer });
            for (let i = 0; i < 5; i++) await Promise.resolve();
            const t = h.m.accessToken;
            return { ok, tok: t === p1 ? 'p1' : t === unitTok ? 'unit' : t === p1New ? 'p1New' : String(t), reloads: h.gapiReloads.length };
        };
        const other = await run(unitTok), own = await run(p1New);
        check('16b. gapi (agar.io): P1\'s Google refresh refuses the token of another signed-in account (a multibox one) and keeps P1\'s; its own account still renews',
            other.reloads === 1 && other.ok === false && other.tok === 'p1' && own.ok === true && own.tok === 'p1New', JSON.stringify({ other, own }));
    })());

    /* 17. Discord _lwBeginLogin, ws-client closeConnection timer cleanup, and EL -> direct agar.io switch */
    {
        const authSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
        const wsSrc = wsClientSrc().replace(/\r\n/g, '\n');

        /* Discord _lwBeginLogin bumps master.authGeneration */
        const beginFnSrc = sourceAst.symbols(authSrc, 'agar-auth.js').members('window._lwBeginLogin');
        const authScope: {
            window: {
                master: { authGeneration: number };
                _lwAuth: { attemptId: number };
                _lwResetAuthState(): void;
                _lwCancelAuthAsync(): void;
                _lwBeginLogin?: (provider: string, relogin?: boolean) => void;
            };
            console: { log(): void };
            Date: DateConstructor;
        } = {
            window: {
                master: { authGeneration: 3 },
                _lwAuth: { attemptId: 0 },
                _lwResetAuthState() { },
                _lwCancelAuthAsync() { }
            },
            console: { log() { } },
            Date
        };
        (new Function('window', 'console', 'Date', '_lwTabId', beginFnSrc) as (...a: unknown[]) => void)(authScope.window, authScope.console, Date, 'tab-1');
        authScope.window._lwBeginLogin!('discord');
        check('Discord _lwBeginLogin increments master.authGeneration to invalidate overlapping OAuth callbacks',
            authScope.window.master.authGeneration === 4);
        authScope.window._lwBeginLogin!('discord', true);
        check('M6: a Discord relogin (gplusRelogin after a reconnect) keeps authGeneration: an open Google/Facebook popup stays valid',
            authScope.window.master.authGeneration === 4);

        /* M6: Google/Facebook login while Discord is the Expanding Land login ends Discord's state */
        {
            const hm = createMasterHarness();
            let resets = 0;
            hm.s._lwAuth = { provider: 'discord', state: 'logged_in' };
            hm.s._lwResetAuthState = () => { resets++; hm.s._lwAuth = { provider: null, state: 'idle' }; };
            Object.assign(hm.s.legendmod, { serverType: 'expandingland', isLegendWorld: true, loginConfirmed: true, ws: 'wss://eu.expanding.land:443' });
            hm.coreConnects.length = 0;
            hm.m.doLoginWithGPlus('g-tok');
            check('M6: Google login after Discord on Expanding Land: Discord state reset, reconnect for the new account',
                resets === 1 && hm.s._lwAuth.state === 'idle' && hm.m.context === 'google' && hm.coreConnects.length === 1,
                JSON.stringify({ resets, c: hm.coreConnects }));
            hm.m.doLoginWithGPlus('g-tok2');
            check('M6: a later Google token (same provider) resets nothing more', resets === 1);
        }
        /* a provider switch in a private room does not reconnect to its spent single-use ticket: the room window rejoins */
        {
            const hm = createMasterHarness();
            const rooms: string[] = [];
            hm.s._lmIsRoomUrl = (u) => typeof u === 'string' && u.indexOf('/el-room/') !== -1;
            hm.s._lmRoomOpen = (tab) => rooms.push(tab);
            Object.assign(hm.s.legendmod, { serverType: 'expandingland', isLegendWorld: true, loginConfirmed: true, ws: 'wss://eu.expanding.land/el-room/ABCDEF?t=spent' });
            hm.m.context = 'facebook';
            hm.coreConnects.length = 0;
            hm.m.doLoginWithGPlus('g-tok');
            check('private room: a provider switch opens the room Rejoin, not the spent ticket',
                rooms.join() === 'rejoin' && hm.coreConnects.length === 0, JSON.stringify({ rooms, c: hm.coreConnects }));
        }

        /* ws-client closeConnection() clears _reconnStabilityTimer */
        const closeSrc = sourceAst.symbols(wsSrc, 'ws-client.js').members('closeConnection', 'isSocketOpen');
        const cleared: number[] = [];
        const closeWin = adaptersOn({ _lmRecLive: true });
        const wsObj = Object.assign({
            _reconnStabilityTimer: 987 as number | null,
            socket: null,
            _lmResetFreezeDetector() { },
            _lmNetDiagEnd() { }
        }, (new Function('window', 'clearInterval', 'clearTimeout', 'lmSetRecLive', 'return {' + closeSrc + '};') as (...a: unknown[]) => { closeConnection(): void })(
            closeWin,
            () => { },
            (id: number) => cleared.push(id),
            /* the flag's one writer (ws-replay.js lmSetRecLive, STATE-14) over this window */
            (on: boolean) => { closeWin._lmRecLive = !!on; }
        ));
        wsObj.closeConnection();
        check('ws-client closeConnection() clears pending _reconnStabilityTimer (and the live recording flag through lmSetRecLive)',
            wsObj._reconnStabilityTimer === null && cleared.includes(987) && closeWin._lmRecLive === false);

        /* EL -> direct agar.io switch preserves _lmDirectGen & _lmDirectWs across window.logout() */
        /* connect() up to its account-domain step (ARCH-A8: _lmConnResolve and _lmConnAccountSwitch run with it) */
        const wsAst = sourceAst.symbols(wsSrc, 'ws-client.js');
        const connectPrefix = wsAst.text.slice(wsAst.find('connect').getStart(wsAst.sf), wsAst.find('connect/if(r.domain)').getStart(wsAst.sf)) +
            '\n            this.ws = t; this.serverType = _earlyType; },\n' +
            wsAst.through('_lmConnResolve', '_lmConnAccountSwitch');
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.ws = 'wss://old-bouncer.agar.io:443';
        h.m.serverIP = 'wss://old-bouncer.agar.io:443';
        h.m.context = 'facebook';
        h.m.accessToken = 'el-tok';
        h.s.expandingLandUID = 'el-123';
        const lmConnectObj = (new Function('window', 'setTimeout', 'clearTimeout', 'console',
            'return {' + connectPrefix + ',\n' + differential.method(wsSrc, '_lmClearWorldSpectatePending') + '};') as (...a: unknown[]) => {
            connect(u: string): void;
            _lmClearWorldSpectatePending(): void;
            _lmConnResolve(u: string): unknown;
            _lmConnAccountSwitch(u: string, r: unknown): boolean;
        })(h.s, h.s.setTimeout, h.s.clearTimeout, h.s.console);
        const origLmConnect = lmConnectObj.connect;
        h.s.legendmod._lmClearWorldSpectatePending = lmConnectObj._lmClearWorldSpectatePending;
        Object.assign(h.s.legendmod, {
            _lmConnResolve: lmConnectObj._lmConnResolve,
            _lmConnAccountSwitch: lmConnectObj._lmConnAccountSwitch,
            ws: 'wss://eu.expanding.land:443',
            serverType: 'expandingland',
            _lmLastAccountDomain: 'expandingland',
            connect(this: unknown, u: string) { h.coreConnects.push(u); return origLmConnect.call(this, u); }
        });
        h.s.logout = () => {
            h.s._isUserManualLogout = true;
            h.m.logout();
            h.s.expandingLandUID = '';
            h.s._isUserManualLogout = false;
        };
        h.s.core.connect('wss://direct-el-switch.agar.io:443');
        h.advance(500);
        h.coreConnects.length = 0;
        check('EL -> direct agar.io join preserves _lmDirectGen & _lmDirectWs after deferred logout reconnect',
            h.s.legendmod.ws === 'wss://direct-el-switch.agar.io:443' &&
            h.m._lmDirectGen === h.m.connectionGeneration &&
            h.m._lmDirectWs === 'wss://direct-el-switch.agar.io:443' &&
            h.m.reconnect(true) === true &&
            h.coreConnects[h.coreConnects.length - 1] === 'wss://direct-el-switch.agar.io:443',
            JSON.stringify({ lmWs: h.s.legendmod.ws, dg: h.m._lmDirectGen, cg: h.m.connectionGeneration, dWs: h.m._lmDirectWs, connects: h.coreConnects }));
    }

    /* 18. AUTH-R01: 5s open socket without world update (guest) or loginConfirmed (account) must NOT reset realm recovery */
    {
        const wsSrc = wsClientSrc().replace(/\r\n/g, '\n');
        const wsAst = sourceAst.symbols(wsSrc, 'ws-client.js');
        const onOpenPrefix = wsAst.text.slice(wsAst.find('onOpen').getStart(wsAst.sf), wsAst.find('onOpen/this.time').getStart(wsAst.sf)) + '\n        }\n';
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':ffa';
        h.m.context = 'facebook';
        h.m.accessToken = 'valid-fb';
        h.s.loggedIn = true;
        const lmOpenObj = (new Function('window', 'Date', 'setTimeout', 'clearTimeout', 'console',
            'return {' + onOpenPrefix + '};') as (...a: unknown[]) => { onOpen(): void })(h.s, h.s.Date, h.s.setTimeout, h.s.clearTimeout, h.s.console);
        Object.assign(h.s.legendmod, {
            _reconnAttempts: 4,
            _reconnStartTime: h.now(),
            loginConfirmed: false,
            _lmLastWorldUpdate: 0,
            _lmResetFreezeDetector() { this._lmLastWorldUpdate = 0; },
            _lmNetDiagStart() { },
            onOpen: lmOpenObj.onOpen
        });

        /* 18a: Account socket stays open 6s with loginConfirmed=false (even with world updates): recovery budget stays armed */
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        h.fbRefresh('fresh-fb');   /* AUTH-REALM11: refreshed token, then the one reconnect */
        h.xhrs[0].okCb({ endpoints: { https: 'arena-r01-auth.agar.io:443' } });
        (h.s.legendmod.onOpen as () => void)();
        h.m.onConnect();
        h.advance(200);
        h.s.legendmod._lmLastWorldUpdate = h.now();
        h.advance(6000);
        check('AUTH-R01 (account): 5s open without loginConfirmed resets generic _reconnAttempts but NOT _lmRealmTries',
            h.s.legendmod._reconnAttempts === 0 && h.m._lmRealmTries === 1 && h.m._lmRealmTimer !== null);
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        check('AUTH-R01 (account): delayed reason-11 after 6s continues the episode: no 2nd refresh, the quiet logout and one guest findServer (AUTH-REALM11)',
            h.xhrs.length === 2 && h.fbGetLoginCalls.length === 1 && h.m.accessToken === null && h.toasts.length === 1 &&
            h.toasts[0].msg.indexOf('logged out and joined as guest') >= 0, JSON.stringify({ xhrs: h.xhrs.length, toasts: h.toasts }));

        /* 18b: Guest socket stays open 6s with NO world update (_lmLastWorldUpdate=0): recovery budget stays armed */
        h.m.setRegion('US-Atlanta', false);
        h.m.context = '';
        h.m.accessToken = null;
        h.s.loggedIn = false;
        h.toasts.length = 0;
        h.advance(600);   /* findServer runs at most every 500 ms: the guest one of 18a just ran */
        const gx0 = h.xhrs.length;
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        h.xhrs[gx0].okCb({ endpoints: { https: 'arena-r01-guest.agar.io:443' } });
        (h.s.legendmod.onOpen as () => void)();
        h.m.onConnect();
        h.advance(6000);
        check('AUTH-R01 (guest idle): 5s open with zero world updates does NOT reset _lmRealmTries',
            h.m._lmRealmTries === 1 && h.m._lmRealmTimer !== null);
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        check('AUTH-R01 (guest idle): delayed reason-11 after 6s stops immediately without extra findServer',
            h.xhrs.length === gx0 + 1 && h.m._lmFindGaveUp === true && h.toasts.length === 1);

        /* 18c: Guest socket that receives a fresh world update after onOpen DOES reset realm recovery at 5s */
        h.m.setRegion('EU-London', false);
        const gx1 = h.xhrs.length;
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        h.xhrs[gx1].okCb({ endpoints: { https: 'arena-r01-ok.agar.io:443' } });
        (h.s.legendmod.onOpen as () => void)();
        h.m.onConnect();
        h.advance(300);
        h.s.legendmod._lmLastWorldUpdate = h.now();
        h.advance(5500);
        check('AUTH-R01 (guest healthy): 5s open with fresh world update resets _lmRealmTries and clears watchdog',
            h.m._lmRealmTries === 0 && h.m._lmRealmTimer === null);
    }

    /* 19. AUTH-R02: End-to-end packet-dispatcher type-20 (reason 11) + master.onDisconnect notification deduplication */
    {
        const pdSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'proto-account.js'), 'utf8').replace(/\r\n/g, '\n');
        /* case 20 calls _lmProtoDisconnect (#80 C4): the real case and the real method */
        const case20Body = sourceAst.symbols(pdSrc, 'proto-account.js').symbol('case 20');
        const disconnectSrc = sourceAst.symbols(pdSrc, 'proto-account.js').members('_lmProtoDisconnect');
        const discMsgSrc = sourceAst.symbols(pdSrc, 'proto-account.js').members('disconnectMessage');
        function makePd(h: ReturnType<typeof createMasterHarness>): { handle20(r: { uncompressedData: { disconnectField: { reason: number } } }): void } {
            /* disconnectMessage's toast goes out as the uiNotice hook (proto-economy.js _lmUiNotice, EV-8) that
             * core/ui/match-results.js shows with toastr[kind](message): here both as one call
             */
            const notice = '_lmUiNotice(kind, message) { toastr[kind](message); }';
            const code = 'return { handle20(r) { switch (20) {\n' + case20Body + '\n} }, ' + disconnectSrc + ', ' + discMsgSrc + ', ' + notice + ' };';
            return (new Function('window', 'LM', 'toastr', 'Premadeletter123', 'lmT', 'Date', 'console', code) as (...a: unknown[]) => { handle20(r: { uncompressedData: { disconnectField: { reason: number } } }): void })(
                h.s, h.s.legendmod, h.s.toastr, 'Server', (k: string, args?: unknown[]) => k + (args ? ':' + args.join(',') : ''), h.s.Date, h.s.console
            );
        }

        /* 19a: Authenticated: 1st packet-20 + onDisconnect + 2nd packet-20 + onDisconnect -> 1 actionable toast with realmAuth */
        const hAuth = createMasterHarness();
        hAuth.m.region = 'EU-London';
        hAuth.m.context = 'facebook';
        hAuth.m.accessToken = 'valid-fb';
        hAuth.s.loggedIn = true;
        const pdAuth = makePd(hAuth);
        pdAuth.handle20({ uncompressedData: { disconnectField: { reason: 11 } } });
        hAuth.m.onDisconnect({ ws: hAuth.s.legendmod.ws, socket: hAuth.s.legendmod.socket, connectSeq: 1 });
        check('AUTH-R02 (auth): 1st packet-20 reason 11 during active recovery produces 0 premature error toasts',
            hAuth.toasts.length === 0 && hAuth.m._lmRealmTries === 1);
        hAuth.fbRefresh('fresh-fb');   /* AUTH-REALM11: refreshed token, then the one reconnect */
        hAuth.xhrs[0].okCb({ endpoints: { https: 'arena-r02-auth.agar.io:443' } });
        hAuth.m.onConnect();
        hAuth.advance(600);
        pdAuth.handle20({ uncompressedData: { disconnectField: { reason: 11 } } });
        hAuth.m.onDisconnect({ ws: hAuth.s.legendmod.ws, socket: hAuth.s.legendmod.socket, connectSeq: 1 });
        check('AUTH-R02 (auth): 1st + 2nd packet-20 episode emits exactly 1 toast: realm refusal, logged out, joined as guest, log in again (AUTH-REALM11)',
            hAuth.toasts.length === 1 &&
            hAuth.toasts[0].msg.indexOf('Not authorized by realm') >= 0 &&
            hAuth.toasts[0].msg.indexOf('Log in again') >= 0 &&
            hAuth.m._lmFindGaveUp !== true && hAuth.xhrs.length === 2,
            JSON.stringify(hAuth.toasts));

        /* 19b: Guest: 1st packet-20 + onDisconnect + 2nd packet-20 + onDisconnect -> 1 actionable toast retaining realmAuth */
        const hGuest = createMasterHarness();
        hGuest.m.region = 'EU-London';
        const pdGuest = makePd(hGuest);
        pdGuest.handle20({ uncompressedData: { disconnectField: { reason: 11 } } });
        hGuest.m.onDisconnect();
        pdGuest.handle20({ uncompressedData: { disconnectField: { reason: 11 } } });
        hGuest.m.onDisconnect();
        check('AUTH-R02 (guest): 1st + 2nd packet-20 episode emits exactly 1 toast with realmAuth + noServer action',
            hGuest.toasts.length === 1 &&
            hGuest.toasts[0].msg.indexOf('Not authorized by realm') >= 0 &&
            hGuest.toasts[0].msg.indexOf('Could not find a server') >= 0 &&
            hGuest.m._lmFindGaveUp === true,
            JSON.stringify(hGuest.toasts));

        /* 19c: Private / website context still uses packet-dispatcher disconnectMessage(11) directly */
        const hPriv = createMasterHarness();
        hPriv.m.region = 'Private';
        hPriv.s.legendmod.serverType = 'imsolo';
        const pdPriv = makePd(hPriv);
        pdPriv.handle20({ uncompressedData: { disconnectField: { reason: 11 } } });
        check('AUTH-R02 (private): private server still shows packet-dispatcher disconnectMessage toast',
            hPriv.toasts.length === 1 && hPriv.toasts[0].msg.indexOf('game2.disconnected:game2.disc.realmAuth') >= 0,
            JSON.stringify(hPriv.toasts));
    }

    /* 20. SEC-1 / SEC-2: server type by host name; login tokens only to agar.io or Expanding Land hosts */
    {
        const wsSrc = wsClientSrc().replace(/\r\n/g, '\n');
        const authSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
        const pdSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'packet-dispatcher.js'), 'utf8').replace(/\r\n/g, '\n');
        /* connect()'s first step, LM._lmConnResolve (ARCH-A8) */
        const clsBody = sourceAst.symbols(wsSrc, 'ws-client.js').members('_lmConnResolve');
        const classify = (new Function('return {' + clsBody + '};')() as { _lmConnResolve(u: string): { type: string; official: boolean; el: boolean } })._lmConnResolve;
        const want: Record<string, [string, boolean, boolean]> = {
            'wss://live-arena-19bfbrb.agar.io:443': ['agario', true, false],
            'wss://webbouncer-live-v8-0.agario.miniclippt.com': ['agario', true, false],
            'wss://eu.expanding.land/ws.lm': ['expandingland', false, true],
            'wss://expanding.land:443': ['expandingland', false, true],
            'wss://ffa.legendmod.ml:8080': ['expandingland', false, true],
            'wss://api.legendmod.ml/el-room/abc': ['expandingland', false, true],
            'wss://agar.io.attacker.tld': ['private', false, false],
            'wss://attacker.tld/?agario.miniclippt': ['private', false, false],
            'wss://live-arena-x.attacker.tld': ['private', false, false],
            'wss://expanding.land.attacker.tld/': ['private', false, false],
            'wss://attacker.tld/expanding.land': ['private', false, false],
            'wss://evilagar.io': ['private', false, false],
            'wss://imsolo.pro.replay:2000': ['imsolo', false, false],
            'wss://eu.delt.io/ffa': ['deltio', false, false],
            /* #141 item 15: Raga.pw by its host only */
            'wss://eu1.raga.pw:8443': ['raga', false, false],
            'wss://raga.pw/ws': ['raga', false, false],
            'wss://raga.pw.attacker.tld': ['private', false, false],
            'wss://attacker.tld/?raga.pw': ['private', false, false],
            'wss://evilraga.pw': ['private', false, false]
        };
        const bad = Object.keys(want).filter((u) => { const r = classify(u); return JSON.stringify([r.type, r.official, r.el]) !== JSON.stringify(want[u]); });
        check('SEC-1: connect() classifies agar.io / Expanding Land by exact host or dot-suffix (look-alike hosts are private)', bad.length === 0, bad.join(' '));

        const sendSrc = sourceAst.symbols(wsSrc, 'ws-client.js').members('sendAccessToken');
        const mk = (o: Record<string, unknown>): number => {
            const sent: DataView[] = [];
            const lm = Object.assign((new Function('LM', 'application', 'return {' + sendSrc + '};') as (...a: unknown[]) => { sendAccessToken(t: string, opts: number): boolean })(
                {}, { writeUint32(a: number[], v: number) { a.push(v & 127); } }
            ), {
                isSocketOpen: () => true, connectionIntegrity: false, clientVersionString: '3.11.29',
                createView: (n: number) => new DataView(new ArrayBuffer(n)), sendMessage: (v: DataView) => sent.push(v)
            }, o);
            lm.sendAccessToken('tok', 2);
            return sent.length;
        };
        check('SEC-2: sendAccessToken: agar.io and an Expanding Land host get the token, an LW beacon from another host does not',
            mk({ serverType: 'agario' }) === 1 && mk({ serverType: 'expandingland', _lmElTokenHost: true }) === 1 &&
            mk({ serverType: 'expandingland', isLegendWorld: true, _lmElTokenHost: false }) === 0 &&
            mk({ serverType: 'private', isLegendWorld: true }) === 0 && mk({ serverType: 'private' }) === 0);

        /* #44: sendAccessToken binds accessTokenSent to this connection generation and sets it only when sendMessage succeeds */
        {
            const b64u = (o: Record<string, string>): string => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
            const elJwt = 'h.' + b64u({ sub: '123456789012345678901' }) + '.s';
            const mkFail = (props: Record<string, unknown>, tok: string, opts: number): boolean => {
                let allowSend = false;
                const sent: DataView[] = [];
                const lmGlobal = { accessTokenSent: false };
                interface SendFailLm {
                    accessTokenSent: boolean;
                    _connectSeq: number;
                    _lmAuthSentSeq?: number;
                    _lmAuthSendSerial?: number;
                    sendAccessToken(t: string, o: number): boolean;
                }
                const lm = Object.assign((new Function('LM', 'application', 'atob', 'TextDecoder', 'return {' + sendSrc + '};') as (...a: unknown[]) => { sendAccessToken(t: string, o: number): boolean })(
                    lmGlobal, { writeUint32(a: number[], v: number) { a.push(v & 127); } }, (s: string) => Buffer.from(s, 'base64').toString('binary'), TextDecoder
                ), {
                    isSocketOpen: () => true, connectionIntegrity: false, clientVersionString: '3.11.29', accessTokenSent: false, _connectSeq: 10,
                    createView: (n: number) => new DataView(new ArrayBuffer(n)),
                    sendMessage: (v: DataView) => { if (!allowSend) return false; sent.push(v); return true; }
                }, props) as SendFailLm;
                const rEmpty = lm.sendAccessToken('', opts);
                const rFail = lm.sendAccessToken(tok, opts);
                const stayedFalse = rEmpty === false && rFail === false && lm.accessTokenSent === false && lmGlobal.accessTokenSent === false && sent.length === 0 && !lm._lmAuthSendSerial;
                allowSend = true;
                const rRetry = lm.sendAccessToken(tok, opts);
                const sentOnce = rRetry === true && lm.accessTokenSent === true && lmGlobal.accessTokenSent === false && lm._lmAuthSentSeq === 10 && sent.length === 1 && lm._lmAuthSendSerial === 1;
                const rDup = lm.sendAccessToken(tok, opts);
                lm._connectSeq = 11; // new connection generation can send even before reset
                const rNextGen = lm.sendAccessToken(tok, opts);
                return stayedFalse && sentOnce && rDup === false && rNextGen === true && lm._lmAuthSentSeq === 11 && sent.length === 2 && lm._lmAuthSendSerial === 2;
            };
            const elOk = mkFail({ serverType: 'expandingland', isLegendWorld: true, _lmElTokenHost: true }, elJwt, 4);
            const agOk = mkFail({ serverType: 'agario' }, 'fb-tok-123', 2);
            check('#44: sendAccessToken keeps accessTokenSent false on failed sendMessage (EL JWT & protobuf), retries cleanly, isolates LM, and binds _connectSeq; each token sent counts once (_lmAuthSendSerial, AUTH-FB-2)',
                elOk && agOk, JSON.stringify({ elOk, agOk }));
        }

        const gateSrc = sourceAst.symbols(authSrc, 'agar-auth.js').members('_lw_authServerGate');
        const gate = (lm: Record<string, unknown>): string => (new Function('legendmod', gateSrc + '\nreturn _lw_authServerGate();') as (l: unknown) => string)(lm);
        check('SEC-2: Discord gate: send only on an Expanding Land host, skip after a beacon from another host, wait on a plain private server',
            gate({ isLegendWorld: true, serverType: 'expandingland', _lmElTokenHost: true }) === 'send' &&
            gate({ isLegendWorld: true, serverType: 'expandingland', _lmElTokenHost: false }) === 'skip' &&
            gate({ serverType: 'private' }) === 'wait' && gate({ serverType: 'agario' }) === 'skip');
        const beacon = pdSrc.slice(pdSrc.indexOf('data.getUint8(1) === 0x4C && data.getUint8(2) === 0x57'));
        check('SEC-2: the LW beacon re-sends no login (gplusRelogin / master.login) on a non Expanding Land host',
            /if \(this\._lmElTokenHost !== true\) \{[^}]*\}\s*else if \(window\._lwAuth[\s\S]{0,300}window\.gplusRelogin\(\);\s*\}\s*else if \(window\.master && window\.master\.login\)/.test(beacon));

        /* 21. AI-14: ?sip= query / subdomain spoofing resistance in ws-client.js and app-menu.js */
        const spoofEarly: Record<string, [string, boolean, boolean]> = {
            'wss://live-arena-19bfbrb.agar.io:443/?sip=imsolo.pro': ['agario', true, false],
            'wss://live-arena-19bfbrb.agar.io:443/?sip=expanding.land': ['agario', true, false],
            'wss://live-arena-19bfbrb.agar.io:443/?sip=garix.io': ['agario', true, false],
            'wss://live-arena-19bfbrb.agar.io:443/?sip=senpa.io': ['agario', true, false],
            'wss://ffa.legendmod.ml:8080/?x=senpa.io': ['expandingland', false, true],
            'wss://eu.delt.io:443/?senpa.io': ['deltio', false, false],
            'wss://ami.com/socket': ['private', false, false],
            'wss://evil-mi.com/socket': ['private', false, false],
            'wss://notgarix.io/socket': ['private', false, false],
            'wss://senpa.io.attacker.tld/socket': ['private', false, false],
            'wss://proxy.example/?url=https://ami.com': ['private', false, false],
            'wss://proxy.example/?s=senpa.io.attacker.tld': ['private', false, false],
            'wss://eu.garix.io:443/': ['garix', false, false],
            'wss://eu.senpa.io:443/': ['senpa', false, false],
            'wss://proxy.example/?s=senpa.io': ['senpa', false, false],
            'wss://proxy.example/mi.com': ['senpa', false, false],
            'wss://proxy.example/?garix.io': ['garix', false, false],
            'wss://attacker.tld/?sip=imsolo.pro': ['private', false, false],
            'wss://attacker.tld/?sip=agar2.com': ['private', false, false],
            'wss://attacker.tld/?sip=sigmally.com': ['private', false, false],
            'wss://attacker.tld/?sip=delt.io': ['private', false, false],
            'wss://attacker.tld/?imsolo.pro.replay': ['private', false, false],
            'wss://imsolo.pro.attacker.tld': ['private', false, false],
            'wss://delt.io.attacker.tld': ['private', false, false],
            'wss://arctida.ws.imsolo.pro/': ['imsolo', false, false],
            'wss://imsolo.pro.replay:2000': ['imsolo', false, false]
        };
        const badEarly = Object.keys(spoofEarly).filter((u) => { const r = classify(u); return JSON.stringify([r.type, r.official, r.el]) !== JSON.stringify(spoofEarly[u]); });
        check('AI-14 / #45: connect() prioritizes authoritative hosts and rejects substring lookalikes (ami.com / ?sip=garix.io) while keeping legacy proxy routes', badEarly.length === 0, badEarly.join(' '));

        /* onClose() private-server / replay / room classification and _finishConnect() room/replay checks */
        const runClose = (url: string, opts?: { loggedIn?: boolean; serverType?: string }) => {
            const w = world({ loggedIn: !!(opts && opts.loggedIn) });
            const masterDisc: unknown[] = [], roomClosed: unknown[] = [], roomOpened: unknown[] = [];
            w.win.master = { onDisconnect: (info: unknown) => masterDisc.push(info) };
            w.win._lmRoomOnOpen = (u: unknown) => roomOpened.push(u);
            w.win._lmRoomOnClose = (u: unknown) => roomClosed.push(u);
            w.win.logout = () => { w.logouts.push(w.now); w.win.agarioUID = ''; };
            w.LM.connect(url);
            w.run(600);
            if (opts && opts.serverType) w.LM.serverType = opts.serverType;
            const s = w.LM.socket;
            const watchArmed = !!w.LM._lmConnWatchTimer;
            if (s) { s.readyState = 1; if (s.onopen) s.onopen(); s.readyState = 3; s.onclose!({ code: 1006 }); }
            return { reconn: !!w.LM._reconnTimer, master: masterDisc.length, roomOpen: roomOpened.length, room: roomClosed.length, logouts: w.logouts.length, watchArmed };
        };
        const cAgSpoofImsolo = runClose('wss://live-arena-abcde.agar.io:443/?sip=imsolo.pro');
        const cAgSpoofEl = runClose('wss://live-arena-abcde.agar.io:443/?sip=expanding.land');
        const cAgSpoofRoom = runClose('wss://live-arena-abcde.agar.io:443/?sip=/el-room/ABC123');
        const cSubSpoof = runClose('wss://ffa.legendmod.attacker.tld:8080');
        const cFfaLeg = runClose('wss://ffa.legendmod.ml:8080');
        const cQueryRoom = runClose('wss://ffa.legendmod.ml:8080/?sip=/el-room/ABC123');
        const cRealRoom = runClose('wss://api.legendmod.ml/el-room/ABC234?t=xyz');
        const cImsoloWithQuery = runClose('wss://imsolo.pro:2102/?replay=imsolo.pro.replay');
        const cReplaySpoof = runClose('wss://attacker.tld/?sip=imsolo.pro.replay', { loggedIn: true });
        const cRealReplay = runClose('wss://imsolo.pro.replay:2000', { loggedIn: true });
        check('AI-14: onClose() ?sip=imsolo.pro / ?sip=expanding.land / ?sip=/el-room/ on agar.io still calls master.onDisconnect and never arms private reconnect or room',
            !cAgSpoofImsolo.reconn && cAgSpoofImsolo.master === 1 &&
            !cAgSpoofEl.reconn && cAgSpoofEl.master === 1 &&
            !cAgSpoofRoom.reconn && cAgSpoofRoom.master === 1 && cAgSpoofRoom.room === 0 && cAgSpoofRoom.roomOpen === 0,
            JSON.stringify({ cAgSpoofImsolo, cAgSpoofEl, cAgSpoofRoom }));
        check('AI-14: onClose() & _finishConnect() reject evil subdomain, reconnect ffa.legendmod.ml, ignore query /el-room/ & query imsolo.pro.replay',
            !cSubSpoof.reconn && cFfaLeg.reconn &&
            cQueryRoom.reconn && cQueryRoom.room === 0 && cQueryRoom.roomOpen === 0 &&
            !cRealRoom.reconn && cRealRoom.room === 1 && cRealRoom.roomOpen === 1 &&
            cImsoloWithQuery.reconn && cReplaySpoof.logouts === 1 && cReplaySpoof.watchArmed &&
            cRealReplay.logouts === 0 && !cRealReplay.reconn && !cRealReplay.watchArmed,
            JSON.stringify({ cSubSpoof, cFfaLeg, cQueryRoom, cRealRoom, cImsoloWithQuery, cReplaySpoof, cRealReplay }));
        /* R20-3 / R20-4: Senpa (senpa.io, mi.com) and Garix keep the address text match connect() uses
         * for their server type; the other private servers match by host, and a bare ffa.legendmod
         * host (no .ml) is no Legend Mod server */
        const closeAs = (url: string, type: string): boolean => {
            const g = world({ loggedIn: false });
            g.LM.connect('wss://eu.expanding.land/ws.lm'); const gs = g.LM.socket!; gs.readyState = 1;
            g.LM.ws = url; g.LM.serverType = type; g.LM.integrity = false;
            g.now = 5000; gs.readyState = 3; gs.onclose!({ code: 1006 });
            return !!g.LM._reconnTimer && g.LM._lmReconnWs === url;
        };
        const cAgSpoofGarix = runClose('wss://live-arena-abcde.agar.io:443/?sip=garix.io');
        check('AI-14 / #45: onClose() ?sip=garix.io on agar.io routes to master.onDisconnect and never arms private reconnect',
            !cAgSpoofGarix.reconn && cAgSpoofGarix.master === 1, JSON.stringify(cAgSpoofGarix));
        const txt = { senpa: closeAs('wss://proxy.example/?s=senpa.io', 'senpa'), mi: closeAs('wss://proxy.example/mi.com', 'senpa'),
            garix: closeAs('wss://proxy.example/?garix.io', 'garix'), ami: closeAs('wss://ami.com/socket', 'private'),
            ffaBare: closeAs('wss://ffa.legendmod:8080', 'private'),
            ffa: closeAs('wss://ffa.legendmod.ml:8080', 'private'), elQuery: closeAs('wss://proxy.example/?expanding.land', 'private') };
        check('R20-3/4: onClose() reconnects senpa.io / mi.com / garix.io by host or bounded proxy token, never ami.com; a bare ffa.legendmod host is none',
            txt.senpa && txt.mi && txt.garix && !txt.ami && !txt.ffaBare && txt.ffa && !txt.elQuery, JSON.stringify(txt));

        /* ws-client sendNick / sendNick2 accepted-connection identity (#72: never read #server-token box) */
        /* sendNick and sendNick2, the end of ws-spawn.js (#80 C1 slice of ws-client.js) */
        const nickFull = sourceAst.symbols(wsSrc, 'ws-client.js').through('sendNick', 'sendNick2');
        const testSendNick = (tokenVal: string, viaNick2: boolean, opts?: Record<string, unknown>) => {
            let flushed = 0; const sent: string[] = [];
            const base: Record<string, unknown> = {
                window: { unescape, encodeURIComponent, UserVanillaSkin: '', LM: null, lmT: (k: string) => k, disableIntegrity: false },
                document: { getElementById: (id: string) => id === 'server-token' ? { value: tokenVal } : null },
                $: () => ({ length: 0, val: () => '' }),
                ogario: { play: false },
                ogarcopythelb: { skinURL: 'https://www.legendmod.ml/skin.png' },
                LM: { integrity: false },
                lmSetMbUnit: () => {}, lmMbChoicesEnd: () => {}, _isExpandingLandClient: () => false,
                setTimeout: () => 0, console: { log() {}, warn() {}, error() {} },
                URL
            };
            const lm = Object.assign((new Function(...Object.keys(base), 'return ({' + nickFull + '});') as (...a: unknown[]) => { sendNick(n: string): void; sendNick2(n: string): void })(...Object.values(base)), {
                serverType: 'private', isLegendWorld: false,
                flushCellsData: (keep?: boolean) => { if (keep) flushed++; },
                createView: (n: number) => new DataView(new ArrayBuffer(n)),
                /* a send that went out (the Expanding Land respawn flush follows only one, #146 LM-B03) */
                sendMessage: (v: DataView) => { sent.push(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)).map((b) => String.fromCharCode(b)).join('')); return true; }
            }, opts || {});
            if (viaNick2) lm.sendNick2('me'); else lm.sendNick('me');
            return { flushed, pkt: sent[0] || '' };
        };
        const snSpoof = testSendNick('attacker.tld/?sip=expanding.land', false);
        const snOffEdited = testSendNick('eu.expanding.land/ws.lm', false, { serverType: 'agario' });
        const snPrivEdited = testSendNick('eu.expanding.land/ws.lm', false, { serverType: 'private' });
        const snRealEl = testSendNick('live-arena.agario.miniclippt.com', false, { serverType: 'expandingland' });
        const snBeaconEl = testSendNick('', false, { serverType: 'private', isLegendWorld: true });
        const sn2OffEdited = testSendNick('eu.expanding.land/ws.lm', true, { serverType: 'agario' });
        const sn2PrivEdited = testSendNick('eu.expanding.land/ws.lm', true, { serverType: 'private' });
        const sn2RealEl = testSendNick('', true, { serverType: 'expandingland' });
        check('#72: sendNick / sendNick2 use accepted connection serverType/isLegendWorld, never edited #server-token',
            snSpoof.flushed === 0 && !snSpoof.pkt.includes('<https://') &&
            snOffEdited.flushed === 0 && !snOffEdited.pkt.includes('<https://') &&
            snPrivEdited.flushed === 0 && !snPrivEdited.pkt.includes('<https://') &&
            snRealEl.flushed === 1 && snRealEl.pkt.includes('<https://www.legendmod.ml/skin.png>') &&
            snBeaconEl.flushed === 1 && snBeaconEl.pkt.includes('<https://www.legendmod.ml/skin.png>') &&
            sn2OffEdited.flushed === 0 && sn2PrivEdited.flushed === 0 && sn2RealEl.flushed === 1,
            JSON.stringify({ snSpoof, snOffEdited, snPrivEdited, snRealEl, snBeaconEl, sn2OffEdited, sn2PrivEdited, sn2RealEl }));

        /* setMainButtons (app-play-controls.js) + updateWorldSpecButton + onPlay() host checks (onPlay: app-play-entry.js) */
        const menuSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-play-controls.js'), 'utf8').replace(/\r\n/g, '\n');
        const playSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-play-entry.js'), 'utf8').replace(/\r\n/g, '\n');
        const menuAst = sourceAst.symbols(menuSrc, 'app-play-controls.js');
        const smbSrc = menuAst.members('setMainButtons');
        /* the World Spectate style helper setMainButtons shares with the connectTarget listener (file scope, ARCH-A8) */
        const wsStyleSrc = menuAst.symbol('_applyWorldSpecStyle');
        const onPlaySrc = sourceAst.symbols(playSrc, 'app-play-entry.js').members('onPlay');
        /* the address normalisation World Spectate shares with Connect (gameServerConnect, app-server-session.js) */
        const sessAddrSrc = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-server-session.js'), 'utf8').replace(/\r\n/g, '\n'), 'app-server-session.js').members('gameServerAddress');
        const testMenu = (wsUrl: string, typedWs: string, typedTok: string) => {
            const handlers: Record<string, () => void> = {}; let hidMenu = 0, played = 0, worldSpecShown = false, wsCalls = 0, btnCreated = false, statsToggled = 0;
            const connects: string[] = [];
            const lm: Record<string, unknown> = { serverType: 'agario', isLegendWorld: false, play: true, ws: wsUrl, cells: [], indexedCells: {}, removedCells: [], food: [], viruses: [], playerCells: [], isSocketOpen: () => false, _lmConnIs: () => false, connectionOpened: false, sendAction() {}, flushCellsData() {},
                /* the world reset the spawn gate empties the main connection's world through (world-session.js) */
                _lmWorldReset(scope: string) { lm._lmResetScope = scope; } };
            const docObj = {
                on(ev: string, sel: string, fn: () => void) { handlers[ev + ' ' + sel] = fn; }
            };
            const jq = (sel: unknown) => {
                if (sel === docObj) return docObj;
                if (sel === '#server-ws') return { val: () => typedWs || '' };
                if (sel === '#server-token') return { val: () => typedTok || '' };
                if (sel === '.btn-spectate') return { length: 1, outerHeight: () => 30, after() { btnCreated = true; } };
                if (sel === '.btn-full-map-spec') return { length: btnCreated ? 1 : 0, html() { return this; }, attr() { return this; }, css() { return this; }, show() { worldSpecShown = true; }, hide() { worldSpecShown = false; } };
                if (sel === '#stats, #main-panel') return { toggle() { statsToggled++; } };
                return { length: 0, closest: () => ({ length: 0 }), after() {}, outerHeight: () => 30, prop() { return this; }, click() {}, show() {}, hide() {}, toggle() {} };
            };
            const win: { legendmod: typeof lm; _lmReplayQuiet: boolean; _lwUpdateWorldSpecBtn?: () => void } = { legendmod: lm, _lmReplayQuiet: false };
            const env: Record<string, unknown> = {
                window: win, document: docObj, $: jq, legendmod: lm, ogario: lm,
                defaultmapsettings: {}, lmT: (k: string) => k, _lmG1s: (k: string) => k, _lmG1a: () => '',
                lmIdxFilter: (a: unknown) => a, lmIdxClear: () => [], lmPlayGate: () => false,
                core: { connect(u: string) { connects.push(u); } }, WebSocket: { CLOSING: 2, CLOSED: 3 }, URL,
                setTimeout: (fn: () => void) => { if (fn === win._lwUpdateWorldSpecBtn) fn(); return 1; }, clearTimeout: () => {}
            };
            const app = Object.assign((new Function(...Object.keys(env), wsStyleSrc + '\nreturn ({' + smbSrc + ',\n' + onPlaySrc + ',\n' + sessAddrSrc + '});') as (...a: unknown[]) => { setMainButtons(): void; onPlay(): void })(...Object.values(env)), {
                ws: wsUrl,
                hideMenu() { hidMenu++; },
                play() { played++; },
                onSpectate() {}, onCreate() {}, joinParty() {}, onJoin() {},
                hideAll() {}
            });
            app.setMainButtons();
            handlers['click .btn-play'].call({});
            const playHidMenu = hidMenu, playTriggered = played;
            handlers['click .btn-play-guest'].call({});
            const guestTriggered = played - playTriggered;
            handlers['click #statsContinue2'].call({});
            const contTriggered = played - playTriggered - guestTriggered;
            handlers['click .btn-full-map-spec'].call({});
            wsCalls = lm._worldSpectatePending ? 1 : 0;
            const pendingUrl = String(lm._worldSpectatePendingUrl || '');
            lm.play = false; lm._spawnTransitGate = false;
            app.onPlay();
            return { playHidMenu, playTriggered, guestTriggered, contTriggered, statsToggled, worldSpecShown, wsCalls, gate: !!lm._spawnTransitGate, reset: lm._lmResetScope || '', connects: connects.join(), pendingUrl };
        };
        const mSpoofQ = testMenu('wss://live-arena-123.agar.io:443/?sip=expanding.land', 'wss://evil.tld/?sip=legendmod.ml', '');
        const mSpoofTok = testMenu('wss://live-arena-123.agar.io:443/', '', 'wss://evil.tld/?sip=expanding.land');
        const mSpoofSub = testMenu('wss://expanding.land.attacker.tld/', 'wss://legendmod.ml.attacker.tld/', '');
        const mSpoofUser = testMenu('wss://expanding.land@attacker.tld/', 'wss://legendmod.ml@attacker.tld/', '');
        const mLeg = testMenu('wss://ffa.legendmod.ml:8080', 'ffa.legendmod.ml:8080', '');
        const mEl = testMenu('wss://eu.expanding.land/ws.lm', '', '');
        const mTokOnly = testMenu('wss://live-arena-123.agar.io:443/', '', 'wss://ffa.legendmod.ml:8080');
        check('AI-14: app-menu rejects ?sip=, userinfo@, and subdomain spoofs in setMainButtons / updateWorldSpecButton / onPlay()',
            mSpoofQ.playTriggered === 1 && mSpoofQ.guestTriggered === 1 && mSpoofQ.contTriggered === 0 && mSpoofQ.statsToggled === 1 && !mSpoofQ.worldSpecShown && mSpoofQ.wsCalls === 0 && !mSpoofQ.gate && !mSpoofQ.reset &&
            mSpoofTok.playTriggered === 1 && mSpoofTok.guestTriggered === 1 && !mSpoofTok.worldSpecShown && mSpoofTok.wsCalls === 0 && !mSpoofTok.gate &&
            mSpoofSub.playTriggered === 1 && mSpoofSub.guestTriggered === 1 && !mSpoofSub.worldSpecShown && mSpoofSub.wsCalls === 0 && !mSpoofSub.gate &&
            mSpoofUser.playTriggered === 1 && mSpoofUser.guestTriggered === 1 && !mSpoofUser.worldSpecShown && mSpoofUser.wsCalls === 0 && !mSpoofUser.gate &&
            mLeg.playHidMenu === 1 && mLeg.playTriggered === 0 && mLeg.guestTriggered === 0 && mLeg.contTriggered === 1 && mLeg.statsToggled === 0 && mLeg.worldSpecShown && mLeg.wsCalls === 1 && mLeg.gate && mLeg.reset === 'main-only' &&
            mEl.playHidMenu === 1 && mEl.playTriggered === 0 && mEl.guestTriggered === 0 && mEl.contTriggered === 1 && mEl.statsToggled === 0 && mEl.worldSpecShown && mEl.wsCalls === 1 && mEl.gate && mEl.reset === 'main-only' &&
            mTokOnly.worldSpecShown && mTokOnly.wsCalls === 1,
            JSON.stringify({ mSpoofQ, mSpoofTok, mSpoofSub, mSpoofUser, mLeg, mEl, mTokOnly }));
        /* World Spectate from agar.io with the Expanding Land address typed without its scheme: the button shows
         * (_lmAddrHostIs takes it) and the click connects to the URL Connect makes of it (gameServerAddress); the
         * raw text reached core.connect and new WebSocket('ffa.legendmod.ml:8080') threw (scheme = the host) */
        const mBare = testMenu('wss://live-arena-123.agar.io:443/', 'ffa.legendmod.ml:8080', '');
        const mBareEl = testMenu('wss://live-arena-123.agar.io:443/', 'eu.expanding.land/ws.lm', '');
        check('World Spectate with an address typed without ws:// or wss://: connects to wss://<address>, the pending request names that URL',
            mBare.worldSpecShown && mBare.wsCalls === 1 && mBare.connects === 'wss://ffa.legendmod.ml:8080' && mBare.pendingUrl === 'wss://ffa.legendmod.ml:8080' &&
            mBareEl.connects === 'wss://eu.expanding.land/ws.lm' && mTokOnly.connects === 'wss://ffa.legendmod.ml:8080' && mLeg.connects === 'wss://ffa.legendmod.ml:8080',
            JSON.stringify({ mBare, mBareEl, mTokOnly: mTokOnly.connects, mLeg: mLeg.connects }));
    }

    /* 11. A returning player's saved login (master-oauth.js earlyRestore: data-logged-in="1", the login buttons
     * hidden) whose provider's SDK cannot load: the buttons come back with the "blocked" message (it looked
     * logged in while playing as a guest). The Google button says something before its setup and when blocked. */
    {
        const hello = (h: ReturnType<typeof createMasterHarness>): string | undefined => h.domAttrs['#helloContainer:data-logged-in'];
        const blocked = (h: ReturnType<typeof createMasterHarness>, re: RegExp): number => h.toasts.filter((t) => t.kind === 'warning' && re.test(t.msg)).length;
        const fb = createMasterHarness({ stored: { loginIntent: '1', context: 'facebook', userInfo: {} }, noFb: true });
        const shown = hello(fb); fb.advance(9999); const early = hello(fb); fb.advance(1);
        check('11. Facebook SDK never loaded: the saved login shown, after 10 s the login buttons again and one "blocked" warning',
            shown === '1' && early === '1' && hello(fb) === '0' && blocked(fb, /facebook/i) === 1, [shown, early, hello(fb), JSON.stringify(fb.toasts)].join(' / '));
        const fbOk = createMasterHarness({ stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
        fbOk.s.fbAsyncInit!(); fbOk.advance(20000);
        check('    ... the SDK loaded in time: nothing changed, no warning', hello(fbOk) === '1' && !blocked(fbOk, /facebook/i), JSON.stringify(fbOk.toasts));
        const err = createMasterHarness({ stored: { loginIntent: '1', context: 'facebook', userInfo: {} }, noFb: true });
        (err.s.document.docListeners.error || []).forEach((fn) => fn({ target: { src: 'https://connect.facebook.net/en_US/sdk.js' } }));
        check('    ... its script failed: at once, not after 10 s', hello(err) === '0' && blocked(err, /facebook/i) === 1);
        const gis = createMasterHarness({ stored: { loginIntent: '1', context: 'google', userInfo: {} } });
        gis.s.gapiAsyncInit!();
        const gScript = gis.createdEls.find((e) => /accounts\.google\.com\/gsi\/client/.test(e.src || ''));
        if (gScript) gScript.onerror!();
        check('    ... Google Identity Services failed (our sites): the login buttons again, one "blocked" warning',
            !!gScript && hello(gis) === '0' && blocked(gis, /google/i) === 1, JSON.stringify(gis.toasts));
        const g = createMasterHarness({ gisHost: 'agar.io' });
        const click = (): void => (g.s.document.docListeners.click || []).forEach((fn) => fn({ target: { closest: (sel: string) => (sel === '#gplusLogin' ? {} : null) } }));
        click();
        const loading = g.toasts.filter((t) => /loading/i.test(t.msg)).length;
        (g.s.document.docListeners.error || []).forEach((fn) => fn({ target: { src: 'https://apis.google.com/js/client:platform.js?onload=gapiAsyncInit' } }));
        click();
        const blockedClick = blocked(g, /blocked/i);
        const g2 = createMasterHarness({ gisHost: 'agar.io' });
        g2.s.gapiAsyncInit!();
        (g2.s.document.docListeners.click || []).forEach((fn) => fn({ target: { closest: (sel: string) => (sel === '#gplusLogin' ? {} : null) } }));
        check('    ... the Google button before its setup says "still loading", "blocked" once gapi\'s script failed, nothing more once set up',
            loading === 1 && blockedClick === 1 && !g2.toasts.length, [loading, blockedClick, JSON.stringify(g2.toasts)].join(' / '));
        /* #136 DEP-05: _lmGoogleLoginReady (a multibox unit asks it before it waits for a Google popup) is
         * true only when a click starts a sign-in: gapi set up, not failed; GIS set up and its library loaded */
        const ready = (h: ReturnType<typeof createMasterHarness>): boolean => typeof h.s._lmGoogleLoginReady === 'function' && (h.s._lmGoogleLoginReady as () => boolean)();
        const g0 = createMasterHarness({ gisHost: 'agar.io' });
        const gapiBefore = ready(g0);
        const gl = createMasterHarness({});
        gl.s.gapiAsyncInit!();
        const gisLoading = ready(gl);
        gl.s._lastScript!.onload!();
        check('    #136 DEP-05 _lmGoogleLoginReady: false before gapi\'s setup, after its script failed, while GIS loads and after GIS failed; true once gapi is set up or GIS loaded',
            !gapiBefore && !ready(g) && ready(g2) && !gisLoading && ready(gl) && !ready(gis),
            JSON.stringify({ gapiBefore, failed: ready(g), set: ready(g2), gisLoading, gisLoaded: ready(gl), gisFailed: ready(gis) }));
    }

    /* 21. #114 AE master client contract (developers/types/config.d.ts LmMaster, no index signature):
     * a fresh window.master has every required field of the declaration with its declared kind and
     * every declared method, and no undeclared field; the lazy counters stay unset until first use;
     * the version setters compare and keep numbers; a findServer reply without a usable endpoint
     * never connects and the 3-attempt budget holds. */
    {
        interface AeMaster {
            [k: string]: unknown;
            protocolVersion: unknown; clientVersion: unknown; clientVersionString: unknown;
            serverIP: unknown; partyToken: unknown; connectionGeneration: number; _lmFindGaveUp?: unknown;
            setProtocolVersion(v: string): void;
            setClientVersion(v: unknown, s: string): void;
            getClientVersion(): void;
            findServer(region?: string | null, mode?: string | null, generation?: number | null): void;
        }
        const dts = fs.readFileSync(path.join(root, 'developers', 'types', 'config.d.ts'), 'utf8').replace(/\r\n/g, '\n');
        /* the members of interface LmMaster: name, optional, method, declared type of a field */
        const dtsAst = sourceAst.symbols(dts, 'config.d.ts'), dtsTs = dtsAst.ts;
        const decl = dtsAst.findAs('LmMaster', dtsTs.isInterfaceDeclaration).members
            .flatMap((m) => m.name && dtsTs.isIdentifier(m.name) ? [{
                name: m.name.text, optional: !!m.questionToken, method: dtsTs.isMethodSignature(m),
                type: dtsTs.isPropertySignature(m) && m.type ? m.type.getText(dtsAst.sf) : ''
            }] : []);
        const kindOk = (type: string, v: unknown): boolean => type.split('|').map((k) => k.trim()).some((k) =>
            k === 'null' ? v === null : k === 'string' || k === 'number' || k === 'boolean' ? typeof v === k :
                /^(Record<|Lm)/.test(k) ? !!v && typeof v === 'object' : false);
        const fresh = createMasterHarness();
        const fm = fresh.m as unknown as AeMaster;
        const known = new Set(decl.map((d) => d.name));
        const badRequired = decl.filter((d) => !d.optional && (d.method ? typeof fm[d.name] !== 'function' : !kindOk(d.type, fm[d.name])))
            .map((d) => d.name + '=' + String(fm[d.name]));
        const undeclared = Object.keys(fm).filter((k) => !known.has(k));
        check('21. AE: a fresh window.master has every required LmMaster field (declared kind) and method, and no undeclared field',
            decl.length > 80 && !badRequired.length && !undeclared.length, JSON.stringify({ n: decl.length, badRequired, undeclared }));
        const lazy = ['_lmFindGen', '_lmFindAttempts', '_unexpectedFails', '_reason3Retried', '_lastConnectAt', '_lmPartyRejoinTries', '_lmVersionRefetched', 'token', 'GameConfiguration'];
        const setEarly = lazy.filter((k) => fm[k] !== undefined || !known.has(k));
        check('    ... the lazy fields (declared optional) are not initialized at load', !setEarly.length, setEarly.join(' '));

        /* setProtocolVersion: the numeric version compared with Number(serverVersion) */
        const p = createMasterHarness();
        const pm = p.m as unknown as AeMaster;
        const same = ['23', '023', ' 23 ', '23.0', '0x17'].filter((v) => { pm.setProtocolVersion(v); return pm.protocolVersion !== 23 || p.storage.has('ogarioProtocolVersion'); });
        pm.setProtocolVersion('24');
        check('    ... setProtocolVersion: an equal number in any spelling changes nothing; a new one is kept as a number and its text stored',
            !same.length && pm.protocolVersion === 24 && p.storage.get('ogarioProtocolVersion') === '24', JSON.stringify({ same, pv: pm.protocolVersion }));

        /* setClientVersion: only a version whose number matches its text; the number (not the input) is kept and sent */
        const c = createMasterHarness();
        const cm = c.m as unknown as AeMaster;
        const coreVersions: unknown[][] = [];
        Object.assign(c.s.core, { setClientVersion: (v: unknown, s: string) => { coreVersions.push([v, s]); } });
        const rejected: Array<[unknown, string]> = [[31202, '3.12.1'], ['bad', '3.12.1'], [0, '0.0.0'], [31201.5, '3.12.1'], [null, '3.12.1'], [31300, 'bad']];
        rejected.forEach(([v, s]) => cm.setClientVersion(v, s));
        const afterRejected = [cm.clientVersion, cm.clientVersionString, coreVersions.length, c.storage.has('ogarioClientVersionString')];
        cm.setClientVersion('31201', '3.12.1');
        cm.setClientVersion(31201, '3.12.1');
        check('    ... setClientVersion: invalid or mismatched versions are refused; a valid one is kept and sent as a number, once',
            JSON.stringify(afterRejected) === JSON.stringify([31200, '3.12.0', 0, false]) && cm.clientVersion === 31201 && cm.clientVersionString === '3.12.1' &&
            c.storage.get('ogarioClientVersionString') === '3.12.1' && JSON.stringify(coreVersions) === JSON.stringify([[31201, '3.12.1']]),
            JSON.stringify({ afterRejected, cv: cm.clientVersion, coreVersions }));

        /* getClientVersion: a saved version is used when valid and not older; an invalid one is removed */
        const saved = ([['3.12.5', 31205, '3.12.5', true], ['3.11.99', 31200, '3.12.0', true], ['foo', 31200, '3.12.0', false], ['', 31200, '3.12.0', false]] as Array<[string, number, string, boolean]>)
            .filter(([v, n, s, kept]) => {
                const g = createMasterHarness();
                const gm = g.m as unknown as AeMaster;
                g.storage.set('ogarioClientVersionString', v);
                gm.getClientVersion();
                return !(gm.clientVersion === n && gm.clientVersionString === s && g.storage.has('ogarioClientVersionString') === kept);
            }).map((x) => x[0]);
        check('    ... getClientVersion: a saved newer version is used, an older one ignored, an invalid one removed', !saved.length, saved.join(' '));

        /* a full (QuotaExceededError) or blocked storage: the version setters and the region change keep the
         * value for this page and still reconnect (the throwing save skipped the reconnect: the player
         * stayed on the old server or version); checkRegion (master.init) goes on */
        {
            const q = createMasterHarness();
            const qm = q.m as unknown as AeMaster & { setxsupportprotoversion(v: string): void; setRegion(r: string, left?: boolean): void; checkRegion(): void; reconnect(...a: unknown[]): void; _lmVersionReconnect(): void; region: string };
            Object.assign(q.s.core, { setClientVersion() { } });
            q.s.localStorage.setItem = () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; };
            const calls: string[] = [];
            qm._lmVersionReconnect = () => { calls.push('version'); };
            qm.reconnect = () => { calls.push('region'); };
            const thrown: string[] = [];
            const run = (name: string, fn: () => void) => { try { fn(); } catch (e) { thrown.push(name + ': ' + (e as Error).name); } };
            run('setProtocolVersion', () => qm.setProtocolVersion('24'));
            run('setxsupportprotoversion', () => qm.setxsupportprotoversion('15.0.4'));
            run('setClientVersion', () => qm.setClientVersion(31201, '3.12.1'));
            run('setRegion', () => qm.setRegion('US-Atlanta', true));
            run('checkRegion', () => qm.checkRegion());
            check('    ... a full storage: the version setters and setRegion keep the value and still reconnect; checkRegion does not throw',
                !thrown.length && calls.join() === 'version,version,version,region' && qm.protocolVersion === 24 && qm.clientVersion === 31201 && qm.region === 'US-Atlanta',
                JSON.stringify({ thrown, calls, pv: qm.protocolVersion, cv: qm.clientVersion, region: qm.region }));
        }

        /* findServer replies (server JSON) without a usable endpoint: no connect, retried, given up after 3 */
        const replies: unknown[] = [null, 0, 'x', {}, { endpoints: null }, { endpoints: {} }, { endpoints: { https: '' } }, { endpoints: { https: '0.0.0.0:0' } }, { status: 'invalid_client' }];
        const badReplies = replies.filter((reply) => {
            const f = createMasterHarness();
            const fmm = f.m as unknown as AeMaster;
            fmm.findServer('EU-London', ':ffa', fmm.connectionGeneration);
            for (let i = 0; i < 3 && f.xhrs[i]; i++) {
                (f.xhrs[i].okCb as unknown as (r: unknown) => void)(reply);
                f.advance(30000);
            }
            return !(f.xhrs.length === 3 && f.coreConnects.length === 0 && fmm.serverIP === null && fmm._lmFindGaveUp === true);
        }).map((r) => JSON.stringify(r));
        const ok = createMasterHarness();
        const om = ok.m as unknown as AeMaster;
        om.findServer('EU-London', ':ffa', om.connectionGeneration);
        (ok.xhrs[0].okCb as unknown as (r: unknown) => void)({ endpoints: { https: 'arena-9.agar.io:443' }, token: 'TOK9' });
        check('    ... findServer: a reply without a usable endpoint never connects and gives up after 3; a valid one connects with its token',
            !badReplies.length && ok.xhrs.length === 1 && om.serverIP === 'arena-9.agar.io:443' && om.partyToken === 'TOK9' &&
            ok.coreConnects.length === 1 && ok.coreConnects[0].indexOf('arena-9.agar.io') >= 0,
            JSON.stringify({ badReplies, xhrs: ok.xhrs.length, ip: om.serverIP, connects: ok.coreConnects }));
    }
})();

/* a new server is a new Battle Royale lobby: the old arena's ring, target and ranks go with connect() */
(() => {
    const w = world({});
    w.LM.battleRoyale = { state: 2, players: 9, startTime: 5, shrinkTime: 7, timeLeft: 3, x: 100, y: -200, radius: 5000, targetX: 50, targetY: 60, targetRadius: 900,
        maxRadius: 11313, rank: [{ place: 1, name: 'a' }], playerRank: 2, joined: true, started: true, countdown: true };
    w.LM.connect(EL);
    const b = w.LM.battleRoyale!;
    check('connect: the Battle Royale state, ring, target and ranks of the old server are reset (maxRadius kept)',
        !b.joined && !b.started && !b.countdown && b.state === 0 && b.players === 0 && b.startTime === 0 && b.shrinkTime === 0 && b.timeLeft === 0 &&
        b.x === 0 && b.y === 0 && b.radius === 0 && b.targetX === 0 && b.targetY === 0 && b.targetRadius === 0 && b.rank.length === 0 && b.playerRank === 0 && b.maxRadius === 11313, JSON.stringify(b));
})();

/* Play and the spawn packets after a disconnect or without the page boxes: the real LM.sendNick,
 * sendNick2, sendFBIDS and closeConnection with stubs (no TypeError reaches the Play button) */
(() => {
    const { block } = differential;
    const parts = ['        closeConnection() {\n            /* P1 fix', '        _clearKeepalives() {', '        sendNick(nick) {\n', '        sendNick2(nick) {\n', '        sendFBIDS(data) {', '        _lmResetSigHandshake() {', '        _lmClearWorldSpectatePending() {']
        .map((m) => { const b = block(src, m); if (!b) throw new Error('code not found: ' + m.trim()); return b; });
    interface SpawnLmObj {
        sigOpcodeMap?: Uint8Array | null;
        sigOpcodeMapInverse?: Uint8Array | null;
        sigHandshakeDone?: boolean;
        playerNick?: string;
        closeConnection(): void;
        sendNick(n: string): void;
        sendNick2(n: string): void;
        sendFBIDS(d: Array<{ id: number }>): void;
        generateClientKey(ip: string | null, options: Uint8Array): number | null;
    }
    const mk = (o: Record<string, unknown>) => {
        const stub = mkStub(), sent: DataView[] = [];
        const base: {
            window: { unescape: typeof unescape; encodeURIComponent: typeof encodeURIComponent };
            ogario: { play: boolean };
            ogarcopythelb: { skinURL: string };
            application: { FacebookIDs: string | null };
            document: { getElementById(): null };
            console: { log(): void; warn(): void; error(): void };
            clearInterval(): void; clearTimeout(): void;
            unescape: typeof unescape; encodeURIComponent: typeof encodeURIComponent;
            ArrayBuffer: ArrayBufferConstructor; Uint8Array: Uint8ArrayConstructor; DataView: DataViewConstructor; TextEncoder: typeof TextEncoder;
            JSON: JSON; String: StringConstructor; Object: ObjectConstructor; Array: ArrayConstructor; undefined: undefined;
            LM?: unknown;
        } = {
            window: { unescape, encodeURIComponent }, ogario: { play: false }, ogarcopythelb: { skinURL: '' },
            application: { FacebookIDs: null }, document: { getElementById: () => null },
            console: { log() { }, warn() { }, error() { } }, clearInterval() { }, clearTimeout() { },
            unescape, encodeURIComponent, ArrayBuffer, Uint8Array, DataView, TextEncoder, JSON, String, Object, Array, undefined
        };
        const scope = new Proxy(base as Record<string, unknown>, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
        installAdapters(scope); /* closeConnection > _clearKeepalives: every family's adapter (onClose) */
        const lm = Object.assign((new Function('scope', 'with (scope) { return ({' + parts.join(',\n') + '}); }') as (s: unknown) => Record<string, unknown>)(scope), {
            createView: (n: number) => new DataView(new ArrayBuffer(n)), sendMessage: (v: DataView) => sent.push(v), sendBuffer: (v: DataView) => sent.push(v),
            flushCellsData() { }, _lmResetFreezeDetector() { }, _lmNetDiagEnd() { }
        }, o) as unknown as SpawnLmObj;
        return { lm, base, sent };
    };
    const tries = (fn: () => void): string => { try { fn(); return 'ok'; } catch (e) { return String(e); } };
    {
        const sock = { send() { throw new Error('sent on the dropped socket'); }, close() { } };
        const { lm, sent } = mk({ serverType: 'sigmally', socket: sock, ws: 'wss://x', sigOpcodeMap: new Uint8Array(256), sigOpcodeMapInverse: new Uint8Array(256), sigHandshakeDone: true });
        lm.closeConnection();
        const r = tries(() => lm.sendNick('me'));
        check('Sigmally: Play after a disconnect sends no spawn and throws nothing (closeConnection drops the handshake with the socket)',
            r === 'ok' && sent.length === 0 && lm.sigOpcodeMap === null && lm.sigOpcodeMapInverse === null && lm.sigHandshakeDone === false, r);
    }
    {
        /* #49: Sigmally sendNick routes raw packet through sendBuffer and commits playerNick only on true */
        const rgSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8').replace(/\r\n/g, '\n');
        const sendBufFn = block(src, '        sendBuffer(data) {');
        const lmSendFn = block(rgSrc, 'function lmSendViewBytes(socket, data) {');
        const sigMap = new Uint8Array(256); sigMap[0] = 0x5A;
        const makeRealSig = (sock: { readyState: number; send(b: ArrayBuffer): void }): SpawnLmObj => {
            const lm = Object.assign((new Function('lmSendViewBytes', 'Uint8Array', 'DataView', 'ArrayBuffer', 'TextEncoder', 'JSON', 'ogario', 'window', 'console', 'lmMbPlayers', 'lmSetMbUnit', 'lmMbChoicesEnd',
                'return {' + sendBufFn + ',\n' + parts[2] + '};') as (...a: unknown[]) => Record<string, unknown>)(
                new Function('Uint8Array', lmSendFn + '\nreturn lmSendViewBytes;')(Uint8Array),
                Uint8Array, DataView, ArrayBuffer, TextEncoder, JSON, { play: false }, {}, { log() {}, warn() {}, error() {} }, undefined, () => {}, () => {}
            ), { serverType: 'sigmally', socket: sock, sigOpcodeMap: sigMap, sigHandshakeDone: true, playerNick: 'PrevNick', createView: (n: number) => new DataView(new ArrayBuffer(n)) }) as unknown as SpawnLmObj;
            return lm;
        };
        const okFrames: Uint8Array[] = [];
        const sigOk = makeRealSig({ readyState: 1, send(b) { okFrames.push(new Uint8Array(b)); } });
        const nonAscii = 'Λegend';
        const rOk = tries(() => sigOk.sendNick(nonAscii));
        const wantJson = new TextEncoder().encode(JSON.stringify({ name: nonAscii, skin: '', showClanmates: true, password: '' }));
        const got = okFrames[0];
        const bytesMatch = got && got[0] === 0x5A && got[got.length - 1] === 0 && got.length === wantJson.length + 2 &&
            wantJson.every((v, idx) => got[1 + idx] === v);
        const sigClosed = makeRealSig({ readyState: 3, send() { throw new Error('closed send'); } });
        const rClosed = tries(() => sigClosed.sendNick('NextNick'));
        const sigThrow = makeRealSig({ readyState: 1, send() { throw new Error('boom'); } });
        const rThrow = tries(() => sigThrow.sendNick('FailNick'));
        check('#49: Sigmally sendNick sends exact byte payload via sendBuffer and leaves playerNick unchanged on closed or throwing socket',
            rOk === 'ok' && bytesMatch && sigOk.playerNick === nonAscii &&
            rClosed === 'ok' && sigClosed.playerNick === 'PrevNick' &&
            rThrow === 'ok' && sigThrow.playerNick === 'PrevNick',
            JSON.stringify({ rOk, bytesMatch, okNick: sigOk.playerNick, rClosed, clNick: sigClosed.playerNick, rThrow, thNick: sigThrow.playerNick }));
    }
    {
        const text = (v: DataView): string => String.fromCharCode(...new Uint8Array(v.buffer, 1, v.byteLength - 2));
        const a = mk({}), r = tries(() => a.lm.sendFBIDS([{ id: 12 }, { id: 34 }]));
        const b = mk({}); b.base.application.FacebookIDs = '111:John K,222:Jimbo'; b.lm.sendFBIDS([{ id: 12 }]);
        check('sendFBIDS: no FacebookIDs (null) sends the master\'s friends only; set ones go first',
            r === 'ok' && a.sent.length === 1 && text(a.sent[0]) === '12|34' && b.sent.length === 1 && text(b.sent[0]) === '111|222|12', r);
    }
    {
        const { lm, base, sent } = mk({ serverType: 'agario' });
        base.ogario.play = true;
        const r = tries(() => lm.sendNick2('me'));
        check('sendNick2 while playing: no spawn, no call to a chat function nothing defines (window.LM.displayChatMsg)',
            r === 'ok' && sent.length === 0 && !/displayChatMsg/.test(parts[2]), r);
    }
    {
        const { lm, sent } = mk({ serverType: 'agario' }), r = tries(() => lm.sendNick2('me'));
        const v = sent[0], bytes = v ? Array.from(new Uint8Array(v.buffer)) : [];
        check('sendNick2 on a page without the server box (#server-token): the join goes out (0, "me")',
            r === 'ok' && sent.length === 1 && bytes.join() === '0,109,101', r + ' ' + bytes.join());
    }
    {
        /* #146 LM-B03 / LM-B04: the Expanding Land spawn packets (sendNick2 '<skin>nick'; sendNick's
         * '<skin>nick\0token\0' on the integrity and the private-server path). The whole string is one UTF-8
         * encoding (the server reads UTF-8, LegendWorld client.c on_join): a non-ASCII skin URL was written
         * one UTF-16 unit per byte (δ = CE B4 became B4), and a pure-ASCII packet stays byte for byte as
         * before. The respawn flush of the world comes only after a send that went out. */
        const u8 = (s: string): number[] => Array.from(new TextEncoder().encode(s));
        const run = (how: 'nick2' | 'nick' | 'nickPrivate', nick: string, skin: string, sendOk: boolean | 'throw', o?: Record<string, unknown>) => {
            const log: string[] = [];
            const pkts: number[][] = [];
            const { lm, base } = mk(Object.assign({
                serverType: 'expandingland', isLegendWorld: true,
                flushCellsData(keep?: boolean) { log.push('flush:' + keep); },
                sendMessage(v: DataView) {
                    log.push('send');
                    if (sendOk === 'throw') throw new Error('send threw');
                    pkts.push(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)));
                    return sendOk;
                }
            }, o || {}));
            base.ogarcopythelb.skinURL = skin;
            base.LM = { integrity: how !== 'nickPrivate' };
            /* the real one (the stub scope's Boolean is a truthy stub: every server would be Expanding Land) */
            (base as Record<string, unknown>).Boolean = Boolean;
            const fn = how === 'nick2' ? () => lm.sendNick2(nick) : () => lm.sendNick(nick);
            let ret: unknown, err = '';
            try { ret = (fn as () => unknown)(); } catch (e) { err = String(e); }
            const d = (lm as unknown as { _lmLastSpawnDispatch?: { kind: string; reason?: string } })._lmLastSpawnDispatch;
            return { log, pkt: pkts[0] || [], ret, err, d };
        };
        const asciiOld = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0) & 255);
        /* B04: the encoding */
        const skinU = 'https://example.com/δ.png';
        const n2 = run('nick2', 'Nick', skinU, true);
        const nk = run('nick', 'ΛNick', skinU, true);
        const np = run('nickPrivate', 'Nick', skinU, true);
        check('#146 B04: the Expanding Land spawn packets carry a non-ASCII skin URL as UTF-8 (sendNick2, sendNick integrity and private-server paths)',
            n2.pkt.join() === [0].concat(u8('<' + skinU + '>Nick')).join() &&
            nk.pkt.join() === [0].concat(u8('<' + skinU + '>ΛNick'), [0], u8('0'), [0]).join() &&
            np.pkt.join() === [0].concat(u8('<' + skinU + '>Nick'), [0], u8('0'), [0]).join(),
            JSON.stringify({ n2: n2.pkt, nk: nk.pkt, np: np.pkt }));
        const skinA = 'https://i.imgur.com/a%20b.png';
        const a2 = run('nick2', 'Me 1', skinA, true), aN = run('nick', 'Me 1', skinA, true), aP = run('nickPrivate', 'Me 1', '', true);
        const vanilla = run('nick2', 'Me', '', true, {});
        const ag = run('nick', 'Λegend', 'https://x/y.png', true, { serverType: 'agario', isLegendWorld: false });
        check('#146 B04: pure-ASCII spawn packets are byte for byte the old ones (percent-escapes kept, no skin, agar.io: no skin prefix and the UTF-8 nick as before)',
            a2.pkt.join() === [0].concat(asciiOld('<' + skinA + '>Me 1')).join() &&
            aN.pkt.join() === [0].concat(asciiOld('<' + skinA + '>Me 1'), [0], asciiOld('0'), [0]).join() &&
            aP.pkt.join() === [0].concat(asciiOld('Me 1'), [0], asciiOld('0'), [0]).join() &&
            vanilla.pkt.join() === [0].concat(asciiOld('Me')).join() &&
            ag.pkt.join() === [0].concat(asciiOld(unescape(encodeURIComponent('Λegend'))), [0], asciiOld('0'), [0]).join(),
            JSON.stringify({ a2: a2.pkt, aN: aN.pkt, aP: aP.pkt, v: vanilla.pkt, ag: ag.pkt }));
        const lone = run('nick2', 'A\ud800', '', true);
        check('#146 B04: a lone surrogate in the nick goes out as U+FFFD (no URIError out of Play)',
            lone.err === '' && lone.pkt.join() === [0].concat(u8('A�')).join(), lone.err + ' ' + lone.pkt.join());
        /* #146 RA-02-09: Imsolo / Agar2 sendNick2 with lone UTF-16 surrogate in skinURL encodes U+FFFD safely */
        const loneImsoloSkin = run('nick2', 'N', 'https://ex/\ud800.png', true, { serverType: 'imsolo', isLegendWorld: false });
        check('#146 RA-02-09: imsolo sendNick2 encodes lone surrogate in skinURL as U+FFFD without throwing URIError',
            loneImsoloSkin.err === '' && loneImsoloSkin.ret === true && loneImsoloSkin.pkt.length > 5,
            JSON.stringify(loneImsoloSkin));
        /* B03: the flush order */
        const f2 = run('nick2', 'Nick', '', false), t2 = run('nick2', 'Nick', '', 'throw');
        const fN = run('nick', 'Nick', '', false), fP = run('nickPrivate', 'Nick', '', false);
        check('#146 B03: an Expanding Land spawn that did not go out (send false or throwing) leaves the world unflushed',
            f2.log.join() === 'send' && f2.ret === false && !!f2.d && f2.d.reason === 'send-failed' &&
            t2.log.join() === 'send' && fN.log.join() === 'send' && fN.ret === false && fP.log.join() === 'send' && fP.ret === false,
            JSON.stringify({ f2: f2.log, t2: t2.log, fN: fN.log, fP: fP.log }));
        check('#146 B03: a sent Expanding Land spawn flushes the world (keeping the map geometry) right after the send; agar.io none',
            n2.log.join() === 'send,flush:true' && nk.log.join() === 'send,flush:true' && np.log.join() === 'send,flush:true' &&
            n2.ret === true && n2.d && n2.d.kind === 'sent' && ag.log.join() === 'send',
            JSON.stringify({ n2: n2.log, nk: nk.log, np: np.log, ag: ag.log }));
        /* #146 RA-02-03: if flushCellsData synchronously replaces the connection/socket inside sendNick,
         * sendNick must not stamp replacement _lmLastSpawnDispatch, bump _lmSpawnRetrySeq, or arm retry */
        {
            const timers2: Array<() => void> = [];
            const sock1 = { readyState: 1 }, sock2 = { readyState: 1 };
            const { lm, base } = mk({
                ws: 'wss://ffa.legendmod.ml:8080', isLegendWorld: true, serverType: 'expandingland', integrity: true,
                socket: sock1, _connectSeq: 1, connectionOpened: true, connectionIntegrity: true, clientKey: 7,
                _lmSpawnRetrySeq: 10, _lmLastSpawnDispatch: { kind: 'keep-B' },
                isSocketOpen: () => true, sendMessage: () => true,
                flushCellsData: () => {
                    const target = lm as unknown as { socket: unknown; _connectSeq: number; _lmSpawnRetrySeq: number };
                    target.socket = sock2; target._connectSeq = 2; target._lmSpawnRetrySeq = 99;
                }
            });
            base.LM = { integrity: true };
            (base as Record<string, unknown>).Boolean = Boolean;
            (base as Record<string, unknown>).setTimeout = (fn: () => void) => { timers2.push(fn); return timers2.length; };
            const rRet: unknown = lm.sendNick('Nick');
            const lmObj = lm as unknown as { _lmLastSpawnDispatch?: { kind?: string }; _lmSpawnRetrySeq?: number };
            const dispatchKept = !!(lmObj._lmLastSpawnDispatch && lmObj._lmLastSpawnDispatch.kind === 'keep-B');
            check('#146 RA-02-03: synchronous worldFlush replacement inside sendNick preserves B state and arms no retry',
                rRet === false && dispatchKept && lmObj._lmSpawnRetrySeq === 99 && timers2.length === 0,
                JSON.stringify({ rRet, dispatch: lmObj._lmLastSpawnDispatch, seq: lmObj._lmSpawnRetrySeq, timers: timers2.length }));
        }
    }
    {
        /* opcode 241 closes the socket on a throw: a null server URL must throw, an empty one or key keeps its null */
        const gk = block(src, '\nfunction lmGenerateClientKey(');
        const kb = block(src, '        generateClientKey(ip, options, keyText) {');
        const lm = (new Function('window', gk + '\nreturn ({' + kb + '});') as (w2: unknown) => SpawnLmObj)({});
        const k = new Uint8Array([1, 2, 3, 4, 5]);
        check('generateClientKey: no server URL (ws null) throws for the opcode 241 close; "" or no key bytes give null; a URL gives a number',
            tries(() => lm.generateClientKey(null, k)) !== 'ok' && lm.generateClientKey('', k) === null && lm.generateClientKey('wss://a.b', new Uint8Array(0)) === null &&
            typeof lm.generateClientKey('wss://live-arena-x.agar.io:443', k) === 'number');
        /* #141 item 15: Raga.pw's key text (its hello host, as sent: case kept) takes the URL's place */
        const rk = lm as unknown as { generateClientKey(ip: string, options: Uint8Array, keyText?: string): number | null };
        check('generateClientKey with a key text: the same key as a URL with that host; its case counts (no URL lowercasing)',
            rk.generateClientKey('wss://eu1.raga.pw:8443', k, 'live-arena-x.agar.io') === rk.generateClientKey('wss://live-arena-x.agar.io:443', k) &&
            rk.generateClientKey('wss://eu1.raga.pw:8443', k, 'live-arena-xWVdk') !== rk.generateClientKey('wss://live-arena-xwvdk', k) &&
            rk.generateClientKey('wss://eu1.raga.pw:8443', k) !== rk.generateClientKey('wss://eu1.raga.pw:8443', k, 'live-arena-x.agar.io'));
    }
})();

/* private room address in the server box: #server-connect (gameServerConnect) opens the room window's
 * Join with the room code instead of the spent single-use ticket; the box shows the room without ?t= */
(() => {
    const ms = srcAst.members('updateServerInfo', 'gameServerReconnect');
    const rooms: string[] = [], connects: string[] = [], boxes: Record<string, string> = {};
    const win = { _lmIsRoomUrl: (u: unknown) => typeof u === 'string' && u.indexOf('/el-room/') !== -1, _lmRoomOpen: (t: string, c: string) => rooms.push(t + ':' + c),
        core: { connect: (u: string) => connects.push(u) }, master: null };
    const $ = () => ({ trigger() { } });
    const app = (new Function('window', '$', 'document', '_lmSetTokenBox', '_lmTokenBoxDone', 'return ({' + ms + '});') as (...a: unknown[]) => {
        ws?: string; serverToken?: string; partyToken?: string;
        gameServerConnect(u: string): void;
        updateServerInfo(): void;
    })(win, $, {}, (sel: string, v: string) => { boxes[sel] = v; }, () => { });
    app.gameServerConnect('wss://api.legendmod.ml/el-room/ABCDEF?t=spent');
    app.gameServerConnect('wss://ffa.legendmod.ml:8080');
    check('#server-connect with a private room address: the room Join with its code, no connect to the ticket; another server connects',
        rooms.join() === 'join:ABCDEF' && connects.join() === 'wss://ffa.legendmod.ml:8080', JSON.stringify({ rooms, connects }));
    Object.assign(app, { ws: 'wss://api.legendmod.ml/el-room/ABCDEF?t=spent', serverToken: 'api.legendmod.ml/el-room/ABCDEF', partyToken: '' });
    app.updateServerInfo();
    check('the server box shows a private room without its ticket', boxes['#server-ws'] === 'wss://api.legendmod.ml/el-room/ABCDEF', boxes['#server-ws']);
})();

/* private rooms (rooms/private-rooms.js, the real file in a small fake page): the room window and its broker requests */
interface RoomPage {
    env: ReturnType<typeof fakedom.makeEnv>;
    ctx: Record<string, unknown>;
    /* the broker requests made so far: their path and the function that answers them */
    asks: { path: string; body: string; answer(status: number, data?: unknown): void }[];
    click(id: string): void;
    state(): { code: string; url: string; lost: boolean };
}
const roomPage = (): RoomPage => {
    const asks: RoomPage['asks'] = [];
    const env = fakedom.makeEnv({}, {
        navigator: {},
        _lmMhT: (_k: string, en: string) => en, _lmTH: (_k: string, en: string) => en, lmT: (k: string) => k,
        fetch: (url: string, init?: { body?: string }) => new Promise((resolve) => {
            asks.push({ path: String(url).replace(/^.*\/el-rooms\//, ''), body: String(init && init.body || ''), answer: (status: number, data?: unknown) => resolve({ status, text: () => Promise.resolve(data === undefined ? '' : JSON.stringify(data)) }) });
        })
    });
    env.doc.createElementNS = (_ns: string, t: string) => fakedom.makeEl(env.doc, t);
    env.run(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'rooms', 'private-rooms.js'), 'utf8'));
    const ev = { stopPropagation() { }, preventDefault() { } };
    return {
        env, ctx: env.ctx, asks,
        click(id: string) {
            const el = env.doc.getElementById(id);
            if (!el) throw new Error('no #' + id);
            (el._ls.click || []).slice().forEach((f) => f(ev));
        },
        state() { const s = env.ctx._lmRoomState as { code: string; url: string; lost: boolean }; return { code: s.code, url: s.url, lost: s.lost }; }
    };
};

/* Close room answered after its window was closed: the 204 (room closed) or 404 (already gone) still
 * leaves the room and drops its owner key; the end of the room connection then offers no Rejoin
 * (it kept the closed room as current and popped the room window up with Rejoin) */
pending.push((async () => {
    const URL1 = 'wss://api.legendmod.ml/el-room/ABCDEF?t=tk';
    const run = async (status: number, socketEnd: 'during' | 'after'): Promise<string> => {
        const p = roomPage(), s = p.ctx._lmRoomState as Record<string, unknown>, store = p.ctx.localStorage as Storage;
        Object.assign(s, { code: 'ABCDEF', url: URL1, mode: 'ffa', name: '' });
        store.setItem('lmLastRoom', 'ABCDEF');
        store.setItem('lmRoomOwnerKeys', JSON.stringify({ ABCDEF: { k: 'abcdefghijklmnop1234', t: Date.now() } }));
        (p.ctx._lmRoomOpen as () => unknown)();
        p.click('lm-room-closeroom');
        p.click('lm-room-closeyes');
        p.click('lm-room-close');
        const closeOnClose = p.ctx._lmRoomOnClose as (ws: string) => void;
        if (socketEnd === 'during') closeOnClose(URL1);
        const ask = p.asks.find((a) => a.path === 'close');
        if (!ask) return 'no close request';
        ask.answer(status);
        for (let i = 0; i < 5; i++) await tick();
        if (socketEnd === 'after') closeOnClose(URL1);
        const st = p.state();
        return [st.code || '-', st.lost, store.getItem('lmRoomOwnerKeys') || 'nokey', store.getItem('lmLastRoom') || 'nolast',
            p.env.doc.getElementById('lm-room-modal') ? 'window' : 'nowindow'].join(' ');
    };
    const c204a = await run(204, 'after'), c204d = await run(204, 'during'), c404 = await run(404, 'after');
    check('private room: Close room answered 204/404 after its window was closed: the room is left, its owner key and last code dropped, and its connection end opens no Rejoin window',
        c204a === '- false nokey nolast nowindow' && c204d === '- false nokey nolast nowindow' && c404 === '- false nokey nolast nowindow',
        [c204a, c204d, c404].join(' | '));
    /* a refused or failed close with the connection lost meanwhile: the usual Rejoin, also with the window closed */
    const c500 = await run(500, 'during');
    check('private room: a failed Close room after its window was closed keeps the room; its connection that ended meanwhile is reported (lost, Rejoin window)',
        /^ABCDEF true \{"ABCDEF".* ABCDEF window$/.test(c500), c500);
})());

/* #146 LM-MED-ROOM-CONFIRM: the Close room confirm is for the room shown when it was asked: another tab
 * that owns a newer room meanwhile makes the Yes close nothing and ask again (before: the newer room
 * DEF567 was closed); asked again, it closes that room */
(() => {
    const p = roomPage(), store = p.ctx.localStorage as Storage;
    const keyA = { k: 'abcdefghijklmnop1234', t: Date.now() - 2000 };
    store.setItem('lmRoomOwnerKeys', JSON.stringify({ ABC234: keyA }));
    (p.ctx._lmRoomOpen as () => unknown)();
    p.click('lm-room-closeroom');
    const named = (p.env.doc.getElementById('lm-room-ownname') as { textContent: string; style: { display: string } } | null);
    const shown = !!named && named.style.display !== 'none' && named.textContent.indexOf('ABC234') >= 0;
    store.setItem('lmRoomOwnerKeys', JSON.stringify({ ABC234: keyA, DEF567: { k: 'qrstuvwxyzabcdef5678', t: Date.now() - 1000 } }));
    p.click('lm-room-closeyes');
    const stale = p.asks.filter((a) => a.path === 'close').length;
    p.click('lm-room-closeroom');
    p.click('lm-room-closeyes');
    const closes = p.asks.filter((a) => a.path === 'close').map((a) => (JSON.parse(a.body) as { code: string }).code);
    check('#146 LM-MED-ROOM-CONFIRM: the confirm names its room; a Yes after the owned rooms changed closes nothing, asked again it closes the room shown',
        shown && stale === 0 && closes.join() === 'DEF567', JSON.stringify({ shown, stale, closes }));
})();

/* the room link's QR code (_lmQrSvg): both copies of its format information (error correction M and
 * the mask) hold the same valid word where ISO 18004 puts them; the copy beside the top-left finder
 * was transposed (row and column swapped), so a reader of that copy found no valid format */
(() => {
    const p = roomPage();
    /* the 8 format words of level M (ISO 18004 table C.1, masks 0-7), bit 14 first */
    const M = ['101010000010010', '101000100100101', '101111001111100', '101101101001011', '100010111111001', '100000011001110', '100111110010111', '100101010100000'].map((b) => parseInt(b, 2));
    const read = (text: string): string => {
        const svg = (p.ctx._lmQrSvg as (t: string) => { attrs: Record<string, string>; children: { attrs: Record<string, string> }[] })(text);
        const size = +svg.attrs.viewBox.split(' ')[2];
        const g: number[][] = [];
        for (let r = 0; r < size; r++) g.push(new Array<number>(size).fill(0));
        String(svg.children[0].attrs.d).replace(/M(\d+),(\d+)/g, (_m, c: string, r: string) => { g[+r][+c] = 1; return ''; });
        let a = 0, b = 0;
        /* grid[row][col]; bit i of the word */
        for (let i = 0; i < 6; i++) a |= g[i][8] << i;
        a |= g[7][8] << 6 | g[8][8] << 7 | g[8][7] << 8;
        for (let i = 9; i < 15; i++) a |= g[8][14 - i] << i;
        for (let i = 0; i < 8; i++) b |= g[8][size - 1 - i] << i;
        for (let i = 8; i < 15; i++) b |= g[size - 15 + i][8] << i;
        return size + ':' + (a === b && M.indexOf(a) !== -1 ? 'M' + M.indexOf(a) : a.toString(2) + '/' + b.toString(2)) + (g[size - 8][8] ? '' : ' nodark');
    };
    const qs = ['https://www.legendmod.ml/play.html?room=ABC234', 'https://www.legendmod.ml/play.html?room=ZZZZZZ&x=' + 'y'.repeat(30)].map(read);
    check('private room QR: both format information copies hold the same level M word at their ISO 18004 places (versions 4 and 5 here)',
        qs.every((q) => /^\d+:M[0-7]$/.test(q)) && qs[0].split(':')[0] === '33' && qs[1].split(':')[0] === '37', qs.join(' | '));
})();

/* BOT-09: one protocol version. master.setProtocolVersion (the version read from agario.core.js)
 * changes master's only; the real onOpen sends master's in the 254 handshake, the player's copy
 * follows it and the in-page bots (window.gameBots) get the same version, with no reload */
(() => {
    const { block } = differential;
    const w = world({}), L = w.LM, noop = (): void => { }, store = new Map<string, string>();
    const spv = block(msrc, '        setProtocolVersion(serverVersion) {');
    if (!spv) throw new Error('code not found: setProtocolVersion');
    /* the version change's reconnect (#137 gap 1: the multibox units' handshake is stale too, LM._lmMbHandshakeChanged) */
    const vrc = block(msrc, '        _lmVersionReconnect() {');
    if (!vrc) throw new Error('code not found: _lmVersionReconnect');
    let hsChanged = 0;
    const master = Object.assign((new Function('self', 'consoleMsgLMMaster', 'console', 'return ({' + spv + ',\n' + vrc + '});') as (...a: unknown[]) => {
        setProtocolVersion(s: string): void;
    })({ localStorage: { setItem: (k: string, v: string) => store.set(k, String(v)) }, legendmod: { _lmMbHandshakeChanged() { hsChanged++; } } }, '', { log: noop }),
    { protocolVersion: 23, reconnects: 0, reconnect(same?: boolean) { if (same === true) this.reconnects++; return true; } });
    w.win.master = master as unknown as Record<string, unknown>; w.win.gameBots = {}; w.win.customProtol = 6; w.win.customClient = 1;
    const stub = mkStub();
    const base: Record<string, unknown> = { window: w.win, master, LM: L, console: { log: noop, warn: noop, error: noop }, Date: { now: () => w.now }, setTimeout: () => 0, clearTimeout: noop,
        setInterval: () => 0, clearInterval: noop, ReqPing: noop, Object, Array, String, Number, Boolean, JSON, Math, DataView, ArrayBuffer, undefined };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    const real = (new Function('scope', 'with (scope) { return ({' + srcAst.members('LM/onOpen', 'onError') + '}); }') as (s: unknown) => { onOpen(): void })(scope);
    let sent: DataView[] = [];
    Object.assign(L, { onOpen: real.onOpen, _lmNetDiagStart: noop, createView: (n: number) => new DataView(new ArrayBuffer(n)), sendMessage: (v: DataView) => sent.push(v), protocolVersion: 23, clientVersion: 31200 });
    const open = (url: string, integrity: boolean): number | null => {
        sent = []; L.connect(url); L.serverType = integrity ? 'agario' : 'private'; L.connectionIntegrity = integrity;
        L.socket!.readyState = 1; L.socket!.onopen!();
        const hs = sent.find((v) => v.getUint8(0) === 254);
        return hs ? hs.getUint32(1, true) : null;
    };
    const v1 = open(AG, true), b1 = w.win.gameBots.protocolVersion;
    master.setProtocolVersion('24');
    const v2 = open(AG, true), b2 = w.win.gameBots.protocolVersion;
    check('BOT-09: after setProtocolVersion the player sends master\'s new version (no reload), the bots get the same one; the same-server reconnect marks the multibox units\' handshake stale once (#137 gap 1)',
        v1 === 23 && b1 === 23 && master.reconnects === 1 && hsChanged === 1 && master.protocolVersion === 24 && v2 === 24 && L.protocolVersion === 24 && b2 === v2 && store.get('ogarioProtocolVersion') === '24',
        JSON.stringify({ v1, b1, v2, b2, lm: L.protocolVersion, m: master.protocolVersion }));
    const v3 = open(EL, false), b3 = w.win.gameBots.protocolVersion;
    check('BOT-09: a server without integrity still sends window.customProtol, and the bots get it', v3 === 6 && b3 === 6, JSON.stringify({ v3, b3 }));
})();

/* #48 & #47: delayed server-switch UI/audio timer (100 ms) and delayed private login timer (200 ms)
 * cancel on disconnect / supersede / domain-switch wait and check socket + _connectSeq ownership */
(() => {
    const fxEnv = (loggedIn: boolean) => {
        const calls: string[] = [];
        const stub = mkStub();
        const w: { now: number; timers: WorldTimer[]; tid: number; sockets: WorldSocket[] } = { now: 0, timers: [], tid: 0, sockets: [] };
        const setTimeout_ = (fn: () => void, ms?: number): number => { const id = ++w.tid; w.timers.push({ id, fn, at: w.now + (ms || 0) }); return id; };
        const clearTimeout_ = (id: number): void => { const i = w.timers.findIndex((x) => x.id === id); if (i >= 0) w.timers.splice(i, 1); };
        class WS implements WorldSocket {
            static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
            url: string; readyState = 1;
            constructor(u: string) { this.url = u; w.sockets.push(this); }
            send() { } close() { this.readyState = 3; }
        }
        let LM!: WorldLM;
        const masterLogins: Array<{ ws: string | null; seq: number }> = [];
        const masterState = {
            connectionGeneration: 4, curValidFindServer: 0, findServerTimer: null, context: null as string | null,
            _lmResetRealmRecovery() { },
            login: () => { masterLogins.push({ ws: LM.ws, seq: LM._connectSeq }); }
        };
        const discSrc = srcAst.members('disconnect');
        const win = new Proxy({
            agarioUID: loggedIn ? 'uid' : '', expandingLandUID: '', _lmReplayQuiet: false,
            /* stub protocol steps, but no connect step: these servers open their socket in _finishConnect (ARCH-A8) */
            lmProtocolAdapterFor: () => ({ name: 'agario', onOpen: stub, onMessage: stub, onClose: stub }),
            logout(this: { agarioUID: string; expandingLandUID: string }) { this.agarioUID = ''; this.expandingLandUID = ''; masterState.context = null; },
            master: masterState,
            core: null as unknown as { disconnect(): void; connect(u: string): void }
        } as Record<string, unknown>, {
            get: (t, k) => (typeof k === 'string' && k in t ? t[k] : stub),
            set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; }
        }) as unknown as { agarioUID: string; expandingLandUID: string; master: typeof masterState; core: { disconnect(): void; connect(u: string): void }; legendmod: WorldLM };
        const base: Record<string, unknown> = {
            window: win, master: win.master, WebSocket: WS, setTimeout: setTimeout_, clearTimeout: clearTimeout_,
            setInterval: () => 0, clearInterval: () => { }, console: { log() { }, warn() { }, error() { } },
            Date: { now: () => w.now }, Math: Object.assign(Object.create(Math) as object, { random: () => 0.5 }),
            Object, Array, String, Number, Boolean, JSON, parseInt, URL, URLSearchParams, Promise, DataView, ArrayBuffer, undefined, Error,
            _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs,
            application: new Proxy({ createView: (n: number) => new DataView(new ArrayBuffer(n)) } as Record<string, unknown>, { get: (t, k) => (typeof k === 'string' && k in t ? t[k] : () => stub) }),
            pauseVideos: () => calls.push('pv'), Universalchatfix: () => calls.push('ucf'), preEmbPassword: () => calls.push('pep')
        };
        const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
        const onOpenSrc = srcAst.members('LM/onOpen', 'onError');
        LM = Object.assign((new Function('scope', 'with (scope) { return ({' + methods + ',\n' + onOpenSrc + '}); }') as (s: unknown) => Record<string, unknown>)(scope), {
            flushCellsData() { }, replayfunctions() { }, flushMegaFFAscore() { }, _lmResetFreezeDetector() { }, _lmNetDiagEnd() { },
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            isSocketOpen(this: WorldLM) { return !!(this.socket && this.socket.readyState === 1); },
            sendMessage() { return true; }, onMessage() { }, mapEvent: {}, decayInfo: {}, _lmNetDiagStart() { },
            protocolVersion: 23, clientVersion: 31200
        }) as unknown as WorldLM;
        base.LM = LM;
        win.legendmod = LM;
        const coreObj = (new Function('scope', 'with (scope) { return ({' + discSrc + '}); }') as (s: unknown) => { disconnect(): void; connect(u: string): void })(scope);
        coreObj.connect = (u) => LM.connect(u);
        win.core = coreObj;
        const run = (t: number): void => { for (;;) { w.timers.sort((x, y) => x.at - y.at); if (!w.timers.length || w.timers[0].at > t) break; const x = w.timers.shift()!; w.now = x.at; x.fn(); } w.now = t; };
        return { w, LM, win, calls, masterLogins, run };
    };

    // #48: rapid A -> B cancels A's 100ms timer; only B fires
    const e1 = fxEnv(false);
    e1.LM.connect('wss://one.example:8080');
    e1.LM.connect('wss://two.example:8080');
    e1.run(150);
    const rapidOk = JSON.stringify(e1.calls) === JSON.stringify(['pv', 'ucf', 'pep']);
    // #48: disconnect before 100ms cancels pending timer
    e1.calls.length = 0;
    e1.LM.connect('wss://three.example:8080');
    e1.LM.closeConnection();
    e1.run(400);
    const closeOk = e1.calls.length === 0;
    // #48: A followed by B entering _accountDomainSwitchTimer (500ms wait) cancels A's 100ms timer immediately
    const e2 = fxEnv(true);
    e2.LM.connect(AG);
    e2.LM.connect('wss://priv.example:8080'); // triggers unsupported-server logout 500ms delay before _connectSeq increments
    e2.run(200);
    const switchWaitOk = e2.calls.length === 0;
    check('#48: rapid switch, closeConnection and domain-switch wait cancel stale 100ms UI/video callbacks',
        rapidOk && closeOk && switchWaitOk, JSON.stringify({ rapidOk, closeOk, switchWaitOk, c1: e1.calls, c2: e2.calls }));

    // #47: onOpen 200ms master.login fallback checks socket, _connectSeq, readiness and serverType
    const e3 = fxEnv(false);
    e3.LM.connect('wss://priv-a.example:8080'); e3.LM.onOpen(); // same private socket stays open -> logs in
    e3.run(250);
    const samePrivOk = e3.masterLogins.length === 1 && e3.masterLogins[0].ws === 'wss://priv-a.example:8080';
    e3.masterLogins.length = 0;
    e3.LM.connect('wss://priv-a.example:8080'); e3.LM.onOpen();
    e3.LM.connect(EL); // switch to EL within 200ms cancels priv-a login
    e3.run(500);
    const switchToElOk = e3.masterLogins.length === 0;
    e3.LM.connect(AG); e3.LM.onOpen(); // official agar.io uses opcode 241, not 200ms timer
    e3.LM.connect(EL); e3.LM.onOpen(); // EL uses LW beacon
    e3.run(800);
    const noAgElOk = e3.masterLogins.length === 0;
    e3.LM.connect('wss://priv-b.example:8080'); e3.LM.onOpen();
    e3.LM.closeConnection(); // disconnect before 200ms
    e3.run(1100);
    const discOk = e3.masterLogins.length === 0;
    e3.LM.connect('wss://priv-c.example:8080'); e3.LM.onOpen();
    e3.LM.isLegendWorld = true; // beacon promoted connection to Expanding Land before 200ms
    e3.run(1400);
    const beaconOk = e3.masterLogins.length === 0;
    check('#47: delayed login fires once on unchanged open private socket and cancels on switch, EL/agario, close or beacon',
        samePrivOk && switchToElOk && noAgElOk && discOk && beaconOk,
        JSON.stringify({ samePrivOk, switchToElOk, noAgElOk, discOk, beaconOk, logins: e3.masterLogins }));

    // Callback identity matters even when the generation and socket did not change.
    const owned = fxEnv(false), L = owned.LM;
    const entry = (name: string): WorldTimer => owned.w.timers.find((t) => t.id === L[name])!;
    L.connect('wss://one.example:8080');
    const oldFx = entry('_lmConnFxTimer'), oldWatch = entry('_lmConnWatchTimer');
    L.connect('wss://two.example:8080');
    const currentFx = L._lmConnFxTimer, currentWatch = L._lmConnWatchTimer;
    oldFx.fn(); oldWatch.fn();
    check('timer ownership: old UI and watchdog callbacks cannot release replacement handles',
        L._lmConnFxTimer === currentFx && L._lmConnWatchTimer === currentWatch && owned.calls.length === 0);
    L.onOpen();
    const oldLogin = entry('_lmLoginTimer');
    L.onOpen();
    const currentLogin = L._lmLoginTimer;
    oldLogin.fn();
    check('timer ownership: rearmed login on the same socket ignores obsolete callback',
        L._lmLoginTimer === currentLogin && owned.masterLogins.length === 0);
    owned.run(250);
    check('timer ownership: replacement UI and login callbacks each run once',
        owned.calls.length === 3 && owned.masterLogins.length === 1);
    /* #136 LAT-06: a socket open starts the LZ4 WASM decoder's async init once (not again while it loads or
     * once it is ready); the handshake went out before it and nothing waits for it */
    {
        const lzEnv = fxEnv(false), LZ = lzEnv.LM as typeof L & { _lmLz4WasmInit?: () => void };
        const lw = lzEnv.win as unknown as Record<string, unknown>;
        let inits = 0;
        lw._lz4wasm = undefined; lw._lz4wasmLoading = undefined;
        LZ._lmLz4WasmInit = () => { inits++; lw._lz4wasmLoading = true; };
        LZ.connect('wss://one.example:8080'); LZ.onOpen();
        const once = inits;
        LZ.onOpen();
        lw._lz4wasmLoading = false; lw._lz4wasm = {};
        LZ.onOpen();
        check('#136 LAT-06 onOpen starts the LZ4 WASM init once; not again while it loads or once ready', once === 1 && inits === 1, once + '/' + inits);
    }
    // Closing a still-opening socket must cancel its UI and watchdog, not just stability.
    L.connect(EL);
    const closingFx = entry('_lmConnFxTimer'), closingWatch = entry('_lmConnWatchTimer');
    L.socket!.readyState = 3; L.socket!.onclose!({ code: 1006 });
    const firstRetry = entry('_reconnTimer');
    closingFx.fn(); closingWatch.fn();
    check('timer ownership: unexpected close cancels socket UI and watchdog',
        L._lmConnFxTimer === null && L._lmConnWatchTimer === null && owned.calls.length === 3 && !!firstRetry);
    L.connect(EL); L.socket!.readyState = 3; L.socket!.onclose!({ code: 1006 });
    const secondRetry = L._reconnTimer, opened = owned.w.sockets.length;
    firstRetry.fn();
    check('timer ownership: stale retry cannot remove newer retry or reopen old socket',
        L._reconnTimer === secondRetry && owned.w.sockets.length === opened);
    const finalRetry = entry('_reconnTimer');
    owned.win.core.disconnect();
    finalRetry.fn();
    check('intentional close: retry and recovery targets cleared, retained callback inert',
        L._reconnTimer === null && L._lmReconnWs === null && L._lmReconnGaveUpWs === null &&
        L._lmReopenLost() === false && owned.w.sockets.length === opened);
    // A thrown connection callback must not leave the private retry classification active.
    L._lmReconnGaveUpWs = L.ws = EL;
    const connect = owned.win.core.connect;
    owned.win.core.connect = () => { throw new Error('test failure'); };
    let threw = false;
    try { L._lmReopenLost(); } catch (_) { threw = true; }
    owned.win.core.connect = connect;
    check('retry ownership: thrown connect clears auto-reconnect flag', threw && L._lmAutoReconnect === false);

    // #48 (500ms _accountDomainSwitchTimer): explicit core.disconnect() cancels and invalidates resume;
    // supersede A -> deferred B -> C runs only C (even if stale B callback is invoked); master generation change aborts;
    // uninterrupted deferred B resumes once and keeps _connectSeq generation binding.
    const d1 = fxEnv(true);
    d1.LM.connect(AG);
    const sockBeforeDisc = d1.w.sockets.length;
    d1.LM.connect('wss://priv-b.example:8080');
    d1.win.core.disconnect();
    d1.run(600);
    const discCancelOk = d1.w.sockets.length === sockBeforeDisc && !d1.LM._accountDomainSwitchTimer &&
        d1.win.master.connectionGeneration === 4 && !d1.LM._resumeAccountDomainSwitchTarget;

    // Cross-domain EL -> AG interrupted by explicit disconnect (even if a stale timer callback is manually run)
    const d2 = fxEnv(true);
    d2.LM.connect(EL);
    d2.LM.connect(AG);
    const staleEntry = d2.w.timers.slice(-1)[0];
    d2.win.core.disconnect();
    if (staleEntry) staleEntry.fn();
    d2.run(600);
    const crossDiscOk = d2.w.sockets.length === 1 && d2.win.master.connectionGeneration === 4 && !d2.LM._resumeAccountDomainSwitchTarget;

    // Supersede deferred B with C, and invoke B's stale callback after cancellation (must not clear C's handle)
    const d3 = fxEnv(true);
    d3.LM.connect(AG);
    d3.LM.connect('wss://priv-b.example:8080');
    const staleB = d3.w.timers.slice(-1)[0];
    d3.LM.connect('wss://priv-c.example:8080');
    const cHandle = d3.LM._accountDomainSwitchTimer;
    if (staleB) staleB.fn();
    const staleKeptHandle = d3.LM._accountDomainSwitchTimer === cHandle;
    d3.run(600);
    const supersedeOk = staleKeptHandle && d3.w.sockets.length === 2 && d3.w.sockets[1].url === 'wss://priv-c.example:8080';

    // Master connectionGeneration supersede without _connectSeq change aborts stale AG resume
    const d4 = fxEnv(false);
    d4.LM.connect(EL);
    d4.win.expandingLandUID = 'el-uid';
    d4.LM.connect(AG);
    const armedD4 = d4.w.sockets.length === 1 && !!d4.LM._accountDomainSwitchTimer;
    d4.win.master.connectionGeneration++;
    d4.run(600);
    const masterSupOk = armedD4 && d4.w.sockets.length === 1 && d4.win.master.connectionGeneration === 5;

    // Uninterrupted deferred cross-domain resume connects B once, bumps master gen, and clears resume target
    const d5 = fxEnv(false);
    d5.LM.connect(EL);
    d5.win.expandingLandUID = 'el-uid';
    d5.LM.connect(AG);
    const seqPre = d5.LM._connectSeq || 0;
    d5.run(600);
    const normalResumeOk = d5.w.sockets.length === 2 && d5.w.sockets[1].url === AG &&
        d5.win.master.connectionGeneration === 5 && !d5.LM._resumeAccountDomainSwitchTarget && (d5.LM._connectSeq || 0) > seqPre;
    const seqPost = d5.LM._connectSeq;
    d5.LM.connect(AG);
    const sameUrlSeqOk = d5.w.sockets.length === 3 && (d5.LM._connectSeq || 0) > seqPost;
    check('#48: 500ms _accountDomainSwitchTimer cancels on core.disconnect(), resists stale callbacks on supersede or master gen bump, and resumes cleanly once',
        discCancelOk && crossDiscOk && supersedeOk && masterSupOk && normalResumeOk && sameUrlSeqOk,
        JSON.stringify({ discCancelOk, crossDiscOk, supersedeOk, masterSupOk, normalResumeOk, sameUrlSeqOk, gen5: d5.win.master.connectionGeneration }));
})();

/* AM-2: picking a region runs changeregion once (Private ran it twice: two deleteGamemode, two
 * synchronous connects). The pages' #region has no inline onchange; the delegated handler of setUI
 * sets app.region and leaves Expanding Land, then runs it. */
(() => {
    const pages = ['play.html'];
    const inline = pages.map((p) => { const m = /<select[^>]*\sid="region"[^>]*>/.exec(fs.readFileSync(path.join(root, p), 'utf8')); return m ? /\sonchange\s*=/i.test(m[0]) : null; });
    const i = src.indexOf('$(document).on("change", "#region"'), j = src.indexOf('/* If Private was already selected', i);
    const handlers: Array<(this: { value: string }) => void> = [];
    let runs = 0;
    const LM = { isLegendWorld: true }, ogario = { isLegendWorld: true }, app: { region?: string } = {};
    /* application.region goes through its owner (master-client.js setRegionCopies, STATE-8) */
    const copies: string[] = [];
    const master = { setRegionCopies(r: string, to: string[], a: { region?: string }) { copies.push(to.join()); if (to.indexOf('app') >= 0 && a) a.region = r; } };
    /* the flag's writer (world-state.js lmSetLegendWorld, STATE-7) */
    const setters: { window: Record<string, unknown> } = { window: {} };
    vm.runInNewContext(sourcePaths.readWorldSetters(), setters);
    if (i >= 0 && j > i) new Function('$', 'document', 'app', 'LM', 'ogario', 'changeregion', 'master', 'lmSetLegendWorld', src.slice(i, j))(
        (t: unknown) => ({ on(ev: string, sel: string, fn: (this: { value: string }) => void) { if (t === 'DOC' && ev === 'change' && sel === '#region') handlers.push(fn); } }), 'DOC', app, LM, ogario, () => { runs++; }, master, setters.window.lmSetLegendWorld);
    const regionSel = { value: 'Private' };
    handlers.forEach((fn) => fn.call(regionSel));
    check('AM-2: one change of #region runs changeregion once (no inline onchange on play.html, one delegated handler)',
        inline.every((x) => x === false) && handlers.length === 1 && runs === 1 && app.region === 'Private' && copies.join('|') === 'app' && LM.isLegendWorld === false && ogario.isLegendWorld === false,
        JSON.stringify({ inline, handlers: handlers.length, runs, region: app.region, copies }));
})();

/* AM-2b: a private server joined without the Private list (Join box, link, server search) shows
 * Private in #region; picking the region of the arena before again reconnects (the real changeregion:
 * master saw that region still connected and did nothing). On an agar.io arena it stays as it was. */
(() => {
    const run = (serverType: string): string => {
        const calls: string[] = [];
        const master = { region: 'EU-London', connectionActive: true, setRegion(r: string) { calls.push(r + ':' + master.connectionActive); } };
        const win = { legendmod: { ws: 'wss://x', serverType: serverType }, gamemodeBackup: null as string | null, master: master, _lmGamemodeSeq: 0 };
        const $ = (sel: string) => ({ val: () => sel === '#region' ? 'EU-London' : '', empty() { }, append() { }, prop() { return { change() { } }; } });
        (new Function('window', '$', 'master', 'deleteGamemode', srcAst.symbol('changeregion') + '\nchangeregion();') as (...a: unknown[]) => void)(win, $, master, () => { });
        return calls.join();
    };
    const el = run('expandingland'), arena = run('agario');
    check('AM-2b: back to the same region from a private server joined without the list reconnects; on an agar.io arena it does not',
        el === 'EU-London:false' && arena === 'EU-London:true', JSON.stringify({ el, arena }));
})();

/* The 102 queue overflow (the real onMobileData of proto-account.js): the socket is dropped as a lost
 * connection, its handlers at once, then onClose (the one reconnect path, the menu back) after this
 * message; no closeConnection with a connect of its own. A connect or disconnect meanwhile keeps it. */
pending.push((async () => {
    const code = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'proto-account.js'), 'utf8');
    const run = async (moveOn: boolean): Promise<string> => {
        const log: string[] = [];
        const noop = (): void => { };
        const sock = { readyState: 1, OPEN: 1, onopen: noop as (() => void) | null, onmessage: noop as (() => void) | null, onerror: noop as (() => void) | null, onclose: noop as (() => void) | null, close() { sock.readyState = 2; log.push('close'); } };
        const LM: Record<string, unknown> = {
            ws: 'wss://arena.example', socket: sock, _connectSeq: 5, _lmProtoEpoch: 0, _lmProtoTailKey: '5:0', _lmProtoTailLen: 256, _lmProtoTail: Promise.resolve(),
            isSocketOpen() { return LM.socket === sock && sock.readyState === 1; },
            onClose(t: { code: number; target: unknown }) { log.push('onClose ' + t.code + (t.target === sock ? ' own' : '')); },
            closeConnection() { log.push('closeConnection'); },
            connect() { log.push('connect'); }
        };
        const win: Record<string, unknown> = { legendmod: LM, decodeMobileData: () => ({ compressedData: [1] }),
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)) };
        vm.runInNewContext(code, { window: win, console: { warn: noop, log: noop, error: noop }, setTimeout, Promise });
        (LM.onMobileData as (m: Uint8Array) => void)(new Uint8Array([8]));
        const gone = sock.onopen === null && sock.onmessage === null && sock.onerror === null && sock.onclose === null;
        const before = log.join();
        if (moveOn) LM._connectSeq = 6;
        await new Promise((r) => setTimeout(r, 80));
        return (gone ? '' : 'handlers kept;') + before + '|' + log.join();
    };
    const same = await run(false), moved = await run(true);
    check('102 queue overflow: the socket is dropped as a lost connection (handlers, close, then onClose once: the one reconnect path); a newer connection meanwhile keeps it',
        same === 'close|close,onClose 4413 own' && moved === 'close|close', JSON.stringify({ same, moved }));
    /* #146 LM-B55 (pass 14a): a message the shared inflate queue refused (full: native-proto.js lmOverload) is not
     * skipped like a broken one: the session's queue ends there (the later messages of it are not applied over
     * the one lost) and the live socket goes the same way; a broken message is skipped as before */
    const runQ = async (failKind: 'overload' | 'broken'): Promise<string> => {
        const log: string[] = [];
        const noop = (): void => { };
        const sock = { readyState: 1, OPEN: 1, onopen: noop as (() => void) | null, onmessage: noop as (() => void) | null, onerror: noop as (() => void) | null, onclose: noop as (() => void) | null, close() { sock.readyState = 2; log.push('close'); } };
        const LMq: Record<string, unknown> = {
            ws: 'wss://arena.example', socket: sock, _connectSeq: 5, _lmProtoEpoch: 0,
            isSocketOpen() { return LMq.socket === sock && sock.readyState === 1; },
            onClose(t: { code: number }) { log.push('onClose ' + t.code); }
        };
        let n = 0;
        const fail = (): Error => { const e: Error & { lmOverload?: boolean } = new Error(failKind === 'overload' ? 'Global inflate queue full' : 'bad data'); if (failKind === 'overload') e.lmOverload = true; return e; };
        const win: Record<string, unknown> = {
            legendmod: LMq, decodeMobileData: () => ({ compressedData: [1] }),
            decodeCompressedMobileData: () => { n++; const id = n; return id === 3 ? Promise.reject(fail()) : Promise.resolve({ type: 20, id }); },
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
        };
        vm.runInNewContext(code, { window: win, console: { warn: noop, log: noop, error: noop }, setTimeout, Promise });
        LMq._lmAccountResponseContext = () => () => true;
        LMq.unpackageMessage = (r: { uncompressedData: { id: number } }) => { log.push('apply ' + r.uncompressedData.id); };
        for (let i = 0; i < 4; i++) (LMq.onMobileData as (m: Uint8Array) => void)(new Uint8Array([8]));
        await new Promise((r) => setTimeout(r, 30));
        return log.join();
    };
    const overload = await runQ('overload'), broken = await runQ('broken');
    check('102 LM-B55 (pass 14a): a message refused by the full shared inflate queue ends the session\'s queue (the later one not applied over it) and drops the live socket as lost; a broken message is skipped as before',
        overload === 'apply 1,apply 2,close,onClose 4413' && broken === 'apply 1,apply 2,apply 4', JSON.stringify({ overload, broken }));
})());

/* A full (QuotaExceededError) or blocked storage on agar.io's login (102 type 11) and Game Over (102 type 62):
 * the saved config id and LegendModDeath's total mass threw out of the packet before the rest of the login
 * (skin map, wallet, stats, user info) and before the death screen (application.onPlayerDeath). The real
 * _lmProtoLogin (proto-account.js), _lmOp102GameOver (packet-dispatcher.js) and LegendModDeath (agar-actions.js). */
(() => {
    const quota = (): never => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; };
    const storage = { getItem: () => null, setItem: quota, removeItem() { } };
    const login = sourceAst.symbols(_lmReadSource('LMexpress/engine/core/world/proto-account.js').replace(/\r\n/g, '\n'), 'proto-account.js').members('_lmProtoLogin');
    const gameOver = sourceAst.symbols(_lmReadSource('LMexpress/engine/core/world/packet-dispatcher.js').replace(/\r\n/g, '\n'), 'packet-dispatcher.js').members('_lmOp102GameOver');
    const death = sourceAst.symbols(_lmReadSource('LMexpress/engine/core/agar-config/agar-actions.js').replace(/\r\n/g, '\n'), 'agar-actions.js').symbol('LegendModDeath');
    const calls: string[] = [];
    const win: Record<string, unknown> = {
        localStorage: storage, getLatestconfigVersion: '15',
        lmIdentitySet() { }, _lmNoteLeaguesReset() { }, _lmNormalizeOfficialUID: () => '',
        application: { onPlayerDeath() { calls.push('death screen'); } }
    };
    const noop = (): void => { };
    const make = new Function('window', 'LM', 'legendmod', 'application', 'localStorage', '_lmBuildVanillaSkinUrlMap', '_isExpandingLandClient', 'lmT', 'console', 'setTimeout', 'clearTimeout',
        death + '\nreturn { serverType: \'agario\', user: null, updateWalletInfo() { this._wallet(); }, ' + login + ', ' + gameOver + ' };') as (...a: unknown[]) => {
            _wallet(): void; _lmProtoLogin(u: unknown): void; _lmOp102GameOver(node: unknown): void;
        };
    const pd = make(win, {}, { totalPlayerMass: 1234 }, win.application, storage, () => { calls.push('skin map'); }, () => false, (k: string) => k,
        { log: noop, warn: noop, error: noop }, () => 0, noop);
    pd._wallet = () => { calls.push('wallet'); };
    const thrown: string[] = [];
    try { pd._lmProtoLogin({ latestConfiguration: 12345, userInfo: { userId: 'facebook$1' } }); } catch (e) { thrown.push('login: ' + (e as Error).name); }
    try { pd._lmOp102GameOver({}); } catch (e) { thrown.push('game over: ' + (e as Error).name); }
    check('a full storage on the agar.io login and Game Over: the login goes on (config id in effect, skin map, wallet) and the death screen shows',
        !thrown.length && calls.join() === 'skin map,wallet,death screen' && win.agarversion === 'v15/12345/',
        JSON.stringify({ thrown, calls, agarversion: win.agarversion }));
})();

/* Load L7 on the game page: the Google sign-in setup (gapiAsyncInit) of our own sites runs on DOMContentLoaded
 * (at once when the page is past 'loading'), not on window load: a stalled third-party script held load and
 * L1's 10 s check then told a returning Google player that Google sign-in is blocked. The setup is the
 * generated lm-startup-google-sdk region of play.html (modules/boot/inline/google-sdk.ts), run as served. */
(() => {
    const res = ['play.html'].map((p) => {
        const html = fs.readFileSync(path.join(root, p), 'utf8');
        let code: string;
        try { code = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(root, p, html), 'lm-startup-google-sdk').code; } catch (e) { return p + ': ' + (e as Error).message; }
        const run = (readyState: string) => {
            const r: { inits: number; doc: string[]; win: string[] } = { inits: 0, doc: [], win: [] };
            const win = { gapiAsyncInit: () => { r.inits++; }, addEventListener: (ev: string) => r.win.push(ev) };
            const doc = { readyState, addEventListener: (ev: string, fn: () => void) => { r.doc.push(ev); if (ev === 'DOMContentLoaded') fn(); }, createElement: () => ({}), head: { appendChild() { } } };
            new Function('window', 'document', 'location', code)(win, doc, { hostname: 'www.legendmod.ml' });
            return r;
        };
        const a = run('loading'), b = run('interactive');
        return a.inits === 1 && a.doc.join() === 'DOMContentLoaded' && !a.win.length && b.inits === 1 && !b.doc.length && !b.win.length ? 'ok' : p + ': ' + JSON.stringify([a, b]);
    });
    check('L7: play.html sets up Google sign-in on DOMContentLoaded (at once past loading), never on window load',
        res.every((x) => x === 'ok'), res.join(' | '));
})();

/* EN-1: a shared private-server link (?sip=wss://party.delt.io&r=Private&m=10020, modules/server/auto-join.js
 * joinSIPonstart) builds the Private list with deleteGamemode(), whose 100 ms timer selected 5001 and fired the
 * change handler: core.connect(Expanding Land FFA) replaced the link's server joined meanwhile, and the
 * link's mode (m=) was lost. The real deleteGamemode and joinSIPonstart run with a small jQuery. */
(() => {
    const block = (s: string, start: string): string => {
        const i = s.indexOf(start); if (i < 0) throw new Error('code not found: ' + start);
        for (let d = 0, k = s.indexOf('{', i); k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && !--d) return s.slice(i, k + 1); }
        throw new Error('unbalanced: ' + start);
    };
    const rg = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js').replace(/\r\n/g, '\n');
    const aj = _lmReadSource('LMexpress/modules/server/auto-join.js').replace(/\r\n/g, '\n');
    const run = (link: string) => {
        const dom: { region: string; gm: string; opts: Array<{ text: string; value: string }>; handlers: Array<(e: { isTrigger: number }) => void>; token: string } = { region: '', gm: '', opts: [], handlers: [], token: '' };
        const connects: string[] = [], timers: Array<() => void> = [], fetched: string[] = [];
        const LMo: { ws: string | null; _connectSeq: number; gameMode?: string } = { ws: null, _connectSeq: 0 };
        const ctx: {
            document: { documentElement: Record<string, unknown> };
            core: { connect(u: string): void };
            joinSIPonstart?: () => void;
            deleteGamemode?: () => void;
            _lmPrivGmPrev?: string;
            [k: string]: unknown;
        } = {
            document: { documentElement: {} },
            core: { connect: (u: string) => { connects.push(u); LMo.ws = u; LMo._connectSeq++; } }
        };
        const $ = Object.assign((sel: unknown) => {
            if (sel === '#region') return { val: (v?: string) => v === undefined ? dom.region : (dom.region = String(v)) };
            if (sel === '#server-token') return { val: (v?: string) => v === undefined ? dom.token : (dom.token = String(v)) };
            /* the automatic ?sip= start passes the origin 'lm-launch' (auto-join.js, #80 AT); the menu's Join handler reads it */
            if (sel === '#server-join') return {
                click: () => ctx.core.connect(dom.token),
                trigger: (ev: string, args?: unknown[]) => {
                    if (ev !== 'click' || !args || args[0] !== 'lm-launch') throw new Error('unexpected launch dispatch');
                    ctx.core.connect(dom.token);
                }
            };
            if (sel === ctx.document || sel === 'DOC') return { one() { }, off() { } };
            if (sel === '#gamemode') {
                const o = {
                    html: () => '<agar options>', empty: () => { dom.opts = []; return o; }, append: (opt: { text: string; value: string }) => { dom.opts.push(opt); return o; },
                    val: (v?: string) => { if (v === undefined) return dom.gm; dom.gm = String(v); return o; },
                    off: () => { dom.handlers = []; return o; }, on: (_t: string, f: (e: { isTrigger: number }) => void) => { dom.handlers.push(f); return o; },
                    trigger: () => { dom.handlers.forEach((f) => f({ isTrigger: 3 })); return o; },
                    0: { set selectedIndex(i: number) { dom.gm = dom.opts[i].value; } }
                };
                return o;
            }
            const m = typeof sel === 'string' ? /^#gamemode option\[value="([^"]+)"\]/.exec(sel) : null;
            if (m) {
                const has = dom.opts.some((x) => x.value === m[1]);
                const o = { length: has ? 1 : 0, prop: () => o, change: () => { dom.gm = m[1]; dom.handlers.forEach((f) => f({ isTrigger: 3 })); return o; } };
                return o;
            }
            return { length: 0, val: () => '' };
        }, { each: (arr: unknown[], f: (i: number, x: unknown) => void) => arr.forEach((x, i) => f(i, x)) });
        const q = new URL(link).searchParams;
        Object.assign(ctx, {
            $, window: ctx, legendmod: LMo, lmT: (k: string) => k, xT: (k: string) => k, _lmxT: (k: string) => k, _lmxE: (k: string) => k, toastr: { error() { } },
            /* the launch link: LM.launch (modules/boot/launch-params.js) */
            LM: { server: {}, launch: Object.freeze({ url: link, searchSip: q.get('sip'), realmodePS: q.get('m') }) },
            localStorage: { getItem: () => null, setItem() { } },
            Option: function (this: { text: string; value: string }, t: string, v: string) { this.text = t; this.value = String(v); },
            setTimeout: (f: () => void) => { timers.push(f); return timers.length; }, clearTimeout() { }, parseInt, String, Object, RegExp, Math, Number, Array, JSON, Date,
            fetch: (u: string) => { fetched.push(u); return new Promise(() => { }); }, console: { log() { } },
            getParameterByName: (n: string) => q.get(n), region: q.get('r'), realmode: q.get('m'),
            /* master-client.js (below): the owner of #region and #server-token (STATE-8) */
            _lmMaster_config: true, LMagarioheaders: {}
        });
        vm.createContext(ctx);
        testHelpers.loadNamespace(ctx);
        vm.runInContext(_lmReadSource('LMexpress/engine/master/master-client.js'), ctx);
        /* the mode of a Private list entry (one helper for the list and ?sip= links) */
        const gmHelper = rg.indexOf('function _lmPrivateGameMode(val) {') >= 0 ? block(rg, 'function _lmPrivateGameMode(val) {') + '\n' : '';
        /* #141 item 15: Raga.pw's modes join the list (their config request, never answered here) */
        const ragaFrom = rg.indexOf('/* Raga.pw (LMexpress/protocols/Raga.md): its game modes'), ragaTo = rg.indexOf('/* restoreLast: only from the region picker');
        const ragaBlock = ragaFrom >= 0 && ragaTo > ragaFrom ? rg.slice(ragaFrom, ragaTo) : '';
        vm.runInContext(sourcePaths.readWorldSetters() + gmHelper + ragaBlock + block(rg, 'var _lmPrivateListUrls = {') + ';\n' + block(rg, 'function deleteGamemode(temp, restoreLast) {') + '\n'
            + aj + '\nwindow.deleteGamemode = deleteGamemode;', ctx);
        return { ctx, dom, connects, timers, LMo, fetched };
    };
    const a = run('https://www.legendmod.ml/play.html?sip=wss://party.delt.io&r=Private&m=10020');
    a.ctx.joinSIPonstart!();
    a.timers.splice(0).forEach((f) => f());
    check('EN-1: a ?sip= private-server link stays on its server (deleteGamemode\'s 100 ms timer does not connect Expanding Land FFA after the join)',
        a.connects.length === 1 && a.connects[0] === 'wss://party.delt.io', JSON.stringify(a.connects));
    check('EN-1: ...and the Private list shows the link\'s mode (m=10020)', a.dom.gm === '10020', a.dom.gm);
    check('EN-5: ...and plays the mode the Private list gives that entry (10020, party.delt.io: :party, not the raw m= number)', a.LMo.gameMode === ':party', a.LMo.gameMode);
    /* R12-1: no change event and the timer skips, so the room window (Private room 5003, closed without
     * joining) needs the link's entry to put the list back to */
    check('R12-1: ...and the room window has the link\'s entry to restore (_lmPrivGmPrev = 10020)', a.ctx._lmPrivGmPrev === '10020', String(a.ctx._lmPrivGmPrev));
    /* nothing connected within the 100 ms: the timer still selects and connects Expanding Land FFA as before */
    const b = run('https://www.legendmod.ml/play.html');
    b.dom.region = 'Private';
    b.ctx.deleteGamemode!();
    b.timers.splice(0).forEach((f) => f());
    check('EN-1: deleteGamemode() with no connect within 100 ms still connects Expanding Land FFA (5001)',
        b.connects.length === 1 && b.connects[0] === 'wss://ffa.legendmod.ml:8080' && b.dom.gm === '5001', JSON.stringify(b.connects) + ' ' + b.dom.gm);
    check('#141 item 15: the Private list asks for Raga.pw\'s modes once and waits for nothing (no answer here: the list and its connect stay as before)',
        b.fetched.length === 1 && b.fetched[0] === 'https://minions.raga.pw/ragamode/config' && !b.dom.opts.some((o) => Number(o.value) >= 11000), JSON.stringify(b.fetched));
})();

/* #78 C08: keepalive cleanup consolidation & onClose disconnect-subscriber reentrancy */
(() => {
    const clearedIntervals: number[] = [];
    const clearedTimeouts: number[] = [];
    const sockets: WorldSocket[] = [];
    const disconnectEvents: Array<{ server?: string }> = [];
    let nextTimer = 100;
    class WS implements WorldSocket {
        static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
        url: string; readyState = 0;
        constructor(u: string) { this.url = u; sockets.push(this); }
        send() { } close() { this.readyState = 3; }
    }
    const ogario = { elPlayerCount: 11, elBotCount: 22, serverHz: 25 };
    let lm!: WorldLM & {
        pingInterval: number; garixPingInterval: number; sigPingInterval: number;
        _senpaPingInterval: number; imsoloHeartbeatInterval: number; _deltioHeartbeatInterval: number;
        elPlayerCount: number; elBotCount: number; serverHz: number;
    };
    const stub = mkStub();
    const winRaw: {
        legendmod: typeof lm | null;
        LMEvents: { _has(): boolean; emit(ev: string, payload: { server?: string }): void };
        LM: { isLegendWorld: boolean };
        master: null;
        _lmReplayQuiet: boolean;
        toastr: { warning(): void };
        _lmHostOnly: (u: string) => string;
    } = {
        legendmod: null,
        LMEvents: {
            _has: () => true,
            emit(_ev, payload) {
                disconnectEvents.push(payload);
                /* Synchronous replacement connection opened inside disconnect subscriber */
                lm.connect('wss://replacement.legendmod.ml:8080');
                lm.isLegendWorld = true;
                winRaw.LM.isLegendWorld = true;
                lm.elPlayerCount = 42;
                lm.elBotCount = 7;
                ogario.elPlayerCount = 42;
                ogario.elBotCount = 7;
                ogario.serverHz = 30;
                lm.pingInterval = 901;
                lm.garixPingInterval = 902;
                lm.sigPingInterval = 903;
                lm._senpaPingInterval = 904;
                lm.imsoloHeartbeatInterval = 905;
                lm._deltioHeartbeatInterval = 906;
                lm._reconnStabilityTimer = 907;
            }
        },
        LM: { isLegendWorld: true },
        master: null,
        _lmReplayQuiet: false,
        toastr: { warning() { } },
        _lmHostOnly: (u) => String(u || '').replace(/^wss?:\/\//, '')
    };
    const win = new Proxy(winRaw as Record<string, unknown>, {
        get: (t, k) => (typeof k === 'string' && k in t ? t[k] : stub),
        set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; }
    });
    const base: Record<string, unknown> = {
        window: win, WebSocket: WS, ogario, LM: winRaw.LM,
        application: new Proxy({}, { get: () => stub }),
        setTimeout: () => ++nextTimer,
        clearTimeout: (id: number) => { clearedTimeouts.push(id); },
        setInterval: () => ++nextTimer,
        clearInterval: (id: number) => { clearedIntervals.push(id); },
        console: { log() { }, warn() { }, error() { } },
        Date: { now: () => 50000 }, Math, Object, Array, String, Number, Boolean, JSON, parseInt, URL, URLSearchParams,
        consoleMsgLM: '[LM]',
        _lmAddrParts: HOST._lmAddrParts,
        _lmAddrHostIs: HOST._lmAddrHostIs,
        _lmHostOnly: (u: string) => String(u || '').replace(/^wss?:\/\//, ''),
        _lmConnIs: () => false,
        lmT: (k: string) => k
    };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    win.lmProtocolAdapters = undefined; /* own key: the adapters make their own (onClose: the cleared keepalives) */
    installAdapters(scope);
    const noop = (): void => { };
    lm = Object.assign((new Function('scope', 'with (scope) { return ({' + methods + '}); }') as (s: unknown) => Record<string, unknown>)(scope), {
        ws: 'wss://old.legendmod.ml:8080',
        serverType: 'expandingland',
        _connectSeq: 1,
        play: false,
        isLegendWorld: true,
        elPlayerCount: 11,
        elBotCount: 22,
        serverHz: 25,
        socket: new WS('wss://old.legendmod.ml:8080'),
        pingInterval: 101,
        garixPingInterval: 102,
        sigPingInterval: 103,
        _senpaPingInterval: 104,
        imsoloHeartbeatInterval: 105,
        _deltioHeartbeatInterval: 106,
        _reconnStabilityTimer: 107,
        _lmReconnWs: null,
        _lmConnTo: noop,
        _lmConnCloseStart: noop,
        _lmResetFreezeDetector: noop,
        _lmNetDiagEnd: noop,
        flushCellsData: noop,
        replayfunctions: noop,
        flushMegaFFAscore: noop,
        _lmConnWatch: noop
    }) as unknown as typeof lm;
    winRaw.legendmod = lm;
    base.LM = winRaw.LM;
    lm.onClose({ code: 1006, wasClean: false });
    const oldCleared = [101, 102, 103, 104, 105, 106].every((id) => clearedIntervals.includes(id)) && clearedTimeouts.includes(107);
    const newPreserved =
        lm.pingInterval === 901 && lm.garixPingInterval === 902 && lm.sigPingInterval === 903 &&
        lm._senpaPingInterval === 904 && lm.imsoloHeartbeatInterval === 905 && lm._deltioHeartbeatInterval === 906 &&
        lm._reconnStabilityTimer === 907 &&
        !clearedIntervals.some((id) => id >= 901 && id <= 906) && !clearedTimeouts.includes(907) &&
        lm.isLegendWorld === true && winRaw.LM.isLegendWorld === true &&
        lm.elPlayerCount === 42 && ogario.elPlayerCount === 42 && ogario.serverHz === 30 &&
        lm._lmReconnWs === null &&
        disconnectEvents.length === 1 && disconnectEvents[0].server === 'old.legendmod.ml:8080';
    check('#78 C08: onClose clears closing keepalives/stability timer before disconnect emit and never clobbers synchronous replacement connect()',
        oldCleared && newPreserved,
        JSON.stringify({ clearedIntervals, clearedTimeouts, ping: lm.pingInterval, stab: lm._reconnStabilityTimer, lw: lm.isLegendWorld, reconn: lm._lmReconnWs, ev: disconnectEvents }));
    /* the stats HUD reads ogario.serverHz || LM.serverHz: the closed Expanding Land server's tick rate must not stay on the connection */
    check('onClose clears the server Hz copy of the connection too (no Expanding Land Hz on the HUD of the next server)', lm.serverHz === 0, String(lm.serverHz));
})();

/* #146 LM-B01: a synchronous connect() inside an internal hook of onClose (connectionClosed, or worldFlush of
 * its flush) owns the connection from then on: the closed socket's cleanup must not clear the replacement's
 * watchdog, effects and login timers, keepalives, border, Expanding Land flag or server counts, and the closed
 * one schedules no reconnect. A normal close still clears its own. */
(() => {
    type B01LM = WorldLM & { pingInterval: number; elPlayerCount: number | null; _lmServerBorder: unknown };
    const run = (mode: 'none' | 'connectionClosed' | 'worldFlush') => {
        const clearedT: number[] = [];
        const clearedI: number[] = [];
        let nextTimer = 100;
        const border = Object.freeze({ minX: -1, minY: -1, maxX: 1, maxY: 1, epoch: 2 });
        class WS implements WorldSocket {
            static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
            url: string; readyState = 0;
            constructor(u: string) { this.url = u; }
            send() { } close() { this.readyState = 3; }
        }
        const ogario = { elPlayerCount: 11, elBotCount: 22, serverHz: 25 };
        let lm!: B01LM;
        const replace = (): void => {
            lm.connect('wss://replacement.legendmod.ml:8080');
            /* what the replacement owns once it runs (its own timers, keepalive, border, server state) */
            lm._lmConnWatchTimer = 21; lm._lmConnFxTimer = 22; lm._lmLoginTimer = 23; lm._reconnStabilityTimer = 24;
            lm.pingInterval = 901;
            lm._lmServerBorder = border;
            lm.isLegendWorld = true; winRaw.LM.isLegendWorld = true;
            lm.elPlayerCount = 42; ogario.elPlayerCount = 42;
        };
        const hooks: string[] = [];
        const winRaw: Record<string, unknown> & { LM: { isLegendWorld: boolean } } = {
            legendmod: null,
            LMEvents: { _has: () => false, emit() { } },
            LM: { isLegendWorld: true },
            master: null,
            _lmReplayQuiet: false,
            toastr: { warning() { } },
            _lmHooks: { emit(n: string) { hooks.push(n); if (n === mode && hooks.filter((h) => h === n).length === 1) replace(); } },
            _lmHostOnly: (u: string) => String(u || '').replace(/^wss?:\/\//, '')
        };
        const win = new Proxy(winRaw, {
            get: (t, k) => (typeof k === 'string' && k in t ? t[k] : stub),
            set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; }
        });
        const stub = mkStub();
        const base: Record<string, unknown> = {
            window: win, WebSocket: WS, ogario, LM: winRaw.LM,
            application: new Proxy({}, { get: () => stub }),
            setTimeout: () => ++nextTimer,
            clearTimeout: (id: number) => { clearedT.push(id); },
            setInterval: () => ++nextTimer,
            clearInterval: (id: number) => { clearedI.push(id); },
            console: { log() { }, warn() { }, error() { } },
            Date: { now: () => 50000 }, Math, Object, Array, String, Number, Boolean, JSON, parseInt, URL, URLSearchParams,
            consoleMsgLM: '[LM]',
            _lmAddrParts: HOST._lmAddrParts,
            _lmAddrHostIs: HOST._lmAddrHostIs,
            _lmHostOnly: (u: string) => String(u || '').replace(/^wss?:\/\//, ''),
            _lmConnIs: () => false,
            lmT: (k: string) => k,
            /* world-state.js's writer of the flag: the connection named, else window.legendmod */
            lmSetLegendWorld: (on: boolean, _why: string, conn?: { isLegendWorld?: boolean }) => { (conn || lm).isLegendWorld = on; }
        };
        const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
        win.lmProtocolAdapters = undefined;
        installAdapters(scope);
        const noop = (): void => { };
        lm = Object.assign((new Function('scope', 'with (scope) { return ({' + methods + '}); }') as (s: unknown) => Record<string, unknown>)(scope), {
            ws: 'wss://old.legendmod.ml:8080', serverType: 'expandingland', _connectSeq: 1, play: false, isLegendWorld: true,
            elPlayerCount: 11, elBotCount: 22, serverHz: 25,
            socket: new WS('wss://old.legendmod.ml:8080'),
            pingInterval: 101,
            _lmConnWatchTimer: 11, _lmConnFxTimer: 12, _lmLoginTimer: 13, _reconnStabilityTimer: 14,
            _lmServerBorder: Object.freeze({ minX: -9, minY: -9, maxX: 9, maxY: 9, epoch: 1 }),
            _lmReconnWs: null,
            _lmConnTo: noop, _lmConnCloseStart: noop, _lmResetFreezeDetector: noop, _lmNetDiagEnd: noop,
            /* the flush's worldFlush hook (world-session.js), the one hook it raises on the way */
            flushCellsData() { if (winRaw._lmHooks) (winRaw._lmHooks as { emit(n: string): void }).emit('worldFlush'); },
            replayfunctions: noop, flushMegaFFAscore: noop, _lmConnWatch: noop
        }) as unknown as B01LM;
        winRaw.legendmod = lm;
        lm.onClose({ code: 1006, wasClean: false });
        return { lm, clearedT, clearedI, ogario, border, winRaw, hooks };
    };
    const n = run('none');
    check('#146 B01: a normal close clears its own watchdog, effects, login and stability timers, keepalive, border and Expanding Land state and schedules the retry',
        [11, 12, 13, 14].every((id) => n.clearedT.includes(id)) && n.clearedI.includes(101) &&
        n.lm._lmConnWatchTimer === null && n.lm._lmConnFxTimer === null && n.lm._lmLoginTimer === null &&
        n.lm._lmServerBorder === null && n.lm.isLegendWorld === false && n.lm.elPlayerCount === null &&
        n.lm._lmReconnWs === 'wss://old.legendmod.ml:8080' && n.hooks.indexOf('connectionClosed') !== -1,
        JSON.stringify({ t: n.clearedT, i: n.clearedI, b: n.lm._lmServerBorder, lw: n.lm.isLegendWorld, r: n.lm._lmReconnWs, h: n.hooks }));
    for (const mode of ['connectionClosed', 'worldFlush'] as const) {
        const r = run(mode);
        check('#146 B01: a synchronous connect() inside ' + mode + ' keeps the replacement\'s timers, keepalive, border, Expanding Land flag and counts; no retry for the closed socket',
            r.lm._connectSeq === 2 && r.lm._lmConnWatchTimer === 21 && r.lm._lmConnFxTimer === 22 && r.lm._lmLoginTimer === 23 &&
            r.lm._reconnStabilityTimer === 24 && r.lm.pingInterval === 901 &&
            ![21, 22, 23, 24].some((id) => r.clearedT.includes(id)) && !r.clearedI.includes(901) &&
            r.lm._lmServerBorder === r.border && r.lm.isLegendWorld === true &&
            r.lm.elPlayerCount === 42 && r.ogario.elPlayerCount === 42 &&
            [11, 13, 14].every((id) => r.clearedT.includes(id)) && r.clearedI.includes(101) &&
            !r.lm._lmReconnWs && !r.lm._reconnTimer,
            JSON.stringify({ seq: r.lm._connectSeq, t: r.clearedT, i: r.clearedI, w: r.lm._lmConnWatchTimer, fx: r.lm._lmConnFxTimer, lg: r.lm._lmLoginTimer, st: r.lm._reconnStabilityTimer, ping: r.lm.pingInterval, b: r.lm._lmServerBorder, lw: r.lm.isLegendWorld, n: r.lm.elPlayerCount, rw: r.lm._lmReconnWs, rt: r.lm._reconnTimer }));
    }
})();

/* #146 LM-B01 follow-up, LM-B39, LM-B42: the real connect / onClose / closeConnection (world()) with the
 * connection hooks recorded. A replacement session that a connectionClosed hook makes playable at once keeps
 * play (the closed one ends neither its life nor opens the menu); a reconnect that runs out of time ends
 * the close with connectionCloseEnd as one that runs out of attempts does; a connect() made inside
 * connectTarget or connectStarted wins: the outer one opens nothing and resets nothing of it. */
(() => {
    interface HookWin { _lmHooks?: { emit(n: string, d?: { url?: string }): void; has(): boolean; on(): void } }
    const A = 'wss://imsolo.pro:2102/';
    {
        const w = world({ loggedIn: false }), L = w.LM;
        L.connect(EL); L.socket!.readyState = 1; L.play = true;
        (w.win as HookWin)._lmHooks = { emit(n) { if (n === 'connectionClosed') { L.connect(A); L.play = true; } }, has: () => true, on() { } };
        w.now = 20000; L.socket!.readyState = 3; L.socket!.onclose!({ code: 1006 });
        check('#146 B01 follow-up: a replacement made playable inside connectionClosed keeps play (the closed connection ends neither its life nor schedules a retry)',
            L.play === true && L._connectSeq === 2 && L.ws === A && !L._reconnTimer && L._lmConnState === 'connecting',
            JSON.stringify({ play: L.play, seq: L._connectSeq, ws: L.ws, st: L._lmConnState }));
    }
    {
        const ends = (timedOut: boolean): string => {
            const w = world({ loggedIn: false }), L = w.LM, hk: string[] = [];
            (w.win as HookWin)._lmHooks = { emit(n) { hk.push(n); }, has: () => true, on() { } };
            L.connect(EL); L.socket!.readyState = 1;
            w.now = 300000;
            if (timedOut) { L._reconnStartTime = 100000; L._reconnAttempts = 2; } else { L._reconnStartTime = 290000; L._reconnAttempts = 8; }
            L.socket!.readyState = 3; L.socket!.onclose!({ code: 1006 });
            return L._lmConnState + ':' + hk.filter((h) => h === 'connectionClosed' || h === 'connectionCloseEnd').join('+') + ':' + (L._reconnTimer ? 'retry' : 'none');
        };
        const byTime = ends(true), byCount = ends(false);
        check('#146 B39: a reconnect out of time ends the close with connectionCloseEnd, as one out of attempts (' + byTime + ' / ' + byCount + ')',
            byTime === 'gave-up:connectionClosed+connectionCloseEnd:none' && byCount === byTime);
    }
    for (const hook of ['connectTarget', 'connectStarted']) {
        const w = world({ loggedIn: false }), L = w.LM;
        let nested = 0;
        (w.win as HookWin)._lmHooks = { emit(n, d) { if (n === hook && d && d.url === A && !nested++) L.connect(EL); }, has: () => true, on() { } };
        L.connect(A);
        const opened = w.sockets.map((s) => s.url).join();
        check('#146 B42: a connect() inside ' + hook + ' wins: the outer connect opens and resets nothing of it (' + opened + ')',
            nested === 1 && L.ws === EL && L._connectSeq === 1 + (hook === 'connectStarted' ? 1 : 0) && opened === EL && w.sockets[0]!.readyState !== 3 && L._lmConnState === 'connecting',
            JSON.stringify({ ws: L.ws, seq: L._connectSeq, opened, st: L._lmConnState }));
    }
})();

/* #146 LM-B38: the real _lmOp16 and _lmWuRx: an opcode 16 the parser rejects (cut short: counted in
 * _lmWuBadN) marks no world applied and leaves the reconnect budget alone; an accepted one marks the first
 * world update and completes the deferred budget reset */
(() => {
    const { block } = differential;
    const nowRef = { ms: 10000 };
    const marks: string[] = [];
    const stub = mkStub();
    const win = new Proxy({ mainPlayerDeadMbActive: false } as Record<string, unknown>,
        { get: (t, k) => (typeof k === 'string' && k in t ? t[k] : stub), set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; } });
    const base: Record<string, unknown> = {
        window: win, Date: { now: () => nowRef.ms }, performance: { now: () => nowRef.ms, mark: (n: string) => { marks.push(n); } },
        RangeError, Error, Object, Math, DataView, Uint8Array, undefined
    };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    interface Op16Lm {
        _lmOp16(d: DataView): void; accept: boolean; _lmWuBadN: number; _reconnAttempts: number; _reconnStartTime: number; pps: number;
        _lmND: { live: boolean; seq: number; msgAt: number; wMsgAt: number; worldApplied: boolean };
    }
    const lm = Object.assign((new Function('scope', 'with (scope) { return ({' + [block(src, '        _lmOp16(data) {'), block(src, '        _lmWuRx() {')].join(',\n') + '}); }') as (s: unknown) => Record<string, unknown>)(scope), {
        serverType: 'private', _connectSeq: 3, _reconnAttempts: 6, _reconnStartTime: 1000, _connOpenTime: 4000, _reconnStabilityTimer: null,
        _lmND: { live: true, seq: 3, msgAt: 9000, wMsgAt: 0, worldApplied: false },
        _lmWuBadN: 0, _spawnTransitGate: false, accept: false, pps: 0,
        _lmKeepMainSuppressed: () => false, isSocketOpen: () => true,
        _lmWuIncomplete(this: Op16Lm) { this._lmWuBadN++; },
        updateCells(this: Op16Lm) { if (!this.accept) throw new RangeError('cut short'); return true; },
        countPps(this: Op16Lm) { this.pps++; }
    }) as unknown as Op16Lm;
    const pkt = new DataView(new Uint8Array([16]).buffer);
    lm._lmOp16(pkt);
    const rejected = !lm._lmND.worldApplied && lm._lmND.wMsgAt === 0 && lm._reconnAttempts === 6 && lm._reconnStartTime === 1000 && lm._lmWuBadN === 1 && !marks.length;
    lm.accept = true;
    lm._lmOp16(pkt);
    const accepted = lm._lmND.worldApplied && lm._lmND.wMsgAt === 9000 && lm._reconnAttempts === 0 && lm._reconnStartTime === 0 && marks.join() === 'lm:first-world-update';
    check('#146 B38: a rejected world update marks no world applied and keeps the reconnect budget; an accepted one marks it and resets the budget',
        rejected && accepted, JSON.stringify({ rejected, accepted, nd: lm._lmND, att: lm._reconnAttempts, marks }));
})();


/* #146 foundation, RA-01-03 / RA-04-02 / RA-04-03: exercise the emitted production
 * receive→stream→guard→dispatch→world orchestration and real LZ4 JS decoder.
 * Controlled callbacks model same-socket and replacement-socket world changes. */
(function foundationPacketReadiness(): void {
    const files = [
        'world/byte-reader.js', 'protocols/world-reader.js', 'protocols/registry.js', 'protocols/agario.js',
        'world/ws-receive.js', 'world/ws-codec.js', 'world/ws-packet-guard.js',
        'world/packet-dispatcher.js', 'world/proto-arena.js', 'world/private-world-updates.js',
        'world/cell-identity-scan.js', 'world/agar-world-updates.js', 'world/ws-lifecycle.js'
    ];
    const code = files.map(f => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', f), 'utf8')).join('\n');
    const install = new Function('window', 'performance', 'Date', 'clearTimeout', 'console', 'consoleMsgLM',
        '_rememberExpandingLandPlayerVisual', '_isExpandingLandClient', 'legendmod', 'calcTarget', 'lmMbWorldPacket', code) as (...args: unknown[]) => void;
    const scenarios = ['normal', 'same-world-eat-reset', 'same-world-commit-reset', 'new-socket-eat', 'new-socket-commit',
        'own-death-index', 'short-world', 'range-after-new-socket', 'error-after-new-socket', 'counted-false',
        'held-good', 'held-short', 'unknown-inner', 'short-border', 'invalid-border', 'valid-border', 'corrupt-lz4'];
    for (const mode of ['raw', 'lz4']) for (const scenario of scenarios) {
        if (mode === 'raw' && ['unknown-inner', 'short-border', 'invalid-border', 'valid-border', 'corrupt-lz4'].includes(scenario)) continue;
        const lm: Record<string, unknown> = {}, origin = {}, world = {};
        const timerClears: number[] = [];
        const marks: string[] = [];
        const win: Record<string, unknown> = {
            legendmod: lm, application: {}, drawRender: {}, _lz4wasmLoading: true, mainPlayerDeadMbActive: false,
            _lmMergeDescriptors: (a: object, b: object) => Object.defineProperties(a, Object.getOwnPropertyDescriptors(b))
        };
        install(win, { now: () => 20000, mark: (n: string) => marks.push(n) }, { now: () => 20000 }, (n: number) => timerClears.push(n),
            { log() {}, warn() {} }, '[LM]', () => {}, () => false, lm, () => {}, () => {});
        const replaceOwner = (): void => {
            Object.assign(lm, { socket: {}, _connectSeq: 2, indexedCells: {}, lastValidPacket: 777,
                _lmConnWatchTimer: 88, _lmBadPktN: 0, _lmWuBadN: 0, _lmIgnPktN: 0,
                _lmND: {live: true, seq: 2, worldApplied: false} });
        };
        Object.assign(lm, {
            socket: origin, _connectSeq: 1, serverType: 'private', connectionIntegrity: false, protocolKey: 0,
            indexedCells: world, lastValidPacket: 123, _lmConnWatchTimer: 77, _lmConnState: 'handshaking',
            _lmWuBadN: 0, _lmBadPktN: 0, _lmIgnPktN: 0, _lmND: {live: true, seq: 1, worldApplied: false},
            _reconnAttempts: 6, _reconnStartTime: 1000, _connOpenTime: 10000, _lmLqRt: null, playerCells: [],
            megaFFAscore() {}, _lmWuOwnIds() {}, _lmWuTeamColours() {},
            _lmWuEats() {
                if (scenario === 'same-world-eat-reset') lm.indexedCells = {};
                if (scenario === 'new-socket-eat') replaceOwner();
                if (scenario === 'range-after-new-socket') { replaceOwner(); throw new RangeError('obsolete'); }
                if (scenario === 'error-after-new-socket') { replaceOwner(); throw new Error('unexpected'); }
                return false;
            },
            _lmWuRecords(_v: unknown, o: number) { return o + 4; }, _lmWuRemovals() {},
            _lmOwnDeathCheck() { if (scenario === 'own-death-index') lm.indexedCells = {}; },
            _lmConnRx() { lm._lmConnState = 'ready'; },
            _lmKeepMainSuppressed() { return true; },
            _lmOnServerBorder(x1: number, y1: number, x2: number, y2: number) { return x1 < x2 && y1 < y2; }
        });
        win._lmHooks = { has: (n: string) => n === 'worldCommitted', emit() {
            if (scenario === 'same-world-commit-reset') lm.indexedCells = {};
            if (scenario === 'new-socket-commit') replaceOwner();
        } };
        if (scenario === 'counted-false') lm.updateCells = () => { lm._lmWuBadN = Number(lm._lmWuBadN) + 1; return false; };
        if (scenario.startsWith('held')) lm._spawnTransitGate = true;
        let inner = new Uint8Array(scenario === 'short-world' || scenario === 'held-short' ? [16] : [16,0,0,0,0,0,0,0,0]);
        if (scenario === 'unknown-inner') inner = new Uint8Array([99]);
        if (scenario === 'short-border') inner = new Uint8Array([64,0]);
        if (scenario === 'valid-border' || scenario === 'invalid-border') {
            inner = new Uint8Array(33); inner[0] = 64;
            const dv = new DataView(inner.buffer);
            dv.setFloat64(1, 0, true); dv.setFloat64(9, 0, true);
            dv.setFloat64(17, scenario === 'valid-border' ? 100 : 0, true); dv.setFloat64(25, 100, true);
        }
        let packet = inner;
        if (mode === 'lz4') {
            const ext = inner.length >= 15 ? 1 : 0;
            packet = new Uint8Array(6 + ext + inner.length); packet[0] = 255;
            new DataView(packet.buffer).setUint32(1, inner.length, true);
            packet[5] = Math.min(15, inner.length) << 4;
            if (ext) packet[6] = inner.length - 15;
            packet.set(inner, 6 + ext);
            if (scenario === 'corrupt-lz4') packet[5] = 0xf0;
        }
        let thrown = '';
        try { (lm.onMessage as (this: unknown, m: {data: ArrayBuffer}) => void).call(lm, { data: packet.buffer as ArrayBuffer }); }
        catch (err) { thrown = err instanceof Error ? err.message : String(err); }
        const expectReplaced = ['new-socket-eat', 'new-socket-commit', 'range-after-new-socket', 'error-after-new-socket'].includes(scenario);
        const replaced = lm.socket !== origin;
        const valid = ['normal', 'own-death-index', 'held-good', 'valid-border'].includes(scenario);
        const expectedLast = expectReplaced ? 777 : valid ? 20000 : 123;
        const expectedTimer = expectReplaced ? 88 : valid ? null : 77;
        const expectedApplied = ['normal', 'own-death-index', 'held-good'].includes(scenario);
        const applied = (lm._lmND as {worldApplied: boolean}).worldApplied;
        const pass = replaced === expectReplaced && lm._connectSeq === (expectReplaced ? 2 : 1) &&
            lm.lastValidPacket === expectedLast && lm._lmConnWatchTimer === expectedTimer && applied === expectedApplied &&
            lm._reconnAttempts === (expectedApplied ? 0 : 6) && marks.length === (expectedApplied ? 1 : 0) &&
            (!expectReplaced || lm._lmBadPktN === 0) && (scenario === 'error-after-new-socket' ? thrown === 'unexpected' : !thrown) &&
            (scenario !== 'counted-false' || (lm._lmWuBadN === 1 && lm._lmIgnPktN === 0));
        check('#146 foundation packet ' + mode + ' ' + scenario, pass, JSON.stringify({ last: lm.lastValidPacket,
            watchdog: lm._lmConnWatchTimer, worldApplied: applied, attempts: lm._reconnAttempts, marks, counts: [lm._lmWuBadN, lm._lmBadPktN, lm._lmIgnPktN], thrown, timerClears }));
    }
})();

/* #146 RA-01-01/02: real flush continuation and real connect/link reset, with synchronous replacement. */
(() => {
    for (const packet of [true, false]) {
        const noop = (): void => { };
        const conn: Record<string, unknown> = {
            _connectSeq: 1, socket: {}, _lmWorldReset: noop, connectionIntegrity: false,
            flushSpecsData() { conn.specFlush = true; }
        };
        const w = { legendmod: conn, _lmHooks: { emit(n: string) {
            if (n !== 'worldFlush') return;
            Object.assign(conn, { _connectSeq: 2, socket: {}, ghostCells: [42], _colorByRawMap: new Map([['B', 'blue']]),
                srvViewMinX: 123, Waves: [42], mapMaxX: 9999 });
        } } };
        const make = new Function('LM', 'drawRender', 'ogario', 'lmMbPlayers', 'lmSetMbUnit', 'lmTimeAlive', 'spects', 'window', '_lmFoodBox',
            'return ({' + srcAst.members('LM/flushCellsData') + '});') as (...a: unknown[]) => { flushCellsData(this: unknown, keep?: boolean): void };
        const host = make(conn, {}, {}, { selectPlayer: noop }, noop, noop, [], w, undefined);
        if (packet) host.flushCellsData.call(conn, true);
        else host.flushCellsData.call(conn);
        check('#146 RA-01-01: reentry in worldFlush preserves replacement world (packet=' + packet + ')',
            (conn.ghostCells as number[]).length === 1 && (conn._colorByRawMap as Map<string, string>).size === 1 &&
            conn.srvViewMinX === 123 && (conn.Waves as number[]).length === 1 && conn.mapMaxX === 9999 && !conn.specFlush);
    }
    const w = world({ loggedIn: false }), L = w.LM;
    const A = 'wss://imsolo.pro:2102/';
    let entered = false;
    L.flushCellsData = () => {
        if (entered) return;
        entered = true;
        L.connect(EL);
        Object.assign(L, { clientKey: 44, protocolKey: 55, loginConfirmed: true, connectionIntegrity: true,
            _lmAuthSentSeq: L._connectSeq, _lmND: { seq: L._connectSeq, live: true, worldApplied: true }, _lmServerBorder: { owner: 'B' } });
    };
    L.connect(A);
    const d = L._lmND as { seq: number; live: boolean; worldApplied: boolean };
    check('#146 RA-01-02: real nested connect during link flush keeps replacement keys, auth, diagnostics and border',
        entered && L._connectSeq === 2 && L.ws === EL && w.sockets.length === 1 &&
        L.clientKey === 44 && L.protocolKey === 55 && L.loginConfirmed === true && L.connectionIntegrity === true &&
        L._lmAuthSentSeq === 2 && d.seq === 2 && d.live && d.worldApplied && !!L._lmServerBorder);
})();

/* #81 CE-11: handshake phase tracking, bounded close log, and stability timer identity/readiness gate */
(() => {
    const { block } = differential;
    const nowRef = { ms: 10000 };
    const timers = new Map<number, { fn: () => void; ms: number }>(); let tid = 0;
    const logs: string[] = [];
    const stub = mkStub();
    const win = new Proxy({ master: null, loggedIn: false, LMEvents: { _has: () => false }, consoleMsgLM: '[LM]' } as Record<string, unknown>,
        { get: (t, k) => (typeof k === 'string' && k in t ? t[k] : stub), set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; } });
    const base: Record<string, unknown> = {
        window: win, document: { hidden: false, addEventListener() { } },
        Date: { now: () => nowRef.ms }, performance: { now: () => nowRef.ms },
        setTimeout(fn: () => void, ms: number) { const id = ++tid; timers.set(id, { fn, ms }); return id; },
        clearTimeout(id: number) { timers.delete(id); },
        setInterval: () => 0, clearInterval() { },
        DataView, ArrayBuffer, Object, Array, String, Number, Boolean, Math, undefined,
        ogario: { serverHz: 0 }, application: {}, LM: { isLegendWorld: false, loginConfirmed: false },
        console: { log: (...a: unknown[]) => logs.push(a.join(' ')), warn() { }, error() { } }, consoleMsgLM: '[LM]',
        ReqPing() { }, _lmHostOnly: () => '', _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs
    };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    win.lmProtocolAdapters = undefined; /* own key: the adapters make their own (onOpen: the agar.io handshake) */
    installAdapters(scope);
    const parts = [
        srcAst.members('LM/onOpen', 'onError'),
        block(src, '        _lmNetDiagStart() {'),
        block(src, '        _lmNetDiagEnd() {'),
        block(src, '        _lmWuRx() {'),
        block(src, '        _lmConnPhase() {'),
        block(src, '        _lmClearWorldSpectatePending() {'),
        block(src, '        _lmClearServerCounts() {'),
        srcAst.members('LM/onClose', 'replayfunctions')
    ];
    const lm = Object.assign((new Function('scope', 'with (scope) { return ({' + parts.join(',\n') + '}); }') as (s: unknown) => Record<string, unknown>)(scope), {
        _connectSeq: 1, serverType: 'agario', integrity: true, connectionIntegrity: true, protocolVersion: 23, clientVersion: 31200,
        _lmConnTo() { }, _lmConnWatch() { }, _lmConnCloseStart() { }, _lmResetFreezeDetector() { }, flushCellsData() { }, _clearKeepalives() { },
        createView: (n: number) => new DataView(new ArrayBuffer(n)), isSocketOpen(this: WorldLM) { return !!(this.socket && this.socket.readyState === 1); }
    }) as unknown as WorldLM & {
        _connOpenTime: number;
        loginConfirmed: boolean;
        _lmND: { rx241: boolean; keyFailed: boolean; keyReady: boolean };
        _lmConnPhase(): string;
        _lmWuRx(): void;
        sendMessage?: () => boolean;
    };
    win.legendmod = lm; base.LM = Object.assign(lm, { loginConfirmed: false });
    lm._connOpenTime = 0;
    const phConnecting = lm._lmConnPhase();
    lm.socket = { readyState: 1, close() { } };
    let sendRet = false;
    lm.sendMessage = () => sendRet;
    lm.onOpen();
    const phHandshakeFail = lm._lmConnPhase();
    sendRet = true; lm._connectSeq = 2; lm.onOpen();
    const phPre241 = lm._lmConnPhase();
    lm._lmND.rx241 = true; lm._lmND.keyFailed = true;
    const phKeyFail = lm._lmConnPhase();
    lm._lmND.keyFailed = false; lm._lmND.keyReady = true;
    const phPreWorld = lm._lmConnPhase();
    lm._lmWuRx();
    const phActive = lm._lmConnPhase();

    /* Silent 5s open without world/login must NOT reset _reconnAttempts; stale timer from seq 2 must not run on seq 3 */
    nowRef.ms = 20000; lm._connectSeq = 3; lm.serverType = 'agario'; lm.integrity = true; lm.connectionIntegrity = true;
    lm._reconnAttempts = 4; lm._reconnStartTime = 15000; lm._lmLastWorldUpdate = 0; lm.loginConfirmed = false;
    lm.socket = { readyState: 1, close() { } };
    lm.onOpen();
    const stabId3 = lm._reconnStabilityTimer!;
    const stabEntry3 = timers.get(stabId3)!;
    timers.delete(stabId3);
    stabEntry3.fn();
    const silentNotReset = lm._reconnAttempts === 4 && lm._reconnStartTime === 15000;
    /* Deferred reset once world traffic arrives after 5s elapsed */
    nowRef.ms = 26000; lm._lmLastWorldUpdate = 26000; lm._lmWuRx();
    const wuDeferredReset = lm._reconnAttempts === 0 && lm._reconnStartTime === 0;
    /* Close logs non-secret phase & flags before clearing _lmND */
    lm._connectSeq = 4; lm.onOpen(); lm._lmND.rx241 = false;
    lm.onClose({ code: 1006, wasClean: false });
    const closeLogOk = logs.some((l) => /phase=pre-241/.test(l) && /seq=4/.test(l) && /tx254=true/.test(l) && /rx241=false/.test(l) && !/token/i.test(l));
    check('#81 CE-11: phase classification, non-secret close log, stability readiness gate and deferred world reset',
        phConnecting === 'connecting' && phHandshakeFail === 'handshake-sends-failed' && phPre241 === 'pre-241' &&
        phKeyFail === 'key-generation-failed' && phPreWorld === 'pre-world' && phActive === 'active' &&
        silentNotReset && wuDeferredReset && closeLogOk,
        JSON.stringify({ phConnecting, phHandshakeFail, phPre241, phKeyFail, phPreWorld, phActive, silentNotReset, wuDeferredReset, closeLogOk }));
})();

/* #141 item 15: the Raga.pw adapter (protocols/agario.js, LMexpress/protocols/Raga.md), no socket: its
 * hello (102, 1, the host name, 0) goes out first and plain, then agar.io's 254 + protocol version and
 * 255 + client version; the host name is kept for the 241 key; each open sends a new one. The registry
 * gives `raga` only to Raga servers: every other type keeps its adapter. */
(() => {
    const win: Record<string, unknown> = { master: { protocolVersion: 23 }, gameBots: {}, lmProtocolAdapters: undefined };
    const stub = mkStub();
    const base: Record<string, unknown> = { window: win, Math, String, DataView, ArrayBuffer, setInterval: () => 77, clearInterval() { }, ReqPing() { } };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    installAdapters(scope);
    type Ad = { name: string; onOpen(c: unknown): void };
    const ads = win.lmProtocolAdapters as Record<string, Ad>;
    const pick = win.lmProtocolAdapterFor as (c: { serverType: string; connectionIntegrity: boolean }) => Ad;
    const sent: number[][] = [];
    const conn: Record<string, unknown> = {
        serverType: 'raga', protocolVersion: 0, clientVersion: 31415, connectionOpened: false, pingInterval: null,
        createView: (n: number) => new DataView(new ArrayBuffer(n)),
        sendMessage(v: DataView) { sent.push(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))); return true; }
    };
    ads.raga.onOpen(conn);
    const host = String(conn._lmRagaHost || '');
    const hello = sent[0] || [];
    const helloOk = hello[0] === 102 && hello[1] === 1 && hello[hello.length - 1] === 0 &&
        String.fromCharCode(...hello.slice(2, -1)) === host && /^live-arena-[a-z0-9]{1,6}WVdkaGNpNXBidz09$/.test(host);
    const u32 = (b: number[]) => new DataView(new Uint8Array(b).buffer).getUint32(1, true);
    const versionsOk = sent.length === 3 && sent[1][0] === 254 && u32(sent[1]) === 23 && sent[2][0] === 255 && u32(sent[2]) === 31415 &&
        conn.connectionOpened === true && conn.pingInterval === null;
    ads.raga.onOpen(conn);
    const newHost = typeof conn._lmRagaHost === 'string' && conn._lmRagaHost !== '' && sent.length === 6;
    const picks = [['raga', true], ['raga', false], ['agario', true], ['deltio', true], ['private', false], ['garix', false], ['sigmally', false], ['senpa', false]]
        .map(([t, i]) => pick({ serverType: t as string, connectionIntegrity: i as boolean }).name).join();
    check('#141 item 15: the Raga.pw hello (102, 1, host, 0) goes first, then 254 / 255 with the agar.io versions; its host is kept per open; only Raga servers get its adapter',
        helloOk && versionsOk && newHost && picks === 'raga,raga,agario,agario,legacy,garix,sigmally,senpa',
        JSON.stringify({ hello, host, sent: sent.length, picks }));
})();

/* Auth timer ownership: no real tokens, sockets, providers or network requests. */
(() => {
    const auth = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
    const start = auth.indexOf('    var _lwTabId =');
    const end = auth.indexOf('    /* Only Expanding Land may get', start);
    if (start < 0 || end < 0) throw new Error('auth lifecycle source not found');
    let next = 0, failures = 0, sends = 0;
    const timers = new Map<number, number>(), callbacks = new Map<number, () => void>();
    const arm = (fn: () => void, delay: number): number => { const id = ++next; timers.set(id, delay); callbacks.set(id, fn); return id; };
    const clear = (id: number): boolean => timers.delete(id);
    const fire = (id: number): void => { timers.delete(id); callbacks.get(id)!(); };
    const win: {
        master: { authGeneration: number };
        legendmod: { ws: string };
        _lwShowLoginFailure?: () => void;
        _lwBeginLogin?: (p: string) => unknown;
        _lwArmLoginTimeout?: (a: unknown, ms: number) => void;
        _lwCancelAuthAsync?: (keep?: string[]) => void;
        _lwAuth?: { state: string };
    } = { master: { authGeneration: 1 }, legendmod: { ws: 'local-fixture' } };
    const store = { removeItem() {} }, log = { log() {}, warn() {}, error() {} };
    const harness = (new Function('window', 'legendmod', 'localStorage', 'sessionStorage', 'console', 'setTimeout', 'clearTimeout', 'clearInterval',
        auth.slice(start, end) + '\nreturn { schedule: _lwScheduleAuthSocketSend, state: _lwAuthAsync };'
    ) as (...a: unknown[]) => {
        schedule: (k: string, a: unknown, p: string, ms: number, send: () => boolean) => void;
        state: { loginTimeout: number; retryTimers: Record<string, number> };
    })(win, win.legendmod, store, store, log, arm, clear, clear);
    win._lwShowLoginFailure = () => { failures++; };
    let attempt = win._lwBeginLogin!('discord');
    win._lwArmLoginTimeout!(attempt, 300000);
    const first = harness.state.loginTimeout;
    win._lwArmLoginTimeout!(attempt, 20000);
    const replacement = harness.state.loginTimeout;
    fire(first);
    check('auth timeout: superseded popup timer cannot reset same-attempt server wait',
        failures === 0 && harness.state.loginTimeout === replacement && timers.get(replacement) === 20000);
    fire(replacement);
    check('auth timeout: current timer still resets expired attempt exactly once', failures === 1 && win._lwAuth!.state === 'idle');
    attempt = win._lwBeginLogin!('discord');
    const send = (): boolean => { sends++; return true; };
    harness.schedule('fixture', attempt, 'discord', 500, send);
    const old = harness.state.retryTimers.fixture;
    harness.schedule('fixture', attempt, 'discord', 500, send);
    const current = harness.state.retryTimers.fixture;
    fire(old);
    check('auth retry: superseded same-key callback cannot send or delete replacement', sends === 0 && harness.state.retryTimers.fixture === current);
    fire(current);
    check('auth retry: current same-key callback runs once', sends === 1 && !harness.state.retryTimers.fixture);
    harness.schedule('fixture', attempt, 'discord', 500, send);
    const canceled = harness.state.retryTimers.fixture;
    win._lwCancelAuthAsync!();
    fire(canceled);
    check('auth retry: canceled callback remains inert even within same auth attempt', sends === 1 && Object.keys(harness.state.retryTimers).length === 0);
    harness.schedule('discard', attempt, 'discord', 500, send);
    harness.schedule('keep', attempt, 'discord', 500, send);
    const discard = harness.state.retryTimers.discard, keep = harness.state.retryTimers.keep;
    win._lwCancelAuthAsync!(['keep']);
    fire(discard); fire(keep);
    check('auth retry: selective cancellation preserves only explicitly retained key', sends === 2 && Object.keys(harness.state.retryTimers).length === 0);
})();

/* The Google relogin of an auto-login retry (agar-auth.js executeRetryStep): the gapi token reload
 * answers that retry of that login only. A logout and another Google account's login while it waited:
 * the old account's token overwrote the new login's and was sent for it. Fixture tokens only. */
pending.push((async () => {
    const auth = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
    const start = auth.indexOf('                        var doGoogleLogin = function () {');
    const end = auth.indexOf('                        reloginAttempted = true;', start);
    if (start < 0 || end < 0) throw new Error('Google relogin source not found');
    type GWin = { master: { authGeneration: number; context: string; accessToken: string; _tokenTime?: number; login(): void; refreshSocialToken?: () => void };
        legendmod: { loginConfirmed: boolean; accessTokenSent: boolean }; _lwLoginRetryGeneration: number; _lwAuthRetrying: boolean; _loginRetryCount?: number };
    const run = async (moveOn: boolean): Promise<{ token: string; sent: string[] }> => {
        const sent: string[] = [];
        let answer: (a: { id_token: string }) => void = () => { };
        const win: GWin = {
            master: { authGeneration: 3, context: 'google', accessToken: 'tok-account-a', login() { sent.push(this.accessToken); } },
            legendmod: { loginConfirmed: false, accessTokenSent: true }, _lwLoginRetryGeneration: 5, _lwAuthRetrying: true
        };
        const gUser = { reloadAuthResponse: () => new Promise<{ id_token: string }>((r) => { answer = r; }) };
        (new Function('window', 'gUser', 'retryGeneration', 'console', auth.slice(start, end)) as (...a: unknown[]) => void)(win, gUser, 5, { warn() { } });
        if (moveOn) {
            /* the player logged out (master.logout, the intended logout's retry generation) and logged in with account B */
            win.master.authGeneration = 5; win._lwLoginRetryGeneration = 6; win._lwAuthRetrying = false;
            win.master.accessToken = 'tok-account-b';
        }
        answer({ id_token: 'tok-account-a-reloaded' });
        for (let i = 0; i < 5; i++) await Promise.resolve();
        return { token: win.master.accessToken, sent };
    };
    const moved = await run(true), same = await run(false);
    check('Google relogin: a token reload answered after a logout and another account\'s login neither replaces that login\'s token nor is sent; unchanged, it is',
        moved.token === 'tok-account-b' && moved.sent.length === 0 && same.token === 'tok-account-a-reloaded' && same.sent.join() === 'tok-account-a-reloaded',
        JSON.stringify({ moved, same }));
})());

/* Discord fallback polling: retained timer callbacks cannot consume storage
 * belonging to a newer login. The fixture uses no credentials or provider. */
(() => {
    const auth = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
    const start = auth.indexOf('                var pollCount = 0;');
    const end = auth.indexOf('                _lwAuthAsync.discordPoll = pollTimer;', start);
    if (start < 0 || end < 0) throw new Error('Discord polling source not found');
    const stopStart = auth.indexOf('        function stopDiscordPolling() {');
    const stopEnd = auth.indexOf('        /** @param {LmDiscordUser}', stopStart);
    let next = 0, reads = 0, failures = 0;
    const timers = new Map<number, number>(), callbacks = new Map<number, () => void>();
    const arm = (fn: () => void, delay: number): number => { const id = ++next; timers.set(id, delay); callbacks.set(id, fn); return id; };
    const clear = (id: number): boolean => timers.delete(id);
    const fire = (id: number): void => callbacks.get(id)!();
    const state: { discordPoll: number | null; discordFinalCheck: number | null } = { discordPoll: null, discordFinalCheck: null };
    const win = { _lwAuth: { attemptId: 1, provider: 'discord', state: 'waiting_oauth' },
        _lwIsCurrentAuthAttempt(this: { _lwAuth: { attemptId: number; provider: string } }, id: number, provider: string) { return this._lwAuth.attemptId === id && this._lwAuth.provider === provider; },
        _lwFailAuthAttempt() { failures++; } };
    const startPoll = new Function('window', '_lwAuthAsync', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
        'readStoredDiscordUser', 'acceptDiscordUser', 'attemptId', 'popup',
        auth.slice(stopStart, stopEnd) + auth.slice(start, end) + ' _lwAuthAsync.discordPoll = pollTimer;'
    ) as (...a: unknown[]) => void;
    const run = (id: number, closed: boolean): void => startPoll(win, state, arm, clear, arm, clear, () => { reads++; return null; }, () => false, id, { closed });
    run(1, true); const oldPoll = state.discordPoll!;
    fire(oldPoll); const oldFinal = state.discordFinalCheck!;
    win._lwAuth.attemptId = 2; run(2, false);
    const newer = state.discordPoll!, before = reads;
    fire(oldPoll); fire(oldFinal);
    check('Discord poll: stale poll and final check cannot consume newer attempt storage or timer',
        reads === before && failures === 0 && state.discordPoll === newer && timers.has(newer));
    win._lwAuth.provider = 'google'; fire(newer);
    check('Discord poll: provider change stops polling before reading storage', reads === before && state.discordPoll === null);
    win._lwAuth = { attemptId: 3, provider: 'discord', state: 'waiting_oauth' };
    run(3, true); fire(state.discordPoll!); const final = state.discordFinalCheck!;
    fire(final); fire(final);
    check('Discord poll: current popup-close final check completes only once', failures === 1 && state.discordFinalCheck === null);
})();

/* #114 AF MiniclipAPI: the Discord login keeps the legacy official-client path (doLoginWithGPlus with
 * its receiver) when the observed SDK offers it, sends opcode 102 directly otherwise (absent SDK, or a
 * modern one without doLoginWithGPlus: never doLoginWithGoogle), and a partial legacy SDK without a
 * required setter still fails with TypeError. Synthetic SDK objects only, no provider or network. */
(() => {
    const auth = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
    const start = auth.indexOf('    window._lw_applyDiscordLogin = function (discordUser) {');
    const end = auth.indexOf('\n    };', start);
    if (start < 0 || end < 0) throw new Error('Discord login source not found');
    const code = auth.slice(start, end + '\n    };'.length);
    type Ev = Array<unknown>;
    const run = (mode: string, avatar: boolean, current: boolean, relogin: boolean) => {
        const events: Ev[] = [], errors: string[] = [];
        const user = { id: '123', token: 'fixture-token', username: 'player', globalName: 'name', avatar: avatar ? 'https://example.test/avatar.png' : null };
        const sdk: Record<string, unknown> = {};
        if (mode !== 'none' && mode !== 'modern') {
            sdk.doLoginWithGPlus = function (this: unknown, v: unknown) { events.push(['login', this === sdk, JSON.stringify(v)]); };
            if (mode !== 'missing-picture') sdk.setProfilePicture = function (this: unknown, v: unknown) { events.push(['pic', this === sdk, v]); };
            if (mode !== 'missing-social') sdk.setSocialId = function (this: unknown, v: unknown) { events.push(['id', this === sdk, v]); };
        }
        if (mode === 'modern') sdk.doLoginWithGoogle = () => { events.push(['google']); };
        const w: Record<string, unknown> & { _lwAuth: { discordAttemptId: number; state: string; provider: string }; gplusRelogin?: (cb: (ok: boolean) => void) => boolean; _lw_applyDiscordLogin?: (u: unknown) => void } = {
            _lwAuth: { discordAttemptId: 8, state: 'authenticating', provider: 'discord' },
            _lwIsCurrentAuthAttempt: (id: number, p: string) => current && id === w._lwAuth.discordAttemptId && p === 'discord',
            _lwArmLoginTimeout: (id: number) => { events.push(['arm', id]); },
            _lwBeginLogin: (p: string, r: boolean) => { events.push(['begin', p, r]); return 9; },
            MC: mode === 'none' ? undefined : sdk
        };
        const doc = { querySelectorAll: () => [], getElementById: () => null, querySelector: () => null };
        (new Function('window', 'document', 'localStorage', 'sessionStorage', '$', 'console', '_lw_sendLogin102', '_lw_sendDiscordProfile', code) as (...a: unknown[]) => void)(
            w, doc, { setItem() { } }, { getItem() { return null; } }, () => ({ text() { } }), { log() { } },
            (...a: unknown[]) => { events.push(['direct', ...a]); }, (_u: unknown, id: unknown) => { events.push(['profile', id]); });
        try {
            w._lw_applyDiscordLogin!(user);
            if (relogin && w.gplusRelogin) w.gplusRelogin((ok) => { events.push(['callback', ok]); });
        } catch (e) { errors.push((e as Error).name); }
        return { events, errors, state: w._lwAuth.state, pic: w.googlePic };
    };
    const count = (r: { events: Ev[] }, k: string) => r.events.filter((e) => e[0] === k).length;
    let r = run('legacy', true, true, true);
    check('AF: a legacy MiniclipAPI gets picture, social id and doLoginWithGPlus on the SDK itself, with the exact payload',
        r.errors.length === 0 && JSON.stringify(r.events.slice(0, 3)) === JSON.stringify([['pic', true, 'https://example.test/avatar.png'], ['id', true, '123'], ['login', true, '{"access_token":"fixture-token","expires_in":604800}']]) &&
        count(r, 'direct') === 0 && r.pic === 'https://example.test/avatar.png', JSON.stringify(r));
    check('AF: the relogin of a legacy MiniclipAPI logs in through it again (attempt 9) and reports the attempt',
        count(r, 'login') === 2 && r.events.some((e) => e[0] === 'profile' && e[1] === 9) && r.events.some((e) => e[0] === 'callback' && e[1] === true) && r.state === 'waiting_server', JSON.stringify(r.events));
    for (const mode of ['none', 'modern']) {
        r = run(mode, true, true, true);
        check('AF: ' + (mode === 'none' ? 'without MiniclipAPI' : 'a modern MiniclipAPI (no doLoginWithGPlus)') + ' login and relogin send opcode 102 directly, never doLoginWithGoogle',
            r.errors.length === 0 && count(r, 'direct') === 2 && count(r, 'login') === 0 && count(r, 'google') === 0, JSON.stringify(r.events));
    }
    r = run('missing-picture', false, true, false);
    check('AF: a legacy MiniclipAPI without setProfilePicture still logs in when there is no avatar', r.errors.length === 0 && count(r, 'login') === 1, JSON.stringify(r));
    r = run('missing-picture', true, true, false);
    check('AF: ...with an avatar it fails with TypeError before any login (no silent transport switch)', r.errors.join() === 'TypeError' && count(r, 'login') === 0 && count(r, 'direct') === 0, JSON.stringify(r));
    r = run('missing-social', false, true, false);
    check('AF: a legacy MiniclipAPI without setSocialId fails with TypeError before any login', r.errors.join() === 'TypeError' && count(r, 'login') === 0 && count(r, 'direct') === 0, JSON.stringify(r));
    r = run('legacy', true, false, true);
    check('AF: a stale Discord attempt touches no MiniclipAPI and sends nothing', r.events.length === 0 && r.errors.length === 0, JSON.stringify(r));
})();

/* #106 ws-client spawn readiness, 1800ms fallback guards, EL pre-flush, and background MB P1 play */
(() => {
    const modSrc = wsClientSrc().replace(/\r\n/g, '\n');
    const rgSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8').replace(/\r\n/g, '\n');
    const cutBlk = (s: string, start: string): string => { const i = s.indexOf(start); if (i < 0) return ''; let d = 0; for (let k = s.indexOf('{', i); k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && !--d) return s.slice(i, k + 1); } return ''; };
    const readyFn = cutBlk(modSrc, '        _lmSpawnReady() {');
    const nickFn = cutBlk(modSrc, '        sendNick(nick) {');
    const nick2Fn = cutBlk(modSrc, '        sendNick2(nick) {');
    const recaptchaFn = cutBlk(modSrc, '        sendRecaptcha(token) {');
    const isElFn = cutBlk(modSrc, 'function _isExpandingLandClient(') || 'function _isExpandingLandClient(c) { return !!(c && c.serverType === "expandingland"); }';
    const sendBufFn = cutBlk(rgSrc, 'function lmSendViewBytes(');
    if (!readyFn || !nickFn || !nick2Fn || !recaptchaFn) throw new Error('#106 ws-client functions not found');
    const timers: Array<{ fn: () => void; ms: number }> = [];
    const ctx: {
        console: Console; Uint8Array: Uint8ArrayConstructor; ArrayBuffer: ArrayBufferConstructor; DataView: DataViewConstructor; Math: Math; JSON: JSON; Date: DateConstructor; TextEncoder: typeof TextEncoder;
        setTimeout: (fn: () => void, ms: number) => number; clearTimeout: () => void;
        cookieCaptchaOK: boolean; profiles: unknown[]; defaultmapsettings: Record<string, unknown>;
        lmT: (k: string) => string; toastr: { warning(): void };
        lmMbPlayers: { selects: unknown[]; selectPlayer(t: unknown, why: unknown): void };
        lmMbAlive: (p: { active?: boolean } | null | undefined) => boolean;
        lmMbFocused: () => unknown;
        lmMbChoicesEnd(): void; lmSetMbUnit(): void; lmSessionType: () => string;
        _lmEvReplayOn: boolean; _lmReplayQuiet: boolean; _sess: string; multiboxPlayerEnabled: number | null;
        spects: Array<{ number: number; player: boolean; active: boolean }>; ogarcopythelb: Record<string, unknown>; grecaptcha: Record<string, unknown>;
        application?: { _lmBackgroundPlayDispatch: boolean };
        window?: unknown;
        legendmod?: {
            play: boolean; clientKey: number;
            _lmSpawnRetrySeq: number;
            _lmLastSpawnDispatch?: { kind: string };
            _sent: DataView[]; _n2: unknown[]; _sp: unknown[];
            sendNick(n: string): boolean;
            _lmSpawnReady(): boolean;
        };
    } = {
        console, Uint8Array, ArrayBuffer, DataView, Math, JSON, Date, TextEncoder: typeof TextEncoder !== 'undefined' ? TextEncoder : util.TextEncoder,
        setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; }, clearTimeout() { },
        cookieCaptchaOK: false, profiles: [], defaultmapsettings: {},
        lmT: (k) => k, toastr: { warning() { } },
        lmMbPlayers: { selects: [], selectPlayer(t, why) { this.selects.push([t, why]); } },
        lmMbAlive: (p) => !!(p && p.active === true),
        lmMbFocused: () => ctx.multiboxPlayerEnabled ? ctx.spects[0] : null,
        lmMbChoicesEnd() { }, lmSetMbUnit() { }, lmSessionType: () => ctx._sess,
        _lmEvReplayOn: false, _lmReplayQuiet: false, _sess: '', multiboxPlayerEnabled: null,
        spects: [], ogarcopythelb: {}, grecaptcha: {}
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(isElFn + '\n' + (sendBufFn || '') + '\n' +
        'var ogario = window.ogario = window.legendmod = window.LM = { play: false, _lmConnState: "live", connectionOpened: true, connectionIntegrity: true, integrity: true, clientKey: 0, serverType: "official", socket: { readyState: 1, OPEN: 1 }, _lmConnIs(s) { return this._lmConnState === s; }, isSocketOpen() { return !!this.socket && this.socket.readyState === 1; }, createView(n) { return new DataView(new ArrayBuffer(n)); }, sendMessage(v) { this._sent.push(v); return true; }, ' +
        readyFn + ',\n' + nickFn + ',\n' + nick2Fn + ',\n' + recaptchaFn + ' };\n' +
        'var LM = window.LM;\n' +
        'legendmod.sendNick2 = function (n) { this._n2.push(n); return true; };\n' +
        'function sendSpawn(s) { legendmod._sp.push(s); }', ctx);
    const lm = ctx.legendmod!;
    lm._sent = []; lm._n2 = []; lm._sp = [];
    const waitKeyOk = lm.sendNick('Nick') === false && lm._lmSpawnReady() === false &&
        lm._lmLastSpawnDispatch && lm._lmLastSpawnDispatch.kind === 'waiting-ready' &&
        !lm._lmSpawnRetrySeq && timers.length === 0;
    lm.clientKey = 42;
    const readyOk = lm._lmSpawnReady() === true && lm.sendNick('Nick') === true &&
        lm._lmLastSpawnDispatch && lm._lmLastSpawnDispatch.kind === 'sent' &&
        lm._sent.length === 1 && timers.length === 1 && timers[0].ms === 1800;
    /* stale 1800ms timer cancelled by new sequence or play=true */
    const sentBeforeRetry = lm._sent.length;
    lm.play = true; timers[0].fn();
    lm.play = false; lm._lmSpawnRetrySeq++; timers[0].fn();
    const ackCancelOk = lm._sent.length === sentBeforeRetry && lm._sp.length === 0 && lm._n2.length === 0;
    /* active 1800ms timer fires sendSpawn once when still dead on same seq */
    timers.length = 0; lm._sent.length = 0;
    lm.sendNick('Nick2');
    timers[0].fn();
    const fallbackOnceOk = lm._sent.length === 2;
    /* s2.2: a captcha the server asked for holds a pending Quick Respawn (_lmCaptchaDone): the 1800 ms
     * fallback sends no second spawn under it; the token (opcode 86) answers it once */
    const la = lm as unknown as { _lmCaptchaDone?: ((ok: boolean) => void) | null; sendRecaptcha(t: string): void };
    const answers: boolean[] = [];
    timers.length = 0; lm._sent.length = 0;
    lm.sendNick('Nick3');
    la._lmCaptchaDone = (ok: boolean) => { answers.push(ok); };
    timers[0].fn();
    const heldOk = lm._sent.length === 1;
    la.sendRecaptcha('ab');
    la.sendRecaptcha('cd');
    const tokenOk = answers.join() === 'true' && la._lmCaptchaDone === null && lm._sent.length === 3 && new Uint8Array(lm._sent[1].buffer)[0] === 86;
    /* #136 DEP-02: a multibox unit's login popup (window.MultiPending) does not hold P1's own 1800 ms
     * retry (still dead, same socket and sequence): one retry; a newer sequence still cancels it */
    const mp = ctx as unknown as { MultiPending?: unknown };
    mp.MultiPending = { number: 2, _lmPendId: 1 };
    timers.length = 0; lm._sent.length = 0;
    lm.sendNick('Nick5');
    timers[0].fn();
    const unitLoginOk = lm._sent.length === 2;
    timers.length = 0; lm._sent.length = 0;
    lm.sendNick('Nick6');
    lm._lmSpawnRetrySeq++;
    timers[0].fn();
    const unitLoginSeqOk = lm._sent.length === 1;
    delete mp.MultiPending;
    check('#136 DEP-02 ws-client: a unit\'s pending login does not suppress P1\'s eligible 1800 ms retry (sent once); a newer spawn request still cancels it',
        unitLoginOk && unitLoginSeqOk, JSON.stringify({ unitLoginOk, unitLoginSeqOk }));
    /* #146 LM-B51 (pass 13): an ordinary Play (no Quick Respawn subscriber, _lmCaptchaDone null) under a v2
     * challenge (opcode 85: _lmV2CaptchaReq of this socket, not settled) gets no second spawn at 1800 ms; a
     * settled challenge or one of an older socket holds nothing */
    {
        const lv = lm as unknown as { _lmV2CaptchaReq?: { seq: number; sock: unknown; settled?: boolean } | null; _connectSeq?: number; socket: unknown };
        const run1800 = (req: { seq: number; sock: unknown; settled?: boolean } | null): number => {
            timers.length = 0; lm._sent.length = 0;
            lm.sendNick('NickV2');
            lv._lmV2CaptchaReq = req;
            timers[0].fn();
            lv._lmV2CaptchaReq = null;
            return lm._sent.length;
        };
        const seq = lv._connectSeq || 0;
        const pending = run1800({ seq, sock: lv.socket, settled: false });
        const settled = run1800({ seq, sock: lv.socket, settled: true });
        const oldSock = run1800({ seq, sock: { readyState: 3 }, settled: false });
        check('#146 LM-B51 (pass 13) ws-spawn: a pending v2 challenge of this socket holds the 1800 ms retry of an ordinary Play; a settled one or an older socket\'s does not',
            pending === 1 && settled === 2 && oldSock === 2, JSON.stringify({ pending, settled, oldSock }));
        /* #136: the same for the v3 challenge (opcode 87, _lmV3CaptchaReq): reCAPTCHA v3 still loading
         * (window.cookieCaptchaOK false) sent a second spawn under it */
        const lv3 = lm as unknown as { _lmV3CaptchaReq?: { seq: number; sock: unknown; settled: boolean } | null };
        const run1800v3 = (req: { seq: number; sock: unknown; settled: boolean } | null): number => {
            timers.length = 0; lm._sent.length = 0;
            lm.sendNick('NickV3');
            lv3._lmV3CaptchaReq = req;
            timers[0].fn();
            lv3._lmV3CaptchaReq = null;
            return lm._sent.length;
        };
        const p3 = run1800v3({ seq, sock: lv.socket, settled: false });
        const s3 = run1800v3({ seq, sock: lv.socket, settled: true });
        const o3 = run1800v3({ seq, sock: { readyState: 3 }, settled: false });
        const n3 = run1800v3({ seq: seq + 1, sock: lv.socket, settled: false });
        check('#136 ws-spawn: a pending v3 challenge (87) of this socket holds the 1800 ms retry of an ordinary Play; a settled one, an older socket\'s or an older sequence\'s does not',
            p3 === 1 && s3 === 2 && o3 === 2 && n3 === 2, JSON.stringify({ p3, s3, o3, n3 }));
    }
    /* background P1 play while living multibox P2 is focused does not steal focus */
    ctx.spects.push({ number: 1, player: true, active: true });
    ctx.multiboxPlayerEnabled = 1;
    ctx.application = { _lmBackgroundPlayDispatch: true };
    const selBefore = ctx.lmMbPlayers.selects.length;
    const bgOk = lm.sendNick('NickBg') === true && ctx.lmMbPlayers.selects.length === selBefore;
    check('#106 ws-client: missing clientKey gives waiting-ready without 1800ms timer; key arrival sends once; ACK/seq cancels 1800ms retry; background P1 preserves MB focus',
        waitKeyOk && readyOk && ackCancelOk && fallbackOnceOk && bgOk,
        JSON.stringify({ waitKeyOk, readyOk, ackCancelOk, fallbackOnceOk, bgOk }));
    check('#106 s2.2 ws-client: a captcha holding the request stops the 1800 ms fallback spawn; its token answers the request once',
        heldOk && tokenOk, JSON.stringify({ heldOk, tokenOk, answers }));
    /* #106 s5 test 3: the real send chain (sendMessage -> lmSendCipherSequence -> sendBuffer ->
     * lmSendViewBytes, the real cipher): a socket whose send throws makes the spawn refused with no
     * sent marker, no client key step and no 1800 ms fallback; the next Play on a working socket
     * sends once and steps the key once */
    const realFns = [cutBlk(rgSrc, 'function lmShiftKey('), cutBlk(rgSrc, 'function lmShiftMessage('), cutBlk(rgSrc, 'function lmSendCipherSequence(')];
    const realMeths = [cutBlk(modSrc, '        sendBuffer(data) {'), cutBlk(modSrc, '        sendMessage(message) {'), cutBlk(modSrc, '        "shiftKey": function (key) {'), cutBlk(modSrc, '        "shiftMessage": function (view, key, write) {')];
    if (realFns.concat(realMeths).some((s) => !s)) check('#106 s5 3. the real send chain found', false);
    else {
        ctx.multiboxPlayerEnabled = null;
        delete ctx.application;
        vm.runInContext(realFns.join('\n') + '\nObject.assign(legendmod, {' + realMeths.join(',\n') + '});', ctx);
        const lr = lm as unknown as { clientKey: number; connectionOpened: boolean; connectionIntegrity: boolean; socket: { readyState: number; OPEN: number; send(d: ArrayBuffer): void } };
        const wire: ArrayBuffer[] = [];
        lm.play = false; lr.clientKey = 0x1234567; lr.connectionOpened = true; lr.connectionIntegrity = true;
        lr.socket = { readyState: 1, OPEN: 1, send() { throw new Error('tx fail'); } };
        timers.length = 0;
        const seq0 = lm._lmSpawnRetrySeq;
        const thrown = lm.sendNick('Nick4');
        const d0 = lm._lmLastSpawnDispatch as { kind: string; reason?: string } | undefined;
        const throwOk = thrown === false && !!d0 && d0.kind === 'refused' && d0.reason === 'send-failed' &&
            lr.clientKey === 0x1234567 && timers.length === 0 && lm._lmSpawnRetrySeq === seq0;
        lr.socket.send = (d: ArrayBuffer) => { wire.push(d); };
        const nextKey = (ctx as unknown as { lmShiftKey(k: number): number }).lmShiftKey(0x1234567);
        const sentOk = lm.sendNick('Nick4') === true && wire.length === 1 && lr.clientKey === nextKey &&
            !!lm._lmLastSpawnDispatch && lm._lmLastSpawnDispatch.kind === 'sent' && timers.length === 1;
        check('#106 s5 3. ws-client: a send that throws: refused, no sent marker, no key step, no fallback timer; then one real send steps the key once',
            throwOk && sentOk, JSON.stringify({ throwOk, sentOk, d0, key: lr.clientKey, wire: wire.length, timers: timers.length }));
        /* #106 s5 test 8: each protocol's own spawn (Garix, Sigmally, Senpa, Imsolo) is waiting-ready
         * before its handshake / socket is ready (nothing on the wire, no fallback timer), then sent
         * once on the real send path */
        const senpaFn = cutBlk(modSrc, '        _senpaCanSend() {');
        const realNick2 = (vm.runInContext('({' + nick2Fn + '})', ctx) as { sendNick2(n: string): boolean }).sendNick2;
        const lp = lm as unknown as { serverType: string; garixHandshakeDone?: boolean; sigOpcodeMap?: number[] | null; sigHandshakeDone?: boolean; sendNick2(n: string): boolean; _senpaCanSend?: () => boolean };
        const mockNick2 = lp.sendNick2;
        (ctx as unknown as { $: () => { length: number; val(): string } }).$ = () => ({ length: 0, val: () => '' });
        lp._senpaCanSend = (vm.runInContext('({' + senpaFn + '})', ctx) as { _senpaCanSend(): boolean })._senpaCanSend;
        lp.sendNick2 = realNick2;
        const sendTo = (d: ArrayBuffer) => { wire.push(d); };
        const tryProto = (type: string, notReady: () => void, ready: () => void): string => {
            lm.play = false; timers.length = 0; wire.length = 0; lp.serverType = type;
            lr.socket = { readyState: 1, OPEN: 1, send: sendTo };
            notReady();
            const r1 = lm.sendNick('Nick'), k1 = lm._lmLastSpawnDispatch ? lm._lmLastSpawnDispatch.kind : '', w1 = wire.length;
            ready();
            const r2 = lm.sendNick('Nick'), k2 = lm._lmLastSpawnDispatch ? lm._lmLastSpawnDispatch.kind : '', w2 = wire.length;
            return r1 === false && k1 === 'waiting-ready' && w1 === 0 && r2 === true && k2 === 'sent' && w2 > 0 && timers.length === 0 ? '' : type + ':' + [r1, k1, w1, r2, k2, w2, timers.length].join('/');
        };
        const loud = ctx.console;
        ctx.console = Object.assign(Object.create(console) as Console, { log() { }, warn() { } });
        const bad = [
            tryProto('garix', () => { lp.garixHandshakeDone = false; }, () => { lp.garixHandshakeDone = true; }),
            tryProto('sigmally', () => { lp.sigOpcodeMap = null; lp.sigHandshakeDone = false; }, () => { lp.sigOpcodeMap = [9, 8, 7]; lp.sigHandshakeDone = true; }),
            tryProto('senpa', () => { (lr as unknown as { socket: unknown }).socket = null; }, () => { lr.socket = { readyState: 1, OPEN: 1, send: sendTo }; }),
            tryProto('imsolo', () => { lr.socket.readyState = 0; }, () => { lr.socket.readyState = 1; })
        ].filter(Boolean);
        lm.play = false; wire.length = 0; lp.serverType = 'garix'; lp.garixHandshakeDone = true;
        lr.socket = { readyState: 1, OPEN: 1, send: sendTo };
        const gSurrOk = lm.sendNick('abc\uD83D') === true && wire.length === 1 && new Uint8Array(wire[0]!).slice(6, 9).join() === '239,191,189';
        ctx.console = loud;
        lp.sendNick2 = mockNick2; lp.serverType = 'official';
        check('#106 s5 8. ws-client: Garix, Sigmally, Senpa and Imsolo spawns wait for their own readiness (nothing sent, no fallback timer), then send once; Garix lone surrogate encodes safely',
            bad.length === 0 && gSurrOk, bad.join(' ') + ' gSurrOk=' + gSurrOk);
    }
})();

/* #136 DEP-03 (LM-R01): the team relay connect (app-ppv7.js connect, the real code, with app-party-state.js's
 * flushes) resets the relay's own data only: Play with the relay down, a same-relay socket still connecting
 * and the first connect keep a living P1's life (ogario.play), colour and the server's skins map; the relay's
 * onopen then tells the relay that spawn once. flushData (a real server change, a replay reset) still ends play. */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
    const party = sourceAst.symbols(rd('LMexpress/engine/core/app/app-party-state.js'), 'app-party-state.js');
    interface FakeWs { url: string; readyState: number; OPEN: number; onopen?: () => void; onclose?: (e: unknown) => void }
    const made: FakeWs[] = [];
    const FakeWsCtor = function (this: FakeWs, url: string) { this.url = url; this.readyState = 0; this.OPEN = 1; made.push(this); } as unknown as { new(url: string): FakeWs; CONNECTING: number; OPEN: number };
    FakeWsCtor.CONNECTING = 0; FakeWsCtor.OPEN = 1;
    const ogario = { play: true, playerColor: '#ff0000' as string | null };
    const log: string[] = [];
    const body = ['connect'].map((n) => ppv7.symbol('application/' + n))
        .concat(['flushData', '_lmRelayFlush', '_lmResetSentPartyData', 'flushPartyData', 'flushSkinsMap', 'flushChatData'].map((n) => party.symbol('application/' + n))).join(',\n');
    interface RelayApp {
        publicIP: string; socket: FakeWs | null; customSkinsMap: Record<string, string>; chatUsers: Record<string, string>; teamPlayers: unknown[]; parties: unknown[];
        connect(): void; flushData(keep?: boolean): void;
    }
    const app = Object.assign((new Function('window', 'ogario', 'WebSocket', 'RecordedArenasSpecifications', 'consoleMsgLM', 'return ({' + body + '});') as
        (w: unknown, o: unknown, ws: unknown, r: unknown, c: string) => object)({}, ogario, FakeWsCtor, {}, '[LM]'), {
        publicIP: 'wss://relay.example/ws', socket: null, _lmRelayTarget: undefined,
        customSkinsMap: { Nick: 'https://skin.example/a.png' }, chatUsers: { 7: 'mate' }, teamPlayers: [{ id: 7 }], parties: [1],
        closeConnection() { log.push('close'); }, setParty() { }, cancelTargeting() { log.push('untarget'); },
        createView: (n: number) => new DataView(new ArrayBuffer(n)), sendBuffer() { }, handleMessage() { },
        sendPartyData() { log.push('party'); }, sendPlayerSpawn() { log.push('spawn'); }
    }) as unknown as RelayApp;
    /* Play while the relay is down (closed, no retry pending): a new relay socket */
    app.connect();
    const lifeKept = ogario.play === true && ogario.playerColor === '#ff0000' && app.customSkinsMap.Nick === 'https://skin.example/a.png';
    const relayReset = app.teamPlayers.length === 0 && app.parties.length === 0 && Object.keys(app.chatUsers).length === 0 && log.includes('untarget') && made.length === 1;
    /* Play again while that socket still connects: kept, still no game reset */
    app.connect();
    const connectingKept = made.length === 1 && ogario.play === true && ogario.playerColor === '#ff0000';
    /* the relay opens: the party data, and the living player's spawn once */
    log.length = 0;
    made[0]!.readyState = 1;
    made[0]!.onopen!();
    const openOk = log.filter((x) => x === 'spawn').length === 1 && log.includes('party');
    /* a real game reset (server change, createServerToken) still ends play and empties the skins map */
    app.flushData();
    const gameReset = ogario.play === false && ogario.playerColor === null && !app.customSkinsMap.Nick;
    check('#136 DEP-03 relay connect: Play/Spectate with the relay down or still connecting keeps P1\'s life, colour and skins (relay roster, chat users and target reset); its onopen sends the spawn once; flushData still ends play',
        lifeKept && relayReset && connectingKept && openOk && gameReset, JSON.stringify({ lifeKept, relayReset, connectingKept, openOk, gameReset, log }));
})();

/* Team relay orientation (app-ppv7.js updatevnr, setvnr and _applyAbsoluteVnr, the real code): a living
 * teammate's orientation (lbgpi) turns the live arena, never Practice (it starts at vnr 0 and keeps the
 * bgpi of the arena before it) or a replay (it carries its own vnr). */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
    const body = ['updatevnr', 'setvnr', '_applyAbsoluteVnr', '_getRotationMatrix', '_resetRotationVectorTable']
        .map((n) => ppv7.symbol('application/' + n)).join(',\n');
    interface VnrApp { teamPlayers: unknown[]; updatevnr(): void }
    const run = (session: string): number => {
        const lm = { ws: 'wss://live-arena-abc.agar.io:443', bgpi: 0, vnr: 0, play: false, playerMass: 0, setrot: false, rotcnt: 0, vector: [] as unknown[] };
        const win = { legendmod: lm, manualRotationLocked: false };
        const app = Object.assign((new Function('window', 'lmSessionType', 'return ({' + body + '});') as
            (w: unknown, s: () => string) => object)(win, () => session), {
            teamPlayers: [{ alive: true, lbgpi: 1, mass: 5000 }],
            _retranslateAllOnFlip() { }
        }) as unknown as VnrApp;
        app.updatevnr();
        return lm.vnr;
    };
    const live = run('live'), practice = run('practice'), replay = run('replay');
    check('team relay orientation: a teammate\'s lbgpi turns the live arena, not Practice or a replay',
        live === 1 && practice === 0 && replay === 0, JSON.stringify({ live, practice, replay }));
})();

/* Team relay waves (app-ppv7.js readWavePing, the real code): a teammate's wave (opcode 45, a typed ping too)
 * is drawn in the live arena, not into the Practice arena or a replay. */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
    const body = ['readWavePing', 'lmWaveStats', 'lmWaveSeen', 'lmWaveSenderIndex', 'checkPlayerID', 'lmTeamScale', 'lmWaveOffsetX', 'lmWaveOffsetY', 'lmPingLabel', 'lmPingColor', 'addLmPing']
        .map((n) => ppv7.symbol('application/' + n)).join(',\n');
    interface WaveApp { teamPlayers: unknown[]; readWavePing(v: DataView): void }
    const run = (session: string): number => {
        const lm = { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, isLegendWorld: false, Waves: [] as unknown[], _lmPings: [] as unknown[],
            sendWaves(this: { Waves: unknown[] }) { this.Waves.push({}); } };
        const app = Object.assign((new Function('window', 'LM', 'ogario', 'lmSessionType', 'lmT', 'return ({' + body + '});') as
            (w: unknown, l: unknown, o: unknown, s: () => string, t: (k: string) => string) => object)({ legendmod: lm }, lm, lm, () => session, (k: string) => k), {
            teamPlayers: [] as unknown[]
        }) as unknown as WaveApp;
        const v = new DataView(new ArrayBuffer(14));
        v.setUint8(0, 45); v.setUint16(1, 9, true); v.setUint16(3, 9, true); v.setUint8(5, 5); v.setInt32(6, 100, true); v.setInt32(10, 200, true);
        app.readWavePing(v);
        return lm.Waves.length + lm._lmPings.length;
    };
    const live = run('live'), practice = run('practice'), replay = run('replay');
    check('team relay waves: a teammate\'s wave and typed ping are drawn in the live arena, not in Practice or a replay',
        live === 2 && practice === 0 && replay === 0, JSON.stringify({ live, practice, replay }));
})();

/* #136 join timer (LM-R01): Play, Spectate and Join with the team relay down or connecting (app-play-entry.js
 * play / onJoin with app-ppv7.js connect, closeConnection and the relay states, the real code). The relay's
 * onopen sends the party data once; a join made meanwhile (death, then join state) goes out once at the open
 * of the relay, also after 1 s and after a failed first socket, for its intent and game connection only: a
 * newer Play or Spectate, the game connection closing, another game connection or Practice drops it. No
 * timer is armed for it, a second open sends nothing again, and the game's life is never touched. */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
    const party = sourceAst.symbols(rd('LMexpress/engine/core/app/app-party-state.js'), 'app-party-state.js');
    const entry = sourceAst.symbols(rd('LMexpress/engine/core/app/app-play-entry.js'), 'app-play-entry.js');
    const opt = (n: string): string[] => { try { return [entry.symbol('application/' + n)]; } catch (e) { return []; } };
    interface FakeWs { url: string; readyState: number; OPEN: number; onopen?: (() => void) | null; onclose?: ((e: unknown) => void) | null; close(): void }
    interface JoinApp {
        socket: FakeWs | null; ws: string; _lmRelayJoin?: unknown;
        play(): void; onJoin(): void; _lmCancelPendingJoin(): void;
    }
    const mk = () => {
        const made: FakeWs[] = [], wire: string[] = [];
        const timers = new Map<number, { f: () => void; ms: number }>();
        let tid = 0;
        const FakeWsCtor = function (this: FakeWs, url: string) { this.url = url; this.readyState = 0; this.OPEN = 1; this.close = () => { this.readyState = 3; }; made.push(this); } as unknown as { new(url: string): FakeWs; CONNECTING: number; OPEN: number };
        FakeWsCtor.CONNECTING = 0; FakeWsCtor.OPEN = 1;
        const ogario = { play: false, playerColor: '#ff0000' as string | null };
        const legendmod = { _connectSeq: 4, _lmConnState: 'open' };
        const win: Record<string, unknown> = {};
        const body = ['connect', 'closeConnection', 'isSocketOpen', 'sendPlayerState', 'sendPlayerSpawn', 'sendPlayerDeath', 'sendPlayerJoin'].map((n) => ppv7.symbol('application/' + n))
            .concat(['_lmRelayFlush', '_lmResetSentPartyData', 'flushPartyData', 'flushChatData'].map((n) => party.symbol('application/' + n)))
            .concat(['_lmCancelPendingJoin', 'play', 'onJoin', 'join'].map((n) => entry.symbol('application/' + n)), opt('_lmRelayJoinReady')).join(',\n');
        const app = Object.assign((new Function('window', 'ogario', 'legendmod', 'WebSocket', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'consoleMsgLM', 'return ({' + body + '});') as
            (...a: unknown[]) => object)(win, ogario, legendmod, FakeWsCtor,
            (f: () => void, ms: number) => { timers.set(++tid, { f, ms }); return tid; }, (id: number) => { timers.delete(id); },
            () => 0, () => { }, '[LM]'), {
            publicIP: 'wss://relay.example/ws', socket: null, ws: 'wss://game-a', chatUsers: {}, teamPlayers: [], parties: [],
            setParty() { }, setPlayerSettings() { }, cancelTargeting() { },
            createView: (n: number) => new DataView(new ArrayBuffer(n)), handleMessage() { },
            sendBuffer(this: JoinApp, v: DataView) { if (this.socket && this.socket.readyState === 1) wire.push('op' + v.getUint8(0)); },
            sendPartyData(this: JoinApp & { isSocketOpen(): boolean }) { if (this.isSocketOpen()) wire.push('party'); }
        }) as unknown as JoinApp;
        /* run due timers up to ms (in order of their delay) */
        const run = (ms: number): void => { for (const [id, t] of [...timers.entries()].sort((x, y) => x[1].ms - y[1].ms)) if (t.ms <= ms && timers.has(id)) { timers.delete(id); t.f(); } };
        const open = (i: number): void => { const s = made[i]!; s.readyState = 1; if (s.onopen) s.onopen(); };
        const states = (): string => wire.filter((x) => x === 'op1' || x === 'op2' || x === 'op3').join();
        const parties = (): number => wire.filter((x) => x === 'party').length;
        return { app, made, wire, timers, run, open, states, parties, ogario, legendmod };
    };
    const noJoinTimer = (t: Map<number, { ms: number }>): boolean => ![...t.values()].some((x) => x.ms === 1000);
    /* Spectate with the relay down, the relay opening after 1.5 s: the join reaches it once */
    const a = mk();
    a.app.onJoin();
    const aNoTimer = noJoinTimer(a.timers);
    a.run(1000);
    a.open(0);
    const lateOk = a.states() === 'op2,op3' && a.parties() === 1 && aNoTimer;
    /* ... the relay opening within 1 s: the party data once (the timer sent it again) and the join once */
    const b = mk();
    b.app.onJoin(); b.open(0); b.run(1000);
    const fastOk = b.states() === 'op2,op3' && b.parties() === 1;
    /* Play with the relay down: the open sends the party data once, no join state, no timer */
    const c = mk();
    c.app.play();
    const cNoTimer = noJoinTimer(c.timers);
    c.open(0); c.run(1000);
    const playOk = c.states() === '' && c.parties() === 1 && cNoTimer;
    /* the relay socket still connecting (an earlier Play) when Spectate is pressed: the same socket, the join at its open */
    const d = mk();
    d.app.play(); d.app.onJoin();
    d.open(0);
    const connectingOk = d.made.length === 1 && d.states() === 'op2,op3' && d.parties() === 1;
    /* the first relay socket fails before it opens; its retry opens 2 s later: the join once there; a later
     * relay drop and reopen during the life sends no join again */
    const e = mk();
    e.app.onJoin();
    e.made[0]!.readyState = 3; e.made[0]!.onclose!({});
    e.run(2000);
    e.open(1);
    const retryOk = e.made.length === 2 && e.states() === 'op2,op3';
    e.made[1]!.readyState = 3; e.made[1]!.onclose!({});
    e.run(4000);
    e.open(2);
    const onceOk = e.made.length === 3 && e.states() === 'op2,op3';
    /* superseded: a newer Play (onPlay cancels it), the game connection closing (ws-close.js cancels it),
     * another game connection, Practice */
    const sup = (f: (m: ReturnType<typeof mk>) => void): string => { const m = mk(); m.app.onJoin(); f(m); m.open(0); return m.states(); };
    const supOk = [
        sup((m) => { m.app._lmCancelPendingJoin(); m.app.play(); }),
        sup((m) => { m.app._lmCancelPendingJoin(); }),
        sup((m) => { m.legendmod._connectSeq++; }),
        sup((m) => { m.legendmod._lmConnState = 'practice'; }),
        sup((m) => { m.app.ws = 'wss://game-b'; })
    ];
    /* the relay never opening: nothing sent, one pending join for repeated presses, the game untouched */
    const f = mk();
    for (let i = 0; i < 10; i++) f.app.onJoin();
    const neverOk = f.wire.length === 0 && f.made.length === 1 && f.ogario.play === false && f.ogario.playerColor === '#ff0000' && noJoinTimer(f.timers);
    f.open(0);
    const tenOnce = f.states() === 'op2,op3';
    check('#136 join timer: Spectate/Join with the relay down sends its join once at the relay open (after 1.5 s too; the 1 s timer lost it), Play and a quick open send the party data once (no second copy), no 1 s timer',
        lateOk && fastOk && playOk, JSON.stringify({ lateOk, fastOk, playOk, a: a.wire, b: b.wire, c: c.wire }));
    check('#136 join timer: ... a relay still connecting, a failed first socket and its retry get it once, a second open sends it not again; a newer Play, the game closing, another game connection, Practice or server drop it; a relay that never opens sends nothing and leaves the game alone',
        connectingOk && retryOk && onceOk && supOk.every((s) => s === '') && neverOk && tenOnce, JSON.stringify({ connectingOk, retryOk, onceOk, supOk, neverOk, tenOnce, d: d.wire, e: e.wire }));
})();

/* #136 DEP-01: the one reCAPTCHA v3 widget (engine/captcha.js, the real script) runs one request at a time;
 * the next is the most urgent waiting one (owner.prio(): 0 controlled, 1 playing, 2 passive), FIFO within a
 * class, a request passed over 4 times goes next, a gone socket's request is skipped, a late answer after the
 * 15 s timeout reaches nobody, and the queue is bounded (the most passive newest one dropped) */
(() => {
    interface Then { ok: (t: string) => void; bad: (e: unknown) => void }
    const runs: Array<{ action: string; then: Then }> = [];
    const timers = new Map<number, { fn: () => void; ms: number }>();
    let tid = 0;
    const counts: Record<string, number> = {};
    const ctx: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Object, Math, JSON, Error,
        document: { getElementById: () => ({ style: {} }) },
        setTimeout(fn: () => void, ms: number) { timers.set(++tid, { fn, ms }); return tid; },
        clearTimeout(id: number) { timers.delete(id); },
        toastr: { error() { } }, lmT: (k: string) => k,
        lmCounters: { inc(n: string) { counts[n] = (counts[n] || 0) + 1; } },
        grecaptchaV3: {
            render: () => 1, reset() { },
            execute(_id: number, p: { action: string }) { const r = { action: p.action, then: null as unknown as Then }; runs.push(r); return { then(ok: (t: string) => void, bad: (e: unknown) => void) { r.then = { ok, bad }; } }; }
        }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'captcha.js'), 'utf8'), ctx);
    const router = ctx.agarCaptcha as { requestCaptchaV3(t: string, e: (tok: string) => void, n?: number, r?: boolean, o?: { alive(): boolean; quiet?: boolean; prio?(): number; failed?(): void }): void };
    const got: string[] = [];
    const ask = (name: string, prio: number, live?: { on: boolean }, failed?: () => void): void => {
        const o: { alive(): boolean; quiet: boolean; prio(): number; failed?(): void } = { alive: () => !live || live.on, quiet: prio === 2, prio: () => prio };
        if (failed) o.failed = failed;
        router.requestCaptchaV3(name, (tok: string) => { got.push(name + ':' + tok); }, 0, false, o);
    };
    const answer = (): void => { const r = runs[runs.length - 1]!; r.then.ok('tok-' + r.action); };
    /* passive A runs, passive B and C wait, then P1 (controlled) asks: P1 goes right after A */
    ask('A', 2); ask('B', 2); ask('C', 2); ask('P1', 0);
    const order: string[] = [runs[0]!.action];
    answer(); order.push(runs[runs.length - 1]!.action);
    answer(); order.push(runs[runs.length - 1]!.action);
    answer(); order.push(runs[runs.length - 1]!.action);
    answer();
    const orderOk = order.join() === 'A,P1,B,C' && got.join() === 'A:tok-A,P1:tok-P1,B:tok-B,C:tok-C' && runs.length === 4 && counts.captchaAhead === 1;
    /* a playing unit (1) before passive, after the controlled one; a gone socket's waiting request is skipped */
    const gone = { on: true };
    ask('X', 2); ask('Y', 2); ask('U2', 1, gone); ask('U3', 1); ask('P1b', 0);
    gone.on = false;
    const seen: string[] = [runs[runs.length - 1]!.action];
    for (let i = 0; i < 4; i++) { answer(); seen.push(runs[runs.length - 1]!.action); }
    answer();
    const classOk = seen.join() === 'X,P1b,U3,Y,Y' && runs.length === 8 && counts.captchaStaleSkip === 1 && !got.some((g) => g.startsWith('U2'));
    /* fairness: passive D is passed over by a stream of controlled requests at most 4 times */
    const runs0 = runs.length;
    ask('F0', 0); ask('D', 2);
    for (let i = 1; i <= 6; i++) { ask('F' + i, 0); answer(); }
    const fairSeq = runs.slice(runs0).map((r) => r.action).join();
    while (runs[runs.length - 1]!.then && got.length < 100 && !got.includes(runs[runs.length - 1]!.action + ':tok-' + runs[runs.length - 1]!.action)) answer();
    const fairOk = fairSeq.split(',').indexOf('D') > 0 && fairSeq.split(',').indexOf('D') <= 5;
    /* timeout: the 15 s timer fails the running request and the next one runs; its late answer reaches nobody */
    const runs1 = runs.length;
    ask('T', 0); ask('N', 2);
    const tRun = runs[runs.length - 1]!;
    const hang = [...timers.entries()].find(([, t]) => t.ms === 15000);
    if (hang) { timers.delete(hang[0]); hang[1].fn(); }
    tRun.then.ok('late');
    const timeoutOk = !!hang && runs[runs1 + 1] && runs[runs1 + 1]!.action === 'N' && !got.includes('T:late') && counts.captchaTimeout === 1;
    answer();
    /* the bound: 40 passive requests waiting keep at most 32, the dropped ones are told (failed) */
    let failedN = 0;
    ask('B0', 0);
    for (let i = 0; i < 40; i++) ask('S' + i, 2, undefined, () => { failedN++; });
    ask('Q', 0);
    const boundOk = failedN === 9 && counts.captchaShed === 9;
    answer();
    const nextAfterBound = runs[runs.length - 1]!.action;
    check('#136 DEP-01 captcha queue: controlled before playing before passive (FIFO within), passive passed over at most 4 times, gone sockets skipped, a timed-out request\'s late answer ignored, the queue bounded',
        orderOk && classOk && fairOk && timeoutOk && boundOk && nextAfterBound === 'Q',
        JSON.stringify({ order, orderOk, seen, classOk, fairSeq, fairOk, timeoutOk, failedN, nextAfterBound, counts }));
    /* reCAPTCHA v3 not loaded yet: the request waits on a 1 s poll; the load (onloadCallbackV3) runs it at
     * once, and its poll then runs nothing more (each request once) */
    const exec2: string[] = [];
    const t2 = new Map<number, () => void>();
    let tid2 = 0;
    const ctx2: Record<string, unknown> = {
        console: ctx.console, Object, Math, JSON, Error, document: ctx.document, toastr: ctx.toastr, lmT: ctx.lmT,
        setTimeout(fn: () => void) { t2.set(++tid2, fn); return tid2; }, clearTimeout(id: number) { t2.delete(id); },
        grecaptcha: { render: () => 1, reset() { }, execute(_id: number, p: { action: string }) { exec2.push(p.action); return { then() { } }; } }
    };
    ctx2.window = ctx2;
    vm.createContext(ctx2);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'captcha.js'), 'utf8'), ctx2);
    const r2 = ctx2.agarCaptcha as typeof router;
    r2.requestCaptchaV3('W', () => { }, 0, false, { alive: () => true, prio: () => 0 });
    const polls = t2.size;
    (ctx2.onloadCallbackV3 as () => void)();
    const wokeNow = exec2.join() === 'W';
    [...t2.values()].forEach((fn) => fn());
    check('#136 DEP-01 captcha: a request waiting for reCAPTCHA v3 to load runs at its load (onloadCallbackV3), not at its next 1 s poll, and only once',
        polls === 1 && wokeNow && exec2.length === 1, JSON.stringify({ polls, exec2 }));
    /* several requests waited for the load: it runs the most urgent first (the controlled player's, not
     * the passive tile that asked before it), the others wait in the queue by class */
    const exec3: string[] = [];
    const t3 = new Map<number, () => void>();
    let tid3 = 0;
    const ctx3: Record<string, unknown> = {
        console: ctx.console, Object, Math, JSON, Error, document: ctx.document, toastr: ctx.toastr, lmT: ctx.lmT,
        setTimeout(fn: () => void) { t3.set(++tid3, fn); return tid3; }, clearTimeout(id: number) { t3.delete(id); },
        grecaptcha: { render: () => 1, reset() { }, execute(_id: number, p: { action: string }) { exec3.push(p.action); return { then() { } }; } }
    };
    ctx3.window = ctx3;
    vm.createContext(ctx3);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'captcha.js'), 'utf8'), ctx3);
    const r3 = ctx3.agarCaptcha as typeof router;
    r3.requestCaptchaV3('TILE', () => { }, 0, false, { alive: () => true, quiet: true, prio: () => 2 });
    r3.requestCaptchaV3('UNIT', () => { }, 0, false, { alive: () => true, prio: () => 1 });
    r3.requestCaptchaV3('P1', () => { }, 0, false, { alive: () => true, prio: () => 0 });
    (ctx3.onloadCallbackV3 as () => void)();
    check('#136 DEP-01 captcha: of the requests that waited for reCAPTCHA v3 to load, the load runs the most urgent first (controlled before playing before passive), one at a time',
        exec3.join() === 'P1', JSON.stringify({ exec3 }));
    /* a check whose socket is gone when it fails (a reconnect or server change while it ran): no retry, no
     * failed(), toast or menu for it; a live check's failure still retries once and then tells its owner */
    const runs4: Array<{ action: string; then: Then }> = [];
    const t4 = new Map<number, { fn: () => void; ms: number }>();
    let tid4 = 0;
    const toasts: string[] = [], c4: Record<string, number> = {};
    const ctx4: Record<string, unknown> = {
        console: ctx.console, Object, Math, JSON, Error, document: ctx.document, lmT: ctx.lmT,
        toastr: { error(m: string) { toasts.push(m); } },
        lmCounters: { inc(n: string) { c4[n] = (c4[n] || 0) + 1; } },
        setTimeout(fn: () => void, ms: number) { t4.set(++tid4, { fn, ms }); return tid4; }, clearTimeout(id: number) { t4.delete(id); },
        grecaptchaV3: {
            render: () => 1, reset() { },
            execute(_id: number, p: { action: string }) { const r = { action: p.action, then: null as unknown as Then }; runs4.push(r); return { then(ok: (t: string) => void, bad: (e: unknown) => void) { r.then = { ok, bad }; } }; }
        }
    };
    ctx4.window = ctx4;
    vm.createContext(ctx4);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'captcha.js'), 'utf8'), ctx4);
    const r4 = ctx4.agarCaptcha as typeof router;
    const told: string[] = [];
    const own = (name: string, live: { on: boolean }) => ({ alive: () => live.on, prio: () => 1, failed: () => { told.push(name); } });
    /* the retry of a playing unit's check fails after its socket was replaced */
    const goneA = { on: true };
    r4.requestCaptchaV3('A', () => { }, 0, true, own('A', goneA));
    goneA.on = false;
    runs4[0]!.then.bad('x');
    const staleErr = told.length === 0 && toasts.length === 0 && c4.captchaStaleSkip === 1;
    /* a first try times out (15 s) after its socket was replaced: no 500 ms retry is armed */
    const goneB = { on: true };
    r4.requestCaptchaV3('B', () => { }, 0, false, own('B', goneB));
    goneB.on = false;
    const hangB = [...t4.entries()].find(([, t]) => t.ms === 15000);
    if (hangB) { t4.delete(hangB[0]); hangB[1].fn(); }
    const staleHang = !!hangB && runs4.length === 2 && ![...t4.values()].some((t) => t.ms === 500) && told.length === 0 && toasts.length === 0 && c4.captchaStaleSkip === 2;
    /* a live retry that fails still tells its owner once and toasts */
    r4.requestCaptchaV3('L', () => { }, 0, true, own('L', { on: true }));
    runs4[2]!.then.bad('x');
    const liveTold = told.join() === 'L' && toasts.length === 1;
    check('#136 DEP-01 captcha: a check whose socket is gone when it fails (error or 15 s timeout) is neither retried nor reported (no failed(), toast or menu); a live one still is',
        staleErr && staleHang && liveTold, JSON.stringify({ staleErr, staleHang, liveTold, told, toasts, c4, timers: [...t4.values()].map((t) => t.ms) }));
    /* #146 LM-CAP-LIFE-02: a check that timed out (15 s) and is then rejected late fails once: one 500 ms retry,
     * not a second one (and later a second token callback); a late rejection of a timed-out retry tells nobody twice */
    {
        t4.clear(); told.length = 0; toasts.length = 0;
        const n0 = runs4.length;
        r4.requestCaptchaV3('R', () => { }, 0, false, own('R', { on: true }));
        const hangR = [...t4.entries()].find(([, t]) => t.ms === 15000);
        if (hangR) { t4.delete(hangR[0]); hangR[1].fn(); }
        runs4[n0]!.then.bad('late');
        const retries = [...t4.values()].filter((t) => t.ms === 500).length;
        const retry = [...t4.entries()].find(([, t]) => t.ms === 500);
        if (retry) { t4.delete(retry[0]); retry[1].fn(); }
        const hangR2 = [...t4.entries()].find(([, t]) => t.ms === 15000);
        if (hangR2) { t4.delete(hangR2[0]); hangR2[1].fn(); }
        const n1 = runs4.length;
        if (runs4[n0 + 1]) runs4[n0 + 1]!.then.bad('late');
        check('#146 LM-CAP-LIFE-02 captcha: timeout then a late rejection arms one retry; the retry\'s timeout then late rejection tells its owner once',
            !!hangR && retries === 1 && n1 === n0 + 2 && told.join() === 'R' && toasts.length === 1, JSON.stringify({ retries, n0, n1, told, toasts }));
    }
    /* the role timing while a capture is on: each check's wait from its request to its execute() (with its
     * class; the queue keeps the request's time) and each execute() to its end; off, no clock is read (the
     * contexts above have no performance at all) */
    const runs5: Array<{ action: string; then: Then }> = [];
    const clk = { t: 0 }, calls: string[] = [];
    const prof5 = {
        netOn: true,
        net: {
            captchaWait(cls: number, t0: number) { calls.push('wait ' + cls + ' ' + (clk.t - t0)); },
            captchaExec(t0: number) { calls.push('exec ' + (clk.t - t0)); }
        }
    };
    const ctx5: Record<string, unknown> = {
        console: ctx.console, Object, Math, JSON, Error, document: ctx.document, lmT: ctx.lmT, toastr: ctx.toastr,
        performance: { now: () => clk.t }, clientProfiler: prof5,
        setTimeout() { return 1; }, clearTimeout() { },
        grecaptchaV3: {
            render: () => 1, reset() { },
            execute(_id: number, p: { action: string }) { const r = { action: p.action, then: null as unknown as Then }; runs5.push(r); return { then(ok: (t: string) => void, bad: (e: unknown) => void) { r.then = { ok, bad }; } }; }
        }
    };
    ctx5.window = ctx5;
    vm.createContext(ctx5);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'captcha.js'), 'utf8'), ctx5);
    const r5 = ctx5.agarCaptcha as typeof router;
    const live5 = { alive: () => true };
    r5.requestCaptchaV3('A', () => { }, 0, false, { ...live5, quiet: true, prio: () => 2 });
    clk.t = 10; r5.requestCaptchaV3('P1', () => { }, 0, false, { ...live5, prio: () => 0 });
    clk.t = 20; r5.requestCaptchaV3('B', () => { }, 0, false, { ...live5, quiet: true, prio: () => 2 });
    clk.t = 100; runs5[0]!.then.ok('a');
    clk.t = 130; runs5[1]!.then.bad('x');
    prof5.netOn = false;
    clk.t = 150; runs5[2]!.then.ok('b');
    check('#136 DEP-01 captcha: with the role timing on, each check\'s wait from its request to its execute() (by class) and each execute() to its end are timed; off, none',
        calls.join() === 'wait 2 0,exec 100,wait 0 90,exec 30,wait 2 110' && runs5.map((r) => r.action).join() === 'A,P1,B', JSON.stringify({ calls, runs: runs5.map((r) => r.action) }));
})();

/* a captcha request (opcodes 85 and 87, packet-dispatcher.js _lmOp85 / _lmOp87, the real methods) played
 * back in a replay asks for no captcha: the v2 window opened over the replay (its token went to no server)
 * and the v3 check ran for nothing; a live connection's request still asks */
(() => {
    const pd = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'packet-dispatcher.js'), 'utf8').replace(/\r\n/g, '\n'), 'packet-dispatcher.js');
    const asked: string[] = [];
    const ctx: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, consoleMsgLM: '',
        agarCaptcha: { requestCaptcha() { asked.push('v2'); }, requestCaptchaV3() { asked.push('v3'); } },
        lmIsReplayConn: (l: { _lmConnState?: string }) => !!l && l._lmConnState === 'replay'
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    const ops = vm.runInContext('({' + pd.members('_lmOp85') + ',\n' + pd.members('_lmOp87') + '})', ctx) as { _lmOp85(d: DataView): void; _lmOp87(d: DataView): void };
    const run = (state: string, ws: string): string => {
        asked.length = 0;
        const conn = Object.assign(Object.create(ops) as typeof ops, { _lmConnState: state, ws, _connectSeq: 3, socket: {} });
        conn._lmOp85(new DataView(new Uint8Array([85]).buffer));
        conn._lmOp87(new DataView(new Uint8Array([87]).buffer));
        return asked.join();
    };
    const inReplay = run('replay', 'wss://imsolo.pro.replay:2000');
    const live = run('open', 'wss://live-arena-x.agar.io:443');
    check('a captcha request (85, 87) played back in a replay asks for no captcha; a live one still asks (v2, v3)',
        inReplay === '' && live === 'v2,v3', JSON.stringify({ inReplay, live }));
})();

/* _lmOp85 resets widget 0 (falsy id) and skips safely when grecaptcha is unavailable; _lmOp178 clears timeLeft when shrinkTime is 0 */
(() => {
    const pd = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'packet-dispatcher.js'), 'utf8').replace(/\r\n/g, '\n'), 'packet-dispatcher.js');
    const resets: unknown[] = [];
    const ctx1: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, consoleMsgLM: '',
        captchawidget: 0,
        grecaptcha: { reset(id: unknown) { resets.push(id); } },
        agarCaptcha: { requestCaptcha() { } },
        lmIsReplayConn: () => false
    };
    ctx1.window = ctx1;
    vm.createContext(ctx1);
    const ops1 = vm.runInContext('({' + pd.members('_lmOp85') + '})', ctx1) as { _lmOp85(d: DataView): void };
    const conn1 = Object.assign(Object.create(ops1) as typeof ops1, { _lmConnState: 'open', ws: 'wss://live-arena-x.agar.io:443', _connectSeq: 1, socket: {} });
    conn1._lmOp85(new DataView(new Uint8Array([85]).buffer));
    const resetZeroOk = resets.length === 1 && resets[0] === 0;

    const ctx2: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, consoleMsgLM: '',
        captchawidget: 2,
        agarCaptcha: { requestCaptcha() { } },
        lmIsReplayConn: () => false,
        lmNativeServerNow: () => 1000
    };
    ctx2.window = ctx2;
    vm.createContext(ctx2);
    const ops2 = vm.runInContext('({' + pd.members('_lmOp85') + ',\n' + pd.members('_lmOp178') + '})', ctx2) as { _lmOp85(d: DataView): void; _lmOp178(d: DataView): void };
    let noThrow = true;
    const conn2 = Object.assign(Object.create(ops2) as typeof ops2, {
        _lmConnState: 'open', ws: 'wss://live-arena-x.agar.io:443', _connectSeq: 2, socket: {},
        battleRoyale: { players: 0, state: 1, joined: true, x: 0, y: 0, radius: 100, shrinkTime: 5000, timeLeft: 42, targetX: 0, targetY: 0, targetRadius: 50 },
        _lmParseBr178: () => ({ players: 5, flags: 1, state: 2, x: 0, y: 0, radius: 100, shrinkTime: 0 }),
        handleLeaderboard() { }
    });
    try { conn2._lmOp85(new DataView(new Uint8Array([85]).buffer)); } catch (_e) { noThrow = false; }
    conn2._lmOp178(new DataView(new Uint8Array([178]).buffer));
    check('_lmOp85 resets widget 0 & tolerates missing grecaptcha; _lmOp178 clears stale timeLeft when shrinkTime is 0',
        resetZeroOk && noThrow && conn2.battleRoyale.timeLeft === 0,
        JSON.stringify({ resets, noThrow, timeLeft: conn2.battleRoyale.timeLeft }));
})();

/* #136 (DEP-01/DEP-02, as #146 LM-B51 for v2): the real _lmOp87 keeps this socket's v3 challenge open
 * (_lmV3CaptchaReq, the socket and sequence that asked) until its token or its failure (owner.failed, also
 * without a Quick Respawn) settles it; ws-spawn's 1800 ms retry of an ordinary Play reads it (checked with
 * LM-B51's run1800 above) */
(() => {
    const pd = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'packet-dispatcher.js'), 'utf8').replace(/\r\n/g, '\n'), 'packet-dispatcher.js');
    const reqs: { cb: (tok: string) => void; owner: { alive(): boolean; failed?: () => void } }[] = [];
    const ctx: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, consoleMsgLM: '',
        agarCaptcha: { requestCaptchaV3(_t: string, cb: (tok: string) => void, _n: number, _r: boolean, owner: { alive(): boolean; failed?: () => void }) { reqs.push({ cb, owner }); } }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    const ops = vm.runInContext('({' + pd.members('_lmOp87') + '})', ctx) as { _lmOp87(d: DataView): void };
    const sock = { readyState: 1 };
    const sent: number[] = [];
    const conn = Object.assign(Object.create(ops) as typeof ops, {
        _lmConnState: 'open', ws: 'wss://live-arena-x.agar.io:443', _connectSeq: 4, socket: sock,
        createView: (n: number) => new DataView(new ArrayBuffer(n)),
        sendMessage: (v: DataView) => { sent.push(v.getUint8(0)); return true; }
    }) as typeof ops & { _lmV3CaptchaReq?: { seq: number; sock: unknown; settled: boolean } | null };
    conn._lmOp87(new DataView(new Uint8Array([87]).buffer));
    const r1 = conn._lmV3CaptchaReq;
    const openOk = !!r1 && r1.settled === false && r1.sock === sock && r1.seq === 4;
    reqs[0]!.cb('tok');
    const tokenOk = !!r1 && r1.settled === true && sent.join() === '88';
    conn._lmOp87(new DataView(new Uint8Array([87]).buffer));
    const r2 = conn._lmV3CaptchaReq;
    const failedOwn = typeof reqs[1]!.owner.failed === 'function';
    if (failedOwn) reqs[1]!.owner.failed!();
    const failOk = !!r2 && r2 !== r1 && r2.settled === true;
    check('#136 packet-dispatcher: _lmOp87 keeps this socket\'s v3 challenge open until its token or its failure settles it (an ordinary Play has failed() too)',
        openOk && tokenOk && failedOwn && failOk, JSON.stringify({ openOk, tokenOk, failedOwn, failOk }));
})();

/* #136 DEP-05: a unit whose opposite login is Google (the main player on Facebook) asks _lmGoogleLoginReady
 * (spect.js getTheOppositeSocialToken, the real code) before it waits: not ready (loading, blocked, absent):
 * guest at once, no login wait, no click; ready: the wait (_lmPendLogin) and one click, as before */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const sp = sourceAst.symbols(rd('LMexpress/engine/spect.js'), 'spect.js');
    const run = (ready: boolean | null): string => {
        const log: string[] = [];
        const win: Record<string, unknown> = { MultiPending: null };
        if (ready !== null) win._lmGoogleLoginReady = () => ready;
        const doc = { getElementById: (id: string) => (id === 'gplusLogin' ? { click() { log.push('click'); } } : null) };
        const master = { context: 'facebook', accessTokenGPlus: null, accessTokenFB: null };
        const unit = Object.assign((new Function('window', 'document', 'master', 'lmMbAccLogin', 'lmMbTokenUsable', 'MultiTokenReady', 'console',
            'return ({' + sp.symbol('Spect/getTheOppositeSocialToken') + '});') as (...a: unknown[]) => object)(
            win, doc, master, () => false, () => true, () => { log.push('token'); }, { log() { }, warn() { } }), {
            _lmServerType: 'official', integrity: true, accessTokenSent: false, _lmSpawnGen: 0, connectionGeneration: 3,
            _lmSpawn(why: string) { log.push('spawn:' + why); }, _lmPendLogin(p: string) { log.push('pend:' + p); win.MultiPending = this; }
        }) as unknown as { getTheOppositeSocialToken(): void };
        unit.getTheOppositeSocialToken();
        return log.join() + (win.MultiPending ? ' pending' : '');
    };
    const loading = run(false), absent = run(null), ok = run(true);
    check('#136 DEP-05 a unit\'s Google login: not ready or no ready check: guest at once with no login wait or click; ready: the login wait and one click',
        loading === 'spawn:hello' && absent === 'spawn:hello' && ok === 'pend:google,click pending', [loading, absent, ok].join(' | '));
})();

/* Saved multibox accounts (spect/mb-login.js, the real file): while a forced refresh of the main Google login
 * runs (reason 11, 14, 15: master.accessToken null, master._lmTokenDropped the dropped token), a unit's hello
 * does not pick the main player's own saved account (its token logs P1 out: "Login elsewhere"); a free one it does */
(() => {
    const src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8');
    const far = Math.floor(Date.now() / 1000) + 3600;
    const tok = (sub: string): string => 'jwt.' + sub;
    const stored = [
        { id: 'g:main', provider: 'google', name: 'Main', email: 'main@example.com', token: tok('main'), exp: far * 1000, used: 2 },
        { id: 'g:free', provider: 'google', name: 'Free', email: 'free@example.com', token: tok('free'), exp: far * 1000, used: 1 }
    ];
    const pick = (accounts: typeof stored, master: Record<string, unknown>): string => {
        const store: Record<string, string> = { lmMbAccounts: JSON.stringify(accounts) };
        const ctx: Record<string, unknown> = {
            master, console, JSON, Date, Math, Array, Number, isFinite, setInterval() { return 0; }, setTimeout() { return 0; }, clearTimeout() { }, addEventListener() { },
            localStorage: { getItem: (k: string) => store[k] || null, setItem(k: string, v: string) { store[k] = v; }, removeItem(k: string) { delete store[k]; } },
            document: { getElementById: () => null, addEventListener() { } },
            _lmDecodeJwtPayload: (t: unknown) => (typeof t === 'string' && t.indexOf('jwt.') === 0 ? { sub: t.slice(4), exp: far } : null)
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(src, ctx);
        const a = (ctx.lmMbAccPick as (u: object) => { id: string } | null)({ integrity: true, connectionGeneration: 1 });
        return a ? a.id : 'none';
    };
    const refreshing = pick(stored, { context: 'google', accessToken: null, _lmTokenDropped: tok('main') });
    const onlyMain = pick([stored[0]], { context: 'google', accessToken: null, _lmTokenDropped: tok('main') });
    const loggedIn = pick([stored[0]], { context: 'google', accessToken: tok('main') });
    const loggedOut = pick([stored[0]], { context: '', accessToken: null, _lmTokenDropped: null });
    check('Saved multibox accounts: during a forced refresh of the main Google login the main account goes to no unit (a free one does); logged out it is free',
        refreshing === 'g:free' && onlyMain === 'none' && loggedIn === 'none' && loggedOut === 'g:main', JSON.stringify({ refreshing, onlyMain, loggedIn, loggedOut }));
})();

/* mbgis: a saved Google account past its 1 h token on agar.io's own page (gapi.auth2, no _lmGisRefresh: the
 * silent refresh is GIS's, our sites only). The real spect/mb-login.js and spect/unit-spawn.js (the login
 * wait). It was skipped (lmMbAccCanRefresh) and the unit went to the old flow, whose Google click without a
 * user gesture the browser blocks: a guest. Now the hello waits for its login (_lmPendLogin, 60 s) with a
 * notice whose click opens Google's popup for this unit; its answer logs the unit in with that account (P1,
 * on Facebook, untouched), no click in 60 s: a guest, offered again only after 10 min. Never while P1 plays
 * with Google (gapi keeps one user); on our sites the silent refresh runs as before. Fails on the old code. */
(() => {
    const rd = (f: string): string => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect', f), 'utf8');
    const mbSrc = rd('mb-login.js'), spawnSrc = rd('unit-spawn.js');
    const nowS = Math.floor(Date.now() / 1000);
    const scene = (o: { p1: 'facebook' | 'google'; gis?: boolean }) => {
        const log: string[] = [];
        const toasts: Array<{ msg: string; onclick?: () => void }> = [];
        const timers = new Map<number, { fn: () => void; ms: number }>();
        let tid = 0;
        const master: Record<string, unknown> = o.p1 === 'google'
            ? { context: 'google', accessToken: 'jwt.p1', accessTokenGPlus: null, accessTokenFB: null }
            : { context: 'facebook', accessToken: 'fb-p1', _lmFbUserId: '7', accessTokenGPlus: null, accessTokenFB: null };
        const store: Record<string, string> = { lmMbAccounts: JSON.stringify([
            { id: 'g:unit', provider: 'google', name: 'Unit', email: 'unit@example.com', token: 'jwt.unit', exp: (nowS - 60) * 1000, used: 5 }]) };
        const ctx: Record<string, unknown> = {
            master, console: { log() { }, warn() { }, error() { } }, JSON, Date, Math, Array, Number, Object, isFinite,
            setInterval() { return 0; }, addEventListener() { },
            setTimeout(fn: () => void, ms: number) { timers.set(++tid, { fn, ms }); return tid; }, clearTimeout(id: number) { timers.delete(id); },
            localStorage: { getItem: (k: string) => store[k] || null, setItem(k: string, v: string) { store[k] = v; }, removeItem(k: string) { delete store[k]; } },
            document: { getElementById: (id: string) => (id === 'gplusLogin' ? { click() { log.push('click'); } } : null), addEventListener() { } },
            toastr: { warning(msg: string, _t?: string, opts?: { onclick?: () => void }) { toasts.push(opts && opts.onclick ? { msg, onclick: opts.onclick } : { msg }); }, info(msg: string) { toasts.push({ msg }); } },
            lmT: (k: string, a?: string[]) => k + (a ? ':' + a.join('|') : ''), _lmG1e: (s: unknown) => String(s),
            _lmGoogleLoginReady: () => true, MultiPending: null,
            _lmDecodeJwtPayload: (t: unknown) => (typeof t === 'string' && t.indexOf('jwt.') === 0 ? { sub: t.slice(4), exp: nowS + 3600, email: t.slice(4) + '@example.com' } : null),
            Spect: function Spect() { },
            _lmMergeDescriptors: (obj: object, d: object) => Object.defineProperties(obj, Object.getOwnPropertyDescriptors(d))
        };
        if (o.gis) ctx._lmGisRefresh = (cb: (t: string | null) => void) => { log.push('gis'); cb(null); };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(spawnSrc + '\n' + mbSrc, ctx);
        const unit = Object.assign(Object.create((ctx.Spect as { prototype: object }).prototype) as Record<string, unknown>, {
            integrity: true, connectionGeneration: 1, slotEpoch: 1, slotId: 2, number: 2, closedByUser: false, accessTokenSent: false, _lmSpawnGen: 0,
            _lmSpawn(k: string) { log.push('spawn:' + k); return true; }, _lmUnitSync() { },
            /* as sendAccessToken: a sent token marks the socket (accessTokenSent) */
            sendGplusToken(this: { accessTokenSent: boolean }, t: string) { log.push('gtoken:' + t); this.accessTokenSent = true; },
            sendFbToken(this: { accessTokenSent: boolean }, t: string) { log.push('fbtoken:' + t); this.accessTokenSent = true; },
            getTheOppositeSocialToken() { log.push('old flow'); }
        });
        const fn = <T>(n: string) => ctx[n] as T;
        /* the hello (spect.js case 242: lmMbAccReady, then getTheOppositeSocialToken -> lmMbAccLogin) */
        const hello = (): string => { const r = fn<(u: unknown) => boolean>('lmMbAccReady')(unit); return r + '/' + fn<(u: unknown) => boolean>('lmMbAccLogin')(unit); };
        /* the 60 s login wait's timer */
        const expire = (): void => { for (const [id, t] of [...timers]) if (t.ms === 60000) { timers.delete(id); t.fn(); } };
        return { ctx, unit, log, toasts, timers, master, hello, expire, fn };
    };

    /* P1 on Facebook: the wait and the notice; its click opens the popup; the popup's answer logs P2 in */
    const a = scene({ p1: 'facebook' });
    const helloA = a.hello();
    const offer = a.toasts.filter((t) => !!t.onclick);
    const waiting = a.ctx.MultiPending === a.unit && a.log.length === 0 && offer.length === 1 && offer[0].msg.indexOf('game2.mbAcc.reloginClick:P2|Unit') >= 0 &&
        [...a.timers.values()].some((t) => t.ms === 60000);
    const waitsAuto = !!(a.unit._lmLoginWaits as () => boolean).call(a.unit);
    if (offer[0] && offer[0].onclick) offer[0].onclick();
    /* master-oauth.js (gapi transform, the multibox branch): the request of that click, the token saved, then lmMbLoginDone */
    const req = a.fn<(p: string) => unknown>('lmMbLoginReq')('google');
    a.master.accessTokenGPlus = 'jwt.unit';
    a.fn<(p: string, t: string) => unknown>('lmMbAccSave')('google', 'jwt.unit');
    const done = a.fn<(r: unknown) => boolean>('lmMbLoginDone')(req);
    check('mbgis agar.io (no silent Google refresh), P1 on Facebook: an expired saved Google account waits for the login (60 s) with a notice, nothing sent or clicked before the player\'s click',
        helloA === 'true/true' && waiting && waitsAuto, JSON.stringify({ helloA, log: a.log, toasts: a.toasts.map((t) => t.msg), timers: [...a.timers.values()].map((t) => t.ms) }));
    check('    ... the notice\'s click opens Google\'s popup for P2, its answer logs P2 in with that account; P1\'s login untouched, no guest spawn, the wait\'s timer gone',
        done && a.log.join() === 'click,gtoken:jwt.unit' && a.ctx.MultiPending === null && a.master.context === 'facebook' && a.master.accessToken === 'fb-p1' &&
        ![...a.timers.values()].some((t) => t.ms === 60000), JSON.stringify({ done, log: a.log, mp: a.ctx.MultiPending === null, master: a.master }));

    /* no click: after 60 s the wait ends without a spawn (owner report 2026-12-08: P2 spawned by itself as a
     * guest); P2, which never lived, waits for the player (_lmHoldGuest) with a notice saying so; the next hello
     * within 10 min is not held again (the old flow). Fails on the old code (spawn:hello at the 60 s). */
    const b = scene({ p1: 'facebook' });
    b.hello();
    b.expire();
    const held = b.log.join() === '' && b.ctx.MultiPending === null && b.unit._lmHoldGuest === true &&
        b.toasts.some((t) => t.msg.indexOf('game2.mbAcc.loginHold:P2') >= 0);
    b.unit.connectionGeneration = 2;
    const again = b.hello();
    check('    ... no click: when the 60 s wait ends P2 (never lived) spawns nothing and waits for the player, a notice says so; its next hello within 10 min is not held again (the old flow)',
        held && again === 'false/false' && b.toasts.filter((t) => !!t.onclick).length === 1, JSON.stringify({ log: b.log, again, hold: b.unit._lmHoldGuest, toasts: b.toasts.map((t) => t.msg) }));
    /* chosen during the wait (the roster chip: respawn's _lmRespAuth of this slot) or Background auto-respawn on:
     * the guest spawn at the end of the wait is the player's, as before */
    const bc = scene({ p1: 'facebook' });
    bc.hello();
    bc.unit._lmRespAuth = { origin: 'selection', slotEpoch: 1, connectionGeneration: 1, life: 0 };
    bc.expire();
    const bGlobalOff = scene({ p1: 'facebook' });
    bGlobalOff.ctx.defaultmapsettings = { autoResp: false, mbAutoRespawn: true };
    bGlobalOff.hello();
    bGlobalOff.expire();
    const ba = scene({ p1: 'facebook' });
    ba.ctx.defaultmapsettings = { autoResp: true, mbAutoRespawn: true };
    ba.hello();
    ba.expire();
    check('    ... chosen during the wait, or effective auto-respawn on (autoResp+mbAutoRespawn): the guest spawn goes at the end of the wait (global off holds)',
        bc.log.join() === 'spawn:hello' && !bc.unit._lmHoldGuest &&
        ba.log.join() === 'spawn:hello' && !ba.unit._lmHoldGuest &&
        bGlobalOff.log.join() === '' && bGlobalOff.unit._lmHoldGuest === true,
        JSON.stringify({ chosen: bc.log, auto: ba.log, globalOff: bGlobalOff.log }));

    /* the old flow (no saved account): its popup opened from the hello, a socket message, which the browser
     * blocks without a click or key just now (gapi.auth2: popup_blocked_by_browser; FB.login: often no answer,
     * the 60 s wait and the "taking a long time to start" notice, then a guest). Without user activation
     * (navigator.userActivation.isActive false) the unit waits with a notice whose click opens the popup for it
     * (Google: the button inside the click; Facebook: master.facebookLogin('multibox')); with activation (or
     * a browser without the API) the popup opens at once as before. Fails on the old code (no lmMbLoginAskClick). */
    const oldFlow = (provider: 'google' | 'facebook', active: boolean | null) => {
        const s = scene({ p1: provider === 'google' ? 'facebook' : 'google' });
        if (active !== null) s.ctx.navigator = { userActivation: { isActive: active } };
        s.ctx.FB = { login() { } };
        s.ctx.facebookRelogin = () => { };
        s.master.facebookLogin = (w: string) => { s.log.push('fb:' + w); };
        const ask = s.fn<((u: unknown, p: string) => boolean) | undefined>('lmMbLoginAskClick');
        const asked = typeof ask === 'function' ? ask(s.unit, provider) : 'missing';
        const notice = s.toasts.filter((t) => !!t.onclick);
        const before = s.log.join();
        const waits = s.ctx.MultiPending === s.unit && [...s.timers.values()].some((t) => t.ms === 60000);
        if (notice[0] && notice[0].onclick) notice[0].onclick();
        return { asked, notice: notice.map((t) => t.msg), before, waits, after: s.log.join(), s };
    };
    const g = oldFlow('google', false), f = oldFlow('facebook', false), live = oldFlow('google', true), noApi = oldFlow('facebook', null);
    check('mbclick old flow without user activation: P2 waits for its login (60 s) with a notice, nothing opened before the click; the click opens Google\'s button / Facebook\'s login for P2',
        g.asked === true && g.waits && g.before === '' && g.notice.length === 1 && g.notice[0].indexOf('game2.mbAcc.loginClick:P2|Google') >= 0 && g.after === 'click' &&
        f.asked === true && f.waits && f.before === '' && f.notice[0].indexOf('game2.mbAcc.loginClick:P2|Facebook') >= 0 && f.after === 'fb:multibox',
        JSON.stringify({ g: [g.asked, g.waits, g.before, g.notice, g.after], f: [f.asked, f.waits, f.before, f.notice, f.after] }));
    /* the popup's answer goes to P2 through the old flow (lmMbLoginDone -> MultiTokenReady), not the saved-account path */
    const gReq = g.s.fn<(p: string) => unknown>('lmMbLoginReq')('google');
    const ownsG = !!gReq && (gReq as { unit?: unknown }).unit === g.s.unit && g.s.unit._lmAccClick !== (gReq as { id?: number }).id;
    check('    ... with user activation (a click or key just now) or a browser without navigator.userActivation: no notice, the popup opens at once as before; the click\'s request is P2\'s (old flow answer)',
        live.asked === false && live.notice.length === 0 && live.s.ctx.MultiPending === null && noApi.asked === false && noApi.notice.length === 0 && ownsG,
        JSON.stringify({ live: [live.asked, live.notice], noApi: [noApi.asked, noApi.notice], ownsG }));

    /* P1 on Google: gapi.auth2's one user is P1's, so no unit popup; our sites: the silent refresh, no click */
    const c = scene({ p1: 'google' });
    const helloC = c.hello();
    const d = scene({ p1: 'facebook', gis: true });
    const helloD = d.hello();
    check('    ... P1 on Google: no wait, notice or popup for the unit (the old flow); with GIS (our sites): the silent refresh instead of a click',
        helloC === 'false/false' && c.ctx.MultiPending === null && c.toasts.length === 0 && c.log.length === 0 &&
        helloD === 'true/true' && d.log[0] === 'gis' && !d.toasts.some((t) => !!t.onclick),
        JSON.stringify({ helloC, c: c.log, helloD, d: d.log, dt: d.toasts.map((t) => t.msg) }));

    /* bhmbiso (LM-R01): P2 waits for the click that signs its saved Google account in again (no tokenSlot
     * taken); another unit's hello (P3 reconnecting, or added meanwhile) runs the old flow (the real spect.js
     * getTheOppositeSocialToken). Its own login wait (_lmPendLogin) ended P2's at once and P2 spawned as a guest
     * by itself, its notice dead. Now P3 plays as guest (one popup at a time) and P2 keeps its wait and notice.
     * Fails on the old code (spawn:hello of P2, P3's click) */
    const e = scene({ p1: 'facebook' });
    e.hello();
    const spSyms = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect.js'), 'utf8').replace(/\r\n/g, '\n'), 'spect.js');
    const realGet = vm.runInContext('({' + spSyms.symbol('Spect/getTheOppositeSocialToken') + '})', e.ctx) as { getTheOppositeSocialToken(): void };
    const p3 = Object.assign(Object.create((e.ctx.Spect as { prototype: object }).prototype) as Record<string, unknown>, {
        integrity: true, connectionGeneration: 4, slotEpoch: 2, slotId: 3, number: 3, closedByUser: false, accessTokenSent: false, _lmSpawnGen: 0, _lmServerType: 'official',
        _lmSpawn(k: string) { e.log.push('p3 spawn:' + k); return true; }, _lmUnitSync() { },
        getTheOppositeSocialToken: realGet.getTheOppositeSocialToken
    });
    (p3.getTheOppositeSocialToken as () => void).call(p3);
    const p2Offer = e.toasts.filter((t) => !!t.onclick);
    check('bhmbiso (LM-R01): P2 waiting for its saved account\'s sign-in click keeps its wait when P3\'s hello runs the old flow: P3 plays as guest, P2 is not spawned as a guest and its notice still signs it in',
        e.ctx.MultiPending === e.unit && e.log.join() === 'p3 spawn:hello' && p2Offer.length === 1 && [...e.timers.values()].some((t) => t.ms === 60000),
        JSON.stringify({ log: e.log, p2Waits: e.ctx.MultiPending === e.unit }));
})();

/* mbacc: the saved multibox accounts in Settings > MultiBox (owner request 2026-12-09: "saved when someone
 * uses them, delete from there"). The real spect/mb-login.js and master-oauth.js. Every multibox login path of
 * master-oauth.js (Facebook, Google GIS, Google gapi) saves its account before the unit takes the token; a
 * second login of the same account updates its one entry; the list shows who plays with it or used it last
 * and an expired one, never a token; its remove button drops it, no unit picks it again and the old flow's
 * cached token of that account goes too (fails on the old code: the cached token stayed and a later unit's
 * hello sent it, logging out the unit that still played with it; no "last used by"). */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const oauth = rd('LMexpress/engine/master/master-oauth.js');
    const done = oauth.split('window.lmMbLoginDone(');
    const paths = done.slice(0, -1).map((before) => {
        const tail = before.slice(-700), save = tail.lastIndexOf('window.lmMbAccSave("');
        return save < 0 ? 'none' : tail.slice(save + 20, tail.indexOf('"', save + 20));
    });
    check('mbacc every multibox login path of master-oauth.js (Facebook, Google GIS, Google gapi) saves its account before the unit takes the token',
        paths.length === 3 && paths.filter((p) => p === 'google').length === 2 && paths.filter((p) => p === 'facebook').length === 1, JSON.stringify(paths));

    const mbSrc = rd('LMexpress/engine/spect/mb-login.js');
    const nowS = Math.floor(Date.now() / 1000);
    const store: Record<string, string> = { lmMbAccounts: JSON.stringify([
        { id: 'g:old', provider: 'google', name: 'Old', email: '', token: 'jwt.old.a', exp: (nowS - 60) * 1000, used: 1, by: 'P3' }]) };
    const boot = () => {
        const doc = fakedom.makeDoc();
        const box = doc.createElement('div');
        box.id = 'lm-mb-accounts';
        doc.body.appendChild(box);
        /* the fake DOM finds '#id' only: the box's one class lookup */
        type El = ReturnType<typeof fakedom.makeEl>;
        const byClass = (el: El, cls: string): El | null => {
            for (const c of el.children) if ('tagName' in c) { if (c.className === cls) return c; const r = byClass(c, cls); if (r) return r; }
            return null;
        };
        box.querySelector = ((sel: string) => byClass(box, sel.replace(/^\./, ''))) as typeof box.querySelector;
        const master: Record<string, unknown> = { context: 'facebook', accessToken: 'fb-p1', _lmFbUserId: '7', accessTokenGPlus: null, accessTokenFB: null };
        const ctx: Record<string, unknown> = {
            master, console: { log() { }, warn() { }, error() { } }, JSON, Date, Math, Array, Number, Object, isFinite,
            setInterval() { return 0; }, setTimeout() { return 0; }, clearTimeout() { }, addEventListener() { },
            localStorage: { getItem: (k: string) => store[k] || null, setItem(k: string, v: string) { store[k] = v; }, removeItem(k: string) { delete store[k]; } },
            document: doc, lmT: (k: string, a?: string[]) => k + (a ? ':' + a.join('|') : ''), _lmG1e: (s: unknown) => String(s),
            _lmDecodeJwtPayload: (t: unknown) => (typeof t === 'string' && t.indexOf('jwt.') === 0 ? { sub: t.split('.')[1], exp: nowS + 3600, name: t.split('.')[1].toUpperCase() } : null)
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(mbSrc, ctx);
        const fn = <T>(n: string) => ctx[n] as T;
        /* every text, title and attribute value of the list */
        const texts = (el: El = box): string[] => [el.textContent, el.title, ...Object.values(el.attrs)].concat(...el.children.map((c) => ('tagName' in c ? texts(c) : [c.textContent])));
        const rows = (): string[][] => { const l = byClass(box, 'lm-mb-acc-list'); return l ? l.children.map((r) => ('tagName' in r ? texts(r) : [])) : []; };
        return { ctx, master, box, fn, texts, rows };
    };
    const unit = (n: number) => {
        const log: string[] = [];
        return { log, u: { integrity: true, connectionGeneration: 1, slotId: n, number: n, closedByUser: false, accessTokenSent: false,
            sendGplusToken(this: { accessTokenSent: boolean }, t: string) { log.push('g:' + t); this.accessTokenSent = true; },
            sendFbToken(this: { accessTokenSent: boolean }, t: string) { log.push('fb:' + t); this.accessTokenSent = true; },
            getTheOppositeSocialToken() { log.push('old flow'); } } };
    };
    const s = boot();
    const save = s.fn<(p: string, t: string, id?: string, e?: number) => { id: string } | null>('lmMbAccSave');
    const list = (): Array<{ id: string; token: string; by: string; used: number }> => JSON.parse(store.lmMbAccounts || '[]');
    /* P2 (P1 on Facebook) logs in with Google's popup (master-oauth.js: the token kept in master, saved, then the unit's MultiTokenReady) */
    const p2 = unit(2);
    s.master.accessTokenGPlus = 'jwt.u2.a';
    save('google', 'jwt.u2.a');
    s.fn<(u: unknown) => void>('MultiTokenReady')(p2.u);
    /* the same account again with a new token; a Facebook account twice (its user id) */
    save('google', 'jwt.u2.b');
    s.master.accessTokenGPlus = 'jwt.u2.b';
    save('facebook', 'fbtok.1', '99', 3600);
    save('facebook', 'fbtok.2', '99', 7200);
    const l1 = list(), g2 = l1.filter((a) => a.id === 'g:u2'), f99 = l1.filter((a) => a.id === 'f:99');
    check('mbacc a unit\'s login saves its account (who used it); a second login of the same account updates its one entry (Google sub, Facebook user id)',
        p2.log.join() === 'g:jwt.u2.a' && l1.length === 3 && g2.length === 1 && g2[0].token === 'jwt.u2.b' && g2[0].by === 'P2' &&
        f99.length === 1 && f99[0].token === 'fbtok.2', JSON.stringify({ log: p2.log, l1: l1.map((a) => [a.id, a.by]) }));

    const r1 = s.rows(), all = s.texts().join(' ');
    const rowOf = (rs: string[][], name: string) => rs.find((r) => r.indexOf(name) >= 0) || [];
    const oldRow = rowOf(r1, 'Old'), u2Row = rowOf(r1, 'U2');
    check('mbacc the Settings list shows every saved account: the expired one (kept, "expired", last used by P3), the one P2 plays with; no token in the DOM',
        r1.length === 3 && oldRow.indexOf('game2.mbAcc.expired · game2.mbAcc.lastBy:P3') >= 0 && u2Row.indexOf('game2.mbAcc.inUse:P2') >= 0 &&
        !/jwt\.|fbtok/.test(all) && list().find((a) => a.id === 'g:old')!.token === '', JSON.stringify(r1));

    /* remove: the free Facebook one (P4 would pick it) and the Google one P2 still plays with */
    const p4 = unit(4);
    const pick = s.fn<(u: unknown) => { id: string } | null>('lmMbAccPick');
    const before = pick(p4.u);
    const rm = s.fn<(id: string) => void>('lmMbAccRemove');
    rm('f:99');
    rm('g:u2');
    const after = pick(p4.u), l2 = list();
    check('mbacc the remove button drops the account: gone from the list and the store, no unit picks it again, the old flow\'s cached token of it goes too; P2 plays on',
        !!before && before.id === 'f:99' && after === null && l2.length === 1 && l2[0].id === 'g:old' && s.rows().length === 1 &&
        s.master.accessTokenGPlus === null && p2.log.join() === 'g:jwt.u2.a',
        JSON.stringify({ before, after, l2: l2.map((a) => a.id), cached: s.master.accessTokenGPlus, p2: p2.log }));
})();

/* #146 LM-ACC-01..03: the saved multibox accounts' send result, token revision and unit wait (the real
 * spect/mb-login.js with fake timers and a held One Tap). Each fails on the old code. */
(() => {
    const mbSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect', 'mb-login.js'), 'utf8');
    const nowS = Math.floor(Date.now() / 1000);
    type Acc = { id: string; token: string; exp: number; unit?: unknown; by: string };
    const boot = (accounts: Array<{ sub: string; exp: number }>) => {
        let clock = 0;
        const timers: Array<{ at: number; fn: () => void; id: number }> = [];
        let tid = 0;
        const held: Array<{ email: string; cb: (t: string | null) => void }> = [];
        const store: Record<string, string> = { lmMbAccounts: JSON.stringify(accounts.map((a) => ({
            id: 'g:' + a.sub, provider: 'google', name: a.sub, email: a.sub + '@example.com', token: 'jwt.' + a.sub + '.' + a.exp, exp: a.exp * 1000, used: 1 }))) };
        const ctx: Record<string, unknown> = {
            master: { context: 'facebook', accessToken: 'fb-p1', _lmFbUserId: '7', accessTokenGPlus: null, accessTokenFB: null },
            console: { log() { }, warn() { }, error() { } }, JSON, Date, Math, Array, Number, Object, isFinite,
            setInterval() { return 0; }, addEventListener() { },
            setTimeout(fn: () => void, ms: number) { timers.push({ at: clock + ms, fn, id: ++tid }); return tid; },
            clearTimeout(id: number) { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
            localStorage: { getItem: (k: string) => store[k] || null, setItem(k: string, v: string) { store[k] = v; }, removeItem(k: string) { delete store[k]; } },
            document: { getElementById: () => null, addEventListener() { } },
            toastr: { warning() { }, info() { } }, lmT: (k: string) => k, _lmG1e: (s: unknown) => String(s),
            _lmDecodeJwtPayload: (t: unknown) => {
                const p = typeof t === 'string' ? t.split('.') : [];
                return p[0] === 'jwt' ? { sub: p[1], exp: Number(p[2]), email: p[1] + '@example.com' } : null;
            },
            _lmGisRefresh: (cb: (t: string | null) => void, email: string) => { held.push({ email, cb }); }
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        vm.runInContext(mbSrc, ctx);
        const advance = (ms: number) => {
            const end = clock + ms;
            for (; ;) {
                timers.sort((a, b) => a.at - b.at || a.id - b.id);
                const t = timers[0];
                if (!t || t.at > end) break;
                timers.shift();
                clock = t.at;
                t.fn();
            }
            clock = end;
        };
        const fn = <T>(n: string) => ctx[n] as T;
        const acc = (sub: string) => fn<(id: string) => Acc | null>('lmMbAccById')('g:' + sub)!;
        return { ctx, fn, acc, held, advance, now: () => clock };
    };
    const unit = (n: number, accepts: boolean) => {
        const log: string[] = [];
        const u = { integrity: true, connectionGeneration: 1, slotId: n, number: n, closedByUser: false, accessTokenSent: false, _lmSpawnGen: 0,
            sendGplusToken(t: string) { log.push('g:' + t); if (accepts) u.accessTokenSent = true; },
            sendFbToken(t: string) { log.push('fb:' + t); if (accepts) u.accessTokenSent = true; },
            getTheOppositeSocialToken() { log.push('old flow'); }, _lmSpawn(k: string) { log.push('spawn:' + k); } };
        return { u, log };
    };
    const far = nowS + 3600;

    /* LM-ACC-01: the send refused (socket closed, no cipher): not reported as logged in, the account free
     * for another unit, no "used by P2" (before: true, kept as P2's, P3 could not take it) */
    {
        const b = boot([{ sub: 'a', exp: far }]);
        const p2 = unit(2, false), p3 = unit(3, true);
        const login = b.fn<(u: unknown) => boolean>('lmMbAccLogin');
        const r2 = login(p2.u);
        const a = b.acc('a');
        const p3pick = b.fn<(u: unknown) => { id: string } | null>('lmMbAccPick')(p3.u);
        const r3 = login(p3.u);
        check('#146 LM-ACC-01: a saved account\'s token refused on P2\'s socket: not logged in (the old flow runs), the account free, P3 logs in with it',
            r2 === false && p2.log.join() === 'g:jwt.a.' + far && !!p3pick && p3pick.id === 'g:a' && r3 === true && a.unit === p3.u && a.by === 'P3',
            JSON.stringify({ r2, p2: p2.log, pick: p3pick && p3pick.id, r3, by: a.by }));
    }

    /* LM-ACC-02: a silent refresh started before a newer login of the account answers with its older token:
     * the newer one stays (before: the old token and its earlier expiry were saved over it and sent) */
    {
        const b = boot([{ sub: 'b', exp: nowS - 60 }]);
        const p4 = unit(4, true);
        const started = b.fn<(u: unknown) => boolean>('lmMbAccLogin')(p4.u);
        b.fn<(p: string, t: string) => unknown>('lmMbAccSave')('google', 'jwt.b.' + (far + 600));
        const one = b.held.length;
        if (b.held[0]) b.held[0].cb('jwt.b.' + far);
        const a = b.acc('b');
        check('#146 LM-ACC-02: a refresh that answers after a newer login of the same account keeps the newer token and expiry; the unit logs in with it',
            started === true && one === 1 && a.token === 'jwt.b.' + (far + 600) && a.exp === (far + 600) * 1000 && p4.log.join() === 'g:jwt.b.' + (far + 600),
            JSON.stringify({ started, one, token: a.token, p4: p4.log }));
    }

    /* LM-ACC-03: a unit's login behind two background refreshes (One Tap never answers): its refresh goes
     * next and its wait ends 20 s after its request (before: FIFO, 60 s) */
    {
        const b = boot([{ sub: 'c1', exp: nowS - 60 }, { sub: 'c2', exp: nowS - 60 }, { sub: 'c3', exp: nowS - 60 }]);
        const refresh = b.fn<(a: unknown, cb: (ok: boolean) => void) => void>('lmMbAccRefresh');
        refresh(b.acc('c1'), () => { });
        refresh(b.acc('c2'), () => { });
        const p5 = unit(5, true);
        b.acc('c3').unit = p5.u;
        const started = b.fn<(u: unknown) => boolean>('lmMbAccLogin')(p5.u);
        b.advance(20000);
        const at20 = p5.log.join(), order = b.held.map((h) => h.email.split('@')[0]).join();
        check('#146 LM-ACC-03: a unit\'s saved-account refresh goes before the queued background ones and its wait ends 20 s after its request (the old flow then)',
            started === true && at20 === 'old flow' && order === 'c1,c3', JSON.stringify({ started, at20, order, now: b.now() }));
    }
})();

/* 115 P13 B007: a multibox unit's held camera box (mb-camera-hud.js lmMbCameraCollect / lmMbCameraHeld,
 * the real code) holds only within the main session (legendmod._connectSeq) and slot occupancy
 * (slotEpoch) it was taken in, a closed or removed unit takes none, the unit's closeConnection
 * (unit-socket.js) and the main connection-level flushCellsData (world-session.js) drop it */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const cam = sourceAst.symbols(rd('LMexpress/engine/core/multibox/mb-camera-hud.js'), 'mb-camera-hud.js');
    interface Box { x: number; y: number; size: number; minX: number; maxX: number; minY: number; maxY: number; mainSeq?: number; slotEpoch?: number; stall?: boolean }
    interface Cell { x: number; y: number; size: number }
    interface Unit {
        number: number; player: boolean; slotEpoch: number; playerCellIDs: number[]; playerX: number; playerY: number; playerSize: number;
        cells: Cell[]; mapOffsetFixed?: boolean; closedByUser?: boolean; _lmRemoved?: boolean; _lmCamLast?: Box | undefined; getOwnPlayerCells(): Cell[];
    }
    interface Frame { boxes: Box[]; who: unknown[]; n: number; units: number; mainSize: number; now: number }
    interface CamLM { _connectSeq: number; mapMinX: number; mapMaxX: number; mapMinY: number; mapMaxY: number; translateX(x: number): number; translateY(y: number): number }
    interface CamApi { collect(p: Unit, slot: number, f: Frame): void; held(p: Unit, LM: CamLM): Box | null; holdFlip(p: Unit, x: boolean, y: boolean, LM: CamLM): void }
    /* asymmetric bounds: translateX(x) = mapMaxX - (x - mapMinX) (world-cell-updates.js) */
    const LM: CamLM = {
        _connectSeq: 3, mapMinX: -1000, mapMaxX: 600, mapMinY: -900, mapMaxY: 500,
        translateX(x: number) { return this.mapMaxX - (x - this.mapMinX); }, translateY(y: number) { return this.mapMaxY - (y - this.mapMinY); }
    };
    const win = { legendmod: LM, multiboxPlayerEnabled: 2 };
    const api = (new Function('window', ['lmMbBoxCells', 'lmMbCameraBox', 'lmMbCameraCollect', 'lmMbCameraHeld', 'lmMbCameraHoldFlip'].map((n) => cam.symbol(n)).join('\n') +
        '\nreturn { collect: lmMbCameraCollect, held: lmMbCameraHeld, holdFlip: lmMbCameraHoldFlip };') as (w: unknown) => CamApi)(win);
    const frame = (): Frame => ({ boxes: [], who: [], n: 0, units: 0, mainSize: 0, now: 0 });
    const mkUnit = (): Unit => {
        const u: Unit = {
            number: 2, player: true, slotEpoch: 5, playerCellIDs: [1, 2], playerX: 100, playerY: 50, playerSize: 40, mapOffsetFixed: true,
            cells: [{ x: 100, y: 50, size: 20 }, { x: 140, y: 60, size: 30 }], getOwnPlayerCells() { return this.cells; }
        };
        return u;
    };
    const place = (u: Unit, x: number, y: number): void => { u.playerCellIDs = [1]; u.playerX = x; u.playerY = y; u.cells = [{ x, y, size: 50 }]; };
    const unplace = (u: Unit): void => { u.playerCellIDs = []; };
    const u = mkUnit();
    let f = frame();
    api.collect(u, 2, f);
    const h0 = u._lmCamLast;
    check('115 P13 B007 capture: the held box is stamped with the main session and slot epoch it was taken in',
        !!h0 && h0.mainSeq === 3 && h0.slotEpoch === 5 && h0.x === 100 && h0.minX === 80 && h0.maxX === 170 && h0.minY === 30 && h0.maxY === 90, JSON.stringify(h0));
    unplace(u); f = frame(); api.collect(u, 2, f);
    check('115 P13 B007 the focused unit without a place keeps its held box (stall)',
        f.n === 1 && f.boxes[0].x === 100 && f.boxes[0].minX === 80 && f.boxes[0].stall === true, JSON.stringify(f.boxes[0]));
    LM._connectSeq = 4; f = frame(); api.collect(u, 2, f);
    const staleSeq = f.n === 0 && api.held(u, LM) === null;
    LM._connectSeq = 3; u.slotEpoch = 6; f = frame(); api.collect(u, 2, f);
    const staleEpoch = f.n === 0 && api.held(u, LM) === null;
    check('115 P13 B007 a held box of another main session or slot occupancy is ignored (the focus falls back to the old rule)', staleSeq && staleEpoch, staleSeq + '/' + staleEpoch);
    LM._connectSeq = 4; place(u, -300, 200); f = frame(); api.collect(u, 2, f);
    const h1 = u._lmCamLast;
    check('115 P13 B007 a placed unit takes its box again, restamped, into the same object (no allocation)',
        h1 === h0 && !!h1 && h1.mainSeq === 4 && h1.slotEpoch === 6 && h1.x === -300 && h1.minX === -350, JSON.stringify(h1));
    u.closedByUser = true; place(u, 9, 9); f = frame(); api.collect(u, 2, f);
    const closedKept = !!u._lmCamLast && u._lmCamLast.x === -300;
    u.closedByUser = false; u._lmRemoved = true; f = frame(); api.collect(u, 2, f);
    const removedKept = !!u._lmCamLast && u._lmCamLast.x === -300;
    const v = mkUnit(); v.closedByUser = true; api.collect(v, 3, frame());
    check('115 P13 B007 a closed or removed unit does not take its box again (none is made for it)', closedKept && removedKept && v._lmCamLast === undefined, closedKept + '/' + removedKept + '/' + JSON.stringify(v._lmCamLast));

    /* Rotate Map (app-ppv7.js _retranslateAllOnFlip, the real code; lmMbCameraHoldFlip): the held box follows the map
     * for all 16 old / new orientations (an axis changes when old XOR new flips it), placed or not; an unplaced unit's
     * raw playerX / playerY are not reflected */
    const VEC = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const app = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
    const emits: string[] = [];
    const flipWin: { legendmod: CamLM; spects: Unit[]; _lmHooks: { has(n: string): boolean; emit(n: string, d: { conn: CamLM; x: boolean; y: boolean }): void } } = {
        legendmod: LM, spects: [], _lmHooks: { has: (n: string) => n === 'mapFlip', emit: (n: string, d: { conn: CamLM; x: boolean; y: boolean }) => { emits.push(n + (d.conn === LM ? ':' : '?') + +d.x + +d.y); } }
    };
    const wantEmits: string[] = [];
    const flipper = (new Function('window', 'lmMbCameraHoldFlip', 'return ({' + app.symbol('_retranslateAllOnFlip') + '});') as
        (w: unknown, hf: CamApi['holdFlip']) => { _retranslateAllOnFlip(this: unknown, ox: number, oy: number, nm: number[]): void })(flipWin, api.holdFlip);
    const B0: Box = { x: -750, y: -650, size: 100, minX: -895, maxX: -645, minY: -780, maxY: -595, mainSeq: 4, slotEpoch: 6 };
    const same = (a: Box | undefined, b: Box): boolean => !!a && a.x === b.x && a.y === b.y && a.size === b.size && a.minX === b.minX && a.maxX === b.maxX && a.minY === b.minY && a.maxY === b.maxY;
    const pairBad: string[] = [];
    for (let o = 0; o < 4; o++) for (let n = 0; n < 4; n++) {
        const fx = VEC[o][0] !== VEC[n][0], fy = VEC[o][1] !== VEC[n][1];
        if (fx || fy) wantEmits.push('mapFlip:' + +fx + +fy);
        const want: Box = fx || fy ? {
            x: fx ? LM.translateX(B0.x) : B0.x, y: fy ? LM.translateY(B0.y) : B0.y, size: B0.size,
            minX: fx ? LM.translateX(B0.maxX) : B0.minX, maxX: fx ? LM.translateX(B0.minX) : B0.maxX,
            minY: fy ? LM.translateY(B0.maxY) : B0.minY, maxY: fy ? LM.translateY(B0.minY) : B0.maxY
        } : B0;
        const w = mkUnit(); w.mapOffsetFixed = false; w.playerX = 11; w.playerY = 22; w._lmCamLast = Object.assign({}, B0);
        const p2 = mkUnit(); p2._lmCamLast = Object.assign({}, B0);
        flipWin.spects = [w, p2];
        flipper._retranslateAllOnFlip.call({}, VEC[o][0], VEC[o][1], VEC[n]);
        const ok1 = same(w._lmCamLast, want) && same(p2._lmCamLast, want) && w.playerX === 11 && w.playerY === 22 &&
            p2.playerX === (fx ? LM.translateX(100) : 100) && p2.playerY === (fy ? LM.translateY(50) : 50);
        api.holdFlip(w, fx, fy, LM);
        if (!ok1 || !same(w._lmCamLast, B0)) pairBad.push(o + '>' + n + ':' + JSON.stringify(w._lmCamLast));
    }
    check('115 P13 B007 Rotate Map: the held box follows the map for all 16 old/new orientations (centre reflected, min/max swapped, size kept, round trip), an unplaced unit\'s playerX/Y kept',
        pairBad.length === 0, pairBad.slice(0, 3).join(' '));
    check('115 P13 B008 Rotate Map sends mapFlip once per changed orientation (12 of the 16 pairs, x / y = old XOR new), none for the 4 same pairs',
        emits.length === 12 && emits.join() === wantEmits.join(), emits.join());
    const r = mkUnit(); r.slotEpoch = 6; unplace(r); r._lmCamLast = Object.assign({}, B0);
    flipWin.spects = [r];
    flipper._retranslateAllOnFlip.call({}, 0, 0, VEC[1]);
    f = frame(); api.collect(r, 2, f);
    check('115 P13 B007 the focused reconnecting (unplaced) unit\'s frame follows the reflected box',
        f.n === 1 && f.boxes[0].x === 350 && f.boxes[0].y === -650 && f.boxes[0].minX === 245 && f.boxes[0].maxX === 495 && f.boxes[0].minY === -780 && f.boxes[0].maxY === -595 && f.boxes[0].size === 100,
        JSON.stringify(f.boxes[0]));

    /* the unit's closeConnection: the box goes first, also when a later step throws */
    const us = sourceAst.symbols(rd('LMexpress/engine/spect/unit-socket.js'), 'unit-socket.js');
    interface Held { number?: number; closedByUser?: boolean; _lmCamLast?: Box | undefined; flushCellsData?(): void; closeConnection?(): void }
    const box = (): Box => ({ x: 1, y: 1, size: 1, minX: 0, maxX: 2, minY: 0, maxY: 2, mainSeq: 3, slotEpoch: 5 });
    const noop = (): void => { };
    const closer: Held = Object.assign({
        _multiPendingTimer: null, socket: null, clearAsyncState() { throw new Error('clearAsyncState'); },
        flushCellsData: noop, _lmDropLooks: noop, resetConnectionState: noop, _lmUnitSync: noop, _lmTileSync: noop
    }, (new Function('window', 'lmSpectNextGen', 'return ({' + us.symbol('closeConnection') + '});') as (w: unknown, g: () => number) => Held)({ MultiPending: null }, () => 1));
    closer.closedByUser = false; closer._lmCamLast = box();
    let threw = false;
    try { if (closer.closeConnection) closer.closeConnection(); } catch (_e) { threw = true; }
    check('115 P13 B007 Spect closeConnection drops the held box also when clearAsyncState throws', threw && closer.closedByUser && closer._lmCamLast === undefined);

    /* the main flushCellsData: a connection-level flush drops every unit's box, also after a unit whose flush throws;
     * a packet flush (ClearAll, Expanding Land respawn: a boolean argument) keeps them */
    const wss = sourceAst.symbols(rd('LMexpress/engine/core/world/world-session.js'), 'world-session.js');
    const units: Held[] = [{ number: 2, _lmCamLast: box(), flushCellsData() { throw new Error('unit flush'); } }, { number: 3, _lmCamLast: box(), flushCellsData: noop }];
    const flushHost = (new Function('LM', 'drawRender', 'ogario', 'lmMbPlayers', 'lmSetMbUnit', 'lmTimeAlive', 'spects', 'window', '_lmFoodBox', 'console',
        'return ({' + wss.symbol('flushCellsData') + '});') as (...a: unknown[]) => { flushCellsData(this: unknown, keep?: boolean): void })(
        mkStub(), mkStub(), mkStub(), { selectPlayer: noop }, noop, noop, units, { legendmod: null }, undefined, { error: noop });
    flushHost.flushCellsData.call(mkStub(), false);
    const keptOnPacket = units.every((x) => !!x._lmCamLast);
    flushHost.flushCellsData.call(mkStub());
    check('115 P13 B007 the main connection-level flush drops every unit\'s held box (a throwing unit flush does not skip the next); a packet flush keeps them',
        keptOnPacket && units.every((x) => x._lmCamLast === undefined), keptOnPacket + '/' + units.map((x) => !!x._lmCamLast).join(','));

    /* Expanding Land: onClose / onError flush the connection while isLegendWorld is still on (it is reset
     * after the flush). That flush resets the map to the placeholder, so the border is no longer fixed
     * (it stayed fixed on legendmod and ogario until the next connect or border); a packet flush (ClearAll
     * resync, respawn: preserveMapGeometry) keeps the Expanding Land border fixed */
    const recObj = (o: Record<string, unknown>): Record<string, unknown> => new Proxy(o, {
        get: (t, k) => typeof k === 'string' && k in t ? t[k] : mkStub(), set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; }
    });
    const elLm = recObj({ isLegendWorld: true, mapOffsetFixed: true }), elOg = { mapOffsetFixed: true };
    const elHost = (new Function('LM', 'drawRender', 'ogario', 'lmMbPlayers', 'lmSetMbUnit', 'lmTimeAlive', 'spects', 'window', '_lmFoodBox', 'console',
        'return ({' + wss.symbol('flushCellsData') + '});') as (...a: unknown[]) => { flushCellsData(this: unknown, keep?: boolean): void })(
        elLm, mkStub(), elOg, { selectPlayer: noop }, noop, noop, [], { legendmod: null }, undefined, { error: noop });
    const elConn = recObj({ mapOffsetFixed: true, _lmMbCarry: '' });
    elHost.flushCellsData.call(elConn, true);
    const elPacketKept = elConn.mapOffsetFixed === true && elLm.mapOffsetFixed === true && elOg.mapOffsetFixed === true;
    elHost.flushCellsData.call(elConn);
    check('Expanding Land: the connection-level flush (socket close / error) ends the fixed border on the connection, legendmod and ogario; a packet flush keeps it',
        elPacketKept && elConn.mapOffsetFixed === false && elLm.mapOffsetFixed === false && elOg.mapOffsetFixed === false,
        elPacketKept + '/' + elConn.mapOffsetFixed + '/' + elLm.mapOffsetFixed + '/' + elOg.mapOffsetFixed);
})();

/* 115 P13 B008: the spectator Director (modules/director.js, the real code in a vm with a stub page and a fake
 * clock): a hold is its target's only, a target change within one millisecond starts its glide, the transient
 * camera belongs to one connection, socket and watch, the zoom runs only while the Director steers, and a
 * choice made by hand ends a free spectate follow with its row and spot */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    interface DPt { x: number; y: number }
    interface DMark { name: string; x: number; y: number; zoom: number; vnr?: number }
    interface DCell { id: number; nick: string; x: number; y: number; size: number; color: string }
    interface DLM {
        play: boolean; isFreeSpectate: boolean; isSpectateEnabled: boolean; playerCellsMulti: unknown[]; viewX: number; viewY: number; zoomValue: number;
        cells: DCell[]; leaderboard: unknown[]; ghostCells: unknown[]; _connectSeq: number; vnr: number; vector: number[][];
        mapMinX: number; mapMaxX: number; mapMinY: number; mapMaxY: number; translateX(x: number): number; translateY(y: number): number;
        _lmSpecLb: number | null; _lmSpecLbRow: unknown; _lmSpecLbPt: DPt | null; _lmSpecCell: unknown;
        _lmSpecLbGhost(): (DPt & { mass?: number }) | null; _lmSpecLbCheck(): void; _lmSpecCellStop(): void;
    }
    interface DFlip { conn: DLM; x: boolean; y: boolean }
    interface DApi {
        enabled: boolean; camPoint(LM?: DLM | null): DPt | null; disable(): void; addWatch(n: string): boolean; watchNext(): void; watchlist(): string[];
        addBookmark(b: unknown): number; saveView(n?: string): number; recallBookmark(i: number): boolean | undefined; removeBookmark(i: number): boolean; bookmarks(): DMark[];
        config(): { transitionMs: number }; onMapFlip?(d: DFlip): void;
        _pure: { validBookmark(b: unknown): DMark | null; markPoint?(b: DMark, LM: DLM): DPt | null };
    }
    interface DCtx { [k: string]: unknown; LMDirector?: DApi; legendmod?: DLM; LMHudHelpers?: { camLocked: boolean }; drawRender?: { camX: number; camY: number } }
    const libs = [rd('LMexpress/modules/utils/_namespace.js'), rd('LMexpress/modules/utils/html-escape.js'), rd('LMexpress/modules/director.js')];
    const ft = sourceAst.symbols(rd('LMexpress/engine/core/spectator/follow-target.js'), 'follow-target.js');
    /* the real follow helpers of follow-target.js */
    const follow = (new Function('return ({' + ft.symbol('_lmSpecLbCheck') + ',\n' + ft.symbol('_lmSpecCellStop') + '});') as () => Pick<DLM, '_lmSpecLbCheck' | '_lmSpecCellStop'>)();
    const cell = (nick: string, id: number, x: number, y: number, size = 100, color = '#ff0000'): DCell => ({ id, nick, x, y, size, color });
    const mk = () => {
        const rt = { clock: 1000, rafs: [] as Array<() => void>, writes: 0, hooks: new Map<string, (d: unknown) => void>(), emits: 0 };
        const store = new Map<string, string>();
        const doc = {
            addEventListener() { }, removeEventListener() { }, getElementById() { return null; }, querySelectorAll() { return []; },
            createElement() { return { style: {}, setAttribute() { }, appendChild() { }, classList: { toggle() { }, add() { } } }; },
            body: { classList: { toggle() { } }, appendChild() { }, contains() { return false; } }, head: null
        };
        const ctx: DCtx = {
            Date, Math, Number, JSON, String, Array, Object, console, document: doc,
            localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { rt.writes++; store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } },
            performance: { now: () => rt.clock }, requestAnimationFrame: (f: () => void) => { rt.rafs.push(f); return rt.rafs.length; },
            setTimeout: () => 0, clearTimeout() { }, addEventListener() { }, removeEventListener() { }, getComputedStyle: () => ({}),
            toastr: { info() { } }, LMEvents: { on() { }, off() { } }, lmGhostOfName: () => -1, innerWidth: 915, innerHeight: 412,
            _lmHooks: {
                on(n: string, f: (d: unknown) => void) { rt.hooks.set(n, f); return this; }, off(n: string) { rt.hooks.delete(n); return this; },
                has: (n: string) => rt.hooks.has(n), emit(n: string, d: unknown) { rt.emits++; const f = rt.hooks.get(n); if (f) f(d); }
            }
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        for (const code of libs) vm.runInContext(code, ctx);
        const LM: DLM = {
            play: false, isFreeSpectate: true, isSpectateEnabled: true, playerCellsMulti: [], viewX: 0, viewY: 0, zoomValue: 1,
            cells: [], leaderboard: [], ghostCells: [], _connectSeq: 1, vnr: 0, vector: [[0, 0], [1, 0], [1, 1], [0, 1]],
            mapMinX: -7000, mapMaxX: 5000, mapMinY: -6000, mapMaxY: 4000,
            translateX(x: number) { return this.mapMaxX - (x - this.mapMinX); }, translateY(y: number) { return this.mapMaxY - (y - this.mapMinY); },
            _lmSpecLb: null, _lmSpecLbRow: null, _lmSpecLbPt: null, _lmSpecCell: null, _lmSpecLbGhost: () => null,
            _lmSpecLbCheck: follow._lmSpecLbCheck, _lmSpecCellStop: follow._lmSpecCellStop
        };
        ctx.legendmod = LM; ctx.drawRender = { camX: 0, camY: 0 };
        const D = ctx.LMDirector;
        if (!D) throw new Error('director.js did not set window.LMDirector');
        const frame = (ms: number): void => { rt.clock += ms; rt.rafs.splice(0).forEach((f) => f()); };
        /* frames until the camera arrived (or n frames) */
        /* camPoint returns the Director's own point object: a copy of it */
        const cam = (L: DLM): DPt | null => { const p = D.camPoint(L); return p ? { x: p.x, y: p.y } : null; };
        const run = (n: number): DPt | null => { let p: DPt | null = null; for (let i = 0; i < n; i++) { frame(16); p = cam(LM); } return p; };
        return { ctx, LM, rt, D, frame, run, cam };
    };
    const near = (p: DPt | null, x: number, y: number, eps = 1e-6): boolean => !!p && Math.abs(p.x - x) <= eps && Math.abs(p.y - y) <= eps;

    /* holds: the same target within 4 s keeps its spot, then it expires; another target never gets it */
    {
        const r = mk(), { LM, D } = r;
        LM.cells = [cell('A', 1, 100, 0)];
        D.addWatch('A'); D.addWatch('B'); D.watchNext();
        r.run(200);
        LM.cells = [];
        const t0 = r.rt.clock;
        r.rt.clock = t0 + 3999; const inHold = r.cam(LM);
        r.rt.clock = t0 + 4001; const expired = r.cam(LM);
        LM.cells = [cell('A', 1, 100, 0)]; r.run(5); LM.cells = [];
        D.watchNext(); /* B, never seen */
        const other = r.cam(LM);
        check('115 P13 B008 a hold is its target\'s: kept within 4000 ms, expired after, never given to another (absent) target',
            near(inHold, 100, 0, 1) && expired === null && other === null, JSON.stringify([inHold, expired, other]));
    }
    /* a target change within one millisecond starts its glide at once */
    {
        const r = mk(), { LM, D } = r;
        LM.cells = [cell('A', 1, 100, 0)];
        D.addWatch('A'); D.watchNext(); r.run(200);
        D.addBookmark({ name: 'm', x: 3000, y: -2000, zoom: 0 });
        D.recallBookmark(0);
        r.cam(LM); /* the same millisecond as the last camPoint */
        r.rt.clock += D.config().transitionMs;
        const p = r.cam(LM);
        check('115 P13 B008 a target change in the same millisecond starts its glide (arrived after transitionMs)', near(p, 3000, -2000, 1e-6), JSON.stringify(p));
    }
    /* the camera scope: another _connectSeq, another connection object, the end of watching and disable drop the transient
     * camera (a new glide starts from the camera, no old hold); config, bookmarks and watchlist stay */
    {
        const r = mk(), { LM, D, ctx } = r;
        const R = ctx.drawRender || { camX: 0, camY: 0 };
        LM.cells = [cell('A', 1, 100, 0)];
        D.addWatch('A'); D.watchNext(); r.run(200);
        D.addBookmark({ name: 'k', x: 1, y: 2, zoom: 0 });
        R.camX = 5000; R.camY = 0;
        LM._connectSeq = 2; const seqGlide = r.cam(LM);
        r.run(200); LM.cells = []; LM._connectSeq = 3; r.rt.clock += 16; const seqHold = r.cam(LM);
        LM.cells = [cell('A', 1, 100, 0)]; r.run(200);
        const LM2: DLM = Object.assign({}, LM); ctx.legendmod = LM2; r.rt.clock += 16;
        const objGlide = r.cam(LM2);
        ctx.legendmod = LM; r.run(200); LM.cells = [];
        LM.play = true; r.frame(16); r.cam(LM); LM.play = false; r.rt.clock += 16;
        const watchHold = r.cam(LM);
        LM.cells = [cell('A', 1, 100, 0)]; r.run(200); LM.cells = [];
        const cfg0 = D.config().transitionMs;
        D.disable(); D.watchNext(); r.rt.clock += 16;
        const disHold = r.cam(LM);
        check('115 P13 B008 camera scope: a _connectSeq change, another connection object, the end of watching and disable drop the glide and the hold',
            near(seqGlide, 5000, 0) && seqHold === null && near(objGlide, 5000, 0) && watchHold === null && disHold === null, JSON.stringify([seqGlide, seqHold, objGlide, watchHold, disHold]));
        check('115 P13 B008 camera scope: config, bookmarks and watchlist survive it',
            D.config().transitionMs === cfg0 && D.bookmarks().length === 1 && D.watchlist().join() === 'A');
    }
    /* #146 Director audit: hidden copies (Full Map / Multibox) are no cells of a group; the scoring belongs to one
     * world (another _connectSeq starts fresh: no activity or split inherited by a same nick + colour, no old choice);
     * the broadcast mass is the auto choice's own group; a manual override yields the followed player; a full
     * watchlist refuses add-under-cursor */
    {
        type DApiX = Omit<DApi, 'config' | '_pure'> & { setAuto(on: boolean): boolean; setBroadcast(on: boolean): boolean; followed(): string | null; watchAddUnderCursor(): boolean;
            removeWatch(n: string): boolean; config(): { transitionMs: number; overrideSec: number };
            _pure: DApi['_pure'] & { groupCells(c: unknown[]): Array<{ mass: number; count: number; x: number }>; LIMITS: { MAX_WATCH: number } } };
        const hid = (c: DCell, k: 'invisible' | '_lmMbPosDup'): DCell => Object.assign(c, { [k]: true });
        {
            const r = mk(), D = r.D as DApiX;
            const g1 = D._pure.groupCells([cell('A', 1, 1000, 0)]), g2 = D._pure.groupCells([cell('A', 1, 1000, 0), hid(cell('A', 2, 3000, 0), '_lmMbPosDup')]);
            const g3 = D._pure.groupCells([hid(cell('A', 2, 3000, 0), 'invisible'), cell('A', 1, 1000, 0)]);
            check('#146 LM-DIR-CANON-VISIBILITY a hidden copy (_lmMbPosDup or invisible, either order) adds no mass, cell or centre to a Director group',
                [g2, g3].every((g) => g.length === 1 && g[0].mass === g1[0].mass && g[0].count === 1 && g[0].x === 1000), JSON.stringify([g1, g2, g3]));
        }
        {
            /* world 1: A red mass 100 (1 cell); world 2 (new _connectSeq) within 1 s: A red 4 cells (mass 400) and B mass 420.
             * Fresh scoring picks B (bigger); A with world 1's track gets activity 0.75 and a split bonus and wins */
            const r = mk(), { LM } = r, D = r.D as DApiX;
            LM.cells = [cell('A', 1, 0, 0)];
            D.setAuto(true); r.run(20);
            const w1 = D.followed();
            LM._connectSeq = 2; LM.cells = [];
            r.frame(16);
            const lost = D.followed();
            LM.cells = [cell('A', 1, 0, 0), cell('A', 2, 300, 0), cell('A', 3, 600, 0), cell('A', 4, 900, 0), cell('B', 5, 9000, 0, Math.sqrt(42000), '#0000ff')];
            r.frame(16); r.run(20);
            const w2 = D.followed();
            check('#146 LM-COMB-DIR-01 / LM-DIR-TRACK-SCOPE a new _connectSeq drops the old choice at once and the tracks: a same nick + colour inherits no activity or split',
                w1 === 'A' && lost === null && w2 === 'B', JSON.stringify([w1, lost, w2]));
        }
        {
            /* two groups with the same nick: the auto camera follows red (100); the HUD mass was the biggest (blue 400) */
            const r = mk(), { LM, ctx } = r, D = r.D as DApiX;
            const masses: number[] = [];
            ctx.application = { shortMassFormat: (m: number) => { masses.push(m); return String(m); } };
            const doc = ctx.document as { createTextNode?: (s: string) => unknown; createElement?: () => unknown };
            doc.createTextNode = (s: string) => ({ textContent: s });
            doc.createElement = () => ({ style: { setProperty() { } }, setAttribute() { }, appendChild() { }, removeChild() { }, firstChild: null, classList: { toggle() { }, add() { } }, offsetWidth: 100, offsetHeight: 20 });
            const pl: Record<string, (e: unknown) => void> = {};
            ctx.addEventListener = (n: string, f: (e: unknown) => void) => { pl[n] = f; };
            LM.cells = [cell('Twin', 1, 10, 20)];
            D.setAuto(true); r.run(20);
            LM.cells = [cell('Twin', 1, 10, 20), cell('Twin', 2, 900, 20, 200, '#0000ff')];
            r.run(10);
            const camAt = r.cam(LM);
            masses.length = 0; D.setBroadcast(true);
            const hudMass = masses[masses.length - 1];
            check('#146 LM-COMB-DIR-02 the broadcast mass is the auto camera\'s group (Twin red 100), not the biggest Twin (400)',
                hudMass === 100 && !!camAt && Math.abs(camAt.x - 10) < 50, JSON.stringify([hudMass, camAt]));
            /* a manual override (pointer down on the canvas while the Director steers) yields the camera: no followed player
             * until the override ends, then the auto choice again */
            const before = D.followed();
            if (pl.pointerdown) pl.pointerdown({ target: { tagName: 'CANVAS' } });
            const during = D.followed(), camDuring = r.cam(LM);
            r.rt.clock += D.config().overrideSec * 1000 + 16; r.frame(16);
            const after = D.followed();
            check('#146 LM-COMB-DIR-03 a manual override yields the followed player (HUD) with the camera: before / during / after',
                before === 'Twin' && !!pl.pointerdown && during === null && camDuring === null && after === 'Twin', JSON.stringify([before, during, camDuring, after]));
        }
        {
            const r = mk(), D = r.D as DApiX;
            const LMc = r.LM as DLM & { cursorX?: number; cursorY?: number };
            const max = D._pure.LIMITS.MAX_WATCH;
            for (let i = 0; i < max; i++) D.addWatch('W' + i);
            LMc.cursorX = 0; LMc.cursorY = 0; LMc.cells = [cell('New', 1, 0, 0)];
            const full = D.watchAddUnderCursor();
            const dup = D.watchAddUnderCursor(); /* still refused: not in the list */
            D.removeWatch('W0');
            const ok = D.watchAddUnderCursor(), again = D.watchAddUnderCursor();
            check('#146 LM-DIR-WATCH-CAPACITY add-under-cursor reports false on a full watchlist, true when added and for one already listed',
                full === false && dup === false && ok === true && again === true && D.watchlist().length === max && D.watchlist().indexOf('New') >= 0, JSON.stringify([full, dup, ok, again, D.watchlist().length]));
        }
        {
            /* RA-07-05 / RA-07-07: same nick & colour with distinct accID / high uint32 are separate groups; bcSync validates liveMassAt */
            const r = mk(), { LM, ctx } = r, D = r.D as Omit<DApiX, '_pure'> & {
                _pure: Omit<DApiX['_pure'], 'groupCells'> & { groupCells(c: unknown[]): Array<{ key: string; nick: string; color: string; accId: number; mass: number; count: number; x: number; y: number }>; };
            };
            const mkAcc = (id: number, nick: string, color: string, x: number, y: number, size: number, accID: number) =>
                Object.assign(cell(nick, id, x, y, size, color), { accID });
            const grp = D._pure.groupCells([
                mkAcc(1, 'Same', '#ff0000', 100, 0, 100, 1),
                mkAcc(2, 'Same', '#ff0000', 500, 0, 141.421356, 2),
                mkAcc(3, 'Same', '#ff0000', 900, 0, 100, 0),
                mkAcc(4, 'Same', '#ff0000', 1300, 0, 100, 0xf0000001)
            ]);
            type BcNode = { className?: string; textContent: string; children: Array<{ textContent: string }>; firstChild: unknown; offsetWidth: number; offsetHeight: number; style: Record<string, unknown>; classList: { toggle(): void; add(): void }; setAttribute(): void; appendChild(c: { textContent: string }): unknown; removeChild(c: { textContent: string }): unknown };
            let bcMainEl: BcNode | null = null, bcRootEl: BcNode | null = null;
            const mkBcEl = (): BcNode => {
                const kids: Array<{ textContent: string }> = [];
                const node: BcNode = {
                    className: '', textContent: '', children: kids,
                    get firstChild() { return kids[0] || null; },
                    offsetWidth: 100, offsetHeight: 30,
                    style: { setProperty() { } }, classList: { toggle() { }, add() { } }, setAttribute() { },
                    appendChild(c: { textContent: string }) { kids.push(c); return c; },
                    removeChild(c: { textContent: string }) { const ix = kids.indexOf(c); if (ix >= 0) kids.splice(ix, 1); return c; }
                };
                return node;
            };
            (ctx.document as { createElement(tag: string): unknown; createTextNode(t: string): unknown }).createElement = () => {
                const el = mkBcEl();
                return new Proxy(el, {
                    set(t, k, v) { (t as Record<string, unknown>)[String(k)] = v; if (k === 'className' && v === 'lmd-bc-main') bcMainEl = t; if (k === 'id' && v === 'lm-dir-bc') bcRootEl = t; return true; }
                });
            };
            (ctx.document as { createTextNode(t: string): unknown }).createTextNode = (t: string) => ({ textContent: String(t) });
            const bcRootDisplay = (): unknown => bcRootEl ? bcRootEl.style.display : undefined;
            const bcMainText = (): string => bcMainEl ? bcMainEl.children.map((c) => c.textContent || '').join('') : '';
            ctx.application = { shortMassFormat: (m: number) => String(Math.round(m)) };
            LM.cells = [mkAcc(10, 'Target', '#00ff00', 200, 200, 200, 0)];
            const liveAt = Date.now();
            (LM as unknown as { _lmSpecCell: unknown })._lmSpecCell = { id: 0, nick: 'Target', x: 50, y: 60, mass: 75, at: liveAt, liveMassAt: liveAt, seq: LM._connectSeq, provisional: false };
            D.setBroadcast(true);
            const freshMass = bcMainText();
            (LM as unknown as { _lmSpecCell: unknown })._lmSpecCell = { id: 0, nick: 'Target', x: 50, y: 60, mass: 75, at: liveAt, liveMassAt: liveAt - 3000, seq: LM._connectSeq, provisional: false };
            r.frame(260);
            const staleMass = bcMainText();
            (LM as unknown as { _lmSpecCell: unknown })._lmSpecCell = { id: 21, nick: 'Target', x: 50, y: 60, mass: 75, at: liveAt, liveMassAt: liveAt, seq: LM._connectSeq, provisional: true };
            r.frame(260);
            const provMass = bcMainText();
            (LM as unknown as { _lmSpecCell: unknown })._lmSpecCell = null;
            /* #179 A02: leaderboard-follow uses the selected ghost's exact observation, not a
             * visible same-name group. Execute the real emitted identity and follow methods. */
            type AuditRow = { nick: string; id: number };
            type AuditGhost = DPt & { mass: number; rawX?: number; cid?: number; name?: string };
            type AuditLM = DLM & {
                _lmGhostRows: AuditRow[]; _lmGhostRowsNext: AuditRow[] | null;
                _lmGhostRowsSeq: number; _lmGhostRowsEpoch: number; _lmProtoEpoch?: number;
                _lmLbConn: number; _lmSpecLbSeq: number; ghostCellsTime: number;
            };
            type FollowResolver = (lm: AuditLM, row: AuditRow, hint?: number) => number;
            type ListExpired = (lm: AuditLM, time: number) => boolean;
            type GhostHelpers = Record<string, unknown> & { lmGhostOfRow: FollowResolver; lmGhostListExpired: ListExpired };
            const auditLM = LM as AuditLM;
            const ga = sourceAst.symbols(rd('LMexpress/engine/core/multibox/mb-ghosts.js'), 'mb-ghosts.js');
            const names = ['lmGhostRowLevel', 'lmGhostRowOf', 'lmGhostName', 'lmGhostIsRow', 'lmGhostOfRow', '_lmGhostNickOnce', 'lmGhostAtRow', 'lmGhostOfName', 'lmGhostListExpired', 'lmGhostObsAtRow'];
            const expiry = ga.symbol('lmGhostListExpired');
            // Reuse the production expiry constant, rather than silently duplicating the threshold.
            const ghostSource = rd('LMexpress/engine/core/multibox/mb-ghosts.js');
            const maxAgeMatch = /\bLM_GHOST_LIST_MAX_AGE\s*=\s*(\d+)/.exec(ghostSource);
            if (!maxAgeMatch) throw new Error('ghost list expiry constant missing');
            const maxAge = Number(maxAgeMatch[1]);
            const helpers = (new Function('var LM_GHOST_LIST_MAX_AGE=' + maxAge + ', LM_OBS_UNAVAILABLE=0, LM_OBS_RESOLVED=1, LM_OBS_AMBIGUOUS=2, LM_OBS_NEAR=3;\n' +
                names.filter(n => n !== 'lmGhostListExpired').map(n => ga.symbol(n)).concat(expiry).join('\n') + '\nreturn {' + names.join(',') + '};') as () => GhostHelpers)();
            Object.assign(ctx, helpers, { LM_OBS_UNAVAILABLE: 0, LM_OBS_RESOLVED: 1, LM_OBS_AMBIGUOUS: 2, LM_OBS_NEAR: 3 });
            auditLM._lmSpecLbGhost = (new Function('lmGhostOfRow', 'lmGhostListExpired', 'return ({' + ft.symbol('_lmSpecLbGhost') + '})._lmSpecLbGhost;') as
                (resolve: FollowResolver, expired: ListExpired) => DLM['_lmSpecLbGhost'])(helpers.lmGhostOfRow, helpers.lmGhostListExpired);
            const rowA: AuditRow = { nick: 'Twin', id: 101 }, rowB: AuditRow = { nick: 'Twin', id: 202 }, ambiguous: AuditRow = { nick: 'Twin', id: 0 };
            const ghostA: AuditGhost = { rawX: 10, x: 10, y: 20, mass: 100 }, ghostB: AuditGhost = { rawX: 900, x: 900, y: 20, mass: 400 };
            const visibleA = mkAcc(10, 'Twin', '#ff0000', 10, 20, 100, 101), visibleB = mkAcc(20, 'Twin', '#0000ff', 900, 20, 200, 202);
            const reset = (rows: AuditRow[] = [rowA, rowB], ghosts: AuditGhost[] = [ghostA, ghostB], cells: DCell[] = [visibleA, visibleB]): void => {
                auditLM.leaderboard = rows; auditLM._lmGhostRows = rows; auditLM._lmGhostRowsNext = null;
                auditLM._lmGhostRowsSeq = auditLM._connectSeq; auditLM._lmGhostRowsEpoch = auditLM._lmProtoEpoch || 0;
                auditLM._lmLbConn = auditLM._connectSeq; auditLM.ghostCells = ghosts; auditLM.ghostCellsTime = Date.now();
                auditLM.cells = cells; auditLM._lmSpecLbSeq = auditLM._connectSeq; auditLM._lmSpecCell = null;
                auditLM._lmSpecLbPt = { x: 10, y: 20 };
            };
            const testFollowHud = (label: string, row: AuditRow | null, idx: number, expectedHud: string,
                expectedX: number | null, expectedMass: number | null, mutate?: () => void): void => {
                auditLM._lmSpecLb = idx; auditLM._lmSpecLbRow = row;
                if (mutate) mutate();
                const target = auditLM._lmSpecLbGhost();
                const before = JSON.stringify([auditLM._lmSpecLb, auditLM._lmSpecLbRow, auditLM._lmSpecLbSeq, auditLM._lmSpecLbPt]);
                r.frame(260);
                const hud = bcMainText();
                const after = JSON.stringify([auditLM._lmSpecLb, auditLM._lmSpecLbRow, auditLM._lmSpecLbSeq, auditLM._lmSpecLbPt]);
                const x = target ? target.x : null;
                const mass = target && typeof target.mass === 'number' && Number.isFinite(target.mass) ? target.mass : null;
                check('#179 A02 leaderboard HUD: ' + label, hud === expectedHud && x === expectedX && mass === expectedMass && before === after,
                    JSON.stringify({ hud, expectedHud, x, expectedX, mass, expectedMass, unchanged: before === after }));
            };
            reset(); testFollowHud('small selected', rowA, 0, 'Twin \u00b7 100 \u00b7 #1', 10, 100);
            reset(); testFollowHud('large selected', rowB, 1, 'Twin \u00b7 400 \u00b7 #2', 900, 400);
            reset([rowA, rowB], [ghostA, ghostB], [visibleB]); testFollowHud('only wrong visible group', rowA, 0, 'Twin \u00b7 100 \u00b7 #1', 10, 100);
            reset([rowA, rowB], [ghostA, ghostB], []); testFollowHud('no visible groups', rowA, 0, 'Twin \u00b7 100 \u00b7 #1', 10, 100);
            reset([rowB, rowA], [ghostB, ghostA]); testFollowHud('fresh reorder, old hint', rowA, 0, 'Twin \u00b7 100 \u00b7 #2', 10, 100);
            reset([ambiguous, ambiguous]); testFollowHud('ambiguous identity retains only point', ambiguous, 0, 'Twin', 10, null);
            reset(); testFollowHud('stale follow generation', rowA, 0, 'Twin', null, null, () => { auditLM._lmSpecLbSeq = auditLM._connectSeq - 1; });
            reset(); testFollowHud('expired ghost list', rowA, 0, 'Twin', null, null, () => { auditLM.ghostCellsTime = Date.now() - maxAge - 1000; });
            reset([rowA, rowB], [{ ...ghostA, mass: 0 }, ghostB]); testFollowHud('zero mass valid', rowA, 0, 'Twin \u00b7 0 \u00b7 #1', 10, 0);
            reset([rowA, rowB], [{ ...ghostA, mass: NaN }, ghostB]); testFollowHud('nonfinite mass omitted', rowA, 0, 'Twin \u00b7 #1', 10, null);
            reset(); testFollowHud('rank hotkey ghost target', null, 0, 'Twin \u00b7 100 \u00b7 #1', 10, 100);
            reset([ambiguous, ambiguous]); testFollowHud('rank hotkey duplicate row, rank unknown', null, 0, 'Twin \u00b7 100', 10, 100);
            reset([rowA, rowB], [{ cid: 202, name: 'Twin', x: 900, y: 20, mass: 400 }, { cid: 101, name: 'Twin', x: 10, y: 20, mass: 100 }]);
            testFollowHud('explicit client ID reordered list', rowA, 0, 'Twin \u00b7 100 \u00b7 #1', 10, 100);
            // Additional controls: exercise actual bracket transitions and cleanup, not only snapshot replacement.
            const alpha: AuditRow = { nick: 'Alpha', id: 101 }, beta: AuditRow = { nick: 'Beta', id: 202 };
            reset([alpha, beta]); testFollowHud('next board changes order, identity held', alpha, 0, 'Alpha', 10, null, () => {
                auditLM.leaderboard = [beta, alpha]; auditLM._lmGhostRowsNext = auditLM.leaderboard as AuditRow[];
            });
            // A stable bracket established identity, then a later board reordered independently.
            reset([alpha, beta]); testFollowHud('stable bracket, later board reorder', alpha, 0, 'Alpha \u00b7 100 \u00b7 #2', 10, 100, () => {
                auditLM._lmGhostRowsNext = [alpha, beta]; auditLM.leaderboard = [beta, alpha];
            });
            reset([alpha, beta]); testFollowHud('stable bracket, target absent from current board', alpha, 0, 'Alpha \u00b7 100', 10, 100, () => {
                auditLM._lmGhostRowsNext = [alpha, beta]; auditLM.leaderboard = [beta];
            });
            reset(); testFollowHud('old ghost observation epoch', rowA, 0, 'Twin', 10, null, () => {
                auditLM._lmGhostRowsEpoch = (auditLM._lmProtoEpoch || 0) - 1;
            });
            reset(); testFollowHud('old ghost observation generation', rowA, 0, 'Twin', 10, null, () => {
                auditLM._lmGhostRowsSeq = auditLM._connectSeq - 1;
            });
            reset([rowA, rowB], [{ ...ghostA, mass: -5 }, ghostB]); testFollowHud('negative mass omitted', rowA, 0, 'Twin \u00b7 #1', 10, -5);
            reset([rowA, rowB], [{ ...ghostA, y: NaN }, ghostB]); testFollowHud('invalid placement cannot supply HUD mass', rowA, 0, 'Twin', 10, 100);
            reset([rowA, rowB], [{ cid: 101, name: 'Twin', x: 10, y: 20, mass: 100 }, { cid: 101, name: 'Twin', x: 900, y: 20, mass: 400 }]);
            testFollowHud('duplicate explicit identity holds point', rowA, 0, 'Twin', 10, null);
            reset(); testFollowHud('fresh before expiry', rowA, 0, 'Twin \u00b7 100 \u00b7 #1', 10, 100);
            auditLM.ghostCellsTime = Date.now() - maxAge - 1000;
            auditLM._lmSpecLbCheck(); r.frame(260);
            check('#179 A02 transition: expired follow cleared by core, HUD clears',
                auditLM._lmSpecLb === null && auditLM._lmSpecLbRow === null && auditLM._lmSpecLbPt === null && bcMainText() === '' && bcRootDisplay() === 'none',
                JSON.stringify({ idx: auditLM._lmSpecLb, row: auditLM._lmSpecLbRow, pt: auditLM._lmSpecLbPt, hud: bcMainText(), display: bcRootDisplay() }));
            reset(); testFollowHud('fresh selection after expiry', rowB, 1, 'Twin \u00b7 400 \u00b7 #2', 900, 400);
            auditLM._lmSpecLb = null; auditLM._lmSpecLbRow = null; auditLM._lmSpecLbPt = null;
            auditLM._lmSpecCell = { id: 0, nick: 'Other', x: 40, y: 60, mass: 75, liveMassAt: Date.now(), seq: auditLM._connectSeq, provisional: false };
            r.frame(260);
            check('#179 A02 transition: ordinary cell-follow replaces leaderboard HUD', bcMainText() === 'Other \u00b7 75', bcMainText());
            reset(); testFollowHud('leaderboard replaces cell-follow', rowA, 0, 'Twin \u00b7 100 \u00b7 #1', 10, 100);
            auditLM.play = true; r.frame(260);
            const hiddenWhilePlaying = bcRootDisplay() === 'none';
            auditLM.play = false; auditLM.playerCellsMulti = [{}]; r.frame(260);
            const hiddenWhileOwned = bcRootDisplay() === 'none';
            auditLM.playerCellsMulti = []; r.frame(260);
            check('#179 A02 transition: Broadcast HUD hidden while own cells exist, resumes in spectate',
                hiddenWhilePlaying && hiddenWhileOwned && bcRootDisplay() === '' && bcMainText() === 'Twin \u00b7 100 \u00b7 #1',
                JSON.stringify({ hiddenWhilePlaying, hiddenWhileOwned, display: bcRootDisplay(), hud: bcMainText() }));
            auditLM._lmSpecLb = null; auditLM._lmSpecLbRow = null;
            const accSep = grp.length === 4 && new Set(grp.map((g) => g.key)).size === 4 && grp.some((g) => g.key === 'Same\u0001#ff0000\u0001' + 0xf0000001);
            check('#146 RA-07-05 / RA-07-07: groupCells separates accID (incl high uint32), bcSync enforces fresh same-seq liveMassAt (omits stale/provisional)',
                accSep && freshMass === 'Target \u00b7 75' && staleMass === 'Target' && provMass === 'Target',
                JSON.stringify({ keys: grp.map((g) => g.key), freshMass, staleMass, provMass }));
        }
    }
    /* the zoom of a bookmark only while the Director steers: locked, following, playing, Multibox and fixed spectate
     * write none, and a cancelled zoom never resumes */
    {
        const zoomRun = (stop: (LM: DLM, c: DCtx) => void, go: (LM: DLM, c: DCtx) => void): number => {
            const r = mk(), { LM, D, ctx } = r;
            D.addBookmark({ name: 'z', x: 0, y: 0, zoom: 2 });
            stop(LM, ctx); D.recallBookmark(0); r.frame(16); r.frame(16);
            go(LM, ctx); for (let i = 0; i < 200; i++) r.frame(16);
            return LM.zoomValue;
        };
        const none = (): void => { };
        const ownZoom = zoomRun(none, none);
        const late = (f: (LM: DLM, c: DCtx) => void, undo: (LM: DLM, c: DCtx) => void): number => {
            const r = mk(), { LM, D, ctx } = r;
            D.addBookmark({ name: 'z', x: 0, y: 0, zoom: 2 });
            D.recallBookmark(0); r.frame(16);
            const z0 = LM.zoomValue; f(LM, ctx); r.frame(16); r.frame(16);
            const held = LM.zoomValue === z0; undo(LM, ctx);
            for (let i = 0; i < 200; i++) r.frame(16);
            return held && LM.zoomValue === z0 ? 1 : LM.zoomValue;
        };
        const res = {
            own: ownZoom,
            locked: late((_L, c) => { c.LMHudHelpers = { camLocked: true }; }, (_L, c) => { c.LMHudHelpers = { camLocked: false }; }),
            follow: late((L) => { L._lmSpecCell = { nick: 'C' }; }, (L) => { L._lmSpecCell = null; }),
            playing: late((L) => { L.play = true; }, (L) => { L.play = false; }),
            multibox: late((L) => { L.playerCellsMulti = [1]; }, (L) => { L.playerCellsMulti = []; }),
            fixed: zoomRun((L) => { L.isFreeSpectate = false; }, none)
        };
        check('115 P13 B008 zoom only in cam mode: a bookmark zoom runs (2) while steering; locked, follow, playing, Multibox stop it for good, fixed spectate never starts it',
            Math.abs(res.own - 2) < 1e-9 && res.locked === 1 && res.follow === 1 && res.playing === 1 && res.multibox === 1 && res.fixed === 1, JSON.stringify(res));
    }
    /* a choice made by hand ends a free spectate follow: leaderboard row, its spot and a clicked player */
    {
        const r = mk(), { LM, D } = r;
        LM._lmSpecLb = 2; LM._lmSpecLbRow = { nick: 'X' }; LM._lmSpecLbPt = { x: 5, y: 5 }; LM._lmSpecCell = { nick: 'C' };
        D.addWatch('A'); D.watchNext();
        check('115 P13 B008 setManual in follow mode clears _lmSpecLb, _lmSpecLbRow, _lmSpecLbPt and _lmSpecCell',
            LM._lmSpecLb === null && LM._lmSpecLbRow === null && LM._lmSpecLbPt === null && LM._lmSpecCell === null);
    }
    /* Rotate Map (mapFlip, as _retranslateAllOnFlip sends it): for all 16 old / new orientations at 0 / 25 / 50 / 75 / 100 %
     * of the glide, the output, follow, glide start and manual point are reflected, the glide does not restart (it
     * arrives on time at the reflected point), and flipping back gives the same point; no localStorage write */
    {
        const r = mk(), { LM, D, rt } = r;
        const VEC = [[0, 0], [1, 0], [1, 1], [0, 1]];
        const dur = D.config().transitionMs;
        D.addBookmark({ name: 'f', x: 1500, y: -2500, zoom: 0 });
        const flip = (x: boolean, y: boolean): void => { const f = rt.hooks.get('mapFlip'); if (f) f({ conn: LM, x, y }); };
        const bad: string[] = [];
        const w0 = rt.writes;
        for (let o = 0; o < 4; o++) for (let n = 0; n < 4; n++) for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
            const fx = VEC[o][0] !== VEC[n][0], fy = VEC[o][1] !== VEC[n][1];
            const rx = (v: number): number => fx ? LM.translateX(v) : v, ry = (v: number): number => fy ? LM.translateY(v) : v;
            D.recallBookmark(0); r.rt.clock += 16;
            const t0 = r.rt.clock; r.cam(LM);
            r.rt.clock = t0 + Math.round(dur * frac);
            const before = r.cam(LM);
            flip(fx, fy);
            const after = r.cam(LM); /* the same millisecond: the reflected output */
            r.rt.clock = t0 + dur;
            const end = r.cam(LM);
            flip(fx, fy);
            const back = r.cam(LM);
            if (!before || !near(after, rx(before.x), ry(before.y), 1e-6) || !near(end, rx(1500), ry(-2500), 1e-6) || !near(back, 1500, -2500, 1e-6))
                bad.push(o + '>' + n + '@' + frac + ':' + JSON.stringify([before, after, end, back]));
        }
        check('115 P13 B008 Rotate Map: 16 old/new orientations x 0/25/50/75/100 % of the glide: output, follow, glide start and manual point reflected, no restart, round trip',
            bad.length === 0 && rt.writes === w0, bad.slice(0, 2).join(' ') + ' writes ' + (rt.writes - w0));
        /* the hold follows the map too; an out-of-scope connection (another _connectSeq) only drops the transient camera */
        LM.cells = [cell('A', 1, 100, 0)]; D.addWatch('A'); D.watchNext(); r.run(200); LM.cells = [];
        flip(true, false); r.rt.clock += 16;
        const heldP = r.run(200);
        const R = r.ctx.drawRender || { camX: 0, camY: 0 }; R.camX = -4000; R.camY = 0;
        D.recallBookmark(0); r.run(200);
        LM._connectSeq = 9; flip(true, true); r.rt.clock += 16;
        const scoped = r.cam(LM);
        const ended = r.run(200);
        const other: DLM = Object.assign({}, LM); const f2 = rt.hooks.get('mapFlip'); if (f2) f2({ conn: other, x: true, y: false });
        const ignored = r.cam(LM);
        check('115 P13 B008 Rotate Map: the hold is reflected; another _connectSeq only drops the transient camera (the manual point still follows); another connection is ignored',
            near(heldP, LM.translateX(100), 0, 1e-6) && near(scoped, -4000, 0, 1e-6) && near(ended, LM.translateX(1500), LM.translateY(-2500), 1e-6) && near(ignored, LM.translateX(1500), LM.translateY(-2500), 1e-6),
            JSON.stringify([heldP, scoped, ended, ignored]));
        D.disable();
        check('115 P13 B008 the Director listens to mapFlip only while enabled', !rt.hooks.has('mapFlip'));
    }
    /* bookmarks keep the orientation they were saved in (vnr): validation (cap 20, vnr 0..3 or absent, an older one
     * unchanged), save at each vnr and recall at each other, the API copy, invalid bounds fail safely */
    {
        const r = mk(), { LM, D, ctx } = r;
        const V = D._pure.validBookmark, MP = D._pure.markPoint;
        const legacy = V({ name: 'old', x: 10, y: -20, zoom: 0 });
        const tagged = V({ name: 't', x: 10, y: -20, zoom: 1.5, vnr: 2 });
        const badV = [V({ x: 1, y: 1, vnr: 4 }), V({ x: 1, y: 1, vnr: -1 }), V({ x: 1, y: 1, vnr: '1' }), V({ x: 1, y: 1, vnr: 1.5 })];
        check('115 P13 B008 bookmark validation: vnr 0..3 kept, an invalid one rejected, an older one without vnr unchanged (no vnr key)',
            JSON.stringify(legacy) === '{"name":"old","x":10,"y":-20,"zoom":0}' && !!tagged && tagged.vnr === 2 && badV.every((b) => b === null), JSON.stringify([legacy, tagged, badV]));
        let cap = 0; for (let i = 0; i < 25; i++) if (D.addBookmark({ name: 'c' + i, x: i, y: i, zoom: 0, vnr: i & 3 }) >= 0) cap++;
        const capOk = cap === 20 && D.bookmarks().length === 20 && D.bookmarks().every((b, i) => b.vnr === (i & 3));
        for (let i = 19; i >= 0; i--) D.removeBookmark(i);
        const R = ctx.drawRender || { camX: 0, camY: 0 };
        const VEC = [[0, 0], [1, 0], [1, 1], [0, 1]];
        const bad: string[] = [];
        for (let sv = 0; sv < 4; sv++) for (let rv = 0; rv < 4; rv++) {
            LM.vnr = sv; R.camX = 1234; R.camY = -321;
            const i = D.saveView('v' + sv);
            LM.vnr = rv;
            D.recallBookmark(i);
            const fx = VEC[sv][0] !== VEC[rv][0], fy = VEC[sv][1] !== VEC[rv][1];
            const wx = fx ? LM.translateX(1234) : 1234, wy = fy ? LM.translateY(-321) : -321;
            const p = r.run(200);
            const mp = MP ? MP(D.bookmarks()[i], LM) : null;
            if (!near(p, wx, wy, 1e-6) || !near(mp, wx, wy, 0) || D.bookmarks()[i].vnr !== sv) bad.push(sv + '>' + rv + ':' + JSON.stringify([p, mp]));
            D.removeBookmark(i);
        }
        check('115 P13 B008 bookmarks: saved at each vnr, recalled at each other, the camera goes to the same map place (the API keeps vnr)', capOk && bad.length === 0, cap + ' ' + bad.slice(0, 2).join(' '));
        const oldIdx = D.addBookmark({ name: 'old', x: 700, y: 800, zoom: 0 });
        LM.vnr = 3; const oldP = MP ? MP(D.bookmarks()[oldIdx], LM) : null;
        const noVec: DLM = Object.assign({}, LM, { vector: [] }); const litP = MP ? MP({ name: '', x: 1, y: 2, zoom: 0, vnr: 0 }, noVec) : null;
        const nanLM: DLM = Object.assign({}, LM, { mapMaxY: NaN }); const nanP = MP ? MP({ name: '', x: 1, y: 2, zoom: 0, vnr: 0 }, nanLM) : 'x';
        ctx.legendmod = nanLM; const nanIdx = D.addBookmark({ name: 'n', x: 1, y: 2, zoom: 0, vnr: 0 });
        const nanRecall = D.recallBookmark(nanIdx); ctx.legendmod = LM;
        check('115 P13 B008 bookmarks: an older one is used as saved; a missing LM.vector uses the literal table; invalid bounds give no point and recall nothing',
            near(oldP, 700, 800, 0) && near(litP, 1, LM.translateY(2), 0) && nanP === null && nanRecall === false, JSON.stringify([oldP, litP, nanP, nanRecall]));
    }
    /* D-16 (characterised, unchanged): a watched nick in two colour groups, the preferred colour missing: the largest group */
    {
        const r = mk(), { LM, D } = r;
        LM.cells = [cell('A', 1, 100, 0, 50, '#ff0000'), cell('A', 2, -3000, 0, 200, '#0000ff')];
        D.addWatch('A'); D.watchNext();
        const p = r.run(300);
        check('115 P13 B008 D-16 playerPos: two same-nick colour groups, no preferred colour: the camera goes to the largest group', near(p, -3000, 0, 1), JSON.stringify(p));
    }
})();

/* #123 Server Discovery: LMexpress/engine/core/ui/server-browser.js (window.LMServerBrowser) in a fake window
 * (no #server-info: no row is drawn): compareMetric and the view sort (unknown and old values last both ways,
 * current arena pinned, ties by key), the favourites / recent store (bounded, cleaned, unreadable data starts
 * again, public keys only), recent arenas on connectionReady only, Party never scanned, the join confirmation
 * while P2 lives with P1 dead, a join ended by connectionReady of its arena and dropped by a server picked
 * since, count refreshes only while the menu shows, open counts closed when the menu hides, favourites saved by
 * another tab read again, and no timer or listener of the closed window. */
(function serverBrowser(): void {
    interface SbMetric { value: number; observedAt: number; source: string; kind: string }
    interface SbView { key: string; status: string; name: string; label: string; region: string; mode: string; recent: number; population: SbMetric | null; rtt: SbMetric | null }
    interface SbFav { k: string; r: string; m: string; l: string; t: number }
    interface SbPrefs { v: number; favs: SbFav[]; recent: { k: string, t: number }[]; hist: Record<string, { t: number, o: string, rtt?: number }[]> }
    interface SbApi {
        lists: Map<string, { servers: Map<string, { lastAttempt: number }> }>;
        scan(): boolean;
        join(host: string): boolean;
        helpers: {
            tick(): void;
            compareMetric(a: SbMetric | null, b: SbMetric | null, now: number, maxAge: number, desc: boolean): number;
            sortViews(v: SbView[], sort: string, desc: boolean, now: number): SbView[];
            prefsSanitize(raw: unknown): SbPrefs;
            prefsLoad(): SbPrefs;
            prefsReset(): void;
            cleanLabel(v: unknown): string;
            toggleFav(host: string, region: string, mode: string): boolean;
        };
    }
    const living = { n: 0 }, confirms: string[] = [], warnings: string[] = [], requests: string[] = [], connects: string[] = [];
    let confirmAnswer = false;
    const hooks: Record<string, (d: { visible: boolean }) => void> = {};
    const winLs: Record<string, (e: { key: string | null }) => void> = {};
    const master = {
        region: 'EU-London', gameMode: ':ffa', connectionGeneration: 1, curValidFindServer: 0, findServerTimer: null, serverIP: 'arena-a.agar.io',
        _lmDirectGen: null as number | null, backoffPeriod: 0, _lmFindGaveUp: false,
        setRequestMsg: (): string => 'msg',
        makeMasterRequest(url: string, _body: unknown, ok: (r: unknown) => void): void {
            requests.push(url);
            ok({ endpoints: { https: 'arena-' + 'bcd'.charAt((requests.length - 1) % 3) + '.agar.io:443' } });
        },
        connect(endpoint: string, generation: number): void { connects.push(endpoint + '@' + generation); }
    };
    const lm = { ws: 'wss://arena-a.agar.io', serverType: 'agario', socket: { readyState: 1 }, play: false, leaderboard: [] as unknown[], _lmLbAt: 0, ghostCells: [] as unknown[], ghostCellsTime: 0 };
    const quiet = { log(): void { }, warn(): void { }, error(): void { } };
    const env = fakedom.makeEnv({}, {
        console: quiet, master: master, legendmod: lm,
        lmT: (k: string, a?: unknown[]): string => k + (a ? '(' + a.join(',') + ')' : ''),
        _lmTH: (k: string): string => k, _lmG1e: (v: unknown): string => String(v), _lmG2Tag: (): string => '',
        lmMbLiving: (): number => living.n, _lmServerKey: HOST._lmServerKey,
        confirm: (t: string): boolean => { confirms.push(t); return confirmAnswer; },
        toastr: { warning(t: string): void { warnings.push(t); }, info(): void { } },
        _lmHooks: { on(n: string, f: (d: { visible: boolean }) => void): void { hooks[n] = f; } },
        addEventListener(n: string, f: (e: { key: string | null }) => void): void { winLs[n] = f; }
    });
    env.run(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'ui', 'server-browser.js'), 'utf8'));
    const B = env.ctx.LMServerBrowser as SbApi, H = B.helpers;
    const store = env.ctx.localStorage as { getItem(k: string): string | null; setItem(k: string, v: string): void };
    const listenersAtLoad = env.doc.listenerCount();

    /* compareMetric and the sort */
    const now = 1e12;
    const M = (v: number, ago: number): SbMetric => ({ value: v, observedAt: now - ago, source: 'existing-probe', kind: 'reported' });
    const cm = (a: SbMetric | null, b: SbMetric | null, desc: boolean): number => H.compareMetric(a, b, now, 60000, desc);
    check('123 compareMetric: unknown, old (> max age), future, NaN and negative values sort last in both directions; valid ones by value',
        cm(null, M(5, 0), false) > 0 && cm(null, M(5, 0), true) > 0 && cm(M(5, 0), null, true) < 0 &&
        cm(M(99, 120000), M(1, 0), true) > 0 && cm(M(99, 120000), M(1, 0), false) > 0 &&
        cm(M(1, -5000), M(2, 0), false) > 0 && cm(M(NaN, 0), M(2, 0), true) > 0 && cm(M(-1, 0), M(2, 0), false) > 0 &&
        cm(null, M(1, 999999), true) === 0 && cm(M(1, 0), M(2, 0), false) < 0 && cm(M(1, 0), M(2, 0), true) > 0);
    const V = (key: string, status: string, pop: SbMetric | null): SbView => ({ key: key, status: status, name: key, label: '', region: 'EU-London', mode: ':ffa', recent: -1, population: pop, rtt: null });
    const views = [V('agario:c', 'known', null), V('agario:b', 'known', M(10, 0)), V('agario:e', 'known', M(20, 0)), V('agario:z', 'current', null), V('agario:a', 'known', M(10, 0)), V('agario:d', 'known', M(50, 200000))];
    const order = (desc: boolean): string => H.sortViews(views, 'pop', desc, now).map((v) => v.key.slice(7)).join('');
    check('123 view sort: the current arena first, then by population, unknown and old (d) last both ways, ties by arena key',
        order(true) === 'zeabcd' && order(false) === 'zabecd', order(true) + ' ' + order(false));

    /* the store */
    store.setItem('lmServerBrowser', '{not json');
    H.prefsReset();
    const recovered = H.prefsLoad();
    check('123 favourites store: unreadable data starts again (empty, the key removed)', recovered.favs.length === 0 && recovered.recent.length === 0 && store.getItem('lmServerBrowser') === null);
    const fav = (k: string, extra?: Record<string, unknown>): Record<string, unknown> => Object.assign({ k: 'agario:' + k, r: 'EU-London', m: ':ffa', l: '', t: 1 }, extra || {});
    const raw = {
        v: 1,
        favs: [fav('x.agar.io/?token=1'), fav('y.agar.io', { m: ':party' }), fav('q.agar.io', { r: 'not a region' }), fav('user@h.agar.io'),
            fav('w.agar.io', { l: '  <b>My</b>\u0007  arena‮ with a label much longer than thirty-two  ', nick: 'Bob', token: 'secret' })]
            .concat(Array.from({ length: 60 }, (_x, i) => fav('arena-' + i + '.agar.io'))),
        recent: Array.from({ length: 40 }, (_x, i) => ({ k: 'agario:r' + i + '.agar.io', r: 'EU-London', m: ':ffa', t: 5 })).concat([{ k: 'agario:r0.agar.io', r: 'EU-London', m: ':ffa', t: 5 }]),
        hist: { 'agario:h.agar.io': Array.from({ length: 30 }, (_x, i) => ({ t: 10 + i, o: i % 2 ? 'ok' : 'timeout', rtt: i === 1 ? 1e9 : 40, ip: '1.2.3.4' })) }
    };
    const clean = H.prefsSanitize(raw);
    const w = clean.favs[0];
    check('123 favourites store: 50 favourites, 30 recent, 20 samples; keys with a query, party mode, bad region or credentials dropped; label cleaned to 32; only k/r/m/l/t kept',
        clean.favs.length === 50 && clean.recent.length === 30 && clean.hist['agario:h.agar.io'].length === 20 &&
        w.k === 'agario:w.agar.io' && w.l === '<b>My</b> arena with a label muc' && Object.keys(w).join() === 'k,r,m,l,t' &&
        clean.hist['agario:h.agar.io'].every((s) => Object.keys(s).every((k) => k === 't' || k === 'o' || k === 'rtt') && (s.rtt === undefined || s.rtt <= 30000)) &&
        H.prefsSanitize({ v: 2, favs: [fav('ok.agar.io')] }).favs.length === 0,
        JSON.stringify([clean.favs.length, clean.recent.length, w]));

    /* the finder: current arena, a scan, recents, Party, joins */
    H.tick();
    let guard = 0;
    while (requests.length < 12 && guard++ < 20) env.flush();
    const list = B.lists.get('EU-London|:ffa');
    check('123 scan (the existing finder): at most 12 findServer requests, the arenas listed; no recent arena before connectionReady',
        requests.length > 0 && requests.length <= 12 && !!list && list.servers.has('arena-b.agar.io') && H.prefsLoad().recent.length === 0,
        requests.length + ' ' + (list ? Array.from(list.servers.keys()).join() : ''));
    (env.ctx.LMEvents as { emit(n: string, d?: unknown): void }).emit('connectionReady', {});
    const afterReady = H.prefsLoad();
    check('123 connectionReady: the arena you are on is the newest recent one with an ok sample (saved)',
        afterReady.recent.length === 1 && afterReady.recent[0].k === 'agario:arena-a.agar.io' && afterReady.hist['agario:arena-a.agar.io'][0].o === 'ok' &&
        (store.getItem('lmServerBrowser') || '').indexOf('arena-a') > 0);
    master.gameMode = ':party';
    H.tick();
    const partyReq = requests.length;
    check('123 Party: never scanned (no findServer, which would create a party)', B.scan() === false && requests.length === partyReq);
    master.gameMode = ':ffa';
    H.tick();
    living.n = 1;   /* P2 alive, P1 (legendmod.play) dead */
    const gen0 = master.connectionGeneration;
    const refused = B.join('arena-b.agar.io');
    check('123 join while P2 lives and P1 is dead: asks first; cancelled, nothing changes (no connect, same generation)',
        refused === false && confirms.length === 1 && connects.length === 0 && master.connectionGeneration === gen0);
    confirmAnswer = true;
    const joined = B.join('arena-b.agar.io');
    living.n = 0;
    const busy = B.join('arena-c.agar.io');
    (env.ctx.LMEvents as { emit(n: string, d?: unknown): void }).emit('connectionReady', {});   /* still arena-a */
    H.tick();
    const stillBusy = B.join('arena-c.agar.io');
    lm.ws = 'wss://arena-b.agar.io:443';
    (env.ctx.LMEvents as { emit(n: string, d?: unknown): void }).emit('connectionReady', {});
    H.tick();
    check('123 join: confirmed, one connect with a new generation; a second pick waits; another arena\'s connectionReady does not end it, its own does (recent: arena-b first)',
        joined && connects.join() === 'arena-b.agar.io:443@' + (gen0 + 1) && !busy && !stillBusy && H.prefsLoad().recent[0].k === 'agario:arena-b.agar.io',
        connects.join() + ' ' + JSON.stringify(H.prefsLoad().recent));
    const joinedC = B.join('arena-c.agar.io');
    master.connectionGeneration++;
    master._lmDirectGen = master.connectionGeneration;   /* a token / ?sip= join of the user (core.connect -> _lmSupersede) */
    H.tick();
    const hC = H.prefsLoad().hist['agario:arena-c.agar.io'];
    check('123 join superseded by a server picked since: dropped without a warning or a failure sample; the next pick is free',
        joinedC && warnings.length === 0 && !hC && B.join('arena-d.agar.io'), JSON.stringify([warnings, hC]));

    /* bh17: the wall clock set back a minute while that join runs: its negative age never passed the 15 s
     * timeout (no warning, and the join held the count refreshes back) until the clock caught up; the
     * timeout now starts again from then and comes 15 s later */
    {
        const realDate = env.ctx.Date as DateConstructor;
        let wall = realDate.now() - 60000;
        env.ctx.Date = class extends realDate { static override now(): number { return wall; } };
        const w0 = warnings.length;
        H.tick();
        const quietAtJump = warnings.length === w0;
        wall += 16000;
        H.tick();
        env.ctx.Date = realDate;
        check('bh17: a wall clock set back during a join restarts its 15 s timeout from then: no warning at the jump, the join-failed warning 16 s later',
            quietAtJump && warnings.length === w0 + 1 && warnings[w0].indexOf('game2.sbJoinFailed') === 0, JSON.stringify(warnings.slice(w0)));
    }

    /* counts refresh only while seen */
    lm.ws = 'wss://arena-b.agar.io:443';
    master.connectionGeneration++;
    master._lmDirectGen = master.connectionGeneration;
    H.tick();
    const entryC = list ? list.servers.get('arena-c.agar.io') : undefined;
    const vis = (env.doc._ls.visibilitychange || [])[0];
    if (entryC) entryC.lastAttempt = 0;
    hooks.menuVisibility({ visible: false });
    if (vis) vis();
    const hiddenAttempt = entryC ? entryC.lastAttempt : -1;
    hooks.menuVisibility({ visible: true });
    check('123 count refresh: none while the menu (and the Browse window) is hidden; showing the menu refreshes at once',
        !!entryC && !!vis && hiddenAttempt === 0 && entryC.lastAttempt > 0, hiddenAttempt + ' ' + (entryC ? entryC.lastAttempt : ''));
    /* a count in progress when the menu hides (Spectate): its spectator socket closes; probes run in a fake realm */
    const sockets: { url: string; readyState: number }[] = [];
    class FakeWs { url: string; readyState = 0; binaryType = ''; constructor(url: string) { this.url = url; sockets.push(this); } send(): void { } close(): void { this.readyState = 3; } }
    /* the fake element has no isConnected: each earlier count made another frame, the newest is the realm */
    const frames = (env.doc.documentElement.children as unknown as { id: string; isConnected?: boolean; contentWindow?: unknown }[]).filter((c) => c.id === 'lm-server-probe-frame');
    frames.forEach((f) => { f.isConnected = true; f.contentWindow = { WebSocket: FakeWs }; });
    const frame = frames.length ? frames[0] : null;
    Object.assign(master, { clientVersion: 31000, protocolVersion: 23 });
    if (list) list.servers.forEach((e) => { e.lastAttempt = 0; });
    (B as unknown as { refresh(): void }).refresh();
    const opened = sockets.length;
    hooks.menuVisibility({ visible: false });
    check('123 menu hidden while counts run: every open spectator socket of the finder is closed',
        !!frame && opened > 0 && sockets.every((s) => s.readyState === 3), opened + ' ' + JSON.stringify(sockets));
    hooks.menuVisibility({ visible: true });

    /* another tab stars an arena: this tab reads it again instead of saving its older copy over it */
    H.prefsLoad();
    const other = H.prefsSanitize({ v: 1, favs: [fav('other-tab.agar.io')], recent: [], hist: {} });
    store.setItem('lmServerBrowser', JSON.stringify(other));
    if (winLs.storage) winLs.storage({ key: 'lmServerBrowser' });
    check('123 favourites saved by another tab: read again (storage event), not overwritten by this tab\'s copy',
        !!winLs.storage && H.prefsLoad().favs.some((f) => f.k === 'agario:other-tab.agar.io'));

    check('123 closed Browse window: no element, timer or listener of its own (one 1 s tick, the load-time document listeners)',
        env.doc.getElementById('lm-sbv') === null && env.intervals.size === 1 && env.doc.listenerCount() === listenersAtLoad && listenersAtLoad === 2,
        env.intervals.size + ' ' + env.doc.listenerCount());
})();

/* #125 NET-04: the native ping's round trips (world/native-proto.js lmNativePingSent / lmNativePongRtt /
 * lmRttJitter): a bounded history of the last 16 per connection, its count and jitter; a duplicate,
 * unknown or old connection's pong adds no sample; a new connection starts an empty history. */
(function nativeRttHistory(): void {
    interface RttLm { _connectSeq: number; socket: object; _lmPingSamples?: number; _lmPingJitter?: number | null; _lmPingWait?: { hist?: number[] } }
    const np = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'native-proto.js'), 'utf8');
    const code = ['function lmNativePingSent(', 'function lmNativePingDrop(', 'function lmNativePongRtt(', 'function lmRttJitter(']
        .map((s) => differential.block(np, s) || '').join('\n');
    const f = new Function(code + '\nreturn { sent: lmNativePingSent, pong: lmNativePongRtt };')() as {
        sent(lm: RttLm, id: number, now: number): void;
        pong(lm: RttLm, p: { pingId?: number } | null, now: number): number | null;
    };
    const lm: RttLm = { _connectSeq: 1, socket: {} };
    const rt = (id: number, at: number, ms: number): number | null => { f.sent(lm, id, at); return f.pong(lm, { pingId: id }, at + ms); };
    rt(1, 0, 100); rt(2, 3000, 120); rt(3, 6000, 90);
    const three = [lm._lmPingSamples, lm._lmPingJitter];
    const dup = f.pong(lm, { pingId: 3 }, 9000), unknown = f.pong(lm, { pingId: 77 }, 9000);
    check('125 NET-04 round trips: 100, 120, 90 ms: 3 samples, jitter 25 ms; a duplicate or unknown pong adds none',
        three[0] === 3 && three[1] === 25 && dup === null && unknown === null && lm._lmPingSamples === 3, JSON.stringify(three));
    for (let i = 4; i < 30; i++) rt(i, i * 3000, 50);
    check('125 NET-04 history bounded: 16 samples kept, steady 50 ms: jitter 0',
        lm._lmPingSamples === 16 && !!lm._lmPingWait && !!lm._lmPingWait.hist && lm._lmPingWait.hist.length === 16 && lm._lmPingJitter === 0,
        JSON.stringify([lm._lmPingSamples, lm._lmPingJitter]));
    f.sent(lm, 40, 100000);
    lm.socket = {}; lm._connectSeq = 2;
    const stale = f.pong(lm, { pingId: 40 }, 100050);
    const fresh = rt(41, 101000, 70);
    check('125 NET-04 new connection: the old connection\'s pong is no sample; its history starts again (1 sample, no jitter)',
        stale === null && fresh === 70 && lm._lmPingSamples === 1 && lm._lmPingJitter === null,
        JSON.stringify([stale, fresh, lm._lmPingSamples, lm._lmPingJitter]));
})();

/* #137 gap 4: a free spectate follow passes to whoever eats the followed player (spectator/follow-target.js
 * _lmSpecCellEaten / _lmSpecCellPos / _lmSpecCellOf, the real code with a stub connection): an eat of a cell
 * while another of his is in view, a merge of his own cells, a Watch killer still waiting for its id and
 * another connection keep the follow; the eat of his last cell in view moves the follow to the eater, which
 * it then follows. The world update calls it for each eat (agar-world-updates.js _lmWuEatEvents). */
(function followPassesToEater(): void {
    interface FCell { id: number; nick: string; color: string; x: number; y: number; size: number; targetSize?: number; accID?: number; _lmCanonId?: number; removed?: boolean; isFood?: boolean; isVirus?: boolean; isEjected?: boolean }
    interface FRec { id?: number; nick: string; color?: string; x: number; y: number; mass: number; at: number; seq: number; next?: FRec | null; eater?: number }
    interface FLm {
        play: boolean; isFreeSpectate: boolean; _connectSeq: number; cells: FCell[]; indexedCells: Record<number, FCell>; ghostCells: unknown[];
        viewXTrue: number; viewYTrue: number; _lmSpecCell: FRec | null;
        _lmSpecCellPos(): FRec | null; _lmSpecCellEaten(eaterRawID: number, eaterID: FCell, victimID: FCell): void; _lmSpecCellOf(c: FCell): FRec;
    }
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const ft = sourceAst.symbols(rd('LMexpress/engine/core/spectator/follow-target.js'), 'follow-target.js');
    const methods = ['_lmSpecFree', '_lmSpecCellPos', '_lmSpecCellStop', '_lmSpecCellOf', '_lmSpecCellNear', '_lmSpecCellEaten', '_lmWatchKiller'].map((n) => ft.symbol(n)).join(',\n');
    const mk = (): FLm => {
        const proto = (new Function('lmGhostListExpired', 'lmGhostOfName', 'toastr', '_lmTH', 'window', 'lmMultiboxControlledPlayer', 'return ({' + methods + '});') as (...a: unknown[]) => object)(
            () => false, () => -1, { info() { } }, () => '', {}, () => 1);
        const L = Object.assign(Object.create(proto) as FLm, { play: false, isFreeSpectate: true, _connectSeq: 1, cells: [], indexedCells: {}, ghostCells: [], viewXTrue: 0, viewYTrue: 0, _lmSpecCell: null });
        return L;
    };
    const put = (L: FLm, c: FCell): FCell => { L.cells.push(c); L.indexedCells[c.id] = c; return c; };
    const eat = (L: FLm, eater: FCell, victim: FCell): void => { L._lmSpecCellEaten(eater.id, eater, victim); victim.removed = true; };
    /* following A (two cells sharing account identity), B eats one of them: A is still followed; then B eats the other: B is */
    {
        const L = mk();
        const a1 = put(L, { id: 1, nick: 'A', color: '#f00', x: 0, y: 0, size: 100, accID: 11 }), a2 = put(L, { id: 2, nick: 'A', color: '#f00', x: 300, y: 0, size: 100, accID: 11 });
        const b = put(L, { id: 3, nick: 'B', color: '#00f', x: 1000, y: 500, size: 300, accID: 22 });
        L._lmSpecCell = L._lmSpecCellOf(a1);
        eat(L, b, a1);
        const p1 = L._lmSpecCellPos();
        const keptA = !!p1 && p1.nick === 'A' && p1.x === 300 && !p1.next;
        eat(L, b, a2);
        const p2 = L._lmSpecCellPos(), p2x = p2 ? p2.x : NaN;
        b.x = 1200; b.y = 600;
        const p3 = L._lmSpecCellPos();
        check('137 gap 4 following A: an eat of one of his cells keeps A; the eat of his last cell in view passes the follow to the eater B, which is then followed',
            keptA && !!p2 && p2.nick === 'B' && p2.color === '#00f' && p2x === 1000 && !!p3 && p3.nick === 'B' && p3.x === 1200 && p3.y === 600 && L._lmSpecCell === p3,
            JSON.stringify([p1, p2, p3]));
    }
    /* a merge of his own cells, a Watch killer still waiting for its id, another connection, and playing: no pass */
    {
        const L = mk();
        const a1 = put(L, { id: 1, nick: 'A', color: '#f00', x: 0, y: 0, size: 100 }), a2 = put(L, { id: 2, nick: 'A', color: '#f00', x: 50, y: 0, size: 150 });
        L._lmSpecCell = L._lmSpecCellOf(a1);
        eat(L, a2, a1);
        const merged = L._lmSpecCell.next == null && (L._lmSpecCellPos() || { nick: '' }).nick === 'A';
        const L2 = mk();
        const k1 = put(L2, { id: 5, nick: 'K', color: '#0f0', x: 0, y: 0, size: 100 }), e2 = put(L2, { id: 6, nick: 'E', color: '#00f', x: 0, y: 0, size: 200 });
        L2._lmSpecCell = { id: 99, nick: 'K', x: 0, y: 0, mass: 0, at: Date.now(), seq: 1 };
        L2._lmSpecCellEaten(e2.id, e2, k1);
        const waiting = L2._lmSpecCell.next == null;
        const L3 = mk();
        const c1 = put(L3, { id: 7, nick: 'C', color: '#f00', x: 0, y: 0, size: 100 }), d1 = put(L3, { id: 8, nick: 'D', color: '#00f', x: 0, y: 0, size: 200 });
        L3._lmSpecCell = L3._lmSpecCellOf(c1); L3._connectSeq = 2;
        L3._lmSpecCellEaten(d1.id, d1, c1);
        const otherConn = L3._lmSpecCell.next == null;
        L3._connectSeq = 1; L3.play = true;
        L3._lmSpecCellEaten(d1.id, d1, c1);
        const playing = L3._lmSpecCell.next == null;
        check('137 gap 4 no pass: a merge of his own cells, a Watch killer waiting for its id, another connection, playing',
            merged && waiting && otherConn && playing, JSON.stringify([merged, waiting, otherConn, playing]));
    }
    /* the eater left the view in the same update: followed by its nick and colour from where it ate */
    {
        const L = mk();
        const a1 = put(L, { id: 1, nick: 'A', color: '#f00', x: 0, y: 0, size: 100 });
        const b = put(L, { id: 3, nick: 'B', color: '#00f', x: 700, y: 100, size: 300 });
        L._lmSpecCell = L._lmSpecCellOf(a1);
        eat(L, b, a1);
        b.removed = true; delete L.indexedCells[3];
        const p = L._lmSpecCellPos();
        check('137 gap 4 the eater gone from view in the same update: followed by nick and colour from where it ate',
            !!p && p.nick === 'B' && p.color === '#00f' && p.x === 700 && p.y === 100, JSON.stringify(p));
    }
    /* #134 LM-B01: another player of the same nick and colour (far away, nearby, or overlapping) is not
     * summed with the one followed; genuine splits & matching accID ARE followed, his spot held when his
     * cells are gone, and the eat of his last cell passes to the eater despite nearby clones */
    {
        const L = mk();
        const a1 = put(L, { id: 1, nick: 'S', color: '#f00', x: 1000, y: 1000, size: 100 });
        put(L, { id: 2, nick: 'S', color: '#f00', x: 1500, y: 1000, size: 100 });
        put(L, { id: 3, nick: 'S', color: '#f00', x: 5000, y: 1000, size: 100 });
        L._lmSpecCell = L._lmSpecCellOf(a1);
        const pNearby = L._lmSpecCellPos(), atNearby = pNearby ? [pNearby.x, pNearby.y, pNearby.mass] : null;
        /* Distinct overlapping cell of same nick/color must not double mass */
        const LOverlap = mk();
        const o1 = put(LOverlap, { id: 10, nick: 'S', color: '#f00', x: 1000, y: 1000, size: 100 });
        put(LOverlap, { id: 11, nick: 'S', color: '#f00', x: 1000, y: 1000, size: 100 });
        LOverlap._lmSpecCell = LOverlap._lmSpecCellOf(o1);
        const pOverlap = LOverlap._lmSpecCellPos(), atOverlap = pOverlap ? [pOverlap.x, pOverlap.y, pOverlap.mass] : null;
        /* Genuine split: tracked cell shrinks and child appears -> tracked together; then both gone -> spot held */
        a1.size = 70;
        const splitChild = put(L, { id: 12, nick: 'S', color: '#f00', x: 1300, y: 1000, size: 70 });
        const pSplit = L._lmSpecCellPos(), at1 = pSplit ? [pSplit.x, pSplit.y] : null;
        a1.removed = true; splitChild.removed = true;
        const p2 = L._lmSpecCellPos(), at2 = p2 ? [p2.x, p2.y] : null;
        const L2 = mk();
        const b1 = put(L2, { id: 1, nick: 'S', color: '#f00', x: 1000, y: 1000, size: 100 }), e = put(L2, { id: 4, nick: 'E', color: '#00f', x: 1000, y: 1000, size: 300 });
        put(L2, { id: 3, nick: 'S', color: '#f00', x: 5000, y: 1000, size: 100 });
        L2._lmSpecCell = L2._lmSpecCellOf(b1);
        eat(L2, e, b1);
        const passed = !!L2._lmSpecCell.next && L2._lmSpecCell.next.nick === 'E';
        /* Partial multi-cell split without accID (3rd cell splits while total mass stays > 78% of prevMass) */
        const LP = mk();
        const pc1 = put(LP, { id: 101, nick: 'P', color: '#0f0', x: 0, y: 0, size: 200 });
        LP._lmSpecCell = LP._lmSpecCellOf(pc1);
        pc1.size = 173; const pc2 = put(LP, { id: 102, nick: 'P', color: '#0f0', x: 100, y: 0, size: 100 });
        LP._lmSpecCellPos();
        pc2.size = 70; put(LP, { id: 103, nick: 'P', color: '#0f0', x: 200, y: 0, size: 70 });
        const pMultiSplit = LP._lmSpecCellPos();
        const partialOk = !!pMultiSplit && Math.round(pMultiSplit.x) === 37 && ((pMultiSplit as { cellIds?: Record<number, number> }).cellIds?.[103] === 1);
        /* 64-bit unit IDs & _lmCanonId namespace separation in obsKey */
        const LObs = mk();
        const oc1 = put(LObs, { id: 0x100000001, _lmCanonId: 5, nick: 'O', color: '#0af', x: 0, y: 0, size: 100, accID: 99 });
        put(LObs, { id: 5, nick: 'O', color: '#0af', x: 300, y: 0, size: 100, accID: 99 });
        put(LObs, { id: 0x200000001, nick: 'O', color: '#0af', x: 600, y: 0, size: 100, accID: 99 });
        LObs._lmSpecCell = LObs._lmSpecCellOf(oc1);
        const pObs = LObs._lmSpecCellPos();
        const obsOk = !!pObs && pObs.mass === 300 && Math.round(pObs.x) === 300;
        check('134 LM-B01 nearby/overlapping same nick+color distinct players not summed; genuine & partial splits followed, obsKey preserves 64-bit/canon IDs, spot held & eat passes',
            JSON.stringify(atNearby) === '[1000,1000,100]' && JSON.stringify(atOverlap) === '[1000,1000,100]' &&
            JSON.stringify(at1) === '[1150,1000]' && JSON.stringify(at2) === '[1150,1000]' && passed && partialOk && obsOk,
            JSON.stringify([atNearby, atOverlap, at1, at2, passed, partialOk, obsOk]));
    }
    /* #134 LM-B01 split while the sizes animate: the split packet halves the followed cell's targetSize and adds
     * the piece, but its drawn size shrinks over the animation (cell-motion moveCell), so a follow sample right
     * after the packet sees it at 96 of 100: the piece is his (by the server's sizes) and stays followed */
    {
        const L = mk();
        const s1 = put(L, { id: 30, nick: 'T', color: '#0f0', x: 1000, y: 1000, size: 100, targetSize: 100 });
        L._lmSpecCell = L._lmSpecCellOf(s1);
        L._lmSpecCellPos();
        s1.targetSize = 70; s1.size = 96;
        put(L, { id: 31, nick: 'T', color: '#0f0', x: 1300, y: 1000, size: 70, targetSize: 70 });
        const pAnim = L._lmSpecCellPos(), animX = pAnim ? pAnim.x : 0, ids = L._lmSpecCell ? (L._lmSpecCell as FRec & { cellIds?: Record<number, number> }).cellIds : undefined;
        const tracked = !!(ids && ids[31]);
        s1.size = 70;
        const pDone = L._lmSpecCellPos(), atDone = pDone ? [pDone.x, pDone.y] : null;
        check('134 LM-B01 a split seen while the followed cell still shrinks (drawn size 96, server size 70): the piece is followed with him',
            animX > 1000 && tracked && JSON.stringify(atDone) === '[1150,1000]', JSON.stringify([animX, tracked, atDone]));
    }
    /* #134 LM-B36 & B01 residuals: reversed duplicate canonical copy order [id8/canon10, tracked id7/canon10]
     * keeps follow alive; canonical twin handover preserves follow; foreignIds victim does not pass on eat;
     * all-new unrelated cells when trackedCount=0 do not get certified without lineage. */
    {
        /* 1) LM-B36 reversed duplicate order */
        const LB = mk();
        const id7 = put(LB, { id: 7, _lmCanonId: 10, nick: 'D', color: '#f0f', x: 1000, y: 1000, size: 100 });
        const id8 = put(LB, { id: 8, _lmCanonId: 10, nick: 'D', color: '#f0f', x: 1000, y: 1000, size: 100 });
        LB._lmSpecCell = LB._lmSpecCellOf(id7);
        id7.x = 1400; id8.x = 1400;
        LB.cells = [id8, id7]; // reversed: untracked duplicate comes first
        const pRev = LB._lmSpecCellPos();
        const revOk = !!pRev && pRev.x === 1400 && pRev.mass === 100;
        /* Twin handover when raw id7 disappears */
        id7.removed = true;
        id8.x = 1550;
        const pTwin = LB._lmSpecCellPos();
        const twinOk = !!pTwin && pTwin.x === 1550 && pTwin.mass === 100;
        /* 2) B01 residual 1 & 2: foreignIds victim cannot transfer eat when target missing; all-new IDs held */
        const LF = mk();
        const real1 = put(LF, { id: 1, nick: 'X', color: '#0ff', x: 1000, y: 1000, size: 100 });
        const foreign2 = put(LF, { id: 2, nick: 'X', color: '#0ff', x: 1200, y: 1000, size: 100 });
        const killer9 = put(LF, { id: 9, nick: 'Other', color: '#ff0', x: 1200, y: 1000, size: 300 });
        LF._lmSpecCell = LF._lmSpecCellOf(real1);
        LF._lmSpecCellPos(); // marks id=2 in foreignIds
        real1.removed = true; delete LF.indexedCells[1];
        LF._lmSpecCellEaten(killer9.id, killer9, foreign2);
        const noForeignPass = LF._lmSpecCell.next == null;
        put(LF, { id: 8, nick: 'X', color: '#0ff', x: 1100, y: 1000, size: 70 });
        put(LF, { id: 19, nick: 'X', color: '#0ff', x: 900, y: 1000, size: 70 });
        const pHold = LF._lmSpecCellPos();
        const holdNoLineage = !!pHold && pHold.x === 1000 && pHold.y === 1000 && pHold.mass === 100;
        check('134 LM-B36 & B01 residuals: reversed canonical duplicate order + twin handover stay followed; foreign eat & unverified fresh pieces rejected',
            revOk && twinOk && noForeignPass && holdNoLineage,
            JSON.stringify([revOk, twinOk, noForeignPass, holdNoLineage]));
    }
    /* #135 LM-B37, LM-B38 & B01 canonical handover / accID residuals */
    {
        /* LM-B37: temporarily unobserved split piece rejoins cleanly within window instead of being marked foreign */
        const L37 = mk();
        const r1 = put(L37, { id: 1, nick: 'G', color: '#0f0', x: 1000, y: 1000, size: 100 });
        L37._lmSpecCell = L37._lmSpecCellOf(r1);
        L37._lmSpecCellPos();
        r1.size = 70;
        const r4 = put(L37, { id: 4, nick: 'G', color: '#0f0', x: 1100, y: 1000, size: 70 });
        const pSplit37 = L37._lmSpecCellPos(), splitMass37 = pSplit37 ? pSplit37.mass : 0;
        /* Temporarily out of view (removed from cs and indexedCells, NOT marked removed=true) */
        L37.cells = [r1]; L37.indexedCells = { 1: r1 };
        const pOut37 = L37._lmSpecCellPos(), outMass37 = pOut37 ? pOut37.mass : 0;
        /* Returns unchanged while surviving r1 never shrank */
        L37.cells = [r1, r4]; L37.indexedCells = { 1: r1, 4: r4 };
        const pBack37 = L37._lmSpecCellPos();
        const b37Ok = splitMass37 === 98 && outMass37 === 49 &&
            !!pBack37 && pBack37.mass === 98 && pBack37.x === 1050;

        /* LM-B38: disappearing tracked piece must NOT supply split budget for an unrelated incoming cell */
        const L38 = mk();
        const c1 = put(L38, { id: 1, nick: 'H', color: '#00f', x: 1000, y: 1000, size: 100 });
        L38._lmSpecCell = L38._lmSpecCellOf(c1);
        L38._lmSpecCellPos();
        c1.size = 70;
        put(L38, { id: 2, nick: 'H', color: '#00f', x: 1100, y: 1000, size: 70 });
        L38._lmSpecCellPos();
        c1.size = 200;
        L38._lmSpecCellPos();
        const c3 = { id: 3, nick: 'H', color: '#00f', x: 1200, y: 1000, size: 70 };
        L38.cells = [c1, c3]; L38.indexedCells = { 1: c1, 3: c3 };
        const p38 = L38._lmSpecCellPos();
        const b38Ok = !!p38 && p38.mass === 400 && p38.x === 1000 &&
            !(p38 as FRec & { cellIds?: Record<number, number> }).cellIds?.[3];

        /* B01 residual: canonical copy handover without size loss must NOT admit nearby small stranger,
         * and temporary absence of accID on a previously tracked cell preserves tracking */
        const LCh = mk();
        const o7 = put(LCh, { id: 7, _lmCanonId: 10, nick: 'C', color: '#fa0', x: 1000, y: 1000, size: 100 });
        const o8 = { id: 8, _lmCanonId: 10, nick: 'C', color: '#fa0', x: 1000, y: 1000, size: 100 };
        const o9 = { id: 9, nick: 'C', color: '#fa0', x: 1200, y: 1000, size: 50 };
        LCh._lmSpecCell = LCh._lmSpecCellOf(o7);
        LCh._lmSpecCellPos();
        LCh.cells = [o8, o9]; LCh.indexedCells = { 8: o8, 9: o9 };
        const pCh = LCh._lmSpecCellPos();
        const chOk = !!pCh && pCh.mass === 100 && pCh.x === 1000;

        const LAcc = mk();
        const a10 = put(LAcc, { id: 10, nick: 'A', color: '#0af', x: 500, y: 500, size: 100, accID: 77 });
        LAcc._lmSpecCell = LAcc._lmSpecCellOf(a10);
        LAcc._lmSpecCellPos();
        delete a10.accID;
        a10.x = 600;
        const pAcc = LAcc._lmSpecCellPos();
        const accOk = !!pAcc && pAcc.x === 600 && pAcc.mass === 100;

        check('135 LM-B37, LM-B38 & B01 residuals: temporarily unseen split piece rejoins; missing piece supplies no fake split budget; canonical handover & transient accID drop behave safely',
            b37Ok && b38Ok && chOk && accOk,
            JSON.stringify([b37Ok, b38Ok, chOk, accOk, pBack37, p38, pCh, pAcc]));
    }
    /* #134 LM-B02: Watch killer waits up to 4 s for exact killer cell id; a fresh ghost steers provisionally
     * without refreshing t.at or outliving the hard 4 s acquisition deadline */
    {
        const b02Proto = (new Function('lmGhostListExpired', 'lmGhostOfName', 'toastr', '_lmTH', 'window', 'lmMultiboxControlledPlayer', 'return ({' + methods + '});') as (...a: unknown[]) => object)(
            () => false,
            (lm: { ghostCells: Array<{ nick?: string }> }, nick: string) => {
                const matches = lm.ghostCells.map((g, i) => g.nick === nick ? i : -1).filter((i) => i >= 0);
                return matches.length === 1 ? matches[0] : matches.length > 1 ? -2 : -1;
            },
            { info() { } }, () => '', {}, () => 1);
        const L = Object.assign(Object.create(b02Proto), {
            play: false, isFreeSpectate: true, _connectSeq: 1, cells: [], indexedCells: {}, ghostCells: [], viewXTrue: 0, viewYTrue: 0, _lmSpecCell: null,
            isSpectateEnabled: true, _lmKiller: { nick: 'K', mass: 100, cellId: 21, at: Date.now() },
            sendSpectate() { }, sendFreeSpectate() { this.isFreeSpectate = true; }
        }) as FLm & { _lmKiller: { nick: string; mass: number; cellId: number; at: number }; isSpectateEnabled: boolean; ghostCells: { nick: string; x: number; y: number; mass?: number }[]; _lmWatchKiller(): boolean };
        put(L, { id: 20, nick: 'K', color: '#0f0', x: 4000, y: 0, size: 400 });
        const started = L._lmWatchKiller(), waiting = !!L._lmSpecCell && L._lmSpecCell.id === 21;
        const initAt = L._lmSpecCell ? L._lmSpecCell.at : 0;
        const p1 = L._lmSpecCellPos(), at1 = p1 ? [p1.x, p1.y] : null;
        /* Fresh ghost within 4s moves provisionally without extending t.at or clearing t.id */
        L.ghostCells = [{ nick: 'K', x: 7000, y: 500, mass: 120 }];
        const pGhost = L._lmSpecCellPos() as (FLm['_lmSpecCell'] & { provisional?: boolean }) | null;
        const provOk = !!pGhost && pGhost.x === 7000 && pGhost.id === 21 && pGhost.at === initAt && pGhost.provisional === true;
        /* Simulate elapsed > 4s even while ghost still exists -> expires cleanly */
        if (L._lmSpecCell) (L._lmSpecCell as { startedAt?: number; at: number }).startedAt = Date.now() - 5000;
        const pExpired = L._lmSpecCellPos();
        const expiredOk = pExpired === null && L._lmSpecCell === null;
        /* Restart Watch killer and let exact killer id 21 appear -> confirmed */
        L._lmWatchKiller();
        put(L, { id: 21, nick: 'K', color: '#0f0', x: 300, y: 200, size: 100 });
        const p2 = L._lmSpecCellPos(), at2 = p2 ? [p2.x, p2.y, p2.id || 0] : null;
        check('134 LM-B02 Watch killer: ignores other nick cell, provisional ghost leaves t.at immutable & expires at 4s, exact id confirms (' + [started, waiting, provOk, expiredOk].join() + ')',
            started && waiting && provOk && expiredOk && JSON.stringify(at1) === '[0,0]' && JSON.stringify(at2) === '[300,200,0]', JSON.stringify([started, waiting, provOk, expiredOk, at1, at2]));
    }
    /* #146 LM-B52 (pass 14a): Watch killer follows only when free spectate really started, on the connection
     * and death the killer is of (a menu callback that connected again leaves him) */
    {
        type WkLm = FLm & { _lmKiller: unknown; isSpectateEnabled: boolean; _lmWatchKiller(): boolean };
        const wkRun = (freeOk: boolean, onSpectate: ((L: WkLm) => void) | null): { r: boolean; spec: unknown; sends: string[] } => {
            const sends: string[] = [];
            let L: WkLm | null = null;
            const app = { onSpectate() { if (onSpectate && L) onSpectate(L); } };
            const win = onSpectate ? { application: app } : {};
            const proto = (new Function('lmGhostListExpired', 'lmGhostOfName', 'toastr', '_lmTH', 'window', 'lmMultiboxControlledPlayer', 'application', '$', 'return ({' + methods + '});') as (...a: unknown[]) => object)(
                () => false, () => -1, { info() { } }, () => '', win, () => 1, app, () => ({ is: () => true }));
            L = Object.assign(Object.create(proto), {
                play: false, isFreeSpectate: false, _connectSeq: 1, cells: [], indexedCells: {}, ghostCells: [], viewXTrue: 0, viewYTrue: 0, _lmSpecCell: null,
                isSpectateEnabled: true, _lmKiller: { nick: 'K', mass: 100, cellId: 21, at: Date.now() },
                sendSpectate() { sends.push('1'); },
                sendFreeSpectate(this: WkLm) { sends.push('18@' + this._connectSeq); if (!freeOk) return false; this.isFreeSpectate = true; return true; }
            }) as WkLm;
            const r = L._lmWatchKiller();
            return { r, spec: L._lmSpecCell, sends };
        };
        const ok = wkRun(true, null), refused = wkRun(false, null), moved = wkRun(true, (L) => { L._connectSeq = 2; });
        check('#146 LM-B52 (pass 14a) Watch killer: a refused free spectate follows nothing (false, card stays); a callback that moved to another connection leaves the old killer; a sent one follows',
            ok.r === true && !!ok.spec && refused.r === false && refused.spec === null && moved.r === false && moved.spec === null && moved.sends.length === 0,
            JSON.stringify({ ok, refused, moved }));

        /* RA-07-02 + RA-07-03: delayed stale ic rejection, immediate Watch Killer replaced ic0 fallback,
         * and refused World Spectate exit blocking phase 2 */
        {
            const mbGen = (c: { _lmGen?: number }, lm: { _connectSeq: number }) => !c._lmGen || c._lmGen === lm._connectSeq;
            const pProto = (new Function('lmGhostListExpired', 'lmGhostOfName', 'toastr', '_lmTH', 'window', '_lmMbGenCurrent', 'lmMultiboxControlledPlayer', 'application', '$', 'return ({' + methods + '});') as (...a: unknown[]) => object)(
                () => false, () => -1, { info() { } }, () => '', { _lmMbGenCurrent: mbGen }, mbGen, () => 1, { onSpectate() { } }, () => ({ is: () => false }));
            const staleIc = { id: 21, nick: 'K', color: '#f00', x: 100, y: 100, size: 100, _lmGen: 1, _lmCanonId: 999 };
            const freshK = { id: 22, nick: 'K', color: '#f00', x: 500, y: 500, size: 100, _lmGen: 2, _lmCanonId: 999 };
            const dl = Object.assign(Object.create(pProto), {
                play: false, isFreeSpectate: true, _connectSeq: 2, cells: [freshK], indexedCells: { 21: staleIc, 22: freshK },
                ghostCells: [], viewXTrue: 0, viewYTrue: 0, _lmSpecCell: { id: 21, nick: 'K', anyColor: true, x: 0, y: 0, mass: 100, at: Date.now(), startedAt: Date.now(), wait: 4000, seq: 2 }
            }) as FLm & { _lmSpecCell: { id?: number; liveMassAt?: number } | null };
            dl._lmSpecCellPos();
            const delayedRejected = !!dl._lmSpecCell && dl._lmSpecCell.id === 21 && dl._lmSpecCell.liveMassAt === undefined;

            let repCb = false;
            const icOrig = { id: 50, nick: 'K', color: '#f00', x: 400, y: 400, size: 100, _lmGen: 1 };
            const icRep = { id: 50, nick: 'K', color: '#f00', x: 900, y: 900, size: 120, _lmGen: 1 };
            let curLm: WkLm | null = null;
            const repApp = { onSpectate() { repCb = true; if (curLm) (curLm.indexedCells as Record<number, unknown>)[50] = icRep; } };
            const repProto = (new Function('lmGhostListExpired', 'lmGhostOfName', 'toastr', '_lmTH', 'window', '_lmMbGenCurrent', 'lmMultiboxControlledPlayer', 'application', '$', 'return ({' + methods + '});') as (...a: unknown[]) => object)(
                () => false, () => -1, { info() { } }, () => '', { application: repApp, _lmMbGenCurrent: mbGen }, mbGen, () => 1, repApp, () => ({ is: () => true }));
            curLm = Object.assign(Object.create(repProto), {
                play: false, isFreeSpectate: false, _connectSeq: 1, cells: [icRep], indexedCells: { 50: icOrig },
                ghostCells: [], viewXTrue: 0, viewYTrue: 0, _lmSpecCell: null, isSpectateEnabled: true,
                _lmKiller: { nick: 'K', mass: 100, cellId: 50, at: Date.now() },
                sendSpectate() { return true; }, sendFreeSpectate(this: WkLm) { this.isFreeSpectate = true; return true; }
            }) as WkLm;
            const repWk = curLm._lmWatchKiller();
            const replacedWaits = repCb && repWk && !!curLm._lmSpecCell && curLm._lmSpecCell.id === 50;

            let freeCalled = 0;
            const worldRefuse = Object.assign(Object.create(repProto), {
                play: false, isFreeSpectate: false, _isWorldSpectating: true, _connectSeq: 1, cells: [], indexedCells: {},
                ghostCells: [], viewXTrue: 0, viewYTrue: 0, _lmSpecCell: null, isSpectateEnabled: true,
                _lmKiller: { nick: 'K', mass: 100, cellId: 50, at: Date.now() },
                sendSpectate() { return false; }, sendFreeSpectate() { freeCalled++; return true; }
            }) as WkLm & { _lmSpecFree(): boolean };
            const wkWorldBlocked = worldRefuse._lmWatchKiller() === false && worldRefuse._lmSpecFree() === false && freeCalled === 0;
            check('#146 RA-07-02 / RA-07-03: stale ic waits, replaced ic0 falls back to waiting id, refused World Spectate blocks phase 2',
                delayedRejected && replacedWaits && wkWorldBlocked, JSON.stringify({ delayedRejected, replacedWaits, wkWorldBlocked, freeCalled }));
        }
    }
    const wu = rd('LMexpress/engine/core/world/agar-world-updates.js');
    check('137 gap 4 the world update reports each eat of another player\'s cell to the follow (_lmWuEatEvents calls _lmSpecCellEaten)',
        /_lmWuEatEvents\([^)]*\)\s*\{(?:(?!\n {8}\},)[\s\S])*?this\._lmSpecCellEaten\(eaterRawID, eaterID, victimID\)[\s\S]*?\n {8}\},/.test(wu));
    /* camera: the clock set back (Date.now earlier than the follow's stamps) restarts the follow's windows
     * from now: the spot of a player out of view was held, and Watch killer waited for an id, for as long
     * as the clock went back (an hour back: an hour on an empty spot) instead of 2 s / 4 s */
    {
        let clock = 10000000;
        const proto = (new Function('lmGhostListExpired', 'lmGhostOfName', 'toastr', '_lmTH', 'window', 'lmMultiboxControlledPlayer', 'Date', 'return ({' + methods + '});') as (...a: unknown[]) => object)(
            () => false, () => -1, { info() { } }, () => '', {}, () => 1, { now: () => clock });
        const mkD = (): FLm => Object.assign(Object.create(proto) as FLm, { play: false, isFreeSpectate: true, _connectSeq: 1, cells: [], indexedCells: {}, ghostCells: [], viewXTrue: 0, viewYTrue: 0, _lmSpecCell: null });
        const L = mkD();
        const a = put(L, { id: 1, nick: 'A', color: '#f00', x: 0, y: 0, size: 100 });
        L._lmSpecCell = L._lmSpecCellOf(a);
        a.removed = true; L.cells.length = 0; delete L.indexedCells[1];
        clock -= 3600000;
        const heldBack = L._lmSpecCellPos() !== null;
        clock += 2100;
        const holdEnds = L._lmSpecCellPos() === null && L._lmSpecCell === null;
        const K = mkD();
        K._lmSpecCell = { id: 99, nick: 'K', x: 0, y: 0, mass: 0, at: clock, seq: 1 };
        (K._lmSpecCell as FRec & { startedAt?: number; wait?: number }).startedAt = clock;
        (K._lmSpecCell as FRec & { startedAt?: number; wait?: number }).wait = 4000;
        clock -= 3600000;
        const waitBack = K._lmSpecCellPos() !== null;
        clock += 4100;
        const waitEnds = K._lmSpecCellPos() === null && K._lmSpecCell === null;
        check('camera: a clock set back an hour: a followed player out of view is held 2 s from then, a Watch killer waits 4 s from then (not an hour)',
            heldBack && holdEnds && waitBack && waitEnds, JSON.stringify({ heldBack, holdEnds, waitBack, waitEnds }));
    }
})();

/* #134 LM-B17: _lmSpecFree (spectator/follow-target.js, the real method) refuses a new follow while a multibox
 * unit has the focus or steers, in free spectate too (the leaderboard click, the next-top hotkey and a cell
 * pick ask it); with P1 in control free spectate still answers true and the follow camera still switches. */
(function specFreeRefusedWhileUnitControlled(): void {
    interface SLm { play: boolean; isFreeSpectate: boolean; isSpectateEnabled: boolean; _isWorldSpectating: boolean; sent: string[]; sendSpectate(): void; sendFreeSpectate(): void; _lmSpecFree(): boolean }
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const ft = sourceAst.symbols(rd('LMexpress/engine/core/spectator/follow-target.js'), 'follow-target.js');
    let controlled = 1, steers = false;
    const proto = (new Function('lmMultiboxControlledPlayer', 'lmMbSteersLiving', 'return ({' + ft.symbol('_lmSpecFree') + '});') as (...a: unknown[]) => object)(
        () => controlled, () => steers);
    const mk = (free: boolean, spect: boolean): SLm => Object.assign(Object.create(proto) as SLm, {
        play: false, isFreeSpectate: free, isSpectateEnabled: spect, _isWorldSpectating: false, sent: [] as string[],
        sendSpectate(this: SLm) { this.sent.push('spectate'); },
        sendFreeSpectate(this: SLm) { this.sent.push('free'); this.isFreeSpectate = true; }
    });
    controlled = 1; steers = false;
    check('134 B17 P1 in control: free spectate answers true', mk(true, true)._lmSpecFree() === true);
    const sw = mk(false, true);
    check('134 B17 P1 in control: the follow camera switches to free spectate', sw._lmSpecFree() === true && sw.sent.join() === 'free', sw.sent.join());
    controlled = 2;
    check('134 B17 P2 has the focus: refused in free spectate', mk(true, true)._lmSpecFree() === false);
    const no = mk(false, true);
    check('134 B17 P2 has the focus: no switch from the follow camera', no._lmSpecFree() === false && no.sent.length === 0, no.sent.join());
    controlled = 1; steers = true;
    check('134 B17 a living unit steers: refused in free spectate', mk(true, true)._lmSpecFree() === false);
})();

/* #137 gap 14: the minimap's "what each connection sees" (app/app-minimap.js _lmMmViews) and the shared view list
 * of Show viewports (render/render-2d-map.js _lmEachView, the real code with stub connections): P1's food box,
 * a unit's box, a settled spectator view and a stale one (left out of the minimap) are listed once each with
 * their kind; the minimap fills the current ones faintly in one path, clamped to the map area, gathers them at
 * most every 250 ms (and on a connection change), at most 32 of them. */
(function miniMapConnectionViews(): void {
    interface VCall { name: string; b: number[]; kind: number }
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const mapAst = sourceAst.symbols(rd('LMexpress/engine/core/render/render-2d-map.js'), 'render-2d-map.js');
    const LMs = { play: true, srvViewMinX: -100, srvViewMinY: -50, srvViewMaxX: 100, srvViewMaxY: 50, foodMulti: [], multiBoxPlayerExists: true, _lmBorderKX: 1, _lmBorderKY: 1 };
    const spect = (number: number, stale: boolean, rect: number[]) => ({
        number, staticX: 0, staticY: 0, _lmTileArrived: () => true, _lmFeedOk: () => true, _lmFresh: () => !stale, _lmCoverageOk: () => true,
        _lmServerViewDisplay: (out: number[]) => { for (let q = 0; q < 4; q++) out[q] = rect[q]; return out; }
    });
    const unit = { number: 2, player: true, active: true, playerCellIDs: [9], playerX: 500, playerY: 500, playerSize: 100 };
    const win = { spects: [unit, spect(16, false, [1000, 1000, 3000, 2000]), spect(17, true, [-3000, -3000, -1000, -2000])], lmServerViewSize: () => [400, 200], lmPlayerViewScale: () => 1 };
    const R = (new Function('LM', 'legendmod', 'window', 'defaultSettings', 'lmMbMainHeld', 'lmMbSlotColor', 'lmMbSlotOf', 'lmSrcContributes', 'spects',
        'return ({' + mapAst.symbol('_lmEachView') + ',\n' + mapAst.symbol('_lmConnFoodBoxes') + '});') as (...a: unknown[]) => { _lmEachView(emit: (...a: unknown[]) => void): void })(
        LMs, LMs, win, { bordersColor: '#fff' }, () => false, () => '#0f0', () => 2, () => true, undefined);
    const calls: VCall[] = [];
    R._lmEachView((name: unknown, x0: unknown, y0: unknown, x1: unknown, y1: unknown, _c: unknown, kind: unknown) => { calls.push({ name: String(name), b: [Number(x0), Number(y0), Number(x1), Number(y1)], kind: Number(kind) }); });
    const names = calls.map((c) => c.name + ':' + c.kind).join(',');
    check('137 gap 14 _lmEachView lists P1, a unit (estimated view), a settled spectator (kind 1) and a stale one (kind 2), once each',
        names === 'P1:0,P2 est.:0,Viewport# 16:1,Viewport# 17 stale:2' && calls[1].b.join() === '300,400,700,600', names + ' ' + JSON.stringify(calls[1]));

    const appAst = sourceAst.symbols(rd('LMexpress/engine/core/app/app-minimap.js'), 'app-minimap.js');
    let gathers = 0, boxes: VCall[] = calls;
    const drawRender = { _lmEachView(emit: (...a: unknown[]) => void) { gathers++; for (const c of boxes) emit(c.name, c.b[0], c.b[1], c.b[2], c.b[3], '#fff', c.kind); } };
    const LMa = { _connectSeq: 1 };
    let clock = 10000;
    const A = (new Function('LM', 'drawRender', 'defaultSettings', 'Date', 'return ({' + appAst.symbol('_lmMmViews') + '});') as (...a: unknown[]) => { _lmMmViews(ctx: unknown, r: number, l: number, n: number, o: number): void })(
        LMa, drawRender, { miniMapSectorsColor: '#abcdef' }, { now: () => clock });
    const ops: string[] = [];
    const ctx = {
        fillStyle: '', globalAlpha: 1,
        beginPath() { ops.push('begin'); }, rect(x: number, y: number, w: number, h: number) { ops.push('rect ' + [x, y, w, h].map((v) => Math.round(v)).join(' ')); },
        fill() { ops.push('fill ' + this.fillStyle + ' ' + this.globalAlpha); }
    };
    /* the map 7000 x 7000 centred (offset 3500), 140 px: 0.02 px a unit */
    const r = 3500, n = 0.02, o = 140;
    A._lmMmViews(ctx, r, r, n, o);
    const first = ops.join('|');
    const want = 'begin|rect 68 69 4 2|rect 76 78 8 4|rect 90 90 40 20|fill #abcdef 0.12';
    ops.length = 0; clock += 100; A._lmMmViews(ctx, r, r, n, o);
    const cached = gathers === 1 && ops.join('|') === want;
    clock += 200; A._lmMmViews(ctx, r, r, n, o);
    const again = gathers === 2;
    LMa._connectSeq = 2; clock += 1; A._lmMmViews(ctx, r, r, n, o);
    const onSeq = gathers === 3;
    /* past the border: clamped to the map area; 40 boxes: 32 kept */
    boxes = [{ name: 'P1', b: [-9000, -9000, 0, 0], kind: 0 }];
    for (let i = 0; i < 39; i++) boxes.push({ name: 'x', b: [i * 100, 0, i * 100 + 100, 100], kind: 0 });
    LMa._connectSeq = 3; ops.length = 0; A._lmMmViews(ctx, r, r, n, o);
    const clamp = ops[1] === 'rect 0 0 70 70', capped = ops.filter((s) => s.startsWith('rect')).length === 32;
    check('137 gap 14 _lmMmViews: one faint fill of the current views (stale left out), clamped to the map area, at most 32, gathered at most every 250 ms and on a connection change',
        first === want && cached && again && onSeq && clamp && capped, JSON.stringify({ first, cached, again, onSeq, clamp, capped, gathers }));
    const mm = rd('LMexpress/engine/core/app/app-minimap.js');
    check('137 gap 14 drawMiniMap draws them only with Minimap > showMiniMapViews on', /if \(defaultmapsettings\.showMiniMapViews\)\s*this\._lmMmViews\(this\.miniMapCtx, r, l, n, o\)/.test(mm));

    /* Extra minimap guides: the camera's box is at the dots' scale (o / mapSize on both axes). It used
     * o / each axis's border range, so on a non-square private-server border (mapSize is the longer
     * side) the shorter axis was too large: twice as high on a 10000 x 5000 map. The real drawMiniMap
     * on fakes. */
    {
        const rects: number[][] = [], errs: unknown[] = [];
        const ctxT: Record<string, unknown> = {};
        const gctx = new Proxy(ctxT, {
            get(t, k: string | symbol): unknown { if (k === 'rect') return (...a: number[]): void => { rects.push(a); }; return (typeof k === 'string' && k in t) ? t[k] : (): void => { }; },
            set(t, k: string | symbol, v: unknown): boolean { if (typeof k === 'string') t[k] = v; return true; }
        });
        /* border -5000..5000 x -2500..2500, the camera 1000 x 500 CSS px at scale 0.5 (2000 x 1000 units),
         * the minimap 200 px for 10000 units (0.02 px a unit): its box 40 x 20 around the camera */
        const W = { mapOffsetFixed: true, isLegendWorld: false, mapSize: 10000, mapOffset: 0, mapOffsetX: 5000, mapOffsetY: 2500, playerX: 0, playerY: 0,
            mapMinX: -5000, mapMaxX: 5000, mapMinY: -2500, mapMaxY: 2500, viewScale: 0.5, canvasWidth: 1000, canvasHeight: 500, arrowFB: null, _lmPings: null };
        const app = {
            _lmMmSpecPE(): void { }, _miniMapCircle: false, _lmMmDpr: (): number => 1, _lmMmFit: (): boolean => false, _lmMmK: 1, resetMiniMapSectors(): void { },
            miniMap: {}, miniMapCtx: gctx, miniMapSectors: {}, drawSelectedCell(): void { }, calculateMapSector: (): string => 'C3', _lmMmSectorsCurrent: (): boolean => true,
            drawMiniMapSectors(): void { }, gameMode: ':ffa', pi2: 2 * Math.PI, teamPlayers: [], _lmTeamUnits: [], deathLocations: [], top5: []
        };
        const D = (new Function('LM', 'ogario', 'legendmod', 'application', 'defaultSettings', 'defaultmapsettings', 'document', 'drawRender', 'lmPlayerPoint',
            'lmGhostListExpired', 'lmMiniMapTrail', 'lmMbMiniMapMarkers', 'lmMbSlotColor', 'LM_MINIMAP_TRAIL_MS', 'window', 'console', 'Date',
            'return ({' + appAst.symbol('drawMiniMap') + '});') as (...a: unknown[]) => { drawMiniMap(this: typeof app): void });
        const dms2 = { showExtraMiniMapGuides: true, showMiniMapTrail: false };
        const ticks: boolean[] = [];
        let clk = 10000000;
        const dm = D(W, W, W, app, { miniMapWidth: 218, miniMapTop: 24 }, dms2, { getElementById: (): null => null }, null, undefined,
            (): boolean => true, (_c: unknown, _tr: unknown, _x: unknown, _y: unknown, tick: boolean): void => { ticks.push(tick); }, (): boolean => true, (): string => '#fff', 500,
            { LM: null }, { error: (...a: unknown[]): void => { errs.push(a); } }, { now: (): number => clk });
        dm.drawMiniMap.call(app);
        const box = rects.length === 1 ? rects[0]!.map((v) => Math.round(v * 100) / 100).join(' ') : JSON.stringify(rects);
        W.viewScale = 0; rects.length = 0;
        dm.drawMiniMap.call(app);
        const noScale = rects.length === 1 && rects[0]!.every((v) => Number.isFinite(v)) && rects[0]![2] === 0 && rects[0]![3] === 0;
        check('camera: the extra minimap guides box is the camera view at the dots\' scale on a non-square border (40 x 20 px around the player, not 40 x 40); no view scale draws no NaN',
            box === '80 40 40 20' && noScale && !errs.length, JSON.stringify({ box, noScale, errs: errs.map(String) }));

        /* the own minimap trail: a point every 500 ms; a clock set back an hour stopped the points for
         * an hour (now - last stayed negative). The same for a unit's trail (lmMbMiniMapTrailStep). */
        dms2.showExtraMiniMapGuides = false; dms2.showMiniMapTrail = true;
        Object.assign(W, { play: true, multiBoxPlayerExists: false, playerCells: [] });
        dm.drawMiniMap.call(app); /* (the first draw starts the trail for this map size) */
        dm.drawMiniMap.call(app); clk += 100; dm.drawMiniMap.call(app);
        clk -= 3600000; dm.drawMiniMap.call(app); clk += 600; dm.drawMiniMap.call(app);
        const ownTicks = ticks.join();
        const cam = sourceAst.symbols(rd('LMexpress/engine/core/multibox/mb-camera-hud.js'), 'mb-camera-hud.js');
        const uTicks: boolean[] = [];
        const step = (new Function('_lmMbTrails', 'LM_MINIMAP_TRAIL_MS', 'lmMiniMapTrail', 'lmMbSlotColor', cam.symbol('lmMbMiniMapTrailStep') + '\nreturn lmMbMiniMapTrailStep;') as (...a: unknown[]) => (p: unknown, slot: number, b: unknown, m: unknown) => void)(
            [null, null, null, null, null, null, null], 500, (_c: unknown, _tr: unknown, _x: unknown, _y: unknown, tick: boolean): void => { uTicks.push(tick); }, (): string => '#0f0');
        const unitP = { active: true, slotEpoch: 1 }, walk = { seen: 0, map: 10000, now: 10000000, ctx: null, r: 0, l: 0, n: 0.02, th: {} };
        const box1 = { x: 0, y: 0 };
        step(unitP, 2, box1, walk); walk.now += 100; step(unitP, 2, box1, walk);
        walk.now -= 3600000; step(unitP, 2, box1, walk); walk.now += 600; step(unitP, 2, box1, walk);
        const unitTicks = uTicks.join();
        check('camera: the minimap trails (own and a unit\'s) keep a point every 500 ms after a clock set back an hour (none for an hour before)',
            ownTicks === 'true,false,true,true' && unitTicks === 'true,false,true,true' && !errs.length, JSON.stringify({ ownTicks, unitTicks, errs: errs.map(String) }));
    }

    /* #141 items 4 and 6: the minimap's backing store at the pixel ratio (CSS size kept), and a lost
     * 2D context paints the sectors again */
    const dms = { highDPI: true }, mmWin: { devicePixelRatio: number; LM_IS_MOBILE?: boolean } = { devicePixelRatio: 1.5 };
    interface FakeCv { width: number; height: number; style: { width: string; height: string }; on: Record<string, Array<() => void>>; addEventListener(t: string, f: () => void): void }
    interface MmApp {
        miniMapSectors: unknown; _lmMmSectorsMemo: unknown;
        _lmMmDpr(): number; _lmMmFit(cv: FakeCv, ctx: unknown, w: number, h: number, k: number, force?: boolean): boolean; _lmMmCtxWatch(cv: FakeCv): void;
    }
    const M = (new Function('defaultmapsettings', 'window', 'return ({' + ['resetMiniMapSectors', '_lmMmDpr', '_lmMmFit', '_lmMmCtxWatch'].map((s) => appAst.symbol(s)).join(',\n') + '});') as (...a: unknown[]) => MmApp)(dms, mmWin);
    const k1 = M._lmMmDpr(); mmWin.devicePixelRatio = 3; const k2 = M._lmMmDpr(); dms.highDPI = false; const k3 = M._lmMmDpr(); mmWin.LM_IS_MOBILE = true; const k4 = M._lmMmDpr();
    check('141 item 4 minimap pixel ratio: the screen\'s (at most 2) with High DPI on or on a phone, else 1', k1 === 1.5 && k2 === 2 && k3 === 1 && k4 === 2, [k1, k2, k3, k4].join());
    const cv: FakeCv = { width: 200, height: 220, style: { width: '', height: '' }, on: {}, addEventListener(t, f) { (this.on[t] || (this.on[t] = [])).push(f); } };
    let tr = '';
    const c2d = { setTransform(a: number, _b: number, _c: number, d: number) { tr = a + ',' + d; } };
    const set1 = M._lmMmFit(cv, c2d, 200, 220, 1.5);
    const fit1 = set1 && cv.width === 300 && cv.height === 330 && cv.style.width === '200px' && cv.style.height === '220px' && tr === '1.5,1.5';
    tr = ''; const set2 = M._lmMmFit(cv, c2d, 200, 220, 1.5), forced = M._lmMmFit(cv, c2d, 200, 220, 1.5, true);
    const back = M._lmMmFit(cv, c2d, 200, 220, 1) && cv.width === 200 && cv.style.width === '200px' && tr === '1,1';
    check('141 item 4 minimap canvas: backing store at the ratio, CSS size unchanged, drawn in CSS px; set only on a change (or forced)', fit1 && !set2 && forced && back);
    M._lmMmCtxWatch(cv); M._lmMmCtxWatch(cv);
    M.miniMapSectors = {}; M._lmMmSectorsMemo = {}; cv.on.contextlost!.forEach((f) => f());
    const lost = M.miniMapSectors === null && M._lmMmSectorsMemo === null;
    M.miniMapSectors = {}; M._lmMmSectorsMemo = {}; cv.on.contextrestored!.forEach((f) => f());
    const restored = M.miniMapSectors === null && M._lmMmSectorsMemo === null;
    check('141 item 6 minimap: contextlost and contextrestored reset the sectors (listened once per canvas)', lost && restored && cv.on.contextlost!.length === 1 && cv.on.contextrestored!.length === 1);

    /* #146 LM-SOFT-MAP-01 / 02: the World Spectate minimap click (the real _lmMmSpecPE / _lmMmSpecClick): a click
     * on a shortcut row above the map or on a button pans nothing, a click on the map pans; a rebuilt minimap node
     * gets the mouse and its listeners (once per node) and the old node's hover is dropped */
    {
        interface MmNode { id: string; on: Record<string, Array<(e?: unknown) => void>>; style: { pointerEvents: string; cursor: string; getPropertyPriority(p: string): string }; addEventListener(t: string, f: (e?: unknown) => void): void }
        const node = (id: string): MmNode => ({ id, on: {}, style: { pointerEvents: '', cursor: '', getPropertyPriority: () => '' }, addEventListener(t, f) { (this.on[t] || (this.on[t] = [])).push(f); } });
        let cur = node('A');
        const nA = cur;
        const LMw: { _isWorldSpectating: boolean; isLegendWorld: boolean; play: boolean; _lmMmHover?: boolean; mapSize: number; viewX: number; viewY: number; mapMinX: number; mapMaxX: number; mapMinY: number; mapMaxY: number; _worldSpecPanX?: number; _worldSpecPanY?: number } =
            { _isWorldSpectating: true, isLegendWorld: true, play: false, mapSize: 1000, viewX: 0, viewY: 0, mapMinX: -500, mapMaxX: 500, mapMinY: -500, mapMaxY: 500 };
        const S = (new Function('LM', 'document', 'ogario', 'defaultSettings', 'return ({' + appAst.symbol('_lmMmSpecPE') + ',\n' + appAst.symbol('_lmMmSpecClick') + '});') as (...a: unknown[]) => { miniMap?: unknown; _lmMmSpecPE(): void; _lmMmSpecClick(e: unknown): void })(
            LMw, { getElementById: () => cur }, { mapOffsetFixed: true, mapOffsetX: 500, mapOffsetY: 500 }, { miniMapWidth: 200, miniMapTop: 20 });
        S.miniMap = { getBoundingClientRect: () => ({ left: 100, top: 200, width: 200, height: 220 }) };
        S._lmMmSpecPE();
        const n = (m: MmNode): number => Object.keys(m.on).reduce((a, k) => a + m.on[k]!.length, 0);
        const onCanvas = { closest: () => null }, inButton = { closest: (s: string) => (/button/.test(s) ? {} : null) };
        S._lmMmSpecClick({ clientX: 240, clientY: 185, target: onCanvas });
        const above = LMw._worldSpecPanX === undefined;
        S._lmMmSpecClick({ clientX: 200, clientY: 300, target: inButton });
        const button = LMw._worldSpecPanX === undefined;
        S._lmMmSpecClick({ clientX: 200, clientY: 310, target: onCanvas });
        const map = Number.isFinite(LMw._worldSpecPanX) && Number.isFinite(LMw._worldSpecPanY);
        check('#146 LM-SOFT-MAP-01 World Spectate minimap: a click above the map (shortcut row) or on a button pans nothing; on the map it pans',
            above && button && map, JSON.stringify({ above, button, map, pan: [LMw._worldSpecPanX, LMw._worldSpecPanY] }));
        nA.on.mouseenter![0]!();
        const hovered = LMw._lmMmHover === true;
        const nB = node('B'); cur = nB;
        S._lmMmSpecPE();
        const rebuilt = n(nB) === 3 && nB.style.pointerEvents === 'auto' && nB.style.cursor === 'crosshair' && LMw._lmMmHover === false;
        cur = nA; S._lmMmSpecPE();
        const back = n(nA) === 3 && n(nB) === 3;
        S._lmMmSpecPE();
        check('#146 LM-SOFT-MAP-02 a rebuilt minimap node in World Spectate gets the mouse and its listeners, the old node\'s hover is dropped; A, B, A adds none twice',
            hovered && rebuilt && back, JSON.stringify({ hovered, rebuilt, back, a: n(nA), b: n(nB), pe: nB.style.pointerEvents, hover: LMw._lmMmHover }));

        /* RA-07-08: missing #minimap-hud, obsolete node listeners, touch pointer-events:important ownership */
        let imp = '';
        const nC: MmNode = { id: 'C', on: {}, style: { pointerEvents: '', cursor: '', getPropertyPriority: () => imp }, addEventListener(t: string, f: (e?: unknown) => void) { (this.on[t] || (this.on[t] = [])).push(f); } };
        cur = nC; S._lmMmSpecPE();
        nC.on.mouseenter![0]!();
        const impBefore = LMw._lmMmHover;
        cur = null as unknown as MmNode;
        S._lmMmSpecPE();
        const missingCleared = nC.style.pointerEvents === '' && nC.style.cursor === '' && LMw._lmMmHover === false;
        nC.on.mouseenter![0]!();
        const obsoleteIgnored = LMw._lmMmHover === false;
        cur = nC; imp = 'important'; S._lmMmSpecPE();
        const touchUntouched = nC.style.pointerEvents === '' && LMw._lmMmHover === false;
        const panBeforeImp = LMw._worldSpecPanX;
        S._lmMmSpecClick({ clientX: 200, clientY: 310, target: onCanvas });
        const impClickBlocked = LMw._worldSpecPanX === panBeforeImp;
        check('#146 RA-07-08 minimap PE clears hover on missing HUD, ignores obsolete node events, respects touch important priority',
            impBefore === true && missingCleared && obsoleteIgnored && touchUntouched && impClickBlocked,
            JSON.stringify({ impBefore, missingCleared, obsoleteIgnored, touchUntouched, impClickBlocked }));
    }
})();

/* Expanding Land down (2026-12-08): runtime-globals.js's external bot relay guard (loaded after
 * standby-server.js) kept the relay hook's wrapper as its constructor for good, so the hook could not give
 * window.WebSocket back after the relay socket: every later game socket got the fingerprint subprotocol,
 * and Expanding Land, which answers none, failed each handshake ("Sent non-empty 'Sec-WebSocket-Protocol'
 * header but no response was received"). The real standby-server.js and the real guard block on a fake
 * window with a recording native WebSocket. */
(function standbyRelayGuardSubprotocol(): void {
    type Made = { url: string; protocols: unknown; argc: number };
    const made: Made[] = [];
    function NativeWs(this: Record<string, unknown>, url: string, protocols?: unknown): void {
        made.push({ url: String(url), protocols, argc: arguments.length });
        this.readyState = 0; this.send = (): void => { }; this.close = (): void => { };
    }
    Object.assign(NativeWs, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
    const noop = (): number => 0;
    const win: Record<string, unknown> = {
        WebSocket: NativeWs, URL, localStorage: { fnp2: 'fp-test' },
        location: { hostname: 'www.legendmod.ml', href: 'https://www.legendmod.ml/play.html' },
        document: { body: { innerText: '', innerHTML: '' } },
        console: { log: noop, warn: noop, error: noop }, setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop
    };
    win.window = win; win.self = win;
    const ctx = vm.createContext(win);
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const rg = rd('LMexpress/engine/core/boot/runtime-globals.js');
    const at = rg.lastIndexOf('/*', rg.indexOf('Selective External-Bot Relay Guard')), end = rg.indexOf('window._lmCore_runtime_globals = true');
    if (at < 0 || end < at) { check('standby relay + bot guard: the guard block is found in runtime-globals.js', false); return; }
    try {
        vm.runInContext(rd('LMexpress/standby-server.js'), ctx);
        vm.runInContext(rg.slice(at, end), ctx);
    } catch (e) { check('standby relay + bot guard: both scripts run on the fake window', false, e instanceof Error ? e.stack : String(e)); return; }
    type Ctor = new (url: string, protocols?: unknown) => Record<string, unknown>;
    const Guard = win.WebSocket as Ctor;
    check('standby relay + bot guard: the guard is window.WebSocket', (Guard as unknown) !== NativeWs && (Guard as unknown as { _lmBotGuard?: boolean })._lmBotGuard === true);
    const relay = new Guard('wss://wss.ogario.eu:3443');
    check('standby relay + bot guard: the first relay socket is the standby relay wrapper', relay === win.ogarioWS && relay.isFake === true);
    made.length = 0;
    new Guard('wss://ffa.legendmod.ml:8080');
    new Guard('wss://ffa.legendmod.ml:8080', []);
    check('standby relay + bot guard: after the relay socket an Expanding Land game socket asks for no subprotocol (no fingerprint)',
        made.length === 2 && made.every((m) => m.url === 'wss://ffa.legendmod.ml:8080' && (m.protocols === undefined || (Array.isArray(m.protocols) && !m.protocols.length))),
        JSON.stringify(made));
    made.length = 0;
    new Guard('wss://garix.example:443', ['garix-fp']);
    check('standby relay + bot guard: a caller\'s own subprotocols still pass through', made.length === 1 && JSON.stringify(made[0]!.protocols) === '["garix-fp"]', JSON.stringify(made));
    /* app-ppv7.js reuses the wrapper's own constructor for relay reconnects (window.WebSocket is the guard) */
    const RelayCtor = relay.constructor as Ctor;
    const again = new RelayCtor('wss://wss.ogario.eu:3443');
    check('standby relay + bot guard: the relay wrapper\'s constructor still makes a relay wrapper for a reconnect', again.isFake === true && again === win.ogarioWS);

    /* #184 SOCK-10 & SOCK-11: canonical endpoint wss://chat.delt.io/ws + explicit _lmRelayWrapperCtor ownership + snez.dev removal */
    const madeCanon: { url: string; protocols: unknown }[] = [];
    function NativeWsCanon(this: Record<string, unknown>, url: string, protocols?: unknown): void {
        madeCanon.push({ url: String(url), protocols });
        this.url = String(url); this.protocols = protocols; this.readyState = 0; this.OPEN = 1;
        this.close = () => { this.readyState = 3; }; this.send = () => { };
    }
    Object.assign(NativeWsCanon, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
    const win2: Record<string, unknown> = {
        WebSocket: NativeWsCanon, URL, localStorage: { fnp2: 'fp-test' },
        location: { hostname: 'www.legendmod.ml', href: 'https://www.legendmod.ml/play.html' },
        document: { body: { innerText: 'legendmod.ml', innerHTML: '' } },
        console: { log: noop, warn: noop, error: noop }, setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop
    };
    win2.window = win2; win2.self = win2;
    const ctx2 = vm.createContext(win2);
    vm.runInContext(rd('LMexpress/standby-server.js'), ctx2);
    vm.runInContext(rg.slice(at, end), ctx2);
    const Guard2 = win2.WebSocket as Ctor;
    const WrapperCtor = win2._lmRelayWrapperCtor as Ctor;
    const canonFirst = new Guard2('wss://chat.delt.io/ws');
    const canonFirstOk = canonFirst.isFake === true && canonFirst === win2.ogarioWS;
    const canonUrlOk = madeCanon.length === 1 && madeCanon[0]!.url === 'wss://chat.delt.io/ws?020' && madeCanon[0]!.protocols === 'fp-test';
    madeCanon.length = 0;
    new Guard2('wss://ffa.legendmod.ml:8080'); /* restored native constructor: zero fingerprint leak */
    const restoredAfterCanonOk = madeCanon.length === 1 && madeCanon[0]!.url === 'wss://ffa.legendmod.ml:8080' && madeCanon[0]!.protocols === undefined;
    madeCanon.length = 0;
    const canonReconnect = typeof WrapperCtor === 'function' ? new WrapperCtor('wss://chat.delt.io/ws') : null;
    const wrapperReconOk = !!canonReconnect && canonReconnect.isFake === true && canonReconnect === win2.ogarioWS &&
        madeCanon.length === 1 && madeCanon[0]!.url === 'wss://chat.delt.io/ws?020';
    const appCoreJs = rd('LMexpress/engine/core/app/app-core.js');
    const standbyTs = rd('LMexpress/standby-server.ts');
    const appPpv7Js = rd('LMexpress/engine/core/app/app-ppv7.js');
    const canonicalDefaultsOk = appCoreJs.indexOf("publicIP: 'wss://chat.delt.io/ws'") >= 0 &&
        appCoreJs.indexOf('wss.ogario.eu') < 0 &&
        standbyTs.indexOf('snez.dev:8080') < 0 &&
        rd('LMexpress/standby-server.js').indexOf('snez.dev:8080') < 0 &&
        appPpv7Js.indexOf('_lmRelayWrapperCtor') >= 0;
    check('#184 SOCK-10 & SOCK-11: canonical wss://chat.delt.io/ws, explicit _lmRelayWrapperCtor ownership, and snez.dev literal removal',
        canonFirstOk && canonUrlOk && restoredAfterCanonOk && wrapperReconOk && canonicalDefaultsOk,
        JSON.stringify({ canonFirstOk, canonUrlOk, restoredAfterCanonOk, wrapperReconOk, canonicalDefaultsOk }));
})();

/* Team relay transports (standby-server.js + protocols/ppv7.js on a fake window, no network):
 * standard Delta /ws (byte-identical whether obsolete relayDeltaV7 was false or true), retired /delta7
 * never constructed, and Agile auxiliary / failover (/team-ws). */
(function teamRelayTransports(): void {
    type Frame = ArrayBuffer | number;
    interface FakeWs { url: string; protocols: unknown; readyState: number; sent: Frame[]; onopen: (() => void) | null; onmessage: ((e: { data: ArrayBuffer }) => void) | null; onclose: (() => void) | null }
    interface Relay { send(d: ArrayBuffer): void; onopen: (() => void) | null; onmessage: ((e: { data: ArrayBuffer }) => void) | null }
    interface Codec { write9(...a: string[]): DataView; write20(id: number, ...a: string[]): DataView; read16(v: DataView): { records: { playerID: number; nick?: string; clientID?: number; alive?: boolean; pSkin?: string; quadrant?: number }[] } | null }
    type Rich16Fixture = { playerID: number; clientID: number; nick?: string; customSkin?: string; pSkin?: string; accountId?: number; quadrant?: number };
    const rich16Fixture = (rec: Rich16Fixture): ArrayBuffer => {
        const data: number[] = [16];
        const u16v = (n: number) => { data.push(n & 255, (n >>> 8) & 255); };
        const u32v = (n: number) => { u16v(n); u16v(n >>> 16); };
        const str16 = (s: string) => {
            const len = Math.min(s.length, 255);
            data.push(len);
            for (let i = 0; i < len; i++) u16v(s.charCodeAt(i));
        };
        let down = (rec.nick !== undefined ? 2 : 0) | (rec.customSkin !== undefined ? 4 : 0) |
            (rec.pSkin !== undefined ? 16 : 0) | (rec.accountId !== undefined ? 64 : 0);
        if (down) down |= 1;
        const top = (down ? 1 : 0) | (rec.quadrant !== undefined ? 8 : 0);
        if (!top) throw new Error('Empty rich16 fixture');
        u16v(rec.playerID); data.push(top);
        if (down) {
            data.push(down); u16v(rec.clientID);
            if (rec.nick !== undefined) str16(rec.nick);
            if (rec.customSkin !== undefined) str16(rec.customSkin);
            if (rec.pSkin !== undefined) str16(rec.pSkin);
            if (rec.accountId !== undefined) u32v(rec.accountId);
        }
        if (rec.quadrant !== undefined) data.push(rec.quadrant & 255);
        u16v(0);
        return Uint8Array.from(data).buffer;
    };
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const standby = rd('LMexpress/standby-server.js'), ppv7 = rd('LMexpress/engine/core/protocols/ppv7.js');
    const hex = (f: Frame): string => (typeof f === 'number' ? 'n:' + f : Buffer.from(new Uint8Array(f)).toString('hex'));
    const bytes = (h: string): ArrayBuffer => { const u = Uint8Array.from(Buffer.from(h, 'hex')); return u.buffer; };
    const str = (op: number, s: string): ArrayBuffer => { const v = new DataView(new ArrayBuffer(1 + 2 * s.length)); v.setUint8(0, op); for (let i = 0; i < s.length; i++) v.setUint16(1 + 2 * i, s.charCodeAt(i), true); return v.buffer; };
    const u16 = (op: number, n: number): ArrayBuffer => { const v = new DataView(new ArrayBuffer(3)); v.setUint8(0, op); v.setUint16(1, n, true); return v.buffer; };
    const lmChat = (type: number, target: number, line: string): ArrayBuffer => {
        const v = new DataView(new ArrayBuffer(10 + 2 * line.length)); v.setUint8(0, 100); v.setUint8(1, type); v.setUint32(6, target, true);
        for (let i = 0; i < line.length; i++) v.setUint16(10 + 2 * i, line.charCodeAt(i), true);
        return v.buffer;
    };
    const lmWave = (): ArrayBuffer => { const v = new DataView(new ArrayBuffer(14)); v.setUint8(0, 45); v.setUint16(1, 777, true); v.setUint16(3, 777, true); v.setUint8(5, 4); v.setInt32(6, -3500, true); v.setInt32(10, 1200, true); return v.buffer; };
    const lmPos = (): ArrayBuffer => { const v = new DataView(new ArrayBuffer(17)); v.setUint8(0, 30); v.setInt32(5, 100, true); v.setInt32(9, -200, true); v.setUint32(13, 1500, true); return v.buffer; };
    function page(on: boolean, altUrl?: string) {
        const made: FakeWs[] = [], timers: { fn: () => void; ms: number; done: boolean }[] = [], logs: string[] = [], toasts: string[] = [], got: string[] = [];
        function NativeWs(this: FakeWs, url: string, protocols?: unknown): void {
            this.url = String(url); this.protocols = protocols; this.readyState = 0; this.sent = [];
            this.onopen = this.onmessage = this.onclose = null;
            made.push(this);
        }
        NativeWs.prototype.send = function (this: FakeWs, d: Frame): void { this.sent.push(typeof d === 'number' ? d : d.slice(0)); };
        NativeWs.prototype.close = function (this: FakeWs): void { this.readyState = 3; };
        NativeWs.prototype.OPEN = 1;
        Object.assign(NativeWs, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
        const win: Record<string, unknown> = {
            WebSocket: NativeWs, localStorage: { fnp2: 'fp-test' }, defaultmapsettings: { relayDeltaV7: on },
            document: { body: { innerText: 'legendmod.ml', innerHTML: '' } },
            console: { log: (s: unknown) => logs.push(String(s)), warn() { }, error() { } },
            toastr: { warning: (s: string) => toasts.push(s), info: (s: string) => toasts.push(s) }, lmT: (k: string, p?: Record<string, string>) => k + (p ? ' ' + JSON.stringify(p) : ''),
            setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms, done: false }); return timers.length; },
            clearTimeout: (id: number) => { if (timers[id - 1]) timers[id - 1]!.done = true; }, setInterval: () => 0, clearInterval() { }
        };
        if (altUrl !== undefined) win._lmAltRelayUrl = altUrl;
        win.window = win; win.self = win;
        const ctx = vm.createContext(win);
        vm.runInContext(ppv7, ctx);
        vm.runInContext(standby, ctx);
        const C = vm.runInContext('lmPpv7Codec', ctx) as Codec;
        const relay = new (win.WebSocket as new (u: string) => Relay)('wss://wss.ogario.eu:3443');
        relay.onmessage = (e) => { got.push(hex(e.data)); };
        /* what application.connect's onopen sends (app-ppv7.ts): LM's handshake and party data, the spawn */
        relay.onopen = () => {
            relay.send(u16(0, 401)); relay.send(u16(5, 20));
            relay.send(str(11, 'LM')); relay.send(str(12, 'https://i.imgur.com/abcde.png')); relay.send(str(13, '#ff0000'));
            relay.send(str(15, '')); relay.send(str(16, '6aav8jr')); relay.send(str(10, 'Legend'));
            relay.send(C.write9('6aav8jr', 'LM', 'EU-London', ':ffa', '').buffer as ArrayBuffer);
            relay.send(new Uint8Array([1]).buffer);
        };
        const fire = (ms: number): void => { for (const t of timers.slice()) if (!t.done && t.ms === ms) { t.done = true; t.fn(); } };
        const open = (s: FakeWs): void => { s.readyState = 1; s.onopen!(); };
        const recv = (s: FakeWs, h: string): void => { if (s.onmessage) s.onmessage({ data: bytes(h) }); };
        return { made, logs, toasts, got, relay, C, win, fire, open, recv };
    }

    /* Legacy /ws golden trace: identical regardless of obsolete relayDeltaV7 = false/true (#184 SOCK-13) */
    for (const obsoleteSetting of [false, true]) {
        const p = page(obsoleteSetting, ''), s0 = p.made[0]!;
        p.relay.send(u16(0, 401));
        p.open(s0);
        p.recv(s0, '004d000000');
        p.relay.send(p.C.write20(0, 'Legend', 'https://i.imgur.com/abcde.png', '#ff0000', '#ff8800').buffer as ArrayBuffer);
        p.relay.send(lmPos()); p.relay.send(lmChat(101, 0, 'Legend: hello team'));
        const w = new DataView(lmWave()); w.setUint16(1, 77, true); w.setUint16(3, 77, true); p.relay.send(w.buffer);
        p.recv(s0, '10780304010000'); p.recv(s0, '2d01000200040000000000000000');
        p.fire(25000);
        s0.readyState = 3; s0.onclose!();
        p.fire(5000);
        const s1 = p.made[1]!;
        p.open(s1); p.recv(s1, '004e000000'); p.relay.send(lmPos());
        const party = ['0b4c004d00', '0c680074007400700073003a002f002f0069002e0069006d006700750072002e0063006f006d002f00610062006300640065002e0070006e006700',
            '0d2300660066003000300030003000', '0f', '10360061006100760038006a007200', '0a4c006500670065006e006400',
            '0907360061006100760038006a007200024c004d0009450055002d004c006f006e0064006f006e00043a0066006600610000', '01'];
        /* the cache replay; since 2026-12-09 the life state (01, the spawn this onopen sent) holds the join's place */
        const replay = ['01', '0a4c006500670065006e006400', '0b4c004d00', '0c680074007400700073003a002f002f0069002e0069006d006700750072002e0063006f006d002f00610062006300640065002e0070006e006700', '0f', '10360061006100760038006a007200'];
        const want0 = ['009101', '009101', '051400'].concat(party, replay, [
            '144d0000004c006500670065006e0064000000680074007400700073003a002f002f0069002e0069006d006700750072002e0063006f006d002f00610062006300640065002e0070006e00670000002300660066003000300030003000000023006600660038003800300030000000',
            '1e4d0000006400000038ffffffdc050000', '64654d000000000000004c006500670065006e0064003a002000680065006c006c006f0020007400650061006d00',
            'n:1']);
        const want1 = ['009101', '051400'].concat(party, replay, ['1e4e0000006400000038ffffffdc050000']);
        const urls = p.made.map((m) => m.url + ' ' + String(m.protocols)).join();
        const t0 = s0.sent.map(hex), t1 = s1.sent.map(hex);
        check('relay /ws parity (obsolete relayDeltaV7=' + obsoleteSetting + '): /ws only (URL, subprotocol), legacy frames byte-identical, outgoing waves dropped when Agile absent (AG-01), received packets as before',
            urls === 'wss://chat.delt.io/ws?020 fp-test,wss://chat.delt.io/ws?020 fp-test' && t0.join() === want0.join() && t1.join() === want1.join() &&
            p.got.join() === '004d000000,10780304010000,2d01000200040000000000000000,004e000000' && p.logs.length === 0,
            urls + ' | ' + t0.join() + ' | ' + t1.join() + ' | ' + p.got.join());
    }

    /* #184 SOCK-13: retired relayDeltaV7=true must NEVER select /delta7 (even across reconnect), while Agile remains available;
     * also assert retired Socket3/SLG/invisible/delta7 runtime symbols no longer exist in LMexpress runtime files */
    {
        const p = page(true);
        const primary = p.made[0]!;
        p.open(primary);
        p.recv(primary, '0092100000');
        p.relay.send(new Uint8Array([43, 2]).buffer);
        const agile = p.made.find((m) => m.url === 'wss://api.legendmod.ml/team-ws');
        if (agile) p.open(agile);
        primary.readyState = 3; primary.onclose!();
        p.fire(5000);
        const primaryRecon = p.made.filter((m) => m !== agile && m !== primary).pop();
        const playEntrySrc = rd('LMexpress/engine/core/app/app-play-entry.js');
        const ppv7JsSrc = rd('LMexpress/engine/core/app/app-ppv7.js');
        const teamPanelsSrc = rd('LMexpress/engine/core/ui/team-panels.js');
        const wsClientSrc2 = rd('LMexpress/engine/core/world/ws-client.js');
        const noDeadStubs = !/Socket3connect|SLGconnect|closeSLGConnection|isSLGSocketOpen|sendSLG|handleSLGMessage|sendSocket3Info|sendSocket3Position|sendChatInvisibleData|noOgarioSocket/.test(
            playEntrySrc + ppv7JsSrc + teamPanelsSrc + wsClientSrc2
        ) && !/encodeLMInvisibleData|decodeLMInvisibleData/.test(teamPanelsSrc) &&
            !/delta7|v7Transport|lmRelayV7|v7Without16/.test(standby + ppv7);
        check('#184 SOCK-01..09 & SOCK-13: retired setting cannot select Delta v7 (including reconnect), Agile remains available, and retired Socket3/SLG/invisible/v7 runtime stubs are removed',
            primary.url === 'wss://chat.delt.io/ws?020' && !!agile && agile.url === 'wss://api.legendmod.ml/team-ws' &&
            !!primaryRecon && primaryRecon.url === 'wss://chat.delt.io/ws?020' &&
            p.made.every((s) => s.url.indexOf('/delta7') < 0) && noDeadStubs,
            JSON.stringify({ urls: p.made.map((s) => s.url), noDeadStubs }));
    }

    /* Agile alternative relay (wss://api.legendmod.ml/team-ws): REL-01..REL-07 verification */
    {
        /* 1. Extras-only while Delta /ws is registered & healthy */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000'); /* deltaPid = 4242 */
        p.relay.send(lmChat(101, 0, 'Legend: primary chat'));
        p.relay.send(lmPos());
        const beforeAlt = p.made.length;
        p.relay.send(new Uint8Array([43, 2]).buffer);
        const s1 = p.made[1];
        const openedOnDemand = beforeAlt === 1 && p.made.length === 2 && !!s1 && s1.url === 'wss://api.legendmod.ml/team-ws';
        if (s1) p.open(s1);
        const altSentHex = s1 ? s1.sent.map(hex) : [];
        const onlyRoomAnd43 = altSentHex.every((h) => ['09', '0b', '0f', '10', '11', '12', '2b'].indexOf(h.slice(0, 2)) >= 0) &&
            altSentHex.indexOf('2b0292100000') >= 0;
        const n1 = s1 ? s1.sent.length : 0;
        p.relay.send(lmPos());
        p.relay.send(lmChat(101, 0, 'Legend: second'));
        const noDupOut = s1 ? s1.sent.length === n1 : false;
        p.got.length = 0;
        if (s1) {
            p.recv(s1, '0055000000');
            p.recv(s1, '01');
            p.recv(s1, '1455000000');
            p.recv(s1, '1e55000000');
            p.recv(s1, '646555000000000000004100');
            p.recv(s1, '10780308020000');
            // A canonical Agile record alone must not update an unrelated Delta identity.
            const canonicalOnlyIgnored = p.got.length === 0;
            p.recv(s0, Buffer.from(p.C.write20(888, 'Mate', '', '', '').buffer).toString('hex'));
            p.got.length = 0;
            p.recv(s1, '1009030802780308020000');
            check('AG-R06: unassociated Agile canonical record is not a Delta identity', canonicalOnlyIgnored);
        }
        check('agile alt relay extras-only: opens lazily on opcode 43 to /team-ws, sends only room+43 (with deltaPid), ignores duplicate incoming 0/1/20/30/100, delivers opcode 16',
            openedOnDemand && onlyRoomAnd43 && noDupOut && p.got.join() === '10780308020000' && p.toasts.length === 0,
            JSON.stringify({ openedOnDemand, altSentHex, noDupOut, got: p.got, toasts: p.toasts }));
    }
    {
        /* 2. REL-03 & REL-04: startup refusal -> both unavailable (no premature toast) -> alt open -> recovery only on opcode 0 */
        const p = page(false), s0 = p.made[0]!;
        s0.readyState = 3; s0.onclose!();
        const s1 = p.made[1];
        const noPrematureToast = p.toasts.length === 0 && !!s1 && s1.url === 'wss://api.legendmod.ml/team-ws';
        /* Simulate Rust relay also unavailable on 1st try -> still NO toast */
        if (s1) { s1.readyState = 3; s1.onclose!(); }
        const stillNoToast = p.toasts.length === 0;
        /* Alt retry succeeds: WS 101 alone does NOT claim protocol readiness until [0, pid] arrives */
        p.fire(5000);
        const altRetry = p.made.filter((m) => m.url === 'wss://api.legendmod.ml/team-ws').pop()!;
        p.open(altRetry);
        const rsPreId = (p.relay as unknown as { getRelayState(): { mode: string; transportOpen: boolean; protoReady: boolean; roomRegistered: boolean } }).getRelayState();
        const noToastBeforeProto = p.toasts.length === 0 && rsPreId.mode === 'alt' && rsPreId.transportOpen === true && rsPreId.protoReady === false;
        /* AG-01: wave before opcode 0 is rejected even in full failover; once opcode 0 arrives, registered room sends waves & shows toast */
        p.relay.send(lmWave());
        const preIdWaveBlocked = !altRetry.sent.some((b) => hex(b).indexOf('2d') === 0);
        p.recv(altRetry, '00f9010000'); /* altPid = 505 */
        const rsAfterId = (p.relay as unknown as { getRelayState(): { mode: string; transportOpen: boolean; protoReady: boolean; roomRegistered: boolean; playerID: number } }).getRelayState();
        const toastAfterOpen = noToastBeforeProto && p.toasts.length === 1 && p.toasts[0] === 'Socket down, alternative socket open' && rsAfterId.protoReady === true && rsAfterId.playerID === 505;
        p.relay.send(lmPos());
        p.relay.send(lmChat(101, 0, 'Legend: alt works'));
        p.relay.send(lmWave());
        const altHex = altRetry.sent.map(hex);
        const fullOut = preIdWaveBlocked && altHex.some((h) => h.indexOf('1ef9010000') === 0) && altHex.some((h) => h.indexOf('6465f9010000') === 0) && altHex.some((h) => h.indexOf('2df901f901') === 0);
        p.got.length = 0;
        p.recv(altRetry, '6465780300000000000042006f0062003a00200068006900');
        const fullIn = p.got.length === 1 && p.got[0]!.slice(0, 4) === '6465';
        /* Primary opens WebSocket WITHOUT opcode 0 yet -> must stay on alt full mode (REL-04) */
        const primRetry = p.made.filter((m) => m.url.indexOf('chat.delt.io/ws') > 0 && m !== s0).pop()!;
        p.open(primRetry);
        const nBeforeReady = primRetry.sent.length;
        const nAltBefore = altRetry.sent.length;
        p.relay.send(lmChat(101, 0, 'Legend: while primary unready'));
        const stayedOnAltUntilOp0 = altRetry.sent.length > nAltBefore && primRetry.sent.length === nBeforeReady && (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === true;
        /* Now Delta primary proves readiness with opcode 0 (777) -> cleanly switches back */
        p.got.length = 0;
        p.recv(primRetry, '0009030000');
        const nAltAfterReady = altRetry.sent.length;
        p.relay.send(lmChat(101, 0, 'Legend: back on primary'));
        const revertedCleanly = altRetry.sent.length === nAltAfterReady && primRetry.sent.map(hex).some((h) => h.indexOf('646509030000') === 0) &&
            (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === false && p.got.some((h) => h.indexOf('0009030000') === 0);
        check('agile alt relay failover (REL-03/04): no toast while both down, toast after alt opens, full communication on /team-ws, recovery waits for Delta opcode 0',
            noPrematureToast && stillNoToast && toastAfterOpen && fullOut && fullIn && stayedOnAltUntilOp0 && revertedCleanly,
            JSON.stringify({ noPrematureToast, stillNoToast, toastAfterOpen, toasts: p.toasts, fullOut, fullIn, stayedOnAltUntilOp0, revertedCleanly }));
    }
    {
        /* 3. Test A (REL-01, REL-03, REL-05): established Delta disconnects BEFORE Rust has opened */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000'); /* deltaPid = 4242 */
        /* Receive Delta teammate 501 */
        p.recv(s0, '14f50100004d006100740065000000000000000000');
        p.got.length = 0;
        // Change individual fields after the complete metadata record, then promote.
        p.relay.send(p.C.write20(0, 'Old', 'https://example.invalid/old.png', '#ff0000', '#ff8800').buffer as ArrayBuffer);
        p.relay.send(str(10, 'Current'));
        p.relay.send(str(12, 'https://example.invalid/new.png'));
        /* Mid-game Delta disconnect */
        s0.readyState = 3; s0.onclose!();
        const s1 = p.made[1];
        const staleFlushed = p.got.some((h) => h.indexOf('0cf501') === 0);
        const immediateAltCreated = p.made.length === 2 && !!s1 && s1.url === 'wss://api.legendmod.ml/team-ws' &&
            (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === true && p.toasts.length === 0;
        p.open(s1!);
        p.recv(s1!, '00f9010000');
        const restoredMeta = s1!.sent.map(hex).filter((h) => h.startsWith('14')).pop();
        const currentMeta = hex(p.C.write20(505, 'Current', 'https://example.invalid/new.png', '#ff0000', '#ff8800').buffer as ArrayBuffer);
        check('AG-R09: promotion replays the latest individual nickname and skin in complete metadata', restoredMeta === currentMeta);
        p.relay.send(lmChat(101, 0, 'Legend: after midgame drop'));
        const worksAfterOpen = p.toasts.length === 1 && p.toasts[0] === 'Socket down, alternative socket open' &&
            s1!.sent.map(hex).some((h) => h.indexOf('6465f9010000') === 0);
        check('REL-01/03/05 Test A: established Delta disconnect immediately creates /team-ws in full mode, flushes stale Delta teammate 501, and toasts only after alt opens',
            staleFlushed && immediateAltCreated && worksAfterOpen,
            JSON.stringify({ staleFlushed, immediateAltCreated, worksAfterOpen, toasts: p.toasts, got: p.got }));
    }
    {
        /* 4. Test B (REL-01, REL-02, REL-03, REL-05): established Delta disconnects WHILE Rust is already open in extras-only mode */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000'); /* deltaPid = 4242 */
        p.recv(s0, '14f50100004d006100740065000000000000000000'); /* Delta peer 501 */
        p.relay.send(new Uint8Array([43, 2]).buffer); /* lazily opens s1 */
        const s1 = p.made[1]!;
        p.open(s1);
        p.recv(s1, '00f9010000'); /* s1.playerID = 505 */
        p.recv(s1, '01');
        /* Rust peer 601 meta+pos arrived while in extras-only mode (dropped initially, buffered for promotion) */
        p.recv(s1, '145902000052007500730074000000000000000000');
        // Explicit empty Multibox list, followed by a newer ordinary position.
        const bufferedExt = new Uint8Array(20);
        bufferedExt.set(new Uint8Array(lmPos()));
        new DataView(bufferedExt.buffer).setUint32(1, 601, true);
        bufferedExt.set([0x4c, 1, 0], 17);
        p.recv(s1, hex(bufferedExt.buffer));
        const latestBase = new DataView(lmPos());
        latestBase.setUint32(1, 601, true);
        latestBase.setInt32(5, 900, true);
        p.recv(s1, hex(latestBase.buffer as ArrayBuffer));
        bufferedExt.set(new Uint8Array(latestBase.buffer), 0);
        // A peer may have rich extras before base metadata arrives.
        const extrasOnly = '105a0208020000';
        p.recv(s1, extrasOnly);
        // A peer respawned just before promotion: its previous life clear must
        // not erase cosmetics or overwrite the fresh living position.
        p.recv(s1, hex(p.C.write20(603, 'Respawned', '', '', '').buffer as ArrayBuffer));
        const retainedSkin = Buffer.from(rich16Fixture({ playerID: 603, clientID: 77, pSkin: '%doge', quadrant: -1 }));
        retainedSkin[3] = retainedSkin[3]! | 4;
        const deadSkin = Buffer.concat([retainedSkin.subarray(0, -3), Buffer.from([0]), retainedSkin.subarray(-3)]).toString('hex');
        p.recv(s1, deadSkin);
        const respawnPos = new DataView(lmPos());
        respawnPos.setUint32(1, 603, true);
        p.recv(s1, hex(respawnPos.buffer as ArrayBuffer));
        p.got.length = 0;
        const n1BeforeDrop = s1.sent.length;
        /* Mid-game Delta close while s1 is already open */
        s0.readyState = 3; s0.onclose!();
        const promoHex = s1.sent.slice(n1BeforeDrop).map(hex);
        const promotedId = p.got.some((h) => h === '00f9010000'); /* app switches playerID to 505 */
        const staleDeltaGone = p.got.some((h) => h.indexOf('0cf501') === 0); /* 501 removed */
        const rustPeerDelivered = p.got.some((h) => h.indexOf('1459020000') === 0); /* 601 restored */
        check('AG-R02: promotion retains the explicit unit clear with the latest base position and extras-only peers',
            p.got.includes(hex(bufferedExt.buffer)) && p.got.includes(extrasOnly), JSON.stringify(p.got));
        const skinAt = p.got.indexOf(deadSkin);
        const respawnAt = p.got.indexOf(hex(respawnPos.buffer as ArrayBuffer));
        check('AG-R04/R07: promotion preserves native skin while applying fresh position after death', skinAt >= 0 && respawnAt > skinAt, JSON.stringify(p.got));
        const stateAndSnapshotReq = promoHex.indexOf('04') >= 0 && promoHex.some((h) => h.indexOf('09') === 0) && promoHex.some((h) => h.indexOf('01') === 0);
        const singlePromoToast = p.toasts.length === 1 && p.toasts[0] === 'Socket down, alternative socket open';
        /* Also confirm room change during outage & recovery + repeated outage #2 */
        p.relay.send(str(11, 'NEW2'));
        p.relay.send(p.C.write9('srvNew', 'NEW2', 'US', ':party', 'pt1').buffer as ArrayBuffer);
        p.fire(5000);
        const s2 = p.made[2]!;
        p.open(s2);
        p.recv(s2, '0009030000'); /* Delta recovers cleanly (id=777) -> flushes Rust peer 601 & replays NEW2 room */
        const s2Hex = s2.sent.map(hex);
        const deltaGotNewRoom = s2Hex.some((h) => h.indexOf('09') === 0 && h.indexOf(Buffer.from('NEW2', 'utf16le').toString('hex')) >= 0);
        const rustFlushedOnRecovery = p.got.some((h) => h.indexOf('0c5902') === 0);
        /* Second outage later in same session fires a fresh toast once */
        s2.readyState = 3; s2.onclose!();
        const secondToast = p.toasts.length === 2 && p.toasts[1] === 'Socket down, alternative socket open';
        check('REL-01/02/03/05/07 Test B: promotes open extras socket to full (id 4242->505, state+0x04 snapshot, flushes 501, delivers 601), preserves room change across recovery & handles repeated outages',
            promotedId && staleDeltaGone && rustPeerDelivered && stateAndSnapshotReq && singlePromoToast && deltaGotNewRoom && rustFlushedOnRecovery && secondToast,
            JSON.stringify({ promotedId, staleDeltaGone, rustPeerDelivered, stateAndSnapshotReq, singlePromoToast, deltaGotNewRoom, rustFlushedOnRecovery, secondToast, toasts: p.toasts, promoHex }));
    }
    {
        /* AG-R03: batched old-room departures retire every tracked identity;
         * a subsequent full Agile disconnect clears only the remaining generation. */
        const p = page(false), primary = p.made[0]!;
        p.open(primary);
        p.recv(primary, '0092100000');
        primary.readyState = 3;
        primary.onclose!();
        const agile = p.made[1]!;
        p.open(agile);
        p.recv(agile, '00f9010000');
        for (const id of [601, 602, 603]) {
            p.recv(agile, hex(p.C.write20(id, 'Peer' + id, '', '', '').buffer as ArrayBuffer));
        }
        p.got.length = 0;
        p.recv(agile, '0c59025a020000');
        const batchDelivered = p.got.includes('0c59025a020000');
        p.got.length = 0;
        agile.readyState = 3;
        agile.onclose!();
        check('AG-R03: old-room batch removes every tracked peer; Agile close flushes remaining generation',
            batchDelivered && p.got.includes('0c5b020000') && !p.got.includes('0c59020000') && !p.got.includes('0c5a020000'),
            JSON.stringify(p.got));
    }
    {
        /* #189: a socket that opens but repeatedly fails room admission must
         * retain its bounded retry delay across short-lived Agile connections. */
        const p = page(false), primary = p.made[0]!;
        primary.readyState = 3; primary.onclose!();
        const latestAlt = () => p.made.filter((s) => s.url === 'wss://api.legendmod.ml/team-ws').pop()!;
        const first = latestAlt();
        p.open(first); p.recv(first, '00f9010000');
        first.readyState = 3; first.onclose!();
        p.fire(5000);
        const second = latestAlt();
        p.open(second); p.recv(second, '00fa010000');
        second.readyState = 3; second.onclose!();
        p.fire(5000);
        const noPrematureRetry = latestAlt() === second;
        p.fire(10000);
        check('#189: short-lived Agile connections preserve exponential retry backoff',
            first !== second && noPrematureRetry && latestAlt() !== second);
    }
    {
        /* 5. REL-06: unresponsive still-open primary fails over after 8s without opcode 0 */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        const before8s = p.made.length;
        p.fire(8000);
        const openedAfterTimeout = before8s === 1 && p.made.length === 2 && s0.readyState === 3 && p.made[1]!.url === 'wss://api.legendmod.ml/team-ws' &&
            (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === true;
        check('REL-06: open primary that fails to complete opcode 0 within 8s closes cleanly and triggers Rust failover',
            openedAfterTimeout, JSON.stringify({ before8s, made: p.made.map((m) => [m.url, m.readyState]), full: (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode }));
    }
    {
        /* 6. Extended Delta v7 extras: opcode 44 (pSkin + accountId + clientID) and 246/247 binary ping/pong */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000'); /* deltaPid = 4242 */
        /* Client sends [44, u32 accountId=998877, u8 len=5, "%doge"] */
        const dv = new DataView(new ArrayBuffer(6 + 10));
        dv.setUint8(0, 44); dv.setUint32(1, 998877, true); dv.setUint8(5, 5);
        for (let i = 0; i < 5; i++) dv.setUint16(6 + i * 2, '%doge'.charCodeAt(i), true);
        p.relay.send(dv.buffer);
        const s1 = p.made[1]!;
        p.open(s1);
        const s1Hex = s1.sent.map(hex);
        const op44Sent = s1Hex.find((h) => h.slice(0, 2) === '2c') || '';
        const s0HasNo44 = s0.sent.map(hex).every((h) => h.slice(0, 2) !== '2c');
        const op44Buf = op44Sent ? Buffer.from(op44Sent, 'hex') : Buffer.alloc(0);
        const stampedCorrectly = op44Buf.length === 22 && op44Buf.readUInt32LE(1) === 4242 && op44Buf.readUInt16LE(5) > 0 &&
            op44Buf.readUInt32LE(7) === 998877 && op44Buf.readUInt8(11) === 5 && op44Buf.subarray(12).toString('utf16le') === '%doge';
        /* Incoming ping 246 on altSocket replies 247 with exact ping id without forwarding to app */
        p.got.length = 0;
        const nBeforePing = s1.sent.length;
        p.recv(s1, 'f678563412');
        const pongHex = hex(s1.sent[nBeforePing]!);
        p.recv(s0, Buffer.from(p.C.write20(501, 'Mate', '', '', '').buffer).toString('hex'));
        p.got.length = 0;
        /* Incoming rich opcode 16 (pSkin="%doge", accountId=998877, quadrant=3, clientID=77) passes through to app in extras-only mode */
        const rich16 = Buffer.from(rich16Fixture({ playerID: 501, clientID: 77, pSkin: '%doge', accountId: 998877, quadrant: 3 }));
        const canonical = Buffer.from(rich16Fixture({ playerID: 502, clientID: 77, pSkin: '%doge', accountId: 998877, quadrant: 3 }));
        p.recv(s1, Buffer.concat([canonical.subarray(0, -2), rich16.subarray(1)]).toString('hex'));
        const dec16 = p.got.length === 1 ? p.C.read16(new DataView(bytes(p.got[0]!))) : null;
        const rec16 = dec16 && dec16.records.length === 1 ? dec16.records[0]! : null;
        check('agile alt relay v7 extras: opcode 44 sends deltaPid+tabId+accountId+pSkin to /team-ws only, 246 replies 247, and rich opcode 16 delivers pSkin+clientID+quadrant',
            stampedCorrectly && s0HasNo44 && pongHex === 'f778563412' && !!rec16 && rec16.playerID === 501 && rec16.clientID === 77 && rec16.pSkin === '%doge' && rec16.quadrant === 3,
            JSON.stringify({ stampedCorrectly, s0HasNo44, pongHex, rec16, op44Sent }));
    }
    {
        /* 7. REL-08: room changed DURING Delta recovery registration window (after s2.onopen, BEFORE opcode 0) */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000');
        p.relay.send(new Uint8Array([43, 2]).buffer); /* extras-only s1 */
        const s1 = p.made[1]!;
        p.open(s1);
        p.recv(s1, '00f9010000');
        /* Delta disconnects -> s1 promotes and sends [43, 2, deltaPid=0] clearing obsolete alias */
        const nBeforePromo = s1.sent.length;
        s0.readyState = 3; s0.onclose!();
        const clearedAliasHex = s1.sent.slice(nBeforePromo).map(hex).find((h) => h.slice(0, 2) === '2b');
        const aliasClearedOnPromo = clearedAliasHex === '2b0200000000';
        /* Delta retry opens WebSocket (awaiting opcode 0), user switches room to REL08, THEN Delta sends opcode 0 */
        p.fire(5000);
        const s2 = p.made[2]!;
        p.open(s2);
        p.relay.send(str(11, 'REL08'));
        p.relay.send(p.C.write9('srvRel08', 'REL08', 'EU', ':ffa', '').buffer as ArrayBuffer);
        p.recv(s2, '0009030000');
        const s2Hex = s2.sent.map(hex);
        const newRoomAfterOpen = s2Hex.some((h) => h.indexOf('09') === 0 && h.indexOf(Buffer.from('REL08', 'utf16le').toString('hex')) >= 0);
        const recoveryComplete = (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === false;
        check('REL-08 + alias clear: room switch during recovery before opcode 0 is reconciled onto Delta on handover, and promotion sends deltaPid=0 on 43',
            aliasClearedOnPromo && newRoomAfterOpen && recoveryComplete,
            JSON.stringify({ clearedAliasHex, newRoomAfterOpen, recoveryComplete }));
    }
    {
        /* 8. Unresponsive still-open primary AFTER registration: 6s blackhole on outbound chat/wave triggers failover */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000'); /* registered cleanly */
        p.relay.send(lmChat(101, 0, 'hello into blackhole'));
        const before6s = p.made.length;
        p.fire(6000);
        const failedOver = before6s === 1 && p.made.length === 2 && s0.readyState === 3 &&
            p.made[1]!.url === 'wss://api.legendmod.ml/team-ws' && (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === true;
        check('post-registration zombie Delta: outbound chat/wave unacknowledged for 6s closes primary cleanly and fails over to Rust relay',
            failedOver, JSON.stringify({ before6s, made: p.made.map((m) => [m.url, m.readyState]), full: (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode }));
    }
    {
        /* 9. REL-09 & REL-10 & metadata restoration: real app-ppv7 _lmSendTeamExtras, sendPlayerSkinURL, sendPlayerSpawn, sendDeltaRoom, readPpv7 */
        const ppv7Src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-ppv7.js'), 'utf8').replace(/\r\n/g, '\n');
        const codecSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'protocols', 'ppv7.js'), 'utf8').replace(/\r\n/g, '\n');
        const ast = sourceAst.symbols(ppv7Src, 'app-ppv7.js');
        const sent: ArrayBuffer[] = [];
        const tp: Array<Record<string, unknown>> = [{ id: 4242, nick: 'Mate', skinURL: '', _lmGameSkin: '', updateTime: 0, setColor() { }, setPosition() { }, lbgpi: 0, quadrant: 0 }];
        const appCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Math, Number, String, Array, Object, DataView, ArrayBuffer, Date: { now: () => 50000 },
            window: null as unknown,
            LM: { isLegendWorld: false, bgpi: 2 },
            legendmod: { isLegendWorld: false, bgpi: 2, vector: [[0, 0]], vnr: 0 },
            ogario: { play: true, playerColor: '#ff0000' },
            ogarcopythelb: { nick: 'Me', skinURL: '', clanTag: 'TAG', color: '#ff0000' },
            LMPractice: { on: false },
            $() { return { val: () => '' }; },
            UserVanillaSkin: '%doge',
            userid: '998877',
            minimapCell: function (this: Record<string, unknown>, id: number, nick: string, skinID: string, skinURL: string) {
                this.id = id; this.nick = nick; this.skinID = skinID; this.skinURL = skinURL;
                this.setColor = () => { }; this.setPosition = () => { };
            }
        };
        appCtx.window = appCtx;
        vm.createContext(appCtx);
        vm.runInContext(codecSrc, appCtx);
        const codec = appCtx.lmPpv7Codec as ReturnType<typeof page>['C'];
        let deathScope: 'unit' | 'all' = 'all';
        const A = (new Function('window', 'LM', 'lmPpv7Codec', 'ogario', 'ogarcopythelb', 'LMPractice', '$', 'minimapCell', 'lmDeathScope',
            'return ({' + [
                ast.symbol('createView'),
                ast.symbol('_lmSendTeamExtras'),
                ast.symbol('sendPlayerSkinURL'),
                ast.symbol('sendPlayerData'),
                ast.symbol('sendPlayerState'),
                ast.symbol('sendPlayerSpawn'),
                ast.symbol('sendPlayerDeath'),
                ast.symbol('sendPlayerJoin'),
                ast.symbol('sendPlayerUpdate'),
                ast.symbol('_lmMetaSyncKey'),
                ast.symbol('sendServerData'),
                ast.symbol('_lmTeamRoom'),
                ast.symbol('checkPlayerID'),
                ast.symbol('readPpv7'),
                '_lmTeamSkinUrl: (u) => u || ""',
                'cacheCustomSkin: () => {}'
            ].join(',\n') + '});') as (...a: unknown[]) => Record<string, unknown>)(
            appCtx, appCtx.LM, codec, appCtx.ogario, appCtx.ogarcopythelb, appCtx.LMPractice, appCtx.$, appCtx.minimapCell, () => deathScope
        ) as {
            isSocketOpen(): boolean; sendBuffer(v: DataView | { buffer: ArrayBuffer }): boolean; strToBuff(op: number, s: string): ArrayBuffer;
            _lmSendTeamExtras(): void; sendPlayerSkinURL(): void; sendPlayerSpawn(newTeamLife?: boolean): void;
            sendPlayerDeath(): void; sendPlayerJoin(): void; sendPlayerUpdate(): boolean; sendDeltaRoom(): void;
            readPpv7(v: DataView): void;
            playerID: number; _lmSentExtras?: string; _lmSentBgpi?: number; teamPlayers: typeof tp;
            serverToken: string; region: string; gameMode: string; partyToken: string; user?: { userId?: string };
        };
        A.playerID = 4242;
        A.teamPlayers = tp;
        A.serverToken = 'srv1'; A.region = 'EU'; A.gameMode = ':ffa'; A.partyToken = 'pt';
        A.user = { userId: '998877' };
        A.isSocketOpen = () => true;
        A.strToBuff = () => new ArrayBuffer(2);
        A.sendBuffer = (v) => { sent.push(((v as DataView).buffer || v) as unknown as ArrayBuffer); return true; };

        /* First non-empty pSkin="%doge", REL-10: accountId must be 0 (never read userid/user.userId) */
        A._lmSendTeamExtras();
        const op44Set = sent.length === 1 ? new DataView(sent[0]!) : null;
        const setOk = !!op44Set && op44Set.getUint8(0) === 44 && op44Set.getUint32(1, true) === 0 && op44Set.getUint8(5) === 5;

        /* Receive rich op 16 setting _lmGameSkin="%doge", then remove skin -> sends explicit empty pSkin and readPpv7 clears _lmGameSkin */
        const pktSet = rich16Fixture({ playerID: 4242, clientID: 77, pSkin: '%doge' });
        A.readPpv7(new DataView(pktSet));
        const appliedSkin = tp[0]!._lmGameSkin === '%doge';
        (appCtx as { UserVanillaSkin: string }).UserVanillaSkin = '';
        sent.length = 0;
        A.sendPlayerSkinURL(); /* skin change in lobby/game immediately triggers empty op 44 */
        const op44Clear = sent.length === 2 ? new DataView(sent[1]!) : sent.length === 1 ? new DataView(sent[0]!) : null;
        const clearSentOk = !!op44Clear && op44Clear.getUint8(0) === 44 && op44Clear.getUint8(5) === 0;
        /* Server broadcasts op16 with down & 16 and len=0 -> readPpv7 clears _lmGameSkin */
        const pktClear = rich16Fixture({ playerID: 4242, clientID: 77, pSkin: '' });
        A.readPpv7(new DataView(pktClear));
        const clearedOnPeer = tp[0]!._lmGameSkin === '';

        /* Death + respawn (sendPlayerSpawn) resets _lmSentBgpi so quadrant restores */
        A._lmSentBgpi = 2;
        A.sendPlayerSpawn();
        const respawnResetsQ = A._lmSentBgpi === -1;
        Object.assign(tp[0]!, { alive: true, mass: 100, lbgpi: 2, positionInitialized: true, _lmGameSkin: "%doge" });
        const ownedUnits = [{ _lmTeamOwner: 4242, lbgpi: 2 }, { _lmTeamOwner: 3333, lbgpi: 1 }];
        Object.assign(A, { _lmTeamUnits: ownedUnits });
        A.readPpv7(new DataView(rich16Fixture({ playerID: 4242, clientID: 77, quadrant: -1 })));
        const invalidated = tp[0]!.lbgpi === -1 && ownedUnits[0]!.lbgpi === -1;
        A.readPpv7(new DataView(Uint8Array.from([16, 146, 16, 12, 0, 255, 0, 0]).buffer));
        check("AG-R04/R07: death and invalid orientation clear world state, retain identity, skin and other owner", invalidated && tp.length === 1 && tp[0]!.alive === false && tp[0]!.mass === 0 && tp[0]!._lmGameSkin === "%doge" && ownedUnits.length === 1 && ownedUnits[0]!._lmTeamOwner === 3333);
        sent.length = 0;
        deathScope = 'unit';
        A.sendPlayerSpawn(); A.sendPlayerDeath(); A.sendPlayerJoin();
        const partialLifePreserved = sent.length === 0;
        A.sendPlayerSpawn(true);
        const freshTeamLife = sent.length === 1 && new Uint8Array(sent[0]!)[0] === 1;
        const og = appCtx.ogario as { play: boolean; playerColor: string | null };
        og.play = false; og.playerColor = null;
        sent.length = 0;
        const secondaryMeta = A.sendPlayerUpdate() && sent.some((buf) =>
            hex(buf) === hex(codec.write20(4242, 'Me', '', '#ff0000', '').buffer as ArrayBuffer));
        deathScope = 'all';
        sent.length = 0;
        A.sendPlayerDeath();
        check('AG-R04/R05: partial life preserved, new relay life restored, secondary-only owner metadata, last death sent',
            partialLifePreserved && freshTeamLife && secondaryMeta && sent.length === 1 && new Uint8Array(sent[0]!)[0] === 2);
        const unicode = codec.write9("srv", "a".repeat(254) + String.fromCodePoint(0x1f600), "EU", "FFA", "");
        check("AG-R08: room field truncation does not split a Unicode code point", unicode.getUint8(8) === 254);

        check('REL-09 + REL-10 + restore: native pSkin removal sends empty opcode 44 and clears _lmGameSkin, accountId stays 0, sendPlayerSpawn resets _lmSentBgpi',
            setOk && appliedSkin && clearSentOk && clearedOnPeer && respawnResetsQ,
            JSON.stringify({ setOk, appliedSkin, clearSentOk, clearedOnPeer, respawnResetsQ }));
    }
    {
        /* 10. Dual-record alias dedup + REL-11 mixed-mode isolation + REL-12 drain & 246/247 pong watchdog */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000'); /* deltaPid = 4242 */
        p.relay.send(new Uint8Array([43, 1]).buffer);
        const s1 = p.made[1]!;
        p.open(s1);
        p.recv(s1, '00f5010000'); /* altPid = 501 */

        /* Rust dual-record alias [rustPid=601, deltaPid=4242] arrives BEFORE Delta 20/30 for 4242: must NOT create ghost 601 */
        const dvDual = new DataView(new ArrayBuffer(11));
        dvDual.setUint8(0, 16);
        dvDual.setUint16(1, 601, true); dvDual.setUint8(3, 8); dvDual.setInt8(4, 2);
        dvDual.setUint16(5, 4242, true); dvDual.setUint8(7, 8); dvDual.setInt8(8, 2);
        dvDual.setUint16(9, 0, true);
        p.got.length = 0;
        p.recv(s1, Buffer.from(dvDual.buffer).toString('hex'));
        const noGhostBeforeDelta = p.got.length === 0;
        /* When Delta 20 for 4242 arrives on s0, buffered 4242 quadrant flushes ONCE (never 601) */
        p.recv(s0, Buffer.from(p.C.write20(4242, 'PeerA', '', '#ff0000', '#00ff00').buffer).toString('hex'));
        const gotIds = p.got.map((g) => new DataView(bytes(g)).getUint8(0) === 16 ? p.C.read16(new DataView(bytes(g)))!.records.map((r) => r.playerID) : []).flat();
        const aliasCleanOk = noGhostBeforeDelta && gotIds.length === 1 && gotIds[0] === 4242;

        /* REL-11 mixed-mode: while masterOpen, s0 does not mirror chat/waves to Rust s1, and s1 legacy chat from Rust-only peer is isolated */
        const s1SentBeforeChat = s1.sent.length;
        p.relay.send(lmChat(101, 0, 'mixed mode primary chat'));
        const noDupToRust = s1.sent.length === s1SentBeforeChat;
        p.got.length = 0;
        p.recv(s1, Buffer.from(lmChat(777, 0, 'from rust-full peer')).toString('hex'));
        const altIsolatedWhileMaster = p.got.length === 0;
        /* Clear s0 echo timer from that chat so we test REL-12 drain cleanly */
        p.recv(s0, '01');

        /* REL-12(a): altSock 246/247 pong watchdog closes silent/blackholed altSock after 6s when 247 is missing */
        p.fire(25000); /* triggers s1.imAlive + s0.imAlive -> sends 246 on s1 and arms 6s pong timer */
        const s1AliveBefore6s = s1.readyState === 1;
        p.fire(6000);
        const altPongClosed = s1AliveBefore6s && s1.readyState === 3;

        /* REL-12(b): silent primary socket with stuck bufferedAmount > 0 across 6s drain watchdog fails over without chat/wave */
        const p2 = page(false), m0 = p2.made[0]!;
        p2.open(m0);
        p2.recv(m0, '0092100000');
        (m0 as unknown as { bufferedAmount: number }).bufferedAmount = 64;
        p2.fire(25000); /* silent imAlive sees bufferedAmount > 0 -> arms 6s drain timer */
        const stillOpenBefore6s = m0.readyState === 1;
        p2.fire(6000);
        const drainFailoverOk = stillOpenBefore6s && m0.readyState === 3 &&
            p2.made.length === 2 && p2.made[1]!.url === 'wss://api.legendmod.ml/team-ws' &&
            (p2.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === true;

        check('alias dedup + REL-11 mixed-mode isolation + REL-12 pong/drain silent-session watchdogs',
            aliasCleanOk && noDupToRust && altIsolatedWhileMaster && altPongClosed && drainFailoverOk,
            JSON.stringify({ aliasCleanOk, noDupToRust, altIsolatedWhileMaster, altPongClosed, drainFailoverOk, gotIds }));
    }
    {
        /* 11. #181 TAC-F01..F05: Agile tactical waves (op 45 types 9..11): no delayed pendingAltWave replay, room registration readiness,
         * sendWaveNow receipts, route-separated own-echo/namespace dedup (Rust PID == Delta PID collision), invalid point/type guards */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000'); /* deltaPid = 4242 */

        /* Room A registered BEFORE alt opens; send w9 while alt unready -> NO delayed replay after greeting (TAC-F01) */
        const mkStr16 = (op: number, s: string): ArrayBuffer => {
            const b = new ArrayBuffer(1 + s.length * 2), v = new DataView(b);
            v.setUint8(0, op);
            for (let i = 0; i < s.length; i++) v.setUint16(1 + i * 2, s.charCodeAt(i), true);
            return b;
        };
        const mkW = (pid: number, tp: number, x: number, y: number): ArrayBuffer => {
            const b = new ArrayBuffer(14), v = new DataView(b);
            v.setUint8(0, 45); v.setUint16(1, pid, true); v.setUint16(3, pid, true);
            v.setUint8(5, tp); v.setInt32(6, x, true); v.setInt32(10, y, true);
            return b;
        };
        const sendWave = (r: unknown, d: ArrayBuffer) => (r as { sendWaveNow(b: ArrayBuffer): { route: string; senderID: number } | null }).sendWaveNow(d);
        p.relay.send(mkStr16(16, 'roomA'));
        const s0Before = s0.sent.length;
        const w9 = mkW(4242, 9, 155, 16);
        const rBeforeOpen = sendWave(p.relay, w9);
        const s0Untouched = s0.sent.length === s0Before && rBeforeOpen === null;
        const altLazyOpened = p.made.length === 2 && p.made[1]!.url === 'wss://api.legendmod.ml/team-ws';
        const s1 = p.made[1]!;

        /* Room switched A -> B while alt still connecting; then open(alt) sends room B, then greeting op 0 -> NO prior wave queued/flushed */
        p.relay.send(mkStr16(16, 'roomB'));
        p.open(s1);
        p.recv(s1, '00f5010000'); /* altPid = 501 */
        const noDelayedWave = !s1.sent.some((b) => hex(b).indexOf('2d') === 0);

        /* Reject truncated (type 9, len 6) and unsupported Legend type (12) on both primary & agile (TAC-F02) */
        const badTrunc = new Uint8Array([45, 0, 0, 0, 0, 9]).buffer;
        const badType12 = mkW(4242, 12, 10, 20);
        const badRejected = sendWave(p.relay, badTrunc) === null && sendWave(p.relay, badType12) === null && !s0.sent.some((b) => hex(b).indexOf('2d') === 0);

        /* Absent altUrl: still must NOT fall back to primary s0 (TAC-F02) */
        const pNoAlt = page(false, '');
        pNoAlt.open(pNoAlt.made[0]!);
        pNoAlt.recv(pNoAlt.made[0]!, '0092100000');
        const nNoAltBefore = pNoAlt.made[0]!.sent.length;
        const noAltBlocked = sendWave(pNoAlt.relay, w9) === null && pNoAlt.made[0]!.sent.length === nNoAltBefore;

        /* AG-01: Fresh waves 4..11 when ready send ONLY to Agile s1 with receipt { route: 'agile', senderID: 501 } & zero primary traffic */
        const w4 = mkW(4242, 4, 155, 16);
        const w5 = mkW(4242, 5, 155, 16);
        const w8 = mkW(4242, 8, 155, 16);
        const r4 = sendWave(p.relay, w4);
        const r5 = sendWave(p.relay, w5);
        const r8 = sendWave(p.relay, w8);
        const receipt = sendWave(p.relay, w9);
        const s0HasAnyWave = s0.sent.some((b) => hex(b).indexOf('2d') === 0);
        const sentFreshOk = !!r4 && r4.route === 'agile' && r4.senderID === 501 &&
            !!r5 && r5.route === 'agile' && !!r8 && r8.route === 'agile' &&
            !!receipt && receipt.route === 'agile' && receipt.senderID === 501 &&
            s1.sent.some((b) => hex(b).indexOf('2df501f50104') === 0) &&
            s1.sent.some((b) => hex(b).indexOf('2df501f50109') === 0) && !s0HasAnyWave;
        /* Also test app-less raw p.relay.send(w4) directly never leaks to s0 when altUrl='' */
        pNoAlt.relay.send(w4);
        const rawW4Blocked = pNoAlt.made[0]!.sent.length === nNoAltBefore;
        p.fire(6001);
        const noFalseFailover = (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === false && s0.readyState === 1;

        /* TAC-F04 + AG-01: Primary only receives 4..8 (drops 9..11); Agile receives 4..11 with raw sender PID */
        const evLog: Array<{ data: ArrayBuffer; lmRoute?: string; lmAltColorPid?: number; lmExtPosOnly?: boolean }> = [];
        const prevOnmsg = p.relay.onmessage;
        (p.relay as unknown as { onmessage: ((ev: { data: ArrayBuffer }) => void) | null }).onmessage = (ev: { data: ArrayBuffer }) => {
            evLog.push(ev as { data: ArrayBuffer; lmRoute?: string; lmAltColorPid?: number; lmExtPosOnly?: boolean });
        };
        p.recv(s0, hex(mkW(888, 9, 10, 20))); /* tactical type 9 on primary -> dropped! */
        p.recv(s0, hex(mkW(777, 4, 30, 40))); /* legacy receive-only wave 4 on primary -> primary! */
        p.recv(s1, hex(mkW(601, 4, 50, 60))); /* plain wave 4 on Agile while masterOpen -> agile! */
        p.recv(s1, hex(mkW(501, 9, 155, 16))); /* own Agile echo (501) */
        p.recv(s1, hex(mkW(4242, 9, 155, 16))); /* DIFFERENT Rust peer whose PID 4242 == Delta PID! */
        p.recv(s1, hex(mkW(4242, 9, 155, 16))); /* exact duplicate from 4242 */
        p.relay.onmessage = prevOnmsg;
        const routesClean = evLog.length === 5 &&
            evLog[0]!.lmRoute === 'primary' && new DataView(evLog[0]!.data).getUint8(5) === 4 &&
            evLog[1]!.lmRoute === 'agile' && new DataView(evLog[1]!.data).getUint16(1, true) === 601 &&
            evLog[2]!.lmRoute === 'agile' && new DataView(evLog[2]!.data).getUint16(1, true) === 501 &&
            evLog[3]!.lmRoute === 'agile' && new DataView(evLog[3]!.data).getUint16(1, true) === 4242 &&
            evLog[4]!.lmRoute === 'agile' && new DataView(evLog[4]!.data).getUint16(1, true) === 4242;

        /* app-ppv7 with real relay receipt + namespace-safe own-echo suppression + sendTeamWave + invalid explicit coordinate rejection (TAC-F03/F04/F05 + AG-01/02) */
        const ppv7Src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-ppv7.js'), 'utf8').replace(/\r\n/g, '\n');
        const ast = sourceAst.symbols(ppv7Src, 'app-ppv7.js');
        let curSess = 'live';
        const lmFake = { mapOffsetFixed: true, mapOffsetX: 100, mapOffsetY: -50, isLegendWorld: false, cursorX: 999, cursorY: 999, viewScale: 1, canvasWidth: 1000, canvasHeight: 800,
            Waves: [] as Array<{ x: number; y: number; color: string }>, _lmPings: [] as Array<{ x: number; y: number; type: number; label: string; color: string }>,
            sendWaves(this: { Waves: Array<{ x: number; y: number; color: string }> }, x: number, y: number, color: string) { this.Waves.push({ x, y, color }); } };
        const appObj = Object.assign((new Function('window', 'LM', 'ogario', 'ogarcopythelb', 'defaultSettings', 'LMPractice', 'lmSessionType', 'lmT',
            'return ({' + ['handleMessage', 'readMessage', 'lmPingLabel', 'lmPingColor', 'addLmPing', 'lmWaveOffsetX', 'lmWaveOffsetY', 'lmTeamScale', 'lmWaveStats', 'lmWaveSeen', 'lmWaveSenderIndex', 'checkPlayerID', 'readWavePing', 'sendTeamWave', 'sendTeamPing', 'sendWavePing', '_lmRelayOpen', 'lmWaveRoute', 'lmMarkerPoint']
                .map((n) => ast.symbol('application/' + n)).join(',\n') + '});') as (...a: unknown[]) => Record<string, unknown>)(
            { legendmod: lmFake, LM: lmFake, ogarioWS: p.relay, LMPractice: { on: false }, drawRender: { camX: 0, camY: 0 } },
            lmFake, lmFake, { color: '#00cc88' }, { splitRangeColor: '#00cc88' }, { on: false }, () => curSess,
            (k: string) => k === 'game2.ctxAttack' ? 'Attack' : k === 'game2.ctxFight' ? 'Fight' : k === 'game2.ctxRun' ? 'Run' : k
        ), { playerID: 4242, teamPlayers: [{ id: 4242, color: '#33aaff' }], _lmWaveSent: [], _lmWaveRecv: [] }) as unknown as {
            sendTeamWave(x?: number, y?: number): void;
            sendTeamPing(t: number, x?: number, y?: number): void;
            handleMessage(ev: unknown): void;
            lmWaveStats(): { sent: number; notSent: number; ownEcho: number; duplicate: number; shown: number };
        };
        appObj.sendTeamWave(NaN, 15); /* explicit NaN MUST reject rather than falling back to cursorX/Y */
        appObj.sendTeamWave(77, 88);  /* valid captured right-click wave 4 -> sends ONLY via Agile s1 */
        appObj.sendTeamPing(9, NaN, 20); /* explicit NaN MUST reject rather than falling back to cursorX/Y */
        appObj.sendTeamPing(9, 55, 66);  /* valid captured right-click -> sends via p.relay.sendWaveNow (agile, senderID=501) */
        appObj.handleMessage(evLog[1]);   /* plain wave 4 from Agile 601 -> SHOWN! */
        appObj.handleMessage(evLog[2]);   /* own Agile echo (501) -> suppressed! */
        appObj.handleMessage(evLog[3]);   /* different Rust peer whose PID 4242 == Delta PID -> SHOWN! */
        appObj.handleMessage(evLog[4]);   /* duplicate from 4242 -> suppressed! */
        curSess = 'practice';
        appObj.sendTeamPing(11, 77, 88); /* suppressed in practice! */
        appObj.sendTeamWave(77, 88);     /* suppressed in practice! */
        const wst = appObj.lmWaveStats();
        const appPingsOk = lmFake.Waves.length === 4 && lmFake._lmPings.length === 2 &&
            lmFake.Waves[0]!.x === 77 && lmFake.Waves[0]!.y === 88 &&
            lmFake._lmPings[0]!.label === 'Attack' && lmFake._lmPings[0]!.color === '#ff4d4f' && lmFake._lmPings[0]!.x === 55 && lmFake._lmPings[0]!.y === 66 &&
            wst.sent === 2 && wst.ownEcho === 1 && wst.duplicate === 1 && wst.shown === 2 && !s0.sent.some((b) => hex(b).indexOf('2d') === 0);

        check('#181 TAC-F01..F05 + AG-01: all waves 4..11 Agile-only, room gate, zero primary/altUrl leak, sendTeamWave coords, namespace-safe echo vs peer PID collision',
            s0Untouched && altLazyOpened && noDelayedWave && badRejected && noAltBlocked && rawW4Blocked && sentFreshOk && noFalseFailover && routesClean && appPingsOk,
            JSON.stringify({ s0Untouched, altLazyOpened, noDelayedWave, badRejected, noAltBlocked, rawW4Blocked, sentFreshOk, noFalseFailover, routesClean, appPingsOk, wst, pings: lmFake._lmPings }));
    }
    {
        /* 12. #181 AG-03 & AG-04: Extended 0x4C op 30 routes ONLY via Agile, reconciles verified Delta owner without ghost teammate, and Delta primary enforces legacy allowlist */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000'); /* own deltaPid = 4242 */
        const mkRoom = (s: string): ArrayBuffer => {
            const b = new ArrayBuffer(1 + s.length * 2), v = new DataView(b);
            v.setUint8(0, 16);
            for (let i = 0; i < s.length; i++) v.setUint16(1 + i * 2, s.charCodeAt(i), true);
            return b;
        };
        const mkExt30 = (pid: number, slots: Array<{ slot: number; x: number; y: number; mass: number; nick: string }>): ArrayBuffer => {
            let extra = 3;
            for (const sl of slots) extra += 14 + sl.nick.length * 2;
            const b = new ArrayBuffer(17 + extra), v = new DataView(b);
            v.setUint8(0, 30); v.setUint32(1, pid, true);
            v.setInt32(5, 100, true); v.setInt32(9, -200, true); v.setUint32(13, 1200, true);
            v.setUint8(17, 0x4C); v.setUint8(18, 1); v.setUint8(19, slots.length);
            let off = 20;
            for (const sl of slots) {
                v.setUint8(off, sl.slot); v.setInt32(off + 1, sl.x, true); v.setInt32(off + 5, sl.y, true);
                v.setUint32(off + 9, sl.mass, true); v.setUint8(off + 13, sl.nick.length); off += 14;
                for (let ci = 0; ci < sl.nick.length; ci++, off += 2) v.setUint16(off, sl.nick.charCodeAt(ci), true);
            }
            return b;
        };
        const mkPlain30 = (pid: number, x: number, y: number, mass: number): ArrayBuffer => {
            const b = new ArrayBuffer(17), v = new DataView(b);
            v.setUint8(0, 30); v.setUint32(1, pid, true);
            v.setInt32(5, x, true); v.setInt32(9, y, true); v.setUint32(13, mass, true);
            return b;
        };

        p.relay.send(mkRoom('ag03room'));
        const s0PreExt = s0.sent.length;
        /* Plain 17-byte 30 still goes via Delta s0 ONLY; extended 0x4C 30 lazily opens Agile and NEVER touches s0 */
        p.relay.send(mkPlain30(4242, 300, 400, 900));
        const extNonEmpty = mkExt30(4242, [{ slot: 2, x: 900, y: 1400, mass: 350, nick: 'Unit2' }]);
        const extEmpty = mkExt30(4242, []);
        p.relay.send(extNonEmpty);
        const s1 = p.made[1];
        const lazyAltOk = p.made.length === 2 && !!s1 && s1.url === 'wss://api.legendmod.ml/team-ws';
        if (s1) { p.open(s1); p.recv(s1, '00f5010000'); } /* own altPid = 501 */
        const s0BeforeSend = s0.sent.length;
        p.relay.send(extNonEmpty);
        p.relay.send(extEmpty);
        /* Unrelated / unknown opcode 77 and op 43/44 must NEVER leave onto Delta s0 */
        p.relay.send(new Uint8Array([77, 1, 2, 3]).buffer);
        p.relay.send(new Uint8Array([43, 1]).buffer);
        /* Truncated op 30 (19 bytes) dropped everywhere */
        const trunc30 = new Uint8Array(19); trunc30[0] = 30;
        p.relay.send(trunc30.buffer);
        const s0AllPlainOnly = s0.sent.slice(s0PreExt).every((b) => {
            if (typeof b === 'number' || typeof b === 'string') return true;
            const dv = new DataView(b as ArrayBuffer);
            const op = dv.getUint8(0);
            return op !== 43 && op !== 44 && op !== 45 && !(op === 30 && dv.byteLength !== 17) && op !== 77;
        }) && s0.sent.length === s0BeforeSend;
        const s1SentHex = s1 ? s1.sent.map(hex) : [];
        const altAliasAndExtOk = s1SentHex.some((h) => h.indexOf('2c' + '92100000') === 0) &&
            s1SentHex.some((h) => h.indexOf('1ef5010000') === 0 && h.length > 34) &&
            s1SentHex.some((h) => h.indexOf('1ef5010000') === 0 && h.length === 40);

        /* Incoming verification: register peer Delta 777 on s0, receive dual op16 [rust 888, delta 777] on s1,
         * and collide unverified rust 777 on s1 -> ONLY verified rust 888 resolves to owner 777! */
        const b777 = rich16Fixture({ playerID: 777, clientID: 0, nick: 'Peer', customSkin: '' });
        if (b777) p.recv(s0, hex(b777));
        const pair = new Uint8Array([
            16,
            0x78, 0x03, 8, 2,
            0x09, 0x03, 8, 2,
            0, 0
        ]);
        const delivered: Array<{ data: ArrayBuffer; lmRoute?: string; lmAltColorPid?: number; lmExtPosOnly?: boolean }> = [];
        p.relay.onmessage = (ev: { data: ArrayBuffer }) => { delivered.push(ev as typeof delivered[number]); };
        /* Malformed op 30 (len 21) on s0 -> blocked; valid plain 17 on s0 -> delivered */
        const bad21 = new Uint8Array(21); bad21[0] = 30;
        p.recv(s0, hex(bad21.buffer));
        p.recv(s0, hex(mkPlain30(777, 111, 222, 500)));
        if (s1) {
            p.recv(s1, hex(pair.buffer)); /* maps rustPid 888 -> deltaPid 777 */
            delivered.length = 1; /* keep the primary plain30, isolate the incoming op30 checks next */
            p.recv(s1, hex(mkExt30(777, [{ slot: 2, x: 50, y: 60, mass: 120, nick: 'FakeCol' }]))); /* unverified numeric collision 777 -> DROPPED */
            p.recv(s1, hex(mkExt30(888, [{ slot: 2, x: 777, y: 888, mass: 450, nick: 'RealMb' }]))); /* verified alias 888 -> DELIVERED for owner 777! */
        }
        const recvIsolationOk = delivered.length === 2 &&
            !('lmExtPosOnly' in delivered[0]!) &&
            delivered[1]!.lmRoute === 'agile' && delivered[1]!.lmAltColorPid === 777 && delivered[1]!.lmExtPosOnly === true;

        /* AG-04 / AG-R05 application allowlist boundary: sendBuffer allows legacy allowlist (17B 30, 100) and blocks 43/44/45, extended 30 & unknown opcodes on direct external WebSocket even if ogarioWS is unset */
        const ppv7Src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-ppv7.js'), 'utf8').replace(/\r\n/g, '\n');
        const ppv7Ast = sourceAst.symbols(ppv7Src, 'app-ppv7.js');
        const directSent: ArrayBuffer[] = [];
        const directApp = Object.assign((new Function('window', 'return ({' + ppv7Ast.symbol('application/sendBuffer') + '});') as (w: unknown) => {
            sendBuffer(v: DataView): void;
        })({ ogarioWS: null }), {
            socket: { readyState: 1, url: 'wss://chat.delt.io/ws?020', send(b: ArrayBuffer) { directSent.push(b); } }
        });
        directApp.sendBuffer(new DataView(new Uint8Array([43, 1]).buffer));
        directApp.sendBuffer(new DataView(new Uint8Array([44, 0, 0, 0, 0, 0]).buffer));
        directApp.sendBuffer(new DataView(new Uint8Array([45, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0]).buffer));
        directApp.sendBuffer(new DataView(new Uint8Array([77, 1, 2, 3]).buffer));
        directApp.sendBuffer(new DataView(extNonEmpty));
        directApp.sendBuffer(new DataView(mkPlain30(4242, 10, 20, 300)));
        directApp.sendBuffer(new DataView(new Uint8Array([100, 101, 0, 0, 0, 0, 0, 0, 0, 0, 65, 0]).buffer));
        const directGuardOk = directSent.length === 2 && directSent[0]!.byteLength === 17 && new DataView(directSent[0]!).getUint8(0) === 30 && new DataView(directSent[1]!).getUint8(0) === 100;

        /* AG-R01 & AG-R02: roomSeq/relayGen scoping on wave dedup, no colliding raw Rust PID color bleed in extras-only mode, single-record op 16 isolation (AG-R04) */
        const rWaveEnv = (() => {
            const lmR = { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, isLegendWorld: false, cursorX: 0, cursorY: 0, viewScale: 1, canvasWidth: 1000, canvasHeight: 800,
                Waves: [] as Array<{ x: number; y: number; color: string }>, _lmPings: [] as unknown[],
                sendWaves(this: { Waves: Array<{ x: number; y: number; color: string }> }, x: number, y: number, color: string) { this.Waves.push({ x, y, color }); } };
            const appR = Object.assign((new Function('window', 'LM', 'ogario', 'ogarcopythelb', 'defaultSettings', 'LMPractice', 'lmSessionType', 'lmT',
                'return ({' + ['handleMessage', 'readMessage', 'lmPingLabel', 'lmPingColor', 'addLmPing', 'lmWaveOffsetX', 'lmWaveOffsetY', 'lmTeamScale', 'lmWaveStats', 'lmWaveSeen', 'lmWaveSenderIndex', 'checkPlayerID', 'readWavePing', 'sendTeamWave', 'sendWavePing', '_lmRelayOpen', 'lmWaveRoute', 'lmMarkerPoint']
                    .map((n) => ppv7Ast.symbol('application/' + n)).join(',\n') + '});') as (...a: unknown[]) => Record<string, unknown>)(
                { legendmod: lmR, LM: lmR, ogarioWS: null, LMPractice: { on: false }, drawRender: { camX: 0, camY: 0 } },
                lmR, lmR, { color: '#00cc88' }, { splitRangeColor: '#00cc88' }, { on: false }, () => 'live', (k: string) => k
            ), { playerID: 4242, teamPlayers: [{ id: 4242, color: '#ff00ff' }], _lmWaveSent: [], _lmWaveRecv: [] }) as unknown as {
                handleMessage(ev: unknown): void;
                lmWaveStats(): { shown: number; duplicate: number };
            };
            const w4same = new ArrayBuffer(14), wv = new DataView(w4same);
            wv.setUint8(0, 45); wv.setUint16(1, 4242, true); wv.setUint16(3, 4242, true); wv.setUint8(5, 4); wv.setInt32(6, 50, true); wv.setInt32(10, 60, true);
            appR.handleMessage({ data: w4same, lmRoute: 'agile', lmAltColorPid: 0, lmAltExtrasOnly: true, lmWaveRoomSeq: 1, lmWaveRelayGen: 1 });
            appR.handleMessage({ data: w4same, lmRoute: 'agile', lmAltColorPid: 0, lmAltExtrasOnly: true, lmWaveRoomSeq: 2, lmWaveRelayGen: 1 }); /* different roomSeq -> NOT dup! */
            appR.handleMessage({ data: w4same, lmRoute: 'agile', lmAltColorPid: 0, lmAltExtrasOnly: true, lmWaveRoomSeq: 2, lmWaveRelayGen: 2 }); /* different relayGen -> NOT dup! */
            const noBleed = lmR.Waves.length === 3 && lmR.Waves.every((w) => w.color === '#00e6ff'); /* must NOT steal Delta 4242 #ff00ff! */
            return { noBleed, stats: appR.lmWaveStats() };
        })();
        /* AG-R04: dual alias op 16 [rustPid=777, deltaPid=999] when colliding 777 IS in masterPeers but deltaPid 999 is NOT
         * must NEVER deliver to unrelated Delta peer 777 and stays buffered in pendingMasterExtras until 999 arrives;
         * AG-R01: internal Agile socket reconnect inside same wrapper gets distinct lmWaveRelayGen */
        let unverifiedDual16Held = false;
        let innerReconGenOk = false;
        if (s1) {
            const before16 = delivered.length;
            p.recv(s1, hex(new Uint8Array([16, 0x09, 0x03, 8, 2, 0xe7, 0x03, 8, 2, 0, 0]).buffer)); /* [777, 999]: 777 in masterPeers, 999 NOT! */
            unverifiedDual16Held = delivered.length === before16;

            const sendWaveFn = (p.relay as unknown as { sendWaveNow(b: ArrayBuffer): { route: string; senderID: number; relayGen?: number; roomSeq?: number } | null }).sendWaveNow;
            const wB = new ArrayBuffer(14), wBv = new DataView(wB);
            wBv.setUint8(0, 45); wBv.setUint16(1, 501, true); wBv.setUint16(3, 501, true); wBv.setUint8(5, 4); wBv.setInt32(6, 10, true); wBv.setInt32(10, 20, true);
            const recBefore = sendWaveFn(wB);
            s1.readyState = 3; s1.onclose!();
            p.fire(5000);
            const s2 = p.made.filter((m) => m.url === 'wss://api.legendmod.ml/team-ws').pop();
            if (s2 && s2 !== s1) {
                p.open(s2);
                p.recv(s2, '00f5010000');
                const recAfter = sendWaveFn(wB);
                p.recv(s2, hex(wB));
                const ev2 = delivered[delivered.length - 1] as { lmWaveRelayGen?: number } | undefined;
                innerReconGenOk = !!recBefore && !!recAfter &&
                    typeof recBefore.relayGen === 'number' && typeof recAfter.relayGen === 'number' &&
                    recAfter.relayGen > recBefore.relayGen && ev2?.lmWaveRelayGen === recAfter.relayGen;
            }
        }
        /* AG-R03: _lmTeamUnitsOut does NOT clear _lmTeamUnitsSent when Agile rejects empty clear */
        const unitsRetryOk = (() => {
            const fakeRelay = { readyState: 1, isFake: true, send() { }, sendExtPos30Now: () => false };
            const appU = Object.assign((new Function('window', 'LM', 'lmSessionType', 'lmMbUnits', 'lmMbAlive', 'lmMbSlotOf',
                'return ({' + ['createView', 'lmTeamWorldXY', 'lmTeamScale', '_lmTeamUnitsOut', 'sendBuffer']
                    .map((n) => ppv7Ast.symbol('application/' + n)).join(',\n') + '});') as (...a: unknown[]) => Record<string, unknown>)(
                { legendmod: { isLegendWorld: false, _lmBorderKX: 1, _lmBorderKY: 1 }, ogarioWS: fakeRelay },
                { isLegendWorld: false, _lmBorderKX: 1, _lmBorderKY: 1 }, () => 'live', (out: unknown[]) => { out.length = 0; return out; }, () => false, () => 0
            ), { socket: fakeRelay, _lmTeamUnitsSent: true }) as unknown as {
                _lmTeamUnitsSent: boolean;
                _lmTeamUnitsOut(m: DataView): boolean;
            };
            const main17 = new DataView(new ArrayBuffer(17));
            const firstFalse = appU._lmTeamUnitsOut(main17) === false && appU._lmTeamUnitsSent === true;
            fakeRelay.sendExtPos30Now = () => true;
            const retryTrue = appU._lmTeamUnitsOut(main17) === true && appU._lmTeamUnitsSent === false;
            return firstFalse && retryTrue;
        })();

        check('#181 AG-03, AG-04 & AG-R01..R05: 0x4C multibox Agile-only with verified alias reconciliation, empty clear retry, per-conn wave gen, no PID bleed, strict allowlist',
            lazyAltOk && s0AllPlainOnly && altAliasAndExtOk && recvIsolationOk && directGuardOk && rWaveEnv.noBleed && unverifiedDual16Held && innerReconGenOk && unitsRetryOk,
            JSON.stringify({ lazyAltOk, s0AllPlainOnly, altAliasAndExtOk, recvIsolationOk, directGuardOk, rWaveEnv, unverifiedDual16Held, innerReconGenOk, unitsRetryOk, deliveredCount: delivered.length, s1SentHex }));
    }
    /* #190 Legend Voice: on-demand Agile-only opcode 48 routing, stale connGen rejection, capture cancellation,
     * PTT focus-loss clearing, WorkQueue overflow guard, public-room TURN privacy gate & mesh math */
    pending.push((async () => {
        const stoppedTracks: string[] = [];
        let gumCalls = 0;
        let resolveLateGum!: (s: unknown) => void;
        let blockGum = false;
        const fakePeersCreated: Array<{ config: Record<string, unknown>; closed: boolean; candidates: unknown[]; pc: FakePc }> = [];
        const docListeners: Record<string, Array<(e?: unknown) => void>> = {};
        const winListeners: Record<string, Array<(e?: unknown) => void>> = {};
        const createdEls: Array<Record<string, unknown>> = [];
        const buttonClicks = new Map<Record<string, unknown>, () => void>();
        const makeEl = (tag: string): Record<string, unknown> => {
            const el: Record<string, unknown> = {
                tagName: tag.toUpperCase(), id: '', className: '', textContent: '', value: '', checked: false,
                style: {}, children: [], attrs: new Map<string, string>(),
                autoplay: false, hidden: false, muted: false, volume: 1, srcObject: null,
                setAttribute(k: string, v: string) { (this.attrs as Map<string, string>).set(k, v); },
                getAttribute(k: string) { return (this.attrs as Map<string, string>).get(k) ?? null; },
                append(...nodes: unknown[]) { (this.children as unknown[]).push(...nodes); },
                appendChild(n: unknown) { (this.children as unknown[]).push(n); return n; },
                pause() {}, remove() {}, play: async () => {}, addEventListener(kind: string, fn: (ev: unknown) => void) {
                    if (kind === 'click') buttonClicks.set(this, () => fn({ preventDefault() {}, stopPropagation() {} }));
                }
            };
            createdEls.push(el);
            return el;
        };
        const fakeBody = makeEl('body');
        const fakeTop5 = makeEl('div'); fakeTop5.id = 'top5-hud';
        const fakeTag = { value: 'TAG1' };
        const mic = makeEl('button'); mic.id = 'VoiceBtn';
        const micIcon = makeEl('i'); micIcon.id = 'VoiceMicIcon';
        const speaker = makeEl('button'); speaker.id = 'VoiceSpeakerBtn';
        const speakerIcon = makeEl('i'); speakerIcon.id = 'VoiceSpeakerIcon';
        const prefs = { voiceMicrophone: false, voiceSpeaker: true };
        const press = (b: Record<string, unknown>) => buttonClicks.get(b)!();
        let storageReadsAtLoad = 0;

        class FakePc {
            iceConnectionState = 'new';
            connectionState = 'new';
            remoteDescription: unknown = null;
            localDescription: { type: string; sdp: string; toJSON(): { type: string; sdp: string } } | null = null;
            onicecandidate: ((e: unknown) => void) | null = null;
            ontrack: ((e: unknown) => void) | null = null;
            onconnectionstatechange: (() => void) | null = null;
            sender = { track: null as unknown, replaceTrack: async (t: unknown) => { this.sender.track = t; } };
            rec: { config: Record<string, unknown>; closed: boolean; candidates: unknown[]; pc: FakePc };
            constructor(cfg: Record<string, unknown>) {
                this.rec = { config: cfg, closed: false, candidates: [], pc: this };
                fakePeersCreated.push(this.rec);
            }
            addTransceiver() { return { sender: this.sender }; }
            async createOffer() { return { type: 'offer', sdp: 'v=0' }; }
            async createAnswer() { return { type: 'answer', sdp: 'v=0' }; }
            async setLocalDescription(d: { type: string; sdp: string }) {
                this.localDescription = { ...d, toJSON: () => ({ type: d.type, sdp: d.sdp }) };
            }
            async setRemoteDescription(d: unknown) { this.remoteDescription = d; }
            async addIceCandidate(c: unknown) { this.rec.candidates.push(c); }
            async getStats() {
                const m = new Map<string, unknown>();
                m.set('t1', { type: 'transport', selectedCandidatePairId: 'cp1' });
                m.set('cp1', { localCandidateId: 'lc1', remoteCandidateId: 'rc1' });
                m.set('lc1', { candidateType: 'host' });
                m.set('rc1', { candidateType: 'srflx' });
                m.set('rtp1', { kind: 'audio', type: 'outbound-rtp', bytesSent: 1200 });
                m.set('rtp2', { kind: 'audio', type: 'inbound-rtp', bytesReceived: 3400 });
                return m;
            }
            close() { this.rec.closed = true; }
        }

        const p = page(false);
        Object.assign(p.win, {
            RTCPeerConnection: FakePc,
            TextEncoder, TextDecoder, Promise, RangeError,
            ogarioWS: p.relay,
            defaultmapsettings: prefs,
            lmSettingSet(k: keyof typeof prefs, v: boolean) { prefs[k] = v; return true; },
            lmUtil: {
                lsGet(k: string) { storageReadsAtLoad++; if (k === 'lmVoiceDirectConsent') return '1'; return null; },
                lsSet() {}
            },
            navigator: {
                permissions: { query: async () => ({ state: 'granted' }) },
                mediaDevices: {
                    async getUserMedia() {
                        gumCalls++;
                        if (blockGum) return await new Promise((res) => { resolveLateGum = res; });
                        const track = { readyState: 'live', enabled: true, onended: null as (() => void) | null, stop() { stoppedTracks.push('live'); } };
                        return { getTracks: () => [track], getAudioTracks: () => [track] };
                    }
                }
            },
            addEventListener(ev: string, fn: (e?: unknown) => void) { (winListeners[ev] ||= []).push(fn); }
        });
        Object.assign(p.win.document as Record<string, unknown>, {
            readyState: 'complete', hidden: false, body: fakeBody, head: makeEl('head'),
            getElementById: (id: string) => id === 'top5-hud' ? fakeTop5 : (id === 'clantag' ? fakeTag : createdEls.find((e) => e.id === id) || null),
            createElement: makeEl,
            addEventListener(ev: string, fn: (e?: unknown) => void) { (docListeners[ev] ||= []).push(fn); }
        });

        const s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000');
        p.relay.send(new Uint8Array([43, 2]).buffer);
        const s1 = p.made[1]!;
        p.open(s1);
        p.recv(s1, '0055000000');
        p.recv(s1, '01');

        vm.runInContext(rd('LMexpress/modules/voice/voice-room.js'), p.win);
        const LMv = (p.win.LM as { voice: {
            onRelayPacket(b: ArrayBuffer, g?: number): void;
            onTransportReset(k?: 'transport' | 'room', g?: number): void;
            onRoomReady(): void;
            setPttHeld(h: boolean): void;
            toggleMute(): void;
            estimateVoiceMesh(r: number, n: number): { peerPairs: number; aggregateUploadMbps: number };
            _room: {
                mesh: {
                    enableMicrophone(): Promise<void>;
                    listen(): void;
                    leave(): void;
                    setPushToTalk(on: boolean): void;
                    txState: { keyHeld: boolean; inputSuppressed: boolean };
                    capture: { track: { enabled: boolean } | null };
                    peers: Map<string, { pc: FakePc; localMuted: boolean }>;
                    mode: string;
                    deafened: boolean;
                    passphrase: string;
                };
                VoiceWorkQueue: new (limit?: number) => {
                    invalidate(): void;
                    enqueue(w: (ok: () => boolean) => Promise<void>, err: (e: unknown) => void): boolean;
                };
                inspectVoiceRoute(pc: unknown): Promise<{ relayed: boolean | null; bytesSent: number; bytesReceived: number }>;
            };
        } }).voice;

        const zeroBootVoiceTraffic = gumCalls === 0 && storageReadsAtLoad === 0 &&
            !s0.sent.some((b: Frame) => typeof b !== 'number' && new DataView(b).getUint8(0) === 48) &&
            !s1.sent.some((b: Frame) => typeof b !== 'number' && new DataView(b).getUint8(0) === 48);
        check('#190 V1: loading voice-room reads no storage, captures no mic, and sends zero voice packets on join', zeroBootVoiceTraffic);

        const deltaBefore = s0.sent.length;
        const altBefore = s1.sent.length;
        await LMv._room.mesh.enableMicrophone();
        const lastAlt = s1.sent[s1.sent.length - 1]!;
        const sentToAltOnly = s0.sent.length === deltaBefore && s1.sent.length === altBefore + 1 &&
            typeof lastAlt !== 'number' &&
            new DataView(lastAlt).getUint8(0) === 48 &&
            new DataView(lastAlt).getUint8(1) === 1;
        check('#190 V2: voice membership routes strictly over Agile socket and never to Delta', sentToAltOnly);

        const mkRosterHex = (ep: string, rev: number, active: boolean, selfId: string, peers: Array<{ id: string; mode: string; nick: string }>) => {
            const payload = new TextEncoder().encode(JSON.stringify({ epoch: ep, revision: rev, self: selfId, active, phase: active ? 'active' : 'suspended', trusted: true, peers }));
            const b = new Uint8Array(2 + payload.length); b[0] = 48; b[1] = 2; b.set(payload, 2);
            return Buffer.from(b).toString('hex');
        };
        p.recv(s1, mkRosterHex('v1', 1, true, 'p1_1', [{ id: 'p1_1', mode: 'speak', nick: 'Me' }, { id: 'p2_2', mode: 'speak', nick: 'Mate' }]));
        await new Promise((r) => setTimeout(r, 10));
        const peerCreatedAndOffered = fakePeersCreated.length === 1 && !fakePeersCreated[0]!.closed &&
            s1.sent.some((b: Frame) => typeof b !== 'number' && new DataView(b).getUint8(0) === 48 && new DataView(b).getUint8(1) === 4);

        const rt = await LMv._room.inspectVoiceRoute(fakePeersCreated[0]!.pc);
        check('#190 V3a: active roster creates peer connection, initiates deterministic offer, and inspects RTP route',
            peerCreatedAndOffered && rt.relayed === false && rt.bytesSent === 1200 && rt.bytesReceived === 3400);

        s1.readyState = 3; s1.onclose!();
        const closedOnReset = fakePeersCreated[0]!.closed && LMv._room.mesh.mode === 'off';
        LMv.onRelayPacket(bytes(mkRosterHex('v1', 99, true, 'p1_1', [{ id: 'p1_1', mode: 'speak', nick: 'Me' }])), 1);
        const ignoredStaleGen = LMv._room.mesh.peers.size === 0 && LMv._room.mesh.mode === 'off';
        check('#190 V3b: transport reset tears down peers and stale connGen frames are discarded', closedOnReset && ignoredStaleGen);

        p.fire(5000);
        const s2 = p.made[p.made.length - 1]!;
        p.open(s2);
        p.recv(s2, '0056000000');
        p.recv(s2, '01');
        await LMv._room.mesh.enableMicrophone();
        LMv._room.mesh.setPushToTalk(true);
        LMv.setPttHeld(true);
        const heldTransmitting = LMv._room.mesh.capture.track!.enabled === true;
        (winListeners.blur || []).forEach((fn) => fn());
        const blurClearedPtt = !LMv._room.mesh.txState.keyHeld && LMv._room.mesh.txState.inputSuppressed && LMv._room.mesh.capture.track!.enabled === false;
        (winListeners.focus || []).forEach((fn) => fn());
        LMv.setPttHeld(true);
        (docListeners.focusin || []).forEach((fn) => fn({ target: { tagName: 'INPUT' } }));
        const inputClearedPtt = !LMv._room.mesh.txState.keyHeld && LMv._room.mesh.capture.track!.enabled === false;
        check('#190 V4: Push-to-Talk clears held state on blur and input focus', heldTransmitting && blurClearedPtt && inputClearedPtt);

        LMv._room.mesh.leave();
        blockGum = true;
        const pendingMic = LMv._room.mesh.enableMicrophone();
        LMv._room.mesh.leave();
        let lateStopped = false;
        const lateTrack = { readyState: 'live', enabled: true, onended: null, stop() { lateStopped = true; } };
        resolveLateGum({ getTracks: () => [lateTrack], getAudioTracks: () => [lateTrack] });
        await pendingMic;
        blockGum = false;
        check('#190 V5: late getUserMedia track resolved after leave/room-switch is stopped immediately', lateStopped && LMv._room.mesh.mode === 'off');

        const q = new LMv._room.VoiceWorkQueue(2);
        const r1 = q.enqueue(async () => { await new Promise((r) => setTimeout(r, 15)); }, () => {});
        const r2 = q.enqueue(async () => {}, () => {});
        const r3 = q.enqueue(async () => {}, () => {});
        const meshEst = LMv.estimateVoiceMesh(50, 20);
        check('#190 V6: VoiceWorkQueue rejects above bound and estimateVoiceMesh computes 50x20 bounds',
            r1 && r2 && !r3 && meshEst.peerPairs === 9500 && meshEst.aggregateUploadMbps === 760);

        const m = LMv._room.mesh;
        const defaultsCorrect = micIcon.className === 'fa fa-microphone-slash' && speakerIcon.className === 'fa fa-volume-up' &&
            !createdEls.some((e) => e.id === 'lm-voice-hud' || e.id === 'lm-voice-pill' || e.id === 'lm-voice-panel');
        const gumBeforeListen = gumCalls;
        p.recv(s2, '3003010101');
        check('#190 V7a: default speaker joins active private voice without opening the microphone',
            defaultsCorrect && m.mode === 'listen' && gumCalls === gumBeforeListen);
        press(mic);
        await new Promise((r) => setTimeout(r, 10));
        check('#190 V7b: microphone toggle captures and saves On while preserving speaker On',
            m.mode === 'speak' && prefs.voiceMicrophone && prefs.voiceSpeaker && micIcon.className === 'fa fa-microphone');
        press(speaker);
        check('#190 V7c: speaker Off is independent of transmitting and is saved',
            m.mode === 'speak' && m.deafened && prefs.voiceMicrophone && !prefs.voiceSpeaker && speakerIcon.className === 'fa fa-volume-off');
        press(speaker);
        press(mic);
        check('#190 V7d: microphone Off releases capture and retains listener mode with speaker On',
            m.mode === 'listen' && !m.capture.track && !prefs.voiceMicrophone && prefs.voiceSpeaker);
        press(speaker);
        check('#190 V7e: both toggles Off leave voice entirely', m.mode === 'off' && !prefs.voiceSpeaker && !prefs.voiceMicrophone);
        prefs.voiceMicrophone = true;
        LMv.onRoomReady();
        await new Promise((r) => setTimeout(r, 10));
        check('#190 V7f: saved microphone On resumes only after a ready relay and granted permission',
            m.mode === 'speak' && prefs.voiceMicrophone && !prefs.voiceSpeaker && m.deafened);
        press(mic);
        fakeTag.value = '';
        m.passphrase = '';
        const gumBeforePub = gumCalls;
        press(mic);
        p.recv(s0, mkRosterHex('v9', 1, true, 'p9_1', [{ id: 'p9_1', mode: 'speak', nick: 'Spoof' }]));
        const deltaBlockedOp48 = LMv._room.mesh.peers.size === 0;
        const pubMicDenied = gumCalls === gumBeforePub;
        fakeTag.value = 'CLAN';
        press(mic);
        await new Promise((r) => setTimeout(r, 10));
        p.recv(s2, mkRosterHex('v10', 1, true, 'p2_1', [{ id: 'p2_1', mode: 'speak', nick: 'Me' }, { id: 'p2_2', mode: 'speak', nick: 'Mate' }]));
        await new Promise((r) => setTimeout(r, 10));
        const activeBeforeClose = LMv._room.mesh.mode === 'speak' && LMv._room.mesh.peers.size === 1;
        (p.relay as unknown as { close(): void }).close();
        const resetOnClose = LMv._room.mesh.mode === 'off' && LMv._room.mesh.peers.size === 0 && !m.capture.track;
        check('#190 V7g: no upper-left HUD, inbound Delta voice ignored, public direct microphone denied, and relay.close() resets active voice',
            defaultsCorrect && deltaBlockedOp48 && pubMicDenied && activeBeforeClose && resetOnClose);
    })());
    pending.push((async () => {
        /* #192 VR-01..VR-06: continuous mic survives tab blur/hidden, auto-TURN [48,6] unlocks public relay-only,
         * server roster confirms mic UI, failed peer recovers with backoff */
        const docListeners: Record<string, Array<(e?: unknown) => void>> = {};
        const winListeners: Record<string, Array<(e?: unknown) => void>> = {};
        const createdEls: Array<Record<string, unknown>> = [];
        const fakePeersCreated: Array<{ config: Record<string, unknown>; closed: boolean; candidates: unknown[]; pc: FakePc2 }> = [];
        const buttonClicks = new Map<Record<string, unknown>, () => void>();
        const makeEl = (tag: string): Record<string, unknown> => {
            const el: Record<string, unknown> = {
                tagName: tag.toUpperCase(), id: '', className: '', textContent: '', value: '', checked: false,
                style: {}, children: [], attrs: new Map<string, string>(),
                autoplay: false, hidden: false, muted: false, volume: 1, srcObject: null,
                setAttribute(k: string, v: string) { (this.attrs as Map<string, string>).set(k, v); },
                getAttribute(k: string) { return (this.attrs as Map<string, string>).get(k) ?? null; },
                append(...nodes: unknown[]) { (this.children as unknown[]).push(...nodes); },
                appendChild(n: unknown) { (this.children as unknown[]).push(n); return n; },
                pause() {}, remove() {}, play: async () => {}, addEventListener(kind: string, fn: (ev: unknown) => void) {
                    if (kind === 'click') buttonClicks.set(this, () => fn({ preventDefault() {}, stopPropagation() {} }));
                }
            };
            createdEls.push(el);
            return el;
        };
        const fakeBody = makeEl('body');
        const fakeTag = { value: '' };
        const mic = makeEl('button'); mic.id = 'VoiceBtn';
        const micIcon = makeEl('i'); micIcon.id = 'VoiceMicIcon';
        const speaker = makeEl('button'); speaker.id = 'VoiceSpeakerBtn';
        const speakerIcon = makeEl('i'); speakerIcon.id = 'VoiceSpeakerIcon';
        const prefs = { voiceMicrophone: false, voiceSpeaker: true };
        class FakePc2 {
            iceConnectionState = 'new';
            connectionState = 'new';
            remoteDescription: unknown = null;
            localDescription: { type: string; sdp: string; toJSON(): { type: string; sdp: string } } | null = null;
            onicecandidate: ((e: unknown) => void) | null = null;
            ontrack: ((e: unknown) => void) | null = null;
            onconnectionstatechange: (() => void) | null = null;
            oniceconnectionstatechange: (() => void) | null = null;
            sender = { track: null as unknown, replaceTrack: async (t: unknown) => { this.sender.track = t; } };
            rec: { config: Record<string, unknown>; closed: boolean; candidates: unknown[]; pc: FakePc2 };
            constructor(cfg: Record<string, unknown>) {
                this.rec = { config: cfg, closed: false, candidates: [], pc: this };
                fakePeersCreated.push(this.rec);
            }
            addTransceiver() { return { sender: this.sender }; }
            async createOffer() { return { type: 'offer', sdp: 'v=0' }; }
            async createAnswer() { return { type: 'answer', sdp: 'v=0' }; }
            async setLocalDescription(d: { type: string; sdp: string }) {
                this.localDescription = { ...d, toJSON: () => ({ type: d.type, sdp: d.sdp }) };
            }
            async setRemoteDescription(d: unknown) { this.remoteDescription = d; }
            async addIceCandidate(c: unknown) { this.rec.candidates.push(c); }
            async getStats() { return new Map(); }
            close() { this.rec.closed = true; }
        }
        const p2 = page(false);
        Object.assign(p2.win, {
            RTCPeerConnection: FakePc2,
            TextEncoder, TextDecoder, Promise, RangeError,
            ogarioWS: p2.relay,
            defaultmapsettings: prefs,
            lmSettingSet(k: keyof typeof prefs, v: boolean) { prefs[k] = v; return true; },
            lmUtil: { lsGet: () => null, lsSet() {} },
            navigator: {
                permissions: { query: async () => ({ state: 'granted' }) },
                mediaDevices: {
                    async getUserMedia() {
                        const track = { readyState: 'live', enabled: true, onended: null, stop() {} };
                        return { getTracks: () => [track], getAudioTracks: () => [track] };
                    }
                }
            },
            addEventListener(ev: string, fn: (e?: unknown) => void) { (winListeners[ev] ||= []).push(fn); }
        });
        Object.assign(p2.win.document as Record<string, unknown>, {
            readyState: 'complete', hidden: false, body: fakeBody, head: makeEl('head'),
            getElementById: (id: string) => id === 'clantag' ? fakeTag : createdEls.find((e) => e.id === id) || null,
            createElement: makeEl,
            addEventListener(ev: string, fn: (e?: unknown) => void) { (docListeners[ev] ||= []).push(fn); }
        });
        const s0 = p2.made[0]!; p2.open(s0); p2.recv(s0, '0092100000');
        p2.relay.send(new Uint8Array([43, 2]).buffer);
        const s3 = p2.made[1]!; p2.open(s3); p2.recv(s3, '0057000000'); p2.recv(s3, '01');
        vm.runInContext(rd('LMexpress/modules/voice/voice-room.js'), p2.win);
        const LMv2 = (p2.win.LM as { voice: { _room: { mesh: { mode: string; membershipConfirmed: boolean; capture: { track: { enabled: boolean } | null }; txState: { inputSuppressed: boolean }; peers: Map<string, unknown> } } } }).voice;
        const m = LMv2._room.mesh;
        const press = (b: Record<string, unknown>) => buttonClicks.get(b)!();
        const mkRosterHex = (ep: string, rev: number, active: boolean, selfId: string, peers: Array<{ id: string; mode: string; nick: string }>) => {
            const payload = new TextEncoder().encode(JSON.stringify({ epoch: ep, revision: rev, self: selfId, active, phase: active ? 'active' : 'suspended', trusted: false, peers }));
            const b = new Uint8Array(2 + payload.length); b[0] = 48; b[1] = 2; b.set(payload, 2);
            return Buffer.from(b).toString('hex');
        };
        const turnJson = JSON.stringify({
            urls: ['turns:api.legendmod.ml:5349?transport=tcp', 'turn:api.legendmod.ml:3478?transport=udp'],
            username: String(Math.floor(Date.now() / 1000) + 3600) + ':lm87',
            credential: 'testHmacCred=',
            expiresAt: Date.now() + 3600000
        });
        const turnBytes = new TextEncoder().encode(turnJson);
        const turnFrame = new Uint8Array(2 + turnBytes.length);
        turnFrame[0] = 48; turnFrame[1] = 6; turnFrame.set(turnBytes, 2);
        p2.recv(s3, Buffer.from(turnFrame).toString('hex'));

        press(mic);
        await new Promise((r) => setTimeout(r, 10));
        const unconfirmedBusy = m.mode === 'speak' && !m.membershipConfirmed &&
            (mic.attrs as Map<string, string>).get('aria-busy') === 'true' && (mic.style as Record<string, string>).opacity === '.65';

        (winListeners.blur || []).forEach((fn) => fn());
        (p2.win.document as Record<string, unknown>).hidden = true;
        (docListeners.visibilitychange || []).forEach((fn) => fn());
        const tabSwitchUnmuted = !m.txState.inputSuppressed && m.capture.track!.enabled === true;
        (p2.win.document as Record<string, unknown>).hidden = false;
        (docListeners.visibilitychange || []).forEach((fn) => fn());
        (winListeners.focus || []).forEach((fn) => fn());

        p2.recv(s3, mkRosterHex('v192', 1, true, 'p3_1', [{ id: 'p3_1', mode: 'speak', nick: 'Me' }, { id: 'p3_2', mode: 'speak', nick: 'Mate' }]));
        await new Promise((r) => setTimeout(r, 10));
        const confirmedSolid = m.membershipConfirmed &&
            (mic.attrs as Map<string, string>).get('aria-busy') === 'false' && (mic.style as Record<string, string>).opacity === '1';
        const turnRec = fakePeersCreated[0];
        const autoTurnApplied = !!turnRec && turnRec.config.iceTransportPolicy === 'relay' &&
            Array.isArray(turnRec.config.iceServers) && turnRec.config.iceServers.length === 1 &&
            (turnRec.config.iceServers[0] as { credential?: string }).credential === 'testHmacCred=';

        if (turnRec) {
            turnRec.pc.connectionState = 'failed';
            turnRec.pc.onconnectionstatechange?.();
        }
        p2.fire(800);
        await new Promise((r) => setTimeout(r, 10));
        const recoveredPeer = fakePeersCreated.length === 2 && m.peers.has('p3_2');
        press(mic);
        const micOffClean = !m.capture.track && !prefs.voiceMicrophone;
        (p2.relay as unknown as { close(): void }).close();
        check('#192 VR-01/02/04/05: open-mic ignores tab blur/hidden, [48,6] TURN enables public relay-only, roster confirms HUD, and failed peer recovers',
            unconfirmedBusy && tabSwitchUnmuted && confirmedSolid && autoTurnApplied && recoveredPeer && micOffClean,
            JSON.stringify({ unconfirmedBusy, tabSwitchUnmuted, confirmedSolid, autoTurnApplied, recoveredPeer, peers: fakePeersCreated.length, micOffClean }));
    })());
    pending.push((async () => {
        /* #192 VR-07 / #194 AGV-03: Unified Plan answerer (roster.self > peer.id) must bind incoming getTransceivers()[0]
         * instead of calling addTransceiver(), set direction = 'sendrecv' and replaceTrack(track) before createAnswer(),
         * and preserve track swap across mic off/on toggles. */
        const uplanEvents: string[] = [];
        let addTransceiverCalls = 0;
        type FakeUPlanTr = {
            direction: string;
            _dir: string;
            sender: { track: unknown; replaceTrack(t: unknown): Promise<void> };
        };
        const uplanTrs: FakeUPlanTr[] = [];
        const createdEls: Array<Record<string, unknown>> = [];
        const buttonClicks = new Map<Record<string, unknown>, () => void>();
        const makeEl = (tag: string): Record<string, unknown> => {
            const el: Record<string, unknown> = {
                tagName: tag.toUpperCase(), id: '', className: '', textContent: '', value: '', checked: false,
                style: {}, children: [], attrs: new Map<string, string>(),
                autoplay: false, hidden: false, muted: false, volume: 1, srcObject: null,
                setAttribute(k: string, v: string) { (this.attrs as Map<string, string>).set(k, v); },
                getAttribute(k: string) { return (this.attrs as Map<string, string>).get(k) ?? null; },
                append(...nodes: unknown[]) { (this.children as unknown[]).push(...nodes); },
                appendChild(n: unknown) { (this.children as unknown[]).push(n); return n; },
                pause() {}, remove() {}, play: async () => {}, addEventListener(kind: string, fn: (ev: unknown) => void) {
                    if (kind === 'click') buttonClicks.set(this, () => fn({ preventDefault() {}, stopPropagation() {} }));
                }
            };
            createdEls.push(el);
            return el;
        };
        const fakeBody = makeEl('body');
        const fakeTag = { value: '' };
        const mic = makeEl('button'); mic.id = 'VoiceBtn';
        const micIcon = makeEl('i'); micIcon.id = 'VoiceMicIcon';
        const speaker = makeEl('button'); speaker.id = 'VoiceSpeakerBtn';
        const speakerIcon = makeEl('i'); speakerIcon.id = 'VoiceSpeakerIcon';
        const prefs = { voiceMicrophone: false, voiceSpeaker: true };
        const uplanPcs: FakeUPlanPc[] = [];
        class FakeUPlanPc {
            iceConnectionState = 'new';
            connectionState = 'new';
            remoteDescription: unknown = null;
            localDescription: { type: string; sdp: string; toJSON(): { type: string; sdp: string } } | null = null;
            onicecandidate: ((e: unknown) => void) | null = null;
            ontrack: ((e: unknown) => void) | null = null;
            onconnectionstatechange: (() => void) | null = null;
            oniceconnectionstatechange: (() => void) | null = null;
            transceivers: FakeUPlanTr[] = [];
            constructor() { uplanPcs.push(this); }
            getTransceivers() { return this.transceivers; }
            addTransceiver() {
                addTransceiverCalls++;
                const s = { track: null as unknown, replaceTrack: async (t: unknown) => { s.track = t; } };
                return { direction: 'sendrecv', sender: s };
            }
            async setRemoteDescription(d: unknown) {
                this.remoteDescription = d;
                const tr = {
                    _dir: 'recvonly',
                    get direction() { return this._dir; },
                    set direction(v: string) { this._dir = v; uplanEvents.push('dir:' + v); },
                    sender: {
                        track: null as unknown,
                        replaceTrack: async (t: unknown) => {
                            uplanEvents.push('replaceTrack:' + (t ? 'live' : 'null'));
                            tr.sender.track = t;
                        }
                    }
                };
                uplanTrs.push(tr);
                this.transceivers = [tr];
            }
            async createOffer() { return { type: 'offer', sdp: 'v=0' }; }
            async createAnswer() {
                uplanEvents.push('createAnswer');
                return { type: 'answer', sdp: 'v=0' };
            }
            async setLocalDescription(d: { type: string; sdp: string }) {
                this.localDescription = { ...d, toJSON: () => ({ type: d.type, sdp: d.sdp }) };
            }
            async addIceCandidate() {}
            async getStats() { return new Map(); }
            close() {}
        }
        const pU = page(false);
        Object.assign(pU.win, {
            RTCPeerConnection: FakeUPlanPc,
            TextEncoder, TextDecoder, Promise, RangeError,
            ogarioWS: pU.relay,
            defaultmapsettings: prefs,
            lmSettingSet(k: keyof typeof prefs, v: boolean) { prefs[k] = v; return true; },
            lmUtil: { lsGet: () => null, lsSet() {} },
            navigator: {
                permissions: { query: async () => ({ state: 'granted' }) },
                mediaDevices: {
                    async getUserMedia() {
                        const track = { readyState: 'live', enabled: true, onended: null, stop() {} };
                        return { getTracks: () => [track], getAudioTracks: () => [track] };
                    }
                }
            },
            addEventListener() {}
        });
        Object.assign(pU.win.document as Record<string, unknown>, {
            readyState: 'complete', hidden: false, body: fakeBody, head: makeEl('head'),
            getElementById: (id: string) => id === 'clantag' ? fakeTag : createdEls.find((e) => e.id === id) || null,
            createElement: makeEl,
            addEventListener() {}
        });
        const s0 = pU.made[0]!; pU.open(s0); pU.recv(s0, '0092100000');
        pU.relay.send(new Uint8Array([43, 2]).buffer);
        const s3 = pU.made[1]!; pU.open(s3); pU.recv(s3, '0058000000'); pU.recv(s3, '01');
        vm.runInContext(rd('LMexpress/modules/voice/voice-room.js'), pU.win);
        const turnBytes = new TextEncoder().encode(JSON.stringify({
            urls: ['turns:api.legendmod.ml:5349?transport=tcp', 'turn:api.legendmod.ml:3478?transport=udp'],
            username: String(Math.floor(Date.now() / 1000) + 3600) + ':lm88',
            credential: 'testHmacCred=',
            expiresAt: Date.now() + 3600000
        }));
        const turnFrame = new Uint8Array(2 + turnBytes.length);
        turnFrame[0] = 48; turnFrame[1] = 6; turnFrame.set(turnBytes, 2);
        pU.recv(s3, Buffer.from(turnFrame).toString('hex'));
        const press = (b: Record<string, unknown>) => buttonClicks.get(b)!();
        const mkRosterHex = (ep: string, rev: number, active: boolean, selfId: string, peers: Array<{ id: string; mode: string; nick: string }>) => {
            const payload = new TextEncoder().encode(JSON.stringify({ epoch: ep, revision: rev, self: selfId, active, phase: active ? 'active' : 'suspended', trusted: false, peers }));
            const b = new Uint8Array(2 + payload.length); b[0] = 48; b[1] = 2; b.set(payload, 2);
            return Buffer.from(b).toString('hex');
        };
        const mkSigHex = (obj: Record<string, unknown>) => {
            const payload = new TextEncoder().encode(JSON.stringify(obj));
            const b = new Uint8Array(2 + payload.length); b[0] = 48; b[1] = 4; b.set(payload, 2);
            return Buffer.from(b).toString('hex');
        };
        press(mic);
        await new Promise((r) => setTimeout(r, 10));
        pU.recv(s3, mkRosterHex('uplan1', 1, true, 'p3_9', [{ id: 'p3_2', mode: 'speak', nick: 'Offerer' }, { id: 'p3_9', mode: 'speak', nick: 'Answerer' }]));
        await new Promise((r) => setTimeout(r, 10));
        const noUpfrontAddTransceiver = addTransceiverCalls === 0 && uplanPcs.length > 0;
        pU.recv(s3, mkSigHex({ epoch: 'uplan1', peer: 'p3_2', description: { type: 'offer', sdp: 'v=0' } }));
        await new Promise((r) => setTimeout(r, 20));
        const dirIdx = uplanEvents.indexOf('dir:sendrecv');
        const repIdx = uplanEvents.indexOf('replaceTrack:live');
        const ansIdx = uplanEvents.indexOf('createAnswer');
        const rxTr = uplanTrs[0];
        const boundBeforeAnswer = addTransceiverCalls === 0 && dirIdx >= 0 && repIdx >= 0 && ansIdx > dirIdx && ansIdx > repIdx &&
            !!rxTr && rxTr.direction === 'sendrecv' && !!rxTr.sender.track &&
            s3.sent.some((b: Frame) => typeof b !== 'number' && new DataView(b).getUint8(0) === 48 && new DataView(b).getUint8(1) === 4 &&
                JSON.parse(Buffer.from(new Uint8Array(b).slice(2)).toString('utf8')).description?.type === 'answer');
        press(mic);
        await new Promise((r) => setTimeout(r, 10));
        const clearedOnMicOff = !!rxTr && rxTr.sender.track === null && uplanEvents.includes('replaceTrack:null');
        press(mic);
        await new Promise((r) => setTimeout(r, 10));
        const restoredOnMicOn = !!rxTr && rxTr.sender.track !== null;
        (pU.relay as unknown as { close(): void }).close();
        check('#192 VR-07 / #194 AGV-03: Unified Plan answerer binds incoming transceiver without extra addTransceiver(), sets sendrecv+replaceTrack before createAnswer(), and swaps track on mic toggle',
            noUpfrontAddTransceiver && boundBeforeAnswer && clearedOnMicOff && restoredOnMicOn,
            JSON.stringify({ addTransceiverCalls, uplanEvents, noUpfrontAddTransceiver, boundBeforeAnswer, clearedOnMicOff, restoredOnMicOn }));
    })());
    {
        /* 13. #182 spfc Agile cosmetic sync: lazy Agile open, latest-state buffering & overwrite (no history replay),
         * op 10 + op 46 replay after room registration (extras & full failover & reconnect), room change cleanup/resync,
         * zero op 46 / hidden chat / Socket3 on Delta /ws or /delta7, Practice/Replay suppression, malformed/unknown rejection,
         * and duplicate-nick + static/animated animatedskins slot isolation */
        const mkSpfxOut = (id: string): ArrayBuffer => {
            const b = new Uint8Array(2 + id.length);
            b[0] = 46; b[1] = id.length;
            for (let i = 0; i < id.length; i++) b[2 + i] = id.charCodeAt(i) & 0x7f;
            return b.buffer;
        };
        const mkSpfxIn = (pid: number, deltaPid: number, nick: string, id: string): ArrayBuffer => {
            const nb = Buffer.from(nick, 'utf8');
            const b = new Uint8Array(11 + nb.length + id.length);
            const dv = new DataView(b.buffer);
            dv.setUint8(0, 46); dv.setUint32(1, pid, true); dv.setUint32(5, deltaPid, true);
            dv.setUint8(9, nb.length); b.set(nb, 10);
            dv.setUint8(10 + nb.length, id.length);
            for (let i = 0; i < id.length; i++) b[11 + nb.length + i] = id.charCodeAt(i) & 0x7f;
            return b.buffer;
        };
        const mkStr16 = (op: number, s: string): ArrayBuffer => {
            const b = new ArrayBuffer(1 + s.length * 2), v = new DataView(b);
            v.setUint8(0, op);
            for (let i = 0; i < s.length; i++) v.setUint16(1 + i * 2, s.charCodeAt(i), true);
            return b;
        };
        const ppv7Src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-ppv7.js'), 'utf8').replace(/\r\n/g, '\n');
        const ppv7Ast = sourceAst.symbols(ppv7Src, 'app-ppv7.js');
        const spfxSyms = [
            'handleMessage', 'readMessage', 'readSpecialEffect', '_lmIsSpfxFormatValid', '_lmSpfxCatalogReady',
            '_lmIsSpfxIdValid', '_lmCanUseSpecialEffect', '_lmSetSpfxSlot', '_lmApplySpfxBindings',
            'setLocalSpecialEffect', 'syncSpecialEffect', 'sendServerData', 'sendPlayerNick',
            'sendPartyData', 'closeConnection', '_lmRelayOpen', 'checkPlayerID', 'lmWaveOffsetX', 'lmWaveOffsetY',
            'lmTeamScale', 'lmPingLabel', 'lmPingColor', 'addLmPing', 'lmWaveStats', 'lmWaveSeen',
            'lmWaveSenderIndex', 'readWavePing', 'sendTeamWave', 'sendTeamPing', 'sendWavePing', 'lmWaveRoute', 'lmMarkerPoint'
        ];
        const mkApp = (win: Record<string, unknown>, extra: Record<string, unknown>) => {
            const winArg = Object.assign(win, extra.winFields || {});
            const inst = Object.assign((new Function(
                'window', 'LM', 'ogario', 'ogarcopythelb', 'defaultSettings', 'LMPractice', 'lmSessionType', 'lmT',
                'SpecialEffectPlayers', 'animatedskins', 'animateCustomSkin', 'proLicenceUID', 'clanTagLc', 'tempAnimatedCoolArray',
                'master', 'lmSetGameMode', '$', 'application',
                'return ({' + spfxSyms.map((n) => ppv7Ast.symbol('application/' + n)).join(',\n') + '});'
            ) as (...a: unknown[]) => Record<string, unknown>)(
                winArg, extra.lm, extra.ogario, extra.ogar, { splitRangeColor: '#00cc88' }, { on: false },
                extra.sessFn, (k: string) => k, extra.SpecialEffectPlayers, extra.animatedskins, extra.animateCustomSkin,
                extra.proLicenceUID, extra.clanTagLc, extra.tempAnimatedCoolArray,
                { setRegionCopies() { } }, { copy() { } }, () => ({ val: () => 'EU-London' }), extra.appRef || {}
            ), extra.appFields || {}) as unknown as {
                socket: unknown;
                lastSentNick: string;
                serverIP: string;
                serverToken: string;
                teamPlayers: Array<{ id: number; nick?: string; color?: string }>;
                _lmLocalSpfx?: string;
                _lmLocalSpfxNick?: string;
                _lmSpfxLastSent?: string | null;
                _lmSpfxPendingSync?: boolean;
                _lmRemoteEffects?: Record<number, { pid: number; deltaPid: number; nick: string; effect: string }>;
                setLocalSpecialEffect(id: string | null): boolean;
                syncSpecialEffect(force?: boolean): boolean;
                readSpecialEffect(v: DataView): void;
                sendServerData(): void;
                sendPlayerNick(): void;
                sendPartyData(): void;
                closeConnection(keep?: boolean): void;
                handleMessage(ev: unknown): void;
                _lmCanUseSpecialEffect(id: string): boolean;
            };
            if (extra.appRef && typeof extra.appRef === 'object') Object.assign(extra.appRef, inst);
            return inst;
        };

        /* Case A: setLocalSpecialEffect before Agile connects: applies locally immediately, lazily opens Agile,
         * overwrites Hat -> King -> '' (Stop) while disconnected and buffers ONLY [46, 0], then Hat replays op 10 + op 46 once room ready;
         * ZERO op 46 on Delta s0 or /delta7, ZERO hidden chat / Socket3 calls */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000');
        p.relay.send(mkStr16(10, 'Alice'));
        p.relay.send(mkStr16(16, 'roomA'));

        let curSess = 'live';
        let chatInvCalls = 0;
        const spfxMap: Record<string, string> = {};
        const animSkins: Record<string, unknown> = {
            legend_clan: { id: 'legend_clan', frames: ['f1', 'f2'] },
            bomb: { id: 'bomb', frames: ['b1', 'b2'] }
        };
        const lmFake: Record<string, unknown> = {
            mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, isLegendWorld: false,
            cursorX: 0, cursorY: 0, viewScale: 1, canvasWidth: 1000, canvasHeight: 800,
            Waves: [], _lmPings: [], sendWaves() { },
            sendChatInvisibleData() { chatInvCalls++; },
            sendMessage() { chatInvCalls++; }
        };
        const app = mkApp(p.win, {
            lm: lmFake,
            ogario: { serverIP: 'ws://1.2.3.4:443', serverToken: 'roomA', gameMode: ':ffa', ws: 'ws://1.2.3.4:443', region: 'EU-London', play: false, socket: p.relay },
            ogar: { nick: 'Alice', clanTag: '', customColor: '#ff0000', customSkin: '' },
            sessFn: () => curSess,
            SpecialEffectPlayers: spfxMap,
            animatedskins: animSkins,
            animateCustomSkin: (nick: string, id: string) => { animSkins[nick] = { id, frames: (animSkins[id] as { frames: string[] }).frames }; },
            proLicenceUID: null,
            clanTagLc: '',
            tempAnimatedCoolArray: [],
            appRef: {},
            appFields: {
                socket: p.relay, lastSentNick: 'Alice', serverIP: 'ws://1.2.3.4:443', serverToken: 'roomA',
                teamPlayers: [{ id: 1001, nick: 'Bob' }], playerID: 4242, b64enc: (s: string) => Buffer.from(s, 'utf8').toString('base64'),
                sendServerRegion() { }, sendServerGameMode() { }, sendDeltaRoom() { }, sendPlayerData() { }, sendPlayerUpdate() { },
                updateTeamPlayer() { }, updateTeamPlayerPosition() { }, readPpv7() { }, readPlayerRemove() { }, _lmReadExtTeamUnits() { }
            }
        });
        p.relay.onmessage = (ev: { data: ArrayBuffer }) => app.handleMessage(ev);

        /* Equip Hat before Agile connects -> applied immediately locally, lazy-opens s1, zero s0 traffic */
        const s0BeforeA = s0.sent.length;
        const okHat = app.setLocalSpecialEffect('Hat');
        const lazyOpened = p.made.length === 2 && p.made[1]!.url === 'wss://api.legendmod.ml/team-ws';
        const s1 = p.made[1]!;
        const localAppliedOffline = spfxMap['Alice'] === 'Hat' && okHat && s0.sent.length === s0BeforeA;

        /* Overwrite Hat -> King -> null (Stop) while s1 is connecting -> only latest [46, 0] buffered */
        app.setLocalSpecialEffect('King');
        app.setLocalSpecialEffect(null);
        const clearedOffline = !('Alice' in spfxMap) && app._lmSpfxPendingSync === true;
        p.open(s1);
        p.recv(s1, '00f5010000');
        const stopSentAfterReady = s1.sent.map(hex).filter((h) => h.startsWith('2e'));
        const latestStopOnlyOk = stopSentAfterReady.length === 1 && stopSentAfterReady[0] === '2e00';

        /* Now equip Hat cleanly -> sends op 46 (Hat) over Agile only, zero s0 op 46 */
        const s1BeforeHat = s1.sent.length;
        app.setLocalSpecialEffect('Hat');
        const hatFrames = s1.sent.slice(s1BeforeHat).map(hex);
        const hatSentAgile = hatFrames.length === 1 && hatFrames[0] === hex(mkSpfxOut('Hat')) &&
            !s0.sent.some((b) => typeof b !== 'number' && new DataView(b).getUint8(0) === 46);

        /* Delta /ws incoming op 46 is IGNORED; obsolete relayDeltaV7=true still uses /ws (no /delta7) & never sends op 46 to Delta */
        p.recv(s0, hex(mkSpfxIn(888, 0, 'EvilDelta', 'King')));
        const ignoredFromDelta = !('EvilDelta' in spfxMap);
        const p7 = page(true, ''), s7 = p7.made[0]!;
        p7.open(s7);
        const r7 = p7.relay as unknown as { sendSpfxNow(b: ArrayBuffer): boolean };
        const s7Before = s7.sent.length;
        const p7Alt = page(true), s7Alt = p7Alt.made[0]!;
        p7Alt.open(s7Alt);
        const s7AltBefore = s7Alt.sent.length;
        (p7Alt.relay as unknown as { sendSpfxNow(b: ArrayBuffer): boolean }).sendSpfxNow(mkSpfxOut('Hat'));
        const delta7Blocked = s7.url === 'wss://chat.delt.io/ws?020' && s7Alt.url === 'wss://chat.delt.io/ws?020' &&
            r7.sendSpfxNow(mkSpfxOut('Hat')) === false && s7.sent.length === s7Before && p7.made.length === 1 &&
            s7Alt.sent.length === s7AltBefore && p7Alt.made.length === 2 && p7Alt.made[1]!.url === 'wss://api.legendmod.ml/team-ws' &&
            p7.made.every((m) => m.url.indexOf('/delta7') < 0) && p7Alt.made.every((m) => m.url.indexOf('/delta7') < 0);

        /* Case B: Agile failover (s0 closes mid-game -> s1 enters _lmAltFullMode & replays Hat) + Agile inner reconnect (s1 closes -> s2 replays op 10 + op 46) */
        const s1BeforeFailover = s1.sent.length;
        s0.readyState = 3; s0.onclose!();
        const failoverReplayed = (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === true &&
            s1.sent.slice(s1BeforeFailover).map(hex).some((h) => h === hex(mkSpfxOut('Hat')));

        s1.readyState = 3; s1.onclose!();
        p.fire(5000);
        const s2 = p.made.filter((m) => m.url === 'wss://api.legendmod.ml/team-ws').pop()!;
        p.open(s2);
        p.recv(s2, '00f6010000'); /* altPid 502 */
        const s2Hex = s2.sent.map(hex);
        const idx10 = s2Hex.findIndex((h) => h.startsWith('0a'));
        const idx46 = s2Hex.findIndex((h) => h === hex(mkSpfxOut('Hat')));
        const reconnectReplayOk = s2 !== s1 && idx10 >= 0 && idx46 > idx10;

        /* Case C: Room / server change clears stale _lmRemoteEffects & resyncs active local effect */
        p.recv(s2, hex(mkSpfxIn(10, 0, 'Bob', 'King')));
        const remoteAppliedBeforeMove = spfxMap['Bob'] === 'King';
        const s2BeforeSrv = s2.sent.length;
        app.serverIP = 'ws://5.6.7.8:443'; app.serverToken = 'roomB';
        p.relay.send(mkStr16(16, 'roomB'));
        app.sendServerData();
        const roomChangeClearedAndResynced = !('Bob' in spfxMap) &&
            Object.keys(app._lmRemoteEffects || {}).length === 0 &&
            s2.sent.slice(s2BeforeSrv).map(hex).some((h) => h === hex(mkSpfxOut('Hat')));

        /* Case D: Practice / Replay suppresses outgoing op 46 & ignores incoming op 46 */
        const s2BeforePrac = s2.sent.length;
        curSess = 'practice';
        app.setLocalSpecialEffect('King');
        p.recv(s2, hex(mkSpfxIn(11, 0, 'PracPeer', 'King')));
        const practiceSuppressedOk = s2.sent.length === s2BeforePrac && !('PracPeer' in spfxMap);
        curSess = 'live';

        /* Case E: Malformed/unknown effect IDs rejected on send & receive */
        const badSendRejected = app.setLocalSpecialEffect('https://evil.com/x.png') === false &&
            app.setLocalSpecialEffect('Hat;UnknownBad99') === false;
        p.recv(s2, hex(mkSpfxIn(12, 0, 'BadPeer', 'https://evil.com')));
        p.recv(s2, hex(mkSpfxIn(12, 0, 'BadPeer', 'UnknownBad99')));
        const badRecvRejected = !('BadPeer' in spfxMap);

        /* Case F: Duplicate nick isolation + local own-nick precedence + static-after-animated animatedskins slot clearing */
        p.recv(s2, hex(mkSpfxIn(10, 0, 'Bob', 'Hat')));
        p.recv(s2, hex(mkSpfxIn(20, 0, 'Bob', 'King')));
        p.recv(s2, hex(mkSpfxIn(20, 0, 'Bob', ''))); /* second Bob stops -> first Bob ('Hat') stays active! */
        const dupKeepFirstOk = spfxMap['Bob'] === 'Hat';
        p.recv(s2, hex(mkSpfxIn(10, 0, 'Bob', ''))); /* first Bob stops -> now 'Bob' clears */
        const dupClearLastOk = !('Bob' in spfxMap);
        /* Remote peer with local nick 'Alice' must NOT overwrite or clear Alice's own active effect */
        app.setLocalSpecialEffect('Vip');
        p.recv(s2, hex(mkSpfxIn(30, 0, 'Alice', 'King')));
        p.recv(s2, hex(mkSpfxIn(30, 0, 'Alice', '')));
        const localWinsDupNickOk = spfxMap['Alice'] === 'Vip';

        /* Animated -> Static -> Stop: binds animatedskins['Dana'], then clears animatedskins['Dana'] without deleting catalog key animatedskins['legend_clan'] */
        p.recv(s2, hex(mkSpfxIn(40, 0, 'Dana', 'legend_clan')));
        const animBound = spfxMap['Dana'] === 'legend_clan' && (animSkins['Dana'] as { id?: string })?.id === 'legend_clan';
        p.recv(s2, hex(mkSpfxIn(40, 0, 'Dana', 'Hat')));
        const animToStaticCleared = spfxMap['Dana'] === 'Hat' && animSkins['Dana'] === null && !!(animSkins['legend_clan'] as { id?: string })?.id;
        p.recv(s2, hex(mkSpfxIn(40, 0, 'Dana', '')));
        const animFullStop = !('Dana' in spfxMap) && animSkins['Dana'] === null && !!(animSkins['legend_clan'] as { id?: string })?.id;

        /* Retired Socket3 / invisible-chat paths do not exist */
        const zeroChatLeakOk = !('sendSocket3Info' in app) && !('sendSocket3Position' in app) && !('sendChatInvisibleData' in app) && chatInvCalls === 0;

        /* closeConnection drops remote peer effects cleanly while preserving own local effect across server switches */
        p.recv(s2, hex(mkSpfxIn(10, 0, 'Bob', 'Hat')));
        const hadBobBeforeClose = spfxMap['Bob'] === 'Hat';
        app.closeConnection(false);
        const closeClearedOk = hadBobBeforeClose && !('Bob' in spfxMap) && Object.keys(app._lmRemoteEffects || {}).length === 0 && app._lmLocalSpfx === 'Vip' && spfxMap['Alice'] === 'Vip';

        check('#182 spfc Agile op 46: lazy open, latest-state overwrite, failover/reconnect op10+46 replay, room resync, Delta/delta7/Practice isolation, duplicate-nick & animatedskins safety, zero chat/Socket3',
            okHat && lazyOpened && localAppliedOffline && clearedOffline && latestStopOnlyOk && hatSentAgile &&
            ignoredFromDelta && delta7Blocked && failoverReplayed && reconnectReplayOk && remoteAppliedBeforeMove &&
            roomChangeClearedAndResynced && practiceSuppressedOk && badSendRejected && badRecvRejected &&
            dupKeepFirstOk && dupClearLastOk && localWinsDupNickOk && animBound && animToStaticCleared && animFullStop &&
            zeroChatLeakOk && closeClearedOk,
            JSON.stringify({
                okHat, lazyOpened, localAppliedOffline, clearedOffline, latestStopOnlyOk, hatSentAgile,
                ignoredFromDelta, delta7Blocked, failoverReplayed, reconnectReplayOk, remoteAppliedBeforeMove,
                roomChangeClearedAndResynced, practiceSuppressedOk, badSendRejected, badRecvRejected,
                dupKeepFirstOk, dupClearLastOk, localWinsDupNickOk, animBound, animToStaticCleared, animFullStop,
                zeroChatLeakOk, closeClearedOk
            }));
    }
    {
        /* 14. Post-1f3a576630 audit regression: full Agile failover activates once per outage without repeating
         * room/player-state replay or synthetic op 0/1 emissions when subsequent extra commands are sent */
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0092100000');
        p.relay.send(new Uint8Array([43, 2]).buffer); /* lazy open Agile s1 in extras mode */
        const s1 = p.made[1]!;
        p.open(s1);
        p.recv(s1, '00f9010000'); /* altPid 505 */
        s0.readyState = 3; s0.onclose!(); /* promote s1 -> _lmAltFullMode = true */

        const sentAfterPromo = s1.sent.length;
        const gotAfterPromo = p.got.length;
        const r = p.relay as unknown as {
            sendWaveNow(b: ArrayBuffer): unknown;
            sendExtPos30Now(b: ArrayBuffer): boolean;
            sendSpfxNow(b: ArrayBuffer): boolean;
        };
        const w9 = new ArrayBuffer(14), wv = new DataView(w9);
        wv.setUint8(0, 45); wv.setUint16(1, 505, true); wv.setUint16(3, 505, true); wv.setUint8(5, 9);
        const ext = new ArrayBuffer(20), ev = new DataView(ext);
        ev.setUint8(0, 30); ev.setUint8(17, 0x4c); ev.setUint8(18, 1); ev.setUint8(19, 0);
        const spfx = new Uint8Array([46, 3, 72, 97, 116]).buffer;

        r.sendWaveNow(w9);
        r.sendExtPos30Now(ext);
        r.sendSpfxNow(spfx);
        p.relay.send(lmChat(101, 0, 'Legend: afterpromo'));

        const tailOps = s1.sent.slice(sentAfterPromo).map((f) => (typeof f === 'number' ? -1 : new DataView(f).getUint8(0)));
        const noRepeatReplayOk = JSON.stringify(tailOps) === JSON.stringify([45, 30, 46, 100]) && p.got.length === gotAfterPromo;

        /* Primary recovers -> clears _lmAltFullActive; second primary outage activates cleanly once */
        p.fire(5000);
        const s0b = p.made.filter((m) => m !== s1 && m !== s0).pop()!;
        p.open(s0b);
        p.recv(s0b, '0093100000');
        const beforeSecondFailover = s1.sent.length;
        s0b.readyState = 3; s0b.onclose!();
        const secondFailoverOps = s1.sent.slice(beforeSecondFailover).map((f) => (typeof f === 'number' ? -1 : new DataView(f).getUint8(0)));
        const secondFailoverOk = (p.relay as unknown as { _lmAltFullMode?: boolean })._lmAltFullMode === true &&
            secondFailoverOps.indexOf(16) >= 0 && secondFailoverOps.indexOf(43) >= 0;

        check('agile full failover does not repeat room/state replay on extra commands and still re-arms on subsequent outage',
            noRepeatReplayOk && secondFailoverOk,
            JSON.stringify({ tailOps, gotDelta: p.got.length - gotAfterPromo, secondFailoverOps }));
    }
    {
        /* 15. SPFX-R01..R03 regressions:
         *  - SPFX-R01: internal Agile close/recovery clears stale _lmRemoteEffects even while Delta /ws stays open
         *  - SPFX-R02: extras-only op 46 never matches unverified Agile PID against Delta teamPlayers; verified Delta alias works; full mode works
         *  - SPFX-R03: backpressure/unready retry flushes latest altSpfxBuf via 200ms timer and room-flush sendAll() */
        const hex = (b: ArrayBuffer | number) => (typeof b === 'number' ? String(b) : Buffer.from(b).toString('hex'));
        const mkSpfxOut = (id: string): ArrayBuffer => {
            const b = new Uint8Array(2 + id.length);
            b[0] = 46; b[1] = id.length;
            for (let i = 0; i < id.length; i++) b[2 + i] = id.charCodeAt(i) & 0x7f;
            return b.buffer;
        };
        const mkSpfxIn = (pid: number, deltaPid: number, nick: string, id: string): ArrayBuffer => {
            const nb = Buffer.from(nick, 'utf8');
            const b = new Uint8Array(11 + nb.length + id.length);
            const dv = new DataView(b.buffer);
            dv.setUint8(0, 46); dv.setUint32(1, pid, true); dv.setUint32(5, deltaPid, true);
            dv.setUint8(9, nb.length); b.set(nb, 10);
            dv.setUint8(10 + nb.length, id.length);
            for (let i = 0; i < id.length; i++) b[11 + nb.length + i] = id.charCodeAt(i) & 0x7f;
            return b.buffer;
        };
        const mkStr16 = (op: number, s: string): ArrayBuffer => {
            const b = new ArrayBuffer(1 + s.length * 2), v = new DataView(b);
            v.setUint8(0, op);
            for (let i = 0; i < s.length; i++) v.setUint16(1 + i * 2, s.charCodeAt(i), true);
            return b;
        };
        const mkPos30 = (pid: number): ArrayBuffer => {
            const b = new ArrayBuffer(17), v = new DataView(b);
            v.setUint8(0, 30); v.setUint32(1, pid >>> 0, true); v.setInt32(5, 100, true); v.setInt32(9, 200, true);
            return b;
        };
        const mkDual16 = (rustPid: number, deltaPid: number): ArrayBuffer => {
            const b = new Uint8Array([
                16, rustPid & 0xff, (rustPid >> 8) & 0xff, 8, 2,
                deltaPid & 0xff, (deltaPid >> 8) & 0xff, 8, 2, 0, 0
            ]);
            return b.buffer;
        };
        const ppv7Src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-ppv7.js'), 'utf8').replace(/\r\n/g, '\n');
        const ppv7Ast = sourceAst.symbols(ppv7Src, 'app-ppv7.js');
        const spfxSyms = [
            'handleMessage', 'readMessage', 'readSpecialEffect', '_lmIsSpfxFormatValid', '_lmSpfxCatalogReady',
            '_lmIsSpfxIdValid', '_lmCanUseSpecialEffect', '_lmSetSpfxSlot', '_lmApplySpfxBindings',
            'setLocalSpecialEffect', 'syncSpecialEffect', 'sendServerData', 'sendPlayerNick',
            'sendPartyData', 'closeConnection', 'checkPlayerID', 'lmWaveOffsetX', 'lmWaveOffsetY',
            'lmTeamScale', 'lmPingLabel', 'lmPingColor', 'addLmPing', 'lmWaveStats', 'lmWaveSeen',
            'lmWaveSenderIndex', 'readWavePing', 'sendTeamWave', 'sendTeamPing', 'sendWavePing', 'lmWaveRoute', 'lmMarkerPoint'
        ];
        let handlerErrs15 = 0;
        let sess15 = 'live';
        const mkApp = (win: Record<string, unknown>, extra: Record<string, unknown>) => {
            const winArg = Object.assign(win, extra.winFields || {});
            const inst = Object.assign((new Function(
                'window', 'LM', 'ogario', 'ogarcopythelb', 'defaultSettings', 'LMPractice', 'lmSessionType', 'lmT',
                'SpecialEffectPlayers', 'animatedskins', 'animateCustomSkin', 'proLicenceUID', 'clanTagLc', 'tempAnimatedCoolArray',
                'master', 'lmSetGameMode', '$', 'application',
                'return ({' + spfxSyms.map((n) => ppv7Ast.symbol('application/' + n)).join(',\n') + '});'
            ) as (...a: unknown[]) => Record<string, unknown>)(
                winArg, extra.lm, extra.ogario, extra.ogar, { splitRangeColor: '#00cc88' }, { on: false },
                () => sess15, (k: string) => k, extra.SpecialEffectPlayers, {}, () => { },
                null, '', [], { setRegionCopies() { } }, { copy() { } }, () => ({ val: () => 'EU-London' }), extra.appRef || {}
            ), extra.appFields || {}) as unknown as {
                teamPlayers: Array<{ id: number; nick?: string; color?: string }>;
                _lmLocalSpfx?: string;
                _lmRemoteEffects?: Record<number, { pid: number; deltaPid: number; verifiedDeltaPid?: number; extrasOnly?: boolean; agileFull?: boolean; nick: string; effect: string }>;
                setLocalSpecialEffect(id: string | null): boolean;
                _lmApplySpfxBindings(): void;
                readSpecialEffect(v: DataView, m?: unknown): void;
                handleMessage(ev: unknown): void;
            };
            if (extra.appRef && typeof extra.appRef === 'object') Object.assign(extra.appRef, inst);
            return inst;
        };

        const p = page(false), s0 = p.made[0]!;
        const origErr15 = console.error;
        console.error = (...args: unknown[]) => {
            if (String(args[0] || '').indexOf('Message handler failed') >= 0) handlerErrs15++;
        };
        try {
        p.open(s0);
        p.recv(s0, '0092100000');
        p.relay.send(mkStr16(10, 'Alice'));
        p.relay.send(mkStr16(16, 'roomA'));

        const spfxMap: Record<string, string> = {};
        const app = mkApp(p.win, {
            lm: { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, isLegendWorld: false, cursorX: 0, cursorY: 0, viewScale: 1, canvasWidth: 1000, canvasHeight: 800, Waves: [], _lmPings: [], sendWaves() { } },
            ogario: { serverIP: 'ws://1.2.3.4:443', serverToken: 'roomA', gameMode: ':ffa', ws: 'ws://1.2.3.4:443', region: 'EU-London', play: false, socket: p.relay },
            ogar: { nick: 'Alice', clanTag: '', customColor: '#ff0000', customSkin: '' },
            SpecialEffectPlayers: spfxMap,
            appRef: {},
            appFields: {
                socket: p.relay, lastSentNick: 'Alice', serverIP: 'ws://1.2.3.4:443', serverToken: 'roomA',
                teamPlayers: [{ id: 42, nick: 'DeltaMate' }, { id: 777, nick: 'VerifiedDelta' }],
                playerID: 4242, b64enc: (s: string) => Buffer.from(s, 'utf8').toString('base64'),
                sendServerRegion() { }, sendServerGameMode() { }, sendDeltaRoom() { }, sendPlayerData() { }, sendPlayerUpdate() { },
                updateTeamPlayer() { }, updateTeamPlayerPosition() { }, readPpv7() { }, readPlayerRemove() { }, _lmReadExtTeamUnits() { }
            }
        });
        p.relay.onmessage = (ev: { data: ArrayBuffer }) => app.handleMessage(ev);

        /* SPFX-R03b: backpressure retry flushes via 200ms timer ALONE with zero manual re-submission + room-flush delivery */
        p.relay.send(new Uint8Array([43, 2]).buffer); /* lazy open s1 */
        const s1 = p.made[1]!;
        p.open(s1);
        /* Open s1 before op 0 arrives -> sendSpfxNow returns false; op 0 replayAltExtras flushes it automatically */
        const sentBeforeOp0 = (p.relay as unknown as { sendSpfxNow(b: ArrayBuffer): boolean }).sendSpfxNow(mkSpfxOut('Vip'));
        p.recv(s1, '00f5010000'); /* altPid 501 */
        const flushedOnOp0Ok = !sentBeforeOp0 && s1.sent.map(hex).some((h) => h === hex(mkSpfxOut('Vip')));

        (s1 as unknown as { bufferedAmount: number }).bufferedAmount = 300000;
        const s1BeforeBp = s1.sent.length;
        app.setLocalSpecialEffect('King');
        const beforeUnblockCount = s1.sent.slice(s1BeforeBp).map(hex).filter((h) => h === hex(mkSpfxOut('King'))).length;
        (s1 as unknown as { bufferedAmount: number }).bufferedAmount = 0;
        p.fire(200); /* timer ALONE triggers flushAltSpfx without any second setLocalSpecialEffect/sendSpfxNow call */
        const flushedAfterBackpressureOk = beforeUnblockCount === 0 &&
            s1.sent.slice(s1BeforeBp).map(hex).some((h) => h === hex(mkSpfxOut('King')));

        /* Room seq bumped before op 16 flushes on already-open s1 -> sendSpfxNow returns false, sendAll() drains op 16 then flushes Hat */
        s1.readyState = 0;
        p.relay.send(mkStr16(16, 'roomB')); /* bumps roomSeq so altRoomReadySeq !== roomSeq */
        s1.readyState = 1;
        (s1 as unknown as { queue: ArrayBuffer[] }).queue.push(mkStr16(16, 'roomB'));
        const s1BeforeDrain = s1.sent.length;
        const sentBeforeRoomDrain = (p.relay as unknown as { sendSpfxNow(b: ArrayBuffer): boolean }).sendSpfxNow(mkSpfxOut('Hat'));
        const beforeDrainCount = s1.sent.length - s1BeforeDrain;
        (p.relay as unknown as { sendAll(): void }).sendAll();
        const drainedOps = s1.sent.slice(s1BeforeDrain).map((b) => (typeof b === 'number' ? -1 : new DataView(b).getUint8(0)));
        const flushedAfterRoomDrainOk = flushedOnOp0Ok && !sentBeforeRoomDrain && beforeDrainCount === 0 &&
            drainedOps[0] === 16 && s1.sent.slice(s1BeforeDrain).map(hex).some((h) => h === hex(mkSpfxOut('Hat')));

        /* SPFX-R02 & SPFX-R02b: extras-only mode never steals Delta teammate ID 42 when unverified or alias-contradicted, while verified alias 777 resolves */
        p.recv(s1, hex(mkSpfxIn(42, 0, 'AgileStranger', 'Hat')));
        p.recv(s1, hex(mkSpfxIn(43, 42, 'SpoofDeltaId', 'King'))); /* 42 not in masterPeers -> unverified! */
        const noIdTheftExtrasOk = spfxMap['AgileStranger'] === 'Hat' && spfxMap['SpoofDeltaId'] === 'King' && !('DeltaMate' in spfxMap);

        p.recv(s0, hex(mkPos30(777))); /* populates masterPeers[777] */
        p.recv(s0, hex(mkPos30(42)));  /* populates masterPeers[42] too */
        p.recv(s1, hex(mkSpfxIn(44, 42, 'Unaliased44', 'King'))); /* masterPeers[42] alone without altBufferedPeers alias must NOT steal DeltaMate! */
        p.recv(s1, hex(mkDual16(502, 777))); /* registers verified dual alias 502 -> 777 */
        p.recv(s1, hex(mkSpfxIn(502, 42, 'AltPeerNick', 'Hat'))); /* contradicting spfxDeltaPid 42 must NOT override alias 777! */
        const verifiedAliasOk = spfxMap['VerifiedDelta'] === 'Hat' && spfxMap['Unaliased44'] === 'King' && !('DeltaMate' in spfxMap);

        /* SPFX-R01 & SPFX-R01b: internal Agile close clears stale _lmRemoteEffects & visuals immediately even in Practice/Replay,
         * and real Practice teardown + Replay exit transition hooks refresh SPFX bindings automatically */
        s1.readyState = 3; s1.onclose!();
        const clearedOnAgileCloseOk = !('AgileStranger' in spfxMap) && !('SpoofDeltaId' in spfxMap) && !('Unaliased44' in spfxMap) && !('VerifiedDelta' in spfxMap) &&
            Object.keys(app._lmRemoteEffects || {}).length === 0 && spfxMap['Alice'] === 'King' && s0.readyState === 1;

        p.fire(5000);
        const s1b = p.made.filter((m) => m.url === 'wss://api.legendmod.ml/team-ws').pop()!;
        p.open(s1b);
        p.recv(s1b, '00f4010000');
        p.recv(s1b, hex(mkSpfxIn(601, 0, 'PracticeClearPeer', 'Hat')));
        sess15 = 'practice';
        s1b.readyState = 3; s1b.onclose!(); /* close during Practice must wipe _lmRemoteEffects AND spfxMap immediately (no manual _lmApplySpfxBindings) */
        const clearedWhileInPracticeOk = Object.keys(app._lmRemoteEffects || {}).length === 0 && !('PracticeClearPeer' in spfxMap);
        sess15 = 'live';

        const rrSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'replay', 'replay-runtime.js'), 'utf8');
        const rrAst = sourceAst.symbols(rrSrc, 'replay-runtime.js');
        let transitionCalls = 0;
        const rrWin: Record<string, unknown> = {
            _lmEvReplayOn: true,
            LMEvents: { _has: () => false, emit() { } },
            application: { _lmApplySpfxBindings: () => { transitionCalls++; } },
            lmSetReplayPaused() { },
            RecordedProtocol: {}, legendmod: {}
        };
        rrWin.window = rrWin;
        const rrFns = new Function('window', 'lmSetReplayPaused',
            rrAst.symbol('lmReplayStudioApi') + '\n' + rrAst.symbol('_lmEvReplay') + '\n' + rrAst.symbol('lmReplayLeave') + '\nreturn { _lmEvReplay: _lmEvReplay, lmReplayLeave: lmReplayLeave };'
        )(rrWin, () => { }) as { _lmEvReplay(on: boolean, reason?: string): void; lmReplayLeave(lm: unknown): void };
        rrFns._lmEvReplay(false, 'stopped');
        rrFns.lmReplayLeave({});
        const prSrc = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'practice.js'), 'utf8');
        const prHasHook = prSrc.indexOf('window.application._lmApplySpfxBindings') !== -1;
        const clearedDuringPracticeOk = clearedWhileInPracticeOk && transitionCalls === 2 && prHasHook;

        /* SPFX-R02b full failover & recovery domain isolation:
         * - In full Agile failover, lookup uses ONLY Agile rec.pid (never rec.deltaPid colliding with another Agile peer 800)
         * - Even a record received in extras mode (502 -> 777) switches to Agile ID 502 during full failover
         * - On wasAltFull recovery, stale Delta verifiedDeltaPid 777 from Session 1 is cleared and never binds Session 2 Delta ID 777 */
        p.fire(5000);
        const s2 = p.made.filter((m) => m.url === 'wss://api.legendmod.ml/team-ws').pop()!;
        p.open(s2);
        p.recv(s2, '00f6010000');
        p.recv(s2, hex(mkDual16(502, 777)));
        p.recv(s2, hex(mkSpfxIn(502, 777, 'PreFailover502', 'Vip')));
        s0.readyState = 3; s0.onclose!(); /* now full Agile failover (_lmAltFullMode = true) */
        app.teamPlayers = [{ id: 800, nick: 'CollidingAgile800' }, { id: 901, nick: 'AgileMate' }, { id: 502, nick: 'Agile502Name' }];
        p.recv(s2, hex(mkSpfxIn(901, 800, 'OldNick901', 'King'))); /* deltaPid 800 must NOT touch CollidingAgile800! */
        p.recv(s2, hex(mkSpfxIn(42, 0, 'Agile42', 'Hat')));
        const fullFailoverIdOk = spfxMap['AgileMate'] === 'King' && !('CollidingAgile800' in spfxMap) &&
            spfxMap['Agile502Name'] === 'Vip' && spfxMap['Agile42'] === 'Hat';

        p.fire(5000);
        const s0b = p.made.filter((m) => m.url.indexOf('chat.delt.io') >= 0).pop()!;
        p.open(s0b);
        app.teamPlayers = [{ id: 42, nick: 'DeltaMate' }, { id: 777, nick: 'NewSession777' }];
        p.recv(s0b, '0093100000'); /* primary recovers -> _lmAltFullMode = false, emitSpfxDemote clears old verifiedDeltaPid 777 */
        const noTheftAfterRecoveryOk = !('DeltaMate' in spfxMap) && !('NewSession777' in spfxMap) &&
            spfxMap['Agile42'] === 'Hat' && spfxMap['PreFailover502'] === 'Vip';

        const zeroDelta46Ok = !s0.sent.concat(s0b.sent).some((b) => typeof b !== 'number' && new DataView(b).getUint8(0) === 46);
        const zeroHandlerErrsOk = handlerErrs15 === 0;
        check('SPFX-R01b..R03b & T01: Practice/Replay reset, Agile/Delta domain separation, pure timer retry, and zero handler errors',
            flushedAfterBackpressureOk && flushedAfterRoomDrainOk && noIdTheftExtrasOk && verifiedAliasOk &&
            clearedOnAgileCloseOk && clearedDuringPracticeOk && fullFailoverIdOk && noTheftAfterRecoveryOk && zeroDelta46Ok && zeroHandlerErrsOk,
            JSON.stringify({
                flushedAfterBackpressureOk, flushedAfterRoomDrainOk, noIdTheftExtrasOk, verifiedAliasOk,
                clearedOnAgileCloseOk, clearedDuringPracticeOk, fullFailoverIdOk, noTheftAfterRecoveryOk, zeroDelta46Ok, handlerErrs15
            }));
        } finally {
            console.error = origErr15;
        }
    }

    /* #182 op 47 Agile-exclusive command routing, domain isolation, and Delta failover */
    {
        const mkCmdOut = (cmdType: number, payload: string): ArrayBuffer => {
            const pb = Buffer.from(payload, 'utf8');
            const b = new Uint8Array(3 + pb.length);
            b[0] = 47; b[1] = cmdType; b[2] = pb.length; b.set(pb, 3);
            return b.buffer;
        };
        const mkCmdIn = (pid: number, deltaPid: number, cmdType: number, nick: string, payload: string): ArrayBuffer => {
            const nb = Buffer.from(nick, 'utf8'), pb = Buffer.from(payload, 'utf8');
            const b = new Uint8Array(12 + nb.length + pb.length);
            const dv = new DataView(b.buffer);
            dv.setUint8(0, 47); dv.setUint32(1, pid, true); dv.setUint32(5, deltaPid, true);
            dv.setUint8(9, cmdType); dv.setUint8(10, nb.length); b.set(nb, 11);
            dv.setUint8(11 + nb.length, pb.length); b.set(pb, 12 + nb.length);
            return b.buffer;
        };
        const mkStr16 = (op: number, s: string): ArrayBuffer => {
            const b = new ArrayBuffer(1 + s.length * 2), v = new DataView(b);
            v.setUint8(0, op);
            for (let i = 0; i < s.length; i++) v.setUint16(1 + i * 2, s.charCodeAt(i), true);
            return b;
        };
        const ppv7Src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-ppv7.js'), 'utf8').replace(/\r\n/g, '\n');
        const ppv7Ast = sourceAst.symbols(ppv7Src, 'app-ppv7.js');
        const cmdSyms = [
            'handleMessage', 'readMessage', 'sendAgileCommand', 'readAgileCommand',
            '_lmRelayOpen', 'checkPlayerID', 'lmWaveOffsetX', 'lmWaveOffsetY',
            'lmTeamScale', 'lmPingLabel', 'lmPingColor', 'addLmPing', 'lmWaveStats', 'lmWaveSeen',
            'lmWaveSenderIndex', 'readWavePing', 'sendTeamWave', 'sendTeamPing', 'sendWavePing', 'lmWaveRoute', 'lmMarkerPoint'
        ];
        const received: Array<{ cmd: number; nick: string; payload: string }> = [];
        let curSess = 'live';
        const p = page(false), s0 = p.made[0]!;
        p.open(s0);
        p.recv(s0, '0042000000');
        p.relay.send(mkStr16(16, 'ws://1.2.3.4:443'));
        p.relay.send(mkStr16(15, 'roomCmd'));

        const app = Object.assign((new Function(
            'window', 'LM', 'ogario', 'ogarcopythelb', 'defaultSettings', 'LMPractice', 'lmSessionType', 'lmT',
            'SpecialEffectPlayers', 'animatedskins', 'animateCustomSkin', 'proLicenceUID', 'clanTagLc', 'tempAnimatedCoolArray',
            'master', 'lmSetGameMode', '$', 'application',
            'return ({' + cmdSyms.map((n) => ppv7Ast.symbol('application/' + n)).join(',\n') + '});'
        ) as (...a: unknown[]) => Record<string, unknown>)(
            Object.assign(p.win, { LM: { chat: { receiveAgileCommand: (cmd: number, nick: string, payload: string) => received.push({ cmd, nick, payload }) } } }),
            { isLegendWorld: false, chat: { receiveAgileCommand: (cmd: number, nick: string, payload: string) => received.push({ cmd, nick, payload }) } },
            { serverIP: 'ws://1.2.3.4:443', serverToken: 'roomCmd', gameMode: ':ffa', ws: 'ws://1.2.3.4:443', region: 'EU-London', play: false, socket: p.relay },
            { nick: 'Commander', clanTag: 'T', customColor: '#ff0000', customSkin: '' },
            { splitRangeColor: '#00cc88' }, { on: false }, () => curSess, (k: string) => k,
            {}, {}, () => { }, null, '', [], { setRegionCopies() { } }, { copy() { } }, () => ({ val: () => 'EU-London' }), {}
        ), {
            socket: p.relay, lastSentNick: 'Commander', teamPlayers: [{ id: 777, nick: 'DeltaPeer777' }, { id: 505, nick: 'AgileFailover505' }],
            playerID: 42, readSpecialEffect() { }, readPpv7() { }, updateTeamPlayer() { }, updateTeamPlayerPosition() { }, readPlayerRemove() { }, _lmReadExtTeamUnits() { }
        }) as unknown as {
            sendAgileCommand(c: number, p?: string): boolean;
            handleMessage(ev: { data: ArrayBuffer }): void;
        };
        p.relay.onmessage = (ev: { data: ArrayBuffer }) => app.handleMessage(ev);

        /* Before Agile opens: lazy-opens s1 cleanly, zero op 47 sent to Delta s0 */
        const s0Before = s0.sent.length;
        const preOpen = app.sendAgileCommand(1, '');
        const lazyAltOpened = !preOpen && p.made.length === 2 && p.made[1]!.url === 'wss://api.legendmod.ml/team-ws' && s0.sent.length === s0Before;
        const s1 = p.made[1]!;
        p.open(s1);
        p.recv(s1, '00f5010000');

        /* Dispatch all 12 commands/invites + manual relay.send(op 47): travel only over Agile s1, zero Delta s0 frames */
        const s1Before = s1.sent.length;
        const longInviteUrl = 'https://example.com/' + 'p'.repeat(120);
        const allOk = [1, 2, 3, 4, 5].every((c) => app.sendAgileCommand(c, '')) &&
            app.sendAgileCommand(6, 'EU-London') && app.sendAgileCommand(7, 'RU-Russia') &&
            app.sendAgileCommand(8, 'ALLY') && app.sendAgileCommand(9, longInviteUrl) &&
            app.sendAgileCommand(10, 'https://youtu.be/dQw4w9WgXcQ') &&
            app.sendAgileCommand(11, 'https://discord.gg/abc123') &&
            app.sendAgileCommand(12, 'agar.io/?sip=wss://x.y:1') &&
            app.sendAgileCommand(13, 'https://i.imgur.com/' + 'a'.repeat(180) + '.png') &&
            app.sendAgileCommand(14, 'dQw4w9WgXcQ');
        p.relay.send(mkCmdOut(2, ''));
        const s1Cmds = s1.sent.slice(s1Before).map(hex);
        const agileSentOk = allOk && s1Cmds.filter((h) => h.startsWith('2f')).length === 15 &&
            !s0.sent.some((b) => typeof b !== 'number' && new DataView(b).getUint8(0) === 47);

        /* R02 & R01 relay helpers: canSendChat / sendChatNow reject closed & backpressured sockets; hasLegacyDeltaPeers detects unaliased Delta peers */
        const chatBuf = new ArrayBuffer(12);
        new DataView(chatBuf).setUint8(0, 100);
        const rw = p.relay as unknown as {
            canSendChat(): boolean;
            sendChatNow(b: ArrayBuffer): boolean;
            hasLegacyDeltaPeers(): boolean;
        };
        const chatLiveOk = rw.canSendChat() === true && rw.sendChatNow(chatBuf) === true;
        (s0 as unknown as { bufferedAmount: number }).bufferedAmount = 300000;
        const chatBackpressureRejected = rw.canSendChat() === false && rw.sendChatNow(chatBuf) === false;
        (s0 as unknown as { bufferedAmount: number }).bufferedAmount = 0;

        /* Primary-only relay (no altUrl) refuses op 47 without touching Delta socket */
        const pOnly = page(false, ''), sOnly = pOnly.made[0]!;
        pOnly.open(sOnly);
        const beforeOnly = sOnly.sent.length;
        const primaryRefused = (pOnly.relay as unknown as { sendAltCmdNow(b: ArrayBuffer): boolean }).sendAltCmdNow(mkCmdOut(1, '')) === false &&
            sOnly.sent.length === beforeOnly && pOnly.made.length === 1;

        /* Spoofed op 47 on Delta s0 is ignored; Practice/Replay suppressed; masterPeers[777] without alias never matches DeltaPeer777 */
        const pos777 = new ArrayBuffer(17);
        new DataView(pos777).setUint8(0, 30);
        new DataView(pos777).setUint32(1, 777, true);
        p.recv(s0, hex(pos777)); /* populates masterPeers[777] on primary */
        const deltaPeersDetected = rw.hasLegacyDeltaPeers() === true;
        p.recv(s0, hex(mkCmdIn(888, 777, 1, 'SpoofDelta', '')));
        curSess = 'practice';
        p.recv(s1, hex(mkCmdIn(501, 0, 2, 'PracPeer', '')));
        curSess = 'live';
        p.recv(s1, hex(mkCmdIn(501, 777, 6, 'AltSender', 'EU-London'))); /* masterPeers[777] without alias -> keeps relay nick AltSender */
        p.recv(s1, hex(mkCmdIn(505, 0, 7, 'Fallback505', 'RU-Russia'))); /* before failover -> must NOT match Delta player 505 */
        const recvLiveOk = received.length === 2 &&
            received[0]!.cmd === 6 && received[0]!.nick === 'AltSender' && received[0]!.payload === 'EU-London' &&
            received[1]!.cmd === 7 && received[1]!.nick === 'Fallback505' && received[1]!.payload === 'RU-Russia';

        check('#182 op 47 routing & domain isolation + R01/R02 readiness: Agile-only transmission for 1..12, canSendChat/sendChatNow backpressure gate, hasLegacyDeltaPeers, primary-only rejection, and Practice/domain gating',
            lazyAltOpened && agileSentOk && chatLiveOk && chatBackpressureRejected && deltaPeersDetected && primaryRefused && recvLiveOk,
            JSON.stringify({ lazyAltOpened, agileSentOk, chatLiveOk, chatBackpressureRejected, deltaPeersDetected, primaryRefused, recvLiveOk, received }));
    }

    /* #194 AGV-04/05/07: Cold Agile-only startup without Delta + Delta recovery voice preservation */
    {
        class ColdSock {
            url: string; readyState = 0; OPEN = 1; bufferedAmount = 0;
            sent: ArrayBuffer[] = [];
            onopen: (() => void) | null = null; onclose: (() => void) | null = null;
            onerror: (() => void) | null = null; onmessage: ((ev: { data: ArrayBuffer }) => void) | null = null;
            constructor(u: string) { this.url = u; }
            send(d: ArrayBuffer) { this.sent.push(d); }
            close() { this.readyState = 3; }
        }
        const runCold = (withVoiceReady: boolean) => {
            let voiceReady = 0, voiceReset = 0;
            const made: ColdSock[] = [];
            const tm: Record<string, unknown> = {
                setTimeout: () => 1, clearTimeout() { }, Date, Math, ArrayBuffer, DataView, Uint8Array, Object, String, Number, Error,
                WebSocket: class extends ColdSock { constructor(u: string) { super(u); made.push(this); } },
                lmProtocolKey: () => 't', lmProtocolTabId: () => 'tab',
                LM: { voice: { onRoomReady() { voiceReady++; }, onTransportReset() { voiceReset++; } } },
                document: { body: { innerText: 'legendmod.ml', innerHTML: '' } },
                get lmRelayAltUrl() { return () => 'wss://api.legendmod.ml/team-ws'; },
                lmSessionType: () => 'live',
                lmPpv7Codec: { read16() { return null; } }
            };
            tm.window = tm; tm.self = tm;
            const ctx = vm.createContext(tm);
            vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/standby-server.js'), 'utf8'), ctx);
            const relay = vm.runInContext('new window.WebSocket("wss://chat.delt.io/ws")', ctx) as {
                _lmAltFullMode?: boolean;
                canSendVoice(): boolean; canSendChat(): boolean;
                send(b: ArrayBuffer): void; sendChatNow(b: ArrayBuffer): boolean;
                getRelayState(): { mode: string; roomRegistered: boolean; playerID: number };
            };
            const s0 = made[0]!;
            s0.readyState = 3; s0.onclose && s0.onclose(); /* Delta unavailable on cold startup */
            const s1 = made[1]!;
            s1.readyState = 1; s1.onopen && s1.onopen();
            if (withVoiceReady) { const u9 = new ArrayBuffer(12); new DataView(u9).setUint8(0, 9); relay.send(u9); }
            const p0 = new Uint8Array([0, 0xf5, 0x01, 0, 0]);
            s1.onmessage && s1.onmessage({ data: p0.buffer });
            const coldState = relay.getRelayState();
            const chatBuf = new ArrayBuffer(12); new DataView(chatBuf).setUint8(0, 100);
            const chatOk = relay.canSendChat() && relay.sendChatNow(chatBuf);
            const voiceReadyAfterCold = relay.canSendVoice();
            const resetsBefore = voiceReset; s0.readyState = 1; s0.onopen && s0.onopen();
            const d0 = new Uint8Array([0, 100, 0, 0, 0]);
            s0.onmessage && s0.onmessage({ data: d0.buffer });
            return { coldState, chatOk, voiceReadyAfterCold, voiceReady, resetsDuringRec: voiceReset - resetsBefore, s1State: s1.readyState, altFullAfter: !!relay._lmAltFullMode };
        };
        const rVoice = runCold(true), rIdle = runCold(false);
        check('#194 AGV-04/05/07 cold Agile-only startup & Delta recovery voice survival vs idle reset',
            rVoice.coldState.mode === 'alt' && rVoice.coldState.roomRegistered && rVoice.coldState.playerID === 501 &&
            rVoice.chatOk && rVoice.voiceReadyAfterCold && rVoice.voiceReady >= 1 &&
            rVoice.s1State === 1 && !rVoice.altFullAfter && rVoice.resetsDuringRec === 0 &&
            rIdle.s1State === 3 && !rIdle.altFullAfter && rIdle.resetsDuringRec >= 1,
            JSON.stringify({ rVoice, rIdle }));
    }

    /* #187 P0: End-to-end two-client (Player + Spectator) Rust failover & metadata synchronization test
     * with real standby-server.js + ppv7.js + app-ppv7.js + app-party-state.js + app-life-events.js + app-hud.js */
    {
        const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
        const standbyJs = rd('LMexpress/standby-server.js');
        const ppv7CodecJs = rd('LMexpress/engine/core/protocols/ppv7.js');
        const partyStateJs = rd('LMexpress/engine/core/app/app-party-state.js');
        const ppv7Js = rd('LMexpress/engine/core/app/app-ppv7.js');
        const lifeJs = rd('LMexpress/engine/core/app/app-life-events.js');
        const hudJs = rd('LMexpress/engine/core/app/app-hud.js');

        interface HubRec {
            pid: number;
            alive: boolean;
            joined: boolean;
            room: string;
            meta: Uint8Array | null;
            pos: Uint8Array | null;
            deliver: (buf: ArrayBuffer) => void;
        }
        const hub = {
            nextPid: 100,
            clients: new Map<number, HubRec>(),
            rooms: new Map<string, Set<number>>(),
            op1Acks: 0,
            op20Count: 0,
            op30Count: 0,
            trace: [] as Array<{ pid: number; op: number }>,
            joinRoom(rec: HubRec, nextRoom: string, clearWorld: boolean) {
                if (rec.joined && rec.room === nextRoom) return;
                if (rec.joined) {
                    const prev = this.rooms.get(rec.room);
                    if (prev) prev.delete(rec.pid);
                    const leave = new Uint8Array(5); leave[0] = 12; new DataView(leave.buffer).setUint16(1, rec.pid & 0xFFFF, true);
                    if (prev) prev.forEach((p) => { const peer = this.clients.get(p); if (peer) peer.deliver(leave.buffer.slice(0)); });
                }
                rec.room = nextRoom; rec.joined = true;
                if (clearWorld) { rec.alive = false; rec.pos = null; }
                let set = this.rooms.get(nextRoom);
                if (!set) { set = new Set(); this.rooms.set(nextRoom, set); }
                set.forEach((otherId) => {
                    if (otherId === rec.pid) return;
                    const peer = this.clients.get(otherId);
                    if (!peer) return;
                    if (peer.meta) rec.deliver(peer.meta.buffer.slice(0) as ArrayBuffer);
                    if (peer.alive && peer.pos) rec.deliver(peer.pos.buffer.slice(0) as ArrayBuffer);
                    if (rec.meta) peer.deliver(rec.meta.buffer.slice(0) as ArrayBuffer);
                    if (rec.alive && rec.pos) peer.deliver(rec.pos.buffer.slice(0) as ArrayBuffer);
                });
                set.add(rec.pid);
            },
            broadcast(rec: HubRec, data: Uint8Array) {
                if (!rec.joined) return;
                const set = this.rooms.get(rec.room);
                if (!set) return;
                set.forEach((otherId) => {
                    if (otherId === rec.pid) return;
                    const peer = this.clients.get(otherId);
                    if (peer) peer.deliver(data.buffer.slice(0) as ArrayBuffer);
                });
            },
            disconnect(pid: number) {
                const rec = this.clients.get(pid);
                if (!rec) return;
                this.clients.delete(pid);
                if (rec.joined) {
                    const prev = this.rooms.get(rec.room);
                    if (prev) {
                        prev.delete(pid);
                        const leave = new Uint8Array(5); leave[0] = 12; new DataView(leave.buffer).setUint16(1, pid & 0xFFFF, true);
                        prev.forEach((p) => { const peer = this.clients.get(p); if (peer) peer.deliver(leave.buffer.slice(0)); });
                    }
                }
            }
        };

        interface SimWs {
            url: string;
            readyState: number;
            OPEN: number;
            binaryType: string;
            bufferedAmount: number;
            onopen: (() => void) | null;
            onmessage: ((ev: { data: ArrayBuffer }) => void) | null;
            onclose: (() => void) | null;
            onerror: (() => void) | null;
            send(b: unknown): void;
            close(): void;
        }
        function makeClient(nick: string, clanTag: string, dropAltHandshake?: boolean) {
            const toasts: string[] = [];
            const top5Writes: Array<{ count: number; mass: number; html: string }> = [];
            const timers: Array<{ id: number; fn: () => void; ms: number; due: number; iv: boolean; done: boolean }> = [];
            let nowMs = 10000;
            const socketsMade: SimWs[] = [];
            const clientSockets = new Set<number>();

            function mkInnerWs(this: SimWs, url: string) {
                this.url = url; this.readyState = 0; this.OPEN = 1; this.binaryType = 'arraybuffer'; this.bufferedAmount = 0;
                this.onopen = this.onmessage = this.onclose = this.onerror = null;
                const isAlt = url.indexOf('/team-ws') >= 0;
                let pid = 0;
                let rec: HubRec | null = null;
                let sSrv = '', sTag = '';
                this.send = (b: unknown) => {
                    if (this.readyState !== 1 || !isAlt || !rec || !(b instanceof ArrayBuffer)) return;
                    const u8 = new Uint8Array(b);
                    if (!u8.length) return;
                    const op = u8[0]!;
                    hub.trace.push({ pid, op });
                    if (op === 1) {
                        rec.alive = true;
                        hub.op1Acks++;
                        rec.deliver(new Uint8Array([1]).buffer);
                    } else if (op === 2) {
                        rec.alive = false; rec.pos = null;
                    } else if (op === 3) {
                        rec.alive = false;
                    } else if (op === 9) {
                        const dv = new DataView(b);
                        let off = 1;
                        const decField = () => {
                            const n = dv.getUint8(off++);
                            let out = '';
                            for (let i = 0; i < n; i++) { out += String.fromCharCode(dv.getUint16(off, true)); off += 2; }
                            return out;
                        };
                        sSrv = decField(); sTag = decField();
                        hub.joinRoom(rec, sSrv + '\0' + sTag, false);
                    } else if (op === 11) {
                        let out = '';
                        const dv = new DataView(b);
                        for (let i = 1; i + 1 < u8.length; i += 2) out += String.fromCharCode(dv.getUint16(i, true));
                        sTag = out;
                        hub.joinRoom(rec, sSrv + '\0' + sTag, false);
                    } else if (op === 16) {
                        let out = '';
                        const dv = new DataView(b);
                        for (let i = 1; i + 1 < u8.length; i += 2) out += String.fromCharCode(dv.getUint16(i, true));
                        const chg = sSrv !== out; sSrv = out;
                        hub.joinRoom(rec, sSrv + '\0' + sTag, chg);
                    } else if (op === 20) {
                        const copy = new Uint8Array(b.slice(0));
                        new DataView(copy.buffer).setUint32(1, pid, true);
                        rec.meta = copy;
                        hub.op20Count++;
                        hub.broadcast(rec, copy);
                    } else if (op === 30) {
                        const copy = new Uint8Array(b.slice(0));
                        new DataView(copy.buffer).setUint32(1, pid, true);
                        rec.alive = true;
                        rec.pos = copy;
                        hub.op30Count++;
                        hub.broadcast(rec, copy);
                    }
                };
                this.close = () => {
                    this.readyState = 3;
                    if (pid) { hub.disconnect(pid); clientSockets.delete(pid); pid = 0; }
                    if (this.onclose) this.onclose();
                };
                socketsMade.push(this);
                /* Simulate primary chat.delt.io blocked immediately, Rust connecting cleanly */
                timers.push({
                    id: timers.length + 1, ms: 5, due: nowMs + 5, iv: false, done: false,
                    fn: () => {
                        if (this.readyState >= 2) return;
                        if (!isAlt) {
                            this.readyState = 3;
                            if (this.onclose) this.onclose();
                        } else {
                            this.readyState = 1;
                            if (!dropAltHandshake) {
                                pid = ++hub.nextPid;
                                clientSockets.add(pid);
                                rec = {
                                    pid, alive: false, joined: false, room: '', meta: null, pos: null,
                                    deliver: (buf) => { if (this.readyState === 1 && this.onmessage) this.onmessage({ data: buf }); }
                                };
                                hub.clients.set(pid, rec);
                            }
                            if (this.onopen) this.onopen();
                            if (!dropAltHandshake && rec) {
                                const hello = new ArrayBuffer(5);
                                const hv = new DataView(hello); hv.setUint8(0, 0); hv.setUint32(1, pid, true);
                                rec.deliver(hello);
                                rec.deliver(new Uint8Array([1]).buffer);
                            }
                        }
                    }
                });
            }
            (mkInnerWs as unknown as { CONNECTING: number; OPEN: number; CLOSING: number; CLOSED: number }).CONNECTING = 0;
            (mkInnerWs as unknown as { CONNECTING: number; OPEN: number; CLOSING: number; CLOSED: number }).OPEN = 1;
            (mkInnerWs as unknown as { CONNECTING: number; OPEN: number; CLOSING: number; CLOSED: number }).CLOSING = 2;
            (mkInnerWs as unknown as { CONNECTING: number; OPEN: number; CLOSING: number; CLOSED: number }).CLOSED = 3;

            const jq = () => ({ val: () => '', length: 0, html() { }, text() { } });
            const app: Record<string, unknown> = {
                publicIP: 'wss://chat.delt.io/ws',
                ws: 'wss://live-arena-7ef3txe.agar.io:443',
                serverToken: '7ef3txe',
                region: 'EU-London',
                gameMode: ':ffa',
                partyToken: '',
                playerID: null,
                playerMass: 0,
                teamPlayers: [],
                top5: [],
                top5pos: { innerHTML: '' },
                top5totalMass: { textContent: '' },
                top5totalPlayers: { textContent: '' },
                chatUsers: {},
                parties: [],
                cells: {},
                targeting: false,
                targetID: 0,
                targetStatus: 0,
                defaultColor: '#ff8800',
                tokenNeedToBtoa: false,
                lastSentNick: '', lastSentClanTag: null, lastSentSkinURL: '', lastSentCustomColor: '', lastSentPartyToken: '', lastSentServerToken: '',
                createView: (n: number) => new DataView(new ArrayBuffer(n)),
                setParty() { },
                syncQuickPanels() { },
                flushSkinsMap() { },
                flushChatData() { },
                cancelTargeting() { },
                addChatUser(id: number, n: string) { (app.chatUsers as Record<number, string>)[id] = n; },
                isChatUserMuted: () => false,
                cacheCustomSkin() { },
                clearOwnCustomSkin() { },
                calculateMapSector: () => 'C3',
                shortMassFormat: (m: number) => String(m),
                escapeHTML: (s: unknown) => String(s),
                _lmTeamSkinUrl: (u: unknown) => (typeof u === 'string' ? u : ''),
                _lmTeamboardSkinUrl: () => '',
                _lmTeamboardSkinSrc: () => '',
                _lmTop5SectorHtml: () => '',
                _lmTop5Write: (html: string, mass: number, count: number) => { top5Writes.push({ html, mass, count }); },
                lmTeamWorldOut: (view: DataView) => {
                    const lmObj = win.legendmod as { viewXTrue: number; viewYTrue: number; playerMass: number };
                    view.setInt32(5, lmObj.viewXTrue, true);
                    view.setInt32(9, lmObj.viewYTrue, true);
                    return { x: lmObj.viewXTrue, y: lmObj.viewYTrue, mass: lmObj.playerMass };
                },
                lmTeamWorldXY: (x: number, y: number, xy: number[]) => { xy[0] = Math.round(x); xy[1] = Math.round(y); },
                lmTeamWorldIn: () => false,
                lmTeamScale: () => 1,
                setTargetStatus() { },
                updateDeathLocations() { },
                unlockButtons() { },
                autoResp() { },
                displayTop5() { }
            };
            const og = { play: false, playerColor: null as string | null, playerMass: 0, playerScore: 0, playerSplitCells: 0, playerX: 0, playerY: 0, mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, _lmBorderKX: 1, _lmBorderKY: 1, playerCellsMulti: [] as unknown[], ghostCells: [] as unknown[], delstate: -1, viewXTrue: 0, viewYTrue: 0 };
            const oct = { nick, clanTag, skinURL: '', color: '#ff0000' };
            class TeamCell {
                id: number; nick: string; skinID: string; skinURL: string; color = ''; customColor = '';
                x = 0; y = 0; mass = 0; alive = false; updateTime = 0; lbgpi = 0; quadrant = 0; _lmGameSkin = '';
                constructor(id: number, n: string, sid: string, su: string) { this.id = id; this.nick = n; this.skinID = sid; this.skinURL = su; }
                setColor(c: string, cc: string) { this.color = c; this.customColor = cc; }
                setPosition(x: number, y: number) { this.x = x; this.y = y; }
            }
            const win: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { }, debug() { } },
                Math, String, Number, Boolean, Object, Array, DataView, ArrayBuffer, Uint8Array, RegExp, JSON,
                Date: { now: () => nowMs },
                performance: { now: () => nowMs },
                WebSocket: mkInnerWs,
                localStorage: { fnp2: 'fp-187' },
                document: { body: { innerText: '', innerHTML: '' } },
                $: jq,
                toastr: { info: (m: string) => toasts.push(m), warning() { }, success() { } },
                lmT: (k: string) => (k === 'game1.relay.altOpen' ? 'Socket down, alternative socket open' : k),
                application: app, ogario: og, legendmod: og, LM: og, ogarcopythelb: oct, profiles: [],
                defaultmapsettings: { showTop5: true, top5skins: false, teamboardlimit: 10 },
                defaultSettings: {},
                LMEvents: { _has: () => false, emit() { } },
                LMPractice: { on: false },
                core: { registerSkin() { } },
                master: { setRegionCopies() { } },
                lmSetGameMode: Object.assign(() => { }, { copy() { } }),
                lmSessionType: () => 'live',
                lmMyPosition: () => ({ x: og.viewXTrue, y: og.viewYTrue, mass: og.playerMass }),
                _lmElTeamsActive: () => false,
                _isExpandingLandClient: () => false,
                lmTimeAlive: () => 100,
                pauseVideos() { },
                lmKillerShown: () => null,
                _lmMatchHistory() { },
                _lmMatchHistoryRefreshOpen() { },
                _lmHostOnly: () => '',
                lmDeathScope: () => 'all',
                resetonkeydown() { },
                spects: [],
                predictedGhostCells: [],
                lmThemeEffective: () => ({ hudMainColor: '#01d9cc', hudTextColor: '#ffffff' }),
                minimapCell: TeamCell,
                consoleMsgLM: '[LM]',
                LegendModSpawn() { },
                _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
                setTimeout: (fn: () => void, ms: number) => {
                    const id = timers.length + 1;
                    timers.push({ id, fn, ms, due: nowMs + ms, iv: false, done: false });
                    return id;
                },
                clearTimeout: (id: number) => { const t = timers[id - 1]; if (t) t.done = true; },
                setInterval: () => 0, clearInterval() { }
            };
            win.window = win; win.self = win;
            const ctx = vm.createContext(win);
            vm.runInContext('var application = window.application, ogario = window.ogario, legendmod = window.legendmod, LM = window.LM, ogarcopythelb = window.ogarcopythelb, defaultmapsettings = window.defaultmapsettings, defaultSettings = window.defaultSettings, lmPpv7Codec;\n' +
                ppv7CodecJs + '\nwindow.lmPpv7Codec = lmPpv7Codec;\n' + standbyJs + '\n' + partyStateJs + '\n' + ppv7Js + '\n' + lifeJs + '\n' + hudJs, ctx);
            const runMs = (ms: number) => {
                const limit = nowMs + ms;
                for (;;) {
                    const next = timers.filter((t) => !t.done && t.due <= limit).sort((a, b) => a.due - b.due)[0];
                    if (!next) break;
                    nowMs = next.due; next.done = true; next.fn();
                }
                nowMs = limit;
            };
            interface SimClientApp {
                connect(): void;
                onPlayerSpawn(): void;
                onPlayerDeath(): void;
                updateTeamPlayers(): void;
                top5: Array<{ id: number; nick: string; mass: number; x: number; y: number }>;
                top5pos: { innerHTML: string };
                top5totalMass: { textContent: string };
                top5totalPlayers: { textContent: string };
                socket: { getRelayState(): { mode: string; transportOpen: boolean; protoReady: boolean; roomRegistered: boolean; teammateSynced: boolean } };
            }
            return { app: app as unknown as SimClientApp, og, oct, win, socketsMade, toasts, top5Writes, runMs };
        }

        /* Subcheck A: Dead alt handshake (WS 101 without [0, pid]) reports transportOpen=true, protoReady=false, zero false toast, and closes after 8s */
        const silentAlt = makeClient('DeadAlt', 'TAG187', true);
        silentAlt.app.connect();
        silentAlt.runMs(20);
        const sAltWs = silentAlt.socketsMade.find((s) => s.url.indexOf('/team-ws') >= 0)!;
        const rSilent = silentAlt.app.socket.getRelayState();
        const silentNoToast = silentAlt.toasts.length === 0 && rSilent.mode === 'alt' && rSilent.transportOpen && !rSilent.protoReady && !rSilent.teammateSynced;
        silentAlt.runMs(8000);
        const silentClosedOn8s = sAltWs.readyState === 3;

        /* Subcheck B: Player A connects BEFORE spawning; Spectator B connects before Player spawns; A spawns with delayed playerColor -> B sees Nick, mass=60, pos */
        const pA = makeClient('Hero187', 'TAG187');
        const sB = makeClient('Spec187', 'TAG187');
        const cOther = makeClient('OtherRoom', 'OTHER');
        pA.app.connect();
        sB.app.connect();
        cOther.app.connect();
        pA.runMs(20);
        sB.runMs(20);
        cOther.runMs(20);

        const sBBefore = sB.app.top5.length;
        /* Player A spawns (`onPlayerSpawn` runs before first own cell gives `playerColor`; color arrives 100ms later) */
        pA.og.play = true; pA.og.playerMass = 60; pA.og.playerScore = 60; pA.og.viewXTrue = 1234; pA.og.viewYTrue = -567;
        pA.app.onPlayerSpawn();
        pA.runMs(40); /* op 1 -> relay returns [1], client still lacks playerColor */
        pA.og.playerColor = '#00ff88';
        pA.runMs(80); /* completeWithColor() at +100ms fires sendPlayerUpdate() -> sends op 20! */
        const op20AfterSpawn = hub.op20Count;
        pA.app.updateTeamPlayers();
        pA.app.updateTeamPlayers(); /* second position tick must NOT re-spam op 20 */
        const noRedundant20 = hub.op20Count === op20AfterSpawn;

        sB.app.updateTeamPlayers();
        cOther.app.updateTeamPlayers();
        const bTop = sB.app.top5;
        const sBState = sB.app.socket.getRelayState();
        const specSeesPlayer = sBBefore === 0 && bTop.length === 1 && bTop[0]!.nick === 'Hero187' && bTop[0]!.mass === 60 &&
            Math.abs(bTop[0]!.x - 1234) <= 1 && bTop[0]!.y === -567 &&
            sB.app.top5totalPlayers.textContent === '1' && sB.app.top5totalMass.textContent === '60' &&
            sB.app.top5pos.innerHTML.indexOf('Hero187') >= 0 &&
            sBState.protoReady && sBState.roomRegistered && sBState.teammateSynced;
        const isolated = cOther.app.top5.length === 0;

        /* Late Spectator D joining AFTER A spawned receives snapshot 20 + 30 cleanly */
        const sD = makeClient('LateSpec', 'TAG187');
        sD.app.connect();
        sD.runMs(20);
        sD.app.updateTeamPlayers();
        const dTop = sD.app.top5;
        const lateSpecOk = dTop.length === 1 && dTop[0]!.nick === 'Hero187' && dTop[0]!.mass === 60;

        /* Same-nick second player E joins room: independent PID, both visible cleanly on S */
        const pE = makeClient('Hero187', 'TAG187');
        pE.app.connect(); pE.runMs(20);
        pE.og.play = true; pE.og.playerColor = '#ff0099'; pE.og.playerMass = 95; pE.og.viewXTrue = 200; pE.og.viewYTrue = 300;
        pE.app.onPlayerSpawn();
        pE.app.updateTeamPlayers();
        sB.app.updateTeamPlayers();
        const sameNickBothVisible = sB.app.top5.length === 2 && sB.app.top5[0]!.id !== sB.app.top5[1]!.id;

        /* Death & respawn on A updates S without stale row */
        pA.og.play = false; pA.og.playerColor = null; pA.og.playerMass = 0;
        pA.app.onPlayerDeath();
        sB.runMs(3100); /* advance spectator clock past 3s stale timeout while A stays dead */
        pE.app.updateTeamPlayers(); /* keep E fresh */
        const tTarget = sB.app as unknown as { targeting: boolean; targetID: number; targetStatus: number; setTargetStatus(n: number): void };
        let targetStatusCalls = 0;
        tTarget.targeting = true; tTarget.targetID = bTop[0]!.id; tTarget.targetStatus = 0;
        tTarget.setTargetStatus = (n: number) => { targetStatusCalls++; tTarget.targetStatus = n; };
        sB.app.updateTeamPlayers();
        const afterDeathCount = sB.app.top5.length;
        sB.app.updateTeamPlayers();
        sB.app.updateTeamPlayers();
        const deadTargetNoSpam = targetStatusCalls === 1 && tTarget.targetStatus === 2;
        tTarget.targeting = false;
        pA.og.play = true; pA.og.playerMass = 120; pA.og.playerScore = 120; pA.og.playerColor = '#33aaff';
        pA.app.onPlayerSpawn();
        pA.app.updateTeamPlayers();
        sB.app.updateTeamPlayers();
        const respawnedRow = sB.app.top5.find((r) => r.mass === 120);

        check('#187 two-client Rust relay sync (real standby-server + ppv7 + app-life-events + app-hud): WS 101 != protoReady, spawn-after-connect publishes op20 before op30 without per-tick spam, Spectator sees nick/mass/pos, late snapshot, same-nick distinct IDs, death/respawn, room isolation, dead target status no repeat reset',
            silentNoToast && silentClosedOn8s && op20AfterSpawn >= 1 && noRedundant20 && specSeesPlayer && isolated && lateSpecOk && sameNickBothVisible && afterDeathCount === 1 && deadTargetNoSpam && !!respawnedRow,
            JSON.stringify({ silentNoToast, silentClosedOn8s, op20AfterSpawn, noRedundant20, specSeesPlayer, isolated, lateSpecOk, sameNickBothVisible, afterDeathCount, deadTargetNoSpam, targetStatusCalls, respawnedRow, toastsA: pA.toasts, toastsB: sB.toasts }));
    }
})();

/* #137 gap 1 (multibox README "Main connection lost, server change"): the real onError / onClose of the main
 * connection hand the units' part (LM._lmMbCarryFor, stubbed) to the flush: 'keep' flushes through
 * _lmFlushConnection, P1's lost life goes to _lmMbMainLost (no menu while a unit lives) and P1's own reconnect is
 * still armed; '' is the plain flush and the menu. _lmConnResetLink keeps the old border's centre and scale (the
 * units' anchor) only for 'keep'. */
(() => {
    const timers: number[] = [], log: string[] = [], shown: number[] = [];
    const stub = mkStub();
    const app = { showMenu: (ms: number) => { shown.push(ms); } };
    const win = new Proxy({ master: null, LMEvents: { _has: () => false }, consoleMsgLM: '[LM]', application: app, _lmReplayQuiet: 0, _lmHooks: null } as Record<string, unknown>,
        { get: (t, k) => (typeof k === 'string' && k in t ? t[k] : stub), set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; } });
    const base: Record<string, unknown> = {
        window: win, Date, performance, Math, String, Number, Boolean, Object, Array, undefined, application: app, ogario: {}, LM: { loginConfirmed: false },
        setTimeout(_fn: () => void, ms: number) { timers.push(ms); return timers.length; }, clearTimeout() { },
        console: { log() { }, warn() { }, error() { } }, consoleMsgLM: '[LM]', toastr: { warning() { } }, lmT: (k: string) => k, lmSetLegendWorld() { },
        _lmHostOnly: () => '', _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs
    };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    win.lmProtocolAdapters = undefined;
    installAdapters(scope);
    const parts = [srcAst.members('LM/onError'), srcAst.members('LM/onClose', 'replayfunctions'), srcAst.members('LM/_lmNetDiagEnd'), srcAst.members('LM/_lmClearServerCounts')];
    interface CarryLm { play: boolean; _reconnTimer: unknown; _reconnAttempts: number; _reconnStartTime: number; onClose(t: { code: number; wasClean: boolean }): void; onError(t: unknown): void }
    let carry = '', unitLives = true;
    const lm = Object.assign((new Function('scope', 'with (scope) { return ({' + parts.join(',\n') + '}); }') as (s: unknown) => Record<string, unknown>)(scope), {
        ws: 'wss://eu.expanding.land:443', serverType: 'expandingland', integrity: false, _connectSeq: 5, play: true,
        _lmConnTo() { }, _lmConnCloseStart() { }, _lmResetFreezeDetector() { }, _clearKeepalives() { },
        _lmMbCarryFor() { return carry; }, _lmFlushConnection(c: string) { log.push('carry:' + c); }, flushCellsData() { log.push('flush'); },
        _lmMbMainLost() { log.push('lost'); return unitLives; }
    }) as unknown as CarryLm;
    win.legendmod = lm;
    const run = (c: string, lives: boolean): string => {
        carry = c; unitLives = lives; log.length = 0; shown.length = 0; timers.length = 0;
        Object.assign(lm, { play: true, _reconnTimer: null, _reconnAttempts: 0, _reconnStartTime: 0 });
        lm.onClose({ code: 1006, wasClean: false });
        return log.join() + ' menu ' + shown.join() + ' play ' + lm.play + ' retry ' + timers.length;
    };
    const keepLives = run('keep', true), keepDead = run('keep', false), plain = run('', true);
    check('#137 gap 1 onClose: the units kept (carry keep) beside a living unit: their flush, P1\'s lost life to them, no menu, P1\'s reconnect armed',
        keepLives === 'carry:keep,lost menu  play false retry 1', keepLives);
    check('#137 gap 1 onClose: kept units with none alive: the menu as before; no units (carry \'\'): the plain flush and the menu, P1 reconnects either way',
        keepDead === 'carry:keep,lost menu 300 play false retry 1' && plain === 'flush menu 300 play false retry 1', keepDead + ' | ' + plain);
    carry = 'keep'; log.length = 0; lm.onError({});
    const errKeep = log.join();
    carry = ''; log.length = 0; lm.onError({});
    check('#137 gap 1 onError: the same carry (keep: _lmFlushConnection, else flushCellsData)', errKeep === 'carry:keep' && log.join() === 'flush', errKeep + ' | ' + log.join());
    /* _lmConnResetLink: the border's centre and scale stay only for 'keep' (mapOffsetFixed goes either way) */
    interface LinkLm { _lmBorderCX: number | null; _lmBorderKY: number | null; mapOffsetFixed: boolean; _lmConnResetLink(seq: number, carry: string): void }
    const mkLink = (): LinkLm => Object.assign((new Function('window', 'lmSetLegendWorld', 'LM', 'return ({' + srcAst.members('LM/_lmConnResetLink') + '});') as
        (w: unknown, s: () => void, l: unknown) => Record<string, unknown>)({ legendmod: null, lmMbPlayers: null }, () => { }, {}), {
        _lmBorderCX: 50, _lmBorderCY: -50, _lmBorderKX: 0.99, _lmBorderKY: 1.01, mapOffsetFixed: true,
        closeConnection() { log.push('close'); }, _lmFlushConnection(c: string) { log.push('carry:' + c); }, flushCellsData() { log.push('flush'); }
    }) as unknown as LinkLm;
    log.length = 0;
    const lk = mkLink(); lk._lmConnResetLink(6, 'keep');
    const keepLink = log.join() + ' ' + lk._lmBorderCX + '/' + lk._lmBorderKY + ' ' + lk.mapOffsetFixed;
    log.length = 0;
    const lp = mkLink(); lp._lmConnResetLink(6, '');
    const plainLink = log.join() + ' ' + lp._lmBorderCX + '/' + lp._lmBorderKY + ' ' + lp.mapOffsetFixed;
    check('#137 gap 1 _lmConnResetLink: keep flushes with the carry and keeps the border centre and scale (the units\' anchor); otherwise the plain flush clears them',
        keepLink === 'close,carry:keep 50/1.01 false' && plainLink === 'close,flush null/null false', keepLink + ' | ' + plainLink);
    /* P1 alive on a reconnect to the same server beside kept units: its life ends there as on a lost socket
     * (play false, _lmMbMainLost: the focus off P1, its life input); another carry or P1 dead: nothing */
    interface LifeLm { play: boolean; _lmConnResetLink(seq: number, carry: string): void }
    const lifeRun = (c: string, alive: boolean): string => {
        const w: Record<string, unknown> = { legendmod: null, lmMbPlayers: null, _lmReplayQuiet: 0 };
        const o = Object.assign((new Function('window', 'lmSetLegendWorld', 'LM', 'return ({' + srcAst.members('LM/_lmConnResetLink') + '});') as
            (w: unknown, s: () => void, l: unknown) => Record<string, unknown>)(w, () => { }, {}), {
            play: alive, closeConnection() { log.push('close'); }, _lmFlushConnection(cc: string) { log.push('carry:' + cc); }, flushCellsData() { log.push('flush'); },
            _lmMbMainLost(this: LifeLm) { log.push('lost:' + this.play); return true; }
        }) as unknown as LifeLm;
        w.legendmod = o;
        log.length = 0; o._lmConnResetLink(7, c);
        return log.join() + ' ' + o.play;
    };
    const lifeKeep = lifeRun('keep', true), lifeDead = lifeRun('keep', false), lifeMove = lifeRun('move', true), lifePlain = lifeRun('', true);
    check('#137 gap 1 _lmConnResetLink: P1 alive on a same-URL reconnect beside kept units: its life ends (play false, then _lmMbMainLost); dead, move or no units: no lost life here',
        lifeKeep === 'close,carry:keep,lost:false false' && lifeDead === 'close,carry:keep false' && lifeMove === 'close,carry:move true' && lifePlain === 'close,flush true',
        [lifeKeep, lifeDead, lifeMove, lifePlain].join(' | '));
    /* _lmConnResetOrientation: kept units (carry 'keep') with Rotate Map on (vnr != 0) turn back through the
     * orientation owner (application._applyAbsoluteVnr(0), called while vnr is still the old one); otherwise
     * only the assignment */
    const oriRun = (c: string, vnr: number): string => {
        const calls: string[] = [];
        const lmo: Record<string, unknown> = { vnr };
        const w: Record<string, unknown> = { legendmod: lmo, application: { _applyAbsoluteVnr(v: number) { calls.push('abs:' + v + '@' + lmo.vnr); lmo.vnr = v; return true; } } };
        const o = (new Function('window', 'console', 'return ({' + srcAst.members('LM/_lmConnResetOrientation') + '});') as
            (w: unknown, c: unknown) => { _lmConnResetOrientation(c: string): void })(w, { error() { calls.push('err'); } });
        o._lmConnResetOrientation(c);
        return calls.join() + ' vnr ' + lmo.vnr;
    };
    const oriKeep = oriRun('keep', 2), oriKeep0 = oriRun('keep', 0), oriMove = oriRun('move', 3), oriPlain = oriRun('', 1);
    check('#137 gap 1 _lmConnResetOrientation: kept units with vnr 2 turn through application._applyAbsoluteVnr(0) (cells, pellets, held boxes); vnr 0, move or no units: the bare reset',
        oriKeep === 'abs:0@2 vnr 0' && oriKeep0 === ' vnr 0' && oriMove === ' vnr 0' && oriPlain === ' vnr 0', [oriKeep, oriKeep0, oriMove, oriPlain].join(' | '));
})();

/* the spawn burst (render/render-el-map.js drawSpawnEffect, the real code) on a Canvas2D context after the
 * wall clock went back during it: it starts again from then instead of painting negative radii, which a
 * real context's arc and createRadialGradient reject (IndexSizeError) on every frame until the clock catches
 * up; a paint that throws still restores the one save it made */
(function spawnBurstClockBack(): void {
    const ast = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-el-map.js'), 'utf8').replace(/\r\n/g, '\n'), 'render-el-map.js');
    let clock = 100000;
    const R = (new Function('window', 'Date', 'return ({' + ast.symbol('startSpawnBurst') + ',\n' + ast.symbol('drawSpawnEffect') + '});') as
        (w: unknown, d: unknown) => { _spawnEffect: Record<string, unknown>; startSpawnBurst(x: number, y: number, c?: string): void; drawSpawnEffect(ctx: unknown): void })(
        {}, { now: () => clock });
    R._spawnEffect = { active: false, startTime: 0, x: 0, y: 0, color: '#00ccff', duration: 1400, numRays: 16 };
    let depth = 0, bad = 0, throwAll = false;
    const neg = (r: number): void => { if (throwAll || r < 0) { bad++; throw new RangeError('IndexSizeError'); } };
    const ctx = {
        strokeStyle: '', fillStyle: '' as unknown, lineWidth: 1, globalAlpha: 1,
        save() { depth++; }, restore() { depth--; }, beginPath() { }, moveTo() { }, lineTo() { }, stroke() { }, fill() { },
        arc(_x: number, _y: number, r: number) { neg(r); },
        createRadialGradient(_a: number, _b: number, r0: number, _c: number, _d: number, r1: number) { neg(r0); neg(r1); return { addColorStop() { } }; }
    };
    R.startSpawnBurst(10, 20, '#ff0000');
    clock -= 60000; /* the clock set back a minute right after the start */
    let threw = 0;
    for (let i = 0; i < 3; i++) { try { R.drawSpawnEffect(ctx); } catch { threw++; } clock += 16; }
    const fx = R._spawnEffect;
    const rebased = fx.active === true && fx.startTime === 100000 - 60000;
    clock += 1400; try { R.drawSpawnEffect(ctx); } catch { threw++; }
    const ended = fx.active === false;
    R.startSpawnBurst(10, 20); throwAll = true; let leaked = false;
    try { R.drawSpawnEffect(ctx); } catch { leaked = depth !== 0; }
    check('drawSpawnEffect: a clock set back during the spawn burst restarts it from then (no negative radius, no throw, ended 1.4 s later); a throwing paint restores its save',
        threw === 0 && bad === 1 && rebased && ended && depth === 0 && !leaked, JSON.stringify({ threw, bad, rebased, ended, depth, leaked }));
})();

/* #169: unified spawn controller policy (master spawnWaveEffect, reduced-motion, Practice/Replay,
 * EL death-screen cleanup with visuals off, Dying Light non-colour styling without override or cancel,
 * bounded 48-item capacity, Canvas2D & PixiJS stand-in painting, and render-frame over-cell gate) */
(function spawnControllerPolicyAndTheme(): void {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    let clock = 50000;
    let prefReduced = false;
    const ms: Record<string, unknown> = { spawnWaveEffect: true, reducedMotion: true, dyingLight: true };
    const lm: Record<string, unknown> = { isLegendWorld: false, serverType: 'agario', gameMode: ':ffa', play: true, _connectSeq: 1, _lmLife: 1, playerCells: [], playerColor: null };
    let dlEnabled = false, dlSpawnFx = true;
    const gCtx: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } },
        Math, Number, Object, Array, Map, Set, String, Boolean, isFinite,
        Date: { now: () => clock },
        performance: { now: () => clock },
        matchMedia: () => ({ matches: prefReduced }),
        defaultmapsettings: ms,
        _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
        LMDyingLight: {
            isEnabled: () => dlEnabled,
            effect: (k: string) => k === 'spawn' ? dlSpawnFx : true,
            spawnStyle: () => (dlEnabled && dlSpawnFx && !prefReduced && !ms.reducedMotion) ? { numRays: 16, glow: true } : null
        },
        legendmod: lm,
        LM: lm,
        drawRender: {},
        LMPractice: { on: false },
        _lmEvReplayOn: false,
        _lmReplayQuiet: false,
        _elDeathVisual: { active: true }
    };
    gCtx.window = gCtx;
    vm.createContext(gCtx);
    vm.runInContext(rd('LMexpress/engine/core/render/render-el-map.js'), gCtx);

    const dr = gCtx.drawRender as {
        _spawnEffects: {
            spawn(p: { slot: number; source: number; slotEpoch: number; socketGeneration: number; life: number; x: number; y: number; color: string }, enabled: boolean, now?: number): boolean;
            hasActive(now?: number): boolean;
            getEffects(): Array<{ x: number; y: number; color: string }>;
            reset(): void;
        };
        _lmSpawnFxEnabled(p?: boolean): boolean;
        triggerSpawnEffect(x: number, y: number, c?: string, o?: unknown): void;
        drawSpawnEffect(ctx: unknown): void;
        _lmPixiFeature?: (c: unknown, paint: (t: unknown) => void) => boolean;
    };

    /* 1. Dying Light enabled must NOT override player cell colour and must NOT cancel when toggled off */
    dlEnabled = true;
    ms.reducedMotion = false;
    dr.triggerSpawnEffect(120, -240, '#22dd88', { slot: 1, source: 0, slotEpoch: 0, socketGeneration: 1, life: 1 });
    dr.triggerSpawnEffect(340, 560, '#ff44aa', { slot: 2, source: 2, slotEpoch: 1, socketGeneration: 1, life: 1 });
    dlEnabled = false;
    dlSpawnFx = false;
    const keepColors = dr._spawnEffects.getEffects().map((e) => e.color).join(',');
    const themeNoOverrideOrCancel = keepColors === '#22dd88,#ff44aa';

    /* 2. Canvas2D & PixiJS stand-in paint ALL concurrent bursts at exact world coordinates, balanced save/restore */
    const painted: Array<{ color: string; x: number; y: number }> = [];
    let depth = 0, curColor = '';
    const ctx2d = {
        strokeStyle: '', fillStyle: '' as unknown, lineWidth: 1, globalAlpha: 1,
        save() { depth++; }, restore() { depth--; }, beginPath() { }, moveTo() { }, lineTo() { }, fill() { },
        stroke() { curColor = this.strokeStyle; },
        arc(x: number, y: number, _r: number) { if (x === 120 || x === 340) painted.push({ color: this.strokeStyle || curColor, x, y }); },
        createRadialGradient() { return { addColorStop() { } }; }
    };
    clock += 100;
    let pixiStandInUsed = 0;
    dr._lmPixiFeature = (c, paint) => { pixiStandInUsed++; paint(c); return true; };
    dr.drawSpawnEffect(ctx2d);
    delete dr._lmPixiFeature;
    const paintedOk = depth === 0 && pixiStandInUsed === 2 &&
        painted.some((p) => p.x === 120 && p.y === -240 && p.color === '#22dd88') &&
        painted.some((p) => p.x === 340 && p.y === 560 && p.color === '#ff44aa');

    /* 3. spawnWaveEffect=false suppresses burst even with Dying Light on, but still cleans EL death visual */
    dr._spawnEffects.reset();
    dlEnabled = true; dlSpawnFx = true;
    ms.spawnWaveEffect = false;
    lm.serverType = 'expandingland';
    gCtx._elDeathVisual = { active: true };
    dr.triggerSpawnEffect(50, 60, '#00ccff', { slot: 1, source: 0, slotEpoch: 0, socketGeneration: 1, life: 2 });
    const elCleaned = gCtx._elDeathVisual === null && dr._spawnEffects.getEffects().length === 0;

    /* 4. Reduced motion, Practice, and Replay suppress at the single entrypoint */
    ms.spawnWaveEffect = true;
    prefReduced = true;
    const rmBlocked = !dr._lmSpawnFxEnabled(false);
    prefReduced = false;
    (gCtx.LMPractice as { on: boolean }).on = true;
    const pracBlocked = !dr._lmSpawnFxEnabled(false);
    (gCtx.LMPractice as { on: boolean }).on = false;
    gCtx._lmEvReplayOn = true;
    const repBlocked = !dr._lmSpawnFxEnabled(false);
    gCtx._lmEvReplayOn = false;

    /* 5. Bounded capacity (48) on rapid respawns */
    dr._spawnEffects.reset();
    let accepted = 0;
    for (let i = 1; i <= 60; i++) {
        if (dr._spawnEffects.spawn({ slot: ((i - 1) % 6) + 1, source: (i - 1) % 6, slotEpoch: 1, socketGeneration: 1, life: i, x: i, y: -i, color: '#00ccff' }, true, clock)) accepted++;
    }
    const boundedOk = accepted === 48 && dr._spawnEffects.getEffects().length === 48;

    /* 6. Dying Light JS has zero competing spawnBurst / startSpawnBurst calls */
    const dlSrc = rd('LMexpress/utils/dyinglight.js');
    const dlNoOverride = !dlSrc.includes('startSpawnBurst') && !dlSrc.includes('SPAWN_COLOUR');

    /* 7. _lmFrameOverCells draws when _spawnEffects.hasActive() and stops when expired */
    const frameAst = sourceAst.symbols(rd('LMexpress/engine/core/render/render-frame.js'), 'render-frame.js');
    let drawCalls = 0;
    const F = (new Function('window', 'LM', 'Date', 'performance', '_deathParticles', '_getParticleBlob', 'return ({' + frameAst.symbol('_lmFrameOverCells') + '});') as
        (...a: unknown[]) => Record<string, unknown> & { _lmFrameOverCells(c: unknown, p: unknown): void })(
        {}, {}, { now: () => clock }, { now: () => 0 }, [], (c: string) => c);
    Object.assign(F, {
        drawPostCellOverlays() { }, drawMiscRings() { }, drawRings() { }, drawRMB() { },
        _spawnEffects: dr._spawnEffects, _spawnEffect: { active: false },
        drawSpawnEffect() { drawCalls++; }
    });
    F._lmFrameOverCells(ctx2d, null);
    clock += 1500;
    F._lmFrameOverCells(ctx2d, null);
    const frameGateOk = drawCalls === 1 && !dr._spawnEffects.hasActive(clock);

    check('#169 spawn controller policy & integration: Dying Light no colour/trigger override, Canvas2D & PixiJS multi-burst, spawnWaveEffect=false EL cleanup, reducedMotion/Practice/Replay gates, 48-item cap, render-frame gate',
        themeNoOverrideOrCancel && paintedOk && elCleaned && rmBlocked && pracBlocked && repBlocked && boundedOk && dlNoOverride && frameGateOk,
        JSON.stringify({ themeNoOverrideOrCancel, paintedOk, elCleaned, rmBlocked, pracBlocked, repBlocked, boundedOk, dlNoOverride, frameGateOk }));
})();

/* the death particles over the cells (render/render-frame.js _lmFrameOverCells, the real code): a particle
 * born after now (the wall clock set back since its burst) ends like an expired one instead of staying on
 * screen until the clock catches up; a live one is drawn */
(function deathParticlesClockBack(): void {
    const ast = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-frame.js'), 'utf8').replace(/\r\n/g, '\n'), 'render-frame.js');
    const clock = 500000;
    const parts: Record<string, unknown>[] = [
        { x: 0, y: 0, vx: 0, vy: 0, r: 5, color: '#ff0000', born: clock + 60000, duration: 1000 },
        { x: 0, y: 0, vx: 0, vy: 0, r: 5, color: '#00ff00', born: clock - 100, duration: 1000 },
        { x: 0, y: 0, vx: 0, vy: 0, r: 5, color: '#0000ff', born: clock - 5000, duration: 1000 }
    ];
    const drawn: string[] = [];
    const ctx = { globalAlpha: 1, save() { }, restore() { }, drawImage(b: unknown) { drawn.push(String(b)); } };
    const R = (new Function('window', 'LM', 'Date', 'performance', '_deathParticles', '_getParticleBlob', 'return ({' + ast.symbol('_lmFrameOverCells') + '});') as
        (...a: unknown[]) => Record<string, unknown> & { _lmFrameOverCells(c: unknown, p: unknown): void })(
        {}, {}, { now: () => clock }, { now: () => 0 }, parts, (c: string) => c);
    Object.assign(R, { drawPostCellOverlays() { }, drawMiscRings() { }, drawRings() { }, drawRMB() { }, _spawnEffect: { active: false } });
    let threw = '';
    try { R._lmFrameOverCells(ctx, null); } catch (e) { threw = String(e); }
    check('_lmFrameOverCells: a death particle born after now (clock set back) ends like an expired one; the live one is drawn',
        !threw && parts.length === 1 && parts[0].color === '#00ff00' && drawn.join() === '#00ff00', JSON.stringify({ threw, left: parts.map((p) => p.color), drawn }));
})();

/* the Expanding Land join entrance (render/render-frame-layers.js _lmFrameEntrance, the real code): a start
 * after now (the wall clock set back since the join) ends it, as the screen shake, instead of a spring of
 * negative time whose exp() grew without bound (the world layers scaled thousands of times, turned, opacity
 * far over 1, until the clock caught up); a running one keeps scale, turn and opacity within their ranges */
(function entranceClockBack(): void {
    const ast = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-frame-layers.js'), 'utf8').replace(/\r\n/g, '\n'), 'render-frame-layers.js');
    const clock = 900000;
    const run = (start: number): { on: boolean; active: boolean; s: number; r: number; a: number } => {
        const LM = { _elWorldEntrance: { active: true, startTime: start } };
        const R = (new Function('LM', 'Date', 'defaultmapsettings', 'return ({' + ast.symbol('_lmFrameEntrance') + '});') as
            (...a: unknown[]) => { _lmFrameEntrance(): boolean; _elEntranceScale: number; _elEntranceRotation: number; _elEntranceAlpha: number })(
            LM, { now: () => clock }, { reducedMotion: false });
        const on = R._lmFrameEntrance();
        return { on, active: LM._elWorldEntrance.active, s: R._elEntranceScale, r: R._elEntranceRotation, a: R._elEntranceAlpha };
    };
    const back = run(clock + 2000), mid = run(clock - 1000);
    check('_lmFrameEntrance: a join entrance started after now (clock set back) ends at once (scale 1, no turn, opacity 1); a running one stays in range',
        !back.on && !back.active && back.s === 1 && back.r === 0 && back.a === 1 &&
        mid.on && mid.active && mid.s > 0 && mid.s < 2 && Math.abs(mid.r) < 0.25 && mid.a >= 0 && mid.a <= 1, JSON.stringify({ back, mid }));
})();

/* the Expanding Land death cinematic (render/render-frame-layers.js _lmFrameTopOverlay, the real code): one
 * started after now (the wall clock set back since the death) ends, as an expired one, instead of keeping its
 * snapshot over the game at its first frame (and its particles drawn backwards) until the clock catches up;
 * a running one is drawn */
(function deathCinematicClockBack(): void {
    const ast = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-frame-layers.js'), 'utf8').replace(/\r\n/g, '\n'), 'render-frame-layers.js');
    const clock = 800000;
    const run = (start: number): { active: boolean; pieces: number; blobs: number } => {
        let pieces = 0, blobs = 0;
        const ctx = { globalAlpha: 1, setTransform() { }, clearRect() { }, save() { }, restore() { }, drawImage() { blobs++; } };
        const visual = { active: true, startTime: start, duration: 1000, targetX: 0, targetY: 0,
            pieces: [{ screenX: 10, screenY: 10, screenR: 20 }], particles: [{ x: 0, y: 0, vx: 1, vy: 1, r: 4, color: '#fff', duration: 900 }] };
        const R = (new Function('window', 'Date', '_elDeathVisual', '_drawExpandingLandDeathSnapshotCell', '_getParticleBlob', '_lmPieX', 'return ({' + ast.symbol('_lmFrameTopOverlay') + '});') as
            (...a: unknown[]) => Record<string, unknown> & { _lmFrameTopOverlay(p: boolean): void })(
            { innerWidth: 800, innerHeight: 600 }, { now: () => clock }, visual, () => { pieces++; }, () => 'blob', (x: number) => x);
        Object.assign(R, { canvasWidth: 800, canvasHeight: 600, _lmOverlayFxFrame: true, pieChart: null,
            overlayCanvas: { width: 800, height: 600, style: { display: 'none' }, getContext: () => ctx } });
        R._lmFrameTopOverlay(false);
        return { active: visual.active, pieces, blobs };
    };
    const back = run(clock + 60000), live = run(clock - 100);
    check('_lmFrameTopOverlay: a death cinematic started after now (clock set back) ends (nothing drawn); a running one is drawn',
        !back.active && back.pieces === 0 && back.blobs === 0 && live.active && live.pieces === 1 && live.blobs === 1, JSON.stringify({ back, live }));
})();

/* the waves (render/render-2d-map.js drawWaves, the real code, Canvas2D): one started after now (the wall
 * clock set back since) is dropped like an expired one (a team wave counted expired) instead of staying a
 * 1-unit ring until the clock catches up; a running one is drawn and kept */
(function wavesClockBack(): void {
    const ast = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-2d-map.js'), 'utf8').replace(/\r\n/g, '\n'), 'render-2d-map.js');
    const clock = 700000;
    const stats = { rendered: 0, expired: 0 };
    const waves: Record<string, unknown>[] = [
        { x: 1, y: 1, time: clock + 30000, color: '#ff0000', wavelength: 1000, _lmTeam: 1 },
        { x: 2, y: 2, time: clock - 100, color: '#00ff00', wavelength: 1000 }
    ];
    const arcs: number[] = [];
    const ctx = {
        globalAlpha: 1, strokeStyle: '' as unknown, lineWidth: 1,
        createRadialGradient() { return { addColorStop() { } }; }, beginPath() { }, closePath() { }, stroke() { },
        arc(x: number) { arcs.push(x); }
    };
    const R = (new Function('LM', 'window', 'Date', 'defaultSettings', 'return ({' + ast.symbol('drawWaves') + '});') as
        (...a: unknown[]) => Record<string, unknown> & { drawWaves(): void })(
        { Waves: waves }, { application: { _lmWaveStats: stats } }, { now: () => clock }, { darkTheme: false });
    Object.assign(R, { ctx, pi2: Math.PI * 2, _elMapScratch: {}, deformWorldPoint(x: number, y: number) { return { x, y }; } });
    let threw = '';
    try { R.drawWaves(); } catch (e) { threw = String(e); }
    check('drawWaves: a wave started after now (clock set back) is dropped (a team wave counted expired); the running one is drawn and kept',
        !threw && waves.length === 1 && waves[0].color === '#00ff00' && arcs.join() === '2,2' && stats.expired === 1 && stats.rendered === 0,
        JSON.stringify({ threw, left: waves.map((w) => w.color), arcs, stats }));
})();

/* the Game Over match card (ui/match-results.js _lmRenderMatchCard, the real code): Share and the camera button
 * stay busy until its callback runs, so a canvas the browser refuses (getContext null, as on iOS once its canvas
 * memory is used up) or a draw that throws must still answer once with no card (null); a drawn card answers once
 * with its image, and toBlob throwing still answers null once */
(function matchCardFailure(): void {
    const mr = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'ui', 'match-results.js'), 'utf8').replace(/\r\n/g, '\n');
    const code = ['function _lmRenderMatchCard(callback) {', 'function _lmDrawMatchCard(callback) {', 'function _lmRoundRect(ctx, x, y, w, h, r) {']
        .map((h) => testHelpers.codeBlock(mr, h) || '').join('\n');
    const noop = (): void => { };
    const gradient = { addColorStop: noop };
    const goodCtx = new Proxy({} as Record<string | symbol, unknown>, {
        get: (t, k) => k in t ? t[k] : (k === 'createLinearGradient' ? () => gradient : noop),
        set: (t, k, v) => { t[k] = v; return true; }
    });
    type Card = (cb: (blob: unknown) => void) => void;
    const make = (canvas: Record<string, unknown>): Card => (new Function('document', 'window', 'console', 'lmT', 'u', 'mc', 'fmtMass', 'fmtTime',
        code + '\nreturn _lmRenderMatchCard;') as (...a: unknown[]) => Card)(
        { createElement: () => canvas }, { lmT: (k: string) => k }, { warn: noop }, (k: string) => k, { highestMass: 10 }, '#01d9cc', String, String);
    const run = (canvas: Record<string, unknown>): { threw: string, calls: unknown[] } => {
        const calls: unknown[] = [];
        let threw = '';
        try { make(canvas)(function (blob) { calls.push(blob); }); } catch (e) { threw = String(e); }
        return { threw, calls };
    };
    const refused = run({ getContext: () => null });
    const drawn = run({ getContext: () => goodCtx, toBlob: (f: (b: unknown) => void) => f('png') });
    const blobFails = run({ getContext: () => goodCtx, toBlob: () => { throw new Error('tainted'); } });
    check('_lmRenderMatchCard: a canvas the browser refuses answers once with no card (Share and the camera button come back); a drawn card answers once with its image; toBlob throwing answers null once',
        !refused.threw && refused.calls.length === 1 && refused.calls[0] === null && !drawn.threw && drawn.calls.join() === 'png' &&
        !blobFails.threw && blobFails.calls.length === 1 && blobFails.calls[0] === null, JSON.stringify({ refused, drawn, blobFails }));
})();

/* Report as fake (modules/ui/leaderboard-skins.js fakeSkinReport, the real script, with app-ppv7.js's real relay
 * senders): the report button is a click listener (no inline onclick) reaching Leader11; on a connected team relay
 * it sends opcode 20 with the reported nick and the fake icon, then our own nick and skin again (teammates kept us
 * under the reported nick), restores the profile and says so; with no relay, no relay ID, the practice arena or an
 * empty nick nothing is sent and a warning says why (it returned without a word before) */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
    const sent: Array<{ op: number; nick?: string; skin?: string }> = [];
    const toasts: string[] = [];
    const og: { play: boolean; playerColor: string | null } = { play: false, playerColor: '#ff0000' };
    const oc: Record<string, unknown> = { nick: 'Me', clanTag: 'T', skinURL: 'https://skin.example/me.png', color: '#00ff00' };
    const win: Record<string, unknown> = {};
    const codec = { write20: (_id: number, nick: string, skin: string) => ({ buffer: { op: 20, nick, skin } }) };
    const methods = ['isSocketOpen', 'sendBuffer', 'sendPlayerState', 'sendPlayerJoin', 'sendPlayerData', 'sendServerToken', 'sendServerJoin', 'sendPlayerUpdate']
        .map((n) => ppv7.symbol('application/' + n)).join(',\n');
    const app = Object.assign((new Function('window', 'ogario', 'ogarcopythelb', 'lmPpv7Codec', 'return ({' + methods + '});') as
        (w: unknown, o: unknown, c: unknown, l: unknown) => object)(win, og, oc, codec), {
        playerID: 7, serverToken: 'live-arena-1', tokenNeedToBtoa: false, lastSentServerToken: null,
        socket: { readyState: 1, OPEN: 1, send(b: unknown) { sent.push(b instanceof ArrayBuffer ? { op: new Uint8Array(b)[0]! } : b as { op: number }); } } as { readyState: number; OPEN: number; send(b: unknown): void } | null,
        createView: (n: number) => new DataView(new ArrayBuffer(n)),
        strToBuff: (op: number, s: string) => ({ buffer: { op, s } })
    }) as unknown as { playerID: number; socket: { readyState: number } | null };
    const inputs: Record<string, string> = { LeaderboardInput1: 'Fake ★', LeaderboardInput2: '' };
    interface Btn { html: string; id: string; click: ((e: { preventDefault(): void }) => void) | null; at?: string }
    const placed: Btn[] = [];
    const $ = (sel: string): unknown => {
        if (sel.charAt(0) === '<') {
            const b: Btn & { attr(k: string, v: string): unknown; on(ev: string, fn: Btn['click']): unknown } = {
                html: sel, id: '', click: null,
                attr(k: string, v: string) { if (k === 'id') b.id = v; return b; },
                on(ev: string, fn: Btn['click']) { if (ev === 'click') b.click = fn; return b; }
            };
            return b;
        }
        const id = sel.slice(1);
        /* an HTML string (the inline onclick buttons of before) is kept as such: no listener */
        const put = (b: Btn | string): void => { placed.push(typeof b === 'string' ? { html: b, id: (/id="([^"]+)"/.exec(b) || ['', ''])[1]!, click: null, at: id } : Object.assign(b, { at: id })); };
        return { length: id in inputs ? 1 : 0, val: () => inputs[id], remove() { }, after: put, before: put };
    };
    const ctx: Record<string, unknown> = Object.assign(win, {
        console: { log() { }, warn() { }, error() { } }, $, ogarcopythelb: oc, ogario: og, application: app,
        lmT: (k: string, a?: string[]) => k + (a ? ':' + a.join(',') : ''),
        LM: { ui: { toast: (kind: string, t: string) => { toasts.push(kind + ' ' + t); } } }
    });
    ctx.window = ctx;
    ctx.lmWinGet = (n: string): unknown => ctx[n];
    ctx.lmWinSet = (n: string, v: unknown): void => { ctx[n] = v; };
    vm.createContext(ctx);
    vm.runInContext(rd('LMexpress/modules/ui/leaderboard-skins.js'), ctx);
    const report = (ctx.LM as { ui: { fakeSkinReport(n: unknown): unknown; skinBtnsPut(): void } }).ui;
    report.skinBtnsPut();
    const btn = placed.find((b) => b.id === 'LeaderboardIconFake1');
    const noInline = placed.length === 2 && placed.every((b) => !/onclick/i.test(b.html) && typeof b.click === 'function');
    let prevented = false;
    if (btn && btn.click) btn.click({ preventDefault() { prevented = true; } });
    const ops20 = sent.filter((p) => p.op === 20);
    const first = ops20[0], last = ops20[ops20.length - 1];
    const sentOk = ops20.length === 2 && !!first && first.nick === 'Fake ★' && /iconfake1\.png$/.test(String(first.skin)) &&
        !!last && last.nick === 'Me' && last.skin === 'https://skin.example/me.png';
    const restored = oc.nick === 'Me' && oc.skinURL === 'https://skin.example/me.png' && og.play === false && og.playerColor === '#ff0000' &&
        oc.nickBefore === null && oc.skinURLBefore === null;
    const toldOk = toasts.length === 1 && toasts[0] === 'success lmx.ex.fakeReportSent:Fake ★';
    /* nothing sent, a warning why */
    const quiet = (fn: () => unknown, want: string, key: string): boolean => {
        sent.length = 0; toasts.length = 0;
        let r: unknown;
        try { r = fn(); } catch (e) { return false; }
        return r === want && sent.length === 0 && toasts.length === 1 && toasts[0]!.indexOf('warning ' + key) === 0;
    };
    const empty = quiet(() => report.fakeSkinReport('  '), 'empty', 'lmx.ex.fakeReportEmpty') &&
        quiet(() => { placed.find((x) => x.id === 'LeaderboardIconFake2')!.click!({ preventDefault() { } }); return 'empty'; }, 'empty', 'lmx.ex.fakeReportEmpty');
    app.socket!.readyState = 3;
    const offline = quiet(() => report.fakeSkinReport('Fake'), 'offline', 'lmx.ex.fakeReportOffline');
    app.socket!.readyState = 1; app.playerID = 0;
    const noId = quiet(() => report.fakeSkinReport('Fake'), 'offline', 'lmx.ex.fakeReportOffline');
    app.playerID = 7; win.LMPractice = { on: true };
    const practice = quiet(() => report.fakeSkinReport('Fake'), 'practice', 'lmx.ex.fakeReportPractice');
    check('Report as fake: the report button is a click listener reaching Leader11 (no inline onclick); on the team relay it sends the reported nick with the fake icon, then our own nick and skin again, restores the profile and shows "reported"; an empty nick, no relay, no relay ID or the practice arena send nothing and warn why',
        noInline && prevented && sentOk && restored && toldOk && empty && offline && noId && practice,
        JSON.stringify({ noInline, prevented, sentOk, ops20, restored, toldOk, toasts, empty, offline, noId, practice }));
})();

/* #141 item 12: teammates see our multibox players (app-ppv7.js sendPlayerPosition, _lmTeamUnitsOut,
 * readMessage, updateTeamPlayerPosition, _lmTeamUnitsIn and _lmTeamUnitsTick, the real code; the real
 * minimapCell of ui/gui-context-chat.js). Sender: behind the opcode 30 of the player you control, a second
 * opcode 30 with the same 17 bytes and LM's block of the other living players (P1 while a unit is
 * controlled), once per position send, at most 5 and 240 bytes, none in Practice or a replay; a dead or
 * closed one leaves the block, one empty block follows the last, then nothing. Receiver: the block's
 * players are shown (team list rows, minimap entries keyed by owner and slot) and dropped when missing
 * from the owner's block, after 3 s without one, when the owner leaves or in our Practice; a cut block,
 * another version or too many records change nothing. Old clients: the opcode 30 handler as shipped
 * before (frozen here), the compatibility userscript's (libLM.user.js, the real code) and the relay
 * wrapper (standby-server.js packetForSocket, the real code) treat the second packet as the same
 * position again. */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    interface Cell { id: number | string; nick: string; x: number; y: number; mass: number; alive: boolean; updateTime: number | null; color: string | null; customColor: string; lbgpi: number; _lmTeamOwner?: number | string; _lmTeamSlot?: number; setColor(c: unknown, cc: unknown): void; setPosition(x: number, y: number): void }
    interface Unit { player: boolean; active: boolean; slotId: number; playerCellIDs: number[]; playerX: number; playerY: number; playerMass: number; nick: string; transformReady(): boolean }
    interface TeamApp {
        playerID: number; socket: { readyState: number; OPEN: number; send(b: ArrayBuffer): void } | null; teamPlayers: Cell[]; top5: Array<{ id?: number | string; nick: string; x: number; y: number; mass: number }>;
        targeting: boolean; _lmTeamUnits?: Cell[]; _lmTeamUnitsSent?: boolean;
        sendPlayerPosition(): void; readMessage(v: DataView): void; _lmTeamUnitsTick(now: number): void; lmTeamWorldXY(x: number, y: number, out: number[]): number[];
    }
    let made: { sent: ArrayBuffer[]; app: TeamApp; LM: Record<string, unknown>; units: Unit[]; win: { legendmod: Record<string, unknown>; LMPractice: { on: boolean } | null }; ctl: { focus: number; session: string } } | null = null;
    /* set below before made (a load error returns before any use) */
    let MiniCell!: new (id: number | string, nick: string, skinID: string, skinURL: string) => Cell;
    try {
        const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
        const cellSrc = testHelpers.needBlock(rd('LMexpress/engine/core/ui/gui-context-chat.js'), 'function minimapCell(', 'gui-context-chat.js');
        MiniCell = (new Function('defaultSettings', 'defaultmapsettings', 'window', cellSrc + '\nreturn minimapCell;') as (d: unknown, m: unknown, w: unknown) => typeof MiniCell)({ miniMapTeammatesColor: '#ffffff' }, {}, {});
        const body = ['isSocketOpen', 'sendBuffer', 'createView', 'lmTeamScale', 'lmTeamWorldOut', 'lmTeamWorldXY', 'lmTeamWorldIn', 'sendPlayerPosition', '_lmTeamUnitsOut',
            'checkPlayerID', 'readMessage', 'updateTeamPlayerPosition', '_lmTeamUnitsIn', '_lmTeamUnitsTick'].map((n) => ppv7.symbol('application/' + n)).join(',\n');
        const build = (playerID: number) => {
            const sent: ArrayBuffer[] = [];
            const LM: Record<string, unknown> = { play: true, playerCells: [{}], playerCellsMulti: [{}], viewXTrue: 100, viewYTrue: -200, playerMass: 500, isLegendWorld: false, _lmBorderKX: 1.01, _lmBorderKY: 0.99 };
            const win = { legendmod: LM, LMPractice: null as { on: boolean } | null };
            const ogario = { play: true, mapOffsetX: 7000, mapOffsetY: 7000, playerMass: 500 };
            const unit = (slot: number, x: number, y: number, mass: number, nick: string): Unit => ({ player: true, active: true, slotId: slot, playerCellIDs: [1], playerX: x, playerY: y, playerMass: mass, nick, transformReady: () => true });
            const units = [unit(2, 1000, 1500, 300, 'Two'), unit(3, -2500, 400, 800, 'Three')];
            const ctl = { focus: 1, session: 'live' };
            const me = () => {
                const u = ctl.focus > 1 ? units.find((x) => x.slotId === ctl.focus) : null;
                return u ? { x: u.playerX, y: u.playerY, mass: u.playerMass } : { x: LM.viewXTrue as number, y: LM.viewYTrue as number, mass: LM.playerMass as number };
            };
            const app = Object.assign((new Function('window', 'LM', 'ogario', 'ogarcopythelb', 'lmMyPosition', 'lmSessionType', 'lmMbUnits', 'lmMbAlive', 'lmMbSlotOf', 'minimapCell', 'console',
                'return ({' + body + '});') as (...a: unknown[]) => object)(win, LM, ogario, { nick: 'Owner' }, me, () => ctl.session,
                (out: Unit[]) => { out.length = 0; for (const u of units) out.push(u); return out; },
                (u: Unit) => u.player === true && u.active === true, (u: Unit) => u.slotId, MiniCell, { log() { }, warn() { }, debug() { }, error() { } }), {
                playerID, teamPlayers: [] as Cell[], top5: [], targeting: false, targetID: 0,
                socket: { readyState: 1, OPEN: 1, send(b: ArrayBuffer) { sent.push(b); } }
            }) as unknown as TeamApp;
            return { sent, app, LM, units, win, ctl };
        };
        made = build(42);
    } catch (e) {
        check('#141 item 12 team units: the real sender and receiver load', false, e instanceof Error ? e.message : String(e));
    }
    if (!made) return;
    const { sent, app, units, win, ctl } = made;
    const u8 = (b: ArrayBuffer): number[] => Array.from(new Uint8Array(b));
    /* the block of a second packet: { slot, x, y, mass, nick } per player; null when there is none */
    const block = (b: ArrayBuffer): Array<{ slot: number; x: number; y: number; mass: number; nick: string }> | null => {
        const v = new DataView(b);
        if (v.byteLength < 20 || v.getUint8(17) !== 0x4C || v.getUint8(18) !== 1) return null;
        const out = [];
        let off = 20;
        for (let k = 0; k < v.getUint8(19); k++) {
            const len = v.getUint8(off + 13);
            let nick = '';
            for (let i = 0; i < len; i++) nick += String.fromCharCode(v.getUint16(off + 14 + i * 2, true));
            out.push({ slot: v.getUint8(off), x: v.getInt32(off + 1, true), y: v.getInt32(off + 5, true), mass: v.getUint32(off + 9, true), nick });
            off += 14 + len * 2;
        }
        return off === v.byteLength ? out : null;
    };
    const world = (x: number, y: number): number[] => app.lmTeamWorldXY(x, y, [0, 0]);
    const tick = (): ArrayBuffer[] => { sent.length = 0; app.sendPlayerPosition(); return sent.slice(); };
    /* sender */
    const p1 = tick();
    const b1 = p1.length === 2 ? block(p1[1]!) : null;
    const w2 = world(1000, 1500), w3 = world(-2500, 400), w1 = world(100, -200);
    const sameHead = p1.length === 2 && p1[0]!.byteLength === 17 && JSON.stringify(u8(p1[1]!).slice(0, 17)) === JSON.stringify(u8(p1[0]!));
    const p1Ok = sameHead && !!b1 && b1.length === 2 && b1[0]!.slot === 2 && b1[0]!.x === w2[0] && b1[0]!.y === w2[1] && b1[0]!.mass === 300 && b1[0]!.nick === 'Two' &&
        b1[1]!.slot === 3 && b1[1]!.x === w3[0] && b1[1]!.y === w3[1] && b1[1]!.nick === 'Three';
    ctl.focus = 2;
    const p2 = tick(), b2 = p2.length === 2 ? block(p2[1]!) : null;
    const v2 = p2.length ? new DataView(p2[0]!) : null;
    const focusOk = !!v2 && v2.getInt32(5, true) === w2[0] && !!b2 && b2.map((r) => r.slot).join() === '1,3' && b2[0]!.nick === 'Owner' && b2[0]!.x === w1[0] && b2[0]!.y === w1[1];
    ctl.focus = 1;
    units[1]!.active = false;
    const p3 = tick(), b3 = p3.length === 2 ? block(p3[1]!) : null;
    const deadOk = !!b3 && b3.map((r) => r.slot).join() === '2';
    units.length = 0;
    const p4 = tick(), b4 = p4.length === 2 ? block(p4[1]!) : null;
    const p5 = tick();
    const lastOk = !!b4 && b4.length === 0 && p5.length === 1 && p5[0]!.byteLength === 17;
    /* bounded: P1 and five units with long nicks while a unit is controlled: at most 5 records, nicks cut to 15, 240 bytes */
    for (let s = 2; s <= 6; s++) units.push({ player: true, active: true, slotId: s, playerCellIDs: [1], playerX: s * 300, playerY: s * 200, playerMass: 100 * s, nick: 'N'.repeat(20) + s, transformReady: () => true });
    const p6 = tick(), b6 = p6.length === 2 ? block(p6[1]!) : null;
    ctl.focus = 2;
    const p6b = tick(), b6b = p6b.length === 2 ? block(p6b[1]!) : null;
    const boundOk = !!b6 && b6.length === 5 && b6.every((r) => r.nick.length <= 15) && p6[1]!.byteLength <= 240 && !!b6b && b6b.length === 5 && b6b[0]!.slot === 1 && !b6b.some((r) => r.slot === 2);
    ctl.focus = 1;
    /* Practice: nothing at all; a replay: no players (one empty block after some, then none) */
    win.LMPractice = { on: true };
    const pr = tick();
    win.LMPractice = null;
    ctl.session = 'replay';
    const rp1 = tick(), rp2 = tick();
    ctl.session = 'live';
    const quietOk = pr.length === 0 && rp1.length === 2 && (block(rp1[1]!) || [1]).length === 0 && rp2.length === 1;
    check('#141 item 12 sender: behind the controlled player\'s opcode 30 a second one with the same 17 bytes and LM\'s block of the other living players (P1 while P2 is controlled), at the position cadence; a dead or closed one leaves it, one empty block follows the last, then nothing; at most 5 players, nicks of 15, 240 bytes; nothing in Practice or a replay',
        p1Ok && focusOk && deadOk && lastOk && boundOk && quietOk, JSON.stringify({ p1Ok, sameHead, b1, focusOk, b2, deadOk, b3, lastOk, b4, p5: p5.length, boundOk, quietOk, rp1: rp1.length, rp2: rp2.length }));

    /* receiver: the packets of a sender with P1 controlled and P2, P3 alive */
    units.length = 0;
    units.push({ player: true, active: true, slotId: 2, playerCellIDs: [1], playerX: 1000, playerY: 1500, playerMass: 300, nick: 'Two', transformReady: () => true },
        { player: true, active: true, slotId: 3, playerCellIDs: [1], playerX: -2500, playerY: 400, playerMass: 800, nick: '', transformReady: () => true });
    app._lmTeamUnitsSent = false;
    const pkts = tick();
    units.pop();
    const pktsOne = tick();
    units.length = 0;
    const pktsNone = tick();
    /* a second client: the receiver (a fresh app of the same real methods) */
    const other = (() => {
        const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
        const body = ['createView', 'lmTeamScale', 'lmTeamWorldIn', 'checkPlayerID', 'readMessage', 'updateTeamPlayerPosition', '_lmTeamUnitsIn', '_lmTeamUnitsTick'].map((n) => ppv7.symbol('application/' + n)).join(',\n');
        const RLM = { isLegendWorld: false, _lmBorderKX: 1.01, _lmBorderKY: 0.99 };
        const rctl = { session: 'live' };
        const r = Object.assign((new Function('window', 'LM', 'lmSessionType', 'minimapCell', 'console', 'return ({' + body + '});') as (...a: unknown[]) => object)(
            { legendmod: RLM }, RLM, () => rctl.session, MiniCell, { log() { }, warn() { }, debug() { }, error() { } }), { teamPlayers: [] as Cell[], top5: [], targeting: false, targetID: 0 }) as unknown as TeamApp;
        const owner = new MiniCell(42, 'Owner', 'Owner', '');
        owner.setColor('#ff8800', '#ff8800');
        r.teamPlayers.push(owner);
        return { r, owner, rctl };
    })();
    const R = other.r, owner = other.owner;
    const feed = (list: ArrayBuffer[]): void => { for (const b of list) R.readMessage(new DataView(b)); };
    const units2 = (): Cell[] => (R._lmTeamUnits || []).slice();
    feed(pkts);
    const shown = units2();
    const s2 = shown.find((c) => c.id === '42:2'), s3 = shown.find((c) => c.id === '42:3');
    const shownOk = shown.length === 2 && !!s2 && !!s3 && s2.nick === 'Two' && s3.nick === 'Owner' && s2.alive && s2.color === '#ff8800' &&
        Math.abs(s2.x - w2[0]! / 1.01) < 1e-9 && Math.abs(s2.y - w2[1]! / 0.99) < 1e-9 && s2.mass === 300 && R.teamPlayers.length === 1 && owner.mass === 500;
    R.top5 = [];
    R._lmTeamUnitsTick(Date.now());
    const rowsOk = R.top5.map((r) => r.id).sort().join() === '42:2,42:3' && R.top5.every((r) => r.nick && r.mass > 0);
    feed(pktsOne);
    const oneOk = units2().map((c) => c.id).join() === '42:2';
    feed(pktsNone);
    const noneOk = units2().length === 0;
    feed(pkts);
    R.top5 = [];
    R._lmTeamUnitsTick(Date.now() + 3000);
    const expireOk = units2().length === 0 && R.top5.length === 0;
    feed(pkts);
    R.teamPlayers.length = 0;
    R._lmTeamUnitsTick(Date.now());
    const ownerGoneOk = units2().length === 0;
    R.teamPlayers.push(owner);
    other.rctl.session = 'practice';
    feed(pkts);
    const practiceIgnored = units2().length === 0;
    other.rctl.session = 'live';
    feed(pkts);
    other.rctl.session = 'replay';
    R._lmTeamUnitsTick(Date.now());
    const replayDropped = units2().length === 0;
    other.rctl.session = 'live';
    /* malformed: cut, another version, too many records: nothing changes (the position itself still counts) */
    feed(pktsOne);
    const before = JSON.stringify(units2().map((c) => [c.id, c.x, c.mass]));
    const full = pkts[1]!;
    const cut = full.slice(0, full.byteLength - 1);
    const v2b = full.slice(0); new DataView(v2b).setUint8(18, 2);
    const many = full.slice(0); new DataView(many).setUint8(19, 6);
    let threw = false;
    try { feed([cut, v2b, many]); } catch (e) { threw = true; }
    const badOk = !threw && JSON.stringify(units2().map((c) => [c.id, c.x, c.mass])) === before;
    check('#141 item 12 receiver: the block\'s players are shown in the owner\'s colour (minimap entries "owner:slot", own team list rows), a missing one goes at once, all after 3 s without a block, when the owner leaves, in our Practice or a replay; a cut block, another version or 6 records change nothing',
        shownOk && rowsOk && oneOk && noneOk && expireOk && ownerGoneOk && practiceIgnored && replayDropped && badOk,
        JSON.stringify({ shownOk, shown: shown.map((c) => [c.id, c.nick, c.x, c.y, c.mass, c.color]), rowsOk, oneOk, noneOk, expireOk, ownerGoneOk, practiceIgnored, replayDropped, badOk, threw }));

    /* old clients: the second packet is the same position again */
    interface OldMate { id: number; x: number; y: number; mass: number; alive: boolean; n: number }
    /* the opcode 30 handler as shipped before #141 item 12 (readMessage case 30 and updateTeamPlayerPosition) */
    const oldRecv = (mates: OldMate[], v: DataView): void => {
        if (v.getUint8(0) !== 30) return;
        if (v.byteLength < 17) return;
        const id = v.getUint32(1, true), tm = mates.find((m) => m.id === id);
        if (!tm) return;
        const x = v.getInt32(5, true), y = v.getInt32(9, true), m = v.getUint32(13, true);
        if (m > 249999) return;
        tm.x = x; tm.y = y; tm.mass = m; tm.alive = true; tm.n++;
    };
    const plain: OldMate[] = [{ id: 42, x: 0, y: 0, mass: 0, alive: false, n: 0 }];
    const both: OldMate[] = [{ id: 42, x: 0, y: 0, mass: 0, alive: false, n: 0 }];
    let oldThrew = false;
    try {
        oldRecv(plain, new DataView(pkts[0]!));
        for (const b of pkts) oldRecv(both, new DataView(b));
    } catch (e) { oldThrew = true; }
    const oldOk = !oldThrew && both.length === 1 && both[0]!.x === plain[0]!.x && both[0]!.y === plain[0]!.y && both[0]!.mass === plain[0]!.mass && both[0]!.alive && both[0]!.n === 2;
    /* the compatibility userscript's handler (libLM.user.js, the real code) */
    let libOk = false, libInfo: unknown = null;
    try {
        const src = rd('LMexpress/addons/compatibility/libLM.user.js');
        const fn = testHelpers.needBlock(src, 'prot.updateTeamPlayerPosition = function (rcvBuf) {', 'libLM.user.js');
        const prot: Record<string, unknown> = {};
        (new Function('prot', 'Date', fn + ';') as (p: unknown, d: unknown) => void)(prot, { now: () => 123456 });
        const mk = () => ({ teamPlayers: [{ id: 42, x: 0, y: 0, mass: 0, alive: false, updateTime: 0 }], checkPlayerID(this: { teamPlayers: Array<{ id: number }> }, id: number) { const i = this.teamPlayers.findIndex((p) => p.id === id); return i < 0 ? null : i; } });
        const a = mk(), b = mk();
        const upd = prot.updateTeamPlayerPosition as (this: unknown, v: DataView) => void;
        upd.call(a, new DataView(pkts[0]!));
        for (const x of pkts) upd.call(b, new DataView(x));
        libInfo = { a: a.teamPlayers, b: b.teamPlayers };
        libOk = JSON.stringify(a.teamPlayers) === JSON.stringify(b.teamPlayers) && b.teamPlayers.length === 1 && b.teamPlayers[0]!.alive === true && b.teamPlayers[0]!.updateTime === 123456;
    } catch (e) { libInfo = e instanceof Error ? e.message : String(e); }
    /* the relay wrapper: its socket's ID at byte 1, the block kept */
    let wrapOk = false, wrapInfo: unknown = null;
    try {
        const fn = testHelpers.needBlock(rd('LMexpress/standby-server.js'), 'function packetForSocket(', 'standby-server.js');
        const pfs = (new Function(fn + '\nreturn packetForSocket;') as () => (b: ArrayBuffer, s: { playerID: number }) => ArrayBuffer | null)();
        const out = pfs(pkts[1]!, { playerID: 77 });
        const src = u8(pkts[1]!), got = out ? u8(out) : [];
        wrapOk = !!out && got.length === src.length && new DataView(out).getUint32(1, true) === 77 && JSON.stringify(got.slice(5)) === JSON.stringify(src.slice(5));
        wrapInfo = { len: got.length, srcLen: src.length };
    } catch (e) { wrapInfo = e instanceof Error ? e.message : String(e); }
    check('#141 item 12 old clients: the opcode 30 handler shipped before, the compatibility userscript\'s (real) and the relay wrapper (real) read the second packet as the same position again, with no extra teammate and no error; the wrapper keeps the block',
        oldOk && libOk && wrapOk, JSON.stringify({ oldOk, both, plain, libOk, libInfo, wrapOk, wrapInfo }));
})();

/* #146 LM-TEAM-01..03, the teamboard: the real displayTop5 (both list styles) of app-hud.js, updateTeamPlayers of
 * app-ppv7.js and lmTeamSkinMap / lmTeamSkinFor / lmTop5TempTeammates of ui/team-panels.js.
 * 01: of two fresh ghosts with the teammate's nick the first of the list gave its sector (it followed the list's
 *     order): now neither, the teammate's own relay position; a single ghost of that nick still gives it.
 * 02: two teammates of one nick with different skins: the exact map kept the first one (by the mass order), now
 *     none (as the loose map); a skin they share stays.
 * 03: a temporary (socket 3) teammate 7 s after its last update was expired only by the teamboard with skins, and
 *     its row already copied into top5 stayed: now updateTeamPlayers drops it whatever the teamboard shows. */
(function teamboardIdentity(): void {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    interface Row { id: number; nick: string; x: number; y: number; mass: number; alive?: boolean; lbgpi: number; lastUpdatedTime?: number; color?: string; skinURL?: string; skin?: string; gameSkin?: string }
    interface HudApp { top5: Row[]; teamPlayers: Row[]; displayTop5(): void; updateTeamPlayers(): void }
    type SkinMap = { exact: Map<string, string>; loose: Map<string, string> };
    let made: { g: Record<string, unknown>; app: HudApp; rows: string[]; settings: Record<string, unknown>; ghosts: Array<{ nick: string; x: number; y: number }> } | null = null;
    try {
        const tp = rd('LMexpress/engine/core/ui/team-panels.js');
        const timeout = /var LM_TEMP_TEAMMATE_TIMEOUT = \d+;/.exec(tp);
        if (!timeout) throw new Error('team-panels.js: LM_TEMP_TEAMMATE_TIMEOUT not found');
        const tpCode = [timeout[0], testHelpers.codeBlock(tp, 'function lmTempTeammateExpired(') || ''].concat(['function lmLooseNick(', 'function lmTeamSkinMap(', 'function lmTeamSkinFor(', 'function lmTop5TempTeammates(']
            .map((h) => testHelpers.needBlock(tp, h, 'team-panels.js'))).join('\n');
        const rows: string[] = [];
        const settings: Record<string, unknown> = { top5skins: false, showTop5: true, teamboardlimit: 10, showTargeting: false };
        const ghosts: Array<{ nick: string; x: number; y: number }> = [];
        const LMc = { integrity: true, ghostCells: ghosts, mapOffsetX: 0, mapOffsetY: 0, gameMode: ':ffa', delstate: -1 };
        const g: Record<string, unknown> = {
            console, setTimeout: () => 0, clearTimeout() { }, legendmod: LMc, application: {}, ogario: { play: false }, defaultmapsettings: settings, predictedGhostCells: ghosts,
            externalScriptMassBar: [], LM_THEME_COLOR: /^#[0-9a-f]{3,8}$/i, lmThemeEffective: () => ({}), lmGhostListExpired: () => false
        };
        g.window = g;
        const ctx = vm.createContext(g);
        vm.runInContext(sourcePaths.readMergeDescriptors(), ctx);
        vm.runInContext(tpCode, ctx);
        vm.runInContext(rd('LMexpress/engine/core/app/app-hud.js'), ctx, { filename: 'app-hud.js' });
        vm.runInContext(rd('LMexpress/engine/core/app/app-skin-lookup.js'), ctx, { filename: 'app-skin-lookup.js' });
        vm.runInContext(rd('LMexpress/engine/core/app/app-party-state.js'), ctx, { filename: 'app-party-state.js' });
        g.LM = LMc; g._RE_CLAN_TAG = /\{[^}]*\}/g;
        const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
        vm.runInContext('application.updateTeamPlayers = ({' + ppv7.symbol('application/updateTeamPlayers') + '}).updateTeamPlayers;', ctx);
        const app = g.application as HudApp;
        Object.assign(app, {
            top5: [], teamPlayers: [], targetStatus: 0, targetID: 0, targeting: false,
            calculateMapSector: (x: number) => (x < 0 ? 'A1' : 'E5'),
            escapeHTML: (s: unknown) => String(s), shortMassFormat: (m: number) => String(m),
            _lmTop5Write(html: string) { rows.push(html); },
            _lmTeamboardSkinUrl: () => '', _lmTeamboardSkinSrc: () => '',
            sendPlayerPosition() { }, updatevnr() { }, isChatUserMuted: () => false, addChatUser() { }, _lmTeamUnitsTick() { }, setTargetStatus() { }, cancelTargeting() { }
        });
        made = { g, app, rows, settings, ghosts };
    } catch (e) {
        check('#146 LM-TEAM-01..03: the real teamboard scripts load', false, e instanceof Error ? e.message : String(e));
    }
    if (!made) return;
    const { g, app, rows, settings, ghosts } = made;
    const sectorOf = (): string => { const m = /\[(A1|E5)\]/.exec(rows[rows.length - 1] || ''); return m ? m[1]! : '-'; };
    const mate = (): Row => ({ id: 7, nick: 'X', x: 100, y: 0, mass: 500, lbgpi: 0 });
    const sectors: string[] = [];
    for (const skins of [false, true]) {
        settings.top5skins = skins;
        for (const list of [[-100, 100], [100, -100], [-100]]) {
            ghosts.length = 0;
            for (const x of list) ghosts.push({ nick: 'X', x, y: 0 });
            app.teamPlayers = []; app.top5 = [mate()];
            app.displayTop5();
            sectors.push(sectorOf());
        }
    }
    check('#146 LM-TEAM-01: two ghosts with the teammate\'s nick give no sector by the list\'s order (its own position, both orders, both list styles); a single one still gives it',
        sectors.join() === 'E5,E5,A1,E5,E5,A1', sectors.join());
    /* #146 RA-13-03: one predicted ghost sharing nick with TWO distinct teammates must not assign that single
     * physical ghost's sector to both teammate rows; both use their own relay coordinates instead */
    const twoMatesSectors: string[] = [];
    for (const skins of [false, true]) {
        settings.top5skins = skins;
        ghosts.length = 0;
        ghosts.push({ nick: 'X', x: -100, y: 0 }); // single ghost at A1
        app.teamPlayers = [];
        app.top5 = [
            { id: 7, nick: 'X', x: 100, y: 0, mass: 500, lbgpi: 0 },
            { id: 8, nick: 'X', x: 100, y: 0, mass: 400, lbgpi: 0 }
        ];
        app.displayTop5();
        const htmlOut = rows[rows.length - 1] || '';
        const matches = htmlOut.match(/\[(A1|E5)\]/g) || [];
        twoMatesSectors.push(matches.join(','));
    }
    check('#146 RA-13-03: one ghost cannot overwrite two distinct same-nick teammate sectors (both keep own E5)',
        twoMatesSectors.join(';') === '[E5],[E5];[E5],[E5]', twoMatesSectors.join(';'));

    const map = g.lmTeamSkinMap as (top5: Row[], check?: null, blank?: null) => SkinMap;
    const skinFor = g.lmTeamSkinFor as (team: SkinMap, nick: string, loose?: boolean) => string | null;
    const two = (a: string, b: string) => [{ ...mate(), skinURL: a }, { ...mate(), id: 8, skinURL: b }];
    const ab = map(two('https://s.example/a.png', 'https://s.example/b.png')), ba = map(two('https://s.example/b.png', 'https://s.example/a.png'));
    const shared = map(two('https://s.example/a.png', 'https://s.example/a.png'));
    const skinsGot = [skinFor(ab, 'X'), skinFor(ba, 'X'), skinFor(ab, 'X', true), skinFor(shared, 'X'), skinFor(shared, 'X', true)];
    check('#146 LM-TEAM-02: two teammates of one nick with different skins get neither (exact and loose, any order); a skin they share stays',
        skinsGot[0] === null && skinsGot[1] === null && skinsGot[2] === null && skinsGot[3] === 'https://s.example/a.png' && skinsGot[4] === 'https://s.example/a.png', JSON.stringify(skinsGot));

    /* RA-13-02: actual shared renderer lookup, not a second implementation. The relay's
     * name aliases cannot mask an independently resolved explicit game identity. */
    const skinA = 'https://s.example/game-a.png', skinB = 'https://s.example/game-b.png';
    const relaySkin = 'https://s.example/relay.png', ownSkin = 'https://s.example/own.png';
    const lookup = app as HudApp & {
        customSkinsMap: Record<string, string>; vanillaSkinKeys: Record<string, string>;
        customSkinsCache: Record<string, object>;
        customSkinKey(nick: string, color: string, id: string | null, nameOnly?: boolean, own?: boolean): string | null;
        flushPartyData(): void; flushSkinsMap(): void;
    };
    Object.assign(lookup, {
        customSkinsMap: { '%a': skinA, '%b': skinB, X: relaySkin, 'X#ff0000': relaySkin },
        vanillaSkinKeys: { '%a': skinA, '%b': skinB },
        customSkinsCache: { [skinA]: {}, [skinB]: {}, [relaySkin]: {}, [ownSkin]: {} },
        checkSkinURL: (u: string) => u, loadSkin() { }
    });
    settings.customSkins = true; settings.vanillaSkins = true;
    const row = { ...mate(), skin: relaySkin, gameSkin: '%a', color: '#ff0000' };
    const get = (id: string | null, color = '#ff0000', own = false): string | null => lookup.customSkinKey('X', color, id, !id, own);
    g._lmTeamSkins = map([{ ...row, gameSkin: '' }]);
    const generic = [get('%a'), get('%b'), get(null)];
    g._lmTeamSkins = map([row]);
    const matched = [get('%a'), get('%b'), get('%a', '#00ff00'), get(ownSkin, '#ff0000', true)];
    g._lmTeamSkins = map([{ ...row, skin: '', skinURL: relaySkin }]);
    const derivedOnly = get('%a');
    g._lmTeamSkins = map([row, { ...mate(), id: 8 }]);
    const ambiguous = get('%a');
    g._lmTeamSkins = map([row]);
    settings.customSkins = false;
    const vanillaOnly = get('%a');
    settings.customSkins = true;
    check('RA-13-02: explicit game IDs win over generic aliases; only matching unambiguous relay evidence may override; own URL and name-only behavior stay',
        generic.join() === [skinA, skinB, relaySkin].join() && matched.join() === [relaySkin, skinB, skinA, ownSkin].join() && ambiguous === skinA && derivedOnly === skinA && vanillaOnly === skinA,
        JSON.stringify({ generic, matched, ambiguous, derivedOnly, vanillaOnly }));
    lookup.top5 = [row]; g._lmTeamSkins = map(lookup.top5);
    const liveMap = lookup.customSkinsMap, liveCache = lookup.customSkinsCache;
    lookup.flushPartyData();
    const relayReset = !g._lmTeamSkins && lookup.top5.length === 0 && lookup.customSkinsMap === liveMap && lookup.customSkinsCache === liveCache && get('%a') === skinA;
    lookup.top5 = [row]; g._lmTeamSkins = map(lookup.top5);
    lookup.flushSkinsMap();
    check('RA-13-02: relay roster reset invalidates derived aliases without dropping game bindings or image cache; skin-map reset invalidates derived aliases',
        relayReset && !g._lmTeamSkins && lookup.top5.length === 0 && lookup.customSkinsCache === liveCache,
        JSON.stringify({ relayReset, derived: !!g._lmTeamSkins }));

    ghosts.length = 0;
    const expired: string[] = [];
    for (const skins of [false, true]) {
        settings.top5skins = skins;
        const temp: Row = { id: 1, nick: 'T', x: 100, y: 0, mass: 500, alive: true, lbgpi: -2, lastUpdatedTime: Date.now() - 7000, color: '#ffffff' };
        const fresh: Row = { id: 2, nick: 'F', x: 100, y: 0, mass: 300, alive: true, lbgpi: -2, lastUpdatedTime: Date.now() - 1000, color: '#ffffff' };
        app.teamPlayers = [temp, fresh];
        app.updateTeamPlayers();
        const html = rows[rows.length - 1] || '';
        expired.push(JSON.stringify({ alive: temp.alive, rows: app.top5.map((r) => r.id), shownT: html.indexOf('T') >= 0 && /\bT\b/.test(html.replace(/<[^>]*>/g, ' ')), freshAlive: fresh.alive }));
    }
    const exOk = expired.every((s) => { const v = JSON.parse(s) as { alive: boolean; rows: number[]; shownT: boolean; freshAlive: boolean }; return v.alive === false && v.rows.join() === '2' && !v.shownT && v.freshAlive === true; });
    check('#146 LM-TEAM-03: a temporary teammate 7 s after its last update leaves the team list and the teamboard in both list styles; a fresh one stays',
        exOk, expired.join(' '));
})();

/* #146 LM-CONCEPT-PARTY-01..03, the party of the game server's address (the real createServerToken of
 * app-server-session.js with its server codec, app-party-state.js setParty and the flushes):
 * 03: another party_id on the same arena kept the old party's roster, chat users, target and skins (only a
 *     server change reset them); 02: leaving the party on the same arena never sent the relay the empty party
 *     (its sent-data cache was not marked stale); 01: a draft typed in the party box became the party at the next
 *     relay update and flushed the skins, chat users and target. The world's cells and the game's life stay. */
(function partyOfAddress(): void {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    interface PApp {
        ws: string; serverToken: string; partyToken: string; teamPlayers: unknown[]; chatUsers: Record<string, string>; cells: Record<string, unknown>;
        customSkinsMap: Record<string, string>; lastSentPartyToken: string; _lmRelayStale?: Record<string, boolean> | null;
        createServerToken(): void; setParty(): void;
    }
    const box: Record<string, string> = { '#party-token': '', '#gamemode': ':party' };
    const events: string[] = [];
    let app: PApp | null = null;
    const ogario = { play: true, playerColor: '#ff0000' };
    try {
        const g: Record<string, unknown> = {
            console, $: (sel: string) => ({ length: 1, val: () => (box[sel] !== undefined ? box[sel] : '') }), application: {}, ogario,
            _lmElTeamsActive: () => false, lmSetGameMode: Object.assign(() => { }, { copy(v: string, _w: unknown, a: { gameMode: string }) { a.gameMode = v; } }),
            LMEvents: { _has: () => false }, _lmHostOnly: (w: string) => w, changeUrl: () => { }, RecordedArenasSpecifications: {}
        };
        g.window = g;
        const ctx = vm.createContext(g);
        vm.runInContext(sourcePaths.readMergeDescriptors(), ctx);
        const rg = rd('LMexpress/engine/core/boot/runtime-globals.js'), ss = rd('LMexpress/engine/core/app/app-server-session.js');
        const ra = rg.indexOf('const ranges'), rb = rg.indexOf('];', rg.indexOf('const awsRegions')) + 2;
        const ca = ss.indexOf('/* lm-server-codec:begin */'), cb = ss.indexOf('/* lm-server-codec:end */', ca);
        if (ra < 0 || ca < 0 || cb < ca) throw new Error('the server codec is not found');
        vm.runInContext(rg.slice(ra, rb) + '\n' + ss.slice(ca, cb) + '\nwindow.deriveServerIdentity = deriveServerIdentity;', ctx);
        vm.runInContext(rd('LMexpress/engine/core/app/app-party-state.js'), ctx, { filename: 'app-party-state.js' });
        vm.runInContext('application.createServerToken = ({' + sourceAst.symbols(ss, 'app-server-session.js').symbol('application/createServerToken') + '}).createServerToken;', ctx);
        app = g.application as PApp;
        Object.assign(app, {
            serverToken: '', partyToken: '', teamPlayers: [], chatUsers: {}, cells: {}, customSkinsMap: {},
            syncQuickPanels() { }, cancelTargeting() { events.push('cancelTargeting'); }
        });
    } catch (e) {
        check('#146 LM-CONCEPT-PARTY: the real createServerToken and setParty load', false, e instanceof Error ? e.message : String(e));
    }
    if (!app) return;
    const a = app;
    const join = (ws: string): void => {
        a.ws = ws; a.createServerToken();
        box['#party-token'] = a.partyToken;
    };
    const fill = (): void => {
        a.teamPlayers = [{ id: 1 }]; a.chatUsers = { 1: 'mate' }; a.customSkinsMap = { mate: 'https://s.example/m.png' }; a.cells = { 9: {} };
        a.lastSentPartyToken = a.partyToken; a._lmRelayStale = null; events.length = 0; ogario.play = true;
    };
    join('wss://live-arena-abc.agar.io/?party_id=ABCDEF');
    a.setParty();
    fill();
    join('wss://live-arena-abc.agar.io/?party_id=ZZZZZZ');
    const p03 = { token: a.serverToken + '/' + a.partyToken, roster: a.teamPlayers.length, chat: Object.keys(a.chatUsers).length, skins: Object.keys(a.customSkinsMap).length, cells: Object.keys(a.cells).length, play: ogario.play, events: events.join() };
    check('#146 LM-CONCEPT-PARTY-03: another party on the same arena resets the old party\'s roster, chat users, target and skins; cells and life stay',
        p03.token === 'abc/ZZZZZZ' && p03.roster === 0 && p03.chat === 0 && p03.skins === 0 && p03.cells === 1 && p03.play === true && p03.events === 'cancelTargeting', JSON.stringify(p03));
    fill();
    join('wss://live-arena-abc.agar.io/?party_id=ZZZZZZ');
    const same = a.teamPlayers.length === 1 && events.length === 0;
    join('wss://live-arena-abc.agar.io/');
    const left = { party: a.partyToken, stale: !!(a._lmRelayStale && a._lmRelayStale.lastSentPartyToken), sent: a.lastSentPartyToken, roster: a.teamPlayers.length };
    check('#146 LM-CONCEPT-PARTY-02: leaving the party on the same arena marks the relay\'s party stale (the empty party goes out once); a reconnect to the same party resets nothing',
        same && left.party === '' && left.stale && left.sent === '' && left.roster === 0, JSON.stringify({ same, left }));
    join('wss://live-arena-abc.agar.io/?party_id=ABCDEF');
    fill();
    box['#party-token'] = 'XY';
    a.setParty();
    const draft = { party: a.partyToken, roster: a.teamPlayers.length, skins: Object.keys(a.customSkinsMap).length, events: events.join() };
    box['#party-token'] = 'agar.io/#ABCDEF';
    a.setParty();
    check('#146 LM-CONCEPT-PARTY-01: a draft in the party box does not replace the party of the server\'s address nor flush its skins, chat users or target',
        draft.party === 'ABCDEF' && draft.roster === 1 && draft.skins === 1 && draft.events === '' && a.partyToken === 'ABCDEF' && events.length === 0, JSON.stringify(draft));
    /* RA-13-04: official server with known empty party (_lmWsParty === '') also ignores a draft; private host still accepts one */
    join('wss://live-arena-abc.agar.io/');
    fill();
    box['#party-token'] = 'DRAFT';
    a.setParty();
    const emptyOfficialKept = a.partyToken === '' && a.teamPlayers.length === 1 && Object.keys(a.customSkinsMap).length === 1 && events.length === 0;
    join('wss://private.example/');
    box['#party-token'] = 'PRIV99';
    a.setParty();
    const privateAccepted = a.partyToken === 'PRIV99';
    check('#146 RA-13-04: official known-empty party keeps empty party against draft; private server still accepts party draft',
        emptyOfficialKept && privateAccepted, JSON.stringify({ emptyOfficialKept, privateAccepted, party: a.partyToken }));
})();

/* Team relay packets from other players, crafted (app-ppv7.js readMessage and its readers, the real code with
 * protocols/ppv7.js and the real minimapCell): each check fails on the code before its fix. */
(function relayCrafted(): void {
    interface CrCell { id: number | string; nick: string; skinURL: string; x: number; y: number; mass: number; alive: boolean; color: string | null }
    interface CrApp { teamPlayers: CrCell[]; playerID: number; readMessage(v: DataView): void }
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    let make: () => { app: CrApp; skins: string[] };
    try {
        const ppv7 = sourceAst.symbols(rd('LMexpress/engine/core/app/app-ppv7.js'), 'app-ppv7.js');
        const cellSrc = testHelpers.needBlock(rd('LMexpress/engine/core/ui/gui-context-chat.js'), 'function minimapCell(', 'gui-context-chat.js');
        const body = ['readMessage', 'readPlayerRemove', '_lmTeamRoom', 'readPpv7', 'checkPlayerID', 'updateTeamPlayer', 'updateTeamPlayerPosition', 'lmTeamScale', 'lmTeamWorldIn',
            '_lmTeamUnitsIn'].map((n) => ppv7.symbol('application/' + n)).join(',\n');
        const g: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { }, debug() { } }, defaultSettings: { miniMapTeammatesColor: '#ffffff' }, defaultmapsettings: {},
            LM: { isLegendWorld: false }, lmSessionType: () => 'live'
        };
        g.window = g;
        const ctx = vm.createContext(g);
        vm.runInContext(rd('LMexpress/engine/core/protocols/ppv7.js'), ctx);
        vm.runInContext(cellSrc, ctx);
        const methods = vm.runInContext('({' + body + '})', ctx) as object;
        make = () => {
            const skins: string[] = [];
            const app = Object.assign(Object.create(methods) as object, {
                teamPlayers: [], playerID: 4242, gameMode: ':ffa', targeting: false, targetID: 0,
                _lmTeamSkinUrl: (u: string) => (/^https:\/\/[^/]+\.[^/]+/.test(String(u)) ? u : ''),
                cacheCustomSkin: (nick: string, _c: string, url: string) => { skins.push(nick + ' ' + url); }
            }) as unknown as CrApp;
            return { app, skins };
        };
    } catch (e) {
        check('relay crafted packets: the real readers load', false, e instanceof Error ? e.message : String(e));
        return;
    }
    const u16 = (s: string): number[] => { const o: number[] = []; for (let i = 0; i < s.length; i++) o.push(s.charCodeAt(i) & 255, s.charCodeAt(i) >> 8); return o; };
    const le = (v: number, n: number): number[] => { const o: number[] = []; for (let i = 0; i < n; i++) o.push((v >>> (8 * i)) & 255); return o; };
    const pkt = (b: number[]): DataView => new DataView(Uint8Array.from(b).buffer);
    const op20 = (id: number, nick: string, skin: string): DataView => pkt([20].concat(le(id, 4), u16(nick), [0, 0], u16(skin), [0, 0], u16('#abcdef'), [0, 0], u16('#123456'), [0, 0]));
    /* 1: a player info 20 with player id 0 (a sender before its relay id: packetForSocket writes 0) added one more
     * teammate per packet, which no position, update or remove 12 ever reached, until the cap refused real ones */
    {
        const { app, skins } = make();
        for (let i = 0; i < 300; i++) app.readMessage(op20(0, 'NoId', 'https://i.imgur.com/noid.png'));
        app.readMessage(op20(501, 'Mate', 'https://i.imgur.com/mate.png'));
        const ids = app.teamPlayers.map((p) => p.id);
        check('relay crafted 1: a player info 20 with player id 0 adds no teammate (300 of them added 250 unreachable entries and refused the next real teammate); its skin is still kept for its nick',
            ids.join() === '501' && skins.indexOf('NoId https://i.imgur.com/noid.png') >= 0, JSON.stringify({ count: ids.length, first: ids.slice(0, 3), last: ids[ids.length - 1], skins: skins.length }));
    }
    /* 2: the same in the compatibility userscript (libLM.user.js updateTeamPlayer and checkPlayerID, the real code):
     * there the cap of 256 shifted the oldest entry out, so the id 0 packets pushed a real teammate out */
    {
        let ids: unknown[] = [], info: unknown = null;
        try {
            const src = rd('LMexpress/addons/compatibility/libLM.user.js');
            const fns = testHelpers.needBlock(src, 'prot.updateTeamPlayer = function (rcvBuf) {', 'libLM.user.js') + ';\n' +
                testHelpers.needBlock(src, 'prot.checkPlayerID = function (teamPlayerID) {', 'libLM.user.js') + ';';
            const prot: Record<string, unknown> = {};
            (new Function('prot', 'my', fns) as (p: unknown, m: unknown) => void)(prot, { miniMapTeammatesColor: '#01d9cc' });
            const lib = Object.assign(Object.create(prot) as object, { teamPlayers: [] as CrCell[], gameMode: ':ffa', checkSkinURL: (u: string) => u, cacheCustomSkin() { } }) as unknown as { teamPlayers: CrCell[]; updateTeamPlayer(v: DataView): void };
            lib.updateTeamPlayer(op20(501, 'Mate', 'https://i.imgur.com/mate.png'));
            for (let i = 0; i < 300; i++) lib.updateTeamPlayer(op20(0, 'NoId', 'https://i.imgur.com/noid.png'));
            ids = lib.teamPlayers.map((p) => p.id);
        } catch (e) { info = e instanceof Error ? e.message : String(e); }
        check('relay crafted 2: in the compatibility userscript a player info 20 with player id 0 adds no teammate (300 of them filled its 256 entries and pushed the real teammate out)',
            ids.join() === '501', JSON.stringify({ info, count: ids.length, first: ids.slice(0, 3) }));
    }
})();

/* RELAY-GOLDEN: today's team relay on /ws, byte for byte (developers/tests/fixtures/relay-ws-golden.json).
 * The real scripts run on a fake window: standby-server.js (the relay wrapper: its socket, cache, keepalive
 * and retry), protocols/ppv7.js, app-core.js, app-party-state.js, app-chat-upload.js (sendChatMessage,
 * sendCommand, readChatMessage) and app-ppv7.js (connect, handshake, party data, room 9, positions with the
 * multibox block, quadrant, waves, readMessage), with the real minimapCell, createServerToken and its server
 * codec, _lmTeamSkinUrl and checkSkinURL. A fake native WebSocket records every frame each relay socket
 * sends (and the game socket's, for Expanding Land team chat); a fake clock runs the timers. One session:
 * connect, a server join while connecting, open (handshake 0/5, server 16/3/17/18, party data, room 9,
 * spawn; the application's onopen owns it, no cache replay), ID 0 and player info 20, positions 30 (P1-P3 block, empty block), chat 101 and
 * command 102, quadrant 41/42, wave and ping 45, the 25 s keepalive, server changes (agar.io party,
 * Expanding Land), received 16/20/30/45/42/100/12 with the teamboard rows, chat lines and minimap
 * teammates they leave, an inner socket drop (the wrapper's 5 s retry; a wave before and after the new ID)
 * and an application reconnect. Not
 * stubbed out: any wire byte. Stubbed: the page (jQuery boxes, toastr), the renderers (displayTop5,
 * displayChatMessage record what they get), updatevnr (map rotation) and the skin download (cacheCustomSkin
 * records). The /ws relay must stay byte-identical with any opt-in relay setting off: a change here is
 * intended only with a new fixture (node developers/tests/reconnect.js --update-relay-golden), reviewed. */
(function relayGolden(): void {
    interface RgSock {
        url: string; readyState: number; OPEN: number; n: number;
        onopen?: (() => void) | null; onmessage?: ((ev: { data: ArrayBuffer }) => void) | null; onclose?: ((ev: { code: number }) => void) | null;
        send(d: unknown): void; close(): void;
    }
    interface RgCell {
        id: number | string; nick: string; skinURL: string; skinID: string; x: number; y: number; mass: number; alive: boolean;
        color: string | null; customColor: string; lbgpi: number; quadrant?: number | string; _lmGameSkin?: string;
    }
    interface RgUnit { player: boolean; active: boolean; slotId: number; playerCellIDs: number[]; playerX: number; playerY: number; playerMass: number; nick: string; transformReady(): boolean }
    interface RgApp {
        ws: string; teamPlayers: RgCell[]; top5: unknown[]; _lmTeamUnits?: RgCell[]; lastMessageSentTime: number; currentSector: string;
        connect(): void; reconnect(): void; createServerToken(): void; sendServerJoin(): void; sendServerData(): void; sendPartyData(): void;
        sendPlayerSpawn(): void; sendPlayerPosition(): void; sendChatMessage(type: number, msg: string): unknown; sendCommand(n: number): unknown;
        requestQuadrant(id: number): void; sendTeamWave(): void; sendTeamPing(type: number): void; updateTeamPlayers(): void;
    }
    interface RgWave { x: number; y: number; color: string; id: string }
    interface RgPing { x: number; y: number; type: number; label: string; color: string }
    interface RgStep { name: string; frames: string[] }
    interface RgGolden { about: string; steps: RgStep[]; state: Record<string, unknown> }
    const fixture = path.join(root, 'developers', 'tests', 'fixtures', 'relay-ws-golden.json');
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const started = Date.now();
    const run = (): RgGolden => {
        /* the fake clock and timers (setInterval keeps its period) */
        const clock = { t: 1767225600000 };
        interface RgTimer { id: number; fn: () => void; at: number; ms: number; rep: boolean }
        const timers: RgTimer[] = [];
        let tid = 0;
        const setT = (rep: boolean) => (fn: () => void, ms?: number): number => { const id = ++tid; timers.push({ id, fn, at: clock.t + (Number(ms) || 0), ms: Number(ms) || 0, rep }); return id; };
        const clr = (id: unknown): void => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); };
        const advance = (ms: number): void => {
            const end = clock.t + ms;
            for (;;) {
                let next: RgTimer | null = null;
                for (const x of timers) if (x.at <= end && (!next || x.at < next.at || (x.at === next.at && x.id < next.id))) next = x;
                if (!next) break;
                clock.t = next.at;
                if (next.rep) next.at += Math.max(1, next.ms); else clr(next.id);
                next.fn();
            }
            clock.t = end;
        };
        /* every frame as hex ('text:' for a text frame: the wrapper's keepalive) */
        let log: string[] = [];
        const hex = (d: unknown): string => {
            if (typeof d === 'number' || typeof d === 'string') return 'text:' + String(d);
            const u = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer);
            return Buffer.from(u).toString('hex');
        };
        const socks: RgSock[] = [];
        function NativeWs(this: RgSock, url: string, protocol?: unknown): void {
            this.url = String(url); this.readyState = 0; this.OPEN = 1; this.n = socks.length; socks.push(this);
            log.push('new #' + this.n + ' ' + this.url + (protocol !== undefined ? ' protocol=' + JSON.stringify(protocol) : ''));
            /* as a browser: sending while connecting throws, after the close it is dropped */
            this.send = function (this: RgSock, d: unknown): void {
                if (this.readyState === 0) throw new Error('InvalidStateError');
                if (this.readyState === 1) log.push('#' + this.n + ' > ' + hex(d));
            };
            this.close = function (this: RgSock): void { if (this.readyState < 2) log.push('#' + this.n + ' close'); this.readyState = 3; };
        }
        Object.assign(NativeWs, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
        const box: Record<string, string> = { '#party-token': '', '#gamemode': ':ffa', '#region': 'EU-London', '#clantag': 'LM', '#server-token': '' };
        const $ = (sel: string) => ({
            length: 1,
            val(this: object, ...v: string[]): unknown {
                if (v.length) { for (const s of String(sel).split(/\s*,\s*/)) box[s] = v[0]!; return this; }
                return box[sel] !== undefined ? box[sel] : '';
            }
        });
        const chat: unknown[] = [], top5s: unknown[] = [], skins: string[] = [], events: string[] = [];
        const noop = (): void => { };
        const LM = {
            play: true, playerCells: [{}], playerCellsMulti: [] as unknown[], viewXTrue: 120, viewYTrue: -340, playerMass: 512, isLegendWorld: false, _lmBorderKX: 1, _lmBorderKY: 1,
            Waves: [] as RgWave[], _lmPings: [] as RgPing[], mapOffsetFixed: true, cursorX: 200, cursorY: -300, viewScale: 1, canvasWidth: 1000, canvasHeight: 800,
            integrity: false, serverType: 'agario', chatableServer: true, delstate: -1, cellcolors: {}, mapMinX: -7000, mapMaxX: 7000, mapMinY: -7000, mapMaxY: 7000, _connectSeq: 1,
            sendWaves(x: number, y: number, color: string, _d: number, id: string): void { this.Waves.push({ x, y, color, id }); },
            isSocketOpen: (): boolean => true,
            sendMessage(v: unknown): boolean { log.push('game > ' + hex(v)); return true; }
        };
        const ogario: { play: boolean; playerColor: string | null; mapOffsetX: number; mapOffsetY: number; playerMass: number; playerX: number; playerY: number } =
            { play: false, playerColor: null, mapOffsetX: 7071, mapOffsetY: 7071, playerMass: 512, playerX: 120, playerY: -340 };
        const units: RgUnit[] = [];
        const ctl = { session: 'live', el: false };
        const g: Record<string, unknown> = {
            WebSocket: NativeWs, localStorage: { fnp2: 'fp-test' }, _lmAltRelayUrl: '', document: { body: { innerText: '', innerHTML: '' }, hidden: false },
            console: { log: noop, warn: noop, error: noop, debug: noop, info: noop },
            setTimeout: setT(false), setInterval: setT(true), clearTimeout: clr, clearInterval: clr, btoa: (s: string) => Buffer.from(s, 'latin1').toString('base64'),
            consoleMsgLM: '[LM]', legendmod: LM, ogario, application: {}, drawRender: { camX: 100, camY: -250 }, __clock: clock,
            ogarcopythelb: { nick: 'Golden', clanTag: 'LM', skinURL: 'https://i.imgur.com/golden1.png', color: '#ff8800' },
            defaultSettings: { splitRangeColor: '#00e6ff', miniMapTeammatesColor: '#ffffff' }, defaultmapsettings: { disableChat: false },
            chatCommand: { comm1: 'Need backup at %currentSector%!' }, toastr: { warning: noop, info: noop, error: noop }, lmT: (k: string) => k, $,
            master: { setRegionCopies(v: string, _w: unknown, app: { region: string }) { app.region = v; } },
            lmSetGameMode: Object.assign((v: string) => { (LM as Record<string, unknown>).gameMode = v; }, { copy(v: string, _w: unknown, app: { gameMode: string }) { app.gameMode = v; } }),
            _lmElTeamsActive: () => false, _lmElTeamChat: () => ctl.el, _isExpandingLandClient: () => LM.isLegendWorld,
            lmMyPosition: () => ({ x: LM.viewXTrue, y: LM.viewYTrue, mass: LM.playerMass }), lmPlayerPoint: () => null,
            lmSessionType: () => ctl.session, lmMbUnits: (out: RgUnit[]) => { out.length = 0; for (const u of units) out.push(u); return out; },
            lmMbAlive: (u: RgUnit) => u.player === true && u.active === true, lmMbSlotOf: (u: RgUnit) => u.slotId, lmMbProfileIdx: () => 1, getActiveSpect: () => null,
            profiles: [], RecordedArenasSpecifications: {}, changeUrl: noop, _lmHostOnly: (w: string) => String(w), LMEvents: { _has: () => false, emit: noop }, _lmBlankSkins: {}
        };
        g.window = g; g.self = g;
        const ctx = vm.createContext(g);
        vm.runInContext('Date.now = function () { return __clock.t; };\nlegendmod.createView = function (n) { return new DataView(new ArrayBuffer(n)); };', ctx);
        vm.runInContext(sourcePaths.readMergeDescriptors(), ctx);
        vm.runInContext(testHelpers.needBlock(rd('LMexpress/engine/core/ui/gui-context-chat.js'), 'function minimapCell(', 'gui-context-chat.js'), ctx);
        const rg = rd('LMexpress/engine/core/boot/runtime-globals.js'), ss = rd('LMexpress/engine/core/app/app-server-session.js');
        const ra = rg.indexOf('const ranges'), rb = rg.indexOf('];', rg.indexOf('const awsRegions')) + 2;
        const ca = ss.indexOf('/* lm-server-codec:begin */'), cb = ss.indexOf('/* lm-server-codec:end */', ca);
        if (ra < 0 || ca < 0 || cb < ca) throw new Error('the server codec (runtime-globals.js ranges, app-server-session.js lm-server-codec) is not found');
        vm.runInContext(rg.slice(ra, rb) + '\n' + ss.slice(ca, cb) + '\nwindow.deriveServerIdentity = deriveServerIdentity;', ctx);
        for (const f of ['LMexpress/standby-server', 'LMexpress/engine/core/protocols/ppv7', 'LMexpress/engine/core/app/app-core', 'LMexpress/engine/core/app/app-party-state',
            'LMexpress/engine/core/app/app-chat-upload', 'LMexpress/engine/core/app/app-ppv7']) vm.runInContext(rd(f + '.js'), ctx, { filename: f + '.js' });
        const ssAst = sourceAst.symbols(ss, 'app-server-session.js');
        const skAst = sourceAst.symbols(rd('LMexpress/engine/core/app/app-skin-lookup.js'), 'app-skin-lookup.js');
        /* sendChatMessage hands a typed line to the real "/fr text" helper first (app-chat-state.js) */
        const csAst = sourceAst.symbols(rd('LMexpress/engine/core/app/app-chat-state.js'), 'app-chat-state.js');
        vm.runInContext('application.createServerToken = ({' + ssAst.symbol('application/createServerToken') + '}).createServerToken;\n' +
            'application._lmSendTranslated = ({' + csAst.symbol('application/_lmSendTranslated') + '})._lmSendTranslated;\n' +
            'application._lmTeamSkinUrl = ({' + skAst.symbol('application/_lmTeamSkinUrl') + '})._lmTeamSkinUrl;\n' +
            'application.checkSkinURL = ({' + testHelpers.needBlock(rd('LMexpress/engine/core/app/app-menu-visibility.js'), 'checkSkinURL: function (url) {', 'app-menu-visibility.js') + '}).checkSkinURL;', ctx);
        const app = g.application as RgApp;
        Object.assign(app, {
            syncQuickPanels: noop, updateTarget: noop, updatevnr: noop, lmLegendChatTooSoon: () => false,
            cancelTargeting() { events.push('cancelTargeting'); }, setTargetStatus(s: number) { events.push('targetStatus ' + s); },
            displayTop5(this: RgApp) { top5s.push(JSON.parse(JSON.stringify(this.top5))); },
            cacheCustomSkin(nick: string, color: string, url: string) { skins.push(nick + ' ' + color + ' ' + url); },
            displayChatMessage(_time: string, caseof: number, plId: number, msg: string, _u: unknown, srvName: string | null, team: boolean) { chat.push({ caseof, plId, msg, srvName: srvName || null, team: !!team }); }
        });
        /* a received frame is an ArrayBuffer of the page (handleMessage checks instanceof ArrayBuffer) */
        const ab = vm.runInContext('(function (a) { return new Uint8Array(a).buffer; })', ctx) as (a: number[]) => ArrayBuffer;
        const recv = (n: number, bytes: number[]): void => { const s = socks[n]; if (s && s.onmessage) s.onmessage({ data: ab(bytes) }); };
        const open = (n: number): void => { const s = socks[n]!; s.readyState = 1; if (s.onopen) s.onopen(); };
        const drop = (n: number): void => { const s = socks[n]!; s.readyState = 3; if (s.onclose) s.onclose({ code: 1006 }); };
        const u16 = (s: string): number[] => { const o: number[] = []; for (let i = 0; i < s.length; i++) o.push(s.charCodeAt(i) & 255, s.charCodeAt(i) >> 8); return o; };
        const le = (v: number, n: number): number[] => { const o: number[] = []; for (let i = 0; i < n; i++) o.push((v >>> (8 * i)) & 255); return o; };
        const steps: RgStep[] = [];
        const step = (name: string, fn: () => void): void => { log = []; fn(); steps.push({ name, frames: log }); };
        /* the relay half of a game connect (_lmConnAfterSocket: getWS's createServerToken, sendServerJoin, sendServerData) */
        const server = (url: string): void => { app.ws = url; app.createServerToken(); app.sendServerJoin(); app.sendServerData(); };
        const spawn = (): void => { ogario.play = true; ogario.playerColor = '#33cc66'; };
        const state: Record<string, unknown> = {};

        step('connect', () => { app.connect(); });
        step('server join while connecting (agar.io FFA), then a spawn', () => { server('wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-west-2/18-133-34-11'); spawn(); });
        step('open: handshake 0/5, server 16/3/17/18, party data, room 9, spawn', () => { open(0); });
        step('ID 0, then update request 1 (player info 20)', () => { recv(0, [0].concat(le(4242, 4))); recv(0, [1]); });
        units.push({ player: true, active: true, slotId: 2, playerCellIDs: [1], playerX: 900, playerY: 1400, playerMass: 300, nick: 'Two', transformReady: () => true },
            { player: true, active: true, slotId: 3, playerCellIDs: [1], playerX: -2500, playerY: 400, playerMass: 800, nick: 'Three', transformReady: () => true });
        step('position 30 with the multibox block (P1 sends P2, P3)', () => { app.sendPlayerPosition(); });
        step('positions 30 after the units died (an empty block, then plain)', () => { units.length = 0; app.sendPlayerPosition(); app.sendPlayerPosition(); });
        step('chat 101, a line within 500 ms (not sent), command 102', () => {
            app.lastMessageSentTime = 0; app.sendChatMessage(101, 'hello team'); app.sendChatMessage(101, 'too soon'); advance(600); app.currentSector = 'C3'; app.sendCommand(1);
        });
        step('quadrant request 41, the answer 42 to a received 41', () => { app.requestQuadrant(0x1234); recv(0, [41].concat(le(77, 2))); });
        step('wave 45 and typed ping 45', () => { advance(600); app.sendTeamWave(); advance(600); app.sendTeamPing(5); });
        step('keepalive at 25 s', () => { advance(25000); });
        step('server change: an agar.io party (re-registration, then Play: party data, spawn)', () => {
            box['#gamemode'] = ':party'; box['#party-token'] = 'agar.io/#ABC123';
            server('wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-west-2/18-133-34-12?party_id=ABC123'); spawn(); app.sendPartyData(); app.sendPlayerSpawn();
        });
        step('server change: an Expanding Land route (re-registration, Play, a position)', () => {
            box['#gamemode'] = ':ffa'; box['#party-token'] = ''; LM.isLegendWorld = true;
            server('wss://ffa.legendmod.ml:8080/el-teams'); spawn(); app.sendPartyData(); app.sendPlayerSpawn(); app.sendPlayerPosition();
        });
        step('Expanding Land team chat goes to the game socket (202), not the relay', () => { ctl.el = true; advance(600); app.sendChatMessage(101, 'el line'); ctl.el = false; LM.isLegendWorld = false; });
        step('received 16, 20, 30, 45, 42, 100 (101, 102, targeted), the teamboard, then 12', () => {
            app.teamPlayers.length = 0;
            const rec = (id: number, top: number, down: number, parts: number[]): number[] => le(id, 2).concat([top], top & 1 ? [down] : [], parts);
            const s8 = (s: string): number[] => [s.length].concat(u16(s));
            recv(0, [16].concat(
                rec(501, 1 | 2 | 4 | 8, 2 | 4 | 8 | 16 | 32, s8('Mate').concat(s8('https://i.imgur.com/mateSkin.png'), [0x11, 0x22, 0x33], s8('%doge'), [0x44, 0x55, 0x66], le(1000, 2), le(-2000 & 0xFFFF, 2), le(1500, 4), [1], [2])),
                rec(502, 1 | 2 | 4, 2, s8('Other').concat(le(300, 2), le(400, 2), le(200, 4), [1])),
                rec(503, 1, 2 | 32, s8('Dead').concat([0, 0, 255])),
                [0, 0]));
            recv(0, [20].concat(le(504, 4), u16('Info'), [0, 0], u16('https://i.imgur.com/infoSkin.png'), [0, 0], u16('#abcdef'), [0, 0], u16('#123456'), [0, 0]));
            recv(0, [30].concat(le(504, 4), le(2000, 4), le(3000, 4), le(900, 4)));
            recv(0, [45].concat(le(501, 2), le(501, 2), [4], le(5000, 4), le(6000, 4)));
            recv(0, [45].concat(le(502, 2), le(502, 2), [6], le(-100, 4), le(200, 4)));
            recv(0, [42].concat(le(501, 2), le(4242, 2), [12]));
            recv(0, [100, 101].concat(le(501, 4), le(0, 4), u16('Mate: hi all'), [0, 0]));
            recv(0, [100, 102].concat(le(502, 4), le(0, 4), u16('Other: Need backup at B2!'), [0, 0]));
            recv(0, [100, 101].concat(le(501, 4), le(4242, 4), u16('Mate: just you'), [0, 0]));
            recv(0, [100, 101].concat(le(502, 4), le(9999, 4), u16('Other: not for you'), [0, 0]));
            state.minimapTeammates = app.teamPlayers.map((p) => ({
                id: p.id, nick: p.nick, skinURL: p.skinURL, skinID: p.skinID, x: p.x, y: p.y, mass: p.mass, alive: p.alive, color: p.color,
                customColor: p.customColor, lbgpi: p.lbgpi, quadrant: p.quadrant === undefined ? null : p.quadrant, gameSkin: p._lmGameSkin || ''
            }));
            state.chatLines = chat.slice();
            state.skinCache = skins.slice();
            state.waves = LM.Waves.slice();
            state.pings = LM._lmPings.map((p) => ({ x: p.x, y: p.y, type: p.type, label: p.label, color: p.color }));
            app.updateTeamPlayers();
            state.teamboardRows = top5s.length ? top5s[top5s.length - 1] : null;
            recv(0, [12].concat(le(503, 2), [0, 0]));
            state.afterRemove12 = app.teamPlayers.map((p) => p.id);
            state.events = events.slice();
        });
        step('inner socket drop: the wrapper reconnects after 5 s (handshake, server, party data), a wave before the new ID (not sent), new ID, a wave', () => {
            drop(0); advance(4999); log.push('-- 5 s'); advance(1); open(1);
            log.push('-- wave before the ID'); app.sendTeamWave();
            recv(1, [0].concat(le(4343, 4))); app.sendPlayerPosition();
            advance(600); log.push('-- wave after the ID'); app.sendTeamWave();
        });
        step('application reconnect: a new relay wrapper and socket', () => { app.reconnect(); advance(1000); open(2); recv(2, [0].concat(le(4444, 4))); app.sendPlayerPosition(); });
        return {
            about: 'Golden trace of the team relay on /ws (standby-server.js wrapper, protocols/ppv7.js, app-ppv7.js, app-chat-upload.js): developers/tests/reconnect.js RELAY-GOLDEN. Regenerate only for an intended wire change: node developers/tests/reconnect.js --update-relay-golden',
            steps, state
        };
    };
    let got: RgGolden;
    try { got = run(); } catch (e) {
        check('RELAY-GOLDEN: the real relay scripts run on the fake window', false, e instanceof Error ? e.stack : String(e));
        return;
    }
    if (process.argv.includes('--update-relay-golden')) {
        fs.writeFileSync(fixture, JSON.stringify(got, null, 1) + '\n');
        console.log('RELAY-GOLDEN: wrote ' + path.relative(root, fixture));
    }
    let want: RgGolden | null = null;
    try { want = JSON.parse(fs.readFileSync(fixture, 'utf8')) as RgGolden; } catch (e) { want = null; }
    if (!want) { check('RELAY-GOLDEN: the fixture relay-ws-golden.json is read', false, fixture); return; }
    const w = want;
    const diffs: string[] = [];
    const names = Math.max(w.steps.length, got.steps.length);
    for (let i = 0; i < names; i++) {
        const a = w.steps[i], b = got.steps[i];
        if (!a || !b || a.name !== b.name) { diffs.push('step ' + i + ': expected "' + (a ? a.name : '-') + '", got "' + (b ? b.name : '-') + '"'); continue; }
        const n = Math.max(a.frames.length, b.frames.length);
        for (let k = 0; k < n; k++) {
            if (a.frames[k] !== b.frames[k]) { diffs.push(a.name + ' frame ' + k + ': expected ' + String(a.frames[k]) + ', got ' + String(b.frames[k])); break; }
        }
    }
    for (const k of new Set(Object.keys(w.state).concat(Object.keys(got.state)))) {
        const a = JSON.stringify(w.state[k]), b = JSON.stringify(got.state[k]);
        if (a !== b) diffs.push('state ' + k + ': expected ' + String(a) + ', got ' + String(b));
    }
    check('RELAY-GOLDEN: the /ws relay sends and reads exactly the golden frames (' + got.steps.length + ' steps, ' + got.steps.reduce((s, x) => s + x.frames.length, 0) +
        ' frames) and leaves the golden teamboard rows, chat lines and minimap teammates', diffs.length === 0, diffs.slice(0, 6).join(' | '));
    /* the relay fixes of 2026-12-09, each on the trace just recorded (each failed on the code before it) */
    const framesOf = (name: string): string[] => { const s = got.steps.find((x) => x.name.indexOf(name) === 0); return s ? s.frames : []; };
    /* the hex frames one socket sent in a step ('#1' ...) */
    const sent = (name: string, sock: string): string[] => framesOf(name).filter((f) => f.indexOf(sock + ' > ') === 0).map((f) => f.slice(sock.length + 3));
    const elSent = sent('server change: an Expanding Land route', '#0'), reopenSent = sent('inner socket drop', '#1');
    check('relay fix 1: the party token emptied by the server change is sent (15 with no token) and no old token (ABC123) goes out again on the inner reopen',
        elSent.indexOf('0f') >= 0 && !reopenSent.some((f) => f.indexOf('0f') === 0 && f !== '0f'), JSON.stringify({ elSent, reopenSent }));
    /* the last life state (spawn 01, death 02, join 03) a socket was told in a step */
    const life = (frames: string[]): string => { const l = frames.filter((f) => f === '01' || f === '02' || f === '03'); return l.length ? l[l.length - 1]! : ''; };
    const openSent = sent('open: handshake', '#0');
    check('relay fix 2: after the first open and after an inner reopen the relay was last told a living player\'s spawn (01), not the join (03)',
        life(openSent) === '01' && life(reopenSent) === '01', JSON.stringify({ open: life(openSent), reopen: life(reopenSent) }));
    /* the server change itself (before Play's party data, which starts with the clan tag 11) tells the new room 9 */
    const roomFirst = (frames: string[]): boolean => { const r = frames.findIndex((f) => f.slice(0, 2) === '09'), t = frames.findIndex((f) => f.slice(0, 2) === '0b'); return r >= 0 && t >= 0 && r < t; };
    const partySent = sent('server change: an agar.io party', '#0');
    check('relay fix 3: a server change sends the new room 9 with its region 17 and mode 18 (not only at the next Play)',
        roomFirst(partySent) && roomFirst(elSent), JSON.stringify({ partySent, elSent }));
    /* Under AG-01, no outgoing waves (opcode 45) ever touch the Delta /ws socket, before OR after opcode 0;
     * position 30 after the new ID carries 4343 (f710) */
    const dropFrames = framesOf('inner socket drop'), beforeAt = dropFrames.indexOf('-- wave before the ID'), afterAt = dropFrames.indexOf('-- wave after the ID');
    const wavesOnPrimary = dropFrames.filter((f) => f.indexOf('#1 > 2d') === 0);
    const posAfterOnPrimary = dropFrames.slice(beforeAt).filter((f) => f.indexOf('#1 > 1ef7100000') === 0);
    check('relay fix 6: neither before nor after an inner reopen do waves 45 touch Delta /ws (AG-01); plain position 30 after the ID carries the new ID (4343)',
        beforeAt >= 0 && afterAt > beforeAt && wavesOnPrimary.length === 0 && posAfterOnPrimary.length === 1, JSON.stringify({ wavesOnPrimary, posAfterOnPrimary }));
    /* the quadrant answer 42 the same way (the real packetForSocket): our ID at 1 is the socket's, the requester at 3 kept */
    let q42 = '';
    try {
        const pfs = (new Function(testHelpers.needBlock(rd('LMexpress/standby-server.js'), 'function packetForSocket(', 'standby-server.js') + '\nreturn packetForSocket;') as
            () => (b: ArrayBuffer, s: { playerID: number }) => ArrayBuffer | null)();
        const ans = Uint8Array.from([42, 0x92, 0x10, 0x4d, 0x00, 12]).buffer;
        const none = pfs(ans, { playerID: 0 }), mine = pfs(ans, { playerID: 4343 });
        q42 = (none ? Buffer.from(new Uint8Array(none)).toString('hex') : 'null') + ' ' + (mine ? Buffer.from(new Uint8Array(mine)).toString('hex') : 'null');
    } catch (e) { q42 = e instanceof Error ? e.message : String(e); }
    check('relay fix 6: the quadrant answer 42 carries the socket\'s ID (none before its opcode 0), the requester kept', q42 === 'null 2af7104d000c', q42);
    const appSent = sent('application reconnect', '#2');
    const has = (frames: string[], op: string): boolean => frames.some((f) => f.slice(0, 2) === op);
    check('relay fix 4: after an application reconnect (a new relay wrapper) the relay is told the server again: token 16, join 3, region 17, mode 18, then the spawn last',
        has(appSent, '10') && appSent.indexOf('03') >= 0 && has(appSent, '11') && has(appSent, '12') && life(appSent) === '01', JSON.stringify(appSent));
    /* the open-time state goes out once per open: the application's onopen owns it, the wrapper replays no cache after it */
    const twice = (frames: string[]): string[] => frames.filter((f, k) => ['03', '0a', '0b', '0c', '0d', '0f', '10', '11', '12'].indexOf(f.slice(0, 2)) >= 0 && frames.findIndex((g) => g.slice(0, 2) === f.slice(0, 2)) !== k);
    check('relay fix 5: on the first open, an inner reopen and an application reconnect each of 3, 10-13, 15-18 is sent at most once (no cache replay after the application\'s onopen)',
        twice(openSent).length === 0 && twice(reopenSent).length === 0 && twice(appSent).length === 0, JSON.stringify({ open: twice(openSent), reopen: twice(reopenSent), app: twice(appSent) }));
    if (Date.now() - started > 1000) console.log('RELAY-GOLDEN: took ' + (Date.now() - started) + ' ms (meant to stay under 1 s)');
})();

/* #146 group D: LM-B75 (World Spectate commits only a sent opcode 55), LM-B81 (an old spawn colour retry
 * on a replaced connection), LM-B86 (Pause / Auto Play end a running line split). The real sources. */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    type Timer = { fn: () => void; ms: number };
    const silent = { log() { }, warn() { }, error() { } };

    /* LM-B86: the real lineSplitStillValid / lineSplit / stopLineSplit; three splits 40 ms apart */
    {
        const acSrc = rd('LMexpress/engine/core/world/aim-controller.js');
        const methods = sourceAst.symbols(acSrc, 'aim-controller.js').through('lineSplitStillValid', 'stopLineSplit');
        const run = (mode: 'none' | 'pause' | 'ai'): { splits: number; after: number; active: boolean; timers: number; sentPos: number } => {
            const timers: Timer[] = [];
            let splits = 0, sentPos = 0;
            const ctx: Record<string, unknown> = {
                console: silent, Math, Number, Object,
                setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; },
                lmActiveUnit: () => ({ unit: 1 }), lmT: (k: string) => k, autoPlay: false,
                core: { split: () => { splits++; return true; } }
            };
            ctx.window = ctx;
            vm.createContext(ctx);
            const app = vm.runInContext('({' + methods + '})', ctx) as Record<string, unknown> & { lineSplit(): void; lineSplitActive: boolean };
            Object.assign(app, {
                pause: false, serverType: 'agario', lineSplitSeq: 0, lineSplitActive: false, lineSplitTarget: null, lineSplitUnit: 0,
                cursorX: 100, cursorY: 0,
                getLineSplitUnitNumber: () => 0, getLineSplitCell: () => ({ x: 0, y: 0, size: 50 }),
                getLineSplitAimPoint: () => ({ x: 1000, y: 0 }), getLineSplitSettings: () => ({ splits: 3, delay: 40, hold: 100 }),
                getCursorPosition() { }, updateLineSplitStatus() { }, sendPosition: () => { sentPos++; return true; }
            });
            app.lineSplit();
            const first = splits;
            if (mode === 'pause') app.pause = true;
            if (mode === 'ai') ctx.autoPlay = true;
            const t = timers.shift();
            if (t) t.fn();
            return { splits: first, after: splits, active: app.lineSplitActive, timers: timers.length, sentPos };
        };
        const n = run('none'), p = run('pause'), a = run('ai');
        check('line split LM-B86: Pause or Auto Play turned on during a line split sends no further split and ends the lock (a split without them goes on)',
            n.splits === 1 && n.after === 2 && n.active === true && n.timers === 1 &&
            p.after === 1 && p.active === false && p.timers === 0 && a.after === 1 && a.active === false && a.timers === 0,
            JSON.stringify({ n, p, a }));
    }

    /* LM-B75 / RA-07-03 / RA-07-04: the real sendSpectate / _lmWorldSpectateSend / _lmWorldSpectateFlush and the World Spectate button */
    {
        const waSrc = rd('LMexpress/engine/core/world/ws-actions.js');
        const helpers = sourceAst.symbols(waSrc, 'ws-actions.js').through('sendSpectate', '_lmWorldSpectateFlush');
        let wire = false;
        const sent: number[] = [];
        const ctx: Record<string, unknown> = {
            console: silent, Math, Object,
            lmSetFreeSpectate: (c: { isFreeSpectate: boolean }, v: boolean) => { c.isFreeSpectate = !!v; }
        };
        ctx.window = ctx;
        vm.createContext(ctx);
        const lm = vm.runInContext('({' + helpers + '})', ctx) as Record<string, unknown> & { sendSpectate(): boolean; _lmWorldSpectateFlush(): boolean; _lmWorldSpectateSend(): boolean };
        Object.assign(lm, {
            ws: 'wss://ffa.legendmod.ml:8080', serverType: 'expandingland', isFreeSpectate: true, _isWorldSpectating: false,
            _worldSpecPanX: 12, _worldSpecPanY: 34, _worldSpectatePending: true, _worldSpectatePendingUrl: 'wss://ffa.legendmod.ml:8080',
            isSocketOpen: () => true, _lmConnIs: (s: string) => s === 'live',
            sendAction: (op: number) => { if (!wire) return false; sent.push(op); return true; },
            _lmClearWorldSpectatePending() { lm._worldSpectatePending = false; lm._worldSpectatePendingUrl = null; lm._lmWorldSpectateOnSend = null; }
        });
        const refused = lm._lmWorldSpectateFlush();
        const keptAfterRefusal = !refused && lm._isWorldSpectating === false && lm.isFreeSpectate === true &&
            lm._worldSpecPanX === 12 && lm._worldSpecPanY === 34 && lm._worldSpectatePending === true && sent.length === 0;
        wire = true; /* the key arrived (_lmOp241) */
        const ok = lm._lmWorldSpectateFlush();
        const again = lm._lmWorldSpectateFlush();
        const entered = ok && !again && lm._isWorldSpectating === true && lm.isFreeSpectate === false &&
            lm._worldSpecPanX === 0 && lm._worldSpectatePending === false && sent.join() === '55';

        /* RA-07-03: leaving World Spectate via sendSpectate on a refusing socket keeps World Spectate active and returns false */
        wire = false;
        lm._worldSpecPanX = 12;
        const specRefused = lm.sendSpectate() === false && lm._isWorldSpectating === true && lm._worldSpecPanX === 12;
        wire = true;
        const specAccepted = lm.sendSpectate() === true && lm._isWorldSpectating === false && lm._worldSpecPanX === 0 && sent.join() === '55,1';

        /* the button: the real click handler on a live socket whose 55 is refused (#146 LM-B75 / RA-07-04) */
        const pcSrc = rd('LMexpress/engine/core/app/app-play-controls.js');
        const btn = sourceAst.symbols(pcSrc, 'app-play-controls.js').symbol("$(document).on('click','.btn-full-map-spec')");
        let handler: (() => void) | null = null, hidden = 0;
        wire = false;
        sent.length = 0;
        const sock1 = { readyState: 1 };
        Object.assign(lm, { isFreeSpectate: true, _isWorldSpectating: false, _worldSpecPanX: 5, _worldSpectatePending: false, _worldSpectatePendingUrl: null, _connectSeq: 1, play: false, socket: sock1 });
        const bctx: Record<string, unknown> = {
            console: silent, legendmod: lm, ogario: { showFood: true, _lmFoodAutoHid: false }, defaultmapsettings: { autoHideFood: true },
            app: { serverType: 'expandingland', ws: lm.ws, gameServerAddress: (u: string) => u, hideMenu() { hidden++; } },
            core: { connect() { } }, WebSocket: { CLOSING: 2, CLOSED: 3 },
            _lmAddrHostIs: () => true, lmSetFreeSpectate: ctx.lmSetFreeSpectate,
            $: (sel: unknown) => sel === ctx.document
                ? { on: (_ev: string, _s: string, fn: () => void) => { handler = fn; } }
                : { val: () => '' }
        };
        ctx.document = {};
        bctx.document = ctx.document;
        bctx.window = bctx;
        vm.createContext(bctx);
        vm.runInContext(btn, bctx);
        const h = handler as (() => void) | null;
        if (h) h();
        const og = bctx.ogario as { showFood: boolean; _lmFoodAutoHid: boolean };
        const btnKept = hidden === 0 && og.showFood === true && og._lmFoodAutoHid === false &&
            lm._isWorldSpectating === false && lm.isFreeSpectate === true && lm._worldSpecPanX === 5 &&
            lm._worldSpectatePending === true && lm._worldSpectatePendingUrl === lm.ws && sent.length === 0;
        wire = true;
        const staleGuard = lm._connectSeq;
        lm._connectSeq = 2; /* wrong generation refuses UI commit even if flushed manually */
        lm._lmWorldSpectateFlush();
        const staleBlocked = hidden === 0 && og.showFood === true;
        lm._connectSeq = staleGuard;
        lm._worldSpectatePending = true; lm._worldSpectatePendingUrl = lm.ws; lm._lmWorldSpectateOnSend = null;
        wire = false; if (h) h(); wire = true;
        const flushedOk = lm._lmWorldSpectateFlush();
        const committedOnFlush = flushedOk && hidden === 1 && og.showFood === false && og._lmFoodAutoHid === true;
        /* the open and the key send a waiting request (ws-client onOpen, packet-dispatcher _lmOp241) */
        const wcBody = sourceAst.symbols(rd('LMexpress/engine/core/world/ws-client.js'), 'ws-client.js').body('onOpen');
        const pdBody = sourceAst.symbols(rd('LMexpress/engine/core/world/packet-dispatcher.js'), 'packet-dispatcher.js').body('_lmOp241');
        const wired = wcBody.includes('this._lmWorldSpectateFlush()') && !/sendAction\(\s*55\s*\)/.test(wcBody) && pdBody.includes('this._lmWorldSpectateFlush()');
        check('World Spectate LM-B75 / RA-07-03 / RA-07-04: refused 55 keeps mode & defers hideMenu/autoHideFood until flushed on matching conn/sock; refused sendSpectate keeps World Spectate',
            keptAfterRefusal && entered && specRefused && specAccepted && btnKept && staleBlocked && committedOnFlush && wired,
            JSON.stringify({ keptAfterRefusal, entered, specRefused, specAccepted, btnKept, staleBlocked, committedOnFlush, wired, sent }));
    }

    /* LM-B81 / RA-02-07a & RA-02-07b: onPlayerSpawn splits authoritative spawn entry from color retries,
     * and obsolete Game Over dismissal callbacks protect replacement connections & timers. */
    {
        const leSrc = rd('LMexpress/engine/core/app/app-life-events.js');
        const spawn = sourceAst.symbols(leSrc, 'app-life-events.js').members('onPlayerSpawn');
        const run = (replace: boolean): { play: boolean; notes: number; held: number; acks: number; spawnSent: number; skins: number; lb: string | null; timers: number; tries: number } => {
            const timers: Timer[] = [];
            let notes = 0, held = 0, acks = 0, spawnSent = 0, skins = 0;
            const conn = { _connectSeq: 1, _lmLife: 1, socket: { id: 1 }, _lmKiller: null, _lmSpecLb: 'x' as string | null, _lmSpecCell: null, _lmGameOverCard: null, play: false, playerColor: null as string | null };
            const ctx: Record<string, unknown> = {
                console: silent, Date: { now: () => 1000 }, Math, Number,
                setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() { },
                document: { getElementById: () => null }, legendmod: conn, ogario: conn,
                _isExpandingLandClient: () => false, lmTimeAlive() { },
                lmMbPlayers: { setMainHeld: () => { held++; } },
                drawRender: { _lmOnMainSpawnAck: () => { acks++; } },
                ogarcopythelb: { nick: 'P1', skinURL: 'https://skins.example/a.png' },
                defaultmapsettings: { ownVanillaSkin: false },
                profiles: [{ nick: 'P1', skinURL: 'https://skins.example/a.png', color: '#ff0000' }],
                LMEvents: { _has: () => false, emit() { } },
                LegendModSpawn: () => { spawnSent++; },
                lmMbPlayerEvent() { }
            };
            ctx.window = ctx;
            vm.createContext(ctx);
            const app = vm.runInContext('({' + spawn + '})', ctx) as Record<string, unknown> & { onPlayerSpawn(): void };
            Object.assign(app, {
                selectedProfile: 0,
                _lmSpawnGen: 4, _lmSpawnTries: 0, _lmLifeStartAt: 0,
                _lmQuickNotifySpawn: () => { notes++; },
                sendPlayerSpawn: () => { spawnSent++; },
                clearOwnCustomSkin() { },
                cacheCustomSkin: () => { skins++; }
            });
            app.onPlayerSpawn();
            app.onPlayerSpawn(); /* POST-02: duplicate same-life entry must remain a no-op */
            conn._lmSpecLb = 'late-follow';
            if (replace) {
                /* closeConnection + connect: a new socket and number, play off, no onPlayerDeath */
                conn._connectSeq = 2;
                conn.socket = { id: 2 };
                conn.play = false;
                conn._lmSpecLb = 'new target';
            }
            const t = timers.shift();
            if (t) t.fn();
            let lateLb = conn._lmSpecLb;
            if (!replace) {
                conn.playerColor = '#ff0000';
                const t2 = timers.shift();
                if (t2) t2.fn();
                lateLb = conn._lmSpecLb;
                timers.length = 0; /* clear post-spawn 200ms profile skin timer before reading count */
            }
            return { play: conn.play, notes, held, acks, spawnSent, skins, lb: lateLb, timers: timers.length, tries: app._lmSpawnTries as number };
        };
        const same = run(false), rep = run(true);
        /* A01 POST-02 nuance: obsolete retry after replacement spawned must preserve replacement _lmSpawnTries = 7 */
        const a01Timers: Timer[] = [];
        const a01Conn = { _connectSeq: 1, _lmLife: 1, socket: { id: 1 }, _lmKiller: null, _lmSpecLb: 'x', _lmSpecCell: null, _lmGameOverCard: null, play: false, playerColor: null as string | null };
        const a01Ctx: Record<string, unknown> = {
            console: silent, Date: { now: () => 1000 }, Math, Number,
            setTimeout: (fn: () => void, ms: number) => { a01Timers.push({ fn, ms }); return a01Timers.length; }, clearTimeout() { },
            document: { getElementById: () => null }, legendmod: a01Conn, ogario: a01Conn,
            _isExpandingLandClient: () => false, lmTimeAlive() { },
            lmMbPlayers: { setMainHeld() { } }, LMEvents: { _has: () => false, emit() { } },
            LegendModSpawn() { }, lmMbPlayerEvent() { }
        };
        a01Ctx.window = a01Ctx;
        vm.createContext(a01Ctx);
        const a01App = vm.runInContext('({' + spawn + '})', a01Ctx) as Record<string, unknown> & { onPlayerSpawn(): void };
        Object.assign(a01App, { _lmSpawnGen: 4, _lmSpawnTries: 0, _lmLifeStartAt: 0, sendPlayerSpawn() { } });
        a01App.onPlayerSpawn();
        a01Conn._connectSeq = 2;
        a01Conn.socket = { id: 2 };
        a01Conn.play = true;
        a01App._lmSpawnTries = 7;
        const a01Retry = a01Timers.shift();
        if (a01Retry) a01Retry.fn();
        /* A01 POST-02 re-entrancy: synchronous connection replacement inside quick notify stops downstream calls */
        const reTimers: Timer[] = [];
        let reAcks = 0, reSpawns = 0;
        const reConn = { _connectSeq: 1, _lmLife: 1, socket: { id: 1 }, _lmKiller: null, _lmSpecLb: null, _lmSpecCell: null, _lmGameOverCard: null, play: false, playerColor: null };
        const reCtx: Record<string, unknown> = {
            console: silent, Date: { now: () => 1000 }, Math, Number,
            setTimeout: (fn: () => void, ms: number) => { reTimers.push({ fn, ms }); return reTimers.length; }, clearTimeout() { },
            document: { getElementById: () => null }, legendmod: reConn, ogario: reConn,
            _isExpandingLandClient: () => false, lmTimeAlive() { },
            lmMbPlayers: { setMainHeld() { reAcks++; } },
            drawRender: { _lmOnMainSpawnAck: () => { reAcks++; } },
            LMEvents: { _has: () => false, emit() { } },
            LegendModSpawn: () => { reSpawns++; }, lmMbPlayerEvent() { }
        };
        reCtx.window = reCtx;
        vm.createContext(reCtx);
        const reApp = vm.runInContext('({' + spawn + '})', reCtx) as Record<string, unknown> & { onPlayerSpawn(): void };
        Object.assign(reApp, {
            _lmSpawnGen: 1, _lmSpawnTries: 0, _lmLifeStartAt: 0,
            _lmQuickNotifySpawn: () => { reConn._connectSeq = 2; },
            sendPlayerSpawn: () => { reSpawns++; }
        });
        reApp.onPlayerSpawn();
        check('spawn LM-B81 / RA-02-07a / POST-02: single-shot life entry (notes=1, acks=1, held=1, late follow kept), obsolete retry preserves _lmSpawnTries=7, and re-entrancy stops downstream work',
            same.play === true && same.notes === 1 && same.acks === 1 && same.held === 1 && same.lb === 'late-follow' && same.spawnSent === 2 && same.skins === 1 && same.timers === 0 && same.tries === 0 &&
            rep.play === false && rep.notes === 1 && rep.acks === 1 && rep.held === 1 && rep.lb === 'new target' && rep.spawnSent === 2 && rep.skins === 0 && rep.timers === 0 && rep.tries === 1 &&
            a01App._lmSpawnTries === 7 && reAcks === 0 && reSpawns === 0 && reTimers.length === 0,
            JSON.stringify({ same, rep, a01Tries: a01App._lmSpawnTries, reAcks, reSpawns, reTimers: reTimers.length }));

        /* RA-02-07b / POST-03: unified LmGameOverCardControl across match-results.ts & app-life-events.ts */
        const mrSrc = rd('LMexpress/engine/core/ui/match-results.js');
        let nextMrTid = 1;
        const mrTimers: Array<{ id: number; fn: () => void; ms: number; cleared: boolean }> = [];
        const mrConn: { _connectSeq: number; _lmLife: number; socket: { id: number }; _gameOverDismissTimer: number | null; _lmGameOverCard?: unknown; _lmKiller?: null; play?: boolean; playerColor?: string | null; showSessionStats?(u: unknown): void } = {
            _connectSeq: 1, _lmLife: 1, socket: { id: 1 }, _gameOverDismissTimer: null, play: false, playerColor: null
        };
        const mkMrModal = () => {
            const closeCbs: Array<(ev: unknown) => void> = [];
            const closeEl = {
                style: { pointerEvents: '' },
                addEventListener: (_t: string, f: (ev: unknown) => void) => { closeCbs.push(f); },
                click: () => closeCbs.forEach((f) => f({ stopPropagation() { } }))
            };
            const m: Record<string, unknown> = {
                id: 'lm-gameover-modal', dataset: {} as Record<string, string>, style: {} as Record<string, string>, removed: false,
                parentNode: { removeChild(el: unknown) { if (el === m) m.removed = true; } },
                querySelectorAll: () => [],
                querySelector: (sel: string) => sel === '#lm-go-close' ? closeEl : null,
                remove() { m.removed = true; },
                closeEl
            };
            return m;
        };
        const mrModal1 = mkMrModal(), mrModal2 = mkMrModal();
        let activeDomModal: Record<string, unknown> | null = null;
        const mrCtx: Record<string, unknown> = {
            console: silent, Date, Math, Number, String, CustomEvent: class { },
            setTimeout: (fn: () => void, ms: number) => { const id = nextMrTid++; mrTimers.push({ id, fn, ms, cleared: false }); return id; },
            clearTimeout: (id: number) => { const t = mrTimers.find((x) => x.id === id); if (t) t.cleared = true; },
            lmThemeEffective: () => ({}), _lmTH: (k: string) => k, lmT: (k: string) => k, fmtMass: String, fmtTime: String,
            defaultmapsettings: { massFormat: 0 }, lmKillerShown: () => null, navigator: {},
            _lmPersonalBests: () => ({ best: null }), lmMbLiving: () => 0, lmMbAlive: () => false,
            _isExpandingLandClient: () => false, lmTimeAlive() { }, lmMbPlayers: { setMainHeld() { } },
            LegendModSpawn() { }, lmMbPlayerEvent() { },
            LMEvents: { _has: () => false, emit() { } },
            _lmHooks: { on() { } },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            document: {
                head: { appendChild() { } },
                body: { appendChild(el: Record<string, unknown>) { activeDomModal = el; } },
                getElementById: (id: string) => id === 'lm-gameover-modal' ? activeDomModal :
                    id === 'lm-go-close' ? (activeDomModal ? (activeDomModal.closeEl as unknown) : null) :
                    id === 'lm-go-keyframes' ? {} : null,
                createElement: () => ({ firstChild: mrModal1, style: {}, textContent: '', id: '' })
            },
            legendmod: mrConn, ogario: mrConn, application: {}
        };
        mrCtx.window = mrCtx;
        vm.createContext(mrCtx);
        vm.runInContext(mrSrc, mrCtx);
        const mrSpawnApp = vm.runInContext('({' + spawn + '})', mrCtx) as Record<string, unknown> & { onPlayerSpawn(): void };
        Object.assign(mrSpawnApp, { _lmSpawnGen: 1, _lmSpawnTries: 0, _lmLifeStartAt: 0, sendPlayerSpawn() { } });
        mrConn.showSessionStats!({ highestMass: 100, finalMass: 100 });
        const mrOrig12s = mrConn._gameOverDismissTimer;
        /* Quick respawn adopts the card for 3s & lets pointer events pass through except close button */
        mrSpawnApp.onPlayerSpawn();
        const mrSpawnTimer = mrConn._gameOverDismissTimer;
        const mrAdoptOk = mrSpawnTimer !== null && mrSpawnTimer !== mrOrig12s &&
            (mrModal1.style as Record<string, string>).pointerEvents === 'none' &&
            ((mrModal1.closeEl as { style: Record<string, string> }).style.pointerEvents === 'auto');
        const mr3sCb = mrTimers.find((t) => t.id === mrSpawnTimer);
        const mrOldClose = mrModal1.closeEl as { click(): void };
        /* Replacement session + modal takes over with handle 99; clicking old manual close & old 3s callback preserve handle 99 */
        mrConn._connectSeq = 2;
        mrConn._lmLife = 2;
        mrConn.socket = { id: 2 };
        mrConn._gameOverDismissTimer = 99;
        activeDomModal = mrModal2;
        mrOldClose.click();
        if (mr3sCb) mr3sCb.fn();

        /* Expanding Land _elGameOverStatsTimer ignores obsolete connection/socket/life */
        const prSrc = rd('LMexpress/engine/core/world/proto-arena.js');
        const goMethod = sourceAst.symbols(prSrc, 'proto-arena.js').members('_lmProtoGameOver');
        const prTimers: Array<{ id: number; fn: () => void }> = [];
        let prShown = 0, prTid = 1;
        const prConn: { _connectSeq: number; _lmLife: number; socket: { id: number }; play: boolean; showSessionStats(): void; updateProducts(): void; displayStats(): void } = {
            _connectSeq: 1, _lmLife: 1, socket: { id: 1 }, play: false, showSessionStats() { prShown++; }, updateProducts() { }, displayStats() { }
        };
        let overlayShows = 0;
        const prCtx: Record<string, unknown> = {
            console: silent, Date: { now: () => 1000 }, Math, Number,
            setTimeout: (fn: () => void) => { const id = prTid++; prTimers.push({ id, fn }); return id; },
            clearTimeout() { },
            $: () => ({ stop: () => ({ show() { overlayShows++; } }) }),
            defaultmapsettings: { gameOverStats: true, autoResp: false },
            _isExpandingLandClient: () => true,
            _rememberExpandingLandPlayerVisual() { }, _startExpandingLandDeathVisual() { },
            lmMbDeathMenuDue: () => true,
            _elDeathUiLockedUntil: 2000,
            legendmod: prConn
        };
        prCtx.window = prCtx;
        vm.createContext(prCtx);
        vm.runInContext('Object.assign(legendmod, {' + goMethod + '});', prCtx);
        (prConn as unknown as { _lmProtoGameOver(u: unknown, f: boolean, a: boolean): void })._lmProtoGameOver({ gameSessionStats: { finalMass: 50 } }, false, true);
        const prOldCb = prTimers[0]!;
        prConn._connectSeq = 2; prConn._lmLife = 2; prConn.socket = { id: 2 };
        prCtx._elGameOverStatsTimer = 99;
        const sentinelStats = { finalMass: 999 };
        prCtx._elPendingGameSessionStats = sentinelStats;
        prOldCb.fn();
        check('spawn RA-02-07b / POST-03: unified Game Over controller & _elGameOverStatsTimer preserve replacement handles across obsolete manual/auto/EL dismissal',
            mrOrig12s === 1 && mrAdoptOk && mrConn._gameOverDismissTimer === 99 && !mrModal1.removed && !mrModal2.removed &&
            prShown === 0 && prCtx._elGameOverStatsTimer === 99 && prCtx._elPendingGameSessionStats === sentinelStats,
            JSON.stringify({ mrOrig12s, mrAdoptOk, mrAfter: mrConn._gameOverDismissTimer, rm1: mrModal1.removed, rm2: mrModal2.removed, prShown, prTimer: prCtx._elGameOverStatsTimer }));
        const report = () => (prConn as unknown as { _lmProtoGameOver(u: unknown, f: boolean, a: boolean): void })._lmProtoGameOver({ gameSessionStats: { finalMass: 50 } }, false, true);
        prCtx.lmDeathScope = () => 'unit';
        prCtx._isExpandingLandClient = () => false;
        report();
        const immediateDispatched = prShown === 1 && overlayShows === 0;
        prCtx._isExpandingLandClient = () => true;
        prCtx.lmDeathScope = () => 'all';
        report();
        const delayed = prTimers[prTimers.length - 1]!;
        prCtx.lmDeathScope = () => 'unit';
        delayed.fn();
        check('#186 / MB-R03 partial multibox death: immediate and delayed showSessionStats run for gameStats event while overlays/modal stay suppressed while P2 lives',
            immediateDispatched && prShown === 2 && overlayShows === 0, JSON.stringify({ prShown, overlayShows }));
    }
})();

/* #146 regression tests for LM-B05..B07, B09, B12, B13, B18..B20, B26..B28 */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

    /* LM-B05: core.act, ws-actions, and spect unit-send refuse failed wire sends with false and emit 0 split events */
    {
        let splits = 0, recs = 0, lmSplits = 0;
        let wireOk = false;
        const sent: number[] = [];
        const b5Ctx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            Date, Math, ArrayBuffer, DataView, Uint8Array, Object, Array,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            LMEvents: { _has: () => true, emit: (n: string) => { if (n === 'split') splits++; } },
            _lmRecLive: true,
            _lmHooks: { emit: (n: string) => { if (n === 'splitSent') lmSplits++; } },
            _lmRecEv: (ty: string) => { if (ty === 'p') recs++; },
            lmSetFreeSpectate: (_c: unknown, v: boolean) => { (lm5 as { isFreeSpectate: boolean }).isFreeSpectate = !!v; },
            lmSendCipherSequence: (_lm: unknown, v: DataView) => { sent.push(v.getUint8(0)); return wireOk; },
            lmSendViewBytes: () => wireOk,
            Settings: {}, drawRender: {}, hotkeysSetup() { }, master: null, application: {}, lmRecSplitHold() { },
            LMGameTargets: null, spects: []
        };
        const lm5: Record<string, unknown> = {
            serverType: 'imsolo', isFreeSpectate: false, play: true, _connectSeq: 1,
            socket: { readyState: 1 }, isSocketOpen: () => true, sendPosition: () => 'sent',
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendMessage: (v: DataView) => { sent.push(v.getUint8(0)); return wireOk; }
        };
        b5Ctx.legendmod = b5Ctx.LM = b5Ctx.ogario = lm5;
        b5Ctx.core = {};
        b5Ctx.lmActiveUnit = () => ({ target: lm5, sock: lm5.socket, gen: 1, life: 1, lifeGen: 1, focus: 1, alive: true, transport: 'main' });
        b5Ctx.window = b5Ctx;
        vm.createContext(b5Ctx);
        vm.runInContext(rd('LMexpress/engine/core/world/ws-actions.js'), b5Ctx);
        vm.runInContext(rd('LMexpress/engine/core/boot/core-init.js'), b5Ctx);
        const coreApi = b5Ctx.core as { split(): boolean; doubleSplit(): boolean };
        const actObj = lm5 as { sendEject(): boolean; sendDoubleSplit(): boolean; sendFreeSpectate(): boolean; isFreeSpectate: boolean };
        const failSplit = coreApi.split(), failDbl = coreApi.doubleSplit(), failEj = actObj.sendEject();
        const failFree = actObj.sendFreeSpectate();
        const zeroBefore = splits === 0 && recs === 0 && lmSplits === 0 && !actObj.isFreeSpectate;
        wireOk = true;
        const okSplit = coreApi.split(), okDbl = coreApi.doubleSplit(), okFree = actObj.sendFreeSpectate();
        check('actions LM-B05 & LM-B06 (main): failed wire send returns false with 0 split events/state mutations; ok send returns true',
            failSplit === false && failDbl === false && failEj === false && failFree === false && zeroBefore &&
            okSplit === true && okDbl === true && okFree === true && actObj.isFreeSpectate === true && splits === 2 && recs === 2 && lmSplits === 2,
            JSON.stringify({ failSplit, failDbl, failEj, failFree, zeroBefore, okSplit, okDbl, okFree, splits, recs, lmSplits }));
    }
    {
        let uEmits = 0, uWire = false;
        const uCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Math, Object, Array,
            legendmod: { serverType: 'imsolo' }
        };
        uCtx.window = uCtx;
        vm.createContext(uCtx);
        const usSrc = rd('LMexpress/engine/spect/unit-send.js');
        const protoMethods = ['sendEject', 'sendSplit', '_usesMultiSplitOpcodes', 'sendDoubleSplit', 'sendTripleSplit', 'sendQuadSplit', 'sendPlayerFreeze',
            '_lmAimForAct', '_lmAimLined', '_lmAimHeld']
            .map((m) => sourceAst.symbols(usSrc, 'unit-send.js').members(m)).join(',\n');
        const unit = vm.runInContext('({' + protoMethods + '})', uCtx) as {
            sendEject(): boolean; sendSplit(): boolean; sendDoubleSplit(): boolean;
            _lmAimSend(): boolean; _lmEmitSplit(): void; sendAction(op: number): boolean;
        };
        /* the aim went out (#146 LM-B50: a split or feed goes only with its aim) */
        unit._lmAimSend = () => true;
        unit._lmEmitSplit = () => { uEmits++; };
        unit.sendAction = () => uWire;
        const uf1 = unit.sendSplit(), uf2 = unit.sendDoubleSplit(), uf3 = unit.sendEject();
        const zeroBefore = uEmits === 0;
        uWire = true;
        const uo1 = unit.sendSplit(), uo2 = unit.sendDoubleSplit();
        check('actions LM-B05 (unit-send): failed sendAction returns false without _lmEmitSplit; ok returns true',
            uf1 === false && uf2 === false && uf3 === false && zeroBefore && uo1 === true && uo2 === true && uEmits === 2,
            JSON.stringify({ uf1, uf2, uf3, zeroBefore, uo1, uo2, uEmits }));
    }

    /* LM-B06: changeSpectatorMode refuses state flip when sendFreeSpectate fails */
    {
        let spWire = false;
        /* free spectate on, follow on: a failed toggle must leave the follow on (the old code flipped the flags
         * first; from free spectate off the flip wrote the same value, so that start proved nothing) */
        const spObj = { player: false, staticX: null, isSpectateEnabled: true, isFreeSpectate: true, sendFreeSpectate() { if (!spWire) return false; this.isFreeSpectate = !this.isFreeSpectate; return true; } };
        const aCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Math, Object, Array, document: { getElementById: () => null },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            spects: [spObj], application: { spectatorFollow: true }, ogario: { spectatorFollow: true }
        };
        aCtx.window = aCtx;
        vm.createContext(aCtx);
        vm.runInContext(rd('LMexpress/engine/core/app/app-spectator-controls.js'), aCtx);
        const app = aCtx.application as { changeSpectatorMode(): void; spectatorFollow: boolean };
        app.changeSpectatorMode();
        const keptBefore = app.spectatorFollow === true && (aCtx.ogario as { spectatorFollow: boolean }).spectatorFollow === true;
        spWire = true;
        app.changeSpectatorMode();
        const toggledOff = app.spectatorFollow === false && spObj.isFreeSpectate === false;
        app.changeSpectatorMode();
        const updatedAfter = app.spectatorFollow === true && spObj.isFreeSpectate === true;
        check('spectator LM-B06: changeSpectatorMode leaves spectatorFollow intact if sendFreeSpectate returns false',
            keptBefore && updatedAfter && toggledOff, JSON.stringify({ keptBefore, updatedAfter, toggledOff }));
    }

    /* LM-B07: multibox login provider lock + Google conflict guard */
    {
        const mbLogJs = rd('LMexpress/engine/spect/mb-login.js');
        const moJs = rd('LMexpress/engine/master/master-oauth.js');
        const spawns: string[] = [], logins: string[] = [], toasts: string[] = [];
        const jwtPayload = Buffer.from(JSON.stringify({ sub: 'g-sub-1', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
        const gToken = 'eyJhbGciOiJub25lIn0.' + jwtPayload + '.sig';
        const u: Record<string, unknown> = {
            number: 2, _lmAccClick: 1, _lmPendProv: 'google', MultiTokenReady: (t: string, ty: number) => logins.push(ty + ':' + t),
            /* as sendAccessToken: a sent token marks the socket (accessTokenSent) */
            sendGplusToken: (t: string) => { logins.push('g:' + t); u.accessTokenSent = true; }, sendFbToken: (t: string) => { logins.push('f:' + t); u.accessTokenSent = true; },
            _lmSpawn: (w: string) => spawns.push(w), _lmPendBound: () => true, facebook2: '', google2: ''
        };
        const store: Record<string, string> = {};
        const mCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Object, Array, Date, Math, JSON, String, Number, Boolean,
            Uint8Array, atob, btoa, clearTimeout() { }, setTimeout() { return 1; },
            _lmDecodeJwtPayload: (tok: string) => JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString('utf8')),
            localStorage: { getItem: (k: string) => store[k] || null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem() { } },
            lmT: (k: string, a?: unknown[]) => k + (a ? ':' + a.join() : ''),
            _lmG1e: (s: unknown) => String(s),
            toastr: { warning: (s: string) => toasts.push(s), info: (s: string) => toasts.push(s) },
            document: { getElementById: () => null, head: { appendChild() { } }, createElement: () => ({}) },
            spects: [u], legendmod: { userID: '' }, LM: { userID: '' },
            MultiPending: u, MultiTokenReady: 0, master: { context: 'facebook', accessTokenGPlus: gToken, userID: 'p1-fb' }
        };
        mCtx.window = mCtx;
        vm.createContext(mCtx);
        vm.runInContext(mbLogJs, mCtx);
        const wrongReq = (mCtx.lmMbLoginReq as (p: string) => unknown)('facebook');
        const gReq = (mCtx.lmMbLoginReq as (p: string) => { id?: number } | null)('google');
        (mCtx.lmMbAccSave as (p: string, t: string) => unknown)('google', gToken);
        (mCtx.master as { context: string }).context = 'google';
        (mCtx.lmMbAccClickDone as (u: unknown) => void)(u);
        const blockedByGoogle = spawns.join() === 'hello' && logins.length === 0 && toasts.some((s) => s.indexOf('game2.mbAcc.taken:P1') >= 0);
        spawns.length = 0;
        u._lmAccClick = 1;
        mCtx.MultiPending = u;
        (mCtx.master as { context: string }).context = 'facebook';
        (mCtx.lmMbAccClickDone as (u: unknown) => void)(u);
        const allowedWithFb = spawns.length === 0 && logins.length === 1;
        const gapiGuardOk = /if\s*\(\s*gapiMultiReq\s*\)/.test(moJs) && !/MultiPending\s*\|\|\s*gapiMultiReq/.test(moJs);
        /* the saved-account notice clicked after P1 changed to Google: the unit plays as a guest with the
         * "taken: P1" notice, no Google popup (it stayed connected, never spawned and said nothing) */
        const endArgs: boolean[] = [];
        let gClicks = 0;
        const u7: Record<string, unknown> = Object.assign({}, u, {
            _lmPendId: 5, _lmLoginClick: 5, _lmAccClick: 5, _lmPendProv: 'google',
            _lmLoginEnd: (g: boolean) => { endArgs.push(g); return true; }
        });
        mCtx.MultiPending = u7;
        (mCtx.master as { context: string }).context = 'google';
        mCtx.document = { getElementById: (id: string) => (id === 'gplusLogin' ? { click() { gClicks++; } } : null), head: { appendChild() { } }, createElement: () => ({}) };
        mCtx._lmGoogleLoginReady = () => true;
        toasts.length = 0;
        const clicked7 = (mCtx.lmMbAccClick as (u: unknown, id: number, p: string) => boolean)(u7, 5, 'google');
        const reauthGuest = clicked7 === false && endArgs.join() === 'true' && gClicks === 0 && toasts.some((s) => s.indexOf('game2.mbAcc.taken:P1') >= 0);
        check('login LM-B07: lmMbLoginReq enforces pending provider, lmMbAccClickDone blocks Google conflict, master-oauth checks gapiMultiReq, a stale reauth click plays the unit as a guest',
            wrongReq === null && !!gReq && blockedByGoogle && allowedWithFb && gapiGuardOk && reauthGuest,
            JSON.stringify({ wrongReq, gReq: !!gReq, blockedByGoogle, allowedWithFb, gapiGuardOk, reauthGuest, endArgs, gClicks, spawns, logins, toasts }));
    }

    /* LM-B09: spect-controller ordinary ingame spectator requires open AND live main connection */
    {
        const scJs = rd('LMexpress/engine/core/spectator/spect-controller.js');
        /* the real _lmConnIs of ws-lifecycle.js ('live': handshaking, open, practice), not a stand-in */
        const connIsSrc = sourceAst.symbols(rd('LMexpress/engine/core/world/ws-lifecycle.js'), 'ws-lifecycle.js').members('_lmConnIs');
        let added = 0, sockOpen = false;
        const scCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Math, Object, Array,
            spects: [] as unknown[], lmFmGrid: () => [], lmMbCanRunFullMap: () => ({ ok: true }),
            lmFollowPlans: () => [], lmSetSpecMode(m: string) { scCtx.lmSpecMode = m; }, lmSpecMode: 'off',
            lmSpects: { retain(fn: (s: unknown) => boolean) { const arr = scCtx.spects as unknown[]; for (let i = arr.length - 1; i >= 0; i--) if (!fn(arr[i])) arr.splice(i, 1); } },
            _lmSpecKeepOwn: () => true, _lmSpecKeepUnits: () => true, _lmSpecClose() { },
            addSpectator() { added++; (scCtx.spects as unknown[]).push({ player: false, tile: null }); return true; },
            lmReplayActive: () => false, lmReplayPlaybackPaused: () => false,
            defaultmapsettings: {}, application: {}, toastr: { info() { }, warning() { } },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            legendmod: {
                ws: 'wss://eu.arena:443', serverType: 'agario', play: false,
                isSocketOpen: () => sockOpen,
                _lmConnState: 'closed',
                addSpect() { return (this as { _lmSpecReconcile(): number })._lmSpecReconcile(); },
                disableFullSpectator() { }
            }
        };
        scCtx.window = scCtx;
        vm.createContext(scCtx);
        vm.runInContext(scJs, scCtx);
        vm.runInContext('window._lmMergeDescriptors(legendmod, {' + connIsSrc + '});', scCtx);
        const lmSc = scCtx.legendmod as { _lmSpecSetMode(m: string): void; _lmSpecReconcile(): void; _lmConnState: string };
        lmSc._lmSpecSetMode('ingame');
        lmSc._lmSpecReconcile();
        const blockedClosed = added === 0;
        /* a socket of the old connection still open while the new one connects: not live */
        sockOpen = true; lmSc._lmConnState = 'connecting';
        lmSc._lmSpecReconcile();
        const blockedConnecting = added === 0;
        lmSc._lmConnState = 'reconnect-wait';
        lmSc._lmSpecReconcile();
        const blockedWait = added === 0;
        lmSc._lmConnState = 'handshaking';
        lmSc._lmSpecReconcile();
        const openedWhenLive = added === 1;
        lmSc._lmConnState = 'open';
        lmSc._lmSpecReconcile();
        const once = added === 1;
        check('spectator LM-B09: ordinary ingame spectator stays closed while disconnected or not live and opens once when the main connection is live',
            blockedClosed && blockedConnecting && blockedWait && openedWhenLive && once, JSON.stringify({ blockedClosed, blockedConnecting, blockedWait, openedWhenLive, once, added }));
    }

    /* LM-B12, LM-B20, RA-04-02: empty / rejected / ignored inbound messages never cancel handshake watchdog or advance lastValidPacket (real ws-packet-guard handleMessage) */
    {
        const recJs = rd('LMexpress/engine/core/world/ws-receive.js');
        const guardJs = rd('LMexpress/engine/core/world/ws-packet-guard.js');
        const pdJs = rd('LMexpress/engine/core/world/packet-dispatcher.js');
        const ctrs: Record<string, number> = {};
        let cleared = 0, rxCalls = 0, handleCalls = 0, nowMs = 20000;
        const r12Ctx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date: { now: () => nowMs }, Math, ArrayBuffer, DataView, Uint8Array, Uint16Array, Object, Array, TextDecoder, RangeError,
            performance: { now: () => 1000 },
            setTimeout: () => 0,
            clearTimeout() { cleared++; },
            lmCounters: { inc: (k: string) => { ctrs[k] = (ctrs[k] || 0) + 1; } },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmProtocolAdapterFor: () => ({ onMessage(_lm: unknown, ev: { data: ArrayBuffer }) { (r12Lm as { handleMessage(d: DataView): void }).handleMessage(new DataView(ev.data)); } }),
            legendmod: null, LM: null, ogario: null, application: {}, drawRender: {}, core: {}, master: {}, LMEvents: { _has: () => false }, defaultmapsettings: {}, _lmRecLive: false,
            _lmIsRecording: () => false, _lmRecPush() { }
        };
        const r12Lm: Record<string, unknown> = {
            serverType: 'agario', socket: { readyState: 1 }, _connectSeq: 1, _lmConnWatchTimer: 99, _lmConnState: 'handshaking',
            _lmBadPktN: 0, _lmIgnPktN: 0, _lmAbortedPktN: 0, _lmWuBadN: 0, lastValidPacket: 123, _lmND: { msgAt: 0 },
            _lmConnRx() { rxCalls++; r12Lm._lmConnState = 'open'; },
            onMobileData() { }
        };
        r12Ctx.legendmod = r12Ctx.LM = r12Ctx.ogario = r12Lm;
        r12Ctx.window = r12Ctx;
        vm.createContext(r12Ctx);
        vm.runInContext(pdJs + '\n' + recJs + '\n' + guardJs, r12Ctx);
        r12Lm._lmOp18 = () => { handleCalls++; };
        const onMsg = (r12Lm as { onMessage(m: { data: ArrayBuffer }): void }).onMessage.bind(r12Lm);
        onMsg({ data: new ArrayBuffer(0) });
        const afterEmpty = cleared === 0 && rxCalls === 0 && r12Lm._lmConnWatchTimer === 99 && r12Lm.lastValidPacket === 123;
        onMsg({ data: new Uint8Array([239]).buffer }); /* unknown opcode -> ignored */
        onMsg({ data: new Uint8Array([250]).buffer }); /* unsupported opcode -> ignored */
        onMsg({ data: new Uint8Array([102]).buffer }); /* truncated 102 -> rejected */
        onMsg({ data: new Uint8Array([160, 1]).buffer }); /* malformed 160 -> rejected */
        /* B20: malformed longer 102 ([102, 255], [102, 255, 255]) throwing in decodeMobileData also rejects via _lmRejectPkt */
        r12Ctx.decodeMobileData = () => { throw new Error('bad protobuf'); };
        const pdAccJs = rd('LMexpress/engine/core/world/proto-account.js');
        vm.runInContext(pdAccJs, r12Ctx);
        r12Lm._lmProtoEpoch = 1;
        onMsg({ data: new Uint8Array([102, 255]).buffer });
        onMsg({ data: new Uint8Array([102, 255, 255]).buffer });
        const afterBad = cleared === 0 && rxCalls === 0 && r12Lm._lmConnWatchTimer === 99 &&
            (r12Lm._lmIgnPktN as number) >= 2 && (r12Lm._lmBadPktN as number) >= 4 && r12Lm.lastValidPacket === 123;
        onMsg({ data: new Uint8Array([18]).buffer });
        const afterValid = cleared === 1 && rxCalls === 1 && r12Lm._lmConnWatchTimer === null && r12Lm._lmConnState === 'open' &&
            handleCalls === 1 && r12Lm.lastValidPacket === 20000;
        /* RA-04-02: a handler that connects again synchronously (opcode 85's bots auto-respawn, a script hook):
         * neither the replacement's watchdog nor its lastValidPacket is stamped by the retiring message */
        nowMs = 30000;
        r12Lm._connectSeq = 1; r12Lm.socket = { readyState: 1 }; r12Lm._lmConnState = 'handshaking'; r12Lm._lmConnWatchTimer = 99; r12Lm.lastValidPacket = 123;
        r12Lm._lmOp18 = () => {
            r12Lm._connectSeq = 2; r12Lm.socket = { readyState: 0 };
            r12Lm._lmConnWatchTimer = 55; r12Lm._lmConnState = 'connecting'; r12Lm.lastValidPacket = 0;
        };
        onMsg({ data: new Uint8Array([18]).buffer });
        const reentryKept = cleared === 1 && rxCalls === 1 && r12Lm._lmConnWatchTimer === 55 && r12Lm._lmConnState === 'connecting' && r12Lm.lastValidPacket === 0;
        check('handshake LM-B12, LM-B20 & RA-04-02: real handleMessage keeps lastValidPacket and watchdog untouched across empty, unknown, malformed and generation-replacing messages',
            afterEmpty && afterBad && afterValid && reentryKept, JSON.stringify({ afterEmpty, afterBad, afterValid, reentryKept, cleared, rxCalls, ign: r12Lm._lmIgnPktN, bad: r12Lm._lmBadPktN, lastValid: r12Lm.lastValidPacket }));
    }

    /* RA-04-04, RA-04-04-R1, RA-04-04-R2: Sigmally & Senpa enforce ArrayBuffer contract, reject invalid borders/layouts and report ignored opcodes before clearing watchdog */
    {
        const mbJs = rd('LMexpress/engine/core/world/map-bounds.js');
        const sigJs = rd('LMexpress/engine/core/protocols/sigmally.js');
        const spJs = rd('LMexpress/engine/core/protocols/senpa.js');
        const recJs = rd('LMexpress/engine/core/world/ws-receive.js');
        const guardJs = rd('LMexpress/engine/core/world/ws-packet-guard.js');
        let cleared = 0, rxCalls = 0, sentAuth = 0, sigCloses = 0;
        const aCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Math, ArrayBuffer, DataView, Uint8Array, Uint16Array, Number, Object, Array, String, TextDecoder, RangeError,
            performance: { now: () => 1000 },
            setTimeout: () => 0,
            clearTimeout() { cleared++; },
            lmCounters: { inc() { } },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmProtocolAdapters: {} as Record<string, { onMessage(c: unknown, m: { data: unknown }): void }>,
            lmProtocolAdapterFor: (c: { serverType: string }) => (aCtx.lmProtocolAdapters as Record<string, { onMessage(c: unknown, m: { data: unknown }): void }>)[c.serverType],
            LMEvents: { _has: () => false, emit() { } }, ogario: {}, application: {}, drawRender: {}, core: {}, master: {}, userBots: { startedBots: false },
            defaultmapsettings: {}, _lmHooks: null
        };
        const sock = { readyState: 1, send() { sentAuth++; }, close() { sigCloses++; } };
        const conn: Record<string, unknown> = {
            serverType: 'sigmally', socket: sock, _connectSeq: 1, _lmConnWatchTimer: 11, _lmConnState: 'handshaking',
            _lmBadPktN: 0, _lmIgnPktN: 0, _lmAbortedPktN: 0, _lmWuBadN: 0, _lmND: { msgAt: 0 },
            sigHandshakeDone: true, sigOpcodeMapInverse: Uint8Array.from({ length: 256 }, (_, i) => i),
            vector: [[0, 0]], vnr: 0, viewX: 0, viewY: 0, viewXTrue: 0, viewYTrue: 0, play: true,
            setMapOffset() { },
            addSpect() { },
            _lmConnRx() { rxCalls++; conn._lmConnState = 'open'; }
        };
        aCtx.legendmod = aCtx.LM = conn;
        aCtx.window = aCtx;
        vm.createContext(aCtx);
        vm.runInContext(mbJs + '\n' + recJs + '\n' + guardJs + '\n' + sigJs + '\n' + spJs, aCtx);
        const onMsg = (conn as { onMessage(m: { data: unknown }): void }).onMessage.bind(conn);

        /* Sigmally: text "abc", Uint16Array([199]), unknown opcode 199, and 4 invalid opcode64 borders must preserve watchdog 11 */
        onMsg({ data: 'abc' });
        onMsg({ data: new Uint16Array([199]) });
        onMsg({ data: new DataView(new ArrayBuffer(1)) });
        onMsg({ data: new ArrayBuffer(0) });
        onMsg({ data: new Uint8Array([199]).buffer });
        const mkBorder = (a: number, b: number, c: number, d: number): ArrayBuffer => {
            const dv = new DataView(new ArrayBuffer(33));
            dv.setUint8(0, 64); dv.setFloat64(1, a, true); dv.setFloat64(9, b, true); dv.setFloat64(17, c, true); dv.setFloat64(25, d, true);
            return dv.buffer;
        };
        onMsg({ data: mkBorder(NaN, 0, 100, 100) });
        onMsg({ data: mkBorder(100, 0, 50, 100) });
        onMsg({ data: mkBorder(-1e308, -100, 1e308, 100) });
        onMsg({ data: mkBorder(-1e308, 0, -9.7e307, 100) });
        const sigPreserved = cleared === 0 && rxCalls === 0 && conn._lmConnWatchTimer === 11 && conn._lmConnState === 'handshaking' &&
            (conn._lmBadPktN as number) === 4 && (conn._lmIgnPktN as number) >= 5;

        /* Senpa (RA-04-04 & R1/R2): text/Uint16Array([8])/unknown 199/worldSize=0 init & resize/truncated [23] while play=true keep watchdog 11 and block auth/clientID */
        conn.serverType = 'senpa';
        conn._senpaMyClientID = 999;
        conn._senpaAuthSent = false;
        onMsg({ data: 'abc' });
        onMsg({ data: new Uint16Array([8]) }); /* R2: element view must NOT trigger auth opcode 8! */
        onMsg({ data: new Uint8Array([199]).buffer });
        const init0 = new DataView(new ArrayBuffer(8));
        init0.setUint8(0, 0); init0.setUint32(1, 0, true); init0.setUint16(5, 5, true); init0.setUint8(7, 0);
        onMsg({ data: init0.buffer }); /* R1: worldSize=0 init must reject without setting _senpaMyClientID=5 or sending auth */
        const resz0 = new DataView(new ArrayBuffer(5));
        resz0.setUint8(0, 1); resz0.setUint32(1, 0, true);
        onMsg({ data: resz0.buffer });
        conn.play = true;
        onMsg({ data: new Uint8Array([23]).buffer }); /* R1: truncated [23] while playing must reject */
        const senpaBlockedBad = cleared === 0 && rxCalls === 0 && conn._lmConnWatchTimer === 11 &&
            conn._senpaMyClientID === 999 && sentAuth === 0 && (conn._lmBadPktN as number) === 7 && sigCloses === 0;

        /* Valid Senpa Init control (worldSize=14142, clientID=5) accepts, sets clientID=5, sends auth once, and clears watchdog */
        const initOk = new DataView(new ArrayBuffer(8));
        initOk.setUint8(0, 0); initOk.setUint32(1, 14142, true); initOk.setUint16(5, 5, true); initOk.setUint8(7, 0);
        onMsg({ data: initOk.buffer });
        const senpaValidCtrl = cleared === 1 && rxCalls === 1 && conn._lmConnWatchTimer === null && conn._lmConnState === 'open' &&
            conn._senpaMyClientID === 5 && sentAuth === 1;

        check('handshake RA-04-04 & R1/R2: Sigmally & Senpa reject invalid borders/init-zero/truncated-23, enforce ArrayBuffer contract and keep watchdog until valid frame',
            sigPreserved && senpaBlockedBad && senpaValidCtrl,
            JSON.stringify({ sigPreserved, senpaBlockedBad, senpaValidCtrl, cleared, rxCalls, sentAuth, clientID: conn._senpaMyClientID, bad: conn._lmBadPktN, ign: conn._lmIgnPktN }));
    }

    /* LM-B13: agario / legacy / raga adapters keep connectionOpened=false when mandatory sends fail */
    {
        const agJs = rd('LMexpress/engine/core/protocols/agario.js');
        let sendOk = false;
        const aCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Math, ArrayBuffer, DataView, Uint8Array, Object,
            setInterval: () => 1, ReqPing() { }, gameBots: { protocolVersion: 0, clientVersion: 0 }, master: { protocolVersion: 22 },
            customProtol: 5, customClient: 1, legendmod: { ws: 'wss://eu.arena' }
        };
        aCtx.window = aCtx;
        vm.createContext(aCtx);
        vm.runInContext(agJs, aCtx);
        const adps = aCtx.lmProtocolAdapters as Record<string, { onOpen(c: Record<string, unknown>): void }>;
        const mkConn = () => ({
            protocolVersion: 22, clientVersion: 31200, connectionOpened: false, _connectSeq: 1, _lmND: { seq: 1 }, pingInterval: 0,
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendMessage: () => sendOk
        });
        const ca = mkConn(), cl = mkConn(), cr = mkConn();
        adps.agario.onOpen(ca); adps.legacy.onOpen(cl); adps.raga.onOpen(cr);
        const stayedClosed = !ca.connectionOpened && !cl.connectionOpened && !cr.connectionOpened;
        sendOk = true;
        const ca2 = mkConn(), cl2 = mkConn(), cr2 = mkConn();
        adps.agario.onOpen(ca2); adps.legacy.onOpen(cl2); adps.raga.onOpen(cr2);
        const openedOk = ca2.connectionOpened && cl2.connectionOpened && cr2.connectionOpened;
        check('handshake LM-B13: agario, legacy, and raga adapters do not mark connectionOpened when mandatory sends fail',
            stayedClosed && openedOk, JSON.stringify({ stayedClosed, openedOk }));
    }

    /* LM-B18 & LM-B19: stale opcode 85/86 captcha binding + replayQuiet suppresses spawn/reset live side effects */
    {
        const pdJs = rd('LMexpress/engine/core/world/packet-dispatcher.js');
        const aaJs = rd('LMexpress/engine/core/world/ws-aim-auth.js');
        const ctrs: Record<string, number> = {};
        const sideFx: string[] = [];
        const sentOps: number[] = [];
        const pdCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Math, ArrayBuffer, DataView, Uint8Array, Object, Array, TextDecoder,
            _lmReplayQuiet: 0, $: () => ({ val: () => '' }),
            consoleMsgLM: '', smartbotslimited: false, agarCaptcha: { requestCaptcha() { } },
            lmOpcodeReaders: { ownCell32: (d: DataView, s: number) => (d.byteLength >= s + 4 ? d.getUint32(s, true) : null) },
            lmCounters: { inc: (k: string) => { ctrs[k] = (ctrs[k] || 0) + 1; } },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            handleReCaptcha() { sideFx.push('captcha'); },
            userBots: { startedBots: true, isAlive: true },
            connectionBots: { send(x: unknown) { sideFx.push('bots:' + JSON.stringify(x)); } },
            lmElHideStartOverlay() { },
            application: { hideMenu() { sideFx.push('hideMenu'); }, onPlayerSpawn() { sideFx.push('onSpawn'); }, showMenu() { sideFx.push('showMenu'); }, play: false },
            ogario: { play: false, playerNick: '' },
            LMEvents: { _has: () => true, emit(n: string) { sideFx.push('ev:' + n); } },
            legendmod: null, LM: null, drawRender: {}, core: {}, defaultmapsettings: {}
        };
        const pdLm: Record<string, unknown> = {
            _connectSeq: 1, socket: { readyState: 1 }, serverType: 'agario', play: false, isFreeSpectate: false, playerCellIDs: [],
            indexedCells: {}, playerNick: '', checkNick: '', clientKey: 7, isSocketOpen: () => true,
            _lmSpawnEndsSpectate() { }, _lmResetSpawnWait() { }, flushCellsData() { }, onPlayerDeath() { },
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendMessage: (v: DataView) => { sentOps.push(v.getUint8(0)); return true; }
        };
        pdCtx.legendmod = pdCtx.LM = pdLm;
        pdCtx.window = pdCtx;
        vm.createContext(pdCtx);
        vm.runInContext(pdJs + '\n' + aaJs, pdCtx);
        const lma = pdLm as {
            _lmOp85(dv: DataView): void; sendRecaptcha(t: string): void;
            _lmOp32(dv: DataView): void; _lmOp21(): void;
        };
        lma._lmOp85(new DataView(new Uint8Array([85, 107, 101, 121, 0]).buffer));
        pdLm._connectSeq = 2; /* Reconnect invalidated opcode 85 session */
        lma.sendRecaptcha('staleTok');
        /* Repeated callback on already-settled stale v2 must still reject even on second call */
        lma.sendRecaptcha('staleTokRepeat');
        const rejectedStale = sentOps.length === 0 && (ctrs.obsoleteAsyncProto || 0) === 2;
        lma._lmOp85(new DataView(new Uint8Array([85, 107, 101, 121, 0]).buffer));
        lma.sendRecaptcha('freshTok');
        const acceptedFresh = sentOps.length === 1 && sentOps[0] === 86;

        /* Overlapping A -> B challenge: real CaptchaRouter binds ticket/onToken so late A token never hijacks B */
        const capJs = rd('LMexpress/engine/captcha.js');
        let onRenderCap: ((t: string) => void) | null = null;
        const capTimers: Array<() => void> = [];
        const reqFails: string[] = [];
        const sentB18: number[] = [];
        const capCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Math, Object, Array, DataView, ArrayBuffer, Uint8Array, TextDecoder,
            Promise, setTimeout(fn: () => void) { capTimers.push(fn); return capTimers.length; },
            clearTimeout() { },
            document: { getElementById: () => ({ style: { display: '' } }), head: { appendChild() { } }, createElement: () => ({}) },
            $: () => ({ val: () => '' }),
            lmT: (k: string) => k, consoleMsgLM: '', smartbotslimited: false, _lmReplayQuiet: 0,
            grecaptcha: { reset() { }, render(_id: string, opts: { callback: (t: string) => void }) { onRenderCap = opts.callback; return 1; } },
            lmOpcodeReaders: { ownCell32: () => null },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmCounters: { inc: (k: string) => { ctrs[k] = (ctrs[k] || 0) + 1; } },
            legendmod: null, LM: null, ogario: null, application: {}, drawRender: {}, LMEvents: { _has: () => false }, defaultmapsettings: {}
        };
        const capLm: Record<string, unknown> = {
            _connectSeq: 1, socket: { id: 'A', readyState: 1 }, serverType: 'agario', play: false,
            isSocketOpen: () => true,
            createView: (n: number) => new DataView(new ArrayBuffer(n)),
            sendMessage: (v: DataView) => { sentB18.push(v.getUint8(0)); return true; }
        };
        capCtx.legendmod = capCtx.LM = capCtx.ogario = capLm;
        capCtx.core = { recaptchaResponse: (tok: string) => { (capLm as { sendRecaptcha(t: string): void }).sendRecaptcha(tok); } };
        capCtx.window = capCtx;
        vm.createContext(capCtx);
        vm.runInContext(capJs + '\n' + pdJs + '\n' + aaJs, capCtx);
        /* Trigger socket A request, capture its bound onToken before B overwrites active challenge */
        let hookDoneCb: ((ok: boolean) => void) | null = (ok) => reqFails.push('A:' + ok);
        (capCtx._lmHooks as unknown) = { emit(_n: string, q: { done: unknown }) { q.done = hookDoneCb; } };
        const acRouter = capCtx.agarCaptcha as { requestCaptcha(f?: () => void, t?: (tok: string) => void): boolean; load(): void };
        const origReqCap = acRouter.requestCaptcha;
        const capturedTokens: Array<((tok: string) => void) | undefined> = [];
        acRouter.requestCaptcha = function (onFail?: () => void, onTok?: (tok: string) => void) {
            capturedTokens.push(onTok);
            return origReqCap(onFail, onTok);
        };
        (capLm as { _lmOp85(dv: DataView): void })._lmOp85(new DataView(new Uint8Array([85, 1]).buffer));
        /* Switch to B and open B's challenge while A was still pending */
        capLm._connectSeq = 2; capLm.socket = { id: 'B', readyState: 1 };
        hookDoneCb = (ok) => reqFails.push('B:' + ok);
        (capCtx.myCaptcha as { ready: boolean }).ready = true;
        acRouter.load = () => { };
        (capLm as { _lmOp85(dv: DataView): void })._lmOp85(new DataView(new Uint8Array([85, 2]).buffer));
        /* Fire A's bound onToken callback after B opened, and repeated onRender */
        if (capturedTokens[0]) capturedTokens[0]('lateA');
        const aBlockedOnB = sentB18.length === 0;
        const callOnRender = onRenderCap as ((t: string) => void) | null;
        if (callOnRender) {
            callOnRender('tokenB');
            callOnRender('tokenB-repeat');
        }
        const bSingleSend = sentB18.length === 1 && sentB18[0] === 86 && reqFails.join() === 'B:true';

        /* a second request while the v2 library is still loading: the one wait renders it when the library
         * comes, or fails it (its onFail) when it never does; ending the wait on the newer ticket left that
         * request with neither (real captcha.js) */
        const v2Wait = (loadAfter: number) => {
            const timers: Array<() => void> = [], fails: string[] = [], renders: string[] = [];
            const wCtx: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { } }, Object, Array, Math, Date,
                setTimeout(fn: () => void) { timers.push(fn); return timers.length; }, clearTimeout() { },
                document: { getElementById: () => ({ style: { display: '' } }) },
                grecaptcha: { render() { renders.push('render'); return 1; } },
                lmT: (k: string) => k, toastr: { error() { } }, lmReopenMenu() { }
            };
            wCtx.window = wCtx;
            vm.createContext(wCtx);
            vm.runInContext(capJs, wCtx);
            const router = wCtx.agarCaptcha as { requestCaptcha(f?: () => void, t?: (tok: string) => void): boolean };
            router.requestCaptcha(() => fails.push('A'), () => { });
            router.requestCaptcha(() => fails.push('B'), () => { });
            for (let i = 0; i < 20 && timers.length; i++) {
                if (i === loadAfter) (wCtx.myCaptcha as { ready: boolean }).ready = true;
                timers.shift()!();
            }
            return { renders: renders.length, fails: fails.join() };
        };
        const v2Loaded = v2Wait(3), v2Never = v2Wait(-1);
        const v2WaitOk = v2Loaded.renders === 1 && v2Loaded.fails === '' && v2Never.renders === 0 && v2Never.fails === 'B';
        check('captcha LM-B18: a v2 request made while the library loads is rendered when it loads, or failed when it never does',
            v2WaitOk, JSON.stringify({ v2Loaded, v2Never }));

        /* LM-B19: replayQuiet suppresses spawn / op21 live UI & bot side effects */
        sideFx.length = 0;
        pdCtx._lmReplayQuiet = 1;
        lma._lmOp32(new DataView(new Uint8Array([32, 5, 0, 0, 0]).buffer));
        pdLm.serverType = 'imsolo';
        lma._lmOp21();
        const quietClean = sideFx.length === 0 && (pdCtx.userBots as { isAlive: boolean }).isAlive === true;
        pdCtx._lmReplayQuiet = 0;
        check('captcha/replay LM-B18 & LM-B19: stale/overlapping/repeated v2 captcha token rejected; _lmReplayQuiet suppresses op32/op21 live side effects',
            rejectedStale && acceptedFresh && aBlockedOnB && bSingleSend && quietClean,
            JSON.stringify({ rejectedStale, acceptedFresh, aBlockedOnB, bSingleSend, sentB18, reqFails, quietClean, sideFx, sentOps, ctrs }));

        /* #146 RA-02-01, RA-02-02, RA-02-04, RA-02-05: spawnAcked / v2 widget / v3 concurrent / v2 dead-load isolation */
        {
            /* RA-02-01: synchronous spawnAcked subscriber replaces legendmod/socket/seq -> stops onPlayerSpawn & bots */
            const spFx: string[] = [];
            const spLmA: Record<string, unknown> = {
                _connectSeq: 1, socket: { id: 'A' }, play: false, playerCellIDs: [], indexedCells: {},
                _lmSpawnEndsSpectate() { spFx.push('endsSpec'); }
            };
            const spLmB: Record<string, unknown> = { _connectSeq: 2, socket: { id: 'B' }, play: false };
            const spCtx: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { } }, Date, Math, ArrayBuffer, DataView, Uint8Array, Object, Array,
                _lmReplayQuiet: 0, _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                lmOpcodeReaders: { ownCell32: (d: DataView, s: number) => d.getUint32(s, true) },
                userBots: { startedBots: true, isAlive: false },
                connectionBots: { send() { spFx.push('botsSend'); } },
                application: {
                    hideMenu() { spFx.push('hideMenu'); },
                    onPlayerSpawn() { spFx.push('onSpawn'); }
                },
                _lmHooks: {
                    emit(ev: string) {
                        spFx.push('hook:' + ev);
                        spCtx.legendmod = spLmB;
                    }
                },
                legendmod: spLmA, LM: spLmA, ogario: spLmA, core: {}, defaultmapsettings: {}
            };
            spCtx.window = spCtx;
            vm.createContext(spCtx);
            vm.runInContext(pdJs, spCtx);
            (spLmA as { _lmOp32(d: DataView): void })._lmOp32(new DataView(new Uint8Array([32, 9, 0, 0, 0]).buffer));
            check('#146 RA-02-01: connection replacement during spawnAcked hook skips onPlayerSpawn and bots live mark on B',
                spFx.indexOf('onSpawn') === -1 && spFx.indexOf('botsSend') === -1 &&
                (spCtx.userBots as { isAlive: boolean }).isAlive === false && spLmB.play === false,
                JSON.stringify({ spFx, alive: (spCtx.userBots as { isAlive: boolean }).isAlive, playB: spLmB.play }));

            /* RA-02-02: DOM widget isolation binds grecaptcha callback per request even when A already rendered */
            const regCbs: Array<(t: string) => void> = [];
            const ops22: number[] = [];
            const fails22: string[] = [];
            let childCount = 0;
            const hostEl = { style: { display: '' }, textContent: '', appendChild() { childCount++; } };
            const r22Ctx: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { } }, Date, Math, Object, Array, DataView, ArrayBuffer, Uint8Array, TextDecoder,
                Promise, setTimeout: () => 0, clearTimeout() { },
                document: {
                    getElementById: () => hostEl, head: { appendChild() { } },
                    createElement: () => ({ id: 'slot-' + (++childCount) })
                },
                $: () => ({ val: () => '' }),
                lmT: (k: string) => k, consoleMsgLM: '', smartbotslimited: false, _lmReplayQuiet: 0,
                grecaptcha: { reset() { }, render(_tgt: unknown, opts: { callback: (t: string) => void }) { regCbs.push(opts.callback); return regCbs.length; } },
                lmOpcodeReaders: { ownCell32: () => null },
                _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                lmCounters: { inc() { } },
                application: {}, drawRender: {}, LMEvents: { _has: () => false }, defaultmapsettings: {}
            };
            const r22Lm: Record<string, unknown> = {
                _connectSeq: 1, socket: { id: 'A' }, serverType: 'agario', play: false, isSocketOpen: () => true,
                createView: (n: number) => new DataView(new ArrayBuffer(n)),
                sendMessage: (v: DataView) => { ops22.push(v.getUint8(0)); return true; }
            };
            r22Ctx.legendmod = r22Ctx.LM = r22Ctx.ogario = r22Lm;
            r22Ctx.core = { recaptchaResponse: (t: string) => { (r22Lm as { sendRecaptcha(x: string): void }).sendRecaptcha(t); } };
            r22Ctx.window = r22Ctx;
            vm.createContext(r22Ctx);
            vm.runInContext(capJs + '\n' + pdJs + '\n' + aaJs, r22Ctx);
            (r22Ctx.myCaptcha as { ready: boolean }).ready = true;
            let curDone22: (ok: boolean) => void = (ok) => fails22.push('A:' + ok);
            (r22Ctx._lmHooks as unknown) = { emit(_n: string, q: { done: unknown }) { q.done = curDone22; } };
            (r22Lm as { _lmOp85(d: DataView): void })._lmOp85(new DataView(new Uint8Array([85, 1]).buffer));
            r22Lm._connectSeq = 2; r22Lm.socket = { id: 'B' };
            curDone22 = (ok) => fails22.push('B:' + ok);
            (r22Lm as { _lmOp85(d: DataView): void })._lmOp85(new DataView(new Uint8Array([85, 2]).buffer));
            regCbs[0]!('lateWidgetA');
            const ignoredLateWidget = ops22.length === 0 && fails22.length === 0;
            regCbs[1]!('freshWidgetB');
            check('#146 RA-02-02: captured A widget callback cannot hijack newer B widget challenge',
                regCbs.length === 2 && ignoredLateWidget && ops22.join() === '86' && fails22.join() === 'B:true',
                JSON.stringify({ cbs: regCbs.length, ignoredLateWidget, ops22, fails22 }));

            /* RA-02-04: concurrent v3 opcode 87 challenges A and B on same socket/seq -> A cannot release B */
            const v3Cbs: Array<(tok: string) => void> = [];
            const v3Sends: number[] = [];
            const v3Auth: string[] = [];
            let seq87 = 0;
            const v3Lm: Record<string, unknown> = {
                _connectSeq: 1, socket: { id: 'same' }, ws: 'wss://ffa.agar.io', serverType: 'agario',
                createView: (n: number) => new DataView(new ArrayBuffer(n)),
                sendMessage: (v: DataView) => { v3Sends.push(v.getUint8(0)); return true; }
            };
            const v3Ctx: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { } }, Date, Math, ArrayBuffer, DataView, Uint8Array, Object, Array,
                _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                lmCounters: { inc() { } },
                agarCaptcha: { requestCaptchaV3(_t: string, cb: (tok: string) => void) { v3Cbs.push(cb); } },
                _lmHooks: { emit(_n: string, q: { done: unknown }) { const id = ++seq87; q.done = (ok: boolean) => v3Auth.push(id + ':' + ok); } },
                legendmod: v3Lm, LM: v3Lm, ogario: v3Lm, application: {}, drawRender: {}, defaultmapsettings: {}
            };
            v3Ctx.window = v3Ctx;
            vm.createContext(v3Ctx);
            vm.runInContext(pdJs, v3Ctx);
            (v3Lm as { _lmOp87(d: DataView): void })._lmOp87(new DataView(new Uint8Array([87, 1]).buffer));
            (v3Lm as { _lmOp87(d: DataView): void })._lmOp87(new DataView(new Uint8Array([87, 2]).buffer));
            v3Cbs[0]!('stale-v3-A');
            const heldWhilePending = v3Sends.length === 0 && v3Auth.length === 0;
            v3Cbs[1]!('fresh-v3-B');
            check('#146 RA-02-04: newer v3 challenge supersedes prior same-socket v3 challenge before opcode 88 / Quick Respawn release',
                heldWhilePending && v3Sends.join() === '88' && v3Auth.join() === '2:true',
                JSON.stringify({ heldWhilePending, v3Sends, v3Auth }));

            /* RA-02-05: obsolete v2 waiting for SDK load stops cleanly when replaced/dead without toast or menu reopen */
            const waitTimers: Array<() => void> = [];
            let waitErrors = 0, waitReopens = 0, aliveA = true;
            const w25Ctx: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { } }, Object, Array, Math, Date,
                setTimeout(fn: () => void) { waitTimers.push(fn); return waitTimers.length; }, clearTimeout() { },
                document: { getElementById: () => ({ style: { display: '' } }) },
                grecaptcha: { render() { return 1; } },
                lmT: (k: string) => k, toastr: { error() { waitErrors++; } }, lmReopenMenu() { waitReopens++; }
            };
            w25Ctx.window = w25Ctx;
            vm.createContext(w25Ctx);
            vm.runInContext(capJs, w25Ctx);
            let failCalledA = false;
            (w25Ctx.agarCaptcha as { requestCaptcha(f: () => void, t: () => void, a: () => boolean): void })
                .requestCaptcha(() => { failCalledA = true; }, () => { }, () => aliveA);
            aliveA = false; // replaced with dead session B before SDK loads or poll expires
            for (let k = 0; k < 20 && waitTimers.length; k++) waitTimers.shift()!();
            check('#146 RA-02-05: obsolete v2 loading wait drops silently on dead session replacement (no error toast or menu reopen)',
                !failCalledA && waitErrors === 0 && waitReopens === 0 && waitTimers.length === 0,
                JSON.stringify({ failCalledA, waitErrors, waitReopens, leftTimers: waitTimers.length }));
        }
    }

    /* LM-B26, LM-B27, LM-B28: async 102 replay context restore + global inflate waiter cap/eviction + delayed type 62 account isolation */
    pending.push((async () => {
        const npJs = rd('LMexpress/engine/core/world/native-proto.js');
        const paJs = rd('LMexpress/engine/core/world/proto-account.js');
        const prJs = rd('LMexpress/engine/core/world/proto-arena.js');
        const npCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date, Math, Error, Promise, Uint8Array, Array, Object,
            Number, String, Boolean, isFinite,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            _lmReplayQuiet: 0, _lmRpAt: -1, _lmRpSess: 0,
            _lmAccountEpoch: 1,
            defaultmapsettings: {},
            _isExpandingLandClient: () => false,
            _lmProtoRoot: { lookupType(n: string) { return n === 'Data' ? {} : { decode: (buf: Uint8Array) => ({ decodedLen: buf.byteLength }) }; } },
            decodeMobileData: () => ({ compressedData: new Uint8Array([1, 2, 3]) }),
            master: { accessToken: 'tok', userID: 'u1' },
            lmIdentitySet() { npCtx._idCalls = ((npCtx._idCalls as number) || 0) + 1; },
            updateOfficialXpPanel() { npCtx._xpCalls = ((npCtx._xpCalls as number) || 0) + 1; },
            evaluateAgarChallenges() { npCtx._chCalls = ((npCtx._chCalls as number) || 0) + 1; },
            application: { userStats: null },
            lmAccountEpoch: () => npCtx._lmAccountEpoch as number,
            lmProtocolAudit: null, lmCounters: { inc(k: string) { npCtx[k] = ((npCtx[k] as number) || 0) + 1; } }
        };
        const unpTrace: Array<{ q: unknown; at: unknown; sess: unknown }> = [];
        const npLm: Record<string, unknown> = {
            _connectSeq: 1, _lmProtoEpoch: 1, _lmAccountResponseEpoch: 1, _lmLife: 1, socket: { readyState: 1 }, isLegendWorld: false,
            user: { stats: null, level: 1, xp: 0 },
            displayStats(s: unknown) { (npCtx.application as { userStats: unknown }).userStats = s; },
            agarExp: () => 100,
            updateProducts() { npCtx._prCalls = ((npCtx._prCalls as number) || 0) + 1; },
            newPotion() { npCtx._potCalls = ((npCtx._potCalls as number) || 0) + 1; },
            _lmProtoStillCurrent: (seq: number, sock: unknown, ep: number) => seq === npLm._connectSeq && sock === npLm.socket && ep === npLm._lmProtoEpoch,
            _lmAccountResponseContext() {
                const startEp = npCtx._lmAccountEpoch;
                return () => startEp === npCtx._lmAccountEpoch;
            }
        };
        npCtx.legendmod = npCtx.LM = npCtx.ogario = npLm;
        npCtx.window = npCtx;
        vm.createContext(npCtx);
        vm.runInContext(npJs + '\n' + paJs + '\n' + prJs, npCtx);
        const origDecode = npCtx.decodeMobileData;
        /* Override decodeCompressedMobileData temporarily via global window.inflate gate */
        const npApi = npCtx as {
            decodeCompressedMobileData(b: Uint8Array, valid?: () => boolean): Promise<unknown>;
        };
        /* LM-B28: test global waiter cap & stale epoch eviction using real decodeCompressedMobileData */
        const gates: Array<() => void> = [];
        let activeReaders = 0, peakActiveReaders = 0;
        const makeInflateReader = () => ({
            getReader() {
                let step = 0;
                return {
                    read() {
                        if (step++ === 0) return new Promise((res) => gates.push(() => res({ done: false, value: new Uint8Array([8, 20]) })));
                        activeReaders--;
                        return Promise.resolve({ done: true, value: undefined });
                    },
                    cancel() { activeReaders--; return Promise.resolve(); },
                    releaseLock() { }
                };
            }
        });
        npCtx.Blob = class {
            stream() {
                activeReaders++;
                if (activeReaders > peakActiveReaders) peakActiveReaders = activeReaders;
                return { pipeThrough: makeInflateReader, pipeTo: () => Promise.resolve() };
            }
        };
        npCtx.DecompressionStream = class {
            writable = {};
            readable = makeInflateReader();
        };
        let epoch1Valid = true;
        const stalePs: Array<Promise<unknown>> = [];
        for (let i = 0; i < 68; i++) stalePs.push(npApi.decodeCompressedMobileData(new Uint8Array([1]), () => epoch1Valid).catch((e) => e));
        let rejected65th = false;
        await npApi.decodeCompressedMobileData(new Uint8Array([1]), () => true).catch(() => { rejected65th = true; });
        epoch1Valid = false;
        let freshWaiterOk = false;
        const freshP = npApi.decodeCompressedMobileData(new Uint8Array([1]), () => true).then(() => { freshWaiterOk = true; });
        await tick();
        const peakBeforeDrain = peakActiveReaders;
        while (gates.length) {
            gates.shift()!();
            await tick();
        }
        await Promise.all(stalePs);
        await freshP;
        check('proto LM-B28: global waiter backlog caps at 64, evicts stale epochs so fresh epochs acquire immediately, and preserves active concurrency cap <= 4',
            rejected65th && freshWaiterOk && peakBeforeDrain === 4 && peakActiveReaders <= 4,
            JSON.stringify({ rejected65th, freshWaiterOk, peakBeforeDrain, peakActiveReaders }));

        /* B28-R1 8-epoch stress: 4 initial pinned + 8 epochs x 12 submissions each must never exceed 4 concurrent readers */
        gates.length = 0; activeReaders = 0; peakActiveReaders = 0;
        let stressEpoch = 0;
        const stressPs: Array<Promise<unknown>> = [];
        for (let i = 0; i < 4; i++) stressPs.push(npApi.decodeCompressedMobileData(new Uint8Array([1]), () => true).catch((e) => e));
        for (let ep = 1; ep <= 8; ep++) {
            stressEpoch = ep;
            for (let j = 0; j < 12; j++) {
                const myEp = ep;
                stressPs.push(npApi.decodeCompressedMobileData(new Uint8Array([1]), () => stressEpoch === myEp).catch((e) => e));
            }
            await tick();
        }
        const stressPeakWhilePinned = peakActiveReaders;
        while (gates.length) { gates.shift()!(); await tick(); }
        await Promise.all(stressPs);
        check('proto LM-B28-R1: 8 consecutive epoch resets x 12 submissions never exceed 4 active decoders',
            stressPeakWhilePinned === 4 && peakActiveReaders <= 4, JSON.stringify({ stressPeakWhilePinned, peakActiveReaders }));

        /* #146 LM-B28: exercise the generated semaphore directly. Fresh VM per scenario,
         * and observe settlement after tick() rather than await a potentially orphaned waiter. */
        const inflateFixture = (extra: Record<string, unknown> = {}) => {
            const ctx: Record<string, unknown> = { console, Promise, Error, Uint8Array, ...extra };
            ctx.window = ctx;
            vm.createContext(ctx);
            vm.runInContext(npJs, ctx);
            return ctx as unknown as {
                _lmWithInflateSlot<T>(fn: () => Promise<T>, valid?: () => boolean, options?: { optional?: boolean }): Promise<T>;
                decodeCompressedMobileData(bytes: Uint8Array, valid?: () => boolean): Promise<unknown>;
                _lmActiveInflates: number;
                _lmActiveOptionalInflates: number;
                _lmInflateWaiters: unknown[];
            };
        };
        type InflateFixture = ReturnType<typeof inflateFixture>;
        const inflateIdle = (f: InflateFixture): boolean => f._lmActiveInflates === 0 && f._lmActiveOptionalInflates === 0 && f._lmInflateWaiters.length === 0;
        const observeInflate = <T>(p: Promise<T>) => {
            const r: { settled: boolean; ok: boolean; value?: T; error?: unknown } = { settled: false, ok: false };
            void p.then(v => { r.settled = true; r.ok = true; r.value = v; }, e => { r.settled = true; r.error = e; });
            return r;
        };
        const pinnedInflates = async (f: InflateFixture) => {
            const unblock: Array<(v: number) => void> = [];
            const owners = Array.from({ length: 4 }, () =>
                observeInflate(f._lmWithInflateSlot(() => new Promise<number>(resolve => unblock.push(resolve)))));
            await tick();
            return { unblock, owners };
        };
        {
            const f = inflateFixture();
            const failure = new Error('post-acquisition predicate');
            let calls = 0, started = false;
            const result = observeInflate(f._lmWithInflateSlot(async () => { started = true; return 1; }, () => {
                if (++calls === 2) throw failure;
                return true;
            }));
            await tick();
            check('proto LM-B28: throwing post-grant predicate rejects and releases its permit',
                result.settled && !result.ok && result.error === failure && !started && inflateIdle(f));
        }
        {
            const f = inflateFixture();
            const failure = new Error('handoff predicate');
            const { unblock, owners } = await pinnedInflates(f);
            let throwing = false, badStarted = false;
            const bad = observeInflate(f._lmWithInflateSlot(async () => { badStarted = true; return 8; }, () => {
                if (throwing) throw failure;
                return true;
            }));
            const good = observeInflate(f._lmWithInflateSlot(async () => 9));
            throwing = true;
            unblock[0](7);
            await tick();
            const handoffOk = owners[0].settled && owners[0].ok && owners[0].value === 7 &&
                bad.settled && !bad.ok && bad.error === failure && !badStarted &&
                good.settled && good.ok && good.value === 9 &&
                f._lmActiveInflates === 3 && f._lmInflateWaiters.length === 0;
            unblock.slice(1).forEach(resolve => resolve(7));
            await tick();
            check('proto LM-B28: throwing queued predicate cannot orphan waiter or corrupt releasing owner',
                handoffOk && owners.every(o => o.settled && o.ok) && inflateIdle(f));
        }
        {
            const f = inflateFixture();
            const failure = new Error('eviction predicate');
            const { unblock, owners } = await pinnedInflates(f);
            let throwing = false, badStarted = false, admissionThrew = false;
            const bad = observeInflate(f._lmWithInflateSlot(async () => { badStarted = true; return 8; }, () => {
                if (throwing) throw failure;
                return true;
            }));
            throwing = true;
            let good: ReturnType<typeof observeInflate<number>> | undefined;
            try { good = observeInflate(f._lmWithInflateSlot(async () => 9)); }
            catch (_) { admissionThrew = true; }
            await tick();
            const evictionOk = !admissionThrew && bad.settled && !bad.ok && bad.error === failure &&
                !badStarted && f._lmActiveInflates === 4 && f._lmInflateWaiters.length === 1;
            unblock.forEach(resolve => resolve(7));
            await tick();
            check('proto LM-B28: throwing stale-waiter predicate rejects only that waiter during eviction',
                evictionOk && !!good && good.settled && good.ok && good.value === 9 &&
                owners.every(o => o.settled && o.ok) && inflateIdle(f));
        }
        {
            const f = inflateFixture();
            const failure = new Error('initial predicate');
            let syncThrow = false;
            let sem: ReturnType<typeof observeInflate<number>> | undefined;
            let pub: ReturnType<typeof observeInflate<unknown>> | undefined;
            try { sem = observeInflate(f._lmWithInflateSlot(async () => 1, () => { throw failure; })); }
            catch (_) { syncThrow = true; }
            try { pub = observeInflate(f.decodeCompressedMobileData(new Uint8Array([1]), () => { throw failure; })); }
            catch (_) { syncThrow = true; }
            await tick();
            check('proto LM-B28: initial predicate exceptions are rejected promises, never synchronous throws',
                !syncThrow && !!sem && sem.settled && !sem.ok && sem.error === failure &&
                !!pub && pub.settled && !pub.ok && pub.error === failure && inflateIdle(f));
        }
        {
            const f = inflateFixture();
            const syncFailure = new Error('sync decoder'), asyncFailure = new Error('async decoder');
            const a = observeInflate(f._lmWithInflateSlot<number>(() => { throw syncFailure; }));
            const b = observeInflate(f._lmWithInflateSlot(() => Promise.reject<number>(asyncFailure)));
            await tick();
            check('proto LM-B28: both decoder failure paths preserve rejection identity and drain permits',
                a.settled && !a.ok && a.error === syncFailure &&
                b.settled && !b.ok && b.error === asyncFailure && inflateIdle(f));
        }

        {
            const f = inflateFixture();
            const { unblock, owners } = await pinnedInflates(f);
            let calls = 0, started = false;
            /* initial check, handover check, then invalidation at the post-grant check */
            const cancelled = observeInflate(f._lmWithInflateSlot(async () => { started = true; return 1; }, () => ++calls < 3));
            unblock[0](7);
            await tick();
            const grantedCancelOk = cancelled.settled && !cancelled.ok && !started && calls === 3 &&
                owners[0].settled && owners[0].ok && owners[0].value === 7 &&
                f._lmActiveInflates === 3 && f._lmInflateWaiters.length === 0;
            const next = observeInflate(f._lmWithInflateSlot(async () => 9));
            await tick();
            unblock.slice(1).forEach(resolve => resolve(7));
            await tick();
            check('proto LM-B28: cancellation immediately after handover releases the acquired permit',
                grantedCancelOk && next.settled && next.ok && next.value === 9 &&
                owners.every(o => o.settled && o.ok) && inflateIdle(f));
        }
        {
            const f = inflateFixture();
            const { unblock, owners } = await pinnedInflates(f);
            const started: number[] = [];
            const queued = Array.from({ length: 66 }, (_, i) =>
                observeInflate(f._lmWithInflateSlot(async () => { started.push(i); return i; })));
            const isOverload = (err: unknown): boolean => !!err &&
                (err as { lmOverload?: unknown }).lmOverload === true;
            await tick();
            const capacityOk = f._lmActiveInflates === 4 && f._lmInflateWaiters.length === 64 &&
                started.length === 0 && queued.slice(0, 64).every(o => !o.settled) &&
                queued.slice(64).every(o => o.settled && !o.ok && isOverload(o.error));
            unblock.forEach(resolve => resolve(7));
            await tick();
            check('proto LM-B28/B55: exactly 68 accepted, two refused as overload, FIFO and complete settlement',
                capacityOk && owners.every(o => o.settled && o.ok) &&
                queued.slice(0, 64).every((o, i) => o.settled && o.ok && o.value === i) &&
                started.length === 64 && started.every((v, i) => v === i) && inflateIdle(f));
        }

        /* RA-05-01: actual scheduler, mandatory FIFO and optional capacity isolation. */
        {
            const f = inflateFixture();
            const unblock: Array<() => void> = [];
            const order: string[] = [];
            const hold = () => new Promise<void>(resolve => unblock.push(resolve));
            const optionalOwner = observeInflate(f._lmWithInflateSlot(hold, undefined, { optional: true }));
            const optional = Array.from({ length: 63 }, (_, i) =>
                observeInflate(f._lmWithInflateSlot(async () => { order.push('o' + i); return i; }, undefined, { optional: true })));
            const mandatoryOwners = Array.from({ length: 3 }, () => observeInflate(f._lmWithInflateSlot(hold)));
            const mandatory = Array.from({ length: 38 }, (_, i) =>
                observeInflate(f._lmWithInflateSlot(async () => { order.push('m' + i); return i; })));
            const dropped = (o: typeof optional[number]) => o.settled && !o.ok &&
                (o.error as { lmOptionalDropped?: boolean; lmOverload?: boolean })?.lmOptionalDropped === true &&
                !(o.error as { lmOverload?: boolean })?.lmOverload;
            await tick();
            const pinned = unblock.length === 4 && f._lmActiveInflates === 4 && f._lmActiveOptionalInflates === 1 &&
                f._lmInflateWaiters.length === 46 && optional.slice(8).every(dropped) && order.length === 0;
            unblock.slice(1).forEach(resolve => resolve());
            await tick();
            const gameplayFirst = mandatory.every(o => o.settled && o.ok) && mandatoryOwners.every(o => o.settled && o.ok) &&
                order.join() === Array.from({ length: 38 }, (_, i) => 'm' + i).join() &&
                !optionalOwner.settled && optional.slice(0, 8).every(o => !o.settled);
            unblock[0]();
            await tick();
            check('proto RA-05-01: mixed 64 diagnostic requests cannot crowd out 41 mandatory requests; 1 active/8 queued optional',
                pinned && gameplayFirst && optionalOwner.settled && optionalOwner.ok &&
                optional.slice(0, 8).every(o => o.settled && o.ok) &&
                optional.slice(8).every(dropped) && inflateIdle(f));
        }
        {
            const f = inflateFixture();
            const { unblock, owners } = await pinnedInflates(f);
            const order: number[] = [];
            const optional = Array.from({ length: 8 }, (_, i) =>
                observeInflate(f._lmWithInflateSlot(async () => { order.push(-1); return i; }, undefined, { optional: true })));
            const mandatory = Array.from({ length: 65 }, (_, i) =>
                observeInflate(f._lmWithInflateSlot(async () => { order.push(i); return i; })));
            await tick();
            const full = f._lmInflateWaiters.length === 64 && f._lmActiveInflates === 4 &&
                optional.every(o => o.settled && !o.ok && (o.error as { lmOptionalDropped?: boolean }).lmOptionalDropped) &&
                mandatory[64].settled && !mandatory[64].ok && (mandatory[64].error as { lmOverload?: boolean }).lmOverload;
            unblock.forEach(resolve => resolve(7));
            await tick();
            check('proto RA-05-01: full queue sheds only queued optional work; true mandatory saturation remains B55 overload',
                full && owners.every(o => o.settled && o.ok) && mandatory.slice(0, 64).every(o => o.settled && o.ok) &&
                order.length === 64 && order.every((v, i) => v === i) && inflateIdle(f));
        }

        /* RA-05-03: a permit covers the entire decoder pipeline, including cancellation.
         * Run through the actual emitted public decoder, with independently gated stream ends. */
        for (const cancelRejects of [false, true]) {
            let finishReader!: () => void, finishPipe!: () => void, cancelCalls = 0, decoded = 0;
            const readerSettlement = new Promise<void>((resolve, reject) => {
                finishReader = cancelRejects ? () => reject(new Error('cancel rejected')) : resolve;
            });
            const pipeSettlement = new Promise<void>((resolve) => { finishPipe = resolve; });
            const readable = {
                getReader: () => ({
                    read: () => Promise.resolve({ done: false, value: new Uint8Array(16 * 1024 * 1024 + 1) }),
                    cancel: () => { cancelCalls++; return readerSettlement; },
                    releaseLock() { }
                })
            };
            const f = inflateFixture({
                _lmProtoRoot: { lookupType: () => ({ decode: () => { decoded++; return {}; } }) },
                Blob: class { stream() { return { pipeThrough: () => readable, pipeTo: () => pipeSettlement }; } },
                DecompressionStream: class { writable = {}; readable = readable; }
            });
            const unblock: Array<() => void> = [];
            const owners = Array.from({ length: 3 }, () =>
                observeInflate(f._lmWithInflateSlot(() => new Promise<void>(resolve => unblock.push(resolve)))));
            const oversized = observeInflate(f.decodeCompressedMobileData(new Uint8Array([1])));
            const successor = observeInflate(f._lmWithInflateSlot(async () => 9));
            await tick();
            const beforeCancel = cancelCalls === 1 && !oversized.settled && !successor.settled &&
                f._lmActiveInflates === 4 && f._lmInflateWaiters.length === 1;
            finishReader();
            await tick();
            const afterCancel = !oversized.settled && !successor.settled &&
                f._lmActiveInflates === 4 && f._lmInflateWaiters.length === 1;
            finishPipe();
            await tick();
            const afterPipe = oversized.settled && !oversized.ok &&
                (oversized.error as Error | undefined)?.name === 'RangeError' && decoded === 0 &&
                successor.settled && successor.ok && successor.value === 9;
            unblock.forEach(resolve => resolve());
            await tick();
            check('proto RA-05-03: oversized output retains permit until reader and input settle (cancel rejects=' + cancelRejects + ')',
                beforeCancel && afterCancel && afterPipe && owners.every(o => o.settled && o.ok) && inflateIdle(f),
                JSON.stringify({ beforeCancel, afterCancel, afterPipe, cancelCalls, decoded }));
        }

        /* LM-B26: async onMobileData preserves quiet=2, rpAt=42, rpSess=7 across resolution and restores after throw */
        npCtx.decodeCompressedMobileData = () => new Promise((res) => { gates.push(() => res({ type: 999 })); });
        void origDecode;
        const origUnp = (npLm as { unpackageMessage(r: unknown): void }).unpackageMessage;
        (npLm as { unpackageMessage(r: unknown): void }).unpackageMessage = function (this: unknown, _r: { uncompressedData?: { type?: number } }) {
            unpTrace.push({ q: npCtx._lmReplayQuiet, at: npCtx._lmRpAt, sess: npCtx._lmRpSess });
            throw new Error('simulated unpackage throw');
        };
        npCtx._lmReplayQuiet = 2; npCtx._lmRpAt = 42; npCtx._lmRpSess = 7;
        (npLm as { onMobileData(m: Uint8Array): void }).onMobileData(new Uint8Array([1]));
        npCtx._lmReplayQuiet = 0; npCtx._lmRpAt = -1; npCtx._lmRpSess = 0;
        if (gates.length) gates.pop()!();
        await tick(); await tick();
        (npLm as { unpackageMessage(r: unknown): void }).unpackageMessage = origUnp;
        check('proto LM-B26: async compressed 102 restores captured _lmReplayQuiet/_lmRpAt/_lmRpSess for unpackageMessage and unwinds safely',
            unpTrace.length === 1 && unpTrace[0].q === 2 && unpTrace[0].at === 42 && unpTrace[0].sess === 7 &&
            npCtx._lmReplayQuiet === 0 && npCtx._lmRpAt === -1 && npCtx._lmRpSess === 0,
            JSON.stringify({ unpTrace, after: [npCtx._lmReplayQuiet, npCtx._lmRpAt, npCtx._lmRpSess] }));

        /* LM-B27: delayed type 62 game-over after account epoch switch preserves gameplay killer but blocks account mutations */
        npLm._lmKiller = null;
        const goMsg = {
            type: 62,
            gameOverField: {
                lmKiller: { nick: 'K', cellId: 777, mass: 500 },
                userStats: { gamesPlayed: 9 },
                xpLevelUpdates: [{ finalLevel: 12, finalXpForLevel: 100 }],
                productUpdates: [{ id: 'p' }],
                potionInfo: { newUserPotion: {} }
            }
        };
        npCtx.decodeCompressedMobileData = () => new Promise((res) => { gates.push(() => res(goMsg)); });
        (npLm as { onMobileData(m: Uint8Array): void }).onMobileData(new Uint8Array([1]));
        npLm._lmAccountResponseEpoch = 2; /* account changed before inflate resolved */
        npCtx._lmAccountEpoch = 2;
        if (gates.length) gates.pop()!();
        await tick(); await tick();
        const killerSet = !!(npLm._lmKiller && (npLm._lmKiller as { cellId?: number }).cellId === 777);
        const accountClean = (npCtx.application as { userStats: unknown }).userStats === null &&
            (npLm.user as { level: number }).level === 1 && !npCtx._xpCalls && !npCtx._idCalls && !npCtx._chCalls && !npCtx._prCalls && !npCtx._potCalls;
        check('proto LM-B27: delayed game over with mismatched account preserves gameplay killer but blocks account stats/XP/challenges/products',
            killerSet && accountClean, JSON.stringify({ killerSet, accountClean, killer: npLm._lmKiller, level: (npLm.user as { level: number }).level }));

        /* A 102 of a recording played back (the replay connection): the recorded login (type 11, plain) and a
         * wallet update (75, compressed) replaced the live account's (logged in, its user, coins, level); its game
         * over (62) keeps the gameplay part (the killer) without the account part. A live connection's login and
         * wallet still apply (the control). */
        const rpCalls: string[] = [];
        npLm._lmProtoLogin = () => { rpCalls.push((npLm.ws as string).indexOf('replay') !== -1 ? 'replay login' : 'live login'); };
        npLm._lmProtoWalletUpdate = () => { rpCalls.push((npLm.ws as string).indexOf('replay') !== -1 ? 'replay wallet' : 'live wallet'); };
        const rpFeed = async (ws: string): Promise<void> => {
            npLm.ws = ws;
            npCtx.decodeMobileData = () => ({ contentType: 1, uncompressedData: { type: 11, loginResponseField: {} } });
            (npLm as { onMobileData(m: Uint8Array): void }).onMobileData(new Uint8Array([1]));
            npCtx.decodeMobileData = origDecode;
            npCtx.decodeCompressedMobileData = () => Promise.resolve({ type: 75, walletUpdatesField: {} });
            (npLm as { onMobileData(m: Uint8Array): void }).onMobileData(new Uint8Array([1]));
            await tick(); await tick(); await tick();
        };
        await rpFeed('wss://imsolo.pro.replay/rec');
        npLm._lmKiller = null; npCtx._xpCalls = npCtx._idCalls = npCtx._chCalls = npCtx._prCalls = npCtx._potCalls = 0;
        (npCtx.application as { userStats: unknown }).userStats = null;
        npCtx.decodeCompressedMobileData = () => Promise.resolve(goMsg);
        (npLm as { onMobileData(m: Uint8Array): void }).onMobileData(new Uint8Array([1]));
        await tick(); await tick(); await tick();
        const rpKiller = !!(npLm._lmKiller && (npLm._lmKiller as { cellId?: number }).cellId === 777);
        const rpAccountClean = (npCtx.application as { userStats: unknown }).userStats === null && !npCtx._xpCalls && !npCtx._idCalls && !npCtx._chCalls && !npCtx._prCalls && !npCtx._potCalls;
        await rpFeed('wss://live-arena-x.agar.io:443');
        npLm.ws = undefined;
        check('proto: a replay\'s recorded 102 login and wallet update are not applied to the live account, its game over keeps the killer without stats/XP/challenges/products (a live connection\'s login and wallet still apply)',
            rpCalls.join() === 'live login,live wallet' && rpKiller && rpAccountClean, JSON.stringify({ rpCalls, rpKiller, rpAccountClean }));
    })());
})();

/* #146 combined-feature passes 11-14 (LM-B43..LM-B55; pass 14 came in two versions, "14b" is the gamepad / video one) */
(() => {
    const rd = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const quiet = { log() { }, warn() { }, error() { }, info() { } };

    /* pass 14b LM-B52 / LM-B53: the real gamepad.js IIFE, Gamepad API, DOM and frames stubbed */
    {
        type Pad = { index: number; id: string; connected: boolean; buttons: Array<{ pressed: boolean; value: number }>; axes: number[] };
        const mkPad = (index: number, axes: number[], down: number[]): Pad => ({
            index, id: 'pad' + index, connected: true, axes,
            buttons: Array.from({ length: 16 }, (_v, i) => ({ pressed: down.indexOf(i) >= 0, value: down.indexOf(i) >= 0 ? 1 : 0 }))
        });
        const gpSrc = rd('LMexpress/engine/gamepad.js');
        const runPads = (padsNow: Pad[], frames: number): { log: string[]; ev: string[] } => {
            const log: string[] = [], ev: string[] = [];
            let menu = false, raf: (() => void) | null = null;
            const overlays = { get style() { return { display: menu ? 'block' : 'none' }; }, get offsetHeight() { return menu ? 1 : 0; }, get offsetParent() { return menu ? {} : null; } };
            const canvas = { dispatchEvent(e: { type: string }) { ev.push(e.type); return true; } };
            class Ev { type: string; constructor(t: string, o?: object) { this.type = t; Object.assign(this, o || {}); } }
            const at = (): string => (menu ? '@menu' : '');
            const ctx: Record<string, unknown> = {
                console: quiet, Math, Date, JSON, Object, Array, Number, String, Map, isFinite,
                lmUtil: { hasOwn: (o: object, k: PropertyKey) => Object.prototype.hasOwnProperty.call(o, k) }, _lmG1e: (s: string) => s,
                navigator: { getGamepads: () => padsNow }, innerWidth: 1000, innerHeight: 800,
                MouseEvent: Ev, WheelEvent: Ev, Event: Ev,
                requestAnimationFrame: (f: () => void) => { raf = f; return 1; },
                addEventListener() { },
                localStorage: { getItem: () => JSON.stringify({ v: 1, map: { 12: 'hk-split' } }), setItem() { } },
                document: {
                    hidden: false, activeElement: null, hasFocus: () => true, addEventListener() { },
                    dispatchEvent(e: { type: string }) { ev.push(e.type); return true; },
                    getElementById: (id: string) => (id === 'overlays' ? overlays : id === 'canvas' ? canvas : null)
                },
                hotkeysCommand: {
                    'hk-split': { keyDown() { log.push('split' + at()); } },
                    'hk-macroFeed': { keyDown() { log.push('feedDown' + at()); }, keyUp() { log.push('feedUp' + at()); } }
                },
                application: { showMenu() { menu = true; log.push('menu'); }, hideMenu() { menu = false; log.push('hide'); } }
            };
            ctx.window = ctx;
            vm.createContext(ctx);
            vm.runInContext(gpSrc, ctx);
            for (let f = 0; f < frames && raf; f++) { const r: () => void = raf; raf = null; r(); }
            return { log, ev };
        };
        /* B52: pad 0 moves (left stick), pad 1 zooms (right stick Y): both apply in the same frame */
        const twoPads = runPads([mkPad(0, [1, 0, 0, 0], []), mkPad(1, [0, 0, 0, 1], [])], 1);
        const oneBoth = runPads([mkPad(0, [1, 0, 0, 1], [])], 1);
        check('gamepad LM-B52 (pass 14b): one pad\'s movement does not take another pad\'s zoom (one zoom group per frame, single pad moves and zooms)',
            twoPads.ev.filter((t) => t === 'mousemove').length === 1 && twoPads.ev.filter((t) => t === 'wheel').length === 1 &&
            oneBoth.ev.filter((t) => t === 'mousemove').length === 1 && oneBoth.ev.filter((t) => t === 'wheel').length === 1,
            JSON.stringify({ twoPads: twoPads.ev, oneBoth: oneBoth.ev }));
        /* B53: B (macro feed hold), Start (menu) and D-pad Up (split) in one sample: only the menu opens */
        const withStart = runPads([mkPad(0, [0.9, 0, 0, 1], [1, 9, 12])], 2);
        const control = runPads([mkPad(0, [0, 0, 0, 0], [1, 12])], 1);
        check('gamepad LM-B53 (pass 14b): Start opening the menu in a sample drops that sample\'s later split, the collected feed hold and the stick (control without Start: both run)',
            withStart.log.join() === 'menu' && withStart.ev.length === 0 && control.log.join() === 'split,feedDown',
            JSON.stringify({ withStart, control: control.log }));
    }

    /* pass 14a LM-B54: Sigmally free spectate's 19 (100 ms after its 18) is cancelled by a spawn in between;
     * a second toggle before it is refused (no 18, 18, 19, 19); the real ws-actions.js */
    {
        const timers: Array<() => void> = [];
        const sent: number[] = [];
        const sCtx: Record<string, unknown> = {
            console: quiet, Date, Math, Object, Array, ArrayBuffer, DataView,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmSetFreeSpectate: (c: { isFreeSpectate: boolean }, v: boolean) => { c.isFreeSpectate = !!v; },
            setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
            application: {}, lmSpecMode: 'off'
        };
        const sock = { readyState: 1 };
        const lmS: Record<string, unknown> = { serverType: 'sigmally', sigOpcodeMap: {}, isFreeSpectate: false, play: false, _connectSeq: 1, socket: sock };
        sCtx.legendmod = lmS;
        sCtx.window = sCtx;
        vm.createContext(sCtx);
        vm.runInContext(rd('LMexpress/engine/core/world/ws-actions.js'), sCtx);
        const S = lmS as { sendFreeSpectate(): boolean; _lmSpawnEndsSpectate(): void; sendAction(op: number): boolean; isFreeSpectate: boolean };
        S.sendAction = (op: number) => { sent.push(op); return true; };
        const flush = (): void => { while (timers.length) timers.shift()!(); };
        const r1 = S.sendFreeSpectate(); flush();
        const normal = sent.join();
        sent.length = 0;
        S.sendFreeSpectate(); S._lmSpawnEndsSpectate(); flush();
        const spawned = sent.join();
        sent.length = 0;
        const t1 = S.sendFreeSpectate(), t2 = S.sendFreeSpectate(); flush();
        const rapid = sent.join() + '|' + t1 + ',' + t2;
        sent.length = 0;
        const t3 = S.sendFreeSpectate(); flush();
        const after = sent.join() + '|' + t3;
        check('world LM-B54 (pass 14a): Sigmally free spectate sends 18 then 19; a spawn in the 100 ms cancels the 19; a second toggle before it is refused, the next after it works',
            r1 && normal === '18,19' && spawned === '18' && rapid === '18,19|true,false' && after === '18,19|true',
            JSON.stringify({ normal, spawned, rapid, after }));
    }

    /* RA-02-08: run the real emitted Sigmally transition with controlled sends and timers. */
    {
        const timers: Array<() => void> = [], sends: number[] = [], notices: string[] = [];
        const ctx: Record<string, unknown> = {
            console: quiet, _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmSetFreeSpectate: (c: { isFreeSpectate: boolean }, v: boolean) => { c.isFreeSpectate = v; },
            lmT: (k: string) => k, setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
            application: {}, lmSpecMode: 'off'
        };
        const c = {
            serverType: 'sigmally', sigOpcodeMap: {}, isFreeSpectate: false, isSpectateEnabled: true,
            play: false, socket: { readyState: 1 }, _connectSeq: 1, _lmFsTok: null as { state: string } | null,
            _lmSpecLb: null as number | null, _lmSpecCell: null as object | null,
            _lmUiNotice: (_k: string, m: string) => { notices.push(m); },
            sendAction: (_op: number): boolean => true,
            sendFreeSpectate: (): boolean => false, sendSpectate: (): boolean | void => false,
            _lmSpawnEndsSpectate: (): void => { }, _lmResetSigHandshake: (): void => { }
        };
        ctx.legendmod = c; ctx.window = ctx; vm.createContext(ctx);
        vm.runInContext(rd('LMexpress/engine/core/world/ws-actions.js') + '\n' + rd('LMexpress/engine/core/world/ws-close.js'), ctx);
        const flush = () => { while (timers.length) timers.shift()!(); };
        const normal = (op: number) => { sends.push(op); return true; };
        c.sendAction = (op) => { sends.push(op); return op !== 19; };
        const first = c.sendFreeSpectate(), pending = c._lmFsTok?.state === 'pending';
        c._lmSpecLb = 3; c._lmSpecCell = { id: 1 }; flush();
        const incomplete = c._lmFsTok?.state === 'incomplete' && !c.isFreeSpectate && !c.isSpectateEnabled &&
            c._lmSpecLb === null && c._lmSpecCell === null && notices.length === 1;
        const refusedAgain = c.sendFreeSpectate() === false && c.sendSpectate() === false;
        check('#146 RA-02-08 partial Sigmally toggle becomes incomplete and refuses further toggles',
            first && pending && incomplete && refusedAgain && sends.join() === '18,19' && timers.length === 0, JSON.stringify({ first, pending, incomplete, refusedAgain, sends, notices }));
        c._lmSpawnEndsSpectate(); c.sendAction = normal; sends.length = 0;
        const afterSpawn = c.sendFreeSpectate(); flush();
        check('#146 RA-02-08 confirmed spawn clears incomplete transition and next toggle completes',
            afterSpawn && c.isFreeSpectate && c._lmFsTok === null && sends.join() === '18,19', sends.join());
        c._lmSpawnEndsSpectate(); sends.length = 0; c.sendAction = (op) => { sends.push(op); return false; };
        check('#146 RA-02-08 phase one refusal leaves no token or mode change', !c.sendFreeSpectate() && c._lmFsTok === null &&
            !c.isFreeSpectate && sends.join() === '18' && timers.length === 0, sends.join());
        c.sendAction = normal; sends.length = 0; c.sendFreeSpectate();
        c.socket = { readyState: 1 }; c._connectSeq++; c._lmResetSigHandshake(); c.sigOpcodeMap = {};
        c.isFreeSpectate = false; const replacement = c.sendFreeSpectate(); flush();
        check('#146 RA-02-08 replacement handshake cancels old phase two and owns the new transition',
            replacement && sends.join() === '18,18,19' && c.isFreeSpectate && c._lmFsTok === null, sends.join());
        c._lmSpawnEndsSpectate(); sends.length = 0; c.sendAction = (op) => {
            sends.push(op); if (op === 18) {
                c.socket = { readyState: 1 }; c._connectSeq++; c._lmResetSigHandshake(); c.sigOpcodeMap = {};
            }
            return true;
        };
        const oldFirst = c.sendFreeSpectate(); flush();
        check('#146 RA-02-08 replacement during phase one cannot commit local mode or schedule phase two',
            !oldFirst && !c.isFreeSpectate && c._lmFsTok === null && sends.join() === '18', sends.join());
        sends.length = 0; c.sendAction = (op) => {
            sends.push(op); if (op === 19) {
                c.socket = { readyState: 1 }; c._connectSeq++; c._lmResetSigHandshake(); c.sigOpcodeMap = {}; c.isFreeSpectate = true; c.isSpectateEnabled = true;
                return false;
            } return true;
        };
        const oldSecond = c.sendFreeSpectate(); flush();
        check('#146 RA-02-08 obsolete phase two refusal cannot invalidate replacement mode or notify',
            oldSecond && c.isFreeSpectate && c.isSpectateEnabled && c._lmFsTok === null && notices.length === 1 && sends.join() === '18,19', sends.join());
    }

    /* pass 13 LM-B49: the death menu auto-respawn put off (showMenu within 1 s of autoResp, shown 3 s later if
     * still dead) is dropped by a hideMenu since (a replay, Practice, Spectate or a Play started) and by a
     * session of another kind; a still-dead solo player gets it (the real app-menu-visibility.js) */
    {
        let now = 10000, sess = '';
        const timers = new Map<number, () => void>();
        let tid = 0;
        const shown: string[] = [];
        const jq = (sel: string) => ({
            fadeIn: () => { shown.push('fadeIn:' + sel); }, show: () => { shown.push('show:' + sel); },
            fadeOut() { }, hide() { }, is: () => false
        });
        const app: Record<string, unknown> = { _lmAutoRespAt: 0 };
        const og = { play: false };
        const mCtx: Record<string, unknown> = {
            console: quiet, Date: { now: () => now }, Math, Object, Number, String, Map,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            application: app, ogario: og, defaultmapsettings: { autoResp: true }, $: jq,
            setTimeout: (f: () => void) => { timers.set(++tid, f); return tid; }, clearTimeout: (id: number) => { timers.delete(id); },
            lmSessionType: () => sess,
            legendmod: { _connectSeq: 1, socket: { id: 1 } },
            _isExpandingLandClient: () => false,
            lmMbSteersLiving: () => false,
            document: { getElementById: () => null, addEventListener() { } }
        };
        mCtx.window = mCtx;
        vm.createContext(mCtx);
        vm.runInContext(rd('LMexpress/engine/core/app/app-menu-visibility.js'), mCtx);
        const A = app as { showMenu(v?: number): void; hideMenu(v?: number): void; _lmAutoRespAt: number };
        const fire = (): void => { const fs2 = Array.from(timers.values()); timers.clear(); fs2.forEach((f) => f()); };
        const death = (between: () => void): string => {
            shown.length = 0; now += 10000; A._lmAutoRespAt = now; sess = '';
            (mCtx as { lmMbSteersLiving: () => boolean }).lmMbSteersLiving = () => false;
            A.showMenu(300);
            const deferred = shown.length === 0;
            now += 500; between(); now += 2500; fire();
            return (deferred ? 'deferred' : 'shown-at-once') + ':' + shown.join('+');
        };
        const solo = death(() => { });
        const hidden = death(() => { sess = 'replay'; A.hideMenu(); });
        const replay = death(() => { sess = 'replay'; });
        const sameKindReconnect = death(() => { ((mCtx.legendmod as { _connectSeq: number })._connectSeq)++; });
        const mbLiving = death(() => { (mCtx as { lmMbSteersLiving: () => boolean }).lmMbSteersLiving = () => true; });
        check('app LM-B49 (pass 13): a death menu put off by auto-respawn comes back for a still-dead solo player, not after a hideMenu (replay started) nor in a session of another kind',
            solo === 'deferred:fadeIn:#overlays+show:#helloContainer' && hidden === 'deferred:' && replay === 'deferred:',
            JSON.stringify({ solo, hidden, replay }));
        check('#146 RA-02-06: same-kind connection replacement without hideMenu and living controlled Multibox unit suppress deferred death menu',
            sameKindReconnect === 'deferred:' && mbLiving === 'deferred:',
            JSON.stringify({ sameKindReconnect, mbLiving }));
    }

    /* pass 13 LM-B50: a unit's split, feed and atomic double split go only with their aim (the real unit-send.js
     * methods; sendPosition and sendAction record): normal, a centre of another life, a refused aim, and the
     * crazy split's intentional hold (no new aim packet, the action goes) */
    {
        const usSrc = rd('LMexpress/engine/spect/unit-send.js');
        const names = ['sendEject', 'sendSplit', '_usesMultiSplitOpcodes', 'sendDoubleSplit', '_lmAimForAct', '_lmAimLined', '_lmAimHeld', '_lmAimSend', '_lmCentreOk'];
        const uCtx: Record<string, unknown> = { console: quiet, Date, Math, Object, Array, Number, legendmod: { serverType: 'imsolo', pause: false, dance: false } };
        uCtx.window = uCtx;
        vm.createContext(uCtx);
        type AimUnit = {
            sendEject(): boolean; sendSplit(): boolean; sendDoubleSplit(): boolean;
            player: boolean; active: boolean; number: number; playerX: number; playerY: number; _lmLife: number; _lmCentreLife: number;
            _lmAimTarget(): number[]; convertX(v: number): number; convertY(v: number): number; transformReady(): boolean;
            _lmKeepAim(): void; _lmEmitSplit(): void; sendPosition(x: number): boolean; sendAction(op: number): boolean;
        };
        const mkUnit = (posOk: boolean, centreLife: number, out: string[]): AimUnit => {
            const u = vm.runInContext('({' + names.map((m) => sourceAst.symbols(usSrc, 'unit-send.js').members(m)).join(',\n') + '})', uCtx) as AimUnit;
            Object.assign(u, {
                player: true, active: true, number: 2, playerX: 0, playerY: 0, _lmLife: 2, _lmCentreLife: centreLife,
                _lmAimTarget: () => [1000, 200], convertX: (v: number) => v, convertY: (v: number) => v, transformReady: () => true,
                _lmKeepAim() { }, _lmEmitSplit() { },
                sendPosition: (x: number) => { out.push((posOk ? '16:' : 'refused16:') + x); return posOk; },
                sendAction: (op: number) => { out.push(String(op)); return true; }
            });
            return u;
        };
        const runAll = (posOk: boolean, centreLife: number, hold: boolean): string => {
            uCtx.lockPosition = hold;
            const out: string[] = [];
            const u = mkUnit(posOk, centreLife, out);
            uCtx._lmLockBy = hold ? { to: u } : null;
            const r = [u.sendSplit(), u.sendEject(), u.sendDoubleSplit()].join();
            uCtx.lockPosition = false; uCtx._lmLockBy = null;
            return r + '|' + out.join();
        };
        const normal = runAll(true, 2, false), stale = runAll(true, 1, false), refused = runAll(false, 2, false), held = runAll(true, 2, true);
        check('multibox LM-B50 (pass 13): a unit\'s split, feed and double split go with their aim; a centre of another life or a refused aim sends no action; the crazy split hold sends the action without an aim',
            normal === 'true,true,true|16:1000,17,16:1000,21,16:1000,28' && stale === 'false,false,false|' &&
            refused === 'false,false,false|refused16:1000,refused16:1000,refused16:1000' && held === 'true,true,true|17,21,28',
            JSON.stringify({ normal, stale, refused, held }));
    }


    /* LM-B50 main: actual position and action senders, not a boolean aim mock. */
    {
        const aimSrc = rd('LMexpress/engine/core/world/ws-aim-auth.js');
        const actSrc = rd('LMexpress/engine/core/world/ws-actions.js');
        const build = (server = 'private') => {
            const out: number[] = [], coords: number[][] = [], events: string[] = [];
            const state: { aimOk: boolean; actionOk: boolean; live: boolean; afterAim: (() => void) | null } = { aimOk: true, actionOk: true, live: true, afterAim: null };
            const lm: Record<string, unknown> = {
                serverType: server, socket: { readyState: 1 }, _connectSeq: 1, _lmLife: 1,
                play: true, integrity: false, protocolKey: 0, clientKey: 1,
                vector: [[false, false]], vnr: 0, cursorX: 100, cursorY: 200,
                viewXTrue: 0, viewYTrue: 0, targetX: 0, targetY: 0, playerCells: [{}],
                translateX: (x: number) => -x, translateY: (y: number) => -y,
                _lmConnIs: () => state.live, isSocketOpen: () => !!lm.socket,
                _senpaCanSend: () => true
            };
            const wire = (v: DataView) => {
                const op = v.getUint8(0); out.push(op);
                if (op === (server === 'senpa' ? 20 : 16)) {
                    const offset = server === 'senpa' || server === 'garix' ? 3 : 1;
                    coords.push([v.getInt32(offset, true), v.getInt32(offset + 4, true)]);
                    if (state.afterAim) state.afterAim();
                    return state.aimOk;
                }
                return state.actionOk;
            };
            if (server === 'sigmally') lm.sigOpcodeMap = { 16: 16, 17: 17, 21: 21 };
            const reg = { focusSeq: 1 };
            const c: Record<string, unknown> = {
                legendmod: lm, application: {}, lmMbPlayers: reg,
                _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
                lmSendCipherSequence: (_o: unknown, v: DataView) => wire(v),
                lmSendViewBytes: (_o: unknown, v: DataView) => wire(v),
                lmMbFocused: () => null, lmMbInactiveMode: () => 'still', lmAimBackpressure: () => false,
                userBots: { startedBots: false, isAlive: false },
                LMEvents: { _has: () => true, emit: (n: string) => { events.push(n); } },
                _lmHooks: { has: () => true, emit: (n: string) => { events.push(n); } },
                _lmRecLive: true, _lmRecCur() {}, _lmRecEv: (n: string) => { events.push('rec:' + n); }
            };
            c.window = c; vm.createContext(c); vm.runInContext(aimSrc, c); vm.runInContext(actSrc, c);
            const action = (name: string) => (lm[name] as () => boolean).call(lm);
            const aim = (target?: { x: number; y: number }, actionAim = false) =>
                (lm.sendPosition as (a?: unknown, b?: unknown, cc?: unknown, periodic?: boolean, forAction?: boolean) => unknown).call(lm, undefined, target, undefined, false, actionAim);
            const reset = () => { out.length = 0; coords.length = 0; events.length = 0; lm._lmRecFeedAt = 0; };
            return { lm, c, reg, state, out, coords, events, action, aim, reset };
        };
        for (const [name, op] of [['sendSplit', 17], ['sendEject', 21], ['sendDoubleSplit', 28], ['sendTripleSplit', 26], ['sendQuadSplit', 27]] as const) {
            const h = build();
            const ok = h.action(name) === true && h.out.join() === '16,' + op && h.events.length > 0;
            h.reset(); h.state.aimOk = false;
            const refusedAim = h.action(name) === false && h.out.join() === '16' && h.events.length === 0;
            h.reset(); h.state.aimOk = true; h.state.actionOk = false;
            const refusedAction = h.action(name) === false && h.out.join() === '16,' + op && h.events.length === 0;
            check('LM-B50 P1 ' + name + ': successful aim first, refused aim no action, refused action no events',
                ok && refusedAim && refusedAction, [ok, refusedAim, refusedAction].join());
        }
        for (const server of ['imsolo', 'agar2', 'agario', 'deltio', 'raga', 'sigmally', 'senpa', 'garix']) {
            const h = build(server), aimOp = server === 'senpa' ? 20 : 16;
            const expected = server === 'senpa' ? '20,22' : '16,17';
            const ok = h.action('sendSplit') === true && h.out.join() === expected;
            h.reset(); h.state.aimOk = false;
            const refused = h.action('sendSplit') === false && h.out.join() === String(aimOp) && h.events.length === 0;
            check('LM-B50 shared protocol split framing preserved: ' + server, ok && refused, h.out.join());
        }
        {
            const h = build('agario'); const normal = h.action('sendQuadSplit') === true && h.out.join() === '16,17,16,17,16,17,16,17';
            h.reset(); h.state.aimOk = false;
            check('LM-B50 fallback macro stops at first refused aim', normal && h.action('sendQuadSplit') === false && h.out.join() === '16');
        }
        for (const mode of ['crazy', 'autoplay']) {
            const h = build();
            if (mode === 'autoplay') h.c.autoPlay = true;
            const initial = h.aim(mode === 'autoplay' ? { x: 100, y: 200 } : undefined);
            if (mode === 'crazy') { h.c.lockPosition = true; h.c._lmLockBy = { to: h.lm }; }
            h.reset();
            const heldResult = h.aim(undefined, true);
            const valid = initial === undefined && heldResult === 'held' && h.action('sendSplit') === true && h.out.join() === '17';
            h.reset(); h.lm._lmLife = 2;
            const staleLife = h.action('sendSplit') === false && h.out.length === 0;
            h.lm._lmLife = 1; h.lm._connectSeq = 2;
            const staleGen = h.action('sendSplit') === false && h.out.length === 0;
            h.lm._connectSeq = 1; h.lm.socket = {};
            const staleSocket = h.action('sendSplit') === false && h.out.length === 0;
            const cold = build(); cold.c.autoPlay = mode === 'autoplay'; cold.c.lockPosition = mode === 'crazy';
            const noAim = cold.action('sendSplit') === false && cold.out.length === 0;
            check('LM-B50 ' + mode + ': intentional committed hold accepted; old life/socket/generation and missing aim refused',
                valid && staleLife && staleGen && staleSocket && noAim, [valid, staleLife, staleGen, staleSocket, noAim].join());
        }
        {
            const h = build(); h.lm.pause = true; h.lm.targetX = 12; h.lm.targetY = 34; h.lm.vector = [[true, true]];
            const pause = h.action('sendEject') && h.coords[0].join() === '-12,-34';
            h.reset(); h.lm.pause = false; h.lm.lineSplitActive = true; h.c.followStraight = true;
            const line = h.action('sendSplit') && h.coords[0].join() === '-100,-200';
            h.reset(); h.lm.cursorX = NaN;
            const invalid = h.action('sendSplit') === false && !h.out.length;
            check('LM-B50 Pause, Rotate Map, Line Split priority and invalid coordinates', pause && line && invalid);
        }
        for (const transition of ['socket', 'generation', 'life', 'focus', 'dead', 'closed']) {
            const h = build();
            h.state.afterAim = () => {
                if (transition === 'socket') h.lm.socket = {};
                else if (transition === 'generation') h.lm._connectSeq = 2;
                else if (transition === 'life') h.lm._lmLife = 2;
                else if (transition === 'focus') h.reg.focusSeq++;
                else if (transition === 'dead') h.lm.play = false;
                else h.state.live = false;
            };
            check('LM-B50 aim accepted but owner changed before action: ' + transition,
                h.action('sendSplit') === false && h.out.join() === '16' && h.events.length === 0, h.out.join());
        }
        {
            const h = build(); h.c.multiboxPlayerEnabled = 2; h.c.lmFullMapEnabled = true;
            h.lm.viewXTrue = 33; h.lm.viewYTrue = 44;
            check('LM-B50 existing inactive main aim path remains available to explicit main action with Full Map flag',
                h.action('sendEject') === true && h.coords[0].join() === '33,44');
        }
        {
            const h = build(); h.state.live = false;
            const notLive = h.action('sendSplit') === false && h.out.length === 0;
            h.state.live = true; h.lm.integrity = true; h.lm.clientKey = 0;
            const noKey = h.action('sendSplit') === false && h.out.length === 0;
            check('LM-B50 handshake and non-live socket refuse gameplay action', notLive && noKey);
        }
        {
            const h = build();
            const legacy = h.aim() === undefined;
            const actionAim = h.aim(undefined, true) === 'sent';
            check('LM-B50 legacy cursor return preserved; direct action gets explicit sent outcome', legacy && actionAim);
        }
        {
            const autoSrc = rd('LMexpress/engine/autoplay.js');
            const i = autoSrc.indexOf('function _apSendAction('), j = autoSrc.indexOf('\n}', i);
            if (i < 0 || j < 0) throw new Error('missing _apSendAction');
            const ap = vm.runInNewContext('(' + autoSrc.slice(i, j + 2) + ')') as (lm: unknown, action: number) => boolean;
            const lm = { serverType: 'senpa', _senpaCanSend: () => true, sendSplit: () => false, sendEject: () => false };
            check('LM-B50 AutoPlay protocol adapter does not report rejected split/eject as accepted', ap(lm, 17) === false && ap(lm, 21) === false);
        }
    }

    /* pass 11 LM-B44: the real _lmWorldReset (world-session.js) with cell-index.js: a packet flush of the main
     * socket keeps the other connections' fades (P2's) with their slots and marks the main one absent; a
     * connection change marks every dropped fade absent (no stale _removedIdx) */
    {
        type Fade = { id: number; spectator: number; _removedIdx: number };
        const wCtx: Record<string, unknown> = {
            console: quiet, Object, Array, Math, Date, Map,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            _isExpandingLandClient: () => false
        };
        const lmW: Record<string, unknown> = {};
        wCtx.legendmod = lmW;
        wCtx.window = wCtx;
        vm.createContext(wCtx);
        vm.runInContext(rd('LMexpress/engine/core/world/cell-index.js') + '\n' + rd('LMexpress/engine/core/world/world-session.js'), wCtx);
        const reset = (scope: string): { list: string; main: number; p2: number } => {
            const main: Fade = { id: 1, spectator: 0, _removedIdx: 0 }, p2: Fade = { id: 99, spectator: 2, _removedIdx: 1 };
            Object.assign(lmW, { indexedCells: {}, cells: [], food: [], viruses: [], playerCells: [], playerCellsMulti: [], playerCellIDs: [], removedCells: [main, p2] });
            (lmW as { _lmWorldReset(s: string, w: string): void })._lmWorldReset(scope, 'test');
            return { list: (lmW.removedCells as Fade[]).map((c) => c.id + ':' + c._removedIdx).join(), main: main._removedIdx, p2: p2._removedIdx };
        };
        const packet = reset('connection-keep-spect'), conn = reset('connection');
        check('world LM-B44 (pass 11): a packet flush of the main socket keeps P2\'s fade (slot 0) and marks the main one absent; a connection change marks every dropped fade absent',
            packet.list === '99:0' && packet.main === -1 && conn.list === '' && conn.main === -1 && conn.p2 === -1,
            JSON.stringify({ packet, conn }));

        /* pass 11 LM-B45 (a): the real flushSpecsData: a server move ends Add Player's pending profile question
         * (as the end of the session), the same server's socket opening again ('keep') leaves it */
        const ends: string[] = [];
        const askApp = { _lmMbAskSlot: 0, _lmMbAskToast: null, _lmMbAskEnd(open: boolean) { ends.push(String(open)); this._lmMbAskSlot = 0; } };
        Object.assign(wCtx, {
            application: askApp, spects: [], lmSetFreeSpectate() { }, lmSetMbUnit() { }, lmMbSyncExists() { },
            lmSpects: { retain() { }, clear() { } }, lmMbPlayers: { selectPlayer() { }, releaseAll() { } }
        });
        const askAfter = (carry: string): string => {
            ends.length = 0; askApp._lmMbAskSlot = 3;
            (lmW as { flushSpecsData(c: string): void }).flushSpecsData(carry);
            return carry + ':' + (ends.join() || 'kept') + ':' + askApp._lmMbAskSlot;
        };
        const askRes = [askAfter('move'), askAfter('keep'), askAfter('')].join('|');
        check('multibox LM-B45 (pass 11) a: a server move ends the pending Add Player profile question, a same-server reopen keeps it, the end of the session ends it',
            askRes === 'move:false:0|keep:kept:3|:false:0', askRes);
    }

    /* pass 11 LM-B45 (b): the real _lmMbAskEnd(true): the menu the question opened during play closes only when
     * a player opened and the main player still plays */
    {
        const apSrc = rd('LMexpress/engine/core/app/app-profiles.js');
        const og = { play: true };
        const aCtx: Record<string, unknown> = { console: quiet, ogario: og, document: {}, $: () => ({ off() { return this; } }) };
        aCtx.window = aCtx;
        vm.createContext(aCtx);
        const endObj = vm.runInContext('({' + sourceAst.symbols(apSrc, 'app-profiles.js').members('_lmMbAskEnd') + '})', aCtx) as {
            _lmMbAskEnd(open: boolean): void; _lmMbAskMenu: boolean; _lmMbAskSlot: number; _lmMbAskToast: unknown; mbAddPlayer(): unknown; hideMenu(): void;
        };
        const askEnd = (unit: unknown, playing: boolean): string => {
            let hid = 0;
            og.play = playing;
            Object.assign(endObj, { _lmMbAskMenu: true, _lmMbAskSlot: 3, _lmMbAskToast: null, mbAddPlayer: () => unit, hideMenu: () => { hid++; } });
            endObj._lmMbAskEnd(true);
            return hid ? 'hidden' : 'menu';
        };
        const okAdd = askEnd({ number: 3 }, true), refusedAdd = askEnd(null, true), diedSince = askEnd({ number: 3 }, false);
        check('multibox LM-B45 (pass 11) b: the profile picked opens the player and closes the menu the question opened; a refused add or a death since keeps the menu',
            okAdd === 'hidden' && refusedAdd === 'menu' && diedSince === 'menu', JSON.stringify({ okAdd, refusedAdd, diedSince }));
        /* #146 RA-03-02: full _lmMbAsk -> manual reopen / prior-open menu / new life keeps menu open on add */
        {
            let menuVisible = false, shownCalls = 0, hiddenCalls = 0;
            const og32 = { play: true };
            const lm32 = { _connectSeq: 1, _lmLife: 10 };
            const a32Ctx: Record<string, unknown> = {
                console: quiet, ogario: og32, legendmod: lm32, profiles: [{ nick: 'One' }, { nick: 'Two' }],
                document: {}, $: () => ({ off() { return this; }, on() { return this; }, is: () => menuVisible }),
                toastr: { info: () => ({ length: 1 }), clear() { } },
                _lmG1tag: (_t: string, k: string) => k, _lmTH: (_k: string, d: string) => d,
                _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                lmMbPlayers: { count: () => 1, slots: {}, reserved: {}, get: () => null, setDeathMenuAt() { } },
                lmMbCapacity: () => 6, lmSettingSet() { }
            };
            a32Ctx.window = a32Ctx;
            const askSrc = sourceAst.symbols(apSrc, 'app-profiles.js').through('_lmMbAsk', '_lmMbAskEnd');
            vm.createContext(a32Ctx);
            const app32 = vm.runInContext('({' + askSrc + '})', a32Ctx) as {
                selectedProfile: number; mbSlots: number[]; _lmMenuRev: number;
                _lmMenuVisibleNow(): boolean; showMenu(): void; hideMenu(): void; mbAddPlayer(): unknown;
                _lmMbAsk(s: number): void; _lmMbAskEnd(o: boolean): void;
            };
            Object.assign(app32, {
                selectedProfile: 0, mbSlots: [], _lmMenuRev: 0,
                _lmMenuVisibleNow: () => menuVisible,
                showMenu() { shownCalls++; menuVisible = true; this._lmMenuRev++; },
                hideMenu() { hiddenCalls++; menuVisible = false; this._lmMenuRev++; },
                mbAddPlayer: () => ({ number: 2 })
            });
            app32._lmMbAsk(2);
            app32.showMenu(); // user explicitly reopened / claimed menu while picker stayed up
            app32._lmMbAskEnd(true);
            const manualKept = shownCalls === 2 && hiddenCalls === 0;
            shownCalls = 0; hiddenCalls = 0; menuVisible = true;
            app32._lmMbAsk(2); // menu ALREADY open manually before ask
            app32._lmMbAskEnd(true);
            const alreadyOpenKept = hiddenCalls === 0;
            shownCalls = 0; hiddenCalls = 0; menuVisible = false;
            app32._lmMbAsk(2);
            app32._lmMbAskEnd(true); // normal ask-owned open closes cleanly
            const normalClosed = shownCalls === 1 && hiddenCalls === 1;
            check('#146 RA-03-02: prior open or manually reopened menu survives Multibox profile confirmation while normal ask-owned open closes',
                manualKept && alreadyOpenKept && normalClosed, JSON.stringify({ manualKept, alreadyOpenKept, normalClosed }));
        }
    }

    /* pass 11 LM-B43: a packet flush of P1 while the multibox frame owns the camera leaves the camera where it is
     * (the real flushCellsData of world-session.js); without units it goes to the origin as before. Tab resume
     * (the real _lmResumeCam of render-2d-overlays.js) snaps to the multibox frame, not a stale main view */
    {
        const camAfter = (frame: { x: number; y: number } | null): string => {
            const dr = { camX: 900, camY: 600, getMultiboxFrame: () => frame };
            const lmC: Record<string, unknown> = {};
            const cCtx: Record<string, unknown> = {
                console: quiet, Object, Array, Math, Date, Map, drawRender: dr, legendmod: lmC,
                _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                _isExpandingLandClient: () => false
            };
            cCtx.window = cCtx;
            vm.createContext(cCtx);
            vm.runInContext(rd('LMexpress/engine/core/world/cell-index.js') + '\n' + rd('LMexpress/engine/core/world/world-session.js'), cCtx);
            Object.assign(lmC, { indexedCells: {}, cells: [], food: [], viruses: [], playerCells: [], playerCellsMulti: [], playerCellIDs: [], removedCells: [], playerSize: 100 });
            (lmC as { flushCellsData(p: boolean): void }).flushCellsData(true);
            return dr.camX + ',' + dr.camY;
        };
        const withUnits = camAfter({ x: 900, y: 600 }), alone = camAfter(null);
        const dr2: Record<string, unknown> = { getMultiboxFrame: () => ({ x: 100, y: 100 }), camX: 0, camY: 0 };
        const lm2: Record<string, unknown> = { viewX: -400, viewY: -300, playerSize: 100 };
        const rCtx: Record<string, unknown> = {
            console: quiet, Object, Math, Number, drawRender: dr2, legendmod: lm2, application: {},
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s))
        };
        rCtx.window = rCtx;
        vm.createContext(rCtx);
        vm.runInContext(rd('LMexpress/engine/core/render/render-2d-overlays.js'), rCtx);
        (dr2 as { _lmResumeCam(): void })._lmResumeCam();
        const resumed = dr2.camX + ',' + dr2.camY + '|' + lm2.viewX + ',' + lm2.viewY;
        dr2.getMultiboxFrame = () => null;
        lm2.viewX = 50; lm2.viewY = 60;
        (dr2 as { _lmResumeCam(): void })._lmResumeCam();
        const resumedAlone = dr2.camX + ',' + dr2.camY;
        check('render LM-B43 (pass 11): a P1 packet flush keeps the multibox camera (origin without units); tab resume snaps to the multibox frame and the view centre follows (the main view without units)',
            withUnits === '900,600' && alone === '0,0' && resumed === '100,100|100,100' && resumedAlone === '50,60',
            JSON.stringify({ withUnits, alone, resumed, resumedAlone }));
    }

    /* pass 12 LM-B48: the real Spect _lmReproject (unit-transform.js) moves a cell's jelly perimeter and the
     * centre of its last step with the cell (a mirrored source: x -> -x), so the next step does not lay it out
     * around the old place (the transform functions are a plain per-axis sign here) */
    {
        const uxSrc = rd('LMexpress/engine/spect/unit-transform.js');
        const xCtx: Record<string, unknown> = {
            console: quiet, Math, Number, Object,
            lmXfFwd: (v: number, axis: number, T: { s: number[] }) => v * T.s[axis]!,
            lmXfInv: (v: number, axis: number, T: { s: number[] }) => v * T.s[axis]!
        };
        xCtx.window = xCtx;
        vm.createContext(xCtx);
        const rp = vm.runInContext('({' + sourceAst.symbols(uxSrc, 'unit-transform.js').members('_lmReproject') + '})', xCtx) as { _lmReproject(o: unknown): void };
        const cell = { x: 1000, y: 0, targetX: 1000, targetY: 0, _lmGen: 1, removed: false, points: [{ x: 1100, y: 0 }, { x: 1000, y: 100 }], _lmJellyCX: 1000, _lmJellyCY: 0 };
        const unit = Object.assign(Object.create(rp), {
            connectionGeneration: 1, number: 2, player: false,
            _lmXf: () => ({ s: [-1, 1] }),
            _lmForEachUnitCell(fn: (c: unknown) => void) { fn(cell); }
        }) as { _lmReproject(o: unknown): void };
        unit._lmReproject({ s: [1, 1] });
        const got = [cell.x, cell._lmJellyCX, cell.points[0]!.x, cell.points[1]!.x].join();
        check('multibox LM-B48 (pass 12): a source reprojection (mirror) moves the jelly points and the centre of the last step with the cell',
            got === '-1000,-1000,-1100,-1000', got);
    }

    /* pass 12 LM-B47: the real _lmMbReattach (world-session.js): the main centre moves 0 -> 600 while a unit is
     * kept; the cursor, the view centre and the camera move with the reprojected unit in the same step (the
     * transform functions: drawn = world + main centre here), so the cursor loop aims at the same place */
    {
        const dr = { camX: 1000, camY: 0 };
        const lmR: Record<string, unknown> = {};
        let reproj = 0;
        const unitR = {
            number: 2, mapOffsetFixed: true, _lmRemoved: false,
            _lmXf: () => ({ mx: 600, my: 0 }),
            _lmReproject() { reproj++; }
        };
        const rCtx2: Record<string, unknown> = {
            console: quiet, Object, Array, Math, Date, Map, Number, drawRender: dr, legendmod: lmR,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmMbUnits: () => [unitR],
            lmXfFwd: (v: number, axis: number, T: { mx: number; my: number }) => v + (axis ? T.my : T.mx),
            lmXfInv: (v: number, axis: number, T: { mx: number; my: number }) => v - (axis ? T.my : T.mx)
        };
        rCtx2.window = rCtx2;
        vm.createContext(rCtx2);
        vm.runInContext(rd('LMexpress/engine/core/world/cell-index.js') + '\n' + rd('LMexpress/engine/core/world/world-session.js'), rCtx2);
        Object.assign(lmR, { _lmMbAnchor: { cx: 0, cy: 0, kx: 1, ky: 1 }, cursorX: 1200, cursorY: 200, viewX: 1000, viewY: 0 });
        const n = (lmR as { _lmMbReattach(): number })._lmMbReattach();
        const got = [n, reproj, lmR.cursorX, lmR.cursorY, lmR.viewX, dr.camX].join();
        check('multibox LM-B47 (pass 12): re-anchoring the kept units moves the cursor, the view centre and the camera with them (a cursor send before the next frame aims at the same place)',
            got === '1,1,1800,200,1600,1600', got);
    }

    /* #146 INT-RUNTIME-02 / US03 / RA-17-03: config provenance updates non-overridden config skins while
     * preserving user overrides; coalesced recovery resolves _lmSrvSkin without overwriting _lmProfileSkin;
     * accountDomainRuntimeReset resets upload state, equip epoch, and stale _lmSkinCreatePending */
    {
        const timers: Array<{ fn: () => void; ms: number }> = [];
        const docListeners: Record<string, Array<(e?: unknown) => void>> = {};
        const lmEvents: Record<string, Array<() => void>> = {};
        const vanillaskinsCalls: Array<[string, string | null | undefined, string | null | undefined]> = [];
        const liveCell = {
            id: 91, nick: 'Hero', targetNick: 'Hero', name: 'Hero', color: '#112233',
            _lmProfileSkin: true, _lmSrvSkin: 'skin_late', skin: 'https://user-profile.example/keep.png',
            removed: false, isFood: false, isVirus: false, isEjected: false, _lmGen: 1
        };
        const skCtx: Record<string, unknown> = {
            console: quiet, Object, Array, String, JSON, Map, Set, WeakMap, Math, Number, Date, RegExp,
            _RE_CLAN_TAG: /\{[^}]*\}/g,
            document: {
                addEventListener: (t: string, f: (e?: unknown) => void) => { (docListeners[t] || (docListeners[t] = [])).push(f); },
                getElementById: () => null
            },
            setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return timers.length; },
            clearTimeout() { },
            $() { return { text() { return this; }, prop() { return this; }, attr() { return this; }, val() { return ''; } }; },
            toastr: { info() { }, error() { }, warning() { } },
            lmT: (k: string) => k, _lmG1e: (s: unknown) => String(s), _lmG1tag: (t: string, k: string) => t + ':' + k,
            _lmTH: (k: string, d?: string) => d || k,
            LMEvents: { on: (n: string, f: () => void) => { (lmEvents[n] || (lmEvents[n] = [])).push(f); } },
            _lmSkinRes: () => ({
                registryLoaded: () => false,
                officialCustomUrl: (id: string) => id === 'skin_late' ? 'https://configs.agario.miniclippt.com/v2/' + id + '.png' : '',
                classify: () => 'custom',
                idUrl: () => ''
            }),
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            profiles: [], defaultmapsettings: { customSkins: true, vanillaSkins: true, ownVanillaSkin: true },
            ogarcopythelb: { nick: '', skinURL: '' },
            legendmod: {
                socket: { readyState: 1 }, _connectSeq: 1, _lmProtoEpoch: 1, gameMode: ':ffa',
                cells: [liveCell], indexedCells: { 91: liveCell },
                vanillaskins: (n: string, s: string | null | undefined, c: string | null | undefined) => {
                    vanillaskinsCalls.push([n, s, c]);
                    (skCtx.application as { customSkinsMap: Record<string, string> }).customSkinsMap[String(s)] = 'https://configs.agario.miniclippt.com/v2/' + String(s) + '.png';
                }
            },
            application: {
                customSkinsMap: Object.create(null), vanillaSkinKeys: Object.create(null), customSkinsCache: {}, nickSkinSeen: Object.create(null),
                selectedProfile: 0, checkSkinURL: (u: string) => u, loadSkin() { }
            },
            _lmBlankSkins: {}, EquippableSkins: [{ productId: 'skin_cfg', image: 'cfg1.png' }], FreeSkins: [],
            VanillaSkinUrlMap: { skin_cfg: 'https://v1.example/cfg1.png' },
            _lmSkinUploadState: { busy: true, originalButtonText: 'Uploading...' },
            _lmSkinEquipEpoch: 7,
            _lmSkinCreatePending: { createdAt: 1000, skinName: 'old', timeoutId: null, ownerCurrent: () => false }
        };
        skCtx.LM = skCtx.legendmod;
        skCtx.window = skCtx; skCtx.self = skCtx;
        vm.createContext(skCtx);
        vm.runInContext(rd('LMexpress/engine/core/app/app-skin-lookup.js'), skCtx, { filename: 'app-skin-lookup.js' });
        vm.runInContext(rd('LMexpress/engine/core/app/app-skin-upload.js'), skCtx, { filename: 'app-skin-upload.js' });
        const aaReset = /document\.addEventListener\('accountDomainRuntimeReset',[\s\S]*?\}\);/.exec(rd('LMexpress/engine/core/agar-config/agar-actions.js'));
        if (!aaReset) throw new Error('agar-actions.js accountDomainRuntimeReset handler not found');
        vm.runInContext(aaReset[0], skCtx, { filename: 'agar-actions.js#reset' });
        const appSk = skCtx.application as {
            customSkinsMap: Record<string, string>; vanillaSkinKeys: Record<string, string>;
            _lmSkinMarkConfig(k: string[], u: string, id: string, kind: 'map' | 'free'): void;
            _lmRefreshConfigSkins(): void; _lmScheduleSkinRecovery(): void;
        };
        appSk.customSkinsMap.skin_cfg = 'https://v1.example/cfg1.png';
        appSk.vanillaSkinKeys.skin_cfg = 'https://v1.example/cfg1.png';
        appSk._lmSkinMarkConfig(['skin_cfg'], 'https://v1.example/cfg1.png', 'skin_cfg', 'map');
        appSk.customSkinsMap.user_override = 'https://v1.example/cfg1.png';
        (skCtx.VanillaSkinUrlMap as Record<string, string>).skin_cfg = 'https://v2.example/cfg1.png';
        appSk._lmRefreshConfigSkins();
        const cfgRefreshed = appSk.customSkinsMap.skin_cfg === 'https://v2.example/cfg1.png' && appSk.customSkinsMap.user_override === 'https://v1.example/cfg1.png';

        appSk._lmScheduleSkinRecovery();
        const recTimer = timers.find((t) => t.ms === 0);
        if (recTimer) recTimer.fn();
        const recoveredOk = appSk.customSkinsMap.skin_late === 'https://configs.agario.miniclippt.com/v2/skin_late.png' &&
            liveCell._lmProfileSkin === true && liveCell.skin === 'https://user-profile.example/keep.png';

        (docListeners.accountDomainRuntimeReset || []).forEach((f) => f());
        const resetOk = !(skCtx._lmSkinUploadState as { busy: boolean }).busy &&
            skCtx._lmSkinEquipEpoch === undefined && skCtx._lmSkinCreatePending === null;
        check('#146 INT-RUNTIME-02 / US03 / RA-17-03: config provenance refreshes safely, coalesced recovery resolves _lmSrvSkin keeping _lmProfileSkin, account reset clears upload & pending state',
            cfgRefreshed && recoveredOk && resetOk, JSON.stringify({ cfgRefreshed, recoveredOk, resetOk, vanillaskinsCalls }));
    }

    /* #136 LAT-07: close-wait continuation ownership across A->B->C closing-socket reuse, direct cancel & listener replacement */
    {
        const clientJs = rd('LMexpress/engine/core/world/ws-client.js');
        const closeJs = rd('LMexpress/engine/core/world/ws-close.js');
        type Sock7 = { readyState: number; onclose: (() => void) | null; onopen?: unknown; onmessage?: unknown; onerror?: unknown; close(): void };
        type Lm7 = {
            serverType: string; _connectSeq: number; gameMode: string;
            socket: Sock7 | null; ws: Sock7 | null;
            _lmClosingSocket?: Sock7 | null; _lmCloseWaitTimer?: number | null;
            connect(u: string): void; closeConnection(): void;
        };
        const runLat07 = (scenario: 'supersede' | 'cancel' | 'close-first' | 'fallback-first' | 'handler-replaced') => {
            let tid = 0;
            const timers = new Map<number, { fn: () => void; ms: number }>();
            const finishes: string[] = [];
            const lm: Lm7 = {
                serverType: 'agario', _connectSeq: 1, gameMode: ':ffa', socket: null, ws: null,
                connect() { }, closeConnection() { }
            };
            const ctx7: Record<string, unknown> = {
                console: quiet, legendmod: lm, application: {}, ogario: {},
                WebSocket: { CLOSING: 2, CLOSED: 3 },
                lmSetRecLive() { },
                setTimeout: (fn: () => void, ms: number) => { const k = ++tid; timers.set(k, { fn, ms }); return k; },
                clearTimeout: (k: number) => { timers.delete(k); },
                _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
                lmProtocolAdapterFor: () => ({}),
                pauseVideos() { }
            };
            ctx7.window = ctx7;
            vm.createContext(ctx7);
            vm.runInContext(clientJs, ctx7, { filename: 'ws-client.js' });
            vm.runInContext(closeJs, ctx7, { filename: 'ws-close.js' });
            Object.assign(lm, {
                _lmConnResolve: () => ({ type: 'agario', domain: 'agario' }),
                _lmConnAccountSwitch: () => false,
                _lmConnResetOrientation() { },
                _lmConnTo() { },
                _lmConnResetLink(this: Lm7) { this.closeConnection(); },
                _lmConnResetServer(this: Lm7, u: string) { this.ws = null; this.serverType = 'agario'; void u; },
                _clearKeepalives() { },
                _lmResetFreezeDetector() { },
                _finishConnect: (u: string) => { finishes.push(u); }
            });
            const old: Sock7 = { readyState: 1, onclose: null, close() { this.readyState = 2; } };
            lm.socket = old;
            lm.connect('wss://b.arena.example:443');
            const bClose = old.onclose!;
            const bHandle = lm._lmCloseWaitTimer!;
            const bTimer = timers.get(bHandle)!;
            const queuedBeforeB = bTimer && bTimer.ms === 300 && typeof bClose === 'function' && finishes.length === 0;
            if (scenario === 'supersede') {
                lm.connect('wss://c.arena.example:443');
                const cClose = old.onclose!;
                const cHandle = lm._lmCloseWaitTimer!;
                const cTimer = timers.get(cHandle)!;
                const cReplacedB = cHandle !== bHandle && typeof cClose === 'function' && cClose !== bClose && lm._lmClosingSocket === old;
                bTimer.fn();
                bClose();
                const intactAfterStale = lm._lmClosingSocket === old && lm._lmCloseWaitTimer === cHandle && old.onclose === cClose && finishes.length === 0;
                old.readyState = 3;
                if (old.onclose) old.onclose();
                const atClose = finishes.slice();
                cTimer.fn();
                return { queuedBeforeB, cReplacedB, intactAfterStale, atClose, final: finishes };
            }
            if (scenario === 'cancel') {
                lm.closeConnection();
                bTimer.fn(); bClose();
                return { final: finishes };
            }
            if (scenario === 'handler-replaced') {
                const ext = () => { };
                old.onclose = ext;
                bTimer.fn();
                return { preserved: old.onclose === ext, final: finishes };
            }
            if (scenario === 'close-first') { old.readyState = 3; bClose(); bTimer.fn(); }
            else { bTimer.fn(); old.readyState = 3; bClose(); }
            return { final: finishes };
        };
        const sup = runLat07('supersede');
        const can = runLat07('cancel');
        const cf = runLat07('close-first');
        const ff = runLat07('fallback-first');
        const rep = runLat07('handler-replaced');
        check('#136 LAT-07: close-wait continuation checks timer/socket/seq ownership across A->B->C reuse, direct closeConnection cancel & listener preservation',
            sup.queuedBeforeB && sup.cReplacedB && sup.intactAfterStale &&
            sup.atClose!.join() === 'wss://c.arena.example:443' && sup.final.join() === 'wss://c.arena.example:443' &&
            can.final.length === 0 && cf.final.join() === 'wss://b.arena.example:443' &&
            ff.final.join() === 'wss://b.arena.example:443' && rep.preserved && rep.final.join() === 'wss://b.arena.example:443',
            JSON.stringify({ sup, can, cf, ff, rep }));
    }
    /* #186 MB-R04: single effective auto-respawn policy gates _lmGuestHolds and _lmTryElInitialSpawn */
    {
        const mbSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/multibox/mb-players.js'), 'utf8');
        const usSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/spect/unit-spawn.js'), 'utf8');
        const ms = { autoResp: false, mbAutoRespawn: true };
        const fakeUnit: Record<string, unknown> = {
            player: true, active: false, _lmHasSpawned: false, _lmServerType: 'expandingland',
            integrity: false, closedByUser: false, mapOffsetFixed: true, _lmSpawnGen: 0,
            connectionGeneration: 1, slotEpoch: 1, _lmDeadIdle: true, _lmIdleReq: 0,
            _lmSpawnReady: () => true, _lmSpawn: () => true
        };
        const r04Ctx: Record<string, unknown> = {
            window: null, legendmod: { play: false }, spects: [fakeUnit], LMEvents: { on() { }, emit() { } },
            defaultmapsettings: ms, Spect: function () { },
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
            Date, Math, Array, Object, Number, String, Boolean, Map, Set, setTimeout, clearTimeout
        };
        r04Ctx.window = r04Ctx;
        vm.createContext(r04Ctx);
        vm.runInContext(mbSrc, r04Ctx);
        vm.runInContext(usSrc, r04Ctx);
        const effOff = (r04Ctx.lmEffectiveAutoRespawn as () => boolean)();
        const spProto = (r04Ctx.Spect as { prototype: Record<string, () => boolean> }).prototype;
        const guestHoldWhenGlobalOff = spProto._lmGuestHolds.call(fakeUnit);
        fakeUnit._lmHasSpawned = true;
        const initSpawnWhenGlobalOff = spProto._lmTryElInitialSpawn.call(fakeUnit);
        ms.autoResp = true; ms.mbAutoRespawn = false;
        const soloP1 = { autoResp: true, mbAutoRespawn: false };
        r04Ctx.defaultmapsettings = soloP1;
        r04Ctx.spects = [];
        const effSolo = (r04Ctx.lmEffectiveAutoRespawn as () => boolean)();
        check('#186 MB-R04: global autoResp=false disables effective auto-respawn even with mbAutoRespawn=true, holds initial guest fallback and reconnect spawn',
            !effOff && guestHoldWhenGlobalOff && !initSpawnWhenGlobalOff && effSolo,
            JSON.stringify({ effOff, guestHoldWhenGlobalOff, initSpawnWhenGlobalOff, effSolo }));
    }

    /* #186 R07: ws-spawn 1800ms retry rechecks lmEffectiveAutoRespawn on auto retries while preserving manual retries */
    {
        const spawnSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-spawn.js'), 'utf8');
        const spawnSyms = sourceAst.symbols(spawnSrc, 'ws-spawn.js');
        const readyFn = spawnSyms.members('_lmSpawnReady');
        const nickFn = spawnSyms.members('sendNick');
        const timers07: Array<{ fn: () => void; ms: number }> = [];
        const units07: Array<Record<string, unknown>> = [{ player: true, active: true }];
        const ms07 = { autoResp: true, mbAutoRespawn: true };
        const ctx07: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, TextEncoder, ArrayBuffer, DataView, Uint8Array, Date, Math, Object, Array, Number, String, Boolean,
            setTimeout: (fn: () => void, ms: number) => { timers07.push({ fn, ms }); return timers07.length; },
            clearTimeout() { },
            LM: { integrity: true }, cookieCaptchaOK: false,
            defaultmapsettings: ms07,
            lmMbUnits: () => units07,
            lmMbAlive: () => false,
            lmMbFocused: () => null,
            lmMbChoicesEnd() { },
            lmSetMbUnit() { },
            multiboxPlayerEnabled: null,
            lmEffectiveAutoRespawn: () => ms07.autoResp === true && (!units07.length || ms07.mbAutoRespawn === true),
            lmSessionType: () => '',
            _isExpandingLandClient: () => false,
            _isElTokenHost: () => false,
            application: { _lmAutoRespDispatch: false, _lmBackgroundPlayDispatch: false, _lmManualPlayDispatch: false }
        };
        ctx07.window = ctx07;
        vm.createContext(ctx07);
        vm.runInContext(
            'var ogario = window.ogario = window.legendmod = { play: false, _lmLife: 1, _connectSeq: 1, _lmConnState: "live", connectionOpened: true, connectionIntegrity: true, clientKey: 7, serverType: "official", socket: { readyState: 1, OPEN: 1 }, _lmConnIs: function (s) { return this._lmConnState === s; }, isSocketOpen: function () { return true; }, createView: function (n) { return new DataView(new ArrayBuffer(n)); }, sendMessage: function (v) { this._sent.push(v); return true; }, flushCellsData: function () {}, ' +
            readyFn + ',\n' + nickFn + ' }; legendmod._sent = [];',
            ctx07
        );
        const lm07 = ctx07.legendmod as { sendNick(n: string): boolean; _sent: unknown[]; _lmSpawnAutoRetry?: boolean };
        const app07 = ctx07.application as { _lmAutoRespDispatch: boolean; _lmBackgroundPlayDispatch: boolean; _lmManualPlayDispatch: boolean };

        /* Auto respawn cancelled after settings toggle OFF before 1800ms retry fires */
        app07._lmAutoRespDispatch = true;
        lm07.sendNick('AutoNick');
        app07._lmAutoRespDispatch = false;
        const autoArmed = lm07._lmSpawnAutoRetry === true && lm07._sent.length === 1 && timers07.length === 1;
        ms07.autoResp = false;
        timers07[0]!.fn();
        const autoCancelledCount = lm07._sent.length;

        /* Manual spawn still retries at 1800ms even when autoResp=false */
        timers07.length = 0; lm07._sent.length = 0;
        lm07.sendNick('ManualNick');
        const manualFlagOff = lm07._lmSpawnAutoRetry === false;
        timers07[0]!.fn();
        const manualRetriedCount = lm07._sent.length;

        /* Manual background P1 spawn (_lmManualPlayDispatch) still retries at 1800ms when autoResp=false */
        timers07.length = 0; lm07._sent.length = 0;
        app07._lmBackgroundPlayDispatch = true; app07._lmManualPlayDispatch = true;
        lm07.sendNick('ManualBgNick');
        app07._lmBackgroundPlayDispatch = false; app07._lmManualPlayDispatch = false;
        timers07[0]!.fn();
        const manualBgRetriedCount = lm07._sent.length;

        check('#186 R07: ws-spawn 1800ms auto retry respects autoResp toggle while preserving manual and multibox manual retries',
            autoArmed && autoCancelledCount === 1 && manualFlagOff && manualRetriedCount === 2 && manualBgRetriedCount === 2,
            JSON.stringify({ autoArmed, autoCancelledCount, manualFlagOff, manualRetriedCount, manualBgRetriedCount }));
    }

    /* #186 R09: proto-arena + match-results emit gameStats even when P2 spawn cancels EL timer or packet arrives before last cell removal */
    {
        const mrSrc09 = fs.readFileSync(path.join(root, 'LMexpress/engine/core/ui/match-results.js'), 'utf8');
        const prSrc09 = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/proto-arena.js'), 'utf8');
        const uoSrc09 = fs.readFileSync(path.join(root, 'LMexpress/engine/spect/unit-own.js'), 'utf8');
        const goMethod09 = sourceAst.symbols(prSrc09, 'proto-arena.js').members('_lmProtoGameOver');
        const emitted09: Array<Record<string, unknown>> = [];
        const timers09: Array<{ id: number; fn: () => void; cleared: boolean }> = [];
        let tid09 = 1, modalShows09 = 0;
        const conn09: Record<string, unknown> = {
            _connectSeq: 3, _lmLife: 1, socket: { id: 1 }, play: false,
            _lmWorldReset() { }, updateProducts() { }, displayStats() { }
        };
        const ctx09: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } }, Date: { now: () => 5000 }, Math, Number, Array, Object, String, Boolean,
            setTimeout: (fn: () => void) => { const entry = { id: tid09++, fn, cleared: false }; timers09.push(entry); return entry.id; },
            clearTimeout: (id: number) => { const t = timers09.find((x) => x.id === id); if (t) t.cleared = true; },
            $: () => ({ stop: () => ({ show() { modalShows09++; } }) }),
            defaultmapsettings: { gameOverStats: true, autoResp: false },
            lmDeathScope: () => 'all',
            lmMbDeathMenuDue: () => true,
            _isExpandingLandClient: () => true,
            _rememberExpandingLandPlayerVisual() { }, _startExpandingLandDeathVisual() { },
            lmClearElDeathEffects() { },
            LMEvents: { _has: () => true, emit: (ev: string, d: Record<string, unknown>) => { if (ev === 'gameStats') emitted09.push(d); } },
            lmT: (k: string) => k, lmThemeEffective: () => ({}),
            profiles: [], lmUnitProfileIdx: () => 0,
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d)),
            document: { createElement: () => ({ innerHTML: '', firstChild: {}, querySelector: () => null, addEventListener() { }, remove() { } }), getElementById: () => null, body: { appendChild() { } } },
            _elDeathUiLockedUntil: 7000,
            Spect: function () { }, spects: [],
            lmMbPlayers: { ST: { ALIVE: 'alive' }, unitCan: () => true, setMainHeld() { } },
            lmSpectIdx: () => ({ push() { } }), lmCellIndex: { push() { } },
            loadMultiCellSkin() { }, lmTimeAlive() { }, lmMbPlayerEvent() { }, lmSetMbUnit() { },
            application: { _lmMmView: { at: 50 }, showMenu() { } },
            legendmod: conn09
        };
        ctx09.window = ctx09;
        vm.createContext(ctx09);
        vm.runInContext(mrSrc09, ctx09);
        vm.runInContext('Object.assign(legendmod, {' + goMethod09 + '});', ctx09);
        vm.runInContext(uoSrc09, ctx09);

        /* Case A: EL cinematic timer queued, then cancelled when P2 adopts its own cell */
        (conn09 as { _lmProtoGameOver(u: unknown, f: boolean, a: boolean): void })._lmProtoGameOver({ gameSessionStats: { highestMass: 420, finalMass: 420, timeTotal: 30 } }, false, true);
        const timerQueued = timers09.length === 1 && emitted09.length === 1 && emitted09[0]!.finalMass === 420;
        const p2Unit: Record<string, unknown> = {
            number: 1, connectionGeneration: 1, active: false, _lmLife: 0, _lmOwnCells: [], player: true,
            _lmOwnsId: () => true, getOwnPlayerCells: () => [],
            _lmClearElStartupTimer() { }, _lmUnitSync() { }, sendCursor() { }, _lmSyncOwnOrder() { }
        };
        (ctx09.Spect as { prototype: { _lmAdoptOwn(c: unknown): boolean } }).prototype._lmAdoptOwn.call(p2Unit, { id: 303, spectator: 1, _lmGen: 1, targetNick: '', skin: '' });
        const timerCancelledCleanly = timers09[0]!.cleared === true && ctx09._elGameOverStatsTimer === null && modalShows09 === 0;

        /* Case B: Early packet 62 while legendmod.play is still true (before final opcode-16 remove) */
        conn09._lmLife = 2; conn09._lmGameStatsSeen = null; conn09.play = true;
        ctx09._isExpandingLandClient = () => false;
        (conn09 as { _lmProtoGameOver(u: unknown, f: boolean, a: boolean): void })._lmProtoGameOver({ gameSessionStats: { highestMass: 777, finalMass: 777, timeTotal: 60 } }, false, true);
        const earlyPacketEmitted = emitted09.length === 2 && emitted09[1]!.finalMass === 777;

        check('#186 R09: gameStats emits even when secondary spawn cancels EL stats timer or packet 62 beats last cell removal',
            timerQueued && timerCancelledCleanly && earlyPacketEmitted,
            JSON.stringify({ timerQueued, timerCancelledCleanly, earlyPacketEmitted, emittedCount: emitted09.length, modalShows09 }));
    }
})();

testHelpers.finishPromise(
    Promise.all(pending).catch((e: unknown) => check('the checks that wait for promises ran to the end', false, e && typeof e === 'object' && 'stack' in e ? (e as { stack?: string }).stack : String(e))),
    () => {
        console.log(fail ? 'FAILED ' + fail : 'all ok');
        process.exit(fail ? 1 : 0);
    },
    'reconnect pending'
);
