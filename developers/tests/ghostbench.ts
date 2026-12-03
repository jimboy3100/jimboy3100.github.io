/* Full Map ghost-matcher density benchmark and harness (plain Node, no browser, no server).
 *
 * Loads the real code of ogario/ogario.v4.js (the multibox / Full Map block with the ghost matcher,
 * the cell class, drawRender.drawGhostCells) and the whole of ogario/spect.js into one function
 * scope with a simulated 60 fps clock, builds seeded worlds (every piece of a player carries the
 * player's raw server colour) and calls drawGhostCells once per frame. The harness reads only the
 * public names drawGhostCells and _lmGhostHit (the ghosts are sorted by x before the first frame,
 * so ghost i of the list is slot i of _lmGhostHit); everything else it needs is looked up with
 * typeof and has a fallback. Candidate counts and cap hits are the harness's own (from its ground
 * truth, the same for every version): the cells that can be a ghost's player within its reach
 * (2.5 x its radius; its name, or own cells, copies on other connections included), over the cap
 * when more than 128 drawn ones or 256 in all.
 *
 * Usage:
 *   node developers/tests/ghostbench.js            quick correctness check (< 10 s, no timing)
 *   node developers/tests/ghostbench.js --bench   timing: per scene median / p95 / p99 / max ms */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import os = require('os');
import cp = require('child_process');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const root = path.join(__dirname, '..', '..');
const SCENE_LIST = 'dist,overlap,split,conc,twins';
const PROBE_LIST = 'cap128,cap129,cap-amb129,cap-own-amb129,own-amb,cap-self129,cap-copies,seam-amb,merge-heavy,merge-gone,merge-owncol,' +
    'merge-separated,merge-crosscolour,merge-crosssame,merge-permuted,merge-crossheavy,merge-stale,merge-own,merge-boundary-lo,merge-boundary-hi';

interface BenchOpts {
    bench: boolean;
    src: string;
    spect: string;
    runs: number;
    warm: number;
    frames: number;
    check: number;
    scenes: string;
    json: string;
    child: boolean;
    out: string;
    churn: number;
}
interface GhostCell {
    x: number;
    y: number;
    size: number;
    mass: number;
    rawX: number;
    rawY?: number;
    _pid?: number;
}
interface LbRow {
    nick: string;
    id?: string | number;
}
interface BenchCell {
    id: number;
    x: number;
    y: number;
    size: number;
    targetX: number;
    targetY: number;
    targetSize: number;
    isVirus: boolean;
    spectator: number;
    _lmSrvName: string;
    isPlayerCell: boolean;
    isPlayerCellMulti: boolean;
    invisible: boolean;
    _lmMbTwin: BenchCell | null;
    _lmRawColor?: string;
    _bx: number;
    _by: number;
    _ph: number;
    _bpid: number;
    _lmGen?: number;
    _cellsIdx?: number;
    removeCell(now?: boolean): void;
}
interface BenchCellCtor {
    new(id: number, x: number, y: number, r: number, col: string, f: boolean, virus: boolean, p: boolean, e: boolean, d: boolean): BenchCell;
}
interface BenchSpect {
    number: number;
    player: boolean;
    connectionGeneration?: number;
    _lmXfRev?: number;
    _rect: number[];
    isSocketOpen(): boolean;
    _lmFeedOk(): boolean;
    _lmCoverageOk(): boolean;
    _lmWorldStamp(): number;
    _lmServerViewDisplay(out: number[]): number[];
}
interface BenchLm {
    cells: BenchCell[];
    food: unknown[];
    viruses: unknown[];
    playerCells: unknown[];
    playerCellsMulti: unknown[];
    indexedCells: Record<number, BenchCell>;
    time: number;
    gameMode: string;
    integrity: boolean;
    serverType: string;
    ghostCells: GhostCell[];
    ghostCellsTime: number;
    leaderboard: LbRow[];
    play: boolean;
    viewX: number;
    viewY: number;
    srvViewMinX: number;
    srvViewMinY: number;
    srvViewMaxX: number;
    srvViewMaxY: number;
    _lmLastWorldUpdate: number;
    _connectSeq?: number;
    camMinX: number;
    camMinY: number;
    camMaxX: number;
    camMaxY: number;
    rgb2Hex(r: number, g: number, b: number): string;
    vanillaskins(): void;
}
interface BenchWindow {
    window?: BenchWindow;
    legendmod: BenchLm;
    legendmod1?: BenchCellCtor;
    spects: BenchSpect[];
    profiles: Array<{ nick: string; color: string; skinURL: string }>;
    multiboxPlayerEnabled: number | null;
    LMEvents: { _has: () => boolean; emit(): void };
    buffer: { Buffer: (ab: ArrayBuffer) => Buffer };
    decodeURIComponent: typeof decodeURIComponent;
    application: {
        mbSlots: number[];
        selectedOldProfile: number;
        selectedProfile: number;
        teamPlayers: unknown[];
        customSkinsCache: Record<string, unknown>;
        loadSkin(): void;
        checkSkinURL(u: string): string;
        writeUint32(): void;
        hideMenu(): void;
        getCustomSkin(): null;
    };
    defaultmapsettings: Record<string, unknown>;
    defaultSettings: Record<string, unknown>;
}
interface BenchApi {
    drawRender: { drawGhostCells(): void; _lmGhostSlot?: Int32Array };
    feed: boolean[] | null;
    hit(): Uint8Array | null;
    hold: { ms: number; judged: number; mark?(c: BenchCell): void } | null;
    idxPush: ((a: BenchCell[], c: BenchCell, k: string) => void) | null;
    massMax: ((age: number) => number) | null;
    rowsBoard: ((lm: BenchLm) => void) | null;
    rowsList: ((lm: BenchLm) => void) | null;
    rowsCut: ((lm: BenchLm) => void) | null;
    obsAtRow: ((lm: BenchLm, k: number, out: { at: number; gi: number; mass: number | null; x: number | null; y: number | null; status: number }, near: boolean) => void) | null;
    trk: unknown;
    link: number;
    groupMax: number;
    poolMax: number;
}
type SourceFactory = (w: BenchWindow, d: DateConstructor, perf: { now: () => number }, con: Record<string, unknown>, ctx: Record<string, unknown>) => BenchApi;
interface LoadedSource {
    file: string;
    spectFile: string;
    factory: SourceFactory | null;
    missing: string[];
    compileError: string;
}
interface BenchEnv {
    clock: { t: number };
    W: BenchWindow;
    LM: BenchLm;
    api: BenchApi;
    errors: string[];
}
interface SceneDef {
    kind: string;
    desc: string;
    units?: number;
    fm?: number;
    ghosts?: number;
    cells?: number;
    seed?: number;
    probe?: string;
    filler?: number;
    expect?: string;
    cls?: string;
    self?: boolean;
    gone?: boolean;
    ownCol?: boolean;
    m2?: string;
    listAge?: number;
    sameB?: boolean;
    permute?: boolean;
    same?: string;
    total?: number;
}
interface PlayerTrack {
    pid: number;
    name: string;
    x?: number;
    y?: number;
    m?: number;
    col?: string;
}
interface BuildInfo {
    truth: number[];
    mainPid?: number;
}
interface CellRecord {
    x: number;
    y: number;
    r: number;
    r2: number;
    pid: number;
    col: string | undefined;
    s: number;
    hid: boolean;
    tw: CellRecord | null;
    skip: boolean;
    stale: boolean;
    own: boolean;
    main: boolean;
    k: number;
    at: number;
}
interface SnapState {
    byName: Map<string, CellRecord[]>;
    ownMain: CellRecord[];
    none: CellRecord[];
    stamp: number;
}
interface FixtureResult {
    name: string;
    desc?: string;
    probe?: boolean;
    cells?: number;
    drawnCells?: number;
    conns?: number;
    ghosts?: number;
    gone?: number;
    frame?: { n: number; p50: number; p95: number; p99: number; max: number };
    hidden?: number;
    cand?: { p50: number; p95: number; max: number };
    capShare?: number;
    capGhosts?: number;
    groupMax?: number;
    poolMax?: number;
    corr?: {
        checks: number;
        byExp: Record<string, number>;
        wp: number;
        fr: number;
        wpOver: number;
        examples: Array<{ ghost: number; nick: string; exp: string; cand: number; overCap: boolean }>;
    };
    flips?: number;
    verdicts?: string;
    checkFrames?: number;
    ghostVerdicts?: Array<{ nick: string; exp: string; hid: number; wp: number; fr: number }>;
    errors?: string[];
    judged?: number;
    error?: string;
    src?: string;
    run?: number;
}

