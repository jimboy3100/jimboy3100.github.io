/* The main connection's world beside multibox / spectator units, the spawn gate across
 * connections, and the death in a world update cut short. The real handleMessage, updateCells
 * and flushCellsData of ogario/ogario.v4.js (and the wipe of application.onPlayerDeath beside a
 * living unit) run in a vm with stubs:
 * - the main death beside a living unit and the spawn under the Expanding Land spawn gate drop
 *   the main socket's world and keep the units' cells, pellets and viruses (their viruses left
 *   LM.viruses: spect.js lists a virus once, so its range ring was gone)
 * - a connection flush ends the Expanding Land spawn gate (it dropped the new connection's updates)
 * - an update cut short is dropped whole (its own-cell eat too); the next whole one ends the life
 * - the Expanding Land resync's ClearAll keeps a living player's own cell ids (R14-1) and the camera (R14-2)
 * node developers/tests/mainflush.js [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  ' + JSON.stringify(info))); if (!c) fail++; };
const cut = (from: string, to: string): string | null => { const a = src.indexOf(from), b = src.indexOf(to, a); return a < 0 || b < 0 ? null : src.slice(a, b).replace(/,\s*$/, ''); };

const hm = cut('        handleMessage(data) {\n', '        countPps() {');
const uc = cut('        _lmCellIdentityScan(view, offset) {\n', '        sortCells() {');
const fl = cut('        flushCellsData(preserveMapGeometry) {\n', '        /* Spectator toggles');
const helpers = cut('    function quickSwapDelete(arr, index, idxProp) {\n', '    var ogarCellPool');
/* the world update reader _lmWorldWalk wraps (protocols/world-reader.js, #80 C3) */
const reader = cut('function lmWalkWorldLayout(view, offset, onRec, lay) {\n', '\nwindow._lmCore_world_reader');
/* the wipe of application.onPlayerDeath when it switches to a living unit */
const Q = String.fromCharCode(39);
const wipe = cut("// Flush main client's cells (spectator=0 or undefined)", '// Flag to suppress main client adding spectator cells');
if (!hm || !uc || !fl || !helpers || !wipe || !reader) { console.log('FAIL game handler not found in ogario.v4.js'); process.exit(1); }
const helpersSrc = helpers;

interface FlushCell {
    id: number | string;
    x: number;
    y: number;
    size: number;
    color: string;
    isFood: boolean;
    isVirus: boolean;
    targetX: number;
    targetY: number;
    targetSize: number;
    isPlayerCell: boolean;
    targetNick: string;
    skin: string | null;
    removed?: boolean;
    spectator?: number;
    _removedIdx?: number;
    removeCell(): void;
}
interface FlushCtx {
    errors: string[];
    timers: number[];
    cleared: number[];
    window?: FlushCtx;
    application: Record<string, unknown>;
    deaths: number;
    drawRender: Record<string, unknown>;
    userBots: { startedBots: boolean; isAlive: boolean };
    spects: unknown[];
    LM?: FlushHandle;
    legendmod?: FlushHandle;
    __h: FlushHandle | null;
    __env: Record<string, unknown>;
    setTimeout: (fn: () => void, ms: number) => number;
    clearTimeout: (id: number) => void;
    ogarbasicassembly: new (id: number | string, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean) => FlushCell;
    lmIdxRemove?: (arr: unknown[], item: unknown, prop: string) => boolean;
    indexedPush?: (arr: unknown[], item: unknown, prop: string) => void;
    _isExpandingLandClient?: () => boolean;
    lmFoodRebuild?: unknown;
    [k: string]: unknown;
}
interface FlushHandle {
    g: FlushCtx;
    serverType: string;
    isLegendWorld: boolean;
    connectionIntegrity: boolean;
    integrity: boolean;
    gameMode: string;
    playerNick: string;
    leaderboard: unknown[];
    fbOnline: unknown[];
    cells: FlushCell[];
    food: FlushCell[];
    viruses: FlushCell[];
    removedCells: FlushCell[];
    playerCells: FlushCell[];
    playerCellIDs: Array<number | string>;
    indexedCells: Record<string, FlushCell>;
    cellcolors: Record<string, string>;
    playerCellsMulti: FlushCell[];
    foodMulti: FlushCell[];
    vector: number[][];
    vnr: number;
    play: boolean;
    time: number;
    mapEvent: Record<string, unknown>;
    decayInfo: Record<string, unknown>;
    _spawnTransitGate?: boolean;
    _spawnGateTimer?: number | null;
    selected?: number | null;
    ws?: string;
    socket?: Record<string, unknown>;
    handleMessage(dv: DataView): void;
    flushCellsData(preserve?: boolean): void;
    _lmKeepMainSuppressed: () => boolean;
    /* the world reset (world-session.js) and what it last did, the cell identities it keeps */
    _lmWorldReset?: (scope: string, why: string) => void;
    _lmWorldResetLast?: { scope: string; why: string };
    _lmCellIdentity?: Map<number, { name: string }> | null;
    [k: string]: unknown;
}

