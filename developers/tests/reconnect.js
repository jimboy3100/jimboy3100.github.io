/* Connection drops and replays (ogario/ogario.v4.js, ogario/ogario.v4.master.js):
 * 1. a server picked while a private-server auto-reconnect is pending (account-domain logout
 *    wait of 500 ms) is the one joined, not the old server;
 * 2. after agar.io reconnects give up, Play is enabled and reconnects;
 * 3. private-server retries last about 2 minutes, and the network coming back ('online')
 *    reopens the server after the retries gave up;
 * 4. the late error/close of the replay URL socket does not wipe a playing replay;
 * 5. text typed into the Join box does not stop the live recording.
 * The real LM.connect, _finishConnect, onClose, closeConnection, the 'online' listener,
 * master.onDisconnect / onConnect / setNick, lmPlayBlockReason and the recording step of
 * _lmHandlePacket run with stubs and a fake clock.
 * node developers/tests/reconnect.js */
'use strict';
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), path = require('path');
/* the engine's address helpers (stats/history-badges.js, loaded before ws-client.js and app-menu.js):
 * global for the code cut into new Function(), in the scope of the stubbed ones */
const HOST = require('./lib/host-helpers').hostHelpers();
Object.assign(global, HOST);
const root = path.join(__dirname, '..', '..');
const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const msrc = _lmReadSource('ogario/ogario.v4.master.js').replace(/\r\n/g, '\n');
let fail = 0;
const check = (n, c, info) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : ' (' + info + ')')); if (!c) fail++; };
/* checks that wait for promises (the Garix fingerprint, a Senpa module load): the result waits for them */
const pending = [];
const tick = () => new Promise((r) => setImmediate(r));
const cut = (s, from, to) => { const a = s.indexOf(from), b = a < 0 ? -1 : s.indexOf(to, a + from.length); if (a < 0 || b < 0) throw new Error('code not found: ' + from.trim()); return s.slice(a, b).replace(/,\s*$/, ''); };

/* ---- LM connection methods in a stubbed scope ---- */
const methods = [
    cut(src, '        connect(t) {\n', '        onOpen() {'),
    cut(src, '        onClose(t) {\n', '        replayfunctions() {'),
    /* connect() ends the map event of the server before with it */
    cut(src, '        _lmResetMapEvent() {\n', '        /* ms since the current map event began'),
    cut(src, '        closeConnection() {\n            /* P1 fix', '        isSocketOpen() {')
].join(',\n');
const onlineBody = (function () {
    const a = src.indexOf("    window.addEventListener('online', function () {\n", src.indexOf('    window.legendmod = LM;'));
    const b = src.indexOf('\n    });', a);
    if (a < 0 || b < 0) throw new Error("code not found: 'online' listener");
    return src.slice(src.indexOf('{', a + 40) + 1, b);
})();
function mkStub() {
    const f = function () { return p; };
    const p = new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 1 : k === 'then' ? undefined : p, set: () => true, apply: () => p });
    return p;
}
function world(opts) {
    const stub = mkStub();
    const w = { now: 0, timers: [], tid: 0, sockets: [], logouts: [], flushes: [], warns: [] };
    const setTimeout_ = (fn, ms) => { const id = ++w.tid; w.timers.push({ id, fn, at: w.now + (ms || 0) }); return id; };
    const clearTimeout_ = (id) => { const i = w.timers.findIndex(x => x.id === id); if (i >= 0) w.timers.splice(i, 1); };
    w.run = (t) => { for (; ;) { w.timers.sort((x, y) => x.at - y.at); if (!w.timers.length || w.timers[0].at > t) break; const x = w.timers.shift(); w.now = x.at; x.fn(); } w.now = t; };
    class WS { constructor(u) { this.url = u; this.readyState = 0; w.sockets.push(this); } send() { } close() { this.readyState = 3; } }
    WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3;
    let LM;
    const win = new Proxy({ agarioUID: opts.loggedIn ? 'uid' : '', expandingLandUID: '', logout: () => w.logouts.push(w.now), _lmReplayQuiet: false, master: undefined,
        core: { connect: (u) => LM.connect(u) } }, { get: (t, k) => k in t ? t[k] : stub, set: (t, k, v) => { t[k] = v; return true; } });
    const base = { window: win, WebSocket: WS, setTimeout: setTimeout_, clearTimeout: clearTimeout_, setInterval: () => 0, clearInterval: () => { },
        console: { log() { }, warn(m) { w.warns.push(String(m)); }, error() { } }, Date: { now: () => w.now }, Math: Object.assign(Object.create(Math), { random: () => 0.5 }),
        Object, Array, String, Number, Boolean, JSON, parseInt, URL, URLSearchParams, Promise, undefined, Error,
        _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : stub) });
    const noop = () => { };
    LM = Object.assign(new Function('scope', 'with (scope) { return ({' + methods + '}); }')(scope), {
        flushCellsData() { w.flushes.push(w.now); }, replayfunctions: noop, flushMegaFFAscore: noop,
        _lmResetFreezeDetector: noop, _lmNetDiagEnd: noop, createView: () => stub, sendMessage: noop, onOpen: noop, onMessage: noop,
        onError() { this.flushCellsData(); }, mapEvent: {}, decayInfo: {}
    });
    base.LM = LM;
    w.LM = LM;
    w.win = win;
    w.online = new Function('scope', 'with (scope) { return function () {' + onlineBody + '}; }')(scope);
    /* every socket opened from now on fails at once (network away) */
    w.failAll = () => { for (let i = 0; i < 30 && LM._reconnTimer; i++) { const t = w.timers.find(x => x.id === LM._reconnTimer); w.run(t.at); if (LM.socket && LM.socket.readyState === 0) { LM.socket.readyState = 3; LM.socket.onclose({ code: 1006 }); } } };
    return w;
}
const EL = 'wss://ffa.legendmod.ml:8080', AG = 'wss://live-arena-abcde.agar.io:443';

/* 1. agar.io picked during the logout wait while the old server's retry is pending */
(function () {
    const w = world({ loggedIn: true });
    w.LM.connect(EL); w.run(600);
    const s = w.LM.socket; s.readyState = 1;
    w.now = 10000; s.readyState = 3; s.onclose({ code: 1006 });
    const pending = !!w.LM._reconnTimer;
    w.run(10600); w.LM.connect(AG);
    w.run(13000);
    const after = w.sockets.slice(1).map(x => x.url);
    check('server picked during the logout wait: only it is opened, the old server\'s retry is dropped', pending && after.length === 1 && after[0] === AG && w.LM.ws === AG, JSON.stringify(after));
    w.online();
    check("'online' afterwards opens nothing", w.sockets.length === 2);
})();

/* 3. private server: retries last about 2 minutes; 'online' after the give-up reopens it */
(function () {
    const w = world({ loggedIn: false });
    w.LM.connect(EL); w.LM.socket.readyState = 1;
    w.now = 10000; w.LM.socket.readyState = 3; w.LM.socket.onclose({ code: 1006 });
    w.failAll();
    const gaveUpAfter = (w.now - 10000) / 1000;
    check('retries go on for about 2 minutes (gave up after ' + gaveUpAfter + ' s, ' + (w.sockets.length - 1) + ' tries)', gaveUpAfter >= 100 && !w.LM._reconnTimer, gaveUpAfter);
    w.now += 40000; const n = w.sockets.length; w.online();
    check("'online' after the give-up reopens the server once", w.sockets.length === n + 1 && w.LM.ws === EL && w.sockets[n].url === EL);
    w.online();
    check("a second 'online' while that socket connects opens nothing", w.sockets.length === n + 1);
    /* a give-up, then the player joins another server: 'online' leaves it alone */
    w.LM.socket.readyState = 3; w.LM.socket.onclose({ code: 1006 }); w.failAll();
    w.LM.connect('wss://imsolo.pro:2102/'); w.LM.socket.readyState = 3;
    const m = w.sockets.length; w.online();
    check("'online' never reopens a server the player has left", w.sockets.length === m);
})();

/* 3b. Play after the private server's retries gave up (state gave-up, toast "Press Play to reconnect"):
 * the play gate lets it through and Play / Spectate (the real master.setNick / spectate and
 * _lmPlayReconnect) reopen that server once through the reopen of 'online' (LM._lmReopenLost), not
 * master's agar.io reconnect; nothing for a server the player has left */
(function () {
    const w = world({ loggedIn: false }), L = w.LM;
    const pbr = new Function('window', cut(src, 'function lmPlayBlockReason(', '/* Applies lmPlayBlockReason') + '\nreturn lmPlayBlockReason;')({ LMPractice: null });
    const play = cut(msrc, '        /* Play / Spectate after a give-up', '        /*\n                setNick() {') + ',\n' + cut(msrc, '        spectate() {', '        updatePartyToken() {');
    const master = new Function('self', '$', 'fancyCount2', 'return ({' + play + '});')({ core: { sendNick() { }, sendSpectate() { } }, legendmod: L }, () => ({ val: () => 'me' }), (s) => s.length);
    let mReconnects = 0;
    master.login = () => { }; master.reconnect = () => { mReconnects++; }; master._lmFindGaveUp = false;
    L.connect(EL); L.socket.readyState = 1;
    w.flushes.length = 0; w.now = 10000; L.socket.readyState = 3; L.socket.onclose({ code: 1006 });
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
    L.socket.readyState = 3; L.socket.onclose({ code: 1006 }); w.failAll();
    const k = w.sockets.length; master.spectate();
    check('    ... the next give-up: Spectate reopens it too', L._lmConnState === 'connecting' && w.sockets.length === k + 1 && w.sockets[k].url === EL, L._lmConnState);
    L.socket.readyState = 3; L.socket.onclose({ code: 1006 }); w.failAll();
    L.connect('wss://imsolo.pro:2102/'); L.socket.readyState = 3;
    const j = w.sockets.length; master.setNick();
    check('    ... Play never reopens a server the player has left', w.sockets.length === j && !mReconnects);
})();

/* 4. replay URL: its socket's late error/close does not flush the replayed world */
(function () {
    const w = world({ loggedIn: false });
    w.LM.connect('wss://imsolo.pro.replay:2000');
    const s = w.LM.socket;
    w.flushes.length = 0;
    w.now = 700; s.readyState = 3; s.onerror({}); s.onclose({ code: 1006 });
    check('replay socket failing after playback started: no flush, no reconnect', w.flushes.length === 0 && !w.LM._reconnTimer, JSON.stringify(w.flushes));
    w.LM.connect(EL); const e = w.LM.socket; w.flushes.length = 0; e.readyState = 3; e.onerror({}); e.onclose({ code: 1006 });
    check('a real server failing still flushes and retries', w.flushes.length === 2 && !!w.LM._reconnTimer);
})();

/* 4b. Expanding Land through another host name: the beacon's serverType makes it reconnect; the
 * beacon's game mode does not outlive the connection */
(function () {
    const w = world({ loggedIn: false }), PX = 'wss://el-proxy.example.net:443';
    w.LM.connect(PX); const s = w.LM.socket; s.readyState = 1;
    w.LM.serverType = 'expandingland'; w.LM.gameMode = ':teams';
    w.now = 5000; s.readyState = 3; s.onclose({ code: 1006 });
    check('proxied Expanding Land (beacon seen): auto-reconnect is armed', !!w.LM._reconnTimer);
    w.LM.connect('wss://some-other.example.org:443');
    check('the Expanding Land game mode is reset on the next connect', w.LM.gameMode !== ':teams', w.LM.gameMode);
    w.LM.serverType = 'private'; const t = w.LM.socket; t.readyState = 3; t.onclose({ code: 1006 });
    check('an unknown private host (no beacon) still does not auto-reconnect', !w.LM._reconnTimer);
    /* Garix (garix.io, no integrity: master does not retry it): a drop is retried like the other
     * known private servers (it stayed idle with no retry, no toast and Play off) */
    const g = world({ loggedIn: false }), GX = 'wss://eu.garix.io:443';
    g.LM.connect(EL); const gs = g.LM.socket; gs.readyState = 1;
    g.LM.ws = GX; g.LM.serverType = 'garix'; g.LM.integrity = false;
    g.now = 5000; gs.readyState = 3; gs.onclose({ code: 1006 });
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
        const xs = XL.socket, opened = x.sockets.length === before + 1 && xs === x.sockets[before] && xs.url === GX;
        xs.readyState = 1; xs.onopen();
        x.now = 5000; xs.readyState = 3; xs.onclose({ code: 1006 });
        check('Garix through its own connect path (fingerprint, then the socket): a drop arms the auto-reconnect (reconnect-wait)',
            typed === 'garix' && prints === 1 && opened && !!XL._reconnTimer && XL._lmReconnWs === GX && XL._lmConnState === 'reconnect-wait',
            [typed, prints, opened, !!XL._reconnTimer, XL._lmReconnWs, XL._lmConnState].join(' / '));
        const n = x.sockets.length, t = x.timers.find((y) => y.id === XL._reconnTimer);
        if (t) x.run(t.at);
        await tick();
        check('    ... the retry reopens Garix through the same path (fingerprint again, one new socket to the same server)',
            prints === 2 && x.sockets.length === n + 1 && x.sockets[n].url === GX && XL.socket === x.sockets[n] && XL.serverType === 'garix',
            [prints, x.sockets.length - n, XL.serverType].join(' / '));
    })());
})();

/* 4b2. A script's LMEvents 'disconnect' handler connects to another private server inside onClose:
 * the private retry is not armed for the closed one, and no later retry reopens either server (the
 * closed server and _connectSeq are read before the event, not after the handler's connect) */
(function () {
    const w = world({ loggedIn: false }), L = w.LM, PICK = 'wss://picked.legendmod.ml:8080';
    w.win.legendmod = L; /* LMEvents disconnect is the main connection's */
    L.connect(EL); const s = L.socket; s.readyState = 1;
    w.win.LMEvents = { _has: () => true, emit: () => { w.win.LMEvents = undefined; L.connect(PICK); } };
    w.now = 10000; s.readyState = 3; s.onclose({ code: 1006 });
    const opened = w.sockets.length;
    check("'disconnect' handler connects elsewhere inside onClose: no retry is armed", !L._reconnTimer && L.ws === PICK && w.sockets[opened - 1].url === PICK);
    w.sockets[opened - 1].readyState = 1; /* the picked server opened (else its 10 s connect timeout retries it) */
    w.run(200000);
    check('...and no retry opens a socket later (the handler\'s connection is left alone)', w.sockets.length === opened && L.ws === PICK, JSON.stringify(w.sockets.slice(opened).map(x => x.url)));
})();

/* 4c. Connection state (ws-client _lmConnTable): the real connect, _finishConnect, onOpen, onMessage
 * and onClose walk connect > open > close > retries > give-up and a replay with no illegal step;
 * an illegal step is counted and still applied */
