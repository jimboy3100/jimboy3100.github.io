/* Spectator / multibox coordinates (ogario/spect.js): the transform contract
 * world = s * k * (raw - C) + d, raw = C + s * (world - d) / k, for every connection
 * (C = exact centre of its full border, k = 14142.1356 / its width or height: agar.io scales
 * every connection per axis). The real spect.js runs in a vm with a small main client. */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import differential = require('./lib/differential');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('spect.js'))).replace(/\r\n/g, '\n');
/* the "Inactive players" rule of ogario.v4.js that sendCursor uses (lmMbInactiveMode, lmMbInactiveMoves) */
const v4src = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const v4Fn = (name: string): string => { const i = v4src.indexOf('function ' + name + '('); return i < 0 ? '' : v4src.slice(i, v4src.indexOf('\n}\n', i) + 2); };
const inactiveRule = [v4Fn('lmMbInactiveMoves'), v4Fn('lmMbInactiveMode'), v4Fn('lmApplyMassThresholds')];
if (!inactiveRule[0] || !inactiveRule[1]) { console.log('FAIL lmMbInactiveMoves / lmMbInactiveMode not found in ogario.v4.js'); process.exit(1); }
let failed = 0;
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

const W = 14142.135623730952, STEP = 4294967296;
interface SpectCell {
    id: number;
    x: number;
    y: number;
    size: number;
    targetX: number;
    targetY: number;
    startX?: number;
    startY?: number;
    targetSize?: number;
    updateTime?: number;
    removed?: boolean;
    spectator?: number;
    _lmSrc?: number;
    _lmGen?: number;
    _lmRawId?: number;
    _lmRawX?: number;
    _lmRawY?: number;
    _lmVX?: number;
    _lmVY?: number;
    _lmObsSet?: Set<SpectCell> | null | undefined;
    isFood?: boolean;
    removeCell?(): void;
}
interface MainLm {
    mapOffsetX: number;
    mapOffsetY: number;
    _lmBorderCX: number | null;
    _lmBorderCY: number | null;
    _lmBorderKX: number | null;
    _lmBorderKY: number | null;
    mapMinX: number;
    mapMaxX: number;
    mapMinY: number;
    mapMaxY: number;
    vector: number[][];
    vnr: number;
    integrity: boolean;
    mapOffsetFixed: boolean;
    isLegendWorld?: boolean;
    serverType?: string;
    _connectSeq?: number;
    ws?: string;
    _lmLastWorldUpdate?: number;
    time?: number | undefined;
    _worldSpecPanX?: number;
    _worldSpecPanY?: number;
    viewX?: number;
    viewY?: number;
    cursorX?: number;
    cursorY?: number;
    pause?: boolean;
    targeting?: boolean;
    targetX?: number;
    targetY?: number;
    lineSplitTarget?: { x: number; y: number };
    lineSplitActive?: boolean;
    indexedCells: Record<number, SpectCell>;
    removedCells: SpectCell[];
    cells: SpectCell[];
    food: Array<Partial<SpectCell>>;
    foodMulti: SpectCell[];
    viruses: unknown[];
    playerCellsMulti: unknown[];
    ghostCells: Array<{ rawX: number; rawY: number; mass: number }>;
    ghostCellsTime: number;
    cellcolors: Record<string, string>;
    fbOnline: unknown[];
    gameMode: string;
    _lmSpecEligible?: () => boolean;
    rgb2Hex(): string;
    vanillaskins(): void;
    translateX(x: number): number;
    translateY(y: number): number;
    worldX(v: number): number;
    worldY(v: number): number;
}
interface AnchorEntry {
    sourceId: number;
    generation: number;
    rawId: number;
    rawX: number;
    rawY: number;
    size: number;
    observedAt: number;
    alive: boolean;
    cell?: unknown;
}
interface SpectInstance {
    number: number;
    player: boolean;
    active?: boolean;
    integrity: boolean;
    connectionGeneration: number;
    connectionOpened?: boolean;
    staticX: number | null;
    staticY: number | null;
    socket: { readyState: number; OPEN: number; send?(): void; close?(): void } | null;
    time: number;
    viewX: number;
    viewY: number;
    mapOffsetX: number;
    mapOffsetY: number;
    mapOffsetFixed: boolean;
    mapMinX: number;
    mapMaxX: number;
    mapMinY: number;
    mapMaxY: number;
    mapSize?: number;
    viewMinX?: number;
    _lmKX: number;
    _lmKY: number;
    fixX: number;
    fixY: number;
    fix3x: number;
    fix3y: number;
    _lmOri: string;
    _lmOffsetFixedAt: number;
    _lmGhostTime?: number;
    _lmGhostCounts?: unknown;
    _lmFoodCounts?: unknown;
    _lmOriStreakN?: number;
    _lmOriStreakC?: number;
    _lmLife?: number;
    _lmOwn?: Array<Partial<SpectCell>>;
    _lmAnchors: AnchorEntry[];
    _lmPendingBorder?: [number, number, number, number];
    _lmSameFrame?: boolean;
    _lmServerType?: string | null;
    _lmCalibSnaps: unknown[];
    _lmCalibAt?: number;
    _lmXfRev?: number;
    _lmWorldAt?: number;
    _lmCamAt?: number;
    _lmBadRun?: number;
    _lmSpawnGen?: number;
    _lmSpawnSeenAt: number;
    _lmFocusWait?: number;
    openSecond?: boolean;
    foodCalibrated?: boolean;
    ghostFixed?: boolean;
    playerX: number;
    playerY: number;
    ghostCells?: Array<{ x: number; y: number; mass: number }>;
    resetConnectionState(): void;
    setMapOffset(l: number, t: number, r: number, b: number): void;
    setOrientation(fx: number, fy: number): void;
    getX(x: number): number;
    getY(y: number): number;
    convertX(x: number): number;
    convertY(y: number): number;
    rawToWorldX(x: number): number;
    rawToWorldY(y: number): number;
    worldToRawX(x: number): number;
    worldToRawY(y: number): number;
    updateCells(buf: Buffer | Uint8Array, off: number): boolean;
    transformReady(): boolean;
    detectOrientation(): void;
    _lmFeedOk(): boolean;
    _lmOriSet(s: string): void;
    _lmOriVote(c: number, srcName: string): void;
    _lmSpawnHold(t: number): boolean;
    _lmAimSend(): void;
    _lmSpawn?: () => boolean;
    _lmReproject?: () => void;
    sendPosition(x: number, y: number): boolean;
    beforecalculation(): void;
    _lmOwnCellVote(m: number): void;
    _lmCalibrate(t: number): void;
    _lmForEachUnitCell(fn: (c: SpectCell) => void): void;
    handleMessage(dv: DataView): void;
    handleSubmessage(dv: DataView): boolean;
    decompressMessage?(): Buffer | Uint8Array;
    sendCursor(): void;
    calculatePlayerMassAndPosition(cells?: Array<Partial<SpectCell>>): void;
    _lmApplyTransform(fx: number, fy: number, dx: number, dy: number): void;
    _lmServerViewWorld(): number[] | null;
    _lmTileArrived(): boolean;
    _lmTileRaw(t?: number): number[] | null;
    _lmDropOtherGenerations(gen: number): void;
    _lmSilent(t: number): boolean;
}
interface SpectCtor {
    prototype: SpectInstance;
    _lmGridEpoch: number;
    _lmTileGroupNow(t: number): { eligible: number; silent: number; correlated: boolean; since: number; holdAt: number; at: number; seq: number; grid: number };
}
interface EaseRecord {
    x: number;
    y: number;
    s: number;
    t: number;
    w: number;
}
interface SpectVmContext extends vm.Context {
    window: {
        legendmod: MainLm;
        legendmod1: unknown;
        spects: SpectInstance[];
        Spect: SpectCtor;
        h: { lmRawToWorld(r: number, c: number, s: number, d: number, k: number): number; lmWorldToRaw(w: number, c: number, s: number, d: number, k: number): number };
        multiboxPlayerEnabled?: number | null;
        followStraight?: boolean;
        buffer?: { Buffer: typeof Buffer };
        lmCellIdx?: { filter(a: unknown[], k: unknown, f: (x: unknown) => boolean): unknown[]; remove(): boolean };
    };
    legendmod: MainLm;
    setInterval: (fn: () => void, ms?: number) => number;
    defaultmapsettings: Record<string, unknown>;
    lmSetMbUnit?: (n: number) => void;
    $: () => { val(): string; show?(): unknown; hide?(): unknown };
    _lmMbEase: { n: number; at: EaseRecord[]; on(t: number): void };
    lmMbHandoff(srcCell: Partial<SpectCell>, dstCell: Partial<SpectCell>): void;
}

function mainClient(l: number, t: number, w?: number, h?: number): MainLm {
    const ww = w || W, hh = h || W;
    const right = l + ww, bottom = t + hh;
    const LM: MainLm = {
        mapOffsetX: -(l + right) / 2, mapOffsetY: -(t + bottom) / 2, _lmBorderCX: (l + right) / 2, _lmBorderCY: (t + bottom) / 2,
        _lmBorderKX: W / ww, _lmBorderKY: W / hh, mapMinX: l, mapMaxX: right, mapMinY: t, mapMaxY: bottom,
        vector: [[0, 0], [1, 0], [1, 1], [0, 1]], vnr: 0, integrity: true, mapOffsetFixed: true,
        indexedCells: {}, removedCells: [], cells: [], food: [], foodMulti: [], viruses: [], playerCellsMulti: [],
        ghostCells: [], ghostCellsTime: 0, cellcolors: {}, fbOnline: [], gameMode: ':ffa',
        rgb2Hex: () => '#ffffff', vanillaskins() { },
        translateX: (x: number) => LM.mapMaxX - (x - LM.mapMinX),
        translateY: (y: number) => LM.mapMaxY - (y - LM.mapMinY),
        worldX: (v: number) => LM._lmBorderCX! + v / LM._lmBorderKX!,
        worldY: (v: number) => LM._lmBorderCY! + v / LM._lmBorderKY!
    };
    Object.assign(LM, (new Function('return ' + differential.worldWalk(v4src)) as () => Record<string, unknown>)());
    return LM;
}
const mainOf = (b: number[]): MainLm => mainClient(b[0], b[1], b[2] - b[0], b[3] - b[1]);
function load(LM: MainLm): SpectVmContext {
    function Cell(this: SpectCell, id: number, x: number, y: number, size: number, _color: string, isFood: boolean, isVirus: boolean) {
        Object.assign(this, { id, x, y, size, color: _color, isFood, isVirus, targetX: x, targetY: y, startX: x, startY: y, removed: false });
    }
    const obs = new Map<unknown, Set<SpectCell>>();
    (Cell.prototype as { removeCell(this: SpectCell): void }).removeCell = function () {
        this.removed = true; delete LM.indexedCells[this.id]; LM.removedCells.push(this);
        if (this._lmObsSet) this._lmObsSet.delete(this);
    };
    const win: SpectVmContext['window'] = { legendmod: LM, legendmod1: Cell, spects: [] } as unknown as SpectVmContext['window'];
    const ctx = {
        window: win, legendmod: LM, console: { log() { }, warn() { }, error: console.error }, Math, Number, Date, Object, Map, Buffer,
        setInterval: () => 0, clearInterval() { }, setTimeout: () => 0, clearTimeout() { },
        defaultmapsettings: {}, defaultSettings: { foodColor: '#5000ff' }, application: { teamPlayers: [] }, profiles: [],
        lmUnitCellId: (id: number, n: number) => id + n * STEP,
        lmObsTrack(c: SpectCell, srcConn: unknown) { if (!obs.has(srcConn)) obs.set(srcConn, new Set()); obs.get(srcConn)!.add(c); c._lmObsSet = obs.get(srcConn); },
        lmObsUntrack(c: SpectCell) { if (c._lmObsSet) c._lmObsSet.delete(c); c._lmObsSet = null; },
        lmObsOfSource: (srcConn: unknown) => obs.get(srcConn) || null, lmObsVelocity() { }, lmFoodAdd() { }, lmFoodTouch() { },
        _lmFoodFeeds: (sp: SpectInstance) => sp._lmFeedOk() && !(sp.player === true && sp.active === false),
        toastr: {}, $: () => ({ val: () => '' })
    } as unknown as SpectVmContext;
    vm.createContext(ctx);
    vm.runInContext(inactiveRule.filter(Boolean).join('\n'), ctx);
    /* lmStateTable of lib-guard.js (STATE-2), the body of a tile's state steps */
    vm.runInContext(sourcePaths.readOpcodeReaders() + sourcePaths.readStateTable() + src + '\n;window.Spect = Spect; window.h = { lmRawToWorld, lmWorldToRaw };', ctx);
    return ctx;
}
function unitB(ctx: SpectVmContext, b: number[], opts?: { number?: number; player?: boolean } | null): SpectInstance {
    const sp = Object.create(ctx.window.Spect.prototype) as SpectInstance;
    Object.assign(sp, { number: (opts && opts.number) || 1, player: !!(opts && opts.player), integrity: true, connectionGeneration: 1, staticX: null, staticY: null, socket: null });
    sp.resetConnectionState();
    sp.setMapOffset(b[0], b[1], b[2], b[3]);
    ctx.window.spects.push(sp);
    return sp;
}
const unit = (ctx: SpectVmContext, cx: number, cy: number, opts?: { number?: number; player?: boolean } | null, w?: number, h?: number): SpectInstance =>
    unitB(ctx, [cx - (w || W) / 2, cy - (h || W) / 2, cx + (w || W) / 2, cy + (h || W) / 2], opts);
function loadEase(ctx: SpectVmContext): void {
    const a = v4src.indexOf('var _lmMbEase = {'), b = v4src.indexOf('\n};', a);
    if (a < 0 || b < 0) throw Error('missing ease state');
    const constants = ['LM_MB_NEW_SPEED', 'LM_MB_SPEED_MS'].map((n) => v4src.match(new RegExp('var ' + n + ' = [^;]+;'))![0]);
    vm.runInContext(constants.concat(['_lmMbCellRadius', '_lmMbSpeed', '_lmMbTwinTol', 'lmMbHandoff'].map(v4Fn), v4src.slice(a, b + 3)).join('\n'), ctx);
}
const ORI: Array<[number, number]> = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
const near = (a: number, b: number, e?: number): boolean => Math.abs(a - b) <= (e || 1e-6);

/* 1. 4 orientations x different offsets and scales */
{
    let worst = 0, n = 0;
    for (const [l, t, w, h] of [[-7071.067811865476, -7071.067811865476, W, W], [-7324.601462458406, -6192.663946706215, 14189.59613583367, 14102.09574580534], [12345.25, -20000.0678, 14073.66, 14198.5]]) {
        const LM = mainClient(l, t, w, h), ctx = load(LM);
        for (const [cx, cy, uw, uh] of [[0, 0, W, W], [4321.5, -987.25, 14210.66, 14072.41], [-15000.0678118654, 777, 14098.49321956181, 14096.388278921886]]) {
            for (const o of ORI) {
                const sp = unit(ctx, cx, cy, null, uw, uh);
                sp.setOrientation(o[0], o[1]);
                for (const [wx, wy] of [[0, 0], [-6000, 3100], [5432, -7000], [12.5, -0.25], [-W / 2, W / 2]]) {
                    const rx = cx + o[0] * wx * uw / W, ry = cy + o[1] * wy * uh / W;
                    worst = Math.max(worst, Math.abs(sp.getX(rx) - LM.worldX(wx)), Math.abs(sp.getY(ry) - LM.worldY(wy)));
                    n++;
                }
            }
        }
    }
    check('4 orientations x 9 offset / scale pairs (' + n + ' points, border edges too): unit point drawn where the main client has it (exact)', worst < 1e-6, worst);
}

