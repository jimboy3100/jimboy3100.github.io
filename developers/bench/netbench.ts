/* Connection-role baseline (handoff 2026-11-30 GP-04/05): the main-thread cost of the world
 * updates of single, 2P, 6P, single + Full Map, 2P + Full Map and 6P + Full Map, on matched
 * synthetic workloads, with the real code (plain Node, no browser, no server).
 *
 * Loads the multibox block and the cell class of ogario/ogario.v4.js, the whole of
 * ogario/spect.js and core/world/profiler.js (clientProfiler.net, the role timing) into one
 * function scope (vm contexts time 10-15x high) with a simulated clock for
 * Date (throttles behave as live) and the real performance.now() for every duration. Each
 * connection is a real Spect fed through its real socket path, onmessage: protocol shift,
 * opcode 255 (LZ4 block, JS decoder), updateCells (check + apply), own-cell handling and the
 * player's beforecalculation. updateCells walks each packet whole first with the production world
 * reader (lmWalkWorldLayout and LM._lmWuLegacy / _lmWuLay / _lmWorldWalk, taken from the core and
 * checked once per process: the empty update reads whole, one cut short does not); a --root older than
 * that reader runs unchecked, as its core did, and is labelled so. Every connection gets the same seeded workload profile, 25 updates
 * a second: a snapshot of 250 pellets, 60 player cells and 10 viruses, then per update every
 * player cell moved, 3 pellets eaten, 3 new, 2 players leaving and 2 coming (with names); a
 * player connection also 6 own cells.
 *
 * Connections per scenario (the main socket's handler lives in ws-client.js, outside this
 * harness: its stand-in is a playing Spect on the same workload, number 1, the player in control):
 *   single 1   2p 2   6p 6   single-fm 16   2p-fm 17   6p-fm 21 (Full Map: 15 tiles)
 *   single-sp 2 (P1 + the in-game spectator)   spect 2 (the main connection spectating: no own
 *   cell, its stand-in a Spect with player false; + the in-game spectator)   fm-spect 16 (spectating
 *   + the 15 tiles). clientProfiler.net counts a spectating stand-in as role spect.
 * Reported per scenario, from the rounds with the role timing off: per role (main stand-in,
 * unit, tile) the message callback ms (mean, p50 / p95 / p99 / max, exact from the harness), the
 * round (all connections' callbacks of one 40 ms update round: what a cursor timer or input event
 * queued behind them waits, worst case), main-thread ms per simulated second; then the role
 * timing's own overhead (clientProfiler.net on every other round) and its report (it must count
 * what the harness fed). Not covered: the main socket's own decoder, the input path (the cursor
 * timers: measured live, clientProfiler.net cursorLate / inputToSend), rendering and the
 * per-frame multibox hide step (GQ-D), the render frame's list compaction (removed cells stay
 * listed; no packet path scans them: the cost per round shows no trend over 1200 rounds), Full
 * Map calibration (no anchors: _lmCalibrate is skipped), the WASM LZ4 decoder, real network
 * arrival (every round arrives at once: the rounds are the worst case).
 *
 *   node developers/bench/netbench.js [--runs N (3)] [--warm N (150)] [--ticks N (500)]
 *        [--scenarios a,b] [--root DIR] [--json FILE]
 *   node developers/bench/netbench.js --check [--strict-budget] [--runs N] [--budget-file FILE (perf-budgets.json)] [--inject-ms N]
 *     every scenario plain and --loop, a few rounds (seconds): each runs without an error and reports
 *     its roles; then the plain rounds' message ms per role (p50, p95) and of the round (p95), the ms per
 *     simulated second (msPerSec) and the Full Map tiles' apply step (tileApplyMean: clientProfiler.net
 *     apply mean of the role tile, PERF-06b), divided by calibrationMs, against
 *     developers/bench/perf-budgets.json (perf-budget.ts): exit 1 over a limit
 *     --inject-ms N  N ms of busy work in every measured message callback (plain rounds): the
 *                    self-test of the budgets, which must then fail
 *     --strict-budget  the release admission (parent only, never passed to a child; not with --model):
 *                    the raw ratio against the limit, every requested row once with all its limited
 *                    metrics, and every run's evidence, not run 1's: its scenario, connections and
 *                    rounds, each role's message count (connections x the rounds with the role timing
 *                    off), finite quantiles, a GC record, no error, the tiles' apply count and mean, the
 *                    production world validation; --loop runs: every message's lag, no tile renewed
 *                    (a renewal is overload-only and fails its run). Without it the same evidence is
 *                    printed as notes and the verdict is the permissive one.
 *     The numbers are medians over the runs of each run's own quantiles (not pooled percentiles).
 *     --check also runs, per scenario, the acceptance children (--child S --acceptance, 10 + 25 rounds:
 *     one plain, two --loop at budgets 0 and 2, --model 0, no injection; their loop numbers are
 *     probe-only): a ledger around every source's onmessage and updateCells proves each planned packet
 *     offered, handled and committed exactly once (no refusal, fault, loss or duplicate; no late commit
 *     in the measured rounds; the production walker called once per verdict), no bad update, decode
 *     error, generation change or console error, and no tile queue renewal, shed or drop (a renewal is
 *     overload-only: a FAIL, never retried). A negative control in a fresh environment commits the
 *     9-byte empty update (the short-literal wire) and refuses it cut to 8 bytes (one bad update, no
 *     decode error). The timed plain runs prove the profiler's even-round counts per native role
 *     (clientProfiler.net cb and apply n, no error, main 0), not that off-round packets committed.
 *     --acceptance  a child option only (not with --inject-ms, --model or --profile)
 *   node developers/bench/netbench.js --profiler
 *     only the profiler's in-memory checks of --check (seconds): clientProfiler.net and clientProfiler.gpu on
 *     a fake clock and the #225 regression checks (PROF-01..12 and the capture contract; the GPU scopes of
 *     render-pixi-gl.js on a mocked WebGL2 context); exit 1 on a failure
 *     --json FILE (plain and --check): { calibrationMs, gc: { minor, major, incremental, weak, count,
 *     ms } (the plain runs' measured rounds), rows (each with its gc per run), check }
 *     --root DIR   another checkout (e.g. a worktree of the revision before) for BEFORE numbers;
 *                  without clientProfiler.net every round runs off
 *     --profile    after the plain table, one extra child per scenario under node:inspector's CPU
 *                  profiler (100 µs samples, role timing off): the top 20 functions by self time per
 *                  role (main, unit, spect, tile; other = GC/program); not with --check, --loop, --inject-ms
 *   node developers/bench/netbench.js --loop [--budgets 0,2 (0,2,3,4)] [--cpu K (1)] [--render MS (4)] [--model MS]
 *     the simulated event loop around the real handlers (runLoop below): input delay, cursor
 *     lateness, frame delay and apply lag with the Full Map tile queue off (0) and per slice time
 * One child process per scenario and run, interleaved; medians over the runs. Every --json and the
 * first line carry the harness revision (HARNESS): never compare results across harness revisions
 * (a --root runs the other checkout's code in this harness, which is the point of it).
 * Live capture (the browser console of the game): clientProfiler.net.start(), play the case
 * 30-60 s, clientProfiler.net.report() (printClientProfile() shows it too), clientProfiler.net.stop(). */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import cp = require('child_process');
import perfHooks = require('perf_hooks');
import inspector = require('inspector');
import perfBudget = require('./perf-budget');
const { performance: realPerf } = perfHooks;

interface SourcePathsMod {
    readSource(target: string, root?: string): string;
    ROOT: string;
    stateTableOf(text: string): string;
}
type RoleName = 'main' | 'unit' | 'spect' | 'tile';
interface PlannedConn {
    player: boolean;
    tile: number | null;
    role: RoleName;
    cx: number;
    cy: number;
    own: number;
}
interface NetBenchOptions {
    runs: number;
    /* --profiler: only the profiler's in-memory checks */
    profiler: boolean;
    warm: number;
    ticks: number;
    scenarios: string;
    json: string;
    child: string;
    root: string;
    loop: boolean;
    check: boolean;
    budget: number;
    budgets: string;
    render: number;
    cpu: number;
    model: number;
    budgetFile: string;
    injectMs: number;
    profile: boolean;
    /* --strict-budget (parent only) */
    strictBudget: boolean;
    /* --acceptance (a child option; --check runs the acceptance children) */
    acceptance: boolean;
}
interface QuantileStats {
    n: number;
    mean: number;
    p50: number;
    p95: number;
    p99: number;
    max: number;
    sum: number;
}
interface SpectProto {
    resetConnectionState(): void;
    connect(): void;
    onmessage(this: SpectInstance, m: { data: ArrayBuffer; at?: number }): unknown;
}
interface SpectInstance {
    number: number;
    player: boolean;
    tile: number | null;
    slotId: number;
    integrity: boolean;
    connectionGeneration: number;
    active: boolean | null;
    nick: string;
    socket: { readyState: number; send(): void; close?: () => void };
    connectionOpened: boolean;
    clientKey: number;
    protocolKey: number;
    clientVersion: number;
    mapOffsetFixed: boolean;
    _lmOri: string;
    foodCalibrated: boolean;
    _lmOwn: unknown[];
    _lmLife: number;
    closedByUser: boolean;
    ws: string;
    playerCellIDs: number[];
    _lmDecodeErrors?: number;
    _lmBadUpdates?: number;
    connect(): void;
    onmessage(this: SpectInstance, m: { data: ArrayBuffer; at: number }): unknown;
    updateCells(this: SpectInstance, view: Buffer, offset: number): boolean;
    _lmTileQuarantined?(): boolean;
}
/* clientProfiler.net.report() rows (profiler.ts: a row is null without samples) */
interface NetProfilerRole {
    cb?: { n: number; p95: number } | null;
    apply?: { n: number; mean: number } | null;
    shift?: { mean: number } | null;
    lz4?: { mean: number } | null;
    check?: { mean: number } | null;
    errors?: number;
}
/* the acceptance ledger (--acceptance): one event as delivered, and what the ledger wraps (a Spect, or
 * a stub in the self-test) */
interface AcceptEvent { data: ArrayBuffer; at: number }
interface AcceptTarget {
    onmessage(m: AcceptEvent): unknown;
    updateCells(view: Buffer, offset: number): boolean;
    _lmTileQuarantined?(): boolean;
}
interface AcceptCounts { planned: number; offered: number; handled: number; committed: number; refused: number; faults: number; late: number; missing: number; invalid: number }
/* walks: updateCells calls that ran the production walker (null: no walker to count); quarantined:
 * refusals of a quarantined tile (#116: refused before the walk) */
interface AcceptReport { warm: AcceptCounts; measured: AcceptCounts; unexpected: number; walks: number | null; quarantined: number }
interface SourceAcceptance { number: number; role: RoleName; badUpdates: number; decodeErrors: number; generationChanged: boolean; evidence: AcceptReport }
interface WalkProbe { depth: number; calls: number }
interface AcceptChildRes { scenario: string; conns: number; consoleErrors: string[]; worldChecked: boolean; acceptance: SourceAcceptance[] }
interface NetEnvWindow {
    legendmod: Record<string, unknown> & { ws: string; cells: unknown[]; foodMulti: unknown[]; decompressMessage?: unknown };
    spects: SpectInstance[];
    profiles: { nick: string; color: string; skinURL: string }[];
    multiboxPlayerEnabled: number;
    _lz4wasmLoading: boolean;
    LMEvents: { _has: () => boolean; emit(): void };
    addEventListener(): void;
    buffer: { Buffer: (ab: ArrayBuffer, o?: number, l?: number) => Buffer };
    LmByteReader: (ab: ArrayBuffer, o?: number, l?: number) => Buffer;
    decodeURIComponent: typeof decodeURIComponent;
    master: { clientVersion: number; protocolVersion: number };
    application: Record<string, unknown>;
    defaultmapsettings: Record<string, unknown>;
    defaultSettings: Record<string, unknown>;
    window?: NetEnvWindow;
    clientProfiler?: {
        net?: { start(): void; report(): { roles?: Record<string, NetProfilerRole> } };
        netOn?: boolean;
    };
    MessageChannel?: unknown;
    createLegendWebSocket?: () => { readyState: number; send(): void; close(): void; onmessage?: (m: { data: ArrayBuffer; at: number }) => void };
}
/* the production world reader (ogario agar-world-updates: LM._lmWuLay, _lmWorldWalk) */
interface NetWorldLayout { head: number; fl: number; z: number; leg: number; pre: number; sec: number; eat0: number; rem0: number }
interface NetWorldApi {
    _lmWuLegacy(): boolean;
    _lmWuLay: Record<'agar' | 'legacy' | 'garix' | 'sigmally', NetWorldLayout>;
    _lmWorldWalk(view: Uint8Array, offset: number, onRec: null, lay?: NetWorldLayout): number;
}
interface NetApi {
    Spect: {
        prototype: SpectProto;
        LM_TILE_Q_MS?: number;
        _lmTQ?: { n: number; slices: number; late: number; dropped: number; renewed?: number; shed?: number; lagMax: number; q: unknown[]; head: number; bytes?: number; peakBytes?: number };
    };
    unitId: ((id: number, slot: number) => number) | null;
    decompress: unknown;
    /* null: a --root from before the world reader (its updateCells reads unchecked) */
    world: NetWorldApi | null;
}
interface ChildRes {
    scenario: string;
    conns: number;
    ticks: number;
    errors: number;
    consoleErrors: string[];
    roles: Partial<Record<RoleName, QuantileStats>>;
    burst: QuantileStats;
    burstOn: QuantileStats;
    hasNet: boolean;
    cells: number;
    foodMulti: number;
    msPerSimSecond: number;
    overheadPct: number | null;
    net?: { roles?: Record<string, NetProfilerRole> };
    gc?: perfBudget.GcStats;
    /* the production world validation was installed (makeEnv) */
    worldChecked: boolean;
    /* the connections' _lmBadUpdates added in the run (refused world updates; apart from errors) */
    badUpdates: number;
}
interface LoopRes {
    scenario: string;
    budget: number | null;
    conns: number;
    errors: number;
    consoleErrors: string[];
    dropped: number;
    busyMsPerSec: number;
    /* simulated ms past the measured window's end until the last task ended (not in busyMsPerSec) */
    drainMs: number;
    /* at the first task boundary at or after the window's end: ready tasks + tile queue messages */
    queueDebt: number;
    m: Record<'inputDelay' | 'cursorLate' | 'frameDelay' | 'loopLag', QuantileStats>;
    lag: Partial<Record<RoleName, QuantileStats>>;
    q: { n: number; slices: number; late: number; dropped: number; renewed: number; shed: number; lagMax: number; sliceMax: number; sliceP99: number; peakBytes?: number } | null;
    cells: number;
    worldChecked: boolean;
    badUpdates: number;
    /* --acceptance: the ledger of every source */
    acceptance?: SourceAcceptance[];
}
interface LoopRow {
    scenario: string;
    budget: number;
    errors: number;
    badUpdates: number;
    consoleErrors: string[];
    q: LoopRes['q'];
    inputDelay: { p95: number; p99: number; max: number };
    cursorLate: { p95: number; p99: number; max: number };
    frameDelay: { p95: number; p99: number; max: number };
    loopLag: { p95: number; p99: number; max: number };
    main: { p50: number; p95: number; p99: number; max: number };
    unit: { p50: number; p95: number; p99: number; max: number };
    spect: { p50: number; p95: number; p99: number; max: number };
    tile: { p50: number; p95: number; p99: number; max: number };
    dropped: number;
    busy: number;
    drainMs: number;
    queueDebt: number;
    /* every run had the production world validation */
    worldChecked: boolean;
    runEvidence: LoopRunEvidence[];
}
/* one run's evidence of a row (--check: validated before the medians; --strict-budget: a failure fails) */
interface PlainRunEvidence {
    run: number;
    errors: number;
    badUpdates: number;
    roles: Partial<Record<RoleName, number>>;
    gcPresent: boolean;
    worldChecked: boolean;
    tileApply: { n: number; mean: number } | null;
}
interface LoopRunEvidence {
    run: number;
    errors: number;
    badUpdates: number;
    q: LoopRes['q'];
    lag: Partial<Record<RoleName, number>>;
}
interface PlainRow {
    scenario: string;
    conns: number;
    roles: Partial<Record<RoleName, Record<'n' | 'mean' | 'p50' | 'p95' | 'p99' | 'max', number>>>;
    burst: Record<'p50' | 'p95' | 'p99' | 'max', number>;
    msPerSimSecond: number;
    overheadPct: number | null;
    errors: number;
    badUpdates: number;
    consoleErrors: string[];
    net: { roles?: Record<string, NetProfilerRole> } | null;
    gc: perfBudget.GcStats;
    /* the Full Map tiles' apply step (updateCells: clientProfiler.net apply mean of the role tile,
     * on rounds), the median of the runs; null: no tile or no role timing (PERF-06b) */
    tileApplyMean: number | null;
    /* every run had the production world validation */
    worldChecked: boolean;
    runEvidence: PlainRunEvidence[];
}

const { readSource, ROOT, stateTableOf } = require('../tests/lib/source-paths') as SourcePathsMod;
/* the harness revision: results of different revisions are never compared (h2: the production world
 * validation, all-run evidence, --loop busy time clipped to the measured window) */
const HARNESS = 'netbench-h2';
/* window.multiboxPlayerEnabled: connection 1 (the main stand-in) is the player in control */
const MB_PLAYER = 1;

/* [units, Full Map tiles, in-game spectators, main plays (default true)]. The spectate cases of the
 * handoff's matrix (section 15): B single-sp (P1 playing + the in-game spectator), H spect (the main
 * connection spectating, no own cell, + the in-game spectator), I fm-spect (the main connection
 * spectating + the 15 tiles, no playing unit). */
const SCENARIOS: Record<string, [number, number, number?, boolean?]> = {
    single: [0, 0], '2p': [1, 0], '6p': [5, 0], 'single-fm': [0, 15], '2p-fm': [1, 15], '6p-fm': [5, 15],
    'single-sp': [0, 0, 1], spect: [0, 0, 1, false], 'fm-spect': [0, 15, 0, false]
};
/* #240 (as many players as profiles): 10 and 15 players, alone and with the Full Map; only by name
 * (--scenarios), not in the default list or --check */
const SCENARIOS_240: Record<string, [number, number, number?, boolean?]> = { '10p': [9, 0], '15p': [14, 0], '10p-fm': [9, 15], '15p-fm': [14, 15] };
/* the connections of a scenario in socket order: main, units, in-game spectators, tiles (the
 * scenarios without spectators get the centres and seeds they always had) */
function plan(name: string): PlannedConn[] {
    const [units, tiles, specs = 0, mainPlays = true] = SCENARIOS[name] || SCENARIOS_240[name]!, out: PlannedConn[] = [];
    for (let k = 0; k < 1 + units + specs + tiles; k++) {
        const player = k === 0 ? mainPlays : k <= units, spec = k > units && k <= units + specs, tile = k > units + specs ? k - 1 - units - specs : null;
        /* the in-game spectator follows the cursor: its view overlaps the main one */
        const cx = tile === null ? 600 + 900 * (spec ? 0.5 : k) : -5656 + 2828 * (tile % 5), cy = tile === null ? -400 : -4714 + 4714 * ((tile / 5) | 0);
        out.push({ player, tile, role: k === 0 ? 'main' : player ? 'unit' : spec ? 'spect' : 'tile', cx, cy, own: player ? 6 : 0 });
    }
    return out;
}

function parseArgs(argv: string[]): NetBenchOptions {
    const o: NetBenchOptions = { runs: 3, profiler: false, warm: 150, ticks: 500, scenarios: Object.keys(SCENARIOS).join(','), json: '', child: '', root: '', loop: false, check: false, budget: 0, budgets: '0,2,3,4', render: 4, cpu: 1, model: 0, budgetFile: '', injectMs: 0, profile: false, strictBudget: false, acceptance: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i]!, v = argv[i + 1]!;
        if (a === '--runs') { o.runs = +v; i++; } else if (a === '--warm') { o.warm = +v; i++; } else if (a === '--ticks') { o.ticks = +v; i++; }
        else if (a === '--scenarios') { o.scenarios = v; i++; } else if (a === '--json') { o.json = v; i++; }
        else if (a === '--check') o.check = true; else if (a === '--profiler') o.profiler = true; else if (a === '--loop') o.loop = true; else if (a === '--budget') { o.budget = +v; i++; } else if (a === '--budgets') { o.budgets = v; i++; }
        else if (a === '--render') { o.render = +v; i++; } else if (a === '--cpu') { o.cpu = +v; i++; } else if (a === '--model') { o.model = +v; i++; }
        else if (a === '--child') { o.child = v; i++; } else if (a === '--root') { o.root = path.resolve(v); i++; }
        else if (a === '--budget-file') { o.budgetFile = v; i++; } else if (a === '--profile') o.profile = true;
        else if (a === '--strict-budget') o.strictBudget = true; else if (a === '--acceptance') o.acceptance = true;
        else if (a === '--inject-ms') { o.injectMs = +v; i++; if (!(o.injectMs >= 0)) throw new Error('--inject-ms needs a number of ms'); }
        else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); process.exit(0); }
        else throw new Error('unknown argument ' + a);
    }
    if (o.profile && (o.check || o.loop || o.injectMs > 0)) throw new Error('--profile runs after the plain table: not with --check, --loop or --inject-ms');
    if (o.strictBudget && !o.check) throw new Error('--strict-budget needs --check');
    if (o.strictBudget && o.model > 0) throw new Error('--strict-budget times the real handlers: not with --model');
    if (o.acceptance && !o.child) throw new Error('--acceptance is a child option (--check runs the acceptance children)');
    if (o.acceptance && (o.injectMs > 0 || o.model > 0 || o.profile)) throw new Error('--acceptance runs the real handlers: not with --inject-ms, --model or --profile');
    return o;
}

/* ---------------------------------------------------------------- source */
function between(src: string, a: string, b: string, inclB?: boolean): string | null {
    const i = src.indexOf(a);
    if (i < 0) return null;
    const j = src.indexOf(b, i + a.length);
    if (j < 0) return null;
    return src.slice(i, inclB ? j + b.length : j);
}
const PRELUDE = [
    'var window = __W, Date = __Date, performance = __perf, console = __console;',
    'var setTimeout = function () { return 0; }, clearTimeout = function () { }, setInterval = function () { return 0; }, clearInterval = function () { };',
    'var WebSocket = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }, toastr = { info: function () { }, warning: function () { }, error: function () { }, success: function () { } };',
    'var $ = function () { return { val: function () { return ""; }, on: function () { }, each: function () { } }; };',
    'var document = { getElementById: function () { return null; }, body: null };',
    'var LM = __W.legendmod, legendmod = LM, application = __W.application, profiles = __W.profiles;',
    'var defaultmapsettings = __W.defaultmapsettings, defaultSettings = __W.defaultSettings, spects = __W.spects;',
    'var _DEATH_SLOWMO_ANIM = 600;',
    'function lmTimeAlive() { } function lmSkinsShown() { return false; } function removeEmojis(s) { return s; } function lmT(k) { return k; }',
    'function lmDlSync() { } function escape(s) { return s; } function lmSetMbUnit() { }'
].join('\n');
function loadSource(root: string) {
    const read = (p: string): string => readSource(p, root).replace(/\r\n/g, '\n');
    const core = read('ogario/ogario.v4.js'), spect = read('ogario/spect.js');
    /* clientProfiler.net is its own file since 115 P07 (profiler-net.js, loaded right before profiler.js); a --root from before it has it in profiler.js */
    const profFile = (name: string): string => { const p = path.join(root, 'LMexpress', 'engine', 'core', 'world', name); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') : ''; };
    const prof = profFile('profiler-net.js') + '\n' + profFile('profiler.js');
    const b = between(core, 'var LM_UNIT_ID_STEP', '\n(function installOfficialAgarIdentityCapture');
    const c = between(core, '    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n', true);
    if (!b || !c) throw new Error('the multibox block or the cell class was not found in ogario.v4.js');
    /* DUP-03 / JS-C04: shared cipher & send helpers (runtime-globals.js) that Spect calls */
    const topFn = (start: string): string => { const i = core.indexOf(start); if (i < 0) throw new Error(start + ' not found'); return core.slice(i, core.indexOf('\n}', i) + 2); };
    const shift = topFn('function lmShiftKey(') + '\n' + topFn('function lmShiftMessage(') + '\n' + topFn('function lmSendViewBytes(') +
        (core.indexOf('function lmApplyMassThresholds(') >= 0 ? '\n' + topFn('function lmApplyMassThresholds(') : '');
    /* DUP-03: Spect.decompressMessage calls the main client's decompressMessage (its own JS LZ4 copy is gone) */
    const dmA = core.indexOf('        decompressMessage(message) {\n'), dmB = core.indexOf('        /* ── Expanding Land: Handle map resize', dmA);
    if (dmA < 0 || dmB < 0) throw new Error('decompressMessage not found in ogario.v4.js');
    const dm = '({' + core.slice(dmA, dmB).trim().replace(/,$/, '') + '})';
    /* the production world reader that Spect#updateCells calls (LM._lmWorldWalk): the top-level walker and
     * the three LM members, each to the end of its member; none of them: a --root from before the reader */
    const member = (start: string): string => {
        const i = core.indexOf(start), j = i < 0 ? -1 : core.indexOf('\n        }', i);
        if (i < 0 || j < 0) throw new Error('netbench: world member ' + start.trim() + ' not found');
        return core.slice(i, j + 10);
    };
    const worldMembers = ['        _lmWuLegacy() {', '        _lmWuLay: {', '        _lmWorldWalk(view, offset, onRec, lay) {'];
    const hasWalker = core.indexOf('function lmWalkWorldLayout(') >= 0, nMembers = worldMembers.filter((m) => core.indexOf(m) >= 0).length;
    let reader = '', world = 'null';
    if (hasWalker || nMembers) {
        if (!hasWalker || nMembers !== worldMembers.length) throw new Error('netbench: incomplete world reader in ' + root);
        reader = topFn('function lmWalkWorldLayout(');
        world = '({' + worldMembers.map(member).join(',\n') + '})';
    }
    /* lmStateTable of lib-guard.js (STATE-2): the body of a tile's and a unit's state steps */
    const body = [stateTableOf(core), b, c, 'window.legendmod1 = ogarbasicassembly;', prof, shift, reader, spect,
        'return { Spect: Spect, unitId: typeof lmUnitCellId === "function" ? lmUnitCellId : null, decompress: (' + dm + ').decompressMessage, world: ' + world + ' };'].join('\n');
    return new Function('__W', '__Date', '__perf', '__console', PRELUDE + '\n' + body) as (w: NetEnvWindow, d: { new (...args: (number | string | Date)[]): Date; now(): number }, p: { now(): number }, c: { log(): void; warn(): void; info(): void; debug(): void; error(...a: unknown[]): void }) => NetApi;
}

/* ---------------------------------------------------------------- environment */
const T0 = 1764300000000;
function makeEnv(factory: ReturnType<typeof loadSource>, perf?: { now(): number }) {
    const clock = { t: T0 };
    class SimDate extends Date {
        constructor(...args: (number | string | Date)[]) {
            if (args.length) super(args[0] as number | string | Date);
            else super(clock.t);
        }
        static override now(): number { return clock.t; }
    }
    const errors: string[] = [];
    const quiet = { log() { }, warn() { }, info() { }, debug() { }, error: (...a: unknown[]) => { if (errors.length < 20) errors.push(a.map(String).join(' ').slice(0, 300)); } };
    const LM: NetEnvWindow['legendmod'] = {
        cells: [], food: [], viruses: [], playerCells: [], playerCellIDs: [], playerCellsMulti: [], foodMulti: [], removedCells: [], indexedCells: {}, fbOnline: [], cellcolors: {},
        time: 0, gameMode: ':ffa', integrity: true, serverType: 'agario', ws: 'wss://bench.invalid', ghostCells: [], ghostCellsTime: 0, leaderboard: [], play: true, viewX: 0, viewY: 0,
        srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN, _lmLastWorldUpdate: 0, camMinX: NaN, camMinY: NaN, camMaxX: NaN, camMaxY: NaN, showFood: true,
        vector: [[0, 0]], vnr: 0, cursorX: 0, cursorY: 0,
        rgb2Hex: function (r: number, g: number, b: number) { return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); }, vanillaskins: function () { }
    };
    const W: NetEnvWindow = {
        legendmod: LM, spects: [], profiles: [], multiboxPlayerEnabled: MB_PLAYER, _lz4wasmLoading: true,
        LMEvents: { _has: () => false, emit() { } }, addEventListener() { },
        buffer: { Buffer: function (ab: ArrayBuffer, o?: number, l?: number) { return Buffer.from(ab, o, l); } },
        /* the packet reader of core/world/byte-reader.js (a --root from before it: window.buffer.Buffer above) */
        LmByteReader: function (ab: ArrayBuffer, o?: number, l?: number) { return Buffer.from(ab, o, l); },
        decodeURIComponent: decodeURIComponent, master: { clientVersion: 31116, protocolVersion: 23 },
        application: { mbSlots: [0, 1, 2, 3, 4, 5, 6], selectedOldProfile: 0, selectedProfile: 0, teamPlayers: [], customSkinsCache: {}, loadSkin() { }, checkSkinURL: (u: string) => u, writeUint32() { }, hideMenu() { }, getCustomSkin() { return null; } },
        defaultmapsettings: { animation: 120, virusesRange: true, shortMass: false, virMassShots: false, rainbowFood: true, myCustomColor: false, oneColoredSpectator: false,
            showGhostCells: true, middleMultiView: false, middleMultiViewWhenClose: true, cameraSmoothLerp: true, namesStroke: true, mbFreeze: false, multiKeepMoving: false, showDevConsole: false },
        defaultSettings: { foodColor: '#5000ff', foodSize: 0, ghostCellsColor: '#ffffff', ghostCellsAlpha: 0.3, namesColor: '#ffffff', namesStrokeColor: '#000000', namesFontWeight: 700, namesFontFamily: 'Ubuntu' }
    };
    W.window = W;
    for (let k = 0; k <= 6; k++) W.profiles.push({ nick: k ? 'Unit' + k : 'Main', color: '#ffffff', skinURL: '' });
    W._lz4wasmLoading = true; /* the JS LZ4 decoder (no WASM here) */
    const api = factory(W, SimDate, perf || realPerf, quiet);
    LM.decompressMessage = api.decompress;
    /* the production world validation on LM (Spect#updateCells reads legendmod._lmWorldWalk), checked
     * before any run: the empty agar.io update reads whole (7), the same cut short does not (-1) */
    let world: NetWorldApi | null = null;
    if (api.world) {
        const LMw = Object.assign(LM, api.world), empty = new Uint8Array([16, 0, 0, 0, 0, 0, 0, 0, 0]);
        if (LMw._lmWorldWalk(empty, 1, null, LMw._lmWuLay.agar) !== 7 || LMw._lmWorldWalk(empty.subarray(0, 8), 1, null, LMw._lmWuLay.agar) !== -1)
            throw new Error('netbench: production world validation unavailable');
        world = LMw;
    }
    return { clock, W, LM, api, errors, world, worldChecked: world !== null };
}

/* ---------------------------------------------------------------- workload */
function rng(seed: number): () => number {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 48271) % 2147483647 + 2147483647) % 2147483647; return (s - 1) / 2147483646; };
}
const KEY = 0x5a17c3e1;
interface RecCell {
    id: number;
    x: number;
    y: number;
    r: number;
    col: number;
    name?: string | undefined;
    virus?: boolean;
    food?: boolean;
    vx?: number;
    vy?: number;
    named?: boolean;
}
/* one agar.io world update body: eats, records, 0, removes */
function body(eats: readonly [number, number][], recs: readonly RecCell[], removes: readonly number[]): Buffer {
    let n = 2 + eats.length * 8 + 4 + 2 + removes.length * 4;
    for (const r of recs) n += 19 + (r.name ? Buffer.byteLength(r.name, 'latin1') + 1 : 0);
    const b = Buffer.alloc(1 + n);
    let o = 0;
    b.writeUInt8(16, o++);
    b.writeUInt16LE(eats.length, o); o += 2;
    for (const [a, v] of eats) { b.writeUInt32LE(a, o); b.writeUInt32LE(v, o + 4); o += 8; }
    for (const c of recs) {
        b.writeUInt32LE(c.id, o); b.writeInt32LE(c.x, o + 4); b.writeInt32LE(c.y, o + 8); b.writeUInt16LE(c.r, o + 12); o += 14;
        b.writeUInt8(128 | 2 | (c.virus ? 1 : 0) | (c.name ? 8 : 0), o++); b.writeUInt8(c.food ? 1 : 0, o++);
        b.writeUInt8((c.col >> 16) & 255, o++); b.writeUInt8((c.col >> 8) & 255, o++); b.writeUInt8(c.col & 255, o++);
        if (c.name) { o += b.write(c.name, o, 'latin1'); b.writeUInt8(0, o++); }
    }
    b.writeUInt32LE(0, o); o += 4;
    b.writeUInt16LE(removes.length, o); o += 2;
    for (const id of removes) { b.writeUInt32LE(id, o); o += 4; }
    return b.subarray(0, o);
}
/* opcode 255: the size, then an LZ4 block of literals only (token: the literal length, 15 and up in
 * extension bytes ending below 255); then the socket's protocol shift. The input is not changed. */
