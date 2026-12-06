/* The opponent rings and the split ranges are drawn only while the player you control plays
 * (RINGS-STATE, owner report: they were sometimes left on). compareCells
 * (core/world/player-metrics.js) judges it once a frame (LM.ringsLive) and empties the enemy
 * lists when not; drawHelpers (core/render/render-2d-guides.js) draws its ring sections only then,
 * and a multibox unit's own split range only while that unit lives. The real files run in a vm with
 * a stub legendmod, the multibox helpers of the engine (getActiveSpect, lmMbAlive, lmMbUnitValid,
 * lmUnitCellsInto) and a spy on the ring batches (drawPixiRingsBatch, drawPixiDashedRingsBatch) and
 * the opponent bubbles; one opponent 10 times the reference mass is on screen. Off: dead or in the
 * menu, a replay (playback sets play), a focused unit that died (player true, active false) or was
 * removed with a cell still listed, right after a connection reset, spectating. On: the main player
 * alive, the main player dead with a focused live unit, Practice (a real play session).
 * node developers/tests/opprings-state.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import sourceAst = require('./lib/source-ast');

let fail = 0;
const check = (n: string, c: unknown, d?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || d === undefined ? '' : ' (' + String(d) + ')')); if (!c) fail++; };
function need<T>(v: T | null | undefined, what: string): T {
    if (v == null) throw new Error('opprings-state: ' + what + ' not found');
    return v;
}

interface RsCell {
    id: number;
    x: number;
    y: number;
    size: number;
    targetX: number;
    targetY: number;
    targetSize: number;
    spectator?: number | undefined;
    isPlayerCell?: boolean | undefined;
    isPlayerCellMulti?: boolean | undefined;
    isVirus?: boolean | undefined;
    removed?: boolean | undefined;
}
interface RsUnit {
    number: number;
    player: boolean;
    active: boolean;
    _lmRemoved?: boolean | undefined;
    playerMinMass: number;
    playerMaxMass: number;
    playerMass?: number | undefined;
    playerCellIDs: number[];
    getOwnPlayerCells(): RsCell[];
}
interface RsLegendMod {
    play: boolean;
    ws: string | null;
    _isReplay?: boolean | undefined;
    ringsLive?: boolean | undefined;
    _lmActCells?: RsCell[] | undefined;
    integrity: boolean;
    selectBiggestCell: boolean;
    camMinX: number;
    camMinY: number;
    camMaxX: number;
    camMaxY: number;
    cells: RsCell[];
    playerCells: RsCell[];
    playerCellsMulti: RsCell[];
    playerMinMass: number;
    playerMaxMass: number;
    playerMass?: number | undefined;
    biggerSTEDCellsCache?: RsCell[] | undefined;
    biggerSTECellsCache?: RsCell[] | undefined;
    biggerCellsCache?: RsCell[] | undefined;
    smallerCellsCache?: RsCell[] | undefined;
    STECellsCache?: RsCell[] | undefined;
    STEDCellsCache?: RsCell[] | undefined;
    SSCellsCache?: RsCell[] | undefined;
    biggerTSTECellsCache?: RsCell[] | undefined;
    compareCells?: (() => void) | undefined;
}
interface RsRing { x: number; y: number; color: string }
interface RsRender {
    ctx: object;
    scale: number;
    drawHelpers?: (() => void) | undefined;
    drawPixiRingsBatch?: ((players: RsCell[] | null, off: number, color: string) => boolean) | undefined;
    drawPixiDashedRingsBatch?: ((players: RsCell[] | null, off: number, color: string) => boolean) | undefined;
    drawBubbleCircles?: ((ctx: object, players: RsCell[] | null, scale: number, width: number, alpha: number, color: string) => void) | undefined;
}
interface RsGlobal {
    window?: RsGlobal | undefined;
    legendmod: RsLegendMod;
    drawRender: RsRender;
    spects: RsUnit[];
    multiboxPlayerEnabled: number | null;
    LMPractice?: { on: boolean } | undefined;
    defaultmapsettings: Record<string, number | boolean>;
    defaultSettings: Record<string, string | boolean>;
    ogarcopythelb: { color: string };
    performance: { now(): number };
    _lmDlThr: boolean;
    _lmDlThreat: { t: number; unit: number; level: number; valid: boolean };
    LM_DL_THR_MS: number;
    _lmMergeDescriptors(target: object, source: object): object;
}

const ROOT_SRC = sourcePaths.readSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const ast = sourceAst.symbols(ROOT_SRC, 'ogario.v4.js');
const file = (p: string): string => sourcePaths.readSource(p).replace(/\r\n/g, '\n');

const LM: RsLegendMod = {
    play: false, ws: null, integrity: true, selectBiggestCell: false,
    camMinX: -1e4, camMinY: -1e4, camMaxX: 1e4, camMaxY: 1e4,
    cells: [], playerCells: [], playerCellsMulti: [], playerMinMass: 100, playerMaxMass: 100
};
const g: RsGlobal = {
    legendmod: LM,
    drawRender: { ctx: {}, scale: 1 },
    spects: [],
    multiboxPlayerEnabled: null,
    defaultmapsettings: {
        oppRings: true, bubbleInd: false, splitRange: true, qdsplitRange: true, sdsplitRange: true, tripleSplitRange: true,
        oppColors: false, dominationRate: 4 / 3, dominatedRate: 3 / 4
    },
    defaultSettings: {
        enemyBSTEDColor: '#bsted', enemyBSTEColor: '#bste', enemyBColor: '#b', enemySColor: '#s', enemySSTEColor: '#sste',
        enemySSTEDColor: '#ssted', splitRangeColor: '#own', darkTheme: false
    },
    ogarcopythelb: { color: '#me' },
    performance: { now: () => 1000 },
    _lmDlThr: false,
    _lmDlThreat: { t: 0, unit: 0, level: 0, valid: false },
    LM_DL_THR_MS: 240,
    _lmMergeDescriptors(target: object, source: object): object {
        Object.defineProperties(target, Object.getOwnPropertyDescriptors(source));
        return target;
    }
};
g.window = g;
vm.createContext(g);
/* the engine's own helpers: the multibox unit tests and the ring rules */
vm.runInContext(['getActiveSpect', 'lmMbAlive', 'lmMbUnitValid', 'lmUnitCellsInto', 'pickPlayerCellBySize', 'lmPhysicsRules']
    .map((n) => ast.symbol(n)).join('\n'), g);
