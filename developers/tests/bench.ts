/* Dense-world acceptance benchmark: the real client (ogario.v4.js renderFrame, jelly, WebGL and
 * Canvas2D renderers) in headless Chrome, fed seeded synthetic worlds through a stand-in socket
 * (lib/bench-scene.js); no game server is used by the scenes.
 *
 *   node developers/tests/bench.js                    self-check in Node (world, packets,
 *                                                     statistics, the gate); no browser
 *   node developers/tests/bench.js --quick            regression gate: the quick scenes against
 *                                                     developers/tests/bench-baseline.json
 *   node developers/tests/bench.js --quick --update-baseline   measure and store a new baseline
 *   node developers/tests/bench.js --run [options]    the full table (lib/bench-client.js options:
 *                                                     --preset quick|default|full, --scenes a,b,
 *                                                     --compare LABEL, --repeat N, --profile,
 *                                                     --alloc-profile, --refresh-hz N,
 *                                                     --raw-intervals, --no-gc, ...)
 *   node developers/tests/bench.js --compare-renderers [--backends pixi,canvas] [--rotate N]
 *                                                     the same scenes on several backends
 *   node developers/tests/bench.js --compare-repos A,B [--pairs N] [run options]
 *                                                     two checkouts (revisions) in ABAB order: pair
 *                                                     p runs A then B (even p) or B then A (odd p),
 *                                                     both with this checkout's harness; per scene
 *                                                     and pair VALID / INVALID(reasons) / MISSING /
 *                                                     INCOMPARABLE, the B/A ratios of frame p95 and
 *                                                     render p50, their geometric mean over the
 *                                                     VALID pairs and the A-first / B-first means
 *                                                     (order effect). No verdict or threshold.
 * Results: developers/tests/out/bench-<label>.json and .md (ignored by git).
 * Frame ms are RAF callback intervals, not presentation intervals; a scene run with the live
 * clientProfiler on (hud or net) is INVALID: the protocol is in developers/bench/README.md.
 *
 * The gate is generous so it does not flake: counts (draw calls, jelly points, frames drawn by
 * WebGL, world size) always count; timings only against a baseline from the same GPU and Chrome
 * major version (otherwise they are printed as information). Without Chrome it is skipped. */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import type BenchClientMod = require('./lib/bench-client');
import benchGc = require('./lib/bench-gc');
const { readSource: _lmReadSource } = sourcePaths;

interface BenchBody { id: number; x: number; y: number; r: number; virus: boolean; name: string }
interface BenchFood { x: number; y: number }
interface BenchWorld {
    bodies: BenchBody[];
    food: BenchFood[];
    own: Array<{ id: number }>;
    views: number[][];
    addedFood: unknown[];
    removedFood: unknown[];
}
interface BenchScope {
    on?: boolean;
    acc: number[];
    b(name: string): number;
    e(id: number): void;
}
interface BenchSceneMod {
    VERSION: number;
    VIEW: { scale: number };
    STAGES: string[];
    WRAPS: readonly (readonly [string, string, string])[];
    scene(input: Record<string, unknown>): Record<string, unknown>;
    matrix(preset: string): Array<{ name: string; jelly?: boolean; layout?: string; sockets?: number }>;
    createWorld(spec: Record<string, unknown>): BenchWorld;
    step(w: BenchWorld): void;
    encodeUpdate(w: BenchWorld, unit: number, main: boolean): ArrayBuffer;
    seenFood(w: BenchWorld, sockets: number): number;
    dist(vals: number[]): { p50: number; p95: number; max: number; mean: number };
    createScopes(nowFn: () => number, names: string[]): BenchScope;
    bufferPayloadBytes(k: string, args: unknown[]): number | null;
    rgba8TexturePayload(k: string, args: unknown[]): number | null;
    gpuWriteBufferBytes(args: unknown[]): number | null;
    gpuExtent(size: unknown): [number, number, number] | null;
    gpuTextureBytes(format: unknown, size: unknown): number | null;
    instrumentGPU(device: unknown, st: Record<string, number>): () => void;
    detectBackend(dr: Record<string, unknown>): string;
    pixiSlotFrame(slots: readonly (PixiSlotView | null)[], f: number, frame: number, W: number, H: number): { reserved: number; pool: number; backingPx: number; fullScreen: number; uploads: number; uploadPx: number };
    pixiCounterAcc(): Omit<BenchPixiCounters, 'frames' | 'ink' | 'inkOff' | 'fxMiss' | 'fxMissBy'>;
    pixiCounterSnap(P: PixiCounterState): unknown;
    pixiCounters(s0: unknown, P: PixiCounterState | null | undefined, acc: Omit<BenchPixiCounters, 'frames' | 'ink' | 'inkOff' | 'fxMiss' | 'fxMissBy'>, frames: number): BenchPixiCounters | null;
}
/* #74 PX-05: the PixiJS state the counters of lib/bench-scene.js read (self-check fixtures) */
interface PixiSlotView { cw: number; ch: number; canvas?: unknown; src?: unknown; used?: boolean; lastF?: number; paintF?: number; nativeBodyF?: number }
interface PixiCounterState {
    slots?: (PixiSlotView | null)[] | null; slotBytes?: number; frameN?: number; canvas?: { width: number; height: number };
    ink?: number; inkN?: number; inkOff?: number; fxMiss?: number; fxMissBy?: Record<string, number> | null;
}
/* the PixiJS fallback and bridge counters of a scene over the measured interval (totals; frames:
 * PixiJS presents tried; slotsMax/slotPool/slotBackingPx/slotBytes: the most of one frame) */
interface BenchPixiCounters {
    frames: number; slotFrames: number; slots: number; slotsMax: number; slotPool: number; slotBackingPx: number; slotBytes: number;
    fullScreen: number; slotUploads: number; slotUploadPx: number; slotUploadFrames: number; bridgeFrames: number; bridgePx: number;
    ink: number; inkOff: number; fxMiss: number; fxMissBy: Record<string, number> | null;
}
const B = require('./lib/bench-scene.js') as BenchSceneMod;

const BASELINE = path.join(__dirname, 'bench-baseline.json');
const QUICK = { warm: 2500, measure: 3000 };

/* null: not measurable on the run's backend (n/a), never read as 0 */
interface BenchCounts {
    draws?: number | null; pointsSubmitted?: number | null; pointsIndexed?: number | null;
    uploadMs?: number | null; uploadBytes?: number | null; bufferAllocBytes?: number | null;
    unknownUploadRanges?: number | null; unknownTexUploads?: number | null; textRasters?: number | null;
    submits?: number | null; gpuMs?: number | null; gpuDrainMs?: number | null;
}
interface BenchMs { p50: number; p95?: number; p99?: number }
interface BenchSceneResult {
    name: string; version?: number; backend?: string; fps?: number;
    frameMs?: BenchMs; renderMs?: BenchMs; glShare: number;
    counts?: BenchCounts;
    whyCounts?: Record<string, number>;
    world?: { cells: number; food?: number };
    longTasks?: { supported?: boolean; count?: number; msPerSec: number; max: number } | undefined;
    foodObs?: { observations?: number; drawn: number; unique: number; extra: number } | undefined;
    errors?: number; missingStages?: string[];
    present?: { presentFailures?: number };
    heapMB?: { after?: number };
    sockets?: { requested?: number | undefined; actual?: number | undefined };
    attempts?: Array<{ renderP50: number; frameP95: number | undefined; chosen: boolean }>;
    pixi?: BenchPixiCounters | null;
    /* the page's clientProfiler during the scene (lib/bench-client.js); --raw-intervals samples */
    profiler?: { hud: boolean; net: boolean } | null;
    rafIntervalsMs?: number[];
    /* V8 GC and settled heap growth of the live window after the measured run (lib/bench-gc.js) */
    gc?: { count?: number; ms?: number; msPerSec: number; heapGrowthMBps: number } | undefined;
}
interface AdapterIdentity { vendor?: string; architecture?: string; device?: string; description?: string; fallback?: boolean; source?: string }
interface BenchMeta {
    gpu?: string | null; browser?: string | null; backend?: string; version?: number;
    canvas?: string; dpr?: number; vsync?: boolean; errors?: string[];
    calibrationMs?: number; calibrationGpuMs?: number;
    head?: string; date?: string; warm?: number; measure?: number; query?: string;
    adapter?: AdapterIdentity | null;
    /* anti-aliasing of the GPU context (lib/bench-client.js meta.aa); null: none (Canvas2D) */
    aa?: { asked: boolean; got: boolean | null } | null;
    /* information (never part of sameMachine: older runs lack them): the declared display rate,
     * PixiJS version and renderer, CPU threads and memory, the live profiler of any scene */
    refreshHz?: number | null;
    pixi?: { version: string | null; renderer: string | null } | null;
    cpu?: { cores: number | null; memoryGB: number | null } | null;
    profiler?: { hud: boolean; net: boolean } | null;
    repo?: string;
}
interface BenchRun { meta: BenchMeta; results: BenchSceneResult[] }
/* a run's JSON (lib/bench-client.js out/bench-<label>.json, or the baseline) */
function readRun(file: string): BenchRun {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as BenchRun;
}
const outJson = (label: string) => path.join(__dirname, 'out', 'bench-' + label + '.json');

/* Thresholds of the gate (per scene): a failure needs a clear regression, not noise (other
 * programs on the machine easily double a timing; the label upload stall this was made to find
 * was 10x). */
const LIMITS = {
    renderP50: (b: number) => b * 2.5 + 5,       /* renderFrame CPU ms, median */
    frameP95: (b: number) => b * 3 + 15,         /* frame interval ms, 95th percentile */
    draws: (b: number) => b * 1.5 + 6,           /* WebGL draw calls per frame */
    pointsLow: (b: number) => b * 0.75,          /* jelly points submitted: fewer means lost quality */
    pointsHigh: (b: number) => b * 1.25 + 50,    /* more means more work for the same scene */
    glShareDrop: 0.2,                            /* share of frames drawn by the WebGL scene */
    cellsTolerance: 0.03,                        /* world size against the baseline */
    busy: 1.4,                                   /* speed check this much slower than the baseline's: timings not judged */
    longTaskMax: (b: number) => b * 3 + 150,     /* longest long task ms: a new stall */
    longTaskShare: (b: number) => b * 2 + 150,   /* long task ms per second */
    foodExtra: (u: number) => u * 0.02 + 10,     /* pellets drawn minus unique pellets, against the baseline's: duplicates or lost pellets */
    gcMsPerS: (b: number) => b * 2.5 + 20,       /* V8 GC ms per second of the live scene */
    heapGrowthMBps: (b: number) => Math.max(0, b) * 2 + 2   /* settled heap growth MB/s: a leak */
};

/* the numbers the baseline keeps of a scene */
function slim(r: BenchSceneResult) {
    const c = r.counts || {};
    return {
        name: r.name, version: r.version, backend: r.backend, fps: r.fps,
        frameMs: r.frameMs, renderMs: r.renderMs, glShare: r.glShare,
        counts: {
            draws: c.draws, pointsSubmitted: c.pointsSubmitted, pointsIndexed: c.pointsIndexed,
            uploadMs: c.uploadMs, uploadBytes: c.uploadBytes, bufferAllocBytes: c.bufferAllocBytes,
            unknownUploadRanges: c.unknownUploadRanges, unknownTexUploads: c.unknownTexUploads,
            textRasters: c.textRasters, submits: c.submits
        },
        whyCounts: r.whyCounts,
        world: { cells: r.world!.cells, food: r.world!.food },
        longTasks: r.longTasks ? { count: r.longTasks.count, msPerSec: r.longTasks.msPerSec, max: r.longTasks.max } : undefined,
        foodObs: r.foodObs ? { observations: r.foodObs.observations, drawn: r.foodObs.drawn, unique: r.foodObs.unique, extra: r.foodObs.extra } : undefined,
        gc: r.gc ? { count: r.gc.count, ms: r.gc.ms, msPerSec: r.gc.msPerSec, heapGrowthMBps: r.gc.heapGrowthMBps } : undefined
    };
}

function isRealGpu(g: string | null | undefined): boolean {
    return !!(g && g !== '?' && g !== 'no WebGL');
}

/* WebGPU adapter identity (adapter.info); runs that both name one must name the same */
function adapterKey(a: AdapterIdentity | null | undefined): string {
    return a ? [a.vendor || '', a.architecture || '', a.device || '', a.description || '', a.fallback ? 'fallback' : ''].join('|') : '';
}
function sameAdapter(a: BenchMeta | undefined, b: BenchMeta | undefined): boolean {
    const ka = adapterKey(a && a.adapter), kb = adapterKey(b && b.adapter);
    return !ka || !kb || ka === kb;
}
/* the view the frames were drawn at: canvas, DPR and vsync, where both runs recorded them */
function sameView(a: BenchMeta, b: BenchMeta): boolean {
    return (a.canvas === undefined || b.canvas === undefined || a.canvas === b.canvas) &&
        (a.dpr === undefined || b.dpr === undefined || a.dpr === b.dpr) && !!a.vsync === !!b.vsync;
}

function sameMachine(a: BenchMeta | undefined, b: BenchMeta | undefined): boolean {
    const major = (v: string | null | undefined) => String(v || '').split('.')[0];
    const be = (m: BenchMeta | undefined) => (m && m.backend) || 'webgl2';
    const ver = (m: BenchMeta | undefined) => (m && m.version) || 1;
    return !!(a && b && isRealGpu(a.gpu) && a.gpu === b.gpu && major(a.browser) === major(b.browser) && be(a) === be(b) && ver(a) === ver(b) &&
        sameView(a, b) && sameAdapter(a, b));
}

