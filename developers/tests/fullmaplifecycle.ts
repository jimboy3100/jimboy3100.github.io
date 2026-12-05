// Full Map / multibox entity lifecycle and ghost cells, with the real code cut from ogario.v4.js:
// the twin search and the frame's hide step (lmMultiboxPositionTwin and the frame compaction),
// removeCell() and drawGhostCells().
// Removal, on 19 frames of a live agar.io Full Map capture (developers/tests/lib/fullmap-twin-live.json,
// 59 cells seen by 2-8 connections): an eaten cell plays one eat animation and is not drawn again by
// another connection's lagging copy (eats of one cell reach the connections up to 16 ms and more
// apart); a copy that leaves its view while another connection still sees the cell plays no fade
// on top of the live copy; a copy that sat behind a main cell dropped without removeCell() is drawn
// again (a ClearAll flush keeping the other connections' cells is tested in fullmapfood.js).
// Ghost cells (opcode 69): hidden only by cells that can be the player's (his server name, or his
// own cells, with about his mass on one connection, a split one's pieces flown out of the ghost
// too when one is inside it; not another player's of the same nick or none,
// not an unverified or stalled spectator's) or, without them, inside verified fresh coverage (the
// main view only while the main socket's world updates are fresh, a spectator's only while the
// reconciliation takes its cells); culled by the frame's view box, also with the camera on a
// distant unit.
// Playing with Full Map on, with the real flushCellsData / flushSpecsData: a ClearAll on the same
// socket (18 / 20: flushCellsData(false)) and the respawn flush (true) keep every tile open and its
// observations (cells, viruses, the objects themselves), the main player's cells go; the
// connection's own flush (server change, lost socket: no argument) closes every tile with its cells.
// Rotate Map with 3 to 6 players and Full Map tiles open (lib/mbplayers.js, the real flip): every copy
// and each unit's centre mirrored at once, a unit without its border yet kept as it came, and the
// next frames draw every entity once by the rule.
// Usage: node developers/tests/fullmaplifecycle.js [ogario.v4.js]
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import vmGlobal = require('./lib/vm-global'); /* a global without the sandbox interceptor (lib/vm-global.js) */
import MB = require('./lib/mbplayers');
import sourceAst = require('./lib/source-ast');

interface LcCell {
    id: number;
    spectator: number;
    x: number;
    y: number;
    startX?: number;
    startY?: number;
    targetX: number;
    targetY: number;
    size: number;
    startSize?: number;
    targetSize: number;
    color: string;
    _lmRawColor?: string | undefined;
    _lmSrvName?: string | null | undefined;
    _lmSrvSkin?: string;
    targetNick?: string;
    skin?: string;
    _lmProfileSkin?: boolean;
    isFood: boolean;
    removed: boolean;
    invisible: boolean;
    redrawed: number;
    isVirus: boolean;
    isEjected: boolean;
    isPlayerCell: boolean;
    isPlayerCellMulti: boolean;
    updateTime: number;
    _lmVX?: number | undefined;
    _lmVY?: number | undefined;
    _cellsIdx: number;
    _removedIdx?: number;
    _lmMbTwin?: LcCell | null | undefined;
    _lmMbPosDup?: boolean;
    _lmMbHandTo?: LcCell | null | undefined;
    _lmMbHandF?: number | undefined;
    _lmMbHandProven?: boolean | undefined;
    _lmMbHides?: LcCell | null | undefined;
    _lmMbHidF?: number | undefined;
    _lmMbHidN?: number | undefined;
    _lmMbAmb?: boolean | undefined;
    _lmCanonId?: number | undefined;
    _lmMbPhysicalF?: number | undefined;
    accID?: number | undefined;
    _lmEaten?: boolean | undefined;
    _lmEatenT?: number | undefined;
    _lmGen?: number;
    _lmSrc?: number;
    _lmOwner?: unknown;
    _lmOwnProxy?: LcCell | null;
    _lmFadeLook?: { skin?: string; color?: string; targetNick?: string; _lmProfileSkin?: boolean };
    time?: number;
    removeCell: (eat?: boolean) => void;
}
interface LcSpect {
    number: number;
    staticX?: number;
    tile?: number;
    player?: boolean | undefined;
    active?: boolean | undefined;
    connectionGeneration?: number;
    socket?: { readyState: number } | null;
    _lmTQShut?: { readyState: number } | null;
    mapOffsetFixed?: boolean;
    integrity?: boolean;
    _lmOri?: string;
    time?: number;
    _lmFeedOk?: (() => boolean) | undefined;
    _lmWorldStamp?: (() => number) | undefined;
    _lmCoverageOk?: ((now: number) => boolean) | undefined;
    _lmServerViewDisplay?: (out: number[]) => number[];
    isSocketOpen?: () => boolean;
    transformReady?: (() => boolean) | undefined;
    _lmOwnsId?: (id: number) => boolean;
    _lmOwnCellVote?: () => void;
}
interface LcGhost {
    x: number;
    y: number;
    rawX?: number;
    rawY?: number;
    mass: number;
    size: number;
    name?: string;
    cid?: number;
    nick?: string;
}
interface LcLbEntry {
    nick: string;
    id?: string | number;
}
interface LcLM {
    cells: LcCell[];
    indexedCells: Record<string, LcCell>;
    time: number;
    removedCells: LcCell[];
    viruses: LcCell[];
    food: LcCell[];
    foodMulti: LcCell[];
    playerCells: Array<LcCell | Record<string, unknown>>;
    playerCellsMulti: LcCell[];
    playerCellIDs: number[];
    leaderboard: LcLbEntry[];
    ghostCells?: LcGhost[];
    ghostCellsTime?: number;
    srvViewMinX?: number;
    srvViewMinY?: number;
    srvViewMaxX?: number;
    srvViewMaxY?: number;
    camMinX?: number;
    camMinY?: number;
    camMaxX?: number;
    camMaxY?: number;
    viewX?: number;
    viewY?: number;
    play?: boolean;
    playerMinMass?: number;
    playerMaxMass?: number;
    _lmLastWorldUpdate?: number;
    _lmGhostRows?: LcLbEntry[] | null | undefined;
    _lmGhostRowsNext?: LcLbEntry[] | null;
    _lmGhostRowsBad?: boolean;
    _lmGhostRowsSeq?: number;
    _connectSeq?: number;
    _lmLbConn?: number | undefined;
    mapMinX?: number;
    mapMinY?: number;
    mapMaxX?: number;
    mapMaxY?: number;
    biggerSTEDCellsCache?: unknown[];
    biggerSTECellsCache?: unknown[];
    biggerCellsCache?: unknown[];
    SSCellsCache?: unknown[];
    smallerCellsCache?: unknown[];
    STECellsCache?: unknown[];
    STEDCellsCache?: unknown[];
    compareCells?: () => void;
}
interface GhostRenderer {
    ctx: Record<string, unknown>;
    scale: number;
    canvasWidth: number;
    canvasHeight: number;
    camX: number;
    camY: number;
    pi2: number;
    getLegendWorldAttachedRenderPoint: (x: number, y: number) => { x: number; y: number };
    drawTextAlongArc: (ctx?: unknown, nick?: string) => void;
    drawGhostCells: (fallbackCtx?: Record<string, unknown>) => void;
}
interface LcGlobalCtx extends Record<string, unknown> {
    window: {
        legendmod: LcLM;
        spects: LcSpect[];
        lmCounters?: { inc: (name: string) => void };
    };
    defaultmapsettings: {
        showGhostCells?: boolean;
        oppColors?: boolean;
        oppRings?: boolean;
        splitRange?: boolean;
        dominationRate?: number;
        dominatedRate?: number;
        myCustomColor?: boolean;
    };
    ogarcopythelb?: { color?: string };
    _removeCell: (eat?: boolean) => void;
    _frame: () => void;
    _ghostR: GhostRenderer;
    _cmp: { compareCells(this: LcLM): void };
    lmCellIdentity: (c: LcCell) => number;
    lmIdxFilter: <T>(arr: T[], idxKey: string, pred: (v: T) => boolean) => T[];
    lmIdxRemove: <T>(arr: T[], item: T, idxKey: string) => void;
    lmMbFrameHide: () => void;
    _lmMbFeed: boolean[];
    _lmMbDrawOnly: boolean[];
    _lmMbUnplaced: boolean[];
    lmSrcContributes: (sp: LcSpect, now: number) => boolean;
    lmSrcFeeds: (sp: LcSpect, now: number) => boolean;
    _lmMbStalled: (sp: LcSpect, now: number) => boolean;
    lmMbHandoff?: (from: LcCell, to: LcCell) => boolean;
    _lmMbFrame?: number;
    lmSkinsShown: () => boolean;
    lmT: (k: string) => string;
    removeEmojis: (s: string) => string;
    application: Record<string, unknown>;
    LM_GHOST_TOL0: number;
    LM_GHOST_SPEED: number;
    getActiveSpect: () => unknown;
    lmGhostMassMax: (ms: number) => number;
    _lmGhostX: Float64Array | number[];
    _lmGhostY: Float64Array | number[];
    _lmGhostR2: Float64Array | number[];
    _lmGhostKind: Int32Array | number[];
    _lmGhostNames: string[];
    _lmGhostMe?: Int32Array | number[];
    _lmGhostGen?: Float64Array | number[];
    _lmGhostMatch: (cells: LcCell[], n: number, mass: number, slots: number, maxRatio: number) => void;
    _lmGhostHit: Int32Array | number[];
    _lmGhostGridN: number;
    _lmGhostGBn: number;
    lmGhostRowsList: (lm: LcLM) => void;
    lmGhostRowsBoardCut: (lm: LcLM) => void;
    lmGhostRowsBoard: (lm: LcLM) => void;
}

const _lmReadSource = sourcePaths.readSource;
const _lmResolvePath = sourcePaths.resolvePath;
const globalContext = vmGlobal.globalContext;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/ogario.v4.js')).replace(/\r\n/g, '\n');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
let failed = 0;
function check(name: string, ok: boolean, info?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
}
function cut(from: string, to: string, what: string): string {
    const a = src.indexOf(from);
    const b = src.indexOf(to, a + 1);
    if (a < 0 || b < 0) throw new Error(what + ' not found in ogario.v4.js');
    return src.slice(a, b);
}
const hist = (a: number[]): string => {
    const h: Record<number, number> = {};
    for (const v of a) h[v] = (h[v] || 0) + 1;
    return JSON.stringify(h);
};

/* ---------- the real code ---------- */
const twinCode = (() => {
    const start = src.indexOf('var LM_UNIT_ID_STEP');
    const endMark = src.indexOf('function lmMultiboxPositionTwin(');
    const end = src.indexOf('\n}\n', endMark);
    if (start < 0 || endMark < 0 || end < 0) throw new Error('multibox twin functions not found in ogario.v4.js');
    return src.slice(start, end + 3);
})();
/* the frame compaction: renderFrame's _lmFrameCompact (var _cW = 0 up to the jelly physics before POSTR-FRAME-C) */
const compact = srcAst.body('_lmFrameCompact');
const helpers = srcAst.span('quickSwapDelete', 'ogarCellPool');
const rmBody = (() => {
    const s = srcAst.span('this.removeCell');
    return s.slice('this.removeCell = '.length).trim().replace(/;$/, '');
})();
const ghostBody = srcAst.span('drawGhostCells').trim().replace(/,$/, '');

const g = globalContext<Record<string, unknown>>({ window: { legendmod: null, spects: [] }, Number, Math, Map, Set, Float64Array, Int32Array, Array, Object, Date, console, _lmDlThr: false }) as unknown as LcGlobalCtx;
vm.runInContext('var LM = { cells: [], indexedCells: {}, time: 0, removedCells: [], viruses: [], food: [], foodMulti: [], playerCells: [], playerCellsMulti: [], playerCellIDs: [], leaderboard: [] };\n' +
    'window.legendmod = LM;\nfunction lmFoodRemove() {}\n' +
    'var defaultmapsettings = { showGhostCells: true }, defaultSettings = {};\n' +
    twinCode + '\nfunction _frame() { var i, cell;\nlmMbFrameHide();\n' + compact + '\n}\n' + helpers + '\nvar _removeCell = ' + rmBody + ';\n' +
    'var _ghostR = {' + ghostBody + '};', g);
const LM = g.window.legendmod;
for (let k = 1; k <= 15; k++) g.window.spects.push({ number: k, staticX: 0 });

/* ---------- removal on the live capture ---------- */
interface LiveFix {
    fields: number;
    strs: string[];
    frames: Array<[number, number[]]>;
}
const fix = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib/fullmap-twin-live.json'), 'utf8')) as LiveFix;
const NF = fix.fields;
const S = fix.strs;
const T0 = 100000;
function frame(t: number): void {
    LM.time = t;
    g._frame();
    for (const c of LM.cells) if (!c.removed && c.invisible !== true) c.redrawed++;
}
function load(): number {
    LM.cells.length = 0; LM.removedCells.length = 0; LM.indexedCells = {};
    const obs = new Map<number, LcCell>();
    let cur = T0;
    for (const [ft, rows] of fix.frames) {
        cur = T0 + ft;
        const seen = new Set<LcCell>();
        for (let o = 0; o < rows.length; o += NF) {
            const conn = rows[o];
            const key = rows[o + 1];
            const fl = rows[o + 7];
            let c = obs.get(key);
            if (!c || c.removed) {
                const raw = S[rows[o + 5]];
                c = {
                    id: key, spectator: conn, color: raw, _lmRawColor: raw, isFood: false, removed: false, invisible: false, redrawed: 0,
                    isVirus: !!(fl & 4), isEjected: !!(fl & 8), isPlayerCell: !!(fl & 16), isPlayerCellMulti: !!(fl & 32), _cellsIdx: LM.cells.length,
                    x: 0, y: 0, targetX: 0, targetY: 0, size: 0, targetSize: 0, updateTime: 0,
                    removeCell: g._removeCell
                };
                obs.set(key, c); LM.cells.push(c); LM.indexedCells[key] = c;
            }
            const nick = rows[o + 6] >= 0 ? S[rows[o + 6]] : null;
            if (nick) c._lmSrvName = nick;
            c.x = c.targetX = rows[o + 2]; c.y = c.targetY = rows[o + 3];
            c.size = c.targetSize = rows[o + 4]; c.updateTime = T0 + rows[o + 8];
            c._lmVX = rows[o + 9] / 1000; c._lmVY = rows[o + 10] / 1000;
            seen.add(c);
        }
        for (const c of obs.values()) if (!c.removed && !seen.has(c)) c.removeCell();
        LM.removedCells.length = 0;
        frame(cur);
    }
    return cur;
}
/* a drawn copy and the copies hidden behind it (a hidden copy can sit behind one hidden later) */
function groups(): LcCell[][] {
    const root = (c: LcCell): LcCell => {
        let n = 0;
        while (c.invisible === true && c._lmMbTwin && n++ < 20) c = c._lmMbTwin;
        return c;
    };
    const m = new Map<LcCell, LcCell[]>();
    for (const c of LM.cells) if (!c.removed && c.invisible === true && c._lmMbTwin) {
        const d = root(c);
        if (!m.has(d)) m.set(d, [d]);
        m.get(d)!.push(c);
    }
    return [...m.values()];
}
const anims = (grp: LcCell[]): number => LM.removedCells.filter((r) => grp.includes(r) && r.invisible !== true).length;
const live = (grp: LcCell[]): number => grp.filter((c) => !c.removed && c.invisible !== true).length;

let now = load();
let G = groups();
check('capture: cells seen by several connections', G.length >= 50, G.length + ' cells');
const animA: number[] = [];
for (const grp of G) { for (const c of grp) c.removeCell(true); animA.push(anims(grp)); }
check('eaten, every connection\'s eat in one task: one eat animation per cell', animA.every((n) => n === 1), hist(animA));

now = load(); G = groups();
const animB: number[] = [];
const liveB: number[] = [];
for (const grp of G) {
    let t = now;
    let shown = 0;
    for (let k = 0; k < grp.length; k++) {
        grp[k].removeCell(true);
        if (k < grp.length - 1) { t += 16; frame(t); if (live(grp) > 0) shown++; }
    }
    animB.push(anims(grp)); liveB.push(shown);
}
check('eaten, a frame between the connections\' eats: one eat animation per cell', animB.every((n) => n === 1), hist(animB));
check('eaten: not drawn again by a lagging copy of another connection', liveB.every((n) => n === 0), 'frames drawn live after the eat ' + hist(liveB));

now = load(); G = groups();
const animE: number[] = [];
for (const grp of G) {
    let t = now;
    const order = grp.slice(1).concat([grp[0]]);
    for (let k = 0; k < order.length; k++) { order[k].removeCell(true); if (k < order.length - 1) { t += 16; frame(t); } }
    animE.push(anims(grp));
}
check('eaten, the drawn copy\'s eat last: one eat animation per cell', animE.every((n) => n === 1), hist(animE));

now = load(); G = groups();
let fadeC = 0;
let liveC = 0;
for (const grp of G) { grp[0].removeCell(); fadeC += anims(grp) ? 1 : 0; liveC += live(grp) > 0 ? 1 : 0; }
check('drawn copy leaves its view, others still see the cell: no fade on the live cell', fadeC === 0, fadeC + ' of ' + G.length + ' faded');
check('drawn copy leaves its view: another copy draws the cell in the same frame', liveC === G.length, liveC + ' of ' + G.length);
frame(now + 16);
const oneC = G.filter((grp) => live(grp) === 1).length;
check('drawn copy leaves its view: next frame exactly one live copy', oneC === G.length, oneC + ' of ' + G.length);

/* lmCellIdentity (the per-cell key Dying Light picks a zombie design by) on the live capture, asked
 * for every drawn cell each frame as Dying Light does: distinct cells distinct keys; a drawn copy that
 * leaves its view hands its key to the copy shown in its place (removeCell, _lmMbHandTo), kept in the
 * next frames */
{
    now = load(); G = groups();
    const id = g.lmCellIdentity;
    const drawnNow = (): LcCell[] => LM.cells.filter((c) => !c.removed && c.invisible !== true);
    const ask = (): void => { for (const c of drawnNow()) id(c); };
    ask(); frame(now + 16); ask();
    G = groups();
    const keys = drawnNow().map(id);
    check('identity: distinct drawn cells, distinct keys', keys.length > 50 && new Set(keys).size === keys.length && keys.every((k) => k > 0), keys.length + ' cells');
    const before = G.map((grp) => id(grp[0]));
    for (const grp of G) grp[0].removeCell();
    const shownKey = (grp: LcCell[]): number => { const d = grp.find((c) => !c.removed && c.invisible !== true); return d ? id(d) : -1; };
    const handed = G.filter((grp, i) => shownKey(grp) === before[i]).length;
    check('identity: the drawn copy leaves its view: the copy shown in its place has its key (hand-over)', handed === G.length, handed + ' of ' + G.length);
    frame(now + 32); ask(); frame(now + 48); ask();
    const kept = G.filter((grp, i) => shownKey(grp) === before[i]).length;
    const keys2 = drawnNow().map(id);
    check('identity: ...kept in the next frames, still one key per drawn cell', kept === G.length && new Set(keys2).size === keys2.length, kept + ' of ' + G.length);
}

now = load(); G = groups();
const animD: number[] = [];
const gapsD: number[] = [];
for (const grp of G) {
    let t = now;
    let gaps = 0;
    for (let k = 0; k < grp.length; k++) { grp[k].removeCell(); if (k < grp.length - 1) { t += 16; frame(t); if (live(grp) !== 1) gaps++; } }
    animD.push(anims(grp)); gapsD.push(gaps);
}
check('every copy leaves its view in turn: drawn once until the last goes', gapsD.every((n) => n === 0), hist(gapsD));
check('every copy leaves its view in turn: one removal fade per cell', animD.every((n) => n === 1), hist(animD));

/* eaten on one connection only (the others never get the eat): hidden during the eat animation,
 * shown again after it (nothing lost) */
now = load(); G = groups();
for (const grp of G) grp[0].removeCell(true);
frame(now + 16);
const hiddenF = G.filter((grp) => live(grp) === 0).length;
LM.removedCells.length = 0;
for (const grp of G) grp[0]._removedIdx = -1;
frame(now + 200);
const backF = G.filter((grp) => live(grp) === 1).length;
check('eaten on one connection only: other copies hidden during its eat animation', hiddenF >= G.length - 3, hiddenF + ' of ' + G.length);
check('eaten on one connection only: shown again after the animation', backF >= G.length - 1, backF + ' of ' + G.length);