/* 2. raw -> drawn -> raw exact */
{
    const LM = mainClient(-3021.0678118654755, 5000.5, 14189.59613583367, 14102.09574580534), ctx = load(LM);
    let bad = 0, n = 0;
    for (const o of ORI) {
        const sp = unit(ctx, 4321.5, -987.25, null, 14098.49321956181, 14167.784316744233);
        sp.setOrientation(o[0], o[1]);
        sp.fix3x = 0.37; sp.fix3y = -1.5;
        for (let vnr = 0; vnr < 4; vnr++) {
            LM.vnr = vnr;
            for (let i = 0; i < 50; i++) {
                const rx = Math.round(4321.5 + (i * 2654435761 % 14000) - 7000), ry = Math.round(-987.25 + (i * 40503 % 14000) - 7000);
                const back = [sp.convertX(sp.getX(rx)), sp.convertY(sp.getY(ry))];
                if (back[0] !== rx || back[1] !== ry) bad++;
                const w = sp.rawToWorldX(rx);
                if (Math.round(sp.worldToRawX(w)) !== rx || !near(ctx.window.h.lmWorldToRaw(ctx.window.h.lmRawToWorld(rx, 5.5, o[0], 2, 1.0033), 5.5, o[0], 2, 1.0033), rx, 1e-9)) bad++;
                n++;
            }
        }
    }
    LM.vnr = 0;
    check('raw -> drawn -> raw: the same integer for ' + n + ' points (4 orientations x 4 Rotate Map states, scaled, d != 0)', bad === 0, bad);
}

/* 2b. live agar.io */
interface LiveCapture {
    b: number[][];
    o: number[][];
    p: number[][];
    gb: number[][];
    go: number[][];
    g: Array<[number, number[][], number, number[][]]>;
}
const LIVE: LiveCapture = {
    b: [[-7324.601462458406, -6192.663946706215, 6864.994673375264, 7909.431799099125], [-7508.7125469007115, -6418.94555552712, 6589.780672661098, 7677.442723394766], [-7411.476732876488, -5337.295744360623, 6681.170105298836, 8830.48857238361], [-9658.720664008262, -7152.786770754233, 4520.409398123486, 7042.798327811054], [-10999.188012378732, -10526.549327470273, 3155.202122358225, 3608.2092035359547], [-4933.145741948388, -5555.417645519918, 9235.874287408515, 8637.512978346187], [-8696.252527297273, -9912.876585124986, 5423.601248285704, 4178.1009201542565]],
    o: [[1, 1], [-1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [-1, -1]],
    p: [[0, 4580, 5336, 11, 2, 4411, 6245, 11], [0, 4196, 5539, 10, 2, 4030, 6449, 10], [0, -6194, 6715, 10, 2, -6288, 7631, 11], [0, 4283, 6568, 12, 2, 4116, 7483, 12], [0, 4617, 5822, 10, 2, 4448, 6733, 10], [0, 5587, 6337, 10, 2, 5412, 7250, 10], [0, 2927, 5533, 10, 2, 2770, 6443, 10], [0, -1889, 6667, 11, 2, -2013, 7583, 11], [0, 1566, 6016, 11, 2, 1418, 6928, 10], [0, 2681, 5320, 10, 2, 2526, 6229, 10], [0, -6235, 6345, 10, 2, -6329, 7259, 10], [0, -429, 6319, 10, 2, -563, 7233, 10], [0, 2490, 5626, 11, 2, 2336, 6537, 10], [0, 5997, 6176, 10, 2, 5820, 7089, 10], [0, -3886, 6470, 10, 2, -3996, 7384, 10], [0, 5749, 6131, 11, 2, 5573, 7044, 11], [0, 1552, 5820, 10, 2, 1404, 6732, 10], [0, -1554, 6119, 10, 2, -1680, 7032, 10], [0, 3050, 4675, 10, 2, 2892, 5581, 10], [0, -1650, 6659, 10, 2, -1776, 7575, 10], [0, 3753, 5562, 10, 2, 3591, 6473, 10], [0, -5735, 6550, 10, 2, -5833, 7465, 10], [0, 4871, 2085, 10, 2, 4700, 2979, 10], [0, 2033, 5575, 10, 2, 1882, 6485, 10], [1, -6881, -879, 13, 2, 6054, 229, 13], [1, -6731, -1161, 11, 2, 5904, -53, 11], [1, -6201, -824, 10, 2, 5374, 285, 10], [1, 2478, 3181, 10, 2, -3301, 4311, 10], [1, -7099, -858, 10, 2, 6272, 251, 10], [1, 3931, 3362, 10, 2, -4754, 4493, 10], [1, -6101, -964, 10, 2, 5274, 145, 10], [1, 1603, 3210, 10, 2, -2426, 4341, 10], [1, -6525, -567, 10, 2, 5698, 543, 10], [1, 2389, 3865, 10, 2, -3212, 4998, 10], [2, -1281, 2283, 10, 3, -3491, 483, 10], [2, -2177, 2297, 10, 3, -4392, 497, 10], [2, -1484, 278, 10, 3, -3695, -1525, 10], [2, -2858, 1718, 10, 3, -5077, -83, 10], [2, -2693, 1390, 10, 3, -4911, -412, 10], [2, 1472, 2479, 10, 3, -719, 679, 10], [2, 1942, 2317, 10, 3, -247, 516, 10], [2, -2458, 2138, 10, 3, -4675, 337, 10], [2, -2592, 2233, 10, 3, -4809, 432, 10], [2, -2458, 1214, 10, 3, -4675, -587, 10], [2, -1281, 2283, 10, 4, -4842, -2923, 10], [2, -2177, 2297, 10, 4, -5742, -2909, 10], [2, -1484, 278, 10, 4, -5046, -4923, 10], [2, -2858, 1718, 10, 4, -6426, -3487, 10], [2, -2693, 1390, 10, 4, -6260, -3814, 10], [2, 1472, 2479, 10, 4, -2075, -2727, 10], [2, 1942, 2317, 10, 4, -1604, -2889, 10], [2, -2458, 2138, 10, 4, -6024, -3068, 10], [2, -2592, 2233, 10, 4, -6158, -2973, 10], [2, -2458, 1214, 10, 4, -6024, -3989, 10], [2, -1281, 2283, 10, 5, 1229, 2079, 10], [2, -2177, 2297, 10, 5, 329, 2093, 10], [2, -1484, 278, 10, 5, 1026, 70, 10], [2, -2858, 1718, 10, 5, -355, 1512, 10], [2, -2593, 1476, 10, 5, -89, 1270, 10], [2, -1814, 275, 10, 5, 694, 67, 11], [2, 1632, 2312, 10, 5, 4159, 2108, 10], [2, 1078, 872, 10, 5, 3602, 665, 10], [2, 2067, 1786, 10, 5, 4597, 1581, 10], [2, -2249, 2206, 10, 5, 257, 2001, 10], [2, -1281, 2283, 10, 6, -717, -3401, 10], [2, -2177, 2297, 10, 6, 179, -3415, 10], [2, -1484, 278, 10, 6, -514, -1407, 10], [2, -2858, 1718, 10, 6, 861, -2838, 10], [2, -2593, 1476, 10, 6, 596, -2599, 10], [2, -1814, 275, 10, 6, -184, -1404, 11], [2, 1632, 2312, 10, 6, -3637, -3430, 10], [2, 1078, 872, 10, 6, -3082, -1998, 10], [2, 2067, 1786, 10, 6, -4073, -2907, 10], [2, -2249, 2206, 10, 6, 251, -3324, 10], [3, -3491, 483, 10, 4, -4842, -2923, 10], [3, -4392, 497, 10, 4, -5742, -2909, 10], [3, -3695, -1525, 10, 4, -5046, -4923, 10], [3, -5077, -83, 10, 4, -6426, -3487, 10], [3, -4911, -412, 10, 4, -6260, -3814, 10], [3, -719, 679, 10, 4, -2075, -2727, 10], [3, -247, 516, 10, 4, -1604, -2889, 10], [3, -4675, 337, 10, 4, -6024, -3068, 10], [3, -4809, 432, 10, 4, -6158, -2973, 10], [3, -4675, -587, 10, 4, -6024, -3989, 10], [3, -3491, 483, 10, 5, 1229, 2079, 10], [3, -4392, 497, 10, 5, 329, 2093, 10], [3, -3695, -1525, 10, 5, 1026, 70, 10], [3, -5077, -83, 10, 5, -355, 1512, 10], [3, -4811, -325, 10, 5, -89, 1270, 10], [3, -4027, -1529, 10, 5, 694, 67, 11], [3, -559, 512, 10, 5, 4159, 2108, 10], [3, -1117, -930, 10, 5, 3602, 665, 10], [3, -121, -15, 10, 5, 4597, 1581, 10], [3, -4464, 406, 10, 5, 257, 2001, 10]],
    gb: [[-10618.60661571368, -3716.873940198938, 3455.049027662773, 10355.53369599476], [-5514.815734792803, -3725.63089476774, 8622.029940357948, 10472.872574837445]],
    go: [[1, -1], [-1, -1]],
    g: [[16572, [[-5072, 3448, 27874], [-4495, 795, 9508], [487, -121, 5921], [-2476, 5680, 4605], [2638, 4487, 3918], [-4220, 7478, 3906], [-890, 1040, 3674], [-4207, 1692, 3352], [-2292, 2571, 2945], [-8614, 7951, 2606]], 16789, [[3055, 3499, 27823], [2463, 847, 9508], [-2561, -139, 5896], [465, 5743, 4576], [-4669, 4579, 3919], [2214, 7557, 3906], [-1166, 1053, 3674], [2160, 1743, 3340], [229, 2613, 2937], [6632, 8064, 2613]]], [17580, [[-5081, 3412, 27659], [-4449, 895, 9491], [507, -375, 5839], [-2593, 5623, 4524], [2510, 4618, 3914], [-4315, 7411, 3906], [-805, 937, 3674], [-4097, 1739, 3352], [-2148, 2552, 2937], [-8734, 8038, 2613]], 17772, [[3062, 3460, 27609], [2412, 945, 9491], [-2535, -402, 5837], [581, 5696, 4524], [-4540, 4710, 3910], [2309, 7487, 3906], [-1252, 948, 3666], [2048, 1788, 3352], [85, 2596, 2937], [6746, 8159, 2613]]], [18586, [[-5095, 3462, 27412], [-4381, 981, 9480], [535, -626, 5770], [-2563, 5598, 4504], [2380, 4748, 3905], [-4400, 7332, 3893], [-719, 832, 3666], [-3984, 1782, 3340], [-2004, 2538, 2937], [-8814, 8163, 2613]], 18763, [[3080, 3549, 27365], [2343, 1032, 9480], [-2589, -658, 5764], [534, 5650, 4504], [-4409, 4842, 3910], [2393, 7405, 3893], [-1338, 843, 3666], [1935, 1832, 3340], [-59, 2583, 2937], [6828, 8284, 2613]]]]
};
{
    const LM = mainOf(LIVE.b[0]), ctx = load(LM);
    const conns = LIVE.b.map((b, n) => {
        if (!n) return null;
        const sp = unitB(ctx, b, { number: n });
        sp.setOrientation(LIVE.o[n][0], LIVE.o[n][1]);
        return sp;
    });
    const worldPt = (n: number, x: number, y: number): [number, number] => (n ? [conns[n]!.rawToWorldX(x), conns[n]!.rawToWorldY(y)] : [(x - LM._lmBorderCX!) * LM._lmBorderKX!, (y - LM._lmBorderCY!) * LM._lmBorderKY!]);
    const flat = (n: number, x: number, y: number): [number, number] => { const b = LIVE.b[n], o = LIVE.o[n]; return [o[0] * (x - (b[0] + b[2]) / 2), o[1] * (y - (b[1] + b[3]) / 2)]; };
    const statsP = (f: (n: number, x: number, y: number) => [number, number]) => {
        const d = LIVE.p.map((p) => { const a = f(p[0], p[1], p[2]), b = f(p[4], p[5], p[6]); return Math.hypot(a[0] - b[0], a[1] - b[1]); }).sort((a, b) => a - b);
        return { med: d[d.length >> 1], p95: d[Math.floor(d.length * 0.95)], max: d[d.length - 1] };
    };
    const s = statsP(worldPt), f = statsP(flat);
    check('live pellet pairs (' + LIVE.p.length + '): median ' + s.med.toFixed(2) + ' <= 1.5, p95 ' + s.p95.toFixed(2) + ' <= 2.5 (max ' + s.max.toFixed(2) + ')', s.med <= 1.5 && s.p95 <= 2.5);
    check('(centre and mirror without the scale: median ' + f.med.toFixed(1) + ', p95 ' + f.p95.toFixed(1) + ')', f.med > 5);
    let worst = 0;
    for (const p of LIVE.p) if (p[0] === 0) worst = Math.max(worst, Math.hypot(conns[p[4]]!.getX(p[5]) - p[1], conns[p[4]]!.getY(p[6]) - p[2]));
    check('live: the in-game spectator\'s pellets drawn on the main client\'s copies (worst ' + worst.toFixed(2) + ' <= 4, int rounding)', worst <= 4);
}

/* 3. repeated Rotate Map */
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const sp = unit(ctx, 4321.5, -987.25);
    sp.setOrientation(-1, 1);
    const raw: [number, number] = [5123, -3333];
    let x = sp.getX(raw[0]), y = sp.getY(raw[1]), vnr = 0, worst = 0;
    for (let k = 0; k < 400; k++) {
        const nv = (k * 7 + 3) % 4, o = LM.vector[vnr], m = LM.vector[nv];
        if (!o[0] !== !m[0]) x = LM.translateX(x);
        if (!o[1] !== !m[1]) y = LM.translateY(y);
        LM.vnr = vnr = nv;
        worst = Math.max(worst, Math.abs(x - sp.getX(raw[0])), Math.abs(y - sp.getY(raw[1])));
        if (sp.convertX(x) !== raw[0] || sp.convertY(y) !== raw[1]) worst = Infinity;
    }
    LM.vnr = 0;
    check('400 Rotate Map changes: drawn position = placement from raw, and it sends the same raw', worst < 1e-6, worst);
}

