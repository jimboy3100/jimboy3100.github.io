/* A Senpa world for node tests: the real Senpa handlers of the core (onMessage, handleMessage of
 * ws-client.js, cut from the rebuilt ogario.v4.js source) in a vm context with small fakes of the page
 * (cells, menus, bots, the Senpa WASM module), and the packet builders of the documented layouts
 * (Delta ProtocolSenpa; u24 colours big-endian). Used by privatepackets.js and mergetimer.js.
 *   const { makeWorld, W, world } = require('./lib/senpa-world');
 *   const w = makeWorld(src);   w.app.onMessage({ data: new Uint8Array(world(spec).bytes).buffer }) */
'use strict';
import vm = require('vm');
import diffMod = require('./differential');
import sourcePaths = require('./source-paths');

interface CompiledHandlers {
    ghost: vm.Script | null;
    app: vm.Script;
    /* the protocol adapters (#80 A6, engine/core/protocols/) LM.onMessage hands Sigmally and Senpa to; null: a source from before them */
    adapters: vm.Script | null;
    /* lib-guard.js's writers (source-paths.js stateTableOf); null: a source from before them */
    stateTable: vm.Script | null;
}
interface SenpaApp {
    serverType: string;
    indexedCells: Record<number, unknown>;
    cells: unknown[];
    food: unknown[];
    viruses: unknown[];
    playerCells: unknown[];
    playerCellIDs: number[];
    _playerCellIDSet: Set<number>;
    _senpaClients: Record<string, unknown>;
    _senpaPlayers: Record<string, unknown>;
    _senpaMyClientID: number;
    _senpaAuthSent: boolean;
    play: boolean;
    playerNick: string;
    pps: number;
    mega?: number;
    leaderboard: unknown[];
    fbOnline: unknown[];
    cellsOut: number;
    sent: number[][];
    socket: { send(b: ArrayBuffer | ArrayLike<number>): void };
    megaFFAscore(): void;
    countPps(): void;
    translateX(x: number): number;
    translateY(y: number): number;
    rgb2Hex(r: number, g: number, b: number): string;
    handleLeaderboard(): void;
    flushCellsData(): void;
    addSpect(): void;
    mapOffsetFixed: boolean;
    _connectSeq: number;
    onMessage(msg: { data: ArrayBuffer }): void;
    handleMessage(view: DataView): void;
    [key: string]: unknown;
}
interface SenpaWorldContext extends vm.Context {
    warns: string[];
    clock: number;
    toasts: number;
    menus: number;
    spawns: number;
    deaths: number;
    allocs: [unknown, unknown[]][];
    counts: Record<string, number>;
    window: SenpaWorldContext;
    app: SenpaApp;
    legendmod: { vector: number[][]; vnr: number };
    ctx: SenpaWorldContext;
}
interface SenpaAddCell {
    id: number;
    x: number;
    y: number;
    size: number;
    type: number;
    pid?: number;
    color?: number;
    ac?: readonly number[];
}
interface SenpaWorldSpec {
    eat: readonly [number, number][];
    add: readonly SenpaAddCell[];
    move: readonly [number, number, number, number][];
    rem: readonly number[];
    remZero?: boolean;
    extra?: readonly number[];
}
interface WorldMark {
    end: number;
    kind: string;
    id?: number;
    type?: number;
}

function method(src: string, head: string, next: string): string {
    const a = src.indexOf('\n        ' + head), b = src.indexOf('\n        ' + next, a + 1);
    if (a < 0 || b < 0) throw new Error('not found: ' + head);
    return src.slice(a, b).replace(/,\s*$/, '');
}

/* ---------- a world for the handlers ---------- */
/* The handlers cut from a source and compiled, once per source text (privatepackets.js builds a world
 * for every cut of every packet): each world still gets its own new context and runs them there. */