function client(): FlushHandle {
    const noop = function () { };
    const g: FlushCtx = {
        console: { log: noop, warn: noop, error: (...a: unknown[]) => { g.errors.push(a.join(' ')); } }, errors: [], Math, Date, JSON, Object, Array, Map, Set, Number, String, Boolean,
        Uint8Array, DataView, ArrayBuffer, TextDecoder, RangeError, Error, isFinite, escape, unescape, decodeURIComponent, encodeURIComponent, parseInt, parseFloat,
        Infinity, NaN, undefined, performance, timers: [], cleared: [],
        setTimeout: (_fn, ms) => { g.timers.push(ms); return 1000 + g.timers.length; },
        clearTimeout: (id) => { g.cleared.push(id); },
        LMEvents: { _has: () => false, emit: noop, on: noop, off: noop },
        buffer: { Buffer: function (ab: ArrayBuffer) { return Buffer.from(ab); } },
        defaultmapsettings: { virusesRange: true },
        $: () => new Proxy({}, { get: (_t, k) => k === 'val' ? () => '' : () => (g.$ as () => unknown)() }),
        document: { getElementById: () => null },
        application: new Proxy({ teamPlayers: [], customSkinsMap: {}, deaths: 0, onPlayerDeath() { g.deaths++; } }, { get: (t, k: string) => k in t ? (t as Record<string, unknown>)[k] : noop }),
        deaths: 0,
        drawRender: new Proxy({}, { get: () => noop }),
        userBots: { startedBots: false, isAlive: true },
        profiles: [],
        spects: [],
        __h: null,
        __env: {},
        ogarbasicassembly: class implements FlushCell {
            id: number | string; x: number; y: number; size: number; color: string; isFood: boolean; isVirus: boolean;
            targetX: number; targetY: number; targetSize: number; isPlayerCell = false; targetNick = ''; skin: string | null = null;
            removed?: boolean;
            constructor(id: number | string, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean) {
                this.id = id; this.x = x; this.y = y; this.size = size; this.color = color; this.isFood = isFood; this.isVirus = isVirus;
                this.targetX = x; this.targetY = y; this.targetSize = size;
            }
            removeCell(): void {
                const LM = g.LM!;
                this.removed = true;
                g.lmIdxRemove!(LM.cells, this, '_cellsIdx');
                g.lmIdxRemove!(LM.viruses, this, '_virusIdx');
                g.lmIdxRemove!(LM.food, this, '_foodIdx');
                g.lmIdxRemove!(LM.foodMulti, this, '_foodMultiIdx');
                g.lmIdxRemove!(LM.playerCellsMulti, this, '_playerMultiIdx');
                if (g.lmIdxRemove!(LM.playerCells, this, '_playerIdx')) {
                    LM.removePlayerCell = true;
                    const k = LM.playerCellIDs.indexOf(this.id);
                    if (k !== -1) LM.playerCellIDs.splice(k, 1);
                }
                delete LM.indexedCells[this.id];
            }
        }
    };
    g.window = g;
    vm.createContext(g);
    vm.runInContext(helpersSrc + '\n' + [...helpersSrc.matchAll(/^ {4}function (\w+)\(/gm)].map(m => 'this.' + m[1] + ' = ' + m[1] + ';').join(' '), g);
    vm.runInContext(reader!, g);
    g.__env = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in g), get: (t: Record<string, unknown>, k: string) => k in t ? t[k] : noop });
    vm.runInContext('with (__env) { __h = ({' + hm + ',\n' + uc + ',\n' + fl + '}); }', g);
    const L = g.__h!;
    Object.assign(L, {
        serverType: 'expandingland', isLegendWorld: true, connectionIntegrity: false, integrity: false, gameMode: ':ffa', playerNick: 'Me', leaderboard: [], fbOnline: [],
        cells: [], food: [], viruses: [], removedCells: [], playerCells: [], playerCellIDs: [], indexedCells: {}, cellcolors: {}, playerCellsMulti: [], foodMulti: [],
        vector: [[0, 0]], vnr: 0, play: false, time: 0, mapEvent: {}, decayInfo: {},
        countPps: noop, megaFFAscore: noop, vanillaskins: noop, handleLeaderboard: noop, setMapOffset: noop, _lmOnServerBorder: noop, flushSpecsData: noop, _lmSpawnEndsSpectate: noop, _lmWuIncomplete: noop,
        rgb2Hex: (r: number, gg: number, b: number) => '#' + [r, gg, b].map(v => (v | 0).toString(16).padStart(2, '0')).join(''), _lmKeepMainSuppressed: () => false
    });
    g.legendmod = g.LM = L;
    L.g = g;
    return L;
}

