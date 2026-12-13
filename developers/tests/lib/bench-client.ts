/* Driver of the dense-world acceptance benchmark (developers/tests/lib/bench-scene.js) in
 * headless Chrome: loads play.html with every www.legendmod.ml request served from a checkout
 * (as smoke.js; nothing is sent to a game server by the scenes), runs the scenes through the
 * real client and writes
 *   developers/tests/out/bench-<label>.json   every number of every scene
 *   developers/tests/out/bench-<label>.md     a short summary table
 *   developers/tests/out/bench-<label>/       per scene: <scene>.png (deterministic world frame)
 *                                             and <scene>-page.png (the whole page)
 * Run as node developers/tests/lib/bench-client.js with these options:
 *   --preset quick|default|full|bots|protocol|teams|shadowzoom|spectate|legend3d   scene list (default: default; protocol: the scenes of the
 *                                 measurement protocol, developers/bench/README.md; teams: its 1p scenes in
 *                                 Teams with a pie redrawn every 2 s, #142; shadowzoom: its 1p scenes with classic
 *                                 cells, cell shadows and an easing zoom, #142; spectate: scenes the main connection
 *                                 spectates (-spec), #201; legend3d: close views (-z2.5) of skinned, named
 *                                 balls, Classic and Jelly, played and spectated, and the dense crowd, #222;
 *                                 3D Graphics on with --settings {"graphics3d":true})
 *   --scenes a,b                  only these scene names (from the preset)
 *   --repo DIR                    the checkout to serve (default: this one)
 *   --label NAME                  output name (default: date and time)
 *   --compare LABEL|FILE.json     a previous run: per-scene deltas and a pixel diff of the frames
 *   --warm MS / --measure MS      warm-up and measured time per scene (default 2000 / 4000)
 *   --repeat N                    measure every scene N times, report the median run by render p50 of the
 *                                 valid ones (no errors, no failed present, the usual backend, no live
 *                                 profiler); every repeat stays in the scene's repeats with its validity
 *                                 and CPU speed check
 *   --no-capture                  no screenshots
 *   --vsync                       keep Chrome's frame rate limit (default: unthrottled frames); headless,
 *                                 that is Chrome's virtual frame clock, not a display. Unthrottled frames also
 *                                 lose Chrome's GPU backpressure: the scenes pace them (lib/bench-scene.js
 *                                 gpuPacer, at most meta.gpuInFlight frames of GPU work unfinished), else a
 *                                 GPU-bound scene queues seconds of GPU work (a Windows GPU timeout, all
 *                                 WebGL contexts lost)
 *   --refresh-hz N                the display rate the run was made on (meta.refreshHz, declared, not
 *                                 measured); without it the report says display unknown
 *   --raw-intervals               keep every RAF callback interval of the measured window (ms) in the
 *                                 scene's rafIntervalsMs (and in each repeat's); never stored in a baseline
 * Every scene records the page's clientProfiler state before and after it (profiler: hud, net, gpu, the
 * capture epochs): the bench's own stage timing and the live profiler histograms never measure together,
 * so a repeat with the HUD, the role timing or a GPU capture (capturing or draining) on, a capture made
 * between the two reads (an epoch moved: between) or a state that could not be read (unavailable) is not
 * valid (timings INVALID; #229 PROF-A04). --profile runs are labelled meta.instrumented and refused by
 * --ab. meta also keeps PixiJS's
 * version and renderer, the CPU threads and device memory (information; not part of the same-machine
 * check).
 *   --profile                     also a CPU profile of each scene: the 25 functions with the most
 *                                 self time (sampling slows the scene down; numbers are for finding
 *                                 the hot spots, not for comparing runs)
 *   --alloc-profile               also the allocation of each scene's frozen world: after the measured
 *                                 run the packets stop (the scene keeps drawing the same world) and a
 *                                 CDP sampling heap profile (objects collected since included) runs for
 *                                 --measure ms: kB/s in all and per frame, and the 25 functions that
 *                                 allocate most (kB/s), in the scene's alloc
 * Every scene also gets gc (lib/bench-gc.js): after the measured run (and --eval / --profile, before
 * --alloc-profile), a separate live window of --measure ms traces V8's MinorGC / MajorGC (count and
 * ms, ms/s) between two forced collections whose settled heaps give heapGrowthMBps; with --repeat it
 * runs once per scene, on the reported row (scene-level, not per repeat).
 *   --no-gc                       no gc window (each scene is --measure ms shorter)
 *   --gc-dump FILE                append each scene's raw GC-named trace events to FILE (JSON lines)
 *   --query Q                     a query for play.html (for example renderer=pixi: the PixiJS renderer;
 *                                 renderer=pixi-webgpu or =webgpu also starts Chrome with WebGPU, as --webgpu)
 *   --webgpu                      Chrome with WebGPU (--enable-unsafe-webgpu; on Linux Vulkan too) and the
 *                                 adapter (adapter.info) asked for in meta.adapter; only when WebGPU is wanted
 *   --visible                     no scenes: a visible Chrome window plays the checkout (every www.legendmod.ml
 *                                 file served from --repo, real game servers) until the window is closed;
 *                                 its profile is kept between runs (os.tmpdir()/lm-visible-profile).
 *                                 PixiJS: node developers/tests/lib/bench-client.js --visible --query renderer=pixi
 *   --setup FILE                  an expression evaluated in the page once before the first scene
 *                                 (for example a setting changed through application.setSettings); its value
 *                                 is printed and stored in meta.setup
 *   --eval FILE                   an expression evaluated in the page after each scene's measurement
 *                                 (it may return a promise); its value is stored as the scene's extra
 *   --boot MS                     wait after the game started, before the first scene (default 5000)
 *   --disable-webgl               Chrome without WebGL (a device without it: the PixiJS canvas backend,
 *                                 #74 B6)
 *   --size WxH / --dpr N          window size in CSS pixels and device pixel ratio (default 1600x900 at 1;
 *                                 a phone in landscape: --size 915x412 --dpr 2)
 *   --settings JSON               game settings merged into the stored ones (localStorage ogarioSettings)
 *                                 before the page's scripts run, for settings read only at start: for
 *                                 example '{"glAntialias":false}', anti-aliasing off (fixed when the GPU
 *                                 context is made); the anti-aliasing the run had is in meta.aa
 *   --high-performance-gpu        Chrome on the high-performance GPU of a machine with two
 *                                 (--force_high_performance_gpu: WebGL and WebGPU on the discrete GPU)
 *   --ab 'A|B'                    #225 3G: an interleaved A/B of two settings objects (JSON, each merged over
 *                                 --settings), --rounds N rounds (default 3, at most 10) in the order A B, B A,
 *                                 A B, ... (drift falls on both), each a run of its own (a new Chrome, these
 *                                 options, no screenshots) labelled <label>-ab<i><A|B>; per scene and variant the
 *                                 median and spread (min, max) of FPS, frame p50 / p95 / p99 and render p50 of the
 *                                 valid runs, and the median delta B - A. Runs whose meta differs (backend, GPU,
 *                                 canvas, DPR, vsync, Chrome, PixiJS renderer) are INCOMPARABLE: no verdict (exit
 *                                 4). A requested backend the machine did not draw (no WebGPU adapter, no WebGL) is
 *                                 NOT RUN (exit 0, nothing compared). Writes bench-<label>-ab.json / .md
 * A scene whose --eval value is an lm-profile capture (clientProfiler.capture.snapshot()) with comparable false
 * is not valid (its keys in the row's incomparable; timings INVALID).
 * Needs Node 22+ and Chrome (CHROME_PATH, or the usual install locations). */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import os = require('os');
import path = require('path');
import offline = require('./offline');
import glbatch = require('../glbatch');
import benchGc = require('./bench-gc');
import type NopresenceMod = require('./nopresence');