const compiled = new Map<string, CompiledHandlers>();
function handlers(src: string): CompiledHandlers {
    let c = compiled.get(src);
    if (!c) {
        c = cutHandlers(src);
        compiled.set(src, c);
    }
    return c;
}
function cutHandlers(src: string): CompiledHandlers {
    /* onError's unused parameter is _t since POSTR-NOUNUSED (t before) */
    const onErrorHead = src.indexOf('\n        onError(_t) {') >= 0 ? 'onError(_t) {' : 'onError(t) {';
    let body = method(src, 'onMessage(message) {', onErrorHead) + ',\n' + method(src, 'handleMessage(data) {', 'countPps() {');
    /* the spawn's spectate reset, called by the handlers (older sources have none) */
    if (src.indexOf('\n        _lmSpawnEndsSpectate() {') >= 0) body += ',\n' + method(src, '_lmSpawnEndsSpectate() {', 'sendFreeSpectate() {');
    /* the one map border path (map-bounds.js), which the Senpa and Sigmally borders take */
    /* its unused last parameter is _src since POSTR-NOUNUSED (src before) */
    const borderHead = ['_lmOnServerBorder(minX, minY, maxX, maxY, _src) {', '_lmOnServerBorder(minX, minY, maxX, maxY, src) {']
        .find((h) => src.indexOf('\n        ' + h) >= 0);
    if (borderHead) {
        body += ',\n' + ['_lmBorderValid(minX, minY, maxX, maxY) {', borderHead, 'setMapOffset(left, top, right, bottom) {']
            .map((h) => diffMod.block(src, '\n        ' + h)).join(',\n');
    }
    /* ClearOwned (packet-dispatcher.js), which Sigmally's opcode 20 takes */
    if (src.indexOf('\n        _lmClearOwned() {') >= 0) body += ',\n' + diffMod.block(src, '\n        _lmClearOwned() {');
    /* the ghost list's board rows (lmGhostRowLevel), called by the leaderboard and ghost-list handlers */
    const a = src.indexOf('/* Which leaderboard row is an opcode-69 ghost'), b = a < 0 ? -1 : src.indexOf('\n}', src.indexOf('function lmGhostRowsList(', a));
    const adapters = src.indexOf('window.lmProtocolAdapterFor = function') >= 0 ? new vm.Script(sourcePaths.readProtocolAdapters()) : null;
    /* lib-guard.js's writers of that revision (lmSetFreeSpectate: a spawn ends free spectate through it) */
    const st = sourcePaths.stateTableOf(src);
    return { ghost: a >= 0 && b > a ? new vm.Script(src.slice(a, b + 2)) : null, app: new vm.Script('({' + body + '})'), adapters, stateTable: st ? new vm.Script(st) : null };
}
/* the page around the handlers (compiled once, run in each world's context) */
const PAGE = new vm.Script(`
        function indexedPush(arr, c, k) { c[k] = arr.length; arr.push(c); }
        function lmIdxOf(arr, c, k) { return arr.indexOf(c); }
        function lmTimeAlive() { return 0; } /* the time alive (timealive.js tests it) */
        function lmMbSteersLiving() { return false; } /* no multibox unit here (mbdeath.js tests it) */
        function lmIdxRemove(arr, c) { var i = arr.indexOf(c); if (i >= 0) arr.splice(i, 1); }
        function lmIdxClear(arr) { if (arr) arr.length = 0; return arr || []; }
        function ogarbasicassembly(id, x, y, size, color, isFood, isVirus, a, b, c) {
            this.id = id; this.x = x; this.y = y; this.size = size; this.color = color;
            this.isFood = !!isFood; this.isVirus = !!isVirus; this.isPlayerCell = false; this.targetNick = '';
        }
        ogarbasicassembly.prototype.removeCell = function () {
            var app = window.app;
            this.removed = true;
            if (this.isPlayerCell) { lmIdxRemove(app.playerCells, this); app.removePlayerCell = true; }
            lmIdxRemove(app.cells, this); lmIdxRemove(app.food, this); lmIdxRemove(app.viruses, this);
            delete app.indexedCells[this.id];
        };
        var LM = { fbOnline: [] };
    `);

