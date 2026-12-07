/* Full Map calibration timing (GP-09, gameplay-quality handoff 2026-11-30 section 9): how the tiles'
 * food calibration checks (Spect._lmCalibrate) and the shared food reference (lmFoodReference) fall
 * into frames. Plain Node, no browser: the real spect.js in one function scope (new Function, not a vm
 * context: vm timings read 10-15x high), a 3 x 5 tile world (6000 pellets,
 * every tile its own border, scale and mirror, the main view in a corner). All tiles open at one
 * time, each gets a world update every 40 ms at its own phase, and each update runs the check as
 * updateCells does. Reported over the steady part (after the tiles verified d: the 15 s watch):
 * checks that did work, their ms (p50 / max), frames (16.7 ms) with more than one, the most check ms in
 * one frame, reference builds, and the spread of the checks within each 15 s round.
 *
 *   node developers/bench/calibbench.js [--spect FILE] [--secs N (120)] [--runs N (3)]
 * --spect: another Spect unit in one file for a before / after (how to write an older one: the virtual
 * monolith paths of developers/bench/README.md). */
'use strict';

interface SourcePathsMod {
    readSource(target: string, root?: string): string;
    resolvePath(relPath: string, root?: string): string;
    readStateTable(root?: string): string;
    readCellMotionHelpers(source: string): string;
}
interface SimCell {
    id: number;
    x: number;
    y: number;
    size: number;
    color: string;
    isFood: boolean;
    isVirus: boolean;
    targetX: number;
    targetY: number;
    startX: number;
    startY: number;
    removed: boolean;
    _lmObsSet?: Set<SimCell> | null;
}
interface SimMainClient {
    mapOffsetX: number;
    mapOffsetY: number;
    _lmBorderCX: number;
    _lmBorderCY: number;
    _lmBorderKX: number;
    _lmBorderKY: number;
    mapMinX: number;
    mapMaxX: number;
    mapMinY: number;
    mapMaxY: number;
    vector: number[][];
    vnr: number;
    integrity: boolean;
    mapOffsetFixed: boolean;
    indexedCells: Record<number, SimCell>;
    removedCells: SimCell[];
    cells: SimCell[];
    food: { x: number; y: number; targetX: number; targetY: number; _lmRawX: number; _lmRawY: number; size: number; targetSize: number }[];
    foodMulti: SimCell[];
    viruses: SimCell[];
    playerCellsMulti: SimCell[];
    ghostCells: unknown[];
    ghostCellsTime: number;
    cellcolors: Record<string, unknown>;
    fbOnline: unknown[];
    gameMode: string;
    rgb2Hex: () => string;
    vanillaskins(): void;
    translateX?: (x: number) => number;
    translateY?: (y: number) => number;
}
interface CalibSpect {
    number: number;
    player: boolean;
    integrity: boolean;
    connectionGeneration: number;
    staticX: number | null;
    staticY: number | null;
    foodCalibrated: boolean;
    _lmCalibAt: number;
    resetConnectionState(): void;
    setMapOffset(minX: number, minY: number, maxX: number, maxY: number): void;
    setOrientation(sx: number, sy: number): void;
    updateCells(pkt: Buffer, offset: number): void;
    _lmCalibrate(now: number): void;
    _lmFeedOk(): boolean;
}
interface LoadedSpectApi {
    Spect: { prototype: CalibSpect };
    ref(): { t: number };
    win: { legendmod: SimMainClient; spects: CalibSpect[] };
}

const { readSource, resolvePath, readStateTable, readCellMotionHelpers } = require('../tests/lib/source-paths') as SourcePathsMod;

const arg = (n: string, d: string): string => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const SPECT = arg('--spect', resolvePath('ogario/spect.js')), SECS = +arg('--secs', '120'), RUNS = +arg('--runs', '3');
const W = 14142.135623730952, STEP = 4294967296;

