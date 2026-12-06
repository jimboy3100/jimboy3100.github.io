/* The multibox ring, with the real code of ogario/ogario.v4.js (lmMultiboxRing with the real
 * lmMultiboxControlledPlayer and getActiveSpect): the ring is only on the cells of the player you
 * control and follows a switch to the unit and back; the PixiJS ring meshes
 * (buildWebGLMultiboxRingData) take the same rule; one reused result (no object per cell per
 * frame). node developers/tests/mbring.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
const { readSource: _lmReadSource } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const main = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (info !== undefined && !c ? '  [' + info + ']' : '')); if (!c) fail++; };
/* a {...} block from its first brace (these functions have no braces in strings) */
function block(at: number): string {
    const i = main.indexOf('{', at);
    for (let j = i, d = 0; j < main.length; j++) {
        if (main[j] === '{') d++;
        else if (main[j] === '}' && --d === 0) return main.slice(at, j + 1);
    }
    throw new Error('unbalanced block');
}
const fn = (n: string): string => { const i = main.indexOf('\nfunction ' + n + '('); if (i < 0) throw new Error('missing ' + n); return block(i + 1); };
const v = (n: string): string => { const m = new RegExp('\\nvar ' + n + ' = [^\\n]*').exec(main); if (!m) throw new Error('missing ' + n); return m[0].slice(1); };

interface MbUnit {
    number: number; player?: boolean; slotId?: number; active?: boolean; ready?: boolean;
    connectionGeneration?: number; _lmRemoved?: boolean;
    _lmOwnIdSet?: Set<number>; _lmOwnsId?: (x: number) => boolean;
    playerCellIDs?: number[]; playerX?: number; playerY?: number; playerSize?: number; cells?: Array<{ x: number; y: number; size: number }>;
    transformReady?(): boolean; getOwnPlayerCells?(): Array<{ x: number; y: number; size: number }>;
}
interface RingCell {
    id?: number; spectator?: number; isPlayerCell?: boolean; isPlayerCellMulti?: boolean;
    size?: number; x?: number; y?: number; targetNick?: string; _lmOwner?: MbUnit | null;
    _lmGen?: number; _webglRendered?: boolean; invisible?: boolean; removed?: boolean;
    _lmOwnProxy?: RingCell | null; _lmMbTwin?: RingCell; isFood?: boolean; isVirus?: boolean; isEjected?: boolean;
}
interface RingCtx {
    window: {
        legendmod: { multiBoxPlayerExists?: boolean; indexedCells?: Record<number, RingCell>; playerCells?: RingCell[]; playerCellsMulti?: RingCell[]; _lmMbProxyCells?: RingCell[]; _lmLastWorldUpdate?: number };
        multiboxPlayerEnabled: number | null;
        spects?: MbUnit[];
        mainPlayerDeadMbActive?: boolean;
    };
    spects: MbUnit[];
    console?: { log(): void };
    defaultSettings?: Record<string, string>;
    defaultmapsettings?: Record<string, unknown>;
    application?: { setAutoHideCellInfo(): boolean };
    lmMultiboxRing?: (c: RingCell, size?: number, scale?: number) => { color: string; width: number } | null;
    lmMbPlayers?: { slots: Record<number, MbUnit>; bySource: Map<number, MbUnit>; _rebuild(): void; releaseAll(): void; setMainHeld?(on: boolean, why: string): void };
    lmMultiboxRingPlayer?: (c: RingCell) => number;
    lmMultiboxControlledPlayer?: () => number;
    lmUnitCellId?: (raw: number, n: number) => number;
    lmMbOwnUnitCell?: (c: RingCell, raw?: number) => boolean;
    lmMbMainHeld?: () => boolean;
    lmSrcMainFresh?: (t: number) => boolean;
    _lmKeep?: { _lmKeepMainSuppressed(): boolean };
    _lmCamR?: { getMultiboxFrame(mainSize: number): { x: number } | null };
    LM_MB_RING_DEFAULT_COLORS?: string[];
}

/* the old single unit (number 1, no slot); its own cells carry it as their owner (spect.js _lmAdoptOwn) */
const U1: MbUnit = { number: 1, player: true };
const ctx: RingCtx = { window: { legendmod: { multiBoxPlayerExists: true }, multiboxPlayerEnabled: null }, spects: [U1] };
ctx.window.spects = ctx.spects;
vm.createContext(ctx);
/* the player registry (lmMbPlayers) and the unit / life tests the ring and the main hold ask (lmMbUnitValid, lmMbAlive) */
const fnOpt = (n: string): string => main.indexOf('\nfunction ' + n + '(') < 0 ? '' : fn(n);
const regAt = main.indexOf('\nvar lmMbPlayers = ');
if (regAt < 0) throw new Error('missing lmMbPlayers');
const regEnd = regAt + main.slice(regAt).search(/\n\}\)+;\n/);
vm.runInContext(v('LM_MB_MAX_PLAYERS') + '\n' + main.slice(regAt + 1, main.indexOf(';\n', regEnd) + 1) + '\n' +
    ['lmMbUnitValid', 'lmMbAlive', '_lmMbOwnLive'].map(fnOpt).join('\n') + '\n' + fnOpt('lmMbMainHeld'), ctx);