/* a main cell dropped from LM.cells without removeCell() (spawn gate, dead main player with a unit) */
{
    LM.cells.length = 0; LM.removedCells.length = 0;
    const mk = (id: number, sp: number, x: number, y: number, size: number, virus: boolean, name: string | null): LcCell => {
        const c: LcCell = {
            id, spectator: sp, x, y, targetX: x, targetY: y, size, targetSize: size, color: '#33ff33', _lmRawColor: '#33ff33', isFood: false, removed: false,
            invisible: false, redrawed: 0, isVirus: virus, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, updateTime: now, _lmVX: 0, _lmVY: 0,
            _cellsIdx: LM.cells.length, _lmSrvName: name, removeCell: g._removeCell
        };
        LM.cells.push(c);
        return c;
    };
    const M = mk(1, 0, 1000, 1000, 100, true, null);
    const Sv = mk(2 + 3 * 4294967296, 3, 1001, 1000, 100, true, null);
    const P = mk(3, 0, 3000, 3000, 200, false, 'x');
    const Q = mk(4 + 5 * 4294967296, 5, 3002, 3001, 200, false, 'x');
    frame(now + 16);
    const before = [M, Sv, P, Q].map((c) => c.invisible ? 'H' : 'D').join('');
    LM.cells = g.lmIdxFilter(LM.cells, '_cellsIdx', (c) => !!c && c.spectator > 0);
    g.window.legendmod = LM;
    const after: boolean[] = [];
    for (const dt of [32, 1000, 10000]) { frame(now + dt); after.push([Sv, Q].every((c) => c.invisible !== true)); }
    check('copies behind main cells dropped without removeCell(): drawn again', before === 'DHDH' && after.every(Boolean), before + ' then ' + after.join('/'));
}

/* one cell seen by connections 1 (drawn), 2 and 3 (hidden behind it): the copies leave in some
 * order in one tick; the drawn one gives way without a fade while a live copy is left, whichever
 * copy was hidden last */
{
    const mk3 = () => {
        LM.cells.length = 0; LM.removedCells.length = 0;
        const mk = (sp: number, x: number): LcCell => {
            const c: LcCell = {
                id: sp * 4294967296 + 1, spectator: sp, x, y: 0, targetX: x, targetY: 0, size: 60, targetSize: 60, color: '#33ff33', _lmRawColor: '#33ff33',
                isFood: false, removed: false, invisible: false, redrawed: 0, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false,
                updateTime: now, _lmVX: 0, _lmVY: 0, _cellsIdx: LM.cells.length, _lmSrvName: 'P', removeCell: g._removeCell
            };
            LM.cells.push(c);
            return c;
        };
        const R = mk(1, 0);
        const A = mk(2, 1);
        const B = mk(3, 2);
        frame(now + 16); frame(now + 32);
        return { R, A, B };
    };
    const cases3: Array<['R' | 'A' | 'B', 'R' | null]> = [['B', 'R'], ['A', 'R'], ['R', null]];
    for (const [first, second] of cases3) {
        const m = mk3();
        const all = [m.R, m.A, m.B];
        const st = all.map((c) => c.invisible ? 'H' : 'D').join('');
        m[first].removeCell();
        if (second) m[second].removeCell();
        const fades = anims(all);
        frame(now + 48);
        const liveN = live(all);
        check('one cell on 3 connections, ' + first + (second ? ' then ' + second : '') + ' leave(s): no fade, one live copy drawn', st === 'DHH' && fades === 0 && liveN === 1, st + ' fades=' + fades + ' live=' + liveN);
    }
    {
        const m = mk3();
        const all = [m.R, m.A, m.B];
        m.A.removeCell(); m.B.removeCell(); m.R.removeCell();
        check('one cell on 3 connections, every copy leaves: one fade', anims(all) === 1, anims(all));
    }
    {
        const m = mk3();
        const all = [m.R, m.A, m.B];
        m.A.removeCell(); m.R.removeCell(true);
        check('one cell on 3 connections, the drawn copy eaten: its eat animation plays, the live copy stays hidden behind it', anims(all) === 1 && live(all) === 0, anims(all) + '/' + live(all));
    }
}

/* GP-03 (handoff 2026-11-30): a cell moving at 0.5 units/ms across a tile seam, seen by tile 1 (its
 * packets 20 ms old on arrival, drawn) and tile 2 (80 ms old: its copy some 25 units behind, hidden),
 * a packet every 40 ms, each copy interpolated as moveCell does (from where it is drawn to the
 * packet's place over 120 ms), a frame every 16 ms. At 400 ms tile 1's copy leaves its view
 * (removeCell, not eaten) and tile 2's is shown in its place: drawn on from where the cell was, no
 * jump, easing onto tile 2's own trajectory; eaten instead: nothing kept (the eat hold) */
{
    /* o.grow (GQ-R03): the server's size of the cell goes from 100 to 140 at 300 ms (each copy gets it
     * with its packets' age: tile 1's copy is 21 bigger than tile 2's when it leaves, both with the new
     * size from the server). o.stand (GQ-R04): the cell stands (radius 200), tile 2's copy 20 to the
     * left, its last packet 500 ms old (moveCell's interpolation long done), no packets. */
    interface SeamNode {
        x: number;
        y: number;
        startX: number;
        startY: number;
        targetX: number;
        targetY: number;
        size: number;
        startSize: number;
        targetSize: number;
        updateTime: number;
    }
    const seam = (leave: boolean, eat?: boolean, opts?: { grow?: boolean; stand?: boolean }) => {
        const o = opts || {};
        LM.cells.length = 0; LM.removedCells.length = 0;
        const r0 = o.stand ? 200 : 100;
        const v = o.stand ? 0 : 0.5;
        const mk = (sp: number): LcCell & SeamNode => {
            const c: LcCell & SeamNode = {
                id: sp * 4294967296 + 7, spectator: sp, x: 0, y: 0, startX: 0, startY: 0, targetX: 0, targetY: 0, size: r0, startSize: r0, targetSize: r0, color: '#3366ff',
                _lmRawColor: '#3366ff', isFood: false, removed: false, invisible: false, redrawed: 0, isVirus: false, isEjected: false, isPlayerCell: false,
                isPlayerCellMulti: false, updateTime: now, _lmVX: v, _lmVY: 0, _cellsIdx: LM.cells.length, _lmSrvName: 'S',
                removeCell: g._removeCell
            };
            /* listed and indexed, as every live cell (the hand-over checks the shown copy is the indexed one) */
            LM.cells.push(c); LM.indexedCells[c.id] = c;
            return c;
        };
        const A = mk(1);
        const B = mk(2);
        const nat: SeamNode = { x: 0, y: 0, startX: 0, startY: 0, targetX: 0, targetY: 0, size: r0, startSize: r0, targetSize: r0, updateTime: now };
        if (o.stand) for (const c of [B, nat]) { c.x = c.startX = c.targetX = -20; c.updateTime = now - 500; }
        const pk = (c: SeamNode, t: number, age: number): void => {
            c.startX = c.x; c.startY = c.y; c.startSize = c.size; c.targetX = 0.5 * (t - now - age); c.targetY = 0; c.updateTime = t;
            c.targetSize = o.grow && t - now - age >= 300 ? 140 : 100;
        };
        const mv = (c: SeamNode, t: number): void => {
            const d = Math.max(0, Math.min(1, (t - c.updateTime) / 120));
            c.x = c.startX + (c.targetX - c.startX) * d; c.y = c.startY + (c.targetY - c.startY) * d; c.size = c.startSize + (c.targetSize - c.startSize) * d;
        };
        const out: { shown: Array<number | null>; nat: number[]; size: number[]; natSize: number[]; A: LcCell; B: LcCell } = { shown: [], nat: [], size: [], natSize: [], A, B };
        for (let t = now + 16; t <= now + 1200; t += 16) {
            if (!o.stand && (t - now) % 40 < 16) { if (!A.removed) pk(A, t, 20); pk(B, t, 80); pk(nat, t, 80); }
            if (leave && !A.removed && t - now >= 400) A.removeCell(eat);
            /* the eat animation over (moveCell takes it out of removedCells) */
            if (eat && t - now >= 480) LM.removedCells.length = 0;
            for (const c of [A, B, nat]) if (!('removed' in c) || !c.removed) mv(c, t);
            frame(t);
            const d = [A, B].filter((c) => !c.removed && c.invisible !== true);
            out.shown.push(d.length === 1 ? d[0].x : d.length ? NaN : null);
            out.size.push(d.length === 1 ? d[0].size : NaN);
            out.nat.push(nat.x);
            out.natSize.push(nat.size);
        }
        return out;
    };
    const ref = seam(false);
    const sw = seam(true);
    const at = 400 / 16 - 1;
    const jumpOf = (s: Array<number | null>, from: number): number => {
        let j = 0;
        for (let i = Math.max(10, from); i < s.length; i++) j = Math.max(j, Math.abs(s[i]! - s[i - 1]! - 8));
        return j;
    };
    const base = jumpOf(ref.shown, 1);
    const jump = jumpOf(sw.shown, at);
    const g0 = Math.abs(ref.shown[at - 1]! - ref.nat[at - 1]);
    let t1 = -1;
    let grows = false;
    for (let i = at; i < sw.shown.length; i++) if (Math.abs(sw.shown[i]! - sw.nat[i]) > g0 + 1e-9) grows = true;
    for (let i = sw.shown.length - 1; i >= at && t1 < 0; i--) if (Math.abs(sw.shown[i]! - sw.nat[i]) >= 1) t1 = (i + 1 - at) * 16;
    check('GP-03 the drawn copy leaves its view at a seam (' + g0.toFixed(1) + ' units ahead of the copy shown in its place): drawn once every frame, no jump (largest step off the motion ' +
        jump.toFixed(1) + ', ' + base.toFixed(1) + ' without it), within 1 unit of that copy\'s own trajectory ' + t1 + ' ms after, never farther',
    sw.shown.every((x): x is number => Number.isFinite(x)) && jump <= base + 2 && !grows && t1 >= 0 && t1 <= 800, [jump.toFixed(1), base.toFixed(1), grows, t1]);
    const ea = seam(true, true);
    const back = ea.shown.findIndex((x, i) => i > at && x !== null);
    check('GP-03  eaten instead: the other copy held hidden for the eat, then drawn on its own trajectory (nothing carried over)',
        ea.shown[at] === null && back > at && ea.shown.slice(back).every((x, i) => Math.abs(x! - ea.nat[back + i]) < 1e-9), [ea.shown[at], back]);
    /* GQ-R03: the largest step a frame of the drawn size from the hand-over on, against the cell's
     * own growth drawn by tile 1 alone (5.3 a frame while it grows) */
    const sizeStep = (s: Array<number | null>, from: number): number => {
        let j = 0;
        for (let i = from; i < s.length; i++) j = Math.max(j, Math.abs(s[i]! - s[i - 1]!));
        return j;
    };
    const gRef = seam(false, false, { grow: true });
    const gSw = seam(true, false, { grow: true });
    const gs0 = gSw.size[at - 1] - gSw.natSize[at - 1];
    const gBase = sizeStep(gRef.size, 1);
    const gStep = sizeStep(gSw.size, at);
    let gOn = -1;
    for (let i = gSw.size.length - 1; i >= at && gOn < 0; i--) if (Math.abs(gSw.size[i] - gSw.natSize[i]) >= 1) gOn = (i + 1 - at) * 16;
    check('GQ-R03 the drawn copy leaves its view while the cell grows (' + gs0.toFixed(1) + ' bigger than the copy shown in its place, the same server size): no size jump (largest step ' +
        gStep.toFixed(1) + ', ' + gBase.toFixed(1) + ' without the hand-over), within 1 of that copy\'s own size ' + gOn + ' ms after (each packet goes on from the size drawn, as for the place)',
    gSw.size.every(Number.isFinite) && gs0 > 10 && gStep <= gBase + 0.5 && gOn >= 0 && gOn <= 800, [gs0.toFixed(1), gStep.toFixed(1), gBase.toFixed(1), gOn]);
    /* GQ-R04: past the copy's interpolation (its last packet 500 ms old) */
    const st = seam(true, false, { stand: true });
    const stStep = sizeStep(st.shown, at);
    let stOn = -1;
    for (let i = st.shown.length - 1; i >= at && stOn < 0; i--) if (Math.abs(st.shown[i]! - st.nat[i]) > 1e-6) stOn = (i + 1 - at) * 16;
    check('GQ-R04 the drawn copy leaves its view, the copy shown in its place 20 off and 500 ms past its last packet: eased over, no step over 5.4 (largest ' + stStep.toFixed(1) + '), on that copy ' + stOn + ' ms after',
        st.shown.every((x): x is number => Number.isFinite(x)) && stStep <= 5.4 && stOn > 0 && stOn <= 80, [stStep.toFixed(1), stOn]);
}

/* the opponent colours, rings and split ranges (compareCells) and the virus ranges come after the
 * frame's hide step: a copy hidden behind its twin and an unverified spectator's cell get none
 * (every packet sets invisible = false again, so before the hide step every copy was counted) */
{
    const cmpBody = srcAst.span('compareCells').trim().replace(/,$/, '');
    vm.runInContext('var _cmp = {' + cmpBody + '};', g);
    Object.assign(g.defaultmapsettings, { oppColors: true, oppRings: true, splitRange: true, dominationRate: 1.33, dominatedRate: 0.75 });
    g.getActiveSpect = () => null;
    /* the world frame step (core/world/frame-step.js) runs the sort, the hide step and compareCells;
     * renderFrame calls it before its phase under the cells (_lmFrameUnderCells) draws the virus ranges
     * and the helpers */
    const step = srcAst.symbol('lmWorldFrameStep');
    const iSort = step.indexOf('LM.sortCells();');
    const iHide = step.indexOf('lmMbFrameHide();');
    const iCmp = step.indexOf('LM.compareCells();');
    const rf = srcAst.body('renderFrame'), under = srcAst.body('_lmFrameUnderCells');
    const iStep = rf.indexOf('lmWorldFrameStep(');
    const iUnder = rf.indexOf('this._lmFrameUnderCells(');
    const iVr = under.indexOf('this.drawVirusesRange(');
    const iHelp = under.indexOf('this.drawHelpers();');
    check('render frame: the hide step runs after sortCells, before compareCells (world frame step), the virus ranges and drawHelpers',
        iSort > 0 && iHide > iSort && iCmp > iHide && iStep > 0 && iUnder > iStep && iVr >= 0 && iHelp > iVr, [iSort, iHide, iCmp, iStep, iUnder, iVr, iHelp].join(','));
    now = load();
    g.window.spects[14]._lmFeedOk = () => false; /* connection 15: not verified */
    /* the next packets: every copy shown again, then the frame */
    for (const c of LM.cells) if (c) c.invisible = false;
    LM.time = now + 16;
    g.lmMbFrameHide();
    Object.assign(LM, { play: true, playerCells: [{}], playerMinMass: 200, playerMaxMass: 200, camMinX: -1e9, camMinY: -1e9, camMaxX: 1e9, camMaxY: 1e9, srvViewMinX: NaN });
    g._cmp.compareCells.call(LM);
    const cacheKeys = ['biggerSTEDCellsCache', 'biggerSTECellsCache', 'biggerCellsCache', 'SSCellsCache', 'smallerCellsCache', 'STECellsCache', 'STEDCellsCache'] as const;
    const ringN = cacheKeys.reduce((a, k) => a + (LM[k] ? LM[k]!.length : 0), 0);
    const big = (c: LcCell): boolean => !!c && !c.removed && !c.isVirus && !c.isPlayerCell && ~~(c.size * c.size * 0.01) > 14;
    const drawnN = LM.cells.filter((c) => big(c) && !c.invisible).length;
    const allN = LM.cells.filter(big).length;
    const unver = LM.cells.filter((c) => big(c) && c.spectator === 15 && !c.isPlayerCellMulti);
    check('opponent rings: one entry per drawn cell, none for hidden copies or an unverified spectator\'s cells',
        ringN === drawnN && allN > drawnN + 50 && unver.length > 0 && unver.every((c) => c.invisible), ringN + ' entries, ' + drawnN + ' drawn, ' + allN + ' copies, ' + unver.length + ' unverified');
    delete g.window.spects[14]._lmFeedOk;
}

/* the last connection closes: the search index lets go of the last frame's cells */
{
    now = load();
    const all = vm.runInContext('_lmMbAll', g) as { cells: unknown[]; n: number };
    const held = all.cells.filter(Boolean).length;
    const sp = g.window.spects;
    g.window.spects = [];
    frame(now + 16);
    const left = all.cells.filter(Boolean).length;
    g.window.spects = sp;
    check('no connection left: the search index holds no cell', held > 100 && left === 0 && all.n === 0, held + ' then ' + left);
}
/* the main copy hidden behind a unit's own cell; the unit's socket closes in the same tick (its
 * cells dropped, no spectator left): the main copy is drawn again at the next frame */
{
    LM.cells.length = 0; LM.removedCells.length = 0;
    const mk = (sp: number, x: number, own: boolean): LcCell => {
        const c: LcCell = {
            id: sp * 4294967296 + 7, spectator: sp, x, y: 0, targetX: x, targetY: 0, size: 80, targetSize: 80, color: '#33ff33', _lmRawColor: '#33ff33',
            isFood: false, removed: false, invisible: false, redrawed: 0, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: own,
            updateTime: now, _lmVX: 0, _lmVY: 0, _cellsIdx: LM.cells.length, _lmSrvName: 'P', removeCell: g._removeCell
        };
        LM.cells.push(c);
        return c;
    };
    const M = mk(0, 0, false);
    const U = mk(2, 2, true);
    g._lmMbFeed[2] = true;
    frame(now + 16); frame(now + 32);
    const before = (M.invisible ? 'H' : 'D') + (U.invisible ? 'H' : 'D');
    const sp = g.window.spects;
    LM.cells = g.lmIdxFilter(LM.cells, '_cellsIdx', (c) => !!c && !(c.spectator > 0));
    g.window.spects = [];
    frame(now + 48);
    const after = M.invisible ? 'H' : 'D';
    frame(now + 64);
    g.window.spects = sp;
    check('last connection closes with a copy hidden behind its cell: the copy is drawn again', before === 'HD' && after === 'D' && !M.invisible && !M._lmMbTwin, before + ' then ' + after);
}

/* eats of one cell up to 120 ms apart (live capture: 99 % of packet ages within 119 ms), the eat
 * animation 80 ms: the other connections' copies stay hidden until their own eat comes (not drawn
 * again in between, no second eat animation) */
