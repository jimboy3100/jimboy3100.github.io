/* Dense-world acceptance benchmark, in the page (window.LMBenchDense).
 *
 * Runs seeded synthetic worlds through the real client: the world is encoded as MultiOgar
 * private-server packets (the layout ogario/modules/practice-sim.js uses) and fed to
 * legendmod.handleMessage through a stand-in socket, as the Practice arena does. A second
 * socket is a real multibox unit (spect.js Spect) on a stand-in socket, fed in the unit
 * layout. Nothing is sent to any server. Camera position and zoom are fixed for every scene.
 *
 * From the browser console of the game page:
 *   $.getScript('https://www.legendmod.ml/developers/tests/lib/bench-scene.js').then(function () {
 *       LMBenchDense.runAll('quick').then(function (r) { console.log(LMBenchDense.summary(r)); });
 *   });
 * It leaves the current server like a replay or the Practice arena does.
 * node developers/tests/lib/bench-client.js drives the same code in headless Chrome.
 * In Node (require) only the pure parts load: scenes, world, packets, statistics. */
interface SceneInput {
    bodies: number;
    food: number;
    sockets?: number;
    jelly?: boolean;
    labels?: boolean;
    layout?: string;
    sizeMul?: number;
    seed?: number;
    socketIds?: boolean;
    bots?: number;
    botSkins?: boolean;
    teams?: boolean;
    shadowZoom?: boolean;
    spectate?: boolean;
    zoom?: number;
    name?: string;
}
interface SceneSpec {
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
    /* #142: Teams with a pie (matrix('teams')); only set when on, so the other scenes' specs stay as they were */
    teams?: boolean;
    /* #142: classic cells, cell shadows and an easing zoom (matrix('shadowzoom')); only set when on */
    shadowZoom?: boolean;
    /* #201: the main connection spectates (no own cell, isSpectateEnabled); only set when on (matrix('spectate')) */
    spectate?: boolean;
    /* #222: the camera's scale times zoom, a close view of the balls (matrix('legend3d')); only set when not 1 */
    zoom?: number;
}
interface SimOwn {
    id: number;
    x: number;
    y: number;
    r: number;
    vx: number;
    vy: number;
    color: [number, number, number];
    name: string;
    unit: number;
    skin?: null;
    _new?: boolean;
}
interface SimBody {
    id: number;
    x: number;
    y: number;
    r: number;
    vx: number;
    vy: number;
    virus: boolean;
    color: number[];
    name: string;
    skin?: string | null;
    pl?: number;
    _new?: boolean;
}
interface SimFood {
    id: number;
    x: number;
    y: number;
    r: number;
    color: number[];
    _new?: boolean;
}
interface SimWorld {
    spec: SceneSpec;
    rnd: () => number;
    tick: number;
    nextId: number;
    bodies: SimBody[];
    food: SimFood[];
    own: SimOwn[];
    vw: number;
    vh: number;
    removedFood: number[];
    addedFood: SimFood[];
    removedBodies: number[];
    players: number;
    foodSpan?: [number, number];
    box?: [number, number];
    views?: number[][];
    sent?: Set<number>[];
    botAcc?: number;
}
interface DistStats {
    n: number;
    mean: number;
    p50: number;
    p95: number;
    p99: number;
    max: number;
}
interface ScopeTracker {
    on: boolean;
    names: readonly string[];
    acc: Float64Array;
    cnt: Float64Array;
    lost: number;
    b(id: string | number): number;
    e(d: number): void;
    reset(): void;
    depth(): number;
}
interface FakeSocket {
    readyState: number;
    OPEN: number;
    CONNECTING: number;
    CLOSING: number;
    CLOSED: number;
    binaryType: string;
    bufferedAmount: number;
    url: string;
    _lwIntegrity: boolean;
    _lmBench: boolean;
    onopen: (() => void) | null;
    onmessage: ((ev: { data: ArrayBuffer }) => void) | null;
    onclose: (() => void) | null;
    onerror: (() => void) | null;
    send(): void;
    close(): void;
}
type LmGameMode = typeof window.legendmod.gameMode;
type LmLegendMod = typeof window.legendmod;
type LmDrawRender = DrawRender;
type LmScope = Record<string, unknown>;
type BenchUnit = Spect & { _lmBench?: boolean; _lmBenchCam?: ArrayBuffer; flushCellsData?(): void };
type WrappedEntry = [Record<string, unknown>, string, (...args: unknown[]) => unknown, boolean, (...args: unknown[]) => unknown];
/* the WebGPU and PixiJS state views it reads: bench-scene-types.d.ts */
interface BenchSession {
    spec: SceneSpec;
    errors: number;
    acc: number;
    last: number;
    paused: boolean;
    units: BenchUnit[];
    frameRender: number;
    frameRendered?: boolean;
    packetIncl: number;
    prepareAttempts?: number;
    presentAttempts?: number;
    presents?: number;
    presentFailures?: number;
    wrapped?: WrappedEntry[];
    unPixi?: (() => void) | null;
    missing?: string[];
    unCam?: () => void;
    prevSpec?: boolean;
    prevSettings?: Record<string, unknown>;
    settings?: Record<string, unknown>;
    prev: { ws: string | null; token: string; serverType: LmServerType | undefined; integrity: boolean; connectionIntegrity: boolean; gameMode: LmGameMode };
    sc: ScopeTracker;
    prevScope: LmScope | null | undefined;
    random: () => number;
    rec: { slot: number | null | undefined; live: boolean | undefined };
    sock?: FakeSocket;
    w: SimWorld;
    prevFull?: boolean | undefined;
    socketsRequested?: number;
    socketsActual?: number;
    timer?: ReturnType<typeof setInterval>;
    pieAt?: number;
    prevPie?: number[] | undefined;
}
interface BenchCountStats {
    frames: number;
    draws: number;
    glCalls: number;
    vertices: number;
    instances: number;
    uploadBytes: number;
    bufferAllocBytes: number;
    unknownUploadRanges: number;
    unknownTexUploads: number;
    copyTexPixels: number;
    uploads: number;
    uploadMs: number;
    textRasters: number;
    ctxCalls: number;
    ctxDraws: number;
    ctxArcs: number;
    jellyCells: number;
    pointsSubmitted: number;
    pointsIndexed: number;
    glFrames: number;
    submits: number;
    gpuMs: number;
    gpuFrames: number;
    gpuDrainMs: number;
    [k: string]: number;
}
/* the per-frame counts of a scene; null: not measurable on this backend (n/a, not 0) */
type BenchCountsOut = { [K in keyof BenchCountStats]: number | null };
interface BenchRunResult {
    name: string;
    spec: SceneSpec;
    version: number;
    backend: string;
    gpu: string;
    dpr: number;
    canvas: [number, number];
    scale: number;
    settings: Record<string, unknown>;
    sockets: { requested: number | undefined; actual: number | undefined };
    frames: number;
    secs: number;
    fps: number;
    ticksPerSec: number;
    glShare: number;
    whyCounts: Record<string, number> | null;
    present: { prepareAttempts: number; presentAttempts: number; presents: number; presentFailures: number; zeroRenderFrames: number; gpuPaced: number };
    frameMs: DistStats;
    renderMs: DistStats;
    packetMsPerSec: number;
    longTasks: { supported: boolean; count: number; ms: number; max: number; msPerSec: number };
    stages: Record<string, { msPerFrame: number; calls: number }>;
    stagesTotalMsPerFrame?: number;
    counts: BenchCountsOut;
    world: { cells: number; food: number; foodMulti: number; removed: number; own: number; unitOwn: number; visibleCells?: number };
    foodObs: { observations: number; main: number; multi: number; drawn: number; unique: number; extra: number };
    heapMB: { before: number | null; after: number | null };
    errors: number;
    missingStages: string[] | undefined; rafIntervalsMs?: number[] | undefined; /* --raw-intervals only */
    pixi: BenchPixiCounters | null;
}
interface CaptureOut {
    png: string;
    w: number;
    h: number;
    layers: string[];
    world?: ReturnType<() => { cells: number; food: number; foodMulti: number; removed: number; own: number; unitOwn: number; visibleCells?: number }>;
    gl?: boolean; backend?: string; pixiFrames?: number; gpuWaitMs?: number;
}
/* what the dense capture's frames use of the renderer (denseFrames; LmDrawRender, or a fake in a test) */
interface DenseFramesDr { _lmPixi?: unknown; renderFrame(): void; _lmPixiPresent(): boolean | void; _lmPixiActive?: () => boolean }
interface LayerView { id: string; tagName: string }
/* the page's frame loop as the dense capture holds it (holdFrames; LmDrawRender, or a fake in a test) */
interface FrameHoldDr { _lmFrameDue?: (ts: number) => boolean }
/* the WebGL2 fence calls of gpuCaughtUp (a WebGL2RenderingContext, or a fake in a test) */
interface FenceGl {
    SYNC_GPU_COMMANDS_COMPLETE: number; SYNC_STATUS: number; SIGNALED: number;
    fenceSync(condition: number, flags: number): WebGLSync | null; flush(): void; getSyncParameter(sync: WebGLSync, pname: number): unknown;
    deleteSync(sync: WebGLSync | null): void; isContextLost(): boolean;
}
interface BenchPureApi {
    VERSION: number;
    VIEW: { w: number; h: number; scale: number };
    GPU_IN_FLIGHT: number;
    TICK_MS: number;
    makeRng(seed: number): () => number;
    scene(o: SceneInput): SceneSpec;
    matrix(kind?: string): SceneSpec[];
    createWorld(spec: SceneSpec): SimWorld;
    step(w: SimWorld): void;
    encodeUpdate(w: SimWorld, unit: number, fresh: boolean): ArrayBuffer;
    encodeClear(): ArrayBuffer;
    encodeBorder(): ArrayBuffer;
    encodeAddOwn(id: number): ArrayBuffer;
    sees(w: SimWorld, unit: number, c: { x: number; y: number }): boolean;
    seenFood(w: SimWorld, sockets: number): number;
    socketId(spec: SceneSpec | null | undefined, unit: number, id: number): number;
    percentile(sorted: readonly number[], p: number): number;
    dist(a: ArrayLike<number>): DistStats;
    createScopes(clock: () => number, names: readonly string[]): ScopeTracker;
    STAGES: readonly string[];
    WRAPS: readonly (readonly [string, string, string])[];
    calibrate(clock?: () => number): number;
    bufferPayloadBytes(k: string, a: ArrayLike<unknown>): number | null;
    rgba8TexturePayload(k: string, a: ArrayLike<unknown>): number | null;
    gpuWriteBufferBytes(a: ArrayLike<unknown>): number | null;
    gpuExtent(size: unknown): [number, number, number] | null;
    gpuTextureBytes(format: unknown, size: unknown): number | null;
    instrumentGPU(device: GpuDeviceView, st: BenchCountStats): () => void;
    detectBackend(dr: LmDrawRender | null | undefined): string;
    denseFrames(dr: DenseFramesDr, frames: number): number;
    holdFrames(dr: FrameHoldDr, due?: () => boolean): () => void;
    gpuPacer(getGl: () => FenceGl | null | undefined, maxInFlight: number): { due: () => boolean; drop: () => void };
    gpuCaughtUp(gl: FenceGl | null | undefined, wait: (ms: number) => Promise<void>, clock: () => number, limitMs: number, pollMs: number): Promise<number>;
    drawLayers<E extends LayerView>(x: { drawImage(e: E, dx: number, dy: number, dw: number, dh: number): void }, layers: readonly E[], W: number, H: number): void;
    pixiSlotFrame(slots: readonly (PixiSlotView | null)[], f: number, frame: number, W: number, H: number): PixiSlotFrame;
    pixiCounterAcc(): PixiCounterAcc;
    pixiCounterSnap(P: PixiCounterState): PixiCounterSnap;
    pixiCounters(s0: PixiCounterSnap | null, P: PixiCounterState | null | undefined, acc: PixiCounterAcc, frames: number): BenchPixiCounters | null;
}
interface BenchFullApi extends BenchPureApi {
    calibrateGpu(): number;
    adapterInfo(probe?: boolean): Promise<AdapterIdentity | null>;
    run(spec: SceneInput, opts?: { warmMs?: number; measureMs?: number; countFrames?: number }): Promise<BenchRunResult>;
    runAll(list?: string | SceneInput[], opts?: { warmMs?: number; measureMs?: number; countFrames?: number; onScene?: (r: BenchRunResult) => unknown }): Promise<BenchRunResult[]>;
    capture(opts?: { ticks?: number; frames?: number; settleMs?: number }): Promise<CaptureOut>;
    frameHold(on: boolean): Promise<number>;
    stop(): void;
    diffImages(a: string, b: string): Promise<{ sizeDiffers?: boolean; max?: number; mean?: number; differing?: number; differingPct?: number; over8?: number }>;
    summary(results: readonly BenchRunResult[]): string;
    state(): { on: boolean; name?: string; tick?: number; errors?: number; units?: number };
    pause(p?: boolean): void;
    cycle(o?: { n?: number }): Promise<BenchCycleRow[]>;
}
/* one warm-state cycle of LMBenchDense.cycle (115 P16 L7): the PixiJS states it waited for, then what it holds */
interface BenchCycleRow { cycle: number; states: string[]; backend: string; heapMB: number; text: number; pxOff: number; pxArcs: number; slots: number; textures: number }
interface BenchWindowRoot {
    LMBenchDense?: BenchFullApi;
}

