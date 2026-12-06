/* Full Map / multibox food and per-connection cells, with the real code in a vm: the cell class
 * (removeCell), the per-connection index and the reconciled food list of ogario/ogario.v4.js
 * (lmObsTrack, lmFoodAdd ... lmFoodDrawList), drawFood, and the unit / spectator packet handler,
 * flushCellsData and connect's generation cleanup of ogario/spect.js, fed agar.io packets.
 * Cases: one pellet seen by the main socket and 5 spectators is drawn once; two pellets close
 * together stay two; the same raw id on two connections is two pellets; the drawn copy goes and
 * another connection's copy is drawn at once; a pellet eaten by a cell the spectator does not
 * see is removed; an eaten pellet is drawn from no other copy (section 4b); Rotate Map makes
 * LM.food's box again (6h); a stale tile's last swept pellet stays out (14c3); a spectator disconnect removes only its own cells (from its index, not a scan
 * of the world); cells of an earlier socket are dropped; a spectator whose residual is corrected
 * has its pellets placed again; after an orientation flip (Rotate Map) every pellet is drawn once
 * where it now is, each pellet placed once for it; a main ClearAll or respawn flush keeps the other
 * connections' cells and pellets (their servers cleared nothing); a rebuild of the list takes no
 * unverified connection's pellets; a pellet whose drawn copy leaves moves to the copy drawn next
 * (live capture with a small residual); Canvas2D and Expanding Land WebGL get the same list; a
 * connection number used again starts without the old connection's food state or shared colours;
 * the grouping is the same in any arrival order (each hidden copy within LM_FOOD_TOL of its drawn
 * copy) and equal to the groups made from scratch; a drawn copy placed again moves its entry; a
 * feed state that changes and changes back between two frames is followed; Rainbow food keeps a
 * pellet's colour when another connection's copy is drawn; an unverified steered unit's pellet
 * is left to another connection only where it has a copy, whatever the order of two such units;
 * a stale tile or stalled played unit keeps its pellets except where a fresh view shows them gone
 * (section 14c/14d: food evidence), and comes back with no duplicate; a stalled main socket's
 * pellets leave only the drawn list, only inside a view newer than it (section 14e); the pellet pool's references
 * (section 18); past
 * LM_FOOD_COMP_MAX copies around a change the copies grouped again do not depend on the order of
 * the entries in the grid buckets, and dense pellets every connection sees are drawn once in any
 * history and over a Rotate Map flip; a flip moves jelly perimeters and the minimap trail, and a
 * flip while a tile reconnects (no border yet) leaves that tile's pellets as they came, so its
 * border places them where they are drawn (section 6g). Prints the food observations against the
 * pellets drawn and the cost of the list and of a dense place.
 * node developers/tests/fullmapfood.js [ogario.v4.js] */
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import path = require('path');
import vmGlobal = require('./lib/vm-global'); /* a global without the sandbox interceptor (lib/vm-global.js) */
import differential = require('./lib/differential');

const _lmReadSource = sourcePaths.readSource;
const _lmResolvePath = sourcePaths.resolvePath;
const globalContext = vmGlobal.globalContext;
const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
const src = read(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const spectSrc = read(_lmResolvePath('ogario/' + ('spect.js')));
let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!c) fail++;
};
function slice(from: string, to: string): string {
    const a = src.indexOf(from);
    const b = src.indexOf(to, a + 1);
    if (a < 0 || b < 0) throw new Error('not found in ogario.v4.js: ' + (a < 0 ? from : to));
    return src.slice(a, b);
}

interface FmCell {
    id: number;
    spectator: number | false;
    x: number;
    y: number;
    startX?: number;
    startY?: number;
    targetX: number;
    targetY: number;
    size: number;
    targetSize?: number;
    color: string;
    _lmRawColor?: string;
    _lmServerColor?: string;
    _lmSrvName?: string;
    _lmSrvSkin?: string;
    targetNick?: string;
    skin?: string;
    _lmProfileSkin?: boolean;
    isFood: boolean;
    isVirus: boolean;
    removed: boolean;
    invisible?: boolean | undefined;
    redrawed: number;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
    _foodIdx?: number;
    _lmRawId?: number;
    _lmRawX?: number;
    _lmRawY?: number;
    _lmGen?: number;
    _lmFoodEnt?: FmFoodEnt | null;
    _lmFoodX: number;
    _lmFoodY: number;
    _lmFoodS: number;
    _lmMbLook?: unknown;
    _lmMbLookE?: { c: string; t: number; f: boolean; l: FmCell[]; ln: number; k: string; n: string } | null;
    _lmMbLookI?: number;
    _lmOwner?: unknown;
    _lmVX?: number | undefined;
    _lmVY?: number | undefined;
    _lmJellyCX?: number;
    _lmJellyCY?: number;
    _lmEaten?: boolean;
    _lmFoodEaten?: boolean;
    _lmAnchored?: { rawX: number };
    accID?: number;
    points: Array<{ x: number; y?: number; rl?: number }>;
    pointsVel: number[];
    removeCell(eat?: boolean): void;
}
interface FmFoodEnt {
    rep: FmCell;
    obs: FmCell[];
    x: number;
    size: number;
    slot: number;
    lone?: boolean;
    color: string;
}
interface FmSock {
    readyState: number;
    closes: number;
    close(): void;
    onclose?: () => void;
}
interface FmSpect {
    number: number;
    socket: FmSock | null;
    player: boolean;
    integrity?: boolean | undefined;
    active: boolean;
    foodCalibrated?: boolean;
    nick?: string;
    playerCellIDs: number[];
    playerColor?: string;
    time: number;
    connectionGeneration: number;
    tile?: number;
    staticX?: number | null;
    staticY?: number | null;
    isSpectateEnabled?: boolean;
    isFreeSpectate?: boolean;
    positionController?: number;
    mapOffsetFixed?: boolean;
    mapOffsetX?: number;
    mapOffsetY?: number;
    fixX?: number;
    fixY?: number;
    fix3x: number;
    fix3y: number;
    _lmKX?: number;
    _lmKY?: number;
    _lmSameFrame?: boolean;
    _lmFeedOk?: (() => boolean) | undefined;
    _testFeed?: boolean;
    _lmAnchors?: unknown[];
    _lmAnchorNext?: number;
    _lmWorldAt: number;
    _lmBadUpdates?: number;
    _lmBadRun?: number;
    _lmDecodeErrors?: number;
    _openedAt?: number;
    _reconnectAttempts?: number;
    _lmServerType?: string | null;
    _lmElBeacon?: boolean;
    _lmResetGen?: number;
    _lmResetAt?: number;
    _lmLife?: number;
    _lmSpawnGen?: number;
    _lmLastSpawnReq?: number;
    _lmElSpawnNotice?: { kind: string } | null;
    _lmElDecay?: FmDecay;
    _lmElDecayAt?: number;
    _lmFoodPool: FmCell[];
    ghostCells?: unknown[];
    leaderboard?: Array<{ id: unknown; nick: string }>;
    friends?: number;
    playerPosition?: number;
    _lmGhostTime?: number;
    viewX?: number;
    viewY?: number;
    scale?: number;
    _lmCamAt?: number;
    viewMinX?: number;
    viewMinY?: number;
    viewMaxX?: number;
    viewMaxY?: number;
    getX: (x: number) => number;
    getY?: (y: number) => number;
    updateCells(buf: Buffer, off: number): boolean;
    flushCellsData(): void;
    _lmDropOtherGenerations(gen: number): void;
    _lmApplyTransform(kx: number, ky: number, dx: number, dy: number): void;
    _lmOriSet(ori: string): void;
    _lmDropLooks(): void;
    _lmFoodRelease(c: FmCell): void;
    _lmWuLayout(): string;
    _lmOwnsId(id: number): boolean;
    _lmOwnAdd(id: number): void;
    getOwnPlayerCells(): FmCell[];
    newID(raw: number): number;
    resetConnectionState(): void;
    setMapOffset(x0: number, y0: number, x1: number, y1: number): void;
    setOrientation(ox: number, oy: number): void;
    onmessage(ev: { data: ArrayBuffer }): void;
    handleMessage(dv: DataView): void;
    onclose(sock?: FmSock, gen?: number): void;
    sendFreeSpectate(): void;
    sendAction?: () => boolean;
    sendPosition?: () => void;
    convertX?: (v: number) => number;
    convertY?: (v: number) => number;
    terminate?: () => void;
    _lmArmAutoResp?: () => void;
    beforecalculation?: () => void;
    sendMessage?: (v: DataView) => boolean;
    decompressMessage?: () => Buffer;
    _lmCoverageOk?: () => boolean;
    _lmTileArrived?: () => boolean;
    _lmServerViewDisplay?: (out: number[]) => number[] | null;
}
interface FmLM {
    cells: FmCell[];
    food: FmCell[];
    viruses: FmCell[];
    foodMulti: FmCell[];
    playerCells: FmCell[];
    playerCellIDs: number[];
    playerCellsMulti: FmCell[];
    removedCells: FmCell[];
    indexedCells: Record<string, FmCell>;
    fbOnline: unknown[];
    cellcolors: Record<string, string>;
    time: number;
    showFood: boolean;
    rgb2Hex(r: number, g: number, b: number): string;
    vanillaskins(): void;
    flushCellsData(preserve?: boolean): void;
    _lmWorldWalk: (buf: Buffer | ArrayBuffer, off: number, cb: unknown, lay: unknown) => number;
    _lmWuLay: Record<string, unknown>;
    decompressMessage?: ((msg: ArrayBuffer) => Buffer) | undefined;
    translateX?: ((v: number) => number) | undefined;
    translateY?: ((v: number) => number) | undefined;
    vector?: number[][] | null;
    vnr?: number;
    mapMinX?: number;
    mapMaxX?: number;
    mapMinY?: number;
    mapMaxY?: number;
    mapOffsetFixed?: boolean;
    srvViewMinX?: number | undefined;
    srvViewMinY?: number | undefined;
    srvViewMaxX?: number | undefined;
    srvViewMaxY?: number | undefined;
    _lmLastWorldUpdate?: number | undefined;
    viewXTrue?: number | undefined;
    viewYTrue?: number | undefined;
    camMinX?: number;
    camMinY?: number;
    camMaxX?: number;
    camMaxY?: number;
    gameMode?: string;
    cursorX?: number;
    cursorY?: number;
    serverType?: string | undefined;
    integrity?: boolean | undefined;
    decayInfo?: FmDecay | undefined;
    _lmReadElDecay?: ((data: DataView, s: number, di: FmDecay) => boolean) | undefined;
}
/* the EL decay stats (LmElDecayInfo) as the tests read them */
interface FmDecay { active: boolean; multiplier?: number; decayScore?: number; inDangerZone?: boolean }
interface FmGlobalCtx extends Record<string, unknown> {
    window: FmGlobalCtx;
    console: { log(): void; warn(): void; error: typeof console.error };
    setTimeout: (f: () => void, ms: number) => number;
    setInterval: (f: () => void, ms: number) => number;
    clearInterval: (id: number) => void;
    createLegendWebSocket?: () => FmSock;
    lmSpecMode?: string | undefined;
    lmCounters?: { inc(name: string): void } | undefined;
    _lz4wasmLoading?: boolean;
    buffer: { Buffer: { alloc(n: number): Buffer; new(ab: ArrayBuffer): Buffer } };
    Spect: { prototype: FmSpect };
    spects: FmSpect[];
    LM: FmLM;
    legendmod1: new (id: number, x: number, y: number, size: number, color: string, isFood: boolean, a: boolean, b: boolean, c: boolean, d: boolean) => FmCell;
    indexedPush: (arr: FmCell[], c: FmCell, key: string) => void;
    lmUnitCellId: (raw: number, n: number) => number;
    lmObsOfSource: (n: number) => Set<FmCell>;
    lmSrcContributes: (sp: FmSpect, now: number) => boolean;
    lmAnchorLive: (a: { rawX: number }, gen: number) => boolean;
    defaultmapsettings: Record<string, unknown>;
    application: { mbSlots: unknown[]; selectedOldProfile: number; teamPlayers: Array<{ nick: string; color: string; _lmColorSent?: boolean }>; selectedProfile?: number };
    profiles: Array<{ color: string }>;
    renderer: {
        scale: number;
        ctx: Record<string, unknown>;
        _el: boolean;
        got: Array<[string, FmCell[]]>;
        drawFood(): void;
    };
    flipper: {
        deathLocations: unknown[];
        _retranslateAllOnFlip(a: boolean, b: boolean, vec: number[]): void;
        _lmTrail?: Array<{ x: number; y: number }>;
    };
    dr6h?: { calMinMax(): void } | undefined;
    dr113?: { calMinMax(): void } | undefined;
}

const g = globalContext<Record<string, unknown>>({ console: { log() { }, warn() { }, error: console.error }, Date, Math, JSON, Buffer, Map, Set, Array, Float64Array, Int32Array }) as unknown as FmGlobalCtx;
g.window = g;
vm.runInContext([
    slice('var LM_UNIT_ID_STEP = ', 'var _lmMbGridTime = -1;'),
    /* the shared "does this connection contribute now" (the food's stale evidence, section 14c) */
    slice('function _lmMbStalled(sp, now) {', '/* the speed taken for a copy with one packet so far'),
    slice('var _lmSrcObs = new Map();', 'var LM_MB_RING_MIN_SCREEN_PX'),
    /* the shared colours per connection (forgotten when one closes) and the look two copies of
     * one cell share (lmMbShareLook, with what it reads of a cell) */
    'var _lmMbBuildT = 0;',
    slice('function _lmMbCellRadius(', '/* Bucket size of the search index'),
    slice('function _lmMbSrvName(', '/* How far apart two copies'),
    /* (the hide step's search index a look share reads, _lmMbShareClear: empty here) */
    slice('function _lmMbIndexNew() {', '/* A main-connection cell can only be hidden'),
    slice('/*\n * One look for the copies of one cell', '/* Nearest copy to `cell` in idx'),
    /* the views a steered unit's draw-only cells and pellets are left to (lmMbFrameHide) */
    slice('var _lmMbDoCov = [], _lmMbDoRect', 'function lmMbFrameHide() {'),
    slice('/* Does the main connection or a verified spectator (_lmMbDoCov) see this cell? */', 'var _lmMbPosC = '),
    'var _DEATH_SLOWMO_ANIM = 600;',
    'var defaultmapsettings = { virusesRange: true, animation: 120, shortMass: false, virMassShots: false, rainbowFood: true };',
    'var defaultSettings = { foodColor: "#5000ff", foodSize: 0 };',
    'var application = { mbSlots: [], selectedOldProfile: 0, teamPlayers: [] }, profiles = [];',
    'function lmMultiboxPositionTwin() { return null; }',
    slice('    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n') + '    }).call(ogarbasicassembly.prototype);',
    'window.legendmod1 = ogarbasicassembly;',
    'window.lmCellIdx = { push: indexedPush, of: lmIdxOf, remove: lmIdxRemove, filter: lmIdxFilter };',
    'this.indexedPush = indexedPush;',
    'var LM = { cells: [], food: [], viruses: [], foodMulti: [], playerCells: [], playerCellIDs: [], playerCellsMulti: [], removedCells: [], indexedCells: {}, fbOnline: [], cellcolors: {}, time: 0, showFood: true,',
    '  rgb2Hex: function (r, g, b) { return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); }, vanillaskins: function () { } };',
    'window.legendmod = LM; var legendmod = LM;',
    /* drawFood with the two food passes recorded */
    'this.renderer = { scale: 1, ctx: {}, _el: false, got: [], isLegendWorldMapDeformationVisible: function () { return this._el; },',
    '  drawPixiLegendWorldMapFood: function (list) { this.got.push(["webgl", list]); return true; },',
    '  drawCachedFood: function (ctx, list) { this.got.push(["canvas", list]); },',
    '  ' + (() => { const a = src.indexOf('        drawFood() {'); const b = src.indexOf('        drawCachedFood(ctx, food, scale, reset) {', a); return src.slice(a, b).trim().replace(/,$/, ''); })(),
    '};',
    'this.LM = LM;',
    /* the main socket's flush (ClearAll 18, respawn: a boolean; a connection change: none) */
    /* with the world reset it calls (_lmWorldReset) */
    'var _lmWs = ({ ' + (() => { const a = src.indexOf('        flushCellsData(preserveMapGeometry) {'); const b = src.indexOf('        /* Spectator toggles', a); return src.slice(a, b).trim().replace(/,$/, ''); })() + ' });',
    'LM.flushCellsData = _lmWs.flushCellsData; LM._lmWorldReset = _lmWs._lmWorldReset;',
    /* the orientation flip of every local coordinate store (Rotate Map, teammate orientation) */
    'this.flipper = { deathLocations: [],',
    '  ' + (() => { const a = src.indexOf('        _retranslateAllOnFlip('); const b = src.lastIndexOf('        /*', src.indexOf('        settechvnr(b) {', a)); return src.slice(a, b).trim().replace(/,$/, ''); })(),
    '};'
].join('\n'), g);
/* lmStateTable of lib-guard.js (STATE-2), the body of a tile's and a unit's state steps */
vm.runInContext(sourcePaths.readOpcodeReaders() + sourcePaths.readStateTable() + spectSrc + '\nthis.Spect = Spect;', g);
const LM = g.LM;
/* the core's world update walk (LM._lmWorldWalk, _lmWuLay): Spect.updateCells walks with it */
Object.assign(LM, vm.runInContext(differential.worldWalk(src), g) as Record<string, unknown>);

function reset(): void {
    vm.runInContext('lmObsResetAll(); LM.cells = []; LM.food = []; LM.viruses = []; LM.foodMulti = []; LM.playerCells = []; LM.playerCellsMulti = []; LM.removedCells = []; LM.indexedCells = {}; window.spects = [];', g);
}
function spect(number: number): FmSpect {
    const sp = Object.create(g.Spect.prototype) as FmSpect;
    Object.assign(sp, { number, socket: null, player: false, integrity: true, active: false, foodCalibrated: true, nick: '', playerCellIDs: [], time: 0, connectionGeneration: 1 });
    sp._lmFeedOk = function () { return this._testFeed !== false; };
    g.spects.push(sp);
    return sp;
}
interface PktCell {
    id: number;
    x: number;
    y: number;
    size?: number;
    color?: number;
    p6?: boolean;
    virus?: boolean;
    name?: string;
    food?: boolean;
    acc?: number;
}
function packet(eats: Array<[number, number]>, cells: PktCell[], removes: number[]): Buffer {
    const b = Buffer.alloc(8 + eats.length * 8 + cells.reduce((n, c) => n + 20 + (c.name ? c.name.length + 1 : 0) + (c.acc ? 4 : 0), 0) + 4 + removes.length * 4);
    let o = 0;
    b.writeUInt16LE(eats.length, o); o += 2;
    for (const [a, v] of eats) { b.writeUInt32LE(a, o); b.writeUInt32LE(v, o + 4); o += 8; }
    for (const c of cells) {
        b.writeUInt32LE(c.id, o); b.writeInt32LE(c.x, o + 4); b.writeInt32LE(c.y, o + 8); b.writeUInt16LE(c.size || 11, o + 12); o += 14;
        const col = c.color === undefined ? 0x40a0f0 : c.color;
        b.writeUInt8((c.p6 ? 0 : 128) | 2 | (c.virus ? 1 : 0) | (c.name ? 8 : 0), o++);
        if (!c.p6) b.writeUInt8((c.food === false ? 0 : 1) | (c.acc ? 4 : 0), o++);
        b.writeUInt8((col >> 16) & 255, o++); b.writeUInt8((col >> 8) & 255, o++); b.writeUInt8(col & 255, o++);
        if (c.name) { o += b.write(c.name, o, 'latin1'); b.writeUInt8(0, o++); }
        if (c.acc) { b.writeUInt32LE(c.acc, o); o += 4; }
    }
    b.writeUInt32LE(0, o); o += 4;
    b.writeUInt16LE(removes.length, o); o += 2;
    for (const id of removes) { b.writeUInt32LE(id, o); o += 4; }
    return b.slice(0, o);
}
function mainFood(id: number, x: number, y: number, color?: string | null, size?: number): FmCell {
    const c = new g.legendmod1(id, x, y, size || 11, color || '#3a90d8', true, false, false, false, false);
    c.spectator = false;
    g.indexedPush(LM.food, c, '_foodIdx');
    LM.indexedCells[id] = c;
    c.targetX = x; c.targetY = y;
    return c;
}
const drawList = (): FmCell[] => vm.runInContext('lmFoodDrawList()', g) as FmCell[];
const stats = (): { on: boolean; observations: number; pellets: number } => vm.runInContext('lmFoodStats()', g) as { on: boolean; observations: number; pellets: number };
const hex = (v: number): string => LM.rgb2Hex(~~(((v >> 16) & 255) * 0.9), ~~(((v >> 8) & 255) * 0.9), ~~((v & 255) * 0.9));

/* 1. one pellet: the main socket and 5 Full Map spectators (each its own raw id) */
reset();
{
    const m = mainFood(10, 500, 500, hex(0x40a0f0));
    const sps = [1, 2, 3, 4, 5].map(spect);
    sps.forEach((sp, k) => sp.updateCells(packet([], [{ id: 1000 + k * 7, x: 500, y: 500 }], []), 0));
    const list = drawList();
    check('same pellet seen by the main socket and 5 spectators: drawn once, the main copy', list.length === 1 && list[0] === m, list.length);
    check('spectator pellets are not in LM.cells (no second drawing as cells)', LM.cells.length === 0 && LM.foodMulti.length === 5);
    m.removeCell();
    const l2 = drawList();
    check('drawn copy gone: the pellet is still drawn once, by a spectator copy', l2.length === 1 && l2[0].spectator === 1, l2.length);
    for (let k = 0; k < 4; k++) sps[k].updateCells(packet([], [], [1000 + k * 7]), 0);
    check('the last copy left keeps it drawn', drawList().length === 1 && drawList()[0].spectator === 5);
    sps[4].updateCells(packet([], [], [1000 + 4 * 7]), 0);
    check('no copy left: the list is off, LM.food drawn as before', !stats().on && drawList() === LM.food);
}
/* 2. two pellets close together stay two; pellets of one connection never merge; another
 * size is another pellet; the colour is not compared (not the same on every connection) */
