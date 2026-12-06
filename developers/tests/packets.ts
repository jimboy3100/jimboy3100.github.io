/* Truncated packet checks: the game packet handler (handleMessage in ogario/ogario.v4.js)
 * is taken from the source and fed short packets. None may throw, and a cut-short
 * leaderboard keeps the previous one. node developers/tests/packets.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');
import fs = require('fs');
import path = require('path');
import vm = require('vm');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const start = src.indexOf('        handleMessage(data) {\n'.replace(/\n/g, src.includes('\r\n') ? '\r\n' : '\n'));
const end = src.indexOf('        countPps() {', start);
if (start < 0 || end < 0) { console.log('handler not found'); process.exit(1); }
const body = src.slice(start, end).replace(/,\s*$/, '');
const warns: string[] = [];
type LmTestToastKind = 'info' | 'error' | 'warning' | 'success';

interface LbRow {
    nick: string;
    id: string | number;
    wireId?: number;
    hasWireId?: boolean;
    isFBFriend?: string | boolean;
}
interface BrState {
    players: number;
    state: number;
    rank: Array<{ name: string; place?: number }>;
    countdown?: unknown;
    radius?: number;
    targetRadius?: number;
    x?: number;
    targetX?: number;
    started?: boolean;
    joined?: boolean;
    playerRank?: number;
    timeLeft?: number;
}
interface ServerClockAnchor {
    generation: number;
    serverMs: number;
    receivedMono: number;
    replayMs?: number | null;
}
interface NetDiag {
    live: boolean;
    t0: number;
    hidden: boolean;
    visAt: number;
    msgAt: number;
    wMsgAt: number;
    seq: number;
    openAt: number;
    sent254: boolean;
    sent255: boolean;
    rx241: boolean;
    keyFailed: boolean;
    keyReady: boolean;
    worldApplied: boolean;
}
interface FriendArrow {
    visible: boolean;
    x: number;
    y: number;
    nick: string;
    seenAt: number;
    seq: number;
}
interface PacketHandler {
    leaderboard: LbRow[];
    fbOnline: Array<{ id: number; fbId?: string }>;
    friends: number;
    playerPosition: number;
    serverType: string;
    playerNick: string;
    playerCellIDs: number[];
    indexedCells: Record<number, { accID?: number }>;
    handled: number;
    _connectSeq?: number | undefined;
    socket?: Record<string, unknown> | undefined;
    _lmLbSeq?: number | undefined;
    _lmLbConn?: number | undefined;
    _lmGhostRows?: LbRow[] | null | undefined;
    _lmGhostRowsNext?: LbRow[] | null | undefined;
    ghostCells?: Array<{ x?: number; y?: number; mass?: number }> | undefined;
    battleRoyale?: BrState | undefined;
    serverTimeDiff?: number | undefined;
    serverTime?: number | undefined;
    _lmServerClock?: ServerClockAnchor | null | undefined;
    ws?: string | undefined;
    playingReplayServer?: string | null | undefined;
    playingReplayRecord?: number | undefined;
    _lmClientOutdated?: number | undefined;
    vector?: number[][] | undefined;
    vnr?: number | undefined;
    arrowFB?: FriendArrow[] | null | undefined;
    pieChart?: number[] | undefined;
    pieChartRgb?: string[] | null | undefined;
    _lmPieRgbOf?: number[] | undefined;
    isLegendWorld?: boolean | undefined;
    _lmProtoEpoch?: number | undefined;
    _lmAccountResponseEpoch?: number | undefined;
    _lmMbFramed?: boolean | undefined;
    viewX?: number | undefined;
    viewXTrue?: number | undefined;
    viewY?: number | undefined;
    viewYTrue?: number | undefined;
    scale?: number | undefined;
    _lmND?: NetDiag | undefined;
    connectionIntegrity?: boolean | undefined;
    handleMessage(data: DataView): void;
    handleLeaderboard(): void;
    createView?: ((len: number) => DataView) | undefined;
    sendMessage?: ((v: DataView) => void) | undefined;
    _lmParseBr178(d: DataView): { players: number; flags: number } | null;
    onMobileData?: ((msg: ArrayBuffer) => void) | undefined;
    translateX?: ((x: number) => number) | undefined;
    translateY?: ((y: number) => number) | undefined;
    generateClientKey?: ((ws: string, keyBytes: Uint8Array) => number) | undefined;
}
interface SpectDataView extends DataView {
    readUInt16LE(o: number): number;
    readUInt32LE(o: number): number;
    readInt32LE(o: number): number;
    readUInt8(o: number): number;
}
/* lmOpcodeReaders (protocols/opcode-readers.js, ARCH-A13), as the checks below call it */
interface OpReaders {
    camera17(v: DataView, at: number): { x: number; y: number; scale: number } | null;
    ownCell32(v: DataView, at: number): number | null;
    board49(v: DataView, at: number, maxRows: number, name: (b: Uint8Array) => string): Array<{ isMe: boolean; nick: string }> | null;
    board53(v: DataView, at: number, raw54: boolean, name: (b: Uint8Array) => string): {
        header54: number; cut: string; rows: Array<{ flags: number; nick: string; wireId: number; hasWireId: boolean }>;
    };
    ghosts69(v: DataView, at: number): { count: number; ghosts: Array<{ x: number; y: number; mass: number; size: number; tail: number }> | null } | null;
    border64(v: DataView, at: number): { minX: number; minY: number; maxX: number; maxY: number; gameType: number } | null;
    cipher241(v: DataView, at: number): { key: number; version: Uint8Array } | null;
    clock242(v: DataView, at: number): number | null;
}
interface PacketsContext extends vm.Context {
    lmOpcodeReaders?: OpReaders | undefined;
    window: PacketsContext;
    console: { log(...a: unknown[]): void; warn(...a: unknown[]): void; error(...a: unknown[]): void };
    defaultmapsettings: Record<string, unknown>;
    lmRecRoom: () => boolean;
    TextDecoder: typeof TextDecoder;
    Uint8Array: Uint8ArrayConstructor;
    DataView: DataViewConstructor;
    Date: DateConstructor;
    Math: Math;
    RangeError: RangeErrorConstructor;
    performance?: { now: () => number };
    $: () => { val: () => string };
    drawRender: { drawPieChart(): void };
    _lmElTeamsActive: () => boolean;
    application: {
        customSkinsMap: Record<string, string>;
        customSkinsCache?: Record<string, unknown> | undefined;
        loadSkin: ((c: unknown, u: string, t?: unknown) => void) | undefined;
        escapeHTML?: ((t: unknown) => string) | undefined;
        flushData?: (() => void) | undefined;
        findOwnedVanillaSkin?: (() => void) | undefined;
    };
    LM: PacketHandler | { fbOnline: Array<{ id: number; fbId?: string }> };
    agarCaptcha?: { requestCaptchaV3(k: unknown, cb: (tok: string) => void): void } | undefined;
    lmCounters?: { inc(k: string): void } | undefined;
    toastr?: Partial<Record<LmTestToastKind, (t: string, title?: string) => void>> & { info(t: string, title?: string): void } | undefined;
    _lmHooks?: { emit(name: string, n: { kind: LmTestToastKind; message: string; title?: string }): void } | undefined;
    _lmReplayQuiet?: boolean | undefined;
    lmT?: ((k: string) => string) | undefined;
    Premadeletter123?: string | undefined;
    legendmod?: PacketHandler | Record<string, unknown> | undefined;
    lmNativeServerNow(lm: Record<string, unknown>, monoNow: number): number | null;
    lmReplayResetWorld(): void;
    RecordedProtocol?: Record<string, number[] & { _lm?: { t: number[] } }> | undefined;
    _lmRpAt?: number | undefined;
    consoleMsgLM?: string | undefined;
    testobjectsOpcode128?: unknown;
    _lmProtocolAuditEnabled?: boolean | undefined;
    lmProtocolAudit?: {
        add?(lm: unknown, kind: string, op: number, n: number): void;
        lb54?(lm: unknown, v: number): void;
        lb54Board?(lm: unknown, v: number, n: number, own: unknown, fr: unknown): void;
        ghostByte?(lm: unknown, v: number, k: number, g: unknown): void;
    } | undefined;
    decodeMobileData?: (() => { compressedData: number[] }) | undefined;
    decodeCompressedMobileData?: (() => Promise<{ type: number }>) | undefined;
    master?: { authGeneration?: number; login?(): void } | undefined;
    _lwAuth?: { attemptId: number } | undefined;
    _lmFbFriend(list: Array<{ id: unknown; fbId: string }>, id: unknown): { id: unknown; fbId: string } | undefined;
    lmGhostRowLevel(h: PacketHandler, i: number): number;
    lmGhostName(h: PacketHandler, i: number): string | null;
    lmGhostIsRow(h: PacketHandler, i: number, r: LbRow): boolean;
    lmGhostOfRow(h: PacketHandler, r: LbRow, i: number): number;
    core?: { registerSkin(n: string, b: unknown, u: string): void } | undefined;
    agarioUID?: string | undefined;
    testobjects?: unknown;
    testobjects2?: unknown;
    callEveryFullHourCoinDig?: boolean | undefined;
    syncProfileTabUI?: (() => void) | undefined;
    UIDcontroller?: boolean | undefined;
    setLevelProgressBar?: (() => void) | undefined;
}