/* 4. orientation from the top players */
function packet(cells: Array<{ id: number; x: number; y: number; size: number; food?: boolean }>): Buffer {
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
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const S: [number, number] = [-1, 1], cx = 4321.5, cy = -987.25;
    const sp = unit(ctx, cx, cy, { number: 2 });
    sp.time = Date.now();
    const toRaw = (w: number, a: 0 | 1) => Math.round((a ? cy : cx) + S[a] * w);
    sp.updateCells(packet([{ id: 77, x: toRaw(-5000, 0), y: toRaw(2000, 1), size: 80 }]), 0);
    const cell = LM.indexedCells[77 + 2 * STEP];
    check('decode stores the observation: _lmSrc, _lmGen, _lmRawId, _lmRawX, _lmRawY',
        cell && cell._lmSrc === 2 && cell._lmGen === 1 && cell._lmRawId === 77 && cell._lmRawX === toRaw(-5000, 0) && cell._lmRawY === toRaw(2000, 1),
        cell && [cell._lmSrc, cell._lmGen, cell._lmRawId, cell._lmRawX, cell._lmRawY].join());
    check('provisional: spectator not trusted (no camera / checks), drawn as not mirrored', sp._lmOri === 'PROVISIONAL' && !sp.transformReady() && near(cell.targetX, LM.worldX(5000) - 0, 2));
    sp._lmOffsetFixedAt = Date.now() - 60000;
    check('no timeout: still unverified after 60 s without data', !sp.transformReady() && sp._lmOri === 'PROVISIONAL');
    const players = [[-5000, 2000, 9000], [4000, -3000, 7000], [2500, 6000, 5000], [-6200, -4100, 3000]];
    const snap = (t: number, list: number[][], dx?: number, flip?: boolean): void => {
        LM.ghostCells = list.map((p) => ({ rawX: LM.worldX(p[0]), rawY: LM.worldY(p[1]), mass: p[2] }));
        LM.ghostCellsTime = t;
        sp.ghostCells = list.map((p) => ({ x: toRaw((flip ? -1 : 1) * (p[0] + (dx || 0)), 0), y: toRaw(p[1], 1), mass: p[2] + 30 }));
        sp._lmGhostTime = t + 200;
        sp.detectOrientation();
    };
    snap(1000, [[10, 2000, 9000], [-40, -3000, 7000], [60, 6000, 5000]]);
    snap(2000, [[30, 2100, 9000], [-20, -3100, 7000], [50, 5900, 5000]]);
    check('ambiguous top players (all near the centre line): no decision', sp._lmOri === 'PROVISIONAL' && sp.fixX === 1);
    snap(3000, players, 80);
    check('one clear snapshot: not verified yet', sp._lmOri === 'PROVISIONAL');
    sp.detectOrientation();
    check('the same pair of lists is not counted twice', sp._lmOri === 'PROVISIONAL');
    snap(4000, players, -60);
    check('the next lists 1 s later: not independent, not verified yet', sp._lmOri === 'PROVISIONAL');
    snap(4600, players, 200);
    check('players farther than 60 + 0.5 per ms of the gap: no vote', sp._lmOri === 'PROVISIONAL');
    snap(5000, players, -60);
    check('second clear snapshot 2 s later: verified as mirrored on x', sp._lmOri === 'VERIFIED' && sp.fixX === -1 && sp.fixY === 1 && sp.ghostFixed === true);
    check('the provisional cell reprojected from raw: now where the main client has it',
        near(cell.targetX, LM.worldX(-5000), 1) && near(cell.x, LM.worldX(-5000), 1) && near(cell.targetY, LM.worldY(2000), 1), [cell.x, cell.targetX, LM.worldX(-5000)].join());
    snap(7000, players, 0, true);
    check('verified, then contrary evidence: CONFLICTED, cells kept, not fed to the reconciliation', sp._lmOri === 'CONFLICTED' && sp.fixX === -1 && !sp._lmFeedOk());
    snap(9000, players);
    snap(11000, players);
    check('evidence back for the verified orientation: VERIFIED again', sp._lmOri === 'VERIFIED' && sp.fixX === -1 && sp._lmFeedOk());
    const ambFn = vm.runInContext('lmGhostOrientationCounts', ctx) as (a: Array<{ x: number; y: number; mass: number }>, b: Array<{ x: number; y: number; mass: number }>, r: number, t: number, d: boolean) => number[];
    const amb = ambFn([{ x: 1000, y: 1000, mass: 5000 }, { x: -3000, y: 2000, mass: 8000 }],
        [{ x: 1000, y: 1000, mass: 5000 }, { x: 1100, y: 1000, mass: 5010 }, { x: -3000, y: 2000, mass: 8000 }], 200, 0.03, true);
    check('distinct matches: a player with two candidates of its mass in reach is not counted', amb[0] === 1, amb.join());
    const mb = unit(ctx, 10, 20, { number: 3, player: true });
    check('multibox unit: no place on this map while provisional (camera, minimap, first spawn, cursor)', mb._lmOri === 'PROVISIONAL' && !mb.transformReady());
    mb.setOrientation(1, 1);
    mb._lmOriSet('CONFLICTED');
    check('multibox unit: keeps its place while CONFLICTED (it was verified on this socket), not fed to the reconciliation', mb.transformReady() && !mb._lmFeedOk());
    sp._lmOriSet('CONFLICTED');
    check('a CONFLICTED spectator is not placed', !sp.transformReady());
}

/* 4b. a unit mirrored on both axes */
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const cx = 4321.5, cy = -987.25;
    const mb = unit(ctx, cx, cy, { number: 6, player: true });
    mb.time = Date.now();
    mb.updateCells(packet([{ id: 55, x: Math.round(cx + 5000), y: Math.round(cy - 2000), size: 120 }]), 0);
    const cell = LM.indexedCells[55 + 6 * STEP];
    check('own cell: provisional, drawn at the place mirrored on both axes', mb._lmOri === 'PROVISIONAL' && near(cell.targetX, LM.worldX(5000), 2) && near(cell.targetY, LM.worldY(-2000), 2),
        [cell.targetX, LM.worldX(5000)].join());
    check('provisional: the first spawn waits (focus, death menu)', mb._lmSpawnHold(1000) === true && mb._lmSpawnHold(3999) === true);
    check('    ... 3 s at most: then it goes on unverified', mb._lmSpawnHold(4000) === false && mb._lmSpawnHold(4001) === true);
    mb._lmSpawnSeenAt = 0;
    const sent: Array<[number, number]> = [];
    mb.sendPosition = (x: number, y: number) => { sent.push([x, y]); return true; };
    mb.playerX = cell.targetX; mb.playerY = cell.targetY;
    LM.cursorX = cell.targetX + 800; LM.cursorY = cell.targetY - 300;
    mb._lmAimSend();
    check('provisional: the cursor holds the unit on its own centre (its raw place), not the mirrored aim', sent.length === 1 && sent[0][0] === Math.round(cx + 5000) && sent[0][1] === Math.round(cy - 2000), JSON.stringify(sent));
    let focus = 0;
    ctx.lmSetMbUnit = (n: number) => { focus = n; };
    mb._lmOwn = [cell];
    mb.beforecalculation();
    check('provisional: its first own cell does not take the focus (beforecalculation)', focus === 0 && !mb.openSecond, focus);
    mb._lmWorldAt = 1000;
    mb._lmOwnCellVote(3);
    mb._lmOwnCellVote(3);
    check('own cell at the mirrored place of the main copy: one vote per world update (the same update twice is one)', mb._lmOri === 'PROVISIONAL' && mb._lmOriStreakN === 1);
    mb._lmWorldAt = 1040;
    mb._lmOwnCellVote(3);
    check('    ... the next update: verified as mirrored on both axes', mb._lmOri === 'VERIFIED' && mb.fixX === -1 && mb.fixY === -1 && mb.transformReady());
    check('    ... the own cell reprojected from raw onto the main copy', near(cell.targetX, LM.worldX(-5000), 1) && near(cell.targetY, LM.worldY(2000), 1) && near(cell.x, LM.worldX(-5000), 1),
        [cell.x, cell.targetX, LM.worldX(-5000)].join());
    check('    ... and the unit\'s centre with it: its hold sends the raw of its own cell under the verified transform',
        near(mb.playerX, cell.x, 1e-6) && near(mb.playerY, cell.y, 1e-6) && mb.convertX(mb.playerX) === Math.round(cx + 5000) && mb.convertY(mb.playerY) === Math.round(cy - 2000),
        [mb.playerX, cell.x, mb.convertX(mb.playerX), Math.round(cx + 5000)].join());
    mb._lmWorldAt = 1080;
    mb._lmOwnCellVote(1);
    check('verified: an own-cell vote changes nothing (no conflict from it)', mb._lmOri === 'VERIFIED' && mb.fixX === -1);
    mb.beforecalculation();
    check('verified: the next update of its own cell takes the focus', focus === 6 && mb.openSecond === true, focus);
    check('verified: the first spawn does not wait', mb._lmSpawnHold(5000) === false);
    sent.length = 0;
    mb._lmAimSend();
    check('verified: the cursor goes to the mouse again', sent.length === 1 && sent[0][0] === mb.convertX(LM.cursorX!) && sent[0][0] !== Math.round(cx + 5000) - 800, JSON.stringify(sent));
    const ok = unit(ctx, cx, cy, { number: 7, player: true });
    ok._lmWorldAt = 1; ok._lmOwnCellVote(0); ok._lmWorldAt = 2; ok._lmOwnCellVote(0);
    check('own cell where the main copy is: verified as not mirrored', ok._lmOri === 'VERIFIED' && ok.fixX === 1 && ok.fixY === 1);
    const late = unit(ctx, cx, cy, { number: 9, player: true });
    late._lmOwn = [cell];
    late.beforecalculation();
    check('provisional for 3 s: still no focus before', focus === 6);
    late._lmSpawnSeenAt -= 3000;
    late.beforecalculation();
    check('    ... then its spawn goes on unverified without the focus (it waits for the orientation)', focus === 6 && late.openSecond === true && late._lmOri === 'PROVISIONAL' &&
        late._lmFocusWait === 1, focus);
    late.beforecalculation();
    check('    ... still provisional on the next update: no focus', focus === 6, focus);
    late._lmWorldAt = 5001; late._lmOwnCellVote(0); late._lmWorldAt = 5002; late._lmOwnCellVote(0);
    late.beforecalculation();
    check('    ... verified later: the focus it was due goes to it then', late.transformReady() && focus === 9 && !late._lmFocusWait, focus + ' ' + late._lmOri);
}

/* 5. shared food */
for (const [d, vnr] of [[0, 0], [3, 2]] as Array<[number, number]>) {
    const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
    LM.vnr = vnr;
    const draw = (x: number, a: 0 | 1) => (vnr ? (a ? LM.translateY(x) : LM.translateX(x)) : x);
    const S: [number, number] = [1, -1], cx = -2500.5, cy = 9000;
    const sp = unit(ctx, cx, cy, { number: 4, player: true });
    const pellets: Array<[number, number, number]> = [];
    for (let i = 0; i < 80; i++) pellets.push([-3000 + (i * 7919 % 2000) + (i >= 40 ? 2500 : 0), 1500 + (i * 104729 % 1500), 10 + i % 6]);
    LM.food = pellets.map((p) => ({
        x: draw(LM.worldX(p[0]), 0), y: draw(LM.worldY(p[1]), 1), targetX: draw(LM.worldX(p[0]), 0), targetY: draw(LM.worldY(p[1]), 1),
        _lmRawX: LM.worldX(p[0]), _lmRawY: LM.worldY(p[1]), size: p[2], targetSize: p[2]
    }));
    const raws = pellets.map((p, i) => ({ id: 5000 + i, x: Math.round(cx + S[0] * (p[0] - d)), y: Math.round(cy + S[1] * (p[1] - d)), size: p[2], food: true }));
    sp.time = 10000;
    sp.updateCells(packet(raws.slice(0, 40).concat([{ id: 9, x: Math.round(cx + S[0] * (-2000 - d)), y: Math.round(cy + S[1] * (2000 - d)), size: 90, food: false }])), 0);
    const body = LM.indexedCells[9 + 4 * STEP];
    const t0 = sp.time;
    for (let k = 1; k <= 4; k++) sp._lmCalibrate(t0 + k * 3100);
    check('food (d=' + d + '): 40 shared pellets checked 4 times are one vote, not a verification', sp._lmOri === 'PROVISIONAL' && sp._lmOriStreakN === 1, [sp._lmOri, sp._lmOriStreakN].join());
    sp.updateCells(packet(raws.slice(40)), 0);
    for (let k = 5; k <= 12; k++) sp._lmCalibrate(t0 + k * 3100);
    check('food (d=' + d + '): orientation verified from 2 x 40 different shared pellets', sp._lmOri === 'VERIFIED' && sp.fixX === 1 && sp.fixY === -1, [sp._lmOri, sp.fixX, sp.fixY, sp._lmFoodCounts].join());
    check('food (d=' + d + '): residual ' + (d ? 'corrected' : 'verified as 0') + ' (fix3 ' + sp.fix3x + ', ' + sp.fix3y + ')',
        sp.foodCalibrated && near(sp.fix3x, d, 0.51) && near(sp.fix3y, d, 0.51));
    check('food (d=' + d + '): the unit\'s cells reprojected from raw onto the main frame',
        near(body.targetX, draw(LM.worldX(-2000), 0), 1) && near(body.targetY, draw(LM.worldY(2000), 1), 1) && near(body.x, draw(LM.worldX(-2000), 0), 1),
        [body.x, body.targetX, draw(LM.worldX(-2000), 0)].join());
}
/* 6. food that is not shared */
{
    const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
    const sp = unit(ctx, 100, 100, { number: 5 });
    LM.food = [];
    for (let i = 0; i < 40; i++) LM.food.push({ x: 3000 + i * 37, y: 3000 + i * 53, size: 12, targetSize: 12 });
    const raws: Array<{ id: number; x: number; y: number; size: number; food: boolean }> = [];
    for (let i = 0; i < 40; i++) raws.push({ id: 100 + i, x: -4000 + i * 41, y: -2000 + i * 29, size: 12, food: true });
    sp.time = 20000;
    sp.updateCells(packet(raws), 0);
    const t0 = sp.time;
    for (let k = 1; k <= 8; k++) sp._lmCalibrate(t0 + k * 3100);
    check('no shared food: no orientation decision, no residual', sp._lmOri === 'PROVISIONAL' && sp.fix3x === 0 && sp.fix3y === 0 && !sp.foodCalibrated);
}