vm.runInContext(['LM_MB_RING_MIN_SCREEN_PX', 'LM_MB_RING_DEFAULT_COLORS', '_lmMbSlotCol', 'LM_MB_RING_SIZE', '_lmMbRingOut'].map(v).join('\n') + '\n' +
    ['getActiveSpect', 'lmMbSlotOf', 'lmMultiboxRingPlayer', 'lmMultiboxControlledPlayer', 'lmMbSlotColor', 'lmMultiboxRing'].map(fn).join('\n'), ctx);
const ring = (c: RingCell) => ctx.lmMultiboxRing!(c, c.size, 1);
const reg = ctx.lmMbPlayers!;
const seat = (...us: MbUnit[]): void => { for (const u of us) { reg.slots[u.slotId!] = u; reg.bySource.set(u.number, u); } reg._rebuild(); };
let _lmNextOwnId = 1;
const ownOf = (c: RingCell, id?: number): RingCell => {
    const u = c._lmOwner!;
    if (!u._lmOwnIdSet) { const s = new Set<number>(); u._lmOwnIdSet = s; u._lmOwnsId = (x) => s.has(x); if (u.connectionGeneration == null) u.connectionGeneration = 1; }
    const gen = u.connectionGeneration ?? (u.connectionGeneration = 1);
    c.id = id != null ? id : _lmNextOwnId++; u._lmOwnIdSet.add(c.id); c._lmGen = gen;
    return c;
};

const main1: RingCell = { isPlayerCell: true, size: 100 }, main2: RingCell = { isPlayerCell: true, size: 50 };
const unit1 = ownOf({ spectator: 1, isPlayerCellMulti: true, size: 100, _lmOwner: U1 }), unit2 = ownOf({ spectator: 1, isPlayerCellMulti: true, size: 40, _lmOwner: U1 });
const enemy: RingCell = { size: 100 }, seenByUnit: RingCell = { spectator: 1, size: 100 };
const all: RingCell[] = [main1, main2, unit1, unit2, enemy, seenByUnit];
const ringed = (): string => all.filter(c => ring(c)).map(c => all.indexOf(c)).join();

check('main player controlled: the ring only on its own cells', ringed() === '0,1');
check('  pink, 6% of the radius', ring(main1)!.color === '#FF2FD6' && ring(main1)!.width === 6);
ctx.window.multiboxPlayerEnabled = 1;
check('switch to the unit: the ring only on the unit cells', ringed() === '2,3');
check('  cyan', ring(unit1)!.color === '#00E5FF');
ctx.window.multiboxPlayerEnabled = null;
check('switch back: the ring back on the main player only', ringed() === '0,1');
ctx.window.multiboxPlayerEnabled = 1; ctx.spects.length = 0;
check('the unit is gone: the main player has it', ringed() === '0,1');
ctx.spects.push(U1); ctx.window.multiboxPlayerEnabled = null;
check('one reused result object (nothing allocated per cell per frame)', ring(main1) === ring(main2));
check('never thinner than 2 px on screen', ctx.lmMultiboxRing!({ isPlayerCell: true }, 10, 0.5)!.width === 4);
ctx.window.legendmod.multiBoxPlayerExists = false;
check('not multiboxing: no ring', ringed() === '');
ctx.window.legendmod.multiBoxPlayerExists = true;