function makeWorld(src: string): { app: SenpaApp; ctx: SenpaWorldContext } {
    const h = handlers(src);
    const warns: string[] = [];
    const ctx = {
        console: { log() { }, warn: (...a: unknown[]) => warns.push(a.join(' ')), error: (...a: unknown[]) => warns.push('ERROR ' + a.join(' ')) },
        warns, Math, JSON, Uint8Array, DataView, ArrayBuffer, TextDecoder, RangeError, TypeError, Error, String, Number, Object, Array, Map, Set,
        Date: { now: () => ctx.clock }, clock: 1000, queueMicrotask() { },
        lmRecRoom: () => false /* no replay recording in this test */, defaultmapsettings: { shortMass: false, virMassShots: false, virusesRange: false },
        $: () => ({ val: () => '' }), lmT: (k: string) => k, toastr: { warning() { ctx.toasts++; } }, toasts: 0,
        application: { hideMenu() { }, showMenu() { ctx.menus++; }, onPlayerSpawn() { ctx.spawns++; }, onPlayerDeath() { ctx.deaths++; }, customSkinsMap: {}, loadSkin() { } },
        menus: 0, spawns: 0, deaths: 0, allocs: [] as [unknown, unknown[]][], counts: {} as Record<string, number>,
        lmCounters: { inc(n: string) { ctx.counts[n] = (ctx.counts[n] || 0) + 1; } },
        userBots: { isAlive: false, startedBots: false }, connectionBots: { send() { } },
        _SenpaModule: { _alloc(k: unknown, a: ArrayLike<unknown>) { ctx.allocs.push([k, Array.from(a)]); } },
        ogario: {}, drawRender: { drawPieChart() { } }, _lmElTeamsActive: () => false
    } as unknown as SenpaWorldContext;
    ctx.window = ctx;
    vm.createContext(ctx);
    PAGE.runInContext(ctx);
    if (h.stateTable) h.stateTable.runInContext(ctx);
    if (h.adapters) h.adapters.runInContext(ctx);
    if (h.ghost) h.ghost.runInContext(ctx);
    const app = h.app.runInContext(ctx) as SenpaApp;
    Object.assign(app, {
        serverType: 'senpa', indexedCells: {}, cells: [], food: [], viruses: [], playerCells: [], playerCellIDs: [], _playerCellIDSet: new Set<number>(),
        _senpaClients: {}, _senpaPlayers: {}, _senpaMyClientID: -1, _senpaAuthSent: false, play: false, playerNick: 'me', pps: 0,
        leaderboard: [], fbOnline: [], cellsOut: 0, sent: [],
        socket: { send: (b: ArrayBuffer | ArrayLike<number>) => app.sent.push(Array.from(new Uint8Array(b instanceof ArrayBuffer ? b : Array.from(b)))) },
        megaFFAscore(this: SenpaApp) { this.mega = (this.mega || 0) + 1; }, countPps() { this.pps++; },
        translateX: (x: number) => 1000 - x, translateY: (y: number) => 1000 - y,
        rgb2Hex: (r: number, g: number, b: number) => '#' + [r, g, b].map(v => ('0' + v.toString(16)).slice(-2)).join(''),
        handleLeaderboard() { }, flushCellsData() { }, addSpect() { }, mapOffsetFixed: false, _connectSeq: 1
    });
    ctx.app = app;
    ctx.legendmod = { vector: [[0, 0], [1, 0]], vnr: 0 };
    ctx.ctx = ctx;
    return { app, ctx };
}

/* ---------- Senpa packets (Delta ProtocolSenpa; u24 colours big-endian) ---------- */
class W {
    b: number[];
    constructor() { this.b = []; }
    u8(v: number): this { this.b.push(v & 255); return this; }
    u16(v: number): this { return this.u8(v).u8(v >> 8); }
    u24(v: number): this { return this.u8(v >> 16).u8(v >> 8).u8(v); }
    u32(v: number): this { return this.u16(v & 0xffff).u16(v >>> 16); }
    i32(v: number): this { return this.u32(v >>> 0); }
    s16(s: string): this { this.u8(s.length); for (const ch of s) this.u16(ch.charCodeAt(0)); return this; }
    s8(s: string): this { this.u8(s.length); for (const ch of s) this.u8(ch.charCodeAt(0)); return this; }
    z(s: string): this { for (const ch of s) this.u8(ch.charCodeAt(0)); return this.u8(0); }
    get bytes(): number[] { return this.b.slice(); }
}

/* records with their byte ranges, so the expected outcome of every cut is known */
function world(spec: SenpaWorldSpec): { bytes: number[]; marks: WorldMark[] } {
    const w = new W().u8(20), marks: WorldMark[] = [];
    w.u16(spec.eat.length); spec.eat.forEach(e => w.u32(e[0]).u32(e[1]));
    marks.push({ end: w.b.length + 2, kind: 'eatsec' });
    w.u16(spec.add.length);
    spec.add.forEach(c => {
        w.u32(c.id).i32(c.x).i32(c.y).u16(c.size).u8(c.type);
        if (c.type === 0) w.u16(c.pid || 0).u24(c.color || 0);
        else if (c.type === 2) w.u24(c.color || 0);
        else if (c.type === 5 && c.ac) { w.u16(c.ac.length); c.ac.forEach(v => w.u8(v)); }
        marks.push({ end: w.b.length, kind: 'add', id: c.id, type: c.type });
    });
    w.u16(spec.move.length); spec.move.forEach(m => w.u32(m[0]).i32(m[1]).i32(m[2]).u16(m[3]));
    marks.push({ end: w.b.length, kind: 'movesec' });
    w.u16(spec.rem.length + (spec.remZero ? 1 : 0)); spec.rem.forEach(id => w.u32(id));
    if (spec.remZero) w.u32(0);
    marks.push({ end: w.b.length, kind: 'remsec' });
    (spec.extra || []).forEach(v => w.u8(v));
    return { bytes: w.bytes, marks };
}

const api = { method, makeWorld, W, world };
export = api;
