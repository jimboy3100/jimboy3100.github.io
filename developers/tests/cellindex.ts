/* Cell list membership: every list a cell can be in (LM.cells, food, viruses, foodMulti,
 * playerCells, playerCellsMulti, removedCells) stores the cell's slot, and -1 means "not in
 * it", so removing a cell never scans a list. The real code runs in a vm: the cell class
 * (removeCell, moveCell, reset), sortCells, the frame's compaction, the virus range
 * switch and the removed-cell loop from ogario/ogario.v4.js, and the multibox unit packet
 * handler from ogario/spect.js. Array.prototype.indexOf/includes are counted, so the checks
 * are on the work done, not only on the result: body, food, virus, own and multibox removals,
 * bulk disappearance, and lists after a sort, compaction, unit packets and pool reuse.
 * (Ids listed once, with no pass over the world for duplicates.) A unit's own-cell index
 * (opcode 32 before or after the record, raw id reuse, eat, remove list, ClearAll, close) and
 * socket generations that never repeat for a new Spect with a reused number.
 * node developers/tests/cellindex.js
 * (LM_SRC=<ogario.v4.js> LM_SPECT=<spect.js> runs it on other copies and prints their counts) */
'use strict';
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
import vm = require('vm');
import fs = require('fs');
const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
const src = read(process.env.LM_SRC || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const spectSrc = read(process.env.LM_SPECT || _lmResolvePath('ogario/' + ('spect.js')));
let fail = 0;
const check = (n: string, c: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

/* source between two markers */
function slice(from: string, to: string, plus?: boolean): string {
    const a = src.indexOf(from), b = src.indexOf(to, a + 1);
    if (a < 0 || b < 0) throw new Error('not found in ogario.v4.js: ' + (a < 0 ? from : to));
    return src.slice(a, b + (plus ? to.length : 0));
}
/* from a marker to the brace that closes its first block (skips strings and comments) */
function block(from: string): string {
    const a = src.indexOf(from);
    if (a < 0) throw new Error('not found in ogario.v4.js: ' + from);
    let i = src.indexOf('{', a), depth = 0;
    for (; i < src.length; i++) {
        const ch = src[i], nx = src[i + 1];
        if (ch === '/' && nx === '/') { i = src.indexOf('\n', i); continue; }
        if (ch === '/' && nx === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { for (i++; src[i] !== ch; i++) if (src[i] === '\\') i++; continue; }
        if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) return src.slice(a, i + 1);
    }
    throw new Error('unclosed block: ' + from);
}

/* the frame's active-cell compaction: from its first statement to the jelly comment after it */
function compaction(): string {
    const t = slice('var _cW = 0;', '* JELLY PHYSICS\n                 * CURRENT-FRAME PREPARATION');
    return t.slice(0, t.lastIndexOf('/*'));
}

interface CellObj {
    id: number;
    x: number;
    y: number;
    size: number;
    targetX?: number;
    targetY?: number;
    targetSize?: number;
    startX?: number;
    startY?: number;
    startSize?: number;
    time?: number;
    updateTime?: number;
    alpha?: number;
    spectator?: number;
    redrawed?: number;
    invisible?: boolean;
    removed?: boolean;
    isFood?: boolean;
    isVirus?: boolean;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
    _deathSlowMo?: boolean;
    _lmDrawNoText?: boolean;
    _renderSuppressed?: boolean;
    _lmFoodEnt?: unknown;
    _lmGen?: number;
    accID?: number;
    fbID?: string;
    _cellsIdx: number;
    _foodIdx: number;
    _virusIdx: number;
    _foodMultiIdx: number;
    _playerIdx: number;
    _playerMultiIdx: number;
    _removedIdx: number;
    _lmOwnIdx: number;
    _lmOwner: SpectObj | null;
    removeCell(): void;
    [key: string]: unknown;
}
interface SpectObj {
    number: number;
    player?: boolean;
    integrity?: boolean;
    active?: boolean | null;
    foodCalibrated?: boolean;
    nick?: string;
    time?: number;
    connectionGeneration: number;
    playerCellIDs: number[];
    _lmOwnIds: Set<number>;
    _lmLife?: number;
    removePlayerCell?: boolean;
    resetConnectionState(): void;
    sendCursor?: () => void;
    _lmFeedOk?: () => boolean;
    _lmOwnDrop(c: CellObj): boolean;
    getOwnPlayerCells(): CellObj[];
    handleMessage(dv: DataView): void;
    updateCells(buf: Buffer, off: number): void;
    connect(): void;
    closeConnection(): void;
}
interface CellIdxLM {
    cells: (CellObj | null)[];
    food: (CellObj | null)[];
    viruses: (CellObj | null)[];
    foodMulti: (CellObj | null)[];
    playerCells: (CellObj | null)[];
    playerCellIDs: number[];
    playerCellsMulti: (CellObj | null)[] | null;
    removedCells: (CellObj | null)[];
    indexedCells: Record<number | string, CellObj>;
    fbOnline: { id: number; fbId: string }[];
    time: number;
    viewX?: number;
    viewY?: number;
    removePlayerCell?: boolean;
    _lmCellOrder: (a: Partial<CellObj> | null, b: Partial<CellObj> | null) => number;
    sortCells(): void;
    [key: string]: unknown;
}
interface CellIdxGlobal {
    console: { log(): void; warn(): void; error: typeof console.error };
    Date: DateConstructor;
    Math: Math;
    JSON: JSON;
    Buffer: typeof Buffer;
    window?: CellIdxGlobal;
    LM: CellIdxLM;
    C: new (id: number, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean, a: boolean, b: boolean, c: boolean) => CellObj;
    pool: CellObj[];
    getPooledCell(id: number, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean, a: boolean, b: boolean, c: boolean): CellObj;
    indexedPush(arr: unknown[], c: unknown, k: string): void;
    Spect: { prototype: SpectObj; new (opts?: Record<string, unknown>): SpectObj };
    scan: { calls: number; lists: number; elems: number };
    lmUnitCellId(id: number, n: number): number;
    lmObsUntrack(c: CellObj): void;
    compact(): void;
    virusRangeOn: (this: { _virusesRangeWasOn: boolean }) => void;
    removedLoop: (this: { ctx: Record<string, unknown>; drawLegendWorldDeformedCanvasCell(c: CellObj): void }) => void;
    stallSnap(now: number): void;
    camX?: number;
    camY?: number;
    lmMbPlayerEvent?: (t: string, p: SpectObj) => void;
    createLegendWebSocket?: () => { readyState: number; close(): void };
    _lmFbFriend?: (list: { id: number; fbId: string }[], id: number) => { id: number; fbId: string } | undefined;
}

const gObj: Record<string, unknown> = { console: { log() { }, warn() { }, error: console.error }, Date, Math, JSON, Buffer };
gObj.window = gObj;
vm.createContext(gObj);
vm.runInContext([
    slice('var LM_UNIT_ID_STEP = ', 'var _lmMbGridTime = -1;'),
    /* the per-connection index and the reconciled food list */
    slice('var _lmSrcObs = new Map();', 'var LM_MB_RING_MIN_SCREEN_PX'),
    'var _DEATH_SLOWMO_ANIM = 600;',
    'var defaultmapsettings = { virusesRange: true, animation: 120, shortMass: false, virMassShots: false };',
    'var defaultSettings = { foodColor: "#5000ff" };',
    'var application = { mbSlots: [], selectedOldProfile: 0 }, profiles = [];',
    'function lmMultiboxPositionTwin() { return null; }',
    /* the cell class with the list helpers before it */
    slice('    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n', true),
    'window.legendmod1 = ogarbasicassembly;',
    'window.lmCellIdx = typeof lmIdxOf === "function" ? { push: indexedPush, of: lmIdxOf, remove: lmIdxRemove, filter: lmIdxFilter } : undefined;',
    'this.C = ogarbasicassembly; this.pool = ogarCellPool; this.getPooledCell = getPooledCell; this.indexedPush = indexedPush;',
    'var LM = { cells: [], food: [], viruses: [], foodMulti: [], playerCells: [], playerCellIDs: [], playerCellsMulti: [], removedCells: [], indexedCells: {}, fbOnline: [], time: 0,',
    slice('        sortCells() {', '        calculatePlayerMassAndPosition() {'),
    '};',
    'window.legendmod = LM; var legendmod = LM;',
    /* frame pieces of renderFrame, each run as in the frame */
    'this.compact = function () { var i, cell;', compaction(), '};',
    'this.virusRangeOn = function () {', block('if (!this._virusesRangeWasOn && LM.cells && LM.viruses) {'), '};',
    'this.removedLoop = function () {', (src.includes('var _removedCtx =') ? slice('var _removedCtx =', 'for (var i = LM.removedCells.length - 1; i >= 0; i--) {') : '') + block('for (var i = LM.removedCells.length - 1; i >= 0; i--) {'), '};',
    'this.stallSnap = function (_now) { var i;', block('if (LM.time && (_now - LM.time) > 1000) {'), '};',
    'this.LM = LM;'
].join('\n'), gObj);
/* lmStateTable of lib-guard.js (STATE-2), the body of a tile's and a unit's state steps */
vm.runInContext(sourcePaths.readOpcodeReaders() + sourcePaths.readStateTable() + spectSrc + '\nthis.Spect = Spect;', gObj);

/* count every indexOf/includes, and those on the indexed lists */
vm.runInContext(`var __scan = { calls: 0, lists: 0, elems: 0 };
(function () {
    var io = Array.prototype.indexOf, inc = Array.prototype.includes;
    function listed(a) { var L = LM; return a === L.cells || a === L.food || a === L.viruses || a === L.foodMulti || a === L.playerCells || a === L.playerCellsMulti || a === L.removedCells; }
    Array.prototype.indexOf = function () { __scan.calls++; if (listed(this)) { __scan.lists++; __scan.elems += this.length; } return io.apply(this, arguments); };
    Array.prototype.includes = function () { __scan.calls++; if (listed(this)) { __scan.lists++; __scan.elems += this.length; } return inc.apply(this, arguments); };
})();
this.scan = __scan;`, gObj);

const g = gObj as unknown as CellIdxGlobal;
const LM = g.LM, C = g.C, scan = g.scan;
const LISTS: readonly [keyof CellIdxLM, string][] = [['cells', '_cellsIdx'], ['food', '_foodIdx'], ['viruses', '_virusIdx'], ['foodMulti', '_foodMultiIdx'], ['playerCells', '_playerIdx'], ['playerCellsMulti', '_playerMultiIdx'], ['removedCells', '_removedIdx']];
const counts: { name: string; lists: number; elems: number; calls: number }[] = [];
/* list scans while fn runs */
function scans(name: string, fn: () => void) {
    const c0 = scan.calls, l0 = scan.lists, e0 = scan.elems;
    fn();
    const r = { name, lists: scan.lists - l0, elems: scan.elems - e0, calls: scan.calls - c0 };
    counts.push(r);
    return r;
}
/* every member sits at its stored slot */
function consistent(): string {
    for (const [k, p] of LISTS) {
        const a = LM[k] as (CellObj | null)[] | null;
        if (!a) continue;
        for (let i = 0; i < a.length; i++) {
            const item = a[i];
            if (item && item[p] !== i) return String(k) + '[' + i + ']';
        }
    }
    return '';
}
let nextId = 1;
const rnd = (() => { let s = 7; return (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; })();
function body(opts?: { id?: number; size?: number; food?: boolean; virus?: boolean; own?: boolean }): CellObj {
    const o = opts || {};
    const c = new C(o.id || nextId++, rnd() * 10000, rnd() * 10000, o.size || 30 + Math.floor(rnd() * 300), '#ff0000', !!o.food, !!o.virus, false, false, false);
    if (o.food) g.indexedPush(LM.food, c, '_foodIdx');
    else {
        if (o.virus) g.indexedPush(LM.viruses, c, '_virusIdx');
        g.indexedPush(LM.cells, c, '_cellsIdx');
    }
    if (o.own) { c.isPlayerCell = true; g.indexedPush(LM.playerCells, c, '_playerIdx'); LM.playerCellIDs.push(c.id); }
    LM.indexedCells[c.id] = c;
    return c;
}
/* empty lists made in the vm, so their indexOf is the counted one */
function reset(): void {
    for (const [k] of LISTS) LM[k] = vm.runInContext('[]', gObj);
    LM.indexedCells = {}; LM.playerCellIDs = vm.runInContext('[]', gObj) as number[]; LM.removePlayerCell = false;
}

/* A sparse, reverse-ordered world must not disable the sorting budget.
 * Match the old stable insertion-sort order within each contiguous run,
 * keep holes intact until frame compaction, and verify native fallback runs. */
reset();
{
    const originalOrder = LM._lmCellOrder;
    let comparisons = 0;
    LM._lmCellOrder = function (a, b) { comparisons++; return originalOrder(a, b); };
    const a = LM.cells as (Partial<CellObj> | null)[];
    a.length++;
    for (let run = 0; run < 3; run++) {
        for (let i = 2500; i > 0; i--) {
            const c: Partial<CellObj> = { size: Math.floor(i / 2), id: i % 2, _cellsIdx: a.length };
            a.push(c);
        }
        if (run === 0) a.push(null);
        else a.length++;
    }
    const expected = a.slice();
    for (let start = 0; start < expected.length;) {
        if (!expected[start]) { start++; continue; }
        let end = start + 1;
        while (end < expected.length && expected[end]) end++;
        const sorted = expected.slice(start, end).sort(originalOrder);
        for (let i = 0; i < sorted.length; i++) expected[start + i] = sorted[i];
        start = end;
    }
    LM.sortCells();
    LM._lmCellOrder = originalOrder;
    check('sparse reverse sort: bounded native fallback, stable runs and unchanged holes',
        comparisons > 0 && comparisons < 250000 &&
        a.length === expected.length &&
        Array.from({ length: a.length }, (_, i) => i).every(i =>
            (i in a) === (i in expected) && a[i] === expected[i] &&
            (!a[i] || a[i]!._cellsIdx === i)));
}

/* The first frame after a stall (hidden tab) snaps every cell to its target; an empty slot
 * in LM.cells must not stop it (it threw there and the frame was lost, the cells after the
 * slot and the camera kept their old positions). */
reset();
{
    const a = LM.cells, c1 = body(), c2 = body();
    a.length++;
    const c3 = body();
    for (const c of [c1, c2, c3]) { c.targetX = c.x + 50; c.targetY = c.y - 50; c.targetSize = c.size + 5; }
    LM.time = 1000; LM.viewX = 123; LM.viewY = 456;
    let err: unknown = null;
    try { g.stallSnap(5000); } catch (e) { err = e; }
    check('stall snap with an empty slot in LM.cells: no error, every cell and the camera snapped',
        !err && [c1, c2, c3].every(c => c.x === c.targetX && c.y === c.targetY && c.size === c.targetSize && c.time === 5000) &&
        g.camX === 123 && g.camY === 456);
    LM.time = 0;
}

/* ---- a dense world: bodies, food, viruses, own cells, sorted by the real sortCells ---- */
reset();
const bodies: CellObj[] = [], foods: CellObj[] = [], viruses: CellObj[] = [], own: CellObj[] = [];
for (let i = 0; i < 1000; i++) bodies.push(body());
for (let i = 0; i < 10000; i++) foods.push(body({ food: true, size: 10 }));
for (let i = 0; i < 50; i++) viruses.push(body({ virus: true, size: 100 }));
for (let i = 0; i < 8; i++) own.push(body({ own: true }));
for (const c of LM.cells) if (c) c.size = 30 + Math.floor(rnd() * 300);
LM.sortCells();
check('dense world: the real sortCells keeps every stored slot right', consistent() === '');
/* a nearly sorted frame: only a few cells grow (the insertion sort moves just those) */
for (let i = 0; i < 20; i++) LM.cells[Math.floor(rnd() * LM.cells.length)]!.size += 5;
LM.sortCells();
check('sortCells on a nearly sorted list: slots still right', consistent() === '');
let r = scans('500 body removals', () => { for (let i = 0; i < 500; i++) bodies[i].removeCell(); });
check('500 body removals: no list scan (were LM.cells + both player lists + viruses)', r.lists === 0 && consistent() === '' && LM.cells.length === 1000 + 50 + 8 - 500);
r = scans('5000 food removals', () => { for (let i = 0; i < 5000; i++) foods[i].removeCell(); });
check('5000 food removals: no scan of LM.cells, foodMulti or the player lists', r.lists === 0 && LM.food.length === 5000 && consistent() === '');
r = scans('50 virus removals', () => { for (const v of viruses) v.removeCell(); });
check('50 virus removals (virus range on): no scan, virus list empty', r.lists === 0 && LM.viruses.length === 0 && !LM.cells.some(c => c && c.isVirus));
r = scans('4 own cell removals', () => { for (let i = 0; i < 4; i++) own[i].removeCell(); });
check('own cell removals: no list scan, playerCells and playerCellIDs follow', r.lists === 0 && LM.removePlayerCell === true && LM.playerCells.length === 4 && LM.playerCellIDs.length === 4 && consistent() === '');
check('removed cells are out of every list', ![...bodies.slice(0, 500), ...foods.slice(0, 5000), ...viruses, ...own.slice(0, 4)].some(c => LISTS.some(([k]) => (LM[k] as (CellObj | null)[]).includes(c) && k !== 'removedCells')));

/* ---- frame compaction: cells flagged removed are dropped ---- */
const rest = bodies.slice(500);
for (let i = 0; i < 100; i++) rest[i].removed = true;
/* a unit cell (spectator 1) under a raw id the main connection also uses: another cell
 * (ids are per connection), kept and drawn (it was dropped from LM.cells by id) */
const masters = rest.slice(100, 120), copies: CellObj[] = [];
for (const m of masters) {
    const cp = body({ id: g.lmUnitCellId(m.id, 1) });
    cp.spectator = 1;
    copies.push(cp);
}
r = scans('compaction', () => g.compact());
check('compaction drops flagged cells, keeps unit cells with a main raw id, slots right, no scan', r.lists === 0 && consistent() === '' && copies.every(c => c._cellsIdx >= 0 && LM.cells.includes(c) && !c.invisible) && !rest.slice(0, 100).some(c => LM.cells.includes(c)));
r = scans('300 removals after compaction', () => { for (let i = 100; i < 400; i++) rest[i].removeCell(); });
check('removals after compaction: no list scan', r.lists === 0 && consistent() === '');

/* ---- virus range switched on with viruses already known ---- */
reset();
const vr: CellObj[] = [];
for (let i = 0; i < 1000; i++) body();
for (let i = 0; i < 60; i++) { const v = new C(nextId++, 0, 0, 100, '#0f0', false, true, false, false, false); g.indexedPush(LM.cells, v, '_cellsIdx'); vr.push(v); }
r = scans('virus range switched on', () => g.virusRangeOn.call({ _virusesRangeWasOn: false }));
check('virus range on: known viruses added without scanning the virus list', r.lists === 0 && LM.viruses.length === 60 && consistent() === '');
r = scans('60 virus removals', () => { for (const v of vr) v.removeCell(); });
check('those viruses then leave in O(1)', r.lists === 0 && LM.viruses.length === 0);

/* ---- multibox unit packets (spect.js updateCells): cells, food, viruses, own unit cells ---- */
reset();
for (let i = 0; i < 200; i++) body();
const sp = Object.create(g.Spect.prototype) as SpectObj;
Object.assign(sp, { number: 1, player: true, integrity: true, active: true, foodCalibrated: true, nick: 'Unit', playerCellIDs: [], time: 0 });
/* its transform counts as verified (spect.js _lmFeedOk): its pellets feed the food list */
sp._lmFeedOk = function () { return true; };
const OWN_IDS: number[] = [], unitIds: number[] = [];
for (let i = 0; i < 16; i++) OWN_IDS.push(900000 + i);
/* the unit keeps its own cell ids in the stored (unit) form */
sp.playerCellIDs = OWN_IDS.map(id => g.lmUnitCellId(id, 1));
interface PacketCellSpec { id: number; x: number; y: number; size: number; food?: boolean; virus?: boolean }
/* agar.io update body: eats, cells (id, x, y, size, flags[, ext]), 0, removes */
function packet(eats: readonly [number, number][], cells: readonly PacketCellSpec[], removes: readonly number[]): Buffer {
    const b = Buffer.alloc(4 + eats.length * 8 + cells.length * 16 + 4 + 2 + removes.length * 4);
    let o = 0;
    b.writeUInt16LE(eats.length, o); o += 2;
    for (const [a, v] of eats) { b.writeUInt32LE(a, o); b.writeUInt32LE(v, o + 4); o += 8; }
    for (const c of cells) {
        b.writeUInt32LE(c.id, o); b.writeInt32LE(c.x, o + 4); b.writeInt32LE(c.y, o + 8); b.writeUInt16LE(c.size, o + 12); o += 14;
        if (c.food) { b.writeUInt8(128, o++); b.writeUInt8(1, o++); } else b.writeUInt8(c.virus ? 1 : 0, o++);
    }
    b.writeUInt32LE(0, o); o += 4;
    b.writeUInt16LE(removes.length, o); o += 2;
    for (const id of removes) { b.writeUInt32LE(id, o); o += 4; }
    return b.slice(0, o);
}
const add: PacketCellSpec[] = [];
for (const id of OWN_IDS) add.push({ id, x: 100, y: 100, size: 60 });
for (let i = 0; i < 300; i++) add.push({ id: 500000 + i, x: 200, y: 200, size: 40 + i % 200 });
for (let i = 0; i < 400; i++) add.push({ id: 600000 + i, x: 300, y: 300, size: 10, food: true });
for (let i = 0; i < 20; i++) add.push({ id: 700000 + i, x: 400, y: 400, size: 100, virus: true });
for (const c of add) unitIds.push(c.id);
r = scans('unit packet: 736 new cells', () => sp.updateCells(packet([], add, []), 0));
const ucell = (id: number): CellObj => LM.indexedCells[g.lmUnitCellId(id, 1)];
check('unit packet: cells, food, viruses and own unit cells all stored with their slots', consistent() === '' && LM.playerCellsMulti!.length === 16 && LM.foodMulti.length === 400 && LM.viruses.length === 20 && ucell(500000)._cellsIdx >= 0);
check('unit packet: its pellets go to the food list, not LM.cells', ucell(600000)._cellsIdx === -1 && !!ucell(600000)._lmFoodEnt && !LM.cells.some(c => c && c.isFood));
check('unit packet: own-cell checks on new cells do not scan playerCellsMulti', r.lists === 0);
LM.sortCells();
/* a main cell with the same raw id does not touch the unit's cell */
const back = ucell(500001), mainCopy = body({ id: 500001 });
g.compact();
check('the frame keeps a unit cell whose raw id the main connection also uses', !back._renderSuppressed && back._cellsIdx >= 0 && LM.cells.includes(back) && consistent() === '');
mainCopy.removeCell();
r = scans('unit packet: update of a kept cell', () => sp.updateCells(packet([], [{ id: 500001, x: 210, y: 210, size: 41 }], []), 0));
check('an updated unit cell stays in LM.cells once, without a scan', r.lists === 0 && LM.cells.filter(c => c === back).length === 1 && consistent() === '');
/* the unit eats 8 of its foods, 4 own cells are eaten, the rest goes out of view */
const eats: [number, number][] = [];
for (let i = 0; i < 8; i++) eats.push([OWN_IDS[15], 600000 + i]);
for (let i = 0; i < 4; i++) eats.push([500000, OWN_IDS[i]]);
const outOfView = unitIds.filter(id => !OWN_IDS.slice(0, 4).includes(id) && !(id >= 600000 && id < 600008));
r = scans('unit packet: 12 eats, ' + outOfView.length + ' removes', () => sp.updateCells(packet(eats, [], outOfView), 0));
check('unit eats and removes (multibox food, bodies, viruses, own unit cells): no list scan', r.lists === 0 && consistent() === '');
check('unit lists empty afterwards, main cells untouched', LM.playerCellsMulti!.length === 0 && LM.foodMulti.length === 0 && LM.viruses.length === 0 && LM.cells.length === 200);

/* ---- pool reuse: a recycled cell starts outside every list ---- */
reset();
const pooled: CellObj[] = [];
for (let i = 0; i < 200; i++) { const c = body({ virus: i % 2 === 0 }); pooled.push(c); }
for (const c of pooled) { c.removeCell(); g.pool.push(c); }
const reused: CellObj[] = [];
for (let i = 0; i < 200; i++) { const c = g.getPooledCell(nextId++, 0, 0, 50, '#fff', false, false, false, false, false); g.indexedPush(LM.cells, c, '_cellsIdx'); reused.push(c); }
check('pool reuse: reset() marks the object absent from every list but the new one', reused.every(c => c._virusIdx === -1 && c._foodIdx === -1 && c._playerIdx === -1 && c._removedIdx === -1));
r = scans('200 removals of reused cells', () => { for (const c of reused) c.removeCell(); });
check('removals of reused cells: no list scan', r.lists === 0 && LM.cells.length === 0);

/* ---- bulk disappearance: removedCells and the fade ---- */
reset();
const gone: CellObj[] = [];
for (let i = 0; i < 2000; i++) { const c = body(); c.redrawed = 1; gone.push(c); }
const hidden = gone.slice(0, 300), slow = gone.slice(300, 310);
for (const c of hidden) c.invisible = true;
for (const c of slow) c._deathSlowMo = true;
LM.time = 1000;
for (const c of gone) { c.time = c.updateTime = 1000; c.startX = c.x; c.startY = c.y; c.startSize = c.size; c.targetX = c.x + 50; c.targetY = c.y; c.targetSize = c.size; }
r = scans('2000 removals at once (100 twice)', () => { for (const c of gone) c.removeCell(); for (let i = 0; i < 100; i++) gone[i].removeCell(); });
check('bulk disappearance: each cell queued once, no scan', r.lists === 0 && LM.removedCells.length === 2000 && consistent() === '');
const frame = { drawLegendWorldDeformedCanvasCell() { }, ctx: {} };
LM.time = 1060;
r = scans('fade frame at half time', () => g.removedLoop.call(frame));
const vis = gone.slice(310);
check('half way: nobody dropped, the fade is at 0.5 (unchanged animation)', r.lists === 0 && LM.removedCells.length === 2000 && Math.abs(vis[0].alpha! - 0.5) < 1e-9 && Math.abs(vis[0].x - (vis[0].startX! + 25)) < 1e-9);
LM.time = 1130;
r = scans('fade frame after the fade time', () => g.removedLoop.call(frame));
check('after the fade: visible and hidden cells dropped without a scan, slow-motion deaths stay', r.lists === 0 && LM.removedCells.length === 10 && slow.every(c => LM.removedCells.includes(c)) && consistent() === '');
LM.time = 1700;
g.removedLoop.call(frame);
check('slow-motion deaths dropped after their 600 ms', LM.removedCells.length === 0);

reset();
{
    const c = body({ size: 80 });
    c.redrawed = 1;
    c.invisible = true;
    c._lmDrawNoText = true;
    LM.time = 2000;
    c.time = c.updateTime = LM.time;
    c.startX = c.x; c.startY = c.y; c.startSize = c.size;
    c.targetX = c.x; c.targetY = c.y; c.targetSize = c.size;
    c.removeCell();

    LM.time = 2130;
    let draws = 0;
    const broken = {
        ctx: {},
        drawLegendWorldDeformedCanvasCell(cell: CellObj) {
            draws++;
            if (cell !== c || cell._lmDrawNoText !== true) throw Error('unexpected draw');
            throw Error('injected paint failure');
        }
    };
    const f = scans('expired hidden fade with paint failure', () => g.removedLoop.call(broken));
    check('PX-55: faulting expired cell still removed O(1)',
        draws === 1 && LM.removedCells.length === 0 && c._removedIdx === -1 && f.lists === 0 && consistent() === '');
    check('PX-55: prior no-text state restored', c._lmDrawNoText === true);
}
reset();
{
    const old = body({ size: 80 }), keep = body({ size: 80 });
    for (const c of [old, keep]) {
        c.redrawed = 1;
        c.invisible = true;
        LM.time = 3000;
        c.time = c.updateTime = LM.time;
        c.startX = c.x; c.startY = c.y; c.startSize = c.size;
        c.targetX = c.x; c.targetY = c.y; c.targetSize = c.size;
        c.removeCell();
    }
    keep._deathSlowMo = true;
    LM.time = 3130;
    const seen: CellObj[] = [];
    const f = scans('faulting fade with live swap survivor', () => g.removedLoop.call({
        ctx: {},
        drawLegendWorldDeformedCanvasCell(c: CellObj) {
            seen.push(c);
            if (c === old) throw Error('injected paint failure');
        }
    }));
    check('PX-55: swap survivor drawn once and index repaired',
        seen.length === 2 && seen[0] === keep && seen[1] === old &&
        LM.removedCells.length === 1 && LM.removedCells[0] === keep &&
        keep._removedIdx === 0 && old._removedIdx === -1 &&
        f.lists === 0 && consistent() === '');
}

/* ---- a unit's own cells (spect.js _lmAdoptOwn / _lmOwnDrop): its own index, playerCellIDs and
 * the aggregate playerCellsMulti, whichever of the opcode 32 and the record comes first ---- */
reset();
for (let i = 0; i < 50; i++) body();
{
    const mk = (n: number): SpectObj => {
        const u = Object.create(g.Spect.prototype) as SpectObj;
        Object.assign(u, { number: n, player: true, integrity: true, foodCalibrated: true, nick: 'U' + n, time: 0, connectionGeneration: 40 + n });
        u.resetConnectionState();
        u.sendCursor = function () { };
        u._lmFeedOk = function () { return true; };
        return u;
    };
    const u = mk(2), v = mk(3);
    let drops = 0;
    const realDrop = g.Spect.prototype._lmOwnDrop;
    u._lmOwnDrop = function (c: CellObj) { const r = realDrop.call(this, c); if (r) drops++; return r; };
    const own32 = (sp: SpectObj, id: number): void => { const d = new DataView(new ArrayBuffer(5)); d.setUint8(0, 32); d.setUint32(1, id, true); sp.handleMessage(d); };
    const rec = (id: number): PacketCellSpec => ({ id, x: 100 + id % 7, y: 100, size: 60 });
    const upd = (sp: SpectObj, eats: readonly [number, number][], recs: readonly PacketCellSpec[], removes: readonly number[]): void => sp.updateCells(packet(eats, recs, removes), 0);
    const uc = (id: number, n?: number): CellObj => LM.indexedCells[g.lmUnitCellId(id, n || 2)];
    /* the unit's index, ids and the aggregate agree, every slot right */
    const ownOk = (sp: SpectObj): boolean => {
        const o = sp.getOwnPlayerCells();
        return o.every((c, i) => c._lmOwnIdx === i && c._lmOwner === sp && !c.removed && c.isPlayerCell && LM.playerCellsMulti![c._playerMultiIdx] === c) &&
            sp.playerCellIDs.length === sp._lmOwnIds.size && sp.playerCellIDs.every((id) => sp._lmOwnIds.has(id)) && consistent() === '';
    };
    const ids = (sp: SpectObj): string => sp.playerCellIDs.map((id) => id - sp.number * 4294967296).sort((a, b) => a - b).join(',');

    /* LMEvents playerSpawned (ogario.v4.js lmMbPlayerEvent): asked once per life, at its first own cell */
    const spawned: string[] = [];
    g.lmMbPlayerEvent = (t: string, p: SpectObj) => { if (t === 'playerSpawned') spawned.push(p.number + ':' + p._lmLife); };
    own32(u, 1001);
    const pending = u.getOwnPlayerCells().length === 0 && ids(u) === '1001' && u.active === null;
    upd(u, [], [rec(1001)], []);
    check('ownership before the record: pending until the record comes, then own (index, aggregate, life 1)',
        pending && u.getOwnPlayerCells().length === 1 && uc(1001)._lmOwner === u && u.active === true && u._lmLife === 1 && ownOk(u));
    upd(u, [], [rec(1002)], []);
    const notYet = !uc(1002).isPlayerCell && uc(1002)._lmOwnIdx === -1;
    own32(u, 1002);
    own32(u, 1002);
    check('record before ownership: the known cell is adopted by opcode 32, once (32 twice), same life',
        notYet && uc(1002)._lmOwner === u && u.getOwnPlayerCells().length === 2 && ids(u) === '1001,1002' && u._lmLife === 1 && ownOk(u));
    check('playerSpawned: once for that life (the second own cell is no new life)', spawned.join() === '2:1');
    delete g.lmMbPlayerEvent;
    own32(v, 1001);
    upd(v, [], [rec(1001)], []);
    check('another unit with the same raw id: its own cell, apart from this unit\'s',
        uc(1001, 3)._lmOwner === v && uc(1001, 2)._lmOwner === u && LM.playerCellsMulti!.length === 3 && ownOk(u) && ownOk(v));

    /* getOwnPlayerCells: the index itself (no new array, no pass over playerCellsMulti) */
    const same = u.getOwnPlayerCells() === u.getOwnPlayerCells();
    const agg = LM.playerCellsMulti;
    LM.playerCellsMulti = null;
    let noScan = false;
    try { noScan = u.getOwnPlayerCells().length === 2; } catch (e) { noScan = false; }
    LM.playerCellsMulti = agg;
    check('getOwnPlayerCells: the same list every call, read without playerCellsMulti (O(own cells))', same && noScan);

    for (const id of [1003, 1004, 1005, 1006]) own32(u, id);
    upd(u, [], [1003, 1004, 1005, 1006].map(rec), []);
    const old1003 = uc(1003), old1004 = uc(1004);
    drops = 0;
    upd(u, [], [], [1003]);
    check('remove list: the own cell leaves the index, aggregate and playerCellIDs once',
        drops === 1 && old1003._lmOwner === null && old1003._lmOwnIdx === -1 && old1003._playerMultiIdx === -1 &&
        u.getOwnPlayerCells().length === 5 && ids(u) === '1001,1002,1004,1005,1006' && ownOk(u));
    upd(u, [], [rec(1003)], []);
    check('raw id reused after its removal: a new cell, not own without a new opcode 32',
        uc(1003) !== old1003 && !uc(1003).isPlayerCell && uc(1003)._lmOwner === null && u.getOwnPlayerCells().length === 5 && ownOk(u));
    own32(u, 1003);
    check('...and own again (a new incarnation) once opcode 32 names it', uc(1003)._lmOwner === u && old1003._lmOwner === null && u.getOwnPlayerCells().length === 6 && ownOk(u));
    upd(u, [], [], [1004]);
    own32(u, 1004);
    check('pending ownership does not bring back a removed record', old1004.removed && old1004._lmOwner === null && !uc(1004) &&
        u.getOwnPlayerCells().indexOf(old1004) === -1 && u.getOwnPlayerCells().length === 5 && ownOk(u));
    upd(u, [], [rec(1004)], []);
    check('...the new record under that id is the own cell', uc(1004) !== old1004 && uc(1004)._lmOwner === u && u.getOwnPlayerCells().length === 6 && ownOk(u));
    drops = 0;
    u.removePlayerCell = false;
    const eaten = uc(1005);
    upd(u, [[1001, 1005]], [], []);
    check('eat: the own victim leaves once (removeCell after it finds it gone)', drops === 1 && eaten.removed && eaten._lmOwner === null &&
        (u.removePlayerCell as boolean) === true && u.getOwnPlayerCells().length === 5 && ids(u) === '1001,1002,1003,1004,1006' && ownOk(u));
    own32(u, 1010);
    upd(u, [], [], [1010]);
    upd(u, [], [rec(1010)], []);
    check('an own id removed before its record came: forgotten, the later record is no own cell',
        !uc(1010).isPlayerCell && ids(u) === '1001,1002,1003,1004,1006' && ownOk(u));
    /* the core's removeCell() alone (no spect.js path before it): the one removal path reaches
     * _lmOwnDrop through the cell's owner */
    drops = 0;
    const direct = uc(1006);
    direct.removeCell();
    direct.removeCell();
    check('core removeCell() of an own cell: it leaves the unit\'s index, the aggregate and playerCellIDs once (_lmOwnDrop)',
        drops === 1 && direct.removed && direct._lmOwner === null && direct._lmOwnIdx === -1 && direct._playerMultiIdx === -1 &&
        u.getOwnPlayerCells().indexOf(direct) === -1 && ids(u) === '1001,1002,1003,1004' && ownOk(u));

    /* ClearAll (opcode 18 of a playing unit): all its own cells and ids go, the other unit's stay */
    const before = u.getOwnPlayerCells().slice(), aggN = LM.playerCellsMulti!.length;
    const op18 = new DataView(new ArrayBuffer(1)); op18.setUint8(0, 18);
    u.handleMessage(op18);
    check('ClearAll: the unit\'s own index, ids and aggregate entries go once, the other unit\'s cell stays',
        u.getOwnPlayerCells().length === 0 && u.playerCellIDs.length === 0 && u._lmOwnIds.size === 0 &&
        LM.playerCellsMulti!.length === aggN - before.length && before.every((c) => c._lmOwner === null && c._lmOwnIdx === -1 && c._playerMultiIdx === -1) &&
        uc(1001, 3)._lmOwner === v && ownOk(v) && consistent() === '');

    /* a closed socket: the same, and the life counter stays (a new life only at a spawn) */
    u.active = null;
    for (const id of [2001, 2002]) own32(u, id);
    upd(u, [], [rec(2001), rec(2002)], []);
    const lives = u._lmLife, kept = u.getOwnPlayerCells().slice(), gen0 = u.connectionGeneration;
    u.closeConnection();
    check('close: own cells out of the index and the aggregate once, a new generation, the life count kept',
        lives === 2 && u.getOwnPlayerCells().length === 0 && u.playerCellIDs.length === 0 && kept.every((c) => c._lmOwner === null && c.removed) &&
        LM.playerCellsMulti!.length === 1 && u.connectionGeneration > gen0 && u._lmLife === 2 && ownOk(v));
    check('a removed own cell (remove list, eat, core removeCell) is no player cell any more', !old1003.isPlayerCell && !eaten.isPlayerCell && !direct.isPlayerCell);

    /* ClearOwned (opcode 20 of a playing unit): the world stays, the cell is no own cell any more,
     * and the next record of it does not make it one again (a unit cell without owner was drawn
     * twice, in the profile colour, with the own-cell labels) */
    const kept20 = uc(1001, 3);
    const op20 = new DataView(new ArrayBuffer(1)); op20.setUint8(0, 20);
    v.handleMessage(op20);
    const cleared20 = !kept20.removed && !kept20.isPlayerCell && !kept20.isPlayerCellMulti && kept20._lmOwner === null && LM.playerCellsMulti!.length === 0;
    upd(v, [], [rec(1001)], []);
    check('ClearOwned: the unit\'s cell stays in the world but is no own cell, also after its next record',
        cleared20 && uc(1001, 3) === kept20 && !kept20.isPlayerCell && !kept20.isPlayerCellMulti && kept20._lmOwner === null &&
        LM.playerCellsMulti!.length === 0 && v.getOwnPlayerCells().length === 0 && consistent() === '');

    /* the main player's own cell removed twice leaves playerCells and playerCellIDs once */
    const m1 = body({ own: true }), m2 = body({ own: true });
    m1.removeCell(); m1.removeCell();
    check('main player: an own cell removed twice leaves playerCells and playerCellIDs once',
        LM.playerCells.length === 1 && LM.playerCells[0] === m2 && LM.playerCellIDs.length === 1 && LM.playerCellIDs[0] === m2.id && consistent() === '');
}

/* ---- socket generations: one counter for every Spect, so a new object that reuses a number
 * never gets an older (number, generation); the old object's leftover cells are not its own ---- */
reset();
{
    g.createLegendWebSocket = function () { return { readyState: 0, close() { } }; };
    const gens: string[] = [];
    const a = new g.Spect({ player: true });
    gens.push(a.number + ':' + a.connectionGeneration);
    a.connect();
    gens.push(a.number + ':' + a.connectionGeneration);
    a.updateCells(packet([], [{ id: 77, x: 5, y: 5, size: 50 }], []), 0);
    const left = LM.indexedCells[g.lmUnitCellId(77, a.number)];
    /* a dropped without its flush, its cell still listed under its number (lmObsOfSource): GP-11, b
     * is made with another number, and b's close leaves a's cell alone */
    const b = new g.Spect({ player: true });
    gens.push(b.number + ':' + b.connectionGeneration);
    b.closeConnection();
    gens.push(b.number + ':' + b.connectionGeneration);
    check("a new Spect while the old object's observations are listed: another number (GP-11), its generations repeat none of the old object's",
        a.number !== b.number && new Set(gens).size === gens.length && b.connectionGeneration > a.connectionGeneration);
    check("...and b's close does not take the old object's cell for its own", !!left && !left.removed && LM.indexedCells[g.lmUnitCellId(77, a.number)] === left);
    /* the index forgot it, the cell is still keyed (the number is free again): c is made with the same
     * number, and its record of id 77 drops the old object's cell (an older socket generation) */
    g.lmObsUntrack(left);
    const c = new g.Spect({ player: true });
    c.connect();
    gens.push(c.number + ':' + c.connectionGeneration);
    c.updateCells(packet([], [{ id: 77, x: 5, y: 5, size: 50 }], []), 0);
    const now77 = LM.indexedCells[g.lmUnitCellId(77, c.number)];
    check('a new Spect with the same number: its generations repeat none of the old ones', c.number === a.number && new Set(gens).size === gens.length);
    check("...and the old object's cell under the same key is dropped, not taken as the new one's", left.removed && !!now77 && now77 !== left && now77._lmGen === c.connectionGeneration);
    c.closeConnection();
    delete g.createLegendWebSocket;
}

/* AP-05: a unit's cell whose account id changes to one without a Facebook friend loses the old
 * friend's fbID (it stayed), as on the main connection */
reset();
{
    const u = Object.create(g.Spect.prototype) as SpectObj;
    Object.assign(u, { number: 5, player: true, integrity: true, foodCalibrated: true, nick: 'U5', time: 0, connectionGeneration: 60 });
    u.resetConnectionState();
    u.sendCursor = function () { };
    u._lmFeedOk = function () { return true; };
    /* eats 0, one record (id, x, y, size, flags 0x80, extended flag 4, u32 account id), 0, removes 0 */
    const accRec = (id: number, acc: number): Buffer => {
        const b = Buffer.alloc(28);
        b.writeUInt32LE(id, 2); b.writeInt32LE(5, 6); b.writeInt32LE(5, 10); b.writeUInt16LE(50, 14);
        b.writeUInt8(128, 16); b.writeUInt8(4, 17); b.writeUInt32LE(acc, 18);
        return b;
    };
    g._lmFbFriend = (list, id) => list.find((f) => f.id === id);
    LM.fbOnline = [{ id: 7101, fbId: 'fb7101' }];
    const c5 = (): CellObj | undefined => LM.indexedCells[g.lmUnitCellId(88, 5)];
    u.updateCells(accRec(88, 7101), 0);
    const first = c5() && c5()!.fbID;
    u.updateCells(accRec(88, 7102), 0);
    check('AP-05 unit: an account id with a friend sets fbID; a new one without a friend clears it (accID follows)',
        first === 'fb7101' && !!c5() && c5()!.accID === 7102 && c5()!.fbID === undefined);
    LM.fbOnline = [];
    delete g._lmFbFriend;
}

/* the main player's own cell count of a frame (calculatePlayerMassAndPosition) is a local: it was an
 * implicit global written every frame (strict mode: a ReferenceError for an undeclared name) */
{
    const c: Record<string, unknown> = { window: { LMEvents: { _has: () => false } }, lmPieceSound() { } };
    vm.createContext(c);
    let err: Error | null = null, m: { viewX?: number; viewY?: number; calculatePlayerMassAndPosition(): void } | null = null;
    try {
        m = vm.runInContext('"use strict"; ({\n' + slice('        calculatePlayerMassAndPosition() {', '        recalculatePlayerMass() {') + '\n})', c) as { viewX?: number; viewY?: number; calculatePlayerMassAndPosition(): void };
        Object.assign(m, { playerCells: [{ x: 10, y: 20, size: 40, targetSize: 40 }, { x: 30, y: 40, size: 20, targetSize: 20 }], play: false, recalculatePlayerMass() { }, updateMultiboxUnitPositions() { } });
        m.calculatePlayerMassAndPosition();
    } catch (e) { err = e as Error; }
    check('calculatePlayerMassAndPosition: no implicit global playersLength (runs in strict mode)' + (err ? ' [' + err.message + ']' : ''),
        !err && !('playersLength' in c) && !!m && m.viewX === 20 && m.viewY === 30);
}

/* #80 B2: the indexed lists run as their own classic script (world/cell-index.js, loaded just before
 * cell-model.js): O(1) removal, the stale slot repair, the -1 absent mark that never scans, filter and
 * clear, and exactly one food or ghost notification of the right list, in the order of the insert */
{
    const idxSrc = read('LMexpress/engine/core/world/cell-index.js');
    const calls: string[] = [];
    type Idx = { n: string; [k: string]: unknown };
    const c: Record<string, unknown> = {
        lmFoodBoxAdd: (arr: Idx[], cell: Idx) => calls.push('boxAdd:' + cell.n + ':' + arr.indexOf(cell)),
        lmFoodBoxDrop: (arr: Idx[], cell: Idx) => calls.push('boxDrop:' + cell.n + ':' + arr.indexOf(cell)),
        lmFoodAdd: (cell: Idx) => calls.push('foodAdd:' + cell.n),
        _lmFood: { on: true },
        _lmGhostHold: { mark: (cell: Idx) => calls.push('ghost:' + cell.n) }
    };
    c.window = c;
    vm.createContext(c);
    vm.runInContext(idxSrc, c);
    const f = c as unknown as {
        indexedPush(arr: Idx[], cell: Idx, k: string): void; lmIdxOf(arr: Idx[] | null, cell: Idx, k: string): number;
        lmIdxRemove(arr: Idx[] | null, cell: Idx, k: string): boolean; lmIdxFilter(arr: Idx[], k: string, keep: (x: Idx) => unknown): Idx[];
        lmIdxClear(arr: Idx[] | null, k: string): Idx[];
    };
    check('cell-index.js: a classic script of its own, the six list functions and its loaded flag',
        ['quickSwapDelete', 'indexedPush', 'lmIdxOf', 'lmIdxRemove', 'lmIdxFilter', 'lmIdxClear'].every((n) => typeof c[n] === 'function') && c._lmCore_cell_index === true);
    const a: Idx = { n: 'a', _cellsIdx: -1 }, b: Idx = { n: 'b', _cellsIdx: -1 }, d: Idx = { n: 'd', _cellsIdx: -1 };
    const list: Idx[] = [];
    f.indexedPush(list, a, '_cellsIdx'); f.indexedPush(list, b, '_cellsIdx'); f.indexedPush(list, d, '_cellsIdx');
    check('cell-index.js: a cell list push marks the held ghosts once per cell', calls.join() === 'ghost:a,ghost:b,ghost:d' && a._cellsIdx === 0 && d._cellsIdx === 2);
    calls.length = 0;
    let listScans = 0;
    const io = list.indexOf;
    list.indexOf = function (this: Idx[], x: Idx): number { listScans++; return io.call(this, x); };
    const removed = f.lmIdxRemove(list, b, '_cellsIdx');
    check('cell-index.js: remove swaps the last cell into the slot without a scan: length 2, d at 1, b absent',
        removed && list.length === 2 && list[1] === d && d._cellsIdx === 1 && b._cellsIdx === -1 && listScans === 0);
    check('cell-index.js: a second remove of an absent cell (-1) is false and never scans', f.lmIdxRemove(list, b, '_cellsIdx') === false && listScans === 0 && calls.length === 0);
    d._cellsIdx = 17;
    check('cell-index.js: a stale slot is repaired by the one fallback scan', f.lmIdxOf(list, d, '_cellsIdx') === 1 && d._cellsIdx === 1 && listScans === 1);
    const kept = f.lmIdxFilter(list, '_cellsIdx', (x) => x === d);
    check('cell-index.js: filter gives kept cells their new slot and dropped ones the absent mark', kept.length === 1 && kept[0] === d && d._cellsIdx === 0 && a._cellsIdx === -1);
    const empty = f.lmIdxClear(kept, '_cellsIdx');
    check('cell-index.js: clear returns a new empty list and marks every cell absent', empty.length === 0 && empty !== kept && d._cellsIdx === -1 && f.lmIdxClear(null, '_cellsIdx').length === 0);
    const food: Idx[] = [], p1: Idx = { n: 'p1', _foodIdx: -1 }, p2: Idx = { n: 'p2', _foodIdx: -1 };
    f.indexedPush(food, p1, '_foodIdx'); f.indexedPush(food, p2, '_foodIdx');
    check('cell-index.js: a food push tells the food box (the pellet already listed), then the reconciled food, once each, no ghost check',
        calls.join() === 'boxAdd:p1:0,foodAdd:p1,boxAdd:p2:1,foodAdd:p2');
    calls.length = 0;
    f.lmIdxRemove(food, p1, '_foodIdx');
    check('cell-index.js: a food remove tells the food box once, after the pellet left the list',
        calls.join() === 'boxDrop:p1:-1' && food.length === 1 && food[0] === p2 && p2._foodIdx === 0);
    calls.length = 0;
    (c._lmFood as { on: boolean }).on = false;
    const v: Idx = { n: 'v', _virusIdx: -1 }, viruses: Idx[] = [];
    f.indexedPush(food, p1, '_foodIdx'); f.indexedPush(viruses, v, '_virusIdx'); f.lmIdxRemove(viruses, v, '_virusIdx');
    check('cell-index.js: no reconciled food add while the food reconciliation is off; the other lists tell nobody', calls.join() === 'boxAdd:p1:1');
}

/* #80 A7: the cell files split out of cell-model.js, run as the classic scripts of the load order
 * (cell-index, cell-pool, cell-entity, cell-jelly, cell-motion, cell-labels, cell-model), give the same
 * cell class as cell-model.js in one piece (lib/source-paths.js puts the files back): one constructor and
 * pool with their window aliases, every prototype method once, in the old order, with the same source */
{
    const files = ['cell-index', 'cell-pool', 'cell-entity', 'cell-jelly', 'cell-motion', 'cell-labels', 'cell-model'];
    type CellCtx = Record<string, unknown> & { window: CellCtx; ogarbasicassembly: { prototype: Record<string, unknown> } };
    const fresh = (): CellCtx => {
        const c = { legendmod: {}, application: {}, Settings: {}, drawRender: {}, master: {}, console,
            localStorage: { getItem: () => null } } as unknown as CellCtx;
        c.window = c;
        vm.createContext(c);
        return c;
    };
    const split = fresh(), whole = fresh();
    let err = '';
    try {
        /* each file as it is served (read() gives cell-model.js joined) */
        for (const f of files) vm.runInContext(fs.readFileSync(_lmResolvePath('LMexpress/engine/core/world/' + f + '.js'), 'utf8'), split, { filename: f + '.js' });
        vm.runInContext(read('LMexpress/engine/core/world/cell-model.js'), whole, { filename: 'cell-model.js (joined)' });
    } catch (e) { err = String(e); }
    const proto = (c: CellCtx): string[] => c.ogarbasicassembly ? Object.keys(c.ogarbasicassembly.prototype) : [];
    const ps = proto(split), pw = proto(whole);
    const sameSrc = ps.every((k) => String(split.ogarbasicassembly.prototype[k]) === String(whole.ogarbasicassembly.prototype[k]));
    check('cell files in load order: no load-time error, every file\'s loaded flag' + (err ? ' [' + err + ']' : ''),
        !err && files.every((f) => split['_lmCore_' + f.replace('-', '_')] === true));
    check('cell files in load order: ' + ps.length + ' prototype methods, the same names in the same order and the same source as cell-model.js in one piece',
        ps.length > 40 && ps.join() === pw.join() && sameSrc);
    check('cell files in load order: the window aliases are the one constructor, pool, label renderer and list functions; legendmod1 and lmCellIdx as before',
        split.window.legendmod1 === split.ogarbasicassembly && split.window.ogarCellPool === split.ogarCellPool && split.getPooledCell === split.window.getPooledCell &&
        typeof split.irenderfromagario === 'function' && split.window.irenderfromagario === split.irenderfromagario &&
        (split.lmCellIdx as { push: unknown }).push === split.indexedPush && String(split.ogarbasicassembly) === String(whole.ogarbasicassembly));
}

/* PX-54: the Expanding Land deformation wrapper (drawRender.withLegendWorldDeformedCellRenderState)
 * gives the draw deformed x, y, targetX and targetY and puts the raw world coordinates back whatever
 * happens: a target projection that throws (after the centre one succeeded) or a callback that throws
 * leaves x, y, targetX and targetY raw and the exception goes on to the caller; both projections
 * reuse one scratch point here, so the centre must be copied before the target projection */
{
    type Pt = { x: number; y: number };
    type DCell = { x: number; y: number; targetX?: number; targetY?: number };
    type Wrap = (this: unknown, cell: DCell, cb: (...a: unknown[]) => unknown, ctx?: unknown, moved?: boolean) => unknown;
    let wrap: Wrap | null = null, err = '';
    try {
        wrap = new Function('defaultmapsettings', '"use strict"; return ({\n' + block('withLegendWorldDeformedCellRenderState(cell, callback, ctx, cellMoved) {') + '\n}).withLegendWorldDeformedCellRenderState;')({ jellyPhisycs: false }) as Wrap;
    } catch (e) { err = String(e); }
    check('PX-54: the deformation wrapper is found and compiles' + (err ? ' [' + err + ']' : ''), !!wrap);
    if (wrap) {
        const go = wrap;
        const shared: Pt = { x: 0, y: 0 };
        /* the projection adds 100; failAt: the call that throws (1 centre, 2 target) */
        const host = (failAt: number) => {
            let calls = 0;
            return {
                _elMapPointA: shared, _elMapPointB: shared,
                isLegendWorldMapDeformationVisible: () => true,
                getLegendWorldMapRenderPoint(x: number, y: number): Pt {
                    if (++calls === failAt) throw new Error('injected projection');
                    shared.x = x + 100; shared.y = y + 100; return shared;
                }
            };
        };
        const raw = (c: DCell): string => [c.x, c.y, c.targetX, c.targetY].join();
        const attempt = (f: () => unknown): { err: string; value: unknown } => {
            try { return { err: '', value: f() }; } catch (e) { return { err: (e as Error).message, value: undefined }; }
        };
        const c1: DCell = { x: 10, y: 20, targetX: 30, targetY: 40 };
        let ran = 0;
        const r1 = attempt(() => go.call(host(2), c1, () => { ran++; }));
        check('PX-54: a target projection that throws after the centre one: x, y, targetX, targetY stay raw (10,20,30,40), no draw, the exception propagates',
            r1.err === 'injected projection' && raw(c1) === '10,20,30,40' && ran === 0);
        const c2: DCell = { x: 10, y: 20, targetX: 30, targetY: 40 };
        let during = '';
        const r2 = attempt(() => go.call(host(0), c2, () => { during = raw(c2); throw new Error('injected draw'); }));
        check('PX-54: a callback that throws saw the deformed state (110,120,130,140; the centre copied before the shared scratch was reused), x, y, targetX, targetY back raw, the exception propagates',
            r2.err === 'injected draw' && during === '110,120,130,140' && raw(c2) === '10,20,30,40');
        const c3: DCell = { x: 10, y: 20, targetX: 30, targetY: 40 };
        const ctx = {};
        let call = '';
        const r3 = attempt(() => go.call(host(0), c3, function (this: DCell, g: unknown, moved: unknown) { call = (this === c3) + ',' + (g === ctx) + ',' + moved + ',' + raw(this); return 'drawn'; }, ctx, true));
        check('PX-54: cell.draw route (ctx): called on the cell with ctx and cellMoved at the deformed state, its return value passed on, raw state after',
            !r3.err && r3.value === 'drawn' && call === 'true,true,true,110,120,130,140' && raw(c3) === '10,20,30,40');
    }
}

console.log('\nindexOf/includes calls on the indexed lists per step, and the list lengths they covered:');
for (const c of counts) console.log('  ' + String(c.lists).padStart(6) + String(c.elems).padStart(10) + '  ' + c.name);
if (fail) { console.log(fail + ' check(s) failed'); process.exit(1); }
console.log('all checks passed');
