/* Dense-scene jelly physics benchmark and harness.
 *
 * Loads the real jelly code from ogario/ogario.v4.js (Cell.updateNumPoints / sqDist /
 * movePoints / isInView, LM.updateQuadtree, the jelly frame preparation when it is a function)
 * and ogario/wasm_quadtree.js with wasm/quadtree.wasm into a vm, builds a seeded synthetic
 * world and times each phase of one jelly frame:
 *   prepare   point preparation (visibility + updateNumPoints, as the frame loop does it)
 *   build     collision index build (LM.updateQuadtree)
 *   queries   the broad + per-point collision queries of every cell, on their own (no changes)
 *   move      movePoints() of every cell (includes its own queries)
 *   geometry  triangle-fan vertex fill from the final points (stand-in for the GPU upload copy)
 *
 * Usage:
 *   node developers/tests/bench-dense.js            quick self-check (small scene, a few frames)
 *   node developers/tests/bench-dense.js --bench    full table: 100/500/1000/2000 bodies x 2k/10k food
 *     --frames N      measured frames per scene (default 40, plus 8 warm-up frames)
 *     --bodies a,b    body counts (default 100,500,1000,2000)
 *     --food a,b      food counts (default 2000,10000)
 *     --engine wasm|js|both   collision index: the WASM module, the JS fallback, or both (default wasm)
 *     --src FILE      another copy of ogario.v4.js (for example an older version from git)
 *     --qt FILE       another copy of wasm_quadtree.js
 *     --json          also print the results as JSON
 *   node developers/tests/bench-dense.js --equal --src OLD [--qt OLD_QT] [--frames N]
 *                   the working copy's jelly frames equal another version's, value for value
 *                   (default 300 frames per scene; see equalRuns)
 * Also used as a library by developers/tests/glbatch.js (require: nothing runs). */
'use strict';
import fs = require('fs');
import path = require('path');
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const root = path.join(__dirname, '..', '..');

interface JellyPoint {
    x: number;
    y: number;
    rl?: number;
    parent?: JellyCell;
}
interface JellyCell {
    id: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    isVirus: boolean;
    isFood: boolean;
    removed: boolean;
    invisible: boolean;
    points: JellyPoint[];
    pointsVel: number[];
    maxPointRad: number;
    /* Liquid physics (#126): the observed packet velocity and the slot */
    _lmVX?: number;
    _lmVY?: number;
    _lmVelocityAt?: number;
    targetX?: number;
    targetY?: number;
    targetSize?: number;
    _jellyFrameId?: number;
    _lmJellyRest?: boolean;
    _lmLq?: LiquidSlotView | null;
    spectator?: number;
    _lmGen?: number;
    updateNumPoints(): void;
    isInView?(): boolean;
    movePoints(): void;
    sqDist(a: unknown, b: unknown): number;
}
interface LiquidSlotView {
    cell: JellyCell | null;
    impulseCount: number;
    awake: boolean;
    pressure: number;
    cs: number;
    cx: number;
    cy: number;
    contactX: number;
    contactY: number;
    contactStrength: number;
    ux: number;
    uy: number;
    spin: number;
    impulses: { x: number; y: number; strength: number; life: number }[];
    /* the motion history and the accepted motion (#126 A10, A25: liquidMotionStage .. liquidAccepted) */
    stamp: number; velAt: number; px: number; py: number; vx: number; vy: number; sampled: boolean;
    mk: number; ok: number; osrc: number; ogen: number; ox: number; oy: number; oat: number;
}
interface QuadNode {
    children?: Array<QuadNode | null>;
    points: unknown[];
}
interface QuadTreeLike {
    size?: number;
    root?: QuadNode;
    touches?: (x: number, y: number, ord: number) => boolean;
    ordOf: (cell: JellyCell) => number;
    anyForeign: (x: number, y: number, w: number, h: number, ord: number) => boolean;
    some: (box: { x: number; y: number; w: number; h: number }, fn: (it: { parent?: JellyCell } | null | undefined) => boolean) => boolean;
}
interface WasmQuadTreeLike {
    ready: boolean;
    init(): Promise<void>;
    stats(): { points: number };
}
interface JellyLm {
    cells: JellyCell[];
    quadtree: QuadTreeLike | null;
    _wasmQuadtreeWrapper?: QuadTreeLike;
    viewX: number;
    viewY: number;
    camMinX: number;
    camMinY: number;
    camMaxX: number;
    camMaxY: number;
    hideSmallBots: boolean;
    prepareJellyCells(cells: JellyCell[], scratch: JellyCell[]): JellyCell[];
    updateQuadtree(cells: JellyCell[]): void;
    _lmLqRt?: { slots: LiquidSlotView[]; live: LiquidSlotView[]; free: LiquidSlotView[] } | null;
    _lmLqK: { membraneLimit: number; splitAmp: number; splitLife: number; feedAmp: number; feedLife: number; reactMinDiameter: number };
    prepareLiquidCells(cells: JellyCell[], out: JellyCell[], now: number, pad: number): JellyCell[];
    clearLiquid(cells: JellyCell[], src?: number): void;
    liquidEat(eater: JellyCell, victim: JellyCell, sx: number, sy: number, vSize: number, wasPlayer: boolean): void;
    liquidEatStage(eater: JellyCell, victim: JellyCell, sx: number, sy: number, vSize: number, wasPlayer: boolean): void;
    liquidEatsCommit(): void;
    liquidEatsDrop(): void;
    liquidMotionOpen(src: number, gen: number, at: number, sp: object | null): number;
    liquidMotionStage(tok: number, s: LiquidSlotView, cell: JellyCell, x: number, y: number): void;
    liquidMotionCommit(src: number, gen: number, sp: object | null): number;
    liquidMotionDrop(tok: number): void;
    liquidSplit(cell: object, dx: number, dy: number): void;
    liquidStep(s: LiquidSlotView, dt: number): void;
    liquidFeedSeen(cell: object): void;
    liquidFeeds(own: object[]): void;
    liquidPop(cell: object, dx: number, dy: number): void;
    liquidPiece(cell: object, parent: object | null, lx: number, ly: number, share: number, pop: boolean): void;
}
interface JellyDrawRender {
    scale: number;
    canvasWidth: number;
    canvasHeight: number;
    _jellyFrameId: number;
    _lmDeformCullPad(): number;
}
interface JellyEnv {
    window: Record<string, unknown>;
    console: Console;
    performance: { now(): number };
    fetch(): Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;
    rng: () => number;
    Math: Math;
}
interface JellyScope {
    LM: JellyLm;
    Cell: new () => JellyCell;
    drawRender: JellyDrawRender;
    defaultmapsettings: { jellyPhisycs: boolean };
    defaultSettings: Record<string, unknown>;
    getQT(): WasmQuadTreeLike | undefined;
    setQT(v: WasmQuadTreeLike | undefined): void;
}
interface LoadedJelly {
    env: JellyEnv;
    window: Record<string, unknown>;
    LM: JellyLm;
    Cell: new () => JellyCell;
    drawRender: JellyDrawRender;
    defaultmapsettings: { jellyPhisycs: boolean };
    /* the settings the Liquid slices read (virusSpikesSize, the virus colours) */
    defaultSettings: Record<string, unknown>;
    WasmQuadTree: WasmQuadTreeLike | undefined;
    hasPrepare: boolean;
    initWasm(): Promise<boolean>;
    setEngine(engine: string): void;
    setRandomSeed(seed: number): void;
}
interface FrameStats {
    prepare: number;
    build: number;
    queries: number;
    move: number;
    geometry: number;
    cells: number;
    points: number;
    counts: { broad: number; skipped: number; narrow: number; hits: number };
}
interface SceneMetrics {
    bodies: number;
    food: number;
    cells: number;
    points: number;
    inside: number;
    indexed: number;
    counts: { broad: number; skipped: number; narrow: number; hits: number };
    engine?: string;
    prepare?: { p50: number; p95: number };
    build?: { p50: number; p95: number };
    queries?: { p50: number; p95: number };
    move?: { p50: number; p95: number };
    geometry?: { p50: number; p95: number };
    total?: { p50: number; p95: number };
}

function sliceBetween(src: string, from: string, to: string): string {
    const a = src.indexOf(from);
    if (a < 0) throw new Error('not found in ogario.v4.js: ' + from);
    const b = src.indexOf(to, a + from.length);
    if (b < 0) throw new Error('not found in ogario.v4.js: ' + to);
    return src.slice(a, b);
}