/* Compares a run with the baseline: { fail: [...], info: [...] } */
function gate(base: BenchRun, cur: BenchRun): { fail: string[]; info: string[] } {
    const fail: string[] = [], info: string[] = [];
    if (cur.meta.errors && cur.meta.errors.length) fail.push('page errors: ' + cur.meta.errors.slice(0, 3).join(' / '));
    const same = sameMachine(base.meta, cur.meta);
    /* other programs kept the machine busy (the fixed CPU workload ran clearly slower than when
     * the baseline was made): timings would measure them, not the client */
    const slower = (k: 'calibrationMs' | 'calibrationGpuMs') => (base.meta[k] || 0) > 0 && (cur.meta[k] || 0) > base.meta[k]! * LIMITS.busy;
    const busy = same && (slower('calibrationMs') || slower('calibrationGpuMs'));
    const timed = same && !busy;
    if (!same) info.push('baseline from another GPU, adapter, Chrome, backend, view or schema (' + (base.meta.gpu || '?') + ', ' + (base.meta.browser || '?') + ', ' + ((base.meta && base.meta.backend) || 'webgl2') + ', ' + (base.meta.canvas || '?') + ' at DPR ' + (base.meta.dpr || '?') + ', v' + ((base.meta && base.meta.version) || 1) + '): timings not gated');
    if (busy) info.push('machine busy (speed check CPU ' + cur.meta.calibrationMs + ' / GPU ' + cur.meta.calibrationGpuMs + ' ms, baseline ' + base.meta.calibrationMs + ' / ' + base.meta.calibrationGpuMs + ' ms): timings not gated, re-run when it is idle');
    const byName: Record<string, BenchSceneResult> = {};
    base.results.forEach((r) => (byName[r.name] = r));
    /* a scene of the baseline the run lacks did not run (boot, setup or scene failure): never a pass */
    base.results.forEach((b) => { if (!cur.results.some((r) => r.name === b.name)) fail.push(b.name + ': scene missing from the run'); });
    cur.results.forEach((r) => {
        const b = byName[r.name], n = r.name;
        if (r.errors) fail.push(n + ': ' + r.errors + ' packet errors');
        if (r.missingStages && r.missingStages.length) fail.push(n + ': methods not found (stage timing lost): ' + r.missingStages.join(', '));
        /* less work than asked for is not a faster client */
        const so = r.sockets;
        if (so && typeof so.requested === 'number' && typeof so.actual === 'number' && so.actual !== so.requested) fail.push(n + ': ' + so.actual + ' of ' + so.requested + ' sockets made (workload mismatch)');
        if (r.present && r.present.presentFailures) fail.push(n + ': ' + r.present.presentFailures + ' failed presents');
        /* the renderer fell back during the run: this scene measured another backend */
        if (r.backend && cur.meta.backend && r.backend !== cur.meta.backend) fail.push(n + ': backend ' + r.backend + ', the run\'s ' + cur.meta.backend + ' (mixed fallback)');
        if (r.profiler && (r.profiler.hud || r.profiler.net)) fail.push(n + ': live profiler on during the run (hud ' + r.profiler.hud + ', net ' + r.profiler.net + '): bench _lmScope and clientProfiler histograms together, timings INVALID');
        if (!b) { info.push(n + ': not in the baseline'); return; }
        const t = (cond: boolean, msg: string) => { if (cond) (timed ? fail : info).push(n + ': ' + msg); };
        const c = (cond: boolean, msg: string) => { if (cond) fail.push(n + ': ' + msg); };
        /* draws, jelly points and the GL share depend on the backend: gated only against a baseline
         * scene of the same backend, informational across backends (Canvas2D's 0 GL draws is not faster) */
        const sameBe = (r.backend || cur.meta.backend || 'webgl2') === (b.backend || base.meta.backend || 'webgl2');
        const cb = (cond: boolean, msg: string) => { if (cond) (sameBe ? fail : info).push(n + ': ' + msg + (sameBe ? '' : ' (other backend: not gated)')); };
        const rc = r.counts!, bc = b.counts!;
        t(r.renderMs!.p50 > LIMITS.renderP50(b.renderMs!.p50), 'render p50 ' + r.renderMs!.p50 + ' ms, baseline ' + b.renderMs!.p50 + ' ms');
        t((r.frameMs!.p95 || 0) > LIMITS.frameP95(b.frameMs!.p95 || 0), 'frame p95 ' + r.frameMs!.p95 + ' ms, baseline ' + b.frameMs!.p95 + ' ms');
        /* a count either side cannot measure (null: n/a) is not compared */
        cb(rc.draws !== null && bc.draws !== null && (rc.draws || 0) > LIMITS.draws(bc.draws || 0), 'GL draws ' + rc.draws + ', baseline ' + bc.draws);
        cb((bc.pointsSubmitted || 0) > 0 && (rc.pointsSubmitted || 0) < LIMITS.pointsLow(bc.pointsSubmitted!), 'jelly points ' + rc.pointsSubmitted + ', baseline ' + bc.pointsSubmitted + ' (fewer points: less jelly detail)');
        cb((rc.pointsSubmitted || 0) > LIMITS.pointsHigh(bc.pointsSubmitted || 0), 'jelly points ' + rc.pointsSubmitted + ', baseline ' + bc.pointsSubmitted);
        cb(r.glShare < b.glShare - LIMITS.glShareDrop, 'WebGL frames ' + r.glShare + ', baseline ' + b.glShare + ' (more Canvas2D fallback)');
        c(Math.abs(r.world!.cells - b.world!.cells) > b.world!.cells * LIMITS.cellsTolerance + 2, 'cells in the world ' + r.world!.cells + ', baseline ' + b.world!.cells);
        const lt = r.longTasks, blt = b.longTasks;
        if (lt && lt.supported !== false && blt) {
            t(lt.max > LIMITS.longTaskMax(blt.max), 'longest long task ' + lt.max + ' ms, baseline ' + blt.max + ' ms');
            t(lt.msPerSec > LIMITS.longTaskShare(blt.msPerSec), 'long tasks ' + lt.msPerSec + ' ms/s, baseline ' + blt.msPerSec + ' ms/s');
        }
        /* GC and heap growth: timings (same GPU, Chrome, view and an idle machine); a baseline without gc is not compared */
        const g = r.gc, bg = b.gc;
        if (g && bg) {
            t(g.msPerSec > LIMITS.gcMsPerS(bg.msPerSec), 'GC ' + g.msPerSec + ' ms/s, baseline ' + bg.msPerSec + ' ms/s');
            t(g.heapGrowthMBps > LIMITS.heapGrowthMBps(bg.heapGrowthMBps), 'heap growth ' + g.heapGrowthMBps + ' MB/s, baseline ' + bg.heapGrowthMBps + ' MB/s');
        }
        /* food: one pellet seen by several connections is drawn once, adjacent pellets stay two */
        const fo = r.foodObs, bfo = b.foodObs;
        if (fo && fo.drawn < 0) fail.push(n + ': the food draw list failed');
        else if (fo && bfo) {
            const what = 'food drawn ' + fo.drawn + ' for ' + fo.unique + ' unique pellets (' + fo.observations + ' observations), baseline ' + bfo.drawn + ' for ' + bfo.unique;
            c(fo.extra - bfo.extra > LIMITS.foodExtra(bfo.unique), what + ' (pellets drawn more than once)');
            c(bfo.extra - fo.extra > LIMITS.foodExtra(bfo.unique), what + ' (pellets lost)');
        }
    });
    return { fail, info };
}

const COMPARE_DEFAULTS = ['b100-f2000-s1', 'b1000-f10000-s2', 'b400-f10000-s16-fullmap-ids'];
/* --backends key (?renderer= value) -> the backend bench-scene.js detectBackend must report. PixiJS
 * is the only game renderer (#74 R): webgl is an alias of PixiJS WebGL2 (pixi) and canvas of the
 * PixiJS canvas backend (pixi-canvas), so a run drawn by anything else (the Canvas2D painters alone:
 * canvas2d) is a fallback, not the backend asked for */
const EXPECTED_BACKEND: Record<string, string> = { webgl: 'pixi', pixi: 'pixi', 'pixi-webgpu': 'pixi-webgpu', 'pixi-canvas': 'pixi-canvas', canvas: 'pixi-canvas' };

function sameCompareEnv(list: BenchRun[]): boolean {
    if (!list.length) return false;
    const major = (v: string | null | undefined) => String(v || '').split('.')[0];
    const ref = list[0].meta || {};
    return list.every((run) => {
        const m = run.meta || {};
        return isRealGpu(m.gpu) && m.gpu === ref.gpu && major(m.browser) === major(ref.browser) && m.canvas === ref.canvas &&
            m.dpr === ref.dpr && !!m.vsync === !!ref.vsync && (m.version || 1) === (ref.version || 1) &&
            list.every((o) => sameAdapter(m, o.meta || {}) && sameAa(m, o.meta || {}));
    });
}

/* the anti-aliasing asked for, where both GPU runs recorded it (Canvas2D has none: not compared) */
function sameAa(a: BenchMeta, b: BenchMeta): boolean {
    return !a.aa || !b.aa || a.aa.asked === b.aa.asked;
}

function pctDelta(cur: number | undefined, base: number | undefined): number | null {
    if (!(base! > 0) || !(cur! >= 0)) return null;
    return Math.round(((cur! - base!) / base!) * 1000) / 10;
}

interface CompareRowEntry {
    valid: boolean; status: string; backend?: string; fps?: number | undefined;
    frameP50?: number | undefined; frameP95?: number | undefined; frameP99?: number | undefined;
    renderP50?: number | undefined; renderP95?: number | undefined;
    glShare?: number | undefined; longTasksMsS?: number | undefined;
    draws?: number | null | undefined; uploadKB?: number | null | undefined; heapMB?: number | undefined;
    gpuMs?: number | null | undefined;
    deltaFrameP95Pct?: number | null; deltaRenderP50Pct?: number | null; deltaFpsPct?: number | null;
    pixi?: ReturnType<typeof pixiShares> | null;
}

/* null: n/a (the backend cannot measure it); missing: '-' */
function naCell(v: number | null | undefined): string | number {
    return v === null ? 'n/a' : v === undefined ? '-' : v;
}

/* #74 PX-05: the PixiJS fallback and bridge counters per tried present (information: never gated
 * or ranked). Shares: the presents that uploaded the #canvas bridge, and that uploaded at least
 * one ordered slot (source.update); MPx: megapixels uploaded per present. */
function pixiShares(p: BenchPixiCounters) {
    const n = Math.max(1, p.frames), r2 = (v: number) => Math.round(v * 100) / 100, mpx = (px: number) => r2(px / 1e6);
    return {
        frames: p.frames, slotsPerFrame: r2(p.slots / n), slotsMax: p.slotsMax, slotPool: p.slotPool, slotBackingMPx: mpx(p.slotBackingPx),
        slotMB: r2(p.slotBytes / 1048576), fullScreen: p.fullScreen, slotUploads: p.slotUploads, slotUploadsPerFrame: r2(p.slotUploads / n),
        slotUploadSharePct: Math.round(p.slotUploadFrames / n * 1000) / 10, slotUploadMPxPerFrame: mpx(p.slotUploadPx / n),
        bridgeFrames: p.bridgeFrames, bridgeSharePct: Math.round(p.bridgeFrames / n * 1000) / 10, bridgeMPxPerFrame: mpx(p.bridgePx / n),
        ink: p.ink, inkPerFrame: r2(p.ink / n), inkOff: p.inkOff, fxMiss: p.fxMiss, fxMissBy: p.fxMissBy
    };
}
/* the reasons of the stand-in misses, most first ('' without the map) */
function fxMissReasons(by: Record<string, number> | null): string {
    return by ? Object.keys(by).sort((a, b) => (by[b] - by[a]) || (a < b ? -1 : 1)).map((k) => k + ' ' + by[k]).join(', ') : '';
}
/* one line of a scene's counters (bench.js --run / --quick) */
function pixiLine(p: BenchPixiCounters): string {
    const x = pixiShares(p), why = fxMissReasons(p.fxMissBy);
    return 'presents ' + x.frames + '; slots ' + x.slotsPerFrame + '/present (max ' + x.slotsMax + ', pool ' + x.slotPool + ', backing ' + x.slotBackingMPx + ' MPx, ' + x.slotMB + ' MB, full-screen ' + x.fullScreen + ')' +
        '; slot uploads ' + x.slotUploads + ' (' + x.slotUploadSharePct + '% of presents, ' + x.slotUploadMPxPerFrame + ' MPx/present)' +
        '; bridge uploads ' + x.bridgeFrames + ' (' + x.bridgeSharePct + '% of presents, ' + x.bridgeMPxPerFrame + ' MPx/present)' +
        '; #canvas ink ' + x.ink + ' (off screen ' + x.inkOff + '); fxMiss ' + x.fxMiss + (why ? ' (' + why + ')' : '');
}

/* what the numbers are (lib/bench-client.js writes the same line under each run's table) */
const MEASURE_LABELS = 'frame ms are RAF callback intervals (frame-begin times), not presentation intervals; presentation-to-display is UNKNOWN; unthrottled headless runs have no display rate; byte counters are payload estimates, not VRAM';

/* why a scene of a run does not count (empty: it does): page or packet errors, lost stages, failed
 * presents, another backend than want, fewer sockets than asked for, the live profiler on. The
 * workload against the other runs is the caller's. */
function rowReasons(run: BenchRun, r: BenchSceneResult, want: string): string[] {
    const metaErrs = (run.meta && Array.isArray(run.meta.errors)) ? run.meta.errors.length : 0;
    const presentFails = (r.present && r.present.presentFailures) || 0;
    const reasons: string[] = [];
    if (metaErrs) reasons.push('page-errors:' + metaErrs);
    if (r.errors) reasons.push('packet-errors:' + r.errors);
    if (r.missingStages && r.missingStages.length) reasons.push('missing-stages');
    if (presentFails) reasons.push('present-failures:' + presentFails);
    if (r.backend && r.backend !== want) reasons.push('backend=' + r.backend + '!=expected:' + want);
    const so = r.sockets;
    if (so && typeof so.requested === 'number' && typeof so.actual === 'number' && so.actual !== so.requested) reasons.push('sockets:' + so.actual + '/' + so.requested);
    if (r.profiler && (r.profiler.hud || r.profiler.net)) reasons.push('profiler-on');
    return reasons;
}

