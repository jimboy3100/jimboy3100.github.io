/* Dying Light's threat level, judged by the real compareCells of ogario/ogario.v4.js in its own
 * pass over the cells while LMDyingLight asks for it (lmDlSync, needsThreatData): nothing while
 * nobody asks (no other setting on: the pass does not even run), 2 for a player that can split
 * onto one of the own cells within its split reach, 1 for a bigger one near, 0 far or smaller; no
 * own cell of any unit, hidden copy, food or ejected mass counts; the selected multibox unit's
 * cells are the reference; not playing = not valid. node developers/tests/dlthreat.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
import vm = require('vm');
import sourceAst = require('./lib/source-ast');
const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
let fail = 0;
const check = (n: string, c: unknown, d?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || d === undefined ? '' : ' (' + String(d) + ')')); if (!c) fail++; };

interface DlCell {
    x: number;
    y: number;
    size: number;
    spectator?: number | undefined;
    removed?: boolean | undefined;
    isPlayerCell?: boolean | undefined;
    isPlayerCellMulti?: boolean | undefined;
    invisible?: boolean | undefined;
    isEjected?: boolean | undefined;
    isFood?: boolean | undefined;
    isVirus?: boolean | undefined;
    _lmMbPosDup?: boolean | undefined;
    _lmOwnProxy?: DlCell | undefined;
    targetX?: number | undefined;
    targetY?: number | undefined;
    startX?: number | undefined;
    targetSize?: number | undefined;
    startSize?: number | undefined;
    updateTime?: number | undefined;
    _lmVX?: number | string | undefined;
    _lmVY?: number | undefined;
    _lmVelocityAt?: number | undefined;
    _lmVelSize?: number | undefined;
}
interface DlCellOpts {
    x?: number | undefined;
    y?: number | undefined;
    size?: number | undefined;
    spectator?: number | undefined;
    removed?: boolean | undefined;
    isPlayerCell?: boolean | undefined;
    isPlayerCellMulti?: boolean | undefined;
    invisible?: boolean | undefined;
    isEjected?: boolean | undefined;
    isFood?: boolean | undefined;
    isVirus?: boolean | undefined;
    _lmMbPosDup?: boolean | undefined;
    _lmOwnProxy?: DlCell | undefined;
    targetX?: number | undefined;
    targetY?: number | undefined;
    startX?: number | undefined;
    targetSize?: number | undefined;
    startSize?: number | undefined;
    updateTime?: number | undefined;
    _lmVX?: number | string | undefined;
    _lmVY?: number | undefined;
    _lmVelocityAt?: number | undefined;
    _lmVelSize?: number | undefined;
}
interface DlRingRecord {
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    size: number;
    threatLevel: number;
    motionConfidence: number;
}
type DlRingList = DlRingRecord[] & { _pool?: DlRingRecord[] };
interface DlSnapshot {
    valid: boolean;
    level: number;
    unit: number;
    t: number;
}
interface DlLegendMod {
    play: boolean;
    selectBiggestCell: boolean;
    camMinX: number;
    camMinY: number;
    camMaxX: number;
    camMaxY: number;
    time?: number;
    cells: DlCell[];
    playerCells: DlCell[];
    playerCellsMulti?: DlCell[];
    playerMinMass: number;
    playerMaxMass: number;
    biggerSTEDCellsCache?: DlRingList;
    biggerSTECellsCache?: DlRingList;
    biggerCellsCache?: DlRingList;
    smallerCellsCache?: DlRingList;
    STECellsCache?: DlRingList;
    STEDCellsCache?: DlRingList;
    SSCellsCache?: DlRingList;
    biggerTSTECellsCache?: DlRingList;
    compareCells(): void;
    [key: string]: unknown;
}
interface DlCtx {
    Math: Math;
    Number: NumberConstructor;
    Infinity: number;
    defaultmapsettings: { dominationRate: number; dominatedRate: number; splitRange?: boolean; oppRings?: boolean; oppColors?: boolean; tripleSplitRange?: boolean };
    defaultSettings: Record<string, unknown>;
    window?: DlCtx;
    performance?: { now(): number };
    LMDyingLight?: { isEnabled(): boolean; needsThreatData(): boolean };
    getActiveSpect?: (n: number) => DlUnit | null;
    spects?: DlUnit[];
    legendmod?: DlLegendMod;
    LM?: DlLegendMod;
    _cmp?: DlLegendMod;
    multiboxPlayerEnabled?: number;
    LM_THR_HORIZON: number;
    LM_THR_AGE_MS: number;
    _lmThrConf: number;
    lmDlSync(): void;
    lmDlThreat(): DlSnapshot;
    lmDlThreatLevel: ((...args: unknown[]) => number) & ((c: DlCell, size: number, own: DlCell[], dom: number, h: number, now: number) => number);
    lmClosestApproach: ((...args: unknown[]) => number) & ((dx: number, dy: number, vx: number, vy: number, h: number) => number);
    lmObsVelocity(c: DlCell, x: number, y: number, t: number): void;
    lmObsMotionConf(c: DlCell, now: number): number;
    lmThrOwnConf(arr: DlCell[], now: number): number[];
    _lmCellReset(this: DlCell, id: number, e: number, s: number, size: number, col: string, a: boolean, b: boolean, c: boolean, d: boolean, f: boolean): void;
}

let T = 1000;
const ctxObj: Record<string, unknown> = {
    Math, Number, Infinity,
    defaultmapsettings: { dominationRate: 4 / 3, dominatedRate: 3 / 4 },
    defaultSettings: {}
};
const ctx = vm.createContext(ctxObj) as unknown as DlCtx;
ctx.window = ctx;
ctx.performance = { now: () => T };
/* (from the declaration of _lmDl and _lmDlApi on: the JSDoc type of _lmDlApi sits between them) */
vm.runInContext(srcAst.span('/_lmDl', 'lmDlSkinCell') +
    /* the observed speed (lmObsVelocity) and the motion helpers next to it (LM_THR_HORIZON,
     * LM_THR_AGE_MS, lmClosestApproach, lmObsMotionConf, lmThrOwnConf) */
    srcAst.span('lmObsVelocity', 'LM_FOOD_BUCKET') +
    /* a pooled cell's reset (cell-model.js getPooledCell) */
    'var _lmCellReset = ' + (() => { const i = src.indexOf('this.reset = function (id, e, s, size'), j = src.indexOf('\n        };', i); if (i < 0 || j < 0) throw new Error('not found: reset'); return src.slice(i + 13, j + 10); })() + ';\n' +
    srcAst.symbol('lmUnitCellsInto') + '\n' +
    /* the focused unit counts while it may hold the focus and lives (RINGS-STATE) */
    srcAst.symbol('lmMbAlive') + '\n' + srcAst.symbol('lmMbUnitValid') + '\n' +
    'var _cmp = ({\n' + srcAst.span('compareCells') + '});', ctx as unknown as vm.Context);