{
    const u3: MbUnit = { number: 18, player: true, slotId: 3 }, u4: MbUnit = { number: 5, player: true, slotId: 4 }, u2: MbUnit = { number: 1, player: true, slotId: 2 };
    ctx.spects.length = 0; ctx.spects.push(u2, u3, u4); seat(u2, u3, u4);
    const c2 = ownOf({ spectator: 1, isPlayerCellMulti: true, size: 80, _lmOwner: u2 }), c3 = ownOf({ spectator: 18, isPlayerCellMulti: true, size: 80, _lmOwner: u3 }),
        c4 = ownOf({ spectator: 5, isPlayerCellMulti: true, size: 80, _lmOwner: u4 });
    const set = [main1, c2, c3, c4];
    const on = (): string => set.filter(c => ring(c)).map(c => set.indexOf(c)).join();
    check('four players: the cells say their slot (1, 2, 3, 4)', set.map(c => ctx.lmMultiboxRingPlayer!(c)).join() === '1,2,3,4');
    ctx.window.multiboxPlayerEnabled = 18;
    check('P3 controlled: the ring only on P3, in its colour (violet)', on() === '2' && ring(c3)!.color === '#A855F7' && ctx.lmMultiboxControlledPlayer!() === 3);
    ctx.window.multiboxPlayerEnabled = 5;
    check('P4 controlled: the ring only on P4 (green)', on() === '3' && ring(c4)!.color === '#10B981');
    ctx.window.multiboxPlayerEnabled = 1;
    check('P2 controlled: the ring only on P2, cyan as before', on() === '1' && ring(c2)!.color === '#00E5FF');
    check('one palette for six players', ['#FF2FD6', '#00E5FF', '#A855F7', '#10B981', '#FFB020', '#FF5A36'].every((c, i) => (vm.runInContext('LM_MB_RING_DEFAULT_COLORS', ctx) as string[])[i + 1] === c));
    ctx.defaultSettings = { mbRingColorP2: '#112233', mbRingColorP3: '#445566', mbRingColorP4: 'nope' };
    check('theme colours: P2 controlled, its chosen colour, still only on P2', on() === '1' && ring(c2)!.color === '#112233');
    ctx.window.multiboxPlayerEnabled = 18;
    check('theme colours: P3 controlled, its chosen colour', on() === '2' && ring(c3)!.color === '#445566');
    ctx.window.multiboxPlayerEnabled = 5;
    check('theme colours: an invalid P4 colour gives its default', on() === '3' && ring(c4)!.color === '#10B981');
    ctx.window.multiboxPlayerEnabled = null;
    check('theme colours: P1 without a chosen colour keeps its default', on() === '0' && ring(main1)!.color === '#FF2FD6');
    delete ctx.defaultSettings;
    ctx.window.multiboxPlayerEnabled = null;
    ctx.spects.length = 0; ctx.spects.push(U1); reg.releaseAll();
}

/* the WebGL pass */
const mI = main.indexOf('        buildWebGLMultiboxRingData(lists, data, max) {');
check('WebGL ring pass found', mI > 0);
const pI = main.indexOf('        _lmMbRingPut(cell, data, o, scale) {');
const R = vm.runInContext('({' + block(mI).trim() + (pI > 0 ? ',\n' + block(pI).trim() : '') + ',\n _lmLabelsOnFg() { return false; },' +
    ' getLegendWorldAttachedRenderPoint(x, y) { return { x: x, y: y }; },' +
    ' parseWebGLOverlayColor(c) { return c === "#FF2FD6" ? [1, 0, 1, 1] : [0, 1, 1, 1]; }, scale: 1 })', ctx) as {
    buildWebGLMultiboxRingData(lists: RingCell[][], data: Float32Array, max: number): number;
};
all.forEach(c => { c._webglRendered = true; });
const data = new Float32Array(9 * 8), lists = [[main1, main2, enemy], [unit1, unit2, seenByUnit]];
check('WebGL, main player controlled: its two cells, pink', R.buildWebGLMultiboxRingData(lists, data, 8) === 2 && data[2] === 100 && data[11] === 50 && data[4] === 1 && data[5] === 0);
ctx.window.multiboxPlayerEnabled = 1;
check('WebGL, after the switch: the two unit cells, cyan', R.buildWebGLMultiboxRingData(lists, data, 8) === 2 && data[2] === 100 && data[11] === 40 && data[4] === 0 && data[5] === 1);
{
    const u2: MbUnit = { number: 1, player: true, slotId: 2 }, u3: MbUnit = { number: 18, player: true, slotId: 3 }, u4: MbUnit = { number: 5, player: true, slotId: 4 };
    ctx.spects.length = 0; ctx.spects.push(u2, u3, u4); seat(u2, u3, u4);
    const mk = (u: MbUnit, size: number) => ownOf({ spectator: u.number, isPlayerCellMulti: true, size, _lmOwner: u, _webglRendered: true });
    const multi = [mk(u2, 80), mk(u3, 70), mk(u3, 65), mk(u4, 60)];
    const L3 = [[main1, main2], multi], radii = (k: number): string => Array.from({ length: k }, (_, i) => data[i * 9 + 2]).join();
    let k: number;
    ctx.window.multiboxPlayerEnabled = 18;
    k = R.buildWebGLMultiboxRingData(L3, data, 8);
    check('WebGL, three units, P3 controlled: only P3\'s two cells', k === 2 && radii(k) === '70,65');
    ctx.window.multiboxPlayerEnabled = 5;
    k = R.buildWebGLMultiboxRingData(L3, data, 8);
    check('WebGL, three units, P4 controlled: only P4\'s cell', k === 1 && radii(k) === '60');
    ctx.window.multiboxPlayerEnabled = 1;
    k = R.buildWebGLMultiboxRingData(L3, data, 8);
    check('WebGL, three units, P2 controlled: only P2\'s cell (not every unit cell)', k === 1 && radii(k) === '80');
    ctx.window.multiboxPlayerEnabled = null;
    k = R.buildWebGLMultiboxRingData(L3, data, 8);
    check('WebGL, three units, the main player controlled: its two cells, no unit cell', k === 2 && radii(k) === '100,50');
    check('Canvas and WebGL agree for three units', [18, 5, 1, null].every((n) => {
        ctx.window.multiboxPlayerEnabled = n;
        const cv = [main1, main2].concat(multi).filter((c) => ring(c)).map((c) => c.size).join();
        return cv === radii(R.buildWebGLMultiboxRingData(L3, data, 8));
    }));
    ctx.window.multiboxPlayerEnabled = null;
    ctx.spects.length = 0; ctx.spects.push(U1); reg.releaseAll();
}