/* 7. live agar.io */
{
    const LM = mainOf(LIVE.gb[0]), ctx = load(LM);
    const sp = unitB(ctx, LIVE.gb[1], { number: 2 });
    const want: [number, number] = [LIVE.go[0][0] * LIVE.go[1][0], LIVE.go[0][1] * LIVE.go[1][1]];
    for (const g of LIVE.g) {
        LM.ghostCells = g[1].map((q) => ({ rawX: q[0], rawY: q[1], mass: q[2] }));
        LM.ghostCellsTime = g[0];
        sp.ghostCells = g[3].map((q) => ({ x: q[0], y: q[1], mass: q[2] }));
        sp._lmGhostTime = g[2];
        sp.detectOrientation();
    }
    check('live top players: orientation verified as ' + want + ' (scores ' + sp._lmGhostCounts + ')', sp._lmOri === 'VERIFIED' && sp.fixX === want[0] && sp.fixY === want[1]);
}
{
    const LM = mainOf(LIVE.b[2]), ctx = load(LM);
    const sp = unitB(ctx, LIVE.b[1], { number: 3, player: true });
    const pairs = LIVE.p.filter((p) => p[0] === 1 && p[4] === 2);
    LM.food = pairs.map((p) => ({ x: p[5], y: p[6], targetX: p[5], targetY: p[6], _lmRawX: p[5], _lmRawY: p[6], size: p[7], targetSize: p[7] }));
    sp.updateCells(packet(pairs.map((p, i) => ({ id: 300 + i, x: p[1], y: p[2], size: p[3], food: true }))), 0);
    const t0 = sp.time;
    for (let k = 1; k <= 8; k++) sp._lmCalibrate(t0 + k * 3100);
    const want: [number, number] = [LIVE.o[1][0] * LIVE.o[2][0], LIVE.o[1][1] * LIVE.o[2][1]];
    const wantC = (want[0] < 0 ? 1 : 0) + (want[1] < 0 ? 2 : 0);
    check('live shared food (' + pairs.length + ' pellets): one vote for ' + want + ', the same pellets again are no second one',
        sp._lmOri === 'PROVISIONAL' && sp._lmOriStreakC === wantC && sp._lmOriStreakN === 1, [sp._lmOri, sp._lmOriStreakC, sp._lmOriStreakN, sp._lmFoodCounts].join());
    sp._lmOriVote(wantC, 'top players');
    for (let k = 9; k <= 16; k++) sp._lmCalibrate(t0 + k * 3100);
    check('live shared food: orientation ' + want + ' verified, residual verified (fix3 ' + sp.fix3x + ', ' + sp.fix3y + ')',
        sp._lmOri === 'VERIFIED' && sp.fixX === want[0] && sp.fixY === want[1] && sp.foodCalibrated && sp.fix3x === 0 && sp.fix3y === 0, [sp._lmOri, sp.fixX, sp.fixY, sp._lmFoodCounts].join());
}

/* 8. food anchors */
{
    const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
    const sp = unit(ctx, 0, 0, { number: 6 });
    sp.setOrientation(1, 1);
    const raws: Array<{ id: number; x: number; y: number; size: number; food: boolean }> = [];
    for (let i = 0; i < 20; i++) raws.push({ id: 700 + i, x: -3000 + i * 97, y: 1200 + i * 31, size: 10 + i % 4, food: true });
    sp.updateCells(packet(raws), 0);
    const A = sp._lmAnchors, a0 = A[0];
    check('anchor record: source, generation, raw id, raw place, size, time, alive',
        A.length === 20 && a0.sourceId === 6 && a0.generation === 1 && a0.rawId === 700 && a0.rawX === -3000 && a0.rawY === 1200 && a0.size === 10 && a0.observedAt > 0 && a0.alive === true,
        JSON.stringify(Object.assign({}, a0, { cell: !!a0.cell })));
    const anchorLiveFn = vm.runInContext('lmAnchorLive', ctx) as (a: AnchorEntry, g: number) => boolean;
    const live = () => A.filter((a) => anchorLiveFn(a, sp.connectionGeneration)).length;
    for (let i = 0; i < 5; i++) LM.indexedCells[700 + i + 6 * STEP].removeCell!();
    check('5 pellets eaten / out of view: their anchors are dead (15 live)', live() === 15, live());
    const foodRefFn = vm.runInContext('lmFoodReference', ctx) as (t: number) => { grid: { n: number } };
    const ref = foodRefFn(Date.now() + 5000);
    check('the reference grid holds the 15 live anchors of the verified unit only', ref.grid.n === 15, ref.grid.n);
    for (let i = 0; i < 1000; i++) (LM.indexedCells as Record<number, unknown>)[90000 + i] = { _lmSrc: 2, spectator: 2, x: 0, y: 0 };
    const seen: SpectCell[] = []; sp._lmForEachUnitCell((c) => seen.push(c));
    check('own cells only, from the index (15 live), plus those animating their removal (5)', seen.length === 20 && seen.every((c) => c._lmSrc === 6), seen.length);
    sp.connectionGeneration++;
    sp.resetConnectionState();
    check('a closed / new socket: every old anchor dead, the reference rebuilt without them',
        A.every((a) => !a.alive) && foodRefFn(Date.now() + 5100).grid.n === 0 && sp._lmAnchors.length === 0);
}

/* 9. live agar.io per mode */
{
    interface ModeCapture {
        label: string; gameMode: string; vnr: number;
        main: { border: number[] };
        pairs?: { b: Record<string, number[]>; o: Record<string, [number, number]>; p: number[][] };
    }
    const M = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', 'fullmap-modes-live.json'), 'utf8')) as { modes: ModeCapture[] };
    for (const m of M.modes) {
        const P = m.pairs;
        if (!P || P.p.length < 20) { check('live ' + m.label + ': 20 or more pellet pairs', false, P ? P.p.length : 0); continue; }
        const LM = mainOf(P.b[0] || m.main.border), ctx = load(LM), conns: Record<string, SpectInstance> = {};
        for (const n in P.b) if (+n) { conns[n] = unitB(ctx, P.b[n], { number: +n }); conns[n].setOrientation(P.o[n][0], P.o[n][1]); }
        const worldPt = (n: number, x: number, y: number): [number, number] => (+n ? [conns[n].rawToWorldX(x), conns[n].rawToWorldY(y)] : [(x - LM._lmBorderCX!) * LM._lmBorderKX!, (y - LM._lmBorderCY!) * LM._lmBorderKY!]);
        const d = P.p.map((p) => { const a = worldPt(p[0], p[1], p[2]), b = worldPt(p[4], p[5], p[6]); return Math.hypot(a[0] - b[0], a[1] - b[1]); }).sort((a, b) => a - b);
        const med = d[d.length >> 1], p95 = d[Math.floor(d.length * 0.95)], in2 = d.filter((v) => v <= 2).length / d.length;
        const ws = Object.values(P.b).map((b) => Number((b[2] - b[0]).toFixed(0)));
        check('live ' + m.label + ' (' + m.gameMode + ', vnr ' + m.vnr + ', ' + d.length + ' pairs, widths ' + Math.min(...ws) + '..' + Math.max(...ws) + '): median ' + med.toFixed(2) + ' <= 1.5, p95 ' + p95.toFixed(2) + ' <= 2.5, ' + (100 * in2).toFixed(1) + ' % within 2',
            med <= 1.5 && p95 <= 2.5 && in2 >= 0.97);
    }
}

/* 10. ClearAll (opcode 18) and the later borders */
{
    const LM = mainClient(-7100, -7000, 14142.1356, 14142.1356), ctx = load(LM);
    ctx.window.buffer = { Buffer };
    ctx.window.lmCellIdx = { filter: (a, _k, f) => a.filter(f), remove() { return false; } };
    const sp = unitB(ctx, [-5755.624, -6626.416, 8418.153, 7540.138], { number: 3 });
    sp.setOrientation(-1, 1);
    const xf = () => JSON.stringify([sp.mapOffsetX, sp.mapOffsetY, sp._lmKX, sp._lmKY, sp.fixX, sp.fixY, sp.fix3x, sp.fix3y, sp.mapOffsetFixed]);
    const before = xf(), pt = [sp.rawToWorldX(1234), sp.rawToWorldY(-2345)];
    const border = (l: number, t: number, r: number, b: number) => { const v = new DataView(new ArrayBuffer(33)); v.setUint8(0, 64); [l, t, r, b].forEach((x, i) => v.setFloat64(1 + 8 * i, x, true)); return v; };
    let err: string | null = null;
    try {
        sp.handleMessage(new DataView(new Uint8Array([18]).buffer));
        sp.handleMessage(border(-1200, -800, 3050, 1760));
        sp.handleMessage(border(-7000, -7100, 7189, 7002));
    } catch (e: unknown) { err = (e as { message?: string }).message || ''; }
    check('ClearAll, a view rect and another full border: the transform is unchanged (k ' + sp._lmKX.toFixed(6) + ', ' + sp._lmKY.toFixed(6) + ')',
        !err && xf() === before && sp.rawToWorldX(1234) === pt[0] && sp.rawToWorldY(-2345) === pt[1], err || xf());
    sp.connectionGeneration++;
    sp.resetConnectionState();
    sp.handleMessage(border(-7000, -7100, 7189, 7002));
    check('a new socket takes its own border (k ' + sp._lmKX.toFixed(6) + ')', sp.mapOffsetFixed && near(sp._lmKX, W / 14189) && near(sp.mapOffsetX, -94.5));
}

/* 11. "Keep moving" (sendCursor) */
{
    const LM = mainClient(-7071.0678, -7071.0678), ctx = load(LM);
    let tick: (() => void) | null = null;
    ctx.setInterval = (fn: () => void) => { tick = fn; return 1; };
    ctx.window.multiboxPlayerEnabled = 0;
    const sp = unitB(ctx, [-7000, -7100, 7142.1356, 7042.1356], { number: 1, player: true });
    sp.setOrientation(1, 1);
    const sent: Array<[number, number]> = [];
    sp.sendPosition = (x: number, y: number) => { sent.push([x, y]); return true; };
    sp.active = true; sp._lmLife = 1;
    sp._lmOwn = [{ x: LM.worldX(1000), y: LM.worldY(0), size: 100, targetSize: 100, _lmGen: sp.connectionGeneration }];
    sp.calculatePlayerMassAndPosition();
    ctx.window.multiboxPlayerEnabled = 1; LM.cursorX = sp.playerX + 500; LM.cursorY = sp.playerY + 300;
    sp.sendCursor(); tick!();
    ctx.window.multiboxPlayerEnabled = 0; ctx.defaultmapsettings.mbInactive = 'move';
    const dir = (): string => {
        sent.length = 0; tick!();
        if (!sent.length) return 'nothing sent';
        return [sp.rawToWorldX(sent[0][0]) - sp.rawToWorldX(sp.convertX(sp.playerX)), sp.rawToWorldY(sent[0][1]) - sp.rawToWorldY(sp.convertY(sp.playerY))].map((v) => Math.round(v)).join(',');
    };
    const a = dir();
    const deadAt = [sp.playerX, sp.playerY];
    sp.connectionGeneration++; sp.resetConnectionState(); sp.setMapOffset(-7100, -7000, 7042.1356, 7142.1356); sp.setOrientation(-1, 1);
    sp.active = true; sp._lmLife = 2;
    sp.sendCursor();
    const early = dir();
    sp._lmOwn = [{ x: LM.worldX(2000), y: LM.worldY(-1500), size: 100, targetSize: 100, _lmGen: sp.connectionGeneration }];
    sp.calculatePlayerMassAndPosition();
    const b = dir();
    check('Keep moving: the unit runs toward where the cursor was (world +500, +300)', a === '500,300', a);
    check('Keep moving after a background respawn, before its first world update: nothing is sent (it ran from the place the last life ended, ' +
        deadAt.map(Math.round).join(',') + ')', early === 'nothing sent', early);
    check('Keep moving after a background reconnect on a mirrored socket: the same world direction from the new centre (ran the opposite way)',
        b === '500,300' && near(sp.rawToWorldX(sent[0][0]), 2500, 1) && near(sp.rawToWorldY(sent[0][1]), -1200, 1), b + ' ' + sent[0]);
    const fresh = unitB(ctx, [-7000, -7100, 7142.1356, 7042.1356], { number: 2, player: true });
    fresh.setOrientation(1, 1);
    const fs2: Array<[number, number]> = [];
    fresh.sendPosition = (x: number, y: number) => { fs2.push([x, y]); return true; };
    fresh.active = true; fresh._lmLife = 1;
    fresh._lmOwn = [{ x: LM.worldX(-300), y: LM.worldY(400), size: 100, targetSize: 100, _lmGen: fresh.connectionGeneration }];
    fresh.calculatePlayerMassAndPosition();
    fresh.sendCursor(); tick!();
    check('Keep moving, a unit never controlled (no offset yet): holds at its centre (no NaN / 0,0 target)',
        fs2.length === 1 && fs2[0].every(Number.isFinite) && fs2[0][0] === fresh.convertX(fresh.playerX) && fs2[0][1] === fresh.convertY(fresh.playerY), JSON.stringify(fs2));
}

/* 12. a new orientation or offset (_lmReproject) */
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const sp = unit(ctx, 4321.5, -987.25, { number: 2 });
    sp.time = Date.now();
    sp.updateCells(packet([{ id: 91, x: 4000, y: -500, size: 80 }]), 0);
    const cell = LM.indexedCells[91 + 2 * STEP];
    cell._lmVX = -0.5; cell._lmVY = 0.25;
    loadEase(ctx); LM.time = sp.time;
    const source = { ...cell, x: cell.x + 12, y: cell.y - 7, size: cell.size + 3 };
    ctx.lmMbHandoff(source, cell);
    const E = ctx._lmMbEase, e = E.at[0];
    check('#95 real handoff captured position and size gaps', E.n === 1 && near(e.x, 12) && near(e.y, -7) && near(e.s, 3));
    const other = { ...cell, id: 999, spectator: 0, _lmSrc: 0, _lmGen: 1, x: 0, y: 0, startX: 0, startY: 0, targetX: 0, targetY: 0 };
    ctx.lmMbHandoff({ ...other, x: 5, y: 4 }, other);
    sp.setOrientation(-1, 1);
    check('#95 source mirror transforms only its easing vector', near(e.x, -12) && near(e.y, -7) && near(e.s, 3) && near(E.at[1].x, 5) && near(E.at[1].y, 4));
    const rem = e.w / 2; cell.x = cell.targetX; cell.y = cell.targetY; cell.size = cell.targetSize!;
    E.on(e.t + rem);
    check('#95 next eased frame lands in mirrored place', near(cell.x, cell.targetX - 6) && near(cell.y, cell.targetY - 3.5) && near(cell.size, cell.targetSize! + 1.5));
    const v1 = [cell._lmVX!, cell._lmVY!];
    sp.setOrientation(-1, -1);
    const v2 = [cell._lmVX!, cell._lmVY!];
    check('#95 second axis mirror turns remaining offset', near(e.x, -12) && near(e.y, 7));
    sp._lmApplyTransform(-1, -1, 2.5, 3);
    check('#95 translation preserves relative offset and timing', near(e.x, -12) && near(e.y, 7) && near(e.s, 3) && near(e.w, rem * 2));
    const v3 = [cell._lmVX!, cell._lmVY!];
    check('mirror in x: velocity x turned round, y kept', near(v1[0], 0.5) && near(v1[1], 0.25), v1.join());
    check('mirror in y as well: velocity y turned round', near(v2[0], 0.5) && near(v2[1], -0.25), v2.join());
    check('offset only (d): velocity unchanged', near(v3[0], 0.5) && near(v3[1], -0.25), v3.join());
}