let asked = false;
ctx.LMDyingLight = { isEnabled: () => true, needsThreatData: () => asked };
interface DlUnit { player: boolean; active: boolean; playerMinMass: number; playerMaxMass: number }
const units: Record<number, DlUnit> = {};
/* a living unit of ours: in window.spects (lmMbUnitValid), player and active (lmMbAlive) */
const liveUnit = (n: number, mass: number): DlUnit => {
    const u = { player: true, active: true, playerMinMass: mass, playerMaxMass: mass };
    units[n] = u;
    ctx.spects = Object.keys(units).map((k) => units[+k]);
    return u;
};
ctx.getActiveSpect = (n: number) => units[n] || null;
const L: DlLegendMod = Object.assign(ctx._cmp!, { play: true, selectBiggestCell: false, camMinX: -1e5, camMinY: -1e5, camMaxX: 1e5, camMaxY: 1e5 });
ctx.legendmod = ctx.LM = L;
/* own cell: mass 100 (size 100) at 0,0 */
const own: DlCell = { x: 0, y: 0, size: 100 };
L.playerCells = [own];
L.playerMinMass = L.playerMaxMass = 100;
const cell = (mass: number, x: number, o?: DlCellOpts): DlCell => Object.assign({ x, y: 0, size: Math.sqrt(mass * 100), isPlayerCell: false }, o || {});
const snap = (): DlSnapshot => ctx.lmDlThreat();
/* one frame dt ms after the last (the level is judged about 4 times a second: 250 ms apart by default) */
const frame = (cells: DlCell[], dt?: number): DlSnapshot => { T += dt === undefined ? 250 : dt; L.cells = cells; ctx.lmDlSync(); L.compareCells(); return snap(); };

/* nobody asks: no pass (no setting is on), no snapshot */
let s = frame([cell(400, 500)]);
check('not asked: no level, not valid, no other work', s.valid === false && s.level === 0 && !L.biggerSTECellsCache);
asked = true;
/* mass 400 = 4x: can split onto the 100 cell; its size 200, reach 200 + 760 from the own edge */
s = frame([cell(400, 100 + 900)]);
check('asked: a split-eater within its reach is level 2', s.valid === true && s.level === 2 && s.unit === 0 && s.t === T, JSON.stringify(s));
s = frame([cell(400, 100 + 1000)]);
check('the same just out of its split reach, within twice it: level 1', s.level === 1, s.level);
s = frame([cell(400, 100 + 2000)]);
check('far away: level 0', s.level === 0 && s.valid, s.level);
/* the reach is from the own cell's edge (compared squared): exactly at it counts, just past it not */
s = frame([cell(400, 100 + 200 + 760)]);
check('exactly at the split reach: 2', s.level === 2, s.level);
s = frame([cell(400, 100 + 200 + 761)]);
check('just past it: 1', s.level === 1, s.level);
s = frame([cell(150, 100 + Math.sqrt(15000) + 1520)]);
check('exactly at the near reach: 1', s.level === 1, s.level);
s = frame([cell(150, 100 + Math.sqrt(15000) + 1521)]);
check('just past it: 0', s.level === 0, s.level);
/* sampled about 4 times a second, not every frame */
s = frame([cell(400, 500)]);
const t0 = s.t;
s = frame([cell(400, 100 + 2000)], 16);
check('a frame 16 ms later keeps the last judgement (no pass for the threat)', s.level === 2 && s.t === t0, JSON.stringify(s));
s = frame([cell(400, 100 + 2000)], 200);
check('...also 216 ms later', s.level === 2 && s.t === t0, JSON.stringify(s));
s = frame([cell(400, 100 + 2000)], 34);
check('250 ms later it is judged again', s.level === 0 && s.t === T, JSON.stringify(s));
let calls = 0;
const realLevel = ctx.lmDlThreatLevel;
ctx.lmDlThreatLevel = function (this: unknown, ...args: unknown[]) { calls++; return (realLevel as (...a: unknown[]) => number).apply(this, args); };
const crowd: DlCell[] = [];
/* (within reach of the own cell: farther ones are not judged at all, the reach test of compareCells) */
for (let i = 0; i < 50; i++) crowd.push(cell(400, 1500 + i * 10));
frame(crowd);
const one = calls;
for (let i = 0; i < 14; i++) frame(crowd, 16);
check('60 frames a second for 224 ms: the cells judged once, not every frame', one === 50 && calls === 50, one + ' / ' + calls);
ctx.lmDlThreatLevel = realLevel;
/* the reference mass with every opponent indicator off: playerMinMass / playerMaxMass are not
 * kept up then (0 here); the own cells give it */
L.playerMinMass = L.playerMaxMass = 0;
s = frame([cell(400, 500)]);
check('indicators off (cached mass 0): still valid, judged from the own cells', s.valid === true && s.level === 2, JSON.stringify(s));
L.playerMinMass = L.playerMaxMass = 5000;
s = frame([cell(400, 500)]);
check('...a stale cached mass from an older life changes nothing', s.valid === true && s.level === 2, JSON.stringify(s));
L.playerMinMass = L.playerMaxMass = 100;
/* 16x: double split reach 2 x 400 + 760 */
s = frame([cell(1600, 100 + 1500)]);
check('a double split reach (16x) counts', s.level === 2, s.level);
/* only bigger (1.5x): never split, near = 1 */
s = frame([cell(150, 300)]);
check('bigger but cannot split: near is 1, not 2', s.level === 1, s.level);
s = frame([cell(90, 200), cell(50, 150)]);
check('smaller players: 0', s.level === 0, s.level);
s = frame([cell(400, 500, { isPlayerCell: true }), cell(400, 500, { isPlayerCellMulti: true }), cell(400, 500, { _lmMbPosDup: true }),
    cell(400, 500, { isEjected: true }), cell(400, 500, { isFood: true }), cell(400, 500, { isVirus: true }), cell(400, 500, { invisible: true })]);
check('own cells of any unit, hidden copies, ejected mass, food and viruses: no threat', s.level === 0, s.level);
/* an unverified unit's own cell is hidden and the main connection's copy drawn for it (lmMbFrameHide,
 * _lmOwnProxy): our own unit, no threat; nor a ring of the opponent indicators */
ctx.defaultmapsettings.splitRange = true;
const unitOwn: DlCell = { x: 500, y: 0, size: 200, spectator: 2, isPlayerCellMulti: true, invisible: true };
s = frame([cell(400, 500, { _lmOwnProxy: unitOwn })]);
check('the main copy drawn for an unverified unit own cell (_lmOwnProxy): no threat, no opponent ring', s.level === 0 &&
    [L.biggerSTEDCellsCache!, L.biggerSTECellsCache!, L.biggerCellsCache!].every((a) => a.length === 0), s.level);
