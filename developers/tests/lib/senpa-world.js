/* A Senpa world for node tests: the real Senpa handlers of the core (onMessage, handleMessage of
 * ws-client.js, cut from the rebuilt ogario.v4.js source) in a vm context with small fakes of the page
 * (cells, menus, bots, the Senpa WASM module), and the packet builders of the documented layouts
 * (Delta ProtocolSenpa; u24 colours big-endian). Used by privatepackets.js and mergetimer.js.
 *   const { makeWorld, W, world } = require('./lib/senpa-world');
 *   const w = makeWorld(src);   w.app.onMessage({ data: new Uint8Array(world(spec).bytes).buffer }) */
const vm = require('vm');

function method(src, head, next) {
    const a = src.indexOf('\n        ' + head), b = src.indexOf('\n        ' + next, a + 1);
    if (a < 0 || b < 0) throw new Error('not found: ' + head);
    return src.slice(a, b).replace(/,\s*$/, '');
}

/* ---------- a world for the handlers ---------- */
/* The handlers cut from a source and compiled, once per source text (privatepackets.js builds a world
 * for every cut of every packet): each world still gets its own new context and runs them there. */
const compiled = new Map();
function handlers(src) {
    let c = compiled.get(src);
    if (!c) {
        c = cutHandlers(src);
        compiled.set(src, c);
    }
    return c;
}
function cutHandlers(src) {
    let body = method(src, 'onMessage(message) {', 'onError(t) {') + ',\n' + method(src, 'handleMessage(data) {', 'countPps() {');
    /* the spawn's spectate reset, called by the handlers (older sources have none) */
    if (src.indexOf('\n        _lmSpawnEndsSpectate() {') >= 0) body += ',\n' + method(src, '_lmSpawnEndsSpectate() {', 'sendFreeSpectate() {');
    /* the one map border path (economy-handlers.js), which the Senpa and Sigmally borders take */
    if (src.indexOf('\n        _lmOnServerBorder(minX, minY, maxX, maxY, src) {') >= 0) {
        const { block } = require('./differential');
        body += ',\n' + ['_lmBorderValid(minX, minY, maxX, maxY) {', '_lmOnServerBorder(minX, minY, maxX, maxY, src) {', 'setMapOffset(left, top, right, bottom) {']
            .map((h) => block(src, '\n        ' + h)).join(',\n');
    }
    /* ClearOwned (packet-dispatcher.js), which Sigmally's opcode 20 takes */
    if (src.indexOf('\n        _lmClearOwned() {') >= 0) body += ',\n' + require('./differential').block(src, '\n        _lmClearOwned() {');
    /* the ghost list's board rows (lmGhostRowLevel), called by the leaderboard and ghost-list handlers */
    const a = src.indexOf('/* Which leaderboard row is an opcode-69 ghost'), b = a < 0 ? -1 : src.indexOf('\n}', src.indexOf('function lmGhostRowsList(', a));
    return { ghost: a >= 0 && b > a ? new vm.Script(src.slice(a, b + 2)) : null, app: new vm.Script('({' + body + '})') };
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
function makeWorld(src) {
    const h = handlers(src);
    const ctx = {
        console: { log() { }, warn: (...a) => ctx.warns.push(a.join(' ')), error: (...a) => ctx.warns.push('ERROR ' + a.join(' ')) },
        warns: [], Math, JSON, Uint8Array, DataView, ArrayBuffer, TextDecoder, RangeError, TypeError, Error, String, Number, Object, Array, Map, Set,
        Date: { now: () => ctx.clock }, clock: 1000, queueMicrotask() { },
        lmRecRoom: () => false /* no replay recording in this test */, defaultmapsettings: { shortMass: false, virMassShots: false, virusesRange: false },
        $: () => ({ val: () => '' }), lmT: (k) => k, toastr: { warning() { ctx.toasts++; } }, toasts: 0,
        application: { hideMenu() { }, showMenu() { ctx.menus++; }, onPlayerSpawn() { ctx.spawns++; }, onPlayerDeath() { ctx.deaths++; }, customSkinsMap: {}, loadSkin() { } },
        menus: 0, spawns: 0, deaths: 0, allocs: [], counts: {},
        lmCounters: { inc(n) { ctx.counts[n] = (ctx.counts[n] || 0) + 1; } },
        userBots: { isAlive: false, startedBots: false }, connectionBots: { send() { } },
        _SenpaModule: { _alloc(k, a) { ctx.allocs.push([k, Array.from(a)]); } },
        ogario: {}, drawRender: { drawPieChart() { } }, _lmElTeamsActive: () => false,
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    PAGE.runInContext(ctx);
    if (h.ghost) h.ghost.runInContext(ctx);
    const app = h.app.runInContext(ctx);
    Object.assign(app, {
        serverType: 'senpa', indexedCells: {}, cells: [], food: [], viruses: [], playerCells: [], playerCellIDs: [], _playerCellIDSet: new Set(),
        _senpaClients: {}, _senpaPlayers: {}, _senpaMyClientID: -1, _senpaAuthSent: false, play: false, playerNick: 'me', pps: 0,
        leaderboard: [], fbOnline: [], cellsOut: 0, sent: [],
        socket: { send: (b) => app.sent.push(Array.from(new Uint8Array(b))) },
        megaFFAscore() { this.mega = (this.mega || 0) + 1; }, countPps() { this.pps++; },
        translateX: (x) => 1000 - x, translateY: (y) => 1000 - y,
        rgb2Hex: (r, g, b) => '#' + [r, g, b].map(v => ('0' + v.toString(16)).slice(-2)).join(''),
        handleLeaderboard() { }, flushCellsData() { }, addSpect() { }, mapOffsetFixed: false, _connectSeq: 1,
    });
    ctx.app = app;
    ctx.legendmod = { vector: [[0, 0], [1, 0]], vnr: 0 };
    ctx.ctx = ctx;
    return { app, ctx };
}
/* ---------- Senpa packets (Delta ProtocolSenpa; u24 colours big-endian) ---------- */
class W {
    constructor() { this.b = []; }
    u8(v) { this.b.push(v & 255); return this; }
    u16(v) { return this.u8(v).u8(v >> 8); }
    u24(v) { return this.u8(v >> 16).u8(v >> 8).u8(v); }
    u32(v) { return this.u16(v & 0xffff).u16(v >>> 16); }
    i32(v) { return this.u32(v >>> 0); }
    s16(s) { this.u8(s.length); for (const ch of s) this.u16(ch.charCodeAt(0)); return this; }
    s8(s) { this.u8(s.length); for (const ch of s) this.u8(ch.charCodeAt(0)); return this; }
    z(s) { for (const ch of s) this.u8(ch.charCodeAt(0)); return this.u8(0); }
    get bytes() { return this.b.slice(); }
}
/* records with their byte ranges, so the expected outcome of every cut is known */
function world(spec) {
    const w = new W().u8(20), marks = [];
    w.u16(spec.eat.length); spec.eat.forEach(e => w.u32(e[0]).u32(e[1]));
    marks.push({ end: w.b.length + 2, kind: 'eatsec' });
    w.u16(spec.add.length);
    spec.add.forEach(c => {
        w.u32(c.id).i32(c.x).i32(c.y).u16(c.size).u8(c.type);
        if (c.type === 0) w.u16(c.pid).u24(c.color);
        else if (c.type === 2) w.u24(c.color);
        else if (c.type === 5) { w.u16(c.ac.length); c.ac.forEach(v => w.u8(v)); }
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
module.exports = { method, makeWorld, W, world };