(function () {
    const w = world({ loggedIn: false }), L = w.LM, counts = {}, seq = [];
    w.win.lmCounters = { inc: (k) => { counts[k] = (counts[k] || 0) + 1; } };
    /* the real onOpen and onMessage (handleMessage, the packet switch, is not part of this) */
    const stub = mkStub(), noop = () => { };
    const base = { window: w.win, LM: L, console: { log: noop, warn: noop, error: noop }, Date: { now: () => w.now }, setTimeout: () => 0, clearTimeout: noop,
        setInterval: () => 0, clearInterval: noop, Object, Array, String, Number, Boolean, JSON, Math, undefined };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : stub) });
    const real = new Function('scope', 'with (scope) { return ({' + cut(src, '        onOpen() {\n', '        onError(t) {') + '}); }')(scope);
    Object.assign(L, { onOpen: real.onOpen, onMessage: real.onMessage, handleMessage: noop, _lmNetDiagStart: noop });
    const to = L._lmConnTo;
    L._lmConnTo = function (n, why, from) { const r = to.call(this, n, why, from); if (r) seq.push(n); return r; };
    L.connect(EL); const s = L.socket;
    /* step 4: _lmConnIs('live') next to an open socket says what connectionOpened said */
    const liveSame = () => { const so = !!L.socket && L.socket.readyState === 1; return (so && !!L.connectionOpened) === (so && L._lmConnIs('live')); };
    s.readyState = 1; s.onopen();
    const opened = L._lmConnState, live1 = liveSame() && L._lmConnIs('live');
    s.onmessage({ data: new ArrayBuffer(4) });
    check("state: after the real onOpen and the first packet, _lmConnIs('live') equals connectionOpened with the socket open", live1 && liveSame() && L._lmConnIs('live'));
    w.now = 10000; s.readyState = 3; s.onclose({ code: 1006 });
    w.failAll();
    const head = seq.slice(0, 5).join(), tail = seq.slice(-3).join(), mid = seq.slice(5, -3).join();
    check('state: connect > handshaking (onOpen) > open (first packet) > closing > reconnect-wait',
        opened === 'handshaking' && head === 'connecting,handshaking,open,closing,reconnect-wait', seq.join());
    check('state: each retry is connecting > closing > reconnect-wait, the last one ends in gave-up',
        tail === 'connecting,closing,gave-up' && /^(connecting,closing,reconnect-wait,?)*$/.test(mid) && L._lmConnState === 'gave-up' && !L._reconnTimer, seq.join());
    seq.length = 0;
    L.connect('wss://imsolo.pro.replay:2000');
    const rs = L.socket; rs.readyState = 3; rs.onerror({}); rs.onclose({ code: 1006 });
    const inReplay = L._lmConnState;
    L.connect('wss://unknown-host.example.org:443');
    check('state: a replay is connecting > replay, its failing socket leaves it there, the next connect leaves it',
        inReplay === 'replay' && seq.join() === 'connecting,replay,connecting', seq.join());
    /* the server rejected the client version on this connection (opcode 128), no reconnect path */
    L._lmClientOutdated = L._connectSeq; const u = L.socket; u.readyState = 3; u.onclose({ code: 1000 });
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
    L.connect(EL); const ev = L.socket; ev.readyState = 1; L._lmConnTo('handshaking', 'socket open'); L._lmConnTo('open', 'server data');
    w.now = 60000; ev.readyState = 3; ev.onclose({ code: 1006 });
    check('state: a connect inside onClose keeps connecting (onClose tries no retry step after it)', L._lmConnState === 'connecting' && L.ws === 'wss://picked.legendmod.ml:8080' && counts.illegalConnTransitions === 5 && !L._reconnTimer, L._lmConnState + ' ' + L.ws + ' ' + counts.illegalConnTransitions);
    w.win.LMEvents = undefined; w.win.legendmod = undefined;
})();

/* 4d. Connection state, the other flows: every _lmConnTo call in LMexpress/ names a row of
 * _lmConnTable and every row has a caller; a server switch while open, core.disconnect (open,
 * reconnect-wait), Practice (start from open and from reconnect-wait, its end, a connect replacing
 * it), the delt.io connect timeout, master's recovery and give-up at the end of onClose, a late
 * master give-up, a connect master makes inside onClose, and a replay all walk the table with no
 * illegal step */
(function () {
    const table = cut(src, '        _lmConnTable: [', '        ],');
    const rows = [...table.matchAll(/\['([^']+)', '([^']+)', '([^']+)'\]/g)].map(m => ({ from: m[1], why: m[2], to: m[3] }));
    const calls = [];
    (function walk(d) {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) { if (!/^(vendor|extension)$/.test(e.name)) walk(p); continue; }
            if (!/\.js$/.test(e.name) || /\.min\.js$|ogario\.v4\.js$/.test(e.name)) continue;
            const s = fs.readFileSync(p, 'utf8');
            for (const m of s.matchAll(/_lmConnTo\('([^']+)', '([^']+)'/g)) calls.push({ to: m[1], why: m[2], at: path.relative(root, p).replace(/\\/g, '/') });
        }
    })(path.join(root, 'LMexpress'));
    const unknown = calls.filter(c => !rows.some(r => r.to === c.to && r.why === c.why));
    const unused = rows.filter(r => !calls.some(c => r.to === c.to && r.why === c.why));
    check('state: every _lmConnTo call names a row of _lmConnTable (' + calls.length + ' calls, ' + rows.length + ' rows)', calls.length >= 15 && rows.length >= 17 && !unknown.length, JSON.stringify(unknown));
    check('state: every row of _lmConnTable has a caller', !unused.length, JSON.stringify(unused));

    const w = world({ loggedIn: false }), L = w.LM, counts = {}, seq = [];
    w.win.lmCounters = { inc: (k) => { counts[k] = (counts[k] || 0) + 1; } };
    const to = L._lmConnTo;
    L._lmConnTo = function (n, why, from) { const r = to.call(this, n, why, from); if (r) seq.push(n); return r; };
    /* step 4: after every action, with the socket open, _lmConnIs('live') says what connectionOpened says */
    const diff = [], probe = (at) => { const so = !!L.socket && L.socket.readyState === 1; if ((so && !!L.connectionOpened) !== (so && L._lmConnIs('live'))) diff.push(at + ' ' + L._lmConnState + '/' + L.connectionOpened); };
    /* onOpen: handshaking, then connectionOpened (the handshake sent) */
    const open = (u) => { L.connect(u); probe('connect'); const s = L.socket; s.readyState = 1; L._lmConnTo('handshaking', 'socket open'); L.connectionOpened = true; probe('open'); L._lmConnTo('open', 'server data'); probe('data'); return s; };
    const drop = (s, code) => { s.readyState = 3; s.onclose({ code: code || 1006 }); probe('close'); };
    /* the calls of core.disconnect (core-init.js) and of Practice's start / teardown (practice.js) */
    const disconnect = () => { L._connectSeq++; L.closeConnection(); L._lmConnTo('idle', 'disconnect'); probe('disconnect'); };
    const practiceStart = () => { L.closeConnection(); L.socket = { readyState: 1, OPEN: 1, _lmPractice: true, close() { } }; L.connectionOpened = true; L._lmConnTo('practice', 'practice start'); probe('practice'); };
    const practiceEnd = () => { L.socket = null; L.ws = null; L.connectionOpened = false; L._lmConnTo('idle', 'practice end'); probe('practice end'); };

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
    const dt = w.timers.find(x => x.at - w.now === 8000);
    if (dt) w.run(dt.at);
    check('state: the delt.io connect timeout is connecting > closing > reconnect-wait', !!dt && seq.join() === 'connecting,closing,reconnect-wait', seq.join());
    disconnect();
    /* agar.io (master's reconnect): recovery, give-up and a connect made inside onClose */
    const m = w.win.master = { connectionGeneration: 1, _unexpectedFails: 0, _lmRealmTimer: null, _lmFindGaveUp: false, mode: 'recovery', onDisconnect() {
        if (this.mode === 'recovery') this._unexpectedFails++;
        else if (this.mode === 'give-up') this._lmFindGaveUp = true;
        else if (this.mode === 'reconnect') L.connect(AG);
    } };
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
    const kinds = ['idle', 'connecting', 'replay', 'handshaking', 'open', 'closing', 'reconnect-wait', 'gave-up', 'outdated', 'practice'].filter(st => { L._lmConnState = st; return L._lmConnIs('live'); });
    check("state: _lmConnIs('live') is handshaking, open and practice only", kinds.join() === 'handshaking,open,practice', kinds.join());
})();

/* 4e. Connection watchdog (_lmConnWatch) with the real connect, _finishConnect, onOpen, onMessage and onClose:
 * a socket of any server still connecting after 10 s, and an open one with no server data for 15 s, close
 * through onClose (connecting / handshaking > closing > reconnect-wait, no illegal step); the first data ends
 * it; a replay and Practice arm none (a black-holed server waited for the OS TCP timeout, or for ever) */
pending.push((async function () {
    const w = world({ loggedIn: false }), L = w.LM, counts = {}, seq = [];
    w.win.lmCounters = { inc: (k) => { counts[k] = (counts[k] || 0) + 1; } };
    const stub = mkStub(), noop = () => { };
    const base = { window: w.win, LM: L, console: { log: noop, warn: noop, error: noop }, Date: { now: () => w.now }, setTimeout: () => 0,
        clearTimeout: (id) => { const i = w.timers.findIndex(x => x.id === id); if (i >= 0) w.timers.splice(i, 1); },
        setInterval: () => 0, clearInterval: noop, Object, Array, String, Number, Boolean, JSON, Math, undefined };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : stub) });
    const real = new Function('scope', 'with (scope) { return ({' + cut(src, '        onOpen() {\n', '        onError(t) {') + '}); }')(scope);
    Object.assign(L, { onOpen: real.onOpen, onMessage: real.onMessage, handleMessage: noop, _lmNetDiagStart: noop });
    const to = L._lmConnTo;
    L._lmConnTo = function (n, why, from) { const r = to.call(this, n, why, from); if (r) seq.push(n); return r; };
    const reset = () => { L._connectSeq++; L.closeConnection(); L._lmConnTo('idle', 'disconnect'); w.timers.length = 0; seq.length = 0; };
    const after = (ms) => w.run(w.now + ms);
    /* the real play gate (mb-camera-hud.js): Play waits while the closed socket is kept */
    const playGate = new Function('window', cut(src, 'function lmPlayBlockReason(', '/* Applies lmPlayBlockReason') + '\nreturn lmPlayBlockReason;')({ LMPractice: null });

    L.connect(EL); const s0 = L.socket; after(9999); const early = seq.join(); after(1);
    check('watchdog: a private server still connecting after 10 s: connecting > closing > reconnect-wait (not at 9.999 s)',
        early === 'connecting' && seq.join() === 'connecting,closing,reconnect-wait', early + ' / ' + seq.join());
    check("watchdog: the closed socket stays LM.socket during the retry wait, as after any close (Play waits: 'closed')",
        L.socket === s0 && !!s0 && s0.readyState !== 1 && playGate(L, 0, null) === 'closed', (L.socket === s0) + ' / ' + JSON.stringify(playGate(L, 0, null)));
    /* every retry black-holed too: the 2-minute cap gives up; Play is enabled again (Play reopens, 3b) */
    after(600000);
    check("watchdog: retries black-holed until the give-up (gave-up): Play is not blocked any more",
        L._lmConnState === 'gave-up' && !L._reconnTimer && playGate(L, 0, null) === '', L._lmConnState + ' / ' + JSON.stringify(playGate(L, 0, null)));
    reset();
    L.connect(EL); let s = L.socket; s.readyState = 1; s.onopen(); after(14999); const opened = seq.join(); after(1);
    check('watchdog: open with no server data for 15 s: handshaking > closing > reconnect-wait (not at 14.999 s)',
        opened === 'connecting,handshaking' && seq.join() === 'connecting,handshaking,closing,reconnect-wait', opened + ' / ' + seq.join());
    reset();
    L.connect(EL); s = L.socket; s.readyState = 1; s.onopen(); after(3000); s.onmessage({ data: new ArrayBuffer(4) });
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
    w.win._SenpaModule = { create(u, onOpen, onClose) { return { readyState: 0, send() { }, close() { this.readyState = 3; onClose({ code: 1006, reason: '' }); } }; } };
    const oc = L.onClose; let closes = 0;
    L.onClose = function (t) { closes++; return oc.call(this, t); };
    L._reconnAttempts = 0; L._reconnStartTime = 0;
    L.connect('wss://eu.senpa.io:443'); const ss = L.socket; ss.readyState = 1; L.onOpen(); after(15000);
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
    w.win._SenpaModule = { create(u, onOpen, onClose) { return { send() { }, close() { onClose({ code: 1006, reason: '' }); } }; } };
    L.onClose = function (t) { closes++; return oc.call(this, t); };
    L.connect('wss://eu.senpa.io:443'); const sn = L.socket; after(9999); const sEarly = seq.join(); after(1);
    L.onClose = oc;
    check('watchdog: a Senpa socket that never opens (no readyState): connecting > closing > reconnect-wait after 10 s, onClose once',
        sEarly === 'connecting' && seq.join() === 'connecting,closing,reconnect-wait' && closes === 1 && L.socket === sn && !!L._reconnTimer,
        sEarly + ' / ' + seq.join() + ' / ' + closes);
    /* a failed module load, and a loaded module without create(): this connect never opens a socket */
    reset();
    L._reconnAttempts = 0; L._reconnStartTime = 0;
    w.win._SenpaModule = undefined;
    w.win._senpaModuleLoad = { then(ok, bad) { bad(new Error('no load')); } };
    L.connect('wss://eu.senpa.io:443');
    const sFailed = seq.join(), sFailRetry = !!L._reconnTimer;
    reset();
    L._reconnAttempts = 0; L._reconnStartTime = 0;
    w.win._SenpaModule = {};
    w.win._senpaModuleLoad = { then(ok) { ok(); } };
    L.connect('wss://eu.senpa.io:443');
    check('Senpa: a failed module load and a module without create(): connecting > closing > reconnect-wait (retried), not connecting for good',
        sFailed === 'connecting,closing,reconnect-wait' && sFailRetry && seq.join() === 'connecting,closing,reconnect-wait' && !!L._reconnTimer, sFailed + ' / ' + seq.join());
    /* the load fails later, as in the browser (a real Promise rejected after connect() returned):
     * connecting until then, then the failure handler: closing > reconnect-wait, onClose once */
    reset();
    L._reconnAttempts = 0; L._reconnStartTime = 0; closes = 0;
    w.win._SenpaModule = undefined;
    let rejectLoad = (e) => { };
    w.win._senpaModuleLoad = new Promise((ok, bad) => { rejectLoad = bad; });
    L.onClose = function (t) { closes++; return oc.call(this, t); };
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
    check('watchdog: no illegal transition in these flows', !counts.illegalConnTransitions, JSON.stringify(counts));
})());

