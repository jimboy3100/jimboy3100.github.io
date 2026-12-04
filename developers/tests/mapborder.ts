/* Map border (opcode 64) as the server sends it, in Node with the real code cut out of
 * ogario/ogario.v4.js: the packet handler (handleMessage, _lmHandlePacket with opcode 64, the
 * LW beacon 240 and the map event 200), handleSubmessage (compressed 64), handleMapEvent, the
 * border snapshot methods (_lmOnServerBorder, _lmServerBorderNow, _lmReapplyServerBorder, the
 * trace), setMapOffset, calMinMax (the food box of "show viewports"), the tab-return restore of
 * the visibilitychange handler, the border resets of connect() and onClose(), drawMapBorders
 * (the Canvas border), _lmElTeamsActive and the Teams board _lmElTeamsBoard.
 * Cases: the 3.614-3.627 shrink (border, food box, tab return, valid packet), expansion and
 * shrink over every tier with tab returns during the transitions, a late beacon, a beacon before
 * any border, reconnect and server switch (no border from the previous socket), no food, FFA and
 * Teams, ordinary and full-world spectate camera, NaN / Infinity / reversed / empty borders,
 * a cut-short compressed border, EL with an integrity socket or a replay token, the Canvas
 * border and the world-spectate clamp agreeing with the server's centre and radius, the trace, the
 * target radius of the WebGL zone overlay (drawWebGLZone), the PixiJS glow of the deformed Expanding
 * Land border in strips along its polyline (#74 O8: _lmBorderPolyStrips, _lmBorderPolyGlow, the gate
 * _lmPixiBorderCtx and the map-layer fallback).
 * node developers/tests/mapborder.js [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import hostHelpersMod = require('./lib/host-helpers');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const HOST = hostHelpersMod.hostHelpers();

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
let failed = 0;
const check = (name: string, ok: boolean, info?: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + info + ']')); if (!ok) failed++; };

function block(start: string, from?: number): string | null {
    const i = src.indexOf(start, from || 0);
    if (i < 0) return null;
    let d = 0;
    for (let k = src.indexOf('{', i); k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
    }
    return null;
}
function between(a: string, b: string, from?: number): string | null {
    const i = src.indexOf(a, from || 0);
    const j = i < 0 ? -1 : src.indexOf(b, i + a.length);
    return i < 0 || j < 0 ? null : src.slice(i, j + b.length);
}
const methods = ['        _lmBorderValid(', '        _lmOnServerBorder(', '        _lmServerBorderNow()', '        _lmReapplyServerBorder(',
    '        setMapOffset(left', '        handleMapEvent(eventType', '        _lmResetMapEvent() {', '        _lmMapEventElapsed() {',
    '        handleSubmessage(message) {', '        calMinMax() {', '        drawMapBorders(ctx, macros', '        _lmApplyFullBorder(', '        _lmFullBorderNow()',
    '        translateX(x) {', '        translateY(x) {'].map((m) => [m, block(m)] as [string, string | null]);
const sectorFn = block('        calculateMapSector(t, xgh2');
if (!sectorFn) { console.log('FAIL code not found: calculateMapSector'); process.exit(1); }
const pktStart = src.indexOf('        handleMessage(data) {\n'), pktEnd = src.indexOf('        countPps() {', pktStart);
const teams = block('function _lmElTeamsActive(');
const resume = /if\s*\(LM\.isLegendWorld\)\s*LM\._lmReapplyServerBorder\('resume',\s*false\);/.test(src) ? "if (LM.isLegendWorld) LM._lmReapplyServerBorder('resume', false);" : null;
const connectReset = between('            this._connectSeq = (this._connectSeq || 0) + 1;', 'LM.isLegendWorld = false;') ||
    between('            this._connectSeq = /** @type {ConnectionGeneration} */ ((this._connectSeq || 0) + 1);', 'LM.isLegendWorld = false;');
const closeReset = between("            /* the closed socket's border must not outlive it", 'LM.isLegendWorld = false;');
const missing = methods.filter((m) => !m[1]).map((m) => m[0].trim());
if (pktStart < 0 || pktEnd < 0) missing.push('handleMessage');
if (!teams) missing.push('_lmElTeamsActive');
if (!resume) missing.push('tab-return restore');
if (!connectReset) missing.push('connect reset');
if (!closeReset) missing.push('onClose reset');
if (missing.length) { console.log('FAIL code not found: ' + missing.join(', ')); process.exit(1); }

const TIERS = [7071, 10000, 14142, 20000, 28284, 40000, 56569, 80000, 113137, 160000, 226274, 320000, 452548];
const diam = (tier: number): number => 2 * TIERS[tier] / Math.sqrt(Math.PI);

