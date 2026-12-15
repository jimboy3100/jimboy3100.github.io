/* Frame-start cost of Multibox / Full Map observations (plain Node, no browser, no server).
 *
 * Loads the real code (the multibox block with lmMbFrameHide, the cell class with moveCell, LM's
 * sortCells and the whole of spect.js) into one function scope with a simulated clock and runs the start of
 * drawRender's frame over seeded worlds: every cell's moveCell, sortCells, lmMbFrameHide (core/world/frame-step.js),
 * each part timed alone. Every
 * connection sends a world update every 40 ms (phases spread); a copy of one entity on two
 * connections gets the same server position. Reports per part median / p95 ms per frame and the
 * observations: all cells (n), drawn after the hide step (vis), hidden copies (hid), cells of the
 * frame's camera (cam), observations per drawn cell (n / vis).
 *
 * Scenes (main view 4400 x 2475; units round it; Full Map: 15 tiles over the 14142 map):
 *   single  2P  6P  single+FM  2P+FM  6P+FM
 *   single+sp  spect  'FM spect' (the in-game spectator: player false, its view 1500 right of the
 *   main one, as it follows the cursor; spect and 'FM spect': the main connection spectates, no own
 *   cell, LM.play false)
 *
 *   node developers/bench/mbframe.js [--frames N (600)] [--warm N (240)] [--runs N (3)]
 *        [--scenes a,b] [--src FILE (ogario.v4.js)] [--spect FILE] [--json FILE] [--skip-hidden]
 *        [--check [--strict-budget] [--budget-file FILE (perf-budgets.json)]] [--inject-ms N] [--phases]
 *        [--verdicts FILE [--against FILE]] [--scale]
 *   --check        compare each scene's frame ms (moveCell + sortCells + lmMbFrameHide of one frame,
 *                  p50 and p95; --food: lmFoodDrawList steady p50 / p95, all p99) divided by calibrationMs
 *                  with developers/bench/perf-budgets.json (perf-budget.ts); exit 1 over a limit. The
 *                  numbers are the median of the runs' own p50 / p95 (not pooled percentiles); also
 *                  the hide step's p50 / p95 alone (hideP50 / hideP95, checked where a limit is set)
 *   --strict-budget  with --check only, not with --skip-hidden (parent only): the raw ratio against the
 *                  limit, every requested scene once with all its limited metrics, and every run's
 *                  evidence (--runs results, each with a complete GC record and finite quantiles); a
 *                  failed piece of evidence exits 1 too
 *   --inject-ms N  N ms of busy work in every measured frame (in the hide step; --food: in the draw):
 *                  the self-test of --check, which must then fail
 *   --json FILE    { calibrationMs, gc: { minor, major, incremental, weak, count, ms } (every run's
 *                  measured frames), rows (each with its gc per run), check }
 *   --skip-hidden  moveCell only for the cells drawn last frame: the most a frame could save by not
 *                  interpolating hidden copies (NOT the same result: a measurement only)
 *   --phases       time the parts of lmMbFrameHide (feed, cover, keys, rank, match, late, tail, grid) in
 *                  the bench's copy of the code; default scenes 6P,6P+FM; not with --check, --food or
 *                  --inject-ms. Each scene: --runs plain children and --runs timed ones, by turns; the
 *                  sum of the phase means against the plain hide mean (reported, not a gate)
 *   --verdicts FILE  the parity gate of the hide step (no timing): after every frame (warm-up included)
 *                  an FNV-1a hash of what the hide step decided, per cell in LM.cells order (id, spectator,
 *                  invisible, _lmMbPosDup, _lmOwnProxy, the twin's id, the proxy owner's id, color,
 *                  _lmCanonId) and of LM._lmMbProxyCells and LM.removedCells (ids, invisible). Seeded
 *                  scenes and a simulated clock: --runs children per scene must agree, else exit 1. Writes
 *                  { frames, warm, scenes: { name: [hash per frame] } }. Not with --check, --phases, --food,
 *                  --inject-ms or --skip-hidden. Another version of the engine: --src / --spect
 *   --against FILE with --verdicts: compare with an earlier --verdicts file (same --frames / --warm); exit 1
 *                  at a scene missing there or the first frame that differs
 *   --food         GP-09 food transitions: 6000 pellets, each connection's copies in its view (main:
 *                  LM.food; others: lmObsTrack + lmFoodAdd), the main socket eats 2 per update (its
 *                  eat record: lmFoodRemove(c, true)), and the tiles stall and recover by turns (every
 *                  3 s: one tile for 1.5 s; then 3 together for 1.2 s, every 4th round all of them; a
 *                  stalled one's world stamp stands still, its packets stop; on recovery its copies of
 *                  the pellets eaten meanwhile are removed). lmFoodDrawList (lmFoodFrame, with
 *                  _lmFoodStaleSweep timed apart) each frame; the transition frames (a stall starts or
 *                  ends) apart from the others. Default scenes: single+FM, 6P+FM, FM spect
 *   --scale        #225 3D, the controlled comparison of 1 to 6 units, alone and with the Full Map (15 tiles): scenes
 *                  single, 2P..6P and the same with +FM (3P, 4P and 5P are only here, not in the default list);
 *                  --runs rounds, interleaved: every round runs every scene once, each round in another order (the
 *                  list turned by one), so a slow spell of the machine falls on all scenes alike. Per scene the median
 *                  of the runs' frame p50 / p95 and its spread (min..max of the runs' p50), the hidden copies (the hide
 *                  step's duplicates), frame ms per connection and the cost each added unit brings (the median frame
 *                  p50 minus the scene with one unit less). Not with --check, --food, --phases, --verdicts or --inject-ms
 * Each scene and run in its own process. Timings are of this machine; compare runs of one
 * machine only. */
'use strict';
import fs = require('fs');
import cp = require('child_process');
import perfHooks = require('perf_hooks');
import perfBudget = require('./perf-budget');
const { performance: realPerf } = perfHooks;