/* the real files: compareCells and the ring painters on the stub LM and drawRender */
for (const f of ['LMexpress/engine/core/world/player-metrics.js', 'LMexpress/engine/core/render/render-2d-rings.js',
    'LMexpress/engine/core/render/render-2d-guides.js']) vm.runInContext(file(f), g, { filename: f });
/* renderFrame's replay flag, worked out from the socket address before the world step (render-frame.js) */
const replayLine = need(/LM\._isReplay = [^\n]*;/.exec(file('LMexpress/engine/core/render/render-frame.js')), 'the replay flag of renderFrame')[0];
const setReplay = new Function('LM', replayLine);

const R = g.drawRender;
const rings: RsRing[] = [];
const spy = (players: RsCell[] | null, _off: number, color: string): boolean => {
    for (const p of players || []) if (p) rings.push({ x: p.x, y: p.y, color });
    return true;
};
R.drawPixiRingsBatch = spy;
R.drawPixiDashedRingsBatch = spy;
R.drawBubbleCircles = (_ctx: object, players: RsCell[] | null, _scale: number, _width: number, _alpha: number, color: string): void => { spy(players, 0, 'bubble ' + color); };
const compareCells = need(LM.compareCells, 'LM.compareCells');
const drawHelpers = need(R.drawHelpers, 'drawRender.drawHelpers');

let nextId = 1;
const cell = (x: number, mass: number, o?: Partial<RsCell>): RsCell => {
    const size = Math.sqrt(mass * 100);
    return Object.assign({ id: nextId++, x, y: 0, size, targetX: x, targetY: 0, targetSize: size }, o || {});
};
const unit = (n: number, o: Partial<RsUnit>, cells: RsCell[]): RsUnit => Object.assign({
    number: n, player: true, active: true, playerMinMass: 100, playerMaxMass: 100, playerMass: 2000,
    playerCellIDs: cells.map((c) => c.id), getOwnPlayerCells: () => cells
}, o);
/* the reference: an own cell of mass 100; the opponent 10 times it */
const ENEMY_X = 1500;
const lists = (): number => [LM.biggerSTEDCellsCache, LM.biggerSTECellsCache, LM.biggerCellsCache, LM.smallerCellsCache, LM.STECellsCache,
    LM.STEDCellsCache, LM.SSCellsCache, LM.biggerTSTECellsCache].reduce((n, a) => n + (a ? a.length : 0), 0);