function compareSummary(runsByBackend: Record<string, BenchRun>, opts?: { backends?: string[]; label?: string }) {
    const order = (opts && opts.backends) || Object.keys(runsByBackend);
    const refKey = order[0];
    const label = (opts && opts.label) || 'compare';
    const runs = order.map((k) => ({ key: k, run: runsByBackend[k] })).filter((x) => x.run && Array.isArray(x.run.results));
    const comparable = sameCompareEnv(runs.map((x) => x.run));
    const sceneOrder: string[] = [];
    runs.forEach(({ run }) => run.results.forEach((r) => { if (sceneOrder.indexOf(r.name) < 0) sceneOrder.push(r.name); }));
    const notes: string[] = [];
    if (!comparable) notes.push('INCOMPARABLE: GPU, WebGPU adapter, anti-aliasing, browser major, canvas, DPR, vsync or schema version differs across runs');
    notes.push('GPU ms is information only: never ranked or gated; n/a: the backend cannot measure the count');
    notes.push(MEASURE_LABELS);

    const scenes = sceneOrder.map((name) => {
        const rows: Record<string, CompareRowEntry> = {};
        const validEntries: Array<{ key: string; entry: CompareRowEntry }> = [];
        let refCells: number | null = null;
        runs.forEach(({ key, run }) => {
            const r = run.results.find((x) => x.name === name);
            if (!r) { rows[key] = { valid: false, status: 'MISSING' }; return; }
            const want = EXPECTED_BACKEND[key] || key;
            const reasons = rowReasons(run, r, want);
            if (refCells === null && r.world && typeof r.world.cells === 'number') refCells = r.world.cells;
            else if (refCells !== null && r.world && Math.abs(r.world.cells - refCells) > refCells * LIMITS.cellsTolerance + 2) reasons.push('workload-mismatch');
            const valid = comparable && reasons.length === 0;
            const entry: CompareRowEntry = {
                valid, status: !comparable ? 'INCOMPARABLE' : (reasons.length ? 'INVALID(' + reasons.join(',') + ')' : 'VALID'),
                backend: r.backend || want, fps: r.fps,
                frameP50: r.frameMs && r.frameMs.p50, frameP95: r.frameMs && r.frameMs.p95, frameP99: r.frameMs && r.frameMs.p99,
                renderP50: r.renderMs && r.renderMs.p50, renderP95: r.renderMs && r.renderMs.p95,
                glShare: r.glShare, longTasksMsS: r.longTasks && r.longTasks.msPerSec,
                draws: r.counts ? r.counts.draws : undefined,
                uploadKB: r.counts && typeof r.counts.uploadBytes === 'number' ? Math.round(r.counts.uploadBytes / 102.4) / 10 : r.counts && r.counts.uploadBytes === null ? null : undefined,
                heapMB: r.heapMB && r.heapMB.after, gpuMs: r.counts ? r.counts.gpuMs : undefined,
                pixi: r.pixi ? pixiShares(r.pixi) : null
            };
            rows[key] = entry;
            if (valid && typeof entry.frameP95 === 'number') validEntries.push({ key, entry });
        });
        /* the deltas are against the first backend of the order (the custom WebGL renderer was the
         * reference before #74 R) */
        const ref = rows[refKey] && rows[refKey].valid ? rows[refKey] : null;
        order.forEach((key) => {
            const e = rows[key];
            if (!e || !ref || key === refKey) return;
            e.deltaFrameP95Pct = pctDelta(e.frameP95, ref.frameP95);
            e.deltaRenderP50Pct = pctDelta(e.renderP50, ref.renderP50);
            e.deltaFpsPct = pctDelta(e.fps, ref.fps);
        });
        validEntries.sort((a, b) => (a.entry.frameP95! - b.entry.frameP95!) || ((a.entry.frameP99 || 0) - (b.entry.frameP99 || 0)) || ((a.entry.renderP50 || 0) - (b.entry.renderP50 || 0)));
        const bestP95 = validEntries.length ? validEntries[0].entry.frameP95! : null;
        const winners = bestP95 !== null ? validEntries.filter((x) => x.entry.frameP95! <= bestP95 * 1.05).map((x) => x.key) : [];
        return { scene: name, rows, ranking: validEntries.map((x) => x.key), winners };
    });

    const lines = ['# Renderer comparison ' + label, ''];
    const refMeta = runs.length ? runs[0].run.meta : {};
    lines.push('- order: ' + order.join(' -> ') + (comparable ? '' : ' (INCOMPARABLE)'));
    if (refMeta.gpu) lines.push('- browser/GPU: ' + refMeta.browser + ', ' + refMeta.gpu + ', ' + refMeta.canvas + ' at DPR ' + refMeta.dpr);
    const aaOf = runs.filter((x) => x.run.meta && x.run.meta.aa !== undefined).map((x) => x.key + ' ' + (x.run.meta.aa ? (x.run.meta.aa.asked ? 'on' : 'off') : 'n/a'));
    if (aaOf.length) lines.push('- anti-aliasing: ' + aaOf.join(', '));
    notes.forEach((n) => lines.push('- ' + n));
    lines.push('', '| scene | backend | status | FPS | frame p50/p95/p99 ms | render p50/p95 ms | delta vs ' + refKey + ' p95 / render | GL share | draws / upload KB | GPU ms (info) | long tasks ms/s | heap MB |',
        '|---|---|---|---|---|---|---|---|---|---|---|---|');
    scenes.forEach((sc) => {
        order.forEach((k) => {
            const e = sc.rows[k];
            if (!e || e.status === 'MISSING') { lines.push('| ' + [sc.scene, k, 'MISSING', '', '', '', '', '', '', '', '', ''].join(' | ') + ' |'); return; }
            const dStr = (e.deltaFrameP95Pct != null || e.deltaRenderP50Pct != null)
                ? ((e.deltaFrameP95Pct! > 0 ? '+' : '') + e.deltaFrameP95Pct + '% / ' + (e.deltaRenderP50Pct! > 0 ? '+' : '') + e.deltaRenderP50Pct + '%')
                : (k === refKey ? 'baseline' : '');
            const tag = sc.winners.indexOf(k) >= 0 ? e.status + ' *' : e.status;
            lines.push('| ' + [sc.scene, k, tag, e.fps, e.frameP50 + '/' + e.frameP95 + '/' + e.frameP99,
                e.renderP50 + '/' + e.renderP95, dStr, e.glShare, naCell(e.draws) + ' / ' + naCell(e.uploadKB), naCell(e.gpuMs),
                e.longTasksMsS != null ? e.longTasksMsS : '-', e.heapMB != null ? e.heapMB : '-'].join(' | ') + ' |');
        });
    });
    /* #74 PX-05: the PixiJS fallback and bridge counters (information, per tried present) */
    const pxRows: string[] = [];
    scenes.forEach((sc) => order.forEach((k) => {
        const x = sc.rows[k] && sc.rows[k].pixi;
        if (!x) return;
        pxRows.push('| ' + [sc.scene, k, x.frames, x.slotsPerFrame + ' (' + x.slotsMax + ')', x.slotPool + ' / ' + x.slotBackingMPx + ' / ' + x.slotMB, x.fullScreen,
            x.slotUploads + ' (' + x.slotUploadSharePct + '%)', x.slotUploadMPxPerFrame, x.bridgeFrames + ' (' + x.bridgeSharePct + '%)', x.bridgeMPxPerFrame,
            x.ink + ' (' + x.inkOff + ')', x.fxMiss + (x.fxMissBy && x.fxMiss ? ' (' + fxMissReasons(x.fxMissBy) + ')' : '')].join(' | ') + ' |');
    }));
    if (pxRows.length) {
        lines.push('', '## PixiJS fallback and bridge counters (information: not ranked)', '',
            '| scene | backend | presents | slots/present (max) | slot pool / backing MPx / MB | full-screen slots | slot uploads (% presents) | slot upload MPx/present | bridge uploads (% presents) | bridge MPx/present | #canvas ink (off screen) | fxMiss (reasons) |',
            '|---|---|---|---|---|---|---|---|---|---|---|---|');
        pxRows.forEach((l) => lines.push(l));
    }
    lines.push('', '*Raw reports:* ' + order.map((k) => '`bench-' + label + '-' + k + '.md`').join(', '));
    return {
        meta: { label, date: new Date().toISOString(), order, comparable, version: B.VERSION, gpu: refMeta.gpu || null, browser: refMeta.browser || null,
            adapters: runs.reduce((o, x) => { if (x.run.meta && x.run.meta.adapter) o[x.key] = x.run.meta.adapter; return o; }, {} as Record<string, AdapterIdentity>),
            aa: runs.reduce((o, x) => { if (x.run.meta && x.run.meta.aa !== undefined) o[x.key] = x.run.meta.aa; return o; }, {} as Record<string, BenchMeta['aa']>) },
        scenes, notes, md: lines.join('\n') + '\n'
    };
}

/* ---------------- revisions in ABAB order (--compare-repos) ---------------- */

/* the order of pair p: even pairs A first, odd pairs B first (warm-up and thermal drift fall on both) */
function pairOrder(p: number): ['A', 'B'] | ['B', 'A'] {
    return p % 2 ? ['B', 'A'] : ['A', 'B'];
}
function geoMean(v: number[]): number | null {
    return v.length ? Math.round(Math.exp(v.reduce((a, x) => a + Math.log(x), 0) / v.length) * 1000) / 1000 : null;
}
const ratioOf = (b: number | undefined, a: number | undefined): number | null => (typeof a === 'number' && typeof b === 'number' && a > 0 && b > 0 ? Math.round(b / a * 1000) / 1000 : null);
interface RevisionPair {
    pair: number; order: string; status: string; valid: boolean;
    aFrameP95: number | null; bFrameP95: number | null; aRenderP50: number | null; bRenderP50: number | null;
    ratioFrameP95: number | null; ratioRenderP50: number | null;
}
/* A (reference) and B runs by pair index (a[p], b[p]): per scene and pair the status and the B/A
 * ratios; per scene the geometric means over the VALID pairs and per pair order. Both sides are
 * judged against A's backend (pixi never against pixi-canvas). INVALID pairs stay listed and in
 * the JSON, out of the means only. No verdict, no threshold. */
function revisionSummary(a: BenchRun[], b: BenchRun[], label: string) {
    const all = a.concat(b).filter((x) => x && Array.isArray(x.results));
    const comparable = sameCompareEnv(all);
    const want = (a[0] && a[0].meta && a[0].meta.backend) || 'pixi';
    const pairs = Math.max(a.length, b.length);
    const sceneOrder: string[] = [];
    all.forEach((run) => run.results.forEach((r) => { if (sceneOrder.indexOf(r.name) < 0) sceneOrder.push(r.name); }));
    const num = (v: number | undefined): number | null => (typeof v === 'number' ? v : null);
    const scenes = sceneOrder.map((name) => {
        const rows: RevisionPair[] = [];
        for (let p = 0; p < pairs; p++) {
            const ra = a[p] && a[p].results.find((x) => x.name === name), rb = b[p] && b[p].results.find((x) => x.name === name);
            const row: RevisionPair = { pair: p, order: pairOrder(p).join(''), status: 'MISSING', valid: false,
                aFrameP95: num(ra && ra.frameMs && ra.frameMs.p95), bFrameP95: num(rb && rb.frameMs && rb.frameMs.p95),
                aRenderP50: num(ra && ra.renderMs && ra.renderMs.p50), bRenderP50: num(rb && rb.renderMs && rb.renderMs.p50),
                ratioFrameP95: null, ratioRenderP50: null };
            if (ra && rb) {
                const reasons = rowReasons(a[p], ra, want).map((x) => 'A:' + x).concat(rowReasons(b[p], rb, want).map((x) => 'B:' + x));
                const ca = ra.world && ra.world.cells, cb = rb.world && rb.world.cells;
                if (typeof ca === 'number' && typeof cb === 'number' && Math.abs(cb - ca) > ca * LIMITS.cellsTolerance + 2) reasons.push('workload-mismatch');
                row.valid = comparable && !reasons.length;
                row.status = !comparable ? 'INCOMPARABLE' : reasons.length ? 'INVALID(' + reasons.join(',') + ')' : 'VALID';
                row.ratioFrameP95 = ratioOf(rb.frameMs && rb.frameMs.p95, ra.frameMs && ra.frameMs.p95);
                row.ratioRenderP50 = ratioOf(rb.renderMs && rb.renderMs.p50, ra.renderMs && ra.renderMs.p50);
            }
            rows.push(row);
        }
        const ok = rows.filter((x) => x.valid);
        const ratios = (list: RevisionPair[], k: 'ratioFrameP95' | 'ratioRenderP50') => list.map((x) => x[k]).filter((v): v is number => v !== null);
        return {
            scene: name, pairs: rows, validPairs: ok.length, pairCount: pairs,
            frameP95Ratio: geoMean(ratios(ok, 'ratioFrameP95')), renderP50Ratio: geoMean(ratios(ok, 'ratioRenderP50')),
            aFirstFrameP95Ratio: geoMean(ratios(ok.filter((x) => x.order === 'AB'), 'ratioFrameP95')),
            bFirstFrameP95Ratio: geoMean(ratios(ok.filter((x) => x.order === 'BA'), 'ratioFrameP95'))
        };
    });
    const notes: string[] = [];
    if (!comparable) notes.push('INCOMPARABLE: GPU, WebGPU adapter, anti-aliasing, browser major, canvas, DPR, vsync or schema version differs across runs');
    notes.push('ratios are B/A (below 1: B is faster); means are geometric over the VALID pairs only; A-first / B-first: the same over the pairs of each order (order effect)');
    notes.push('both sides are judged against A\'s backend ' + want + '; no verdict or admission threshold here');
    notes.push(MEASURE_LABELS);
    const ma: BenchMeta = (a[0] && a[0].meta) || {}, mb: BenchMeta = (b[0] && b[0].meta) || {};
    const f = (v: number | null) => (v === null ? '-' : String(v));
    const lines = ['# Revision comparison ' + label, '', '- A: ' + (ma.repo || '?') + ' at ' + (ma.head || '?') + '; B: ' + (mb.repo || '?') + ' at ' + (mb.head || '?'),
        '- ' + pairs + ' pair(s), backend ' + want + (comparable ? '' : ' (INCOMPARABLE)')];
    if (ma.gpu) lines.push('- browser/GPU: ' + ma.browser + ', ' + ma.gpu + ', ' + ma.canvas + ' at DPR ' + ma.dpr);
    notes.forEach((n) => lines.push('- ' + n));
    lines.push('', '| scene | valid pairs | B/A frame p95 | B/A render p50 | A-first B/A p95 | B-first B/A p95 |', '|---|---|---|---|---|---|');
    scenes.forEach((s) => lines.push('| ' + [s.scene, s.validPairs + '/' + s.pairCount, f(s.frameP95Ratio), f(s.renderP50Ratio), f(s.aFirstFrameP95Ratio), f(s.bFirstFrameP95Ratio)].join(' | ') + ' |'));
    lines.push('', '| scene | pair | order | status | A / B frame p95 ms | B/A | A / B render p50 ms | B/A |', '|---|---|---|---|---|---|---|---|');
    scenes.forEach((s) => s.pairs.forEach((x) => lines.push('| ' + [s.scene, x.pair, x.order, x.status, f(x.aFrameP95) + ' / ' + f(x.bFrameP95), f(x.ratioFrameP95),
        f(x.aRenderP50) + ' / ' + f(x.bRenderP50), f(x.ratioRenderP50)].join(' | ') + ' |')));
    return {
        meta: { label, date: new Date().toISOString(), comparable, backend: want, pairs, version: B.VERSION, gpu: ma.gpu || null, browser: ma.browser || null,
            a: { repo: ma.repo || null, head: ma.head || null }, b: { repo: mb.repo || null, head: mb.head || null } },
        scenes, notes, md: lines.join('\n') + '\n'
    };
}

