/* Jelly physics collision index (ogario/wasm_quadtree.js) and the jelly frame passes in
 * ogario/ogario.v4.js (LM.prepareJellyCells, LM.updateQuadtree, Cell.movePoints):
 * - the point grid answers every collision question exactly like a brute-force scan
 *   (float32 boxes like quadtree.wasm, current-position distance, other cells only),
 *   also with more than 32768 points and more than 4096 points in one query box, where
 *   quadtree.wasm silently dropped points / results;
 * - whole frames give bit-identical points to the previous code (the quadtree.wasm wrapper
 *   with the generic some(box, test) path, and the code of 5583d10f from git when available)
 *   on the same seeded scene;
 * - cells that are not drawn (invisible multibox copies, hideSmallBots) get no physics.
 * Uses developers/tests/bench-dense.js as the loader. Usage: node developers/tests/jelly.js */
'use strict';
import fs = require('fs');
import os = require('os');
import path = require('path');
import cp = require('child_process');
import inspector = require('inspector');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import B = require('./bench-dense');
import diff = require('./lib/differential');
const { resolvePath: _lmResolvePath } = sourcePaths;

type WasmNS = {
    Memory: new (d: { initial: number }) => { buffer: ArrayBuffer };
    instantiate: (b: Buffer, imp: unknown) => Promise<{ instance: { exports: unknown } }>;
};
const Wasm = (globalThis as { WebAssembly?: WasmNS }).WebAssembly!;

interface TestPoint {
    x: number;
    y: number;
    rl: number;
    parent: TestCell | null;
}

interface TestCell {
    id: number;
    x: number;
    y: number;
    size: number;
    isFood: boolean;
    isVirus: boolean;
    removed: boolean;
    invisible: boolean;
    points: TestPoint[];
    pointsVel: number[];
    maxPointRad: number;
    isEjected?: boolean;
    spectator?: number;
    _lmSrvName?: string;
    _lmGen?: number;
    _lmRawId?: number;
    _lmMbTwin?: TestCell | null;
    _lmMbHides?: TestCell | null;
    _lmJellyFrom?: TestCell | null;
    _lmJellyHeld?: boolean;
    _lmJp?: Float64Array;
    isInView: () => boolean;
    movePoints: () => void;
    updateNumPoints: () => void;
    sqDist: (a: { x: number; y: number }, b: { x: number; y: number }) => number;
}

interface TestQuadTree {
    size: number;
    ready?: boolean;
    touches: (x: number, y: number, ord: number) => boolean;
    ordOf: (cell: TestCell) => number;
    anyForeign?: (x: number, y: number, w: number, h: number, ord: number) => boolean;
    some: (box: { x: number; y: number; w: number; h: number }, fn: (it: TestPoint) => boolean) => boolean;
    beginCell: (c: TestCell) => void;
    query: (box: { x: number; y: number; w: number; h: number }) => unknown[];
}

interface TestLm {
    cells: TestCell[];
    quadtree: TestQuadTree | null;
    viewX: number;
    viewY: number;
    hideSmallBots: boolean;
    prepareJellyCells: (cells: TestCell[], scratch: TestCell[], hold?: boolean) => TestCell[];
    holdJellyCells: (cells: TestCell[]) => void;
    updateQuadtree: (cells: TestCell[]) => void;
    clearJellyIndex?: () => void;
    seedJellyCell: (...args: unknown[]) => unknown;
    _lmJellyPointType: new (...args: unknown[]) => object;
}

interface TestLoadedJ {
    LM: TestLm;
    Cell: new () => TestCell;
    drawRender: {
        scale: number;
        canvasWidth: number;
        canvasHeight: number;
        _jellyFrameId: number;
    };
    window: Record<string, unknown> & { _lmJellyPointPool?: TestPoint[] };
    initWasm: () => Promise<boolean>;
    setEngine: (engine: string) => void;
    setRandomSeed: (seed: number) => void;
}

const loadJ = (o?: { src?: string; qt?: string }): TestLoadedJ => B.loadJelly(o) as unknown as TestLoadedJ;
const makeSceneJ = (J: TestLoadedJ, n: number, f: number, seed: number): TestCell[] =>
    B.makeScene(J as unknown as Parameters<typeof B.makeScene>[0], n, f, seed) as unknown as TestCell[];
const stepWorldJ = (J: TestLoadedJ, cells: TestCell[]): void =>
    B.stepWorld(J as unknown as Parameters<typeof B.stepWorld>[0], cells as unknown as Parameters<typeof B.stepWorld>[1]);
const setCameraJ = (J: TestLoadedJ): void => {
    B.setCamera(J as unknown as Parameters<typeof B.setCamera>[0]);
};
const prepareInlineJ = (LM: TestLm, out: TestCell[]): TestCell[] =>
    B.prepareInline(LM as unknown as Parameters<typeof B.prepareInline>[0], out as unknown as Parameters<typeof B.prepareInline>[1]) as unknown as TestCell[];
const runJellyFramesJ = (J: TestLoadedJ, engine: string, frames: number) =>
    diff.runJellyFrames(
        J as unknown as Parameters<typeof diff.runJellyFrames>[0],
        B as unknown as Parameters<typeof diff.runJellyFrames>[1],
        engine,
        frames
    );

interface SnapItem {
    fx: number;
    fy: number;
    cell: TestCell;
    p: TestPoint;
}

const root = path.join(__dirname, '..', '..');
let failed = 0;
function check(name: string, ok: unknown, extra?: string): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  (' + extra + ')' : ''));
    if (!ok) failed++;
}
const f32 = Math.fround;

/* ---- the previous glue for quadtree.wasm (3.601), kept here as the reference ---- */
async function makeOldWasmIndex(noResultLimit?: boolean) {
    const bytes = fs.readFileSync(path.join(root, 'wasm', 'quadtree.wasm'));
    const env = { memory: new Wasm.Memory({ initial: 32 }) };
    const wasi = { proc_exit() { }, fd_close() { return 0; }, fd_write() { return 0; }, fd_seek() { return 0; } };
    const inst = (await Wasm.instantiate(bytes, { env: env, wasi_snapshot_preview1: wasi })).instance;
    const ex = inst.exports as {
        memory?: { buffer: ArrayBuffer };
        get_result_buf: () => number;
        qt_init: (x: number, y: number, w: number, h: number) => void;
        qt_bulk_insert: (ptr: number, count: number) => void;
        qt_query: (x: number, y: number, w: number, h: number) => number;
        qt_point_count: () => number;
    };
    const memory = ex.memory || env.memory;
    const BULK = 32768, MAXR = 4096;
    const resultPtr = ex.get_result_buf();
    const bulkPtr = memory.buffer.byteLength - BULK * 12;
    const refs: TestPoint[] = [];
    const idx = {
        ready: true,
        rebuild(x: number, y: number, w: number, h: number, cells: TestCell[]): boolean {
            ex.qt_init(x, y, w, h);
            refs.length = 0;
            const fv = new Float32Array(memory.buffer, bulkPtr, BULK * 3);
            let count = 0;
            for (let i = 0; i < cells.length && count < BULK; i++) {
                const cell = cells[i];
                if (!cell || cell.removed || cell.isFood || !cell.points || cell.points.length < 3) continue;
                const pts = cell.points;
                for (let n = 0; n < pts.length && count < BULK; n++) {
                    const pt = pts[n];
                    if (!pt || !isFinite(pt.x) || !isFinite(pt.y)) continue;
                    pt.parent = cell;
                    fv[count * 3] = pt.x; fv[count * 3 + 1] = pt.y; fv[count * 3 + 2] = count;
                    refs.push(pt);
                    count++;
                }
            }
            if (count > 0) ex.qt_bulk_insert(bulkPtr, count);
            return true;
        },
        some(aabb: { x: number; y: number; w: number; h: number }, test: (it: TestPoint) => boolean): boolean {
            let count = ex.qt_query(aabb.x, aabb.y, aabb.w, aabb.h);
            if (count === 0) return false;
            const rv = new Int32Array(memory.buffer, resultPtr, MAXR);
            if (count >= MAXR && noResultLimit) {
                /* complete answer: scan every indexed point (as qt_query would without its limit) */
                const ax = Math.fround(aabb.x), ay = Math.fround(aabb.y), axe = Math.fround(ax + Math.fround(aabb.w)), aye = Math.fround(ay + Math.fround(aabb.h));
                const fv = new Float32Array(memory.buffer, bulkPtr, BULK * 3);
                for (let i = 0; i < refs.length; i++) {
                    const x = fv[i * 3], y = fv[i * 3 + 1];
                    if (x >= ax && x <= axe && y >= ay && y <= aye && test(refs[i])) return true;
                }
                return false;
            }
            if (count > MAXR) count = MAXR;
            for (let i = 0; i < count; i++) {
                const id = rv[i];
                if (id >= 0 && id < refs.length && test(refs[id])) return true;
            }
            return false;
        },
        ordOf(): number { return -1; },
        anyForeign(): boolean { return false; },
        stats() { return { points: ex.qt_point_count() }; },
        init() { return Promise.resolve(); }
    };
    return idx;
}