/* Park-Miller style LCG: deterministic and the same on every machine. */
function makeRng(seed: number): () => number {
    let s = (seed >>> 0) || 1;
    return function () {
        s = (Math.imul(s, 48271) % 2147483647 + 2147483647) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

/* Load the jelly code into a fresh vm context. Returns an object with the context, the Cell
 * constructor, LM, a helper to run one frame by phases and initWasm() (async). */
function loadJelly(opts: { src?: string | null; qt?: string | null; physicsSeed?: number } = {}): LoadedJelly {
    const src = _lmReadSource(opts.src || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
    const qtSrc = _lmReadSource(opts.qt || _lmResolvePath('ogario/' + ('wasm_quadtree.js'))).replace(/\r\n/g, '\n');
    const pqtSrc = _lmReadSource(_lmResolvePath('ogario/' + ('quadtree.js')));
    const wasmBytes = fs.readFileSync(path.join(root, 'wasm', 'quadtree.wasm'));
    /* a unit's display-transform signature (mb-twins.js), Liquid's per-update coordinate basis */
    const xfSig = sliceBetween(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'multibox', 'mb-twins.js'), 'utf8').replace(/\r\n/g, '\n'),
        'function lmMbXfSig(', '\nfunction _lmMbXfChanged(');

    const cellBody = sliceBetween(src, '        this.updateNumPoints = function () {', '        this.update = function (x, y, mass, isVirus, isPlayer, nick) {') +
        sliceBetween(src, '        this.isInView = function () {', '        this.isInV = function () {');
    /* The frame's preparation pass, when the source has it as an LM function (it sits just
     * before updateQuadtree). */
    const hasPrepare = src.indexOf('        prepareJellyCells: function (') >= 0;
    const lmBody = sliceBetween(src, hasPrepare ? '        prepareJellyCells: function (' : '        updateQuadtree: function (', '        isFreeSpectate: false,');

    /* Plain function scope, not a vm context: global lookups through a vm context are many
     * times slower and would distort the timings. The slices see these names as their globals. */
    const env: JellyEnv = {
        window: {},
        console: console,
        performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
        fetch: async function () {
            return { ok: true, status: 200, arrayBuffer: async () => wasmBytes.buffer.slice(wasmBytes.byteOffset, wasmBytes.byteOffset + wasmBytes.byteLength) };
        },
        rng: makeRng(opts.physicsSeed || 7),
        Math: Object.create(Math) as Math
    };
    env.Math.random = function () { return env.rng(); };
    const factory = new Function('env',
        'var window = env.window, console = env.console, performance = env.performance, fetch = env.fetch, Math = env.Math;\n' +
        'var drawRender = { scale: 0.35, canvasWidth: 1920, canvasHeight: 1080, _jellyFrameId: 0, _lmDeformCullPad: function () { return 0; } };\n' +
        'var defaultSettings = { virusSpikesSize: 6 };\n' +
        'var defaultmapsettings = { jellyPhisycs: true };\n' +
        'var LM_UNIT_ID_STEP = 1e9;\n' +
        'function lmMultiboxIdMaster() { return false; }\n' +
        /* the replay clock (replay-runtime.js) the Liquid checks set through window._tReplay */
        'function lmIsReplayConn() { return !!window._tReplay; }\n' +
        'function lmReplayClockMs() { return window._tReplay ? window._tReplay.ms : null; }\n' +
        /* the frame's source proof (mb-feed-match.js, mb-twins.js): window._tNoFeed names a source
         * that does not contribute, window._tOldGen a socket generation that is not current */
        'function _lmMbFeeds(c) { return !(window._tNoFeed && c.spectator === window._tNoFeed); }\n' +
        'function _lmMbGenCurrent(c) { return !(window._tOldGen && c._lmGen === window._tOldGen); }\n' +
        xfSig + '\n' + pqtSrc + '\n' + qtSrc + '\n' +
        'var LM = ({ quadtree: null,\n' + lmBody + '});\n' +
        'LM.cells = []; LM.viewX = 0; LM.viewY = 0; LM.camMinX = 0; LM.camMinY = 0; LM.camMaxX = 0; LM.camMaxY = 0; LM.hideSmallBots = false;\n' +
        'function Cell() {\n' + cellBody + '}\n' +
        'return { LM: LM, Cell: Cell, drawRender: drawRender, defaultmapsettings: defaultmapsettings, defaultSettings: defaultSettings,\n' +
        '  getQT: function () { return WasmQuadTree; }, setQT: function (v) { WasmQuadTree = v; } };') as (e: JellyEnv) => JellyScope;
    const scope = factory(env);
    const wasmRef = scope.getQT();

    const api: LoadedJelly = {
        env: env,
        window: env.window,
        LM: scope.LM,
        Cell: scope.Cell,
        drawRender: scope.drawRender,
        defaultmapsettings: scope.defaultmapsettings,
        defaultSettings: scope.defaultSettings,
        WasmQuadTree: wasmRef,
        hasPrepare: hasPrepare,
        initWasm: async function () {
            const log = console.log;
            console.log = function () { };
            try { await wasmRef?.init(); } finally { console.log = log; }
            return !!wasmRef?.ready;
        },
        /* 'wasm' uses the module when it loaded; 'js' hides it so the JS fallback runs. */
        setEngine: function (engine: string) { scope.setQT(engine === 'js' ? undefined : wasmRef); },
        /* the jelly wave's jitter state (window._lmJellyRnd) is emptied too: the next step seeds
         * it from this Math.random */
        setRandomSeed: function (seed: number) { env.rng = makeRng(seed); delete env.window['_lmJellyRnd']; }
    };
    return api;
}

/* Viewport of the scene: 1920x1080 canvas at scale 0.35 around (0, 0). */
function setCamera(J: LoadedJelly): { w: number; h: number } {
    const LM = J.LM, d = J.drawRender;
    const w = d.canvasWidth / d.scale, h = d.canvasHeight / d.scale;
    LM.viewX = 0; LM.viewY = 0;
    LM.camMinX = -w / 2; LM.camMaxX = w / 2; LM.camMinY = -h / 2; LM.camMaxY = h / 2;
    return { w: w, h: h };
}

/* Seeded synthetic world: non-food bodies (viruses, clusters of overlapping cells, groups of
 * coincident cells at the same place, a few off screen) plus food. */
function makeScene(J: LoadedJelly, nBodies: number, nFood: number, seed: number, extra: { hiddenEvery?: number } = {}): JellyCell[] {
    const rng = makeRng(seed || 12345);
    const view = setCamera(J);
    const cells: JellyCell[] = [];
    let id = 1;
    function body(x: number, y: number, sz: number, isVirus: boolean): JellyCell {
        const c = new J.Cell();
        c.id = id++; c.x = x; c.y = y; c.size = sz; c.isVirus = !!isVirus; c.isFood = false;
        c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0;
        c.vx = (rng() - 0.5) * 6; c.vy = (rng() - 0.5) * 6;
        cells.push(c);
        return c;
    }
    const hw = view.w / 2, hh = view.h / 2;
    void hh;
    const clusters: Array<[number, number]> = [];
    for (let k = 0; k < 8; k++) clusters.push([(rng() - 0.5) * view.w * 0.8, (rng() - 0.5) * view.h * 0.8]);
    function pickSize(): number {
        const r = rng();
        if (r < 0.7) return 30 + rng() * 50;
        if (r < 0.95) return 80 + rng() * 170;
        return 250 + rng() * 450;
    }
    let made = 0;
    while (made < nBodies) {
        const r = rng();
        if (r < 0.08) { body((rng() - 0.5) * view.w, (rng() - 0.5) * view.h, 100, true); made++; }
        else if (r < 0.38) {
            const cl = clusters[(rng() * clusters.length) | 0];
            body(cl[0] + (rng() - 0.5) * 800, cl[1] + (rng() - 0.5) * 800, pickSize(), false); made++;
        } else if (r < 0.46) {
            /* coincident group: same place and size (split pieces, multibox copies) */
            const x = (rng() - 0.5) * view.w, y = (rng() - 0.5) * view.h, s = pickSize();
            const n = 2 + ((rng() * 3) | 0);
            for (let k = 0; k < n && made < nBodies; k++) { const c = body(x, y, s, false); c.vx = cells[cells.length - 1 - k] ? cells[cells.length - 1 - k].vx : 0; c.vy = 0; made++; }
        } else if (r < 0.52) {
            /* off screen */
            const side = rng() < 0.5 ? -1 : 1;
            body(side * (hw + 600 + rng() * 2000), (rng() - 0.5) * view.h, pickSize(), false); made++;
        } else { body((rng() - 0.5) * view.w * 1.05, (rng() - 0.5) * view.h * 1.05, pickSize(), false); made++; }
    }
    if (extra.hiddenEvery) {
        for (let i = 0; i < cells.length; i += extra.hiddenEvery) cells[i].invisible = true;
    }
    for (let f = 0; f < nFood; f++) {
        const c = new J.Cell();
        c.id = id++; c.x = (rng() - 0.5) * view.w * 1.4; c.y = (rng() - 0.5) * view.h * 1.4; c.size = 10 + rng() * 4;
        c.isFood = true; c.isVirus = false; c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.vx = 0; c.vy = 0;
        cells.push(c);
    }
    J.LM.cells = cells;
    return cells;
}

/* Move bodies a little each frame (bounce inside a box a bit bigger than the view). */
function stepWorld(J: LoadedJelly, cells: readonly JellyCell[]): void {
    const LM = J.LM;
    const bx = (LM.camMaxX - LM.camMinX) * 0.8, by = (LM.camMaxY - LM.camMinY) * 0.8;
    for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        if (c.isFood) continue;
        c.x += c.vx; c.y += c.vy;
        if (c.x > bx || c.x < -bx) c.vx = -c.vx;
        if (c.y > by || c.y < -by) c.vy = -c.vy;
    }
}

/* The frame loop's preparation pass as it was inline in the render function (used when the
 * source has no LM.prepareJellyCells). */
function prepareInline(LM: JellyLm, out: JellyCell[]): JellyCell[] {
    out.length = 0;
    for (let i = 0; i < LM.cells.length; i++) {
        const c = LM.cells[i];
        if (!c || c.removed || c.isFood || typeof c.updateNumPoints !== 'function') continue;
        let inView = true;
        if (typeof c.isInView === 'function') { try { inView = c.isInView(); } catch (_e) { inView = true; } }
        if (!inView) continue;
        c.updateNumPoints();
        if (c.points && c.points.length >= 3 && c.pointsVel && c.pointsVel.length === c.points.length) out.push(c);
    }
    return out;
}

/* Broad + per-point queries of every cell without changing anything (what movePoints asks):
 * one broad query per cell, then one question per point. */
function queriesOnly(LM: JellyLm, cells: readonly JellyCell[], counts: { broad: number; skipped: number; narrow: number; hits: number }): void {
    const qt = LM.quadtree;
    if (!qt) return;
    const probe = { x: 0, y: 0, w: 10, h: 10 };
    const grid = typeof qt.touches === 'function';
    for (let ci = 0; ci < cells.length; ci++) {
        const self = cells[ci], pts = self.points, len = pts.length;
        const step = len;
        const ord = grid ? qt.ordOf(self) : -1;
        for (let a = 0; a < len; a += step) {
            const end = Math.min(a + step, len);
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (let i = a; i < end; i++) {
                const p = pts[i];
                if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
                if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
            }
            let broadHit: boolean;
            if (grid) broadHit = qt.anyForeign(minX - 6, minY - 6, maxX - minX + 12, maxY - minY + 12, ord);
            else {
                probe.x = minX - 6; probe.y = minY - 6; probe.w = maxX - minX + 12; probe.h = maxY - minY + 12;
                broadHit = qt.some(probe, (it) => !!it && it.parent !== self);
                probe.w = 10; probe.h = 10;
            }
            counts.broad++;
            if (!broadHit) { counts.skipped++; continue; }
            for (let i = a; i < end; i++) {
                const p = pts[i];
                let hit: boolean;
                if (grid) hit = qt.touches!(p.x, p.y, ord);
                else {
                    probe.x = p.x - 5; probe.y = p.y - 5;
                    hit = qt.some(probe, (it) => !!it && it.parent !== self && self.sqDist(it, p) <= 25);
                }
                counts.narrow++;
                if (hit) counts.hits++;
            }
        }
    }
}

/* Triangle-fan fill: centre, every point, first point again (2 floats per vertex). */
let fanBuf = new Float32Array(1 << 16);
function geometryFill(cells: readonly JellyCell[]): number {
    let need = 0;
    for (let i = 0; i < cells.length; i++) need += (cells[i].points.length + 2) * 2;
    if (fanBuf.length < need) fanBuf = new Float32Array(need * 2);
    let o = 0;
    for (let i = 0; i < cells.length; i++) {
        const c = cells[i], pts = c.points;
        fanBuf[o++] = c.x; fanBuf[o++] = c.y;
        for (let k = 0; k < pts.length; k++) { fanBuf[o++] = pts[k].x; fanBuf[o++] = pts[k].y; }
        fanBuf[o++] = pts[0].x; fanBuf[o++] = pts[0].y;
    }
    return o;
}

function now(): number { return Number(process.hrtime.bigint()) / 1e6; }

/* One jelly frame by phases. Returns per-phase milliseconds. */
function runFrame(J: LoadedJelly, scratch: JellyCell[], withQueries?: boolean): FrameStats {
    const LM = J.LM;
    J.drawRender._jellyFrameId++;
    const t0 = now();
    const jc = J.hasPrepare ? LM.prepareJellyCells(LM.cells, scratch) : prepareInline(LM, scratch);
    const t1 = now();
    if (jc.length) LM.updateQuadtree(jc); else LM.quadtree = null;
    const t2 = now();
    const counts = { broad: 0, skipped: 0, narrow: 0, hits: 0 };
    if (withQueries) queriesOnly(LM, jc, counts);
    const t3 = now();
    for (let i = 0; i < jc.length; i++) jc[i].movePoints();
    const t4 = now();
    geometryFill(jc);
    const t5 = now();
    let pts = 0;
    for (let i = 0; i < jc.length; i++) pts += jc[i].points.length;
    return { prepare: t1 - t0, build: t2 - t1, queries: t3 - t2, move: t4 - t3, geometry: t5 - t4, cells: jc.length, points: pts, counts: counts };
}

function pct(a: readonly number[], p: number): number {
    const s = a.slice().sort((x, y) => x - y);
    if (!s.length) return 0;
    const i = (s.length - 1) * p / 100, lo = Math.floor(i), hi = Math.ceil(i);
    return s[lo] + (s[hi] - s[lo]) * (i - lo);
}

/* Points of the prepared cells inside the viewport box (float32 compare, as the index does):
 * what a complete index holds. */
function insidePoints(J: LoadedJelly, cells: readonly JellyCell[]): number {
    const d = J.drawRender, LM = J.LM, f = Math.fround;
    const w = d.canvasWidth / d.scale, h = d.canvasHeight / d.scale;
    const x0 = f(LM.viewX - w / 2), y0 = f(LM.viewY - h / 2), x1 = f(x0 + f(w)), y1 = f(y0 + f(h));
    let n = 0;
    for (const c of cells) for (const p of c.points) {
        const x = f(p.x), y = f(p.y);
        if (isFinite(p.x) && isFinite(p.y) && x >= x0 && x <= x1 && y >= y0 && y <= y1) n++;
    }
    return n;
}

function indexedPoints(J: LoadedJelly): number {
    const qt = J.LM.quadtree;
    if (!qt) return 0;
    if (typeof qt.size === 'number') return qt.size;
    if (qt === J.LM._wasmQuadtreeWrapper && J.WasmQuadTree) return J.WasmQuadTree.stats().points;
    /* JS PointQuadTree: count by walking */
    let n = 0;
    (function walk(node: QuadNode | null | undefined): void {
        if (!node) return;
        if (node.children) node.children.forEach(walk);
        else n += node.points.length;
    })(qt.root);
    return n;
}

async function benchScene(J: LoadedJelly, nBodies: number, nFood: number, frames: number, warm: number): Promise<SceneMetrics> {
    J.setRandomSeed(99);
    const cells = makeScene(J, nBodies, nFood, 4242 + nBodies);
    const scratch: JellyCell[] = [];
    const keys = ['prepare', 'build', 'queries', 'move', 'geometry'] as const;
    const acc: Record<'prepare' | 'build' | 'queries' | 'move' | 'geometry' | 'total', number[]> = {
        prepare: [], build: [], queries: [], move: [], geometry: [], total: []
    };
    let last: FrameStats | null = null;
    for (let f = 0; f < warm + frames; f++) {
        stepWorld(J, cells);
        const r = runFrame(J, scratch, true);
        if (f >= warm) {
            keys.forEach((k) => acc[k].push(r[k]));
            acc.total.push(r.prepare + r.build + r.move + r.geometry);
        }
        last = r;
    }
    if (!last) throw new Error('Expected at least one frame');
    const out: SceneMetrics = {
        bodies: nBodies, food: nFood, cells: last.cells, points: last.points,
        inside: insidePoints(J, scratch), indexed: indexedPoints(J), counts: last.counts
    };
    (['prepare', 'build', 'queries', 'move', 'geometry', 'total'] as const).forEach((k) => {
        out[k] = { p50: pct(acc[k], 50), p95: pct(acc[k], 95) };
    });
    return out;
}

function fmt(x: { p50: number; p95: number }): string { return x.p50.toFixed(2) + '/' + x.p95.toFixed(2); }

/* #126 Liquid physics in the same harness (LM.prepareLiquidCells; no Jelly code runs): every drawn
 * body gets this frame's perimeter, the slots stay bounded, each contour keeps the area pi R^2 and
 * the membrane limit, accelerating bodies deform, two runs are identical, a paused replay freezes
 * the contours, resting bodies settle round, an eat gives an impulse and clearLiquid drops it all. */
