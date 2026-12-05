/* Outgoing and incoming packet bounds, byte for byte, with the real code cut out of
 * ogario/ogario.v4.js (LM: createView, sendBuffer, sendMessage, sendAction, sendPosition, the
 * standard and Garix handshakes, shiftMessage/shiftKey, application.sendBuffer/strToBuff/
 * buildChat99View, core.proxy/proxyMobileData, handleMessage opcode 16 and replay recording),
 * ogario/spect.js (Spect: onopen handshake, sendBuffer, sendMessage, sendAction, sendPosition,
 * shiftMessage/shiftKey), the one cipher both call (runtime-globals.js lmShiftKey / lmShiftMessage,
 * DUP-03), LMexpress/standby-server.js (the team relay send adapter) and
 * ogario/modules/replaystudio.js (replay files to packets).
 * node developers/tests/sendbounds.js [ogario.v4.js] [spect.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import differential = require('./lib/differential');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath, readProtocolAdapters: _lmReadProtocolAdapters } = sourcePaths;
const { block, sendSteps, runSendSteps, fixture } = differential;
const root = path.join(__dirname, '..', '..');
const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
const src = read(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const spectSrc = read(process.argv[3] || _lmResolvePath('ogario/' + ('spect.js')));
const standbySrc = read(path.join(root, 'LMexpress', 'standby-server.js'));
const studioSrc = read(_lmResolvePath('ogario/modules/' + ('replaystudio.js')));
let failed = 0;
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

const need: string[] = [];
const get = (text: string, start: string, from?: number): string => { const b = block(text, start, from); if (!b) need.push(start.trim()); return b || ''; };
const between = (text: string, a: string, b: string): string => { const i = text.indexOf(a), j = text.indexOf(b, i + 1); if (i < 0 || j < 0) { need.push(a.trim()); return ''; } return text.slice(i + a.length, j); };

/* ---- the code under test ---- */
const lmParts = ['        isSocketOpen() {', '        createView(t) {', '        sendBuffer(data) {', '        sendMessage(message) {', '        sendAction(action) {', '        _lmSplitSent() {',
    '        sendPosition(cell, target2, specialcommand, periodic) {', '        _startGarixPing() {', '        _lmConnIs(kind) {', '        generateClientKey(ip, options) {']
    .map((m) => get(src, m, m === '        isSocketOpen() {' ? src.indexOf('        _startGarixPing() {') - 400 : 0));
lmParts.push(get(src, '        "shiftMessage": function (view, key, write) {'), get(src, '        "shiftKey": function (key) {'));
const cipherSrc = [get(src, '\nfunction lmShiftKey('), get(src, '\nfunction lmGenerateClientKey('), get(src, '\nfunction lmShiftMessage('), get(src, '\nfunction lmSendViewBytes('), get(src, '\nfunction lmSendCipherSequence(')].join('\n');
/* the handshakes: since #80 A6 the protocol adapters' onOpen (engine/core/protocols/, run in the
 * context below, chosen as LM.onOpen chooses them); a source from before keeps them in LM.onOpen */
const adapterSrc = src.indexOf('window.lmProtocolAdapterFor = function') >= 0 ? _lmReadProtocolAdapters() : '';
if (adapterSrc) {
    lmParts.push('_hsStandard() { window.lmProtocolAdapterFor(this).onOpen(this); }', '_hsGarix() { window.lmProtocolAdapterFor(this).onOpen(this); }');
} else {
    const hsStd = between(src, '                // ===== Standard Handshake: 0xFE + 0xFF =====', '            } // end of non-garix handshake');
    const hsGarixAt = src.indexOf("            else if (this.serverType === 'garix') {\n                this.garixProtocol = 1;");
    const hsGarix = hsGarixAt < 0 ? (need.push('garix handshake'), '{}') : block(src, '{', hsGarixAt)!;
    lmParts.push('_hsStandard() {' + hsStd + '}', '_hsGarix() ' + hsGarix);
}
const appParts = ['        isSocketOpen() {', '        writeUint32(data, value) {', '        createView(value) {', '        strToBuff(offset, str) {', '        sendBuffer(value) {', '        buildChat99View(text) {']
    .map((m) => get(src, m));
const coreParts = ['        proxyMobileData(arr = []) {', '        proxy(data) {'].map((m) => get(src, m));
const handler = (() => {
    const a = src.indexOf('        handleMessage(data) {\n'), b = src.indexOf('        countPps() {', a);
    if (a < 0 || b < 0) { need.push('handleMessage'); return ''; }
    return src.slice(a, b).replace(/,\s*$/, '');
})();
const recVars = ['\nvar LM_REC_PKT_OVERHEAD = ', '\nvar _lmTokGen = 0, '].map((a) => { const i = src.indexOf(a); if (i < 0) { need.push(a.trim()); return ''; } return src.slice(i, src.indexOf('\n', i + 1)); });
const recHelpers = [...recVars, get(src, '\nfunction _lmTokChanged('), get(src, '\nfunction _lmRecTokenOk('), get(src, '\nfunction lmRecRoom('), get(src, '\nfunction lmRecPacketBytes('), get(src, '\nfunction _lmTokenBoxValue(')];
const spectParts = ['    isSocketOpen() {', '    createView(value) {', '    sendBuffer(data) {', '    sendMessage(message) {', '    sendAction(action) {',
    '    sendPosition(x, y, hold) {', '    sendAccessToken(shapes, options, oW) {', '    generateClientKey(ip, options) {', '    shiftKey(key) {', '    shiftMessage(view, key, write) {', '    onopen() {', '    _lmUnitSync(why) {', '    _lmTileSync(now) {'].map((m) => get(spectSrc, m));
const standbySend = (() => { const i = standbySrc.indexOf('        this.send = function (data) {'); return i < 0 ? (need.push('standby send'), '') : block(standbySrc, 'function (data) {', i) || ''; })();
if (need.length) { console.log('FAIL code not found: ' + need.join(', ')); process.exit(1); }