now = load(); G = groups();
{
    const liveL: number[] = [];
    const animL: number[] = [];
    for (const grp of G) {
        grp[0].removeCell(true);
        let shown = 0;
        for (let t = 16; t <= 112; t += 16) {
            /* its eat animation is over (the removed-cell loop drops it) */
            if (t === 96 && LM.removedCells[grp[0]._removedIdx!] === grp[0]) g.lmIdxRemove(LM.removedCells, grp[0], '_removedIdx');
            frame(now + t);
            if (live(grp) > 0) shown++;
        }
        for (const c of grp.slice(1)) c.removeCell(true);
        liveL.push(shown); animL.push(anims(grp));
    }
    check('eaten, the other connections\' eats 120 ms later (after the eat animation): not drawn again in between, no second eat animation',
        liveL.every((n) => n === 0) && animL.every((n) => n === 0), 'frames drawn ' + hist(liveL) + ', eat animations ' + hist(animL));
}
/* the drawn copy goes first and the copy it showed goes in the same task (two connections' packets
 * between two frames): no fade while a third copy still sees the cell; all three go: one fade */
{
    const mk = (sp: number, x: number): LcCell => {
        const c: LcCell = {
            id: sp * 4294967296 + 9, spectator: sp, x, y: 0, targetX: x, targetY: 0, size: 60, targetSize: 60, color: '#33ff33', _lmRawColor: '#33ff33',
            isFood: false, removed: false, invisible: false, redrawed: 0, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false,
            updateTime: now, _lmVX: 0, _lmVY: 0, _cellsIdx: LM.cells.length, _lmSrvName: 'P', removeCell: g._removeCell
        };
        LM.cells.push(c);
        return c;
    };
    const three = (drawnBefore: boolean): LcCell[] => {
        LM.cells.length = 0; LM.removedCells.length = 0;
        const all = [mk(1, 0), mk(2, 1), mk(3, 2)];
        frame(now + 16); frame(now + 32);
        /* the hidden copies were drawn on some earlier frame (a split or first-packet double draw) */
        if (drawnBefore) all[1].redrawed = all[2].redrawed = 3;
        return all;
    };
    let all = three(true);
    const st = all.map((c) => c.invisible ? 'H' : 'D').join('');
    all[0].removeCell(); all[2].removeCell();
    const fades = anims(all);
    frame(now + 48);
    check('drawn copy, then the copy it showed leave in one task: no fade, the third copy drawn', st === 'DHH' && fades === 0 && live(all) === 1 && !all[1].invisible, st + ' fades=' + fades + ' live=' + live(all));
    all = three(false);
    all[0].removeCell(); all[2].removeCell(); all[1].removeCell();
    check('every copy leaves in one task, the drawn copy first: one fade', anims(all) === 1, anims(all));
}
/* the eat hold (lmMultiboxPositionTwin: a copy hidden behind an eaten copy stays hidden until its own
 * eat comes, at most LM_MB_EAT_HOLD_MS) in the cases around it: the hand-over to a copy eaten in the
 * same tick, a new cell at the place during the hold, the held copy's connection not feeding or
 * draw-only for a while */
{
    let T = now + 1000000;
    let uid = 0;
    const sps = g.window.spects;
    const mk = (sp: number, x: number, o?: Partial<LcCell>): LcCell => {
        const c: LcCell = Object.assign({
            id: sp * 4294967296 + 500 + (++uid), spectator: sp, x, y: 0, targetX: x, targetY: 0, size: 60, targetSize: 60, color: '#33ff33', _lmRawColor: '#33ff33',
            isFood: false, removed: false, invisible: false, redrawed: 0, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false,
            updateTime: T, _lmVX: 0, _lmVY: 0, _cellsIdx: LM.cells.length, _lmSrvName: 'P', removeCell: g._removeCell
        }, o || {});
        LM.cells.push(c); LM.indexedCells[c.id] = c;
        return c;
    };
    const fresh = (): void => { LM.cells.length = 0; LM.removedCells.length = 0; LM.indexedCells = {}; T += 10000; };
    const st = (cs: LcCell[]): string => cs.map((c) => c.removed ? 'x' : c.invisible ? 'H' : 'D').join('');
    const animEnd = (c: LcCell): void => { if (LM.removedCells[c._removedIdx!] === c) g.lmIdxRemove(LM.removedCells, c, '_removedIdx'); };
    /* A drawn, C and B hidden behind it (B last): A leaves its view and hands the cell to B, B is
     * eaten in the same tick (its eat animation plays), C's eat comes 120 ms later */
    {
        fresh();
        const A = mk(1, 0);
        const C = mk(2, 1);
        const B = mk(3, 2);
        frame(T + 16); frame(T + 32);
        const t0 = T + 32;
        const s0 = st([A, B, C]);
        LM.time = t0 + 4; A.removeCell();
        const handed = A._lmMbHandTo === B && C._lmMbTwin === A;
        LM.time = t0 + 8; B.removeCell(true);
        const an = anims([A, B, C]);
        const tr: string[] = [];
        for (let dt = 16; dt <= 112; dt += 16) { if (dt === 96) animEnd(B); frame(t0 + dt); tr.push(st([A, B, C])); }
        LM.time = t0 + 120; C.removeCell(true);
        check('eat hold: the drawn copy hands the cell to a copy eaten in the same tick: the third copy held behind that eat, one eat animation',
            s0 === 'DHH' && handed && an === 1 && tr.every((s) => s === 'xxH') && anims([C]) === 0, s0 + ' handed=' + handed + ' anim=' + an + ' ' + tr.join(' ') + ' 2nd anim=' + anims([C]));
    }
    /* A eaten, B held; a new cell N takes A's raw id on connection 1, its copy N2 on connection 2
     * farther from N than held B: N drawn once */
    {
        fresh();
        const A = mk(1, 0);
        const B = mk(2, 1);
        frame(T + 16); frame(T + 32);
        const t0 = T + 32;
        LM.time = t0 + 5; A.removeCell(true); frame(t0 + 16);
        T = t0 + 20;
        const N = mk(1, 0, { id: A.id });
        const N2 = mk(2, 2);
        const tr: string[] = [];
        for (let dt = 32; dt <= 96; dt += 16) { frame(t0 + dt); tr.push(st([B, N, N2])); }
        check('eat hold: a new cell at the place during the hold: drawn once, the held copy stays hidden',
            tr.every((s) => s === 'HDH' || s === 'HHD'), tr.join(' '));
    }
    /* A eaten, B held; B's connection stops feeding for a frame (then again), or its unit turns
     * draw-only: B stays hidden for the hold, and is drawn again after it (no eat came) */
    for (const drawOnly of [false, true]) {
        fresh();
        const sp = sps[1];
        if (drawOnly) Object.assign(sp, { player: true, active: true, transformReady: () => true });
        const A = mk(1, 0);
        const B = mk(2, 1);
        frame(T + 16); frame(T + 32);
        const t0 = T + 32;
        const tr: string[] = [];
        LM.time = t0 + 5; A.removeCell(true); frame(t0 + 16);
        sp._lmFeedOk = () => false;
        for (let dt = 32; dt <= 112; dt += 16) {
            if (!drawOnly && dt === 48) delete sp._lmFeedOk;
            if (dt === 96) animEnd(A);
            frame(t0 + dt); tr.push(st([A, B]));
        }
        frame(t0 + 240);
        const after = st([A, B]);
        delete sp._lmFeedOk; delete sp.player; delete sp.active; delete sp.transformReady;
        check('eat hold: the held copy\'s connection ' + (drawOnly ? 'turns draw-only' : 'not feeding for a frame') + ' during the hold: hidden for the hold, drawn after it',
            tr.every((s) => s === 'xH') && after === 'xD', tr.join(' ') + ' after ' + after);
    }
}
/* a connection whose world updates stopped while its socket stays open (stalled): its copies are
 * not drawn and hide no copy of another connection (they would stay frozen, or draw an eaten cell
 * for good) */
{
    now = load();
    const sp = g.window.spects[0];
    sp._lmWorldStamp = () => Date.now() - 5000;
    frame(now + 16);
    const c1 = LM.cells.filter((c) => c && !c.removed && c.spectator === 1 && !c.isPlayerCellMulti);
    const behind = LM.cells.filter((c) => c && !c.removed && c.invisible === true && c._lmMbTwin && c._lmMbTwin.spectator === 1).length;
    /* the Full Map health's "contributing" (spect.js lmFullMapHealth) is this very test */
    const absAgree = g._lmMbFeed[1] === false && g.lmSrcContributes(sp, Date.now()) === false;
    delete sp._lmWorldStamp;
    check('stalled connection (no world update for 5 s): its cells not drawn, no copy hidden behind them; lmSrcContributes (the health contributing test) says the same', c1.length > 0 && c1.every((c) => c.invisible === true) && behind === 0 && absAgree,
        c1.filter((c) => c.invisible !== true).length + ' of ' + c1.length + ' drawn, ' + behind + ' hidden behind them');
    /* a tile 500 ms behind the main socket's world updates while those are fresh (lmSrcStale):
     * stalled too; a page that was busy (every socket late, the main one too) drops nothing */
    now = load();
    sp._lmWorldStamp = () => Date.now() - 500;
    LM._lmLastWorldUpdate = Date.now();
    frame(now + 16);
    const r1 = LM.cells.filter((c) => c && !c.removed && c.spectator === 1 && !c.isPlayerCellMulti);
    const relStalled = r1.length > 0 && r1.every((c) => c.invisible === true && !c._lmMbTwin) && g._lmMbFeed[1] === false && g.lmSrcContributes(sp, Date.now()) === false;
    LM._lmLastWorldUpdate = Date.now() - 450;
    frame(now + 32);
    /* feeds again: each of its cells drawn or hidden behind its twin */
    const busyDrawn = g._lmMbFeed[1] === true && g.lmSrcContributes(sp, Date.now()) === true && r1.every((c) => c.invisible !== true || !!c._lmMbTwin);
    delete sp._lmWorldStamp;
    LM._lmLastWorldUpdate = 0;
    check('tile 500 ms behind the fresh main socket: its cells not drawn (was drawn, frozen, as a second cell)', relStalled, r1.filter((c) => c.invisible !== true).length + ' of ' + r1.length + ' drawn');
    check('every socket late (busy page, main 450 ms old too): the tile\'s cells still drawn', busyDrawn);
    /* verified but no whole world update on its socket yet (_lmWorldStamp 0: not stalled, nothing
     * stopped): no view yet, so it does not contribute (it fed, and health counted it); ready
     * (lmSrcFeeds) all the same; its first update makes it contribute, a stall after that takes it
     * away, the next update brings it back. A spect.js without _lmWorldStamp feeds as before. */
    now = load();
    sp._lmWorldStamp = () => 0;
    frame(now + 16);
    const p1 = LM.cells.filter((c) => c && !c.removed && c.spectator === 1 && !c.isPlayerCellMulti);
    const preBehind = LM.cells.filter((c) => c && !c.removed && c.invisible === true && c._lmMbTwin && c._lmMbTwin.spectator === 1).length;
    const pre = p1.length > 0 && p1.every((c) => c.invisible === true) && preBehind === 0 && g._lmMbFeed[1] === false && g.lmSrcContributes(sp, Date.now()) === false &&
        g.lmSrcFeeds(sp, Date.now()) === true && g._lmMbStalled(sp, Date.now()) === false;
    const preInfo = p1.filter((c) => c.invisible !== true).length + ' of ' + p1.length + ' drawn, ' + preBehind + ' behind, feed ' + g._lmMbFeed[1];
    let w1 = Date.now();
    sp._lmWorldStamp = () => w1;
    frame(now + 32);
    const first = g._lmMbFeed[1] === true && g.lmSrcContributes(sp, Date.now()) === true && p1.every((c) => c.invisible !== true || !!c._lmMbTwin);
    w1 = Date.now() - 5000;
    frame(now + 48);
    const lost = g._lmMbFeed[1] === false && !g.lmSrcContributes(sp, Date.now()) && p1.every((c) => c.invisible === true);
    w1 = Date.now();
    frame(now + 64);
    const back = g._lmMbFeed[1] === true && g.lmSrcContributes(sp, Date.now()) === true && p1.every((c) => c.invisible !== true || !!c._lmMbTwin);
    delete sp._lmWorldStamp;
    frame(now + 80);
    const oldApi = g._lmMbFeed[1] === true && g.lmSrcContributes(sp, Date.now()) === true;
    check('verified, no world update on its socket yet: its cells not drawn, none hidden behind them, not contributing; ready (lmSrcFeeds), not stalled', pre, preInfo);
    check('    ... its first world update: contributes (drawn or behind a twin); stalled after it: not; updates again: contributes again', first && lost && back, [first, lost, back].join());
    check('    ... a spect.js without _lmWorldStamp (older cached copy): feeds as before', oldApi);
    /* a verified, placed multibox unit before its first world update: not contributing, so the
     * hide step draws its cells round it (draw-only, matched with nothing), not "unplaced"; its own
     * cell stays drawn; with a world update it feeds */
    {
        const sps = g.window.spects;
        const u: LcSpect = { number: 1, player: true, _lmFeedOk: () => true, transformReady: () => true, _lmWorldStamp: () => 0 };
        LM.cells.length = 0; LM.removedCells.length = 0;
        const own: LcCell = {
            id: 4294967296 + 7, spectator: 1, x: 0, y: 0, targetX: 0, targetY: 0, size: 80, targetSize: 80, color: '#3366ff', _lmRawColor: '#3366ff',
            isFood: false, removed: false, invisible: false, redrawed: 0, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: true,
            updateTime: Date.now(), _lmVX: 0, _lmVY: 0, _cellsIdx: 0, _lmSrvName: 'U', removeCell: g._removeCell
        };
        LM.cells.push(own);
        g.window.spects = [u];
        frame(now + 96);
        const unitPre = g._lmMbFeed[1] === false && g._lmMbDrawOnly[1] === true && g._lmMbUnplaced[1] !== true && own.invisible !== true;
        u._lmWorldStamp = () => Date.now();
        frame(now + 112);
        const unitFed = g._lmMbFeed[1] === true && g._lmMbDrawOnly[1] !== true && own.invisible !== true;
        g.window.spects = sps;
        LM.cells.length = 0;
        check('verified unit, no world update yet: not contributing, draw-only (not unplaced), its own cell drawn; its first update: feeds', unitPre && unitFed, [unitPre, unitFed].join());
    }
}
/* a copy hidden behind its twin gets a packet (spect.js sets invisible = false on a unit's cells)
 * and leaves its view before the next frame: no removal fade over the live copy (it was drawn
 * fading on top of it) */
{
    const mk = (sp: number, x: number, o?: Partial<LcCell>): LcCell => {
        const c: LcCell = Object.assign({
            id: sp * 4294967296 + 21, spectator: sp, x, y: 0, targetX: x, targetY: 0, size: 60, targetSize: 60, color: '#3333ff', _lmRawColor: '#3333ff',
            isFood: false, removed: false, invisible: false, redrawed: 0, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false,
            updateTime: now, _lmVX: 0, _lmVY: 0, _cellsIdx: LM.cells.length, _lmSrvName: 'Q', removeCell: g._removeCell
        }, o);
        LM.cells.push(c);
        return c;
    };
    LM.cells.length = 0; LM.removedCells.length = 0;
    const a = mk(1, 0);
    const b = mk(2, 2);
    b.redrawed = 3; /* drawn on an earlier frame */
    frame(now + 16); frame(now + 32);
    const hid = b.invisible === true && b._lmMbTwin === a;
    b.invisible = false as boolean; /* its packet */
    b.removeCell();
    check('hidden copy, a packet, then it leaves before the next frame: no removal fade', hid && !LM.removedCells.includes(b) && b.invisible === true && !a.invisible,
        'hidden ' + hid + ', in the removed list ' + LM.removedCells.includes(b));
    /* a seam: connection 1 drops the cell and connection 2 gets it between two frames (nothing hid
     * behind the copy that left): its fade is not drawn over connection 2's copy */
    LM.cells.length = 0; LM.removedCells.length = 0;
    const c = mk(1, 500);
    c.id += 1;
    frame(now + 48); frame(now + 64);
    c.removeCell();
    const d = mk(2, 503, { id: 2 * 4294967296 + 23, _lmVX: undefined, _lmVY: undefined });
    const pushed = LM.removedCells.includes(c);
    frame(now + 80);
    check('seam: a copy leaves while another connection gets the cell between two frames: no fade over it', pushed && c.invisible === true && !d.invisible,
        'in the removed list ' + pushed + ', fade drawn ' + (c.invisible !== true));
    /* the same, the other connection's copy one frame later */
    LM.cells.length = 0; LM.removedCells.length = 0;
    const e = mk(1, 900);
    e.id += 2;
    frame(now + 96); frame(now + 112);
    e.removeCell();
    frame(now + 128);
    const fadeFirst = e.invisible !== true;
    const f = mk(2, 902, { id: 2 * 4294967296 + 25 });
    frame(now + 144);
    check('seam, the other copy a frame later: its fade drawn while no copy is there, not over the copy', fadeFirst && e.invisible === true && !f.invisible, fadeFirst + ' / ' + e.invisible);
    /* no other copy: the fade plays */
    LM.cells.length = 0; LM.removedCells.length = 0;
    const h = mk(1, 1300);
    h.id += 3;
    frame(now + 160); frame(now + 176);
    h.removeCell();
    frame(now + 192);
    check('a copy that leaves with no other copy of the cell: its fade plays', LM.removedCells.includes(h) && h.invisible !== true);
    /* opcode 18: the connection's world is cleared and the server sends every cell again under a
     * new id a tick later: the old copy fades while the cell is not there, not over the new copy */
    LM.cells.length = 0; LM.removedCells.length = 0;
    const k = mk(1, 1700);
    k.id += 4;
    frame(now + 208); frame(now + 224);
    k.removeCell();
    frame(now + 240);
    const fadeK = k.invisible !== true;
    const k2 = mk(1, 1702, { id: 4294967296 + 40, time: now + 250, _lmVX: undefined, _lmVY: undefined });
    frame(now + 256);
    check('opcode 18, the same connection sends the cell again under a new id: the fade of the old copy not drawn over it', fadeK && k.invisible === true && !k2.invisible,
        fadeK + ' / ' + k.invisible + ' / ' + k2.invisible);
    /* a cell of that connection that was there before the copy left is another cell: the fade plays */
    LM.cells.length = 0; LM.removedCells.length = 0;
    const q1 = mk(1, 2100, { id: 4294967296 + 41, time: now + 260 });
    const q2 = mk(1, 2104, { id: 4294967296 + 42, time: now + 260 });
    frame(now + 272); frame(now + 288);
    q1.removeCell();
    frame(now + 304);
    check('a cell of the same connection there before the copy left: the fade plays', LM.removedCells.includes(q1) && q1.invisible !== true && !q2.invisible);
    LM.cells.length = 0; LM.removedCells.length = 0;
}

