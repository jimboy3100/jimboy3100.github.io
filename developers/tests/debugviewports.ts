/* "Show viewports" (debug, top bar set-debug) and the Full Map tiles, with the real code cut out of
 * ogario/ogario.v4.js (drawViewPorts, _lmConnFoodBoxes, calMinMax, drawViewport,
 * drawn on a recording context) and ogario/spect.js (the server view estimate, lmFullMapPlan,
 * getX/getY/convertX/convertY and the tile target code of a spectator connection).
 * Boxes: P1 = the main connection's food box, P2 ... P6 = a multibox unit's, by its slot (lmMbSlotOf,
 * not its connection number) and while multibox runs in its slot's colour (LM_MB_RING_DEFAULT_COLORS,
 * as its ring, minimap dot and roster chip), "Pn est." = a unit without food (estimated from its
 * size), "Viewport# n" = a spectator's server
 * view around its server camera (measured size; settled views that overlap drawn up to the middle
 * of the overlap), "Viewport# n moving" = the same on its way to its tile, "Viewport# n stale" = its
 * socket closed or its camera (1 s) or world (3 s) not fresh, "... unverified" = its
 * orientation not verified, "Viewport# n not drawn" = a settled view that covers its place while
 * the frame leaves its cells out (lmSrcContributes: world late against the main socket or older
 * than 1 s), "Viewport# n food" = no camera yet, its food box, "map". No box
 * without a real view (no planned tile, nothing for a connecting or closed spectator).
 * Cases: no box changes with zoom, window size or the controlled unit; units are found by role
 * and number (a spectator before a unit in spects), 0 is a valid unit centre; the food box is
 * padded on both sides; a Full Map spectator's food stays out of box 2; the
 * Full Map grid from the measured view covers the map with overlapping seams within 15
 * connections; a tile target goes to the connection's raw frame and back for all 4 orientations
 * with and without Rotate Map; targets go out at most twice a second; a spectator box contains
 * exactly the cells its view contains (4 orientations x per-axis scales x Rotate Map); on a live
 * capture of 15 settled Full Map spectators every pellet is inside its box, the boxes are tight
 * and neighbouring views overlap, while the drawn boxes do not overlap, each inside its view, and
 * neighbours meet; on FFA, Experimental and Party captures every pellet is inside its view and the
 * farthest one per axis is within LM_FULLMAP_EDGE of the planned view, and no pellet of the
 * captures is out of view by the radius-aware model of what the server sends (outsideServerView
 * below: the pellet box grown by radius - 10); Rotate Map with a tile open through the real flip
 * (section 14): its box still holds its cells, its target stays, box P1 is mirrored.
 * node developers/tests/debugviewports.js [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const spectSrc = _lmReadSource(_lmResolvePath('ogario/' + ('spect.js'))).replace(/\r\n/g, '\n');
let failed = 0;
/* the clock of the vm (null: real time): drawViewPorts reads Date.now() for the freshness of each view */
let NOW: number | null = null;
class FDate extends Date {
    static override now(): number {
        return NOW == null ? Date.now() : NOW;
    }
}
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

interface DrawnBox {
    label: string;
    color: string;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}
interface FoodItem {
    x: number;
    y: number;
    spectator: number;
    isFood: boolean;
    _foodMultiIdx: number;
}
interface FoodMultiArray extends Array<FoodItem> {
    track?: (cell: FoodItem, n: number) => void;
}
interface VirusCell {
    id: number;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    startX: number;
    startY: number;
    isVirus: boolean;
    size: number;
}
interface TestCell {
    id: number;
    spectator: number;
    _lmSrc: number;
    x: number;
    y: number;
    inside: boolean;
    targetX?: number;
    targetY?: number;
}
interface LmState {
    food: FoodItem[];
    foodMulti: FoodMultiArray;
    viewXTrue: number;
    viewYTrue: number;
    multiBoxPlayerExists: boolean;
    mapOffsetFixed: boolean;
    mapMinX: number;
    mapMinY: number;
    mapMaxX: number;
    mapMaxY: number;
    mapOffsetX: number;
    mapOffsetY: number;
    vector: Array<Array<boolean | number>> | null;
    vnr: number;
    _lmBorderCX?: number;
    _lmBorderCY?: number;
    _lmBorderKX?: number;
    _lmBorderKY?: number;
    _lmLastWorldUpdate?: number;
    camMinX?: number;
    camMaxX?: number;
    camMinY?: number;
    camMaxY?: number;
    srvViewMinX?: number;
    srvViewMaxX?: number;
    indexedCells?: Record<number, TestCell | VirusCell | FoodItem>;
    ghostCells?: Array<{ x: number; y: number; mass: number }>;
    playerX?: number;
    playerY?: number;
    translateX?(v: number): number;
    translateY?(v: number): number;
}
interface FakeCtx2d {
    _t: string;
    _p: Array<[number, number]>;
    strokeStyle: string;
    fillText(text: string, x: number, y: number): void;
    beginPath(): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    closePath(): void;
    stroke(): void;
}
interface DrawRenderObj {
    ctx: FakeCtx2d;
    canvasWidth: number;
    canvasHeight: number;
    scale: number;
    _lmGhostCovR?: [number, number, number, number];
    _lmViewGrid?: Array<{ name: string; r: [number, number, number, number] }>;
    calMinMax(): void;
    drawViewPorts(ctx: FakeCtx2d): void;
}
interface TilePlan {
    cols: number;
    rows: number;
    seamX: number;
    seamY: number;
    stepX: number;
    viewW: number;
    viewH: number;
    marginX?: number;
    marginY?: number;
    tiles: Array<{ x: number; y: number; col: number; row?: number }>;
}
interface SpectXYInstance {
    number: number;
    player: boolean;
    active?: boolean;
    offline?: boolean;
    clock?: number;
    slotId?: number;
    staticX: number | null;
    staticY: number | null;
    viewX: number;
    viewY: number;
    scale: number;
    mapOffsetFixed: boolean;
    mapOffsetX: number;
    mapOffsetY: number;
    fixX: number;
    fixY: number;
    _lmKX: number;
    _lmKY: number;
    _lmCamAt: number;
    _lmWorldAt: number;
    _lmTileSentAt?: number;
    _lmTileSentX?: number;
    _lmTileSentY?: number;
    _lmOri?: string;
    integrity?: boolean;
    time: number;
    socket: { readyState: number; OPEN: number } | null;
    sent: Array<[number, number, number | undefined]>;
    sendPosition(x: number, y: number): boolean | undefined;
    getX(x: number): number;
    getY(y: number): number;
    worldToRawX(x: number): number;
    worldToRawY(y: number): number;
    rawToWorldX(x: number): number;
    rawToWorldY(y: number): number;
    _lmTileRaw(now?: number): [number, number];
    _lmTileDisplay(): [number, number];
    _lmTileTick(now: number): void;
    _lmTileArrived(raw: null, now: number): boolean;
    _lmServerViewDisplay(out?: number[]): number[] | null;
    _lmServerViewWorld(): number[] | null;
    _lmCamFresh(now: number): boolean;
    _lmCoverageOk(now: number): boolean;
    outsideServerView(rawX: number, rawY: number, size: number): boolean;
}
interface SpectUnit {
    number: number;
    slotId?: number;
    player: boolean;
    playerCellIDs: number[];
    playerX: number;
    playerY: number;
    playerSize: number;
    mapOffsetFixed?: boolean;
}
interface FlipRunner {
    _applyAbsoluteVnr(newVnr: number): void;
}
interface VmContext extends vm.Context {
    window: {
        fullSpectator: boolean;
        spects: Array<SpectXYInstance | SpectUnit | Record<string, unknown>>;
        legendmod?: LmState;
        multiboxPlayerEnabled?: number | null;
        predictedGhostCells?: Array<{ x: number; y: number }>;
    };
    LM: LmState;
    legendmod: LmState;
    spects: Array<SpectXYInstance | SpectUnit | Record<string, unknown>>;
    defaultSettings: {
        foodSize: number;
        bordersColor: string;
        mbRingColorP1?: string;
        mbRingColorP4?: string;
        mbRingColorP6?: string;
    };
    defaultmapsettings: { multiboxAmount: number };
    document: { hidden: boolean };
    drawRender: DrawRenderObj;
    LM_MB_RING_DEFAULT_COLORS: Record<number, string>;
    LM_SPECT_FREE_SCALE: number;
    lmObsTrack(cell: FoodItem, n: number): void;
    lmServerViewSize(scale?: number): [number, number];
    lmFullMapPlan(w: number, h: number, vw: number, vh: number, maxN: number): TilePlan | null;
    lmSrcContributes(sp: SpectXYInstance, now: number): boolean;
}
interface EnvOpts {
    mb?: boolean;
    vector?: Array<Array<boolean | number>> | null;
    main?: Partial<LmState>;
    full?: boolean;
    spects?: Array<SpectXYInstance | SpectUnit>;
    scale?: number;
}
interface LiveMainData {
    border: [number, number, number, number];
}
interface LiveFullMapCapture {
    main: LiveMainData;
    sp: Array<{
        n: number;
        tile: number;
        staticX: number;
        staticY: number;
        border: [number, number, number, number];
        s: [number, number];
        cam: [number, number, number];
        food: Array<[number, number]>;
    }>;
}
interface LiveModesCapture {
    modes: Array<{
        label: string;
        main: LiveMainData;
        views: Array<{
            n: number;
            border: [number, number, number, number];
            s: [number, number];
            cam: [number, number, number];
            ext: Array<[number, number, number]>;
        }>;
    }>;
}