interface RecSpec { id: number; x?: number; y?: number; size?: number; color?: number[]; name?: string; food?: boolean; virus?: boolean }
/* an Expanding Land world update (opcode 16): eats [eater, victim], records, removes. Food has
 * extended flag 1; a virus record is a plain record the test marks as a virus afterwards. */
function packet(eats: Array<[number, number]>, recs: RecSpec[], removes: number[]): number[] {
    const b: number[] = [];
    const u8 = (v: number) => b.push(v & 255), u16 = (v: number) => { u8(v); u8(v >>> 8); }, u32 = (v: number) => { for (let i = 0; i < 4; i++) u8(v >>> (8 * i)); };
    const str = (s: string) => { for (const ch of Buffer.from(s, 'utf8')) u8(ch); u8(0); };
    u8(16); u16(eats.length);
    eats.forEach(e => { u32(e[0]); u32(e[1]); });
    recs.forEach(r => {
        const flags = (r.food ? 0x80 : 0) | (r.virus ? 1 : 0) | (r.color ? 2 : 0) | (r.name != null ? 8 : 0);
        u32(r.id); u32(r.x || 0); u32(r.y || 0); u16(r.size || 100); u8(flags);
        if (r.food) u8(1);
        if (r.color) r.color.forEach(u8);
        if (r.name != null) str(r.name);
    });
    u32(0); u16(removes.length); removes.forEach(u32);
    return b;
}
const dv = (bytes: number[]): DataView => new DataView(new Uint8Array(bytes).buffer);
const feed = (L: FlushHandle, eats: Array<[number, number]>, recs: RecSpec[], removes: number[]) => L.handleMessage(dv(packet(eats, recs, removes)));

/* a multibox unit's cells as spect.js stores them (spectator = unit number, ids 'u<n>:<raw>') */
function addUnit(L: FlushHandle) {
    const G = L.g.ogarbasicassembly;
    const own = new G('u1:77', 0, 0, 200, '#ff0000', false, false); own.spectator = 1;
    const pel = new G('u1:5', 1, 1, 12, '#00ff00', true, false); pel.spectator = 1;
    const vir = new G('u1:6', 2, 2, 100, '#33ff33', false, true); vir.spectator = 1;
    L.indexedCells[own.id] = own; L.g.indexedPush!(L.cells, own, '_cellsIdx'); L.g.indexedPush!(L.playerCellsMulti, own, '_playerMultiIdx');
    L.indexedCells[pel.id] = pel; L.g.indexedPush!(L.foodMulti, pel, '_foodMultiIdx');
    L.indexedCells[vir.id] = vir; L.g.indexedPush!(L.cells, vir, '_cellsIdx'); L.g.indexedPush!(L.viruses, vir, '_virusIdx');
    L.g.spects = [{ number: 1, player: true, active: true, playerCellIDs: [77], flushCellsData() { (this as { flushed?: boolean }).flushed = true; } }];
    return { own, pel, vir };
}
const mainWorld = (L: FlushHandle) => feed(L, [], [
    { id: 11, x: 100, y: 200, size: 120, color: [200, 50, 50], name: 'Alpha' },
    { id: 13, x: 10, y: 10, size: 100, color: [20, 200, 20], virus: true },
    { id: 900, x: 5, y: 6, size: 12, color: [10, 20, 30], food: true }
], []);
const unitKept = (L: FlushHandle, u: { own: FlushCell; pel: FlushCell; vir: FlushCell }) =>
    !!L.indexedCells['u1:77'] && !!L.indexedCells['u1:5'] && !!L.indexedCells['u1:6'] && L.cells.includes(u.own) &&
    L.playerCellsMulti.includes(u.own) && L.foodMulti.includes(u.pel) && L.viruses.includes(u.vir);