/* ---------------- self-check (Node only) ---------------- */

interface DecodedCell { id: number; x: number; y: number; size: number; flags?: number; color?: [number, number, number]; name?: string; type?: number }
/* reads an update packet (16) the way the client does for the two layouts the scenes use */
function decodeUpdate(buf: ArrayBuffer, main: boolean): { cells: DecodedCell[]; removed: number[] } {
    const v = new DataView(buf);
    let o = 0;
    const out: { cells: DecodedCell[]; removed: number[] } = { cells: [], removed: [] };
    if (v.getUint8(o++) !== 16) throw new Error('not an update packet');
    const eats = v.getUint16(o, true); o += 2 + eats * 8;
    for (;;) {
        const id = v.getUint32(o, true); o += 4;
        if (!id) break;
        const c: DecodedCell = { id, x: v.getInt32(o, true), y: v.getInt32(o + 4, true), size: v.getUint16(o + 8, true) };
        o += 10;
        const flags = v.getUint8(o++);
        c.flags = flags;
        if (flags & 2) { c.color = [v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2)]; o += 3; }
        if (flags & 8) { let s = ''; for (let ch; (ch = v.getUint8(o++));) s += String.fromCharCode(ch); c.name = s; }
        if (main) { c.type = v.getUint16(o, true); o += 3; }
        out.cells.push(c);
    }
    const nr = v.getUint16(o, true); o += 2;
    for (let i = 0; i < nr; i++) { out.removed.push(v.getUint32(o, true)); o += 4; }
    if (o !== buf.byteLength) throw new Error('packet length ' + buf.byteLength + ', read ' + o);
    return out;
}

/* PERF-01: a WRAPS entry [owner, name, stage] resolved against the engine sources: an object's
 * method in that object's literal of the rebuilt core (ogario.v4.js), a global function declared
 * at the top level of a core script ('window'), or a static / instance method of the class Spect
 * (spect.js) */
const WRAP_OBJECTS: Record<string, [string, string]> = {
    legendmod: ['\n    var LM = {', '\n    };\n    window.legendmod = LM;'],
    drawRender: ['\n    window.drawRender = {', '\n    };'],
    application: ['\n    var application = window.application = {', '\n    };']
};
function wrapDefined(w: readonly string[], core: string, spectSrc: string): boolean {
    const owner = w[0], name = w[1].replace(/\$/g, '\\$');
    if (owner === 'window') return new RegExp('\\nfunction ' + name + '\\s*\\(').test(core);
    if (owner === 'Spect' || owner === 'Spect.prototype') {
        const at = spectSrc.indexOf('\nclass Spect '), end = at >= 0 ? spectSrc.indexOf('\n}', at) : -1;
        if (end < 0) return false;
        return new RegExp('\\n {4}' + (owner === 'Spect' ? 'static ' : '') + name + '\\s*\\([^)\\n]*\\)\\s*\\{').test(spectSrc.slice(at, end));
    }
    const o = WRAP_OBJECTS[owner];
    if (!o) return false;
    const re = new RegExp('\\n {8}' + name + '(\\s*:\\s*function)?\\s*\\([^)\\n]*\\)\\s*\\{');
    for (let at = core.indexOf(o[0]); at >= 0; at = core.indexOf(o[0], at + 1)) {
        const end = core.indexOf(o[1], at);
        if (end > at && re.test(core.slice(at, end))) return true;
    }
    return false;
}