interface Scene {
    play: boolean;
    ws?: string | null | undefined;
    own?: RsCell[] | undefined;
    multi?: RsCell[] | undefined;
    spects?: RsUnit[] | undefined;
    focus?: number | null | undefined;
    practice?: boolean | undefined;
    mass?: number | undefined;
}
interface Frame { rings: RsRing[]; lists: number; live: boolean | undefined }
/* one frame as renderFrame runs it: the replay flag, the world step's compareCells, then drawHelpers */
const frame = (s: Scene, bubbles: boolean): Frame => {
    LM.play = s.play;
    LM.ws = s.ws === undefined ? 'wss://live-arena-x.agar.io:443' : s.ws;
    LM.playerCells = s.own || [];
    /* the HUD mass the split range gates read (opponent split above 200, double above 1500) */
    LM.playerMass = s.mass === undefined ? 2000 : s.mass;
    LM.playerCellsMulti = s.multi || [];
    LM.cells = [cell(ENEMY_X, 1000)].concat(LM.playerCells, LM.playerCellsMulti);
    g.spects = s.spects || [];
    g.multiboxPlayerEnabled = s.focus === undefined ? null : s.focus;
    g.LMPractice = s.practice ? { on: true } : undefined;
    g.defaultmapsettings.bubbleInd = bubbles;
    setReplay(LM);
    compareCells.call(LM);
    rings.length = 0;
    drawHelpers.call(R);
    return { rings: rings.slice(), lists: lists(), live: LM.ringsLive };
};
const atEnemy = (f: Frame): number => f.rings.filter((r) => r.x === ENEMY_X).length;
const ownRing = (f: Frame, c: RsCell): boolean => f.rings.some((r) => r.x === c.x && r.color === '#own');

const off: Array<[string, () => Scene]> = [
    ['dead or in the menu (play false, no cells)', () => ({ play: false })],
    ['a replay (playback sets play, the recorded own cells listed)', () => ({ play: true, ws: 'wss://imsolo.pro.replay/abc', own: [cell(0, 100, { isPlayerCell: true })] })],
    ['a focused unit that died (player true, active false) with a stale tiny cell still listed', () => {
        const c = cell(-1500, 1, { spectator: 2, isPlayerCellMulti: true });
        return { play: false, multi: [c], spects: [unit(2, { active: false, playerMinMass: 1, playerMaxMass: 1 }, [c])], focus: 2 };
    }],
    ['a focused unit removed for good (_lmRemoved) with its cell still listed', () => {
        const c = cell(-1500, 1, { spectator: 2, isPlayerCellMulti: true });
        return { play: false, multi: [c], spects: [unit(2, { _lmRemoved: true, playerMinMass: 1, playerMaxMass: 1 }, [c])], focus: 2 };
    }],
    ['right after a connection reset (play false, stale playerCellsMulti, the unit not active)', () => {
        const c = cell(-1500, 100, { spectator: 2, isPlayerCellMulti: true });
        return { play: false, multi: [c], spects: [unit(2, { active: false }, [c])] };
    }],
    ['spectating with playerCellsMulti not empty (a spectator connection)', () => {
        const c = cell(-1500, 100, { spectator: 3, isPlayerCellMulti: true });
        return { play: false, multi: [c], spects: [unit(3, { player: false }, [c])] };
    }]
];
/* LM.ringsLive, the flag of the frame, against what was drawn */
const flagBad: string[] = [];
for (const [name, scene] of off) {
    for (const bubbles of [false, true]) {
        const f = frame(scene(), bubbles);
        if (f.live !== false) flagBad.push(name + ': ' + f.live);
        check('no rings: ' + name + (bubbles ? ' (opponent bubbles)' : ''), f.rings.length === 0 && f.lists === 0,
            f.rings.length + ' rings, ' + f.lists + ' listed, live ' + f.live + ' ' + JSON.stringify(f.rings.slice(0, 3)));
    }
}