function wire(inner: Buffer, key: number): ArrayBuffer {
    const len = inner.length, ext: number[] = [];
    if (len >= 15) {
        let lit = len - 15;
        while (lit >= 255) { ext.push(255); lit -= 255; }
        ext.push(lit);
    }
    const out = Buffer.alloc(5 + 1 + ext.length + len);
    out.writeUInt8(255, 0); out.writeUInt32LE(len, 1); out.writeUInt8(Math.min(len, 15) << 4, 5);
    Buffer.from(ext).copy(out, 6); inner.copy(out, 6 + ext.length);
    for (let i = 0; i < out.length; i++) out[i]! ^= (key >>> (i % 4 * 8)) & 255;
    const ab = new ArrayBuffer(out.length);
    new Uint8Array(ab).set(out);
    return ab;
}
/* the updates of one connection: centre (cx, cy), own cells when it plays */
function stream(seed: number, cx: number, cy: number, own: number, ticks: number): { packets: Buffer[]; own: number[] } {
    const rnd = rng(seed), col = (): number => (rnd() * 0xffffff) | 0;
    let id = seed * 100000 + 1;
    const near = (s: number): { x: number; y: number } => ({ x: Math.round(cx + (rnd() - 0.5) * s), y: Math.round(cy + (rnd() - 0.5) * s * 0.56) });
    const bodies: RecCell[] = [], food: RecCell[] = [], vir: RecCell[] = [], mine: RecCell[] = [];
    const newBody = (): RecCell => { const p = near(4000); return { id: id++, x: p.x, y: p.y, r: 40 + ((rnd() * 200) | 0), col: col(), name: 'P' + ((rnd() * 900) | 0), vx: (rnd() - 0.5) * 30, vy: (rnd() - 0.5) * 30 }; };
    const newFood = (): RecCell => { const p = near(4200); return { id: id++, x: p.x, y: p.y, r: 11, col: col(), food: true }; };
    for (let i = 0; i < 60; i++) bodies.push(newBody());
    for (let i = 0; i < 250; i++) food.push(newFood());
    for (let i = 0; i < 10; i++) { const p = near(4000); vir.push({ id: id++, x: p.x, y: p.y, r: 100, col: 0x33ff33, virus: true }); }
    for (let i = 0; i < own; i++) mine.push({ id: id++, x: cx + i * 40, y: cy, r: 80, col: 0xff3030, name: 'Me', vx: 6, vy: 2 });
    const out: Buffer[] = [];
    for (let t = 0; t < ticks; t++) {
        if (t === 0) { out.push(body([], bodies.concat(food, vir, mine), [])); bodies.concat(mine).forEach((b) => { b.named = true; }); continue; }
        const eats: [number, number][] = [], recs: RecCell[] = [], removes: number[] = [];
        for (let k = 0; k < 3 && food.length; k++) { const f = food.splice((rnd() * food.length) | 0, 1)[0]!; eats.push([bodies[(rnd() * bodies.length) | 0]!.id, f.id]); }
        for (let k = 0; k < 3; k++) { const f = newFood(); food.push(f); recs.push(f); }
        for (let k = 0; k < 2; k++) removes.push(bodies.shift()!.id);
        for (let k = 0; k < 2; k++) bodies.push(newBody());
        for (const b of bodies.concat(mine)) {
            b.x = Math.round(b.x + (b.vx || 0)); b.y = Math.round(b.y + (b.vy || 0));
            recs.push({ id: b.id, x: b.x, y: b.y, r: b.r, col: b.col, name: b.named ? '' : b.name });
            b.named = true;
        }
        out.push(body(eats, recs, removes));
    }
    return { packets: out, own: mine.map((m) => m.id) };
}

/* ---------------------------------------------------------------- one run (child) */
function quantiles(a: readonly number[]): QuantileStats {
    const s = Float64Array.from(a).sort(), q = (p: number): number => s.length ? s[Math.min(s.length - 1, Math.ceil(s.length * p) - 1)]! : 0;
    let sum = 0;
    for (const v of s) sum += v;
    return { n: s.length, mean: s.length ? sum / s.length : 0, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s.length ? s[s.length - 1]! : 0, sum };
}
interface BenchConn { sp: SpectInstance; role: RoleName; packets: ArrayBuffer[] }
/* the connections of scenario o.child, each with its seeded workload on the wire (runChild, profileChild) */
function buildConns(o: NetBenchOptions): { env: ReturnType<typeof makeEnv>; conns: BenchConn[]; total: number } {
    const cs = plan(o.child);
    const env = makeEnv(loadSource(o.root || ROOT));
    const { W, LM, api } = env;
    const conns: BenchConn[] = [];
    const total = o.warm + o.ticks;
    for (let k = 0; k < cs.length; k++) {
        const { player, tile, role, cx, cy, own } = cs[k]!;
        const st = stream(17 + k, cx, cy, own, total);
        const sp = Object.create(api.Spect.prototype) as SpectInstance;
        (sp as unknown as SpectProto).resetConnectionState();
        Object.assign(sp, {
            number: k + 1, player, tile, slotId: player && k ? k + 1 : 0, integrity: true, connectionGeneration: 1, active: player ? true : null, nick: player ? 'Unit' + (k + 1) : '',
            socket: { readyState: 1, send() { } }, connectionOpened: true, clientKey: 7, protocolKey: KEY ^ 31116, clientVersion: 31116,
            mapOffsetFixed: true, _lmOri: 'VERIFIED', foodCalibrated: true, _lmOwn: [], _lmLife: 1, closedByUser: false, ws: LM.ws,
            playerCellIDs: player && api.unitId ? st.own.map((id) => api.unitId!(id, k + 1)) : []
        });
        W.spects.push(sp);
        conns.push({ sp, role, packets: st.packets.map((p) => wire(p, KEY)) });
    }
    return { env, conns, total };
}
function runChild(o: NetBenchOptions, gcRec?: { start(): void; stop(): void }): ChildRes {
    const { env, conns, total } = buildConns(o);
    const { W, LM, clock } = env;
    /* the role timing on every even update round, off on every odd one (one process, one JIT
     * state): its overhead is the even rounds' cost against the odd ones'. A checkout without it
     * (--root of an older revision) runs every round off; the role numbers are the odd rounds'. */
    const P = W.clientProfiler, hasNet = !!(P && P.net);
    const roles: Record<RoleName, number[]> = { main: [], unit: [], spect: [], tile: [] }, burstOff: number[] = [], burstOn: number[] = [];
    let errs = 0, bad = 0;
    const bad0 = conns.map((c) => c.sp._lmBadUpdates ?? 0);
    for (let t = 0; t < total; t++) {
        const measure = t >= o.warm, on = measure && (t & 1) === 0;
        if (hasNet && P && P.net && t === o.warm) P.net.start();
        if (gcRec && t === o.warm) gcRec.start();
        if (hasNet && P && measure) P.netOn = on;
        clock.t += 40;
        let sum = 0;
        for (const c of conns) {
            const t0 = realPerf.now();
            c.sp.onmessage({ data: c.packets[t]!, at: clock.t });
            if (measure) perfBudget.spin(o.injectMs);
            const dt = realPerf.now() - t0;
            sum += dt;
            if (measure && !on) roles[c.role].push(dt);
        }
        if (measure) (on ? burstOn : burstOff).push(sum);
    }
    if (gcRec) gcRec.stop();
    for (const c of conns) errs += c.sp._lmDecodeErrors || 0;
    conns.forEach((c, k) => { bad += (c.sp._lmBadUpdates ?? 0) - bad0[k]!; });
    const res: ChildRes = { scenario: o.child, conns: conns.length, ticks: o.ticks, errors: errs, consoleErrors: env.errors, roles: {}, burst: quantiles(burstOff), burstOn: quantiles(burstOn), hasNet,
        cells: LM.cells.length, foodMulti: LM.foodMulti.length, msPerSimSecond: 0, overheadPct: null, worldChecked: env.worldChecked, badUpdates: bad };
    for (const k of Object.keys(roles) as RoleName[]) if (roles[k].length) res.roles[k] = quantiles(roles[k]);
    /* main-thread ms per simulated second (each round is 40 ms) */
    res.msPerSimSecond = res.burst.mean / 0.04;
    res.overheadPct = hasNet ? (res.burstOn.mean / res.burst.mean - 1) * 100 : null;
    if (hasNet && P && P.net) res.net = P.net.report();
    return res;
}

/* ---------------------------------------------------------------- acceptance (--acceptance) */
/* the production walker counted while an updateCells runs (the acceptance children only): proves the
 * checked path ran (a stage sample would not: profiler stage 2 is taken on the unchecked path too) */
function walkProbe(world: NetWorldApi | null): WalkProbe | null {
    if (!world) return null;
    const probe: WalkProbe = { depth: 0, calls: 0 }, orig = world._lmWorldWalk;
    world._lmWorldWalk = function (this: NetWorldApi, view: Uint8Array, offset: number, onRec: null, lay?: NetWorldLayout): number {
        if (probe.depth > 0) probe.calls++;
        return orig.call(this, view, offset, onRec, lay);
    };
    return probe;
}
/* The ledger of one source: every event is offered once with its arrival round (offer), then the
 * wrappers of onmessage (handled) and updateCells (committed: true, late when afterWindow(); refused:
 * false; a fault: it threw, rethrown) attribute each verdict to the event being handled. Both wrappers
 * keep this, the arguments and the result; nothing else is stored on the source. report() splits the
 * planned rounds into warm and measured by arrival round: missing = planned rounds never handled,
 * invalid = planned rounds whose verdict is not exactly one offer, one handle and one commit. */
function watchAcceptance(sp: AcceptTarget, warm: number, ticks: number, afterWindow: () => boolean, probe: WalkProbe | null) {
    interface Rec { round: number; offered: number; handled: number; committed: number; refused: number; faults: number; late: number }
    const rec = new WeakMap<object, Rec>(), offered: AcceptEvent[] = [], byRound = new Map<number, Rec[]>(), total = warm + ticks;
    let current: AcceptEvent | null = null, unexpected = 0, walks = 0, quarantined = 0;
    const origMsg = sp.onmessage, origCells = sp.updateCells;
    sp.onmessage = function (this: AcceptTarget, m: AcceptEvent): unknown {
        const r = rec.get(m), prev = current;
        if (r) r.handled++; else unexpected++;
        current = r ? m : null;
        try { return origMsg.call(this, m); } finally { current = prev; }
    };
    sp.updateCells = function (this: AcceptTarget, view: Buffer, offset: number): boolean {
        const r = current ? rec.get(current) : undefined, quar = typeof this._lmTileQuarantined === 'function' && this._lmTileQuarantined(), before = probe ? probe.calls : 0;
        if (!r) unexpected++;
        let res: boolean;
        if (probe) probe.depth++;
        try { res = origCells.call(this, view, offset); }
        catch (e) { if (r) r.faults++; if (probe && probe.calls > before) walks++; throw e; }
        finally { if (probe) probe.depth--; }
        if (probe && probe.calls > before) walks++;
        if (r && res === true) { r.committed++; if (afterWindow()) r.late++; }
        else if (r) { r.refused++; if (quar) quarantined++; }
        return res;
    };
    return {
        offer(round: number, m: AcceptEvent): void {
            if (rec.has(m) || !(Number.isInteger(round) && round >= 0 && round < total)) { unexpected++; return; }
            const r: Rec = { round, offered: 1, handled: 0, committed: 0, refused: 0, faults: 0, late: 0 }, list = byRound.get(round);
            rec.set(m, r); offered.push(m);
            if (list) list.push(r); else byRound.set(round, [r]);
        },
        report(): AcceptReport {
            const phase = (from: number, to: number): AcceptCounts => {
                const c: AcceptCounts = { planned: to - from, offered: 0, handled: 0, committed: 0, refused: 0, faults: 0, late: 0, missing: 0, invalid: 0 };
                for (let round = from; round < to; round++) {
                    const rs = byRound.get(round) || [], one = rs[0];
                    let handled = 0;
                    for (const x of rs) { c.offered += x.offered; c.handled += x.handled; c.committed += x.committed; c.refused += x.refused; c.faults += x.faults; c.late += x.late; handled += x.handled; }
                    if (!handled) c.missing++;
                    if (rs.length !== 1 || !one || one.handled !== 1 || one.committed !== 1 || one.refused || one.faults) c.invalid++;
                }
                return c;
            };
            return { warm: phase(0, warm), measured: phase(warm, total), unexpected, walks: probe ? walks : null, quarantined };
        }
    };
}
type AcceptWatch = ReturnType<typeof watchAcceptance>;
/* every planned packet offered, handled and committed once in both phases, nothing unexpected, no
 * quarantined refusal, the walker once per verdict; late commits are reported apart */
function acceptanceOK(rep: AcceptReport): boolean {
    const phaseOK = (c: AcceptCounts): boolean => c.offered === c.planned && c.handled === c.planned && c.committed === c.planned &&
        !c.refused && !c.faults && !c.missing && !c.invalid;
    const verdicts = rep.warm.committed + rep.measured.committed + rep.warm.refused + rep.measured.refused - rep.quarantined + rep.warm.faults + rep.measured.faults;
    return rep.unexpected === 0 && rep.quarantined === 0 && (rep.walks === null || rep.walks === verdicts) && phaseOK(rep.warm) && phaseOK(rep.measured);
}
interface AcceptSource { sp: SpectInstance; role: RoleName; gen: number; bad: number; decode: number; watch: AcceptWatch }
function acceptSource(sp: SpectInstance, role: RoleName, watch: AcceptWatch): AcceptSource {
    return { sp, role, gen: sp.connectionGeneration, bad: sp._lmBadUpdates ?? 0, decode: sp._lmDecodeErrors ?? 0, watch };
}
function acceptResult(a: AcceptSource): SourceAcceptance {
    return { number: a.sp.number, role: a.role, badUpdates: (a.sp._lmBadUpdates ?? 0) - a.bad, decodeErrors: (a.sp._lmDecodeErrors ?? 0) - a.decode,
        generationChanged: a.sp.connectionGeneration !== a.gen, evidence: a.watch.report() };
}
/* --child S --acceptance: the plain delivery of runChild (same order and clock), untimed, through the ledger */
function acceptChild(o: NetBenchOptions): AcceptChildRes {
    const { env, conns, total } = buildConns(o), probe = walkProbe(env.world);
    const src = conns.map((c) => acceptSource(c.sp, c.role, watchAcceptance(c.sp, o.warm, o.ticks, () => false, probe)));
    for (let t = 0; t < total; t++) {
        env.clock.t += 40;
        conns.forEach((c, k) => {
            const m: AcceptEvent = { data: c.packets[t]!, at: env.clock.t };
            src[k]!.watch.offer(t, m);
            c.sp.onmessage(m);
        });
    }
    return { scenario: o.child, conns: conns.length, consoleErrors: env.errors, worldChecked: env.worldChecked, acceptance: src.map(acceptResult) };
}
/* the acceptance evidence of one child (plain or --loop) of scenario s */
function acceptanceFailures(res: { acceptance?: SourceAcceptance[]; consoleErrors: string[] }, s: string, warm: number, ticks: number, label: string): string[] {
    const f: string[] = [], cs = plan(s), list = res.acceptance || [];
    if (!res.acceptance) f.push(label + ': no acceptance ledger');
    if (list.length !== cs.length) f.push(label + ': ' + list.length + ' sources, planned ' + cs.length);
    list.forEach((a, k) => {
        const tag = label + ' source ' + a.number + ': ', ev = a.evidence, want = cs[k];
        if (a.number !== k + 1 || !want || a.role !== want.role) f.push(tag + 'not source ' + (k + 1) + ' (' + (want ? want.role : '-') + ') in plan order');
        const counts = [a.badUpdates, a.decodeErrors, ev.unexpected, ev.quarantined].concat(Object.values(ev.warm), Object.values(ev.measured), ev.walks === null ? [] : [ev.walks]);
        if (!counts.every((v) => Number.isInteger(v) && v >= 0)) f.push(tag + 'a counter is not a finite non-negative integer');
        if (ev.warm.planned !== warm || ev.measured.planned !== ticks) f.push(tag + 'planned ' + ev.warm.planned + ' + ' + ev.measured.planned + ', want ' + warm + ' + ' + ticks);
        if (ev.walks === null) f.push(tag + 'no production walker to count (the checked path is not proven)');
        if (!acceptanceOK(ev)) f.push(tag + 'not every planned packet offered, handled and committed once: ' + JSON.stringify(ev));
        if (ev.measured.late) f.push(tag + ev.measured.late + ' measured commits after the window');
        if (a.badUpdates || a.decodeErrors) f.push(tag + a.badUpdates + ' bad updates, ' + a.decodeErrors + ' decode errors');
        if (a.generationChanged) f.push(tag + 'its connection generation changed');
    });
    if (res.consoleErrors.length) f.push(label + ': console errors: ' + res.consoleErrors.join(' | '));
    return f;
}
/* the ledger's own self-test: stubs { onmessage, updateCells } for a whole delivery (OK), a lost event,
 * a duplicate delivery and a model bypass (a handler that never calls updateCells); then a synthetic
 * --loop result with one tile renewal, which the run validator must fail as overload-only (D-11) */
function ledgerSelfTestFailures(): string[] {
    const f: string[] = [], buf = Buffer.alloc(1);
    const stub = (calls: boolean): AcceptTarget => ({ onmessage(m: AcceptEvent): unknown { if (calls) this.updateCells(buf, 0); return m; }, updateCells(): boolean { return true; } });
    const run = (calls: boolean, deliver: (t: AcceptTarget, a: AcceptEvent, b: AcceptEvent) => void): AcceptReport => {
        const t = stub(calls), w = watchAcceptance(t, 0, 2, () => false, null), a: AcceptEvent = { data: new ArrayBuffer(1), at: 0 }, b: AcceptEvent = { data: new ArrayBuffer(1), at: 40 };
        w.offer(0, a); w.offer(1, b);
        deliver(t, a, b);
        return w.report();
    };
    const good = run(true, (t, a, b) => { t.onmessage(a); t.onmessage(b); });
    if (!acceptanceOK(good)) f.push('a whole delivery: not OK ' + JSON.stringify(good));
    const lost = run(true, (t, a) => { t.onmessage(a); });
    if (lost.measured.missing !== 1 || acceptanceOK(lost)) f.push('a lost event: missing ' + lost.measured.missing + ', want 1 and not OK');
    const dup = run(true, (t, a, b) => { t.onmessage(a); t.onmessage(a); t.onmessage(b); });
    if (dup.measured.invalid !== 1 || acceptanceOK(dup)) f.push('a duplicate delivery: invalid ' + dup.measured.invalid + ', want 1 and not OK');
    const bypass = run(false, (t, a, b) => { t.onmessage(a); t.onmessage(b); });
    if (bypass.measured.committed !== 0 || acceptanceOK(bypass)) f.push('a model bypass: committed ' + bypass.measured.committed + ', want 0 and not OK');
    const qs = quantiles(new Array<number>(25).fill(1));
    const renewed: LoopRes = { scenario: 'single', budget: 2, conns: 1, errors: 0, badUpdates: 0, consoleErrors: [], dropped: 0, busyMsPerSec: 0, drainMs: 0, queueDebt: 0,
        m: { inputDelay: qs, cursorLate: qs, frameDelay: qs, loopLag: qs }, lag: { main: qs },
        q: { n: 25, slices: 1, late: 0, dropped: 0, renewed: 1, shed: 3, lagMax: 0, sliceMax: 0, sliceP99: 0 }, cells: 0, worldChecked: true };
    if (!loopRunFailures(renewed, 'single', 2, 25, 1).some((e) => e.indexOf('overload-only') >= 0)) f.push('a --loop run with a tile renewal passed the run validator');
    return f;
}
/* 115 P07: clientProfiler.net (profiler-net.js) alone on a fake clock (performance.now, document.hidden,
 * lmCounters): the capture epoch, the phase histograms, the problems and outer scopes, the RAF rows at
 * 144 Hz with their breaks and setExpectedRafHz, and the per-capture baselines. null: a root without it. */
interface PNetRow { n: number; mean: number; p50: number; max: number }
interface PNetSrc { player?: boolean; number?: number; slotId?: number; tile?: number; connectionGeneration?: number; _connectSeq?: number; serverType?: string; protocolKey?: number | null; socket?: { readyState: number; _lmPractice?: boolean; bufferedAmount?: unknown } | null; _lmLife?: number }
type PNetReport = Record<string, unknown> & { epoch: number; roles: Record<string, Record<string, PNetRow | null | number>>; phases: Record<string, PNetRow | null>; problems: Record<string, number>; labels: object };
interface PNet {
    readonly epoch: number; start(auto?: boolean): void; stop(auto?: boolean): void; reset(): void; report(): PNetReport;
    packet(c: PNetSrc, t0: number, v?: { byteLength: number } | null): void; stage(c: PNetSrc, s: number, t0: number): void; apply(c: PNetSrc, t0: number): void;
    phase(n: string, ms: number): void; scope(k: number, ms: number): void; frame(ms: number): void; prob(i: number): void; span(k: number, t0: number, t1: number): void; tileQWait(ms: number, at?: number): void;
    rafIn(ts: number, cap: number): number; rafSubmit(ts: number, tB: number): void; rafOut(t0: number, skipped: boolean | number): void; rafBreak(): void; setExpectedRafHz(hz: unknown): boolean; rafFail(): void;
    receive(c: PNetSrc, quarantined?: boolean): number; commit(c: PNetSrc): void;
    input(e: { timeStamp: number }, t0?: number): void; aim(c: PNetSrc, outcome: number): void; tick(c: PNetSrc, ctl: boolean): number;
    captchaWait(cls: number, t0: number): void; captchaExec(t0: number): void;
    tickRun(ms: number): void; tickEntry(ms: number): void; tileQSlice(depth: number, ms: number, late: number): void; sent(went: boolean): void;
}
function profilerNetFailures(root: string): string[] | null {
    const file = path.join(root, 'LMexpress', 'engine', 'core', 'world', 'profiler-net.js');
    if (!fs.existsSync(file)) return null;
    const f: string[] = [], clock = { t: 1000 }, doc = { hidden: false }, tex = { n: 4 };
    const W: Record<string, unknown> = { legendmod: { _connectSeq: 1, serverType: 'agario' }, multiboxPlayerEnabled: 2, lmCounters: { snapshot: () => ({ textureUploads: tex.n }) } };
    /* lmActiveUnit(true) of mb-camera-hud.js: the player in control (act), counted */
    let act: { target: PNetSrc; sock: unknown; gen: number; lifeGen: number; focus: number } | null = null, actCalls = 0;
    const active = (): typeof act => { actCalls++; return act; };
    const net = new Function('window', 'performance', 'document', 'setInterval', 'clearInterval', 'lmActiveUnit', fs.readFileSync(file, 'utf8') + '\nreturn window._lmProfilerNet;')(
        W, { now: () => clock.t }, doc, () => 1, () => { }, active) as PNet;
    const P = W['clientProfiler'] = { netOn: false, net };
    const want = (what: string, c: boolean, got?: unknown): void => { if (!c) f.push(what + (got === undefined ? '' : ': ' + JSON.stringify(got))); };
    const R = (): PNetReport => net.report(), row = (k: string): PNetRow | null => R()[k] as PNetRow | null;
    net.start();
    want('start: on, epoch 1, textureUploads 0', P.netOn && net.epoch === 1 && R().epoch === 1 && R()['textureUploads'] === 0, [P.netOn, net.epoch]);
    /* phases, problems, outer scopes, the epoch drop */
    clock.t += 10;
    for (let k = 0; k < 3; k++) { net.phase('move', 0.5); net.phase('step', 4); net.prob(0); net.span(1, clock.t - 3, clock.t); }
    const ph = R().phases['move'], stp = R()['step'] as PNetRow | null;
    want('phases: move n 3 max 0.5, step n 3 max 4', !!ph && ph.n === 3 && ph.max === 0.5 && !!stp && stp.n === 3 && stp.max === 4, [ph, stp]);
    want('problems: prepSceneCaught 3; pixiSubmit n 3 max 3', R().problems['prepSceneCaught'] === 3 && row('pixiSubmit')!.n === 3 && row('pixiSubmit')!.max === 3, R().problems);
    const unit: PNetSrc = { player: true, number: 3, connectionGeneration: 1 };
    net.packet(unit, clock.t - 1); net.stage(unit, 0, clock.t - 1); net.apply(unit, clock.t - 1); net.span(0, clock.t - 1, clock.t); net.tileQWait(5, clock.t - 1);
    tex.n = 11; clock.t += 10; net.reset();
    want('reset: epoch 2, every row and problem empty', net.epoch === 2 && !R().phases['move'] && !R()['step'] && !R().problems['prepSceneCaught'] && !row('pixiSubmit') && !Object.keys(R().roles).length);
    net.packet(unit, clock.t - 1, { byteLength: 9 }); net.stage(unit, 0, clock.t - 1); net.apply(unit, clock.t - 1); net.span(0, clock.t - 1, clock.t); net.tileQWait(5, clock.t - 1);
    want('epoch drop: a packet, stage, apply, scope or queued wait that started before the capture is not counted', !Object.keys(R().roles).length && !row('overlay') && !row('tileQWait'), R().roles);
    tex.n = 18;
    want('textureUploads: the capture\'s 7', R()['textureUploads'] === 7, R()['textureUploads']);
    /* per-capture baselines: a same-generation gap is exact; a new generation, a role change and a reset give none */
    const gapN = (r: string): number => { const g = (R().roles[r] || {})['gap'] as PNetRow | null; return g ? g.n : 0; };
    net.apply(unit, clock.t); clock.t += 40; net.apply(unit, clock.t);
    const g1 = (R().roles['unit']!['gap'] as PNetRow).max;
    unit.connectionGeneration = 2; clock.t += 40; net.apply(unit, clock.t);
    const nGen = gapN('unit');
    unit.number = 2; clock.t += 40; net.apply(unit, clock.t);
    const nRole = gapN('unitCtl');
    net.reset(); clock.t += 40; net.apply(unit, clock.t);
    want('baselines: gap 40 in one generation; none after a new generation, a role change (unit to unitCtl) or a reset', g1 === 40 && nGen === 1 && nRole === 0 && gapN('unitCtl') === 0, [g1, nGen, nRole, gapN('unitCtl')]);
    /* the RAF rows at 144 Hz: entry 0.3 ms after the RAF time, 2 ms of CPU, every 10th frame failed */
    net.reset();
    let ts = 20000, subs = 0;
    for (let k = 0; k < 200; k++) {
        ts += 1000 / 144; clock.t = ts + 0.3;
        const t0 = net.rafIn(ts, 0);
        clock.t += 2;
        if (k % 10 !== 9) { net.rafSubmit(ts, -1); subs++; }
        net.rafOut(t0, false);
    }
    const gap = row('rafGap'), lag = row('rafCallbackLag'), cpu = row('rafCpu'), sub = row('submitGap');
    want('144 Hz: rafGap p50 ~6.94 (n 199), rafCallbackLag max 0.3, rafCpu max 2 (n 200), submitGap n submitted - 1', !!gap && gap.n === 199 && Math.abs(gap.p50 - 6.944) < 0.35 && !!lag && lag.max === 0.3 &&
        !!cpu && cpu.n === 200 && cpu.max === 2 && !!sub && sub.n === subs - 1, [gap, lag, cpu, sub, subs]);
    const brk = (dts: number): [number, number] => { ts += dts; clock.t = ts; net.rafOut(net.rafIn(ts, 0), false); return [R()['rafDiscontinuity'] as number, row('rafGap')!.n]; };
    const a300 = brk(300), aBack = brk(-50), aNext = brk(7);
    net.rafBreak();
    const aBrk = brk(7), aAfter = brk(7);
    want('RAF breaks: a 300 ms gap, a backwards time and rafBreak each count one discontinuity and no gap; the next ones do', a300.join() === '1,199' && aBack.join() === '2,199' && aNext.join() === '2,200' &&
        aBrk.join() === '3,200' && aAfter.join() === '3,201', [a300, aBack, aNext, aBrk, aAfter]);
    doc.hidden = true; const aHid = brk(7); doc.hidden = false;
    want('RAF: a hidden page breaks the chain', aHid.join() === '4,201', aHid);
    const okSet = net.setExpectedRafHz(144), bad = [0, 1001, NaN, '144'].map((v) => net.setExpectedRafHz(v));
    for (let k = 0; k < 5; k++) brk(1000 / 144);
    brk(2 * 1000 / 144); brk(10.5);
    want('setExpectedRafHz: 144 accepted, 0 / 1001 / NaN / a text refused, the state kept; 6 aligned (one a double period), 1 not', okSet && bad.every((b) => b === false) && R()['expectedRafHz'] === 144 &&
        R()['rafAligned'] === 6 && R()['rafUnaligned'] === 1, [bad, R()['expectedRafHz'], R()['rafAligned'], R()['rafUnaligned']]);
    const okNull = net.setExpectedRafHz(null), cleared = R()['expectedRafHz'];
    net.setExpectedRafHz(60); net.reset();
    want('setExpectedRafHz(null) clears; a reset clears it too', okNull && cleared === null && R()['expectedRafHz'] === null, [okNull, cleared]);
    const s0 = net.rafIn(ts + 7, 30); net.rafOut(s0, true);
    want('a skipped callback (hold or FPS limit) counts in rafSkipped, no rafCpu sample', R()['rafSkipped'] === 1 && !row('rafCpu'));
    /* the main gate (the Replay leak): main's apply and commit only inside its socket message; receipts, accepted worlds */
    net.reset();
    const main = W['legendmod'] as PNetSrc, T = clock.t, rr = (r: string, k: string): PNetRow | null => (R().roles[r] || {})[k] as PNetRow | null;
    clock.t += 5; net.apply(main, clock.t - 1); net.commit(main);
    const leak = !R().roles['main'] && !row('commitGap');
    const rx1 = net.receive(main); clock.t += 1; net.apply(main, rx1); net.commit(main); clock.t += 1; net.packet(main, rx1, { byteLength: 12 });
    net.apply(main, clock.t); net.commit(main);
    clock.t += 39; const rx2 = net.receive(main); clock.t += 1; net.commit(main); net.packet(main, rx2, null);
    const m = R().roles['main'], cg = row('commitGap');
    want('main gate: an apply or commit outside a main socket message (a Replay / Practice feed) is not counted; inside: apply, cb, bytes, received, rxGap 41, commitGap 41',
        leak && !!m && rr('main', 'apply')!.n === 1 && rr('main', 'cb')!.n === 2 && m['bytes'] === 12 && m['received'] === 2 && rr('main', 'rxGap')!.max === 41 && !!cg && cg.n === 1 && cg.max === 41, [m, cg]);
    net.rafSubmit(20000, T + 50); net.rafSubmit(20007, T + 60); net.rafSubmit(20014, -1);
    const a2s = row('applyToSubmit');
    want('applyToSubmit: the accepted world (+47) to the first submission after it (+50) only', !!a2s && a2s.n === 1 && a2s.max === 3, a2s);
    const tile: PNetSrc = { tile: 4, connectionGeneration: 1 };
    net.receive(tile); net.receive(tile, true);
    want('the receipt of a quarantined tile is counted apart', R().roles['tile']!['received'] === 1 && R().roles['tile']!['quarantined'] === 1, R().roles['tile']);
    /* the input split and the committed-aim token */
    net.reset();
    const sockA = { readyState: 1 }, me: PNetSrc = { player: true, number: 2, connectionGeneration: 3, socket: sockA, _lmLife: 1 }, mbp = { focusSeq: 0 };
    W['lmMbPlayers'] = mbp;
    act = { target: me, sock: sockA, gen: 3, lifeGen: 1, focus: 0 };
    const inp = (stamp: number, h: number, end: number): void => { clock.t = end; net.input({ timeStamp: stamp }, h); };
    inp(49990, 49995, 49996); inp(0, 50000, 50000.5); inp(50100, 50001, 50002);
    clock.t = 50010; net.aim(me, 0);
    clock.t = 50020; net.aim(me, 1);
    const dsp = row('inputDispatch'), hnd = row('inputHandler'), i2a = row('inputToCommittedAim'), li2a = row('latestInputToCommittedAim');
    want('input: dispatch 5 (one valid stamp), handler n 3, two invalid stamps (none, future); the token kept on a failed send, consumed on a verified one: 30 from the oldest input, 19 from the latest, one lmActiveUnit',
        !!dsp && dsp.n === 1 && dsp.max === 5 && !!hnd && hnd.n === 3 && R().problems['invalidInputStamp'] === 2 && !!i2a && i2a.n === 1 && i2a.max === 30 && !!li2a && li2a.max === 19 && actCalls === 1, [dsp, hnd, i2a, li2a, actCalls, R().problems]);
    const other: PNetSrc = { player: true, number: 3, connectionGeneration: 1, socket: { readyState: 1 } };
    inp(50030, 50031, 50032); net.aim(other, 1); net.aim(me, 2);
    const unv = [R()['aimUnverified'], row('inputToCommittedAim')!.n];
    inp(50040, 50041, 50042); mbp.focusSeq = 1; act.focus = 1; inp(50043, 50044, 50045);
    const dFocus = R()['aimDiscarded'];
    me.socket = { readyState: 1 }; net.aim(me, 1); me.socket = sockA;
    inp(50050, 50051, 50052); me.connectionGeneration = 4; net.aim(me, 1); me.connectionGeneration = 3;
    inp(50060, 50061, 50062); me._lmLife = 2; net.aim(me, 1); me._lmLife = 1;
    inp(50070, 50071, 50072); inp(51071, 51072, 51073);
    want('token: another source ignored, an unverified send counted, a focus change, another socket, generation or life and a 1001 ms age discard it (not network loss)',
        unv.join() === '1,1' && dFocus === 1 && R()['aimDiscarded'] === 5 && row('inputToCommittedAim')!.n === 1, [unv, dFocus, R()['aimDiscarded']]);
    /* Practice: its stand-in socket's send is no network send; its input goes to the first applied world after it */
    net.reset();
    const prSock = { readyState: 1, _lmPractice: true }, lm = W['legendmod'] as PNetSrc;
    lm.socket = prSock;
    act = { target: lm, sock: prSock, gen: 1, lifeGen: 0, focus: 1 };
    inp(60000, 60001, 60002); clock.t = 60010; net.aim(lm, 1); clock.t = 60030; net.commit(lm); net.commit(lm);
    const pra = row('practiceInputToApply');
    want('Practice: aimPractice 1, practiceInputToApply 30 (once), no inputToCommittedAim or commitGap', R()['aimPractice'] === 1 && !!pra && pra.n === 1 && pra.max === 30 && !row('inputToCommittedAim') && !row('commitGap'), [R()['aimPractice'], pra]);
    lm.socket = null;
    /* #136 LAT-03 baseline: each periodic aim run samples its socket's bufferedAmount (KiB) per role and counts
     * the runs at or over 16 KiB; no number, NaN or the Practice stand-in give no sample; a reset clears it */
    net.reset();
    const bufSock: { readyState: number; bufferedAmount?: unknown; _lmPractice?: boolean } = { readyState: 1, bufferedAmount: 0 }, bufUnit: PNetSrc = { player: true, number: 4, connectionGeneration: 1, socket: bufSock };
    for (const q of [0, 2048, 20480, 16384, NaN, undefined, Infinity]) { bufSock.bufferedAmount = q; clock.t += 40; net.tick(bufUnit, false); }
    bufSock.bufferedAmount = 30000; bufSock._lmPractice = true; net.tick(bufUnit, false);
    const ob = (R().roles['unit'] || {})['outBuffered'] as PNetRow | null, obOver = (R().roles['unit'] || {})['outBufferedOver'];
    net.reset();
    want('outBuffered: 4 samples (0, 2, 20, 16 KiB), max 20, 2 runs at or over 16 KiB; NaN, none, Infinity and Practice not sampled; a reset clears it',
        !!ob && ob.n === 4 && ob.max === 20 && obOver === 2 && !R().roles['unit'], [ob, obOver]);
    /* #136 DEP-01: the captcha rows: every class's wait, the controlled player's apart, the execute; one that
     * started before the capture is not counted */
    const cT = clock.t;
    clock.t += 30; net.captchaWait(2, cT); net.captchaWait(0, cT + 20); net.captchaWait(1, cT - 1); net.captchaExec(cT + 25); net.captchaExec(cT - 1);
    const cw = row('captchaWait'), cf = row('captchaFgWait'), cx = row('captchaExec');
    want('captcha rows: captchaWait n 2 max 30, captchaFgWait n 1 max 10, captchaExec n 1 max 5; earlier starts not counted',
        !!cw && cw.n === 2 && cw.max === 30 && !!cf && cf.n === 1 && cf.max === 10 && !!cx && cx.n === 1 && cx.max === 5, [cw, cf, cx]);
    want('labels: one object, rafGap and pixiSubmit named', R().labels === R().labels && /not display refresh/.test(String((R().labels as Record<string, string>)['rafGap'])) && /not GPU completion/.test(String((R().labels as Record<string, string>)['pixiSubmit'])));
    return f;
}
/* 115 P22: clientProfiler.gpu (the gpu owner of profiler.js, its histogram from profiler-net.js) alone on a
 * fake clock: off, the ring of 8, unavailable (rows null, never 0), stale (context generation, role timing
 * epoch, a new capture), the age timeout, the window (frames, ms), the drain's seal and late results.
 * null: a root without it. */