function parseArgs(argv: string[]): BenchOpts {
    const o: BenchOpts = { bench: false, src: '', spect: '', runs: 3, warm: 300, frames: 600, check: 60, scenes: SCENE_LIST, json: '', child: false, out: '', churn: 0 };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i], v = argv[i + 1];
        if (a === '--bench') o.bench = true;
        else if (a === '--src') { o.src = v; i++; } else if (a === '--spect') { o.spect = v; i++; }
        else if (a === '--runs') { o.runs = +v; i++; } else if (a === '--warm') { o.warm = +v; i++; }
        else if (a === '--frames') { o.frames = +v; i++; } else if (a === '--check') { o.check = +v; i++; }
        else if (a === '--scenes') { o.scenes = v; i++; } else if (a === '--json') { o.json = v; i++; }
        else if (a === '--child') o.child = true; else if (a === '--out') { o.out = v; i++; }
        else if (a === '--churn') { o.churn = +v; i++; }
        else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); process.exit(0); }
        else throw new Error('unknown argument ' + a);
    }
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
/* the closing brace of the block opened at src[open] (strings, comments, regex literals skipped) */
function matchBrace(src: string, open: number): number {
    let depth = 0, i = open, prev = '';
    const n = src.length;
    while (i < n) {
        const c = src[i];
        if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) return -1; continue; }
        if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; if (i < 2) return -1; continue; }
        if (c === '"' || c === "'" || c === '`') {
            i++;
            while (i < n && src[i] !== c) { if (src[i] === '\\') i++; i++; }
            i++; prev = 'a'; continue;
        }
        if (c === '/' && /[(,=:[!&|?{};+\-*%<>~^]/.test(prev)) {
            i++;
            let cls = false;
            while (i < n) { const d = src[i]; if (d === '\\') { i += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; else if (d === '\n') break; i++; }
            i++; prev = 'a'; continue;
        }
        if (c === '{') depth++;
        else if (c === '}') { depth--; if (depth === 0) return i; }
        if (!/\s/.test(c)) prev = c;
        i++;
    }
    return -1;
}
function method(src: string, name: string, missing: string[]): string | null {
    const m = new RegExp('\\n        ' + name + '\\s*\\([^)]*\\)\\s*\\{').exec(src);
    if (!m) { missing.push('drawRender.' + name); return null; }
    const open = m.index + m[0].length - 1, close = matchBrace(src, open);
    if (close < 0) { missing.push('drawRender.' + name + ' (unbalanced)'); return null; }
    return src.slice(m.index + 1, close + 1);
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
/* every name but drawRender / _lmGhostHit is optional (typeof): the harness keeps working when
 * internals are renamed */
const EPILOGUE = '\nreturn { drawRender: drawRender,' +
    ' feed: typeof _lmMbFeed !== "undefined" ? _lmMbFeed : null,' +
    ' hit: function () { return typeof _lmGhostHit !== "undefined" ? _lmGhostHit : null; },' +
    ' hold: typeof _lmGhostHold !== "undefined" ? _lmGhostHold : null,' +
    ' idxPush: typeof indexedPush === "function" ? indexedPush : null,' +
    ' massMax: typeof lmGhostMassMax === "function" ? lmGhostMassMax : null,' +
    ' rowsBoard: typeof lmGhostRowsBoard === "function" ? lmGhostRowsBoard : null,' +
    ' rowsList: typeof lmGhostRowsList === "function" ? lmGhostRowsList : null,' +
    ' rowsCut: typeof lmGhostRowsBoardCut === "function" ? lmGhostRowsBoardCut : null,' +
    ' obsAtRow: typeof lmGhostObsAtRow === "function" ? lmGhostObsAtRow : null,' +
    ' trk: typeof _lmGhostTrk !== "undefined" ? _lmGhostTrk : null,' +
    ' link: typeof LM_GHOST_LINK === "number" ? LM_GHOST_LINK : 0.5,' +
    ' groupMax: typeof LM_GHOST_GROUP_MAX === "number" ? LM_GHOST_GROUP_MAX : 128,' +
    ' poolMax: typeof LM_GHOST_POOL_MAX === "number" ? LM_GHOST_POOL_MAX : 256 };';
/* the code of one ogario.v4.js (+ spect.js) compiled once: { factory, missing, file }; each call of
 * the factory runs it again in a fresh scope */
function loadSource(file: string, spectFile: string): LoadedSource {
    const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
    const core = read(file), spect = read(spectFile);
    const missing: string[] = [], parts: string[] = [];
    let b = between(core, 'var LM_UNIT_ID_STEP', '\n(function installOfficialAgarIdentityCapture');
    if (!b) { missing.push('the multibox block (var LM_UNIT_ID_STEP .. installOfficialAgarIdentityCapture)'); b = ''; }
    if (b.indexOf('function _lmGhostMatch(') < 0) missing.push('_lmGhostMatch');
    if (!/\b_lmGhostHit\b/.test(b)) missing.push('_lmGhostHit');
    parts.push(b);
    const c = between(core, '    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n', true);
    if (!c) missing.push('the cell class (quickSwapDelete .. }).call(ogarbasicassembly.prototype))');
    parts.push(c || '');
    parts.push('window.legendmod1 = ogarbasicassembly;');
    const m = method(core, 'drawGhostCells', missing);
    parts.push('var drawRender = window.drawRender = { canvasWidth: 1920, canvasHeight: 1080, scale: 0.5, camX: 0, camY: 0, pi2: Math.PI * 2, ctx: __ctx, _elMapPointA: { x: 0, y: 0 },\n' +
        '  getLegendWorldAttachedRenderPoint: function (x, y, o) { o.x = x; o.y = y; return o; }, drawTextAlongArc: function () { }' + (m ? ',\n' + m : '') + '\n};');
    parts.push(spect);
    let factory: SourceFactory | null = null, compileError = '';
    if (!missing.length) {
        try { factory = new Function('__W', '__Date', '__perf', '__console', '__ctx', PRELUDE + '\n' + parts.join('\n') + EPILOGUE) as SourceFactory; }
        catch (e: unknown) { compileError = (e as { message?: string }).message || ''; }
    }
    return { file, spectFile, factory, missing, compileError };
}

/* ---------------------------------------------------------------- environment */
const T0 = 1764300000000;
function makeEnv(S: LoadedSource): BenchEnv {
    const clock = { t: T0 };
    class SimDate extends Date {
        constructor(...args: unknown[]) {
            if (args.length) super(args[0] as number | string | Date);
            else super(clock.t);
        }
        static override now(): number { return clock.t; }
    }
    const perf = { now: () => clock.t - T0 };
    const errors: string[] = [];
    const quiet = { log() { }, warn() { }, info() { }, debug() { }, error: (...a: unknown[]) => { errors.push(a.map(String).join(' ').slice(0, 200)); } };
    const nop = function () { };
    const fakeCtx = {
        beginPath: nop, moveTo: nop, arc: nop, fill: nop, stroke: nop, drawImage: nop, fillText: nop, strokeText: nop, save: nop, restore: nop,
        fillStyle: '', strokeStyle: '', globalAlpha: 1, shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, textAlign: '', lineWidth: 1, font: ''
    };
    const LM: BenchLm = {
        cells: [], food: [], viruses: [], playerCells: [], playerCellsMulti: [], indexedCells: {}, time: 0, gameMode: ':ffa', integrity: true, serverType: 'agario',
        ghostCells: [], ghostCellsTime: 0, leaderboard: [], play: true, viewX: 0, viewY: 0,
        srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN, _lmLastWorldUpdate: 0,
        camMinX: NaN, camMinY: NaN, camMaxX: NaN, camMaxY: NaN,
        rgb2Hex: (r: number, g: number, b: number) => '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1),
        vanillaskins() { }
    };
    const W: BenchWindow = {
        legendmod: LM, spects: [], profiles: [], multiboxPlayerEnabled: null,
        LMEvents: { _has: () => false, emit() { } },
        buffer: { Buffer: (ab: ArrayBuffer) => Buffer.from(ab) },
        decodeURIComponent,
        application: {
            mbSlots: [0, 1, 2, 3, 4, 5, 6], selectedOldProfile: 0, selectedProfile: 0, teamPlayers: [], customSkinsCache: {},
            loadSkin() { }, checkSkinURL: (u: string) => u, writeUint32() { }, hideMenu() { }, getCustomSkin() { return null; }
        },
        defaultmapsettings: {
            animation: 120, virusesRange: true, shortMass: false, virMassShots: false, rainbowFood: true, myCustomColor: false, oneColoredSpectator: false,
            showGhostCells: true, middleMultiView: false, middleMultiViewWhenClose: true, cameraSmoothLerp: true, namesStroke: true, mbFreeze: false, multiKeepMoving: false
        },
        defaultSettings: {
            foodColor: '#5000ff', foodSize: 0, ghostCellsColor: '#ffffff', ghostCellsAlpha: 0.3, namesColor: '#ffffff', namesStrokeColor: '#000000',
            namesFontWeight: 700, namesFontFamily: 'Ubuntu'
        }
    };
    W.window = W;
    for (let k = 0; k <= 6; k++) W.profiles.push({ nick: k ? 'Unit' + k : 'Main', color: '#ffffff', skinURL: '' });
    const api = S.factory!(W, SimDate as unknown as DateConstructor, perf, quiet, fakeCtx);
    return { clock, W, LM, api, errors };
}
function setFeed(env: BenchEnv, n: number): void { if (env.api.feed) for (let s = 0; s < n; s++) env.api.feed[s] = true; }

/* ---------------------------------------------------------------- scenes */
/* Park-Miller LCG: the same scene on every machine */
function rng(seed: number): () => number {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 48271) % 2147483647 + 2147483647) % 2147483647; return (s - 1) / 2147483646; };
}
const HALF = 7071;
const VIEW_W = 4400, VIEW_H = 2475;
const SCENES: Record<string, SceneDef> = {
    dist: { kind: 'mixed', ghosts: 50, cells: 4000, units: 2, fm: 15, seed: 881, desc: 'distributed: 50 ghosts (10 gone), ~4000 cells, main + 2 units + 15 tiles' },
    overlap: { kind: 'overlap', units: 2, fm: 15, desc: '50 large ghosts (R 450..850) in a 6000 box, 40 split players over 8 nicks, 2500 filler' },
    split: { kind: 'split', units: 2, fm: 15, desc: 'split-heavy same-name crowds (6 nicks, 3..12 players x 16 pieces), 45 ghosts + 5 gone, 1500 filler' },
    conc: { kind: 'conc', units: 0, fm: 0, desc: 'concentrated: 30 players (6 nicks x 5, 14 pieces) in a 3000 x 2400 box seen by main + 4 overlapping tiles, 30 ghosts + 6 gone, 1200 filler' },
    twins: { kind: 'twins', units: 0, fm: 15, desc: 'mixed-direction twins: 40 same-nick touching pairs in tile seams, drawn copy on A or B in all 4 combinations, 2000 filler' },
    cap128: { kind: 'probe', probe: 'filler', filler: 120, expect: 'hidden', cls: 'hide', desc: 'true player 8 pieces + 120 implausible X pieces (128 candidates)' },
    cap129: { kind: 'probe', probe: 'filler', filler: 121, expect: 'drawn', cls: 'hide', desc: 'true player 8 pieces + 121 implausible X pieces (129 candidates)' },
    'cap-amb129': { kind: 'probe', probe: 'amb', filler: 113, expect: 'drawn', cls: 'amb', desc: 'true player + plausible X competitor (8 pieces) + 113 filler X pieces (129)' },
    'cap-own-amb129': { kind: 'probe', probe: 'own', filler: 121, expect: 'drawn', cls: 'amb', desc: 'own cells named X (4) + plausible enemy X (8) + 121 filler X pieces, row not marked' },
    'own-amb': { kind: 'probe', probe: 'own', filler: 0, expect: 'drawn', cls: 'amb', desc: 'own cells named X + plausible enemy X, under the cap, row not marked' },
    'cap-self129': { kind: 'probe', probe: 'own', filler: 121, self: true, desc: 'as cap-own-amb129, row marked id isPlayer' },
    'cap-copies': { kind: 'probe', probe: 'copies', filler: 40, expect: 'hidden', cls: 'hide', desc: 'true player 8 + 40 implausible X pieces, each seen by 3 connections (144 copies)' },
    'seam-amb': { kind: 'probe', probe: 'seam', filler: 0, expect: 'drawn', cls: 'amb', desc: 'his player (1.0 x, main) + competitor X 0.8 x split over 2 tiles (0.4 x each, no twins)' },
    'merge-heavy': { kind: 'probe', probe: 'merge', filler: 0, expect: 'hidden', cls: 'samecol', desc: 'his player (1.0 x) + competitor X 1.0 x touching a 0.6 x X of its colour (one 1.6 x player there): hidden by his pieces' },
    'merge-gone': { kind: 'probe', probe: 'merge', filler: 0, gone: true, expect: 'drawn', cls: 'absent', desc: 'as merge-heavy, his player gone: the 1.6 x group of the others hides nothing' },
    'merge-owncol': { kind: 'probe', probe: 'merge', filler: 0, ownCol: true, expect: 'drawn', cls: 'amb', desc: 'as merge-heavy, the 0.6 x X in its own colour: competitor 1.0 x plausible, drawn' },
    /* FM-R08: same-colour players are one only when linked on one connection (and no other connection shows them in two colours) */
    'merge-separated': { kind: 'probe', probe: 'm2', m2: 'separated', expect: 'drawn', cls: 'amb', desc: 'his player 1.0 x; competitor X 1.0 x at (620, 0) and a 0.6 x X of its colour at (-620, 0), 1240 apart (not linked): two competitors, drawn' },
    'merge-crosscolour': { kind: 'probe', probe: 'm2', m2: 'cross', seed: 998, listAge: 0, expect: 'drawn', cls: 'amb', desc: 'his player 0.69 x touching a 0.51 x X in his colour on the main connection (one 1.19 x group there); tile 1 shows the copies in two colours: two players, drawn' },
    'merge-crosssame': { kind: 'probe', probe: 'm2', m2: 'cross', sameB: true, listAge: 0, expect: 'hidden', cls: 'samecol', desc: 'as merge-crosscolour, tile 1 shows the copies in one colour: no connection tells them apart (protocol limit), hidden' },
    'merge-permuted': { kind: 'probe', probe: 'm2', m2: 'cross', seed: 998, permute: true, listAge: 0, expect: 'drawn', cls: 'amb', same: 'merge-crosscolour', desc: 'merge-crosscolour with LM.cells shuffled: the verdicts of merge-crosscolour' },
    'merge-crossheavy': { kind: 'probe', probe: 'm2', m2: 'crossheavy', listAge: 0, expect: 'drawn', cls: 'amb', desc: 'as merge-heavy (1.0 x X touching a 0.6 x X of its colour on the main connection), tile 1 shows the two in two colours: two players, the 1.0 x one plausible' },
    'merge-stale': { kind: 'probe', probe: 'm2', m2: 'stale', expect: 'drawn', cls: 'amb', desc: 'as merge-heavy, the 0.6 x X a cell of the older socket of the main connection (_lmGen): the 1.0 x competitor alone, drawn' },
    'merge-own': { kind: 'probe', probe: 'm2', m2: 'own', expect: 'drawn', cls: 'amb', desc: 'his player 1.0 x; own cells named X (1.0 x, not his row) touching a 0.6 x enemy X of their raw colour: own and not own are never one player, two competitors, drawn' },
    'merge-boundary-lo': { kind: 'probe', probe: 'm2', m2: 'bound', total: 1.22, listAge: 0, expect: 'drawn', cls: 'amb', desc: 'as merge-heavy, bound 1.25 (list just come), the competitor group 1.22 x: a plausible player, drawn' },
    'merge-boundary-hi': { kind: 'probe', probe: 'm2', m2: 'bound', total: 1.28, listAge: 0, expect: 'hidden', cls: 'samecol', desc: 'as merge-boundary-lo, the group 1.28 x: one player too heavy to be him, hidden by his pieces' }
};
function colOf(pid: number): string { return '#' + (((Math.imul(pid + 1, 2654435761) >>> 8) & 0xffffff) | 0x101010).toString(16).padStart(6, '0'); }
interface NewCellOpt {
    virus?: boolean;
    s?: number;
    name?: string;
    own?: boolean;
    unit?: boolean;
    twin?: BenchCell | null;
    col?: string;
    ph?: number;
    pid?: number;
    unitOf?: number;
}
function newCell(env: BenchEnv, id: number, x: number, y: number, r: number, opt: NewCellOpt): BenchCell {
    const c = new env.W.legendmod1!(id, x, y, r, '#33aa66', false, !!opt.virus, false, false, false);
    c.targetX = x; c.targetY = y; c.targetSize = r; c.size = r;
    c.spectator = opt.s || 0;
    c._lmSrvName = opt.name || '';
    c.isPlayerCell = !!opt.own;
    c.isPlayerCellMulti = !!opt.unit;
    c.invisible = !!opt.twin;
    c._lmMbTwin = opt.twin || null;
    if (opt.col) c._lmRawColor = opt.col;
    c._bx = x; c._by = y; c._ph = opt.ph || 0;
    c._bpid = opt.pid === undefined ? -1 : opt.pid;
    env.LM.cells.push(c);
    return c;
}
function stubSpect(env: BenchEnv, number: number, player: boolean, rect: number[]): BenchSpect {
    const clock = env.clock;
    return {
        number, player, _rect: rect,
        isSocketOpen() { return true; }, _lmFeedOk() { return true; }, _lmCoverageOk() { return true; },
        _lmWorldStamp() { return clock.t - 8; },
        _lmServerViewDisplay(out: number[]) { out[0] = this._rect[0]; out[1] = this._rect[1]; out[2] = this._rect[2]; out[3] = this._rect[3]; return out; }
    };
}
/* main + units + Full Map tiles round centre c0 (or sc.extra views); place(): a drawn copy on the
 * first connection that sees the entity, hidden copies (twins) on the others */