{
    const dI = main.indexOf('        _lmPixiMbRings() {');
    let drawn = -1;
    /* the PixiJS ring meshes (_lmPixiMbRings): their instances, the submit counted */
    const D = vm.runInContext('({' + block(mI).trim() + ',\n' + block(pI).trim() + ',\n' + block(dI).trim() +
        ',\n _lmLabelsOnFg() { return false; }, getLegendWorldAttachedRenderPoint(x, y) { return { x: x, y: y }; },' +
        ' parseWebGLOverlayColor(c) { return [0, 1, 1, 1]; }, scale: 1, _lmPixiFxView() { },' +
        ' _lmPixi: { mbRing: { data: new Float32Array(0), n: 0, mesh: null } } })', ctx) as {
        _lmPixi: { mbRing: { data: Float32Array; n: number } }; _lmPixiFxSubmit(B: { n: number }): void; _lmPixiMbRings(): void;
    };
    D._lmPixiFxSubmit = (B) => { drawn = B.n; };
    const u2: MbUnit = { number: 1, player: true, slotId: 2 };
    ctx.spects.length = 0; ctx.spects.push(u2); seat(u2);
    ctx.window.multiboxPlayerEnabled = 1;
    const own = ownOf({ spectator: 1, isPlayerCell: true, isPlayerCellMulti: true, size: 80, _lmOwner: u2, invisible: true, _webglRendered: false });
    const proxy: RingCell = { spectator: 0, size: 80, x: 10, y: 10, _lmOwnProxy: own, _webglRendered: true };
    const LM = ctx.window.legendmod;
    LM.playerCells = []; LM.playerCellsMulti = [own]; LM._lmMbProxyCells = [proxy];
    D._lmPixiMbRings();
    check('Canvas2D rings the main copy drawn for a hidden unit own cell (_lmOwnProxy)', !!ring(proxy));
    check('...and the PixiJS ring meshes too (_lmPixiMbRings reads LM._lmMbProxyCells), once', drawn === 1 && D._lmPixi.mbRing.data[2] === 80);
    ctx.defaultmapsettings = { hideMyName: true, hideMyMass: true, showMass: true };
    ctx.defaultSettings = {};
    ctx.application = { setAutoHideCellInfo: () => false };
    const lI = main.indexOf('        this.lmLabels = function (y, node) {');
    const L = vm.runInContext('(function () { ' + block(lI).trim() + '; return this; }).call({})', ctx) as { lmLabels(y: number, node: null): number };
    proxy.targetNick = own.targetNick = 'P2';
    check('Canvas2D labels (cell.lmLabels): the main copy shows no own name / mass, as the own cell, an enemy does',
        L.lmLabels.call(proxy, 80, null) === 0 && L.lmLabels.call(own, 80, null) === 0 && L.lmLabels.call({ size: 80 }, 80, null) === 3);
    const tI = main.indexOf('        drawPixiCellText(cell) {');
    const texts: unknown[] = [];
    const T = vm.runInContext('({' + block(tI).trim() + ', scale: 1, dpr: 1, _lmNickFont() { return "f"; }, _lmTextOk() { return true; } })', ctx) as {
        getOrCreateTextTexture(t: unknown): null; drawPixiTextQuad(): void; drawPixiCellText(c: RingCell): void;
    };
    T.getOrCreateTextTexture = (t) => { texts.push(t); return null; };
    T.drawPixiTextQuad = () => { };
    const glText = (c: RingCell): number => { texts.length = 0; try { T.drawPixiCellText(c); } catch { texts.push('threw'); } return texts.length; };
    check('WebGL labels (drawPixiCellText): no own name / mass on the main copy either, an enemy has its name',
        glText(proxy) === 0 && glText(Object.assign({}, proxy, { _lmOwnProxy: null })) > 0);
    delete ctx.defaultmapsettings; delete ctx.defaultSettings; delete ctx.application;
    delete LM.playerCells; delete LM.playerCellsMulti; delete LM._lmMbProxyCells;
    ctx.window.multiboxPlayerEnabled = null;
    ctx.spects.length = 0; ctx.spects.push(U1); reg.releaseAll();
}