interface BorderSnap { minX: number; minY: number; maxX: number; maxY: number }
interface MapH {
    _connectSeq: number; mapEvent: Record<string, unknown>; mapTier: number; mapSize: number; mapOffset: number;
    isLegendWorld: boolean; serverType: string; gameMode: string; connectionIntegrity: boolean;
    socket: { id: number }; viewX: number; viewY: number; food: Array<{ x: number; y: number }>; viewXTrue: number; viewYTrue: number;
    mapMinX: number; mapMinY: number; mapMaxX: number; mapMaxY: number;
    mapMidX: number; mapMidY: number; mapOffsetX: number; mapOffsetY: number; mapOffsetFixed: boolean;
    srvViewMinX: number; srvViewMinY: number; srvViewMaxX: number; srvViewMaxY: number;
    viewMinX: number; viewMinY: number; viewMaxX: number; viewMaxY: number;
    _lmBorderCX: number; _lmBorderKX: number; _lmBorderKY: number;
    _lmServerBorder: BorderSnap | null;
    handleMessage(dv: DataView): void;
    handleSubmessage(dv: DataView | Uint8Array): void;
    calMinMax(): void;
    setMapOffset(l: number, t: number, r: number, b: number): void;
    _lmOnServerBorder(l: number, t: number, r: number, b: number, tag: string): void;
    _lmServerBorderNow(): BorderSnap | null;
    _lmReapplyServerBorder(tag: string, flag: boolean): boolean;
    _lmFullBorderNow(): BorderSnap | null;
    translateX(x: number): number;
    translateY(y: number): number;
    isLegendWorldMapDeformationVisible?: () => boolean;
    drawMapBorders(ctx: unknown, fixed: boolean, x0: number, y0: number, x1: number, y1: number, color: string, width: number): void;
}
function boot(opts?: { token?: string; integrity?: boolean }) {
    const o = opts || {};
    const warns: string[] = [], sent: DataView[] = [];
    const ctx: {
        console: { log(): void; info(): void; warn(...a: unknown[]): void; error(...a: unknown[]): void };
        Math: Math; Date: DateConstructor; Number: NumberConstructor; Object: ObjectConstructor; Array: ArrayConstructor; String: StringConstructor; JSON: JSON; isFinite: typeof isFinite;
        DataView: DataViewConstructor; ArrayBuffer: ArrayBufferConstructor; Uint8Array: Uint8ArrayConstructor; RangeError: RangeErrorConstructor; TextDecoder: typeof TextDecoder; setTimeout(): void;
        defaultmapsettings: Record<string, unknown>; lmRecRoom: () => boolean; defaultSettings: { foodSize: number; bordersWidth: number; bordersColor: string };
        $: () => { val(): string }; token: string;
        toastr: { info(): void; warning(): void; error(): void }; _lmTH: (k: string, en: string) => string; consoleMsgLM: string;
        application: { sendElClanTag(): void }; master: { login(): void };
        userBots: Record<string, unknown>; devicePixelRatio: number;
        LMEvents: { _has(): boolean; emit(): void };
        drawRender: { scale: number; canvasWidth: number; canvasHeight: number; onLegendWorldConnected(): void; onLegendWorldMapEvent(): void };
        window?: unknown; LM?: MapH; legendmod?: MapH; ogario?: MapH;
    } = {
        console: { log() { }, info() { }, warn: (...a) => { warns.push(a.join(' ')); }, error: (...a) => { warns.push('ERROR ' + a.join(' ')); } },
        Math, Date, Number, Object, Array, String, JSON, isFinite, DataView, ArrayBuffer, Uint8Array, RangeError, TextDecoder, setTimeout() { },
        defaultmapsettings: {}, lmRecRoom: () => false, defaultSettings: { foodSize: 5, bordersWidth: 20, bordersColor: '#ff0000' },
        $: () => ({ val: () => ctx.token || '' }), token: o.token || '',
        toastr: { info() { }, warning() { }, error() { } }, _lmTH: (_k, en) => en, consoleMsgLM: '',
        application: { sendElClanTag() { } }, master: { login() { } },
        userBots: {}, devicePixelRatio: 2,
        LMEvents: { _has: () => false, emit() { } },
        drawRender: { scale: 0.5, canvasWidth: 915, canvasHeight: 412, onLegendWorldConnected() { }, onLegendWorldMapEvent() { } }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(teams!, ctx);
    const h = vm.runInContext('({' + methods.map((m) => m[1]).join(',\n') + ',\n' + src.slice(pktStart, pktEnd).replace(/,\s*$/, '') + '})', ctx) as MapH;
    Object.assign(h, {
        _connectSeq: 0, mapEvent: {}, mapTier: -1, mapSize: 0, mapOffset: 0, isLegendWorld: false, serverType: 'private',
        connectionIntegrity: !!o.integrity, socket: { id: 1 }, viewX: 0, viewY: 0, food: [], viewXTrue: 0, viewYTrue: 0,
        scale: 1, addSpect() { }, countPps() { }, flushCellsData() { }, closeConnection() { }, _lmConnTo() { },
        createView: (n: number) => new DataView(new ArrayBuffer(n)), sendMessage: (v: DataView) => sent.push(v),
        decompressMessage: (m: unknown) => m
    });
    ctx.LM = ctx.legendmod = ctx.ogario = h;
    const connect = vm.runInContext('(function () {\n' + connectReset + '\n})', ctx) as (this: MapH) => void;
    const close = vm.runInContext('(function () {\n' + closeReset + '\n})', ctx) as (this: MapH) => void;
    const restore = vm.runInContext('(function (hiddenMs) {\n' + resume + '\n})', ctx) as (ms: number) => void;
    return {
        h, ctx, warns, sent,
        connect() { h.socket = { id: h._connectSeq + 2 }; connect.call(h); },
        close() { close.call(h); },
        resume(ms?: number) { restore(ms || 3000); }
    };
}
function border(minX: number, minY: number, maxX: number, maxY: number, gameType?: number): DataView {
    const n = gameType === undefined ? 33 : 38;
    const v = new DataView(new ArrayBuffer(n));
    v.setUint8(0, 64);
    [minX, minY, maxX, maxY].forEach((x, i) => v.setFloat64(1 + i * 8, x, true));
    if (gameType !== undefined) v.setUint32(33, gameType >>> 0, true);
    return v;
}
const circle = (d: number, cx?: number, cy?: number): DataView => border((cx || 0) - d / 2, (cy || 0) - d / 2, (cx || 0) + d / 2, (cy || 0) + d / 2);
const beacon = (): DataView => new DataView(new Uint8Array([240, 0x4C, 0x57]).buffer);
function mapEvent(type: number, cur: number, target: number, transTicks: number, tier: number): DataView {
    const v = new DataView(new ArrayBuffer(43));
    v.setUint8(0, 200); v.setUint8(1, type);
    [cur, target, 0, 0].forEach((x, i) => v.setFloat64(2 + i * 8, x, true));
    v.setUint32(34, transTicks || 0, true); v.setUint32(38, 0, true); v.setUint8(42, tier);
    return v;
}
function compressed(minX: number, minY: number, maxX: number, maxY: number, len?: number): Buffer {
    const b = Buffer.alloc(33);
    b[0] = 64;
    [minX, minY, maxX, maxY].forEach((x, i) => b.writeDoubleLE(x, 1 + i * 8));
    return len ? b.subarray(0, len) : b;
}
const box = (h: MapH): string => [h.mapMinX, h.mapMinY, h.mapMaxX, h.mapMaxY].map((v) => Math.round(v)).join(',');
const want = (d: number, cx?: number, cy?: number): string => [(cx || 0) - d / 2, (cy || 0) - d / 2, (cx || 0) + d / 2, (cy || 0) + d / 2].map((v) => Math.round(v)).join(',');
function elJoin(t: ReturnType<typeof boot>, d: number, gameType?: number): void {
    t.connect();
    t.h.handleMessage(border(-d / 2, -d / 2, d / 2, d / 2, gameType === undefined ? 0 : gameType));
    t.h.handleMessage(beacon());
}
const foodBox = (h: MapH, half: number): void => { h.food = []; for (let x = -half; x <= half; x += half / 4) for (let y = -half; y <= half; y += half / 4) h.food.push({ x, y }); };

/* 1. the reported shrink */
{
    const t = boot(), h = t.h;
    elJoin(t, 40000);
    check('EL join: map 40000 centred, mapOffset 0', h.isLegendWorld && h.mapSize === 40000 && h.mapOffset === 0 && box(h) === want(40000), box(h) + ' size ' + h.mapSize);
    foodBox(h, 8000);
    h.calMinMax();
    check('food box goes to srvViewMin/Max, not the border fields', Math.round(h.srvViewMaxX) === 8015 && h.viewMaxX === 20000, h.srvViewMaxX + ' ' + h.viewMaxX);
    Object.assign(h, { viewMinX: h.srvViewMinX, viewMinY: h.srvViewMinY, viewMaxX: h.srvViewMaxX, viewMaxY: h.srvViewMaxY });
    t.resume();
    check('tab return keeps the server border (was 16000 from the food box)', h.mapSize === 40000 && box(h) === want(40000), box(h) + ' size ' + h.mapSize);
    Object.assign(h, { mapMinX: -8000, mapMaxX: 8000, mapSize: 16000 });
    t.resume();
    check('tab return repairs a map that no longer matches the last packet', h.mapSize === 40000 && box(h) === want(40000), box(h));
    h.handleMessage(circle(40000));
    check('the next valid packet: same map', h.mapSize === 40000 && box(h) === want(40000));
}

/* 2. expansion and shrink over every tier */
{
    const t = boot(), h = t.h;
    elJoin(t, diam(0));
    let ok = true, info = '';
    const tierPath: number[] = [];
    for (let i = 0; i < TIERS.length; i++) tierPath.push(i);
    for (let i = TIERS.length - 2; i >= 0; i--) tierPath.push(i);
    for (let i = 0; i <= 5; i++) tierPath.push(i);
    for (let i = 4; i >= 2; i--) tierPath.push(i);
    for (let k = 1; k < tierPath.length; k++) {
        const a = tierPath[k - 1], b = tierPath[k];
        h.handleMessage(mapEvent(b > a ? 1 : 4, diam(a), diam(b), 50, a));
        for (let s = 1; s <= 4; s++) {
            const d = diam(a) + (diam(b) - diam(a)) * s / 4;
            h.handleMessage(circle(d));
            if (s === 2) {
                const before = box(h), cam = h.viewX + ',' + h.viewY;
                Object.assign(h, { viewX: 123, viewY: -45 });
                t.resume(5000);
                if (box(h) !== before || h.viewX !== 123) { ok = false; info = 'resume changed ' + before + ' -> ' + box(h) + ' cam ' + cam; }
            }
            if (box(h) !== want(d) || h.mapSize !== ~~d) { ok = false; info = 'tier ' + a + '->' + b + ' step ' + s + ': ' + box(h) + ' want ' + want(d); }
        }
        if (h.mapTier !== b) { ok = false; info = 'tier ' + h.mapTier + ' want ' + b; }
        h.handleMessage(mapEvent(5, diam(b), diam(b), 0, b));
    }
    check('expansion and shrink through tiers 0-12-0-5-2: map follows every packet, tier right', ok, info);
    check('no warnings', !t.warns.length, t.warns[0]);
}

/* 3. late beacon, beacon before any border, reconnect, server switch */
{
    const t = boot(), h = t.h;
    t.connect();
    h.handleMessage(circle(diam(5)));
    check('before the beacon: generic private map', !h.isLegendWorld && h.mapOffset === h.mapSize / 2);
    h.handleMessage(beacon());
    check('late beacon re-derives this socket\'s border as EL', h.isLegendWorld && h.mapOffset === 0 && h.mapSize === ~~diam(5) && h.mapTier === 5 && box(h) === want(diam(5)));

    t.connect();
    Object.assign(h, { mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071, mapSize: 14142 });
    check('connect drops the snapshot', h._lmServerBorderNow() === null);
    h.handleMessage(beacon());
    check('beacon before the new border keeps the old one away', box(h) === '-7071,-7071,7071,7071' && h.mapSize === 14142, box(h));
    t.resume();
    check('tab return without a border of this socket changes nothing', box(h) === '-7071,-7071,7071,7071');
    h.handleMessage(circle(diam(2)));
    check('then the new server\'s border', h.mapSize === ~~diam(2) && box(h) === want(diam(2)) && h.mapTier === 2);

    t.close();
    check('onClose drops the snapshot and EL', h._lmServerBorderNow() === null && !h.isLegendWorld);
    elJoin(t, diam(3));
    check('reconnect: the new border', h.mapSize === ~~diam(3) && box(h) === want(diam(3)));

    h._connectSeq++;
    check('stale epoch is not used', h._lmServerBorderNow() === null && h._lmReapplyServerBorder('test', true) === false);
}

/* 4. ClearAll / respawn keep the border; no food */
{
    const t = boot(), h = t.h;
    elJoin(t, diam(6));
    h.food = [];
    h.calMinMax();
    Object.assign(h, { mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071 });
    check('ClearAll keeps the snapshot', !!h._lmServerBorderNow());
    t.resume();
    check('no food, after ClearAll: tab return restores the server border', box(h) === want(diam(6)) && h.mapSize === ~~diam(6));
}

/* 5. FFA and Teams through border packets, beacon and tab return */
{
    const t = boot(), h = t.h;
    elJoin(t, diam(4), 1);
    check('Teams handshake: teams mode', h.gameMode === ':teams');
    h.handleMessage(border(-diam(5) / 2, -diam(5) / 2, diam(5) / 2, diam(5) / 2, 0xFFFFFFFF));
    h.handleMessage(circle(diam(5)));
    t.resume();
    check('Teams survives play border, tier change and tab return', h.gameMode === ':teams' && h.mapSize === ~~diam(5));
    elJoin(t, diam(4), 0);
    check('FFA handshake on a new socket: not teams', h.gameMode === ':expandingland' && h.mapSize === ~~diam(4));
    Object.assign(h, { viewX: 1234, viewY: -987 });
    h._lmOnServerBorder(-16000, -16000, 16000, 16000, 'test');
    const keepExpand = h.mapOffsetFixed && h.mapMinX === -16000 && h.mapMaxX === 16000 && h.viewX === 1234 && h.viewY === -987;
    h._lmOnServerBorder(-6000, -6000, 6000, 6000, 'test');
    const keepContract = h.mapOffsetFixed && h.mapMinX === -6000 && h.mapMaxX === 6000 && h.viewX === 1234 && h.viewY === -987;
    h._lmReapplyServerBorder('beacon', true);
    check('EL expansion, contraction and beacon snapshot reapply keep calibrated camera',
        keepExpand && keepContract && h.viewX === 1234 && h.viewY === -987,
        [keepExpand, keepContract, h.viewX, h.viewY]);
}

/* 6. invalid borders change nothing */
{
    const t = boot(), h = t.h;
    elJoin(t, diam(5));
    const snap = h._lmServerBorder, before = box(h) + ' ' + h.mapSize + ' ' + h.mapTier;
    const bad = [[NaN, 0, 100, 100], [0, 0, Infinity, 100], [-Infinity, -100, 100, 100], [100, 100, -100, -100], [0, 0, 0, 5000], [10, 10, 10.5, 9000]];
    bad.forEach((b) => h.handleMessage(border(b[0], b[1], b[2], b[3])));
    check('NaN / Infinity / reversed / empty borders: map, size, tier, snapshot unchanged', box(h) + ' ' + h.mapSize + ' ' + h.mapTier === before && h._lmServerBorder === snap && h.viewMaxX === diam(5) / 2, box(h));
    h.setMapOffset(NaN, 0, 1, 1);
    check('setMapOffset itself ignores an invalid border', box(h) + ' ' + h.mapSize + ' ' + h.mapTier === before);
    check('snapshot is frozen', Object.isFrozen(snap));
    h.handleSubmessage(compressed(-3000, -3000, 3000, 3000, 20));
    check('cut-short compressed border is dropped whole', box(h) + ' ' + h.mapSize === before.split(' ').slice(0, 2).join(' ') && h.viewMinX === -diam(5) / 2);
    h.handleSubmessage(compressed(-3000, -3000, 3000, 3000));
    check('compressed border goes through the same handler', h.mapSize === 6000 && box(h) === want(6000) && h._lmServerBorder!.maxX === 3000);
    h.handleSubmessage(compressed(NaN, 0, 1, 1));
    check('compressed invalid border is dropped', h.mapSize === 6000);
    check('one warning per 5 s', t.warns.filter((w) => w.indexOf('invalid map border') >= 0).length === 1, t.warns.join(' | '));
}

/* 7. EL never uses the agar.io offset math */
const elIntegrityCases: Array<[string, { integrity?: boolean; token?: string }]> = [
    ['EL on an integrity socket', { integrity: true }],
    ['EL replay with a 7-character token', { token: 'replay^abcdefg(1).lm' }]
];
elIntegrityCases.forEach(([name, o]) => {
    const t = boot(o), h = t.h;
    elJoin(t, 40000);
    h.connectionIntegrity = !!o.integrity;
    h.handleMessage(circle(30000));
    check(name + ': not zero-size', h.mapMaxX - h.mapMinX === 30000 && box(h) === want(30000) && h.mapSize === 30000, box(h));
});
{
    const t = boot(), h = t.h;
    t.connect();
    h.connectionIntegrity = true;
    h.handleMessage(border(1000, 2000, 15142, 16142));
    check('agar.io 14142 border: same map as before (edges, offset, size 14142)', h.mapSize === 14142 && h.mapOffset === 7071 && h.mapMinX === 1000 && h.mapMaxY === 16142 &&
        h.mapOffsetX === -8071 && h.mapOffsetY === -9071 && h.mapOffsetFixed);
    h.handleMessage(border(5000, 5000, 9000, 9000));
    check('agar.io: a later small opcode 64 is still ignored', h.mapMinX === 1000);
}
/* 7b. agar.io live full border */
{
    const B = [-7324.601462458406, -6192.663946706215, 6864.994673375264, 7909.431799099125];
    const t = boot(), h = t.h;
    t.connect();
    h.connectionIntegrity = true;
    h.handleMessage(border(B[0], B[1], B[2], B[3]));
    const cx = (B[0] + B[2]) / 2, cy = (B[1] + B[3]) / 2;
    check('live border: map edges are the real ones', h.mapMinX === B[0] && h.mapMinY === B[1] && h.mapMaxX === B[2] && h.mapMaxY === B[3] && h.mapOffsetFixed, box(h));
    check('live border: exact centre (mapMid, mapOffsetX = -centre) and spect.js scale', h.mapMidX === cx && h.mapMidY === cy && h.mapOffsetX === -cx && h.mapOffsetY === -cy &&
        h._lmBorderCX === cx && Math.abs(h._lmBorderKX * (B[2] - B[0]) - 14142.135623730952) < 1e-9 && Math.abs(h._lmBorderKY * (B[3] - B[1]) - 14142.135623730952) < 1e-9);
    const app = vm.runInContext('({' + sectorFn + '})', t.ctx) as { calculateMapSector(x: number, y: number, raw: boolean): string };
    t.ctx.LM!.mapOffsetFixed = true;
    const sec = (x: number, y: number) => app.calculateMapSector(x, y, true);
    check('live border: sectors A1 at the top left edge, C3 at the centre, E5 at the bottom right edge',
        sec(B[0] + 1, B[1] + 1) === 'A1' && sec(cx, cy) === 'C3' && sec(B[2] - 1, B[3] - 1) === 'E5', [sec(B[0] + 1, B[1] + 1), sec(cx, cy), sec(B[2] - 1, B[3] - 1)].join());
    const mm = (x: number, off: number) => (x + off + h.mapOffset) / h.mapSize;
    check('live border: minimap puts the edges at its edges and the centre in the middle',
        Math.abs(mm(B[0], h.mapOffsetX)) < 0.002 && Math.abs(mm(B[2], h.mapOffsetX) - 1) < 0.002 && Math.abs(mm(B[1], h.mapOffsetY)) < 0.002 &&
        Math.abs(mm(B[3], h.mapOffsetY) - 1) < 0.002 && mm(cx, h.mapOffsetX) === 0.5, [mm(B[0], h.mapOffsetX), mm(B[2], h.mapOffsetX)].join());
    let drift = 0;
    for (const x of [B[0], cx, B[2], 1234.5, -6000.25]) drift = Math.max(drift, Math.abs(h.translateX(h.translateX(x)) - x));
    check('live border: Rotate Map mirrors edge onto edge, centre fixed, no drift', h.translateX(B[0]) === B[2] && h.translateY(B[3]) === B[1] && h.translateX(cx) === cx && drift < 1e-9);
    h.handleMessage(border(-1716.85, 834.87, 2533.1, 3394.9));
    check('live border: a view rect (4250 x 2560) never becomes the map', h.mapMinX === B[0] && h.mapMaxY === B[3]);
    h.mapOffsetFixed = false;
    h.handleMessage(border(-1716.85, 834.87, 2533.1, 3394.9));
    check('live border: after a ClearAll a view rect keeps the full border', h.mapMinX === B[0] && h.mapMaxY === B[3] && h.mapOffsetX === -cx && (h.mapOffsetFixed as boolean) === true);
    t.connect();
    h.connectionIntegrity = true;
    h.handleMessage(border(-1716.85, 834.87, 2533.1, 3394.9));
    check('live border: a new socket does not reuse the previous one\'s full border', h.mapMinX !== B[0] && !h.mapOffsetFixed && h._lmFullBorderNow() === null);
}

/* 8. consumers */
{
    const t = boot(), h = t.h;
    elJoin(t, diam(7));
    h.handleMessage(circle(diam(7), 0, 0));
    const arcs: number[][] = [];
    const ctx2d = { arc(x: number, y: number, r: number) { arcs.push([x, y, r]); }, beginPath() { }, stroke() { }, moveTo() { }, lineTo() { }, closePath() { } };
    const bw = 20 / 2;
    h.isLegendWorldMapDeformationVisible = () => false;
    h.drawMapBorders(ctx2d, h.mapOffsetFixed, h.mapMinX - bw, h.mapMinY - bw, h.mapMaxX + bw, h.mapMaxY + bw, '#f00', 20);
    const b = h._lmServerBorder!, cx = (b.minX + b.maxX) / 2, r = (b.maxX - b.minX) / 2;
    check('Canvas border circle = server centre and radius', arcs.length === 1 && arcs[0][0] === cx && arcs[0][1] === (b.minY + b.maxY) / 2 && arcs[0][2] === r + bw, JSON.stringify(arcs));
    Object.assign(h, { viewX: 4000, viewY: -2000 });
    t.resume();
    check('world spectate camera kept on tab return; map midpoint = server centre', h.viewX === 4000 && h.mapMidX === cx && h.mapMidY === (b.minY + b.maxY) / 2);
}

/* 10. replaced socket message dropped */
{
    const fc = block('        _finishConnect(url, app) {');
    if (!fc) check('_finishConnect found', false);
    else {
        const noop = () => { };
        interface WsObj { url: string; readyState: number; close(): void; onmessage?: (ev: { data: ArrayBuffer }) => void }
        class FakeWs implements WsObj {
            url: string; readyState = 0; close = noop;
            static CONNECTING = 0; static OPEN = 1;
            constructor(url: string) { this.url = url; }
        }
        const g: Record<string, unknown> = {
            console: { log: noop, warn: noop, error: noop }, Math, Date, Number, Object, JSON, parseInt, setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop
        };
        Object.assign(g, HOST);
        g.window = g;
        g.WebSocket = FakeWs;
        g.application = new Proxy({}, { get: () => noop });
        g.localStorage = { getItem: () => null, setItem: noop };
        g.__env = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in g), get: () => noop });
        vm.createContext(g);
        try {
            const obj = vm.runInContext('with (__env) { ({' + fc + '}) }', g) as Record<string, unknown>;
            let got = 0;
            Object.assign(obj, { serverType: 'private', socket: null, ws: 'wss://b.example/', integrity: false, onMessage() { got++; }, onOpen: noop, onClose: noop, onError: noop });
            const app = new Proxy(obj, { get: (t, k: string) => k in t ? t[k] : noop }) as {
                socket: WsObj | null;
                _finishConnect(u: string, a: unknown): void;
            };
            app._finishConnect('wss://a.example/', app);
            const oldHandler = app.socket!.onmessage!;
            app._finishConnect('wss://b.example/', app);
            oldHandler({ data: new ArrayBuffer(33) });
            app.socket!.onmessage!({ data: new ArrayBuffer(33) });
            check('replaced socket: its queued message is dropped, the new socket\'s is read', got === 1, 'onMessage calls ' + got);
        } catch (e) { check('_finishConnect runs in the test', false, (e as Error).message); }
    }
}