function world(env: BenchEnv, sc: SceneDef, c0: { x: number; y: number }, extra?: number[][]) {
    const { W } = env;
    const units = sc.units || 0, fm = sc.fm || 0;
    const centres = [c0];
    for (let u = 1; u <= units; u++) { const a = 2 * Math.PI * (u - 1) / units; centres.push({ x: c0.x + 900 * Math.cos(a), y: c0.y + 600 * Math.sin(a) }); }
    const views = centres.map((c) => [c.x - VIEW_W / 2, c.y - VIEW_H / 2, c.x + VIEW_W / 2, c.y + VIEW_H / 2]);
    const tw = 2 * HALF / 5, th = 2 * HALF / 3;
    for (let t = 0; t < fm; t++) { const cx = -HALF + tw * (t % 5 + 0.5), cy = -HALF + th * (Math.floor(t / 5) + 0.5); views.push([cx - tw * 0.55, cy - th * 0.55, cx + tw * 0.55, cy + th * 0.55]); }
    if (extra) for (const v of extra) views.push(v);
    const nConn = views.length;
    for (let k = 1; k < nConn; k++) W.spects.push(stubSpect(env, k, k <= units, views[k]));
    setFeed(env, nConn);
    const inV = (v: number[], x: number, y: number): boolean => x > v[0] && x < v[2] && y > v[1] && y < v[3];
    const st = { id: 1 };
    const place = (x: number, y: number, r: number, opt: NewCellOpt): number => {
        let drawn: BenchCell | null = null, n = 0;
        for (let k = 0; k < nConn; k++) {
            if (!inV(views[k], x, y)) continue;
            const c = newCell(env, st.id++, x, y, r, Object.assign({}, opt, { s: k, twin: drawn, own: !!opt.own && k === 0, unit: opt.unitOf === k, ph: opt.ph }));
            if (!drawn) drawn = c;
            n++;
        }
        return n;
    };
    const finish = (): void => {
        const v0 = views[0], LM = env.LM;
        Object.assign(LM, { srvViewMinX: v0[0], srvViewMinY: v0[1], srvViewMaxX: v0[2], srvViewMaxY: v0[3], viewX: c0.x, viewY: c0.y });
        Object.assign(LM, { camMinX: -HALF, camMinY: -HALF, camMaxX: HALF, camMaxY: HALF });
    };
    return { centres, views, nConn, inV, place, st, finish };
}
/* own cells (main 4 'Main', each unit 3 'UnitN'); players[] gets them */
function ownCells(env: BenchEnv, sc: SceneDef, w: ReturnType<typeof world>, players: PlayerTrack[]): void {
    let mainMass = 0;
    const units = sc.units || 0;
    const pid0 = players.length;
    for (let p = 0; p < 4; p++) { const r = 150 - p * 20; mainMass += r * r; w.place(w.centres[0].x + (p ? 160 * Math.cos(p * 2.1) : 0), w.centres[0].y + (p ? 160 * Math.sin(p * 2.1) : 0), r, { own: true, name: 'Main', ph: p, pid: pid0, col: colOf(pid0) }); }
    players.push({ pid: pid0, name: 'Main', x: w.centres[0].x, y: w.centres[0].y, m: mainMass });
    for (let u = 1; u <= units; u++) {
        let m = 0;
        const pid = players.length;
        for (let p = 0; p < 3; p++) {
            const r = 120 - p * 15, x = w.centres[u].x + (p ? 160 * Math.cos(p * 2.1) : 0), y = w.centres[u].y + (p ? 160 * Math.sin(p * 2.1) : 0);
            m += r * r;
            const own = newCell(env, w.st.id++, x, y, r, { s: u, unit: true, name: 'Unit' + u, ph: p, pid, col: colOf(pid) });
            for (let k = 0; k < w.nConn; k++) if (k !== u && (k === 0 || k > units) && w.inV(w.views[k], x, y)) newCell(env, w.st.id++, x, y, r, { s: k, twin: own, name: 'Unit' + u, ph: p, pid, col: colOf(pid) });
        }
        players.push({ pid, name: 'Unit' + u, x: w.centres[u].x, y: w.centres[u].y, m });
    }
}
function ghost(env: BenchEnv, truth: number[], pid: number, x: number, y: number, R: number, row: LbRow): void {
    env.LM.ghostCells.push({ x, y, size: R, mass: ~~(R * R / 100), rawX: x });
    env.LM.leaderboard.push(row);
    truth.push(pid);
}
function buildMixed(env: BenchEnv, sc: SceneDef, rnd: () => number): BuildInfo {
    const { LM } = env;
    const w = world(env, sc, { x: 600, y: -400 });
    const players: PlayerTrack[] = [];
    ownCells(env, sc, w, players);
    const size = (): number => { const r = rnd(); return Math.round(r < 0.7 ? 32 + rnd() * 50 : r < 0.95 ? 82 + rnd() * 170 : 250 + rnd() * 450); };
    const names: string[] = [];
    let guard = 0;
    while (LM.cells.length < (sc.cells || 0) && guard++ < 200000) {
        const cx = (rnd() - 0.5) * 2 * (HALF - 300), cy = (rnd() - 0.5) * 2 * (HALF - 300);
        if (rnd() < 0.08) { w.place(cx, cy, 100, { virus: true }); continue; }
        const q = rnd(), name = q < 0.1 ? '' : q < 0.15 && names.length ? names[(rnd() * names.length) | 0] : 'P' + players.length;
        if (name && names.indexOf(name) < 0) names.push(name);
        const n = 1 + ((rnd() * 8) | 0), pid = players.length, col = colOf(pid);
        let m = 0, sx = 0, sy = 0, seen = 0;
        for (let k = 0; k < n; k++) {
            const r = size(), x = cx + (rnd() - 0.5) * 500, y = cy + (rnd() - 0.5) * 500;
            seen += w.place(x, y, r, { name, ph: rnd() * 6.28, pid, col });
            m += r * r; sx += x * r * r; sy += y * r * r;
        }
        if (seen) players.push({ pid, name, x: sx / m, y: sy / m, m });
    }
    const ghostTarget = sc.ghosts || 0;
    const present = Math.round(ghostTarget * 0.8);
    const top = players.slice().sort((a, b) => (b.m || 0) - (a.m || 0)).slice(0, present);
    if (top.indexOf(players[0]) < 0) top[top.length - 1] = players[0];
    const truth: number[] = [];
    for (const p of top) ghost(env, truth, p.pid, p.x! + (rnd() - 0.5) * 120, p.y! + (rnd() - 0.5) * 120, Math.sqrt(p.m!), { nick: p.name });
    for (let g = top.length; g < ghostTarget; g++) {
        const sz = 150 + rnd() * 300, x = (rnd() - 0.5) * 2 * (HALF - 500), y = (rnd() - 0.5) * 2 * (HALF - 500);
        ghost(env, truth, -1, x, y, sz, { nick: rnd() < 0.2 ? '' : 'Gone' + g });
    }
    w.finish();
    return { truth };
}
/* a split player: k pieces, total mass R^2 (biggest share w0), in a disk of spread * R round (x, y) */
function splitPlayer(w: ReturnType<typeof world>, rnd: () => number, x: number, y: number, R: number, k: number, w0: number, spread: number, opt: NewCellOpt): void {
    const ws = [w0]; let s = 0;
    for (let i = 1; i < k; i++) { const v = 0.6 + rnd() * 0.8; ws.push(v); s += v; }
    for (let i = 1; i < k; i++) ws[i] = ws[i] / s * (1 - w0);
    for (let i = 0; i < k; i++) {
        const r = Math.max(40, R * Math.sqrt(ws[i]));
        let px = x, py = y;
        if (i) { const a = rnd() * 2 * Math.PI, d = (0.35 + 0.65 * Math.sqrt(rnd())) * spread * R; px = x + Math.cos(a) * d; py = y + Math.sin(a) * d; }
        w.place(px, py, r, Object.assign({ ph: rnd() * 6.28 }, opt));
    }
}
function filler(env: BenchEnv, w: ReturnType<typeof world>, rnd: () => number, n: number, box: number[], players: PlayerTrack[]): void {
    const { LM } = env;
    const start = LM.cells.length;
    let guard = 0;
    while (LM.cells.length - start < n && guard++ < 100000) {
        const cx = box[0] + rnd() * (box[2] - box[0]), cy = box[1] + rnd() * (box[3] - box[1]);
        if (rnd() < 0.06) { w.place(cx, cy, 100, { virus: true }); continue; }
        const pid = players.length, name = rnd() < 0.12 ? '' : 'F' + pid, k = 1 + ((rnd() * 6) | 0);
        for (let i = 0; i < k; i++) w.place(cx + (rnd() - 0.5) * 300, cy + (rnd() - 0.5) * 300, Math.round(32 + rnd() * 110), { name, ph: rnd() * 6.28, pid, col: colOf(pid) });
        players.push({ pid, name });
    }
}
function buildOverlap(env: BenchEnv, sc: SceneDef, rnd: () => number): BuildInfo {
    const w = world(env, sc, { x: 0, y: 0 });
    const players: PlayerTrack[] = [], truth: number[] = [];
    ownCells(env, sc, w, players);
    const B = 3000;
    for (let p = 0; p < 40; p++) {
        const pid = players.length, name = 'T' + (p % 8), R = 450 + rnd() * 400;
        const x = (rnd() - 0.5) * 2 * (B - 600), y = (rnd() - 0.5) * 2 * (B - 600);
        splitPlayer(w, rnd, x, y, R, 8, 0.36, 1.4, { name, pid, col: colOf(pid) });
        players.push({ pid, name });
        ghost(env, truth, pid, x + (rnd() - 0.5) * 80, y + (rnd() - 0.5) * 80, R, { nick: name });
    }
    for (let g = 0; g < 10; g++) {
        const R = 450 + rnd() * 400, x = (rnd() - 0.5) * 2 * (B - 600), y = (rnd() - 0.5) * 2 * (B - 600);
        ghost(env, truth, -1, x, y, R, { nick: g < 7 ? 'T' + (g % 8) : g < 9 ? 'Gone' + g : '' });
    }
    filler(env, w, rnd, 2500, [-B, -B, B, B], players);
    w.finish();
    return { truth };
}
/* crowds of same-name players (each crowd one nick), 10 % of a crowd's players the previous one's colour */
function crowds(
    _env: BenchEnv, w: ReturnType<typeof world>, rnd: () => number, truth: number[], players: PlayerTrack[], sizes: number[],
    centres: Array<{ name: string; x: number; y: number }>, spreadIn: (cc: { name: string; x: number; y: number }) => { x: number; y: number },
    pieces: number, Rlo: number, Rspan: number, w0: number, spread: number
): void {
    for (let ci = 0; ci < sizes.length; ci++) {
        const cc = centres[ci];
        let prevCol: string | null = null;
        for (let p = 0; p < sizes[ci]; p++) {
            const pid = players.length, name = cc.name, R = Rlo + rnd() * Rspan;
            const col: string = prevCol && rnd() < 0.1 ? prevCol : colOf(pid);
            prevCol = col;
            const pos = spreadIn(cc);
            splitPlayer(w, rnd, pos.x, pos.y, R, pieces, w0, spread, { name, pid, col });
            players.push({ pid, name, col });
            ghost(_env, truth, pid, pos.x + (rnd() - 0.5) * 60, pos.y + (rnd() - 0.5) * 60, R, { nick: name });
        }
    }
}
function buildSplit(env: BenchEnv, sc: SceneDef, rnd: () => number): BuildInfo {
    const w = world(env, sc, { x: 600, y: -400 });
    const players: PlayerTrack[] = [], truth: number[] = [];
    ownCells(env, sc, w, players);
    const centres = [{ x: 1500, y: -700 }, { x: -4000, y: 3500 }, { x: 4200, y: 4200 }, { x: -4500, y: -4200 }, { x: 4300, y: -4300 }, { x: -200, y: 300 }].map((c, i) => Object.assign({ name: 'S' + i }, c));
    const disk = (cc: { x: number; y: number }) => { const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * 750; return { x: cc.x + Math.cos(a) * d, y: cc.y + Math.sin(a) * d }; };
    crowds(env, w, rnd, truth, players, [3, 5, 7, 8, 10, 12], centres, disk, 16, 220, 200, 0.25, 1.3);
    for (let g = 0, ng = 50 - truth.length; g < ng; g++) {
        const R = 250 + rnd() * 150, cc = centres[g % 6];
        ghost(env, truth, -1, cc.x + 1400, cc.y + 300, R, { nick: cc.name });
    }
    filler(env, w, rnd, 1500, [-HALF + 300, -HALF + 300, HALF - 300, HALF - 300], players);
    w.finish();
    return { truth };
}
/* concentrated candidates seen by overlapping tiles: the main view (4400 x 2475 round 0, 0) and four
 * tiles that all cover the centre, so each cell there has 3..5 copies (one drawn) */