/* 11. Calibration evidence */
{
    const food = (p: number[], size?: number) => ({ x: p[0], y: p[1], _lmRawX: p[0], _lmRawY: p[1], size: size || 10, targetSize: size || 10 });
    const T = () => Date.now() + 100000;
    {
        interface AnchorGrid { n: number; ent: number[]; x: number[] }
        const ctx = load(mainClient(-W / 2, -W / 2));
        const put = vm.runInContext('lmAnchorPut', ctx) as (g: AnchorGrid, x: number, y: number, sz: number, s: number, a?: unknown, b?: unknown, c?: unknown) => void;
        const res = vm.runInContext('lmAnchorResiduals', ctx) as (g: AnchorGrid, obs: Array<{ x: number; y: number; size: number }>, r: number, t: number, d?: boolean) => number[][];
        const G = vm.runInContext('lmAnchorGrid', ctx) as () => AnchorGrid;
        let g = G(); put(g, 0, 0, 10, 1); put(g, 1, 0, 10, 2);
        const r1 = res(g, [{ x: 0, y: 0, size: 10 }, { x: 1, y: 0, size: 10 }], 24, 3);
        check('11a one pellet, 2 copies, 2 observations: at most one match (got ' + r1.length + ')', r1.length <= 1, JSON.stringify(r1));
        g = G(); put(g, 0, 0, 10, 0); put(g, 2.5, 1.5, 10, 1);
        const r2 = res(g, [{ x: 1, y: 1, size: 10 }], 24, 3);
        check('11a copies 2.5 / 1.5 apart (2 x the live per-axis max): one pellet, matched', r2.length === 1, r2.length);
        g = G(); put(g, 0, 0, 10, 1); put(g, 3, 0, 10, 1);
        check('11a two pellets of one connection 3 apart stay two (observation ambiguous)', res(g, [{ x: 0, y: 0, size: 10 }], 24, 3).length === 0);
        const ord = [[{ x: 20, y: 0, size: 10 }, { x: 0, y: 0, size: 10 }], [{ x: 0, y: 0, size: 10 }, { x: 20, y: 0, size: 10 }]].map((o) => {
            const gg = G(); put(gg, 0, 0, 10, 0); return res(gg, o, 24, 3).map((r) => r[0] + ',' + r[1]).join(';');
        });
        check('11a two observations in reach of one pellet: the same result in both orders, no 20-unit residual', ord[0] === ord[1] && ord[0].indexOf('-20') < 0, ord.join(' | '));
        g = G();
        const many = Array.from({ length: 3000 }, (_, i) => ({ x: -7000 + (i % 60) * 233 + 0.5, y: -7000 + Math.floor(i / 60) * 280 + 0.5, size: 10 }));
        many.forEach((p) => put(g, p.x + 1, p.y - 1, 10, 0));
        const rm = res(g, many, 24, 3);
        check('11a 3000 pellets: every observation matched once, residual (1, -1)', g.n === 3000 && rm.length === 3000 && rm.every((r, i) => r[0] === 1 && r[1] === -1 && r[2] === i), g.n + ' / ' + rm.length);
        g = G();
        for (let s = 0; s <= 5; s++) put(g, 100 + 3 * s, 100, 10, s, null, s ? { foodCalibrated: true } : null, s ? null : { removed: false });
        let span = 0;
        for (let i = 0; i < 6; i++) if (g.ent[i] === g.ent[0]) span = Math.max(span, g.x[i] - 100);
        check('11a copies on 6 connections 3 apart each: an entity at most LM_ANCHOR_COPY wide (was 15 by chaining)', span <= 4, 'span ' + span);
        g = G();
        put(g, 100, 100, 10, 0, null, null, { removed: false });
        put(g, 103, 100, 10, 1, null, { foodCalibrated: true }, null);
        put(g, 107, 100, 10, 2, null, { foodCalibrated: true }, null);
        const rb = res(g, [{ x: 104, y: 100, size: 10 }], 24, 6, false);
        check('11a pellet P (main 100, unit 1 103) and pellet Q (unit 2 107): an observation at 104 between them is ambiguous (was matched through one entity)', rb.length === 0, JSON.stringify(rb));
    }
    {
        const ctx = load(mainClient(-W / 2, -W / 2));
        const rob = vm.runInContext('lmRobustOffset', ctx) as (a: number[][]) => { inl: number; p95: number; p95All: number; alt: number };
        const R = (a: number[], n: number) => Array.from({ length: n }, () => [a[0], a[1], 0]);
        const a = rob(R([0, 0], 5).concat(R([23, 23], 3)));
        check('11b 5 at 0 + 3 at 23: all-match p95 reported (' + a.p95All + '), inlier p95 ' + a.p95, a.inl === 5 && a.p95All >= 23, JSON.stringify(a));
        const b = rob(R([0, 0], 8).concat(R([6, 6], 7)));
        check('11b 8 at 0 + 7 at 6: second cluster reported (alt ' + b.alt + ')', b.alt === 7, JSON.stringify(b));
    }
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const bad = unit(ctx, 0, 0, { number: 2 }); bad.setOrientation(1, 1); bad._lmApplyTransform(1, 1, 6, 6);
        const sp = unit(ctx, 0, 0, { number: 3 }); sp.setOrientation(1, 1);
        const P = (i: number) => [-3000 + i * 150, 1000 + (i % 4) * 150];
        LM.food = Array.from({ length: 7 }, (_, i) => food(P(i)));
        bad.updateCells(packet(Array.from({ length: 9 }, (_, j) => ({ id: 100 + j, x: P(7 + j)[0], y: P(7 + j)[1], size: 10, food: true }))), 0);
        sp.updateCells(packet(Array.from({ length: 16 }, (_, j) => ({ id: 300 + j, x: P(j)[0], y: P(j)[1], size: 10, food: true }))), 0);
        const t0 = T();
        for (let k = 1; k <= 3; k++) sp._lmCalibrate(t0 + k * 3100);
        check('11c 7 pellets shared with main (d 0) + 9 with an unverified-d tile (d 6): d stays 0 (fix3 ' + sp.fix3x + ', ' + sp.fix3y + ')', sp.fix3x === 0 && sp.fix3y === 0);
    }
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const tile = unit(ctx, 0, 0, { number: 2 }); tile.setOrientation(1, 1);
        tile.updateCells(packet(Array.from({ length: 20 }, (_, j) => ({ id: 100 + j, x: -3000 + j * 150, y: 1000, size: 10, food: true }))), 0);
        LM.food = [food([10, 10])];
        const FR = vm.runInContext('lmFoodReference', ctx) as (t: number) => { grid: unknown };
        const res = vm.runInContext('lmAnchorResiduals', ctx) as (g: unknown, obs: Array<{ x: number; y: number; size: number }>, r: number, t: number) => number[][];
        const inv = vm.runInContext('lmFoodRefInvalidate', ctx) as () => void;
        const t = T();
        inv();
        FR(t);
        for (let j = 0; j < 10; j++) LM.indexedCells[100 + j + 2 * STEP].removeCell!();
        LM.food[0].removed = true;
        const r = FR(t + 300);
        const m = res(r.grid, [{ x: -3000, y: 1000, size: 10 }, { x: 10, y: 10, size: 10 }, { x: -1500, y: 1000, size: 10 }], 24, 3);
        check('11d reference cached 300 ms: an eaten tile pellet and a removed main pellet match nothing, a live one does', m.length === 1 && m[0][2] === 2, JSON.stringify(m));
    }
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const sp = unit(ctx, 0, 0, { number: 3 }); sp.setOrientation(1, 1);
        const pts = Array.from({ length: 12 }, (_, i) => [-3000 + i * 150, 1000 + (i % 3) * 170]);
        LM.food = pts.map((p) => food(p));
        sp.updateCells(packet(pts.map((p, j) => ({ id: 400 + j, x: p[0], y: p[1], size: 10, food: true }))), 0);
        const pend = sp._lmCalibSnaps.length;
        sp._lmApplyTransform(1, 1, 0.9, 0.9);
        const t0 = T();
        sp._lmCalibrate(t0);
        check('11e a snap from before a transform change is not paired with one after it (pending ' + pend + ')', pend === 1 && !sp.foodCalibrated, [sp.foodCalibrated, JSON.stringify(sp._lmCalibSnaps)].join(' '));
        sp._lmCalibrate(t0 + 3100);
        check('11e two snaps of the new transform: d verified from them alone (fix3 ' + sp.fix3x + ', residual within the 1-unit rule)', sp.foodCalibrated && Math.abs(sp.fix3x) <= 1 && Math.abs(sp.fix3y) <= 1);
        sp._lmOriVote(1, 'test');
        check('11e contrary vote: CONFLICTED and d no longer verified', sp._lmOri === 'CONFLICTED' && !sp.foodCalibrated);
    }
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const sp = unit(ctx, 0, 0, { number: 3 }); sp.setOrientation(1, 1);
        const old = Array.from({ length: 256 }, (_, i) => [-6000 + (i % 32) * 150, -6000 + Math.floor(i / 32) * 150]);
        LM.food = old.map((p) => food(p));
        sp.updateCells(packet(Array.from({ length: 128 }, (_, j) => ({ id: 2000 + j, x: 3000 + (j % 16) * 150, y: 3000 + Math.floor(j / 16) * 150, size: 10, food: true }))), 0);
        sp.updateCells(packet(old.map((p, j) => ({ id: 1000 + j, x: p[0], y: p[1], size: 10, food: true }))), 0);
        sp.updateCells(packet(Array.from({ length: 128 }, (_, j) => ({ id: 3000 + j, x: 4000 + (j % 16) * 150, y: -3000 + Math.floor(j / 16) * 150, size: 10, food: true }))), 0);
        const t0 = T();
        for (let k = 1; k <= 6; k++) sp._lmCalibrate(t0 + k * 3100);
        check('11f shared pellets older than the newest 128: d verified within 6 checks', sp.foodCalibrated, sp._lmCalibSnaps.length);
    }
    {
        interface FoodCapture {
            conns: Array<{ n: number; minX: number; minY: number; maxX: number; maxY: number; o: [number, number]; food: Array<[number, number, number]> }>;
        }
        const L = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', 'fullmap-food-live.json'), 'utf8')) as FoodCapture;
        const m = L.conns.find((c) => c.n === 0)!, tiles = L.conns.filter((c) => c.n > 0);
        const LM = mainClient(m.minX, m.minY, m.maxX - m.minX, m.maxY - m.minY), ctx = load(LM);
        LM.food = m.food.map((p) => ({ x: p[0], y: p[1], targetX: p[0], targetY: p[1], _lmRawX: p[0], _lmRawY: p[1], size: p[2], targetSize: p[2] }));
        const sps = tiles.map((c) => { const sp = unitB(ctx, [c.minX, c.minY, c.maxX, c.maxY], { number: c.n }); sp.setOrientation(c.o[0], c.o[1]); return sp; });
        const t0 = T(), at = sps.map(() => -1);
        for (let sec = 0; sec <= 8; sec++) {
            if (sec < 4) tiles.forEach((c, i) => { const q = Math.ceil(c.food.length / 4); sps[i].updateCells(packet(c.food.slice(sec * q, (sec + 1) * q).map((p, j) => ({ id: 10 + sec * q + j, x: p[0], y: p[1], size: p[2], food: true }))), 0); });
            sps.forEach((sp, i) => { sp._lmCalibrate(t0 + sec * 1000); if (sp.foodCalibrated && at[i] < 0) at[i] = sec; });
        }
        check('11g live fixture: the 3 tiles verify d within 8 simulated s (at ' + at.join(', ') + ' s), d 0',
            at.every((s) => s >= 0) && sps.every((sp) => sp.fix3x === 0 && sp.fix3y === 0), at.join(','));
    }
    {
        let seed = 7932; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
        const h = W / 2, pel = Array.from({ length: 6000 }, () => [-h + rnd() * W, -h + rnd() * W, 10 + Math.floor(rnd() * 3)]);
        const mw = W + (rnd() - 0.5) * 80, mh = W + (rnd() - 0.5) * 80, mcx = (rnd() - 0.5) * 6000, mcy = (rnd() - 0.5) * 6000;
        const LM = mainClient(mcx - mw / 2, mcy - mh / 2, mw, mh), ctx = load(LM);
        const inV = (p: number[], r: number[]) => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3];
        const mv = [-h + 2200 - 2125, -h + 1400 - 1280, -h + 2200 + 2125, -h + 1400 + 1280];
        LM.food = pel.filter((p) => inV(p, mv)).map((p) => {
            const rx = Math.round(LM._lmBorderCX! + p[0] / LM._lmBorderKX!), ry = Math.round(LM._lmBorderCY! + p[1] / LM._lmBorderKY!);
            return { x: rx, y: ry, targetX: rx, targetY: ry, _lmRawX: rx, _lmRawY: ry, size: p[2], targetSize: p[2] };
        });
        const tiles: Array<{ sp: SpectInstance; mine: number[][]; at: number }> = [], tw = W / 3, th = W / 5;
        for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
            const w = W + (rnd() - 0.5) * 100, hh = W + (rnd() - 0.5) * 100, cx = (rnd() - 0.5) * 8000, cy = (rnd() - 0.5) * 8000, o: [number, number] = [rnd() < 0.5 ? -1 : 1, rnd() < 0.5 ? -1 : 1];
            const sp = unitB(ctx, [cx - w / 2, cy - hh / 2, cx + w / 2, cy + hh / 2], { number: tiles.length + 1 });
            sp.setOrientation(o[0], o[1]);
            const view = [-h + c * tw - 100, -h + r * th - 100, -h + (c + 1) * tw + 100, -h + (r + 1) * th + 100];
            tiles.push({ sp, mine: pel.filter((p) => inV(p, view)).map((p) => [Math.round(cx + o[0] * p[0] * w / W), Math.round(cy + o[1] * p[1] * hh / W), p[2]]), at: -1 });
        }
        for (const t of tiles) t.sp.updateCells(packet(t.mine.map((p, i) => ({ id: 10 + i, x: p[0], y: p[1], size: p[2], food: true }))), 0);
        const t0 = T();
        for (let sec = 0; sec <= 10; sec++) for (const t of tiles) { t.sp._lmCalibrate(t0 + sec * 1000); if (t.sp.foodCalibrated && t.at < 0) t.at = sec; }
        const done = tiles.filter((t) => t.at >= 0).length;
        check('11h 3 x 5 tiles, main view in a corner: ' + done + ' / 15 verify d within 10 simulated s (latest ' + Math.max(...tiles.map((t) => t.at)) + ' s), d 0',
            done === 15 && tiles.every((t) => t.sp.fix3x === 0 && t.sp.fix3y === 0), tiles.map((t) => t.at).join(','));
        const evs: Array<[number, typeof tiles[number]]> = [];
        for (let k = 0; k * 40 < 46000; k++) tiles.forEach((t, i) => evs.push([11000 + k * 40 + ((i * 37) % 40), t]));
        evs.sort((x, y) => x[0] - y[0]);
        const runs: Array<[number, number]> = [];
        for (const [dt, t] of evs) { const a0 = t.sp._lmCalibAt; t.sp._lmCalibrate(t0 + dt); if (t.sp._lmCalibAt !== a0) runs.push([dt, t.sp.number]); }
        const late = runs.filter((r) => r[0] >= 16000).sort((x, y) => x[0] - y[0]);
        let close = 0, gapMax = 0, spread = 0;
        for (let i = 1; i < late.length; i++) if (late[i][0] - late[i - 1][0] < 34) close++;
        for (const t of tiles) {
            const mine = late.filter((r) => r[1] === t.sp.number).map((r) => r[0]);
            for (let i = 1; i < mine.length; i++) gapMax = Math.max(gapMax, mine[i] - mine[i - 1]);
        }
        const byRound = new Map<number, [number, number]>();
        for (const r of late) { const k = Math.floor((r[0] - late[0][0] + 500) / 15000); const e = byRound.get(k) || [Infinity, -Infinity]; e[0] = Math.min(e[0], r[0]); e[1] = Math.max(e[1], r[0]); byRound.set(k, e); }
        for (const e of byRound.values()) spread = Math.max(spread, e[1] - e[0]);
        check('11h then the 15 s watch: no two tiles\' checks within two frames (' + close + ' close of ' + late.length + '), each tile every 15 s (longest gap ' + gapMax + ' ms), a round within 1 s (' + spread + ' ms)',
            late.length >= 30 && close === 0 && gapMax > 0 && gapMax <= 15040 && spread < 1000);
    }
    {
        const LM = mainClient(-W / 2, -W / 2), ctx = load(LM);
        const bad = unit(ctx, 0, 0, { number: 2 }); bad.setOrientation(1, 1); bad._lmApplyTransform(1, 1, 6, 6);
        const sp = unit(ctx, 0, 0, { number: 3 }); sp.setOrientation(1, 1);
        const P = (i: number) => [-3000 + (i % 10) * 150, 1000 + Math.floor(i / 10) * 150];
        LM.food = Array.from({ length: 20 }, (_, i) => food([4000 + i * 150, -4000]));
        bad.updateCells(packet(Array.from({ length: 40 }, (_, j) => ({ id: 100 + j, x: P(j)[0], y: P(j)[1], size: 10, food: true }))), 0);
        sp.updateCells(packet(Array.from({ length: 40 }, (_, j) => ({ id: 300 + j, x: P(j)[0], y: P(j)[1], size: 10, food: true }))), 0);
        const t0 = T();
        for (let k = 1; k <= 4; k++) sp._lmCalibrate(t0 + k * 3100);
        check('11i a wrong-d neighbour (40 shared pellets) neither verifies nor moves d (fix3 ' + sp.fix3x + ', ' + sp.fix3y + ')', !sp.foodCalibrated && sp.fix3x === 0 && sp.fix3y === 0);
    }
}