function block(start: string, from?: number, text?: string): string | null {
    const t = text || src;
    const i = t.indexOf(start, from || 0);
    if (i < 0) return null;
    let d = 0;
    for (let k = t.indexOf('{', i); k < t.length; k++) {
        if (t[k] === '{') d++;
        else if (t[k] === '}' && !--d) return t.slice(i, k + 1);
    }
    return null;
}
const methods: Array<[string, string | null]> = [
    '        drawViewPorts(ctx) {',
    '        _lmViewTrim(g, n) {',
    '        _lmConnFoodBoxes(list) {',
    '        calMinMax() {'
].map((m) => [m, block(m)]);
const spectMethods: Array<[string, string | null]> = [
    '    getX(x) {', '    getY(y) {', '    convertX(x) {', '    convertY(y) {', '    _lmTileDisplay() {', '    _lmTileRaw(now, out) {', '    _lmTileTick(now) {',
    '    _lmXf() {', '    worldToRawX(x) {', '    worldToRawY(y) {', '    rawToWorldX(x) {', '    rawToWorldY(y) {', '    _lmTileArrived(raw, now) {',
    '    _lmWorldRectDisplay(r, out) {', '    _lmServerViewDisplay(out, anyAge) {', '    _lmServerViewWorld(out, anyAge) {', '    _lmFeedOk() {',
    '    _lmCamFresh(now) {', '    _lmWorldStamp() {', '    _lmFresh(now) {', '    _lmCoverageOk(now) {', '    isSocketOpen() {',
    '    _lmRxStamp() {', '    _lmSilent(now) {', '    _lmRenewOk(now) {', '    static _lmTileGroupNow(now) {', '    static _lmTileGroupScope() {',
    '    _lmTileSync(now) {', '    _lmTileStateNow(now) {', '    _lmTileTo(next, why, reason) {', '    static _lmTileStepOk(from, why, to) {', '    static _lmTileSteps() {', '    static _lmTileIs(p, st) {'
].map((m) => [m, block(m, 0, spectSrc)]);
/* the tile renewal's constants and group health (Spect.LM_TILE_RENEW_MS ... Spect._lmTileGroup), after the class */
const grp0 = spectSrc.indexOf('/* Full Map tile renewal (Spect._lmTileTick'), grp1 = spectSrc.indexOf('window.sendAction', grp0);
/* a part of an owner file of the Spect unit (#80: engine/spect/*.js): from a to b ('' the end), null when gone */
const cut = (text: string, a: string, b: string): string | null => {
    const i = text.indexOf(a), j = b ? text.indexOf(b, i) : text.length;
    return i >= 0 && j > i ? text.slice(i, j) + '\n' : null;
};
const unitSrc = (f: string): string => _lmReadSource('LMexpress/engine/spect/' + f).replace(/\r\n/g, '\n');
/* the coordinate contract (lmRawToWorld ... lmXfInv, engine/spect/coords.js), which those methods use */
const xfSrc = cut(unitSrc('coords.js'), 'var LM_WORLD_SIZE', '');
/* the server view estimate and the planner (engine/spect/viewport-plan.js), the scratch arrays and the tile
 * constants of spect.js and the plan cache lmFullMapTilePlan (engine/spect/factories.js) */
const headParts = [cut(unitSrc('viewport-plan.js'), 'var LM_VIEW_BASE_W', ''), cut(spectSrc, '/* scratch of Spect._lmServerViewWorld', '\nif (!window.spects)'),
    cut(unitSrc('factories.js'), '/** @returns {LmFullMapPlan | null} */', '/** @param {number} index')];
const headSrc = headParts.every((p) => p) ? headParts.join('') : null;
const dv = block('        drawViewport: function (ctx, text');
/* the per-connection observation index (lmObsTrack, lmObsOfSource) the test pellets are tracked in */
const obs0 = src.indexOf('var _lmSrcObs = new Map();'), obs1 = src.indexOf('/* Speed of a cell', obs0);
/* a player's slot (lmMbSlotOf) and the slot colours the unit boxes are labelled and drawn in
 * (LM_MB_RING_DEFAULT_COLORS and their one reader lmMbSlotColor, up to LM_MB_RING_SIZE) */
const slotCol0 = src.indexOf('\nvar LM_MB_RING_DEFAULT_COLORS = {'), slotCol1 = src.indexOf('\nvar LM_MB_RING_SIZE', slotCol0);
const slotOf = block('function lmMbSlotOf(p) {'), slotCol = slotCol0 >= 0 && slotCol1 > slotCol0 ? src.slice(slotCol0, slotCol1) + '\n' : null;
/* the frame's hide step test (lmSrcContributes and what it calls): a settled box whose cells the frame leaves out says so */
const contribSrc = [/var LM_MB_STALL_MS = \d+;/, /var LM_SRC_STALE_MS = \d+;/].map((re) => (src.match(re) || [''])[0])
    .concat(['function lmSrcMainFresh(', 'function lmSrcStale(', 'function lmSrcFeeds(', 'function _lmMbStalled(', 'function lmSrcContributes('].map((m) => block(m) || '')).join('\n');
const missing = methods.concat(spectMethods).filter((m) => !m[1]).map((m) => m[0].trim()).concat(dv ? [] : ['drawViewport'])
    .concat(headSrc ? [] : ['spect unit lmServerViewSize / lmFullMapPlan / lmFullMapTilePlan'])
    .concat(xfSrc ? [] : ['spect unit coordinate contract (coords.js)'])
    .concat(grp0 >= 0 && grp1 > grp0 ? [] : ['spect.js tile renewal constants'])
    .concat(obs0 >= 0 && obs1 > obs0 ? [] : ['lmObsTrack / lmObsOfSource'])
    .concat(slotOf ? [] : ['lmMbSlotOf']).concat(slotCol ? [] : ['LM_MB_RING_DEFAULT_COLORS']);
if (missing.length) { console.log('FAIL code not found: ' + missing.join(', ')); process.exit(1); }

function env(o?: EnvOpts) {
    const opts = o || {};
    const LM: LmState = {
        food: [], foodMulti: [], viewXTrue: 0, viewYTrue: 0, multiBoxPlayerExists: opts.mb !== false, mapOffsetFixed: true,
        mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071, mapOffsetX: 0, mapOffsetY: 0, vector: opts.vector || null, vnr: 0
    };
    if (opts.main) Object.assign(LM, opts.main);
    const boxes: DrawnBox[] = [];
    const ctx2d: FakeCtx2d = {
        _t: '', _p: [], strokeStyle: '',
        fillText(text: string) { this._t = text; },
        beginPath() { this._p = []; },
        moveTo(x: number, y: number) { this._p.push([x, y]); },
        lineTo(x: number, y: number) { this._p.push([x, y]); },
        closePath() { },
        stroke() {
            const xs = this._p.map((p) => p[0]), ys = this._p.map((p) => p[1]);
            boxes.push({ label: this._t, color: this.strokeStyle, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) });
        }
    };
    const win: VmContext['window'] = { fullSpectator: !!opts.full, spects: opts.spects || [] };
    win.legendmod = LM;
    const c = {
        window: win, LM, legendmod: LM, spects: win.spects, defaultSettings: { foodSize: 5, bordersColor: '#ff0000' },
        defaultmapsettings: { multiboxAmount: 3 }, Math, Number, String, console, document: { hidden: false }, Date: FDate
    } as unknown as VmContext;
    vm.createContext(c);
    /* lmStateTable of lib-guard.js (STATE-2): the body of _lmTileTo */
    vm.runInContext(sourcePaths.readStateTable() + src.slice(obs0, obs1) + slotCol! + '\n' + slotOf! + '\n' + contribSrc + '\n' + xfSrc! + headSrc! +
        'var drawRender = {' + methods.map((m) => m[1]!).concat([dv!]).join(',\n') + '};' +
        /* a spectator connection with spect.js's own coordinate and tile code */
        'var SpectXY = class { constructor(p) { this.sent = []; this.socket = null; Object.assign(this, p); }\n' +
        'sendPosition(x, y) { if (this.offline) return; this.sent.push([x, y, this.clock]); return true; }\n' +
        spectMethods.map((m) => m[1]!).join('\n') + '\n' +
        /* the view model of the live captures: the server sends a cell while its circle reaches into
         * the pellet (radius 10) view box, so a bigger cell is in view up to (size - 10) past it */
        'outsideServerView(rawX, rawY, size) { var v = this._lmServerViewWorld(); if (!v) return false;\n' +
        'var x = this.rawToWorldX(rawX), y = this.rawToWorldY(rawY), pad = size > 10 ? size - 10 : 0;\n' +
        'return x < v[0] - pad || y < v[1] - pad || x > v[2] + pad || y > v[3] + pad; }\n};' +
        /* the methods name their class (Spect._lmTileGroupNow, Spect.LM_TILE_RENEW_MS) */
        '\nvar Spect = SpectXY;\n' + spectSrc.slice(grp0, grp1), c);
    const dr = c.drawRender;
    /* pellets put into foodMulti go into their connection's index too, as in spect.js */
    Object.defineProperty(LM.foodMulti, 'track', { value: (cell: FoodItem, n: number) => c.lmObsTrack(cell, n) });
    dr.ctx = ctx2d; dr.canvasWidth = 1600; dr.canvasHeight = 900; dr.scale = opts.scale || 0.5;
    const spectFactory = vm.runInContext('(p) => new SpectXY(p)', c) as (p: object) => SpectXYInstance;
    return {
        c, LM, dr, win, boxes,
        spect(p: object): SpectXYInstance {
            const sp = spectFactory(p);
            win.spects.push(sp);
            return sp;
        },
        frame(): DrawnBox[] {
            boxes.length = 0;
            dr.calMinMax();
            dr.drawViewPorts(ctx2d);
            return boxes.slice();
        }
    };
}
/* food spread +-r around (cx, cy), owned by connection `spectator` (0 = main) */
function food(list: FoodMultiArray, cx: number, cy: number, r: number, spectator: number): void {
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
        const f: FoodItem = { x: cx - r + i * r / 5, y: cy - r + j * r / 5, spectator, isFood: true, _foodMultiIdx: list.length };
        list.push(f);
        if (list.track && spectator > 0) list.track(f, spectator);
    }
}
/* a unit as addBox makes it: its connection number and its slot (here number + 1) */
const unit = (number: number, x: number, y: number, slotId?: number): SpectUnit => ({
    number, slotId: slotId || number + 1, player: true, playerCellIDs: [number * 1e9 + 1], playerX: x, playerY: y, playerSize: 100
});
const byLabel = (bs: DrawnBox[], l: string): DrawnBox | undefined => bs.find((b) => b.label === l);
const same = (a: DrawnBox | undefined, b: DrawnBox | undefined): boolean => !!a && !!b && a.minX === b.minX && a.maxX === b.maxX && a.minY === b.minY && a.maxY === b.maxY;
const MAP = 15957;