function liquidChecks(J: LoadedJelly, check: (n: string, c: boolean) => void): void {
    const LM = J.LM, d = J.drawRender, win = J.window;
    const counts = [12, 24, 32, 48, 64, 96, 100, 128];
    let out: JellyCell[] = [];
    let t = 1000;
    const frame = (): void => {
        d._jellyFrameId++;
        t += 1000 / 60;
        out = LM.prepareLiquidCells(LM.cells, out, t, 0);
    };
    const snapshot = (): number[] => {
        const v: number[] = [];
        for (const c of out) for (const p of c.points) v.push(p.x, p.y, (p as JellyPoint & { rl: number }).rl);
        return v;
    };
    /* live play (#126 A10, A25): one committed world update per source of the cells of list at
     * time at, each record at its cell's position (or pos(c)); only cells holding a slot stage */
    const motion = (list: readonly JellyCell[], at: number, pos?: (c: JellyCell) => [number, number]): void => {
        const srcs: number[] = [];
        for (const c of list) {
            if (c.isFood) continue;
            if (c._lmGen === undefined) c._lmGen = 0;
            const sc = c.spectator || 0;
            if (srcs.indexOf(sc) < 0) srcs.push(sc);
        }
        for (const src of srcs) {
            const tok = LM.liquidMotionOpen(src, 0, at, null);
            for (const c of list) {
                if (c.isFood || (c.spectator || 0) !== src || !c._lmLq) continue;
                const p = pos ? pos(c) : null;
                LM.liquidMotionStage(tok, c._lmLq, c, p ? p[0] : c.x, p ? p[1] : c.y);
            }
            LM.liquidMotionCommit(src, 0, null);
        }
    };
    const run = (frames: number): { snap: number[]; deformed: number; spread: number } => {
        LM.clearLiquid(LM.cells);
        const cells = makeScene(J, 400, 100, 777);
        t = 1000;
        let deformed = 0, spread = 1;
        for (let f = 0; f < frames; f++) {
            /* a committed update every 3 frames; half of the bodies turn round every 12 frames */
            if (f % 3 === 0) {
                for (let i = 0; i < cells.length; i++) {
                    const c = cells[i];
                    if (c.isFood) continue;
                    if (f % 12 === 0 && (i & 1)) { c.vx = -c.vx; c.vy = -c.vy; }
                }
                motion(cells, t);
            }
            stepWorld(J, cells);
            frame();
        }
        for (const c of out) {
            let lo = Infinity, hi = 0;
            for (const p of c.points) { const rl = (p as JellyPoint & { rl: number }).rl; if (rl < lo) lo = rl; if (rl > hi) hi = rl; }
            if (hi / lo > 1.002) deformed++;
            if (hi / lo > spread) spread = hi / lo;
        }
        return { snap: snapshot(), deformed, spread };
    };
    const a = run(90);
    const rt = LM._lmLqRt;
    check('liquid: the drawn bodies get this frame\'s perimeter', out.length > 100 && out.every((c) =>
        counts.indexOf(c.points.length) >= 0 && c.pointsVel.length === 0 && c._jellyFrameId === d._jellyFrameId && c.maxPointRad > 0));
    check('liquid: at most 256 slots, some in use', !!rt && rt.slots.length <= 256 && rt.live.length > 0);
    let areaOk = true, limitOk = true;
    const lim = LM._lmLqK.membraneLimit;
    for (const c of out) {
        const pts = c.points as Array<JellyPoint & { rl: number }>;
        let area = 0;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i], q = pts[(i + 1) % pts.length];
            area += (p.x - c.x) * (q.y - c.y) - (q.x - c.x) * (p.y - c.y);
            if (!(p.rl / c.size >= 1 - lim - 1e-9 && p.rl / c.size <= 1 + lim + 1e-9)) limitOk = false;
        }
        if (!c.isVirus && Math.abs(area / 2 / (Math.PI * c.size * c.size) - 1) > 1e-9) areaOk = false;
    }
    check('liquid: every contour keeps the area pi R^2', areaOk);
    check('liquid: every radius stays within the membrane limit', limitOk);
    check('liquid: accelerating bodies deform', a.deformed > 10);
    check('liquid: clearly, the widest contour over 10 % out of round (' + ((a.spread - 1) * 100).toFixed(1) + ' %)', a.spread > 1.1);
    const b = run(90);
    check('liquid: two runs give identical contours', a.snap.length === b.snap.length && a.snap.every((v, i) => v === b.snap[i]));
    win['_lmReplayPaused'] = true;
    const before = snapshot();
    for (let f = 0; f < 5; f++) frame();
    const after = snapshot();
    win['_lmReplayPaused'] = false;
    check('liquid: a paused replay freezes the contours', before.length === after.length && before.every((v, i) => v === after[i]));
    for (let f = 0; f < 300; f++) frame();
    const live = LM._lmLqRt ? LM._lmLqRt.live : [];
    const asleep = live.filter((s) => !s.awake);
    const round = asleep.every((s) => {
        const c = s.cell;
        if (!c) return false;
        const pts = c.points as Array<JellyPoint & { rl: number }>;
        return pts.every((p) => p.rl === pts[0].rl);
    });
    check('liquid: resting bodies sleep and draw round', asleep.length > live.length / 2 && round);
    /* a virus that grew feeds pressure once per accepted (server) radius change (targetSize), from
     * the frame before only: not across a gap (a seek), never from the drawn size easing toward it */
    const vs = asleep.find((x) => !!x.cell && x.cell.isVirus);
    let gapP = -1, drawnP = -1, contP = -1, onceP = -1;
    if (vs && vs.cell) {
        const vc = vs.cell, size0 = vc.size;
        vc.targetSize = size0; frame();
        vc.targetSize += 8; t += 1000; frame();
        gapP = vs.pressure;
        vc.size += 8; frame(); vc.size += 4; frame();
        drawnP = vs.pressure;
        vc.targetSize += 8; frame();
        contP = vs.pressure;
        frame(); frame();
        onceP = vs.pressure;
        vc.size = vc.targetSize = size0;
    }
    check('liquid: a virus gets pressure once per accepted radius growth: none over a gap or from its drawn size, then it only decays',
        !!vs && gapP === 0 && drawnP === 0 && contP > 0 && onceP < contP);
    for (let f = 0; f < 300; f++) frame();
    const s = asleep.find((x) => !!x.cell && !x.cell.isVirus);
    const food = J.LM.cells.find((c) => c.isFood);
    /* a replay seek re-handles old packets (_lmReplayQuiet): their eats give nothing */
    win['_lmReplayQuiet'] = 1;
    if (s && s.cell && food) LM.liquidEat(s.cell, food, s.cell.x + s.cell.size, s.cell.y, 12, false);
    win['_lmReplayQuiet'] = 0;
    check('liquid: an eat during a replay seek gives no impulse', !!s && s.impulseCount === 0 && !s.awake);
    if (s && s.cell && food) LM.liquidEat(s.cell, food, s.cell.x + s.cell.size, s.cell.y, 12, false);
    check('liquid: an eat gives the eater an impulse', !!s && s.impulseCount === 1 && s.awake);
    /* an own split and an own feed (owner: "very slight"): a membrane bulge only, below a pellet
     * eat's, gone within its life; none during a replay seek, on a cell too small on the screen,
     * for a feed without the mass lost (a refused send), or while Liquid does not run */
    {
        type RCell = JellyCell & { targetX: number; targetY: number; targetSize: number; startSize: number; isEjected?: boolean; removed?: boolean };
        for (let f = 0; f < 60; f++) frame();
        const K = LM._lmLqK, lim = K.membraneLimit;
        const rs = (LM._lmLqRt ? LM._lmLqRt.live : []).find((x) => !!x.cell && !x.cell.isVirus && !x.awake && 2 * x.cell.size * d.scale >= K.reactMinDiameter && x !== s);
        const c = rs && rs.cell as RCell | null;
        /* out of round: the widest over the narrowest radius (a round polygon of n points is a bit
         * wider than R to keep the area pi R^2) */
        const dev = (): number => { if (!c) return 0; let lo = Infinity, hi = 0; for (const p of c.points as Array<JellyPoint & { rl: number }>) { lo = Math.min(lo, p.rl); hi = Math.max(hi, p.rl); } return hi / lo - 1; };
        let quiet = -1, small = -1, peak = 0, after = -1, still = false, quietFeed = -1, feed = -1, feedAmp = 0;
        if (rs && c) {
            win['_lmReplayQuiet'] = 1; LM.liquidSplit(c, 1, 0); win['_lmReplayQuiet'] = 0;
            quiet = rs.impulseCount;
            const sc = d.scale; d.scale = (K.reactMinDiameter - 1) / (2 * c.size); LM.liquidSplit(c, 1, 0); d.scale = sc;
            small = rs.impulseCount;
            LM.liquidSplit(c, 1, 0);
            const amp = rs.impulseCount === 1 ? rs.impulses[0].strength : -1;
            still = rs.pressure === 0 && rs.ux === 0 && rs.uy === 0 && rs.spin === 0;
            for (let f = 0; f < 4; f++) { frame(); peak = Math.max(peak, dev()); }
            for (let f = 0; f < 30; f++) frame();
            after = rs.impulseCount;
            for (let f = 0; f < 120; f++) frame();
            check('liquid: an own split bulges very slightly (below a pellet eat), no push, spin or pressure; gone within its life, then round again (peak ' + (peak * 100).toFixed(2) + ' % of the radius)',
                amp === K.splitAmp && amp < 0.1 && K.splitLife <= 0.25 && still && peak > 0 && peak <= K.splitAmp * lim * 1.4 * 1.05 && after === 0 && dev() < 1e-9);
            /* the feed: a new ejected cell at the edge of an own cell that lost about its mass */
            c.targetX = c.x; c.targetY = c.y; c.targetSize = c.size; c.startSize = c.size;
            const ej = { isEjected: true, removed: false, targetSize: 0.25 * c.size, targetX: c.x + c.size, targetY: c.y };
            LM.liquidFeedSeen(ej); LM.liquidFeeds([c]);
            const refusedFeed = rs.impulseCount;
            c.startSize = Math.sqrt(c.size * c.size + ej.targetSize * ej.targetSize);
            win['_lmReplayQuiet'] = 1; LM.liquidFeedSeen(ej); LM.liquidFeeds([c]); win['_lmReplayQuiet'] = 0;
            quietFeed = rs.impulseCount;
            LM.liquidFeedSeen(ej); LM.liquidFeeds([c]);
            feed = rs.impulseCount; feedAmp = feed === 1 ? rs.impulses[0].strength : -1;
            for (let f = 0; f < 30; f++) frame();
            check('liquid: an own feed bulges very slightly (smaller than a split), only with the mass lost (a refused send: none), gone within its life',
                refusedFeed === 0 && feed === 1 && feedAmp === K.feedAmp && K.feedAmp < K.splitAmp && K.feedLife <= 0.25 && rs.impulseCount === 0);
        }
        check('liquid: no split or feed reaction during a replay seek or on a cell too small on the screen', !!rs && quiet === 0 && small === 0 && quietFeed === 0);
    }
    /* #126 A24: the contact is a blended vector: a new contact eases in (no snap to its peak), a
     * deeper one in another direction turns it gradually, and it fades when the contact ends */
    {
        const cs = (LM._lmLqRt ? LM._lmLqRt.live : []).find((x) => !!x.cell && !x.cell.isVirus && x !== s);
        let first = -1, firstX = -1, turnX = -1, turnY = -1, faded = -1;
        if (cs) {
            cs.contactX = cs.contactY = cs.contactStrength = 0;
            cs.cs = 0.08; cs.cx = 1; cs.cy = 0;
            LM.liquidStep(cs, 1 / 60);
            first = cs.contactStrength; firstX = cs.contactX;
            cs.cs = 0.09; cs.cx = 0; cs.cy = 1;
            LM.liquidStep(cs, 1 / 60);
            turnX = cs.contactX; turnY = cs.contactY;
            cs.cs = 0;
            for (let k = 0; k < 60; k++) LM.liquidStep(cs, 1 / 60);
            faded = cs.contactStrength;
        }
        check('liquid: a contact eases in and turns as a blended vector (no snap to its peak), then fades',
            !!cs && first > 0 && first < 0.08 && firstX === 1 && turnX > 0 && turnY > 0 && turnY < 1 && faded < 1e-4);
    }
    /* ejected mass has no material: a body becoming ejected mass loses its slot, drawn round */
    const ej = s && s.cell;
    if (ej) { (ej as JellyCell & { isEjected?: boolean }).isEjected = true; frame(); }
    check('liquid: ejected mass takes no slot', !!ej && !ej._lmLq && out.indexOf(ej) >= 0);
    if (ej) (ej as JellyCell & { isEjected?: boolean }).isEjected = false;
    LM.clearLiquid(LM.cells);
    check('liquid: clearLiquid drops the runtime and every perimeter', !LM._lmLqRt &&
        LM.cells.every((c) => !c.points.length && !c._lmLq));
    /* Classic or Jelly (no runtime): a split or feed changes nothing and starts nothing */
    const anyCell = LM.cells.find((c) => !c.isFood);
    if (anyCell) { LM.liquidSplit(anyCell, 1, 0); LM.liquidFeedSeen(anyCell); LM.liquidFeeds([anyCell]); }
    check('liquid: no split or feed reaction while Liquid does not run', !!anyCell && !LM._lmLqRt && !anyCell._lmLq);
    /* the system asks for reduced motion: round contours, no slot */
    win['matchMedia'] = (): { matches: boolean } => ({ matches: true });
    const calm = run(30);
    win['matchMedia'] = undefined;
    check('liquid: reduced motion draws every contour round without slots', calm.deformed === 0 &&
        !!LM._lmLqRt && LM._lmLqRt.live.length === 0 && out.length > 100);
    LM.clearLiquid(LM.cells);
    replayChecks();
    LM.clearLiquid(LM.cells);
    practiceChecks();
    LM.clearLiquid(LM.cells);
    slotChecks();
    LM.clearLiquid(LM.cells);
    wallChecks();
    LM.clearLiquid(LM.cells);
    popChecks();
    LM.clearLiquid(LM.cells);
    touchChecks();
    LM.clearLiquid(LM.cells);
    modeChecks();
    LM.clearLiquid(LM.cells);
    resyncChecks();
    LM.clearLiquid(LM.cells);
    motionChecks();
    LM.clearLiquid(LM.cells);

    /* #126 A26 §3 / A28 §2: the map wall. A proven border (the map owner applied this socket's
     * current server border) flattens the side of a cell facing it, steadily (no growth, no wake
     * while resting), both walls in a corner, a sliding cell turns; no ray ever reaches past
     * max(base, its distance to the wall) while the area stays pi R^2; an unproven or stale border,
     * a spectator's cell or a cell away from the wall: nothing; Expanding Land: the circle only. */
    function wallChecks(): void {
        type Border = { minX: number; minY: number; maxX: number; maxY: number; epoch: number };
        type WSlot = LiquidSlotView & { wall: Float64Array; wnx: number; wny: number };
        type Pt = JellyPoint & { rl: number };
        const L = LM as JellyLm & {
            _connectSeq?: number; _lmServerBorder?: Border | null; _lmServerBorderNow?: () => Border | null;
            mapMinX?: number; mapMinY?: number; mapMaxX?: number; mapMaxY?: number; isLegendWorld?: boolean; serverType?: string;
            _lmLqRt?: { wk: number; live: LiquidSlotView[] } | null;
        };
        const K = LM._lmLqK as JellyLm['_lmLqK'] & { wallMax: number; wallBand: number; wallRange: number; maxSpin: number };
        const border = (b: Border, el: boolean): void => {
            L._connectSeq = 1; L._lmServerBorder = b;
            L._lmServerBorderNow = function () { const x = L._lmServerBorder; return x && x.epoch === L._connectSeq ? x : null; };
            L.mapMinX = b.minX; L.mapMinY = b.minY; L.mapMaxX = b.maxX; L.mapMaxY = b.maxY;
            L.isLegendWorld = el; L.serverType = el ? 'expandingland' : 'private';
        };
        setCamera(J);
        let id = 5e6;
        const mk = (x: number, y: number, size: number): JellyCell => {
            const c = new J.Cell();
            c.id = id++; c.x = x; c.y = y; c.size = size; c.isVirus = false; c.isFood = false; c.targetSize = size;
            c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0; c.vx = 0; c.vy = 0;
            return c;
        };
        const W = (c: JellyCell): Float64Array => (c._lmLq ? (c._lmLq as WSlot).wall : new Float64Array(15));
        const base = (c: JellyCell): number => { const n = c.points.length; return Math.sqrt(2 * Math.PI / (n * Math.sin(2 * Math.PI / n))); };
        const area = (c: JellyCell): number => {
            let a = 0;
            const pts = c.points;
            for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += (p.x - c.x) * (q.y - c.y) - (q.x - c.x) * (p.y - c.y); }
            return a / 2 / (Math.PI * c.size * c.size);
        };
        const round = (c: JellyCell): boolean => (c.points as Pt[]).every((p) => p.rl === (c.points[0] as Pt).rl);
        /* no point past the wall unless its ray is at most the base radius */
        const inRect = (c: JellyCell, b: Border): boolean => (c.points as Pt[]).every((p) =>
            (p.x <= b.maxX + 1e-9 && p.x >= b.minX - 1e-9 && p.y <= b.maxY + 1e-9 && p.y >= b.minY - 1e-9) || p.rl <= base(c) * c.size + 1e-9);
        const inCircle = (c: JellyCell, cx: number, cy: number, a: number): boolean => (c.points as Pt[]).every((p) =>
            Math.hypot(p.x - cx, p.y - cy) <= a + 1e-9 || p.rl <= base(c) * c.size + 1e-9);
        const flatRight = (c: JellyCell): boolean => {
            let at0 = 0, at180 = 0, d0 = -2, d180 = 2;
            for (const p of c.points as Pt[]) { const cs = (p.x - c.x) / p.rl; if (cs > d0) { d0 = cs; at0 = p.rl; } if (cs < d180) { d180 = cs; at180 = p.rl; } }
            return at0 < at180 * 0.985;
        };
        const B: Border = { minX: -2000, minY: -1200, maxX: 2000, maxY: 1200, epoch: 1 };
        /* right wall (gap -0.05), a neighbour pressing it from the left, a bottom-left corner, the
         * map's middle, a spectator's cell at the right wall */
        const right = mk(2000 - 95, 0, 100), press = mk(2000 - 95 - 195, 0, 100), corner = mk(-2000 + 95, 1200 - 95, 100);
        const mid = mk(0, -600, 100), spec = mk(2000 - 95, -800, 100);
        spec.spectator = 2;
        LM.cells = [right, press, corner, mid, spec];
        t = 1000;
        border(B, false);
        for (let f = 0; f < 60; f++) frame();
        const want = Math.min(1, (K.wallBand + 0.05) / K.wallRange) * K.wallMax;
        const rw = W(right), cw = W(corner);
        const rtk = L._lmLqRt ? L._lmLqRt.wk : -1;
        const sideOk = rtk === 1 && Math.abs(rw[1] - want) < 1e-6 && rw[0] === 0 && rw[2] === 0 && rw[3] === 0 && rw[4] === 0;
        const cornerOk = cw[0] > 0 && cw[3] > 0 && cw[1] === 0 && cw[2] === 0;
        const noneOk = W(mid).every((v) => v === 0) && W(spec).every((v) => v === 0) && round(mid) && round(spec);
        const shapeOk = flatRight(right) && Math.abs(area(right) - 1) < 1e-9 && Math.abs(area(corner) - 1) < 1e-9 && inRect(right, B) && inRect(corner, B);
        const pressOk = !!right._lmLq && right._lmLq.contactStrength > 0 && Math.abs(area(press) - 1) < 1e-9;
        check('liquid wall: a proven border flattens the side facing it (' + (rw[1] * 100).toFixed(2) + ' %), both walls in a corner, with the area pi R^2 and no ray past the wall; the middle and a spectator\'s cell stay round',
            sideOk && cornerOk && noneOk && shapeOk && pressOk);
        /* resting at the wall for 30 s: steady, asleep, no growth or repeated kick */
        const rs = right._lmLq as WSlot | null, cs0 = corner._lmLq as WSlot | null;
        for (let f = 0; f < 600; f++) frame();
        const cw0 = cs0 ? cs0.wall[0] : -1, cw3 = cs0 ? cs0.wall[3] : -1;
        for (let f = 0; f < 1800; f++) frame();
        check('liquid wall: 30 s resting at a wall stay steady (no growth, no impulse; a corner cell asleep with its walls unchanged)',
            !!rs && rs.cell === right && Math.abs(rs.wall[1] - want) < 1e-9 && rs.impulseCount === 0 && rs.pressure === 0 && flatRight(right) &&
            !!cs0 && cs0.cell === corner && !cs0.awake && cs0.wall[0] === cw0 && cs0.wall[3] === cw3);
        /* an eat right at the wall: the bulge toward it is held at the wall, the area kept */
        const food = mk(0, 0, 80);
        let capsOk = true, areaOk = true, held = 0;
        LM.liquidEat(right, food, right.x + right.size, right.y, 80, true);
        LM.liquidEat(press, food, press.x + press.size, press.y, 80, true);
        for (let f = 0; f < 30; f++) {
            frame();
            if (!inRect(right, B) || !inRect(press, B)) capsOk = false;
            if (Math.abs(area(right) - 1) > 1e-9 || Math.abs(area(press) - 1) > 1e-9) areaOk = false;
            /* still shaped (held at the wall, not dropped to round) */
            if (!round(right)) held++;
        }
        check('liquid wall: an eat at the wall bulges no ray past it (the shape held, not dropped) while the area stays pi R^2', capsOk && areaOk && held === 30);
        /* sliding along the wall turns the material; within the spin bound */
        let spin = 0;
        for (let f = 0; f < 60; f++) {
            if (f % 3 === 0) motion([right], t);
            right.y += 5;
            frame();
            if (rs) spin = rs.spin;
        }
        /* then at rest: two updates at the same place */
        motion([right], t); frame(); motion([right], t);
        check('liquid wall: sliding along a wall turns the material (spin ' + spin.toFixed(3) + ')', spin !== 0 && Math.abs(spin) <= K.maxSpin);
        /* an unproven border (the map owner applied another box, or an older socket's): eased out, round */
        L.mapMinX = -1999;
        for (let f = 0; f < 90; f++) frame();
        const goneA = (L._lmLqRt ? L._lmLqRt.wk : -1) === 0 && W(right)[1] === 0 && W(right)[11] === 0;
        border(B, false); L._connectSeq = 2;
        for (let f = 0; f < 90; f++) frame();
        const goneB = (L._lmLqRt ? L._lmLqRt.wk : -1) === 0 && W(right)[1] === 0;
        border(B, false);
        frame();
        const back = W(right)[11] > 0;
        right.x = 0; right.y = 400;
        for (let f = 0; f < 90; f++) frame();
        const released = W(right)[1] === 0 && W(right)[6] === 0;
        check('liquid wall: an unproven or older border gives none, and a cell leaving the wall eases back to round', goneA && goneB && back && released);
        /* Expanding Land: the circle (centre and half the side of the near-square border) */
        LM.clearLiquid(LM.cells);
        const E: Border = { minX: -2000, minY: -2000, maxX: 2000, maxY: 2000, epoch: 1 };
        const rim = mk(1905 / Math.SQRT2, 1905 / Math.SQRT2, 100), edge = mk(1905, 0, 100);
        LM.cells = [rim, edge];
        border(E, true);
        for (let f = 0; f < 60; f++) frame();
        const ew = W(rim);
        const circOk = (L._lmLqRt ? L._lmLqRt.wk : -1) === 2 && Math.abs(ew[4] - want) < 1e-6 && ew[0] === 0 && ew[1] === 0 && ew[2] === 0 && ew[3] === 0 &&
            !!rim._lmLq && Math.abs((rim._lmLq as WSlot).wnx - Math.SQRT1_2) < 1e-9 && Math.abs(area(rim) - 1) < 1e-9 && inCircle(rim, 0, 0, 2000) && W(edge)[4] > 0;
        LM.liquidEat(rim, food, rim.x + rim.size * Math.SQRT1_2, rim.y + rim.size * Math.SQRT1_2, 80, true);
        let circCaps = true;
        for (let f = 0; f < 30; f++) { frame(); if (!inCircle(rim, 0, 0, 2000) || Math.abs(area(rim) - 1) > 1e-9) circCaps = false; }
        /* an Expanding Land socket before its beacon, or a border far from square: no wall at all */
        L.isLegendWorld = false;
        frame();
        const noRect = (L._lmLqRt ? L._lmLqRt.wk : -1) === 0;
        border({ minX: -2000, minY: -1000, maxX: 2000, maxY: 1000, epoch: 1 }, true);
        frame();
        const noOval = (L._lmLqRt ? L._lmLqRt.wk : -1) === 0;
        check('liquid wall: Expanding Land presses along the circle only (no rectangle), its eats held inside it, none without the beacon or for a non-square border',
            circOk && circCaps && noRect && noOval);
        /* #126 A28 §2: the wall's own motion. A cell held at the same gap to Expanding Land's circle
         * (the server keeps it inside) is pressed more while the border shrinks (accepted changes
         * every 50 ms), not more while it grows, as at rest again once the border stops, and a
         * border of another connection (a new epoch) gives no speed from the jump. */
        LM.clearLiquid(LM.cells);
        const mov = mk(1900, 0, 100);
        LM.cells = [mov];
        border(E, true);
        const setA = (a: number, ep: number): void => {
            const b: Border = { minX: -a, minY: -a, maxX: a, maxY: a, epoch: ep };
            L._connectSeq = ep; L._lmServerBorder = b;
            L.mapMinX = b.minX; L.mapMinY = b.minY; L.mapMaxX = b.maxX; L.mapMaxY = b.maxY;
            mov.x = a - 100;
        };
        const target = (): number => W(mov)[14];
        for (let f = 0; f < 30; f++) frame();
        const still = target();
        let A = 2000;
        const moveFor = (frames: number, da: number): number => {
            for (let f = 0; f < frames; f++) { if (f % 3 === 0) { A += da; setA(A, 1); } frame(); }
            return target();
        };
        const shrink = moveFor(60, -2.5);
        const grow = moveFor(60, 2.5);
        for (let f = 0; f < 60; f++) frame();
        const stopped = target();
        moveFor(30, -2.5);
        A -= 40; setA(A, 2); frame();
        const jump = target();
        check('liquid wall: a closing border presses a cell at the same gap more (' + (still * 100).toFixed(2) + ' -> ' + (shrink * 100).toFixed(2) +
            ' %), a receding one or a stopped one not, a new connection\'s border gives no speed',
            still > 0 && shrink > still * 1.05 && shrink <= still * 1.5 + 1e-12 && Math.abs(grow - still) < 1e-12 && Math.abs(stopped - still) < 1e-12 && Math.abs(jump - still) < 1e-12);
        L._lmServerBorder = null; delete L.mapMinX; delete L.mapMinY; delete L.mapMaxX; delete L.mapMaxY; L.isLegendWorld = false; delete L.serverType;
    }

    /* #126 A26 §4-§6: virus and pop events. A virus shot (a virus' accepted radius dropped by about
     * a new virus' mass at its edge) bulges the parent toward it with a recoil and starts the new
     * virus in the parent's phase; a new virus without such a parent nothing. A confirmed pop of a
     * parent that ate a virus bulges it toward its pieces and its pieces take its phase and a push
     * along their launch (the group's energy shared, not per piece); without the virus eat it is an
     * ordinary split. A split right after the pop surges (a popsplit), once; an ordinary split's
     * pieces nothing; a queued piece never drawn expires. A fed virus' growth adds no second
     * pressure to its eat's. */
    function popChecks(): void {
        type PSlot = LiquidSlotView & { phase: number; popAt: number; virAt: number };
        type PCell = JellyCell & { isPlayerCell?: boolean; isEjected?: boolean; _lmGen?: number };
        const K = LM._lmLqK as JellyLm['_lmLqK'] & { popAmp: number; popKick: number; popSplitAmp: number; shotAmp: number; pieceWait: number };
        const rtv = (): { pn: number; pieces: { kick: number; cell: unknown }[] } => (LM._lmLqRt as unknown as { pn: number; pieces: { kick: number; cell: unknown }[] });
        setCamera(J);
        let id = 7e6;
        const mk = (x: number, y: number, size: number, virus: boolean): PCell => {
            const c = new J.Cell() as PCell;
            c.id = id++; c.x = c.targetX = x; c.y = c.targetY = y; c.size = c.targetSize = size; c.isVirus = virus; c.isFood = false;
            c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0; c.vx = 0; c.vy = 0;
            return c;
        };
        const slot = (c: JellyCell): PSlot | null => (c._lmLq ? c._lmLq as PSlot : null);
        const vp = mk(-1500, 0, 140, true), still = mk(-1500, 800, 100, true), pl = mk(800, 0, 150, false), fedV = mk(0, -900, 100, true);
        pl.isPlayerCell = true;
        LM.cells = [vp, still, pl, fedV];
        t = 1000;
        for (let f = 0; f < 120; f++) frame();
        /* the virus shot */
        const vs = slot(vp);
        vp.targetSize = vp.size = 100;
        const child = mk(-1500 + 150, 0, 100, true), stray = mk(-1500 + 110, 800, 100, true);
        LM.liquidFeedSeen(child); LM.liquidFeedSeen(stray); LM.liquidFeeds([]);
        const shotImp = vs && vs.impulseCount === 1 ? vs.impulses[0] : null;
        const shotPh = vs ? vs.phase : NaN, recoil = vs ? vs.ux : 0;
        const ss = slot(still);
        const queued = rtv().pn;
        LM.cells.push(child, stray);
        frame();
        const cs = slot(child);
        check('liquid virus: a shot bulges the parent toward the new virus with a recoil; the new virus starts in its phase with a push along its launch; a new virus by an unchanged one nothing',
            !!shotImp && shotImp.x > 0.99 && shotImp.strength === K.shotAmp && recoil < 0 && queued === 1 && !!cs && cs.phase === shotPh && cs.ux > 0 &&
            !!ss && ss.impulseCount === 0 && rtv().pn === 0);
        /* a fed virus: its eat's pressure only, its accepted growth adds none */
        for (let f = 0; f < 120; f++) frame();
        const fs = slot(fedV), ej = mk(0, -1000, 30, false);
        ej.isEjected = true;
        LM.liquidEat(fedV, ej, 0, -1000, 30, false);
        const p1 = fs ? fs.pressure : -1;
        fedV.targetSize = (fedV.targetSize || 0) + 6;
        frame();
        check('liquid virus: a fed virus takes its eat\'s pressure once, its growth adds no second', !!fs && p1 > 0 && fs.pressure <= p1);
        /* a pop without the parent's virus eat: an ordinary split's bulge */
        const ps = slot(pl);
        LM.liquidPop(pl, -1, 0);
        const plain = ps && ps.impulseCount === 1 ? ps.impulses[0].strength : -1;
        for (let f = 0; f < 120; f++) frame();
        /* the confirmed pop: the parent ate a virus */
        const virus = mk(800 + 150, 0, 100, true);
        LM.liquidEat(pl, virus, 950, 0, 100, false);
        const uBefore = ps ? ps.ux : 0;
        LM.liquidPop(pl, -1, 0);
        const popImp = ps ? ps.impulses.slice(0, ps.impulseCount).find((p) => p.x < -0.99) : null;
        const popPh = ps ? ps.phase : NaN;
        const a = mk(800 - 300, 0, 100, false), b = mk(800, 300, 60, false), never = mk(800, -300, 60, false);
        LM.liquidPiece(a, pl, -300, 0, 0.75, true);
        LM.liquidPiece(b, pl, 0, 300, 0.25, true);
        LM.liquidPiece(never, pl, 0, -300, 0.1, true);
        const r0 = rtv(), budget = r0.pieces[0].kick * r0.pieces[0].kick + r0.pieces[1].kick * r0.pieces[1].kick;
        LM.cells.push(a, b);
        frame();
        const sa = slot(a), sb = slot(b);
        check('liquid pop: a pop without the parent\'s virus eat is an ordinary split; a confirmed one bulges the parent toward its pieces, which take its phase and a push along their launch, the energy shared',
            plain === K.splitAmp && !!popImp && popImp.strength === K.popAmp && !!ps && ps.ux < uBefore && !!sa && !!sb && sa.phase === popPh && sb.phase === popPh &&
            sa.ux < 0 && sb.uy > 0 && Math.abs(budget - K.popKick * K.popKick) < 1e-9 && rtv().pn === 1);
        /* the popsplit: a split right after the pop surges, once; then a split is ordinary again */
        LM.liquidSplit(pl, 0, 1);
        const surge = ps ? ps.impulses.slice(0, ps.impulseCount).find((p) => p.y > 0.99) : null;
        const surgeU = ps ? ps.uy : 0;
        LM.liquidPiece(a, pl, -1, 0, 1, false);
        const followed = rtv().pn;
        for (let f = 0; f < 120; f++) frame();
        LM.liquidSplit(pl, 0, -1);
        const again = ps ? ps.impulses.slice(0, ps.impulseCount).find((p) => p.y < -0.99) : null;
        LM.liquidPiece(a, pl, -1, 0, 1, false);
        check('liquid pop: a split right after the pop surges (a popsplit) and its pieces follow; once, then splits and their pieces are ordinary; a queued piece never drawn expires',
            !!surge && surge.strength === K.popSplitAmp && surgeU > 0 && followed >= 1 && !!again && again.strength === K.splitAmp && rtv().pn === 0);
        /* #146 LM-B32: a piece queued before a Rotate Map flip is of the old coordinate frame; it is
         * dropped, the new cell starts without its launch push */
        const LV = LM as unknown as { vnr?: number | undefined };
        const vnr0 = LV.vnr;
        const q = mk(800 + 300, 0, 60, false);
        LM.liquidPiece(q, null, 1, 0, 1, true);
        const qQueued = rtv().pn;
        LV.vnr = (typeof vnr0 === 'number' ? vnr0 : 0) + 1;
        LM.cells.push(q);
        frame();
        const sq = slot(q);
        LV.vnr = vnr0;
        LM.cells.splice(LM.cells.indexOf(q), 1);
        check('#146 LM-B32 liquid piece: a piece queued before a Rotate Map flip is dropped; its new cell starts without the old frame\'s push',
            qQueued === 1 && !!sq && sq.ux === 0 && sq.uy === 0 && sq.impulseCount === 0 && rtv().pn === 0);
    }

    /* #126 A26 §6-§7: eats from many directions saturate the pressure (a union, not a sum; past four
     * stronger directions an eat adds only pressure); two cells sliding past each other turn their
     * material the same way, still ones not; a confirmed merge (own eats own, both holding slots)
     * mixes the victim's phase by mass, an eat of a cell without a slot keeps the receiver's. */
    function touchChecks(): void {
        type TSlot = LiquidSlotView & { phase: number; csh: number };
        type TCell = JellyCell & { isPlayerCell?: boolean };
        setCamera(J);
        let id = 9e6;
        const mk = (x: number, y: number, size: number): TCell => {
            const c = new J.Cell() as TCell;
            c.id = id++; c.x = c.targetX = x; c.y = c.targetY = y; c.size = c.targetSize = size; c.isVirus = false; c.isFood = false;
            c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0; c.vx = 0; c.vy = 0;
            return c;
        };
        const slot = (c: JellyCell): TSlot | null => (c._lmLq ? c._lmLq as TSlot : null);
        const eater = mk(-1800, 0, 200), victimA = mk(-200, -800, 100), victimB = mk(1100, -800, 100), slide1 = mk(-200, 800, 100), slide2 = mk(-5, 800, 100);
        const still1 = mk(1500, 800, 100), still2 = mk(1695, 800, 100);
        victimA.isPlayerCell = victimB.isPlayerCell = true;
        LM.cells = [eater, victimA, victimB, slide1, slide2, still1, still2];
        t = 1000;
        for (let f = 0; f < 60; f++) frame();
        /* the pressure of five body eats from five directions */
        const es = slot(eater), body = mk(0, 0, 200);
        const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
        for (const [dx, dy] of dirs) LM.liquidEat(eater, body, eater.x + dx * 200, eater.y + dy * 200, 200, false);
        const four = es ? es.pressure : -1;
        LM.liquidEat(eater, body, eater.x + 140, eater.y + 140, 20, false);
        const five = es ? es.pressure : -1;
        const a = 0.45, union = 1 - Math.pow(1 - a, 4);
        check('liquid touch: eats from many directions saturate the pressure (' + four.toFixed(4) + ', a sum would clamp at 1); one past four stronger directions adds only pressure',
            !!es && Math.abs(four - union) < 1e-12 && es.impulseCount === 4 && five > four && five < 1);
        /* sliding past each other: both turn the same way; still neighbours do not */
        let spin1 = 0, spin2 = 0;
        const t0 = t, sy1 = slide1.y, sy2 = slide2.y;
        for (let f = 0; f < 30; f++) {
            /* (the accepted positions only, 0.2 a ms apart: the two drawn stay in touch for the check) */
            if (f % 3 === 0) motion([slide1, slide2], t, (c) => [c.x, c === slide1 ? sy1 + 0.2 * (t - t0) : sy2 - 0.2 * (t - t0)]);
            frame();
        }
        const s1 = slot(slide1), s2 = slot(slide2), q1 = slot(still1), q2 = slot(still2);
        if (s1) spin1 = s1.spin;
        if (s2) spin2 = s2.spin;
        check('liquid touch: two cells sliding past each other turn their material the same way (' + spin1.toFixed(3) + ', ' + spin2.toFixed(3) + '); still neighbours do not',
            spin1 !== 0 && spin1 * spin2 > 0 && !!q1 && !!q2 && q1.cs > 0 && q1.spin === 0 && q2.spin === 0);
        /* a confirmed merge: the receiver's phase becomes the mass-weighted circular mean */
        for (let f = 0; f < 120; f++) frame();
        const ms = slot(victimA), ns = slot(victimB), recv = slot(eater);
        let mixed = false, kept = false;
        if (ms && ns && recv) {
            eater.isPlayerCell = true;
            recv.phase = 0.2; ms.phase = 1.4;
            LM.liquidEat(eater, victimA, victimA.x, victimA.y, 100, true);
            const want = Math.atan2(4 * Math.sin(0.2) + Math.sin(1.4), 4 * Math.cos(0.2) + Math.cos(1.4));
            mixed = Math.abs(recv.phase - want) < 1e-12;
            const ph = recv.phase;
            victimB._lmLq = null;
            LM.liquidEat(eater, victimB, victimB.x, victimB.y, 100, true);
            kept = recv.phase === ph;
            eater.isPlayerCell = false;
        }
        check('liquid touch: a confirmed merge mixes the victim\'s phase into the receiver by mass; an eaten cell without a slot leaves it', mixed && kept);
    }

    /* #126 A27 §3.1 / §4.1, A28 §5: one cell squeezed from both sides deforms along that axis about
     * twice as much as by one neighbour (the contact tensor), contacts all round cancel (no round
     * shrink); an Expanding Land potion takes no slot and its eat is a restrained absorption; a
     * mother virus (the renderer's class) rings slower than a normal one from the same push. */
    function modeChecks(): void {
        type MSlot = LiquidSlotView & { h2c: number; h2s: number; qx: number };
        type MCell = JellyCell & { isPotion?: boolean; virusColor?: string | null };
        setCamera(J);
        let id = 11e6;
        const mk = (x: number, y: number, size: number): MCell => {
            const c = new J.Cell() as MCell;
            c.id = id++; c.x = c.targetX = x; c.y = c.targetY = y; c.size = c.targetSize = size; c.isVirus = false; c.isFood = false;
            c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0; c.vx = 0; c.vy = 0;
            return c;
        };
        const slot = (c: JellyCell): MSlot | null => (c._lmLq ? c._lmLq as MSlot : null);
        /* one neighbour (left), two (left and right), four (all round); a depth of 5 on radius 100 */
        const one = mk(-2000, -800, 100), oneL = mk(-2000 - 295, -800, 200);
        const two = mk(0, -800, 100), twoL = mk(-295, -800, 200), twoR = mk(295, -800, 200);
        const all = mk(2000, -800, 100), allL = mk(2000 - 295, -800, 200), allR = mk(2000 + 295, -800, 200), allT = mk(2000, -800 - 295, 200), allB = mk(2000, -800 + 295, 200);
        const potion = mk(0, 900, 100);
        potion.isPotion = true;
        const vn = mk(-1200, 900, 100), vm = mk(1200, 900, 100);
        vn.isVirus = vm.isVirus = true;
        const ds = J.defaultSettings, keepV = ds['virusColor'], keepM = ds['mVirusColor'];
        ds['virusColor'] = '#33ff33'; ds['mVirusColor'] = '#ff3333';
        vn.virusColor = '#33ff33'; vm.virusColor = '#ff3333';
        LM.cells = [one, oneL, two, twoL, twoR, all, allL, allR, allT, allB, potion, vn, vm];
        t = 1000;
        for (let f = 0; f < 60; f++) frame();
        const h1 = slot(one), h2 = slot(two), h4 = slot(all);
        const sq1 = h1 ? -h1.h2c : 0, sq2 = h2 ? -h2.h2c : 0, sq4 = h4 ? Math.abs(h4.h2c) + Math.abs(h4.h2s) : 1;
        check('liquid modes: squeezed from both sides a cell deforms along that axis about twice as much as by one neighbour (' + sq1.toFixed(4) + ' -> ' + sq2.toFixed(4) + '); contacts all round cancel',
            sq1 > 0 && sq2 > 1.8 * sq1 && sq4 < 1e-9);
        /* the potion: no slot, drawn round; its eat a restrained absorption */
        const eater = mk(0, 0, 200);
        LM.cells.push(eater);
        frame();
        const es = slot(eater);
        LM.liquidEat(eater, potion, 200, 0, 100, false);
        const pAmp = es && es.impulseCount === 1 ? es.impulses[0].strength : -1;
        check('liquid modes: an Expanding Land potion holds no slot (drawn round) and its eat is a restrained absorption (' + pAmp + ')',
            !potion._lmLq && out.indexOf(potion) >= 0 && (potion.points as Array<JellyPoint & { rl: number }>).every((p) => p.rl === (potion.points[0] as JellyPoint & { rl: number }).rl) &&
            pAmp > 0.1 && pAmp <= 0.2);
        /* a mother virus rings slower: the same push, its displacement turns back later */
        const sn = slot(vn), sm = slot(vm);
        let turnN = -1, turnM = -1;
        if (sn && sm) {
            sn.ux = sm.ux = 1; sn.awake = sm.awake = true;
            let pn = 0, pm = 0;
            for (let k = 1; k <= 60; k++) {
                LM.liquidStep(sn, 1 / 60); LM.liquidStep(sm, 1 / 60);
                if (turnN < 0 && sn.qx < pn) turnN = k;
                if (turnM < 0 && sm.qx < pm) turnM = k;
                pn = sn.qx; pm = sm.qx;
            }
        }
        ds['virusColor'] = keepV; ds['mVirusColor'] = keepM;
        check('liquid modes: a mother virus (the renderer\'s class) rings slower than a normal one (turns back at step ' + turnM + ' vs ' + turnN + ')',
            turnN > 0 && turnM > turnN);
    }

    /* #126 A24 slot rules: only a current observation of its source holds a slot (a source that
     * does not contribute or an older socket generation: drawn round, no slot); with every slot
     * taken, a new cell clearly larger than the smallest one holding a slot takes it (bounded,
     * with a margin: one only a little larger does not) */
    function slotChecks(): void {
        const near = makeScene(J, 60, 0, 99);
        t = 1000;
        for (let f = 0; f < 3; f++) frame();
        const held = near.filter((c) => !c.isFood && !!c._lmLq);
        const a = held[0], b = held[1];
        let feedOut = false, genOut = false, back = false;
        if (a && b) {
            a.spectator = 3; win['_tNoFeed'] = 3;
            b._lmGen = 77; win['_tOldGen'] = 77;
            frame();
            feedOut = !a._lmLq && out.indexOf(a) >= 0;
            genOut = !b._lmLq && out.indexOf(b) >= 0;
            win['_tNoFeed'] = undefined; win['_tOldGen'] = undefined;
            frame();
            back = !!a._lmLq && !!b._lmLq;
            delete a.spectator; delete b._lmGen;
        }
        check('liquid: a cell of a source that does not contribute or of an older socket holds no slot (drawn round), and one again when current',
            feedOut && genOut && back);
        LM.clearLiquid(LM.cells);
        const cells = makeScene(J, 900, 0, 4321);
        t = 1000;
        for (let f = 0; f < 3; f++) frame();
        const rt = LM._lmLqRt;
        const full = !!rt && rt.slots.length === 256 && rt.free.length === 0;
        let min = Infinity;
        for (const x of rt ? rt.live : []) if (x.cell && x.cell.size < min) min = x.cell.size;
        const add = (size: number, x: number): JellyCell => {
            const c = new J.Cell();
            c.id = 1e6 + cells.length; c.x = x; c.y = 0; c.size = size; c.isVirus = false; c.isFood = false;
            c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0; c.vx = 0; c.vy = 0;
            cells.push(c);
            return c;
        };
        const big = add(min * 1.6, 0), little = add(min * 1.1, 50);
        frame();
        const swapped = !!big._lmLq && !little._lmLq && out.indexOf(little) >= 0;
        for (let f = 0; f < 5; f++) frame();
        check('liquid: with every slot taken, a new cell clearly larger than the smallest holding one takes its slot; one only a little larger does not',
            full && swapped && !!big._lmLq && !!rt && rt.slots.length === 256);
    }

    /* #126 A25: a replay runs on the recording's clock (lmReplayClockMs), never the frame time: the
     * accepted target positions on that clock move the material; a recording clock that stands
     * still steps nothing while the frames go on; a jump of it (a seek) starts every slot at rest;
     * no recorded time, or a seek handling the packets again (_lmReplayQuiet), is neutral (round,
     * no slot) */
    function replayChecks(): void {
        const rp: { ms: number | null } = { ms: 5000 };
        win['_tReplay'] = rp;
        const cells = makeScene(J, 400, 100, 777);
        t = 1000;
        for (let f = 0; f < 90; f++) {
            if (f % 3 === 0) {
                rp.ms = (rp.ms as number) + 50;
                for (let i = 0; i < cells.length; i++) {
                    const c = cells[i];
                    if (c.isFood) continue;
                    if (f % 12 === 0 && (i & 1)) { c.vx = -c.vx; c.vy = -c.vy; }
                    c.targetX = c.x; c.targetY = c.y;
                    /* the handling-time velocity a replay must not use */
                    c._lmVX = 1; c._lmVY = -1; c._lmVelocityAt = t;
                }
            }
            stepWorld(J, cells);
            frame();
        }
        let deformed = 0;
        for (const c of out) {
            let lo = Infinity, hi = 0;
            for (const p of c.points) { const rl = (p as JellyPoint & { rl: number }).rl; if (rl < lo) lo = rl; if (rl > hi) hi = rl; }
            if (hi / lo > 1.002) deformed++;
        }
        check('liquid: a replay deforms from its accepted positions on the recording clock (' + deformed + ' bodies)', deformed > 10);
        const before = snapshot();
        for (let f = 0; f < 10; f++) frame();
        const after = snapshot();
        check('liquid: a replay whose recording clock stands still steps nothing while the frames go on',
            before.length === after.length && before.every((v, i) => v === after[i]));
        const rt = LM._lmLqRt;
        const awakeBefore = rt ? rt.live.filter((x) => x.awake).length : 0;
        rp.ms = (rp.ms as number) + 5000;
        frame();
        const live = rt ? rt.live : [];
        check('liquid: a replay seek (the recording clock jumps) starts every slot at rest',
            awakeBefore > 10 && live.length > 0 && live.every((x) => !x.awake && x.impulseCount === 0 && x.ux === 0 && x.uy === 0 && x.spin === 0));
        const round = (): boolean => out.length > 100 && out.every((c) => {
            const pts = c.points as Array<JellyPoint & { rl: number }>;
            return pts.every((p) => p.rl === pts[0].rl);
        });
        rp.ms = null;
        frame();
        const unknown = !!LM._lmLqRt && LM._lmLqRt.live.length === 0 && round();
        rp.ms = 20000;
        win['_lmReplayQuiet'] = 1;
        frame();
        win['_lmReplayQuiet'] = 0;
        const quiet = !!LM._lmLqRt && LM._lmLqRt.live.length === 0 && round();
        check('liquid: a replay without a recorded time or during a seek is neutral (round, no slot)', unknown && quiet);
        win['_tReplay'] = undefined;
    }

    /* #126 A28 §7: a world reset of the main connection beside living units (a ClearAll, Expanding
     * Land's resync, the main player's death: clearLiquid(cells, 0)) releases only its slots, its
     * queued pieces and the wall's speed history; the units' slots go on unchanged with the clock,
     * and the main cells re-added under the same ids start at rest (no eat or piece of before). */
    function resyncChecks(): void {
        type RSlot = LiquidSlotView & { phase: number; ux: number; uy: number; pressure: number };
        type RCell = JellyCell & { _lmGen?: number };
        const L = LM as JellyLm & { _lmLqRt?: { live: LiquidSlotView[]; pn: number; wpk: number; pieces: Array<{ cell: object | null; src: number }> } | null };
        const cells = makeScene(J, 400, 100, 779) as RCell[];
        let k = 0;
        for (const c of cells) if (!c.isFood && (k++ & 1)) c.spectator = 2;
        t = 1000;
        for (let f = 0; f < 60; f++) {
            if (f % 3 === 0) motion(cells, t);
            stepWorld(J, cells);
            frame();
        }
        const rt = L._lmLqRt;
        const live = rt ? rt.live.slice() : [];
        const mainCell = live.map((x) => x.cell).find((c) => !!c && !c.spectator && !c.isVirus) as RCell | undefined;
        const food = cells.find((c) => c.isFood);
        const oldMain = mainCell ? mainCell._lmLq as RSlot : null;
        /* a main update's eat shows only when the update commits: none while held or after a fault */
        const eat = (): void => { if (mainCell && food) LM.liquidEatStage(mainCell, food, mainCell.x + mainCell.size, mainCell.y, 12, false); };
        const i0 = oldMain ? oldMain.impulseCount : -1;
        eat();
        const held = oldMain ? oldMain.impulseCount : -1;
        LM.liquidEatsDrop(); LM.liquidEatsCommit();
        const faulted = oldMain ? oldMain.impulseCount : -1;
        eat(); LM.liquidEatsCommit();
        const hadImpulse = oldMain ? oldMain.impulseCount : 0;
        check('liquid eats: a main update\'s eat is held until it commits; a failed update (dropped) shows none',
            i0 === 0 && held === 0 && faulted === 0 && hadImpulse === 1);
        /* #134 LM-B05: a held eat keeps what it knew of its victim when eaten: the pellet object made
         * into another cell (here a virus) before the commit still shows a pellet's eat (no virus pop
         * evidence); an eater slot given to another life since shows nothing */
        let b05 = 'missing';
        if (oldMain && food) {
            const sl = oldMain as RSlot & { virAt: number; stamp: number };
            /* the bulges' total strength (a new impulse near an older one is merged into it) */
            const str = (): number => sl.impulses.slice(0, sl.impulseCount).reduce((a, p) => a + p.strength, 0);
            const v0 = sl.virAt, n0 = str(), wasFood = food.isFood, wasVirus = food.isVirus;
            eat(); food.isFood = false; food.isVirus = true;
            LM.liquidEatsCommit();
            food.isFood = wasFood; food.isVirus = wasVirus;
            const asPellet = Object.is(sl.virAt, v0), n1 = str();
            eat(); sl.stamp++; LM.liquidEatsCommit(); sl.stamp--;
            b05 = [asPellet, n1 > n0, str() === n1].map((v) => v ? 1 : 0).join('');
        }
        check('#134 LM-B05 liquid eats: a held eat uses the victim\'s kind and slot life taken when staged, not the (pooled, renewed) object at the commit (' + b05 + ')', b05 === '111');
        /* #134 LM-B04: 63, 64 and 65 pellet eats hold 63, 64, 64; a virus eat after 64 pellet eats
         * takes the latest pellet's place and comes last (the others keep their order) and its pop
         * evidence is shown at the commit; with only non-pellet eats held the next one is dropped */
        let b04 = 'missing';
        if (oldMain && food && rt) {
            const R = rt as unknown as { en: number; clock: number; eats: { kind: number; sx: number }[] };
            const sl = oldMain as RSlot & { virAt: number };
            const vir = new J.Cell() as RCell;
            vir.removed = false; vir.isFood = false; vir.isVirus = true;
            const stage = (v: RCell, sx: number): void => { if (mainCell) LM.liquidEatStage(mainCell, v, sx, mainCell.y, 12, false); };
            const counts: number[] = [];
            for (let i = 0; i < 65; i++) { stage(food, i); if (i === 62 || i === 63 || i === 64) counts.push(R.en); }
            stage(vir, 1000);
            const order = R.eats.slice(0, R.en).map((x) => x.sx);
            const kept = R.en === 64 && order[63] === 1000 && order.slice(0, 63).every((sx, i) => sx === i);
            LM.liquidEatsCommit();
            const popped = R.clock === R.clock && sl.virAt === R.clock;
            for (let i = 0; i < 65; i++) stage(vir, i);
            stage(food, 2000);
            const full = R.en === 64 && R.eats.slice(0, 64).every((x, i) => x.kind === 4 && x.sx === i);
            LM.liquidEatsDrop();
            b04 = [counts.join('/') === '63/64/64', kept, popped, full].map((v) => v ? 1 : 0).join('');
        }
        check('#134 LM-B04 liquid eats: a full queue gives a pellet\'s place to a virus eat in order, never drops it for pellets (' + b04 + ')', b04 === '1111');
        /* pieces waiting for cells not drawn yet: one of each source */
        const pm = new J.Cell() as RCell, ps = new J.Cell() as RCell;
        pm.removed = ps.removed = false; ps.spectator = 2;
        LM.liquidPiece(pm, null, 1, 0, 0.5, true);
        LM.liquidPiece(ps, null, 1, 0, 0.5, true);
        const pnBefore = rt ? rt.pn : 0;
        const spec = live.filter((x) => !!x.cell && x.cell.spectator === 2);
        const specState = spec.map((x) => { const r = x as RSlot; return [r.cell, r.phase, r.ux, r.uy, r.pressure].join('|'); });
        LM.clearLiquid([], 0);
        const after = L._lmLqRt;
        const kept = after === rt && !!after && after.live.length === spec.length && after.live.every((x, i) => x === spec[i]) &&
            spec.every((x, i) => { const r = x as RSlot; return !!r.cell && r.cell._lmLq === r && [r.cell, r.phase, r.ux, r.uy, r.pressure].join('|') === specState[i]; });
        const dropped = !!after && pnBefore === 2 && after.pn === 1 && after.pieces[0].cell === ps && after.wpk === 0 &&
            cells.every((c) => c.isFood || !!c.spectator || !c._lmLq);
        frame();
        const fresh = !!mainCell && !!mainCell._lmLq && (mainCell._lmLq as RSlot).impulseCount === 0 && hadImpulse === 1;
        check('liquid resync: a main world reset beside units releases only its slots, pieces and wall history; the units\' material goes on; its cells start again at rest',
            spec.length > 10 && kept && dropped && fresh);
    }

    /* #126 A10, A25 §2-4: live play takes a cell's motion only from the accepted positions of world
     * updates that committed: staged per record (the last of a cell wins), published at the commit
     * with the update's source, generation and basis, none from a faulted, nested or refused update,
     * none across a world reset of that source, none of another source or of a changed basis; the
     * history then follows the committed positions on their receive times. */
    function motionChecks(): void {
        type MCell = JellyCell & { _lmGen?: number };
        type MLm = JellyLm & { vnr?: number; _lmLqRt?: { mtk: number; mn: number; live: LiquidSlotView[] } | null };
        const L = LM as MLm;
        const mk = (x: number, src: number): MCell => {
            const c = new J.Cell() as MCell;
            c.id = 7e6 + x; c.x = c.targetX = x; c.y = c.targetY = 0; c.size = c.targetSize = 150; c.isVirus = false; c.isFood = false;
            c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0; c.vx = 0; c.vy = 0; c._lmGen = 0;
            if (src) c.spectator = src;
            return c;
        };
        setCamera(J);
        L.vnr = 0;
        const m = mk(-600, 0), u = mk(600, 2);
        LM.cells = [m, u];
        t = 1000;
        for (let f = 0; f < 3; f++) frame();
        const sm = m._lmLq, su = u._lmLq;
        if (!sm || !su) { check('liquid motion: the two cells hold slots', false); return; }
        /* Liquid off: nothing opens */
        const rt0 = L._lmLqRt || null;
        L._lmLqRt = null;
        const offTok = LM.liquidMotionOpen(0, 0, t, null);
        L._lmLqRt = rt0;
        /* staged, then published only at the commit; the last record of a cell wins */
        let tok = LM.liquidMotionOpen(0, 0, t, null);
        LM.liquidMotionStage(tok, sm, m, m.x + 3, 0);
        LM.liquidMotionStage(tok, sm, m, m.x + 5, 0);
        const unseen = sm.ok === 0 && sm.mk === tok;
        const nested = LM.liquidMotionOpen(2, 0, t, null);
        /* a unit's cell is no record of the main connection's update */
        LM.liquidMotionStage(tok, su, u, u.x + 5, 0);
        const foreign = su.mk === 0;
        const n1 = LM.liquidMotionCommit(0, 0, null);
        const published = n1 === 1 && sm.ok === tok && sm.ox === m.x + 5 && sm.osrc === 0 && sm.ogen === 0 && sm.oat === t && su.ok === 0 && sm.mk === 0 && !!L._lmLqRt && L._lmLqRt.mtk === 0;
        check('liquid motion: an update\'s accepted position is staged (the last record of a cell wins) and published only at its commit, of its own source only; one update at a time, none while Liquid is off',
            offTok === 0 && unseen && nested === 0 && foreign && published);
        /* a faulted update (dropped) publishes nothing, nor does its commit after the drop; a stale
         * token closes no newer update */
        const okBefore = sm.ok, oxBefore = sm.ox;
        tok = LM.liquidMotionOpen(0, 0, t + 5, null);
        LM.liquidMotionStage(tok, sm, m, m.x + 50, 0);
        LM.liquidMotionDrop(tok);
        const n2 = LM.liquidMotionCommit(0, 0, null);
        const tok2 = LM.liquidMotionOpen(0, 0, t + 6, null);
        LM.liquidMotionDrop(tok);
        const stillOpen = !!L._lmLqRt && L._lmLqRt.mtk === tok2;
        LM.liquidMotionDrop(tok2);
        check('liquid motion: a faulted update publishes nothing; an older token closes no newer update',
            n2 === 0 && sm.ok === okBefore && sm.ox === oxBefore && sm.mk === 0 && stillOpen && tok2 > tok);
        /* another socket generation or a changed basis at the commit (the main connection's Rotate
         * Map; a unit's transform after its calibration, mb-twins.js lmMbXfSig) publishes nothing */
        tok = LM.liquidMotionOpen(0, 0, t + 7, null);
        LM.liquidMotionStage(tok, sm, m, m.x + 60, 0);
        const nGen = LM.liquidMotionCommit(0, 1, null);
        tok = LM.liquidMotionOpen(0, 0, t + 8, null);
        LM.liquidMotionStage(tok, sm, m, m.x + 60, 0);
        L.vnr = 1;
        const nVnr = LM.liquidMotionCommit(0, 0, null);
        L.vnr = 0;
        const sp = { _lmXfRev: 4, k: 1, getX(x: number): number { return x * this.k; }, getY(y: number): number { return y; } };
        tok = LM.liquidMotionOpen(2, 0, t + 9, sp);
        LM.liquidMotionStage(tok, su, u, u.x + 60, 0);
        sp.k = 2;
        const nXf = LM.liquidMotionCommit(2, 0, sp);
        sp.k = 1;
        tok = LM.liquidMotionOpen(2, 0, t + 10, sp);
        LM.liquidMotionStage(tok, su, u, u.x + 7, 0);
        LM.liquidMotionStage(tok, sm, m, m.x + 7, 0);
        const nU = LM.liquidMotionCommit(2, 0, sp);
        check('liquid motion: another socket generation or a basis changed while the update was applied publishes nothing; a unit\'s update publishes its own cells only',
            nGen === 0 && nVnr === 0 && nXf === 0 && sm.ok === okBefore && nU === 1 && su.osrc === 2 && su.ox === u.x + 7 && sm.ox === oxBefore);
        /* #134 LM-B07: refused transaction (basis changed) drops staged eats even if liquidEatsCommit runs after;
         * accepted transaction with 0 motion slots still commits staged eats */
        {
            const eV = new J.Cell(); eV.id = 99001; eV.x = m.x + 5; eV.y = 0; eV.size = 20; eV.isVirus = false; eV.isFood = false; eV.removed = false;
            const impBefore = sm.impulseCount;
            const tkBad = LM.liquidMotionOpen(0, 0, t + 10.2, null);
            LM.liquidMotionStage(tkBad, sm, m, m.x + 1, 0);
            LM.liquidEatStage(m, eV, eV.x, eV.y, eV.size, false);
            L.vnr = 1;
            const nBad = LM.liquidMotionCommit(0, 0, null);
            L.vnr = 0;
            LM.liquidEatsCommit();
            const refusedDropped = nBad === 0 && sm.impulseCount === impBefore;
            const tkZero = LM.liquidMotionOpen(0, 0, t + 10.4, null);
            LM.liquidEatStage(m, eV, eV.x, eV.y, eV.size, false);
            const nZero = LM.liquidMotionCommit(0, 0, null);
            LM.liquidEatsCommit();
            const zeroAccepted = tkZero > 0 && nZero === 0 && sm.impulseCount > impBefore;
            sm.impulseCount = impBefore;
            check('liquid eats (#134 LM-B07): refused transaction drops staged eats while valid zero-motion transaction applies them',
                refusedDropped && zeroAccepted);
        }
        /* a world reset of the main connection drops its open update; a unit's open one goes on */
        tok = LM.liquidMotionOpen(0, 0, t + 11, null);
        LM.liquidMotionStage(tok, sm, m, m.x + 9, 0);
        LM.clearLiquid([], 0);
        const mainGone = !!L._lmLqRt && L._lmLqRt.mtk === 0 && sm.mk === 0 && LM.liquidMotionCommit(0, 0, null) === 0;
        tok = LM.liquidMotionOpen(2, 0, t + 12, sp);
        LM.liquidMotionStage(tok, su, u, u.x + 9, 0);
        LM.clearLiquid([], 0);
        const unitKept = LM.liquidMotionCommit(2, 0, sp) === 1 && su.ox === u.x + 9;
        frame();
        /* the main cell's new slot life carries no position of the old one */
        const fresh = !!m._lmLq && m._lmLq.ok === 0 && m._lmLq.velAt === 0;
        check('liquid motion: a world reset of the main connection drops its staged positions and its cells start without them; a unit\'s update goes on',
            mainGone && unitKept && fresh);
        /* the history follows the committed positions on their receive times: 0.3 a ms to the right
         * gives that velocity (radii a second, clamped); a faulted update between moves nothing; a
         * published position of another source (a slot now keyed to another) is not read */
        const s2 = m._lmLq;
        if (!s2) { check('liquid motion: the main cell holds a slot again', false); return; }
        let faultOk = true;
        for (let f = 0; f < 30; f++) {
            if (f % 3 === 0) motion([m], t, (c) => [c.x + 0.3 * (t - 1000), 0]);
            if (f === 14) {
                const vBefore = s2.velAt;
                tok = LM.liquidMotionOpen(0, 0, t, null);
                LM.liquidMotionStage(tok, s2, m, -1e5, 0);
                LM.liquidMotionDrop(tok);
                frame();
                if (s2.velAt !== vBefore) faultOk = false;
                continue;
            }
            frame();
        }
        const want = Math.min(0.3 * 1000 / m.size, 14);
        const moving = s2.sampled && s2.vx > want * 0.9 && s2.vx < want * 1.1 && Math.abs(s2.vy) < 1e-9;
        motion([m], t + 50, (c) => [c.x + 1e4, 0]);
        s2.osrc = 2;
        const vxBefore = s2.vx, atBefore = s2.velAt;
        frame();
        const keyed = s2.vx === vxBefore && s2.velAt === atBefore;
        check('liquid motion: the material\'s velocity follows the committed positions on their receive times (' + s2.vx.toFixed(3) + ' of ' + want.toFixed(3) +
            ' radii a second); a faulted update moves nothing; a position published for another source is not read',
            moving && faultOk && keyed);
    }

    /* #126 A25: Practice runs on its simulation's ticks (LMPractice.liquidClockMs of the run whose
     * stand-in socket is LM's), as a replay on its recording's: it deforms from the accepted
     * positions on that clock (not the handling-time velocity), a paused run (the ticks stand still)
     * freezes it, a restarted run (the clock back at 0) starts every slot at rest, and no clock
     * (no run of this socket) is neutral. */
    function practiceChecks(): void {
        const pr: { ms: number | null } = { ms: 0 };
        const L = LM as JellyLm & { socket?: { _lmPractice: boolean } | null };
        L.socket = { _lmPractice: true };
        win['LMPractice'] = { liquidClockMs: (lm: unknown): number | null => (lm === LM ? pr.ms : null) };
        const cells = makeScene(J, 400, 100, 778);
        t = 1000;
        for (let f = 0; f < 90; f++) {
            if (f % 3 === 0) {
                pr.ms = (pr.ms as number) + 40;
                for (let i = 0; i < cells.length; i++) {
                    const c = cells[i];
                    if (c.isFood) continue;
                    if (f % 12 === 0 && (i & 1)) { c.vx = -c.vx; c.vy = -c.vy; }
                    c.targetX = c.x; c.targetY = c.y;
                    c._lmVX = 1; c._lmVY = -1; c._lmVelocityAt = t;
                }
            }
            stepWorld(J, cells);
            frame();
        }
        let deformed = 0;
        for (const c of out) {
            let lo = Infinity, hi = 0;
            for (const p of c.points) { const rl = (p as JellyPoint & { rl: number }).rl; if (rl < lo) lo = rl; if (rl > hi) hi = rl; }
            if (hi / lo > 1.002) deformed++;
        }
        const before = snapshot();
        for (let f = 0; f < 10; f++) frame();
        const after = snapshot();
        const rt = LM._lmLqRt;
        const awakeBefore = rt ? rt.live.filter((x) => x.awake).length : 0;
        pr.ms = 0;
        frame();
        const live = rt ? rt.live : [];
        const rest = awakeBefore > 10 && live.length > 0 && live.every((x) => !x.awake && x.impulseCount === 0 && x.ux === 0 && x.uy === 0 && x.spin === 0);
        pr.ms = null;
        frame();
        const neutral = !!LM._lmLqRt && LM._lmLqRt.live.length === 0 && out.length > 100 && out.every((c) => {
            const pts = c.points as Array<JellyPoint & { rl: number }>;
            return pts.every((p) => p.rl === pts[0].rl);
        });
        check('liquid: Practice deforms on its simulation ticks (' + deformed + ' bodies), a paused run freezes, a restart starts at rest, no run is neutral',
            deformed > 10 && before.length === after.length && before.every((v, i) => v === after[i]) && rest && neutral);
        L.socket = null;
        win['LMPractice'] = undefined;
    }
}