/* 12. border check and camera */
{
    const core = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
    const cut = (text: string, start: string) => { const i = text.indexOf(start); if (i < 0) return null; let d = 0; for (let k = text.indexOf('{', i); k < text.length; k++) { if (text[k] === '{') d++; else if (text[k] === '}' && !--d) return text.slice(i, k + 1); } return null; };
    const bare = (ctx: SpectVmContext, n: number, extra?: Partial<SpectInstance>) => {
        const sp = Object.create(ctx.window.Spect.prototype) as SpectInstance;
        Object.assign(sp, { number: n, player: false, integrity: true, connectionGeneration: 1, staticX: null, staticY: null }, extra || {});
        sp.resetConnectionState(); ctx.window.spects.push(sp); return sp;
    };
    const op17 = (x: number, y: number, sc: number) => { const v = new DataView(new ArrayBuffer(13)); v.setUint8(0, 17); v.setFloat32(1, x, true); v.setFloat32(5, y, true); v.setFloat32(9, sc, true); return v; };
    {
        const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
        const sp = bare(ctx, 4);
        sp.setMapOffset(100 + W / 2, 200 + W / 2, 100 - W / 2, 200 - W / 2);
        check('a reversed border (min > max) is not taken', !sp.mapOffsetFixed);
        sp.setMapOffset(NaN, 0, W, W); sp.setMapOffset(0, -Infinity, W, W); sp.setMapOffset(0, 0, 0.5, W);
        check('a NaN, infinite or empty border is not taken', !sp.mapOffsetFixed);
        sp.setMapOffset(100 - W / 2, 200 - W / 2, 100 + W / 2, 200 + W / 2);
        check('the ordered full border is taken', sp.mapOffsetFixed && sp.mapMinX < sp.mapMaxX && near(sp.mapOffsetX, -100));
        const c = bare(ctx, 5);
        c.handleMessage(op17(3100, -1300, 0.4));
        c.setMapOffset(100 - W / 2, 200 - W / 2, 100 + W / 2, 200 + W / 2);
        const v = c._lmServerViewWorld();
        check('camera before the border: kept (not the map centre), the view around it', c.viewX === 3100 && c.viewY === -1300 && v && near((v[0] + v[2]) / 2, c.rawToWorldX(3100), 1e-3),
            [c.viewX, c.viewY, v && (v[0] + v[2]) / 2]);
        c.staticX = 0; c.staticY = 0;
        check('  ... so a tile at the map centre is not "arrived" 3354 units away', !c._lmTileArrived());
        const n = bare(ctx, 6);
        n.setMapOffset(100 - W / 2, 200 - W / 2, 100 + W / 2, 200 + W / 2);
        check('no camera yet: the map centre is the start', n.viewX === 100 && n.viewY === 200);
    }
    {
        const LM = mainClient(-7324.6, -6192.66, 14189.596, 14102.0957);
        const real = {
            _lmBorderCX: LM._lmBorderCX, _lmBorderCY: LM._lmBorderCY, _lmBorderKX: LM._lmBorderKX, _lmBorderKY: LM._lmBorderKY, mapOffsetX: LM.mapOffsetX, mapOffsetY: LM.mapOffsetY,
            mapMinX: LM.mapMinX, mapMaxX: LM.mapMaxX, mapMinY: LM.mapMinY, mapMaxY: LM.mapMaxY, mapOffsetFixed: true
        };
        Object.assign(LM, { _lmBorderCX: null, _lmBorderCY: null, _lmBorderKX: null, _lmBorderKY: null, mapOffsetX: -7071, mapOffsetY: -7071, mapMinX: 0, mapMinY: 0, mapMaxX: 14142, mapMaxY: 14142, mapOffsetFixed: false });
        const ctx = load(LM);
        const sp = unitB(ctx, [-7508.71, -6418.95, 6589.78, 7677.44], { number: 1, player: true });
        check('unit border before the main one: kept pending, the unit frame not fixed yet', !sp.mapOffsetFixed && !!sp._lmPendingBorder);
        sp.time = Date.now();
        sp.updateCells(packet([{ id: 1, x: 1000, y: 2000, size: 10, food: true }, { id: 2, x: -500, y: 300, size: 80 }]), 0);
        const food = LM.indexedCells[1 + STEP], body = LM.indexedCells[2 + STEP];
        Object.assign(LM, real);
        ctx.$ = () => ({ val: () => '', show() { return this; }, hide() { return this; } });
        const m = vm.runInContext('({' + cut(core, '        addSpect() {') + ', ' + cut(core, '        _lmSpecEligible() {') + '})', ctx) as { addSpect(): void; _lmSpecEligible(): boolean };
        LM._lmSpecEligible = m._lmSpecEligible;
        m.addSpect.call(LM);
        check('main border fixed: the pending unit border is applied', sp.mapOffsetFixed && !sp._lmPendingBorder);
        check('  ... the pellet and the cell that came before it are where the unit frame puts them', !!food && !!body && near(food.targetX, sp.getX(1000), 1e-6) && near(food.targetY, sp.getY(2000), 1e-6) &&
            near(body.targetX, sp.getX(-500), 1e-6), food && [food.targetX - sp.getX(1000), food.targetY - sp.getY(2000)].map((x) => x.toFixed(1)).join());
    }
    {
        const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM);
        const cx = 812.5, cy = -433.25;
        const t = bare(ctx, 7, { staticX: -4714, staticY: 5656.8 });
        t.setMapOffset(cx - W / 2, cy - W / 2, cx + W / 2, cy + W / 2);
        check('Full Map tile, orientation PROVISIONAL: no target yet (it went to the unmirrored guess)', t._lmOri === 'PROVISIONAL' && t._lmTileRaw() === null && t._lmTileRaw(t._lmOffsetFixedAt + 4900) === null);
        const late = t._lmTileRaw(t._lmOffsetFixedAt + 5000);
        check('  ... 5 s after the border without a verdict: the guess is sent (food-only verification needs a view)', !!late && near(late[0], Math.round(cx - 4714), 1));
        t.setOrientation(-1, 1);
        const raw = t._lmTileRaw();
        check('  ... VERIFIED mirrored on x: the mirrored raw target', !!raw && raw[0] === Math.round(t.worldToRawX(-4714)) && near(raw[0], cx + 4714, 1) && near(raw[1], cy + 5656.8, 1), raw);
    }
}

/* EL dynamic map */
{
    const LM = mainClient(-8000, -8000, 16000, 16000), ctx = load(LM);
    Object.assign(LM, { isLegendWorld: true, serverType: 'expandingland', integrity: false, mapOffsetFixed: false, _lmBorderCX: null, _lmBorderCY: null, _lmBorderKX: null, _lmBorderKY: null, mapOffsetX: 8000, mapOffsetY: 8000 });
    const sp = Object.create(ctx.window.Spect.prototype) as SpectInstance;
    Object.assign(sp, { number: 1, player: true, integrity: false, connectionGeneration: 1, staticX: null, staticY: null, socket: { readyState: 1, OPEN: 1 } });
    sp.resetConnectionState(); sp._lmServerType = 'expandingland'; sp.connectionOpened = true;
    let spawns = 0, moves = 0; sp._lmSpawn = () => { sp._lmSpawnGen = sp.connectionGeneration; spawns++; return true; }; sp._lmReproject = () => { moves++; };
    const border = (r: number) => { const v = new DataView(new ArrayBuffer(33)); v.setUint8(0, 64); [-r, -r, r, r].forEach((n, i) => v.setFloat64(1 + 8 * i, n, true)); return v; };
    sp.handleMessage(border(8000));
    check('EL: border before main frame waits, no spawn', !sp.mapOffsetFixed && sp._lmPendingBorder && spawns === 0);
    LM.mapOffsetFixed = true; sp.setMapOffset(...sp._lmPendingBorder!);
    const worldPt = sp.rawToWorldX(2000); sp.viewX = 1234; sp.viewY = 5678; sp._lmCamAt = 1;
    check('EL: first border uses shared physical frame, one spawn', sp._lmSameFrame && worldPt === 2000 && spawns === 1 && moves === 1);
    Object.assign(LM, { mapMinX: -16000, mapMaxX: 16000, mapMinY: -16000, mapMaxY: 16000, mapOffsetX: 16000, mapOffsetY: 16000 });
    sp.handleMessage(border(16000));
    check('EL: expansion updates bounds without respawn, reprojection or aim drift', sp.mapSize === 32000 && sp.mapMinX === -16000 && sp.rawToWorldX(2000) === worldPt && sp.worldToRawX(worldPt) === 2000 && spawns === 1 && moves === 1 && sp.viewX === 1234 && sp.viewY === 5678);
    const smaller = border(6000); Object.assign(LM, { mapMinX: -6000, mapMaxX: 6000, mapMinY: -6000, mapMaxY: 6000, mapOffsetX: 6000, mapOffsetY: 6000 });
    const inner = Buffer.concat([Buffer.from([9, 9, 9]), Buffer.from(smaller.buffer)]).subarray(3);
    sp.decompressMessage = () => inner;
    check('EL: decompressed border dispatch accepts a sliced buffer', sp.handleSubmessage(new DataView(new ArrayBuffer(1))) === true);
    check('EL: contraction retains physical aim and updates bounds', sp.mapSize === 12000 && sp.getX(2000) === 2000 && sp.convertX(2000) === 2000 && spawns === 1 && moves === 1);
    LM.vnr = 2;
    check('EL: rotated cursor round trip after resize', sp.getX(2000) === -2000 && sp.convertX(-2000) === 2000 && sp.getY(3000) === -3000 && sp.convertY(-3000) === 3000);
    const bad = border(1000); bad.setFloat64(1, NaN, true); sp.handleMessage(bad);
    check('EL: invalid border does not change last valid bounds', sp.mapSize === 12000 && sp.viewMinX === -6000);
    sp.resetConnectionState();
    check('EL: reconnect discards cached border and protocol', !sp.mapOffsetFixed && sp.viewMinX === undefined && sp._lmServerType === null);
}

/* 13. Rotate Map flips while a connection reconnects */
{
    const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM);
    const flip = (vnr: number): void => {
        const o = LM.vector[LM.vnr], m = LM.vector[vnr];
        for (const id in LM.indexedCells) {
            const c = LM.indexedCells[id];
            if (!o[0] !== !m[0]) { c.x = LM.translateX(c.x); c.targetX = LM.translateX(c.targetX); }
            if (!o[1] !== !m[1]) { c.y = LM.translateY(c.y); c.targetY = LM.translateY(c.targetY); }
        }
        LM.vnr = vnr;
    };
    const cx = 4321.5, cy = -987.25, wx = -2500, wy = 1800;
    const sp = unit(ctx, cx, cy, { number: 2 });
    sp.setOrientation(1, 1);
    sp.time = Date.now();
    sp.updateCells(packet([{ id: 41, x: Math.round(cx + wx), y: Math.round(cy + wy), size: 80 }]), 0);
    const old = LM.indexedCells[41 + 2 * STEP];
    const placedOld = !!old && near(old.targetX, LM.worldX(wx), 1) && near(old.targetY, LM.worldY(wy), 1);
    sp.connectionGeneration++;
    sp.resetConnectionState();
    flip(1);
    const getXDown = sp.getX(1234) === 1234;
    const ncx = -1500.25, ncy = 2200.75, raw: [number, number] = [Math.round(ncx - wx), Math.round(ncy + wy)];
    sp.setMapOffset(ncx - W / 2, ncy - W / 2, ncx + W / 2, ncy + W / 2);
    sp.setOrientation(-1, 1);
    sp.time = Date.now();
    sp.updateCells(packet([{ id: 41, x: raw[0], y: raw[1], size: 80 }]), 0);
    const nc = LM.indexedCells[41 + 2 * STEP];
    const want = (): [number, number] => [LM.vector[LM.vnr][0] ? LM.translateX(LM.worldX(wx)) : LM.worldX(wx), LM.worldY(wy)];
    let w = want();
    check('Rotate Map flip during a reconnect: the old socket\'s cell was right, the dropped connection draws nothing as placed (no border)', placedOld && getXDown);
    check('  ... the new socket\'s cell lands where the main client has the point under the new flip, and sends the same raw',
        !!nc && nc._lmGen === sp.connectionGeneration && near(nc.targetX, w[0], 1) && near(nc.targetY, w[1], 1) && sp.convertX(nc.targetX) === raw[0] && sp.convertY(nc.targetY) === raw[1],
        nc && [nc.targetX, nc.targetY, w, sp.convertX(nc.targetX), raw[0]].join());
    flip(0);
    check('  ... the flip back: at the unflipped placement from its raw exactly, the same raw', near(nc.targetX, sp.getX(raw[0]), 1e-6) && near(nc.targetY, sp.getY(raw[1]), 1e-6) &&
        near(nc.targetX, LM.worldX(wx), 1) && sp.convertX(nc.targetX) === raw[0], [nc.targetX, sp.getX(raw[0])].join());
    sp.connectionGeneration++;
    sp.resetConnectionState();
    flip(1);
    sp.setMapOffset(cx - W / 2, cy - W / 2, cx + W / 2, cy + W / 2);
    sp.setOrientation(1, 1);
    flip(0);
    flip(1);
    sp.time = Date.now();
    sp.updateCells(packet([{ id: 42, x: Math.round(cx + wx), y: Math.round(cy + wy), size: 80 }]), 0);
    const c2 = LM.indexedCells[42 + 2 * STEP];
    w = want();
    check('  ... flips on both sides of the next border: the next socket\'s cell lands right too', !!c2 && near(c2.targetX, w[0], 1) && near(c2.targetY, w[1], 1) && sp.convertX(c2.targetX) === Math.round(cx + wx),
        c2 && [c2.targetX, w[0]].join());
    LM.vnr = 0;
}