const ctx = {
    console: { log() { }, warn: (...a: unknown[]) => warns.push(a.join(' ')), error: (...a: unknown[]) => warns.push('ERROR ' + a.join(' ')) },
    defaultmapsettings: {}, lmRecRoom: () => false /* no replay recording in this test */, TextDecoder, Uint8Array, DataView, Date, Math, RangeError,
    $: () => ({ val: () => '' }), drawRender: { drawPieChart() { } }, _lmElTeamsActive: () => false,
    application: { customSkinsMap: {}, loadSkin() { } }, LM: { fbOnline: [] }
} as unknown as PacketsContext;
ctx.window = ctx;
vm.createContext(ctx);
/* the byte readers the handler calls (protocols/opcode-readers.js, ARCH-A13) */
vm.runInContext(sourcePaths.readOpcodeReaders(), ctx);
/* the ghost list's board rows (lmGhostRowLevel), called by the leaderboard and ghost-list handlers */
const rowsA = src.indexOf('/* Which leaderboard row is an opcode-69 ghost'), rowsB = rowsA < 0 ? -1 : src.indexOf('\n}', src.indexOf('function lmGhostRowsList(', rowsA));
if (rowsA >= 0 && rowsB > rowsA) vm.runInContext(src.slice(rowsA, rowsB + 2), ctx);
const h = vm.runInContext('({' + body + '})', ctx) as PacketHandler;
Object.assign(h, {
    leaderboard: [], fbOnline: [], friends: 0, playerPosition: 0, serverType: '', playerNick: 'me',
    playerCellIDs: [], indexedCells: {}, handled: 0, handleLeaderboard() { this.handled++; }
});
const pkt = (bytes: number[]): DataView => new DataView(new Uint8Array(bytes).buffer);
let failed = 0;
const check = (name: string, fn: () => unknown): void => {
    let ok: unknown;
    try { ok = fn(); } catch (e: unknown) { ok = false; name += ' (threw ' + (e as { name?: string }).name + ')'; }
    console.log((ok ? 'ok   ' : 'FAIL ') + name);
    if (!ok) failed++;
};
/* the world reset lmReplayResetWorld calls (world-session.js _lmWorldReset, scope 'replay') */
const wrA = src.indexOf('        _lmWorldReset(scope, why) {'), wrB = src.indexOf('        _lmMbStop() {', wrA);
check('the world reset (_lmWorldReset) found', () => wrA > 0 && wrB > wrA);
const worldReset: unknown = wrA > 0 && wrB > wrA ? vm.runInContext('({' + src.slice(wrA, wrB).replace(/,\s*$/, '') + '})', ctx)._lmWorldReset : null;
Object.assign(h, { _lmWorldReset: worldReset });
/* the handler's toasts go out as the uiNotice hook (proto-economy.js _lmUiNotice, ARCH-A7a); the
 * hook shows them on the toastr stub as core/ui/match-results.js does (nothing while toastr is absent) */
const unA = src.indexOf('        _lmUiNotice(kind, message, title, options) {'), unB = src.indexOf('        _lmUiDocEvent(name, detail) {', unA);
check('the uiNotice emitter (_lmUiNotice) found', () => unA > 0 && unB > unA);
if (unA > 0 && unB > unA) Object.assign(h, { _lmUiNotice: vm.runInContext('({' + src.slice(unA, unB).replace(/,\s*$/, '') + '})', ctx)._lmUiNotice });
ctx._lmHooks = { emit(name, n) { const show = ctx.toastr && ctx.toastr[n.kind]; if (name === 'uiNotice' && show) show(n.message, n.title); } };
check('empty packet', () => (h.handleMessage(pkt([])), true));
/* opcode 87 (captcha v3): the token goes as 88 to the connection that asked; one that returns after a
 * server change or reconnect is dropped and counted (obsoleteAsyncProto) */
check('captcha 87: a token after a reconnect is dropped, on the same connection it is sent as 88', () => {
    const cbs: Array<(tok: string) => void> = [], sent: number[][] = [], n: Record<string, number> = {};
    ctx.agarCaptcha = { requestCaptchaV3(_k: unknown, cb: (tok: string) => void) { cbs.push(cb); } };
    ctx.lmCounters = { inc(k: string) { n[k] = (n[k] || 0) + 1; } };
    const sock1 = {}, sock2 = {};
    Object.assign(h, { createView: (len: number) => new DataView(new ArrayBuffer(len)), sendMessage: (v: DataView) => sent.push(Array.from(new Uint8Array(v.buffer))), _connectSeq: 4, socket: sock1 });
    h.handleMessage(pkt([87])); h.handleMessage(pkt([87]));
    h._connectSeq = 5; h.socket = sock2;
    cbs[0]('ab');
    const dropped = sent.length === 0 && n.obsoleteAsyncProto === 1;
    h._connectSeq = 4; h.socket = sock1;
    cbs[1]('ab');
    delete ctx.agarCaptcha; delete ctx.lmCounters; delete h.createView; delete h.sendMessage; delete h.socket; h._connectSeq = undefined;
    return dropped && JSON.stringify(sent) === JSON.stringify([[88, 97, 98, 0]]);
});
/* #106 s2.1 / s2.2: a captcha (85 v2, 87 v3) on the main connection while a Quick Respawn waits for its
 * spawn makes the request the captcha's (application._lmQuickAuthPending: auth-pending); the 88 token
 * or a captcha that fails or cannot load answers it; another connection's captcha asks nothing */