async function selfCheck(): Promise<number> {
    const fails: string[] = [];
    const ok = (cond: boolean, msg: string) => { if (!cond) fails.push(msg); };
    /* scenes */
    const def = B.matrix('default').map((s) => s.name);
    [100, 500, 1000, 2000].forEach((b) => [2000, 10000].forEach((f) => ok(def.indexOf('b' + b + '-f' + f + '-s1') >= 0, 'default preset lacks b' + b + '-f' + f)));
    ok(def.indexOf('b1000-f10000-s2') >= 0, 'default preset lacks a multibox scene');
    ok(B.matrix('quick').every((s) => !!s.jelly), 'quick scenes must keep jelly on (the default)');
    ok(new Set(B.matrix('full').map((s) => s.name)).size === B.matrix('full').length, 'scene names are not unique');
    /* the world is the same every time */
    const spec = B.scene({ bodies: 500, food: 2000, sockets: 2 });
    const w1 = B.createWorld(spec), w2 = B.createWorld(spec);
    for (let i = 0; i < 30; i++) { B.step(w1); B.step(w2); }
    ok(JSON.stringify(w1.bodies) === JSON.stringify(w2.bodies) && JSON.stringify(w1.food) === JSON.stringify(w2.food), 'the seeded world differs between two runs');
    ok(w1.bodies.length === 500 && w1.food.length === 2000, 'world size ' + w1.bodies.length + '/' + w1.food.length);
    ok(w1.bodies.some((b) => b.virus) && w1.bodies.some((b) => !b.virus), 'world has no viruses or no players');
    const w0 = B.createWorld(spec);
    ok(w1.bodies.some((b, i) => b.r !== w0.bodies[i].r), 'bodies never change size (mass text would never change)');
    /* packets: the full first update, then a tick with removals */
    const full = decodeUpdate(B.encodeUpdate(w1, 0, true), true);
    ok(full.cells.length === 1 + 1 + 500 + 2000, 'main full update has ' + full.cells.length + ' cells');
    const b0 = w1.bodies[0], d0 = full.cells.find((c) => c.id === b0.id);
    ok(!!(d0 && d0.x === Math.round(b0.x) && d0.y === Math.round(b0.y) && d0.size === b0.r && (d0.flags! & 0x80) && (d0.flags! & 2)), 'body packet fields');
    ok(!!(d0 && d0.type === (b0.virus ? 2 : 0) && (b0.virus || d0.name === b0.name)), 'body type / name');
    ok(full.cells.filter((c) => c.type === 1).length === 2000, 'food cells in the main update');
    B.step(w1);
    const tick = decodeUpdate(B.encodeUpdate(w1, 0, false), true);
    ok(tick.removed.length === w1.removedFood.length && tick.removed.length > 0, 'removed food in a tick');
    ok(tick.cells.filter((c) => c.type === 1).length === w1.addedFood.length, 'new food in a tick');
    const unit = decodeUpdate(B.encodeUpdate(w1, 1, true), false);
    ok(unit.cells.length > 0 && unit.cells.every((c) => !(c.flags! & 0x80)), 'unit layout (no private-server flag)');
    ok(unit.cells.every((c) => c.x > -301), 'unit sees only its side');
    /* two units: each its own own cell and its side; every pellet is seen by the main socket */
    const w3 = B.createWorld(B.scene({ bodies: 200, food: 500, sockets: 3 }));
    ok(w3.own.length === 3 && w3.own.map((c) => c.id).join() === '1,2,3', 'two-unit scene own cells ' + w3.own.map((c) => c.id).join());
    const u2 = decodeUpdate(B.encodeUpdate(w3, 2, true), false);
    ok(u2.cells.length > 0 && u2.cells.every((c) => c.x < 301) && u2.cells.some((c) => c.id === 3), 'second unit sees its side and its own cell');
    ok(B.seenFood(w3, 3) === 500 && B.seenFood(w3, 1) === 500, 'unique pellets of a multibox scene');
    /* Full Map: pellets seen by two overlapping views count once, unseen ones not at all */
    const wf = B.createWorld(B.scene({ bodies: 50, food: 3000, layout: 'fullmap', sockets: 3, socketIds: true }));
    wf.views[1] = [-3000, -3000, 1000, 1000];
    wf.views[2] = [0, 0, 4000, 4000];
    const inV = (v: number[], c: BenchFood) => c.x >= v[0] && c.x <= v[2] && c.y >= v[1] && c.y <= v[3];
    const want = wf.food.filter((c) => inV(wf.views[0], c) || inV(wf.views[1], c) || inV(wf.views[2], c)).length;
    const sum = [0, 1, 2].reduce((a, u) => a + wf.food.filter((c) => inV(wf.views[u], c)).length, 0);
    ok(B.seenFood(wf, 3) === want && want > 0 && sum > want && want < wf.food.length, 'unique pellets of overlapping Full Map views ' + B.seenFood(wf, 3) + '/' + want + '/' + sum);
    const qk = B.matrix('quick');
    ok(qk.some((s) => s.layout === 'fullmap' && s.sockets! > 1), 'quick scenes lack a Full Map scene');
    ok(qk.some((s) => s.layout !== 'fullmap' && s.sockets! > 2), 'quick scenes lack a multibox scene with two units');
    /* statistics */
    const d = B.dist([5, 1, 4, 2, 3]);
    ok(d.p50 === 3 && d.max === 5 && d.mean === 3 && Math.abs(d.p95 - 4.8) < 1e-9, 'percentiles ' + JSON.stringify(d));
    let tm = 0;
    const sc = B.createScopes(() => tm, ['a', 'b']);
    const da = sc.b('a'); tm += 2; const db = sc.b('b'); tm += 3; sc.e(db); tm += 1; sc.e(da);
    ok(sc.acc[0] === 3 && sc.acc[1] === 3, 'scope self time ' + sc.acc[0] + '/' + sc.acc[1]);
    /* every timed function still exists in the client, on its owner (PERF-01): a renamed one would
     * only land in missingStages of a browser run */
    const core = _lmReadSource('ogario/ogario.v4.js'), spectSrc = _lmReadSource('ogario/spect.js');
    B.WRAPS.forEach((w) => ok(wrapDefined(w, core, spectSrc), 'the engine sources have no ' + w[0] + '.' + w[1] + ' (stage ' + w[2] + ')'));
    B.WRAPS.forEach((w) => ok(B.STAGES.indexOf(w[2]) >= 0, 'WRAPS stage ' + w[2] + ' is not in STAGES'));
    [['window', 'lmMbFrameHide', 'mb hide'], ['window', 'lmDlSync', 'dl sync'], ['Spect.prototype', 'handleMessage', 'tile packets'], ['Spect', '_lmTQRun', 'tile queue']]
        .forEach((x) => ok(B.WRAPS.some((w) => w.join() === x.join()), 'WRAPS lacks ' + x[0] + '.' + x[1] + ' (stage ' + x[2] + ')'));
    /* the check itself: a renamed name, or one on another owner, is not found */
    B.WRAPS.forEach((w) => ok(!wrapDefined([w[0], w[1] + 'Renamed', w[2]], core, spectSrc), 'the WRAPS check finds a renamed ' + w[0] + '.' + w[1] + 'Renamed'));
    ok(!wrapDefined(['legendmod', 'renderFrame', 'render'], core, spectSrc) && !wrapDefined(['window', 'handleMessage', 'packets'], core, spectSrc) &&
        !wrapDefined(['Spect', 'handleMessage', 'tile packets'], core, spectSrc) && !wrapDefined(['Spect.prototype', '_lmTQRun', 'tile queue'], core, spectSrc) &&
        !wrapDefined(['nowhere', 'renderFrame', 'render'], core, spectSrc), 'the WRAPS check finds a function on the wrong owner');
    ['grid', 'jelly physics', 'jelly move', 'rings/HUD pass'].forEach((m) => ok(core.indexOf("_lmScope.b('" + m + "')") >= 0, 'inline timing marker missing: ' + m));
    /* the gate */
    const meta: BenchMeta = { gpu: 'G', browser: '150.0.1', errors: [], calibrationMs: 100 };
    const r: BenchSceneResult = { name: 's', errors: 0, missingStages: [], renderMs: { p50: 10 }, frameMs: { p50: 4, p95: 20 }, glShare: 1, counts: { draws: 10, pointsSubmitted: 1000 }, world: { cells: 1001 } };
    const base: BenchRun = { meta, results: [r] };
    const mod = (f: (x: BenchSceneResult) => void): BenchRun => { const x = JSON.parse(JSON.stringify(r)) as BenchSceneResult; f(x); return { meta: Object.assign({}, meta), results: [x] }; };
    ok(gate(base, mod(() => { })).fail.length === 0, 'gate fails an identical run');
    ok(gate(base, mod((x) => { x.renderMs!.p50 = 15; })).fail.length === 0, 'gate fails a noisy run');
    ok(gate(base, mod((x) => { x.renderMs!.p50 = 40; })).fail.length === 1, 'gate passes a 4x slower render');
    const other = mod((x) => { x.renderMs!.p50 = 40; });
    other.meta.gpu = 'H';
    ok(gate(base, other).fail.length === 0 && gate(base, other).info.length >= 2, 'timings gated on another GPU');
    const busy = mod((x) => { x.renderMs!.p50 = 40; });
    busy.meta.calibrationMs = 200;
    ok(gate(base, busy).fail.length === 0 && gate(base, busy).info.some((m) => /busy/.test(m)), 'timings gated on a busy machine');
    const busyGpu = mod((x) => { x.renderMs!.p50 = 40; });
    base.meta.calibrationGpuMs = 10;
    busyGpu.meta.calibrationGpuMs = 30;
    ok(gate(base, busyGpu).fail.length === 0, 'timings gated while the GPU is busy');
    const busyCounts = mod((x) => { x.counts!.draws = 40; });
    busyCounts.meta.calibrationMs = 200;
    ok(gate(base, busyCounts).fail.length === 1, 'counts not gated on a busy machine');
    ok(gate(base, mod((x) => { x.counts!.pointsSubmitted = 600; })).fail.length === 1, 'gate passes lost jelly points');
    ok(gate(base, mod((x) => { x.counts!.draws = 40; })).fail.length === 1, 'gate passes 4x draw calls');
    ok(gate(base, mod((x) => { x.glShare = 0.5; })).fail.length === 1, 'gate passes more Canvas2D fallback');
    ok(gate(base, mod((x) => { x.missingStages = ['drawRender.drawFood']; })).fail.length === 1, 'gate passes a lost stage');
    /* long tasks and food observations */
    r.longTasks = { supported: true, count: 10, msPerSec: 100, max: 80 };
    r.foodObs = { observations: 9000, drawn: 3005, unique: 3000, extra: 5 };
    ok(gate(base, mod(() => { })).fail.length === 0, 'gate fails an identical run with long tasks and food');
    ok(gate(base, mod((x) => { x.longTasks!.max = 1200; })).fail.length === 1, 'gate passes a new 1.2 s long task');
    ok(gate(base, mod((x) => { x.longTasks!.msPerSec = 700; })).fail.length === 1, 'gate passes 7x long task time');
    ok(gate(base, mod((x) => { x.longTasks!.max = 250; })).fail.length === 0, 'gate fails a noisy long task');
    const offGpu = mod((x) => { x.longTasks!.max = 1200; });
    offGpu.meta.gpu = 'H';
    ok(gate(base, offGpu).fail.length === 0, 'long tasks gated on another GPU');
    ok(gate(base, mod((x) => { x.foodObs!.drawn = 3600; x.foodObs!.extra = 600; })).fail.length === 1, 'gate passes pellets drawn twice');
    ok(gate(base, mod((x) => { x.foodObs!.drawn = 2500; x.foodObs!.extra = -500; })).fail.length === 1, 'gate passes lost pellets');
    ok(gate(base, mod((x) => { x.foodObs!.drawn = 3030; x.foodObs!.extra = 30; })).fail.length === 0, 'gate fails a pellet or two of churn');
    ok(gate(base, mod((x) => { x.foodObs!.drawn = -1; })).fail.length === 1, 'gate passes a failed food draw list');
    const old = mod(() => { });
    delete base.results[0].longTasks; delete base.results[0].foodObs;
    ok(gate(base, old).fail.length === 0, 'gate fails against a baseline without the new counters');
    const sl = slim(Object.assign({}, old.results[0], { version: B.VERSION, backend: 'pixi', fps: 1, frameMs: { p50: 1, p95: 2, p99: 4 }, renderMs: { p50: 1, p95: 2, p99: 3 }, glShare: 1, whyCounts: { pixi: 10 }, counts: { draws: 1, uploadBytes: 400, bufferAllocBytes: 128 }, world: { cells: 1, food: 1 } }));
    ok(!!(sl.longTasks && sl.longTasks.max === 80 && sl.foodObs && sl.foodObs.extra === 5 && sl.frameMs!.p99 === 4 && sl.renderMs!.p99 === 3 && sl.backend === 'pixi' && sl.whyCounts && sl.whyCounts.pixi === 10 && sl.counts.uploadBytes === 400), 'baseline keeps p99, backend, whyCounts, uploadBytes, long tasks and food counters');
    /* GC ms/s and heap growth MB/s: over the limit flagged, within it passes, only on the same GPU and Chrome (lib/bench-gc.js) */
    fails.push(...benchGc.gcSelfCheck(gate, slim));
    /* WebGL2 buffer & RGBA8 texture byte accounting + schema/backend gating */
    const u32 = new Uint32Array(100);
    const dv = new DataView(new ArrayBuffer(100), 20, 60);
    const bufCases: Array<[string, unknown[], number | null]> = [
        ['bufferData', [0, u32, 0], 400],
        ['bufferData', [0, u32, 0, 20, 5], 20],
        ['bufferData', [0, u32, 0, 20, 0], 320],
        ['bufferSubData', [0, 10, u32, 20, 5], 20],
        ['bufferSubData', [0, 10, u32, 20], 320],
        ['bufferSubData', [0, 10, dv, 20, 5], 5],
        ['bufferData', [0, new ArrayBuffer(16), 0], 16],
        ['bufferData', [0, 128, 0], 0],
        ['bufferSubData', [0, 0, u32, 99, 2], null],
        ['bufferSubData', [0, 0, u32, -1, 0], null]
    ];
    bufCases.forEach(([k, args, wantBytes]) => ok(B.bufferPayloadBytes(k, args) === wantBytes, 'buffer byte range ' + k + ' len=' + args.length + ' -> ' + B.bufferPayloadBytes(k, args)));
    const imgEl = { naturalWidth: 64, naturalHeight: 32, width: 16, height: 16 };
    const vidEl = { videoWidth: 128, videoHeight: 64, width: 10, height: 10 };
    const texCases: Array<[string, unknown[], number | null]> = [
        ['texImage2D', [0, 0, 0x1908, 0x1908, 0x1401, imgEl], 64 * 32 * 4],
        ['texImage2D', [0, 0, 0x1908, 0x1908, 0x1401, vidEl], 128 * 64 * 4],
        ['texImage2D', [0, 0, 0x1908, 16, 8, 0, 0x1908, 0x1401, null], 0],
        ['texSubImage2D', [0, 0, 4, 8, 10, 20, 0x1908, 0x1401, { width: 512, height: 512 }], 10 * 20 * 4],
        ['texImage3D', [0, 0, 0x1908, 16, 16, 3, 0, 0x1908, 0x1401, new Uint8Array(3072)], 16 * 16 * 3 * 4],
        ['texSubImage2D', [0, 0, 0, 0, 8, 8, 0x1907, 0x1401, new Uint8Array(192)], null],
        ['texSubImage2D', [0, 0, 0, 0, 8, 8, 0x1908, 0x1401, 64], 0]
    ];
    texCases.forEach(([k, args, wantBytes]) => ok(B.rgba8TexturePayload(k, args) === wantBytes, 'texture byte accounting ' + k + ' -> ' + B.rgba8TexturePayload(k, args)));
    ok(B.STAGES.indexOf('pixi present') >= 0 && B.WRAPS.some((w) => w[1] === '_lmPixiPresent' && w[2] === 'pixi present'), 'bench includes pixi present stage and wrap');
    const diffBe = mod((x) => { x.renderMs!.p50 = 40; }); diffBe.meta.backend = 'pixi'; diffBe.meta.version = B.VERSION;
    const baseBe: BenchRun = { meta: Object.assign({}, meta, { backend: 'webgl2', version: B.VERSION }), results: [r] };
    ok(gate(baseBe, diffBe).fail.length === 0 && gate(baseBe, diffBe).info.some((m) => /backend/.test(m)), 'timings not gated across different backends');
    const diffVer = mod((x) => { x.renderMs!.p50 = 40; }); diffVer.meta.backend = 'webgl2'; diffVer.meta.version = B.VERSION + 1;
    ok(gate(baseBe, diffVer).fail.length === 0, 'timings not gated across different schema versions');
    /* isolated simulated installTiming behavior for render + pixi present inclusive frameRender */
    let scT = 0;
    const pSc = B.createScopes(() => scT, ['render', 'pixi present']);
    pSc.on = true;
    const d1 = pSc.b('render'); scT += 3; pSc.e(d1);
    const d2 = pSc.b('pixi present'); scT += 5; pSc.e(d2);
    ok(pSc.acc[0] === 3 && pSc.acc[1] === 5 && (pSc.acc[0] + pSc.acc[1]) === 8, 'pixi present sibling timing adds to 8 ms without double count');
    ok(B.detectBackend({ _lmPixi: null, gl: null }) === 'canvas2d', 'detectBackend reports canvas2d when no PixiJS backend draws (the Canvas2D painters alone)');
    ok(B.matrix('quick').some((s) => s.name === COMPARE_DEFAULTS[2]), 'compare default fullmap scene resolves under quick preset');
    /* B2: compareSummary validity, % delta vs the first backend, 5% tie tolerance, backend mismatch */
    const mkBe = (be: string, q: string, p95: number, rp50: number, fps: number): BenchRun => ({
        meta: { version: B.VERSION, backend: be, gpu: 'G', browser: '150.0.1', canvas: '1600x900', dpr: 1, vsync: false, errors: [], query: q },
        results: [{ name: 'b100-f2000-s1', errors: 0, missingStages: [], backend: be, fps, frameMs: { p50: 4, p95, p99: p95 + 2 }, renderMs: { p50: rp50, p95: rp50 + 1 }, glShare: be === 'canvas2d' ? 0 : 1, world: { cells: 100 }, counts: { draws: be === 'canvas2d' ? 0 : 12, uploadBytes: 1024 }, heapMB: { after: 50 }, longTasks: { msPerSec: 0, max: 0 }, present: { presentFailures: 0 } }]
    });
    const cmpOk = compareSummary({
        'pixi-canvas': mkBe('pixi-canvas', 'renderer=pixi-canvas', 20, 10, 100),
        pixi: mkBe('pixi', 'renderer=pixi', 15, 8, 120),
        canvas: mkBe('pixi-canvas', 'renderer=canvas', 40, 25, 50)
    }, { backends: ['pixi-canvas', 'pixi', 'canvas'], label: 't' });
    ok(cmpOk.meta.comparable && cmpOk.scenes[0].winners.join(',') === 'pixi' &&
        cmpOk.scenes[0].rows.pixi.deltaFrameP95Pct === -25 && cmpOk.scenes[0].rows.canvas.status === 'VALID',
    'compareSummary ranks valid backends and computes % deltas');
    const cmpBad = compareSummary({
        canvas: mkBe('pixi-canvas', 'renderer=canvas', 20, 10, 100),
        pixi: mkBe('webgl2', 'renderer=pixi', 10, 5, 140)
    }, { backends: ['canvas', 'pixi'], label: 'bad' });
    ok(!cmpBad.scenes[0].rows.pixi.valid && /backend=webgl2!=expected:pixi/.test(cmpBad.scenes[0].rows.pixi.status), 'compareSummary rejects fallback run claiming wrong backend');
    /* #74 R: ?renderer=webgl is PixiJS WebGL2; the custom WebGL renderer drawing it is a fallback */
    const cmpAlias = compareSummary({
        webgl: mkBe('pixi', 'renderer=webgl', 15, 8, 120),
        canvas: mkBe('pixi-canvas', 'renderer=canvas', 40, 25, 50)
    }, { backends: ['webgl', 'canvas'], label: 'alias' });
    const cmpLegacy = compareSummary({ webgl: mkBe('webgl2', 'renderer=webgl', 20, 10, 100) }, { backends: ['webgl'], label: 'legacy' });
    ok(EXPECTED_BACKEND.webgl === 'pixi' && cmpAlias.scenes[0].rows.webgl.valid && !cmpLegacy.scenes[0].rows.webgl.valid &&
        /backend=webgl2!=expected:pixi/.test(cmpLegacy.scenes[0].rows.webgl.status), 'compareSummary: webgl is an alias of PixiJS WebGL2, a custom WebGL run is invalid');
    const cmpCv = compareSummary({ canvas: mkBe('canvas2d', 'renderer=canvas', 40, 25, 50) }, { backends: ['canvas'], label: 'cv' });
    ok(EXPECTED_BACKEND.canvas === 'pixi-canvas' && cmpAlias.scenes[0].rows.canvas.valid && !cmpCv.scenes[0].rows.canvas.valid &&
        /backend=canvas2d!=expected:pixi-canvas/.test(cmpCv.scenes[0].rows.canvas.status), 'compareSummary: canvas is an alias of the PixiJS canvas backend, a run of the Canvas2D painters alone is invalid');
    /* B1: 'no WebGL' or '?' must never count as comparable GPU identity across runs */
    ok(!sameMachine({ gpu: 'no WebGL', browser: '150.0' }, { gpu: 'no WebGL', browser: '150.0' }), 'sameMachine treats no-WebGL GPUs as incomparable');
    const noGpuA = mkBe('canvas2d', 'renderer=canvas', 40, 25, 50); noGpuA.meta.gpu = 'no WebGL';
    const noGpuB = mkBe('canvas2d', 'renderer=canvas', 42, 26, 48); noGpuB.meta.gpu = 'no WebGL';
    ok(!compareSummary({ canvasA: noGpuA, canvasB: noGpuB }, { backends: ['canvasA', 'canvasB'], label: 'nogpu' }).meta.comparable, 'compareSummary marks no-WebGL runs as incomparable');
    /* V2: benchmark identity of the PixiJS backends (renderer.name) */
    const pxDr = (name: string, extra?: Record<string, unknown>) => Object.assign({ _lmPixiActive: () => true, _lmPixi: { renderer: { name } }, gl: null }, extra || {});
    ok(B.detectBackend(pxDr('webgl')) === 'pixi', 'detectBackend: PixiJS WebGL2 is pixi');
    ok(B.detectBackend(pxDr('webgpu')) === 'pixi-webgpu', 'detectBackend: PixiJS WebGPU is pixi-webgpu');
    ok(B.detectBackend(pxDr('canvas')) === 'pixi-canvas', 'detectBackend: PixiJS canvas is pixi-canvas');
    ok(B.detectBackend(pxDr('webgl', { _lmPixiActive: () => false })) === 'canvas2d', 'detectBackend: an inactive PixiJS without a WebGL context is canvas2d (the Canvas2D painters)');
    ok(B.detectBackend({ _lmPixiActive: () => true, _lmPixi: { backend: 'webgpu' }, gl: null }) === 'pixi-webgpu', 'detectBackend falls back to P.backend');
    ok(B.detectBackend(pxDr('webgpu', { _lmPixiActive: () => false, gl: { isContextLost: () => false } })) === 'canvas2d', 'detectBackend: an inactive PixiJS is not the backend (a drawRender.gl left by an addon is not a renderer, #74 R)');
    ok(EXPECTED_BACKEND['pixi-webgpu'] === 'pixi-webgpu' && EXPECTED_BACKEND['pixi-canvas'] === 'pixi-canvas', 'EXPECTED_BACKEND knows pixi-webgpu and pixi-canvas');
    const cmpGpu = compareSummary({ pixi: mkBe('pixi', 'renderer=pixi', 15, 8, 120), 'pixi-webgpu': mkBe('pixi', 'renderer=pixi-webgpu', 12, 6, 150) }, { backends: ['pixi', 'pixi-webgpu'], label: 'gpu' });
    ok(!cmpGpu.scenes[0].rows['pixi-webgpu'].valid && /expected:pixi-webgpu/.test(cmpGpu.scenes[0].rows['pixi-webgpu'].status), 'compareSummary rejects a WebGPU run that fell back to PixiJS WebGL');
    /* WebGPU byte accounting (queue.writeBuffer / writeTexture / copyExternalImageToTexture) */
    const f32 = new Float32Array(64);
    const wbCases: Array<[unknown[], number | null]> = [
        [[0, 0, f32], 256], [[0, 0, f32, 8], 224], [[0, 0, f32, 8, 4], 16], [[0, 0, new ArrayBuffer(40), 8, 16], 16],
        [[0, 0, new DataView(new ArrayBuffer(32), 4, 20)], 20], [[0, 0, f32, 60, 8], null], [[0, 0, f32, -1], null], [[0, 0, 64], null]
    ];
    wbCases.forEach(([args, want]) => ok(B.gpuWriteBufferBytes(args) === want, 'writeBuffer bytes ' + JSON.stringify(args.slice(3)) + ' -> ' + B.gpuWriteBufferBytes(args)));
    ok(B.gpuTextureBytes('rgba8unorm', [16, 8]) === 512 && B.gpuTextureBytes('bgra8unorm', { width: 4, height: 4, depthOrArrayLayers: 3 }) === 192 &&
        B.gpuTextureBytes('r8unorm', [10]) === 10 && B.gpuTextureBytes('rgba16float', [2, 2]) === 32, 'WebGPU texture bytes per format and extent');
    ok(B.gpuTextureBytes('bc1-rgba-unorm', [16, 16]) === null && B.gpuTextureBytes('rgba8unorm', [1.5, 2]) === null && B.gpuTextureBytes(undefined, [4, 4]) === null, 'WebGPU texture bytes unknown for compressed or bad sizes');
    /* the WebGPU twin of instrumentGL on a stand-in device: draws, uploads, submits, allocations, copies */
    const calls: string[] = [];
    const pass = { draw: (n: number) => calls.push('draw' + n), drawIndexed: (n: number) => calls.push('drawIndexed' + n), drawIndirect: () => calls.push('drawIndirect') };
    const enc = { beginRenderPass: () => pass, copyTextureToTexture: () => calls.push('copy'), finish: () => 'cmd' };
    const queue = { writeBuffer: () => calls.push('wb'), writeTexture: () => calls.push('wt'), copyExternalImageToTexture: () => calls.push('cx'), submit: () => calls.push('submit') };
    const dev = { queue, createBuffer: () => ({}), createCommandEncoder: () => enc };
    const gst: Record<string, number> = { draws: 0, vertices: 0, instances: 0, uploadBytes: 0, bufferAllocBytes: 0, unknownUploadRanges: 0, unknownTexUploads: 0, copyTexPixels: 0, uploads: 0, uploadMs: 0, submits: 0 };
    const unGpu = B.instrumentGPU(dev, gst);
    dev.createBuffer.call(dev);
    (dev.createBuffer as (d: unknown) => unknown)({ size: 4096 });
    const e1 = (dev.createCommandEncoder as () => typeof enc)();
    const p1 = e1.beginRenderPass();
    p1.draw(6); (p1.draw as (n: number, i: number) => number)(6, 100); p1.drawIndexed(12); p1.drawIndirect();
    (e1.copyTextureToTexture as (a: unknown, b: unknown, c: unknown) => number)({}, {}, [8, 4]);
    (queue.writeBuffer as (...a: unknown[]) => number)({}, 0, new Float32Array(16), 4);
    (queue.writeTexture as (...a: unknown[]) => number)({ texture: { format: 'rgba8unorm' } }, new Uint8Array(64), {}, [4, 4]);
    (queue.writeTexture as (...a: unknown[]) => number)({ texture: { format: 'astc-4x4-unorm' } }, new Uint8Array(16), {}, [4, 4]);
    (queue.copyExternalImageToTexture as (...a: unknown[]) => number)({}, { texture: { format: 'bgra8unorm' } }, { width: 10, height: 10 });
    queue.submit();
    unGpu();
    queue.submit(); queue.writeBuffer(); (dev.createCommandEncoder as () => typeof enc)().beginRenderPass().draw(3);
    ok(gst.draws === 4 && gst.vertices === 6 + 600 + 12 && gst.instances === 100 && gst.submits === 1, 'instrumentGPU draws ' + gst.draws + ', vertices ' + gst.vertices + ', instances ' + gst.instances + ', submits ' + gst.submits);
    ok(gst.uploadBytes === 48 + 64 + 400 && gst.unknownTexUploads === 1 && gst.uploads === 4 && gst.bufferAllocBytes === 4096 && gst.copyTexPixels === 32, 'instrumentGPU uploads ' + JSON.stringify(gst));
    ok(calls.join() === 'draw6,draw6,drawIndexed12,drawIndirect,copy,wb,wt,wt,cx,submit,submit,wb,draw3', 'instrumentGPU calls through to the device and lets go: ' + calls.join());
    ok(!Object.prototype.hasOwnProperty.call(queue, 'nothing') && typeof queue.submit === 'function' && dev.createCommandEncoder() === enc, 'instrumentGPU restores the device');
    /* n/a counts: not compared as 0, shown as n/a */
    const naBase: BenchRun = { meta: Object.assign({}, meta, { backend: 'pixi-webgpu', version: B.VERSION }), results: [Object.assign({}, r, { counts: { draws: null, pointsSubmitted: 1000 } })] };
    const naCur = mod((x) => { x.counts!.draws = 400; }); naCur.meta.backend = 'pixi-webgpu'; naCur.meta.version = B.VERSION;
    ok(gate(naBase, naCur).fail.length === 0, 'gate compares no draw count the baseline could not measure');
    const naRun = mkBe('pixi-webgpu', 'renderer=pixi-webgpu', 12, 6, 150);
    naRun.results[0].counts = { draws: null, uploadBytes: null, gpuMs: null };
    const cmpNa = compareSummary({ 'pixi-webgpu': naRun }, { backends: ['pixi-webgpu'], label: 'na' });
    ok(cmpNa.scenes[0].rows['pixi-webgpu'].draws === null && /\| n\/a \/ n\/a \| n\/a \|/.test(cmpNa.md), 'compareSummary shows unmeasured counts as n/a, not 0');
    /* adapters: different WebGPU adapters are not the same machine */
    const adA = { vendor: 'intel', architecture: 'gen-12lp', device: '', description: '' }, adB = { vendor: 'nvidia', architecture: 'ampere', device: '', description: '' };
    ok(!sameMachine(Object.assign({}, meta, { adapter: adA }), Object.assign({}, meta, { adapter: adB })) && sameMachine(Object.assign({}, meta, { adapter: adA }), Object.assign({}, meta, { adapter: adA })), 'sameMachine keys WebGPU adapters');
    const gA = mkBe('pixi-webgpu', 'renderer=pixi-webgpu', 12, 6, 150); gA.meta.adapter = adA;
    const gB = mkBe('pixi-webgpu', 'renderer=pixi-webgpu', 12, 6, 150); gB.meta.adapter = adB;
    ok(!compareSummary({ a: gA, b: gB }, { backends: ['a', 'b'], label: 'ad' }).meta.comparable, 'compareSummary marks runs on two adapters incomparable');
    const aaOn = mkBe('pixi', 'renderer=pixi', 15, 8, 120), aaOff = mkBe('pixi-webgpu', 'renderer=pixi-webgpu', 12, 6, 150), aaCv = mkBe('pixi-canvas', 'renderer=canvas', 20, 9, 90);
    aaOn.meta.aa = { asked: true, got: true }; aaOff.meta.aa = { asked: false, got: null }; aaCv.meta.aa = null;
    ok(!compareSummary({ pixi: aaOn, 'pixi-webgpu': aaOff }, { backends: ['pixi', 'pixi-webgpu'], label: 'aa' }).meta.comparable, 'compareSummary marks runs with different anti-aliasing incomparable');
    aaOff.meta.aa = { asked: true, got: null };
    const cmpAa = compareSummary({ pixi: aaOn, 'pixi-webgpu': aaOff, canvas: aaCv }, { backends: ['pixi', 'pixi-webgpu', 'canvas'], label: 'aa2' });
    ok(cmpAa.meta.comparable && /anti-aliasing: pixi on, pixi-webgpu on, canvas n\/a/.test(cmpAa.md), 'compareSummary: the same anti-aliasing (Canvas2D none) is comparable and listed');
    /* #74 PX-05: the PixiJS fallback and bridge counters (lib/bench-scene.js) and their report */
    {
        const slot = (cw: number, ch: number, o: Partial<PixiSlotView>): PixiSlotView => Object.assign({ cw, ch, canvas: {}, src: {} }, o);
        const fr = B.pixiSlotFrame([
            slot(128, 64, { used: true, lastF: 5, paintF: 5, nativeBodyF: -1 }),     /* painted: uploaded */
            slot(1664, 960, { used: true, lastF: 5, paintF: 5, nativeBodyF: 7 }),    /* full screen, a native body's placeholder: not uploaded */
            slot(64, 64, { used: true, lastF: 5, paintF: -1 }),                       /* reserved, never acquired: not uploaded */
            slot(64, 128, { used: false, lastF: 3, paintF: 3 }),                      /* an older frame's: backing only */
            null
        ], 5, 7, 1600, 900);
        ok(fr.reserved === 3 && fr.pool === 5 && fr.backingPx === 8192 + 1664 * 960 + 4096 + 8192 && fr.fullScreen === 1 && fr.uploads === 1 && fr.uploadPx === 8192,
            'pixiSlotFrame: reserved, pool, backing, full-screen and uploaded slots as _lmPixiSlotsSync syncs them ' + JSON.stringify(fr));
        const P: PixiCounterState = { inkN: 10, ink: 2, inkOff: 1, fxMiss: 3, fxMissBy: { 'tainted image': 1 } };
        const snap = B.pixiCounterSnap(P);
        Object.assign(P, { inkN: 40, ink: 5, inkOff: 4, fxMiss: 7, fxMissBy: { 'tainted image': 3, 'clip path': 2 } });
        const acc = Object.assign(B.pixiCounterAcc(), { slotFrames: 80, slots: 160, slotsMax: 4, slotPool: 5, slotBackingPx: 2e6, slotBytes: 16e6, fullScreen: 1, slotUploads: 120, slotUploadPx: 3e6, slotUploadFrames: 50, bridgeFrames: 25, bridgePx: 25 * 1440000 });
        const pc = B.pixiCounters(snap, P, acc, 100)!;
        ok(!!pc && pc.frames === 100 && pc.ink === 33 && pc.inkOff === 3 && pc.fxMiss === 4 && JSON.stringify(pc.fxMissBy) === '{"tainted image":2,"clip path":2}' && pc.slotUploads === 120 && pc.bridgePx === 36e6,
            'pixiCounters: the interval\'s ink, off-screen ink, misses and their reasons ' + JSON.stringify(pc));
        ok(B.pixiCounters(snap, { inkN: 5, fxMiss: 1 }, B.pixiCounterAcc(), 10)!.ink === 5 && B.pixiCounters(snap, null, acc, 10) === null,
            'pixiCounters: a PixiJS state made again counts from 0; without one: null');
        const sh = pixiShares(pc);
        ok(sh.slotsPerFrame === 1.6 && sh.slotUploadSharePct === 50 && sh.slotUploadMPxPerFrame === 0.03 && sh.bridgeSharePct === 25 && sh.bridgeMPxPerFrame === 0.36 && sh.slotMB === 15.26 && sh.slotBackingMPx === 2,
            'pixiShares: per present and shares ' + JSON.stringify(sh));
        ok(/bridge uploads 25 \(25% of presents, 0\.36 MPx\/present\)/.test(pixiLine(pc)) && /fxMiss 4 \(clip path 2, tainted image 2\)/.test(pixiLine(pc)), 'pixiLine: ' + pixiLine(pc));
        const pxRun = mkBe('pixi', 'renderer=pixi', 15, 8, 120);
        pxRun.results[0].pixi = pc;
        const cmpPx = compareSummary({ canvas: mkBe('pixi-canvas', 'renderer=canvas', 20, 10, 100), pixi: pxRun }, { backends: ['canvas', 'pixi'], label: 'px' });
        ok(!!cmpPx.scenes[0].rows.pixi.pixi && cmpPx.scenes[0].rows.canvas.pixi === null && /## PixiJS fallback and bridge counters/.test(cmpPx.md) &&
            /\| b100-f2000-s1 \| pixi \| 100 \| 1\.6 \(4\) \| 5 \/ 2 \/ 15\.26 \| 1 \| 120 \(50%\) \| 0\.03 \| 25 \(25%\) \| 0\.36 \| 33 \(3\) \| 4 \(clip path 2, tainted image 2\) \|/.test(cmpPx.md) &&
            !/## PixiJS fallback/.test(cmpOk.md), 'compareSummary lists the PixiJS counters of the Pixi runs only');
        /* the engine code the counters mirror is still there */
        const rd = (f: string) => fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render', f), 'utf8');
        const cells = rd('render-pixi-cells.ts'), init = rd('render-pixi-init.ts'), ov = rd('render-2d-pixi-path.ts');
        ['if (S.lastF === f && S.paintF === f) {', 'if (S.nativeBodyF === frame) {', 'S.src.update();', 'P.slotBytes = bytes;'].forEach((m) => ok(cells.indexOf(m) >= 0, 'render-pixi-cells.ts _lmPixiSlotsSync lacks ' + m + ' (bench pixiSlotFrame mirrors it)'));
        ['_lmPixiBridgeSync(B) {', 'if (inked) this._lmPixiBridgeSync(P.bridge!);', 'P.inkN = (P.inkN || 0) + (P.ink || 0);', 'P.inkOff = (P.inkOff || 0) + 1;'].forEach((m) => ok(init.indexOf(m) >= 0, 'render-pixi-init.ts lacks ' + m + ' (bench PixiJS counters read it)'));
        ok(ov.indexOf('if (by) by[why] = (by[why] || 0) + 1;') >= 0, 'render-2d-pixi-path.ts no longer counts P.fxMissBy reasons (bench PixiJS counters read it)');
    }
    ok(!sameMachine(Object.assign({}, meta, { canvas: '1600x900', dpr: 1 }), Object.assign({}, meta, { canvas: '915x412', dpr: 2 })), 'sameMachine keys canvas and DPR');
    /* B1: a missing scene, fewer sockets, failed presents or a mid-run fallback are never a pass */
    const twoBase: BenchRun = { meta, results: [r, Object.assign({}, r, { name: 's2' })] };
    ok(gate(twoBase, mod(() => { })).fail.some((m) => /s2: scene missing/.test(m)), 'gate fails a scene missing from the run');
    ok(gate(base, mod((x) => { x.sockets = { requested: 16, actual: 3 }; })).fail.some((m) => /workload mismatch/.test(m)), 'gate fails fewer sockets than the scene asks for');
    ok(gate(base, mod((x) => { x.present = { presentFailures: 2 }; })).fail.length === 1, 'gate fails failed presents');
    const otherBe = mod((x) => { x.backend = 'canvas2d'; x.glShare = 0; x.counts!.draws = 400; }); otherBe.meta.backend = 'canvas2d';
    ok(!gate(baseBe, otherBe).fail.some((m) => /GL draws|WebGL frames/.test(m)) && gate(baseBe, otherBe).info.some((m) => /WebGL frames.*not gated/.test(m)), 'gate: backend counts of another backend are information, not failures');
    const mixed = mod((x) => { x.backend = 'webgl2'; }); mixed.meta.backend = 'pixi';
    ok(gate(base, mixed).fail.some((m) => /mixed fallback/.test(m)), 'gate fails a scene that fell back to another backend');
    const sockRun = mkBe('pixi', 'renderer=pixi', 15, 8, 120); sockRun.results[0].sockets = { requested: 16, actual: 1 };
    ok(/sockets:1\/16/.test(compareSummary({ canvas: mkBe('pixi-canvas', 'renderer=canvas', 20, 10, 100), pixi: sockRun }, { backends: ['canvas', 'pixi'], label: 'so' }).scenes[0].rows.pixi.status), 'compareSummary marks fewer sockets invalid');
    /* Chrome flags and repeats of the driver (lib/bench-client.js) */
    const cl = require('./lib/bench-client.js') as typeof BenchClientMod;
    ok(cl.queryBackend('renderer=pixi-webgpu') === 'pixi-webgpu' && cl.queryBackend('a=1&renderer=canvas') === 'pixi-canvas' && cl.queryBackend('') === 'pixi' && cl.queryBackend('renderer=webgl') === 'pixi' && cl.queryBackend('renderer=pixi') === 'pixi' && cl.queryBackend('renderer=webgpu') === 'pixi-webgpu', 'queryBackend names the backend a query asks for');
    ok(cl.webgpuFlags(false, 'linux').length === 0 && cl.webgpuFlags(cl.wantsWebGPU('renderer=pixi', false), 'win32').length === 0, 'no WebGPU Chrome flags unless WebGPU is wanted');
    ok(cl.webgpuFlags(cl.wantsWebGPU('renderer=pixi-webgpu', false), 'win32').join() === '--enable-unsafe-webgpu' && cl.wantsWebGPU('renderer=webgpu', false) &&
        cl.webgpuFlags(cl.wantsWebGPU('', true), 'linux').join() === '--enable-unsafe-webgpu,--enable-features=Vulkan,--use-angle=vulkan', 'WebGPU Chrome flags (Vulkan on Linux)');
    ok(cl.gpuFlags(false).length === 0 && cl.gpuFlags(true).join() === '--force_high_performance_gpu', '--high-performance-gpu: Chrome on the discrete GPU');
    {
        const store: Record<string, string> = { ogarioSettings: '{"glAntialias":true,"jellyPhisycs":false}' };
        const localStorage = { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = String(v); } };
        new Function('localStorage', cl.settingsScript({ glAntialias: false }))(localStorage);
        const merged = JSON.parse(store.ogarioSettings) as Record<string, unknown>;
        delete store.ogarioSettings;
        new Function('localStorage', cl.settingsScript({ glAntialias: false }))(localStorage);
        ok(merged.glAntialias === false && merged.jellyPhisycs === false && store.ogarioSettings === '{"glAntialias":false}', '--settings: merged into the stored settings before the page starts');
        ok(cl.aaText(null) === 'n/a (no GPU context)' && cl.aaText({ asked: false, got: null }) === 'off' && cl.aaText({ asked: true, got: false }) === 'on (browser gave off)', 'meta.aa in the report');
    }
    const pendingNever = new Promise<number>(() => { });
    const raced = await Promise.all([cl.within(pendingNever, 10), cl.within(Promise.resolve(7), 1000)]);
    ok(raced[0] === undefined && raced[1] === 7, 'a CDP call without an answer (the page screenshot on WebGPU) does not stop the run');
    const rep = (p50: number, be: string, fails: number) => ({ name: 's', fps: 1, frameMs: { p50: 1, p95: 2, p99: 3 }, renderMs: { p50, p95: p50 }, glShare: 1, packetMsPerSec: 0, world: { cells: 1, food: 1 }, heapMB: { after: null }, gpu: 'G', canvas: [1, 1], dpr: 1, frames: 10, backend: be, errors: 0, present: { presentFailures: fails } });
    const reps = [rep(1, 'pixi', 1), rep(5, 'pixi', 0), rep(9, 'pixi', 0), rep(2, 'webgl2', 0)];
    ok(cl.pickRepeat(reps) === reps[1] && !cl.repeatValid(reps[0], reps) && !cl.repeatValid(reps[3], reps) && cl.repeatValid(reps[2], reps), 'repeats: the median of the valid ones, a failed present or another backend not chosen');
    const cf = (fn: string, line: number) => ({ functionName: fn, url: 'https://www.legendmod.ml/LMexpress/a.js?v=1', lineNumber: line - 1 });
    const al = cl.topAllocations({ callFrame: cf('', 0), selfSize: 0, children: [{ callFrame: cf('f', 3), selfSize: 2048, children: [{ callFrame: cf('g', 9), selfSize: 1024 }, { callFrame: { functionName: 'random', url: '', lineNumber: -1 }, selfSize: 512 }] }, { callFrame: cf('f', 3), selfSize: 2048 }] }, 2, 5);
    ok(al.totalKBps === 2.8 && al.top.length === 3 && al.top[0].fn === 'f' && al.top[0].at === 'LMexpress/a.js:3' && al.top[0].kBps === 2 && al.top[1].fn === 'g' && al.top[1].kBps === 0.5 &&
        al.top[2].fn === 'random < f' && al.top[2].at === 'LMexpress/a.js:3' && al.top[2].kBps === 0.3 &&
        cl.topAllocations(null, 1, 5).totalKBps === 0, '--alloc-profile: kB/s in all and per function of a sampling heap profile, a built-in with its caller');
    /* issue 115 P01: revisions in ABAB order, environment meta, the live profiler rule, raw intervals, protocol scenes */
    {
        ok(pairOrder(0).join() === 'A,B' && pairOrder(1).join() === 'B,A' && pairOrder(2).join() === 'A,B' && pairOrder(3).join() === 'B,A', 'pairOrder: A first in even pairs, B first in odd ones');
        const revA = [mkBe('pixi', 'renderer=pixi', 20, 10, 100), mkBe('pixi', 'renderer=pixi', 20, 10, 100), mkBe('pixi', 'renderer=pixi', 25, 10, 100)];
        const mkRevB = () => [mkBe('pixi', 'renderer=pixi', 10, 5, 100), mkBe('pixi', 'renderer=pixi', 20, 10, 100), mkBe('pixi', 'renderer=pixi', 25, 20, 100)];
        const revB = mkRevB();
        const rv = revisionSummary(revA, revB, 'rev'), s0 = rv.scenes[0];
        ok(rv.meta.comparable && s0.validPairs === 3 && s0.pairCount === 3 && s0.frameP95Ratio === 0.794 && s0.renderP50Ratio === 1 &&
            s0.aFirstFrameP95Ratio === 0.707 && s0.bFirstFrameP95Ratio === 1 && s0.pairs.map((x) => x.order).join() === 'AB,BA,AB' &&
            /\| b100-f2000-s1 \| 3\/3 \| 0\.794 \| 1 \| 0\.707 \| 1 \|/.test(rv.md), 'revisionSummary: geometric mean of B/A over 3 pairs, A-first and B-first means ' + JSON.stringify(s0));
        const pfB = mkRevB();
        pfB[0].results[0].present = { presentFailures: 1 };
        const rvPf = revisionSummary(revA, pfB, 'pf').scenes[0];
        ok(rvPf.validPairs === 2 && rvPf.pairs.length === 3 && /^INVALID\(B:present-failures:1\)$/.test(rvPf.pairs[0].status) && rvPf.pairs[0].ratioFrameP95 === 0.5 && rvPf.frameP95Ratio === 1,
            'revisionSummary: a pair with a failed present is INVALID, still listed, out of the mean ' + JSON.stringify(rvPf));
        const gpuB = mkRevB();
        gpuB[1].meta.gpu = 'H';
        const rvGpu = revisionSummary(revA, gpuB, 'gpu');
        ok(!rvGpu.meta.comparable && rvGpu.scenes[0].pairs.every((x) => x.status === 'INCOMPARABLE') && rvGpu.scenes[0].validPairs === 0, 'revisionSummary: runs on another GPU are INCOMPARABLE');
        const cvB = [mkBe('pixi-canvas', 'renderer=canvas', 10, 5, 100)];
        const rvCv = revisionSummary([revA[0]], cvB, 'cv').scenes[0];
        ok(/^INVALID\(B:backend=pixi-canvas!=expected:pixi\)$/.test(rvCv.pairs[0].status) && rvCv.frameP95Ratio === null, 'revisionSummary: a B run on pixi-canvas against pixi A is INVALID');
        const rvMiss = revisionSummary(revA, revB.slice(0, 2), 'miss').scenes[0];
        ok(rvMiss.pairs[2].status === 'MISSING' && rvMiss.validPairs === 2, 'revisionSummary: a pair without its B run is MISSING');
        /* the live profiler: the bench _lmScope and the clientProfiler histograms never together */
        const prof = mod((x) => { x.profiler = { hud: true, net: false }; });
        ok(gate(base, prof).fail.some((m) => /live profiler on during the run \(hud true, net false\).*INVALID/.test(m)) && gate(base, mod((x) => { x.profiler = { hud: false, net: false }; })).fail.length === 0,
            'gate fails a scene measured with the live profiler on');
        const profRun = mkBe('pixi', 'renderer=pixi', 15, 8, 120); profRun.results[0].profiler = { hud: false, net: true };
        ok(/profiler-on/.test(compareSummary({ pixi: profRun }, { backends: ['pixi'], label: 'prof' }).scenes[0].rows.pixi.status), 'compareSummary marks a scene with the live profiler on invalid');
        ok(/^INVALID\(B:profiler-on\)$/.test(revisionSummary([revA[0]], [profRun], 'prof').scenes[0].pairs[0].status), 'revisionSummary marks a pair with the live profiler on invalid');
        /* environment meta is information: not part of the same-machine check */
        const envA = Object.assign({}, meta, { refreshHz: 60, cpu: { cores: 8, memoryGB: 8 }, pixi: { version: '8.23.0', renderer: 'webgl' } });
        const envB = Object.assign({}, meta, { refreshHz: null, cpu: { cores: 16, memoryGB: null }, pixi: { version: '8.24.0', renderer: 'canvas' } });
        ok(sameMachine(envA, envB) && sameMachine(meta, envA), 'sameMachine ignores refreshHz, cpu and pixi');
        /* raw RAF intervals never go into the baseline */
        const rawR = Object.assign({}, r, { version: B.VERSION, backend: 'pixi', frameMs: { p50: 1, p95: 2 }, renderMs: { p50: 1 }, rafIntervalsMs: [16.6, 16.7] });
        ok(!('rafIntervalsMs' in slim(rawR)), 'slim keeps no raw RAF intervals');
        /* the protocol scenes */
        const pr = B.matrix('protocol').map((s) => s.name);
        ok(pr.indexOf('b1000-f10000-s6') >= 0 && pr.indexOf('b150-f2000-s1-bots0.004') >= 0 && pr.indexOf('b400-f10000-s1-fullmap-ids') >= 0 && new Set(pr).size === pr.length &&
            B.matrix('quick').every((s) => pr.indexOf(s.name) >= 0), 'protocol preset: the quick scenes, Full Map single, 6 units and skin churn, unique: ' + pr.join());
        ok(B.matrix('quick').map((s) => s.name).join() === 'b100-f2000-s1,b1000-f10000-s1,b1000-f10000-s2,b500-f2000-s1-crowd,b1000-f10000-s3,b400-f10000-s16-fullmap-ids', 'the quick preset is unchanged');
        ok(B.createWorld(B.scene({ bodies: 50, food: 100, sockets: 6 })).own.length === 6, 'the 6-unit protocol scene has 6 own cells');
    }
    /* the driver's profiler state, validity and environment meta (lib/bench-client.js) */
    {
        const repP = Object.assign(rep(5, 'pixi', 0), { profiler: { hud: true, net: false } });
        const repsP = [rep(1, 'pixi', 0), repP, rep(9, 'pixi', 0)];
        ok(!cl.repeatValid(repP, repsP) && cl.repeatValid(repsP[0], repsP) && cl.pickRepeat(repsP) !== repP, 'repeats: a repeat with the live profiler on is not valid');
        ok(JSON.stringify(cl.profilerOf({ hud: false, net: false }, { hud: false, net: true })) === '{"hud":false,"net":true}' && cl.profilerOf(null, null) === null &&
            cl.parseProfiler(null) === null && JSON.stringify(cl.parseProfiler({ hud: 1, net: 0 })) === '{"hud":true,"net":false}', 'profiler state: on before or after the scene counts');
        const pState = (o: unknown) => cl.parseProfiler(JSON.parse(String(new Function('window', 'return ' + cl.PROF_EXPR)(o))));
        ok(pState({}) === null && JSON.stringify(pState({ clientProfiler: { isEnabled: () => true, netOn: false } })) === '{"hud":true,"net":false}', 'PROF_EXPR reads clientProfiler.isEnabled() and netOn');
        const em = cl.envMeta({ pixiVersion: '8.23.0', pixiRenderer: 'webgl', cores: 8, memoryGB: 0 });
        ok(JSON.stringify(em) === '{"pixi":{"version":"8.23.0","renderer":"webgl"},"cpu":{"cores":8,"memoryGB":null}}' && cl.envMeta(null).pixi.version === null, 'envMeta: PixiJS version and renderer, CPU threads and memory');
        const envOf = (w: Record<string, unknown>) => cl.envMeta(JSON.parse(String(new Function('window', 'PIXI', 'drawRender', 'navigator', 'return ' + cl.ENV_EXPR)(w, w.PIXI, w.drawRender, w.navigator))));
        ok(JSON.stringify(envOf({ PIXI: { VERSION: '8.23.0' }, drawRender: { _lmPixi: { renderer: { name: 'webgl' } } }, navigator: { hardwareConcurrency: 4, deviceMemory: 8 } })) === '{"pixi":{"version":"8.23.0","renderer":"webgl"},"cpu":{"cores":4,"memoryGB":8}}' &&
            JSON.stringify(envOf({ navigator: {} })) === '{"pixi":{"version":null,"renderer":null},"cpu":{"cores":null,"memoryGB":null}}', 'ENV_EXPR reads PIXI.VERSION, the PixiJS renderer name and navigator (missing: null)');
        ok(cl.MEASURE_LABELS.toLowerCase() === MEASURE_LABELS.toLowerCase() + '.', 'bench.js and lib/bench-client.js label the numbers the same way');
        ok(cl.displayText({ refreshHz: 144, vsync: true }) === '144 Hz (declared)' && /unknown \(headless, unthrottled\)/.test(cl.displayText({ vsync: false })) && /virtual vsync/.test(cl.displayText({ refreshHz: null, vsync: true })), 'display line: declared rate or unknown');
        const runMeta = { label: 'l', repo: 'r', head: 'h', version: B.VERSION, backend: 'pixi', query: null, browser: '150', gpu: 'G', canvas: '1x1', dpr: 1, scale: 1, warm: 1, measure: 1, repeat: 1, vsync: false, compare: null, setup: null, errors: [],
            date: '', calibrationMs: 1, calibrationGpuMs: 1, calibrationBeforeMs: 1, calibrationAfterMs: 1, adapter: null, settings: null, aa: null, refreshHz: null, pixi: em.pixi, cpu: em.cpu, profiler: { hud: true, net: false } };
        const sm = cl.summaryMd(runMeta, []);
        ok(/- display: unknown \(headless, unthrottled\)/.test(sm) && /- PixiJS 8\.23\.0 \(webgl\), CPU 8 threads \/ \? GB/.test(sm) && /live profiler: ON .*INVALID/.test(sm) && /RAF callback intervals/.test(sm), 'summaryMd: display, PixiJS/CPU, profiler and label lines');
    }
    if (fs.existsSync(BASELINE)) {
        try {
            const bl = readRun(BASELINE);
            const quick = B.matrix('quick').map((s) => s.name);
            ok(!!(bl.meta && bl.meta.gpu && Array.isArray(bl.results)), 'bench-baseline.json is not a baseline');
            quick.forEach((q) => ok(bl.results.some((x) => x.name === q), 'bench-baseline.json lacks the quick scene ' + q));
        } catch (e) { fails.push('bench-baseline.json: ' + (e as Error).message); }
    }
    if (fails.length) { console.log('bench self-check FAILED:\n  ' + fails.join('\n  ')); return 1; }
    console.log('bench self-check: ok (scenes, seeded world, packets, statistics, timed methods, gate, revisions ABAB, environment meta, live profiler rule). Browser run: --quick, --run, --compare-renderers or --compare-repos');
    return 0;
}