/* Jelly level of detail (LM.prepareJellyCells, Cell.jellyRest): a cell under 3.5 px on the screen
 * (tiny, or far zoomed out) takes no jelly step and is no collider (not in the prepared list the
 * collision index and movePoints take), yet keeps a perimeter of this frame, round at rest around its
 * centre, as every drawer (the PixiJS jelly packer too) needs one; a large cell keeps LM's point count
 * and steps; between 3.5 and 4 px a cell keeps the mode it had; zoomed back in, the jelly steps on from
 * rest (no burst). */
function jellyLodChecks(J: LoadedJelly, check: (n: string, c: boolean) => void): void {
    const LM = J.LM, d = J.drawRender;
    const scaleWas = d.scale, cellsWas = LM.cells;
    J.setRandomSeed(5);
    let id = 900000;
    const mk = (x: number, y: number, size: number, virus: boolean): JellyCell => {
        const c = new J.Cell();
        c.id = id++; c.x = x; c.y = y; c.size = size; c.isVirus = virus; c.isFood = false;
        c.removed = false; c.invisible = false; c.points = []; c.pointsVel = []; c.maxPointRad = 0;
        c.vx = 0; c.vy = 0;
        return c;
    };
    const tiny = mk(-900, 0, 8, false), big = mk(900, 0, 400, false);
    const midA = mk(0, 600, 60, false), midB = mk(0, -600, 60, false), vir = mk(-400, 700, 100, true);
    LM.cells = [tiny, big, midA, midB, vir];
    const scratch: JellyCell[] = [];
    const at = (scale: number): void => { d.scale = scale; setCamera(J); };
    /* this frame's perimeter, every radius the size, every velocity 0, laid out round around the
     * cell's current centre (a virus: the spike on its even points) */
    const rest = (c: JellyCell): boolean => {
        const n = c.points.length, spike = c.isVirus ? 6 : 0;
        if (n < 3 || c.pointsVel.length !== n || c._jellyFrameId !== d._jellyFrameId || c.maxPointRad !== c.size + spike) return false;
        for (let i = 0; i < n; i++) {
            const p = c.points[i], want = c.size + ((i & 1) === 0 ? spike : 0);
            if (p.rl !== c.size || c.pointsVel[i] !== 0 || !(Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - want) < 1e-6)) return false;
        }
        return true;
    };
    const frame = (): JellyCell[] => { runFrame(J, scratch); return scratch; };
    try {
        at(0.35);
        let jc: JellyCell[] = [];
        for (let f = 0; f < 3; f++) { tiny.x += 7; jc = frame(); }
        check('jelly LOD: a cell 2.8 px on the screen gets no jelly step and no collision index place, yet this frame\'s perimeter (5 points), round at rest around its centre',
            jc.indexOf(tiny) < 0 && tiny.points.length === 5 && rest(tiny));
        check('jelly LOD: a 140 px cell keeps LM\'s point count (120) and steps',
            jc.indexOf(big) >= 0 && big.points.length === 120 && big.points.some((p) => p.rl !== big.size));
        at(3.7 / 60);
        jc = frame();
        const fromAbove = jc.indexOf(midA) >= 0 && jc.indexOf(midB) >= 0 && !midA._lmJellyRest;
        at(0.05);
        frame(); jc = frame();
        check('jelly LOD: far zoomed out (scale 0.05) a 60 size cell (3 px) is at rest and not stepped; a 400 size cell (20 px) steps with 20 points',
            jc.indexOf(midA) < 0 && rest(midA) && jc.indexOf(big) >= 0 && big.points.length === 20);
        at(3.7 / 60);
        jc = frame();
        check('jelly LOD: between 3.5 and 4 px a cell keeps its mode (3.7 px: still stepped coming from above, still at rest coming from below)',
            fromAbove && jc.indexOf(midA) < 0 && jc.indexOf(midB) < 0 && rest(midA) && rest(midB));
        at(0.03);
        jc = frame();
        check('jelly LOD: a virus 3 px on the screen keeps its 100 points with the spikes, at rest',
            jc.indexOf(vir) < 0 && vir.points.length === 100 && rest(vir));
        /* zoomed back in: the prepared perimeter is the rest one with LM's count, then one step moves
         * each radius by a fraction of a unit (no burst) */
        at(0.35);
        d._jellyFrameId++;
        jc = LM.prepareJellyCells(LM.cells, scratch);
        const rebuilt = jc.indexOf(midA) >= 0 && midA.points.length === 21 && !midA._lmJellyRest &&
            midA.points.every((p) => p.rl === midA.size) && midA.pointsVel.every((v) => v === 0) &&
            jc.indexOf(vir) >= 0 && vir.points.length === 100 && vir.pointsVel.every((v) => v === 0);
        LM.updateQuadtree(jc);
        for (const c of jc) c.movePoints();
        let dev = 0;
        for (const p of midA.points) dev = Math.max(dev, Math.abs((p.rl as number) - midA.size));
        check('jelly LOD: zoomed back past 4 px a cell steps on from rest with LM\'s count (21), its first step moves each radius under 1 unit (' + dev.toFixed(3) + ')',
            rebuilt && dev > 0 && dev < 1);
    } finally {
        d.scale = scaleWas;
        LM.cells = cellsWas;
        setCamera(J);
    }
}

