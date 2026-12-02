/* Truncated packet checks: the game packet handler (handleMessage in ogario/ogario.v4.js)
 * is taken from the source and fed short packets. None may throw, and a cut-short
 * leaderboard keeps the previous one. node developers/tests/packets.js */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const start = src.indexOf('        handleMessage(data) {\n'.replace(/\n/g, src.includes('\r\n') ? '\r\n' : '\n'));
const end = src.indexOf('        countPps() {', start);
if (start < 0 || end < 0) { console.log('handler not found'); process.exit(1); }
const body = src.slice(start, end).replace(/,\s*$/, '');
const warns = [];
const ctx = {
    console: { log() { }, warn: (...a) => warns.push(a.join(' ')), error: (...a) => warns.push('ERROR ' + a.join(' ')) },
    defaultmapsettings: {}, lmRecRoom: () => false /* no replay recording in this test */, TextDecoder, Uint8Array, DataView, Date, Math, RangeError,
    $: () => ({ val: () => '' }), drawRender: { drawPieChart() { } }, _lmElTeamsActive: () => false,
    application: { customSkinsMap: {}, loadSkin() { } }, LM: { fbOnline: [] },
};
ctx.window = ctx;
vm.createContext(ctx);
/* the ghost list's board rows (lmGhostRowLevel), called by the leaderboard and ghost-list handlers */
const rowsA = src.indexOf('/* Which leaderboard row is an opcode-69 ghost'), rowsB = rowsA < 0 ? -1 : src.indexOf('\n}', src.indexOf('function lmGhostRowsList(', rowsA));
if (rowsA >= 0 && rowsB > rowsA) vm.runInContext(src.slice(rowsA, rowsB + 2), ctx);
const h = vm.runInContext('({' + body + '})', ctx);
Object.assign(h, {
    leaderboard: [], fbOnline: [], friends: 0, playerPosition: 0, serverType: '', playerNick: 'me',
    playerCellIDs: [], indexedCells: {}, handled: 0, handleLeaderboard() { this.handled++; },
});
const pkt = (bytes) => new DataView(new Uint8Array(bytes).buffer);
let failed = 0;
const check = (name, fn) => {
    let ok;
    try { ok = fn(); } catch (e) { ok = false; name += ' (threw ' + e.name + ')'; }
    console.log((ok ? 'ok   ' : 'FAIL ') + name);
    if (!ok) failed++;
};
check('empty packet', () => (h.handleMessage(pkt([])), true));
/* opcode 87 (captcha v3): the token goes as 88 to the connection that asked; one that returns after a
 * server change or reconnect is dropped and counted (obsoleteAsyncProto) */
check('captcha 87: a token after a reconnect is dropped, on the same connection it is sent as 88', () => {
    const cbs = [], sent = [], n = {};
    ctx.agarCaptcha = { requestCaptchaV3(k, cb) { cbs.push(cb); } };
    ctx.lmCounters = { inc(k) { n[k] = (n[k] || 0) + 1; } };
    const sock1 = {}, sock2 = {};
    Object.assign(h, { createView: (len) => new DataView(new ArrayBuffer(len)), sendMessage: (v) => sent.push(Array.from(new Uint8Array(v.buffer))), _connectSeq: 4, socket: sock1 });
    h.handleMessage(pkt([87])); h.handleMessage(pkt([87]));
    h._connectSeq = 5; h.socket = sock2;
    cbs[0]('ab');
    const dropped = sent.length === 0 && n.obsoleteAsyncProto === 1;
    h._connectSeq = 4; h.socket = sock1;
    cbs[1]('ab');
    delete ctx.agarCaptcha; delete ctx.lmCounters; delete h.createView; delete h.sendMessage; delete h.socket; h._connectSeq = undefined;
    return dropped && JSON.stringify(sent) === JSON.stringify([[88, 97, 98, 0]]);
});
check('truncated friend information', () => (h.handleMessage(pkt([5, 1, 2])), h.fbOnline.length === 0));
/* a whole board: flags 2|4, "a\0", id 7 */
check('complete leaderboard', () => (h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0])), h.leaderboard.length === 1 && h.leaderboard[0].nick === 'a' && h.handled === 1));
check('truncated leaderboard keeps the previous board', () => (h.handleMessage(pkt([53, 6, 98, 0, 7, 0])), h.leaderboard.length === 1 && h.leaderboard[0].nick === 'a' && h.handled === 1));
/* which connection the last whole board came from (_lmLbSeq): Full Map counts an empty board as 0
 * players only when it is a whole board of this connection (LM._lmFullMapCrowdCheck) */