{
    const u2: MbUnit = { number: 1, player: true, slotId: 2 }, u3: MbUnit = { number: 18, player: true, slotId: 3 };
    ctx.spects.length = 0; ctx.spects.push(u2, u3); seat(u2, u3);
    ctx.window.multiboxPlayerEnabled = 1;
    const ownerless: RingCell = { spectator: 1, isPlayerCellMulti: true, size: 80 };
    const own2 = ownOf({ spectator: 1, isPlayerCellMulti: true, size: 80, _lmOwner: u2 }), own3 = ownOf({ spectator: 18, isPlayerCellMulti: true, size: 80, _lmOwner: u3 });
    check('ring: a multi cell without an owner is no player\'s (0, no ring), not P2', ctx.lmMultiboxRingPlayer!(ownerless) === 0 && ring(ownerless) === null);
    check('ring: the owned P2 cell keeps its ring', ctx.lmMultiboxRingPlayer!(own2) === 2 && !!ring(own2));
    const stale: MbUnit = { number: 1, player: true, slotId: 2 };
    check('ring: an owner no longer in its slot (another unit there now) is none', ctx.lmMultiboxRingPlayer!(ownOf({ spectator: 1, isPlayerCellMulti: true, size: 80, _lmOwner: stale })) === 0);
    u3._lmRemoved = true;
    check('ring: an owner closed for good (_lmRemoved) is none', ctx.lmMultiboxRingPlayer!(own3) === 0);
    u3._lmRemoved = false;
    const lone: RingCell = { spectator: 0, size: 80, _lmOwnProxy: own2 };
    check('ring: a main copy standing for a live own cell (_lmOwnProxy) is that unit\'s', ctx.lmMultiboxRingPlayer!(lone) === 2);
    own2.removed = true;
    check('ring: ...and none once that own cell is removed', ctx.lmMultiboxRingPlayer!(lone) === 0);
    ctx.window.multiboxPlayerEnabled = null;
    ctx.spects.length = 0; ctx.spects.push(U1); reg.releaseAll();
}

{
    vm.runInContext([v('LM_UNIT_ID_STEP'), fn('lmUnitCellId'), fnOpt('_lmMbOwnLive'), fn('lmMbOwnUnitCell')].join('\n'), ctx);
    const LM = ctx.window.legendmod;
    LM.indexedCells = {};
    const u: MbUnit = { number: 1, player: true, slotId: 2 };
    ctx.spects.length = 0; ctx.spects.push(u); seat(u);
    const own = ownOf({ spectator: 1, isPlayerCellMulti: true, _lmOwner: u });
    check('own: a live own cell is mine', ctx.lmMbOwnUnitCell!(own, 5) === true);
    own.removed = true;
    check('own: a removed own cell is not', ctx.lmMbOwnUnitCell!(own, 5) === false);
    own.removed = false;
    const twin: RingCell = { spectator: 0, _lmMbTwin: own }, proxy: RingCell = { spectator: 0, _lmOwnProxy: own };
    check('own: main copies behind a live own cell (twin, proxy) are mine', ctx.lmMbOwnUnitCell!(twin, 6) === true && ctx.lmMbOwnUnitCell!(proxy, 7) === true);
    own.removed = true;
    check('own: a removed proxy reference is no evidence', ctx.lmMbOwnUnitCell!(proxy, 7) === false);
    check('own: a removed twin is no evidence', ctx.lmMbOwnUnitCell!(twin, 6) === false);
    own.removed = false; u._lmRemoved = true;
    check('own: the cells of a unit closed for good are no evidence', ctx.lmMbOwnUnitCell!(own, 5) === false && ctx.lmMbOwnUnitCell!(proxy, 7) === false);
    u._lmRemoved = false;
    const idCopy = ownOf({ spectator: 1, isPlayerCellMulti: true, _lmOwner: u }, ctx.lmUnitCellId!(777, 1));
    LM.indexedCells[idCopy.id!] = idCopy;
    const lone: RingCell = { spectator: 0 };
    check('own: a main copy found by its id on the unit is mine', ctx.lmMbOwnUnitCell!(lone, 777) === true);
    idCopy.removed = true;
    check('own: ...not once that copy is removed', ctx.lmMbOwnUnitCell!(lone, 777) === false);
    ctx.spects.length = 0; ctx.spects.push(U1); reg.releaseAll();
}