async function runCompare(argv: string[], client: typeof BenchClientMod): Promise<number> {
    const opt = (n: string, d: string | number) => { const i = argv.indexOf(n); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : String(d); };
    const has = (n: string) => argv.indexOf(n) >= 0;
    const baseLabel = opt('--label', 'compare-' + Date.now());
    let backends = opt('--backends', 'pixi,canvas').split(',').map((s) => s.trim()).filter(Boolean);
    const rot = Math.max(0, (+opt('--rotate', 0) | 0)) % Math.max(1, backends.length);
    if (rot) backends = backends.slice(rot).concat(backends.slice(0, rot));
    const pass: string[] = [];
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--compare-renderers') continue;
        if (a === '--backends' || a === '--rotate' || a === '--label' || a === '--query') { i++; continue; }
        pass.push(a);
    }
    if (!has('--preset') && !has('--scenes')) pass.push('--preset', 'quick', '--scenes', COMPARE_DEFAULTS.join(','));
    if (!has('--warm')) pass.push('--warm', String(QUICK.warm));
    if (!has('--measure')) pass.push('--measure', String(QUICK.measure));
    const runsByBackend: Record<string, BenchRun> = {};
    for (const be of backends) {
        const beArgs = pass.concat(['--query', 'renderer=' + be, '--label', baseLabel + '-' + be]);
        console.log('bench compare: running ' + be + '...');
        const rc = await client.main(beArgs);
        if (rc) return rc;
        runsByBackend[be] = readRun(outJson(baseLabel + '-' + be));
    }
    const cmp = compareSummary(runsByBackend, { backends, label: baseLabel });
    const outRoot = path.join(__dirname, 'out');
    fs.writeFileSync(path.join(outRoot, 'bench-' + baseLabel + '.json'), JSON.stringify({ meta: cmp.meta, scenes: cmp.scenes, notes: cmp.notes }, null, 1));
    fs.writeFileSync(path.join(outRoot, 'bench-' + baseLabel + '.md'), cmp.md);
    console.log('\n' + cmp.md);
    return 0;
}