/* 14. Rotate Map with units and tiles open */
{
    const core = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
    const cut = (start: string) => { const i = core.indexOf(start); if (i < 0) throw new Error('not found in ogario.v4.js: ' + start); let d = 0; for (let k = core.indexOf('{', i); k < core.length; k++) { if (core[k] === '{') d++; else if (core[k] === '}' && !--d) return core.slice(i, k + 1); } return null; };
    const flipperOf = (ctx: SpectVmContext) => vm.runInContext('({ deathLocations: [],\n' + ['        _getRotationMatrix(vnr) {', '        _resetRotationVectorTable() {', '        _applyAbsoluteVnr(newVnr) {',
        '        _retranslateAllOnFlip('].map(cut).join(',\n') + '\n})', ctx) as { _applyAbsoluteVnr(vnr: number): void };
    const bare = (ctx: SpectVmContext, n: number, extra?: Partial<SpectInstance>) => {
        const sp = Object.create(ctx.window.Spect.prototype) as SpectInstance;
        Object.assign(sp, { number: n, player: false, integrity: true, connectionGeneration: 1, staticX: null, staticY: null }, extra || {});
        sp.resetConnectionState(); ctx.window.spects.push(sp); return sp;
    };
    const W2 = W / 2;
    {
        const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM), F = flipperOf(ctx);
        const c2: [number, number] = [4321.5, -987.25], c3: [number, number] = [-1500.25, 2200.75];
        const u2 = bare(ctx, 2, { player: true });
        u2.setMapOffset(c2[0] - W2, c2[1] - W2, c2[0] + W2, c2[1] + W2);
        u2.setOrientation(-1, 1);
        const u3 = bare(ctx, 3, { player: true });
        u3.setMapOffset(c3[0] - W2, c3[1] - W2, c3[0] + W2, c3[1] + W2);
        u3.setOrientation(1, 1);
        u2.time = u3.time = Date.now();
        u2.updateCells(packet([{ id: 21, x: Math.round(c2[0] + 2500), y: Math.round(c2[1] + 1800), size: 80 }]), 0);
        u3.updateCells(packet([{ id: 30, x: Math.round(c3[0] - 700), y: Math.round(c3[1] + 400), size: 70 }]), 0);
        const placed = LM.indexedCells[21 + 2 * STEP], fade = LM.indexedCells[30 + 3 * STEP];
        u3.connectionGeneration++;
        u3.resetConnectionState();
        u3._lmDropOtherGenerations(u3.connectionGeneration);
        const fadeX = fade.x, fadeY = fade.y;
        const raw: [number, number] = [Math.round(c3[0] + 900), Math.round(c3[1] - 1100)], rawF: [number, number] = [Math.round(c3[0] - 3000), Math.round(c3[1] + 2500)];
        u3.time = Date.now();
        u3.updateCells(packet([{ id: 31, x: raw[0], y: raw[1], size: 90 }, { id: 32, x: rawF[0], y: rawF[1], size: 11, food: true }]), 0);
        const early = LM.indexedCells[31 + 3 * STEP], pellet = LM.indexedCells[32 + 3 * STEP];
        const asCame = !!early && early.x === raw[0] && early.targetX === raw[0] && !!pellet && pellet.x === rawF[0];
        loadEase(ctx); LM.time = placed.updateTime;
        ctx.lmMbHandoff({ ...placed, x: placed.x + 8, y: placed.y + 5 }, placed);
        ctx.lmMbHandoff({ ...early, x: early.x + 6, y: early.y + 4 }, early);
        const E = ctx._lmMbEase, ep = E.at[0], ee = E.at[1];
        placed.x = placed.targetX; placed.y = placed.targetY; early.x = early.targetX; early.y = early.targetY;
        check('#95 Rotate Map fixture has active placed and unplaced ease records', E.n === 2 && near(ep.x, 8) && near(ep.y, 5) && near(ee.x, 6) && near(ee.y, 4));
        F._applyAbsoluteVnr(3);
        check('#95 Rotate Map transforms placed easing only', near(ep.x, 8) && near(ep.y, -5) && near(ee.x, 6) && near(ee.y, 4));
        check('Rotate Map (flip y) with a unit whose new socket has no border yet: its cells stay as they came (not drawn positions, getX the identity)',
            asCame && early.x === raw[0] && early.y === raw[1] && early.startY === raw[1] && pellet.y === rawF[1], early && [early.x, early.y, early.startY, raw].join());
        check('  ... a placed unit\'s cell moved with the map: at its placement from raw under the flip', near(placed.targetX, u2.getX(Math.round(c2[0] + 2500)), 1e-6) &&
            near(placed.y, u2.getY(Math.round(c2[1] + 1800)), 1e-6) && near(placed.y, LM.translateY(LM.worldY(1800)), 1), [placed.y, u2.getY(Math.round(c2[1] + 1800))].join());
        check('  ... the removal fade of its earlier socket (drawn) moved with the map', fade.removed && fade.x === fadeX && near(fade.y, LM.translateY(fadeY), 1e-9), [fade.y, LM.translateY(fadeY)].join());
        const fadeDrawn = [fade.x, fade.y, fade.startX, fade.startY, fade.targetX, fade.targetY].join();
        u3.setMapOffset(c3[0] - W2, c3[1] - W2, c3[0] + W2, c3[1] + W2);
        u3.setOrientation(-1, 1);
        const want = [u3.getX(raw[0]), u3.getY(raw[1])], wantF = [u3.getX(rawF[0]), u3.getY(rawF[1])];
        check('  ... then its border: the cell drawn at its placement from raw under the flip (drawn, start and target), the same raw back',
            near(early.x, want[0], 1e-6) && near(early.y, want[1], 1e-6) && near(early.startY!, want[1], 1e-6) && near(early.targetY, want[1], 1e-6) &&
            near(early.y, LM.translateY(LM.worldY(-1100)), 1) && u3.convertY(early.y) === raw[1], [early.x, early.y, early.startY, early.targetY, want].join());
        check('  ... and the removal fade of its earlier socket keeps its drawn place (not re-placed as if raw under the new border)',
            [fade.x, fade.y, fade.startX, fade.startY, fade.targetX, fade.targetY].join() === fadeDrawn, [fade.x, fade.y].join() + ' / ' + fadeDrawn);
        check('  ... and its pellet (it never moves by itself: drawn at the mirrored place for good before)', near(pellet.x, wantF[0], 1e-6) && near(pellet.y, wantF[1], 1e-6),
            [pellet.x, pellet.y, wantF].join());
        F._applyAbsoluteVnr(0);
        check('  ... the flip back: every cell at its placement from raw without the flip', near(early.y, u3.getY(raw[1]), 1e-6) && near(placed.y, u2.getY(Math.round(c2[1] + 1800)), 1e-6) &&
            near(pellet.y, u3.getY(rawF[1]), 1e-6) && near(early.y, LM.worldY(-1100), 1));
    }
    {
        const LM = mainClient(-3021.0678118654755, 5000.5), ctx = load(LM), F = flipperOf(ctx);
        const cx = 4321.5, cy = -987.25;
        const u = bare(ctx, 2, { player: true }), p = bare(ctx, 4, { player: true });
        u.setMapOffset(cx - W2, cy - W2, cx + W2, cy + W2);
        u.setOrientation(-1, 1);
        p.setMapOffset(cx - W2, cy - W2, cx + W2, cy + W2);
        u.time = p.time = Date.now();
        u.updateCells(packet([{ id: 5, x: Math.round(cx - 2000), y: Math.round(cy + 1500), size: 120 }]), 0);
        p.updateCells(packet([{ id: 6, x: Math.round(cx + 800), y: Math.round(cy - 600), size: 100 }]), 0);
        const uc = LM.indexedCells[5 + 2 * STEP], pc = LM.indexedCells[6 + 4 * STEP];
        u.calculatePlayerMassAndPosition([uc]);
        p.calculatePlayerMassAndPosition([pc]);
        const sent: Array<[number, number, number]> = [];
        u.sendPosition = p.sendPosition = function (this: SpectInstance, x: number, y: number) { sent.push([this.number, x, y]); return true; };
        LM.cursorX = uc.x + 900; LM.cursorY = uc.y - 400;
        LM.lineSplitTarget = { x: Math.round(uc.x - 3000), y: Math.round(uc.y + 2000) };
        const aim = () => { sent.length = 0; ctx.window.multiboxPlayerEnabled = 2; u._lmAimSend(); p._lmAimSend(); return JSON.stringify(sent); };
        const before = aim(), hold = [u.convertX(u.playerX), u.convertY(u.playerY)], line = [u.convertX(LM.lineSplitTarget.x), u.convertY(LM.lineSplitTarget.y)];
        F._applyAbsoluteVnr(2);
        const after = aim();
        check('Rotate Map (flip x and y) before the next frame: the controlled unit\'s cursor and the provisional unit\'s hold send the same raw as before',
            after === before && sent.length === 2 && sent[1][1] === Math.round(cx + 800), before + ' / ' + after);
        check('  ... a frozen / keep-moving unit\'s centre (convertX(playerX), every 40 ms) and a line split\'s locked target: the same raw',
            u.convertX(u.playerX) === hold[0] && u.convertY(u.playerY) === hold[1] && u.convertX(LM.lineSplitTarget.x) === line[0] && u.convertY(LM.lineSplitTarget.y) === line[1],
            [u.convertX(u.playerX), hold[0], u.convertX(LM.lineSplitTarget.x), line[0]].join());
        const px = u.playerX, py = u.playerY;
        u.calculatePlayerMassAndPosition([uc]);
        check('  ... the centre the next frame computes from the moved cells is the one the flip left', near(u.playerX, px, 1e-9) && near(u.playerY, py, 1e-9), [u.playerX, px].join());
        F._applyAbsoluteVnr(0);
        check('  ... and back: the same raw again', aim() === before);
        {
            u.active = true;
            let tu: (() => void) | null = null;
            const setI = ctx.setInterval;
            ctx.setInterval = (f: () => void) => { tu = f; return 1; };
            u.sendCursor();
            ctx.setInterval = setI;
            const one = (prep?: () => void): string => { if (prep) prep(); sent.length = 0; tu!(); return JSON.stringify(sent); };
            const everyVnr = (prep?: () => void): string[] => { const r: string[] = []; for (const v of [1, 2, 3, 0]) { F._applyAbsoluteVnr(v); r.push(one(prep)); } return r; };
            const sameAll = (r: string[], b: string): boolean => r.every((x) => x === b);
            LM.cursorX = uc.x + 900; LM.cursorY = uc.y - 400; LM.lineSplitActive = false;
            ctx.window.multiboxPlayerEnabled = 2; ctx.window.followStraight = true;
            const act = one(), actR = everyVnr();
            check('Rotate Map, controlled unit with Limit position: the same raw in every orientation', sent.length === 1 && sameAll(actR, act), act + ' / ' + actR.join(' '));
            const rest = () => { LM.cursorX = u.playerX; LM.cursorY = u.playerY; };
            const rs = one(rest), rsR = everyVnr(rest);
            check('  ... the cursor resting on the cell: the kept line direction, the same raw in every orientation (it turned to the mirrored direction)',
                rs === act && sameAll(rsR, rs), rs + ' / ' + rsR.join(' '));
            ctx.window.followStraight = false;
            ctx.window.multiboxPlayerEnabled = 0;
            const km = one(), kmR = everyVnr();
            check('  ... left alone, Keep moving: runs on along that line, the same raw in every orientation (no double inversion of the offset)',
                km === act && sameAll(kmR, km), km + ' / ' + kmR.join(' '));
            LM.pause = true;
            const ps = one(), psR = everyVnr();
            check('  ... Pause: holds at its centre (its own raw), the same raw in every orientation',
                ps === JSON.stringify([[2, u.convertX(u.playerX), u.convertY(u.playerY)]]) && sameAll(psR, ps), ps + ' / ' + psR.join(' '));
            LM.pause = false;
            check('  ... after Pause, Keep moving runs on along the same line again', one() === km);
            ctx.window.multiboxPlayerEnabled = 2; ctx.window.followStraight = true; LM.lineSplitActive = true;
            const lock = () => { LM.cursorX = LM.lineSplitTarget!.x; LM.cursorY = LM.lineSplitTarget!.y; };
            const ls = one(lock), lsR = everyVnr(lock), lsRaw = JSON.stringify([[2, u.convertX(LM.lineSplitTarget.x), u.convertY(LM.lineSplitTarget.y)]]);
            check('  ... a running line split (Limit position on): its locked target, the same raw in every orientation', ls === lsRaw && sameAll(lsR, ls), ls + ' / ' + lsR.join(' ') + ' / ' + lsRaw);
            LM.lineSplitActive = false; ctx.window.followStraight = false;
            ctx.window.multiboxPlayerEnabled = 0;
            const kl = one(), klR = everyVnr();
            check('  ... left alone after it, Keep moving runs on toward the line split target (the aim it sent), in every orientation',
                kl === ls && sameAll(klR, kl), kl + ' / ' + klR.join(' '));
            u.active = false;
        }
        ctx.window.multiboxPlayerEnabled = 0;
        const sentRaw = (): [number, number] => [LM.vector[LM.vnr][0] ? LM.translateX(LM.targetX!) : LM.targetX!, LM.vector[LM.vnr][1] ? LM.translateY(LM.targetY!) : LM.targetY!];
        LM.pause = true; LM.targeting = false; LM.targetX = uc.x - 700.5; LM.targetY = uc.y + 300.25;
        const held = sentRaw(), heldAt: Array<[number, number]> = [];
        for (const v of [1, 2, 3, 0]) { F._applyAbsoluteVnr(v); heldAt.push(sentRaw()); }
        check('Rotate Map while paused (every orientation): the hold point keeps its raw place (it ran to the mirrored place)',
            heldAt.every((r) => near(r[0], held[0], 1e-9) && near(r[1], held[1], 1e-9)), JSON.stringify(held) + ' / ' + JSON.stringify(heldAt));
        LM.pause = false; LM.targeting = true; LM.targetX = 1234; LM.targetY = -567;
        F._applyAbsoluteVnr(2);
        check('  ... a live teammate target is not flipped (it is the teammate\'s position, set again with each update)', LM.targetX === 1234 && LM.targetY === -567);
        F._applyAbsoluteVnr(0);
        LM.targeting = false;
    }
    {
        const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM), F = flipperOf(ctx);
        const S: [number, number] = [-1, 1], cx = -2500, cy = 9000, d = 3;
        const sp = bare(ctx, 4, { player: true });
        sp.setMapOffset(cx - W2, cy - W2, cx + W2, cy + W2);
        sp.setOrientation(S[0], S[1]);
        const pellets: Array<[number, number, number]> = [];
        for (let i = 0; i < 60; i++) pellets.push([-3000 + (i * 7919 % 2500), 1500 + (i * 104729 % 1500), 10 + i % 6]);
        LM.food = pellets.map((q, i) => {
            const c = {
                id: 900 + i, x: LM.worldX(q[0]), y: LM.worldY(q[1]), targetX: LM.worldX(q[0]), targetY: LM.worldY(q[1]),
                _lmRawX: LM.worldX(q[0]), _lmRawY: LM.worldY(q[1]), size: q[2], targetSize: q[2], isFood: true
            };
            LM.indexedCells[c.id] = c;
            return c;
        });
        const body: [number, number] = [Math.round(cx + S[0] * (-2000 - d)), Math.round(cy + S[1] * (2000 - d))];
        sp.updateCells(packet(pellets.map((q, i) => ({ id: 5000 + i, x: Math.round(cx + S[0] * (q[0] - d)), y: Math.round(cy + S[1] * (q[1] - d)), size: q[2], food: true }))
            .concat([{ id: 9, x: body[0], y: body[1], size: 90, food: false }])), 0);
        const cell = LM.indexedCells[9 + 4 * STEP], t0 = sp.time;
        const snaps = sp._lmCalibSnaps.length, rev = sp._lmXfRev, early = sp.foodCalibrated || sp.fix3x !== 0;
        F._applyAbsoluteVnr(1);
        const kept = !early && sp._lmCalibSnaps.length === snaps && sp._lmXfRev === rev;
        sp._lmCalibrate(t0 + 3100);
        check('food calibration across a flip: the first snap kept (raw evidence, the same transform), the second confirms it: d corrected (fix3 ' + sp.fix3x.toFixed(2) + ', ' + sp.fix3y.toFixed(2) + ')',
            snaps === 1 && kept && sp.foodCalibrated && near(sp.fix3x, d, 0.51) && near(sp.fix3y, d, 0.51), [snaps, kept, sp.foodCalibrated, sp.fix3x].join());
        check('  ... its cell reprojected onto the main copy under the flip, the same raw back',
            near(cell.targetX, LM.translateX(LM.worldX(-2000)), 1) && near(cell.x, LM.translateX(LM.worldX(-2000)), 1) && near(cell.targetY, LM.worldY(2000), 1) &&
            sp.convertX(cell.targetX) === body[0], [cell.x, cell.targetX, LM.translateX(LM.worldX(-2000))].join());
        LM.vnr = 0;
    }
    {
        const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM), F = flipperOf(ctx);
        LM.viewX = 1234.5; LM.viewY = -2345.25; LM._worldSpecPanX = 1800; LM._worldSpecPanY = -650;
        const camAt = () => [LM.viewX! + LM._worldSpecPanX!, LM.viewY! + LM._worldSpecPanY!];
        const c0 = camAt();
        F._applyAbsoluteVnr(2);
        const c1 = camAt();
        check('Rotate Map (flip x and y) in World Spectate: the panned camera point is flipped with the view (the same place)',
            near(c1[0], LM.translateX(c0[0]), 1e-9) && near(c1[1], LM.translateY(c0[1]), 1e-9) && LM._worldSpecPanX === -1800 && LM._worldSpecPanY === 650, c1.join() + ' / ' + c0.join());
        F._applyAbsoluteVnr(3);
        const c2 = camAt();
        check('  ... one axis back (x only): only the x pan changes sign, the camera point flipped on x', near(c2[0], c0[0], 1e-9) && near(c2[1], c1[1], 1e-9) && LM._worldSpecPanX === 1800 && LM._worldSpecPanY === 650, c2.join());
        F._applyAbsoluteVnr(0);
        check('  ... and back: the pan and the camera point as before', near(camAt()[0], c0[0], 1e-9) && near(camAt()[1], c0[1], 1e-9) && LM._worldSpecPanX === 1800 && LM._worldSpecPanY === -650);
        LM.vnr = 0;
    }
}