{
    const LM = ctx.window.legendmod;
    LM.indexedCells = {};
    const ids = new Set([100]);
    const u: MbUnit = { player: true, number: 17, slotId: 2, connectionGeneration: 5, _lmOwnsId: (id) => ids.has(id) };
    ctx.spects.length = 0; ctx.spects.push(u); seat(u);
    ctx.window.multiboxPlayerEnabled = 17;
    const own: RingCell = { id: 100, spectator: 17, _lmGen: 5, isPlayerCell: true, isPlayerCellMulti: true, _lmOwner: u, size: 80, _webglRendered: true };
    check('strict own: the current owned cell is mine', ctx.lmMbOwnUnitCell!(own) === true);
    check('strict own: ...and ringed in its slot (2)', ctx.lmMultiboxRingPlayer!(own) === 2 && !!ring(own));
    const wrong: Record<string, Partial<RingCell>> = {
        'without an owner': { _lmOwner: null }, 'of an older socket generation': { _lmGen: 4 }, 'of another connection': { spectator: 18 },
        'under an id not its own': { id: 999 }, 'removed': { removed: true }, 'a pellet': { isFood: true }, 'a virus': { isVirus: true }, 'ejected': { isEjected: true }
    };
    for (const k in wrong) {
        const c = Object.assign({}, own, wrong[k]);
        check('strict own: a flagged cell ' + k + ' is no own cell and gets no ring', ctx.lmMbOwnUnitCell!(c) === false && ctx.lmMultiboxRingPlayer!(c) === 0 && ring(c) === null);
    }
    ids.clear();
    check('strict own: after its death (own ids replaced) a cell left flagged is none', ctx.lmMbOwnUnitCell!(own) === false && ctx.lmMultiboxRingPlayer!(own) === 0);
    ids.add(100);
    u.connectionGeneration = 6;
    check('strict own: the unit reconnected (new generation): the old socket\'s cell is none', ctx.lmMbOwnUnitCell!(own) === false && ctx.lmMultiboxRingPlayer!(own) === 0);
    u.connectionGeneration = 5;
    const again = Object.assign({}, u);
    seat(again);
    check('strict own: its slot taken by another unit with the same number: the old owner\'s cell is none', ctx.lmMbOwnUnitCell!(own) === false && ctx.lmMultiboxRingPlayer!(own) === 0);
    seat(u);
    const proxy: RingCell = { spectator: 0, size: 80, _lmOwnProxy: own, _webglRendered: true }, twin: RingCell = { spectator: 0, _lmMbTwin: own };
    check('strict own: main copies for a valid own cell (proxy, twin) are mine, the proxy ringed as P2', ctx.lmMbOwnUnitCell!(proxy) === true && ctx.lmMbOwnUnitCell!(twin) === true && ctx.lmMultiboxRingPlayer!(proxy) === 2);
    own._lmGen = 4;
    check('strict own: ...for an old-generation own cell the main copy stays as it is (no guessed slot)', ctx.lmMbOwnUnitCell!(proxy) === false && ctx.lmMbOwnUnitCell!(twin) === false && ctx.lmMultiboxRingPlayer!(proxy) === 0);
    own._lmGen = 5;
    const cid = ctx.lmUnitCellId!(777, 17), byId = Object.assign({}, own, { id: cid });
    LM.indexedCells[cid] = byId;
    check('strict own: a main copy found by its raw id on a flagged unit copy whose id is not the unit\'s own is not mine', ctx.lmMbOwnUnitCell!({ spectator: 0 }, 777) === false);
    ids.add(cid);
    check('strict own: ...and is mine once that id is the unit\'s own', ctx.lmMbOwnUnitCell!({ spectator: 0 }, 777) === true);
    const tile: MbUnit = { player: false, number: 30, connectionGeneration: 1, _lmOwnsId: () => true };
    ctx.spects.push(tile);
    const tileCell: RingCell = { id: 5, spectator: 30, _lmGen: 1, isPlayerCellMulti: true, _lmOwner: tile, size: 80 };
    check('strict own: a Full Map tile\'s cell with accidental flags is no own cell, no ring', ctx.lmMbOwnUnitCell!(tileCell) === false && ctx.lmMultiboxRingPlayer!(tileCell) === 0);
    const enemyCell: RingCell = { id: 101, spectator: 17, _lmGen: 5, targetNick: 'same', size: 80 };
    check('strict own: an enemy with the same nick seen by the unit is none', ctx.lmMbOwnUnitCell!(enemyCell) === false && ctx.lmMultiboxRingPlayer!(enemyCell) === 0);
    const ids6 = new Set([200]), u6: MbUnit = { player: true, number: 40, slotId: 6, connectionGeneration: 2, _lmOwnsId: (id) => ids6.has(id) };
    ctx.spects.push(u6); seat(u6);
    const own6: RingCell = { id: 200, spectator: 40, _lmGen: 2, isPlayerCellMulti: true, _lmOwner: u6, size: 70 };
    check('strict own: P1 / P2 / P6', ctx.lmMultiboxRingPlayer!({ isPlayerCell: true, size: 9 }) === 1 && ctx.lmMultiboxRingPlayer!(own) === 2 && ctx.lmMultiboxRingPlayer!(own6) === 6);
    const stale = Object.assign({}, own, { _lmGen: 4, size: 77 });
    const gl = new Float32Array(9 * 8);
    const k = R.buildWebGLMultiboxRingData([[{ isPlayerCell: true, size: 9, _webglRendered: true }], [own, stale]], gl, 8);
    check('strict own: WebGL rings the current own cell only, as Canvas2D', k === 1 && gl[2] === 80 && !!ring(own) && ring(stale) === null);
    delete LM.indexedCells;
    ctx.window.multiboxPlayerEnabled = null;
    ctx.spects.length = 0; ctx.spects.push(U1); reg.releaseAll();
}