interface PGpuReport {
    on: boolean; draining: boolean; epoch: number; sealed: boolean; frames: number; pending: number; available: boolean; reason: string | null;
    partial: boolean; complete: boolean; scopes: Record<string, PNetRow | null>; counters: Record<string, number>; note: string;
}
interface PGpu {
    start(o?: { frames?: number; ms?: number }): void; stop(): void; issue(label: string, gen: number): number; issueId(i: number): number; ended(i: number, id: number): void; result(i: number, ns: number, gen: number, id: number): void;
    drop(i: number, why: string, id?: number): void; dropAll(why: string): void; fail(why: string): void; unavailable(r: string): void; slot(i: number): number; pending(): number; frame(): void; report(): PGpuReport; reset(): void;
}
function profilerGpuFailures(root: string): string[] | null {
    const dir = path.join(root, 'LMexpress', 'engine', 'core', 'world'), A = '        gpu: (function () {';
    const prof = fs.existsSync(path.join(dir, 'profiler.js')) ? fs.readFileSync(path.join(dir, 'profiler.js'), 'utf8').replace(/\r\n/g, '\n') : '';
    const body = between(prof, A, '\n        })(),', true);
    if (!body || !fs.existsSync(path.join(dir, 'profiler-net.js'))) return null;
    const f: string[] = [], clock = { t: 5000 }, perf = { now: () => clock.t };
    const W: Record<string, unknown> = {};
    const net = new Function('window', 'performance', 'document', 'setInterval', 'clearInterval', fs.readFileSync(path.join(dir, 'profiler-net.js'), 'utf8') + '\nreturn window._lmProfilerNet;')(
        W, perf, { hidden: false }, () => 1, () => { }) as PNet;
    const gpu = new Function('window', 'performance', 'return ' + body.slice(A.indexOf('(')).replace(/,$/, '') + ';')(W, perf) as PGpu;
    const P = W['clientProfiler'] = { netOn: false, net, gpuOn: 0, gpu };
    const want = (what: string, c: boolean, got?: unknown): void => { if (!c) f.push(what + (got === undefined ? '' : ': ' + JSON.stringify(got))); };
    const R = (): PGpuReport => gpu.report(), rows = (): (PNetRow | null)[] => ['grid', 'ghost', 'stage'].map((k) => R().scopes[k]!);
    /* one scope: issued, ended and its result (ns) on generation g */
    const scope = (label: string, ns: number, g = 1): number => { const i = gpu.issue(label, g); if (i >= 0) { gpu.ended(i, gpu.issueId(i)); gpu.result(i, ns, g, gpu.issueId(i)); } return i; };
    want('off: issue -1, not on, every row null, not-started, partial and never complete', scope('stage', 1e6) === -1 && !R().on && rows().every((r) => r === null) &&
        R().reason === 'not-started' && !R().available && R().partial === true && R().complete === false && /not the full GPU cost/.test(R().note), R());
    gpu.start();
    want('start: gpuOn 1, epoch 1', P.gpuOn === 1 && R().on && R().epoch === 1, [P.gpuOn, R().epoch]);
    scope('stage', 2.5e6); scope('grid', 4e5);
    const st = R().scopes['stage'], gr = R().scopes['grid'];
    want('a result: stage n 1 mean 2.5 ms, grid 0.4 ms, ghost null; available, no reason, nothing pending', !!st && st.n === 1 && st.mean === 2.5 && !!gr && gr.mean === 0.4 && R().scopes['ghost'] === null &&
        R().available && R().reason === null && R().pending === 0, R());
    const held: number[] = [];
    for (let k = 0; k < 8; k++) { const i = gpu.issue('ghost', 1); gpu.ended(i, gpu.issueId(i)); held.push(i); }
    const ninth = gpu.issue('ghost', 1);
    want('ring: 8 slots issued, the 9th -1 and skippedFull 1, 8 pending', held.every((i) => i >= 0) && new Set(held).size === 8 && ninth === -1 && R().counters['skippedFull'] === 1 && gpu.pending() === 8, [held, ninth, R().counters]);
    /* stale: another context generation, a new role timing capture (net.reset; the next frame moves the epoch) */
    gpu.result(held[0]!, 1e6, 2, gpu.issueId(held[0]!));
    const sGen = R().counters['stale'];
    net.reset(); gpu.result(held[1]!, 1e6, 1, gpu.issueId(held[1]!));
    gpu.frame(); gpu.result(held[2]!, 1e6, 1, gpu.issueId(held[2]!));
    want('stale: another context generation, the role timing epoch moved, before and after the next frame; never counted (ghost null)', sGen === 1 && R().counters['stale'] === 3 && R().scopes['ghost'] === null && R().epoch === 2, [sGen, R().counters, R().epoch]);
    clock.t += 1001; gpu.frame();
    want('a slot older than 1 s: timeout (5), freed', R().counters['timeout'] === 5 && gpu.pending() === 0, R().counters);
    /* unavailable: rows null, never 0; counted once per reason */
    gpu.start();
    gpu.unavailable('no-extension'); gpu.unavailable('no-extension');
    want('unavailable: not available, reason no-extension, rows null, counted once; a new start: epoch 3, counters cleared', !R().available && R().reason === 'no-extension' && rows().every((r) => r === null) &&
        R().counters['unavailable'] === 1 && R().epoch === 3 && R().counters['stale'] === 0, R());
    /* a new capture: a result issued before it is not counted */
    gpu.start();
    const old = gpu.issue('stage', 1), oldId = gpu.issueId(old); gpu.ended(old, oldId); gpu.start(); gpu.result(old, 9e6, 1, oldId);
    want('a result of an earlier capture is not counted', R().scopes['stage'] === null && R().pending === 0, R());
    /* the window: frames, then ms; the drain's seal; late results; never reopened */
    gpu.start({ frames: 3 });
    for (let k = 0; k < 2; k++) gpu.frame();
    const at2 = P.gpuOn;
    const open = gpu.issue('stage', 1); gpu.ended(open, gpu.issueId(open));
    gpu.frame();
    want('frames 3: open after 2 frames, draining at the 3rd (no new issue)', at2 === 1 && P.gpuOn === 2 && R().draining && gpu.issue('stage', 1) === -1, [at2, P.gpuOn]);
    gpu.result(open, 3e6, 1, gpu.issueId(open));
    want('a result while draining counts', !!R().scopes['stage'] && R().scopes['stage']!.n === 1, R().scopes);
    clock.t += 999; gpu.frame(); const drainOn = P.gpuOn;
    clock.t += 1; gpu.frame();
    want('the seal 1 s after the window closed: gpuOn 0, sealed', drainOn === 2 && P.gpuOn === 0 && R().sealed && !R().on && !R().draining, [drainOn, P.gpuOn, R().sealed]);
    gpu.result(0, 1e6, 1, gpu.issueId(0)); gpu.frame();
    want('after the seal: a result is late, not counted; the window stays closed', R().counters['late'] === 1 && R().scopes['stage']!.n === 1 && P.gpuOn === 0 && gpu.issue('stage', 1) === -1, R().counters);
    gpu.start({ ms: 100 }); clock.t += 99; gpu.frame(); const msOn = P.gpuOn; clock.t += 1; gpu.frame();
    want('ms 100: open at 99 ms, draining at 100', msOn === 1 && P.gpuOn === 2, [msOn, P.gpuOn]);
    gpu.start({ frames: 0 }); gpu.frame();
    want('frames 0 is clamped to 1', P.gpuOn === 2 && R().frames === 1, [P.gpuOn, R().frames]);
    /* drops and fails of the render side; reset */
    gpu.start();
    const a = gpu.issue('grid', 1), b = gpu.issue('ghost', 1); gpu.ended(a, gpu.issueId(a));
    gpu.drop(a, 'disjoint'); gpu.drop(a, 'disjoint'); gpu.dropAll('lost'); gpu.fail('foreignActive');
    want('drops: once per slot (disjoint 1, lost 1), foreignActive 1, nothing pending', R().counters['disjoint'] === 1 && R().counters['lost'] === 1 && R().counters['foreignActive'] === 1 && gpu.slot(b) === 0 && gpu.pending() === 0, R().counters);
    gpu.reset();
    want('reset: off, rows null, counters 0', P.gpuOn === 0 && rows().every((r) => r === null) && Object.values(R().counters).every((n) => n === 0), R());
    return f;
}
/* #225: a fresh clientProfiler.net (profiler-net.js) on a fake clock for one regression check: W (window), the
 * clock, the page's hidden flag, the probe timers it set (setInterval / clearInterval), the player in control
 * (lmActiveUnit(true)) and the lmCounters stand-in (its textureUploads; total() when given). null: no file. */
interface NetEnv {
    net: PNet; W: Record<string, unknown>; clock: { t: number }; doc: { hidden: boolean }; P: { netOn: boolean; net: PNet };
    probes: (() => void)[]; cleared: number; act: { v: { target: PNetSrc; sock: unknown; gen: number; lifeGen: number; focus: number } | null }; tex: { n: number; total: number | null };
    /* the performance object the role timing reads (a check may add getEntriesByType) */
    perf: { now(): number; getEntriesByType?: (t: string) => { name: string; startTime: number }[] };
}
function netEnv(root: string): NetEnv | null {
    const file = path.join(root, 'LMexpress', 'engine', 'core', 'world', 'profiler-net.js');
    if (!fs.existsSync(file)) return null;
    const clock = { t: 1000 }, doc = { hidden: false }, tex: NetEnv['tex'] = { n: 0, total: null }, act: NetEnv['act'] = { v: null };
    const cnt = { snapshot: (): object => ({ textureUploads: tex.n }), total: undefined as undefined | (() => object) };
    const W: Record<string, unknown> = { legendmod: { _connectSeq: 1, serverType: 'agario' }, multiboxPlayerEnabled: 0, lmCounters: cnt, lmMbPlayers: { focusSeq: 0 } };
    const perf: NetEnv['perf'] = { now: () => clock.t };
    const env = { W, clock, doc, tex, act, perf, probes: [] as (() => void)[], cleared: 0 } as unknown as NetEnv;
    Object.defineProperty(cnt, 'total', { get: () => tex.total === null ? undefined : (): object => ({ textureUploads: tex.total }) });
    const net = new Function('window', 'performance', 'document', 'setInterval', 'clearInterval', 'lmActiveUnit', fs.readFileSync(file, 'utf8') + '\nreturn window._lmProfilerNet;')(
        W, perf, doc, (fn: () => void) => { env.probes.push(fn); return env.probes.length; }, () => { env.cleared++; }, () => act.v) as PNet;
    env.net = net;
    env.P = W['clientProfiler'] = { netOn: false, net } as NetEnv['P'];
    return env;
}
/* #225: the whole clientProfiler (profiler.js) over netEnv's role timing: its counters, the developer mode's switch
 * (dms.showDevConsole, read by isEnabled), no HUD (document.body null). null: a root without it. */
interface ProfEnv extends NetEnv {
    CP: { net: PNet; netOn: boolean; gpuOn: number; enabled: boolean; isEnabled(): boolean; sync(): void; recordFrame(ms: number): void; recordPacket(ms: number): void; recordLeaderboard(ms: number): void;
        recordWebGL(ms: number): void; printReport(): void; stats: Record<string, number | string | null>; windowN: Record<string, number>; gpu: PGpu;
        counters: { inc(n: string, k?: number): void; snapshot(): Record<string, number>; snapshotAndReset(): Record<string, number>; total(): Record<string, number> } } & Record<string, unknown>;
    dms: { showDevConsole: boolean; fpsLimit: number };
    logs: unknown[][];
}
function profEnv(root: string): ProfEnv | null {
    const E = netEnv(root), file = path.join(root, 'LMexpress', 'engine', 'core', 'world', 'profiler.js');
    if (!E || !fs.existsSync(file)) return null;
    const W = E.W, dms = { showDevConsole: false, fpsLimit: 0 }, logs: unknown[][] = [];
    Object.assign(W, { addEventListener(): void { }, top: W, self: W });
    Object.assign(E.doc, { body: null });
    const con = { log: (...a: unknown[]): void => { logs.push(a); }, table: (...a: unknown[]): void => { logs.push(a); }, group(): void { }, groupEnd(): void { }, error(): void { }, warn(): void { } };
    new Function('window', 'performance', 'document', 'navigator', 'defaultmapsettings', 'lmT', 'console', fs.readFileSync(file, 'utf8'))(W, { now: () => E.clock.t }, E.doc, undefined, dms, (k: string) => k, con);
    return Object.assign(E, { CP: W['clientProfiler'] as ProfEnv['CP'], dms, logs });
}
/* #225 PROF-01..12 and the capture contract, one deterministic check each on the generated JS (fake clocks,
 * no browser): [id, failures] (null: this root does not have the owner) */