interface SourcePathsMod {
    readSource(target: string, root?: string): string;
    resolvePath(relPath: string, root?: string): string;
    stateTableOf(text: string): string;
}
interface SceneConfig {
    units: number;
    fm: number;
    spect?: number;
    spectating?: boolean;
}
interface MbCell {
    x: number;
    y: number;
    size: number;
    targetX: number;
    startX: number;
    targetY: number;
    startY: number;
    targetSize: number;
    startSize: number;
    updateTime: number;
    spectator: number;
    _lmRawId: number;
    _lmGen?: number;
    _lmFoodX?: number;
    _lmVX?: number;
    _lmVY?: number;
    _lmSrvName?: string;
    /* --verdicts: the cell's id and colour and the hide step's verdicts */
    id?: number;
    color?: string;
    _lmMbPosDup?: boolean;
    _lmMbTwin?: MbCell | null;
    _lmOwnProxy?: MbCell | null;
    _lmCanonId?: number | string;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
    _cellsIdx?: number;
    invisible?: boolean;
    removed?: boolean;
    moveCell(): void;
}
interface MbFoodApi {
    draw(): void;
    add(c: MbCell): void;
    remove(c: MbCell, eaten: boolean): void;
    track(c: MbCell, k: number): void;
    untrack(c: MbCell): void;
    state?: { list: MbCell[] };
    wrapSweep(w: (orig: (spects: unknown, now: number) => void) => (spects: unknown, now: number) => void): void;
}
interface LoadedMbApi {
    hide(): void;
    packet(): void;
    feed: Record<number, boolean>;
    food: MbFoodApi | null;
}
interface BenchSpect {
    number: number;
    player: boolean;
    active: boolean | undefined;
    time: number;
    isSocketOpen(): boolean;
    _lmFeedOk(): boolean;
    _lmCoverageOk(): boolean;
    transformReady(): boolean;
    _lmStallAt: number;
    connectionGeneration: number;
    _lmWorldStamp(this: BenchSpect): number;
    _lmServerViewDisplay(out: number[]): number[];
}
interface MbWorldWindow {
    legendmod: {
        cells: MbCell[];
        removedCells: MbCell[];
        food: MbCell[];
        viruses: MbCell[];
        playerCells: MbCell[];
        playerCellsMulti: MbCell[];
        indexedCells: Record<number, MbCell>;
        time: number;
        gameMode: string;
        integrity: boolean;
        serverType: string;
        ws: string;
        ghostCells: unknown[];
        ghostCellsTime?: number;
        leaderboard: unknown[];
        play: boolean;
        _lmLastWorldUpdate: number;
        camMinX: number;
        camMinY: number;
        camMaxX: number;
        camMaxY: number;
        srvViewMinX?: number;
        srvViewMinY?: number;
        srvViewMaxX?: number;
        srvViewMaxY?: number;
        _lmMbProxyCells?: MbCell[];
        sortCells(): void;
    };
    legendmod1: new (id: number, x: number, y: number, r: number, color: string, isFood: boolean, isVirus: boolean, f1: boolean, f2: boolean, f3: boolean) => MbCell;
    spects: BenchSpect[];
    profiles: { nick: string; color: string; skinURL: string }[];
    multiboxPlayerEnabled: number | null;
    LMEvents: { _has: () => boolean; emit(): void };
    application: { mbSlots: number[]; teamPlayers: unknown[]; customSkinsCache: Record<string, unknown> };
    defaultmapsettings: { animation: number; suckAnimation: boolean; showGhostCells: boolean; middleMultiViewWhenClose: boolean };
    defaultSettings: Record<string, unknown>;
    window: MbWorldWindow;
}
interface ParsedArgs {
    frames: number;
    warm: number;
    runs: number;
    scenes: string;
    src: string;
    spect: string;
    json: string;
    child: string;
    skipHidden: boolean;
    food: boolean;
    check: boolean;
    budgetFile: string;
    injectMs: number;
    phases: boolean;
    /* --verdicts FILE (a child: collect them), --against FILE */
    verdicts: string;
    against: string;
    /* --strict-budget (parent only) */
    strictBudget: boolean;
    /* --scale: #225 3D, 1 to 6 units with and without the Full Map, interleaved rounds */
    scale: boolean;
}
interface FoodChildResult {
    scene: string;
    conn: number;
    food: true;
    pellets: number;
    stalls: number;
    sweeps: number;
    steady: [number, number, number];
    turn: [number, number, number];
    sweep: [number, number, number];
    all: [number, number, number];
    turns: number;
    gc?: perfBudget.GcStats;
}
interface BodyChildResult {
    scene: string;
    conn: number;
    n: number;
    vis: number;
    hid: number;
    cam: number;
    camVis: number;
    move: [number, number];
    sort: [number, number];
    hide: [number, number];
    total: [number, number];
    hideMean: number;
    /* --phases: p50, p95, mean ms of each part of lmMbFrameHide (HIDE_PHASES, then grid) */
    phases?: Record<string, [number, number, number]>;
    /* --verdicts: one 8-digit hex hash per frame, joined */
    verdicts?: string;
    gc?: perfBudget.GcStats;
}
interface Pellet {
    i: number;
    x: number;
    y: number;
    alive: boolean;
    copies: (MbCell | null)[];
}

const { readSource: _lmReadSource, resolvePath: _lmResolvePath, stateTableOf } = require('../tests/lib/source-paths') as SourcePathsMod;

const SCENES: Record<string, SceneConfig> = {
    'single': { units: 0, fm: 0 },
    '2P': { units: 1, fm: 0 },
    '6P': { units: 5, fm: 0 },
    'single+FM': { units: 0, fm: 15 },
    '2P+FM': { units: 1, fm: 15 },
    '6P+FM': { units: 5, fm: 15 },
    /* #225 3D (--scale only): the unit counts between */
    '3P': { units: 2, fm: 0 },
    '4P': { units: 3, fm: 0 },
    '5P': { units: 4, fm: 0 },
    '3P+FM': { units: 2, fm: 15 },
    '4P+FM': { units: 3, fm: 15 },
    '5P+FM': { units: 4, fm: 15 },
    /* #240 (as many players as profiles): 10 and 15 players, alone and with the Full Map (--scenes only) */
    '10P': { units: 9, fm: 0 },
    '15P': { units: 14, fm: 0 },
    '10P+FM': { units: 9, fm: 15 },
    '15P+FM': { units: 14, fm: 15 },
    /* the spectate cases of the handoff's matrix (section 15): B P1 playing + the in-game spectator,
     * H the main connection spectating (no own cell) + the in-game spectator, I spectating + the
     * 15 tiles (Full Map spectate, no playing unit) */
    'single+sp': { units: 0, fm: 0, spect: 1 },
    'spect': { units: 0, fm: 0, spect: 1, spectating: true },
    'FM spect': { units: 0, fm: 15, spectating: true }
};
/* the scenes run without --scenes (the --scale ones apart) and the --scale comparison's */
const DEFAULT_SCENES = ['single', '2P', '6P', 'single+FM', '2P+FM', '6P+FM', 'single+sp', 'spect', 'FM spect'];
const SCALE_SCENES = ['single', '2P', '3P', '4P', '5P', '6P', 'single+FM', '2P+FM', '3P+FM', '4P+FM', '5P+FM', '6P+FM'];
function parseArgs(argv: string[]): ParsedArgs {
    const o: ParsedArgs = { frames: 600, warm: 240, runs: 3, scenes: '', src: '', spect: '', json: '', child: '', skipHidden: false, food: false, check: false, budgetFile: '', injectMs: 0, phases: false, verdicts: '', against: '', strictBudget: false, scale: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i]!, v = argv[i + 1]!;
        if (a === '--frames') { o.frames = +v; i++; } else if (a === '--warm') { o.warm = +v; i++; }
        else if (a === '--runs') { o.runs = +v; i++; } else if (a === '--scenes') { o.scenes = v; i++; }
        else if (a === '--src') { o.src = v; i++; } else if (a === '--spect') { o.spect = v; i++; }
        else if (a === '--json') { o.json = v; i++; } else if (a === '--skip-hidden') o.skipHidden = true; else if (a === '--food') o.food = true;
        else if (a === '--child') { o.child = v; i++; }
        else if (a === '--check') o.check = true; else if (a === '--budget-file') { o.budgetFile = v; i++; }
        else if (a === '--inject-ms') { o.injectMs = +v; i++; if (!(o.injectMs >= 0)) throw new Error('--inject-ms needs a number of ms'); }
        else if (a === '--phases') o.phases = true;
        else if (a === '--verdicts') { o.verdicts = v; i++; } else if (a === '--against') { o.against = v; i++; }
        else if (a === '--strict-budget') o.strictBudget = true;
        else if (a === '--scale') o.scale = true;
        else throw new Error('unknown argument ' + a);
    }
    if (o.strictBudget && !o.check) throw new Error('--strict-budget needs --check');
    if (o.strictBudget && o.skipHidden) throw new Error('--strict-budget times the shipped frame: not with --skip-hidden');
    if (o.phases && (o.check || o.food || o.injectMs)) throw new Error('--phases is a measurement: not with --check, --food or --inject-ms');
    if (o.verdicts === undefined || o.against === undefined) throw new Error('--verdicts and --against need a file');
    if (o.against && !o.verdicts) throw new Error('--against needs --verdicts');
    if (o.verdicts && (o.check || o.phases || o.food || o.injectMs || o.skipHidden)) throw new Error('--verdicts is the parity gate: not with --check, --phases, --food, --inject-ms or --skip-hidden');
    if (o.scale && (o.check || o.food || o.phases || o.verdicts || o.injectMs)) throw new Error('--scale is a measurement: not with --check, --food, --phases, --verdicts or --inject-ms');
    if (!o.scenes) o.scenes = o.food ? 'single+FM,6P+FM,FM spect' : o.phases ? '6P,6P+FM' : o.scale ? SCALE_SCENES.join(',') : DEFAULT_SCENES.join(',');
    return o;
}
/* --phases: the parts of lmMbFrameHide. Part i+1 starts at the line of HIDE_ANCHORS[i] (text of the
 * generated mb-twins.js, each a line start found exactly once in the function); 'grid' is every
 * _lmMbBuildGrid call, taken out of the part it ran in. The markers go only into the bench's loaded
 * copy, never into the shipped code: a refactor that moves an anchor makes --phases throw. */