function buildConc(env: BenchEnv, sc: SceneDef, rnd: () => number): BuildInfo {
    const tiles = [[-3200, -2600, 1600, 2600], [-1600, -2600, 3200, 2600], [-3200, -2600, 3200, 1000], [-3200, -1000, 3200, 2600]];
    const w = world(env, sc, { x: 0, y: 0 }, tiles);
    const players: PlayerTrack[] = [], truth: number[] = [];
    ownCells(env, sc, w, players);
    const centres: Array<{ name: string; x: number; y: number }> = [];
    for (let i = 0; i < 6; i++) centres.push({ name: 'K' + i, x: 0, y: 0 });
    const box = () => ({ x: (rnd() - 0.5) * 3000, y: (rnd() - 0.5) * 2400 });
    crowds(env, w, rnd, truth, players, [5, 5, 5, 5, 5, 5], centres, box, 14, 260, 160, 0.3, 1.3);
    for (let g = 0; g < 6; g++) { const p = box(); ghost(env, truth, -1, p.x, p.y, 260 + rnd() * 160, { nick: 'K' + g }); }
    filler(env, w, rnd, 1200, [-1500, -1200, 1500, 1200], players);
    w.finish();
    return { truth };
}
/* mixed-direction twins (FM-01): pairs in the vertical tile seams (both tiles see them); each pair two
 * cells of radius r touching, copies on tiles A and B only, the drawn copy per cell by mode (bits 0-1:
 * cell 1 / cell 2 drawn from B), bit 2: one player split (B one colour) or two players (B two
 * colours); A gives both cells one colour. Ghost per pair 2 x the pieces' mass / 0.8 */
function buildTwins(env: BenchEnv, sc: SceneDef, rnd: () => number): BuildInfo {
    const w = world(env, sc, { x: 0, y: -6000 });
    const players: PlayerTrack[] = [], truth: number[] = [];
    const tw = 2 * HALF / 5;
    let p = 0;
    for (let k = 1; k <= 4; k++) {
        const bx = -HALF + tw * k;
        for (let y = -3800; y <= 6000 && p < 40; y += 900) {
            if (Math.abs(Math.abs(y) - 2357) < 450) continue;
            const r = Math.round(70 + rnd() * 50), mode = p & 7, split = (mode & 4) !== 0;
            const conns: number[] = [];
            for (let c = 1; c < w.nConn && conns.length < 2; c++) if (w.inV(w.views[c], bx, y) && w.inV(w.views[c], bx, y + 2 * r)) conns.push(c);
            if (conns.length < 2) continue;
            const pid1 = players.length, pid2 = split ? pid1 : pid1 + 1, name = 'W' + (p % 5), ph = rnd() * 6.28;
            players.push({ pid: pid1, name }); if (!split) players.push({ pid: pid2, name });
            const colA = colOf(10000 + p);
            for (let i = 0; i < 2; i++) {
                const yy = y + i * 2 * r, pid = i ? pid2 : pid1, colB = colOf(20000 + 2 * p + (split ? 0 : i));
                const viaB = ((mode >> i) & 1) === 1;
                const first = viaB ? { s: conns[1], col: colB } : { s: conns[0], col: colA };
                const second = viaB ? { s: conns[0], col: colA } : { s: conns[1], col: colB };
                const d = newCell(env, w.st.id++, bx, yy, r, { s: first.s, name, ph, pid, col: first.col });
                newCell(env, w.st.id++, bx, yy, r, { s: second.s, name, ph, pid, col: second.col, twin: d });
            }
            const R = Math.sqrt(2 * r * r / 0.8), gx = bx + (rnd() - 0.5) * 20;
            ghost(env, truth, pid1, gx, y + r, R, { nick: name });
            p++;
        }
    }
    filler(env, w, rnd, 2000, [-HALF + 300, -HALF + 300, HALF - 300, HALF - 300], players);
    w.finish();
    return { truth, mainPid: -2 };
}
/* probes: one ghost X at (0, 0), R 300 (R^2 90000: gLo 45000, gHi 112500..135000) */
const PROBE_CAM = { camMinX: -HALF, camMinY: -HALF, camMaxX: HALF, camMaxY: HALF, viewX: 0, viewY: 0, srvViewMinX: -2200, srvViewMinY: -1200, srvViewMaxX: 2200, srvViewMaxY: 1200 };
/* the merge probes of FM-R08 (probe 'm2'), placed by hand: his player T (truth), competitors E / F
 * named X; per piece [x, y, r]; on (main) connection 0; with sc.m2 cross / crossheavy tile 1 sees
 * every piece as a copy hidden behind the main one (_lmMbTwin), in colours of its own */