const on: Array<[string, () => { s: Scene; own: RsCell }]> = [
    ['the main player alive', () => { const c = cell(0, 100, { isPlayerCell: true }); return { s: { play: true, own: [c] }, own: c }; }],
    ['the main player dead, a focused live unit', () => {
        const c = cell(-1500, 100, { spectator: 2, isPlayerCellMulti: true });
        return { s: { play: false, multi: [c], spects: [unit(2, {}, [c])], focus: 2 }, own: c };
    }],
    ['Practice (a real play session)', () => {
        const c = cell(0, 100, { isPlayerCell: true });
        return { s: { play: true, ws: 'lm-practice://local', own: [c], practice: true }, own: c };
    }]
];
for (const [name, mk] of on) {
    for (const bubbles of [false, true]) {
        const { s, own } = mk();
        const f = frame(s, bubbles);
        if (f.live !== true) flagBad.push(name + ': ' + f.live);
        /* the opponent: its opponent ring (or bubble), its split and double split ranges, the
         * triple split range (10x is not 8 dominations of 4/3: none); the own split range */
        check('rings drawn: ' + name + (bubbles ? ' (opponent bubbles)' : ''), atEnemy(f) >= 3 && ownRing(f, own) && f.lists >= 1 &&
            f.rings.some((r) => r.x === ENEMY_X && r.color === (bubbles ? 'bubble #bsted' : '#bsted')),
            f.rings.length + ' rings, ' + f.lists + ' listed, live ' + f.live + ' ' + JSON.stringify(f.rings));
    }
}

check('LM.ringsLive: false in every frame without rings, true in every frame with them', flagBad.length === 0, flagBad.join(' | '));

/* the units' own split ranges: only a living unit's, the enemy rings once */
{
    const main = cell(0, 100, { isPlayerCell: true });
    const a = cell(-1500, 100, { spectator: 2, isPlayerCellMulti: true });
    const d = cell(-3000, 100, { spectator: 4, isPlayerCellMulti: true });
    const r = cell(-4500, 100, { spectator: 5, isPlayerCellMulti: true });
    const f = frame({ play: true, own: [main], multi: [a, d, r],
        spects: [unit(2, {}, [a]), unit(4, { active: false }, [d]), unit(5, { _lmRemoved: true }, [r])] }, false);
    check('main alive with units: a living unit draws its own split range, a dead or removed one not',
        ownRing(f, main) && ownRing(f, a) && !f.rings.some((x) => x.x === d.x || x.x === r.x), JSON.stringify(f.rings));
    check('...the opponent ring and its split ranges (single, quick and slow double) once each', atEnemy(f) === 4,
        JSON.stringify(f.rings.filter((x) => x.x === ENEMY_X)));
}

/* the opponent split ranges follow your mass: none up to 200, the split range above 200, the
 * double split ranges (quick and slow) only above 1500; the opponent ring itself always */
const massCases: ReadonlyArray<readonly [number, number]> = [[150, 1], [1000, 2], [1600, 4]];
for (const [mass, want] of massCases) {
    const c = cell(0, 100, { isPlayerCell: true });
    const f = frame({ play: true, own: [c], mass }, false);
    check('opponent split ranges at mass ' + mass + ': ' + want + ' ring(s) at the opponent, the own split range kept',
        atEnemy(f) === want && ownRing(f, c), JSON.stringify(f.rings));
}
{
    /* a living multibox unit's mass counts too */
    const c = cell(0, 100, { isPlayerCell: true });
    const a = cell(-1500, 100, { spectator: 2, isPlayerCellMulti: true });
    const f = frame({ play: true, own: [c], multi: [a], spects: [unit(2, { playerMass: 1600 }, [a])], mass: 150 }, false);
    check('opponent split ranges: a living unit above 1500 mass shows them while the main is at 150', atEnemy(f) === 4, JSON.stringify(f.rings));
}
/* the hot path: the focused unit's own cells are kept in one list (no array per frame) */
{
    const c = cell(-1500, 100, { spectator: 2, isPlayerCellMulti: true });
    const s: Scene = { play: false, multi: [c], spects: [unit(2, {}, [c])], focus: 2 };
    frame(s, false);
    const first = LM._lmActCells;
    frame(s, false);
    check('the focused unit\'s own cells: one list kept between frames', !!first && first === LM._lmActCells && first.length === 1);
}

if (fail) { console.log(fail + ' failure(s)'); process.exit(1); }
console.log('all opponent ring state checks passed');