/* 11. drawWebGLZone */
{
    const zf = block('        drawWebGLZone() {');
    if (!zf) check('drawWebGLZone found', false);
    else {
        const u: Record<string, number> = {}, noop = () => { };
        const g = {
            Math, Date, Number, LM: {
                mapEvent: {
                    active: true, phase: 2, startTime: Date.now(), transitionDuration: 1000, centerX: 0, centerY: 0,
                    targetSize: TIERS[2], prevMinX: -diam(3) / 2, prevMaxX: diam(3) / 2, prevMinY: -diam(3) / 2, prevMaxY: diam(3) / 2
                },
                mapMinX: -diam(3) / 2, mapMaxX: diam(3) / 2, mapMinY: -diam(3) / 2, mapMaxY: diam(3) / 2
            }
        };
        vm.createContext(g);
        Object.assign(g.LM, vm.runInContext('({' + block('        _lmMapEventElapsed() {') + '})', g));
        try {
            const obj = vm.runInContext('({' + zf + '})', g) as Record<string, unknown> & { drawWebGLZone(): void };
            Object.assign(obj, {
                gridGl: { uniform1f: (k: string, v: number) => { u[k] = v; }, uniform2f: noop, drawArrays: noop, TRIANGLES: 4, TRIANGLE_STRIP: 5 },
                gridGlZoneProgram: {}, gridGlZoneVAO: {}, _lmGlPass: noop, scale: 1, canvasWidth: 100, canvasHeight: 100,
                u_zone_zonePrevHalf: 'prev', u_zone_zoneCurrHalf: 'curr', u_zone_zoneCurrentHalf: 'now'
            });
            obj.drawWebGLZone();
            const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
            check('WebGL zone: target radius = size / sqrt(pi), previous and current radius = border half',
                near(u.curr, TIERS[2] / Math.sqrt(Math.PI)) && near(u.prev, diam(3) / 2) && near(u.now, diam(3) / 2), JSON.stringify(u));
        } catch (e) { check('drawWebGLZone runs in the test', false, (e as Error).message); }
    }
}