interface FakeSocket {
    readyState: number;
    OPEN: number;
    sent: ArrayBuffer[];
    send(d: ArrayBuffer): void;
}
interface SpanLogItem {
    off: number;
    len: number;
    buf: number;
    op: number;
}
interface LmObj {
    socket: FakeSocket | null;
    serverType: string;
    connectionOpened: boolean;
    _lmConnState: string;
    connectionIntegrity: boolean;
    clientKey: number;
    protocolKey: number;
    protocolVersion: number;
    clientVersion: number;
    play: boolean;
    cursorX: number;
    cursorY: number;
    playerX?: number;
    playerY?: number;
    viewXTrue: number;
    viewYTrue: number;
    vector: number[][];
    vnr: number;
    dance: boolean;
    ws: string;
    integrity: boolean;
    garixTabID1: number;
    isLegendWorld?: boolean;
    lineSplitActive?: boolean;
    createView(t: number): DataView;
    sendBuffer(data: DataView): boolean;
    sendMessage(message: DataView): boolean;
    sendAction(action: number): void;
    sendPosition(cell?: unknown, target2?: unknown, specialcommand?: unknown, periodic?: unknown): void;
    _hsStandard(): void;
    _hsGarix(): void;
    shiftMessage(view: DataView | Buffer, key: number, write?: boolean): DataView | Buffer;
    shiftKey(key: number): number;
    generateClientKey(ip: string | null, options: Uint8Array): number | null;
    translateX(x: number): number;
    translateY(y: number): number;
}
interface LmWin {
    _lmRecLive: boolean;
    _lmRecCur?: (x: number, y: number) => void;
    multiboxPlayerEnabled: boolean | number;
    autoPlay: boolean;
    lockPosition: boolean;
    followStraight: boolean;
    userBots: { startedBots: boolean };
    gameBots: Record<string, unknown>;
    customProtol: number;
    customClient: number;
    disableIntegrity: boolean;
    legendmod?: LmObj;
    core?: CoreObj;
    generatedClientKey?: unknown;
}
interface AppObj {
    socket?: FakeSocket;
    writeUint32?(data: DataView, value: number): void;
    createView(value: number): DataView;
    strToBuff(offset: number, str: string): DataView;
    sendBuffer(value: DataView): void;
    buildChat99View(text: string): DataView;
}
interface CoreObj {
    proxy(data: number[]): void;
    proxyMobileData(arr?: number[]): void;
}
interface SpectObj {
    socket: FakeSocket | null;
    integrity: boolean;
    connectionOpened: boolean;
    clientKey: number;
    protocolKey: number;
    number: number;
    player: boolean;
    playerX?: number;
    playerY?: number;
    active: boolean;
    accessTokenSent?: boolean;
    createView(value: number): DataView;
    sendBuffer(data: DataView | null): boolean;
    sendMessage(message: DataView): boolean;
    sendAction(action: number): void;
    sendPosition(x: number, y: number, hold?: boolean): void;
    sendAccessToken(token: string, prov: number): void;
    shiftMessage(view: DataView | Buffer, key: number, write?: boolean): DataView | Buffer;
    shiftKey(key: number): number;
    onopen(): void;
    resetConnectionState(): void;
    sendCursor(): void;
    generateClientKey(ip: string | null, options: Uint8Array): number | null;
}
interface ReplayLib {
    packPackets(vs: DataView[]): { buf: ArrayBuffer; lens: number[] };
    unpackPackets(buf: ArrayBuffer, lens: number[]): DataView[];
    strView(s: string): DataView;
    parseLmText?(t: string): { packets: DataView[] };
}

/* ---- a reference cipher ---- */
const refKey = (k: number): number => { const m = 1540483477; k = Math.imul(k, m) | 0; k = (Math.imul(k >>> 24 ^ k, m) | 0) ^ 114296087; k = Math.imul(k >>> 13 ^ k, m) | 0; return k >>> 15 ^ k; };
const refXor = (bytes: number[], key: number): number[] => bytes.map((b, i) => b ^ key >>> i % 4 * 8 & 255);
const hex = (ab: ArrayBuffer | ArrayBufferView): string => (ab instanceof ArrayBuffer ? Buffer.from(ab) : Buffer.from(ab.buffer, ab.byteOffset || 0, ab.byteLength)).toString('hex');
const GOLDEN_LM = 'b54d595aa595a2a55ae16978b4 e3 30';
const bytesOf = (ab: ArrayBuffer): number[] => Array.from(new Uint8Array(ab));

function fakeSocket(state?: number): FakeSocket {
    return { readyState: state === undefined ? 1 : state, OPEN: 1, sent: [], send(d: ArrayBuffer) { this.sent.push(d); } };
}
function spanLog(obj: { sendBuffer(d: DataView): boolean }): SpanLogItem[] {
    const real = obj.sendBuffer, log: SpanLogItem[] = [];
    obj.sendBuffer = function (this: { sendBuffer(d: DataView): boolean }, d: DataView) {
        log.push({ off: d.byteOffset, len: d.byteLength, buf: d.buffer.byteLength, op: new Uint8Array(d.buffer, d.byteOffset, 1)[0] });
        return real.call(this, d);
    };
    return log;
}
const fullSpans = (log: SpanLogItem[]): boolean => log.length > 0 && log.every((e) => e.off === 0 && e.len === e.buf);

function lmEnv() {
    const win: LmWin = {
        _lmRecLive: false, multiboxPlayerEnabled: false, autoPlay: false, lockPosition: false, followStraight: false,
        userBots: { startedBots: false }, gameBots: {}, customProtol: 6, customClient: 1, disableIntegrity: false
    };
    const ctx = {
        window: win, console: { log() { }, warn() { }, error() { } }, DataView, ArrayBuffer, Uint8Array, TextEncoder, Date, Math, Number, Array, String, JSON,
        defaultmapsettings: {}, setInterval: () => 1, clearInterval() { }, ReqPing() { }, master: { protocolVersion: 22 },
        LM: { dance: false, ws: 'wss://example.test', integrity: true } as unknown as LmObj,
        legendmod: null as unknown as LmObj,
        application: null as unknown as AppObj,
        consoleMsgLM: ''
    } as unknown as {
        window: LmWin; LM: LmObj; legendmod: LmObj; application: AppObj; consoleMsgLM: string;
        lmMbInactiveMoves?: () => boolean; lmMbInactiveMode?: () => string; lmMbFocused?: () => Record<string, unknown>;
    } & vm.Context;
    ctx.legendmod = ctx.LM;
    vm.createContext(ctx);
    vm.runInContext(cipherSrc, ctx);
    if (adapterSrc) vm.runInContext(adapterSrc, ctx);
    const lm = vm.runInContext('({' + lmParts.join(',\n') + '})', ctx) as LmObj;
    Object.assign(lm, {
        socket: fakeSocket(), serverType: '', connectionOpened: false, _lmConnState: 'open', connectionIntegrity: true, clientKey: 0, protocolKey: 0x11223344,
        protocolVersion: 22, clientVersion: 31200, play: true, cursorX: 1000, cursorY: -2000, viewXTrue: 0, viewYTrue: 0, vector: [[0, 0]], vnr: 0,
        translateX: (x: number) => x, translateY: (y: number) => y, garixTabID1: 0x0102
    });
    win.legendmod = lm;
    ctx.LM = Object.assign(lm, { dance: false, ws: 'wss://example.test', integrity: true });
    ctx.legendmod = lm;
    return { lm, ctx, win };
}

/* ---- 1. LM.sendBuffer ---- */
{
    const { lm } = lmEnv();
    const v = lm.createView(13);
    check('LM.createView: a whole-buffer view', v.byteOffset === 0 && v.byteLength === 13 && v.buffer.byteLength === 13);
    lm.sendBuffer(v);
    check('LM.sendBuffer: the socket gets the view\'s own ArrayBuffer (no copy)', lm.socket!.sent.length === 1 && lm.socket!.sent[0] === v.buffer && lm.socket!.sent[0] instanceof ArrayBuffer);
    [0, 2, 3].forEach((st) => { lm.socket = fakeSocket(st); lm.sendBuffer(lm.createView(1)); check('LM.sendBuffer: nothing sent with readyState ' + st, lm.socket!.sent.length === 0); });
    lm.socket = null; let threw = false; try { lm.sendBuffer(lm.createView(1)); } catch (_e) { threw = true; }
    check('LM.sendBuffer: no socket, no throw', !threw);
    lm.socket = fakeSocket();
    const big = new ArrayBuffer(6); new Uint8Array(big).set([0xaa, 16, 1, 2, 0xbb, 0xbb]);
    const okSub = lm.sendBuffer(new DataView(big, 1, 3));
    check('LM.sendBuffer: a subview sends exactly its bytes (a slice), returns true', okSub === true && lm.socket.sent[0] !== big && hex(lm.socket.sent[0]) === '100102', lm.socket.sent.map(hex).join(' '));
    lm.socket = fakeSocket(3);
    check('LM.sendBuffer: false while closed', lm.sendBuffer(lm.createView(1)) === false);
    lm.connectionOpened = true; lm.clientKey = 0x12345678 | 0;
    check('LM.sendMessage: closed socket: false, key not stepped', lm.sendMessage(lm.createView(1)) === false && lm.clientKey === (0x12345678 | 0));
    lm.socket = fakeSocket();
    check('LM.sendMessage: sent: true, key stepped once', lm.sendMessage(lm.createView(1)) === true && lm.clientKey === refKey(0x12345678 | 0));
}