function profiler225Failures(root: string): [string, string[] | null][] {
    const out: [string, string[] | null][] = [];
    const check = (id: string, run: (want: (what: string, c: boolean, got?: unknown) => void) => boolean): void => {
        const f: string[] = [];
        let has = true;
        try { has = run((what, c, got) => { if (!c) f.push(what + (got === undefined ? '' : ': ' + JSON.stringify(got))); }); } catch (e) { f.push('threw: ' + (e instanceof Error ? e.message : String(e))); }
        out.push([id, has ? f : null]);
    };
    /* PROF-03: the long tail of a histogram (95 x 800 ms, 5 x 15 000 ms: the old last bucket from ~551 ms gave
     * p50 = p95 = 15 000), invalid samples (NaN, negative, Infinity) counted apart and never stored as 0,
     * the overflow bucket, an integer metric's percentile, the units */
    check('PROF-03 histogram long tail, invalid samples, overflow and units', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net } = E, R = (): PNetReport => net.report();
        net.start();
        for (let k = 0; k < 95; k++) net.tickRun(800);
        for (let k = 0; k < 5; k++) net.tickRun(15000);
        const r = R()['tickRun'] as PNetRow & { p95: number; p99: number };
        want('p50 and p95 800 (the true values), p99 and max 15000, mean 1510', !!r && r.n === 100 && r.p50 === 800 && r.p95 === 800 && r.p99 === 15000 && r.max === 15000 && r.mean === 1510, r);
        net.tickRun(NaN); net.tickRun(-1); net.tickRun(Infinity);
        const r2 = R()['tickRun'] as PNetRow, inv = R()['invalid'] as Record<string, number>;
        want('NaN, -1 and Infinity: 3 invalid samples of tickRun, none stored (n 100, max 15000)', !!inv && inv['tickRun'] === 3 && r2.n === 100 && r2.max === 15000, [inv, r2]);
        net.tickEntry(NaN);
        want('a metric with only invalid samples: its row null (never 0), invalid 1', R()['tickEntry'] === null && (R()['invalid'] as Record<string, number>)['tickEntry'] === 1, [R()['tickEntry'], R()['invalid']]);
        net.tickRun(200000);
        const r3 = R()['tickRun'] as PNetRow & { over?: number };
        want('a sample past the overflow bucket\'s start: over 1, max 200000', r3.over === 1 && r3.max === 200000, r3);
        for (const d of [3, 3, 3, 5, 9]) net.tileQSlice(d, 1, 0);
        const q = R()['tileQDepth'] as PNetRow & { p95: number };
        want('tileQDepth (messages): p50 3, p95 9, exact integers', !!q && q.p50 === 3 && q.p95 === 9, q);
        const u = R()['units'] as Record<string, string>, h = R()['histogram'] as Record<string, unknown>;
        want('units: ms by default, tileQDepth messages, outBuffered KiB; histogram 8 buckets per octave', !!u && u['default'] === 'ms' && /messages/.test(u['tileQDepth']!) && u['outBuffered'] === 'KiB' && !!h && h['bucketsPerOctave'] === 8, [u, h]);
        /* a value at a bucket's edge: the percentile is a sample, never above the max */
        net.reset();
        for (const v of [0, 0.004, 0.01, 1, 1.0905, 2]) net.tickEntry(v);
        const e = R()['tickEntry'] as PNetRow & { p95: number };
        want('small values: p50 0.01 (a sample), p95 = max 2', !!e && e.p50 === 0.01 && e.p95 === 2 && e.max === 2, e);
        return true;
    });
    /* PROF-01: the committed-aim token revalidated when its source sends, with no input in between (the audit:
     * an input expired across a focus change was timed 1991 ms with no discard); the legacy inputToSend and the
     * Practice input held to the same rules */
    check('PROF-01 input token revalidated at the send (age, focus, socket, generation, life), inputToSend and Practice', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, act } = E, R = (): PNetReport => net.report(), mb = E.W['lmMbPlayers'] as { focusSeq: number };
        const sock = { readyState: 1 }, me: PNetSrc = { player: true, number: 2, connectionGeneration: 3, socket: sock, _lmLife: 1 };
        net.start();
        const by = (): Record<string, number> => R()['aimDiscardedBy'] as Record<string, number>;
        const inp = (): void => { net.input({ timeStamp: clock.t }, clock.t); };
        act.v = { target: me, sock, gen: 3, lifeGen: 1, focus: 0 };
        inp(); mb.focusSeq = 1; clock.t += 1991; net.aim(me, 1);
        want('an input before a focus switch, sent 1991 ms later with no input between: discarded (focus), not timed', !R()['inputToCommittedAim'] && R()['aimDiscarded'] === 1 && !!by() && by()['focus'] === 1, [R()['inputToCommittedAim'], by()]);
        act.v.focus = 1;
        inp(); clock.t += 1001; net.aim(me, 1);
        want('a token older than 1000 ms at the send: discarded (age)', !R()['inputToCommittedAim'] && by()['age'] === 1, by());
        inp(); clock.t += 30; net.aim(me, 1);
        const ok1 = R()['inputToCommittedAim'] as PNetRow | null;
        want('a valid token: timed (30)', !!ok1 && ok1.n === 1 && ok1.max === 30, ok1);
        for (const [k, set, back] of [['socket', (): void => { me.socket = { readyState: 1 }; }, (): void => { me.socket = sock; }], ['generation', (): void => { me.connectionGeneration = 4; }, (): void => { me.connectionGeneration = 3; }],
            ['life', (): void => { me._lmLife = 2; }, (): void => { me._lmLife = 1; }]] as [string, () => void, () => void][]) {
            inp(); clock.t += 5; set(); net.aim(me, 1); back();
            want('a ' + k + ' change before the send: discarded (' + k + ')', by()[k] === 1, by());
        }
        /* the legacy inputToSend (P1's cursor timer): the same age and focus window */
        net.reset();
        inp(); mb.focusSeq = 2; clock.t += 20; net.sent(true);
        const focusDrop = R()['inputToSendDiscarded'];
        inp(); clock.t += 1500; net.sent(true);
        const ageDrop = R()['inputToSendDiscarded'];
        inp(); clock.t += 25; net.sent(true);
        const its = R()['inputToSend'] as PNetRow | null;
        want('inputToSend: an input before a focus switch and one 1500 ms old discarded (2), a fresh one timed 25', focusDrop === 1 && ageDrop === 2 && !!its && its.n === 1 && its.max === 25, [focusDrop, ageDrop, its]);
        /* Practice: the input's applied world only from its source and stand-in socket, within the window */
        net.reset();
        const prS = { readyState: 1, _lmPractice: true }, lm = E.W['legendmod'] as PNetSrc, prS2 = { readyState: 1, _lmPractice: true };
        lm.socket = prS;
        act.v = { target: lm, sock: prS, gen: 1, lifeGen: 0, focus: 2 };
        inp(); clock.t += 5; net.aim(lm, 1); clock.t += 10; lm.socket = prS2; net.commit(lm); lm.socket = prS;
        const d1 = R()['practiceInputDiscarded'];
        inp(); clock.t += 5; net.aim(lm, 1); clock.t += 1200; net.commit(lm);
        const d2 = R()['practiceInputDiscarded'];
        inp(); clock.t += 5; net.aim(lm, 1); clock.t += 20; net.commit(lm);
        const pra = R()['practiceInputToApply'] as PNetRow | null;
        want('Practice: a world on another stand-in socket and one 1205 ms later discarded, the right one timed 25', d1 === 1 && d2 === 2 && !!pra && pra.n === 1 && pra.max === 25, [d1, d2, pra]);
        lm.socket = null;
        return true;
    });
    /* PROF-02: an accepted main world is timed to the first PixiJS submission only in its own connection (the
     * audit: 100 ms across a generation change); the newest of several is timed, the others coalesced */
    check('PROF-02 commit-to-submit: connection identity, coalescing, hidden page', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock } = E, R = (): PNetReport => net.report(), main = E.W['legendmod'] as PNetSrc;
        const sockA = { readyState: 1 };
        main.socket = sockA; main._connectSeq = 1;
        net.start();
        const accept = (): void => { const t = net.receive(main); net.commit(main); net.packet(main, t, null); };
        accept(); main._connectSeq = 2; clock.t += 100; net.rafSubmit(20000, clock.t);
        want('a world of generation 1 and a submission in generation 2: not timed, invalidated 1', !R()['applyToSubmit'] && R()['applyToSubmitInvalidated'] === 1, [R()['applyToSubmit'], R()['applyToSubmitInvalidated']]);
        accept(); main.socket = { readyState: 1 }; clock.t += 50; net.rafSubmit(20010, clock.t); main.socket = sockA;
        accept(); main._lmLife = 1; clock.t += 50; net.rafSubmit(20020, clock.t); main._lmLife = 0;
        want('another socket or life before the submission: not timed (invalidated 3)', !R()['applyToSubmit'] && R()['applyToSubmitInvalidated'] === 3, R()['applyToSubmitInvalidated']);
        accept(); clock.t += 10; accept(); clock.t += 10; accept(); const tLast = clock.t; clock.t += 4; net.rafSubmit(20030, clock.t);
        const a = R()['applyToSubmit'] as PNetRow | null;
        want('three worlds, one submission: one sample from the newest (4), 2 coalesced', !!a && a.n === 1 && a.max === 4 && R()['applyCoalesced'] === 2 && clock.t - tLast === 4, [a, R()['applyCoalesced']]);
        accept(); net.rafSubmit(20040, -1); clock.t += 3; net.rafSubmit(20050, clock.t);
        want('a Canvas frame (no PixiJS present) does not end it: the next submission times it (3)', (R()['applyToSubmit'] as PNetRow).n === 2 && (R()['applyToSubmit'] as PNetRow).max === 4, R()['applyToSubmit']);
        accept(); net.rafBreak(); clock.t += 2; net.rafSubmit(20060, clock.t);
        want('a world before a hidden page: not timed (invalidated 4)', (R()['applyToSubmit'] as PNetRow).n === 2 && R()['applyToSubmitInvalidated'] === 4, [R()['applyToSubmit'], R()['applyToSubmitInvalidated']]);
        main.socket = null;
        return true;
    });
    /* PROF-06: a stopped capture's report is frozen (the audit: duration 110 -> 5110 ms and 0 -> 7 uploads after the
     * stop); lmCounters' resets do not lose uploads; the developer mode's switch never replaces a capture made by
     * hand, running or stopped; the loop probe's baseline starts again at a reset */
    check('PROF-06 frozen stopped capture, counter resets, manual and automatic ownership, probe baseline', (want) => {
        const E = profEnv(root);
        if (!E) return false;
        const { CP, clock, dms } = E, net = CP.net, R = (): PNetReport => net.report();
        net.start(); clock.t += 50; CP.counters.inc('textureUploads', 3); clock.t += 60; net.stop();
        const a = [R()['sinceMs'], R()['textureUploads'], R()['state']];
        clock.t += 5000; CP.counters.inc('textureUploads', 7);
        const b = [R()['sinceMs'], R()['textureUploads'], R()['state']];
        want('stopped: duration 110 and 3 uploads, the same 5 s and 7 uploads later', a.join() === '110,3,stopped' && b.join() === a.join(), [a, b]);
        const ep = net.epoch;
        dms.showDevConsole = true; for (let k = 0; k < 3; k++) CP.recordFrame(1);
        want('the developer mode switched on (sync at each frame) leaves the stopped report: same epoch, off, same duration', net.epoch === ep && !CP.netOn && R()['sinceMs'] === 110 && R()['manual'] === true, [net.epoch, ep, CP.netOn, R()['sinceMs']]);
        dms.showDevConsole = false; CP.recordFrame(1);
        net.start(); const ep2 = net.epoch;
        dms.showDevConsole = true; CP.recordFrame(1); dms.showDevConsole = false; CP.recordFrame(1);
        want('a capture by hand: the developer mode on and off neither resets nor stops it', CP.netOn && net.epoch === ep2, [CP.netOn, net.epoch, ep2]);
        CP.counters.inc('textureUploads', 4); CP.counters.snapshotAndReset(); CP.counters.inc('textureUploads', 2);
        want('a counters reset during the capture: textureUploads 6 (total() keeps the reset ones; snapshot 2)', R()['textureUploads'] === 6 && CP.counters.total()['textureUploads'] === 16 && CP.counters.snapshot()['textureUploads'] === 2,
            [R()['textureUploads'], CP.counters.total()['textureUploads']]);
        net.stop(); net.reset();
        want('a reset while stopped: no capture (duration and uploads null, idle)', R()['sinceMs'] === null && R()['textureUploads'] === null && R()['state'] === 'idle', [R()['sinceMs'], R()['state']]);
        dms.showDevConsole = true; CP.recordFrame(1);
        want('after that reset the developer mode starts its own capture', CP.netOn && R()['state'] === 'capturing' && R()['manual'] === false, [CP.netOn, R()['state']]);
        dms.showDevConsole = false; CP.recordFrame(1);
        /* the probe: 300 ms after the start a reset; the next tick 50 ms later is no 300 ms lag */
        net.start(); const probe = E.probes[E.probes.length - 1]!;
        clock.t += 300; net.reset(); clock.t += 50; probe();
        const lag = R()['loopLag'] as PNetRow | null;
        want('loop probe after a reset: lag 0 from the reset, not 300', !!lag && lag.n === 1 && lag.max === 0, lag);
        net.stop();
        return true;
    });
    /* PROF-08: the world frame step's phases are timed for a capture started by hand with the HUD and the
     * developer mode off (they were gated on isEnabled() only) */
    check('PROF-08 frame step phases with a manual capture, HUD off', (want) => {
        const E = profEnv(root), fsFile = path.join(root, 'LMexpress', 'engine', 'core', 'world', 'frame-step.js');
        if (!E || !fs.existsSync(fsFile)) return false;
        const { CP, W } = E;
        W['legendmod'] = Object.assign(W['legendmod'] as object, { viewX: 0, viewY: 0, getCursorPosition(): void { }, sortCells(): void { }, compareCells(): void { } });
        const step = new Function('window', 'performance', 'defaultmapsettings', 'lmMbFrameHide', 'lmDlSync', fs.readFileSync(fsFile, 'utf8') + '\nreturn lmWorldFrameStep;')(
            W, { now: () => E.clock.t }, E.dms, () => { }, () => { }) as (now: number, cells: unknown[], view: object, nick: string | null) => void;
        const view = { camX: 0, camY: 0, scale: 1, canvasWidth: 800, canvasHeight: 600, setView(): void { } };
        step(1000, [], view, null);
        const off = CP.net.report().phases['move'];
        CP.net.start();
        step(1016, [], view, null);
        const ph = CP.net.report().phases['move'], st = CP.net.report()['step'] as PNetRow | null;
        want('HUD and developer mode off: no phase before the capture; with net.start() by hand, move and step timed once', !CP.isEnabled() && !off && !!ph && ph.n === 1 && !!st && st.n === 1, [off, ph, st]);
        CP.net.stop();
        return true;
    });
    /* PROF-09: the RAF rows keep the configured refresh across a break; a visible 600 ms gap is a foreground stall
     * with its duration (the audit: only a discontinuity, no interval, 144 Hz cleared), apart from hidden and clock
     * breaks; FPS-limit skips, Replay holds and failed frames counted apart; the steady cadence stays clean */
    check('PROF-09 RAF stalls, breaks by kind, kept refresh, skips and failures apart', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, doc } = E, R = (): PNetReport => net.report();
        net.start(); net.setExpectedRafHz(144);
        let ts = 10000;
        const frame = (dt: number): void => { ts += dt; clock.t = ts + 0.2; net.rafOut(net.rafIn(ts, 0), false); };
        for (let k = 0; k < 10; k++) frame(1000 / 144);
        const g0 = (R()['rafGap'] as PNetRow).n;
        frame(600);
        const st = R()['rafStall'] as PNetRow | null, br = R()['rafBreaks'] as Record<string, number>;
        want('a visible 600 ms gap: rafStall n 1 max 600, stall break 1, no rafGap sample, 144 Hz kept', !!st && st.n === 1 && st.max === 600 && !!br && br['stall'] === 1 && (R()['rafGap'] as PNetRow).n === g0 && R()['expectedRafHz'] === 144, [st, br, g0, R()['expectedRafHz']]);
        frame(1000 / 144); frame(1000 / 144);
        want('the cadence goes on after the stall (the stalled frame is the new baseline: rafGap +2)', (R()['rafGap'] as PNetRow).n === g0 + 2 && (R()['rafGap'] as PNetRow).max < 8, R()['rafGap']);
        frame(-20); doc.hidden = true; frame(7); doc.hidden = false; net.rafBreak();
        const b2 = R()['rafBreaks'] as Record<string, number>;
        want('a backwards time is a clock break, a hidden frame and rafBreak visibility breaks; rafDiscontinuity the total; no stall', b2['clock'] === 1 && b2['visibility'] === 2 && b2['stall'] === 1 && R()['rafDiscontinuity'] === 4 && (R()['rafStall'] as PNetRow).n === 1, [b2, R()['rafDiscontinuity']]);
        const t0 = net.rafIn(ts + 7, 60); net.rafOut(t0, 1); net.rafOut(net.rafIn(ts + 14, 0), 2); net.rafOut(net.rafIn(ts + 21, 0), true); net.rafFail();
        want('skips: 1 FPS limit, 1 Replay hold, 3 in all; 1 failed frame', R()['rafLimited'] === 1 && R()['rafHeld'] === 1 && R()['rafSkipped'] === 3 && R()['rafFailed'] === 1, [R()['rafLimited'], R()['rafHeld'], R()['rafSkipped'], R()['rafFailed']]);
        net.reset();
        want('a reset clears the breaks, stalls and skips', (R()['rafBreaks'] as Record<string, number>)['stall'] === 0 && !R()['rafStall'] && R()['rafHeld'] === 0, R()['rafBreaks']);
        return true;
    });
    /* PROF-11: the 50 ms loop probe: a hidden page's throttled ticks are interruptions, not loop lag; the first tick
     * after the page is shown again (or after a visibility change) only starts the baseline */
    check('PROF-11 loop probe: hidden ticks and transitions are interruptions, not lag', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, doc } = E, R = (): PNetReport => net.report();
        net.start();
        const probe = E.probes[E.probes.length - 1]!;
        clock.t += 50; probe();
        doc.hidden = true; clock.t += 1000; probe(); clock.t += 1000; probe(); doc.hidden = false;
        clock.t += 900; probe(); clock.t += 52; probe();
        net.rafBreak(); clock.t += 400; probe(); clock.t += 51; probe();
        const lag = R()['loopLag'] as PNetRow | null;
        want('loopLag: 0, 2 and 1 (n 3, max 2); 2 hidden ticks interrupted; the shown and visibility-change ticks only set the baseline', !!lag && lag.n === 3 && lag.max === 2 && R()['loopInterrupted'] === 2, [lag, R()['loopInterrupted']]);
        net.stop();
        want('stop clears the probe timer', E.cleared === 1, E.cleared);
        return true;
    });
    /* PROF-04: a GPU result is credited only to the issue it was made for (the audit: a 9 ms Stage result of a slot
     * freed by its timeout was credited to the Grid query that reused the slot); an invalid duration is never a
     * sample. The owner alone, then the renderer's real query path (render-pixi-gl.js) on a mocked WebGL2 context. */
    check('PROF-04 GPU slot reuse: issue identity at the owner and through the renderer (mocked WebGL2), invalid durations, context loss', (want) => {
        const E = profEnv(root), glFile = path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-gl.js');
        if (!E || !fs.existsSync(glFile)) return false;
        const { CP, clock } = E, g = CP.gpu as PGpu & { issueId(i: number): number; result(i: number, ns: number, gen: number, id?: number): void; ended(i: number, id?: number): void };
        const R = (): PGpuReport => g.report();
        g.start();
        const i = g.issue('stage', 1), idOld = g.issueId(i); g.ended(i, idOld);
        clock.t += 1001; g.frame();
        const j = g.issue('grid', 1), idNew = g.issueId(j); g.ended(j, idNew);
        g.result(i, 9e6, 1, idOld);
        want('the slot freed by its timeout and issued again (same index): the old 9 ms Stage result is stale, Grid and Stage empty', j === i && idNew !== idOld && R().scopes['grid'] === null && R().scopes['stage'] === null && R().counters['stale'] === 1, [i, j, R().scopes, R().counters]);
        g.result(j, 2e6, 1, idNew);
        want('the new issue\'s own result: Grid 2 ms', !!R().scopes['grid'] && R().scopes['grid']!.max === 2, R().scopes);
        const k = g.issue('ghost', 1); g.ended(k, g.issueId(k)); g.result(k, NaN, 1, g.issueId(k));
        const k2 = g.issue('ghost', 1); g.ended(k2, g.issueId(k2)); g.result(k2, -5, 1, g.issueId(k2));
        want('NaN and negative durations: invalid 2, no Ghost sample', R().counters['invalid'] === 2 && R().scopes['ghost'] === null, R().counters);
        /* the renderer: its real _lmTimerBegin / End / Poll over a mocked WebGL2 context with the timer extension */
        g.reset();
        const ext = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };
        interface MQ { id: number; avail: boolean; ns: number; begun: number }
        const qs: MQ[] = [], deleted: MQ[] = [];
        let active: MQ | null = null, lost = false;
        const gl = {
            QUERY_RESULT_AVAILABLE: 0x8867, QUERY_RESULT: 0x8866, CURRENT_QUERY: 0x8865,
            isContextLost: (): boolean => lost, getExtension: (n: string): object | null => n === 'EXT_disjoint_timer_query_webgl2' ? ext : null,
            getQuery: (): MQ | null => active, createQuery: (): MQ => { const q = { id: qs.length, avail: false, ns: 0, begun: 0 }; qs.push(q); return q; },
            beginQuery: (_t: number, q: MQ): void => { active = q; q.begun++; q.avail = false; }, endQuery: (): void => { active = null; },
            getParameter: (): boolean => false, getQueryParameter: (q: MQ, p: number): boolean | number => p === 0x8867 ? q.avail : q.ns, deleteQuery: (q: MQ): void => { deleted.push(q); }
        };
        const sb: Record<string, unknown> = { drawRender: {}, clientProfiler: CP, _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2)) };
        sb['window'] = sb;
        vm.createContext(sb);
        vm.runInContext(fs.readFileSync(glFile, 'utf8'), sb, { filename: 'render-pixi-gl.js' });
        const D = sb['drawRender'] as { _lmTimerBegin(P: object, l: string): number; _lmTimerEnd(P: object, i: number): void; _lmPixiBackendOf(): string; _lmGlGen: number };
        D._lmPixiBackendOf = (): string => 'webgl'; D._lmGlGen = 1;
        const P1: Record<string, unknown> = { gl, frameN: 1, lost: false }, P2: Record<string, unknown> = { gl, frameN: 1, lost: false };
        const scope = (P: Record<string, unknown>, l: string): number => { const n = D._lmTimerBegin(P, l); if (n >= 0) D._lmTimerEnd(P, n); return n; };
        g.start();
        const s1 = scope(P1, 'stage'); g.frame();
        clock.t += 1001; g.frame();
        /* the old Stage query's result arrives after its slot timed out; one renderer: its next poll lets the slot go */
        qs[0]!.avail = true; qs[0]!.ns = 9e6;
        P1['frameN'] = 2; const s2 = scope(P1, 'grid');
        P1['frameN'] = 3; qs[0]!.avail = true; qs[0]!.ns = 2e6; D._lmTimerBegin(P1, 'ghost');
        want('one renderer state: the slot reused (its one query restarted for Grid, then Ghost), Grid gets its own 2 ms, Stage none', s1 === 0 && s2 === 0 && qs.length === 1 && qs[0]!.begun === 3 && !!R().scopes['grid'] && R().scopes['grid']!.max === 2 && R().scopes['stage'] === null, [s1, s2, qs.map((q) => q.begun), R().scopes]);
        /* two renderer states (a restart): P1 still owns a pending Stage query of slot 0 when P2's Grid reuses the slot */
        g.reset(); g.start();
        const a = scope(P1, 'stage'); clock.t += 1001; g.frame();
        const b = scope(P2, 'grid');
        const qOld = qs.find((q) => q.begun > 0 && (P1['timerQ'] as { q: MQ[] }).q[a] === q)!;
        qOld.avail = true; qOld.ns = 9e6;
        P1['frameN'] = 9; D._lmTimerBegin(P1, 'ghost');
        want('two renderer states: P1\'s late 9 ms Stage result is never credited to P2\'s Grid in the reused slot', a === 0 && b === 0 && R().scopes['grid'] === null && R().scopes['stage'] === null, [a, b, R().scopes]);
        /* a lost context: P2's queries forgotten (lost), nothing deleted on the dead context */
        lost = true; const nDel = deleted.length; P2['frameN'] = 5; D._lmTimerBegin(P2, 'stage');
        want('context loss: the pending slot dropped (lost), no query deleted, no throw', R().counters['lost']! >= 1 && deleted.length === nDel && !P2['timerQ'], [R().counters, deleted.length]);
        lost = false; g.reset();
        return true;
    });
    /* PROF-05: the GPU capture's window and drain end by elapsed time also with no frame (the audit: a 100 ms capture
     * still on after 2 s without frames, a stopped one still draining 2 s later); one one-shot timer at a time, none
     * left after the seal or a reset; the report tells unavailable, no samples and sealed apart */
    check('PROF-05 GPU capture bounded by time without frames, one timer, result status', (want) => {
        const E = profEnv(root);
        if (!E) return false;
        const { CP, clock, W } = E, g = CP.gpu, R = (): PGpuReport & { status: string; samples: number } => g.report() as PGpuReport & { status: string; samples: number };
        g.start({ ms: 100 }); clock.t += 2000;
        const s1 = [R().status, CP.gpuOn];
        g.start(); g.stop(); clock.t += 2000;
        const s2 = [R().status, CP.gpuOn];
        want('no frames: a 100 ms window 2 s later and a stopped capture 2 s later are both sealed (no-samples), gpuOn 0', s1.join() === 'no-samples,0' && s2.join() === 'no-samples,0', [s1, s2]);
        /* the timers (window.setTimeout present): one pending at a time; the window's end, then the seal */
        const tm = new Map<number, () => void>();
        let nextId = 1;
        W['setTimeout'] = (fn: () => void): number => { tm.set(nextId, fn); return nextId++; };
        W['clearTimeout'] = (id: number): void => { tm.delete(id); };
        const fire = (): void => { const [id, fn] = [...tm.entries()][0]!; tm.delete(id); fn(); };
        g.start({ ms: 100 });
        const n1 = tm.size; clock.t += 100; fire();
        const st1 = [CP.gpuOn, tm.size]; clock.t += 1000; fire();
        want('timers: one at the start; at the window\'s end draining with one seal timer; at the seal off with none', n1 === 1 && st1.join() === '2,1' && CP.gpuOn === 0 && tm.size === 0 && R().sealed, [n1, st1, CP.gpuOn, tm.size]);
        g.start(); g.reset();
        want('a reset clears its timer', tm.size === 0, tm.size);
        g.start(); g.unavailable('no-extension'); g.stop(); clock.t += 1000; fire();
        const un = R().status;
        g.start(); const q = g.issue('stage', 1) as number; (g as PGpu & { ended(i: number, id: number): void }).ended(q, (g as unknown as { issueId(i: number): number }).issueId(q));
        (g as unknown as { result(i: number, ns: number, gen: number, id: number): void }).result(q, 1e6, 1, (g as unknown as { issueId(i: number): number }).issueId(q));
        g.stop(); clock.t += 1000; fire();
        want('status: unavailable (no-extension, no sample), sealed with 1 sample, not-started after a reset', un === 'unavailable' && R().status === 'sealed' && R().samples === 1 && (g.reset(), R().status === 'not-started'), [un, R().status, R().samples]);
        delete W['setTimeout']; delete W['clearTimeout'];
        return true;
    });
    /* PROF-07: the legacy CPU row is Render CPU Occupancy (frame CPU over the interval since the last recorded
     * frame), with no sample at the first frame or across a gap (the audit: ~0.1 % for a 10 ms frame after a
     * pause); its label says it is not the total CPU load */
    check('PROF-07 Render CPU Occupancy: no sample across a pause, named for what it is', (want) => {
        const E = profEnv(root);
        if (!E) return false;
        const { CP, clock } = E, hn = (c: string): number => (CP['_history'] as Record<string, { n: number }>)[c]!.n;
        CP.enabled = true;
        CP.recordFrame(10); clock.t += 10000; CP.recordFrame(10);
        const afterPause = [hn('cpu'), CP.stats['cpuPct']];
        (CP['_refreshAvgs'] as () => void).call(CP);
        const n0 = hn('cpu');
        clock.t += 16; CP.recordFrame(8);
        (CP['_refreshAvgs'] as () => void).call(CP);
        want('first frame and the frame after a 10 s pause: no sample; then 8 ms in 16 ms: 50 %', n0 === 0 && CP.stats['cpuPct'] === 50 && hn('cpu') === 1 && CP.stats['cpuAvgPct'] === '50.0', [afterPause, n0, CP.stats['cpuPct'], CP.stats['cpuAvgPct']]);
        E.logs.length = 0; CP.printReport();
        const table = E.logs.find((l) => l.length === 1 && typeof l[0] === 'object' && l[0] !== null && !Array.isArray(l[0])) as [Record<string, Record<string, unknown>>] | undefined;
        const keys = table ? Object.keys(table[0]) : [];
        want('printReport: the row is Render CPU Occupancy (not Main Thread CPU Load) and says it is not the total CPU load', keys.some((k) => /Render CPU Occupancy/.test(k)) && !keys.some((k) => /Main Thread CPU Load/.test(k)) &&
            /not the total CPU load/.test(String(table![0][keys.find((k) => /Render CPU/.test(k))!]!['of mean frame'])), keys);
        return true;
    });
    /* PROF-10: the legacy rows' mean, min and max over one window (the last 120 samples) with its n, null / '-'
     * without a sample (the audit: a 1500 ms first sample left min at the 999 sentinel; means over 120 against
     * lifetime min / max), a clean restart when the profiler is switched on again, and no per-packet or
     * per-update row divided by the frame mean */
    check('PROF-10 legacy windows: one window per row, unsampled null, clean restart, no cross-window shares', (want) => {
        const E = profEnv(root);
        if (!E) return false;
        const { CP, clock } = E, S = CP.stats, ref = (): void => { (CP['_refreshAvgs'] as () => void).call(CP); }, hn = (c: string): number => (CP['_history'] as Record<string, { n: number }>)[c]!.n;
        CP.enabled = true;
        CP.recordFrame(1500); ref();
        const first = [S['frameMinMs'], S['frameMaxMs'], hn('frame')];
        want('a 1500 ms first sample: min = max = 1500, n 1 (no 999 sentinel)', first.join() === '1500,1500,1', first);
        for (let k = 0; k < 130; k++) { clock.t += 16; CP.recordFrame(5); }
        ref();
        want('130 more frames of 5 ms: the window of 120 has mean 5, min 5, max 5 (the 1500 ms left it), n 120', S['frameAvgMs'] === '5.00' && S['frameMinMs'] === 5 && S['frameMaxMs'] === 5 && hn('frame') === 120, [S['frameAvgMs'], S['frameMinMs'], S['frameMaxMs'], hn('frame')]);
        want('a row without a sample: min and max null, mean -', S['webglMinMs'] === null && S['webglMaxMs'] === null && S['webglAvgMs'] === '-', [S['webglMinMs'], S['webglAvgMs']]);
        CP.recordPacket(3); CP.recordLeaderboard(2);
        E.logs.length = 0; CP.printReport();
        const table = E.logs.find((l) => l.length === 1 && typeof l[0] === 'object' && l[0] !== null && !Array.isArray(l[0])) as [Record<string, Record<string, unknown>>] | undefined;
        const rowOf = (re: RegExp): Record<string, unknown> => { const k = table ? Object.keys(table[0]).find((x) => re.test(x)) : undefined; return k ? table![0][k]! : {}; };
        want('packet and leaderboard rows are per packet / per update, never a share of the frame; the WebGL row without samples shows -', rowOf(/Packet/)['of mean frame'] === 'per packet' && rowOf(/Leaderboard/)['of mean frame'] === 'per update' &&
            rowOf(/WebGL2/)['Min'] === '-' && rowOf(/Packet/)['n'] === 1, [rowOf(/Packet/), rowOf(/WebGL2/)]);
        CP.enabled = false; CP.recordFrame(5); CP.enabled = true; CP.recordFrame(7); ref();
        want('switched off and on: the windows start again (frame n 1, max 7, frameCount 1, packet n 0)', hn('frame') === 1 && S['frameMaxMs'] === 7 && S['frameCount'] === 1 && hn('packet') === 0, [hn('frame'), S['frameMaxMs'], S['frameCount']]);
        return true;
    });
    /* PROF-12: a move LMmobile synthesized in a touch / pen handler is timed from that event (its own stamp was
     * the synthetic event's creation: a 0 ms dispatch), counted once by its source; one made with no source event
     * (a deferred aim) has no dispatch sample and is no invalid stamp */
    check('PROF-12 synthesized moves: the source event\'s time and kind, no double counting', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, act } = E, R = (): PNetReport => net.report();
        const sock = { readyState: 1 }, me: PNetSrc = { player: true, number: 2, connectionGeneration: 1, socket: sock, _lmLife: 0 };
        act.v = { target: me, sock, gen: 1, lifeGen: 0, focus: 0 };
        net.start();
        clock.t = 2002; net.input({ timeStamp: 2001.5, isTrusted: false, _lmSrcTs: 1990, _lmSrcKind: 'touch' } as unknown as { timeStamp: number }, 2001);
        const d = R()['inputDispatch'] as PNetRow | null;
        clock.t = 2010; net.aim(me, 1);
        const a = R()['inputToCommittedAim'] as PNetRow | null;
        want('a touch-made move: dispatch 11 from the touch (not 0.5 from the synthetic stamp), its aim 20 from the touch', !!d && d.n === 1 && d.max === 11 && !!a && a.max === 20, [d, a]);
        clock.t = 2020; net.input({ timeStamp: 2019, isTrusted: false } as unknown as { timeStamp: number }, 2019.5);
        clock.t = 2030; net.input({ timeStamp: 2025, isTrusted: false, _lmSrcTs: 2024, _lmSrcKind: 'pen' } as unknown as { timeStamp: number }, 2029);
        clock.t = 2040; net.input({ timeStamp: 2038, isTrusted: true } as unknown as { timeStamp: number }, 2039);
        const src = R()['inputSources'] as Record<string, number>;
        want('sources: mouse 1, touch 1, pen 1, synthetic 1 (no dispatch sample, no invalid stamp): dispatch n 3', !!src && src['mouse'] === 1 && src['touch'] === 1 && src['pen'] === 1 && src['synthetic'] === 1 &&
            (R()['inputDispatch'] as PNetRow).n === 3 && R().problems['invalidInputStamp'] === 0 && (R()['inputHandler'] as PNetRow).n === 4, [src, R()['inputDispatch'], R().problems]);
        /* LMmobile's mouseAt: the source event's time and kind put on the move it dispatches (window.event) */
        const mob = path.join(root, 'LMmobile', 'LMmobile.ts');
        const txt = fs.existsSync(mob) ? fs.readFileSync(mob, 'utf8') : '';
        want('LMmobile mouseAt stamps its move from window.event (touch / pen) and dispatches that one event', /function mouseAt\([^)]*\) \{[\s\S]{0,900}?window\.event[\s\S]{0,600}?_lmSrcTs = src\.timeStamp[\s\S]{0,400}?dispatchEvent\(me\)/.test(txt));
        return true;
    });
    /* #225 3A: frame stability. The foreground RAF and submission intervals keep their stalls (rafGap / submitGap leave them
     * out); 1 % / 0.1 % lows only with enough intervals; budget overruns per refresh class, the FPS cap and the configured
     * refresh, each with its denominator; stalls over 50 / 100 / 250 / 500 ms, the worst, freezes per minute of eligible
     * foreground time (a hidden page is not eligible); skips, holds, failures and Canvas frames apart from submissions; and
     * each callback's exclusive scopes add up to its CPU, the unattributed rest explicit */
    check('3A frame stability: intervals with stalls, lows and coverage, budgets per class, stalls per minute, outcomes, exclusive CPU', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, doc } = E, R = (): PNetReport => net.report(), F = (): Record<string, unknown> => R()['frames'] as Record<string, unknown>;
        if (!F) return false;
        net.start(); net.setExpectedRafHz(144);
        let ts = 10000;
        /* one drawn frame dt after the last: its scopes (ms, exact in binary), a 4 ms render and a 6 ms callback */
        const frame = (dt: number, tB = 0, cap = 0): void => {
            ts += dt; clock.t = ts + 0.25;
            const t0 = net.rafIn(ts, cap);
            net.tickRun(0.25); net.phase('move', 0.5); net.phase('step', 0.75); net.scope(0, 0.5); net.scope(2, 1);
            net.span(1, clock.t, clock.t + 0.5); net.frame(4); net.span(2, clock.t, clock.t + 0.25);
            net.rafSubmit(ts, tB < 0 ? -1 : clock.t); clock.t += 6; net.rafOut(t0, false);
        };
        frame(0);
        for (let k = 0; k < 100; k++) frame(1000 / 144);
        frame(120); frame(600);
        const f = F(), lows = f['lows'] as Record<string, number | null>, st = f['stalls'] as Record<string, number | null>, si = f['submitInterval'] as PNetRow;
        want('submitInterval keeps the stalls (n 102, max 600) while rafGap leaves them out', !!si && si.n === 102 && si.max === 600 && (R()['rafGap'] as PNetRow).n === 101, [si, R()['rafGap']]);
        want('1 % low: 1000 / P99 = 1000 / 120 (the stall shows); 0.1 % low null under 1000 intervals', lows['fps1'] === 8.333 && lows['fps01'] === null && lows['n'] === 102 && lows['minN01'] === 1000, lows);
        want('stalls: over50 2, over100 2, over250 1, over500 1, worst 600; eligible 1414.444 ms; freezes per minute 42.419', st['over50'] === 2 && st['over100'] === 2 && st['over250'] === 1 && st['over500'] === 1 && st['worstMs'] === 600 &&
            st['eligibleMs'] === 1414.444 && st['freezesPerMinute'] === 42.419, st);
        const b = f['budgets'] as { hz: number | null; kind: string; intervals: number; intervalOver: number; callbacks: number; cpuOver: number }[];
        const at = (hz: number, kind = 'class'): typeof b[number] | undefined => b.find((x) => x.hz === hz && x.kind === kind);
        want('budgets: 60 Hz 2 of 102 intervals over (the stalls), 240 Hz all 102; 6 ms callbacks over 240 Hz only (103 of 103); 165 Hz none; the configured 144 Hz as 144',
            !!at(60) && at(60)!.intervals === 102 && at(60)!.intervalOver === 2 && at(240)!.intervalOver === 102 && at(240)!.cpuOver === 103 && at(240)!.callbacks === 103 && at(165)!.cpuOver === 0 &&
            at(165)!.intervalOver === 2 && !!at(144, 'configured') && at(144, 'configured')!.intervalOver === 2 && !b.some((x) => x.kind === 'fpsCap'), b);
        const rf = f['refresh'] as Record<string, unknown>;
        want('refresh: configured 144, estimated 144 from the steady cadence (the stalls left out), on its class', rf['configuredHz'] === 144 && rf['estimatedHz'] === 144 && rf['nearestClass'] === 144 && rf['onClass'] === true, rf);
        const ex = f['exclusive'] as { frames: number; callbackMs: number; unattributedMs: number; clamped: number; scopes: Record<string, { ms: number; mean: number }> };
        const sum = Object.keys(ex.scopes).reduce((a, k) => a + ex.scopes[k]!.ms, 0), m = (k: string): number => ex.scopes[k]!.mean;
        want('exclusive: 103 frames of 6 ms; tick .25, move .5, stepOther .25, grid .5, cellScene 1, pixiSubmit .5, renderOther 1.25, afterFrame .25, callbackOther 1.5; all add up to the callback CPU; unattributed 2.75 per frame',
            ex.frames === 103 && ex.callbackMs === 618 && m('tick') === 0.25 && m('move') === 0.5 && m('stepOther') === 0.25 && m('grid') === 0.5 && m('cellScene') === 1 && m('pixiSubmit') === 0.5 &&
            m('renderOther') === 1.25 && m('afterFrame') === 0.25 && m('callbackOther') === 1.5 && Math.abs(sum - 618) < 0.01 && ex.unattributedMs === 283.25 && ex.clamped === 0, [ex.frames, ex.callbackMs, ex.unattributedMs, ex.scopes]);
        /* a hidden page is no foreground time; a Replay hold cuts the submission interval; a Canvas frame and a failure apart; the FPS cap's budget */
        const el0 = st['eligibleMs'];
        doc.hidden = true; net.rafBreak(); ts += 5000; doc.hidden = false; net.rafBreak();
        frame(0); frame(1000 / 144);
        const el1 = (F()['stalls'] as Record<string, number>)['eligibleMs']!;
        net.rafOut(net.rafIn(ts += 1000 / 144, 0), 2); frame(1000 / 144, -1); net.rafFail(); frame(1000 / 60, 0, 60); frame(1000 / 60, 0, 60);
        const f2 = F(), oc = f2['outcomes'] as Record<string, number>, si2 = f2['submitInterval'] as PNetRow, cap = (f2['budgets'] as typeof b).find((x) => x.kind === 'fpsCap');
        want('a hidden page: no foreground time (eligible + one 6.944 ms interval); a hold: no submission interval across it (n 103 + 2)', Math.abs(el1 - (el0 as number) - 1000 / 144) < 0.01 && si2.n === 105, [el0, el1, si2]);
        want('outcomes: submitted 107, canvas 1, failed 1, held 1, limited 0; the FPS cap 60 has its own budget row', oc['submitted'] === 107 && oc['canvas'] === 1 && oc['failed'] === 1 && oc['held'] === 1 && oc['limited'] === 0 &&
            !!cap && cap.hz === 60 && cap.intervals === 2 && cap.intervalOver === 0, [oc, cap]);
        net.reset();
        for (let k = 0; k < 51; k++) frame(1000 / 144);
        const f3 = F();
        want('after a reset, 50 intervals: lows null (coverage under 100), no stall, exclusive frames 51', (f3['lows'] as Record<string, unknown>)['fps1'] === null && (f3['stalls'] as Record<string, number>)['over50'] === 0 &&
            (f3['exclusive'] as Record<string, number>)['frames'] === 51, f3['lows']);
        /* the frame's entry: a throwing rafIn costs only the timing of that frame (render-2d-overlays.ts) */
        const ov = path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-2d-overlays.ts');
        want('render(): rafIn runs in a try that drops only the timing', fs.existsSync(ov) && /if \(_lmN\) \{ try \{ _lmT0 = _lmN\.rafIn\([^)]*\); \} catch \(\w+\) \{ _lmN = null; \} \}/.test(fs.readFileSync(ov, 'utf8')));
        return true;
    });
    /* #225 3B: the freeze recorder. Opt-in; a visible stall over its trigger opens an incident from 5 s before to 2 s after,
     * sealed by one timer; its analysis merges the overlapping measured spans (a socket message, the net tick in its own
     * task, the frame callbacks; an apply inside its message is never counted twice), names the largest observed
     * contributor with its share and confidence and leaves the rest unattributed; the rings and the incidents stay
     * within their capacities under stress (truncation marked, the smallest stall gives way); the export is numbers
     * only; mark() by hand; stop and repeated start / stop leave no timer or capture behind */
    check('3B freeze recorder: trigger, window, merged spans, largest contributor, bounds under stress, privacy, safe stop', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, W, doc } = E, Z = (net as unknown as { freeze?: { on: boolean; start(o?: object): void; stop(): void; mark(): boolean; report(): Record<string, unknown>; export(): string; reset(): void } }).freeze;
        if (!Z) return false;
        const tm = new Map<number, { fn: () => void; at: number }>();
        let nextId = 1;
        W['setTimeout'] = (fn: () => void, d: number): number => { tm.set(nextId, { fn, at: clock.t + d }); return nextId++; };
        W['clearTimeout'] = (id: number): void => { tm.delete(id); };
        const fire = (): void => { for (const [id, t] of [...tm.entries()]) if (t.at <= clock.t) { tm.delete(id); t.fn(); } };
        const lm = E.W['legendmod'] as PNetSrc & Record<string, unknown>;
        Object.assign(lm, { nick: 'SECRETNICK', ws: 'wss://secret.example:443/?token=T0KEN', socket: { readyState: 1 } });
        let ts = 20000;
        /* a drawn frame dt after the last, of cpu ms (move: its world step phase) */
        const frame = (dt: number, cpu = 2, move = 0.5): void => {
            ts += dt; clock.t = ts + 0.25;
            const t0 = net.rafIn(ts, 0);
            net.phase('move', move); net.phase('step', move);
            net.rafSubmit(ts, clock.t); clock.t += cpu; net.rafOut(t0, false);
        };
        const frames = (ms: number, dt = 1000 / 60): void => { const end = ts + ms; while (ts + dt <= end) { frame(dt); fire(); } };
        const inc = (): Record<string, unknown>[] => Z.report()['incidents'] as Record<string, unknown>[];
        const an = (i: number): Record<string, unknown> => inc()[i]!['analysis'] as Record<string, unknown>;
        want('off by default: no capture, no incident', !Z.on && !(E.P.netOn) && inc().length === 0, [Z.on, E.P.netOn]);
        Z.start({ triggerMs: 100, maxIncidents: 2 });
        want('start: on, a capture started by hand for its hooks', Z.on && E.P.netOn, [Z.on, E.P.netOn]);
        frames(6000);
        /* the stall: the frame at T (2 ms), a 400 ms main socket message from T+10 (its apply inside it), the net tick in
         * its own task from T+405 for 50 ms, the next frame at T+600 */
        const T = ts;
        clock.t = T + 10; const rx = net.receive(lm); clock.t = T + 20; const a0 = clock.t; clock.t = T + 300; net.apply(lm, a0); net.commit(lm); clock.t = T + 410; net.packet(lm, rx, null);
        clock.t = T + 455; net.tickRun(50);
        frame(600);
        want('a 600 ms visible stall: one incident open (pending), one seal timer', Z.report()['pending'] === true && inc().length === 0 && tm.size === 1, [Z.report()['pending'], tm.size]);
        frames(2100);
        const i0 = inc()[0], a = i0 ? an(0) : {};
        want('sealed 2 s after: 1 incident, a 5 s pre window, not truncated, no timer left', !!i0 && i0['preMs'] === 5000 && i0['partial'] === false && !(i0['truncated'] as Record<string, boolean>)['frames'] &&
            !(i0['truncated'] as Record<string, boolean>)['events'] && tm.size === 0 && (i0['sizes'] as Record<string, number>)['frames']! > 400, i0 && [i0['preMs'], i0['truncated'], i0['sizes'], tm.size]);
        const lg = a['largest'] as Record<string, unknown> | null;
        want('analysis: stall 600, measured 447 (2 + 400 + 45 merged), unattributed 153; largest socket.main 400 (0.667), high; the apply not counted; tick 50',
            a['stallMs'] === 600 && a['measuredMs'] === 447 && a['unattributedMs'] === 153 && !!lg && lg['name'] === 'socket.main' && lg['ms'] === 400 && lg['share'] === 0.667 && a['confidence'] === 'high' &&
            (a['contributors'] as Record<string, number>)['tick'] === 50 && !Object.keys(a['contributors'] as object).some((k) => /apply/.test(k)), a);
        want('correlates: main socket 1 message (400 ms), 1 accepted world, world age at the stall end 300, long tasks unsupported here',
            (a['sockets'] as Record<string, Record<string, number>>)['main']!['messages'] === 1 && (a['commits'] as Record<string, number>)['count'] === 1 && (a['commits'] as Record<string, number>)['ageAtStallEndMs'] === 300 &&
            (a['longTasks'] as Record<string, unknown>)['supported'] === false, [a['sockets'], a['commits']]);
        /* a stalled frame callback: 300 ms of the world step's move phase */
        frames(3000); frame(1000 / 60, 300, 250); frame(1000 / 60 + 300); frames(2100);
        const a1 = an(1), l1 = a1['largest'] as Record<string, unknown>;
        want('a 300 ms callback: the second incident, largest frame.move (250 of the stall), its rest frame.callbackOther', inc().length === 2 && !!l1 && l1['name'] === 'frame.move' && l1['ms'] === 250 && (a1['contributors'] as Record<string, number>)['frame.callbackOther'] === 50, [l1, a1['contributors']]);
        /* privacy of the export: numbers, kind names and context keys only */
        const x = Z.export(), j = JSON.parse(x) as Record<string, unknown>;
        want('export: schema lm-freeze v1, 2 incidents with frames and events, no nick, address or token', j['schema'] === 'lm-freeze' && j['version'] === 1 && (j['incidents'] as unknown[]).length === 2 &&
            Array.isArray((j['incidents'] as Record<string, unknown>[])[0]!['events']) && !/SECRETNICK|secret\.example|wss:|T0KEN/.test(x), [j['schema'], x.length]);
        const evs = (j['incidents'] as Record<string, unknown[][]>[])[0]!['events']!;
        want('export events: a kind name and three finite numbers each', evs.length > 0 && evs.every((e) => typeof e[0] === 'string' && e.slice(1).every((n) => typeof n === 'number' && isFinite(n as number))), evs[0]);
        /* stress: 30 000 socket messages and 3000 frames in one window: the rings keep their capacity, truncation marked;
         * more incidents than maxIncidents: the smallest stall gives way */
        frames(2000);
        for (let k = 0; k < 30000; k++) { clock.t = ts + 0.001 * k; net.packet(lm, net.receive(lm), null); }
        for (let k = 0; k < 3000; k++) frame(1);
        frame(900); frames(2100);
        const big = inc(), s0 = big.map((b) => b['stallMs']);
        const tr = big.find((b) => b['stallMs'] === 900);
        want('stress: kept the 2 largest stalls (900, 600), dropped 1; the 900 one capped at 2048 frames and 8192 events, truncated', big.length === 2 && s0.indexOf(900) >= 0 && s0.indexOf(600) >= 0 && Z.report()['dropped'] === 1 &&
            !!tr && (tr['sizes'] as Record<string, number>)['frames']! <= 2048 && (tr['sizes'] as Record<string, number>)['events']! <= 8192 && (tr['truncated'] as Record<string, boolean>)['events'] === true, [s0, Z.report()['dropped'], tr && tr['sizes'], tr && tr['truncated']]);
        want('a truncated incident is at most low confidence', !!tr && ['low', 'none'].indexOf((tr['analysis'] as Record<string, string>)['confidence']!) >= 0, tr && (tr['analysis'] as Record<string, unknown>)['confidence']);
        /* hidden: no trigger; mark by hand around the largest gap of the last 5 s */
        Z.reset(); frames(1000);
        doc.hidden = true; net.rafBreak(); ts += 4000; doc.hidden = false; net.rafBreak(); frame(0); frames(500);
        const hidN = inc().length + (Z.report()['pending'] ? 1 : 0);
        frame(80); frames(200);
        const mk = Z.mark();
        frames(2100);
        const m0 = inc()[0];
        want('a hidden page opens no incident; mark(): a manual incident around the largest gap (80 ms) of the last 5 s', hidN === 0 && mk && !!m0 && m0['manual'] === true && m0['stallMs'] === 80, [hidN, mk, m0 && m0['stallMs']]);
        /* stop while an incident is open: sealed partial, no timer, the capture it started stopped; 50 start / stop cycles */
        frame(500); Z.stop();
        const last = inc()[inc().length - 1]!;
        want('stop with an incident open: sealed partial, no timer, the capture stopped', last['partial'] === true && tm.size === 0 && !E.P.netOn && !Z.on, [last['partial'], tm.size, E.P.netOn]);
        for (let k = 0; k < 50; k++) { Z.start(); frame(16); frame(200); Z.stop(); }
        want('50 start / stop cycles with stalls: no timer, no capture left, incidents bounded by maxIncidents (4)', tm.size === 0 && !E.P.netOn && inc().length <= 4 && E.cleared >= 50, [tm.size, E.P.netOn, inc().length]);
        net.start(); Z.start(); net.stop();
        want('a capture stopped under the recorder ends it too', !Z.on, Z.on);
        delete W['setTimeout']; delete W['clearTimeout'];
        return true;
    });
    /* #225 3C: input responsiveness. window.core.act (the real one, from core-init.js) reports each action: its kind,
     * its input source (the event it ran in, the gamepad sample, or none: scheduled), queued / Practice / refused by
     * reason, its input event to the verified enqueue and the act's own dispatch and call; split macros' ends by
     * reason, a macro step's lateness, a held feed's release and missed repeats, a focus switch to the first queued aim
     * of the new player in control (superseded, expired), moves coalesced into an aim token; nothing of it changes
     * what act returns, also when the profiler throws */
    check('3C input responsiveness: actions by kind, source and outcome, input to enqueue, macros, feed release, focus to first aim, coalesced aims', (want) => {
        const E = netEnv(root);
        const ci = path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'core-init.js');
        if (!E || !fs.existsSync(ci)) return false;
        const src = fs.readFileSync(ci, 'utf8').replace(/\r\n/g, '\n'), a0 = src.indexOf('\n        act(m, bound) {'), a1 = src.indexOf('\n        Botseject(bound) {', a0);
        if (a0 < 0 || a1 < 0 || src.indexOf('_lmActRun', a0) < 0) return false;
        const { net, clock, W } = E, R = (): PNetReport => net.report();
        if (!(net as unknown as Record<string, unknown>)['act']) return false;
        type Who = { socket: { readyState: number; _lmPractice?: boolean } | null; isSocketOpen(): boolean; sendSplit(): boolean; sendEject(): boolean; transformReady?(): boolean; player?: boolean; number?: number };
        const sock: { readyState: number; _lmPractice?: boolean } = { readyState: 1 }, lm = W['legendmod'] as Who & Record<string, unknown>;
        let sendOk = true;
        Object.assign(lm, { socket: sock, isSocketOpen: (): boolean => true, sendSplit: (): boolean => { clock.t += 2; return sendOk; }, sendEject: (): boolean => { clock.t += 1; return true; } });
        let u: { target: Who | null; sock: unknown; gen: number; life: number; lifeGen: number; focus: number; alive: boolean; transport: string } | null = { target: lm, sock, gen: 1, life: 1, lifeGen: 1, focus: 0, alive: true, transport: 'main' };
        const core = new Function('window', 'performance', 'lmActiveUnit', 'return {' + src.slice(a0, a1) + '\n};')(W, { now: () => clock.t }, () => u) as { act(m: string, b?: object | null): boolean };
        const ev = (type: string, ts: number, more?: object): void => { W['event'] = Object.assign({ type, timeStamp: ts, isTrusted: true }, more || {}); };
        const K = (): Record<string, Record<string, unknown>> => (R()['actions'] as Record<string, Record<string, Record<string, unknown>>>)['kinds']!;
        /* the same answers with the capture off (nothing counted) */
        const off = [core.act('sendSplit'), (sendOk = false, core.act('sendSplit'))];
        sendOk = true;
        net.start();
        clock.t = 1000; ev('keydown', 990);
        const q = core.act('sendSplit');
        const sp = K()['split']!, a = R()['actions'] as Record<string, PNetRow | null>;
        want('a split from a keydown 10 ms before act: queued, source keyboard, input to enqueue 12 (dispatch 10, call 2)', q === true && sp['queued'] === 1 && (sp['sources'] as Record<string, number>)['keyboard'] === 1 &&
            (sp['inputToEnqueue'] as PNetRow).max === 12 && a['dispatch']!.max === 10 && a['call']!.max === 2, [q, sp, a['dispatch'], a['call']]);
        /* refusals by reason, Practice, and the act's answer unchanged */
        const res: boolean[] = [];
        lm.isSocketOpen = (): boolean => false; res.push(core.act('sendSplit')); lm.isSocketOpen = (): boolean => true;
        u.alive = false; res.push(core.act('sendSplit')); u.alive = true;
        res.push(core.act('sendSplit', { target: lm, sock, gen: 1, life: 1, lifeGen: 1, focus: 9 }));
        sendOk = false; res.push(core.act('sendSplit')); sendOk = true;
        u.transport = 'spect'; lm.transformReady = (): boolean => false; res.push(core.act('sendSplit')); u.transport = 'main';
        const keep = u; u = null; res.push(core.act('sendSplit')); u = keep;
        sock._lmPractice = true; res.push(core.act('sendSplit')); delete sock._lmPractice;
        const rf = K()['split']!['refused'] as Record<string, number>;
        want('refused: socketClosed, notAlive, cancelled (bound to focus 9), sendRefused, notReady, noTarget 1 each, all false; a Practice stand-in: practice 1, true; off: the same answers',
            res.join() === 'false,false,false,false,false,false,true' && rf['socketClosed'] === 1 && rf['notAlive'] === 1 && rf['cancelled'] === 1 && rf['sendRefused'] === 1 && rf['notReady'] === 1 && rf['noTarget'] === 1 &&
            K()['split']!['practice'] === 1 && K()['split']!['queued'] === 1 && off.join() === 'true,false', [res, rf, off]);
        /* sources: touch, pen, the gamepad sample, scheduled (no event), synthetic, another event; a future stamp is invalid */
        ev('touchstart', clock.t - 30); core.act('sendEject');
        ev('pointerdown', clock.t - 5, { pointerType: 'pen' }); core.act('sendEject');
        delete W['event']; W['_lmPadInputTs'] = clock.t - 8; core.act('sendEject'); W['_lmPadInputTs'] = 0;
        core.act('sendEject');
        ev('keydown', clock.t - 3, { isTrusted: false }); core.act('sendEject');
        ev('message', clock.t - 3); core.act('sendEject');
        const inv0 = R().problems['invalidInputStamp']!;
        ev('keydown', clock.t + 50); core.act('sendEject');
        const fd = K()['feed']!, fs2 = fd['sources'] as Record<string, number>, fi = fd['inputToEnqueue'] as PNetRow;
        want('feed sources: touch, pen, gamepad, scheduled, synthetic, other, keyboard 1 each; timed only the touch (31), pen (6) and gamepad (9): n 3; a future stamp invalid',
            fs2['touch'] === 1 && fs2['pen'] === 1 && fs2['gamepad'] === 1 && fs2['scheduled'] === 1 && fs2['synthetic'] === 1 && fs2['other'] === 1 && fs2['keyboard'] === 1 && fd['queued'] === 7 &&
            !!fi && fi.n === 3 && fi.max === 31 && R().problems['invalidInputStamp'] === inv0 + 1, [fs2, fi, R().problems]);
        /* a throwing profiler never changes the answer */
        const realAct = (net as unknown as Record<string, unknown>)['act'];
        (net as unknown as Record<string, unknown>)['act'] = (): void => { throw new Error('profiler'); };
        const thr = core.act('sendSplit');
        (net as unknown as Record<string, unknown>)['act'] = realAct;
        want('a throwing net.act: act still true', thr === true);
        /* split macros, a step's lateness, the held feed's release and missed repeats */
        const N3 = net as unknown as { macro(n: number, w: number): void; macroStep(ms: number): void; feedRelease(k: number): void; feedMissed(n: number): void; focus(): void };
        N3.macro(2, 0); N3.macro(2, 1); N3.macro(3, 2); N3.macro(4, 3); N3.macro(4, 4); N3.macroStep(12); N3.macroStep(30);
        ev('keyup', clock.t - 4); N3.feedRelease(0); N3.feedRelease(1); N3.feedRelease(2); N3.feedMissed(3);
        const A = R()['actions'] as Record<string, Record<string, unknown>>, mc = A['macros'] as Record<string, Record<string, number>>, fe = A['feed']!;
        want('macros: double completed 1 cancelled 1, triple expired 1, split16 refused 1 threw 1; step lateness max 30 (n 2); feed release 4 ms (1 stopped, 1 held elsewhere, 1 idle), 3 missed repeats',
            mc['double']!['completed'] === 1 && mc['double']!['cancelled'] === 1 && mc['triple']!['expired'] === 1 && mc['split16']!['refused'] === 1 && mc['split16']!['threw'] === 1 &&
            (A['macroStepLate'] as unknown as PNetRow).n === 2 && (A['macroStepLate'] as unknown as PNetRow).max === 30 && (fe['release'] as PNetRow).max === 4 && fe['releases'] === 1 && fe['releasesHeldElsewhere'] === 1 &&
            fe['releasesIdle'] === 1 && fe['missedRepeats'] === 3, [mc, A['macroStepLate'], fe]);
        /* focus switch to the first queued aim of the new player in control */
        const mb = W['lmMbPlayers'] as { focusSeq: number }, p2: PNetSrc = { player: true, number: 2, connectionGeneration: 1, socket: sock, _lmLife: 0 };
        W['multiboxPlayerEnabled'] = 2; mb.focusSeq = 5; ev('keydown', clock.t - 6); N3.focus();
        clock.t += 20; net.aim(lm as unknown as PNetSrc, 1); net.aim(p2, 0); clock.t += 20; net.aim(p2, 1);
        const fo = (R()['actions'] as Record<string, Record<string, unknown>>)['focus']!;
        want('focus switch (keydown 6 ms before) to P2\'s first queued aim: 46 ms; P1\'s aim and P2\'s refused one did not end it', fo['switches'] === 1 && (fo['toFirstAim'] as PNetRow).max === 46 && (fo['sources'] as Record<string, number>)['keyboard'] === 1 && fo['pending'] === false, fo);
        mb.focusSeq = 6; N3.focus(); mb.focusSeq = 7; N3.focus(); clock.t += 1500; net.aim(p2, 1);
        const fo2 = (R()['actions'] as Record<string, Record<string, unknown>>)['focus']!;
        want('a switch again before an aim: superseded 1; one with no aim within 1000 ms: expired 1, no sample', fo2['superseded'] === 1 && fo2['expired'] === 1 && (fo2['toFirstAim'] as PNetRow).n === 1, fo2);
        /* moves folded into an open aim token */
        delete W['event'];
        E.act.v = { target: p2, sock, gen: 1, lifeGen: 0, focus: 7 };
        for (let k = 0; k < 3; k++) { clock.t += 1; net.input({ timeStamp: clock.t }, clock.t); }
        want('three moves before the aim send: 2 coalesced into the token', ((R()['actions'] as Record<string, Record<string, number>>)['aim']!)['coalesced'] === 2, (R()['actions'] as Record<string, unknown>)['aim']);
        /* the owners call it: the macro ends and steps, the held feed's release and stalls, the focus switch, the gamepad's sample */
        const rd = (rel: string): string => { const f = path.join(root, rel); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
        const ai = rd('LMexpress/engine/core/app/app-input-actions.ts'), mp = rd('LMexpress/engine/core/multibox/mb-players.ts'), gp = rd('LMexpress/engine/gamepad.ts');
        want('call sites: _lmSplitRun end(0..4) and macroStep, macroFeed(false) feedRelease, the feed loop feedMissed, lmSetMbUnit focus(), gamepad _lmPadInputTs around its actions',
            /N\.macro\(gaps\.length, why\)/.test(ai) && /end\(1\)/.test(ai) && /end\(2\)/.test(ai) && /end\(3\)/.test(ai) && /net\.macroStep\(tn - due\)/.test(ai) && /N\.feedRelease\(wasOn \? 0 : 2\)/.test(ai) &&
            /net\.feedMissed\(/.test(ai) && /focusSeq = \(\+reg\.focusSeq \|\| 0\) \+ 1;\s*\n[^\n]*\n\s*if \(window\.clientProfiler && window\.clientProfiler\.netOn\) \{ try \{ window\.clientProfiler\.net\.focus\(\);/.test(mp) &&
            /window\._lmPadInputTs = pts;\s*\n\s*try \{ run\(action\); \} finally \{ window\._lmPadInputTs = 0; \}/.test(gp));
        net.reset();
        want('a reset clears the actions', (K()['split']!['queued'] as number) === 0 && ((R()['actions'] as Record<string, Record<string, number>>)['focus']!)['switches'] === 0);
        delete W['event'];
        return true;
    });
    /* #225 3D: Multibox and Full Map scale. Per local slot (P1 the main connection, P2..P6 by the unit's slotId): messages
     * and their CPU, active (while it was the player in control) and inactive, applied updates, bytes, generations, the
     * accepted-world age at its periodic aim run (only a world of its generation now); the net tick's entry wait per
     * rank (through the real net-tick.js); lmCounters' handoff and tile queue deltas per minute, frozen at the stop; the
     * tile queue's costs per update and per second; the on-demand duplicate physical-cell estimate; a reset clears it */
    check('3D Multibox and Full Map scale: per-slot cost active / inactive, world age, tick wait per rank, handoff gaps and tile queue per minute, duplicate estimate', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, W } = E, R = (): PNetReport => net.report(), S = (): Record<string, unknown> => R()['scale'] as Record<string, unknown>;
        if (!(R() as Record<string, unknown>)['scale']) return false;
        const vals: Record<string, number> = { mbHandoffs: 100, mbHandoffGaps: 40, mbTransferRefused: 0, tileQShed: 5, tileQRenewals: 1, tileQOverdue: 0, aimDeferred: 0 };
        (W['lmCounters'] as Record<string, unknown>)['value'] = (n: string): number => vals[n] || 0;
        const lm = W['legendmod'] as PNetSrc & Record<string, unknown>, sock = { readyState: 1 };
        const p2: PNetSrc & Record<string, unknown> = { player: true, number: 12, slotId: 2, connectionGeneration: 1, socket: sock, _lmLife: 0 };
        const p3: PNetSrc & Record<string, unknown> = { player: true, number: 13, slotId: 3, connectionGeneration: 1, socket: sock, _lmLife: 0 };
        const tile: PNetSrc & Record<string, unknown> = { tile: 4, connectionGeneration: 1, socket: sock };
        Object.assign(lm, { socket: sock });
        const msg = (c: PNetSrc, ms: number, bytes = 10): void => { const t0 = net.receive(c); clock.t += ms; net.packet(c, t0, { byteLength: bytes }); };
        const upd = (c: PNetSrc, ms: number): void => { const a0 = clock.t; clock.t += ms; net.apply(c, a0); };
        /* present for the whole capture: 2 units and 1 tile (the exposure: 120 unit-seconds and 60 tile-seconds in 60 s) */
        W['spects'] = [p2, p3, tile];
        net.start();
        W['multiboxPlayerEnabled'] = 12;
        for (let k = 0; k < 3; k++) msg(p2, 4);
        W['multiboxPlayerEnabled'] = 0;
        for (let k = 0; k < 2; k++) msg(p2, 1);
        msg(p3, 2, 30);
        /* P2's applied update, its aim run 30 ms later: world age 30; P1: an accepted main world inside its message, its aim run 25 ms later */
        upd(p2, 1); clock.t += 30; net.tick(p2, false);
        const r0 = net.receive(lm); const a0 = clock.t; clock.t += 2; net.apply(lm, a0); net.commit(lm); net.packet(lm, r0, { byteLength: 50 });
        clock.t += 25; net.tick(lm, true);
        /* a new generation of P2: no age across it, one generation counted at its next message */
        p2['connectionGeneration'] = 2; clock.t += 5; net.tick(p2, false); msg(p2, 1);
        /* the tile: 10 messages of 2 ms, 5 updates of 1 ms */
        for (let k = 0; k < 10; k++) msg(tile, 2);
        for (let k = 0; k < 5; k++) upd(tile, 1);
        vals['mbHandoffGaps']! += 6; vals['mbHandoffs']! += 30; vals['tileQShed']! += 10; vals['tileQRenewals']! += 2;
        /* the real net tick: entries of rank 0 (1 ms), 2 (P2, 3 ms) and 200 (a tile): their waits 0, 1 and 4 */
        const ntFile = path.join(root, 'LMexpress', 'engine', 'spect', 'net-tick.js');
        let ticked = false;
        if (fs.existsSync(ntFile)) {
            const NT = new Function('window', 'performance', 'setInterval', 'clearInterval', fs.readFileSync(ntFile, 'utf8') + '\nreturn lmNetTick;')(
                { clientProfiler: E.P }, { now: () => clock.t }, () => 1, () => { }) as { add(fn: () => void, every: number, rank: number): number; due(): boolean };
            NT.add(() => { clock.t += 1; }, 40, 0); NT.add(() => { clock.t += 3; }, 40, 2); NT.add(() => { clock.t += 0.5; }, 40, 200);
            clock.t += 45; ticked = NT.due();
        }
        clock.t = 1000 + 60000;
        const s = S(), sl = s['slots'] as Record<string, Record<string, unknown>>, P2 = sl['P2']!, P1 = sl['P1']!;
        want('P2: 6 messages, 12 ms active (3) of 15, inactive 3; 1 update of 1 ms; 1 generation after its first; 60 bytes', P2['messages'] === 6 && P2['activeMessages'] === 3 && P2['activeCbMs'] === 12 &&
            P2['cbMs'] === 15 && P2['inactiveCbMs'] === 3 && P2['updates'] === 1 && P2['msPerUpdate'] === 1 && P2['generations'] === 1 && P2['bytes'] === 60, P2);
        want('world age at the aim run: P2 30 (n 1: none across its new generation), P1 25 from its accepted world', (P2['worldAge'] as PNetRow).n === 1 && (P2['worldAge'] as PNetRow).max === 30 &&
            !!P1 && (P1['worldAge'] as PNetRow).max === 25 && P1['updates'] === 1, [P2['worldAge'], P1 && P1['worldAge']]);
        const un = s['units'] as Record<string, unknown>;
        want('per second of a 60 s capture: P2 0.25 ms/s (active 0.2); units: 2 measured, 120 unit-seconds, 0.142 ms per unit-second; tiles 1 (60 s), 0.333 ms per tile-second',
            P2['msPerSecond'] === 0.25 && P2['activeMsPerSecond'] === 0.2 && un['measured'] === 2 && un['now'] === 2 && un['start'] === 2 && un['exposureS'] === 120 && un['perUnitMsPerSecond'] === 0.142 &&
            (s['tileQueue'] as Record<string, unknown>)['perTileMsPerSecond'] === 0.333 && (s['tileQueue'] as Record<string, unknown>)['exposureS'] === 60 && s['endpoint'] === 'live', [P2['msPerSecond'], un, s['tileQueue']]);
        const gens = P2['byGeneration'] as { generation: number; messages: number; updates: number }[];
        want('P2 by generation: generation 1 (5 messages, 1 update), then 2 (1 message)', gens.length === 2 && gens[0]!.generation === 1 && gens[0]!.messages === 5 && gens[0]!.updates === 1 &&
            gens[1]!.generation === 2 && gens[1]!.messages === 1 && P2['generationsDropped'] === 0, gens);
        const w = (s['tick'] as Record<string, Record<string, PNetRow>>)['wait']!;
        want('the real net-tick.js: the entry wait per rank, main 0, P2 1, tile 4', ticked && !!w['main'] && w['main'].max === 0 && w['P2']!.max === 1 && w['tile']!.max === 4, [ticked, w]);
        const h = s['handoffs'] as Record<string, number>, tq = s['tileQueue'] as Record<string, number | null>;
        want('handoffs 30, gaps 6 in 60 s: 6 gaps per minute; tile queue: shed 10, renewals 2 (2 per minute), 1 ms per update, 0.083 updates/s, 0.333 cb ms/s',
            h['handoffs'] === 30 && h['gaps'] === 6 && h['perMinute'] === 6 && h['handoffsPerMinute'] === 30 && tq['shed'] === 10 && tq['renewals'] === 2 && tq['renewalsPerMinute'] === 2 &&
            tq['msPerUpdate'] === 1 && tq['updatesPerSecond'] === 0.083 && tq['cbMsPerSecond'] === 0.333, [h, tq]);
        /* the duplicate estimate: id 5 on the main connection and P2 and P3 (2 extra copies), 6 alone, a hidden twin, a removed cell */
        lm['cells'] = [{ id: 5, spectator: false }, { id: 5 + 12 * 4294967296, spectator: 12, _lmRawId: 5 }, { spectator: 13, _lmRawId: 5 }, { id: 6, spectator: false },
            { spectator: 12, _lmRawId: 7, _lmMbPosDup: true }, { spectator: 13, _lmRawId: 6, removed: true }];
        const d = S()['duplicates'] as Record<string, unknown>;
        want('duplicates: 5 cells of 3 connections (eligible: agar.io ids), 1 shared id, 2 copies (ratio 0.4), 1 hidden twin', d['available'] === true && d['eligible'] === true && d['cells'] === 5 && d['sources'] === 3 && d['sharedIds'] === 1 && d['copies'] === 2 &&
            d['ratio'] === 0.4 && d['hidden'] === 1, d);
        net.stop(); vals['mbHandoffGaps']! += 50;
        want('stopped: the counter deltas are frozen (gaps 6)', ((S()['handoffs'] as Record<string, number>)['gaps']) === 6, S()['handoffs']);
        net.reset();
        want('a reset clears the slots and the counters (no capture: null)', Object.keys(S()['slots'] as object).length === 0 && (S()['handoffs'] as Record<string, unknown>)['gaps'] === null, S()['handoffs']);
        W['multiboxPlayerEnabled'] = 0;
        return true;
    });
    /* #225 3E: network and transport per scope. Bytes in and out per role (out: the messages lmSendCipherSequence queued),
     * receipt and accepted-world intervals, backpressure episodes (first aim run at or over 16 KiB to the first under it);
     * the verified round trips (the main native ping / pong whose pong names its ping, approximate ones apart; the Agile
     * keepalive) and their variation; the relay sockets (Delta's primary, Agile): receipts, interval, closes and recovery,
     * bytes handed to the relay; the main connection's interruptions, intentional disconnects, recoveries and connect to
     * open from its lmConnState steps; the milestones after each open from the user timing marks; Voice through the real
     * readVoiceQuality of voice-core.js (its deltas and jitter buffer per sample), one anonymous aggregate; the call
     * sites; no new getStats call; no address, nick or id in the report */
    check('3E network and transport: bytes per scope, verified RTT and variation, backpressure episodes, relay and connection recovery, milestones, Voice aggregate', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, W } = E, N = net as unknown as Record<string, (...a: unknown[]) => void>, T = (): Record<string, Record<string, unknown>> => (net.report() as Record<string, unknown>)['transport'] as Record<string, Record<string, unknown>>;
        if (!N['out'] || !N['rtt']) return false;
        const sock: { readyState: number; bufferedAmount: number } = { readyState: 1, bufferedAmount: 0 }, lm = W['legendmod'] as PNetSrc & Record<string, unknown>;
        Object.assign(lm, { socket: sock, nick: 'SECRETNICK', ws: 'wss://secret.example:443' });
        const p2: PNetSrc = { player: true, number: 12, slotId: 2, connectionGeneration: 1, socket: sock };
        W['lmConnState'] = (): object => ({ state: 'open', why: 'server data', forMs: 5, recent: 'connecting > open' });
        net.start();
        const t0 = clock.t;
        /* main: 3 messages 20 ms apart (100 bytes each), 2 accepted worlds; 2 sends of 30 bytes; P2 one of 7 */
        for (let k = 0; k < 3; k++) { clock.t = t0 + 20 * k; const r0 = net.receive(lm); net.apply(lm, clock.t); net.commit(lm); net.packet(lm, r0, { byteLength: 100 }); }
        N['out']!(lm, 30); N['out']!(lm, 30); N['out']!(p2, 7);
        /* the send backlog: 20 KiB at two aim runs, then empty: one 80 ms episode, peak 19.531 KiB */
        sock.bufferedAmount = 20000; clock.t = t0 + 100; net.tick(lm, true); clock.t += 40; net.tick(lm, true); sock.bufferedAmount = 0; clock.t += 40; net.tick(lm, true);
        /* round trips: main 80 then 100 (variation 20), an approximate pong; Agile 40 */
        N['rtt']!(0, 80); N['rtt']!(0, 100); N['rtt']!(0, 0, true); N['rtt']!(1, 40); N['rtt']!(0, NaN);
        /* relays: Agile 2 messages 25 ms apart, a close and its open 500 ms later; Delta 1 message; 40 bytes to the relay */
        N['relay']!(1, 100); clock.t += 25; N['relay']!(1, 50); clock.t += 5; N['relayClose']!(1); clock.t += 500; N['relayOpen']!(1); N['relay']!(0, 10); N['relayOut']!(20); N['relayOut']!(20);
        /* the main connection: connect to open 120 ms; an unexpected close, retry, open again 800 ms later; then an intentional disconnect */
        N['conn']!('connecting', 'connect'); clock.t += 120; N['conn']!('handshaking', 'socket open'); N['conn']!('open', 'server data');
        clock.t += 1000; N['conn']!('closing', 'socket close'); clock.t += 300; N['conn']!('reconnect-wait', 'retry timer'); N['conn']!('connecting', 'retry timer'); clock.t += 500; N['conn']!('open', 'server data');
        N['conn']!('idle', 'disconnect');
        /* milestones after each open: from the page's user timing marks (one before the capture is not this one's) */
        E.perf.getEntriesByType = (): { name: string; startTime: number }[] => [{ name: 'lm:connection-open', startTime: t0 - 50 }, { name: 'lm:first-world-frame', startTime: t0 - 10 },
            { name: 'lm:connection-open', startTime: t0 + 10 }, { name: 'lm:first-world-update', startTime: t0 + 60 }, { name: 'lm:first-world-frame', startTime: t0 + 75 }, { name: 'lm:play-allowed', startTime: t0 + 400 }];
        /* Voice through the real readVoiceQuality of the shared voice core (voice-core.js, #246): two passes of one peer, then a report without inbound audio */
        const vf = path.join(root, 'LMexpress', 'modules', 'voice', 'voice-core.js'), vs = fs.existsSync(vf) ? fs.readFileSync(vf, 'utf8').replace(/\r\n/g, '\n') : '';
        const v0 = vs.indexOf('    function readVoiceQuality('), v1 = vs.indexOf('\n    // One hysteresis step', v0);
        let voiced = false;
        if (v0 >= 0 && v1 > v0) {
            const rq = new Function('return ' + vs.slice(v0, v1).trim())() as (st: Map<string, object>, s: object, n: unknown) => void;
            const sp = { qLost: -1, qRecv: -1, qJbd: -1, qJbe: -1 };
            const rep = (lost: number, rcv: number, jbd: number, jbe: number): Map<string, object> => new Map<string, object>([
                ['IT01A', { id: 'IT01A', type: 'inbound-rtp', kind: 'audio', jitter: 0.012, packetsLost: lost, packetsReceived: rcv, jitterBufferDelay: jbd, jitterBufferEmittedCount: jbe, ssrc: 1234 }],
                ['CPxyz', { id: 'CPxyz', type: 'candidate-pair', nominated: true, state: 'succeeded', currentRoundTripTime: 0.03, localCandidateId: 'L1', remoteCandidateId: 'R1' }],
                ['L1', { id: 'L1', type: 'local-candidate', address: '192.168.1.5', candidateType: 'host' }]]);
            rq(rep(10, 1000, 5, 100), sp, net); rq(rep(12, 1098, 6, 200), sp, net); rq(new Map([['x', { type: 'outbound-rtp', kind: 'audio' }]]), sp, net);
            voiced = true;
        }
        clock.t = t0 + 10000;
        const tr = T(), m = (tr['scopes'] as Record<string, Record<string, unknown>>)['main']!, bp = m['backpressure'] as Record<string, unknown>, rt = m['rtt'] as Record<string, unknown>;
        want('main: 3 messages, 300 bytes in, 60 out (6 / s over 10 s), receipt and accepted intervals 20; unit: 7 bytes out', m['messages'] === 3 && m['bytesIn'] === 300 && m['bytesOut'] === 60 && m['bytesOutPerSecond'] === 6 &&
            (m['receiptInterval'] as PNetRow).max === 20 && (m['acceptedInterval'] as PNetRow).n === 2 && ((tr['scopes'] as Record<string, Record<string, unknown>>)['unit'] || {})['bytesOut'] === 7, m);
        want('backpressure: peak 19.531 KiB, 2 runs over, one 80 ms episode', bp['peakKiB'] === 19.531 && bp['runsOver'] === 2 && (bp['episodes'] as PNetRow).n === 1 && (bp['episodes'] as PNetRow).max === 80, bp);
        want('verified RTT: main n 2 max 100, variation 20, 1 approximate apart, a NaN invalid; Agile 40', (rt['verified'] as PNetRow).n === 2 && (rt['verified'] as PNetRow).max === 100 && (rt['variation'] as PNetRow).max === 20 &&
            rt['approximate'] === 1 && ((tr['relay'] as Record<string, Record<string, Record<string, Record<string, PNetRow>>>>)['sockets']!['agile']!['rtt']!['verified'])!.max === 40 &&
            (net.report()['invalid'] as Record<string, number>)['transport.rtt.main'] === 1, [rt, net.report()['invalid']]);
        const rl = tr['relay'] as Record<string, unknown>, ag = (rl['sockets'] as Record<string, Record<string, unknown>>)['agile']!, dl = (rl['sockets'] as Record<string, Record<string, unknown>>)['delta']!;
        want('relays: Agile 2 messages (150 bytes), interval 25, 1 close, recovery 500, up again; Delta 1 message; 40 bytes to the relay', ag['messages'] === 2 && ag['bytesIn'] === 150 && (ag['receiptInterval'] as PNetRow).max === 25 &&
            ag['closes'] === 1 && (ag['recovery'] as PNetRow).max === 500 && ag['down'] === false && dl['messages'] === 1 && rl['bytesOut'] === 40 && rl['mode'] === null, rl);
        const cn = tr['connection'] as Record<string, unknown>;
        want('connection: 1 interruption recovered in 800 ms, connect to open 120 then 500, 1 intentional, state from lmConnState', cn['interruptions'] === 1 && cn['recovered'] === 1 && (cn['recovery'] as PNetRow).max === 800 &&
            (cn['connectToOpen'] as PNetRow).n === 2 && (cn['connectToOpen'] as PNetRow).max === 500 && cn['intentional'] === 1 && cn['connects'] === 2 && cn['state'] === 'open' && cn['down'] === false, cn);
        const ml = tr['milestones'] as unknown as Record<string, number | null>[] | null;
        want('milestones: one connection of this capture, first world update 50, first world frame 65, play allowed 390', !!ml && ml.length === 1 && ml[0]!['firstWorldUpdateMs'] === 50 && ml[0]!['firstWorldFrameMs'] === 65 && ml[0]!['playAllowedMs'] === 390, ml);
        const vo = tr['voice'] as Record<string, unknown>;
        want('Voice (real readVoiceQuality): 2 samples, jitter 12, RTT 30, 2 lost of 100 (0.02), jitter buffer 10 ms per sample, 1 pass without inbound audio', voiced && vo['samples'] === 2 && (vo['jitter'] as PNetRow).max === 12 &&
            (vo['rtt'] as PNetRow).max === 30 && vo['packetsLost'] === 2 && vo['packetsReceived'] === 98 && vo['lossRatio'] === 0.02 && (vo['jitterBufferDelay'] as PNetRow).n === 1 && (vo['jitterBufferDelay'] as PNetRow).max === 10 && vo['noSample'] === 1, vo);
        const js = JSON.stringify(tr);
        want('no nick, address, candidate or id in the transport report', !/SECRETNICK|secret\.example|wss:|192\.168|IT01A|CPxyz|ssrc/.test(js));
        /* the call sites: one funnel per direction, the existing pong and keepalive, no new getStats call in the voice core */
        const rd = (rel: string): string => { const f = path.join(root, rel); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
        const rg = rd('LMexpress/engine/core/boot/runtime-globals.ts'), pa = rd('LMexpress/engine/core/world/proto-account.ts'), ap = rd('LMexpress/engine/core/app/app-ppv7.ts'), wl = rd('LMexpress/engine/core/world/ws-lifecycle.ts');
        const sb = rd('LMexpress/standby-server.ts'), vr = rd('LMexpress/modules/voice/voice-core.ts');
        want('call sites: the bytes after a send, the native pong rtt(0, ...), relayOut, conn(s, w), the relay socket hooks, readVoiceQuality on the speaking poll\'s report; getStats() still 3 times',
            (rg.match(/clientProfiler\.net\.out\(sender, message\.byteLength\)/g) || []).length === 2 && /_lmPN\.rtt\(0, pongRtt, this\._lmPingApprox === true\)/.test(pa) && /net\.relayOut\(value\.byteLength\)/.test(ap) &&
            /clientProfiler\.net\.conn\(s, w\)/.test(wl) && /net\.relay\(isAltSock \? 1 : 0, event\.data\.byteLength\)/.test(sb) && /net\.rtt\(1, _lmRt\)/.test(sb) && /relayOpen\(isAlt \? 1 : 0\)/.test(sb) &&
            /relayClose\(isAlt \? 1 : 0\)/.test(sb) && /readVoiceQuality\(stats, p\.talk, qNet\)/.test(vr) && (vr.match(/getStats\(\)/g) || []).length === 3);
        net.reset();
        const t2 = T();
        want('a reset clears the scopes, relays, connection and Voice counts', Object.keys(t2['scopes'] as object).length === 0 && Object.keys((t2['relay'] as Record<string, object>)['sockets']!).length === 0 &&
            (t2['connection'] as Record<string, number>)['interruptions'] === 0 && (t2['voice'] as Record<string, number>)['samples'] === 0, t2);
        return true;
    });
    /* section 2: clientProfiler.capture, one contract over the owners: bounded duration, frozen stopped snapshot,
     * versioned report with its context at start and end, incomparable keys, counter deltas, GPU mode, the developer
     * mode independent, no player-identifying data, the old APIs unchanged */
    /* #225 review 2026-12-12 PROF-R13..R16 on the generated profiler-net.js (each fails on d3996ba495): R13 a stopped capture's scale
     * and transport reports stay as they were at the stop (live units, cells, connection and relay state and a later timing
     * mark change nothing), idle shows no live state; R14 a second stop keeps a manual capture's ownership (the developer
     * mode's start does not replace it); R15 the freeze recorder stops only the capture it started; R16 a lower incident cap
     * applies at once, the dropped counted; and the 3E baselines: a new connection starts a new round-trip baseline */
    check('PROF-R13..R16 frozen stopped scale / transport, idempotent stop, freeze recorder ownership and incident cap', (want) => {
        const E = netEnv(root);
        if (!E) return false;
        const { net, clock, W } = E, R = (): Record<string, unknown> => net.report() as unknown as Record<string, unknown>;
        const Z = (net as unknown as { freeze?: { on: boolean; start(o?: object): void; stop(): void; mark(): boolean; report(): Record<string, unknown>; reset(): void } }).freeze;
        if (!Z || !R()['scale']) return false;
        const marks: { name: string; startTime: number }[] = [];
        E.perf.getEntriesByType = (): { name: string; startTime: number }[] => marks.slice();
        let cs = 'open', rs = { mode: 'agile', transportOpen: true, protoReady: true, roomRegistered: true };
        Object.assign(W, { lmConnState: () => ({ state: cs }), ogarioWS: { getRelayState: () => rs }, spects: [] as object[] });
        const lm = W['legendmod'] as Record<string, unknown>;
        lm['cells'] = [{ id: 5, spectator: false }];
        clock.t = 1000; net.start();
        clock.t = 1100; marks.push({ name: 'lm:connection-open', startTime: 1100 });
        clock.t = 2000; net.stop();
        const a = JSON.stringify([R()['scale'], R()['transport']]);
        (W['spects'] as object[]).push({ player: true, slotId: 2, number: 12 });
        lm['cells'] = [{ id: 5, spectator: false }, { spectator: 12, _lmRawId: 5 }];
        cs = 'idle'; rs = { mode: 'off', transportOpen: false, protoReady: false, roomRegistered: false };
        marks.push({ name: 'lm:first-world-frame', startTime: 2500 });
        clock.t = 3000;
        const b = JSON.stringify([R()['scale'], R()['transport']]), b2 = JSON.stringify([R()['scale'], R()['transport']]);
        const tr = R()['transport'] as Record<string, Record<string, unknown> | unknown[]>;
        want('R13 stopped: scale and transport equal after live units, cells, connection, relay and a later mark changed, and on repeated reads; endpoint stop; no milestone after the stop',
            a === b && b === b2 && (R()['scale'] as Record<string, unknown>)['endpoint'] === 'stop' && (tr['connection'] as Record<string, unknown>)['state'] === 'open' &&
            ((tr['milestones'] as Record<string, unknown>[])[0] || {})['firstWorldFrameMs'] === null, a === b ? '' : [a, b]);
        net.reset();
        const sc = R()['scale'] as Record<string, Record<string, unknown> | string>, tr2 = R()['transport'] as Record<string, Record<string, unknown> | null>;
        want('R13 idle after a reset: endpoint none, no unit count, no estimate, no connection or relay state, no milestones', sc['endpoint'] === 'none' && (sc['units'] as Record<string, unknown>)['now'] === null &&
            (sc['duplicates'] as Record<string, unknown>)['available'] === false && tr2['connection']!['state'] === null && tr2['relay']!['mode'] === null && tr2['milestones'] === null, [sc['units'], tr2['connection'], tr2['relay']]);
        /* R14 */
        net.start(); net.stop();
        const ep1 = net.epoch, m1 = R()['manual'];
        net.stop();
        const m2 = R()['manual'];
        net.start(true);
        want('R14 a second stop keeps the stopped manual capture (manual), the developer mode start leaves it (same epoch, stopped)', m1 === true && m2 === true && net.epoch === ep1 && R()['state'] === 'stopped',
            [m1, m2, net.epoch - ep1, R()['state']]);
        net.stop(true); net.reset();
        /* R15 */
        Z.start();
        const e1 = net.epoch, own = R()['state'];
        net.start();
        const e2 = net.epoch;
        Z.stop();
        want('R15 the recorder started a capture, a later net.start took it over: freeze.stop leaves that one capturing', own === 'capturing' && e2 > e1 && R()['state'] === 'capturing' && !Z.on, [own, e2 - e1, R()['state']]);
        net.stop(); net.reset();
        Z.start();
        Z.stop();
        want('R15 the recorder alone: its stop ends the capture it started', R()['state'] === 'stopped', R()['state']);
        net.reset();
        /* R16: four incidents by hand (each mark seals the one before), a lower cap of 1 at the next start */
        const tm = new Map<number, { fn: () => void; at: number }>();
        let nextId = 1;
        W['setTimeout'] = (fn: () => void, d: number): number => { tm.set(nextId, { fn, at: clock.t + d }); return nextId++; };
        W['clearTimeout'] = (id: number): void => { tm.delete(id); };
        Z.reset();
        Z.start({ maxIncidents: 4 });
        for (let k = 0; k < 4; k++) { clock.t += 3000; Z.mark(); }
        Z.stop();
        const n4 = (Z.report()['incidents'] as unknown[]).length;
        Z.start({ maxIncidents: 1 });
        const rp = Z.report(), n1 = (rp['incidents'] as unknown[]).length;
        clock.t += 3000; Z.mark(); clock.t += 10000; Z.stop();
        const rq = Z.report(), runs = (rq['incidents'] as Record<string, number>[]).map((i) => i['run']);
        want('R16 4 kept, then the cap of 1 applies at the start (3 dropped) and after a new incident (1 kept, 4 dropped); each incident names its run',
            n4 === 4 && n1 === 1 && rp['dropped'] === 3 && (rq['incidents'] as unknown[]).length === 1 && rq['dropped'] === 4 && runs.length === 1 && typeof runs[0] === 'number', [n4, n1, rp['dropped'], rq['dropped'], runs]);
        Z.reset(); net.stop(); net.reset();
        /* 3E: the main round trip's variation does not span a new connection */
        const N = net as unknown as Record<string, (...a: unknown[]) => void>;
        net.start(); N['out']!(lm, 10);
        N['rtt']!(0, 50); N['conn']!('connecting', 'connect'); N['rtt']!(0, 150); N['rtt']!(0, 160);
        const ms = (R()['transport'] as Record<string, Record<string, Record<string, Record<string, PNetRow | null>>>>)['scopes']!['main'];
        const vrow = ms && ms['rtt'] ? ms['rtt']['variation'] : null;
        want('3E a new connection starts a new round-trip baseline: one variation (10), not 100', !!vrow && vrow.n === 1 && vrow.max === 10, vrow);
        return true;
    });
    /* #225 review 2026-12-12 (capture wrapper): a context key changed and changed back is still incomparable (the once-a-second
     * watch); the legacy rows and the freeze summary are those of the stop; a direct net.stop() ends the wrapper capture; a
     * capture without GPU after one with it stops that GPU capture; a reset while capturing keeps its GPU capture; the watch
     * interval goes with the stop */
    check('review capture wrapper: A to B to A incomparable, frozen legacy rows, direct net stop, GPU mode across start and reset, no interval left', (want) => {
        const E = profEnv(root);
        if (!E) return false;
        const { CP, clock, W, dms } = E, C = CP['capture'] as { state: string; start(o?: object): void; stop(): void; reset(): void; snapshot(): Record<string, unknown> } | undefined;
        if (!C) return false;
        const iv = new Map<number, () => void>();
        let nid = 1;
        Object.assign(W, { setInterval: (fn: () => void): number => { iv.set(nid, fn); return nid++; }, clearInterval: (id: number): void => { iv.delete(id); } });
        const tick = (): void => { for (const fn of [...iv.values()]) fn(); };
        const dr = { _lmPixi: { lost: false }, _lmPixiBackendOf: (): string => 'webgl', canvasWidth: 800, canvasHeight: 600, _lmGlGen: 1 };
        Object.assign(W, { drawRender: dr, devicePixelRatio: 1, OgVer: 3.6, spects: [] as object[] });
        Object.assign(E.doc, { visibilityState: 'visible' });
        C.start();
        const watching = iv.size;
        clock.t += 1000; dr.canvasWidth = 1024; tick(); clock.t += 1000; dr.canvasWidth = 800; tick();
        dms.showDevConsole = true; CP.recordFrame(5); dms.showDevConsole = false;
        C.stop();
        const a = C.snapshot(), leg0 = JSON.stringify(a['legacy']);
        want('a resize and back while capturing: incomparable [width]', a['comparable'] === false && JSON.stringify(a['incomparable']) === '["width"]', [a['comparable'], a['incomparable']]);
        dms.showDevConsole = true; for (let k = 0; k < 5; k++) CP.recordFrame(40); dms.showDevConsole = false;
        want('stopped: the legacy rows are those of the stop, the watch interval is gone', JSON.stringify(C.snapshot()['legacy']) === leg0 && watching === 1 && iv.size === 0, [leg0, JSON.stringify(C.snapshot()['legacy']), watching, iv.size]);
        C.reset();
        C.start(); CP.net.stop();
        want('a direct net.stop() ends the wrapper capture', C.state === 'stopped' && iv.size === 0, [C.state, iv.size]);
        C.reset();
        C.start({ gpu: true }); C.reset();
        const g1 = CP.gpuOn;
        C.stop(); C.start({});
        want('a reset while capturing keeps its GPU capture; the next capture without GPU stops it', g1 === 1 && CP.gpuOn === 0 && C.snapshot()['gpu'] === null, [g1, CP.gpuOn]);
        C.stop(); C.reset();
        return true;
    });
    /* #225 3F: the GPU scopes say why they are unavailable (WebGPU and the canvas backend: no safe timestamps, the
     * renderer's own query path refuses them; no extension), never 0; the on-demand resource snapshots: bounded to 32,
     * the stage walk bounded, the verdicts (a floor that keeps rising: potentialLeak; a cache that fills and stays:
     * boundedRetention; stable), no timer or listener after repeated cycles, counts only (no skin name or nick), the
     * comparison in the capture's snapshot only once taken */
    check('3F GPU availability reasons and resource snapshots: bounded, verdicts per key, no timers or listeners, privacy, in the capture', (want) => {
        const E = profEnv(root);
        if (!E) return false;
        const { CP, W } = E, R = CP['resources'] as { max: number; snapshot(l?: string): { label: string; values: Record<string, number | null>; playing: boolean }; list(): unknown[]; compare(): Record<string, unknown>; reset(): void } | undefined;
        if (!R) return false;
        const G = CP.gpu as unknown as { start(o?: object): void; unavailable(r: string): void; report(): Record<string, unknown>; reset(): void };
        G.start({ ms: 1000 }); G.unavailable('webgpu');
        const gr = G.report(), sc = gr['scopes'] as Record<string, unknown>;
        want('GPU on WebGPU: status unavailable, reason webgpu, not available, every scope null (never 0), counted once', gr['reason'] === 'webgpu' && gr['available'] === false && sc['grid'] === null && sc['stage'] === null &&
            (gr['counters'] as Record<string, number>)['unavailable'] === 1, [gr['status'], gr['reason'], sc]);
        G.reset();
        const glSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-gl.js'), 'utf8');
        want('the renderer refuses timer queries on a backend other than WebGL2 (unavailable with its kind) and without the extension', /if \(k !== 'webgl'\) \{\s*g\.unavailable\(k\);\s*return -1;\s*\}/.test(glSrc) && /g\.unavailable\('no-extension'\)/.test(glSrc));
        /* timers and listeners the resources may add (none expected) */
        let timers = 0, listeners = 0;
        Object.assign(W, { setTimeout: (): number => ++timers, addEventListener: (): void => { listeners++; } });
        const probes0 = E.probes.length;
        type Node = { visible?: boolean; children: Node[] };
        const tree = (n: number): Node => { const root0: Node = { children: [] }; for (let i = 0; i < n; i++) root0.children.push({ visible: i % 2 === 0, children: [] }); return root0; };
        const glText = new Map<string, number>(), skins: Record<string, number> = {}, lm = W['legendmod'] as Record<string, unknown>;
        Object.assign(lm, { cells: new Array(50), food: new Array(200), foodMulti: [], removedCells: [], viruses: new Array(5), indexedCells: { 1: {}, 2: {} }, playerCells: [{}], socket: { readyState: 1, bufferedAmount: 64 }, nick: 'SECRETNICK' });
        const px = { lost: false, stage: tree(99), bigTex: new Map(), removedTex: new Map() };
        Object.assign(W, {
            drawRender: { _lmPixi: px, glTextCache: glText, _lmMassTex: new Map(), _lmPixiTexMemEstimate: () => ({ labelAtlas: 4194304, labels: 0, skins: 1048576, slots: 0, fx: 0, virusShadows: 0, renderTargets: 0, total: 5242880 }) },
            application: { customSkinsCache: skins }, spects: [{ player: true, socket: { readyState: 1, bufferedAmount: 10 } }, { tile: 3, socket: { readyState: 3, bufferedAmount: 99 } }]
        });
        /* six join / play / leave cycles: glText grows by 30 each cycle even after the leave (a floor that rises),
         * the skins fill to 40 and stay, the cells come back to 50 */
        /* the Full Map tile queue (the global Spect): 2 messages waiting (5 slots each), 100 queued so far (cumulative) */
        const TQ = { q: new Array(15), head: 5, n: 100, bytes: 10, peakBytes: 20 }, GT = globalThis as unknown as Record<string, unknown>;
        GT['Spect'] = { _lmTQ: TQ };
        for (let cyc = 0; cyc < 6; cyc++) {
            for (const ph of ['join', 'play', 'leave']) {
                TQ.n += 50;
                const add = ph === 'play' ? 40 : 30;
                for (let i = 0; i < add; i++) glText.set('t' + glText.size, 1);
                for (let i = 0; i < 40; i++) skins['SECRETSKIN' + i] = 1;
                (lm['cells'] as unknown[]).length = ph === 'play' ? 400 : 50;
                R.snapshot(ph + cyc);
            }
        }
        const one = R.list()[0] as { values: Record<string, number | null>; playing: boolean; conn: string };
        want('a record: world, sockets (open ones and their backlog), texture estimate, caches, stage nodes, uploads; heap null without performance.memory; tile queue null without Spect',
            one.values['world.food'] === 200 && one.values['world.indexed'] === 2 && one.values['sockets.open'] === 2 && one.values['sockets.bufferedBytes'] === 74 && one.values['spects.tiles'] === 1 &&
            one.values['tex.totalBytes'] === 5242880 && one.values['cache.skins'] === 40 && one.values['pixi.nodes'] === 100 && one.values['pixi.shown'] === 51 && one.values['pixi.walkCut'] === 0 &&
            one.values['heap.usedBytesBeforeGc'] === null && one.values['tileQ.depth'] === 2 && one.values['cumulative.tileQueued'] === 150 && one.playing === true && one.conn === 'idle', [one.values, one.playing, one.conn]);
        const cmp = R.compare(), keys = cmp['keys'] as Record<string, { verdict: string; floors: number[] }>;
        want('verdicts: glText potentialLeak (its floor rises), skins and cells boundedRetention / stable as they are, food stable, the queued total cumulative (not a leak); potentialLeaks lists only glText',
            keys['cumulative.tileQueued']!.verdict === 'cumulative' && keys['cache.glText']!.verdict === 'potentialLeak' && keys['cache.skins']!.verdict === 'stable' && keys['world.cells']!.verdict === 'boundedRetention' && keys['world.food']!.verdict === 'stable' &&
            JSON.stringify(cmp['potentialLeaks']) === '["cache.glText"]' && cmp['schema'] === 'lm-resources' && cmp['version'] === 1,
            [keys['cache.glText'], keys['world.cells'], cmp['potentialLeaks']]);
        for (let i = 0; i < 30; i++) R.snapshot('x' + i);
        const c2 = R.compare();
        want('bounded: at most 32 records, the oldest dropped and counted', R.list().length === 32 && R.max === 32 && c2['snapshots'] === 32 && c2['dropped'] === 16, [R.list().length, c2['dropped']]);
        px.stage = tree(25000);
        const big = R.snapshot('big');
        want('the stage walk stops at 20000 nodes and says so', big.values['pixi.nodes'] === 20000 && big.values['pixi.walkCut'] === 1, big.values);
        want('no timer, interval or listener added by the snapshots', timers === 0 && listeners === 0 && E.probes.length === probes0, [timers, listeners, E.probes.length - probes0]);
        want('counts only: no skin name, cache key or nick in the records or the comparison', !/SECRETSKIN|SECRETNICK|"t1"/.test(JSON.stringify([R.list(), R.compare()])));
        Reflect.deleteProperty(GT, 'Spect');
        const C = CP['capture'] as { start(o?: object): void; stop(): void; snapshot(): Record<string, unknown> };
        C.start(); C.stop();
        const withR = C.snapshot()['resources'] as Record<string, unknown> | null;
        R.reset();
        /* #229 PROF-A01: a stopped capture keeps the comparison of its stop; a capture running after the reset has none */
        const keptR = C.snapshot()['resources'] as Record<string, unknown> | null;
        C.start();
        const noR = C.snapshot()['resources'];
        C.stop();
        want('the capture snapshot carries the comparison once snapshots were taken (a stopped one keeps it after a reset), null in a capture after the reset', !!withR && withR['schema'] === 'lm-resources' &&
            JSON.stringify(keptR) === JSON.stringify(withR) && noR === null && R.list().length === 0, [!!withR, !!keptR, noR]);
        return true;
    });
    /* #225 3G: the developer HUD's compact rows (net.hud(): null without a sample, never 0; the same HUD box with its theme
     * colours), capture.export() (bounded, versioned, sanitized, on request only), no timer or listener left after repeated
     * capture / freeze / resource cycles, and bench-client's comparability (an incomparable lm-profile capture makes the run
     * not valid; --ab's order, median and spread, refused metas, NOT RUN for a backend not drawn) */
    check('3G compact HUD rows, sanitized bounded export, no timers or listeners after cycles, bench-client A/B comparability', (want) => {
        const E = profEnv(root);
        if (!E) return false;
        const { CP, clock, W } = E, C = CP['capture'] as { start(o?: object): void; stop(): void; reset(): void; snapshot(): Record<string, unknown>; export?: () => string } | undefined;
        const N = CP.net as unknown as { hud?: () => Record<string, number | boolean | null>; rafIn(ts: number, w: number): number; rafSubmit(ts: number, t: number): void; rafOut(t0: number, f: boolean): void };
        if (!C || !C.export || !N.hud) return false;
        /* timers and listeners: made and cleared */
        const live = new Set<number>();
        let nid = 1, listeners = 0;
        Object.assign(W, {
            setInterval: (): number => { live.add(nid); return nid++; }, clearInterval: (id: number): void => { live.delete(id); },
            setTimeout: (): number => { live.add(nid); return nid++; }, clearTimeout: (id: number): void => { live.delete(id); },
            addEventListener: (): void => { listeners++; }
        });
        const dr = { _lmPixi: { lost: false }, _lmPixiBackendOf: (): string => 'webgl', canvasWidth: 800, canvasHeight: 600, _lmGlGen: 1 };
        Object.assign(W, { drawRender: dr, devicePixelRatio: 1, OgVer: 3.6, spects: [] as object[] });
        Object.assign(W['legendmod'] as object, { nick: 'SECRETNICK', ws: 'wss://secret.example:443', _connectSeq: 3 });
        const h0 = N.hud();
        want('hud with no sample: every row null (not 0)', h0['fps'] === null && h0['p99Interval'] === null && h0['rtt'] === null && h0['inputToSend'] === null && h0['stallsPerMinute'] === null && h0['worldAge'] === null, h0);
        C.start();
        let ts = 5000;
        for (let k = 0; k < 120; k++) { ts += k === 30 || k === 60 ? 150 : 1000 / 60; clock.t = ts; const t0 = N.rafIn(ts, 0); N.rafSubmit(ts, clock.t); clock.t += 1; N.rafOut(t0, false); }
        const h1 = N.hud();
        want('hud after 2 s of frames with two 150 ms stalls: FPS about 53, p99 interval over 100 ms, stalls per minute > 0', typeof h1['fps'] === 'number' && (h1['fps'] as number) > 45 && (h1['fps'] as number) < 62 &&
            (h1['p99Interval'] as number) >= 100 && (h1['stallsPerMinute'] as number) > 0, h1);
        const el = { innerHTML: '' };
        (CP as unknown as { hudEl: unknown }).hudEl = el;
        (CP as unknown as { _updateHUD(): void })._updateHUD();
        const html = el.innerHTML;
        want('the same HUD box gets the six rows (translated keys, theme colour for the divider)', ['game2.profFps', 'game2.profP99', 'game2.profRtt', 'game2.profI2s', 'game2.profStalls', 'game2.profAge'].every((k) => html.indexOf(k) >= 0) &&
            /var\(--lm-hud-mc/.test(html), html.slice(-400));
        (CP as unknown as { hudEl: unknown }).hudEl = null;
        C.stop();
        /* export: a context string with an address and an injected nick key are removed */
        (W['legendmod'] as Record<string, unknown>)['_connectSeq'] = 3;
        const ex = C.export(), parsed = JSON.parse(ex) as Record<string, unknown>;
        want('export: schema lm-profile-export v1, the report inside, at most 512 KiB, no nick, address or token', parsed['schema'] === 'lm-profile-export' && parsed['version'] === 1 &&
            !!parsed['report'] && ex.length <= 524288 && !/SECRETNICK|secret\.example|wss:/.test(ex), [parsed['schema'], ex.length]);
        /* repeated cycles leave nothing running */
        const R = CP['resources'] as { snapshot(l?: string): unknown; reset(): void };
        const Z = CP['freeze'] as { start(o?: object): void; stop(): void; reset(): void };
        for (let k = 0; k < 5; k++) {
            C.start({ ms: 1000, gpu: true }); Z.start(); R.snapshot('c' + k); clock.t += 500; Z.stop(); C.stop(); C.reset();
            CP.net.start(); CP.net.stop(); CP.net.reset();
        }
        CP.gpu.reset(); Z.reset(); R.reset();
        want('after 5 capture / GPU / freeze / resource cycles: no timer or interval left (the loop probe stopped as often as started), no listener added', live.size === 0 && listeners === 0 && !CP.netOn && E.probes.length === E.cleared, [live.size, listeners, E.probes.length, E.cleared]);
        /* bench-client (no Chrome: its pure functions) */
        const bcFile = path.join(root, 'developers', 'tests', 'lib', 'bench-client.js');
        const BC = require(bcFile) as Record<string, unknown>;
        if (typeof BC['abSummary'] !== 'function') { want('bench-client.js has the A/B functions', false); return true; }
        const pi = BC['profileIncomparable'] as (v: unknown) => string[] | null, rv = BC['repeatValid'] as (x: object, runs: object[]) => boolean;
        const row = (name: string, p50: number, extra?: object): Record<string, unknown> => Object.assign({ name, fps: 1000 / p50, frameMs: { p50, p95: p50 * 1.5, p99: p50 * 2 }, renderMs: { p50: p50 / 2, p95: p50 }, backend: 'pixi-webgl', profiler: { hud: false, net: false } }, extra || {});
        const bad = row('s', 10, { incomparable: pi({ schema: 'lm-profile', comparable: false, incomparable: ['width'] }) });
        want('an lm-profile capture with comparable false: its keys, the run not valid; a comparable one or another value: null', JSON.stringify(pi({ schema: 'lm-profile', comparable: false, incomparable: ['width'] })) === '["width"]' &&
            pi({ schema: 'lm-profile', comparable: true }) === null && pi({ x: 1 }) === null && !rv(bad, [bad]) && rv(row('s', 10), [row('s', 10)]));
        const ord = (BC['abOrder'] as (n: number) => string[])(3).join('');
        const sum = (BC['abSummary'] as (r: object[]) => Record<string, Record<string, Record<string, Record<string, number | null>> | Record<string, number | null> | number>>)([
            { variant: 'A', results: [row('s', 10)] }, { variant: 'B', results: [row('s', 12)] }, { variant: 'B', results: [row('s', 13)] }, { variant: 'A', results: [row('s', 11)] },
            { variant: 'A', results: [row('s', 30)] }, { variant: 'B', results: [bad] }]);
        const sA = (sum['s']!['A'] as Record<string, Record<string, number | null>>)['frameP50']!, sB = (sum['s']!['B'] as Record<string, Record<string, number | null>>)['frameP50']!;
        want('--ab: order A B B A A B; median and spread per variant of the valid runs (the incomparable one left out), delta B - A',
            ord === 'ABBAAB' && sA['median'] === 11 && sA['min'] === 10 && sA['max'] === 30 && sA['spread'] === 20 && sB['median'] === 12.5 && sB['n'] === 2 &&
            (sum['s']!['delta'] as Record<string, number | null>)['frameP50'] === 1.5 && sum['s']!['invalid'] === 1, [ord, sA, sB, sum['s']!['delta']]);
        const inc = BC['abIncomparable'] as (m: object[]) => string[], nr = BC['abNotRun'] as (r: string, d: string) => string | null;
        const m0 = { backend: 'pixi-webgl', gpu: 'G', canvas: '1600x900', dpr: 1, vsync: false, browser: '1', pixi: { renderer: 'webgl' } };
        want('metas: the same are comparable; another GPU or PixiJS renderer is refused; WebGPU requested and WebGL drawn is NOT RUN, the default PixiJS run on WebGL runs',
            inc([m0, { ...m0 }]).length === 0 && inc([m0, { ...m0, gpu: 'H' }]).join() === 'gpu' && inc([m0, { ...m0, pixi: { renderer: 'webgpu' } }]).join() === 'pixiRenderer' &&
            !!nr('pixi-webgpu', 'pixi-webgl') && nr('pixi', 'pixi-webgl') === null && !!nr('pixi-canvas', 'canvas2d'));
        return true;
    });
    check('capture contract: bounded, frozen, versioned, context and comparability, GPU mode, privacy', (want) => {
        const E = profEnv(root);
        if (!E) return false;
        const { CP, clock, W, dms } = E, C = CP['capture'] as { state: string; start(o?: object): void; stop(): void; reset(): void; snapshot(): Record<string, unknown> } | undefined;
        if (!C) return false;
        const dr = { _lmPixi: { lost: false }, _lmPixiBackendOf: (): string => 'webgl', canvasWidth: 800, canvasHeight: 600, _lmGlGen: 1 };
        Object.assign(W, { drawRender: dr, devicePixelRatio: 1, OgVer: 3.6, spects: [] as object[] });
        Object.assign(E.doc, { visibilityState: 'visible' });
        Object.assign(W['legendmod'] as object, { nick: 'SECRETNICK', ws: 'wss://secret.example:443', _connectSeq: 3 });
        C.start({ ms: 1000 });
        CP.net.tickRun(4); CP.counters.inc('textureUploads', 2);
        dms.showDevConsole = true; CP.recordFrame(3); dms.showDevConsole = false; CP.recordFrame(3);
        const on = [C.state, CP.netOn];
        clock.t += 1000;
        const a = C.snapshot(), ctx = a['context'] as { start: Record<string, unknown>; end: Record<string, unknown> };
        want('bounded 1000 ms: capturing (the developer mode on and off left it), stopped at its end; schema lm-profile v1, build 3.6, duration 1000, comparable, textureUploads +2, pixi-webgl live',
            on.join() === 'capturing,true' && a['schema'] === 'lm-profile' && a['version'] === 1 && a['state'] === 'stopped' && a['build'] === 3.6 && a['durationMs'] === 1000 && a['boundedMs'] === 1000 &&
            a['comparable'] === true && (a['counters'] as Record<string, number>)['textureUploads'] === 2 && ctx.start['renderer'] === 'pixi-webgl' && ctx.end['mode'] === 'live' && ctx.start['refreshSource'] === 'unknown' && a['gpu'] === null,
            [on, a['state'], a['durationMs'], a['comparable'], a['incomparable'], a['counters'], ctx.start]);
        const json = JSON.stringify(a);
        want('no nick, server address or token in the report', !/SECRETNICK|secret\.example|wss:/.test(json));
        clock.t += 5000; CP.counters.inc('textureUploads', 9);
        const b = C.snapshot();
        want('stopped: the snapshot is frozen (duration, counters, net sinceMs and textureUploads)', b['durationMs'] === 1000 && (b['counters'] as Record<string, number>)['textureUploads'] === 2 &&
            (b['net'] as PNetReport)['sinceMs'] === (a['net'] as PNetReport)['sinceMs'] && (b['net'] as PNetReport)['textureUploads'] === 2, [b['durationMs'], b['counters'], (b['net'] as PNetReport)['sinceMs']]);
        C.start({ gpu: true });
        const gOn = CP.gpuOn;
        dr.canvasWidth = 1024; (W['spects'] as object[]).push({ player: true }); CP.net.rafBreak();
        clock.t += 50; C.stop();
        const c = C.snapshot(), inc = c['incomparable'] as string[];
        want('a capture across a resize, a new unit and a hidden page: incomparable [width, units, visibility]; GPU mode: GPU capture on, its report there', gOn === 1 && c['comparable'] === false &&
            ['width', 'units', 'visibility'].every((k) => inc.indexOf(k) >= 0) && !!c['gpu'] && (c['gpu'] as Record<string, unknown>)['status'] === 'draining', [gOn, inc, c['gpu'] && (c['gpu'] as Record<string, unknown>)['status']]);
        C.reset();
        want('reset after a stop: idle, no duration; old APIs still answer (net.report, gpu.report, printReport)', C.state === 'idle' && C.snapshot()['durationMs'] === null && typeof CP.net.report().epoch === 'number' && !!CP.gpu.report() && (CP.printReport(), true), [C.state]);
        return true;
    });
    profiler229Checks(root, check);
    return out;
}
/* #229 PROF-A01..A05 (the profiling and benchmark correctness audit, comment 7675262411), each failing on 85b42f80f: A01 a
 * stopped capture read a later capture's net / GPU / resource data; A02 comparability held only the old jelly switch and
 * left out the refresh and visibility; A03 a GPU result past its slot age or the seal counted while the timer had not
 * run; A04 bench-client's profiler state did not see a GPU capture; A05 resource snapshots were shared mutable records, a
 * high-water mark and a cut or lost stage walk were judged as live values */