/* --equal: the working copy's jelly frames against another version's (--src and / or --qt), value for
 * value. The same seeded scenes (Math.random replaced by one LCG on both sides, the jelly jitter state
 * seeded from it) run frame by frame through both, with zoom changes (point counts grow and shrink, far
 * out the cells rest), for the grid and the JS PointQuadTree index. After every frame every perimeter
 * value (point count, maxPointRad, step centre, touching, x, y, rl, velocity of each point) must be the
 * same double. For a change meant to keep the physics' output (#233 DLM-06). */
function snapJelly(cells: readonly JellyCell[]): Float64Array {
    const v: number[] = [];
    for (const c of cells) {
        if (c.isFood) continue;
        const pts = c.points || [], vel = c.pointsVel || [], x = c as JellyCell & { _lmJellyCX?: number; _lmJellyCY?: number; _lmJellyTouching?: boolean };
        v.push(pts.length, c.maxPointRad || 0, x._lmJellyCX ?? NaN, x._lmJellyCY ?? NaN, x._lmJellyTouching ? 1 : 0);
        for (let i = 0; i < pts.length; i++) v.push(pts[i].x, pts[i].y, pts[i].rl ?? NaN, vel[i]);
    }
    return Float64Array.from(v);
}
async function equalRuns(src: string | null, qt: string | null, frames: number): Promise<number> {
    let bad = 0, values = 0;
    const scales = [0.35, 0.3, 0.42, 0.5, 0.33, 0.12];
    for (const engine of ['wasm', 'js']) for (const [bodies, food, seed] of [[1000, 10000, 1], [500, 2000, 2], [100, 2000, 3], [150, 500, 4]]) {
        const sides = [loadJelly({ src: src, qt: qt, physicsSeed: seed }), loadJelly({ physicsSeed: seed })].map((J) => ({ J: J, cells: [] as JellyCell[], scratch: [] as JellyCell[] }));
        for (const s of sides) {
            await s.J.initWasm(); s.J.setEngine(engine); s.J.setRandomSeed(seed * 31);
            s.cells = makeScene(s.J, bodies, food, 4242 + seed);
        }
        let first = -1;
        for (let f = 0; f < frames && first < 0; f++) {
            const out = sides.map((s) => {
                s.J.drawRender.scale = scales[((f / 25) | 0) % scales.length];
                setCamera(s.J);
                stepWorld(s.J, s.cells);
                runFrame(s.J, s.scratch, false);
                return snapJelly(s.cells);
            });
            values += out[1].length;
            if (out[0].length !== out[1].length || out[0].some((x, i) => !Object.is(x, out[1][i]))) first = f;
        }
        console.log((first < 0 ? 'equal ' : 'DIFF  ') + engine + ' ' + bodies + ' bodies ' + food + ' food, ' + frames + ' frames' + (first >= 0 ? ': first difference at frame ' + first : ''));
        if (first >= 0) bad++;
    }
    console.log(bad ? bad + ' scene(s) differ' : 'every frame equal (' + values + ' values compared)');
    return bad;
}