reset();
{
    mainFood(20, 1000, 1000, hex(0x40a0f0)); mainFood(21, 1006, 1000, hex(0x40a0f0)); mainFood(22, 1900, 1900, hex(0x40a0f0));
    const sp = spect(1);
    sp.updateCells(packet([], [{ id: 5, x: 1000, y: 1000 }, { id: 6, x: 1006, y: 1000 }, { id: 7, x: 1300, y: 1300 }, { id: 8, x: 1301, y: 1300 },
        { id: 9, x: 1600, y: 1600 }, { id: 10, x: 1600, y: 1600, size: 14 }, { id: 11, x: 1902, y: 1899, color: 0xff3300 }, { id: 12, x: 1000, y: 1000, size: 16 }], []), 0);
    check('two adjacent pellets seen by two connections: two pellets', drawList().filter((c) => c.x < 1100 && c.size === 11).length === 2, drawList().length);
    check('pellets of one connection at one place stay two; another size is another pellet', drawList().filter((c) => c.x >= 1300 && c.x < 1700).length === 4 && drawList().filter((c) => c.size === 16).length === 1);
    check('the same pellet in another colour on the other connection: one pellet', drawList().filter((c) => c.x >= 1890).length === 1, drawList().length);
}
/* 2b. live capture */
interface LiveFoodFix {
    main: { minX: number; minY: number; w: number; h: number };
    conns: Array<{ n: number; maxX: number; minX: number; maxY: number; minY: number; o: [number, number]; food: Array<[number, number, number]> }>;
    pairs: Array<[number, number, number, number, number, number]>;
}
reset();
{
    const L = JSON.parse(read(path.join(__dirname, 'lib', 'fullmap-food-live.json'))) as LiveFoodFix;
    const M = L.main;
    for (const c of L.conns) {
        const w = c.maxX - c.minX;
        const h = c.maxY - c.minY;
        const fx = (x: number): number => M.minX + (c.o[0] > 0 ? (x - c.minX) / w : (c.maxX - x) / w) * M.w;
        const fy = (y: number): number => M.minY + (c.o[1] > 0 ? (y - c.minY) / h : (c.maxY - y) / h) * M.h;
        if (c.n === 0) c.food.forEach((p, i) => mainFood(i + 1, p[0], p[1], null, p[2]));
        else {
            const sp = spect(c.n);
            sp.getX = fx; sp.getY = fy;
            sp.updateCells(packet([], c.food.map((p, i) => ({ id: 10 + i, x: p[0], y: p[1], size: p[2] })), []), 0);
        }
    }
    const find = (n: number, x: number, y: number): FmCell | null => {
        if (n === 0) return LM.food.find((c) => c.x === x && c.y === y) || null;
        const set = g.lmObsOfSource(n);
        for (const c of set) if (c._lmRawX === x && c._lmRawY === y) return c;
        return null;
    };
    let same = 0;
    let missing = 0;
    for (const [a, xa, ya, b, xb, yb] of L.pairs) {
        const ca = find(a, xa, ya);
        const cb = find(b, xb, yb);
        if (!ca || !cb) { missing++; continue; }
        if (ca._lmFoodEnt && ca._lmFoodEnt === cb._lmFoodEnt) same++;
    }
    const st = stats();
    check('live capture: every matched pellet pair is one pellet (' + same + ' of ' + (L.pairs.length - missing) + ' pairs; ' + st.observations + ' observations, ' + st.pellets + ' pellets drawn)', same === L.pairs.length - missing && same > 100, same);
}
/* 3. raw ids */
reset();
{
    const a = spect(1);
    const b = spect(2);
    a.updateCells(packet([], [{ id: 100, x: 0, y: 0 }, { id: 101, x: 2000, y: 2000 }], []), 0);
    b.updateCells(packet([], [{ id: 100, x: 700, y: 700 }, { id: 555, x: 2000, y: 2000 }], []), 0);
    check('same raw id, different places: two pellets', drawList().filter((c) => c.x < 1000).length === 2);
    check('different raw ids, same pellet: one', drawList().filter((c) => c.x === 2000).length === 1);
}
/* 4. eaten by a cell the spectator does not see: removed (no removal record follows) */
reset();
{
    const sp = spect(1);
    sp.updateCells(packet([], [{ id: 300, x: 50, y: 50 }, { id: 301, x: 80, y: 50 }], []), 0);
    const victim = LM.indexedCells[g.lmUnitCellId(300, 1)];
    sp.updateCells(packet([[999999, 300]], [], []), 0);
    check('eaten victim without a local eater: removed', victim.removed && !LM.indexedCells[g.lmUnitCellId(300, 1)] && drawList().length === 1);
    sp.updateCells(packet([], [{ id: 400, x: 90, y: 90, size: 60, food: false }], []), 0);
    const body = LM.indexedCells[g.lmUnitCellId(400, 1)];
    sp.updateCells(packet([[999998, 400]], [], []), 0);
    check('eaten player cell without a local eater: removed from LM.cells', body.removed && !LM.cells.includes(body));
}
/* 4b. an eat record (removeCell(true)) of a pellet other connections see too */
reset();
{
    const m = mainFood(10, 500, 500, hex(0x40a0f0));
    const t1 = spect(1);
    const t2 = spect(2);
    t1.updateCells(packet([], [{ id: 77, x: 500, y: 500 }, { id: 78, x: 900, y: 900 }], []), 0);
    t2.updateCells(packet([], [{ id: 55, x: 500, y: 500 }], []), 0);
    const at500 = (): number => drawList().filter((c) => c.x === 500 && c.y === 500).length;
    const before = at500();
    m.removeCell(true);
    const eaten = at500();
    t1.updateCells(packet([], [{ id: 77, x: 500, y: 500 }], []), 0);
    const resent = at500();
    vm.runInContext('lmFoodRebuild()', g);
    const rebuilt = at500();
    check('main socket\'s eat of a pellet two tiles see: no tile copy drawn in its place (packet again, list built again)',
        before === 1 && eaten === 0 && resent === 0 && rebuilt === 0, [before, eaten, resent, rebuilt].join());
    t1.updateCells(packet([[999999, 77]], [], []), 0);
    t2.updateCells(packet([[999999, 55]], [], []), 0);
    t1.updateCells(packet([], [{ id: 79, x: 700, y: 300 }], []), 0);
    const l = drawList();
    check('  ... the tiles\' own eats remove their copies; the other pellet and a new one still drawn once each',
        l.length === 2 && l.some((c) => c.x === 900) && l.some((c) => c.x === 700) && !LM.indexedCells[g.lmUnitCellId(77, 1)], l.map((c) => c.x + ',' + c.y).join(' '));
}
/* 5. a spectator disconnect removes only its own cells, from its own index */
reset();
{
    const m = mainFood(1, 0, 0, hex(0x40a0f0));
    const a = spect(1);
    const b = spect(2);
    const cells: PktCell[] = [];
    for (let i = 0; i < 300; i++) cells.push({ id: 10 + i, x: i * 40, y: 0 });
    a.updateCells(packet([], cells.concat([{ id: 5000, x: 9000, y: 9000, size: 80, food: false }]), []), 0);
    b.updateCells(packet([], cells.slice(0, 150).concat([{ id: 6000, x: -9000, y: -9000, size: 80, food: false }]), []), 0);
    const before = drawList().length;
    let keyScans = 0;
    const ic = LM.indexedCells;
    LM.indexedCells = new Proxy(ic, { ownKeys(t) { keyScans++; return Reflect.ownKeys(t); } });
    b.flushCellsData();
    LM.indexedCells = ic;
    const bLeft = Object.keys(ic).filter((k) => ic[k].spectator === 2).length;
    check('spectator disconnect: its cells removed, others kept', bLeft === 0 && !!ic[g.lmUnitCellId(5000, 1)] && !!ic[1] && !m.removed);
    check('spectator disconnect: the pellets it shared stay drawn once', before === 300 && drawList().length === 300, before + '/' + drawList().length);
    check('spectator disconnect: no scan of the world cells', keyScans === 0, keyScans);
    a.connectionGeneration = 2;
    a._lmDropOtherGenerations(2);
    check('new socket generation: the old socket cells dropped (main pellet kept)', !Object.keys(ic).some((k) => ic[k].spectator === 1) && drawList().length === 1 && drawList()[0] === m);
    a.connectionGeneration = 3;
    a.updateCells(packet([], [{ id: 77, x: 5, y: 5 }], []), 0);
    const stale = ic[g.lmUnitCellId(77, 1)];
    a.connectionGeneration = 4;
    a.updateCells(packet([], [{ id: 77, x: 3000, y: 3000 }], []), 0);
    const fresh = ic[g.lmUnitCellId(77, 1)];
    check('packet of a new socket under an old id: a new cell, the old one removed', stale.removed && fresh !== stale && fresh._lmGen === 4 && fresh.x === 3000);
}
/* 6. a spectator's residual d is corrected */
reset();
{
    const m = mainFood(1, 100, 100, hex(0x40a0f0));
    const sp = spect(1);
    Object.assign(LM, { _lmBorderCX: 0, _lmBorderCY: 0, _lmBorderKX: 1, _lmBorderKY: 1, mapOffsetX: 0, mapOffsetY: 0 });
    Object.assign(sp, { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0, _lmKX: 1, _lmKY: 1, _lmSameFrame: false });
    sp.updateCells(packet([], [{ id: 9, x: 70, y: 100 }, { id: 10, x: 470, y: 100 }], []), 0);
    check('pellet seen with a residual 30 off: two pellets until it is corrected', drawList().length === 3, drawList().length);
    sp._lmApplyTransform(1, 1, 30, 0);
    const list = drawList();
    check('offset fixed: placed again, the pellet drawn once', list.length === 2 && list.includes(m), list.length);
}
/* 6a. Rotate Map / orientation flip */
reset();
{
    Object.assign(LM, {
        _lmBorderCX: 0, _lmBorderCY: 0, _lmBorderKX: 1, _lmBorderKY: 1, mapOffsetX: 0, mapOffsetY: 0,
        mapMinX: -1000, mapMaxX: 1000, mapMinY: -1000, mapMaxY: 1000, vector: [[0, 0], [1, 0]], vnr: 0
    });
    LM.translateX = (v) => LM.mapMaxX! - (v - LM.mapMinX!);
    LM.translateY = (v) => v;
    const m1 = mainFood(1, 100, 100, hex(0x40a0f0));
    const m2 = mainFood(2, -100, 300, hex(0x40a0f0));
    const sp = spect(1);
    Object.assign(sp, { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0, _lmKX: 1, _lmKY: 1, _lmSameFrame: false });
    sp.updateCells(packet([], [{ id: 9, x: 100, y: 100 }, { id: 10, x: 100, y: 300 }], []), 0);
    check('before the flip: three pellets, each drawn once', drawList().length === 3, drawList().length);
    g.flipper._retranslateAllOnFlip(false, false, [1, 0]);
    LM.vnr = 1;
    const list = drawList();
    const at = (x: number, y: number): number => list.filter((c) => Math.abs(c.x - x) < 1 && Math.abs(c.y - y) < 1).length;
    check('after the flip: the main pellets moved', m1.x === -100 && m2.x === 100, m1.x + ',' + m2.x);
    check('after the flip: every pellet drawn once where it now is', list.length === 3 && at(-100, 100) === 1 && at(100, 300) === 1 && at(-100, 300) === 1,
        list.map((c) => c.x + ',' + c.y + '/' + (c.spectator || 0)).join(' '));
    const mover = { id: 77, x: 50, y: 50, targetX: 50, targetY: 50, startX: 50, startY: 50, _lmVX: 0.5, _lmVY: 0.2 };
    const dying = { id: 78, x: 60, y: 60, targetX: 60, targetY: 60, startX: 60, startY: 60, _lmVX: 0.5, _lmVY: 0.2 };
    LM.indexedCells[77] = mover as unknown as FmCell;
    LM.removedCells.push(dying as unknown as FmCell);
    g.flipper._retranslateAllOnFlip(true, false, [0, 0]);
    check('flip: the velocity of a moving cell changes sign with x, not with y (live cell, removed cell)',
        mover._lmVX === -0.5 && mover._lmVY === 0.2 && dying._lmVX === -0.5 && dying._lmVY === 0.2, [mover._lmVX, mover._lmVY, dying._lmVX, dying._lmVY]);
    const jel = {
        id: 79, x: 200, y: 50, targetX: 200, targetY: 50, startX: 200, startY: 50, _lmJellyCX: 200, _lmJellyCY: 50,
        points: [{ x: 230, y: 50, rl: 30 }, { x: 200, y: 80, rl: 30 }, { x: 170, y: 50, rl: 30 }]
    };
    LM.indexedCells[79] = jel as unknown as FmCell;
    g.flipper._lmTrail = [{ x: 100, y: 10 }, { x: 150, y: 20 }];
    g.flipper._retranslateAllOnFlip(false, false, [1, 0]);
    check('flip: a jelly cell\'s perimeter points and the centre of its last step move with it (x only)',
        jel.x === -200 && jel.points.map((p) => p.x + ',' + p.y).join(' ') === '-230,50 -200,80 -170,50' && jel._lmJellyCX === -200 && jel._lmJellyCY === 50,
        jel.points.map((p) => p.x + ',' + p.y).join(' ') + ' / ' + jel._lmJellyCX);
    check('flip: the minimap trail moves with the map', g.flipper._lmTrail.map((p) => p.x + ',' + p.y).join(' ') === '-100,10 -150,20', JSON.stringify(g.flipper._lmTrail));
    delete g.flipper._lmTrail;
    delete LM.translateX; delete LM.translateY; LM.vector = null; LM.vnr = 0;
}
/* 6b. unverified spectator */
reset();
{
    const m = mainFood(1, 100, 100, hex(0x40a0f0));
    const sp = spect(1);
    sp._testFeed = false;
    sp.updateCells(packet([], [{ id: 9, x: 100, y: 100 }, { id: 10, x: 900, y: 100 }], []), 0);
    let list = drawList();
    check('unverified spectator: its pellets are not drawn', list.length === 1 && list[0] === m, list.length);
    sp._testFeed = true;
    list = drawList();
    check('verified: its pellets join at once, the shared one drawn once', list.length === 2 && list.includes(m), list.length);
    sp._testFeed = false;
    list = drawList();
    check('conflicted: its pellets leave the list', list.length === 1 && list[0] === m, list.length);
}
/* 6c. main ClearAll / respawn flush */
for (const arg of [false, true]) {
    reset();
    const m = mainFood(1, 100, 100, hex(0x40a0f0));
    const sp = spect(1);
    const unit = spect(2);
    unit.player = true;
    unit.active = true;
    unit.playerCellIDs = [unit.newID(7000)];
    const cells: PktCell[] = [];
    for (let i = 0; i < 200; i++) cells.push({ id: 10 + i, x: 1000 + i * 40, y: 0 });
    sp.updateCells(packet([], cells.concat([{ id: 5000, x: 9000, y: 9000, size: 80, food: false, name: 'P' },
        { id: 5001, x: 8000, y: 8000, size: 100, food: false, virus: true }]), []), 0);
    unit.updateCells(packet([], [{ id: 7000, x: 3000, y: 3000, size: 60, food: false }, { id: 7001, x: 1000, y: 0 }], []), 0);
    check('flush(' + arg + '): before, every pellet drawn once', drawList().length === 201, drawList().length);
    LM.flushCellsData(arg);
    let list = drawList();
    check('flush(' + arg + '): the spectator pellets stay drawn, the main pellet goes', list.length === 200 && list.every((c) => !!c.spectator && c.spectator > 0) && LM.food.length === 0 && !list.includes(m), list.length);
    const pl = LM.cells.find((c) => c.spectator === 1 && !c.isVirus);
    check('flush(' + arg + '): the spectator player keeps its name, its virus stays', !!pl && pl.targetNick === 'P' && LM.viruses.length === 1 && LM.viruses[0].spectator === 1, pl && pl.targetNick);
    check('flush(' + arg + '): the multibox unit keeps its own cell', LM.playerCellsMulti.length === 1 && LM.playerCellsMulti[0].spectator === 2 && LM.cells.includes(LM.playerCellsMulti[0]));
    check('flush(' + arg + '): no main socket cell is left', !LM.indexedCells[1] && Object.keys(LM.indexedCells).every((k) => !!LM.indexedCells[k].spectator && (LM.indexedCells[k].spectator as number) > 0));
    mainFood(1, 100, 100, hex(0x40a0f0));
    sp.updateCells(packet([], [{ id: 5000, x: 9010, y: 9000, size: 80, food: false }], []), 0);
    list = drawList();
    check('flush(' + arg + '): the main pellet back, each pellet drawn once', list.length === 201 && list.filter((c) => !c.spectator).length === 1, list.length);
    sp.updateCells(packet([], [], cells.map((c) => c.id)), 0);
    check('flush(' + arg + '): the kept pellets still leave with their removal records', drawList().length === 2, drawList().length);
}
/* 6d. rebuild */
reset();
{
    const m = mainFood(1, 100, 100, hex(0x40a0f0));
    const a = spect(1);
    const b = spect(2);
    b._testFeed = false;
    a.updateCells(packet([], [{ id: 5, x: 100, y: 100 }], []), 0);
    b.updateCells(packet([], [{ id: 6, x: 103, y: 100 }, { id: 7, x: 900, y: 900 }], []), 0);
    check('rebuild: before, only the verified pellets', drawList().length === 1 && drawList()[0] === m);
    vm.runInContext('LM.food = lmIdxClear(LM.food, "_foodIdx"); lmFoodRebuild();', g);
    drawList();
    let list = drawList();
    check('rebuild: no unverified pellet drawn', list.length === 1 && list[0].spectator === 1, list.map((c) => (c.spectator || 0) + '@' + c.x).join(' '));
    b._testFeed = true;
    list = drawList();
    check('rebuild: verified later, its pellets join', list.length === 2 && list.filter((c) => c.spectator === 2).length === 1, list.length);
}
/* 6e. live capture, residual +-2 */
{
    const L = JSON.parse(read(path.join(__dirname, 'lib', 'fullmap-food-live.json'))) as LiveFoodFix;
    const M = L.main;
    const conv: Record<number, { c: LiveFoodFix['conns'][number]; fx: (x: number) => number; fy: (y: number) => number }> = {};
    for (const c of L.conns) {
        const w = c.maxX - c.minX;
        const h = c.maxY - c.minY;
        const r = c.n === 2 ? 2 : c.n === 4 ? -2 : 0;
        conv[c.n] = {
            c, fx: (x) => r + M.minX + (c.o[0] > 0 ? (x - c.minX) / w : (c.maxX - x) / w) * M.w,
            fy: (y) => M.minY + (c.o[1] > 0 ? (y - c.minY) / h : (c.maxY - y) / h) * M.h
        };
    }
    const load = (order: number[], firstLeaves?: boolean): number => {
        reset();
        const sps: Record<number, FmSpect> = {};
        for (const n of order) {
            const c = conv[n].c;
            const sp = sps[n] = spect(n);
            sp.getX = conv[n].fx; sp.getY = conv[n].fy;
            sp.updateCells(packet([], c.food.map((p, i) => ({ id: 10 + i, x: p[0], y: p[1], size: p[2] })), []), 0);
            if (firstLeaves && n === order[1]) sps[order[0]].updateCells(packet([], [], conv[order[0]].c.food.map((_p, i) => 10 + i)), 0);
        }
        return stats().pellets;
    };
    for (const o of [[2, 3, 4], [4, 3, 2]]) {
        const a = load(o, true);
        const b = load(o.slice(1));
        check('live capture, residual 2: ' + o[0] + ' leaves after ' + o[1] + ', then ' + o[2] + ': each pellet once (' + a + ' drawn, ' + b + ' without ' + o[0] + ')', a === b, a + '/' + b);
    }
}
/* 6f. Rotate Map scale */
reset();
{
    Object.assign(LM, {
        _lmBorderCX: 0, _lmBorderCY: 0, _lmBorderKX: 1, _lmBorderKY: 1, mapOffsetX: 0, mapOffsetY: 0,
        mapMinX: -7071, mapMaxX: 7071, mapMinY: -7071, mapMaxY: 7071, vector: [[0, 0], [1, 0]], vnr: 0
    });
    LM.translateX = (v) => LM.mapMaxX! - (v - LM.mapMinX!);
    LM.translateY = (v) => v;
    let s = 7;
    const rnd = (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 300; i++) mainFood(i + 1, Math.floor(rnd() * 6000), Math.floor(rnd() * 6000), hex(0x40a0f0));
    const sps = [1, 2, 3].map((n) => Object.assign(spect(n), { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0, _lmKX: 1, _lmKY: 1, _lmSameFrame: false }));
    sps.forEach((sp, k) => {
        const v: PktCell[] = [];
        for (let i = 0; i < 400; i++) v.push({ id: 10 + i, x: Math.floor(rnd() * 7000) - 3500 + k * 500, y: Math.floor(rnd() * 7000) - 3500 });
        sp.updateCells(packet([], v, []), 0);
    });
    drawList();
    const before = stats();
    vm.runInContext('var __att = 0, __attOrig = _lmFoodAttach; _lmFoodAttach = function (c) { __att++; return __attOrig(c); };', g);
    g.flipper._retranslateAllOnFlip(false, false, [1, 0]);
    LM.vnr = 1;
    drawList();
    const n1 = vm.runInContext('__att', g) as number;
    vm.runInContext('__att = 0', g);
    drawList();
    const n2 = vm.runInContext('__att', g) as number;
    vm.runInContext('_lmFoodAttach = __attOrig', g);
    const after = stats();
    check('flip: every observation placed once (' + n1 + ' of ' + before.observations + '), none in the frame after', n1 === before.observations && n2 === 0, n1 + '/' + n2);
    check('flip: as many pellets as before', after.pellets === before.pellets && after.observations === before.observations, before.pellets + '/' + after.pellets);
    delete LM.translateX; delete LM.translateY; LM.vector = null; LM.vnr = 0;
}
/* 6g. Rotate Map while a Full Map tile reconnects */
reset();
{
    Object.assign(LM, {
        _lmBorderCX: 0, _lmBorderCY: 0, _lmBorderKX: 1, _lmBorderKY: 1, mapOffsetX: 0, mapOffsetY: 0, mapOffsetFixed: true, ghostCells: [],
        mapMinX: -7071, mapMaxX: 7071, mapMinY: -7071, mapMaxY: 7071, vector: [[0, 0], [1, 0]], vnr: 0
    });
    LM.translateX = (v) => LM.mapMaxX! - (v - LM.mapMinX!);
    LM.translateY = (v) => v;
    const m = mainFood(1, 1000, 500, hex(0x40a0f0));
    const t1 = Object.assign(spect(1), { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0, _lmKX: 1, _lmKY: 1, _lmSameFrame: false });
    t1.updateCells(packet([], [{ id: 9, x: 1000, y: 500 }, { id: 10, x: 1500, y: 500 }], []), 0);
    const t2 = spect(2);
    delete t2._lmFeedOk;
    t2.resetConnectionState();
    t2.connectionGeneration = 2;
    t2.updateCells(packet([], [{ id: 20, x: 1000, y: 500 }, { id: 21, x: 2500, y: -3000 }, { id: 22, x: -4000, y: 1200 }], []), 0);
    const pellets = [20, 21, 22].map((id) => LM.indexedCells[id + 2 * 4294967296]);
    const n0 = drawList().length;
    g.flipper._retranslateAllOnFlip(false, false, [1, 0]);
    LM.vnr = 1;
    drawList();
    t2.setMapOffset(-7071, -7071, 7071, 7071);
    t2.setOrientation(1, 1);
    const list = drawList();
    const at = (x: number, y: number): number => list.filter((c) => Math.abs(c.x - x) < 1 && Math.abs(c.y - y) < 1).length;
    check('Rotate Map while a tile reconnects: before its border its pellets are not drawn (it does not feed the list)', n0 === 2, n0);
    check('  ... after its border: each of its pellets drawn once where it is under the flip (drawn and listed place agree)',
        list.length === 4 && at(-1000, 500) === 1 && at(-1500, 500) === 1 && at(-2500, -3000) === 1 && at(4000, 1200) === 1 &&
        pellets.every((c) => Math.abs(c.x - c.targetX) < 1 && Math.abs(c.x - t2.getX(c._lmRawX!)) < 1e-6),
        list.map((c) => Math.round(c.x) + ',' + c.y + '/' + (c.spectator || 0)).join(' ') + ' | ' + pellets.map((c) => Math.round(c.x) + '~' + Math.round(c.targetX)).join(' '));
    check('  ... the main pellet moved with the map, still the drawn copy of its pellet', m.x === -1000 && list.includes(m));
    delete LM.translateX; delete LM.translateY; LM.vector = null; LM.vnr = 0; LM.mapOffsetFixed = false;
}
/* 6h. Rotate Map: LM.food's box */
reset();
{
    const a = src.indexOf('        calMinMax() {');
    const b = src.indexOf('        drawFood() {', a);
    vm.runInContext('this.dr6h = { ' + src.slice(a, b).trim().replace(/,$/, '') + ' };', g);
    Object.assign(LM, {
        _lmBorderCX: 0, _lmBorderCY: 0, _lmBorderKX: 1, _lmBorderKY: 1, mapOffsetX: 0, mapOffsetY: 0,
        mapMinX: -7000, mapMaxX: 7000, mapMinY: -7000, mapMaxY: 7000, vector: [[0, 0], [1, 0]], vnr: 0
    });
    LM.translateX = (v) => LM.mapMaxX! - (v - LM.mapMinX!);
    LM.translateY = (v) => v;
    let id = 1;
    for (let x = 2000; x <= 4000; x += 100) for (let y = -500; y <= 500; y += 100) mainFood(id++, x, y);
    LM.viewXTrue = 3000; LM.viewYTrue = 0;
    LM.camMinX = LM.camMinY = LM.camMaxX = LM.camMaxY = NaN;
    g.dr6h!.calMinMax();
    const pre = [LM.srvViewMinX!, LM.srvViewMaxX!];
    const rev = vm.runInContext('_lmFoodBox.rev', g);
    g.flipper._retranslateAllOnFlip(false, false, [1, 0]);
    LM.vnr = 1;
    g.dr6h!.calMinMax();
    check('Rotate Map: the main server view is made from where the pellets are now (not grown from the pre-flip place), the GPU food copy made again',
        pre[0] > 1900 && pre[1] < 4100 && LM.srvViewMinX! < -4000 && LM.srvViewMaxX! < -1900 && vm.runInContext('_lmFoodBox.rev', g) !== rev,
        pre.join('..') + ' -> ' + LM.srvViewMinX + '..' + LM.srvViewMaxX);
    delete LM.translateX; delete LM.translateY; LM.vector = null; LM.vnr = 0;
    LM.viewXTrue = LM.viewYTrue = undefined;
    Object.assign(LM, { srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN });
    delete g.dr6h;
}
/* 6i. #113 center -> follow #1: source-specific departure and food bounds */
reset();
{
    const old = mainFood(8101, -100, -100);
    const overlap = mainFood(8102, 100, 100);
    const tile = spect(1);
    tile.updateCells(packet([], [{ id: 8101, x: -100, y: -100 }], []), 0);
    const aux = LM.foodMulti.find(c => c.spectator === 1 && c.x === -100 && c.y === -100);
    check('113: auxiliary copy exists', !!aux);
    check('113: initial physical pellets deduplicated', drawList().length === 2);

    old.removeCell(false);
    const next = mainFood(8103, 4200, 3800);
    let list = drawList();
    check('113: departing main observation gone',
        old.removed && LM.indexedCells[8101] === undefined && !LM.food.includes(old) && !list.includes(old));
    check('113: overlap observation retained', LM.indexedCells[8102] === overlap && list.includes(overlap));
    check('113: independent tile still draws its own observation', !!aux && !aux.removed && list.includes(aux));
    check('113: new viewport pellet drawn', list.includes(next));
    check('113: departure never marks the other copy eaten', !!aux && !aux._lmFoodEaten);

    overlap.removeCell(false);
    list = drawList();
    check('113: only new main pellet and independent tile remain',
        LM.food.length === 1 && LM.food[0] === next && list.length === 2 && !!aux && list.includes(aux) && list.includes(next));
    check('113: list ownership intact after swap removal', LM.food.every((c, i) => c._foodIdx === i));
}
/* 6j. #113 ClearAll must synchronously retire coverage, before rendering */
reset();
{
    const a = src.indexOf('        calMinMax() {');
    const b = src.indexOf('        drawFood() {', a);
    if (a < 0 || b <= a) throw new Error('calMinMax not found');
    vm.runInContext('this.dr113 = {' + src.slice(a, b).trim().replace(/,$/, '') + '};', g);
    Object.assign(LM, { viewXTrue: 0, viewYTrue: 0, camMinX: NaN, camMinY: NaN, camMaxX: NaN, camMaxY: NaN });
    const center = mainFood(8201, -500, -500);
    mainFood(8202, 500, 500);
    g.dr113!.calMinMax();
    const before = vm.runInContext('_lmFoodBox.rev', g) as number;
    check('113: initial coverage finite', Number.isFinite(LM.srvViewMinX));

    const tile = spect(1);
    tile.updateCells(packet([], [{ id: 8203, x: -2000, y: -2000 }], []), 0);
    const aux = LM.foodMulti.find(c => c.spectator === 1);

    LM.flushCellsData(false);
    check('113: coverage retired before calMinMax',
        [LM.srvViewMinX, LM.srvViewMinY, LM.srvViewMaxX, LM.srvViewMaxY].every(Number.isNaN));
    check('113: previous cache discarded synchronously',
        (vm.runInContext('_lmFoodBox.arr === null && !_lmFoodBox.ok', g) as boolean) && (vm.runInContext('_lmFoodBox.rev', g) as number) > before);
    check('113: main food gone, independent tile retained',
        LM.food.length === 0 && !drawList().includes(center) && !!aux && drawList().includes(aux));

    mainFood(8211, 4200, 3700);
    mainFood(8212, 4600, 4100);
    LM.viewXTrue = 4400;
    LM.viewYTrue = 3900;
    g.dr113!.calMinMax();
    check('113: new bounds do not union center and new view',
        LM.srvViewMinX! > 4100 && LM.srvViewMaxX! < 4700 && LM.srvViewMinY! > 3600 && LM.srvViewMaxY! < 4200);
    delete g.dr113;
    LM.viewXTrue = LM.viewYTrue = undefined;
    Object.assign(LM, { srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN });
}
/* 6b (named cells colours). */
reset();
{
    const sp = spect(1);
    LM.cellcolors = Object.create(null) as Record<string, string>;
    LM.cellcolors.Bob = '#123456';
    g.application.teamPlayers = [{ nick: 'Mate', color: '#ffffff' }, { nick: 'Sent', color: '#3366ff', _lmColorSent: true }];
    g.profiles[0] = { color: '#ff00ff' };
    g.application.selectedProfile = 0;
    g.defaultmapsettings.myCustomColor = true;
    sp.playerCellIDs = [sp.newID(24)];
    sp.active = true;
    sp.updateCells(packet([], [{ id: 20, x: 100, y: 100, size: 60, food: false, name: 'Bob', color: 0x00c800 },
        { id: 21, x: 300, y: 100, size: 60, food: false, name: 'Mate', color: 0xc80000 },
        { id: 22, x: 500, y: 100, size: 60, food: false, name: 'Sent', color: 0xc80000 },
        { id: 23, x: 700, y: 100, size: 60, food: false, name: 'New', color: 0x0000c8 },
        { id: 24, x: 900, y: 100, size: 60, food: false, name: 'Me', color: 0x00c8c8 }], []), 0);
    const col = (raw: number): string => { const c = LM.cells.find((x) => x._lmRawId === raw); return c ? c.color : 'none'; };
    check('spectator: a nick seen before keeps that colour', col(20) === '#123456', col(20));
    check('spectator: a teammate that sent no colour keeps the server colour', col(21) === hex(0xc80000), col(21));
    check('spectator: a teammate that sent a colour is drawn in it', col(22) === '#3366ff', col(22));
    check('spectator: a new nick keeps its server colour and is remembered with it', col(23) === hex(0x0000c8) && LM.cellcolors.New === hex(0x0000c8), [col(23), LM.cellcolors.New]);
    check('spectator: own cell in the profile colour, not remembered as the nick colour', col(24) === '#ff00ff' && !LM.cellcolors.Me, [col(24), LM.cellcolors.Me]);
    reset();
    LM.gameMode = ':teams';
    const st = spect(2);
    st.playerCellIDs = [st.newID(34)];
    st.active = true;
    g.application.teamPlayers = [{ nick: 'Sent', color: '#3366ff', _lmColorSent: true }];
    st.updateCells(packet([], [{ id: 30, x: 100, y: 100, size: 60, food: false, name: 'Bob', color: 0x0000ff },
        { id: 31, x: 300, y: 100, size: 60, food: false, name: 'Sent', color: 0x00ff00 },
        { id: 34, x: 500, y: 100, size: 60, food: false, name: 'Me', color: 0xff0000 }], []), 0);
    check('Teams: a nick seen in another colour keeps its team colour', col(30) === hex(0x0000ff) && LM.cellcolors.Bob === '#123456', [col(30), LM.cellcolors.Bob]);
    check('Teams: a teammate that sent a colour keeps the server team colour', col(31) === hex(0x00ff00), col(31));
    check('Teams: the own cell of the unit keeps its team colour', col(34) === hex(0xff0000), col(34));
    LM.gameMode = ':ffa';
    g.application.teamPlayers = [];
    g.defaultmapsettings.myCustomColor = false;
    reset();
    const sl = spect(3);
    const rec = (id: number, rgb: number[] | null, name: string | null): Buffer => {
        const h = Buffer.alloc(16); h.writeUInt32LE(id, 0); h.writeInt32LE(500, 4); h.writeInt32LE(500, 8); h.writeUInt16LE(120, 12);
        h.writeUInt8(128 | (rgb ? 2 : 0) | (name ? 8 : 0), 14); h.writeUInt8(0, 15);
        return Buffer.concat([Buffer.from([0, 0]), h, rgb ? Buffer.from(rgb) : Buffer.alloc(0), name ? Buffer.from(name + '\0', 'latin1') : Buffer.alloc(0), Buffer.from([0, 0, 0, 0, 0, 0])]);
    };
    sl.updateCells(rec(40, null, null), 0);
    sl.updateCells(rec(40, [255, 0, 0], 'Late'), 0);
    check('spectator: a colour sent after the first record is applied', col(40) === LM.rgb2Hex(229, 0, 0), col(40));
    sl.updateCells(rec(43, [255, 0, 0], 'X'), 0);
    sl.updateCells(rec(43, null, null), 0);
    check('spectator: a later record without a colour keeps the known colour', col(43) === LM.rgb2Hex(229, 0, 0), col(43));
    LM.cellcolors = Object.create(null) as Record<string, string>;
    LM.cellcolors.Known = '#abcdef';
    sl.updateCells(rec(41, null, 'Known'), 0);
    sl.updateCells(rec(41, [0, 255, 0], null), 0);
    check('spectator: a later colour without the name takes the nick colour of the name it has', col(41) === '#abcdef', col(41));
    vm.runInContext('_lmMbLookSet({ spectator: 3, _lmGen: 1, _lmRawColor: "' + LM.rgb2Hex(0, 0, 229) + '", _lmServerColor: "#0000ff", _lmSrvName: "Seen", color: "#fedcba", _lmMbLookT: 1 })', g);
    LM.gameMode = ':party';
    sl.updateCells(rec(42, null, 'Seen'), 0);
    sl.updateCells(rec(42, [0, 0, 255], null), 0);
    check('spectator: a later colour without the name takes the shared look of the name it has', col(42) === '#fedcba', col(42));
    LM.gameMode = ':ffa';
    const views = (sp: FmSpect): void => {
        const now = Date.now();
        Object.assign(LM, { srvViewMinX: -1e5, srvViewMinY: -1e5, srvViewMaxX: 1e5, srvViewMaxY: 1e5, _lmLastWorldUpdate: now });
        sp.time = now;
        sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -1e5; out[2] = out[3] = 1e5; return out; };
    };
    const byRaw = (sp: FmSpect, raw: number): FmCell => LM.cells.find((x) => x.spectator === sp.number && x._lmRawId === raw)!;
    reset();
    LM.gameMode = ':party';
    const tp = spect(1);
    views(tp);
    tp.updateCells(packet([], [{ id: 70, x: 500, y: 100, size: 60, food: false, name: 'Pia', color: 0xee00ee },
        { id: 71, x: 3000, y: 100, size: 60, food: false, name: 'Pia', color: 0xee00ee }], []), 0);
    const tc = byRaw(tp, 70);
    const ts = byRaw(tp, 71);
    const mc = {
        id: 9070, spectator: false, x: tc.x, y: tc.y, size: 60, targetSize: 60, color: '#0000ee', _lmRawColor: '#0000ee', _lmSrvName: 'Pia', _lmMbLookT: 1,
        isFood: false, isVirus: false, isPlayerCell: false
    };
    (vm.runInContext('lmMbShareLook', g) as (a: FmCell, b: typeof mc) => void)(tc, mc);
    check('a tile copy takes the main copy\'s colour: the tile\'s other piece of that player too', tc.color === '#0000ee' && ts.color === '#0000ee', [tc.color, ts.color]);
    tp.updateCells(packet([], [{ id: 72, x: 4000, y: 100, size: 50, food: false, name: 'Pia', color: 0xee00ee }], []), 0);
    check('... and its next split piece on the tile', byRaw(tp, 72).color === '#0000ee', byRaw(tp, 72).color);
    LM.gameMode = ':ffa';
    reset();
    const tz = spect(2);
    vm.runInContext('_lmMbLookSet({ spectator: 2, _lmGen: 1, _lmRawColor: "' + hex(0x00c800) + '", _lmServerColor: "#00c800", _lmSrvName: "Zed", color: "#0f0f0f", _lmMbLookT: 0 })', g);
    tz.updateCells(packet([], [{ id: 80, x: 500, y: 100, size: 60, food: false, name: 'Zed', color: 0x00c800 }], []), 0);
    tz.updateCells(packet([], [{ id: 81, x: 900, y: 100, size: 50, food: false, name: 'Zed', color: 0x00c800 }], []), 0);
    check('spectator: a player with a shared look, its first and later pieces in it', byRaw(tz, 80).color === '#0f0f0f' && byRaw(tz, 81).color === '#0f0f0f', [byRaw(tz, 80).color, byRaw(tz, 81).color]);
    reset();
    LM.cellcolors = Object.create(null) as Record<string, string>;
    LM.cellcolors.Rex = '#111111';
    LM.cellcolors.Ray = '#222222';
    const tq = spect(3);
    tq.integrity = false;
    tq.updateCells(packet([], [{ id: 90, x: 500, y: 100, size: 60, food: false, name: 'Rex', color: 0xc80000, p6: true },
        { id: 91, x: 900, y: 100, size: 60, food: false, name: 'Ray', color: 0xc80001, p6: true }], []), 0);
    tq.updateCells(packet([], [{ id: 92, x: 1100, y: 100, size: 50, food: false, color: 0xc80001, p6: true }], []), 0);
    check('private server, spectator: a nameless piece takes the colour of the one player of its exact server colour', byRaw(tq, 92).color === '#222222', byRaw(tq, 92).color);
    check('spectator: the exact server RGB is kept beside the shown colour', byRaw(tq, 92)._lmServerColor === '#c80001' && byRaw(tq, 92)._lmRawColor === hex(0xc80001), byRaw(tq, 92)._lmServerColor);
    tq.updateCells(packet([], [{ id: 93, x: 1900, y: 100, size: 60, food: false, name: 'Rob', color: 0xc80001, p6: true }], []), 0);
    tq.updateCells(packet([], [{ id: 94, x: 2500, y: 100, size: 50, food: false, color: 0xc80001, p6: true }], []), 0);
    check('private server, spectator: two players of that server colour, a nameless piece takes neither', byRaw(tq, 94).color === hex(0xc80001), byRaw(tq, 94).color);
    tq.connectionGeneration = 2;
    tq.updateCells(packet([], [{ id: 95, x: 3000, y: 100, size: 50, food: false, color: 0xc80000, p6: true }], []), 0);
    check('spectator reconnect: a new socket generation takes no colour from the old one', byRaw(tq, 95).color === hex(0xc80000) && !vm.runInContext('lmMbLookOf(3, 2, "#c80000", "Rex") || lmMbLookOf(3, 2, "' + hex(0xc80000) + '", "Rex")', g), byRaw(tq, 95).color);
    reset();
    LM.cellcolors = Object.create(null) as Record<string, string>;
    LM.cellcolors.Bob = '#333333';
    const ta = spect(4);
    ta.updateCells(packet([], [{ id: 96, x: 500, y: 100, size: 60, food: false, color: 0x0000ee }], []), 0);
    ta.updateCells(packet([], [{ id: 97, x: 900, y: 100, size: 60, food: false, name: 'Bob', color: 0x0000ee }], []), 0);
    ta.updateCells(packet([], [{ id: 98, x: 1500, y: 100, size: 50, food: false, color: 0x0000ee }], []), 0);
    check('agar.io, spectator: a nameless player\'s pieces keep their colour beside a named player of that server colour', byRaw(ta, 96).color === hex(0x0000ee) && byRaw(ta, 98).color === hex(0x0000ee) && byRaw(ta, 97).color === '#333333', [byRaw(ta, 96).color, byRaw(ta, 98).color, byRaw(ta, 97).color]);
    ta.updateCells(rec(96, null, 'Bob'), 0);
    check('spectator: a nameless piece whose name comes later (no colour) takes its player\'s colour', byRaw(ta, 96).color === '#333333', byRaw(ta, 96).color);
    {
        const p96 = byRaw(ta, 96);
        const e = p96._lmMbLookE!;
        const p97 = byRaw(ta, 97);
        const n0 = e.l.length;
        p97.removeCell();
        const gone = e.l.indexOf(p97) < 0 && e.l.length === n0 - 1;
        const other = { c: '#010101', t: 1, f: false, l: null as FmCell[] | null, ln: 8, k: 'x', n: '' };
        const apply = vm.runInContext('lmMbApplyLook', g) as (cell: FmCell, entry: typeof other) => void;
        apply(p96, other); apply(p96, e); apply(p96, other); apply(p96, e);
        check('a look\'s list: a removed piece leaves it, a piece moved back and forth is on it once', gone && e.l.filter((x) => x === p96).length === 1 && other.l!.indexOf(p96) < 0, [gone, e.l.length, other.l!.length]);
    }
    reset();
    {
        const tn = spect(5);
        views(tn);
        tn.updateCells(packet([], [{ id: 110, x: 500, y: 100, size: 60, food: false, color: 0xee00ee },
            { id: 111, x: 3500, y: 100, size: 60, food: false, color: 0xee00ee }], []), 0);
        const na = byRaw(tn, 110);
        const nb = byRaw(tn, 111);
        const mn = {
            id: 9110, spectator: false, _lmGen: 0, x: na.x, y: na.y, size: 60, targetSize: 60, color: '#0000ee', _lmRawColor: '#0000ee', _lmMbLookT: 1,
            isFood: false, isVirus: false, isPlayerCell: false
        };
        (vm.runInContext('lmMbShareLook', g) as (a: FmCell, b: typeof mn) => void)(na, mn);
        tn.updateCells(packet([], [{ id: 112, x: 650, y: 100, size: 40, food: false, color: 0xee00ee }, { id: 113, x: 3650, y: 100, size: 40, food: false, color: 0xee00ee }], []), 0);
        check('two nameless players of one server colour on a tile: the shared look reaches only the matched one and its split piece',
            na.color === '#0000ee' && byRaw(tn, 112).color === '#0000ee' && nb.color === hex(0xee00ee) && byRaw(tn, 113).color === hex(0xee00ee),
            [na.color, byRaw(tn, 112).color, nb.color, byRaw(tn, 113).color]);
    }
    ['srvViewMinX', 'srvViewMinY', 'srvViewMaxX', 'srvViewMaxY', '_lmLastWorldUpdate'].forEach((k) => { delete (LM as unknown as Record<string, unknown>)[k]; });
    reset();
    LM.gameMode = ':teams';
    g.defaultmapsettings.oneColoredSpectator = true;
    const so = spect(4);
    so.playerCellIDs = [so.newID(54)];
    so.active = true;
    so.updateCells(packet([], [{ id: 54, x: 500, y: 100, size: 60, food: false, name: 'Me', color: 0xff0000 }], []), 0);
    check('Teams, one colour for spectator cells: the own cell of the unit in its team colour', col(54) === hex(0xff0000) && so.playerColor === hex(0xff0000), [col(54), so.playerColor]);
    LM.gameMode = ':ffa';
    reset();
    LM.cellcolors = Object.create(null) as Record<string, string>;
    g.profiles[0] = { color: '#ff00ff' };
    g.application.selectedProfile = 0;
    g.defaultmapsettings.myCustomColor = true;
    const s1 = spect(5);
    s1.playerCellIDs = [s1.newID(64)];
    s1.active = true;
    s1.updateCells(packet([], [{ id: 60, x: 100, y: 100, size: 60, food: false, name: 'Foe', color: 0x00c800 },
        { id: 61, x: 300, y: 100, size: 60, food: false, color: 0xc80000 },
        { id: 62, x: 500, y: 100, size: 100, food: false, virus: true, color: 0x33ff33 },
        { id: 64, x: 700, y: 100, size: 60, food: false, name: 'Me', color: 0x00c8c8 }], []), 0);
    check('simplified cell colours on: another player\'s cell keeps its server colour (and is remembered with it)', col(60) === hex(0x00c800) && LM.cellcolors.Foe === hex(0x00c800), [col(60), LM.cellcolors.Foe]);
    check('simplified cell colours on: an unnamed cell keeps its server colour', col(61) === hex(0xc80000), col(61));
    check('simplified cell colours on: a virus keeps its colour', col(62) === hex(0x33ff33), col(62));
    check('simplified cell colours on: the unit\'s own cell keeps the profile colour', col(64) === '#ff00ff', col(64));
    s1.updateCells(packet([], [{ id: 61, x: 300, y: 100, size: 60, food: false, color: 0x0000c8 }], []), 0);
    check('simplified cell colours on: a later server colour is applied as it is', col(61) === hex(0x0000c8), col(61));
    g.defaultmapsettings.myCustomColor = false;
    g.defaultmapsettings.oneColoredSpectator = false;
}