function buildMerge2(env: BenchEnv, sc: SceneDef, rnd: () => number): BuildInfo {
    const { LM, W } = env;
    const R2 = 90000, two = sc.m2 === 'cross' || sc.m2 === 'crossheavy';
    if (two) W.spects.push(stubSpect(env, 1, false, [-HALF, -HALF, HALF, HALF]));
    setFeed(env, two ? 2 : 1);
    let id = 1;
    const put = (pcs: Array<[number, number, number]>, pid: number, col: string, opt?: { own?: boolean; gen?: number; colB?: string }): void => {
        const o = opt || {};
        for (const [x, y, r] of pcs) {
            const c = newCell(env, id++, x, y, r, { s: 0, name: 'X', pid, col, own: !!o.own, ph: rnd() * 6.28 });
            if (o.gen !== undefined) c._lmGen = o.gen;
            if (two) newCell(env, id++, x, y, r, { s: 1, name: 'X', pid, col: o.colB || colOf(100 + pid), ph: rnd() * 6.28, twin: c });
        }
    };
    const ringT: Array<[number, number, number]> = [];
    for (let i = 0; i < 8; i++) ringT.push([i ? Math.cos(i * 0.9) * 130 : 0, i ? Math.sin(i * 0.9) * 130 : 0, 106]);
    const ring = (cx: number, d: number): Array<[number, number, number]> => {
        const a: Array<[number, number, number]> = [];
        for (let i = 0; i < 8; i++) a.push([cx + Math.cos(i * 0.785) * d, Math.sin(i * 0.785) * d, 106]);
        return a;
    };
    const three = (r: number): Array<[number, number, number]> => [[640, 0, r], [450, 290, r], [450, -290, r]];
    const T = 0, E = 1, F = 2;
    let mainPid = -2;
    if (sc.m2 === 'separated') {
        put(ringT, T, colOf(T));
        put(ring(620, 100), E, colOf(E));
        put([[-620, 0, 134], [-620, 200, 134], [-620, -200, 134]], F, colOf(E));
    } else if (sc.m2 === 'cross') {
        const cT = colOf(T), bT = colOf(100 + T), bE = sc.sameB ? bT : colOf(100 + E);
        put([[0, 0, 160], [200, 0, 95], [0, 200, 95], [-200, 0, 95], [0, -200, 95]], T, cT, { colB: bT });
        put([[420, -165, 107], [420, -55, 107], [420, 55, 107], [420, 165, 107]], E, cT, { colB: bE });
    } else if (sc.m2 === 'crossheavy') {
        put(ringT, T, colOf(T));
        put(ring(450, 120), E, colOf(E));
        put(three(134), F, colOf(E));
    } else if (sc.m2 === 'stale') {
        LM._connectSeq = 2;
        put(ringT, T, colOf(T), { gen: 2 });
        put(ring(450, 120), E, colOf(E), { gen: 2 });
        put(three(134), F, colOf(E), { gen: 1 });
    } else if (sc.m2 === 'own') {
        const O = 3, cO = colOf(O);
        mainPid = O;
        put(ringT, T, colOf(T));
        put([[-500, 100, 150], [-500, -100, 150], [-640, 100, 150], [-640, -100, 150]], O, cO, { own: true });
        put([[-500, 330, 134], [-500, -330, 134], [-700, 0, 134]], F, cO);
    } else if (sc.m2 === 'bound') {
        put(ringT, T, colOf(T));
        put(ring(450, 120), E, colOf(E));
        put(three(Math.sqrt((sc.total! - 8 * 106 * 106 / R2) * R2 / 3)), F, colOf(E));
    } else throw new Error('merge probe ' + sc.m2);
    if (sc.permute) for (let i = LM.cells.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)), t = LM.cells[i]; LM.cells[i] = LM.cells[k]; LM.cells[k] = t; }
    const truth: number[] = [];
    ghost(env, truth, T, 0, 0, 300, { nick: 'X' });
    Object.assign(LM, PROBE_CAM);
    return { truth, mainPid };
}
function buildProbe(env: BenchEnv, sc: SceneDef, rnd: () => number): BuildInfo {
    const { LM, W } = env;
    if (sc.probe === 'm2') return buildMerge2(env, sc, rnd);
    const cam = PROBE_CAM;
    const conns = sc.probe === 'copies' || sc.probe === 'seam' ? 3 : 1;
    for (let k = 1; k < conns; k++) W.spects.push(stubSpect(env, k, false, [-HALF, -HALF, HALF, HALF]));
    setFeed(env, conns);
    const truth: number[] = [];
    if (sc.probe === 'seam') {
        let sid = 1;
        for (let i = 0; i < 8; i++) newCell(env, sid++, i ? Math.cos(i * 0.9) * 130 : 0, i ? Math.sin(i * 0.9) * 130 : 0, 106, { s: 0, name: 'X', pid: 0, col: colOf(0), ph: rnd() * 6.28 });
        for (let i = 0; i < 8; i++) newCell(env, sid++, 470 + (i & 3) * 60, (i < 4 ? -1 : 1) * (60 + (i & 1) * 50), 95, { s: i < 4 ? 1 : 2, name: 'X', pid: 1, col: colOf(1), ph: rnd() * 6.28 });
        ghost(env, truth, 0, 0, 0, 300, { nick: 'X' });
        Object.assign(LM, cam);
        return { truth, mainPid: -2 };
    }
    let id = 1, pid = 0;
    const put = (x: number, y: number, r: number, opt: NewCellOpt): void => {
        let drawn: BenchCell | null = null;
        for (let k = 0; k < conns; k++) {
            const c = newCell(env, id++, x, y, r, Object.assign({ ph: rnd() * 6.28 }, opt, { s: k, twin: drawn, own: !!opt.own && k === 0 }));
            if (!drawn) drawn = c;
        }
    };
    let T: number;
    if (sc.probe === 'own') {
        T = pid++;
        for (let i = 0; i < 4; i++) put(Math.cos(i * 1.57) * 90, Math.sin(i * 1.57) * 90, 150, { own: true, name: 'X', pid: T, col: colOf(T) });
        const E = pid++;
        for (let i = 0; i < 8; i++) put(250 + Math.cos(i * 0.785) * 120, Math.sin(i * 0.785) * 120, 106, { name: 'X', pid: E, col: colOf(E) });
    } else if (sc.probe !== 'merge') {
        T = pid++;
        for (let i = 0; i < 8; i++) put(i ? Math.cos(i * 0.9) * 130 : 0, i ? Math.sin(i * 0.9) * 130 : 0, 106, { name: 'X', pid: T, col: colOf(T) });
        if (sc.probe === 'amb') { const E = pid++; for (let i = 0; i < 8; i++) put(450 + Math.cos(i * 0.785) * 120, Math.sin(i * 0.785) * 120, 106, { name: 'X', pid: E, col: colOf(E) }); }
    } else {
        T = sc.gone ? -1 : pid++;
        if (T >= 0) for (let i = 0; i < 8; i++) put(i ? Math.cos(i * 0.9) * 130 : 0, i ? Math.sin(i * 0.9) * 130 : 0, 106, { name: 'X', pid: T, col: colOf(T) });
        const E = pid++, F = pid++;
        for (let i = 0; i < 8; i++) put(450 + Math.cos(i * 0.785) * 120, Math.sin(i * 0.785) * 120, 106, { name: 'X', pid: E, col: colOf(E) });
        for (let i = 0; i < 3; i++) put(i ? 450 : 640, i ? (i === 1 ? 290 : -290) : 0, 134, { name: 'X', pid: F, col: colOf(sc.ownCol ? F : E) });
    }
    const pf = pid;
    for (let f = 0; f < (sc.filler || 0); f++) { const P = pf + (f >> 2); put(-650 + (f % 11) * 50, -250 + ((f / 11) | 0) * 50, 45, { name: 'X', pid: P, col: colOf(P) }); }
    ghost(env, truth, T, 0, 0, 300, sc.self ? { nick: 'X', id: 'isPlayer' } : { nick: 'X' });
    Object.assign(LM, cam);
    return { truth, mainPid: sc.probe === 'own' ? T : -2 };
}
/* the list sorted by x (rows and truth with it; x made unique): ghost i is slot i of _lmGhostHit */
function sortGhosts(env: BenchEnv, info: BuildInfo): void {
    const LM = env.LM, n = LM.ghostCells.length, ord: number[] = [];
    for (let i = 0; i < n; i++) ord.push(i);
    ord.sort((a, b) => LM.ghostCells[a].x - LM.ghostCells[b].x || a - b);
    const gc = ord.map((i) => LM.ghostCells[i]), lb = ord.map((i) => LM.leaderboard[i]), tr = ord.map((i) => info.truth[i]);
    for (let i = 1; i < n; i++) if (!(gc[i].x > gc[i - 1].x)) { gc[i].x = gc[i - 1].x + 1e-3; gc[i].rawX = gc[i].x; }
    LM.ghostCells = gc; LM.leaderboard = lb; info.truth = tr;
}

/* ---------------------------------------------------------------- reference (ground truth) */
function snapshot(env: BenchEnv): SnapState {
    const byName = new Map<string, CellRecord[]>(), ownMain: CellRecord[] = [], rec = new Map<BenchCell, CellRecord>(), feed = env.api.feed;
    const gen: number[] = [env.LM._connectSeq || 0];
    for (const sp of env.W.spects) if (sp && sp.number > 0) gen[sp.number] = Number.isFinite(sp.connectionGeneration) ? sp.connectionGeneration! : NaN;
    for (const c of env.LM.cells) {
        if (c.isVirus || !(c.size >= 40)) continue;
        const hid = c.invisible === true, s = c.spectator > 0 ? c.spectator : 0, g = gen[s];
        const r: CellRecord = {
            x: c.x, y: c.y, r: c.size, r2: c.size * c.size, pid: c._bpid, col: c._lmRawColor, s, hid, tw: null,
            skip: hid && (!c._lmMbTwin || c._lmMbTwin.invisible === true),
            stale: s > 0 && !!feed && feed[s] !== true || c._lmGen !== undefined && g === g && g !== undefined && c._lmGen !== g,
            own: !!(c.isPlayerCell || c.isPlayerCellMulti), main: s === 0, k: -1, at: -1
        };
        rec.set(c, r);
        const nm = c._lmSrvName || '';
        let l = byName.get(nm); if (!l) byName.set(nm, l = []);
        l.push(r);
        if (r.own && r.main) ownMain.push(r);
    }
    for (const [c, r] of rec) if (r.hid && c._lmMbTwin) r.tw = rec.get(c._lmMbTwin) || null;
    return { byName, ownMain, none: [], stamp: 0 };
}
function refGroups(snap: SnapState, pcs: CellRecord[], R2: number, gap: number) {
    const n = pcs.length, st = ++snap.stamp;
    pcs.sort((a, b) => a.s - b.s || a.x - b.x);
    const u = new Int32Array(n);
    let maxR = 0;
    for (let i = 0; i < n; i++) { u[i] = i; pcs[i].k = i; pcs[i].at = st; if (!pcs[i].own && pcs[i].r2 <= R2 && pcs[i].r > maxR) maxR = pcs[i].r; }
    const find = (a: number): number => { while (u[a] !== a) { u[a] = u[u[a]]; a = u[a]; } return a; };
    const join = (a: number, b: number): void => { a = find(a); b = find(b); if (a !== b) u[a] = b; };
    for (let a = 0, own0 = -1; a < n; a++) {
        const A = pcs[a];
        if (a && A.s !== pcs[a - 1].s) own0 = -1;
        if (A.own) { if (own0 < 0) own0 = a; else join(a, own0); continue; }
        if (!A.col || A.r2 > R2) continue;
        for (let b = a - 1; b >= 0; b--) {
            const B = pcs[b];
            if (B.s !== A.s || A.x - B.x > A.r + maxR + gap) break;
            if (B.own || B.col !== A.col || B.r2 > R2) continue;
            const dx = A.x - B.x, dy = A.y - B.y, lim = A.r + B.r + gap;
            if (dx * dx + dy * dy <= lim * lim) join(a, b);
        }
    }
    const root = new Int32Array(n), mass = new Float64Array(n), split = new Uint8Array(n), pids = new Map<number, Set<number>>(), ev = new Map<number, Map<number, string>>();
    for (let i = 0; i < n; i++) {
        const r = root[i] = find(i);
        mass[r] += pcs[i].r2;
        let p = pids.get(r); if (!p) pids.set(r, p = new Set());
        p.add(pcs[i].pid);
    }
    const note = (g: number, s: number, col: string | undefined): void => {
        if (!col) return;
        let m = ev.get(g); if (!m) ev.set(g, m = new Map());
        const c0 = m.get(s);
        if (c0 === undefined) m.set(s, col); else if (c0 !== col) split[g] = 1;
    };
    for (let i = 0; i < n; i++) {
        const h = pcs[i], d = h.tw;
        if (!h.hid || !d || d.at !== st || d.s === h.s) continue;
        note(root[d.k], h.s, h.col);
        note(root[i], d.s, d.col);
    }
    return { root, mass, split, pids };
}
function expectGhosts(env: BenchEnv, snap: SnapState, info: BuildInfo, hiR: number): string[] {
    const LM = env.LM, link = env.api.link, out: string[] = [];
    for (let g = 0; g < LM.ghostCells.length; g++) {
        const gh = LM.ghostCells[g], row = LM.leaderboard[g], nick = (row && row.nick) || '', R2 = gh.size * gh.size, reach2 = 6.25 * R2;
        const kind = !row ? 0 : nick ? 1 : 2;
        const acc = new Map<number, { m: number; inside: boolean }>(), pcs: CellRecord[] = [];
        const scan = (list: CellRecord[]): void => {
            for (const c of list) {
                if (c.skip || c.stale || c.pid < 0) continue;
                const dx = c.x - gh.x, dy = c.y - gh.y, d2 = dx * dx + dy * dy;
                if (d2 >= reach2 || (kind === 2 && d2 >= R2)) continue;
                if (c.r2 > hiR * R2) continue;
                pcs.push(c);
                if (c.hid) continue;
                let a = acc.get(c.pid); if (!a) acc.set(c.pid, a = { m: 0, inside: false });
                a.m += c.r2; if (d2 < R2) a.inside = true;
            }
        };
        if (kind === 0) for (const l of snap.byName.values()) scan(l);
        else scan(snap.byName.get(kind === 1 ? nick : '') || snap.none);
        const plaus = (a: { m: number; inside: boolean } | undefined): boolean => !!a && a.m >= 0.5 * R2 && a.m <= hiR * R2;
        const T = info.truth[g], aT = acc.get(T), presentT = T >= 0 && plaus(aT) && !!aT && aT.inside;
        const G = refGroups(snap, pcs, R2, link * gh.size);
        const heavy = new Uint8Array(pcs.length);
        let sameCol = false;
        for (const [r, ps] of G.pids) {
            if (ps.size < 2 || G.split[r]) continue;
            if (ps.has(T)) sameCol = true;
            if (G.mass[r] > hiR * R2) heavy[r] = 1;
        }
        const rest = new Map<number, number>(), restS = new Map<number, number>();
        for (let i = 0; i < pcs.length; i++) {
            const c = pcs[i];
            if (heavy[G.root[i]]) continue;
            if (!c.hid) rest.set(c.pid, (rest.get(c.pid) || 0) + c.r2);
            const k = c.pid * 4096 + c.s;
            restS.set(k, (restS.get(k) || 0) + c.r2);
        }
        const restMax = new Map<number, number>();
        for (const [k, m] of restS) { const p = Math.floor(k / 4096); if (!(restMax.get(p)! >= m)) restMax.set(p, m); }
        let comp = 0, compIn = 0, compMerged = 0;
        for (const [p, a] of acc) {
            if (p === T || !plaus(a)) continue;
            comp++; if (a.inside) compIn++;
            if ((rest.get(p) || 0) < 0.5 * R2 && (restMax.get(p) || 0) < 0.5 * R2) compMerged++;
        }
        let e: string;
        if (row && row.id === 'isPlayer' && presentT && T === info.mainPid) e = 'self';
        else if (presentT && (sameCol || comp && comp === compMerged)) e = 'samecol';
        else if (presentT && !comp) e = 'hide';
        else if (presentT) e = 'amb';
        else if (comp === 1 && compIn === 1) e = 'look';
        else e = 'absent';
        out.push(e);
    }
    return out;
}
function candidates(env: BenchEnv, snap: SnapState, hiR: number, outD: Float64Array, outH: Float64Array): void {
    const LM = env.LM;
    for (let g = 0; g < LM.ghostCells.length; g++) {
        const gh = LM.ghostCells[g], row = LM.leaderboard[g], nick = (row && row.nick) || '', R2 = gh.size * gh.size, reach2 = 6.25 * R2;
        const me = !!(row && row.id === 'isPlayer');
        let d = 0, h = 0;
        const scan = (list: CellRecord[], extra: boolean): void => {
            for (const c of list) {
                if (c.skip) continue;
                if (extra && list === snap.ownMain && (snap.byName.get(nick) || snap.none).indexOf(c) >= 0) continue;
                const dx = c.x - gh.x, dy = c.y - gh.y, d2 = dx * dx + dy * dy;
                if (!(d2 < reach2)) continue;
                if (!c.own && (!nick && d2 >= R2 || c.r2 > hiR * R2)) continue;
                if (c.hid) h++; else d++;
            }
        };
        scan(snap.byName.get(nick) || snap.none, false);
        if (me) scan(snap.ownMain, true);
        outD[g] = d; outH[g] = h;
    }
}