/* ---------- ghost cells ---------- */
{
    const R = g._ghostR;
    const arcs: Array<[number, number, number]> = [];
    const fctx = {
        beginPath() {}, moveTo() {}, arc(x: number, y: number, r: number) { arcs.push([x, y, r]); },
        fill() {}, drawImage() {}, fillText() {}, save() {}, restore() {}, translate() {}, rotate() {}
    };
    Object.assign(g, { lmSkinsShown: () => false, lmT: (k: string) => k, removeEmojis: (s: string) => s, application: {}, LM_GHOST_TOL0: 60, LM_GHOST_SPEED: 0.5 });
    Object.assign(R, {
        ctx: fctx, scale: 0.1, canvasWidth: 1920, canvasHeight: 1080, camX: 0, camY: 0, pi2: Math.PI * 2,
        getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y }), drawTextAlongArc() {}
    });
    const gh = (x: number, y: number, mass: number): LcGhost => ({ x, y, rawX: x, rawY: y, mass, size: ~~Math.sqrt(100 * mass) });
    function drawn(ghosts: LcGhost[], cells: LcCell[], setup?: () => void): number {
        LM.ghostCells = ghosts; LM.cells = cells; LM.leaderboard = [{ nick: 'Top' }];
        LM.ghostCellsTime = Date.now(); LM.srvViewMinX = LM.srvViewMinY = LM.srvViewMaxX = LM.srvViewMaxY = NaN;
        /* REVISED 2026-11-28: the main socket's world updates fresh (its cells stand for a player only
         * then: lmSrcMainFresh) and the list paired with the board in effect when it came, no board
         * since (lmGhostRowLevel 1), unless the setup says otherwise */
        LM.camMinX = LM.camMinY = LM.camMaxX = LM.camMaxY = NaN; LM._lmLastWorldUpdate = Date.now();
        LM._lmGhostRows = undefined; LM._lmGhostRowsNext = null; LM._lmGhostRowsBad = false; LM._lmGhostRowsSeq = 0; LM._connectSeq = 0;
        g.window.spects = [];
        g._lmMbFeed.length = 0;
        if (setup) setup();
        if (LM._lmGhostRows === undefined) LM._lmGhostRows = LM.leaderboard;
        arcs.length = 0; R.drawGhostCells();
        return arcs.length;
    }
    const top = (): LcGhost[] => [gh(2000, 1000, 5000)];
    const cell = (x: number, y: number, size: number, extra?: Partial<LcCell>): LcCell => Object.assign({
        id: 0, targetX: x, targetY: y, targetSize: size, color: '#000', removed: false, redrawed: 0, isEjected: false,
        isPlayerCell: false, isPlayerCellMulti: false, updateTime: 0, _cellsIdx: 0, removeCell: g._removeCell,
        x, y, size, isFood: false, isVirus: false, invisible: false, spectator: 0
    }, extra || {});
    check('ghost without any cell or coverage: drawn', drawn(top(), []) === 1);
    {
        const events: string[] = [];
        const nativeArcs: Array<[number, number, number]> = [];
        const realArcs: Array<[number, number, number]> = [];
        const oldSkin = g.lmSkinsShown;
        const oldApp = g.application;
        const oldText = R.drawTextAlongArc;
        const oldPoint = R.getLegendWorldAttachedRenderPoint;
        let points = 0;
        const native: Record<string, unknown> & { globalAlpha?: number; shadowBlur?: number } = Object.assign({}, fctx, {
            arc(x: number, y: number, r: number) { nativeArcs.push([x, y, r]); events.push('native arc'); },
            _lmGhostFill() { events.push('reject'); return false; },
            drawImage() { events.push('wrong native skin'); }
        });
        const real: Record<string, unknown> & { globalAlpha?: number; shadowBlur?: number } = Object.assign({}, fctx, {
            arc(x: number, y: number, r: number) { realArcs.push([x, y, r]); events.push('real arc'); },
            fill() { events.push('real fill'); },
            drawImage() { events.push('real skin'); }
        });
        try {
            g.lmSkinsShown = () => true;
            g.application = { getCustomSkin: () => ({}) };
            R.drawTextAlongArc = (ctx, nick) => events.push(ctx === real && nick === 'Top' ? 'real label' : 'wrong label');
            R.getLegendWorldAttachedRenderPoint = (x, y) => { points++; return oldPoint(x, y); };
            R.ctx = native;
            R.drawGhostCells(real);
            check('rejected native ghost mask: same geometry, one point transform, real fill then skin and label',
                points === 1 && JSON.stringify(nativeArcs) === JSON.stringify(realArcs) &&
                native.globalAlpha === 1 && native.shadowBlur === 0 && real.globalAlpha === 1 && real.shadowBlur === 0 &&
                events.join('|') === 'native arc|reject|real arc|real fill|real skin|real label');
        } finally {
            R.ctx = fctx; g.lmSkinsShown = oldSkin; g.application = oldApp; R.drawTextAlongArc = oldText; R.getLegendWorldAttachedRenderPoint = oldPoint;
        }
    }
    check('ghost: the player himself (same server name) hides it', drawn(top(), [cell(2100, 1050, 700, { spectator: 3, _lmSrvName: 'Top' })], () => { g._lmMbFeed[3] = true; }) === 0);
    /* a named ghost: only a cell with its name is his; an unnamed real cell (size 40 or more, of a
     * verified connection) inside its radius is another player and hid it */
    check('ghost with a name: an unnamed cell inside its radius does not hide it', drawn(top(), [cell(2100, 1050, 700)]) === 1);
    check('ghost with a name: an unnamed cell of a verified spectator does not hide it either', drawn(top(), [cell(2100, 1050, 700, { spectator: 3 })], () => { g._lmMbFeed[3] = true; }) === 1);
    check('ghost with a name: the unnamed cell beside his own named cell: hidden (his cell)', drawn(top(), [cell(2100, 1050, 700), cell(2050, 1000, 600, { _lmSrvName: 'Top' })]) === 0);
    check('ghost without a name (an unnamed player\'s row): an unnamed cell there hides it', drawn(top(), [cell(2100, 1050, 700)], () => { LM.leaderboard = [{ nick: '' }]; }) === 0);
    /* REVISED 2026-11-28 (ownership is not identity): my own cells hid any ghost whatever its name.
     * They count for the row the leaderboard marks as mine (id 'isPlayer', the server's own flag:
     * that row's nick is the client's, not the server's name) or with the ghost's name; my unnamed
     * cell under another row of the board is not that player */
    const mine = (): void => { LM.leaderboard = [{ nick: 'Top', id: 'isPlayer' }]; };
    check('ghost of me (the board marks the row as mine): my own unnamed cell hides it', drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true })], mine) === 0);
    check('ghost of a row not marked as mine: my own unnamed cell does not hide it', drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true })]) === 1);
    check('ghost: another named player inside its radius does not hide it', drawn(top(), [cell(2400, 1000, 300, { _lmSrvName: 'someone' })]) === 1);
    check('ghost: a cell of an unverified spectator does not hide it', drawn(top(), [cell(2050, 980, 700, { spectator: 3, _lmSrvName: 'Top' })], () => { g._lmMbFeed[3] = false; }) === 1);
    /* a copy hidden behind its twin is that cell: it counts while the twin is drawn; alone (no drawn
     * copy in front of it) it is a late or stale copy */
    check('ghost: a verified spectator\'s copy hidden behind its drawn twin hides it',
        drawn(top(), [cell(2100, 1050, 700, { spectator: 4, invisible: true, _lmSrvName: 'Top', _lmMbTwin: cell(2100, 1050, 700, { _lmSrvName: 'Top' }) })], () => { g._lmMbFeed[4] = true; }) === 0);
    check('ghost: a verified spectator\'s hidden copy with no drawn copy in front does not hide it',
        drawn(top(), [cell(2100, 1050, 700, { spectator: 4, invisible: true, _lmSrvName: 'Top' })], () => { g._lmMbFeed[4] = true; }) === 1);
    check('ghost of me (the row marked as mine): my own cell hides it whatever its server name', drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true, _lmSrvName: 'srv' })], mine) === 0);
    check('ghost of a row not marked as mine: my own cell of another server name does not hide it', drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true, _lmSrvName: 'srv' })]) === 1);
    /* REVISED 2026-11-28: a unit's own cell hid any ghost whatever its name. The main board marks
     * only the main player's row; a unit's row is known by its name (the unit's server name) */
    check('ghost: a verified unit\'s own cell of another server name does not hide it', drawn(top(), [cell(2030, 1000, 700, { spectator: 2, isPlayerCellMulti: true, _lmSrvName: 'srv' })], () => { g._lmMbFeed[2] = true; }) === 1);
    check('ghost of a verified unit: the unit\'s own cell with the ghost\'s name hides it', drawn(top(), [cell(2030, 1000, 700, { spectator: 2, isPlayerCellMulti: true, _lmSrvName: 'Top' })], () => { g._lmMbFeed[2] = true; }) === 0);
    /* REVISED 2026-11-28 (stale or unverified own evidence): an unverified unit's own cell hid the
     * ghost with its name. Its cells are drawn (and steered) where they may be mirrored or shifted,
     * so that place is no evidence the player is there: the ghost stays drawn, the cell too */
    check('ghost of an unverified unit: the unit\'s own cell with the ghost\'s name does not hide it', drawn(top(), [cell(2030, 1000, 700, { spectator: 2, isPlayerCellMulti: true, _lmSrvName: 'Top' })], () => { g._lmMbFeed[2] = false; }) === 1);
    /* an unverified unit's cells may be mirrored: its own cell of another player is no proof */
    check('ghost: an unverified unit\'s own cell of another name does not hide it', drawn(top(), [cell(2100, 1000, 300, { spectator: 2, isPlayerCellMulti: true, _lmSrvName: 'Other' })], () => { g._lmMbFeed[2] = false; }) === 1);
    check('ghost: an unverified unit\'s unnamed own cell does not hide it', drawn(top(), [cell(2100, 1000, 300, { spectator: 2, isPlayerCellMulti: true })], () => { g._lmMbFeed[2] = false; }) === 1);
    check('ghost: ejected mass (size 45) inside it does not hide it', drawn(top(), [cell(2010, 1000, 45, { isEjected: true })]) === 1);
    check('ghost: a cell of a connection that is gone (not in spects) does not hide it', drawn(top(), [cell(2100, 1000, 300, { spectator: 9, _lmSrvName: 'Top' })]) === 1);
    const mainView = (): void => { LM.srvViewMinX = 0; LM.srvViewMinY = -1000; LM.srvViewMaxX = 5000; LM.srvViewMaxY = 3000; LM._lmLastWorldUpdate = Date.now(); };
    check('ghost inside the main server view without his cell: stale, not drawn', drawn(top(), [], mainView) === 0);
    check('ghost: another player there does not keep a stale ghost', drawn(top(), [cell(2400, 1000, 300, { _lmSrvName: 'someone' })], mainView) === 0);
    check('ghost near the edge of the main view (within the lag margin): drawn', drawn([gh(4950, 1000, 5000)], [], mainView) === 1);
    check('ghost: a list 1 s old shrinks the view by 560 (ghost 400 inside the edge: drawn)', drawn([gh(4600, 1000, 5000)], [], () => { mainView(); LM.ghostCellsTime = Date.now() - 1000; }) === 1);
    check('ghost outside every view: drawn', drawn([gh(-2000, 1000, 5000)], [], mainView) === 1);
    /* fills the array it is given, as Spect._lmServerViewDisplay does */
    const outs: number[][] = [];
    const sp = (ok: boolean, open: boolean, age?: number): LcSpect => ({
        number: 3, _lmFeedOk: () => ok, isSocketOpen: () => open, time: Date.now() - (age || 0),
        _lmServerViewDisplay: (out) => { outs.push(out); const o = out || []; o[0] = 1000; o[1] = 0; o[2] = 4000; o[3] = 2000; return o; }
    });
    check('ghost inside a verified open spectator\'s server view: stale, not drawn', drawn(top(), [], () => { g.window.spects = [sp(true, true)]; }) === 0);
    const two = [sp(true, true), sp(true, true)];
    outs.length = 0; drawn(top(), [], () => { g.window.spects = two; }); drawn(top(), [], () => { g.window.spects = two; });
    check('ghost coverage: every spectator\'s view read into one kept array, frame after frame (no new arrays)',
        outs.length === 4 && Array.isArray(outs[0]) && outs.every((o) => o === outs[0]), outs.length + ' reads');
    check('ghost inside an unverified spectator\'s view (calibrating): drawn', drawn(top(), [], () => { g.window.spects = [sp(false, true)]; }) === 1);
    check('ghost inside a reconnecting spectator\'s view: drawn', drawn(top(), [], () => { g.window.spects = [sp(true, false)]; }) === 1);
    check('ghost list without a time (other servers): coverage not used, drawn', drawn(top(), [], () => { mainView(); LM.ghostCellsTime = 0; }) === 1);
    /* coverage only from a spectator whose view is fresh: its last update at (about) the list's time or later, and recent */
    check('ghost inside a stalled spectator\'s view (last update 550 ms ago, after the list): drawn', drawn(top(), [], () => { g.window.spects = [sp(true, true, 550)]; LM.ghostCellsTime = Date.now() - 600; }) === 1);
    check('ghost inside a spectator\'s view last updated well before the list: drawn', drawn(top(), [], () => { g.window.spects = [sp(true, true, 400)]; }) === 1);
    /* 25 packets per second with a gap of 2.5 ticks: its last update 150 ms before the list still counts */
    check('ghost inside a spectator\'s view last updated 150 ms before the list: stale, not drawn', drawn(top(), [], () => { g.window.spects = [sp(true, true, 150)]; }) === 0);
    check('ghost inside the view of a spectator whose own coverage test says stale: drawn', drawn(top(), [], () => { const o = sp(true, true); o._lmCoverageOk = () => false; g.window.spects = [o]; }) === 1);
    check('ghost: a spectator\'s own coverage test is used when it has one (fresh, covers it)', drawn(top(), [], () => { const o = sp(true, false); o._lmCoverageOk = () => true; g.window.spects = [o]; }) === 0);
    /* the list has not come again for over 3 s: its players may be anywhere */
    check('ghost list past its max age: no ghost drawn', drawn([gh(2000, 1000, 5000), gh(-2000, 1000, 5000)], [], () => { LM.ghostCellsTime = Date.now() - 3500; }) === 0);
    check('ghost list within its max age outside every view: drawn', drawn([gh(-2000, 1000, 5000)], [], () => { mainView(); LM.ghostCellsTime = Date.now() - 2500; }) === 1);
    /* the minimap's ghost block (drawMiniMap) follows the same list age */
    {
        const mm = srcAst.span('if(defaultmapsettings.showMiniMapGhostCells&&!lmGhostListExpired(ogario,Date.now()))');
        let arcsMM = 0;
        const ctxMM = { beginPath() {}, moveTo() {}, arc() { arcsMM++; }, fill() {} };
        const runMM = vm.runInContext('(function (ogario, defaultmapsettings, defaultSettings, r, l, n, o) {' + mm + '})', g) as (
            this: { miniMapCtx: typeof ctxMM; pi2: number },
            lm: { ghostCells: Array<{ x: number; y: number; size: number; inView: boolean; rawX?: number | undefined }>; ghostCellsTime: number },
            dms: { showMiniMapGhostCells: boolean }, ds: Record<string, unknown>, r: number, l: number, n: number, o: number
        ) => void;
        const mmDrawn = (age: number | null, rawX: number | undefined): number => {
            arcsMM = 0;
            const lm = { ghostCells: [{ x: 0, y: 0, size: 500, inView: false, rawX }], ghostCellsTime: age === null ? 0 : Date.now() - age };
            runMM.call({ miniMapCtx: ctxMM, pi2: 2 * Math.PI }, lm, { showMiniMapGhostCells: true }, {}, 7000, 7000, 0.01, 200);
            return arcsMM;
        };
        check('minimap ghosts: a list 2.5 s old drawn', mmDrawn(2500, 0) === 1);
        check('minimap ghosts: a list past its max age (3.5 s) not drawn, as on the game canvas', mmDrawn(3500, 0) === 0);
        check('minimap ghosts: a list without a time or rawX (other servers) drawn', mmDrawn(null, 0) === 1 && mmDrawn(3500, undefined) === 1);
    }
    check('ghost: the cell of a stalled spectator (no world update for 5 s) does not hide it', drawn(top(), [cell(2100, 1050, 700, { spectator: 3, _lmSrvName: 'Top' })], () => {
        g.window.spects = [{ number: 3, _lmFeedOk: () => true, isSocketOpen: () => true, _lmWorldStamp: () => Date.now() - 5000 }]; g.lmMbFrameHide(); }) === 1);
    /* culling: the frame's view box (LM.camMin/Max, the cells' culling), not a box moved to the
     * main player's view when the camera is on a distant unit */
    {
        const cam = (cx: number, cy: number) => () => {
            Object.assign(R, { scale: 1, camX: cx, camY: cy }); LM.viewX = 0; LM.viewY = 0;
            LM.camMinX = cx - 960; LM.camMaxX = cx + 960; LM.camMinY = cy - 540; LM.camMaxY = cy + 540;
        };
        check('ghost culling: camera on a distant controlled unit, a ghost on screen there: drawn', drawn([gh(6100, 6000, 500)], [], cam(6000, 6000)) === 1);
        check('ghost culling: camera on a distant unit, a ghost round the main player (off screen): not drawn', drawn([gh(100, 0, 500)], [], cam(6000, 6000)) === 0);
        check('ghost culling: the frame\'s box framing two players (grown by calMinMax): a ghost between them drawn',
            drawn([gh(3000, 3000, 500)], [], () => { cam(6000, 6000)(); LM.camMinX = -960; LM.camMinY = -540; }) === 1);
        check('ghost culling: no frame box and no valid camera: the main view stands in', drawn([gh(100, 0, 500)], [], () => { cam(NaN, NaN)(); LM.camMinX = NaN; }) === 1);
        Object.assign(R, { scale: 0.1, camX: 0, camY: 0 });
    }
    /* the main server view covers only while the main socket's world updates are fresh */
    check('ghost inside the main server view, main socket stalled (last world update 2 s ago): drawn', drawn(top(), [], () => { mainView(); LM._lmLastWorldUpdate = Date.now() - 2000; }) === 1);
    check('ghost inside the main server view of a new connection without a world update yet: drawn', drawn(top(), [], () => { mainView(); LM._lmLastWorldUpdate = 0; }) === 1);
    check('ghost inside the main server view, its last world update 300 ms before the list: drawn', drawn(top(), [], () => { mainView(); LM._lmLastWorldUpdate = Date.now() - 300; }) === 1);
    /* a source the reconciliation leaves out (stalled) gives no coverage, even with a fresh camera */
    {
        const fresh = (w: number, player?: boolean): LcSpect => ({
            number: 3, player: !!player, _lmFeedOk: () => true, isSocketOpen: () => true, time: Date.now(), _lmCoverageOk: () => true,
            _lmWorldStamp: () => w, _lmServerViewDisplay: (o) => { o[0] = 1000; o[1] = 0; o[2] = 4000; o[3] = 2000; return o; }
        });
        check('ghost inside a tile\'s view, its world 700 ms behind the fresh main socket (lmSrcStale): drawn',
            drawn(top(), [], () => { LM._lmLastWorldUpdate = Date.now(); g.window.spects = [fresh(Date.now() - 700)]; }) === 1);
        check('ghost inside a unit\'s view, no world update for 1.5 s (_lmMbStalled): drawn',
            drawn(top(), [], () => { g.window.spects = [fresh(Date.now() - 1500, true)]; }) === 1);
        check('ghost inside the view of a spectator with packets but no world update yet: drawn',
            drawn(top(), [], () => { g.window.spects = [fresh(0)]; }) === 1);
        check('ghost inside a fresh tile\'s view (world update now): stale, not drawn',
            drawn(top(), [], () => { LM._lmLastWorldUpdate = Date.now(); g.window.spects = [fresh(Date.now())]; }) === 0);
    }
    /* identity: proximity or a nick alone is not the player */
    const unnamed = (): void => { LM.leaderboard = [{ nick: '' }]; };
    check('ghost without a name: an unrelated small unnamed player beside it does not hide it', drawn(top(), [cell(2100, 1000, 200)], unnamed) === 1);
    check('ghost without a name: a named player there does not hide it', drawn(top(), [cell(2100, 1000, 700, { _lmSrvName: 'someone' })], unnamed) === 1);
    check('ghost without a name: two unnamed players there of twice its mass do not hide it', drawn(top(), [cell(2100, 1000, 700), cell(1900, 1000, 700)], unnamed) === 1);
    check('ghost with a name: a smaller player with the same nick does not hide it', drawn(top(), [cell(2100, 1000, 200, { _lmSrvName: 'Top' })]) === 1);
    check('ghost with a name: a far bigger player with the same nick does not hide it', drawn(top(), [cell(2100, 1000, 1000, { _lmSrvName: 'Top' })]) === 1);
    check('ghost with a name: two players of that nick there, twice its mass, do not hide it',
        drawn(top(), [cell(2200, 1000, 700, { _lmSrvName: 'Top' }), cell(1800, 1000, 700, { _lmSrvName: 'Top' })]) === 1);
    /* REVISED 2026-11-28 (being near is not being one player): the split fixtures below had no
     * server colour, and pieces near each other were one player by that alone (two players of the
     * nick touching hid his ghost). A connection gives all cells of one player one server colour
     * (_lmRawColor), so a split's pieces carry it: P is that colour. Without it the same pieces
     * keep the ghost drawn (checked below). My own cells: the row marked as mine. */
    const P = { _lmRawColor: '#33aa11' };
    const four = (extra?: Partial<LcCell>): LcCell[] => [cell(1850, 850, 350, extra), cell(2150, 850, 350, extra), cell(1850, 1150, 350, extra), cell(2150, 1150, 350, extra)];
    check('ghost with a name: the player split in four (his mass together, one server colour) hides it', drawn(top(), four({ _lmSrvName: 'Top', _lmRawColor: P._lmRawColor })) === 0);
    check('ghost with a name: four pieces of the nick without a server colour (maybe four players): drawn', drawn(top(), four({ _lmSrvName: 'Top' })) === 1);
    check('ghost of me split in four: my own cells hide it', drawn(top(), four({ isPlayerCell: true }), mine) === 0);
    /* split with the pieces flown apart: the biggest piece at the ghost holds 0.42 of its mass,
     * three pieces 900 away (out of its radius 707) the rest */
    const spread = (extra?: Partial<LcCell>): LcCell[] => [cell(2000, 1000, 458, extra), cell(2900, 1000, 311, extra), cell(1100, 1000, 311, extra), cell(2000, 1900, 311, extra)];
    check('ghost with a name: the player split, pieces 900 apart (0.42 inside): hidden', drawn(top(), spread({ _lmSrvName: 'Top', _lmRawColor: P._lmRawColor })) === 0);
    check('ghost with a name: those pieces of the nick without a server colour: drawn', drawn(top(), spread({ _lmSrvName: 'Top' })) === 1);
    check('ghost of me split, pieces 900 apart: my own cells hide it', drawn(top(), spread({ isPlayerCell: true }), mine) === 0);
    /* REVISED 2026-11-28: the unit's cells had the name 'u' under the row 'Top' (ownership is not identity) */
    check('ghost of a verified unit split, pieces 900 apart: its own cells hide it',
        drawn(top(), spread({ spectator: 2, isPlayerCellMulti: true, _lmSrvName: 'Top' }), () => { g._lmMbFeed[2] = true; }) === 0);
    check('ghost with a name: those pieces on two connections (none with his mass): drawn',
        drawn(top(), spread({ _lmSrvName: 'Top' }).map((c, i) => Object.assign(c, { spectator: i ? 3 : 0 })), () => { g._lmMbFeed[3] = true; }) === 1);
    check('ghost with a name: only the pieces out of it (none inside): drawn', drawn(top(), spread({ _lmSrvName: 'Top' }).slice(1).concat([cell(2000, 1000, 458)])) === 1);
    check('ghost without a name: unnamed pieces out of it do not count (inside only): drawn', drawn(top(), spread(), unnamed) === 1);
    check('ghost with a name: the pieces of another nick do not count: drawn', drawn(top(), spread({ _lmSrvName: 'Top' }).slice(0, 1).concat(spread({ _lmSrvName: 'other' }).slice(1))) === 1);
    /* two players of one nick: one at the ghost lighter than 0.5, the other away */
    check('ghost with a name: a lighter same-nick player at it, a bigger one 1300 away (within the reach): drawn',
        drawn(top(), [cell(2000, 1000, 400, { _lmSrvName: 'Top' }), cell(3300, 1000, 500, { _lmSrvName: 'Top' })]) === 1);
    check('ghost with a name: a lighter same-nick player at it, another far away (3000): drawn',
        drawn(top(), [cell(2000, 1000, 400, { _lmSrvName: 'Top' }), cell(5000, 1000, 600, { _lmSrvName: 'Top' })]) === 1);
    check('ghost with a name: pieces within the reach far heavier than the ghost: drawn',
        drawn(top(), [cell(2000, 1000, 458, { _lmSrvName: 'Top' }), cell(3000, 1000, 520, { _lmSrvName: 'Top' }), cell(1000, 1000, 520, { _lmSrvName: 'Top' }), cell(2000, 2000, 520, { _lmSrvName: 'Top' })]) === 1);
    /* he ate since the list: 1.36 of the ghost's mass 0.6 s later (one cell) is still him */
    check('ghost with a name: the player 36 % heavier than the ghost 0.6 s after the list (he ate since): hidden',
        drawn(top(), [cell(2050, 1000, 825, { _lmSrvName: 'Top' })], () => { LM.ghostCellsTime = Date.now() - 600; }) === 0);
    check('ghost: my own much smaller cell inside another player\'s ghost does not hide it', drawn(top(), [cell(2100, 1000, 200, { isPlayerCell: true, _lmSrvName: 'me' })]) === 1);
    check('ghost: a verified unit\'s much smaller own cell inside it does not hide it',
        drawn(top(), [cell(2100, 1000, 200, { spectator: 2, isPlayerCellMulti: true, _lmSrvName: 'u' })], () => { g._lmMbFeed[2] = true; }) === 1);
    check('ghost: ten blobs of ejected mass inside it do not hide it',
        drawn(top(), Array.from({ length: 10 }, (_, i) => cell(1900 + 20 * i, 1000, 45, { isEjected: true, _lmSrvName: 'Top' }))) === 1);
    /* the copy that is drawn changes: one connection's copy is enough, copies are not added up */
    const copy = (sp: number, inv?: boolean): LcCell => cell(2050, 1000, 700, { spectator: sp, _lmSrvName: 'Top', invisible: !!inv, _lmMbPosDup: !!inv });
    const feed = (): void => { g._lmMbFeed[3] = g._lmMbFeed[4] = true; };
    check('ghost: the player drawn by the main copy, a tile\'s copy hidden behind it: hidden', drawn(top(), [copy(0), copy(3, true)], feed) === 0);
    check('ghost: the drawn copy changes to the tile\'s (main copy hidden): still hidden', drawn(top(), [copy(0, true), copy(3)], feed) === 0);
    check('ghost: only the tile\'s copy left: still hidden', drawn(top(), [copy(3)], feed) === 0);
    check('ghost: the player seen by three connections (not three times his mass): hidden', drawn(top(), [copy(0), copy(3, true), copy(4, true)], feed) === 0);
    /* REVISED 2026-11-28 (copies on two connections are one cell only by the hide step's match):
     * three drawn copies at one place were one player by being there. Copies the hide step did not
     * match (else two of them would be hidden) may be three players of the nick, each about his
     * mass (fixture 4 of the review): which one he is is not known, the ghost stays drawn */
    check('ghost: the player seen by three connections, each copy drawn (not matched by the hide step): drawn',
        drawn(top(), [copy(0), copy(3), copy(4)], feed) === 1);
    check('ghost: the player seen by three connections, two copies matched behind the drawn one: hidden',
        (() => { const d = copy(0); return drawn(top(), [d, Object.assign(copy(3, true), { _lmMbTwin: d }), Object.assign(copy(4, true), { _lmMbTwin: d })], feed); })() === 0);
    /* removed, stale and hidden observations: a copy the hide step hid counts only behind a drawn
     * copy (the same cell); a late or stale tile copy (hidden, no copy in front) is not the player */
    const twinOf = (tw: LcCell, extra?: Partial<LcCell>): LcCell => Object.assign(cell(tw.x, tw.y, tw.size, { spectator: 3, _lmSrvName: 'Top', invisible: true, _lmMbPosDup: true, _lmMbTwin: tw }), extra || {});
    check('ghost: a removed cell of his still in the list does not hide it', drawn(top(), [cell(2050, 1000, 700, { _lmSrvName: 'Top', removed: true })]) === 1);
    check('ghost: a stale tile copy (hidden by the hide step, no drawn copy in front) does not hide it',
        drawn(top(), [cell(2050, 1000, 700, { spectator: 3, _lmSrvName: 'Top', invisible: true, _lmMbPosDup: true, _lmMbTwin: null })], feed) === 1);
    check('ghost: a hidden copy whose drawn copy was removed does not hide it',
        drawn(top(), [twinOf(cell(2050, 1000, 700, { _lmSrvName: 'Top', removed: true }))], feed) === 1);
    {
        /* the main socket draws the piece inside, the tile hides its copy of it behind that one
         * and draws the three pieces only it sees: the tile's sum is his mass */
        const sp = spread({ _lmSrvName: 'Top' });
        const mainPiece = sp[0];
        /* REVISED 2026-11-28: the tile's pieces carry the tile's server colour of that player (one
         * player's pieces on one connection: one colour; each connection another one) */
        const tile = [twinOf(mainPiece, { _lmRawColor: '#0a0b0c' })].concat(sp.slice(1).map((c) => Object.assign(c, { spectator: 3, _lmRawColor: '#0a0b0c' })));
        check('ghost: a tile\'s hidden copy behind the main copy, with the pieces only the tile sees: hidden', drawn(top(), [mainPiece].concat(tile), feed) === 0);
        check('ghost: those pieces without the hidden copy (none with his mass on one connection): drawn', drawn(top(), [mainPiece].concat(tile.slice(1)), feed) === 1);
    }
    /* identity: one name is not one player. Two pieces are one player's when they lie within half
     * a ghost radius (353 here) of each other's edge; groups are summed per connection */
    check('ghost with a name: a lighter same-nick player at it and another lighter one 1450 away (each under half its mass): drawn',
        drawn(top(), [cell(2000, 1000, 387, { _lmSrvName: 'Top' }), cell(3450, 1000, 316, { _lmSrvName: 'Top' }), cell(3550, 1100, 316, { _lmSrvName: 'Top' })]) === 1);
    check('ghost with a name: two players of the nick, each about its mass (one at it, one split 1500 away): drawn',
        drawn(top(), [cell(2000, 1000, 592, { _lmSrvName: 'Top' }), cell(3500, 1000, 447, { _lmSrvName: 'Top' }), cell(3500, 1600, 447, { _lmSrvName: 'Top' })]) === 1);
    check('ghost with a name: the same two players, the second seen only by a tile: drawn',
        drawn(top(), [cell(2000, 1000, 592, { _lmSrvName: 'Top' }), cell(3500, 1000, 447, { spectator: 3, _lmSrvName: 'Top' }), cell(3500, 1600, 447, { spectator: 3, _lmSrvName: 'Top' })], feed) === 1);
    check('ghost with a name: the player at it, a much lighter same-nick player in the reach: hidden',
        drawn(top(), [cell(2000, 1000, 592, { _lmSrvName: 'Top' }), cell(3500, 1000, 200, { _lmSrvName: 'Top' })]) === 0);
    /* REVISED 2026-11-28: his chained pieces carry his server colour (P), as above */
    const TP = { _lmSrvName: 'Top', _lmRawColor: P._lmRawColor };
    check('ghost with a name: his split chained piece to piece from the one inside out to the reach: hidden',
        drawn(top(), [cell(2000, 1000, 400, TP), cell(2800, 1000, 300, TP), cell(3500, 1000, 300, TP), cell(2000, 1700, 260, TP)]) === 0);
    check('ghost with a name: that chain with one piece of another server colour (another player) breaks: drawn',
        drawn(top(), [cell(2000, 1000, 400, TP), cell(2800, 1000, 300, { _lmSrvName: 'Top', _lmRawColor: '#ff0000' }), cell(3500, 1000, 300, TP), cell(2000, 1700, 260, TP)]) === 1);
    check('ghost with a name: a same-nick piece out in the reach not chained to his (another player) is not added: drawn',
        drawn(top(), [cell(2000, 1000, 458, { _lmSrvName: 'Top' }), cell(2000, 1700, 150, { _lmSrvName: 'Top' }), cell(3600, 1000, 330, { _lmSrvName: 'Top' })]) === 1);
    check('ghost with a name: a same-nick cell heavier than the ghost beside a lighter one at it is not his split: drawn',
        drawn(top(), [cell(2000, 1000, 400, { _lmSrvName: 'Top' }), cell(2900, 1000, 760, { _lmSrvName: 'Top' })]) === 1);
    check('ghost with a name: he ate since the list (one cell heavier than the ghost) and a piece of the nick beside him: hidden',
        drawn(top(), [cell(2000, 1000, 760, { _lmSrvName: 'Top' }), cell(2000, 1900, 200, { _lmSrvName: 'Top' })], () => { LM.ghostCellsTime = Date.now() - 1000; }) === 0);
    /* REVISED 2026-11-28: two drawn copies 10 apart were one cell by where they were; the copies of
     * one cell are the ones the hide step matched (the tile's hidden behind the main one) */
    {
        const heavy = cell(2000, 1000, 760, { _lmSrvName: 'Top' });
        check('ghost with a name: that heavier cell seen by two connections (the hide step matched the copies): hidden',
            drawn(top(), [heavy, cell(2010, 1000, 760, { spectator: 3, _lmSrvName: 'Top', invisible: true, _lmMbPosDup: true, _lmMbTwin: heavy })], () => { feed(); LM.ghostCellsTime = Date.now() - 1000; }) === 0);
        check('ghost with a name: two such cells on two connections not matched (maybe two players): drawn',
            drawn(top(), [cell(2000, 1000, 760, { _lmSrvName: 'Top' }), cell(2010, 1000, 760, { spectator: 3, _lmSrvName: 'Top' })], () => { feed(); LM.ghostCellsTime = Date.now() - 1000; }) === 1);
    }
    check('ghost without a name: two unnamed players inside it far apart, each 0.3 of its mass: drawn',
        drawn(top(), [cell(1400, 1000, 387), cell(2600, 1000, 387)], unnamed) === 1);
    /* REVISED 2026-11-28: the two halves carry his server colour; without it each half alone is
     * about the ghost's mass, so they may be two players: drawn */
    check('ghost without a name: an unnamed player split in two touching pieces inside it (one server colour): hidden',
        drawn(top(), [cell(1800, 1000, 500, P), cell(2300, 1000, 500, P)], unnamed) === 0);
    check('ghost without a name: two touching unnamed cells each about its mass, no server colour: drawn',
        drawn(top(), [cell(1800, 1000, 500), cell(2300, 1000, 500)], unnamed) === 1);
    /* REVISED 2026-11-28 (owning a cell of his name is a hypothesis, weighed like the others): my own
     * cell named Top hid his ghost whatever other player of the nick, of about its mass, was in the
     * reach; that one may be him. Only the board's mark of my row, bracketed by the next board
     * (lmGhostRowLevel 2), says the ghost is mine whoever else is there. */
    const meTop = (): LcCell => cell(2030, 1000, 700, { isPlayerCell: true, _lmSrvName: 'Top' });
    const nickBy = (): LcCell => cell(3400, 1000, 680, { _lmSrvName: 'Top' });
    const bracket = (): void => { mine(); LM._lmGhostRows = LM.leaderboard; LM._lmGhostRowsNext = [{ nick: 'Top', id: 'isPlayer' }]; };
    check('ghost (name only) of me: my own cell of its name, a same-nick player of about its mass in the reach: drawn', drawn(top(), [meTop(), nickBy()]) === 1);
    check('ghost of me, the next board shows my row there too (bracketed): my own cell hides it, that player beside me', drawn(top(), [meTop(), nickBy()], bracket) === 0);
    check('ghost of me, my row before the next board (a hypothesis): my own unnamed cell, a same-nick player of about its mass beside me: drawn',
        drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true }), nickBy()], mine) === 1);
    check('ghost of me, bracketed: my own unnamed cell of another server name hides it', drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true, _lmSrvName: 'srv' })], bracket) === 0);
    /* the next board moved my row: the ghost is mine or the next board's player of that rank (3) */
    const moved = (): void => { bracket(); LM._lmGhostRowsNext = [{ nick: 'Other', id: 0 }]; };
    check('ghost of a row the next board moved (mine or that of Other): my cell and Other of about its mass inside it: drawn',
        drawn(top(), [cell(1900, 1000, 600, { isPlayerCell: true }), cell(2200, 1000, 600, { _lmSrvName: 'Other' })], moved) === 1);
    check('ghost of a row the next board moved: my cell there, Other not: hidden', drawn(top(), [cell(1900, 1000, 600, { isPlayerCell: true }), cell(2200, 1000, 600, { _lmSrvName: 'x' })], moved) === 0);
    check('ghost of a row the next board moved: Other there (split, his colour, pieces out of the ghost too), not me: hidden',
        drawn(top(), [cell(2000, 1000, 458, { _lmSrvName: 'Other', _lmRawColor: '#0a0b0c' }), cell(2700, 1000, 450, { _lmSrvName: 'Other', _lmRawColor: '#0a0b0c' })], moved) === 0);
    check('ghost of a row not known (a board cut short after the list): matched as a list of another server, my own cell of its mass alone inside it: hidden',
        drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true, _lmSrvName: 'srv' })], () => { mine(); LM._lmGhostRowsBad = true; }) === 0);
    /* an own cell and a cell that is not own on that connection are two players, whatever their colour */
    check('ghost (name only) of me: a same-nick cell touching mine in my server colour, each half its mass: drawn (two players)',
        drawn(top(), [cell(1800, 1000, 500, { isPlayerCell: true, _lmSrvName: 'Top', _lmRawColor: '#33aa11' }), cell(2300, 1000, 500, { _lmSrvName: 'Top', _lmRawColor: '#33aa11' })]) === 1);
    /* copies are not added up: my cell and the tile's copy hidden behind it are one cell */
    {
        const pair = (r: number): LcCell[] => { const o = cell(2030, 1000, r, { isPlayerCell: true, _lmSrvName: 'Top' }); return [o, cell(2030, 1000, r, { spectator: 3, _lmSrvName: 'Top', invisible: true, _lmMbPosDup: true, _lmMbTwin: o })]; };
        check('ghost of me: my cell (0.4 of its mass) and its tile copy hidden behind it: not 0.8, drawn', drawn(top(), pair(447), () => { g._lmMbFeed[3] = true; }) === 1);
        check('ghost of me: my cell (0.7 of its mass) and its tile copy: hidden', drawn(top(), pair(592), () => { g._lmMbFeed[3] = true; }) === 0);
    }
    /* stale or older observations of the main connection establish nothing (lmSrcMainFresh, _lmGen) */
    {
        const stall = (ms: number | null) => (): void => { LM._lmLastWorldUpdate = ms === null ? 0 : Date.now() - ms; };
        const his = (): LcCell => cell(2050, 1000, 700, { _lmSrvName: 'Top' });
        check('ghost: the main socket 350 ms after its last world update (fresh): his main cell hides it', drawn(top(), [his()], stall(350)) === 0);
        check('ghost: the main socket stalled (no world update for 600 ms): his frozen main cell does not hide it', drawn(top(), [his()], stall(600)) === 1);
        check('ghost of me (bracketed), the main socket stalled: my own frozen cells do not hide it', drawn(top(), [meTop()], () => { bracket(); stall(600)(); }) === 1);
        check('ghost: the main socket stalled, a fresh tile still sees him: its cell hides it',
            drawn(top(), [his(), cell(2060, 1000, 700, { spectator: 3, _lmSrvName: 'Top' })], () => { stall(600)(); g._lmMbFeed[3] = true; }) === 0);
        check('ghost: a new main connection without a world update yet: its cells do not hide it', drawn(top(), [his()], stall(null)) === 1);
        check('ghost: the main world update comes again: hidden again', drawn(top(), [his()], stall(10)) === 0);
        const gen = () => (): void => { bracket(); LM._connectSeq = 4; LM._lmGhostRowsSeq = 4; };
        check('ghost of me (bracketed): my own cells of the older main connection (_lmGen 3, now 4): drawn', drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true, _lmGen: 3 })], gen()) === 1);
        check('ghost of me (bracketed): my own cells of this connection (_lmGen 4): hidden', drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true, _lmGen: 4 })], gen()) === 0);
        check('ghost: a main cell of his of the older connection (_lmGen 3): drawn', drawn(top(), [cell(2050, 1000, 700, { _lmSrvName: 'Top', _lmGen: 3 })], gen()) === 1);
    }
    /* the board rows of the list (lmGhostRowLevel), in the order the handlers call them: the row
     * of the board in effect when the list came, while nothing says the order changed */
    {
        const B = (...n: string[]): LcLbEntry[] => n.map((x) => (x === 'me' ? { nick: 'Top', id: 'isPlayer' } : { nick: x, id: 0 }));
        const seq = (...steps: Array<'list' | 'cut' | number | LcLbEntry[]>) => (): void => {
            LM._lmGhostRows = null; LM._lmLbConn = undefined;
            for (const st of steps) {
                if (st === 'list') g.lmGhostRowsList(LM);
                else if (st === 'cut') g.lmGhostRowsBoardCut(LM);
                else if (typeof st === 'number') LM._connectSeq = st;
                else { LM.leaderboard = st; g.lmGhostRowsBoard(LM); }
            }
        };
        /* my unnamed cell and another player of about its mass inside the ghost: mine only by my row */
        const me1 = (): LcCell[] => [cell(1900, 1000, 600, { isPlayerCell: true }), cell(2200, 1000, 600, { _lmSrvName: 'x' })];
        check('ghost rows: board, list, the next board alike: my row bracketed, my cells hide it beside another player of its mass', drawn(top(), me1(), seq(B('me'), 'list', B('me'))) === 0);
        check('ghost rows: the next board puts b at my rank (my row moved): b of about its mass there too: drawn',
            drawn(top(), [cell(1900, 1000, 600, { isPlayerCell: true }), cell(2200, 1000, 600, { _lmSrvName: 'b' })], seq(B('me', 'b'), 'list', B('b', 'me'))) === 1);
        check('ghost rows: the list before any board of this connection: no row (my unnamed cell with a same-nick player there): drawn',
            drawn(top(), [cell(2030, 1000, 700, { isPlayerCell: true }), cell(2300, 1000, 650, { _lmSrvName: 'Top' })], seq('list', B('me'))) === 1);
        check('ghost rows: a row named Top before the next board: his named cell hides it', drawn(top(), [cell(2050, 1000, 700, { _lmSrvName: 'Top' })], seq(B('Top'), 'list')) === 0);
        check('ghost rows: the next board reorders (Top or b): Top inside it (the list came just before that board): hidden',
            drawn(top(), [cell(2050, 1000, 700, { _lmSrvName: 'Top' })], seq(B('b', 'Top'), 'list', B('Top', 'b'))) === 0);
        check('ghost rows: the next board reorders: Top and b both there, each about its mass: drawn',
            drawn(top(), [cell(2050, 1000, 600, { _lmSrvName: 'Top' }), cell(2400, 1000, 600, { _lmSrvName: 'b' })], seq(B('b', 'Top'), 'list', B('Top', 'b'))) === 1);
        /* one row named, the other unnamed (3): that name or none */
        const mix = seq(B(''), 'list', B('Top'));
        check('ghost rows: an unnamed row, then Top at that rank: Top there (pieces out of it too, his colour): hidden',
            drawn(top(), [cell(2000, 1000, 458, { _lmSrvName: 'Top', _lmRawColor: '#0a0b0c' }), cell(2700, 1000, 450, { _lmSrvName: 'Top', _lmRawColor: '#0a0b0c' })], mix) === 0);
        check('ghost rows: an unnamed row, then Top: an unnamed player inside it: hidden', drawn(top(), [cell(2050, 1000, 700)], mix) === 0);
        check('ghost rows: an unnamed row, then Top: a player of another name inside it: drawn', drawn(top(), [cell(2050, 1000, 700, { _lmSrvName: 'b' })], mix) === 1);
        check('ghost rows: a board cut short after the list: my row not known (bracket broken): drawn', drawn(top(), me1(), seq(B('me'), 'list', 'cut', B('me'))) === 1);
        check('ghost rows: an empty board: no row for the ghost: my row not known: drawn', drawn(top(), me1(), seq(B('me'), [], 'list')) === 1);
        check('ghost rows: a board longer than the list (the player count): rows kept (bracketed)', drawn(top(), me1(), seq(B('me', 'b', 'c'), 'list', B('me', 'b', 'd'))) === 0);
        check('ghost rows: reconnect after the list: its rows not known: drawn', drawn(top(), me1(), seq(B('me'), 'list', B('me'), 5)) === 1);
    }
    /* REVISED 2026-11-28 (FM-02): the label and skin of a drawn ghost are its player's by the
     * matcher's evidence (lmGhostName: the list's own row at level 1 or 2), not the current board's
     * row of its rank (Beta's skin was drawn at Alpha's ghost after they swapped ranks); not known:
     * the generic label (lmT 'game2.ghostCell'), no skin looked up. Ghosts are drawn on the 2D
     * canvas in both renderers (drawGhostCells: the WebGL layer draws none). */
    {
        const texts: string[] = [];
        const skins: string[] = [];
        let imgs = 0;
        const saved = { arc: R.drawTextAlongArc, img: fctx.drawImage, shown: g.lmSkinsShown, app: g.application };
        R.drawTextAlongArc = (_ctx, t) => { texts.push(t || ''); };
        fctx.drawImage = () => { imgs++; };
        g.lmSkinsShown = () => true;
        g.application = { getCustomSkin: (n: string) => { skins.push(n); return {}; } };
        const info = (ghosts: LcGhost[], setup?: () => void): string => {
            texts.length = 0; skins.length = 0; imgs = 0;
            const n = drawn(ghosts, [], setup);
            return n + ' ' + texts.join('|') + ' ' + skins.join('|') + ' ' + imgs;
        };
        const GG = 'game2.ghostCell';
        check('ghost label: the list\'s row, no board since (1): its name and skin', info(top()) === '1 Top Top 1', info(top()));
        check('ghost label: the next board shows the same row (2): its name and skin',
            info(top(), () => { LM._lmGhostRows = LM.leaderboard; LM._lmGhostRowsNext = [{ nick: 'Top' }]; }) === '1 Top Top 1');
        check('ghost label: bracketed, a later board puts Other at that rank: still Top (no flip with the current board)',
            info(top(), () => { LM._lmGhostRows = LM.leaderboard; LM._lmGhostRowsNext = [{ nick: 'Top' }]; LM.leaderboard = [{ nick: 'Other' }]; }) === '1 Top Top 1');
        check('ghost label: the next board puts Other at that rank (3: Top or Other): the generic ghost, no skin looked up, still drawn',
            info(top(), () => { LM._lmGhostRows = LM.leaderboard; LM._lmGhostRowsNext = [{ nick: 'Other' }]; LM.leaderboard = LM._lmGhostRowsNext; }) === '1 ' + GG + '  0');
        check('ghost label: a board cut short after the list: generic', info(top(), () => { LM._lmGhostRowsBad = true; }) === '1 ' + GG + '  0');
        check('ghost label: the list before any board of this connection (no rows), a board now: generic, not the board\'s row 1',
            info(top(), () => { LM._lmGhostRows = null; }) === '1 ' + GG + '  0');
        check('ghost label: the rows of an older connection (3, now 4): generic', info(top(), () => { LM._lmGhostRowsSeq = 3; LM._connectSeq = 4; }) === '1 ' + GG + '  0');
        check('ghost label: a list longer than the board: generic for both', info([gh(2000, 1000, 5000), gh(-2000, 1000, 5000)]) === '2 ' + GG + '|' + GG + '  0');
        check('ghost label: an unnamed player\'s row: no name, no skin', info(top(), () => { LM.leaderboard = [{ nick: '' }]; }) === '1   0');
        check('ghost label: a nick field on an opcode-69 record is no identity (generic when its row is not known)',
            info([Object.assign(gh(2000, 1000, 5000), { nick: 'Stale' })], () => { LM._lmGhostRowsBad = true; }) === '1 ' + GG + '  0');
        check('ghost label: another server\'s list naming its records (Senpa: name): that name and skin',
            info([{ x: 2000, y: 1000, size: 700, mass: 0, name: 'Sen', cid: 4 }], () => { LM._lmGhostRows = null; }) === '1 Sen Sen 1');
        check('ghost label: skins off: the name, no skin looked up', info(top(), () => { g.lmSkinsShown = () => false; }) === '1 Top  0');
        R.drawTextAlongArc = saved.arc; fctx.drawImage = saved.img; g.lmSkinsShown = saved.shown; g.application = saved.app;
    }
    check('ghost with a name: ejected mass of a lighter same-nick player at it does not make up his mass: drawn',
        drawn(top(), [cell(2000, 1000, 470, { _lmSrvName: 'Top' })].concat(Array.from({ length: 20 }, (_, i) => cell(1500 + 50 * i, 1300, 120, { isEjected: true, _lmSrvName: 'Top' })))) === 1);
    /* the list's age: what he ate since. 1.25 of the ghost's mass for a list just come, up to 1.5 */
    const aged = (ms: number) => (): void => { LM.ghostCellsTime = Date.now() - ms; };
    check('ghost list just come: a same-nick player 1.4 times its mass at it is not him: drawn', drawn(top(), [cell(2000, 1000, 837, { _lmSrvName: 'Top' })], aged(0)) === 1);
    check('ghost list just come: my own cell 1.4 times its mass: drawn', drawn(top(), [cell(2000, 1000, 837, { isPlayerCell: true })], aged(0)) === 1);
    check('ghost list just come: the player 1.2 times its mass: hidden', drawn(top(), [cell(2000, 1000, 775, { _lmSrvName: 'Top' })], aged(0)) === 0);
    check('ghost list 1 s old: the player 1.45 times its mass (he ate since): hidden', drawn(top(), [cell(2000, 1000, 851, { _lmSrvName: 'Top' })], aged(1000)) === 0);
    check('ghost list 2.5 s old: a same-nick player 1.6 times its mass: drawn', drawn(top(), [cell(2000, 1000, 894, { _lmSrvName: 'Top' })], aged(2500)) === 1);
    check('ghost list without a time (other servers): the bound is 1.5', drawn(top(), [cell(2000, 1000, 851, { _lmSrvName: 'Top' })], () => { LM.ghostCellsTime = 0; }) === 0);
    check('ghost bound by the list\'s age: 1.25 fresh, 1.4 at 0.6 s, 1.5 from 1 s',
        typeof g.lmGhostMassMax === 'function' && g.lmGhostMassMax(0) === 1.25 && Math.abs(g.lmGhostMassMax(600) - 1.4) < 1e-9 && Math.abs(g.lmGhostMassMax(1000) - 1.5) < 1e-9 && g.lmGhostMassMax(5000) === 1.5 && g.lmGhostMassMax(NaN) === 1.5);
    /* The six identity fixtures of the 2026-11-28 Full Map review: ghost X at (0, 0), radius 100 (mass
     * 100), its list just come (upper bound 1.25), four connection slots (0 main, 1-3 spectators that
     * feed unless said). c(x, size, connection, extra): a cell of server name X at (x, 0). Each runs
     * through _lmGhostMatch called directly (as in the review: _lmGhostHit[0] 1 hidden, 0 drawn) and
     * through the real drawGhostCells. The distinct players of fixtures 3 and 4 are the fixture's
     * ground truth, not something the protocol says: without evidence that the cells are one player
     * (one server colour on one connection, a copy the hide step matched) the ghost stays drawn. */
    {
        const X = (): LcGhost[] => [gh(0, 0, 100)];
        const c = (x: number, size: number, spectator?: number, extra?: Partial<LcCell>): LcCell => cell(x, 0, size, Object.assign({ spectator: spectator || 0, _lmSrvName: 'X' }, extra || {}));
        const slots = (off: number[] | null | undefined, lb?: LcLbEntry): void => {
            LM.leaderboard = [lb || { nick: 'X' }];
            for (let s = 1; s <= 3; s++) g._lmMbFeed[s] = !(off && off.indexOf(s) >= 0);
        };
        const direct = (cells: LcCell[], off?: number[] | null, lb?: LcLbEntry): number => {
            slots(off, lb);
            g._lmGhostX[0] = 0; g._lmGhostY[0] = 0; g._lmGhostR2[0] = 100 * 100; g._lmGhostKind[0] = 1; g._lmGhostNames[0] = 'X';
            if (g._lmGhostMe) g._lmGhostMe[0] = lb && lb.id === 'isPlayer' ? 1 : 0;
            if (g._lmGhostGen) g._lmGhostGen.fill(NaN);
            g._lmGhostMatch(cells, 1, 100, 4, 1.25);
            return g._lmGhostHit[0];
        };
        const fix6: Array<[string, () => LcCell[], number[] | null, number]> = [
            ['1 c(0,100): the player himself', () => [c(0, 100)], null, 1],
            ['2 no cells', () => [], null, 0],
            ['3 c(-60,60), c(60,60): two players of the nick on one connection', () => [c(-60, 60), c(60, 60)], null, 0],
            ['4 c(-45,80,1), c(45,80,2): two players on two connections', () => [c(-45, 80, 1), c(45, 80, 2)], null, 0],
            ['5 c(0,100,0) my own cell named Y', () => [c(0, 100, 0, { isPlayerCell: true, _lmSrvName: 'Y' })], null, 0],
            ['6 c(0,100,2) a unit\'s own cell, its connection not feeding', () => [c(0, 100, 2, { isPlayerCellMulti: true })], [2], 0]
        ];
        const res: string[] = [];
        for (const [name, cells, off, hit] of fix6) {
            const d = direct(cells(), off);
            const r = drawn(X(), cells(), () => slots(off));
            res.push(name.slice(0, 1) + ':' + d + '/' + (1 - r));
            check('ghost fixture ' + name + ': ' + (hit ? 'hidden' : 'drawn') + ' (_lmGhostMatch)', d === hit, '_lmGhostHit ' + d);
            check('ghost fixture ' + name + ': ' + (hit ? 'hidden' : 'drawn') + ' (drawGhostCells)', r === 1 - hit, r + ' drawn');
        }
        console.log('      ghost fixtures (hit _lmGhostMatch/drawGhostCells): ' + res.join(' '));
        /* the evidence that does make them one player */
        const col = (k: string): Partial<LcCell> => ({ _lmRawColor: k });
        check('ghost fixture 3 with one server colour on both pieces (one player split, the connection says so): hidden',
            direct([c(-60, 60, 0, col('#aa1100')), c(60, 60, 0, col('#aa1100'))]) === 1);
        check('ghost fixture 3 with two server colours (two players): drawn', direct([c(-60, 60, 0, col('#aa1100')), c(60, 60, 0, col('#0011aa'))]) === 0);
        check('ghost fixture 3, colour known on one piece only: drawn', direct([c(-60, 60, 0, col('#aa1100')), c(60, 60, 0)]) === 0);
        {
            const a = c(0, 80, 1, col('#aa1100'));
            const b = c(0, 80, 2, { _lmRawColor: '#33cc00', invisible: true, _lmMbPosDup: true, _lmMbTwin: a });
            check('ghost fixture 4 as one cell the hide step matched (the copy on 2 hidden behind the one on 1): hidden', direct([a, b]) === 1);
            /* a tile's copy of one cell says nothing of the cell beside it on that tile (no transitive link) */
            const n = c(150, 80, 2);
            check('ghost: a cell beside a matched copy on its tile is not linked through that copy: drawn', direct([a, b, n]) === 0);
        }
        /* 3.1 of the review: two players of one nick and ONE server colour touching on one connection
         * are what that connection shows of a split player (it gives no owner id; raw cell ids are per
         * cell): not told apart, they stay one player (hidden, as fixture 3 with one colour above; the
         * alternative drew a ghost over every split player). Another connection that shows them in two
         * server colours (it gives each player its own) says they are two: drawn. */
        {
            const a1 = c(-60, 60, 0, col('#123456'));
            const b1 = c(60, 60, 0, col('#123456'));
            const cp = (o: LcCell, k: string): LcCell => c(o.x, 60, 2, { _lmRawColor: k, invisible: true, _lmMbPosDup: true, _lmMbTwin: o });
            check('ghost 3.1: same nick and colour #123456 touching on one connection (a split, or two players: not told apart): hidden', direct([a1, b1]) === 1);
            check('ghost 3.1: a tile shows their copies in two colours (two players): drawn', direct([a1, b1, cp(a1, '#aa0000'), cp(b1, '#00aa00')]) === 0);
            check('ghost 3.1: a tile shows both copies in one colour (his split): hidden', direct([a1, b1, cp(a1, '#aa0000'), cp(b1, '#aa0000')]) === 1);
            const a2 = c(-60, 60, 0, col('#111111'));
            const b2 = c(60, 60, 0, col('#222222'));
            check('ghost 3.1: a tile\'s two pieces of one colour behind two players of two colours here: drawn', direct([a2, b2, cp(a2, '#333333'), cp(b2, '#333333')]) === 0);
        }
        /* FM-01 (2026-11-28 final recheck): mixed-direction twins. Two touching cells of radius 60 of
         * the nick, each seen by connections A and B (four observations of two cells). Which copy of
         * each cell is drawn (the hide step's choice) is no evidence of who the cell is: for one set of
         * observations the verdict must not change with it, nor with the order of the cells, nor with
         * the connection numbers. The colours were kept per connection and side, so with one cell
         * drawn from A and the other from B the two colours of B fell in two buckets: hidden. */
        {
            const perms = <T>(a: T[]): T[][] => a.length < 2 ? [a] : a.flatMap((x, i) => perms(a.slice(0, i).concat(a.slice(i + 1))).map((p) => [x].concat(p)));
            /* colours: [A piece 1, A piece 2], [B piece 1, B piece 2]; via: per cell the connection whose
             * copy is drawn (the other hidden behind it) */
            const pair = (cA: [string, string], cB: [string, string], conns: [number, number], via: [number, number], extra?: [number, [string, string]]): LcCell[] => {
                const out: LcCell[] = [];
                for (let i = 0; i < 2; i++) {
                    const x = i ? 60 : -60;
                    const a = c(x, 60, conns[0], col(cA[i]));
                    const b = c(x, 60, conns[1], col(cB[i]));
                    const [dr, hd] = via[i] === 0 ? [a, b] : [b, a];
                    Object.assign(hd, { invisible: true, _lmMbPosDup: true, _lmMbTwin: dr });
                    out.push(a, b);
                    if (extra) {
                        const e = c(x, 60, extra[0], col(extra[1][i]));
                        Object.assign(e, { invisible: true, _lmMbPosDup: true, _lmMbTwin: dr });
                        out.push(e);
                    }
                }
                return out;
            };
            const VIAS: Array<[number, number]> = [[0, 0], [0, 1], [1, 0], [1, 1]];
            const rows: Array<[string, [string, string], [string, string], number]> = [
                ['A one colour, B two colours (two players)', ['#aa0000', '#aa0000'], ['#0000aa', '#00aa00'], 0],
                ['A one colour, B one colour (one player split)', ['#aa0000', '#aa0000'], ['#0000aa', '#0000aa'], 1],
                ['A two colours, B one colour (two players)', ['#aa0000', '#00aa00'], ['#0000aa', '#0000aa'], 0],
                ['A two colours, B two colours (two players)', ['#aa0000', '#00aa00'], ['#0000aa', '#00aa00'], 0]
            ];
            const table: string[] = [];
            for (const [name, cA, cB, want] of rows) {
                for (const conns of [[1, 2], [2, 1], [0, 3]] as Array<[number, number]>) {
                    const seen: Record<string, string> = {};
                    let bad = 0;
                    let runs = 0;
                    for (const via of VIAS) {
                        for (const order of perms([0, 1, 2, 3])) {
                            const cells = pair(cA, cB, conns, via);
                            const d = direct(order.map((k) => cells[k]));
                            seen[via.join('')] = (seen[via.join('')] || '') + d;
                            runs++;
                            if (d !== want) bad++;
                        }
                    }
                    const same = VIAS.every((v) => seen[v.join('')] === seen['00']);
                    check('ghost FM-01 ' + name + ', connections ' + conns.join('/') + ': ' + (want ? 'hidden' : 'drawn') + ' for every drawn copy (same / mixed direction) and input order (' + runs + ')',
                        bad === 0 && same, bad + ' wrong; ' + VIAS.map((v) => v.join('') + ':' + seen[v.join('')].slice(0, 4)).join(' '));
                    if (conns[0] === 1) table.push(name.split(' (')[0] + ': same ' + direct(pair(cA, cB, conns, [0, 0])) + '/' + direct(pair(cA, cB, conns, [1, 1])) + ' mixed ' + direct(pair(cA, cB, conns, [0, 1])) + '/' + direct(pair(cA, cB, conns, [1, 0])));
                }
                /* the same through the real drawGhostCells (1 drawn), the mixed direction */
                const r = drawn(X(), pair(cA, cB, [1, 2], [0, 1]), () => slots(null));
                check('ghost FM-01 ' + name + ', mixed direction (drawGhostCells): ' + (want ? 'hidden' : 'drawn'), r === 1 - want, r + ' drawn');
            }
            console.log('      ghost FM-01 (_lmGhostHit; 1 hidden): ' + table.join(' | '));
            /* a third connection C behind the drawn copy of each cell (one colour on C): B's two colours
             * still say two players, whichever of A and B draws each cell */
            for (const via of VIAS) {
                check('ghost FM-01 three connections, B two colours, C one colour, drawn via ' + via.join('') + ': drawn',
                    direct(pair(['#aa0000', '#aa0000'], ['#0000aa', '#00aa00'], [1, 2], via, [3, ['#550055', '#550055']])) === 0);
                check('ghost FM-01 three connections, one colour on each, drawn via ' + via.join('') + ': hidden',
                    direct(pair(['#aa0000', '#aa0000'], ['#0000aa', '#0000aa'], [1, 2], via, [3, ['#550055', '#550055']])) === 1);
            }
        }
        /* a player across a tile seam: part of him only one tile sees, part only another (no copy the
         * hide step matched), 0.4 of the ghost's mass on each connection: of about his mass together,
         * he may be the ghost's player (kept drawn; this never hides a ghost). Joined across the two
         * by one server colour; agar.io gives each connection its own colour for a player, so with two
         * colours the two parts are not told to be one player (residual: hidden) */
        {
            const me0 = (): LcCell => c(0, 100, 0, col('#aa1100'));
            const at = (o: LcCell, y: number): LcCell => Object.assign(o, { y });
            check('ghost seam: a same-nick player of 0.8 its mass split over two tiles (0.4 on each, one colour) beside him: drawn',
                direct([me0(), at(c(180, 63, 1, col('#00aa11')), -40), at(c(180, 63, 2, col('#00aa11')), 40)]) === 0);
            check('ghost seam: the same in two colours (not told to be one player; residual): hidden',
                direct([me0(), at(c(180, 63, 1, col('#00aa11')), -40), at(c(180, 63, 2, col('#1100aa')), 40)]) === 1);
            check('ghost seam: those two pieces far apart (two lighter players): hidden',
                direct([me0(), at(c(160, 63, 1, col('#00aa11')), -150), at(c(160, 63, 2, col('#00aa11')), 150)]) === 1);
            const t1 = at(c(180, 63, 1, col('#00aa11')), -40);
            check('ghost seam: the second piece is the copy of the first (hidden behind it): one cell of 0.4: hidden',
                direct([me0(), t1, at(c(180, 63, 2, { _lmRawColor: '#00aa11', invisible: true, _lmMbPosDup: true, _lmMbTwin: t1 }), -40)]) === 1);
        }
        /* the cap counts cells, not their copies: his player and 48 small pieces of the nick (one chain far
         * heavier than him: no player of his mass), each seen by three connections (144 copies) */
        {
            const many = [c(0, 100, 0, col('#aa1100'))];
            for (let i = 0; i < 48; i++) {
                const d = Object.assign(c(-105 + (i % 8) * 30, 41, 0, col('#0000aa')), { y: 140 + ((i / 8) | 0) * 15 });
                many.push(d);
                for (const sp of [1, 2]) many.push(Object.assign(c(d.x, 41, sp, { _lmRawColor: '#00aa0' + sp, invisible: true, _lmMbPosDup: true, _lmMbTwin: d }), { y: d.y }));
            }
            check('ghost cap: his player and 48 pieces each seen by 3 connections (145 candidates, 49 cells): judged, hidden', direct(many) === 1);
            const more = many.slice();
            for (let i = 0; i < 80; i++) more.push(Object.assign(c(-110 + (i % 10) * 24, 41, 0, col('#0000aa')), { y: -130 - ((i / 10) | 0) * 10 }));
            check('ghost cap: 129 cells near it: not judged, drawn (bounded)', direct(more) === 0);
        }
        check('ghost fixture 5 when the leaderboard marks the row as mine (isPlayer): hidden whatever the server name',
            direct([c(0, 100, 0, { isPlayerCell: true, _lmSrvName: 'Y' })], null, { nick: 'X', id: 'isPlayer' }) === 1);
        check('ghost fixture 5 with my own cell of the ghost\'s name: hidden', direct([c(0, 100, 0, { isPlayerCell: true })]) === 1);
        check('ghost fixture 5: a verified unit\'s own cell named Y: drawn', direct([c(0, 100, 2, { isPlayerCellMulti: true, _lmSrvName: 'Y' })]) === 0);
        check('ghost fixture 6 with the unit\'s connection feeding: hidden', direct([c(0, 100, 2, { isPlayerCellMulti: true })]) === 1);
        /* the hide step's own verdict (the real lmMbFrameHide fills _lmMbFeed): a unit that is not
         * verified (CONFLICTED, its cells drawn where they may be mirrored), stalled, of an older
         * socket generation or removed says nothing of the ghost; its own cell stays drawn */
        {
            const unit = (o?: Partial<LcSpect>): LcSpect => Object.assign({
                number: 2, player: true, connectionGeneration: 5, _lmFeedOk: () => true, isSocketOpen: () => true,
                transformReady: () => true, _lmWorldStamp: () => Date.now(), time: Date.now()
            }, o || {});
            const run = (sp: LcSpect, extra?: Partial<LcCell>): [number, boolean] => {
                const own = c(0, 100, 2, Object.assign({ isPlayerCellMulti: true, _lmGen: 5 }, extra || {}));
                const n = drawn(X(), [own], () => { LM.leaderboard = [{ nick: 'X' }]; g.window.spects = [sp]; g.lmMbFrameHide(); });
                return [n, own.invisible === true];
            };
            const ok = (r: [number, boolean], n: number): boolean => r[0] === n && r[1] === false;
            check('ghost: a verified fresh unit\'s own cell (hide step): hidden, the cell drawn', ok(run(unit()), 0), run(unit()).join());
            check('ghost: an unverified (CONFLICTED, draw-only) unit\'s own cell: ghost drawn, the cell drawn', ok(run(unit({ _lmFeedOk: () => false })), 1), run(unit({ _lmFeedOk: () => false })).join());
            check('ghost: a stalled unit\'s own cell (no world update for 5 s): ghost drawn, the cell drawn', ok(run(unit({ _lmWorldStamp: () => Date.now() - 5000 })), 1));
            check('ghost: a unit\'s own cell of an older socket generation: ghost drawn', run(unit(), { _lmGen: 4 })[0] === 1);
            check('ghost: a unit\'s removed own cell: ghost drawn', run(unit(), { removed: true })[0] === 1);
        }
        /* The other path: a ghost with no cell proven his is stale only inside fresh verified
         * coverage. Inside the view of a stalled or unverified connection (fixture 6's own unit
         * among them) each fixture keeps its identity verdict: neither path hides it. Inside the
         * fresh main view every fixture is hidden: that view has every cell there, so either his
         * cells are drawn (fixture 1, and 3 / 4 if one of those is him) or he is not there. */
        {
            const view = (o?: Partial<LcSpect>): LcSpect => Object.assign({
                number: 3, player: true, connectionGeneration: 5, _lmFeedOk: () => true, isSocketOpen: () => true, transformReady: () => true,
                _lmWorldStamp: () => Date.now(), time: Date.now(), _lmCoverageOk: () => true,
                _lmServerViewDisplay: (out: number[]) => { out[0] = -2000; out[1] = -2000; out[2] = 2000; out[3] = 2000; return out; }
            }, o || {});
            const covered = (sp: LcSpect): string => fix6.map(([, cells, off]) => 1 - drawn(X(), cells(), () => { g.window.spects = [sp]; slots(off); g._lmMbFeed[sp.number] = false; })).join('');
            const ident = fix6.map((f) => f[3]).join('');
            const st = covered(view({ _lmWorldStamp: () => Date.now() - 5000 }));
            const un = covered(view({ _lmFeedOk: () => false }));
            check('ghost fixtures inside a stalled unit\'s fresh-camera view: identity verdicts only (' + ident + ')', st === ident, st);
            check('ghost fixtures inside an unverified unit\'s view: identity verdicts only (' + ident + ')', un === ident, un);
            check('ghost fixture 6 inside its own stalled unit\'s view: drawn', drawn(X(), fix6[5][1](), () => { g.window.spects = [view({ number: 2, _lmWorldStamp: () => Date.now() - 5000 })]; slots([2]); }) === 1);
            const mv = fix6.map(([, cells, off]) => 1 - drawn(X(), cells(), () => { slots(off); LM.srvViewMinX = LM.srvViewMinY = -2000; LM.srvViewMaxX = LM.srvViewMaxY = 2000; LM._lmLastWorldUpdate = Date.now(); })).join('');
            check('ghost fixtures inside the fresh main view: all hidden (his cells there, or he is not)', mv === '111111', mv);
            LM.srvViewMinX = LM.srvViewMinY = LM.srvViewMaxX = LM.srvViewMaxY = NaN; LM._lmLastWorldUpdate = 0;
            const spSrc = _lmReadSource(_lmResolvePath('ogario/spect.js'));
            const feedFn = new Function('return ({' + spSrc.slice(spSrc.indexOf('    _lmFeedOk() {'), spSrc.indexOf('    /** @param {\'WAITING_BORDER\'', spSrc.indexOf('    _lmFeedOk() {'))) + '})._lmFeedOk;')() as () => boolean;
            const shutSock = { readyState: 1 };
            const shedTile = view({ number: 3, tile: 0, player: false, socket: shutSock, _lmTQShut: shutSock, mapOffsetFixed: true, integrity: true, _lmOri: 'VERIFIED', _lmFeedOk: feedFn });
            shedTile._lmCoverageOk = (tNow: number) => shedTile._lmFeedOk!() && tNow - shedTile._lmWorldStamp!() <= 3000;
            const shRes = covered(shedTile);
            shedTile._lmTQShut = null;
            const okRes = fix6.map(([, cells, off]) => 1 - drawn(X(), cells(), () => { g.window.spects = [shedTile]; slots(off); g.lmMbFrameHide(); })).join('');
            g.window.spects = [];
            check('#75 ghost fixtures under a shed Full Map tile (pre-onclose, real _lmFeedOk): identity verdicts only (' + ident + '), untouched hides non-ambiguous (' + okRes + ')',
                shRes === ident && okRes === '110111', shRes + ' / ' + okRes);
        }
    }
    /* one pass over the cells: 50 ghosts and 4000 cells */
    {
        let s = 11;
        const rnd = (): number => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
        const gs: LcGhost[] = [];
        const cs: LcCell[] = [];
        for (let i = 0; i < 50; i++) gs.push(gh(-9000 + rnd() * 18000, -5000 + rnd() * 10000, 500 + ~~(rnd() * 20000)));
        for (let i = 0; i < 4000; i++) cs.push(cell(-9000 + rnd() * 18000, -5000 + rnd() * 10000, 40 + rnd() * 260, { _lmSrvName: rnd() < 0.3 ? undefined : 'N' + ~~(rnd() * 300) }));
        const lb: LcLbEntry[] = gs.map((_, i) => ({ nick: i % 5 ? 'P' + i : '' }));
        let reads = 0;
        const counted = cs.map((c) => new Proxy(c, { get(t, k) { if (k === 'isFood') reads++; return Reflect.get(t, k); } }));
        drawn(gs, counted, () => { LM.leaderboard = lb; });
        check('ghost: 50 ghosts and 4000 cells read each cell once (was once per ghost)', reads === 4000, reads + ' reads');
    }
    /* The reach grid (_lmGhostGrid) is kept from frame to frame while the ghosts in view are the
     * same numbers and built again on each change of them; the cells are matched every frame. Each
     * step: the grid builds of that frame and the ghosts drawn, then the same frame with the grid
     * dropped (built again): the same ghosts drawn. */
    {
        const two = (x0?: number, s0?: number): LcGhost[] => [Object.assign(gh(x0 === undefined ? 2000 : x0, 1000, 5000), s0 ? { size: s0 } : {}), gh(-3000, 500, 3000)];
        const his = (dy?: number): LcCell[] => [cell(2030, 1000 + (dy || 0), 700), cell(-3000, 520 + (dy || 0), 540)];
        const box = (x0: number) => (): void => { LM.camMinX = x0; LM.camMinY = -5000; LM.camMaxX = 9000; LM.camMaxY = 5000; };
        const seq = (k: number) => (): void => { LM._connectSeq = k; LM._lmGhostRowsSeq = k; };
        const step = (ghosts: LcGhost[], cells: LcCell[], setup?: () => void): [number, number, number] => {
            const b0 = g._lmGhostGridN;
            const n = drawn(ghosts, cells, setup);
            const b = g._lmGhostGridN - b0;
            g._lmGhostGBn = -1;
            return [b, n, drawn(ghosts, cells, setup)];
        };
        const steps: Array<[string, () => [number, number, number], number, number]> = [
            ['a new list', () => step(two(), his()), 1, 0],
            ['the next frame, his cells moved on (no new list)', () => step(two(), his(15)), 0, 0],
            ['his cells away from the second ghost: drawn again with the grid kept', () => step(two(), [cell(2030, 1000, 700), cell(-3000, 2500, 540)]), 0, 1],
            ['a new list of the same numbers (the grid is a function of them only)', () => step(two(), his()), 0, 0],
            ['a new list, the first ghost moved', () => step(two(2100), his()), 1, 0],
            ['a new list, the first ghost bigger', () => step(two(2100, 760), his()), 1, 0],
            ['the second ghost culled out of the view', () => step(two(2100, 760), his(), box(0)), 1, 0],
            ['and culled in again', () => step(two(2100, 760), his()), 1, 0],
            ['a new connection, a list of the same numbers', () => step(two(2100, 760), his(), seq(7)), 0, 0],
            ['Rotate Map flip (the ghosts and his cells mirrored)', () => step(two(2100, 760).map((o) => Object.assign(o, { x: -o.x, rawX: -(o.rawX || 0) })), his().map((c) => Object.assign(c, { x: -c.x })), seq(7)), 1, 0],
            ['a new connection, its list at other places', () => step(two(1500), [cell(1530, 1000, 700), cell(-3000, 520, 540)], seq(8)), 1, 0],
            ['the next frame of it', () => step(two(1500), [cell(1530, 1010, 700), cell(-3000, 530, 540)], seq(8)), 0, 0]
        ];
        const res: string[] = [];
        for (const [name, run, wantB, wantN] of steps) {
            const [b, n, f] = run();
            res.push(b + '/' + n + '/' + f);
            check('ghost reach grid: ' + name + ': ' + (wantB ? 'built again' : 'kept') + ', ' + wantN + ' drawn, as with a grid built that frame', b === wantB && n === wantN && f === n, 'builds ' + b + ', drawn ' + n + ', rebuilt ' + f);
        }
        console.log('      ghost reach grid (builds/drawn/drawn rebuilt): ' + res.join(' '));
    }
}