check('captcha 85 / 87 on the main connection: the pending Quick Respawn is the captcha\'s, the token or a failure answers it', () => {
    type Owner = { alive(): boolean; failed?(): void };
    const answers: boolean[] = [], asked: unknown[] = [], v3: Array<{ cb: (tok: string) => void; owner: Owner | undefined }> = [], sent: number[][] = [];
    let v2Fail: unknown = null;
    const app = ctx.application as unknown as { _lmQuickAuthPending?: (c: unknown) => ((ok: boolean) => void) | null };
    app._lmQuickAuthPending = (c: unknown) => { asked.push(c); return (ok: boolean) => { answers.push(ok); }; };
    const cx = ctx as unknown as { agarCaptcha?: unknown; legendmod?: unknown; consoleMsgLM?: string };
    cx.agarCaptcha = {
        requestCaptchaV3(_k: unknown, cb: (tok: string) => void, _t?: number, _r?: boolean, owner?: Owner) { v3.push({ cb, owner }); },
        requestCaptcha(onFail?: unknown) { v2Fail = onFail; }
    };
    cx.consoleMsgLM = '';
    const hx = h as unknown as { _lmQuickAuthDone?: unknown };
    Object.assign(h, { createView: (len: number) => new DataView(new ArrayBuffer(len)), sendMessage: (v: DataView) => { sent.push(Array.from(new Uint8Array(v.buffer))); return true; }, _connectSeq: 4, socket: {} });
    cx.legendmod = h;
    h.handleMessage(pkt([87]));
    /* the 87 captcha holds the request (no 1800 ms fallback spawn under it) until its token answers */
    const held87 = typeof hx._lmQuickAuthDone === 'function';
    v3[0].cb('ab');
    const v3ok = held87 && hx._lmQuickAuthDone === null && asked.length === 1 && answers.join() === 'true' && JSON.stringify(sent) === JSON.stringify([[88, 97, 98, 0]]) && !!v3[0].owner && v3[0].owner.alive();
    v3[0].owner!.failed!();
    h.handleMessage(pkt([85]));
    const v2ok = asked.length === 2 && typeof hx._lmQuickAuthDone === 'function' && typeof v2Fail === 'function';
    (v2Fail as () => void)();
    cx.legendmod = {};
    h.handleMessage(pkt([87]));
    h.handleMessage(pkt([85]));
    const other = asked.length === 2 && v3.length === 2 && v3[1].owner === undefined && hx._lmQuickAuthDone === null && v2Fail === undefined;
    delete cx.agarCaptcha; delete cx.legendmod; delete app._lmQuickAuthPending; delete hx._lmQuickAuthDone; delete h.createView; delete h.sendMessage; delete h.socket; h._connectSeq = undefined;
    return v3ok && v2ok && other && answers.join() === 'true,false,false';
});
check('truncated friend information', () => (h.handleMessage(pkt([5, 1, 2])), h.fbOnline.length === 0));
/* a whole board: flags 2|4, "a\0", id 7 */
check('complete leaderboard', () => (h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0])), h.leaderboard.length === 1 && h.leaderboard[0].nick === 'a' && h.handled === 1));
check('truncated leaderboard keeps the previous board', () => (h.handleMessage(pkt([53, 6, 98, 0, 7, 0])), h.leaderboard.length === 1 && h.leaderboard[0].nick === 'a' && h.handled === 1));
check('a cut-short board marks no receipt for this connection', () => (h._connectSeq = 7, h.handleMessage(pkt([53, 6, 98, 0, 7, 0])), h._lmLbSeq !== 7 && h.leaderboard.length === 1));
check('a whole board with nobody in it: empty list, received on this connection', () => (h.handleMessage(pkt([53])), h.leaderboard.length === 0 && h._lmLbSeq === 7 && h.handled === 2));
check('a whole board: received on this connection', () => (h._connectSeq = 8, h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0])), h.leaderboard.length === 1 && h._lmLbSeq === 8 && h.handled === 3));
check('truncated leaderboard 54 header', () => (h.handleMessage(pkt([54, 1])), h.leaderboard.length === 1));
check('truncated private leaderboard 49', () => (h.handleMessage(pkt([49, 1, 0])), h.leaderboard.length === 1));
check('truncated viewport information', () => (h.handleMessage(pkt([17, 0, 0, 0, 0])), true));
/* ARCH-A13: the byte readers of the opcodes the main connection (packet-dispatcher.js) and spect.js
 * both decode (protocols/opcode-readers.js), one case per opcode: what a whole packet holds and null
 * (or the cut) for one cut short. 18 (ClearAll), 20 (ClearOwned) and 85 (captcha) carry no payload. */
{
    const R = ctx.lmOpcodeReaders;
    const u16 = (v: number): number[] => [v & 255, (v >> 8) & 255];
    const u32 = (v: number): number[] => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const f32 = (v: number): number[] => [...new Uint8Array(new Float32Array([v]).buffer)];
    const f64 = (v: number): number[] => [...new Uint8Array(new Float64Array([v]).buffer)];
    const z = (t: string): number[] => [...Buffer.from(t, 'utf8'), 0];
    const td = new TextDecoder('utf-8'), utf = (b: Uint8Array): string => td.decode(b);
    if (!R) check('opcode readers loaded (protocols/opcode-readers.js)', () => false);
    else {
        check('reader 17: x, y, scale; null under 12 bytes', () => {
            const c = R.camera17(pkt([17, ...f32(1.5), ...f32(-2), ...f32(0.25)]), 1);
            return !!c && c.x === 1.5 && c.y === -2 && c.scale === 0.25 && R.camera17(pkt([17, ...f32(1), ...f32(2), 0, 0, 0]), 1) === null;
        });
        check('reader 32: the u32 own cell id; null under 4 bytes', () => R.ownCell32(pkt([32, ...u32(4000000000)]), 1) === 4000000000 && R.ownCell32(pkt([32, 1, 2, 3]), 1) === null);
        check('reader 49: rows {isMe, name} in the caller\'s decoding; null when the count, a row or a 0 is missing or rows are over the limit', () => {
            const whole = pkt([49, ...u32(2), ...u32(1), ...z('Δx'), ...u32(0), ...z('b')]), r = R.board49(whole, 1, 200, utf);
            return !!r && r.length === 2 && r[0].isMe && r[0].nick === 'Δx' && !r[1].isMe && r[1].nick === 'b' &&
                R.board49(whole, 1, 1, utf) === null && R.board49(pkt([49, ...u32(1), ...u32(0), 98]), 1, 200, utf) === null &&
                R.board49(pkt([49, ...u32(1), 0, 0]), 1, 200, utf) === null && R.board49(pkt([49, 1, 0]), 1, 200, utf) === null &&
                JSON.stringify(R.board49(pkt([49, ...u32(0)]), 1, 200, utf)) === '[]';
        });
        check('reader 53: rows {flags, name, wire id} to the end; a name without its 0 or an id without its 4 bytes is a cut', () => {
            const r = R.board53(pkt([53, 6, ...z('a'), ...u32(7), 8, 20, ...u32(0)]), 1, false, utf);
            const name = R.board53(pkt([53, 6, ...z('a'), ...u32(7), 2, 98]), 1, false, utf), id = R.board53(pkt([53, 6, 97, 0, 7, 0]), 1, false, utf);
            return r.cut === '' && r.header54 === -1 && JSON.stringify(r.rows) === JSON.stringify([{ flags: 6, nick: 'a', wireId: 7, hasWireId: true },
                { flags: 8, nick: '', wireId: 0, hasWireId: false }, { flags: 20, nick: '', wireId: 0, hasWireId: true }]) &&
                name.cut === 'name' && name.rows.length === 1 && id.cut === 'id' && id.rows.length === 0 && R.board53(pkt([53]), 1, false, utf).rows.length === 0;
        });
        check('reader 54: the u16 header, then the 53 rows; a cut header', () => {
            const r = R.board53(pkt([54, ...u16(300), 2, ...z('q')]), 1, true, utf), cut = R.board53(pkt([54, 1]), 1, true, utf);
            return r.header54 === 300 && r.cut === '' && r.rows.length === 1 && r.rows[0].nick === 'q' && cut.cut === 'header' && cut.header54 === -1;
        });
        check('reader 64: the four f64 sides, the u32 game type when sent (-1 without); null under 32 bytes', () => {
            const sides = [...f64(-7071), ...f64(-7071.5), ...f64(7071), ...f64(7071.5)], b = R.border64(pkt([64, ...sides]), 1), t = R.border64(pkt([64, ...sides, ...u32(1)]), 1);
            return !!b && b.minX === -7071 && b.minY === -7071.5 && b.maxX === 7071 && b.maxY === 7071.5 && b.gameType === -1 &&
                !!t && t.gameType === 1 && R.border64(pkt([64, ...sides.slice(1)]), 1) === null;
        });
        check('reader 69: count and 13-byte records (raw x, y, mass, size, last byte); records cut: ghosts null; no count: null', () => {
            const g = R.ghosts69(pkt([69, ...u16(2), ...u32(-5), ...u32(6), ...u32(100), 3, ...u32(1), ...u32(2), ...u32(0), 9]), 1);
            const cut = R.ghosts69(pkt([69, ...u16(2), ...u32(-5), ...u32(6), ...u32(100), 3]), 1);
            return !!g && g.count === 2 && JSON.stringify(g.ghosts) === JSON.stringify([{ x: -5, y: 6, mass: 100, size: 100, tail: 3 }, { x: 1, y: 2, mass: 0, size: 0, tail: 9 }]) &&
                !!cut && cut.count === 2 && cut.ghosts === null && R.ghosts69(pkt([69, 1]), 1) === null;
        });
        check('reader 241: the u32 key and the version bytes after it, at the view\'s own offset; null under 4 bytes', () => {
            const raw = new Uint8Array([9, 9, 241, ...u32(0x12345678), 1, 2, 3]), c = R.cipher241(new DataView(raw.buffer, 2), 1);
            return !!c && c.key === 0x12345678 && [...c.version].join() === '1,2,3' && R.cipher241(pkt([241, 1, 2, 3]), 1) === null;
        });
        check('reader 242: the u32 server time in ms; null under 4 bytes', () => R.clock242(pkt([242, ...u32(1700000000)]), 1) === 1700000000000 && R.clock242(pkt([242, 1, 2, 3]), 1) === null);
        check('18, 20 and 85: no payload, no reader', () => Object.keys(R).every((k) => !/(18|20|85)$/.test(k)));
    }
}
/* Battle Royale (opcodes 176-180) */
{
    const u16 = (v: number): number[] => [v & 255, v >> 8], u32 = (v: number): number[] => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const utf8 = (t: string): number[] => [...Buffer.from(t, 'utf8'), 0];
    const br: BrState = h.battleRoyale = { players: 0, state: 0, rank: [] }; h.serverTimeDiff = 0;
    check('BR 176 cut short: no throw, no countdown', () => (h.handleMessage(pkt([176, 1, 2])), !br.countdown));
    check('BR 178 lobby (players only)', () => (h.handleMessage(pkt([178, ...u16(12)])), br.players === 12 && br.state === 0));
    check('BR 178 whole ring + target', () => (h.handleMessage(pkt([178, ...u16(9), ...u16(3), 2, ...u32(100), ...u32(200), ...u32(5000), ...u32(0), ...u32(110), ...u32(210), ...u32(2500)])),
        br.players === 9 && br.state === 2 && br.radius === 5000 && br.targetRadius === 2500));
    check('BR 178 cut inside the target: the old ring and players stay', () => (h.handleMessage(pkt([178, ...u16(4), ...u16(3), 1, ...u32(1), ...u32(2), ...u32(3), ...u32(0), ...u32(7)])),
        br.players === 9 && br.radius === 5000 && br.x === 100 && br.targetX === 110));
    check('BR 179 with a Greek name: no URIError', () => (h.handleMessage(pkt([179, 0, ...utf8('Δημήτρης'), ...utf8('Ζ')])), true));
    const toasts: string[] = []; ctx.toastr = { info: (t: string) => toasts.push(t) }; ctx.lmT = (k: string) => k; ctx.Premadeletter123 = 'LM';
    ctx.legendmod = h; br.started = true;
    ctx.application.escapeHTML = (t: unknown) => String(t).replace(/</g, '&lt;');
    check('BR 180 results with non-ASCII names: ranks and toast', () => (h.handleMessage(pkt([180, ...u32(3), ...u32(0), ...u16(2), ...utf8('Δημήτρης'), ...u32(1), ...utf8('😀x'), ...u32(2)])),
        br.rank.length === 2 && br.rank[0].name === 'Δημήτρης' && br.rank[1].name === '😀x' && br.playerRank === 3 && !br.started && toasts.length === 1));
    const brMid = (): number => { Object.assign(br, { joined: true, started: true, countdown: true }); return toasts.length; };
    const brKept = (t0: number): boolean => br.rank.length === 2 && br.rank[0].name === 'Δημήτρης' && br.playerRank === 3 &&
        !!br.joined && !!br.started && !!br.countdown && toasts.length === t0;
    check('BR 180 cut inside a row: previous results and battle state kept, no toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(3), ...utf8('a'), ...u32(1), 98])); return brKept(t0); });
    check('BR 180 cut inside a name (no terminator): kept, no toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(1), 97])); return brKept(t0); });
    check('BR 180 cut inside the place: kept, no toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(1), ...utf8('a'), 1, 0])); return brKept(t0); });
    check('BR 180 too short: kept, no toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, 1, 2])); return brKept(t0); });
    check('BR 180 valid results replace them: battle over, one toast', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(1), ...utf8('a'), ...u32(1)]));
        return br.rank.length === 1 && br.rank[0].name === 'a' && br.playerRank === 5 && !br.joined && !br.started && !br.countdown && toasts.length === t0 + 1; });
    check('BR 180 no rows (count 0): valid, empty results', () => { const t0 = brMid(); h.handleMessage(pkt([180, ...u32(7), ...u32(0), ...u16(0)])); return br.rank.length === 0 && br.playerRank === 7 && !br.started && toasts.length === t0 + 1; });
}
/* AP-14 BR 178 */
{
    const u16 = (v: number): number[] => [v & 255, v >> 8], u32 = (v: number): number[] => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const br = h.battleRoyale!;
    const ring = (): void => h.handleMessage(pkt([178, ...u16(9), ...u16(1), 2, ...u32(100), ...u32(200), ...u32(5000), ...u32(0)]));
    check('BR 178 parser: 3 bytes players only, 4 bytes (cut flags) null, 5 bytes flags 0',
        () => { const a = h._lmParseBr178(pkt([178, 30, 0])), b = h._lmParseBr178(pkt([178, 30, 0, 2])), c = h._lmParseBr178(pkt([178, 30, 0, 0, 0]));
            return a && a.players === 30 && a.flags === 0 && b === null && c && c.players === 30 && c.flags === 0; });
    check('BR 178 cut flags field: state, players and joined untouched', () => (ring(), br.joined = true, h.handleMessage(pkt([178, 30, 0, 2])),
        br.players === 9 && br.state === 2 && br.radius === 5000 && br.joined === true));
    check('BR 178 flags announcing missing geometry: rejected', () => (h.handleMessage(pkt([178, ...u16(4), ...u16(1)])), h.handleMessage(pkt([178, ...u16(4), ...u16(2), 1, 0, 0])),
        br.players === 9 && br.state === 2 && br.joined === true));
    check('BR 178 whole 5-byte packet with flags 0: accepted, battle state cleared', () => (h.handleMessage(pkt([178, ...u16(7), ...u16(0)])),
        br.players === 7 && br.state === 0 && br.joined === false));
    check('BR 178 valid 3-byte lobby packet: accepted (players; no ring: lobby)', () => (ring(), h.handleMessage(pkt([178, ...u16(11)])), br.players === 11 && br.state === 0));
}
/* AP-04: opcode 242 keeps serverTime / serverTimeDiff and a monotonic anchor */
{
    const u16 = (v: number): number[] => [v & 255, v >> 8], u32 = (v: number): number[] => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const fnA = src.indexOf('\nfunction lmNativeServerNow('), fnB = src.indexOf('\n}', fnA);
    const ecoSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'world', 'leaderboard.js'), 'utf8');
    const ecA = ecoSrc.indexOf('var _lmBrNow = legendmod.battleRoyale.shrinkTime'), ecB = ecoSrc.indexOf('\n', ecoSrc.indexOf('var _lmBrLeft =', ecA));
    check('lmNativeServerNow and the leaderboard countdown found', () => fnA > 0 && fnB > fnA && ecA > 0 && ecB > ecA);
    vm.runInContext(src.slice(fnA, fnB + 2), ctx);
    let wall = 2000000000000, mono = 5000;
    const RealDate = Date;
    ctx.Date = class extends RealDate { static override now(): number { return wall; } } as unknown as DateConstructor;
    ctx.performance = { now: () => mono };
    const econ = vm.runInContext('(function () { var legendmod = window.legendmod; ' + ecoSrc.slice(ecA, ecB) + ' return _lmBrLeft; })', ctx) as () => number;
    const S = 1999999000;
    const br = h.battleRoyale!;
    h._connectSeq = 60;
    const brRing = (shrinkS: number): void => h.handleMessage(pkt([178, ...u16(9), ...u16(1), 2, ...u32(100), ...u32(200), ...u32(5000), ...u32(shrinkS)]));
    check('242: serverTime, serverTimeDiff and the anchor of this connection', () => (h.handleMessage(pkt([242, ...u32(S)])),
        h.serverTime === S * 1000 && h.serverTimeDiff === wall - S * 1000 && h._lmServerClock!.generation === 60 && h._lmServerClock!.serverMs === S * 1000 && h._lmServerClock!.receivedMono === 5000));
    const clk = h._lmServerClock;
    check('242 again: the same anchor object, updated', () => (mono = 5500, h.handleMessage(pkt([242, ...u32(S)])), h._lmServerClock === clk && clk!.receivedMono === 5500));
    check('BR countdown: 60 s from the anchor', () => (mono = 5500, brRing(S + 60), br.timeLeft === 60 && econ() === 60));
    check('BR countdown: a wall-clock jump (+1 h) does not move it, 2 s of monotonic time do', () => (wall += 3600000, mono = 7500, brRing(S + 60), br.timeLeft === 58 && econ() === 58));
    check('lmNativeServerNow: an anchor older than 30 s or a negative / non-finite age is not used',
        () => ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, 5500 + 30001) === null && ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, 5000) === null && ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, NaN) === null && ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, 5500 + 30000) === S * 1000 + 30000);
    check('BR countdown: another connection\'s anchor: the wall-clock estimate (fallback)', () => (wall -= 3600000, wall += 5000, h._connectSeq = 61, brRing(S + 60),
        ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, mono) === null && br.timeLeft === 55 && econ() === 55));
    check('BR countdown: no anchor (replay / private server): the wall-clock estimate', () => { const keep = h._lmServerClock; h._lmServerClock = null; brRing(S + 60); const ok = br.timeLeft === 55 && econ() === 55; h._lmServerClock = keep; return ok; });
    const anchorOf = (gen: number): ServerClockAnchor => ({ generation: gen, serverMs: 1000000, receivedMono: 100 });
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
    const rsA = src.indexOf('function lmReplayResetWorld() {'), rsB = src.indexOf('window.lmReplayResetWorld = lmReplayResetWorld;', rsA);
    const rcA = src.indexOf('function lmReplayClockMs(lm) {'), rcB = src.indexOf('window.lmReplayClockMs = lmReplayClockMs;', rcA);
    check('lmReplayResetWorld and lmReplayClockMs found', () => rsA > 0 && rsB > rsA && rcA > 0 && rcB > rcA);
    vm.runInContext(src.slice(rsA, rsB) + '\n' + src.slice(rcA, rcB), ctx);
    ctx.application.flushData = () => { };
    check('replay reset: the 242 anchor is cleared (null), the next 242 makes a new one', () => {
        h._connectSeq = 62; h.handleMessage(pkt([242, ...u32(S)]));
        const had = !!h._lmServerClock; ctx.lmReplayResetWorld();
        const cleared = h._lmServerClock === null && ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, mono) === null;
        h.handleMessage(pkt([242, ...u32(S)]));
        return had && cleared && h._lmServerClock && h._lmServerClock.generation === 62 && ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, mono) === S * 1000;
    });
    const rec: number[] & { _lm?: { t: number[] } } = [];
    rec._lm = { t: Array.from({ length: 40 }, (_, i) => i * 500) };
    ctx.RecordedProtocol = { k: rec };
    const liveWs = h.ws;
    h.ws = 'wss://imsolo.pro.replay:2000'; h.playingReplayServer = 'k'; h.playingReplayRecord = 0;
    ctx.lmReplayResetWorld();
    ctx._lmRpAt = 2; mono = 10000; h.handleMessage(pkt([242, ...u32(S)])); ctx._lmRpAt = -1;
    check('replay 242: anchored at the recording\'s time of its packet', () => h._lmServerClock!.replayMs === 1000);
    check('replay countdown: 20 s of real time do not move it, 2 s of the recording do', () => {
        mono = 30000; ctx._lmRpAt = 6; brRing(S + 60); ctx._lmRpAt = -1;
        return br.timeLeft === 58;
    });
    check('replay paused (no packet handled): the last handled packet\'s time, however much real time passes', () => {
        h.playingReplayRecord = 7; mono = 90000;
        return econ() === 58 && ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, mono) === S * 1000 + 2000;
    });
    check('replay further on (a later packet, any speed): the recording\'s time decides (packet 14: 6 s after the 242)', () => {
        h.playingReplayRecord = 15; mono = 90001;
        return econ() === 54;
    });
    check('replay seek back before the 242: reset, no anchor, no native time', () => (ctx.lmReplayResetWorld(), h.playingReplayRecord = 1, ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, mono) === null));
    check('replay without packet times: no native time (the caller\'s fallback), not real time', () => {
        ctx.lmReplayResetWorld(); delete rec._lm; ctx._lmRpAt = 2; h.handleMessage(pkt([242, ...u32(S)])); ctx._lmRpAt = 6;
        const r = ctx.lmNativeServerNow(h as unknown as Record<string, unknown>, mono + 1000); ctx._lmRpAt = -1;
        return h._lmServerClock!.replayMs === null && r === null;
    });
    h.ws = liveWs; h.playingReplayServer = null; delete ctx.RecordedProtocol; h._lmServerClock = null;
    ctx.Date = RealDate;
}
/* AP-18: opcode 128 */
{
    const errs: string[] = []; ctx.toastr!.error = (t: string) => errs.push(t); ctx.consoleMsgLM = '';
    h._connectSeq = 70;
    check('128: client outdated recorded on this connection, one toast', () => (h.handleMessage(pkt([128])), h.handleMessage(pkt([128])),
        h._lmClientOutdated === 70 && errs.length === 1 && errs[0].indexOf('game2.disc.incompatible') > 0 && ctx.testobjectsOpcode128 === undefined));
    check('128 on the next connection: shown again', () => (h._connectSeq = 71, h.handleMessage(pkt([128])), h._lmClientOutdated === 71 && errs.length === 2));
    check('128 while a replay plays quietly: recorded, no toast', () => (ctx._lmReplayQuiet = true, h._connectSeq = 72, h.handleMessage(pkt([128])), delete ctx._lmReplayQuiet,
        h._lmClientOutdated === 72 && errs.length === 2));
}
/* ARCH-A7a: the Expanding Land admin notice (250) and command reply (251) go out as uiNotice: same kind, escaped text, title */
{
    const shown: string[] = [], type0 = h.serverType;
    const toast = (k: LmTestToastKind) => (t: string, title?: string): void => { shown.push(k + '|' + t + '|' + title); };
    ctx.toastr = { info: toast('info'), error: toast('error'), warning: toast('warning'), success: toast('success') };
    const msg = (op: number, kind: number, t: string): DataView => pkt([op, kind, ...Buffer.from(t, 'utf8'), 0]);
    h.serverType = 'expandingland';
    check('250 EL notice kinds 0/1/2: info, warning, error, escaped, adminNotice title', () => (shown.length = 0,
        h.handleMessage(msg(250, 0, '<i>a')), h.handleMessage(msg(250, 1, 'b')), h.handleMessage(msg(250, 2, 'c')),
        shown.join(',') === 'info|&lt;i>a|game2.adminNotice,warning|b|game2.adminNotice,error|c|game2.adminNotice'));
    check('251 command reply status 0/1: success, error, adminCommand title', () => (shown.length = 0,
        h.handleMessage(msg(251, 0, 'ok')), h.handleMessage(msg(251, 1, '<b>no')),
        shown.join(',') === 'success|ok|game2.adminCommand,error|&lt;b>no|game2.adminCommand'));
    check('250 with an empty text: no notice', () => (shown.length = 0, h.handleMessage(pkt([250, 1, 0])), shown.length === 0));
    h.serverType = type0;
}
/* AP-17: opcode 160 */
{
    const i16 = (v: number): number[] => [v & 255, (v >> 8) & 255];
    const utf8 = (t: string): number[] => [...Buffer.from(t, 'utf8'), 0];
    ctx.legendmod = h; h.vector = [[0, 0]]; h.vnr = 0; h.arrowFB = null; ctx.performance = { now: () => 1234 };
    let logged = 0; const log0 = ctx.console.log; ctx.console.log = (...a: unknown[]) => { if (String(a[0]).indexOf('opcode 160') >= 0) logged++; };
    check('160: position and nick', () => (h._connectSeq = 80, h.handleMessage(pkt([160, ...i16(-100), ...i16(250), ...utf8('Fr')])),
        h.arrowFB![0].visible && h.arrowFB![0].x === -100 && h.arrowFB![0].y === 250 && h.arrowFB![0].nick === 'Fr' && h.arrowFB![0].seenAt === 1234 && h.arrowFB![0].seq === 80));
    check('160: a new position without a nick clears the old nick', () => (h.handleMessage(pkt([160, ...i16(10), ...i16(20)])), h.arrowFB![0].x === 10 && h.arrowFB![0].nick === ''));
    check('160: a cut record (1-3 bytes) keeps the previous arrow', () => (h.handleMessage(pkt([160, ...i16(10), ...i16(20), ...utf8('A'), 5, 0, 7])), h.handleMessage(pkt([160, 1])),
        h.arrowFB![0].x === 10 && h.arrowFB![0].y === 20 && h.arrowFB![0].nick === ''));
    check('160: an empty packet keeps the previous arrow', () => (h.handleMessage(pkt([160])), h.arrowFB![0].x === 10));
    check('160: the raw bytes are not logged outside the protocol audit', () => logged === 0);
    const inv: Record<string, number> = {}; ctx.lmCounters = { inc: (k: string) => { inv[k] = (inv[k] || 0) + 1; } };
    check('160: an unterminated nick keeps the previous arrow and is counted invalid', () => {
        h.handleMessage(pkt([160, ...i16(1), ...i16(2), ...utf8('A')]));
        const set = h.arrowFB![0].x === 1 && h.arrowFB![0].y === 2 && h.arrowFB![0].nick === 'A' && h.arrowFB![0].visible === true;
        h.handleMessage(pkt([160, 3, 0, 4, 0, 66]));
        return set && h.arrowFB![0].x === 1 && h.arrowFB![0].y === 2 && h.arrowFB![0].nick === 'A' && h.arrowFB![0].visible === true && inv.invalidPackets === 1;
    });
    const allLogs: string[] = []; ctx.console.log = (...a: unknown[]) => allLogs.push(a.join(' '));
    const audited: string[] = []; ctx._lmProtocolAuditEnabled = true; ctx.lmProtocolAudit = { add: (_lm, kind, op, n) => audited.push(kind + ':' + op + ':' + n) };
    check('160 with the protocol audit on: counted, nothing logged (no friend position bytes)', () => (h.handleMessage(pkt([160, ...i16(7), ...i16(8), ...utf8('Fr')])),
        audited.length === 1 && audited[0] === 'raw:160:8' && allLogs.length === 0 && h.arrowFB![0].x === 7 && h.arrowFB![0].nick === 'Fr'));
    delete ctx._lmProtocolAuditEnabled; delete ctx.lmProtocolAudit; delete ctx.lmCounters;
    ctx.console.log = log0;
}
/* AP-16: opcode 50 (teams pie) */
{
    const u32 = (v: number): number[] => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const f32 = (v: number): number[] => [...new Uint8Array(new Float32Array([v]).buffer)];
    check('50: 7-byte records: shares and rgb() colours in wire order', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.25), 200, 10, 30, ...f32(0.75), 1, 2, 3])),
        h.pieChart!.length === 2 && h.pieChart![0] === 0.25 && h.pieChartRgb![0] === 'rgb(200,10,30)' && h.pieChartRgb![1] === 'rgb(1,2,3)' && h._lmPieRgbOf === h.pieChart));
    const prev = h.pieChart;
    check('50: cut inside the records keeps the previous pie and colours', () => (h.handleMessage(pkt([50, ...u32(3), ...f32(0.5), 1, 2, 3, ...f32(0.5)])), h.handleMessage(pkt([50, 1, 0])),
        h.pieChart === prev && h.pieChartRgb![0] === 'rgb(200,10,30)'));
    check('50: 4-byte records (private servers): shares, no colours (legacy fallback)', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.4), ...f32(0.6)])),
        h.pieChart!.length === 2 && Math.abs(h.pieChart![1] - 0.6) < 1e-6 && h.pieChartRgb === null));
    const inv: Record<string, number> = {}; ctx.lmCounters = { inc: (k: string) => { inv[k] = (inv[k] || 0) + 1; } };
    const ws0 = h.ws, type0 = h.serverType;
    const seven = () => pkt([50, ...u32(2), ...f32(0.25), 200, 10, 30, ...f32(0.75), 1, 2, 3]);
    const kept = (p: number[] | undefined, rgb: string[] | null | undefined) => h.pieChart === p && h.pieChartRgb === rgb;
    h.serverType = 'agario'; h.ws = 'wss://live-arena-abc.agar.io:443';
    check('50 official: exact 7-byte records give the colours', () => (h.handleMessage(seven()),
        h.pieChart!.length === 2 && h.pieChartRgb![0] === 'rgb(200,10,30)' && h.pieChartRgb![1] === 'rgb(1,2,3)'));
    let p = h.pieChart, rgb = h.pieChartRgb;
    check('50 official: a truncated 7-byte record is rejected, the previous pie kept, counted', () => (h.handleMessage(pkt([50, 1, 0, 0, 0, 0, 0, 128, 63, 1, 2])),
        kept(p, rgb) && inv.invalidPackets === 1));
    check('50 official live: 4-byte records are rejected (previous pie kept)', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.4), ...f32(0.6)])), kept(p, rgb) && inv.invalidPackets === 2));
    check('50 official: trailing bytes after the records are rejected', () => (h.handleMessage(pkt([50, ...u32(1), ...f32(1), 1, 2, 3, 9])), kept(p, rgb) && inv.invalidPackets === 3));
    check('50 official: no teams (count 0, nothing after) is an empty pie', () => (h.handleMessage(pkt([50, ...u32(0)])), h.pieChart!.length === 0 && h.pieChartRgb === null));
    h.handleMessage(seven()); p = h.pieChart; rgb = h.pieChartRgb;
    h.serverType = 'private'; h.ws = 'wss://example.tld:443';
    check('50 private server: 4-byte records are the legacy layout', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.4), ...f32(0.6)])),
        h.pieChart!.length === 2 && Math.abs(h.pieChart![0] - 0.4) < 1e-6 && h.pieChartRgb === null));
    p = h.pieChart; rgb = h.pieChartRgb;
    check('50 private server: the truncated 7-byte record is not taken as 4-byte records', () => (h.handleMessage(pkt([50, 1, 0, 0, 0, 0, 0, 128, 63, 1, 2])), kept(p, rgb) && inv.invalidPackets === 4));
    check('50 private server: trailing bytes after 4-byte records are rejected', () => (h.handleMessage(pkt([50, ...u32(1), ...f32(1), 9])), kept(p, rgb) && inv.invalidPackets === 5));
    check('50 private server: exact 7-byte records give the colours', () => (h.handleMessage(seven()), h.pieChartRgb && h.pieChartRgb[1] === 'rgb(1,2,3)'));
    h.serverType = 'agario'; h.ws = 'wss://imsolo.pro.replay:2000';
    check('50 replay of an official recording: 4-byte records accepted (legacy)', () => (h.handleMessage(pkt([50, ...u32(2), ...f32(0.4), ...f32(0.6)])),
        h.pieChart!.length === 2 && h.pieChartRgb === null));
    p = h.pieChart; rgb = h.pieChartRgb;
    check('50 replay: a truncated record is still rejected', () => (h.handleMessage(pkt([50, 1, 0, 0, 0, 0, 0, 128, 63, 1, 2])), kept(p, rgb) && inv.invalidPackets === 6));
    check('50 replay: 7-byte records give the colours', () => (h.handleMessage(seven()), h.pieChartRgb && h.pieChartRgb[0] === 'rgb(200,10,30)'));
    h.ws = 'wss://example.tld:443'; h.isLegendWorld = true;
    check('50 Expanding Land (isLegendWorld): 4-byte records accepted', () => (h.handleMessage(pkt([50, ...u32(1), ...f32(1)])), h.pieChart!.length === 1 && h.pieChartRgb === null));
    delete h.isLegendWorld; h.ws = ws0; h.serverType = type0; delete ctx.lmCounters;
}
/* AP-01: a compressed 102 message */
{
    const mA = src.indexOf('        onMobileData: function (msg) {'), mB = src.indexOf('        unpackageMessage: function (r) {', mA);
    const scA = src.indexOf('        _lmProtoStillCurrent('), scB = scA >= 0 ? src.indexOf('\n        },', scA) + 10 : -1;
    const scSrc = scA >= 0 && scB > scA ? ',\n' + src.slice(scA, scB).replace(/,\s*$/, '') : '';
    const acA = src.indexOf('        _lmAccountResponseContext() {'), acB = src.indexOf('\n        },', acA) + 10;
    const acSrc = acA >= 0 && acB > acA ? ',\n' + src.slice(acA, acB).replace(/,\s*$/, '') : '';
    const rA = src.indexOf('function lmReplayResetWorld() {'), rB = src.indexOf('window.lmReplayResetWorld = lmReplayResetWorld;', rA);
    check('onMobileData and lmReplayResetWorld found', () => mA > 0 && mB > mA && rA > 0 && rB > rA);
    const om = vm.runInContext('({' + src.slice(mA, mB).replace(/,\s*$/, '') + scSrc + acSrc + '})', ctx) as Record<string, unknown>;
    vm.runInContext(src.slice(rA, rB), ctx);
    const counts: Record<string, number> = {}; ctx.lmCounters = { inc: (k: string) => { counts[k] = (counts[k] || 0) + 1; } };
    ctx.application.flushData = () => { };
    let resolveInflate: (v: { type: number }) => void;
    ctx.decodeMobileData = () => ({ compressedData: [1] });
    ctx.decodeCompressedMobileData = () => new Promise((r) => { resolveInflate = r; });
    const got: Array<{ uncompressedData: { type: number } }> = [];
    const lmA = Object.assign({ _connectSeq: 90, socket: {}, _lmWorldReset: worldReset, unpackageMessage: (r: { uncompressedData: { type: number } }) => got.push(r) }, om) as unknown as PacketHandler & { onMobileData(msg: ArrayBuffer): void; unpackageMessage(r: { uncompressedData: { type: number } }): void; accessTokenSent?: boolean; _lmAuthSendSerial?: number };
    const drive = async (reset: boolean): Promise<void> => {
        lmA.onMobileData(new ArrayBuffer(2));
        if (reset) { ctx.legendmod = lmA; ctx.lmReplayResetWorld(); }
        resolveInflate!({ type: 1 }); await new Promise((r) => setTimeout(r, 0));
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
        const accountDrive = async (type: number, change?: () => void): Promise<void> => {
            lmA.onMobileData(new ArrayBuffer(2));
            if (change) change();
            resolveInflate!({ type });
            await new Promise((r) => setTimeout(r, 0));
        };
        await accountDrive(75, () => { lmA._lmAccountResponseEpoch = 1; });
        check('102 inflate: old wallet update discarded after account reset', () => got.length === before && counts.obsoleteAsyncProto === 2);
        await accountDrive(11, () => { ctx.master!.authGeneration!++; });
        check('102 inflate: old login response discarded after auth generation changes', () => got.length === before && counts.obsoleteAsyncProto === 3);
        await accountDrive(147, () => { ctx._lwAuth!.attemptId++; });
        check('102 inflate: old friend update discarded after auth attempt changes', () => got.length === before && counts.obsoleteAsyncProto === 4);
        await accountDrive(62, () => { ctx.master!.authGeneration!++; });
        check('102 inflate: mixed gameplay message still processed after account transition', () => got.length === before + 1);
        await accountDrive(131);
        check('102 inflate: current account response accepted', () => got.length === before + 2 && got[got.length - 1].uncompressedData.type === 131);
        /* AUTH-FB-2: a compressed type-11 login reply of the token sent on this socket, inflating while
         * master.authGeneration changes for the same login (a token refresh, a profile or status callback):
         * applied, so loginConfirmed comes and the realm check stops waiting. A logout or a newer token
         * sent meanwhile: the reply is another login's, dropped. */
        const acct = { authGeneration: 10 }, lwa = { attemptId: 5 };
        ctx.master = acct; ctx._lwAuth = lwa;
        lmA.accessTokenSent = true; lmA._lmAuthSendSerial = 1;
        const b2 = got.length, obs2 = counts.obsoleteAsyncProto || 0;
        await accountDrive(11, () => { acct.authGeneration++; });
        check('102 inflate (AUTH-FB-2): the login reply of the token sent, across an auth generation bump of the same login: applied',
            () => got.length === b2 + 1 && got[got.length - 1].uncompressedData.type === 11 && counts.obsoleteAsyncProto === obs2);
        await accountDrive(11, () => { acct.authGeneration++; lmA.accessTokenSent = false; });
        check('102 inflate (AUTH-FB-2): ... across a logout (the token no longer counts as sent): dropped',
            () => got.length === b2 + 1 && counts.obsoleteAsyncProto === obs2 + 1);
        lmA.accessTokenSent = true;
        await accountDrive(11, () => { acct.authGeneration++; lmA._lmAuthSendSerial = 2; });
        check('102 inflate (AUTH-FB-2): ... across a newer token sent on the socket (another login): dropped',
            () => got.length === b2 + 1 && counts.obsoleteAsyncProto === obs2 + 2);
        await accountDrive(75, () => { acct.authGeneration++; });
        check('102 inflate (AUTH-FB-2): another account reply (75) across the same bump: still dropped',
            () => got.length === b2 + 1 && counts.obsoleteAsyncProto === obs2 + 3);
        await accountDrive(11, () => { lwa.attemptId++; });
        check('102 inflate (AUTH-FB-2): a login reply across a new Legend World auth attempt: still dropped',
            () => got.length === b2 + 1 && counts.obsoleteAsyncProto === obs2 + 4);
        delete lmA.accessTokenSent; delete lmA._lmAuthSendSerial;
        ctx.master = previousMaster; ctx._lwAuth = previousAuth;
        delete ctx.lmCounters;
        _lmPacketsRest();
    })();
}
function _lmPacketsRest(): void {
    check('no uncaught errors logged', () => !warns.some((w) => w.startsWith('ERROR')));

    /* FB friend lookup (_lmFbFriend) */
    {
        const a = src.indexOf('var _lmFbIdx = '), b = src.indexOf('\n}', src.indexOf('function _lmFbFriend(', a));
        check('FB friend index found', () => a > 0 && b > a);
        vm.runInContext(src.slice(a, b + 2), ctx);
        const F = ctx._lmFbFriend;
        const find = (list: Array<{ id: unknown; fbId: string }>, id: unknown) => list.find((e) => e.id === id);
        let same = true, seed = 7;
        const rnd = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
        const ids: unknown[] = [0, 1, 2, 3, 7, 4294967295, 'isPlayer', undefined, NaN, -0];
        for (let round = 0; round < 300 && same; round++) {
            const list: Array<{ id: unknown; fbId: string }> = [];
            for (let i = rnd(8); i > 0; i--) list.push({ id: ids[rnd(ids.length)], fbId: 'f' + round + '_' + i });
            for (const id of ids) if (F(list, id) !== find(list, id)) same = false;
            list.push({ id: 3, fbId: 'late' });
            for (const id of ids) if (F(list, id) !== find(list, id)) same = false;
            list.length = 0;
            if (F(list, 3) !== undefined) same = false;
        }
        check('FB friend index: same first match as find (duplicates, undefined, NaN, -0, growth, reset)', () => same);
        ctx.LM = h;
        h.handleMessage(pkt([5, 7, 0, 0, 0, 120, 0]));
        h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
        check('FB friend on the leaderboard', () => h.fbOnline.length === 1 && h.leaderboard[0].isFBFriend === 'x');
        h.handleMessage(pkt([5]));
        h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
        check('FB friends list replaced: the old friend is not found', () => h.fbOnline.length === 0 && h.leaderboard[0].isFBFriend === false);
    }
    /* The ghost list (69) and the board (53 / 49) */
    {
        ctx.legendmod = { vector: [[0, 0]], vnr: 0 };
        Object.assign(h, { isInView: () => true, calculatebgpi: () => 4, translateX: (x: number) => x, translateY: (y: number) => y });
        const lb = (...rows: string[]): DataView => pkt(([] as number[]).concat([53], ...rows.map((r) => (r === 'me' ? [8] : [2].concat(Array.from(r, (ch) => ch.charCodeAt(0)), [0])))));
        const g69 = (n: number): DataView => { const b = [69, n & 255, n >> 8]; for (let i = 0; i < n; i++) b.push(i, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 0); return pkt(b); };
        const lv = (): string => [0, 1].map((i) => ctx.lmGhostRowLevel(h, i)).join('');
        const run = (seq: number, ...steps: Array<number | DataView>): string => { h._connectSeq = seq; h._lmLbConn = undefined; h._lmGhostRows = null; for (const p of steps) { if (typeof p === 'number') h._connectSeq = p; else h.handleMessage(p); } return lv(); };
        check('ghost rows: board then list: the board\'s rows, no board since (1)', () => run(20, lb('a', 'b'), g69(2)) === '11' && h._lmGhostRows === h.leaderboard && h.ghostCells!.length === 2);
        check('ghost rows: the next board shows the same order: bracketed (2)', () => run(21, lb('a', 'b'), g69(2), lb('a', 'b')) === '22');
        check('ghost rows: the next board reorders them: each ghost one of two players (3), the old rows kept for the list', () => run(22, lb('a', 'b'), g69(2), lb('b', 'a')) === '33' && h._lmGhostRows![0].nick === 'a' && h._lmGhostRowsNext![0].nick === 'b');
        check('ghost rows: my row moves up in the next board: one of two (3: my mark a hypothesis only)', () => run(23, lb('b', 'me'), g69(2), lb('me', 'b')) === '33');
        check('ghost rows: the list before any board of this connection: not known, a board after it neither', () => run(24, g69(2)) === '00' && lv() === '00' && (h.handleMessage(lb('a', 'b')), lv()) === '00');
        check('ghost rows: a new list after that board: its rows (1)', () => (h.handleMessage(g69(2)), lv()) === '11');
        check('ghost rows: a list longer than the board: not known', () => run(25, lb('a'), g69(2)) === '00');
        check('ghost rows: an empty board, a list of one: not known; an empty list: no rows needed', () => run(26, lb(), g69(1)) === '00' && (h.handleMessage(g69(0)), h.ghostCells!.length === 0));
        check('ghost rows: a board longer than the list (the player count): the list\'s rows (1, then 2)', () => run(27, lb('a', 'b', 'c'), g69(2)) === '11' && (h.handleMessage(lb('a', 'b', 'x')), lv()) === '22');
        check('ghost rows: a board cut short after the list (one we could not read): not known until the next list',
            () => run(28, lb('a', 'b'), g69(2), pkt([53, 6, 98, 0, 7, 0])) === '00' && (h.handleMessage(lb('a', 'b')), lv()) === '00' && (h.handleMessage(g69(2)), lv()) === '11');
        check('ghost rows: a cut list keeps the list and its rows', () => run(29, lb('a', 'b'), g69(2), pkt([69, 2, 0, 1])) === '11' && h.ghostCells!.length === 2);
        check('ghost rows: reconnect (a new connection number): the old list\'s rows not known', () => run(30, lb('a', 'b'), g69(2), 31) === '00');
        check('ghost rows: the board of the old connection, a list of the new one: not known', () => run(32, lb('a', 'b'), 33, g69(2)) === '00');
        check('ghost rows: private board (49) then list: its rows (1)', () => run(34, pkt([49, 2, 0, 0, 0, 0, 0, 0, 0, 97, 0, 1, 0, 0, 0, 98, 0]), g69(2)) === '11' && h.leaderboard[1].id === 'isPlayer');

        const names = (): string => [0, 1].map((i) => { const n = ctx.lmGhostName(h, i); return n === null ? '-' : n; }).join('');
        const isRow = (): string => [0, 1].map((i) => (ctx.lmGhostIsRow(h, i, h.leaderboard[i]) ? 1 : 0)).join('');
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
    /* Idea 01 2.1 */
    {
        const row0 = (): LbRow | undefined => h.leaderboard[0];
        const wire = (r: LbRow | undefined): string | undefined => r && r.wireId + '/' + r.hasWireId;
        check('wire id: flag 4 kept as wireId beside id', () => (h.handleMessage(pkt([53, 6, 97, 0, 7, 1, 0, 0])), row0()!.id === 263 && wire(row0()) === '263/true'));
        check('wire id: a sent 0 is an id (hasWireId)', () => (h.handleMessage(pkt([53, 6, 97, 0, 0, 0, 0, 0])), row0()!.id === 0 && wire(row0()) === '0/true'));
        check('wire id: no flag 4, none (0, hasWireId false)', () => (h.handleMessage(pkt([53, 2, 97, 0])), row0()!.id === 0 && wire(row0()) === '0/false'));
        check('wire id: the own row keeps id \'isPlayer\' and its wire id', () => (h.handleMessage(pkt([53, 12, 9, 0, 0, 0, 6, 98, 0, 4, 0, 0, 0])),
            row0()!.id === 'isPlayer' && row0()!.nick === 'me' && wire(row0()) === '9/true' && h.playerPosition === 1 && h.leaderboard[1].id === 4 && wire(h.leaderboard[1]) === '4/true'));
        check('wire id: an own row without flag 4 has none', () => (h.handleMessage(pkt([53, 8])), row0()!.id === 'isPlayer' && wire(row0()) === '0/false'));
        check('wire id: raw 54 after its header', () => (h.handleMessage(pkt([54, 5, 0, 6, 97, 0, 3, 0, 0, 0])), h.leaderboard.length === 1 && row0()!.nick === 'a' && wire(row0()) === '3/true'));
        h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
        const kept = h.leaderboard;
        check('wire id: a cut board keeps the previous rows with their wire ids', () => (h.handleMessage(pkt([53, 6, 97, 0, 5, 0, 0, 0, 6, 98, 0, 1, 0])),
            h.leaderboard === kept && wire(row0()) === '7/true' && row0()!.id === 7));
        const dl = { serverType: h.serverType, playerCellIDs: h.playerCellIDs, indexedCells: h.indexedCells };
        Object.assign(h, { serverType: 'deltio', playerCellIDs: [1], indexedCells: { 1: { accID: 5 } } });
        check('wire id: delt.io own row (its account id): id \'isPlayer\', wireId the account id', () => (h.handleMessage(pkt([53, 6, 98, 0, 5, 0, 0, 0, 6, 99, 0, 6, 0, 0, 0])),
            row0()!.id === 'isPlayer' && wire(row0()) === '5/true' && h.leaderboard[1].id === 6 && wire(h.leaderboard[1]) === '6/true'));
        Object.assign(h, dl);
        const seen: string[] = []; ctx._lmProtocolAuditEnabled = true;
        ctx.lmProtocolAudit = { add() { }, lb54(_lm, v) { seen.push('h' + v); }, lb54Board(lm, v, n, own, fr) { seen.push([lm === h, v, n, own, fr].join()); } };
        const fb0 = h.fbOnline; h.fbOnline = [{ id: 99 }];
        h.handleMessage(pkt([54, 2, 0, 22, 97, 0, 7, 0, 0, 0, 30, 98, 0, 9, 0, 0, 0]));
        h.fbOnline = fb0;
        h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
        h.handleMessage(pkt([54, 3, 0, 6, 97, 0, 7, 0]));
        check('54 with the inventory on: header, then rows / own row / flag-16 friends of the whole board only', () => seen.join(' ') === 'h2 true,2,2,2,2 h3');
        const gb: string[] = []; ctx.lmProtocolAudit.ghostByte = (lm, v, k, g) => gb.push([lm === h, v, k, g === h.ghostCells![k]].join());
        h.handleMessage(pkt([69, 2, 0, 1, 0, 0, 0, 2, 0, 0, 0, 100, 0, 0, 0, 0xa5, 3, 0, 0, 0, 4, 0, 0, 0, 50, 0, 0, 0, 0x3c]));
        h.handleMessage(pkt([69, 2, 0, 1, 0, 0, 0, 2, 0, 0, 0, 100, 0, 0, 0, 0xa5]));
        check('69 with the inventory on: last byte, rank and ghost per record of a whole list only', () => gb.join(' ') === 'true,165,0,true true,60,1,true');
        delete ctx._lmProtocolAuditEnabled; delete ctx.lmProtocolAudit;
    }
    /* #51 */
    {
        const loads: Array<[string, unknown]> = [];
        const oldMap = ctx.application.customSkinsMap, oldCache = ctx.application.customSkinsCache, oldLoad = ctx.application.loadSkin;
        const oldLb = h.leaderboard, oldFb = h.fbOnline, oldLm = ctx.LM;
        ctx.LM = h;
        ctx.application.customSkinsMap = {}; ctx.application.customSkinsCache = {};
        ctx.application.loadSkin = (_c: unknown, u: string, t?: unknown) => loads.push([u, t]);
        h.leaderboard = [];
        h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
        const unknownOk = h.fbOnline.length === 1 && !('undefinedfacebookskin' in ctx.application.customSkinsMap) && loads.length === 0;
        h.handleMessage(pkt([53, 6, 65, 108, 101, 120, 0, 7, 0, 0, 0]));
        const deferredOk = ctx.application.customSkinsMap['Alexfacebookskin'] === 'https://graph.facebook.com/123/picture?type=square&width=720&height=720' && loads.length === 1;
        h.handleMessage(pkt([5, 9, 0, 0, 0, 52, 53]));
        const cutTermOk = h.fbOnline.length === 1 && h.fbOnline[0].id === 7 && ctx.application.customSkinsMap['Alexfacebookskin'];
        h.handleMessage(pkt([5, 9, 0, 0, 0, 52, 0, 1, 2]));
        const cutTailOk = h.fbOnline.length === 1 && h.fbOnline[0].id === 7;
        h.handleMessage(pkt([5, 9, 0, 0, 0, 0]));
        const emptyFbOk = h.fbOnline.length === 1 && h.fbOnline[0].id === 7;
        h.leaderboard = [{ id: 7, nick: 'Alex' }, { id: 8, nick: 'Alex' }] as LbRow[];
        h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
        const dupCleared = !('Alexfacebookskin' in ctx.application.customSkinsMap);
        const expectedUrl = 'https://graph.facebook.com/123/picture?type=square&width=720&height=720';
        let protoKeysOk = true;
        for (const nick of ['Alex', 'constructor', '__proto__', 'toString', 'hasOwnProperty']) {
            const nb = Array.from(Buffer.from(nick, 'utf8'));
            const k = nick + 'facebookskin';
            ctx.application.customSkinsMap = {};
            loads.length = 0;
            h.fbOnline = [];
            h.leaderboard = [{ id: 7, nick }] as LbRow[];
            h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
            h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
            if (ctx.application.customSkinsMap[k] !== expectedUrl || loads.length !== 1) protoKeysOk = false;
            h.handleMessage(pkt([5]));
            if ((k in ctx.application.customSkinsMap) || h.fbOnline.length !== 0) protoKeysOk = false;
            loads.length = 0;
            h.leaderboard = [];
            h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
            h.handleMessage(pkt([53, 6, ...nb, 0, 7, 0, 0, 0]));
            if (ctx.application.customSkinsMap[k] !== expectedUrl || loads.length !== 1) protoKeysOk = false;
            h.handleMessage(pkt([53, 6, ...nb, 0, 7, 0, 0, 0, 6, ...nb, 0, 8, 0, 0, 0]));
            if (k in ctx.application.customSkinsMap) protoKeysOk = false;
            h.leaderboard = [{ id: 7, nick }, { id: 8, nick }] as LbRow[];
            h.handleMessage(pkt([5, 7, 0, 0, 0, 49, 50, 51, 0]));
            if (k in ctx.application.customSkinsMap) protoKeysOk = false;
        }
        ctx.application.customSkinsMap = oldMap; ctx.application.customSkinsCache = oldCache; ctx.application.loadSkin = oldLoad;
        h.leaderboard = oldLb; h.fbOnline = oldFb; ctx.LM = oldLm;
        check('#51: op5/53 defer skin load, avoid undefinedfacebookskin, keep valid state on truncation, guard duplicate and prototype-key nicks',
            () => unknownOk && deferredOk && cutTermOk && cutTailOk && emptyFbOk && dupCleared && protoKeysOk);
    }
    /* #50 */
    {
        const camPkt = (x: number, y: number, sc: number): DataView => {
            const b = new ArrayBuffer(13), d = new DataView(b);
            d.setUint8(0, 17); d.setFloat32(1, x, true); d.setFloat32(5, y, true); d.setFloat32(9, sc, true);
            return d;
        };
        const oldLm = ctx.legendmod, oldTx = h.translateX, oldTy = h.translateY, oldFr = h._lmMbFramed;
        const snap = () => [h.viewX, h.viewXTrue, h.viewY, h.viewYTrue, h.scale];
        ctx.legendmod = { vector: [[0, 0]], vnr: 0 };
        h.translateX = (v: number) => v; h.translateY = (v: number) => v; h._lmMbFramed = false;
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
    /* #54 */
    {
        const reg: Array<[string, string]> = [];
        const oldCore = ctx.core, oldMap = ctx.application.customSkinsMap, oldSt = h.serverType;
        ctx.core = { registerSkin: (n, _b, u) => reg.push([n, u]) };
        ctx.application.customSkinsMap = {}; h.serverType = 'private';
        const utf8 = (s: string): number[] => [...Buffer.from(s, 'utf8'), 0];
        const row = (me: number, n: string): number[] => [me ? 1 : 0, 0, 0, 0, ...utf8(n)];
        const u32 = (v: number): number[] => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
        h.handleMessage(pkt([49, ...u32(5), ...row(0, 'Ã©'), ...row(0, 'Δημήτρης'), ...row(0, '😀'), ...row(0, 'a}b'), ...row(1, '{hero}Alice}2')]));
        const nicks = h.leaderboard.map((r) => r.nick);
        const botKey = ctx.application.customSkinsMap["Alice}2's imsolo.pro bot"];
        ctx.core = oldCore; ctx.application.customSkinsMap = oldMap; h.serverType = oldSt;
        check('#54: op49 keeps UTF-8 nicknames intact (no double-decode) and strips only leading {skin}',
            () => JSON.stringify(nicks) === JSON.stringify(['Ã©', 'Δημήτρης', '😀', 'a}b', 'Alice}2']) &&
                reg.length === 1 && reg[0][0] === 'Alice}2' && botKey === 'https://dkyriak.github.io/imsolo/hero.png');
    }
    /* #56 & #57 */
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
        const big = new Uint8Array(1200).fill(0x20);
        const poison = Buffer.from('google$BADOUTERUID_12345678\u0012ABC\u0018(', 'utf8');
        big.set(poison, 0); big.set(poison, 900);
        const shortType11 = [102, 8, 1, 18, 2, 8, 11];
        big.set(shortType11, 128);
        ctx.agarioUID = undefined; ctx.testobjects = undefined; ctx.testobjects2 = undefined;
        h.handleMessage(new DataView(big.buffer, 128, shortType11.length));
        const shortOk = ctx.agarioUID === undefined && ctx.testobjects === undefined;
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
        const largeBuf = new Uint8Array(1300).fill(0x20);
        largeBuf.set(poison, 0);
        const off = 100;
        const innerStr = Buffer.from('google$INNERUID_123456789\u0012999\u0018(', 'utf8');
        const innerLen = 2 + 2 + innerStr.length;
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
    /* #81 CE-11 */
    {
        const prevNd = h._lmND, prevSeq = h._connectSeq, prevWs = h.ws, prevGen = h.generateClientKey, prevMaster = ctx.master;
        const prevInt = h.connectionIntegrity, prevSock = h.socket;
        const calls: string[] = [];
        h.ws = 'wss://live-arena-test.agar.io:443';
        h.connectionIntegrity = true;
        h.socket = { close() { calls.push('closed'); } };
        ctx.master = { login() { calls.push('login'); } };
        h._connectSeq = 91;
        h._lmND = { live: true, t0: 1, hidden: false, visAt: 0, msgAt: 0, wMsgAt: 0, seq: 91, openAt: 1, sent254: true, sent255: true, rx241: false, keyFailed: false, keyReady: false, worldApplied: false };
        const seenKeys: number[][] = [];
        h.generateClientKey = (_ws: string, keyBytes: Uint8Array) => { seenKeys.push(Array.from(keyBytes)); return 0x12345678; };
        const raw241 = new Uint8Array([0x88, 0x88, 0x88, 0x88, 241, 1, 2, 3, 4, 65, 66, 67, 0x99, 0x99, 0x99, 0x99]);
        h.handleMessage(new DataView(raw241.buffer, 4, 8));
        const subviewOk = seenKeys.length === 1 && seenKeys[0].join(',') === '65,66,67' &&
            h._lmND.rx241 === true && h._lmND.keyFailed === false && h._lmND.keyReady === true && calls.join(',') === 'login';
        h.generateClientKey = () => { throw new Error('bad key'); };
        h.handleMessage(pkt([241, 1, 2, 3, 4, 65]));
        const failOk = h._lmND.rx241 === true && h._lmND.keyFailed === true && h._lmND.keyReady === false && calls.includes('closed');
        h._lmND = prevNd; h._connectSeq = prevSeq; h.ws = prevWs; h.generateClientKey = prevGen; ctx.master = prevMaster;
        h.connectionIntegrity = prevInt; h.socket = prevSock;
        check('#81 CE-11: op241 respects DataView byteOffset/byteLength and separates rx241 vs keyFailed/keyReady', () => subviewOk && failOk);
    }
    /* #91 CV-03 */
    {
        const spSrc = _lmReadSource(_lmResolvePath('ogario/' + 'spect.js')).replace(/\r\n/g, '\n');
        const uStart = spSrc.indexOf('    updateCells(view, offset) {');
        const retIdx = uStart >= 0 ? spSrc.indexOf('\n        return true;\n    }', uStart) : -1;
        const uEnd = retIdx >= 0 ? retIdx + '\n        return true;\n    }'.length : -1;
        const scCalls: Array<[string, string | null, string]> = [];
        const scLm = {
            gameMode: ':ffa', serverType: '', cells: [], foodMulti: [], viruses: [], indexedCells: {} as Record<string, unknown>, fbOnline: [], cellcolors: Object.create(null) as Record<string, string>,
            rgb2Hex: (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => (v + 256).toString(16).slice(1)).join(''),
            vanillaskins: (n: string, sk: string | null, c: string) => scCalls.push([n, sk, c])
        };
        const scCtx = {
            window: null as unknown, legendmod: scLm, defaultmapsettings: {}, defaultSettings: { foodColor: '#fff' }, application: { teamPlayers: [] },
            lmSpectIdx: () => ({ push: (a: unknown[], v: unknown) => a.push(v) }),
            lmMbWorldPacket: () => { }, lmObsTrack: () => { }, lmObsVelocity: () => { },
            lmFoodTouch: () => { }, lmFoodAdd: () => { }, _lmFoodFeeds: () => false, lmMbApplyLook: () => { },
            legendmod1: function (this: Record<string, unknown>, id: string, x: number, y: number, size: number, color: string, food: boolean, virus: boolean) {
                Object.assign(this, { id, x, y, size, color, isFood: food, isVirus: virus, removeCell() { } });
            },
            console, performance: { now: () => 0 }, Math, Date, Map, Set, Array, String, Number, DataView, RangeError, escape, decodeURIComponent
        };
        scCtx.window = scCtx;
        vm.createContext(scCtx);
        /* the record readers updateCells calls as statics of the Spect class (PERF-06b), loaded from the class as the runtime has them */
        vm.runInContext('var Spect = class {\n' + testHelpers.needBlock(spSrc, '    static _lmWuText(view, at) {', 'spect.js') + '\n' + testHelpers.needBlock(spSrc, '    static _lmHex(r, g, b) {', 'spect.js') + '\n};', scCtx);
        const spBody = uStart >= 0 && uEnd > uStart ? spSrc.slice(uStart, uEnd) : '';
        const spProto = spBody ? vm.runInContext('({' + spBody + '})', scCtx) as { updateCells(v: SpectDataView, o: number): boolean } : null;
        const mkView = (arr: number[]): SpectDataView => {
            const dv = new DataView(new Uint8Array(arr).buffer) as SpectDataView;
            dv.readUInt16LE = function (o: number) { return this.getUint16(o, true); };
            dv.readUInt32LE = function (o: number) { return this.getUint32(o, true); };
            dv.readInt32LE = function (o: number) { return this.getInt32(o, true); };
            dv.readUInt8 = function (o: number) { return this.getUint8(o); };
            return dv;
        };
        const u16 = (v: number): number[] => [v & 255, (v >> 8) & 255], u32 = (v: number): number[] => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
        const zstr = (s: string): number[] => [...Buffer.from(s, 'utf8'), 0];
        const mkPkt = (recBytes: number[]): SpectDataView => mkView([...u16(0), ...recBytes, ...u32(0), ...u16(0)]);
        const idsMap = new Map<number, unknown>();
        const spObj = spProto ? Object.assign(Object.create(spProto) as { updateCells(v: SpectDataView, o: number): boolean }, {
            number: 2, integrity: true, connectionGeneration: 1,
            _lmIdsFor: () => idsMap, _lmCellOf: (ids: Map<number, unknown>, raw: number, id: string) => ids.get(raw) || scLm.indexedCells[id] || null,
            _lmOwnsId: () => false, _lmBadWorldUpdate: () => { }, _lmWuLayout: () => 'agar', _lmTileSync: () => { }, _lmAnchorPush: () => null,
            newID: (r: number) => 'u2_' + r, getX: (x: number) => x, getY: (y: number) => y
        }) : null;
        const realId = '%custom_1a6113a4-8cfc-4f5b-9de6-38c150bba606_e7ed0605-832c-41f1-8d3c-2be405c78a0a';
        let okSpect = false;
        if (spObj) {
            spObj.updateCells(mkPkt([...u32(50), ...u32(10), ...u32(20), ...u16(80), 2 | 8, 100, 120, 140, ...zstr('SpecP')]), 0);
            spObj.updateCells(mkPkt([...u32(50), ...u32(10), ...u32(20), ...u16(80), 4, ...zstr(realId)]), 0);
            spObj.updateCells(mkPkt([...u32(51), ...u32(30), ...u32(40), ...u16(80), 4 | 8, ...zstr('%custom_Combo_1'), ...zstr('Combo')]), 0);
            const countBeforeExcluded = scCalls.length;
            spObj.updateCells(mkPkt([...u32(52), ...u32(0), ...u32(0), ...u16(100), 1 | 4, ...zstr('%custom_Vir_1')]), 0);
            spObj.updateCells(mkPkt([...u32(53), ...u32(0), ...u32(0), ...u16(35), 32 | 4, ...zstr('%custom_Ej_1')]), 0);
            spObj.updateCells(mkPkt([...u32(54), ...u32(0), ...u32(0), ...u16(15), 128 | 4, 1, ...zstr('%custom_Food_1')]), 0);
            scLm.gameMode = ':teams';
            spObj.updateCells(mkPkt([...u32(55), ...u32(0), ...u32(0), ...u16(80), 4, ...zstr('%custom_Teams_1')]), 0);
            scLm.gameMode = ':ffa';
            let threwTrunc = false;
            try {
                spObj.updateCells(mkView([...u16(0), ...u32(56), ...u32(0), ...u32(0), ...u16(80), 128 | 4, 4, ...zstr('%custom_Trunc_1'), 1, 2]), 0);
            } catch (_e) { threwTrunc = true; }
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