s = frame([cell(400, 500)]);
check('...the same cell without the mark is a threat and gets its ring', s.level === 2 &&
    [L.biggerSTEDCellsCache!, L.biggerSTECellsCache!, L.biggerCellsCache!].reduce((n, a) => n + a.length, 0) === 1, s.level);
ctx.defaultmapsettings.splitRange = false;
/* several own cells: the smallest one decides what can eat it */
L.playerCells = [own, { x: 5000, y: 0, size: 50 }];
s = frame([cell(100, 5000 + 50 + 500)]);
check('a split-eater of the small own cell (4x of 25) near it: 2', s.level === 2, s.level);
L.playerCells = [own];
/* the selected multibox unit's cells are the reference, its number in the snapshot */
liveUnit(3, 100);
ctx.multiboxPlayerEnabled = 3;
L.playerCellsMulti = [{ x: 10000, y: 0, size: 100, spectator: 3 }];
ctx.multiboxPlayerEnabled = 0; frame([cell(400, 500)]); ctx.multiboxPlayerEnabled = 3;
s = frame([cell(400, 500), cell(400, 10000 + 100 + 500)], 16);
check('a selected unit: judged by its own cells at once (not 250 ms later)', s.level === 2 && s.unit === 3 && s.t === T, JSON.stringify(s));
s = frame([cell(400, 500)]);
check('...a danger to the main player only is not its threat', s.level === 0 && s.unit === 3, JSON.stringify(s));
ctx.multiboxPlayerEnabled = 0;
L.play = false;
s = frame([cell(400, 500)]);
check('not playing (menu, spectating, dead): not valid', s.valid === false && s.level === 0);
L.play = true;
frame([cell(400, 500)]);
asked = false;
s = frame([cell(400, 500)]);
check('no longer asked: not valid at once', s.valid === false && s.level === 0);