/* ---------- playing with Full Map: the main socket's flushes ---------- */
{
    const flushBody = srcAst.span('flushCellsData', '_lmSpecSetMode').trim().replace(/,$/, '');
    const specBody = srcAst.span('flushSpecsData', '_lmBorderValid').trim().replace(/,$/, '');
    interface FlushTile {
        number: number;
        tile: number;
        player: boolean;
        closed: boolean;
        closeConnection(): void;
    }
    interface FlushCell {
        id: number;
        spectator: number;
        isFood: boolean;
        isVirus: boolean;
        removed: boolean;
    }
    interface FlushLM {
        cells: FlushCell[];
        indexedCells: Record<string, FlushCell>;
        playerCells: FlushCell[];
        playerCellsMulti: FlushCell[];
        food: FlushCell[];
        viruses: FlushCell[];
        playerCellIDs: number[];
        ghostCells: unknown[];
        removedCells: FlushCell[];
        mapOffsetFixed: boolean;
        fullBorderApplied: number;
        flushCellsData: (preserve?: boolean) => void;
    }
    interface FlushCtx {
        window: { legendmod: FlushLM; spects: FlushTile[]; window?: unknown };
        Number: NumberConstructor;
        Math: Math;
        Object: ObjectConstructor;
        Array: ArrayConstructor;
        Date: DateConstructor;
        console: Console;
        indexedPush: (arr: FlushCell[], c: FlushCell, key: string) => void;
    }
    const f = { window: {}, Number, Math, Object, Array, Date, console } as unknown as FlushCtx;
    f.window.window = f.window;
    vm.createContext(f);
    /* readStateTable: lmSetFreeSpectate (lib-guard.js), the writer of isFreeSpectate that flushSpecsData calls */
    vm.runInContext(sourcePaths.readStateTable() + helpers + '\nfunction lmSetMbUnit(u) { window.multiboxPlayerEnabled = +u || null; }\nfunction lmTimeAlive() {}\n' +
        'function lmFoodRebuild() { window.rebuilt = (window.rebuilt || 0) + 1; }\nfunction lmObsResetAll() { window.obsReset = (window.obsReset || 0) + 1; }\n' +
        'var spects = window.spects = [];\n' +
        'var LM = window.legendmod = { isLegendWorld: false, connectionIntegrity: true, serverType: "agario", play: true, mapOffsetFixed: true,\n' +
        '  _lmFullBorderNow: function () { return { minX: -7071, minY: -7071, maxX: 7071, maxY: 7071 }; },\n' +
        '  _lmApplyFullBorder: function () { this.fullBorderApplied = (this.fullBorderApplied || 0) + 1; },\n' +
        flushBody + ',\n' + specBody + ' };\nvar ogario = LM;', f);
    const L = f.window.legendmod;
    /* the player's cells (main socket, spectator 0), 15 tiles each with a cell, a pellet and a virus */
    function world() {
        const tiles: FlushTile[] = [];
        for (let k = 1; k <= 15; k++) tiles.push({ number: k, tile: k - 1, player: false, closed: false, closeConnection() { this.closed = true; } });
        f.window.spects = tiles;
        vm.runInContext('spects = window.spects;', f);
        Object.assign(L, { cells: [], indexedCells: {}, playerCells: [], playerCellsMulti: [], food: [], viruses: [], playerCellIDs: [1, 2], ghostCells: [], removedCells: [] });
        const mk = (id: number, sp: number, kind: 'own' | 'cell' | 'virus' | 'food'): FlushCell => {
            const c: FlushCell = { id, spectator: sp, isFood: kind === 'food', isVirus: kind === 'virus', removed: false };
            if (kind !== 'food') { f.indexedPush(L.cells, c, '_cellsIdx'); L.indexedCells[id] = c; }
            if (kind === 'food') f.indexedPush(L.food, c, '_foodIdx');
            if (kind === 'virus') f.indexedPush(L.viruses, c, '_virusIdx');
            if (kind === 'own') f.indexedPush(L.playerCells, c, '_playerIdx');
            return c;
        };
        const own = [mk(1, 0, 'own'), mk(2, 0, 'own')];
        const mainOther = mk(3, 0, 'cell');
        const mainVirus = mk(4, 0, 'virus');
        const obs: FlushCell[] = [];
        for (const t of tiles) {
            const base = t.number * 4294967296;
            obs.push(mk(base + 10, t.number, 'cell'), mk(base + 11, t.number, 'virus'));
            mk(base + 12, t.number, 'food');
        }
        return { tiles, own, main: [mainOther, mainVirus].concat(own), obs };
    }
    for (const arg of [false, true]) {
        const w = world();
        L.flushCellsData(arg);
        const name = arg ? 'respawn flush (true)' : 'same-socket ClearAll (false)';
        check(name + ': every tile open, none closed, the same objects', f.window.spects.length === 15 && w.tiles.every((t, i) => f.window.spects[i] === t && !t.closed));
        check(name + ': the tiles\' cells and viruses kept (the same objects, indexed), the main socket\'s gone',
            w.obs.every((c) => L.cells.includes(c) && L.indexedCells[c.id] === c) && w.main.every((c) => !L.cells.includes(c) && !L.indexedCells[c.id]) &&
            L.viruses.length === 15 && L.viruses.every((c) => c.spectator > 0), L.cells.length + ' cells, ' + L.viruses.length + ' viruses');
        check(name + ': no own cell left, no tile cell made an own cell', L.playerCells.length === 0 && L.playerCellIDs.length === 0 && L.playerCellsMulti.length === 0);
        if (!arg) check(name + ': agar.io full border kept (no new calibration from view rects)', L.mapOffsetFixed === true && L.fullBorderApplied >= 1);
    }
    {
        const w = world();
        L.flushCellsData();
        check('connection flush (server change, lost socket): every tile closed, spects empty', w.tiles.every((t) => t.closed) && f.window.spects.length === 0);
        check('connection flush: no cell of any connection left', L.cells.length === 0 && Object.keys(L.indexedCells).length === 0 && L.viruses.length === 0 && L.food.length === 0);
    }
}