function mainClient(l: number, t: number, w: number, h: number): SimMainClient {
    const right = l + w, bottom = t + h;
    const LM: SimMainClient = {
        mapOffsetX: -(l + right) / 2, mapOffsetY: -(t + bottom) / 2, _lmBorderCX: (l + right) / 2, _lmBorderCY: (t + bottom) / 2,
        _lmBorderKX: W / w, _lmBorderKY: W / h, mapMinX: l, mapMaxX: right, mapMinY: t, mapMaxY: bottom,
        vector: [[0, 0], [1, 0], [1, 1], [0, 1]], vnr: 0, integrity: true, mapOffsetFixed: true,
        indexedCells: {}, removedCells: [], cells: [], food: [], foodMulti: [], viruses: [], playerCellsMulti: [],
        ghostCells: [], ghostCellsTime: 0, cellcolors: {}, fbOnline: [], gameMode: ':ffa',
        rgb2Hex: () => '#ffffff', vanillaskins() { }
    };
    LM.translateX = (x) => LM.mapMaxX - (x - LM.mapMinX);
    LM.translateY = (y) => LM.mapMaxY - (y - LM.mapMinY);
    return LM;
}
/* spect.js in one function scope with its stand-ins */
function load(src: string, LM: SimMainClient, clock: { t: number }): LoadedSpectApi {
    function Cell(this: SimCell, id: number, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean): void {
        Object.assign(this, { id, x, y, size, color, isFood, isVirus, targetX: x, targetY: y, startX: x, startY: y, removed: false });
    }
    const obs = new Map<number, Set<SimCell>>();
    (Cell.prototype as unknown as { removeCell(this: SimCell): void }).removeCell = function () {
        this.removed = true; delete LM.indexedCells[this.id]; if (this._lmObsSet) this._lmObsSet.delete(this);
    };
    class SimDate extends Date {
        constructor(...args: (number | string | Date)[]) {
            if (args.length) super(args[0] as number | string | Date);
            else super(clock.t);
        }
        static override now(): number { return clock.t; }
    }
    const win: { legendmod: SimMainClient; legendmod1: typeof Cell; spects: CalibSpect[] } = { legendmod: LM, legendmod1: Cell, spects: [] };
    const env: Record<string, unknown> = {
        window: win, legendmod: LM, console: { log() { }, warn() { }, error: console.error }, Date: SimDate, spects: win.spects,
        setInterval: () => 0, clearInterval() { }, setTimeout: () => 0, clearTimeout() { },
        defaultmapsettings: {}, defaultSettings: { foodColor: '#5000ff' }, application: { teamPlayers: [] }, profiles: [],
        lmUnitCellId: (id: number, n: number) => id + n * STEP,
        lmObsTrack(c: SimCell, s: number) {
            let set = obs.get(s);
            if (!set) { set = new Set(); obs.set(s, set); }
            set.add(c); c._lmObsSet = set;
        },
        lmObsUntrack(c: SimCell) { if (c._lmObsSet) c._lmObsSet.delete(c); c._lmObsSet = null; },
        lmObsOfSource: (s: number) => obs.get(s) || null,
        lmObsVelocity() { },
        lmFoodAdd() { }, lmFoodTouch() { }, _lmFoodFeeds: (sp: CalibSpect) => sp._lmFeedOk(), toastr: {}, $: () => ({ val: () => '' }),
        lmMbInactiveMoves: () => false, lmMbInactiveMode: () => 'stay'
    };
    const names = Object.keys(env);
    /* lmStateTable of lib-guard.js (STATE-2): the body of a tile's state steps */
    /* the shared motion helpers Spect.updateCells calls (core/world/cell-motion.js, #115 P11) */
    const motion = 'var _DEATH_SLOWMO_ANIM = 600;\n' + readCellMotionHelpers(readSource('LMexpress/engine/core/world/cell-motion.js'));
    const f = new Function(...names, readStateTable() + motion + '\n' + src + '\nreturn { Spect: Spect, ref: function () { return _lmFoodRef; } };') as (...args: unknown[]) => Omit<LoadedSpectApi, 'win'>;
    return Object.assign(f(...names.map((k) => env[k])), { win });
}
function packet(cells: readonly { id: number; x: number; y: number; size: number; food: boolean }[]): Buffer {
    const b = Buffer.alloc(2 + cells.length * 16 + 6);
    let o = 0;
    b.writeUInt16LE(0, o); o += 2;
    for (const c of cells) {
        b.writeUInt32LE(c.id, o); b.writeInt32LE(c.x, o + 4); b.writeInt32LE(c.y, o + 8); b.writeUInt16LE(c.size, o + 12); o += 14;
        if (c.food) { b.writeUInt8(128, o++); b.writeUInt8(1, o++); } else b.writeUInt8(0, o++);
    }
    b.writeUInt32LE(0, o); o += 4;
    b.writeUInt16LE(0, o); o += 2;
    return b.slice(0, o);
}
function run(src: string, seed0: number) {
    let seed = 7932 + seed0;
    const rnd = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const clock = { t: 1764300000000 };
    const h = W / 2, pel = Array.from({ length: 6000 }, (): [number, number, number] => [-h + rnd() * W, -h + rnd() * W, 10 + Math.floor(rnd() * 3)]);
    const mw = W + (rnd() - 0.5) * 80, mh = W + (rnd() - 0.5) * 80, mcx = (rnd() - 0.5) * 6000, mcy = (rnd() - 0.5) * 6000;
    const LM = mainClient(mcx - mw / 2, mcy - mh / 2, mw, mh), S = load(src, LM, clock);
    const inV = (p: readonly [number, number, number], r: readonly number[]): boolean => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3];
    const mv = [-h + 2200 - 2125, -h + 1400 - 1280, -h + 2200 + 2125, -h + 1400 + 1280];
    LM.food = pel.filter((p) => inV(p, mv)).map((p) => {
        const rx = Math.round(LM._lmBorderCX + p[0] / LM._lmBorderKX), ry = Math.round(LM._lmBorderCY + p[1] / LM._lmBorderKY);
        return { x: rx, y: ry, targetX: rx, targetY: ry, _lmRawX: rx, _lmRawY: ry, size: p[2], targetSize: p[2] };
    });
    const tiles: { sp: CalibSpect; ph: number; verifiedAt: number }[] = [], tw = W / 3, th = W / 5;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
        const w = W + (rnd() - 0.5) * 100, hh = W + (rnd() - 0.5) * 100, cx = (rnd() - 0.5) * 8000, cy = (rnd() - 0.5) * 8000, o = [rnd() < 0.5 ? -1 : 1, rnd() < 0.5 ? -1 : 1];
        const sp = Object.create(S.Spect.prototype) as CalibSpect;
        Object.assign(sp, { number: tiles.length + 1, player: false, integrity: true, connectionGeneration: 1, staticX: null, staticY: null, socket: { readyState: 1, OPEN: 1 } });
        sp.resetConnectionState();
        sp.setMapOffset(cx - w / 2, cy - hh / 2, cx + w / 2, cy + hh / 2);
        S.win.spects.push(sp);
        sp.setOrientation(o[0], o[1]);
        const view = [-h + c * tw - 100, -h + r * th - 100, -h + (c + 1) * tw + 100, -h + (r + 1) * th + 100];
        const mine = pel.filter((p) => inV(p, view)).map((p): [number, number, number] => [Math.round(cx + o[0] * p[0] * w / W), Math.round(cy + o[1] * p[1] * hh / W), p[2]]);
        sp.updateCells(packet(mine.map((p, i) => ({ id: 10 + i, x: p[0], y: p[1], size: p[2], food: true }))), 0);
        tiles.push({ sp, ph: rnd() * 40, verifiedAt: -1 });
    }
    /* every tile opened at t0; 40 ms updates at its phase; the check as updateCells runs it */
    const t0 = clock.t, ev: [number, { sp: CalibSpect; ph: number; verifiedAt: number }][] = [];
    for (const t of tiles) t.sp._lmCalibAt = 0;
    for (let k = 0; k * 40 < SECS * 1000; k++) for (const t of tiles) ev.push([k * 40 + t.ph, t]);
    ev.sort((a, b) => a[0] - b[0]);
    const work: { dt: number; ms: number; n: number }[] = [];
    let refT = S.ref().t, refBuilds = 0, steadyAt = Infinity;
    for (const [dt, t] of ev) {
        clock.t = t0 + dt;
        const at0 = t.sp._lmCalibAt, a = process.hrtime.bigint();
        t.sp._lmCalibrate(clock.t);
        const ms = Number(process.hrtime.bigint() - a) / 1e6;
        if (S.ref().t !== refT) { refT = S.ref().t; if (dt >= steadyAt) refBuilds++; }
        if (t.sp.foodCalibrated && t.verifiedAt < 0) { t.verifiedAt = dt; if (tiles.every((q) => q.verifiedAt >= 0)) steadyAt = dt + 1000; }
        if (t.sp._lmCalibAt !== at0 && dt >= steadyAt) work.push({ dt, ms, n: t.sp.number });
    }
    const frames = new Map<number, { n: number; ms: number }>();
    for (const w of work) { const f = Math.floor(w.dt / (1000 / 60)); const e = frames.get(f) || { n: 0, ms: 0 }; e.n++; e.ms += w.ms; frames.set(f, e); }
    const fr = [...frames.values()], ms = work.map((w) => w.ms).sort((a, b) => a - b);
    /* the spread of the checks of one 15 s round: per round, last - first (ms) */
    const rounds = new Map<number, [number, number, number]>();
    for (const w of work) { const r = Math.floor((w.dt - steadyAt) / 15000); const e: [number, number, number] = rounds.get(r) || [Infinity, -Infinity, 0]; e[0] = Math.min(e[0], w.dt); e[1] = Math.max(e[1], w.dt); e[2]++; rounds.set(r, e); }
    const full = [...rounds.values()].filter((e) => e[2] >= tiles.length);
    return {
        verified: tiles.filter((t) => t.verifiedAt >= 0).length, steadyAt, checks: work.length,
        p50: ms[ms.length >> 1] || 0, max: ms[ms.length - 1] || 0,
        multi: fr.filter((e) => e.n > 1).length, maxPerFrame: Math.max(0, ...fr.map((e) => e.n)), maxFrameMs: Math.max(0, ...fr.map((e) => e.ms)),
        refBuilds, spread: full.length ? full.reduce((s, e) => s + (e[1] - e[0]), 0) / full.length : NaN
    };
}
const src = readSource(SPECT).replace(/\r\n/g, '\n');
console.log('calibbench: ' + SPECT + ', ' + SECS + ' simulated s, 15 tiles, ' + process.version);
console.log('run | verified | steady from s | checks | ms p50 | ms max | frames >1 check | most checks / frame | most ms / frame | ref builds | round spread ms');
for (let r = 0; r < RUNS; r++) {
    const x = run(src, r * 101);
    console.log([r + 1, x.verified, (x.steadyAt / 1000).toFixed(1), x.checks, x.p50.toFixed(3), x.max.toFixed(3), x.multi, x.maxPerFrame, x.maxFrameMs.toFixed(3), x.refBuilds, x.spread.toFixed(0)].join(' | '));
}
export {};