/* ---- Idea 05, motion-aware threat: the observed speeds (lmObsVelocity's _lmVX / _lmVY, the packets'
 * clock updateTime) of an opponent and of the own piece followed LM_THR_HORIZON ms (closest
 * approach); only ever more urgent, and the rings stay where the cells are drawn ---- */
{
    const H = ctx.LM_THR_HORIZON;
    check('motion: horizon 120 ms (3 server ticks, the 99 % packet age), inside the 0-250 ms research range', H === 120, H);
    /* the level before the motion (lmDlThreatLevel as it was) */
    const staticLevel = (c: DlCell, size: number, ownList: DlCell[], dom: number): number => {
        let lvl = 0;
        for (const o of ownList) {
            if (!o || o.removed || !(o.size > 0)) continue;
            const r = size / (~~(o.size * o.size * 0.01) || 1);
            if (r < dom) continue;
            const d2 = (c.x - o.x) ** 2 + (c.y - o.y) ** 2;
            let e;
            if (r >= dom * 2) { e = c.size + 760 + o.size; if (d2 <= e * e) return 2; if (r >= dom * 4) { e += c.size; if (d2 <= e * e) return 2; } }
            if (!lvl) { e = c.size + 1520 + o.size; if (d2 <= e * e) lvl = 1; }
        }
        return lvl;
    };
    const NOW = 5e6;
    L.time = NOW;
    ctx.multiboxPlayerEnabled = 0;
    L.play = true;
    asked = true;
    const dom = 4 / 3;
    /* the packet fields a cell has (lmObsVelocity, the parsers): its packet place where it is drawn,
     * the speed measured with that packet (_lmVelocityAt) from a packet of the same size (_lmVelSize),
     * unless a test gives them */
    const obs = (c: DlCellOpts & { x: number; y: number }): DlCell => {
        if (!('targetX' in c)) c.targetX = c.x;
        if (!('targetY' in c)) c.targetY = c.y;
        if (!('_lmVelocityAt' in c)) c._lmVelocityAt = c.updateTime;
        if (!('_lmVelSize' in c)) c._lmVelSize = c.targetSize;
        return c as DlCell;
    };
    /* own: mass 100 (size 100) at 0,0, standing, its speed known */
    const me = (o?: DlCellOpts): DlCell => obs(Object.assign({ x: 0, y: 0, size: 100, _lmVX: 0, _lmVY: 0, updateTime: NOW - 10, targetSize: 100, startSize: 100 }, o || {}));
    L.playerCells = [me()];
    /* a 4x player (size 200): its split reach from the own centre 200 + 760 + 100 = 1060 */
    const mv = (x: number, vx: number, o?: DlCellOpts): DlCell => obs(cell(400, x, Object.assign({ _lmVX: vx, _lmVY: 0, updateTime: NOW - 20, targetSize: 200, startSize: 200 }, o || {})));
    const rec = (): DlRingRecord => L.biggerSTECellsCache![0];
    const ringFrame = (cells: DlCell[]): DlSnapshot => { ctx.defaultmapsettings.oppRings = true; return frame(cells); };

    /* the helper itself: the spec's numbers */
    const ca = ctx.lmClosestApproach;
    check('lmClosestApproach: 850 away closing at 0.5 u/ms for 150 ms is 775 away', Math.abs(Math.sqrt(ca(850, 0, -0.5, 0, 150)) - 775) < 1e-9);
    check('lmClosestApproach: moving away or standing keeps the distance now (time 0 counts)', ca(850, 0, 0.5, 0, 150) === 850 * 850 && ca(850, 0, 0, 0, 150) === 850 * 850);
    check('lmClosestApproach: passing by gives the closest point, not the end', Math.abs(ca(-300, 400, 10, 0, 120) - 160000) < 1e-6);

    /* stationary parity: no speed, zero speed or horizon 0 give the old level and no motion trust, in
     * the snapshot and in every ring record (seeded random scenes) */
    let rs = 12345;
    const rnd = (): number => ((rs = (rs * 1103515245 + 12345) >>> 0) / 4294967296);
    let bad = 0, n = 0;
    for (let k = 0; k < 400; k++) {
        const ownList: DlCell[] = [];
        for (let i = 0, m = 1 + (k % 5); i < m; i++) ownList.push(me({ x: rnd() * 3000 - 1500, y: rnd() * 3000 - 1500, size: 30 + rnd() * 300, _lmVX: k % 2 ? 0 : undefined, _lmVY: k % 2 ? 0 : undefined }));
        const cells: DlCell[] = [];
        for (let i = 0; i < 6; i++) {
            const mass = 20 + rnd() * 6000, sz = Math.sqrt(mass * 100);
            cells.push(obs(cell(mass, rnd() * 6000 - 3000, { y: rnd() * 6000 - 3000, _lmVX: k % 3 ? 0 : undefined, _lmVY: 0, updateTime: NOW - 5, targetSize: sz, startSize: sz })));
        }
        L.playerCells = ownList;
        for (const c of cells) {
            const size = ~~(c.size * c.size * 0.01);
            for (const h of [0, H]) {
                n++;
                const got = ctx.lmDlThreatLevel(c, size, ownList, dom, h, NOW);
                if (got !== staticLevel(c, size, ownList, dom) || ctx._lmThrConf !== 0) bad++;
            }
        }
        const s2 = ringFrame(cells);
        let want = 0;
        for (const c of cells) want = Math.max(want, staticLevel(c, ~~(c.size * c.size * 0.01), ownList, dom));
        const recs = ([] as DlRingRecord[]).concat(L.biggerSTEDCellsCache!, L.biggerSTECellsCache!, L.biggerCellsCache!, L.smallerCellsCache!, L.STECellsCache!, L.STEDCellsCache!, L.SSCellsCache!);
        if (s2.level !== want || recs.some((r) => r.motionConfidence !== 0)) bad++;
    }
    check('stationary parity: unknown or zero speed = the old level, no motion trust (' + n + ' calls, 400 frames)', bad === 0, bad);
    L.playerCells = [me()];

    /* approaching and moving away */
    s = ringFrame([mv(1100, 0)]);
    check('standing just outside the split reach: 1, no motion', s.level === 1 && rec().threatLevel === 1 && rec().motionConfidence === 0, JSON.stringify(s));
    s = ringFrame([mv(1100, -0.5)]);
    check('approaching at 0.5 u/ms (60 nearer in 120 ms) into the reach: 2, the trust of the older sample (20 ms: 0.92)',
        s.level === 2 && rec().threatLevel === 2 && Math.abs(rec().motionConfidence - 0.92) < 1e-9, JSON.stringify(rec()));
    check('...its ring record stays where the cell is drawn (no predicted place)', rec().x === 1100 && rec().y === 0 && rec().size === 200);
    s = ringFrame([mv(1100, -0.1)]);
    check('approaching too slowly to reach it within 120 ms (12 units): 1, no motion', s.level === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    s = ringFrame([mv(1000, -0.1)]);
    check('inside the reach closing in slowly (12 units, under 24: noise): 2, no motion trust', s.level === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
    /* the near level too: a 1.5x player (size 122.5, near reach 1742.5) closing in from 1770 */
    const mv15 = (x: number, vx: number): DlCell => obs(cell(150, x, { _lmVX: vx, _lmVY: 0, updateTime: NOW - 20, targetSize: Math.sqrt(15000), startSize: Math.sqrt(15000) }));
    s = ringFrame([mv15(1770, 0)]);
    check('a bigger player standing just outside the near reach: 0', s.level === 0, s.level);
    s = ringFrame([mv15(1770, -0.5)]);
    check('...closing in at 0.5 u/ms: 1 (near), no split-reach trust', s.level === 1 && L.biggerCellsCache![0].threatLevel === 1 && L.biggerCellsCache![0].motionConfidence === 0, JSON.stringify(L.biggerCellsCache![0]));
    s = ringFrame([mv(1000, 0.5)]);
    check('inside the reach and moving away: still 2 (never marked safe), no motion trust', s.level === 2 && rec().threatLevel === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
    s = ringFrame([mv(1100, 0.5)]);
    check('outside it and moving away: 1 as standing', s.level === 1 && rec().motionConfidence === 0);
    s = ringFrame([mv(1000, -0.5)]);
    check('inside it and closing in: 2 with motion trust (a stronger ring)', s.level === 2 && rec().motionConfidence > 0.9);
    /* the own piece's speed counts (relative motion) */
    L.playerCells = [me({ _lmVX: -0.5 })];
    s = ringFrame([mv(1100, -0.5)]);
    check('chasing at the same speed (relative speed 0): 1, no motion', s.level === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    L.playerCells = [me({ _lmVX: 0.4 })];
    s = ringFrame([mv(1100, 0)]);
    check('the own piece running into a standing player: 2 with motion', s.level === 2 && rec().motionConfidence > 0, JSON.stringify(rec()));
    L.playerCells = [me()];

    /* unknown, stale or untrusted speeds: the static classification */
    const bads: Record<string, DlCellOpts> = {
        'no speed yet (one packet; a copy of another connection or socket generation is a new cell object)': { _lmVX: undefined, _lmVY: undefined },
        'NaN speed': { _lmVX: NaN }, 'infinite speed': { _lmVX: -Infinity }, 'speed not a number': { _lmVX: '-0.5' },
        'no packet time': { updateTime: undefined }, 'stale (a tile that stopped, 400 ms)': { updateTime: NOW - 400 },
        'at the trust limit (250 ms)': { updateTime: NOW - 250 }, 'from another clock (400 ms ahead)': { updateTime: NOW + 400 },
        'faster than its size moves (a split launch, 2 u/ms)': { _lmVX: -2 },
        'a size jump since the first packet of its speed (split or virus: 150 -> 200)': { _lmVelSize: 150 }, 'no target size': { targetSize: undefined }
    };
    for (const k of Object.keys(bads)) {
        s = ringFrame([mv(1100, -0.5, bads[k])]);
        check('untrusted, ' + k + ': static 1, no motion', s.level === 1 && rec().threatLevel === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    }
    const ownUntrusted: [string, DlCellOpts][] = [['own piece just split (no speed yet)', { _lmVX: undefined }], ['own piece launched (3 u/ms)', { _lmVX: 3 }], ['own piece stale', { updateTime: NOW - 300 }]];
    for (const [k, o] of ownUntrusted) {
        L.playerCells = [me(o)];
        s = ringFrame([mv(1100, -0.5)]);
        check('untrusted, ' + k + ': static 1, no motion', s.level === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    }
    L.playerCells = [me()];
    /* a huge player (radius 2500: its limit 0.211 u/ms, double split reach 5860) at 0.22 u/ms: no speed of a cell that size */
    const huge = (x: number, vx: number): DlCell => obs(cell(62500, x, { _lmVX: vx, _lmVY: 0, updateTime: NOW - 20, targetSize: 2500, startSize: 2500 }));
    s = ringFrame([huge(5880, -0.22)]);
    check('untrusted, a huge player faster than its size moves (0.22 u/ms at radius 2500): static 0, no motion', s.level === 0 && L.biggerSTEDCellsCache![0].motionConfidence === 0, JSON.stringify(L.biggerSTEDCellsCache![0]));
    s = ringFrame([huge(5880, -0.205)]);
    check('...at 0.205 u/ms it moves so: 2 with motion', s.level === 2 && L.biggerSTEDCellsCache![0].motionConfidence > 0, JSON.stringify(L.biggerSTEDCellsCache![0]));
    /* the own pieces' trust is worked out once per list and frame time: the next frame sees a change */
    const keep = [me()];
    L.playerCells = keep;
    s = ringFrame([mv(1100, -0.5)]);
    keep[0].updateTime = NOW - 300;
    L.time = NOW + 16;
    s = ringFrame([mv(1100, -0.5, { updateTime: NOW - 4 })]);
    check('the same own list a frame later with its piece\'s sample gone stale: static 1 (the trust not kept from the last frame)', s.level === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
    /* (a longer list of untrusted pieces first: the kept slot 1 is 0) */
    L.playerCells = [me({ _lmVX: undefined }), me({ _lmVX: undefined })];
    ringFrame([mv(1100, -0.5, { updateTime: NOW - 4 })]);
    L.playerCells = keep;
    ringFrame([mv(1100, -0.5, { updateTime: NOW - 4 })]);
    keep.push(me({ y: 1 }));
    s = ringFrame([mv(1100, -0.5, { updateTime: NOW - 4 })]);
    check('...a piece added to that list in the same frame time counts (2 pieces: one trusted)', s.level === 2 && rec().motionConfidence > 0, JSON.stringify(rec()));
    L.time = NOW;
    L.playerCells = [me()];
    s = ringFrame([mv(1100, -0.5, { updateTime: NOW - 200 })]);
    check('an older but valid sample (200 ms): motion with low trust (0.2)', s.level === 2 && Math.abs(rec().motionConfidence - 0.2) < 1e-9, JSON.stringify(rec()));

    /* Rotate Map turns positions and speeds together (app-ppv7.js, spect.js _lmReproject): the same verdict */
    const turn = (o: DlCell, ax: string): DlCell => {
        const c = Object.assign({}, o);
        if (ax === 'x') { c.x = -c.x; c.targetX = -c.targetX!; c._lmVX = -(c._lmVX as number); } else { [c.x, c.y] = [c.y, c.x]; [c.targetX, c.targetY] = [c.targetY, c.targetX]; [c._lmVX, c._lmVY] = [c._lmVY, c._lmVX as number | undefined]; }
        return c;
    };
    ringFrame([mv(1100, -0.5)]);
    const r0 = Object.assign({}, rec());
    for (const ax of ['x', 'xy']) {
        L.playerCells = [turn(me(), ax)];
        s = ringFrame([turn(mv(1100, -0.5), ax)]);
        check('Rotate Map (' + ax + ' turned): the same level and motion trust', s.level === 2 && rec().threatLevel === r0.threatLevel && rec().motionConfidence === r0.motionConfidence, JSON.stringify(rec()));
    }
    L.playerCells = [me()];

    /* own units, their drawn proxies, hidden copies, ejected mass, food: never a threat, moving or not */
    const unitOwn2: DlCell = { x: 1100, y: 0, size: 200, spectator: 2, isPlayerCellMulti: true, invisible: true };
    s = ringFrame([mv(1100, -0.5, { isPlayerCellMulti: true }), mv(1100, -0.5, { _lmOwnProxy: unitOwn2 }), mv(1100, -0.5, { _lmMbPosDup: true }),
        mv(1100, -0.5, { isEjected: true }), mv(1100, -0.5, { isFood: true }), mv(1100, -0.5, { removed: true }), mv(1100, -0.5, { isPlayerCell: true })]);
    const recs = ([] as DlRingRecord[]).concat(L.biggerSTEDCellsCache!, L.biggerSTECellsCache!, L.biggerCellsCache!);
    check('own units, drawn proxies, hidden copies, ejected, food, removed and own cells approaching: 0, no record with a threat',
        s.level === 0 && recs.every((r) => r.threatLevel === 0 && r.motionConfidence === 0), s.level + ' ' + JSON.stringify(recs));

    /* focus swap: the selected unit's pieces are the reference, their speeds too */
    liveUnit(3, 100);
    L.playerCellsMulti = [me({ x: 10000, spectator: 3 })];
    ctx.multiboxPlayerEnabled = 3;
    s = ringFrame([mv(10000 + 1100, -0.5)]);
    check('focus on unit 3: a player closing in on its piece is 2 with motion', s.level === 2 && s.unit === 3 && rec().motionConfidence > 0, JSON.stringify(s));
    ctx.multiboxPlayerEnabled = 0;
    s = ringFrame([mv(10000 + 1100, -0.5)]);
    check('focus back on the main player (far away): 0, no motion', s.level === 0 && s.unit === 0 && rec().motionConfidence === 0, JSON.stringify(s));
    L.playerCellsMulti = [];

    /* rings only (Dying Light not asking): the records get it, the snapshot is not touched */
    asked = false;
    frame([mv(1100, -0.5)]);
    const snap0 = JSON.stringify(ctx.lmDlThreat());
    s = ringFrame([mv(1100, -0.5)]);
    check('opponent rings without Dying Light: the record has the motion, no snapshot', rec().threatLevel === 2 && rec().motionConfidence > 0 && JSON.stringify(s) === snap0, JSON.stringify(s));
    let lv0 = 0;
    const realLv0 = ctx.lmDlThreatLevel;
    ctx.lmDlThreatLevel = function (this: unknown, ...args: unknown[]) { lv0++; return (realLv0 as (...a: unknown[]) => number).apply(this, args); };
    ringFrame([mv(1000, 0, { _lmVX: undefined, _lmVY: undefined })]);
    check('...a player without a speed yet is not judged for the rings (its record 0, the ring as before)', lv0 === 0 && rec().threatLevel === 0 && rec().motionConfidence === 0, lv0 + ' ' + JSON.stringify(rec()));
    /* bounded: a crowd of 250 moving players near, rings only: 192 judged in a frame, the rest keep their rings */
    const crowd2: DlCell[] = [];
    for (let i = 0; i < 250; i++) crowd2.push(mv(1100 + i * 0.1, -0.5));
    lv0 = 0;
    ringFrame(crowd2);
    check('rings only, 250 moving players near: 192 judged a frame (bounded work), the others 0', lv0 === 192 &&
        L.biggerSTECellsCache!.filter((r) => r.motionConfidence > 0).length === 192 && L.biggerSTECellsCache!.filter((r) => r.threatLevel === 0).length === 58, lv0);
    ctx.lmDlThreatLevel = realLv0;
    ringFrame([mv(1100, 0)]);
    check('a pooled record reused by a standing player: no motion left from the last frame', rec().threatLevel === 1 && rec().motionConfidence === 0);
    /* nothing judged while neither asks (opponent colours only) */
    ctx.defaultmapsettings.oppRings = false; ctx.defaultmapsettings.oppColors = true;
    let lv = 0;
    const realLv = ctx.lmDlThreatLevel;
    ctx.lmDlThreatLevel = function (this: unknown, ...args: unknown[]) { lv++; return (realLv as (...a: unknown[]) => number).apply(this, args); };
    frame([mv(1100, -0.5), mv(500, -0.5)]);
    check('opponent colours only: no threat judged (no extra work)', lv === 0, lv);
    /* rings on, Dying Light not asking: only the players that get a "bigger" ring are judged (the
     * biggest own cell the reference: a 4x of the small piece is "smaller" here) */
    ctx.defaultmapsettings.oppColors = false; ctx.defaultmapsettings.oppRings = true;
    L.selectBiggestCell = true; L.playerMaxMass = 1000;
    L.playerCells = [me(), me({ x: 5000, size: Math.sqrt(100000) })];
    lv = 0;
    frame([mv(1100, -0.5)]);
    check('rings only: a player in a smaller ring category is not judged', lv === 0 && L.smallerCellsCache!.length + L.SSCellsCache!.length === 1 && L.smallerCellsCache!.concat(L.SSCellsCache!)[0].motionConfidence === 0, lv);
    L.selectBiggestCell = false; L.playerMaxMass = 100; L.playerCells = [me()];
    ctx.defaultmapsettings.oppRings = false;
    ctx.lmDlThreatLevel = realLv;
    ctx.defaultmapsettings.oppColors = false;

    /* bounded work: the closest approach only for pairs the speeds can bring into reach (cheap distance test first) */
    let ap = 0;
    const realCa = ctx.lmClosestApproach;
    ctx.lmClosestApproach = function (this: unknown, ...args: unknown[]) { ap++; return (realCa as (...a: unknown[]) => number).apply(this, args); };
    const far: DlCell[] = [];
    for (let i = 0; i < 60; i++) far.push(mv(4000 + i * 50, -0.5));
    L.playerCells = [me(), me({ x: -3000 }), me({ y: 2500 })];
    ringFrame(far);
    check('60 approaching players far away, 3 own pieces: no closest approach computed', ap === 0, ap);
    ringFrame([mv(1100, -0.5), mv(5000, -0.5)]);
    check('...one near: computed for its own pieces in reach only', ap === 1, ap);
    ctx.lmClosestApproach = realCa;
    L.playerCells = [me()];

    /* the pooled records: one shape in every growth path (256 per list, grown past it, triple split) */
    ctx.defaultmapsettings.tripleSplitRange = true;
    const many: DlCell[] = [];
    /* (standing players without a speed yet: not judged for the rings, not counted in the bound) */
    for (let i = 0; i < 300; i++) many.push(mv(3000 + i, 0, { _lmVX: undefined }));
    const big = Math.sqrt(150000);
    /* 15x (size 387, its double split reach 1634 from the own centre) closing in at 0.4 u/ms from 1670 */
    many.push(obs(cell(1500, 1670, { _lmVX: -0.4, _lmVY: 0, updateTime: NOW - 20, targetSize: big, startSize: big })));
    ringFrame(many);
    const keys = (r: DlRingRecord): string => Object.keys(r).join();
    const shape = 'x,y,targetX,targetY,size,threatLevel,motionConfidence';
    const lists = [L.biggerSTECellsCache!, L.biggerSTEDCellsCache!, L.biggerTSTECellsCache!];
    check('pooled records: one shape everywhere (256 made at once, grown past them, triple split)',
        L.biggerSTECellsCache!.length === 300 && L.biggerTSTECellsCache!.length === 1 && lists.every((a) => a.every((r) => keys(r) === shape)),
        lists.map((a) => a.length + ':' + (a[0] && keys(a[0]))).join(' | '));
    const pools = ['biggerSTEDCellsCache', 'biggerSTECellsCache', 'biggerCellsCache', 'smallerCellsCache', 'STECellsCache', 'STEDCellsCache', 'SSCellsCache', 'biggerTSTECellsCache'] as const;
    check('pooled records: every pool object, also the ones not written yet, made in that shape',
        pools.every((k) => ((L[k] as DlRingList)._pool || []).every((r) => keys(r) === shape)) && L.biggerCellsCache!._pool!.length >= 256,
        pools.map((k) => ((L[k] as DlRingList)._pool || []).length).join());
    const tr = L.biggerTSTECellsCache![0];
    check('triple split record: the threat and motion of its cell', tr.threatLevel === 2 && tr.motionConfidence > 0, JSON.stringify(tr));
    ctx.defaultmapsettings.tripleSplitRange = false;

    /* ---- OP-R08: one clock. The stamps (updateTime, _lmVelocityAt) are Date.now() when a packet is
     * handled (also a Full Map tile's, out of the tile queue) and now is the frame's Date.now() after
     * them: an age is never negative; a sample from the future (the wall clock went back) gets no
     * trust, with no tolerance (it had full trust up to 249 ms ahead) ---- */
    asked = true;
    {
        const mc = ctx.lmObsMotionConf;
        const at = (age: number, o?: DlCellOpts): number => mc(obs(Object.assign({ x: 0, y: 0, size: 200, _lmVX: -0.5, _lmVY: 0, updateTime: NOW - age, targetSize: 200, startSize: 200 }, o || {})), NOW);
        check('motion trust: age 0 is full trust', at(0) === 1, at(0));
        check('...249 ms old: a little (1/250)', Math.abs(at(249) - 0.004) < 1e-12, at(249));
        check('...250 ms old (LM_THR_AGE_MS): none', at(250) === 0 && ctx.LM_THR_AGE_MS === 250, at(250));
        check('...100 ms in the future: none (it had full trust)', at(-100) === 0, at(-100));
        check('...a tiny skew ahead (1 ms, 0.001 ms): none, no tolerance', at(-1) === 0 && at(-0.001) === 0, at(-1) + ' ' + at(-0.001));
        check('...a speed sample from the future, its position not: none', at(10, { _lmVelocityAt: NOW + 5 }) === 0);
        check('...a position from the future, its speed sample not: none', at(10, { updateTime: NOW + 5, _lmVelocityAt: NOW - 10 }) === 0);
        check('...not finite now, no speed time (0): none', mc(obs({ _lmVX: -0.5, _lmVY: 0, updateTime: NOW, targetSize: 200, x: 0, y: 0 }), NaN) === 0 && at(10, { _lmVelocityAt: 0 }) === 0);
        check('...no packet place (targetX not finite): none', at(10, { targetX: NaN }) === 0);
        check('...a position older than its speed sample (stamps of two paths): the older one decides (0.6)', Math.abs(at(10, { updateTime: NOW - 100 }) - 0.6) < 1e-12 && Math.abs(at(10, { updateTime: NOW - 100, _lmVelocityAt: NOW - 10 }) - 0.6) < 1e-12);
        s = ringFrame([mv(1000, -0.5, { updateTime: NOW + 100 })]);
        check('a player inside its reach closing in with a sample 100 ms ahead of the frame: 2 (static), no motion trust', s.level === 2 && rec().threatLevel === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
    }

    /* ---- OP-R06: the speed's own time (_lmVelocityAt), set only when lmObsVelocity measures it ---- */
    {
        const V = ctx.lmObsVelocity, mc = ctx.lmObsMotionConf;
        /* the parsers' order: the speed, then the new packet place and its time */
        const pkt = (c: DlCell, x: number, size: number, t: number): void => { V(c, x, 0, t); c.startX = c.x; c.startSize = c.size; c.targetX = x; c.targetY = 0; c.targetSize = size; c.updateTime = t; };
        const fresh = (): DlCell => ({ x: 1300, y: 0, size: 200, startX: undefined, startSize: undefined, targetX: undefined, targetY: undefined, targetSize: undefined, updateTime: undefined, _lmVX: undefined, _lmVY: undefined, _lmVelocityAt: 0, _lmVelSize: 0 });
        const c = fresh();
        pkt(c, 1300, 200, NOW - 300);
        check('speed time: none after the first packet', c._lmVX === undefined && c._lmVelocityAt === 0);
        pkt(c, 1280, 200, NOW - 260);
        check('...the second packet 40 ms later measures -0.5 u/ms at its time, from its size', c._lmVX === -0.5 && c._lmVelocityAt === NOW - 260 && c._lmVelSize === 200, JSON.stringify(c));
        for (let t = NOW - 255; t <= NOW - 5; t += 5) pkt(c, 1280, 200, t);
        check('...packets 5 ms apart for 250 ms (under 8 ms): the speed kept for the twin test (as before), its time not renewed',
            c._lmVX === -0.5 && c._lmVelocityAt === NOW - 260 && c.updateTime === NOW - 5, JSON.stringify(c));
        check('...so the threat does not trust it (260 ms old) though the position is 5 ms old (it had 0.98)', mc(c, NOW) === 0, mc(c, NOW));
        c.x = 1000; c.targetX = 1000;
        s = ringFrame([cell(400, 1000, c)]);
        check('...in compareCells: a player inside the reach with that old speed: 2 (static), no motion trust', s.level === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
        /* a burst: two packets of one cell handled 10 ms apart (the network, or a tile queue slice) */
        const b = fresh();
        pkt(b, 1300, 200, NOW - 100); pkt(b, 1280, 200, NOW - 60); pkt(b, 1270, 200, NOW - 50);
        check('a burst (two packets 10 ms apart): the speed recomputed for the twin test (-1 u/ms) but not one the threat uses',
            b._lmVX === -1 && b._lmVelocityAt === 0 && mc(b, NOW) === 0, JSON.stringify(b));
        pkt(b, 1250, 200, NOW - 10);
        check('...the next packet at the tick (40 ms): measured and trusted again', b._lmVX === -0.5 && b._lmVelocityAt === NOW - 10 && mc(b, NOW) > 0.9, JSON.stringify(b));
        /* the tile queue: two queued packets handled 1 ms apart in one slice */
        pkt(b, 1210, 200, NOW + 30); pkt(b, 1190, 200, NOW + 31);
        check('a tile queue slice handling two packets 1 ms apart: the second keeps the speed and its time', b._lmVelocityAt === NOW + 30 && b.updateTime === NOW + 31, JSON.stringify(b));
        const g = fresh();
        pkt(g, 1300, 200, NOW - 2000); pkt(g, 1280, 200, NOW - 1960); pkt(g, 1200, 200, NOW - 500);
        check('a gap over 1 s: no speed, no speed time', g._lmVX === undefined && g._lmVelocityAt === 0 && mc(g, NOW) === 0, JSON.stringify(g));
        pkt(g, 1280, 200, NOW - 460);
        g.updateTime = 0; V(g, 1260, 0, NOW - 420);
        check('no previous packet time: no speed, no speed time', g._lmVX === undefined && g._lmVelocityAt === 0);
        pkt(g, 1280, 200, NOW - 300); pkt(g, 1260, 200, NOW - 260);
        V(g, NaN, 0, NOW - 220);
        check('a speed that is not finite: not one the threat uses', Number.isNaN(g._lmVX) && g._lmVelocityAt === 0 && mc(g, NOW) === 0);
        /* split / virus: the size jump since the packet the speed starts from (authoritative sizes) */
        const j = fresh();
        pkt(j, 1300, 150, NOW - 120); pkt(j, 1280, 150, NOW - 80); pkt(j, 1260, 200, NOW - 40);
        check('a size jump in the last packet (150 -> 200, a split or a virus): no trust', j._lmVelSize === 150 && mc(j, NOW) === 0, JSON.stringify(j));
        pkt(j, 1240, 200, NOW);
        check('...the next packet of the same size: trusted again', j._lmVelSize === 200 && mc(j, NOW) === 1);
        j.startSize = 150;
        check('...a drawn start size still behind (startSize 150, the animation): still trusted', mc(j, NOW) === 1);
        /* a pooled cell reused (cell-model.js reset): no speed and no speed time of the old cell */
        ctx._lmCellReset.call(j, 7, 0, 0, 50, '#fff', false, false, false, false, false);
        check('a pooled cell reused: no speed, no speed time, no speed size', j._lmVX === undefined && j._lmVY === undefined && j._lmVelocityAt === 0 && j._lmVelSize === 0, JSON.stringify(j));
        /* the constructor (world/cell-entity.js since #80 A7), put back into cell-model.js by lib/source-paths.js */
        const cm = _lmReadSource('LMexpress/engine/core/world/cell-model.js');
        check('...and a new cell starts with them (the constructor, one shape)', /this\._lmVX = this\._lmVY = this\.startX[^\n]*\n(?:\s*(?:\/\*|\*)[^\n]*\n)*\s*this\._lmVelocityAt = this\._lmVelSize = 0;/.test(cm));
    }

    /* ---- OP-R07: the motion from the packet places at one time, the static judgement on the drawn ones ---- */
    {
        /* two sources: an opponent's tile packet 100 ms old, the own main packet 10 ms old */
        s = ringFrame([mv(1150, -0.5, { updateTime: NOW - 100 })]);
        check('two sources, different packet times: the older one moved on to the frame time (1150 - 50) closes into the reach: 2, trust 0.6',
            s.level === 2 && Math.abs(rec().motionConfidence - 0.6) < 1e-9, JSON.stringify(rec()));
        L.playerCells = [me({ x: 0, targetX: -30, _lmVX: 0.5, updateTime: NOW - 60 })];
        s = ringFrame([mv(1100, 0)]);
        check('...the own piece\'s older packet (-30, 60 ms) moved on too (0 now): running into the reach, 2 with its trust (0.76)',
            s.level === 2 && Math.abs(rec().motionConfidence - 0.76) < 1e-9, JSON.stringify(rec()));
        L.playerCells = [me()];
        /* drawn and packet places far apart */
        s = ringFrame([mv(3000, 0, { targetX: 1000 })]);
        check('drawn far (3000), its packet place in the reach (1000), standing: 2 from the packet place, no urgency', s.level === 2 && rec().motionConfidence === 0 && rec().x === 3000, JSON.stringify(rec()));
        s = ringFrame([mv(1000, -0.5, { targetX: 3000 })]);
        check('drawn in the reach (1000), its packet place far (3000), closing: still 2 (static never lowered), no urgency', s.level === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
        s = ringFrame([mv(1000, -0.5, { targetX: 1500 })]);
        check('...its packet place 1500 closing to 1440 (not into the reach): 2 from the drawn place, no urgency', rec().threatLevel === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
        s = ringFrame([mv(1100, 0, { targetX: 1000 })]);
        check('no urgency from the animation lag alone: drawn 1100 behind its packet place 1000, standing: 2, no motion trust', s.level === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
        s = ringFrame([mv(1100, -0.1, { targetX: 1000 })]);
        check('...nor with a slow closing speed (12 units in 120 ms; the lag is 100): no motion trust', s.level === 2 && rec().motionConfidence === 0, JSON.stringify(rec()));
        s = ringFrame([mv(1150, -0.5, { targetX: 1100 })]);
        check('...a real closing speed (60 units) from its packet place: motion trust', s.level === 2 && rec().motionConfidence > 0.9, JSON.stringify(rec()));

        /* fuzz: never below the static level; unknown speed (any packet place) exactly static; urgency only at 2 */
        let rs2 = 777;
        const rnd2 = (): number => ((rs2 = (rs2 * 1103515245 + 12345) >>> 0) / 4294967296);
        let lower = 0, parity = 0, urg = 0, n2 = 0, moved = 0;
        for (let k = 0; k < 3000; k++) {
            const ownList: DlCell[] = [];
            for (let i = 0, m = 1 + (k % 4); i < m; i++) {
                const x = rnd2() * 3000 - 1500, y = rnd2() * 3000 - 1500;
                ownList.push(me({ x, y, targetX: x + rnd2() * 200 - 100, targetY: y + rnd2() * 200 - 100, size: 30 + rnd2() * 300, _lmVX: rnd2() - 0.5, _lmVY: rnd2() - 0.5, updateTime: NOW - rnd2() * 300 }));
            }
            const mass = 20 + rnd2() * 6000, sz = Math.sqrt(mass * 100), x = rnd2() * 6000 - 3000, y = rnd2() * 6000 - 3000;
            const unknown = k % 3 === 0;
            const c = obs(cell(mass, x, { y, targetX: x + rnd2() * 600 - 300, targetY: y + rnd2() * 600 - 300, _lmVX: unknown ? undefined : rnd2() - 0.5, _lmVY: rnd2() - 0.5,
                updateTime: NOW - rnd2() * 300, targetSize: sz, startSize: sz }));
            const size = ~~(c.size * c.size * 0.01), st = staticLevel(c, size, ownList, dom);
            const got = ctx.lmDlThreatLevel(c, size, ownList, dom, H, NOW), conf = ctx._lmThrConf;
            n2++;
            if (got < st) lower++;
            if (got > st) moved++;
            if (unknown && (got !== st || conf !== 0)) parity++;
            if (conf > 0 && got !== 2) urg++;
        }
        check('fuzz (' + n2 + ' judgements, moving pieces and packet places off the drawn ones): never below the static level (retreat never safer)', lower === 0, lower);
        check('...an unknown speed: exactly the static level whatever the packet places, no trust', parity === 0, parity);
        check('...motion trust only with level 2; the motion raised some (' + moved + ')', urg === 0 && moved > 0, urg);
    }

    /* ---- P1/P6 switch in one millisecond: the selected unit's list (one array, refilled) is judged
     * with its own pieces' trust, not the last unit's ---- */
    {
        liveUnit(2, 100);
        liveUnit(6, 100);
        L.playerCellsMulti = [me({ x: 10000, spectator: 2, _lmVX: undefined }), me({ x: 10000, spectator: 6 })];
        const opp = (): DlCell[] => [mv(10000 + 1100, -0.5)];
        ctx.multiboxPlayerEnabled = 6;
        s = ringFrame(opp());
        check('unit 6 (its piece\'s speed trusted): a player closing in, 2 with motion', rec().threatLevel === 2 && rec().motionConfidence > 0, JSON.stringify(rec()));
        ctx.multiboxPlayerEnabled = 2;
        s = ringFrame(opp());
        check('...switched to unit 2 in the same millisecond (its piece without a speed): 1, no motion (not unit 6\'s trust)', rec().threatLevel === 1 && rec().motionConfidence === 0, JSON.stringify(rec()));
        const arr = [me()], tc = ctx.lmThrOwnConf;
        const c0 = tc(arr, NOW)[0];
        arr[0] = me({ _lmVX: undefined });
        check('lmThrOwnConf: the same list refilled at the same time is worked out again', c0 > 0 && tc(arr, NOW)[0] === 0);
        ctx.multiboxPlayerEnabled = 0;
        L.playerCellsMulti = [];
        L.playerCells = [me()];
    }

    /* ---- the 192 budget: spent only after the cheap reach test, only for the rings ---- */
    {
        let calls2 = 0;
        const real = ctx.lmDlThreatLevel;
        ctx.lmDlThreatLevel = function (this: unknown, ...args: unknown[]) { calls2++; return (real as (...a: unknown[]) => number).apply(this, args); };
        const list: DlCell[] = [];
        for (let i = 0; i < 300; i++) list.push(mv(20000 + i * 10, -0.5));
        list.push(mv(1100, -0.5));
        asked = false;
        ringFrame(list);
        const near = L.biggerSTECellsCache!.filter((r) => r.x === 1100)[0];
        check('300 moving players far away, then a near one closing in: the far ones not judged, the near one 2 with motion',
            calls2 === 1 && near && near.threatLevel === 2 && near.motionConfidence > 0, calls2 + ' ' + JSON.stringify(near));
        /* Dying Light asking: its judgements of players without a speed spend nothing of the rings' 192 */
        asked = true;
        const dl: DlCell[] = [];
        for (let i = 0; i < 200; i++) dl.push(cell(150, 1500 + i, { _lmVX: undefined }));
        for (let i = 0; i < 200; i++) dl.push(mv(1000 + i * 0.1, -0.5));
        calls2 = 0;
        ringFrame(dl);
        const urgent = L.biggerSTECellsCache!.filter((r) => r.motionConfidence > 0).length;
        check('Dying Light judging 200 players without a speed first: still 192 rings judged with motion', urgent === 192, urgent + ' (' + calls2 + ' calls)');
        /* the reach test keeps a player only its speed can bring near: a 1.5x player (near reach
         * 1742.5) drawn at 1900, its packet 200 ms old closing at 0.5 u/ms (1800 now, 1740 within 120 ms) */
        asked = false;
        ringFrame([obs(cell(150, 1900, { _lmVX: -0.5, _lmVY: 0, updateTime: NOW - 200, targetSize: Math.sqrt(15000), startSize: Math.sqrt(15000) }))]);
        check('the reach test keeps a player its speed brings into the near reach (drawn 1900, static 0): 1', L.biggerCellsCache![0].threatLevel === 1, JSON.stringify(L.biggerCellsCache![0]));
        asked = true;
        ctx.lmDlThreatLevel = real;
    }
    ctx.defaultmapsettings.oppRings = false;
}

if (fail) { console.log(fail + ' failure(s)'); process.exit(1); }
console.log('all Dying Light threat checks passed');