/* ---- 2. handshake ---- */
{
    const { lm } = lmEnv();
    const log = spanLog(lm);
    lm._hsStandard();
    const hs = lm.socket!.sent.map(hex);
    check('handshake: 254 + protocol version, 255 + client version, unencrypted', hs.join(' ') === 'fe16000000 ffe0790000', hs.join(' '));
    check('handshake: connection opened, the key not advanced', lm.connectionOpened === true && lm.clientKey === 0);
    lm.sendAction(17);
    check('integrity, no client key: nothing sent', lm.socket!.sent.length === 2);
    const key0 = 0x5a5aa5a5 | 0;
    lm.clientKey = key0;
    lm.socket!.sent = [];
    lm.sendPosition();
    lm.sendAction(17);
    lm.sendAction(21);
    const out = lm.socket!.sent;
    const k1 = refKey(key0), k2 = refKey(k1), k3 = refKey(k2);
    const move = [16, 0xe8, 3, 0, 0, 0x30, 0xf8, 0xff, 0xff, 0x44, 0x33, 0x22, 0x11];
    check('movement, split, feed: three packets in call order', out.length === 3 && out.every((b) => b instanceof ArrayBuffer));
    check('movement: 13 bytes, XOR with the first key', out[0] && hex(out[0]) === Buffer.from(refXor(move, key0)).toString('hex'), out[0] && hex(out[0]));
    check('split: XOR with the next key', out[1] && hex(out[1]) === Buffer.from(refXor([17], k1)).toString('hex'));
    check('feed: XOR with the key after that', out[2] && hex(out[2]) === Buffer.from(refXor([21], k2)).toString('hex'));
    check('the client key advanced once per sent packet', lm.clientKey === k3);
    check('golden bytes', out.map(hex).join(' ') === GOLDEN_LM, out.map(hex).join(' '));
    check('every LM packet is a whole-buffer view', fullSpans(log));
    let k = key0; const plain = out.map((b) => { const r = refXor(bytesOf(b), k); k = refKey(k); return r; });
    check('decrypted: movement x 1000, y -2000, protocol key', Buffer.from(plain[0]).readInt32LE(1) === 1000 && Buffer.from(plain[0]).readInt32LE(5) === -2000 && Buffer.from(plain[0]).readUInt32LE(9) === 0x11223344);
}

/* ---- 3. unencrypted connection ---- */
{
    const { lm } = lmEnv();
    lm.connectionIntegrity = false; lm.connectionOpened = true;
    lm.sendAction(17); lm.sendAction(21); lm.sendAction(18);
    check('no integrity: split, feed, Q as plain one-byte packets', lm.socket!.sent.map(hex).join(' ') === '11 15 12');
    check('no integrity: the client key stays 0', lm.clientKey === 0);
}

/* ---- 4. Garix ---- */
{
    const { lm } = lmEnv();
    lm.serverType = 'garix';
    const log = spanLog(lm);
    lm._hsGarix();
    const hs = lm.socket!.sent[0];
    check('Garix handshake: opcode 171, protocol 1, 9 bytes', hs && hs.byteLength === 9 && new Uint8Array(hs)[0] === 171 && new DataView(hs).getUint32(1, true) === 1);
    lm.connectionIntegrity = true; lm.clientKey = 1234;
    lm.socket!.sent = [];
    lm.sendAction(17); lm.sendAction(21); lm.sendPosition();
    check('Garix split / eject: [op][tab id u16], not encrypted', lm.socket!.sent.slice(0, 2).map(hex).join(' ') === '110201 150201');
    check('Garix mouse: 15 bytes, tab id, x, y, zero padding', lm.socket!.sent[2] && hex(lm.socket!.sent[2]) === '100201e803000030f8ffff00000000');
    check('Garix: the client key not used', lm.clientKey === 1234);
    check('every Garix packet is a whole-buffer view', fullSpans(log));
}

/* ---- 5. delt.io filter ---- */
{
    const { lm } = lmEnv();
    lm.serverType = 'deltio'; lm.connectionIntegrity = false; lm.connectionOpened = true;
    lm.sendMessage(lm.createView(1));
    const bad = lm.createView(2); bad.setUint8(0, 99);
    lm.sendMessage(bad);
    const big = new ArrayBuffer(4); new Uint8Array(big).set([99, 17, 0, 0]);
    let sentSub = 0; const realSend = lm.sendBuffer; lm.sendBuffer = function () { sentSub++; return true; };
    lm.sendMessage(new DataView(big, 1, 1));
    lm.sendBuffer = realSend;
    check('delt.io: opcode 0 sent, chat 99 dropped', lm.socket!.sent.length === 1 && hex(lm.socket!.sent[0]) === '00');
    check('delt.io: the opcode is read at the view offset', sentSub === 1);
}

/* ---- 6. shiftMessage ---- */
{
    const { lm } = lmEnv();
    const back = new ArrayBuffer(8); const u = new Uint8Array(back); u.set([0xaa, 1, 2, 3, 4, 5, 0xbb, 0xbb]);
    const sub = new DataView(back, 1, 5);
    const key = 0x0a0b0c0d;
    const r = lm.shiftMessage(sub, key);
    check('LM.shiftMessage: returns the same view (no copy)', r === sub);
    check('LM.shiftMessage: sentinel bytes outside the view untouched', u[0] === 0xaa && u[6] === 0xbb && u[7] === 0xbb);
    check('LM.shiftMessage: view bytes XOR from the view start', bytesOf(back).slice(1, 6).join() === refXor([1, 2, 3, 4, 5], key).join());
    lm.shiftMessage(sub, key);
    check('LM.shiftMessage: applied twice gives the bytes back', bytesOf(back).join() === [0xaa, 1, 2, 3, 4, 5, 0xbb, 0xbb].join());
}

/* ---- 7. chat and protobuf packets ---- */
{
    const { lm, ctx, win } = lmEnv();
    lm.connectionIntegrity = false; lm.connectionOpened = true;
    const log = spanLog(lm);
    ctx.LM = lm;
    const app = vm.runInContext('({' + appParts.join(',\n') + '})', ctx) as AppObj;
    ctx.application = app;
    const core = vm.runInContext('({' + coreParts.join(',\n') + '})', ctx) as CoreObj;
    win.core = core;
    ctx.consoleMsgLM = '';
    lm.sendMessage(app.buildChat99View('hi'));
    lm.isLegendWorld = true;
    lm.sendMessage(app.buildChat99View('hi'));
    lm.isLegendWorld = false;
    core.proxy([8, 1, 18, 0]);
    core.proxy([17]);
    const s = lm.socket!.sent.map(hex);
    check('chat 99 (UTF-16), chat 99 (Expanding Land UTF-8), protobuf 102, other opcode', s.join(' ') === '6300680069000000 6300686900 6608011200 11', s.join(' '));
    check('every chat / protobuf packet is a whole-buffer view', fullSpans(log));
}