/* 7. Canvas2D and Expanding Land WebGL draw the same list */
reset();
{
    mainFood(1, 0, 0, hex(0x40a0f0));
    const sp = spect(1);
    sp.updateCells(packet([], [{ id: 2, x: 0, y: 0 }, { id: 3, x: 50, y: 0 }], []), 0);
    const R = g.renderer;
    R.got = []; R._el = false; R.drawFood();
    R._el = true; R.drawFood();
    const want = drawList();
    check('Canvas2D and WebGL food passes get the same list (one per pellet)', R.got.length === 2 && R.got[0][0] === 'canvas' && R.got[1][0] === 'webgl' && R.got[0][1] === want && R.got[1][1] === want && want.length === 2);
}
/* 8. cost */
reset();
{
    let s = 99;
    const rnd = (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pel: Array<{ x: number; y: number; color: number }> = [];
    for (let i = 0; i < 4000; i++) pel.push({ x: Math.floor(rnd() * 7000), y: Math.floor(rnd() * 7000), color: (rnd() * 0xffffff) | 0 });
    for (let i = 0; i < 1500; i++) mainFood(i + 1, pel[i].x, pel[i].y, hex(pel[i].color));
    const sps = [1, 2, 3, 4, 5].map(spect);
    const t0 = process.hrtime.bigint();
    sps.forEach((sp, k) => {
        const view = pel.map((p, i) => Object.assign({ id: 100000 * (k + 1) + i }, p)).filter((p) => p.x >= k * 1200 && p.x <= k * 1200 + 2400);
        sp.updateCells(packet([], view, []), 0);
    });
    const addMs = Number(process.hrtime.bigint() - t0) / 1e6;
    const st = stats();
    let t1 = process.hrtime.bigint();
    for (let f = 0; f < 200; f++) drawList();
    const frameUs = Number(process.hrtime.bigint() - t1) / 1e3 / 200;
    const unique = pel.filter((p, i) => i < 1500 || sps.some((_sp, k) => p.x >= k * 1200 && p.x <= k * 1200 + 2400)).length;
    check('Full Map scale: one entry per pellet (' + st.observations + ' observations, ' + st.pellets + ' pellets drawn, ' + unique + ' pellets)', st.pellets === unique, st.pellets + '/' + unique);
    t1 = process.hrtime.bigint();
    sps.forEach((sp) => sp.flushCellsData());
    const flushMs = Number(process.hrtime.bigint() - t1) / 1e6;
    console.log('info food: ' + (st.observations - 1500) + ' spectator + 1500 main observations -> ' + st.pellets + ' pellets drawn (before: ' + st.observations + ' drawn, ' + (st.observations - 1500) + ' of them as cells); packets ' + addMs.toFixed(1) + ' ms, list per frame ' + frameUs.toFixed(2) + ' us, 5 disconnects ' + flushMs.toFixed(1) + ' ms');
    check('all spectators gone: back to LM.food', drawList() === LM.food && LM.food.length === 1500);
}
/* reused number */
reset();
{
    const gone = (sp: FmSpect): void => { sp.flushCellsData(); sp._lmDropLooks(); g.spects.splice(g.spects.indexOf(sp), 1); };
    const pel = (base: number, n: number, x0: number): PktCell[] => Array.from({ length: n }, (_, i) => ({ id: base + i, x: x0 + i * 40, y: 300 }));
    const a = spect(1);
    a.updateCells(packet([], pel(100, 50, 0), []), 0);
    check('reused number: the first connection\'s 50 pellets drawn', drawList().length === 50, drawList().length);
    gone(a);
    const b = spect(1);
    b._testFeed = false;
    b.updateCells(packet([], pel(200, 50, 0), []), 0);
    b._testFeed = true;
    const l = drawList();
    check('reused number: the new connection\'s 50 pellets from before its verification are drawn (were 0: the old one\'s "fed" was kept)', l.length === 50 && l.every((c) => c.spectator === 1), l.length);
    reset();
    const unit = spect(1);
    unit.updateCells(packet([], pel(300, 5, 5000), []), 0);
    const t1 = spect(2);
    t1.getX = (x) => x + 300; t1.getY = (y) => y;
    t1.updateCells(packet([], pel(400, 40, 0), []), 0);
    drawList();
    gone(t1);
    const t2 = spect(2);
    t2.getX = (x) => x - 300; t2.getY = (y) => y;
    t2.updateCells(packet([], pel(500, 40, 0), []), 0);
    const own = Array.from(g.lmObsOfSource(2));
    const ents = own.map((c) => c._lmFoodEnt);
    drawList();
    const moved = own.filter((c, i) => c._lmFoodEnt !== ents[i]).length;
    check('reused number beside a unit: the new tile\'s 40 pellets are not placed again on the first frame (were 40: the old tile\'s transform was compared)', own.length === 40 && moved === 0, own.length + ' / ' + moved);
    check('reused number beside a unit: 45 pellets drawn', drawList().length === 45, drawList().length);
    vm.runInContext('[2, 12, 0].forEach(function (s) { _lmMbLookSet({ spectator: s, _lmGen: 1, _lmRawColor: "#40a0f0", _lmSrvName: "x", color: "#123456", _lmMbLookT: 1 }); });', g);
    gone(t2);
    const look = (s: number) => vm.runInContext('lmMbLookOf(' + s + ', 1, "#40a0f0", "x")', g);
    check('a closed connection\'s shared colours are forgotten, the others\' kept', !look(2) && !!look(12) && !!look(0));
}
/* a round trip VERIFIED -> CONFLICTED -> VERIFIED */
reset();
{
    const pel = (base: number, n: number, x0: number): PktCell[] => Array.from({ length: n }, (_, i) => ({ id: base + i, x: x0 + i * 40, y: 300 }));
    const sp = spect(3);
    delete sp._lmFeedOk;
    Object.assign(sp, { mapOffsetFixed: true, _lmSameFrame: false, mapOffsetX: 0, mapOffsetY: 0, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0, _lmKX: 1, _lmKY: 1 });
    sp._lmOriSet('VERIFIED');
    sp.updateCells(packet([], pel(700, 50, 0), []), 0);
    const n0 = drawList().length;
    sp._lmOriSet('CONFLICTED');
    sp.updateCells(packet([], pel(800, 30, 3000), []), 0);
    sp._lmOriSet('VERIFIED');
    const n1 = drawList().length;
    check('CONFLICTED and verified again with no frame between: 50 + 30 pellets drawn (were 50)', n0 === 50 && n1 === 80, n0 + ' / ' + n1);
}

/* The Canvas2D food pass (drawCachedFood) */
reset();
{
    const fr = vm.runInContext('({ canvasWidth: 1600, canvasHeight: 900, camX: 0, camY: 0, scale: 1, isLegendWorldMapDeformationVisible: function () { return false; },\n' +
        src.slice(src.indexOf('        drawCachedFood(ctx, food, scale, reset) {'), src.indexOf('        drawCircle(ctx, x, y, radius, color) {')).trim().replace(/,$/, '') + '})', g) as {
        drawCachedFood(ctx: Record<string, unknown>, food: FmCell[], scale: number): void;
    };
    const sp = spect(1);
    sp.getX = (x) => x; sp.getY = (y) => y;
    const cells: PktCell[] = [];
    for (let i = 0; i < 60; i++) for (let j = 0; j < 40; j++) cells.push({ id: 5000 + i * 40 + j, x: -6000 + i * 200, y: -4000 + j * 200 });
    sp.updateCells(packet([], cells, []), 0);
    mainFood(9, 100, 100);
    const list = drawList();
    let reads = 0;
    const drawnAt = (rainbow: boolean): string[] => {
        g.defaultmapsettings.rainbowFood = rainbow;
        const pts: string[] = [];
        const ctx = { save() { }, restore() { }, beginPath() { }, stroke() { }, fill() { }, lineTo() { }, arc() { }, moveTo(x: number, y: number) { pts.push(x + ',' + y); } };
        for (const c of list) {
            const inv = c.invisible;
            Object.defineProperty(c, 'invisible', { configurable: true, get() { reads++; return inv; } });
        }
        reads = 0;
        fr.drawCachedFood(ctx, list, 1);
        const n = reads;
        for (const c of list) { const inv = c.invisible; delete c.invisible; c.invisible = inv; }
        reads = n;
        return pts;
    };
    const want = list.filter((c) => c.x >= -1000 && c.x <= 1000 && c.y >= -650 && c.y <= 650).length;
    for (const rainbow of [false, true]) {
        const pts = drawnAt(rainbow);
        check('Full Map food pass (' + (rainbow ? 'rainbow' : 'one colour') + '): the pellets near the screen drawn, once each', pts.length === want && new Set(pts).size === want, pts.length + ' / ' + want);
        check('Full Map food pass (' + (rainbow ? 'rainbow' : 'one colour') + '): only pellets near the screen read (' + reads + ' of ' + list.length + ')', reads < list.length / 4, reads);
    }
    g.defaultmapsettings.rainbowFood = true;
}

/* Packets cut short on a unit / spectator connection */
{
    Object.assign(g, { DataView, RangeError, TypeError, Error, Uint8Array, ArrayBuffer, Object, Number, String });
    vm.runInContext(read(_lmResolvePath('extras/' + ('buffer.js'))), g);
    g._lz4wasmLoading = true;
    const dmA = src.indexOf('        decompressMessage(message) {\n');
    const dmB = src.indexOf('        /* ── Expanding Land: Handle map resize', dmA);
    LM.decompressMessage = (vm.runInContext('({' + src.slice(dmA, dmB).trim().replace(/,$/, '') + '})', g) as { decompressMessage(m: ArrayBuffer): Buffer }).decompressMessage;
    const ab = (b: Buffer): ArrayBuffer => { const u = new Uint8Array(b); return u.buffer.slice(u.byteOffset, u.byteOffset + u.length); };
    const msg = (op: number, b: Buffer): ArrayBuffer => ab(Buffer.concat([Buffer.from([op]), b]));
    const world = (): FmSpect => {
        reset();
        LM.cellcolors = {};
        const sp = spect(1);
        sp._lmAnchors = [];
        sp.updateCells(packet([], [
            { id: 100, x: 1000, y: 1000, size: 60, name: 'alice', food: false },
            { id: 101, x: 1050, y: 1000, size: 30, name: 'bob', food: false },
            { id: 200, x: 2000, y: 2000 }, { id: 201, x: 2100, y: 2000 }], []), 0);
        sp.time = 1; sp._lmWorldAt = 1;
        return sp;
    };
    const snap = (sp: FmSpect): string => {
        const cells = Object.keys(LM.indexedCells).sort().map((k) => { const c = LM.indexedCells[k]; return [k, c.targetX, c.targetY, c.targetSize, !!c.removed, c.accID, c.targetNick]; });
        return JSON.stringify({
            cells, n: [LM.cells.length, LM.foodMulti.length, LM.removedCells.length, LM.playerCellsMulti.length], food: stats(),
            anchors: sp._lmAnchors!.length, time: sp.time, at: sp._lmWorldAt, colors: LM.cellcolors
        });
    };
    const P = packet([[100, 101]], [{ id: 100, x: 1300, y: 1000, size: 64, name: 'alice', food: false },
        { id: 102, x: 3000, y: 3000, size: 40, name: 'carol', food: false, acc: 777 }, { id: 202, x: 2500, y: 2500 }], [200, 201]);
    let same = 0;
    let bad = 0;
    let errs = 0;
    for (let len = 0; len < P.length; len++) {
        const sp = world();
        const before = snap(sp);
        sp.onmessage({ data: msg(16, P.slice(0, len)) });
        if (snap(sp) === before) same++;
        if (sp._lmBadUpdates === 1) bad++;
        errs += sp._lmDecodeErrors || 0;
    }
    check('every cut of a world update (' + P.length + ' lengths) changes nothing: cells, eats, removals, account ids, food list, anchors, update time, nick colours',
        same === P.length, same + ' / ' + P.length);
    check('each cut counted as a bad update (_lmBadUpdates), none thrown', bad === P.length && errs === 0, bad + ' bad, ' + errs + ' thrown');
    const named: Record<string, number> = {
        'eat list': 6, 'after the eat list': 10, 'after record A': 35,
        'before the account id of C': 60, 'before the removal count': P.length - 10, 'in the removal list': P.length - 4
    };
    for (const k in named) {
        const sp = world();
        const before = snap(sp);
        sp.onmessage({ data: msg(16, P.slice(0, named[k])) });
        check('cut ' + k + ' (' + named[k] + ' bytes): nothing changed', snap(sp) === before);
    }
    {
        const sp = world();
        sp.onmessage({ data: msg(16, P) });
        const A = LM.indexedCells[g.lmUnitCellId(100, 1)];
        const C = LM.indexedCells[g.lmUnitCellId(102, 1)];
        check('the whole update is applied (eat, move, account id, new pellet, removals) and stamps _lmWorldAt',
            !!A && A.targetX === 1300 && !LM.indexedCells[g.lmUnitCellId(101, 1)] && !!C && C.accID === 777 && !!LM.indexedCells[g.lmUnitCellId(202, 1)] &&
            !LM.indexedCells[g.lmUnitCellId(200, 1)] && !LM.indexedCells[g.lmUnitCellId(201, 1)] && sp._lmWorldAt > 1 && sp.time > 1 && !sp._lmBadUpdates);
        const sock: FmSock = { readyState: 1, closes: 0, close() { this.closes++; this.readyState = 2; } };
        sp.socket = sock;
        g.lmSpecMode = 'ingame';
        Object.assign(sp, { isSpectateEnabled: true, isFreeSpectate: true, _openedAt: Date.now() - 5000, _reconnectAttempts: 2 });
        const cut = msg(16, P.slice(0, 35));
        sp.onmessage({ data: cut }); sp.onmessage({ data: cut });
        sp.onmessage({ data: msg(16, packet([], [{ id: 100, x: 1310, y: 1000, size: 64, name: 'alice', food: false }], [])) });
        check('two bad updates then a whole one: kept, the run counter reset, socket left open',
            !!LM.indexedCells[g.lmUnitCellId(100, 1)] && sp._lmBadRun === 0 && sp._lmBadUpdates === 2 && sock.closes === 0);
        let flushes = 0;
        sp.flushCellsData = function () { flushes++; return g.Spect.prototype.flushCellsData.call(this); };
        sp.onmessage({ data: cut }); sp.onmessage({ data: cut });
        const kept = !!LM.indexedCells[g.lmUnitCellId(100, 1)] && sock.closes === 0;
        sp.onmessage({ data: cut }); sp.onmessage({ data: cut });
        check('spectator / Full Map tile, bad updates in a row: the socket closed once, after the third; no local flush, spectate flags not reset',
            kept && sock.closes === 1 && flushes === 0 && sp.socket === sock && !!LM.indexedCells[g.lmUnitCellId(100, 1)] &&
            sp.isSpectateEnabled === true && sp.isFreeSpectate === true && sp._lmBadUpdates === 6,
            sock.closes + ' closes, ' + flushes + ' flushes, ' + sp._lmBadUpdates + ' bad');
        const timers: Array<[() => void, number]> = [];
        const st = g.setTimeout;
        const made: Array<FmSock & { _lwIntegrity?: boolean }> = [];
        g.setTimeout = (f, ms) => { timers.push([f, ms]); return 9; };
        g.createLegendWebSocket = () => { const w: FmSock & { _lwIntegrity?: boolean } = { readyState: 0, closes: 0, _lwIntegrity: true, close() { this.closes++; this.readyState = 2; } }; made.push(w); return w; };
        sock.readyState = 3;
        sp.onclose(sock, sp.connectionGeneration);
        const ic = LM.indexedCells;
        check('renewal: onclose drops the old generation\'s cells and counts the attempt in the reconnect budget (3rd attempt, 4 s backoff)',
            flushes === 1 && !Object.keys(ic).some((k) => ic[k].spectator === 1) && sp.socket === null &&
            sp._reconnectAttempts === 3 && timers.length === 1 && timers[0][1] === 4000, [flushes, sp._reconnectAttempts, timers.map((t) => t[1])].join());
        timers[0][0]();
        check('renewal: the backoff timer opens a new socket of a new generation, the bad run starts again',
            made.length === 1 && sp.socket === made[0] && sp.connectionGeneration === 2 && sp._lmBadRun === 0 && typeof made[0].onclose === 'function');
        sp._openedAt = Date.now() - 70000;
        made[0].readyState = 1;
        for (let k = 0; k < 3; k++) sp.onmessage({ data: cut });
        const renewedLong = made[0].closes === 1;
        made[0].readyState = 3;
        made[0].onclose!();
        check('renewal of a connection open > 60 s: the attempt count still goes up (3 -> 4, 8 s backoff), no reset',
            renewedLong && sp._reconnectAttempts === 4 && timers.length === 2 && timers[1][1] === 8000, [sp._reconnectAttempts, timers.map((t) => t[1])].join());
        timers[1][0]();
        sp._reconnectAttempts = 8; sp._openedAt = Date.now() - 70000;
        made[1].readyState = 1;
        for (let k = 0; k < 3; k++) sp.onmessage({ data: cut });
        const renewed = made.length === 2 && made[1].closes === 1;
        made[1].readyState = 3;
        made[1].onclose!();
        check('renewal with the reconnect budget used up (even after > 60 s open): closed, no fast reconnect, only the 3-minute retry', renewed && timers.length === 3 && timers[2][1] === 180000 &&
            sp.socket === null && made.length === 2, timers.map((t) => t[1]).join());
        g.setTimeout = st; delete g.createLegendWebSocket; delete g.lmSpecMode;
    }
    /* a playing multibox unit with its own cells */
    {
        reset();
        LM.cellcolors = {};
        const sp = spect(1);
        const own = g.lmUnitCellId(100, 1);
        Object.assign(sp, { player: true, active: true, playerCellIDs: [own], _lmAnchors: [] });
        let ended = 0;
        let flushes = 0;
        sp.terminate = () => { ended++; };
        sp.beforecalculation = () => { };
        sp.flushCellsData = function () { flushes++; return g.Spect.prototype.flushCellsData.call(this); };
        const sock: FmSock = { readyState: 1, closes: 0, close() { this.closes++; } };
        sp.socket = sock;
        sp.onmessage({ data: msg(16, packet([], [{ id: 100, x: 1000, y: 1000, size: 60, name: 'alice', food: false }, { id: 200, x: 2000, y: 2000 }], [])) });
        const mine = LM.indexedCells[own];
        const cut = msg(16, P.slice(0, 35));
        for (let k = 0; k < 4; k++) sp.onmessage({ data: cut });
        check('playing unit, 4 bad updates in a row: still alive (no flush, no terminate, no reconnect), own cells and playerCellIDs kept, counted',
            !!mine && !mine.removed && LM.indexedCells[own] === mine && LM.playerCellsMulti.includes(mine) && sp.getOwnPlayerCells().length === 1 &&
            sp.playerCellIDs.length === 1 && sp.playerCellIDs[0] === own && ended === 0 && flushes === 0 && sock.closes === 0 && sp.socket === sock &&
            sp._lmBadUpdates === 4 && sp._lmBadRun === 4,
            ended + ' ended, ' + flushes + ' flushes, ' + sock.closes + ' closes');
        sp.onmessage({ data: msg(16, packet([], [{ id: 100, x: 1020, y: 1000, size: 60, name: 'alice', food: false }], [])) });
        check('playing unit: its next whole update goes on', mine.targetX === 1020 && sp._lmBadRun === 0 && ended === 0);
    }
    /* Expanding Land: LW beacon & identity */
    {
        reset(); LM.cellcolors = {}; LM.serverType = 'private';
        const sp = spect(1);
        const own = g.lmUnitCellId(100, 1);
        Object.assign(sp, { player: true, active: true, integrity: false, playerCellIDs: [own], _lmAnchors: [], _lmServerType: 'private' });
        let ended = 0;
        let replies = 0;
        sp.terminate = function () { ended++; this.active = false; };
        sp.beforecalculation = () => { };
        sp.sendMessage = (v) => { if (v.byteLength === 3 && v.getUint8(0) === 240 && v.getUint8(1) === 76 && v.getUint8(2) === 77) replies++; return true; };
        sp.handleMessage(new DataView(ab(Buffer.from([240, 76]))));
        check('EL: truncated LW beacon does not change protocol', sp._lmWuLayout() === 'legacy' && replies === 0);
        for (let i = 0; i < 2; i++) sp.handleMessage(new DataView(ab(Buffer.from([240, 76, 87]))));
        check('EL: LW fixes this socket layout despite private main classification; one LM reply', sp._lmWuLayout() === 'agar' && replies === 1);
        const body = packet([], [{ id: 100, x: 1000, y: 1000, size: 60, name: 'alice', food: false }, { id: 101, x: 1100, y: 1000, size: 15, food: false }, { id: 102, x: 1200, y: 1000, size: 10 }], []);
        sp.onmessage({ data: msg(16, body) });
        const old = LM.indexedCells[own];
        check('EL: explicit food flags, small non-food remains non-food', !!old && !LM.indexedCells[g.lmUnitCellId(101, 1)].isFood && LM.indexedCells[g.lmUnitCellId(102, 1)].isFood);
        const uTiny = spect(2);
        const tiny1 = g.lmUnitCellId(201, 2);
        const tiny2 = g.lmUnitCellId(202, 2);
        Object.assign(uTiny, { player: true, active: false, integrity: false, _lmServerType: 'expandingland', _lmAnchors: [], _lmLife: 0, sendCursor: () => { }, beforecalculation: () => { } });
        uTiny._lmOwnAdd(tiny1);
        uTiny.onmessage({ data: msg(16, packet([], [{ id: 201, x: 500, y: 500, size: 20, food: false }], [])) });
        const cT1 = LM.indexedCells[tiny1];
        const tiny1Ok = !!cT1 && !cT1.isFood && cT1._lmOwner === uTiny && uTiny.active === true && uTiny._lmLife === 1;
        const uTiny2 = spect(3);
        const tiny3 = g.lmUnitCellId(203, 3);
        Object.assign(uTiny2, { player: true, active: false, integrity: false, _lmServerType: 'expandingland', _lmAnchors: [], _lmLife: 0, sendCursor: () => { }, beforecalculation: () => { } });
        uTiny2.onmessage({ data: msg(16, packet([], [{ id: 203, x: 600, y: 600, size: 20, food: false }], [])) });
        uTiny2._lmOwnAdd(tiny3);
        const cT3 = LM.indexedCells[tiny3];
        const tiny3Ok = !!cT3 && !cT3.isFood && cT3._lmOwner === uTiny2 && uTiny2.active === true && uTiny2._lmLife === 1;
        uTiny._lmOwnAdd(tiny2);
        uTiny.onmessage({ data: msg(16, packet([], [{ id: 202, x: 550, y: 550, size: 20, food: true }], [])) });
        const cT2 = LM.indexedCells[tiny2];
        check('EL: size-20 non-food cell adopted (ID-first & record-first); explicit size-20 food bit refused',
            tiny1Ok && tiny3Ok && !!cT2 && !!cT2.isFood && !cT2._lmOwner, [tiny1Ok, tiny3Ok, cT2 && cT2.isFood].join());
        sp.handleMessage(new DataView(ab(Buffer.from([18]))));
        check('EL: live ClearAll preserves own ID but removes old observation', sp.active && sp._lmOwnsId(own) && old.removed && sp.getOwnPlayerCells().length === 0 && sp._lmResetGen === 1);
        sp._lmResetAt = Date.now() - 6000;
        sp.onmessage({ data: msg(16, body) });
        const fresh = LM.indexedCells[own];
        check('EL: actual parser re-adopts cell without opcode 32 after ClearAll; no false death', !!fresh && fresh !== old && fresh._lmOwner === sp && sp.getOwnPlayerCells().length === 1 && sp.active && ended === 0 && !sp._lmResetGen);
        sp.handleMessage(new DataView(ab(Buffer.from([20]))));
        check('EL: ClearOwned still clears ownership', !sp._lmOwnsId(own) && sp.getOwnPlayerCells().length === 0);
        sp.resetConnectionState();
        check('EL: new connection clears protocol, beacon and ownership', sp._lmServerType === null && sp._lmElBeacon === false && sp.playerCellIDs.length === 0);
        delete LM.serverType;
    }
    /* EL identity fields */
    {
        reset(); LM.cellcolors = {}; LM.serverType = 'expandingland';
        const sp = spect(1);
        const id = g.lmUnitCellId(400, 1);
        Object.assign(sp, { integrity: false, _lmServerType: 'expandingland', _lmAnchors: [] });
        const rec = (raw: number, skin: string | undefined, name: string | undefined): Buffer => {
            const h = Buffer.alloc(17); h.writeUInt32LE(raw, 2); h.writeInt32LE(1000, 6); h.writeInt32LE(1500, 10); h.writeUInt16LE(60, 14);
            h[16] = (skin === undefined ? 0 : 4) | (name === undefined ? 0 : 8);
            return Buffer.concat([h, ...(skin === undefined ? [] : [Buffer.from(skin + '\0')]), ...(name === undefined ? [] : [Buffer.from(name + '\0')]), Buffer.alloc(6)]);
        };
        sp.onmessage({ data: msg(16, rec(400, 'https://example.test/a.png', 'alice')) });
        const cell = LM.indexedCells[id];
        check('EL identity: populated name and skin retained', !!cell && cell._lmSrvName === 'alice' && cell._lmSrvSkin === 'https://example.test/a.png' && cell.skin === cell._lmSrvSkin);
        sp.onmessage({ data: msg(16, rec(400, undefined, undefined)) });
        check('EL identity: omitted fields do not erase metadata', cell._lmSrvName === 'alice' && cell.skin === 'https://example.test/a.png');
        sp.onmessage({ data: msg(16, rec(400, '', '')) });
        check('EL identity: explicit empty fields clear stale server metadata', cell._lmSrvName === '' && cell.targetNick === '' && cell._lmSrvSkin === '' && cell.skin === '' && !cell._lmMbLook);
        sp.onmessage({ data: msg(16, rec(400, 'https://example.test/\u03b1.png', 'alice')) });
        check('EL identity: UTF-8 skin URL decoded', cell.skin === 'https://example.test/\u03b1.png' && cell._lmSrvSkin === cell.skin);
        cell._lmProfileSkin = true; cell.skin = 'local.mp4';
        sp.onmessage({ data: msg(16, rec(400, 'server.png', 'bob')) });
        check('EL identity: server skin updates independently of profile skin', cell._lmSrvSkin === 'server.png' && cell.skin === 'local.mp4');
        sp.onmessage({ data: msg(16, rec(400, '', undefined)) });
        check('EL identity: empty server skin does not overwrite profile', cell._lmSrvSkin === '' && cell.skin === 'local.mp4' && cell._lmSrvName === 'bob');
        const sibId = g.lmUnitCellId(401, 1);
        sp.onmessage({ data: msg(16, rec(401, undefined, 'alice')) });
        const sibling = LM.indexedCells[sibId];
        const sharedLook = { c: '#112233', t: 1, f: false, l: [] as FmCell[], ln: 8, k: '4.1|#000000|alice', n: 'alice' };
        const applyLook = vm.runInContext('lmMbApplyLook', g) as (c: FmCell, lk: typeof sharedLook) => void;
        applyLook(cell, sharedLook);
        applyLook(sibling, sharedLook);
        sp.onmessage({ data: msg(16, rec(400, undefined, '')) });
        check('EL identity: explicit empty name detaches shared look membership and keeps sibling indexed',
            cell._lmSrvName === '' && cell._lmMbLook === null && cell._lmMbLookE === null &&
            sharedLook.l.indexOf(cell) === -1 && sharedLook.l[0] === sibling && sibling._lmMbLookI === 0);
        delete LM.serverType;
    }
    /* EL server spawn notices */
    {
        reset();
        const u = spect(1);
        Object.assign(u, { player: true, active: false, integrity: false, _lmServerType: 'expandingland', _lmSpawnGen: 1, _lmLastSpawnReq: Date.now(), _lmElSpawnNotice: null });
        const notice = (name: string, text: string, flag = 128): DataView => new DataView(ab(Buffer.concat([Buffer.from([99, flag, 0, 0, 0]), Buffer.from(name + '\0' + text + '\0')])));
        const cap = 'Server has maximum 10 players. You can spectate.';
        u.handleMessage(notice('SERVER', cap));
        check('EL spawn: server capacity warning recorded without changing lifecycle', !!u._lmElSpawnNotice && u._lmElSpawnNotice.kind === 'capacity' && !u.active);
        u.handleMessage(notice('SERVER', 'Too many entities! Try again in a moment.'));
        check('EL spawn: entity pool refusal distinguished', u._lmElSpawnNotice!.kind === 'entity-pool');
        u.handleMessage(notice('other', cap)); u.handleMessage(notice('SERVER', cap, 0));
        const bad = notice('SERVER', cap); u.handleMessage(new DataView(bad.buffer, 0, bad.byteLength - 1));
        check('EL spawn: ordinary chat and truncated notices ignored', u._lmElSpawnNotice!.kind === 'entity-pool');
        u._lmLastSpawnReq = Date.now() - 10001; u.handleMessage(notice('SERVER', cap));
        check('EL spawn: notice outside request window ignored', u._lmElSpawnNotice!.kind === 'entity-pool');
        u.resetConnectionState(); check('EL spawn: reconnect clears old notice', u._lmElSpawnNotice === null);
    }
    /* EL stats: one shared decoder (packet-dispatcher.js _lmReadElDecay), each living unit's own
     * opcode 203 values; a unit never writes the main player's LM.decayInfo */
    {
        reset(); LM.serverType = 'expandingland';
        const a = src.indexOf('        _lmReadElDecay(data, s, di) {'), b = src.indexOf('\n        /* ClearOwned', a);
        check('EL stats: the shared decoder is in the core', a >= 0 && b > a);
        LM._lmReadElDecay = vm.runInContext('({' + src.slice(a, b).trim().replace(/,$/, '') + '})._lmReadElDecay', g);
        LM.decayInfo = { active: true, multiplier: 100, decayScore: 80 };
        const make = (n: number): FmSpect => {
            const u = spect(n);
            Object.assign(u, { player: true, active: true, integrity: false, _lmServerType: 'expandingland', _lmElDecay: { active: false }, _lmElDecayAt: 0 });
            return u;
        };
        const p2 = make(2), p3 = make(3);
        /* [203][humans u16][bots u16][hz u8][alive u16], then Section 2 at 8: multiplier at 12, the
         * base decay score at 35, the danger tail (in zone, phase s, interval s) at 39..42 */
        const stats = (mult: number, base: number, danger: boolean): DataView => {
            const v = new DataView(new ArrayBuffer(43));
            v.setUint8(0, 203); v.setUint16(1, 7, true); v.setUint16(3, 8, true); v.setUint8(5, 25); v.setUint16(6, 15, true);
            v.setUint16(12, mult, true); v.setUint16(35, base, true); v.setUint8(39, danger ? 1 : 0); v.setUint16(40, 40, true); v.setUint8(42, 4);
            return v;
        };
        p2.handleMessage(stats(150, 90, true)); p3.handleMessage(stats(100, 70, false));
        const none: FmDecay = { active: false }, d2 = (): FmDecay => p2._lmElDecay || none, d3 = p3._lmElDecay || none;
        check('EL stats: separate player values; no shared P1 overwrite',
            d2().multiplier === 150 && d2().decayScore === 90 && d2().inDangerZone === true && (p2._lmElDecayAt || 0) > 0 &&
            d3.multiplier === 100 && d3.decayScore === 70 && d3.inDangerZone === false && LM.decayInfo.decayScore === 80 && LM.decayInfo.multiplier === 100);
        const before = p2._lmElDecayAt; const cut = stats(250, 20, false);
        p2.handleMessage(new DataView(cut.buffer, 0, 41));
        check('EL stats: truncated tail clears danger without replacing accepted decay or freshness',
            d2().multiplier === 150 && d2().active && d2().inDangerZone === undefined && p2._lmElDecayAt === before);
        p2.handleMessage(new DataView(cut.buffer, 0, 39));
        check('EL stats: legacy complete body updates decay without danger', d2().multiplier === 250 && d2().decayScore === 20 && d2().inDangerZone === undefined);
        p2.handleMessage(new DataView(cut.buffer, 0, 38));
        check('EL stats: a body short of Section 2 is ignored', d2().multiplier === 250);
        p2.active = false; p2.handleMessage(stats(300, 10, true));
        check('EL stats: inactive unit ignores personal stats', d2().multiplier === 250);
        p2.active = true; p2._lmServerType = null; p2.handleMessage(stats(300, 10, true));
        check('EL stats: a socket not identified as EL ignores them', d2().multiplier === 250);
        p2.resetConnectionState();
        check('EL stats: connection replacement clears personal data', !d2().active && p2._lmElDecayAt === 0 && d3.active && d3.multiplier === 100);
        check('EL stats: the main player\'s decay stays its own', LM.decayInfo.decayScore === 80 && LM.decayInfo.multiplier === 100 && LM.decayInfo.inDangerZone === undefined);
        delete LM.serverType; delete LM._lmReadElDecay; delete LM.decayInfo;
    }
    /* MB-R38 (P0-A) */
    {
        reset();
        LM.cellcolors = {};
        const sp = spect(1);
        Object.assign(sp, { player: true, active: true, playerCellIDs: [], _lmAnchors: [], _lmResetGen: 1, _lmResetAt: Date.now() - 6000, _lmWorldAt: 5 });
        let ended = 0;
        let arms = 0;
        let calc = 0;
        sp.terminate = function () { ended++; this.active = false; };
        sp._lmArmAutoResp = () => { arms++; };
        sp.beforecalculation = () => { calc++; };
        sp.onmessage({ data: msg(16, P.slice(0, 35)) });
        const inner = Buffer.concat([Buffer.from([16]), P]);
        const ext: number[] = [];
        for (let n = inner.length - 15; ; n -= 255) { if (n >= 255) ext.push(255); else { ext.push(n); break; } }
        const h = Buffer.alloc(5); h[0] = 255; h.writeUInt32LE(inner.length, 1);
        sp.handleMessage(new DataView(ab(Buffer.concat([h, Buffer.from([0xF0]), Buffer.from(ext), inner.slice(0, 40)]))));
        check('MB-R38 living unit without own cells past the reset grace, a cut opcode 16 and a cut opcode 255 block: no death, no auto-respawn, no recalculation, _lmWorldAt kept, counted',
            ended === 0 && arms === 0 && calc === 0 && sp.active === true && sp._lmWorldAt === 5 && sp._lmBadUpdates === 2,
            [ended, arms, calc, sp.active, sp._lmWorldAt, sp._lmBadUpdates].join());
        const whole = Buffer.concat([Buffer.from([9, 9, 9, 16]), packet([], [{ id: 103, x: 1500, y: 1500, size: 60, name: 'dave', food: false }], [])]);
        const wab = ab(whole);
        sp.handleMessage(new DataView(wab, 3, wab.byteLength - 3));
        const d = LM.indexedCells[g.lmUnitCellId(103, 1)];
        check('    ... a whole update in a DataView at byteOffset 3: read from its start (applied, _lmWorldAt stamped), no own cell in it: its death',
            !!d && d.targetX === 1500 && sp._lmWorldAt > 5 && ended === 1 && calc === 1, [!!d, sp._lmWorldAt > 5, ended, calc].join());
    }
    /* in-game spectator in free spectate */
    {
        reset();
        const sp = spect(1);
        let tick: (() => void) | null = null;
        let sent = 0;
        const si = g.setInterval;
        const ci = g.clearInterval;
        g.setInterval = (f) => { tick = f; return 7; }; g.clearInterval = () => { };
        Object.assign(sp, { staticX: null, staticY: null, _lmAnchors: [], isSpectateEnabled: true, isFreeSpectate: false });
        sp.sendAction = () => true; sp.sendPosition = () => { sent++; }; sp.convertX = sp.convertY = (v) => v;
        LM.cursorX = 100; LM.cursorY = 200;
        sp.sendFreeSpectate();
        sp.updateCells(packet([], [{ id: 100, x: 1000, y: 1000, size: 60, name: 'alice', food: false }], []), 0);
        const sock: FmSock = { readyState: 1, closes: 0, close() { this.closes++; this.readyState = 2; } };
        sp.socket = sock;
        const cut = msg(16, P.slice(0, 35));
        for (let k = 0; k < 3; k++) sp.onmessage({ data: cut });
        tick!();
        g.setInterval = si; g.clearInterval = ci;
        check('in-game spectator in free spectate, 3 cut updates: socket closed once, cells and spectate flags untouched until the close event, cursor still followed',
            sock.closes === 1 && !!LM.indexedCells[g.lmUnitCellId(100, 1)] && sp.isFreeSpectate === true && sp.isSpectateEnabled === true && Number(sp.positionController) > 0 && sent === 1,
            [sock.closes, sp.isFreeSpectate, sp.isSpectateEnabled, sent].join());
    }
    /* NET-03 every server kind */
    {
        const cut = packet([], [{ id: 100, x: 1000, y: 1000, size: 60, name: 'alice', food: false }], []).slice(0, 26);
        const runKind = (serverType: string | undefined, integrity: boolean) => {
            reset();
            LM.serverType = serverType;
            const sp = spect(1);
            const sock: FmSock = { readyState: 1, closes: 0, close() { this.closes++; this.readyState = 2; } };
            Object.assign(sp, { integrity, _lmAnchors: [], socket: sock });
            let threw = false;
            let ret = false;
            try { ret = sp.updateCells(cut, 0); } catch (_e) { threw = true; }
            const bad = sp._lmBadUpdates || 0;
            const ok = ret === false && !threw && !sp.time;
            sp.updateCells(cut, 0); sp.updateCells(cut, 0);
            const lay = sp._lmWuLayout();
            delete LM.serverType;
            return { bad, lay, ok, renewed: sock.closes };
        };
        const kinds: Array<[string | undefined, boolean]> = [['agario', true], ['expandingland', false], ['deltio', false], ['imsolo', true], ['agar2', true], ['private', true], ['garix', false], ['senpa', false], [undefined, false]];
        const got = kinds.map((a) => runKind(a[0], a[1]));
        check('NET-03 every server kind (agar.io, Expanding Land, Deltio, imsolo, agar2, private, Garix, no integrity): a cut update refused before anything is read, counted once; ' +
            'three in a row renew the socket of a spectator on agar.io and Expanding Land only, as before',
            got.every((r) => r.ok && r.bad === 1) && got.map((r) => r.lay).join() === 'agar,agar,agar,legacy,legacy,legacy,garix,legacy,legacy' &&
            got.map((r) => r.renewed).join('') === '110000000', JSON.stringify(got));
    }
    /* NET-03 on the other layouts */
    {
        const counts: Record<string, number> = { invalidPackets: 0 };
        g.lmCounters = { inc(name) { counts[name] = (counts[name] || 0) + 1; } };
        const kinds = [
            { name: 'MultiOgar', serverType: undefined, fam: 'legacy6' },
            { name: 'private', serverType: 'private', fam: 'legacy6' },
            { name: 'imsolo', serverType: 'imsolo', fam: 'legacy6' },
            { name: 'Garix', serverType: 'garix', fam: 'garix' }
        ];
        const rec = (id: number, x: number, name: string) => ({ id, x, y: 1000, size: 60, flags: 2 | (name ? 8 : 0), ext: 0, rgb: [200, 40, 40], name });
        for (const k of kinds) {
            const gx = k.fam === 'garix';
            const rems = gx ? [] : [102];
            const first = differential.wuBody(k.fam, { eats: [], recs: [rec(100, 1000, 'alice'), rec(101, 1500, 'bob'), rec(102, 2000, '')], rems: [] });
            const upd = differential.wuBody(k.fam, { eats: [[100, 101]], recs: [rec(100, 1300, 'alice'), rec(103, 2500, 'carol')], rems });
            const badList: Buffer[] = [];
            for (let n = 0; n < upd.length; n++) badList.push(upd.slice(0, n));
            { const b = Buffer.from(upd); b.writeUInt16LE(0xffff, 0); badList.push(b); }
            { const b = Buffer.from(upd); b.writeUInt16LE(0xffff, b.length - 2 - 4 * rems.length); badList.push(b); }
            if (gx) badList.push(Buffer.concat([upd.slice(0, upd.length - 6), upd.slice(upd.length - 2)]));
            for (const role of ['unit', 'spectator']) {
                let same = 0;
                let counted = 0;
                let refused = 0;
                let alive = true;
                let closes = 0;
                let run0 = true;
                const unit = role === 'unit';
                for (const b of badList) {
                    reset(); LM.cellcolors = {}; LM.serverType = k.serverType;
                    const sp = spect(1);
                    const own = g.lmUnitCellId(100, 1);
                    const sock: FmSock = { readyState: 1, closes: 0, close() { this.closes++; } };
                    Object.assign(sp, { integrity: false, _lmAnchors: [], socket: sock });
                    if (unit) Object.assign(sp, { player: true, active: true, playerCellIDs: [own] });
                    let ended = 0;
                    sp.terminate = () => { ended++; }; sp.beforecalculation = () => { };
                    sp.onmessage({ data: msg(16, first) });
                    const before = snap(sp);
                    const n0 = counts.invalidPackets;
                    const ret = sp.updateCells(new g.buffer.Buffer(ab(b)), 0);
                    for (let i = 0; i < 3; i++) sp.onmessage({ data: msg(16, b) });
                    if (snap(sp) === before) same++;
                    if (sp._lmBadUpdates === 4 && counts.invalidPackets - n0 === 4 && !sp._lmDecodeErrors) counted++;
                    if (ret === false) refused++;
                    if (unit && (ended || !sp.active || !LM.indexedCells[own] || LM.indexedCells[own].removed)) alive = false;
                    closes += sock.closes;
                    if (sp._lmBadRun) run0 = false;
                    delete LM.serverType;
                }
                check('NET-03 ' + k.name + ' ' + role + ': ' + badList.length + ' malformed updates (cuts, eat / remove count too big' + (k.fam === 'garix' ? ', second section unended' : '') + ') change nothing, return false, each counted once (invalidPackets too)' +
                    (unit ? ', the unit alive (no death)' : '') + ', no socket renewal',
                    same === badList.length && counted === badList.length && refused === badList.length && alive && closes === 0 && run0, [same, counted, refused, alive, closes, run0].join());
            }
            reset(); LM.cellcolors = {}; LM.serverType = k.serverType;
            const sp = spect(1);
            Object.assign(sp, { integrity: false, _lmAnchors: [] });
            sp.onmessage({ data: msg(16, first) });
            const n0 = counts.invalidPackets;
            const ok = sp.updateCells(new g.buffer.Buffer(ab(upd)), 0);
            const A = LM.indexedCells[g.lmUnitCellId(100, 1)];
            const C = LM.indexedCells[g.lmUnitCellId(103, 1)];
            check('NET-03 ' + k.name + ': the whole update applied (eat, move, new cell' + (gx ? '' : ', remove') + '), nothing counted',
                ok === true && !!A && A.targetX === 1300 && !LM.indexedCells[g.lmUnitCellId(101, 1)] && !!C && C.targetNick === 'carol' && (!LM.indexedCells[g.lmUnitCellId(102, 1)]) === !gx &&
                !sp._lmBadUpdates && counts.invalidPackets === n0);
            delete LM.serverType;
        }
        delete g.lmCounters;
    }
    /* NET-03 / DUP-03 against the old spect.js */
    {
        const fx = differential.fixture<{ ref: string; spect: string[] }>('diff-worldwalk.json');
        const env = differential.spectWorldEnv(src, spectSrc, true);
        const W = env.LM as unknown as { _lmWuLay: Record<string, unknown>; _lmWorldWalk(b: Buffer, off: number, cb: null, lay: unknown): number };
        const Lay = W._lmWuLay;
        const scenes = differential.spectScenes();
        const lays: Record<string, string> = { agar: 'agar', legacy6: 'legacy', legacy: 'legacy', garix: 'garix' };
        let sameN = 0;
        let refusedN = 0;
        const mism: string[] = [];
        const fixed = { threw: 0, appliedMalformed: 0, refusedBefore: 0 };
        scenes.forEach((sc, i) => {
            const r = differential.runSpectScene(env, sc, i + 1);
            const o = fx.spect[i].split('|');
            const take = W._lmWorldWalk(sc.pkt, 0, null, Lay[lays[sc.kind.fam]]) >= 0 && W._lmWorldWalk(sc.pkt, 0, null, Lay.agar) >= 0;
            if (take) {
                if (r.ret && !r.threw && o[0] === '1' && o[1] === '0' && r.sha1 === o[4] && r.bad === 0) sameN++;
                else mism.push(sc.name);
            } else if (!r.ret && !r.threw && !r.changed && r.bad === 1) {
                refusedN++;
                if (o[1] === '1') fixed.threw++; else if (o[0] === '1') fixed.appliedMalformed++; else fixed.refusedBefore++;
            } else mism.push(sc.name);
        });
        check('NET-03 ' + scenes.length + ' scenes of 6 server kinds against the old spect.js (' + fx.ref + '): ' + sameN + ' taken, each world as before; ' + refusedN +
            ' refused whole and counted (before: ' + fixed.refusedBefore + ' refused, ' + fixed.threw + ' applied in part and threw, ' + fixed.appliedMalformed + ' applied though malformed)',
            fx.spect.length === scenes.length && sameN + refusedN === scenes.length && sameN > 40 && fixed.threw > 0 && mism.length === 0, mism.slice(0, 5).join('; '));
    }
    /* opcode 17 */
    {
        const sp = world();
        Object.assign(sp, { viewX: 11, viewY: 22, scale: 0.5, _lmCamAt: 5 });
        const warn = g.console.warn;
        const error = g.console.error;
        let warns = 0;
        let errors = 0;
        g.console.warn = () => { warns++; }; g.console.error = () => { errors++; };
        const cam = (x: number, y: number, s: number): Buffer => { const b = Buffer.alloc(12); b.writeFloatLE(x, 0); b.writeFloatLE(y, 4); b.writeFloatLE(s, 8); return b; };
        const at = (): string => [sp.viewX, sp.viewY, sp.scale, sp._lmCamAt].join();
        sp.onmessage({ data: msg(17, cam(999, 888, 0.3).slice(0, 6)) });
        const cut = at();
        sp.onmessage({ data: msg(17, cam(NaN, 888, 0.3)) });
        const nanX = at();
        check('opcode 17 cut at 7 bytes or NaN position: camera and _lmCamAt kept', cut === '11,22,0.5,5' && nanX === cut, cut + ' | ' + nanX);
        sp.onmessage({ data: msg(17, cam(999, 888, 5)) });
        check('opcode 17 scale 5: position and _lmCamAt taken, the last usable scale kept', sp.viewX === 999 && sp.viewY === 888 && sp.scale === 0.5 && sp._lmCamAt! > 5, at());
        sp.scale = NaN; sp._lmCamAt = 5;
        sp.onmessage({ data: msg(17, cam(990, 880, NaN)) });
        check('opcode 17 NaN scale with no usable one before: position taken, the free spectate scale stored', sp.viewX === 990 && sp.viewY === 880 &&
            sp.scale === vm.runInContext('LM_SPECT_FREE_SCALE', g) && sp._lmCamAt! > 5, at());
        sp.onmessage({ data: msg(17, cam(999, 888, 0.25)) });
        check('opcode 17 whole: camera taken', sp.viewX === 999 && sp.viewY === 888 && sp.scale === 0.25 && sp._lmCamAt! > 5);
        check('bad packets counted (_lmDecodeErrors), one warning a minute at most', sp._lmDecodeErrors === 2 && warns === 1 && errors === 0, warns);
        const hm = sp.handleMessage;
        sp.handleMessage = () => { throw new TypeError('boom'); };
        sp.onmessage({ data: msg(17, cam(1, 2, 0.3)) }); sp.onmessage({ data: msg(17, cam(1, 2, 0.3)) });
        sp.handleMessage = hm;
        g.console.warn = warn; g.console.error = error;
        check('a TypeError in the handler: console.error once per message, counted, no warning', errors === 1 && warns === 1 && sp._lmDecodeErrors === 4, errors);
    }
    /* opcode 69 */
    {
        const sp = world();
        const old = [{ x: 1, y: 1, size: 100, mass: 100 }, { x: 2, y: 2, size: 100, mass: 100 }, { x: 3, y: 3, size: 100, mass: 100 }];
        sp.ghostCells = old; sp._lmGhostTime = 5;
        const b = Buffer.alloc(2 + 13 * 2 + 5); b.writeUInt16LE(3, 0);
        for (let k = 0; k < 2; k++) { b.writeInt32LE(500 + k, 2 + k * 13); b.writeInt32LE(600, 6 + k * 13); b.writeUInt32LE(4000, 10 + k * 13); }
        sp.onmessage({ data: msg(69, b) });
        check('opcode 69 with 3 records announced and 2.4 sent: the last ghost cells and _lmGhostTime kept', sp.ghostCells === old && sp.ghostCells.length === 3 && sp._lmGhostTime === 5);
    }
    /* opcode 64 */
    {
        const sp = world();
        Object.assign(sp, { viewMinX: 7, viewMinY: 7, viewMaxX: 7, viewMaxY: 7, mapOffsetFixed: false });
        const b = Buffer.alloc(32); b.writeDoubleLE(-7000, 0); b.writeDoubleLE(-7000, 8); b.writeDoubleLE(7000, 16); b.writeDoubleLE(7000, 24);
        sp.onmessage({ data: msg(64, b.slice(0, 20)) });
        check('opcode 64 cut short: no side of the border set', sp.viewMinX === 7 && sp.viewMinY === 7 && sp.viewMaxX === 7 && sp.viewMaxY === 7);
    }
    /* opcodes 49 and 53 (lmOpcodeReaders.board49 / board53, ARCH-A13): a board cut short keeps the
     * previous one, friends and rank, and is counted; a whole one replaces it */
    {
        const sp = world();
        const old = [{ id: 1, nick: 'old' }];
        Object.assign(sp, { leaderboard: old, friends: 3, playerPosition: 2, playerNick: 'me' });
        const n0 = sp._lmDecodeErrors || 0;
        const row49 = Buffer.concat([Buffer.from([1, 0, 0, 0]), Buffer.from('bot\0', 'latin1')]);
        sp.onmessage({ data: msg(49, Buffer.concat([Buffer.from([2, 0, 0, 0]), row49])) });
        const cut49 = sp.leaderboard === old;
        sp.onmessage({ data: msg(53, Buffer.from([6, 97, 0, 7, 0])) });
        check('opcodes 49 / 53 cut short (a row, an id): the previous board, friends and rank kept, both counted',
            cut49 && sp.leaderboard === old && sp.friends === 3 && sp.playerPosition === 2 && (sp._lmDecodeErrors || 0) - n0 === 2, (sp._lmDecodeErrors || 0) - n0);
        /* the bot skins of a 49 board (imsolo.pro) are looked up there */
        vm.runInContext('application.customSkinsMap = application.customSkinsMap || {};', g);
        sp.onmessage({ data: msg(49, Buffer.concat([Buffer.from([1, 0, 0, 0]), row49])) });
        const lb49 = sp.leaderboard || [];
        check('opcode 49 whole: its rows (the own row isPlayer)', lb49.length === 1 && lb49[0].id === 'isPlayer' && lb49[0].nick === 'bot', JSON.stringify(lb49));
        sp.onmessage({ data: msg(53, Buffer.from([2 | 4 | 16, 98, 0, 9, 0, 0, 0, 8])) });
        const lb53 = sp.leaderboard || [];
        check('opcode 53 whole: rows, friends and own rank', lb53.length === 2 && lb53[0].nick === 'b' && lb53[0].id === 9 && lb53[1].id === 'isPlayer' &&
            lb53[1].nick === 'me' && sp.friends === 1 && sp.playerPosition === 2, JSON.stringify([lb53, sp.friends, sp.playerPosition]));
    }
    /* opcode 255 */
    {
        const inner = Buffer.concat([Buffer.from([16]), P]);
        const ext: number[] = []; for (let n = inner.length - 15; ; n -= 255) { if (n >= 255) ext.push(255); else { ext.push(n); break; } }
        const block = Buffer.concat([Buffer.from([0xF0]), Buffer.from(ext), inner]);
        const z = (blk: Buffer): ArrayBuffer => { const h = Buffer.alloc(5); h[0] = 255; h.writeUInt32LE(inner.length, 1); return ab(Buffer.concat([h, blk])); };
        const short = z(block.slice(0, ext.length + 1 + 1 + 40));
        let sp = world();
        let before = snap(sp);
        sp.handleMessage(new DataView(short));
        check('opcode 255 block cut short (main decoder): nothing changed, counted', snap(sp) === before && sp._lmDecodeErrors === 1);
        const mainDm = LM.decompressMessage;
        const error = g.console.error;
        delete LM.decompressMessage;
        g.console.error = () => { };
        sp = world(); before = snap(sp);
        sp.handleMessage(new DataView(z(block)));
        const noMain = snap(sp) === before && sp._lmDecodeErrors === 1 && sp._lmBadUpdates === 1;
        LM.decompressMessage = mainDm; g.console.error = error;
        check('opcode 255 without the main decoder (no copy in spect.js): nothing changed, counted as a block that does not decode', noMain);
        sp = world();
        sp.handleMessage(new DataView(z(block)));
        check('opcode 255 whole block: applied (the main decoder)', !!LM.indexedCells[g.lmUnitCellId(102, 1)] && LM.indexedCells[g.lmUnitCellId(102, 1)].accID === 777 && !sp._lmDecodeErrors);
        const sock = (): FmSock => ({ readyState: 1, closes: 0, close() { this.closes++; this.readyState = 2; } });
        sp = world(); sp.socket = sock();
        sp.handleMessage(new DataView(short)); sp.handleMessage(new DataView(short));
        const two = sp.socket.closes === 0 && sp._lmBadRun === 2;
        sp.handleMessage(new DataView(z(block)));
        const reset255 = sp._lmBadRun === 0 && sp.socket.closes === 0;
        for (let k = 0; k < 3; k++) sp.handleMessage(new DataView(short));
        check('opcode 255 blocks that do not decode: counted as bad world updates, a whole one resets the run, the third in a row renews the socket',
            two && reset255 && sp.socket.closes === 1 && sp._lmBadUpdates === 5 && sp._lmDecodeErrors === 5,
            [two, reset255, sp.socket.closes, sp._lmBadUpdates, sp._lmDecodeErrors].join());
        sp = world(); sp.socket = sock();
        sp.decompressMessage = () => g.buffer.Buffer.alloc(0);
        for (let k = 0; k < 3; k++) sp.handleMessage(new DataView(z(block)));
        check('opcode 255 blocks that decode to nothing, three in a row: the socket is renewed', sp.socket.closes === 1 && sp._lmBadRun === 3, [sp.socket.closes, sp._lmBadRun].join());
    }
    /* cost of the check on a dense update */
    {
        const recs: PktCell[] = [];
        for (let k = 0; k < 600; k++) recs.push({ id: 1000 + k, x: k * 10, y: k * 7, size: 30 + (k % 50), name: k % 3 ? '' : 'player' + k, food: k % 2 === 0 && k % 3 !== 0 });
        const D = new g.buffer.Buffer(ab(packet([[1, 2], [3, 4]], recs, [5, 6, 7])));
        const f = (v: Buffer, o: number): number => { const r = LM._lmWorldWalk(v, o, null, LM._lmWuLay.agar); return r < 0 ? -1 : r + 2 + 4 * v.readUInt16LE(r); };
        let s = 0;
        const N = 5000;
        const t0 = process.hrtime.bigint();
        for (let i = 0; i < N; i++) s += f(D, 0);
        const us = Number(process.hrtime.bigint() - t0) / 1e3 / N;
        console.log('     whole-update check, 600 records (' + D.length + ' bytes): ' + us.toFixed(2) + ' us per update');
        check('the check reads the dense update to its end', s / N === D.length);
    }
}
/* 9. arrival order invariance */
{
    const TOL = vm.runInContext('LM_FOOD_TOL', g) as number;
    const perms = <T>(a: T[]): T[][] => a.length <= 1 ? [a] : a.flatMap((x, i) => perms(a.slice(0, i).concat(a.slice(i + 1))).map((p) => [x].concat(p)));
    const shape = (): string => (vm.runInContext('_lmFood.ents', g) as FmFoodEnt[]).map((e) => e.rep.spectator + '@' + e.rep.x + ':' + e.obs.map((c) => c.spectator).sort().join('')).sort().join(' ');
    const far = (): number => { let m = 0; for (const e of vm.runInContext('_lmFood.ents', g) as FmFoodEnt[]) for (const c of e.obs) m = Math.max(m, Math.hypot(c.x - e.rep.x, c.y - e.rep.y)); return m; };
    const load = (xs: number[], order: number[]) => {
        reset();
        const sps = xs.map((_x, k) => spect(k + 1));
        for (const k of order) sps[k].updateCells(packet([], [{ id: 50 + k, x: xs[k], y: 0, size: 10 }], []), 0);
        drawList();
        return { shape: shape(), far: far(), n: stats().pellets };
    };
    for (const xs of [[0, 4, 8], [0, 4, 8, 12, 16, 20]]) {
        const orders = xs.length === 3 ? perms([0, 1, 2]) : [[0, 1, 2, 3, 4, 5], [5, 4, 3, 2, 1, 0], [2, 5, 0, 4, 1, 3], [3, 0, 5, 1, 4, 2]];
        const res = orders.map((o) => load(xs, o));
        check('food order: ' + xs.length + ' copies ' + (xs[1] - xs[0]) + ' apart, ' + orders.length + ' arrival orders: the same pellets each time', res.every((r) => r.shape === res[0].shape), res.map((r) => r.n).join(','));
        check('food order: ' + xs.length + ' copies: every hidden copy within ' + TOL + ' of its drawn copy', res.every((r) => r.far <= TOL), res.map((r) => r.far).join(','));
    }
    const L = JSON.parse(read(path.join(__dirname, 'lib', 'fullmap-food-live.json'))) as LiveFoodFix;
    const M = L.main;
    const counts: string[] = [];
    for (const o of perms([2, 3, 4])) {
        reset();
        for (const n of o) {
            const c = L.conns.find((k) => k.n === n)!;
            const w = c.maxX - c.minX;
            const h = c.maxY - c.minY;
            const r = n === 2 ? 2 : n === 4 ? -2 : 0;
            const sp = spect(n);
            sp.getX = (x) => r + M.minX + (c.o[0] > 0 ? (x - c.minX) / w : (c.maxX - x) / w) * M.w;
            sp.getY = (y) => M.minY + (c.o[1] > 0 ? (y - c.minY) / h : (c.maxY - y) / h) * M.h;
            sp.updateCells(packet([], c.food.map((p, i) => ({ id: 10 + i, x: p[0], y: p[1], size: p[2] })), []), 0);
        }
        counts.push(stats().pellets + '/' + far().toFixed(1));
    }
    check('food order: live capture, residual 2, all 6 connection orders give the same pellets, none hidden past ' + TOL, new Set(counts).size === 1 && counts.every((c) => +c.split('/')[1] <= TOL), counts.join(' '));
}
/* 10. touch within tolerance */
reset();
{
    const s1 = spect(1);
    const s2 = spect(2);
    const s3 = spect(3);
    const s4 = spect(4);
    s1.updateCells(packet([], [{ id: 1, x: 0, y: 0, size: 10 }], []), 0);
    s2.updateCells(packet([], [{ id: 2, x: 4, y: 0, size: 10 }], []), 0);
    s1.updateCells(packet([], [{ id: 1, x: 4, y: 0, size: 10 }], []), 0);
    const e = vm.runInContext('_lmFood.ents', g) as FmFoodEnt[];
    check('touch within tolerance: the entry is where its drawn copy is', e.length === 1 && e[0].rep.spectator === 1 && e[0].x === 4 && e[0].x === e[0].rep.x, e.map((x) => x.x + '/' + x.rep.x).join(' '));
    s3.updateCells(packet([], [{ id: 3, x: 9, y: 0, size: 10 }], []), 0);
    s4.updateCells(packet([], [{ id: 4, x: -4, y: 0, size: 10 }], []), 0);
    const ents = vm.runInContext('_lmFood.ents', g) as FmFoodEnt[];
    const of = (n: number) => ents.find((x) => x.obs.some((c) => c.spectator === n));
    check('touch within tolerance: a copy 5 from the new place joins, one 8 away does not', of(3) === of(1) && of(4) !== of(1), ents.length);
    s1.updateCells(packet([], [{ id: 1, x: 4, y: 0, size: 11 }], []), 0);
    check('touch within tolerance: the entry takes its drawn copy\'s size', !!of(1) && (vm.runInContext('_lmFood.ents', g) as FmFoodEnt[]).every((x) => x.size === x.rep.size));
}
/* 11. incremental groups = groups made again from scratch */
reset();
{
    let s = 5;
    const rnd = (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const sps = [1, 2, 3, 4].map(spect);
    const ids: number[][] = [[], [], [], []];
    for (let step = 0; step < 3000; step++) {
        const k = Math.floor(rnd() * 4);
        const sp = sps[k];
        if (ids[k].length && rnd() < 0.35) {
            const id = ids[k].splice(Math.floor(rnd() * ids[k].length), 1)[0];
            sp.updateCells(packet([], [], [id]), 0);
        } else {
            const id = 1000 + step;
            const x = Math.floor(rnd() * 40) * 6 + Math.round((rnd() - 0.5) * 4);
            const y = Math.floor(rnd() * 8) * 6 + Math.round((rnd() - 0.5) * 4);
            ids[k].push(id);
            sp.updateCells(packet([], [{ id, x, y, size: 10 }], []), 0);
        }
    }
    const sig = (): string => (vm.runInContext('_lmFood.ents', g) as FmFoodEnt[]).map((e) => e.rep.spectator + ':' + e.rep._lmRawId + '<' + e.obs.map((c) => c.spectator + ':' + c._lmRawId).sort().join(',')).sort().join(' ');
    drawList();
    const inc = sig();
    const n = stats().pellets;
    vm.runInContext('lmFoodReplaceAll()', g);
    drawList();
    check('incremental groups = groups made again from scratch (' + n + ' pellets)', sig() === inc, n + '/' + stats().pellets);
    vm.runInContext('(function () { var F = _lmFood, cells = []; F.ents.forEach(function (e) { e.obs.forEach(function (c) { cells.push(c); }); }); F.ents.slice().forEach(_lmFoodEntDrop); _lmFoodW.capped = false; _lmFoodRegroup(cells); })()', g);
    check('incremental groups = the groups of one pass over all copies', sig() === inc, stats().pellets);
}
/* 12. feed state transitions */
reset();
{
    const sp = spect(1);
    sp.updateCells(packet([], [{ id: 1, x: 100, y: 100 }], []), 0);
    drawList();
    sp._testFeed = false;
    sp.updateCells(packet([], [{ id: 2, x: 900, y: 900 }], []), 0);
    sp._testFeed = true;
    check('feed off and on between frames: the pellet that came meanwhile is drawn', drawList().length === 2, drawList().length);
    reset();
    const s2 = spect(1);
    s2.updateCells(packet([], [{ id: 1, x: 100, y: 100 }], []), 0);
    drawList();
    s2._testFeed = false;
    s2.updateCells(packet([], [{ id: 2, x: 900, y: 900 }], []), 0);
    s2.updateCells(packet([], [], [1]), 0);
    s2._testFeed = true;
    const l = drawList();
    check('feed off, list off, feed on between frames: the pellet that came meanwhile is drawn', l !== LM.food && l.length === 1, l === LM.food ? 'list off' : l.length);
    reset();
    const s3 = spect(1);
    s3._testFeed = false;
    s3.updateCells(packet([], [{ id: 1, x: 100, y: 100 }], []), 0);
    drawList();
    s3._testFeed = true;
    s3.updateCells(packet([], [{ id: 2, x: 900, y: 900 }], []), 0);
    s3._testFeed = false;
    const l3 = drawList();
    check('feed on and off between frames: none of its pellets drawn', l3 === LM.food || l3.length === 0, l3.length);
    reset();
    const d = spect(4);
    d.player = true;
    d.active = false;
    d.updateCells(packet([], [{ id: 1, x: 100, y: 100 }], []), 0);
    drawList();
    const fed = vm.runInContext('_lmFood.feed.get(4)', g) as boolean;
    d.updateCells(packet([], [{ id: 2, x: 900, y: 900 }], []), 0);
    check('dead unit: a pellet it gets keeps its feed state (no rescan of the connection next frame)', fed === false && (vm.runInContext('_lmFood.feed.has(4) && _lmFood.feed.get(4) === false', g) as boolean), fed + '/' + vm.runInContext('_lmFood.feed.get(4)', g));
    const l4 = drawList();
    check('dead unit: none of its pellets drawn', l4 === LM.food || !l4.some((c) => c.spectator === 4), l4 === LM.food ? 'list off' : l4.length);
}
/* 13. Rainbow food */
reset();
{
    const fr = vm.runInContext('({ canvasWidth: 1600, canvasHeight: 900, camX: 0, camY: 0, scale: 1, isLegendWorldMapDeformationVisible: function () { return false; },\n' +
        src.slice(src.indexOf('        drawCachedFood(ctx, food, scale, reset) {'), src.indexOf('        drawCircle(ctx, x, y, radius, color) {')).trim().replace(/,$/, '') + '})', g) as {
        drawCachedFood(ctx: Record<string, unknown>, food: FmCell[], scale: number): void;
    };
    const fills = (): string => {
        const got: string[] = [];
        const ctx = { fillStyle: '', save() { }, restore() { }, beginPath() { }, stroke() { }, lineTo() { }, arc() { }, moveTo() { }, fill() { got.push(this.fillStyle); } };
        fr.drawCachedFood(ctx, drawList(), 1);
        return got.join(' ');
    };
    const m = mainFood(10, 100, 100, hex(0x40a0f0));
    const s1 = spect(1);
    const s2 = spect(2);
    s1.updateCells(packet([], [{ id: 1, x: 101, y: 100, color: 0xf04040 }], []), 0);
    s2.updateCells(packet([], [{ id: 2, x: 102, y: 100, color: 0x40f040 }], []), 0);
    const want = hex(0x40a0f0);
    const first = fills();
    m.removeCell();
    const after = fills();
    const l = drawList();
    check('Rainbow food: the drawn copy goes, another connection\'s copy is drawn in the pellet\'s colour', first === want && after === want && l.length === 1 && l[0].spectator === 1 && l[0].color !== want, first + ' / ' + after);
    s1.updateCells(packet([], [{ id: 1, x: 100, y: 100, color: 0xf04040 }], []), 0);
    check('Rainbow food: a pellet grouped again keeps its colour', fills() === want && drawList().length === 1, fills());
    vm.runInContext('lmFoodRebuild()', g);
    const afterRebuild = fills();
    vm.runInContext('lmFoodReplaceAll()', g);
    const afterFlip = fills();
    check('Rainbow food: a pellet keeps its colour over a rebuild of the list and a Rotate Map flip (were the drawn copy\'s own colour)', afterRebuild === want && afterFlip === want && drawList().length === 1, afterRebuild + ' / ' + afterFlip);
}
/* 14. unverified steered unit */
reset();
{
    const R = g.renderer;
    const ids = (l?: FmCell[]): string => (l || []).filter((c) => c.spectator === 3).map((c) => c._lmRawId).sort().join(',');
    const u = spect(3);
    u._testFeed = false;
    u.player = true;
    u.active = true;
    u._lmServerViewDisplay = () => null;
    u._lmCoverageOk = () => false;
    u.updateCells(packet([], [{ id: 1, x: 5000, y: 5000 }, { id: 2, x: 100, y: 100 }, { id: 3, x: 3000, y: 3000 }, { id: 4, x: 600, y: 600 }], []), 0);
    const v = spect(1);
    v.updateCells(packet([], [{ id: 9, x: 6000, y: 100 }, { id: 10, x: 3002, y: 3001 }], []), 0);
    mainFood(11, 101, 100, hex(0x40a0f0));
    v._lmServerViewDisplay = (o) => { o[0] = 2500; o[1] = 2500; o[2] = 3500; o[3] = 3500; return o; };
    v._lmCoverageOk = () => true;
    v.time = Date.now();
    Object.assign(LM, { srvViewMinX: 0, srvViewMinY: 0, srvViewMaxX: 1000, srvViewMaxY: 1000 });
    const hide = (drawOnly: boolean) => vm.runInContext('_lmMbFeed.length = 0; _lmMbFeed[1] = true; _lmMbFeed[3] = ' + !drawOnly + '; _lmMbDrawOnly.length = 0;' + (drawOnly ? ' _lmMbDrawOnly[3] = true;' : '') + ' _lmMbDrawOnlyCover(window.spects, Date.now());', g);
    hide(true);
    R.got = []; R._el = false; R.drawFood();
    check('unverified steered unit: its pellet outside every view drawn once, from its own list after the food list', R.got.length === 2 && ids(R.got[1][1]).split(',').includes('1') && ids(R.got[0][1]) === '', R.got.map((x) => ids(x[1])).join(' | '));
    check('unverified steered unit: its pellets inside the main view or a verified spectator\'s view that connection has are not drawn by it', R.got.length === 2 && !R.got[1][1].some((c) => c._lmRawId === 2 || c._lmRawId === 3));
    check('unverified steered unit: its pellet inside the main view that the main socket has no copy of is drawn (was drawn by nobody)', R.got.length === 2 && ids(R.got[1][1]) === '1,4', R.got.length === 2 ? ids(R.got[1][1]) : R.got.length);
    vm.runInContext('_lmMbDrawOnly.length = 0;', g);
    R.got = []; R.drawFood();
    check('no draw-only unit: one food pass only', R.got.length === 1, R.got.length);
    u._testFeed = false;
    hide(true);
    u._testFeed = true;
    hide(false);
    R.got = []; R.drawFood();
    check('the unit verified: its 4 pellets in the food list, 2 and 3 with the copies of the other connections (5 pellets)', R.got.length === 1 && R.got[0][1].length === 5 && ids(R.got[0][1]) === '1,4', R.got.map((x) => ids(x[1]) + ' of ' + x[1].length).join(' | '));
    Object.assign(LM, { srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN });
    vm.runInContext('_lmMbFeed.length = 0; _lmMbDrawOnly.length = 0; _lmMbDoCov.length = 0;', g);
}
/* 14b. two unverified steered units */
for (const order of ['unit 4 first', 'unit 3 first']) {
    reset();
    const R = g.renderer;
    const mk = (n: number, rect: [number, number, number, number]): FmSpect => {
        const s = spect(n);
        s._testFeed = false;
        s.player = true;
        s._lmServerViewDisplay = (o) => { o[0] = rect[0]; o[1] = rect[1]; o[2] = rect[2]; o[3] = rect[3]; return o; };
        s._lmCoverageOk = () => false;
        return s;
    };
    const w = order === 'unit 4 first' ? mk(4, [4800, 4800, 5600, 5600]) : null;
    const u = mk(3, [7000, 7000, 8000, 8000]);
    const w2 = w || mk(4, [4800, 4800, 5600, 5600]);
    u.updateCells(packet([], [{ id: 1, x: 5000, y: 5000 }, { id: 2, x: 5100, y: 5000 }, { id: 3, x: 200, y: 200 }], []), 0);
    w2.updateCells(packet([], [{ id: 5, x: 9000, y: 9000 }], []), 0);
    mainFood(12, 201, 200, hex(0x40a0f0));
    Object.assign(LM, { srvViewMinX: 0, srvViewMinY: 0, srvViewMaxX: 1000, srvViewMaxY: 1000 });
    vm.runInContext('_lmMbFeed.length = 0; _lmMbDrawOnly.length = 0; _lmMbDrawOnly[3] = _lmMbDrawOnly[4] = true; _lmMbDrawOnlyCover(window.spects, Date.now());', g);
    R.got = []; R._el = false; R.drawFood();
    const own = (n: number): string => (R.got[1] ? R.got[1][1] : []).filter((c) => c.spectator === n).map((c) => c._lmRawId).sort().join(',');
    check('two unverified units (' + order + '): each one\'s pellets drawn, none left to the other unit\'s unverified view', R.got.length === 2 && own(3) === '1,2' && own(4) === '5', own(3) + ' / ' + own(4));
    Object.assign(LM, { srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN });
    vm.runInContext('_lmMbFeed.length = 0; _lmMbDrawOnly.length = 0; _lmMbDoCov.length = 0;', g);
}
/* 14c. food evidence */
reset();
{
    const t = spect(2);
    t.updateCells(packet([], [{ id: 1, x: 3000, y: 3000 }, { id: 2, x: 4000, y: 3000 }], []), 0);
    const m = mainFood(13, 3001, 3000, hex(0x40a0f0));
    Object.assign(LM, { integrity: true, srvViewMinX: 2500, srvViewMinY: 2500, srvViewMaxX: 3500, srvViewMaxY: 3500 });
    LM._lmLastWorldUpdate = Date.now();
    const before = drawList().length;
    t._lmWorldAt = Date.now() - 500;
    m.removeCell();
    const stalledL = drawList();
    const stalled = stalledL.length;
    const kept = stalledL.map((c) => c._lmRawId).join();
    t._lmWorldAt = Date.now();
    const back = drawList().length;
    const backObs = stats().observations;
    t._lmWorldAt = Date.now() - 500;
    LM._lmLastWorldUpdate = Date.now() - 450;
    const busy = drawList().length;
    LM._lmLastWorldUpdate = 0;
    Object.assign(LM, { integrity: undefined, srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN });
    check('tile 500 ms behind the fresh main socket: the pellet the player ate (in the main view) not drawn, its pellet no fresh view sees still drawn, both back once fresh (once each)',
        before === 2 && stalled === 1 && kept === '2' && back === 2 && backObs === 2, before + ' / ' + stalled + ' (' + kept + ') / ' + back + ' / ' + backObs);
    check('every socket late (busy page): the tile\'s pellets still drawn', busy === 2, busy);
}
/* 14c2. FM-01 */
reset();
{
    const fe = slice('function _lmFoodFeeds(sp) {', 'function lmFoodDrawOnlyList() {');
    check('FM-01: the food evidence has no contributing test of its own (no lmSrcFeeds fallback), it calls lmSrcContributes',
        fe.indexOf('lmSrcFeeds(') < 0 && fe.indexOf('_lmFoodContributes') < 0 && (fe.match(/lmSrcContributes\(sp, now\)/g) || []).length === 2);
    const t = spect(2);
    t.updateCells(packet([], [{ id: 1, x: 3000, y: 3000 }], []), 0);
    t._lmWorldAt = 0;
    const n = drawList().length;
    const now = Date.now();
    const st = vm.runInContext('_lmFood.stale.get(2) === true && _lmFood.feed.get(2) === true', g) as boolean;
    check('    ... verified, no world update yet: its pellet listed (feeds), stale evidence (lmSrcContributes false), as the health says',
        n === 1 && st && g.lmSrcContributes(t, now) === false, n + ' ' + st);
}
/* 14c3. stale tile's last listed pellet swept */
reset();
{
    const t = spect(2);
    t.updateCells(packet([], [{ id: 1, x: 3000, y: 3000 }], []), 0);
    const m = mainFood(13, 3001, 3000, hex(0x40a0f0));
    Object.assign(LM, { integrity: true, srvViewMinX: 2500, srvViewMinY: 2500, srvViewMaxX: 3500, srvViewMaxY: 3500 });
    LM._lmLastWorldUpdate = Date.now();
    const before = drawList().length;
    t._lmWorldAt = Date.now() - 500;
    m.removeCell();
    const swept = drawList().length + drawList().length;
    Object.assign(LM, { srvViewMinX: 5500, srvViewMinY: 5500, srvViewMaxX: 6500, srvViewMaxY: 6500 });
    const moved = drawList().length;
    LM._lmLastWorldUpdate = 0;
    Object.assign(LM, { integrity: undefined, srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN });
    check('stale tile\'s last pellet swept: not drawn again when the main view moves on (the feed and stale state kept)',
        before === 1 && swept === 0 && moved === 0, before + ' / ' + swept + ' / ' + moved);
}
/* 14d. a played unit stalled */
reset();
{
    const now = Date.now();
    const ids = (l: FmCell[]): string => l.filter((c) => c.spectator === 3).map((c) => c._lmRawId).sort().join(',');
    const u = spect(3);
    u.player = true;
    u.active = true;
    u.updateCells(packet([], [{ id: 1, x: 3000, y: 3000 }, { id: 2, x: 3200, y: 3000 }, { id: 3, x: 6000, y: 6000 }, { id: 4, x: 8000, y: 8000 }, { id: 5, x: 8200, y: 8000 }], []), 0);
    const m1 = mainFood(21, 3001, 3000, hex(0x40a0f0));
    mainFood(22, 3201, 3000, hex(0x40a0f0));
    const t = spect(7);
    t.tile = 3;
    t.updateCells(packet([], [{ id: 40, x: 8001, y: 8000 }], []), 0);
    t._lmCoverageOk = () => true;
    t._lmTileArrived = () => true;
    t._lmServerViewDisplay = (o) => { o[0] = 7500; o[1] = 7500; o[2] = 8500; o[3] = 8500; return o; };
    Object.assign(LM, { integrity: true, srvViewMinX: 2500, srvViewMinY: 2500, srvViewMaxX: 3500, srvViewMaxY: 3500 });
    LM._lmLastWorldUpdate = now;
    const before = drawList().length;
    u._lmWorldAt = now - 300;
    const quiet = drawList().length;
    m1.removeCell();
    vm.runInContext('_lmFoodSweepAt = -Infinity;', g);
    const healthyQuiet = drawList().length;
    u._lmWorldAt = now - 1500;
    const st = drawList();
    const stN = st.length;
    const stIds = ids(st);
    check('played unit healthy, its pellets unchanged: all drawn (a main copy eaten is no evidence against a contributing unit)', before === 5 && quiet === 5 && healthyQuiet === 5, before + ' / ' + quiet + ' / ' + healthyQuiet);
    const e4 = (vm.runInContext('_lmFood.ents', g) as FmFoodEnt[]).find((e) => e.obs.some((c) => c.spectator === 7));
    check('played unit stalled: the pellet eaten in the main view and the one a fresh tile sees gone not drawn; the main socket pellet, the tile pellet and the unseen pellet drawn once',
        stN === 3 && stIds === '3,4' && !!e4 && e4.obs.length === 2 && st.filter((c) => !c.spectator).length === 1, stN + ' ' + stIds);
    vm.runInContext('_lmFoodSweepAt = -Infinity;', g);
    check('played unit stalled: a later sweep keeps the same pellets', drawList().length === 3);
    u.updateCells(packet([], [], [1]), 0);
    const rec = drawList();
    const recIds = rec.map((c) => (c.spectator || 0) + ':' + (c._lmRawId || c.id)).sort().join(',');
    check('played unit fresh again: its pellets back once each (pellet 5 drawn again, the pellet it removed gone), no duplicate',
        rec.length === 4 && stats().pellets === 4 && stats().observations === 6 && !rec.some((c) => c._lmRawId === 1), rec.length + ' ' + recIds + ' obs ' + stats().observations);
    LM._lmLastWorldUpdate = 0;
    t._lmWorldAt = now - 1500;
    u._lmWorldAt = now - 1500;
    check('every source stale, no fresh view: no pellet erased', drawList().length === 4, drawList().length);
    u._lmWorldAt = t._lmWorldAt = Date.now();
    u.flushCellsData();
    check('a stale unit leaving: its pellets gone, the main and tile pellets stay, its stale state forgotten', drawList().length === 2 && !(vm.runInContext('_lmFood.stale.has(3)', g) as boolean), drawList().length);
    Object.assign(LM, { integrity: undefined, srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN });
}
/* 14e. the main socket stalled */
reset();
{
    const now = Date.now();
    const sweep = (): FmCell[] => { vm.runInContext('_lmFoodSweepAt = -Infinity;', g); return drawList(); };
    const t = spect(2);
    const s = spect(5);
    t.updateCells(packet([], [{ id: 2, x: 3200, y: 3000 }, { id: 3, x: 3400, y: 3400 }], []), 0);
    s.updateCells(packet([], [{ id: 50, x: 2800, y: 2800 }, { id: 51, x: 9000, y: 9000 }], []), 0);
    const A = mainFood(13, 3001, 3000, hex(0x40a0f0));
    const A2 = mainFood(16, 3100, 3300, hex(0x40a0f0));
    const B = mainFood(14, 3201, 3000, hex(0x40a0f0));
    const C = mainFood(15, 6000, 6000, hex(0x40a0f0));
    const D = mainFood(17, 2801, 2800, hex(0x40a0f0));
    const tB = LM.indexedCells[g.lmUnitCellId(2, 2)];
    const t3 = LM.indexedCells[g.lmUnitCellId(3, 2)];
    const sD = LM.indexedCells[g.lmUnitCellId(50, 5)];
    const s51 = LM.indexedCells[g.lmUnitCellId(51, 5)];
    t._lmCoverageOk = () => true;
    t._lmServerViewDisplay = (o) => { o[0] = 2500; o[1] = 2500; o[2] = 3500; o[3] = 3500; return o; };
    s._lmCoverageOk = () => false;
    Object.assign(LM, { integrity: true, srvViewMinX: 5500, srvViewMinY: 5500, srvViewMaxX: 6500, srvViewMaxY: 6500 });
    LM._lmLastWorldUpdate = now;
    t._lmWorldAt = s._lmWorldAt = now;
    const has = (l: FmCell[], c: FmCell): boolean => l.indexOf(c) >= 0;
    const all7 = (l: FmCell[]): boolean => l.length === 7 && has(l, A) && has(l, A2) && [B, tB].some((c) => has(l, c)) && has(l, C) && [D, sD].some((c) => has(l, c)) && has(l, t3) && has(l, s51);
    const food0 = LM.food.slice();
    const idx0 = LM.food.map((c) => c._foodIdx).join();
    const ind0 = Object.keys(LM.indexedCells).sort().join();
    const pools = (): string => (t._lmFoodPool || []).length + '/' + (s._lmFoodPool || []).length;
    const pool0 = pools();
    const authOk = (): boolean => LM.food.length === food0.length && LM.food.every((c, i) => c === food0[i]) && LM.food.map((c) => c._foodIdx).join() === idx0 &&
        Object.keys(LM.indexedCells).sort().join() === ind0 && food0.every((c) => !c.removed && LM.indexedCells[c.id] === c) && !LM.removedCells.length && pools() === pool0;
    check('main stall: all fresh, all 7 pellets drawn', all7(sweep()), drawList().length);
    s._lmWorldAt = now - 1500;
    check('main stall: main fresh, a stale spectator copy with a main copy (D) and every main pellet in the tile\'s fresh view stay drawn', all7(sweep()) && vm.runInContext('_lmFood.stale.get(5)', g) === true, drawList().length);
    LM._lmLastWorldUpdate = now - 450;
    t._lmWorldAt = now - 100;
    check('main stall: the covering view newer than the main socket by less than LM_SRC_STALE_MS gives no evidence', all7(sweep()), drawList().length);
    LM._lmLastWorldUpdate = now - 1000;
    t._lmWorldAt = now - 500;
    check('main stall: the covering view\'s own last update not fresh (stale source) gives no evidence', all7(sweep()), drawList().length);
    t._lmWorldAt = now;
    t._lmCoverageOk = () => false;
    check('main stall: the covering view not verified (_lmCoverageOk) gives no evidence', all7(sweep()), drawList().length);
    t._lmCoverageOk = () => true;
    t._testFeed = false;
    const unc = sweep();
    check('main stall: the covering spectator not calibrated (its pellets out of the list) gives no evidence: every main pellet drawn', unc.length === 6 && [A, A2, B, C].every((c) => has(unc, c)) && [D, sD].some((c) => has(unc, c)) && has(unc, s51), unc.length);
    t._testFeed = true;
    check('main stall: no evidence so far, LM.food and the pools untouched', authOk(), pools());
    const out = sweep();
    check('main stall, view newer than it: A, A2 and D (the stale spectator copy with the main copy) not drawn; B (the fresh spectator has it), C (outside the view), t3 and s51 drawn',
        out.length === 4 && [B, tB].some((c) => has(out, c)) && has(out, C) && has(out, t3) && has(out, s51) && ![A, A2, D, sD].some((c) => has(out, c)), out.length);
    check('main stall: only the drawing changed: LM.food, its slots, LM.indexedCells, the objects and the pellet pools as they were; the copies still in their connection\'s index',
        authOk() && !A._lmFoodEnt && !D._lmFoodEnt && !sD._lmFoodEnt && !sD.removed && g.lmObsOfSource(5).has(sD) && !!B._lmFoodEnt && B._lmFoodEnt === tB._lmFoodEnt, pools());
    t.updateCells(packet([], [], []), 0);
    const inc = sweep();
    check('main stall: an incremental update that does not send B again keeps B drawn (no removal), the others as they were',
        inc.length === 4 && [B, tB].some((c) => has(inc, c)) && !!B._lmFoodEnt && B._lmFoodEnt.obs.length === 2 && !tB.removed && has(inc, t3), inc.length);
    vm.runInContext('lmFoodRebuild()', g);
    const reb = sweep();
    check('main stall: a rebuild of the list is swept again, no pellet twice', reb.length === 4 && ![A, A2, D, sD].some((c) => has(reb, c)) && new Set(reb).size === 4 && authOk(), reb.length);
    A2.removeCell();
    LM._lmLastWorldUpdate = Date.now();
    const rec = drawList();
    const st = stats();
    check('main fresh again: its pellets back once each (A, D), the one its own update removed (A2) gone, nothing twice',
        rec.length === 6 && [A, B, C, D, t3, s51].every((c) => has(rec, c) || (c === B && has(rec, tB))) && !has(rec, A2) && new Set(rec).size === 6 && st.observations === 7 && !vm.runInContext('_lmFoodMainOut', g),
        rec.length + ' obs ' + st.observations);
    s._lmWorldAt = Date.now();
    const rec2 = drawList();
    check('the stale spectator fresh again: its copy of D back in D\'s entry, still drawn once', rec2.length === 6 && !!D._lmFoodEnt && D._lmFoodEnt === sD._lmFoodEnt && stats().observations === 8, rec2.length + ' obs ' + stats().observations);
    LM._lmLastWorldUpdate = 0;
    Object.assign(LM, { integrity: undefined, srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN });
}
/* 15. rebuild while unverified */
reset();
{
    const a = spect(1);
    const b = spect(2);
    a.updateCells(packet([], [{ id: 1, x: 100, y: 100 }, { id: 2, x: 900, y: 900 }], []), 0);
    b.updateCells(packet([], [{ id: 5, x: 3000, y: 3000 }], []), 0);
    drawList();
    a._testFeed = false;
    vm.runInContext('lmFoodRebuild()', g);
    a._testFeed = true;
    check('rebuild while a connection is unverified, verified again before the frame: its pellets drawn', drawList().length === 3, drawList().length);
    const e0 = (vm.runInContext('_lmFood.ents', g) as FmFoodEnt[]).find((e) => e.rep.spectator === 2)!;
    const m = mainFood(7, 3001, 3000, hex(0x40a0f0));
    const ents = vm.runInContext('_lmFood.ents', g) as FmFoodEnt[];
    const l = drawList();
    check('a main copy coming after a spectator copy: drawn in the same entry', ents.length === 3 && m._lmFoodEnt === e0 && l[e0.slot] === m && e0.x === 3001 && e0.obs.length === 2, ents.length);
}
/* 16. dense food past LM_FOOD_COMP_MAX */
{
    const MAX = vm.runInContext('LM_FOOD_COMP_MAX', g) as number;
    const TOL = vm.runInContext('LM_FOOD_TOL', g) as number;
    const mk = (seed: number) => { let s = seed; return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; };
    vm.runInContext('var _tCap = 0, _tBks = 0, _tBksMax = 0, _tGather = _lmFoodGather; _lmFoodGather = function (o, f) { var r = _tGather(o, f), b = _lmFoodW.bks; if (_lmFoodW.capped) _tCap++; if (b.length > _tBksMax) _tBksMax = b.length; for (var i = 0; i < b.length; i++) if (b[i] != null) _tBks++; return r; };', g);
    const ents = (): FmFoodEnt[] => vm.runInContext('_lmFood.ents', g) as FmFoodEnt[];
    const sig = (): string => ents().map((e) => e.obs.map((c) => c.spectator + ':' + c._lmRawId).sort().join(',')).sort().join(' ');
    const sound = (): boolean => ents().every((e) => new Set(e.obs.map((c) => c.spectator)).size === e.obs.length && e.obs.every((c) => Math.hypot(c._lmFoodX - e.rep._lmFoodX, c._lmFoodY - e.rep._lmFoodY) <= TOL && Math.abs(c._lmFoodS - e.rep._lmFoodS) <= 1));
    const K = 10;
    const pos = (rnd: () => number): [number, number] => [Math.floor(rnd() * 30) * 3 + Math.round((rnd() - 0.5) * 6), Math.floor(rnd() * 10) * 3 + Math.round((rnd() - 0.5) * 6)];
    const runs = [0, 1, 2].map((shuffle) => {
        reset();
        vm.runInContext('_tCap = 0', g);
        const sps = Array.from({ length: K }, (_, k) => spect(k + 1));
        const rnd = mk(7);
        const t0 = process.hrtime.bigint();
        for (let i = 0; i < 1500; i++) {
            const k = Math.floor(rnd() * K);
            const [x, y] = pos(rnd);
            sps[k].updateCells(packet([], [{ id: 1000 + i, x, y, size: 10 }], []), 0);
        }
        const start = sig();
        if (shuffle) {
            g._tRnd = mk(100 + shuffle);
            vm.runInContext('_lmFood.grid.forEach(function (b) { for (var i = b.length - 1; i > 0; i--) { var j = Math.floor(_tRnd() * (i + 1)), t = b[i]; b[i] = b[j]; b[j] = t; } for (i = 0; i < b.length; i++) b[i].bslot = i; })', g);
        }
        const ev: string[] = [];
        const er = mk(11);
        let ok = true;
        for (let i = 0; i < 300; i++) {
            const k = Math.floor(er() * K);
            if (er() < 0.5) sps[k].updateCells(packet([], [], [1000 + Math.floor(er() * 1500)]), 0);
            else { const [x, y] = pos(er); sps[k].updateCells(packet([], [{ id: 5000 + i, x, y, size: 10 }], []), 0); }
            ev.push(sig());
            if (i % 30 === 0) ok = ok && sound();
        }
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        return { start, ev, ok: ok && sound(), caps: vm.runInContext('_tCap', g) as number, ms, n: ents().length, obs: stats().observations };
    });
    let first = -1;
    for (let i = 0; i < runs[0].ev.length && first < 0; i++) if (runs.some((r) => r.ev[i] !== runs[0].ev[i])) first = i;
    check('dense food: the same groups with the entries in another order in their buckets, 300 changes past ' + MAX + ' copies (' + runs[0].caps + ' searches at the limit): the same groups after each', runs.every((r) => r.start === runs[0].start) && runs[0].caps > 100 && first < 0, 'first other result at change ' + first);
    check('dense food: no entry with two copies of one connection or a hidden copy past ' + TOL + ' from its drawn copy', runs.every((r) => r.ok));
    /* PX-INDEX-EXACT-WORK B: a search over several bucket neighbourhoods (the last one with fewer
     * buckets) borrows no bucket after it ends; the scratch array is kept, at most 3x3 long */
    const bksMax = vm.runInContext('_tBksMax', g) as number;
    check('dense food: every borrowed bucket reference cleared after each search (scratch kept, ' + bksMax + ' <= 9 long)', vm.runInContext('_tBks', g) === 0 && bksMax > 1 && bksMax <= 9, vm.runInContext('_tBks', g));
    console.log('info dense food: ' + runs[0].obs + ' copies in one place, ' + runs[0].n + ' pellets drawn; 1500 copies + 300 changes ' + runs.map((r) => r.ms.toFixed(1)).join(' / ') + ' ms');
    for (const KC of [6, 12]) {
        const pel: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) pel.push({ x: 2000 + i * 6, y: 2000 + j * 6 });
        const res: Array<{ n: number; mixed: number; once: number; ok: boolean; groups: boolean }> = [];
        let caps = 0;
        for (const seed of [1, 2, 3]) {
            reset();
            vm.runInContext('_tCap = 0', g);
            const rnd = mk(seed * 13);
            const sps = Array.from({ length: KC }, (_, k) => spect(k + 1));
            const live = new Set<number>();
            const put = (k: number, i: number): void => {
                const x = pel[i].x + Math.floor(rnd() * 3) - 1;
                const y = pel[i].y + Math.floor(rnd() * 3) - 1;
                sps[k].updateCells(packet([], [{ id: 100 + i, x, y, size: 10, color: (i * 7919 + k * 104729) & 0xffffff }], []), 0);
                live.add(k * 100 + i);
            };
            for (let step = 0; step < 1500; step++) {
                const k = Math.floor(rnd() * KC);
                const i = Math.floor(rnd() * pel.length);
                if (live.has(k * 100 + i) && rnd() < 0.4) {
                    sps[k].updateCells(packet([], [], [100 + i]), 0);
                    live.delete(k * 100 + i);
                } else put(k, i);
            }
            for (let k = 0; k < KC; k++) for (let i = 0; i < pel.length; i++) if (!live.has(k * 100 + i)) put(k, i);
            caps += vm.runInContext('_tCap', g) as number;
            const by = ents().map((e) => new Set(e.obs.map((c) => c._lmRawId)));
            res.push({ n: by.length, mixed: by.filter((s) => s.size > 1).length, once: new Set(by.map((s) => [...s][0])).size, ok: sound(), groups: ents().map((e) => e.obs.length === KC).every(Boolean) });
        }
        check('dense food: 36 pellets 6 apart seen by ' + KC + ' connections (' + 36 * KC + ' copies, ' + caps + ' searches at the limit), 3 histories: each pellet drawn once, no entry with two pellets\' copies', caps > 0 && res.every((r) => r.n === 36 && r.mixed === 0 && r.once === 36 && r.ok && r.groups), res.map((r) => r.n + '/' + r.mixed).join(' '));
    }
    const iso = spect(13);
    iso.updateCells(packet([], [{ id: 900, x: 2045, y: 2000, size: 10 }], []), 0);
    const loneEnt = ents().find((e) => e.obs.some((c) => c.spectator === 13));
    const cols = (): string => ents().map((e) => e.rep._lmRawId + '=' + e.color).sort().join(' ');
    const before = sig();
    const colBefore = cols();
    drawList();
    vm.runInContext('lmFoodReplaceAll()', g);
    drawList();
    check('dense food: a Rotate Map flip (every copy placed again) gives the same pellets in their colours', sig() === before && cols() === colBefore && stats().pellets === 37, stats().pellets);
    const le = ents().find((e) => e.obs.some((c) => c.spectator === 13))!;
    const s14 = spect(14);
    s14.updateCells(packet([], [{ id: 901, x: 2046, y: 2000, size: 10 }], []), 0);
    const slot = le.slot;
    iso.updateCells(packet([], [], [900]), 0);
    check('dense food: a lone pellet next to the dense place stays lone, its drawn copy leaving moves it (same entry and slot)', !!loneEnt && !!le.lone && le.slot === slot && le.rep.spectator === 14 && le.x === 2046 && stats().pellets === 37, le && le.lone + '/' + le.slot);
    vm.runInContext('_lmFoodGather = _tGather', g);
}
/* 17. raw id index & reuse */
reset();
{
    const prim = (c: FmCell): string => {
        const o: Record<string, unknown> = {};
        const rec = c as unknown as Record<string, unknown>;
        for (const k of Object.keys(c)) if (k !== 'time' && k !== 'updateTime' && (rec[k] === null || typeof rec[k] !== 'object')) o[k] = rec[k];
        return JSON.stringify(o);
    };
    const uid = (raw: number, n: number): number => g.lmUnitCellId(raw, n);
    let sp = spect(1);
    sp._lmAnchors = []; sp._lmAnchorNext = 0;
    sp.updateCells(packet([], [{ id: 70, x: 300, y: 300 }, { id: 71, x: 340, y: 300, size: 40, food: false, name: 'bob' }], []), 0);
    const ids = vm.runInContext('lmObsIds(1)', g) as Map<number, FmCell>;
    const p70 = LM.indexedCells[uid(70, 1)];
    const b71 = LM.indexedCells[uid(71, 1)];
    check('raw id index: each cell of the connection under its raw id, as in LM.indexedCells', !!ids && ids.get(70) === p70 && ids.get(71) === b71 && ids.size === 2);
    sp.updateCells(packet([], [{ id: 71, x: 350, y: 300, size: 41, food: false }], []), 0);
    check('raw id index: a known cell updated in place (no second cell)', LM.indexedCells[uid(71, 1)] === b71 && b71.targetX === 350 && LM.cells.length === 1 && ids.size === 2);
    const a70 = p70._lmAnchored!;
    sp.updateCells(packet([], [], [70]), 0);
    check('raw id index: a removed cell leaves it', !ids.has(70) && p70.removed && !LM.indexedCells[uid(70, 1)]);
    sp.updateCells(packet([], [{ id: 72, x: 500, y: 520, size: 12 }], []), 0);
    const p72 = LM.indexedCells[uid(72, 1)];
    check('removed pellet reused for the next pellet of its connection', p72 === p70 && !p72.removed && p72._lmRawId === 72 && p72.x === 500 && p72.id === uid(72, 1) && ids.get(72) === p72);
    check('reused pellet: its old anchor dead, the new one its own', !!a70 && !g.lmAnchorLive(a70, 1) && !!p72._lmAnchored && p72._lmAnchored.rawX === 500 && g.lmAnchorLive(p72._lmAnchored, 1));
    check('reused pellet: listed once (foodMulti, the connection index, the food list)', LM.foodMulti.filter((c) => c === p72).length === 1 && g.lmObsOfSource(1).has(p72) && !!p72._lmFoodEnt && drawList().filter((c) => c === p72).length === 1);
    const keysReused = Object.keys(p72).join();
    const primReused = prim(p72);
    sp.updateCells(packet([[71, 72]], [], []), 0);
    sp.updateCells(packet([], [{ id: 73, x: 600, y: 620, size: 12 }], []), 0);
    check('eaten pellet reused for the next pellet', LM.indexedCells[uid(73, 1)] === p70 && !p70._lmEaten && !p70.removed);
    reset();
    sp = spect(1);
    sp._lmAnchors = []; sp._lmAnchorNext = 0;
    sp.updateCells(packet([], [{ id: 71, x: 340, y: 300, size: 40, food: false, name: 'bob' }], []), 0);
    sp.updateCells(packet([], [{ id: 72, x: 500, y: 520, size: 12 }], []), 0);
    const fresh = LM.indexedCells[uid(72, 1)];
    check('reused pellet: the fields of a new pellet, in the same order, with the same values', Object.keys(fresh).join() === keysReused && prim(fresh) === primReused, prim(fresh) + ' vs ' + primReused);
    fresh.redrawed = 1;
    sp.updateCells(packet([], [], [72]), 0);
    sp.updateCells(packet([], [{ id: 74, x: 700, y: 720, size: 12 }], []), 0);
    check('a pellet drawn as a cell is not reused', LM.indexedCells[uid(74, 1)] !== fresh && fresh.removed);
    const old74 = LM.indexedCells[uid(74, 1)];
    LM.indexedCells = {};
    sp.updateCells(packet([], [{ id: 74, x: 700, y: 720, size: 12 }], []), 0);
    const new74 = LM.indexedCells[uid(74, 1)];
    check('LM.indexedCells replaced: a record not found there makes a new cell, as before', !!new74 && new74 !== old74 && (vm.runInContext('lmObsIds(1)', g) as Map<number, FmCell>).get(74) === new74);
}
/* 18. pellet pool's references */
reset();
{
    const prim = (c: FmCell): string => {
        const o: Record<string, unknown> = {};
        const rec = c as unknown as Record<string, unknown>;
        for (const k of Object.keys(c)) if (k !== 'time' && k !== 'updateTime' && k !== '_lmEatenT' && (rec[k] === null || typeof rec[k] !== 'object')) o[k] = rec[k];
        return JSON.stringify(o);
    };
    const uid = (raw: number, n: number): number => g.lmUnitCellId(raw, n);
    let sp = spect(1);
    sp._lmAnchors = []; sp._lmAnchorNext = 0;
    sp.updateCells(packet([], [{ id: 80, x: 300, y: 300 }, { id: 81, x: 340, y: 300, size: 40, food: false, name: 'eve' }], []), 0);
    const p80 = LM.indexedCells[uid(80, 1)];
    const pts = p80.points;
    const ptsV = p80.pointsVel;
    pts.push({ x: 1 }); ptsV.push(0);
    drawList();
    sp.fix3x = 0.5;
    drawList();
    sp.fix3x = 0;
    sp.updateCells(packet([[81, 80]], [], []), 0);
    const ids = vm.runInContext('lmObsIds(1)', g) as Map<number, FmCell>;
    const pool = (): number => sp._lmFoodPool.length;
    const pooled = pool();
    sp._lmFoodRelease(p80);
    check('released once: a second release of the same pellet does not pool it twice', pooled === 1 && pool() === 1, pooled + ' / ' + pool());
    sp.updateCells(packet([], [{ id: 82, x: 500, y: 520, size: 12 }], []), 0);
    const p82 = LM.indexedCells[uid(82, 1)];
    check('reused pellet: the same jelly arrays, emptied (no array made for it)', p82 === p80 && p82.points === pts && p82.pointsVel === ptsV && !pts.length && !ptsV.length);
    check('reused pellet: the old raw id is in no index, the new one is', !ids.has(80) && ids.get(82) === p82 && !LM.indexedCells[uid(80, 1)] && !p82._lmEaten && !p82.removed);
    sp.updateCells(packet([[81, 80]], [], [80]), 0);
    check('a late eat or removal of the old raw id leaves the successor alone', !p82.removed && ids.get(82) === p82 && !!p82._lmFoodEnt && drawList().includes(p82));
    const keysReused = Object.keys(p82).join();
    const primReused = prim(p82);
    reset();
    sp = spect(1);
    sp._lmAnchors = []; sp._lmAnchorNext = 0;
    sp.updateCells(packet([], [{ id: 81, x: 340, y: 300, size: 40, food: false, name: 'eve' }], []), 0);
    sp.updateCells(packet([], [{ id: 82, x: 500, y: 520, size: 12 }], []), 0);
    const fresh = LM.indexedCells[uid(82, 1)];
    drawList();
    check('pellet reused after a long life (list, new transform, eaten): the fields of a new pellet, same order and values', Object.keys(fresh).join() === keysReused && prim(fresh) === primReused, prim(fresh) + ' vs ' + primReused);
    const many: PktCell[] = [];
    for (let i = 0; i < 300; i++) many.push({ id: 1000 + i, x: 1000 + i * 30, y: 2000 });
    sp.updateCells(packet([], many, []), 0);
    sp.updateCells(packet([], [], many.map((c) => c.id)), 0);
    const cap = vm.runInContext('LM_SPECT_FOOD_POOL', g) as number;
    check('pool bounded: ' + cap + ' kept of 300 removed', sp._lmFoodPool.length === cap, sp._lmFoodPool.length);
    sp.resetConnectionState();
    check('a new socket (resetConnectionState) drops the old socket\'s spare pellets', sp._lmFoodPool.length === 0);
    sp._lmAnchors = []; sp._lmAnchorNext = 0;
    sp.updateCells(packet([], [{ id: 90, x: 700, y: 700 }], []), 0);
    const p90 = LM.indexedCells[uid(90, 1)];
    const a90 = p90._lmAnchored!;
    const liveBefore = g.lmAnchorLive(a90, sp.connectionGeneration);
    vm.runInContext('lmObsResetAll(); LM.indexedCells = {}; LM.foodMulti = [];', g);
    sp.flushCellsData();
    check('whole-world reset: the orphaned pellet is removed and its anchor no evidence', liveBefore && p90.removed && !g.lmAnchorLive(a90, sp.connectionGeneration));
    sp.updateCells(packet([], [{ id: 90, x: 700, y: 700 }], []), 0);
    const n90 = LM.indexedCells[uid(90, 1)];
    check('whole-world reset: the same raw id again is a new pellet (the orphan is not revived or reused)', !!n90 && n90 !== p90 && !n90.removed && p90.removed && sp._lmFoodPool.indexOf(p90) < 0);
    /* #80 D2: lmObsResetAll stays the one complete reset and runs its three owners in the old order:
     * the per-source index (lmObsClearIndex, mb-observations.js), the food list, the looks */
    const order = vm.runInContext(`(function () {
        var seen = [], keep = { a: lmObsClearIndex, b: _lmFoodOff, c: typeof lmMbLooksReset === 'function' ? lmMbLooksReset : null };
        lmObsClearIndex = function () { seen.push('index:' + _lmSrcObs.size); keep.a(); seen.push('index cleared:' + _lmSrcObs.size); };
        _lmFoodOff = function () { seen.push('food'); keep.b(); };
        lmMbLooksReset = function () { seen.push('looks'); if (keep.c) keep.c(); };
        try { lmObsResetAll(); } finally { lmObsClearIndex = keep.a; _lmFoodOff = keep.b; if (keep.c) lmMbLooksReset = keep.c; else delete globalThis.lmMbLooksReset; }
        return seen.join();
    })()`, g) as string;
    check('whole-world reset order: index (emptied first), then food, then looks', /^index:[1-9]\d*,index cleared:0,food,looks$/.test(order), order);
}

/* #112 FM-C04-B extra: the hand-over easing (the real lmMbHandoff and _lmMbEase, cut here after the
 * other sections) through the real spectator parser (Spect.updateCells: lmObsVelocity, then the
 * interpolation start from the drawn place, the packet's target and time) and the real Cell.moveCell:
 * a Full Map queue burst (three packets of one tile handled in one millisecond: each starts from the
 * drawn place, no old gap added again), a later packet, and a socket generation replacement (the
 * eased copy removed by the flush, the same raw id on the new socket a new cell that takes no old
 * gap). The ease never changes a packet target or a speed. */
{
    const fnOf = (name: string): string => {
        const a = src.indexOf('\nfunction ' + name + '(');
        if (a < 0) throw new Error(name + ' not found in ogario.v4.js');
        return src.slice(a + 1, src.indexOf('\n}\n', a) + 3);
    };
    const lineOf = (head: string): string => {
        const a = src.indexOf(head);
        if (a < 0) throw new Error(head + ' not found in ogario.v4.js');
        return src.slice(a, src.indexOf('\n', a));
    };
    const easeAt = src.indexOf('var _lmMbEase = {');
    vm.runInContext([lineOf('var LM_MB_SPEED_MS = '), lineOf('var LM_MB_NEW_SPEED = '), fnOf('_lmMbSpeed'), fnOf('_lmMbTwinTol'), fnOf('lmMbHandoff'),
        src.slice(easeAt, src.indexOf('\n};\n', easeAt) + 4)].join('\n'), g);
    type EaseG = { lmMbHandoff(a: FmCell, b: FmCell): boolean; _lmMbEase: { n: number; on(t: number): void; at: Array<{ c: FmCell | null }> } };
    const eg = g as unknown as EaseG;
    const run = (mode: 'burst' | 'later' | 'none' | 'socket') => {
        reset();
        vm.runInContext('_lmMbEase.n = 0;', g);
        g.defaultmapsettings.animation = 120;
        g.defaultmapsettings.suckAnimation = false;
        const s1 = spect(1), s2 = spect(2);
        /* the parser's packet clock (Spect.updateCells: this.time = Date.now()) */
        clock = LM.time = 1000;
        s1.updateCells(packet([], [{ id: 5, x: 1010, y: 500, size: 40, food: false, color: 0x2060a0 }], []), 0);
        s2.updateCells(packet([], [{ id: 6, x: 1000, y: 500, size: 40, food: false, color: 0x2060a0 }], []), 0);
        const from = LM.indexedCells[g.lmUnitCellId(5, 1)], to = LM.indexedCells[g.lmUnitCellId(6, 2)];
        const x0 = to.x, ok = eg.lmMbHandoff(from, to), gap = to.x - x0;
        const frame = (t: number, cells: FmCell[]): boolean => {
            LM.time = t;
            for (const c of cells) (c as FmCell & { moveCell(): void }).moveCell();
            const before = cells.map((c) => [c.targetX, c.targetY, c.targetSize, c._lmVX, c._lmVY].join());
            eg._lmMbEase.on(t);
            return cells.some((c, i) => [c.targetX, c.targetY, c.targetSize, c._lmVX, c._lmVY].join() !== before[i]);
        };
        /* (a burst: the tile's queue hands the next packets over in the same millisecond as the
         * hand-over, before the next frame) */
        let mutated = mode === 'burst' ? false : frame(1010, [to]);
        const drawn = to.x;
        let cell = to, base = NaN;
        if (mode === 'burst' || mode === 'later') {
            /* the tile's queue hands three packets over in one slice, in the millisecond of the
             * packet the hand-over eased (burst), or one packet later (later) */
            const xs = mode === 'burst' ? [1004, 1008, 1012] : [1012];
            clock = mode === 'burst' ? 1000 : 1011;
            for (const x of xs) s2.updateCells(packet([], [{ id: 6, x, y: 500, size: 40, food: false, color: 0x2060a0 }], []), 0);
            /* the drawn place each packet started from: the last one's interpolation start */
            base = to.startX! + (to.targetX - to.startX!) * Math.min(1, (1040 - (to as FmCell & { updateTime: number }).updateTime) / 120);
        } else if (mode === 'socket') {
            /* a new socket (generation 2): the old socket's cells go with the flush, the same raw id is a new cell */
            s2.connectionGeneration = 2;
            s2.flushCellsData();
            clock = 1010;
            s2.updateCells(packet([], [{ id: 6, x: 1000, y: 500, size: 40, food: false, color: 0x2060a0 }], []), 0);
            cell = LM.indexedCells[g.lmUnitCellId(6, 2)];
            base = cell.x;
        }
        mutated = frame(1040, [cell]) || mutated;
        return { ok, gap, drawn, x: cell.x, base, start: cell.startX, easing: eg._lmMbEase.n, mutated, removed: to.removed, same: cell === to, x0 };
    };
    let clock = 0;
    const realDate = g.Date as DateConstructor;
    g.Date = Object.assign(Object.create(realDate) as DateConstructor, { now: () => clock });
    let rs;
    try {
        rs = { burst: run('burst'), later: run('later'), none: run('none'), socket: run('socket') };
    } finally {
        g.Date = realDate;
    }
    const txt = JSON.stringify(rs);
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
    check('FM-C04-B parser: a hand-over through the spectator parser eases its gap, and with no packet since the ease goes on (' + rs.none.gap.toFixed(1) + ')',
        rs.none.ok && rs.none.gap !== 0 && rs.none.easing === 1 && !rs.none.mutated && rs.none.x !== rs.none.x0, txt);
    check('FM-C04-B parser: a Full Map queue burst (three packets in one ms) and a later packet start from the drawn place; the old gap is not added again, the targets and speeds untouched',
        rs.burst.ok && rs.burst.easing === 0 && near(rs.burst.x, rs.burst.base) && !rs.burst.mutated &&
        rs.later.ok && rs.later.easing === 0 && near(rs.later.x, rs.later.base) && !rs.later.mutated, txt);
    check('FM-C04-B parser: a socket generation replacement removes the eased copy; the same raw id on the new socket is a new cell drawn at its packet place, no old gap',
        rs.socket.ok && rs.socket.removed && !rs.socket.same && rs.socket.easing === 0 && near(rs.socket.x, rs.socket.base) && !rs.socket.mutated, txt);
}

/* #74 W1-W3: the PixiJS food layer in the Canvas2D order (over the map and help layers), its one veto
 * (ink already on the #canvas bridge) and its colours, with the real methods of the rebuilt source */
{
    /* one drawRender member of the rebuilt source, as written there ("name(...) {" to its "},") */
    const member = (name: string): string => {
        const a = src.indexOf('\n        ' + name + '(');
        const b = src.indexOf('\n        },\n', a);
        if (a < 0 || b < 0) throw new Error('not found in ogario.v4.js: ' + name);
        return src.slice(a + 1, b + 11);
    };
    /* W1: the grid, helper rings and debris go under the map layer (straight or through the render
     * texture); the food layer stays where the stage has it, after the help layer */
    interface Box { name: string; parent: Box | null; children: Box[]; visible?: boolean; removeChild(c: Box): void; addChild(c: Box): void; addChildAt(c: Box, i: number): void; getChildIndex(c: Box): number }
    const box = (name: string): Box => ({
        name, parent: null, children: [],
        removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parent = null; },
        addChild(c) { this.children.push(c); c.parent = this; },
        addChildAt(c, i) { this.children.splice(i, 0, c); c.parent = this; },
        getChildIndex(c) { return this.children.indexOf(c); }
    });
    const stage = box('stage'), group = box('group'), layers: Record<string, Box> = {};
    for (const k of ['bg', 'sprite', 'grid', 'map', 'rings', 'help', 'food', 'debris', 'under', 'bridge']) {
        layers[k] = box(k);
        stage.addChild(layers[k]);
    }
    const elFood = { visible: true };
    const P = { stage, gridGroup: group, layers, gridSprite: layers.sprite, gridInRT: true as boolean | null, msaa: true, ringPx: 0,
        canvas: { width: 1830, height: 824 }, grid: { visible: true }, parts: [elFood] };
    const W = vm.runInNewContext('({ _lmPixiRingRtAt: 2, _lmPixiGridRtPx: 4e6,\n' + member('_lmPixiGridPlace') + '\n' + member('_lmPixiGridDraw') + '})', {}) as {
        _lmPixiGridPlace(P: unknown, rt: boolean): void; _lmPixiGridDraw(P: unknown): void;
    };
    const names = (b: Box): string => b.children.map((c) => c.name).join();
    W._lmPixiGridDraw(P);
    check('W1: straight, the stage order is bg, grid, rings, debris, map, help, food, under, bridge (food over the map and help layers)',
        P.gridInRT === false && names(stage) === 'bg,sprite,grid,rings,debris,map,help,food,under,bridge', names(stage));
    W._lmPixiGridPlace(P, true);
    check('W1: through the render texture, grid, rings and debris in its group, the food layer still after the help layer',
        names(group) === 'grid,rings,debris' && names(stage) === 'bg,sprite,map,help,food,under,bridge', names(group) + ' / ' + names(stage));
    check('W1: the deformed Expanding Land food mesh is in the food layer and asks for no render texture of the gridGl layers',
        /m\.label = 'lm-el-food';(?:(?!_lmPxRT)[\s\S])*?P\.layers\.food\.addChild\(m\);/.test(member('_lmPixiLandBuild')));

    /* W1/W2: the PixiJS food gate: native whenever #canvas holds no ink yet this frame (its own
     * instrumented context proves it), whatever sectors, borders, border glow, virus ranges, waves
     * or Battle Royale show (they lie under the food layer now); Canvas2D on #canvas otherwise */
    const gateEnv = {
        LM: { gameMode: ':battleroyale', Waves: [{}], mapOffsetFixed: true, isLegendWorld: false, mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071 },
        defaultmapsettings: { borderGlow: true, showBgSectors: true, virusesRange: true, showMapBorders: true },
        defaultSettings: { bordersWidth: 20, borderGlowSize: 60 }
    };
    const G = vm.runInNewContext('({' + member('_lmFoodGpuOk') + '})', gateEnv) as {
        _lmFoodGpuOk(): boolean; _lmPixi: unknown; ctx: unknown; scale: number; camX: number; camY: number; canvasWidth: number; canvasHeight: number;
        _lmPixiActive(): boolean; _lmPixiCanvasActive(): boolean; ensureLegendWorldMapMaterialWebGL(): boolean;
    };
    const PP: { food: unknown[]; inkCtx: unknown; ink: number } = { food: [{}], inkCtx: null, ink: 0 };
    const ink: { _lmPxInk: boolean; _lmPxInkOwner: unknown } = { _lmPxInk: true, _lmPxInkOwner: PP };
    PP.inkCtx = ink;
    let canvasBackend = false;
    Object.assign(G, { _lmPixi: PP, ctx: ink, scale: 1, camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080,
        _lmPixiActive: () => true, _lmPixiCanvasActive: () => canvasBackend, ensureLegendWorldMapMaterialWebGL: () => true });
    const clean = G._lmFoodGpuOk();
    PP.ink = 3;
    const inked = G._lmFoodGpuOk();
    PP.ink = 0;
    ink._lmPxInkOwner = {};
    const stranger = G._lmFoodGpuOk();
    ink._lmPxInkOwner = PP;
    PP.inkCtx = null;
    const unproved = G._lmFoodGpuOk();
    PP.inkCtx = ink;
    canvasBackend = true;
    const off = G._lmFoodGpuOk();
    canvasBackend = false;
    check('W2: PixiJS food is native with sectors, virus ranges, border glow, Battle Royale and waves on while #canvas has no ink this frame',
        clean === true, clean);
    check('W2: ... and goes to Canvas2D when #canvas has ink, its context is not proved ours or absent, or the PixiJS canvas backend draws',
        !inked && !stranger && !unproved && !off, [inked, stranger, unproved, off].join());
    G._lmPixi = null;
    const noPixiSectors = G._lmFoodGpuOk();
    Object.assign(gateEnv.LM, { gameMode: ':ffa', Waves: [] });
    Object.assign(gateEnv.defaultmapsettings, { borderGlow: false, showBgSectors: false, virusesRange: false, showMapBorders: false });
    const noPixiPlain = G._lmFoodGpuOk();
    check('W2: without PixiJS no GPU food (the gridGl layer is retired, #74 R): the Canvas2D painters draw it', noPixiSectors === false && noPixiPlain === false, [noPixiSectors, noPixiPlain].join());

    /* W2: the Canvas2D ring fallback keeps the food off the GPU only when it drew on #canvas itself,
     * not on a PixiJS stand-in context (drawHelpers through _lmPixiWith: the help layer, under the food) */
    function Stand(this: unknown): void { /* a stand-in context */ }
    const ops = { save() { }, restore() { }, beginPath() { }, moveTo() { }, arc() { }, stroke() { }, setLineDash() { } };
    Object.assign(Stand.prototype, ops);
    const RF = vm.runInNewContext('({' + member('_drawCanvasRingsFallback') + '})', {}) as {
        _drawCanvasRingsFallback(players: unknown[], off: number, col: string, a: number, mult: number, lw: number, dashed: boolean, urgent: boolean): boolean;
        ctx: unknown; _lmFoodUnder: boolean; _lmPxCtxC: unknown;
    };
    Object.assign(RF, { _lmPxCtxC: Stand, _lmOverlayPositive: (v: unknown, d: number) => (Number(v) > 0 ? Number(v) : d),
        getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y }), _lmThreatAlpha: (_p: unknown, a: number) => a });
    const players = [{ x: 10, y: 20, size: 50 }];
    RF.ctx = new (Stand as unknown as new () => object)();
    RF._lmFoodUnder = false;
    const drewStand = RF._drawCanvasRingsFallback(players, 0, '#ffffff', 0.5, 1, 4, false, false);
    const under = (): boolean => RF._lmFoodUnder;
    const flagStand = under();
    RF.ctx = Object.assign({}, ops);
    const drewReal = RF._drawCanvasRingsFallback(players, 0, '#ffffff', 0.5, 1, 4, false, false);
    const flagReal = under();
    check('W2: the ring fallback on a PixiJS stand-in context leaves the food native; on #canvas it keeps it on #canvas',
        drewStand && !flagStand && drewReal && flagReal, [drewStand, flagStand, drewReal, flagReal].join());

    /* O4: the opponent bubbles (drawBubbleCircles) the same: drawHelpers runs through _lmPixiWith, so
     * this.ctx is the stand-in there and the bubbles leave the food native; on #canvas they keep it there */
    const BC = vm.runInNewContext('({' + member('drawBubbleCircles') + '})', {}) as {
        drawBubbleCircles(ctx: unknown, players: unknown[] | null, scale: number, width: number, alpha: number, stroke: string): void;
        ctx: unknown; _lmFoodUnder: boolean; _lmPxCtxC: unknown;
    };
    let bubbles = 0;
    Object.assign(BC, { _lmPxCtxC: Stand, _lmThreatAlpha: (_p: unknown, a: number) => a, _lmDrawGradBubble: () => { bubbles++; } });
    const opp = [{ x: 10, y: 20, size: 50, targetX: 30, targetY: 40 }];
    const bubbleFlag = (ctx: unknown, list: unknown[] | null, real: unknown): boolean => {
        BC.ctx = real;
        BC._lmFoodUnder = false;
        BC.drawBubbleCircles(ctx, list, 1, 4, 0.75, '#ff4040');
        return BC._lmFoodUnder;
    };
    const stand = new (Stand as unknown as new () => object)();
    const real2d = Object.assign({}, ops);
    const bStand = bubbleFlag(stand, opp, stand);
    const bReal = bubbleFlag(real2d, opp, real2d);
    const bOther = bubbleFlag(Object.assign({}, ops), opp, real2d);
    const bEmpty = bubbleFlag(real2d, [], real2d);
    const bNull = bubbleFlag(real2d, null, real2d);
    check('O4: the opponent bubbles on a PixiJS stand-in context (this.ctx while drawHelpers runs through _lmPixiWith) leave the food native',
        !bStand, String(bStand));
    check('O4: ... on #canvas (this.ctx) they keep the food on #canvas; on another context, an empty or a missing list they do not',
        bReal && !bOther && !bEmpty && !bNull && bubbles === 3, [bReal, bOther, bEmpty, bNull, bubbles].join());

    /* W3: any CSS colour as the canvas reads it back (a 1 x 1 canvas that takes the colours of
     * this table and keeps its fill for any other, as a canvas keeps it for an unknown colour) */
    const table: Record<string, string> = { '#000000': '#000000', '#ffffff': '#ffffff', red: '#ff0000', 'rgb(0, 128, 255)': '#0080ff',
        'hsl(120, 100%, 50%)': '#00ff00', 'rgba(255,0,0,1)': '#ff0000', '#00ff0080': 'rgba(0, 255, 0, 0.5)', transparent: 'rgba(0, 0, 0, 0)' };
    let made = 0;
    const doc = { createElement: () => { made++; let fill = '#000000'; return { width: 0, height: 0, getContext: () => ({ get fillStyle() { return fill; }, set fillStyle(v: string) { if (v in table) fill = table[v]; } }) }; } };
    const memberSrc = '({' + member('_lmFoodCssHex') + '\n' + member('_lmFoodRGB') + '\n' + member('_lmFoodFlat') + '})';
    const C = vm.runInNewContext(memberSrc, { document: doc }) as {
        _lmFoodRGB(c: unknown): number[] | null;
        _lmFoodFlat(T: Record<string, unknown>, list: unknown[], rb: boolean, fs: number, fc: string, box: number[] | null): boolean;
    };
    const rgb = (c: unknown): string => { const v = C._lmFoodRGB(c); return v ? v.map((x) => Math.round(x * 255)).join(' ') : 'null'; };
    const got = ['#abc', '#a0b0c0', 'red', 'rgb(0, 128, 255)', 'hsl(120, 100%, 50%)', 'rgba(255,0,0,1)', '#00ff0080', 'transparent', 'nonsense', 'currentColor', 12].map(rgb);
    check('W3: #rgb / #rrggbb as before; rgb(), hsl(), names and an opaque alpha form natively, as the canvas reads them',
        got.slice(0, 6).join(',') === '170 187 204 255,160 176 192 255,255 0 0 255,0 128 255 255,0 255 0 255,255 0 0 255', got.join(','));
    check('W3: translucent colours natively with their alpha (rgba() as the canvas reads them back)', got.slice(6, 8).join(',') === '0 255 0 128,0 0 0 0', got.join(','));
    check('W3: unknown and currentcolor colours (and non-strings) stay with Canvas2D', got.slice(8).every((v) => v === 'null') && made === 1, got.join(',') + ' canvases ' + made);
    /* a translucent colour is one path fill in Canvas2D (laid once where its pellets overlap): the list
     * is marked (T.tr: PixiJS draws each such colour's pellets under a filter of its alpha, gridGl
     * leaves the list to Canvas2D) */
    const Tt: Record<string, unknown> = {};
    const tr = (a: unknown[]): unknown => C._lmFoodFlat(Tt, a, true, 0, '#ff0000', null) && Tt.tr;
    const withTr = tr([{ x: 0, y: 0, size: 10, color: '#00ff0080' }, { x: 14, y: 14, size: 10, color: '#00ff0080' }, { x: 5, y: 0, size: 10, color: 'red' }]);
    const opaque = tr([{ x: 0, y: 0, size: 10, color: 'red' }, { x: 5, y: 5, size: 10, color: 'rgb(0, 128, 255)' }]);
    check('W3: a list with a translucent colour is marked (T.tr), an opaque one is not',
        withTr === true && opaque === false, [withTr, opaque].join());
    const T: Record<string, unknown> = {};
    const flatOk = C._lmFoodFlat(T, [{ x: 1, y: 2, size: 10, color: 'red' }, { x: 3, y: 4, size: 10, color: 'rgb(0, 128, 255)' }], true, 0, '#ff0000', null);
    check('W3: rainbow food in named and rgb() colours is packed for the GPU (two colour groups)',
        flatOk && (T.cols as number[][]).length === 2 && T.n === 2, String(flatOk));
    const C2 = vm.runInNewContext(memberSrc, {}) as { _lmFoodRGB(c: unknown): number[] | null };
    check('W3: without a document (no canvas) only #rgb / #rrggbb are native', !!C2._lmFoodRGB('#fff') && C2._lmFoodRGB('red') === null);
}

console.log(fail ? fail + ' check(s) failed' : 'all fullmapfood checks passed');
process.exit(fail ? 1 : 0);