/* --compare-repos A,B --pairs N: two checkouts in ABAB order with this checkout's harness
 * (lib/bench-client.js reads bench-scene.js beside itself, whatever --repo serves) */
async function runCompareRepos(argv: string[], client: typeof BenchClientMod): Promise<number> {
    const opt = (n: string, d: string | number) => { const i = argv.indexOf(n); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : String(d); };
    const has = (n: string) => argv.indexOf(n) >= 0;
    const dirs = opt('--compare-repos', '').split(',').map((s) => s.trim()).filter(Boolean).map((d) => path.resolve(d));
    if (dirs.length !== 2 || !dirs.every((d) => fs.existsSync(d) && fs.statSync(d).isDirectory())) {
        console.log('bench: --compare-repos needs two checkout directories: --compare-repos A,B [--pairs N] [--preset P | --scenes a,b] [run options]');
        return 1;
    }
    const pairs = Math.max(1, +opt('--pairs', 3) | 0);
    const baseLabel = opt('--label', 'revisions-' + Date.now());
    const pass: string[] = [];
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--run') continue;
        if (a === '--compare-repos' || a === '--pairs' || a === '--label' || a === '--repo') { i++; continue; }
        pass.push(a);
    }
    if (!has('--preset') && !has('--scenes')) pass.push('--preset', 'quick', '--scenes', COMPARE_DEFAULTS.join(','));
    if (!has('--warm')) pass.push('--warm', String(QUICK.warm));
    if (!has('--measure')) pass.push('--measure', String(QUICK.measure));
    const runs: Record<'A' | 'B', BenchRun[]> = { A: [], B: [] };
    for (let p = 0; p < pairs; p++) {
        for (const side of pairOrder(p)) {
            const dir = side === 'A' ? dirs[0] : dirs[1], lab = baseLabel + '-' + side + p;
            console.log('bench revisions: pair ' + (p + 1) + '/' + pairs + ', ' + side + ' (' + dir + ')...');
            const rc = await client.main(pass.concat(['--repo', dir, '--label', lab]));
            if (rc) return rc;
            runs[side][p] = readRun(outJson(lab));
        }
    }
    const sum = revisionSummary(runs.A, runs.B, baseLabel);
    fs.writeFileSync(outJson(baseLabel), JSON.stringify({ meta: sum.meta, scenes: sum.scenes, notes: sum.notes }, null, 1));
    fs.writeFileSync(path.join(__dirname, 'out', 'bench-' + baseLabel + '.md'), sum.md);
    console.log('\n' + sum.md);
    return 0;
}