/* ---------- Rotate Map with 3 to 6 players and Full Map tiles open (lib/mbplayers.js) ----------
 * The real _applyAbsoluteVnr / _retranslateAllOnFlip run in the scene over the real hide step and the
 * units' beforecalculation: right after the flip every copy (main, units, tiles) is mirrored and each
 * unit's centre with it (its cursor loop sends that centre before the next frame); the next frames
 * draw every entity once by the same rule with each player's own mass; a unit that reconnected
 * before the flip (its border back) moves with the map, one whose new socket has no border yet keeps
 * its cells as they came (spect.js getX is the identity until then). */
{
    const v4 = process.argv[2] || _lmResolvePath('ogario/ogario.v4.js');
    const blk = (start: string): string | null => {
        const i = src.indexOf(start);
        if (i < 0) return null;
        let d = 0;
        for (let k = src.indexOf('{', i); k < src.length; k++) {
            if (src[k] === '{') d++;
            else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
        }
        return null;
    };
    const flipSrc = ['        _getRotationMatrix(vnr) {', '        _resetRotationVectorTable() {', '        _applyAbsoluteVnr(newVnr) {', '        _retranslateAllOnFlip('].map(blk);
    for (const K of [3, 4, 5, 6]) {
        const s = MB.scene({ players: K, fullMap: true, v4 });
        MB.populate(s);
        interface FlipLM {
            cells: LcCell[];
            foodMulti: LcCell[];
            mapMinX: number;
            mapMaxX: number;
            mapMinY: number;
            mapMaxY: number;
            vector: number[][];
            vnr: number;
            translateX: (v: number) => number;
            translateY: (v: number) => number;
        }
        const LMScene = s.LM as unknown as FlipLM;
        Object.assign(LMScene, { mapMinX: -7071, mapMaxX: 7071, mapMinY: -7071, mapMaxY: 7071, vector: [[0, 0], [1, 0], [1, 1], [0, 1]], vnr: 0 });
        LMScene.translateX = (v) => LMScene.mapMaxX - (v - LMScene.mapMinX);
        LMScene.translateY = (v) => LMScene.mapMaxY - (v - LMScene.mapMinY);
        /* every connection has its border (the stand-in units have no transform of their own) */
        for (const u of s.ctx.spects) (u as { mapOffsetFixed?: boolean }).mapOffsetFixed = true;
        const F = vm.runInContext('({ deathLocations: [],\n' + flipSrc.join(',\n') + '\n})', s.ctx) as { _applyAbsoluteVnr(vnr: number): void };
        s.step(3);
        const base = s.audit();
        /* P3 reconnects before the flip (its border back), P4 (with 4+ players) has a new socket without its border yet */
        s.reconnect(3);
        const p4 = K >= 4 ? s.player(4) : null;
        if (p4) { s.reconnect(4); (p4.unit as { mapOffsetFixed?: boolean }).mapOffsetFixed = false; }
        s.step(1);
        const listed = LMScene.cells.filter((c) => c && !c.removed);
        const unplaced = (c: LcCell): boolean => !!p4 && !!p4.unit && c._lmSrc === p4.src && c._lmGen === p4.unit.connectionGeneration;
        const was = new Map<LcCell, [number, number, number]>(listed.map((c) => [c, [c.x, c.y, c.targetX]]));
        const centres = (s.ctx.spects as unknown as Array<{ player?: boolean; mapOffsetFixed?: boolean; playerX: number; playerY: number; number: number }>)
            .filter((u) => u.player && u.mapOffsetFixed && Number.isFinite(u.playerX)).map((u) => [u, u.playerX, u.playerY] as const);
        F._applyAbsoluteVnr(1);
        const badCell = listed.filter((c) => {
            const w = was.get(c)!;
            return unplaced(c) ? c.x !== w[0] || c.targetX !== w[2] : c.x !== LMScene.translateX(w[0]) || c.targetX !== LMScene.translateX(w[2]) || c.y !== w[1];
        });
        const badCentre = centres.filter((q) => q[0].playerX !== LMScene.translateX(q[1]) || q[0].playerY !== q[2]);
        check(K + ' players + 4 tiles, Rotate Map: every copy mirrored at once (' + listed.length + '; P3 reconnected moved too' + (p4 ? ', P4 without its border kept as it came' : '') + ')',
            base.ok && !badCell.length && centres.length >= K - 2, base.text + ' ' + badCell.slice(0, 3).map((c) => c.id + '@' + c._lmSrc).join(' '));
        check('  ... each placed unit\'s centre mirrored with it (sent before the next frame)', !badCentre.length, badCentre.map((q) => q[0].number + ':' + q[0].playerX + '/' + q[1]).join(' '));
        /* P4's border: spect.js places its cells from raw under the flip of now (_lmReproject; raw = world here) */
        if (p4) {
            (p4.unit as { mapOffsetFixed?: boolean }).mapOffsetFixed = true;
            for (const c of LMScene.cells.concat(LMScene.foodMulti)) if (c && unplaced(c)) { c.x = c.targetX = LMScene.translateX(c.x); }
        }
        s.step(3);
        const r = s.audit();
        const recomputed = centres.every((q) => Math.abs(q[0].playerX - LMScene.translateX(q[1])) < 1e-6 || (!!p4 && q[0] === (p4.unit as unknown)));
        check('  ... the next frames: every entity drawn once by the rule, each player\'s own mass, the centres the flip left', r.ok && recomputed, r.text);
    }
}