const HIDE_PHASES = ['feed', 'cover', 'keys', 'rank', 'match', 'late', 'tail'];
const HIDE_ANCHORS = ['    if (drawOnly)', '    var n = cells.length, maxConn = 0, late = 0;', '    var nb = 4 * maxConn + 5;',
    '    for (i = 0; i < k; i++) {', '    if (late) {', '    _lmMbCanonRepair(LM);'];
function instrumentHide(mb: string): string {
    const start = mb.indexOf('function lmMbFrameHide() {'), end = start < 0 ? -1 : mb.indexOf('\n}\n', start);
    if (start < 0 || end < 0) throw new Error('--phases: lmMbFrameHide not found');
    const fn = mb.slice(start, end), at: number[] = [];
    for (const anchor of HIDE_ANCHORS) {
        const i = fn.indexOf('\n' + anchor);
        if (i < 0 || fn.indexOf('\n' + anchor, i + 1) >= 0) throw new Error('--phases: anchor not found once in lmMbFrameHide: ' + anchor);
        at.push(start + i + 1);
    }
    let out = mb;
    for (let k = at.length - 1; k >= 0; k--) out = out.slice(0, at[k]) + '    __lmPh(' + (k + 1) + ');\n' + out.slice(at[k]);
    return out + '\nif (typeof _lmMbBuildGrid !== "function") throw new Error("--phases: no _lmMbBuildGrid"); _lmMbBuildGrid = __lmPhWrap(_lmMbBuildGrid);\n';
}
function between(src: string, a: string, b: string, inclB?: boolean): string | null {
    const i = src.indexOf(a);
    if (i < 0) return null;
    const j = src.indexOf(b, i + a.length);
    return j < 0 ? null : src.slice(i, inclB ? j + b.length : j);
}
/* --verdicts: the FNV-1a (32 bit) hash of the hide step's verdicts after one frame (see the header) */
function verdictHash(LM: MbWorldWindow['legendmod']): string {
    let h = 0x811c9dc5;
    const n = (v: number): void => { h = Math.imul(h ^ (v & 0xffff), 16777619); h = Math.imul(h ^ ((v >>> 16) & 0xffff), 16777619); };
    const s = (v: number | string | undefined): void => { const t = v === undefined ? '' : typeof v + v; n(t.length); for (let i = 0; i < t.length; i++) n(t.charCodeAt(i)); };
    n(LM.cells.length);
    for (const c of LM.cells) {
        if (!c) { n(-1); continue; }
        n(c.id ?? -1); n(c.spectator); n((c.invisible ? 1 : 0) | (c._lmMbPosDup ? 2 : 0) | (c._lmOwnProxy ? 4 : 0));
        n(c._lmMbTwin ? c._lmMbTwin.id ?? -1 : 0); n(c._lmOwnProxy ? c._lmOwnProxy.id ?? -1 : 0); s(c.color); s(c._lmCanonId);
    }
    for (const list of [LM._lmMbProxyCells || [], LM.removedCells]) { n(list.length); for (const c of list) { n(c ? c.id ?? -1 : -2); n(c && c.invisible ? 1 : 0); } }
    return (h >>> 0).toString(16).padStart(8, '0');
}
const PRELUDE = [
    'var window = __W, Date = __Date, performance = __perf, console = __console;',
    'var setTimeout = function () { return 0; }, clearTimeout = function () { }, setInterval = function () { return 0; }, clearInterval = function () { };',
    'var WebSocket = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }, toastr = { info: function () { }, warning: function () { }, error: function () { }, success: function () { } };',
    'var $ = function () { return { val: function () { return ""; }, on: function () { }, each: function () { } }; };',
    'var LM = __W.legendmod, legendmod = LM, application = __W.application, profiles = __W.profiles;',
    'var defaultmapsettings = __W.defaultmapsettings, defaultSettings = __W.defaultSettings, spects = __W.spects;',
    'var _DEATH_SLOWMO_ANIM = 600;',
    'function lmTimeAlive() { } function lmSkinsShown() { return false; } function removeEmojis(s) { return s; } function lmT(k) { return k; }',
    'function lmDlSync() { } function escape(s) { return s; }'
].join('\n');
function load(file: string, spectFile: string, phases: boolean) {
    const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
    const core = read(file), spect = read(spectFile);
    const mb = between(core, 'var LM_UNIT_ID_STEP', '\n(function installOfficialAgarIdentityCapture');
    const cls = between(core, '    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n', true);
    const sort = between(core, '        sortCells() {', '        calculatePlayerMassAndPosition() {');
    if (!mb || !cls || !sort || mb.indexOf('function lmMbFrameHide(') < 0) throw new Error('code not found in ' + file);
    /* lmStateTable of lib-guard.js (STATE-2): the body of a tile's and a unit's state steps */
    const body = PRELUDE + '\n' + stateTableOf(core) + (phases ? instrumentHide(mb) : mb) + '\n' + cls + '\nwindow.legendmod1 = ogarbasicassembly;\n' +
        'var _lmSortOwner = {\n' + sort + '};\nLM.sortCells = _lmSortOwner.sortCells; LM._lmCellOrder = _lmSortOwner._lmCellOrder; LM._lmRebuildCellsIdx = _lmSortOwner._lmRebuildCellsIdx;\n' +
        spect + '\nreturn { hide: lmMbFrameHide, packet: typeof lmMbWorldPacket === "function" ? lmMbWorldPacket : function () { }, feed: _lmMbFeed,' +
        /* --food: the food list's entry points; the stale sweep wrapped from inside (timed apart) */
        ' food: typeof lmFoodDrawList === "function" ? { draw: lmFoodDrawList, add: lmFoodAdd, remove: lmFoodRemove, track: lmObsTrack, untrack: lmObsUntrack, state: _lmFood,' +
        ' wrapSweep: function (w) { _lmFoodStaleSweep = w(_lmFoodStaleSweep); } } : null };';
    /* __lmPh / __lmPhWrap: the --phases markers (never called without it: the body is then the plain code) */
    return new Function('__W', '__Date', '__perf', '__console', '__lmPh', '__lmPhWrap', body) as (w: MbWorldWindow, d: { new (...args: (number | string | Date)[]): Date; now(): number }, p: { now(): number }, c: Record<string, () => void>,
        ph: (i: number) => void, phWrap: (f: () => void) => () => void) => LoadedMbApi;
}
const T0 = 1764300000000, HALF = 7071, VIEW_W = 4400, VIEW_H = 2475;
function rng(seed: number): () => number {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 48271) % 2147483647 + 2147483647) % 2147483647; return (s - 1) / 2147483646; };
}
/* --food: the pellets, the eats and the tiles' stall / recover turns (see the header) */
function foodWorld(api: LoadedMbApi, W: MbWorldWindow, LM: MbWorldWindow['legendmod'], views: readonly number[][], clock: { t: number }, units: number) {
    const F = api.food, rnd = rng(777), nConn = views.length, inV = (v: readonly number[], x: number, y: number): boolean => x > v[0]! && x < v[2]! && y > v[1]! && y < v[3]!;
    if (!F) throw new Error('no food list in this source');
    const S = { steady: [] as number[], turn: [] as number[], sweep: [] as number[], stalls: 0, measure: false };
    F.wrapSweep((orig) => function (spects, now) { const a = realPerf.now(); orig(spects, now); if (S.measure) S.sweep.push(realPerf.now() - a); });
    const pel: Pellet[] = [];
    let id = 5e6;
    const copy = (p: Pellet, k: number): void => {
        const c = new W.legendmod1(id++, p.x, p.y, 12, '#5000ff', true, false, false, false, false);
        c.targetX = c.startX = p.x; c.targetY = c.startY = p.y; c.targetSize = c.startSize = c.size = 12; c.updateTime = clock.t;
        c.spectator = k; c._lmRawId = p.i;
        p.copies[k] = c;
        if (k === 0) LM.food.push(c); else F.track(c, k);
        F.add(c);
    };
    const drop = (c: MbCell, k: number, eaten: boolean): void => { F.remove(c, eaten); c.removed = true; if (k === 0) LM.food.splice(LM.food.indexOf(c), 1); else F.untrack(c); };
    const H = 7071;
    for (let i = 0; i < 6000; i++) pel.push({ i, x: Math.round((rnd() - 0.5) * 2 * H), y: Math.round((rnd() - 0.5) * 2 * H), alive: true, copies: new Array<MbCell | null>(nConn).fill(null) });
    for (const p of pel) for (let k = 0; k < nConn; k++) if (inV(views[k]!, p.x, p.y)) copy(p, k);
    const sps = W.spects, tiles = sps.filter((sp) => sp.number > units && sp.player === false).map((sp) => sp.number);
    const stalled = new Set<number>();
    /* which connections are stalled at time t (ms since the start; the tiles only) */
    function want(t: number): Set<number> {
        const out = new Set<number>(), n = tiles.length, cyc = Math.floor(t / 3000), ph = t % 3000;
        if (!n || t < 1000) return out;
        if (ph < 1500) out.add(tiles[cyc % n]!);
        else if (ph < 2700) { if (cyc % 4 === 3) tiles.forEach((k) => out.add(k)); else for (let j = 0; j < 3; j++) out.add(tiles[(cyc * 3 + j) % n]!); }
        return out;
    }
    return {
        S,
        stalled: (k: number): boolean => stalled.has(k),
        /* the stall turns at time t1: a new stall freezes the world stamp; a recovery removes the
         * copies of pellets eaten meanwhile (the connection's own eat records, as its next packet) */
        churn(t1: number): boolean {
            const w = want(t1 - 1764300000000), sp = (k: number): BenchSpect => sps.find((x) => x.number === k)!;
            let turn = false;
            for (const k of w) if (!stalled.has(k)) { stalled.add(k); sp(k)._lmStallAt = clock.t - 8; turn = true; if (S.measure) S.stalls++; }
            for (const k of [...stalled]) if (!w.has(k)) {
                stalled.delete(k); sp(k)._lmStallAt = 0; turn = true;
                for (const p of pel) {
                    const c = p.copies[k];
                    if (c && !p.alive) { drop(c, k, false); p.copies[k] = null; } else if (!c && p.alive && inV(views[k]!, p.x, p.y)) copy(p, k);
                }
            }
            return turn;
        },
        /* a main socket update eats 2 pellets in its view; the copies of the connections not
         * stalled go with their own eat records (stalled ones keep theirs until they recover) */
        packet(k: number): void {
            if (k !== 0) return;
            for (let e = 0; e < 2 && LM.food.length; e++) {
                const c = LM.food[(rnd() * LM.food.length) | 0]!, p = pel[c._lmRawId]!;
                drop(c, 0, true); p.copies[0] = null; p.alive = false;
                for (let j = 1; j < nConn; j++) if (p.copies[j] && !stalled.has(j)) { drop(p.copies[j]!, j, true); p.copies[j] = null; }
            }
            /* and 2 new ones in its view (the density stays), sent to the connections not stalled */
            const v = views[0]!;
            for (let e = 0; e < 2; e++) {
                const p: Pellet = { i: pel.length, x: Math.round(v[0]! + rnd() * (v[2]! - v[0]!)), y: Math.round(v[1]! + rnd() * (v[3]! - v[1]!)), alive: true, copies: new Array<MbCell | null>(nConn).fill(null) };
                pel.push(p);
                for (let j = 0; j < nConn; j++) if (!stalled.has(j) && inV(views[j]!, p.x, p.y)) copy(p, j);
            }
        },
        frame(ms: number, turn: boolean): void { (turn ? S.turn : S.steady).push(ms); },
        /* the end of the warm-up: every pellet read once. The pellets are made before the cell
         * class's fields settle (size, alpha: integers until moveCell interpolates them, then
         * doubles), so V8 moves each to the new shape at its first read after that (~5-10 us each):
         * without this, the first sweep of a tile's pellets (its first stall) paid that once,
         * 10-30 ms for ~1400 pellets, the identical sweep right after it 0.3-1 ms. A live session
         * settles its shapes in its first frames; not the sweep's own cost. */
        settle(): number { S.measure = true; let n = 0; for (const p of pel) for (const c of p.copies) if (c) n += (c._lmFoodX ?? 0) > 0 || c.size > 0 ? 1 : 0; return n; },
        result(q: (a: readonly number[], p: number) => number) {
            const all = S.steady.concat(S.turn);
            return { food: true as const, pellets: F.state ? F.state.list.length : 0, stalls: S.stalls, sweeps: S.sweep.length,
                steady: [q(S.steady, 0.5), q(S.steady, 0.95), q(S.steady, 1)] as [number, number, number],
                turn: (S.turn.length ? [q(S.turn, 0.5), q(S.turn, 0.95), q(S.turn, 1)] : [0, 0, 0]) as [number, number, number],
                sweep: (S.sweep.length ? [q(S.sweep, 0.5), q(S.sweep, 0.95), q(S.sweep, 1)] : [0, 0, 0]) as [number, number, number],
                all: [q(all, 0.5), q(all, 0.99), q(all, 1)] as [number, number, number], turns: S.turn.length };
        }
    };
}
function run(o: ParsedArgs, name: string, gcRec?: { start(): void; stop(): void }): FoodChildResult | BodyChildResult {
    const sc = SCENES[name]!;
    const factory = load(o.src || _lmResolvePath('ogario/ogario.v4.js'), o.spect || _lmResolvePath('ogario/spect.js'), o.phases);
    /* --phases: the running part (i), when it started (last), the grid builds' ms and each part's ms of one frame */
    const ph = { i: 0, last: 0, grid: 0, acc: new Float64Array(HIDE_PHASES.length) };
    const phMark = (i: number): void => { const t = realPerf.now(); ph.acc[ph.i]! += t - ph.last; ph.last = t; ph.i = i; };
    const phWrap = (fn: () => void) => function (): void { const a = realPerf.now(); fn(); const g = realPerf.now() - a; ph.grid += g; ph.acc[ph.i]! -= g; };
    const clock = { t: T0 };
    class SimDate extends Date {
        constructor(...args: (number | string | Date)[]) {
            if (args.length) super(args[0] as number | string | Date);
            else super(clock.t);
        }
        static override now(): number { return clock.t; }
    }
    const quiet = { log() { }, warn() { }, info() { }, debug() { }, error() { } };
    const LM = { cells: [], removedCells: [], food: [], viruses: [], playerCells: [], playerCellsMulti: [], indexedCells: {}, time: 0, gameMode: ':ffa', integrity: true,
        serverType: 'agario', ws: 'wss://bench.invalid', ghostCells: [], leaderboard: [], play: !sc.spectating, _lmLastWorldUpdate: 0, camMinX: NaN, camMinY: NaN, camMaxX: NaN, camMaxY: NaN } as unknown as MbWorldWindow['legendmod'];
    const W = { legendmod: LM, spects: [], profiles: [], multiboxPlayerEnabled: null, LMEvents: { _has: () => false, emit() { } },
        /* #240: a slot and a profile per player (at least the seven of before) */
        application: { mbSlots: Array.from({ length: Math.max(7, sc.units + 1) }, (_, i) => i), teamPlayers: [], customSkinsCache: {} },
        defaultmapsettings: { animation: 120, suckAnimation: true, showGhostCells: true, middleMultiViewWhenClose: true },
        defaultSettings: {} } as unknown as MbWorldWindow;
    W.window = W;
    for (let k = 0; k <= Math.max(6, sc.units); k++) W.profiles.push({ nick: k ? 'Unit' + k : 'Main', color: '#ffffff', skinURL: '' });
    const api = factory(W, SimDate, { now: () => clock.t - T0 }, quiet, phMark, phWrap);
    /* views: main, units round it, Full Map tiles (5 x 3, 10 % overlap) */
    const c0 = { x: 600, y: -400 }, views = [[c0.x - VIEW_W / 2, c0.y - VIEW_H / 2, c0.x + VIEW_W / 2, c0.y + VIEW_H / 2]];
    for (let u = 1; u <= sc.units; u++) {
        const a = 2 * Math.PI * (u - 1) / sc.units, x = c0.x + 900 * Math.cos(a), y = c0.y + 600 * Math.sin(a);
        views.push([x - VIEW_W / 2, y - VIEW_H / 2, x + VIEW_W / 2, y + VIEW_H / 2]);
    }
    /* the in-game spectator (it follows the cursor: overlapping the main view) */
    for (let s = 0; s < (sc.spect || 0); s++) views.push([c0.x + 1500 - VIEW_W / 2, c0.y - VIEW_H / 2, c0.x + 1500 + VIEW_W / 2, c0.y + VIEW_H / 2]);
    const tw = 2 * HALF / 5, th = 2 * HALF / 3;
    for (let t = 0; t < sc.fm; t++) {
        const cx = -HALF + tw * (t % 5 + 0.5), cy = -HALF + th * (Math.floor(t / 5) + 0.5);
        views.push([cx - tw * 0.55, cy - th * 0.55, cx + tw * 0.55, cy + th * 0.55]);
    }
    const nConn = views.length;
    for (let k = 1; k < nConn; k++) {
        const v = views[k]!, player = k <= sc.units;
        W.spects.push({ number: k, player, active: player ? true : undefined, time: clock.t, isSocketOpen: () => true, _lmFeedOk: () => true, _lmCoverageOk: () => true,
            transformReady: () => true, _lmStallAt: 0, connectionGeneration: 1, _lmWorldStamp(this: BenchSpect) { return this._lmStallAt || clock.t - 8; },
            _lmServerViewDisplay(out: number[]) { out[0] = v[0]!; out[1] = v[1]!; out[2] = v[2]!; out[3] = v[3]!; return out; } });
    }
    Object.assign(LM, { srvViewMinX: views[0]![0], srvViewMinY: views[0]![1], srvViewMaxX: views[0]![2], srvViewMaxY: views[0]![3] });
    /* entities: 1500 over the map, 400 round the players; each moves on a circle */
    interface SimEntity { x0: number; y0: number; r: number; virus: boolean; own: number; A: number; w: number; ph: number; copies: MbCell[]; }
    const rnd = rng(4242), ents: SimEntity[] = [];
    const ent = (x: number, y: number, r: number, virus: boolean, own: number): number => ents.push({ x0: x, y0: y, r, virus, own, A: virus ? 0 : 40 + rnd() * 200, w: (0.3 + rnd()) * 2 * Math.PI / 4000, ph: rnd() * 6.3, copies: [] });
    for (let i = 0; i < 1500; i++) ent((rnd() - 0.5) * 2 * (HALF - 400), (rnd() - 0.5) * 2 * (HALF - 400), Math.round(rnd() < 0.8 ? 32 + rnd() * 60 : 92 + rnd() * 300), rnd() < 0.06, -1);
    for (let i = 0; i < 400; i++) ent(c0.x + (rnd() - 0.5) * 5000, c0.y + (rnd() - 0.5) * 3000, Math.round(32 + rnd() * 120), rnd() < 0.05, -1);
    for (let k = sc.spectating ? 1 : 0; k <= sc.units; k++) for (let p = 0; p < 3; p++) ent(views[k]![0]! + VIEW_W / 2 + 150 * p, views[k]![1]! + VIEW_H / 2, 120 - 15 * p, false, k);
    const pos = (e: SimEntity, t: number, out: { x: number; y: number }): { x: number; y: number } => { const a = e.ph + e.w * (t - T0); out.x = e.x0 + e.A * Math.cos(a); out.y = e.y0 + e.A * Math.sin(a); return out; };
    const inV = (v: readonly number[], x: number, y: number): boolean => x > v[0]! && x < v[2]! && y > v[1]! && y < v[3]!;
    let id = 1;
    const P = { x: 0, y: 0 };
    for (const e of ents) {
        pos(e, clock.t, P);
        for (let k = 0; k < nConn; k++) {
            if (!inV(views[k]!, P.x, P.y)) continue;
            const c = new W.legendmod1(id++, P.x, P.y, e.r, '#33aa66', false, !!e.virus, false, false, false);
            c.targetX = c.startX = P.x; c.targetY = c.startY = P.y; c.targetSize = c.startSize = c.size = e.r;
            c.updateTime = clock.t; c.spectator = k; c._lmSrvName = e.virus ? '' : 'E' + (e.own >= 0 ? 'own' + e.own : ents.indexOf(e) % 300);
            c.isPlayerCell = e.own === 0 && k === 0; c.isPlayerCellMulti = e.own > 0 && e.own === k;
            /* its socket's generation, as spect.js stamps it: a Full Map tile's copy without one feeds
             * nothing (#116 A5, _lmMbFeeds), so the tiles' copies were all hidden, never matched */
            if (k) c._lmGen = 1;
            c._cellsIdx = LM.cells.length;
            LM.cells.push(c);
            e.copies.push(c);
        }
    }
    for (let k = 0; k < nConn; k++) api.feed[k] = true;
    const food = o.food ? foodWorld(api, W, LM, views, clock, sc.units) : null;
    /* one world update of connection k: each copy starts where it is drawn, goes to the server place */
    const Q = { x: 0, y: 0 };
    function packet(k: number, t: number): void {
        for (const e of ents) {
            pos(e, t, P); pos(e, t - 40, Q);
            for (const c of e.copies) {
                if (c.spectator !== k) continue;
                c.startX = c.x; c.startY = c.y; c.startSize = c.size;
                c.targetX = P.x; c.targetY = P.y; c.targetSize = e.r + 2 * Math.sin((t - T0) / 900 + e.ph);
                c._lmVX = (P.x - Q.x) / 40; c._lmVY = (P.y - Q.y) / 40; c.updateTime = t;
            }
        }
        if (k === 0) LM._lmLastWorldUpdate = t;
        if (food) food.packet(k);
        api.packet();
    }
    const frameMs = 1000 / 60, total = o.warm + o.frames;
    const tMove: number[] = [], tSort: number[] = [], tHide: number[] = [], tTotal: number[] = [], st = { n: 0, vis: 0, hid: 0, cam: 0, camVis: 0 };
    const tPh: number[][] = HIDE_PHASES.map(() => []), tGrid: number[] = [], verdicts: string[] = [];
    const nextPkt = new Array<number>(nConn).fill(0).map((_, k) => clock.t + (k * 7) % 40);
    for (let f = 0; f < total; f++) {
        const t1 = T0 + Math.round((f + 1) * frameMs);
        if (f === o.warm && gcRec) gcRec.start();
        const turn = food ? food.churn(t1) : false;
        for (let k = 0; k < nConn; k++) while (nextPkt[k]! <= t1) { clock.t = nextPkt[k]!; if (!(food && food.stalled(k))) packet(k, nextPkt[k]!); nextPkt[k]! += 40; }
        clock.t = t1;
        if (food && api.food) { if (f === o.warm) food.settle(); const z = realPerf.now(); api.food.draw(); if (f >= o.warm) { perfBudget.spin(o.injectMs); food.frame(realPerf.now() - z, turn); } }
        const cells = LM.cells;
        const a = realPerf.now();
        LM.time = clock.t;
        for (let i = 0; i < cells.length; i++) { if (!cells[i] || (o.skipHidden && cells[i]!.invisible)) continue; cells[i]!.moveCell(); }
        const b = realPerf.now();
        LM.camMinX = c0.x - 1920; LM.camMaxX = c0.x + 1920; LM.camMinY = c0.y - 1080; LM.camMaxY = c0.y + 1080;
        LM.sortCells();
        const c = realPerf.now();
        if (o.phases) { ph.acc.fill(0); ph.grid = 0; ph.i = 0; ph.last = c; }
        api.hide();
        if (o.phases) {
            const e = realPerf.now();
            ph.acc[ph.i]! += e - ph.last;
            if (f >= o.warm) { for (let k = 0; k < tPh.length; k++) tPh[k]!.push(ph.acc[k]!); tGrid.push(ph.grid); }
        }
        if (f >= o.warm && !food) perfBudget.spin(o.injectMs);
        const d = realPerf.now();
        if (f >= o.warm) {
            tMove.push(b - a); tSort.push(c - b); tHide.push(d - c); tTotal.push(d - a);
            let vis = 0, cam = 0, camVis = 0;
            for (const x of cells) {
                if (!x) continue;
                const inCam = x.x + x.size > LM.camMinX && x.x - x.size < LM.camMaxX && x.y + x.size > LM.camMinY && x.y - x.size < LM.camMaxY;
                if (!x.invisible) { vis++; if (inCam) camVis++; }
                if (inCam) cam++;
            }
            st.n += cells.length; st.vis += vis; st.hid += cells.length - vis; st.cam += cam; st.camVis += camVis;
        }
        if (o.verdicts) verdicts.push(verdictHash(LM));
    }
    if (gcRec) gcRec.stop();
    const q = (a: readonly number[], p: number): number => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]!; };
    const F = o.frames;
    if (food) return Object.assign({ scene: name, conn: nConn }, food.result(q));
    const mean = (a: readonly number[]): number => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
    const res: BodyChildResult = { scene: name, conn: nConn, n: st.n / F, vis: st.vis / F, hid: st.hid / F, cam: st.cam / F, camVis: st.camVis / F,
        move: [q(tMove, 0.5), q(tMove, 0.95)], sort: [q(tSort, 0.5), q(tSort, 0.95)], hide: [q(tHide, 0.5), q(tHide, 0.95)], total: [q(tTotal, 0.5), q(tTotal, 0.95)], hideMean: mean(tHide) };
    if (o.phases) {
        const phases: Record<string, [number, number, number]> = {};
        HIDE_PHASES.forEach((p, k) => { phases[p] = [q(tPh[k]!, 0.5), q(tPh[k]!, 0.95), mean(tPh[k]!)]; });
        phases['grid'] = [q(tGrid, 0.5), q(tGrid, 0.95), mean(tGrid)];
        res.phases = phases;
    }
    if (o.verdicts) res.verdicts = verdicts.join('');
    return res;
}
/* --phases: one row per part of lmMbFrameHide (the medians over the timed runs of p50 / p95 / mean) and
 * the sum of the part means against the plain runs' hide mean (by construction the parts add up to the
 * timed run's hide; the ratio shows the markers neither inflate it nor miss a part) */