/* ---------------------------------------------------------------- one fixture, one run */
function stats(a: Float64Array | number[], n?: number): { n: number; p50: number; p95: number; p99: number; max: number } {
    const len = n === undefined ? a.length : n;
    if (!len) return { n: 0, p50: 0, p95: 0, p99: 0, max: 0 };
    const s = Float64Array.from(a instanceof Float64Array ? a.subarray(0, len) : a.slice(0, len)).sort();
    const q = (p: number): number => { const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
    return { n: s.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[s.length - 1] };
}
const PROBE_FRAMES = { warm: 10, frames: 30, check: 20 };
interface FixtureOpt {
    warm?: number;
    frames?: number;
    check?: number;
    timed?: boolean;
    churn?: number;
    hold?: number;
    inspect?: (env: BenchEnv, info: BuildInfo) => void;
}
function runFixture(S: LoadedSource, name: string, o: FixtureOpt): FixtureResult {
    const sc = SCENES[name], probe = sc.kind === 'probe';
    const env = makeEnv(S), { LM, api, clock } = env, D = api.drawRender;
    const rnd = rng(sc.seed || 777 + name.length * 13);
    const builders: Record<string, (env: BenchEnv, sc: SceneDef, rnd: () => number) => BuildInfo> = {
        mixed: buildMixed, overlap: buildOverlap, split: buildSplit, conc: buildConc, twins: buildTwins, probe: buildProbe
    };
    const info = builders[sc.kind](env, sc, rnd);
    if (info.mainPid === undefined) info.mainPid = 0;
    if (o.hold !== undefined && api.hold) api.hold.ms = o.hold;
    const judged0 = api.hold ? api.hold.judged : 0;
    sortGhosts(env, info);
    const WARM = probe ? PROBE_FRAMES.warm : (o.warm ?? 0);
    const FR = probe ? PROBE_FRAMES.frames : (o.frames ?? 0);
    const CK = probe ? PROBE_FRAMES.check : (o.check ?? 0);
    const cells = LM.cells, FRAME = 1000 / 60, G = LM.ghostCells.length, GMAX = api.groupMax, PMAX = api.poolMax;
    let drawnCells = 0; for (const c of cells) if (!c.invisible) drawnCells++;
    const times = new Float64Array(Math.max(1, FR)), hidF = new Float64Array(Math.max(1, FR));
    const candD = new Float64Array(G), candH = new Float64Array(G), candAll = new Float64Array(Math.max(1, CK * G));
    let nt = 0, nc = 0, capHits = 0;
    const capGhosts = new Set<number>();
    let listAt = clock.t, boardDue = true;
    const board = (): void => { if (api.rowsBoard) { LM.leaderboard = LM.leaderboard.slice(); api.rowsBoard(LM); } };
    const list = (): void => { LM.ghostCellsTime = clock.t; if (api.rowsList) api.rowsList(LM); boardDue = true; };
    board(); list();
    const corr: NonNullable<FixtureResult['corr']> = { checks: 0, byExp: {}, wp: 0, fr: 0, wpOver: 0, examples: [] };
    const hidCount = new Int32Array(G), wpG = new Int32Array(G), frG = new Int32Array(G), expFirst = new Array<string>(G);
    let flips = 0, prevHid: Uint8Array | null = null, verdicts = '', slotWarn = '';
    const total = WARM + FR + CK;
    for (let f = 0; f < total; f++) {
        clock.t += FRAME;
        LM.time = clock.t;
        LM._lmLastWorldUpdate = clock.t - 8;
        if (clock.t - listAt >= 1000) { listAt = clock.t; board(); list(); }
        else if (boardDue && clock.t - listAt >= 500) { boardDue = false; board(); }
        if (sc.listAge !== undefined) LM.ghostCellsTime = clock.t - sc.listAge;
        const ph = f * 0.05;
        for (let i = 0; i < cells.length; i++) { const c = cells[i]; c.x = c._bx + 12 * Math.sin(ph + c._ph); c.y = c._by + 12 * Math.cos(ph + c._ph); }
        if (o.churn && api.hold && typeof api.hold.mark === 'function') for (let k = 0; k < o.churn; k++) api.hold.mark(cells[(f * 7919 + k * 104729) % cells.length]);
        const rec = f >= WARM && f < WARM + FR, checkOn = f >= WARM + FR;
        if (f === WARM && FR && typeof global.gc === 'function') global.gc();
        const t0 = process.hrtime.bigint();
        try { D.drawGhostCells(); } catch (e: unknown) { env.errors.push('drawGhostCells threw: ' + ((e as { message?: string }) && (e as { message?: string }).message)); break; }
        const dt = Number(process.hrtime.bigint() - t0) / 1e6;
        const hit = api.hit();
        if (!hit) { env.errors.push('_lmGhostHit not found'); break; }
        const sl = D._lmGhostSlot;
        if (!slotWarn && sl && sl.length >= G) for (let g = 0; g < G; g++) if (sl[g] !== g) { slotWarn = 'ghost ' + g + ' has slot ' + sl[g] + ' (harness assumes ' + g + ')'; env.errors.push(slotWarn); break; }
        if (rec) {
            times[nt] = dt;
            let hid = 0; for (let g = 0; g < G; g++) if (hit[g] === 1) hid++;
            hidF[nt++] = hid;
        }
        if (checkOn) {
            const hiR = api.massMax ? api.massMax(LM.ghostCellsTime > 0 ? Math.max(0, clock.t - LM.ghostCellsTime) : NaN) : 1.5;
            const snap = snapshot(env);
            const exp = expectGhosts(env, snap, info, hiR);
            candidates(env, snap, hiR, candD, candH);
            const hidNow = new Uint8Array(G);
            for (let g = 0; g < G; g++) {
                const hidden = hit[g] === 1, e = exp[g], overCap = candD[g] > GMAX || candD[g] + candH[g] > PMAX;
                candAll[nc++] = candD[g] + candH[g];
                if (overCap) { capHits++; capGhosts.add(g); }
                hidNow[g] = hidden ? 1 : 0;
                if (hidden) hidCount[g]++;
                if (expFirst[g] === undefined) expFirst[g] = e;
                const key = e + (hidden ? ':hidden' : ':drawn');
                corr.byExp[key] = (corr.byExp[key] || 0) + 1;
                corr.checks++;
                const wrong = hidden && (e === 'amb' || e === 'absent');
                if (wrong) { corr.wp++; wpG[g]++; if (overCap) corr.wpOver++; if (corr.examples.length < 4 && !corr.examples.some((x) => x.ghost === g)) corr.examples.push({ ghost: g, nick: LM.leaderboard[g].nick, exp: e, cand: candD[g] + candH[g], overCap }); }
                if (!hidden && e === 'hide') { corr.fr++; frG[g]++; }
            }
            if (prevHid) for (let g = 0; g < G; g++) if (prevHid[g] !== hidNow[g]) flips++;
            prevHid = hidNow;
            verdicts += Array.from(hidNow).join('') + '|';
        }
    }
    if (o.inspect) o.inspect(env, info);
    const cand = stats(candAll, nc);
    const ghosts: NonNullable<FixtureResult['ghostVerdicts']> = [];
    for (let g = 0; g < G; g++) ghosts.push({ nick: LM.leaderboard[g].nick || '', exp: expFirst[g], hid: hidCount[g], wp: wpG[g], fr: frG[g] });
    return {
        name, desc: sc.desc, probe, cells: cells.length, drawnCells, conns: 1 + env.W.spects.length, ghosts: G, gone: info.truth.filter((t) => t < 0).length,
        frame: stats(times, nt), hidden: stats(hidF, nt).p50, cand: { p50: cand.p50, p95: cand.p95, max: cand.max }, capShare: nc ? capHits / nc : 0, capGhosts: capGhosts.size,
        groupMax: GMAX, poolMax: PMAX, corr, flips, verdicts, checkFrames: CK, ghostVerdicts: ghosts, errors: env.errors.slice(0, 3),
        judged: api.hold ? api.hold.judged - judged0 : G * total
    };
}

interface HoldEditOpt {
    probe?: string;
    hold?: number;
    ph?: number;
    far?: boolean | string;
    xf?: number;
}
function runHoldEdit(S: LoadedSource, o: HoldEditOpt) {
    const name = o.probe || 'cap128', sc = SCENES[name];
    const env = makeEnv(S), { LM, W, api, clock } = env, D = api.drawRender;
    const info = buildProbe(env, sc, rng(777 + name.length * 13));
    if (o.hold !== undefined && api.hold) api.hold.ms = o.hold;
    sortGhosts(env, info);
    LM.cells.forEach((c, i) => { c._cellsIdx = i; });
    const T = info.truth[0], ph = o.ph || 0, his = LM.cells.filter((c) => c._bpid === T && c.spectator === 0);
    const push = (c: BenchCell): BenchCell => { LM.cells.pop(); if (api.idxPush) api.idxPush(LM.cells, c, '_cellsIdx'); else LM.cells.push(c); return c; };
    if (api.rowsBoard) api.rowsBoard(LM);
    LM.ghostCellsTime = clock.t;
    if (api.rowsList) api.rowsList(LM);
    const out: { hit: string; judged: number[]; errors: string[] } = { hit: '', judged: [], errors: env.errors };
    let far: BenchCell | null = null;
    for (let f = 0; f < 80; f++) {
        clock.t += 1000 / 60; LM.time = clock.t; LM._lmLastWorldUpdate = clock.t - 8; LM.ghostCellsTime = clock.t;
        if (f === 20 + ph) for (const c of his) c.removeCell(true);
        if (f === 40 + ph) for (const c of his) push(newCell(env, c.id + 5000, c._bx, c._by, c.size, { s: 0, name: 'X', pid: T, col: colOf(T) }));
        if (o.far && f === 60) far = push(newCell(env, 99999, o.far === 'nick' ? 60 : 9000, o.far === 'nick' ? 60 : 9000, 120, { s: 0, name: 'Y', pid: 999, col: '#123456' }));
        if (far && f === 64) far.removeCell(true);
        if (o.xf === f && W.spects[0]) W.spects[0]._lmXfRev = (W.spects[0]._lmXfRev || 0) + 1;
        const j0 = api.hold ? api.hold.judged : 0;
        try { D.drawGhostCells(); } catch (e: unknown) { env.errors.push('drawGhostCells threw: ' + ((e as { message?: string }) && (e as { message?: string }).message)); break; }
        out.hit += api.hit()![0] === 1 ? '1' : '0';
        out.judged.push(api.hold ? api.hold.judged - j0 : -1);
    }
    return out;
}

function runTracker(S: LoadedSource, o: { ghosts?: number; lists?: number; seed?: number }) {
    const env = makeEnv(S), { LM, api, clock } = env, G = o.ghosts || 30, LISTS = o.lists || 200, rnd = rng(o.seed || 4242);
    if (!api.trk || !api.rowsList || !api.obsAtRow) return { error: 'no tracker in this source' };
    const pl: Array<{ pid: number; x: number; y: number; m: number }> = [];
    for (let p = 0; p < G; p++) {
        const c = (p / 5) | 0;
        pl.push({ pid: p, x: -5000 + (c % 3) * 5000 + rnd() * 300, y: -2500 + ((c / 3) | 0) * 5000 + rnd() * 300, m: 2000 + rnd() * 200 });
    }
    const upd = new Float64Array(LISTS), qry = new Float64Array(LISTS);
    const out: { at: number; gi: number; mass: number | null; x: number | null; y: number | null; status: number } = { at: -1, gi: -1, mass: null, x: null, y: null, status: 0 };
    let nearRows = 0, wrong = 0, resolved = 0;
    const order = () => pl.slice().sort((a, b) => b.m - a.m || a.pid - b.pid);
    const board = (): void => { LM.leaderboard = order().map((q) => ({ nick: 'p' + q.pid, id: 0 })); if (api.rowsBoard) api.rowsBoard(LM); };
    board();
    for (let l = 0; l < LISTS; l++) {
        clock.t += 1000;
        for (const q of pl) { q.x += (rnd() - 0.5) * 120; q.y += (rnd() - 0.5) * 120; q.m = Math.max(500, q.m + (rnd() - 0.5) * 80); }
        LM.ghostCells = order().map((q) => ({ x: q.x, y: q.y, rawX: q.x, rawY: q.y, mass: Math.round(q.m), size: Math.sqrt(100 * q.m), _pid: q.pid }));
        LM.ghostCellsTime = clock.t;
        let t0 = process.hrtime.bigint();
        api.rowsList(LM);
        upd[l] = Number(process.hrtime.bigint() - t0) / 1e3;
        if (l % 4 === 0) board(); else if (api.rowsCut) api.rowsCut(LM);
        clock.t += 10;
        const rows = LM.leaderboard;
        t0 = process.hrtime.bigint();
        for (let k = 0; k < rows.length; k++) api.obsAtRow(LM, k, out, true);
        qry[l] = Number(process.hrtime.bigint() - t0) / 1e3 / rows.length;
        for (let k = 0; k < rows.length && l % 4; k++) {
            api.obsAtRow(LM, k, out, true);
            if (out.status === 1) resolved++;
            if (out.status !== 3) continue;
            nearRows++;
            if ('p' + LM.ghostCells[out.gi]._pid !== rows[k].nick) wrong++;
        }
    }
    return { ghosts: G, lists: LISTS, upd: stats(upd, LISTS), qry: stats(qry, LISTS), nearRows, wrong, resolved, errors: env.errors.slice(0, 3) };
}

/* ---------------------------------------------------------------- output */
function fmt(x: number | null | undefined, d?: number): string { return x === undefined || x === null || !Number.isFinite(x) ? '-' : x.toFixed(d === undefined ? 3 : d); }
function median(a: number[]): number { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[(s.length - 1) >> 1] : NaN; }
function outcomes(r: FixtureResult): string { return Object.keys(r.corr!.byExp).sort().map((k) => k + ' ' + r.corr!.byExp[k]).join(', '); }
function verdictWord(r: FixtureResult): string { return r.corr!.wp ? 'WRONG POSITIVE' + (r.corr!.wpOver ? ' (over cap)' : '') : r.corr!.fr ? 'false retention' : 'ok'; }
function verdictDiff(a: FixtureResult | undefined, b: FixtureResult | undefined): string[] {
    const out: string[] = [];
    if (!a || !b || a.error || b.error) return out;
    const n = Math.min(a.ghostVerdicts!.length, b.ghostVerdicts!.length);
    for (let g = 0; g < n; g++) {
        const x = a.ghostVerdicts![g], y = b.ghostVerdicts![g];
        if (x.hid !== y.hid) out.push('ghost ' + g + ' ' + (x.nick || '(unnamed)') + ' expected ' + x.exp + ': A hidden ' + x.hid + ' / B hidden ' + y.hid + ' of ' + a.checkFrames);
    }
    return out;
}
function verdictLag(held: FixtureResult, ref: FixtureResult, k: number): { late: number; bad: number } {
    const h = held.verdicts!.split('|'), r = ref.verdicts!.split('|');
    let late = 0, bad = 0;
    for (let f = 0; f < h.length; f++) {
        for (let g = 0; g < h[f].length; g++) {
            if (h[f][g] === r[f][g]) continue;
            late++;
            let ok = false;
            for (let b = Math.max(0, f - k); b < f && !ok; b++) ok = r[b][g] === h[f][g];
            if (!ok) bad++;
        }
    }
    return { late, bad };
}

/* ---------------------------------------------------------------- quick check (default) */
function quickCheck(OPT: BenchOpts): void {
    const t0 = Date.now();
    let fail = 0;
    const check = (n: string, c: unknown, why?: unknown): void => {
        console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !why ? '' : ' (' + String(why) + ')'));
        if (!c) fail++;
    };
    const A = loadSource(_lmResolvePath('ogario/' + ('ogario.v4.js')), _lmResolvePath('ogario/' + ('spect.js')));
    check('the harness finds drawGhostCells, _lmGhostMatch, _lmGhostHit and the cell class in ogario.v4.js', !A.missing.length && !!A.factory, A.missing.join(', ') || A.compileError);
    if (!A.factory) { console.log(fail + ' check(s) failed'); process.exit(1); }
    const B = OPT.src ? loadSource(path.resolve(OPT.src), path.resolve(OPT.spect || _lmResolvePath('ogario/' + ('spect.js')))) : null;
    if (B && !B.factory) { console.log('--src ' + OPT.src + ': ' + (B.missing.join(', ') || B.compileError)); process.exit(1); }
    const q: FixtureOpt = { warm: 1, frames: 0, check: 3, timed: false };
    const names = SCENE_LIST.split(',').concat(PROBE_LIST.split(','));
    for (const n of names) {
        const r1 = runFixture(A, n, q), r2 = runFixture(A, n, q);
        const tag = (SCENES[n].kind === 'probe' ? 'probe ' : 'scene ') + n;
        const hid = Object.keys(r1.corr!.byExp).filter((k) => k.endsWith(':hidden')).reduce((s, k) => s + r1.corr!.byExp[k], 0);
        check(tag + ': drawGhostCells runs, _lmGhostHit read (cand max ' + fmt(r1.cand!.max, 0) + ', hidden ' + hid + ' of ' + r1.corr!.checks + ')', !r1.errors!.length && r1.corr!.checks === r1.ghosts! * r1.checkFrames!, r1.errors!.join('; '));
        check(tag + ': verdicts the same in two fresh runs', r1.verdicts === r2.verdicts && r1.verdicts!.length > 0);
        const sc = SCENES[n];
        if (sc.kind === 'probe') check(tag + ': no wrong positive (' + outcomes(r1) + ')', r1.corr!.wp === 0, r1.corr!.examples.map((e) => e.nick + ' exp ' + e.exp).join('; '));
        if (sc.expect) check(tag + ': ' + sc.expect + ' in every checked frame', hid === (sc.expect === 'hidden' ? r1.corr!.checks : 0), 'hidden ' + hid + ' of ' + r1.corr!.checks);
        if (sc.cls) check(tag + ': reference ' + sc.cls + ' in every checked frame', Object.keys(r1.corr!.byExp).length > 0 && Object.keys(r1.corr!.byExp).every((k) => k.split(':')[0] === sc.cls), outcomes(r1));
        if (sc.same) { const rs = runFixture(A, sc.same, q); check(tag + ': verdicts as ' + sc.same, r1.verdicts === rs.verdicts && r1.verdicts!.length > 0); }
        console.log('     ' + n + ': ' + r1.conns + ' conns, ' + r1.cells + ' cells, ' + r1.ghosts + ' ghosts | WP ' + r1.corr!.wp + ' FR ' + r1.corr!.fr + ' | ' + outcomes(r1));
        if (n === 'dist') check('scene dist: the matcher hides the ghosts of present players (the harness is live)', (r1.corr!.byExp['hide:hidden'] || 0) > 0);
        const qh: FixtureOpt = sc.kind === 'probe' ? q : { warm: 0, frames: 0, check: 12, timed: false };
        const rh = sc.kind === 'probe' ? r1 : runFixture(A, n, qh), r0 = runFixture(A, n, Object.assign({ hold: 0 }, qh)), lag = verdictLag(rh, r0, 6);
        check(tag + ': verdicts as judged every frame, at most 100 ms late (hold 0: ' + r0.judged + ' judged, held: ' + rh.judged + ', ' + lag.late + ' late)',
            !lag.bad && (sc.kind !== 'probe' || rh.verdicts === r0.verdicts), lag.bad + ' (frame, ghost) verdicts not judged in the 6 frames before');
        if (B) {
            const rb = runFixture(B, n, q), d = verdictDiff(r1, rb);
            console.log('     --src ' + n + ': ' + (rb.errors!.length ? 'errors ' + rb.errors!.join('; ') : 'WP ' + rb.corr!.wp + ' FR ' + rb.corr!.fr + ', ' + (d.length ? d.length + ' ghost(s) differ: ' + d.slice(0, 4).join('; ') : 'verdicts as HEAD')));
        }
    }
    for (const n of ['split', 'conc']) {
        const rw = runFixture(A, n, { warm: 1, frames: 120, check: 0, timed: false }), per = rw.judged! / 121;
        check('scene ' + n + ': ghosts judged per frame at most a third of ' + rw.ghosts + ' (verdict hold)', per <= rw.ghosts! / 3, per.toFixed(1) + ' a frame');
    }
    {
        const bad: string[] = [];
        let refOk = true;
        for (let ph = 0; ph < 6; ph++) {
            const rh = runHoldEdit(A, { ph }), r0 = runHoldEdit(A, { ph, hold: 0 });
            refOk = refOk && r0.hit[19] === '1' && r0.hit[20 + ph] === '0' && r0.hit[39 + ph] === '0' && r0.hit[40 + ph] === '1' && !r0.errors.length;
            if (rh.hit !== r0.hit || rh.errors.length) bad.push('phase ' + ph + ': ' + rh.hit.slice(18, 50) + ' vs ' + r0.hit.slice(18, 50) + (rh.errors.length ? ' ' + rh.errors[0] : ''));
        }
        check('GP-08: hold 0 sees his pieces eaten and back (the probe is live)', refOk);
        check('GP-08: held verdicts follow his pieces eaten and back in the same frame (same LM.cells array, all 6 phases)', !bad.length, bad.join('; '));
        const nf = runHoldEdit(A, {}), wf = runHoldEdit(A, { far: true });
        check('GP-08: a cell coming and going 9000 away judges no ghost again', nf.judged.slice(55, 70).join() === wf.judged.slice(55, 70).join(), wf.judged.slice(55, 70).join() + ' vs ' + nf.judged.slice(55, 70).join());
        const wn = runHoldEdit(A, { far: 'nick' });
        check('GP-08: a cell of another nick coming and going inside the ghost judges it not again', nf.judged.slice(55, 70).join() === wn.judged.slice(55, 70).join(), wn.judged.slice(55, 70).join() + ' vs ' + nf.judged.slice(55, 70).join());
        const xs: number[] = [];
        for (let f = 64; f < 70; f++) xs.push(runHoldEdit(A, { probe: 'cap-copies', xf: f }).judged[f]);
        check('GP-08: a spectator\'s new transform (_lmXfRev) judges the ghosts again in that frame (6 phases)', xs.every((v) => v >= 1), xs.join());
    }
    const tr = runTracker(A, { lists: 40 });
    check('tracker (Idea 02): dense clusters, 40 lists: "~" given on level-0 lists (' + tr.nearRows + '), none of them another player\'s ghost, none resolved',
        !tr.error && !tr.errors!.length && tr.nearRows! > 0 && tr.wrong === 0 && tr.resolved === 0, tr.error || tr.errors!.join('; ') || 'wrong ' + tr.wrong + ', resolved ' + tr.resolved);
    const secs = (Date.now() - t0) / 1000;
    if (fail) { console.log(fail + ' check(s) failed'); process.exit(1); }
    console.log('ghostbench quick check ok in ' + secs.toFixed(1) + ' s (run with --bench for the timing table)');
}