/* ---- brute force reference over what a complete index holds ---- */
function viewBox(J: TestLoadedJ) {
    const d = J.drawRender, LM = J.LM;
    const w = d.canvasWidth / d.scale, h = d.canvasHeight / d.scale;
    return { x: LM.viewX - w / 2, y: LM.viewY - h / 2, w: w, h: h };
}
function snapshot(J: TestLoadedJ, cells: TestCell[]): SnapItem[] {
    const v = viewBox(J);
    const x0 = f32(v.x), y0 = f32(v.y), x1 = f32(x0 + f32(v.w)), y1 = f32(y0 + f32(v.h));
    const snap: SnapItem[] = [];
    for (const c of cells) {
        if (!c || c.removed || c.isFood || !c.points || c.points.length < 3) continue;
        for (const p of c.points) {
            if (!isFinite(p.x) || !isFinite(p.y)) continue;
            const fx = f32(p.x), fy = f32(p.y);
            if (fx < x0 || fx > x1 || fy < y0 || fy > y1) continue;
            snap.push({ fx: fx, fy: fy, cell: c, p: p });
        }
    }
    /* sorted by x so the reference scan below can start at the box (a plain scan of every
     * point for every question took minutes with 70k points) */
    snap.sort((a, b) => a.fx - b.fx);
    return snap;
}
/* Reference answer: every indexed point with x in the box, in x order. */
function bruteTouches(snap: SnapItem[], x: number, y: number, self: TestCell): boolean {
    const ax = f32(x - 5), ay = f32(y - 5), axe = f32(ax + 10), aye = f32(ay + 10);
    let lo = 0, hi = snap.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (snap[m].fx < ax) lo = m + 1; else hi = m; }
    for (let i = lo; i < snap.length && snap[i].fx <= axe; i++) {
        const s = snap[i];
        if (s.cell === self) continue;
        if (s.fx < ax || s.fx > axe || s.fy < ay || s.fy > aye) continue;
        const dx = s.p.x - x, dy = s.p.y - y;
        if (dx * dx + dy * dy <= 25) return true;
    }
    return false;
}

function body(J: TestLoadedJ, id: number, x: number, y: number, size: number, isVirus?: boolean): TestCell {
    const c = new J.Cell();
    c.id = id; c.x = x; c.y = y; c.size = size; c.isVirus = !!isVirus; c.isFood = false;
    c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0;
    return c;
}
/* Give a cell n points on its circle (as movePoints leaves them) without running physics. */
function ring(c: TestCell, n: number, jitter?: number, rng?: () => number): TestCell {
    c.points = []; c.pointsVel = [];
    for (let i = 0; i < n; i++) {
        const a = 2 * Math.PI * i / n, r = c.size + (rng && jitter ? (rng() - 0.5) * jitter : 0);
        c.points.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, rl: r, parent: c });
        c.pointsVel.push(0);
    }
    return c;
}

function compareAll(J: TestLoadedJ, cells: TestCell[], label: string) {
    J.LM.updateQuadtree(cells);
    const qt = J.LM.quadtree!;
    const snap = snapshot(J, cells);
    let n = 0, bad = 0, hits = 0;
    for (const c of cells) {
        const ord = qt.ordOf(c);
        for (const p of c.points) {
            const a = qt.touches(p.x, p.y, ord), b = bruteTouches(snap, p.x, p.y, c);
            n++; if (b) hits++;
            if (a !== b) bad++;
        }
    }
    check(label + ': grid answers = brute force for every point', bad === 0 && n > 0, n + ' questions, ' + hits + ' touching, ' + bad + ' different');
    return { snap, n, hits };
}

/* Run frames of the real jelly passes; returns all point coordinates. */
function runFrames(J: TestLoadedJ, cells: TestCell[], frames: number, prepare?: (j: TestLoadedJ, out: TestCell[]) => TestCell[]): number[] {
    const scratch: TestCell[] = [];
    for (let f = 0; f < frames; f++) {
        stepWorldJ(J, cells);
        J.drawRender._jellyFrameId++;
        const jc = prepare ? prepare(J, scratch) : J.LM.prepareJellyCells(J.LM.cells, scratch);
        if (jc.length) J.LM.updateQuadtree(jc); else J.LM.quadtree = null;
        for (const c of jc) c.movePoints();
    }
    const out: number[] = [];
    for (const c of cells) for (const p of c.points) out.push(p.x, p.y, p.rl);
    return out;
}
function maxDiff(a: number[], b: number[]): number {
    if (a.length !== b.length) return Infinity;
    let m = 0;
    for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (!(d <= m)) m = d; }
    return m;
}

/* --alloc-child: the bytes per point movePoints allocates itself on a frozen world (only the
 * jelly passes run, as in bench.js --alloc-profile), from a sampling heap profile of windows of
 * 50 frames until one is under 2 bytes (a reading can catch a tier-up), at most 3 s */