function phaseSummary(prs: BodyChildResult[], rs: BodyChildResult[], plainHideMean: number, median: (a: number[]) => number) {
    const names = HIDE_PHASES.concat('grid'), phases: Record<string, [number, number, number]> = {};
    for (const p of names) { const m = (i: number): number => median(prs.map((r) => r.phases ? r.phases[p]![i]! : 0)); phases[p] = [m(0), m(1), m(2)]; }
    const sums = prs.map((r) => names.reduce((s, p) => s + (r.phases ? r.phases[p]![2] : 0), 0)), phaseSumMean = median(sums.slice());
    /* the ratio: the median of each timed run against the plain run next to it (the machine's load drifts less within a pair) */
    const meanSum = names.reduce((s, p) => s + phases[p]![2], 0), phaseRatio = median(sums.map((v, k) => v / rs[k]!.hideMean)), f = (v: number): string => v.toFixed(3);
    const lines = names.map((p) => '  ' + p.padEnd(6) + ' ms p50/p95/mean  ' + f(phases[p]![0]) + '/' + f(phases[p]![1]) + '/' + f(phases[p]![2]) +
        '  (' + (100 * phases[p]![2] / Math.max(1e-9, meanSum)).toFixed(1) + '% of the sum)');
    if (prs.length && prs[0]!.conn === 1) lines.push('  (no other connection: lmMbFrameHide returns early, all its time is in feed)');
    lines.push('  sum of phase means ' + f(phaseSumMean) + ' ms; hide mean, plain runs ' + f(plainHideMean) + ' ms; ratio X/Y (median of the run pairs) = ' + phaseRatio.toFixed(3) +
        ' (within 10%: ' + (Math.abs(phaseRatio - 1) <= 0.1 ? 'yes' : 'no') + ')');
    return { json: { phases, phaseSumMean, plainHideMean, phaseRatio }, lines };
}
/* --verdicts [--against]: every scene's per-frame hashes, the runs compared with each other, then with
 * the earlier file (the first frame that differs) */