/* ---------------------------------------------------------------- bench (--bench) */
function spawnChild(OPT: BenchOpts, name: string, src: string, spect: string): FixtureResult {
    const tmp = path.join(os.tmpdir(), 'ghostbench-' + process.pid + '-' + name + '-' + Math.random().toString(36).slice(2) + '.json');
    const a = ['--expose-gc', '--stack-size=4000', __filename, '--child', '--src', src, '--spect', spect, '--warm', String(OPT.warm), '--frames', String(OPT.frames), '--check', String(OPT.check), '--scenes', name, '--churn', String(OPT.churn), '--out', tmp];
    const c = cp.spawnSync(process.execPath, a, { stdio: ['ignore', 'inherit', 'inherit'] });
    if (c.status !== 0) return { name, error: 'child exit ' + c.status };
    const r = JSON.parse(fs.readFileSync(tmp, 'utf8')) as FixtureResult; fs.unlinkSync(tmp);
    return r;
}
function gitLabel(file: string): string {
    const rel = path.relative(root, file);
    if (rel.startsWith('..')) return path.basename(file);
    try { return 'HEAD ' + cp.execSync('git log -1 --format=%h', { cwd: root, encoding: 'utf8' }).trim() + (cp.execSync('git status --porcelain -- "' + rel + '"', { cwd: root, encoding: 'utf8' }).trim() ? ' (modified)' : ''); } catch (_e) { return rel; }
}
function bench(OPT: BenchOpts): void {
    const srcs: Array<{ key: string; file: string; spect: string; label?: string }> = [
        { key: 'A', file: _lmResolvePath('ogario/' + ('ogario.v4.js')), spect: _lmResolvePath('ogario/' + ('spect.js')) }
    ];
    if (OPT.src) srcs.push({ key: 'B', file: path.resolve(OPT.src), spect: path.resolve(OPT.spect || _lmResolvePath('ogario/' + ('spect.js'))) });
    for (const s of srcs) { const L = loadSource(s.file, s.spect); if (!L.factory) { console.log(s.key + ' ' + s.file + ': ' + (L.missing.join(', ') || L.compileError)); process.exit(1); } s.label = gitLabel(s.file); }
    const names = OPT.scenes.split(',').filter(Boolean);
    for (const n of names) if (!SCENES[n] || SCENES[n].kind === 'probe') throw new Error('unknown scene ' + n + ' (known: ' + SCENE_LIST + ')');
    console.log('ghostbench: ' + srcs.map((s) => s.key + ' = ' + s.label + ' (' + s.file + (s.spect !== srcs[0].spect ? ', ' + s.spect : '') + ')').join('; ') + ', ' + process.version);
    const res: FixtureResult[] = [];
    for (let run = 1; run <= OPT.runs; run++) for (const n of names) for (const s of srcs) {
        const x = spawnChild(OPT, n, s.file, s.spect); x.src = s.key; x.run = run; res.push(x);
        console.log('  run ' + run + ' ' + n.padEnd(8) + ' ' + s.key + (x.error ? ' ERROR ' + x.error : ' p50 ' + fmt(x.frame!.p50) + ' p95 ' + fmt(x.frame!.p95) + ' p99 ' + fmt(x.frame!.p99) + ' max ' + fmt(x.frame!.max) + ' ms | hidden ' + x.hidden + ' WP ' + x.corr!.wp + ' FR ' + x.corr!.fr + (x.errors!.length ? ' | ' + x.errors!.join('; ') : '')));
    }
    const prs: Record<string, FixtureResult> = {};
    for (const n of PROBE_LIST.split(',')) for (const s of srcs) prs[n + '|' + s.key] = spawnChild(OPT, n, s.file, s.spect);
    const L: string[] = [];
    L.push('ghostbench ' + OPT.runs + ' runs x (' + OPT.warm + ' warm-up + ' + OPT.frames + ' timed drawGhostCells calls; ' + OPT.check + ' untimed check frames' + (OPT.churn ? ', ' + OPT.churn + ' cells a frame noted gone / come' : '') + '), one process per scene / run / source, ' + process.version + ', ' + os.cpus()[0].model.trim());
    L.push(srcs.map((s) => s.key + ' = ' + s.label).join('; '));
    L.push('');
    L.push('ms per drawGhostCells call (median over runs). cand = harness candidates per (check frame, ghost), copies included; cap = (frame, ghost) over 128 drawn / 256 in all, ghosts over cap.');
    L.push('');
    L.push('| scene | src | conns | cells (drawn) | ghosts (gone) | p50 | p95 | p99 | max | cand p50/p95/max | cap % / ghosts | hidden | WP | FR | det |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const n of names) for (const s of srcs) {
        const rs = res.filter((x) => x.name === n && x.src === s.key && !x.error);
        if (!rs.length) { L.push('| ' + n + ' | ' + s.key + ' | error |'); continue; }
        const m = (f: (x: FixtureResult) => number) => median(rs.map(f)), r0 = rs[0], det = rs.every((x) => x.verdicts === r0.verdicts) ? 'yes' : 'NO';
        L.push('| ' + n + ' | ' + s.key + ' | ' + r0.conns + ' | ' + r0.cells + ' (' + r0.drawnCells + ') | ' + r0.ghosts + ' (' + r0.gone + ') | ' + fmt(m((x) => x.frame!.p50)) + ' | ' + fmt(m((x) => x.frame!.p95)) + ' | ' + fmt(m((x) => x.frame!.p99)) + ' | ' + fmt(m((x) => x.frame!.max)) +
            ' | ' + fmt(r0.cand!.p50, 0) + '/' + fmt(r0.cand!.p95, 0) + '/' + fmt(r0.cand!.max, 0) + ' | ' + fmt(100 * r0.capShare!, 1) + ' / ' + r0.capGhosts + ' | ' + fmt(m((x) => x.hidden!), 0) + ' | ' + r0.corr!.wp + ' | ' + r0.corr!.fr + ' | ' + det + ' |');
    }
    L.push('');
    L.push('_lmGhostHit verdicts over the check frames (run 1): expected:outcome per (frame, ghost); WP = hidden while amb/absent, FR = drawn while hide; flips = changes between frames.');
    L.push('');
    L.push('| scene | src | checks | WP | FR | flips | outcomes |');
    L.push('|---|---|---|---|---|---|---|');
    for (const n of names) for (const s of srcs) {
        const r = res.find((x) => x.name === n && x.src === s.key && !x.error); if (!r) continue;
        L.push('| ' + n + ' | ' + s.key + ' | ' + r.corr!.checks + ' | ' + r.corr!.wp + ' | ' + r.corr!.fr + ' | ' + r.flips + ' | ' + outcomes(r) + ' |');
    }
    L.push('');
    L.push('| probe | src | conns | cand | expected | hidden / checked | verdict |');
    L.push('|---|---|---|---|---|---|---|');
    for (const n of PROBE_LIST.split(',')) for (const s of srcs) {
        const r = prs[n + '|' + s.key]; if (!r || r.error) { L.push('| ' + n + ' | ' + s.key + ' | error |'); continue; }
        const ks = Object.keys(r.corr!.byExp), exp = [...new Set(ks.map((k) => k.split(':')[0]))].join('/');
        const hid = ks.filter((k) => k.endsWith(':hidden')).reduce((t, k) => t + r.corr!.byExp[k], 0);
        L.push('| ' + n + ' | ' + s.key + ' | ' + r.conns + ' | ' + fmt(r.cand!.max, 0) + ' | ' + exp + ' | ' + hid + ' / ' + r.corr!.checks + ' | ' + verdictWord(r) + ' |');
    }
    L.push('');
    L.push('Temporal ghost tracker (runTracker: 30 ghosts in clusters of 5, 400 lists): us per list update (lmGhostRowsList) and per row read (lmGhostObsAtRow, near); "~" on level-0 lists, wrong = another player\'s ghost.');
    L.push('');
    L.push('| src | update p50 | p95 | max | row read p50 | p95 | max | "~" rows | wrong |');
    L.push('|---|---|---|---|---|---|---|---|---|');
    for (const s of srcs) {
        const r = runTracker(loadSource(s.file, s.spect), { lists: 400 });
        if (r.error) { L.push('| ' + s.key + ' | ' + r.error + ' |'); continue; }
        L.push('| ' + s.key + ' | ' + fmt(r.upd!.p50, 1) + ' | ' + fmt(r.upd!.p95, 1) + ' | ' + fmt(r.upd!.max, 1) + ' | ' + fmt(r.qry!.p50, 2) + ' | ' + fmt(r.qry!.p95, 2) + ' | ' + fmt(r.qry!.max, 2) + ' | ' + r.nearRows + ' | ' + r.wrong + ' |');
    }
    if (srcs.length > 1) {
        L.push('');
        L.push('Verdict differences A vs B (run 1, hidden frames per ghost):');
        let any = false;
        for (const n of names.concat(PROBE_LIST.split(','))) {
            const a = SCENES[n].kind === 'probe' ? prs[n + '|A'] : res.find((x) => x.name === n && x.src === 'A' && x.run === 1);
            const b = SCENES[n].kind === 'probe' ? prs[n + '|B'] : res.find((x) => x.name === n && x.src === 'B' && x.run === 1);
            const d = verdictDiff(a, b);
            if (!d.length) continue;
            any = true;
            L.push('- ' + n + ': ' + d.length + ' ghost(s): ' + d.slice(0, 8).join('; ') + (d.length > 8 ? '; ...' : ''));
        }
        if (!any) L.push('- none');
    }
    L.push('');
    for (const n of names) L.push('- ' + n + ': ' + SCENES[n].desc);
    const md = L.join('\n');
    if (OPT.json) fs.writeFileSync(OPT.json, JSON.stringify({ srcs, res, prs }, null, 1));
    console.log('\n' + md);
    if (res.some((x) => x.error) || Object.keys(prs).some((k) => prs[k].error)) process.exit(1);
}

function main(): void {
    const OPT = parseArgs(process.argv.slice(2));
    if (OPT.child) {
        const S = loadSource(OPT.src, OPT.spect);
        if (!S.factory) { console.error(OPT.src + ': ' + (S.missing.join(', ') || S.compileError)); process.exit(2); }
        const r = runFixture(S, OPT.scenes, { warm: OPT.warm, frames: OPT.frames, check: OPT.check, timed: true, churn: OPT.churn });
        fs.writeFileSync(OPT.out, JSON.stringify(r));
        return;
    }
    if (OPT.bench) bench(OPT);
    else quickCheck(OPT);
}

const api = { loadSource, runFixture, runTracker, SCENES, snapshot, refGroups, expectGhosts };
export = api;

if (require.main === module) main();