type Check229 = (id: string, run: (want: (what: string, c: boolean, got?: unknown) => void) => boolean) => void;
interface Cap229 { readonly state: string; start(o?: object): void; stop(): void; reset(): void; snapshot(): Record<string, unknown>; export(): string; context(): Record<string, unknown> }
type Gpu229 = PGpu;
type GRep229 = PGpuReport & { status: string; samples: number };
interface Res229Rec { label: string; values: Record<string, number | null> }
interface Res229 { snapshot(l?: string): Res229Rec; list(): Res229Rec[]; compare(): Record<string, unknown>; reset(): void }
function profiler229Checks(root: string, check: Check229): void {
    /* a capture over a WebGL PixiJS renderer, visible page */
    const capEnv = (E: ProfEnv): { C: Cap229; dr: Record<string, unknown> } => {
        const dr: Record<string, unknown> = { _lmPixi: { lost: false }, _lmPixiBackendOf: (): string => 'webgl', canvasWidth: 800, canvasHeight: 600, _lmGlGen: 1 };
        Object.assign(E.W, { drawRender: dr, devicePixelRatio: 1, OgVer: 3.6, spects: [] as object[] });
        Object.assign(E.doc, { visibilityState: 'visible' });
        return { C: E.CP['capture'] as Cap229, dr };
    };
    check('#229 PROF-A01 a stopped capture is one frozen report: later net / GPU / resource captures never leak in; a direct net.start / reset supersedes a running one', (want) => {
        const E = profEnv(root);
        if (!E || !E.CP['capture']) return false;
        const { CP, clock } = E, { C } = capEnv(E), G = CP.gpu as Gpu229, N = CP.net, R = CP['resources'] as Res229;
        const epOf = (s: Record<string, unknown>): number | null => s['net'] ? (s['net'] as PNetReport).epoch : null;
        C.start(); const epA = N.epoch; clock.t += 100; C.stop();
        const a1 = C.snapshot(), j1 = JSON.stringify(a1), x1 = C.export();
        /* later captures B of every owner: the role timing (start, reset, stop), a GPU capture, resource snapshots and a reset */
        N.start(); clock.t += 50; N.reset(); N.stop(); G.start(); R.snapshot('b'); R.reset(); R.snapshot('b2'); clock.t += 500;
        const a2 = C.snapshot();
        want('stopped A: its net epoch, duration and whole report unchanged after net.start / reset / stop B, gpu.start B and resource snapshots / reset; export repeatable',
            epOf(a1) === epA && epOf(a2) === epA && a2['durationMs'] === 100 && a2['resources'] === null && JSON.stringify(a2) === j1 && C.export() === x1,
            [epA, epOf(a1), epOf(a2), a2['durationMs'], a2['resources'] === null]);
        const m = C.snapshot();
        (m['net'] as Record<string, unknown>)['epoch'] = -1; ((m['context'] as Record<string, Record<string, unknown>>)['start']!)['width'] = -1; (m['incomparable'] as string[]).push('x');
        want('a caller changing a read report never changes the next read (detached)', JSON.stringify(C.snapshot()) === j1);
        G.reset(); R.reset(); C.reset();
        /* a direct net.stop() ends it; a later net.start() B does not reach its report */
        C.start(); const epS = N.epoch; clock.t += 20; N.stop();
        const s0 = C.snapshot(); N.start(); clock.t += 20; const s1 = C.snapshot(); N.stop();
        want('a direct net.stop(): stopped with its own epoch, unchanged after a net.start() B', s0['state'] === 'stopped' && epOf(s0) === epS && JSON.stringify(s1) === JSON.stringify(s0), [epS, epOf(s0), epOf(s1)]);
        C.reset();
        /* its own GPU drain completes the stopped report; a later GPU capture never does */
        C.start({ gpu: true });
        const gi = G.issue('stage', 1), gid = G.issueId(gi); G.ended(gi, gid); clock.t += 100; C.stop();
        const d0 = C.snapshot()['gpu'] as Record<string, unknown>;
        G.result(gi, 2e6, 1, gid);
        const d1 = C.snapshot()['gpu'] as Record<string, unknown>;
        G.start(); const bi = G.issue('stage', 1), bid = G.issueId(bi); G.ended(bi, bid); G.result(bi, 5e6, 1, bid);
        const d2 = C.snapshot(), g2 = d2['gpu'] as Record<string, unknown>, st2 = (g2['scopes'] as Record<string, PNetRow | null>)['stage'];
        want('GPU: its own drain completes the stopped report (draining, then 1 sample of 2 ms); a GPU capture B started before its seal is never read (same epoch and sample; gpuSuperseded, not comparable)',
            d0['status'] === 'draining' && d1['samples'] === 1 && g2['epoch'] === d0['epoch'] && g2['samples'] === 1 && !!st2 && st2.max === 2 &&
            (d2['incomparable'] as string[]).indexOf('gpuSuperseded') >= 0 && d2['comparable'] === false, [d0['status'], d1['samples'], d0['epoch'], g2['epoch'], st2, d2['incomparable']]);
        G.reset(); C.reset();
        C.start({ gpu: true }); clock.t += 100; C.stop(); clock.t += 1000;
        const e1 = C.snapshot(); G.start(); clock.t += 10; const e2 = C.snapshot();
        want('GPU drained and sealed: the stopped report keeps it; a later GPU capture changes nothing', (e1['gpu'] as Record<string, unknown>)['draining'] === false && JSON.stringify(e2) === JSON.stringify(e1),
            [(e1['gpu'] as Record<string, unknown>)['status'], (e2['gpu'] as Record<string, unknown>)['status']]);
        G.reset(); C.reset();
        /* the developer mode's automatic start / stop leave a capture made by hand; a direct start or reset supersedes it */
        C.start(); N.start(true); N.stop(true);
        const autoSt = C.state;
        clock.t += 10; N.start();
        const sp = C.snapshot();
        want('the automatic start / stop leave it capturing; a direct net.start() supersedes it: stopped, net null, incomparable superseded, the direct capture runs on',
            autoSt === 'capturing' && C.state === 'stopped' && sp['net'] === null && (sp['incomparable'] as string[]).indexOf('superseded') >= 0 && sp['comparable'] === false && CP.netOn === true,
            [autoSt, C.state, sp['net'] === null, sp['incomparable'], CP.netOn]);
        N.stop(); C.reset();
        C.start(); clock.t += 10; N.reset();
        const rs = C.state, rn = C.snapshot()['net'];
        want('a direct net.reset() supersedes it too', rs === 'stopped' && rn === null, [rs, rn === null]);
        N.stop(); C.reset();
        C.start(); clock.t += 10; C.stop();
        want('its own stop still ends the role timing', !CP.netOn && C.state === 'stopped', [CP.netOn, C.state]);
        C.reset();
        return true;
    });
    check('#229 PROF-A02 comparability: the effective cell physics mode, the refresh, visibility at the ends and between', (want) => {
        const E = profEnv(root);
        if (!E || !E.CP['capture']) return false;
        const { CP, clock, W } = E, { C, dr } = capEnv(E), dms = E.dms as unknown as Record<string, unknown>, doc = E.doc as unknown as Record<string, unknown>;
        const iv = new Map<number, () => void>();
        let nid = 1;
        Object.assign(W, { setInterval: (fn: () => void): number => { iv.set(nid, fn); return nid++; }, clearInterval: (id: number): void => { iv.delete(id); } });
        const look = (): void => { clock.t += 1000; for (const fn of [...iv.values()]) fn(); };
        /* a capture with a() before its start and b() inside it: its incomparable keys */
        const run = (a: () => void, b: () => void): string[] => { a(); C.start(); clock.t += 10; b(); clock.t += 10; C.stop(); const r = C.snapshot()['incomparable'] as string[]; C.reset(); return r; };
        const mode = (m: string) => (): void => { dms['cellPhysicsMode'] = m; dms['jellyPhisycs'] = m === 'jelly'; };
        const modes = ['classic', 'jelly', 'liquid'], bad: string[] = [];
        for (const a of modes) for (const b of modes) { const r = run(mode(a), mode(b)); if (a === b ? r.length !== 0 : r.indexOf('settings') < 0) bad.push(a + '>' + b + ':' + r.join('/')); }
        want('cell physics: every change between classic, jelly and liquid (both directions; classic and liquid share jellyPhisycs false) is incomparable [settings]; the same mode stays comparable', !bad.length, bad);
        const GT = globalThis as unknown as Record<string, unknown>;
        let calls = 0;
        GT['lmCellPhysicsOf'] = (s: Record<string, unknown>): unknown => { calls++; return s['cellPhysicsMode']; };
        mode('liquid')();
        const ctx = C.context();
        Reflect.deleteProperty(GT, 'lmCellPhysicsOf');
        want('the settings owner\'s reader (map-settings.js lmCellPhysicsOf) gives the mode in the context', calls >= 1 && String(ctx['settings']).split(',').indexOf('liquid') >= 0, [calls, ctx['settings']]);
        const N = CP.net as unknown as { expectedRafHz(): number | null }, hz0 = N.expectedRafHz;
        let hz: number | null = 60;
        N.expectedRafHz = (): number | null => hz;
        const r60 = run(() => { hz = 60; }, () => { hz = 144; }), rUn = run(() => { hz = null; }, () => { hz = 144; }), rSame = run(() => { hz = 144; }, () => { });
        N.expectedRafHz = hz0;
        want('refresh: 60 -> 144 Hz incomparable [refreshHz]; unknown -> configured [refreshHz, refreshSource]; the same refresh comparable', r60.indexOf('refreshHz') >= 0 && rUn.indexOf('refreshSource') >= 0 && rSame.length === 0, [r60, rUn, rSame]);
        const rh = run(() => { doc['visibilityState'] = 'hidden'; }, () => { });
        doc['visibilityState'] = 'visible';
        const rb = run(() => { }, () => { doc['visibilityState'] = 'hidden'; look(); doc['visibilityState'] = 'visible'; });
        want('visibility: hidden at the start and the end with no frame, and hidden and back between two watch looks, are incomparable [visibility]', rh.indexOf('visibility') >= 0 && rb.indexOf('visibility') >= 0, [rh, rb]);
        const rf = run(() => { dms['fpsLimit'] = 0; }, () => { dms['fpsLimit'] = 60; });
        dms['fpsLimit'] = 0;
        const ra = run(() => { dms['glAntialias'] = false; }, () => { dms['glAntialias'] = true; });
        dms['glAntialias'] = false;
        const rn = run(() => { }, () => { dr['_lmPixiBackendOf'] = (): string => 'canvas'; });
        dr['_lmPixiBackendOf'] = (): string => 'webgl';
        const px = dr['_lmPixi'] as Record<string, unknown>, rl = run(() => { }, () => { px['lost'] = true; });
        px['lost'] = false;
        const same = run(() => { }, () => { });
        want('the FPS cap, anti-aliasing, the backend actually drawing (pixi-canvas) and a lost PixiJS (canvas2d) are incomparable; an identical workload stays comparable',
            rf.indexOf('fpsCap') >= 0 && ra.indexOf('settings') >= 0 && rn.indexOf('renderer') >= 0 && rl.indexOf('renderer') >= 0 && same.length === 0, [rf, ra, rn, rl, same]);
        want('no watch interval left', iv.size === 0, iv.size);
        return true;
    });
    check('#229 PROF-A03 GPU results: the time advanced first; a result past its slot age or the seal never counts, its timeout counted once', (want) => {
        const E = profEnv(root), glFile = path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-gl.js');
        if (!E || !fs.existsSync(glFile)) return false;
        const { CP, clock, W } = E, g = CP.gpu as Gpu229, R = (): GRep229 => g.report() as GRep229;
        /* the one-shot timers are kept, never run (a stall, a background tab) */
        let timers = 0;
        Object.assign(W, { setTimeout: (): number => ++timers, clearTimeout: (): void => { } });
        const one = (label: string): [number, number] => { const i = g.issue(label, 1), id = g.issueId(i); g.ended(i, id); return [i, id]; };
        const t0 = clock.t;
        g.start({ ms: 100 });
        const [i0, id0] = one('stage');
        clock.t = t0 + 1400; g.result(i0, 2e6, 1, id0);
        const r0 = R();
        want('the audit\'s case: a result 1400 ms after its issue (window end +100, seal due +1100, no timer run): no sample, sealed, timeout 1, late 0',
            r0.samples === 0 && r0.scopes['stage'] === null && r0.sealed && r0.counters['timeout'] === 1 && r0.counters['late'] === 0, [r0.samples, r0.sealed, r0.counters]);
        g.start();
        const [i1, id1] = one('grid'); clock.t += 50; g.result(i1, 1e6, 1, id1);
        want('a result before the deadline counts', R().samples === 1 && R().counters['timeout'] === 0, [R().samples, R().counters]);
        const [i2, id2] = one('ghost'); clock.t += 1000; g.result(i2, 1e6, 1, id2);
        const atAge = R().scopes['ghost'];
        const [i3, id3] = one('stage'); clock.t += 1001; g.result(i3, 1e6, 1, id3);
        const r3 = R();
        want('slot age: a result at exactly 1 s counts; past 1 s it is the slot\'s timeout (once: no stale, no late), the window still open',
            !!atAge && atAge.n === 1 && r3.scopes['stage'] === null && r3.counters['timeout'] === 1 && r3.counters['stale'] === 0 && r3.counters['late'] === 0 && r3.on, [atAge, r3.scopes['stage'], r3.counters]);
        const [i4, id4] = one('grid'); clock.t += 1001; g.frame();
        const to = R().counters['timeout'];
        g.result(i4, 1e6, 1, id4);
        want('a result of a slot the frame already timed out is counted nowhere again', R().counters['timeout'] === to && R().counters['stale'] === 0 && R().counters['late'] === 0, R().counters);
        const t5 = clock.t;
        g.start({ ms: 100 }); clock.t = t5 + 99;
        const [i5, id5] = one('stage'), [i6, id6] = one('grid');
        clock.t = t5 + 1099; g.result(i5, 1e6, 1, id5);
        const drainN = R().samples, drainSt = R().status;
        clock.t = t5 + 1100; g.result(i6, 1e6, 1, id6);
        const r6 = R();
        want('draining: a result 1 ms before the seal counts; one at the seal\'s time is the seal\'s timeout (no sample, not late)',
            drainN === 1 && drainSt === 'draining' && r6.samples === 1 && r6.sealed && r6.counters['timeout'] === 1 && r6.counters['late'] === 0, [drainN, drainSt, r6.samples, r6.sealed, r6.counters]);
        const tm = timers;
        g.result(i6, 1e6, 1, id6); g.frame();
        const iss = g.issue('stage', 1);
        want('after the seal: no new issue, no sample, no new timer', iss === -1 && R().samples === 1 && timers === tm, [iss, R().samples, timers - tm]);
        const [i7, id7] = (g.start(), one('ghost'));
        g.reset(); g.result(i7, 1e6, 1, id7);
        want('a result from before a reset is never a sample', R().samples === 0 && R().scopes['ghost'] === null, R());
        /* the renderer polls before issue() (render-pixi-gl.js) after a stall: mocked WebGL2 as in PROF-04 */
        const ext = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };
        interface MQ { avail: boolean; ns: number }
        const qs: MQ[] = [];
        let active: MQ | null = null;
        const gl = {
            QUERY_RESULT_AVAILABLE: 0x8867, QUERY_RESULT: 0x8866, CURRENT_QUERY: 0x8865,
            isContextLost: (): boolean => false, getExtension: (n: string): object | null => n === 'EXT_disjoint_timer_query_webgl2' ? ext : null,
            getQuery: (): MQ | null => active, createQuery: (): MQ => { const q = { avail: false, ns: 0 }; qs.push(q); return q; },
            beginQuery: (_t: number, q: MQ): void => { active = q; q.avail = false; }, endQuery: (): void => { active = null; },
            getParameter: (): boolean => false, getQueryParameter: (q: MQ, p: number): boolean | number => p === 0x8867 ? q.avail : q.ns, deleteQuery: (): void => { }
        };
        const sb: Record<string, unknown> = { drawRender: {}, clientProfiler: CP, _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2)) };
        sb['window'] = sb;
        vm.createContext(sb);
        vm.runInContext(fs.readFileSync(glFile, 'utf8'), sb, { filename: 'render-pixi-gl.js' });
        const D = sb['drawRender'] as { _lmTimerBegin(P: object, l: string): number; _lmTimerEnd(P: object, i: number): void; _lmPixiBackendOf(): string; _lmGlGen: number };
        D._lmPixiBackendOf = (): string => 'webgl'; D._lmGlGen = 1;
        const P: Record<string, unknown> = { gl, frameN: 1, lost: false }, t8 = clock.t;
        g.start({ ms: 100 });
        const n0 = D._lmTimerBegin(P, 'stage');
        if (n0 >= 0) D._lmTimerEnd(P, n0);
        clock.t = t8 + 1400; qs[0]!.avail = true; qs[0]!.ns = 2e6;
        P['frameN'] = 2;
        const n1 = D._lmTimerBegin(P, 'grid'), r8 = R();
        want('the renderer polling first after a stall (window and seal passed, no timer run): the result not counted, no new query, the capture sealed with its timeout',
            n0 === 0 && n1 === -1 && r8.samples === 0 && r8.sealed && r8.counters['timeout'] === 1 && qs.length === 1, [n0, n1, r8.samples, r8.sealed, r8.counters, qs.length]);
        g.reset();
        return true;
    });
    check('#229 PROF-A04 bench-client profiler state: a GPU capture (capturing or draining), a capture between the reads or an unreadable state invalidates a repeat; CPU-profiled runs labelled', (want) => {
        const bcFile = path.join(root, 'developers', 'tests', 'lib', 'bench-client.js');
        if (!fs.existsSync(bcFile)) return false;
        const BC = require(bcFile) as Record<string, unknown>;
        const expr = BC['PROF_EXPR'] as string, parse = BC['parseProfiler'] as (v: unknown) => Record<string, unknown> | null;
        const of = BC['profilerOf'] as (a: unknown, b: unknown) => Record<string, unknown> | null, on = BC['profilerOn'] as (p: unknown) => boolean, rv = BC['repeatValid'] as (x: object, runs: object[]) => boolean;
        /* PROF_EXPR in a page with clientProfiler cp */
        const page = (cp: unknown): Record<string, unknown> | null => { const sb: Record<string, unknown> = { clientProfiler: cp }; sb['window'] = sb; vm.createContext(sb); return parse(JSON.parse(vm.runInContext(expr, sb) as string)); };
        const prof = (gpuOn: number, ne = 3, ge = 2): object => ({ isEnabled: (): boolean => false, netOn: false, gpuOn, net: { epoch: ne }, gpu: { report: (): object => ({ epoch: ge }) } });
        const off = page(prof(0)), cap = page(prof(1)), drain = page(prof(2));
        want('PROF_EXPR: a GPU-only capture, capturing or draining, is on; all off is off', !on(off) && on(cap) && on(drain), [off, cap, drain]);
        const row = (p: unknown): Record<string, unknown> => ({ name: 's', fps: 100, frameMs: { p50: 10, p95: 15, p99: 20 }, renderMs: { p50: 5, p95: 10 }, backend: 'pixi-webgl', profiler: p });
        const valid = (p: unknown): boolean => rv(row(p), [row(p)]);
        want('repeatValid: off accepted (also an older record of hud / net only); GPU capturing or draining at either read rejected',
            valid(of(off, off)) && valid({ hud: false, net: false }) && !valid(of(off, cap)) && !valid(of(drain, off)), [of(off, cap), of(drain, off)]);
        const movedN = of(page(prof(0, 3, 2)), page(prof(0, 4, 2))), movedG = of(page(prof(0, 3, 2)), page(prof(0, 3, 5)));
        want('a capture started and stopped between the two reads (the role timing or the GPU epoch moved): invalid', !valid(movedN) && !valid(movedG), [movedN, movedG]);
        const un = parse(undefined), garbled = parse({ x: 1 });
        want('a state that could not be read is unavailable (not proof of off): invalid; no profiler in the page (null) stays null', !valid(un) && !valid(garbled) && !valid(of(off, un)) && parse(null) === null && of(null, null) === null, [un, garbled]);
        const ab = (BC['abSummary'] as (r: object[]) => Record<string, Record<string, unknown>>)([{ variant: 'A', results: [row(of(off, off))] }, { variant: 'B', results: [row(of(off, drain))] }]);
        want('--ab: the GPU-instrumented row is left out as invalid', ab['s']!['invalid'] === 1, ab['s']);
        const io = BC['instrumentedOf'] as ((c: boolean) => string[]) | undefined, ref = BC['abRefused'] as ((a: string[]) => string | null) | undefined;
        const meta = { label: 'x', repo: 'r', head: 'h', browser: '1', gpu: 'G', canvas: '1x1', dpr: 1, scale: 1, vsync: false, warm: 1, measure: 1, repeat: 1, compare: null, calibrationMs: 1, calibrationGpuMs: 1,
            settings: null, refreshHz: null, pixi: null, cpu: null, aa: null, adapter: null, errors: [], profiler: of(off, drain), instrumented: io ? io(true) : [] };
        const md = (BC['summaryMd'] as (m: object, r: object[]) => string)(meta, []);
        want('--profile runs: meta.instrumented cdp-cpu-profile, the report says instrumented and names a GPU-only profiler; --ab refuses --profile',
            !!io && io(true).join() === 'cdp-cpu-profile' && io(false).length === 0 && /instrumented: cdp-cpu-profile/.test(md) && /live profiler: ON \(gpu\)/.test(md) &&
            !!ref && !!ref(['--ab', 'x', '--profile']) && ref(['--ab', 'x']) === null, md.split('\n').filter((l) => /profiler|instrumented/.test(l)));
        return true;
    });
    check('#229 PROF-A05 resource snapshots: detached records; a high-water mark and a cut stage walk are not live growth; unknown is null, never 0', (want) => {
        const E = profEnv(root);
        if (!E || !E.CP['resources']) return false;
        const { CP, W } = E, R = CP['resources'] as Res229;
        const s = R.snapshot('test');
        s.values['world.cells'] = 999; s.label = 'changed';
        R.list()[0]!.values['world.cells'] = 777; R.list()[0]!.label = 'changed2';
        const k = (R.compare()['keys'] as Record<string, Record<string, unknown>>)['world.cells']!;
        want('a caller changing snapshot() / list() results changes neither the history nor compare()', R.list()[0]!.values['world.cells'] === null && R.list()[0]!.label === 'test' && k['n'] === 0 && k['max'] === null, [R.list()[0], k]);
        for (let i = 0; i < 33; i++) R.snapshot('s' + i);
        const c34 = R.compare(), kept = R.list().length;
        R.reset();
        want('34 snapshots: 32 kept, 2 dropped; a reset empties the history', kept === 32 && c34['dropped'] === 2 && R.list().length === 0 && R.compare()['snapshots'] === 0, [kept, c34['dropped']]);
        interface Node { children: Node[] }
        const tree = (n: number): Node => { const r: Node = { children: [] }; for (let i = 1; i < n; i++) r.children.push({ children: [] }); return r; };
        const px: Record<string, unknown> = { lost: true, stage: tree(50) };
        W['drawRender'] = { _lmPixi: px };
        const lostV = R.snapshot('lost').values;
        px['lost'] = false; Reflect.deleteProperty(px, 'stage');
        const noStage = R.snapshot('nostage').values;
        want('a lost renderer or no stage: pixi.nodes / shown / walkCut null (unknown), never 0', lostV['pixi.nodes'] === null && lostV['pixi.shown'] === null && lostV['pixi.walkCut'] === null && noStage['pixi.nodes'] === null, [lostV['pixi.nodes'], noStage['pixi.nodes']]);
        R.reset();
        const TQ = { q: [] as unknown[], head: 0, n: 0, bytes: 0, peakBytes: 0 }, GT = globalThis as unknown as Record<string, unknown>;
        GT['Spect'] = { _lmTQ: TQ };
        for (let i = 0; i < 9; i++) { TQ.bytes = i * 300000; TQ.peakBytes = i * 300000; px['stage'] = tree(4000 * (i + 1)); R.snapshot('g' + i); }
        Reflect.deleteProperty(GT, 'Spect');
        const ck = R.compare(), keys = ck['keys'] as Record<string, { verdict: string }>, leaks = ck['potentialLeaks'] as string[];
        want('a rising high-water mark (tileQ.peakBytes) is highWater, not a leak, while the live tileQ.bytes rising the same way stays potentialLeak; a stage walk cut at 20000 makes pixi.nodes / shown incomplete, not a leak',
            keys['tileQ.peakBytes']!.verdict === 'highWater' && leaks.indexOf('tileQ.peakBytes') < 0 && keys['tileQ.bytes']!.verdict === 'potentialLeak' && leaks.indexOf('tileQ.bytes') >= 0 &&
            keys['pixi.nodes']!.verdict === 'incomplete' && keys['pixi.shown']!.verdict === 'incomplete' && leaks.indexOf('pixi.nodes') < 0,
            [keys['tileQ.peakBytes'], keys['tileQ.bytes'], keys['pixi.nodes'], leaks]);
        R.reset(); Reflect.deleteProperty(W, 'drawRender');
        return true;
    });
}
/* the profiler's in-memory checks (--check and --profiler): clientProfiler.net and clientProfiler.gpu on a fake
 * clock, then the #225 regression checks; prints ok / FAIL lines, returns the number of failed checks */