function verdictsMain(o: ParsedArgs, names: string[]): void {
    const scenes: Record<string, string[]> = {}, fails: string[] = [];
    for (const name of names) {
        const args = [__filename, '--child', name, '--frames', String(o.frames), '--warm', String(o.warm), '--verdicts', o.verdicts];
        if (o.src) args.push('--src', o.src);
        if (o.spect) args.push('--spect', o.spect);
        const runs: string[] = [];
        for (let r = 0; r < o.runs; r++) runs.push((JSON.parse(cp.execFileSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 24 })) as BodyChildResult).verdicts || '');
        const hashes = runs[0]!.match(/.{8}/g) || [];
        if (hashes.length !== o.warm + o.frames) fails.push(name + ': ' + hashes.length + ' hashes, want ' + (o.warm + o.frames));
        runs.forEach((v, r) => { if (v !== runs[0]) fails.push(name + ': run ' + (r + 1) + ' differs from run 1 (not deterministic)'); });
        scenes[name] = hashes;
        console.log(name.padEnd(10) + ' ' + hashes.length + ' frames x ' + o.runs + ' runs, last ' + hashes[hashes.length - 1]);
    }
    if (o.against) {
        const base = JSON.parse(fs.readFileSync(o.against, 'utf8')) as { frames: number; warm: number; scenes: Record<string, string[]> };
        if (base.frames !== o.frames || base.warm !== o.warm) fails.push('--against: ' + base.warm + '+' + base.frames + ' frames there, ' + o.warm + '+' + o.frames + ' here');
        for (const name of names) {
            const a = base.scenes[name], b = scenes[name]!;
            if (!a) { fails.push(name + ': not in ' + o.against); continue; }
            let f = 0;
            while (f < a.length && f < b.length && a[f] === b[f]) f++;
            console.log(name.padEnd(10) + ' against: ' + (f === a.length && f === b.length ? 'identical' : 'DIFFERS from frame ' + f));
            if (f !== a.length || f !== b.length) fails.push(name + ': verdicts differ from frame ' + f + ' (warm-up ' + o.warm + ')');
        }
    }
    fs.writeFileSync(o.verdicts, JSON.stringify({ bench: 'mbframe --verdicts', node: process.version, frames: o.frames, warm: o.warm, runs: o.runs, src: o.src, spect: o.spect, scenes }));
    for (const e of fails) console.log('FAIL verdicts: ' + e);
    console.log('mbframe --verdicts: ' + names.length + ' scenes' + (o.against ? ' against ' + o.against : '') + ': ' + (fails.length ? 'FAIL' : 'ok'));
    if (fails.length) process.exitCode = 1;
}
/* --scale (#225 3D): interleaved rounds over the scenes, each round in another order; per scene the median frame p50 / p95
 * of the runs, the spread of the runs' p50, the hidden copies, frame ms per connection and per added unit */