/* 1. boxes P1, P2, P3: food boxes padded on both sides; unchanged by zoom, window size, unit switch */
{
    const u1 = unit(1, 4000, 3000), u2 = unit(2, -6000, -2000);
    const e = env({ spects: [u1, u2], scale: 0.5 });
    food(e.LM.food, 0, 0, 2500, 0);
    food(e.LM.foodMulti, 4000, 3000, 2000, 1);
    food(e.LM.foodMulti, -6000, -2000, 1500, 2);
    const normal = e.frame();
    const b1 = byLabel(normal, 'P1'), b2 = byLabel(normal, 'P2'), b3 = byLabel(normal, 'P3');
    check('box P2 is unit 1\'s food box, padded by the food radius on both sides', b2 && b2.minX === 4000 - 2000 - 15 && b2.maxX === 4000 + 2000 + 15 && b2.maxY === 3000 + 2000 + 15, b2 && [b2.minX, b2.maxX, b2.maxY]);
    check('box P3 is unit 2\'s food box (not unit 1\'s food)', b3 && b3.minX === -6000 - 1500 - 15 && b3.maxY === -2000 + 1500 + 15, b3 && [b3.minX, b3.maxY]);
    check('box P1 is the main connection\'s food only, padded on both sides', b1 && b1.minX === -2515 && b1.maxX === 2515, b1 && [b1.minX, b1.maxX]);
    e.dr.scale = 0.02; /* World Spectate zoomed out over the whole map */
    const world = e.frame();
    check('zoom: boxes P1, P2, P3 unchanged', same(byLabel(world, 'P1'), b1) && same(byLabel(world, 'P2'), b2) && same(byLabel(world, 'P3'), b3));
    e.dr.canvasWidth = 3840; e.dr.canvasHeight = 600; e.dr.scale = 1.3; /* browser resize */
    check('window resize: boxes unchanged', same(byLabel(e.frame(), 'P2'), b2) && same(byLabel(e.frame(), 'P1'), b1));
    e.win.multiboxPlayerEnabled = 2; e.LM.viewXTrue = 0; /* switch the controlled unit */
    const sw = e.frame();
    check('switching units: boxes P2 and P3 stay', same(byLabel(sw, 'P2'), b2) && same(byLabel(sw, 'P3'), b3));
    check('unit boxes inside the map', [b2, b3].every((b) => !!b && b.minX > -MAP && b.maxX < MAP && b.minY > -MAP && b.maxY < MAP));
}
/* 2. a unit without food: estimated server view from its size, not the main screen around it */
{
    const u1 = unit(1, 1000, 500);
    const e = env({ spects: [u1], scale: 0.5 });
    food(e.LM.food, 0, 0, 2500, 0);
    const b = byLabel(e.frame(), 'P2 est.');
    const s = Math.pow(64 / 100, 0.4), w = 2028.7 / s;
    check('unit without food: "P2 est." box from its size', b && Math.abs(b.maxX - b.minX - w) < 1e-6 && Math.abs((b.minX + b.maxX) / 2 - 1000) < 1e-6, b && [b.minX, b.maxX]);
    e.dr.scale = 0.05; e.dr.canvasWidth = 400;
    check('unit without food: estimate unchanged by zoom and window size', same(byLabel(e.frame(), 'P2 est.'), b));
}
/* 3. units by role and number: a spectator before the unit, a unit at x = 0 */
{
    const e = env({ full: true });
    e.spect({ number: 1, player: false, staticX: 0, staticY: 0, mapOffsetFixed: false });
    const u = e.spect(Object.assign(unit(2, 0, 0)));
    food(e.LM.foodMulti, 0, 0, 1000, 2);
    const bs = e.frame();
    const p3 = byLabel(bs, 'P3');
    check('a unit after a spectator in spects gets its box (its slot)', !!p3, JSON.stringify(bs.map((b) => b.label)));
    check('a unit at the map centre (x = 0) gets its box', p3 && p3.minX === -1015);
    void u;
}
/* 4. no stale box P1 after the food is gone (disconnect, server switch) */
{
    const e = env({ spects: [], scale: 0.5 });
    food(e.LM.food, 9000, 9000, 2000, 0);
    check('box P1 drawn while there is food', !!byLabel(e.frame(), 'P1'));
    e.LM.food = [];
    check('no food: box P1 not drawn at the old server view', !byLabel(e.frame(), 'P1'));
}
/* 5. a Full Map spectator's food is not a unit's: box P2 and the multibox culling box exclude it */
{
    const e = env({ full: true });
    e.spect(Object.assign(unit(1, 2000, 1000), { mapOffsetFixed: true }));
    food(e.LM.foodMulti, 2000, 1000, 1500, 1);
    e.spect({ number: 2, player: false, staticX: -4500, staticY: -5600, mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0 });
    food(e.LM.foodMulti, -4500, -5600, 2400, 2);
    const bs = e.frame();
    const b2 = byLabel(bs, 'P2'), v2 = byLabel(bs, 'Viewport# 2 food');
    check('box P2 is the unit\'s food only', b2 && b2.minX === 2000 - 1500 - 15 && b2.maxY === 1000 + 1500 + 15, b2 && [b2.minX, b2.maxY]);
    check('the spectator has its own food box', v2 && v2.minX === -4500 - 2400 - 15);
    check('no full-spectator box around the unit', !byLabel(bs, 'Viewport# 1'));
}