/* 14. Idea 06 (Full Map group renewal) */
{
    const LM = mainClient(-7071.067811865476, -7071.067811865476), ctx = load(LM), S = ctx.window.Spect;
    LM.ws = 'wss://t';
    const op17 = (x: number, y: number, sc: number) => { const v = new DataView(new ArrayBuffer(13)); v.setUint8(0, 17); v.setFloat32(1, x, true); v.setFloat32(5, y, true); v.setFloat32(9, sc, true); return v; };
    const tile = (n: number, extra?: Record<string, unknown>) => {
        const sp = Object.create(S.prototype) as SpectInstance;
        Object.assign(sp, { number: n, player: false, integrity: true, connectionGeneration: 1, staticX: 0, staticY: 0, tile: n });
        sp.resetConnectionState();
        Object.assign(sp, { ws: 'wss://t', socket: { readyState: 1, OPEN: 1, send() { }, close(this: { readyState: number }) { this.readyState = 3; } }, _openedAt: 1 }, extra || {});
        ctx.window.spects.push(sp);
        return sp;
    };
    const now = Date.now();
    const t = [1, 2, 3, 4, 5, 6].map((n) => tile(n));
    t.forEach((s) => { s._lmWorldAt = s._lmCamAt = now - 5000; });
    const unitP = tile(7, { player: true, tile: null }), other = tile(8, { ws: 'wss://other' }), none = tile(9);
    unitP._lmWorldAt = other._lmWorldAt = now - 5000;
    const ok16 = t[0].updateCells(packet([]), 0);
    t[1].handleMessage(op17(10, 20, 0.4));
    const bad16 = t[2].updateCells(Buffer.from([0]), 0);
    const n1 = Date.now();
    check('Idea 06: an empty opcode 16 is accepted and stamped, a camera (17) is stamped: neither tile is silent; a cut 16 is rejected and no silence (its own renewal)',
        ok16 === true && t[0]._lmWorldAt! >= now && !t[0]._lmSilent(n1) && t[1]._lmCamAt! >= now && !t[1]._lmSilent(n1) && bad16 !== true && t[2]._lmBadRun === 1 && !t[2]._lmSilent(n1) &&
        t[3]._lmSilent(n1), [ok16, bad16, t[2]._lmBadRun].join());
    let g = S._lmTileGroupNow(n1);
    check('  ... counted: the 6 tiles of this server with packets (not the player unit, the other server\'s tile, the tile with nothing yet); 3 silent of 6: a delay of the grid',
        g.eligible === 6 && g.silent === 3 && g.correlated === true && g.since === n1 && !none._lmSilent(n1), JSON.stringify(g));
    t[3]._lmCamAt = n1;
    g = S._lmTileGroupNow(n1 + 100);
    check('  ... 2 silent of 6 (main socket served): no longer a delay, the episode goes on while more than one is silent', g.silent === 2 && g.correlated === false && g.since === n1, JSON.stringify(g));
    LM._lmLastWorldUpdate = n1 - 5000;
    g = S._lmTileGroupNow(n1 + 200);
    check('  ... the main socket silent too: 2 of 6 is not half, still no delay', g.silent === 2 && g.correlated === false, JSON.stringify(g));
    t[4]._lmCamAt = n1;
    g = S._lmTileGroupNow(n1 + 300);
    check('  ... one silent left: the episode ends (an isolated stall, renewed as before)', g.silent === 1 && g.since === 0 && g.holdAt === 0, JSON.stringify(g));
    g = S._lmTileGroupNow(n1 + 350);
    check('  ... computed once per tick round (100 ms): the same result within it', g.at === n1 + 300);
    t.slice(0, 4).forEach((s) => { s._lmCamAt = s._lmWorldAt = n1 - 5000; });
    g = S._lmTileGroupNow(n1 + 400);
    const ep0 = g.since;
    LM._connectSeq = (LM._connectSeq || 0) + 1;
    g = S._lmTileGroupNow(n1 + 420);
    const seqOk = g.at === n1 + 420 && g.since === n1 + 420 && g.seq === LM._connectSeq;
    S._lmGridEpoch++;
    g = S._lmTileGroupNow(n1 + 440);
    const gridOk = g.at === n1 + 440 && g.since === n1 + 440 && g.grid === S._lmGridEpoch;
    check('  ... OP-R09 a new main connection, then a new grid, in the round: computed again each time (a new episode), then the round cached',
        ep0 === n1 + 400 && seqOk && gridOk && S._lmTileGroupNow(n1 + 460).at === n1 + 440, JSON.stringify(g));
}

/* #80 A5: the coordinate contract is its own classic script (engine/spect/coords.js, loaded right
 * before spect.js), run alone here with a main client. A validated snapshot round-trips through
 * lmXfFwd / lmXfInv on both axes for the four orientations, asymmetric centres, per-axis scales,
 * residuals and the main frame, with Rotate Map off and on, unrounded; an unvalidated one (T.ok
 * false) is the raw value both ways, never flipped; T.same is the Rotate Map flip only. */
{
    type Xf = { ok: boolean; same: boolean; cx: number; cy: number; sx: number; sy: number; dx: number; dy: number; kx: number; ky: number; mx: number; my: number; mkx: number; mky: number };
    type Fn = (v: number, axis: number, T: Xf) => number;
    const main = { mapMinX: -7020, mapMaxX: 7120, mapMinY: -6990, mapMaxY: 7150, vector: [[0, 0], [1, 0], [0, 1], [1, 1]], vnr: 0 };
    const cc = vm.createContext({ window: {}, Math, Number }) as vm.Context & { window: Record<string, unknown> };
    let loadErr: unknown = null;
    try { vm.runInContext(_lmReadSource('LMexpress/engine/spect/coords.js'), cc); } catch (e) { loadErr = e; }
    check('coords.js alone: loads with no main client (window.legendmod read only when called)', loadErr === null, String(loadErr));
    cc.window.legendmod = main;
    const fwd = vm.runInContext('lmXfFwd', cc) as Fn, inv = vm.runInContext('lmXfInv', cc) as Fn;
    const flip = vm.runInContext('lmDisplayFlip', cc) as (v: number, axis: number) => number;
    const r2w = vm.runInContext('lmRawToWorld', cc) as (r: number, c: number, s: number, d: number, k: number) => number;
    const w2r = vm.runInContext('lmWorldToRaw', cc) as (w: number, c: number, s: number, d: number, k: number) => number;
    let worst = 0, bad = '';
    for (let vnr = 0; vnr < 4; vnr++) {
        main.vnr = vnr;
        for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
            const T: Xf = { ok: true, same: false, cx: 1234.5, cy: -987.25, sx: sx!, sy: sy!, dx: 3.5, dy: -2.25, kx: 1.0031, ky: 0.9962, mx: 50, my: 75, mkx: 1.004, mky: 0.997 };
            for (const v of [-7000, -1234.5, 0, 0.5, 4321.25, 7070]) {
                for (const axis of [0, 1]) {
                    const d = fwd(v, axis, T), back = inv(d, axis, T);
                    const want = flip(r2w(v, axis ? T.cy : T.cx, axis ? T.sy : T.sx, axis ? T.dy : T.dx, axis ? T.ky : T.kx) / (axis ? T.mky : T.mkx) + (axis ? T.my : T.mx), axis);
                    worst = Math.max(worst, Math.abs(back - v));
                    if (Math.abs(d - want) > 1e-9 && !bad) bad = [vnr, sx, sy, v, axis, d, want].join(' ');
                }
            }
        }
    }
    check('coords.js alone: lmXfFwd / lmXfInv round-trip, 4 orientations x Rotate Map off / on x both axes, unrounded', worst < 1e-7 && !bad, bad || worst);
    main.vnr = 3;
    const T0: Xf = { ok: true, same: false, cx: 10, cy: 20, sx: -1, sy: 1, dx: 1, dy: 2, kx: 1.01, ky: 0.99, mx: 5, my: 6, mkx: 1, mky: 1 };
    const unv = Object.assign({}, T0, { ok: false }), same = Object.assign({}, T0, { same: true });
    check('  ... an unvalidated snapshot (T.ok false): the raw value both ways, no Rotate Map flip', fwd(1234.5, 0, unv) === 1234.5 && inv(1234.5, 1, unv) === 1234.5);
    check('  ... the same frame (T.same): the Rotate Map flip only, its own inverse', fwd(100, 0, same) === flip(100, 0) && fwd(100, 0, same) !== 100 && inv(flip(100, 0), 0, same) === 100);
    check('  ... lmWorldToRaw undoes lmRawToWorld on a mirrored, scaled, offset axis', Math.abs(w2r(r2w(-3210.75, 41.5, -1, 2.5, 1.0047), 41.5, -1, 2.5, 1.0047) + 3210.75) < 1e-9);
    /* every script of the Spect unit split out of spect.js only defines at load time: alone, with no
     * Spect, main client, application or connections, it runs and defines its window exports */
    const alone: string[] = [];
    const exportsOf: Record<string, string[]> = {
        'unit-profile.js': [], 'coords.js': [], 'orientation.js': [], 'anchors.js': [], 'viewport-plan.js': ['lmServerViewSize', 'lmPlayerViewScale', 'lmFullMapPlan'],
        'mb-login.js': ['lmMbLoginReq', 'lmMbLoginDone', 'lmMbLoginCancelled'], 'factories.js': ['addBox', 'addSpectator'], 'fullmap-health.js': ['lmFullMapHealth', 'lmFullMapRetry']
    };
    for (const f of Object.keys(exportsOf)) {
        const c1 = vm.createContext({ window: {} }) as vm.Context & { window: Record<string, unknown> };
        try {
            vm.runInContext(_lmReadSource('LMexpress/engine/spect/' + f), c1);
            const miss = exportsOf[f]!.filter((k) => typeof c1.window[k] !== 'function');
            if (miss.length) alone.push(f + ': no window.' + miss.join(', window.'));
        } catch (e) { alone.push(f + ': ' + String(e)); }
    }
    check('engine/spect/*.js: each loads alone (nothing but definitions at load time) with its window exports', !alone.length, alone.join(' | '));
}

console.log(failed ? 'FAILED ' + failed : 'all spectcoords checks passed');
process.exit(failed ? 1 : 0);