const mainGone = (L: FlushHandle) => !L.indexedCells[11] && !L.indexedCells[13] && !L.indexedCells[900] && !L.food.some(c => c.id === 900) &&
    !L.viruses.some(c => c.id === 13) && !L.cells.some(c => c.id === 11);

/* ---- 1. main death beside a living unit (the onPlayerDeath wipe), the spawn under the gate ---- */
{
    const L = client();
    mainWorld(L);
    const u = addUnit(L);
    vm.runInContext('(function(){' + wipe + '})()', L.g);
    check('main death wipe: the main socket' + Q + 's cell, pellet and virus go', mainGone(L), { food: L.food.map(c => c.id), viruses: L.viruses.map(c => c.id) });
    check('main death wipe: the unit' + Q + 's cell, pellet and virus stay (its virus left LM.viruses)', unitKept(L, u), { viruses: L.viruses.map(c => c.id) });
}
{
    /* the spawn (opcode 32) under the Expanding Land spawn gate drops the main socket's world the same way */
    const M = client();
    mainWorld(M);
    const u = addUnit(M);
    M._spawnTransitGate = true; /* Play pressed while dead */
    M.handleMessage(dv([32, 11, 0, 0, 0]));
    check('spawn under the gate: the main socket\'s cells, pellet and virus go, the gate opens', mainGone(M) && (M._spawnTransitGate as boolean) === false);
    check('spawn under the gate: the unit\'s cell, pellet and virus stay (its virus left LM.viruses)', unitKept(M, u), { viruses: M.viruses.map(c => c.id) });
}