/* ---- Full Map ---- */
const spectAt = (number: number, sx: number | null, sy: number | null, o?: Record<string, unknown>): Record<string, unknown> => Object.assign({
    number, player: false, staticX: sx, staticY: sy, isSpectateEnabled: true, isFreeSpectate: true,
    mapOffsetFixed: false, mapOffsetX: 0, mapOffsetY: 0, fixX: 1, fixY: 1, fix3x: 0, fix3y: 0, _lmKX: 1, _lmKY: 1, _lmCamAt: 0,
    socket: { readyState: 1, OPEN: 1 }, time: 0, _lmWorldAt: 0
}, o || {});
const covers = (plan: { tiles: Array<{ x: number; y: number }> }, vw: number, vh: number, half: number): [number, number] | null => {
    for (let x = -half; x <= half; x += 37) for (let y = -half; y <= half; y += 37) {
        if (!plan.tiles.some((t) => Math.abs(x - t.x) <= vw / 2 && Math.abs(y - t.y) <= vh / 2)) return [x, y];
    }
    return null;
};
/* 6. the grid from the measured view: 15 connections on agar.io, seams overlap, outer views at the edge */
{
    const e = env({ full: true, mb: false });
    const view = e.c.lmServerViewSize();
    /* live: every pellet centre of 15 settled free spectators within 2535.8 x 1485.9 of the camera */
    check('free spectator server view: measured 5071.7 x 2971.9 (scale 0.4)', Math.abs(view[0] - 5071.75) < 0.01 && Math.abs(view[1] - 2972) < 0.01, view);
    const plan = e.c.lmFullMapPlan(14142.135623730952, 14142.135623730952, view[0], view[1], 15);
    check('agar.io map: 3 x 5 = 15 connections (no more than before)', plan && plan.cols === 3 && plan.rows === 5 && plan.tiles.length === 15, plan && [plan.cols, plan.rows]);
    check('the tiles cover the whole map', plan && covers(plan, view[0], view[1], 7071.07) === null, plan && covers(plan, view[0], view[1], 7071.07));
    check('seams overlap by 528 / 175 (the centred cut: 357 / 143)', plan && Math.abs(plan.seamX - 528.56) < 0.1 && Math.abs(plan.seamY - 175.47) < 0.1 &&
        Math.abs(view[0] - plan.stepX - plan.seamX) < 1e-9, plan && [plan.seamX, plan.seamY]);
    const ext = plan && [Math.min(...plan.tiles.map((t) => t.x - view[0] / 2)), Math.max(...plan.tiles.map((t) => t.x + view[0] / 2)),
        Math.min(...plan.tiles.map((t) => t.y - view[1] / 2)), Math.max(...plan.tiles.map((t) => t.y + view[1] / 2))];
    check('the outer views reach 8 past every map edge, no more', ext && ext.every((v) => Math.abs(Math.abs(v) - 7071.07 - 8) < 0.01), ext);
    check('the grid is centred: a mirrored tile is another tile', plan && plan.tiles.every((t) => plan.tiles.some((u) => Math.abs(u.x + t.x) < 1e-6 && Math.abs(u.y + t.y) < 1e-6)));
    /* cameras settle within 0.5 units (live): seams lose at most 1 unit, the edge reach 0.5 */
    check('cameras 0.5 off: still covered', plan && covers({ tiles: plan.tiles.map((t) => ({ x: t.x + 0.5 * (t.col - 1), y: t.y - 0.5 })) }, view[0], view[1], 7071.07) === null);
    const old = e.c.lmFullMapPlan(14142.135623730952, 14142.135623730952, 5000, 2940, 15);
    check('the 5000 x 2940 food-box estimate still fits 3 x 5 with seams', old && old.tiles.length === 15 && old.seamY > 100, old && [old.cols, old.rows, old.seamY]);
    const slightly = e.c.lmFullMapPlan(14700, 14700, view[0], view[1], 15);
    check('a slightly bigger map than 14142 still gets 15 (seams >= 0 inside the budget)', (slightly ? slightly.tiles.length : 0) === 15);
    check('a map that needs more than 15 connections is refused', e.c.lmFullMapPlan(14142, 14142, 3000, 2000, 15) === null);
    /* #80 B3: the planner is its own classic script (engine/spect/viewport-plan.js, loaded right
     * before spect.js): run alone, with no Spect and no main client, it gives the same plan */
    const vp = vm.createContext({ window: {}, Math }) as vm.Context & { window: Record<string, unknown> };
    vm.runInContext(_lmReadSource('LMexpress/engine/spect/viewport-plan.js'), vp);
    const vSize = vm.runInContext('lmServerViewSize', vp) as (s: number, out?: number[]) => number[];
    const vPlan = vm.runInContext('lmFullMapPlan', vp) as (w: number, h: number, vw: number, vh: number, n?: number) => TilePlan | null;
    const size = vSize(0.4), alone = vPlan(14142.135623730952, 14142.135623730952, size[0], size[1], 15);
    check('viewport-plan.js alone: scale 0.4 plans 3 x 5 = 15 tiles with overlapping seams, 8 past the edges',
        !!alone && alone.cols === 3 && alone.rows === 5 && alone.tiles.length === 15 && alone.seamX > 0 && alone.seamY > 0 &&
        (alone.marginX || 0) >= 8 && (alone.marginY || 0) >= 8, alone && [alone.cols, alone.rows, alone.seamX, alone.seamY, alone.marginX, alone.marginY]);
    check('viewport-plan.js alone: the same plan as in the page', JSON.stringify(alone) === JSON.stringify(plan));
    check('viewport-plan.js alone: budget 1 and an empty map give no plan', vPlan(14142, 14142, size[0], size[1], 1) === null && vPlan(0, 14142, size[0], size[1], 15) === null);
    const scratch = [0, 0];
    check('viewport-plan.js alone: lmServerViewSize fills the array it is given (no new one per frame)', vSize(0.4, scratch) === scratch && scratch[0] === size[0] && scratch[1] === size[1]);
    check('viewport-plan.js alone: window.lmServerViewSize / lmPlayerViewScale / lmFullMapPlan are its functions',
        vp.window.lmServerViewSize === vSize && vp.window.lmFullMapPlan === vPlan && vp.window.lmPlayerViewScale === vm.runInContext('lmPlayerViewScale', vp));
}
/* 7. tile target -> this connection's raw frame -> back, for all 4 orientations, Rotate Map on/off */
{
    const bad: string[] = [];
    for (const rot of [null, [[true, false]], [[false, true]], [[true, true]]]) {
        for (const fx of [1, -1]) for (const fy of [1, -1]) {
            const e = env({ full: true, mb: false, vector: rot, main: { mapOffsetX: 1234, mapOffsetY: -777, mapMinX: -7071 - 1234, mapMaxX: 7071 - 1234, mapMinY: -7071 + 777, mapMaxY: 7071 + 777 } });
            const s = e.spect(spectAt(1, -4714, 5656.8, { mapOffsetFixed: true, mapOffsetX: -2500, mapOffsetY: 3100, fixX: fx, fixY: fy }));
            const raw = s._lmTileRaw(), d = s._lmTileDisplay();
            const backX = s.getX(raw[0]), backY = s.getY(raw[1]);
            /* display -> world: undo Rotate Map, take the map centre off */
            const v = rot && rot[0];
            const ux = v && v[0] ? e.LM.mapMaxX - (backX - e.LM.mapMinX) : backX, uy = v && v[1] ? e.LM.mapMaxY - (backY - e.LM.mapMinY) : backY;
            const wx = ux - (e.LM.mapMinX + e.LM.mapMaxX) / 2, wy = uy - (e.LM.mapMinY + e.LM.mapMaxY) / 2;
            /* the raw target is this connection's own frame: border centre + orientation * world */
            const rx = 2500 + fx * -4714, ry = -3100 + fy * 5656.8;
            if (Math.abs(wx + 4714) > 0.51 || Math.abs(wy - 5656.8) > 0.51 || Math.abs(raw[0] - rx) > 0.51 || Math.abs(raw[1] - ry) > 0.51 ||
                Math.abs(backX - d[0]) > 0.51) bad.push([JSON.stringify(rot), fx, fy, raw, [wx, wy]].join(' '));
        }
    }
    check('tile target round-trips to raw and back (4 orientations x Rotate Map)', !bad.length, bad.join(' | '));
}
/* 8. sending: nothing before the borders, at once, every 500 ms on the way, once a second when there */
{
    const e = env({ full: true, mb: false });
    const s = e.spect(spectAt(1, 0, -5657));
    s.clock = 1000; s._lmTileSentAt = 0; s._lmTileSentX = s._lmTileSentY = NaN;
    s._lmTileTick(1000);
    check('no send before this connection\'s border is fixed (it went out unconverted)', s.sent.length === 0);
    s.mapOffsetFixed = true;
    s._lmTileTick(1000);
    check('sent at once when the border is known', s.sent.length === 1 && s.sent[0][1] === -5657, JSON.stringify(s.sent));
    for (let t = 1100; t < 1500; t += 100) s._lmTileTick(t);
    check('not again within 500 ms while the camera glides (it was every 50 ms)', s.sent.length === 1, s.sent.length);
    s._lmTileTick(1500);
    check('every 500 ms while the camera is on its way', s.sent.length === 2);
    s.viewX = 3; s.viewY = -5645; s._lmCamAt = 1560; /* opcode 17: the camera is 12 off: not there (LM_TILE_SETTLED 4, it was 16) */
    s._lmTileTick(1600);
    check('camera 12 off the tile: not there (an arrived corner tile must still reach past the map edge)', s.sent.length === 2 && !s._lmTileArrived(null, 1600), s.sent.length);
    s.viewY = -5654; /* 3 off: there */
    for (let t = 1600; t < 2500; t += 100) s._lmTileTick(t);
    check('camera on the tile: no resend for a second', s.sent.length === 2, s.sent.length);
    s._lmTileTick(2500);
    check('camera on the tile: refreshed after a second', s.sent.length === 3, s.sent.length);
    s._lmCamAt = 2560; s.viewY = -5620; /* 37 off: not there (it was "there" within 64) */
    s._lmTileTick(2600); s._lmTileTick(2900);
    const lenBefore = s.sent.length;
    s._lmTileTick(3000);
    check('camera 37 off the tile: not there, back to 500 ms', lenBefore === 3 && s.sent.length === 4, s.sent.length);
    s._lmCamAt = 3010; s.viewY = -5657;
    s.fixY = -1; /* orientation found: the raw target changes */
    s._lmTileTick(3020);
    check('a changed raw target goes out at once', s.sent.length === 5 && s.sent[4][1] === 5657, JSON.stringify(s.sent[4]));
    s.offline = true; s._lmTileTick(3600); s.offline = false;
    s._lmTileTick(3610);
    check('a send the socket refused is retried', s.sent.length === 6);
    let n = 0; const s2 = e.spect(spectAt(2, 0, 0, { mapOffsetFixed: true })); s2.sendPosition = () => (n++, true);
    for (let t = 0; t < 20000; t += 100) s2._lmTileTick(t);
    check('a camera that never arrives: at most 2 targets a second (it was 20)', n <= 41, n);
}
/* 8b. opcode 17 only on change: a tile camera that already sat on its target when the target was
 * first sent (the centre tile: the camera starts at the map centre) gets no newer 17, and stayed
 * stale for good (stalled, no coverage, "Viewport# n stale") */
{
    const e = env({ full: true, mb: false });
    const run = (off: number) => {
        const s = e.spect(spectAt(e.win.spects.length + 1, 0, 0, { mapOffsetFixed: true, tile: 7, scale: 0.4 }));
        const raw = s._lmTileRaw(1e12);
        let cur = 1e12;
        NOW = cur; s.viewX = raw[0] + off; s.viewY = raw[1] - 1; s._lmCamAt = cur - 300; /* reported once, before the target */
        s._lmTileTick(cur);
        const sent = s.sent.length;
        let fresh = true, arrived = true, cover = true, ticks = 0;
        for (let t = 100; t <= 5000; t += 100) {
            cur = 1e12 + t; NOW = cur; s.time = s._lmWorldAt = cur;
            const before = s.sent.length; s._lmTileTick(cur); if (s.sent.length > before) ticks++;
            fresh = fresh && s._lmCamFresh(cur); arrived = arrived && s._lmTileArrived(null, cur); cover = cover && s._lmCoverageOk(cur);
        }
        const labels = e.frame().filter((b) => /^Viewport# /.test(b.label)).map((b) => b.label);
        return { s, sent, fresh, arrived, cover, ticks, labels, cur };
    };
    const on = run(2);
    check('camera already on its target when it was sent, no newer opcode 17: fresh, arrived and coverage for 5 s, refreshed once a second, "Viewport# n"',
        on.sent === 1 && on.fresh && on.arrived && on.cover && on.ticks === 5 && on.labels.length === 1 && on.labels[0] === 'Viewport# ' + on.s.number,
        JSON.stringify([on.sent, on.fresh, on.arrived, on.cover, on.ticks, on.labels]));
    e.win.spects.length = 0;
    const away = run(30);
    check('camera 30 off its target when it was sent, no newer opcode 17: not fresh after a second (an old camera elsewhere is no view)',
        !away.fresh && !away.cover && !away.s._lmCamFresh(away.cur) && away.labels[0] === 'Viewport# ' + away.s.number + ' stale', JSON.stringify([away.fresh, away.cover, away.labels]));
    NOW = null;
}
/* 9. spectator boxes: none while connecting, the tile and "moving" on the way, one box when there */
{
    const e = env({ full: true, mb: false });
    const s = e.spect(spectAt(1, -4543.2, -5593.1));
    const first = e.frame();
    check('connecting spectator: no box at all (its planned tile is no view; it drew "Tile 1")', first.length === 1 && first[0].label === 'map', JSON.stringify(first.map((b) => b.label)));
    s.mapOffsetFixed = true; s.viewX = 0; s.viewY = 0;
    check('a camera from the border centre only (no opcode 17): no box yet', !e.frame().some((b) => /^Viewport#/.test(b.label)));
    NOW = 5e11; s._lmCamAt = NOW; s.time = s._lmWorldAt = NOW; s.scale = 0.4;
    const mv = e.frame(), moving = byLabel(mv, 'Viewport# 1 moving');
    check('gliding from the map centre: "moving" box around the server camera, no tile box', moving && Math.abs((moving.minX + moving.maxX) / 2) < 1e-6 &&
        Math.abs(moving.maxX - moving.minX - 5071.75) < 1e-6 && mv.length === 2, moving && [moving.minX, moving.maxX, mv.length]);
    s.viewX = -4543.2 + 0.4; s.viewY = -5593.1 - 0.3; /* settled (live: within 0.5) */
    const at = e.frame(), box = byLabel(at, 'Viewport# 1');
    check('on its tile: one box (Viewport# 1)', box && at.length === 2 && !byLabel(at, 'Viewport# 1 moving') &&
        Math.abs(box.minX - (-4543.2 + 0.4 - 5071.75 / 2)) < 1e-6, JSON.stringify(at.map((b) => b.label)));
    e.dr.scale = 0.03; e.dr.canvasWidth = 5000;
    check('box unchanged by zoom and window size', same(byLabel(e.frame(), 'Viewport# 1'), box));
    e.LM.vector = [[true, true]];
    const rt = byLabel(e.frame(), 'Viewport# 1');
    check('Rotate Map: the box mirrored with the map', rt && Math.abs((rt.minX + rt.maxX) / 2 - (4543.2 - 0.4)) < 1e-6 && Math.abs((rt.minY + rt.maxY) / 2 - (5593.1 + 0.3)) < 1e-6);
    e.LM.vector = null;
    /* orientation PROVISIONAL / CONFLICTED: placed with the guess (maybe the mirror tile), its
     * cells not drawn: never the settled white box (it was 'Viewport# 1', 9086 units off) */
    s.integrity = true;
    for (const st of ['PROVISIONAL', 'CONFLICTED']) {
        s._lmOri = st;
        const u = e.frame();
        check('orientation ' + st + ': "Viewport# 1 unverified" in the estimate colour', !!byLabel(u, 'Viewport# 1 unverified') && !byLabel(u, 'Viewport# 1') && u.length === 2, JSON.stringify(u.map((b) => b.label)));
    }
    s._lmOri = 'VERIFIED';
    check('orientation VERIFIED: "Viewport# 1"', !!byLabel(e.frame(), 'Viewport# 1'));
    /* freshness: a camera, world or socket that stopped is drawn where it was, as "stale" (a
     * camera a minute old was the settled white box and counted as coverage) */
    check('fresh camera and world, socket open: coverage (_lmCoverageOk) and the settled box', s._lmCoverageOk(NOW) && !!byLabel(e.frame(), 'Viewport# 1'));
    /* covering is not contributing: its world 600 ms behind the main socket's fresh updates, the
     * frame (lmSrcContributes) leaves its cells out while its view still covers its place */
    e.LM._lmLastWorldUpdate = NOW; s._lmWorldAt = NOW - 600;
    const nd = e.frame(), ndBox = byLabel(nd, 'Viewport# 1 not drawn');
    check('covering, world 600 ms behind the main socket: the settled box as "Viewport# 1 not drawn" (it read as a view whose cells are drawn)',
        s._lmCoverageOk(NOW) && !e.c.lmSrcContributes(s, NOW) && !!ndBox && !!box && Math.abs(ndBox.maxX - box.maxX) < 1e-6 && !byLabel(nd, 'Viewport# 1') && nd.length === 2 &&
        Math.abs(ndBox.minX - box.minX) < 1e-6, JSON.stringify(nd.map((b) => b.label)));
    e.LM._lmLastWorldUpdate = NOW - 450;
    check('    ... the main socket late too (busy page): contributing again, "Viewport# 1"', e.c.lmSrcContributes(s, NOW) && !!byLabel(e.frame(), 'Viewport# 1'));
    e.LM._lmLastWorldUpdate = 0; s._lmWorldAt = NOW;
    s._lmCamAt = NOW - 1500;
    const old = e.frame(), oldBox = byLabel(old, 'Viewport# 1 stale');
    check('camera 1.5 s old: "Viewport# 1 stale" (not settled, not arrived, no coverage), still at the old camera', !!oldBox && !byLabel(old, 'Viewport# 1') &&
        !s._lmTileArrived(null, NOW) && !s._lmCoverageOk(NOW) && s._lmServerViewWorld() === null && !!box && Math.abs(oldBox.minX - box.minX) < 1e-6, JSON.stringify(old.map((b) => b.label)));
    s._lmCamAt = NOW; s.time = s._lmWorldAt = NOW - 4000;
    check('world 4 s old (camera fresh): stale, no coverage', !!byLabel(e.frame(), 'Viewport# 1 stale') && !s._lmCoverageOk(NOW));
    s.time = NOW; s._lmWorldAt = 0;
    check('an update started (time) but none parsed whole (_lmWorldAt 0): no world, stale', !!byLabel(e.frame(), 'Viewport# 1 stale'));
    s._lmWorldAt = NOW - 200;
    check('_lmWorldAt 200 ms old: settled box again', !!byLabel(e.frame(), 'Viewport# 1') && s._lmCoverageOk(NOW));
    s.socket = { readyState: 3, OPEN: 1 };
    check('socket closed: stale, no coverage', !!byLabel(e.frame(), 'Viewport# 1 stale') && !s._lmCoverageOk(NOW));
    s.socket = { readyState: 1, OPEN: 1 }; s._lmWorldAt = NOW;
    check('LM_TILE_SETTLED is at most half LM_FULLMAP_EDGE (an arrived corner tile still reaches past the map edge)',
        vm.runInContext('LM_TILE_SETTLED * 2 <= LM_FULLMAP_EDGE', e.c));
    s._lmOri = 'PROVISIONAL'; s.viewX = 0; s.viewY = 0;
    check('gliding and unverified: "Viewport# 1 moving unverified"', !!byLabel(e.frame(), 'Viewport# 1 moving unverified'));
    s._lmOri = 'VERIFIED';
    s._lmCamAt = 0; food(e.LM.foodMulti, 100, 200, 300, 1);
    check('no camera but food: its food box, labelled food', !!byLabel(e.frame(), 'Viewport# 1 food'));
    /* socket closed (onclose: resetConnectionState, flushCellsData) or given up: no view, no box */
    e.LM.foodMulti = []; s.mapOffsetFixed = false;
    check('closed or given-up spectator: no box (it drew "Tile 1" like one still connecting)', e.frame().length === 1);
}
/* 10. boxes in the frame the cells are drawn in: 4 orientations x per-axis scale x Rotate Map */
{
    const bad: string[] = [];
    let n = 0;
    for (const rot of [null, [[true, false]], [[false, true]], [[true, true]]]) {
        for (const fx of [1, -1]) for (const fy of [1, -1]) for (const [kx, ky] of [[1, 1], [0.995453, 1.004765], [1.004869, 0.996175]]) {
            const e = env({
                full: true, mb: false, vector: rot, main: {
                    mapOffsetX: -2990, mapOffsetY: -3148, _lmBorderCX: 2990, _lmBorderCY: 3148,
                    _lmBorderKX: 1.00268, _lmBorderKY: 1.00388, mapMinX: 2990 - 7052, mapMaxX: 2990 + 7052, mapMinY: 3148 - 7044, mapMaxY: 3148 + 7044
                }
            });
            const cam = [1234, -2345];
            const s = e.spect(spectAt(1, 0, 0, {
                mapOffsetFixed: true, mapOffsetX: 1764, mapOffsetY: -2040, fixX: fx, fixY: fy, _lmKX: kx, _lmKY: ky,
                viewX: cam[0], viewY: cam[1], scale: 0.4, _lmCamAt: NOW, time: NOW, _lmWorldAt: NOW, staticX: null, staticY: null
            }));
            const b = byLabel(e.frame(), 'Viewport# 1');
            if (!b) { bad.push('no box ' + [JSON.stringify(rot), fx, fy, kx].join()); continue; }
            /* raw points just inside / outside the server view (world half size / k), drawn by getX like the cells */
            const hw = 5071.75 / 2 / kx, hh = 2972 / 2 / ky;
            const pts: Array<[number, number, boolean]> = [[hw - 1, 0, true], [-hw + 1, hh - 1, true], [0, -hh + 1, true], [hw + 1, 0, false], [0, -hh - 1, false], [-hw - 1, hh + 1, false]];
            for (const [ox, oy, inside] of pts) {
                const x = s.getX(cam[0] + ox), y = s.getY(cam[1] + oy);
                const isIn = x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
                n++;
                if (isIn !== inside) bad.push([JSON.stringify(rot), fx, fy, kx, ox.toFixed(0), oy.toFixed(0), inside].join());
            }
        }
    }
    check('a cell just inside the server view is drawn inside the box, just outside outside (' + n + ' points, 4 orientations x 3 scales x Rotate Map)', !bad.length, bad.slice(0, 4).join(' | '));
}
/* 11. live agar.io (15 settled Full Map spectators, developers/tests/lib/fullmap-views-live.json):
 *     every pellet a spectator got is inside its box, the box is tight, neighbours overlap */
{
    const L = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', 'fullmap-views-live.json'), 'utf8')) as LiveFullMapCapture;
    for (const rot of [null, [[true, true]]]) {
        const mb = L.main.border, W = 14142.135623730952;
        const liveEnv = () => env({
            full: true, mb: false, vector: rot, main: {
                mapOffsetX: -(mb[0] + mb[2]) / 2, mapOffsetY: -(mb[1] + mb[3]) / 2, _lmBorderCX: (mb[0] + mb[2]) / 2, _lmBorderCY: (mb[1] + mb[3]) / 2,
                _lmBorderKX: W / (mb[2] - mb[0]), _lmBorderKY: W / (mb[3] - mb[1]), mapMinX: mb[0], mapMinY: mb[1], mapMaxX: mb[2], mapMaxY: mb[3]
            }
        });
        const liveSpect = (e: ReturnType<typeof env>, q: LiveFullMapCapture['sp'][number]) => e.spect(spectAt(q.n, q.staticX, q.staticY, {
            mapOffsetFixed: true, mapOffsetX: -(q.border[0] + q.border[2]) / 2, mapOffsetY: -(q.border[1] + q.border[3]) / 2,
            fixX: q.s[0], fixY: q.s[1], _lmKX: W / (q.border[2] - q.border[0]), _lmKY: W / (q.border[3] - q.border[1]), viewX: q.cam[0], viewY: q.cam[1], scale: q.cam[2], _lmCamAt: NOW, time: NOW, _lmWorldAt: NOW
        }));
        const e = liveEnv();
        const sps = L.sp.map((q) => liveSpect(e, q));
        const bs = e.frame();
        const tag = rot ? ' (Rotate Map)' : '';
        check('live: 15 spectators on their tiles, 15 boxes labelled Viewport# n, no tile or moving boxes' + tag,
            L.sp.every((q) => byLabel(bs, 'Viewport# ' + q.n)) && !bs.some((b) => /^Tile|moving/.test(b.label)), JSON.stringify(bs.map((b) => b.label)));
        const outside: string[] = [], gaps: string[] = [];
        const mapB = byLabel(bs, 'map')!;
        /* the real views (what the server sends); the drawn boxes are trimmed where they overlap */
        const real = (sp: SpectXYInstance): { minX: number; minY: number; maxX: number; maxY: number } => {
            const r = sp._lmServerViewDisplay()!;
            return { minX: r[0], minY: r[1], maxX: r[2], maxY: r[3] };
        };
        L.sp.forEach((q, i) => {
            const sp = sps[i], b = real(sp);
            const pts = q.food.map((f) => [sp.getX(f[0]), sp.getY(f[1])]);
            for (const p of pts) if (p[0] < b.minX - 1 || p[0] > b.maxX + 1 || p[1] < b.minY - 1 || p[1] > b.maxY + 1) outside.push(q.n + ':' + p.map((v) => v.toFixed(1)));
            /* tight: on every side away from the map edge a pellet came within 40 of the box edge (pellets are sparse) */
            const g = [Math.min(...pts.map((p) => p[0] - b.minX)), Math.min(...pts.map((p) => b.maxX - p[0])), Math.min(...pts.map((p) => p[1] - b.minY)), Math.min(...pts.map((p) => b.maxY - p[1]))];
            const atEdge = [b.minX < mapB.minX + 30, b.maxX > mapB.maxX - 30, b.minY < mapB.minY + 30, b.maxY > mapB.maxY - 30];
            g.forEach((v, k) => { if (!atEdge[k] && v > 40) gaps.push(q.n + ':' + 'LRTB'[k] + v.toFixed(1)); });
        });
        check('live: every pellet a spectator got while settled is inside its view' + tag, !outside.length, outside.slice(0, 5).join(' '));
        /* the ghost cells read every spectator's view every frame into one kept array: same box */
        const keep = [0, 0, 0, 0];
        const sameBox = sps.every((sp) => {
            const a = sp._lmServerViewDisplay()!, b = sp._lmServerViewDisplay(keep)!;
            return b === keep && a.every((v, k) => v === b[k]);
        });
        check('live: the view filled into a kept array is the same box (no new array)' + tag, sameBox);
        check('live: the views are tight (a pellet within 40 of every inner edge)' + tag, !gaps.length, gaps.join(' '));
        /* neighbours on the grid (tile index: row * 3 + col of 6024750d's centred 3 x 5 cut) */
        const spOf = (t: number) => sps[L.sp.findIndex((q) => q.tile === t)];
        const ov = (a: { minX: number; maxX: number; minY: number; maxY: number }, b: { minX: number; maxX: number; minY: number; maxY: number }, k: number) =>
            Math.min(a[k ? 'maxY' : 'maxX'], b[k ? 'maxY' : 'maxX']) - Math.max(a[k ? 'minY' : 'minX'], b[k ? 'minY' : 'minX']);
        let minX = Infinity, minY = Infinity, meetX = 0, meetY = 0;
        for (let t = 0; t < 15; t++) {
            const a = real(spOf(t)), da = byLabel(bs, 'Viewport# ' + spOf(t).number)!;
            if (t % 3 < 2) { const r = spOf(t + 1); minX = Math.min(minX, ov(a, real(r), 0)); meetX = Math.max(meetX, Math.abs(ov(da, byLabel(bs, 'Viewport# ' + r.number)!, 0))); }
            if (t < 12) { const d = spOf(t + 3); minY = Math.min(minY, ov(a, real(d), 1)); meetY = Math.max(meetY, Math.abs(ov(da, byLabel(bs, 'Viewport# ' + d.number)!, 1))); }
        }
        check('live: neighbouring views overlap (at least 350 / 140 on the centred cut)' + tag, minX >= 350 && minY >= 140, [minX.toFixed(1), minY.toFixed(1)]);
        /* drawn: no two boxes overlap (borders meet in one line, not two parallel ones), each
         * drawn box inside its own real view, neighbours meet (within a unit: cameras settle
         * within 0.5) */
        const drawn = bs.filter((b) => b.label !== 'map');
        const crossing: string[] = [], notInView: string[] = [];
        for (let i = 0; i < drawn.length; i++) {
            const a = drawn[i];
            for (let j = i + 1; j < drawn.length; j++) if (ov(a, drawn[j], 0) > 1e-9 && ov(a, drawn[j], 1) > 1e-9) crossing.push(a.label + '/' + drawn[j].label);
            const sp = sps.find((p) => 'Viewport# ' + p.number === a.label), r = sp && real(sp);
            if (!r || a.minX < r.minX - 1e-9 || a.maxX > r.maxX + 1e-9 || a.minY < r.minY - 1e-9 || a.maxY > r.maxY + 1e-9) notInView.push(a.label);
        }
        check('live: no two drawn boxes overlap (the seams were drawn as two parallel lines)' + tag, drawn.length === 15 && !crossing.length, drawn.length + ' ' + crossing.length + ' ' + crossing.slice(0, 4).join(' '));
        check('live: every drawn box is a real view and inside it' + tag, !notInView.length, notInView.join(' '));
        check('live: neighbouring drawn boxes meet (gap or overlap at most 1 unit)' + tag, meetX <= 1 && meetY <= 1, [meetX.toFixed(2), meetY.toFixed(2)]);
        /* the trim is drawing only: what the coverage readers get (_lmServerViewDisplay: the ghost
         * cells, the draw-only units, the camera box) is the whole estimated server view, the same
         * before and after a frame drew the trimmed boxes, and wider than the drawn box at the seams */
        {
            const before = sps.map((sp) => sp._lmServerViewDisplay()!.slice());
            const again = e.frame().filter((b) => b.label !== 'map');
            const after = sps.map((sp) => sp._lmServerViewDisplay(e.dr._lmGhostCovR || [0, 0, 0, 0])!.slice());
            const changed = sps.filter((_sp, i) => before[i].some((v, k) => v !== after[i][k]));
            const cut = again.filter((b) => {
                const sp = sps.find((p) => 'Viewport# ' + p.number === b.label)!;
                const r = real(sp);
                return b.minX > r.minX + 50 || b.maxX < r.maxX - 50 || b.minY > r.minY + 50 || b.maxY < r.maxY - 50;
            });
            const grid = (e.dr._lmViewGrid || []).slice(0, 15);
            const gridReal = grid.every((g) => {
                const sp = sps.find((p) => 'Viewport# ' + p.number === g.name), r = sp && sp._lmServerViewDisplay();
                return !!r && r.every((v, k) => Math.abs(v - g.r[k]) < 1e-9);
            });
            check('live: drawn boxes cut at the seams (' + cut.length + '), the coverage views stay the whole server view (their grid entries too)' + tag, cut.length >= 12 && !changed.length && grid.length === 15 && gridReal, changed.length);
        }
        /* the full grid is drawn as before (each overlapping pair cut in the middle of its overlap,
         * one pass over the real views): borders that meet, the look the owner asked for */
        const oldTrim: Array<[string, [number, number, number, number]]> = drawn.map((b) => [b.label, [b.minX, b.minY, b.maxX, b.maxY]]);
        {
            const g = sps.map((sp) => ({ name: 'Viewport# ' + sp.number, r: sp._lmServerViewDisplay()!, d: sp._lmServerViewDisplay()!.slice() }));
            for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
                const a = g[i].r, b = g[j].r;
                const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
                if (!(ox > 0 && oy > 0)) continue;
                const k = ox <= oy ? 0 : 1, m = (Math.max(a[k], b[k]) + Math.min(a[k + 2], b[k + 2])) / 2;
                const aLow = a[k] + a[k + 2] <= b[k] + b[k + 2], lo = aLow ? g[i].d : g[j].d, hi = aLow ? g[j].d : g[i].d;
                if (lo[k + 2] > m) lo[k + 2] = m;
                if (hi[k] < m) hi[k] = m;
            }
            /* (a diagonal pair is no longer cut: it moved a corner by its cameras' offset, < 0.5) */
            let worst = 0;
            const diff = oldTrim.filter(([l, d]) => {
                const o = g.find((x) => x.name === l);
                if (o) worst = Math.max(worst, ...d.map((v, q) => Math.abs(v - o.d[q])));
                return !o || d.some((v, q) => Math.abs(v - o.d[q]) > 0.5);
            });
            check('live: the full grid is drawn as before, within half a unit (' + worst.toFixed(2) + ', borders meet in one line)' + tag, oldTrim.length === 15 && !diff.length, diff.map((x) => x[0]).join(' '));
        }
        /* tiles missing (reconnecting, given up), and settled cameras off their targets by up to
         * the settle distance (LM_TILE_SETTLED, a tile counts as arrived within it): every point a
         * real view covers is inside a drawn box, within the trim's tolerance (pass 2 moves an edge
         * by at most 1, a cut edge pair gives up at most the cameras' offset at its ends), and no
         * seam is drawn twice. Each pair was cut across its overlap, a diagonal pair too: the strip
         * one corner view gave up along a whole edge was covered only by the edge neighbour now
         * missing (live: a 4000 x 44..87 strip drawn as a hole next to it, where the map was seen);
         * and with a fixed 2-unit test for edge neighbours, cameras 3 units apart drew the whole
         * seam (175 / 529 units) twice. */
        /* every grid point (x, y) every 8 units: seen when a real view has it, inside a box when a drawn
         * box has it, near when a box grown by tol has it (inside is near too). Per column the views and
         * boxes are y ranges of the grid's sorted y values: each range is marked in a difference array
         * by binary search with the same comparisons (y >= min, y <= max), so every point gets the
         * verdicts the test of each view and box at it gave (2-3 M points per case, 8 cases). A function of
         * its own: the module's top level is too big for the optimizing compiler, its loops run interpreted */
        const coverage = (mapBox: DrawnBox, r2: Array<{ minX: number; minY: number; maxX: number; maxY: number }>, d2: DrawnBox[], tol: number) => {
            let holes = 0, strict = 0, pts = 0;
            const ys: number[] = [];
            for (let y = mapBox.minY + 4; y < mapBox.maxY; y += 8) ys.push(y);
            const ny = ys.length, dSeen = new Int32Array(ny + 1), dIn = new Int32Array(ny + 1), dNear = new Int32Array(ny + 1);
            const mark = (d: Int32Array, lo: number, hi: number): void => {
                if (lo !== lo || hi !== hi) return; /* NaN: no y is >= it or <= it */
                let a = 0, b = ny;
                while (a < b) { const m = (a + b) >> 1; if (ys[m] >= lo) b = m; else a = m + 1; }
                const i = a;
                b = ny;
                while (a < b) { const m = (a + b) >> 1; if (ys[m] > hi) b = m; else a = m + 1; }
                if (i < a) { d[i]++; d[a]--; }
            };
            for (let x = mapBox.minX + 4; x < mapBox.maxX; x += 8) {
                dSeen.fill(0); dIn.fill(0); dNear.fill(0);
                for (const r of r2) if (x >= r.minX && x <= r.maxX) mark(dSeen, r.minY, r.maxY);
                for (const b of d2) {
                    if (x >= b.minX && x <= b.maxX) mark(dIn, b.minY, b.maxY);
                    if (x >= b.minX - tol && x <= b.maxX + tol) mark(dNear, b.minY - tol, b.maxY + tol);
                }
                let seen = 0, inBox = 0, near = 0;
                for (let k = 0; k < ny; k++) {
                    seen += dSeen[k]; inBox += dIn[k]; near += dNear[k];
                    if (!seen) continue;
                    pts++;
                    if (!inBox) strict++;
                    if (!inBox && !near) holes++;
                }
            }
            return { holes, strict, pts };
        };
        const settled = vm.runInContext('LM_TILE_SETTLED', e.c) as number;
        const jitCases: Array<[number[], number]> = [[[4], 0], [[7], 0], [[1], 0], [[3, 5], 0], [[], 3], [[], 8], [[], settled], [[4], settled]];
        /* (a camera farther off than LM_TILE_SETTLED is not arrived: its whole box is drawn as moving) */
        for (const [gone, jit] of jitCases.filter((c) => c[1] <= settled)) {
            const e2 = liveEnv();
            const s2 = L.sp.filter((q) => gone.indexOf(q.tile) < 0).map((q) => liveSpect(e2, q));
            /* cameras alternately +-jit off their tile targets, per axis */
            if (jit) s2.forEach((sp, i) => { const t = sp._lmTileRaw(); sp.viewX = t[0] + (i % 2 ? jit : -jit); sp.viewY = t[1] + ((i >> 1) % 2 ? jit : -jit); });
            const d2 = e2.frame().filter((b) => b.label !== 'map'), r2 = s2.map(real);
            const tol = 1 + 2 * jit;
            let over = 0;
            const { holes, strict, pts } = coverage(mapB, r2, d2, tol);
            for (let i = 0; i < d2.length; i++) for (let j = i + 1; j < d2.length; j++) {
                const o = Math.min(ov(d2[i], d2[j], 0), ov(d2[i], d2[j], 1));
                if (o > 1e-9) over = Math.max(over, o);
            }
            const what = 'live, ' + (gone.length ? 'tile ' + gone.join(' and ') + ' missing' : 'full grid') + (jit ? ', cameras +-' + jit + ' off' : '');
            check(what + ': every point seen by a real view is inside a drawn box, within ' + tol + ' (' + pts + ' points, ' + strict + ' outside the boxes themselves)' + tag,
                d2.length === 15 - gone.length && pts > 2e6 && holes === 0, holes + ' holes');
            /* where views stay apart only at a corner next to the hole, those corners overlap (up to
             * the seam width; real coverage); with the whole grid no seam is drawn twice */
            const maxOver = gone.length ? 360 : 2 * jit + 2;
            check(what + ': drawn boxes overlap at most ' + maxOver + ' (' + over.toFixed(1) + ')' + tag, over <= maxOver, over);
        }
    }
}

/* 12. live agar.io FFA, Experimental and Party (developers/tests/lib/fullmap-modes-live.json, main + 15
 *     free spectators each; the settled ones): the server view is the same in every mode, so one view
 *     base serves them all: every pellet nearest a side of a view is inside its box (2 units: camera and
 *     integer positions; one FFA pellet was 1.4 past), and per mode the farthest pellet seen on each axis
 *     (either side) is within LM_FULLMAP_EDGE of the planned half view (the outer views still reach the
 *     map edge). One
 *     snapshot each, so pellets are too sparse here for the tightness check of case 11 */
{
    const M = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', 'fullmap-modes-live.json'), 'utf8')) as LiveModesCapture;
    const W = 14142.135623730952;
    check('live modes: FFA, Experimental and Party captured, 8 or more settled views each',
        ['ffa', 'exp', 'party'].every((l) => M.modes.some((m) => m.label === l && m.views.length >= 8)), M.modes.map((m) => m.label + ':' + m.views.length).join());
    for (const m of M.modes) for (const rot of [null, [[true, true]], [[true, false]]]) {
        const mb = m.main.border;
        const e = env({
            full: true, mb: false, vector: rot, main: {
                mapOffsetX: -(mb[0] + mb[2]) / 2, mapOffsetY: -(mb[1] + mb[3]) / 2, _lmBorderCX: (mb[0] + mb[2]) / 2, _lmBorderCY: (mb[1] + mb[3]) / 2,
                _lmBorderKX: W / (mb[2] - mb[0]), _lmBorderKY: W / (mb[3] - mb[1]), mapMinX: mb[0], mapMinY: mb[1], mapMaxX: mb[2], mapMaxY: mb[3]
            }
        });
        const sps = m.views.map((q) => e.spect(spectAt(q.n, null, null, {
            mapOffsetFixed: true, mapOffsetX: -(q.border[0] + q.border[2]) / 2, mapOffsetY: -(q.border[1] + q.border[3]) / 2,
            fixX: q.s[0], fixY: q.s[1], _lmKX: W / (q.border[2] - q.border[0]), _lmKY: W / (q.border[3] - q.border[1]), viewX: q.cam[0], viewY: q.cam[1], scale: q.cam[2], _lmCamAt: NOW, time: NOW, _lmWorldAt: NOW
        })));
        const bs = e.frame();
        const tag = ' (' + m.label + (rot ? ', Rotate Map ' + JSON.stringify(rot[0]) : '') + ')';
        const outside: string[] = [], far = [0, 0, 0, 0];
        let sent = 0;
        m.views.forEach((q, i) => {
            const sp = sps[i], r = sp._lmServerViewDisplay();
            if (!byLabel(bs, 'Viewport# ' + q.n) || !r) { outside.push(q.n + ': no box'); return; }
            const b = { minX: r[0], minY: r[1], maxX: r[2], maxY: r[3] };
            const pts = q.ext.map((f) => [sp.getX(f[0]), sp.getY(f[1])]);
            /* every pellet the server sent is in view by the radius-aware test */
            for (const f of q.ext) if (sp.outsideServerView(f[0], f[1], f[2])) sent++;
            for (const p of pts) if (p[0] < b.minX - 2 || p[0] > b.maxX + 2 || p[1] < b.minY - 2 || p[1] > b.maxY + 2) outside.push(q.n + ':' + p.map((v) => v.toFixed(1)));
            /* world distance from the camera per side (-x, +x, -y, +y) */
            const cx = sp.rawToWorldX(q.cam[0]), cy = sp.rawToWorldY(q.cam[1]);
            for (const f of q.ext) {
                const dx = sp.rawToWorldX(f[0]) - cx, dy = sp.rawToWorldY(f[1]) - cy;
                far[0] = Math.max(far[0], -dx); far[1] = Math.max(far[1], dx); far[2] = Math.max(far[2], -dy); far[3] = Math.max(far[3], dy);
            }
        });
        check('live: every pellet nearest a side of a settled view is inside its view' + tag, !outside.length, outside.slice(0, 5).join(' '));
        check('live: no pellet the server sent is out of view by the radius-aware view model with its size' + tag, sent === 0, sent);
        if (rot) continue;
        const sz = e.c.lmServerViewSize(e.c.LM_SPECT_FREE_SCALE);
        const plan = e.c.lmFullMapPlan(W, W, sz[0], sz[1], 15)!;
        const edge = vm.runInContext('LM_FULLMAP_EDGE', e.c) as number;
        const short = [plan.viewW / 2 - Math.max(far[0], far[1]), plan.viewH / 2 - Math.max(far[2], far[3])];
        check('live: the farthest pellet per axis is at most ' + edge + ' inside the planned half view and at most 2 past it (x ' + short[0].toFixed(1) + ', y ' + short[1].toFixed(1) + ')' + tag,
            short.every((v) => v >= -2 && v <= edge));
    }
}

/* 13. the culling box (LM.camMin/Max: Canvas2D cell pass, jelly isInView): the camera box grown only
 * by a server view that overlaps it, the main player's (its food box) or a living unit's. With the
 * camera on a unit far from the main player, the box of both took in every cell between them. */
{
    const t0 = 5e11;
    NOW = t0;
    const e = env({ mb: true });
    food(e.LM.food, 0, 0, 2500, 0);
    const cam = (x: number, y: number): void => { e.LM.camMinX = x - 1600; e.LM.camMaxX = x + 1600; e.LM.camMinY = y - 900; e.LM.camMaxY = y + 900; e.dr.calMinMax(); };
    const box = (): number[] => [e.LM.camMinX!, e.LM.camMinY!, e.LM.camMaxX!, e.LM.camMaxY!];
    const near = (a: number[], b: number[]): boolean => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
    cam(0, 0);
    check('culling box, camera on the main player: grown by its server view as before', near(box(), [-2515, -2515, 2515, 2515]), box());
    cam(9000, 6000);
    check('culling box, camera on a unit far away: the camera box only, not every cell up to the main player', near(box(), [7400, 5100, 10600, 6900]), box());
    check('culling box: the main server view (Show viewports) is still its food box', e.LM.srvViewMinX === -2515 && e.LM.srvViewMaxX === 2515);
    const u = e.spect(spectAt(2, 0, 0, { player: true, active: true, mapOffsetFixed: true, viewX: 9000, viewY: 6000, _lmCamAt: t0, scale: 0.4 }));
    const v = e.c.lmServerViewSize(0.4);
    cam(9000, 6000);
    check('culling box: grown by the living unit\'s server view around the camera', near(box(), [9000 - v[0] / 2, 6000 - v[1] / 2, 9000 + v[0] / 2, 6000 + v[1] / 2]), box());
    cam(0, 0);
    check('culling box: a unit\'s view far from the camera is not added', near(box(), [-2515, -2515, 2515, 2515]), box());
    u.active = false;
    cam(9000, 6000);
    check('culling box: a dead unit\'s view is not added', near(box(), [7400, 5100, 10600, 6900]), box());
    NOW = null;
}

/* 13. no code takes the trimmed boxes for coverage: the drawn boxes (drawRender._lmViewGrid and its
 *     d entries, cut by _lmViewTrim) are used only inside drawViewPorts / _lmViewTrim; every reader
 *     of a spectator's coverage (the ghost cells, the draw-only units, the camera box) asks the
 *     spectator for its estimated server view (_lmServerViewDisplay) */
{
    const dvp = methods[0][1]!, trim = methods[1][1]!;
    const at = (word: string): number[] => { const r: number[] = []; for (let i = src.indexOf(word); i >= 0; i = src.indexOf(word, i + 1)) r.push(i); return r; };
    const inside = (i: number, body: string): boolean => { const b = src.indexOf(body); return i >= b && i < b + body.length; };
    const gridUse = at('_lmViewGrid').concat(at('_lmViewTrim(')).filter((i) => !inside(i, dvp) && !inside(i, trim) && !/^\s*\*/.test(src.slice(src.lastIndexOf('\n', i) + 1, i)));
    const covUse = at('._lmServerViewDisplay(').filter((i) => !inside(i, dvp));
    check('the trimmed boxes are read nowhere but drawViewPorts / _lmViewTrim; the other coverage readers (' + covUse.length + ') use the server view',
        gridUse.length === 0 && covUse.length >= 3, gridUse.map((i) => src.slice(src.lastIndexOf('\n', i) + 1, src.indexOf('\n', i)).trim()).join(' | '));
}

/* 14. Rotate Map with a Full Map tile open, through the real _applyAbsoluteVnr / _retranslateAllOnFlip
 *     (the drawn cells and pellets move, nothing is recomputed from raw): the tile's box drawn under
 *     the new flip holds exactly the cells its view holds, its raw target does not move, the main
 *     food box (1) is mirrored with the main pellets and the view centre */
{
    const flipSrc = ['        _getRotationMatrix(vnr) {', '        _resetRotationVectorTable() {', '        _applyAbsoluteVnr(newVnr) {', '        _retranslateAllOnFlip('].map((m) => block(m));
    if (flipSrc.some((b) => !b)) check('the flip code is in ogario.v4.js', false);
    else {
        const bad: string[] = [];
        let n = 0;
        for (const to of [1, 2, 3]) {
            const e = env({ full: true, mb: false, vector: [[0, 0], [1, 0], [1, 1], [0, 1]] });
            const LM = e.LM;
            LM.indexedCells = {};
            LM.translateX = (v: number) => LM.mapMaxX - (v - LM.mapMinX);
            LM.translateY = (v: number) => LM.mapMaxY - (v - LM.mapMinY);
            const F = vm.runInContext('({ deathLocations: [],\n' + flipSrc.join(',\n') + '\n})', e.c) as FlipRunner;
            const t0 = 5e11;
            NOW = t0;
            const s = e.spect(spectAt(1, -4714, 5656.8, {
                mapOffsetFixed: true, mapOffsetX: 1764, mapOffsetY: -2040, fixX: -1, fixY: 1, _lmKX: 0.995453, _lmKY: 1.004765,
                scale: 0.4, _lmCamAt: t0, time: t0, _lmWorldAt: t0
            }));
            /* settled on its tile */
            const cam = [s.worldToRawX(-4714), s.worldToRawY(5656.8)];
            s.viewX = cam[0]; s.viewY = cam[1];
            const target = s._lmTileRaw(t0);
            /* the tile's cells just inside / outside its server view, drawn by getX before the flip */
            const hw = 5071.75 / 2 / 0.995453, hh = 2972 / 2 / 1.004765, cells: TestCell[] = [];
            const pts: Array<[number, number, boolean]> = [[hw - 1, 0, true], [-hw + 1, hh - 1, true], [0, -hh + 1, true], [hw + 1, 0, false], [0, -hh - 1, false], [-hw - 1, hh + 1, false]];
            for (const [ox, oy, inside] of pts) {
                const c: TestCell = { id: 100 + cells.length, spectator: 1, _lmSrc: 1, x: s.getX(cam[0] + ox), y: s.getY(cam[1] + oy), inside };
                c.targetX = c.x; c.targetY = c.y;
                LM.indexedCells[c.id] = c;
                cells.push(c);
            }
            food(LM.food, 100, 200, 300, 0);
            LM.food.forEach((f, i) => { LM.indexedCells![9000 + i] = f; });
            const b1 = byLabel(e.frame(), 'P1');
            F._applyAbsoluteVnr(to);
            const fr = e.frame(), b = byLabel(fr, 'Viewport# 1'), a1 = byLabel(fr, 'P1'), m = LM.vector![to];
            if (!b || !b1) { bad.push('no box around the flip to ' + to + ': ' + fr.map((x) => x.label).join()); NOW = null; continue; }
            for (const c of cells) {
                const isIn = c.x >= b.minX && c.x <= b.maxX && c.y >= b.minY && c.y <= b.maxY;
                n++;
                if (isIn !== c.inside) bad.push(['flip to ' + to, c.id, c.inside, isIn].join());
            }
            const t2 = s._lmTileRaw(t0);
            if (!target || !t2 || t2[0] !== target[0] || t2[1] !== target[1]) bad.push('tile target moved ' + [target, t2].join(' / '));
            const mx = (v: number) => (m[0] ? LM.translateX!(v) : v), my = (v: number) => (m[1] ? LM.translateY!(v) : v);
            const want1 = { minX: Math.min(mx(b1.minX), mx(b1.maxX)), maxX: Math.max(mx(b1.minX), mx(b1.maxX)), minY: Math.min(my(b1.minY), my(b1.maxY)), maxY: Math.max(my(b1.minY), my(b1.maxY)) };
            if (!a1 || (['minX', 'maxX', 'minY', 'maxY'] as const).some((k) => Math.abs(a1[k] - want1[k]) > 1e-6)) bad.push('box P1 after the flip to ' + to + ': ' + JSON.stringify(a1) + ' want ' + JSON.stringify(want1));
            NOW = null;
        }
        check('Rotate Map with a tile open (real flip, 3 orientations): its box holds exactly the cells in its view (' + n + ' cells), its raw target stays, box P1 mirrored with the main food',
            !bad.length, bad.slice(0, 4).join(' | '));
    }
}

/* 15. Slot indicators (decision 9): a unit's box says its slot (P2 ... P6, lmMbSlotOf), not its
 *     connection number (16 and more with Full Map tiles open, a slot freed between two units), and
 *     is drawn in its slot's colour (LM_MB_RING_DEFAULT_COLORS: the colour of its ring, minimap dot
 *     and roster chip), its estimate too; P1 (the main connection) in P1's colour while multibox
 *     runs, the border colour without it. The player you control changes no box: the selection is
 *     shown apart (ring, minimap, roster), the slot colour is the player's. */
{
    const e = env({ full: true });
    const C = e.c.LM_MB_RING_DEFAULT_COLORS;
    e.spect({ number: 1, player: false, staticX: 0, staticY: 0, mapOffsetFixed: false });
    const p2 = unit(16, 4000, 3000, 2), p4 = unit(18, -6000, -2000, 4), p6 = unit(19, 1000, 500, 6);
    e.win.spects.push(p2, p4, p6);
    food(e.LM.food, 0, 0, 2500, 0);
    food(e.LM.foodMulti, 4000, 3000, 2000, 16);
    food(e.LM.foodMulti, -6000, -2000, 1500, 18);
    const bs = e.frame(), labels = JSON.stringify(bs.map((b) => b.label + ' ' + b.color));
    const b2 = byLabel(bs, 'P2'), b4 = byLabel(bs, 'P4'), b6 = byLabel(bs, 'P6 est.'), b1 = byLabel(bs, 'P1');
    check('slots: units 16 / 18 / 19 in slots 2 / 4 / 6 are boxes P2 / P4 / "P6 est." (not their connection numbers + 1)',
        !!b2 && !!b4 && !!b6 && b2.minX === 4000 - 2000 - 15 && b4.minX === -6000 - 1500 - 15 && !bs.some((b) => /^(17|19|20)\b/.test(b.label)), labels);
    check('slots: each unit box in its slot\'s colour (P2 ' + C[2] + ', P4 ' + C[4] + ', P6 ' + C[6] + '), the estimate too',
        !!b2 && b2.color === C[2] && !!b4 && b4.color === C[4] && !!b6 && b6.color === C[6], labels);
    check('slots: P1 (the main connection) in P1\'s colour while multibox runs', !!b1 && b1.color === C[1], labels);
    e.win.multiboxPlayerEnabled = 18;
    const sw = e.frame();
    check('slots: controlling P4 changes no box, label or colour (the selection is shown apart)',
        JSON.stringify(sw.map((b) => [b.label, b.color, b.minX, b.maxX, b.minY, b.maxY])) === JSON.stringify(bs.map((b) => [b.label, b.color, b.minX, b.maxX, b.minY, b.maxY])));
    /* a unit not made by addBox (no slot): P2, as its ring and lmMbSlotOf */
    const old = unit(1, 2000, 1000);
    delete old.slotId;
    const e2 = env({ spects: [old] });
    food(e2.LM.foodMulti, 2000, 1000, 1500, 1);
    const o2 = byLabel(e2.frame(), 'P2');
    check('slots: a unit without a slot (not made by addBox) is P2 in P2\'s colour', !!o2 && o2.color === C[2]);
    /* the colours chosen in the theme (Theme > Basic theming, read through lmMbSlotColor as the ring) */
    e.win.multiboxPlayerEnabled = null;
    Object.assign(e.c.defaultSettings, { mbRingColorP1: '#abcdef', mbRingColorP4: '#123456', mbRingColorP6: 'bad' });
    const th = e.frame(), t1 = byLabel(th, 'P1'), t4 = byLabel(th, 'P4'), t6 = byLabel(th, 'P6 est.');
    check('slots: the theme\'s slot colours (P1, P4), the default for an invalid one (P6)',
        !!t1 && t1.color === '#abcdef' && !!t4 && t4.color === '#123456' && !!t6 && t6.color === C[6], JSON.stringify(th.map((b) => b.label + ' ' + b.color)));
    /* single player: the main box as before, in the border colour */
    const e3 = env({ spects: [], mb: false });
    food(e3.LM.food, 0, 0, 2500, 0);
    const s1 = byLabel(e3.frame(), 'P1');
    check('slots: without multibox the main box P1 keeps the border colour', !!s1 && s1.color === '#ff0000', s1 && s1.color);
}

/* 16. Rotate Map (decision 5): the real _applyAbsoluteVnr / _retranslateAllOnFlip also mirror the
 *     ghost cells, the predicted ghost cells, a virus and the main player's centre at once (the
 *     cells, pellets, velocity, jelly, trail, cursor and unit centres are checked in fullmapfood.js
 *     6a, spectcoords.js 14 and fullmaplifecycle.js) */
{
    const flipSrc = ['        _getRotationMatrix(vnr) {', '        _resetRotationVectorTable() {', '        _applyAbsoluteVnr(newVnr) {', '        _retranslateAllOnFlip('].map((m) => block(m));
    if (flipSrc.some((b) => !b)) check('the flip code is in ogario.v4.js', false);
    else {
        const bad: string[] = [];
        for (const to of [1, 2, 3]) {
            const e = env({ mb: false, vector: [[0, 0], [1, 0], [1, 1], [0, 1]] });
            const LM = e.LM;
            LM.translateX = (v: number) => LM.mapMaxX - (v - LM.mapMinX);
            LM.translateY = (v: number) => LM.mapMaxY - (v - LM.mapMinY);
            const virus: VirusCell = { id: 5, x: 1200, y: -800, targetX: 1210, targetY: -790, startX: 1190, startY: -810, isVirus: true, size: 100 };
            LM.indexedCells = { 5: virus };
            LM.ghostCells = [{ x: 3000, y: 2000, mass: 900 }, { x: -4000, y: 500, mass: 1500 }];
            e.win.predictedGhostCells = [{ x: 100, y: -6000 }];
            LM.playerX = 700; LM.playerY = -300;
            const F = vm.runInContext('({ deathLocations: [],\n' + flipSrc.join(',\n') + '\n})', e.c) as FlipRunner;
            F._applyAbsoluteVnr(to);
            const m = LM.vector![to], mx = (v: number) => (m[0] ? LM.translateX!(v) : v), my = (v: number) => (m[1] ? LM.translateY!(v) : v);
            const want = (o: { x: number; y: number }, x: number, y: number) => o.x === mx(x) && o.y === my(y);
            if (!want(LM.ghostCells[0], 3000, 2000) || !want(LM.ghostCells[1], -4000, 500)) bad.push(to + ' ghosts ' + JSON.stringify(LM.ghostCells));
            if (!want(e.win.predictedGhostCells[0], 100, -6000)) bad.push(to + ' predicted ' + JSON.stringify(e.win.predictedGhostCells));
            if (!want(virus, 1200, -800) || virus.targetX !== mx(1210) || virus.targetY !== my(-790) || virus.startX !== mx(1190) || virus.startY !== my(-810)) bad.push(to + ' virus ' + JSON.stringify(virus));
            if (LM.playerX !== mx(700) || LM.playerY !== my(-300)) bad.push(to + ' centre ' + [LM.playerX, LM.playerY]);
        }
        check('Rotate Map (3 orientations): ghost cells, predicted ghosts, a virus (drawn, start and target) and the main centre mirrored at once', !bad.length, bad.slice(0, 3).join(' | '));
    }
}

console.log(failed ? 'FAILED ' + failed : 'all debugviewports checks passed');
process.exit(failed ? 1 : 0);
