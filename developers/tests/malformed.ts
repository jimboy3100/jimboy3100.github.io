/* Malformed world updates on agar.io / Expanding Land / private servers (the normal parser):
 * the real handleMessage, handleSubmessage, decompressMessage, updateCells,
 * _lmCellIdentityScan and flushCellsData of ogario/ogario.v4.js run in a vm with the site's own
 * packet reader (core/world/byte-reader.js; a version from before it: utils/buffer.js from the Git history) and are fed
 *   - golden packets: the 979 world updates of the real recording extras/jim.lm (private server,
 *     protocol 6 records) and agar.io / Expanding Land packets written to the layouts below,
 *     plain (opcode 16) and LZ4 compressed (opcode 255); the world they build must stay exactly
 *     the one of the parser before this check (GOLDEN digests),
 *   - every truncation of them, malformed counts, flags and string terminators, a bounded fuzz.
 * A packet cut short or malformed anywhere changes nothing (all or nothing: no eat, record or
 * removal of it, no freeze-detector stamp). It never throws out of handleMessage.
 *
 * Opcode 16 layout (agar.io, Expanding Land packet.c pkt_update_nodes_full, MultiOgar):
 *   u16 eatCount, eatCount x {u32 eater, u32 victim}
 *   records until u32 id 0: u32 id, i32 x, i32 y, u16 size, u8 flags,
 *     agar.io / EL: [u8 ext if flags&0x80], [rgb if flags&2], [skin\0 if 4], [name\0 if 8], [u32 account if ext&4]
 *     protocol 6-10 (private, imsolo, agar2): [rgb if 2], [skin\0 if 4], [name\0 if 8], [u16 owner if 0x40], [u16 type, party\0 if 0x80]
 *   u16 removeCount, removeCount x u32 id
 * Opcode 255: u8 255, u32 LE decompressed size, LZ4 block of the inner packet (16 or 64).
 * Opcode 49 (Expanding Land pkt_leaderboard_ffa, MultiOgar): u32 count, count x {u32 isMe, name\0}.
 *
 * node developers/tests/malformed.js [ogario.v4.js] [--old old-ogario.v4.js] (--old: also time
 * the valid packets with that version) */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import crypto = require('crypto');
import childProcess = require('child_process');
import sourcePaths = require('./lib/source-paths');
import sourceAst = require('./lib/source-ast');
import testHelpers = require('./lib/test-helpers');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { codeBlock } = testHelpers;

const _root = path.join(__dirname, '..', '..');
void _root;
const args = process.argv.slice(2);
const oldAt = args.indexOf('--old');
const oldFile = oldAt >= 0 ? args.splice(oldAt, 2)[1] : null;
const srcFile = args[0] || _lmResolvePath('ogario/' + ('ogario.v4.js'));
/* the packet reader of the versions before core/world/byte-reader.js (window.buffer.Buffer): LMexpress/utils/buffer.js,
 * retired from the site on 2026-12-08 (developers/audit/manifest.json); read from the Git history, and only when such
 * a version is tested (an argument or --old) */
const BUFFER_JS_AT = '8257f1b306f75ad6855d50a096881b18ac9d4e25:LMexpress/utils/buffer.js';
let bufferJs: string | null = null;
const bufferSrc = (): string => bufferJs ??= childProcess.execFileSync('git', ['-C', _root, 'show', BUFFER_JS_AT], { encoding: 'utf8', maxBuffer: 1 << 24 }).replace(/\r\n/g, '\n');
const byteReaderSrc = sourcePaths.readByteReader();
let fail = 0;
const check = (n: string, c: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface ParserParts {
    dm: string | null;
    hm: string | null;
    sub: string | null;
    uc: string | null;
    fl: string | null;
    isEl: string | null;
    helpers: string | null;
    sp?: string | null;
    wi?: string | null;
    gx?: string | null;
    sg?: string | null;
    sgu?: string | null;
    el?: string | null;
    rd?: string | null;
    or?: string | null;
    helperFns?: string[];
}

function parts(src: string): ParserParts {
    src = src.replace(/\r\n/g, '\n');
    /* the methods and helpers by symbol name (lib/source-ast.ts) */
    const code = sourceAst.symbols(src, 'ogario.v4.js');
    const block = (from: string): string | null => codeBlock(src, from);
    const p: ParserParts = {
        dm: code.members('decompressMessage', 'handleMapEvent'),
        hm: code.members('LM/handleMessage', 'countPps'),
        sub: code.members('handleSubmessage', 'handleLeaderboard'),
        uc: code.members('_lmCellIdentityScan', 'sortCells'),
        fl: code.members('flushCellsData', '_lmSpecSetMode'),
        isEl: block('function _isExpandingLandClient('),
        /* the cell-index helpers and the pellet pool (cell-index.js, cell-pool.js), up to the cell class */
        helpers: code.members('quickSwapDelete', 'ogarbasicassembly'),
    };
    p.helperFns = code.functions('quickSwapDelete', 'ogarbasicassembly');
    for (const [k, v] of Object.entries(p)) if (!v) { console.log('FAIL ' + k + ' not found in ' + srcFile); process.exit(1); }
    /* the spawn (opcode 32) ends every spectate mode through this method (versions before it: none) */
    p.sp = block('        _lmSpawnEndsSpectate() {');
    /* a cut-short opcode 16 is counted and named in the console (versions before it: silent) */
    p.wi = block('        _lmWuIncomplete(server) {');
    /* Garix own-adoption, _lmWuFault wrapper and apply (#134 LM-B08/09/11/12) */
    try { p.gx = code.members('_lmGarixOwnAdopt', '_lmWuIncomplete'); } catch (e) { p.gx = null; }
    /* the Sigmally board (decoded opcode 49), world-cell-updates.js */
    p.sg = block('        _handleSigmallyLeaderboard(data) {');
    /* the Sigmally cell update and its apply (#119 F1; versions before it: none) */
    try { p.sgu = code.members('_handleSigmallyCellUpdate', '_handleSigmallyLeaderboard'); } catch (e) { p.sgu = null; }
    /* the EL decay stats decoder of opcode 203 (packet-dispatcher.js; versions before it: inline) */
    p.el = block('        _lmReadElDecay(data, s, di) {');
    /* the world update reader _lmWorldWalk wraps (protocols/world-reader.js, #80 C3; versions before it: none) */
    p.rd = block('function lmWalkWorldLayout(view, offset, onRec, lay) {');
    /* the byte readers of the shared opcodes (protocols/opcode-readers.js, ARCH-A13; versions before it: none) */
    p.or = block('var lmOpcodeReaders = {');
    return p;
}

interface MalformedCell {
    id: number;
    targetX: number;
    targetY: number;
    targetSize: number;
    x: number;
    y: number;
    color: unknown;
    skin: string | null;
    targetNick: string;
    isFood?: boolean;
    isVirus?: boolean;
    isEjected?: boolean;
    removed?: boolean;
    accID?: number;
    isPlayerCell: boolean;
    imsoloOwnerID?: number;
    isFriend?: boolean;
    removeCell?: () => void;
}

interface DecayInfo {
    active?: boolean;
    decayMaxSecs?: number;
    inDangerZone?: boolean;
    dangerPhaseSecs?: number;
    decayIntervalSecs?: number;
}

interface MalformedGlobal extends Record<string, unknown> {
    warns: string[];
    errors: string[];
    lmCounters?: { inc: (k: string) => void };
    mainPlayerDeadMbActive?: boolean;
    __h?: MalformedClient | null;
    LM?: MalformedClient;
    legendmod?: MalformedClient;
}

interface MalformedClient extends Record<string, unknown> {
    g: MalformedGlobal;
    pps: number;
    cells: MalformedCell[];
    food: MalformedCell[];
    viruses: MalformedCell[];
    removedCells: MalformedCell[];
    playerCells: MalformedCell[];
    playerCellIDs: number[];
    indexedCells: Record<number, MalformedCell>;
    cellcolors: Record<string, unknown>;
    playerCellsMulti: unknown[];
    leaderboard: Array<{ id?: number | string; nick: string }>;
    playerPosition: number;
    lbShown: number;
    _lmCellIdentity?: Map<number, unknown> | undefined;
    _lmWuBadN?: number;
    _lmWuBadAt?: number;
    _lmLastWorldUpdate?: number;
    decayInfo: DecayInfo;
    elPlayerCount?: number;
    elBotCount?: number;
    serverHz?: number;
    imsoloGhostCells: Array<{ x: number; y: number }>;
    imsoloPlayersByID: Map<number, { name: string }>;
    garixTabID1?: number;
    garixTabID2?: number;
    garixUpdateCells?: (dv: DataView, offset: number) => boolean;
    handleMessage: (dv: DataView) => void;
    _handleSigmallyLeaderboard: (dv: DataView) => void;
    _handleSigmallyCellUpdate?: (dv: DataView) => boolean;
}

/* one game client of the given source, with stubs for everything around the parser */
function client(src: string): MalformedClient {
    const p = parts(src);
    const noop = function () { };
    const gObj = {
        console: { log: noop, info: noop, warn: (...a: unknown[]) => gObj.warns.push(a.join(' ')), error: (...a: unknown[]) => gObj.errors.push(a.join(' ')) },
        warns: [] as string[], errors: [] as string[],
        Math, Date, JSON, Object, Array, Map, Set, Number, String, Boolean, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Float64Array,
        DataView, ArrayBuffer, TextDecoder, RangeError, TypeError, Error, isFinite, isNaN, escape, unescape, decodeURIComponent, encodeURIComponent,
        parseInt, parseFloat, Infinity, NaN, undefined, performance, setTimeout: () => 0, clearTimeout: noop, Symbol, Reflect, Proxy, Promise,
        WebAssembly: (globalThis as { WebAssembly?: unknown }).WebAssembly,
        atob: (s: string) => Buffer.from(s, 'base64').toString('latin1'),
        LMEvents: { _has: () => false, emit: noop, on: noop, off: noop },
        defaultmapsettings: {},
        $: (): unknown => new Proxy({}, { get: (_t, k) => k === 'val' ? () => '' : () => gObj['$']() }),
        application: new Proxy({ teamPlayers: [], customSkinsMap: {}, deaths: 0 }, { get: (t: Record<string, unknown>, k: string) => k in t ? t[k] : noop }),
        drawRender: new Proxy({}, { get: () => noop }),
        core: new Proxy({}, { get: () => noop }),
        userBots: { startedBots: false },
        profiles: [],
        spects: [],
        ogarbasicassembly: function (this: MalformedCell & { removeCell: () => void }, id: number, x: number, y: number, size: number, color: unknown, isFood: boolean, isVirus: boolean) {
            Object.assign(this, { id, x, y, size, color, isFood, isVirus, targetX: x, targetY: y, targetSize: size, isPlayerCell: false, targetNick: '', skin: null });
            this.removeCell = function () {
                this.removed = true;
                const LL = gObj.LM!;
                for (const k of ['cells', 'food', 'viruses', 'playerCells'] as const) { const i = LL[k].indexOf(this); if (i !== -1) LL[k].splice(i, 1); }
                delete LL.indexedCells[this.id];
            };
        },
        __h: null as MalformedClient | null
    } as unknown as vm.Context & MalformedGlobal;
    gObj['window'] = gObj; gObj['self'] = gObj; gObj['global'] = gObj;
    vm.createContext(gObj);
    /* the coordinate owner (spect/coords.js, loaded before any socket opens): the one border rule (#266 FX-MB-19) */
    testHelpers.loadCoordSpaces(gObj);
    /* the packet reader the source wraps its bytes in: LmByteReader, or window.buffer.Buffer before it */
    vm.runInContext(/window\.buffer\.Buffer\b/.test(src) ? bufferSrc() : byteReaderSrc, gObj);
    vm.runInContext(p.helpers! + '\n' + p.helperFns!.map(f => 'this.' + f + ' = ' + f + ';').join(' ') + '\n' + p.isEl! + '\nthis._isExpandingLandClient = _isExpandingLandClient;', gObj);
    gObj['__env'] = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in gObj), get: (t: Record<string, unknown>, k: string) => k in t ? t[k] : noop });
    if (p.rd) vm.runInContext(p.rd, gObj);
    if (p.or) vm.runInContext(p.or + ';', gObj);
    vm.runInContext('with (__env) { __h = ({' + [p.dm!, p.hm!, p.sub!, p.uc!, p.fl!].concat(p.sp ? [p.sp] : [], p.wi ? [p.wi] : [], p.gx ? [p.gx] : [], p.sg ? [p.sg] : [], p.sgu ? [p.sgu] : [], p.el ? [p.el] : []).join(',\n') + '}); }', gObj);
    const L = gObj.__h!;
    L.pps = 0;
    Object.assign(L, {
        countPps(this: MalformedClient) { this.pps++; }, megaFFAscore: noop, vanillaskins: noop, setMapOffset: noop, flushSpecsData: noop, _lmOnServerBorder: noop,
        handleLeaderboard(this: MalformedClient) { this.lbShown = (this.lbShown || 0) + 1; }, translateX: (v: number) => v, translateY: (v: number) => v,
        rgb2Hex: (r: number, gg: number, b: number) => '#' + [r, gg, b].map(v => (v | 0).toString(16).padStart(2, '0')).join(''), _lmKeepMainSuppressed: () => true,
        isInView: () => true, calculatebgpi: () => 4
    });
    gObj.legendmod = gObj.LM = L;
    L.g = gObj;
    return L;
}
function reset(L: MalformedClient, kind: string): MalformedClient {
    Object.assign(L, {
        serverType: kind, isLegendWorld: kind === 'expandingland', connectionIntegrity: kind === 'agario', integrity: kind === 'agario',
        gameMode: ':ffa', playerNick: 'Me', leaderboard: [], fbOnline: [], friends: 0, playerPosition: 0, lbShown: 0,
        cells: [], food: [], viruses: [], removedCells: [], playerCells: [], playerCellIDs: [], indexedCells: {}, cellcolors: {}, playerCellsMulti: [],
        vector: [[0, 0]], vnr: 0, play: false, time: 0, mapEvent: {}, decayInfo: {}, ghostCells: [], pps: 0,
        _lmCellIdentity: undefined, _spawnTransitGate: false, _playerCellIDSet: undefined
    });
    L.g.mainPlayerDeadMbActive = false;
    L.g.errors.length = 0;
    return L;
}
/* the world as the renderer sees it (never the test's own stub fields) */
function state(L: MalformedClient): string {
    const cells = Object.keys(L.indexedCells).map(Number).sort((a, b) => a - b).map(id => {
        const c = L.indexedCells[id];
        return [id, c.targetX, c.targetY, c.targetSize, c.x, c.y, c.color, c.skin, c.targetNick, !!c.isFood, !!c.isVirus, !!c.isEjected, !!c.removed, c.accID, !!c.isPlayerCell, c.imsoloOwnerID, !!c.isFriend];
    });
    const idm = L._lmCellIdentity ? [...L._lmCellIdentity.entries()].sort((a, b) => a[0] - b[0]) : null;
    return JSON.stringify({
        cells, n: [L.cells.length, L.food.length, L.viruses.length, L.playerCells.length], pc: L.playerCellIDs.slice(), idm,
        lb: L.leaderboard, lbShown: L.lbShown, play: L['play'], pps: L.pps
    });
}
const digest = (s: string): string => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

/* ---- packets ---- */
interface PacketWriter {
    b: number[];
    u8: (v: number) => PacketWriter;
    u16: (v: number) => PacketWriter;
    u32: (v: number) => PacketWriter;
    str: (s: string) => PacketWriter;
}
function writer(): PacketWriter {
    const b: number[] = [];
    const w: PacketWriter = {
        b, u8: (v) => (b.push(v & 255), w), u16: (v) => (w.u8(v), w.u8(v >>> 8)), u32: (v) => { for (let i = 0; i < 4; i++) w.u8(v >>> (8 * i)); return w; },
        str: (s) => { for (const ch of Buffer.from(s, 'utf8')) w.u8(ch); return w.u8(0); }
    };
    return w;
}
const view = (bytes: number[]): DataView => new DataView(new Uint8Array(bytes).buffer);

interface RecSpec {
    id: number;
    x?: number;
    y?: number;
    size?: number;
    color?: number[];
    skin?: string;
    name?: string;
    virus?: boolean;
    ejected?: boolean;
    food?: boolean;
    friend?: boolean;
    acc?: number;
    ext0?: boolean;
    owner?: number;
    type?: number;
    party?: string;
}

interface Marks {
    eats?: number;
    recs?: number[];
    term?: number;
    end?: number;
}

/* opcode 16, agar.io / Expanding Land records (legacy: protocol 6-10 records); `marks` gets the
 * byte offset where each section and record ends */
function world(eats: number[][], recs: RecSpec[], removes: number[], legacy?: boolean, marks?: Marks): number[] {
    const w = writer();
    w.u8(16).u16(eats.length);
    eats.forEach(e => { w.u32(e[0]); w.u32(e[1]); });
    if (marks) marks.eats = w.b.length;
    if (marks) marks.recs = [];
    recs.forEach(r => {
        let flags = (r.virus ? 1 : 0) | (r.color ? 2 : 0) | (r.skin != null ? 4 : 0) | (r.name != null ? 8 : 0) | (r.ejected ? 32 : 0);
        const ext = (r.food ? 1 : 0) | (r.friend ? 2 : 0) | (r.acc != null ? 4 : 0);
        if (legacy) flags |= (r.owner ? 0x40 : 0) | (r.type != null ? 0x80 : 0);
        else if (ext || r.ext0) flags |= 0x80;
        w.u32(r.id).u32(r.x || 0).u32(r.y || 0).u16(r.size || 100).u8(flags);
        if (!legacy && (flags & 0x80)) w.u8(ext);
        if (r.color) r.color.forEach(w.u8);
        if (r.skin != null) w.str(r.skin);
        if (r.name != null) w.str(r.name);
        if (legacy && r.owner) w.u16(r.owner);
        if (legacy && r.type != null) { w.u16(r.type); w.str(r.party || ''); }
        if (!legacy && r.acc != null) w.u32(r.acc);
        if (marks && marks.recs) marks.recs.push(w.b.length);
    });
    w.u32(0);
    if (marks) marks.term = w.b.length;
    w.u16(removes.length); removes.forEach(w.u32);
    if (marks) marks.end = w.b.length;
    return w.b;
}
function board49(rows: [number, string][]): number[] {
    const w = writer();
    w.u8(49).u32(rows.length);
    rows.forEach(r => { w.u32(r[0]); w.str(r[1]); });
    return w.b;
}
/* LZ4 block (greedy, 4-byte hash, the end rules of the format: last 5 bytes literals, no match
 * starting in the last 12) */
function lz4(src: number[]): number[] {
    const out: number[] = [], n = src.length, table = new Map<number, number>();
    let anchor = 0, i = 0;
    const len = (v: number) => { for (; v >= 255; v -= 255) out.push(255); out.push(v); };
    const seq = (litEnd: number, off: number, mlen: number) => {
        const lit = litEnd - anchor;
        out.push((Math.min(lit, 15) << 4) | (mlen ? Math.min(mlen - 4, 15) : 0));
        if (lit >= 15) len(lit - 15);
        for (let k = anchor; k < litEnd; k++) out.push(src[k]);
        if (!mlen) return;
        out.push(off & 255, off >>> 8);
        if (mlen - 4 >= 15) len(mlen - 4 - 15);
    };
    while (i + 12 <= n) {
        const key = src[i] | (src[i + 1] << 8) | (src[i + 2] << 16) | (src[i + 3] << 24);
        const cand = table.get(key);
        table.set(key, i);
        if (cand !== undefined && i - cand <= 65535 && i - cand > 0) {
            let m = 4;
            while (i + m < n - 5 && src[cand + m] === src[i + m]) m++;
            seq(i, i - cand, m);
            i += m; anchor = i;
        } else i++;
    }
    seq(n, 0, 0);
    return out;
}
function compressed(inner: number[]): number[] {
    const w = writer();
    w.u8(255).u32(inner.length);
    lz4(inner).forEach(w.u8);
    return w.b;
}

/* jim.lm: the packets of a real recording, read by the replay library */
function jimPackets(): number[][] {
    interface JimCtx extends Record<string, unknown> {
        window: JimCtx;
        LMReplayStudio?: { lib: { parseLmText: (s: string) => { packets: DataView[] } } };
    }
    const ctxObj = {
        console: { log() { }, info() { }, warn() { } }, Date, Math, JSON, ArrayBuffer, Uint8Array, Uint32Array, DataView, Error, isFinite,
        Number, String, Array, Object, Promise, URL, TextDecoder, AbortController, setTimeout, parseInt
    } as unknown as vm.Context & JimCtx;
    ctxObj.window = ctxObj;
    vm.createContext(ctxObj);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), ctxObj); /* window.lmUtil, as on every page */
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/' + ('replaystudio.js'))), ctxObj);
    return ctxObj.LMReplayStudio!.lib.parseLmText(_lmReadSource(_lmResolvePath('extras/' + ('jim.lm')))).packets
        .map(d => Array.from(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)));
}

/* agar.io: players with account ids and friends, food, a virus, ejected mass, eats and removes */
const AG: number[][] = [
    world([], [
        { id: 11, x: 100, y: 200, size: 120, color: [200, 50, 50], skin: '%skin_a', name: 'Alpha', acc: 7001 },
        { id: 12, x: -300, y: 50, size: 90, color: [50, 200, 50], name: 'Bravo ★', acc: 7002, friend: true },
        { id: 13, x: 10, y: 10, size: 100, color: [20, 200, 20], virus: true, ext0: true },
        { id: 900, x: 5, y: 6, size: 12, color: [10, 20, 30], food: true },
        { id: 901, x: 7, y: 8, size: 12, color: [10, 20, 31], food: true },
        { id: 14, x: 40, y: 40, size: 38, color: [1, 2, 3], ejected: true }
    ], []),
    world([[11, 900]], [{ id: 11, x: 104, y: 204, size: 121 }, { id: 12, x: -296, y: 52, size: 91, acc: 7002 }], [900]),
    world([[12, 14]], [{ id: 15, x: 500, y: 500, size: 60, color: [9, 9, 9], skin: '', name: 'Charlie' }, { id: 11, x: 110, y: 210, size: 122 }], [14, 901, 4242])
];
/* Expanding Land: add records with skin and name, plain updates, food (ext 1), identity memory */
const EL: number[][] = [
    world([], [
        { id: 101, x: 1000, y: 1000, size: 120, color: [200, 50, 50], skin: 'https://jimboy3000.github.io/vanillaskins/a.png', name: 'Bot ★ A' },
        { id: 102, x: 1200, y: 900, size: 90, color: [50, 200, 50], skin: '', name: 'Bot B' },
        { id: 950, x: 3, y: 4, size: 12, color: [10, 20, 30], food: true },
        { id: 951, x: 5, y: 4, size: 12, color: [10, 20, 30], food: true }
    ], []),
    world([[101, 950]], [{ id: 101, x: 1004, y: 1001, size: 121 }, { id: 102, x: 1201, y: 902, size: 91, skin: '', name: 'Bot B2' }], [950]),
    world([], [{ id: 103, x: 800, y: 800, size: 70, color: [1, 2, 3], skin: '', name: '' }, { id: 101, x: 1010, y: 1003, size: 122 }], [951])
];
/* protocol 6-10 records (imsolo / agar2 / private): owner id and cell type + party code */
const LEG: number[][] = [
    world([], [
        { id: 21, x: 10, y: 20, size: 120, color: [200, 0, 0], name: 'Owner', owner: 5 },
        { id: 22, x: 30, y: 40, size: 12, color: [0, 0, 200], type: 1, party: '' },
        { id: 23, x: 50, y: 60, size: 80, color: [0, 200, 0], name: 'P', type: 0, party: 'ABCD' }
    ], [], true),
    world([[21, 22]], [{ id: 21, x: 12, y: 22, size: 121, owner: 5 }, { id: 24, x: 1, y: 1, size: 50, color: [3, 3, 3], name: '', owner: 5, type: 0, party: 'X' }], [22], true)
];
const SETS: [string, number[][]][] = [['agario', AG], ['expandingland', EL], ['private', LEG]];

const L = client(_lmReadSource(srcFile));
const feed = (bytes: number[]) => L.handleMessage(view(bytes));
const run = (kind: string, pkts: number[][]) => { reset(L, kind); const out: string[] = []; for (const p of pkts) { feed(p); out.push(state(L)); } return out; };

/* 115 P07: an accepted world update (agar.io, legacy) reports the role timing's net.commit right before
 * the merge timing's worldCommitted hook (EVT-LIFEHOOKS D: this connection, its own cells, the pop flag);
 * a refused one reports neither */
{
    const seq: string[] = [];
    L.g['clientProfiler'] = { netOn: true, net: { commit: (c: unknown) => { seq.push(c === L ? 'net' : 'net?'); } } };
    L.g['_lmHooks'] = { has: (n: string) => n === 'worldCommitted', emit: (n: string, d: { conn: unknown; cells: unknown; pop: unknown }) => { seq.push(n === 'worldCommitted' && d.conn === L && d.cells === L.playerCells && d.pop === false ? 'mt' : 'mt?'); } };
    const out: string[] = [];
    reset(L, 'agario'); feed(AG[0]); out.push(seq.splice(0).join('.'));
    const remCut = world([], [], [11, 12], false); remCut[remCut.length - 10] = 9;
    feed(remCut); out.push(seq.splice(0).join('.'));
    reset(L, 'private'); feed(LEG[0]); out.push(seq.splice(0).join('.'));
    delete L.g['clientProfiler']; delete L.g['_lmHooks'];
    check('115 P07: an accepted world update reports net.commit before worldCommitted (agar.io, legacy); a refused one nothing (' + out.join('|') + ')', out.join('|') === 'net.mt||net.mt');
    /* #309 B-DIAG-05: throwing net.commit never aborts worldCommitted or world acceptance */
    L.g['clientProfiler'] = { netOn: true, net: { commit: () => { throw new Error('diag commit boom'); } } };
    L.g['_lmHooks'] = { has: (n: string) => n === 'worldCommitted', emit: (n: string, d: { conn: unknown; cells: unknown; pop: unknown }) => { seq.push(n === 'worldCommitted' && d.conn === L ? 'mt' : 'mt?'); } };
    const throwOut: string[] = [];
    reset(L, 'agario'); feed(AG[0]); throwOut.push(seq.splice(0).join('.'));
    reset(L, 'private'); feed(LEG[0]); throwOut.push(seq.splice(0).join('.'));
    delete L.g['clientProfiler']; delete L.g['_lmHooks'];
    check('#309 B-DIAG-05: throwing net.commit still completes worldCommitted (agar.io, legacy) (' + throwOut.join('|') + ')', throwOut.join('|') === 'mt|mt');
    /* #309 B-DIAG-06: throwing optional lmProtocolAudit never aborts main packet dispatch */
    L.g['_lmProtocolAuditEnabled'] = true;
    L.g['lmProtocolAudit'] = { add: () => { throw new Error('diag audit raw/sub'); } };
    L.g['_lmHooks'] = { has: (n: string) => n === 'worldCommitted', emit: (n: string, d: { conn: unknown }) => { seq.push(n === 'worldCommitted' && d.conn === L ? 'au' : 'au?'); } };
    reset(L, 'agario'); feed(AG[0]);
    const auditDispatched = seq.splice(0).join('.');
    delete L.g['_lmProtocolAuditEnabled']; delete L.g['lmProtocolAudit']; delete L.g['_lmHooks'];
    check('#309 B-DIAG-06: throwing lmProtocolAudit still dispatches packet and completes worldCommitted (' + auditDispatched + ')', auditDispatched === 'au');
}

/* ---- 1. golden packets: the same world as the parser before these checks ---- */
const JIM = jimPackets();
/* expandingland: the kept identities also hold the server's unscaled colour (srv) since then;
 * without it the world is the one before (b9657b526225ee96).
 * jim: since CC-1 (nick colours per live player) the private server's bots of one nick
 * (www.jimboy3100.github.io, one server colour each) keep their own server colours instead of the
 * first one's (cef000da50f4a2d2: 27 cells of other players drawn #06e5dc). Here the look registry
 * (mb-food-dedup.js) is the harness's noop, so no nick colour is given at all.
 * Updated to b70c2cdcb1bf1d5e after _lmOwnForgetId removed leaked un-indexed own ID 7934 from playerCellIDs at pkt 524.
 * Updated to 6ac6a2171527d6cb after #134 LM-B16: _lmOwnForgetId marks removePlayerCell when forgetting the last un-indexed own ID while play=true and playerCells=[], finalizing death at pkts 524 and 830. */
const GOLDEN: Record<string, string> = {
    jim: '6ac6a2171527d6cb', agario: '4bc3eda8a9df831f', expandingland: 'aac74d720d4b719e', private: '90ca56fe22df407e', board: 'e3c0a026c75535fc'
};
const goldens: Record<string, string> = {};
{
    const jim = run('private', JIM);
    goldens['jim'] = digest(jim.join('\n'));
    check('jim.lm (' + JIM.length + ' real packets, ' + JIM.filter(p => p[0] === 16).length + ' world updates) builds the golden world (' + goldens['jim'] + ')', goldens['jim'] === GOLDEN['jim']);
    check('jim.lm: nothing logged as an error', L.g.errors.length === 0 && L.cells.length > 0);
    for (const [kind, pkts] of SETS) {
        const plain = run(kind, pkts);
        goldens[kind] = digest(plain.join('\n'));
        check(kind + ': golden packets build the golden world (' + goldens[kind] + ')', goldens[kind] === GOLDEN[kind]);
        const packed = run(kind, pkts.map(compressed));
        check(kind + ': the same packets LZ4 compressed (opcode 255) build the same world', packed.join('\n') === plain.join('\n'));
        check(kind + ': nothing logged as an error', L.g.errors.length === 0);
    }
    const jimPacked = run('private', JIM.map(p => p[0] === 16 ? compressed(p) : p));
    check('jim.lm compressed: the same world', digest(jimPacked.join('\n')) === goldens['jim']);
    reset(L, 'expandingland');
    feed(board49([[0, 'Bot ★ A'], [1, 'Me'], [0, 'Bot B']]));
    goldens['board'] = digest(state(L));
    check('opcode 49 board (Expanding Land layout) is the golden one (' + goldens['board'] + ')', goldens['board'] === GOLDEN['board'] && L.leaderboard.length === 3 && L.lbShown === 1);
}

/* ---- 2. every truncation of every golden packet, plain and compressed ---- */
/* Expected after a cut at byte n: all or nothing (updateCells walks the packet whole first), so a
 * packet cut anywhere before the end of its remove list changes nothing: no eat, no record (also
 * none of the whole ones before the cut), no removal. */
function expectedCut(kind: string, pre: number[][], eats: number[][], recs: RecSpec[], rems: number[], legacy: boolean, marks: Marks, n: number): string {
    reset(L, kind);
    pre.forEach(feed);
    if (n < marks.end!) return state(L);
    feed(world(eats, recs, rems, legacy));
    return state(L);
}
let cutN = 0, cutThrew = 0;
const cutBad: string[] = [], cutPps: string[] = [], cutBadN: string[] = [];
type TruncSet = [string, boolean, number[][], number[][], RecSpec[], number[]];
const truncSets: TruncSet[] = [
    ['agario', false, [AG[0]], [[11, 900], [12, 901]], [{ id: 11, x: 104, y: 204, size: 121 }, { id: 12, x: -296, y: 52, size: 91, acc: 7002, color: [5, 6, 7], skin: '%s', name: 'Bravo ★' }, { id: 16, x: 1, y: 2, size: 33, color: [4, 4, 4], acc: 9, friend: true }], [900, 13]],
    ['expandingland', false, [EL[0]], [[101, 950], [102, 951]], [{ id: 101, x: 1004, y: 1001, size: 121 }, { id: 102, x: 1201, y: 902, size: 91, skin: '', name: 'Bot B2' }, { id: 104, x: 7, y: 7, size: 60, color: [9, 8, 7], skin: 'https://jimboy3000.github.io/vanillaskins/b.png', name: 'Neu' }], [950, 102]],
    ['private', true, [LEG[0]], [[21, 22], [23, 21]], [{ id: 21, x: 12, y: 22, size: 121, owner: 5 }, { id: 24, x: 1, y: 1, size: 50, color: [3, 3, 3], name: 'Q', owner: 5, type: 0, party: 'XY' }], [22, 23]]
];
for (const [kind, legacy, pre, eats, recs, rems] of truncSets) {
    const marks: Marks = {};
    const full = world(eats, recs, rems, legacy, marks);
    for (const packed of [false, true]) {
        for (let n = 1; n < full.length; n++) {
            const want = expectedCut(kind, pre, eats, recs, rems, legacy, marks, n);
            reset(L, kind);
            pre.forEach(feed);
            const pps0 = L.pps, bad0 = L._lmWuBadN || 0;
            const cut = full.slice(0, n);
            try { feed(packed ? compressed(cut) : cut); } catch { cutThrew++; }
            cutN++;
            const ppsAdded = L.pps - pps0;
            L.pps = pps0;
            /* a raw opcode 16 cut short is counted as an incomplete update; a compressed one gets the
             * handleMessage truncated-packet warning instead (not counted twice) */
            const badAdded = (L._lmWuBadN || 0) - bad0;
            if (badAdded !== (packed || n >= marks.end! ? 0 : 1)) cutBadN.push(kind + (packed ? ' 255' : ' 16') + ' @' + n + ' +' + badAdded);
            if (state(L) !== want) cutBad.push(kind + (packed ? ' 255' : ' 16') + ' cut at ' + n + '/' + full.length);
            /* raw opcode 16 counts every packet (PPS as before), a compressed one only when it was read */
            if (ppsAdded !== (packed ? 0 : 1)) cutPps.push(kind + (packed ? ' 255' : ' 16') + ' @' + n + ' pps+' + ppsAdded);
        }
    }
}
check('every truncation (' + cutN + ' cuts, plain and compressed): no throw out of handleMessage', cutThrew === 0);
check('every truncation: all or nothing, a packet cut anywhere changes nothing (no eat, record or removal of it)' + (cutBad.length ? ' (' + cutBad.length + ' wrong, e.g. ' + cutBad.slice(0, 4).join('; ') + ')' : ''), cutBad.length === 0);
check('every truncation: a plain opcode 16 cut short counts one incomplete update, a compressed one none' + (cutBadN.length ? ' (' + cutBadN.slice(0, 3).join('; ') + ')' : ''), cutBadN.length === 0);
{
    /* the console line: named at most every 5 s, never the packet bytes; a whole update says nothing */
    reset(L, 'agario');
    L._lmWuBadN = 0; L._lmWuBadAt = 0; L.g.warns.length = 0;
    const marks: Marks = {};
    const full = world([[11, 900]], [{ id: 11, x: 104, y: 204, size: 121 }], [900], false, marks);
    feed(full);
    const quiet = L.g.warns.length === 0 && L._lmWuBadN === 0;
    feed(full.slice(0, marks.end! - 1)); feed(full.slice(0, 3));
    const w = L.g.warns.filter(t => t.indexOf('Incomplete opcode 16 cell update') >= 0);
    check('cut-short opcode 16: counted (2), one rate-limited console line, a whole update counts nothing',
        quiet && L._lmWuBadN === 2 && w.length === 1 && L.g.warns.length === 1);
}
check('every truncation: packets/s as before (plain opcode 16 counted, compressed not)' + (cutPps.length ? ' (' + cutPps.slice(0, 3).join('; ') + ')' : ''), cutPps.length === 0);

/* ---- 3. malformed counts, flags and terminators ---- */
function same(kind: string, pre: number[][], bad: number[]): boolean {
    reset(L, kind);
    pre.forEach(feed);
    const before = state(L);
    let threw = false;
    try { feed(bad); } catch { threw = true; }
    const pps = L.pps; L.pps = 0;
    const after = state(L);
    L.pps = pps;
    return !threw && after === before.replace(/"pps":\d+/, '"pps":0');
}
{
    const eatHuge = world([[11, 12]], [], [], false); eatHuge[1] = 0xff; eatHuge[2] = 0xff;
    check('eat count 65535 with one eat in the packet: no eat applied, nothing changes', same('agario', [AG[0]], eatHuge));
    const eatOne = world([[11, 12]], [], [], false).slice(0, 3 + 4);
    check('eat list cut inside its first record: nothing changes', same('agario', [AG[0]], eatOne));
    /* remove count larger than the ids it carries */
    const rem = world([], [], [11, 12], false); rem[rem.length - 10] = 9;
    reset(L, 'agario'); feed(AG[0]); feed(rem);
    check('remove count 9 with 2 ids: no cell removed', !!L.indexedCells[11] && !!L.indexedCells[12] && L.g.errors.length === 0);
    const remPartial = world([[11, 900]], [{ id: 11, x: 999, y: 999, size: 150 }], [900, 12], false); remPartial[remPartial.length - 10] = 3;
    reset(L, 'agario'); feed(AG[0]); feed(remPartial);
    check('valid eats and records with a cut-short remove list: nothing applied (no eat, record or removal)',
        !!L.indexedCells[900] && !!L.indexedCells[11] && L.indexedCells[11].targetX === 100 && !!L.indexedCells[12]);
    /* a name without its terminator: the record is not applied */
    const noTerm = world([], [{ id: 31, x: 1, y: 1, size: 50, color: [1, 1, 1], name: 'Zed' }], [], false).slice(0, -(4 + 2 + 1));
    reset(L, 'agario'); feed(noTerm);
    check('name without terminator at the end: the record is not added', !L.indexedCells[31]);
    const skinNoTerm = world([], [{ id: 32, x: 1, y: 1, size: 50, skin: 'abc' }], [], false).slice(0, -(4 + 2 + 1));
    check('skin without terminator: the record is not added', same('agario', [], skinNoTerm) || (reset(L, 'agario'), feed(skinNoTerm), !L.indexedCells[32]));
    /* account id flag (ext 4) without its 4 bytes: the cell is not created half-read */
    const accCut = world([], [{ id: 33, x: 1, y: 1, size: 50, color: [1, 1, 1], name: 'Acc', acc: 0x01020304 }], [], false);
    const accShort = accCut.slice(0, accCut.length - 6 - 2);
    reset(L, 'agario'); feed(accShort);
    check('agar.io account id flag without its 4 bytes: the cell is not added', !L.indexedCells[33]);
    reset(L, 'agario'); feed(AG[0]);
    const accUpd = world([], [{ id: 11, x: 555, y: 555, size: 130, acc: 9999 }], [], false);
    feed(accUpd.slice(0, accUpd.length - 6 - 2));
    check('...and an existing cell is not moved by that record', L.indexedCells[11].targetX === 100 && L.indexedCells[11].accID === 7001);
    /* Expanding Land opcode 203 (stats + decay info, 35 bytes of it from LegendWorld): a decay
     * section without its last 4 bytes is taken without them (it threw half-written) */
    const st203 = (tail: boolean) => { const w = writer().u8(203).u16(3).u16(5).u8(25).u16(8); for (let k = 0; k < 31; k++) w.u8(k + 1); if (tail) w.u8(1).u16(40).u8(2); return w.b; };
    reset(L, 'expandingland'); feed(st203(false));
    const di203 = L.decayInfo;
    check('opcode 203 decay info without its last 4 bytes: no error, the rest taken', L.g.errors.length === 0 && di203.active === true && di203.decayMaxSecs! > 0 && di203.inDangerZone === undefined);
    reset(L, 'expandingland'); feed(st203(true));
    check('opcode 203 whole: the danger zone fields too', L.g.errors.length === 0 && L.decayInfo.inDangerZone === true && L.decayInfo.dangerPhaseSecs === 40 && L.decayInfo.decayIntervalSecs === 2);
    /* #59: 35-byte frame followed by 31-byte legacy frame or 32..34-byte truncated tail leaves no stale danger fields; shared-only preserves valid decayInfo */
    feed(st203(false));
    check('opcode 203 35->31 legacy frame clears stale danger fields while updating base decay',
        L.decayInfo.active === true && L.decayInfo.decayMaxSecs! > 0 && L.decayInfo.inDangerZone === undefined && L.decayInfo.dangerPhaseSecs === undefined && L.decayInfo.decayIntervalSecs === undefined);
    let tailClean = true;
    for (const extra of [1, 2, 3]) {
        feed(st203(true));
        const b35 = st203(true);
        const bCut = b35.slice(0, b35.length - (4 - extra));
        const beforeScore = L.decayInfo.decayMaxSecs;
        bCut[8] = 99;
        feed(bCut);
        if (L.decayInfo.inDangerZone !== undefined || L.decayInfo.dangerPhaseSecs !== undefined || L.decayInfo.decayIntervalSecs !== undefined || L.decayInfo.decayMaxSecs !== beforeScore) tailClean = false;
    }
    check('opcode 203 32..34-byte truncated tails reject half-tail and clear stale danger fields', tailClean);
    const sharedOnly = writer().u8(203).u16(9).u16(4).u8(30).u16(12).b;
    feed(sharedOnly);
    check('opcode 203 shared-only frame updates shared counts cleanly', L.elPlayerCount === 9 && L.elBotCount === 4 && L.serverHz === 30);
    /* Expanding Land opcode 200 (map event, 43 bytes): a NaN or not positive map size changes nothing
     * (a negative target size broke the minimap's zone ring every frame); a whole one is taken
     * (handleMapEvent, map-event.js, is not in this harness: its calls are counted) */
    const me200 = (cur: number, tgt: number): number[] => {
        const b = Buffer.alloc(43);
        b[0] = 200; b[1] = 4; b.writeDoubleLE(cur, 2); b.writeDoubleLE(tgt, 10); b.writeUInt32LE(150, 34); b[42] = 3;
        return [...b];
    };
    const me200Calls: number[][] = [];
    reset(L, 'expandingland');
    L['handleMapEvent'] = (...a: number[]) => { me200Calls.push(a); };
    feed(me200(20000, -14142)); feed(me200(NaN, 14142)); feed(me200(0, 14142)); feed(me200(20000, Infinity));
    const me200Bad = me200Calls.length;
    feed(me200(20000, 14142));
    delete L['handleMapEvent'];
    check('opcode 200 with a NaN, infinite or not positive map size changes nothing; a valid one is taken',
        me200Bad === 0 && L.g.errors.length === 0 && me200Calls.length === 1 && me200Calls[0][0] === 4 && me200Calls[0][2] === 14142 && me200Calls[0][7] === 3);
    /* Expanding Land opcode 102 that does not decode (this harness has no protobuf decoder: every one fails):
     * each is counted, the log is bounded (LM-R01): at most one every 5 s, with the first 64 bytes. Each one
     * logged the whole message in hex (a string three times its size, up to a 32 MiB decompressed packet) */
    {
        const LP = L as MalformedClient & { _lmBadPktN?: number; _lmProto102FailAt?: number };
        reset(L, 'expandingland');
        delete LP._lmProto102FailAt;
        const big102 = [102]; for (let k = 0; k < 4000; k++) big102.push((k * 37 + 11) & 255);
        const bad0 = LP._lmBadPktN || 0;
        feed(big102); feed(big102); feed(big102);
        const logged = L.g.errors.filter(e => e.indexOf('[LW 102 DECODE FAIL]') === 0);
        check('Expanding Land opcode 102 that does not decode: each counted, one bounded log every 5 s (' + logged.length + ' logs, ' + (logged[0] || '').length + ' chars)',
            (LP._lmBadPktN || 0) - bad0 >= 3 && logged.length === 1 && logged[0]!.length < 600 && logged[0]!.indexOf('len=4000') > 0);
        delete LP._lmProto102FailAt;
    }
    /* Expanding Land beacon (opcode 240 'L' 'W'): the join entrance runs once per connection (connect()
     * clears LM._elWorldEntrance); a repeated beacon on the same socket, or a Replay Studio seek handling
     * the recording's beacon again, started the finished entrance over (the world faded out and scaled
     * to nothing in the middle of the game) */
    {
        type Entrance = { active: boolean; startTime: number } | null;
        const LE = L as MalformedClient & { _elWorldEntrance?: Entrance; _lmReapplyServerBorder?: () => void };
        reset(L, 'expandingland');
        LE._lmReapplyServerBorder = () => { };
        LE._elWorldEntrance = null;
        feed([240, 0x4C, 0x57]);
        const first = LE._elWorldEntrance as Entrance;
        const armed = !!first && first.active === true;
        if (first) first.active = false; /* finished (render-frame-layers.js _lmFrameEntrance, after 3.5 s) */
        feed([240, 0x4C, 0x57]);
        const again = LE._elWorldEntrance as Entrance;
        LE._elWorldEntrance = null; /* a new connection */
        feed([240, 0x4C, 0x57]);
        const next = LE._elWorldEntrance as Entrance;
        delete LE._lmReapplyServerBorder; delete LE._elWorldEntrance;
        check('opcode 240 beacon: the join entrance once per connection, a repeated beacon does not start it again',
            armed && !!again && again.active === false && !!next && next.active === true && L.g.errors.length === 0);
    }
    /* protocol 6-10: owner id / party code cut short */
    const own = world([], [{ id: 41, x: 1, y: 1, size: 50, color: [1, 1, 1], name: '', owner: 5 }], [], true);
    reset(L, 'private'); feed(own.slice(0, own.length - 6 - 1));
    check('protocol 6-10 owner id cut short: the record is not added', !L.indexedCells[41]);
    const party = world([], [{ id: 42, x: 1, y: 1, size: 50, color: [1, 1, 1], name: 'N', type: 0, party: 'LONGCODE' }], [], true);
    reset(L, 'private'); feed(party.slice(0, party.length - 6 - 4));
    check('protocol 6-10 party code without terminator: the record is not added', !L.indexedCells[42]);
    /* no terminator after the records */
    const noEnd = world([[11, 900]], [{ id: 11, x: 120, y: 220, size: 123 }], [], false).slice(0, -6);
    reset(L, 'agario'); feed(AG[0]); feed(noEnd);
    check('records without the closing id 0: nothing applied (the eat and the whole record neither)', !!L.indexedCells[900] && L.indexedCells[11].targetX === 100);
    /* freeze detector: only an update read whole is a world update */
    const stamp = (kind: string, pre: number[][], bytes: number[]) => { reset(L, kind); pre.forEach(feed); L._lmLastWorldUpdate = 0; feed(bytes); return L._lmLastWorldUpdate! > 0; };
    check('freeze detector: a cut-short eat list, record, remove list or missing id 0 is no world update; a whole one is',
        [stamp('agario', [AG[0]], eatOne), stamp('agario', [], noTerm), stamp('agario', [AG[0]], remPartial), stamp('agario', [AG[0]], noEnd), stamp('private', [], own.slice(0, own.length - 6 - 1))].join() === 'false,false,false,false,false' &&
        stamp('agario', [AG[0]], world([[11, 900]], [{ id: 11, x: 120, y: 220, size: 123 }], [12], false)));
    /* a dropped packet is counted in lmCounters (when the page has it), a whole one is not */
    const inv: string[] = [];
    L.g.lmCounters = { inc: (k) => inv.push(k) };
    reset(L, 'agario'); feed(AG[0]); feed(noEnd); feed(remPartial); feed(world([[11, 900]], [{ id: 11, x: 120, y: 220, size: 123 }], [12], false));
    delete L.g.lmCounters;
    check('a dropped world update counts invalidPackets once, a whole one nothing', inv.join() === 'invalidPackets,invalidPackets');
    /* DCE-25-A2-03: use existing rejected/valid world fixtures, no extra packet workload. */
    const layoutReports: Array<{ code: string; why: string; ev: Record<string, unknown> }> = [];
    let layoutOn = true;
    L.g['lmDiag'] = { enabled: () => layoutOn };
    L.g['lmDiagCode'] = (code: string, why: string, _ctx: unknown, ev: Record<string, unknown>) => layoutReports.push({ code, why, ev });
    reset(L, 'agario'); L._lmWuBadAt = 0;
    feed(noEnd); feed(remPartial);
    const layoutStamp = L._lmWuBadN;
    layoutOn = false; L._lmWuBadAt = 0; feed(noEnd);
    delete L.g['lmDiag']; delete L.g['lmDiagCode'];
    check('DCE-25-A2-03 layout rejection reports one bounded sample, OFF retains count without report',
        layoutReports.length === 1 && layoutReports[0]?.code === 'world.packet-rejected' &&
        layoutReports[0]?.why === 'world-layout' && layoutReports[0]?.ev['op'] === 16 &&
        layoutReports[0]?.ev['server'] === 'agario' && !('bytes' in layoutReports[0]!.ev) &&
        L._lmWuBadN === (layoutStamp || 0) + 1);

    /* Expanding Land identity memory is not touched by a cut-short eat list or record */
    reset(L, 'expandingland'); feed(EL[0]);
    const idm0 = JSON.stringify([...L._lmCellIdentity!.entries()]);
    const elEat = world([[101, 102], [101, 101]], [], [], false).slice(0, 3 + 12);
    feed(elEat);
    const elRec = world([], [{ id: 102, x: 1, y: 1, size: 91, skin: 'https://x/y.png', name: 'Changed' }], [], false);
    feed(elRec.slice(0, elRec.length - 6 - 3));
    check('Expanding Land: a cut-short eat list or name record changes no kept identity', JSON.stringify([...L._lmCellIdentity!.entries()]) === idm0 && !!L.indexedCells[102]);
    /* the identity scan of dropped updates (dead main with a multibox unit) */
    reset(L, 'expandingland'); feed(EL[0]);
    L.g.mainPlayerDeadMbActive = true;
    const scanCut = world([[101, 102]], [{ id: 105, x: 1, y: 1, size: 60, color: [1, 1, 1], skin: '', name: 'Late' }], [101], false);
    feed(scanCut.slice(0, 3 + 4));
    const keptAfterEatCut = L._lmCellIdentity!.has(102);
    scanCut[scanCut.length - 6] = 5;
    feed(scanCut);
    /* all or nothing, as updateCells: a cut-short remove list keeps the eat and the record out too */
    const keptAfterRemCut = L._lmCellIdentity!.has(101) && !L._lmCellIdentity!.has(105) && L._lmCellIdentity!.has(102);
    scanCut[scanCut.length - 6] = 1;
    feed(scanCut);
    check('dropped update (dead main player): the identity scan changes nothing for a cut-short eat or remove list, a whole one is applied',
        keptAfterEatCut && keptAfterRemCut && !L._lmCellIdentity!.has(101) && L._lmCellIdentity!.has(105) && !L._lmCellIdentity!.has(102));
    check('dropped update: the world is not changed and nothing logged', !!L.indexedCells[102] && !L.indexedCells[105] && L.g.errors.length === 0);
    L.g.mainPlayerDeadMbActive = false;
}

/* ---- 4. compressed packets: the decoder's limits stay, a bad one changes nothing (tag: '' the JS
 * fallback, here; 'WASM ' the LZ4 WASM decoder, run again at the end once it is ready, #136 LAT-06) ---- */
function compressedLimits(tag: string): void {
    const inner = AG[1];
    const good = compressed(inner);
    const bad: [string, number[]][] = [];
    const sz = (b: number[], v: number) => { b = b.slice(); b[1] = v & 255; b[2] = (v >>> 8) & 255; b[3] = (v >>> 16) & 255; b[4] = v >>> 24; return b; };
    bad.push(['declared size one byte more', sz(good, inner.length + 1)]);
    bad.push(['declared size one byte less', sz(good, inner.length - 1)]);
    bad.push(['declared size 0', sz(good, 0)]);
    bad.push(['declared size above 32 MB', sz(good, 33 * 1024 * 1024)]);
    bad.push(['ratio above 256', sz(good, (good.length - 5) * 256 + 1)]);
    bad.push(['shorter than 6 bytes', [255, 1, 0, 0, 0]]);
    bad.push(['LZ4 block cut short', good.slice(0, good.length - 3)]);
    const off = good.slice(); off.push(0x0f, 0xff, 0xff); bad.push(['match offset beyond the decoded data', off]);
    const empty64 = [255].concat(Array.from(Buffer.from([inner.length & 255, inner.length >> 8, 0, 0]))).concat([0x10, 7]);
    bad.push(['literals beyond the declared size', empty64]);
    for (const [name, b] of bad) check(tag + 'compressed: ' + name + ': dropped, the world unchanged', same('agario', [AG[0]], b));
    reset(L, 'agario'); feed(AG[0]); feed(good);
    check(tag + 'compressed: the valid packet is applied', L.indexedCells[11].targetX === 104 && L.pps === 2);
}
compressedLimits('');

/* ---- 5. opcode 49 (Expanding Land / private leaderboard): a board cut short keeps the previous one ---- */
{
    const full = board49([[0, 'Bot ★ A'], [1, 'Me'], [0, 'Bot B']]);
    const bad: Array<number | string> = [];
    for (let n = 1; n < full.length; n++) {
        reset(L, 'expandingland');
        feed(board49([[0, 'Old']]));
        try { feed(full.slice(0, n)); } catch { bad.push(n + ' threw'); continue; }
        if (!(L.leaderboard.length === 1 && L.leaderboard[0].nick === 'Old' && L.lbShown === 1)) bad.push(n);
    }
    check('opcode 49: every truncation keeps the previous board' + (bad.length ? ' (not at ' + bad.slice(0, 6).join(', ') + ')' : ''), bad.length === 0);
    reset(L, 'expandingland');
    feed(board49([[0, 'Old']]));
    const big = full.slice(); big[1] = 201;
    feed(big);
    check('opcode 49: a count above 200 keeps the previous board', L.leaderboard.length === 1 && L.leaderboard[0].nick === 'Old');
    feed(board49([]));
    check('opcode 49: an empty board is a board', L.leaderboard.length === 0 && L.lbShown === 2);
    /* live daily trophies (contract 1.10.0, #223): a whole Expanding Land board reaches the collector's board hook with
     * the own row; a cut board and a board of a server that is not LegendWorld do not */
    {
        const g = L.g as unknown as Record<string, unknown>, seen: number[] = [];
        g['_lmLive'] = { board(c: { playerPosition: number }) { seen.push(c.playerPosition); } };
        reset(L, 'expandingland');
        feed(full); feed(full.slice(0, full.length - 1));
        reset(L, 'private');
        feed(full);
        delete g['_lmLive'];
        check('opcode 49: the whole Expanding Land board calls the live trophies board hook once with the own row (2); a cut board or a private server board does not (' + seen.join() + ')', seen.join() === '2');
    }
    /* bhskinurl: "{skin}nick" rows register their skin with the real core.registerSkin (core-init.js); its list
     * window.customskinsarray kept every nick ever registered for the page (any number from a server), while only
     * the last one is read (leaderboard.js customskinsarray[customskinsname]) */
    {
        const g = L.g as unknown as Record<string, unknown>;
        const coreObj: Record<string, unknown> = {};
        g['core'] = coreObj;
        g['customskinsarray'] = Object.create(null);
        vm.runInContext('core.registerSkin = ({' + sourceAst.symbols(_lmReadSource(srcFile).replace(/\r\n/g, '\n'), 'ogario.v4.js').members('registerSkin') + '}).registerSkin;', g);
        reset(L, 'expandingland');
        for (let b = 0; b < 3; b++) {
            const rows: [number, string][] = [];
            for (let i = 0; i < 50; i++) rows.push([0, '{s' + b + '_' + i + '}Bot' + b + '_' + i]);
            feed(board49(rows));
        }
        const regs = g['customskinsarray'] as Record<string, { customskinsurl?: string }>;
        const names = Object.keys(regs);
        check('bhskinurl opcode 49: the "{skin}nick" rows of 3 boards (150 names) leave one registered skin, the last (the one the leaderboard reads)',
            L.leaderboard.length === 50 && names.length === 1 && g['customskinsname'] === 'Bot2_49' && names[0] === 'Bot2_49' &&
            regs['Bot2_49']!.customskinsurl === 'https://dkyriak.github.io/imsolo/s2_49.png');
    }
}

/* ---- 5a'. Garix board (opcode 49: {u16 pID, name , colour } until pID 0, then u16 ghost count):
 * a board without its 0 pID or with a name / colour cut keeps the previous board and rank ---- */
{
    const gx = (rows: [number, string, string][]) => { const w = writer(); w.u8(49); rows.forEach(r => { w.u16(r[0]); w.str(r[1]); w.str(r[2]); }); w.u16(0); w.u16(0); return w.b; };
    const full = gx([[5, 'Alpha', '#ff0000'], [3, 'tab', ''], [9, 'Bravo', '#00ff00']]);
    const old = () => { reset(L, 'garix'); L.garixTabID1 = 3; feed(gx([[3, 'tab', ''], [7, 'Old', '']])); };
    const bad: Array<number | string> = [];
    /* up to the 0 pID (the ghost count after it is not read) */
    for (let n = 1; n < full.length - 2; n++) {
        old();
        try { feed(full.slice(0, n)); } catch { bad.push(n + ' threw'); continue; }
        if (!(L.leaderboard.length === 2 && L.leaderboard[1].nick === 'Old' && L.playerPosition === 1 && L.lbShown === 1)) bad.push(n);
    }
    check('Garix board: every truncation before its 0 pID keeps the previous board and rank' + (bad.length ? ' (not at ' + bad.slice(0, 6).join(', ') + ')' : ''), bad.length === 0);
    old(); feed(full);
    check('Garix board: a whole one replaces it (own tab row "isPlayer", rank 2)',
        JSON.stringify(L.leaderboard.map(r => [r.id, r.nick])) === JSON.stringify([[5, 'Alpha'], ['isPlayer', 'Me'], [9, 'Bravo']]) && L.playerPosition === 2 && L.lbShown === 2);
}

/* ---- 5a. Sigmally board (decoded opcode 49: u32 count, count x {u32 id (1: us), name , u32, u32}):
 * a board cut short or above 200 rows keeps the previous board and rank ---- */
{
    const sg = (rows: [number, string][], count?: number) => { const w = writer(); w.u8(49).u32(count == null ? rows.length : count); rows.forEach(r => { w.u32(r[0]); w.str(r[1]); w.u32(0); w.u32(0); }); return w.b; };
    const feedSg = (bytes: number[]) => L._handleSigmallyLeaderboard(view(bytes));
    const full = sg([[5, 'Alpha'], [1, 'x'], [9, 'Bravo']]);
    const old = () => { reset(L, 'sigmally'); feedSg(sg([[1, 'x'], [7, 'Old']])); };
    const bad: Array<number | string> = [];
    for (let n = 1; n < full.length; n++) {
        old();
        try { feedSg(full.slice(0, n)); } catch { bad.push(n + ' threw'); continue; }
        if (!(L.leaderboard.length === 2 && L.leaderboard[1].nick === 'Old' && L.playerPosition === 1 && L.lbShown === 1)) bad.push(n);
    }
    check('Sigmally board: every truncation keeps the previous board and rank' + (bad.length ? ' (not at ' + bad.slice(0, 6).join(', ') + ')' : ''), bad.length === 0);
    old(); feedSg(sg([[5, 'A']], 201));
    check('Sigmally board: a count above 200 keeps the previous board', L.leaderboard.length === 2 && L.playerPosition === 1);
    feedSg(full);
    check('Sigmally board: a whole one replaces it (own row "isPlayer" with our nick, rank 2)',
        JSON.stringify(L.leaderboard.map(r => [r.id, r.nick])) === JSON.stringify([[5, 'Alpha'], ['isPlayer', 'Me'], [9, 'Bravo']]) && L.playerPosition === 2 && L.lbShown === 2);
}

/* ---- 5b. opcode 53 (agar.io leaderboard: {u8 flags, [name\0 if 2], [u32 id if 4]} until the end)
 * and 252 (protocol 6-10 minimap: u16 count, {u16 id, i32 x, i32 y, i32 mass, color\0, name\0}) ---- */
{
    const b53 = (rows: Array<[number, string?, number?]>) => { const w = writer(); w.u8(53); rows.forEach(r => { w.u8(r[0]); if (r[0] & 2) w.str(r[1]!); if (r[0] & 4) w.u32(r[2]!); }); return w.b; };
    const full = b53([[2, 'Alpha'], [6, 'Bravo ★', 77], [8]]);
    reset(L, 'agario'); feed(b53([[2, 'Old']]));
    const lb0 = JSON.stringify(L.leaderboard);
    feed(full);
    check('opcode 53: a whole board is shown', L.leaderboard.length === 3 && L.leaderboard[1].nick === 'Bravo ★' && L.leaderboard[1].id === 77 && L.lbShown === 2);
    const cut53: number[] = [];
    for (let n = 2; n < full.length; n++) {
        reset(L, 'agario'); feed(b53([[2, 'Old']]));
        feed(full.slice(0, n));
        /* opcode 53 has no row count: a cut between two rows is a shorter whole board */
        const whole = n === b53([[2, 'Alpha']]).length || n === full.length - 1;
        if (!whole && (JSON.stringify(L.leaderboard) !== lb0 || L.lbShown !== 1)) cut53.push(n);
    }
    check('opcode 53: every cut inside a name or id keeps the previous board' + (cut53.length ? ' (not at ' + cut53.slice(0, 6).join(', ') + ')' : ''), cut53.length === 0);

    const b252 = (rows: Array<[number, number, number, number, string, string]>) => { const w = writer(); w.u8(252).u16(rows.length); rows.forEach(r => { w.u16(r[0]).u32(r[1]).u32(r[2]).u32(r[3]); w.str(r[4]); w.str(r[5]); }); return w.b; };
    const g = b252([[5, 100, -200, 3000, '#ff0000', 'Owner'], [6, 1, 2, 30, '', 'Two']]);
    reset(L, 'private'); feed(b252([[9, 0, 0, 1, '#000000', 'Prev']]));
    const prev = JSON.stringify([L.imsoloGhostCells, [...L.imsoloPlayersByID.entries()]]);
    feed(g);
    check('opcode 252: a whole list is kept with its owner names',
        L.imsoloGhostCells.length === 2 && L.imsoloGhostCells[0].x === 100 && L.imsoloGhostCells[0].y === -200 && L.imsoloPlayersByID.get(6)!.name === 'Two' && !L.imsoloPlayersByID.has(9));
    const cut252: number[] = [];
    for (let n = 3; n < g.length; n++) {
        reset(L, 'private'); feed(b252([[9, 0, 0, 1, '#000000', 'Prev']]));
        feed(g.slice(0, n));
        if (JSON.stringify([L.imsoloGhostCells, [...L.imsoloPlayersByID.entries()]]) !== prev) cut252.push(n);
    }
    check('opcode 252: every truncation keeps the previous ghost cells and owner names' + (cut252.length ? ' (not at ' + cut252.slice(0, 6).join(', ') + ')' : ''), cut252.length === 0);
}

/* ---- 5b1. #146 group D, UI modules run as they are (their .js): the popup queue (LM-B70), the screenshot
 * (LM-B71, LM-B72), Copy Tools and the rainbow text (LM-B76..B78), the HUD button hover (LM-B80), the
 * GameConfiguration visual bridge (LM-B82, LM-B83) and the modal backdrop close (LM-B85) ---- */
{
    const silent = { log() { }, warn() { }, error() { } };
    const ui = (rel: string, extra: Record<string, unknown>): Record<string, unknown> & { LM: { ui: Record<string, unknown> } } => {
        const c: Record<string, unknown> = { console: silent, Math, Number, String, Object, Array, Date, setTimeout: () => 1, clearTimeout() { }, ...extra };
        c['window'] = c;
        c['lmWinGet'] = (n: string) => c[n];
        c['lmWinSet'] = (n: string, v: unknown) => { c[n] = v; };
        vm.createContext(c);
        vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/' + rel)), c);
        return c as Record<string, unknown> & { LM: { ui: Record<string, unknown> } };
    };

    /* LM-B70: open() that calls done() at once: enqueued, closed and no opened after it */
    {
        const events: string[] = [];
        class CustomEvent { type: string; constructor(t: string) { this.type = t; } }
        const pq = ui('ui/popup-queue.js', { CustomEvent, document: { dispatchEvent: (e: { type: string }) => { events.push(e.type.replace('lm-config-popup-', '')); return true; }, querySelector: () => null, querySelectorAll: () => [], body: null } });
        const enqueue = pq.LM.ui['enqueueAgarConfigPopup'] as (o: { open: (done: (r?: string) => void) => boolean }) => string | null;
        enqueue({ open: (done) => { done('immediate'); return true; } });
        const sync = events.join(), syncActive = pq['_lmConfigPopupActive'];
        events.length = 0;
        let close: ((r?: string) => void) | null = null;
        enqueue({ open: (done) => { close = done; return true; } });
        const opened = events.join();
        const cl = close as ((r?: string) => void) | null;
        if (cl) cl('x');
        check('popup queue LM-B70: a popup whose open() completes at once sends enqueued, closed and no opened (' + sync + '); a popup that stays open: opened, then closed (' + events.join() + ')',
            sync === 'enqueued,closed' && syncActive === null && opened === 'enqueued,opened' && events.join() === 'enqueued,opened,closed');
    }

    /* #146 LM-C17: the Gamepad tuning grids and the Small Tools radial editor grid: every repeated column
     * minimum is capped to the body's width (min(<px>,100%)), so a 280px screen gets one column, not a
     * 260px track wider than the body */
    {
        const grids = ['gamepad-ui.js', 'smalltools.js'].map((f) => {
            const s = _lmReadSource(_lmResolvePath('ogario/modules/' + f));
            return { f, all: (s.match(/repeat\(auto-fill,minmax\([^;']*\)/g) || []) };
        });
        const fixed = grids.flatMap((g) => g.all.filter((m) => /minmax\(\d+px,/.test(m)).map((m) => g.f + ': ' + m));
        check('#146 LM-C17: the Gamepad and Small Tools settings grids have no fixed-width column minimum (' + grids.map((g) => g.f + ' ' + g.all.length).join(', ') + ')' +
            (fixed.length ? ' [' + fixed.join('; ') + ']' : ''), fixed.length === 0 && grids[0].all.length === 2 && grids[1].all.length >= 1);
    }

    /* LM-B71 / LM-B72: the screenshot composer and capture of smalltools.js */
    {
        type El = { id: string; tagName: string; width: number; height: number; style: Record<string, string>; getBoundingClientRect(): object; getContext?: () => unknown; toBlob?: (cb: (b: unknown) => void) => void };
        const drawn: string[] = [];
        const rect = { left: 0, top: 0, width: 100, height: 100 };
        const cv = (id: string, visibility: string): El => ({ id, tagName: 'CANVAS', width: 100, height: 100, style: { visibility, display: 'block', opacity: '1', zIndex: '' }, getBoundingClientRect: () => rect });
        const main = cv('main', 'visible'), gl = cv('gl', 'hidden');
        let blobCb: ((b: unknown) => void) | null = null;
        const stc = ui('smalltools.js', {
            lmUtil: testHelpers.realLmUtil({ getItem: () => null, setItem() { } }), /* the real window.lmUtil over an empty storage that keeps nothing */
            drawRender: { canvas: main, glCanvas: gl },
            getComputedStyle: (n: El) => ({ display: n.style ? n.style['display'] : 'block', opacity: n.style ? n.style['opacity'] : '1', visibility: n.style ? n.style['visibility'] : 'visible', filter: 'none', backgroundColor: '#000' }),
            document: {
                body: { style: {} }, getElementById: () => null,
                createElement: () => ({ width: 0, height: 0, getContext: () => ({ save() { }, restore() { }, fillRect() { }, drawImage: (c: El) => { drawn.push(c.id); } }), toBlob: (cb: (b: unknown) => void) => { blobCb = cb; } })
            }
        });
        const st = stc['LMSmallTools'] as { compose(): unknown; capture(cb: (e: unknown) => void): void };
        st.compose();
        const layers = drawn.join();
        const got: string[] = [];
        st.capture((e) => { got.push('first:' + (e ? 'err' : 'ok')); });
        st.capture((e) => { got.push('second:' + (e && typeof e === 'object' ? String((e as { message?: unknown }).message) : String(e))); });
        const refusedAtOnce = got.join();
        const frameHook = stc['_lmAfterFrame'] as (() => void) | undefined;
        if (frameHook) frameHook();
        const bcb = blobCb as ((b: unknown) => void) | null;
        if (bcb) bcb(null);
        check('screenshot LM-B71 / LM-B72: a game layer hidden by its visibility is not drawn (' + layers + '); a capture asked while one runs is answered at once (' + got.join(' | ') + ')',
            layers === 'main' && refusedAtOnce === 'second:busy' && got.join() === 'second:busy,first:err');
    }

    /* LM-B76 / LM-B77 / LM-B78: the rainbow text on one fillText; the name collector (Copy Names) is retired by #195 */
    {
        const native: Array<[string, unknown]> = [], rects: unknown[] = [];
        let bodyInserts = 0, styles = 0;
        class CanvasRenderingContext2D {
            canvas = { id: 'canvas', width: 100 };
            fillStyle: unknown = 'original';
            createLinearGradient() { return { grad: 1, addColorStop() { } }; }
        }
        const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, unknown>;
        proto['fillText'] = function (this: CanvasRenderingContext2D, s: string) { native.push([s, this.fillStyle]); };
        proto['fillRect'] = function (this: CanvasRenderingContext2D) { rects.push(this.fillStyle); };
        const ctc = ui('ui/copy-tools.js', {
            CanvasRenderingContext2D, LM: { utils: { escapeHtml: String, escapeBasic: String } }, inject: () => { styles++; },
            document: {
                getElementsByTagName: () => [{ insertAdjacentHTML: () => { bodyInserts++; } }],
                getElementById: () => null
            }
        });
        const cui = ctc.LM.ui as { tcm2: { f: { override(): void; restore(): void } }; StartEditGameNames(): void };
        const ctx = new CanvasRenderingContext2D() as CanvasRenderingContext2D & { fillText(s: string): void; fillRect(): void };
        cui.tcm2.f.override();
        ctx.fillText('Alice');
        ctx.fillRect();
        const rainbowText = native.length === 1 && !!(native[0][1] as { grad?: number }).grad, styleBack = ctx.fillStyle === 'original' && rects[0] === 'original';
        cui.StartEditGameNames();
        cui.StartEditGameNames();
        cui.tcm2.f.restore();
        native.length = 0;
        ctx.fillText('Bob');
        const once = native.length === 1 && native[0][1] === 'original';
        check('Copy Tools LM-B76..B78: rainbow text gets the gradient and the fill style comes back after it (' + rainbowText + ', ' + styleBack + '); the retired Copy Names start adds no panel or style (' +
            bodyInserts + ' panel, ' + styles + ' style); after the rainbow is off the text is drawn once (' + once + ')',
            rainbowText && styleBack && bodyInserts === 0 && styles === 0 && once);
    }

    /* LM-B80 / RA-19-06, #266 FX-UI-26: the HUD button hover of button-hover.js is one stylesheet :hover rule (the
     * theme's --lm-top5-mc): called twice, one rule; no handler writes or puts back a button's inline background */
    {
        const added: Array<{ id: string; textContent: string }> = [];
        let handlers = 0;
        const $ = () => { const api = { on: () => { handlers++; return api; }, off: () => api, css: () => { handlers++; return api; } }; return api; };
        const doc = {
            head: { appendChild: (el: { id: string; textContent: string }) => { added.push(el); } },
            createElement: () => ({ id: '', textContent: '' }),
            getElementById: (id: string) => added.filter((e) => e.id === id)[0] || null
        };
        const bh = ui('ui/button-hover.js', { $, document: doc });
        const blue = bh.LM.ui['bluebtns'] as () => void;
        blue();
        blue();
        const rule = added.length ? added[0]!.textContent : '';
        check('HUD buttons LM-B80 / RA-19-06 / #266 FX-UI-26: called twice, one :hover rule in the theme colour (' + added.length + ' rule, ' + handlers + ' handler)',
            added.length === 1 && handlers === 0 && rule.indexOf('#searchShortcut:hover') >= 0 && rule.indexOf('var(--lm-top5-mc)') >= 0);
    }
    /* LM-B82 / LM-B83: the GameConfiguration bridge of visual-config.js and the shrinking banner */
    {
        let cfg: Record<string, unknown> = { playerDotRadius: 7, dangerAreaFillColor: 'red' };
        const vars: Record<string, string> = {};
        let phaseFn: ((e: { detail: unknown }) => void) | null = null, banner: { id: string; style: Record<string, string>; innerHTML: string; textContent: string; dataset: Record<string, string>; setAttribute(n: string, v: string): void; removeAttribute(n: string): void } | null = null;
        const vc = ui('ui/visual-config.js', {
            getAgarMinimapSetting: (k: string, d: unknown) => (k in cfg ? cfg[k] : d),
            parseAgarRgbaColor: (raw: unknown) => ({ valid: true, css: String(raw) }),
            lmT: (k: string) => k,
            legendmod: { serverType: 'agario', isLegendWorld: false, gameMode: ':battleroyale' },
            document: {
                documentElement: { style: { setProperty: (n: string, v: string) => { vars[n] = v; }, removeProperty: (n: string) => { delete vars[n]; } } },
                addEventListener: (_n: string, fn: (e: { detail: unknown }) => void) => { phaseFn = fn; },
                getElementById: () => banner,
                createElement: () => ({ id: '', style: {}, innerHTML: '', textContent: '', dataset: {}, setAttribute() { }, removeAttribute() { } }),
                body: { appendChild: (b: { id: string; style: Record<string, string>; innerHTML: string; textContent: string; dataset: Record<string, string>; setAttribute(n: string, v: string): void; removeAttribute(n: string): void }) => { banner = b; } }
            }
        });
        const radiusFirst = vars['--lm-agar-minimap-player-dot-radius'];
        const pf = phaseFn as ((e: { detail: unknown }) => void) | null;
        if (pf) pf({ detail: { phaseId: 5 } });
        const b0 = banner as { style: Record<string, string> } | null;
        const redFirst = b0 ? b0.style['background'] : '';
        cfg = { dangerAreaFillColor: 'blue' };
        (vc.LM.ui['applyAgarVisualConfiguration'] as () => boolean)();
        const b1 = banner as { style: Record<string, string> } | null;
        check('GameConfiguration LM-B82 / LM-B83: a radius the configuration no longer has takes its variable off (' + radiusFirst + ' -> ' + vars['--lm-agar-minimap-player-dot-radius'] +
            '); the shrinking banner shown takes the new colour (' + redFirst + ' -> ' + (b1 ? b1.style['background'] : '') + ')',
            radiusFirst === '7px' && !('--lm-agar-minimap-player-dot-radius' in vars) && redFirst === 'red' && !!b1 && b1.style['background'] === 'blue');
    }

    /* LM-B85: a modal overlay with a close callback closes through it on a backdrop click */
    {
        const delegated: Record<string, (this: unknown, e: { target: unknown }) => void> = {};
        type Ov = { id: string; className: string; style: Record<string, string>; removed: boolean; listeners: Array<(e: { target: unknown }) => void>; addEventListener(t: string, fn: (e: { target: unknown }) => void): void; remove(): void; _lmCloseCallback?: (why: string) => void };
        const mk = (): Ov => ({ id: '', className: '', style: {}, removed: false, listeners: [], addEventListener(_t, fn) { this.listeners.push(fn); }, remove() { this.removed = true; } });
        const docObj = { getElementById: (id: string) => (id === 'lm-extended-ui-styles' ? {} : null), createElement: mk };
        const $ = (x: unknown) => {
            const api = {
                off: () => api,
                on: (ev: string, sel: unknown, fn?: (this: unknown, e: { target: unknown }) => void) => { if (typeof sel === 'string' && fn) delegated[ev] = fn; return api; },
                remove: () => { (x as Ov).remove(); return api; }
            };
            return api;
        };
        const mc = ui('theme/modal-chrome.js', { $, document: docObj });
        const create = mc.LM.ui['createModalOverlay'] as (id: string) => Ov;
        const ov = create('lm-test');
        const why: string[] = [];
        ov._lmCloseCallback = (w) => { why.push(w); ov.remove(); };
        ov.listeners.forEach((fn) => fn({ target: ov }));
        const keptForCallback = !ov.removed && why.length === 0;
        const route = delegated['click.lmModal'];
        if (route) route.call(ov, { target: ov });
        const plain = create('lm-plain');
        plain.listeners.forEach((fn) => fn({ target: plain }));
        check('modal LM-B85: a backdrop click leaves an overlay with a close callback to it (not removed first: ' + keptForCallback + ', callback: ' + why.join() + '); one without is removed (' + plain.removed + ')',
            keptForCallback && why.join() === 'backdrop' && ov.removed && plain.removed);

        /* Without LMWinStack, Escape handles ONLY the topmost overlay instead of skipping past a plain top overlay to close an underlying callback overlay */
        const escHandlers: Array<(e: { which: number; key: string }) => void> = [];
        const docEsc = {
            getElementById: (id: string) => (id === 'lm-extended-ui-styles' ? {} : null),
            createElement: mk,
            overlays: [] as Ov[]
        };
        const $esc = (x: unknown) => {
            const api = {
                off: () => api,
                on: (ev: string, fn?: (e: { which: number; key: string }) => void) => {
                    if (ev === 'keydown.lmModal' && typeof fn === 'function') escHandlers.push(fn);
                    return api;
                },
                toArray: () => docEsc.overlays.slice(),
                last: () => ({ remove() { const top = docEsc.overlays[docEsc.overlays.length - 1]; if (top) top.remove(); } }),
                remove: () => { (x as Ov).remove(); return api; }
            };
            return api;
        };
        const mcEsc = ui('theme/modal-chrome.js', { $: $esc, document: docEsc });
        const createEsc = mcEsc.LM.ui['createModalOverlay'] as (id: string) => Ov;
        const lower = createEsc('lm-lower');
        const topPlain = createEsc('lm-top-plain');
        docEsc.overlays = [lower, topPlain];
        const lowerWhy: string[] = [];
        lower._lmCloseCallback = (w) => { lowerWhy.push(w); lower.remove(); };
        /* the close key on the close route (#266 FX-UI-19: no jQuery keydown handler): one press, as a pad button's */
        (mcEsc.LM.ui['closePress'] as () => void)();
        check('modal Escape fallback (no LMWinStack): closes only topmost overlay without skipping to underlying modal (' + JSON.stringify({ topRemoved: topPlain.removed, lowerRemoved: lower.removed, lowerWhy }) + ')',
            topPlain.removed && !lower.removed && lowerWhy.length === 0);
    }

    /* #232 ARCH-05: the one close / dispose route (modal-chrome.js closeModalOverlay). Replacement by id runs the old
     * window's close callback once (it ran zero times: removed directly); a double close and a close asked from inside
     * the callback run it once; a throwing callback is logged and its window removed (once); a callback that keeps its
     * window (a confirmation) is asked again by a later close and a dispose removes the window; a window the callback
     * reopens synchronously under the same id is not touched; with the window stack one Esc closes only the window in
     * front, through its callback, and a backdrop click closes once.
     * #232 ARCH-R01: the page keeps every connected window (several of one id, as a real DOM can), getElementById
     * gives the first: one window per id after a replacement whose old window's callback opens another of the id
     * (the returned one stays, the reopened one is retired through its callback once), after an ordinary close whose
     * callback reopens without taking itself off (the reopened one stays), after a callback that keeps reopening
     * (bounded) and after the account reset's disposal by id with a reentrant open (none left); every owner's
     * resources (a focus trap, a timer) released once */
    {
        type Win = { id: string; className: string; style: Record<string, string>; isConnected: boolean; removed: number; listeners: Array<(e: { target: unknown }) => void>;
            addEventListener(t: string, fn: (e: { target: unknown }) => void): void; remove(): void; _lmCloseCallback?: (why: string) => void };
        const nodes: Win[] = [];
        const byId = (id: string): Win | null => nodes.find((w) => w.id === id && w.isConnected) || null;
        const live = (id: string): number => nodes.filter((w) => w.id === id && w.isConnected).length;
        const mkWin = (): Win => ({ id: '', className: '', style: {}, isConnected: false, removed: 0, listeners: [],
            addEventListener(_t, fn) { this.listeners.push(fn); },
            remove() { if (this.isConnected) this.removed++; this.isConnected = false; } });
        const put = (w: Win, id: string): Win => { w.id = id; w.isConnected = true; nodes.push(w); return w; };
        const warns: string[] = [];
        let order: Win[] = [];
        let escOwner: Win | null = null;
        const keys: Array<(e: { which: number; key: string }) => void> = [];
        let backdrop: ((this: unknown, e: { target: unknown }) => void) | null = null;
        const $r = (x: unknown) => {
            const api = {
                off: () => api,
                on: (ev: string, a?: unknown, b?: unknown) => {
                    const fn = typeof a === 'function' ? a : b;
                    if (ev === 'keydown.lmModal' && typeof fn === 'function') keys.push(fn as (e: { which: number; key: string }) => void);
                    if (ev === 'click.lmModal' && typeof fn === 'function') backdrop = fn as (this: unknown, e: { target: unknown }) => void;
                    return api;
                },
                toArray: () => order.filter((w) => w.isConnected),
                remove: () => { (x as Win).remove(); return api; }
            };
            return api;
        };
        const mcR = ui('theme/modal-chrome.js', { $: $r, LMWinStack: { escFor: (w: Win) => w === escOwner },
            console: { log() { }, error() { }, warn: (m: unknown) => { warns.push(String(m)); } },
            document: { getElementById: (id: string) => (id === 'lm-extended-ui-styles' ? {} : byId(id)), createElement: mkWin } });
        const create = mcR.LM.ui['createModalOverlay'] as (id: string) => Win;
        const close = mcR.LM.ui['closeModalOverlay'] as (w: Win | null, why?: string, dispose?: boolean) => boolean;
        /* replacement by id */
        const whys: string[] = [];
        const old = put(create('lm-r'), 'lm-r');
        old._lmCloseCallback = (w) => { whys.push(w); old.remove(); };
        const fresh = put(create('lm-r'), 'lm-r');
        const replaced = { whys: whys.join(), oldRemoved: old.removed, fresh: byId('lm-r') === fresh && fresh.isConnected };
        /* double and re-entrant close */
        let dn = 0;
        const d = put(create('lm-d'), 'lm-d');
        d._lmCloseCallback = () => { dn++; close(d, 'inner'); d.remove(); };
        const twice = { first: close(d, 'button'), second: close(d, 'escape'), calls: dn, removed: d.removed };
        /* a callback that throws */
        let tn = 0;
        const t = put(create('lm-t'), 'lm-t');
        t._lmCloseCallback = () => { tn++; throw new Error('close failed'); };
        close(t, 'escape'); close(t, 'escape');
        const thrown = { calls: tn, removed: t.removed };
        /* a confirmation keeps its window: asked again; a dispose removes it, then nothing more */
        let kn = 0;
        const k = put(create('lm-k'), 'lm-k');
        k._lmCloseCallback = () => { kn++; };
        close(k, 'escape'); close(k, 'escape');
        const kept = { calls: kn, open: k.isConnected };
        close(k, 'reset', true); close(k, 'reset', true);
        const disposed = { calls: kn, removed: k.removed };
        /* the callback reopens its window synchronously (the same id) */
        let reopened: Win | null = null;
        const s = put(create('lm-s'), 'lm-s');
        s._lmCloseCallback = () => { reopened = put(create('lm-s'), 'lm-s'); };
        close(s, 'replace', true);
        const re = reopened as Win | null;
        const reopen = { oldRemoved: s.removed, newOpen: !!re && re.isConnected && re.removed === 0 && byId('lm-s') === re };
        /* one Esc closes the window in front only (the window stack), through its callback; a backdrop click once */
        const escCalls = { lower: 0, top: 0 };
        const lower = put(create('lm-lower'), 'lm-lower'), top = put(create('lm-top'), 'lm-top');
        lower._lmCloseCallback = () => { escCalls.lower++; lower.remove(); };
        top._lmCloseCallback = () => { escCalls.top++; top.remove(); };
        order = [lower, top];
        escOwner = top;
        (mcR.LM.ui['closePress'] as () => void)();
        const afterFirstEsc = { ...escCalls, lowerOpen: lower.isConnected };
        let bn = 0;
        const b = put(create('lm-b'), 'lm-b');
        b._lmCloseCallback = () => { bn++; b.remove(); };
        const click = backdrop as ((this: unknown, e: { target: unknown }) => void) | null;
        if (click) { click.call(b, { target: b }); click.call(b, { target: b }); }
        const res = { replaced, twice, thrown, kept, disposed, reopen, afterFirstEsc, backdrop: [bn, b.removed] };
        check('#232 ARCH-05 modal close route: replacement runs the old close callback once, a double / re-entrant close once, a throwing callback is removed once, a kept window is asked again and a dispose removes it, a synchronous reopen is kept, one Esc closes the front window only, a backdrop click once (' + JSON.stringify(res) + ')',
            JSON.stringify(res) === JSON.stringify({
                replaced: { whys: 'replace', oldRemoved: 1, fresh: true },
                twice: { first: true, second: false, calls: 1, removed: 1 },
                thrown: { calls: 1, removed: 1 },
                kept: { calls: 2, open: true }, disposed: { calls: 3, removed: 1 },
                reopen: { oldRemoved: 1, newOpen: true },
                afterFirstEsc: { lower: 0, top: 1, lowerOpen: true },
                backdrop: [1, 1]
            }));

        /* #232 ARCH-R01: reentrant replacement. Each owner holds a focus trap and a timer that its close callback
         * releases (once: a second release is counted as a double disposal) */
        let traps = 0, timers = 0, doubles = 0;
        const holding = new Set<Win>();
        const own = (w: Win, onClose?: () => void): Win => {
            traps++; timers++; holding.add(w);
            let held = true;
            w._lmCloseCallback = () => { if (!held) { doubles++; return; } held = false; traps--; timers--; holding.delete(w); if (onClose) onClose(); };
            return w;
        };
        const callsOf: Record<string, number> = {};
        const counted = (name: string, w: Win, onClose?: () => void): Win => own(w, () => { callsOf[name] = (callsOf[name] || 0) + 1; if (onClose) onClose(); });
        /* 1. createModalOverlay replaces a window whose close callback opens (and appends) another of the same id */
        let inner: Win | null = null;
        const o1 = counted('o1', put(create('lm-o'), 'lm-o'), () => { inner = counted('inner', put(create('lm-o'), 'lm-o')); });
        const outer = put(create('lm-o'), 'lm-o');
        const innerW = inner as Win | null;
        const nested = { connected: live('lm-o'), returnedOwns: byId('lm-o') === outer, o1: [callsOf['o1'] || 0, o1.removed],
            inner: innerW ? [callsOf['inner'] || 0, innerW.removed] : null };
        /* 2. an ordinary close whose callback reopens the window without taking itself off: the reopened one stays */
        let p2: Win | null = null;
        const p1 = counted('p1', put(create('lm-p'), 'lm-p'), () => { p2 = counted('p2', put(create('lm-p'), 'lm-p')); });
        const firstClose = close(p1, 'escape');
        const p2W = p2 as Win | null;
        const ordinary = { first: firstClose, connected: live('lm-p'), reopenedOwns: !!p2W && byId('lm-p') === p2W, p1: [callsOf['p1'] || 0, p1.removed], again: close(p1, 'escape') };
        if (p2W) close(p2W, 'button');
        /* 3. a close callback that keeps reopening its window: bounded, the returned window is the only one */
        let reopens = 0;
        const pingPong = (): Win => counted('pp', put(create('lm-pp'), 'lm-pp'), () => { reopens++; if (reopens < 50) pingPong(); });
        pingPong();
        const callsBefore = callsOf['pp'] || 0;
        const ppLast = put(create('lm-pp'), 'lm-pp');
        const bounded = { connected: live('lm-pp'), returnedOwns: byId('lm-pp') === ppLast, callbacks: (callsOf['pp'] || 0) - callsBefore, warned: warns.length };
        /* 4. the account reset (agar-auth.js: disposal by id) with a callback that reopens its window: none is left */
        const dispose = mcR.LM.ui['disposeModalOverlays'] as ((id: string, why?: string) => number) | undefined;
        let lRe: Win | null = null;
        const l1 = counted('l1', put(create('lm-l'), 'lm-l'), () => { lRe = counted('lRe', put(create('lm-l'), 'lm-l')); });
        if (dispose) dispose('lm-l', 'reset'); else close(l1, 'reset', true);
        const lReW = lRe as Win | null;
        const logout = { left: live('lm-l'), l1: [callsOf['l1'] || 0, l1.removed], reopened: lReW ? [callsOf['lRe'] || 0, lReW.removed] : null };
        /* 5. #232 ARCH-R03: an ordinary close whose callback reopens twice: the latest stays, the first is retired
         * through its callback once */
        let q2: Win | null = null, q3: Win | null = null;
        const q1 = counted('q1', put(create('lm-q'), 'lm-q'), () => { q2 = counted('q2', put(create('lm-q'), 'lm-q')); q3 = counted('q3', put(create('lm-q'), 'lm-q')); });
        const qFirst = close(q1, 'escape');
        const q2W = q2 as Win | null, q3W = q3 as Win | null;
        const twoReopens = { first: qFirst, connected: live('lm-q'), latestOwns: !!q3W && byId('lm-q') === q3W, q1: [callsOf['q1'] || 0, q1.removed],
            q2: q2W ? [callsOf['q2'] || 0, q2W.removed] : null, q3: q3W ? [callsOf['q3'] || 0, q3W.removed] : null };
        if (q3W) close(q3W, 'button');
        /* 6. a replacement whose old window's callback reopens twice: the returned window is the only one */
        let u2: Win | null = null, u3: Win | null = null;
        counted('u1', put(create('lm-u'), 'lm-u'), () => { u2 = counted('u2', put(create('lm-u'), 'lm-u')); u3 = counted('u3', put(create('lm-u'), 'lm-u')); });
        const uOuter = put(create('lm-u'), 'lm-u');
        const outerTwo = { connected: live('lm-u'), returnedOwns: byId('lm-u') === uOuter, calls: [callsOf['u1'] || 0, callsOf['u2'] || 0, callsOf['u3'] || 0],
            retired: [u2, u3].map((w) => (w ? (w as Win).removed : -1)) };
        /* 7. nested: the retired first reopen opens the window again from its own callback; the latest reopen stays */
        let v3: Win | null = null, v4: Win | null = null;
        const v1 = counted('v1', put(create('lm-v'), 'lm-v'), () => {
            counted('v2', put(create('lm-v'), 'lm-v'), () => { v4 = counted('v4', put(create('lm-v'), 'lm-v')); });
            v3 = counted('v3', put(create('lm-v'), 'lm-v'));
        });
        close(v1, 'escape');
        const v3W = v3 as Win | null, v4W = v4 as Win | null;
        const nestedReopen = { connected: live('lm-v'), latestOwns: !!v3W && byId('lm-v') === v3W,
            calls: [callsOf['v1'] || 0, callsOf['v2'] || 0, callsOf['v3'] || 0, callsOf['v4'] || 0], v4Removed: v4W ? v4W.removed : -1 };
        if (v3W) close(v3W, 'button');
        const authJs = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.js'), 'utf8');
        /* only the window removed past the bound (without its callback, logged) may still hold its trap and timer */
        const stillHeld = Array.from(holding).map((w) => w.id + ':' + (w.isConnected ? 'open' : 'off'));
        const r01 = { nested, ordinary, bounded, logout, twoReopens, outerTwo, nestedReopen, authByIdReset:authJs.indexOf("ui.disposeModalOverlays(id, 'reset')") >= 0,
            held: { traps, timers, doubles, stillHeld } };
        check('#232 ARCH-R01 modal replacement is reentrant-safe: one connected window per id (the returned one after a replacement whose old callback reopens, the reopened one after an ordinary close), each retired owner disposed once (trap and timer released, no double disposal), a reopening loop bounded, the account reset by id leaves none; ARCH-R03: a callback that reopens twice (ordinary close, replacement, nested) leaves one, the latest or the returned one (' + JSON.stringify(r01) + ')',
            JSON.stringify({ ...r01, bounded: { ...bounded, warned: bounded.warned > 0 } }) === JSON.stringify({
                nested: { connected: 1, returnedOwns: true, o1: [1, 1], inner: [1, 1] },
                ordinary: { first: true, connected: 1, reopenedOwns: true, p1: [1, 1], again: false },
                bounded: { connected: 1, returnedOwns: true, callbacks: 8, warned: true },
                logout: { left: 0, l1: [1, 1], reopened: [1, 1] },
                twoReopens: { first: true, connected: 1, latestOwns: true, q1: [1, 1], q2: [1, 1], q3: [0, 0] },
                outerTwo: { connected: 1, returnedOwns: true, calls: [1, 1, 1], retired: [1, 1] },
                nestedReopen: { connected: 1, latestOwns: true, calls: [1, 1, 0, 1], v4Removed: 1 },
                authByIdReset: true,
                held: { traps: 1, timers: 1, doubles: 0, stillHeld: ['lm-pp:off'] }
            }));
    }
}

/* ---- 5b2. the fake detector of the opcode 53 board (modules/ui/hud-logs.js): one entry per wire id
 * seen; only a save (a nick switch) pruned them, so a session without switches kept every id ---- */
{
    type FakeRec = (rows: Array<{ nick: string; id: number; wireId: number; hasWireId: boolean }>, server: string, now: number) => unknown[];
    const fctx = { console: { log() { }, warn() { } }, setTimeout: () => 1, clearTimeout() { }, localStorage: { getItem: () => null, setItem() { }, removeItem() { } },
        addEventListener() { } } as unknown as vm.Context & { window: unknown; LM: { ui: { _fakeHelpers: { recordEntries: FakeRec } } } };
    fctx.window = fctx;
    vm.createContext(fctx);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/ui/hud-logs.js')), fctx);
    const rec = fctx.LM.ui._fakeHelpers.recordEntries;
    const row = (id: number, nick: string) => [{ nick: nick, id: id, wireId: id, hasWireId: true }];
    rec(row(1, 'First'), 'srv', 1);
    for (let i = 2; i <= 5000; i++) rec(row(i, 'P' + i), 'srv', i);
    /* the oldest id with no switch is forgotten (its new nick starts a new entry), a recent one is kept */
    const oldGone = rec(row(1, 'Renamed'), 'srv', 6000).length === 0;
    const recentKept = rec(row(4990, 'Renamed'), 'srv', 6001).length === 1;
    check('fake detector: 5000 wire ids without a nick switch keep at most 600 + 64 entries (the oldest forgotten, a recent one kept)', oldGone && recentKept);

    /* fakeui (owner request): a row named its server by the stored websocket address
     * (web-arenas-live-v25-0.agario.miniclippt.com/us-east-1/54-236-34-93) and counted "1 switches"; it
     * names it by the token of the address bar's ?sip= (the server session's deriveServerIdentity, the real
     * codec here) and says "1 switch" in the English pack */
    {
        const repo = path.join(__dirname, '..', '..');
        const rg = fs.readFileSync(path.join(repo, 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8').replace(/\r\n/g, '\n');
        const ss = fs.readFileSync(path.join(repo, 'LMexpress', 'engine', 'core', 'app', 'app-server-session.js'), 'utf8').replace(/\r\n/g, '\n');
        const ra = rg.indexOf('const ranges'), rb = rg.indexOf('];', rg.indexOf('const awsRegions')) + 2;
        const ca = ss.indexOf('/* lm-server-codec:begin */'), cb = ss.indexOf('/* lm-server-codec:end */', ca);
        const pack = JSON.parse(fs.readFileSync(path.join(repo, 'developers', 'i18n', 'src', 'lmx.json'), 'utf8')) as Record<string, { en: string }>;
        const lctx = fctx as unknown as { lmT: (k: string) => string; LM: { ui: { _fakeHelpers: { serverLabel?: (k: string) => string; switchCount?: (n: number) => string } } } };
        lctx.lmT = (k: string) => (pack[k] ? pack[k].en : k);
        if (ra >= 0 && ca >= 0 && cb > ca) {
            vm.runInContext(rg.slice(ra, rb) + '\n' + ss.slice(ca, cb) + '\nwindow._lmServerIdentity = deriveServerIdentity;\nwindow._lmArenaDecode = decodeLiveAddress;', fctx);
        }
        const fh = lctx.LM.ui._fakeHelpers;
        const decode = (fctx as unknown as { _lmArenaDecode?: (t: string) => { ws: string | null } })._lmArenaDecode;
        const identify = (fctx as unknown as { _lmServerIdentity?: (ws: string, room?: (ws: string) => boolean) => { text: string | null } })._lmServerIdentity;
        const privateEndpoints = ['wss://example.test/Arena?key=agario', 'wss://example.test/live-arena-A.agar.io?key=ABC',
            'wss://example.test/Arena/https://target.test', 'wss://[2001:db8::1]:8443/Arena%2F/'];
        check('RA-14-06/07: private codec retains routing bytes despite official markers', !!identify && !!decode && privateEndpoints.every(ws => {
            const token = identify(ws).text;
            return token === ws.slice(6) && decode(token).ws === ws;
        }));
        check('RA-14-07: room identity still strips the one-use ticket', !!identify &&
            identify('wss://expanding.land/el-room/ABC234?t=synthetic', () => true).text === 'expanding.land/el-room/ABC234');
        const wsKey = 'web-arenas-live-v25-0.agario.miniclippt.com/us-east-1/54-236-34-93';
        const arena = typeof fh.serverLabel === 'function' ? fh.serverLabel(wsKey) : wsKey;
        const arenaOk = /^[a-z0-9]{7}$/.test(arena) && !!decode && decode(arena).ws === 'wss://' + wsKey;
        const oldArena = typeof fh.serverLabel === 'function' ? fh.serverLabel('live-arena-8pr1cbc.agar.io:443') : '';
        const priv = typeof fh.serverLabel === 'function' ? fh.serverLabel('ffa.legendmod.ml:8080/el-teams') : '';
        const counts = typeof fh.switchCount === 'function' ? [fh.switchCount(1), fh.switchCount(3)] : [];
        check('fakeui: a fake detector row names its server by the ?sip= token (' + arena + ', old live-arena: ' + oldArena + ', private: ' + priv +
            ') and counts "' + counts.join('", "') + '"',
            arenaOk && oldArena === '8pr1cbc' && priv === 'ffa.legendmod.ml:8080/el-teams' && counts[0] === '1 switch' && counts[1] === '3 switches');

        /* Report as fake is in the detector window: a nick goes to the one report (LM.ui.fakeSkinReport), the
         * board list leaves out the player's own row and repeats; the old window's public names open the detector */
        const sent: string[] = [];
        let opened = 0;
        const rctx = fctx as unknown as { legendmod: unknown; LM: { ui: { fakeSkinReport?: (n: string) => void; openFakeDetectorModal?: () => void; _fakeHelpers: { report?: (n: unknown) => boolean; boardNicks?: () => string[] } } }; ReportFakesSkin?: () => void; BeforeReportFakesSkin?: () => void };
        rctx.LM.ui.fakeSkinReport = (n: string) => { sent.push(n); };
        rctx.LM.ui.openFakeDetectorModal = () => { opened++; };
        rctx.legendmod = { leaderboard: [{ nick: 'Me', id: 'isPlayer' }, { nick: ' Fake ', id: 3 }, { nick: '', id: 4 }, { nick: 'Fake', id: 5 }, { nick: 'Other', id: 6 }] };
        const rh = rctx.LM.ui._fakeHelpers;
        const reported = typeof rh.report === 'function' ? [rh.report(' Bob '), rh.report('')] : [];
        const board = typeof rh.boardNicks === 'function' ? rh.boardNicks() : [];
        vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/ui/skin-changer.js')), fctx);
        if (rctx.ReportFakesSkin) rctx.ReportFakesSkin();
        if (rctx.BeforeReportFakesSkin) rctx.BeforeReportFakesSkin();
        check('fakeui: Report as fake in the detector window reports through LM.ui.fakeSkinReport (' + sent.join(',') + '), lists the board\'s other nicks (' +
            board.join(',') + '); ReportFakesSkin / BeforeReportFakesSkin open the detector (' + opened + ')',
            reported[0] === true && reported[1] === false && sent.join(',') === 'Bob' && board.join(',') === 'Fake,Other' && opened === 2);

        /* fakebtn (owner request): the detector opens from the discreet first-page button #openskinchanger
         * (before #hide-url, fa-wpexplorer, its tooltip names the detector and Report as fake), the one entry
         * point: the full-width Settings button #lm-fake-detector-btn and its key lmx.fake.btn are gone */
        const mb = fs.readFileSync(path.join(repo, 'LMexpress', 'engine', 'core', 'app', 'app-menu-build.js'), 'utf8').replace(/\r\n/g, '\n');
        const game1 = JSON.parse(fs.readFileSync(path.join(repo, 'developers', 'i18n', 'src', 'game1.json'), 'utf8')) as Record<string, { en: string }>;
        const ba = mb.indexOf('$(\'#hide-url\').before(\'<button id="openskinchanger"');
        const bt = mb.indexOf('game1.menu.fakeDetector', ba);
        const bb = bt >= 0 ? mb.indexOf('});', bt) + 3 : -1;
        const inserted: string[] = [];
        let clickFn: ((e: { preventDefault: () => void }) => void) | null = null;
        let tipTitle: (() => string) | null = null;
        let tipPlacement = '';
        const menuStub = {
            before(html: string) { inserted.push(html); return menuStub; },
            on(ev: string, fn: (e: { preventDefault: () => void }) => void) { if (ev === 'click') clickFn = fn; return menuStub; },
            tooltip(o: { title: () => string; placement: string }) { tipTitle = o.title; tipPlacement = o.placement; return menuStub; }
        };
        const mctx = { $: (sel: string) => (sel === '#hide-url' || sel === '#openskinchanger' ? menuStub : null),
            lmT: (k: string) => (game1[k] ? game1[k].en : k), window: { LM: rctx.LM } };
        let prevented = false;
        const openedBefore = opened;
        if (ba >= 0 && bb > ba) {
            vm.runInNewContext(mb.slice(ba, bb), mctx);
            const cf = clickFn as ((e: { preventDefault: () => void }) => void) | null;
            if (cf) cf({ preventDefault() { prevented = true; } });
        }
        const tf = tipTitle as (() => string) | null;
        const tip = tf ? tf() : '';
        const btnOk = inserted.length === 1 && inserted[0] === '<button id="openskinchanger" class="btn btn-info" style="background-color: transparent;"><i class="fa fa-wpexplorer"></i></button>';
        const settingsGone = mb.indexOf('lm-fake-detector-btn') < 0 && mb.indexOf('lmx.fake.btn') < 0 && !('lmx.fake.btn' in pack);
        check('fakebtn: the first-page button #openskinchanger (before #hide-url) opens the fake detector (' + (opened - openedBefore) + ') with the tooltip "' + tip +
            '"; the Settings button #lm-fake-detector-btn and lmx.fake.btn are gone (' + settingsGone + ')',
            btnOk && opened - openedBefore === 1 && prevented && tip === 'Fake / Nick-Switch Detector and Report as fake' && tipPlacement === 'bottom' && settingsGone);
    }

    /* bh21: its IndexedDB store (lm_fake_detector/switches) kept every switched id of every session and was
     * read whole at the first board; over 600 rows the ones the prune drops are deleted from it (the oldest) */
    const deleted: string[] = [];
    const stored = Array.from({ length: 1000 }, (_v, i) => ({ k: 'srv::' + (i + 1), server: 'srv', wireId: i + 1, lastNick: 'B' + i, switches: 1, updatedAt: i + 1, history: [] }));
    const getAllReq: { result: unknown; onsuccess: (() => void) | null } = { result: stored, onsuccess: null };
    const db = { objectStoreNames: { contains: () => true }, transaction: () => ({ objectStore: () => ({ getAll: () => getAllReq, put() { }, delete(k: string) { deleted.push(k); } }) }) };
    const openReq: { result: unknown; onsuccess: (() => void) | null } = { result: db, onsuccess: null };
    const ictx = { console: { log() { }, warn() { } }, setTimeout: () => 1, clearTimeout() { }, localStorage: { getItem: () => null, setItem() { }, removeItem() { } },
        addEventListener() { }, indexedDB: { open: () => openReq } } as unknown as vm.Context & { window: unknown; LM: { ui: { recordFakeLeaderboard: (rows: unknown[], ws: string) => unknown } } };
    ictx.window = ictx;
    vm.createContext(ictx);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/ui/hud-logs.js')), ictx);
    ictx.LM.ui.recordFakeLeaderboard([{ nick: 'X', id: 5000, wireId: 5000, hasWireId: true }], 'wss://other');
    if (openReq.onsuccess) openReq.onsuccess();
    if (getAllReq.onsuccess) getAllReq.onsuccess();
    const oldest = deleted.slice().sort((a, b) => Number(a.split('::')[1]) - Number(b.split('::')[1]));
    check('bh21: fake detector store over 600 rows: the 400 oldest switched rows are deleted from IndexedDB at its first read (deleted ' +
        deleted.length + ': ' + oldest[0] + '..' + oldest[deleted.length - 1] + ')',
        deleted.length === 400 && oldest[0] === 'srv::1' && oldest[399] === 'srv::400');

    /* #146 LM-PERSIST-01/02: the localStorage cache mirrors the IndexedDB rows. A reload with both holding
     * the same record keeps its 2 switches (not 4); a switch seen before the rows are read is counted once
     * (3, not 6); a Clear while the store opens, or while its first read runs, never brings the deleted
     * history back, and a nick seen after the Clear starts fresh. */
    {
        type FakeE = { k: string; server: string; wireId: number; lastNick: string; switches: number; updatedAt: number; history: Array<{ nick: string; at: number }> };
        type Req = { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };
        const stored: FakeE = { k: 'srv::7', server: 'srv', wireId: 7, lastNick: 'Beta', switches: 2, updatedAt: 100,
            history: [{ nick: 'Alpha', at: 1 }, { nick: 'Gamma', at: 50 }, { nick: 'Beta', at: 100 }] };
        const env = () => {
            const st = { rows: [JSON.parse(JSON.stringify(stored)) as FakeE], clears: 0, reads: [] as Req[] };
            const store = {
                getAll() { const r: Req = { result: st.rows.map(x => JSON.parse(JSON.stringify(x))), onsuccess: null, onerror: null }; st.reads.push(r); return r; },
                put(e: FakeE) { st.rows = st.rows.filter(x => x.k !== e.k).concat([JSON.parse(JSON.stringify(e))]); },
                clear() { st.clears++; st.rows = []; return { onerror: null }; }, delete() { }
            };
            const txs: Array<{ oncomplete?: () => void }> = [];
            const db = { objectStoreNames: { contains: () => true }, transaction: () => {
                const tx: { objectStore: () => typeof store; oncomplete?: () => void } = { objectStore: () => store };
                txs.push(tx); return tx;
            } };
            const openReq: Req & { onupgradeneeded: unknown } = { result: db, onsuccess: null, onerror: null, onupgradeneeded: null };
            const ls = JSON.stringify([stored]);
            const c = { console: { log() { }, warn() { } }, setTimeout: () => 1, clearTimeout() { }, addEventListener() { },
                localStorage: { getItem: (k: string) => (k === 'lmFakeDetectorCache' ? ls : null), setItem() { }, removeItem() { } },
                indexedDB: { open: () => openReq } } as unknown as vm.Context & { window: unknown; LM: { ui: {
                    getFakeHistory(): FakeE[]; clearFakeHistory(): void; recordFakeLeaderboard(rows: unknown[], ws: string): unknown } } };
            c.window = c;
            vm.createContext(c);
            vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/ui/hud-logs.js')), c);
            const ui = c.LM.ui;
            return {
                st, ui,
                open() { if (openReq.onsuccess) openReq.onsuccess(); },
                read() {
                    txs.splice(0).forEach(tx => { if (tx.oncomplete) tx.oncomplete(); });
                    const r = st.reads.shift(); if (r && r.onsuccess) r.onsuccess();
                },
                see(nick: string) { ui.recordFakeLeaderboard([{ nick, id: 7, wireId: 7, hasWireId: true }], 'wss://srv'); },
                sw() { const h = ui.getFakeHistory(); return h.length ? h[0]!.switches + ':' + h[0]!.history.map(x => x.nick).join('>') : 'none'; }
            };
        };
        const a = env(); a.ui.getFakeHistory(); a.open(); a.read();
        const mirror = a.sw();
        const b = env(); b.see('Delta'); b.open(); b.read();
        const live = b.sw() + '/' + b.st.rows[0]!.switches;
        const c1 = env(); c1.ui.getFakeHistory(); c1.ui.clearFakeHistory(); c1.see('Delta'); c1.open(); c1.read();
        const clearOpen = c1.sw() + '/' + c1.st.clears + '/' + c1.st.rows.length;
        const c2 = env(); c2.ui.getFakeHistory(); c2.open(); c2.ui.clearFakeHistory(); c2.read();
        const clearRead = c2.sw() + '/' + c2.st.clears;
        check('#146 LM-PERSIST-01/02: fake detector reload keeps 2 switches (' + mirror + '), a switch seen before the read counts once (' + live +
            '), a Clear during the open (' + clearOpen + ') or the first read (' + clearRead + ') brings nothing back',
            mirror === '2:Alpha>Gamma>Beta' && live === '3:Alpha>Gamma>Beta>Delta/3' && clearOpen === 'none/1/0' && clearRead === 'none/1');
    }
}

/* RA-16-04: actual detector, transactional clear failure, stale callbacks and reload. */
{
    type E = { k: string; server: string; wireId: number; lastNick: string; switches: number; updatedAt: number; history: Array<{ nick: string; at: number }> };
    type R = { result?: unknown; onsuccess?: () => void; onerror?: () => void };
    type Tx = { oncomplete?: () => void; onabort?: () => void; onerror?: () => void; commit(): void; abort(): void; clearing: boolean; objectStore(): unknown };
    const old: E = { k: 'srv::7', server: 'srv', wireId: 7, lastNick: 'OLD', switches: 1, updatedAt: 100,
        history: [{ nick: 'old1', at: 1 }, { nick: 'OLD', at: 100 }] };
    const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
    const persisted = () => ({ rows: [copy(old)], ls: JSON.stringify([old]) as string | null });
    const env = (disk = persisted()) => {
        let now = 1000, refuse = false, tries = 0;
        const reads: R[] = [], clears: Tx[] = [];
        const db = { objectStoreNames: { contains: () => true }, transaction(_n: string, mode: string) {
            let ended = false; const writes: E[] = []; let clearReq: R | null = null;
            const tx: Tx = { clearing: false,
                objectStore() { return {
                    getAll() { const req: R = { result: copy(disk.rows) }; reads.push(req); return req; },
                    clear() { tries++; if (refuse) throw new Error('InvalidStateError'); tx.clearing = true; clears.push(tx); clearReq = {}; return clearReq; },
                    put(row: E) {
                        if (tx.clearing) writes.push(copy(row));
                        else disk.rows = disk.rows.filter(x => x.k !== row.k).concat([copy(row)]);
                        return {};
                    }, delete() { }
                }; },
                commit() { if (ended) return; if (clearReq?.onsuccess) clearReq.onsuccess(); if (ended) return; ended = true; if (tx.clearing) disk.rows = writes.slice(); if (tx.oncomplete) tx.oncomplete(); },
                abort() { if (ended) return; ended = true; if (tx.onabort) tx.onabort(); }
            };
            if (mode === 'readonly') tx.clearing = false;
            return tx;
        } };
        const opens: R[] = [];
        type Conn = typeof db & { onclose?: () => void; close(): void };
        const c = { console, Date: { now: () => now }, setTimeout: () => 1, clearTimeout() { }, addEventListener() { },
            indexedDB: { open: () => { const r: R = { result: Object.assign({}, db, { close() { } }) }; opens.push(r); return r; } }, localStorage: {
                getItem: (k: string) => k === 'lmFakeDetectorCache' ? disk.ls : null,
                setItem(k: string, v: string) { if (k === 'lmFakeDetectorCache') disk.ls = v; },
                removeItem(k: string) { if (k === 'lmFakeDetectorCache') disk.ls = null; }
            } } as unknown as vm.Context & { window: unknown; LM: { ui: {
                getFakeHistory(): E[]; clearFakeHistory(): void; recordFakeLeaderboard(rows: unknown[], ws: string): unknown } } };
        c.window = c; vm.createContext(c);
        vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/ui/hud-logs.js')), c);
        const u = c.LM.ui;
        return { disk, u, reads, clears, opened() { opens[opens.length - 1]?.onsuccess?.(); },
            disconnect() { (opens[opens.length - 1]?.result as Conn | undefined)?.onclose?.(); },
            refuse(v: boolean) { refuse = v; }, tries: () => tries, tick() { now += 2100; },
            deliver() { reads.splice(0).forEach(r => { if (r.onsuccess) r.onsuccess(); }); },
            see(nick: string) { now++; u.recordFakeLeaderboard([{ nick, id: 7, wireId: 7, hasWireId: true }], 'wss://srv'); },
            history() { return u.getFakeHistory().map(e => e.history.map(h => h.nick).join('>')).join(','); },
            pending() { return !!disk.ls && JSON.parse(disk.ls).clearPending === true; } };
    };
    const a = env(); a.u.getFakeHistory(); a.u.clearFakeHistory(); a.refuse(true); a.opened(); a.deliver();
    const noResurrection = a.history() === '' && a.pending(), bounded = a.tries() === 1;
    a.refuse(false); a.tick(); a.u.getFakeHistory(); a.clears[0]?.commit(); a.deliver();
    check('RA-16-04: refused deferred clear never reads deleted rows, retries after backoff and commits',
        noResurrection && bounded && a.tries() === 2 && a.history() === '' && a.disk.rows.length === 0 && !a.pending());
    const b = env(); b.u.getFakeHistory(); b.opened(); b.u.clearFakeHistory(); b.clears[0]?.abort(); b.deliver();
    b.see('freshA'); b.see('freshB');
    const abortKeepsIntent = b.pending() && b.history() === 'freshA>freshB' && b.disk.rows[0]?.lastNick === 'OLD';
    b.tick(); b.u.getFakeHistory(); b.see('freshC'); b.clears[1]?.commit();
    check('RA-16-04: asynchronous abort retains clear intent, stale read is ignored, post-clear switches replay after retry',
        abortKeepsIntent && b.history() === 'freshA>freshB>freshC' && b.disk.rows[0]?.lastNick === 'freshC' && !b.pending());
    const c = env(); c.u.getFakeHistory(); c.u.clearFakeHistory(); c.opened(); c.see('firstA'); c.see('firstB');
    c.u.clearFakeHistory(); c.see('secondA'); c.see('secondB'); c.clears[0]?.commit();
    const secondStillOwns = c.pending() && c.clears.length === 2;
    c.clears[1]?.commit();
    check('RA-16-04: earlier clear completion cannot release newer clear or restore its observations',
        secondStillOwns && c.history() === 'secondA>secondB' && c.disk.rows[0]?.lastNick === 'secondB' && !c.pending());
    const d = env(); d.u.getFakeHistory(); d.u.clearFakeHistory(); d.refuse(true); d.opened();
    const reload = env(d.disk); reload.u.getFakeHistory(); reload.opened(); reload.deliver();
    const blockedOnReload = reload.pending() && reload.history() === '';
    reload.clears[0]?.commit();
    check('RA-16-04: durable pending-clear mirror suppresses stale IndexedDB rows after reload',
        blockedOnReload && reload.history() === '' && reload.disk.rows.length === 0 && !reload.pending());
    const f = env(); f.u.getFakeHistory(); f.u.clearFakeHistory(); f.opened(); f.disconnect();
    f.u.getFakeHistory(); f.opened(); f.clears[0]?.commit();
    const reopenedOwnsClear = f.pending() && f.clears.length === 2;
    f.clears[1]?.commit();
    check('RA-16-04: connection close permits reopening and an old transaction cannot complete the new clear',
        reopenedOwnsClear && !f.pending() && f.disk.rows.length === 0 && f.history() === '');
    const e = env(); e.u.getFakeHistory(); e.opened(); e.deliver();
    check('RA-16-04 control: ordinary mirror and IndexedDB read keeps existing history once', e.history() === 'old1>OLD');
}

/* ---- 5c. #113: DataView packet-window bounds and viewport-transition food removal ---- */
{
    /* A2: sub-view DataView passes exact (buffer, byteOffset, byteLength) to both updateCells and _lmCellIdentityScan */
    const rawDisp = _lmReadSource(srcFile).replace(/\r\n/g, '\n');
    /* the opcode 16 method of the packet handler (packet-dispatcher.js _lmOp16) */
    const op16 = sourceAst.symbols(rawDisp, 'ogario.v4.js').members('_lmOp16');
    check('#113: opcode 16 sub-view method exists', op16.indexOf('_lmOp16(') === 0);
    {
        const op16With = vm.runInNewContext('(function(window){return ({' + op16 + '})._lmOp16;})') as (
            w: { LmByteReader: new (buf: ArrayBuffer, off: number, len: number) => Uint8Array }
        ) => (this: { _spawnTransitGate: boolean; _lmCellIdentity: Map<number, unknown>; updateCells: (b: Uint8Array, s: number) => boolean; _lmCellIdentityScan: (b: Uint8Array, s: number) => boolean; countPps: () => void }, d: DataView) => void;
        function PacketBuffer(this: unknown, buf: ArrayBuffer, off: number, len: number): Uint8Array {
            return new Uint8Array(buf, off, len);
        }
        let winOk = true;
        for (const gate of [false, true]) {
            const bytes = Uint8Array.from([99, 98, 16, 0, 0, 0, 0, 0, 0, 0, 0, 97]);
            const dv = new DataView(bytes.buffer, 2, 9);
            const calls: Array<[string, number[], number]> = [];
            const rec = {
                _spawnTransitGate: gate,
                _lmCellIdentity: new Map<number, unknown>(),
                updateCells(b: Uint8Array, s: number) { calls.push(['apply', Array.from(b), s]); return true; },
                _lmCellIdentityScan(b: Uint8Array, s: number) { calls.push(['identity', Array.from(b), s]); return true; },
                countPps() { }
            };
            op16With({ LmByteReader: PacketBuffer as unknown as new (buf: ArrayBuffer, off: number, len: number) => Uint8Array }).call(rec, dv);
            const expected = [gate ? 'identity' : 'apply', Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)), 1];
            if (JSON.stringify(calls) !== JSON.stringify([expected])) winOk = false;
        }
        check('#113: plain opcode-16 DataView forwards only byteOffset..byteLength window', winOk);
    }

    /* A3: viewport-transition fixture (center -> #1 follow removals & atomic truncation) */
    const center = [
        { id: 701, x: 10, y: 20, size: 12, food: true, color: [20, 40, 60] },
        { id: 702, x: 30, y: 40, size: 12, food: true, color: [60, 40, 20] }
    ];
    const next = [{ id: 703, x: 4200, y: 3800, size: 12, food: true, color: [80, 90, 100] }];
    const initial = world([], center, [], false);
    const move = world([], next, [701], false);
    const allGone = world([], [], [702], false);
    const ids = (): string => Object.keys(L.indexedCells).map(Number).sort((a, b) => a - b).join(',');
    const foodIds = (): string => Array.from(L.food, c => c.id).sort((a, b) => a - b).join(',');
    for (const pack of [(p: number[]) => p, compressed]) {
        const label = pack === compressed ? 'LZ4' : 'plain';
        reset(L, 'agario');
        feed(pack(initial));
        check('#113 ' + label + ': center snapshot', ids() === '701,702' && foodIds() === '701,702');
        feed(pack(move));
        check('#113 ' + label + ': departed pellet removed; overlap preserved', ids() === '702,703' && foodIds() === '702,703');
        feed(pack(allGone));
        check('#113 ' + label + ': only new viewport remains', ids() === '703' && foodIds() === '703');
        let atomOk = true;
        for (let cut = 1; cut < move.length; cut++) {
            reset(L, 'agario');
            feed(pack(initial));
            feed(pack(move.slice(0, cut)));
            if (ids() !== '701,702' || foodIds() !== '701,702') { atomOk = false; break; }
        }
        check('#113 ' + label + ': truncated transitions stay atomic', atomOk);
    }
}

/* ---- 6. bounded fuzz: mutated golden packets never throw, the world stays bounded ---- */
{
    let seed = 0x5eed1e55;
    const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; };
    const pool = AG.concat(EL, LEG, JIM.filter(p => p[0] === 16).slice(0, 40));
    let threw = 0, maxCells = 0, errs = 0;
    for (let it = 0; it < 3000; it++) {
        if (it % 300 === 0) { reset(L, ['agario', 'expandingland', 'private'][it / 300 % 3]); }
        const p = pool[(rnd() * pool.length) | 0].slice();
        const op = (rnd() * 5) | 0;
        if (op === 0) for (let k = 0; k < 1 + rnd() * 4; k++) p[1 + ((rnd() * (p.length - 1)) | 0)] ^= 1 << ((rnd() * 8) | 0);
        else if (op === 1) p.length = 1 + ((rnd() * (p.length - 1)) | 0);
        else if (op === 2) { p[1] = (rnd() * 256) | 0; p[2] = (rnd() * 256) | 0; }
        else if (op === 3) for (let k = 0; k < 8; k++) p.push((rnd() * 256) | 0);
        else p[p.length - 2] = (rnd() * 256) | 0;
        try { feed(rnd() < 0.3 ? compressed(p) : p); } catch { threw++; }
        maxCells = Math.max(maxCells, L.cells.length + L.food.length);
        errs += L.g.errors.length; L.g.errors.length = 0;
    }
    check('fuzz (3000 mutated packets, plain and compressed): nothing thrown out of handleMessage', threw === 0);
    check('fuzz: nothing logged as an error, the world bounded (' + maxCells + ' cells at most)', errs === 0 && maxCells < 5000);
}

/* ---- 7. cost on valid packets: the 979 world updates of jim.lm ----
 * An info line, no check: alone a median of 5 runs of 1 x 979 (a second); the comparison with --old
 * the median of 15 runs of 4 x 979 after 5 warm-up runs, as before (~6 s in the stub world) */
const RUNS = oldFile ? 15 : 5, PER = oldFile ? 4 : 1, WARM = oldFile ? 5 : 1;
function timeIt(LL: MalformedClient): number {
    const pk = JIM.filter(p => p[0] === 16).map(view);
    const once = () => { reset(LL, 'private'); for (const d of pk) LL.handleMessage(d); };
    for (let i = 0; i < WARM; i++) once();
    const t: number[] = [];
    for (let r = 0; r < RUNS; r++) {
        const t0 = process.hrtime.bigint();
        for (let i = 0; i < PER; i++) once();
        t.push(Number(process.hrtime.bigint() - t0) / 1e6 / (PER * pk.length));
    }
    t.sort((a, b) => a - b);
    return t[RUNS >> 1];
}
{
    const us = timeIt(L) * 1000;
    console.log('info valid packets: ' + us.toFixed(2) + ' us per world update (median of ' + RUNS + ' runs of ' + PER + ' x ' + JIM.filter(p => p[0] === 16).length + ')');
    if (oldFile) {
        const O = client(_lmReadSource(oldFile));
        const usOld = timeIt(O) * 1000, usNew = timeIt(L) * 1000;
        console.log('info --old ' + path.basename(oldFile) + ': ' + usOld.toFixed(2) + ' us, this version ' + usNew.toFixed(2) + ' us (' + ((usNew / usOld - 1) * 100).toFixed(1) + '%)');
    }
}

/* ---- 8. #116: a passive Full Map tile's world delta stream (the real Spect unit of spect.js) ----
 * spect.js with its engine/spect/*.js files (play.html's order), the byte reader, the world reader,
 * the opcode readers, mb-observations.js and mb-feed-match.js in a vm; a stand-in socket and cell
 * class. World updates are deltas: one lost (refused, undecodable, a fault while applied) left its
 * removals undone for good (the next good update reset the run of bad ones; only three in a row
 * renewed the socket). Now the tile's socket is quarantined at the first one: nothing of it is
 * applied or counted as coverage, its close event flushes it and the backoff reconnects. */
interface FmCell { id: number; spectator: number; removed: boolean; x: number; targetX: number; _cellsIdx?: number; _lmGen?: number | undefined; _lmRawId?: number; removeCell(): void }
interface FmSocket { readyState: number; OPEN: number; closed: number; onclose?: () => void; onmessage?: (m: { data: unknown }) => void; close(): void; send(): void }
interface FmTile {
    number: number; tile: number | null; player: boolean; socket: FmSocket | null; connectionGeneration: number; integrity: boolean;
    mapOffsetFixed: boolean; _lmSameFrame: boolean; _lmOri: string; protocolKey: number; _openedAt: number; _lmServerType: string | null;
    _lmBadRun: number; _lmBadUpdates: number; _lmWorldAt: number; _lmTQShut: unknown; _reconnectAttempts: number; _lmMsgRx: number;
    onmessage(m: { data: unknown }): void; _lmBadWorldUpdate(reason?: string): void; _lmTileQuarantined(): boolean;
    _lmFeedOk(): boolean; _lmFresh(now?: number): boolean; _lmCoverageOk(now?: number): boolean;
    connect(): void; _lmTileTick(now?: number): void;
}
interface FmCtx {
    legendmod: { cells: FmCell[]; indexedCells: Record<string, FmCell> };
    spects: FmTile[]; lmSpecMode: string; _timers: { fn: () => void; ms: number }[]; _sockets: FmSocket[]; _warns: string[]; _errs: string[];
    _lookKnown: unknown[]; _lookThrow: boolean; MessageChannel: unknown; _ports: { onmessage: (() => void) | null }[];
    lmObsIds(n: number): Map<number, FmCell> | null;
    lmFmFaultSnapshot(): { kind: string; source: number }[];
    lmFmInspectLiveIndexes(limit?: number): { kind: string; source: number }[];
    _lmMbFeeds(c: Partial<FmCell>): boolean; _lmMbFeed: boolean[]; _lmMbTile: boolean[]; _lmMbSrcGen: (number | undefined)[];
}
/* the async pass of the multibox probes below (bhmb 4: a unit removed during its own inflate), run at the end */
let fmInflateProbe: () => Promise<void> = () => Promise.resolve();
{
    const R = (rel: string): string => fs.readFileSync(path.join(_root, rel), 'utf8');
    const fmEnv = (): FmCtx => {
        const ctx = {
            console: { log() { }, warn(...a: unknown[]) { ctx._warns.push(a.join(' ')); }, error(...a: unknown[]) { ctx._errs.push(a.join(' ')); } },
            _warns: [] as string[], _errs: [] as string[], _timers: [] as { fn: () => void; ms: number }[], _sockets: [] as FmSocket[], _ports: [] as { onmessage: (() => void) | null }[],
            Math, Date, Number, Object, Array, Map, Set, WeakMap, JSON, String, Boolean, Error, RangeError, TypeError, Uint8Array, DataView, ArrayBuffer, Int32Array,
            escape, decodeURIComponent, isFinite, performance: { now: () => Date.now() },
            setTimeout(fn: () => void, ms: number) { ctx._timers.push({ fn, ms }); return ctx._timers.length; }, clearTimeout() { }, setInterval() { return 0; }, clearInterval() { },
            WebSocket: { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 },
            createLegendWebSocket(): FmSocket {
                const so: FmSocket = { readyState: 1, OPEN: 1, closed: 0, close() { this.closed++; if (this.readyState < 2) this.readyState = 2; }, send() { } };
                ctx._sockets.push(so);
                return so;
            },
            /* the tile queue's port: its slices run when the test says (Spect._lmTQRun) */
            MessageChannel: function (this: { port1: { onmessage: (() => void) | null }; port2: { postMessage(): void } }) { this.port1 = { onmessage: null }; this.port2 = { postMessage() { } }; ctx._ports.push(this.port1); }
        } as unknown as FmCtx & Record<string, unknown>;
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(sourcePaths.readStateTable(), ctx);
        testHelpers.loadActionPolicy(ctx);
        vm.runInContext([
            'var spects = window.spects = [];',
            'var defaultmapsettings = window.defaultmapsettings = { shortMass: false, virMassShots: false };',
            'var defaultSettings = window.defaultSettings = { foodColor: "#fff" };',
            'var application = window.application = { teamPlayers: [] }, profiles = window.profiles = [], toastr = window.toastr = { warning() {} };',
            'window.master = { clientVersion: 1, protocolVersion: 22 };',
            'var lmNetTick = window.lmNetTick = { add() {}, remove() {} };',
            'window.lmCounters = { inc() {} };',
            'function Cell(id, x, y, size, color, isFood, isVirus) { this.id = id; this.x = x; this.y = y; this.size = size; this.color = color; this.isFood = isFood; this.isVirus = isVirus; this.removed = false; }',
            'Cell.prototype.removeCell = function () { if (this.removed) return; this.removed = true; var L = window.legendmod, i = L.cells.indexOf(this); if (i >= 0) L.cells.splice(i, 1); if (L.indexedCells[this.id] === this) delete L.indexedCells[this.id]; lmObsUntrack(this); };',
            'window.legendmod1 = Cell;',
            'var legendmod = window.legendmod = { ws: "wss://x", serverType: "agario", integrity: true, cells: [], indexedCells: {}, foodMulti: [], viruses: [], removedCells: [], playerCellsMulti: [], fbOnline: [], cellcolors: {}, gameMode: ":ffa", mapOffsetFixed: true, vanillaskins() {}, rgb2Hex(r, g, b) { return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1); } }, ogario = legendmod;',
            'function _lmFoodFeeds() { return false; } function lmFoodAdd() {} function lmFoodTouch() {} function lmMbWorldPacket() {}',
            'function lmUnitCellId(id, n) { return id + n * 4294967296; }',
            /* the look of a record: which known cell it was put with (#116 D1), or a fault while applied (A3) */
            'window._lookKnown = []; window._lookThrow = false;',
            'function lmMbLookPut(n, g, idColour, name, color, team, known) { if (window._lookThrow) { window._lookThrow = false; throw new Error("look fault"); } window._lookKnown.push(known); return null; }',
            'function lmMbRawNote() {}'
        ].join('\n'), ctx);
        for (const rel of ['LMexpress/engine/core/world/byte-reader.js', 'LMexpress/engine/core/protocols/world-reader.js', 'LMexpress/engine/core/protocols/opcode-readers.js',
            'LMexpress/engine/core/multibox/mb-observations.js', 'LMexpress/engine/core/multibox/mb-feed-match.js',
            /* the world record steps spect.js shares with the main connection (#253 WE-01) */
            'LMexpress/engine/core/world/cell-index.js']) vm.runInContext(R(rel), ctx, { filename: rel });
        vm.runInContext('var _lmMbTile = [], _lmMbSrcGen = [];', ctx);
        /* LM's walker and layouts (agar-world-updates.js): the one walk Spect.updateCells calls */
        const awu = R('LMexpress/engine/core/world/agar-world-updates.js');
        const lay = awu.slice(awu.indexOf('_lmWuLay: {'), awu.indexOf('},', awu.indexOf('sigmally:')) + 1).replace('_lmWuLay:', 'legendmod._lmWuLay =');
        vm.runInContext(lay + ';\nlegendmod._lmWorldWalk = function (v, o, onRec, lay) { return lmWalkWorldLayout(v, o, onRec, lay || this._lmWuLay.agar); };', ctx);
        for (const f of sourcePaths.spectUnitFiles()) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
        return ctx;
    };
    /* an opcode 16 message: eats, records (id x y size flags [rgb] [name]), id 0, removals */
    const wu16 = (o: { recs?: { id: number; x: number; rgb?: number[]; name?: string }[]; removes?: number[]; eats?: [number, number][] }): number[] => {
        const b: number[] = [16];
        const u16 = (v: number) => b.push(v & 255, (v >> 8) & 255), u32 = (v: number) => b.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255);
        u16((o.eats || []).length);
        for (const e of o.eats || []) { u32(e[0]); u32(e[1]); }
        for (const r of o.recs || []) {
            u32(r.id); u32(r.x); u32(100); u16(60);
            b.push((r.rgb ? 2 : 0) | (r.name !== undefined ? 8 : 0));
            if (r.rgb) b.push(...r.rgb);
            if (r.name !== undefined) { for (const ch of r.name) b.push(ch.charCodeAt(0)); b.push(0); }
        }
        u32(0);
        u16((o.removes || []).length); for (const id of o.removes || []) u32(id);
        return b;
    };
    const msg = (bytes: number[]) => ({ data: new Uint8Array(bytes).buffer });
    const cam17 = () => { const b = new ArrayBuffer(13), d = new DataView(b); d.setUint8(0, 17); d.setFloat32(9, 0.3, true); return { data: b }; };
    const mk = (ctx: FmCtx, o: { tile?: number | null; player?: boolean; integrity?: boolean }): FmTile => {
        const t = vm.runInContext('(function (o) { var s = new Spect(o); spects.push(s); return s; })', ctx)({ tile: o.tile === undefined ? 3 : o.tile, staticX: 0, staticY: 0, player: !!o.player }) as FmTile;
        Object.assign(t, { integrity: o.integrity !== false, mapOffsetFixed: true, _lmSameFrame: true, _lmOri: 'VERIFIED', protocolKey: 0, _openedAt: Date.now() });
        return t;
    };
    const cut = (b: number[]) => b.slice(0, b.length - 1);
    const of = (ctx: FmCtx, t: FmTile, raw: number): FmCell | undefined => ctx.legendmod.indexedCells['' + (raw + t.number * 4294967296)];

    /* A1 / A2: one lost removal, then 1000 good deltas on the same socket */
    {
        const ctx = fmEnv(), t = mk(ctx, {}), s = t.socket!;
        t.onmessage(msg(wu16({ recs: [{ id: 100, x: 10, rgb: [200, 10, 10], name: 'X' }, { id: 200, x: 500, rgb: [10, 200, 10], name: 'Y' }] })));
        t.onmessage(cam17());
        const x = of(ctx, t, 100)!, y = of(ctx, t, 200)!, live = !!x && !!y && t._lmFresh() && t._lmFeedOk();
        /* the reproduction of the issue: before #116 this kept X (badRun 1, then 0) with no renewal */
        t.onmessage(msg(cut(wu16({ removes: [100] }))));
        const latched = s.closed === 1 && t._lmTileQuarantined() && t._lmWorldAt === 0 && !t._lmFeedOk() && !t._lmFresh() && !t._lmCoverageOk();
        for (let i = 0; i < 1000; i++) t.onmessage(msg(wu16({ recs: [{ id: 200, x: 600 + i }] })));
        t.onmessage(cam17());
        t._lmBadWorldUpdate('repeated fault');
        check('#116 A1/A2: one refused world delta renews the passive tile at once (1 close), its socket latched, no coverage, feed or freshness; 1000 good deltas after it apply nothing, a second fault closes nothing more',
            live && latched && s.closed === 1 && y.targetX === 500 && t._lmTileQuarantined() && !t._lmFresh() && !t._lmFeedOk() && ctx._warns.length === 1);
        const faults = ctx.lmFmFaultSnapshot();
        check('#116 B1: the gap is one delta-gap entry of the fault ring (source number, no bytes or names)', faults.length === 1 && faults[0].kind === 'delta-gap' && faults[0].source === t.number);
        /* its close event: onclose flushes the tile's world (X with it), the backoff reconnects a new generation */
        const gen = t.connectionGeneration;
        s.readyState = 3; s.onclose!();
        const flushed = !of(ctx, t, 100) && x.removed && !ctx.legendmod.cells.some((c) => c.spectator === t.number) && t._lmTQShut === null && t._reconnectAttempts === 1;
        ctx.lmSpecMode = 'full';
        ctx._timers.pop()!.fn();
        Object.assign(t, { mapOffsetFixed: true, _lmSameFrame: true, _lmOri: 'VERIFIED', protocolKey: 0 });
        t.onmessage(msg(wu16({ recs: [{ id: 300, x: 10, rgb: [1, 2, 3], name: 'Z' }] })));
        t.onmessage(cam17());
        check('#116 A1: the close event flushes the tile (X gone from the world and its index), the backoff counts it and a new generation applies its own deltas',
            flushed && t.connectionGeneration > gen && t.socket === ctx._sockets[1] && !t._lmTileQuarantined() && !!of(ctx, t, 300) && t._lmFresh());
        /* B5: the on-demand index check finds the new generation's world whole, and reports (without
         * repairing) a cell its global index lost */
        ctx.legendmod.cells.forEach((c, i) => { c._cellsIdx = i; });
        const whole = ctx.lmFmInspectLiveIndexes().length === 0, z = of(ctx, t, 300)!;
        delete ctx.legendmod.indexedCells['' + z.id];
        const lost = ctx.lmFmInspectLiveIndexes().map((p) => p.kind).join();
        ctx.legendmod.indexedCells['' + z.id] = z;
        check('#116 B5: lmFmInspectLiveIndexes: no problem in the world of the renewed tile; a cell missing from LM.indexedCells is reported, not repaired',
            whole && lost === 'global-index' && ctx.legendmod.cells.includes(z));
        /* #134 LM-B13: an observation of the earlier socket, a NaN position, a pooled live cell and a
         * live cell in the removal fades are each reported once; the world put back reports none */
        const kinds = (): string => ctx.lmFmInspectLiveIndexes().map((p) => p.kind).join();
        const zGen = z._lmGen;
        z._lmGen = gen; const stale = kinds(); z._lmGen = zGen;
        const zx = z.x; z.x = NaN; const geom = kinds(); z.x = zx;
        const tp = t as unknown as { _lmFoodPool?: FmCell[] | undefined }, zPool = tp._lmFoodPool;
        tp._lmFoodPool = [z]; const pooledK = kinds(); tp._lmFoodPool = zPool;
        const rc = (ctx.legendmod as unknown as { removedCells: FmCell[] }).removedCells;
        rc.push(z); const fadeK = kinds(); rc.length = 0;
        check('#134 LM-B13: lmFmInspectLiveIndexes reports a stale generation, a non-finite geometry, a pooled live cell and a live cell in the removal fades (' + [stale, geom, pooledK, fadeK].join('|') + ')',
            stale === 'stale-generation' && geom === 'bad-geometry' && pooledK === 'pooled-live' && fadeK === 'fading-live' && kinds() === '');
        /* #134 LM-B13 follow-up: source-only orphan food (tracked in source set/raw map, absent from foodMulti & indexedCells) is detected;
         * legal source-specific pellets in foodMulti + sourceSet + indexedCells report none */
        {
            const legalPellet = { id: 9801, x: 10, y: 20, size: 10, targetX: 10, targetY: 20, targetSize: 10, isFood: true, spectator: t.number, _lmRawId: 9801, _lmGen: t.connectionGeneration, removed: false } as unknown as FmCell & { _lmRawId: number; _lmObsSet?: unknown };
            const fm = (ctx.legendmod as unknown as { foodMulti: FmCell[] }).foodMulti;
            fm.push(legalPellet);
            ctx.legendmod.indexedCells['9801'] = legalPellet;
            const obsTrack = vm.runInContext('lmObsTrack', ctx) as (c: unknown, s: number) => void;
            const obsUntrack = vm.runInContext('lmObsUntrack', ctx) as (c: unknown) => void;
            obsTrack(legalPellet, t.number);
            const legalOk = ctx.lmFmInspectLiveIndexes().length === 0;
            const orphanFood = { id: 9802, x: 10, y: 20, size: 10, targetX: 10, targetY: 20, targetSize: 10, isFood: true, spectator: t.number, _lmRawId: 9802, _lmGen: t.connectionGeneration, removed: false } as unknown as FmCell & { _lmRawId: number };
            obsTrack(orphanFood, t.number);
            const orphanKinds = ctx.lmFmInspectLiveIndexes().map((p) => p.kind);
            const orphanOk = orphanKinds.indexOf('source-set') >= 0 && orphanKinds.indexOf('global-index') >= 0;
            obsUntrack(orphanFood);
            obsUntrack(legalPellet);
            delete ctx.legendmod.indexedCells['9801'];
            fm.pop();
            check('#134 LM-B13 follow-up: source-only orphan food reported while legal source pellet passes (' + orphanKinds.join('|') + ')', legalOk && orphanOk);
        }
        /* A5 / #134 LM-B25: a leaked observation of an earlier socket under the same number draws nothing,
         * regardless of whether it came from a passive tile or a playing unit */
        ctx._lmMbFeed[t.number] = true; ctx._lmMbTile[t.number] = true; ctx._lmMbSrcGen[t.number] = t.connectionGeneration;
        check('#116 A5 / #134 LM-B25: current-gen observation feeds for both tile and unit; stale-gen observation is rejected for both',
            ctx._lmMbFeeds(of(ctx, t, 300)!) && !ctx._lmMbFeeds({ spectator: t.number, _lmGen: gen }) && !ctx._lmMbFeeds({ spectator: t.number }) &&
            ctx._lmMbFeeds({ spectator: 0 }) && (ctx._lmMbTile[t.number] = false, !ctx._lmMbFeeds({ spectator: t.number, _lmGen: gen }) && ctx._lmMbFeeds({ spectator: t.number, _lmGen: t.connectionGeneration })));
    }
    /* #126 (owner decision): an eat on a Full Map tile or a P2-P6 unit bulges the eater's drawn copy
     * through the main Liquid owner (LM.liquidEat), only while Liquid runs; a throwing look
     * never fails the packet */
    {
        const ctx = fmEnv(), t = mk(ctx, {});
        const L = ctx.legendmod as FmCtx['legendmod'] & { _lmLqRt?: object | null; liquidEat?: (...a: unknown[]) => void };
        const seen: unknown[][] = [];
        t.onmessage(msg(wu16({ recs: [{ id: 100, x: 10, rgb: [200, 10, 10], name: 'X' }, { id: 200, x: 30, rgb: [10, 200, 10], name: 'Y' }, { id: 300, x: 60, rgb: [9, 9, 200], name: 'Z' }] })));
        const x = of(ctx, t, 100)!, y = of(ctx, t, 200)!;
        L._lmLqRt = null; L.liquidEat = (...a: unknown[]) => { seen.push(a); };
        t.onmessage(msg(wu16({ eats: [[100, 300]] })));
        const off = seen.length;
        L._lmLqRt = {};
        t.onmessage(msg(wu16({ eats: [[100, 200]] })));
        const got = seen.length === 1 && seen[0][0] === x && seen[0][1] === y && seen[0][5] === false;
        L.liquidEat = () => { throw new Error('look'); };
        t.onmessage(msg(wu16({ recs: [{ id: 400, x: 90 }] })));
        t.onmessage(msg(wu16({ eats: [[100, 400]] })));
        check('#126: a spectator eat gives the drawn eater the Liquid eat (none while Liquid is off); a throwing look keeps the packet',
            off === 0 && got && y.removed && !of(ctx, t, 400) && t.socket!.closed === 0 && !t._lmTileQuarantined());
        L._lmLqRt = null;
    }
    /* #126 A10, A25: a unit's or tile's world update opens its accepted motion with its own source,
     * socket generation and unit, stages the accepted (transformed) position of a record whose cell
     * holds a slot, and publishes them only at its commit; a fault while it is applied drops them */
    {
        const ctx = fmEnv(), t = mk(ctx, { player: true });
        const L = ctx.legendmod as FmCtx['legendmod'] & { _lmLqRt?: object | null };
        t.onmessage(msg(wu16({ recs: [{ id: 100, x: 10, rgb: [200, 10, 10], name: 'X' }, { id: 200, x: 30, rgb: [10, 200, 10], name: 'Y' }] })));
        const x = of(ctx, t, 100)!, y = of(ctx, t, 200)!;
        const log: string[] = [];
        const lq = { mtk: 0 };
        Object.assign(L, {
            _lmLqRt: lq,
            liquidMotionOpen(src: number, gen: number, at: number, sp: unknown) { lq.mtk = 5; log.push('open:' + (src === t.number) + ':' + (gen === t.connectionGeneration) + ':' + (at > 0) + ':' + (sp === t)); return 5; },
            liquidMotionStage(tok: number, _s: unknown, c: FmCell, xx: number) { log.push('stage:' + tok + ':' + (c === x) + ':' + (xx === c.targetX)); },
            liquidMotionCommit(src: number, gen: number, sp: unknown) { log.push('commit:' + (src === t.number) + ':' + (gen === t.connectionGeneration) + ':' + (sp === t)); lq.mtk = 0; return 1; },
            liquidMotionDrop(tok: number) { if (tok && lq.mtk === tok) { lq.mtk = 0; log.push('drop:' + tok); } }
        });
        (x as FmCell & { _lmLq?: object })._lmLq = {};
        t.onmessage(msg(wu16({ recs: [{ id: 100, x: 20 }, { id: 200, x: 40 }] })));
        (y as FmCell & { removeCell: () => void }).removeCell = () => { throw new Error('injected removal fault'); };
        /* (the fault is counted and dropped by the message guard or thrown: either way not committed) */
        try { t.onmessage(msg(wu16({ recs: [{ id: 100, x: 25 }], removes: [200] }))); } catch (e) { void e; }
        const want = ['open:true:true:true:true', 'stage:5:true:true', 'commit:true:true:true', 'open:true:true:true:true', 'stage:5:true:true', 'drop:5'];
        check('#126 A10: a unit\'s world update stages a slot\'s accepted position with its own source and generation, publishes it at its commit after the calibration, and a faulted one drops it (' + log.join(' ') + ')',
            log.join() === want.join());
        L._lmLqRt = null;
    }
    /* A2: the tile queue on, the close event late: [bad A, good A, good B, good A] */
    {
        const ctx = fmEnv(), a = mk(ctx, {}), b = mk(ctx, { tile: 4 });
        const Sp = vm.runInContext('Spect', ctx) as { LM_TILE_Q_MS: number; _lmTQ: { dropped: number }; _lmTQRun(): void };
        Sp.LM_TILE_Q_MS = 2;
        const sa = a.socket!, sb = b.socket!;
        sa.onmessage!(msg(wu16({ recs: [{ id: 100, x: 10 }] }))); sb.onmessage!(msg(wu16({ recs: [{ id: 100, x: 10 }] })));
        Sp._lmTQRun();
        const d0 = Sp._lmTQ.dropped;
        sa.onmessage!(msg(cut(wu16({ removes: [100] })))); sa.onmessage!(msg(wu16({ recs: [{ id: 100, x: 20 }] })));
        sb.onmessage!(msg(wu16({ recs: [{ id: 100, x: 30 }] }))); sa.onmessage!(msg(wu16({ recs: [{ id: 100, x: 40 }] })));
        Sp._lmTQRun();
        sa.onmessage!(msg(wu16({ recs: [{ id: 100, x: 50 }] })));
        check('#116 A2: queued after the lost delta, tile A\'s messages are dropped (also one queued after the latch), tile B\'s applied once',
            sa.closed === 1 && sb.closed === 0 && of(ctx, a, 100)!.targetX === 10 && of(ctx, b, 100)!.targetX === 30 && Sp._lmTQ.dropped - d0 === 3 && !b._lmTileQuarantined());
    }
    /* the other connections keep their policy: an in-game spectator renews at the third refused delta
     * in a row, a playing unit never, a tile on a layout this parser does not read (legacy) never */
    {
        const ctx = fmEnv(), sp = mk(ctx, { tile: null }), unit = mk(ctx, { tile: null, player: true }), leg = mk(ctx, { integrity: false });
        const bad = msg(cut(wu16({ removes: [1] })));
        sp.onmessage(bad); sp.onmessage(bad);
        const two = sp.socket!.closed;
        sp.onmessage(bad);
        for (let i = 0; i < 5; i++) { unit.onmessage(bad); leg.onmessage(bad); }
        check('#116 A1: in-game spectator renewed at the third refused delta in a row (as before), playing unit and legacy-layout tile not at all',
            two === 0 && sp.socket!.closed === 1 && unit.socket!.closed === 0 && leg.socket!.closed === 0 && !sp._lmTileQuarantined() && !leg._lmTileQuarantined());
    }
    /* A3: a fault while a delta is applied, and bytes that are no packet, quarantine the tile (the
     * error stays inside onmessage's boundary); D1 / A4: the known cell of a record and of a removal */
    {
        const ctx = fmEnv(), t = mk(ctx, {}), t2 = mk(ctx, { tile: 4 });
        t.onmessage(msg(wu16({ recs: [{ id: 100, x: 10, rgb: [200, 10, 10], name: 'X' }] })));
        const x = of(ctx, t, 100)!;
        ctx._lookKnown.length = 0;
        t.onmessage(msg(wu16({ recs: [{ id: 100, x: 11, rgb: [200, 10, 10], name: 'X' }] })));
        t.onmessage(msg(wu16({ recs: [{ id: 100, x: 12, rgb: [200, 10, 10] }] })));
        check('#116 D1: a record with its colour and its name puts the look with its known cell (as a colour-only one), not as a new cell',
            ctx._lookKnown.length === 2 && ctx._lookKnown[0] === x && ctx._lookKnown[1] === x);
        /* a stale raw-map entry (another source's object under this raw id) is not this tile's cell */
        const ids = ctx.lmObsIds(t.number)!;
        let foreignRemoved = 0;
        ids.set(100, { id: 100 + 9 * 4294967296, spectator: 9, removed: false, x: 0, targetX: 0, _lmGen: t.connectionGeneration, _lmRawId: 100, removeCell() { foreignRemoved++; } });
        t.onmessage(msg(wu16({ removes: [100] })));
        check('#116 A4: a removal finds only this socket\'s observation (a stale raw-map entry of another object is dropped, never removed)',
            foreignRemoved === 0 && x.removed && !of(ctx, t, 100) && !ids.has(100));
        ctx._lookThrow = true;
        t.onmessage(msg(wu16({ recs: [{ id: 101, x: 10, rgb: [9, 9, 9], name: 'W' }] })));
        t2.onmessage({ data: 'text' });
        check('#116 A3: a fault while a delta is applied and an unreadable payload each renew their tile once (reported, nothing thrown)',
            t._lmTileQuarantined() && t.socket!.closed === 1 && t2._lmTileQuarantined() && t2.socket!.closed === 1 && ctx._errs.length === 2 &&
            ctx.lmFmFaultSnapshot().map((f) => f.kind).join() === 'delta-apply-fault,delta-gap,delta-gap');
    }
    /* #119: the same fault on a connection that keeps its socket (an in-game spectator, a playing
     * unit): the delta's removals are applied before its error goes on, the socket stays */
    {
        const out: string[] = [];
        for (const o of [{ tile: null }, { tile: null, player: true }]) {
            const ctx = fmEnv(), t = mk(ctx, o);
            t.onmessage(msg(wu16({ recs: [{ id: 100, x: 10, rgb: [200, 10, 10], name: 'X' }, { id: 200, x: 20, rgb: [10, 200, 10], name: 'Y' }] })));
            const x = of(ctx, t, 100)!, worldAt = t._lmWorldAt;
            ctx._lookThrow = true;
            t.onmessage(msg(wu16({ recs: [{ id: 101, x: 10, rgb: [9, 9, 9], name: 'W' }], removes: [100] })));
            const kept = x.removed && !of(ctx, t, 100) && !ctx.legendmod.cells.includes(x) && t.socket!.closed === 0 && !t._lmTileQuarantined() && ctx._errs.length === 1 && t._lmWorldAt === worldAt;
            t.onmessage(msg(wu16({ recs: [{ id: 200, x: 30 }] })));
            out.push((kept ? 1 : 0) + '' + (of(ctx, t, 200)!.targetX === 30 && t._lmWorldAt > 0 ? 1 : 0));
        }
        check('#119: a fault while a delta is applied on an in-game spectator and a playing unit still applies its removals, keeps the socket, is not counted as applied, and the next delta goes on (' + out.join() + ')',
            out.join() === '11,11');
    }
    /* fzspect: opcode 241 without a server version after the protocol key, on a keyed (agar.io) unit,
     * passive tile and follow view: generateClientKey returns null without a throw and the socket sat
     * silent (no key: sendMessage sends nothing, no spawn or spectate); it is closed now for the normal
     * reconnect, as on the main connection. With a version the key is made and the socket stays; a
     * socket without the cipher (Expanding Land, private servers) needs no key. */
    {
        type KeyTile = FmTile & { clientKey: number | null; _lmFollow?: object };
        const out: string[] = [];
        const roles: { tile?: number | null; player?: boolean; follow?: boolean }[] = [{ tile: null, player: true }, {}, { tile: null, follow: true }];
        const key241 = (o: { tile?: number | null; player?: boolean; follow?: boolean }, integrity: boolean, pkt: number[]): string => {
            const ctx = fmEnv(), t = mk(ctx, { tile: o.tile === undefined ? 3 : o.tile, player: !!o.player, integrity }) as KeyTile;
            if (o.follow) t._lmFollow = { key: 'k', idx: 0 };
            vm.runInContext('function lmGenerateClientKey() { return 4321; }', ctx);
            Object.assign(t, { ws: 'wss://live-arena-x.agar.io:443', clientVersion: 1, clientKey: null });
            t.onmessage(msg(pkt));
            return t.socket!.closed + ':' + t.clientKey;
        };
        for (const o of roles) out.push(key241(o, true, [241, 7, 0, 0, 0]) + '|' + key241(o, true, [241, 7, 0, 0, 0, 49, 46, 48]) + '|' + key241(o, false, [241, 7, 0, 0, 0]));
        check('fzspect: opcode 241 without a server version on a keyed unit, tile and follow view closes the socket (no silent socket without a client key); with one the key is made, without the cipher nothing closes (' + out.join() + ')',
            out.join() === '1:null|0:4321|0:null,1:null|0:4321|0:null,1:null|0:4321|0:null');
    }
    /* fzspect: an opcode 64 border whose span is finite but whose centre overflows (top -1e308, bottom
     * -9.7e307: top + bottom is -Infinity) fixed the frame at an infinite offset (mapOffsetY, the camera
     * and every cell's y Infinity); it is refused (counted) as any invalid border, through the packet
     * and setMapOffset, and the next whole border fixes the frame */
    {
        type BorderTile = FmTile & { mapOffsetY: number; viewY: number; _lmDecodeErrors?: number; setMapOffset(l: number, t: number, r: number, b: number): void };
        const b64 = (l: number, t: number, r: number, b: number): number[] => { const d = new DataView(new ArrayBuffer(33)); d.setUint8(0, 64); [l, t, r, b].forEach((v, i) => d.setFloat64(1 + 8 * i, v, true)); return [...new Uint8Array(d.buffer)]; };
        const ctx = fmEnv(), t = mk(ctx, { integrity: false }) as BorderTile, t2 = mk(ctx, { tile: 4, integrity: false }) as BorderTile;
        /* the sends of the frame's spectate step: not what is checked here */
        vm.runInContext('function lmSendCipherSequence() { return true; }', ctx);
        t.mapOffsetFixed = false; t2.mapOffsetFixed = false;
        const y0 = t.mapOffsetY, v0 = t.viewY;
        t.onmessage(msg(b64(-7071, -1e308, 7071, -9.7e307)));
        t2.setMapOffset(-1e308, -7071, -9.7e307, 7071);
        const refused = !t.mapOffsetFixed && !t2.mapOffsetFixed && t._lmDecodeErrors === 1 && t.mapOffsetY === y0 && t.viewY === v0;
        t.onmessage(msg(b64(-7071, -7071, 7071, 7071)));
        check('fzspect: an opcode 64 border whose centre overflows is refused (no frame at an infinite offset), the next whole one is taken (' + refused + ' ' + t.mapOffsetFixed + ' ' + t.mapOffsetY + ')',
            refused && t.mapOffsetFixed && t.mapOffsetY === 0 && t.viewY === 0 && t._lmDecodeErrors === 1);
    }
    /* FM-Q400 (owner report 2026-12-12, spectating the whole map with Full Map: cells came and
     * went): a tile whose world updates wait in the tile queue (the page busy, its server still
     * sending) is behind, not stalled. Its applied stamp is 520 ms behind the main socket's (over
     * LM_SRC_STALE_MS, under the queue's 1 s shed): it still contributes, so the hide step keeps its
     * cells (_lmMbFeeds); a tile with nothing received for as long is stale as before; once drained
     * nothing waits; an old generation's queued messages say nothing; past LM_MB_STALL_MS of applied
     * age it stops (the bound stays). On the old source the busy tile was stale: its cells hidden. */
    {
        const ctx = fmEnv();
        /* the dead main view's hold as its owner reads it (mb-players.js lmMbMainHeld: the flag only, #266
         * FX-MB-05); mb-ghosts' lmSrcMainFresh calls it unguarded. No unit here holds it. */
        vm.runInContext('function lmMbMainHeld() { return !!window.mainPlayerDeadMbActive; }', ctx);
        vm.runInContext(R('LMexpress/engine/core/multibox/mb-ghosts.js'), ctx, { filename: 'mb-ghosts.js' });
        let clock = 100000;
        class FakeDate extends Date { static override now(): number { return clock; } }
        Object.assign(ctx, { performance: { now: () => clock }, Date: FakeDate });
        const a = mk(ctx, { tile: 3 }), b = mk(ctx, { tile: 4 });
        const Sp = vm.runInContext('Spect', ctx) as { _lmTQ: { q: unknown[]; head: number }; _lmTQRun(): void };
        const Q = Sp._lmTQ, pump = (): void => { for (let k = 0; k < 1e4 && Q.head < Q.q.length; k++) Sp._lmTQRun(); };
        const L = ctx.legendmod as unknown as { _lmLastWorldUpdate: number };
        const G = ctx as unknown as { lmSrcStale(sp: FmTile, now: number): boolean; lmSrcContributes(sp: FmTile, now: number): boolean } & FmCtx;
        const feeds = (t: FmTile, raw: number): boolean => {
            G._lmMbTile[t.number] = true; G._lmMbSrcGen[t.number] = t.connectionGeneration; G._lmMbFeed[t.number] = G.lmSrcContributes(t, clock);
            const c = of(ctx, t, raw);
            return !!c && !c.removed && G._lmMbFeeds(c);
        };
        a.socket!.onmessage!(msg(wu16({ recs: [{ id: 1, x: 100, rgb: [1, 2, 3], name: 'A' }] })));
        b.socket!.onmessage!(msg(wu16({ recs: [{ id: 2, x: 200, rgb: [1, 2, 3], name: 'B' }] })));
        pump();
        L._lmLastWorldUpdate = clock;
        const at0 = clock;
        /* 13 ticks: the main socket's updates applied at once, tile A's only queued, tile B silent */
        for (let k = 1; k <= 13; k++) { clock += 40; L._lmLastWorldUpdate = clock; a.socket!.onmessage!(msg(wu16({ recs: [{ id: 1, x: 100 + k }] }))); }
        const aw = Math.round((a as unknown as { _lmWorldStamp(): number })._lmWorldStamp());
        check('FM-Q400 A: a tile 520 ms behind in the tile queue (applied ' + (clock - aw) + ' ms ago) is not stale, contributes and its cell feeds the frame',
            aw === at0 && !G.lmSrcStale(a, clock) && G.lmSrcContributes(a, clock) && feeds(a, 1));
        check('FM-Q400 B: a tile with nothing received for 520 ms is stale and its cell feeds nothing (unchanged)',
            G.lmSrcStale(b, clock) && !G.lmSrcContributes(b, clock) && !feeds(b, 2));
        pump();
        const aw2 = Math.round((a as unknown as { _lmWorldStamp(): number })._lmWorldStamp());
        check('FM-Q400 C: drained, nothing waits and the applied stamp is the newest receipt (' + (clock - aw2) + ' ms)',
            (a as unknown as { _lmTQWaiting(): number })._lmTQWaiting() === 0 && aw2 === clock && !G.lmSrcStale(a, clock) && of(ctx, a, 1)!.targetX === 113);
        /* the queue's messages of an older generation (a reconnect since) are no sign of life */
        for (let k = 1; k <= 13; k++) { clock += 40; L._lmLastWorldUpdate = clock; a.socket!.onmessage!(msg(wu16({ recs: [{ id: 1, x: 200 + k }] }))); }
        a.connectionGeneration++;
        const oldGen = (a as unknown as { _lmTQWaiting(): number })._lmTQWaiting(), staleOld = G.lmSrcStale(a, clock);
        a.connectionGeneration--;
        check('FM-Q400 D: queued messages of an older generation make no tile current (' + oldGen + ')', oldGen === 0 && staleOld && !G.lmSrcStale(a, clock));
        /* the bound: past LM_MB_STALL_MS of applied age the tile stops, queued or not */
        for (let k = 1; k <= 14; k++) { clock += 40; L._lmLastWorldUpdate = clock; a.socket!.onmessage!(msg(wu16({ recs: [{ id: 1, x: 300 + k }] }))); }
        check('FM-Q400 E: ' + (clock - aw2) + ' ms of applied age: not contributing (LM_MB_STALL_MS), its cell feeds nothing', !G.lmSrcContributes(a, clock) && !feeds(a, 1));
        pump();
    }
    /* FM-ORI (the same owner report): one top-player vote against a VERIFIED tile's orientation makes
     * it CONFLICTED (_lmOriVote) and hides all its cells until two or three more votes verify it. Does
     * ordinary agar.io data ever give such a vote? 4 tiles and the main connection, each its own offset,
     * mirror and scale (borders 14073 .. 14211), opcode 69 lists (_lmOnGhosts69: the real reader, skew
     * estimate, detectOrientation) of 10 top players out of 40 on one fake clock: each connection's list
     * on its own 1 s timer and latency (40-120 ms, one in ten 200-500 ms late), 10% of entries one list
     * behind, positions and masses rounded, neighbouring ranks swapped, players near the centre lines,
     * split bursts (900 units/s), centre jumps of up to 800 units and players eaten and replaced. Three
     * minutes: every vote for the true orientation, no VERIFIED tile demoted. Then the main frame really
     * changes (mirrored on x, as a new main socket): every tile is CONFLICTED and verified again in the
     * new orientation within 6 s (the safety goal: never drawn in a wrong orientation for long). */
    {
        const ctx = fmEnv();
        let clock = 1.7e12;
        class FakeDate extends Date { static override now(): number { return clock; } }
        Object.assign(ctx, { performance: { now: () => clock - 5e5 }, Date: FakeDate });
        type OriTile = FmTile & { _lmMsgRx: number; _lmOriIndex(): number; _lmOnGhosts69(v: DataView, at: number): void; setMapOffset(l: number, t: number, r: number, b: number): void; _lmOriVote(c: number, why: string): void };
        type OriFrame = { C: number[]; s: number[]; w: number[] };
        let seed = 20261212;
        const rnd = (): number => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const W = 14142.135623730952, H = W / 2, PERIOD = 1000, TICK = 40;
        const frame = (): OriFrame => ({ C: [Math.round((rnd() - 0.5) * 2e4), Math.round((rnd() - 0.5) * 2e4)], s: [rnd() < 0.5 ? 1 : -1, rnd() < 0.5 ? 1 : -1], w: [14073 + rnd() * 138, 14072 + rnd() * 127] });
        const raw = (f: OriFrame, x: number, y: number): number[] => [Math.round(f.C[0]! + f.s[0]! * x * f.w[0]! / W), Math.round(f.C[1]! + f.s[1]! * y * f.w[1]! / W)];
        const main = frame();
        const L = ctx.legendmod as unknown as Record<string, unknown>;
        const setMain = (): void => { Object.assign(L, { _lmBorderCX: main.C[0], _lmBorderCY: main.C[1], _lmBorderKX: W / main.w[0]!, _lmBorderKY: W / main.w[1]! }); };
        setMain();
        const conn = (f: OriFrame) => ({ f, phase: rnd() * PERIOD, lat: 40 + rnd() * 80, prev: null as { i: number; x: number; y: number; m: number }[] | null });
        const mc = conn(main);
        const truthOf = (f: OriFrame): number => (f.s[0]! * main.s[0]! < 0 ? 1 : 0) + (f.s[1]! * main.s[1]! < 0 ? 2 : 0);
        const tiles: { t: OriTile; c: ReturnType<typeof conn> }[] = [];
        let votes = 0, wrong = 0, demoted = 0;
        const wrongWhy: string[] = [];
        for (let k = 0; k < 4; k++) {
            const f = frame(), t = mk(ctx, { tile: k }) as OriTile;
            Object.assign(t, { mapOffsetFixed: false, _lmSameFrame: false, _lmOri: 'WAITING_BORDER' });
            t.setMapOffset(f.C[0]! - f.w[0]! / 2, f.C[1]! - f.w[1]! / 2, f.C[0]! + f.w[0]! / 2, f.C[1]! + f.w[1]! / 2);
            const vote0 = t._lmOriVote;
            t._lmOriVote = function (this: OriTile, c: number, why: string) {
                votes++;
                if (c !== truthOf(f)) { wrong++; wrongWhy.push(this.number + ':' + this._lmOri + ' c' + c + ' ' + why); }
                const was = this._lmOri;
                vote0.call(this, c, why);
                if (was === 'VERIFIED' && this._lmOri === 'CONFLICTED') demoted++;
            };
            tiles.push({ t, c: conn(f) });
        }
        const spawn = () => {
            const p = { x: (rnd() - 0.5) * 2 * (H - 500), y: (rnd() - 0.5) * 2 * (H - 500), m: 800 + rnd() * 15000, hd: rnd() * 6.283, burst: 0 };
            if (rnd() < 0.5) { if (rnd() < 0.5) p.x = (rnd() - 0.5) * 600; else p.y = (rnd() - 0.5) * 600; }
            return p;
        };
        const P = Array.from({ length: 40 }, spawn);
        const pkt = (f: OriFrame, list: { x: number; y: number; m: number }[]): DataView => {
            const d = new DataView(new ArrayBuffer(3 + list.length * 13));
            d.setUint8(0, 69); d.setUint16(1, list.length, true);
            list.forEach((g, k) => { const r = raw(f, g.x, g.y); d.setInt32(3 + k * 13, r[0]!, true); d.setInt32(7 + k * 13, r[1]!, true); d.setUint32(11 + k * 13, Math.round(g.m), true); });
            return d;
        };
        const inbox: { at: number; who: number; list: { i: number; x: number; y: number; m: number }[] }[] = [];
        const t0 = clock;
        let flipAt = 0;
        const offSince = new Map<OriTile, number>(), offMs: number[] = [];
        let simT = 0;
        const run = (ms: number): void => {
            for (const end = simT + ms; simT + TICK <= end;) {
                const t = simT += TICK;
                for (let i = 0; i < P.length; i++) {
                    const p = P[i]!;
                    p.hd += (rnd() - 0.5) * 0.4;
                    let v = Math.max(60, Math.min(400, 1500 * Math.pow(p.m, -0.28)));
                    if (p.burst > 0) { v = 900; p.burst -= TICK; } else if (rnd() < 0.3 * TICK / 1000) p.burst = 400;
                    p.x = Math.max(50 - H, Math.min(H - 50, p.x + Math.cos(p.hd) * v * TICK / 1000));
                    p.y = Math.max(50 - H, Math.min(H - 50, p.y + Math.sin(p.hd) * v * TICK / 1000));
                    p.m *= 1 + (0.004 + (rnd() - 0.5) * 0.004) * TICK / 1000;
                    if (rnd() < 0.1 * TICK / 1000) p.m *= 1.05 + rnd() * 0.25;
                    if (rnd() < 0.3 * TICK / 1000) { p.x += (rnd() - 0.5) * 1600; p.y += (rnd() - 0.5) * 1600; }
                    if (rnd() < 0.015 * TICK / 1000) P[i] = spawn();
                }
                const snap = P.map((p, i) => ({ i, x: p.x, y: p.y, m: p.m })).sort((a, b) => b.m - a.m).slice(0, 10);
                for (let k = 0; k + 1 < snap.length; k++) if (rnd() < 0.05) { const q = snap[k]!; snap[k] = snap[k + 1]!; snap[k + 1] = q; }
                [mc, ...tiles.map((x) => x.c)].forEach((c, who) => {
                    if (((t - c.phase) % PERIOD + PERIOD) % PERIOD >= TICK) return;
                    const prev = c.prev;
                    const list = snap.map((g) => { const old = prev && rnd() < 0.1 ? prev.find((q) => q.i === g.i) : undefined; return { ...(old || g) }; });
                    c.prev = snap;
                    inbox.push({ at: t0 + t + c.lat + (rnd() < 0.1 ? 200 + rnd() * 300 : rnd() * 30), who: who - 1, list });
                });
                inbox.sort((a, b) => a.at - b.at);
                while (inbox.length && inbox[0]!.at <= t0 + t + TICK) {
                    const e = inbox.shift()!;
                    clock = e.at;
                    if (e.who < 0) {
                        L['ghostCells'] = e.list.map((g) => { const r = raw(main, g.x, g.y); return { x: r[0], y: r[1], rawX: r[0], rawY: r[1], mass: Math.round(g.m), size: 1 }; });
                        L['ghostCellsTime'] = clock;
                    } else {
                        const tl = tiles[e.who]!;
                        tl.t._lmMsgRx = clock - 5e5;
                        tl.t._lmOnGhosts69(pkt(tl.c.f, e.list), 1);
                    }
                }
                const now = t0 + t;
                if (clock < now) clock = now;
                for (const { t: tl } of tiles) {
                    const off = tl._lmOri !== 'VERIFIED';
                    if (off && !offSince.has(tl)) offSince.set(tl, now);
                    else if (!off && offSince.has(tl)) { if (flipAt) offMs.push(now - offSince.get(tl)!); offSince.delete(tl); }
                }
            }
        };
        run(180000);
        const allRight = tiles.every(({ t, c }) => t._lmOri === 'VERIFIED' && t._lmOriIndex() === truthOf(c.f));
        check('FM-ORI A: 3 minutes of ordinary top-player noise on 4 tiles: ' + votes + ' orientation votes, ' + wrong + ' against the true orientation, ' + demoted + ' VERIFIED tiles made CONFLICTED' + (wrongWhy.length ? ' (' + wrongWhy.slice(0, 3).join('; ') + ')' : ''),
            votes >= 300 && wrong === 0 && demoted === 0 && allRight && ctx._errs.length === 0);
        /* a real change: the main frame mirrored on x; the main's list before it is in the old frame */
        main.s[0] = -main.s[0]!; main.C[0] = main.C[0]! + 37; setMain();
        flipAt = clock;
        L['ghostCells'] = []; L['ghostCellsTime'] = 0;
        const d0 = demoted;
        run(20000);
        check('FM-ORI B: the main frame mirrored on x: every tile CONFLICTED (' + (demoted - d0) + ' of 4) and verified again in the new orientation within 6 s (' + offMs.join(', ') + ' ms)',
            demoted - d0 === 4 && offMs.length === 4 && offMs.every((ms) => ms <= 6000) && tiles.every(({ t, c }) => t._lmOri === 'VERIFIED' && t._lmOriIndex() === truthOf(c.f)));
    }
    /* P06 NET-TQRUN: the tile queue's accounting on one fake clock (performance.now and Date.now);
     * the age shed costs shedCost ms, the handlers add their own ms; tileQSlice snapshots the queue
     * (head, length, slices posted) when it reports */
    {
        const ctx = fmEnv(), a = mk(ctx, {}), b = mk(ctx, { tile: 4 }), c = mk(ctx, { tile: 5 });
        let clock = 5000, shedCost = 0, posted = 0;
        class FakeDate extends Date { static override now(): number { return clock; } }
        const waits: number[] = [], sl: number[][] = [], snap: number[][] = [], ats: Array<number | undefined> = [], rxs: string[] = [];
        const Sp = vm.runInContext('Spect', ctx) as {
            _lmTQ: { q: unknown[]; head: number; shed: number; renewed: number; dropped: number; shedAt: number; lagMax: number; bytes: number; peakBytes: number; port: { postMessage(): void } | null };
            _lmTQRun(): void; _lmTQShed(now: number, force: boolean): boolean;
        };
        const Q = Sp._lmTQ, shed0 = Sp._lmTQShed;
        Sp._lmTQShed = (now, force) => { clock += shedCost; return shed0.call(Sp, now, force); };
        Q.port = { postMessage() { posted++; } };
        Object.assign(ctx, {
            performance: { now: () => clock }, Date: FakeDate,
            clientProfiler: { netOn: true, net: { receive: (t: FmTile, q: boolean) => { rxs.push(t.tile + (q ? 'q' : '')); }, tileQWait: (w: number, at?: number) => { waits.push(w); ats.push(at); }, tileQSlice: (d: number, ms: number, late: number) => { sl.push([d, ms, late]); snap.push([Q.head, Q.q.length, posted]); } } }
        });
        const send = (t: FmTile, ...tags: string[]) => { for (const tag of tags) t.socket!.onmessage!({ data: tag }); };
        const pump = (n = 1e4) => { for (let k = 0; k < n && Q.head < Q.q.length; k++) Sp._lmTQRun(); };
        const handled: unknown[] = [];
        let ages: number[] = [];
        a.onmessage = (m) => { handled.push(m.data); ages.push(FakeDate.now() - a._lmMsgRx); clock += 3; };
        /* A (c49-14): a renewal that costs 7 ms; the first surviving message's wait and receive time count from after it */
        send(b, 's0', 's1', 's2'); send(a, 'k0', 'k1');
        clock += 1100; shedCost = 7; posted = 0;
        const sockB = b.socket!, shed = Q.shed, renewed = Q.renewed;
        pump(1);
        check('115 P07: the socket binding reports each receipt before the queue (' + rxs.join() + '); a queued wait carries its queue time (' + ats[0] + ')',
            rxs.join() === '4,4,4,3,3' && ats[0] === 5000);
        check('P06 NET-TQRUN A: after a 7 ms age shed (tile 4 renewed, 3 shed) the first message waited 1107 ms (wait, lagMax, receive time), one handled, the slice 10 ms, reported after its repost',
            sockB.closed === 1 && Q.renewed - renewed === 1 && Q.shed - shed === 3 && waits[0] === 1107 && Q.lagMax === 1107 && ages.join() === '1107' &&
            handled.join() === 'k0' && sl.length === 1 && sl[0].join() === '5,10,0' && snap[0].join() === '5,10,1');
        pump();
        /* B: a shed that only purges stale messages (their socket generation gone) still counts its 4 ms */
        waits.length = sl.length = snap.length = 0;
        send(c, 'st0', 'st1');
        c.connectionGeneration++;
        Q.shedAt = 0; clock += 1000; shedCost = 4; posted = 0;
        const dropped = Q.dropped, renewed2 = Q.renewed;
        pump(1);
        c.connectionGeneration--; shedCost = 0;
        check('P06 NET-TQRUN B: an all-stale purge drops 2, renews nothing, and its slice reports 4 ms on an empty, unposted queue',
            Q.dropped - dropped === 2 && Q.renewed === renewed2 && sl.length === 1 && sl[0].join() === '2,4,0' && snap[0].join() === '0,0,0' && posted === 0);
        /* C: a partial drain (1 ms a message, a 2 ms slice) is reported after its repost */
        const reset = () => { waits.length = sl.length = snap.length = handled.length = 0; posted = 0; };
        reset();
        a.onmessage = (m) => { handled.push(m.data); clock += 1; };
        send(a, 'p0', 'p1', 'p2');
        posted = 0;
        pump(1);
        check('P06 NET-TQRUN C: a partial drain handles 2 of 3 and reports [3 queued, 2 ms] after the rest was reposted',
            handled.join() === 'p0,p1' && sl.length === 1 && sl[0].join() === '3,2,0' && snap[0].join() === '10,15,1');
        pump();
        /* D: a handler that throws: the report still comes, with the 3 ms the handler took, after the repost */
        reset();
        a.onmessage = (m) => { handled.push(m.data); clock += 3; throw new Error('P06'); };
        send(a, 't0', 't1');
        posted = 0;
        let threw = false;
        try { pump(1); } catch (_e) { threw = true; }
        check('P06 NET-TQRUN D: a thrown handler leaves _lmMsgRx 0, reports [2 queued, 3 ms] and the rest is reposted',
            threw && a._lmMsgRx === 0 && handled.join() === 't0' && sl.length === 1 && sl[0].join() === '2,3,0' && snap[0][2] === 1);
        a.onmessage = (m) => { handled.push(m.data); if (m.data === 'slow') clock += 3; };
        pump();
        /* E: 822 messages handled in a slice (Q.head 4110): the compaction runs before the report */
        reset();
        for (let k = 0; k < 821; k++) send(a, 'z' + k);
        send(a, 'slow', 'tail');
        posted = 0;
        pump(1);
        check('P06 NET-TQRUN E: 822 of 823 handled, the queue compacted (head 0, 1 left) and reposted before the slice reports [823, 3 ms]',
            handled.length === 822 && handled[821] === 'slow' && sl.length === 1 && sl[0].join() === '823,3,0' && snap[0].join() === '0,5,1');
        pump();
        /* 115 P07: a quarantined tile's receipt (#116) is counted apart; a stale socket generation's not at all */
        rxs.length = 0;
        send(c, 'r0');
        c._lmTQShut = c.socket; send(c, 'r1'); c._lmTQShut = null;
        c.connectionGeneration++; send(c, 'r2'); c.connectionGeneration--;
        check('115 P07: receipts: one of a tile, a quarantined one apart, none of a stale generation (' + rxs.join() + ')', rxs.join() === '5,5q');
        /* r0 (no world bytes) goes out of the queue as a stale generation's, unhandled */
        c.connectionGeneration++; pump(); c.connectionGeneration--;
        /* 115 P20 T1-B005B: the queued bytes (data.byteLength) after put, a slice, a slice with a stale
         * drop, the shed's stale purge, more put, a renewal, a quarantined socket's message (nothing
         * queued) and the drain; the peak since the page loaded */
        const buf = (n: number) => ({ data: new ArrayBuffer(n) }), B: number[] = [], mark = (): void => { B.push(Q.bytes); };
        const pk0 = Q.peakBytes;
        handled.length = 0;
        a.onmessage = (m) => { const d = m.data, n = d instanceof ArrayBuffer ? d.byteLength : -1; handled.push(n); if (n === 10 || n === 80) clock += 3; };
        c.onmessage = (m) => { handled.push(m.data); };
        for (const n of [10, 20]) a.socket!.onmessage!(buf(n));
        c.socket!.onmessage!(buf(40));
        for (const n of [80, 160]) a.socket!.onmessage!(buf(n));
        mark();
        pump(1); mark();
        c.connectionGeneration++; pump(1); c.connectionGeneration--; mark();
        c.socket!.onmessage!(buf(320));
        c.connectionGeneration++; Q.shedAt = 0; Sp._lmTQShed(clock, false); c.connectionGeneration--; mark();
        for (const n of [640, 1280]) c.socket!.onmessage!(buf(n));
        mark();
        clock += 1100; Q.shedAt = 0;
        const ren = Q.renewed, shedN = Q.shed;
        Sp._lmTQShed(clock, false); mark();
        c.socket!.onmessage!(buf(5000)); mark();
        pump(); mark();
        check('115 P20 T1-B005B: queued bytes ' + B.join() + ' (put 310, slice -10, stale drop -40 and -20 -80, purge -320 after +320, +1920, renewal -1920, quarantined +0, drain 0), peak ' + Q.peakBytes,
            pk0 === 0 && B.join() === '310,300,160,160,2080,160,160,0' && Q.peakBytes === 2080 && Q.renewed - ren === 1 && Q.shed - shedN === 2 && handled.join() === '10,20,80,160');
        /* #125 NET-06: the memory backstop by bytes (LM_TILE_Q_MAX_BYTES, 1000 here) as well as by count
         * (LM_TILE_Q_MAX, 4 here): over by bytes only, the tile with the most queued bytes is renewed (not
         * the one with the most messages); over by count, the one with the most messages; one message
         * over the cap alone renews its own tile; a close that throws still latches; Q.bytes is the sum
         * of the live queued payloads after each step, and only the untouched tile's messages are handled */
        {
            const Sx = Sp as unknown as { LM_TILE_Q_MAX_BYTES: number; LM_TILE_Q_MAX: number };
            const cap0 = Sx.LM_TILE_Q_MAX_BYTES, max0 = Sx.LM_TILE_Q_MAX;
            const d = mk(ctx, { tile: 6 }), e = mk(ctx, { tile: 7 }), f = mk(ctx, { tile: 8 }), g = mk(ctx, { tile: 9 });
            const sum = (): number => { let n = 0; for (let i = Q.head; i < Q.q.length; i += 5) { const m = Q.q[i + 3] as { data?: unknown } | null; n += m && m.data instanceof ArrayBuffer ? m.data.byteLength : 0; } return n; };
            const res: string[] = [];
            const step = (tag: string): void => { res.push(tag + ':' + Q.renewed + '/' + Q.bytes + '/' + (Q.bytes === sum() ? 'ok' : 'sum ' + sum())); };
            Sx.LM_TILE_Q_MAX_BYTES = 1000; Sx.LM_TILE_Q_MAX = 1e6;
            handled.length = 0; Q.shedAt = clock;
            const r0 = Q.renewed;
            a.onmessage = (m) => { const dd = m.data; handled.push(dd instanceof ArrayBuffer ? dd.byteLength : String(dd)); };
            for (let k = 0; k < 5; k++) a.socket!.onmessage!(buf(10));
            d.socket!.onmessage!(buf(400)); d.socket!.onmessage!(buf(400));
            step('below');
            const sockD = d.socket!;
            d.socket!.onmessage!(buf(200));
            step('bytes');
            const byBytes = sockD.closed === 1 && d._lmTQShut === sockD && a._lmTQShut !== a.socket;
            e.socket!.onmessage!(buf(5000));
            step('huge');
            const huge = e.socket!.closed === 1 && e._lmTQShut === e.socket;
            g.socket!.close = () => { throw new Error('close'); };
            g.socket!.onmessage!(buf(600)); g.socket!.onmessage!(buf(600));
            step('throw');
            const thrown = g._lmTQShut === g.socket;
            Sx.LM_TILE_Q_MAX_BYTES = cap0; Sx.LM_TILE_Q_MAX = 4;
            for (let k = 0; k < 2; k++) f.socket!.onmessage!({ data: 'f' + k });
            a.socket!.onmessage!(buf(10)); a.socket!.onmessage!({ data: 'a6' });
            step('count');
            const byCount = a._lmTQShut === a.socket && f._lmTQShut !== f.socket;
            Sx.LM_TILE_Q_MAX = max0;
            f.onmessage = (m) => { handled.push(String(m.data)); };
            pump(); step('drain');
            check('#125 NET-06: tile queue backstop by bytes and by count (' + res.join(' ') + '; handled ' + handled.join() + ')',
                byBytes && huge && thrown && byCount && Q.renewed - r0 === 4 && res.every((x) => /ok$/.test(x)) && Q.bytes === 0 &&
                res.join(' ').replace(/:\d+\//g, ':') === 'below:850/ok bytes:50/ok huge:50/ok throw:50/ok count:0/ok drain:0/ok' && handled.join() === 'f0,f1');
        }
        /* #309 B-DIAG-05: throwing tile-queue diagnostics never drop receipt queueing or slice handling */
        {
            const ctxObj = ctx as unknown as { clientProfiler?: unknown };
            const prevProf = ctxObj.clientProfiler;
            const h = mk(ctx, { tile: 10 });
            handled.length = 0;
            h.onmessage = (m) => { handled.push(String(m.data)); clock += 1; };
            ctxObj.clientProfiler = {
                netOn: true,
                net: {
                    receive: () => { throw new Error('diag tile rx'); },
                    tileQWait: () => { throw new Error('diag tile wait'); },
                    tileQSlice: () => { throw new Error('diag tile slice'); }
                }
            };
            send(h, 'd0', 'd1');
            pump();
            ctxObj.clientProfiler = prevProf;
            check('#309 B-DIAG-05: throwing receive/tileQWait/tileQSlice still queues and drains tile messages',
                handled.join() === 'd0,d1' && Q.head === 0 && Q.q.length === 0);
        }
    }
    /* 115 P16 L1: the tile queue over rounds through its MessageChannel (a slice runs when its posted
     * port message is delivered: pump; each clock read 0.5 ms, so a round takes many slices). Each
     * round 6 world packets per tile for 6 tiles through the socket binding, and before the slices run
     * 3 tiles lose theirs: one by its close event, one by a refused delta at its first message (#116:
     * the rest of its queue, and one delivered after the latch, are _lmTQShut drops), one by a new
     * connect(). After every round the queue is empty with nothing posted, Q.dropped grew by exactly
     * those 18 entries, nothing was shed or renewed, the 3 others applied all 6, and one channel serves
     * the page's life. L2: then a hidden tab for 60 s (timers throttled to 1 s steps; port tasks run):
     * 1 world and 1 camera packet per tile per step, one tile tick per step; one tile gets nothing.
     * Only that stalled tile is renewed; the queue drains each step with no shed. */
    {
        const ctx = fmEnv();
        const posted: { onmessage: (() => void) | null }[] = [];
        let clock = Date.now();
        ctx.MessageChannel = function (this: { port1: { onmessage: (() => void) | null }; port2: { postMessage(): void } }) {
            const p1: { onmessage: (() => void) | null } = { onmessage: null };
            this.port1 = p1; this.port2 = { postMessage() { posted.push(p1); } }; ctx._ports.push(p1);
        };
        Object.assign(ctx, { performance: { now: () => (clock += 0.5) } });
        const Sp = vm.runInContext('Spect', ctx) as { _lmTQ: { q: unknown[]; head: number; posted: boolean; port: unknown; dropped: number; shed: number; renewed: number; slices: number } };
        const Q = Sp._lmTQ;
        const pump = (): void => { for (let k = 0; k < 1e4 && posted.length; k++) posted.shift()!.onmessage!(); };
        const ready = (t: FmTile): void => { Object.assign(t, { integrity: true, mapOffsetFixed: true, _lmSameFrame: true, _lmOri: 'VERIFIED', protocolKey: 0, _openedAt: Date.now() }); };
        const T = [3, 4, 5, 6, 7, 8].map((tile) => mk(ctx, { tile }));
        ctx.lmSpecMode = 'full';
        const bad: string[] = [];
        let port0: unknown = null, slices = 0;
        for (let r = 0; r < 5; r++) {
            const d0 = Q.dropped, shed0 = Q.shed, ren0 = Q.renewed, sl0 = Q.slices;
            T.forEach((t, i) => { for (let k = 0; k < 6; k++) t.socket!.onmessage!(i === 1 && k === 0 ? msg(cut(wu16({ removes: [100] }))) : msg(wu16({ recs: [{ id: 100, x: 1000 * r + 10 * i + k }] }))); });
            const s0 = T[0].socket!;
            s0.readyState = 3; s0.onclose!();
            const back0 = ctx._timers.pop()!;
            T[2].connect(); ready(T[2]);
            pump();
            const latched = T[1]._lmTileQuarantined();
            T[1].socket!.onmessage!(msg(wu16({ recs: [{ id: 100, x: 1 }] })));
            const applied = [3, 4, 5].every((i) => of(ctx, T[i], 100)!.targetX === 1000 * r + 10 * i + 5);
            if (r === 0) port0 = Q.port;
            slices += Q.slices - sl0;
            if (!(Q.q.length - Q.head === 0 && !Q.posted && !posted.length && Q.dropped - d0 === 18 && Q.shed === shed0 && Q.renewed === ren0 && latched && applied && Q.port === port0 && ctx._ports.length === 1))
                bad.push(r + ':' + [Q.q.length - Q.head, Q.posted, posted.length, Q.dropped - d0, Q.shed - shed0, Q.renewed - ren0, latched, applied, ctx._ports.length].join('/'));
            /* the closed tile's backoff, then the quarantined one's close event and backoff */
            back0.fn(); ready(T[0]);
            const s1 = T[1].socket!;
            s1.readyState = 3; s1.onclose!();
            ctx._timers.pop()!.fn(); ready(T[1]);
        }
        check('115 P16 L1: 5 rounds of 6 tiles x 6 packets through the queue\'s channel (' + slices + ' slices): queue empty, nothing posted, dropped = 18 a round (close event, #116 quarantine, new connect), none shed or renewed, one channel' + (bad.length ? ' (' + bad.join(' ') + ')' : ''),
            !bad.length && slices > 5 && T.every((t) => !t._lmTileQuarantined() && t.socket!.readyState === 1));
        /* L2: the hidden tab; Date.now and performance.now on one fake clock that moves by the step */
        class FakeDate extends Date { static override now(): number { return clock; } }
        Object.assign(ctx, { Date: FakeDate, performance: { now: () => clock } });
        T.forEach((t) => { t._openedAt = clock - 60000; });
        const socks = T.map((t) => t.socket), closed0 = T.map((t) => t.socket!.closed), timers0 = ctx._timers.length;
        const shed1 = Q.shed, ren1 = Q.renewed, hidden: string[] = [];
        let tickErr = '';
        for (let step = 1; step <= 60; step++) {
            clock += 1000;
            T.forEach((t, i) => { if (i !== 5) { t.socket!.onmessage!(msg(wu16({ recs: [{ id: 100, x: 50000 + step }] }))); t.socket!.onmessage!(cam17()); } });
            pump();
            try { T.forEach((t) => t._lmTileTick(clock)); } catch (e) { tickErr = tickErr || String(e); }
            if (Q.q.length - Q.head !== 0 || Q.posted || posted.length) hidden.push(step + ':queue ' + (Q.q.length - Q.head));
        }
        const renewedTiles = T.map((t, i) => t.socket!.closed - closed0[i]);
        check('115 P16 L2: 60 s hidden tab (1 s throttled ticks, port tasks run): the queue drains every step, no shed or queue renewal, sockets and timers kept; only the tile that got nothing is renewed by its tick (' + renewedTiles.join() + (tickErr ? ' | ' + tickErr : '') + (hidden.length ? ' | ' + hidden.slice(0, 3).join(' ') : '') + ')',
            !tickErr && !hidden.length && Q.shed === shed1 && Q.renewed === ren1 && renewedTiles.join() === '0,0,0,0,0,1' &&
            T.every((t, i) => t.socket === socks[i]) && ctx._timers.length === timers0 && ctx._ports.length === 1 && T.slice(0, 5).every((t) => t._lmFresh(clock)));
    }
    /* #125 NET-07: a stall of the whole grid that is not silent (each tile still gets its camera
     * twice a second, no world update from one moment on: a server that stops serving its views).
     * The tiles stall together, so each one's 10 s (LM_TILE_RENEW_MS) ends in the same tick round:
     * without a spacing of every renewal all 6 sockets were closed in one burst of 100 ms (and their
     * backoffs reconnected them together). Now one renewal of the grid per LM_TILE_RENEW_GAP_MS,
     * each tile still renewed (none waits for good); a lone stalled tile is as before (L2). */
    {
        const ctx = fmEnv();
        let clock = Date.now();
        class FakeDate extends Date { static override now(): number { return clock; } }
        Object.assign(ctx, { Date: FakeDate, performance: { now: () => clock } });
        const Sp = vm.runInContext('Spect', ctx) as { LM_TILE_Q_MS: number; LM_TILE_RENEW_GAP_MS: number };
        Sp.LM_TILE_Q_MS = 0;   /* each message handled in its socket event */
        ctx.lmSpecMode = 'full';
        const T = [3, 4, 5, 6, 7, 8].map((tile) => mk(ctx, { tile }));
        T.forEach((t) => { t._openedAt = clock - 60000; t.socket!.onmessage!(msg(wu16({ recs: [{ id: 100, x: 1 }] }))); t.socket!.onmessage!(cam17()); });
        const firstClose: number[] = T.map(() => 0), t0 = clock;
        let tickErr = '';
        for (let step = 1; step <= 300; step++) {
            clock += 100;
            if (step % 5 === 0) T.forEach((t) => { if (t.socket!.readyState === 1) t.socket!.onmessage!(cam17()); });
            try { T.forEach((t) => t._lmTileTick(clock)); } catch (e) { tickErr = tickErr || String(e); }
            T.forEach((t, i) => { if (!firstClose[i] && t.socket!.closed > 0) firstClose[i] = clock - t0; });
        }
        const times = firstClose.slice().sort((a, b) => a - b);
        const minGap = times.slice(1).reduce((m, v, i) => Math.min(m, v - times[i]), Infinity);
        check('125 NET-07: 6 tiles stalled together with cameras still coming (not silent): renewed one at a time, at least ' + Sp.LM_TILE_RENEW_GAP_MS + ' ms apart, every one of them (first closes at ' + firstClose.join() + ' ms' + (tickErr ? ' | ' + tickErr : '') + ')',
            !tickErr && times[0] > 10000 && times.every((v) => v > 0) && minGap >= Sp.LM_TILE_RENEW_GAP_MS);
    }
    /* #125 NET-10: the wall clock jumps back 60 s (a manual or network time correction) right after
     * a tile's last world update and camera, then the tile gets nothing. Its freshness stamps were
     * Date.now() values: in the future after the jump, so the tile stayed fresh and its renewal waited
     * for the clock to catch up (over a minute). On the monotonic clock (performance.now) it stalls
     * (its camera old, then its world) and is renewed LM_TILE_RENEW_MS later, as without a jump. */
    {
        const ctx = fmEnv();
        let wall = 1.7e12, mono = 1.7e12;   /* the same value at first: _openedAt below is valid on either clock */
        class FakeDate extends Date { static override now(): number { return wall; } }
        Object.assign(ctx, { Date: FakeDate, performance: { now: () => mono } });
        const Sp = vm.runInContext('Spect', ctx) as { LM_TILE_Q_MS: number };
        Sp.LM_TILE_Q_MS = 0;
        ctx.lmSpecMode = 'full';
        const t = mk(ctx, { tile: 3 });
        t._openedAt = mono - 60000;
        t.socket!.onmessage!(msg(wu16({ recs: [{ id: 100, x: 1 }] }))); t.socket!.onmessage!(cam17());
        const freshBefore = t._lmFresh();
        wall -= 60000;
        let closedAt = 0, tickErr = '';
        for (let step = 1; step <= 200 && !closedAt; step++) {
            wall += 100; mono += 100;
            try { t._lmTileTick(); } catch (e) { tickErr = tickErr || String(e); }
            if (t.socket!.closed > 0) closedAt = step * 100;
        }
        check('125 NET-10: a backward wall-clock jump of 60 s does not keep a silent tile fresh: renewed ' + (closedAt ? closedAt + ' ms' : 'not within 20 s') + ' after its last packet (stalled within 3 s, renewed 10 s later)' + (tickErr ? ' | ' + tickErr : ''),
            !tickErr && freshBefore && closedAt > 10000 && closedAt <= 14000);
    }
    /* bh16: the same 60 s backward wall-clock jump and a tile's placement checks. Its food check
     * (_lmCalibrate, throttled on this.time, a Date.now() stamp) skipped every round until the clock
     * caught up with the last check (over a minute), and a CONFLICTED orientation's 10 s reset
     * (_lmOriVote) waited as long. Now the check runs at once after a clock gone back (as
     * lmFoodReference rebuilds) and the conflict is timed on performance.now. */
    {
        const ctx = fmEnv();
        let wall = 1.7e12, mono = 5e6;
        class FakeDate extends Date { static override now(): number { return wall; } }
        Object.assign(ctx, { Date: FakeDate, performance: { now: () => mono } });
        ctx.lmSpecMode = 'full';
        type CalTile = FmTile & { _lmAnchors: unknown[]; _lmCalibAt: number; _lmCalibrate(now: number): void; _lmOriSet(s: string): void; _lmOriVote(c: number, why: string): void };
        const t = mk(ctx, { tile: 3 }) as CalTile;
        Object.assign(t, { mapOffsetFixed: true, _lmSameFrame: false, _lmOri: 'PROVISIONAL', _lmAnchors: Array.from({ length: 8 }, () => ({ alive: false })) });
        const w0 = wall;
        t._lmCalibrate(wall);
        wall -= 60000; t._lmCalibrate(wall);
        wall += 1100; t._lmCalibrate(wall);
        const calibOk = t._lmCalibAt === w0 - 58900;
        t._lmOriSet('CONFLICTED');
        wall -= 60000;
        wall += 11000; mono += 11000;
        t._lmOriVote(0, 'test');
        check('bh16: a backward wall-clock jump of 60 s neither stalls a tile\'s food check (last check at ' + (t._lmCalibAt - w0) + ' ms, want -58900) nor its CONFLICTED orientation\'s 10 s reset (state ' + t._lmOri + ' 11 s later)',
            calibOk && t._lmOri === 'PROVISIONAL');
    }
    /* bh16: a tile socket the server opens but never greets (no 241/242). The tile's tick (its stall
     * renewal) started only at the hello and connect() stops the previous one, so the tile was shown
     * stalled but its socket was kept for good: a hole in the Full Map. Now the tick runs from the
     * open: renewed LM_TILE_STALE_MS + LM_TILE_RENEW_MS after it (and only that tile). */
    {
        const ctx = fmEnv();
        let clock = 5e6;
        Object.assign(ctx, { performance: { now: () => clock }, lmSendCipherSequence: () => true });
        const ticks: { fn: () => void }[] = [];
        const nt = vm.runInContext('lmNetTick', ctx) as { add(fn: () => void): number; remove(id: unknown): void };
        nt.add = (fn: () => void) => ticks.push({ fn }); nt.remove = (id: unknown) => { if (typeof id === 'number' && ticks[id - 1]) ticks[id - 1]!.fn = () => { }; };
        ctx.lmSpecMode = 'full';
        const t = mk(ctx, { tile: 3 }) as FmTile & { _lmHello?: boolean };
        t._openedAt = 0;
        const s = t.socket! as FmSocket & { onopen?: () => void };
        let err = '';
        try { s.onopen!(); } catch (e) { err = String(e); }
        let closedAt = 0;
        for (let step = 1; step <= 300 && !closedAt; step++) {
            clock += 100;
            try { ticks.forEach((k) => k.fn()); } catch (e) { err = err || String(e); }
            if (s.closed > 0) closedAt = step * 100;
        }
        check('bh16: a tile socket opened but never greeted (no hello) is renewed by its tick (' + (closedAt ? closedAt + ' ms after the open' : 'not within 30 s') + '; hello ' + !!t._lmHello + (err ? ' | ' + err : '') + ')',
            !err && !t._lmHello && closedAt > 10000 && closedAt <= 14000);
    }
    /* #317: without ghost cells (e.g. Battle Royale), _lmTileRaw moves to the provisional target
     * immediately without burning LM_TILE_UNVERIFIED_MS at origin; and a stationary boundary-clamped
     * tile camera (> LM_TILE_SETTLED from raw target) keeps _lmCamFresh/_lmFresh/_lmTileArrived alive
     * while world updates arrive instead of falsely stalling and looping 10 s reconnects. */
    {
        const ctx = fmEnv();
        let clock = 5e6;
        Object.assign(ctx, { performance: { now: () => clock }, lmSendCipherSequence: () => true });
        const Sp = vm.runInContext('Spect', ctx) as { LM_TILE_Q_MS: number };
        Sp.LM_TILE_Q_MS = 0;
        ctx.lmSpecMode = 'full';
        const LM = ctx.legendmod as unknown as { mapOffsetFixed: boolean; ghostCells: unknown[]; gameMode: string };
        LM.mapOffsetFixed = true;
        LM.gameMode = ':ffa';
        LM.ghostCells = [];
        const t = mk(ctx, { tile: 0 }) as unknown as FmTile & {
            staticX: number; staticY: number; connectionOpened: boolean; clientKey: number;
            mapOffsetFixed: boolean; _lmOri: string; _lmSameFrame: boolean; _lmOffsetFixedAt: number;
            worldToRawX(v: number): number; worldToRawY(v: number): number;
            rawToWorldX(v: number): number; rawToWorldY(v: number): number;
            _lmTileRaw(n?: number): number[] | null; _lmTileArrived(r?: number[] | null, n?: number): boolean;
            _lmCamFresh(n?: number): boolean;
            _lmTileStateNow(n?: number): string; _lmFeedOk(): boolean; _lmCoverageOk(n?: number): boolean;
            _lmTileChangedAt: number; _lmCamAt: number; _lmCamPrevX: number; _lmCamPrevY: number; _lmCamMoveAt: number;
            viewX: number; viewY: number; _lmTileSentX: number; _lmTileSentY: number;
        };
        t.staticX = -1473; t.staticY = -2520;
        t.mapOffsetFixed = true; t._lmOri = 'PROVISIONAL'; t._lmSameFrame = false; t._lmOffsetFixedAt = clock;
        t.integrity = true; t.connectionOpened = true; t.clientKey = 1;
        t.worldToRawX = (v: number) => v; t.worldToRawY = (v: number) => v;
        t.rawToWorldX = (v: number) => v; t.rawToWorldY = (v: number) => v;
        const camMsg = (vx: number, vy: number) => {
            const b = new ArrayBuffer(13), d = new DataView(b);
            d.setUint8(0, 17); d.setFloat32(1, vx, true); d.setFloat32(5, vy, true); d.setFloat32(9, 0.4, true);
            return { data: b };
        };
        /* In :ffa, temporarily empty ghostCells preserves the 5000 ms unverified wait; in :battleroyale it moves at once without poisoning coverage */
        const ffaEmptyGhostHeld = t._lmTileRaw(clock) === null;
        LM.gameMode = ':battleroyale';
        t._openedAt = clock - 60000;
        t.socket!.onmessage!(msg(wu16({ recs: [] })));
        t.socket!.onmessage!(camMsg(0, 0));
        const immediateRaw = t._lmTileRaw(clock);
        const brProvisionalIsolated = !!immediateRaw && immediateRaw[0] === -1473 && immediateRaw[1] === -2520 &&
            !t._lmFeedOk() && !t._lmCoverageOk(clock) && t._lmTileStateNow(clock) === 'calibrating';
        t._lmSameFrame = true; t._lmOri = 'VERIFIED';
        /* Pre-target camera sample must NOT settle the clamped check */
        t.socket!.onmessage!(msg(wu16({ recs: [] })));
        t.socket!.onmessage!(camMsg(-1440, -2485));
        t._lmTileTick(clock);
        clock += 2000;
        t.socket!.onmessage!(msg(wu16({ recs: [] })));
        const preTargetNotSettled = !t._lmCamFresh(clock) && !t._lmTileArrived(null, clock);
        /* Post-target clamped sample within LM_TILE_CLAMP_WORLD (64) stays live/covering in :battleroyale */
        clock += 100;
        t.socket!.onmessage!(camMsg(-1440, -2485));
        let stayedOpen = true;
        for (let step = 1; step <= 140; step++) {
            clock += 100;
            if (step % 2 === 0) t.socket!.onmessage!(msg(wu16({ recs: [] })));
            t._lmTileTick(clock);
            if (t.socket!.closed > 0) { stayedOpen = false; break; }
        }
        const liveAfterClamp = stayedOpen && t._lmFresh(clock) && t._lmTileArrived(null, clock) && t._lmTileStateNow(clock) === 'live';
        /* In :ffa, clamped camera > 4 units from target is NOT treated as settled (no cross-mode regression) */
        LM.gameMode = ':ffa';
        const ffaStrictSettled = !t._lmTileArrived(null, clock) && !t._lmCamFresh(clock);
        /* Stationary wrong-position camera (> 64 world units away) in :battleroyale is NOT covering */
        LM.gameMode = ':battleroyale';
        clock += 2000;
        t.socket!.onmessage!(msg(wu16({ recs: [] })));
        t.socket!.onmessage!(camMsg(-900, -2000));
        clock += 2000;
        t.socket!.onmessage!(msg(wu16({ recs: [] })));
        const wrongPosRejected = !t._lmCamFresh(clock) && !t._lmTileArrived(null, clock) && !t._lmCoverageOk(clock);
        /* Bounded recovery: permanently wrong-position camera cannot suppress tile renewal forever via world updates */
        for (let step = 0; step < 60 && t.socket!.closed === 0; step++) {
            clock += 500;
            t.socket!.onmessage!(msg(wu16({ recs: [] })));
            t._lmTileTick(clock);
        }
        const boundedWrongPosRecovery = t.socket!.closed > 0;
        check('#317: BR-only unverified move/clamp stays isolated, rejects obsolete & wrong-pos cameras, bounds recovery, and keeps FFA strict (' +
            JSON.stringify({ ffaEmptyGhostHeld, brProvisionalIsolated, preTargetNotSettled, liveAfterClamp, ffaStrictSettled, wrongPosRejected, boundedWrongPosRecovery }) + ')',
            ffaEmptyGhostHeld && brProvisionalIsolated && preTargetNotSettled && liveAfterClamp && ffaStrictSettled && wrongPosRejected && boundedWrongPosRecovery);
    }
    /* hunt3: onclose resets the reconnect budget of a socket that stayed open over 60 s (its backoff then
     * starts again at 1 s). resetConnectionState, which onclose runs before that check, clears _openedAt
     * (112416535d), so the check read 0: every drop of a long-stable tile or unit counted toward the
     * give-up after 8 and its delay kept doubling up to 30 s. A renewal that counts on purpose
     * (_lmQuarantineTileDelta: _openedAt 0 before its close) still counts. */
    {
        type QTile = FmTile & { _lmQuarantineTileDelta(reason: string): boolean; _reconnectAttempts: number };
        const ctx = fmEnv();
        ctx.lmSpecMode = 'full';
        const drop = (t: QTile, openFor: number, quarantine: boolean): string => {
            t._reconnectAttempts = 5;
            t._openedAt = Date.now() - openFor;
            const so = t.socket!, n0 = ctx._timers.length;
            if (quarantine) t._lmQuarantineTileDelta('probe');
            so.readyState = 3; so.onclose!();
            const tm = ctx._timers.length > n0 ? ctx._timers[ctx._timers.length - 1]!.ms : -1;
            return t._reconnectAttempts + '/' + tm;
        };
        const stable = drop(mk(ctx, { tile: 1 }) as QTile, 70000, false);
        const brief = drop(mk(ctx, { tile: 2 }) as QTile, 10000, false);
        const renewed = drop(mk(ctx, { tile: 3 }) as QTile, 70000, true);
        check('hunt3: a tile socket open over 60 s that drops starts its backoff again (attempts/delay ' + stable + ', want 1/1000); one open 10 s counts on (' + brief + ', want 6/30000); a quarantine renewal counts (' + renewed + ', want 6/30000)',
            stable === '1/1000' && brief === '6/30000' && renewed === '6/30000');
    }
    /* bhmb 1 (LM-R01): a Full Map tile quarantined (_lmQuarantineTileDelta) while messages of its own and
     * of a healthy tile wait in the tile queue, then its close event and its reconnect: the latch, its old
     * socket's queued messages and its world go, its new generation applies its own; the healthy tile
     * keeps its socket, generation and every message, in order */
    {
        type QTile = FmTile & { _lmQuarantineTileDelta(reason: string): boolean };
        const ctx = fmEnv(), a = mk(ctx, {}) as QTile, b = mk(ctx, { tile: 4 });
        const Sp = vm.runInContext('Spect', ctx) as { LM_TILE_Q_MS: number; _lmTQ: { q: unknown[]; head: number; bytes: number; dropped: number }; _lmTQRun(): void };
        const Q = Sp._lmTQ, drain = (): void => { for (let k = 0; k < 1000 && Q.head < Q.q.length; k++) Sp._lmTQRun(); };
        Sp.LM_TILE_Q_MS = 2;
        const sa = a.socket!, sb = b.socket!;
        sa.onmessage!(msg(wu16({ recs: [{ id: 100, x: 10, rgb: [1, 2, 3], name: 'A' }] }))); sb.onmessage!(msg(wu16({ recs: [{ id: 100, x: 10, rgb: [1, 2, 3], name: 'B' }] })));
        sa.onmessage!(cam17()); sb.onmessage!(cam17());
        drain();
        const genA = a.connectionGeneration, genB = b.connectionGeneration;
        sa.onmessage!(msg(wu16({ recs: [{ id: 100, x: 20 }] }))); sb.onmessage!(msg(wu16({ recs: [{ id: 100, x: 20 }] })));
        const latched = a._lmQuarantineTileDelta('probe') && a._lmQuarantineTileDelta('probe again') && sa.closed === 1 && a._lmTileQuarantined() && !b._lmTileQuarantined();
        const d0 = Q.dropped;
        sa.onmessage!(msg(wu16({ recs: [{ id: 100, x: 30 }] }))); sb.onmessage!(msg(wu16({ recs: [{ id: 100, x: 30 }] })));
        const notQueued = Q.dropped - d0 === 1;
        sa.readyState = 3; sa.onclose!();
        ctx.lmSpecMode = 'full';
        ctx._timers.pop()!.fn();
        Object.assign(a, { mapOffsetFixed: true, _lmSameFrame: true, _lmOri: 'VERIFIED', protocolKey: 0 });
        a.socket!.onmessage!(msg(wu16({ recs: [{ id: 500, x: 50, rgb: [1, 2, 3], name: 'N' }] })));
        drain();
        const bx = of(ctx, b, 100), faults = ctx.lmFmFaultSnapshot();
        check('bhmb 1 (LM-R01): a quarantined tile drops its queued and later messages, its reconnect clears the latch and starts a new generation with only its own world; the healthy tile keeps its socket, generation and every message (x ' + (bx ? bx.targetX : '-') + ')',
            latched && notQueued && a._lmTQShut === null && !a._lmTileQuarantined() && a.connectionGeneration > genA && a.socket !== sa && a._lmBadRun === 0 &&
            !of(ctx, a, 100) && !!of(ctx, a, 500) && !!bx && bx.targetX === 30 && b.connectionGeneration === genB && sb.closed === 0 && b._lmFresh() &&
            Q.bytes === 0 && faults.length === 1 && faults[0]!.kind === 'delta-gap' && faults[0]!.source === a.number && ctx._warns.length === 1);
    }
    /* bhmb 2 (GQ-R01, LM-R01): two tiles and a follow view queued, a playing unit beside them, under an
     * overload (LM_TILE_Q_MAX 8: every fourth round no slice runs, one slice comes 1.2 s late): each shed
     * renews one source at most, the playing unit is never queued or renewed, the follow view stays a
     * passive view through its renewals, and every passive source is served again after its renewal */
    {
        const ctx = fmEnv();
        let clock = 5000;
        class FakeDate extends Date { static override now(): number { return clock; } }
        Object.assign(ctx, { performance: { now: () => clock }, Date: FakeDate });
        ctx.lmSpecMode = 'full';
        type FTile = FmTile & { _lmFollow?: number; _lmPassiveView(): boolean };
        const a = mk(ctx, {}), b = mk(ctx, { tile: 4 }), f = mk(ctx, { tile: null }) as FTile, u = mk(ctx, { tile: null, player: true }) as FTile;
        f._lmFollow = 1;
        const Sp = vm.runInContext('Spect', ctx) as {
            LM_TILE_Q_MAX: number; _lmTQRun(): void; _lmTQShed(now: number, force: boolean): boolean;
            _lmTQ: { q: unknown[]; head: number; bytes: number; renewed: number; port: { postMessage(): void } | null };
        };
        const Q = Sp._lmTQ, max0 = Sp.LM_TILE_Q_MAX, shed0 = Sp._lmTQShed;
        let perShed = 0;
        Sp._lmTQShed = (now, force) => { const r0 = Q.renewed, v = shed0.call(Sp, now, force); perShed = Math.max(perShed, Q.renewed - r0); return v; };
        Q.port = { postMessage() { } };
        Sp.LM_TILE_Q_MAX = 8;
        const src: Record<string, FmTile> = { a, b, f, u }, keys = Object.keys(src);
        const handled: Record<string, number> = {}, renew: Record<string, number> = {}, direct: Record<string, number> = {};
        let inRun = false;
        const run = (): void => { inRun = true; try { Sp._lmTQRun(); } finally { inRun = false; } };
        for (const k of keys) {
            handled[k] = 0; renew[k] = 0; direct[k] = 0;
            src[k]!.onmessage = () => { handled[k] = (handled[k] || 0) + 1; if (!inRun) direct[k] = (direct[k] || 0) + 1; clock += 1; };
        }
        const send = (k: string, n: number): void => { for (let i = 0; i < n; i++) { const s = src[k]!.socket; if (s && s.onmessage) s.onmessage(msg(wu16({ recs: [{ id: 1, x: i }] }))); } };
        /* a renewed socket's close event, then its reconnect */
        const settle = (): void => {
            for (const k of keys) {
                const s = src[k]!.socket;
                if (s && s.closed && s.onclose) { renew[k] = (renew[k] || 0) + 1; s.readyState = 3; s.onclose(); const t = ctx._timers.pop(); if (t) t.fn(); }
            }
        };
        let served = '';
        for (let r = 0; r < 12; r++) {
            send('a', 3); send('b', 1); send('f', 2); send('u', 1);
            settle();
            if (r % 4 !== 3) { clock += r === 6 ? 1200 : 50; run(); settle(); }
        }
        for (let k = 0; k < 100 && Q.head < Q.q.length; k++) run();
        const h0 = Object.assign({}, handled);
        for (let r = 0; r < 2; r++) { clock += 50; send('a', 3); send('b', 1); send('f', 2); for (let k = 0; k < 100 && Q.head < Q.q.length; k++) run(); settle(); }
        for (const k of ['a', 'b', 'f']) served += k + ((handled[k] || 0) - (h0[k] || 0)) + ' ';
        Sp.LM_TILE_Q_MAX = max0; Sp._lmTQShed = shed0;
        const sum = keys.reduce((n, k) => n + (renew[k] || 0), 0);
        check('bhmb 2 (GQ-R01): mixed tile and follow-view shedding: one source per shed (' + perShed + '), renewals ' + JSON.stringify(renew) + ', handled ' + JSON.stringify(handled) + ', served after the overload ' + served.trim(),
            perShed === 1 && sum === Q.renewed && Q.renewed > 0 && renew['u'] === 0 && handled['u'] === 12 && direct['u'] === 12 && u.socket!.closed === 0 && !u._lmPassiveView() &&
            f._lmPassiveView() && direct['a'] === 0 && direct['b'] === 0 && direct['f'] === 0 && served.trim() === 'a6 b2 f4' && Q.bytes === 0);
    }
    /* bhmb 3 / 4: the real Spect with the real multibox registry (mb-players.js: lmMbPlayers,
     * lmMbRemoveUnit); a unit made as addBox makes it (a reserved slot, then attach) */
    type MbUnit = FmTile & {
        slotId: number; slotEpoch: number; active: boolean | null; _lmLife: number; closedByUser: boolean; _lmDeadIdle?: boolean;
        _lmOnProto102(v: DataView): void; _lm102(t: number, at?: unknown): boolean; _lmReconnectSoon(ms?: number): void; terminate(reason?: string): void;
    };
    type MbCtx = FmCtx & {
        lmMbPlayers: { reserve(): { slotId: number; slotEpoch: number }; attach(u: MbUnit): boolean; slots: unknown[] };
        lmMbRemoveUnit(u: MbUnit, reason: string): boolean; decodeMobileData: unknown; decodeCompressedMobileData: (b: Uint8Array, valid?: () => boolean) => Promise<unknown>;
        lmCounters: { n: Record<string, number>; inc(k: string): void };
    };
    const mbEnv = (more?: (ctx: MbCtx) => void): { ctx: MbCtx; unit: () => MbUnit } => {
        const ctx = fmEnv() as MbCtx;
        vm.runInContext('window.LMEvents = { _has: function () { return false; }, emit: function () {} }; application.showMenu = function () {};' +
            'var lmSpects = window.lmSpects = { remove: function (s) { var i = spects.indexOf(s); if (i >= 0) spects.splice(i, 1); } };', ctx);
        vm.runInContext(R('LMexpress/engine/core/multibox/mb-players.js'), ctx, { filename: 'mb-players.js' });
        if (more) more(ctx);
        ctx.lmCounters = { n: {}, inc(k: string) { this.n[k] = (this.n[k] || 0) + 1; } };
        /* a compressed opcode 102 envelope: its first byte names it */
        ctx.decodeMobileData = (u8: Uint8Array) => ({ uncompressedData: null, compressedData: new Uint8Array([u8[0]!]) });
        const unit = (): MbUnit => {
            const r = ctx.lmMbPlayers.reserve();
            const u = (vm.runInContext('(function (o) { var s = new Spect(o); spects.push(s); return s; })', ctx) as (o: object) => MbUnit)({ player: true, slotId: r.slotId, slotEpoch: r.slotEpoch });
            ctx.lmMbPlayers.attach(u);
            Object.assign(u, { integrity: true, mapOffsetFixed: true, _lmSameFrame: true, _lmOri: 'VERIFIED', protocolKey: 0, _openedAt: Date.now() });
            return u;
        };
        return { ctx, unit };
    };
    const p102 = (tag: number): DataView => new DataView(new Uint8Array([102, tag]).buffer);
    /* bhmb 3: slot reuse. P2 removed (lmMbRemoveUnit) and the next Add Player given its slot and its
     * source number: a late message and close event of the old socket, the old unit's reconnect timer
     * and its compressed 102 inflated late reach nothing of the new occupant (its own socket, generation,
     * epoch and cells). A death (terminate) keeps the slot: a game over of the life before, inflated
     * after the respawn, ends nothing (MB-R33) */
    {
        const { ctx, unit } = mbEnv();
        const gates: ((v: unknown) => void)[] = [];
        ctx.decodeCompressedMobileData = () => new Promise((res) => { gates.push(res); });
        const p2 = unit(), s2 = p2.socket!, late = { msg: s2.onmessage!, close: s2.onclose! };
        s2.onmessage!(msg(wu16({ recs: [{ id: 100, x: 10, rgb: [1, 2, 3], name: 'old' }] })));
        const seen: string[] = [];
        const spy = (u: MbUnit, tag: string): void => { const o = u._lm102; u._lm102 = function (this: MbUnit, t: number, at?: unknown) { const v = o.call(this, t, at); seen.push(tag + t + ':' + v); return v; }; };
        spy(p2, 'old');
        p2._lmOnProto102(p102(1));
        p2._lmReconnectSoon(500);
        const timer = ctx._timers[ctx._timers.length - 1]!;
        const removed = ctx.lmMbRemoveUnit(p2, 'removed') && !ctx.spects.includes(p2) && !of(ctx, p2, 100) && s2.closed === 1;
        const p3 = unit();
        spy(p3, 'new');
        p3.socket!.onmessage!(msg(wu16({ recs: [{ id: 200, x: 10, rgb: [1, 2, 3], name: 'new' }] })));
        const cell = of(ctx, p3, 200), sock = p3.socket, gen = p3.connectionGeneration, nSock = ctx._sockets.length;
        late.msg(msg(wu16({ recs: [{ id: 300, x: 10 }], removes: [200] })));
        late.close();
        timer.fn();
        gates.shift()!({ type: 62 });
        /* a death of the new occupant and its respawn, its life-1 game over inflated after it */
        p3.active = true; p3._lmLife = 1;
        p3._lmOnProto102(p102(2));
        p3.terminate();
        const died = (p3 as { active: boolean | null }).active === false;
        p3.active = true; p3._lmLife = 2; p3._lmDeadIdle = false;
        gates.shift()!({ type: 62 });
        setImmediate(() => {
            check('bhmb 3: slot reuse: the new occupant has slot 2 and source ' + p3.number + ' again (epoch ' + p3.slotEpoch + ' > ' + p2.slotEpoch + '); the old socket\'s late message and close, its reconnect timer and its late inflate change nothing of it (' + seen.join() + '); a game over of its life before, inflated after its respawn, ends nothing',
                removed && p3.number === p2.number && p3.slotId === 2 && p3.slotEpoch > p2.slotEpoch && ctx.lmMbPlayers.slots[2] === p3 &&
                of(ctx, p3, 200) === cell && !!cell && !cell.removed && !of(ctx, p3, 300) && p3.socket === sock && p3.connectionGeneration === gen && ctx._sockets.length === nSock &&
                died && p3.active === true && p3._lmLife === 2 && !p3._lmDeadIdle && seen.join() === 'new62:false' && ctx.lmCounters.n['obsoleteAsyncProto'] === 1 && ctx._errs.length === 0);
        });
    }
    /* bhmb 4 (LM-R01): a unit removed during its own compressed 102 inflate, through the real shared
     * inflate queue (native-proto.js: 4 at a time, then waiters; each stream held until the test lets it
     * go). Running: its result changes nothing and the queue's slot is given back. Waiting behind four
     * inflates of the main connection: it gave the queue no validity check, so once one slot came free
     * the removed unit's obsolete inflate ran before the main connection's live one; now it is skipped */
    fmInflateProbe = async (): Promise<void> => {
        const started: number[] = [], gates: (() => void)[] = [];
        const { ctx, unit } = mbEnv((c) => {
            Object.assign(c, {
                _lmProtoRoot: { lookupType: (n: string) => n === 'Data' ? {} : { decode: (u8: Uint8Array) => ({ type: u8[0] }) } },
                DecompressionStream: class {
                    writable = {};
                    readable = { getReader: () => { let step = 0; return { read: () => step++ === 0 ? new Promise((res) => { gates.push(() => res({ done: false, value: new Uint8Array([62]) })); }) : Promise.resolve({ done: true }), cancel: () => Promise.resolve(), releaseLock() { } }; } };
                },
                Blob: class {
                    tag: number;
                    constructor(parts: Uint8Array[]) { this.tag = parts[0]![0]!; }
                    stream() {
                        started.push(this.tag);
                        return { pipeThrough: (decoder: { readable: unknown }) => decoder.readable, pipeTo: () => Promise.resolve() };
                    }
                }
            });
            vm.runInContext(R('LMexpress/engine/core/world/native-proto.js'), c, { filename: 'native-proto.js' });
        });
        const tick = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
        const inQueue = (): string => vm.runInContext('_lmActiveInflates + "/" + _lmInflateWaiters.length', ctx) as string;
        /* running */
        const p2 = unit(), seen: number[] = [];
        const o2 = p2._lm102; p2._lm102 = function (this: MbUnit, t: number, at?: unknown) { seen.push(t); return o2.call(this, t, at); };
        p2._lmOnProto102(p102(7));
        await tick();
        ctx.lmMbRemoveUnit(p2, 'removed');
        while (gates.length) { gates.shift()!(); await tick(); }
        await tick(); await tick();
        const running = started.join() === '7' && seen.length === 0 && ctx.lmCounters.n['obsoleteAsyncProto'] === 1 && inQueue() === '0/0';
        /* waiting */
        started.length = 0;
        const p3 = unit(), mains: Promise<unknown>[] = [];
        for (let i = 0; i < 4; i++) mains.push(ctx.decodeCompressedMobileData(new Uint8Array([1]), () => true).catch((e: unknown) => e));
        await tick();
        p3._lmOnProto102(p102(9));
        await tick();
        ctx.lmMbRemoveUnit(p3, 'removed');
        mains.push(ctx.decodeCompressedMobileData(new Uint8Array([2]), () => true).catch((e: unknown) => e));
        await tick();
        gates.shift()!(); await tick(); await tick(); await tick();
        const next = started.slice(4).join();
        while (gates.length) { gates.shift()!(); await tick(); await tick(); }
        await Promise.all(mains);
        check('bhmb 4 (LM-R01): a unit removed during its own inflate: running, nothing of it applies and its slot is freed (' + (running ? 'ok' : started.join() + ' ' + seen.join() + ' ' + inQueue()) + '); waiting, the main connection\'s inflate takes the next free slot, the removed unit\'s never runs (next ' + next + ', started ' + started.join() + ')',
            running && next === '2' && started.join() === '1,1,1,1,2' && ctx.lmCounters.n['obsoleteAsyncProto'] === 2 && inQueue() === '0/0');
        /* bhmb 5 (LM-R01): one live unit's burst of 80 compressed 102s (its server, or inflates slowed by a
         * busy page) against the shared queue's 4 running and 64 waiting places. It filled them, so the main
         * connection's next compressed 102 was refused there (lmOverload: proto-account.js drops its socket)
         * and another unit's was lost. Now a unit holds at most LM_SPECT_INFLATE_MAX of them: the main
         * connection's and the other unit's are queued and inflated, the rest of the burst is counted */
        started.length = 0;
        const p4 = unit(), p5 = unit(), seen4: number[] = [], seen5: number[] = [];
        const o4 = p4._lm102; p4._lm102 = function (this: MbUnit, t: number, at?: unknown) { seen4.push(t); return o4.call(this, t, at); };
        const o5 = p5._lm102; p5._lm102 = function (this: MbUnit, t: number, at?: unknown) { seen5.push(t); return o5.call(this, t, at); };
        for (let i = 0; i < 80; i++) p4._lmOnProto102(p102(4));
        await tick();
        let mainErr = '';
        const main = ctx.decodeCompressedMobileData(new Uint8Array([3]), () => true).then(() => 'ok', (e: { message?: string; lmOverload?: boolean }) => { mainErr = (e && e.message) + (e && e.lmOverload ? ' (lmOverload)' : ''); return 'refused'; });
        p5._lmOnProto102(p102(5));
        await tick();
        const held = inQueue();
        while (gates.length) { gates.shift()!(); await tick(); await tick(); }
        const mainRes = await main;
        await tick(); await tick();
        const cap = vm.runInContext('typeof LM_SPECT_INFLATE_MAX === "number" ? LM_SPECT_INFLATE_MAX : 0', ctx) as number;
        check('bhmb 5 (LM-R01): a burst of 80 compressed 102s of one unit leaves the main connection\'s next inflate and another unit\'s their place in the shared queue (main ' + mainRes + (mainErr ? ': ' + mainErr : '') + ', unit P' + p5.slotId + ' ' + seen5.length + ', bursting unit ' + seen4.length + ' inflated, ' + (ctx.lmCounters.n['protoQueueOverflow'] || 0) + ' counted, queue held ' + held + ')',
            mainRes === 'ok' && seen5.length === 1 && seen4.length === cap && (ctx.lmCounters.n['protoQueueOverflow'] || 0) === 80 - cap && started.indexOf(3) >= 0 && inQueue() === '0/0');
        /* bhmb 6 (#240, LM-R01): as many players as profiles. Each unit's own 8 let 9 bursting units fill the
         * shared 64 waiting places again (the main connection refused, lmOverload); all units together now
         * hold at most LM_SPECT_INFLATE_ALL, so with 10 units bursting 20 each the main connection's next
         * compressed 102 is still queued and inflated */
        started.length = 0;
        const many = Array.from({ length: 10 }, () => unit());
        const seenMany: number[] = [], perUnit = new Map<MbUnit, number>();
        for (const u of many) { const o = u._lm102; u._lm102 = function (this: MbUnit, t: number, at?: unknown) { seenMany.push(t); perUnit.set(u, (perUnit.get(u) || 0) + 1); return o.call(this, t, at); }; }
        const share = vm.runInContext('typeof _lmSpectInflateShare === "function" ? _lmSpectInflateShare() : 0', ctx) as number;
        const over0 = ctx.lmCounters.n['protoQueueOverflow'] || 0;
        for (const u of many) for (let i = 0; i < 20; i++) u._lmOnProto102(p102(6));
        await tick();
        let mainErr6 = '';
        const main6 = ctx.decodeCompressedMobileData(new Uint8Array([3]), () => true).then(() => 'ok', (e: { message?: string; lmOverload?: boolean }) => { mainErr6 = (e && e.message) + (e && e.lmOverload ? ' (lmOverload)' : ''); return 'refused'; });
        await tick();
        const held6 = inQueue();
        while (gates.length) { gates.shift()!(); await tick(); await tick(); }
        const main6Res = await main6;
        await tick(); await tick();
        const all = vm.runInContext('typeof LM_SPECT_INFLATE_ALL === "number" ? LM_SPECT_INFLATE_ALL : 0', ctx) as number;
        const over6 = (ctx.lmCounters.n['protoQueueOverflow'] || 0) - over0;
        const fair = many.every((u) => (perUnit.get(u) || 0) === share);
        check('bhmb 6 (#240, LM-R01): 10 units bursting 20 compressed 102s each hold at most ' + all + ' places of the shared queue together, each its own share (' + share + ', of ' + all + ' over the players), so none is sealed for another\'s burst; the main connection\'s next inflate is queued and inflated (main ' + main6Res + (mainErr6 ? ': ' + mainErr6 : '') + ', units ' + seenMany.length + ' inflated, ' + over6 + ' counted, queue held ' + held6 + ')',
            all > 0 && all < 64 && share >= 1 && share < 8 && fair && main6Res === 'ok' && seenMany.length === 10 * share && seenMany.length <= all && over6 === 200 - 10 * share && started.indexOf(3) >= 0 && inQueue() === '0/0');
        for (const u of many) ctx.lmMbRemoveUnit(u, 'removed');

        /* Actual passive spectator caller and actual shared scheduler. Diagnostic jobs
         * stay optional, while P1 and P2-P6 use the existing mandatory decoder path. */
        started.length = 0;
        const auditCalls: number[] = [];
        const audit = { epoch: 1, add: (sp: FmTile) => auditCalls.push(sp.number), protoFields() { } };
        Object.assign(ctx, { _lmProtocolAuditEnabled: true, lmProtocolAudit: audit });
        const passive = [0, 1, 2].map(tile => mk(ctx, { tile }) as MbUnit);
        for (const t of passive) for (let i = 0; i < 4; i++) t._lmOnProto102(p102(8));
        await tick();
        const optionalBound = inQueue() === '1/8' && started.join() === '8' &&
            (ctx.lmCounters.n['protoAuditDropped'] || 0) === 3;
        const primary = ctx.decodeCompressedMobileData(new Uint8Array([3]));
        p5._lmOnProto102(p102(5));
        await tick();
        const direct = started.join() === '8,3,5' && inQueue() === '3/8';
        gates.splice(1, 2).forEach(resolve => resolve());
        await primary;
        await tick();
        const mandatoryFirst = seen5.length === 2 && auditCalls.length === 1 && inQueue() === '1/8';
        audit.epoch++;
        while (gates.length) { gates.shift()!(); await tick(); }
        await tick();
        check('RA-05-01: actual passive 102 path is optional, loss counted separately; P1 and P5 proceed, old audit epoch cannot publish ' +
            JSON.stringify({ optionalBound, direct, mandatoryFirst, auditCalls, counters: ctx.lmCounters.n, queue: inQueue() }),
            optionalBound && direct && mandatoryFirst && auditCalls.length === 1 &&
            (ctx.lmCounters.n['protoAuditDropped'] || 0) === 3 && inQueue() === '0/0');

        /* RA-05-02: actual Spect submission with controlled decoder settlement.
         * Change one owner key at a time; no artificial reset of shared counters. */
        const quotaProbe = () => {
            const h = mbEnv();
            type Gate = { tag: number; valid: () => boolean; optional: boolean; resolve: (v: unknown) => void; reject: (v: unknown) => void };
            const pending: Gate[] = [];
            const hctx = h.ctx;
            const decode = (b: Uint8Array, valid?: () => boolean, options?: { optional?: boolean }) =>
                new Promise<unknown>((resolve, reject) => pending.push({ tag: b[0]!, valid: valid || (() => true), optional: !!options?.optional, resolve, reject }));
            hctx.decodeCompressedMobileData = decode;
            const ownerOf = vm.runInContext('(sp) => _lm102Owners.get(sp)', hctx) as (sp: MbUnit) => { inflates: number; sealed?: boolean; failed?: boolean; auditSub: { count: number } | null };
            const finish = (gs: Gate[], fail = false) => gs.forEach(g => fail ? g.reject(new Error('fixture rejection')) : g.resolve({ type: g.tag }));
            return { ...h, pending, decode, ownerOf, finish };
        };
        for (const change of ['socket', 'generation', 'slot', 'reconnect'] as const) {
            const h = quotaProbe(), u = h.unit(), calls: number[] = [];
            u._lm102 = t => { calls.push(t); return false; };
            for (let i = 0; i < 8; i++) u._lmOnProto102(p102(11));
            const old = h.ownerOf(u), previous = h.pending.splice(0);
            if (change === 'socket') u.socket = { ...u.socket! };
            else if (change === 'generation') u.connectionGeneration++;
            else if (change === 'slot') u.slotEpoch++;
            else u.connect();
            for (let i = 0; i < 8; i++) u._lmOnProto102(p102(20));
            const current = h.ownerOf(u), next = h.pending.splice(0);
            const admitted = previous.length === 8 && next.length === 8 && old !== current && current.inflates === 8 &&
                previous.every(g => !g.valid()) && next.every(g => g.valid() && !g.optional);
            h.finish(previous, change === 'generation');
            await tick();
            u._lmOnProto102(p102(31));
            const isolated = old.inflates === 0 && current.inflates === 8 && !h.pending.length && calls.length === 0;
            h.finish(next);
            await tick();
            check('RA-05-02: player quota replacement ' + change + ', late settlement cannot release current reservation',
                admitted && isolated && current.inflates === 0 && calls.join() === Array(8).fill(20).join());
        }
        for (const change of ['socket', 'audit epoch', 'audit instance'] as const) {
            const h = quotaProbe(), u = mk(h.ctx, {}) as MbUnit, calls: number[] = [];
            const audit = { epoch: 1, add: (_sp: FmTile, _layer: string, type: number) => calls.push(type), protoFields() { } };
            Object.assign(h.ctx, { _lmProtocolAuditEnabled: true, lmProtocolAudit: audit });
            for (let i = 0; i < 4; i++) u._lmOnProto102(p102(11));
            const old = h.ownerOf(u).auditSub!, previous = h.pending.splice(0);
            if (change === 'socket') u.socket = { ...u.socket! };
            else if (change === 'audit epoch') audit.epoch++;
            else Object.assign(h.ctx, { lmProtocolAudit: { ...audit } });
            for (let i = 0; i < 4; i++) u._lmOnProto102(p102(20));
            const current = h.ownerOf(u).auditSub!, next = h.pending.splice(0);
            const admitted = old !== current && previous.length === 4 && next.length === 4 && current.count === 4 &&
                previous.every(g => !g.valid()) && next.every(g => g.valid() && g.optional);
            h.finish(previous, change === 'audit instance');
            await tick();
            u._lmOnProto102(p102(31));
            const isolated = old.count === 0 && current.count === 4 && !h.pending.length && !calls.length;
            h.finish(next);
            await tick();
            check('RA-05-02: diagnostic sub-quota replacement ' + change + ', late settlement isolated',
                admitted && isolated && current.count === 0 && calls.join() === Array(4).fill(20).join());
        }
        for (const player of [false, true]) {
            const h = quotaProbe(), u = player ? h.unit() : mk(h.ctx, {}) as MbUnit;
            Object.assign(h.ctx, { _lmProtocolAuditEnabled: true, lmProtocolAudit: { epoch: 1, add() { }, protoFields() { } } });
            h.ctx.decodeCompressedMobileData = () => { throw new Error('synchronous fixture fault'); };
            u._lmOnProto102(p102(11));
            const owner = h.ownerOf(u);
            const reserved = player ? owner.inflates === 1 : owner.auditSub?.count === 1;
            await tick();
            const released = player ? owner.inflates === 0 : owner.auditSub?.count === 0;
            h.ctx.decodeCompressedMobileData = h.decode;
            u._lmOnProto102(p102(11));
            const sameGenBehavior = player ? (owner.sealed === true && owner.failed === true && h.pending.length === 0) : h.pending.length === 1;
            if (player) {
                u.connectionGeneration++;
                u._lmOnProto102(p102(11));
            }
            const nextOwner = h.ownerOf(u);
            const recovered = h.pending.length === 1;
            h.finish(h.pending);
            await tick();
            check('RA-05-02: synchronous decoder throw releases captured reservation (player=' + player + ')',
                reserved && released && sameGenBehavior && recovered &&
                (player ? nextOwner.inflates === 0 : owner.auditSub?.count === 0));
        }
        /* #309 B-DIAG-06: throwing optional lmProtocolAudit never breaks lmSendCipherSequence cipher shift or player 102 drain */
        {
            const h = quotaProbe(), u = h.unit(), seen: number[] = [];
            u._lm102 = t => { seen.push(t); return false; };
            Object.assign(h.ctx, {
                _lmProtocolAuditEnabled: true,
                lmProtocolAudit: {
                    epoch: 1,
                    add: () => { throw new Error('diag audit add'); },
                    protoFields: () => { throw new Error('diag audit fields'); },
                    sent: () => { throw new Error('diag audit sent'); }
                }
            });
            const rgSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8').replace(/\r\n/g, '\n');
            const rgCtx = vm.createContext({
                _lmProtocolAuditEnabled: true,
                disableIntegrity: false,
                clientProfiler: null,
                lmProtocolAudit: { sent: () => { throw new Error('diag audit sent'); } }
            });
            (rgCtx as Record<string, unknown>)['window'] = rgCtx;
            vm.runInContext(sourceAst.symbols(rgSrc, 'runtime-globals.js').symbol('lmSendCipherSequence'), rgCtx);
            const sendSeq = (rgCtx as unknown as { lmSendCipherSequence(s: unknown, m: DataView, e: boolean, ma: boolean): boolean }).lmSendCipherSequence;
            const sender = {
                clientKey: 100,
                shiftMessage: (v: DataView) => v,
                shiftKey: (k: number) => k + 7,
                sendBuffer: () => true
            };
            const cipherOk = sendSeq(sender, new DataView(new ArrayBuffer(2)), true, true);
            u._lmOnProto102(p102(11));
            h.finish(h.pending);
            await tick();
            check('#309 B-DIAG-06: throwing lmProtocolAudit preserves clientKey shift and player 102 delivery',
                cipherOk === true && sender.clientKey === 107 && seen.join() === '11');
        }
    };
}

/* ---- 9. #116 D2 / D3: the look provenance diagnostics and the share gate ----
 * mb-feed-match.js, mb-looks.js and mb-twins.js in a vm, cells as plain objects. D2: a look's colour
 * change reaching a piece of another account, and a piece leaving its account's look for the plain
 * one (D1's regression), are noted in the fault ring with no account number; the colours as before.
 * D3: the share gives a colour for good only on its hide step's evidence (the pair's twin link and
 * this step's index; _lmMbSameCell, the other proof, stubbed true); a refused share still made each
 * copy's own store; C-share's skip passes only pairs the whole step leaves before _lmMbShareClear
 * (so the gate keeps it exact). */
interface LkLook { k: string; c: string; a: number; ka: number; f: boolean }
interface LkCell {
    id: number; spectator?: number; _lmGen?: number; _lmRawId?: number; accID?: number; x: number; y: number; size: number;
    color: string; _lmRawColor: string; _lmSrvName: string; removed: boolean; _lmMbLookE?: LkLook | null; _lmMbLookT?: number; _lmMbTwin?: LkCell | null;
}
interface LkFault { kind: string; source: number; generation: number; raw: number; a: number; b: number; c: number; d: number }
interface LkCtx {
    dev: boolean; scCalls: number; keptSaid: boolean | null;
    legendmod: { time: number; cells: LkCell[] };
    lmMbLookPut(src: number, gen: number, raw: string, name: string, colour: string, auth: boolean, cell: LkCell | null, px: number, py: number, pr: number): LkLook;
    lmMbApplyLook(c: LkCell, e: LkLook): boolean;
    _lmMbLookAccount(c: LkCell, first: boolean): void;
    _lmMbLookAt(k: string, colour: string, t: number, force: boolean, name?: string): LkLook;
    lmMbShareLook(h: LkCell, d: LkCell): void;
    _lmMbShareClear(h: LkCell, d: LkCell): boolean;
    _lmMbGridFor(LM: unknown): void;
    lmFmFaultSnapshot(): LkFault[];
    lmFmFaultReset(): void;
}
{
    const lx = { console: { log() { }, warn() { } }, dev: false, scCalls: 0, keptSaid: null } as unknown as LkCtx & Record<string, unknown>;
    lx['window'] = lx;
    vm.createContext(lx);
    vm.runInContext('var legendmod = window.legendmod = { serverType: "agario", integrity: true, gameMode: ":ffa", time: 1000, cells: [], indexedCells: {} };' +
        'window.lmCounters = { n: {}, inc(k) { this.n[k] = (this.n[k] || 0) + 1; } }; window.clientProfiler = { isEnabled() { return window.dev === true; } }; window.spects = [];', lx);
    for (const rel of ['LMexpress/engine/core/multibox/mb-feed-match.js', 'LMexpress/engine/core/multibox/mb-looks.js', 'LMexpress/engine/core/multibox/mb-twins.js']) {
        vm.runInContext(fs.readFileSync(path.join(_root, rel), 'utf8'), lx, { filename: rel });
    }
    const cell = (o: Partial<LkCell>): LkCell => Object.assign({ id: 0, x: 0, y: 0, size: 100, color: '', _lmRawColor: '', _lmSrvName: '', removed: false }, o);
    /* D2: two accounts' players of one name and server colour on tile 2, apart (FM-C01 separates them) */
    const A = cell({ id: 1, spectator: 2, _lmGen: 1, _lmRawId: 1, accID: 11, x: 0, color: '#aa0000', _lmRawColor: '#112233', _lmSrvName: 'X' });
    const B = cell({ id: 2, spectator: 2, _lmGen: 1, _lmRawId: 2, accID: 22, x: 2000, color: '#aa0000', _lmRawColor: '#112233', _lmSrvName: 'X' });
    const e = lx.lmMbLookPut(2, 1, '#112233', 'X', '#aa0000', false, null, 0, 0, 100);
    lx.lmMbApplyLook(A, e); lx.lmMbApplyLook(B, e);
    lx._lmMbLookAccount(A, true); lx._lmMbLookAccount(B, true);
    const ne = B._lmMbLookE!, apart = ne !== e && ne.ka === 22 && B.color === '#112233' && A.color === '#aa0000' && lx.lmFmFaultSnapshot().length === 0;
    lx.legendmod.time = 2000;
    lx.lmMbApplyLook(B, lx.lmMbLookPut(2, 1, '#112233', 'X', '#112233', false, B, 2000, 0, 100));
    const keptOwn = B._lmMbLookE === ne && lx.lmFmFaultSnapshot().length === 0;
    /* the D1 regression: the record put without its known cell takes the plain look again */
    lx.lmMbApplyLook(B, lx.lmMbLookPut(2, 1, '#112233', 'X', '#112233', false, null, 2000, 0, 100));
    const back = lx.lmFmFaultSnapshot();
    lx._lmMbLookAt(e.k, '#000001', 1, false, 'X');
    const spread = lx.lmFmFaultSnapshot();
    lx._lmMbLookAt(e.k, '#000002', 1, true, 'X');
    const forced = lx.lmFmFaultSnapshot().length;
    const d2 = apart && keptOwn && back.length === 1 && back[0].kind === 'look-key-change' && back[0].source === 2 && back[0].generation === 1 && back[0].raw === 2 && back[0].a === 1 &&
        spread.length === 2 && spread[1].kind === 'look-account-conflict' && spread[1].raw === 2 && A.color === '#000002' && B.color === '#000002' && forced === 2 &&
        spread.every((f) => ![f.a, f.b, f.c, f.d].some((v) => v === 11 || v === 22));
    check('#116 D2: an account piece leaving its look for the plain one is one look-key-change (a 1: recoloured), a plain colour change reaching another account\'s piece one look-account-conflict; colours as before, a team colour and the known cell none; no account number recorded' +
        (d2 ? '' : ' | ' + [apart, keptOwn].join() + ' ' + JSON.stringify(spread)), d2);
    /* D3: a copy H on tile 2 hidden behind the main copy D (older look), one cell, no other copy */
    lx.lmFmFaultReset();
    vm.runInContext('_lmMbFeed[2] = true; _lmMbSameCell = function () { return true; };', lx);
    const H = cell({ id: 5, spectator: 2, _lmGen: 1, _lmRawId: 5, x: 5000, y: 5000, color: '#aaaaaa', _lmRawColor: '#aaaaaa', _lmSrvName: 'Y', _lmMbLookT: 5 });
    const D = cell({ id: 6, x: 5000, y: 5000, color: '#bbbbbb', _lmRawColor: '#bbbbbb', _lmSrvName: 'Y', _lmMbLookT: 3 });
    lx.legendmod.cells = [H, D];
    H._lmMbTwin = D;
    const noIndex = lx._lmMbShareClear(H, D);
    lx.lmMbShareLook(H, D);
    const refused = !noIndex && H.color === '#aaaaaa' && D.color === '#bbbbbb' && !!H._lmMbLookE && !!D._lmMbLookE && H._lmMbLookE !== D._lmMbLookE;
    lx._lmMbGridFor(lx.legendmod);
    H._lmMbTwin = null;
    const notTwin = lx._lmMbShareClear(H, D);
    H._lmMbTwin = D;
    const proven = lx._lmMbShareClear(H, D);
    lx.dev = true;
    lx.lmMbShareLook(H, D);
    const conv = lx.lmFmFaultSnapshot();
    const d3 = refused && !notTwin && proven && H.color === '#bbbbbb' && D.color === '#bbbbbb' && conv.length === 1 && conv[0].kind === 'look-converged' &&
        conv[0].source === 2 && conv[0].raw === 5 && conv[0].a === 0 && conv[0].b === 2 && conv[0].c === 0xaaaaaa && conv[0].d === 0xbbbbbb;
    check('#116 D3: no index or no twin link is no proof (refused: each copy keeps its colour, its own look stored); this step\'s twin and index share the older look, a look-converged in the developer mode (shown 0, evidence 2: older, the colours)' +
        (d3 ? '' : ' | ' + [refused, notTwin, proven, H.color].join() + ' ' + JSON.stringify(conv)), d3);
    /* C-share stays exact: wherever _lmMbShareKept passes a pair, the whole step reaches no _lmMbShareClear and writes nothing */
    vm.runInContext('var _k0 = _lmMbShareKept, _c0 = _lmMbShareClear; _lmMbShareKept = function (h, d, L) { window.keptSaid = _k0(h, d, L); return false; };' +
        '_lmMbShareClear = function (h, d) { window.scCalls++; return _c0(h, d); }; _lmMbIdViewF[0] = _lmMbIdViewF[2] = _lmMbFrame;', lx);
    const said: string[] = [];
    const H2 = cell({ id: 7, spectator: 2, _lmGen: 1, _lmRawId: 7, x: 8000, y: 8000, color: '#cccccc', _lmRawColor: '#cccccc', _lmSrvName: 'Z', _lmMbLookT: 9 });
    const D2 = cell({ id: 8, x: 8000, y: 8000, color: '#dddddd', _lmRawColor: '#dddddd', _lmSrvName: 'Z', _lmMbLookT: 4 });
    lx.dev = false;
    for (const [h, d] of [[H, D], [H, D], [H, D], [H2, D2], [H2, D2]] as [LkCell, LkCell][]) {
        if (h === H2 && h._lmMbTwin !== d) {
            lx.legendmod.cells = [H, D, H2, D2]; h._lmMbTwin = d; lx.legendmod.time++;
            vm.runInContext('_lmMbFrame++; _lmMbIdViewF[0] = _lmMbIdViewF[2] = _lmMbFrame;', lx);
            lx._lmMbGridFor(lx.legendmod);
        }
        const before = [h.color, d.color, h._lmMbLookE, d._lmMbLookE], sc = lx.scCalls;
        lx.lmMbShareLook(h, d);
        const same = before[0] === h.color && before[1] === d.color && before[2] === h._lmMbLookE && before[3] === d._lmMbLookE;
        said.push((lx.keptSaid ? 'kept' : 'step') + ':' + (lx.scCalls - sc) + (same ? '' : 'w'));
    }
    const exact = said.every((s) => !s.startsWith('kept') || s === 'kept:0') && said.filter((s) => s === 'kept:0').length >= 2 && said[3] === 'step:1w' && H2.color === '#dddddd' &&
        lx.lmFmFaultSnapshot().length === 1;
    check('#116 D3 / C-share: a pair the skip passes takes no _lmMbShareClear and no write in the whole step (' + said.join() + '); a pair to share is not passed and is gated; no look-converged with the developer mode off', exact);
    /* a colourless copy (its connection never got a colour for that id: an add record cut or
     * refused) was passed over, so a main copy "anonym #0" with no colour stayed grey while a tile's
     * copy of it had the colour. Not proven (no twin link): it keeps none; proven: it takes the
     * other copy's colour, for the copies only (no look stored); two colourless copies get none. */
    const H3 = cell({ id: 9, spectator: 2, _lmGen: 1, _lmRawId: 9, x: 12000, y: 12000, color: '#3c9a1e', _lmRawColor: '#43ab22', _lmSrvName: 'anonym #0', _lmMbLookT: 6 });
    const D3 = cell({ id: 10, x: 12000, y: 12000, _lmSrvName: 'anonym #0' });
    const E3 = cell({ id: 11, spectator: 2, _lmGen: 1, _lmRawId: 11, x: 15000, y: 15000, _lmSrvName: 'anonym #1' });
    const F3 = cell({ id: 12, x: 15000, y: 15000, _lmSrvName: 'anonym #1' });
    lx.legendmod.cells = [H, D, H2, D2, H3, D3, E3, F3]; lx.legendmod.time++;
    vm.runInContext('_lmMbFrame++; _lmMbIdViewF[0] = _lmMbIdViewF[2] = _lmMbFrame;', lx);
    lx._lmMbGridFor(lx.legendmod);
    lx.lmMbShareLook(H3, D3);
    const unproven = D3.color;
    H3._lmMbTwin = D3; E3._lmMbTwin = F3;
    lx.lmMbShareLook(H3, D3);
    lx.lmMbShareLook(E3, F3);
    const took = !unproven && D3.color === '#3c9a1e' && H3.color === '#3c9a1e' && !D3._lmMbLookE && !E3.color && !F3.color;
    check('a colourless copy takes the colour of the copy proven to be its cell (none without the proof, none from another colourless copy; no look stored): "anonym #0" ' +
        JSON.stringify([unproven, D3.color, F3.color]), took);
}

/* ---- 10. PERF-05: the main connection's pellets come from a capped pool (the real cell class) ----
 * The client of section 1 with the source's real cell class (cell-index.js .. cell-model.js with the
 * pellet pool of cell-pool.js) and the Full Map food reference's records (spect/anchors.js): after a
 * warm-up, eaten and removed pellets are the next ones (no object made), the pool stays within its cap,
 * the lists stay whole, a pellet something still holds is never kept, a renewed one is a new cell, and
 * a cached food record dies with its pellet (also when the object comes back under the same id). */
interface PoolCell extends Record<string, unknown> { id: number; removed: boolean; isFood: unknown; _lmPoolN?: number | undefined }
interface PoolGrid { n: number }
interface PoolCtx {
    lmMainFoodPool?: PoolCell[]; LM_PELLET_POOL: number;
    lmPelletPut(pool: PoolCell[], c: PoolCell): boolean;
    lmPelletTake(pool: PoolCell[], id: number, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean, shortMass: boolean, virusMassShots: boolean): PoolCell;
    ogarbasicassembly: new (id: number, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean, isPlayer: boolean, shortMass: boolean, virusMassShots: boolean) => PoolCell;
    lmAnchorGrid(): PoolGrid;
    lmAnchorPut(g: PoolGrid, x: number, y: number, size: number, src: number, a: null, u: null, f: PoolCell): void;
    lmAnchorRecLive(g: PoolGrid, i: number): boolean;
}
{
    const src = _lmReadSource(srcFile).replace(/\r\n/g, '\n'), END = '    }).call(ogarbasicassembly.prototype);\n';
    const P = client(src), g = P.g as unknown as PoolCtx & vm.Context;
    vm.runInContext('var _lmMbFrame = 0;\n' + src.slice(src.indexOf('    function quickSwapDelete('), src.indexOf(END) + END.length) + '\n' +
        fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'spect', 'anchors.js'), 'utf8'), g);
    const pool = g.lmMainFoodPool;
    if (!pool) check('PERF-05: the source has the main pellet pool (cell-pool.js lmMainFoodPool)', false);
    else {
        reset(P, 'agario');
        const food = (): PoolCell[] => P.food as unknown as PoolCell[], idx = (): Record<number, PoolCell> => P.indexedCells as unknown as Record<number, PoolCell>;
        const put = (bytes: number[]): void => P.handleMessage(view(bytes));
        const pellet = (id: number): RecSpec => ({ id, x: (id * 37) % 3000, y: (id * 91) % 3000, size: 12, food: true, color: [1, 2, 3] });
        const live: number[] = [], back: number[] = [];
        let next = 1, made = 0, over = 0;
        /* n records: every other one an id removed before (back, at its place), the others new */
        const recs = (n: number): RecSpec[] => Array.from({ length: n }, (_v, i) => { const id = i % 2 && back.length ? back.shift()! : next++; live.push(id); return pellet(id); });
        const inv = (): string => {
            const ids = new Set<number>();
            for (const c of food()) { if (c.removed || ids.has(c.id) || idx()[c.id] !== c) return 'pellet ' + c.id; ids.add(c.id); }
            if ((P.cells as unknown as PoolCell[]).some((c) => c.isFood)) return 'a pellet in LM.cells';
            return food().length === live.length ? '' : 'LM.food ' + food().length + ' of ' + live.length;
        };
        put(world([], recs(2000).concat([{ id: 900000, x: 0, y: 0, size: 300, color: [9, 9, 9], name: 'E' }]), []));
        const seen = new WeakSet<object>();
        for (let u = 0; u < 300; u++) {
            const eats: number[][] = [], rems: number[] = [], gone: number[] = [];
            for (let i = 0; i < 20; i++) { const id = live.splice((u * 7 + i * 13) % live.length, 1)[0]!; gone.push(id); if (i < 10) eats.push([900000, id]); else rems.push(id); }
            put(world(eats, recs(20), rems));
            back.push(...gone);
            for (const c of food()) { if (u >= 5 && !seen.has(c)) made++; seen.add(c); }
            if (pool.length > g.LM_PELLET_POOL) over++;
        }
        check('PERF-05 a: 300 updates eat 10, remove 10 and add 20 of 2000 pellets (10 new ids, 10 back): after 5 no pellet object is made (' + made + ') and the pool stays within ' + g.LM_PELLET_POOL,
            made === 0 && over === 0 && pool.length > 0);
        const inv1 = inv();
        (P as unknown as { flushCellsData(keep: boolean): void }).flushCellsData(true);
        live.length = back.length = 0;
        put(world([], recs(300), []));
        const inv2 = inv();
        check('PERF-05 b: after the churn and after a ClearAll each pellet of LM.food is listed once, not removed, its id in indexedCells, none in LM.cells (' + (inv1 || inv2 || 'ok') + ')', !inv1 && !inv2);
        const mk = (): PoolCell => { const c = new g.ogarbasicassembly(5, 0, 0, 10, '#fff', true, false, false, false, false); c.removed = true; return c; };
        const held: [string, (c: PoolCell) => void][] = [['live', (c) => { c.removed = false; }], ['_lmFoodEnt', (c) => { c['_lmFoodEnt'] = {}; }], ['_lmMbSeenF', (c) => { c['_lmMbSeenF'] = 1; }],
            ['accID', (c) => { c['accID'] = 7; }], ['redrawed', (c) => { c['redrawed'] = 1; }], ['removedCells', (c) => { c['_removedIdx'] = P.removedCells.push(c as unknown as MalformedCell) - 1; }]];
        const kept = held.filter(([, f]) => { const c = mk(); f(c); return g.lmPelletPut([], c); }).map(([k]) => k);
        P.removedCells.length = 0;
        const clean = mk(), mine: PoolCell[] = [], cleanOk = g.lmPelletPut(mine, clean) && clean['spectator'] === 0;
        check('PERF-05 c: a pellet something holds is not kept (' + (kept.join() || 'none kept') + '), a free one is (no connection\'s after)', !kept.length && cleanOk);
        Object.assign(clean, { x: 9, targetNick: 'n', _lmFoodX: 4, _lmMbLook: 'look', _lmEaten: true, time: 5 });
        const re = g.lmPelletTake(mine, 6, 1, 2, 11, '#abc', true, false, false, false), fresh = new g.ogarbasicassembly(6, 1, 2, 11, '#abc', true, false, false, false, false);
        const differ = Object.keys(fresh).filter((k) => k !== '_lmPoolN' && (fresh[k] && typeof fresh[k] === 'object' ? String(fresh[k]) !== String(re[k]) : !Object.is(fresh[k], re[k])));
        check('PERF-05 d: a pellet made new is a new cell: its keys in the constructor\'s order, no field of its previous life (' + (differ.join() || 'none') + ')',
            re === clean && Object.keys(re).join() === Object.keys(fresh).join() && !differ.length && re._lmPoolN === 1);
        const grid = g.lmAnchorGrid(), f = food()[0]!, fid = f.id;
        g.lmAnchorPut(grid, 0, 0, 12, 0, null, null, f);
        const was = g.lmAnchorRecLive(grid, 0);
        put(world([[900000, fid]], [pellet(next)], []));
        const other = idx()[next] === f && !g.lmAnchorRecLive(grid, 0);
        put(world([[900000, next]], [pellet(fid)], []));
        const same = idx()[fid] === f && !g.lmAnchorRecLive(grid, 0);
        g.lmAnchorPut(grid, 0, 0, 12, 0, null, null, f);
        check('PERF-05 e: a cached Full Map food record of a main pellet dies when the pellet is eaten and its object is the next pellet (another id, then its own id again); a new record of it counts',
            was && other && same && g.lmAnchorRecLive(grid, 1));
    }
}

/* ---- 11. #119: a fault while a whole world update is applied ----
 * The packet passed the walk; then a step of its apply throws (injected: vanillaskins in a record, a
 * cell's removeCell in the remove list, as a callback of the apply could). The update is not
 * committed (no freeze-detector stamp, not a valid packet) and the error still leaves handleMessage,
 * but the packet's own deletions (its eat victims and remove list) are applied: a delta sends a
 * removal once, so one lost kept the cell in the world for good while the next updates went on as
 * healthy. Expanding Land asks for its resync (opcode 206: ClearAll and every cell added again). */
{
    const out: string[] = [];
    const app = L.g['application'] as Record<string, unknown>;
    let resync = 0;
    app['sendResyncRequest'] = () => { resync++; };
    /* the Full Map diagnostics' fault ring (mb-feed-match.js lmFmFault): kind, source, deletions left */
    const faults: string[] = [];
    L.g['lmFmFault'] = (kind: string, source: number, _gen: number, _raw: number, left: number) => { faults.push(kind + ':' + source + ':' + left); };
    for (const [kind, legacy] of [['agario', false], ['expandingland', false], ['private', true]] as [string, boolean][]) {
        reset(L, kind);
        resync = 0;
        L['_lmWuFaultAt'] = 0;
        L['lastValidPacket'] = 1;
        feed(world([], [
            { id: 31, x: 10, y: 10, size: 150, color: [9, 1, 1], name: 'Big' },
            { id: 32, x: 20, y: 20, size: 40, color: [1, 9, 1], name: 'Small' },
            { id: 33, x: 30, y: 30, size: 60, color: [1, 1, 9], name: 'Gone' },
            { id: 34, x: 40, y: 40, size: 60, color: [9, 9, 1], name: 'Gone too' }
        ], [], legacy));
        const stamp = L._lmLastWorldUpdate = 7, valid = L['lastValidPacket'];
        const skins = L['vanillaskins'];
        L['vanillaskins'] = (name: string) => { if (name === 'Boom') throw new Error('injected record fault'); };
        let threw = '';
        try { feed(world([[31, 32]], [{ id: 35, x: 1, y: 1, size: 50, color: [5, 5, 5], name: 'Boom' }, { id: 31, x: 12, y: 12, size: 151 }], [33, 34], legacy)); } catch (e) { threw = (e as Error).message; }
        L['vanillaskins'] = skins;
        const ids = Object.keys(L.indexedCells).join();
        const a = [threw === 'injected record fault', !L.indexedCells[32] && !L.indexedCells[33] && !L.indexedCells[34], L._lmLastWorldUpdate === stamp, L['lastValidPacket'] === valid, resync === (kind === 'expandingland' ? 1 : 0)];
        /* a fault in the eats or the remove list itself: the other eats and removals of the packet still go */
        feed(world([], [{ id: 36, x: 50, y: 50, size: 60, color: [2, 2, 2], name: 'Stuck' }, { id: 37, x: 60, y: 60, size: 60, color: [3, 3, 3], name: 'Next' },
            { id: 38, x: 11, y: 11, size: 40, color: [4, 4, 4], name: 'Stuck eat' }, { id: 39, x: 12, y: 12, size: 40, color: [5, 5, 4], name: 'Next eat' }], [], legacy));
        for (const id of [36, 38]) (L.indexedCells[id] as unknown as { removeCell: () => void }).removeCell = () => { throw new Error('injected removal fault'); };
        threw = '';
        try { feed(world([[31, 38], [31, 39]], [], [36, 37], legacy)); } catch (e) { threw = (e as Error).message; }
        a.push(threw === 'injected removal fault', [37, 39].every((id) => !L.indexedCells[id] && L.cells.every((c) => c.id !== id)) && !!L.indexedCells[36]);
        /* an eaten id a record of the same packet added again stays (the eats are not applied again
         * after the records began) */
        L['vanillaskins'] = (name: string) => { if (name === 'Boom') throw new Error('injected record fault'); };
        try { feed(world([[31, 39]], [{ id: 39, x: 12, y: 12, size: 40, color: [5, 5, 4], name: 'Again' }, { id: 40, x: 1, y: 1, size: 50, color: [5, 5, 5], name: 'Boom' }], [], legacy)); } catch (e) { threw = (e as Error).message; }
        L['vanillaskins'] = skins;
        a.push(!!L.indexedCells[39] && !L.indexedCells[39]!.removed);
        /* the next update applies and commits as before */
        feed(world([], [{ id: 31, x: 14, y: 14, size: 152 }], [], legacy));
        a.push(L._lmLastWorldUpdate !== stamp && L.indexedCells[31]!.targetX === 14);
        /* three faults within 5 s: Expanding Land was asked for one resync, not one per packet */
        a.push(resync === (kind === 'expandingland' ? 1 : 0));
        out.push(kind + ':' + a.map((v) => v ? 1 : 0).join('') + ' [' + ids + ']');
    }
    delete app['sendResyncRequest'];
    check('#119: a fault while a valid world update is applied is not committed and still throws, and the packet\'s eat victims and removals are applied (also past a removal that throws); Expanding Land asks for its resync, once within 5 s (' + out.join(' | ') + ')',
        out.every((s) => /:1111111111 /.test(s)));
    delete L.g['lmFmFault'];
    check('#119: each fault is one delta-apply-fault entry of the fault ring (source 0, the deletions that could not be applied: ' + faults.join() + ')',
        faults.join() === Array(3).fill('delta-apply-fault:0:0,delta-apply-fault:0:2,delta-apply-fault:0:0').join());
    /* #146 LM-B53 (pass 14a): the 5 s are the asked connection's own: a fault of another server (or a replay)
     * just before does not hold back the first request of the Expanding Land connection after it, nor
     * one Expanding Land connection's fault the next one's; the same connection still asks once */
    {
        const boom = (kind: string, seq: number): void => {
            if (kind) { reset(L, kind); L['_connectSeq'] = seq; }
            const skins = L['vanillaskins'];
            L['vanillaskins'] = (name: string) => { if (name === 'Boom') throw new Error('injected record fault'); };
            try { feed(world([], [{ id: 35, x: 1, y: 1, size: 50, color: [5, 5, 5], name: 'Boom' }], [], false)); } catch (e) { /* the injected fault */ }
            L['vanillaskins'] = skins;
        };
        app['sendResyncRequest'] = () => { resync++; };
        resync = 0;
        L['_lmWuFaultAt'] = 0;
        boom('agario', 1);
        const afterOther = resync;
        boom('expandingland', 2);
        const afterEl = resync;
        boom('', 2);
        const sameConn = resync;
        boom('expandingland', 3);
        check('#146 LM-B53 (pass 14a): a fault of another server just before does not throttle the first Expanding Land resync; the next Expanding Land connection asks again, the same one once in 5 s (' + [afterOther, afterEl, sameConn, resync].join() + ')',
            afterOther === 0 && afterEl === 1 && sameConn === 1 && resync === 2);
        delete app['sendResyncRequest'];
    }

    /* #146 RA-04-06: failed EL sendResyncRequest does not consume the 5 s resync cooldown; real app-party-state helper returns boolean and retries after 1 s backoff while throttling sub-second bursts */
    {
        const partySrc = _lmReadSource(path.join(_root, 'LMexpress/engine/core/app/app-party-state.js'));
        const appObj = L.g['application'] as Record<string, unknown>;
        const sendResync = vm.runInContext('({' + testHelpers.needBlock(partySrc, 'sendResyncRequest() {', 'app-party-state.js') + '}).sendResyncRequest', L.g as vm.Context) as () => boolean;
        appObj['sendResyncRequest'] = sendResync;
        let sendSucceeds = false, sendCalls = 0, nowMs = 20000;
        const origDate = L.g['Date'];
        L.g['Date'] = { now: () => nowMs };
        reset(L, 'expandingland');
        L['_connectSeq'] = 10;
        L['_lmWuFaultAt'] = 0; L['_lmWuFaultKey'] = 0; L['_lmWuFaultTryAt'] = 0; L['_lmWuFaultTryKey'] = 0;
        L['createView'] = (n: number) => new DataView(new ArrayBuffer(n));
        L['isSocketOpen'] = () => true;
        L['sendMessage'] = () => { sendCalls++; return sendSucceeds; };
        const boomAt = (t: number): void => {
            nowMs = t;
            const skins = L['vanillaskins'];
            L['vanillaskins'] = (name: string) => { if (name === 'Boom') throw new Error('injected record fault'); };
            try { feed(world([], [{ id: 35, x: 1, y: 1, size: 50, color: [5, 5, 5], name: 'Boom' }], [], false)); } catch (e) { /* injected fault */ }
            L['vanillaskins'] = skins;
        };
        boomAt(20000); /* fails */
        const at20k = sendCalls;
        boomAt(20500); /* within 1 s retry backoff -> skipped */
        const at20500 = sendCalls;
        sendSucceeds = true;
        boomAt(21000); /* >= 1 s after failed attempt -> retries and succeeds */
        const at21k = sendCalls;
        boomAt(25001); /* within 5 s of successful send at 21000 -> throttled */
        const at25k = sendCalls;
        boomAt(26001); /* > 5 s after 21000 -> allowed again */
        const at26k = sendCalls;
        L.g['Date'] = origDate;
        delete L['isSocketOpen']; delete L['sendMessage']; delete L['createView'];
        delete appObj['sendResyncRequest'];
        check('#146 RA-04-06: failed Expanding Land resync attempt retries after 1 s backoff instead of consuming 5 s cooldown (' + [at20k, at20500, at21k, at25k, at26k].join() + ')',
            at20k === 1 && at20500 === 1 && at21k === 2 && at25k === 2 && at26k === 3);
    }

    /* #146 RA-04-03, RA-04-05 & RE-AUDIT TAB 04 same-socket abort: invalid compressed inner packets (cut [64], NaN 33-byte 64, unknown 199), failed-key 241 close and same-socket uncommitted world replacement never stamp lastValidPacket or clear handshake watchdog */
    {
        const rdW = (rel: string): string => _lmReadSource(path.join(_root, rel));
        const noop = (): void => { };
        let clearedWatch = 0, rxConn = 0, wuRx = 0, closed241 = 0, nowMs = 20000;
        const ctrs: Record<string, number> = {};
        const wCtx: Record<string, unknown> = {
            console: { log: noop, info: noop, warn: noop, error: noop },
            consoleMsgLM: '[LM]',
            Date: { now: () => nowMs }, Math, ArrayBuffer, DataView, Uint8Array, Array, Object, Number, String, RangeError, Error, TextDecoder,
            performance: { now: () => 1000 },
            setTimeout: () => 0,
            clearTimeout: () => { clearedWatch++; },
            lmCounters: { inc: (k: string) => { ctrs[k] = (ctrs[k] || 0) + 1; } },
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            LMEvents: { _has: () => false, emit: noop },
            defaultmapsettings: {}, application: {}, drawRender: {}, core: {}, master: {}, ogario: {}, userBots: { startedBots: false },
            _lmRecLive: false, _lmIsRecording: () => false, _lmRecPush: noop,
            _isExpandingLandClient: () => false, lmMbDeathMenuDue: () => true, lmIsReplayConn: () => false
        };
        const wLm: Record<string, unknown> = {
            serverType: 'agario', socket: { readyState: 1, close() { closed241++; } }, _connectSeq: 1,
            _lmConnWatchTimer: 77, _lmConnState: 'handshaking', lastValidPacket: 123,
            _lmBadPktN: 0, _lmIgnPktN: 0, _lmAbortedPktN: 0, _lmWuBadN: 0, _lmND: { msgAt: 0 },
            ws: 'wss://live-arena-test.agar.io:443', indexedCells: Object.create(null), cells: [], food: [], viruses: [], removedCells: [],
            playerCells: [], playerCellIDs: [], leaderboard: [], vector: [[0, 0]], vnr: 0, play: false,
            setMapOffset: noop, addSpect: noop, countPps: noop,
            _lmConnRx() { rxConn++; wLm['_lmConnState'] = 'open'; },
            _lmWuRx() { wuRx++; },
            onMobileData: noop
        };
        wCtx['lmProtocolAdapterFor'] = () => ({ onMessage(c: { handleMessage(d: DataView): void }, m: { data: ArrayBuffer }) { c.handleMessage(new DataView(m.data)); } });
        wCtx['legendmod'] = wCtx['LM'] = wCtx['ogario'] = wLm;
        wCtx['window'] = wCtx;
        vm.createContext(wCtx);
        testHelpers.loadCoordSpaces(wCtx);
        vm.runInContext(byteReaderSrc, wCtx);
        for (const rel of [
            'LMexpress/engine/core/protocols/opcode-readers.js',
            'LMexpress/engine/core/world/map-bounds.js',
            'LMexpress/engine/core/world/ws-receive.js',
            'LMexpress/engine/core/world/ws-packet-guard.js',
            'LMexpress/engine/core/world/packet-dispatcher.js',
            'LMexpress/engine/core/world/proto-arena.js',
            'LMexpress/engine/core/world/private-world-updates.js',
            'LMexpress/engine/core/world/agar-world-updates.js'
        ]) {
            vm.runInContext(rdW(rel), wCtx, { filename: rel });
        }
        const onMsg = (wLm as { onMessage(m: { data: ArrayBuffer }): void }).onMessage.bind(wLm);
        let innerBytes: Uint8Array = new Uint8Array([64]);
        wLm['decompressMessage'] = () => Object.assign(innerBytes, {
            readUInt8: (o: number) => innerBytes[o],
            readDoubleLE: (o: number) => new DataView(innerBytes.buffer, innerBytes.byteOffset, innerBytes.byteLength).getFloat64(o, true)
        });
        const feed255 = (u8: Uint8Array): void => { innerBytes = u8; onMsg({ data: new Uint8Array([255, 1, 0, 0, 0, 1]).buffer }); };
        const bad0 = Number(wLm['_lmBadPktN'] || 0), ign0 = Number(wLm['_lmIgnPktN'] || 0);
        feed255(new Uint8Array([64]));
        const nanB = new Uint8Array(33); nanB[0] = 64; new DataView(nanB.buffer).setFloat64(1, NaN, true);
        feed255(nanB);
        const badAfterBorders = Number(wLm['_lmBadPktN'] || 0) - bad0;
        feed255(new Uint8Array([199]));
        const ignAfterUnknown = Number(wLm['_lmIgnPktN'] || 0) - ign0;
        const after03 = wLm['lastValidPacket'] === 123 && wLm['_lmConnWatchTimer'] === 77 && clearedWatch === 0 && rxConn === 0 &&
            badAfterBorders === 2 && ignAfterUnknown === 1 && ctrs['invalidPackets'] === 2;

        /* RA-04-05: 241 with connectionIntegrity=true and generateClientKey returning null closes socket once and rejects packet */
        wLm['connectionIntegrity'] = true;
        wLm['generateClientKey'] = () => null;
        onMsg({ data: new Uint8Array([241, 1, 0, 0, 0]).buffer });
        const badAfter241 = Number(wLm['_lmBadPktN'] || 0) - bad0;
        const after05 = closed241 === 1 && wLm['lastValidPacket'] === 123 && wLm['_lmConnWatchTimer'] === 77 &&
            clearedWatch === 0 && rxConn === 0 && badAfter241 === 3;
        wLm['connectionIntegrity'] = false;

        /* Same-socket world abort (RE-AUDIT TAB 04): updateCells replaces indexedCells on same sock/seq and returns false */
        const origUpdate = wLm['updateCells'];
        wLm['updateCells'] = function () { wLm['indexedCells'] = Object.create(null); return false; };
        onMsg({ data: new Uint8Array([16, 0, 0]).buffer });
        feed255(new Uint8Array([16, 0, 0]));
        wLm['updateCells'] = origUpdate;
        const afterAbort = wLm['lastValidPacket'] === 123 && wLm['_lmConnWatchTimer'] === 77 && clearedWatch === 0 && rxConn === 0 && wuRx === 0 && Number(wLm['_lmAbortedPktN'] || 0) === 2;

        /* Normal valid control: ClearAll (18) / valid compressed 64 advances lastValidPacket and clears watchdog */
        nowMs = 25000;
        const okB = new Uint8Array(33); okB[0] = 64;
        const od = new DataView(okB.buffer);
        od.setFloat64(1, -7000, true); od.setFloat64(9, -7000, true); od.setFloat64(17, 7000, true); od.setFloat64(25, 7000, true);
        feed255(okB);
        const afterCommit = wLm['lastValidPacket'] === 25000 && wLm['_lmConnWatchTimer'] === null && clearedWatch === 1 && rxConn === 1;

        const okTab04 = after03 && after05 && afterAbort && afterCommit;
        check('#146 RA-04-03, RA-04-05 & same-socket abort: compressed bad/unknown inner packets, null-key 241 close and aborted world updates never stamp lastValidPacket or clear handshake watchdog' +
            (okTab04 ? '' : ' (' + JSON.stringify({ after03, after05, afterAbort, afterCommit, badAfterBorders, ignAfterUnknown, badAfter241, closed241, lastValid: wLm['lastValidPacket'], timer: wLm['_lmConnWatchTimer'], wuRx, clearedWatch, rxConn, ctrs }) + ')'),
            okTab04);
    }
}
/* #146 LM-COMBO-WORLD-REENTRY: an event of a world update's apply (here the free spectate follow's eat
 * callback, as LMEvents 'kill' or a script could) starts another connection synchronously (new socket,
 * generation and world, a cell 33 of its own): the rest of the old update (its record 34, its removal of
 * 33) is not put into the new world and it is not committed there (no freeze-detector stamp) */
{
    reset(L, 'agario');
    feed(world([], [
        { id: 31, x: 10, y: 10, size: 150, color: [9, 1, 1], name: 'Eater' },
        { id: 32, x: 20, y: 20, size: 40, color: [1, 9, 1], name: 'Victim' },
        { id: 33, x: 30, y: 30, size: 60, color: [1, 1, 9], name: 'A33' }
    ], []));
    const Lx = L as unknown as Record<string, unknown>;
    const stamp = L._lmLastWorldUpdate = 7;
    let fresh: MalformedCell | null = null;
    let readiness = 0;
    Lx['_lmND'] = { live: true, seq: 1, msgAt: 0, wMsgAt: 0, worldApplied: false };
    Lx['_lmWuRx'] = () => { readiness++; };
    Lx['_lmSpecCell'] = {};
    Lx['_lmSpecCellEaten'] = () => {
        Lx['socket'] = {};
        Lx['_connectSeq'] = (+(Lx['_connectSeq'] as number || 0)) + 1;
        Object.assign(L, { cells: [], food: [], viruses: [], removedCells: [], playerCells: [], playerCellIDs: [], indexedCells: {} });
        const Ctor = L.g['ogarbasicassembly'] as unknown as new (id: number, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean) => MalformedCell;
        fresh = new Ctor(33, 500, 500, 80, '#abcdef', false, false);
        L.cells.push(fresh);
        L.indexedCells[33] = fresh;
    };
    let threw = '';
    try { feed(world([[31, 32]], [{ id: 34, x: 1, y: 1, size: 50, color: [5, 5, 5], name: 'Old34' }], [33])); } catch (e) { threw = (e as Error).message; }
    delete Lx['_lmSpecCell']; delete Lx['_lmSpecCellEaten'];
    const ids = Object.keys(L.indexedCells).join();
    check('#146 LM-COMBO-WORLD-REENTRY: a world started by an eat event during an update keeps its own cells (' + ids + ', ' + L.cells.length +
        ' cell, stamp ' + L._lmLastWorldUpdate + (threw ? ', threw ' + threw : '') + '), gets none of the old update\'s records or removals and no commit stamp',
        !threw && !!fresh && ids === '33' && L.indexedCells[33] === fresh && !(fresh as MalformedCell).removed && L.cells.length === 1 && L._lmLastWorldUpdate === stamp);
    check('#146 RA-01-03: aborted eat update never marks replacement world ready', readiness === 0);
    delete Lx['_lmND']; delete Lx['_lmWuRx'];
    delete Lx['socket']; delete Lx['_connectSeq'];
}

/* #146 RA-01-03: a held update needs a complete layout even without a retained identity map. */
{
    for (const pack of [(p: number[]) => p, compressed]) {
        reset(L, 'agario');
        L['_spawnTransitGate'] = true;
        let readiness = 0;
        L['_lmND'] = { live: true, seq: 1, msgAt: 0, wMsgAt: 0, worldApplied: false };
        L['_lmWuRx'] = () => { readiness++; };
        feed(pack([16]));
        const rejected = readiness === 0;
        feed(pack(world([], [], [])));
        check('#146 RA-01-03: held malformed opcode 16 cannot grant readiness; valid held update can', rejected && Number(readiness) === 1);
        delete L['_lmND']; delete L['_lmWuRx'];
    }
    /* A private layout with a zero sentinel ends its remove list early. It is valid
     * held traffic but must never be scanned as an agar/legacy identity list. */
    reset(L, 'garix');
    L['_spawnTransitGate'] = true;
    const retained = new Map<number, unknown>([[123, { name: 'kept' }]]);
    L._lmCellIdentity = retained;
    let privateReady = 0;
    L['_lmND'] = { live: true, seq: 1, msgAt: 0, wMsgAt: 0, worldApplied: false };
    L['_lmWuRx'] = () => { privateReady++; };
    feed([16]);
    const privateRejected = privateReady === 0;
    feed([16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0]);
    check('#146 RA-01-03: held private sentinel layout validates without touching the agar identity map',
        privateRejected && Number(privateReady) === 1 && retained.size === 1 && retained.has(123));
    delete L['_lmND']; delete L['_lmWuRx'];
    reset(L, 'agario');
}
/* #146 RA-01-04: a replacement created in the commit hook must not receive the old death check. */
{
    reset(L, 'agario');
    let deaths = 0, readiness = 0, hooks = 0;
    const oldDeath = L['_lmOwnDeathCheck'], oldHooks = L.g['_lmHooks'];
    L['_lmOwnDeathCheck'] = () => { deaths++; };
    L['_lmND'] = { live: true, seq: 1, msgAt: 0, wMsgAt: 0, worldApplied: false };
    L['_lmWuRx'] = () => { readiness++; };
    L.g['_lmHooks'] = { has: (n: string) => n === 'worldCommitted', emit(n: string) {
        if (n !== 'worldCommitted') return;
        hooks++;
        L['socket'] = {};
        L['_connectSeq'] = (+(L['_connectSeq'] as number || 0)) + 1;
    } };
    try {
        feed(world([], [], []));
        check('#146 RA-01-04: commit callback replacement receives no stale death check or readiness',
            hooks === 1 && deaths === 0 && readiness === 0);
    } finally {
        L['_lmOwnDeathCheck'] = oldDeath; L.g['_lmHooks'] = oldHooks;
        delete L['_lmND']; delete L['_lmWuRx']; delete L['socket']; delete L['_connectSeq'];
    }
}

/* #146 Tab 01 re-audit: ClearAll must not restore a superseded world's saved own ids or camera. */
{
    reset(L, 'expandingland');
    const oldFlush = L['flushCellsData'];
    const oldDr = L.g['drawRender'];
    const dr = { camX: 7, camY: 8 };
    L.g['drawRender'] = dr;
    L['play'] = true; L['socket'] = {}; L['_connectSeq'] = 1;
    L.playerCellIDs = [11]; L['_playerCellIDSet'] = new Set([11]);
    dr.camX = 7; dr.camY = 8;
    L['flushCellsData'] = () => {
        L['socket'] = {}; L['_connectSeq'] = 2;
        L.playerCellIDs = [22]; L['_playerCellIDSet'] = new Set([22]);
        L._lmCellIdentity = new Map([[22, { name: 'new' }]]);
        dr.camX = 99; dr.camY = 100;
    };
    try {
        feed([18]);
        check('#146 re-audit: ClearAll replacement keeps new IDs, identity and camera',
            L.playerCellIDs.join() === '22' && L._lmCellIdentity?.has(22) && dr.camX === 99 && dr.camY === 100);
    } finally {
        L['flushCellsData'] = oldFlush; L.g['drawRender'] = oldDr;
        delete L['socket']; delete L['_connectSeq'];
        reset(L, 'agario');
    }
}
/* Same-socket worldFlush reentry, using the real flush and ClearAll methods. */
{
    reset(L, 'expandingland');
    const oldDr = L.g['drawRender'], oldHooks = L.g['_lmHooks'];
    const dr = { camX: 7, camY: 8 };
    L.g['drawRender'] = dr;
    L['socket'] = {}; L['_connectSeq'] = 1; L['play'] = true;
    L.playerCellIDs = [11]; L['_playerCellIDSet'] = new Set([11]);
    L._lmCellIdentity = new Map([[11, { name: 'old' }]]);
    const resetWorld = L['_lmWorldReset'] as (scope: string, why: string) => void;
    L.g['_lmHooks'] = { has: () => false, emit(n: string) {
        if (n !== 'worldFlush') return;
        resetWorld.call(L, 'replay', 'nested same-socket reset');
        L.playerCellIDs = [22]; L['_playerCellIDSet'] = new Set([22]);
        L._lmCellIdentity = new Map([[22, { name: 'new' }]]);
        L['ghostCells'] = [{ id: 22 }]; L['Waves'] = [22]; L['srvViewMinX'] = 123;
        dr.camX = 99; dr.camY = 100;
    } };
    try {
        feed([18]);
        check('#146 re-audit: real ClearAll and flush stop at a nested same-socket world reset',
            L.playerCellIDs.join() === '22' && L._lmCellIdentity?.has(22) &&
            (L['ghostCells'] as unknown[]).length === 1 && (L['Waves'] as unknown[]).length === 1 &&
            L['srvViewMinX'] === 123 && dr.camX === 99 && dr.camY === 100);
    } finally {
        L.g['drawRender'] = oldDr; L.g['_lmHooks'] = oldHooks;
        delete L['socket']; delete L['_connectSeq'];
        reset(L, 'agario');
    }
}
/* Removal callbacks can replace the index on the same socket (replay reset) or a new connection.
 * Both the normal remove loop and the shared fault loop must stop before touching a reused id. */
{
    const R = L.g['LmByteReader'] as new (b: ArrayBuffer, off: number, len: number) => Uint8Array;
    const raw = Uint8Array.from([2, 0, 1, 0, 0, 0, 2, 0, 0, 0]);
    const resetWorld = L['_lmWorldReset'] as (scope: string, why: string) => void;
    const fault = L['_lmWuFault'] as (v: Uint8Array, off: number, rem: number) => void;
    const remove = L['_lmWuRemovals'] as (v: Uint8Array, off: number, mem: null) => void;
    for (const isFault of [false, true]) for (const same of [false, true]) {
        reset(L, 'agario');
        L['socket'] = {}; L['_connectSeq'] = 1; L['_lmWuStep'] = 1;
        let newRemoved = 0, oldRemoved = 0;
        const second = { removeCell() { newRemoved++; } } as unknown as MalformedCell;
        L.indexedCells = {
            1: { removeCell() {
                oldRemoved++;
                if (!same) { L['socket'] = {}; L['_connectSeq'] = 2; }
                resetWorld.call(L, 'replay', 'test reentry');
                L.indexedCells[2] = second;
            } } as unknown as MalformedCell,
            2: { removeCell() { oldRemoved++; } } as unknown as MalformedCell
        };
        const v = new R(raw.buffer, 0, raw.length);
        if (isFault) fault.call(L, v, 0, 0);
        else remove.call(L, v, 0, null);
        check('#146 re-audit: ' + (isFault ? 'fault' : 'normal') + ' remove loop stops on ' + (same ? 'same-socket reset' : 'new socket'),
            oldRemoved === 1 && newRemoved === 0 && L.indexedCells[2] === second);
    }
    delete L['socket']; delete L['_connectSeq'];
    reset(L, 'agario');
}
/* A same-socket world replacement during an eat must not apply the later records or commit. */
{
    reset(L, 'agario');
    const oldEats = L['_lmWuEats'];
    const resetWorld = L['_lmWorldReset'] as (scope: string, why: string) => void;
    L['socket'] = {}; L['_connectSeq'] = 1;
    L._lmLastWorldUpdate = 7;
    L['_lmWuEats'] = () => { resetWorld.call(L, 'replay', 'test same socket reset'); return false; };
    try {
        feed(world([], [{ id: 34, x: 1, y: 1, size: 50, color: [5, 5, 5], name: 'Old34' }], []));
        check('#146 re-audit: same-socket reset during eat aborts old records and commit',
            Object.keys(L.indexedCells).length === 0 && L._lmLastWorldUpdate === 7);
    } finally {
        L['_lmWuEats'] = oldEats; delete L['socket']; delete L['_connectSeq'];
        reset(L, 'agario');
    }
}


/* #146 Tab 01: a listener can replace the session within one eat event, before recording
 * bookkeeping. Preserve the normal notification and suppress only obsolete effects. */
{
    const oldEvents = L.g['LMEvents'], oldLive = L.g['_lmRecLive'], oldRec = L.g['_lmRecEv'];
    const oldFollow = L['_lmSpecCellEaten'], oldSpec = L['_lmSpecCell'];
    const eatEvents = L['_lmWuEatEvents'] as (e: number, eater: unknown, v: number, victim: unknown, own: boolean, size: number) => void;
    try {
        for (const mode of ['normal', 'follow', 'kill']) {
            reset(L, 'agario');
            L['socket'] = {}; L['_connectSeq'] = 1; L['_lmSpecCell'] = {};
            let kills = 0, recs = 0;
            const swap = (): void => { L['socket'] = {}; L['_connectSeq'] = 2; L.indexedCells = {}; };
            L['_lmSpecCellEaten'] = () => { if (mode === 'follow') swap(); };
            L.g['LMEvents'] = { _has: (n: string) => n === 'kill', emit(n: string) { if (n === 'kill') { kills++; if (mode === 'kill') swap(); } } };
            L.g['_lmRecLive'] = true; L.g['_lmRecEv'] = () => { recs++; };
            eatEvents.call(L, 1, { isPlayerCell: true, size: 100 }, 2, { size: 80, targetNick: 'Victim' }, false, 80);
            check('#146 re-audit: eat effects belong to the original session (' + mode + ')',
                mode === 'normal' ? kills === 1 && recs === 1 :
                    kills === (mode === 'kill' ? 1 : 0) && recs === 0);
        }
    } finally {
        L.g['LMEvents'] = oldEvents; L.g['_lmRecLive'] = oldLive; L.g['_lmRecEv'] = oldRec;
        L['_lmSpecCellEaten'] = oldFollow; L['_lmSpecCell'] = oldSpec;
        delete L['socket']; delete L['_connectSeq'];
        reset(L, 'agario');
    }
}
/* A record phase that invokes an extension callback must not continue publishing later records. */
{
    const R = L.g['LmByteReader'] as new (b: ArrayBuffer, off: number, len: number) => Uint8Array;
    const oldId = L['_lmWuRecIdentity'], oldLook = L['_lmWuRecLook'], oldCell = L['_lmWuRecCell'], oldApply = L['_lmWuRecApply'];
    const records = L['_lmWuRecords'] as (v: Uint8Array, off: number, mem: null, tok: number) => number;
    try {
        for (const mode of ['normal', 'look', 'apply']) {
            reset(L, 'agario');
            L['socket'] = {}; L['_connectSeq'] = 1;
            const seen: string[] = [];
            const swap = (): void => { L['socket'] = {}; L['_connectSeq'] = 2; L.indexedCells = {}; };
            L['_lmWuRecIdentity'] = () => { };
            L['_lmWuRecLook'] = (_rec: unknown, id: number) => { if (mode === 'look' && id === 1) swap(); };
            L['_lmWuRecCell'] = (_rec: unknown, id: number) => { seen.push('cell:' + L['_connectSeq'] + ':' + id); return {}; };
            L['_lmWuRecApply'] = (_rec: unknown, id: number) => { seen.push('apply:' + L['_connectSeq'] + ':' + id); if (mode === 'apply' && id === 1) swap(); };
            const raw = Uint8Array.from(world([], [{ id: 1, x: 1, y: 1, size: 50 }, { id: 2, x: 2, y: 2, size: 50 }], []));
            records.call(L, new R(raw.buffer, 0, raw.length), 3, null, 0);
            check('#146 re-audit: record loop stops after an ownership-changing callback (' + mode + ')',
                mode === 'normal' ? seen.join() === 'cell:1:1,apply:1:1,cell:1:2,apply:1:2' :
                    mode === 'look' ? seen.length === 0 : seen.join() === 'cell:1:1,apply:1:1');
        }
    } finally {
        L['_lmWuRecIdentity'] = oldId; L['_lmWuRecLook'] = oldLook; L['_lmWuRecCell'] = oldCell; L['_lmWuRecApply'] = oldApply;
        delete L['socket']; delete L['_connectSeq'];
        reset(L, 'agario');
    }
}

/* #126 A10, A25: with Liquid running (LM._lmLqRt), a main world update opens its accepted motion after
 * the walk, stages the accepted position of each record whose cell holds a slot (not a pellet's) and
 * publishes them only at its commit (source 0, this socket's generation); a fault while it is applied
 * drops them and commits nothing; without Liquid nothing is called */
{
    reset(L, 'agario');
    const log: string[] = [];
    const lq = { feed: [] as unknown[], en: 0, mtk: 0 };
    const skins = L['vanillaskins'];
    Object.assign(L, {
        _lmLqRt: lq, _connectSeq: 3,
        liquidEatsDrop() { }, liquidFeedSeen() { }, liquidFeeds() { }, liquidEatsCommit() { },
        liquidMotionOpen(src: number, gen: number, at: number, sp: unknown) { lq.mtk = 9; log.push('open:' + src + ':' + gen + ':' + (at > 0) + ':' + sp); return 9; },
        liquidMotionStage(tok: number, _s: unknown, c: MalformedCell, x: number, y: number) { log.push('stage:' + tok + ':' + c.id + ':' + x + ':' + y); },
        liquidMotionCommit(src: number, gen: number, sp: unknown) { log.push('commit:' + src + ':' + gen + ':' + sp); lq.mtk = 0; return 1; },
        liquidMotionDrop(tok: number) { if (tok && lq.mtk === tok) { lq.mtk = 0; log.push('drop:' + tok); } }
    });
    feed(world([], [{ id: 61, x: 5, y: 6, size: 100, color: [1, 2, 3], name: 'A' }], []));
    (L.indexedCells[61] as MalformedCell & { _lmLq?: object })._lmLq = {};
    feed(world([], [{ id: 61, x: 7, y: 8, size: 100 }, { id: 62, x: 1, y: 1, size: 10, food: true }], []));
    const stamp = L._lmLastWorldUpdate = 7;
    L['vanillaskins'] = (name: string) => { if (name === 'Boom') throw new Error('injected record fault'); };
    let threw = '';
    try { feed(world([], [{ id: 61, x: 9, y: 9, size: 100 }, { id: 63, x: 1, y: 1, size: 50, color: [5, 5, 5], name: 'Boom' }], [])); } catch (e) { threw = (e as Error).message; }
    L['vanillaskins'] = skins;
    const faulted = threw === 'injected record fault' && L._lmLastWorldUpdate === stamp;
    L['_lmLqRt'] = null;
    const n = log.length;
    feed(world([], [{ id: 61, x: 11, y: 11, size: 100 }], []));
    const want = ['open:0:3:true:null', 'commit:0:3:null', 'open:0:3:true:null', 'stage:9:61:7:8', 'commit:0:3:null', 'open:0:3:true:null', 'stage:9:61:9:9', 'drop:9'];
    check('#126 A10: a main world update stages a slot\'s accepted position and publishes it only at its commit; a faulted one drops it; without Liquid nothing (' + log.join(' ') + ')',
        faulted && log.length === n && log.join() === want.join());
}
/* #146 Tab 01: the completed packet's finally must not clear a newer Liquid transaction
 * opened by a synchronous commit callback in the same socket, generation and cell index. */
{
    reset(L, 'agario');
    const oldHooks = L.g['_lmHooks'];
    const keys = ['_lmLqRt', 'liquidMotionOpen', 'liquidMotionCommit', 'liquidMotionDrop',
        'liquidEatsDrop', 'liquidEatsCommit', 'liquidFeeds'] as const;
    const saved = keys.map(k => L[k]);
    const rt = { mtk: 0, mok: 0, en: 0, feed: [] as string[] };
    let seq = 0;
    Object.assign(L, {
        _lmLqRt: rt,
        liquidMotionOpen() { if (rt.mtk) return 0; rt.mok = 0; return rt.mtk = ++seq; },
        liquidMotionCommit() { rt.mok = rt.mtk; rt.mtk = 0; return 0; },
        liquidMotionDrop(tok: number) { if (rt.mtk === tok) rt.mtk = 0; },
        liquidEatsDrop() { rt.en = 0; rt.mok = 0; },
        liquidEatsCommit() { rt.en = 0; },
        liquidFeeds() { rt.feed.length = 0; }
    });
    try {
        L.g['_lmHooks'] = { has: (n: string) => n === 'worldCommitted', emit() { } };
        feed(world([], [], []));
        const healthy = rt.mtk === 0 && rt.en === 0 && rt.feed.length === 0;
        L.g['_lmHooks'] = { has: (n: string) => n === 'worldCommitted', emit(n: string) {
            if (n !== 'worldCommitted') return;
            (L['liquidMotionOpen'] as () => number)();
            rt.feed.push('replacement'); rt.en = 1;
        } };
        feed(world([], [], []));
        check('#146 final audit: old Liquid cleanup preserves a newer same-world token and its staging',
            healthy && Number(rt.mtk) === 3 && Number(rt.en) === 1 && rt.feed.join() === 'replacement');
    } finally {
        L.g['_lmHooks'] = oldHooks;
        keys.forEach((k, i) => { L[k] = saved[i]; });
        reset(L, 'agario');
    }
}
/* #119 F1: the same on Sigmally (its own layout: i16 position, 3 bytes and a string after the flags;
 * an eater 0 ends its eats): a fault while a walked update is applied still applies its eats and
 * removals, commits nothing and throws */
{
    const sig = (eats: number[][], recs: { id: number; size?: number; name?: string }[], removes: number[]): number[] => {
        const w = writer();
        w.u8(16).u16(eats.length);
        eats.forEach((e) => { w.u32(e[0]!); if (e[0]) w.u32(e[1]!); }); /* an eater 0 is 4 bytes */
        recs.forEach((r) => { w.u32(r.id).u16(r.id * 3).u16(r.id * 5).u16(r.size || 60).u8(2 | (r.name != null ? 8 : 0)).u8(0).u8(0).u8(0).str('').u8(r.id).u8(2).u8(3); if (r.name != null) w.str(r.name); });
        w.u32(0).u16(removes.length);
        removes.forEach(w.u32);
        return w.b;
    };
    let res = 'no Sigmally cell update in the source';
    if (L._handleSigmallyCellUpdate) {
        reset(L, 'sigmally');
        const upd = (b: number[]): boolean => L._handleSigmallyCellUpdate!(view(b));
        upd(sig([], [{ id: 51, name: 'Big' }, { id: 52, name: 'Eaten' }, { id: 53, name: 'Gone' }], []));
        const stamp = L._lmLastWorldUpdate = 7, skins = L['vanillaskins'];
        L['vanillaskins'] = (name: string) => { if (name === 'Boom') throw new Error('injected record fault'); };
        let threw = '';
        try { upd(sig([[51, 52]], [{ id: 54, name: 'Boom' }, { id: 51, size: 70 }], [53])); } catch (e) { threw = (e as Error).message; }
        const a = [threw === 'injected record fault', !L.indexedCells[52] && !L.indexedCells[53] && !!L.indexedCells[51], L._lmLastWorldUpdate === stamp];
        /* a fault in the eats: the later eat (before the eater 0 end) and the removals still go */
        upd(sig([], [{ id: 55, name: 'Stuck' }, { id: 56, name: 'Next' }, { id: 57, name: 'Gone' }], []));
        (L.indexedCells[55] as unknown as { removeCell: () => void }).removeCell = () => { throw new Error('injected removal fault'); };
        L['vanillaskins'] = skins;
        threw = '';
        try { upd(sig([[51, 55], [51, 56], [0]], [], [57])); } catch (e) { threw = (e as Error).message; }
        a.push(threw === 'injected removal fault', !L.indexedCells[56] && !L.indexedCells[57] && !!L.indexedCells[55]);
        upd(sig([], [{ id: 51, size: 80 }], []));
        a.push(L._lmLastWorldUpdate !== stamp && L.indexedCells[51]!.targetSize === 80);
        res = a.map((v) => v ? 1 : 0).join('');
    }
    check('#119 F1: Sigmally: a fault while a walked cell update is applied still applies its eats and removals (also past an eat that throws), commits nothing and throws; the next one commits (' + res + ')', res === '111111');
}

/* #119: Sigmally's camera (decoded opcode 17: f32 x, y, scale) is refused when not finite or its scale
 * is not above 0, as agar.io's opcode 17 (packet-dispatcher.js _lmOp17): it went straight into the
 * camera and the zoom (the sigmally.js adapter in a vm) */
{
    const ctx = { window: {} as Record<string, unknown>, Number, Math, Uint8Array, DataView, ArrayBuffer, Date, console: { log() { }, warn() { } } } as unknown as vm.Context & { window: Record<string, unknown> };
    ctx.window['legendmod'] = { vector: [[0, 0]], vnr: 0 };
    ctx.window['application'] = {};
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'protocols', 'sigmally.js'), 'utf8'), ctx);
    const ad = (ctx.window['lmProtocolAdapters'] as { sigmally: { onMessage(c: unknown, m: { data: ArrayBuffer }): void } }).sigmally;
    const conn = { sigHandshakeDone: true, sigOpcodeMapInverse: Uint8Array.from({ length: 256 }, (_v, i) => i), viewX: 5, viewY: 6, viewXTrue: 5, viewYTrue: 6, scale: 0.5, _lmMbFramed: false, bad: 0, _lmBadPacket() { this.bad++; } };
    const cam = (x: number, y: number, sc: number): { data: ArrayBuffer } => { const b = new ArrayBuffer(13), d = new DataView(b); d.setUint8(0, 17); d.setFloat32(1, x, true); d.setFloat32(5, y, true); d.setFloat32(9, sc, true); return { data: b }; };
    for (const m of [cam(NaN, 1, 1), cam(1, Infinity, 1), cam(1, 1, NaN), cam(1, 1, 0), cam(1, 1, -2), cam(1, 1, Infinity)]) ad.onMessage(conn, m);
    const kept = conn.viewX === 5 && conn.viewY === 6 && conn.scale === 0.5 && conn.bad === 0;
    ad.onMessage(conn, cam(100, 200, 0.25));
    check('#119: a Sigmally camera that is not finite or has no positive scale is refused; a valid one is taken (' + [kept, conn.viewX === 100 && conn.viewY === 200 && conn.scale === 0.25].join() + ')',
        kept && conn.viewX === 100 && conn.viewY === 200 && conn.scale === 0.25);
    /* #253 ROOT-A01-07: a Sigmally pong (decoded opcode 254) of the main connection reaches the main ping the stats line
     * reads (the connection's _lmMainPingRecord, approximate); a unit's pong stays on the unit (before: on the
     * connection only, so PING showed nothing on Sigmally) */
    const recs: Array<[number, boolean]> = [];
    const main = Object.assign({}, conn, { pingTime: Date.now() - 40, _lmMainPingRecord(rtt: number, _at: number, approx: boolean) { recs.push([rtt, approx]); } });
    ctx.window['legendmod'] = main;
    (ctx as Record<string, unknown>)['performance'] = performance;
    const unit = Object.assign({}, conn, { pingTime: Date.now() - 40, _lmMainPingRecord() { recs.push([-1, false]); } });
    const pong = (): { data: ArrayBuffer } => { const b = new ArrayBuffer(1); new DataView(b).setUint8(0, 254); return { data: b }; };
    ad.onMessage(main, pong());
    ad.onMessage(unit, pong());
    check('#253 ROOT-A01-07: a Sigmally pong of the main connection gives the stats line its ping (approximate); a unit\'s pong does not',
        recs.length === 1 && recs[0]![0] >= 40 && recs[0]![0] < 5000 && recs[0]![1] === true && typeof (main as { ping?: number }).ping === 'number');
    if (recs.length !== 1) console.log('  ping records: ' + JSON.stringify(recs));
}

/* ---- 12. #119 F2: removeCell with a callback that always throws (the real cell class) ----
 * A step of removeCell that throws (injected: the look leave of a player's piece, the food list, the
 * observation index) after the cell is marked removed left it in LM.cells, playerCells, the id lists
 * and indexedCells: a removed own cell kept the camera, mass and life going. The memberships are left
 * anyway and the first error is thrown. */
interface RcCell extends Record<string, unknown> { id: number; removed: boolean }
{
    const src = _lmReadSource(srcFile).replace(/\r\n/g, '\n'), END = '    }).call(ogarbasicassembly.prototype);\n';
    const P = client(src), g = P.g as unknown as vm.Context & Record<string, unknown>;
    vm.runInContext('var _lmMbFrame = 0;\n' + src.slice(src.indexOf('    function quickSwapDelete('), src.indexOf(END) + END.length), g);
    let alive = -1;
    g['lmTimeAlive'] = (_c: unknown, n: number) => { alive = n; };
    const out: string[] = [];
    for (const [what, set] of [
        ['look', (c: RcCell) => { c['_lmMbLookE'] = true; g['lmMbLookLeave'] = () => { throw new Error('injected leave fault'); }; }],
        ['food list', (c: RcCell) => { c['_lmFoodEnt'] = {}; g['lmFoodRemove'] = () => { throw new Error('injected leave fault'); }; }],
        ['observation', (c: RcCell) => { c['_lmObsSet'] = {}; g['lmObsUntrack'] = () => { throw new Error('injected leave fault'); }; }]
    ] as [string, (c: RcCell) => void][]) {
        reset(P, 'agario');
        delete g['lmMbLookLeave']; delete g['lmFoodRemove']; delete g['lmObsUntrack'];
        P.playerCellIDs.push(61);
        P.handleMessage(view(world([], [{ id: 61, x: 10, y: 10, size: 100, color: [9, 1, 1], name: 'Me' }, { id: 62, x: 90, y: 90, size: 100, color: [1, 9, 1], name: 'Other' }], [])));
        const own = P.indexedCells[61] as unknown as RcCell, other = P.indexedCells[62] as unknown as RcCell;
        const was = !!own && P.playerCells.includes(own as unknown as MalformedCell) && P.cells.length === 2;
        set(own); set(other);
        let threw = '';
        try { P.handleMessage(view(world([], [], [61, 62]))); } catch (e) { threw = (e as Error).message; }
        const gone = (c: RcCell): boolean => c.removed && !P.cells.includes(c as unknown as MalformedCell) && !P.playerCells.includes(c as unknown as MalformedCell) && P.indexedCells[c.id] !== (c as unknown as MalformedCell);
        out.push(what + ':' + [was, threw === 'injected leave fault', gone(own), gone(other), !P.playerCellIDs.includes(61), alive === 0, P['removePlayerCell'] === true].map((v) => v ? 1 : 0).join(''));
        alive = -1;
    }
    delete g['lmMbLookLeave']; delete g['lmFoodRemove']; delete g['lmObsUntrack'];
    check('#119 F2: a removeCell callback that always throws (' + out.join(', ') + ') still takes the cell out of LM.cells, playerCells, playerCellIDs and indexedCells (the life ends) and throws',
        out.every((s) => /:1111111$/.test(s)));
}

/* ---- 13. #119 F3: twins, a hidden death fade and a valid huge cell (the real cell class) ----
 * a: three copies of one cell (the drawn one and two hidden behind it, lmMultiboxPositionTwin) that
 *    leave in one task in any order: exactly one copy plays the removal fade, and it is shown;
 * b: a hidden copy's death fade (_deathSlowMo) leaves LM.removedCells when its 600 ms are over (its
 *    moveCell(), run by renderFrame's removed cells for hidden cells too: #266 FX-RENDER-21), not before; a hidden copy that
 *    leaves without a death plays none;
 * c: a cell of the largest size the packet can carry (u16 65535) is kept as sent (no clamp), on the
 *    main connection; as an own cell its mass, size and the camera's zoom target and scale stay finite
 *    and positive. */
interface TwCell extends Record<string, unknown> { id: number; removed: boolean; invisible?: boolean; size: number; targetSize: number; removeCell(eaten?: boolean): void }
{
    const src = _lmReadSource(srcFile).replace(/\r\n/g, '\n'), END = '    }).call(ogarbasicassembly.prototype);\n';
    const P = client(src), g = P.g as unknown as vm.Context & Record<string, unknown>;
    vm.runInContext('var _lmMbFrame = 0;\n' + src.slice(src.indexOf('    function quickSwapDelete('), src.indexOf(END) + END.length), g);
    /* the virus mass display helpers of cell-labels.js (#275), before the cell class in the rebuild */
    const vFrom = src.indexOf('var LM_VIRUS_SPLIT_MASS'), vFill = src.indexOf('function lmVirusFill(');
    if (vFrom >= 0 && vFill > vFrom) vm.runInContext(src.slice(vFrom, src.indexOf('\n}\n', vFill) + 3), g);
    vm.runInContext(sourceAst.symbols(_lmReadSource('LMexpress/engine/core/app/app-helpers.js'), 'app-helpers.js').symbol('lmMassDisplayInterval'), g);
    g['_DEATH_SLOWMO_ANIM'] = 600;
    g['lmTimeAlive'] = () => 0;
    const code = sourceAst.symbols(src, 'ogario.v4.js');
    const mkCell = (id: number, x: number): TwCell => {
        const c = new (g['ogarbasicassembly'] as new (...a: unknown[]) => TwCell)(id, x, 0, 100, '#123456', false, false, false, false, false);
        (g['indexedPush'] as (a: unknown[], c: TwCell, k: string) => void)(P.cells, c, '_cellsIdx');
        (P.indexedCells as unknown as Record<number, TwCell>)[id] = c;
        c['redrawed'] = 1;
        c['time'] = c['updateTime'] = P['time'] as number;
        return c;
    };
    /* a */
    const orders = ['ABC', 'BCA', 'BAC', 'CBA', 'ACB', 'CAB'], res: string[] = [];
    for (const order of orders) {
        reset(P, 'agario');
        P['time'] = 1000;
        g['_lmMbFrame'] = 5;
        const A = mkCell(91, 0), B = mkCell(92, 1), C = mkCell(93, 2), by: Record<string, TwCell> = { A, B, C };
        for (const h of [B, C]) Object.assign(h, { _lmMbPosDup: true, _lmMbTwin: A, invisible: true });
        Object.assign(A, { _lmMbHidF: 5, _lmMbHidN: 2, _lmMbHides: C });
        for (const k of order) by[k]!.removeCell();
        const fades = P.removedCells as unknown as TwCell[];
        const gone = [A, B, C].every((c) => c.removed && !P.cells.includes(c as unknown as MalformedCell) && !P.indexedCells[c.id]);
        res.push(order + ':' + fades.map((c) => c.id - 90 + (c.invisible ? 'h' : '')).join('') + (gone ? '' : '!'));
    }
    check('#119 F3 a: three copies of one cell (one drawn, two hidden behind it) leaving in one task in any order: one fade, shown, all copies gone (' + res.join(' ') + ')',
        res.every((s) => /^\w+:[123]$/.test(s)));
    /* b */
    let bRes = 'no _lmFrameRemoved';
    try {
        const fr = vm.runInContext('(function (LM) { return ({' + code.symbol('_lmFrameRemoved') + '}); })', g)(P) as { _lmFrameRemoved(): void };
        /* the frame's cull state (render-frame _lmCellCullFrame): on false, nothing culled */
        Object.assign(fr, { ctx: {}, drawLegendWorldDeformedCanvasCell() { }, _lmCellCullFrame() { return { on: false }; } });
        reset(P, 'agario');
        P['time'] = 1000;
        g['_lmMbFrame'] = 6;
        const D = mkCell(94, 0), E = mkCell(95, 1), H = mkCell(96, 2);
        for (const h of [D, H]) Object.assign(h, { _lmMbPosDup: true, _lmMbTwin: E, invisible: true });
        D['_deathSlowMo'] = true;
        /* the GL ownership the last GL frame left ends with the removal (#266 FX-RENDER-21) */
        Object.assign(D, { _webglRendered: true, _webglCellIdx: 3, _webglZ: 0.5 });
        D.removeCell(true);
        H.removeCell();
        const list = P.removedCells as unknown as TwCell[];
        const first = list.length === 1 && list[0] === D && D.invisible === true &&
            D['_webglRendered'] === false && D['_webglCellIdx'] === undefined && D['_webglZ'] === undefined;
        P['time'] = 1599; fr._lmFrameRemoved();
        const kept = list.length === 1;
        P['time'] = 1600; fr._lmFrameRemoved();
        bRes = [first, kept, list.length === 0].map((v) => v ? 1 : 0).join('');
    } catch (e) { bRes = String(e); }
    check('#119 F3 b: a hidden copy\'s death fade is listed (still hidden), kept for its 600 ms and dropped after them; a hidden copy leaving without a death plays none (' + bRes + ')', bRes === '111');
    /* c */
    let cRes = '';
    {
        reset(P, 'agario');
        P.playerCellIDs.push(97);
        P.handleMessage(view(world([], [{ id: 97, x: 100, y: 100, size: 65535, color: [9, 1, 1], name: 'Me' }, { id: 98, x: 9000, y: 9000, size: 65535, color: [1, 9, 1], name: 'Huge' }], [])));
        const own = P.indexedCells[97] as unknown as TwCell, other = P.indexedCells[98] as unknown as TwCell;
        const kept = !!own && !!other && own.targetSize === 65535 && other.targetSize === 65535 && own.size === 65535 && P.playerCells.length === 1;
        const env = 'with (__env) { (function (LM) { return ({' + code.members('calculatePlayerMassAndPosition', 'compareCells') + '}); }) }';
        Object.assign(P, vm.runInContext(env, g)(P) as Record<string, unknown>);
        g['lmPieceSound'] = () => { };
        (P as unknown as { calculatePlayerMassAndPosition(): void }).calculatePlayerMassAndPosition();
        const fin = (v: unknown): boolean => typeof v === 'number' && v > 0 && v < Infinity;
        const cam = vm.runInContext('(function (LM) { return ({' + code.through('getTargetScale', 'setScale') + ',\n' + code.symbol('_lmScaleCap') + '}); })', g)(P) as { scale: number; _lmFrameF: number; getZoom(): number; setScale(s: number, f: number, u: boolean): void; getTargetScale(s: number, u: boolean): number };
        Object.assign(cam, { scale: 1, _lmFrameF: 1, getZoom: () => 1 });
        Object.assign(P, { autoZoom: true, play: true });
        const target = cam.getTargetScale(P['playerSize'] as number, false);
        for (let i = 0; i < 200; i++) cam.setScale(P['playerSize'] as number, 1, false);
        cRes = [kept, fin(P['playerMass']) && P['playerMass'] === Math.floor(65535 * 65535 / 100), fin(P['playerSize']), fin(target) && target < 1, fin(cam.scale) && Math.abs(cam.scale - target) < 1e-6, fin(P['viewScale'])].map((v) => v ? 1 : 0).join('');
    }
    check('#119 F3 c: a cell of size 65535 (u16 max) is kept as sent; as an own cell its mass, size, zoom target and scale stay finite and positive (' + cRes + ')', cRes === '111111');
    /* d: #266 FX-RENDER-19: a virus keeps its raw mass in cell.mass; Virus Shots is only the text shown */
    let dRes = 'no setMass';
    try {
        type MassCell = TwCell & { setMass(s: number): boolean; mass: number; massTxt: string };
        const vir = new (g['ogarbasicassembly'] as new (...a: unknown[]) => MassCell)(99, 0, 0, 100, '#33ff33', false, true, false, false, true);
        const dms = g['defaultmapsettings'] as Record<string, unknown>, keepVmt = dms['virMassType'];
        dms['virMassType'] = 2;
        /* the label canvases setMass makes (cell-labels), not drawn here */
        if (!('irenderfromagario' in g)) g['irenderfromagario'] = function () { };
        if (!('defaultSettings' in g)) g['defaultSettings'] = {};
        vir.setMass(100);
        const first = vir.mass + ':' + vir.massTxt;
        vir.setMass(100);
        dRes = first + '|' + vir.mass + ':' + vir.massTxt;
        dms['virMassType'] = keepVmt;
    } catch (e) { dRes = String(e); }
    check('#119 F3 d / #266 FX-RENDER-19: a virus\'s setMass keeps the raw mass in cell.mass and shows the shots left as its text (' + dRes + ')', dRes === '100:7|100:7');
    /* e: #275 one Virus mass display policy (cell-labels.js lmVirusLabel / lmVirusMother / lmVirusFill):
     * normal viruses count down to their split, mothercells count their feeds up from 222 (14 a feed),
     * Full mass is the raw mass for both, Off and Simple fill ring show no number; both label owners
     * (Cell.setMass and the Pixi label pass) use it and no copy of the old formula is left */
    let eRes = 'no lmVirusLabel';
    try {
        if (vFrom < 0 || !(vFill > vFrom)) throw new Error('the #275 helpers are not in the source');
        type MassCell = TwCell & { setMass(s: number): boolean; mass: number; massTxt: string; _lmMotherVirus: boolean };
        const label = g['lmVirusLabel'] as (mode: number, mass: number, mother: boolean) => number;
        const vfill = g['lmVirusFill'] as (size: number, mass: number, mother: boolean) => number;
        const dms = g['defaultmapsettings'] as Record<string, unknown>, keepVmt = dms['virMassType'];
        const vir = new (g['ogarbasicassembly'] as new (...a: unknown[]) => MassCell)(98, 0, 0, 100, '#33ff33', false, true, false, false, true);
        const row = (mode: number): string => {
            dms['virMassType'] = mode;
            const out: string[] = [];
            for (const m of [100, 114, 184, 198, 200, 222, 225, 250]) {
                vir.setMass(Math.sqrt(m * 100 + 0.5));
                out.push(vir.mass + (vir._lmMotherVirus ? 'M' : '') + '=' + label(mode, vir.mass, vir._lmMotherVirus));
            }
            return out.join(',');
        };
        const rows = [0, 1, 2, 3].map(row);
        dms['virMassType'] = 2;
        /* setMass shows the label; the 201-220 band keeps the class it had (a fed mothercell shrinking
         * to 210 stays a mothercell, never a negative count) */
        vir.setMass(Math.sqrt(250 * 100 + 0.5));
        const fedTxt = vir.massTxt;
        vir.setMass(Math.sqrt(210 * 100 + 0.5));
        const band = vir._lmMotherVirus + ':' + vir.massTxt;
        dms['virMassType'] = keepVmt;
        const fills = [vfill(120, 144, false), vfill(141, 198, false), vfill(149, 222, true) === 0, vfill(155, 250, true) > 0 && vfill(155, 250, true) < 153, vfill(400, 1600, true) < 398].join();
        const uses = (src.match(/lmVirusLabel\(lmVirusMassMode\(this\.virMassShots\)/g) || []).length + '/' +
            (src.match(/lmVirusLabel\(lmVirusMassMode\(defaultmapsettings\.virMassShots\)/g) || []).length + '/' +
            (/\(\s*200\s*-\s*rawVirusMass\s*\)|cellSize < 148|this\.size < 148/.test(src) ? 'copy' : 'none');
        /* the PixiJS GPU virus (render-pixi-cell-pack slot 7, _lmGlslCell): the fill's share packed below the
         * sentinel -2 (a Dying Light virus below -3 - its layer), decoded as the shader does, in float32 */
        const gpu = /lmVirusFill\(cell\.size, ~~\(cell\.size \* cell\.size \/ 100\), cell\._lmMotherVirus === true\) \/ cell\.size/.test(src) &&
            /- 0\.49 \* _vFillShare/.test(src) && /\(lmFillE < 0\.75 \? lmFillE : fract\(lmFillE\)\)/.test(src);
        let codec = true;
        for (const layer of [-1, 0, 5, 200]) for (const f of [0, 0.25, 0.5, 1]) {
            const v = Math.fround((layer >= 0 ? -3 - layer : -2) - 0.49 * f), e = -v - 2;
            const share = (e < 0.75 ? e : e - Math.floor(e)) / 0.49;
            const dl = (v < -2.5), vLayer = Math.floor(-v - 3 + 0.001);
            if (!(v < -1.5) || dl !== (layer >= 0) || (dl && vLayer !== layer) || Math.abs(share - f) > 1e-3) codec = false;
        }
        eRes = rows.join(' | ') + ' | ' + fedTxt + ' ' + band + ' | ' + fills + ' | ' + uses + ' | gpu ' + gpu + ',' + codec;
    } catch (e) { eRes = String(e); }
    const M = '100=7,114=6,184=1,198=0,200=0,222M=0,225M=0,250M=2';
    check('#275 one virus mass policy: Off none, Full mass raw, Shots normal down / mothercell feeds up, Simple fill ring none; bounded fills; both renderers use it (' + eRes + ')',
        eRes === M.replace(/=\d+/g, '=-1') + ' | ' + '100=100,114=114,184=184,198=198,200=200,222M=222,225M=225,250M=250' + ' | ' + M + ' | ' + M.replace(/=\d+/g, '=-1') +
        ' | 2 true:0 | 60,123,true,true,true | 1/1/none | gpu true,true');
}

/* ---- 14. #134 Batch 1 (LM-B08, LM-B09, LM-B11, LM-B12, LM-B15, LM-B16) ---- */
{
    const gx = (eats: number[][], updated: { id: number; x?: number; y?: number; size?: number; color?: number[]; name?: string; acc?: number; ejected?: boolean }[], added: { id: number; x?: number; y?: number; size?: number; color?: number[]; name?: string; acc?: number; ejected?: boolean }[], removes: number[]): number[] => {
        const w = writer();
        w.u8(16).u16(eats.length);
        eats.forEach((e) => w.u32(e[0]!).u32(e[1]!));
        const writeRec = (r: { id: number; x?: number; y?: number; size?: number; color?: number[]; name?: string; acc?: number; ejected?: boolean }) => {
            const flags = (r.color ? 2 : 0) | (r.name != null ? 8 : 0) | (r.ejected ? 32 : 0) | (r.acc != null ? 128 : 0);
            w.u32(r.id).u32((r.x || 0) >>> 0).u32((r.y || 0) >>> 0).u16(r.size || 60).u8(flags);
            if (flags & 128) w.u8(4);
            if (r.acc != null) w.u32(r.acc);
            if (r.color) w.u8(r.color[0]!).u8(r.color[1]!).u8(r.color[2]!);
            if (r.name != null) w.str(r.name);
        };
        updated.forEach(writeRec); w.u32(0);
        added.forEach(writeRec); w.u32(0);
        w.u16(removes.length); removes.forEach(w.u32);
        return w.b;
    };
    const sig = (eats: number[][], recs: { id: number; size?: number; name?: string }[], removes: number[]): number[] => {
        const w = writer();
        w.u8(16).u16(eats.length);
        eats.forEach((e) => { w.u32(e[0]!); if (e[0]) w.u32(e[1]!); });
        recs.forEach((r) => { w.u32(r.id).u16(r.id * 3).u16(r.id * 5).u16(r.size || 60).u8(2 | (r.name != null ? 8 : 0)).u8(0).u8(0).u8(0).str('').u8(r.id).u8(2).u8(3); if (r.name != null) w.str(r.name); });
        w.u32(0).u16(removes.length); removes.forEach(w.u32);
        return w.b;
    };

    /* LM-B15 & LM-B12: truncated Garix DualInfo preserves tab IDs; valid DualInfo or update reconciles existing cells */
    const dSrc = _lmReadSource(srcFile).replace(/\r\n/g, '\n');
    const code161 = sourceAst.symbols(dSrc, 'ogario.v4.js');
    reset(L, 'garix');
    Object.assign(L, vm.runInContext('(function (LM) { return ({' + code161.symbol('_lmOp161') + ', _startGarixPing() {} }); })', L.g as vm.Context)(L) as Record<string, unknown>);
    L.garixTabID1 = 111; L.garixTabID2 = 222;
    (L as unknown as { _lmOp161(dv: DataView): void })._lmOp161(view([161, 2, 1, 0, 0, 0])); // truncated: expects 10 bytes
    const b15 = L.garixTabID1 === 111 && L.garixTabID2 === 222;
    (L as unknown as { _lmOp161(dv: DataView): void })._lmOp161(view(writer().u8(161).u8(2).u32(333).u32(444).b));
    let b12a = false, b12b = false;
    if (L.garixUpdateCells) {
        // Cell added as non-own first (DualInfo hasn't matched its accountID 555 yet)
        L.garixUpdateCells(view(gx([], [], [{ id: 801, color: [90, 90, 90], name: 'Me', acc: 555 }], [])), 1);
        b12a = !L['play'] && !L.indexedCells[801]!.isPlayerCell;
        // Now DualInfo gives tabID1 = 555 -> reconciles existing cell 801 immediately
        (L as unknown as { _lmOp161(dv: DataView): void })._lmOp161(view(writer().u8(161).u8(1).u32(555).b));
        b12b = !!L['play'] && !!L.indexedCells[801]!.isPlayerCell && L.playerCells.length === 1;
        // Also an existing cell receiving own accountID via updated record gets adopted
        L['play'] = false; L.playerCells.length = 0; L.playerCellIDs.length = 0;
        L.garixUpdateCells(view(gx([], [], [{ id: 802, color: [90, 90, 90], name: 'Other' }], [])), 1);
        L.garixUpdateCells(view(gx([], [{ id: 802, acc: 555 }], [], [])), 1);
        b12b = b12b && !!L['play'] && !!L.indexedCells[802]!.isPlayerCell;
    }
    check('#134 LM-B15/B12: truncated Garix DualInfo leaves tab IDs untouched; late DualInfo or accountID adopts existing own cells (' + [b15, b12a, b12b].join() + ')', b15 && b12a && b12b);
    /* LM-B12 gap: ejected mass carrying our account is never adopted (not by its record, not by a
     * later DualInfo); a record naming another account revokes an own cell and ends that life */
    let b12c = false, b12d = false;
    if (L.garixUpdateCells) {
        reset(L, 'garix');
        L.garixTabID1 = 555; L['_connectSeq'] = 1; L['_lmLife'] = 1;
        L.garixUpdateCells(view(gx([], [], [{ id: 804, color: [90, 90, 90], name: 'Me', acc: 555 }, { id: 805, color: [9, 9, 9], acc: 555, ejected: true }], [])), 1);
        (L as unknown as { _lmOp161(dv: DataView): void })._lmOp161(view(writer().u8(161).u8(1).u32(555).b));
        b12c = !!L['play'] && !!L.indexedCells[804]!.isPlayerCell && !L.indexedCells[805]!.isPlayerCell && L.playerCells.length === 1;
        L.garixUpdateCells(view(gx([], [{ id: 804, acc: 999 }], [], [])), 1);
        b12d = !L['play'] && !L.indexedCells[804]!.isPlayerCell && L.playerCells.length === 0 && L.playerCellIDs.indexOf(804) === -1;
    }
    check('#134 LM-B12: Garix ejected mass of our account stays foreign after DualInfo; an account change revokes the own cell (' + [b12c, b12d].join() + ')', b12c && b12d);

    /* #134 LM-B33: explicit foreign account on an existing/new nonowned cell with stale queued id is never adopted and retires stale id */
    let b33Ok = false;
    if (L.garixUpdateCells) {
        reset(L, 'garix');
        L.garixTabID1 = 555; L['_connectSeq'] = 1; L['_lmLife'] = 1;
        L.garixUpdateCells(view(gx([], [], [{ id: 806, color: [50, 50, 50], name: 'Foreign', acc: 999 }], [])), 1);
        L.playerCellIDs = [806]; L['_playerCellIDSet'] = new Set([806]);
        L.garixUpdateCells(view(gx([], [{ id: 806, acc: 999 }], [], [])), 1);
        const existingRejected = !L.indexedCells[806]!.isPlayerCell && !L['play'] && L.playerCells.length === 0 && L.playerCellIDs.indexOf(806) === -1;
        /* Subsequent record with omitted accountID must not flip-flop */
        L.garixUpdateCells(view(gx([], [{ id: 806 }], [], [])), 1);
        const noFlipFlop = !L.indexedCells[806]!.isPlayerCell && !L['play'] && L.playerCells.length === 0;
        /* New cell carrying foreign account with queued id also rejected */
        L.playerCellIDs = [807]; L['_playerCellIDSet'] = new Set([807]);
        L.garixUpdateCells(view(gx([], [], [{ id: 807, color: [50, 50, 50], name: 'ForeignNew', acc: 999 }], [])), 1);
        const newRejected = !L.indexedCells[807]!.isPlayerCell && !L['play'] && L.playerCellIDs.indexOf(807) === -1;
        b33Ok = existingRejected && noFlipFlop && newRejected;
    }
    check('#134 LM-B33: Garix rejects foreign account even with stale conflicting queued ID (' + b33Ok + ')', b33Ok);

    /* #146 LM-B33 / LM-B35: a Garix record's ejected flag reaches the cell (fresh and existing), and an own
     * cell that a Garix or Sigmally record now flags as ejected mass leaves the own cells (playerCells, the
     * own ids) and its last one ends the life, as a revoked cell */
    let g146 = 'missing', s146 = 'missing';
    if (L.garixUpdateCells) {
        reset(L, 'garix');
        L.garixTabID1 = 555; L['_connectSeq'] = 1; L['_lmLife'] = 1;
        L.garixUpdateCells(view(gx([], [], [{ id: 821, color: [90, 90, 90], name: 'Me', acc: 555 }, { id: 822, color: [9, 9, 9], ejected: true }], [])), 1);
        const owned = !!L['play'] && !!L.indexedCells[821]!.isPlayerCell && L.playerCells.length === 1;
        const freshEj = L.indexedCells[822]!.isEjected === true && !L.indexedCells[822]!.isFood && L.indexedCells[821]!.isEjected === false;
        L.garixUpdateCells(view(gx([], [{ id: 821, ejected: true }], [], [])), 1);
        const c821 = L.indexedCells[821]!;
        const revoked = c821.isEjected === true && !c821.isPlayerCell && L.playerCells.length === 0 && L.playerCellIDs.indexOf(821) === -1 && !L['play'];
        g146 = [owned, freshEj, revoked].map((v) => v ? 1 : 0).join('');
    }
    if (L._handleSigmallyCellUpdate) {
        const sigRec = (id: number, ejected: boolean): number[] => {
            const w = writer();
            w.u8(16).u16(0);
            w.u32(id).u16(id * 3).u16(id * 5).u16(60).u8(2 | 8 | (ejected ? 32 : 0)).u8(0).u8(0).u8(0).str('').u8(9).u8(2).u8(3).str('Me');
            w.u32(0).u16(0);
            return w.b;
        };
        reset(L, 'sigmally');
        L['_connectSeq'] = 2; L['_lmLife'] = 2;
        const set931 = new Set([931]); L.playerCellIDs = [931]; L['_playerCellIDSet'] = set931;
        L._handleSigmallyCellUpdate(view(sigRec(931, false)));
        const ownedS = !!L.indexedCells[931]!.isPlayerCell && L.playerCells.length === 1;
        L['play'] = true;
        L._handleSigmallyCellUpdate(view(sigRec(931, true)));
        const c931 = L.indexedCells[931]!;
        const revokedS = c931.isEjected === true && !c931.isPlayerCell && L.playerCells.length === 0 && L.playerCellIDs.indexOf(931) === -1 && !set931.has(931) && !L['play'];
        /* a queued own id whose first record is ejected mass: forgotten from both id lists */
        const set932 = new Set([932]); L.playerCellIDs = [932]; L['_playerCellIDSet'] = set932;
        L._handleSigmallyCellUpdate(view(sigRec(932, true)));
        const queuedS = L.playerCellIDs.indexOf(932) === -1 && !set932.has(932) && !L.indexedCells[932]!.isPlayerCell;
        s146 = [ownedS, revokedS, queuedS].map((v) => v ? 1 : 0).join('');
    }
    check('#146 LM-B33/B35: Garix sets isEjected; an own cell flagged ejected by Garix or Sigmally leaves the own cells and ends the life (' + g146 + '/' + s146 + ')',
        g146 === '111' && s146 === '111');

    /* LM-B08, LM-B09, LM-B11, LM-B16: Garix/Sigmally/Agar absent own ID removal, fault isolation & pending fault death carry-over */
    let gxRes = 'missing', sigRes = 'missing';
    if (L.garixUpdateCells) {
        reset(L, 'garix');
        L.garixTabID1 = 77; L['_connectSeq'] = 1; L['_lmLife'] = 1;
        const skins = L['vanillaskins'];
        L.garixUpdateCells(view(gx([], [], [{ id: 811, color: [10, 20, 30], name: 'Mine', acc: 77 }, { id: 812, color: [40, 50, 60], name: 'Other' }], [])), 1);
        const c811 = L.indexedCells[811]!;
        c811.removeCell = function () { L.indexedCells[811]!.removed = true; L.playerCells.length = 0; delete L.indexedCells[811]; L['removePlayerCell'] = true; };
        L['vanillaskins'] = (name: string) => { if (name === 'Boom') throw new Error('gx fault'); };
        const stamp = L._lmLastWorldUpdate = 42;
        let caught = false;
        try { L.garixUpdateCells(view(gx([], [], [{ id: 813, color: [1, 1, 1], name: 'Boom' }], [811, 812])), 1); } catch (e) { caught = (e as Error).message === 'gx fault'; }
        L['vanillaskins'] = skins;
        const faultOk = caught && !L.indexedCells[812] && !L.indexedCells[811] && L._lmLastWorldUpdate === stamp && !!L['_lmPendingFaultDeath'];
        L.garixUpdateCells(view(gx([], [], [], [])), 1);
        const carryOk = !L['play'] && !L['_lmPendingFaultDeath'];
        // Absent pending own ID in Garix eat/remove finalizes death
        L['play'] = true; L.playerCells.length = 0; L.playerCellIDs = [9001, 9002];
        L.garixUpdateCells(view(gx([[1, 9001]], [], [], [9002])), 1);
        const absentOwnOk = L.playerCellIDs.length === 0 && !L['play'];
        gxRes = [faultOk, carryOk, absentOwnOk].map((v) => v ? 1 : 0).join('');
    }
    if (L._handleSigmallyCellUpdate) {
        reset(L, 'sigmally');
        L['_connectSeq'] = 2; L['_lmLife'] = 2; L['play'] = true;
        L['_lmPendingFaultDeath'] = true; L['_lmFaultDeathGen'] = 2; L['_lmFaultDeathLife'] = 2;
        L._handleSigmallyCellUpdate(view(sig([], [], [])));
        const carrySig = !L['play'] && !L['_lmPendingFaultDeath'];
        L['play'] = true; L.playerCells.length = 0; L.playerCellIDs = [9101, 9102];
        L._handleSigmallyCellUpdate(view(sig([[1, 9101]], [], [9102])));
        const absentSig = L.playerCellIDs.length === 0 && !L['play'];
        sigRes = [carrySig, absentSig].map((v) => v ? 1 : 0).join('');
    }
    // Agar pending un-indexed own ID death + fault carry-over
    reset(L, 'agario');
    L['_connectSeq'] = 3; L['_lmLife'] = 3; L['play'] = true;
    L.playerCells.length = 0; L.playerCellIDs = [9201, 9202]; L['_playerCellIDSet'] = new Set([9201, 9202]);
    let ownDeathCalled = 0;
    const origCheck = L['_lmOwnDeathCheck'];
    L['_lmOwnDeathCheck'] = function () { if (this['removePlayerCell'] && !this.playerCells.length) { ownDeathCalled++; this['play'] = false; } };
    feed(world([[1, 9201]], [], [9202]));
    L['_lmOwnDeathCheck'] = origCheck;
    const agarAbsentOk = L.playerCellIDs.length === 0 && !L['play'] && ownDeathCalled === 1;
    check('#134 LM-B08/B09/B11/B16: Garix fault isolation, Sigmally/Garix fault-death carry & absent own ID cleanup (' + gxRes + '/' + sigRes + '/' + agarAbsentOk + ')',
        gxRes === '111' && sigRes === '11' && agarAbsentOk);
    /* DCE-25-A2-04: old private-world commit/fault tails must not touch the replacement. */
    const oldHooks = L.g['_lmHooks'], oldFault = L['_lmWuFault'];
    const app = L.g['application'] as { onPlayerDeath: () => void };
    const oldDeath = app.onPlayerDeath;
    let staleDeath = 0, staleFault = 0;
    app.onPlayerDeath = () => { staleDeath++; };
    L['_lmWuFault'] = () => { staleFault++; };
    try {
        const outcomes: boolean[] = [];
        for (const kind of ['garix', 'sigmally']) for (const throws of [false, true]) {
            reset(L, kind); L['socket'] = {}; L['_connectSeq'] = 1;
            L.g['_lmHooks'] = { has: (n: string) => n === 'worldCommitted', emit() {
                L['socket'] = {}; L['_connectSeq'] = 2; L.indexedCells = {};
                L['_lmLastWorldUpdate'] = 99; L['play'] = true; L['removePlayerCell'] = true;
                if (throws) throw new Error('hook replaced owner');
            } };
            let ret: boolean | undefined, err = '';
            try { ret = kind === 'garix' ? L.garixUpdateCells!(view(gx([], [], [], [])), 1) : L._handleSigmallyCellUpdate!(view(sig([], [], []))); }
            catch (e) { err = (e as Error).message; }
            outcomes.push((throws ? err === 'hook replaced owner' : ret === false) &&
                L['_connectSeq'] === 2 && L['_lmLastWorldUpdate'] === 99 && L['play'] === true);
        }
        check('DCE-25-A2-04 private world commit hook replacement has no stale death or fault recovery',
            outcomes.every(Boolean) && staleDeath === 0 && staleFault === 0);
    } finally { L.g['_lmHooks'] = oldHooks; L['_lmWuFault'] = oldFault; app.onPlayerDeath = oldDeath; delete L['socket']; delete L['_connectSeq']; }

}

/* ---- 15. #134 Batches 5-6 regressions (LM-B18..B27) ---- */
{
    /* LM-B18, LM-B19, LM-B20, LM-B27 (Sigmally) */
    const sigCtx = {
        window: { _lmHooks: { emit() { } } } as Record<string, unknown>,
        application: { hideMenu() { }, onPlayerSpawn() { }, onPlayerDeath() { }, showMenu() { } },
        userBots: { startedBots: false, isAlive: false },
        lmT: (k: string) => k,
        console: { log() { }, warn() { }, error() { } },
        Uint8Array, DataView, ArrayBuffer, TextDecoder, Number, Math, Date, Map, Set, Object, Array, Promise,
    } as unknown as vm.Context & { window: Record<string, unknown> };
    sigCtx.window['legendmod'] = { vector: [[0, 0]], vnr: 0 };
    sigCtx.window['application'] = sigCtx['application'];
    sigCtx.window['userBots'] = sigCtx['userBots'];
    vm.createContext(sigCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'protocols', 'sigmally.js'), 'utf8'), sigCtx);
    const sigAd = (sigCtx.window['lmProtocolAdapters'] as { sigmally: { onMessage(c: unknown, m: { data: ArrayBuffer }): void } }).sigmally;
    const helloHdr = Array.from(Buffer.from('SIG 0.0.1\0', 'utf8'));
    const badPerm = new Uint8Array(helloHdr.concat(new Array(256).fill(0)));
    const goodPerm = new Uint8Array(helloHdr.concat(Array.from({ length: 256 }, (_v, i) => i)));
    let closedCnt = 0;
    const sc: Record<string, unknown> = {
        sigHandshakeDone: false, sigOpcodeMap: null, sigOpcodeMapInverse: null,
        socket: { close() { closedCnt++; } },
        playerCellIDs: [] as number[], _playerCellIDSet: new Set<number>(),
        indexedCells: {} as Record<number, Record<string, unknown>>,
        play: false, _lmSpawnEndsSpectate() { },
        adopted: [] as unknown[], _lmOwnCellAdopt(c: Record<string, unknown>) { c['isPlayerCell'] = true; (this['adopted'] as unknown[]).push(c); },
        badN: 0, _lmRejectPkt() { (this['badN'] as number)++; },
        _lmBadPacket() { }, _lmND: false
    };
    sigAd.onMessage(sc, { data: badPerm.buffer });
    const b20Reject = !sc['sigHandshakeDone'] && closedCnt === 1 && !sc['sigOpcodeMap'] && !sc['sigOpcodeMapInverse'];
    sigAd.onMessage(sc, { data: goodPerm.buffer });
    const b20Accept = !!sc['sigHandshakeDone'] && closedCnt === 1;
    // Duplicate opcode 32 & existing cell adoption + invalid opcode 17 rejection
    const liveCell = { id: 7, removed: false, isFood: false, isVirus: false, isEjected: false, spectator: false, color: '#112233' };
    (sc['indexedCells'] as Record<number, Record<string, unknown>>)[7] = liveCell;
    const op32 = new Uint8Array([32, 7, 0, 0, 0]).buffer;
    sigAd.onMessage(sc, { data: op32 });
    sigAd.onMessage(sc, { data: op32 });
    sigAd.onMessage(sc, { data: new Uint8Array([17]).buffer });
    check('#134 LM-B18/B19/B20/B27: Sigmally bijection check, deduped opcode 32, late adoption & reject count',
        b20Reject && b20Accept && (sc['playerCellIDs'] as number[]).length === 1 && (sc['adopted'] as unknown[]).length === 1 && sc['badN'] === 1);
    /* a cut Sigmally border (opcode 64 under 33 bytes) is a rejected packet too, as agar.io's _lmOp64 */
    sigAd.onMessage(sc, { data: new Uint8Array([64, 0, 0, 0, 0]).buffer });
    check('#134 LM-B27: Sigmally cut opcode 64 counts as rejected', sc['badN'] === 2);

    /* the stream step of the agar.io family (protocols/registry.js lmProtocolStreamMessage): a text frame (a
     * string) threw a TypeError (new DataView) out of the socket's message handler; it is ignored and counted
     * now, and a binary frame still reaches handleMessage */
    {
        const rgCtx = { window: {} as Record<string, unknown>, DataView };
        vm.createContext(rgCtx);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'protocols', 'registry.js'), 'utf8'), rgCtx);
        const stream = rgCtx.window['lmProtocolStreamMessage'] as (c: unknown, m: { data: unknown }) => void;
        const handled: number[] = [];
        const conn = { protocolKey: 0, ign: 0, _lmIgnorePkt() { this.ign++; }, handleMessage(v: DataView) { handled.push(v.getUint8(0)); } };
        const thrown: string[] = [];
        for (const data of ['hello', '', null]) {
            try { stream(conn, { data }); } catch (e) { thrown.push((e as Error).name); }
        }
        stream(conn, { data: new Uint8Array([17, 0]).buffer });
        const textOk = !thrown.length && conn.ign === 3 && handled.join() === '17';
        if (!textOk) console.log(JSON.stringify({ thrown, ign: conn.ign, handled }));
        check('stream step: a text frame (or none) is ignored and counted, not a TypeError out of the message handler; a binary frame reaches handleMessage', textOk);
    }

    /* a border of four finite numbers whose span overflows (-1e308 .. 1e308: width Infinity) is no
     * border: the main connection (map-bounds.js) kept it as mapSize Infinity, and a multibox unit or
     * Full Map tile (spect/unit-transform.js) fixed its frame from it */
    {
        const bLM: Record<string, unknown> = { _connectSeq: 1, connectionIntegrity: false, serverType: 'private', isLegendWorld: false, mapSize: 14142, mapOffsetFixed: false, addSpect() { } };
        const bCtx = {
            window: { legendmod: bLM, ogario: {}, _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s), LMEvents: { _has: () => false } } as Record<string, unknown>,
            console: { log() { }, warn() { }, error() { } }, setTimeout: () => 0, Number, Math, Object, Date
        } as unknown as vm.Context;
        vm.createContext(bCtx);
        testHelpers.loadCoordSpaces(bCtx);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'world', 'map-bounds.js'), 'utf8'), bCtx);
        const onB = bLM['_lmOnServerBorder'] as (a: number, b: number, c: number, d: number, s: string) => boolean;
        const ovf = onB.call(bLM, -1e308, -1e308, 1e308, 1e308, 'packet');
        const ovfKept = !ovf && bLM['mapSize'] === 14142 && bLM['_lmServerBorder'] === undefined && bLM['mapOffsetFixed'] === false;
        const okB = onB.call(bLM, -7071, -7071, 7071, 7071, 'packet');
        check('main border: a span that overflows is refused, a normal border taken',
            ovfKept && okB === true && bLM['mapSize'] === 14142 && Number.isFinite(bLM['mapOffset'] as number));
        /* a finite span whose centre overflows (-1e308 .. -9.7e307: min + max is -Infinity) is no border either:
         * it passed the span check and set mapOffsetX/Y to Infinity (the camera and every cell followed) */
        const cOvf = onB.call(bLM, -1e308, -1e308, -9.7e307, -9.7e307, 'packet');
        const cKept = !cOvf && bLM['mapOffsetX'] === 0 && bLM['mapOffsetY'] === 0 && (bLM['_lmServerBorder'] as { minX: number }).minX === -7071;
        if (!cKept) console.log(JSON.stringify({ cOvf, ox: String(bLM['mapOffsetX']), oy: String(bLM['mapOffsetY']) }));
        check('main border: a finite span whose centre overflows is refused (mapOffsetX/Y stay finite, the last border kept)', cKept);
        const tProto: Record<string, unknown> = {};
        const tCtx = { window: { _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s) }, Spect: { prototype: tProto }, legendmod: { isLegendWorld: false, serverType: '', mapOffsetFixed: false }, Number, Math, Object } as unknown as vm.Context;
        vm.createContext(tCtx);
        testHelpers.loadCoordSpaces(tCtx);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'spect', 'unit-transform.js'), 'utf8'), tCtx);
        let tSet = 0;
        const tUnit: Record<string, unknown> = { setMapOffset() { tSet++; } };
        const tAcc = (tProto['_lmAcceptBorder'] as (l: number, t: number, r: number, b: number) => boolean);
        const tOvf = tAcc.call(tUnit, -1e308, -1e308, 1e308, 1e308);
        const tOk = tAcc.call(tUnit, -7071, -7071, 7071, 7071);
        const tSm = tProto['setMapOffset'] as (l: number, t: number, r: number, b: number) => void;
        /* an agar.io unit whose main border is not fixed yet keeps a full border as pending (old: this one) */
        const tFixed: Record<string, unknown> = { mapOffsetFixed: false, _lmServerType: null, integrity: true };
        tSm.call(tFixed, -1e308, -1e308, 1e308, 1e308);
        check('unit / tile border: a span that overflows is refused (_lmAcceptBorder, setMapOffset)',
            !tOvf && tOk === true && tSet === 1 && tFixed['_lmPendingBorder'] === undefined && tFixed['mapOffsetFixed'] === false);
    }

    /* bh27: the Canvas grid of an Expanding Land map event (render-2d-guides.js drawGrid, the fallback
     * when the PixiJS map material cannot draw) walked the whole server border in steps of 50: a
     * border far from 0 (-2e18 + 50 is -2e18) never ended the loop, one 2e9 wide drew 40 million
     * lines a frame. Only the lines on screen are drawn, at most 4096 a direction. */
    {
        const gLM: Record<string, unknown> = {};
        let gMoves: number[][] = [];
        const gDr: Record<string, unknown> = {
            camX: 0, camY: 0, scale: 1, canvasWidth: 1920, canvasHeight: 1080,
            isLegendWorldMapDeformationVisible: () => true,
            deformWorldPoint: (x: number, y: number, o: { x: number, y: number }) => { o.x = x; o.y = y; return o; }
        };
        const gStop = new Error('grid unbounded');
        const gCtxRun = {
            createPattern: () => ({}), save() { }, restore() { }, beginPath() { }, stroke() { }, fillRect() { },
            moveTo(x: number, y: number) { if (gMoves.length > 200000) throw gStop; gMoves.push([x, y]); }, lineTo() { }
        };
        const gCtx = {
            window: { legendmod: gLM, drawRender: gDr, _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s) } as Record<string, unknown>,
            defaultSettings: {}, document: { createElement: () => ({ getContext: () => ({ beginPath() { }, moveTo() { }, lineTo() { }, stroke() { } }) }) }, Math, Object, Number
        } as unknown as vm.Context;
        vm.createContext(gCtx);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'render', 'render-2d-guides.js'), 'utf8'), gCtx);
        const gRun = (minX: number, size: number): string => {
            Object.assign(gLM, { mapMinX: minX, mapMinY: minX, mapSize: size });
            gMoves = [];
            try { (gDr['drawGrid'] as (c: unknown) => void).call(gDr, gCtxRun); } catch (e) { return e === gStop ? 'unbounded' : String(e); }
            return 'ok';
        };
        const gFar = gRun(-2e18, 9984), gFarN = gMoves.length;
        const gWide = gRun(-1e9, 2e9), gWideN = gMoves.length;
        /* a normal map: every line in view is drawn where it was (x = min + 50k, from the top edge) */
        const gNorm = gRun(-7071, 14142);
        const gVert = gMoves.filter(m => m[1] === -7071 && m[0] !== -7071).map(m => m[0]);
        let gAll = true;
        for (let k = 0; k <= 282; k++) { const x = -7071 + 50 * k; if (Math.abs(x) <= 960 && gVert.indexOf(x) === -1) gAll = false; }
        check('bh27: Expanding Land Canvas grid: a border far from 0 or 2e9 wide draws a bounded grid (' + [gFar, gFarN, gWide, gWideN].join() + '); a normal map every line in view (' + gNorm + ', ' + gVert.length + ' lines)',
            gFar === 'ok' && gFarN === 0 && gWide === 'ok' && gWideN > 0 && gWideN < 200 && gNorm === 'ok' && gAll && gVert.every(x => (x + 7071) % 50 === 0));
    }

    /* LM-B21 & LM-B22 (Senpa) */
    const spCtx = {
        window: { legendmod: { vector: [[1, 0]], vnr: 0 } } as Record<string, unknown>,
        application: { hideMenu() { }, onPlayerSpawn() { }, onPlayerDeath() { }, showMenu() { } },
        ogarbasicassembly: function (this: Record<string, unknown>, id: number, x: number, y: number, size: number, color: string) {
            Object.assign(this, { id, x, y, size, color, targetX: x, targetY: y, targetSize: size, removed: false, isPlayerCell: false, removeCell(this: Record<string, unknown>) { this['removed'] = true; delete (spConn['indexedCells'] as Record<number, unknown>)[id]; } });
        },
        defaultmapsettings: {}, indexedPush: (a: unknown[], c: unknown) => a.push(c), lmIdxOf: () => -1, lmTimeAlive() { }, lmFmFault() { },
        userBots: { startedBots: false, isAlive: false }, lmT: (k: string) => k, console: { log() { }, warn() { }, error() { } },
        Uint8Array, DataView, ArrayBuffer, TextDecoder, Number, Math, Date, Map, Set, Object, Array, RangeError, Error, Promise, String,
    } as unknown as vm.Context & { window: Record<string, unknown> };
    spCtx.window['application'] = spCtx['application'];
    spCtx.window['userBots'] = spCtx['userBots'];
    vm.createContext(spCtx);
    const wsRxSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'world', 'ws-receive.js'), 'utf8');
    const spWalkCode = wsRxSrc.slice(wsRxSrc.indexOf('_lmSenpaWorldWalk('), wsRxSrc.indexOf('},', wsRxSrc.indexOf('_lmSenpaWorldWalk(')) + 1).replace('_lmSenpaWorldWalk(', 'window.legendmod._lmSenpaWorldWalk = function (');
    vm.runInContext(spWalkCode + ';', spCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'protocols', 'senpa.js'), 'utf8'), spCtx);
    const spAd = (spCtx.window['lmProtocolAdapters'] as { senpa: { onMessage(c: unknown, m: { data: ArrayBuffer }): void } }).senpa;
    const vic = { id: 7, removed: false, removeCell() { this.removed = true; delete (spConn['indexedCells'] as Record<number, unknown>)[7]; } };
    const spConn: Record<string, unknown> = {
        _senpaClients: { 1: { name: 'old', color: 0, team: '', isBot: false } },
        _senpaPlayers: { 1: { clientID: 1, color: 1, skin: '' } },
        _lmSenpaWorldWalk: (spCtx.window['legendmod'] as Record<string, unknown>)['_lmSenpaWorldWalk'],
        _lmWuSame(sock: unknown, seq: number, world?: unknown) { return this['socket'] === sock && (Number(this['_connectSeq']) || 0) === seq && (world === undefined || this['indexedCells'] === world); },
        megaFFAscore() { }, translateX() { throw new Error('injected transform fault'); }, translateY: (v: number) => v,
        indexedCells: { 7: vic }, cells: [], food: [], viruses: [], playerCells: [], playerCellIDs: [], _playerCellIDSet: new Set<number>(),
        removePlayerCell: false, countPps() { }, rgb2Hex: () => '#000',
        _lmConsumeFaultDeath: () => false, _lmOwnForgetId(id: number) { (this['_playerCellIDSet'] as Set<number>).delete(id); },
        badPkts: 0, _lmBadPacket(_t: string, _op: number, _b: number, e: unknown) { if (e instanceof RangeError) (this['badPkts'] as number)++; else throw e; }
    };
    spAd.onMessage(spConn, { data: new Uint8Array([10, 0, 2, 1, 0, 1, 1, 65, 0, 2, 0]).buffer });
    spAd.onMessage(spConn, { data: new Uint8Array([11, 0, 2, 1, 0, 1, 18, 52, 86, 2, 0]).buffer });
    const b21Ok = (spConn['_senpaClients'] as Record<number, { name: string }>)[1]!.name === 'old' &&
        (spConn['_senpaPlayers'] as Record<number, { color: number }>)[1]!.color === 1 && spConn['badPkts'] === 2;
    // Senpa case 20 fault during add/transform still applies removal of ID 7
    const w20 = writer().u8(20).u16(0).u16(1).u32(8).u32(100).u32(100).u16(50).u8(1).u16(0).u16(1).u32(7).b;
    spConn['_lmLastWorldUpdate'] = 7;
    let b22Caught = '';
    try { spAd.onMessage(spConn, { data: new Uint8Array(w20).buffer }); } catch (e) { b22Caught = (e as Error).message; }
    check('#134 LM-B21/B22: Senpa metadata atomic rejection and world fault deletion recovery',
        b21Ok && b22Caught === 'injected transform fault' && !(spConn['indexedCells'] as Record<number, unknown>)[7] && !!vic.removed);
    const failedWorldStamp = spConn['_lmLastWorldUpdate'];
    spConn['translateX'] = (v: number) => v;
    spAd.onMessage(spConn, { data: new Uint8Array(w20).buffer });
    check('DCE-25-A2-02 Senpa commit advances freshness; aborted apply does not',
        failedWorldStamp === 7 && Number(spConn['_lmLastWorldUpdate']) > 7);
    let spCommitted = 0;
    spCtx.window['_lmHooks'] = { has: () => true, emit: () => { spCommitted++; } };
    spConn['socket'] = {}; spConn['_connectSeq'] = 1;
    const replacementCell = { removed: false, removeCell() { this.removed = true; } };
    spConn['translateX'] = (v: number) => {
        spConn['socket'] = {}; spConn['_connectSeq'] = 2;
        spConn['indexedCells'] = { 7: replacementCell };
        spConn['_lmLastWorldUpdate'] = 99;
        return v;
    };
    spAd.onMessage(spConn, { data: new Uint8Array(w20).buffer });
    check('DCE-25-A2-05 Senpa replacement during apply preserves new world and freshness',
        spCommitted === 0 && spConn['_lmLastWorldUpdate'] === 99 && !replacementCell.removed &&
        Object.keys(spConn['indexedCells'] as object).join() === '7');



    /* LM-B26: Spect._lmAdoptOwn rejects virus & ejected mass + LM-B23 flush fault isolation */
    const uCtx = {
        window: { _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s), legendmod: { indexedCells: {}, viruses: [], playerCellsMulti: [] }, profiles: [{ nick: 'P', color: '#111' }] } as Record<string, unknown>,
        Spect: function (this: Record<string, unknown>) { } as unknown as { prototype: Record<string, unknown> },
        lmSpectIdx: () => ({ push() { }, remove() { } }), lmUnitProfileIdx: () => 0, lmTimeAlive() { }, loadMultiCellSkin() { }, lmObsOfSource: () => obsSet,
        lmObsUntrack(c: Record<string, unknown>) { obsSet.delete(c); }, _lmFood: { feed: new Map([[2, true]]), sig: new Map([[2, 1]]), stale: new Set([2]) },
        lmSetFreeSpectate() { }, defaultmapsettings: {}, console: { log() { }, warn() { }, error() { } },
        Date, Set, Map, Array, Object,
    } as unknown as vm.Context & { window: Record<string, unknown>; Spect: { prototype: Record<string, unknown> } };
    const obsSet = new Set<Record<string, unknown>>();
    Object.assign(uCtx.window, { lmSpectIdx: uCtx['lmSpectIdx'], lmObsOfSource: uCtx['lmObsOfSource'], lmObsUntrack: uCtx['lmObsUntrack'], lmSetFreeSpectate: uCtx['lmSetFreeSpectate'] });
    uCtx['legendmod'] = uCtx.window['legendmod']; uCtx['profiles'] = uCtx.window['profiles']; uCtx['defaultmapsettings'] = uCtx.window['defaultmapsettings'];
    vm.createContext(uCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'spect', 'unit-own.js'), 'utf8'), uCtx);
    const spProto = uCtx.Spect.prototype as Record<string, (...a: unknown[]) => unknown>;
    const spSockSrc = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'spect', 'unit-socket.js'), 'utf8');
    // Test _lmAdoptOwn directly on virus, ejected, food vs normal
    const unitMock: Record<string, unknown> = Object.assign(Object.create(spProto), {
        number: 2, connectionGeneration: 3, active: true, _lmOwnIds: new Set([10, 11, 12]), _lmOwnIdList: [10, 11, 12], _lmOwn: [],
        _lmUnitSync() { }, sendCursor() { }, _lmClearSourceObservations: undefined
    });
    const mkSc = (id: number, fl: { virus?: boolean; ejected?: boolean; food?: boolean }) => ({
        id, removed: false, _lmOwner: null, isFood: !!fl.food, isVirus: !!fl.virus, isEjected: !!fl.ejected, spectator: 2, _lmGen: 3, _lmOwnIdx: -1, _playerMultiIdx: -1
    });
    const rejVir = !spProto['_lmAdoptOwn']!.call(unitMock, mkSc(10, { virus: true }));
    const rejEj = !spProto['_lmAdoptOwn']!.call(unitMock, mkSc(11, { ejected: true }));
    const accNorm = !!spProto['_lmAdoptOwn']!.call(unitMock, mkSc(12, {}));
    // Verify flushCellsData keeps cleaning after first removeCell throw via unit-socket methods
    const clearFnBlock = spSockSrc.slice(spSockSrc.indexOf('_lmClearSourceObservations('), spSockSrc.indexOf('/** @param {number} value'));
    const sockObj = vm.runInContext('({ ' + clearFnBlock + ' })', uCtx) as Record<string, (...a: unknown[]) => unknown>;
    let c2Removed = false;
    const oc1 = { id: 101, spectator: 2, _lmGen: 3, _lmLeaveAll() { obsSet.delete(this); }, removeCell() { obsSet.delete(this); throw new Error('obs1 fault'); } };
    const oc2 = { id: 102, spectator: 2, _lmGen: 3, removeCell() { obsSet.delete(this); c2Removed = true; } };
    obsSet.add(oc1); obsSet.add(oc2);
    Object.assign(unitMock, sockObj);
    let flushErr = '';
    try { (unitMock['flushCellsData'] as () => void).call(unitMock); } catch (e) { flushErr = (e as Error).message; }
    check('#134 LM-B23/B26: _lmAdoptOwn rejects virus/ejected and flushCellsData removes remaining cells after fault',
        rejVir && rejEj && accNorm && flushErr === 'obs1 fault' && c2Removed && obsSet.size === 0 && (uCtx['_lmFood'] as { feed: Map<number, boolean> }).feed.size === 0);

    /* LM-B24 (frame-step) + LM-B27 (ws-packet-guard) + LM-B28/B29 (app-input-actions) */
    const fsCtx = {
        window: { legendmod: { _lmRenderAt: 1000, time: 0, viewX: 0, viewY: 0, getCursorPosition() { }, sortCells() { }, compareCells() { }, camMinX: 0, camMinY: 0, camMaxX: 0, camMaxY: 0 } } as Record<string, unknown>,
        lmMbFrameHide() { }, lmDlSync() { }, lmWorldChatLookup() { }, defaultmapsettings: {},
        Number, Math, performance, Array, Object, Map,
    } as unknown as vm.Context & { window: Record<string, unknown> };
    vm.createContext(fsCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'world', 'frame-step.js'), 'utf8'), fsCtx);
    const snapCell = {
        x: 100, y: 100, size: 500, startX: 100, startY: 100, startSize: 500, targetX: 1000, targetY: 1000, targetSize: 50,
        time: 1000, updateTime: 2990, removed: false,
        moveCell() { const d = Math.max(0, Math.min(1, ((fsCtx.window['legendmod'] as { time: number }).time - this.updateTime) / 120)); this.x = this.startX + (this.targetX - this.startX) * d; }
    };
    (fsCtx as unknown as { lmWorldFrameStep: (n: number, c: unknown[], v: unknown, m: string | null) => void }).lmWorldFrameStep(
        3000, [snapCell], { camX: 0, camY: 0, scale: 1, canvasWidth: 800, canvasHeight: 600, setView() { } }, 'Me'
    );
    const b24Ok = snapCell.x === 1000 && snapCell.startX === 1000 && snapCell.startSize === 50 && snapCell.updateTime === 2990;
    /* #265 CRIT-TAB-MOTION: the tab return's snap (the real visibilitychange listener of render-2d-overlays.js) sets
     * _lmRenderAt, so the frame step's stall snap above does not run: the first move after it must not glide back from
     * the glide start of before the tab was hidden (it showed 120 -> 60 with a packet 50 ms old) */
    {
        const docL: Record<string, () => void> = {};
        const rLm: Record<string, unknown> = { cells: [], food: [], removedCells: [], time: 0 };
        const rDr: Record<string, unknown> = {
            setCanvas() { this['canvas'] = {}; this['ctx'] = {}; }, resizeCanvas() { }
        };
        const rw: Record<string, unknown> = {
            legendmod: rLm, application: { resetMiniMapSectors() { }, sendResyncRequest() { } }, drawRender: rDr,
            _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
            lmIdxClear: (a: unknown[]) => { a.length = 0; return a; }, console: { warn() { } }, Date, Math, Number, requestAnimationFrame: () => 0,
            document: { hidden: false, addEventListener: (k: string, f: () => void) => { docL[k] = f; } }
        };
        rw['window'] = rw;
        vm.createContext(rw);
        vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'render', 'render-2d-overlays.js'), 'utf8'), rw, { filename: 'render-2d-overlays.js' });
        (rDr['init'] as () => void).call(rDr);
        const t0 = Date.now();
        const tabCell = {
            x: 0, y: 0, size: 40, startX: 0, startY: 0, startSize: 40, targetX: 120, targetY: 0, targetSize: 100,
            time: t0 - 50, updateTime: t0 - 50, removed: false,
            moveCell() {
                const d = Math.max(0, Math.min(1, ((fsCtx.window['legendmod'] as { time: number }).time - this.updateTime) / 120));
                this.x = this.startX + (this.targetX - this.startX) * d; this.size = this.startSize + (this.targetSize - this.startSize) * d;
            }
        };
        (rLm['cells'] as unknown[]).push(tabCell);
        const vis = docL['visibilitychange'];
        if (vis) vis();
        const fsLm0 = fsCtx.window['legendmod'] as Record<string, unknown>;
        fsLm0['_lmRenderAt'] = rLm['_lmRenderAt'];
        (fsCtx as unknown as { lmWorldFrameStep: (n: number, c: unknown[], v: unknown, m: string | null) => void }).lmWorldFrameStep(
            (rLm['_lmRenderAt'] as number) + 10, [tabCell], { camX: 0, camY: 0, scale: 1, canvasWidth: 800, canvasHeight: 600, setView() { } }, 'Me');
        check('#265 CRIT-TAB-MOTION: after a tab return the first move keeps the snapped place (no glide back from the old start; updateTime kept)',
            !!vis && tabCell.x === 120 && tabCell.size === 100 && tabCell.updateTime === t0 - 50);
        if (tabCell.x !== 120) console.log('  tab return: x ' + tabCell.x + ' size ' + tabCell.size);
    }
    /* #256 RC-04 (#253 A4-R01): a throwing profiler (recordPhase after the move) never stops the world step */
    {
        const fsLm = fsCtx.window['legendmod'] as Record<string, unknown>;
        const ran: string[] = [];
        fsLm['sortCells'] = () => { ran.push('sort'); };
        fsLm['compareCells'] = () => { ran.push('compare'); };
        let calls = 0;
        fsCtx.window['clientProfiler'] = { netOn: true, isEnabled() { return true; }, recordPhase() { calls++; throw new Error('diag boom'); }, recordStep() { calls++; } };
        let stepErr = '';
        try {
            (fsCtx as unknown as { lmWorldFrameStep: (n: number, c: unknown[], v: unknown, m: string | null) => void }).lmWorldFrameStep(
                3010, [], { camX: 0, camY: 0, scale: 1, canvasWidth: 800, canvasHeight: 600, setView() { ran.push('camera'); } }, 'Me');
        } catch (e) { stepErr = (e as Error).message; }
        delete fsCtx.window['clientProfiler'];
        check('#256 RC-04: a throwing profiler phase never interrupts the world step (camera, sort and compare still run, timing stops)',
            stepErr === '' && ran.join(',') === 'camera,sort,compare' && calls === 1);
    }
    /* #253 A1-04 / ROOT-A14-11: the chat phase is presentation; a failing optional owner (here Streamer Mode's isActive)
     * leaves the bubble maps empty and the frame step returns normally (before: the throw left lmWorldFrameStep and the
     * renderer lost the frame). #253 A4-R05: with the speech and the typing mark both on, the own cell is looked up
     * once per frame (before: two scans of the same cells) */
    {
        const fsW = fsCtx.window as Record<string, unknown>;
        const fsLm = fsW['legendmod'] as Record<string, unknown>;
        (fsCtx as Record<string, unknown>)['console'] = { warn() { }, log() { } };
        (fsCtx as Record<string, unknown>)['defaultmapsettings'] = { showChat: true, showChatMyOwn: true };
        fsW['application'] = { chatHistory: [], commandHistory: [], lastSentNick: '' };
        const view: Record<string, unknown> = { camX: 0, camY: 0, scale: 1, canvasWidth: 800, canvasHeight: 600, setView() { } };
        const stale = new Map([['x', { time: 1 }]]);
        view['_chatLookup'] = stale;
        fsW['LM'] = { ui: { streamer: { isActive() { throw new Error('streamer boom'); } } } };
        let chatErr = '';
        try {
            (fsCtx as unknown as { lmWorldFrameStep: (n: number, c: unknown[], v: unknown, m: string | null, a?: number, b?: number, t?: number) => void }).lmWorldFrameStep(
                3020, [], view, 'Me');
        } catch (e) { chatErr = (e as Error).message; }
        check('#253 A1-04 / ROOT-A14-11: a failing optional chat presentation owner never interrupts the frame step (maps left empty)',
            chatErr === '' && stale.size === 0);
        if (chatErr) console.log('  chat phase threw: ' + chatErr);
        let looks = 0;
        const own = { id: 1, size: 100, targetNick: 'Me', x: 0, y: 0, isPlayerCell: true, removed: false, isInView() { looks++; return true; }, moveCell() { } };
        fsLm['_playerCellIDSet'] = new Set([1]);
        fsW['voiceStarted'] = true;
        fsW['LM'] = { voice: { speakingSince: 3000 } };
        (fsCtx as unknown as { lmWorldFrameStep: (n: number, c: unknown[], v: unknown, m: string | null, a?: number, b?: number, t?: number) => void }).lmWorldFrameStep(
            3030, [own], view, 'Me', undefined, undefined, 3010);
        const marks = view['_chatLookup'] as Map<string, { voiceActivity?: boolean }>;
        check('#253 A4-R05: the speech and the typing mark share one look for the own cell (one scan, the speech mark kept)',
            looks === 1 && marks.get('Me')?.voiceActivity === true);
        if (looks !== 1) console.log('  own-cell looks: ' + looks);
        delete fsW['LM']; delete fsW['voiceStarted']; delete fsLm['_playerCellIDSet'];
        (fsCtx as Record<string, unknown>)['defaultmapsettings'] = {};
    }
    const pgCtx = {
        window: { _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s), legendmod: {} } as Record<string, unknown>,
        Date, RangeError, console: { warn() { } },
    } as unknown as vm.Context & { window: Record<string, unknown> };
    vm.createContext(pgCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'world', 'ws-packet-guard.js'), 'utf8'), pgCtx);
    const pgLm = pgCtx.window['legendmod'] as {
        lastValidPacket?: number; _lmBadPktN?: number;
        _lmHandlePacket(d: DataView): void; _lmRejectPkt(): void; handleMessage(d: DataView): void;
    };
    pgLm._lmHandlePacket = function (d: DataView) { if (d.getUint8(0) === 17) this._lmRejectPkt(); };
    pgLm.lastValidPacket = 0;
    pgLm.handleMessage(view([17]));
    const b27Ok = pgLm.lastValidPacket === 0 && pgLm._lmBadPktN === 1;
    check('#134 LM-B24/B27: stall snap syncs start coords cleanly and rejected packet does not advance lastValidPacket', b24Ok && b27Ok);

    /* LM-B28/B29: app-input-actions throwing cleanup leaves lockPosition / macro state clean */
    const appActCtx = {
        window: {
            _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s),
            legendmod: { serverType: 'agar2', _lmSplitGen: 0, _lmMacroRuns: [] as unknown[] },
            application: {},
            core: { doubleSplit() { throw new Error('send boom'); }, eject() { throw new Error('eject boom'); } },
            lockPosition: false,
            _lmLockBy: null as unknown,
            _lmSplitDelay: () => 50,
            _lmPopSplitDelay: () => 50,
            _lmMacroRuns: [] as unknown[],
            requestAnimationFrame: () => 99,
            cancelAnimationFrame() { },
        } as Record<string, unknown>,
        lmActiveUnit: () => ({ target: {}, focus: 0 }),
        defaultmapsettings: { macroFeeding: 10 },
        performance: { now: () => 1000 },
        setTimeout, clearTimeout,
        Number, Math, Error,
    } as unknown as vm.Context & { window: Record<string, unknown> };
    Object.assign(appActCtx.window, { lmActiveUnit: appActCtx['lmActiveUnit'], lmActiveSocket: () => ({}), lmActiveConnGen: () => 1, lmActiveLifeGen: () => 1 });
    vm.createContext(appActCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'app', 'app-input-actions.js'), 'utf8'), appActCtx);
    const appAct = appActCtx.window['application'] as Record<string, (...a: unknown[]) => unknown>;
    let b28Err = '';
    try { appAct['crazyDoubleSplit']!(); } catch (e) { b28Err = (e as Error).message; }
    const b28Ok = b28Err === 'send boom' && !appActCtx.window['lockPosition'] && !appActCtx.window['_lmLockBy'];
    let b29Err = '';
    try { appAct['macroFeed']!(true); } catch (e) { b29Err = (e as Error).message; }
    const b29Ok = b29Err === 'eject boom' && !appAct['macroFeedActive'] && appAct['macroFeedTimer'] == null;
    check('#134 LM-B28/B29: throwing split/macro-feed clears lockPosition and active loop state', b28Ok && b29Ok);

    /* LM-B30/B31: input-handlers press tokens & press-time held command identity */
    const ihTimers: Array<() => void> = [];
    const ihDocListeners: Record<string, Array<(ev: unknown) => void>> = {};
    const ihWinListeners: Record<string, Array<(ev: unknown) => void>> = {};
    let feedUpCalls = 0, otherUpCalls = 0;
    const ihHotkeys: Record<string, string> = { E: 'hk-macroFeed' };
    const ihKeyBlind: Record<string, boolean> = {};
    const ihHotkeysCmd: Record<string, { keyDown?: () => void; keyUp?: () => void }> = {
        'hk-macroFeed': { keyDown() { }, keyUp() { feedUpCalls++; } },
        'hk-other': { keyDown() { }, keyUp() { otherUpCalls++; } },
    };
    const ihCtx = {
        window: {
            addEventListener: (t: string, f: (ev: unknown) => void) => { (ihWinListeners[t] ||= []).push(f); },
            legendmod: { play: true }, application: {}, drawRender: { resizeCanvas() { } },
            hotkeysSetup: {
                inputClassName: 'hk-input', freeSpectateKey: () => 'Q', mouseKey: () => '',
                getPressedKey: (e: { keyCode?: number }) => (e.keyCode === 69 ? 'E' : ''),
            },
            location: { pathname: '/' }, history: {}, document: { hidden: false, addEventListener: (t: string, f: (ev: unknown) => void) => { (ihDocListeners[t] ||= []).push(f); } },
            requestAnimationFrame: () => 1, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
            _lmInitInputHandlers: undefined as unknown,
        } as Record<string, unknown>,
        document: { hidden: false, addEventListener: (t: string, f: (ev: unknown) => void) => { (ihDocListeners[t] ||= []).push(f); }, onmousedown: null, onmouseup: null } as Record<string, unknown>,
        hotkeys: ihHotkeys,
        keyBlind: ihKeyBlind,
        hotkeysCommand: ihHotkeysCmd,
        defaultmapsettings: {},
        ogarhusettings() { }, ogarhusettingsImportExportMobile() { },
        setTimeout: (f: () => void) => { ihTimers.push(f); return ihTimers.length; },
        $: () => ({ is: () => true }),
        isMobile: false,
        Object, Array, Number, RegExp, Math,
    } as unknown as vm.Context & { window: Record<string, unknown>; document: Record<string, unknown> };
    Object.assign(ihCtx.window, { hotkeys: ihHotkeys, keyBlind: ihKeyBlind, hotkeysCommand: ihHotkeysCmd });
    vm.createContext(ihCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'input', 'input-handlers.js'), 'utf8'), ihCtx);
    (ihCtx.window['_lmInitInputHandlers'] as () => void)();
    const onkd = ihCtx.document['onkeydown'] as (e: Record<string, unknown>) => void;
    const onku = ihCtx.document['onkeyup'] as (e: Record<string, unknown>) => void;
    const kdEv1 = { keyCode: 69, target: { tagName: 'DIV' }, preventDefault() { } };
    const kuEv1: Record<string, unknown> = { keyCode: 69, target: { tagName: 'DIV' }, preventDefault() { } };
    onkd(kdEv1);
    /* Queue capture keyup fallback, simulate normal keyup + immediate re-press before timer fires */
    for (const fn of ihWinListeners['keyup'] || []) fn(kuEv1);
    onku(kuEv1);
    onkd(kdEv1);
    /* Rebind live key while held: press-time identity must remain hk-macroFeed */
    ihHotkeys['E'] = 'hk-other';
    while (ihTimers.length) ihTimers.shift()!();
    const b30Ok = ihKeyBlind['E'] === true && feedUpCalls === 1;
    const b31Ok = (ihCtx.window['_lmMacroFeedHeld'] as () => boolean)() === true && (ihCtx.window['_lmHotkeyHeld'] as (c: string) => boolean)('hk-other') === false;
    onku({ keyCode: 69, target: { tagName: 'DIV' }, preventDefault() { } });
    check('#134 LM-B30/B31: stale keyup fallback does not release newer press and held check tracks press-time command',
        b30Ok && b31Ok && feedUpCalls === 2 && otherUpCalls === 0);
}

/* Animated skins (modules/skins/gif-skins.js) past their byte budget: two big animations drawn at the same
 * time; the second one stays static instead of freeing the playing first one, which then decoded again and
 * freed the second (a decode without end). An animation not drawn for a while still makes room. */
{
    let gsClock = 1000, gsMade = 0;
    const gsPosted: { id: number }[] = [];
    let gsWorker: { onmessage: ((e: { data: unknown }) => void) | null } | null = null;
    class GsWorker {
        onmessage: ((e: { data: unknown }) => void) | null = null;
        onerror: (() => void) | null = null;
        constructor() { gsWorker = this; }
        postMessage(m: { id: number }) { gsPosted.push(m); }
        terminate() { }
    }
    const gsCtx = {
        performance: { now: () => gsClock },
        /* the conversion slices run at once; the decode deadline (#146 LM-ANIM-01) is not reached here */
        setTimeout: (f: () => void, ms?: number) => { if (!((ms ?? 0) > 1000)) f(); return 1; }, clearTimeout: () => { },
        setInterval: () => 1, clearInterval: () => { },
        Worker: GsWorker, Blob: class { }, URL: { createObjectURL: () => 'blob:gif' }, ImageData: class { },
        document: { createElement: () => { gsMade++; return { width: 0, height: 0, getContext: () => ({ putImageData() { } }) }; } },
    } as unknown as vm.Context & { window: unknown; LM: { skins: { gifSkins: { frame(u: string, s: unknown, d: null): { key: string } | null } } } };
    gsCtx.window = gsCtx;
    /* the engine clock gif-skins reads (app-helpers.js lmClockMs), on this test's performance.now */
    gsCtx['lmClockMs'] = () => (gsCtx['performance'] as { now: () => number }).now();
    vm.createContext(gsCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'skins', 'gif-skins.js'), 'utf8'), gsCtx);
    const gs = gsCtx.LM.skins.gifSkins, gsSrc = {};
    /* 3000 px x 2 frames: 72 MB each, two of them past the 96 MB budget */
    const gsReply = (m: { id: number }) => gsWorker!.onmessage!({ data: { id: m.id, r: { ok: true, why: '', size: 3000, frames: [new ArrayBuffer(4), new ArrayBuffer(4)], ms: [100, 100] } } });
    gs.frame('a.gif', gsSrc, null);
    gs.frame('b.gif', gsSrc, null);
    gsPosted.slice().forEach(gsReply);
    /* #253 RES-06: b, which the budget parks, makes no canvas (2 for a; 4 when b was converted first) */
    const gsMadeAB = gsMade;
    gsClock += 50;
    const gsA = !!gs.frame('a.gif', gsSrc, null), gsB = gs.frame('b.gif', gsSrc, null) === null;
    gsClock += 50;
    gs.frame('a.gif', gsSrc, null);
    gs.frame('b.gif', gsSrc, null);
    const gsNoLoop = gsPosted.length === 2;
    /* a is not drawn for 2 s: a new animation c takes its room */
    gsClock += 2000;
    gs.frame('c.gif', gsSrc, null);
    gsReply(gsPosted[gsPosted.length - 1]!);
    const gsC = !!gs.frame('c.gif', gsSrc, null) && gsPosted.length === 3;
    check('gif-skins: past the byte budget a playing animation is not freed for a new one (no decode loop); an idle one is',
        gsA && gsB && gsNoLoop && gsC);
    check('gif-skins #253 RES-06: a result the byte budget parks makes no canvas (a: 2, b parked: 0); c, admitted in the room of an idle one, makes its 2',
        gsMadeAB === 2 && gsMade === 4);
    if (!(gsMadeAB === 2 && gsMade === 4)) console.log('     canvases after a and b ' + gsMadeAB + ', after c ' + gsMade);
    /* #225: the cells of one rendered frame (drawRender._jellyFrameId) share one clock read: the same animation
     * frame for all of them, the next rendered frame reads the clock again and moves on; outside a frame (no
     * drawRender) every lookup reads it */
    const gsFrame = gs.frame as unknown as (u: string, s: unknown, d: object | null) => { key: string } | null;
    let gsReads = 0;
    (gsCtx['performance'] as { now: () => number }).now = () => { gsReads++; return gsClock; };
    const gsDr = { _jellyFrameId: 7, glSkinArray: null };
    const gsK0 = (gsFrame('c.gif', gsSrc, gsDr) || { key: '' }).key;
    gsClock += 100;
    const gsK0b = (gsFrame('c.gif', gsSrc, gsDr) || { key: '' }).key, gsReads0 = gsReads;
    gsDr._jellyFrameId = 8;
    const gsK1 = (gsFrame('c.gif', gsSrc, gsDr) || { key: '' }).key, gsReads1 = gsReads;
    gsFrame('c.gif', gsSrc, null); gsFrame('c.gif', gsSrc, null);
    check('gif-skins (#225): one clock read per rendered frame shared by its cells (the same animation frame), the next frame moves on; no drawRender: a read per lookup',
        !!gsK0 && gsK0b === gsK0 && gsReads0 === 1 && gsK1 !== gsK0 && gsReads1 === 2 && gsReads === 4);
    if (!(gsReads0 === 1 && gsReads1 === 2)) console.log('     ' + JSON.stringify({ gsK0, gsK0b, gsK1, gsReads0, gsReads1, gsReads }));
}
/* #146 LM-ANIM-01..04: two decodes that never answer end at the job deadline (the stuck worker is replaced, a late
 * answer is dropped) instead of holding both slots for good; a queued animation freed by the sweep leaves the
 * queue; a decoded result holds its slot until its frames are canvases; a not animated picture not drawn for
 * a while is forgotten (it stayed for the page's life) and is checked again when drawn. */
{
    let clock = 1000, timerId = 0, step = 0;
    const timers = new Map<number, { f: () => void; at: number }>();
    let sweepFn: (() => void) | null = null;
    const posted: { id: number; url: string; w: AnWorker }[] = [], workers: AnWorker[] = [];
    class AnWorker {
        onmessage: ((e: { data: unknown }) => void) | null = null;
        onerror: (() => void) | null = null;
        dead = false;
        constructor() { workers.push(this); }
        postMessage(m: { id: number; url: string }) { posted.push({ id: m.id, url: m.url, w: this }); }
        terminate() { this.dead = true; }
    }
    const slices: (() => void)[] = [];
    const ctx = {
        performance: { now: () => (clock += step) },
        setTimeout: (f: () => void, ms?: number) => {
            if ((ms ?? 0) <= 16) { slices.push(f); return 0; }
            timers.set(++timerId, { f, at: clock + (ms ?? 0) }); return timerId;
        },
        clearTimeout: (id: number) => { timers.delete(id); },
        setInterval: (f: () => void) => { sweepFn = f; return 7; }, clearInterval: () => { sweepFn = null; },
        Worker: AnWorker, Blob: class { }, URL: { createObjectURL: () => 'blob:gif' }, ImageData: class { },
        document: { createElement: () => ({ width: 0, height: 0, getContext: () => ({ putImageData() { } }) }) },
    } as unknown as vm.Context & { window: unknown; LM: { skins: { gifSkins: {
        frame(u: string, s: unknown, d: null): { key: string } | null;
        stats(): { held: number; queued: number; running: number; notAnimated: number } } } } };
    ctx.window = ctx;
    ctx['lmClockMs'] = () => (ctx['performance'] as { now: () => number }).now();
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'skins', 'gif-skins.js'), 'utf8'), ctx);
    const gs = ctx.LM.skins.gifSkins;
    const advance = (ms: number): void => {
        clock += ms;
        for (const [id, t] of [...timers]) if (t.at <= clock && timers.has(id)) { timers.delete(id); t.f(); }
    };
    /* a decode never started (the old code) is reported by the check below, not thrown */
    const reply = (p: { id: number; w: AnWorker } | undefined, r: object): void => { if (p && p.w.onmessage) p.w.onmessage({ data: { id: p.id, r } }); };
    const src = (): object => ({ _lmBlob: { size: 1 } });
    /* two decodes that never answer, three animations queued behind them */
    gs.frame('h1.gif', src(), null); gs.frame('h2.gif', src(), null);
    for (const u of ['q1.gif', 'q2.gif', 'q3.gif']) gs.frame(u, src(), null);
    const queuedBefore = gs.stats().queued;
    /* the queued ones are not drawn for 31 s: the sweep frees them and they leave the queue (ANIM-02) */
    clock += 31000; gs.frame('h1.gif', null, null); gs.frame('h2.gif', null, null);
    if (sweepFn) (sweepFn as () => void)();
    const queuedAfterSweep = gs.stats().queued;
    /* the deadline ends both stuck decodes and replaces the worker; a new animation then decodes (ANIM-01) */
    advance(30000);
    const firstWorker = workers[0]!, stuckPost = posted[0];
    gs.frame('n1.gif', src(), null);
    const n1Post = posted.find((p) => p.url === 'n1.gif');
    const recovered = firstWorker.dead && !!n1Post && n1Post.w !== firstWorker && gs.stats().running === 1;
    /* the old worker's late answer is dropped */
    let lateOk = true;
    try { reply(stuckPost, { ok: true, why: '', size: 8, frames: [new ArrayBuffer(4), new ArrayBuffer(4)], ms: [100, 100] }); } catch (e) { lateOk = false; }
    lateOk = lateOk && gs.stats().running === 1;
    /* the decoded result keeps its slot while its frames become canvases (ANIM-03) */
    step = 5; /* each slice's time is up at once: the conversion waits for its next slice */
    reply(n1Post, { ok: true, why: '', size: 8, frames: [new ArrayBuffer(4), new ArrayBuffer(4), new ArrayBuffer(4)], ms: [100, 100, 100] });
    step = 0;
    const heldWhileConverting = gs.stats().running === 1 && slices.length > 0;
    while (slices.length) slices.shift()!();
    const freedAfterConvert = gs.stats().running === 0 && !!gs.frame('n1.gif', null, null);
    /* a static picture: forgotten after NEG_IDLE without draws, checked again when drawn (ANIM-04) */
    gs.frame('st.png', src(), null);
    const stPost = posted.find((p) => p.url === 'st.png');
    reply(stPost, { ok: false, why: 'static', size: 0, frames: [], ms: [] });
    const stHeld = gs.stats().held;
    clock += 301000; gs.frame('n1.gif', null, null);
    if (sweepFn) (sweepFn as () => void)();
    /* only the drawn n1 is left */
    const stGone = gs.stats().held === 1;
    gs.frame('st.png', src(), null);
    const stAgain = posted.filter((p) => p.url === 'st.png').length === 2;
    const ok = queuedBefore === 3 && queuedAfterSweep === 0 && recovered && lateOk && heldWhileConverting && freedAfterConvert && stGone && stAgain;
    if (!ok) console.log(JSON.stringify({ queuedBefore, queuedAfterSweep, recovered, lateOk, heldWhileConverting, freedAfterConvert, stHeld, stGone, stAgain, posts: posted.map((p) => p.url) }));
    check('gif-skins: stuck decodes end at the job deadline (worker replaced, late answer dropped), a freed queued animation leaves the queue, a result holds its slot until converted, a static picture is forgotten when not drawn (#146 LM-ANIM-01..04)', ok);
}
/* RA-12-02 regression: stable source identities, replacement of negative/ready entries, and a late obsolete reply. */
{
    let clock = 1000;
    type Post = { id: number; blob: unknown; w: RevisionWorker };
    const posted: Post[] = [];
    class RevisionWorker {
        onmessage: ((e: { data: unknown }) => void) | null = null;
        postMessage(m: { id: number; blob: unknown }) { posted.push({ id: m.id, blob: m.blob, w: this }); }
        terminate() { }
    }
    const ctx = {
        performance: { now: () => clock }, setTimeout: () => 1, clearTimeout() { },
        setInterval: () => 7, clearInterval() { },
        Worker: RevisionWorker, Blob: class { }, URL: { createObjectURL: () => 'blob:gif' }, ImageData: class { },
        document: { createElement: () => ({ width: 0, height: 0, getContext: () => ({ putImageData() { } }) }) }
    } as unknown as vm.Context & { window: unknown; LM: { skins: { gifSkins: {
        frame(u: string, s: unknown, d: null): { key: string } | null;
        stats(): { held: number; running: number; bytes: number };
    } } } };
    ctx.window = ctx;
    ctx['lmClockMs'] = () => (ctx['performance'] as { now: () => number }).now();
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'skins', 'gif-skins.js'), 'utf8'), ctx);
    const gs = ctx.LM.skins.gifSkins, url = 'revision.gif';
    const a = { size: 1 }, b = { size: 1 }, c = { size: 1 }, d = { size: 1 };
    const staticResult = { ok: false, why: 'static', size: 0, frames: [], ms: [] };
    const readyResult = () => ({ ok: true, why: '', size: 1, frames: [new ArrayBuffer(4), new ArrayBuffer(4)], ms: [100, 100] });
    const reply = (blob: unknown, r: object): void => {
        const p = posted.find(x => x.blob === blob);
        if (p && p.w.onmessage) p.w.onmessage({ data: { id: p.id, r } });
    };
    gs.frame(url, { _lmBlob: a }, null); reply(a, staticResult);
    clock += 60000;
    gs.frame(url, { _lmBlob: a }, null); /* new wrapper, identical source */
    const stableNegative = posted.length === 1 && gs.stats().running === 0;
    gs.frame(url, { _lmBlob: b }, null); reply(b, readyResult());
    const bKey = gs.frame(url, { _lmBlob: b }, null)?.key;
    const replacedNegative = !!bKey && posted.length === 2 && gs.stats().bytes === 8;
    const cPending = gs.frame(url, { _lmBlob: c }, null) === null;
    const releasedReady = gs.stats().bytes === 0;
    gs.frame(url, { _lmBlob: d }, null);
    reply(c, readyResult()); /* superseded while decoding: its slot settles, frames must not publish */
    const staleDropped = gs.frame(url, { _lmBlob: d }, null) === null && gs.stats().running === 1 && gs.stats().bytes === 0;
    reply(d, readyResult());
    const dKey = gs.frame(url, { _lmBlob: d }, null)?.key;
    const replacementReady = !!dKey && dKey !== bKey && gs.stats().running === 0 && gs.stats().bytes === 8 &&
        posted.length === 4 && gs.stats().held === 1;
    const noBlob = {};
    gs.frame('no-blob.gif', noBlob, null);
    const plainPost = posted[posted.length - 1]!;
    if (plainPost.w.onmessage) plainPost.w.onmessage({ data: { id: plainPost.id, r: staticResult } });
    gs.frame('no-blob.gif', noBlob, null);
    const stableNoBlob = posted.length === 5;
    check('RA-12-02: replacement invalidates negative/ready animation, same Blob or picture is stable, superseded reply cannot publish', stableNegative && replacedNegative &&
        cPending && releasedReady && staleDropped && replacementReady && stableNoBlob);
}
/* end RA-12-02 */

/* An animated skin download that stalls after its headers ends at the decoder's deadline as an error tried again
 * later: it held one of the two decode slots for good (two of them stopped every later animated skin). */
async function gifFetchDeadline(): Promise<void> {
    type Sig = { aborted: boolean; addEventListener(type: string, f: () => void): void };
    const timers: ((() => void) | null)[] = [];
    const gfCtx = {
        AbortController: globalThis.AbortController, Uint8Array, ArrayBuffer, Promise,
        setTimeout: (f: () => void) => timers.push(f), clearTimeout: (id: number) => { timers[id - 1] = null; },
        fetch: (_u: string, init: { signal?: Sig }) => Promise.resolve({ ok: true, status: 200, arrayBuffer: () => new Promise((_res, rej) => {
            if (init.signal) init.signal.addEventListener('abort', () => rej(new Error('aborted')));
        }) })
    } as unknown as vm.Context & { window: unknown; LM: { skins: { gifSkins: { decode(job: unknown): Promise<{ ok: boolean; why: string }> } } } };
    gfCtx.window = gfCtx;
    gfCtx['lmClockMs'] = () => Date.now();
    vm.createContext(gfCtx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'skins', 'gif-skins.js'), 'utf8'), gfCtx);
    const got: { res: { ok: boolean; why: string } | null } = { res: null };
    gfCtx.LM.skins.gifSkins.decode({ id: 1, url: 'https://slow.example/a.gif', blob: null, max: 512, frames: 64, mainThread: false }).then((r) => { got.res = r; });
    const tick = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
    await tick(); await tick();
    const armed = timers.filter(Boolean).length;
    timers.forEach((f) => { if (f) f(); });
    for (let i = 0; i < 5; i++) await tick();
    const res = got.res;
    const ok = armed === 1 && !!res && !res.ok && res.why === 'error';
    if (!ok) console.log(JSON.stringify({ armed, res }));
    check('gif-skins: a download that stalls after its headers ends at the deadline (its decode slot is freed, tried again later)', ok);
}
/* Theme Workshop gallery (modules/themeworkshop.js loadGallery): a catalogue that stalls after its headers ends at
 * its deadline as a failure (the Retry button); it showed "loading" for good and opening the tab again never asked. */
async function themeGalleryDeadline(): Promise<void> {
    const src = fs.readFileSync(path.join(_root, 'LMexpress', 'modules', 'themeworkshop.js'), 'utf8');
    const from = src.indexOf('function loadGallery()'), to = src.indexOf('/* ═══ Import / export', from);
    if (from < 0 || to < from) { check('theme workshop: loadGallery is found (deadline)', false); return; }
    type Sig = { addEventListener(type: string, f: () => void): void };
    const timers: ((() => void) | null)[] = [];
    const g = vm.createContext({
        AbortController: globalThis.AbortController, Promise, encodeURIComponent,
        setTimeout: (f: () => void) => timers.push(f), clearTimeout: (id: number) => { timers[id - 1] = null; },
        W: { OgVer: '1', fetch: (_u: string, init: { signal?: Sig }) => Promise.resolve({ ok: true, text: () => new Promise((_res, rej) => {
            if (init.signal) init.signal.addEventListener('abort', () => rej(new Error('aborted')));
        }) }) },
        CATALOGUE_URL: 'https://example.invalid/catalogue.json', MAX_CATALOGUE_CHARS: 1e6, cleanCatalogue: (v: unknown) => v,
        gallery: null, galleryState: '', tab: 'gallery', isOpen: () => false, render: () => undefined
    }) as vm.Context & Record<string, unknown>;
    vm.runInContext(src.slice(from, to) + '\nloadGallery();', g);
    const tick = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
    await tick(); await tick();
    const armed = timers.filter(Boolean).length;
    timers.forEach((f) => { if (f) f(); });
    for (let i = 0; i < 5; i++) await tick();
    const ok = armed === 1 && g['galleryState'] === 'fail';
    if (!ok) console.log(JSON.stringify({ armed, state: g['galleryState'] }));
    check('theme workshop: a gallery catalogue that stalls after its headers ends at the deadline as a failure (Retry shown)', ok);
}
/* Browser bots (agar-actions.js LMBotsWorkerSocket): a bot core download that stalls after its headers ends at the
 * 8 s deadline (runtime-globals.js _lmFetchWithin) as a failed connection; the bots stayed "connecting" for good. */
async function botsCoreDeadline(): Promise<void> {
    const rg = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8');
    const aa = fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-actions.js'), 'utf8');
    const f0 = rg.indexOf('function _lmFetchWithin('), f1 = rg.indexOf('function lmRagaConfig(', f0);
    const c0 = aa.indexOf('class LMBotsWorkerSocket {'), c1 = aa.indexOf('window.LMBotsWorkerSocket = LMBotsWorkerSocket', c0);
    if (f0 < 0 || f1 < f0 || c0 < 0 || c1 < c0) { check('bots: LMBotsWorkerSocket and _lmFetchWithin are found (deadline)', false); return; }
    type Sig = { addEventListener(type: string, f: () => void): void };
    const timers: ((() => void) | null)[] = [];
    const g = vm.createContext({
        AbortController: globalThis.AbortController, Promise, console: { warn: () => undefined },
        setTimeout: (f: () => void) => timers.push(f), clearTimeout: (id: number) => { timers[id - 1] = null; },
        window: { addEventListener: () => undefined, removeEventListener: () => undefined },
        fetch: (_u: string, init?: { signal?: Sig }) => {
            const stalled = (): Promise<never> => new Promise<never>((_res, rej) => {
                if (init && init.signal) init.signal.addEventListener('abort', () => rej(new Error('aborted')));
            });
            return Promise.resolve({ ok: true, text: stalled, blob: stalled });
        }
    }) as vm.Context & Record<string, unknown>;
    vm.runInContext(rg.slice(f0, f1) + '\n' + aa.slice(c0, c1) + '\nthis.LMBotsWorkerSocket = LMBotsWorkerSocket;', g);
    const ws = new (g['LMBotsWorkerSocket'] as new (src: string) => { readyState: number; onclose: ((e: unknown) => void) | null })('https://example.invalid/botcore.js');
    let closed = 0;
    ws.onclose = () => { closed++; };
    const tick = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
    const fire = async (): Promise<void> => {
        for (let i = 0; i < 3; i++) await tick();
        timers.forEach((f, i) => { if (f) { timers[i] = null; f(); } });
        for (let i = 0; i < 3; i++) await tick();
    };
    await fire();
    await fire();
    const ok = ws.readyState === 3 && closed === 1;
    if (!ok) console.log(JSON.stringify({ state: ws.readyState, closed }));
    check('bots: a bot core download that stalls after its headers ends at the 8 s deadline as a failed connection (not connecting for good)', ok);
    /* a custom sound (app-audio.js setSound) whose download stalls after its headers: at the same deadline it plays
     * from its address; it stayed without a source for good */
    timers.length = 0;
    const app: Record<string, unknown> = {};
    const actx = vm.createContext({
        AbortController: globalThis.AbortController, Promise, console: { warn: () => undefined },
        setTimeout: g['setTimeout'], clearTimeout: g['clearTimeout'], fetch: g['fetch'],
        Audio: class { src = ''; crossOrigin = ''; removeAttribute(): void { /* none */ } },
        window: {
            application: app, LMSkinStorage: { getAudio: (_u: string, cb: (d: null) => void) => cb(null) },
            _lmMergeDescriptors: (o: object, d: object) => Object.defineProperties(o, Object.getOwnPropertyDescriptors(d))
        }
    }) as vm.Context & Record<string, unknown>;
    vm.runInContext(rg.slice(f0, f1), actx);
    vm.runInContext(fs.readFileSync(path.join(_root, 'LMexpress', 'engine', 'core', 'app', 'app-audio.js'), 'utf8'), actx);
    const sound = (app['setSound'] as (u: string) => { src: string })('https://example.invalid/a.mp3');
    await fire();
    const soundOk = sound.src === 'https://example.invalid/a.mp3';
    if (!soundOk) console.log(JSON.stringify({ src: sound.src }));
    check('sounds: a custom sound download that stalls after its headers ends at the 8 s deadline and plays from its address', soundOk);
}

/* ---- #141 item 15: Raga.pw (LMexpress/protocols/Raga.md), synthetic packets, no request answered ----
 * a: its world update is read in the agar.io layout (extended flags, account id) and a %rm_ skin id
 *    becomes its address; another %id stays as it is while the config is not loaded (asked for once,
 *    never waited for);
 * b: its 102 (its own channel) reaches neither the protobuf decoder nor the raw login parse (agar.io's does);
 * c: its 241 key is made from the hello host, not from the URL (agar.io's from the URL);
 * d: the config parser keeps only well-formed modes and https skins; the Private list value of a
 *    mode, and a skin of the config, once it is loaded. */
{
    const src = _lmReadSource(srcFile).replace(/\r\n/g, '\n');
    const from = src.indexOf('/* Raga.pw (LMexpress/protocols/Raga.md): the skins of its config'), to = src.indexOf('/* restoreLast: only from the region picker');
    const P = client(src), g = P.g as unknown as vm.Context & Record<string, unknown>;
    const fetched: string[] = [];
    g['fetch'] = (u: string) => { fetched.push(u); return new Promise(() => { }); };
    if (from < 0 || to < from) check('#141 item 15: the Raga.pw block of runtime-globals.js is found', false);
    else vm.runInContext(src.slice(from, to), g);
    type RagaCfg = { modes: { id: number; type: string; label: string }[]; skins: Record<string, string> } | null;
    const fn = <T>(name: string): T => g[name] as T;
    reset(P, 'raga'); P['connectionIntegrity'] = true;
    P.handleMessage(view(world([], [
        { id: 71, x: 10, y: 10, size: 100, color: [9, 1, 1], skin: '%rm_lmtest', name: 'R', acc: 5 },
        { id: 72, x: 30, y: 30, size: 100, color: [1, 9, 1], skin: '%skin_b', name: 'S' }], [])));
    P.handleMessage(view(world([], [{ id: 73, x: 50, y: 50, size: 100, color: [1, 1, 9], skin: '%skin_c', name: 'T' }], [])));
    const c71 = P.indexedCells[71], c72 = P.indexedCells[72];
    const worldOk = !!c71 && c71.skin === 'https://minions.raga.pw/ragamode/skins/normal/rm_lmtest' && c71.accID === 5 &&
        !!c72 && c72.skin === '%skin_b' && fetched.length === 1 && fetched[0] === 'https://minions.raga.pw/ragamode/config';
    /* b */
    let mobile = 0;
    Object.assign(P, { onMobileData() { mobile++; }, _lmOp102Raw() { mobile++; }, _lmOp102Node() { mobile++; } });
    P.handleMessage(view([102, 8, 1, 18, 3, 1, 2, 3]));
    const ragaMobile = mobile;
    reset(P, 'agario');
    P.handleMessage(view([102, 8, 1, 18, 3, 1, 2, 3]));
    const op102Ok = ragaMobile === 0 && mobile === 3;
    /* c */
    const keyArgs: unknown[][] = [];
    const lmK = P as unknown as Record<string, unknown>;
    Object.assign(P, { generateClientKey(...a: unknown[]) { keyArgs.push(a); return 1234; }, ws: 'wss://eu1.raga.pw:8443', _lmRagaHost: 'live-arena-ab12WVdkaGNpNXBidz09' });
    const k241 = [241, 7, 0, 0, 0, 49, 46, 48, 0];
    reset(P, 'raga'); P.handleMessage(view(k241));
    reset(P, 'agario'); P.handleMessage(view(k241));
    const keyOk = keyArgs.length === 2 && keyArgs[0][0] === 'wss://eu1.raga.pw:8443' && keyArgs[0][2] === 'live-arena-ab12WVdkaGNpNXBidz09' &&
        keyArgs[1].length === 2 && lmK['clientKey'] === 1234 && lmK['protocolKey'] === 7;
    /* d */
    const parse = fn<(raw: unknown) => RagaCfg>('lmRagaParseConfig');
    const cfg = parse({
        gameModes: [{ id: 1, type: 'ffa-16x', fullName: 'FFA 16x' }, { id: 1, type: 'dup' }, { id: 2, type: 'bad type!' }, { id: 1000, type: 'big' },
            { id: 2.5, type: 'half' }, { id: 3, type: 'party', shortName: 'PTY' }, null, 'x'],
        skins: [{ ident: 'a', url: 'https://i.example/a.png' }, { ident: 'b', url: 'http://i.example/b.png' }, { ident: 'c d', url: 'https://i.example/c.png' }]
    });
    const parseOk = !!cfg && JSON.stringify(cfg.modes) === '[{"id":1,"type":"ffa-16x","label":"FFA 16x"},{"id":3,"type":"party","label":"PTY"}]' &&
        JSON.stringify(Object.keys(cfg.skins)) === '["a"]' && parse(null) === null && parse({}) === null && parse({ gameModes: 'x' }) === null;
    g['_lmRagaCfg'] = cfg;
    /* #231: Raga.pw's modes left the Private list (no list value of a mode, no findServer) */
    const skinUrl = fn<(s: string) => string>('lmRagaSkinUrl');
    const loadedOk = g['lmRagaListMode'] === undefined && g['lmRagaFindServer'] === undefined &&
        skinUrl('%a') === 'https://i.example/a.png' && skinUrl('%zz') === '%zz' && skinUrl('plain') === 'plain' && skinUrl('%rm_a b') === '%rm_a b' && fetched.length === 1;
    const ragaOk = worldOk && op102Ok && keyOk && parseOk && loadedOk;
    if (!ragaOk) console.log(JSON.stringify({ worldOk, op102Ok, keyOk, parseOk, loadedOk, s71: c71 && c71.skin, s72: c72 && c72.skin, fetched, ragaMobile, mobile, keyArgs }));
    check('#141 item 15: Raga.pw world update (agar.io layout, %rm_ skin address, config asked once), its 102 not read as agar.io\'s, its 241 key from the hello host, its config parsed strictly', ragaOk);
}

/* ---- #231: the Garix handshake of the Private list's Garix entries (protocols/garix.js onOpen, the dispatcher's
 * 172 and 220), a fake socket and the exchange of Delta's GarixProtocol.ts (sendHandshake: 171, u32 1, u32 the
 * time in s; on 172 seed: 205 with 1 ^ time ^ 0x6f67, then 187 with seed ^ 1; on 220: 221 as a guest) ---- */
{
    const src = _lmReadSource(srcFile).replace(/\r\n/g, '\n');
    const P = client(src), g = P.g as unknown as vm.Context & Record<string, unknown>;
    vm.runInContext(_lmReadSource(path.join(_root, 'LMexpress/engine/core/protocols/garix.js')), g);
    const adapter = (g['lmProtocolAdapters'] as Record<string, { onOpen(c: unknown): void }>)['garix'];
    const out: number[][] = [];
    const T = 1765600000;
    g['Date'] = { now: () => T * 1000 + 250 };
    reset(P, 'garix');
    Object.assign(P, {
        createView: (n: number) => new DataView(new ArrayBuffer(n)),
        sendBuffer: (v: DataView) => { out.push([...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)]); return true; },
        _startGarixPing() { }, garixHandshakeDone: false
    });
    const u32 = (n: number): number[] => { const b = new DataView(new ArrayBuffer(4)); b.setUint32(0, n >>> 0, true); return [...new Uint8Array(b.buffer)]; };
    adapter.onOpen(P);
    const seed = 0x12345678;
    P.handleMessage(view([172].concat(u32(seed))));
    P.handleMessage(view([220]));
    g['Date'] = Date;
    const want = [[171].concat(u32(1), u32(T)), [205].concat(u32(1 ^ T ^ 0x6f67)), [187].concat(u32(seed ^ 1)), [221]];
    const garixOk = JSON.stringify(out) === JSON.stringify(want) && P['garixHandshakeDone'] === true && P['connectionOpened'] === true;
    if (!garixOk) console.log(JSON.stringify({ out, want }));
    check('#231: Garix handshake with a fake socket: 171 hello, 205 key and 187 answer on the 172 seed, 221 on 220, as Delta\'s GarixProtocol.ts', garixOk);
}

/* ---- delt.io (protocols/deltio.js, owner order 2026-12-15): Delta's own protocol. The fixture values below were
 * made by running Delta's own source (read only, with its author's permission): ProtocolUtils.murmur2 / rotateKey
 * (DeltaServer/src/lib/ProtocolUtils.ts), algorithmHandshake (src/antibot/AntibotServerClass.obf.ts), parseUrl
 * (assembly/antibot/Session.ts), isValidFingerprint, and Delta's Writer (Shared/src/binary/writer.ts) for the
 * server's 241, its world update and player table as ProtocolDelta writes them and the client's spawn, cursor,
 * split and eject as DeltaProtocol.obf.ts writes them. No live server: a fake socket. ---- */
let deltaPass: () => Promise<void> = async () => { };
{
    const DT = {
        host: 'party.delt.io', hostSeed: 1631682320, xorKey: -602241935, fp: '111e2d3c4bff6978879611b4c3d2e100',
        clientKey: 1592594996, issued: 1765800000, sum: 1626808339,
        s241: [241, 1, 200, 180, 227, 250, 7, 128, 225, 255, 147, 13], answer: [241, 1, 166, 128, 185, 143, 12],
        world: [16, 11, 0, 0, 0, 100, 0, 0, 0, 56, 255, 255, 255, 12, 0, 128, 1, 12, 0, 0, 0, 44, 1, 0, 0, 144, 1, 0, 0, 90, 0, 128, 4, 7, 0, 0, 0, 13, 0, 0, 0, 206, 255, 255, 255, 60, 0, 0, 0, 140, 0, 1, 5, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 33, 0, 0, 0, 0, 0, 0, 12, 0, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0],
        players: [7, 7, 0, 4, 51, 170, 255, 66, 111, 98, 0, 0, 0],
        spawn: [0, 7, 0, 66, 111, 98, 0], cursor: [16, 232, 3, 0, 0, 208, 248, 255, 255, 7, 0, 0, 0], split: [17, 7, 0, 1], eject: [21, 7, 0]
    };
    const src = _lmReadSource(srcFile).replace(/\r\n/g, '\n');
    const P = client(src), g = P.g as unknown as vm.Context & Record<string, unknown>;
    const wire: number[][] = [];
    g['lmSendViewBytes'] = (_s: unknown, v: ArrayBufferView): boolean => { wire.push([...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)]); return true; };
    g['localStorage'] = { getItem: () => null, setItem() { } };
    g['TextEncoder'] = TextEncoder;
    vm.runInContext(_lmReadSource(path.join(_root, 'LMexpress/engine/core/protocols/deltio.js')), g);
    type DLink = { host: string; hostSeed: number; keyNext: number; pids: number[]; own: Set<number>; established: boolean };
    const D = g['lmDeltio'] as {
        link(u: string, fp: string): DLink; parseUrl(u: string): string; validFp(f: unknown): boolean; makeFp(r: () => number): string;
        handshakeSum(a: number, b: number, c: string, d: number): number; rotateKey(k: number): number;
        toServer(l: DLink, b: Uint8Array): Uint8Array | null; fromServer(l: DLink, b: Uint8Array, now: number): { agar: Uint8Array[]; reply: Uint8Array[] };
        noAuto(kind?: string): boolean; unitAllowed(u: unknown): boolean; inflate(b: Uint8Array): Uint8Array; MAX_PLAYERS: number;
    };
    const arr = (u: Uint8Array | null | undefined): number[] | null => u ? [...u] : null;
    const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
    /* the server's side of the client xor (ProtocolDelta.onmessage: xorBuffer with the key, then rotateKey) */
    let srvKey = DT.xorKey;
    const srvRead = (b: number[]): number[] => { const o = b.map((x, i) => x ^ ((srvKey >>> ((i % 4) * 8)) & 255)); srvKey = D.rotateKey(srvKey); return o; };
    const l0 = D.link('wss://party.delt.io', DT.fp);
    const hashOk = l0.host === DT.host && l0.hostSeed === DT.hostSeed && (l0.keyNext | 0) === DT.xorKey && D.validFp(DT.fp) &&
        D.parseUrl('wss://exp.delt.io:443/x/?q=1') === 'exp.delt.io/x' && D.handshakeSum(DT.hostSeed, DT.clientKey, DT.fp, DT.issued) === DT.sum &&
        D.validFp(D.makeFp(() => 0.73)) && !D.validFp('00112233445566778899aabbccddeeff');
    check('delt.io: host, host seed, xor key, fingerprint form and handshake sum equal Delta\'s own source', hashOk);

    /* the main connection: adapters.deltio over the real handleMessage of the world (packet-dispatcher) */
    const adapter = (g['lmProtocolAdapters'] as Record<string, { onOpen(c: unknown): void; onMessage(c: unknown, m: { data: unknown }): void }>)['deltio'];
    reset(P, 'deltio');
    const bad: string[] = [];
    Object.assign(P, {
        socket: {}, _lmDl: D.link('wss://party.delt.io', DT.fp), ws: 'wss://party.delt.io', connectionOpened: false, _lmIgnorePkt() { bad.push('ignored'); },
        _lmBadPacket(tag: string, op: number) { bad.push(tag + ':' + op); }
    });
    adapter.onOpen(P);
    const hello = wire.splice(0);
    const ab = (b: number[]): ArrayBuffer => new Uint8Array(b).buffer;
    adapter.onMessage(P, { data: ab(DT.s241) });
    const ans = wire.splice(0).map(srvRead);
    adapter.onMessage(P, { data: ab(DT.players) });
    adapter.onMessage(P, { data: ab([62, 7, 0, 0, 0]) });
    adapter.onMessage(P, { data: ab(DT.world) });
    const pid = (P['_lmDl'] as DLink).pids.slice();
    const c12 = P.indexedCells[12], c11 = P.indexedCells[11], c13 = P.indexedCells[13];
    const worldOk = !!c12 && !!c11 && !!c13 && !!c11.isFood && !!c13.isVirus && !c12.isFood && (c12 as unknown as { _lmSrvName?: string })._lmSrvName === 'Bob' && c12.isPlayerCell === true && P.playerCellIDs.indexOf(12) !== -1 &&
        c12.targetX === 300 && c12.targetY === 400 && c12.targetSize === 90 && same(pid, [7]) && !bad.length;
    if (!worldOk) console.log(JSON.stringify({ bad, pid, pc: P.playerCellIDs, c12, c11: !!c11, c13: !!c13 }));
    adapter.onMessage(P, { data: ab([53, 7, 0, 0, 0]) });
    const lbOk = P.leaderboard.length === 1 && P.leaderboard[0]!.id === 'isPlayer';
    if (!lbOk) console.log(JSON.stringify(P.leaderboard));
    /* (and Delta's 226 ping, due at once: the server drops a client without one for 10 s) */
    check('delt.io handshake: [126][u32 123456] then [255][u32 47] plain; the server\'s 241 answered with Delta\'s sum, xored with Delta\'s key',
        same(hello, [[126, 64, 226, 1, 0], [255, 47, 0, 0, 0]]) && ans.length === 2 && same(ans[0], DT.answer) && ans[1]!.length === 9 && ans[1]![0] === 226);
    check('delt.io world update (Delta\'s Writer) into Legend Mod\'s world: pellet, virus, own cell of player 7 named from the player table (opcode 32 first), leaderboard own row',
        worldOk && lbOk);

    /* the player's input as Delta's packets (player 7), each xored once with the next key */
    const cur = new DataView(new ArrayBuffer(13)); cur.setUint8(0, 16); cur.setInt32(1, 1000, true); cur.setInt32(5, -1840, true);
    const sendIt = (b: number[] | DataView): boolean => (g['lmDeltio'] as { send(s: unknown, l: unknown, v: ArrayBufferView): boolean }).send(P['socket'], P['_lmDl'], b instanceof DataView ? b : new Uint8Array(b));
    (P['_lmDl'] as { pingAt: number }).pingAt = Date.now();
    const inOk = sendIt([0, 66, 111, 98]) && sendIt(cur) && sendIt([17]) && sendIt([21]);
    const inputs = wire.splice(0).map(srvRead);
    check('delt.io input: spawn, cursor (13 bytes), split and eject as DeltaProtocol.obf.ts writes them, as the server reads them after its xor',
        inOk && same(inputs, [DT.spawn, DT.cursor, DT.split, DT.eject]));

    /* owner rule 2026-12-15: no bots, no autoplay, at most 2 players on delt.io */
    const l1 = D.link('wss://party.delt.io', DT.fp); l1.pids.push(7);
    const bots = [22, 23, 24, 254, 255, 99, 102].map((op) => arr(D.toServer(l1, new Uint8Array([op, 0, 0, 0, 0]))));
    g['autoPlay'] = true;
    const autoBlocked = [[0, 66], [17], [21]].map((b) => arr(D.toServer(l1, new Uint8Array(b))));
    const autoCur = arr(D.toServer(l1, new Uint8Array(cur.buffer)));
    g['autoPlay'] = false;
    const legendmod = g['legendmod'] as Record<string, unknown>;
    const lmType = legendmod['serverType'];
    legendmod['serverType'] = 'deltio';
    const noAutoDelt = D.noAuto('autoplay');
    legendmod['serverType'] = 'agario';
    const noAutoAgar = D.noAuto('autoplay');
    legendmod['serverType'] = lmType;
    const unitA = { player: true, socket: { readyState: 1 } }, unitB = { player: true, socket: null };
    g['spects'] = [unitA];
    const thirdRefused = !D.unitAllowed(unitB), secondOk = D.unitAllowed(unitA);
    g['spects'] = [{ player: true, socket: { readyState: 3 } }, { player: false, socket: { readyState: 1 } }];
    const closedFree = D.unitAllowed(unitB);
    /* the multibox capacity (mb-players.js lmMbCapacity): 2 on delt.io, whatever the setting */
    const mb = _lmReadSource('LMexpress/engine/core/multibox/mb-players.js').replace(/\r\n/g, '\n');
    const capAt = mb.indexOf('function lmMbCapacity()'), capEnd = mb.indexOf('\n}\n', capAt);
    const cap = (type: string, amount: number): number => (new Function('window', 'defaultmapsettings', 'lmMbSlotCount', mb.slice(capAt, capEnd + 2) + '\nreturn lmMbCapacity();') as (w: unknown, d: unknown, s: unknown) => number)({ legendmod: { serverType: type } }, { multiboxAmount: amount }, () => 15);
    /* the one writer of window.autoPlay (lib-guard.js lmSetAutoPlay) refuses on delt.io */
    const lg = _lmReadSource('LMexpress/engine/core/boot/lib-guard.js').replace(/\r\n/g, '\n');
    const apAt = lg.indexOf('function lmSetAutoPlay('), apEnd = lg.indexOf('\n}\n', apAt);
    const apWin: Record<string, unknown> = { autoPlay: false, legendmod: { serverType: 'deltio' }, lmDeltio: g['lmDeltio'] };
    (new Function('window', 'lmSettingsClearOverrides', 'toastr', 'lmT', lg.slice(apAt, apEnd + 2) + '\nlmSetAutoPlay(true);') as (...a: unknown[]) => void)(apWin, () => { }, { warning() { } }, (k: string) => k);
    check('delt.io owner rule: bot split / eject / switch and every non-player opcode send nothing; with autoplay on, spawn, cursor, split and feed send nothing; lmSetAutoPlay(true) stays off there',
        bots.every((b) => b === null) && autoBlocked.every((b) => b === null) && autoCur === null && noAutoDelt && !noAutoAgar && apWin['autoPlay'] === false);
    check('delt.io owner rule: at most ' + D.MAX_PLAYERS + ' players: a second unit is refused while one unit is connected, one unit connects; capacity 2 there, the setting elsewhere',
        D.MAX_PLAYERS === 2 && thirdRefused && secondOk && closedFree && cap('deltio', 6) === 2 && cap('agario', 6) === 6);

    /* a refused client (close 1007, Delta's "Unexpected message format ... Invalid protocol"): one [delt.io] line,
     * no retry (true), its list entry hidden only when it was refused before the server's border */
    const hid: string[] = [];
    g['_lmDeltioListHide'] = (u: string) => { hid.push(u); };
    const lNew = D.link('wss://ffa.delt.io', DT.fp), lOn = D.link('wss://solo.delt.io', DT.fp); lOn.established = true;
    const closedD = g['lmDeltio'] as { closed(l: unknown, u: string, ev: unknown): boolean };
    const rNew = closedD.closed(lNew, 'wss://ffa.delt.io', { code: 1007, reason: 'Unexpected message format (254) seq=0: Invalid protocol' });
    const rOn = closedD.closed(lOn, 'wss://solo.delt.io', { code: 1007, reason: '' });
    const rDrop = closedD.closed(lNew, 'wss://ffa.delt.io', { code: 1006, reason: '' });
    const lines = (P.g.errors as string[]).concat(P.g.warns as string[]).filter((s) => s.indexOf('[delt.io]') >= 0);
    check('delt.io refused handshake (close 1007): no retry, the entry hidden for the session only when refused before the border; a plain drop retries; each logged with [delt.io]',
        rNew === true && rOn === true && rDrop === false && same(hid, ['wss://ffa.delt.io']) && lines.length >= 3);
    /* malformed: a cut world update and a bad compressed packet are counted bad (RangeError), nothing applied */
    reset(P, 'deltio');
    bad.length = 0;
    Object.assign(P, { _lmDl: D.link('wss://party.delt.io', DT.fp) });
    adapter.onMessage(P, { data: ab(DT.world.slice(0, 40)) });
    adapter.onMessage(P, { data: ab([255, 0, 0, 0, 64, 0xf0]) });
    adapter.onMessage(P, { data: ab([255, 10, 0, 0, 0, 0x10, 1, 0, 0]) });
    const cutOk = same(bad, ['delt.io:16', 'delt.io:255', 'delt.io:255']) && Object.keys(P.indexedCells).length === 0;
    /* a whole compressed world update (a literal-only LZ4 block) is read as the plain one */
    const lit = [0xf0]; let ext = DT.world.length - 15; while (ext >= 255) { lit.push(255); ext -= 255; } lit.push(ext);
    const z = [255, DT.world.length & 255, DT.world.length >> 8, 0, 0].concat(lit, DT.world);
    const inflOk = same(arr(D.inflate(new Uint8Array(z))), DT.world);
    if (!cutOk) console.log(JSON.stringify(bad));
    check('delt.io malformed: a cut world update and broken compressed packets are counted bad and change nothing; a compressed update inflates to the plain one', cutOk && inflOk);

    /* Delta perks (owner 2026-12-15): the player's Delta sign-in (LM.delta.account, DeltaApi.ts over a fake fetch)
     * goes to delt.io sockets as Delta's sendToken (100); Delta's item messages (71-73, 76, as ProtocolDelta writes
     * them) fill P1's inventory and the player's Use is Delta's useItem (70). No live server, no live API. */
    deltaPass = async (): Promise<void> => {
        const TOKEN = 'a'.repeat(32) + '.' + 'b'.repeat(43);
        const store = new Map<string, string>();
        g['localStorage'] = { getItem: (k: string) => store.has(k) ? store.get(k) : null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } };
        if (typeof g['clearTimeout'] !== 'function') { g['setTimeout'] = setTimeout; g['clearTimeout'] = clearTimeout; }
        g['setInterval'] = setInterval; g['clearInterval'] = clearInterval;
        g['URLSearchParams'] = URLSearchParams;
        const winTarget = (g['window'] as Record<string, unknown> | undefined) || g;
        winTarget['location'] = g['location'] = { hostname: 'legendmod.ml', origin: 'https://legendmod.ml' };
        const msgListeners = new Set<(ev: { source: unknown; data: unknown }) => void>();
        winTarget['addEventListener'] = g['addEventListener'] = (t: string, fn: (ev: { source: unknown; data: unknown }) => void): void => { if (t === 'message') msgListeners.add(fn); };
        winTarget['removeEventListener'] = g['removeEventListener'] = (t: string, fn: (ev: { source: unknown; data: unknown }) => void): void => { if (t === 'message') msgListeners.delete(fn); };
        let popupMode: 'ok' | 'close' | 'blocked' = 'ok';
        const popupObj = { closed: false };
        winTarget['open'] = g['open'] = (): unknown => {
            if (popupMode === 'blocked') return null;
            popupObj.closed = false;
            setTimeout(() => {
                if (popupMode === 'close') {
                    popupObj.closed = true;
                    return;
                }
                const ev = { source: popupObj, data: JSON.stringify({ params: { authResult: { id_token: 'gid-token' } } }) };
                msgListeners.forEach((fn) => fn(ev));
            }, 0);
            return popupObj;
        };
        type Call = { url: string; init: { method: string; credentials: string; headers: Record<string, string>; body?: string } };
        const calls: Call[] = [];
        let answer: (url: string) => { status: number; token: string; body: unknown } | null = () => ({ status: 200, token: TOKEN, body: { token: 'raw', user: { id: 'u1', name: 'Bob', email: 'bob@example.com' } } });
        g['fetch'] = (url: string, init: Call['init']): Promise<unknown> => {
            calls.push({ url, init });
            const a = answer(url);
            if (!a) return Promise.reject(new TypeError('Failed to fetch'));
            return Promise.resolve({ status: a.status, headers: { get: (k: string) => k.toLowerCase() === 'set-auth-token' ? a.token || null : null }, text: () => Promise.resolve(JSON.stringify(a.body)) });
        };
        let marks = 0;
        type TLink = { key: number; keyNext: number; tokenSent: boolean; pingAt: number };
        type TRes = { ok: boolean; code: string; message: string };
        type TItem = { id: number; count: number; readyAt: number; title: string; icon: string; familyBusy: boolean };
        type TBuff = { itemId: number; expiresAt: number; enabled: boolean; canUnuse: boolean; canToggle: boolean; familyTitle: string };
        type TInv = { connected: boolean; seen: boolean; items: TItem[]; buffs: TBuff[]; lastUse: { code: number; itemId: number; action: string | null } | null };
        type TDelta = {
            on(k: string, fn: () => void): () => void; readonly supporter: boolean; readonly inventory: TInv; useCodes: readonly string[]; useItem(id: number): boolean;
            account: { signInGoogle(): Promise<TRes>; signOut(): void; readonly signedIn: boolean; readonly name: string };
        };
        type TDx = {
            link(u: string, fp: string): TLink; rotateKey(k: number): number; open(s: unknown, l: TLink): boolean; sendToken(s: unknown, l: TLink): boolean;
            tokenPacket(t: string): Uint8Array | null; receive(s: unknown, l: TLink, d: ArrayBuffer): Uint8Array[];
        };
        const LMg = g['LM'] as { delta: TDelta; boot?: { premiumMark?: () => void } };
        LMg.boot = Object.assign(LMg.boot || {}, { premiumMark: () => { marks++; } });
        const DL = LMg.delta, DX = g['lmDeltio'] as TDx;
        const events: string[] = [];
        DL.on('items', () => events.push('items')); DL.on('account', () => events.push('account')); DL.on('supporter', () => events.push('supporter'));
        /* P1 on an open delt.io socket, hello done (the key armed) */
        const sock = { readyState: 1, send() { } };
        const lk = DX.link('wss://party.delt.io', DT.fp);
        lk.key = DT.xorKey;
        lk.pingAt = Date.now() + 3600000;   /* no ping in between: each packet below is the next key's */
        let k1 = DT.xorKey;
        const dec = (b: number[]): number[] => { const o = b.map((x, i) => x ^ ((k1 >>> ((i % 4) * 8)) & 255)); k1 = DX.rotateKey(k1); return o; };
        const lmBefore = g['legendmod'];
        g['legendmod'] = { serverType: 'deltio', _lmDl: lk, socket: sock };
        g['spects'] = [];
        wire.length = 0;
        const z = (s: string): number[] => [...Buffer.from(s, 'utf8'), 0];
        const u32 = (v: number): number[] => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
        const tokBytes = [100, ...z(TOKEN)];

        /* the sign-in: Delta's Google OAuth + better-auth call, the token kept as a secret and sent to the open delt.io socket */
        const res = await DL.account.signInGoogle();
        const c0 = calls[0];
        const body0 = c0 && c0.init.body ? JSON.parse(c0.init.body) as Record<string, unknown> : {};
        const sent = wire.splice(0).map(dec);
        const kept = store.get('lmDeltaAuth') || '';
        check('Delta sign-in: POST https://api.delt.io/api/auth/sign-in/social with Google idToken and JSON as Delta\'s client; the set-auth-token kept (lmDeltaAuth); sent once to the open delt.io socket as [100][token\\0]',
            res.ok && calls.length === 1 && !!c0 && c0.url === 'https://api.delt.io/api/auth/sign-in/social' && c0.init.method === 'POST' && c0.init.credentials === 'include' &&
            c0.init.headers['Content-Type'] === 'application/json' && body0['provider'] === 'google' &&
            !!body0['idToken'] && (body0['idToken'] as Record<string, unknown>)['token'] === 'gid-token' &&
            JSON.parse(kept).t === TOKEN && DL.account.signedIn && DL.account.name === 'Bob' &&
            same(sent, [tokBytes]) && lk.tokenSent === true && events.indexOf('account') >= 0);
        /* a new delt.io socket: hello, then the token (Delta's onOpen); once per link; tokens the server refuses are not sent */
        const ln = DX.link('wss://party.delt.io', DT.fp);
        const openOk = DX.open(sock, ln);
        const again = DX.sendToken(sock, ln);
        const hello2 = wire.splice(0);
        const k2 = ln.keyNext;
        const third = hello2[2] ? hello2[2].map((x, i) => x ^ ((k2 >>> ((i % 4) * 8)) & 255)) : null;
        check('Delta sign-in on connect: [126] and [255] plain, then [100][token\\0] xored with Delta\'s key, once per connection; a token outside 33..100 bytes is not sent',
            openOk && !again && hello2.length === 3 && same(third, tokBytes) && DX.tokenPacket('short') === null && DX.tokenPacket('x'.repeat(99)) === null && (DX.tokenPacket(TOKEN) || []).length === TOKEN.length + 2);

        /* Delta's items as ProtocolDelta writes them: catalog (76), inventory (72), buff slots (73), use result (71) */
        const catalog = [76, ...u32(1), ...z('boost'), ...z('Mass Boost'), ...z('fa-weight'), ...u32(0),
            ...u32(5), ...u32(1), 5, ...u32(1), ...u32(60), ...u32(300), ...z('mb1'), ...z('Mass Boost x1'), ...z('fa-bolt'),
            ...u32(9), ...u32(0), 8, ...u32(1), ...u32(0), ...u32(0), ...z('fm'), ...z('Full Map'), ...z('fa-map'), ...u32(0)];
        const inv = [72, ...u32(0), ...u32(5), ...u32(3), ...u32(0), ...u32(9), ...u32(1), ...u32(30), ...u32(0), ...u32(0)];
        const del9 = [72, ...u32(0), ...u32(0), ...u32(9), ...u32(0)];
        const buffs = [73, ...u32(0), ...u32(1), ...u32(5), ...u32(120), 1 | 4, ...u32(0)];
        const t0 = Date.now();
        [catalog, inv, [72, 0, 0], [71, 1, 0], buffs].forEach((m) => DX.receive(sock, lk, ab(m)));
        const v1 = DL.inventory;
        const i5 = v1.items.filter((x) => x.id === 5)[0], i9 = v1.items.filter((x) => x.id === 9)[0], b1 = v1.buffs[0];
        check('Delta items: catalog, inventory with counts and cooldowns, buff slots read as DeltaProtocol.obf.ts reads them; short item messages change nothing and are not counted bad',
            v1.connected && v1.seen && v1.items.length === 2 && !!i5 && i5.count === 3 && i5.title === 'Mass Boost x1' && i5.icon === 'fa-bolt' && i5.familyBusy === true &&
            !!i9 && i9.title === 'Full Map' && i9.readyAt >= t0 + 30000 && i9.familyBusy === false &&
            v1.buffs.length === 1 && !!b1 && b1.itemId === 5 && b1.familyTitle === 'Mass Boost' && b1.enabled && b1.canUnuse && !b1.canToggle && b1.expiresAt >= t0 + 120000 &&
            events.filter((e) => e === 'items').length === 3);
        /* the player's Use: Delta's useItem [70][u32 request][u32 item]; the result (71) updates count and cooldown */
        wire.length = 0;
        const usedOk = DL.useItem(9), badId = DL.useItem(1.5) || DL.useItem(-1);
        const useBytes = wire.splice(0).map(dec);
        DX.receive(sock, lk, ab([71, ...u32(1), 0, ...u32(9), ...u32(1), ...u32(0), ...u32(600)]));
        DX.receive(sock, lk, ab(del9));
        const v2 = DL.inventory;
        check('Delta item use: [70][u32 1][u32 9] xored, as Delta\'s useItem; the result names the use; a deleted item leaves the list; no request for a non-integer id',
            usedOk && !badId && same(useBytes, [[70, ...u32(1), ...u32(9)]]) && !!v2.lastUse && v2.lastUse.code === 0 && v2.lastUse.action === 'use' && v2.lastUse.itemId === 9 &&
            v2.items.length === 1 && DL.useCodes[0] === 'Ok' && DL.useCodes[8] === 'Syncing');
        /* supporter: signed in and seen owning an item; cosmetic badge refreshed; gone with the sign-out */
        const supOn = DL.supporter, marksOn = marks;
        answer = () => ({ status: 200, token: '', body: { success: true } });
        DL.account.signOut();
        await new Promise((r) => setTimeout(r, 0));
        const out = calls[calls.length - 1];
        check('Delta supporter: on while signed in with an owned item (the Premium line refreshed), off after the sign-out; the sign-out is Delta\'s POST /sign-out with the bearer token and forgets it',
            supOn && marksOn >= 1 && !DL.supporter && marks > marksOn && !DL.account.signedIn && !store.has('lmDeltaAuth') &&
            !!out && out.url === 'https://api.delt.io/api/auth/sign-out' && out.init.headers['Authorization'] === 'Bearer ' + TOKEN);
        /* no answer (offline or refused by the browser) and a refusal: not signed in, nothing kept; every request to api.delt.io only */
        answer = () => null;
        const rNet = await DL.account.signInGoogle();
        answer = () => ({ status: 401, token: '', body: { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' } });
        const rBad = await DL.account.signInGoogle();
        popupMode = 'blocked';
        const rPopup = await DL.account.signInGoogle();
        popupMode = 'ok';
        check('Delta sign-in failures: no answer is "network", a refusal carries the server\'s message, blocked popup returns "popup"; nothing kept; every call went to api.delt.io only',
            rNet.code === 'network' && rBad.code === 'refused' && rBad.message === 'Invalid email or password' && rPopup.code === 'popup' && !DL.account.signedIn && !store.has('lmDeltaAuth') &&
            calls.every((c) => c.url.indexOf('https://api.delt.io/api/auth/') === 0));
        g['legendmod'] = lmBefore;
    };
}

/* ---- opcode 64 (packet-dispatcher.js _lmOp64) with an invalid border: an Expanding Land border whose
 * coordinates are NaN (or reversed) is refused by _lmOnServerBorder, and its game type (1: Teams) went into
 * effect all the same (Teams on, the game mode written) from a packet that was otherwise dropped and not
 * even counted as rejected. Now the whole packet is dropped and counted; a valid one still sets Teams. ---- */
{
    const src = _lmReadSource(srcFile).replace(/\r\n/g, '\n');
    const code = sourceAst.symbols(src, 'ogario.v4.js');
    const P = client(src), g = P.g as unknown as vm.Context & Record<string, unknown>;
    const modes: string[] = [];
    g['lmSetGameMode'] = (m: string) => { modes.push(m); };
    vm.runInContext(code.symbol('_lmElTeamsActive') + '\nthis._lmElTeamsActive = _lmElTeamsActive;', g);
    /* the real border check and store (map-bounds.js), over the client's stubs (setMapOffset) */
    vm.runInContext('with (__env) { Object.defineProperties(__h, Object.getOwnPropertyDescriptors({' + code.members('_lmBorderValid', '_lmServerBorderNow') +'})); }', g);
    const border = (minX: number, minY: number, maxX: number, maxY: number, gameType: number): number[] => {
        const b = new DataView(new ArrayBuffer(37));
        b.setUint8(0, 64);
        [minX, minY, maxX, maxY].forEach((v, i) => b.setFloat64(1 + 8 * i, v, true));
        b.setUint32(33, gameType, true);
        return [...new Uint8Array(b.buffer)];
    };
    const sock = {};
    const run64 = (pkt: number[]): { teams: boolean; modes: string; bad: number } => {
        reset(P, 'expandingland');
        Object.assign(P, { socket: sock, _lmElTeamsSocket: null, _lmBadPktN: 0 });
        modes.length = 0;
        P.handleMessage(view(pkt));
        return { teams: P['_lmElTeamsSocket'] === sock, modes: modes.join(), bad: P['_lmBadPktN'] as number };
    };
    const nan = run64(border(NaN, -7071, 7071, 7071, 1)), rev = run64(border(7071, -7071, -7071, 7071, 1)), ok = run64(border(-7071, -7071, 7071, 7071, 1));
    const op64Ok = !nan.teams && nan.modes === '' && nan.bad === 1 && !rev.teams && rev.modes === '' && rev.bad === 1 &&
        ok.teams && ok.modes === ':teams' && ok.bad === 0;
    if (!op64Ok) console.log(JSON.stringify({ nan, rev, ok }));
    check('opcode 64: an Expanding Land border with NaN or reversed coordinates is dropped whole and counted (its game type does not switch Teams on); a valid one sets Teams', op64Ok);
    /* a finite span whose centre overflows (-1e308 .. -9.7e307: min + max is -Infinity) passed _lmBorderValid,
     * was stored and set the frame at an infinite offset; it is dropped whole and counted, also when it comes
     * compressed (opcode 255, inner 64), and nothing of it is stored (the last valid border stays) */
    const ctr = run64(border(-1e308, -1e308, -9.7e307, -9.7e307, 1)), ctrStored = P['_lmServerBorder'];
    reset(P, 'private');
    Object.assign(P, { _lmServerBorder: undefined, viewMinX: 5 });
    P.handleMessage(view(compressed(border(-1e308, -1e308, -9.7e307, -9.7e307, 1).slice(0, 33))));
    const ctr255 = { stored: P['_lmServerBorder'], viewMinX: P['viewMinX'] };
    P.handleMessage(view(compressed(border(-7071, -7071, 7071, 7071, 1).slice(0, 33))));
    const ok255 = (P['_lmServerBorder'] as { minX?: number } | undefined || {}).minX;
    const ctrOk = !ctr.teams && ctr.modes === '' && ctr.bad === 1 && (ctrStored as { minX?: number } | undefined || {}).minX === -7071 && ctr255.stored === undefined && ctr255.viewMinX === 5 && ok255 === -7071;
    if (!ctrOk) console.log(JSON.stringify({ ctr, ctrStored: String(ctrStored && JSON.stringify(ctrStored)), ctr255: String(JSON.stringify(ctr255)), ok255 }));
    check('opcode 64 / 255: a border whose centre overflows (finite span, min + max -Infinity) is dropped whole and counted, nothing stored; a compressed valid one is taken', ctrOk);

    /* opcode 102 of a recording played back: the raw login parse (_lmOp102Raw: identity, level, skin) is not run
     * on the replay connection (it wrote the recorded account over the live one); the decoder and the node
     * still get it (onMobileData reads its gameplay types). The replay test of the connection stands in for
     * replay-runtime.js lmIsReplayConn (its host check). */
    g['lmIsReplayConn'] = (c: { ws?: string }) => /^wss?:\/\/imsolo\.pro\.replay\b/.test(String(c && c.ws));
    const seen: string[] = [];
    Object.assign(P, { onMobileData() { seen.push('decode'); }, _lmOp102Raw() { seen.push('raw'); }, _lmOp102Node() { seen.push('node'); } });
    reset(P, 'agario');
    P['ws'] = 'wss://imsolo.pro.replay/rec';
    P.handleMessage(view([102, 8, 1, 18, 3, 1, 2, 3]));
    const replay102 = seen.join();
    seen.length = 0;
    P['ws'] = 'wss://live-arena-x.agar.io:443';
    P.handleMessage(view([102, 8, 1, 18, 3, 1, 2, 3]));
    const live102 = seen.join();
    if (replay102 !== 'decode,node' || live102 !== 'decode,raw,node') console.log(JSON.stringify({ replay102, live102 }));
    check('opcode 102 in a replay: the raw login parse is not run on the replay connection (decoder and node still are); a live one runs all three', replay102 === 'decode,node' && live102 === 'decode,raw,node');

    /* opcode 241 without a server version after the protocol key: the real generateClientKey (ws-codec.js)
     * returns null without a throw, so the connection kept no client key and sat silent (sendMessage sends
     * nothing without one); it is closed now as a failed key, as a throwing one is. With a version the key is
     * made (lmGenerateClientKey stands in) and the socket stays. */
    vm.runInContext('with (__env) { Object.defineProperties(__h, Object.getOwnPropertyDescriptors({' + code.members('generateClientKey', 'shiftKey') + '})); }', g);
    g['lmGenerateClientKey'] = () => 4321;
    let closed241 = 0;
    const key241 = (pkt: number[]): unknown => {
        reset(P, 'agario');
        Object.assign(P, { ws: 'wss://live-arena-x.agar.io:443', socket: { close() { closed241++; } }, clientKey: 99, protocolKey: 0 });
        P.handleMessage(view(pkt));
        return P['clientKey'];
    };
    const bareKey = key241([241, 7, 0, 0, 0]), bareClosed = closed241;
    const fullKey = key241([241, 7, 0, 0, 0, 49, 46, 48]);
    const key241Ok = bareKey === null && bareClosed === 1 && fullKey === 4321 && closed241 === 1;
    if (!key241Ok) console.log(JSON.stringify({ bareKey, bareClosed, fullKey, closed241 }));
    check('opcode 241 without a server version: no client key is a failed key and the socket is closed (not left silent); with one the key is made', key241Ok);
}

/* ---- #136 LAT-06: the LZ4 WASM decoder (ws-codec.js _lmLz4WasmInit, the real module, now started when a
 * connection opens) decodes as the JS fallback: the compressed golden worlds are the same, the malformed
 * packets of section 4 are dropped the same; Node's WebAssembly, a few ms ---- */
async function lz4WasmSame(): Promise<void> {
    const g = L.g as MalformedGlobal & { _lz4wasm?: unknown; _lz4wasmLoading?: boolean };
    const init = (L as { _lmLz4WasmInit?: () => void })._lmLz4WasmInit;
    if (!g._lz4wasm && !g._lz4wasmLoading && typeof init === 'function') init.call(L);
    /* wait on the decoder itself against a deadline: a fixed count of 5 ms sleeps was a 2 s guess that a busy machine can exceed
     * while the WASM compiles (it takes a few ms alone); 30 s still ends a decoder that never loads */
    for (const end = Date.now() + 30000; Date.now() < end && !g._lz4wasm;) await new Promise((r) => setTimeout(r, 5));
    if (!g._lz4wasm) { check('LAT-06: the LZ4 WASM decoder is ready in Node', false); return; }
    for (const [kind, pkts] of SETS) {
        check('WASM ' + kind + ': the LZ4 compressed packets build the same world as the plain ones',
            run(kind, pkts.map(compressed)).join('\n') === run(kind, pkts).join('\n'));
    }
    compressedLimits('WASM ');
}
/* ---- #141 item 15: the Raga.pw requests end after 8 s at the latest (LMexpress/protocols/Raga.md), also a
 * server that sends the headers and then stalls the body: the deadline is still armed while the body is
 * read, so the config request settles (null, asked again later) and findServer rejects when it fires ---- */
async function ragaFetchDeadline(): Promise<void> {
    const src = _lmReadSource(srcFile).replace(/\r\n/g, '\n');
    const from = src.indexOf('/* Raga.pw (LMexpress/protocols/Raga.md): the skins of its config'), to = src.indexOf('/* restoreLast: only from the region picker');
    if (from < 0 || to < from) { check('#141 item 15: the Raga.pw block of runtime-globals.js is found (deadline)', false); return; }
    type Sig = { addEventListener(type: string, f: () => void): void };
    const timers: ((() => void) | null)[] = [];
    const stalled = (init: { signal?: Sig }): Promise<never> => new Promise<never>((_res, rej) => {
        if (init.signal) init.signal.addEventListener('abort', () => rej(new Error('aborted')));
    });
    const g = vm.createContext({
        AbortController: globalThis.AbortController, Promise, Date, encodeURIComponent,
        setTimeout: (f: () => void) => timers.push(f),
        clearTimeout: (id: number) => { timers[id - 1] = null; },
        fetch: (_u: string, init: { signal?: Sig }) => Promise.resolve({ ok: true, json: () => stalled(init), text: () => stalled(init) }),
        _lmAddrHostIs: () => true
    }) as vm.Context & Record<string, unknown>;
    vm.runInContext(src.slice(from, to), g);
    let cfgDone: unknown = 'pending';
    (g['lmRagaConfig'] as () => Promise<unknown>)().then((v) => { cfgDone = v; });
    const tick = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
    await tick(); await tick();
    const armed = timers.filter(Boolean).length;
    timers.forEach((f) => { if (f) f(); });
    for (let i = 0; i < 5; i++) await tick();
    const ok = armed === 1 && cfgDone === null && g['_lmRagaCfgReq'] === null;
    if (!ok) console.log(JSON.stringify({ armed, cfgDone, req: g['_lmRagaCfgReq'] === null }));
    check('#141 item 15: a Raga.pw config body that stalls after the headers ends at the 8 s deadline (the config is asked again later)', ok);
    /* the ImSolo load balancer of the Private list goes through the same deadline: one that never answered
     * left the pick without a connection and its fallback server unused */
    const imsoloAt = src.indexOf('function connectImsolo(');
    const imsolo = imsoloAt < 0 ? '' : src.slice(imsoloAt, src.indexOf('})(parseInt(', imsoloAt));
    check('Private list: the ImSolo load balancer request has the same 8 s deadline (its fallback server then)',
        imsolo.length > 0 && /_lmFetchWithin\(cfg\.url,/.test(imsolo) && !/\bfetch\(cfg\.url/.test(imsolo));
}
testHelpers.finishPromise(
    lz4WasmSame().catch((e: unknown) => check('LAT-06: the WASM pass ran (' + String(e) + ')', false))
        .then(() => ragaFetchDeadline()).catch((e: unknown) => check('#141 item 15: the Raga.pw deadline pass ran (' + String(e) + ')', false))
        .then(() => gifFetchDeadline()).catch((e: unknown) => check('gif-skins: the download deadline pass ran (' + String(e) + ')', false))
        .then(() => themeGalleryDeadline()).catch((e: unknown) => check('theme workshop: the gallery deadline pass ran (' + String(e) + ')', false))
        .then(() => botsCoreDeadline()).catch((e: unknown) => check('bots: the bot core deadline pass ran (' + String(e) + ')', false))
        .then(() => fmInflateProbe()).catch((e: unknown) => check('bhmb 4: the unit inflate pass ran (' + String(e) + ')', false))
        .then(() => deltaPass()).catch((e: unknown) => check('Delta perks: the account and items pass ran (' + String(e) + ')', false)),
    () => {
        console.log(fail ? fail + ' FAILED' : 'all passed');
        process.exit(fail ? 1 : 0);
    },
    'malformed pending'
);