async function main(argv: string[]): Promise<number> {
    const has = (n: string) => argv.indexOf(n) >= 0;
    if (!has('--quick') && !has('--run') && !has('--compare-renderers') && !has('--compare-repos')) return selfCheck();
    const client = require('./lib/bench-client.js') as typeof BenchClientMod;
    if (!client.findChrome()) { console.log('bench: Chrome not found (set CHROME_PATH): skipped'); return 0; }
    if (has('--compare-repos')) return runCompareRepos(argv, client);
    if (has('--compare-renderers')) return runCompare(argv, client);
    const args = argv.filter((a) => a !== '--quick' && a !== '--run' && a !== '--update-baseline');
    const label = (() => { const i = args.indexOf('--label'); return i >= 0 ? args[i + 1] : null; })() || (has('--quick') ? 'quick-' : 'run-') + Date.now();
    if (args.indexOf('--label') < 0) args.push('--label', label);
    if (has('--quick')) {
        if (args.indexOf('--preset') < 0) args.push('--preset', 'quick');
        if (args.indexOf('--warm') < 0) args.push('--warm', String(QUICK.warm));
        if (args.indexOf('--measure') < 0) args.push('--measure', String(QUICK.measure));
    }
    const code = await client.main(args);
    if (code) return code;
    const cur = readRun(outJson(label));
    /* measures the scenes once more; per scene the better run counts (lower render p50 + frame
     * p95): one stall of another program on the machine must not decide the result */
    const again = async (names: string[]) => {
        console.log('bench: measuring again: ' + names.join(', '));
        const args2 = args.slice();
        args2[args2.indexOf('--label') + 1] = label + '-again';
        args2.push('--scenes', names.join(','), '--no-capture');
        if (await client.main(args2)) return;
        const cur2 = readRun(outJson(label + '-again'));
        cur.results = cur.results.map((r) => {
            const r2 = cur2.results.find((x) => x.name === r.name);
            if (!r2) return r;
            /* both attempts stay in the result (attempts), with the one the gate judges marked */
            const better = r2.renderMs!.p50 + r2.frameMs!.p95! < r.renderMs!.p50 + r.frameMs!.p95! ? r2 : r;
            better.attempts = [r, r2].map((x) => ({ renderP50: x.renderMs!.p50, frameP95: x.frameMs!.p95, chosen: x === better }));
            return better;
        });
        cur.meta.errors = [...new Set((cur.meta.errors || []).concat(cur2.meta.errors || []))];
        for (const k of ['calibrationMs', 'calibrationGpuMs'] as const) {
            cur.meta[k] = Math.min(cur.meta[k] || Infinity, cur2.meta[k] || Infinity);
            if (!isFinite(cur.meta[k]!)) delete cur.meta[k];
        }
    };
    if (has('--update-baseline')) {
        await again(cur.results.map((r) => r.name));
        if (cur.meta.errors!.length) { console.log('bench: page errors, baseline not written: ' + cur.meta.errors!.slice(0, 5).join(' / ')); return 1; }
        const m = cur.meta;
        const bl = { meta: { version: m.version || B.VERSION, backend: m.backend || 'webgl2', gpu: m.gpu, browser: m.browser, head: m.head, date: m.date, canvas: m.canvas, dpr: m.dpr, vsync: !!m.vsync, adapter: m.adapter || null, warm: m.warm, measure: m.measure, calibrationMs: m.calibrationMs, calibrationGpuMs: m.calibrationGpuMs, errors: [] }, results: cur.results.map(slim) };
        fs.writeFileSync(BASELINE, JSON.stringify(bl, null, 1) + '\n');
        console.log('bench: baseline written to ' + BASELINE + ' (the better of two runs per scene)');
        return 0;
    }
    /* #74 PX-05: the PixiJS fallback and bridge counters of each scene (information) */
    const printPixi = () => cur.results.forEach((r) => { if (r.pixi) console.log('  pixi: ' + r.name + ': ' + pixiLine(r.pixi)); });
    if (!has('--quick')) { printPixi(); return 0; }
    if (!fs.existsSync(BASELINE)) { console.log('bench: no baseline (' + BASELINE + '); store one with --quick --update-baseline'); return 0; }
    const base = readRun(BASELINE);
    /* --scenes: only those scenes of the baseline are expected */
    const only = (() => { const i = args.indexOf('--scenes'); return i >= 0 && i + 1 < args.length ? args[i + 1].split(',') : null; })();
    if (only) base.results = base.results.filter((b) => only.indexOf(b.name) >= 0);
    let g = gate(base, cur);
    const failed = [...new Set(g.fail.map((x) => x.split(':')[0]).filter((n) => cur.results.some((r) => r.name === n)))];
    if (failed.length) {
        await again(failed);
        g = gate(base, cur);
    }
    cur.results.forEach((r) => { if (r.attempts) g.info.push(r.name + ': measured twice, render p50 / frame p95 ' + r.attempts.map((a) => a.renderP50 + ' / ' + a.frameP95 + (a.chosen ? ' (judged)' : '')).join(', ')); });
    printPixi();
    g.info.forEach((m) => console.log('  info: ' + m));
    g.fail.forEach((m) => console.log('  FAIL: ' + m));
    console.log('bench gate: ' + (g.fail.length ? 'FAILED (' + g.fail.length + ')' : 'PASS'));
    return g.fail.length ? 1 : 0;
}

const api = { gate, slim, decodeUpdate, compareSummary, sameMachine, pixiShares, pixiLine, EXPECTED_BACKEND, LIMITS, rowReasons, pairOrder, revisionSummary, readRun };
if (require.main === module) main(process.argv.slice(2)).then((c) => process.exit(c || 0), (e) => { console.error(e); process.exit(1); });
export = api;