function profilerChecks(root: string): number {
    let bad = 0;
    const ok = (name: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + name); if (!c) bad++; };
    const guard = (fn: (r: string) => string[] | null): string[] | null => { try { return fn(root); } catch (e) { return ['threw: ' + (e instanceof Error ? e.message : String(e))]; } };
    const pnetBad = guard(profilerNetFailures);
    if (pnetBad === null) console.log('UNCHECKED (no profiler-net.js) clientProfiler.net on a fake clock');
    else ok('clientProfiler.net (profiler-net.js) on a fake clock: capture epoch, phases, problems, outer scopes, RAF rows at 144 Hz and their breaks, setExpectedRafHz, per-capture baselines, the main gate, receipts and accepted worlds, the input split, the committed-aim token, the outgoing backlog (outBuffered) and the captcha rows', !pnetBad.length);
    for (const e of pnetBad || []) console.log('     ' + e);
    const pgpuBad = guard(profilerGpuFailures);
    if (pgpuBad === null) console.log('UNCHECKED (no clientProfiler.gpu) the GPU scopes owner on a fake clock');
    else ok('clientProfiler.gpu (profiler.js) on a fake clock: off, the ring of 8, unavailable rows null, stale (generation, role timing epoch, capture), age timeout, the window (frames, ms), the seal and late results', !pgpuBad.length);
    for (const e of pgpuBad || []) console.log('     ' + e);
    for (const [id, fails] of profiler225Failures(root)) {
        const name = id.charAt(0) === '#' ? id : '#225 ' + id;
        if (fails === null) { console.log('UNCHECKED (not in this root) ' + name); continue; }
        ok(name, !fails.length);
        for (const e of fails) console.log('     ' + e);
    }
    return bad;
}
/* The negative control (c77-8), in a fresh environment of the parent: a passive, non-queued Spect (no
 * connect()) commits the 9-byte empty world update (the short-literal wire) and refuses it cut to 8
 * bytes: one bad update, no decode error, the ledger not OK (one invalid). Only two packets: a third
 * malformed one would renew. null: a root without the production world reader. */