async function main(): Promise<void> {
    const args = process.argv.slice(2);
    const opt = (name: string, def: string | null): string | null => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : def; };
    if (args.indexOf('--equal') >= 0) {
        if (!opt('--src', null) && !opt('--qt', null)) { console.log('--equal needs --src and / or --qt (the other version)'); process.exit(2); }
        const bad = await equalRuns(opt('--src', null), opt('--qt', null), parseInt(opt('--frames', '300') || '300', 10));
        process.exit(bad ? 1 : 0);
    }
    const J = loadJelly({ src: opt('--src', null), qt: opt('--qt', null) });
    const wasmOk = await J.initWasm();
    if (args.indexOf('--bench') < 0) {
        /* quick self-check: the harness loads the real code and a small dense frame runs */
        let fail = 0;
        const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
        check('the collision index (WasmQuadTree) is ready in the harness', wasmOk === true);
        J.setEngine('wasm');
        const r = await benchScene(J, 100, 200, 3, 2);
        check('100-body frame prepares cells with points', r.cells > 50 && r.points > r.cells * 5);
        check('every prepared point inside the view is indexed', r.indexed === r.inside && r.inside > r.points * 0.5);
        check('phases are timed', !!r.total && isFinite(r.total.p50) && r.total.p50 >= 0);
        liquidChecks(J, check);
        jellyLodChecks(J, check);
        if (fail) { console.log(fail + ' check(s) failed'); process.exit(1); }
        console.log('bench-dense quick check ok (run with --bench for the full table)');
        return;
    }
    const frames = parseInt(opt('--frames', '40') || '40', 10);
    const bodies = (opt('--bodies', '100,500,1000,2000') || '').split(',').map(Number);
    const foods = (opt('--food', '2000,10000') || '').split(',').map(Number);
    const engArg = opt('--engine', 'wasm') || 'wasm';
    const engines = engArg === 'both' ? ['wasm', 'js'] : [engArg];
    const rows: SceneMetrics[] = [];
    console.log('jelly dense-scene benchmark, ms p50/p95 per frame, ' + frames + ' frames (+8 warm-up)' + (wasmOk ? '' : ' [quadtree.wasm did not load]'));
    console.log('engine bodies  food  cells points indexed/in view | prepare     build       queries     move        geometry    | total (no queries)');
    for (const eng of engines) {
        J.setEngine(eng);
        for (const b of bodies) for (const fd of foods) {
            const r = await benchScene(J, b, fd, frames, 8);
            r.engine = eng;
            rows.push(r);
            console.log([eng.padEnd(6), String(b).padStart(6), String(fd).padStart(5), String(r.cells).padStart(6), String(r.points).padStart(6), (r.indexed + '/' + r.inside).padStart(13), '|',
                fmt(r.prepare!).padEnd(11), fmt(r.build!).padEnd(11), fmt(r.queries!).padEnd(11), fmt(r.move!).padEnd(11), fmt(r.geometry!).padEnd(11), '|', fmt(r.total!)].join(' '));
        }
    }
    if (args.indexOf('--json') >= 0) console.log(JSON.stringify(rows));
}

const api = { loadJelly, makeScene, stepWorld, runFrame, prepareInline, makeRng, setCamera, indexedPoints, insidePoints, sliceBetween };
Object.assign(module.exports, api);

if (require.main === module) {
    main().catch((e: unknown) => { console.error(e); process.exit(1); });
}
export = api;