/* ---- 1b. STATE-4: the main death wipe (onPlayerDeath) and the spawn gate (onPlay) go through the
 * world reset's scope 'main-only' (world-session.js _lmWorldReset): the main socket's world goes; the
 * units' cells, fading removed unit copies (with their slots), the own cell ids and the colours per nick
 * stay; the identity keep rule keeps what each main player cell was added with ---- */
{
    const L = client();
    mainWorld(L);
    const u = addUnit(L);
    Object.assign(L, { serverType: 'agario', isLegendWorld: false, connectionIntegrity: true, _lmCellIdentity: undefined });
    L.playerCellIDs = [11]; L.cellcolors = { Alpha: '#c83232' };
    const G = L.g.ogarbasicassembly, push = L.g.indexedPush;
    const fadeMain = new G(40, 0, 0, 50, '#ffffff', false, false), fadeUnit = new G('u1:41', 0, 0, 50, '#ffffff', false, false);
    fadeUnit.spectator = 1;
    if (push) { push(L.removedCells, fadeMain, '_removedIdx'); push(L.removedCells, fadeUnit, '_removedIdx'); }
    vm.runInContext('(function(){' + wipe + '})()', L.g);
    const last = L._lmWorldResetLast, ident = L._lmCellIdentity, id11 = ident ? ident.get(11) : undefined;
    check('STATE-4: the main death wipe is the world reset' + Q + 's main-only scope', !!last && last.scope === 'main-only', last);
    check('STATE-4: main-only drops the main socket' + Q + 's world and keeps the unit' + Q + 's cell, pellet and virus', mainGone(L) && unitKept(L, u));
    check('STATE-4: main-only keeps the own cell ids and the colours per nick',
        L.playerCellIDs.join() === '11' && L.cellcolors.Alpha === '#c83232');
    check('STATE-4: main-only keeps the unit' + Q + 's fading copy with its new slot, the main one leaves the list',
        !!push && L.removedCells.length === 1 && L.removedCells[0] === fadeUnit && fadeUnit._removedIdx === 0 && fadeMain._removedIdx === -1);
    check('STATE-4: the identity keep rule (agar.io): the main player cell' + Q + 's identity is kept, no pellet' + Q + 's',
        !!ident && !!id11 && id11.name === 'Alpha' && !ident.has(900) && !ident.has(77));
    let threw = '';
    try { if (L._lmWorldReset) L._lmWorldReset('main-everything', 'test'); } catch (e) { threw = String(e); }
    check('STATE-4: an unknown reset scope throws', threw.indexOf('unknown reset scope') >= 0);
}
{
    /* the spawn gate of onPlay (Play pressed while dead on Expanding Land) */
    const gateSrc = cut('            var _lmIsLegend = legendmod.serverType === "expandingland"', '            this.play();');
    const L = client();
    mainWorld(L);
    const u = addUnit(L);
    Object.assign(L, { ws: 'wss://ffa.legendmod.ml:8080', socket: { id: 1 } });
    if (gateSrc) vm.runInContext('(function () {' + gateSrc + '}).call({ ws: legendmod.ws })', L.g);
    const last = L._lmWorldResetLast;
    check('STATE-4: the spawn gate opens and empties the main world through the main-only scope, the unit' + Q + 's cells stay',
        !!gateSrc && L._spawnTransitGate === true && !!last && last.scope === 'main-only' && mainGone(L) && unitKept(L, u), last);
}
/* ---- 2. the Expanding Land spawn gate and a new connection ---- */
{
    const L = client();
    L._spawnTransitGate = true; /* onPlay while dead on Expanding Land, with its 3 s timer */
    L._spawnGateTimer = 4242;
    L.flushCellsData(); /* connect() / onClose */
    check('connection flush ends the spawn gate and its timer', (L._spawnTransitGate as boolean) === false && L._spawnGateTimer === null && L.g.cleared.includes(4242));
    feed(L, [], [{ id: 11, x: 100, y: 200, size: 120, color: [200, 50, 50], name: 'Alpha' }], []);
    check('the new connection\'s first world update is applied (was dropped for up to 3 s)', !!L.indexedCells[11]);
    const M = client();
    M._spawnTransitGate = true;
    M.flushCellsData(true); /* the respawn flush of the same connection keeps the gate */
    check('the Expanding Land respawn flush keeps the gate (it waits for this connection\'s spawn)', M._spawnTransitGate === true);
}
/* OVL-04: the Sticky cell target (a cell id) goes with the world it belongs to: a connection
 * flush (server change) and a ClearAll / respawn flush; the next world reuses ids */
{
    const L = client();
    mainWorld(L);
    L.selected = 11;
    L.flushCellsData();
    const afterConnect = L.selected;
    mainWorld(L);
    L.selected = 11;
    L.flushCellsData(true);
    check('Sticky cell target cleared by a connection flush and a ClearAll / respawn flush', afterConnect === null && L.selected === null, [afterConnect, L.selected]);
}

/* ---- 3. own last cell eaten in an update whose records are cut short ---- */
function ownWorld() {
    const L = client();
    L.playerCellIDs = [11]; L.play = true;
    feed(L, [], [{ id: 11, x: 100, y: 200, size: 120, color: [200, 50, 50], name: 'Me' }, { id: 99, x: 0, y: 0, size: 300, color: [1, 2, 3], name: 'Big' }], []);
    return L;
}
{
    const C = ownWorld();
    feed(C, [[99, 11]], [{ id: 99, x: 1, y: 1, size: 310, color: [1, 2, 3], name: 'Big' }], []);
    check('control: the last own cell eaten in a whole update ends the life', C.play === false && C.g.userBots.isAlive === false);
}
for (const [what, n] of [['a cell record', 1 + 2 + 8 + 6], ['the remove list', null]] as const) {
    const L = ownWorld();
    check('(the own cell is own: ' + what + ')', L.playerCells.length === 1);
    const full = packet([[99, 11]], [{ id: 99, x: 1, y: 1, size: 310, color: [1, 2, 3], name: 'Big' }], [5, 6]);
    const bytes = full.slice(0, n || full.length - 3);
    const timers0 = L.g.timers.length;
    L.handleMessage(dv(bytes));
    /* all or nothing: the cut update is dropped whole, so its eat is not applied either (no
     * "play on with no cell": the own cell and the life stay until a whole update eats it) */
    check('own last cell eaten, ' + what + ' cut short: nothing applied, the own cell and the life stay', L.play === true && L.playerCells.length === 1 && !!L.indexedCells[11] && L.g.timers.length === timers0,
        { play: L.play, playerCells: L.playerCells.length });
    feed(L, [[99, 11]], [{ id: 99, x: 2, y: 2, size: 311 }], []);
    const timers = L.g.timers.length;
    check('...the next whole update with that eat ends the life (' + what + ')', L.play === false && L.g.userBots.isAlive === false && !L.indexedCells[11],
        { play: L.play, playerCells: L.playerCells.length });
    /* the next update whose eat list is cut short handles no second death */
    L.handleMessage(dv([16, 5, 0, 1, 2]));
    check('a later update cut in its eat list handles no second death (' + what + ')', L.g.timers.length === timers);
}
{
    /* a cut update that did not eat an own cell ends nothing */
    const L = ownWorld();
    L.handleMessage(dv(packet([], [{ id: 99, x: 1, y: 1, size: 310, color: [1, 2, 3], name: 'Big' }], []).slice(0, 1 + 2 + 6)));
    check('a cut update without an own eat leaves the life on', L.play === true && L.playerCells.length === 1);
}