function verifyWireAcceptance(root: string): string[] | null {
    const env = makeEnv(loadSource(root)), { W, LM, api, clock } = env, probe = walkProbe(env.world);
    if (!probe) return null;
    const sp = Object.create(api.Spect.prototype) as SpectInstance;
    (sp as unknown as SpectProto).resetConnectionState();
    Object.assign(sp, {
        number: 1, player: false, tile: null, slotId: 0, integrity: true, connectionGeneration: 1, active: null, nick: '', socket: { readyState: 1, send() { } }, connectionOpened: true,
        clientKey: 7, protocolKey: KEY ^ 31116, clientVersion: 31116, mapOffsetFixed: true, _lmOri: 'VERIFIED', foodCalibrated: true, _lmOwn: [], _lmLife: 1, closedByUser: false, ws: LM.ws, playerCellIDs: []
    });
    W.spects.push(sp);
    const src = acceptSource(sp, 'spect', watchAcceptance(sp, 0, 2, () => false, probe)), f: string[] = [];
    const empty = Buffer.from([16, 0, 0, 0, 0, 0, 0, 0, 0]);
    const m1: AcceptEvent = { data: wire(empty, KEY), at: clock.t };
    src.watch.offer(0, m1);
    sp.onmessage(m1);
    const one = acceptResult(src);
    if (one.evidence.measured.committed !== 1 || one.badUpdates !== 0 || one.decodeErrors !== 0) f.push('the 9-byte empty update: committed ' + one.evidence.measured.committed + ', bad +' + one.badUpdates + ', decode +' + one.decodeErrors + ' (want 1, 0, 0)');
    clock.t += 40;
    const m2: AcceptEvent = { data: wire(empty.subarray(0, 8), KEY), at: clock.t };
    src.watch.offer(1, m2);
    sp.onmessage(m2);
    const two = acceptResult(src), c = two.evidence.measured;
    const want: [string, number, number][] = [['planned', c.planned, 2], ['offered', c.offered, 2], ['handled', c.handled, 2], ['committed', c.committed, 1], ['refused', c.refused, 1],
        ['faults', c.faults, 0], ['invalid', c.invalid, 1], ['missing', c.missing, 0], ['bad updates', two.badUpdates, 1], ['decode errors', two.decodeErrors, 0], ['walks', two.evidence.walks ?? -1, 2]];
    for (const [k, got, w] of want) if (got !== w) f.push('cut to 8 bytes: ' + k + ' ' + got + ', want ' + w);
    if (acceptanceOK(two.evidence)) f.push('cut to 8 bytes: the ledger is OK, want not OK');
    return f;
}
/* the profiler's native role counts of a timed plain child: each source's role by the profiler's own
 * rule (profiler.ts role(): player ? (multiboxPlayerEnabled === number ? unitCtl : unit) : tile != null ?
 * tile : spect) with the fixture values, its messages on the even rounds (the role timing on); main 0
 * (ws-client.js is not loaded) */
function expectedProfileCounts(s: string, warm: number, ticks: number): Record<string, number> {
    const even = ticks - oddRounds(warm, ticks), out: Record<string, number> = { main: 0 };
    plan(s).forEach((c, k) => {
        const role = c.player ? (MB_PLAYER === k + 1 ? 'unitCtl' : 'unit') : c.tile != null ? 'tile' : 'spect';
        out[role] = (out[role] || 0) + even;
    });
    return out;
}
function profileFailures(x: ChildRes, s: string, warm: number, ticks: number, run: number): string[] {
    const f: string[] = [], tag = s + ' run ' + run + ': ', roles = x.net && x.net.roles;
    if (!roles) return [tag + 'no clientProfiler.net report'];
    const want = expectedProfileCounts(s, warm, ticks);
    for (const k of Object.keys(roles)) if (!Object.hasOwn(want, k)) f.push(tag + 'unexpected profiler role ' + k);
    for (const [k, n] of Object.entries(want)) {
        const r = Object.hasOwn(roles, k) ? roles[k] : undefined, cb = r && r.cb ? r.cb.n : 0, ap = r && r.apply ? r.apply.n : 0;
        if (k === 'main') {
            if (cb || ap || (r && r.errors)) f.push(tag + 'main counted (cb ' + cb + ', apply ' + ap + '), want 0');
            continue;
        }
        if (cb !== n || ap !== n) f.push(tag + k + ' cb n ' + cb + ', apply n ' + ap + ', want ' + n);
        if (!r || r.errors !== 0) f.push(tag + k + ' errors ' + (r ? r.errors : 'no row') + ', want 0');
    }
    return f;
}

/* ---------------------------------------------------------------- CPU profile (--profile) */
/* one delivery function per role: every sample's stack carries its role (V8 reports inlined frames
 * too), so self time is split by the stack, not by time windows of another clock */
type ProfRole = RoleName | 'other';
type Delivery = (sp: SpectInstance, m: { data: ArrayBuffer; at: number }) => void;
function profRoleMain(sp: SpectInstance, m: { data: ArrayBuffer; at: number }): void { sp.onmessage(m); }
function profRoleUnit(sp: SpectInstance, m: { data: ArrayBuffer; at: number }): void { sp.onmessage(m); }
function profRoleSpect(sp: SpectInstance, m: { data: ArrayBuffer; at: number }): void { sp.onmessage(m); }
function profRoleTile(sp: SpectInstance, m: { data: ArrayBuffer; at: number }): void { sp.onmessage(m); }
const PROF_ROLE: Record<RoleName, Delivery> = { main: profRoleMain, unit: profRoleUnit, spect: profRoleSpect, tile: profRoleTile };
const NET_ROLES: readonly RoleName[] = ['main', 'unit', 'spect', 'tile'];
const PROF_ROLES: readonly ProfRole[] = [...NET_ROLES, 'other'];
const PROF_MARKER = new Map<string, RoleName>(NET_ROLES.map((r): [string, RoleName] => [PROF_ROLE[r].name, r]));
interface ProfileRole { totalMs: number; top: { fn: string; loc: string; selfMs: number }[] }
interface ProfileRes { scenario: string; conns: number; errors: number; consoleErrors: string[]; sampledMs: number; roles: Partial<Record<ProfRole, ProfileRole>> }
const PROF_TOP = 20;
/* self time per role and function: a node's role is its nearest marker frame (itself or above),
 * none (GC, (program), (idle), the loop itself) is 'other'; sample i lasts until sample i + 1 */
function profileTop(p: inspector.Profiler.Profile): { sampledMs: number; roles: ProfileRes['roles'] } {
    const byId = new Map<number, inspector.Profiler.ProfileNode>(), parent = new Map<number, number>(), roleOf = new Map<number, ProfRole>();
    for (const n of p.nodes) { byId.set(n.id, n); for (const c of n.children || []) parent.set(c, n.id); }
    const role = (id: number): ProfRole => {
        const known = roleOf.get(id);
        if (known) return known;
        const n = byId.get(id), up = parent.get(id);
        const r: ProfRole = (n && PROF_MARKER.get(n.callFrame.functionName)) || (up === undefined ? 'other' : role(up));
        roleOf.set(id, r);
        return r;
    };
    const self = new Map<ProfRole, Map<string, { fn: string; loc: string; us: number }>>(), total = new Map<ProfRole, number>();
    const samples = p.samples || [], deltas = p.timeDeltas || [];
    let sampled = 0;
    for (let i = 0; i < samples.length; i++) {
        const n = byId.get(samples[i]!), us = deltas[i + 1] ?? 0;
        if (!n) continue;
        const r = role(n.id), cf = n.callFrame;
        const fn = cf.functionName || '(anonymous)', loc = cf.lineNumber < 0 ? '-' : (cf.url ? path.basename(cf.url) : 'body') + ':' + (cf.lineNumber + 1), key = fn + '\t' + loc;
        let m = self.get(r);
        if (!m) self.set(r, m = new Map());
        const e = m.get(key);
        if (e) e.us += us; else m.set(key, { fn, loc, us });
        total.set(r, (total.get(r) || 0) + us);
        sampled += us;
    }
    const roles: ProfileRes['roles'] = {};
    for (const r of PROF_ROLES) {
        const m = self.get(r);
        if (!m) continue;
        const top = [...m.values()].sort((a, b) => b.us - a.us).slice(0, PROF_TOP).map((e) => ({ fn: e.fn, loc: e.loc, selfMs: e.us / 1000 }));
        roles[r] = { totalMs: (total.get(r) || 0) / 1000, top };
    }
    return { sampledMs: sampled / 1000, roles };
}
/* --child S --profile: the warm rounds unprofiled, then the measured rounds under the CPU profiler
 * (clientProfiler.net stays off: the production path without the role timing) */
function profileChild(o: NetBenchOptions): void {
    const { env, conns, total } = buildConns(o);
    const { clock } = env;
    for (let t = 0; t < o.warm; t++) {
        clock.t += 40;
        for (const c of conns) c.sp.onmessage({ data: c.packets[t]!, at: clock.t });
    }
    const s = new inspector.Session();
    s.connect();
    s.post('Profiler.enable', () => s.post('Profiler.setSamplingInterval', { interval: 100 }, () => s.post('Profiler.start', () => {
        for (let t = o.warm; t < total; t++) {
            clock.t += 40;
            for (const c of conns) PROF_ROLE[c.role](c.sp, { data: c.packets[t]!, at: clock.t });
        }
        s.post('Profiler.stop', (err, res) => {
            s.disconnect();
            if (err) throw err;
            let errors = 0;
            for (const c of conns) errors += c.sp._lmDecodeErrors || 0;
            const out: ProfileRes = Object.assign({ scenario: o.child, conns: conns.length, errors, consoleErrors: env.errors }, profileTop(res.profile));
            process.stdout.write(JSON.stringify(out));
        });
    })));
}
/* --profile: one profile child per scenario after the plain table, the top functions per role */
function profileMain(o: NetBenchOptions, list: readonly string[]): void {
    for (const s of list) {
        const args = [__filename, '--child', s, '--profile', '--warm', String(o.warm), '--ticks', String(o.ticks)].concat(o.root ? ['--root', o.root] : []);
        const res: ProfileRes = JSON.parse(String(cp.execFileSync(process.execPath, args, { maxBuffer: 1 << 26 })));
        console.log('profile ' + s + ': ' + res.conns + ' connections, ' + o.ticks + ' rounds, ' + res.sampledMs.toFixed(1) + ' ms sampled (100 us), role timing off, errors ' + res.errors);
        if (res.consoleErrors.length) console.log('   console errors: ' + res.consoleErrors.join(' | '));
        if (res.errors) process.exitCode = 1;
        for (const r of PROF_ROLES) {
            const st = res.roles[r];
            if (!st) continue;
            console.log('  role ' + r + ': ' + st.totalMs.toFixed(1) + ' ms sampled; top ' + PROF_TOP + ' by self ms (% of the role), function, location');
            for (const e of st.top) console.log('   ' + e.selfMs.toFixed(2).padStart(9) + ' ' + (st.totalMs ? e.selfMs / st.totalMs * 100 : 0).toFixed(1).padStart(5) + '%  ' + e.fn + '  ' + e.loc);
        }
    }
}

/* ---------------------------------------------------------------- event loop (--loop) */
/* The page's event loop simulated around the real handlers, for the Full Map tile queue (spect.js
 * Spect#_lmTQPut / Spect._lmTQRun; --budgets: Spect.LM_TILE_Q_MS per run, 0 off). Every task runs
 * the real code; the simulated clock (performance.now(), Date) advances by the task's real duration
 * and jumps over idle time. Tasks in Chrome's order: input first (its high-priority queue), then the
 * oldest: a socket message from its arrival (through the socket's real onmessage wrapper of
 * connect()), a frame from its vsync, a posted message (MessageChannel) from its post, a timer from
 * the first task boundary after it is due. Each 40 ms round every connection's world update arrives
 * within 4 ms (one server tick); a mouse move every 4-12 ms (handler 0.02 ms), the controlled
 * player's cursor timer (0.05 ms; 40.1 ms apart, so its phase against the server tick goes once
 * round the 40 ms in 400 rounds: every phase a session may have), a frame per 16.7 ms vsync
 * (--render ms, default 4; one pending at most, a vsync with a frame still waiting is a dropped
 * frame), clientProfiler.net's 50 ms loop probe. --cpu k: the real code's time counts k times (a
 * slower machine; the fixed costs stay). --model MS: every connection message costs MS ms of simulated
 * time and its handler is not run (deterministic: the queue policy alone, as the GQ-R01 probe; the
 * real-time runs vary with the machine's load). Reported: inputDelay (event to handler), cursorLate (due to
 * run), frameDelay (vsync to frame), loopLag, applyLag per role (arrival to the start of its
 * handling: main is the controlled player's packets), dropped frames, busy ms per simulated second
 * (the task time inside the measured window only: a task across its start or end counts its part
 * inside; the drain after the window's end is reported apart as drainMs, with the queue debt at the
 * window's end, queueDebt: ready tasks plus tile queue messages). frameDelay is the simulated
 * vsync-to-task-start and dropped the simulated pending-frame skip: neither is a browser
 * presentation interval. Not modelled: Chrome's boost of a frame waiting > 100 ms, the main socket's own handler (its
 * stand-in is the playing Spect, number 1, not queued). */