/* 2. agar.io: after 8 failed reconnects Play is enabled and reconnects */
(function () {
    const od = cut(msrc, '        onDisconnect() {', '        recaptchaRequested() {');
    const oc = cut(msrc, '        onConnect() {', '        onDisconnect() {');
    const sn = cut(msrc, '        /* Play / Spectate after a give-up', '        /*\n                setNick() {');
    const pbr = cut(src, 'function lmPlayBlockReason(', '/* Applies lmPlayBlockReason');
    let now = 1e6; const timers = []; let reconnects = 0;
    const self = { core: { sendNick() { } }, legendmod: { serverType: 'agario' } };
    const window = { LMPractice: null };
    const master = new Function('self', 'window', 'Date', 'setTimeout', 'clearTimeout', 'console', 'toastr', '_lmMTag', '_lmMT', '$', 'fancyCount2',
        'return ({' + od + ',\n' + oc + ',\n' + sn + '});')(self, window, { now: () => now }, (f, t) => { timers.push({ f, at: now + t }); return timers.length; }, () => { }, { log() { }, warn() { }, error() { } },
        { error() { }, warning() { } }, () => '', (k, d) => d, () => ({ val: () => 'me' }), (s) => s.length);
    master.reconnect = () => { reconnects++; master._lastConnectAt = now; }; master.login = () => { }; master.connectionGeneration = 1; master.serverIP = 'x'; master._lastConnectAt = now;
    for (let i = 0; i < 9; i++) { master.onDisconnect(); timers.sort((a, b) => a.at - b.at); while (timers.length) { const t = timers.shift(); now = t.at; t.f(); } }
    const lmPlayBlockReason = new Function('window', pbr + '\nreturn lmPlayBlockReason;')(window);
    const LM = { socket: { readyState: 3 }, ws: 'wss://live-arena-x.agar.io', serverType: 'agario' };
    check('after the give-up the play buttons are enabled', lmPlayBlockReason(LM, 0, master) === '', lmPlayBlockReason(LM, 0, master));
    const r0 = reconnects; master.setNick();
    check('Play after the give-up reconnects once', reconnects - r0 === 1);
    master.setNick();
    check('the next Play does not reconnect again', reconnects - r0 === 1);
    for (let i = 0; i < 9; i++) { master.onDisconnect(); timers.sort((a, b) => a.at - b.at); while (timers.length) { const t = timers.shift(); now = t.at; t.f(); } }
    master.onConnect(); const r1 = reconnects; master.setNick();
    check('a server joined after the give-up: Play does not reconnect', reconnects === r1 && !master._lmFindGaveUp);
})();

/* 2b. AP-18: a connection the server rejected as an outdated client (opcode 128,
 * _lmClientOutdated = its _connectSeq) closes without an automatic reconnect or server hop and
 * without the generic connection-lost handling; a connection the user starts afterwards works */
(function () {
    /* private server: no retry armed, nothing for 'online' to reopen */
    const w = world({ loggedIn: false });
    w.LM.connect(EL); const s = w.LM.socket; s.readyState = 1;
    w.LM._lmClientOutdated = w.LM._connectSeq;
    w.now = 5000; s.readyState = 3; s.onclose({ code: 1006 });
    check('AP-18 private server, outdated client: no auto-reconnect armed', !w.LM._reconnTimer && !w.LM._reconnAttempts && w.LM._lmReconnWs === null && w.LM._lmReconnGaveUpWs === null);
    const n = w.sockets.length; w.run(200000); w.online();
    check("AP-18 private server, outdated client: nothing reopens it later (timers, 'online')", w.sockets.length === n);
    w.LM.connect(EL);
    check('AP-18 a connect the user starts afterwards opens the server', w.sockets.length === n + 1 && w.LM.ws === EL && w.LM._lmClientOutdated !== w.LM._connectSeq);
    const s2 = w.LM.socket; s2.readyState = 1; s2.readyState = 3; s2.onclose({ code: 1006 });
    check('AP-18 that new connection dropping (not outdated): auto-reconnect as usual', !!w.LM._reconnTimer);
    /* an older connection's flag does not stop the reconnect of the current one */
    const w2 = world({ loggedIn: false });
    w2.LM.connect(EL); w2.LM._lmClientOutdated = w2.LM._connectSeq; w2.LM.connect(EL);
    const s3 = w2.LM.socket; s3.readyState = 1; s3.readyState = 3; s3.onclose({ code: 1006 });
    check('AP-18 the flag of an earlier connection is ignored', !!w2.LM._reconnTimer);
    /* agar.io: master.onDisconnect is told, so it still sees the close (connectionActive) */
    const w3 = world({ loggedIn: false }); const calls = [];
    w3.win.master = { onDisconnect: (c) => calls.push(c) };
    w3.LM.connect(AG); w3.LM.integrity = true; const s4 = w3.LM.socket; s4.readyState = 1;
    w3.LM._lmClientOutdated = w3.LM._connectSeq; s4.readyState = 3; s4.onclose({ code: 1006 });
    w3.LM.connect(AG); w3.LM.integrity = true; const s5 = w3.LM.socket; s5.readyState = 1; s5.readyState = 3; s5.onclose({ code: 1006 });
    check('AP-18 agar.io: onClose tells master.onDisconnect which close was an outdated client',
        calls.length === 2 && calls[0].clientOutdated === true && calls[1].clientOutdated === false && !w3.LM._reconnTimer, JSON.stringify(calls.map(c => c.clientOutdated)));

    /* master.onDisconnect: no reconnect, no give-up toast; an intended replacement still connects */
    const od = cut(msrc, '        onDisconnect() {', '        recaptchaRequested() {');
    let now = 1e6; const timers = []; let reconnects = 0; const toasts = [], connects = [];
    const self = { core: { connect: (u) => connects.push(u) }, legendmod: { serverType: 'agario' } };
    const window = {};
    const master = new Function('self', 'window', 'Date', 'setTimeout', 'clearTimeout', 'console', 'toastr', '_lmMTag', '_lmMT',
        'return ({' + od + '});')(self, window, { now: () => now }, (f, t) => { timers.push({ f, at: now + t }); return timers.length; }, () => { }, { log() { }, warn() { }, error() { } },
        { error: (t) => toasts.push(t), warning: (t) => toasts.push(t) }, () => '', (k, d) => d);
    master.reconnect = () => { reconnects++; master._lastConnectAt = now; }; master.connectionGeneration = 1; master.serverIP = 'x'; master._lastConnectAt = now;
    const flush = () => { timers.sort((a, b) => a.at - b.at); while (timers.length) { const t = timers.shift(); now = t.at; t.f(); } };
    for (let i = 0; i < 12; i++) { master.connectionActive = true; master.onDisconnect({ ws: AG, connectSeq: i + 1, socket: {}, clientOutdated: true }); flush(); }
    check('AP-18 master: outdated-client closes neither reconnect nor hop server nor toast', reconnects === 0 && toasts.length === 0 && !master._unexpectedFails && window._lwReconnecting !== true && master.connectionActive === false);
    master.onDisconnect({ ws: AG, connectSeq: 20, socket: {}, clientOutdated: false }); flush();
    check('AP-18 master: a normal drop afterwards reconnects as usual', reconnects === 1);
    master.intentionalDisconnect = true; master.pendingConnection = { ws: 'wss://picked.agar.io', generation: master.connectionGeneration };
    master.onDisconnect({ ws: AG, connectSeq: 21, socket: {}, clientOutdated: true });
    check('AP-18 master: a server the user picked still opens when the outdated socket closes', connects.length === 1 && connects[0] === 'wss://picked.agar.io' && reconnects === 1);
})();

/* 5. recording goes on while a replay token is typed into the Join box */
(function () {
    const a = src.indexOf('            /* every game is recorded; it stops at 100 MB'), b = src.indexOf('            var textDecoder = window._textDecoderSIMD', a);
    if (a < 0 || b < 0) throw new Error('code not found: recording step');
    const step = src.slice(a, b);
    /* the real writer (updateServerInfo's) and reader of the box */
    const tb = cut(src, 'function _lmSetTokenBox(sel, value) {', '/* The Private list entries');
    const rf = src.slice(src.indexOf('function lmRecRoom('), src.indexOf('\n}\n', src.indexOf('function lmRecRoom(')) + 3);
    const box = { value: '', _lmHeld: null, _lmTyped: false };
    const document = { getElementById: () => box, activeElement: null, addEventListener() { } };
    const $ = () => ({ val: (v) => { if (v === undefined) return box.value; box.value = v; }, each: (fn) => fn.call(box) });
    const window = { _lmRecLive: true, RecordedProtocol: { 'ffa.legendmod.ml:8080': [] }, temporaryRecordedProtocol: 'ffa.legendmod.ml:8080', catholicCalculator: 0, _lmRecSlotBytes: 0, _lmRecFull: false, _lmRecChkAt: 1e9, _lmRecBudgetCheck() { }, _lmRecKeepLatest() { } };
    const f = new Function('window', '$', 'document', 'defaultmapsettings', 'lmRecPacketBytes', 'data', 'write',
        'var LM_REC_PKT_OVERHEAD = 64;\n' + rf + '\n' + tb + '\nif (write !== undefined) { _lmSetTokenBox("#server-token", write); return; }\n' + step);
    const rec = () => f(window, $, document, {}, () => 10, { byteLength: 10 });
    const write = (v) => f(window, $, document, {}, null, null, v); /* updateServerInfo */
    const n = () => window.RecordedProtocol['ffa.legendmod.ml:8080'].length;
    write('ffa.legendmod.ml:8080');
    for (let i = 0; i < 5; i++) rec();
    /* playing (no connect meanwhile), the player pastes a replay token into the box, then leaves the box */
    box.value = 'replay^ffa.legendmod.ml:8080(1)'; box._lmTyped = true; document.activeElement = box;
    for (let i = 0; i < 5; i++) rec();
    check('typing a replay token into the Join box: the live server is still recorded', n() === 10, n());
    document.activeElement = null;
    for (let i = 0; i < 5; i++) rec();
    check('... also after the player left the box', n() === 15, n());
    /* a reconnect while the box keeps the typing (held value) */
    document.activeElement = box; write('ffa.legendmod.ml:8080');
    rec();
    check('a connect while the player types: still recorded, the typing kept', n() === 16 && box.value === 'replay^ffa.legendmod.ml:8080(1)', n() + ' ' + box.value);
    /* joined replay lifecycle: _lmRecLive is cleared and box written with replay server; DOM writes alone do not resume */
    window._lmRecLive = false; box._lmTyped = false; document.activeElement = null; write('imsolo.pro.replay:2000');
    rec();
    check('a replay joined is not recorded', n() === 16, n());
    box.value = 'wss://live-arena-x.agar.io'; rec();
    check('a live box write while _lmRecLive=false does not resume recording', n() === 16, n());
})();