/* OVL-03: drawSectors */
{
    const ds = block('        drawSectors(ctx, mapOffset,');
    if (!ds) check('drawSectors found', false);
    else {
        const g = { defaultmapsettings: { showMiniMapGrid: false }, defaultSettings: { miniMapFontWeight: '', miniMapFontFamily: '' } };
        vm.createContext(g);
        const R = vm.runInContext('({' + ds + '})', g) as {
            drawMapBorders?: () => void;
            drawSectors(ctx: unknown, mapOffset: boolean, a: number, b: number, c: number, d: number, e: number, f: number, c1: string, c2: string, lw: number, flag: boolean): void;
        };
        let borders = 0;
        R.drawMapBorders = () => { borders++; };
        const rec = () => {
            const st = {
                rects: [] as string[],
                ctx: { lineWidth: 0, strokeStyle: '', beginPath() { }, moveTo() { }, lineTo() { }, stroke() { }, fillText() { }, strokeRect(...a: number[]) { st.rects.push(a.join(',') + ' lw ' + st.ctx.lineWidth + ' ' + st.ctx.strokeStyle); } }
            };
            return st;
        };
        const a = rec();
        R.drawSectors(a.ctx, true, 5, 5, 0.5, 20, 199.5, 190.5, '#aabbcc', '#aabbcc', 1, false);
        check('minimap outline: one rectangle around the minimap, line width 1, its colour; not the world border',
            a.rects.join('|') === '0.5,20,199,170.5 lw 1 #aabbcc' && borders === 0, a.rects.join('|') + ' borders ' + borders);
        const b = rec();
        R.drawSectors(b.ctx, false, 5, 5, 0.5, 20, 199.5, 190.5, '#aabbcc', '#aabbcc', 1, false);
        check('minimap outline: none without the map offset (as before)', b.rects.length === 0 && borders === 0, b.rects.join('|'));
        g.defaultmapsettings.showMiniMapGrid = true;
        const c = rec();
        R.drawSectors(c.ctx, true, 5, 5, 0.5, 20, 199.5, 190.5, '#aabbcc', '#aabbcc', 1, false);
        check('minimap grid on: the grid lines, no outline rectangle', c.rects.length === 0, c.rects.join('|'));
    }
}