function runLoop(o: NetBenchOptions): LoopRes {
    const cs = plan(o.child);
    const S = { t: 0, base: 0, real: 0, acc: 0, inTask: false }, cpu = o.cpu, model = o.model > 0 ? o.model : 0;
    /* --model: a task's time is the modelled cost of what it handled (deterministic), not the real one */
    const spent = (): number => model ? S.acc : (realPerf.now() - S.real) * cpu;
    const perf = { now: (): number => S.inTask ? S.base + spent() : S.t };
    const env = makeEnv(loadSource(o.root || ROOT), perf);
    const { W, LM, api, clock } = env;
    const Spect = api.Spect, hasQ = 'LM_TILE_Q_MS' in Spect, probe = o.acceptance ? walkProbe(env.world) : null;
    if (hasQ) Spect.LM_TILE_Q_MS = o.budget;
    interface ReadyTask { key?: number; seq?: number; kind: string; cost: number; fn: () => void; }
    const ready: ReadyTask[] = [];
    let seq = 0;
    /* the ready tasks, oldest key first (equal keys: posted first) */
    const enqueue = (key: number, task: ReadyTask): void => {
        task.key = key; task.seq = seq++;
        let i = ready.length;
        ready.push(task);
        while (i > 0 && ((ready[i - 1]!.key ?? 0) > key)) { ready[i] = ready[i - 1]!; i--; }
        ready[i] = task;
    };
    interface FakePort1 { onmessage: ((ev: { data: number }) => void) | null }
    W.MessageChannel = function (this: { port1: FakePort1; port2: { postMessage(): void } }) {
        const p1: FakePort1 = { onmessage: null };
        this.port1 = p1;
        this.port2 = { postMessage() { enqueue(perf.now(), { kind: 'post', cost: 0, fn: () => { if (p1.onmessage) p1.onmessage({ data: 0 }); } }); } };
    };
    const total = o.warm + o.ticks, warmT = o.warm * 40, endT = total * 40;
    const lag: Record<RoleName, number[]> = { main: [], unit: [], spect: [], tile: [] };
    const conns: { sp: SpectInstance; sock: { readyState: number; send(): void; close(): void; onmessage?: (m: { data: ArrayBuffer; at: number }) => void }; role: RoleName; packets: ArrayBuffer[]; src: AcceptSource | null }[] = [];
    const protoMsg = Spect.prototype.onmessage;
    for (let k = 0; k < cs.length; k++) {
        const { player, tile, role, cx, cy, own } = cs[k]!;
        const st = stream(17 + k, cx, cy, own, total);
        const sp = Object.create(Spect.prototype) as SpectInstance;
        (sp as unknown as SpectProto).resetConnectionState();
        Object.assign(sp, { number: k + 1, player, tile, slotId: player && k ? k + 1 : 0, nick: player ? 'Unit' + (k + 1) : '', _lmOwn: [], _lmLife: 1 });
        const sock: { readyState: number; send(): void; close(): void; onmessage?: (m: { data: ArrayBuffer; at: number }) => void } = { readyState: 1, send() { }, close() { } };
        W.createLegendWebSocket = () => sock;
        sp.connect();
        Object.assign(sp, {
            integrity: true, active: player ? true : null, connectionOpened: true, clientKey: 7, protocolKey: KEY ^ 31116, clientVersion: 31116,
            mapOffsetFixed: true, _lmOri: 'VERIFIED', foodCalibrated: true, closedByUser: false, ws: LM.ws,
            playerCellIDs: player && api.unitId ? st.own.map((id) => api.unitId!(id, k + 1)) : []
        });
        /* the arrival-to-handling lag, at the start of the real onmessage */
        sp.onmessage = function (this: SpectInstance, m: { data: ArrayBuffer; at: number }) { if (m.at >= warmT) lag[role].push(perf.now() - m.at); if (model) { S.acc += model; return; } return protoMsg.call(this, m); };
        W.spects.push(sp);
        /* --acceptance: the ledger outside the lag wrapper; a commit after the window's end is late */
        const src = o.acceptance ? acceptSource(sp, role, watchAcceptance(sp, o.warm, o.ticks, () => perf.now() >= endT, probe)) : null;
        conns.push({ sp, sock, role, packets: st.packets.map((p) => wire(p, KEY)), src });
    }
    /* the events, by time */
    const rnd = rng(991);
    type EvItem = { t: number; kind: 'input' | 'cursor' | 'vsync' | 'probe' } | { t: number; kind: 'msg'; c: (typeof conns)[number]; r: number };
    const ev: EvItem[] = [];
    for (let r = 0; r < total; r++) for (const c of conns) ev.push({ t: r * 40 + rnd() * 4, kind: 'msg', c, r });
    for (let t = 2; t < endT; t += 4 + rnd() * 8) ev.push({ t, kind: 'input' });
    for (let t = 17; t < endT; t += 40.1) ev.push({ t, kind: 'cursor' });
    for (let t = 16.67; t < endT; t += 16.67) ev.push({ t, kind: 'vsync' });
    for (let t = 50; t < endT; t += 50) ev.push({ t, kind: 'probe' });
    ev.sort((a, b) => a.t - b.t);
    const m: Record<'inputDelay' | 'cursorLate' | 'frameDelay' | 'loopLag', number[]> = { inputDelay: [], cursorLate: [], frameDelay: [], loopLag: [] };
    const input: EvItem[] = [];
    let framePending = false, dropped = 0, busy = 0, ei = 0, sliceMax = 0, debt = -1;
    const sliceMs: number[] = [];
    const rec = (name: keyof typeof m, t: number, v: number): void => { if (t >= warmT) m[name].push(v); };
    while (ei < ev.length || ready.length || input.length) {
        /* the task boundary: what arrived or fell due is queued */
        while (ei < ev.length && ev[ei]!.t <= S.t) {
            const e = ev[ei++]!;
            if (e.kind === 'input') input.push(e);
            else if (e.kind === 'msg' && e.c.src) {
                /* --acceptance: offered at its arrival, before the socket's handler */
                const m: AcceptEvent = { data: e.c.packets[e.r]!, at: e.t };
                e.c.src.watch.offer(e.r, m);
                enqueue(e.t, { kind: 'msg', cost: 0, fn: () => e.c.sock.onmessage && e.c.sock.onmessage(m) });
            } else if (e.kind === 'msg') enqueue(e.t, { kind: 'msg', cost: 0, fn: () => e.c.sock.onmessage && e.c.sock.onmessage({ data: e.c.packets[e.r]!, at: e.t }) });
            else if (e.kind === 'vsync') {
                if (framePending) { if (e.t >= warmT) dropped++; continue; }
                framePending = true;
                enqueue(e.t, { kind: 'frame', cost: o.render, fn: () => { framePending = false; rec('frameDelay', e.t, S.t - e.t); } });
            } else if (e.kind === 'cursor') enqueue(S.t, { kind: 'timer', cost: 0.05, fn: () => rec('cursorLate', e.t, S.t - e.t) });
            else enqueue(S.t, { kind: 'timer', cost: 0, fn: () => rec('loopLag', e.t, S.t - e.t) });
        }
        /* the queue debt at the window's end (the first task boundary there) */
        if (debt < 0 && S.t >= endT) { const tq = Spect._lmTQ; debt = ready.length + (tq ? (tq.q.length - tq.head) / 5 : 0); }
        let task: { kind?: string; cost: number; fn: () => void };
        if (input.length) { const e = input.shift()!; task = { cost: 0.02, fn: () => rec('inputDelay', e.t, S.t - e.t) }; }
        else if (ready.length) task = ready.shift()!;
        else { S.t = ev[ei]!.t; continue; }
        S.base = S.t; S.real = realPerf.now(); S.acc = 0; S.inTask = true; clock.t = T0 + Math.floor(S.t);
        task.fn();
        const dt = spent() + task.cost;
        S.inTask = false;
        S.t += dt;
        /* the measured window [warmT, endT] only (c49: a task across the start or the end counts its part inside) */
        busy += Math.max(0, Math.min(S.t, endT) - Math.max(S.base, warmT));
        /* the longest tile queue slice (GQ-R01: bounded by LM_TILE_Q_HARD_MS plus one message) */
        if (S.t >= warmT && task.kind === 'post') { sliceMs.push(dt); if (dt > sliceMax) sliceMax = dt; }
    }
    let errs = 0;
    for (const c of conns) errs += c.sp._lmDecodeErrors || 0;
    const bad = conns.reduce((n, c) => n + (c.sp._lmBadUpdates ?? 0), 0);
    const tq = Spect._lmTQ;
    const res: LoopRes = { scenario: o.child, budget: hasQ ? o.budget : null, conns: conns.length, errors: errs, consoleErrors: env.errors, dropped, busyMsPerSec: busy / (o.ticks * 0.04),
        drainMs: Math.max(0, S.t - endT), queueDebt: debt < 0 ? 0 : debt,
        m: { inputDelay: quantiles(m.inputDelay), cursorLate: quantiles(m.cursorLate), frameDelay: quantiles(m.frameDelay), loopLag: quantiles(m.loopLag) },
        lag: {},
        q: hasQ && tq ? { n: tq.n, slices: tq.slices, late: tq.late, dropped: tq.dropped, renewed: tq.renewed || 0, shed: tq.shed || 0, lagMax: tq.lagMax, sliceMax, sliceP99: sliceMs.length ? quantiles(sliceMs).p99 : 0, peakBytes: tq.peakBytes || 0 } : null,
        cells: LM.cells.length, worldChecked: env.worldChecked, badUpdates: bad };
    for (const k of Object.keys(lag) as RoleName[]) if (lag[k].length) res.lag[k] = quantiles(lag[k]);
    /* after the drain: every source's ledger */
    if (o.acceptance) res.acceptance = conns.flatMap((c) => c.src ? [acceptResult(c.src)] : []);
    return res;
}
/* the evidence of one --loop run: every message of each role reached its handler (its lag), no
 * error, and no tile renewed (a renewal is overload-only: the run fails, D-11; never retried) */
function loopRunFailures(x: LoopRes, s: string, b: number, ticks: number, run: number): string[] {
    const f: string[] = [], tag = s + ' budget ' + b + ' run ' + run + ': ';
    if (x.scenario !== s) f.push(tag + 'scenario ' + x.scenario);
    for (const [k, n] of roleConns(s)) {
        const st = x.lag[k];
        if (!st || st.n !== n * ticks) f.push(tag + 'lag ' + k + ' n ' + (st ? st.n : 'none') + ', want ' + n * ticks);
    }
    if (x.errors !== 0) f.push(tag + x.errors + ' decode errors');
    if (x.badUpdates !== 0) f.push(tag + x.badUpdates + ' bad world updates');
    if (x.q && x.q.renewed > 0) f.push(tag + 'overload-only: the tile queue renewed ' + x.q.renewed + ' tile(s) (D-11)');
    return f;
}
function loopMain(o: NetBenchOptions, list: readonly string[]): { rows: LoopRow[]; failures: string[]; raw: Record<string, LoopRes[]> } {
    const budgets = o.budgets.split(',').map(Number), raw: Record<string, LoopRes[]> = {};
    for (let r = 0; r < o.runs; r++) for (const s of list) for (const b of budgets) {
        const args = [__filename, '--child', s, '--loop', '--budget', String(b), '--render', String(o.render), '--cpu', String(o.cpu), '--model', String(o.model), '--warm', String(o.warm), '--ticks', String(o.ticks)]
            .concat(o.root ? ['--root', o.root] : []).concat(o.acceptance ? ['--acceptance'] : []);
        const key = s + ' ' + b;
        (raw[key] || (raw[key] = [])).push(JSON.parse(String(cp.execFileSync(process.execPath, args, { maxBuffer: 1 << 26 }))) as LoopRes);
    }
    /* a role the scenario has not (no tile without Full Map, no unit in single): '-' */
    const f = (v: number): string => (v === v ? v.toFixed(2) : '-').padStart(6), rows: LoopRow[] = [], failures: string[] = [];
    console.log('netbench --loop ' + HARNESS + (o.root ? ' (' + o.root + ')' : '') + ': ' + o.runs + ' runs x ' + o.ticks + ' rounds, render ' + o.render + ' ms/frame, ' + (o.model ? 'model ' + o.model + ' ms/message' : 'cpu x' + o.cpu) +
        ', medians of the runs\' p95 / p99 / max, ms; budget = Spect.LM_TILE_Q_MS (0: off); main = the controlled player\'s packets; q: run 1' +
        (o.acceptance ? '; acceptance ledger on: the numbers are probe-only' : ''));
    console.log('scenario  budget |    input p95 p99 max  |   cursor p95 p99 max  |    frame p95 p99 max  | main lag p95 p99 max  | tile lag p50 p95 max  | drop | busy/s | q late renewed slice p99 max peakKB | drain ms, debt');
    for (const s of list) for (const b of budgets) {
        const runs = raw[s + ' ' + b]!, med = (get: (x: LoopRes) => number): number => median(runs.map(get));
        const lq = (k: RoleName, q: 'p50' | 'p95' | 'p99' | 'max'): number => med((x) => x.lag[k]?.[q] ?? NaN);
        const mkM = (k: 'inputDelay' | 'cursorLate' | 'frameDelay' | 'loopLag') => ({ p95: med((x) => x.m[k].p95), p99: med((x) => x.m[k].p99), max: med((x) => x.m[k].max) });
        const mkL = (k: RoleName) => ({ p50: lq(k, 'p50'), p95: lq(k, 'p95'), p99: lq(k, 'p99'), max: lq(k, 'max') });
        const row: LoopRow = {
            scenario: s, budget: b, errors: runs.reduce((n, x) => n + x.errors, 0), badUpdates: runs.reduce((n, x) => n + x.badUpdates, 0), consoleErrors: runs.flatMap((x, i) => x.consoleErrors.map((e) => 'run ' + (i + 1) + ': ' + e)), q: runs[0]!.q,
            inputDelay: mkM('inputDelay'), cursorLate: mkM('cursorLate'), frameDelay: mkM('frameDelay'), loopLag: mkM('loopLag'),
            main: mkL('main'), unit: mkL('unit'), spect: mkL('spect'), tile: mkL('tile'),
            dropped: med((x) => x.dropped), busy: med((x) => x.busyMsPerSec), drainMs: med((x) => x.drainMs), queueDebt: med((x) => x.queueDebt), worldChecked: runs.every((x) => x.worldChecked === true),
            runEvidence: runs.map((x, i): LoopRunEvidence => ({ run: i + 1, errors: x.errors, badUpdates: x.badUpdates, q: x.q, lag: roleCounts(x.lag) }))
        };
        const runFails = runs.flatMap((x, i) => loopRunFailures(x, s, b, o.ticks, i + 1));
        failures.push(...runFails);
        rows.push(row);
        console.log(s.padEnd(9) + ' ' + String(b).padStart(6) + ' |' + [row.inputDelay, row.cursorLate, row.frameDelay, row.main].map((q) => f(q.p95) + f(q.p99) + f(q.max)).join('  |') +
            '  |' + f(row.tile.p50) + f(row.tile.p95) + f(row.tile.max) + '  | ' + String(row.dropped).padStart(4) + ' | ' + row.busy.toFixed(0).padStart(6) +
            ' | ' + (row.q ? row.q.late + ' ' + row.q.renewed + ' ' + (row.q.sliceP99 || 0).toFixed(1) + ' ' + row.q.sliceMax.toFixed(1) + ' ' + ((row.q.peakBytes || 0) / 1024).toFixed(0) : '-') +
            ' | ' + row.drainMs.toFixed(1) + ', ' + row.queueDebt + (row.errors ? ' errors ' + row.errors : ''));
        if (row.consoleErrors.length) console.log('   console errors: ' + row.consoleErrors.join(' | '));
        for (const e of runFails) console.log('   evidence: ' + e);
    }
    if (o.json) fs.writeFileSync(o.json, JSON.stringify({ bench: 'netbench', mode: 'loop', harness: HARNESS, args: o, node: process.version, rows }, null, 1));
    return { rows, failures, raw };
}

/* ---------------------------------------------------------------- driver */
function median(a: readonly number[]): number { const s = a.slice().sort((x, y) => x - y); return s[(s.length - 1) >> 1]!; }
/* the median of values that must all be there: NaN when one is not finite (never a 0 for a missing one) */
function medianAll(a: readonly number[]): number { return a.length && a.every(Number.isFinite) ? median(a) : NaN; }
/* the update rounds of warm + ticks counted from warm with the role timing off (odd t): each role's
 * messages a run (connections x this); the on rounds (clientProfiler.net) are ticks - this */
function oddRounds(w: number, t: number): number { return Math.floor((w + t) / 2) - Math.floor(w / 2); }
/* the connections of each role of a scenario, in plan order */
function roleConns(s: string): Map<RoleName, number> {
    const m = new Map<RoleName, number>();
    for (const c of plan(s)) m.set(c.role, (m.get(c.role) || 0) + 1);
    return m;
}
function roleCounts(st: Partial<Record<RoleName, QuantileStats>>): Partial<Record<RoleName, number>> {
    const out: Partial<Record<RoleName, number>> = {};
    for (const k of NET_ROLES) { const q = st[k]; if (q) out[k] = q.n; }
    return out;
}
function finiteStats(q: QuantileStats | undefined): boolean {
    return !!q && [q.n, q.mean, q.p50, q.p95, q.p99, q.max, q.sum].every(Number.isFinite);
}
/* the tiles' apply step of a run (clientProfiler.net, on rounds) */
function tileApplyOf(x: ChildRes): { n: number; mean: number } | null {
    const a = x.net && x.net.roles && x.net.roles['tile'] && x.net.roles['tile'].apply;
    return a ? { n: a.n, mean: a.mean } : null;
}
/* the evidence of one plain run (every run is checked, not run 1 alone); none: complete */
function plainRunFailures(x: ChildRes, s: string, o: NetBenchOptions, run: number): string[] {
    const f: string[] = [], tag = s + ' run ' + run + ': ', want = roleConns(s), odd = oddRounds(o.warm, o.ticks);
    if (x.scenario !== s) f.push(tag + 'scenario ' + x.scenario);
    if (x.conns !== plan(s).length) f.push(tag + x.conns + ' connections, planned ' + plan(s).length);
    if (x.ticks !== o.ticks) f.push(tag + x.ticks + ' rounds, asked ' + o.ticks);
    const got = Object.keys(x.roles).sort().join(','), wantRoles = [...want.keys()].sort().join(',');
    if (got !== wantRoles) f.push(tag + 'roles ' + got + ', want ' + wantRoles);
    for (const [k, n] of want) {
        const st = x.roles[k];
        if (!st || st.n !== n * odd) f.push(tag + 'role ' + k + ' n ' + (st ? st.n : 'none') + ', want ' + n * odd);
        else if (!finiteStats(st)) f.push(tag + 'role ' + k + ': a quantile is not finite');
    }
    if (!finiteStats(x.burst) || !finiteStats(x.burstOn) || !Number.isFinite(x.msPerSimSecond)) f.push(tag + 'a round quantile is not finite');
    if (!perfBudget.gcComplete(x.gc)) f.push(tag + 'no complete GC record');
    if (x.errors !== 0) f.push(tag + x.errors + ' decode errors');
    if (x.badUpdates !== 0) f.push(tag + x.badUpdates + ' bad world updates');
    if (x.hasNet && !(typeof x.overheadPct === 'number' && Number.isFinite(x.overheadPct))) f.push(tag + 'no role timing overhead');
    const tiles = want.get('tile') || 0;
    if (tiles) {
        const a = tileApplyOf(x), n = tiles * (o.ticks - odd);
        if (!a || a.n !== n || !Number.isFinite(a.mean)) f.push(tag + 'tile apply ' + (a ? 'n ' + a.n + ' mean ' + a.mean : 'not timed') + ', want n ' + n);
    }
    return f;
}
/* --check's in-memory self-test of perf-budget's checkBudgetTable (strict and permissive verdicts) */
function budgetSelfTestFailures(): string[] {
    const quiet = (): void => { }, A = (x: number, more?: Record<string, number>) => ({ name: 'A', metrics: Object.assign({ x }, more) });
    const cases: { name: string; table: Record<string, Record<string, number>>; rows: perfBudget.BudgetRow[]; cal?: number; strict: boolean; permissive: boolean }[] = [
        { name: 'at the limit (raw ratio 0.5)', table: { A: { x: 0.5 } }, rows: [A(1)], strict: true, permissive: true },
        { name: 'just above (1.000001 ms: strict raw, permissive rounded to 0.5)', table: { A: { x: 0.5 } }, rows: [A(1.000001)], strict: false, permissive: true },
        { name: 'a finite extra metric', table: { A: { x: 0.5 } }, rows: [A(1, { y: 5 })], strict: true, permissive: true },
        { name: 'an Infinity extra metric', table: { A: { x: 0.5 } }, rows: [A(1, { y: Infinity })], strict: false, permissive: true },
        { name: 'a row without a budget', table: { A: { x: 0.5 } }, rows: [A(1), { name: 'B', metrics: { x: 1 } }], strict: false, permissive: true },
        { name: 'a limited metric missing', table: { A: { x: 0.5, z: 1 } }, rows: [A(1)], strict: false, permissive: true },
        { name: 'a NaN limit', table: { A: { x: 0.5, z: NaN } }, rows: [A(1)], strict: false, permissive: true },
        { name: 'a -1 limit', table: { A: { x: 0.5, z: -1 } }, rows: [A(1)], strict: false, permissive: true },
        { name: 'a duplicate row', table: { A: { x: 0.5 } }, rows: [A(1), A(1)], strict: false, permissive: true },
        { name: 'Infinity calibration', table: { A: { x: 0.5 } }, rows: [A(1)], cal: Infinity, strict: false, permissive: false }
    ];
    const out: string[] = [];
    for (const c of cases) for (const strict of [true, false]) {
        const got = perfBudget.checkBudgetTable('t', c.rows, c.cal ?? 2, { t: c.table }, 'self-test', quiet, strict).ok, want = strict ? c.strict : c.permissive;
        if (got !== want) out.push((strict ? 'strict' : 'permissive') + ' ' + c.name + ': ' + (got ? 'passed' : 'failed') + ', want ' + (want ? 'pass' : 'fail'));
    }
    if (perfBudget.checkBudgetTable('t', [A(1)], 2, {}, 'self-test', quiet, true).ok) out.push('strict without the bench\'s table: passed, want fail');
    return out;
}
function main(): void {
    const o = parseArgs(process.argv.slice(2));
    if (o.child && o.loop) { process.stdout.write(JSON.stringify(runLoop(o))); return; }
    if (o.child && o.profile) { profileChild(o); return; }
    if (o.child && o.acceptance) { process.stdout.write(JSON.stringify(acceptChild(o))); return; }
    if (o.child) {
        const rec = perfBudget.gcRecorder(), res = runChild(o, rec);
        void rec.collect().then((gc) => { process.stdout.write(JSON.stringify(Object.assign(res, { gc }))); });
        return;
    }
    if (o.profiler) { process.exitCode = profilerChecks(o.root || ROOT) ? 1 : 0; return; }
    const list = o.scenarios.split(',').filter(Boolean);
    for (const s of list) if (!SCENARIOS[s] && !SCENARIOS_240[s]) throw new Error('unknown scenario ' + s);
    if (o.check) { selfCheck(o, list); return; }
    if (o.loop) { loopMain(o, list); return; }
    plainMain(o, list, perfBudget.calibrate());
    if (o.profile) profileMain(o, list);
}
/* --check: the in-memory self-tests (budgets, wire identity, ledger stubs, clientProfiler.net and
 * clientProfiler.gpu on a fake clock, the negative control);
 * the plain rounds (--runs of them, CHECK_TICKS rounds after CHECK_WARM: roles, errors, profiler
 * counts); every scenario's acceptance children, plain and --loop (budgets 0 and 2), a few rounds each
 * (seconds): each runs without an error, every connection's messages are handled and committed and
 * each role it has is reported (plain --loop read the tile lag of scenarios without Full Map and
 * threw); then the plain rounds against the budgets */
const CHECK_WARM = 50, CHECK_TICKS = 250;
/* NB-LOADER: wire() writes the short-literal form only below 15 bytes; every packet of the generated
 * workloads (the nine scenarios at 10 + 25 rounds, 6p-fm at CHECK_WARM + CHECK_TICKS) is 15 bytes or
 * more, so its bytes must be the old encoder's: token 0xf0, extension bytes [255 x n, (len - 15) % 255] */
function wireIdentityFailures(): string[] {
    const out: string[] = [], kb = (i: number): number => (KEY >>> (i % 4 * 8)) & 255;
    const sets: [string, number][] = Object.keys(SCENARIOS).map((s): [string, number] => [s, 35]);
    sets.push(['6p-fm', CHECK_WARM + CHECK_TICKS]);
    for (const [s, total] of sets) {
        const cs = plan(s);
        for (let k = 0; k < cs.length; k++) {
            const c = cs[k]!, st = stream(17 + k, c.cx, c.cy, c.own, total);
            st.packets.forEach((inner, t) => {
                const len = inner.length, w = new Uint8Array(wire(inner, KEY));
                const want = len >= 15 ? new Array<number>(Math.floor((len - 15) / 255)).fill(255).concat([(len - 15) % 255]) : [];
                let good = len >= 15 && w.length === 6 + want.length + len && (w[0]! ^ kb(0)) === 255 && (w[5]! ^ kb(5)) === 0xf0;
                for (let i = 0; good && i < want.length; i++) good = (w[6 + i]! ^ kb(6 + i)) === want[i];
                if (!good) out.push(s + ' connection ' + (k + 1) + ' packet ' + t + ' (' + len + ' bytes)');
            });
        }
    }
    return out;
}
function selfCheck(o: NetBenchOptions, list: readonly string[]): void {
    const calibrationMs = perfBudget.calibrate();
    console.log('netbench --check ' + HARNESS + (o.strictBudget ? ' --strict-budget' : '') + (o.root ? ' (' + o.root + ')' : '') + ': calibrationMs ' + calibrationMs);
    const q: NetBenchOptions = Object.assign({}, o, { runs: 1, warm: 10, ticks: 25, json: '' });
    let bad = 0;
    const ok = (name: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + name); if (!c) bad++; };
    const strict = o.strictBudget;
    /* the run evidence: --strict-budget fails on it, otherwise it is printed (the verdict stays the permissive one) */
    const evidence = (what: string, fails: readonly string[]): void => {
        if (strict) { ok(what + ': every run\'s evidence complete', !fails.length); for (const e of fails) console.log('     ' + e); }
        else for (const e of fails) console.log('note ' + what + ': ' + e);
    };
    const budgetBad = budgetSelfTestFailures();
    ok('perf-budget: strict and permissive verdicts of the in-memory cases', !budgetBad.length);
    for (const e of budgetBad) console.log('     ' + e);
    const ledgerBad = ledgerSelfTestFailures();
    ok('acceptance ledger: a whole delivery OK; a lost event, a duplicate and a model bypass not OK; a renewal is overload-only', !ledgerBad.length);
    for (const e of ledgerBad) console.log('     ' + e);
    bad += profilerChecks(o.root || ROOT);
    const wireBad = wireIdentityFailures();
    ok('wire: every workload packet (nine scenarios at 10+25, 6p-fm at ' + CHECK_WARM + '+' + CHECK_TICKS + ') is the long-literal form, as before', !wireBad.length);
    if (wireBad.length) console.log('   ' + wireBad.slice(0, 5).join(' | '));
    /* the production world validation: a --root from before the reader runs unchecked (a label) */
    const world = (name: string, checked: boolean): void => {
        if (checked || !o.root || strict) ok(name + ': production world validation installed', checked);
        else console.log('UNCHECKED (no production world reader) ' + name);
    };
    /* the negative control in a fresh environment (throws on any mismatch) */
    const negative = verifyWireAcceptance(o.root || ROOT);
    if (negative === null) world('the wire negative control', false);
    else if (negative.length) throw new Error('netbench: the wire negative control: ' + negative.join('; '));
    else ok('wire negative control: the 9-byte empty update committed, cut to 8 bytes refused (one bad update, no decode error, ledger not OK)', true);
    const plain = plainMain(Object.assign({}, q, { runs: o.runs, warm: CHECK_WARM, ticks: CHECK_TICKS }), list, calibrationMs);
    /* the acceptance children (10 + 25 rounds): one plain, two --loop (budgets 0 and 2, --model 0) */
    const loopRun = loopMain(Object.assign({}, q, { budgets: '0,2', model: 0, acceptance: true }), list), loop = loopRun.rows;
    evidence('plain', plain.failures);
    evidence('--loop', loopRun.failures);
    /* the timed plain runs prove the profiler's even-round counts per native role, not commits */
    const profBad = list.flatMap((s) => (plain.raw[s] || []).flatMap((x, i) => profileFailures(x, s, CHECK_WARM, CHECK_TICKS, i + 1)));
    if (!profBad.length || !o.root || strict) {
        ok('timed runs: clientProfiler.net counts per native role (cb and apply n on the even rounds, no error, main 0) in every run', !profBad.length);
        for (const e of profBad) console.log('     ' + e);
    } else for (const e of profBad) console.log('UNCHECKED (profiler role table) ' + e);
    for (const s of list) {
        const args = [__filename, '--child', s, '--acceptance', '--warm', String(q.warm), '--ticks', String(q.ticks)].concat(o.root ? ['--root', o.root] : []);
        const res: AcceptChildRes = JSON.parse(String(cp.execFileSync(process.execPath, args, { maxBuffer: 1 << 26 })));
        const fails = acceptanceFailures(res, s, q.warm, q.ticks, 'plain ' + s);
        ok('acceptance plain ' + s + ': every planned packet of ' + res.acceptance.length + ' sources offered, handled and committed once (walker once per verdict)', !fails.length);
        for (const e of fails) console.log('     ' + e);
        for (const b of [0, 2]) {
            const rs = loopRun.raw[s + ' ' + b] || [], x = rs[0], lf = x ? acceptanceFailures(x, s, q.warm, q.ticks, '--loop ' + s + ' budget ' + b) : [];
            /* a renewal is overload-only: a FAIL (D-11), never retried */
            if (x && x.q && (x.q.renewed || x.q.shed || x.q.dropped)) lf.push('--loop ' + s + ' budget ' + b + ': tile queue renewed ' + x.q.renewed + ', shed ' + x.q.shed + ', dropped ' + x.q.dropped + ' (overload-only)');
            ok('acceptance --loop ' + s + ' budget ' + b + ': one result, every planned packet committed once, none late, no renewal', rs.length === 1 && !lf.length);
            for (const e of lf) console.log('     ' + e);
        }
    }
    for (const s of list) {
        const want = new Set(plan(s).map((c) => c.role)), p = plain.rows.find((r) => r.scenario === s);
        ok('plain ' + s + ': roles ' + [...want].join(',') + ', no error', !!p && !p.errors && !p.badUpdates && !p.consoleErrors.length && [...want].every((k) => { const st = p.roles[k]; return !!st && st.n > 0 && st.n % plan(s).filter((c) => c.role === k).length === 0; }));
        /* the tiles' apply step is timed, so its budget (tileApplyMean) is checked, not skipped */
        if (want.has('tile')) ok('plain ' + s + ': the tiles\' apply step timed (clientProfiler.net)', !!p && p.tileApplyMean !== null);
        world('plain ' + s, !!p && p.worldChecked);
        for (const r of loop.filter((x) => x.scenario === s)) {
            world('--loop ' + s + ' budget ' + r.budget, r.worldChecked);
            ok('--loop ' + s + ' budget ' + r.budget + ': input, frame and every role\'s lag measured, no error', !r.errors && !r.badUpdates && !r.consoleErrors.length && r.inputDelay.p95 >= 0 && r.frameDelay.p95 >= 0 &&
                (['main', 'unit', 'spect', 'tile'] as RoleName[]).every((k) => want.has(k) === (r[k].p95 >= 0)));
        }
    }
    /* per role the message ms p50 and p95, the round's p95, the GC ms per round (plain rounds) */
    const budgetRows = plain.rows.map((r): perfBudget.BudgetRow => {
        const metrics: Record<string, number> = {};
        for (const [role, st] of Object.entries(r.roles)) if (st) { metrics[role + 'P50'] = st.p50; metrics[role + 'P95'] = st.p95; }
        metrics['roundP95'] = r.burst.p95;
        metrics['gcMsPerRound'] = r.gc.ms / CHECK_TICKS;
        /* PERF-06b: main-thread ms per simulated second, and the tiles' apply step a message */
        metrics['msPerSec'] = r.msPerSimSecond;
        if (r.tileApplyMean !== null) metrics['tileApplyMean'] = r.tileApplyMean;
        return { name: r.scenario, metrics };
    });
    if (strict) {
        const rowBad = perfBudget.rowSetFailures(budgetRows, list);
        ok('budget rows: each requested scenario once, no other', !rowBad.length);
        for (const e of rowBad) console.log('     ' + e);
    }
    const check = perfBudget.checkBudgets('netbench', budgetRows, calibrationMs, o.budgetFile || undefined, undefined, strict);
    if (!check.ok) bad++;
    if (o.json) fs.writeFileSync(o.json, JSON.stringify({ bench: 'netbench', mode: 'check', harness: HARNESS, args: o, node: process.version, calibrationMs, gc: plain.gc, rows: plain.rows, loop, check }, null, 1));
    console.log(bad ? bad + ' FAILED' : 'all passed');
    process.exitCode = bad ? 1 : 0;
}
function plainMain(o: NetBenchOptions, list: readonly string[], calibrationMs: number): { rows: PlainRow[]; gc: perfBudget.GcStats; failures: string[]; raw: Record<string, ChildRes[]> } {
    const raw: Record<string, ChildRes[]> = {}, gcAll = perfBudget.emptyGc();
    for (let r = 0; r < o.runs; r++) for (const s of list) {
        const args = [__filename, '--child', s, '--warm', String(o.warm), '--ticks', String(o.ticks)].concat(o.root ? ['--root', o.root] : [])
            .concat(o.injectMs ? ['--inject-ms', String(o.injectMs)] : []);
        (raw[s] || (raw[s] = [])).push(JSON.parse(String(cp.execFileSync(process.execPath, args, { maxBuffer: 1 << 26 }))) as ChildRes);
    }
    const f = (v: number): string => v.toFixed(3), rows: PlainRow[] = [], failures: string[] = [];
    console.log('netbench ' + HARNESS + (o.root ? ' (' + o.root + ')' : '') + ': ' + o.runs + ' runs x ' + o.ticks + ' update rounds (' + (o.ticks * 0.04) + ' s simulated, 25 / s per connection), medians of the runs\' quantiles, ms; calibrationMs ' + calibrationMs +
        (o.injectMs ? ', inject ' + o.injectMs + ' ms a message' : ''));
    console.log('scenario   conns  role   n/run   mean   p50    p95    p99    max   | round p50  p95    p99    max   | ms/s    | net on +%  | errors');
    for (const s of list) {
        /* every run's evidence, before its medians */
        const runs = raw[s]!, med = (get: (x: ChildRes) => number): number => medianAll(runs.map(get)), runFails = runs.flatMap((x, i) => plainRunFailures(x, s, o, i + 1));
        const row: PlainRow = { scenario: s, conns: runs[0]!.conns, roles: {}, burst: { p50: 0, p95: 0, p99: 0, max: 0 }, msPerSimSecond: med((x) => x.msPerSimSecond),
            overheadPct: runs[0]!.hasNet ? med((x) => x.overheadPct ?? NaN) : null,
            errors: runs.reduce((n, x) => n + x.errors, 0), badUpdates: runs.reduce((n, x) => n + x.badUpdates, 0), consoleErrors: runs.flatMap((x, i) => x.consoleErrors.map((e) => 'run ' + (i + 1) + ': ' + e)), net: runs[0]!.net || null, gc: perfBudget.meanGc(runs.map((x) => x.gc)),
            tileApplyMean: null, worldChecked: runs.every((x) => x.worldChecked === true),
            runEvidence: runs.map((x, i): PlainRunEvidence => ({ run: i + 1, errors: x.errors, badUpdates: x.badUpdates, roles: roleCounts(x.roles), gcPresent: perfBudget.gcComplete(x.gc), worldChecked: x.worldChecked === true, tileApply: tileApplyOf(x) })) };
        /* the tiles' apply step: the median over the runs only when every run timed it whole (none skipped) */
        const tiles = roleConns(s).get('tile') || 0, tileApply = runs.map(tileApplyOf), tileN = tiles * (o.ticks - oddRounds(o.warm, o.ticks));
        if (tiles && tileApply.every((a) => !!a && a.n === tileN && Number.isFinite(a.mean))) row.tileApplyMean = median(tileApply.map((a) => a ? a.mean : NaN));
        else if (tiles) runFails.push(s + ': tileApplyMean not taken (a run without the tiles\' whole apply timing)');
        if (row.overheadPct !== null && !Number.isFinite(row.overheadPct)) runFails.push(s + ': the role timing overhead is missing in a run');
        failures.push(...runFails);
        runs.forEach((x) => { if (x.gc) perfBudget.addGc(gcAll, x.gc); });
        (['p50', 'p95', 'p99', 'max'] as const).forEach((k) => { row.burst[k] = med((x) => x.burst[k]); });
        for (const role of roleConns(s).keys()) {
            const roleStats: Record<'n' | 'mean' | 'p50' | 'p95' | 'p99' | 'max', number> = { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
            (['n', 'mean', 'p50', 'p95', 'p99', 'max'] as const).forEach((k) => { roleStats[k] = med((x) => x.roles[role]?.[k] ?? NaN); });
            row.roles[role] = roleStats;
        }
        rows.push(row);
        let first = true;
        for (const role of roleConns(s).keys()) {
            const q = row.roles[role];
            if (!q) continue;
            console.log((first ? s.padEnd(10) + ' ' + String(row.conns).padStart(5) : ' '.repeat(16)) + '  ' + role.padEnd(5) + ' ' + String(q.n).padStart(6) + '  ' + [q.mean, q.p50, q.p95, q.p99, q.max].map(f).join(' ') +
                (first ? ' | ' + [row.burst.p50, row.burst.p95, row.burst.p99, row.burst.max].map(f).join(' ') + ' | ' + row.msPerSimSecond.toFixed(2).padStart(7) +
                    ' | ' + (row.overheadPct === null ? '  -' : row.overheadPct.toFixed(1).padStart(5)) + '      | ' + row.errors : ''));
            first = false;
        }
        if (row.consoleErrors.length) console.log('   console errors: ' + row.consoleErrors.join(' | '));
        for (const e of runFails) console.log('   evidence: ' + e);
        console.log('   gc per run (measured rounds): ' + row.gc.minor + ' minor, ' + row.gc.major + ' major, ' + row.gc.ms.toFixed(1) + ' ms');
        const nr = row.net && row.net.roles;
        if (nr) console.log('   clientProfiler.net (run 1, on rounds): ' + Object.keys(nr).map((k) => {
            const { cb, apply, shift, lz4, check } = nr[k]!;
            return k + ' ' + (cb ? cb.n : 0) + ' msgs / ' + (apply ? apply.n : 0) + ' applied, cb p95 ' + (cb ? cb.p95 : 0) +
                (shift ? ', mean shift ' + shift.mean + ' lz4 ' + (lz4 ? lz4.mean : 0) + ' check ' + (check ? check.mean : 0) + ' apply ' + (apply ? apply.mean : 0) : '');
        }).join('; '));
    }
    gcAll.ms = Math.round(gcAll.ms * 1000) / 1000;
    if (o.json) fs.writeFileSync(o.json, JSON.stringify({ bench: 'netbench', harness: HARNESS, args: o, node: process.version, calibrationMs, gc: gcAll, rows }, null, 1));
    return { rows, gc: gcAll, failures, raw };
}
main();