{
    ctx.console = { log() { } };
    const kAt = main.indexOf('        _lmKeepMainSuppressed() {');
    check('_lmKeepMainSuppressed found', kAt > 0);
    vm.runInContext(v('LM_SRC_STALE_MS') + '\n' + fn('lmSrcMainFresh') + '\nvar _lmKeep = {' + block(kAt).trim() + '};', ctx);
    const LM = ctx.window.legendmod;
    const u: MbUnit = { number: 1, player: true, slotId: 2, active: true };
    ctx.spects.length = 0; ctx.spects.push(u); seat(u);
    const cellOf: RingCell = { spectator: 1, isPlayerCellMulti: true, _lmOwner: u };
    const host = { playerCellsMulti: [cellOf], _lmMultiCellsSeenAt: Date.now() - 2000 };
    /* the registry's end IIFE (its owner setters) is not loaded here: lmMbPlayers.setMainHeld (STATE-13) as the flag write it is */
    reg.setMainHeld = (on: boolean): void => { ctx.window.mainPlayerDeadMbActive = !!on; };
    const keep = (): boolean => ctx._lmKeep!._lmKeepMainSuppressed.call(host);
    const heldFlag = (): boolean | undefined => ctx.window.mainPlayerDeadMbActive;
    ctx.window.mainPlayerDeadMbActive = true;
    check('hold: a living valid unit with cells keeps the main client held', keep() === true && heldFlag() === true &&
        (!ctx.lmMbMainHeld || ctx.lmMbMainHeld() === true));
    LM._lmLastWorldUpdate = Date.now();
    check('hold: ...and the main view is no coverage then (lmSrcMainFresh)', ctx.lmSrcMainFresh!(Date.now()) === false);
    u.active = false; host._lmMultiCellsSeenAt = Date.now() - 2000;
    check('hold: the unit dead, its cells lingering: the main view counts again (lmSrcMainFresh)', ctx.lmSrcMainFresh!(Date.now()) === true);
    check('hold: ...and the hold is released after the grace (1.5 s)', keep() === false && heldFlag() === false);
    ctx.window.mainPlayerDeadMbActive = true; u.active = true; u._lmRemoved = true; host._lmMultiCellsSeenAt = Date.now() - 2000;
    check('hold: the unit closed for good (_lmRemoved), its cells lingering: released', keep() === false && heldFlag() === false);
    ctx.window.mainPlayerDeadMbActive = true; u._lmRemoved = false; reg.releaseAll(); host._lmMultiCellsSeenAt = Date.now() - 2000;
    check('hold: the unit out of its slot, its cells lingering: released', keep() === false && heldFlag() === false);
    seat(u); ctx.window.mainPlayerDeadMbActive = true; host._lmMultiCellsSeenAt = Date.now() - 100; u.active = false;
    check('hold: within the grace it still holds (no flicker on a unit\'s respawn)', keep() === true && heldFlag() === true);
    ctx.window.mainPlayerDeadMbActive = false;
    check('hold: the getter is false without the flag', !ctx.lmMbMainHeld || ctx.lmMbMainHeld() === false);
    const ov = _lmReadSource('LMexpress/engine/core/render/render-2d-overlays.js');
    check('debug viewports read the hold through lmMbMainHeld, not the raw flag alone', /mbOn && window\.mainPlayerDeadMbActive && lmMbMainHeld\(\)\)/.test(ov));
    ctx.spects.length = 0; ctx.spects.push(U1); reg.releaseAll();
}