/* ---- 8. team relay and its adapter ---- */
{
    const ctx = { window: {}, console, DataView, ArrayBuffer, Uint8Array };
    vm.createContext(ctx);
    const app = vm.runInContext('({' + appParts.join(',\n') + '})', ctx) as AppObj;
    app.socket = fakeSocket();
    const v = app.strToBuff(10, 'ab');
    check('application.strToBuff: whole-buffer view, [op][UTF-16]', v.byteOffset === 0 && v.byteLength === v.buffer.byteLength && hex(v) === '0a61006200');
    app.sendBuffer(v);
    check('application.sendBuffer: the view\'s own ArrayBuffer', app.socket.sent[0] === v.buffer);
    app.socket = fakeSocket(0); app.sendBuffer(v);
    check('application.sendBuffer: nothing while connecting', app.socket.sent.length === 0);
    const relay = { cached: {}, sockets: [{ queue: [] as ArrayBufferView[] }], sent: 0 };
    const send = (vm.runInContext('(function (self, socketsEach) { return ' + standbySend + '; })', ctx) as (r: typeof relay, e: (fn: (s: { queue: ArrayBufferView[] }) => void) => void) => (d: unknown) => void)(relay, (fn) => relay.sockets.forEach(fn));
    const bound = send.bind({ sendAll() { relay.sent++; } });
    const pos = new DataView(new ArrayBuffer(17)); pos.setUint8(0, 30); pos.setInt32(5, -7, true);
    bound(pos.buffer);
    check('relay adapter: takes the ArrayBuffer, queues the same bytes', relay.sockets[0].queue.length === 1 && hex(relay.sockets[0].queue[0]) === hex(pos) && relay.sent === 1);
    let threw: unknown = null; try { bound(pos); } catch (e) { threw = e; }
    check('relay adapter: a DataView is refused (the payload type must stay ArrayBuffer)', !!threw && (threw as { name?: string }).name === 'TypeError');
}

/* ---- 9. Spect ---- */
{
    const win = { master: { clientVersion: 31200, protocolVersion: 22 }, disableIntegrity: false, lockPosition: false };
    const ctx = { window: win, console: { log() { }, warn() { }, error() { } }, DataView, ArrayBuffer, Uint8Array, Date, Math, Number, legendmod: { cursorX: 0, cursorY: 0 }, application: {} as Record<string, unknown> };
    vm.createContext(ctx);
    vm.runInContext(cipherSrc, ctx);
    const sp = vm.runInContext('({' + spectParts.join(',\n') + '})', ctx) as SpectObj;
    Object.assign(sp, { socket: fakeSocket(), integrity: true, connectionOpened: false, clientKey: 0, protocolKey: 0x11223344, number: 1, player: true, active: true });
    const log = spanLog(sp);
    sp.onopen();
    check('Spect handshake: 254 + protocol, 255 + client version, plain', sp.socket!.sent.map(hex).join(' ') === 'fe16000000 ffe0790000');
    const v = sp.createView(1);
    sp.socket!.sent = [];
    sp.clientKey = 0x5a5aa5a5 | 0;
    sp.sendPosition(1000, -2000); sp.sendAction(17); sp.sendAction(21);
    check('Spect: movement / split / feed bytes equal the main client\'s', sp.socket!.sent.map(hex).join(' ') === GOLDEN_LM, sp.socket!.sent.map(hex).join(' '));
    check('Spect: every packet is a whole-buffer view', fullSpans(log));
    sp.socket = fakeSocket(); sp.sendBuffer(v);
    check('Spect.sendBuffer: the view\'s own ArrayBuffer', sp.socket.sent[0] === v.buffer);
    const back = new ArrayBuffer(4); new Uint8Array(back).set([0xaa, 1, 2, 0xbb]);
    sp.shiftMessage(new DataView(back, 1, 2), 0x0a0b0c0d);
    check('Spect.shiftMessage: sentinels untouched, bytes XOR from the view start', bytesOf(back).join() === [0xaa, 1 ^ 0x0d, 2 ^ 0x0c, 0xbb].join());
    let shiftBad = '';
    for (const key of [0x0a0b0c0d, 0x9e3779b9 | 0, -1, 0x80000001]) for (let off = 0; off < 4; off++) for (let n = 0; n < 12; n++) {
        const plain = Array.from({ length: off + n + 2 }, (_, i) => (i * 37 + 11) & 255), ab = new ArrayBuffer(plain.length);
        new Uint8Array(ab).set(plain);
        sp.shiftMessage(new DataView(ab, off, n), key);
        const want = plain.slice(0, off).concat(refXor(plain.slice(off, off + n), key), plain.slice(off + n));
        if (!shiftBad && bytesOf(ab).join() !== want.join()) shiftBad = key + '/' + off + '/' + n;
    }
    check('Spect.shiftMessage: word steps give the bytewise XOR (offsets 0-3, lengths 0-11)', !shiftBad, shiftBad);
    sp.socket = fakeSocket(3); sp.sendBuffer(v);
    check('Spect.sendBuffer: nothing while closed', sp.socket.sent.length === 0);
    sp.socket = fakeSocket();
    const big = new ArrayBuffer(8); new Uint8Array(big).set([0xaa, 16, 1, 2, 3, 0xbb, 0xbb, 0xbb]);
    sp.sendBuffer(new DataView(big, 1, 4));
    check('Spect.sendBuffer: a subview (byteOffset 1, byteLength 4 of 8) sends exactly its 4 bytes', sp.socket.sent.length === 1 && sp.socket.sent[0] instanceof ArrayBuffer &&
        sp.socket.sent[0] !== big && hex(sp.socket.sent[0]) === '10010203', sp.socket.sent.map(hex).join(' '));
    sp.sendBuffer(new DataView(big, 0, 3));
    check('Spect.sendBuffer: a prefix view (byteLength 3 of 8) sends its 3 bytes', hex(sp.socket.sent[1]) === 'aa1001', hex(sp.socket.sent[1]));
    const whole = sp.createView(3); sp.sendBuffer(whole);
    check('Spect.sendBuffer: a whole-buffer view still goes as its own ArrayBuffer (no copy)', sp.socket.sent[2] === whole.buffer);
    const bare = vm.runInContext('({' + spectParts.join(',\n') + '})', ctx) as SpectObj; bare.socket = fakeSocket();
    let threw = false; try { bare.sendBuffer(null); bare.sendBuffer(new ArrayBuffer(2) as unknown as DataView); } catch (_e) { threw = true; }
    check('Spect.sendBuffer: no view (null, a bare ArrayBuffer): nothing sent, no throw', !threw && bare.socket.sent.length === 0);
    sp.socket = fakeSocket(); sp.connectionOpened = true;
    const k0 = 0x12345678 | 0; sp.clientKey = k0;
    const back5 = new ArrayBuffer(5); new Uint8Array(back5).set([0xee, 17, 0xee, 0xee, 0xee]);
    sp.sendMessage(new DataView(back5, 1, 1));
    const own = sp.createView(1); own.setUint8(0, 21); sp.sendMessage(own);
    const want = [refXor([17], k0), refXor([21], refKey(k0))].map((a) => Buffer.from(a).toString('hex')).join(' ');
    check('Spect.sendMessage: an enciphered subview sends its one byte, the key steps once per packet as for whole views', sp.socket.sent.map(hex).join(' ') === want &&
        sp.clientKey === refKey(refKey(k0)), sp.socket.sent.map(hex).join(' ') + ' / ' + want);
    check('    ... the bytes around the subview are untouched by the cipher', bytesOf(back5).join() === [0xee, 17 ^ (k0 & 255), 0xee, 0xee, 0xee].join(), bytesOf(back5).join());

    /* #44: Spect.sendAccessToken */
    const appHelper = vm.runInContext('({' + appParts[1] + '})', ctx) as { writeUint32(d: DataView, v: number): void };
    ctx.application = { writeUint32: appHelper.writeUint32 };
    (ctx.legendmod as { clientVersionString?: string }).clientVersionString = '3.12.0';
    const resetFnSrc = get(spectSrc, '    resetConnectionState() {');
    const tokSp = vm.runInContext('({' + spectParts.join(',\n') + ',\n' + resetFnSrc + '})', ctx) as SpectObj;
    for (const prov of [2, 4]) {
        const sent: ArrayBuffer[] = [];
        const sock: FakeSocket = { readyState: 1, OPEN: 1, sent, send() { throw new Error('tx fail'); } };
        Object.assign(tokSp, {
            socket: sock, integrity: true, connectionOpened: true, clientKey: k0, protocolKey: 0x11223344,
            number: 2, player: true, active: true, accessTokenSent: false, clearAsyncState() { }
        });
        tokSp.sendAccessToken('mock-token', prov);
        const failUnchanged = tokSp.accessTokenSent === false && tokSp.clientKey === k0 && sent.length === 0;
        sock.send = (d: ArrayBuffer) => { sent.push(d); };
        tokSp.sendAccessToken('mock-token', prov);
        const okSent = sent.length === 1 && tokSp.accessTokenSent === true && tokSp.clientKey === refKey(k0);
        const dec = okSent ? refXor(bytesOf(sent[0]), k0) : [];
        const tokBytes = Array.from(Buffer.from('mock-token', 'utf8'));
        const hdrIdx = dec.indexOf(82, 5);
        let pIdx = hdrIdx >= 0 ? hdrIdx + 1 : -1;
        while (pIdx > 0 && pIdx < dec.length && (dec[pIdx] & 128)) pIdx++;
        if (pIdx > 0) pIdx++;
        const decodedOk = dec[0] === 102 && hdrIdx >= 5 && dec[pIdx] === 8 && dec[pIdx + 1] === prov &&
            dec.slice(-tokBytes.length).join() === tokBytes.join();
        tokSp.sendAccessToken('mock-token', prov);
        const thirdSuppressed = sent.length === 1 && tokSp.clientKey === refKey(k0);
        tokSp.resetConnectionState();
        const resetCleared = tokSp.accessTokenSent === false;
        tokSp.socket = fakeSocket(); tokSp.connectionOpened = true; tokSp.clientKey = k0;
        tokSp.sendAccessToken('mock-token', prov);
        const reSentAfterReset = tokSp.socket.sent.length === 1 && tokSp.accessTokenSent === true;
        check('#44 Spect.sendAccessToken provider ' + prov + ': failed send keeps flag false and key intact; retry sends valid encrypted 102 packet once; repeat suppressed; reset clears',
            failUnchanged && okSent && decodedOk && thirdSuppressed && resetCleared && reSentAfterReset,
            JSON.stringify({ prov, failUnchanged, okSent, decodedOk, thirdSuppressed, resetCleared, reSentAfterReset, decHead: dec.slice(0, 14) }));
    }
}