check('a cut-short board marks no receipt for this connection', () => (h._connectSeq = 7, h.handleMessage(pkt([53, 6, 98, 0, 7, 0])), h._lmLbSeq !== 7 && h.leaderboard.length === 1));
check('a whole board with nobody in it: empty list, received on this connection', () => (h.handleMessage(pkt([53])), h.leaderboard.length === 0 && h._lmLbSeq === 7 && h.handled === 2));
check('a whole board: received on this connection', () => (h._connectSeq = 8, h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0])), h.leaderboard.length === 1 && h._lmLbSeq === 8 && h.handled === 3));
check('truncated leaderboard 54 header', () => (h.handleMessage(pkt([54, 1])), h.leaderboard.length === 1));
check('truncated private leaderboard 49', () => (h.handleMessage(pkt([49, 1, 0])), h.leaderboard.length === 1));
check('truncated viewport information', () => (h.handleMessage(pkt([17, 0, 0, 0, 0])), true));
/* Battle Royale (opcodes 176-180): a cut-short state keeps the old ring, names are read once (UTF-8) */
{
    const u16 = (v) => [v & 255, v >> 8], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const utf8 = (t) => [...Buffer.from(t, 'utf8'), 0];
    h.battleRoyale = { players: 0, state: 0, rank: [] }; h.serverTimeDiff = 0;
    check('BR 176 cut short: no throw, no countdown', () => (h.handleMessage(pkt([176, 1, 2])), !h.battleRoyale.countdown));
    check('BR 178 lobby (players only)', () => (h.handleMessage(pkt([178, ...u16(12)])), h.battleRoyale.players === 12 && h.battleRoyale.state === 0));
    check('BR 178 whole ring + target', () => (h.handleMessage(pkt([178, ...u16(9), ...u16(3), 2, ...u32(100), ...u32(200), ...u32(5000), ...u32(0), ...u32(110), ...u32(210), ...u32(2500)])),
        h.battleRoyale.players === 9 && h.battleRoyale.state === 2 && h.battleRoyale.radius === 5000 && h.battleRoyale.targetRadius === 2500));
    check('BR 178 cut inside the target: the old ring and players stay', () => (h.handleMessage(pkt([178, ...u16(4), ...u16(3), 1, ...u32(1), ...u32(2), ...u32(3), ...u32(0), ...u32(7)])),
        h.battleRoyale.players === 9 && h.battleRoyale.radius === 5000 && h.battleRoyale.x === 100 && h.battleRoyale.targetX === 110));
    check('BR 179 with a Greek name: no URIError', () => (h.handleMessage(pkt([179, 0, ...utf8('Δημήτρης'), ...utf8('Ζ')])), true));
    const toasts = []; ctx.toastr = { info: (t) => toasts.push(t) }; ctx.lmT = (k) => k; ctx.Premadeletter123 = 'LM';
    ctx.legendmod = h; h.battleRoyale.started = true;
    ctx.application.escapeHTML = (t) => String(t).replace(/</g, '&lt;');
    check('BR 180 results with non-ASCII names: ranks and toast', () => (h.handleMessage(pkt([180, ...u32(3), ...u32(0), ...u16(2), ...utf8('Δημήτρης'), ...u32(1), ...utf8('😀x'), ...u32(2)])),
        h.battleRoyale.rank.length === 2 && h.battleRoyale.rank[0].name === 'Δημήτρης' && h.battleRoyale.rank[1].name === '😀x' && h.battleRoyale.playerRank === 3 && !h.battleRoyale.started && toasts.length === 1));
    /* AP-14: a cut results packet keeps the previous complete results and the battle state, and
     * shows no results toast; valid results replace them */
    const brMid = () => { Object.assign(h.battleRoyale, { joined: true, started: true, countdown: true }); return toasts.length; };
    const brKept = (t0) => h.battleRoyale.rank.length === 2 && h.battleRoyale.rank[0].name === 'Δημήτρης' && h.battleRoyale.playerRank === 3 &&
        h.battleRoyale.joined && h.battleRoyale.started && h.battleRoyale.countdown && toasts.length === t0;
    check('BR 180 cut inside a row: previous results and battle state kept, no toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(3), ...utf8('a'), ...u32(1), 98])); return brKept(t0); });
    check('BR 180 cut inside a name (no terminator): kept, no toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(1), 97])); return brKept(t0); });
    check('BR 180 cut inside the place: kept, no toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(1), ...utf8('a'), 1, 0])); return brKept(t0); });
    check('BR 180 too short: kept, no toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, 1, 2])); return brKept(t0); });
    check('BR 180 valid results replace them: battle over, one toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(1), ...utf8('a'), ...u32(1)]));
        return h.battleRoyale.rank.length === 1 && h.battleRoyale.rank[0].name === 'a' && h.battleRoyale.playerRank === 5 && !h.battleRoyale.joined && !h.battleRoyale.started && !h.battleRoyale.countdown && toasts.length === t0 + 1; });
    check('BR 180 no rows (count 0): valid, empty results', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(7), ...u32(0), ...u16(0)])); return h.battleRoyale.rank.length === 0 && h.battleRoyale.playerRank === 7 && !h.battleRoyale.started && toasts.length === t0 + 1; });
}
/* AP-14 BR 178: the flags field is absent or whole; a cut one is not "flags 0" (that cleared the battle state) */
{
    const u16 = (v) => [v & 255, v >> 8], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const ring = () => h.handleMessage(pkt([178, ...u16(9), ...u16(1), 2, ...u32(100), ...u32(200), ...u32(5000), ...u32(0)]));
    check('BR 178 parser: 3 bytes players only, 4 bytes (cut flags) null, 5 bytes flags 0',
        () => { const a = h._lmParseBr178(pkt([178, 30, 0])), b = h._lmParseBr178(pkt([178, 30, 0, 2])), c = h._lmParseBr178(pkt([178, 30, 0, 0, 0]));
            return a && a.players === 30 && a.flags === 0 && b === null && c && c.players === 30 && c.flags === 0; });
    check('BR 178 cut flags field: state, players and joined untouched', () => (ring(), h.battleRoyale.joined = true, h.handleMessage(pkt([178, 30, 0, 2])),
        h.battleRoyale.players === 9 && h.battleRoyale.state === 2 && h.battleRoyale.radius === 5000 && h.battleRoyale.joined === true));
    check('BR 178 flags announcing missing geometry: rejected', () => (h.handleMessage(pkt([178, ...u16(4), ...u16(1)])), h.handleMessage(pkt([178, ...u16(4), ...u16(2), 1, 0, 0])),
        h.battleRoyale.players === 9 && h.battleRoyale.state === 2 && h.battleRoyale.joined === true));
    check('BR 178 whole 5-byte packet with flags 0: accepted, battle state cleared', () => (h.handleMessage(pkt([178, ...u16(7), ...u16(0)])),
        h.battleRoyale.players === 7 && h.battleRoyale.state === 0 && h.battleRoyale.joined === false));
    check('BR 178 valid 3-byte lobby packet: accepted (players; no ring: lobby)', () => (ring(), h.handleMessage(pkt([178, ...u16(11)])), h.battleRoyale.players === 11 && h.battleRoyale.state === 0));
}
/* AP-04: opcode 242 keeps serverTime / serverTimeDiff and a monotonic anchor; the BR countdown
 * (opcode 178 timeLeft, the leaderboard's shrink time in economy-handlers.js) follows it, not
 * Date.now(); another connection's anchor (or none) falls back to the wall-clock estimate */
{
    const u16 = (v) => [v & 255, v >> 8], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const fnA = src.indexOf('\nfunction lmNativeServerNow('), fnB = src.indexOf('\n}', fnA);
    const ecoSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'world', 'leaderboard.js'), 'utf8');
    const ecA = ecoSrc.indexOf('var _lmBrNow = legendmod.battleRoyale.shrinkTime'), ecB = ecoSrc.indexOf('\n', ecoSrc.indexOf('var _lmBrLeft =', ecA));
    check('lmNativeServerNow and the leaderboard countdown found', () => fnA > 0 && fnB > fnA && ecA > 0 && ecB > ecA);
    vm.runInContext(src.slice(fnA, fnB + 2), ctx);
    let wall = 2000000000000, mono = 5000;
    const RealDate = Date;
    ctx.Date = class extends RealDate { static now() { return wall; } };
    ctx.performance = { now: () => mono };
    const econ = vm.runInContext('(function () { var legendmod = window.legendmod; ' + ecoSrc.slice(ecA, ecB) + ' return _lmBrLeft; })', ctx);
    const S = 1999999000; /* server seconds: the server clock 1000 s behind the wall clock */
    h._connectSeq = 60;
    const brRing = (shrinkS) => h.handleMessage(pkt([178, ...u16(9), ...u16(1), 2, ...u32(100), ...u32(200), ...u32(5000), ...u32(shrinkS)]));
    check('242: serverTime, serverTimeDiff and the anchor of this connection', () => (h.handleMessage(pkt([242, ...u32(S)])),
        h.serverTime === S * 1000 && h.serverTimeDiff === wall - S * 1000 && h._lmServerClock.generation === 60 && h._lmServerClock.serverMs === S * 1000 && h._lmServerClock.receivedMono === 5000));
    const clk = h._lmServerClock;
    check('242 again: the same anchor object, updated', () => (mono = 5500, h.handleMessage(pkt([242, ...u32(S)])), h._lmServerClock === clk && clk.receivedMono === 5500));
    check('BR countdown: 60 s from the anchor', () => (mono = 5500, brRing(S + 60), h.battleRoyale.timeLeft === 60 && econ() === 60));
    check('BR countdown: a wall-clock jump (+1 h) does not move it, 2 s of monotonic time do', () => (wall += 3600000, mono = 7500, brRing(S + 60), h.battleRoyale.timeLeft === 58 && econ() === 58));
    check('lmNativeServerNow: an anchor older than 30 s or a negative / non-finite age is not used',
        () => ctx.lmNativeServerNow(h, 5500 + 30001) === null && ctx.lmNativeServerNow(h, 5000) === null && ctx.lmNativeServerNow(h, NaN) === null && ctx.lmNativeServerNow(h, 5500 + 30000) === S * 1000 + 30000);
    check('BR countdown: another connection\'s anchor: the wall-clock estimate (fallback)', () => (wall -= 3600000, wall += 5000, h._connectSeq = 61, brRing(S + 60),
        ctx.lmNativeServerNow(h, mono) === null && h.battleRoyale.timeLeft === 55 && econ() === 55));
    check('BR countdown: no anchor (replay / private server): the wall-clock estimate', () => { const keep = h._lmServerClock; h._lmServerClock = null; brRing(S + 60); const ok = h.battleRoyale.timeLeft === 55 && econ() === 55; h._lmServerClock = keep; return ok; });
    /* each instance is judged by its own connection counter, the one its 242 handler stores:
     * the main client's _connectSeq, a Spect unit's connectionGeneration (a Spect has no _connectSeq) */
    const anchorOf = (g) => ({ generation: g, serverMs: 1000000, receivedMono: 100 });
    check('lmNativeServerNow: a Spect-shaped unit uses its connectionGeneration', () => {
        const sp = { connectionGeneration: 3, _lmServerClock: anchorOf(3) };
        const live = ctx.lmNativeServerNow(sp, 600) === 1000500;
        sp.connectionGeneration = 4;
        const next = ctx.lmNativeServerNow(sp, 600) === null;
        const sp0 = { connectionGeneration: 3, _lmServerClock: anchorOf(0) };
        return live && next && ctx.lmNativeServerNow(sp0, 600) === null;
    });
    check('lmNativeServerNow: the main client uses its _connectSeq (0 before the first connect)', () => {
        const m = { _connectSeq: 5, _lmServerClock: anchorOf(5) };
        const live = ctx.lmNativeServerNow(m, 600) === 1000500;
        const odd = { _connectSeq: 6, connectionGeneration: 5, _lmServerClock: anchorOf(5) };
        const fresh = { _lmServerClock: anchorOf(0) };
        return live && ctx.lmNativeServerNow(odd, 600) === null && ctx.lmNativeServerNow(fresh, 600) === 1000500 && ctx.lmNativeServerNow({}, 600) === null;
    });
    /* AP-04 replay: a world reset (seek, a new replay) drops the anchor; during playback the age is
     * the recording's time at the playback position (lmReplayClockMs), not the real time */
    const rsA = src.indexOf('function lmReplayResetWorld() {'), rsB = src.indexOf('window.lmReplayResetWorld = lmReplayResetWorld;', rsA);
    const rcA = src.indexOf('function lmReplayClockMs(lm) {'), rcB = src.indexOf('window.lmReplayClockMs = lmReplayClockMs;', rcA);
    check('lmReplayResetWorld and lmReplayClockMs found', () => rsA > 0 && rsB > rsA && rcA > 0 && rcB > rcA);
    vm.runInContext(src.slice(rsA, rsB) + '\n' + src.slice(rcA, rcB), ctx);
    ctx.application.flushData = () => { };
    check('replay reset: the 242 anchor is cleared (null), the next 242 makes a new one', () => {
        h._connectSeq = 62; h.handleMessage(pkt([242, ...u32(S)]));
        const had = !!h._lmServerClock; ctx.lmReplayResetWorld();
        const cleared = h._lmServerClock === null && ctx.lmNativeServerNow(h, mono) === null;
        h.handleMessage(pkt([242, ...u32(S)]));
        return had && cleared && h._lmServerClock && h._lmServerClock.generation === 62 && ctx.lmNativeServerNow(h, mono) === S * 1000;
    });
    /* a recording: packet i at i * 500 ms; the 242 is packet 2 (1000 ms) */
    const rec = []; rec._lm = { t: Array.from({ length: 40 }, (_, i) => i * 500) };
    ctx.RecordedProtocol = { k: rec };
    const liveWs = h.ws;
    h.ws = 'wss://imsolo.pro.replay:2000'; h.playingReplayServer = 'k'; h.playingReplayRecord = 0;
    ctx.lmReplayResetWorld();
    ctx._lmRpAt = 2; mono = 10000; h.handleMessage(pkt([242, ...u32(S)])); ctx._lmRpAt = -1;
    check('replay 242: anchored at the recording\'s time of its packet', () => h._lmServerClock.replayMs === 1000);
    check('replay countdown: 20 s of real time do not move it, 2 s of the recording do', () => {
        mono = 30000; ctx._lmRpAt = 6; brRing(S + 60); ctx._lmRpAt = -1;
        return h.battleRoyale.timeLeft === 58;
    });
    check('replay paused (no packet handled): the last handled packet\'s time, however much real time passes', () => {
        h.playingReplayRecord = 7; mono = 90000; /* packet 6 handled last: 3000 ms */
        return econ() === 58 && ctx.lmNativeServerNow(h, mono) === S * 1000 + 2000;
    });
    check('replay further on (a later packet, any speed): the recording\'s time decides (packet 14: 6 s after the 242)', () => {
        h.playingReplayRecord = 15; mono = 90001; /* packet 14: 7000 ms */
        return econ() === 54;
    });
    check('replay seek back before the 242: reset, no anchor, no native time', () => (ctx.lmReplayResetWorld(), h.playingReplayRecord = 1, ctx.lmNativeServerNow(h, mono) === null));
    check('replay without packet times: no native time (the caller\'s fallback), not real time', () => {
        ctx.lmReplayResetWorld(); delete rec._lm; ctx._lmRpAt = 2; h.handleMessage(pkt([242, ...u32(S)])); ctx._lmRpAt = 6;
        const r = ctx.lmNativeServerNow(h, mono + 1000); ctx._lmRpAt = -1;
        return h._lmServerClock.replayMs === null && r === null;
    });
    h.ws = liveWs; h.playingReplayServer = null; delete ctx.RecordedProtocol; h._lmServerClock = null;
    ctx.Date = RealDate;
}
/* AP-18: opcode 128 (client outdated): remembered on the connection, one toast per connection, no debug global */
{
    const errs = []; ctx.toastr.error = (t) => errs.push(t); ctx.consoleMsgLM = '';
    h._connectSeq = 70;
    check('128: client outdated recorded on this connection, one toast', () => (h.handleMessage(pkt([128])), h.handleMessage(pkt([128])),
        h._lmClientOutdated === 70 && errs.length === 1 && errs[0].indexOf('game2.disc.incompatible') > 0 && ctx.testobjectsOpcode128 === undefined));
    check('128 on the next connection: shown again', () => (h._connectSeq = 71, h.handleMessage(pkt([128])), h._lmClientOutdated === 71 && errs.length === 2));
}
/* AP-17: opcode 160 (friend position): one arrow, a cut record keeps it, a record without a nick clears it */
{
    const i16 = (v) => [v & 255, (v >> 8) & 255];
    const utf8 = (t) => [...Buffer.from(t, 'utf8'), 0];
    ctx.legendmod = h; h.vector = [[0, 0]]; h.vnr = 0; h.arrowFB = null; ctx.performance = { now: () => 1234 };
    let logged = 0; const log0 = ctx.console.log; ctx.console.log = (...a) => { if (String(a[0]).indexOf('opcode 160') >= 0) logged++; };
    check('160: position and nick', () => (h._connectSeq = 80, h.handleMessage(pkt([160, ...i16(-100), ...i16(250), ...utf8('Fr')])),
        h.arrowFB[0].visible && h.arrowFB[0].x === -100 && h.arrowFB[0].y === 250 && h.arrowFB[0].nick === 'Fr' && h.arrowFB[0].seenAt === 1234 && h.arrowFB[0].seq === 80));
    check('160: a new position without a nick clears the old nick', () => (h.handleMessage(pkt([160, ...i16(10), ...i16(20)])), h.arrowFB[0].x === 10 && h.arrowFB[0].nick === ''));
    check('160: a cut record (1-3 bytes) keeps the previous arrow', () => (h.handleMessage(pkt([160, ...i16(10), ...i16(20), ...utf8('A'), 5, 0, 7])), h.handleMessage(pkt([160, 1])),
        h.arrowFB[0].x === 10 && h.arrowFB[0].y === 20 && h.arrowFB[0].nick === ''));
    check('160: an empty packet keeps the previous arrow', () => (h.handleMessage(pkt([160])), h.arrowFB[0].x === 10));
    check('160: the raw bytes are not logged outside the protocol audit', () => logged === 0);
    /* a nick without its terminator is a cut packet: the previous position and nick stay */
    const inv = {}; ctx.lmCounters = { inc: (k) => { inv[k] = (inv[k] || 0) + 1; } };
    check('160: an unterminated nick keeps the previous arrow and is counted invalid', () => {
        h.handleMessage(pkt([160, ...i16(1), ...i16(2), ...utf8('A')]));
        const set = h.arrowFB[0].x === 1 && h.arrowFB[0].y === 2 && h.arrowFB[0].nick === 'A' && h.arrowFB[0].visible === true;
        h.handleMessage(pkt([160, 3, 0, 4, 0, 66]));
        return set && h.arrowFB[0].x === 1 && h.arrowFB[0].y === 2 && h.arrowFB[0].nick === 'A' && h.arrowFB[0].visible === true && inv.invalidPackets === 1;
    });
    /* AP-23: with the protocol audit on the opcode is counted (aggregate), its bytes never logged */
    const allLogs = []; ctx.console.log = (...a) => allLogs.push(a.join(' '));
    const audited = []; ctx._lmProtocolAuditEnabled = true; ctx.lmProtocolAudit = { add: (lm, kind, op, n) => audited.push(kind + ':' + op + ':' + n) };
    check('160 with the protocol audit on: counted, nothing logged (no friend position bytes)', () => (h.handleMessage(pkt([160, ...i16(7), ...i16(8), ...utf8('Fr')])),
        audited.length === 1 && audited[0] === 'raw:160:8' && allLogs.length === 0 && h.arrowFB[0].x === 7 && h.arrowFB[0].nick === 'Fr'));
    delete ctx._lmProtocolAuditEnabled; delete ctx.lmProtocolAudit; delete ctx.lmCounters;
    ctx.console.log = log0;
}
/* AP-16: opcode 50 (teams pie): agar.io's 7-byte records keep their R, G, B (agario.core.wasm reads
 * float32 + u8 R, G, B); 4-byte records have no colours; a cut packet keeps the previous pie */
{
    const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const f32 = (v) => [...new Uint8Array(new Float32Array([v]).buffer)];
    check('50: 7-byte records: shares and rgb() colours in wire order', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.25), 200, 10, 30, ...f32(0.75), 1, 2, 3])),
        h.pieChart.length === 2 && h.pieChart[0] === 0.25 && h.pieChartRgb[0] === 'rgb(200,10,30)' && h.pieChartRgb[1] === 'rgb(1,2,3)' && h._lmPieRgbOf === h.pieChart));
    const prev = h.pieChart;
    check('50: cut inside the records keeps the previous pie and colours', () => (h.handleMessage(pkt([50, ...u32(3), ...f32(0.5), 1, 2, 3, ...f32(0.5)])), h.handleMessage(pkt([50, 1, 0])),
        h.pieChart === prev && h.pieChartRgb[0] === 'rgb(200,10,30)'));
    check('50: 4-byte records (private servers): shares, no colours (legacy fallback)', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.4), ...f32(0.6)])),
        h.pieChart.length === 2 && Math.abs(h.pieChart[1] - 0.6) < 1e-6 && h.pieChartRgb === null));
    /* the layout comes from the protocol family, not from the length alone: official agar.io live
     * takes exactly count * 7 bytes; other servers and replays exactly count * 7 or count * 4 */
    const inv = {}; ctx.lmCounters = { inc: (k) => { inv[k] = (inv[k] || 0) + 1; } };
    const ws0 = h.ws, type0 = h.serverType;
    const seven = () => pkt([50, ...u32(2), ...f32(0.25), 200, 10, 30, ...f32(0.75), 1, 2, 3]);
    const kept = (p, rgb) => h.pieChart === p && h.pieChartRgb === rgb;
    h.serverType = 'agario'; h.ws = 'wss://live-arena-abc.agar.io:443';
    check('50 official: exact 7-byte records give the colours', () => (h.handleMessage(seven()),
        h.pieChart.length === 2 && h.pieChartRgb[0] === 'rgb(200,10,30)' && h.pieChartRgb[1] === 'rgb(1,2,3)'));
    let p = h.pieChart, rgb = h.pieChartRgb;
    check('50 official: a truncated 7-byte record is rejected, the previous pie kept, counted', () => (h.handleMessage(pkt([50, 1, 0, 0, 0, 0, 0, 128, 63, 1, 2])),
        kept(p, rgb) && inv.invalidPackets === 1));
    check('50 official live: 4-byte records are rejected (previous pie kept)', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.4), ...f32(0.6)])), kept(p, rgb) && inv.invalidPackets === 2));
    check('50 official: trailing bytes after the records are rejected', () => (h.handleMessage(pkt([50, ...u32(1), ...f32(1), 1, 2, 3, 9])), kept(p, rgb) && inv.invalidPackets === 3));
    check('50 official: no teams (count 0, nothing after) is an empty pie', () => (h.handleMessage(pkt([50, ...u32(0)])), h.pieChart.length === 0 && h.pieChartRgb === null));
    h.handleMessage(seven()); p = h.pieChart; rgb = h.pieChartRgb;
    h.serverType = 'private'; h.ws = 'wss://example.tld:443';
    check('50 private server: 4-byte records are the legacy layout', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.4), ...f32(0.6)])),
        h.pieChart.length === 2 && Math.abs(h.pieChart[0] - 0.4) < 1e-6 && h.pieChartRgb === null));
    p = h.pieChart; rgb = h.pieChartRgb;
    check('50 private server: the truncated 7-byte record is not taken as 4-byte records', () => (h.handleMessage(pkt([50, 1, 0, 0, 0, 0, 0, 128, 63, 1, 2])), kept(p, rgb) && inv.invalidPackets === 4));
    check('50 private server: trailing bytes after 4-byte records are rejected', () => (h.handleMessage(pkt([50, ...u32(1), ...f32(1), 9])), kept(p, rgb) && inv.invalidPackets === 5));
    check('50 private server: exact 7-byte records give the colours', () => (h.handleMessage(seven()), h.pieChartRgb && h.pieChartRgb[1] === 'rgb(1,2,3)'));
    /* an older official recording may hold 4-byte records: in a replay the exact-match rule */
    h.serverType = 'agario'; h.ws = 'wss://imsolo.pro.replay:2000';
    check('50 replay of an official recording: 4-byte records accepted (legacy)', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.4), ...f32(0.6)])),
        h.pieChart.length === 2 && h.pieChartRgb === null));
    p = h.pieChart; rgb = h.pieChartRgb;
    check('50 replay: a truncated record is still rejected', () => (h.handleMessage(pkt([50, 1, 0, 0, 0, 0, 0, 128, 63, 1, 2])), kept(p, rgb) && inv.invalidPackets === 6));
    check('50 replay: 7-byte records give the colours', () => (h.handleMessage(seven()), h.pieChartRgb && h.pieChartRgb[0] === 'rgb(200,10,30)'));
    /* an Expanding Land server (the beacon) on an agar.io-looking type: not the official layout rule */
    h.ws = 'wss://example.tld:443'; h.isLegendWorld = true;
    check('50 Expanding Land (isLegendWorld): 4-byte records accepted', () => (h.handleMessage(pkt([50, ...u32(1), ...f32(1)])), h.pieChart.length === 1 && h.pieChartRgb === null));
    delete h.isLegendWorld; h.ws = ws0; h.serverType = type0; delete ctx.lmCounters;
}
/* AP-01: a compressed 102 message still inflating when Replay Studio resets the world
 * (lmReplayResetWorld) is dropped, counted as obsoleteAsyncProto */
{
    const mA = src.indexOf('        onMobileData: function (msg) {'), mB = src.indexOf('        unpackageMessage: function (r) {', mA);
    const scA = src.indexOf('        _lmProtoStillCurrent('), scB = scA >= 0 ? src.indexOf('\n        },', scA) + 10 : -1;
    const scSrc = scA >= 0 && scB > scA ? ',\n' + src.slice(scA, scB).replace(/,\s*$/, '') : '';
    const acA = src.indexOf('        _lmAccountResponseContext() {'), acB = src.indexOf('\n        },', acA) + 10;
    const acSrc = acA >= 0 && acB > acA ? ',\n' + src.slice(acA, acB).replace(/,\s*$/, '') : '';
    const rA = src.indexOf('function lmReplayResetWorld() {'), rB = src.indexOf('window.lmReplayResetWorld = lmReplayResetWorld;', rA);
    check('onMobileData and lmReplayResetWorld found', () => mA > 0 && mB > mA && rA > 0 && rB > rA);
    const om = vm.runInContext('({' + src.slice(mA, mB).replace(/,\s*$/, '') + scSrc + acSrc + '})', ctx);
    vm.runInContext(src.slice(rA, rB), ctx);
    const counts = {}; ctx.lmCounters = { inc: (k) => { counts[k] = (counts[k] || 0) + 1; } };
    ctx.application.flushData = () => { };
    let resolveInflate;
    ctx.decodeMobileData = () => ({ compressedData: [1] });
    ctx.decodeCompressedMobileData = () => new Promise((r) => { resolveInflate = r; });
    const got = [];
    const lmA = Object.assign({ _connectSeq: 90, socket: {}, unpackageMessage: (r) => got.push(r) }, om);
    const drive = async (reset) => {
        lmA.onMobileData(new ArrayBuffer(2));
        if (reset) { ctx.legendmod = lmA; ctx.lmReplayResetWorld(); }
        resolveInflate({ type: 1 }); await new Promise((r) => setTimeout(r, 0));
    };
    (async () => {
        await drive(false);
        check('102 inflate without a reset: handled', () => got.length === 1 && !counts.obsoleteAsyncProto);
        await drive(true);
        check('102 inflate across a replay world reset: dropped and counted', () => got.length === 1 && counts.obsoleteAsyncProto === 1 && lmA._lmProtoEpoch === 1);
        await drive(false);
        check('102 inflate after the reset (new epoch): handled', () => got.length === 2 && counts.obsoleteAsyncProto === 1);
        const previousMaster = ctx.master, previousAuth = ctx._lwAuth;
        ctx.master = { authGeneration: 1 };
        ctx._lwAuth = { attemptId: 1 };
        const before = got.length;
        const accountDrive = async (type, change) => {
            lmA.onMobileData(new ArrayBuffer(2));
            if (change) change();
            resolveInflate({ type });
            await new Promise(r => setTimeout(r, 0));
        };
        await accountDrive(75, () => { lmA._lmAccountResponseEpoch = 1; });
        check('102 inflate: old wallet update discarded after account reset', () => got.length === before && counts.obsoleteAsyncProto === 2);
        await accountDrive(11, () => { ctx.master.authGeneration++; });
        check('102 inflate: old login response discarded after auth generation changes', () => got.length === before && counts.obsoleteAsyncProto === 3);
        await accountDrive(147, () => { ctx._lwAuth.attemptId++; });
        check('102 inflate: old friend update discarded after auth attempt changes', () => got.length === before && counts.obsoleteAsyncProto === 4);
        await accountDrive(62, () => { ctx.master.authGeneration++; });
        check('102 inflate: mixed gameplay message still processed after account transition', () => got.length === before + 1);
        await accountDrive(131);
        check('102 inflate: current account response accepted', () => got.length === before + 2 && got.at(-1).uncompressedData.type === 131);
        ctx.master = previousMaster; ctx._lwAuth = previousAuth;
        delete ctx.lmCounters;
        _lmPacketsRest();
    })();
}
function _lmPacketsRest() {
check('no uncaught errors logged', () => !warns.some(w => w.startsWith('ERROR')));

/* FB friend lookup (_lmFbFriend): the same entry as list.find(e => e.id === id), from an index */
{
    const a = src.indexOf('var _lmFbIdx = '), b = src.indexOf('\n}', src.indexOf('function _lmFbFriend(', a));
    check('FB friend index found', () => a > 0 && b > a);
    vm.runInContext(src.slice(a, b + 2), ctx);
    const F = ctx._lmFbFriend;
    const find = (list, id) => list.find((e) => e.id === id);
    let same = true, seed = 7;
    const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const ids = [0, 1, 2, 3, 7, 4294967295, 'isPlayer', undefined, NaN, -0];
    for (let round = 0; round < 300 && same; round++) {
        const list = [];
        for (let i = rnd(8); i > 0; i--) list.push({ id: ids[rnd(ids.length)], fbId: 'f' + round + '_' + i });
        for (const id of ids) if (F(list, id) !== find(list, id)) same = false;
        list.push({ id: 3, fbId: 'late' }); /* the list grew (opcode 5 pushes one by one) */
        for (const id of ids) if (F(list, id) !== find(list, id)) same = false;
        list.length = 0; /* a reset empties it in place */
        if (F(list, 3) !== undefined) same = false;
    }
    check('FB friend index: same first match as find (duplicates, undefined, NaN, -0, growth, reset)', () => same);
    /* through the handler: opcode 5 lists friend 7, the leaderboard names it with its fbId */
    ctx.LM = h;
    h.handleMessage(pkt([5, 7, 0, 0, 0, 120, 0]));
    h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
    check('FB friend on the leaderboard', () => h.fbOnline.length === 1 && h.leaderboard[0].isFBFriend === 'x');
    h.handleMessage(pkt([5]));
    h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
    check('FB friends list replaced: the old friend is not found', () => h.fbOnline.length === 0 && h.leaderboard[0].isFBFriend === false);
}
/* The ghost list (69) and the board (53 / 49) through the real handler: the rows of the list are the
 * board's in effect when it came (lmGhostRowLevel: 1 no board since, 2 the next board shows the row
 * there too, 0 not known), whatever order the two packets come in */
{
    ctx.legendmod = { vector: [[0, 0]], vnr: 0 };
    Object.assign(h, { isInView: () => true, calculatebgpi: () => 4, translateX: (x) => x, translateY: (y) => y });
    const lb = (...rows) => pkt([53].concat(...rows.map((r) => (r === 'me' ? [8] : [2].concat(Array.from(r, (ch) => ch.charCodeAt(0)), [0])))));
    const g69 = (n) => { const b = [69, n & 255, n >> 8]; for (let i = 0; i < n; i++) b.push(i, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 0); return pkt(b); };
    const lv = () => [0, 1].map((i) => ctx.lmGhostRowLevel(h, i)).join('');
    const run = (seq, ...steps) => { h._connectSeq = seq; h._lmLbConn = undefined; h._lmGhostRows = null; for (const p of steps) { if (typeof p === 'number') h._connectSeq = p; else h.handleMessage(p); } return lv(); };
    check('ghost rows: board then list: the board\'s rows, no board since (1)', () => run(20, lb('a', 'b'), g69(2)) === '11' && h._lmGhostRows === h.leaderboard && h.ghostCells.length === 2);
    check('ghost rows: the next board shows the same order: bracketed (2)', () => run(21, lb('a', 'b'), g69(2), lb('a', 'b')) === '22');
    check('ghost rows: the next board reorders them: each ghost one of two players (3), the old rows kept for the list', () => run(22, lb('a', 'b'), g69(2), lb('b', 'a')) === '33' && h._lmGhostRows[0].nick === 'a' && h._lmGhostRowsNext[0].nick === 'b');
    check('ghost rows: my row moves up in the next board: one of two (3: my mark a hypothesis only)', () => run(23, lb('b', 'me'), g69(2), lb('me', 'b')) === '33');
    check('ghost rows: the list before any board of this connection: not known, a board after it neither', () => run(24, g69(2)) === '00' && lv() === '00' && (h.handleMessage(lb('a', 'b')), lv()) === '00');
    check('ghost rows: a new list after that board: its rows (1)', () => (h.handleMessage(g69(2)), lv()) === '11');
    check('ghost rows: a list longer than the board: not known', () => run(25, lb('a'), g69(2)) === '00');
    check('ghost rows: an empty board, a list of one: not known; an empty list: no rows needed', () => run(26, lb(), g69(1)) === '00' && (h.handleMessage(g69(0)), h.ghostCells.length === 0));
    check('ghost rows: a board longer than the list (the player count): the list\'s rows (1, then 2)', () => run(27, lb('a', 'b', 'c'), g69(2)) === '11' && (h.handleMessage(lb('a', 'b', 'x')), lv()) === '22');
    check('ghost rows: a board cut short after the list (one we could not read): not known until the next list',
        () => run(28, lb('a', 'b'), g69(2), pkt([53, 6, 98, 0, 7, 0])) === '00' && (h.handleMessage(lb('a', 'b')), lv()) === '00' && (h.handleMessage(g69(2)), lv()) === '11');
    check('ghost rows: a cut list keeps the list and its rows', () => run(29, lb('a', 'b'), g69(2), pkt([69, 2, 0, 1])) === '11' && h.ghostCells.length === 2);
    check('ghost rows: reconnect (a new connection number): the old list\'s rows not known', () => run(30, lb('a', 'b'), g69(2), 31) === '00');
    check('ghost rows: the board of the old connection, a list of the new one: not known', () => run(32, lb('a', 'b'), 33, g69(2)) === '00');
    check('ghost rows: private board (49) then list: its rows (1)', () => run(34, pkt([49, 2, 0, 0, 0, 0, 0, 0, 0, 97, 0, 1, 0, 0, 0, 98, 0]), g69(2)) === '11' && h.leaderboard[1].id === 'isPlayer');
    /* REVISED 2026-11-28 (FM-02): who a ghost is shown as (label, skin, a row's mass, a click on it):
     * lmGhostName / lmGhostIsRow, the list's own rows at the levels the matcher trusts (1, 2), never
     * the current board's row of its rank; '-' not known (the generic ghost) */
    const names = () => [0, 1].map((i) => { const n = ctx.lmGhostName(h, i); return n === null ? '-' : n; }).join('');
    const isRow = () => [0, 1].map((i) => (ctx.lmGhostIsRow(h, i, h.leaderboard[i]) ? 1 : 0)).join('');
    check('ghost names: board a b then list: a, b; each the current board\'s row', () => (run(40, lb('a', 'b'), g69(2)), names() === 'ab' && isRow() === '11'));
    check('ghost names: the next board alike (bracketed): a, b kept', () => (run(41, lb('a', 'b'), g69(2), lb('a', 'b')), names() === 'ab' && isRow() === '11'));
    check('ghost names: the next board swaps them: neither ghost named (not b at ghost 0), neither row given another\'s ghost',
        () => (run(42, lb('a', 'b'), g69(2), lb('b', 'a')), names() === '--' && isRow() === '00'));
    check('ghost names: bracketed, then a later board swaps them: names stay a, b (not flipped to the new order), the rows are not theirs',
        () => (run(43, lb('a', 'b'), g69(2), lb('a', 'b'), lb('b', 'a')), names() === 'ab' && isRow() === '00'));
    check('ghost names: an unnamed row: \'\' (no label, no skin), not the generic ghost', () => (run(44, pkt([53, 2, 97, 0, 0]), g69(2)), names() === 'a'));
    check('ghost names: a board cut short after the list: not known', () => (run(45, lb('a', 'b'), g69(2), pkt([53, 6, 98, 0, 7, 0])), names() === '--' && isRow() === '00'));
    check('ghost names: a list longer than the board: not known', () => (run(46, lb('a'), g69(2)), names() === '--'));
    check('ghost names: reconnect: the old list\'s names not reused', () => (run(47, lb('a', 'b'), g69(2), 48), names() === '--' && isRow() === '00'));
    check('ghost names: the old connection\'s board, a list of the new one: not known', () => (run(49, lb('a', 'b'), 50, g69(2)), names() === '--'));
    check('ghost of a row: the swapped board\'s rows are not found in the list (-2: maybe, held), the bracketed one\'s are',
        () => (run(51, lb('a', 'b'), g69(2), lb('b', 'a')), ctx.lmGhostOfRow(h, h.leaderboard[0], 0) === -2) && (run(52, lb('a', 'b'), g69(2), lb('a', 'b')), ctx.lmGhostOfRow(h, { nick: 'b', id: 0 }, 0) === 1 && ctx.lmGhostOfRow(h, { nick: 'z', id: 0 }, 0) === -1));
}
/* Idea 01 2.1: each board row keeps the id as sent (wireId, hasWireId: flag 4, 0 included) beside id,
 * which the own row still replaces with 'isPlayer'; no flag 4, no wire id; a cut board keeps the old rows */
{
    const row0 = () => h.leaderboard[0];
    const wire = (r) => r && r.wireId + '/' + r.hasWireId;
    check('wire id: flag 4 kept as wireId beside id', () => (h.handleMessage(pkt([53, 6, 97, 0, 7, 1, 0, 0])), row0().id === 263 && wire(row0()) === '263/true'));
    check('wire id: a sent 0 is an id (hasWireId)', () => (h.handleMessage(pkt([53, 6, 97, 0, 0, 0, 0, 0])), row0().id === 0 && wire(row0()) === '0/true'));
    check('wire id: no flag 4, none (0, hasWireId false)', () => (h.handleMessage(pkt([53, 2, 97, 0])), row0().id === 0 && wire(row0()) === '0/false'));
    check('wire id: the own row keeps id \'isPlayer\' and its wire id', () => (h.handleMessage(pkt([53, 12, 9, 0, 0, 0, 6, 98, 0, 4, 0, 0, 0])),
        row0().id === 'isPlayer' && row0().nick === 'me' && wire(row0()) === '9/true' && h.playerPosition === 1 && h.leaderboard[1].id === 4 && wire(h.leaderboard[1]) === '4/true'));
    check('wire id: an own row without flag 4 has none', () => (h.handleMessage(pkt([53, 8])), row0().id === 'isPlayer' && wire(row0()) === '0/false'));
    check('wire id: raw 54 after its header', () => (h.handleMessage(pkt([54, 5, 0, 6, 97, 0, 3, 0, 0, 0])), h.leaderboard.length === 1 && row0().nick === 'a' && wire(row0()) === '3/true'));
    h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
    const kept = h.leaderboard;
    check('wire id: a cut board keeps the previous rows with their wire ids', () => (h.handleMessage(pkt([53, 6, 97, 0, 5, 0, 0, 0, 6, 98, 0, 1, 0])),
        h.leaderboard === kept && wire(row0()) === '7/true' && row0().id === 7));
    const dl = { serverType: h.serverType, playerCellIDs: h.playerCellIDs, indexedCells: h.indexedCells };
    Object.assign(h, { serverType: 'deltio', playerCellIDs: [1], indexedCells: { 1: { accID: 5 } } });
    check('wire id: delt.io own row (its account id): id \'isPlayer\', wireId the account id', () => (h.handleMessage(pkt([53, 6, 98, 0, 5, 0, 0, 0, 6, 99, 0, 6, 0, 0, 0])),
        row0().id === 'isPlayer' && wire(row0()) === '5/true' && h.leaderboard[1].id === 6 && wire(h.leaderboard[1]) === '6/true'));
    Object.assign(h, dl);
    /* with the inventory on: a whole raw 54 reports its header beside the board; a 53 or a cut 54 not */
    const seen = []; ctx._lmProtocolAuditEnabled = true;
    ctx.lmProtocolAudit = { add() { }, lb54(lm, v) { seen.push('h' + v); }, lb54Board(lm, v, n, own, fr) { seen.push([lm === h, v, n, own, fr].join()); } };
    /* the friends of opcode 5 (fbOnline) are not the board's flag-16 rows */
    const fb0 = h.fbOnline; h.fbOnline = [{ id: 99 }];
    h.handleMessage(pkt([54, 2, 0, 22, 97, 0, 7, 0, 0, 0, 30, 98, 0, 9, 0, 0, 0]));
    h.fbOnline = fb0;
    h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
    h.handleMessage(pkt([54, 3, 0, 6, 97, 0, 7, 0]));
    check('54 with the inventory on: header, then rows / own row / flag-16 friends of the whole board only', () => seen.join(' ') === 'h2 true,2,2,2,2 h3', seen.join(' '));
    /* 69: each record's last byte with its rank and its decoded ghost, after the whole list was checked */
    const gb = []; ctx.lmProtocolAudit.ghostByte = (lm, v, k, g) => gb.push([lm === h, v, k, g === h.ghostCells[k]].join());
    h.handleMessage(pkt([69, 2, 0, 1, 0, 0, 0, 2, 0, 0, 0, 100, 0, 0, 0, 0xa5, 3, 0, 0, 0, 4, 0, 0, 0, 50, 0, 0, 0, 0x3c]));
    h.handleMessage(pkt([69, 2, 0, 1, 0, 0, 0, 2, 0, 0, 0, 100, 0, 0, 0, 0xa5]));
    check('69 with the inventory on: last byte, rank and ghost per record of a whole list only', () => gb.join(' ') === 'true,165,0,true true,60,1,true');
    delete ctx._lmProtocolAuditEnabled; delete ctx.lmProtocolAudit;
}
/* #51: opcode 5 parses into temp records before committing, rejects truncated/empty fbId, skips
 * undefinedfacebookskin, defers skin load until resolved, and guards duplicate nicknames */
{
    const loads = [];
    const oldMap = ctx.application.customSkinsMap, oldCache = ctx.application.customSkinsCache, oldLoad = ctx.application.loadSkin;
    const oldLb = h.leaderboard, oldFb = h.fbOnline, oldLm = ctx.LM;
    ctx.LM = h;
    ctx.application.customSkinsMap = {}; ctx.application.customSkinsCache = {};
    ctx.application.loadSkin = (c, u, t) => loads.push([u, t]);
    h.leaderboard = [];
    h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0])); // unknown id 7, fbId "123"
    const unknownOk = h.fbOnline.length === 1 && !('undefinedfacebookskin' in ctx.application.customSkinsMap) && loads.length === 0;
    // Deferred resolution via opcode 53 maps nick once unambiguous
    h.handleMessage(pkt([53, 6, 65, 108, 101, 120, 0, 7, 0, 0, 0])); // "Alex", id 7
    const deferredOk = ctx.application.customSkinsMap['Alexfacebookskin'] === 'https://graph.facebook.com/123/picture?type=square&width=720&height=720' && loads.length === 1;
    // Truncated packets keep previous valid fbOnline and skin mapping
    h.handleMessage(pkt([5, 9, 0, 0, 0, 52, 53])); // unterminated fbId
    const cutTermOk = h.fbOnline.length === 1 && h.fbOnline[0].id === 7 && ctx.application.customSkinsMap['Alexfacebookskin'];
    h.handleMessage(pkt([5, 9, 0, 0, 0, 52, 0, 1, 2])); // trailing <4 id bytes
    const cutTailOk = h.fbOnline.length === 1 && h.fbOnline[0].id === 7;
    h.handleMessage(pkt([5, 9, 0, 0, 0, 0])); // empty fbId
    const emptyFbOk = h.fbOnline.length === 1 && h.fbOnline[0].id === 7;
    // Duplicate leaderboard nicks avoid colliding customSkinsMap[nick + "facebookskin"]
    h.leaderboard = [{ id: 7, nick: 'Alex' }, { id: 8, nick: 'Alex' }];
    h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
    const dupCleared = !('Alexfacebookskin' in ctx.application.customSkinsMap);
    // Prototype-key nicknames (and normal): unique friend maps & loads once, duplicate suppresses, empty op5 removes
    const expectedUrl = 'https://graph.facebook.com/123/picture?type=square&width=720&height=720';
    let protoKeysOk = true;
    for (const nick of ['Alex', 'constructor', '__proto__', 'toString', 'hasOwnProperty']) {
        const nb = Array.from(Buffer.from(nick, 'utf8'));
        const k = nick + 'facebookskin';
        ctx.application.customSkinsMap = {};
        loads.length = 0;
        h.fbOnline = [];
        h.leaderboard = [{ id: 7, nick }];
        h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
        h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
        if (ctx.application.customSkinsMap[k] !== expectedUrl || loads.length !== 1) protoKeysOk = false;
        h.handleMessage(pkt([5]));
        if ((k in ctx.application.customSkinsMap) || h.fbOnline.length !== 0) protoKeysOk = false;
        // Deferred resolution via op53 then op53 duplicate suppression
        loads.length = 0;
        h.leaderboard = [];
        h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
        h.handleMessage(pkt([53, 6, ...nb, 0, 7, 0, 0, 0]));
        if (ctx.application.customSkinsMap[k] !== expectedUrl || loads.length !== 1) protoKeysOk = false;
        h.handleMessage(pkt([53, 6, ...nb, 0, 7, 0, 0, 0, 6, ...nb, 0, 8, 0, 0, 0]));
        if (k in ctx.application.customSkinsMap) protoKeysOk = false;
        // Opcode 5 duplicate suppression for same nick
        h.leaderboard = [{ id: 7, nick }, { id: 8, nick }];
        h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
        if (k in ctx.application.customSkinsMap) protoKeysOk = false;
    }
    ctx.application.customSkinsMap = oldMap; ctx.application.customSkinsCache = oldCache; ctx.application.loadSkin = oldLoad;
    h.leaderboard = oldLb; h.fbOnline = oldFb; ctx.LM = oldLm;
    check('#51: op5/53 defer skin load, avoid undefinedfacebookskin, keep valid state on truncation, guard duplicate and prototype-key nicks',
        () => unknownOk && deferredOk && cutTermOk && cutTailOk && emptyFbOk && dupCleared && protoKeysOk);
}
/* #50: opcode 17 validates finite x, y and positive finite scale before mutating camera fields */
{
    const camPkt = (x, y, sc) => {
        const b = new ArrayBuffer(13), d = new DataView(b);
        d.setUint8(0, 17); d.setFloat32(1, x, true); d.setFloat32(5, y, true); d.setFloat32(9, sc, true);
        return d;
    };
    const oldLm = ctx.legendmod, oldTx = h.translateX, oldTy = h.translateY, oldFr = h._lmMbFramed;
    const snap = () => [h.viewX, h.viewXTrue, h.viewY, h.viewYTrue, h.scale];
    ctx.legendmod = { vector: [[0, 0]], vnr: 0 };
    h.translateX = (v) => v; h.translateY = (v) => v; h._lmMbFramed = false;
    h.handleMessage(camPkt(100, -200, 0.5));
    const baseOk = snap().join(',') === '100,100,-200,-200,0.5';
    let unframedClean = true;
    for (const bad of [[NaN, 1, 1], [1, Infinity, 1], [1, 2, 0], [1, 2, -0.5], [1, 2, NaN], [1, 2, Infinity]]) {
        h.handleMessage(camPkt(bad[0], bad[1], bad[2]));
        if (snap().join(',') !== '100,100,-200,-200,0.5') unframedClean = false;
    }
    h._lmMbFramed = true;
    h.handleMessage(camPkt(999, NaN, 0.25));
    const framedClean = snap().join(',') === '100,100,-200,-200,0.5';
    h.handleMessage(camPkt(300, 400, 0.25));
    const framedValid = snap().join(',') === '100,300,-200,400,0.25';
    ctx.legendmod = oldLm; h.translateX = oldTx; h.translateY = oldTy; h._lmMbFramed = oldFr;
    check('#50: op17 rejects NaN/Infinity/non-positive scale atomically on unframed and framed paths', () => baseOk && unframedClean && framedClean && framedValid);
}
/* #54: private leaderboard opcode 49 preserves already-decoded UTF-8 strings and leading {skin} prefix */
{
    const reg = [];
    const oldCore = ctx.core, oldMap = ctx.application.customSkinsMap, oldSt = h.serverType;
    ctx.core = { registerSkin: (n, b, u) => reg.push([n, u]) };
    ctx.application.customSkinsMap = {}; h.serverType = 'private';
    const utf8 = (s) => [...Buffer.from(s, 'utf8'), 0];
    const row = (me, n) => [me ? 1 : 0, 0, 0, 0, ...utf8(n)];
    const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    h.handleMessage(pkt([49, ...u32(5), ...row(0, 'Ã©'), ...row(0, 'Δημήτρης'), ...row(0, '😀'), ...row(0, 'a}b'), ...row(1, '{hero}Alice}2')]));
    const nicks = h.leaderboard.map((r) => r.nick);
    const botKey = ctx.application.customSkinsMap["Alice}2's imsolo.pro bot"];
    ctx.core = oldCore; ctx.application.customSkinsMap = oldMap; h.serverType = oldSt;
    check('#54: op49 keeps UTF-8 nicknames intact (no double-decode) and strips only leading {skin}',
        () => JSON.stringify(nicks) === JSON.stringify(['Ã©', 'Δημήτρης', '😀', 'a}b', 'Alice}2']) &&
            reg.length === 1 && reg[0][0] === 'Alice}2' && botKey === 'https://dkyriak.github.io/imsolo/hero.png');
}
/* #56 & #57: opcode 102 bounds envelope varint/nested length and slices within DataView byteLength/byteOffset */
{
    const oldOm = h.onMobileData, oldLm = ctx.LM, oldUid = ctx.agarioUID, oldTo = ctx.testobjects, oldTo2 = ctx.testobjects2;
    const oldFind = ctx.application.findOwnedVanillaSkin;
    const hadCallCoin = Object.prototype.hasOwnProperty.call(ctx, 'callEveryFullHourCoinDig');
    const oldCallCoin = ctx.callEveryFullHourCoinDig;
    const oldSync = ctx.syncProfileTabUI;
    const hadUidCtrl = Object.prototype.hasOwnProperty.call(ctx, 'UIDcontroller');
    const oldUidCtrl = ctx.UIDcontroller;
    const oldLvlBar = ctx.setLevelProgressBar;
    h.onMobileData = () => { };
    ctx.LM = h; ctx.application.findOwnedVanillaSkin = () => { };
    ctx.callEveryFullHourCoinDig = true; ctx.syncProfileTabUI = () => { };
    ctx.UIDcontroller = false; ctx.setLevelProgressBar = () => { };
    // Huge backing buffer (>1000B) with short inner view: must never run raw fallback or leak outer poison
    const big = new Uint8Array(1200).fill(0x20);
    const poison = Buffer.from('google$BADOUTERUID_12345678\u0012ABC\u0018(', 'utf8');
    big.set(poison, 0); big.set(poison, 900);
    const shortType11 = [102, 8, 1, 18, 2, 8, 11];
    big.set(shortType11, 128);
    ctx.agarioUID = undefined; ctx.testobjects = undefined; ctx.testobjects2 = undefined;
    h.handleMessage(new DataView(big.buffer, 128, shortType11.length));
    const shortOk = ctx.agarioUID === undefined && ctx.testobjects === undefined;
    // Malformed envelopes: 0-len nested + trailing [8,11], truncated varint, overflow 5-byte varint, nested len > view
    const badEnvs = [
        [102, 8, 1, 18, 0, 8, 11],
        [102, 8, 0x80],
        [102, 8, 1, 18, 6, 8, 0x80, 0x80, 0x80, 0x80, 0x10],
        [102, 8, 1, 18, 250, 2, 8, 11]
    ];
    let envOk = true;
    for (const seq of badEnvs) {
        const b = new Uint8Array(1200).fill(0x20);
        b.set(poison, 0); b.set(seq, 128);
        b.set(poison, 160);
        h.handleMessage(new DataView(b.buffer, 128, 1050));
        if (ctx.agarioUID !== undefined || ctx.testobjects !== undefined) envOk = false;
    }
    // Valid >1000B offset subview must read only its own bytes and never write account identity from raw text.
    const largeBuf = new Uint8Array(1300).fill(0x20);
    largeBuf.set(poison, 0);
    const off = 100;
    const innerStr = Buffer.from('google$INNERUID_123456789\u0012999\u0018(', 'utf8');
    // Valid protobuf envelope: Data { contentType=1, uncompressedData (field 2) { type=11, field 3 length-delimited payload } }
    const innerLen = 2 + 2 + innerStr.length; // [8,11] + [26, innerStr.length] + innerStr
    const hdr = [102, 8, 1, 18, innerLen, 8, 11, 26, innerStr.length];
    largeBuf.set(hdr, off);
    largeBuf.set(innerStr, off + hdr.length);
    ctx.agarioUID = 'decoded-authoritative-uid';
    h.handleMessage(new DataView(largeBuf.buffer, off, 1050));
    const sliceOk = ctx.agarioUID === 'decoded-authoritative-uid' && String(ctx.testobjects2 || '').includes('INNERUID') && !String(ctx.testobjects2 || '').includes('BADOUTERUID');
    h.onMobileData = oldOm; ctx.LM = oldLm; ctx.agarioUID = oldUid; ctx.testobjects = oldTo; ctx.testobjects2 = oldTo2;
    ctx.application.findOwnedVanillaSkin = oldFind; ctx.syncProfileTabUI = oldSync;
    if (hadUidCtrl) ctx.UIDcontroller = oldUidCtrl; else delete ctx.UIDcontroller;
    ctx.setLevelProgressBar = oldLvlBar;
    if (hadCallCoin) ctx.callEveryFullHourCoinDig = oldCallCoin; else delete ctx.callEveryFullHourCoinDig;
    check('#56/#57: op102 bounds envelope varint/nested length and slices raw extraction to DataView bounds', () => shortOk && envOk && sliceOk);
}
/* #81 CE-11: opcode 241 slices key bytes to DataView bounds and distinguishes rx241 vs keyFailed/keyReady */
{
    const prevNd = h._lmND, prevSeq = h._connectSeq, prevWs = h.ws, prevGen = h.generateClientKey, prevMaster = ctx.master;
    const prevInt = h.connectionIntegrity, prevSock = h.socket;
    const calls = [];
    h.ws = 'wss://live-arena-test.agar.io:443';
    h.connectionIntegrity = true;
    h.socket = { close() { calls.push('closed'); } };
    ctx.master = { login() { calls.push('login'); } };
    h._connectSeq = 91;
    h._lmND = { live: true, t0: 1, hidden: false, visAt: 0, msgAt: 0, wMsgAt: 0, seq: 91, openAt: 1, sent254: true, sent255: true, rx241: false, keyFailed: false, keyReady: false, worldApplied: false };
    const seenKeys = [];
    h.generateClientKey = (ws, keyBytes) => { seenKeys.push(Array.from(keyBytes)); return 0x12345678; };
    /* 16-byte backing buffer: view starts at byteOffset 4 with length 8 -> header(5 bytes: [241, pk32]) + key([65, 66, 67]); trailing poison 0x99 must NOT be included */
    const raw241 = new Uint8Array([0x88, 0x88, 0x88, 0x88, 241, 1, 2, 3, 4, 65, 66, 67, 0x99, 0x99, 0x99, 0x99]);
    h.handleMessage(new DataView(raw241.buffer, 4, 8));
    const subviewOk = seenKeys.length === 1 && seenKeys[0].join(',') === '65,66,67' &&
        h._lmND.rx241 === true && h._lmND.keyFailed === false && h._lmND.keyReady === true && calls.join(',') === 'login';
    /* Key generation failure still sets rx241=true alongside keyFailed=true, keyReady=false */
    h.generateClientKey = () => { throw new Error('bad key'); };
    h.handleMessage(pkt([241, 1, 2, 3, 4, 65]));
    const failOk = h._lmND.rx241 === true && h._lmND.keyFailed === true && h._lmND.keyReady === false && calls.includes('closed');
    h._lmND = prevNd; h._connectSeq = prevSeq; h.ws = prevWs; h.generateClientKey = prevGen; ctx.master = prevMaster;
    h.connectionIntegrity = prevInt; h.socket = prevSock;
    check('#81 CE-11: op241 respects DataView byteOffset/byteLength and separates rx241 vs keyFailed/keyReady', () => subviewOk && failOk);
}
/* #91 CV-03: spect.js updateCells registers skin-only (flags & 4), combined (flags & 12), excludes virus/food/ejected/:teams/truncated */
{
    const spSrc = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js')).replace(/\r\n/g, '\n');
    const uStart = spSrc.indexOf('    updateCells(view, offset) {');
    const retIdx = uStart >= 0 ? spSrc.indexOf('\n        return true;\n    }', uStart) : -1;
    const uEnd = retIdx >= 0 ? retIdx + '\n        return true;\n    }'.length : -1;
    const scCalls = [];
    const scLm = {
        gameMode: ':ffa', serverType: '', cells: [], foodMulti: [], viruses: [], indexedCells: {}, fbOnline: [], cellcolors: Object.create(null),
        rgb2Hex: (r, g, b) => '#' + [r, g, b].map((v) => (v + 256).toString(16).slice(1)).join(''),
        vanillaskins: (n, sk, c) => scCalls.push([n, sk, c])
    };
    const scCtx = {
        window: null, legendmod: scLm, defaultmapsettings: {}, defaultSettings: { foodColor: '#fff' }, application: { teamPlayers: [] },
        lmSpectIdx: () => ({ push: (a, v) => a.push(v) }),
        lmMbWorldPacket: () => { }, lmObsTrack: () => { }, lmObsVelocity: () => { },
        lmFoodTouch: () => { }, lmFoodAdd: () => { }, _lmFoodFeeds: () => false, lmMbApplyLook: () => { },
        legendmod1: function (id, x, y, size, color, food, virus) {
            Object.assign(this, { id, x, y, size, color, isFood: food, isVirus: virus, removeCell() { } });
        },
        console, performance: { now: () => 0 }, Math, Date, Map, Set, Array, String, Number, DataView, RangeError, escape, decodeURIComponent
    };
    scCtx.window = scCtx;
    vm.createContext(scCtx);
    const spBody = uStart >= 0 && uEnd > uStart ? spSrc.slice(uStart, uEnd) : '';
    const spProto = spBody ? vm.runInContext('({' + spBody + '})', scCtx) : null;
    const mkView = (arr) => {
        const dv = new DataView(new Uint8Array(arr).buffer);
        dv.readUInt16LE = function (o) { return this.getUint16(o, true); };
        dv.readUInt32LE = function (o) { return this.getUint32(o, true); };
        dv.readInt32LE = function (o) { return this.getInt32(o, true); };
        dv.readUInt8 = function (o) { return this.getUint8(o); };
        return dv;
    };
    const u16 = (v) => [v & 255, (v >> 8) & 255], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const zstr = (s) => [...Buffer.from(s, 'utf8'), 0];
    const mkPkt = (recBytes) => mkView([...u16(0), ...recBytes, ...u32(0), ...u16(0)]);
    const idsMap = new Map();
    const spObj = spProto ? Object.assign(Object.create(spProto), {
        number: 2, integrity: true, connectionGeneration: 1,
        _lmIdsFor: () => idsMap, _lmCellOf: (ids, raw, id) => ids.get(raw) || scLm.indexedCells[id] || null,
        _lmOwnsId: () => false, _lmBadWorldUpdate: () => { }, _lmWuLayout: () => 'agar', _lmTileSync: () => { }, _lmAnchorPush: () => null,
        newID: (r) => 'u2_' + r, getX: (x) => x, getY: (y) => y
    }) : null;
    const realId = '%custom_1a6113a4-8cfc-4f5b-9de6-38c150bba606_e7ed0605-832c-41f1-8d3c-2be405c78a0a';
    let okSpect = false;
    if (spObj) {
        /* 1. Initial named cell without skin (flags 2|8) then subsequent skin-only update (flags 4) */
        spObj.updateCells(mkPkt([...u32(50), ...u32(10), ...u32(20), ...u16(80), 2 | 8, 100, 120, 140, ...zstr('SpecP')]), 0);
        spObj.updateCells(mkPkt([...u32(50), ...u32(10), ...u32(20), ...u16(80), 4, ...zstr(realId)]), 0);
        /* 2. Combined skin + name (flags 12) */
        spObj.updateCells(mkPkt([...u32(51), ...u32(30), ...u32(40), ...u16(80), 4 | 8, ...zstr('%custom_Combo_1'), ...zstr('Combo')]), 0);
        const countBeforeExcluded = scCalls.length;
        /* 3. Exclusions: virus (1|4), ejected (32|4), food (128+ext=1|4), :teams mode, truncated extendedFlags & 4 */
        spObj.updateCells(mkPkt([...u32(52), ...u32(0), ...u32(0), ...u16(100), 1 | 4, ...zstr('%custom_Vir_1')]), 0);
        spObj.updateCells(mkPkt([...u32(53), ...u32(0), ...u32(0), ...u16(35), 32 | 4, ...zstr('%custom_Ej_1')]), 0);
        spObj.updateCells(mkPkt([...u32(54), ...u32(0), ...u32(0), ...u16(15), 128 | 4, 1, ...zstr('%custom_Food_1')]), 0);
        scLm.gameMode = ':teams';
        spObj.updateCells(mkPkt([...u32(55), ...u32(0), ...u32(0), ...u16(80), 4, ...zstr('%custom_Teams_1')]), 0);
        scLm.gameMode = ':ffa';
        let threwTrunc = false;
        try {
            spObj.updateCells(mkView([...u16(0), ...u32(56), ...u32(0), ...u32(0), ...u16(80), 128 | 4, 4, ...zstr('%custom_Trunc_1'), 1, 2]), 0);
        } catch (e) { threwTrunc = true; }
        okSpect = scCalls.length === 3 &&
            scCalls[0][0] === 'SpecP' && scCalls[0][1] === null &&
            scCalls[1][0] === 'SpecP' && scCalls[1][1] === realId && typeof scCalls[1][2] === 'string' &&
            scCalls[2][0] === 'Combo' && scCalls[2][1] === '%custom_Combo_1' &&
            countBeforeExcluded === 3 && threwTrunc;
    }
    check('#91 CV-03: spect updateCells registers skin-only (flags 4) and combined (12) while gating virus/ejected/food/:teams/truncated (' + JSON.stringify(scCalls) + ')', () => okSpect);
}
console.log(failed ? failed + ' check(s) failed' : 'all packet checks passed');
process.exit(failed ? 1 : 0);
}