{
    const gAt = main.indexOf('        getMultiboxFrame(mainSize) {');
    check('getMultiboxFrame found', gAt > 0);
    ctx.defaultmapsettings = { middleMultiView: false, middleMultiViewWhenClose: false };
    vm.runInContext(['lmMbEachPlayer', 'lmMbBoxCells', 'lmMbCameraBox', 'lmMbCameraCollect'].map(fn).join('\n') +
        '\nvar LM = window.legendmod; var _lmCamR = {' + block(gAt).trim() + '};', ctx);
    const LM = ctx.window.legendmod as {
        playerCells?: Array<{ x: number; y: number; size: number }>;
        viewXTrue?: number; viewYTrue?: number; play?: boolean;
    };
    const mc = [{ x: 0, y: 0, size: 60 }];
    LM.playerCells = mc; LM.viewXTrue = 0; LM.viewYTrue = 0; LM.play = true;
    const mk = (number: number, slotId: number, x: number): MbUnit => {
        const cells = [{ x, y: 0, size: 50 }];
        return {
            number, slotId, player: true, active: true, playerCellIDs: [1], playerX: x, playerY: 0, playerSize: 50, cells,
            transformReady() { return this.ready !== false; }, getOwnPlayerCells() { return this.cells!; }
        };
    };
    const p2 = mk(1, 2, 5000), p3 = mk(18, 3, -5000);
    ctx.spects.length = 0; ctx.spects.push(p2, p3); seat(p2, p3);
    const frame = (): number | null => { const f = ctx._lmCamR!.getMultiboxFrame(60); return f ? f.x : null; };
    ctx.window.multiboxPlayerEnabled = 1;
    check('camera: on the unit in focus while it plays', frame() === 5000);
    p2.active = false; p2.playerCellIDs = []; p2.cells = [];
    check('camera: the focused unit dead: on its last place, not on P1 or P3 (input still goes to P2)', frame() === 5000);
    p2.active = true; p2.playerCellIDs = [2]; p2.cells = [{ x: 9000, y: 0, size: 50 }]; p2.playerX = 9000; p2.ready = false;
    check('camera: spawned again, not steerable yet: still on its last place', frame() === 5000);
    p2.ready = true;
    check('camera: steerable: on its new place', frame() === 9000);
    const p4 = mk(5, 4, 1234); p4.ready = false;
    ctx.spects.push(p4); seat(p4);
    ctx.window.multiboxPlayerEnabled = 5;
    check('camera: a focused unit never placed: the main player as before', frame() === 0);
    ctx.window.multiboxPlayerEnabled = null; p3.active = false; p3.playerCellIDs = []; p3.cells = [];
    check('camera: an unfocused dead unit is left out (main player controlled)', frame() === 0);
    ctx.window.multiboxPlayerEnabled = null;
    ctx.spects.length = 0; ctx.spects.push(U1); reg.releaseAll();
}

{
    const files: string[] = [];
    const walk = (d: string): void => fs.readdirSync(path.join(root, d), { withFileTypes: true }).forEach((e) => {
        const r = d + '/' + e.name;
        if (e.isDirectory()) walk(r);
        else if (/\.js$/.test(e.name)) files.push(r);
    });
    walk('LMexpress/engine/core'); walk('LMexpress/modules'); files.push('LMmobile/LMmobile.js', 'LMmobile/LMmobile-mb.js');
    const readers: string[] = [], hex: string[] = [];
    files.forEach((f) => {
        const s = fs.readFileSync(path.join(root, f), 'utf8');
        if (/LM_MB_RING_DEFAULT_COLORS\s*\[|window\.LM_MB_RING_DEFAULT_COLORS|= LM_MB_RING_DEFAULT_COLORS\b/.test(s)) readers.push(f);
        if (/#(?:FF2FD6|00E5FF|A855F7|10B981|FF5A36)\b/i.test(s.replace(/var LM_MB_RING_DEFAULT_COLORS = [^\n]*/, '').replace(/mbRingColorP\d: '#[0-9A-F]{6}'/gi, '')
            .replace(/border-left:3px solid #ff2fd6|var color = '#ff2fd6';|color: #00e5ff; font-weight: bold/gi, ''))) hex.push(f);
    });
    const want = ['LMexpress/engine/core/multibox/mb-camera-hud.js', 'LMexpress/engine/core/render/render-pixi-shape-pack.js'];
    check('slot colours: the palette read only by lmMbSlotColor (and the WebGL ring parse fallback)', JSON.stringify(readers.sort()) === JSON.stringify(want), readers.join(', '));
    check('slot colours: no copy of the palette in another file (the defaults: mb-camera-hud.js, theme-presets.js)', hex.length === 0, hex.join(', '));
    const users = ['LMexpress/engine/core/app/app-multibox-roster.js', 'LMexpress/engine/core/app/app-ui-bindings.js', 'LMexpress/engine/core/app/app-profiles.js', 'LMexpress/engine/core/app/app-minimap.js',
        'LMexpress/engine/core/render/render-2d-map.js', 'LMmobile/LMmobile-mb.js'];
    check('slot colours: roster, profile badges, minimap trail, viewport boxes and phone button call lmMbSlotColor',
        users.every((f) => /lmMbSlotColor/.test(fs.readFileSync(path.join(root, f), 'utf8'))), users.filter((f) => !/lmMbSlotColor/.test(fs.readFileSync(path.join(root, f), 'utf8'))).join(', '));
    check('slot colours: the minimap dot / trail, the ring and the off-screen markers (lmMbOffscreen, drawn by hudhelpers.js) take lmMbSlotColor',
        /ctx\.fillStyle = lmMbSlotColor\(slot\)/.test(main) && /m\.n, lmMbSlotColor\(slot\) \|\| m\.th\.miniMapMyCellColor\)/.test(main) && /_lmMbRingOut\.color = lmMbSlotColor\(player\);/.test(main) &&
        /m\.color = lmMbSlotColor\(slot\) \|\| '#FFFFFF';/.test(main));
}

console.log(fail ? fail + ' multibox ring check(s) FAILED' : 'all multibox ring checks passed');
process.exit(fail ? 1 : 0);