function moveAllocPerPoint(): { per: number; seen: number; readings: number[] } {
    const J = loadJ(); J.setRandomSeed(5);
    const cells = makeSceneJ(J, 500, 0, 31);
    runFrames(J, cells, 2);
    const scratch: TestCell[] = [];
    let points = 0;
    const frame = (): void => {
        J.drawRender._jellyFrameId++;
        const jc = J.LM.prepareJellyCells(J.LM.cells, scratch);
        J.LM.updateQuadtree(jc);
        for (const c of jc) { c.movePoints(); points += c.points.length; }
    };
    for (let i = 0; i < 200; i++) frame();
    /* an in-process session answers in the call; objects collected since are counted too */
    const s = new inspector.Session(); s.connect();
    const sampling = { samplingInterval: 256, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true };
    const N = 50, LIMIT = 2, end = Date.now() + 3000, readings: number[] = [];
    let per = Infinity, seen = 0;
    do {
        points = 0;
        s.post('HeapProfiler.startSampling', sampling);
        for (let i = 0; i < N; i++) frame();
        const got: { head: inspector.HeapProfiler.SamplingHeapProfileNode | null } = { head: null };
        s.post('HeapProfiler.stopSampling', (e, r) => { if (!e) got.head = r.profile.head; });
        const head = got.head;
        if (head === null) throw new Error('inspector: no heap profile');
        let total = 0;
        /* its own allocation (named Cell.movePoints in this loader) */
        (function walk(n: inspector.HeapProfiler.SamplingHeapProfileNode): void { if (/(^|\.)movePoints$/.test(n.callFrame.functionName)) total += n.selfSize; n.children.forEach(walk); })(head);
        seen = Math.max(seen, points);
        readings.push(Math.round(total / Math.max(1, points) * 100) / 100);
        per = Math.min(per, readings[readings.length - 1]);
    } while (per >= LIMIT && Date.now() < end);
    s.disconnect();
    return { per, seen, readings };
}

/* --shape-child (run with --allow-natives-syntax): the real cell files (world/cell-*.js in their load
 * order, wasm_quadtree.js's grid) in a context of their own; cells made by every path (the constructor
 * for plain, food, virus and own cells, a pooled cell's reset, a spectator pellet's _lmRenew), later
 * fields written first in the orders the game's paths reach them (grid, label widths, skins, packets),
 * then jelly frames of the real updateNumPoints / movePoints against the grid. Returns the key order
 * of each cell against a new one's, the number of hidden classes (%HaveSameMap) and the bytes
 * movePoints and updateNumPoints allocate themselves per cell and frame (a megamorphic store makes one
 * heap number per store, ~100 bytes per cell and frame before PERF-JELLY-SHAPE). */