interface BenchSceneSpec {
    name: string;
    bodies: number;
    food: number;
    sockets: number;
    jelly: boolean;
    labels: boolean;
    layout: string;
    sizeMul: number;
    seed: number;
    socketIds: boolean;
    bots: number;
    botSkins: boolean;
    teams?: boolean;
    shadowZoom?: boolean;
}
interface BenchStageStat {
    msPerFrame: number;
    calls: number;
}
/* null: not measurable on the run's backend (n/a, not 0) */
interface BenchCounts {
    uploadMs?: number | null;
    textRasters?: number | null;
    draws?: number | null;
    pointsSubmitted?: number | null;
    pointsIndexed?: number | null;
    gpuMs?: number | null;
    gpuDrainMs?: number | null;
}
interface BenchLongTasks {
    supported: boolean;
    count: number;
    msPerSec: number;
    max: number;
}
interface BenchResultRow {
    name: string;
    fps: number;
    frameMs: { p50: number; p95: number; p99: number };
    renderMs: { p50: number; p95: number };
    glShare: number;
    packetMsPerSec: number;
    stages?: Record<string, BenchStageStat>;
    counts?: BenchCounts;
    world: { cells: number; food: number };
    longTasks?: BenchLongTasks | null;
    foodObs?: { observations: number; drawn: number; unique: number } | null;
    heapMB: { after: number | null };
    gpu: string;
    canvas: number[];
    dpr: number;
    backend?: string;
    errors?: number;
    present?: { presentFailures?: number };
    extra?: unknown;
    extraHeap?: { beforeMB: number; afterMB: number };
    profile?: { fn: string; at: string; ms: number }[];
    alloc?: { secs: number; frames: number; totalKBps: number; perFrameKB: number; top: { fn: string; at: string; kBps: number }[] };
    /* V8 GC and settled heap growth of the live window after the measured run (lib/bench-gc.js) */
    gc?: ReturnType<typeof benchGc.gcSample> | null;
    /* the page's clientProfiler during the scene (null: no profiler in the page) */
    profiler?: ProfilerState | null;
    /* #225 3G: the --eval lm-profile capture said it is not comparable: its keys (the run is not valid) */
    incomparable?: string[] | null;
    /* --raw-intervals: every RAF callback interval of the measured window, ms */
    rafIntervalsMs?: number[] | undefined;
    repeats?: { fps: number; frameP50: number; frameP95: number; frameP99: number; renderP50: number; renderP95: number; glShare: number; samples: number; longTasks?: { count: number; msPerSec: number; max: number } | undefined; backend?: string | undefined; valid: boolean; calibrationMs?: number | undefined;
        profiler?: ProfilerState | null | undefined; rafIntervalsMs?: number[] | undefined }[];
    capture?: { file: string; gl: boolean; layers: string[]; world: unknown; backend: string; pixiFrames: number; gpuWaitMs?: number | undefined; requested: string; admitted: boolean };
    diff?: { sizeDiffers?: boolean; max: number; differingPct: number };
    frames: number;
}
interface BenchMeta {
    label: string;
    repo: string;
    head: string;
    version: number;
    backend: string;
    query: string | null;
    browser: string;
    gpu: string;
    canvas: string;
    dpr: number;
    scale: number;
    warm: number;
    measure: number;
    repeat: number;
    vsync: boolean;
    /* the frames of GPU work a scene may have in flight (lib/bench-scene.js gpuPacer; absent before it) */
    gpuInFlight?: number | undefined;
    compare: string | null;
    setup: unknown;
    errors: string[];
    date: string;
    calibrationMs: number;
    calibrationGpuMs: number;
    calibrationBeforeMs: number;
    calibrationAfterMs: number;
    adapter: AdapterIdentity | null;
    settings: Record<string, unknown> | null;
    aa: AaIdentity | null;
    /* information, not part of the same-machine check (older runs lack them): the display rate the
     * run declared (--refresh-hz; null: unknown), PixiJS's version and renderer, CPU threads and
     * device memory, and the live profiler of any scene (OR over the scenes) */
    refreshHz?: number | null;
    pixi?: { version: string | null; renderer: string | null } | null;
    cpu?: { cores: number | null; memoryGB: number | null } | null;
    profiler?: ProfilerState | null;
    /* #229 PROF-A04: what instrumented the measured repeats (cdp-cpu-profile: --profile's sampling around them; empty:
     * none). --alloc-profile samples a separate frozen window after them and is not listed */
    instrumented?: string[];
}
/* the page's clientProfiler: the HUD's histograms (isEnabled) and the network capture (netOn); #229 PROF-A04: a GPU
 * capture (gpuOn 1 capturing, 2 draining: its timer queries change the workload), the role timing and GPU epochs (a
 * capture started and stopped between the two reads moves them: between), unavailable (the state could not be read:
 * never proof that it was off). Older records have only hud and net. */
interface ProfilerState { hud: boolean; net: boolean; gpu?: boolean; netEpoch?: number | null; gpuEpoch?: number | null; between?: boolean; unavailable?: boolean }
/* the anti-aliasing of the context that drew (asked for: the setting when it was made; got: what the
 * browser gave, null where it is not known, as on WebGPU); null: no GPU context (Canvas2D) */
interface AaIdentity { asked: boolean; got: boolean | null }
/* the WebGPU adapter of the run (bench-scene.js adapterInfo) */
interface AdapterIdentity { vendor: string; architecture: string; device: string; description: string; fallback: boolean; source: string }
interface BenchSceneMod {
    VERSION: number;
    VIEW: { w: number; h: number; scale: number };
    GPU_IN_FLIGHT: number;
    matrix(kind: string): BenchSceneSpec[];
}
interface CpuProfileNode {
    id: number;
    callFrame: { functionName?: string; url: string; lineNumber: number };
}
interface CpuProfile {
    nodes?: CpuProfileNode[];
    samples: number[];
    timeDeltas?: number[];
}
interface HeapSampleNode {
    callFrame: { functionName?: string; url: string; lineNumber: number };
    selfSize: number;
    children?: unknown[];
}
interface MinimalWebSocket {
    onopen: (() => void) | null;
    onclose: (() => void) | null;
    onmessage: ((ev: { data: string }) => void) | null;
    send(data: string): void;
    close(): void;
}
type MinimalWebSocketCtor = new (url: string) => MinimalWebSocket;
interface CdpMsg {
    id?: number;
    method?: string;
    sessionId?: string;
    result?: Record<string, unknown>;
    error?: unknown;
    params?: {
        requestId?: string;
        request?: { url?: string };
        name?: string;
        payload?: string;
        url?: string;
        sessionId?: string;
        waitingForDebugger?: boolean;
        type?: string;
        args?: { value?: unknown; description?: string; type?: string }[];
        exceptionDetails?: { exception?: { description?: string }; text: string; url?: string; lineNumber: number };
    };
}

const { spawn } = cp;
const here = path.join(__dirname, '..');

/* Chrome's path (CHROME_PATH or the usual install locations): the one findChrome of the Chrome tests,
 * glbatch.ts's, which cellcolors, skinbanks and skinqueue take too */
const { findChrome } = glbatch;

const TYPES: Record<string, string> = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.gif': 'image/gif',
    '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff': 'font/woff', '.woff2': 'font/woff2',
    '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/* p, or undefined when it has not settled within ms (a CDP call Chrome never answers) */
function within<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
    let t: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([p, new Promise<undefined>((r) => { t = setTimeout(() => r(undefined), ms); })]).finally(() => clearTimeout(t));
}