/* #95: a provisional own proxy is drawn, then its main observation leaves.
 * The retired visual must not follow the live owner's later appearance. */
{
    const fn = (n: string): string => {
        const a = src.indexOf('\nfunction ' + n + '(');
        if (a < 0) throw Error(n);
        return src.slice(a + 1, src.indexOf('\n}\n', a) + 3);
    };
    vm.runInContext(['lmMbUnitValid', 'lmOwnColorPlaying', 'lmOwnBodyColor'].map(fn).join('\n'), g);
    const saved = g.window.spects;
    /* Execute the shared skin identity method now called by cell.paint and native fade
     * preflight, rather than duplicating its old inline selection expression. */
    const method = src.match(/this\.lmPaintNormalSkinKey = [^]*?(function \(\) \{[^]*?\n            \}),/);
    if (!method) throw Error('lmPaintNormalSkinKey not found');
    const body = src.match(/var _lmBodyColor = [^;]+;/)![0];
    const paintOwner = srcAst.span('_lmPaintBodyColor').trim().replace(/,$/, '');
    const paintLook = vm.runInContext('(function(application){var drawRender={' + paintOwner + '};var normal=(' + method[1] + ').call(this);' + body + 'return {key:normal,body:_lmBodyColor};})', g) as (
        this: LcCell, app: { customSkinKey: () => string }
    ) => { key: string | null; body: string };
    for (const mode of ['valid', 'old-generation', 'removed-owner']) {
        LM.cells = []; LM.removedCells = []; LM.indexedCells = {}; LM.playerCellsMulti = [];
        LM.mapMinX = LM.mapMinY = -7071; LM.mapMaxX = LM.mapMaxY = 7071;
        const u: LcSpect = {
            number: 1, player: true, connectionGeneration: 1,
            _lmOwnsId: (id) => id === 4294967296 + 701, _lmFeedOk: () => false, transformReady: () => false, _lmOwnCellVote: () => {}
        };
        g.window.spects = [u];
        const mk = (id: number, sp: number, x: number, o?: Partial<LcCell>): LcCell => Object.assign({
            id, spectator: sp, x, y: -900, targetX: x, targetY: -900, size: 80, targetSize: 80, color: '#224466', _lmRawColor: '#224466',
            _lmSrvName: 'U', targetNick: 'U', skin: 'other.png', isFood: false, isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false,
            removed: false, invisible: false, redrawed: 0, _lmVX: 0, _lmVY: 0, _lmGen: 1, updateTime: 0, _cellsIdx: 0, removeCell: g._removeCell
        }, o);
        const own = mk(4294967296 + 701, 1, -5000, { _lmOwner: u, isPlayerCell: true, isPlayerCellMulti: true, color: '#123456', skin: '', _lmProfileSkin: true, targetNick: 'Own', _cellsIdx: 0 });
        const px = mk(701, 0, 5000, { _cellsIdx: 1 });
        LM.cells = [own, px]; LM.indexedCells[own.id] = own; LM.indexedCells[px.id] = px; LM.playerCellsMulti = [own];
        g._lmMbPktRev = (g._lmMbPktRev as number) + 1;
        frame(now + 10000);
        check('#95 ' + mode + ': actual provisional proxy established', own.invisible && px._lmOwnProxy === own && !px.invisible);
        if (mode === 'old-generation') u.connectionGeneration!++;
        if (mode === 'removed-owner') own.removed = true;
        if (mode === 'valid') { g.defaultmapsettings.myCustomColor = true; g.ogarcopythelb = { color: '#445566' }; }
        px.removeCell(false);
        check('#95 ' + mode + ': retired visual has no live proxy reference', LM.removedCells.includes(px) && !px._lmOwnProxy);
        if (mode === 'valid') {
            own.skin = 'changed.png'; own.color = '#abcdef'; own.targetNick = 'Changed'; own._lmProfileSkin = false;
            check('#95 fade preserves prior appearance without following owner', !!px._lmFadeLook && px._lmFadeLook.skin === '' && px._lmFadeLook.color === '#123456' && px._lmFadeLook.targetNick === 'Own' && px._lmFadeLook._lmProfileSkin === true);
            g.ogarcopythelb!.color = '#ffffff';
            let calls = 0;
            const appearance = paintLook.call(px, { customSkinKey: () => { calls++; return 'unrelated.png'; } });
            check('#95 retired proxy paint keeps skinless guard and original effective body colour', appearance.key === null && appearance.body === '#445566' && calls === 0);
            g.defaultmapsettings.myCustomColor = false;
        } else check('#95 ' + mode + ': invalid proxy cannot supply fade appearance', !px._lmFadeLook);
        check('#95 ' + mode + ': retirement never adopts proxy as a player', !px.isPlayerCell && !px.isPlayerCellMulti && !px._lmOwner && px._lmSrvName === 'U' && px.skin === 'other.png');
    }
    g.window.spects = saved; LM.cells = []; LM.removedCells = []; LM.playerCellsMulti = []; LM.indexedCells = {};
}