/* the Expanding Land Teams board (_lmElTeamsBoard): the pie shares by size, the player's team
 * (its cell colour's dominant channel) marked, only while the Teams flag belongs to this socket */
{
    const board = block('function _lmElTeamsBoard(');
    if (!board) { console.log('FAIL code not found: _lmElTeamsBoard'); process.exit(1); }
    const shown: string[] = [];
    const g: { window?: unknown; application: { displayLeaderboard(html: string): void }; Math: Math; String: StringConstructor; parseInt: typeof parseInt;
        run?: (c: unknown) => void; active?: (c: unknown) => boolean } = { application: { displayLeaderboard: (html: string) => { shown.push(html); } }, Math, String, parseInt };
    g.window = g;
    vm.createContext(g);
    vm.runInContext(teams! + '\n' + board + '\nthis.run = _lmElTeamsBoard; this.active = _lmElTeamsActive;', g);
    const sock = {};
    const client = (o: Record<string, unknown>) => Object.assign({ socket: sock, _lmElTeamsSocket: sock, serverType: 'expandingland', isLegendWorld: true, play: true,
        pieChart: [0.2, 0.5, 0.3], playerCells: [{ color: '#00df00' }] }, o);
    const row = (n: number, team: number, pct: number, me: boolean) => '<span' + (me ? ' class="me"' : '') + '>' + n + '. <i style="font-style:normal;color:' +
        ['#df0000', '#00df00', '#0000df'][team] + '">\u25CF</i> ' + pct + '%</span>';
    g.run!(client({}));
    check('Teams board: the teams by share, the player\'s (green) marked', shown.length === 1 && shown[0] === row(1, 1, 50, true) + row(2, 2, 30, false) + row(3, 0, 20, false), shown[0]);
    shown.length = 0;
    g.run!(client({ play: false })); g.run!(client({ playerCells: [{ color: '#999999' }], pieChart: [0.5, 0.5] })); g.run!(client({ pieChart: [] })); g.run!(client({ pieChart: null }));
    check('Teams board: not playing or a grey cell marks none (equal shares keep their order); no shares: no board',
        shown.length === 2 && shown[0] === row(1, 1, 50, true).replace(' class="me"', '') + row(2, 2, 30, false) + row(3, 0, 20, false) &&
        shown[1] === row(1, 0, 50, false) + row(2, 1, 50, false), shown.join(' | '));
    check('Teams flag: only on the socket that announced it, only on Expanding Land',
        g.active!(client({})) && !g.active!(client({ _lmElTeamsSocket: {} })) && !g.active!(client({ socket: null })) &&
        !g.active!(client({ serverType: 'agario', isLegendWorld: false })) && g.active!(client({ serverType: 'private', isLegendWorld: true })));
}
/* #74 O8: the deformed Expanding Land border glow in PixiJS: strips along the polyline that
 * drawMapBorders draws (_lmBorderPolyStrips), its stand-in route (_lmBorderPolyGlow), the gate
 * (_lmPixiBorderCtx) and a fallback in the map layer, not on the bridge */
{
    const fns = ['        _lmBorderPolyStrips(', '        _lmPixiBorderCtx(', '        drawMapBorders(ctx, macros'].map((m) => block(m));
    const glowFn = block('            LP._lmBorderPolyGlow = function');
    const stripGlsl = block('        _lmGlslBorderStrip()');
    const meshFn = block('        _lmPixiFxMesh(P, kind, depth)');
    if (fns.some((f) => !f) || !glowFn || !stripGlsl || !meshFn) check('O8: code found', false, fns.map((f) => !!f).join(',') + ' ' + !!glowFn + ' ' + !!stripGlsl + ' ' + !!meshFn);
    else {
        interface O8R {
            [k: string]: unknown;
            _lmBorderPolyStrips(p: ArrayLike<number>, start: number, end: number, pad: number, segs: Float64Array, out: Float64Array): number;
            _lmPixiBorderCtx(x0: number, y0: number, x1: number, y1: number, color: string, lw: number): unknown;
            drawMapBorders(ctx: unknown, fixed: boolean, x0: number, y0: number, x1: number, y1: number, color: string, width: number): void;
        }
        const g: Record<string, unknown> = { Math, Number, Float64Array, Infinity,
            defaultSettings: { bordersColor: '#ff0000', borderGlowColor: '#00ff00', borderGlowSize: 15 }, defaultmapsettings: { borderGlow: true } };
        g.window = g;
        g.legendmod = g.LM = { isLegendWorld: true };
        vm.createContext(g);
        const R = vm.runInContext('({' + fns.join(',\n') + '})', g) as O8R;
        const glow = vm.runInContext('(function () { var LP = {}; LP._lmBorderPolyGlow = function' + glowFn.slice(glowFn.indexOf('function') + 8) + '; return LP._lmBorderPolyGlow; })()', g) as (this: unknown, ...a: unknown[]) => boolean;
        /* the deformed polyline exactly as drawMapBorders draws it (a breathing wobble) */
        const pts: number[] = [];
        let closed = false;
        const rec = { strokeStyle: '', lineWidth: 0, shadowBlur: 0, shadowColor: '', beginPath() { pts.length = 0; closed = false; }, moveTo(x: number, y: number) { pts.push(x, y); },
            lineTo(x: number, y: number) { pts.push(x, y); }, closePath() { closed = true; }, arc() { }, stroke() { } };
        Object.assign(R, {
            scale: 0.4, isLegendWorldMapDeformationVisible: () => true,
            deformWorldPoint(x: number, y: number, o: { x: number; y: number }) {
                const a = Math.atan2(y - 300, x + 200), k = 1 + 0.015 * Math.sin(5 * a) + 0.01 * Math.cos(3 * a);
                o.x = -200 + (x + 200) * k; o.y = 300 + (y - 300) * k; return o;
            }
        });
        R.drawMapBorders(rec, true, -7271, -6771, 6871, 7371, '#ff0000', 20);
        const segs = new Float64Array(256), out = new Float64Array(640);
        const pad = 4 * 25 + 4 * 30 + 4;
        const n = R._lmBorderPolyStrips(pts, 0, pts.length, pad, segs, out);
        check('O8: drawMapBorders draws the deformed border as a closed 64-segment polyline; one strip per segment (the closing point dropped)',
            closed && pts.length === 130 && n === 64, pts.length + ' points, ' + n + ' strips');
        /* a strip: the quad start inner, end inner, end outer, start outer */
        const quad = (k: number): number[][] => { const o = k * 10; return [[out[o], out[o + 1]], [out[o + 4], out[o + 5]], [out[o + 6], out[o + 7]], [out[o + 2], out[o + 3]]]; };
        const inside = (q: number[][], x: number, y: number): boolean => {
            let sg = 0;
            for (let i = 0; i < 4; i++) {
                const a = q[i], b = q[(i + 1) % 4], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
                if (Math.abs(c) < 1e-6) continue;
                const t = c > 0 ? 1 : -1;
                if (sg && t !== sg) return false;
                sg = t;
            }
            return true;
        };
        const segDist = (j: number, x: number, y: number): number => {
            const ax = segs[j * 4], ay = segs[j * 4 + 1], dx = segs[j * 4 + 2] - ax, dy = segs[j * 4 + 3] - ay;
            const f = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
            return Math.hypot(x - ax - dx * f, y - ay - dy * f);
        };
        const inRange = (k: number, j: number): boolean => { const f = out[k * 10 + 8], c = out[k * 10 + 9]; return ((j - f + n) % n) < c; };
        let seed = 12345;
        const rnd = (): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
        let near = 0, uncovered = 0, twice = 0, missed = 0, maxCount = 0;
        for (let i = 0; i < 40000; i++) {
            /* points round the border, within and past the reach of the glow */
            const a = rnd() * 2 * Math.PI, r = 7071 + (rnd() * 2 - 1) * (pad + 400);
            const x = -200 + Math.cos(a) * r, y = 300 + Math.sin(a) * r;
            let hits = 0, at = -1;
            for (let k = 0; k < n; k++) if (inside(quad(k), x, y)) { hits++; at = k; }
            if (hits > 1) twice++;
            let reach = false;
            for (let j = 0; j < n; j++) {
                if (segDist(j, x, y) > pad) continue;
                reach = true;
                if (at >= 0 && !inRange(at, j)) missed++;
            }
            if (reach) { near++; if (!hits) uncovered++; }
        }
        for (let k = 0; k < n; k++) maxCount = Math.max(maxCount, out[k * 10 + 9]);
        check('O8: the strips cover every point the glow reaches, none twice (no double blend), and each lists every segment that reaches it',
            near > 10000 && !uncovered && !twice && !missed && maxCount < n, near + ' near, ' + uncovered + ' uncovered, ' + twice + ' twice, ' + missed + ' missed segments, longest run ' + maxCount);
        let shared = true;
        for (let k = 0; k < n; k++) { const o = k * 10, q = ((k + n - 1) % n) * 10 + 4; for (let c = 0; c < 4; c++) if (out[o + c] !== out[q + c]) shared = false; }
        check('O8: neighbouring strips share their corners exactly (no gap, no overlap on the GPU)', shared);
        /* what it does not take: back to the Canvas2D painter */
        const poly = (m: number, f: (a: number) => number, turns?: number, wind?: (a: number) => number): number[] => {
            const o: number[] = [];
            for (let i = 0; i <= m; i++) { const a = i * 2 * Math.PI * (turns || 1) / m, r = f(a), w = wind ? wind(a) : a; o.push(Math.cos(w) * r, Math.sin(w) * r); }
            return o;
        };
        const take = (p: number[]): number => R._lmBorderPolyStrips(p, 0, p.length, 50, segs, out);
        const nanPoly = poly(32, () => 1000); nanPoly[7] = NaN;
        check('O8: 65 segments, 2 segments, a point not finite, a path wound twice, a star not star-shaped round its centre: not taken',
            take(poly(65, () => 1000)) === 0 && take(poly(2, () => 1000)) === 0 && take(nanPoly) === 0 && take(poly(64, () => 1000, 2)) === 0 &&
            take(poly(48, (a) => 1000 + 300 * Math.sin(8 * a), 1, (a) => a + 0.12 * Math.sin(16 * a))) === 0 && take(poly(64, () => 1000)) === 64 && take(poly(5, () => 1000)) === 5,
            [take(poly(65, () => 1000)), take(poly(2, () => 1000)), take(nanPoly), take(poly(64, () => 1000, 2)), take(poly(48, (a) => 1000 + 300 * Math.sin(8 * a), 1, (a) => a + 0.12 * Math.sin(16 * a)))].join(','));
        /* the stand-in route: one strip batch, its segments and count in the uniforms */
        const U = { u_border: new Float32Array(4), u_shadow: new Float32Array(4), u_segs: new Float32Array(256) };
        const batch = { kind: 'bstrip', n: 0, data: new Float32Array(640), shadowU: { uniforms: U, update() { } } };
        let kinds = '', closes = 0;
        const sctx = {
            R: Object.assign(R, { _lmPixi: { fxProg: { bstrip: {} }, canvas: { width: 1830 } }, canvasWidth: 915 }),
            _p: pts, _b(k: string) { kinds += k; return batch; }, _room() { return batch.data; }, _close() { closes++; }, _lmArcPoints() { }
        };
        const drew = glow.call(sctx, { s: 0, e: pts.length, closed: true }, 12.5, [0, 1, 0, 1], 0.8, 15);
        const sigma = 15 * 0.5 / (0.4 * 2), sSegs = (sctx as unknown as { _borderSegs: Float64Array })._borderSegs, sPoly = (sctx as unknown as { _borderPoly: Float64Array })._borderPoly;
        let same = !!sSegs && !!sPoly;
        for (let i = 0; same && i < 256; i++) if (U.u_segs[i] !== Math.fround(sSegs[i])) same = false;
        for (let i = 0; same && i < 640; i++) if (batch.data[i] !== Math.fround(sPoly[i])) same = false;
        check('O8: the stand-in draws one strip batch: 64 instances, the 64 segments in u_segs, half width, sigma, count and colour in its uniforms',
            drew && kinds === 'bstrip' && batch.n === 64 && same && U.u_border[3] === 64 && U.u_border[0] === 12.5 && Math.abs(U.u_border[1] - sigma) < 1e-4 &&
            U.u_shadow[1] === 1 && Math.abs(U.u_shadow[3] - 0.8) < 1e-6,
            kinds + ' n ' + batch.n + ' same ' + same + ' border ' + Array.from(U.u_border).join(','));
        (sctx.R._lmPixi as { fxProg: Record<string, unknown> }).fxProg = { bglow: {} };
        kinds = '';
        check('O8: without the strip program nothing is drawn (the caller falls back)', glow.call(sctx, { s: 0, e: pts.length, closed: true }, 12.5, [0, 1, 0, 1], 0.8, 15) === false && kinds === '');
        check('O8: the strip shader and its mesh take the 64 segments the strips allow',
            /uniform vec4 u_segs\[64\]/.test(stripGlsl) && /u_segs:\s*\{[^}]*size:\s*64/.test(meshFn) && /a_range/.test(meshFn) && /bstrip:\s*10\b/.test(src));
        /* the gate before drawMapBorders: deformed Expanding Land through the stand-in when the strip program exists */
        const standIn = { _dash: [], lineCap: 'butt', shadowOffsetX: 0, shadowOffsetY: 0 };
        Object.assign(R, { _lmPixi: { fxOk: true, fxProg: { bglow: {}, bstrip: {} }, ink: 0 }, _lmPixiActive: () => true, _lmPixiRgba: () => [1, 0, 0, 1], _lmPixiIdentityCtx: () => standIn });
        const gateOn = R._lmPixiBorderCtx(-7271, -6771, 6871, 7371, '#ff0000', 20);
        (R._lmPixi as { fxProg: Record<string, unknown> }).fxProg = { bglow: {} };
        const gateOff = R._lmPixiBorderCtx(-7271, -6771, 6871, 7371, '#ff0000', 20);
        (g.defaultSettings as Record<string, unknown>).borderGlowSize = 50;
        (R._lmPixi as { fxProg: Record<string, unknown> }).fxProg = { bglow: {}, bstrip: {} };
        const gateWide = R._lmPixiBorderCtx(-7271, -6771, 6871, 7371, '#ff0000', 20);
        (g.defaultSettings as Record<string, unknown>).borderGlowSize = 15;
        check('O8: the deformed border glow is admitted to the map layer with the strip program; not without it, not over blur 40',
            gateOn === standIn && gateOff === null && gateWide === null);
        /* a stand-in that cannot take the path: the map layer's raster (_lmPxRasterIn), not #canvas */
        const main = { ...rec, beginPath() { }, moveTo() { }, lineTo() { } }, raster = { ...main, closePath() { } };
        let mainStrokes = 0, rasterStrokes = 0, rasterLayer = -1;
        main.stroke = () => { mainStrokes++; };
        raster.stroke = () => { rasterStrokes++; };
        const refuse = { ...rec, _lmBorderShadow: () => false, stroke() { } };
        Object.assign(R, { ctx: main, _lmPxRasterIn: (k: number, paint: (c: unknown) => void) => { rasterLayer = k; paint(raster); return true; } });
        R.drawMapBorders(refuse, true, -7271, -6771, 6871, 7371, '#ff0000', 20);
        check('O8: a glow the stand-in refuses is painted in the map layer\'s raster, not on #canvas', rasterLayer === 1 && rasterStrokes === 1 && mainStrokes === 0,
            'layer ' + rasterLayer + ', raster ' + rasterStrokes + ', #canvas ' + mainStrokes);
    }
}

console.log(failed ? failed + ' check(s) failed' : 'all map border checks passed');
process.exit(failed ? 1 : 0);