/* ---- 9b. PFC ---- */
{
    const cursorParts = ['    sendCursor() {', '    _lmAimHeld() {', '    resetConnectionState() {'].map((m) => get(spectSrc, m));
    const clock = { t: 5000 };
    const win = { master: { clientVersion: 31200, protocolVersion: 22 }, disableIntegrity: false, lockPosition: false, multiboxPlayerEnabled: 1, multiboxFollowMouse: false };
    let tick: (() => void) | null = null;
    const ctx = {
        window: win, console: { log() { }, warn() { }, error() { } }, DataView, ArrayBuffer, Uint8Array, Math, Number, Date: { now: () => clock.t },
        legendmod: { pause: false }, lmMbInactiveMoves: () => false, lmMbInactiveMode: () => 'stay', setInterval: (f: () => void) => { tick = f; return 1; }, clearInterval() { }
    };
    vm.createContext(ctx);
    vm.runInContext(cipherSrc + '\n' + sourcePaths.NET_TICK_PER_ENTRY, ctx);
    const sp = vm.runInContext('({' + spectParts.concat(cursorParts).join(',\n') + '})', ctx) as SpectObj;
    const open = () => Object.assign(sp, { socket: fakeSocket(), integrity: false, connectionOpened: true, clientKey: 0, protocolKey: 0x11223344, active: true });
    Object.assign(open(), {
        number: 2, player: true, playerX: 1000.4, playerY: -2000.7, isFreeSpectate: false,
        convertX: (x: number) => x, convertY: (y: number) => y, _lmCentreOk: () => true, clearAsyncState() { }
    });
    sp.sendCursor();
    const run = (ms: number): string[] => { const n0 = sp.socket!.sent.length; for (let t = 0; t < ms; t += 40) { tick!(); clock.t += 40; } return sp.socket!.sent.slice(n0).map(hex); };
    const held = run(2000);
    check('PFC: inactive unit holding still: 2 s of cursor ticks (50) send its target 2 times (once, then a 1 s keepalive), not 50',
        held.length === 2, held.length + ' ' + held.join(' '));
    check('    ... the same bytes as before (opcode 16, x, y, protocol key)', held.every((h) => h === '10e803000030f8ffff44332211'), held.join(' '));
    sp.playerX = 1100;
    const moved = run(40);
    check('    ... a changed target goes out at the next tick', moved.length === 1 && moved[0] === '104c04000030f8ffff44332211', moved.join(' '));
    const n1 = sp.socket!.sent.length;
    sp.sendPosition(1100, -2000);
    check('    ... a send outside the loop (split / feed aim) goes out even unchanged', sp.socket!.sent.length === n1 + 1);
    sp.active = false;
    const dead = run(400);
    check('    ... a not living unit (sends its last target): unchanged, nothing again within 1 s', dead.length === 0, dead.join(' '));
    sp.resetConnectionState(); open();
    const fresh = run(40);
    check('    ... a new socket (resetConnectionState) gets the target at once', fresh.length === 1 && fresh[0] === '104c04000030f8ffff44332211', fresh.join(' '));
}