/* ---------- #112 FM-C05-B: removal-time identity/motion guard & physical eat-chain provenance ---------- */
{
    const mkIso = (id: number, x: number, extra?: Partial<LcCell>): LcCell => Object.assign({
        id, spectator: 1, x, y: 0, startX: x, targetX: x, startY: 0, targetY: 0, size: 40, startSize: 40, targetSize: 40,
        color: '#112233', _lmRawColor: '#112233', isFood: false, removed: false, invisible: false, redrawed: 1,
        isVirus: false, isEjected: false, isPlayerCell: false, isPlayerCellMulti: false, updateTime: 1000,
        _cellsIdx: -1, _removedIdx: -1, removeCell: g._removeCell
    }, extra || {});
    /* FM-PATCH-04 hardening, a source that goes between the frame and removeCell: the shown copy's
     * socket replaced (socketNew) or closed (socketGone) since the hide step proved the pair takes
     * no identity; with its socket unchanged (validGen) it does */
    const savedSpects = g.window.spects;
    for (const mode of ['ambA', 'ambB', 'stale', 'account', 'removed', 'valid', 'socketNew', 'socketGone', 'validGen'] as const) {
        LM.cells = []; LM.removedCells = []; LM.indexedCells = {};
        const genMode = mode === 'socketNew' || mode === 'socketGone' || mode === 'validGen';
        if (genMode) {
            vm.runInContext('_lmMbSrcGen.length = 0; _lmMbSrcGen[2] = 1;', g);
            g.window.spects = mode === 'socketGone' ? [] : [{ number: 2, player: false, connectionGeneration: mode === 'socketNew' ? 2 : 1 } as LcSpect];
        }
        Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
        const f = g._lmMbFrame || 0;
        const a = mkIso(1, 10, { _lmCanonId: 10, _lmMbHidF: mode === 'stale' ? f - 1 : f, _lmMbHidN: 1, _lmMbAmb: mode === 'ambA', accID: 1, redrawed: 5 });
        /* valid: the hide step proved the pair this frame (_lmMbPhysicalF), the evidence that lets two different keys meet */
        const b = mkIso(2, 0, { spectator: 2, _lmCanonId: 20, _lmMbTwin: a, _lmMbPosDup: true, invisible: true, removed: mode === 'removed', _lmMbAmb: mode === 'ambB', accID: mode === 'account' ? 2 : 1, redrawed: 1, _lmMbPhysicalF: mode === 'valid' || genMode ? f : undefined });
        if (genMode) b._lmGen = 1;
        a._lmMbHides = b;
        LM.cells.push(a); if (!b.removed) LM.cells.push(b);
        const origHandoff = g.lmMbHandoff!;
        let calls = 0;
        g.lmMbHandoff = (from: LcCell, to: LcCell) => { calls++; return origHandoff(from, to); };
        /* C04-A: a refused transfer and a hand-over that could not be smoothed are counted (lmCounters) */
        const counts: Record<string, number> = {};
        g.window.lmCounters = { inc: (n: string) => { counts[n] = (counts[n] || 0) + 1; } };
        try {
            a.removeCell(false);
            const valid = mode === 'valid' || mode === 'validGen';
            check('FM-C05-B removal ' + mode,
                b._lmCanonId === (valid ? 10 : 20) && calls === (valid ? 1 : 0) &&
                (mode === 'removed' ? b.invisible && a._lmMbHandTo !== b : !b.invisible && a._lmMbHandTo === b && a._lmMbHandProven === valid) &&
                (counts.mbTransferRefused || 0) === (valid || mode === 'removed' ? 0 : 1) && !counts.mbHandoffGaps,
                JSON.stringify({ canon: b._lmCanonId, calls, invisible: b.invisible, handTo: a._lmMbHandTo === b, proven: a._lmMbHandProven, counts }));
        } finally {
            g.lmMbHandoff = origHandoff;
            delete g.window.lmCounters;
            if (genMode) {
                g.window.spects = savedSpects;
                vm.runInContext('_lmMbSrcGen.length = 0;', g);
            }
        }
    }
    /* 3-copy physical eat-chain: proven handover A->B (eaten) holds C; unverified/ambiguous handover A->B does NOT falsify C as eaten */
    for (const amb of [false, true]) {
        const saved = g.window.spects;
        g.window.spects = [
            { number: 1, player: false, connectionGeneration: 1, _lmFeedOk: () => true, _lmWorldStamp: () => Date.now(), _lmCoverageOk: () => true },
            { number: 2, player: false, connectionGeneration: 1, _lmFeedOk: () => true, _lmWorldStamp: () => Date.now(), _lmCoverageOk: () => true },
            { number: 3, player: false, connectionGeneration: 1, _lmFeedOk: () => true, _lmWorldStamp: () => Date.now(), _lmCoverageOk: () => true }
        ];
        LM.cells = []; LM.removedCells = []; LM.indexedCells = {};
        Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
        const f = vm.runInContext('_lmMbFrame = (_lmMbFrame || 0) + 1; _lmMbFrame', g) as number;
        const a = mkIso(1 * 4294967296 + 1, 500, { spectator: 1, _lmGen: 1, _lmAmb: false, _lmMbAmb: amb, accID: 1, _cellsIdx: 0 } as Partial<LcCell>);
        const b = mkIso(2 * 4294967296 + 1, 500, { spectator: 2, _lmGen: 1, _lmMbTwin: a, _lmMbPosDup: true, invisible: true, accID: 1, _cellsIdx: 1 });
        const c = mkIso(3 * 4294967296 + 1, 500, { spectator: 3, _lmGen: 1, _lmMbTwin: a, _lmMbPosDup: true, invisible: true, accID: 1, _cellsIdx: 2 });
        Object.assign(a, { _lmMbHidF: f, _lmMbHidN: 2, _lmMbHides: b });
        LM.cells.push(a, b, c);
        LM.indexedCells[a.id] = a; LM.indexedCells[b.id] = b; LM.indexedCells[c.id] = c;
        a.removeCell(false);
        c._lmMbTwin = a;
        b.removeCell(true);
        const twAfter = (g as unknown as { lmMultiboxPositionTwin?: (c: LcCell) => LcCell | null }).lmMultiboxPositionTwin!(c);
        check('FM-C05-B 3-copy eat-chain provenance (' + (amb ? 'ambiguous A->B refused' : 'proven A->B holds C') + ')',
            amb ? (a._lmMbHandTo === b && a._lmMbHandProven === false && twAfter === null)
                : (a._lmMbHandProven === true && twAfter === b),
            JSON.stringify({ proven: a._lmMbHandProven, tw: twAfter && twAfter.id === b.id }));
        g.window.spects = saved;
    }
    LM.cells = []; LM.removedCells = []; LM.indexedCells = {};

    /* FM-C05-B3 labelled removal chains (the hidden state each case starts from is the one the hide
     * step leaves: the drawn copy's count of copies hidden behind it this frame, the last one hidden,
     * each hidden copy's twin) */
    const counted = (fn: () => void): number => {
        const origHandoff = g.lmMbHandoff!;
        let calls = 0;
        g.lmMbHandoff = (from: LcCell, to: LcCell) => { calls++; return origHandoff(from, to); };
        try { fn(); } finally { g.lmMbHandoff = origHandoff; }
        return calls;
    };
    const chainStart = (): number => {
        LM.cells = []; LM.removedCells = []; LM.indexedCells = {};
        Object.assign(LM, { integrity: true, serverType: 'agario', time: 1000 });
        return vm.runInContext('_lmMbFrame = (_lmMbFrame || 0) + 1; _lmMbFrame', g) as number;
    };
    /* (1) A leaves, B is shown and takes the count, C stays hidden; B leaves in the same task: no
     * fade while C still draws the cell, C (the last copy) fades once when it leaves too */
    {
        const f = chainStart();
        const a = mkIso(1, 0, { redrawed: 5, _lmMbHidF: f, _lmMbHidN: 2 });
        const b = mkIso(2, 0, { spectator: 2, _lmMbTwin: a, _lmMbPosDup: true, invisible: true });
        const c = mkIso(3, 0, { spectator: 3, _lmMbTwin: a, _lmMbPosDup: true, invisible: true });
        a._lmMbHides = b;
        LM.cells.push(a, b, c);
        a.removeCell(false);
        const afterA = !b.invisible && b._lmMbHidN === 1 && a._lmMbHandTo === b && LM.removedCells.length === 0;
        b.removeCell(false);
        const afterB = LM.removedCells.length === 0 && !c.removed && c.invisible;
        c.removeCell(false);
        check('FM-C05-B3 (1) A leaves, B takes, C hidden, B leaves in the same task: no fade while C draws the cell, then one fade (C, shown)',
            afterA && afterB && LM.removedCells.length === 1 && LM.removedCells[0] === c && !c.invisible,
            JSON.stringify({ afterA, afterB, fades: LM.removedCells.map((x) => x.id) }));
    }
    /* (4) a nonzero account contradiction that comes between the hide step and the removal: B is
     * shown, but takes neither the identity nor the motion (control: the same pair without it) */
    for (const late of [false, true]) {
        const f = chainStart();
        const a = mkIso(1, 10, { _lmCanonId: 10, _lmMbHidF: f, _lmMbHidN: 1, redrawed: 5 });
        const b = mkIso(2, 0, { spectator: 2, _lmCanonId: 10, _lmMbTwin: a, _lmMbPosDup: true, invisible: true });
        a._lmMbHides = b;
        LM.cells.push(a, b);
        if (late) { a.accID = 1; b.accID = 2; }
        const calls = counted(() => a.removeCell(false));
        check('FM-C05-B3 (4) ' + (late ? 'late account contradiction between hide and removal: shown, no identity/motion' : 'control, no contradiction: shown with the hand-over'),
            !b.invisible && a._lmMbHandTo === b && (late ? calls === 0 && a._lmMbHandProven === false && b.x === 0 : calls === 1 && a._lmMbHandProven === true && b.x === 10),
            JSON.stringify({ calls, proven: a._lmMbHandProven, x: b.x }));
    }
    /* (5) the shown copy is an old-generation object (its source reconnected after it was hidden):
     * no motion or identity from it, still shown (control: its generation current) */
    for (const old of [false, true]) {
        const f = chainStart();
        const a = mkIso(1, 10, { _lmGen: 1, _lmCanonId: 10, _lmMbHidF: f, _lmMbHidN: 1, redrawed: 5 });
        const b = mkIso(2, 0, { spectator: 2, _lmGen: 1, _lmCanonId: 20, _lmMbPhysicalF: f, _lmMbTwin: a, _lmMbPosDup: true, invisible: true });
        a._lmMbHides = b;
        LM.cells.push(a, b);
        vm.runInContext('_lmMbSrcGen.length = 0; _lmMbSrcGen[1] = 1; _lmMbSrcGen[2] = ' + (old ? 2 : 1), g);
        /* (the sources as they are now: source 2 on the socket the hide step saw) */
        const savedSp = g.window.spects;
        g.window.spects = [{ number: 1, player: false, connectionGeneration: 1 } as LcSpect, { number: 2, player: false, connectionGeneration: old ? 2 : 1 } as LcSpect];
        const calls = counted(() => a.removeCell(false));
        g.window.spects = savedSp;
        vm.runInContext('_lmMbSrcGen.length = 0', g);
        check('FM-C05-B3 (5) ' + (old ? 'old-generation destination after a reconnect: shown, no identity/motion' : 'control, current generation: hand-over'),
            !b.invisible && a._lmMbHandTo === b && (old ? calls === 0 && b._lmCanonId === 20 && b.x === 0 && a._lmMbHandProven === false
                : calls === 1 && b._lmCanonId === 10 && a._lmMbHandProven === true),
            JSON.stringify({ calls, canon: b._lmCanonId, x: b.x, proven: a._lmMbHandProven }));
    }
    /* (6) the last copy hidden behind A (B) left first; another hidden copy (C) is live: A plays no
     * fade (C draws the cell), nothing is handed to the removed B, and C fades once when it leaves */
    {
        const f = chainStart();
        const a = mkIso(1, 0, { redrawed: 5, _lmMbHidF: f, _lmMbHidN: 2 });
        const b = mkIso(2, 0, { spectator: 2, _lmMbTwin: a, _lmMbPosDup: true, invisible: true });
        const c = mkIso(3, 0, { spectator: 3, _lmMbTwin: a, _lmMbPosDup: true, invisible: true });
        a._lmMbHides = b;
        LM.cells.push(a, b, c);
        b.removeCell(false);
        a.removeCell(false);
        const mid = LM.removedCells.length === 0 && a._lmMbHandTo !== b && !c.removed && a._lmMbHidN === 1;
        c.removeCell(false);
        check('FM-C05-B3 (6) removed last candidate, another hidden copy live: no disappearance or double fade',
            mid && LM.removedCells.length === 1 && LM.removedCells[0] === c && !c.invisible,
            JSON.stringify({ mid, fades: LM.removedCells.map((x) => x.id) }));
    }
    /* (7) equal-radius sibling pieces of one account and one player look: the hide step hides B
     * behind A but keeps their keys apart (a sibling of A as near: no physical proof); when A leaves
     * B is shown without A's key or motion */
    {
        const saved = g.window.spects;
        const wall = Date.now();
        g.window.spects = [1, 2].map((n) => ({ number: n, player: false, connectionGeneration: 1, _lmFeedOk: () => true, _lmWorldStamp: () => wall,
            _lmCoverageOk: () => true, _lmServerViewDisplay: (out: number[]) => { out[0] = out[1] = -10000; out[2] = out[3] = 10000; return out; } }));
        chainStart();
        const mkS = (s: number, raw: number, x: number, canon?: number): LcCell => {
            const c = mkIso(s * 4294967296 + raw, x, { spectator: s, _lmSrc: s, _lmGen: 1, _lmSrvName: 'same', accID: 1, _cellsIdx: LM.cells.length, _lmCanonId: canon });
            LM.cells.push(c); LM.indexedCells[c.id] = c;
            return c;
        };
        const a = mkS(1, 1, 0, 10), sibling = mkS(1, 2, 7), b = mkS(2, 7, 3, 20);
        (g as unknown as Record<string, unknown>)._fmA = a; (g as unknown as Record<string, unknown>)._fmSibling = sibling;
        vm.runInContext('var _fmE = lmMbLookPut(1, 1, "#112233", "same", "#112233", false, _fmA, 0, 0, 40); lmMbApplyLook(_fmA, _fmE); lmMbApplyLook(_fmSibling, _fmE);', g);
        vm.runInContext('lmMbFrameHide()', g);
        const hid = b.invisible && b._lmMbTwin === a && a._lmMbHides === b && b._lmCanonId === 20;
        const calls = counted(() => a.removeCell(false));
        check('FM-C05-B3 (7) equal-radius siblings of one account and look: no physical identity transfer at the removal',
            hid && !b.invisible && calls === 0 && b._lmCanonId === 20 && b.x === 3 && a._lmMbHandProven === false && sibling._lmCanonId !== 10,
            JSON.stringify({ hid, calls, canon: b._lmCanonId, x: b.x, proven: a._lmMbHandProven }));
        g.window.spects = saved;
        LM.cells = []; LM.removedCells = []; LM.indexedCells = {};
    }
}
console.log(failed ? failed + ' FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