/* 6-10. Realm rejection (reason 11), direct-join logout, party rejoin, scoped disconnect, and stale OAuth callbacks */
(function () {
    const coreInitSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'core-init.js'), 'utf8').replace(/\r\n/g, '\n');
    const mcSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'master', 'master-client.js'), 'utf8').replace(/\r\n/g, '\n');
    const moSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'master', 'master-oauth.js'), 'utf8').replace(/\r\n/g, '\n');
    const pbr = cut(src, 'function lmPlayBlockReason(', '/* Applies lmPlayBlockReason');

    function createMasterHarness(opts) {
        opts = opts || {};
        let now = 1e6;
        let tid = 0;
        const timers = [];
        const toasts = [];
        const coreConnects = [];
        const coreSpectates = [];
        const xhrs = [];
        const domAttrs = {};
        const picSrcs = [];
        const storage = new Map();
        const fbApiCalls = [];
        const fbGetLoginCalls = [];
        const fbLoginCalls = [];
        const createdEls = [];
        let gisCfg = null;
        let gisPrompts = [];
        const elemMap = {};
        const mkEl = (id) => (elemMap[id] || (elemMap[id] = {
            id, value: '', listeners: {}, style: {}, parentNode: { insertBefore() { } }, nextSibling: null,
            addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
        }));
        const $ = (sel) => ({
            val(v) { if (v === undefined) return elemMap[sel] ? elemMap[sel].value : 'me'; elemMap[sel] = elemMap[sel] || mkEl(sel); elemMap[sel].value = v; return this; },
            attr(k, v) { if (v === undefined) return domAttrs[sel + ':' + k]; domAttrs[sel + ':' + k] = String(v); if (k === 'src' && sel === '.agario-profile-picture') picSrcs.push(String(v)); return this; },
            removeAttr(k) { delete domAttrs[sel + ':' + k]; return this; },
            width() { return this; },
            text() { return this; }, html() { return this; },
            on() { return this; }, each() { return this; }, filter() { return this; }, append() { return this; }, toggle() { return this; }
        });
        const gapiListeners = [];
        const gapiClicks = [];
        const gapiReloads = [];
        let gapiSignedIn = false;
        let gapiUser = {
            getAuthResponse: () => ({ id_token: 'gapi-tok-1' }),
            getBasicProfile: () => ({ getImageUrl: () => 'https://img/gapi.png', getGivenName: () => 'G', getFamilyName: () => 'U' }),
            getId: () => 'gapi-1',
            reloadAuthResponse: () => new Promise((res, rej) => gapiReloads.push({ res, rej }))
        };
        const selfObj = {
            _lmMaster_config: true,
            LMagarioheaders: { endpoint_version: 'v4', master_url: 'master.example', fb_app_id: 'fb1', gplus_client_id: 'gp1', client_version: 31200, client_version_string: '3.12.0', proto_version: 1, protocolVersion: 23 },
            localStorage: { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
            sessionStorage: { getItem: () => null, setItem() { }, removeItem() { } },
            document: {
                readyState: 'complete', docListeners: {},
                addEventListener(t, fn) { (this.docListeners[t] = this.docListeners[t] || []).push(fn); },
                URL: 'https://www.legendmod.ml/play.html',
                title: 'Legend Mod',
                head: { appendChild(el) { if (el && el.onload) selfObj._lastScript = el; } },
                getElementById: (id) => mkEl(id),
                createElement: (tag) => {
                    const el = { tag, id: '', value: '', style: {}, listeners: {}, parentNode: { insertBefore() { } }, nextSibling: null, addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); } };
                    createdEls.push(el);
                    return el;
                }
            },
            location: { hostname: opts.gisHost || 'www.legendmod.ml', hash: '', pathname: '/play.html', search: '' },
            console: { log() { }, warn() { }, error() { } },
            Date: { now: () => now },
            Math, Object, Array, String, Number, Boolean, JSON, Promise, RegExp, Error, Set, Map,
            encodeURIComponent, decodeURIComponent, escape, unescape, atob: (b) => Buffer.from(b, 'base64').toString('binary'), Uint8Array, ArrayBuffer, DataView, TextEncoder,
            parseInt, isFinite, NaN, undefined,
            setTimeout: (fn, ms) => { const id = ++tid; timers.push({ id, fn, at: now + (ms || 0) }); return id; },
            clearTimeout: (id) => { const i = timers.findIndex(x => x.id === id); if (i >= 0) timers.splice(i, 1); },
            setInterval: () => 1, clearInterval() { },
            $ ,
            jQuery: $,
            toastr: {
                error: (m) => toasts.push({ kind: 'error', msg: m }),
                warning: (m) => toasts.push({ kind: 'warning', msg: m }),
                info: (m) => toasts.push({ kind: 'info', msg: m })
            },
            consoleMsgLMMaster: '[Master]',
            _lmMT: (k, en) => k + ':' + en,
            _lmMTag: (w) => '[' + (w || 'master') + '] ',
            _lmRememberMonitorProfile() { },
            _lmRefreshMonitorProfile() { },
            _lmSetProfileName() { },
            setLevelProgressBar() { },
            potionsLogout() { },
            fancyCount2: (s) => s.length,
            regionobj: {},
            profiles: [],
            legendmod: { ws: 'wss://init.agar.io:443', serverType: 'agario', socket: { readyState: 3 }, accessTokenSent: false, loginConfirmed: false, connect(u) { this.ws = u; } },
            core: {
                connect(u) { coreConnects.push(u); },
                sendNick() { },
                sendSpectate() { coreSpectates.push(now); },
                sendFbToken() { },
                sendGplusToken() { }
            },
            FB: {
                init() { },
                getLoginStatus(cb, force) { fbGetLoginCalls.push({ cb, force: !!force }); },
                login(cb, opts2) { fbLoginCalls.push({ cb, opts: opts2 }); },
                api(ep, a, b) { const cb = typeof a === 'function' ? a : b; fbApiCalls.push({ ep, cb }); }
            },
            google: {
                accounts: {
                    id: {
                        initialize(c) { gisCfg = c; },
                        prompt(cb) { gisPrompts.push(cb); },
                        renderButton() { },
                        disableAutoSelect() { }
                    }
                }
            },
            gapi: {
                load(name, cb) { if (name === 'auth2') cb(); },
                auth2: {
                    init() {
                        return {
                            isSignedIn: { get: () => gapiSignedIn },
                            currentUser: { get: () => gapiUser, listen: (fn) => gapiListeners.push(fn) },
                            attachClickHandler(el, _o, _ok, errCb) { gapiClicks.push(errCb); },
                            signIn() { },
                            signOut() { gapiSignedIn = false; }
                        };
                    }
                }
            }
        };
        selfObj.window = selfObj;
        selfObj.self = selfObj;
        const winProxy = new Proxy(selfObj, {
            has: () => true,
            get: (t, k) => (k === Symbol.unscopables ? undefined : t[k])
        });
        const mcBoot = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'master', 'master-config.js'), 'utf8').replace(/\r\n/g, '\n');
        const modHelpers = mcBoot.slice(mcBoot.indexOf('function _lmMT('), mcBoot.indexOf('// ── Centralized URL constants'));
        /* the saved login of a returning player (master-oauth.js earlyRestore reads it at once) */
        if (opts.stored) storage.set('storeObjectInfo', JSON.stringify(opts.stored));
        new Function('scope', 'with (scope) {\n' + modHelpers + '\n' + mcSrc + '\n' + moSrc + '\n}')(winProxy);
        const origMakeReq = selfObj.master.makeMasterRequest;
        selfObj.master.makeMasterRequest = function (key, msg, okCb, errCb) {
            xhrs.push({ key, msg, okCb, errCb });
        };
        const ciConnect = new Function('scope', 'with (scope) {\nreturn {' + coreInitSrc.slice(coreInitSrc.indexOf('        connect(url) {'), coreInitSrc.indexOf('        disconnect() {')) + '};\n}')(
            new Proxy(Object.assign({}, selfObj, {
                LM: selfObj.legendmod,
                window: selfObj
            }), { has: () => true, get: (t, k) => (k === Symbol.unscopables ? undefined : (k in selfObj ? selfObj[k] : t[k])) })
        );
        selfObj.core.connect = ciConnect.connect;
        selfObj.legendmod.connect = (u) => {
            coreConnects.push(u);
            selfObj.legendmod.ws = u;
            selfObj.legendmod.serverType = 'agario';
        };
        const lmPlayBlockReason = new Function('window', pbr + '\nreturn lmPlayBlockReason;')(selfObj);
        return {
            s: selfObj,
            m: selfObj.master,
            timers, toasts, coreConnects, coreSpectates, xhrs, picSrcs, domAttrs, storage, createdEls,
            fbApiCalls, fbGetLoginCalls, fbLoginCalls, elemMap,
            getGisCfg: () => gisCfg, gisPrompts, gapiListeners, gapiClicks, gapiReloads,
            setGapiSignedIn: (v) => { gapiSignedIn = v; },
            advance: (ms) => {
                const end = now + ms;
                for (; ;) {
                    timers.sort((a, b) => a.at - b.at);
                    if (!timers.length || timers[0].at > end) break;
                    const t = timers.shift();
                    now = t.at;
                    t.fn();
                }
                now = end;
            },
            now: () => now,
            setNow: (t) => { now = t; },
            playBlock: (lm) => lmPlayBlockReason(lm || selfObj.legendmod, 0, selfObj.master)
        };
    }

    /* 6. AUTH-01: Five consecutive reason-11 rejections issue ONLY 1 findServer, stop in recoverable state, keep valid identity, deduplicate toast */
    {
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':ffa';
        h.m.context = 'facebook';
        h.m.accessToken = 'valid-fb-token';
        h.s.loggedIn = true;
        for (let i = 0; i < 5; i++) {
            h.s._lmLastDisconnect = { reason: 11, time: h.now(), ws: h.s.legendmod.ws, socket: h.s.legendmod.socket, connectSeq: 1 };
            h.m.onDisconnect({ ws: h.s.legendmod.ws, socket: h.s.legendmod.socket, connectSeq: 1 });
            /* Simulate replacement socket opening briefly before next reason 11 (must NOT reset realm episode) */
            if (i === 0 && h.xhrs[0]) {
                h.xhrs[0].okCb({ endpoints: { https: 'arena-2.agar.io:443' } });
                h.m.onConnect();
            }
        }
        h.advance(25000);
        check('AUTH-01: 5 consecutive reason-11 rejections trigger only 1 findServer (no loop)',
            h.xhrs.length === 1 && h.m._lmFindGaveUp === true, 'xhrs=' + h.xhrs.length + ' gaveUp=' + h.m._lmFindGaveUp);
        check('AUTH-01: Play is unlocked in recoverable UI state and preserves valid social identity',
            h.playBlock() === '' && h.m.accessToken === 'valid-fb-token' && h.m.context === 'facebook' && h.s.loggedIn === true);
        check('AUTH-01: toast deduplicated per episode and distinguishes realm refusal from loginExpired',
            h.toasts.length === 1 && h.toasts[0].msg.indexOf('Not authorized by realm') >= 0 && h.toasts[0].msg.indexOf('Your login expired') < 0,
            JSON.stringify(h.toasts));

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
        const cancel = cut(prSrc, '            /* a pending automatic reconnect or delayed join', '            if (tok)\n');
        const practiceStart = (h) => new Function('l', 'window', 'document', cancel)(h.s.legendmod, h.s, { getElementById: () => null });
        const settle = (h) => { for (let i = 0; i < 5; i++) { h.advance(60000); h.xhrs.splice(0).forEach((x) => x.okCb({ endpoints: { https: 'arena-new.agar.io:443' } })); } };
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
        const after1 = h.xhrs.map(x => x.key + ':' + h.m.partyToken);
        if (h.xhrs[0]) h.xhrs[0].okCb({ status: 'ok', endpoints: { https: 'party-2.agar.io:443' } });
        h.m.onConnect();
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        check('Party reason 11: calls getToken rejoin (not findServer), preserves PARTY_TEST, and stops on 2nd rejection',
            after1.length === 1 && after1[0] === 'v4/getToken:PARTY_TEST' && h.xhrs.length === 1 && h.m.partyToken === 'PARTY_TEST' && h.m._lmFindGaveUp === true,
            JSON.stringify({ xhrs: h.xhrs.map(x => x.key), token: h.m.partyToken, gaveUp: h.m._lmFindGaveUp }));
    }

    /* 9. AUTH-05: Stale Facebook (startup getLoginStatus, FB.login, /me, /me/picture), GIS, gapi, and refreshSocialToken callbacks cannot undo logout */
    {
        const h = createMasterHarness({ gisHost: 'www.legendmod.ml' });
        h.s.localStorage.setItem('storeObjectInfo', JSON.stringify({ loginIntent: '1', context: 'facebook', userInfo: { picture: 'old.png' } }));
        h.s.fbAsyncInit();
        const staleStartupCb = h.fbGetLoginCalls[0].cb;
        /* User clicks Facebook login (attempt 1), then logs out manually before callbacks complete */
        h.s.facebookLogin();
        const stalePopupCb = h.fbLoginCalls[0].cb;
        h.s._isUserManualLogout = true;
        h.s.logout();
        h.s._isUserManualLogout = false;
        staleStartupCb({ status: 'connected', authResponse: { accessToken: 'stale-startup-fb' } });
        stalePopupCb({ status: 'connected', authResponse: { accessToken: 'stale-popup-fb' } });
        check('AUTH-05 (FB): stale startup getLoginStatus & FB.login after logout cannot restore token or UI',
            h.m.accessToken === null && h.m.context === '' && h.s.loggedIn === false && h.domAttrs['#helloContainer:data-logged-in'] === '0');

        /* Same-provider FB re-login: older /me/picture & /me callbacks from attempt A must not overwrite attempt B */
        h.s.facebookLogin();
        const fbA = h.fbLoginCalls[1].cb;
        fbA({ status: 'connected', authResponse: { accessToken: 'fb-A' } });
        const picCbA = h.fbApiCalls.find(c => c.ep.indexOf('/me/picture') === 0).cb;
        const meCbA = h.fbApiCalls.find(c => c.ep === '/me').cb;
        h.fbApiCalls.length = 0;
        h.s.facebookLogin();
        h.fbLoginCalls[2].cb({ status: 'connected', authResponse: { accessToken: 'fb-B' } });
        picCbA({ data: { url: 'https://stale-A.png' } });
        meCbA({ id: 'oldA', first_name: 'OldA' });
        check('AUTH-05 (FB same-provider re-login): stale /me and /me/picture from attempt A ignored after attempt B',
            h.m.accessToken === 'fb-B' && !h.picSrcs.includes('https://stale-A.png') && h.elemMap['#UserProfileUID1'].value !== 'oldA');

        /* GIS silent/click callbacks & refreshSocialToken after logout */
        h.s.gapiAsyncInit();
        h.s._lastScript.onload();
        const gisCfg = h.getGisCfg();
        h.elemMap['gplusLogin'].listeners.click[0]();
        h.s._isUserManualLogout = true;
        h.s.logout();
        h.s._isUserManualLogout = false;
        gisCfg.callback({ credential: 'stale-gis-jwt' });
        check('AUTH-05 (GIS): stale Google One-Tap callback after logout cannot restore session',
            h.m.accessToken === null && h.s.loggedIn === false && h.m.context === '');

        /* refreshSocialToken in-flight during logout must invoke cb(false) and not restore accessToken */
        h.m.context = 'facebook';
        h.m.accessToken = 'live-tok';
        let refreshResult = null;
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
        h.fbGetLoginCalls[0].cb({ status: 'connected', authResponse: { accessToken: 'fresh-fb-tok' } });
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
            h.m.accessToken === null && h.m.context === '' && h.toasts.some(t => t.kind === 'warning'), JSON.stringify(h.toasts));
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
        h.xhrs[0].errCb();
        h.advance(1500);
        h.xhrs[1].errCb();
        h.advance(2500);
        h.xhrs[2].errCb();
        h.advance(50000);
        const errToasts = h.toasts.filter(t => t.kind === 'error');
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
        h.advance(30000);
        const notYet = h.m._lmFindGaveUp !== true && h.toasts.filter(t => t.kind === 'error').length === 0;
        h.advance(15000);
        const connectsBeforeLate = h.coreConnects.length;
        h.xhrs[0].okCb({ status: 'ok', endpoints: { https: 'stalled-late.agar.io:443' } });
        check('Reason 11 watchdog: still waiting at 30 s (findServer budget), at 45 s gives up and invalidates the stalled findServer XHR response',
            notYet &&
            h.m._lmFindGaveUp === true && h.coreConnects.length === connectsBeforeLate &&
            h.toasts.filter(t => t.kind === 'error').length === 1);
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
            h.m.partyToken === 'PARTY_FAIL' && h.toasts.filter(t => t.kind === 'error').length === 1,
            JSON.stringify({ xhrs: h.xhrs.length, gaveUp: h.m._lmFindGaveUp, mode: h.m.gameMode, toasts: h.toasts }));
    }

    /* 15. GIS fallback #lm-gis-btn: One Tap skip clears userAsked for _lmGisRefresh, permits fallback click, and logout hides/invalidates it + clears MultiPending */
    {
        const h = createMasterHarness({ gisHost: 'www.legendmod.ml' });
        h.s.gapiAsyncInit();
        h.s._lastScript.onload();
        const gisCfg = h.getGisCfg();

        /* Click Google -> One Tap skipped -> fallback #lm-gis-btn shown */
        h.elemMap['gplusLogin'].listeners.click[0]();
        h.gisPrompts[0]({ isSkippedMoment: () => true });
        const fbEl = h.createdEls.find(el => el.id === 'lm-gis-btn');
        check('GIS One Tap skip creates & shows #lm-gis-btn fallback button',
            !!fbEl && fbEl.style.display === 'flex');

        /* _lmGisRefresh must NOT steal interactive login from the prior skipped click */
        let refreshedTok = null;
        h.s._lmGisRefresh((tok) => { refreshedTok = tok; });
        gisCfg.callback({ credential: 'silent-refresh-only' });
        check('GIS _lmGisRefresh after skipped One Tap receives token without logging player in',
            refreshedTok === 'silent-refresh-only' && h.m.accessToken === null && h.s.loggedIn !== true);

        /* Clicking inside visible fallback button logs player in cleanly */
        gisCfg.callback({ credential: 'fallback-login-jwt' });
        check('GIS visible #lm-gis-btn fallback completes main-player login',
            h.m.accessToken === 'fallback-login-jwt' && h.m.context === 'google' && h.s.loggedIn === true);

        /* Logout hides #lm-gis-btn, clears MultiPending, and blocks stale fallback credential */
        h.s.logout();
        h.m.accessToken = null; h.m.context = ''; h.s.loggedIn = false;
        h.elemMap['gplusLogin'].listeners.click[0]();
        h.gisPrompts[h.gisPrompts.length - 1]({ isSkippedMoment: () => true });
        h.s.MultiPending = { unit: 'mb1' };
        h.s._isUserManualLogout = true;
        h.s.logout();
        h.s._isUserManualLogout = false;
        gisCfg.callback({ credential: 'stale-fallback-after-logout' });
        check('GIS logout hides #lm-gis-btn, clears MultiPending, and blocks post-logout fallback credential',
            fbEl.style.display === 'none' && h.s.MultiPending === null && h.m.accessToken === null && h.s.loggedIn === false);

        h.s.MultiPending = { unit: 'mb2' };
        h.m.logout();
        check('master.logout() directly clears window.MultiPending', h.s.MultiPending === null);
    }

    /* 16. GAPI late attachClickHandler error after logout is ignored cleanly */
    {
        const h = createMasterHarness({ gisHost: 'agar.io' });
        h.s.localStorage.setItem('storeObjectInfo', JSON.stringify({ loginIntent: '1', context: 'facebook', userInfo: {} }));
        h.s.gapiAsyncInit();
        h.elemMap['gplusLogin'].listeners.click[0]();
        h.s._isUserManualLogout = true;
        h.s.logout();
        h.s._isUserManualLogout = false;
        h.gapiClicks[0]({ error: 'popup_closed_by_user' });
        const storedAfter = JSON.parse(h.s.localStorage.getItem('storeObjectInfo') || '{}');
        check('GAPI stale attachClickHandler cancel after logout ignores toast and does not restore facebook context',
            h.toasts.filter(t => t.kind === 'error').length === 0 && storedAfter.context !== 'facebook');
    }

    /* 17. Discord _lwBeginLogin, ws-client closeConnection timer cleanup, and EL -> direct agar.io switch */
    {
        const authSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
        const wsSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-client.js'), 'utf8').replace(/\r\n/g, '\n');

        /* Discord _lwBeginLogin bumps master.authGeneration */
        const beginFnSrc = cut(authSrc, '    window._lwBeginLogin = function (provider, relogin) {', '    /* Accept one OAuth result');
        const authScope = {
            window: {
                master: { authGeneration: 3 },
                _lwAuth: { attemptId: 0 },
                _lwResetAuthState() { },
                _lwCancelAuthAsync() { }
            },
            console: { log() { } },
            Date
        };
        new Function('window', 'console', 'Date', '_lwTabId', beginFnSrc)(authScope.window, authScope.console, Date, 'tab-1');
        authScope.window._lwBeginLogin('discord');
        check('Discord _lwBeginLogin increments master.authGeneration to invalidate overlapping OAuth callbacks',
            authScope.window.master.authGeneration === 4);
        authScope.window._lwBeginLogin('discord', true);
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
            const rooms = [];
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
        const closeSrc = cut(wsSrc, '        closeConnection() {', '        isSocketOpen() {');
        const cleared = [];
        const wsObj = Object.assign({
            _reconnStabilityTimer: 987,
            socket: null,
            _lmResetFreezeDetector() { },
            _lmNetDiagEnd() { }
        }, new Function('window', 'clearInterval', 'clearTimeout', 'return {' + closeSrc + '};')(
            { _lmRecLive: true },
            () => { },
            (id) => cleared.push(id)
        ));
        wsObj.closeConnection();
        check('ws-client closeConnection() clears pending _reconnStabilityTimer',
            wsObj._reconnStabilityTimer === null && cleared.includes(987));

        /* EL -> direct agar.io switch preserves _lmDirectGen & _lmDirectWs across window.logout() */
        const stopMark = (/\n[ \t]*if \(_nextDomain\)\s+this\._lmLastAccountDomain = _nextDomain;/.exec(wsSrc) || [])[0];
        const connectPrefix = cut(wsSrc, '        connect(t) {', stopMark || 'if (_nextDomain)') +
            '\n            this.ws = t; this.serverType = _earlyType; }\n';
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.ws = 'wss://old-bouncer.agar.io:443';
        h.m.serverIP = 'wss://old-bouncer.agar.io:443';
        h.m.context = 'facebook';
        h.m.accessToken = 'el-tok';
        h.s.expandingLandUID = 'el-123';
        const lmConnectObj = new Function('window', 'setTimeout', 'clearTimeout', 'console',
            'return {' + connectPrefix + ',\n' + require('./lib/differential').method(wsSrc, '_lmClearWorldSpectatePending') + '};')(h.s, h.s.setTimeout, h.s.clearTimeout, h.s.console);
        const origLmConnect = lmConnectObj.connect;
        h.s.legendmod._lmClearWorldSpectatePending = lmConnectObj._lmClearWorldSpectatePending;
        Object.assign(h.s.legendmod, {
            ws: 'wss://eu.expanding.land:443',
            serverType: 'expandingland',
            _lmLastAccountDomain: 'expandingland',
            connect(u) { h.coreConnects.push(u); return origLmConnect.call(this, u); }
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
        const wsSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-client.js'), 'utf8').replace(/\r\n/g, '\n');
        const onOpenPrefix = cut(wsSrc, '        onOpen() {', '            this.time = Date.now();') + '\n        }\n';
        const h = createMasterHarness();
        h.m.region = 'EU-London';
        h.m.gameMode = ':ffa';
        h.m.context = 'facebook';
        h.m.accessToken = 'valid-fb';
        h.s.loggedIn = true;
        const lmOpenObj = new Function('window', 'Date', 'setTimeout', 'clearTimeout', 'console',
            'return {' + onOpenPrefix + '};')(h.s, h.s.Date, h.s.setTimeout, h.s.clearTimeout, h.s.console);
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
        h.xhrs[0].okCb({ endpoints: { https: 'arena-r01-auth.agar.io:443' } });
        h.s.legendmod.onOpen();
        h.m.onConnect();
        h.advance(200);
        h.s.legendmod._lmLastWorldUpdate = h.now();
        h.advance(6000);
        check('AUTH-R01 (account): 5s open without loginConfirmed resets generic _reconnAttempts but NOT _lmRealmTries',
            h.s.legendmod._reconnAttempts === 0 && h.m._lmRealmTries === 1 && h.m._lmRealmTimer !== null);
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        check('AUTH-R01 (account): delayed reason-11 after 6s stops without a second findServer',
            h.xhrs.length === 1 && h.m._lmFindGaveUp === true && h.toasts.length === 1);

        /* 18b: Guest socket stays open 6s with NO world update (_lmLastWorldUpdate=0): recovery budget stays armed */
        h.m.setRegion('US-Atlanta', false);
        h.m.context = '';
        h.m.accessToken = null;
        h.s.loggedIn = false;
        h.toasts.length = 0;
        const gx0 = h.xhrs.length;
        h.s._lmLastDisconnect = { reason: 11, time: h.now() };
        h.m.onDisconnect();
        h.xhrs[gx0].okCb({ endpoints: { https: 'arena-r01-guest.agar.io:443' } });
        h.s.legendmod.onOpen();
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
        h.s.legendmod.onOpen();
        h.m.onConnect();
        h.advance(300);
        h.s.legendmod._lmLastWorldUpdate = h.now();
        h.advance(5500);
        check('AUTH-R01 (guest healthy): 5s open with fresh world update resets _lmRealmTries and clears watchdog',
            h.m._lmRealmTries === 0 && h.m._lmRealmTimer === null);
    }

    /* 19. AUTH-R02: End-to-end packet-dispatcher type-20 (reason 11) + master.onDisconnect notification deduplication */
    {
        const pdSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'packet-dispatcher.js'), 'utf8').replace(/\r\n/g, '\n');
        const case20Body = cut(pdSrc, '                case 20:\n                    var u = r.uncompressedData.disconnectField;', '                case 22:\n                    /* No proper response:');
        const discMsgSrc = cut(pdSrc, '        disconnectMessage(type) {', '        updateProducts(prod) {');
        function makePd(h) {
            const code = 'return { handle20(r) { switch (20) {\n' + case20Body + '\n} }, ' + discMsgSrc + ' };';
            return new Function('window', 'LM', 'toastr', 'Premadeletter123', 'lmT', 'Date', 'console', code)(
                h.s, h.s.legendmod, h.s.toastr, 'Server', (k, args) => k + (args ? ':' + args.join(',') : ''), h.s.Date, h.s.console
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
        hAuth.xhrs[0].okCb({ endpoints: { https: 'arena-r02-auth.agar.io:443' } });
        hAuth.m.onConnect();
        pdAuth.handle20({ uncompressedData: { disconnectField: { reason: 11 } } });
        hAuth.m.onDisconnect({ ws: hAuth.s.legendmod.ws, socket: hAuth.s.legendmod.socket, connectSeq: 1 });
        check('AUTH-R02 (auth): 1st + 2nd packet-20 episode emits exactly 1 combined realmAuth + actionable toast',
            hAuth.toasts.length === 1 &&
            hAuth.toasts[0].msg.indexOf('Not authorized by realm') >= 0 &&
            hAuth.toasts[0].msg.indexOf('Press Play') >= 0 &&
            hAuth.m._lmFindGaveUp === true,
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
        const wsSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-client.js'), 'utf8').replace(/\r\n/g, '\n');
        const authSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
        const pdSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'packet-dispatcher.js'), 'utf8').replace(/\r\n/g, '\n');
        const clsBody = cut(wsSrc, '            var _lmHost = _lmAddrParts(t).host;', '            /*\n             * Keep a pending World Spectate request');
        const classify = new Function('t', clsBody + '\nreturn { type: _earlyType, official: _lmOfficialHost, el: _lmElHost };');
        const want = {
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
            'wss://eu.delt.io/ffa': ['deltio', false, false]
        };
        const bad = Object.keys(want).filter(u => { const r = classify(u); return JSON.stringify([r.type, r.official, r.el]) !== JSON.stringify(want[u]); });
        check('SEC-1: connect() classifies agar.io / Expanding Land by exact host or dot-suffix (look-alike hosts are private)', bad.length === 0, bad.join(' '));

        const sendSrc = cut(wsSrc, '        sendAccessToken(shapes, options, oW) {', '        sendFbToken(token) {');
        const mk = (o) => {
            const sent = [];
            const lm = Object.assign(new Function('LM', 'application', 'return {' + sendSrc + '};')({}, { writeUint32(a, v) { a.push(v & 127); } }), {
                isSocketOpen: () => true, connectionIntegrity: false, clientVersionString: '3.11.29',
                createView: (n) => new DataView(new ArrayBuffer(n)), sendMessage: (v) => sent.push(v)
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
            const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
            const elJwt = 'h.' + b64u({ sub: '123456789012345678901' }) + '.s';
            const mkFail = (props, tok, opts) => {
                let allowSend = false;
                const sent = [];
                const lmGlobal = { accessTokenSent: false };
                const lm = Object.assign(new Function('LM', 'application', 'atob', 'TextDecoder', 'return {' + sendSrc + '};')(lmGlobal, { writeUint32(a, v) { a.push(v & 127); } }, (s) => Buffer.from(s, 'base64').toString('binary'), TextDecoder), {
                    isSocketOpen: () => true, connectionIntegrity: false, clientVersionString: '3.11.29', accessTokenSent: false, _connectSeq: 10,
                    createView: (n) => new DataView(new ArrayBuffer(n)),
                    sendMessage: (v) => { if (!allowSend) return false; sent.push(v); return true; }
                }, props);
                const rEmpty = lm.sendAccessToken('', opts);
                const rFail = lm.sendAccessToken(tok, opts);
                const stayedFalse = rEmpty === false && rFail === false && lm.accessTokenSent === false && lmGlobal.accessTokenSent === false && sent.length === 0;
                allowSend = true;
                const rRetry = lm.sendAccessToken(tok, opts);
                const sentOnce = rRetry === true && lm.accessTokenSent === true && lmGlobal.accessTokenSent === false && lm._lmAuthSentSeq === 10 && sent.length === 1;
                const rDup = lm.sendAccessToken(tok, opts);
                lm._connectSeq = 11; // new connection generation can send even before reset
                const rNextGen = lm.sendAccessToken(tok, opts);
                return stayedFalse && sentOnce && rDup === false && rNextGen === true && lm._lmAuthSentSeq === 11 && sent.length === 2;
            };
            const elOk = mkFail({ serverType: 'expandingland', isLegendWorld: true, _lmElTokenHost: true }, elJwt, 4);
            const agOk = mkFail({ serverType: 'agario' }, 'fb-tok-123', 2);
            check('#44: sendAccessToken keeps accessTokenSent false on failed sendMessage (EL JWT & protobuf), retries cleanly, isolates LM, and binds _connectSeq',
                elOk && agOk, JSON.stringify({ elOk, agOk }));
        }

        const gateSrc = cut(authSrc, '    function _lw_authServerGate() {', '    function _lw_sendLogin102(');
        const gate = (lm) => new Function('legendmod', gateSrc + '\nreturn _lw_authServerGate();')(lm);
        check('SEC-2: Discord gate: send only on an Expanding Land host, skip after a beacon from another host, wait on a plain private server',
            gate({ isLegendWorld: true, serverType: 'expandingland', _lmElTokenHost: true }) === 'send' &&
            gate({ isLegendWorld: true, serverType: 'expandingland', _lmElTokenHost: false }) === 'skip' &&
            gate({ serverType: 'private' }) === 'wait' && gate({ serverType: 'agario' }) === 'skip');
        const beacon = pdSrc.slice(pdSrc.indexOf('data.getUint8(1) === 0x4C && data.getUint8(2) === 0x57'));
        check('SEC-2: the LW beacon re-sends no login (gplusRelogin / master.login) on a non Expanding Land host',
            /if \(this\._lmElTokenHost !== true\) \{[^}]*\}\s*else if \(window\._lwAuth[\s\S]{0,300}window\.gplusRelogin\(\);\s*\}\s*else if \(window\.master && window\.master\.login\)/.test(beacon));

        /* 21. AI-14: ?sip= query / subdomain spoofing resistance in ws-client.js and app-menu.js */
        const spoofEarly = {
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
        const badEarly = Object.keys(spoofEarly).filter(u => { const r = classify(u); return JSON.stringify([r.type, r.official, r.el]) !== JSON.stringify(spoofEarly[u]); });
        check('AI-14 / #45: connect() prioritizes authoritative hosts and rejects substring lookalikes (ami.com / ?sip=garix.io) while keeping legacy proxy routes', badEarly.length === 0, badEarly.join(' '));

        /* onClose() private-server / replay / room classification and _finishConnect() room/replay checks */
        const runClose = (url, opts) => {
            const w = world({ loggedIn: !!(opts && opts.loggedIn) });
            const masterDisc = [], roomClosed = [], roomOpened = [];
            w.win.master = { onDisconnect: (info) => masterDisc.push(info) };
            w.win._lmRoomOnOpen = (u) => roomOpened.push(u);
            w.win._lmRoomOnClose = (u) => roomClosed.push(u);
            w.win.logout = () => { w.logouts.push(w.now); w.win.agarioUID = ''; };
            w.LM.connect(url);
            w.run(600);
            if (opts && opts.serverType) w.LM.serverType = opts.serverType;
            const s = w.LM.socket;
            const watchArmed = !!w.LM._lmConnWatchTimer;
            if (s) { s.readyState = 1; if (s.onopen) s.onopen(); s.readyState = 3; s.onclose({ code: 1006 }); }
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
        const closeAs = (url, type) => {
            const g = world({ loggedIn: false });
            g.LM.connect('wss://eu.expanding.land/ws.lm'); const gs = g.LM.socket; gs.readyState = 1;
            g.LM.ws = url; g.LM.serverType = type; g.LM.integrity = false;
            g.now = 5000; gs.readyState = 3; gs.onclose({ code: 1006 });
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
        const nickFull = cut(wsSrc, '        sendNick(nick) {', '        sendPosition(');
        const testSendNick = (tokenVal, viaNick2, opts) => {
            let flushed = 0; const sent = [];
            const base = {
                window: { unescape, encodeURIComponent, UserVanillaSkin: '', LM: null, lmT: k => k, disableIntegrity: false },
                document: { getElementById: id => id === 'server-token' ? { value: tokenVal } : null },
                $: () => ({ length: 0, val: () => '' }),
                ogario: { play: false },
                ogarcopythelb: { skinURL: 'https://www.legendmod.ml/skin.png' },
                LM: { integrity: false },
                lmSetMbUnit: () => {}, lmMbChoicesEnd: () => {}, _isExpandingLandClient: () => false,
                setTimeout: () => 0, console: { log() {}, warn() {}, error() {} },
                URL
            };
            const lm = Object.assign(new Function(...Object.keys(base), 'return ({' + nickFull + '});')(...Object.values(base)), {
                serverType: 'private', isLegendWorld: false,
                flushCellsData: (keep) => { if (keep) flushed++; },
                createView: (n) => new DataView(new ArrayBuffer(n)),
                sendMessage: (v) => { sent.push(Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)).map(b => String.fromCharCode(b)).join('')); }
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

        /* app-menu.js setMainButtons + updateWorldSpecButton + onPlay() host checks */
        const menuSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'app', 'app-menu.js'), 'utf8').replace(/\r\n/g, '\n');
        const smbSrc = cut(menuSrc, '        setMainButtons() {', '        /* ─── §4.8 Game Flow ─── */');
        const onPlaySrc = cut(menuSrc, '        onPlay() {', '        onSpectate() {');
        const testMenu = (wsUrl, typedWs, typedTok) => {
            const handlers = {}; let hidMenu = 0, played = 0, worldSpecShown = false, wsCalls = 0, btnCreated = false, statsToggled = 0;
            const lm = { serverType: 'agario', isLegendWorld: false, play: true, ws: wsUrl, cells: [], indexedCells: {}, removedCells: [], food: [], viruses: [], playerCells: [], isSocketOpen: () => false, _lmConnIs: () => false, connectionOpened: false, sendAction() {}, flushCellsData() {} };
            const docObj = {
                on(ev, sel, fn) { handlers[ev + ' ' + sel] = fn; }
            };
            const jq = (sel) => {
                if (sel === docObj) return docObj;
                if (sel === '#server-ws') return { val: () => typedWs || '' };
                if (sel === '#server-token') return { val: () => typedTok || '' };
                if (sel === '.btn-spectate') return { length: 1, outerHeight: () => 30, after() { btnCreated = true; } };
                if (sel === '.btn-full-map-spec') return { length: btnCreated ? 1 : 0, html() { return this; }, attr() { return this; }, css() { return this; }, show() { worldSpecShown = true; }, hide() { worldSpecShown = false; } };
                if (sel === '#stats, #main-panel') return { toggle() { statsToggled++; } };
                return { length: 0, closest: () => ({ length: 0 }), after() {}, outerHeight: () => 30, prop() { return this; }, click() {}, show() {}, hide() {}, toggle() {} };
            };
            const win = { legendmod: lm, noOgarioSocket: false, _lmReplayQuiet: false };
            const env = {
                window: win, document: docObj, $: jq, legendmod: lm, ogario: lm,
                defaultmapsettings: {}, lmT: k => k, _lmG1s: k => k, _lmG1a: () => '',
                lmIdxFilter: (a) => a, lmIdxClear: () => [], lmPlayGate: () => false,
                core: { connect() {} }, WebSocket: { CLOSING: 2, CLOSED: 3 }, URL,
                setTimeout: (fn) => { if (fn === win._lwUpdateWorldSpecBtn) fn(); return 1; }, clearTimeout: () => {}
            };
            const app = Object.assign(new Function(...Object.keys(env), 'return ({' + smbSrc + ',\n' + onPlaySrc + '});')(...Object.values(env)), {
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
            lm.play = false; lm._spawnTransitGate = false;
            app.onPlay();
            return { playHidMenu, playTriggered, guestTriggered, contTriggered, statsToggled, worldSpecShown, wsCalls, gate: !!lm._spawnTransitGate };
        };
        const mSpoofQ = testMenu('wss://live-arena-123.agar.io:443/?sip=expanding.land', 'wss://evil.tld/?sip=legendmod.ml', '');
        const mSpoofTok = testMenu('wss://live-arena-123.agar.io:443/', '', 'wss://evil.tld/?sip=expanding.land');
        const mSpoofSub = testMenu('wss://expanding.land.attacker.tld/', 'wss://legendmod.ml.attacker.tld/', '');
        const mSpoofUser = testMenu('wss://expanding.land@attacker.tld/', 'wss://legendmod.ml@attacker.tld/', '');
        const mLeg = testMenu('wss://ffa.legendmod.ml:8080', 'ffa.legendmod.ml:8080', '');
        const mEl = testMenu('wss://eu.expanding.land/ws.lm', '', '');
        const mTokOnly = testMenu('wss://live-arena-123.agar.io:443/', '', 'wss://ffa.legendmod.ml:8080');
        check('AI-14: app-menu rejects ?sip=, userinfo@, and subdomain spoofs in setMainButtons / updateWorldSpecButton / onPlay()',
            mSpoofQ.playTriggered === 1 && mSpoofQ.guestTriggered === 1 && mSpoofQ.contTriggered === 0 && mSpoofQ.statsToggled === 1 && !mSpoofQ.worldSpecShown && mSpoofQ.wsCalls === 0 && !mSpoofQ.gate &&
            mSpoofTok.playTriggered === 1 && mSpoofTok.guestTriggered === 1 && !mSpoofTok.worldSpecShown && mSpoofTok.wsCalls === 0 && !mSpoofTok.gate &&
            mSpoofSub.playTriggered === 1 && mSpoofSub.guestTriggered === 1 && !mSpoofSub.worldSpecShown && mSpoofSub.wsCalls === 0 && !mSpoofSub.gate &&
            mSpoofUser.playTriggered === 1 && mSpoofUser.guestTriggered === 1 && !mSpoofUser.worldSpecShown && mSpoofUser.wsCalls === 0 && !mSpoofUser.gate &&
            mLeg.playHidMenu === 1 && mLeg.playTriggered === 0 && mLeg.guestTriggered === 0 && mLeg.contTriggered === 1 && mLeg.statsToggled === 0 && mLeg.worldSpecShown && mLeg.wsCalls === 1 && mLeg.gate &&
            mEl.playHidMenu === 1 && mEl.playTriggered === 0 && mEl.guestTriggered === 0 && mEl.contTriggered === 1 && mEl.statsToggled === 0 && mEl.worldSpecShown && mEl.wsCalls === 1 && mEl.gate &&
            mTokOnly.worldSpecShown && mTokOnly.wsCalls === 1,
            JSON.stringify({ mSpoofQ, mSpoofTok, mSpoofSub, mSpoofUser, mLeg, mEl, mTokOnly }));
    }

    /* 11. A returning player's saved login (master-oauth.js earlyRestore: data-logged-in="1", the login buttons
     * hidden) whose provider's SDK cannot load: the buttons come back with the "blocked" message (it looked
     * logged in while playing as a guest). The Google button says something before its setup and when blocked. */
    {
        const hello = (h) => h.domAttrs['#helloContainer:data-logged-in'];
        const blocked = (h, re) => h.toasts.filter((t) => t.kind === 'warning' && re.test(t.msg)).length;
        const fb = createMasterHarness({ stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
        const shown = hello(fb); fb.advance(9999); const early = hello(fb); fb.advance(1);
        check('11. Facebook SDK never loaded: the saved login shown, after 10 s the login buttons again and one "blocked" warning',
            shown === '1' && early === '1' && hello(fb) === '0' && blocked(fb, /facebook/i) === 1, [shown, early, hello(fb), JSON.stringify(fb.toasts)].join(' / '));
        const fbOk = createMasterHarness({ stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
        fbOk.s.fbAsyncInit(); fbOk.advance(20000);
        check('    ... the SDK loaded in time: nothing changed, no warning', hello(fbOk) === '1' && !blocked(fbOk, /facebook/i), JSON.stringify(fbOk.toasts));
        const err = createMasterHarness({ stored: { loginIntent: '1', context: 'facebook', userInfo: {} } });
        (err.s.document.docListeners.error || []).forEach((fn) => fn({ target: { src: 'https://connect.facebook.net/en_US/sdk.js' } }));
        check('    ... its script failed: at once, not after 10 s', hello(err) === '0' && blocked(err, /facebook/i) === 1);
        const gis = createMasterHarness({ stored: { loginIntent: '1', context: 'google', userInfo: {} } });
        gis.s.gapiAsyncInit();
        const gScript = gis.createdEls.find((e) => /accounts\.google\.com\/gsi\/client/.test(e.src || ''));
        if (gScript) gScript.onerror();
        check('    ... Google Identity Services failed (our sites): the login buttons again, one "blocked" warning',
            !!gScript && hello(gis) === '0' && blocked(gis, /google/i) === 1, JSON.stringify(gis.toasts));
        const g = createMasterHarness({ gisHost: 'agar.io' });
        const click = () => (g.s.document.docListeners.click || []).forEach((fn) => fn({ target: { closest: (sel) => (sel === '#gplusLogin' ? {} : null) } }));
        click();
        const loading = g.toasts.filter((t) => /loading/i.test(t.msg)).length;
        (g.s.document.docListeners.error || []).forEach((fn) => fn({ target: { src: 'https://apis.google.com/js/client:platform.js?onload=gapiAsyncInit' } }));
        click();
        const blockedClick = blocked(g, /blocked/i);
        const g2 = createMasterHarness({ gisHost: 'agar.io' });
        g2.s.gapiAsyncInit();
        (g2.s.document.docListeners.click || []).forEach((fn) => fn({ target: { closest: (sel) => (sel === '#gplusLogin' ? {} : null) } }));
        check('    ... the Google button before its setup says "still loading", "blocked" once gapi\'s script failed, nothing more once set up',
            loading === 1 && blockedClick === 1 && !g2.toasts.length, [loading, blockedClick, JSON.stringify(g2.toasts)].join(' / '));
    }
})();

/* a new server is a new Battle Royale lobby: the old arena's ring, target and ranks go with connect() */
(function () {
    const w = world({});
    w.LM.battleRoyale = { state: 2, players: 9, startTime: 5, shrinkTime: 7, timeLeft: 3, x: 100, y: -200, radius: 5000, targetX: 50, targetY: 60, targetRadius: 900,
        maxRadius: 11313, rank: [{ place: 1, name: 'a' }], playerRank: 2, joined: true, started: true, countdown: true };
    w.LM.connect(EL);
    const b = w.LM.battleRoyale;
    check('connect: the Battle Royale state, ring, target and ranks of the old server are reset (maxRadius kept)',
        !b.joined && !b.started && !b.countdown && b.state === 0 && b.players === 0 && b.startTime === 0 && b.shrinkTime === 0 && b.timeLeft === 0 &&
        b.x === 0 && b.y === 0 && b.radius === 0 && b.targetX === 0 && b.targetY === 0 && b.targetRadius === 0 && b.rank.length === 0 && b.playerRank === 0 && b.maxRadius === 11313, JSON.stringify(b));
})();

/* Play and the spawn packets after a disconnect or without the page boxes: the real LM.sendNick,
 * sendNick2, sendFBIDS and closeConnection with stubs (no TypeError reaches the Play button) */
(function () {
    const { block } = require('./lib/differential');
    const parts = ['        closeConnection() {\n            /* P1 fix', '        _clearKeepalives() {', '        sendNick(nick) {\n', '        sendNick2(nick) {\n', '        sendFBIDS(data) {', '        _lmResetSigHandshake() {', '        _lmClearWorldSpectatePending() {']
        .map((m) => { const b = block(src, m); if (!b) throw new Error('code not found: ' + m.trim()); return b; });
    const mk = (o) => {
        const stub = mkStub(), sent = [];
        const base = {
            window: { unescape, encodeURIComponent }, ogario: { play: false }, ogarcopythelb: { skinURL: '' },
            application: { FacebookIDs: null }, document: { getElementById: () => null },
            console: { log() { }, warn() { }, error() { } }, clearInterval() { }, clearTimeout() { },
            unescape, encodeURIComponent, ArrayBuffer, Uint8Array, DataView, TextEncoder, JSON, String, Object, Array, undefined
        };
        const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : stub) });
        const lm = Object.assign(new Function('scope', 'with (scope) { return ({' + parts.join(',\n') + '}); }')(scope), {
            createView: (n) => new DataView(new ArrayBuffer(n)), sendMessage: (v) => sent.push(v), sendBuffer: (v) => sent.push(v),
            flushCellsData() { }, _lmResetFreezeDetector() { }, _lmNetDiagEnd() { }
        }, o);
        return { lm, base, sent };
    };
    const tries = (fn) => { try { fn(); return 'ok'; } catch (e) { return String(e); } };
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
        const makeRealSig = (sock) => {
            const lm = Object.assign(new Function('lmSendViewBytes', 'Uint8Array', 'DataView', 'ArrayBuffer', 'TextEncoder', 'JSON', 'ogario', 'window', 'console', 'lmMbPlayers', 'lmSetMbUnit', 'lmMbChoicesEnd',
                'return {' + sendBufFn + ',\n' + parts[2] + '};')(
                new Function('Uint8Array', lmSendFn + '\nreturn lmSendViewBytes;')(Uint8Array),
                Uint8Array, DataView, ArrayBuffer, TextEncoder, JSON, { play: false }, {}, { log() {}, warn() {}, error() {} }, undefined, () => {}, () => {}
            ), { serverType: 'sigmally', socket: sock, sigOpcodeMap: sigMap, sigHandshakeDone: true, playerNick: 'PrevNick', createView: (n) => new DataView(new ArrayBuffer(n)) });
            return lm;
        };
        const okFrames = [];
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
        const text = (v) => String.fromCharCode(...new Uint8Array(v.buffer, 1, v.byteLength - 2));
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
        /* opcode 241 closes the socket on a throw: a null server URL must throw, an empty one or key keeps its null */
        const gk = block(src, '\nfunction lmGenerateClientKey(');
        const kb = block(src, '        generateClientKey(ip, options) {');
        const lm = new Function('window', gk + '\nreturn ({' + kb + '});')({});
        const k = new Uint8Array([1, 2, 3, 4, 5]);
        check('generateClientKey: no server URL (ws null) throws for the opcode 241 close; "" or no key bytes give null; a URL gives a number',
            tries(() => lm.generateClientKey(null, k)) !== 'ok' && lm.generateClientKey('', k) === null && lm.generateClientKey('wss://a.b', new Uint8Array(0)) === null &&
            typeof lm.generateClientKey('wss://live-arena-x.agar.io:443', k) === 'number');
    }
})();

/* private room address in the server box: #server-connect (gameServerConnect) opens the room window's
 * Join with the room code instead of the spent single-use ticket; the box shows the room without ?t= */
(function () {
    const ms = cut(src, '        updateServerInfo() {', '        gameServerReconnect() {');
    const rooms = [], connects = [], boxes = {};
    const window = { _lmIsRoomUrl: (u) => typeof u === 'string' && u.indexOf('/el-room/') !== -1, _lmRoomOpen: (t, c) => rooms.push(t + ':' + c),
        core: { connect: (u) => connects.push(u) }, master: null };
    const $ = () => ({ trigger() { } });
    const app = new Function('window', '$', 'document', '_lmSetTokenBox', '_lmTokenBoxDone', 'return ({' + ms + '});')(window, $, {}, (sel, v) => { boxes[sel] = v; }, () => { });
    app.gameServerConnect('wss://api.legendmod.ml/el-room/ABCDEF?t=spent');
    app.gameServerConnect('wss://ffa.legendmod.ml:8080');
    check('#server-connect with a private room address: the room Join with its code, no connect to the ticket; another server connects',
        rooms.join() === 'join:ABCDEF' && connects.join() === 'wss://ffa.legendmod.ml:8080', JSON.stringify({ rooms, connects }));
    Object.assign(app, { ws: 'wss://api.legendmod.ml/el-room/ABCDEF?t=spent', serverToken: 'api.legendmod.ml/el-room/ABCDEF', partyToken: '' });
    app.updateServerInfo();
    check('the server box shows a private room without its ticket', boxes['#server-ws'] === 'wss://api.legendmod.ml/el-room/ABCDEF', boxes['#server-ws']);
})();

/* BOT-09: one protocol version. master.setProtocolVersion (the version read from agario.core.js)
 * changes master's only; the real onOpen sends master's in the 254 handshake, the player's copy
 * follows it and the in-page bots (window.gameBots) get the same version, with no reload */
(function () {
    const { block } = require('./lib/differential');
    const w = world({}), L = w.LM, noop = () => { }, store = new Map();
    const spv = block(msrc, '        setProtocolVersion(serverVersion) {');
    if (!spv) throw new Error('code not found: setProtocolVersion');
    const master = Object.assign(new Function('self', 'consoleMsgLMMaster', 'console', 'return ({' + spv + '});')(
        { localStorage: { setItem: (k, v) => store.set(k, String(v)) } }, '', { log: noop }), { protocolVersion: 23, reconnects: 0, reconnect() { this.reconnects++; } });
    w.win.master = master; w.win.gameBots = {}; w.win.customProtol = 6; w.win.customClient = 1;
    const stub = mkStub();
    const base = { window: w.win, master, LM: L, console: { log: noop, warn: noop, error: noop }, Date: { now: () => w.now }, setTimeout: () => 0, clearTimeout: noop,
        setInterval: () => 0, clearInterval: noop, ReqPing: noop, Object, Array, String, Number, Boolean, JSON, Math, DataView, ArrayBuffer, undefined };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : stub) });
    const real = new Function('scope', 'with (scope) { return ({' + cut(src, '        onOpen() {\n', '        onError(t) {') + '}); }')(scope);
    let sent = [];
    Object.assign(L, { onOpen: real.onOpen, _lmNetDiagStart: noop, createView: (n) => new DataView(new ArrayBuffer(n)), sendMessage: (v) => sent.push(v), protocolVersion: 23, clientVersion: 31200 });
    const open = (url, integrity) => {
        sent = []; L.connect(url); L.serverType = integrity ? 'agario' : 'private'; L.connectionIntegrity = integrity;
        L.socket.readyState = 1; L.socket.onopen();
        const hs = sent.find((v) => v.getUint8(0) === 254);
        return hs ? hs.getUint32(1, true) : null;
    };
    const v1 = open(AG, true), b1 = w.win.gameBots.protocolVersion;
    master.setProtocolVersion('24');
    const v2 = open(AG, true), b2 = w.win.gameBots.protocolVersion;
    check('BOT-09: after setProtocolVersion the player sends master\'s new version (no reload), the bots get the same one',
        v1 === 23 && b1 === 23 && master.reconnects === 1 && master.protocolVersion === 24 && v2 === 24 && L.protocolVersion === 24 && b2 === v2 && store.get('ogarioProtocolVersion') === '24',
        JSON.stringify({ v1, b1, v2, b2, lm: L.protocolVersion, m: master.protocolVersion }));
    const v3 = open(EL, false), b3 = w.win.gameBots.protocolVersion;
    check('BOT-09: a server without integrity still sends window.customProtol, and the bots get it', v3 === 6 && b3 === 6, JSON.stringify({ v3, b3 }));
})();

/* #48 & #47: delayed server-switch UI/audio timer (100 ms) and delayed private login timer (200 ms)
 * cancel on disconnect / supersede / domain-switch wait and check socket + _connectSeq ownership */
(() => {
    const fxEnv = (loggedIn) => {
        const calls = [];
        const stub = mkStub();
        const w = { now: 0, timers: [], tid: 0, sockets: [] };
        const setTimeout_ = (fn, ms) => { const id = ++w.tid; w.timers.push({ id, fn, at: w.now + (ms || 0) }); return id; };
        const clearTimeout_ = (id) => { const i = w.timers.findIndex(x => x.id === id); if (i >= 0) w.timers.splice(i, 1); };
        class WS { constructor(u) { this.url = u; this.readyState = 1; w.sockets.push(this); } send() { } close() { this.readyState = 3; } }
        WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3;
        let LM;
        const masterLogins = [];
        const masterState = {
            connectionGeneration: 4, curValidFindServer: 0, findServerTimer: null, context: null,
            _lmResetRealmRecovery() { },
            login: () => masterLogins.push({ ws: LM.ws, seq: LM._connectSeq })
        };
        const discSrc = cut(src, '        disconnect() {\n', '        sendNick(nick) {');
        const win = new Proxy({
            agarioUID: loggedIn ? 'uid' : '', expandingLandUID: '', _lmReplayQuiet: false,
            logout() { this.agarioUID = ''; this.expandingLandUID = ''; masterState.context = null; },
            master: masterState,
            core: null
        }, { get: (t, k) => k in t ? t[k] : stub, set: (t, k, v) => { t[k] = v; return true; } });
        const base = {
            window: win, master: win.master, WebSocket: WS, setTimeout: setTimeout_, clearTimeout: clearTimeout_,
            setInterval: () => 0, clearInterval: () => { }, console: { log() { }, warn() { }, error() { } },
            Date: { now: () => w.now }, Math: Object.assign(Object.create(Math), { random: () => 0.5 }),
            Object, Array, String, Number, Boolean, JSON, parseInt, URL, URLSearchParams, Promise, DataView, ArrayBuffer, undefined, Error,
            _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs,
            application: new Proxy({ Socket3connect: (u) => calls.push('s3:' + u), createView: (n) => new DataView(new ArrayBuffer(n)) }, { get: (t, k) => k in t ? t[k] : () => stub }),
            pauseVideos: () => calls.push('pv'), Universalchatfix: () => calls.push('ucf'), preEmbPassword: () => calls.push('pep')
        };
        const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : stub) });
        const onOpenSrc = cut(src, '        onOpen() {\n', '        onError(t) {');
        LM = Object.assign(new Function('scope', 'with (scope) { return ({' + methods + ',\n' + onOpenSrc + '}); }')(scope), {
            flushCellsData() { }, replayfunctions() { }, flushMegaFFAscore() { }, _lmResetFreezeDetector() { }, _lmNetDiagEnd() { },
            createView: (n) => new DataView(new ArrayBuffer(n)),
            isSocketOpen() { return !!(this.socket && this.socket.readyState === 1); },
            sendMessage() { return true; }, onMessage() { }, mapEvent: {}, decayInfo: {}, _lmNetDiagStart() { },
            protocolVersion: 23, clientVersion: 31200
        });
        base.LM = LM;
        win.legendmod = LM;
        const coreObj = new Function('scope', 'with (scope) { return ({' + discSrc + '}); }')(scope);
        coreObj.connect = (u) => LM.connect(u);
        win.core = coreObj;
        const run = (t) => { for (;;) { w.timers.sort((x, y) => x.at - y.at); if (!w.timers.length || w.timers[0].at > t) break; const x = w.timers.shift(); w.now = x.at; x.fn(); } w.now = t; };
        return { w, LM, win, calls, masterLogins, run };
    };

    // #48: rapid A -> B cancels A's 100ms timer; only B fires
    const e1 = fxEnv(false);
    e1.LM.connect('wss://one.example:8080');
    e1.LM.connect('wss://two.example:8080');
    e1.run(150);
    const rapidOk = JSON.stringify(e1.calls) === JSON.stringify(['s3:wss://two.example:8080', 'pv', 'ucf', 'pep']);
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
    const entry = name => owned.w.timers.find(t => t.id === L[name]);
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
        owned.calls.length === 4 && owned.masterLogins.length === 1);
    // Closing a still-opening socket must cancel its UI and watchdog, not just stability.
    L.connect(EL);
    const closingFx = entry('_lmConnFxTimer'), closingWatch = entry('_lmConnWatchTimer');
    L.socket.readyState = 3; L.socket.onclose({ code: 1006 });
    const firstRetry = entry('_reconnTimer');
    closingFx.fn(); closingWatch.fn();
    check('timer ownership: unexpected close cancels socket UI and watchdog',
        L._lmConnFxTimer === null && L._lmConnWatchTimer === null && owned.calls.length === 4 && !!firstRetry);
    L.connect(EL); L.socket.readyState = 3; L.socket.onclose({ code: 1006 });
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
    const root = path.join(__dirname, '..', '..');
    const pages = ['play.html', 'LMexpress/LMexpress.html'];
    const inline = pages.map(p => { const m = /<select[^>]*\sid="region"[^>]*>/.exec(fs.readFileSync(path.join(root, p), 'utf8')); return m ? /\sonchange\s*=/i.test(m[0]) : null; });
    const i = src.indexOf('$(document).on("change", "#region"'), j = src.indexOf('/* If Private was already selected', i);
    const handlers = [];
    let runs = 0;
    const LM = { isLegendWorld: true }, ogario = { isLegendWorld: true }, app = {};
    if (i >= 0 && j > i) new Function('$', 'document', 'app', 'LM', 'ogario', 'changeregion', src.slice(i, j))(
        (t) => ({ on(ev, sel, fn) { if (t === 'DOC' && ev === 'change' && sel === '#region') handlers.push(fn); } }), 'DOC', app, LM, ogario, () => { runs++; });
    const regionSel = { value: 'Private' };
    handlers.forEach(fn => fn.call(regionSel));
    check('AM-2: one change of #region runs changeregion once (no inline onchange on play.html / LMexpress.html, one delegated handler)',
        inline.every(x => x === false) && handlers.length === 1 && runs === 1 && app.region === 'Private' && LM.isLegendWorld === false && ogario.isLegendWorld === false,
        JSON.stringify({ inline, handlers: handlers.length, runs, region: app.region }));
})();