function stamp(): string {
    const d = new Date(), p = (n: number): string => String(n).padStart(2, '0');
    return String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

/* a count of the row: null is n/a (the backend cannot measure it), missing is empty */
function na(v: number | null | undefined): string {
    return v === null ? 'n/a' : v === undefined ? '' : String(v);
}

function fmtRow(r: BenchResultRow, prev?: BenchResultRow | null): string {
    const st = r.stages || {};
    const g = (k: string): number => (st[k] ? st[k].msPerFrame : 0);
    const delta = (a: number, b: number | null | undefined): string => (b == null ? '' : ' (' + (a - b >= 0 ? '+' : '') + (Math.round((a - b) * 100) / 100) + ')');
    const pr = prev || null;
    const c = r.counts || {};
    const lt = r.longTasks, fo = r.foodObs;
    return '| ' + [r.name, r.fps + (pr ? delta(r.fps, pr.fps) : ''), r.frameMs.p50 + '/' + r.frameMs.p95 + '/' + r.frameMs.p99,
        r.renderMs.p50 + (pr ? delta(r.renderMs.p50, pr.renderMs.p50) : '') + '/' + r.renderMs.p95, r.glShare,
        Math.round(r.packetMsPerSec * 10) / 10, g('jelly prepare') + '/' + g('jelly build') + '/' + Math.round((g('jelly move') + g('jelly physics')) * 1000) / 1000, g('food'),
        Math.round((g('text pass') + g('text raster')) * 1000) / 1000, g('mb hide') + '/' + g('dl sync') + '/' + g('tile packets') + '/' + g('tile queue'), na(c.uploadMs) + ' / ' + na(c.textRasters),
        na(c.draws), na(c.gpuMs) + (c.gpuDrainMs != null ? ' (drain ' + c.gpuDrainMs + ')' : ''), na(c.pointsSubmitted) + '/' + na(c.pointsIndexed), r.world.cells + '/' + r.world.food,
        lt ? (lt.supported === false ? 'n/a' : lt.count + ' / ' + lt.msPerSec + ' / ' + lt.max) : '',
        fo ? fo.observations + ' / ' + fo.drawn + ' / ' + fo.unique : '', r.heapMB.after, benchGc.gcCell(r.gc),
        r.diff ? (r.diff.sizeDiffers ? 'size' : r.diff.max + ' / ' + r.diff.differingPct + '%') : ''].join(' | ') + ' |';
}

/* what the numbers are (the reports of the benchmark runs) */
const MEASURE_LABELS = 'Frame ms are RAF callback intervals (frame-begin times), not presentation intervals; presentation-to-display is UNKNOWN; unthrottled headless runs have no display rate (their frames are paced to the GPU, at most gpuInFlight frames of GPU work unfinished; a paced-out tick is no frame); byte counters are payload estimates, not VRAM.';

function summaryMd(meta: BenchMeta, results: readonly BenchResultRow[], prevByName?: Record<string, BenchResultRow> | null): string {
    const L: string[] = [];
    L.push('# Dense-world benchmark ' + meta.label, '');
    L.push('- checkout: ' + meta.repo + (meta.head ? ' at ' + meta.head : ''));
    L.push('- Chrome ' + meta.browser + ', GPU: ' + meta.gpu + ', canvas ' + meta.canvas + ' at DPR ' + meta.dpr + ', zoom ' + meta.scale + (meta.vsync ? ', vsync' : ', unthrottled frames') + (meta.gpuInFlight ? ', at most ' + meta.gpuInFlight + ' frames of GPU work in flight' : ''));
    L.push('- ' + meta.warm + ' ms warm-up, ' + meta.measure + ' ms measured per scene' + (meta.repeat > 1 ? ', median of ' + meta.repeat + ' runs' : '') + (meta.compare ? '; deltas against ' + meta.compare : ''));
    L.push('- machine speed check: CPU ' + meta.calibrationMs + ' ms, GPU ' + meta.calibrationGpuMs + ' ms (fixed workloads in the page; higher while other programs keep the machine busy)');
    if (meta.settings) L.push('- settings: ' + JSON.stringify(meta.settings));
    L.push('- display: ' + displayText(meta));
    const px = meta.pixi, cpu = meta.cpu;
    if (px || cpu) L.push('- PixiJS ' + ((px && px.version) || '?') + ' (' + ((px && px.renderer) || 'no renderer') + '), CPU ' + ((cpu && cpu.cores) || '?') + ' threads / ' + ((cpu && cpu.memoryGB) || '?') + ' GB');
    if (meta.profiler) L.push('- live profiler: ' + profilerText(meta.profiler));
    if (meta.instrumented && meta.instrumented.length) L.push('- instrumented: ' + meta.instrumented.join(', ') + ' (diagnostic run: not a baseline speed result)');
    L.push('- anti-aliasing: ' + aaText(meta.aa));
    if (meta.adapter) L.push('- WebGPU adapter: ' + [meta.adapter.vendor, meta.adapter.architecture, meta.adapter.device, meta.adapter.description].filter(Boolean).join(' / ') + (meta.adapter.fallback ? ' (fallback adapter: numbers void)' : '') + ' (' + meta.adapter.source + ')');
    L.push('- page errors: ' + meta.errors.length, '');
    L.push('| scene | FPS | frame p50/p95/p99 ms | render p50/p95 ms | GL share | packets ms/s | jelly prep/build/move ms | food ms | text ms | mb hide / dl sync / tile packets / tile queue ms | GL upload ms / label rasters | GL draws | GPU ms (info) | jelly points sub/idx | cells/food | long tasks n / ms/s / max ms | food seen / drawn / unique | heap MB | GC n / ms/s / heap MB/s | frame diff max / px |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    results.forEach((r) => L.push(fmtRow(r, prevByName ? prevByName[r.name] : null)));
    results.forEach((r) => { if (r.incomparable && r.incomparable.length) L.push('', '- ' + r.name + ': lm-profile capture not comparable (' + r.incomparable.join(', ') + '): timings INVALID'); });
    L.push('', 'Stage times are CPU self time per frame (ms) on the main thread (jelly move: the movePoints loop; mb hide: lmMbFrameHide, dl sync: lmDlSync, tile packets: Spect#handleMessage of the Full Map tiles, tile queue: the slices of Spect._lmTQRun outside the frame, as ms per frame); GL share: frames drawn by the WebGL scene (the rest fell back to Canvas2D).',
        'GL upload ms, label rasters, GL draws and jelly points are per frame from a separate untimed pass (WebGPU: queue uploads and render pass draws); n/a: the backend cannot measure it.',
        'GPU ms: GPU time per frame from timer queries in that pass (WebGPU: drain, the time the queue takes to finish its work); information only, never gated or ranked.',
        'Long tasks: main-thread tasks of 50 ms or more while measuring. Food: copies of pellets on every connection, pellets the food pass draws, pellets of the world one of the connections sees (drawn above unique: drawn twice; below: lost).');
    L.push('A frame diff compares the deterministic world frame of each scene with the compared run (max channel difference / share of pixels that differ).');
    L.push(MEASURE_LABELS);
    return L.join('\n') + '\n';
}

/* self time per function of a CDP CPU profile, largest first */
function topFunctions(profile: CpuProfile | null | undefined, max: number): { fn: string; at: string; ms: number }[] {
    if (!profile || !profile.nodes) return [];
    const byId = new Map<number, CpuProfileNode>(), self = new Map<string, number>();
    profile.nodes.forEach((n) => byId.set(n.id, n));
    const dt = profile.timeDeltas || [];
    /* timeDeltas[i] is the time before sample i: a sample lasts until the next one */
    for (let i = 0; i + 1 < profile.samples.length; i++) {
        const n = byId.get(profile.samples[i]);
        if (!n) continue;
        const cf = n.callFrame, key = (cf.functionName || '(anonymous)') + '|' + cf.url.replace(/^https?:\/\/[^/]+\//, '').split('?')[0] + ':' + (cf.lineNumber + 1);
        self.set(key, (self.get(key) || 0) + (dt[i + 1] || 0) / 1000);
    }
    return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([k, ms]) => ({ fn: k.split('|')[0], at: k.split('|')[1], ms: Math.round(ms) }));
}

/* --alloc-profile: bytes allocated per second over secs seconds by a CDP sampling heap profile, in
 * all and per function (self size; the key of topFunctions), largest first. A built-in (no url, as
 * Math.random boxing its result) is counted with the script function that called it:
 * "random < movePoints" at the caller's place. */
function isHeapSampleNode(v: unknown): v is HeapSampleNode {
    if (!v || typeof v !== 'object' || !('callFrame' in v) || !('selfSize' in v) || typeof v.selfSize !== 'number') return false;
    const cf = v.callFrame;
    return !!cf && typeof cf === 'object' && 'url' in cf && typeof cf.url === 'string' && 'lineNumber' in cf && typeof cf.lineNumber === 'number';
}
function topAllocations(head: unknown, secs: number, max: number): { totalKBps: number; top: { fn: string; at: string; kBps: number }[] } {
    const self = new Map<string, number>();
    let total = 0;
    const stack: { n: HeapSampleNode; caller: { fn: string; at: string } | null }[] = isHeapSampleNode(head) ? [{ n: head, caller: null }] : [];
    for (let e = stack.pop(); e !== undefined; e = stack.pop()) {
        const n = e.n, caller = e.caller;
        const cf = n.callFrame, fn = cf.functionName || '(anonymous)';
        const own = cf.url ? { fn, at: cf.url.replace(/^https?:\/\/[^/]+\//, '').split('?')[0] + ':' + (cf.lineNumber + 1) } : null;
        if (n.selfSize) {
            const key = own ? own.fn + '|' + own.at : caller ? fn + ' < ' + caller.fn + '|' + caller.at : fn + '|';
            self.set(key, (self.get(key) || 0) + n.selfSize);
            total += n.selfSize;
        }
        if (Array.isArray(n.children)) for (const c of n.children) if (isHeapSampleNode(c)) stack.push({ n: c, caller: own || caller });
    }
    const kBps = (b: number): number => (secs > 0 ? Math.round(b / 1024 / secs * 10) / 10 : 0);
    return { totalKBps: kBps(total), top: [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([k, b]) => ({ fn: k.split('|')[0], at: k.split('|')[1], kBps: kBps(b) })) };
}

/* the backend a ?renderer= query asks for, as bench-scene.js detectBackend names it; without
 * one (or with a value the page does not know) the page's default, PixiJS WebGL2 (renderBackend auto;
 * =webgl is PixiJS WebGL2 too, =canvas the PixiJS canvas backend as =pixi-canvas, #74 R; =webgpu is
 * the same opt-in as =pixi-webgpu: lmRenderBackendPref, render-backend-pref.js) */
function queryBackend(query: string): string {
    const m = /(?:^|&)renderer=([a-z0-9-]+)/.exec(query || '');
    const v = m ? m[1] : '';
    return v === 'canvas' ? 'pixi-canvas' : v === 'webgpu' ? 'pixi-webgpu' : v === 'pixi-webgpu' || v === 'pixi-canvas' ? v : 'pixi';
}
function wantsWebGPU(query: string, flag: boolean): boolean {
    return flag || queryBackend(query) === 'pixi-webgpu';
}
/* Chrome's WebGPU switches: none unless WebGPU is wanted; Linux needs Vulkan for it */
function webgpuFlags(webgpu: boolean, platform: string): string[] {
    if (!webgpu) return [];
    return platform === 'linux' ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan'] : ['--enable-unsafe-webgpu'];
}
/* --settings: the script that merges them into the stored settings before the page's scripts run */
function settingsScript(settings: Record<string, unknown>): string {
    return 'try { var s = {}; try { s = JSON.parse(localStorage.getItem("ogarioSettings") || "{}") || {}; } catch (e) { } var o = ' + JSON.stringify(settings) +
        '; for (var k in o) s[k] = o[k]; localStorage.setItem("ogarioSettings", JSON.stringify(s)); } catch (e) { }';
}
/* --high-performance-gpu: Chrome's switch for the discrete GPU of a two-GPU machine */
function gpuFlags(highPerformance: boolean): string[] {
    return highPerformance ? ['--force_high_performance_gpu'] : [];
}
function aaText(aa: AaIdentity | null | undefined): string {
    if (!aa) return 'n/a (no GPU context)';
    return (aa.asked ? 'on' : 'off') + (aa.got === null ? '' : aa.got === aa.asked ? '' : ' (browser gave ' + (aa.got ? 'on' : 'off') + ')');
}
/* the page expression for meta.aa: PixiJS's context (P.aa, P.aaGot); none when Canvas2D draws
 * (bench-scene.js detectBackend) */
const AA_EXPR = '(function () { var d = window.drawRender, P = d && d._lmPixi, B = window.LMBenchDense;' +
    ' if (B && typeof B.detectBackend === "function" && B.detectBackend(d) === "canvas2d") return "null"; if (P && P.renderer && typeof P.aa === "boolean") return JSON.stringify({ asked: P.aa, got: typeof P.aaGot === "boolean" ? P.aaGot : null });' +
    ' return "null"; })()';
/* the page expression for a scene's profiler state (null: no clientProfiler in the page): the HUD, the role timing, the
 * GPU capture (capturing or draining) and both capture epochs (read, never started or stopped) */
const PROF_EXPR = '(function (p) { if (!p) return JSON.stringify(null); var n = p.net, g = p.gpu, ge = null; try { ge = g && g.report ? g.report().epoch : null; } catch (e) { ge = null; }' +
    ' return JSON.stringify({ hud: !!(p.isEnabled && p.isEnabled()), net: !!p.netOn, gpu: !!p.gpuOn, netEpoch: n && typeof n.epoch === "number" ? n.epoch : null, gpuEpoch: typeof ge === "number" ? ge : null }); })(window.clientProfiler)';
/* the page expression for meta.pixi and meta.cpu (renderer.name as bench-scene.js detectBackend reads it) */
const ENV_EXPR = 'JSON.stringify({ pixiVersion: (window.PIXI && PIXI.VERSION) || null, pixiRenderer: (window.drawRender && drawRender._lmPixi && drawRender._lmPixi.renderer && drawRender._lmPixi.renderer.name) || null,' +
    ' cores: navigator.hardwareConcurrency || null, memoryGB: navigator.deviceMemory || null })';
/* the profiler of a scene from the states before and after it: on if it was on at either; between when an epoch moved
 * from one read to the other (a capture made in the scene); unavailable when either read failed (#229 PROF-A04) */
function profilerOf(before: ProfilerState | null, after: ProfilerState | null): ProfilerState | null {
    if (!before && !after) return null;
    const moved = (k: 'netEpoch' | 'gpuEpoch'): boolean => !!before && !!after && typeof before[k] === 'number' && typeof after[k] === 'number' && before[k] !== after[k];
    const o: ProfilerState = { hud: !!((before && before.hud) || (after && after.hud)), net: !!((before && before.net) || (after && after.net)), gpu: !!((before && before.gpu) || (after && after.gpu)) };
    const ep = after || before;
    if (ep && ep.netEpoch !== undefined) o.netEpoch = ep.netEpoch;
    if (ep && ep.gpuEpoch !== undefined) o.gpuEpoch = ep.gpuEpoch;
    if (moved('netEpoch') || moved('gpuEpoch') || !!(before && before.between) || !!(after && after.between)) o.between = true;
    if (!!(before && before.unavailable) || !!(after && after.unavailable)) o.unavailable = true;
    return o;
}
/* PROF_EXPR's value: null (no clientProfiler in the page), the state, or unavailable (anything else: not proof of off) */
function parseProfiler(v: unknown): ProfilerState | null {
    if (v === null) return null;
    if (!v || typeof v !== 'object' || !('hud' in v) || !('net' in v)) return { hud: false, net: false, unavailable: true };
    const o = v as Record<string, unknown>, num = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : null);
    const s: ProfilerState = { hud: !!o['hud'], net: !!o['net'] };
    if ('gpu' in o) s.gpu = !!o['gpu'];
    if ('netEpoch' in o) s.netEpoch = num(o['netEpoch']);
    if ('gpuEpoch' in o) s.gpuEpoch = num(o['gpuEpoch']);
    return s;
}
/* the state's text for the reports (on: what was on) */
function profilerText(p: ProfilerState): string {
    if (!profilerOn(p)) return 'off';
    const on = (['hud', 'net', 'gpu', 'between', 'unavailable'] as const).filter((k) => !!p[k]);
    return 'ON (' + on.join(', ') + '): timings INVALID';
}
/* meta.pixi and meta.cpu from ENV_EXPR's value (anything missing: null) */
function envMeta(v: unknown): { pixi: { version: string | null; renderer: string | null }; cpu: { cores: number | null; memoryGB: number | null } } {
    const o: Record<string, unknown> = v && typeof v === 'object' ? { ...v } : {};
    const s = (x: unknown): string | null => (typeof x === 'string' && x ? x : null), n = (x: unknown): number | null => (typeof x === 'number' && x > 0 ? x : null);
    return { pixi: { version: s(o['pixiVersion']), renderer: s(o['pixiRenderer']) }, cpu: { cores: n(o['cores']), memoryGB: n(o['memoryGB']) } };
}
/* instrumentation that makes a run not a speed measurement: the HUD, the role timing, a GPU capture (capturing or
 * draining), a capture made between the reads, or a state that could not be read */
function profilerOn(p: ProfilerState | null | undefined): boolean {
    return !!(p && (p.hud || p.net || p.gpu || p.between || p.unavailable));
}
/* a repeat that counts: no packet errors, no failed present, the backend most repeats had, no live
 * profiler (its histograms and the bench's stage timing never measure together) */
function repeatValid(x: BenchResultRow, runs: readonly BenchResultRow[]): boolean {
    const n = new Map<string, number>();
    runs.forEach((r) => n.set(r.backend || '', (n.get(r.backend || '') || 0) + 1));
    let main = '', best = -1;
    n.forEach((c, b) => { if (c > best) { best = c; main = b; } });
    return !x.errors && !(x.present && x.present.presentFailures) && (x.backend || '') === main && !profilerOn(x.profiler) && !(x.incomparable && x.incomparable.length);
}
/* #229 PROF-A04: the instrumentation of the measured repeats (meta.instrumented): --profile's CDP CPU sampling */
function instrumentedOf(cpuProfile: boolean): string[] {
    return cpuProfile ? ['cdp-cpu-profile'] : [];
}
/* #225 3G: an lm-profile capture (an --eval value) that is not comparable: its keys (null: not such a capture) */
function profileIncomparable(v: unknown): string[] | null {
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    if (o['schema'] !== 'lm-profile' || o['comparable'] !== false) return null;
    const k = o['incomparable'];
    return Array.isArray(k) && k.length ? k.slice(0, 16).map(String) : ['unknown'];
}
/* #225 3G, --ab: the order of the runs (A B, B A, ...) */
function abOrder(rounds: number): ('A' | 'B')[] {
    const o: ('A' | 'B')[] = [];
    for (let i = 0; i < rounds; i++) { if (i % 2) o.push('B', 'A'); else o.push('A', 'B'); }
    return o;
}
interface AbStat { n: number; median: number | null; min: number | null; max: number | null; spread: number | null }
function abStat(xs: readonly number[]): AbStat {
    const v = xs.filter((x) => typeof x === 'number' && isFinite(x)).slice().sort((a, b) => a - b), n = v.length, r = (x: number): number => Math.round(x * 1000) / 1000;
    if (!n) return { n: 0, median: null, min: null, max: null, spread: null };
    const m = n % 2 ? v[n >> 1]! : (v[n / 2 - 1]! + v[n / 2]!) / 2;
    return { n, median: r(m), min: r(v[0]!), max: r(v[n - 1]!), spread: r(v[n - 1]! - v[0]!) };
}
/* the meta keys whose difference makes runs incomparable, and the ones that differ among metas */
type AbMeta = Pick<BenchMeta, 'backend' | 'gpu' | 'canvas' | 'dpr' | 'vsync' | 'browser'> & { pixi?: { renderer: string | null } | null };
function abIncomparable(metas: readonly AbMeta[]): string[] {
    const keys: string[] = [], val = (m: AbMeta, k: string): unknown => k === 'pixiRenderer' ? (m.pixi ? m.pixi.renderer : null) : (m as unknown as Record<string, unknown>)[k];
    for (const k of ['backend', 'gpu', 'canvas', 'dpr', 'vsync', 'browser', 'pixiRenderer']) if (metas.some((m) => val(m, k) !== val(metas[0]!, k))) keys.push(k);
    return keys;
}
/* a requested backend that was not drawn (null: it was): the run is NOT RUN, never compared */
function abNotRun(requested: string, drawn: string): string | null {
    const ok = requested === 'pixi' ? /^pixi/.test(drawn) : drawn === requested;
    return ok ? null : 'requested ' + requested + ', drew ' + (drawn || 'nothing');
}
const AB_METRICS: [string, (r: BenchResultRow) => number][] = [['fps', (r) => r.fps], ['frameP50', (r) => r.frameMs.p50], ['frameP95', (r) => r.frameMs.p95], ['frameP99', (r) => r.frameMs.p99], ['renderP50', (r) => r.renderMs.p50]];
/* per scene and variant the stats of the valid runs' rows, and the median delta B - A */
function abSummary(runs: readonly { variant: 'A' | 'B'; results: readonly BenchResultRow[] }[]): Record<string, { A: Record<string, AbStat>; B: Record<string, AbStat>; delta: Record<string, number | null>; invalid: number }> {
    const out: Record<string, { A: Record<string, AbStat>; B: Record<string, AbStat>; delta: Record<string, number | null>; invalid: number }> = {};
    const names = new Set<string>();
    runs.forEach((x) => x.results.forEach((r) => names.add(r.name)));
    names.forEach((name) => {
        const rows = { A: [] as BenchResultRow[], B: [] as BenchResultRow[] };
        let invalid = 0;
        runs.forEach((x) => x.results.forEach((r) => { if (r.name !== name) return; if (repeatValid(r, [r])) rows[x.variant].push(r); else invalid++; }));
        const st = (v: 'A' | 'B'): Record<string, AbStat> => { const o: Record<string, AbStat> = {}; AB_METRICS.forEach(([k, f]) => (o[k] = abStat(rows[v].map(f)))); return o; };
        const a = st('A'), b = st('B'), delta: Record<string, number | null> = {};
        AB_METRICS.forEach(([k]) => { const x = a[k]!.median, y = b[k]!.median; delta[k] = x === null || y === null ? null : Math.round((y - x) * 1000) / 1000; });
        out[name] = { A: a, B: b, delta, invalid };
    });
    return out;
}
/* #229 PROF-A04: an A/B compares uninstrumented runs only (a CPU profile around the measured repeats is a diagnostic
 * run): the reason --ab refuses its options (null: none) */
function abRefused(args: readonly string[]): string | null {
    return args.indexOf('--profile') >= 0 ? '--profile instruments the measured runs (CDP CPU profile); an A/B needs uninstrumented runs: run --profile separately' : null;
}
/* --ab: the rounds as runs of this script, then the comparison (0, 4: incomparable, 1: bad options) */
function abMain(args: readonly string[], outRoot: string, label: string): number {
    const opt = (n: string): string => { const i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1]! : ''; };
    const parts = opt('--ab').split('|'), obj = (t: string): Record<string, unknown> | null => { try { const v = JSON.parse(t) as unknown; return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null; } catch (_e) { return null; } };
    const A = parts.length === 2 ? obj(parts[0]!) : null, B = parts.length === 2 ? obj(parts[1]!) : null;
    const base = opt('--settings') ? obj(opt('--settings')) : {};
    if (!A || !B || !base) { console.log('bench --ab: two JSON objects of settings, for example --ab \'{"cellPhysicsMode":"classic"}|{"cellPhysicsMode":"jelly"}\''); return 1; }
    const refused = abRefused(args);
    if (refused) { console.log('bench --ab: ' + refused); return 1; }
    const rounds = Math.min(10, Math.max(1, +opt('--rounds') | 0 || 3)), order = abOrder(rounds);
    const drop = new Set(['--ab', '--rounds', '--label', '--settings', '--compare']), pass: string[] = [];
    for (let i = 0; i < args.length; i++) { if (drop.has(args[i]!)) { i++; continue; } if (args[i] !== '--no-capture') pass.push(args[i]!); }
    const requested = queryBackend(opt('--query').replace(/^\?/, ''));
    const runs: { variant: 'A' | 'B'; label: string; meta: BenchMeta; results: BenchResultRow[] }[] = [];
    for (let i = 0; i < order.length; i++) {
        const v = order[i]!, lb = label + '-ab' + i + v, st = Object.assign({}, base, v === 'A' ? A : B);
        console.log('bench --ab: run ' + (i + 1) + '/' + order.length + ' (' + v + ') ' + JSON.stringify(st));
        const res = cp.spawnSync(process.execPath, [__filename, ...pass, '--no-capture', '--label', lb, '--settings', JSON.stringify(st)], { stdio: 'inherit' });
        const f = path.join(outRoot, 'bench-' + lb + '.json');
        if (res.status !== 0 || !fs.existsSync(f)) { console.log('bench --ab: run ' + lb + ' failed (exit ' + res.status + ')'); return 2; }
        const j = JSON.parse(fs.readFileSync(f, 'utf8')) as { meta: BenchMeta; results: BenchResultRow[] };
        const nr = abNotRun(requested, j.meta.backend);
        if (nr) {
            console.log('bench --ab: NOT RUN (' + nr + '): the backend is not on this machine; nothing compared');
            fs.writeFileSync(path.join(outRoot, 'bench-' + label + '-ab.json'), JSON.stringify({ schema: 'lm-bench-ab', version: 1, status: 'NOT RUN', reason: nr, A, B }, null, 1));
            return 0;
        }
        runs.push({ variant: v, label: lb, meta: j.meta, results: j.results });
    }
    const inc = abIncomparable(runs.map((r) => r.meta)), summary = inc.length ? null : abSummary(runs);
    const out = { schema: 'lm-bench-ab', version: 1, status: inc.length ? 'INCOMPARABLE' : 'compared', incomparable: inc, A, B, base, rounds, order, runs: runs.map((r) => r.label), backend: runs[0] ? runs[0].meta.backend : null, summary };
    fs.writeFileSync(path.join(outRoot, 'bench-' + label + '-ab.json'), JSON.stringify(out, null, 1));
    const L = ['# A/B ' + label, '', '- A: ' + JSON.stringify(A), '- B: ' + JSON.stringify(B), '- ' + rounds + ' rounds, order ' + order.join(' ') + ', backend ' + out.backend, '- status: ' + out.status + (inc.length ? ' (' + inc.join(', ') + ' differ: no verdict)' : ''), ''];
    if (summary) {
        L.push('| scene | metric | A median (min..max) | B median (min..max) | B - A |', '|---|---|---|---|---|');
        for (const n of Object.keys(summary)) for (const [k] of AB_METRICS) {
            const a = summary[n]!.A[k]!, b = summary[n]!.B[k]!;
            L.push('| ' + n + ' | ' + k + ' | ' + a.median + ' (' + a.min + '..' + a.max + ') | ' + b.median + ' (' + b.min + '..' + b.max + ') | ' + summary[n]!.delta[k] + ' |');
        }
    }
    fs.writeFileSync(path.join(outRoot, 'bench-' + label + '-ab.md'), L.join('\n') + '\n');
    console.log(L.join('\n'));
    return inc.length ? 4 : 0;
}
/* the display line of the report: declared rate, or unknown (headless: no display) */
function displayText(meta: Pick<BenchMeta, 'refreshHz' | 'vsync'>): string {
    return meta.refreshHz ? meta.refreshHz + ' Hz (declared)' : 'unknown (headless, ' + (meta.vsync ? 'virtual vsync clock' : 'unthrottled') + ')';
}
/* the repeat a scene reports: the median by render p50 of the valid ones (of all when none is
 * valid); every repeat stays in r.repeats with its validity */
function pickRepeat(runs: BenchResultRow[]): BenchResultRow {
    const ok = runs.filter((x) => repeatValid(x, runs));
    const pool = (ok.length ? ok : runs).slice().sort((a, b) => a.renderMs.p50 - b.renderMs.p50);
    return pool[(pool.length - 1) >> 1];
}

async function main(argv: readonly string[]): Promise<number> {
    const args = argv.slice();
    const opt = (n: string, d: string): string => { const i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
    const has = (n: string): boolean => args.indexOf(n) >= 0;
    const repo = path.resolve(opt('--repo', path.join(here, '..', '..')));
    const label = opt('--label', stamp());
    const outRoot = path.join(here, 'out');
    const outDir = path.join(outRoot, 'bench-' + label);
    /* #225 3G: an interleaved A/B of two settings objects (its runs are runs of this script) */
    if (has('--ab')) return abMain(args, outRoot, label);
    const warm = +opt('--warm', '2000'), measure = +opt('--measure', '4000'), repeat = Math.max(1, +opt('--repeat', '1') | 0);
    const capture = !has('--no-capture'), visible = has('--visible'), vsync = has('--vsync') || visible;
    const query = opt('--query', '').replace(/^\?/, '');
    const refreshHz = +opt('--refresh-hz', '') > 0 ? +opt('--refresh-hz', '') : null, rawIv = has('--raw-intervals');
    let settings: Record<string, unknown> | null = null;
    if (has('--settings')) {
        try { settings = JSON.parse(opt('--settings', '')) as Record<string, unknown>; } catch (_e) { settings = null; }
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) { console.log('bench: --settings needs a JSON object, for example {"glAntialias":false}'); return 1; }
    }
    const benchSrc = fs.readFileSync(path.join(__dirname, 'bench-scene.js'), 'utf8');
    const extraJs = opt('--eval', '') ? fs.readFileSync(opt('--eval', ''), 'utf8') : '';
    const setupJs = opt('--setup', '') ? fs.readFileSync(opt('--setup', ''), 'utf8') : '';
    let setup: unknown = null;
    const B = require('./bench-scene.js') as BenchSceneMod;
    let list = B.matrix(opt('--preset', 'default'));
    const only = opt('--scenes', '');
    if (only && !has('--preset')) {
        const byN = new Map<string, BenchSceneSpec>();
        ['default', 'quick', 'fullmap', 'bots', 'protocol', 'teams', 'shadowzoom', 'spectate', 'legend3d'].forEach((p) => B.matrix(p).forEach((s) => { if (!byN.has(s.name)) byN.set(s.name, s); }));
        list = [...byN.values()];
    }
    if (only) { const want = only.split(','); list = list.filter((s) => want.indexOf(s.name) >= 0); }
    if (!list.length) { console.log('no scenes'); return 1; }

    let prev: { results: BenchResultRow[] } | null = null, prevDir: string | null = null;
    const cmp = opt('--compare', '');
    if (cmp) {
        const f = fs.existsSync(cmp) ? cmp : path.join(outRoot, 'bench-' + cmp + '.json');
        prev = JSON.parse(fs.readFileSync(f, 'utf8')) as { results: BenchResultRow[] };
        prevDir = f.replace(/\.json$/, '');
    }
    const prevByName: Record<string, BenchResultRow> = {};
    if (prev) prev.results.forEach((r) => (prevByName[r.name] = r));

    const WsCtor = (globalThis as unknown as { WebSocket?: MinimalWebSocketCtor }).WebSocket;
    if (typeof fetch !== 'function' || typeof WsCtor !== 'function') { console.log('Node 22+ is required (global fetch and WebSocket)'); return 1; }
    const chrome = findChrome();
    if (!chrome) { console.log('bench: Chrome not found (set CHROME_PATH)'); return 2; }
    if (!visible) fs.mkdirSync(outDir, { recursive: true });
    /* --visible: one kept profile (settings, logins and localStorage stay between runs) */
    const profile = visible ? path.join(os.tmpdir(), 'lm-visible-profile') : fs.mkdtempSync(path.join(os.tmpdir(), 'lm-bench-'));
    if (visible) fs.mkdirSync(profile, { recursive: true });
    const port = 9800 + Math.floor(Math.random() * 400);
    const size = String(opt('--size', '1600x900')).split('x'), W = +size[0] || 1600, H = +size[1] || 900, DPR = +opt('--dpr', '1') || 1;
    const flags = [...(visible ? [] : ['--headless=new']), '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check',
        '--window-size=' + W + ',' + H, '--force-device-scale-factor=' + DPR, '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required', '--lang=en-US',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
    /* a visible window keeps the screen's own pixel ratio */
    if (visible) flags.splice(flags.indexOf('--force-device-scale-factor=' + DPR), 1);
    if (!vsync) flags.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
    if (process.platform === 'linux') flags.push('--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader');
    /* WebGPU only when it is wanted (its flags change how Chrome starts the GPU process) */
    const webgpu = wantsWebGPU(query, has('--webgpu'));
    flags.push(...webgpuFlags(webgpu, process.platform), ...gpuFlags(has('--high-performance-gpu')));
    /* a device without WebGL (#74 B6: the PixiJS canvas backend against direct Canvas2D) */
    if (has('--disable-webgl')) flags.push('--disable-webgl');
    /* no live server, relay or other internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
    const guard = offline.guard('bench');
    flags.push(...guard.args, 'about:blank');
    const proc = spawn(chrome, flags, { stdio: 'ignore' });
    let ws: MinimalWebSocket | null = null;
    let id = 0;
    const gcTrace = new benchGc.GcTrace();
    const pending = new Map<number, (res: Record<string, unknown> | undefined) => void>(), errors: string[] = [];
    const cleanup = (): void => { if (ws) console.log('bench: ' + guard.summary()); try { proc.kill(); } catch (_e) { } if (!visible) setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (_e) { } }, 500); };
    try {
        let ver: { 'User-Agent'?: string; Browser?: string } | undefined;
        for (let i = 0; i < 60; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json() as { 'User-Agent'?: string; Browser?: string }; break; } catch (_e) { await sleep(200); } }
        if (!ver) { console.log('bench: Chrome did not start'); return 2; }
        const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json() as { type: string; webSocketDebuggerUrl: string }[];
        const page = targets.find((t) => t.type === 'page')!;
        const sock = new WsCtor(page.webSocketDebuggerUrl);
        ws = sock;
        const send = (method: string, params?: Record<string, unknown>, sessionId?: string): Promise<Record<string, unknown> | undefined> =>
            new Promise((res) => { const i = ++id; pending.set(i, res); sock.send(JSON.stringify(sessionId ? { id: i, method, params: params || {}, sessionId } : { id: i, method, params: params || {} })); });
        sock.onmessage = (ev) => {
            const m = JSON.parse(ev.data) as CdpMsg;
            if (m.id && pending.has(m.id)) { pending.get(m.id)!(m.result || (m.error as Record<string, unknown> | undefined)); pending.delete(m.id); return; }
            guard.event(m);
            if (gcTrace.event(m)) return;
            if (m.method === 'Fetch.requestPaused' && m.params && m.params.request && m.params.request.url && m.params.requestId) {
                const u = new URL(m.params.request.url);
                let rel = decodeURIComponent(u.pathname.replace(/^\//, ''));
                if (rel === '') rel = 'index.html';
                const file = path.join(repo, rel);
                if ((u.hostname === 'jimboy3100.github.io' || u.hostname === 'www.legendmod.ml' || u.hostname === 'legendmod.ml') && fs.existsSync(file) && fs.statSync(file).isFile()) {
                    send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200,
                        responseHeaders: [{ name: 'Content-Type', value: TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Cache-Control', value: 'no-store' }],
                        body: fs.readFileSync(file).toString('base64') });
                } else send('Fetch.continueRequest', { requestId: m.params.requestId });
            } else if (m.method === 'Runtime.exceptionThrown' && m.params && m.params.exceptionDetails) {
                const d = m.params.exceptionDetails;
                errors.push('EXC ' + ((d.exception && d.exception.description) || d.text).split('\n').slice(0, 3).join(' | ') + ' @' + (d.url || '').replace(/^https:\/\/[^/]+\//, '') + ':' + d.lineNumber);
            } else if (m.method === 'Runtime.consoleAPICalled' && m.params && (m.params.type === 'error' || m.params.type === 'assert') && m.params.args) {
                errors.push('CONSOLE.ERROR ' + m.params.args.map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type || ''))).join(' ').slice(0, 300));
            }
        };
        await new Promise<void>((r) => { sock.onopen = () => r(); });
        await send('Runtime.enable'); await send('Page.enable');
        if (!visible) {
            await send('Emulation.setUserAgentOverride', { userAgent: (ver['User-Agent'] || '').replace('HeadlessChrome', 'Chrome'), acceptLanguage: 'en-US' });
            await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
        }
        await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { if (!localStorage.getItem('lmLangAsked')) localStorage.setItem('lmLangAsked', '1'); } catch (e) { }" });
        if (settings) await send('Page.addScriptToEvaluateOnNewDocument', { source: settingsScript(settings) });
        /* no Player Monitor entry for this test browser (lib/nopresence.js) */
        await send('Page.addScriptToEvaluateOnNewDocument', { source: (require('./nopresence') as typeof NopresenceMod).source });
        await guard.install(send, { sessions: true });
        await send('Fetch.enable', { patterns: [{ urlPattern: '*://jimboy3100.github.io/*' }, { urlPattern: '*://www.legendmod.ml/*' }, { urlPattern: '*://legendmod.ml/*' }] });
        await send('Page.navigate', { url: 'https://www.legendmod.ml/play.html' + (query ? '?' + query : '') });
        if (visible) {
            console.log('visible: playing ' + repo + ' in the Chrome window' + (query ? ' (?' + query + ')' : '') + '; close the window to end');
            const exited = new Promise<void>((r) => { proc.on('exit', () => r()); });
            sock.onclose = () => { };
            await exited;
            if (errors.length) { console.log('page errors:'); [...new Set(errors)].slice(0, 20).forEach((e) => console.log('  ' + e)); }
            return 0;
        }
        const evalJs = async <T>(expr: string): Promise<T> => {
            const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }) as { exceptionDetails?: { exception?: { description?: string }; text: string }; result?: { value?: T } } | undefined;
            if (r && r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
            return (r && r.result ? r.result.value : undefined) as T;
        };
        let ready = false;
        const tBoot = Date.now();
        for (let i = 0; i < 120 && !ready; i++) {
            await sleep(500);
            try { ready = await evalJs<boolean>('!!(window.legendmod && window.drawRender && window.drawRender.canvas && window.application && window.jQuery && jQuery("#og-options").children().length)'); } catch (_e) { }
        }
        if (!ready) { console.log('bench: the game did not start in the page'); return 3; }
        console.log('bench: game ready after ' + Math.round((Date.now() - tBoot) / 1000) + ' s');
        /* fonts, skins list, first frames */
        await sleep(+opt('--boot', '5000'));
        await evalJs(benchSrc + '\n;true');
        if (setupJs) {
            try { setup = await evalJs(setupJs); } catch (e: unknown) { setup = 'setup failed: ' + (e instanceof Error ? e.message : String(e)); }
            /* an expression without a value: null, not undefined */
            if (setup === undefined) setup = null;
            console.log('bench: setup: ' + JSON.stringify(setup).slice(0, 500));
        }
        const speed = "[LMBenchDense.calibrate(function () { return performance.now(); }), LMBenchDense.calibrateGpu()]";
        const calib = [await evalJs<[number, number]>(speed)];
        const browser = String(ver.Browser || '').replace(/^HeadlessChrome\//, '');
        let head = '';
        try { head = cp.execSync('git -C "' + repo + '" rev-parse --short HEAD', { encoding: 'utf8' }).trim(); } catch (_e) { }
        const results: BenchResultRow[] = [];
        let gpu = '', canvas = '', dpr = 1, profAll: ProfilerState | null = null;
        const profilerState = async (): Promise<ProfilerState | null> => { try { return parseProfiler(JSON.parse(await evalJs<string>(PROF_EXPR))); } catch (_e) { return parseProfiler(undefined); } };
        console.log('bench: ' + list.length + ' scene(s), ' + warm + ' ms warm-up + ' + measure + ' ms each' + (repeat > 1 ? ' x' + repeat : '') + ', out ' + outDir);
        for (const spec of list) {
            const runs: BenchResultRow[] = [];
            if (has('--profile')) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 200 }); await send('Profiler.start'); }
            const calibOf = new Map<BenchResultRow, number>();
            for (let k = 0; k < repeat; k++) {
                const prof0 = await profilerState();
                const json = await evalJs<string>('LMBenchDense.run(' + JSON.stringify(spec) + ', ' + JSON.stringify(rawIv ? { warmMs: warm, measureMs: measure, raw: true } : { warmMs: warm, measureMs: measure }) + ').then(function (r) { return JSON.stringify(r); })');
                const one = JSON.parse(json) as BenchResultRow;
                one.profiler = profilerOf(prof0, await profilerState());
                if (one.profiler) profAll = profilerOf(profAll, one.profiler);
                runs.push(one);
                /* repeats: the CPU speed check after each, kept with it (a busy repeat stays visible) */
                if (repeat > 1) calibOf.set(one, await evalJs<number>('LMBenchDense.calibrate(function () { return performance.now(); })'));
            }
            if (extraJs) {
                /* the heap after a forced GC before and after it (in-page code cannot force one: 115 P16 L7) */
                const mb = (b: number): number => Math.round(b / 1048576 * 100) / 100;
                const h0 = await benchGc.settledHeap(send);
                try { runs[runs.length - 1].extra = await evalJs(extraJs); } catch (e: unknown) { runs[runs.length - 1].extra = 'eval failed: ' + (e instanceof Error ? e.message : String(e)); }
                runs[runs.length - 1].extraHeap = { beforeMB: mb(h0), afterMB: mb(await benchGc.settledHeap(send)) };
                /* #225 3G: an lm-profile capture that is not comparable makes the run not valid */
                const inc = profileIncomparable(runs[runs.length - 1].extra);
                if (inc) { runs[runs.length - 1].incomparable = inc; console.log('    lm-profile capture not comparable (' + inc.join(', ') + '): timings INVALID'); }
                console.log('    extra: ' + String(JSON.stringify(runs[runs.length - 1].extra)).slice(0, 2000) + ' (heap after GC ' + JSON.stringify(runs[runs.length - 1].extraHeap) + ')');
            }
            let hot: { fn: string; at: string; ms: number }[] | null = null;
            if (has('--profile')) {
                const pr = await send('Profiler.stop') as { profile?: CpuProfile } | undefined;
                hot = topFunctions(pr && pr.profile, 25);
            }
            const r = pickRepeat(runs);
            if (hot) { r.profile = hot; hot.slice(0, 12).forEach((h) => console.log('    ' + h.ms + ' ms  ' + h.fn + '  ' + h.at)); }
            if (!has('--no-gc')) {
                r.gc = await benchGc.gcWindow(send, gcTrace, measure, spec.name, opt('--gc-dump', '') || undefined);
                console.log(benchGc.gcText(r.gc));
            }
            if (has('--alloc-profile')) {
                /* frozen world: no packets, the same cells keep drawing (jelly included) */
                await evalJs('LMBenchDense.pause(true), true');
                await sleep(500);
                await send('HeapProfiler.enable');
                await send('HeapProfiler.collectGarbage');
                await send('HeapProfiler.startSampling', { samplingInterval: 1024, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
                const fr = await evalJs<{ frames: number; ms: number }>('new Promise(function (r) { var n = 0, t0 = performance.now(); function f() { n++; var t = performance.now() - t0; if (t < ' + measure + ') requestAnimationFrame(f); else r({ frames: n, ms: t }); } requestAnimationFrame(f); })');
                const sp = await send('HeapProfiler.stopSampling'), prof = sp ? sp['profile'] : null;
                await send('HeapProfiler.disable');
                await evalJs('LMBenchDense.pause(false), true');
                const secs = fr.ms / 1000, a = topAllocations(prof && typeof prof === 'object' && 'head' in prof ? prof.head : null, secs, 25);
                r.alloc = { secs: Math.round(secs * 100) / 100, frames: fr.frames, totalKBps: a.totalKBps, perFrameKB: fr.frames ? Math.round(a.totalKBps * secs / fr.frames * 100) / 100 : 0, top: a.top };
                console.log('    frozen allocation: ' + a.totalKBps + ' kB/s (' + Math.round(a.totalKBps / 1024 * 100) / 100 + ' MB/s), ' + r.alloc.perFrameKB + ' kB per frame, ' + fr.frames + ' frames');
                a.top.slice(0, 12).forEach((h) => console.log('    ' + h.kBps + ' kB/s  ' + h.fn + '  ' + h.at));
            }
            if (repeat > 1) r.repeats = runs.map((x) => ({
                fps: x.fps, frameP50: x.frameMs.p50, frameP95: x.frameMs.p95, frameP99: x.frameMs.p99,
                renderP50: x.renderMs.p50, renderP95: x.renderMs.p95, glShare: x.glShare,
                samples: x.frames, longTasks: x.longTasks ? { count: x.longTasks.count, msPerSec: x.longTasks.msPerSec, max: x.longTasks.max } : undefined,
                backend: x.backend, valid: repeatValid(x, runs), calibrationMs: calibOf.get(x), profiler: x.profiler, rafIntervalsMs: x.rafIntervalsMs
            }));
            gpu = r.gpu; canvas = r.canvas.join('x'); dpr = r.dpr;
            if (capture) {
                /* (a capture that throws leaves no picture: none of an earlier run with the same --label stays) */
                const png = path.join(outDir, spec.name + '.png');
                fs.rmSync(png, { force: true });
                fs.rmSync(path.join(outDir, spec.name + '-page.png'), { force: true });
                const cap = JSON.parse(await evalJs<string>('LMBenchDense.capture().then(function (c) { return JSON.stringify(c); })')) as { png: string; gl: boolean; layers: string[]; world: unknown; backend: string; pixiFrames: number; gpuWaitMs?: number };
                fs.writeFileSync(png, Buffer.from(cap.png.split(',')[1], 'base64'));
                /* GPU admission is recorded, not required: Canvas2D and PixiJS canvas captures stay valid pictures */
                const requested = queryBackend(query), admitted = cap.backend === requested && cap.backend !== 'canvas2d' && cap.pixiFrames > 0;
                r.capture = { file: path.relative(outRoot, png).replace(/\\/g, '/'), gl: cap.gl, layers: cap.layers, world: cap.world, backend: cap.backend, pixiFrames: cap.pixiFrames, gpuWaitMs: cap.gpuWaitMs, requested, admitted };
                console.log('    dense capture: GPU admission ' + (admitted ? 'yes' : 'no') + ' (requested ' + requested + ', drew ' + cap.backend + ', ' + cap.pixiFrames + ' PixiJS frames; GPU caught up in ' + cap.gpuWaitMs + ' ms)');
                /* the page shot is extra: headless Chrome on WebGPU may never answer it (a run stopped for
                 * good after a scene); without an answer in 20 s the scene has no -page.png. It waits on the
                 * GPU as the capture's readback does, so the page's frames are held and the GPU has caught up
                 * first (LMBenchDense.frameHold, holdFrames of lib/bench-scene.js) */
                let shot: { data?: string } | undefined;
                try {
                    await evalJs<number>('LMBenchDense.frameHold(true)');
                    shot = await within(send('Page.captureScreenshot', { format: 'png' }), 20000) as { data?: string } | undefined;
                } catch (e: unknown) {
                    console.log('    page screenshot: ' + (e instanceof Error ? e.message : String(e)) + ', skipped');
                } finally { await evalJs<number>('LMBenchDense.frameHold(false)'); }
                if (!shot) console.log('    page screenshot: no answer in 20 s, skipped');
                if (shot && shot.data) fs.writeFileSync(path.join(outDir, spec.name + '-page.png'), Buffer.from(shot.data, 'base64'));
                const prevPng = prevDir ? path.join(prevDir, spec.name + '.png') : null;
                if (prevPng && fs.existsSync(prevPng)) {
                    r.diff = await evalJs<{ sizeDiffers?: boolean; max: number; differingPct: number }>('LMBenchDense.diffImages(' + JSON.stringify('data:image/png;base64,' + fs.readFileSync(prevPng).toString('base64')) + ', ' + JSON.stringify(cap.png) + ')');
                }
            }
            results.push(r);
            console.log(fmtRow(r, prevByName[r.name]));
        }
        let adapter: AdapterIdentity | null = null;
        try { adapter = JSON.parse(await evalJs<string>('(LMBenchDense.adapterInfo ? LMBenchDense.adapterInfo(' + webgpu + ') : Promise.resolve(null)).then(function (a) { return JSON.stringify(a); })')) as AdapterIdentity | null; } catch (_e) { adapter = null; }
        let aa: AaIdentity | null = null;
        try { aa = JSON.parse(await evalJs<string>(AA_EXPR)) as AaIdentity | null; } catch (_e) { aa = null; }
        let env: unknown = null;
        try { env = JSON.parse(await evalJs<string>(ENV_EXPR)); } catch (_e) { env = null; }
        const { pixi, cpu } = envMeta(env);
        await evalJs('LMBenchDense.stop(), true');
        calib.push(await evalJs<[number, number]>(speed));
        /* CPU: the slower of before and after, how busy the machine was during the run; GPU: after
         * only (before, the page is still uploading skins and fonts: 15-30x slower) */
        const calibrationMs = Math.max(calib[0][0], calib[1][0]), calibrationGpuMs = calib[1][1];
        console.log('bench: machine speed check CPU ' + calib[0][0] + ' / ' + calib[1][0] + ' ms, GPU ' + calib[0][1] + ' / ' + calib[1][1] + ' ms (fixed workloads before / after; lower is faster)');
        const backends = results.map((r) => r && r.backend).filter((b): b is string => !!b);
        const backend = backends.length ? backends[0] : queryBackend(query);
        const meta: BenchMeta = { label, repo, head, version: B.VERSION, backend, query: query || null, browser, gpu, canvas, dpr, scale: B.VIEW.scale, warm, measure, repeat, vsync, gpuInFlight: B.GPU_IN_FLIGHT, compare: cmp || null, setup, errors: [...new Set(errors)], date: new Date().toISOString(), calibrationMs, calibrationGpuMs, calibrationBeforeMs: calib[0][0], calibrationAfterMs: calib[1][0], adapter, settings, aa,
            refreshHz, pixi, cpu, profiler: profAll, instrumented: instrumentedOf(has('--profile')) };
        fs.writeFileSync(path.join(outRoot, 'bench-' + label + '.json'), JSON.stringify({ meta, results }, null, 1));
        fs.writeFileSync(path.join(outRoot, 'bench-' + label + '.md'), summaryMd(meta, results, prev ? prevByName : null));
        console.log('bench: wrote ' + path.join(outRoot, 'bench-' + label + '.json') + ' and .md');
        if (meta.errors.length) { console.log('page errors:'); meta.errors.slice(0, 20).forEach((e) => console.log('  ' + e)); }
        sock.close();
        return 0;
    } finally { cleanup(); }
}

const api = { main, summaryMd, fmtRow, findChrome, topAllocations, queryBackend, wantsWebGPU, webgpuFlags, gpuFlags, settingsScript, aaText, within, repeatValid, pickRepeat,
    profileIncomparable, abOrder, abStat, abIncomparable, abNotRun, abSummary,
    profilerOf, profilerOn, parseProfiler, profilerText, instrumentedOf, abRefused, envMeta, displayText, PROF_EXPR, ENV_EXPR, MEASURE_LABELS };
Object.assign(module.exports, api);

if (require.main === module) {
    main(process.argv.slice(2)).then((c) => process.exit(c || 0), (e) => { console.error(e); process.exit(1); });
}
export = api;