/* ---- 10. incoming opcode 16 ---- */
{
    const warns: string[] = [];
    const ctx = {
        console: { log() { }, warn: (...a: unknown[]) => warns.push(a.join(' ')), error: (...a: unknown[]) => warns.push('ERROR ' + a.join(' ')) },
        defaultmapsettings: {}, TextDecoder, Uint8Array, DataView, Date, Math, RangeError,
        $: () => ({ val: () => 'wss://example.test' }), document: { getElementById: () => null, activeElement: null }, drawRender: {}, _lmElTeamsActive: () => false,
        application: {}, LM: {}, _lmRecLive: true, catholicCalculator: 0, temporaryRecordedProtocol: 'x', RecordedProtocol: { x: [] as DataView[] }, _lmRecChkAt: 1048576, _lmRecBudgetCheck() { },
        _lmRecSlotBytes: 0,
        buffer: { Buffer: function (ab: ArrayBuffer) { return Buffer.from(ab); } },
        window: null as unknown
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(recHelpers.join('\n'), ctx);
    const h = vm.runInContext('({' + handler + '})', ctx) as {
        serverType: string;
        pps?: number;
        handleMessage(d: DataView): void;
    };
    const got: Array<{ buf?: Buffer; d?: DataView; s: number }> = [];
    Object.assign(h, {
        serverType: '', _lmKeepMainSuppressed: () => false, countPps() { h.pps = (h.pps || 0) + 1; },
        updateCells(buf: Buffer, s: number) { got.push({ buf, s }); }, garixUpdateCells(d: DataView, s: number) { got.push({ d, s }); }
    });
    const raw = new Uint8Array([16, 1, 0, 2, 0, 0, 0, 3, 0, 0, 0]).buffer;
    const data = new DataView(raw);
    h.handleMessage(data);
    const g = got[0];
    check('opcode 16: updateCells gets the bytes from offset 1', g && g.s === 1 && g.buf!.length === 11 && g.buf!.readUInt16LE(1) === 1 && g.buf!.readUInt32LE(3) === 2);
    check('opcode 16: the Buffer shares the packet memory (no copy)', g && g.buf!.buffer === raw && g.buf!.byteOffset === 0);
    check('opcode 16: packets per second counted once', h.pps === 1);
    check('recording: the very view is kept (replay plays the same bytes)', ctx.RecordedProtocol.x[0] === data && ctx.catholicCalculator === 1);
    check('recording: its memory is its own buffer', ctx._lmRecSlotBytes === 11);
    h.serverType = 'garix';
    h.handleMessage(data);
    check('Garix opcode 16: the view itself goes to garixUpdateCells', got[1] && got[1].d === data && got[1].s === 1);
    check('no errors logged', !warns.some((w) => w.startsWith('ERROR')));
}

/* ---- 10b. Practice arena stand-in socket ---- */
{
    const sim = require(_lmResolvePath('ogario/modules/' + ('practice-sim.js'))) as {
        decodeClient(b: ArrayBuffer): { t: string; x?: number; y?: number } | null;
    };
    const { lm } = lmEnv();
    lm.connectionIntegrity = false; lm.connectionOpened = true; lm.integrity = false;
    lm.sendPosition(); lm.sendAction(17); lm.sendAction(21);
    const cmds = lm.socket!.sent.map((b) => sim.decodeClient(b));
    check('practice socket: move 1000/-2000, split, eject from the sent buffers', cmds.length === 3 && cmds[0] && cmds[0].t === 'move' && cmds[0].x === 1000 && cmds[0].y === -2000 &&
        cmds[1] && cmds[1].t === 'split' && cmds[2] && cmds[2].t === 'eject', JSON.stringify(cmds));
}

/* ---- 11. replay files ---- */
{
    const ctx = {
        console: { log() { }, info() { }, warn() { } }, Date, Math, JSON, ArrayBuffer, Uint8Array, Uint32Array, DataView, Error, isFinite,
        Number, String, Array, Object, Promise, URL, TextDecoder, AbortController, setTimeout, parseInt,
        window: null as unknown,
        LMReplayStudio: null as { lib?: ReplayLib } | null
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(studioSrc, ctx);
    const L = ctx.LMReplayStudio && ctx.LMReplayStudio.lib;
    if (!L || !L.packPackets || !L.unpackPackets || !L.strView) check('replay library found', false);
    else {
        const back = new ArrayBuffer(6); new Uint8Array(back).set([0xaa, 16, 1, 2, 3, 0xbb]);
        const packed = L.packPackets([new DataView(back, 1, 4), new DataView(new Uint8Array([53, 0]).buffer)]);
        const un = L.unpackPackets(packed.buf, packed.lens);
        check('replay pack: only the view\'s bytes are stored', un && un.length === 2 && hex(un[0]) === '10010203' && hex(un[1]) === '3500');
        check('replay unpack: each packet a whole buffer of its own', un && un.every((d) => d.byteOffset === 0 && d.byteLength === d.buffer.byteLength) && un[0].buffer !== un[1].buffer);
        const sv = L.strView('\x10\x01\x02');
        check('replay .lm text: whole-buffer packet', sv.byteOffset === 0 && sv.byteLength === sv.buffer.byteLength && hex(sv) === '100102');
        const jim = _lmResolvePath('extras/' + ('jim.lm'));
        if (fs.existsSync(jim) && L.parseLmText) {
            const p = L.parseLmText(fs.readFileSync(jim, 'utf8'));
            check('extras/jim.lm: all ' + p.packets.length + ' packets are whole-buffer views', p.packets.length > 0 && p.packets.every((d) => d.byteOffset === 0 && d.byteLength === d.buffer.byteLength));
        }
    }
}

/* ---- Dance (Alt+R) ---- */
{
    const { lm, win } = lmEnv();
    lm.connectionIntegrity = false; lm.connectionOpened = true; lm.integrity = false;
    const sent = (): [number, number] => { const b = Buffer.from(lm.socket!.sent[lm.socket!.sent.length - 1]); return [b.readInt32LE(1), b.readInt32LE(5)]; };
    lm.playerX = 1000; lm.playerY = -2000; lm.cursorX = 1000; lm.cursorY = -2000;
    win.followStraight = false; lm.dance = true;
    lm.sendPosition();
    const s = sent();
    check('dance: the cursor is sent 50000 out in one of the 8 directions', Math.max(Math.abs(s[0] - 1000), Math.abs(s[1] + 2000)) === 50000, s.join());
    lm.lineSplitActive = true;
    lm.sendPosition();
    check('dance during a line split: the locked cursor is sent', sent().join() === '1000,-2000', sent().join());
    lm.lineSplitActive = false; lm.dance = false;
    lm.sendPosition();
    check('dance released: the cursor is sent', sent().join() === '1000,-2000', sent().join());
}

/* ---- the recorded cursor ---- */
{
    const { lm, win, ctx } = lmEnv();
    lm.connectionIntegrity = false; lm.connectionOpened = true; lm.integrity = false;
    const rec: string[] = [];
    win._lmRecLive = true; win._lmRecCur = (x, y) => rec.push(x + ',' + y);
    ctx.lmMbInactiveMoves = () => false;
    ctx.lmMbInactiveMode = () => 'stay';
    ctx.lmMbFocused = () => ({});
    lm.viewXTrue = 300; lm.viewYTrue = 400; lm.cursorX = 1000; lm.cursorY = -2000;
    win.multiboxPlayerEnabled = 2;
    lm.sendPosition();
    const b = Buffer.from(lm.socket!.sent[lm.socket!.sent.length - 1]);
    check('focus on a unit: the main player holds, no cursor recorded', rec.length === 0 && b.readInt32LE(1) === 300 && b.readInt32LE(5) === 400, rec.join(' '));
    win.multiboxPlayerEnabled = false;
    lm.sendPosition();
    check('main player steered: its cursor recorded', rec.join(' ') === '1000,-2000', rec.join(' '));
}

/* ---- NET-01 ---- */
{
    const { lm } = lmEnv();
    lm.connectionOpened = true; lm.clientKey = 0x12345678 | 0; lm.socket = fakeSocket(3);
    const v = lm.createView(2); v.setUint8(0, 16); v.setUint8(1, 1);
    check('NET-01: a message that did not go out stays enciphered in place, the key not stepped (why no caller may resend it)',
        lm.sendMessage(v) === false && hex(v) !== '1001' && lm.clientKey === (0x12345678 | 0), hex(v));
    const files: string[] = [];
    (function walk(d: string): void { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.js$/.test(f)) files.push(p); } })(path.join(root, 'LMexpress', 'engine'));
    const fresh = /^(?:new (?:DataView|Uint8Array)\(|(?:[\w$]+\.)*(?:createView|buildChat99View)\()/;
    const bad: string[] = []; let calls = 0;
    for (const f of files) {
        const t = fs.readFileSync(f, 'latin1').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/^[ \t]*\/\/.*$/gm, (c) => ' '.repeat(c.length));
        const re = /([\w$]+)\.sendMessage\(/g; let m: RegExpExecArray | null;
        while ((m = re.exec(t))) {
            if (m[1] === 'runtime') continue;
            let i = m.index + m[0].length, d = 1;
            const a = i;
            for (; i < t.length && d; i++) { if (t[i] === '(') d++; else if (t[i] === ')') d--; }
            const arg = t.slice(a, i - 1).trim(), at = path.relative(root, f) + ':' + t.slice(0, m.index).split('\n').length;
            calls++;
            if (fresh.test(arg)) continue;
            if (!/^[\w$]+$/.test(arg)) { bad.push(at + ' ' + arg); continue; }
            const before = t.slice(0, m.index), asg = [...before.matchAll(new RegExp('(?:^|[^\\w$.])' + arg.replace(/\$/g, '\\$') + '\\s*=(?!=)\\s*', 'g'))].pop();
            if (!asg || !fresh.test(t.slice(asg.index! + asg[0].length, asg.index! + asg[0].length + 80))) { bad.push(at + ' ' + arg + ': not a fresh view'); continue; }
            const since = t.slice(asg.index! + asg[0].length, m.index);
            if (new RegExp('\\.sendMessage\\(\\s*' + arg.replace(/\$/g, '\\$') + '\\s*\\)').test(since)) {
                const open = t.indexOf('connectionOpened = true', m.index);
                if (since.indexOf('connectionOpened = true') >= 0 || open < 0 || open - m.index > 200) bad.push(at + ' ' + arg + ': the same view sent again');
            }
        }
    }
    check('NET-01: all ' + calls + ' sendMessage calls in LMexpress/engine send a fresh view once (no retry of an enciphered buffer)', calls > 30 && bad.length === 0, bad.join('; '));
}

/* ---- QA-01 differential ---- */
{
    interface DiffStep { name: string; sent: string[]; key: number; error: string }
    const fx = fixture<{ steps: DiffStep[] }>('diff-sendbuffer.json');
    const parts = lmParts.filter((p) => /^        (sendBuffer\(|sendMessage\(|"shiftMessage"|"shiftKey")/.test(p));
    const cur = runSendSteps(parts, sendSteps(), cipherSrc);
    const K1 = 0x5a5aa5a5 | 0;
    const corrected: Record<string, (r: DiffStep) => boolean> = {
        'socket closed while enciphered': (r) => r.sent.length === 0 && r.key === K1,
        'a view on part of a bigger buffer': (r) => r.sent.join() === '100102'
    };
    const bad = fx.steps.filter((f, i) => {
        const r = cur[i];
        if (!r || r.name !== f.name || r.error) return true;
        if (corrected[f.name]) return !corrected[f.name](r) || JSON.stringify(r) === JSON.stringify(f);
        return JSON.stringify(r.sent) !== JSON.stringify(f.sent) || r.key !== f.key;
    }).map((f) => f.name);
    check('differential: sendMessage / sendBuffer bytes and key = before NET-01 (' + (fx.steps.length - 2) + ' steps); a closed socket no longer steps the key and a subview sends only its bytes',
        parts.length === 4 && Object.keys(corrected).every((n) => fx.steps.some((f) => f.name === n)) && bad.length === 0, bad.join('; '));
}

/* ---- DUP-03 ---- */
{
    const win = { master: { clientVersion: 31200, protocolVersion: 22 }, disableIntegrity: false, lockPosition: false, generatedClientKey: undefined as unknown };
    interface ShiftCtx extends vm.Context {
        lmShiftKey(k: number): number;
        lmShiftMessage(v: DataView | Buffer, k: number, w?: boolean): DataView | Buffer;
        lmGenerateClientKey(u: string, v: Uint8Array): number | null;
    }
    const ctx = { window: win, DataView, ArrayBuffer, Uint8Array, Math, legendmod: {} } as unknown as ShiftCtx;
    vm.createContext(ctx);
    vm.runInContext(cipherSrc, ctx);
    interface ShiftImpl {
        shiftKey(k: number): number;
        shiftMessage(v: DataView | Buffer, k: number, w?: boolean): DataView | Buffer;
    }
    const L = vm.runInContext('({' + lmParts.filter((p) => /^        "shift/.test(p)).join(',\n') + '})', ctx) as ShiftImpl;
    const S = vm.runInContext('({' + spectParts.filter((p) => /^    shift/.test(p)).join(',\n') + '})', ctx) as ShiftImpl;
    const other = vm.runInNewContext('({ DataView, ArrayBuffer })') as { DataView: DataViewConstructor; ArrayBuffer: ArrayBufferConstructor };
    let seed = 0x2545f491;
    const rnd = (): number => (seed = Math.imul(seed ^ seed >>> 15, 2246822507) + 0x9e3779b9 | 0) >>> 0;
    const keys = [0, 1, -1, 0x80000000 | 0, 0x7fffffff, 0x0a0b0c0d];
    for (let i = 0; i < 40; i++) keys.push(rnd() | 0);
    const lens = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 16, 17, 31, 32, 33, 1023, 1024, 1025, 65537];
    const who: Record<string, ShiftImpl> = { helper: { shiftKey: (k) => ctx.lmShiftKey(k), shiftMessage: (v, k, w) => ctx.lmShiftMessage(v, k, w) }, LM: L, Spect: S };
    const bad: string[] = [];
    let cases = 0;
    const runCase = (impl: ShiftImpl, plain: boolean, key: number, n: number, off: number, kind: string): boolean => {
        const before = new Uint8Array(off + n + 3);
        for (let i = 0; i < before.length; i++) before[i] = rnd() & 255;
        const want = new Array<number>(before.length);
        for (let i = 0; i < before.length; i++) want[i] = before[i];
        if (!plain) { const x = refXor(want.slice(off, off + n), key); for (let i = 0; i < n; i++) want[off + i] = x[i]; }
        let ab: ArrayBuffer, view: DataView | Buffer;
        if (kind === 'realm') { ab = new other.ArrayBuffer(before.length); new Uint8Array(ab).set(before); view = new other.DataView(ab, off, n); }
        else { ab = before.slice().buffer; view = kind === 'buffer' ? Buffer.from(ab, off, n) : new DataView(ab, off, n); }
        const back = impl.shiftMessage(view, key, kind === 'buffer');
        const got = new Uint8Array(ab);
        if (back !== view || got.length !== want.length) return false;
        for (let i = 0; i < got.length; i++) if (got[i] !== want[i]) return false;
        return true;
    };
    for (const dis of [false, true]) {
        win.disableIntegrity = dis;
        for (const name of Object.keys(who)) {
            const impl = who[name], plain = dis && name === 'LM';
            for (const key of keys) {
                cases++;
                if (impl.shiftKey(key) !== (plain ? 0 : refKey(key))) bad.push(name + ' key ' + key + ' disableIntegrity ' + dis);
                for (const n of lens) for (const off of [0, 1, 2, 3, 5]) for (const kind of ['view', 'realm', 'buffer']) {
                    if (n > 1025 && (off > 1 || kind !== 'view' || key !== keys[7])) continue;
                    cases++;
                    if (!runCase(impl, plain, key, n, off, kind)) bad.push(name + ' ' + kind + ' key ' + key + ' len ' + n + ' off ' + off + ' disableIntegrity ' + dis);
                }
            }
        }
    }
    win.disableIntegrity = false;
    check('DUP-03: lmShiftMessage / lmShiftKey, LM and Spect = the byte-wise reference (' + cases + ' cases: offsets 0-5, lengths 0-65537, other realm, Buffer; disableIntegrity on: LM plain with key 0, Spect enciphered)',
        bad.length === 0, bad.slice(0, 4).join('; ') + (bad.length > 4 ? ' (' + bad.length + ')' : ''));
    const lmSh = lmParts.filter((p) => /^        "shift/.test(p)).join('\n'), spSh = spectParts.filter((p) => /^    shift/.test(p)).join('\n');
    check('DUP-03: LM and Spect have no cipher of their own (they call lmShiftKey / lmShiftMessage: LM with window.disableIntegrity == true, Spect with false)',
        !/1540483477|setUint8|writeUInt8/.test(lmSh + spSh) && /lmShiftKey\(key, window\.disableIntegrity == true\)/.test(lmSh) && /lmShiftMessage\(view, key, write, window\.disableIntegrity == true\)/.test(lmSh) &&
        /lmShiftKey\(key, false\)/.test(spSh) && /lmShiftMessage\(view, key, write, false\)/.test(spSh));

    /* ---- C16 ---- */
    const refClientKey = (ip: string, options: Uint8Array): number => {
        let x: number | null = null;
        const suggestedValue = 1540483477;
        const parsedUrl = new URL(ip);
        const ipCheck = parsedUrl.hostname + parsedUrl.pathname.replace(/\/$/g, '');
        const newLength = ipCheck.length + options.byteLength;
        const uint8Arr = new Uint8Array(newLength);
        for (let i = 0; i < ipCheck.length; i++) uint8Arr[i] = ipCheck.charCodeAt(i);
        uint8Arr.set(options, ipCheck.length);
        const dv = new DataView(uint8Arr.buffer);
        let type = newLength - 1;
        const tailOffset = (type - 4 & -4) + 4 | 0;
        let newValue = type ^ 255;
        let offset = 0;
        for (; type > 3;) {
            x = Math.imul(dv.getInt32(offset, true), suggestedValue) | 0;
            newValue = (Math.imul(x >>> 24 ^ x, suggestedValue) | 0) ^ (Math.imul(newValue, suggestedValue) | 0);
            type -= 4;
            offset += 4;
        }
        if (type === 3) { newValue = uint8Arr[tailOffset + 2] << 16 ^ newValue; newValue = uint8Arr[tailOffset + 1] << 8 ^ newValue; }
        else if (type === 2) { newValue = uint8Arr[tailOffset + 1] << 8 ^ newValue; }
        else if (type !== 1) { x = newValue; }
        if (x !== newValue) x = Math.imul(uint8Arr[tailOffset] ^ newValue, suggestedValue) | 0;
        x = (x >>> 13) ^ x;
        x = Math.imul(x, suggestedValue) | 0;
        return (x >>> 15) ^ x;
    };
    const ckCtx = { window: win, DataView, Uint8Array, Math, URL } as unknown as ShiftCtx;
    vm.createContext(ckCtx);
    vm.runInContext(cipherSrc, ckCtx);
    interface KeyGenObj { generateClientKey(ip: string | null, opts: Uint8Array): number | null }
    const Lgk = vm.runInContext('({' + lmParts.filter((p) => /^        generateClientKey\(/.test(p)).join(',\n') + '})', ckCtx) as KeyGenObj;
    const Sgk = vm.runInContext('({' + spectParts.filter((p) => /^    generateClientKey\(/.test(p)).join(',\n') + '})', ckCtx) as KeyGenObj;
    const urls = [
        'wss://live-arena-19y1u3v.agar.io:443',
        'wss://live-arena-a.agar.io:443/',
        'wss://live-arena-ab.agar.io:443/room/',
        'wss://live-arena-abc.agar.io:443/r?x=1',
        'wss://x.io:443',
        'wss://ab.cd:443'
    ];
    const verBytesList = [
        new Uint8Array([54, 46, 48, 0]),
        new Uint8Array([0]),
        new Uint8Array([1, 2, 0]),
        new Uint8Array([1, 2, 3, 0]),
        new Uint8Array([1, 2, 3, 4, 0]),
        new Uint8Array([255, 128, 0])
    ];
    const ckBad: string[] = [];
    let ckCases = 0;
    for (const u of urls) {
        for (const vb of verBytesList) {
            ckCases++;
            const want = refClientKey(u, vb);
            win.generatedClientKey = 'untouched';
            const gs = Sgk.generateClientKey(u, vb);
            const spectClean = win.generatedClientKey === 'untouched';
            const gl = Lgk.generateClientKey(u, vb);
            const lmSet = win.generatedClientKey === want;
            const gh = ckCtx.lmGenerateClientKey(u, vb);
            if (gh !== want || gl !== want || gs !== want || !spectClean || !lmSet) {
                ckBad.push(u + ' len=' + vb.byteLength + ' want=' + want + ' got=' + [gh, gl, gs].join('/'));
            }
        }
    }
    let nullThrew = false;
    try { Lgk.generateClientKey(null, verBytesList[0]); } catch (_) { nullThrew = true; }
    const emptyOk = Lgk.generateClientKey('', verBytesList[0]) === null &&
        Sgk.generateClientKey('', verBytesList[0]) === null &&
        Lgk.generateClientKey(urls[0], new Uint8Array(0)) === null &&
        Sgk.generateClientKey(urls[0], new Uint8Array(0)) === null;
    check('C16: lmGenerateClientKey, LM and Spect match across ' + ckCases + ' URL/tail cases; LM throws null & writes generatedClientKey, Spect does not',
        ckBad.length === 0 && nullThrew && emptyOk &&
        !/1540483477/.test(Lgk.generateClientKey.toString() + Sgk.generateClientKey.toString()),
        ckBad.slice(0, 3).join('; ') + ' nullThrew=' + nullThrew + ' emptyOk=' + emptyOk);
}

console.log(failed ? failed + ' check(s) failed' : 'all send bounds checks passed');
process.exit(failed ? 1 : 0);