/* ---- 4. EL2-1: Expanding Land refuses the join (room full, join throttle, failed spawn: no
 * opcode 32). The view the server re-sends falls under the gate; its 3 s timer asks for a resync
 * (opcode 206) so the pellets, viruses and still mass the server counts as known come back ---- */
{
    const gateSrc = cut('            var _lmIsLegend = legendmod.serverType === "expandingland"', '            this.play();');
    const resyncSrc = cut('        sendResyncRequest() {\n', '        flushSkinsMap() {');
    const isElSrc = cut('function _isExpandingLandClient(', '\n}\n');
    check('(EL2-1 sources: onPlay spawn gate, sendResyncRequest, _isExpandingLandClient)', !!gateSrc && !!resyncSrc && !!isElSrc);
    const run = (setup?: (L: FlushHandle) => void, late?: (L: FlushHandle) => void) => {
        const L = client(), g = L.g;
        const timers: Array<() => void> = [], sent: number[] = [];
        g.setTimeout = (fn) => { timers.push(fn); return 5000 + timers.length; };
        vm.runInContext(isElSrc + '\n}\nthis._isExpandingLandClient = _isExpandingLandClient;', g);
        g.application = Object.assign(vm.runInContext('({' + resyncSrc + '})', g) as Record<string, unknown>, { teamPlayers: [], customSkinsMap: {}, deaths: 0, hideMenu() { }, onPlayerSpawn() { }, onPlayerDeath() { } });
        g.lmFoodRebuild = undefined;
        Object.assign(L, {
            ws: 'wss://ffa.legendmod.ml:8080', socket: { id: 1 }, isSocketOpen: () => true,
            createView: (n: number) => new DataView(new ArrayBuffer(n)), sendMessage: (v: DataView) => sent.push(v.getUint8(0))
        });
        const view = () => feed(L, [], [
            { id: 11, x: 100, y: 200, size: 120, color: [200, 50, 50], name: 'Bot' },
            { id: 13, x: 10, y: 10, size: 100, color: [20, 200, 20] },
            { id: 900, x: 5, y: 6, size: 12, color: [10, 20, 30], food: true }
        ], []);
        view(); /* dead, spectating: a bot, a virus and a pellet in view */
        (vm.runInContext('(function () {' + gateSrc + '})', g) as (this: { ws: string }) => void).call({ ws: L.ws! }); /* Play pressed */
        view(); /* the refused join: the re-sent view falls under the gate (dropped) */
        if (setup) setup(L);
        timers.forEach((f) => f()); /* the 3 s timer */
        if (late) late(L); /* what arrives before the resync's answer */
        /* what the server answers a resync: ClearAll, then every cell added again */
        if (sent.includes(206)) { L.handleMessage(dv([18])); view(); }
        return { L, sent };
    };
    const a = run();
    check('EL2-1: after a refused join the gate timer requests a resync (opcode 206)', a.sent.join() === '206' && a.L._spawnTransitGate === false, a.sent);
    check('EL2-1: ...and the pellet, the virus and the bot come back', !!a.L.indexedCells[900] && a.L.food.some(c => c.id === 900) && !!a.L.indexedCells[13] && !!a.L.indexedCells[11],
        Object.keys(a.L.indexedCells));
    const b = run((L) => { L.socket = { id: 2 }; });
    check('EL2-1: no resync when the socket changed meanwhile', b.sent.length === 0, b.sent);
    const c = run((L) => { L.play = true; });
    check('EL2-1: no resync when the player is alive', c.sent.length === 0, c.sent);
    const d = run((L) => { L._spawnTransitGate = false; });
    check('EL2-1: no resync when the gate already ended (spawn or connection flush)', d.sent.length === 0, d.sent);
    const e = run((L) => { L.serverType = 'agar'; L.isLegendWorld = false; });
    check('EL2-1: no resync off Expanding Land (opcode 206 is Expanding Land only)', e.sent.length === 0, e.sent);
    /* R14-1: the resync's ClearAll (opcode 18) on a living player keeps the own cell ids: the
     * server adds the same cells again with the same ids and sends opcode 32 only at a spawn or
     * split (dropped, the re-added own cell was a stranger's and its death never ended the life) */
    const me: RecSpec = { id: 50, x: 0, y: 0, size: 40, color: [1, 2, 3], name: 'Me' };
    const ownAfter = (L: FlushHandle) => L.play === true && L.playerCellIDs.join() === '50' && L.playerCells.length === 1 && L.playerCells[0] === L.indexedCells[50] && L.indexedCells[50].isPlayerCell === true;
    /* a slow phone: opcode 32 comes after the 3 s timer asked for the resync; its answer (ClearAll,
     * every cell again) comes after it */
    const late = run(undefined, (L) => { L.handleMessage(dv([32, 50, 0, 0, 0])); feed(L, [], [me], []); });
    feed(late.L, [], [me], []); /* the own cell is added again too */
    check('R14-1: opcode 32 later than the gate timer, then the resync (ClearAll, every cell again): the own cell stays own', late.sent.join() === '206' && ownAfter(late.L),
        { sent: late.sent, play: late.L.play, ids: late.L.playerCellIDs, own: late.L.playerCells.map(c => c.id) });
    feed(late.L, [[11, 50]], [], []);
    check('R14-1: ...and its death ends the life', late.L.play === false && late.L.g.userBots.isAlive === false, { play: late.L.play });
    /* the tab return's resync (render-2d-overlays.js) while alive */
    const T = client();
    T.play = true; T.playerCellIDs = [50];
    feed(T, [], [me, { id: 11, x: 100, y: 200, size: 120, color: [200, 50, 50], name: 'Bot' }], []);
    T.handleMessage(dv([18]));
    feed(T, [], [me, { id: 11, x: 100, y: 200, size: 120, color: [200, 50, 50], name: 'Bot' }], []);
    check('R14-1: the tab return resync while alive keeps the own cell', ownAfter(T), { ids: T.playerCellIDs, own: T.playerCells.map(c => c.id) });
    /* dead, or off Expanding Land, the ClearAll keeps no own id */
    const D = client();
    D.playerCellIDs = [50];
    D.handleMessage(dv([18]));
    const A = client();
    A.serverType = 'agar'; A.isLegendWorld = false; A.play = true; A.playerCellIDs = [50];
    A.handleMessage(dv([18]));
    check('R14-1: a ClearAll while dead, or off Expanding Land, keeps no own id', D.playerCellIDs.length === 0 && A.playerCellIDs.length === 0, [D.playerCellIDs, A.playerCellIDs]);
    /* R14-2: an Expanding Land ClearAll (the resync after a refused join, the tab return) leaves
     * the camera where it is: reset to 0, it glided again from the map centre. A connection flush
     * (server change) still resets it. */
    const cam = run((L) => { L.g.drawRender = { camX: 3100, camY: -2400, _staticGridPattern: 1 }; });
    const dr = cam.L.g.drawRender;
    check('R14-2: the resync ClearAll after a refused join keeps the camera', cam.sent.join() === '206' && dr.camX === 3100 && dr.camY === -2400, dr);
    cam.L.flushCellsData();
    check('R14-2: a connection flush still resets the camera', dr.camX === 0 && dr.camY === 0, dr);
}

console.log(fail ? fail + ' FAILED' : 'all main flush checks passed');
process.exit(fail ? 1 : 0);