function scaleMain(o: ParsedArgs, names: readonly string[]): void {
    const calibrationMs = perfBudget.calibrate();
    console.log('mbframe --scale: ' + o.runs + ' interleaved rounds x ' + names.length + ' scenes x ' + o.frames + ' frames, calibrationMs ' + calibrationMs);
    const by: Record<string, BodyChildResult[]> = {};
    const args = (name: string): string[] => {
        const a = [__filename, '--child', name, '--frames', String(o.frames), '--warm', String(o.warm)];
        if (o.src) a.push('--src', o.src);
        if (o.spect) a.push('--spect', o.spect);
        if (o.skipHidden) a.push('--skip-hidden');
        return a;
    };
    for (let r = 0; r < o.runs; r++) {
        /* round r: the list turned by r */
        for (let k = 0; k < names.length; k++) {
            const name = names[(k + r) % names.length]!;
            (by[name] || (by[name] = [])).push(JSON.parse(cp.execFileSync(process.execPath, args(name), { encoding: 'utf8', maxBuffer: 1 << 24 })) as BodyChildResult);
        }
    }
    const med = (a: number[]): number => { const x = a.slice().sort((p, q) => p - q); return x.length ? x[x.length >> 1]! : NaN; };
    const f = (v: number): string => (v === v ? v.toFixed(3) : 'n/a');
    const rows: Record<string, unknown>[] = [], p50: Record<string, number> = {};
    for (const name of names) {
        const rs = by[name] || [], sc = SCENES[name]!, a = rs.map((x) => x.total[0]), b = rs.map((x) => x.total[1]);
        const row = { scene: name, units: sc.units + 1, tiles: sc.fm, runs: rs.length, conn: rs.length ? rs[0]!.conn : 0, n: med(rs.map((x) => x.n)), vis: med(rs.map((x) => x.vis)), hid: med(rs.map((x) => x.hid)),
            frameP50: med(a), frameP95: med(b), spreadP50: [Math.min(...a), Math.max(...a)], hideP50: med(rs.map((x) => x.hide[0])), perConnP50: 0, perAddedUnitP50: null as number | null };
        row.perConnP50 = row.conn ? row.frameP50 / row.conn : NaN;
        p50[name] = row.frameP50;
        /* the scene with one unit less (2P: single; nP: (n-1)P), with the same tiles */
        const less = sc.units > 0 ? (sc.units === 1 ? 'single' : sc.units + 'P') + (sc.fm ? '+FM' : '') : '';
        if (less && p50[less] !== undefined) row.perAddedUnitP50 = row.frameP50 - p50[less]!;
        rows.push(row);
        console.log(name.padEnd(7) + ' units ' + row.units + ' tiles ' + String(row.tiles).padStart(2) + ' conn ' + String(row.conn).padStart(2) + '  n ' + String(Math.round(row.n)).padStart(5) + '  hid ' + String(Math.round(row.hid)).padStart(5) +
            '  | frame ms p50 ' + f(row.frameP50) + ' (runs ' + f(row.spreadP50[0]!) + '..' + f(row.spreadP50[1]!) + ') p95 ' + f(row.frameP95) + '  hide p50 ' + f(row.hideP50) + '  per conn ' + f(row.perConnP50) +
            (row.perAddedUnitP50 === null ? '' : '  +unit ' + f(row.perAddedUnitP50)));
    }
    console.log('frame = moveCell + sortCells + lmMbFrameHide of one frame (the frame start the units and tiles add); hid: copies the hide step hid (duplicates of a cell another connection also sees); +unit: p50 minus the scene with one unit less');
    if (o.json) fs.writeFileSync(o.json, JSON.stringify({ bench: 'mbframe --scale', node: process.version, calibrationMs, runs: o.runs, frames: o.frames, interleaved: true, rows }, null, 1));
}
function main(): void {
    const o = parseArgs(process.argv.slice(2));
    if (o.child) {
        const rec = perfBudget.gcRecorder(), res = run(o, o.child, rec);
        void rec.collect().then((gc) => { process.stdout.write(JSON.stringify(Object.assign(res, { gc }))); });
        return;
    }
    const names = o.scenes.split(',').filter(Boolean), results: unknown[] = [], budgetRows: perfBudget.BudgetRow[] = [], gcAll = perfBudget.emptyGc();
    for (const name of names) if (!SCENES[name]) throw new Error('unknown scene ' + name);
    if (o.verdicts) { verdictsMain(o, names); return; }
    if (o.scale) { scaleMain(o, names); return; }
    /* the machine's speed, before the scenes (each runs in its own process) */
    const calibrationMs = perfBudget.calibrate();
    console.log('mbframe' + (o.food ? ' --food' : '') + ': ' + o.runs + ' runs x ' + o.frames + ' frames, median of per-run p50/p95, calibrationMs ' + calibrationMs + (o.injectMs ? ', inject ' + o.injectMs + ' ms a frame' : '') +
        (o.strictBudget ? ', strict' : ''));
    /* --strict-budget: every run's evidence (a missing GC record is no evidence of none) */
    const evidence: string[] = [];
    const runEvidence = (name: string, rs: readonly { gc?: perfBudget.GcStats }[], quantiles: (i: number) => number[]): void => {
        if (rs.length !== o.runs) evidence.push(name + ': ' + rs.length + ' runs, want ' + o.runs);
        rs.forEach((r, i) => {
            if (!perfBudget.gcComplete(r.gc)) evidence.push(name + ' run ' + (i + 1) + ': no complete GC record');
            if (!quantiles(i).every(Number.isFinite)) evidence.push(name + ' run ' + (i + 1) + ': a quantile is not finite');
        });
    };
    const childArgs = (name: string, phases?: boolean): string[] => {
        const args = [__filename, '--child', name, '--frames', String(o.frames), '--warm', String(o.warm)];
        if (phases) args.push('--phases');
        if (o.food) args.push('--food');
        if (o.src) args.push('--src', o.src);
        if (o.spect) args.push('--spect', o.spect);
        if (o.skipHidden) args.push('--skip-hidden');
        if (o.injectMs) args.push('--inject-ms', String(o.injectMs));
        return args;
    };
    const gcText = (g: perfBudget.GcStats): string => '  | gc/run ' + g.minor + ' minor ' + g.major + ' major ' + g.ms.toFixed(1) + ' ms';
    for (const name of names) {
        if (o.food) {
            const rs: FoodChildResult[] = [];
            for (let r = 0; r < o.runs; r++) rs.push(JSON.parse(cp.execFileSync(process.execPath, childArgs(name), { encoding: 'utf8', maxBuffer: 1 << 24 })) as FoodChildResult);
            const med = (get: (x: FoodChildResult) => number[]): number[] => [0, 1, 2].map((i) => rs.map((x) => get(x)[i]!).sort((x, y) => x - y)[rs.length >> 1]!);
            const x = rs[0]!, gc = perfBudget.meanGc(rs.map((r) => r.gc));
            rs.forEach((r) => { if (r.gc) perfBudget.addGc(gcAll, r.gc); });
            runEvidence('food ' + name, rs, (i) => rs[i]!.steady.concat(rs[i]!.turn, rs[i]!.sweep, rs[i]!.all));
            const row = { scene: name, conn: x.conn, pellets: x.pellets, stalls: x.stalls, turns: x.turns, sweeps: x.sweeps,
                steady: med((r) => r.steady), turn: med((r) => r.turn), sweep: med((r) => r.sweep), all: med((r) => r.all), gc };
            results.push(row);
            budgetRows.push({ name: 'food ' + name, metrics: { steadyP50: row.steady[0]!, steadyP95: row.steady[1]!, allP99: row.all[1]!, gcMsPerFrame: gc.ms / o.frames } });
            const g = (a: readonly number[]): string => a.map((v) => v.toFixed(3)).join('/');
            console.log(name.padEnd(10) + ' conn ' + String(row.conn).padStart(2) + '  drawn pellets ' + String(row.pellets).padStart(5) + '  stalls ' + row.stalls + '  | lmFoodDrawList ms p50/p95/max: steady ' + g(row.steady) +
                '  transition (' + row.turns + ' frames) ' + g(row.turn) + '  all p50/p99/max ' + g(row.all) + '  | _lmFoodStaleSweep ' + row.sweeps + ' calls, ms ' + g(row.sweep) + gcText(gc));
            continue;
        }
        /* --phases: the plain children (rs: the summary row) and the timed ones (prs) by turns */
        const rs: BodyChildResult[] = [], prs: BodyChildResult[] = [];
        const child = (phases: boolean): BodyChildResult => JSON.parse(cp.execFileSync(process.execPath, childArgs(name, phases), { encoding: 'utf8', maxBuffer: 1 << 24 })) as BodyChildResult;
        for (let r = 0; r < o.runs; r++) { rs.push(child(false)); if (o.phases) prs.push(child(true)); }
        const median = (a: number[]): number => a.sort((x, y) => x - y)[a.length >> 1]!;
        const med = (get: (x: BodyChildResult) => [number, number], i: number): number => median(rs.map((x) => get(x)[i]!));
        const x = rs[0]!, gc = perfBudget.meanGc(rs.map((r) => r.gc));
        rs.forEach((r) => { if (r.gc) perfBudget.addGc(gcAll, r.gc); });
        runEvidence(name, rs, (i) => rs[i]!.move.concat(rs[i]!.sort, rs[i]!.hide, rs[i]!.total, [rs[i]!.hideMean]));
        const row = { scene: name, conn: x.conn, n: Math.round(x.n), vis: Math.round(x.vis), hid: Math.round(x.hid), cam: Math.round(x.cam), camVis: Math.round(x.camVis),
            move: [med((r) => r.move, 0), med((r) => r.move, 1)], sort: [med((r) => r.sort, 0), med((r) => r.sort, 1)], hide: [med((r) => r.hide, 0), med((r) => r.hide, 1)],
            total: [med((r) => r.total, 0), med((r) => r.total, 1)], hideMean: median(rs.map((r) => r.hideMean)), gc };
        const ps = o.phases ? phaseSummary(prs, rs, row.hideMean, median) : null;
        results.push(ps ? Object.assign(row, ps.json) : row);
        budgetRows.push({ name, metrics: { frameP50: row.total[0]!, frameP95: row.total[1]!, hideP50: row.hide[0]!, hideP95: row.hide[1]!, gcMsPerFrame: gc.ms / o.frames } });
        const f = (v: number): string => v.toFixed(3);
        console.log(name.padEnd(10) + ' conn ' + String(row.conn).padStart(2) + '  n ' + String(row.n).padStart(5) + '  vis ' + String(row.vis).padStart(5) +
            '  hid ' + String(row.hid).padStart(5) + '  cam ' + String(row.cam).padStart(4) + ' (vis ' + row.camVis + ')  n/vis ' + (row.n / Math.max(1, row.vis)).toFixed(2) +
            '  | ms p50/p95  move ' + f(row.move[0]!) + '/' + f(row.move[1]!) + '  sort ' + f(row.sort[0]!) + '/' + f(row.sort[1]!) + '  hide ' + f(row.hide[0]!) + '/' + f(row.hide[1]!) +
            '  frame ' + f(row.total[0]!) + '/' + f(row.total[1]!) + gcText(gc));
        if (ps) for (const line of ps.lines) console.log(line);
    }
    gcAll.ms = Math.round(gcAll.ms * 1000) / 1000;
    if (o.strictBudget) evidence.push(...perfBudget.rowSetFailures(budgetRows, names.map((n) => o.food ? 'food ' + n : n)));
    for (const e of evidence) console.log((o.strictBudget ? 'FAIL evidence: ' : 'note evidence: ') + e);
    const check = o.check ? perfBudget.checkBudgets('mbframe', budgetRows, calibrationMs, o.budgetFile || undefined, undefined, o.strictBudget) : null;
    if (o.json) fs.writeFileSync(o.json, JSON.stringify({ bench: 'mbframe', node: process.version, stat: 'median of per-run p50/p95', strict: o.strictBudget, calibrationMs, gc: gcAll, injectMs: o.injectMs, runs: o.runs, frames: o.frames, rows: results, evidence, check }, null, 1));
    if ((check && !check.ok) || (o.strictBudget && evidence.length)) process.exitCode = 1;
}
main();