(function (root: unknown) {
    'use strict';
    var VERSION = 3;

    /* ------------------------------------------------------------------ */
    /* Pure parts (also used by developers/tests/bench-dense.js in Node)   */
    /* ------------------------------------------------------------------ */

    function makeRng(seed: number): () => number {
        var s = (seed >>> 0) || 1;
        return function () {
            s = (Math.imul(s, 48271) % 2147483647 + 2147483647) % 2147483647;
            return (s - 1) / 2147483646;
        };
    }

    var VIEW = { w: 1600, h: 900, scale: 0.4 };
    var TICK_MS = 40;
    var MAP_HALF = 7071;
    var PALETTE = [[255, 64, 64], [64, 160, 255], [80, 220, 120], [255, 200, 40], [190, 90, 255], [255, 130, 40], [40, 220, 220], [240, 90, 170]];

    function scene(o: SceneInput): SceneSpec {
        var s: SceneSpec = {
            name: '',
            bodies: o.bodies | 0, food: o.food | 0, sockets: o.sockets || 1, jelly: o.jelly !== false, labels: o.labels !== false,
            layout: o.layout || 'spread', sizeMul: o.sizeMul || 1, seed: o.seed || 4242,
            socketIds: !!o.socketIds, bots: +(o.bots || 0) || 0, botSkins: o.botSkins !== false
        };
        if (o.teams) s.teams = true;
        if (o.shadowZoom) s.shadowZoom = true;
        if (o.spectate) s.spectate = true;
        if (o.zoom && o.zoom > 0 && o.zoom !== 1) s.zoom = +o.zoom;
        s.name = o.name || ('b' + s.bodies + '-f' + s.food + '-s' + s.sockets + (s.jelly ? '' : '-nojelly') + (s.labels ? '' : '-nolabels') +
            (s.layout !== 'spread' ? '-' + s.layout : '') + (s.sizeMul !== 1 ? '-x' + s.sizeMul : '') + (s.socketIds ? '-ids' : '') + (s.bots ? '-bots' + s.bots + (s.botSkins ? '' : '-noskins') : '') +
            (s.teams ? '-teams' : '') + (s.shadowZoom ? '-shadowzoom' : '') + (s.zoom ? '-z' + s.zoom : '') + (s.spectate ? '-spec' : ''));
        return s;
    }
    var BOT_SKINS = ('2ch,4chan,8ch,9gag,alan,alaska,argentina,asiatic,australia,austria,ayy-lmao,bait,bangladesh,bart,beavis,belarus,belgium,' +
        'boris,bosnia,botswana,brazil,bread,brian,bulgaria,bush,byzantium,cambodia,canada,chile,china,cia,cobra,confederate,croatia,croco,cuba,' +
        'denmark,doge,dollar,doraemon,earth,estonia,european-union,facebook,facepunch,finland,france,french-kingdom,german-empire,germany,greece,' +
        'greyzilla,heisenberg,homer,hong-kong,horror,hungary,illuminati,imperial-japan,india,indiana,indonesia,iran,iraq,ireland,israel,italy,' +
        'jamaica,japan,latvia,lithuania,luigi,luxembourg,mario,mars,mexico,nasa,netherlands,nigeria,ninja,north-korea,norway,pakistan,peru,' +
        'poland,portugal,prussia,python,quebec,reddit,romania,scotland,slovakia,somalia,sonic,spain,superman,sweden,switzerland,thailand,' +
        'vendetta,venezuela,watermelon,yoda,yugoslavia,zelda').split(',').map(function (n) { return 'https://www.legendmod.ml/agario/live/flags/' + n + '.png'; });

    function matrix(kind?: string): SceneSpec[] {
        var out: SceneSpec[] = [];
        if (kind === 'bots') {
            out.push(scene({ bodies: 150, food: 2000 }), scene({ bodies: 150, food: 2000, bots: 0.004, botSkins: false }),
                scene({ bodies: 150, food: 2000, bots: 0.0001 }), scene({ bodies: 150, food: 2000, bots: 0.004 }));
            return out;
        }
        /* #142: the 1p scenes of the protocol in Teams with a 3-team pie, redrawn every 2 s as opcode 50 does */
        if (kind === 'teams') return [scene({ bodies: 100, food: 2000, teams: true }), scene({ bodies: 1000, food: 10000, teams: true })];
        /* #142: the 1p scenes of the protocol with classic cells, cell shadows on and the zoom easing
         * (+-5 % every 6 s), so the viruses' shadow pictures meet a new scale in each frame */
        if (kind === 'shadowzoom') return [scene({ bodies: 100, food: 2000, jelly: false, shadowZoom: true }), scene({ bodies: 1000, food: 10000, jelly: false, shadowZoom: true })];
        /* #201: the same world spectated: ordinary (Classic and Jelly), food-heavy, dense crowd, skins and
         * labels, Full Map 16 tiles (3D Graphics or not: the run's --settings) */
        if (kind === 'spectate') {
            var sp: SceneInput[] = [{ bodies: 100, food: 2000, jelly: false }, { bodies: 100, food: 2000 }, { bodies: 1000, food: 10000, jelly: false },
                { bodies: 500, food: 2000, layout: 'crowd', jelly: false }, { bodies: 150, food: 2000, bots: 0.0001, jelly: false },
                { bodies: 400, food: 10000, layout: 'fullmap', sockets: 16, socketIds: true, jelly: false }];
            sp.forEach(function (o) {
                out.push(scene(Object.assign({}, o, { spectate: true })));
            });
            return out;
        }
        /* #222 Legend 3D: close views (2.5 times the fixed zoom) of skinned, named balls with viruses and
         * food, Classic and Jelly, played and spectated; then the dense crowd at the fixed zoom */
        if (kind === 'legend3d') return [scene({ bodies: 150, food: 2000, bots: 0.0001, jelly: false, zoom: 2.5 }), scene({ bodies: 150, food: 2000, bots: 0.0001, zoom: 2.5 }),
            scene({ bodies: 150, food: 2000, bots: 0.0001, jelly: false, zoom: 2.5, spectate: true }), scene({ bodies: 100, food: 2000, zoom: 2.5 }),
            scene({ bodies: 500, food: 2000, layout: 'crowd', jelly: false }), scene({ bodies: 500, food: 2000, layout: 'crowd' })];
        if (kind === 'fullmap') return [scene({ bodies: 400, food: 10000, layout: 'fullmap', sockets: 16, socketIds: true }),
            scene({ bodies: 400, food: 10000, layout: 'fullmap', sockets: 1, socketIds: true })];
        /* the measurement protocol (issue 115): 1p/2p/3p, crowd, Full Map 16 tiles and single, a 6-unit multibox, skin churn */
        if (kind === 'protocol') return matrix('quick').concat(matrix('fullmap').slice(1),
            [scene({ bodies: 1000, food: 10000, sockets: 6 }), scene({ bodies: 150, food: 2000, bots: 0.004 })]);
        if (kind === 'quick') {
            out.push(scene({ bodies: 100, food: 2000 }), scene({ bodies: 1000, food: 10000 }), scene({ bodies: 1000, food: 10000, sockets: 2 }),
                scene({ bodies: 500, food: 2000, layout: 'crowd' }), scene({ bodies: 1000, food: 10000, sockets: 3 }),
                scene({ bodies: 400, food: 10000, layout: 'fullmap', sockets: 16, socketIds: true }));
            return out;
        }
        var B = [100, 500, 1000, 2000], F = [2000, 10000];
        if (kind === 'full') {
            B.forEach(function (b) {
                F.forEach(function (f) {
                    [1, 2].forEach(function (k) {
                        [true, false].forEach(function (j) { [true, false].forEach(function (l) { out.push(scene({ bodies: b, food: f, sockets: k, jelly: j, labels: l })); }); });
                    });
                });
            });
        } else {
            B.forEach(function (b) { F.forEach(function (f) { out.push(scene({ bodies: b, food: f })); }); });
            out.push(scene({ bodies: 1000, food: 10000, jelly: false }), scene({ bodies: 1000, food: 10000, labels: false }),
                scene({ bodies: 1000, food: 10000, jelly: false, labels: false }), scene({ bodies: 1000, food: 10000, sockets: 2 }),
                scene({ bodies: 2000, food: 10000, sockets: 2 }));
        }
        out.push(scene({ bodies: 1000, food: 2000, layout: 'crowd' }), scene({ bodies: 1000, food: 2000, layout: 'crowd', jelly: false }),
            scene({ bodies: 1500, food: 2000, sizeMul: 2.5 }), scene({ bodies: 2000, food: 10000, layout: 'wide' }));
        return out;
    }

    function createWorld(spec: SceneSpec): SimWorld {
        var rnd = makeRng(spec.seed + spec.bodies * 7 + spec.food * 3 + (spec.layout === 'crowd' ? 11 : 0));
        var vw = VIEW.w / VIEW.scale, vh = VIEW.h / VIEW.scale;
        var w: SimWorld = { spec: spec, rnd: rnd, tick: 0, nextId: 10, bodies: [], food: [], own: [], vw: vw, vh: vh, removedFood: [], addedFood: [], removedBodies: [], players: 0 };
        w.own.push({ id: 1, x: 0, y: 0, r: 150, vx: 0, vy: 0, color: [0, 200, 255], name: 'Bench', unit: 0 });
        if (spec.sockets > 1 && spec.layout !== 'fullmap') w.own.push({ id: 2, x: 700, y: 120, r: 130, vx: 0, vy: 0, color: [255, 120, 0], name: 'Unit', unit: 1 });
        if (spec.sockets > 2 && spec.layout !== 'fullmap') w.own.push({ id: 3, x: -700, y: -120, r: 120, vx: 0, vy: 0, color: [160, 80, 255], name: 'Unit 2', unit: 2 });
        /* P4..P6 (a 6-unit multibox, #74 release matrix P6): above, below and at the main player */
        if (spec.sockets > 3 && spec.layout !== 'fullmap') w.own.push({ id: 4, x: 150, y: 520, r: 110, vx: 0, vy: 0, color: [80, 220, 120], name: 'Unit 3', unit: 3 });
        if (spec.sockets > 4 && spec.layout !== 'fullmap') w.own.push({ id: 5, x: -150, y: -520, r: 100, vx: 0, vy: 0, color: [240, 220, 60], name: 'Unit 4', unit: 4 });
        if (spec.sockets > 5 && spec.layout !== 'fullmap') w.own.push({ id: 6, x: 260, y: -60, r: 90, vx: 0, vy: 0, color: [240, 80, 160], name: 'Unit 5', unit: 5 });
        var crowd = spec.layout === 'crowd', wide = spec.layout === 'wide', full = spec.layout === 'fullmap', span = wide ? 4 : 1.25;
        var spanX = crowd ? 2600 : full ? 2 * MAP_HALF - 400 : vw * span, spanY = crowd ? 2000 : full ? 2 * MAP_HALF - 400 : vh * span;
        function size(): number {
            var r = rnd(), s: number;
            if (r < 0.7) s = 32 + rnd() * 50; else if (r < 0.95) s = 82 + rnd() * 170; else s = 250 + rnd() * 450;
            return Math.round(s * spec.sizeMul);
        }
        var made = 0, player = 0;
        while (made < spec.bodies) {
            var r = rnd();
            if (r < 0.08) {
                w.bodies.push({ id: w.nextId++, x: (rnd() - 0.5) * spanX, y: (rnd() - 0.5) * spanY, r: 100, vx: 0, vy: 0, virus: true, color: [51, 255, 51], name: '' });
                made++;
                continue;
            }
            player++;
            var n = 1 + ((rnd() * 8) | 0), cx = (rnd() - 0.5) * spanX, cy = (rnd() - 0.5) * spanY;
            if (!crowd && !full && rnd() < 0.06) cx = (rnd() < 0.5 ? -1 : 1) * (vw / 2 + 600 + rnd() * 1500);
            var col = PALETTE[(rnd() * PALETTE.length) | 0], nick = spec.bots ? 'Bot ' + player : 'P' + player, vx = (rnd() - 0.5) * 16, vy = (rnd() - 0.5) * 16;
            var skin = spec.bots && spec.botSkins ? BOT_SKINS[player % BOT_SKINS.length] : null;
            var coincident = rnd() < 0.15, s0 = size();
            for (var k = 0; k < n && made < spec.bodies; k++, made++) {
                var s1 = coincident ? s0 : size();
                var px = coincident ? cx : cx + (rnd() - 0.5) * 500, py = coincident ? cy : cy + (rnd() - 0.5) * 500;
                w.bodies.push({ id: w.nextId++, x: Math.round(px), y: Math.round(py), r: s1, vx: vx, vy: vy, virus: false, color: col, name: nick, skin: skin, pl: player });
            }
        }
        w.players = player;
        var fx = full ? 2 * MAP_HALF - 40 : vw * (wide ? 4 : 1.5), fy = full ? 2 * MAP_HALF - 40 : vh * (wide ? 4 : 1.5);
        for (var f = 0; f < spec.food; f++) w.food.push(newFood(w, fx, fy));
        w.foodSpan = [fx, fy];
        w.box = full ? [MAP_HALF - 2700, MAP_HALF - 2700] : [crowd ? 1400 : vw * (wide ? 2 : 0.7), crowd ? 1100 : vh * (wide ? 2 : 0.7)];
        if (full) {
            w.views = [[-vw * 0.6, -vh * 0.6, vw * 0.6, vh * 0.6]];
            w.sent = [];
            for (var q = 0; q < spec.sockets; q++) w.sent.push(new Set());
        }
        return w;
    }
    function newFood(w: SimWorld, fx: number, fy: number): SimFood {
        var rnd = w.rnd;
        return { id: w.nextId++, x: Math.round((rnd() - 0.5) * fx), y: Math.round((rnd() - 0.5) * fy), r: 10 + ((rnd() * 4) | 0), color: PALETTE[(rnd() * PALETTE.length) | 0] };
    }
    function step(w: SimWorld): void {
        w.tick++;
        var bx = w.box![0], by = w.box![1], i: number;
        for (i = 0; i < w.bodies.length; i++) {
            var b = w.bodies[i];
            if (b.virus) continue;
            b.x += b.vx; b.y += b.vy;
            if (b.x > bx + 2500 || b.x < -bx - 2500) b.vx = -b.vx;
            else if ((b.x > bx && b.vx > 0 && Math.abs(b.x) < bx + 200) || (b.x < -bx && b.vx < 0 && Math.abs(b.x) < bx + 200)) b.vx = -b.vx;
            if ((b.y > by && b.vy > 0) || (b.y < -by && b.vy < 0)) b.vy = -b.vy;
        }
        var grow = Math.max(1, Math.round(w.bodies.length * 0.03));
        for (i = 0; i < grow; i++) {
            var g = w.bodies[(w.rnd() * w.bodies.length) | 0];
            if (g && !g.virus) g.r = Math.max(32, g.r + (w.rnd() < 0.7 ? 1 + ((w.rnd() * 3) | 0) : -2));
        }
        w.removedFood.length = 0; w.addedFood.length = 0;
        w.removedBodies.length = 0;
        if (w.spec.bots) {
            for (i = 0; i < w.bodies.length; i++) w.bodies[i]._new = false;
            var deaths = w.spec.bots * w.players, pick: SimBody;
            w.botAcc = (w.botAcc || 0) + deaths;
            while (w.botAcc >= 1) {
                w.botAcc--;
                pick = w.bodies[(w.rnd() * w.bodies.length) | 0];
                if (!pick || pick.virus) continue;
                var dead = pick.pl, np = ++w.players, nx = (w.rnd() - 0.5) * w.box![0] * 2, ny = (w.rnd() - 0.5) * w.box![1] * 2;
                for (var d = 0; d < w.bodies.length; d++) {
                    var bd = w.bodies[d];
                    if (bd.pl !== dead) continue;
                    w.removedBodies.push(bd.id);
                    bd.id = w.nextId++; bd.pl = np; bd.name = 'Bot ' + np; bd.skin = w.spec.botSkins ? BOT_SKINS[np % BOT_SKINS.length] : null;
                    bd.x = Math.round(nx + (w.rnd() - 0.5) * 300); bd.y = Math.round(ny + (w.rnd() - 0.5) * 300); bd._new = true;
                }
            }
        }
        var churn = Math.max(1, Math.round(w.food.length * 0.005));
        for (i = 0; i < churn && w.food.length; i++) {
            var at = (w.rnd() * w.food.length) | 0;
            w.removedFood.push(w.food[at].id);
            w.food[at] = newFood(w, w.foodSpan![0], w.foodSpan![1]);
            w.addedFood.push(w.food[at]);
        }
    }

    interface WriterInstance {
        b: Uint8Array;
        n: number;
        room(k: number): void;
        u8(v: number): void;
        u16(v: number): void;
        u32(v: number): void;
        i32(v: number): void;
        f64(v: number): void;
        f32(v: number): void;
        str(s: string | null | undefined): void;
        done(): ArrayBuffer;
    }
    function Writer(this: WriterInstance): void { this.b = new Uint8Array(1 << 16); this.n = 0; }
    (Writer.prototype as WriterInstance).room = function (this: WriterInstance, k: number): void {
        if (this.n + k <= this.b.length) return;
        var nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k + 1024));
        nb.set(this.b.subarray(0, this.n));
        this.b = nb;
    };
    (Writer.prototype as WriterInstance).u8 = function (this: WriterInstance, v: number): void { this.room(1); this.b[this.n++] = v & 255; };
    (Writer.prototype as WriterInstance).u16 = function (this: WriterInstance, v: number): void { this.room(2); this.b[this.n++] = v & 255; this.b[this.n++] = (v >>> 8) & 255; };
    (Writer.prototype as WriterInstance).u32 = function (this: WriterInstance, v: number): void { this.room(4); for (var i = 0; i < 4; i++) this.b[this.n++] = (v >>> (8 * i)) & 255; };
    (Writer.prototype as WriterInstance).i32 = function (this: WriterInstance, v: number): void { this.u32(v | 0); };
    (Writer.prototype as WriterInstance).f64 = function (this: WriterInstance, v: number): void { this.room(8); new DataView(this.b.buffer, this.n, 8).setFloat64(0, v, true); this.n += 8; };
    (Writer.prototype as WriterInstance).f32 = function (this: WriterInstance, v: number): void { this.room(4); new DataView(this.b.buffer, this.n, 4).setFloat32(0, v, true); this.n += 4; };
    (Writer.prototype as WriterInstance).str = function (this: WriterInstance, s: string | null | undefined): void {
        var strVal = String(s || '');
        this.room(strVal.length + 1);
        for (var i = 0; i < strVal.length; i++) this.b[this.n++] = strVal.charCodeAt(i) & 127;
        this.b[this.n++] = 0;
    };
    (Writer.prototype as WriterInstance).done = function (this: WriterInstance): ArrayBuffer { return this.b.slice(0, this.n).buffer; };
    var WriterCtor = Writer as unknown as new () => WriterInstance;

    function encodeClear(): ArrayBuffer { return new Uint8Array([18]).buffer; }
    function encodeBorder(): ArrayBuffer { var b = new WriterCtor(); b.u8(64); b.f64(-MAP_HALF); b.f64(-MAP_HALF); b.f64(MAP_HALF); b.f64(MAP_HALF); return b.done(); }
    function encodeCamera(x: number, y: number, scale: number): ArrayBuffer { var b = new WriterCtor(); b.u8(17); b.f32(x); b.f32(y); b.f32(scale); return b.done(); }
    function encodeAddOwn(id: number): ArrayBuffer { var b = new WriterCtor(); b.u8(32); b.u32(id); return b.done(); }
    var UNIT_ID_SHIFT = 1000000;
    function socketId(spec: SceneSpec | null | undefined, unit: number, id: number): number { return unit > 0 && spec && spec.socketIds ? id + UNIT_ID_SHIFT * unit : id; }

    function sees(w: SimWorld, unit: number, c: { x: number; y: number }): boolean {
        if (w.views) {
            var v = w.views[unit];
            return !!v && c.x >= v[0] && c.x <= v[2] && c.y >= v[1] && c.y <= v[3];
        }
        /* units 1 and 2: right and left; 3 and 4 (6-unit multibox): below and above; 0 and 5: all */
        return unit === 1 ? c.x > -300 : unit === 2 ? c.x < 300 : unit === 3 ? c.y > -300 : unit === 4 ? c.y < 300 : true;
    }
    function seenFood(w: SimWorld, sockets: number): number {
        var n = 0;
        for (var i = 0; i < w.food.length; i++) {
            for (var u = 0; u < sockets; u++) if (sees(w, u, w.food[i])) { n++; break; }
        }
        return n;
    }
    function encodeUpdate(w: SimWorld, unit: number, fresh: boolean): ArrayBuffer {
        var b = new WriterCtor(), main = unit === 0, i: number, c: SimOwn | SimBody | SimFood, sent = w.sent ? w.sent[unit] : null, gone: number[] | null = sent ? [] : null;
        b.u8(16);
        b.u16(0);
        function cell(c: { id: number; x: number; y: number; r: number; color: number[]; name?: string; skin?: string | null; _new?: boolean }, type: number): void {
            var isNew = fresh || c._new;
            if (sent) {
                if (!sent.has(c.id)) { sent.add(c.id); isNew = true; }
            }
            var flags = (main ? 0x80 : 0) | (type === 2 ? 1 : 0) | (isNew ? 2 : 0) | (isNew && c.skin ? 4 : 0) | (isNew && c.name ? 8 : 0);
            b.u32(socketId(w.spec, unit, c.id)); b.i32(Math.round(c.x)); b.i32(Math.round(c.y)); b.u16(Math.round(c.r)); b.u8(flags);
            if (flags & 2) {
                if (sent && unit > 0 && type === 0) { b.u8((c.color[0] + 37 * unit) & 255); b.u8((c.color[1] + 71 * unit) & 255); b.u8((c.color[2] + 13 * unit) & 255); }
                else { b.u8(c.color[0]); b.u8(c.color[1]); b.u8(c.color[2]); }
            }
            if (flags & 4) b.str(c.skin);
            if (flags & 8) b.str(c.name);
            if (main) { b.u16(type); b.u8(0); }
        }
        for (i = 0; i < w.own.length; i++) { var own = w.own[i]; if ((!w.views || own.unit === unit) && sees(w, unit, own)) cell(own, 0); }
        for (i = 0; i < w.bodies.length; i++) {
            var bd = w.bodies[i];
            if (sees(w, unit, bd)) cell(bd, bd.virus ? 2 : 0);
            else if (sent && sent.has(bd.id)) { sent.delete(bd.id); gone!.push(bd.id); }
        }
        if (fresh) { for (i = 0; i < w.food.length; i++) { c = w.food[i]; if (sees(w, unit, c)) cell(c, 1); } }
        else for (i = 0; i < w.addedFood.length; i++) { c = w.addedFood[i]; if (sees(w, unit, c)) { c._new = true; cell(c, 1); c._new = false; } }
        b.u32(0);
        var rem = fresh ? [] : w.removedBodies.length ? w.removedFood.concat(w.removedBodies) : w.removedFood;
        if (sent) {
            var mine: number[] = [];
            for (i = 0; i < rem.length; i++) if (sent.has(rem[i])) { sent.delete(rem[i]); mine.push(rem[i]); }
            rem = mine.concat(gone!);
        }
        b.u16(rem.length);
        for (i = 0; i < rem.length; i++) b.u32(socketId(w.spec, unit, rem[i]));
        return b.done();
    }

    function percentile(sorted: readonly number[], p: number): number {
        if (!sorted.length) return 0;
        var i = (sorted.length - 1) * p / 100, lo = Math.floor(i), hi = Math.ceil(i);
        return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
    }
    function dist(a: ArrayLike<number>): DistStats {
        var s = Array.prototype.slice.call(a).sort(function (x: number, y: number) { return x - y; }) as number[];
        var sum = 0;
        for (var i = 0; i < s.length; i++) sum += s[i];
        return { n: s.length, mean: r2(s.length ? sum / s.length : 0), p50: r2(percentile(s, 50)), p95: r2(percentile(s, 95)), p99: r2(percentile(s, 99)), max: r2(s.length ? s[s.length - 1] : 0) };
    }
    function r2(x: number): number { return Math.round(x * 100) / 100; }

    function bufferPayloadBytes(k: string, a: ArrayLike<unknown>): number | null {
        var d = (k === 'bufferData' ? a[1] : a[2]) as { byteLength: number; BYTES_PER_ELEMENT?: number } | number | null | undefined;
        if (d == null || typeof d === 'number') return 0;
        var bytes = d.byteLength;
        if (!Number.isSafeInteger(bytes) || bytes < 0) return null;
        if (a.length < 4) return bytes;
        var unit = d.BYTES_PER_ELEMENT || 1;
        var off = (a[3] === undefined ? 0 : a[3]) as number;
        var len = (a[4] === undefined ? 0 : a[4]) as number;
        if (!Number.isSafeInteger(off) || off < 0 || !Number.isSafeInteger(len) || len < 0 || off * unit > bytes) return null;
        var n = len === 0 ? bytes - off * unit : len * unit;
        return n <= bytes - off * unit ? n : null;
    }

    function rgba8TexturePayload(k: string, a: ArrayLike<unknown>): number | null {
        var w: number | undefined, h: number, d = 1, fmt: unknown, type: unknown, src: unknown;
        if (k === 'texImage2D') {
            if (a.length === 6) { fmt = a[3]; type = a[4]; src = a[5]; }
            else { w = a[3] as number; h = a[4] as number; fmt = a[6]; type = a[7]; src = a[8]; }
        } else if (k === 'texSubImage2D') {
            if (a.length === 7) { fmt = a[4]; type = a[5]; src = a[6]; }
            else { w = a[4] as number; h = a[5] as number; fmt = a[6]; type = a[7]; src = a[8]; }
        } else if (k === 'texImage3D') {
            w = a[3] as number; h = a[4] as number; d = a[5] as number; fmt = a[7]; type = a[8]; src = a[9];
        } else if (k === 'texSubImage3D') {
            w = a[5] as number; h = a[6] as number; d = a[7] as number; fmt = a[8]; type = a[9]; src = a[10];
        } else {
            return null;
        }
        if (src === null || typeof src === 'number') return 0;
        if (src === undefined) return null;
        if (fmt !== 0x1908 || type !== 0x1401) return null; /* RGBA + UNSIGNED_BYTE */
        if (w === undefined) {
            var img = src as { videoWidth?: number; naturalWidth?: number; displayWidth?: number; width?: number; videoHeight?: number; naturalHeight?: number; displayHeight?: number; height?: number };
            w = img.videoWidth || img.naturalWidth || img.displayWidth || img.width;
            h = (img.videoHeight || img.naturalHeight || img.displayHeight || img.height)!;
        }
        if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h!) || !Number.isSafeInteger(d) || w! < 0 || h! < 0 || d < 0) return null;
        var n = w! * h! * d * 4;
        return Number.isSafeInteger(n) ? n : null;
    }

    /* WebGPU GPUQueue.writeBuffer(buffer, bufferOffset, data, dataOffset?, size?): dataOffset and
     * size count elements of a typed array, bytes of an ArrayBuffer or DataView */
    function gpuWriteBufferBytes(a: ArrayLike<unknown>): number | null {
        var d = a[2] as { byteLength: number; BYTES_PER_ELEMENT?: number } | null | undefined;
        if (!d || typeof d !== 'object') return null;
        var bytes = d.byteLength;
        if (!Number.isSafeInteger(bytes) || bytes < 0) return null;
        var unit = d.BYTES_PER_ELEMENT || 1;
        var off = (a[3] === undefined ? 0 : a[3]) as number;
        if (!Number.isSafeInteger(off) || off < 0 || off * unit > bytes) return null;
        if (a[4] === undefined) return bytes - off * unit;
        var len = a[4] as number;
        if (!Number.isSafeInteger(len) || len < 0) return null;
        return len * unit <= bytes - off * unit ? len * unit : null;
    }
    /* a GPUExtent3D: [w, h?, d?] or { width, height?, depthOrArrayLayers? } */
    function gpuExtent(size: unknown): [number, number, number] | null {
        var w: unknown, h: unknown = 1, d: unknown = 1;
        if (Array.isArray(size)) { w = size[0]; if (size.length > 1) h = size[1]; if (size.length > 2) d = size[2]; }
        else if (size && typeof size === 'object') {
            var e = size as { width?: unknown; height?: unknown; depthOrArrayLayers?: unknown };
            w = e.width; if (e.height !== undefined) h = e.height; if (e.depthOrArrayLayers !== undefined) d = e.depthOrArrayLayers;
        } else return null;
        if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || !Number.isSafeInteger(d)) return null;
        if ((w as number) < 0 || (h as number) < 0 || (d as number) < 0) return null;
        return [w as number, h as number, d as number];
    }
    /* bytes per texel of the uncompressed colour formats a 2D renderer uploads; others: unknown */
    var GPU_TEXEL_BYTES: Record<string, number> = {
        r8unorm: 1, r8snorm: 1, r8uint: 1, r8sint: 1, rg8unorm: 2, rg8snorm: 2, rg8uint: 2, rg8sint: 2,
        rgba8unorm: 4, 'rgba8unorm-srgb': 4, rgba8snorm: 4, rgba8uint: 4, rgba8sint: 4, bgra8unorm: 4, 'bgra8unorm-srgb': 4,
        rgb10a2unorm: 4, r16float: 2, rg16float: 4, rgba16float: 8, r32float: 4, rg32float: 8, rgba32float: 16
    };
    /* bytes of a writeTexture or copyExternalImageToTexture of this size into a texture of this format */
    function gpuTextureBytes(format: unknown, size: unknown): number | null {
        var b = typeof format === 'string' && Object.prototype.hasOwnProperty.call(GPU_TEXEL_BYTES, format) ? GPU_TEXEL_BYTES[format] : 0;
        var e = gpuExtent(size);
        if (!b || !e) return null;
        var n = e[0] * e[1] * e[2] * b;
        return Number.isSafeInteger(n) ? n : null;
    }

    var STAGES = ['packets', 'cells update', 'unit packets', 'render', 'pixi present', 'cell sort', 'cell compare', 'grid', 'helpers',
        'food', 'jelly physics', 'jelly prepare', 'jelly build', 'jelly move', 'eligibility', 'WebGL cells', 'WebGL batch', 'multibox rings',
        'text pass', 'text raster', 'post overlays', 'rings/HUD pass', 'minimap', 'leaderboard', 'teamboard', 'stats HUD', 'skin jobs', 'skin upload',
        'mb hide', 'dl sync', 'tile packets', 'tile queue'];
    function createScopes(clock: () => number, names: readonly string[]): ScopeTracker {
        var n = names.length, ids: Record<string, number> = {}, i: number;
        for (i = 0; i < n; i++) ids[names[i]] = i;
        var acc = new Float64Array(n), cnt = new Float64Array(n), sid = new Int32Array(64), st = new Float64Array(64), ch = new Float64Array(64), depth = 0;
        var S: ScopeTracker = {
            on: false, names: names, acc: acc, cnt: cnt, lost: 0,
            b: function (id: string | number): number {
                if (typeof id !== 'number') { id = ids[id]; if (id === undefined) return -1; }
                if (depth >= 64) { S.lost++; return -1; }
                sid[depth] = id; ch[depth] = 0; st[depth] = clock();
                return depth++;
            },
            e: function (d: number): void {
                if (!(d >= 0) || d >= depth) return;
                var t = clock();
                while (depth > d) {
                    var k = --depth, incl = t - st[k], self = incl - ch[k];
                    acc[sid[k]] += self > 0 ? self : 0;
                    cnt[sid[k]]++;
                    if (k > 0) ch[k - 1] += incl;
                }
            },
            reset: function (): void { acc.fill(0); cnt.fill(0); },
            depth: function (): number { return depth; }
        };
        return S;
    }

    /* The timed functions: [owner, name, stage]. The owner is an object of the client
     * (window[owner]), 'window' for a global function of a classic script (its callers find it by
     * name on the global object, so the wrapper is called), or 'Spect' / 'Spect.prototype' for the
     * class of spect.js (a script-level class, not a window property). PERF-01: the multibox hide
     * step and Dying Light's per-frame check (inside render), and the Full Map tiles' packets and
     * tile queue slices (a MessageChannel task outside the frame). */
    var WRAPS: readonly (readonly [string, string, string])[] = [
        ['legendmod', 'handleMessage', 'packets'], ['legendmod', 'updateCells', 'cells update'], ['legendmod', 'sortCells', 'cell sort'],
        ['legendmod', 'compareCells', 'cell compare'], ['legendmod', 'prepareJellyCells', 'jelly prepare'], ['legendmod', 'updateQuadtree', 'jelly build'],
        ['drawRender', 'renderFrame', 'render'], ['drawRender', '_lmPixiPresent', 'pixi present'], ['drawRender', 'drawHelpers', 'helpers'], ['drawRender', 'drawFood', 'food'],
        ['drawRender', 'canUseWebGLScene', 'eligibility'], ['drawRender', 'drawPixiCellScene', 'WebGL cells'],
        ['drawRender', '_lmPixiMbRings', 'multibox rings'], ['drawRender', 'drawPixiTextPass', 'text pass'], ['drawRender', '_lmRasterText', 'text raster'], ['drawRender', 'drawPostCellOverlays', 'post overlays'],
        ['application', 'drawMiniMap', 'minimap'], ['legendmod', 'handleLeaderboard', 'leaderboard'], ['application', 'displayTop5', 'teamboard'],
        ['application', 'displayStats', 'stats HUD'], ['application', '_lmSkinJobRun', 'skin jobs'], ['drawRender', '_lmUploadSkinJob', 'skin upload'],
        ['window', 'lmMbFrameHide', 'mb hide'], ['window', 'lmDlSync', 'dl sync'],
        ['Spect.prototype', 'handleMessage', 'tile packets'], ['Spect', '_lmTQRun', 'tile queue']
    ];

    function calibrate(clock?: () => number): number {
        var clk = clock || Date.now;
        var a = new Float64Array(200000), times: number[] = [], sink = 0;
        for (var k = 0; k < 7; k++) {
            var rnd = makeRng(99), t0 = clk();
            for (var i = 0; i < a.length; i++) a[i] = rnd();
            a.sort();
            for (i = 0; i < a.length; i += 7) sink += a[i];
            times.push(clk() - t0);
        }
        times.sort(function (x, y) { return x - y; });
        return sink > 0 ? Math.round(times[3] * 100) / 100 : 0;
    }

    /* the active PixiJS renderer by its name (WebGLRenderer 'webgl', WebGPURenderer 'webgpu',
     * CanvasRenderer 'canvas'; P.backend where the renderer is gone): pixi is PixiJS WebGL2 */
    function pixiBackend(px: PixiStateView): string {
        var R = px.renderer, n = R && typeof R.name === 'string' ? R.name : (typeof px.backend === 'string' ? px.backend : '');
        return n === 'webgpu' ? 'pixi-webgpu' : n === 'canvas' ? 'pixi-canvas' : 'pixi';
    }
    function detectBackend(dr: LmDrawRender | null | undefined): string {
        if (!dr) return 'canvas2d';
        var px = dr._lmPixi as PixiStateView | null | undefined;
        var pxBackend = px && typeof dr._lmPixiActive === 'function' && dr._lmPixiActive() ? pixiBackend(px) : '';
        if (pxBackend) return pxBackend;
        /* the Canvas2D painters without PixiJS (the custom WebGL renderer was retired, #74 R) */
        return 'canvas2d';
    }
    /* the frames of a dense capture: renderFrame, then the PixiJS present of each. PixiJS inactive, replaced or
     * dropped, a failed present, or a frame PixiJS did not present (P.frames grows only after renderer.render)
     * throws. Returns the frames PixiJS presented (0 without PixiJS: the Canvas2D painters drew them). */
    function denseFrames(dr: DenseFramesDr, frames: number): number {
        var P0 = dr._lmPixi || null, count = function (p: unknown): number { return p && typeof p === 'object' && 'frames' in p && typeof p.frames === 'number' ? p.frames : 0; };
        var f0 = count(P0);
        if (P0 && !(typeof dr._lmPixiActive === 'function' && dr._lmPixiActive())) {
            var st = P0 as { state?: unknown; lost?: unknown; err?: unknown };
            throw new Error('dense capture: PixiJS present but inactive (state ' + String(st.state) + ', lost ' + String(!!st.lost) + (st.err ? ', ' + String(st.err) : '') + ')');
        }
        for (var f = 0; f < frames; f++) {
            dr.renderFrame();
            if ((dr._lmPixi || null) !== P0) throw new Error('dense capture: PixiJS renderer changed at frame ' + (f + 1));
            if (P0 && dr._lmPixiPresent() === false) throw new Error('dense capture: Pixi presentation failed at frame ' + (f + 1));
        }
        var n = P0 ? count(P0) - f0 : 0;
        if (P0 && n !== frames) throw new Error('dense capture: ' + n + ' of ' + frames + ' frames presented by PixiJS');
        return n;
    }
    /* GPU work in flight, bounded. Headless runs draw unthrottled frames (--disable-gpu-vsync
     * --disable-frame-rate-limit), and that also removes Chrome's GPU backpressure: in a GPU-bound scene
     * (the b500 crowds on an integrated GPU: ~4 ms CPU, ~18-25 ms GPU per frame) the page queued seconds
     * of GPU work ahead of the GPU (a 1-pixel readPixels waited 2.7-5.3 s; with --vsync 36-80 ms) and the
     * capture's readback (toDataURL 3.5-6.8 s) and the page shot waited on all of it. On Windows that
     * ended in GPU timeouts (TDR, LiveKernelEvent 141), also in a plain 25 s measured run without a
     * capture: Chrome's GPU process exits (exit_code=34), every WebGL context is lost and the capture
     * fails ("PixiJS present but inactive", "0 of 12 frames presented"). The page behaved as designed
     * (lost, restored or the fallback chain), and one frame stepped and waited for took ~20 ms of GPU
     * time. So while a bench session runs, the page's frames go through its FPS-limit hook (holdFrames:
     * _lmFrameDue false skips the frame and reschedules the loop): paced (gpuPacer: a frame is drawn only
     * while fewer than GPU_IN_FLIGHT (6) of the earlier ones are unfinished: ~150 ms of a crowd, room for a
     * GPU hiccup in a CPU-bound scene), or
     * held while the queued work is waited for (gpuCaughtUp) before the capture draws and reads back its
     * own frames. A paced-out tick is not a frame: the measured intervals and the count pass take the
     * frames drawn only (a CPU-bound scene draws every tick, as before; a GPU-bound one is measured at
     * the rate its GPU finishes frames, not at the rate the CPU could queue them). */
    var GPU_IN_FLIGHT = 6;
    function holdFrames(dr: FrameHoldDr, due?: () => boolean): () => void {
        var own = Object.prototype.hasOwnProperty.call(dr, '_lmFrameDue'), prev = dr._lmFrameDue;
        /* (the page's own FPS limit still decides first) */
        var held = function (ts: number): boolean { if (prev && !prev.call(dr, ts)) return false; return due ? due() : false; };
        dr._lmFrameDue = held;
        return function (): void {
            if (dr._lmFrameDue !== held) return;
            if (own && prev) dr._lmFrameDue = prev; else delete dr._lmFrameDue;
        };
    }
    /* a frame may be drawn (true) while fewer than maxInFlight frames since the earlier ones' fences are
     * unfinished; a drawn frame is fenced. The context is read on every call (a PixiJS made again has
     * another: the old one's fences go). Without a usable context (none, lost, no fence) every frame is
     * drawn (PixiJS's own loss handling needs them). drop() deletes the fences left. */
    function gpuPacer(getGl: () => FenceGl | null | undefined, maxInFlight: number): { due: () => boolean; drop: () => void } {
        var q: WebGLSync[] = [], qgl: FenceGl | null = null;
        function drop(): void { while (q.length) { var s0 = q.shift()!; try { if (qgl) qgl.deleteSync(s0); } catch (_e) { } } }
        return {
            due: function (): boolean {
                var gl = getGl() || null;
                if (gl !== qgl) { drop(); qgl = gl; }
                if (!gl || gl.isContextLost()) { drop(); return true; }
                while (q.length && gl.getSyncParameter(q[0]!, gl.SYNC_STATUS) === gl.SIGNALED) gl.deleteSync(q.shift()!);
                if (q.length >= maxInFlight) return false;
                var s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
                if (s) { q.push(s); gl.flush(); }
                return true;
            },
            drop: drop
        };
    }
    /* ms until the GPU finished the work queued before the call (a fence, SYNC_STATUS polled every
     * pollMs; never a blocking wait); -1 without a usable WebGL2 context (none, lost, no fence). Not
     * done within limitMs throws (the fence is deleted either way). */
    async function gpuCaughtUp(gl: FenceGl | null | undefined, wait: (ms: number) => Promise<void>, clock: () => number, limitMs: number, pollMs: number): Promise<number> {
        if (!gl || gl.isContextLost()) return -1;
        var s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!s) return -1;
        var t0 = clock();
        try {
            gl.flush();
            for (;;) {
                if (gl.isContextLost()) return -1;
                if (gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.SIGNALED) return Math.round(clock() - t0);
                if (clock() - t0 > limitMs) throw new Error('dense capture: the GPU did not finish its queued work within ' + limitMs + ' ms');
                await wait(pollMs);
            }
        } finally { try { gl.deleteSync(s); } catch (_e) { } }
    }
    /* the capture's layers onto its canvas; a layer that cannot be drawn fails the capture (none is left out) */
    function drawLayers<E extends LayerView>(x: { drawImage(e: E, dx: number, dy: number, dw: number, dh: number): void }, layers: readonly E[], W: number, H: number): void {
        layers.forEach(function (e) { try { x.drawImage(e, 0, 0, W, H); } catch (err) { throw new Error('dense capture: cannot composite layer ' + (e.id || e.tagName) + ': ' + String(err)); } });
    }

    /* #74 PX-05: the PixiJS fallback and bridge counters over the measured interval, read by the
     * benchmark only (the client keeps no telemetry of its own for them). One frame's ordered slots
     * (render-pixi-cells.js) as _lmPixiSlotsSync is about to sync them: the slots this frame reserved
     * (_lmPxO.slotN), the pool (P.slots) and its backing pixels, the reserved slots whose backing
     * covers the whole canvas, and the source.update calls the sync makes (a slot this frame
     * reserved and painted, not the placeholder of a native body) with their pixels: the upload is
     * the whole backing. */
    function pixiSlotFrame(slots: readonly (PixiSlotView | null)[], f: number, frame: number, W: number, H: number): PixiSlotFrame {
        var o: PixiSlotFrame = { reserved: 0, pool: slots.length, backingPx: 0, fullScreen: 0, uploads: 0, uploadPx: 0 };
        for (var k = 0; k < slots.length; k++) {
            var S = slots[k];
            if (!S) continue;
            var px = S.canvas ? S.cw * S.ch : 0;
            o.backingPx += px;
            if (!S.used || S.lastF !== f) continue;
            o.reserved++;
            if (W > 0 && H > 0 && S.cw >= W && S.ch >= H) o.fullScreen++;
            if (S.paintF === f && S.nativeBodyF !== frame && S.src) { o.uploads++; o.uploadPx += px; }
        }
        return o;
    }
    function pixiCounterAcc(): PixiCounterAcc {
        return { slotFrames: 0, slots: 0, slotsMax: 0, slotPool: 0, slotBackingPx: 0, slotBytes: 0, fullScreen: 0, slotUploads: 0, slotUploadPx: 0, slotUploadFrames: 0, bridgeFrames: 0, bridgePx: 0 };
    }
    /* the cumulative counters at the start: 2D calls on #canvas (P.inkN, plus P.ink of the frame
     * being drawn), drawImages outside it (P.inkOff), stand-in context misses (P.fxMiss) and their
     * reasons (P.fxMissBy, while a diagnostic set the map) */
    function pixiCounterSnap(P: PixiCounterState): PixiCounterSnap {
        var by: Record<string, number> | null = null;
        if (P.fxMissBy) { by = {}; for (var k in P.fxMissBy) by[k] = P.fxMissBy[k]; }
        return { P: P, ink: (P.inkN || 0) + (P.ink || 0), inkOff: P.inkOff || 0, fxMiss: P.fxMiss || 0, by: by };
    }
    /* the counters of the interval: null without a PixiJS state; a state made again meanwhile
     * (context restore, renderer switch) counts from 0 */
    function pixiCounters(s0: PixiCounterSnap | null, P: PixiCounterState | null | undefined, acc: PixiCounterAcc, frames: number): BenchPixiCounters | null {
        if (!P) return null;
        var b = s0 && s0.P === P ? s0 : null;
        var d = function (v: number, v0: number): number { return Math.max(0, v - v0); };
        var by: Record<string, number> | null = null;
        if (P.fxMissBy) {
            by = {};
            for (var k in P.fxMissBy) {
                var n = d(P.fxMissBy[k], b && b.by && b.by[k] || 0);
                if (n > 0) by[k] = n;
            }
        }
        return {
            frames: frames, slotFrames: acc.slotFrames, slots: acc.slots, slotsMax: acc.slotsMax, slotPool: acc.slotPool, slotBackingPx: acc.slotBackingPx,
            slotBytes: acc.slotBytes, fullScreen: acc.fullScreen, slotUploads: acc.slotUploads, slotUploadPx: acc.slotUploadPx, slotUploadFrames: acc.slotUploadFrames,
            bridgeFrames: acc.bridgeFrames, bridgePx: acc.bridgePx,
            ink: d((P.inkN || 0) + (P.ink || 0), b ? b.ink : 0), inkOff: d(P.inkOff || 0, b ? b.inkOff : 0), fxMiss: d(P.fxMiss || 0, b ? b.fxMiss : 0), fxMissBy: by
        };
    }
    /* replaces the method k of o (its own property while counting, then as it was) */
    function wrapMethod(o: Record<string, unknown>, k: string, make: (orig: GpuFn) => GpuFn, un: (() => void)[]): void {
        var orig = o[k];
        if (typeof orig !== 'function') return;
        var own = Object.prototype.hasOwnProperty.call(o, k), w = make(orig as GpuFn);
        o[k] = w;
        un.push(function () { if (o[k] !== w) return; if (own) o[k] = orig; else delete o[k]; });
    }
    function textureFormat(dst: unknown): unknown {
        var t = dst && typeof dst === 'object' ? (dst as { texture?: { format?: unknown } }).texture : null;
        return t && typeof t === 'object' ? t.format : undefined;
    }
    /* the WebGPU twin of instrumentGL: render pass draws, queue uploads and submits, buffer
     * allocations and texture copies of the PixiJS WebGPU device. GL calls have no counterpart
     * (glCalls: n/a). Encoders made while counting stop counting when it ends. */
    function instrumentGPU(device: GpuDeviceView, st: BenchCountStats): () => void {
        var un: (() => void)[] = [], live = true, now = function (): number { return performance.now(); };
        var dev = device as unknown as Record<string, unknown>, queue = device.queue as unknown as Record<string, unknown> | undefined;
        var timedUpload = function (orig: GpuFn, self: unknown, args: IArguments, bytes: number | null): unknown {
            if (!live) return orig.apply(self, args as unknown as unknown[]);
            if (bytes === null) st.unknownTexUploads++;
            else st.uploadBytes += bytes;
            var t0 = now();
            try { return orig.apply(self, args as unknown as unknown[]); } finally { st.uploadMs += now() - t0; st.uploads++; }
        };
        if (queue) {
            wrapMethod(queue, 'writeBuffer', function (orig) {
                return function (this: unknown) {
                    if (!live) return orig.apply(queue, arguments as unknown as unknown[]);
                    var b = gpuWriteBufferBytes(arguments);
                    if (b === null) st.unknownUploadRanges++; else st.uploadBytes += b;
                    var t0 = now();
                    try { return orig.apply(queue, arguments as unknown as unknown[]); } finally { st.uploadMs += now() - t0; st.uploads++; }
                };
            }, un);
            wrapMethod(queue, 'writeTexture', function (orig) {
                return function (this: unknown) { return timedUpload(orig, queue, arguments, gpuTextureBytes(textureFormat(arguments[0]), arguments[3])); };
            }, un);
            wrapMethod(queue, 'copyExternalImageToTexture', function (orig) {
                return function (this: unknown) { return timedUpload(orig, queue, arguments, gpuTextureBytes(textureFormat(arguments[1]), arguments[2])); };
            }, un);
            wrapMethod(queue, 'submit', function (orig) {
                return function (this: unknown) { if (live) st.submits++; return orig.apply(queue, arguments as unknown as unknown[]); };
            }, un);
        }
        wrapMethod(dev, 'createBuffer', function (orig) {
            return function (this: unknown) {
                var desc = arguments[0] as { size?: unknown } | undefined;
                if (live && desc && Number.isSafeInteger(desc.size) && (desc.size as number) >= 0) st.bufferAllocBytes += desc.size as number;
                return orig.apply(device, arguments as unknown as unknown[]);
            };
        }, un);
        var countDraw = function (k: string, a: IArguments): void {
            if (!live) return;
            st.draws++;
            if (k === 'draw' || k === 'drawIndexed') {
                var n = a[0] as number, inst = a.length > 1 && a[1] !== undefined ? a[1] as number : 1;
                if (Number.isSafeInteger(n) && Number.isSafeInteger(inst)) { st.vertices += n * inst; if (a.length > 1) st.instances += inst; }
            }
        };
        wrapMethod(dev, 'createCommandEncoder', function (orig) {
            return function (this: unknown) {
                var enc = orig.apply(device, arguments as unknown as unknown[]) as Record<string, unknown> | null;
                if (!live || !enc || typeof enc !== 'object') return enc;
                var tmp: (() => void)[] = [];
                wrapMethod(enc, 'beginRenderPass', function (begin) {
                    return function (this: unknown) {
                        var pass = begin.apply(enc, arguments as unknown as unknown[]) as Record<string, unknown> | null;
                        if (live && pass && typeof pass === 'object') {
                            ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'].forEach(function (k) {
                                wrapMethod(pass!, k, function (d) {
                                    return function (this: unknown) { countDraw(k, arguments); return d.apply(pass, arguments as unknown as unknown[]); };
                                }, tmp);
                            });
                        }
                        return pass;
                    };
                }, tmp);
                wrapMethod(enc, 'copyTextureToTexture', function (copy) {
                    return function (this: unknown) {
                        var e = gpuExtent(arguments[2]);
                        if (live && e) st.copyTexPixels += e[0] * e[1] * e[2];
                        return copy.apply(enc, arguments as unknown as unknown[]);
                    };
                }, tmp);
                return enc;
            };
        }, un);
        return function () { live = false; un.forEach(function (u) { u(); }); };
    }
    var pure: BenchPureApi = {
        VERSION: VERSION, VIEW: VIEW, GPU_IN_FLIGHT: GPU_IN_FLIGHT, TICK_MS: TICK_MS, makeRng: makeRng, scene: scene, matrix: matrix, createWorld: createWorld, step: step,
        encodeUpdate: encodeUpdate, encodeClear: encodeClear, encodeBorder: encodeBorder, encodeAddOwn: encodeAddOwn, sees: sees, seenFood: seenFood, socketId: socketId,
        percentile: percentile, dist: dist, createScopes: createScopes, STAGES: STAGES, WRAPS: WRAPS, calibrate: calibrate,
        bufferPayloadBytes: bufferPayloadBytes, rgba8TexturePayload: rgba8TexturePayload, gpuWriteBufferBytes: gpuWriteBufferBytes,
        gpuExtent: gpuExtent, gpuTextureBytes: gpuTextureBytes, instrumentGPU: instrumentGPU, detectBackend: detectBackend, denseFrames: denseFrames, holdFrames: holdFrames, gpuPacer: gpuPacer, gpuCaughtUp: gpuCaughtUp, drawLayers: drawLayers,
        pixiSlotFrame: pixiSlotFrame, pixiCounterAcc: pixiCounterAcc, pixiCounterSnap: pixiCounterSnap, pixiCounters: pixiCounters
    };
    if (typeof module === 'object' && module.exports && typeof window === 'undefined') { module.exports = pure; return; }
    var benchRoot = root as BenchWindowRoot;
    if (benchRoot.LMBenchDense && benchRoot.LMBenchDense.VERSION >= VERSION) return;

    /* ------------------------------------------------------------------ */
    /* In the page                                                         */
    /* ------------------------------------------------------------------ */
    var sleep = function (ms: number): Promise<void> { return new Promise(function (r) { setTimeout(r, ms); }); };
    var now = function (): number { return performance.now(); };
    function LM(): LmLegendMod { return window.legendmod; }
    function DR(): LmDrawRender { return window.drawRender; }

    var ses: BenchSession | null = null;

    function fakeSocket(url: string): FakeSocket {
        return {
            readyState: 1, OPEN: 1, CONNECTING: 0, CLOSING: 2, CLOSED: 3, binaryType: 'arraybuffer', bufferedAmount: 0, url: url,
            _lwIntegrity: false, _lmBench: true, onopen: null, onmessage: null, onclose: null, onerror: null,
            send: function () { }, close: function () { this.readyState = 3; }
        };
    }

    function installTiming(s: BenchSession): void {
        var sc = s.sc;
        s.wrapped = [];
        s.missing = [];
        s.packetIncl = 0;
        WRAPS.forEach(function (w) {
            var o = wrapOwner(w[0]), m = w[1], got = o ? o[m] : null;
            if (!o || !isWrapFn(got)) { s.missing!.push(w[0] + '.' + m); return; }
            var orig = got, own = Object.prototype.hasOwnProperty.call(o, m), stage = w[2];
            var isRender = stage === 'render' || stage === 'pixi present', isPk = stage === 'packets';
            var isPrepare = stage === 'render', isPresent = stage === 'pixi present', isTile = stage === 'tile packets';
            var f = function (this: { _lmPixi?: { frames?: number }; _lmPixiActive?: () => boolean; tile?: unknown }): unknown {
                /* tile packets: a Full Map tile's only (a multibox unit's stay in 'unit packets') */
                if (!sc.on || (isTile && this.tile == null)) return orig.apply(this, arguments as unknown as unknown[]);
                if (isPrepare) { s.prepareAttempts = (s.prepareAttempts || 0) + 1; s.frameRendered = true; }
                var px = isPresent && this._lmPixi, pxActive = !!(px && typeof this._lmPixiActive === 'function' && this._lmPixiActive()), prevFrames = pxActive ? ((px as { frames?: number }).frames || 0) : 0;
                var t0 = isRender || isPk ? now() : 0, d = sc.b(stage);
                try { return orig.apply(this, arguments as unknown as unknown[]); } finally {
                    sc.e(d);
                    if (isRender) s.frameRender += now() - t0;
                    else if (isPk && sc.depth() === 0) s.packetIncl += now() - t0;
                    if (pxActive && px) {
                        s.presentAttempts = (s.presentAttempts || 0) + 1;
                        if ((px.frames || 0) > prevFrames) s.presents = (s.presents || 0) + 1;
                        else s.presentFailures = (s.presentFailures || 0) + 1;
                    }
                }
            };
            o[m] = f;
            s.wrapped!.push([o, m, orig, own, f]);
            /* the tile queue's port took Spect._lmTQRun itself when the first tile message came */
            var rx = stage === 'tile queue' ? tileQueuePort() : null;
            if (rx && rx.onmessage === orig) rx.onmessage = Spect._lmTQRun;
        });
    }
    function isWrapFn(v: unknown): v is (...args: unknown[]) => unknown { return typeof v === 'function'; }
    function isWrapOwner(v: unknown): v is Record<string, unknown> { return !!v && (typeof v === 'object' || typeof v === 'function'); }
    /* the owner of a WRAPS entry in the page (null: not loaded) */
    function wrapOwner(name: string): Record<string, unknown> | null {
        var hasSpect = typeof Spect === 'function', g: unknown = window;
        var o: unknown = name === 'window' ? g : name === 'Spect' ? (hasSpect ? Spect : null) :
            name === 'Spect.prototype' ? (hasSpect ? Spect.prototype : null) : isWrapOwner(g) ? g[name] : null;
        return isWrapOwner(o) ? o : null;
    }
    /* the MessagePort that runs the Full Map tile queue's slices (spect.js _lmTQPut), once made */
    function tileQueuePort(): MessagePort | null {
        return typeof Spect === 'function' && Spect._lmTQ ? Spect._lmTQ.rx : null;
    }
    function removeTiming(s: BenchSession): void {
        (s.wrapped || []).forEach(function (p) {
            if (p[0][p[1]] !== p[4]) return;
            if (p[3]) p[0][p[1]] = p[2]; else delete p[0][p[1]];
            var rx = p[1] === '_lmTQRun' ? tileQueuePort() : null;
            if (rx && rx.onmessage === p[4]) rx.onmessage = Spect._lmTQRun;
        });
        s.wrapped = [];
    }

    function fixCamera(s: BenchSession): void {
        var dr = DR(), drObj = dr as unknown as Record<string, unknown>;
        var orig = dr.setView, own = Object.prototype.hasOwnProperty.call(dr, 'setView');
        var f = function (this: LmDrawRender): unknown {
            var r = (orig as (...a: unknown[]) => unknown).apply(this, arguments as unknown as unknown[]);
            /* (#142 shadowzoom: the zoom eases around the fixed one, as it does while a player grows) */
            var sc = (s.spec.shadowZoom ? VIEW.scale * (1 + 0.05 * Math.sin(now() * (2 * Math.PI / 6000))) : VIEW.scale) * (s.spec.zoom || 1);
            this.camX = 0; this.camY = 0; this.scale = sc;
            var l = LM();
            if (l) { l.viewScale = sc; l.playerX = 0; l.playerY = 0; }
            return r;
        };
        drObj['setView'] = f;
        s.unCam = function () { if (drObj['setView'] === f) { if (own) drObj['setView'] = orig; else delete drObj['setView']; } };
    }

    function applySettings(s: BenchSession): void {
        var d = window.defaultmapsettings as unknown as Record<string, unknown>;
        var set: Record<string, unknown> = { jellyPhisycs: s.spec.jelly, noNames: !s.spec.labels, showMass: s.spec.labels, fpsLimit: 0 };
        if (s.spec.shadowZoom) set['showCellShadows'] = true;
        s.prevSettings = {};
        Object.keys(set).forEach(function (k) { s.prevSettings![k] = d[k]; d[k] = set[k]; });
        s.settings = {};
        ['jellyPhisycs', 'noNames', 'showMass', 'rainbowFood', 'showGrid', 'showMapBorders', 'showBgSectors', 'oppRings', 'oppColors', 'splitRange',
            'virusesRange', 'cursorTracking', 'transparentCells', 'transparentSkins', 'optimizedNames', 'fpsLimit', 'showMiniMap']
            .forEach(function (k) { s.settings![k] = d[k]; });
        if (window.defaultSettings) s.settings['foodSize'] = window.defaultSettings.foodSize;
    }
    function restoreSettings(s: BenchSession): void {
        var d = window.defaultmapsettings as unknown as Record<string, unknown>;
        if (s.prevSettings) Object.keys(s.prevSettings).forEach(function (k) { d[k] = s.prevSettings![k]; });
    }

    function feedMain(buf: ArrayBuffer): void {
        try { LM().handleMessage(new DataView(buf)); } catch (e) { if (ses) { ses.errors++; if (ses.errors < 3) console.warn('[bench] main packet failed', e); } }
    }
    function feedUnit(u: { socket?: FakeSocket | WebSocket | null } | null | undefined, buf: ArrayBuffer): void {
        if (!u || !u.socket || typeof u.socket.onmessage !== 'function') return;
        var sc = ses && ses.sc, d = sc && sc.on ? sc.b('unit packets') : -1;
        try { (u.socket.onmessage as (ev: { data: ArrayBuffer }) => void)({ data: buf }); } catch (e) { if (ses) { ses.errors++; if (ses.errors < 3) console.warn('[bench] unit packet failed', e); } } finally { if (d >= 0 && sc) sc.e(d); }
    }
    function sendTick(s: BenchSession): void {
        step(s.w);
        feedMain(encodeUpdate(s.w, 0, false));
        for (var i = 0; i < s.units.length; i++) {
            feedUnit(s.units[i], encodeUpdate(s.w, i + 1, false));
            if (s.units[i]._lmBenchCam) feedUnit(s.units[i], s.units[i]._lmBenchCam!);
        }
    }
    function loop(): void {
        var s = ses;
        if (!s || s.paused) return;
        var t = now();
        s.acc += t - s.last; s.last = t;
        var n = 0;
        while (s.acc >= TICK_MS && n < 2) { sendTick(s); s.acc -= TICK_MS; n++; }
        if (s.acc > 200) s.acc = 0;
        if (s.spec.teams && t - (s.pieAt || 0) >= 2000) teamsPie(s, t);
    }
    /* #142 Teams scene: what opcode 50 does with the pie (a new shares list, then drawPieChart) */
    function teamsPie(s: BenchSession, t: number): void {
        s.pieAt = t;
        LM().pieChart = [0.4, 0.35, 0.25];
        DR().drawPieChart();
    }

    function setup(spec: SceneSpec): BenchSession {
        if (ses) teardown();
        var l = LM(), dr = DR();
        if (!l || !dr || typeof l.handleMessage !== 'function') throw new Error('game not ready');
        var pract = (window as unknown as { LMPractice?: { on?: boolean; stop?: (b: boolean) => void } }).LMPractice;
        if (pract && pract.on && pract.stop) pract.stop(false);
        var tok = document.getElementById('server-token') as HTMLInputElement | null;
        var winGlobals = window as unknown as {
            _lmScope?: LmScope | null | undefined;
            temporaryRecordedProtocol?: number | null | undefined;
            _lmRecLive?: boolean | undefined;
            createLegendWebSocket?: ((url: string) => unknown) | undefined;
        };
        var s: BenchSession = ses = {
            spec: spec, errors: 0, acc: 0, last: now(), paused: true, units: [], frameRender: 0, packetIncl: 0,
            prev: { ws: l.ws, token: tok ? tok.value : '', serverType: l.serverType, integrity: l.integrity, connectionIntegrity: l.connectionIntegrity, gameMode: l.gameMode },
            sc: createScopes(now, STAGES), prevScope: winGlobals._lmScope, random: Math.random,
            rec: { slot: winGlobals.temporaryRecordedProtocol, live: winGlobals._lmRecLive },
            w: null as unknown as SimWorld
        };
        if (l._reconnTimer) { clearTimeout(l._reconnTimer); l._reconnTimer = null; }
        l._reconnAttempts = 0; l._reconnStartTime = 0; l._lmReconnWs = null;
        if (l._accountDomainSwitchTimer) { clearTimeout(l._accountDomainSwitchTimer); l._accountDomainSwitchTimer = null; }
        l._connectSeq = (Number(l._connectSeq || 0) + 1) as NonNullable<typeof l._connectSeq>;
        try { l.closeConnection(); } catch (_e) { }
        if (tok) tok.value = '';
        s.rec = { slot: winGlobals.temporaryRecordedProtocol, live: winGlobals._lmRecLive };
        winGlobals.temporaryRecordedProtocol = null; winGlobals._lmRecLive = false;
        try { l.flushCellsData(); } catch (_e) { }
        window.multiboxPlayerEnabled = null;
        window.mainPlayerDeadMbActive = false;
        l.play = false;
        l._spawnTransitGate = false;
        l.socket = (s.sock = fakeSocket('lm-bench://local')) as unknown as WebSocket;
        l.ws = 'lm-bench://local';
        l.serverType = 'private'; l.integrity = false; l.connectionIntegrity = false; l.connectionOpened = true;
        l.protocolKey = 0; l.clientKey = null; l.vnr = 0; window.lmSetLegendWorld(false, 'bench scene'); /* readonly: its writer */
        if (l.gameMode === ':teams' || l.gameMode === ':party') window.lmSetGameMode(':ffa', 'bench scene');
        if (!l.playerNick) l.playerNick = 'Bench';
        applySettings(s);
        fixCamera(s);
        /* the GPU work in flight bounded for the whole scene (gpuPacer) */
        paceFrames();
        s.w = createWorld(spec);
        feedMain(encodeClear());
        feedMain(encodeBorder());
        if (!spec.spectate) feedMain(encodeAddOwn(1));
        else { s.prevSpec = !!l.isSpectateEnabled; l.isSpectateEnabled = true; }
        feedMain(encodeUpdate(s.w, 0, true));
        if (spec.layout === 'fullmap' && spec.sockets > 1 && typeof Spect === 'function' && window.spects && typeof window.lmFullMapPlan === 'function') {
            var vs = typeof lmServerViewSize === 'function' ? lmServerViewSize(typeof LM_SPECT_FREE_SCALE === 'number' ? LM_SPECT_FREE_SCALE : 0.4) : [5069, 2970];
            var plan = window.lmFullMapPlan(2 * MAP_HALF, 2 * MAP_HALF, vs[0], vs[1], spec.sockets - 1);
            var prevCreateF = winGlobals.createLegendWebSocket;
            s.prevFull = window.fullSpectator;
            window.fullSpectator = true;
            for (var t = 0; plan && t < plan.tiles.length && t < spec.sockets - 1; t++) {
                var tile = plan.tiles[t];
                s.w.views![t + 1] = [tile.x - vs[0] / 2, tile.y - vs[1] / 2, tile.x + vs[0] / 2, tile.y + vs[1] / 2];
                winGlobals.createLegendWebSocket = function (url: string) { return fakeSocket(url); };
                var sp: BenchUnit;
                try { sp = new Spect!({ staticX: tile.x, staticY: tile.y, tile: tile.index }) as BenchUnit; } finally { winGlobals.createLegendWebSocket = prevCreateF; }
                window.spects.push(sp);
                sp._lmBench = true;
                s.units.push(sp);
                try { var spSock = sp.socket as FakeSocket | null; if (spSock && spSock.onopen) spSock.onopen(); } catch (e) { console.warn('[bench] spectator open', e); }
                feedUnit(sp, encodeBorder());
                sp._lmBenchCam = encodeCamera(tile.x, tile.y, typeof LM_SPECT_FREE_SCALE === 'number' ? LM_SPECT_FREE_SCALE : 0.4);
                feedUnit(sp, sp._lmBenchCam);
                feedUnit(sp, encodeUpdate(s.w, t + 1, true));
            }
            if (prevCreateF === undefined) try { delete winGlobals.createLegendWebSocket; } catch (_e) { }
        }
        if (spec.layout !== 'fullmap' && spec.sockets > 1 && typeof window.addBox === 'function' && window.spects) {
            var prevCreate = winGlobals.createLegendWebSocket;
            var mset = window.defaultmapsettings || null, prevMax = mset ? mset.multiboxAmount : undefined;
            for (var u = 1; u < spec.sockets && u < 6; u++) {
                winGlobals.createLegendWebSocket = function (url: string) { return fakeSocket(url); };
                var unit: BenchUnit | null = null;
                if (mset) mset.multiboxAmount = 6;
                try { unit = window.addBox() as BenchUnit | null; } finally { winGlobals.createLegendWebSocket = prevCreate; if (mset && prevMax !== undefined) mset.multiboxAmount = prevMax; }
                if (!unit) break;
                unit._lmBench = true;
                s.units.push(unit);
                try { var uSock = unit.socket as FakeSocket | null; if (uSock && uSock.onopen) uSock.onopen(); } catch (e) { console.warn('[bench] unit open', e); }
                feedUnit(unit, encodeAddOwn(socketId(spec, u, 1 + u)));
                feedUnit(unit, encodeUpdate(s.w, u, true));
            }
            if (prevCreate === undefined) try { delete winGlobals.createLegendWebSocket; } catch (_e) { }
        }
        s.socketsRequested = spec.sockets;
        s.socketsActual = 1 + s.units.length;
        if (spec.teams) { s.prevPie = l.pieChart; window.lmSetGameMode(':teams', 'bench scene'); teamsPie(s, now()); }
        s.timer = setInterval(loop, 8);
        return s;
    }

    function teardown(): void {
        var s = ses;
        /* (a frame hold never outlives the bench) */
        letFramesGo();
        if (!s) return;
        ses = null;
        if (s.timer !== undefined) clearInterval(s.timer);
        stopMeasure(s);
        Math.random = s.random;
        var l = LM();
        s.units.forEach(function (u) {
            try { u.closeConnection(); } catch (_e) { }
            var i = window.spects.indexOf(u);
            if (i >= 0) window.spects.splice(i, 1);
        });
        if (!window.spects.some(function (x) { return x && x.player; })) l.multiBoxPlayerExists = false;
        if ('prevFull' in s) window.fullSpectator = !!s.prevFull;
        window.multiboxPlayerEnabled = null;
        if (s.sock) s.sock.readyState = 3;
        if (l.socket === (s.sock as unknown as WebSocket)) { l.socket = null; l.ws = ''; l.connectionOpened = false; }
        try { l.flushCellsData(); } catch (_e) { }
        l.play = false;
        if (s.prev.serverType !== undefined) l.serverType = s.prev.serverType;
        l.integrity = s.prev.integrity; l.connectionIntegrity = s.prev.connectionIntegrity;
        if (s.spec.teams) { l.pieChart = s.prevPie; if (l.gameMode === ':teams') window.lmSetGameMode(':ffa', 'bench scene end'); }
        if (s.prev.gameMode && l.gameMode === ':ffa') window.lmSetGameMode(s.prev.gameMode, 'bench scene end');
        var tok = document.getElementById('server-token') as HTMLInputElement | null;
        if (tok && tok.value === '') tok.value = s.prev.token || '';
        var winGlobals = window as unknown as { temporaryRecordedProtocol?: number | null | undefined; _lmRecLive?: boolean | undefined };
        if (winGlobals.temporaryRecordedProtocol == null && s.rec.slot !== undefined) winGlobals.temporaryRecordedProtocol = s.rec.slot;
        if (s.rec.live !== undefined) winGlobals._lmRecLive = s.rec.live;
        if (s.unCam) s.unCam();
        if (s.prevSpec !== undefined) l.isSpectateEnabled = s.prevSpec;
        restoreSettings(s);
        try { if (window.application && application.showMenu) application.showMenu(); } catch (_e) { }
    }

    function startMeasure(s: BenchSession): void {
        var winGlobals = window as unknown as { _lmScope?: LmScope | null };
        s.sc.reset();
        s.prevScope = winGlobals._lmScope;
        winGlobals._lmScope = s.sc as unknown as LmScope;
        s.sc.on = true;
        installTiming(s);
    }
    function stopMeasure(s: BenchSession): void {
        if (!s.sc.on) return;
        s.sc.on = false;
        removeTiming(s);
        if (s.unPixi) s.unPixi();
        var winGlobals = window as unknown as { _lmScope?: LmScope | null };
        if (winGlobals._lmScope === (s.sc as unknown as LmScope)) winGlobals._lmScope = s.prevScope || null;
    }

    /* #74 PX-05: the PixiJS presents' slot syncs and #canvas bridge uploads while measuring
     * (_lmPixiSlotsSync and _lmPixiBridgeSync wrapped for the interval, nothing else changed) and
     * the cumulative counters (pixiCounterSnap); the reasons of the stand-in misses are counted
     * into a map of the interval when no diagnostic set one. finish() puts all back and gives the
     * counters (null without a PixiJS state); stopMeasure puts them back when a run stops early. */
    function pixiCountStart(s: BenchSession): { finish(frames: number): BenchPixiCounters | null } {
        var dr = DR(), drRec = dr as unknown as Record<string, unknown>, un: (() => void)[] = [];
        var P0 = dr._lmPixi as PixiCounterState | null | undefined, snap = P0 ? pixiCounterSnap(P0) : null, acc = pixiCounterAcc();
        var ownBy = !!(P0 && !P0.fxMissBy), hadBy = !!P0 && Object.prototype.hasOwnProperty.call(P0, 'fxMissBy'), prevBy = P0 ? P0.fxMissBy : null;
        var setBy: Record<string, number> = {};
        if (ownBy) P0!.fxMissBy = setBy;
        wrapMethod(drRec, '_lmPixiSlotsSync', function (sync) {
            return function (this: unknown) {
                var P = arguments[0] as PixiCounterState | null | undefined, f = (this as { _glSkinFrame?: number })._glSkinFrame as number;
                var fr = P && P.slots && P.canvas ? pixiSlotFrame(P.slots, f, P.frameN || 0, P.canvas.width, P.canvas.height) : null, lf0 = P ? P.linkFail : null;
                var ret = sync.apply(this, arguments as unknown as unknown[]);
                /* a sync that set a link failure (an open live-suffix journal) uploaded nothing */
                if (fr && P && !(P.linkFail && P.linkFail !== lf0)) {
                    acc.slotFrames++;
                    acc.slots += fr.reserved;
                    acc.slotsMax = Math.max(acc.slotsMax, fr.reserved);
                    acc.slotPool = Math.max(acc.slotPool, fr.pool);
                    acc.slotBackingPx = Math.max(acc.slotBackingPx, fr.backingPx);
                    acc.slotBytes = Math.max(acc.slotBytes, P.slotBytes || 0);
                    acc.fullScreen += fr.fullScreen;
                    acc.slotUploads += fr.uploads;
                    acc.slotUploadPx += fr.uploadPx;
                    if (fr.uploads) acc.slotUploadFrames++;
                }
                return ret;
            };
        }, un);
        wrapMethod(drRec, '_lmPixiBridgeSync', function (sync) {
            return function (this: unknown) {
                var B = arguments[0] as { canvas?: { width: number; height: number } } | null | undefined;
                var ret = sync.apply(this, arguments as unknown as unknown[]);
                var P = (this as { _lmPixi?: PixiCounterState | null })._lmPixi;
                /* the #canvas bridge only, not the overlays modules put at its place (_lmPixiExtras) */
                if (B && B.canvas && P && B === P.bridge) { acc.bridgeFrames++; acc.bridgePx += B.canvas.width * B.canvas.height; }
                return ret;
            };
        }, un);
        var done = false;
        var restore = function (): void {
            if (done) return;
            done = true;
            un.forEach(function (u) { u(); });
            if (ownBy && P0!.fxMissBy === setBy) { if (hadBy) P0!.fxMissBy = prevBy || null; else delete P0!.fxMissBy; }
            if (s.unPixi === restore) s.unPixi = null;
        };
        s.unPixi = restore;
        return {
            finish: function (frames: number): BenchPixiCounters | null {
                var out = pixiCounters(snap, DR()._lmPixi as PixiCounterState | null | undefined, acc, frames);
                restore();
                return out;
            }
        };
    }

    function measureFrames(s: BenchSession, ms: number): Promise<{
        iv: number[];
        rt: number[];
        secs: number;
        packetMs: number;
        ticks: number;
        glFrames: number;
        whyCounts: Record<string, number> | null;
        present: { prepareAttempts: number; presentAttempts: number; presents: number; presentFailures: number; zeroRenderFrames: number; gpuPaced: number };
        longTasks: { supported: boolean; count: number; ms: number; max: number; msPerSec: number };
        pixi: BenchPixiCounters | null;
    }> {
        return new Promise(function (resolve) {
            var iv: number[] = [], rt: number[] = [], prev = 0, t0 = now(), pk0 = s.packetIncl, ticks0 = s.w.tick, glN = 0, zeroRenderFrames = 0, dr = DR();
            var drFields = dr as LmDrawRender & { _lmGlWhyN?: ArrayLike<number>; GLW_IDS?: string[] };
            var why0 = drFields._lmGlWhyN ? Array.prototype.slice.call(drFields._lmGlWhyN) as number[] : null;
            var prep0 = s.prepareAttempts || 0, presAtt0 = s.presentAttempts || 0, presOk0 = s.presents || 0, presFail0 = s.presentFailures || 0;
            var pxc = pixiCountStart(s);
            var lt = { n: 0, ms: 0, max: 0, supported: false }, obs: PerformanceObserver | null = null;
            try {
                obs = new PerformanceObserver(function (list) {
                    list.getEntries().forEach(function (e) { lt.n++; lt.ms += e.duration; if (e.duration > lt.max) lt.max = e.duration; });
                });
                obs.observe({ type: 'longtask' });
                lt.supported = true;
            } catch (_e) { obs = null; }
            s.frameRender = 0;
            s.frameRendered = false;
            /* a tick the pacer skipped (gpuPacer: the GPU still busy, nothing drawn) is not a frame: the
             * interval runs on to the next frame drawn */
            var lastDue = framesDue, gpuPaced = 0;
            function f(t: number): void {
                var paced = release !== null && framesDue === lastDue && !s.frameRendered;
                lastDue = framesDue;
                if (paced) gpuPaced++;
                else {
                    if (prev) {
                        iv.push(t - prev);
                        rt.push(s.frameRender);
                        if (dr._lmFrameGL) glN++;
                        if (!s.frameRendered) zeroRenderFrames++;
                    }
                    s.frameRender = 0;
                    s.frameRendered = false;
                    prev = t;
                }
                if (t - t0 < ms) { requestAnimationFrame(f); return; }
                if (obs) {
                    try { obs.takeRecords().forEach(function (e) { lt.n++; lt.ms += e.duration; if (e.duration > lt.max) lt.max = e.duration; }); } catch (_e) { }
                    obs.disconnect();
                }
                var secs = (t - t0) / 1000;
                var whyCounts: Record<string, number> | null = null;
                if (why0 && drFields._lmGlWhyN && Array.isArray(drFields.GLW_IDS)) {
                    whyCounts = {};
                    for (var wi = 0; wi < drFields._lmGlWhyN.length && wi < why0.length; wi++) {
                        var dv = drFields._lmGlWhyN[wi] - why0[wi];
                        if (dv > 0) whyCounts[drFields.GLW_IDS[wi] || ('w' + wi)] = dv;
                    }
                }
                resolve({
                    iv: iv, rt: rt, secs: secs, packetMs: s.packetIncl - pk0, ticks: s.w.tick - ticks0, glFrames: glN,
                    whyCounts: whyCounts,
                    present: { prepareAttempts: (s.prepareAttempts || 0) - prep0, presentAttempts: (s.presentAttempts || 0) - presAtt0, presents: (s.presents || 0) - presOk0, presentFailures: (s.presentFailures || 0) - presFail0, zeroRenderFrames: zeroRenderFrames, gpuPaced: gpuPaced },
                    longTasks: { supported: lt.supported, count: lt.n, ms: r2(lt.ms), max: r2(lt.max), msPerSec: r2(secs ? lt.ms / secs : 0) },
                    pixi: pxc.finish((s.presentAttempts || 0) - presAtt0)
                });
            }
            requestAnimationFrame(f);
        });
    }

    var DRAW: Record<string, number> = { drawArrays: 1, drawElements: 1, drawArraysInstanced: 1, drawElementsInstanced: 1, drawRangeElements: 1 };
    var UPLOAD: Record<string, number> = { bufferData: 1, bufferSubData: 1, texImage2D: 1, texSubImage2D: 1, texImage3D: 1, texSubImage3D: 1, copyTexSubImage2D: 1, copyTexSubImage3D: 1 };
    function unwrap(o: Record<string, unknown>, names: readonly string[], own: Record<string, (...args: unknown[]) => unknown>): () => void {
        return function () { names.forEach(function (k) { if (own[k]) o[k] = own[k]; else delete o[k]; }); };
    }
    function instrumentGL(glObj: WebGL2RenderingContext, st: BenchCountStats): () => void {
        var gl = glObj as unknown as Record<string, (...args: unknown[]) => unknown>;
        var names: string[] = [], own: Record<string, (...args: unknown[]) => unknown> = {};
        for (var k in gl) if (typeof gl[k] === 'function' && k !== 'getError') names.push(k);
        names.forEach(function (k) {
            var f = gl[k];
            if (Object.prototype.hasOwnProperty.call(gl, k)) own[k] = f;
            gl[k] = function () {
                st.glCalls++;
                if (DRAW[k]) {
                    st.draws++;
                    var a = arguments;
                    if (k === 'drawArrays') st.vertices += a[2] as number;
                    else if (k === 'drawElements' || k === 'drawRangeElements') st.vertices += (k === 'drawElements' ? a[1] : a[3]) as number;
                    else if (k === 'drawArraysInstanced') { st.vertices += (a[2] as number) * (a[3] as number); st.instances += a[3] as number; }
                    else { st.vertices += (a[1] as number) * (a[4] as number); st.instances += a[4] as number; }
                } else if (k === 'bufferSubData' || k === 'bufferData') {
                    var bytes = bufferPayloadBytes(k, arguments);
                    if (bytes === null) st.unknownUploadRanges++;
                    else st.uploadBytes += bytes;
                    if (k === 'bufferData' && typeof arguments[1] === 'number' && arguments[1] >= 0) st.bufferAllocBytes += arguments[1];
                } else if (k === 'texSubImage2D' || k === 'texImage2D' || k === 'texSubImage3D' || k === 'texImage3D') {
                    var tbytes = rgba8TexturePayload(k, arguments);
                    if (tbytes === null) st.unknownTexUploads++;
                    else st.uploadBytes += tbytes;
                } else if (k === 'copyTexSubImage2D' || k === 'copyTexSubImage3D') {
                    var cw = arguments[arguments.length - 2] as number, ch = arguments[arguments.length - 1] as number;
                    if (Number.isSafeInteger(cw) && Number.isSafeInteger(ch) && cw >= 0 && ch >= 0) st.copyTexPixels += cw * ch;
                }
                if (!UPLOAD[k]) return f.apply(glObj, arguments as unknown as unknown[]);
                var t0 = now();
                try { return f.apply(glObj, arguments as unknown as unknown[]); } finally { st.uploadMs += now() - t0; st.uploads++; }
            };
        });
        return unwrap(glObj as unknown as Record<string, unknown>, names, own);
    }
    /* GPU time of each frame of one WebGL2 context (EXT_disjoint_timer_query_webgl2, as
     * developers/bench/pixi-mesh-page.js): a query from one counted frame to the next holds every
     * command of the frame between. Information only: never gated or ranked. The calls go to
     * the prototype, past instrumentGL. */
    interface GlFrameTimer { frame(more: boolean): void; poll(): boolean; ms: number; n: number; disjoint: number }
    function glFrameTimer(gl: WebGL2RenderingContext): GlFrameTimer | null {
        if (typeof WebGL2RenderingContext !== 'function' || !(gl instanceof WebGL2RenderingContext)) return null;
        type TimerExt = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
        var P = WebGL2RenderingContext.prototype, ext: TimerExt | null = null;
        try { ext = P.getExtension.call(gl, 'EXT_disjoint_timer_query_webgl2') as TimerExt | null; } catch (_e) { ext = null; }
        if (!ext) return null;
        var X = ext, cur: WebGLQuery | null = null, pending: WebGLQuery[] = [];
        var T: GlFrameTimer = {
            ms: 0, n: 0, disjoint: 0,
            frame: function (more: boolean): void {
                try {
                    if (cur) { P.endQuery.call(gl, X.TIME_ELAPSED_EXT); pending.push(cur); cur = null; }
                    if (more && !P.isContextLost.call(gl)) { var q = P.createQuery.call(gl); if (q) { P.beginQuery.call(gl, X.TIME_ELAPSED_EXT, q); cur = q; } }
                } catch (_e) { cur = null; }
            },
            /* true while results are still to come */
            poll: function (): boolean {
                try {
                    while (pending.length && P.getQueryParameter.call(gl, pending[0], gl.QUERY_RESULT_AVAILABLE)) {
                        var q = pending.shift()!;
                        if (P.getParameter.call(gl, X.GPU_DISJOINT_EXT)) T.disjoint++;
                        else { T.ms += (P.getQueryParameter.call(gl, q, gl.QUERY_RESULT) as number) / 1e6; T.n++; }
                        P.deleteQuery.call(gl, q);
                    }
                } catch (_e) { pending.length = 0; }
                return pending.length > 0;
            }
        };
        return T;
    }
    var CTX_OPS: Record<string, number> = { fill: 1, stroke: 1, drawImage: 1, fillText: 1, strokeText: 1, fillRect: 1, strokeRect: 1, clearRect: 1, putImageData: 1 };
    function instrumentCtx(ctxObj: CanvasRenderingContext2D, st: BenchCountStats): () => void {
        var ctx = ctxObj as unknown as Record<string, (...args: unknown[]) => unknown>;
        var names: string[] = [], own: Record<string, (...args: unknown[]) => unknown> = {};
        for (var k in ctx) if (typeof ctx[k] === 'function') names.push(k);
        names.forEach(function (k) {
            var f = ctx[k];
            if (Object.prototype.hasOwnProperty.call(ctx, k)) own[k] = f;
            ctx[k] = function () {
                st.ctxCalls++;
                if (CTX_OPS[k]) st.ctxDraws++;
                if (k === 'arc') st.ctxArcs++;
                return f.apply(ctxObj, arguments as unknown as unknown[]);
            };
        });
        return unwrap(ctxObj as unknown as Record<string, unknown>, names, own);
    }
    function jellyPoints(): { cells: number; submitted: number; indexed: number } {
        var dr = DR() as LmDrawRender & { _jellyCellsScratch?: LmCell[] }, l = LM(), jc = dr._jellyCellsScratch || [], pts = 0;
        for (var i = 0; i < jc.length; i++) if (jc[i] && jc[i].points) pts += jc[i].points!.length;
        var qt = l.quadtree as (LmPointQuadTree & { size?: number }) | null | undefined, idx = 0;
        if (qt && typeof qt.size === 'number') idx = qt.size;
        else if (typeof WasmQuadTree !== 'undefined' && WasmQuadTree && WasmQuadTree.stats) idx = WasmQuadTree.stats().points;
        return { cells: jc.length, submitted: pts, indexed: idx };
    }
    /* counts that need a WebGL context or a WebGPU device of the renderer */
    var GPU_COUNTS = ['draws', 'glCalls', 'vertices', 'instances', 'uploadBytes', 'bufferAllocBytes', 'unknownUploadRanges', 'unknownTexUploads', 'copyTexPixels', 'uploads', 'uploadMs', 'submits'];
    function countFrames(frames: number): Promise<BenchCountsOut> {
        return new Promise(function (resolve) {
            var dr = DR();
            var st: BenchCountStats = { frames: 0, draws: 0, glCalls: 0, vertices: 0, instances: 0, uploadBytes: 0, bufferAllocBytes: 0, unknownUploadRanges: 0, unknownTexUploads: 0, copyTexPixels: 0, uploads: 0, uploadMs: 0, textRasters: 0, ctxCalls: 0, ctxDraws: 0, ctxArcs: 0, jellyCells: 0, pointsSubmitted: 0, pointsIndexed: 0, glFrames: 0, submits: 0, gpuMs: 0, gpuFrames: 0, gpuDrainMs: 0 };
            var un: (() => void)[] = [], timers: GlFrameTimer[] = [], gpuSources = 0;
            var timeGl = function (g: WebGL2RenderingContext): void { gpuSources++; var t = glFrameTimer(g); if (t) timers.push(t); };
            if (typeof dr._lmRasterText === 'function') {
                var drRec = dr as unknown as Record<string, unknown>;
                var rt = dr._lmRasterText as (...a: unknown[]) => unknown, own = Object.prototype.hasOwnProperty.call(dr, '_lmRasterText');
                drRec['_lmRasterText'] = function () { st.textRasters++; return rt.apply(this, arguments as unknown as unknown[]); };
                un.push(function () { if (own) drRec['_lmRasterText'] = rt; else delete drRec['_lmRasterText']; });
            }
            var pgState = dr._lmPixi as PixiStateView | null | undefined;
            var pg = pgState && pgState.gl;
            if (pg) { un.push(instrumentGL(pg, st)); timeGl(pg); }
            /* PixiJS WebGPU: its device (renderer.gpu.device) */
            var webgpu = !!(pgState && pgState.renderer && pgState.renderer.name === 'webgpu');
            var gdev = webgpu && pgState!.renderer!.gpu ? pgState!.renderer!.gpu!.device : null;
            if (gdev) { un.push(instrumentGPU(gdev, st)); gpuSources++; }
            if (dr.ctx) un.push(instrumentCtx(dr.ctx, st));
            var jp = { cells: 0, submitted: 0, indexed: 0 }, glFrames = 0;
            var finish = function (drainMs: number | null): void {
                var n = st.frames, o = {} as BenchCountsOut;
                Object.keys(st).forEach(function (k) { o[k] = k === 'frames' ? n : k === 'uploadMs' || k === 'textRasters' ? r2(st[k] / n) : Math.round(st[k] / n); });
                o.jellyCells = Math.round(jp.cells / n); o.pointsSubmitted = Math.round(jp.submitted / n); o.pointsIndexed = Math.round(jp.indexed / n);
                o.glFrames = glFrames;
                /* GPU time (information only): the frame means of every timed context, summed */
                var gms = 0, gn = 0;
                timers.forEach(function (t) { if (t.n) { gms += t.ms / t.n; gn = Math.max(gn, t.n); } });
                o.gpuMs = gn ? r2(gms) : null;
                o.gpuFrames = gn;
                o.gpuDrainMs = drainMs === null ? null : r2(drainMs);
                /* what this backend cannot measure is n/a (null), not 0: no WebGL context and no
                 * WebGPU device to count (Canvas2D, PixiJS canvas, a WebGPU device not found) */
                if (!gpuSources || (webgpu && !gdev)) GPU_COUNTS.forEach(function (k) { o[k] = null; });
                else if (webgpu) o.glCalls = null;
                else o.submits = null;
                resolve(o);
            };
            /* (a tick the pacer skipped, gpuPacer, is no frame of the pass; at most 600 in a row) */
            var lastDue = framesDue, skipped = 0;
            function f(): void {
                if (release !== null && framesDue === lastDue && ++skipped < 600) { requestAnimationFrame(f); return; }
                lastDue = framesDue; skipped = 0;
                st.frames++;
                var p = jellyPoints();
                jp.cells += p.cells; jp.submitted += p.submitted; jp.indexed += p.indexed;
                if (dr._lmFrameGL) glFrames++;
                timers.forEach(function (t) { t.frame(true); });
                if (st.frames < frames) requestAnimationFrame(f);
                else {
                    requestAnimationFrame(function () {
                        timers.forEach(function (t) { t.frame(false); });
                        un.forEach(function (u) { u(); });
                        /* WebGPU: how long the queue takes to finish the work submitted so far */
                        var q = gdev && gdev.queue, t0 = now(), drain: Promise<number | null> = q && typeof q.onSubmittedWorkDone === 'function'
                            ? Promise.race([q.onSubmittedWorkDone().then(function () { return now() - t0; }, function () { return null; }), sleep(2000).then(function () { return null; })])
                            : Promise.resolve(null);
                        var polls = 0;
                        var wait = function (): void {
                            var more = false;
                            timers.forEach(function (t) { if (t.poll()) more = true; });
                            if (more && ++polls < 30) { requestAnimationFrame(wait); return; }
                            drain.then(function (ms) { finish(webgpu ? ms : null); });
                        };
                        wait();
                    });
                }
            }
            requestAnimationFrame(f);
        });
    }

    function calibrateGpu(): number {
        var c = document.createElement('canvas');
        c.width = 1024; c.height = 1024;
        var g = c.getContext('webgl2', { antialias: false });
        if (!g) return 0;
        var gl = g;
        function sh(t: number, s: string): WebGLShader { var x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); return x; }
        var p = g.createProgram()!;
        g.attachShader(p, sh(g.VERTEX_SHADER, '#version 300 es\nin vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }'));
        g.attachShader(p, sh(g.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; uniform float u; out vec4 o;\n' +
            'void main() { vec2 q = gl_FragCoord.xy * 0.001 + u; float s = 0.0; for (int i = 0; i < 64; i++) { s += sin(q.x * float(i)) * cos(q.y + s); } o = vec4(fract(s), 0.0, 0.0, 1.0); }'));
        g.linkProgram(p);
        g.useProgram(p);
        var b = g.createBuffer();
        g.bindBuffer(g.ARRAY_BUFFER, b);
        g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
        g.enableVertexAttribArray(0);
        g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
        var u = g.getUniformLocation(p, 'u'), px = new Uint8Array(4), times: number[] = [];
        for (var k = 0; k < 7; k++) {
            var t0 = now();
            for (var d = 0; d < 6; d++) { g.uniform1f(u, k + d * 0.1); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); }
            g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
            times.push(now() - t0);
        }
        var ext = g.getExtension('WEBGL_lose_context');
        if (ext) ext.loseContext();
        times.sort(function (x, y) { return x - y; });
        return r2(times[3]);
    }

    var gpuNameOf: WebGL2RenderingContext | null = null, gpuNameVal = '', probedGpuName: string | null = null;
    function readGpuRenderer(gl: WebGL2RenderingContext): string {
        var ext = gl.getExtension('WEBGL_debug_renderer_info');
        return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    }
    function gpuName(): string {
        try {
            var dr = DR();
            var drPixi = dr && (dr._lmPixi as PixiStateView | null | undefined);
            var cands = [drPixi && drPixi.gl];
            var gl: WebGL2RenderingContext | null = null;
            for (var i = 0; i < cands.length; i++) {
                var g = cands[i];
                if (g && !(typeof g.isContextLost === 'function' && g.isContextLost())) { gl = g; break; }
            }
            if (!gl) {
                if (probedGpuName !== null) return probedGpuName;
                var tc = document.createElement('canvas');
                var tg = tc.getContext('webgl2', { antialias: false });
                if (!tg) return (probedGpuName = 'no WebGL');
                probedGpuName = readGpuRenderer(tg);
                var lex = tg.getExtension('WEBGL_lose_context');
                if (lex) lex.loseContext();
                return probedGpuName;
            }
            if (gpuNameOf === gl) return gpuNameVal;
            gpuNameVal = readGpuRenderer(gl);
            gpuNameOf = gl;
            probedGpuName = gpuNameVal;
            return gpuNameVal;
        } catch (_e) { return '?'; }
    }
    /* the WebGPU adapter (adapter.info): the PixiJS WebGPU renderer's, else with probe one asked
     * of navigator.gpu (a run that asked for WebGPU); null without one. Run identity next to the
     * WEBGL_debug_renderer_info string of gpuName */
    async function adapterInfo(probe?: boolean): Promise<AdapterIdentity | null> {
        try {
            var px = DR()._lmPixi as PixiStateView | null | undefined;
            var ad: GpuAdapterView | null | undefined = px && px.renderer && px.renderer.gpu ? px.renderer.gpu.adapter : null, source = 'renderer';
            if (!ad && probe) {
                var nav = (navigator as unknown as { gpu?: { requestAdapter(): Promise<GpuAdapterView | null> } }).gpu;
                if (nav && typeof nav.requestAdapter === 'function') { ad = await nav.requestAdapter(); source = 'probe'; }
            }
            if (!ad) return null;
            var i = ad.info || {};
            return {
                vendor: String(i.vendor || ''), architecture: String(i.architecture || ''), device: String(i.device || ''), description: String(i.description || ''),
                fallback: !!(i.isFallbackAdapter !== undefined ? i.isFallbackAdapter : ad.isFallbackAdapter), source: source
            };
        } catch (_e) { return null; }
    }
    function heapMB(): number | null {
        try {
            var perf = performance as Performance & { memory?: { usedJSHeapSize: number } };
            return perf.memory ? Math.round(perf.memory.usedJSHeapSize / 1048576 * 10) / 10 : null;
        } catch (_e) { return null; }
    }
    function foodCounts(s: BenchSession): { observations: number; main: number; multi: number; drawn: number; unique: number; extra: number } {
        var l = LM(), obsMain = (l.food || []).length, obsMulti = (l.foodMulti || []).length, drawn = obsMain;
        try {
            var winF = window as unknown as { lmFoodDrawList?: () => unknown[] | null };
            var fl = typeof lmFoodDrawList === 'function' ? lmFoodDrawList : winF.lmFoodDrawList;
            if (typeof fl === 'function') { var d = fl(); drawn = d ? d.length : 0; }
        } catch (_e) { drawn = -1; }
        var unique = s && s.w ? seenFood(s.w, 1 + s.units.length) : 0;
        return { observations: obsMain + obsMulti, main: obsMain, multi: obsMulti, drawn: drawn, unique: unique, extra: drawn - unique };
    }
    function worldCounts(): { cells: number; food: number; foodMulti: number; removed: number; own: number; unitOwn: number; visibleCells: number } {
        var l = LM();
        var n = { cells: l.cells.length, food: l.food.length, foodMulti: (l.foodMulti || []).length, removed: (l.removedCells || []).length, own: (l.playerCells || []).length, unitOwn: (l.playerCellsMulti || []).length, visibleCells: 0 };
        var vis = 0;
        for (var i = 0; i < l.cells.length; i++) { var c = l.cells[i]; if (c && !c.removed && !c.invisible) vis++; }
        n.visibleCells = vis;
        return n;
    }

    async function run(specInput: SceneInput, opts?: { warmMs?: number; measureMs?: number; countFrames?: number; raw?: boolean }): Promise<BenchRunResult> {
        var o = opts || {};
        var spec: SceneSpec = specInput.name ? (specInput as SceneSpec) : scene(specInput);
        var s = setup(spec);
        var warm = o.warmMs != null ? o.warmMs : 2000, ms = o.measureMs != null ? o.measureMs : 4000;
        s.paused = false; s.last = now();
        await sleep(warm);
        var heap0 = heapMB();
        startMeasure(s);
        var fr = await measureFrames(s, ms);
        stopMeasure(s);
        var dr = DR();
        var worldEnd = worldCounts(), foodEnd = foodCounts(s), backendEnd = detectBackend(dr), gpuEnd = gpuName();
        var cnt = await countFrames(o.countFrames || 20);
        var res: BenchRunResult = {
            name: spec.name, spec: spec, version: VERSION, backend: backendEnd, gpu: gpuEnd, dpr: window.devicePixelRatio || 1,
            canvas: [dr.canvasWidth, dr.canvasHeight], scale: VIEW.scale, settings: s.settings || {},
            sockets: { requested: s.socketsRequested, actual: s.socketsActual },
            frames: fr.iv.length, secs: r2(fr.secs), fps: r2(fr.iv.length / fr.secs), ticksPerSec: r2(fr.ticks / fr.secs),
            glShare: fr.iv.length ? r2(fr.glFrames / fr.iv.length) : 0,
            whyCounts: fr.whyCounts, present: fr.present, pixi: fr.pixi,
            frameMs: dist(fr.iv), renderMs: dist(fr.rt), packetMsPerSec: r2(fr.packetMs / fr.secs), longTasks: fr.longTasks, rafIntervalsMs: o.raw ? fr.iv.map(r2) : undefined,
            stages: {}, counts: cnt, world: worldEnd, foodObs: foodEnd, heapMB: { before: heap0, after: heapMB() }, errors: s.errors, missingStages: s.missing
        };
        var n = Math.max(1, fr.iv.length);
        for (var i = 0; i < STAGES.length; i++) {
            if (s.sc.cnt[i]) res.stages[STAGES[i]] = { msPerFrame: Math.round(s.sc.acc[i] / n * 1000) / 1000, calls: Math.round(s.sc.cnt[i] / n * 10) / 10 };
        }
        res.stagesTotalMsPerFrame = r2(Object.keys(res.stages).reduce(function (a, k) { return a + res.stages[k].msPerFrame; }, 0));
        return res;
    }

    async function capture(opts?: { ticks?: number; frames?: number; settleMs?: number }): Promise<CaptureOut> {
        var o = opts || {};
        var s = ses;
        if (!s) throw new Error('no scene');
        var cur: BenchSession = s;
        var ticks = o.ticks != null ? o.ticks : 20, frames = o.frames || 12;
        cur.paused = true;
        var out: CaptureOut, pixiFrames = 0, gpuWaitMs = -1, dr = DR();
        try {
            /* the world fed again on an idle GPU, the settle's frames paced, then the capture's own frames
             * drawn and read back on an idle GPU, the page's held (holdFrames) */
            await frameHold(true);
            await frameHold(false);
            await sleep(100);
            var l = LM();
            cur.units.forEach(function (u) { try { if (u.flushCellsData) u.flushCellsData(); } catch (_e) { } });
            feedMain(encodeClear());
            feedMain(encodeBorder());
            /* (#201: a spectated scene stays spectated, no own cell) */
            if (!cur.spec.spectate) feedMain(encodeAddOwn(1));
            var views = cur.w.views;
            cur.w = createWorld(cur.spec);
            if (views) cur.w.views = views;
            for (var t = 0; t < ticks; t++) step(cur.w);
            feedMain(encodeUpdate(cur.w, 0, true));
            cur.units.forEach(function (u, i) {
                if (!views) feedUnit(u, encodeAddOwn(socketId(cur.spec, i + 1, 2 + i)));
                else feedUnit(u, encodeBorder());
                feedUnit(u, encodeUpdate(cur.w, i + 1, true));
            });
            await sleep(o.settleMs || 1500);
            dr = DR();
            gpuWaitMs = await frameHold(true);
            Math.random = makeRng(777);
            /* the jelly jitter state seeds itself from this Math.random again */
            delete window._lmJellyRnd;
            try {
                l.cells.forEach(function (c: LmCell | null | undefined) { if (c && c.points) { c.points.length = 0; if (c.pointsVel) c.pointsVel.length = 0; } });
                pixiFrames = denseFrames(dr, frames);
                out = composite();
            } finally { Math.random = cur.random; }
        } finally { await frameHold(false); }
        out.world = worldCounts(); out.gl = !!dr._lmFrameGL; out.backend = detectBackend(dr); out.pixiFrames = pixiFrames; out.gpuWaitMs = gpuWaitMs;
        return out;
    }
    /* the page's frame hook of a bench session (holdFrames): paced (gpuPacer) from setup to teardown;
     * frameHold(true) holds the frames and resolves when the GPU has done the queued work (gpuCaughtUp on
     * PixiJS's WebGL2 context: its ms, -1 without one), frameHold(false) paces them again. bench-client
     * holds them around its page screenshot too, which waits on the GPU as the capture's readback does.
     * A failed wait paces them again. framesDue counts the frames the hook let the page draw. */
    var release: (() => void) | null = null, pacer: { due: () => boolean; drop: () => void } | null = null, holding = false, framesDue = 0;
    function pixiGl(): WebGL2RenderingContext | null {
        var px = DR()._lmPixi as { gl?: unknown } | null | undefined;
        return px && typeof WebGL2RenderingContext === 'function' && px.gl instanceof WebGL2RenderingContext ? px.gl : null;
    }
    function paceFrames(): void {
        letFramesGo();
        var pc = pacer = gpuPacer(pixiGl, GPU_IN_FLIGHT);
        release = holdFrames(DR() as unknown as FrameHoldDr, function (): boolean {
            if (holding || !pc.due()) return false;
            framesDue++;
            return true;
        });
    }
    function letFramesGo(): void {
        if (release) { release(); release = null; }
        if (pacer) { pacer.drop(); pacer = null; }
        holding = false;
    }
    async function frameHold(on: boolean): Promise<number> {
        if (!release) throw new Error('no scene');
        holding = on;
        if (!on) return 0;
        try { return await gpuCaughtUp(pixiGl(), sleep, now, 20000, 20); } catch (e) { holding = false; throw e; }
    }
    function composite(): CaptureOut {
        var dr = DR(), base = dr.canvas!, W = base.width, H = base.height;
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d')!;
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        var px = dr._lmPixi as PixiStateView | null | undefined;
        var pxCanvas = px && (px.canvas || (px.renderer && px.renderer.canvas));
        var pixiActive = !!(px && (px.frames || 0) > 0 && typeof dr._lmPixiActive === 'function' && dr._lmPixiActive());
        var raw: (HTMLCanvasElement | null | undefined)[] = [dr.backgroundCanvas, dr.canvas, pxCanvas, dr.glCanvas], seen: HTMLCanvasElement[] = [], layers: HTMLCanvasElement[] = [];
        for (var i = 0; i < raw.length; i++) {
            var e = raw[i];
            if (!e || seen.indexOf(e) >= 0) continue;
            seen.push(e);
            if (!e.width || e.style.display === 'none') continue;
            if (pixiActive && e !== pxCanvas && e.style.filter === 'opacity(0)' &&
                (e === dr.canvas || (px && px.extras && typeof px.extras.has === 'function' && px.extras.has(e)))) continue;
            layers.push(e);
        }
        layers.sort(function (a, b) { return (+getComputedStyle(a).zIndex || 0) - (+getComputedStyle(b).zIndex || 0); });
        drawLayers<HTMLCanvasElement>(x, layers, W, H);
        return { png: c.toDataURL('image/png'), w: W, h: H, layers: layers.map(function (e) { return e.id || e.tagName; }) };
    }
    async function diffImages(a: string, b: string): Promise<{ sizeDiffers?: boolean; max?: number; mean?: number; differing?: number; differingPct?: number; over8?: number }> {
        function load(u: string): Promise<HTMLImageElement> { return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = u; }); }
        var A = await load(a), B = await load(b);
        if (A.width !== B.width || A.height !== B.height) return { sizeDiffers: true };
        function px(img: HTMLImageElement): Uint8ClampedArray { var c = document.createElement('canvas'); c.width = img.width; c.height = img.height; var x = c.getContext('2d')!; x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; }
        var pa = px(A), pb = px(B), max = 0, sum = 0, n = 0, over8 = 0, pixN = pa.length / 4;
        for (var i = 0; i < pa.length; i += 4) {
            var d = Math.max(Math.abs(pa[i] - pb[i]), Math.abs(pa[i + 1] - pb[i + 1]), Math.abs(pa[i + 2] - pb[i + 2]));
            if (d) { n++; sum += d; if (d > max) max = d; if (d > 8) over8++; }
        }
        return { max: max, mean: Math.round(sum / pixN * 1000) / 1000, differing: n, differingPct: Math.round(n / pixN * 10000) / 100, over8: over8 };
    }

    async function runAll(list?: string | SceneInput[], opts?: { warmMs?: number; measureMs?: number; countFrames?: number; onScene?: (r: BenchRunResult) => unknown }): Promise<BenchRunResult[]> {
        var specs: SceneInput[];
        if (typeof list === 'string' || !list) specs = matrix((list as string) || 'quick');
        else specs = list;
        var out: BenchRunResult[] = [];
        try {
            for (var i = 0; i < specs.length; i++) {
                out.push(await run(specs[i], opts));
                if (opts && opts.onScene) await opts.onScene(out[out.length - 1]);
            }
        } finally { teardown(); }
        return out;
    }
    function summary(results: readonly BenchRunResult[]): string {
        var lines = ['scene | fps | frame p50/p95/p99 ms | render p50/p95 ms | GL share | GL draws | points sub/idx | heap MB'];
        results.forEach(function (r) {
            lines.push([r.name, r.fps, r.frameMs.p50 + '/' + r.frameMs.p95 + '/' + r.frameMs.p99, r.renderMs.p50 + '/' + r.renderMs.p95, r.glShare,
                r.counts.draws, r.counts.pointsSubmitted + '/' + r.counts.pointsIndexed, r.heapMB.after].join(' | '));
        });
        return lines.join('\n');
    }

    var api = {} as BenchFullApi;
    var apiRec = api as unknown as Record<string, unknown>;
    var pureRec = pure as unknown as Record<string, unknown>;
    Object.keys(pure).forEach(function (k) { apiRec[k] = pureRec[k]; });
    api.calibrateGpu = calibrateGpu; api.adapterInfo = adapterInfo;
    api.run = run; api.runAll = runAll; api.capture = capture; api.frameHold = frameHold; api.stop = teardown; api.diffImages = diffImages; api.summary = summary; api.detectBackend = detectBackend;
    api.state = function () { return ses ? { on: true, name: ses.spec.name, tick: ses.w.tick, errors: ses.errors, units: ses.units.length } : { on: false }; };
    api.pause = function (p) { if (ses) { ses.paused = p !== false; ses.last = now(); } };
    /* 115 P16 L7: the browser warm-state cycle, n times (5): the renderer setting to the other backend
     * and back (as the settings menu: lmRenderBackendPref(true), _lmPixiSettingChanged; each waits for
     * a ready PixiJS), the PixiJS canvas's WebGL context lost and restored, a hidden and visible tab,
     * a Practice start and stop where loaded. After each: the warm state held (bench-client's --eval
     * adds the heap after a forced GC before and after the whole cycle) */
    api.cycle = async function (o) {
        var n = o && o.n ? o.n : 5, out: BenchCycleRow[] = [], w = window as unknown as Record<string, unknown>;
        var S = w['defaultmapsettings'] as Record<string, unknown>, pref = w['lmRenderBackendPref'] as ((c?: boolean) => string) | undefined;
        var pr = function (): Record<string, unknown> | null { return ((DR() as unknown as Record<string, unknown>)['_lmPixi'] as Record<string, unknown> | null) || null; };
        var home = detectBackend(DR()) === 'pixi-canvas' ? 'canvas' : 'auto';
        var wait = function (ms: number): Promise<void> { return new Promise<void>(function (r) { setTimeout(r, ms); }); };
        var ready = async function (): Promise<string> { for (var t = 0; t < 100; t++) { var P = pr(); if (P && P['state'] === 'ready') return 'ready'; await wait(50); } var P2 = pr(); return P2 ? String(P2['state']) : 'none'; };
        var setBackend = async function (v: string): Promise<string> {
            S['renderBackend'] = v; if (pref) pref(true);
            var dr = DR() as unknown as { _lmPixiSettingChanged?: () => void };
            if (typeof dr._lmPixiSettingChanged === 'function') dr._lmPixiSettingChanged();
            await wait(100);
            return ready();
        };
        var hidden = async function (h: boolean): Promise<void> { Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return h; } }); document.dispatchEvent(new Event('visibilitychange')); await wait(200); };
        var size = function (m: unknown): number { return m instanceof Map ? m.size : -1; };
        for (var i = 0; i < n; i++) {
            var states = [await setBackend(home === 'canvas' ? 'auto' : 'canvas'), await setBackend(home)];
            var P = pr(), cv = P && P['canvas'] instanceof HTMLCanvasElement ? P['canvas'] : null;
            var gl = cv && home !== 'canvas' ? cv.getContext('webgl2') : null, ext = gl ? gl.getExtension('WEBGL_lose_context') : null;
            if (ext) { ext.loseContext(); await wait(200); ext.restoreContext(); await wait(200); states.push(await ready()); }
            await hidden(true); await hidden(false);
            Reflect.deleteProperty(document, 'hidden');
            var LP = w['LMPractice'] as { start?: (c: object, o?: { confirm?: boolean }) => boolean; stop?: (rejoin?: boolean) => void } | undefined;
            if (LP && LP.start && LP.stop) { LP.start({}, { confirm: true }); await wait(300); LP.stop(false); await wait(300); }
            var dr = DR() as unknown as Record<string, unknown>, P3 = pr(), mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
            var tex = P3 && P3['renderer'] ? (P3['renderer'] as { texture?: { managedTextures?: unknown[] } }).texture : null;
            out.push({ cycle: i + 1, states: states, backend: detectBackend(DR()), heapMB: mem ? Math.round(mem.usedJSHeapSize / 10485.76) / 100 : -1,
                text: size(dr['glTextCache']), pxOff: size(dr['_lmPxOff']), pxArcs: size(dr['_lmPxArcs']), slots: P3 && Array.isArray(P3['slots']) ? P3['slots'].length : -1,
                textures: tex && Array.isArray(tex.managedTextures) ? tex.managedTextures.length : -1 });
        }
        return out;
    };
    benchRoot.LMBenchDense = api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var module: { exports: unknown } | undefined;