/* Load L7 on both pages: the Google sign-in setup (gapiAsyncInit) of our own sites runs on DOMContentLoaded
 * (at once when the page is past 'loading'), not on window load: a stalled third-party script held load and
 * L1's 10 s check then told a returning Google player that Google sign-in is blocked. */
(() => {
    const root = path.join(__dirname, '..', '..');
    const res = ['play.html', 'LMexpress/LMexpress.html'].map((p) => {
        const html = fs.readFileSync(path.join(root, p), 'utf8');
        const m = /<script>\s*(\(function \(\) \{\s*if \(\/\(\^\|\\\.\)\(legendmod[\s\S]*?\}\)\(\);)\s*<\/script>/.exec(html);
        if (!m) return p + ': block not found';
        const run = (readyState) => {
            const r = { inits: 0, doc: [], win: [] };
            const win = { gapiAsyncInit: () => { r.inits++; }, addEventListener: (ev) => r.win.push(ev) };
            const doc = { readyState, addEventListener: (ev, fn) => { r.doc.push(ev); if (ev === 'DOMContentLoaded') fn(); }, createElement: () => ({}), head: { appendChild() { } } };
            new Function('window', 'document', 'location', m[1])(win, doc, { hostname: 'www.legendmod.ml' });
            return r;
        };
        const a = run('loading'), b = run('interactive');
        return a.inits === 1 && a.doc.join() === 'DOMContentLoaded' && !a.win.length && b.inits === 1 && !b.doc.length && !b.win.length ? 'ok' : p + ': ' + JSON.stringify([a, b]);
    });
    check('L7: play.html and LMexpress.html set up Google sign-in on DOMContentLoaded (at once past loading), never on window load',
        res.every((x) => x === 'ok'), res.join(' | '));
})();

/* EN-1: a shared private-server link (?sip=wss://party.delt.io&r=Private&m=10020, modules/server/auto-join.js
 * joinSIPonstart) builds the Private list with deleteGamemode(), whose 100 ms timer selected 5001 and fired the
 * change handler: core.connect(Expanding Land FFA) replaced the link's server joined meanwhile, and the
 * link's mode (m=) was lost. The real deleteGamemode and joinSIPonstart run with a small jQuery. */
(() => {
    const vm = require('vm');
    const block = (s, start) => {
        const i = s.indexOf(start); if (i < 0) throw new Error('code not found: ' + start);
        for (let d = 0, k = s.indexOf('{', i); k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && !--d) return s.slice(i, k + 1); }
        throw new Error('unbalanced: ' + start);
    };
    const rg = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js').replace(/\r\n/g, '\n');
    const aj = _lmReadSource('LMexpress/modules/server/auto-join.js').replace(/\r\n/g, '\n');
    const run = (link) => {
        const dom = { region: '', gm: '', opts: [], handlers: [], token: '' };
        const connects = [], timers = [];
        const LMo = { ws: null, _connectSeq: 0 };
        const ctx = {};
        const $ = (sel) => {
            if (sel === '#region') return { val: (v) => v === undefined ? dom.region : (dom.region = String(v)) };
            if (sel === '#server-token') return { val: (v) => v === undefined ? dom.token : (dom.token = String(v)) };
            if (sel === '#server-join') return { click: () => ctx.core.connect(dom.token) };
            if (sel === ctx.document || sel === 'DOC') return { one() { }, off() { } };
            if (sel === '#gamemode') {
                const o = {
                    html: () => '<agar options>', empty: () => { dom.opts = []; return o; }, append: (opt) => { dom.opts.push(opt); return o; },
                    val: (v) => { if (v === undefined) return dom.gm; dom.gm = String(v); return o; },
                    off: () => { dom.handlers = []; return o; }, on: (t, f) => { dom.handlers.push(f); return o; },
                    trigger: () => { dom.handlers.forEach((f) => f({ isTrigger: 3 })); return o; },
                    0: { set selectedIndex(i) { dom.gm = dom.opts[i].value; } }
                };
                return o;
            }
            const m = /^#gamemode option\[value="([^"]+)"\]/.exec(sel);
            if (m) {
                const has = dom.opts.some((x) => x.value === m[1]);
                const o = { length: has ? 1 : 0, prop: () => o, change: () => { dom.gm = m[1]; dom.handlers.forEach((f) => f({ isTrigger: 3 })); return o; } };
                return o;
            }
            return { length: 0, val: () => '' };
        };
        $.each = (arr, f) => arr.forEach((x, i) => f(i, x));
        const q = new URL(link).searchParams;
        Object.assign(ctx, {
            $, document: { documentElement: {} }, window: ctx, legendmod: LMo, lmT: (k) => k, xT: (k) => k, _lmxT: (k) => k, _lmxE: (k) => k, toastr: { error() { } },
            LM: { server: {} },
            localStorage: { getItem: () => null, setItem() { } },
            core: { connect: (u) => { connects.push(u); LMo.ws = u; LMo._connectSeq++; } },
            Option: function (t, v) { this.text = t; this.value = String(v); },
            setTimeout: (f, ms) => { timers.push(f); return timers.length; }, clearTimeout() { }, parseInt, String, Object, RegExp, Math, Number, Array, JSON, fetch: () => new Promise(() => { }), console: { log() { } },
            url: link, getParameterByName: (n) => q.get(n), searchSip: q.get('sip'), region: q.get('r'), realmode: q.get('m'), realmodePS: q.get('m')
        });
        vm.createContext(ctx);
        /* the mode of a Private list entry (one helper for the list and ?sip= links) */
        const gmHelper = rg.indexOf('function _lmPrivateGameMode(val) {') >= 0 ? block(rg, 'function _lmPrivateGameMode(val) {') + '\n' : '';
        vm.runInContext(gmHelper + block(rg, 'var _lmPrivateListUrls = {') + ';\n' + block(rg, 'function deleteGamemode(temp, restoreLast) {') + '\n'
            + aj + '\nwindow.deleteGamemode = deleteGamemode;', ctx);
        return { ctx, dom, connects, timers, LMo };
    };
    const a = run('https://www.legendmod.ml/play.html?sip=wss://party.delt.io&r=Private&m=10020');
    a.ctx.joinSIPonstart();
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
    b.ctx.deleteGamemode();
    b.timers.splice(0).forEach((f) => f());
    check('EN-1: deleteGamemode() with no connect within 100 ms still connects Expanding Land FFA (5001)',
        b.connects.length === 1 && b.connects[0] === 'wss://ffa.legendmod.ml:8080' && b.dom.gm === '5001', JSON.stringify(b.connects) + ' ' + b.dom.gm);
})();

/* #78 C08: keepalive cleanup consolidation & onClose disconnect-subscriber reentrancy */
(function () {
    const clearedIntervals = [];
    const clearedTimeouts = [];
    const sockets = [];
    const disconnectEvents = [];
    let nextTimer = 100;
    class WS { constructor(u) { this.url = u; this.readyState = 0; sockets.push(this); } send() { } close() { this.readyState = 3; } }
    WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3;
    const ogario = { elPlayerCount: 11, elBotCount: 22, serverHz: 25 };
    let lm;
    const stub = mkStub();
    const winRaw = {
        legendmod: null,
        LMEvents: {
            _has: () => true,
            emit(ev, payload) {
                disconnectEvents.push(payload);
                /* Synchronous replacement connection opened inside disconnect subscriber */
                lm.connect('wss://replacement.legendmod.ml:8080');
                lm.isLegendWorld = true;
                win.LM.isLegendWorld = true;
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
    const win = new Proxy(winRaw, { get: (t, k) => k in t ? t[k] : stub, set: (t, k, v) => { t[k] = v; return true; } });
    const base = {
        window: win, WebSocket: WS, ogario, LM: win.LM,
        application: new Proxy({}, { get: () => stub }),
        MergeTimerController: { reset() { } },
        setTimeout: () => ++nextTimer,
        clearTimeout: (id) => { clearedTimeouts.push(id); },
        setInterval: () => ++nextTimer,
        clearInterval: (id) => { clearedIntervals.push(id); },
        console: { log() { }, warn() { }, error() { } },
        Date: { now: () => 50000 }, Math, Object, Array, String, Number, Boolean, JSON, parseInt, URL, URLSearchParams,
        consoleMsgLM: '[LM]',
        _lmAddrParts: HOST._lmAddrParts,
        _lmAddrHostIs: HOST._lmAddrHostIs,
        _lmHostOnly: (u) => String(u || '').replace(/^wss?:\/\//, ''),
        _lmConnIs: () => false,
        celltimerstop: () => { },
        lmT: (k) => k
    };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : stub) });
    const noop = () => { };
    lm = Object.assign(new Function('scope', 'with (scope) { return ({' + methods + '}); }')(scope), {
        ws: 'wss://old.legendmod.ml:8080',
        serverType: 'expandingland',
        _connectSeq: 1,
        play: false,
        isLegendWorld: true,
        elPlayerCount: 11,
        elBotCount: 22,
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
    });
    win.legendmod = lm;
    base.LM = win.LM;
    lm.onClose({ code: 1006, wasClean: false });
    const oldCleared = [101, 102, 103, 104, 105, 106].every((id) => clearedIntervals.includes(id)) && clearedTimeouts.includes(107);
    const newPreserved =
        lm.pingInterval === 901 && lm.garixPingInterval === 902 && lm.sigPingInterval === 903 &&
        lm._senpaPingInterval === 904 && lm.imsoloHeartbeatInterval === 905 && lm._deltioHeartbeatInterval === 906 &&
        lm._reconnStabilityTimer === 907 &&
        !clearedIntervals.some((id) => id >= 901 && id <= 906) && !clearedTimeouts.includes(907) &&
        lm.isLegendWorld === true && win.LM.isLegendWorld === true &&
        lm.elPlayerCount === 42 && ogario.elPlayerCount === 42 && ogario.serverHz === 30 &&
        lm._lmReconnWs === null &&
        disconnectEvents.length === 1 && disconnectEvents[0].server === 'old.legendmod.ml:8080';
    check('#78 C08: onClose clears closing keepalives/stability timer before disconnect emit and never clobbers synchronous replacement connect()',
        oldCleared && newPreserved,
        JSON.stringify({ clearedIntervals, clearedTimeouts, ping: lm.pingInterval, stab: lm._reconnStabilityTimer, lw: lm.isLegendWorld, reconn: lm._lmReconnWs, ev: disconnectEvents }));
})();

/* #81 CE-11: handshake phase tracking, bounded close log, and stability timer identity/readiness gate */
(() => {
    const { block } = require('./lib/differential');
    const nowRef = { ms: 10000 };
    const timers = new Map(); let tid = 0;
    const logs = [];
    const stub = mkStub();
    const win = new Proxy({ master: null, loggedIn: false, LMEvents: { _has: () => false }, consoleMsgLM: '[LM]' },
        { get: (t, k) => (k in t ? t[k] : stub), set: (t, k, v) => { t[k] = v; return true; } });
    const base = {
        window: win, document: { hidden: false, addEventListener() { } },
        Date: { now: () => nowRef.ms }, performance: { now: () => nowRef.ms },
        setTimeout(fn, ms) { const id = ++tid; timers.set(id, { fn, ms }); return id; },
        clearTimeout(id) { timers.delete(id); },
        setInterval: () => 0, clearInterval() { },
        DataView, ArrayBuffer, Object, Array, String, Number, Boolean, Math, undefined,
        ogario: { serverHz: 0 }, application: {}, LM: { isLegendWorld: false, loginConfirmed: false },
        console: { log: (...a) => logs.push(a.join(' ')), warn() { }, error() { } }, consoleMsgLM: '[LM]',
        ReqPing() { }, celltimerstop() { }, _lmHostOnly: () => '', _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs
    };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (k in t ? t[k] : stub) });
    const parts = [
        cut(src, '        onOpen() {\n', '        onError(t) {'),
        block(src, '        _lmNetDiagStart() {'),
        block(src, '        _lmNetDiagEnd() {'),
        block(src, '        _lmWuRx() {'),
        block(src, '        _lmConnPhase() {'),
        block(src, '        _lmClearWorldSpectatePending() {'),
        block(src, '        _lmClearServerCounts() {'),
        cut(src, '        onClose(t) {\n', '        replayfunctions() {')
    ];
    const lm = Object.assign(new Function('scope', 'with (scope) { return ({' + parts.join(',\n') + '}); }')(scope), {
        _connectSeq: 1, serverType: 'agario', integrity: true, connectionIntegrity: true, protocolVersion: 23, clientVersion: 31200,
        _lmConnTo() { }, _lmConnWatch() { }, _lmConnCloseStart() { }, _lmResetFreezeDetector() { }, flushCellsData() { }, _clearKeepalives() { },
        createView: (n) => new DataView(new ArrayBuffer(n)), isSocketOpen() { return !!(this.socket && this.socket.readyState === 1); }
    });
    win.legendmod = lm; base.LM = Object.assign(lm, { loginConfirmed: false });
    lm._connOpenTime = 0;
    const phConnecting = lm._lmConnPhase();
    lm.socket = { readyState: 1 };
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
    lm.socket = { readyState: 1 };
    lm.onOpen();
    const stabId3 = lm._reconnStabilityTimer;
    const stabEntry3 = timers.get(stabId3);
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

/* Auth timer ownership: no real tokens, sockets, providers or network requests. */
(function () {
    const auth = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
    const start = auth.indexOf('    var _lwTabId =');
    const end = auth.indexOf('    /* Only Expanding Land may get', start);
    if (start < 0 || end < 0) throw new Error('auth lifecycle source not found');
    let next = 0, failures = 0, sends = 0;
    const timers = new Map(), callbacks = new Map();
    const arm = (fn, delay) => { const id = ++next; timers.set(id, delay); callbacks.set(id, fn); return id; };
    const clear = id => timers.delete(id);
    const fire = id => { timers.delete(id); callbacks.get(id)(); };
    const win = { master: { authGeneration: 1 }, legendmod: { ws: 'local-fixture' } };
    const store = { removeItem() {} }, log = { log() {}, warn() {}, error() {} };
    const harness = new Function('window', 'legendmod', 'localStorage', 'sessionStorage', 'console', 'setTimeout', 'clearTimeout', 'clearInterval',
        auth.slice(start, end) + '\nreturn { schedule: _lwScheduleAuthSocketSend, state: _lwAuthAsync };'
    )(win, win.legendmod, store, store, log, arm, clear, clear);
    win._lwShowLoginFailure = () => failures++;
    let attempt = win._lwBeginLogin('discord');
    win._lwArmLoginTimeout(attempt, 300000);
    const first = harness.state.loginTimeout;
    win._lwArmLoginTimeout(attempt, 20000);
    const replacement = harness.state.loginTimeout;
    fire(first);
    check('auth timeout: superseded popup timer cannot reset same-attempt server wait',
        failures === 0 && harness.state.loginTimeout === replacement && timers.get(replacement) === 20000);
    fire(replacement);
    check('auth timeout: current timer still resets expired attempt exactly once', failures === 1 && win._lwAuth.state === 'idle');
    attempt = win._lwBeginLogin('discord');
    const send = () => { sends++; return true; };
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
    win._lwCancelAuthAsync();
    fire(canceled);
    check('auth retry: canceled callback remains inert even within same auth attempt', sends === 1 && Object.keys(harness.state.retryTimers).length === 0);
    harness.schedule('discard', attempt, 'discord', 500, send);
    harness.schedule('keep', attempt, 'discord', 500, send);
    const discard = harness.state.retryTimers.discard, keep = harness.state.retryTimers.keep;
    win._lwCancelAuthAsync(['keep']);
    fire(discard); fire(keep);
    check('auth retry: selective cancellation preserves only explicitly retained key', sends === 2 && Object.keys(harness.state.retryTimers).length === 0);
})();

/* Discord fallback polling: retained timer callbacks cannot consume storage
 * belonging to a newer login. The fixture uses no credentials or provider. */
(function () {
    const auth = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8').replace(/\r\n/g, '\n');
    const start = auth.indexOf('                var pollCount = 0;');
    const end = auth.indexOf('                _lwAuthAsync.discordPoll = pollTimer;', start);
    if (start < 0 || end < 0) throw new Error('Discord polling source not found');
    const stopStart = auth.indexOf('        function stopDiscordPolling() {');
    const stopEnd = auth.indexOf('        /** @param {LmDiscordUser}', stopStart);
    let next = 0, reads = 0, failures = 0;
    const timers = new Map(), callbacks = new Map();
    const arm = (fn, delay) => { const id = ++next; timers.set(id, delay); callbacks.set(id, fn); return id; };
    const clear = id => timers.delete(id);
    const fire = id => callbacks.get(id)();
    const state = { discordPoll: null, discordFinalCheck: null };
    const win = { _lwAuth: { attemptId: 1, provider: 'discord', state: 'waiting_oauth' },
        _lwIsCurrentAuthAttempt(id, provider) { return this._lwAuth.attemptId === id && this._lwAuth.provider === provider; },
        _lwFailAuthAttempt() { failures++; } };
    const startPoll = new Function('window', '_lwAuthAsync', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
        'readStoredDiscordUser', 'acceptDiscordUser', 'attemptId', 'popup',
        auth.slice(stopStart, stopEnd) + auth.slice(start, end) + ' _lwAuthAsync.discordPoll = pollTimer;'
    );
    const run = (id, closed) => startPoll(win, state, arm, clear, arm, clear, () => { reads++; return null; }, () => false, id, { closed });
    run(1, true); const oldPoll = state.discordPoll;
    fire(oldPoll); const oldFinal = state.discordFinalCheck;
    win._lwAuth.attemptId = 2; run(2, false);
    const newer = state.discordPoll, before = reads;
    fire(oldPoll); fire(oldFinal);
    check('Discord poll: stale poll and final check cannot consume newer attempt storage or timer',
        reads === before && failures === 0 && state.discordPoll === newer && timers.has(newer));
    win._lwAuth.provider = 'google'; fire(newer);
    check('Discord poll: provider change stops polling before reading storage', reads === before && state.discordPoll === null);
    win._lwAuth = { attemptId: 3, provider: 'discord', state: 'waiting_oauth' };
    run(3, true); fire(state.discordPoll); const final = state.discordFinalCheck;
    fire(final); fire(final);
    check('Discord poll: current popup-close final check completes only once', failures === 1 && state.discordFinalCheck === null);
})();

/* #106 ws-client spawn readiness, 1800ms fallback guards, EL pre-flush, and background MB P1 play */
(function () {
    const vm = require('vm');
    const modSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-client.js'), 'utf8').replace(/\r\n/g, '\n');
    const rgSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8').replace(/\r\n/g, '\n');
    const cutBlk = (s, start) => { const i = s.indexOf(start); if (i < 0) return ''; let d = 0; for (let k = s.indexOf('{', i); k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && !--d) return s.slice(i, k + 1); } return ''; };
    const readyFn = cutBlk(modSrc, '        _lmSpawnReady() {');
    const nickFn = cutBlk(modSrc, '        sendNick(nick) {');
    const nick2Fn = cutBlk(modSrc, '        sendNick2(nick) {');
    const isElFn = cutBlk(modSrc, 'function _isExpandingLandClient(') || 'function _isExpandingLandClient(c) { return !!(c && c.serverType === "expandingland"); }';
    const sendBufFn = cutBlk(rgSrc, 'function lmSendViewBytes(');
    if (!readyFn || !nickFn || !nick2Fn) throw new Error('#106 ws-client functions not found');
    const timers = [];
    const ctx = {
        console, Uint8Array, ArrayBuffer, DataView, Math, JSON, Date, TextEncoder: typeof TextEncoder !== 'undefined' ? TextEncoder : require('util').TextEncoder,
        setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; }, clearTimeout() { },
        cookieCaptchaOK: false, profiles: [], defaultmapsettings: {},
        lmT: k => k, toastr: { warning() { } },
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
        readyFn + ',\n' + nickFn + ',\n' + nick2Fn + ' };\n' +
        'var LM = window.LM;\n' +
        'legendmod.sendNick2 = function (n) { this._n2.push(n); return true; };\n' +
        'function sendSpawn(s) { legendmod._sp.push(s); }', ctx);
    const lm = ctx.legendmod;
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
    /* background P1 play while living multibox P2 is focused does not steal focus */
    ctx.spects.push({ number: 1, player: true, active: true });
    ctx.multiboxPlayerEnabled = 1;
    ctx.application = { _lmBackgroundPlayDispatch: true };
    const selBefore = ctx.lmMbPlayers.selects.length;
    const bgOk = lm.sendNick('NickBg') === true && ctx.lmMbPlayers.selects.length === selBefore;
    check('#106 ws-client: missing clientKey gives waiting-ready without 1800ms timer; key arrival sends once; ACK/seq cancels 1800ms retry; background P1 preserves MB focus',
        waitKeyOk && readyOk && ackCancelOk && fallbackOnceOk && bgOk,
        JSON.stringify({ waitKeyOk, readyOk, ackCancelOk, fallbackOnceOk, bgOk }));
})();

Promise.all(pending).catch((e) => check('the checks that wait for promises ran to the end', false, e && e.stack)).then(() => {
    console.log(fail ? 'FAILED ' + fail : 'all ok');
    process.exit(fail ? 1 : 0);
});