interface ShapeCell {
    [k: string]: unknown;
    points: unknown[];
    isFood: boolean | number;
    updateNumPoints(): void;
    movePoints(): void;
    reset(...a: unknown[]): ShapeCell;
    _lmRenew(...a: unknown[]): ShapeCell;
}
type ShapeCtor = new (...a: unknown[]) => ShapeCell;
function cellShapes(): { cells: number; paths: string[]; badKeys: string[]; keys: number; maps: number; lateUndef: boolean; renewKeeps: boolean; perCell: number; readings: number[] } {
    const files = ['cell-index', 'cell-pool', 'cell-entity', 'cell-jelly', 'cell-motion', 'cell-labels', 'cell-model'];
    const draw = { scale: 0.35, _jellyFrameId: 0 };
    const LM: { quadtree: unknown } = { quadtree: null };
    const ctx: Record<string, unknown> = { legendmod: {}, application: {}, Settings: {}, master: {}, console, drawRender: draw,
        LM: LM, defaultSettings: { virusSpikesSize: 6 }, defaultmapsettings: {}, localStorage: { getItem: () => null } };
    ctx.window = ctx;
    vm.createContext(ctx);
    for (const f of files) vm.runInContext(fs.readFileSync(_lmResolvePath('LMexpress/engine/core/world/' + f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
    vm.runInContext(fs.readFileSync(_lmResolvePath('ogario/' + 'wasm_quadtree.js'), 'utf8'), ctx, { filename: 'wasm_quadtree.js' });
    /* (what the context's scripts define, read by name) */
    const C: ShapeCtor = vm.runInContext('ogarbasicassembly', ctx), pool: ShapeCell[] = vm.runInContext('ogarCellPool', ctx);
    const getPooled: (...a: unknown[]) => ShapeCell = vm.runInContext('getPooledCell', ctx);
    const grid: { rebuild(x: number, y: number, w: number, h: number, c: ShapeCell[]): void } = vm.runInContext('WasmQuadTree', ctx);
    const sameMap: (a: object, b: object) => boolean = vm.runInContext('(function (a, b) { return %HaveSameMap(a, b); })', ctx);
    const rng = B.makeRng(41);
    let id = 1;
    const args = (food: number, virus: number, own: boolean): unknown[] =>
        [id++, (rng() - 0.5) * 5000, (rng() - 0.5) * 3000, food ? 12 : 30 + rng() * 200, '#33cc66', food, virus, own, false, false];
    const ref = Object.keys(new C(...args(0, 0, false)));
    const cells: ShapeCell[] = [], path: string[] = [];
    const add = (c: ShapeCell, how: string): ShapeCell => { cells.push(c); path.push(how); return c; };
    /* the later fields, first written in different orders (as the game's paths gave them) */
    const early: ((c: ShapeCell, i: number) => void)[] = [
        (c, i) => { c._lmJellyQtBuild = -1; c._lmJellyQtOrd = i; },
        (c) => { c._lmEm = 1.5 + rng(); c._lmEmNick = 'n'; c._lmEmFont = 'bold 100px Ubuntu'; c._lmEmGen = 1; },
        (c) => { c._jellyFrameId = 0; c._jellyBodyRGB = [1, 0.5, 0.25]; c._jellyBodyHex = '#ff8040'; c._webglZ = 0.4 + rng() * 0.1; c._lmJellyI = 3; },
        (c) => { c._lmNickKey = { text: null, font: null, fill: null, stroke: null, sw: 0, key: '' }; c._lmProfileSkin = true; c._lmSrvSkin = null; },
        (c) => { c.accID = 7; c.fbID = undefined; c.isFriend = 0; c._lmFgLab = 2; c._lmPxSlotF = 2; c._lmPxSlotK = 0; },
        () => { }
    ];
    for (let i = 0; i < 400; i++) {
        const k = i % 10;
        const c = add(new C(...args(k === 9 ? 1 : 0, k === 8 ? 1 : 0, k === 7)), 'new');
        early[i % early.length](c, i);
    }
    /* a released cell reused by the pool (reset) and a spectator pellet made new on its old object */
    for (let i = 0; i < 40; i++) pool.push(cells[i]);
    for (let i = 0; i < 40; i++) add(getPooled(...args(0, i % 9 === 0 ? 1 : 0, false)), 'reset');
    const renewed = new C(...args(1, 0, false));
    renewed._lmFgLab = 5;
    add(renewed._lmRenew(...args(1, 0, false)), '_lmRenew');
    const renewKeeps = renewed._lmFgLab === 5;
    for (let i = 0; i < 40; i++) add(new C(...args(1, 0, false))._lmRenew(...args(i % 2, 0, false)), '_lmRenew');
    const fresh = new C(...args(0, 0, false));
    const lateUndef = ['_jellyFrameId', '_lmJellyTouching', '_lmJellyQtBuild', '_lmJellyQtOrd', '_lmEm', '_lmNickKey', '_webglZ', '_lmProfileSkin', 'accID']
        .every((k) => Object.prototype.hasOwnProperty.call(fresh, k) && fresh[k] === undefined);
    const live = Array.from(new Set(cells)).filter((c) => !c.isFood);
    const frame = (): void => {
        draw._jellyFrameId++;
        for (const c of live) c.updateNumPoints();
        grid.rebuild(-1e5, -1e5, 2e5, 2e5, live);
        LM.quadtree = grid;
        for (const c of live) c.movePoints();
    };
    for (let i = 0; i < 150; i++) frame();
    const all = Array.from(new Set(cells));
    /* a load through one site migrates a cell whose map a field generalisation deprecated */
    let sink = 0;
    for (const c of all) sink += Number(c.maxPointRad) || 0;
    void sink;
    const badKeys: string[] = [];
    let badN = 0;
    all.forEach((c, i) => {
        const ks = Object.keys(c);
        if (ks.join() === ref.join()) return;
        if (badN++ < 3) badKeys.push(path[cells.indexOf(c)] + ' #' + i + ': ' + ks.filter((k, j) => ref[j] !== k).slice(0, 4).join(','));
    });
    if (badN > 3) badKeys.push('and ' + (badN - 3) + ' more');
    const reps: ShapeCell[] = [];
    for (const c of all) if (!reps.some((r) => sameMap(r, c))) reps.push(c);
    /* movePoints / updateNumPoints' own allocation per cell and frame, in windows of 20 frames
     * until one is under 1 byte, at most 3 s */
    const s = new inspector.Session(); s.connect();
    const sampling = { samplingInterval: 256, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true };
    const N = 20, end = Date.now() + 3000, readings: number[] = [];
    let perCell = Infinity;
    do {
        s.post('HeapProfiler.startSampling', sampling);
        for (let i = 0; i < N; i++) frame();
        const got: { head: inspector.HeapProfiler.SamplingHeapProfileNode | null } = { head: null };
        s.post('HeapProfiler.stopSampling', (e, r) => { if (!e) got.head = r.profile.head; });
        const head = got.head;
        if (head === null) throw new Error('inspector: no heap profile');
        let total = 0;
        (function walk(n: inspector.HeapProfiler.SamplingHeapProfileNode): void { if (/(^|\.)(movePoints|updateNumPoints)$/.test(n.callFrame.functionName)) total += n.selfSize; n.children.forEach(walk); })(head);
        readings.push(Math.round(total / (N * live.length) * 100) / 100);
        perCell = Math.min(perCell, readings[readings.length - 1]);
    } while (perCell >= 1 && Date.now() < end);
    s.disconnect();
    return { cells: all.length, paths: Array.from(new Set(path)), badKeys, keys: ref.length, maps: reps.length, lateUndef, renewKeeps, perCell, readings };
}

(async function main() {
    if (process.argv.indexOf('--alloc-child') >= 0) { console.log(JSON.stringify(moveAllocPerPoint())); return; }
    if (process.argv.indexOf('--shape-child') >= 0) { console.log(JSON.stringify(cellShapes())); return; }
    /* ---- 1. dense seeded scene: grid = brute force ---- */
    {
        const J = loadJ();
        const cells = makeSceneJ(J, 500, 500, 777);
        runFrames(J, cells, 6);
        const jc = J.LM.prepareJellyCells(J.LM.cells, []);
        compareAll(J, jc, '500 bodies after 6 frames');
        /* positions moved after the build (cells already simulated this frame): distance uses
         * the current position, the box the indexed one */
        J.LM.updateQuadtree(jc);
        const built = snapshot(J, jc); /* box positions as indexed */
        /* as movePoints does: beginCell() first, then the points move */
        for (let i = 0; i < jc.length; i += 2) { J.LM.quadtree!.beginCell(jc[i]); for (const p of jc[i].points) { p.x += 3; p.y -= 2; } }
        const qt = J.LM.quadtree!;
        let bad = 0, n = 0, hits = 0;
        for (const c of jc) {
            const ord = qt.ordOf(c);
            for (const p of c.points) {
                const want = bruteTouches(built, p.x, p.y, c);
                n++; if (want) hits++;
                if (qt.touches(p.x, p.y, ord) !== want) bad++;
            }
        }
        check('points moved after the build: indexed position for the box, current one for the distance', bad === 0, n + ' questions, ' + hits + ' touching');
    }

    /* ---- 2. more than 32768 points ---- */
    {
        const J = loadJ();
        const cells = makeSceneJ(J, 2000, 0, 31337);
        runFrames(J, cells, 3);
        const jc = J.LM.prepareJellyCells(J.LM.cells, []);
        let total = 0; for (const c of jc) total += c.points.length;
        const r = compareAll(J, jc, '2000 bodies');
        check('more than 32768 points: all points in view are indexed', total > 32768 && J.LM.quadtree!.size === r.snap.length, J.LM.quadtree!.size + ' of ' + total + ' points (' + r.snap.length + ' in view)');
        const old = await makeOldWasmIndex();
        old.rebuild(viewBox(J).x, viewBox(J).y, viewBox(J).w, viewBox(J).h, jc);
        check('(quadtree.wasm held at most 32768 of them)', old.stats().points <= 32768, old.stats().points + ' indexed');
        /* points past the first 32768 were no colliders with quadtree.wasm; the grid (checked
         * against brute force above) finds every contact */
        const probe = { x: 0, y: 0, w: 10, h: 10 };
        let lost = 0;
        for (const c of jc) for (const p of c.points) {
            if (!bruteTouches(r.snap, p.x, p.y, c)) continue;
            probe.x = p.x - 5; probe.y = p.y - 5;
            if (!old.some(probe, (it) => !!it && it.parent !== c && c.sqDist(it, p) <= 25)) lost++;
        }
        check('(quadtree.wasm missed ' + lost + ' of the ' + r.hits + ' touching points)', lost > 0);
    }

    /* ---- 3. more than 4096 points in one query box ---- */
    {
        const J = loadJ();
        setCameraJ(J);
        const rng = B.makeRng(5);
        const self = ring(body(J, 1, 0, 0, 100), 40);
        const probe = self.points[0]; /* at (100, 0) */
        const cells: TestCell[] = [self];
        /* 900 tiny cells whose 5 points all sit in the probe box but more than 5 units away,
         * up and left of the probe: quadtree.wasm visits that part of the box first, and its
         * first 4096 results were all decoys */
        let id = 2;
        for (let i = 0; i < 900; i++) {
            const c = body(J, id++, probe.x, probe.y, 4);
            c.points = []; c.pointsVel = [];
            for (let k = 0; k < 5; k++) {
                c.points.push({ x: probe.x - (4 + rng() * 0.9), y: probe.y - (4 + rng() * 0.9), rl: 4, parent: c });
                c.pointsVel.push(0);
            }
            cells.push(c);
        }
        /* one real contact, listed first or last */
        const near = body(J, id++, probe.x + 1, probe.y + 1, 4);
        near.points = []; near.pointsVel = [];
        for (let k = 0; k < 3; k++) { near.points.push({ x: probe.x + 1 + k * 0.1, y: probe.y + 1, rl: 4, parent: near }); near.pointsVel.push(0); }
        const old = await makeOldWasmIndex();
        let oldMissed = 0;
        for (const order of ['last', 'first']) {
            const list = order === 'last' ? cells.concat([near]) : [self, near].concat(cells.slice(1));
            J.LM.updateQuadtree(list);
            const qt = J.LM.quadtree!;
            check('more than 4096 points in the box, contact listed ' + order + ': found', qt.touches(probe.x, probe.y, qt.ordOf(self)) === true);
            const box = { x: probe.x - 5, y: probe.y - 5, w: 10, h: 10 };
            /* the decoys, the contact and the probe point itself */
            check('  query() returns all ' + (900 * 5 + 3 + 1) + ' points of the box (no 4096 limit)', qt.query(box).length === 900 * 5 + 3 + 1);
            const v = viewBox(J);
            old.rebuild(v.x, v.y, v.w, v.h, list);
            if (!old.some(box, (it) => !!it && it.parent !== self && self.sqDist(it, probe) <= 25)) oldMissed++;
        }
        check('(quadtree.wasm missed the contact in ' + oldMissed + ' of 2 orders)', oldMissed >= 1);
        /* without the contact: no false hit from the decoys */
        J.LM.updateQuadtree(cells);
        check('decoys inside the box but farther than 5 units do not touch', J.LM.quadtree!.touches(probe.x, probe.y, J.LM.quadtree!.ordOf(self)) === false);
    }

    /* ---- 4. coincident cells, the same cell listed twice, own points ---- */
    {
        const J = loadJ();
        setCameraJ(J);
        const a = ring(body(J, 1, 50, 50, 80), 30), b = ring(body(J, 2, 50, 50, 80), 30), lone = ring(body(J, 3, 900, 300, 60), 20);
        J.LM.updateQuadtree([a, b, lone]);
        const qt = J.LM.quadtree!;
        check('coincident cells: every point of each touches the other', a.points.every((p) => qt.touches(p.x, p.y, qt.ordOf(a))) && b.points.every((p) => qt.touches(p.x, p.y, qt.ordOf(b))));
        check('a lone cell does not touch itself', lone.points.every((p) => !qt.touches(p.x, p.y, qt.ordOf(lone))));
        J.LM.updateQuadtree([lone, a, lone]);
        const q2 = J.LM.quadtree!;
        check('a cell listed twice is still one cell (its points are not foreign to it)', lone.points.every((p) => !q2.touches(p.x, p.y, q2.ordOf(lone))));
        check('a cell not in the index treats all indexed points as foreign', q2.ordOf(b) === -1 && b.points.every((p) => q2.touches(p.x, p.y, -1)));
        compareAll(J, [a, b, lone], 'coincident scene');
        /* points outside the view are not colliders (as before) */
        const out = ring(body(J, 4, 5000, 0, 60), 20), out2 = ring(body(J, 5, 5000, 0, 60), 20);
        J.LM.updateQuadtree([out, out2]);
        check('points outside the viewport box are not indexed', J.LM.quadtree!.size === 0 && !J.LM.quadtree!.touches(out.points[0].x, out.points[0].y, J.LM.quadtree!.ordOf(out)));
        /* non-finite points are skipped and never touch */
        const nan = ring(body(J, 6, 50, 50, 80), 30);
        nan.points[3].x = NaN; nan.points[4].y = Infinity;
        J.LM.updateQuadtree([a, nan]);
        check('non-finite points: not indexed, their questions answer false', J.LM.quadtree!.size === 58 && !J.LM.quadtree!.touches(NaN, 0, -1) && !J.LM.quadtree!.touches(Infinity, 0, -1));
    }

    /* ---- 5. some() / query() complete for random boxes (small and large) ---- */
    {
        const J = loadJ();
        const cells = makeSceneJ(J, 300, 0, 99);
        runFrames(J, cells, 2);
        const jc = J.LM.prepareJellyCells(J.LM.cells, []);
        J.LM.updateQuadtree(jc);
        const qt = J.LM.quadtree!, snap = snapshot(J, jc);
        const rng = B.makeRng(3);
        let bad = 0;
        for (let i = 0; i < 300; i++) {
            const big = i % 3 === 0;
            const box = { x: (rng() - 0.6) * 5000, y: (rng() - 0.6) * 3000, w: big ? rng() * 4000 : rng() * 40, h: big ? rng() * 3000 : rng() * 40 };
            const ax = f32(box.x), ay = f32(box.y), axe = f32(ax + f32(box.w)), aye = f32(ay + f32(box.h));
            const want = snap.filter((s) => s.fx >= ax && s.fx <= axe && s.fy >= ay && s.fy <= aye).length;
            if (qt.query(box).length !== want) bad++;
            const someWant = want > 0;
            if (qt.some(box, () => true) !== someWant) bad++;
        }
        check('query()/some() return exactly the points in 300 random boxes', bad === 0);
    }

    /* ---- 6. whole frames: same points as the previous code ---- */
    {
        const frames = 25;
        const scene = (J: TestLoadedJ) => makeSceneJ(J, 500, 300, 2024);
        const Jn = loadJ(); Jn.setRandomSeed(11);
        const a = runFrames(Jn, scene(Jn), frames);
        /* The same code with quadtree.wasm as the index: it has no touches(), so movePoints
         * takes the generic some(box, test) path. Its result limit is lifted for this (a broad
         * box can hold more than 4096 points), so this compares the grid path with the
         * generic path on a complete index. */
        const Jo = loadJ(); Jo.setRandomSeed(11);
        const oldIdx = await makeOldWasmIndex(true);
        const cellsO = scene(Jo);
        Jo.LM.updateQuadtree = function (cells: TestCell[]) {
            const v = viewBox(Jo);
            oldIdx.rebuild(v.x, v.y, v.w, v.h, cells);
            this.quadtree = oldIdx as unknown as TestQuadTree;
        };
        const b = runFrames(Jo, cellsO, frames);
        const d = maxDiff(a, b);
        check('25 frames, 500 bodies: same points as with quadtree.wasm and the generic path', d === 0, a.length / 3 + ' points, max difference ' + d);

        /* the previous version of the code itself, from git */
        let oldSrc: Buffer | null = null, oldQt: Buffer | null = null;
        try {
            oldSrc = cp.execFileSync('git', ['-C', root, 'show', '5583d10f:ogario/ogario.v4.js'], { maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
            oldQt = cp.execFileSync('git', ['-C', root, 'show', '5583d10f:ogario/wasm_quadtree.js'], { maxBuffer: 8 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
        } catch { oldSrc = null; }
        if (oldSrc && oldQt) {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-jelly-'));
            const fo = path.join(dir, 'ogario.v4.js'), fq = path.join(dir, 'wasm_quadtree.js');
            fs.writeFileSync(fo, oldSrc); fs.writeFileSync(fq, oldQt);
            try {
                const Jg = loadJ({ src: fo, qt: fq });
                await Jg.initWasm();
                Jg.setRandomSeed(11);
                const g = runFrames(Jg, scene(Jg), frames, (J, out) => prepareInlineJ(J.LM, out));
                const dg = maxDiff(a, g);
                check('25 frames, 500 bodies: same points as the code of 5583d10f (quadtree.wasm)', dg === 0, 'max difference ' + dg);
                /* and with the JS PointQuadTree fallback of both versions */
                const Jg2 = loadJ({ src: fo, qt: fq }); Jg2.setEngine('js'); Jg2.setRandomSeed(11);
                const g2 = runFrames(Jg2, scene(Jg2), 10, (J, out) => prepareInlineJ(J.LM, out));
                const Jn2 = loadJ(); Jn2.setEngine('js'); Jn2.setRandomSeed(11);
                const n2 = runFrames(Jn2, scene(Jn2), 10);
                check('10 frames with the JS PointQuadTree fallback: same points as 5583d10f', maxDiff(g2, n2) === 0, 'max difference ' + maxDiff(g2, n2));
            } finally {
                try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
            }
        } else {
            console.log('skip 5583d10f comparison (git history not available)');
        }
    }

    /* ---- 7. cells that are not drawn get no physics ---- */
    {
        const J = loadJ();
        const cells = makeSceneJ(J, 200, 50, 4);
        runFrames(J, cells, 3);
        const hidden = cells.filter((c) => !c.isFood && c.isInView()).slice(0, 10);
        hidden.forEach((c) => (c.invisible = true));
        const small = cells.find((c) => !c.isFood && !c.invisible && c.size <= 36 && c.isInView());
        const jc = J.LM.prepareJellyCells(J.LM.cells, []);
        check('invisible cells are not prepared and their points are dropped', hidden.every((c) => jc.indexOf(c) < 0 && c.points.length === 0 && c.pointsVel.length === 0));
        const inline = prepareInlineJ(J.LM, []).filter((c) => !c.invisible);
        check('the other cells are the ones the previous inline pass prepared', inline.length === jc.length && inline.every((c, i) => c === jc[i]));
        J.LM.updateQuadtree(jc);
        check('hidden cells are no colliders', hidden.every((c) => J.LM.quadtree!.ordOf(c) === -1));
        /* settings audit (jelly off screen): a cell outside the view is neither prepared, simulated nor a collider */
        const off = J.LM.cells.filter((c) => c && !c.isFood && !c.invisible && !c.isInView());
        check('cells outside the view get no physics (not prepared, no colliders)', off.length > 0 && off.every((c) => jc.indexOf(c) < 0 && J.LM.quadtree!.ordOf(c) === -1), String(off.length));
        if (small) {
            J.LM.hideSmallBots = true;
            const jc2 = J.LM.prepareJellyCells(J.LM.cells, []);
            check('hideSmallBots: cells of size <= 36 are not prepared', jc2.indexOf(small) < 0 && jc2.every((c) => c.size > 36));
            J.LM.hideSmallBots = false;
        } else check('scene has a small bot to hide', false);
        hidden.forEach((c) => (c.invisible = false));
        const jc3 = J.LM.prepareJellyCells(J.LM.cells, []);
        const c0 = hidden[0];
        check('shown again: a fresh round perimeter at the current size', jc3.indexOf(c0) >= 0 && c0.points.length >= 5 && c0.points.every((p) => p.rl === c0.size && p.x === c0.x && p.y === c0.y));
        J.LM.updateQuadtree(jc3);
        c0.movePoints();
        check('  and it moves normally on the next frame', c0.points.every((p) => isFinite(p.x) && Math.abs(Math.hypot(p.x - c0.x, p.y - c0.y) - c0.size) < 3));
    }

    /* ---- 8. multibox: the copy drawn in another copy's place keeps its jelly shape ---- */
    {
        const J = loadJ(), rng = B.makeRng(91);
        setCameraJ(J);
        const n = 35; /* the point count updateNumPoints gives a size 100 cell at scale 0.35 */
        /* A drawn with a dented perimeter, B the hidden copy of another connection behind it */
        function pair(order: string) {
            const a = body(J, 1, 100, 50, 100), b = body(J, 2, 103, 48, 100);
            ring(a, n, 30, rng);
            a.pointsVel = a.pointsVel.map(() => rng() - 0.5);
            a.maxPointRad = Math.max(...a.points.map((p) => p.rl));
            b.invisible = true; b._lmMbTwin = a; a._lmMbHides = b;
            J.LM.cells = order === 'ba' ? [b, a] : [a, b];
            J.LM.prepareJellyCells(J.LM.cells, []);
            return { a, b };
        }
        interface ShapePoint { x: number; y: number; rl: number; v: number }
        /* B's perimeter is A's shape around B's centre */
        function sameShape(b: TestCell, ax: number, ay: number, shape: ShapePoint[]): boolean {
            const dx = b.x - ax, dy = b.y - ay;
            return b.points.length === shape.length && b.points.every((p, i) =>
                Math.abs(p.x - (shape[i].x + dx)) < 1e-9 && Math.abs(p.y - (shape[i].y + dy)) < 1e-9 &&
                p.rl === shape[i].rl && p.parent === b && b.pointsVel[i] === shape[i].v);
        }
        const notRound = (c: TestCell) => Math.max(...c.points.map((p) => p.rl)) - Math.min(...c.points.map((p) => p.rl)) > 5;
        const shapeOf = (c: TestCell): ShapePoint[] => c.points.map((p, i) => ({ x: p.x, y: p.y, rl: p.rl, v: c.pointsVel[i] }));

        /* A leaves (removeCell hands over: B shown, its twin link dropped), on a step and on a frame between steps */
        for (const hold of [false, true]) {
            const { a, b } = pair('ab');
            check('hidden copy: no physics, points dropped, the copy it sits behind remembered', b.points.length === 0 && b._lmJellyFrom === a);
            const shape = shapeOf(a);
            a.removed = true; b.invisible = false; b._lmMbTwin = null; a._lmMbHides = null;
            J.LM.cells = [b];
            const jc = J.LM.prepareJellyCells(J.LM.cells, [], hold);
            if (hold) J.LM.holdJellyCells(jc);
            check('drawn copy removed (' + (hold ? 'between steps' : 'step') + '): the copy shown in its place starts with its perimeter moved to its centre, not a circle',
                jc.indexOf(b) >= 0 && sameShape(b, a.x, a.y, shape) && notRound(b) && b._lmJellyFrom === null && b._lmJellyHeld === false);
            J.LM.updateQuadtree(jc);
            b.movePoints();
            check('  and it moves normally on the next step', b.points.every((p) => isFinite(p.x) && Math.abs(Math.hypot(p.x - b.x, p.y - b.y) - b.size) < 40));
        }

        /* the drawn copy switches connection: A now hidden behind B, in both list orders */
        for (const order of ['ab', 'ba']) {
            const { a, b } = pair(order);
            const shape = shapeOf(a);
            a.invisible = true; a._lmMbTwin = b; b._lmMbHides = a;
            b.invisible = false; b._lmMbTwin = null;
            b.x += 2; /* both moved a little this frame */
            const jc = J.LM.prepareJellyCells(J.LM.cells, []);
            check('drawn copy switches (list order ' + order + '): the new drawn copy takes the shape of the old one, the old one is dropped',
                jc.indexOf(b) >= 0 && jc.indexOf(a) < 0 && sameShape(b, a.x, a.y, shape) && notRound(b) && a.points.length === 0 && a._lmJellyFrom === b && !b._lmJellyFrom);
        }

        /* a copy at another place (a recycled cell object) or a removed copy with no points gives no shape */
        {
            const { a, b } = pair('ab');
            a.x += 500; a.removed = true; b.invisible = false; b._lmMbTwin = null;
            J.LM.cells = [b];
            J.LM.prepareJellyCells(J.LM.cells, []);
            check('a copy far away is not taken: round start perimeter', b.points.length === n && b.points.every((p) => p.rl === b.size) && b._lmJellyFrom === null);
        }

        /* the remembered copy is checked again when its shape is taken (an earlier frame's link):
         * only the same observation, still a copy of this cell, and one taker */
        {
            const round = (c: TestCell) => c.points.length === n && c.points.every((p) => p.rl === c.size);
            /* the match broke while both stay drawn: two cells, no shape */
            {
                const { a, b } = pair('ab');
                b.invisible = false; b._lmMbTwin = null;
                J.LM.cells = [a, b];
                J.LM.prepareJellyCells(J.LM.cells, []);
                check('remembered copy still drawn (the match broke): no shape taken, round start', round(b) && b._lmJellyFrom === null);
            }
            /* the cell object was reused for another cell or its connection reconnected */
            const reuseCases: [string, (a: TestCell) => void][] = [
                ['another socket generation', (a) => { a._lmGen = 8; }],
                ['another raw id', (a) => { a._lmRawId = 4321; }],
                ['another connection', (a) => { a.spectator = 5; }]
            ];
            for (const [what, change] of reuseCases) {
                const a0 = body(J, 1, 100, 50, 100), b0 = body(J, 2, 103, 48, 100);
                a0._lmGen = 7; a0._lmRawId = 1234;
                ring(a0, n, 30, rng); a0.pointsVel = a0.pointsVel.map(() => rng() - 0.5);
                b0.invisible = true; b0._lmMbTwin = a0;
                J.LM.cells = [a0, b0];
                J.LM.prepareJellyCells(J.LM.cells, []);
                change(a0); a0.removed = true; b0.invisible = false; b0._lmMbTwin = null;
                J.LM.cells = [b0];
                J.LM.prepareJellyCells(J.LM.cells, []);
                check('remembered copy is no longer that observation (' + what + '): no shape taken', round(b0) && b0._lmJellyFrom === null);
            }
            /* not the same cell any more: another size, another server name, ejected vs cell */
            const cellCases: [string, (a: TestCell, b: TestCell) => void][] = [
                ['size 130 vs 100', (a) => { a.size = 130; }],
                ['another server name', (a, b) => { a._lmSrvName = 'x'; b._lmSrvName = 'y'; }],
                ['ejected mass', (a) => { a.isEjected = true; }]
            ];
            for (const [what, change] of cellCases) {
                const { a, b } = pair('ab');
                change(a, b); a.removed = true; b.invisible = false; b._lmMbTwin = null;
                J.LM.cells = [b];
                J.LM.prepareJellyCells(J.LM.cells, []);
                check('remembered copy of ' + what + ': no shape taken', round(b));
            }
            /* two copies shown in its place in one pass: one taker only */
            {
                const { a, b } = pair('ab');
                const c = body(J, 3, 98, 52, 100);
                c.spectator = 3; c.invisible = true; c._lmMbTwin = a;
                J.LM.cells = [a, c];
                J.LM.prepareJellyCells(J.LM.cells, []);
                a.removed = true;
                for (const x of [b, c]) { x.invisible = false; x._lmMbTwin = null; }
                J.LM.cells = [b, c];
                J.LM.prepareJellyCells(J.LM.cells, []);
                check('two copies shown where one was drawn: only one takes its shape', [b, c].filter(round).length === 1 && b.points.length === n && c.points.length === n);
            }
            /* hidden behind another copy now: that one takes the shape */
            {
                const { a, b } = pair('ab');
                const d = body(J, 4, 101, 49, 100);
                a.invisible = true; a._lmMbTwin = d; d.spectator = 6;
                b.invisible = false; b._lmMbTwin = null;
                J.LM.cells = [b, a, d];
                J.LM.prepareJellyCells(J.LM.cells, []);
                check('remembered copy now hidden behind another copy: this one starts round, that one takes the shape', round(b) && !round(d) && d.points.length === n);
            }
        }

        /* single connection: no twin links, the hand-over is never looked at */
        {
            const Js = loadJ();
            const cells = makeSceneJ(Js, 200, 50, 4);
            let calls = 0;
            const seed = Js.LM.seedJellyCell;
            Js.LM.seedJellyCell = function (this: unknown, ...args: unknown[]) { calls++; return seed.apply(this, args); };
            runFrames(Js, cells, 3);
            const hidden = cells.filter((c) => !c.isFood && c.isInView()).slice(0, 10);
            hidden.forEach((c) => (c.invisible = true));
            runFrames(Js, cells, 2);
            hidden.forEach((c) => (c.invisible = false));
            runFrames(Js, cells, 2);
            check('single connection: no hand-over, no remembered copy, shown-again cells start round as before',
                calls === 0 && cells.every((c) => !c._lmJellyFrom));
        }
    }

    /* Resize repeatedly while zooming and growing. The original splice algorithm
     * is the oracle: every point, velocity and random draw must be identical. */
    {
        const J = loadJ(), rng = B.makeRng(73);
        J.setRandomSeed(73);
        const live = [new J.Cell(), new J.Cell(), new J.Cell()];
        const ref = live.map(() => ({ points: [] as { x: number; y: number; rl: number }[], pointsVel: [] as number[] }));
        let equal = true, reused = false;
        for (let frame = 0; frame < 60; frame++) {
            const scale = [1, 0.1, 0.8, 0.25, 1.6][frame % 5];
            J.drawRender.scale = scale;
            for (let c = 0; c < live.length; c++) {
                const cell = live[c], old = ref[c];
                cell.points = cell.points || []; cell.pointsVel = cell.pointsVel || [];
                cell.x = c * 900 + frame; cell.y = -frame; cell.size = 50 + ((frame * 37 + c * 29) % 190);
                cell.isVirus = c === 2;
                const n = cell.isVirus ? 100 : Math.min(Math.max(cell.size * scale | 0, 5), 120);
                while (old.points.length > n) {
                    const i = rng() * old.points.length | 0;
                    old.points.splice(i, 1); old.pointsVel.splice(i, 1);
                }
                if (!old.points.length && n) {
                    old.points.push({ x: cell.x, y: cell.y, rl: cell.size });
                    old.pointsVel.push(rng() - 0.5);
                }
                while (old.points.length < n) {
                    const i = rng() * old.points.length | 0;
                    old.points.splice(i, 0, { ...old.points[i] });
                    old.pointsVel.splice(i, 0, old.pointsVel[i]);
                }
                const poolBefore = new Set(J.window._lmJellyPointPool || []);
                cell.updateNumPoints();
                reused = reused || cell.points.some(p => poolBefore.has(p));
                equal = equal && cell.points.length === n && cell.pointsVel.length === n &&
                    new Set(cell.points).size === n &&
                    cell.points.every((p, i) => p.parent === cell && p.x === old.points[i].x &&
                        p.y === old.points[i].y && p.rl === old.points[i].rl &&
                        cell.pointsVel[i] === old.pointsVel[i]);
                for (let i = 0; i < n; i++) {
                    cell.points[i].x += i; old.points[i].x += i;
                    cell.points[i].rl += 0.125; old.points[i].rl += 0.125;
                    cell.pointsVel[i] += 0.01; old.pointsVel[i] += 0.01;
                }
            }
        }
        check('60 changing zoom/size frames: pooled resize exactly matches original splice geometry and velocity', equal);
        check('point pool reuses records and retains no old parent', reused &&
            !!J.window._lmJellyPointPool && J.window._lmJellyPointPool.length <= 8192 &&
            J.window._lmJellyPointPool.every(p => p.parent === null));
    }

    /* PX-ALLOCATION-EXACT-WORK A: a record retired twice, or by another cell, goes into the
     * pool once; two cells binding afterwards get distinct records with their own values */
    {
        const J = loadJ();
        type PoolCell = TestCell & { jellyCap(n: number): number[]; jellyBind(i: number): TestPoint; jellyRetire(p: TestPoint | null): void };
        const A = new J.Cell() as unknown as PoolCell, Bc = new J.Cell() as unknown as PoolCell;
        const pool: TestPoint[] = J.window._lmJellyPointPool = [];
        A.jellyCap(1); Bc.jellyCap(1);
        const p = A.jellyBind(0);
        p.x = 1; p.y = 2; p.rl = 3;
        A.jellyRetire(p);
        A.jellyRetire(p);
        Bc.jellyRetire(p);
        const once = pool.length === 1 && p.parent === null && p.x === 1 && p.y === 2 && p.rl === 3;
        const pa = A.jellyBind(0), pb = Bc.jellyBind(0);
        pa.x = 1; pa.y = 2; pa.rl = 3;
        pb.x = 7; pb.y = 8; pb.rl = 9;
        const distinct = pa !== pb && pa.x === 1 && pa.y === 2 && pa.rl === 3 && pb.x === 7 && pb.y === 8 && pb.rl === 9;
        Bc.jellyRetire(pa);
        const foreign = pool.length === 0 && pa.parent === A && pa.x === 1;
        check('point pool: a record retired twice or by another cell is pooled once, later binds get distinct records', once && distinct && foreign,
            pool.length + '/' + distinct + '/' + foreign);
    }

    /* PERF-JELLY differential: the packed point storage gives exactly the perimeters the
     * point-object code gave (fixtures/diff-jelly.json, recorded from 0e2bc9166) */
    {
        const fx = diff.fixture('diff-jelly.json') as { runs: { engine: string; frames: number; sha1: string; points: number }[] };
        for (const want of fx.runs) {
            const J = loadJ();
            await J.initWasm();
            const got = runJellyFramesJ(J, want.engine, want.frames);
            check('differential ' + want.engine + ', ' + want.frames + ' frames: same points, radii and velocities as the point-object code',
                got.sha1 === want.sha1 && got.points === want.points, got.points + ' points, sha1 ' + got.sha1.slice(0, 12) + ' / ' + want.sha1.slice(0, 12));
        }
        /* records put in from outside are taken over; the records stay views of the packed slots */
        const J = loadJ();
        const c = ring(body(J, 1, 0, 0, 80), 12, 4, B.makeRng(5));
        J.drawRender.scale = 12 / 80;
        c.updateNumPoints();
        const View = J.LM._lmJellyPointType;
        check('plain records put in points are taken over as views of the packed perimeter',
            c.points.length === 12 && c.points.every((p, i) => p instanceof View && p.parent === c && p.x === c._lmJp![i * 3] && p.rl === c._lmJp![i * 3 + 2]));
        c.points[3].x = 7;
        check('  writes through a record reach the packed slot', c._lmJp![9] === 7);
    }

    {
        /* movePoints() looks up touches() on the grid once per point: it must be a fast-mode
         * object (a literal with getters is a dictionary) */
        const qtFile = _lmResolvePath('ogario/' + 'wasm_quadtree.js');
        const r = cp.spawnSync(process.execPath, ['--allow-natives-syntax', '-e',
            'var W = new Function(require("fs").readFileSync(process.argv[1], "utf8") + "; return WasmQuadTree;")();' +
            'console.log(%HasFastProperties(W) && W.size === 0 && W.ready === true ? "fast" : "slow")', qtFile], { encoding: 'utf8' });
        check('the point grid object has fast properties (size, ready still read)', String(r.stdout).trim() === 'fast', String(r.stdout || r.stderr).trim());
    }

    {
        /* movePoints() makes no heap number per point (PERF-JELLY): the grid's questions take
         * their numbers through WasmQuadTree.at (number arguments of a call that is not inlined
         * are boxed: two per point before, ~32 bytes per point here) and no closure of
         * movePoints holds one of its variables (a context object per call). Measured in a
         * new Node process: the sections above leave their own type feedback on the shared
         * code of the loader (the generic PointQuadTree path, older code). Without TurboFan
         * inlining: Node inlines the small touches(x, y, ord) wrapper into movePoints, so a
         * movePoints that went back to calling it would read 0 here, though in Chrome (Maglev)
         * the call can stay a call and box; with the flag such a movePoints reads ~32 bytes. */
        const r = cp.spawnSync(process.execPath, ['--no-turbo-inlining', __filename, '--alloc-child'], { encoding: 'utf8', maxBuffer: 1 << 20 });
        let v: unknown = null;
        try { v = JSON.parse(String(r.stdout).trim().split('\n').pop() || 'null'); } catch (_e) { v = null; }
        const m = v && typeof v === 'object' && 'per' in v && typeof v.per === 'number' && 'seen' in v && typeof v.seen === 'number' &&
            'readings' in v && Array.isArray(v.readings) ? { per: v.per, seen: v.seen, readings: v.readings.map(String) } : null;
        check('movePoints allocates no heap number per point (frozen world' + (m ? ', ' + m.seen + ' points per window' : '') + ')', !!m && m.per < 2 && m.seen > 0,
            m ? m.per + ' bytes per point in ' + m.readings.length + ' window(s) of 50 frames: ' + m.readings.slice(0, 8).join(', ') : String(r.stdout || r.stderr).trim().slice(0, 500));
    }

    {
        /* PERF-JELLY-SHAPE: every cell has one hidden class. The constructor creates the fields the
         * jelly passes, packers, labels and packet readers add later, in one order: cells made by
         * every path (new, the pool's reset, _lmRenew), with later fields first written in other
         * orders and jelly frames run, keep a new cell's keys in its order and share one map
         * (before: some 16 maps, movePoints' maxPointRad store megamorphic, ~100 bytes per cell
         * and frame). In a new Node process with --allow-natives-syntax (%HaveSameMap). */
        const r = cp.spawnSync(process.execPath, ['--allow-natives-syntax', __filename, '--shape-child'], { encoding: 'utf8', maxBuffer: 1 << 20 });
        let v: ReturnType<typeof cellShapes> | null = null;
        try { v = JSON.parse(String(r.stdout).trim().split('\n').pop() || 'null'); } catch (_e) { v = null; }
        const fail = String(r.stdout || r.stderr).trim().slice(0, 500);
        check('cell shape: cells made by every path keep a new cell\'s keys in its order after later fields and jelly frames' + (v ? ' (' + v.cells + ' cells: ' + v.paths.join(', ') + ')' : ''),
            !!v && v.badKeys.length === 0 && v.cells > 400 && v.paths.length === 3, v ? v.keys + ' keys; ' + (v.badKeys.slice(0, 3).join('; ') || 'none different') : fail);
        check('cell shape: all of them share one hidden class (%HaveSameMap)', !!v && v.maps === 1, v ? v.maps + ' map(s)' : fail);
        check('cell shape: a new cell has the later fields as own properties, undefined; _lmRenew keeps what a pellet had', !!v && v.lateUndef && v.renewKeeps,
            v ? 'undefined ' + v.lateUndef + ', kept ' + v.renewKeeps : fail);
        check('cell shape: movePoints and updateNumPoints allocate nothing per cell and frame (no megamorphic store)', !!v && v.perCell < 1,
            v ? v.perCell + ' bytes per cell and frame in ' + v.readings.length + ' window(s) of 20 frames: ' + v.readings.slice(0, 8).join(', ') : fail);
    }

    if (failed) {
        console.log(failed + ' check(s) failed');
        process.exit(1);
    }
    console.log('all jelly physics checks passed');
})().catch((e: unknown) => { console.error(e); process.exit(1); });
