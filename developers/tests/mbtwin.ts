// Unit check of the multibox position twin rule (lmMultiboxPositionTwin in ogario.v4.js), run
// through the frame's real hide step and compaction (cut from drawRender): a cell seen by two
// connections is drawn once, matched by position (time-adjusted), size, kind and server name, one
// to one; never by raw id and never by colour (agar.io gives every connection its own colour for
// one cell). A different cell next to a copy (enemy of the same size with another name, virus, a
// split piece, a cell with the same raw id) is never hidden. The drawn copy keeps the colour the
// cell was shown with first, and the copy drawn last frame stays drawn (no switching).
// Section 16: the same rules with 1 to 6 playing clients x Full Map off / on (lib/mbplayers.js).
// Section 17: cases that need three or more connections (two players' own cells stacked, an
// unverified unit's own cell), and late, new or stalled copies (a size change one packet apart, a
// copy with no speed yet, a tile copy inside the main view, a stalled tile).
// Usage: node developers/tests/mbtwin.js [ogario.v4.js]
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import vmGlobal = require('./lib/vm-global'); /* a global without the sandbox interceptor (lib/vm-global.js) */
import MB = require('./lib/mbplayers');
import sourceAst = require('./lib/source-ast');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { globalContext } = vmGlobal;
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/ogario.v4.js')).replace(/\r\n/g, '\n');
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
const start = src.indexOf('var LM_UNIT_ID_STEP');
const endMark = src.indexOf('function lmMultiboxPositionTwin(');
const end = src.indexOf('\n}\n', endMark);
if (start < 0 || endMark < 0 || end < 0) throw new Error('multibox twin functions not found in ogario.v4.js');
const code = src.slice(start, end + 3);
/* the frame compaction: renderFrame's _lmFrameCompact from var _cW = 0 to the end of its body */
const ca = src.indexOf('var _cW = 0;'), cb = src.indexOf('\n        },', ca);
if (ca < 0 || cb < 0) throw new Error('frame compaction not found in ogario.v4.js');
const compact = src.slice(ca, cb);
/* the frame: its hide step (lmMbFrameHide, before compareCells), then the compaction */
const loop = 'function _frame() { var LM = window.legendmod, i, cell;\nlmMbFrameHide();\n' + compact + '\n}';

let failed = 0;
function check(name: string, ok: unknown, info?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
}

interface TwinCell {
    id: number;
    x: number;
    y: number;
    size: number;
    targetSize: number;
    startX?: number;
    startY?: number;
    targetX?: number;
    targetY?: number;
    startSize?: number;
    updateTime?: number;
    time?: number;
    color: string;
    _lmRawColor?: string;
    _lmSrvName?: string;
    targetNick?: string;
    skin?: string;
    _lmProfileSkin?: boolean;
    spectator: number;
    isPlayerCell: boolean;
    isPlayerCellMulti: boolean;
    isVirus: boolean;
    isEjected: boolean;
    isFood: boolean;
    removed: boolean;
    invisible: boolean;
    _lmVX?: number | undefined;
    _lmVY?: number | undefined;
    _lmVelocityAt?: number;
    _lmGen?: number;
    _lmOwner?: TwinUnit | null;
    _lmOwnProxy?: TwinCell | null;
    _lmMbPosDup?: boolean;
    _lmMbTwin?: TwinCell | null;
    _lmMbAmb?: boolean;
    _lmMbLook?: string;
    _lmMbLookT?: number;
    _lmMbLookE?: boolean;
    _lmCanonId?: number;
    _lmEaten?: boolean;
    _lmEatenT?: number;
    _lmMbGoneT?: number;
    _deathSlowMo?: boolean;
    _refTwin?: TwinCell | null;
    _of?: TwinCell;
    _later?: boolean;
    accID?: number;
}
interface TwinUnit {
    player: boolean;
    number: number;
    connectionGeneration: number;
    _lmIdSet: Set<number>;
    _lmOwnsId: (id: number) => boolean;
    _lmRemoved?: boolean;
    slotId?: number;
    active?: boolean;
    integrity?: boolean;
    socket?: { readyState: number };
    time?: number;
    _lmFeedOk?: () => boolean;
    isSocketOpen?: () => boolean;
    _lmCoverageOk?: () => boolean;
    _lmServerViewDisplay?: ((out: number[]) => number[]) | undefined;
    _lmOwnCellVote?: (m: number) => void;
    _lmWorldStamp?: () => number;
    transformReady?: () => boolean;
}
interface TwinLm {
    cells: TwinCell[];
    indexedCells: Record<number, TwinCell>;
    time: number;
    multiBoxPlayerExists: boolean;
    playerCellsMulti: TwinCell[];
    playerCells?: TwinCell[];
    playerCellIDs?: number[];
    srvViewMinX?: number;
    srvViewMinY?: number;
    srvViewMaxX?: number;
    srvViewMaxY?: number;
    mapMinX?: number | undefined;
    mapMinY?: number | undefined;
    mapMaxX?: number | undefined;
    mapMaxY?: number | undefined;
    _lmLastWorldUpdate?: number;
    _lmMbProxyCells?: TwinCell[];
    gameMode?: string;
    play?: boolean;
    integrity?: boolean;
    serverType?: string;
    _connectSeq?: number;
    socket?: { readyState: number };
}
interface TwinCtx extends vm.Context {
    _views?: boolean;
    _lmMbPktRev: number;
    window: {
        legendmod: TwinLm;
        spects: TwinUnit[];
        multiboxPlayerEnabled?: number | null;
        lmCellIdentity?: (c: TwinCell) => number;
    };
    defaultmapsettings?: Record<string, unknown>;
    ogarcopythelb?: Record<string, string>;
    _frame(): void;
    lmMbOwnUnitCell(c: TwinCell, rawId?: number): boolean;
    lmCellIdentity(c: TwinCell): number;
    lmOwnBodyColor(c: TwinCell): string | null;
    lmMbHandoff(f: TwinCell, t: TwinCell): boolean;
    _lmMbTwinTest(b: TwinCell, a: TwinCell, exact: boolean, keep: boolean): boolean;
    _lmMbSameCell(a: TwinCell, b: TwinCell): boolean;
    lmMbShareLook(b: TwinCell, a: TwinCell): void;
    _lmMbGridFor(lm: TwinLm): void;
    _lmMbCopyAt(b: TwinCell, name: string, size: number, x: number, y: number, tol: number, src: number): unknown;
    _lmMbResent(c: TwinCell): unknown;
    lmMultiboxPositionTwin(c: TwinCell): TwinCell | null;
}

let nextId = 1;
/* a copy not moving, with that speed known (_lmVX undefined: one packet so far) */
function cell(o?: Partial<TwinCell>): TwinCell {
    return Object.assign({
        id: nextId++, x: 1000, y: 1000, size: 100, targetSize: 100, color: '#ff0000', spectator: 0,
        isPlayerCell: false, isPlayerCellMulti: false, isVirus: false, isEjected: false, isFood: false,
        removed: false, invisible: false, _lmVX: 0, _lmVY: 0
    }, o);
}
/* a unit as spect.js keeps it: its socket generation and its own ids (_lmOwnsId over a Set, as
 * playerCellIDs keeps them); the ownership read (_lmMbOwnLive) asks them, and lmMbUnitValid */
function unitOf(k: number): TwinUnit {
    const ids = new Set<number>();
    return { player: true, number: k, connectionGeneration: 1, _lmIdSet: ids, _lmOwnsId: (id) => ids.has(id) };
}
const unitValidSrc = (() => { const a = src.indexOf('\nfunction lmMbUnitValid('); return a < 0 ? '' : src.slice(a + 1, src.indexOf('\n}\n', a) + 3); })();
function env(units?: number): TwinCtx {
    const spects: TwinUnit[] = [];
    for (let k = 1; k <= (units || 1); k++) spects.push(unitOf(k));
    const ctx = globalContext({
        window: { legendmod: { cells: [], indexedCells: {}, time: 0, multiBoxPlayerExists: true, playerCellsMulti: [] }, spects },
        Number, Math, Map, Float64Array, Int32Array, Array
    } as Record<string, unknown>) as unknown as TwinCtx;
    vm.runInContext(code + '\n' + unitValidSrc + '\n' + loop, ctx);
    return ctx;
}
/* the own cell c of the unit on its connection, as spect.js _lmAdoptOwn takes it: its owner, the
 * owner's socket generation, its id one of the owner's own ids */
function adopt(ctx: TwinCtx, c: TwinCell): TwinCell {
    const u = ctx.window.spects.find((sp) => sp.number === c.spectator)!;
    c._lmOwner = u; c._lmGen = u.connectionGeneration; u._lmIdSet.add(c.id);
    return c;
}
/* every connection's fresh server view covers the cells: a look is shared only between copies
 * proven to be one cell (the same server name, in both views; lmMbShareLook) */
function proven(ctx: TwinCtx): TwinCtx {
    ctx._views = true;
    Object.assign(ctx.window.legendmod, { srvViewMinX: -1e5, srvViewMinY: -1e5, srvViewMaxX: 1e5, srvViewMaxY: 1e5 });
    ctx.window.spects.forEach((sp) => {
        sp._lmCoverageOk = () => true;
        sp._lmServerViewDisplay = (out) => { out[0] = out[1] = -1e5; out[2] = out[3] = 1e5; return out; };
    });
    return ctx;
}
/* frames of the real hide step over these cells (in this order) */
function run(cells: TwinCell[], frames?: number, ctx?: TwinCtx): TwinCtx {
    ctx = ctx || env(3);
    const LM = ctx.window.legendmod;
    if (ctx._views) {
        LM._lmLastWorldUpdate = Date.now();
        ctx.window.spects.forEach((sp) => { sp.time = Date.now(); });
    }
    LM.cells = cells;
    for (const c of cells) LM.indexedCells[c.id] = c;
    for (let i = 0; i < (frames || 3); i++) { LM.time++; ctx._frame(); }
    return ctx;
}
const drawn = (cells: TwinCell[]): number => cells.filter((c) => !c.invisible).length;

/* 1. The unit's own cell (spectator 1) and the main connection's copy of it: drawn once, the own copy */
{
    const own = cell({ spectator: 1, isPlayerCellMulti: true, color: '#00ff00' });
    const mainCopy = cell({ spectator: 0, x: 1004, color: '#00ff00' });
    run([mainCopy, own]);
    check('own cell twin: main copy hidden once, own copy drawn', mainCopy.invisible && !own.invisible);
}
/* 2. An enemy of about the same size over the unit's own cell, seen by both connections */
for (const order of ['main first', 'unit first'] as const) {
    const own = cell({ spectator: 1, isPlayerCellMulti: true, color: '#00ff00', _lmRawColor: '#00e600' });
    const ownMain = cell({ spectator: 0, x: 1003, color: '#00e600', _lmRawColor: '#00e600' });
    const enemyMain = cell({ spectator: 0, x: 1006, size: 104, targetSize: 104, color: '#0000ff', _lmRawColor: '#0000e6' });
    const enemyUnit = cell({ spectator: 1, x: 1008, size: 104, targetSize: 104, color: '#0000ff', _lmRawColor: '#0000e6' });
    const cells = order === 'main first' ? [ownMain, enemyMain, own, enemyUnit] : [enemyUnit, own, enemyMain, ownMain];
    run(cells);
    check('enemy over own cell (' + order + '): enemy drawn on exactly one connection', drawn([enemyMain, enemyUnit]) === 1);
    check('enemy over own cell (' + order + '): own cell drawn once, the own copy (ownership kept)', drawn([own, ownMain]) === 1 && !own.invisible);
}
/* 3. A virus over the unit's own cell, seen by both connections */
{
    const own = cell({ spectator: 1, isPlayerCellMulti: true, color: '#33ff33' });
    const virusMain = cell({ spectator: 0, x: 1005, isVirus: true, color: '#33ff33' });
    const virusUnit = cell({ spectator: 1, x: 1006, isVirus: true, color: '#33ff33' });
    run([virusMain, own, virusUnit]);
    check('virus over own cell: virus drawn on exactly one connection', drawn([virusMain, virusUnit]) === 1);
    check('virus over own cell: main copy stays drawn', !virusMain.invisible);
}
/* 4. A virus seen only by the main connection over the unit's own cell (unit view elsewhere) */
{
    const own = cell({ spectator: 1, isPlayerCellMulti: true, color: '#33ff33' });
    const virusMain = cell({ spectator: 0, isVirus: true, color: '#33ff33' });
    run([virusMain, own]);
    check('virus on one connection only: stays drawn', !virusMain.invisible);
}
/* 5. Same enemy on both connections, different raw ids: drawn once (main copy) */
{
    const a = cell({ spectator: 0, color: '#123456' });
    const b = cell({ spectator: 1, x: 1006, color: '#123456' });
    run([b, a]);
    check('different ids, same cell: one representative, the main copy', !a.invisible && b.invisible);
}
/* 6. One cell, each connection with its own server colour (live agar.io: always): drawn once, in
 * the colour it was shown with first, also after the drawn copy changes */
{
    const ctx = proven(env(2));
    const a = cell({ spectator: 1, color: '#7de506', _lmRawColor: '#7de506', _lmSrvName: 'P' });
    run([a], 2, ctx);
    const b = cell({ spectator: 2, x: 1004, color: '#5106e5', _lmRawColor: '#5106e5', _lmSrvName: 'P' });
    const c = cell({ spectator: 0, x: 1002, color: '#06e575', _lmRawColor: '#06e575', _lmSrvName: 'P' });
    ctx.window.legendmod.cells.push(b, c);
    run(ctx.window.legendmod.cells, 2, ctx);
    check('other server colour on every connection: drawn once', drawn([a, b, c]) === 1 && !c.invisible, drawn([a, b, c]));
    check('other server colour on every connection: drawn in the colour shown first', c.color === '#7de506' && a.color === '#7de506' && b.color === '#7de506', [a.color, b.color, c.color]);
    c.removed = true;
    run(ctx.window.legendmod.cells, 2, ctx);
    check('drawn copy gone: the survivor keeps that colour', drawn([a, b]) === 1 && (a.invisible ? b : a).color === '#7de506');
    /* two different enemies of the same size side by side: other names */
    const d = cell({ spectator: 0, color: '#123456', _lmSrvName: 'alpha' });
    const e = cell({ spectator: 1, x: 1006, color: '#123456', _lmSrvName: 'beta' });
    run([e, d]);
    check('same colour, other names: both drawn', drawn([d, e]) === 2);
    /* nameless copies: one look when both connections' fresh views hold them (each connection
     * sees one cell there), none without the views (nothing tells two players apart) */
    for (const withViews of [true, false]) {
        const ctx2 = withViews ? proven(env(2)) : env(2);
        const f = cell({ spectator: 1, color: '#7de506', _lmRawColor: '#7de506' });
        run([f], 2, ctx2);
        const h = cell({ spectator: 2, x: 1004, color: '#5106e5', _lmRawColor: '#5106e5' });
        ctx2.window.legendmod.cells.push(h);
        run(ctx2.window.legendmod.cells, 2, ctx2);
        check('nameless copies ' + (withViews ? 'in both fresh views: drawn once, in the colour shown first' : 'with no view known: drawn once, each keeps its own colour'),
            drawn([f, h]) === 1 && f.color === '#7de506' && h.color === (withViews ? '#7de506' : '#5106e5'), [f.color, h.color]);
    }
}
/* 6b. Hysteresis: a cell drawn by spectator 7 that comes into the view of spectator 3 stays drawn
 * by spectator 7 (the new copy hides behind it); two copies both new: the lower number */
{
    const ctx = proven(env(7));
    const a = cell({ spectator: 7, color: '#111111', _lmSrvName: 'Q' });
    run([a], 2, ctx);
    const b = cell({ spectator: 3, x: 1003, color: '#222222', _lmSrvName: 'Q' });
    ctx.window.legendmod.cells.push(b);
    run(ctx.window.legendmod.cells, 5, ctx);
    check('copy that comes later hides behind the drawn one', !a.invisible && b.invisible);
    const c = cell({ spectator: 5, x: 3000, color: '#333333' });
    const d = cell({ spectator: 4, x: 3002, color: '#444444' });
    ctx.window.legendmod.cells.push(c, d);
    run(ctx.window.legendmod.cells, 3, ctx);
    check('two new copies: the lower number drawn', !d.invisible && c.invisible);
    /* the main connection's copy is drawn before a spectator's, also one drawn already; the colour stays */
    const m = cell({ spectator: 0, x: 1001, color: '#555555', _lmSrvName: 'Q' });
    ctx.window.legendmod.cells.push(m);
    run(ctx.window.legendmod.cells, 2, ctx);
    check('main copy drawn first, colour kept', !m.invisible && a.invisible && b.invisible && m.color === '#111111', [m.invisible, a.invisible, b.invisible, m.color]);
}
/* 6d. Party: skins are found by nick and the main connection's colour, so the main copy keeps its
 * colour and the spectator's copy takes it (also when the spectator saw the cell first) */
{
    const ctx = proven(env(2));
    ctx.window.legendmod.gameMode = ':party';
    const a = cell({ spectator: 1, color: '#7de506', _lmSrvName: 'R' });
    run([a], 2, ctx);
    const m = cell({ spectator: 0, x: 1002, color: '#06e575', _lmSrvName: 'R' });
    ctx.window.legendmod.cells.push(m);
    run(ctx.window.legendmod.cells, 2, ctx);
    check('party: main copy drawn in its own colour, the copy takes it', !m.invisible && a.invisible && m.color === '#06e575' && a.color === '#06e575', [m.color, a.color]);
}
/* 6e. "Simplified cell colors" (oneColoredSpectator) is a drawing rule (lmBodyColorOverride): the
 * copies of one cell still share the colour shown first, so turning it off shows one colour per
 * player at once (the share stopped while it was on, and each copy kept its own colour) */
{
    const ctx = proven(env(2));
    ctx.defaultmapsettings = { oneColoredSpectator: true };
    const a = cell({ spectator: 1, color: '#7de506', _lmRawColor: '#7de506', _lmSrvName: 'S' });
    run([a], 2, ctx);
    const b = cell({ spectator: 2, x: 1004, color: '#5106e5', _lmRawColor: '#5106e5', _lmSrvName: 'S' });
    ctx.window.legendmod.cells.push(b);
    run(ctx.window.legendmod.cells, 2, ctx);
    check('simplified cell colours on: one copy drawn, both keep the colour shown first', drawn([a, b]) === 1 && a.color === '#7de506' && b.color === '#7de506', [a.color, b.color]);
}
/* 6c. The kept link (the copy it hid behind last frame) reaches 1.5 times the tolerance; a new
 * link only the tolerance */
{
    const ctx = env(2);
    const a = cell({ spectator: 1, color: '#7de506' });
    run([a], 2, ctx);
    const b = cell({ spectator: 2, x: 1004, color: '#5106e5' });
    ctx.window.legendmod.cells.push(b);
    run(ctx.window.legendmod.cells, 2, ctx);
    check('kept link: hidden', b.invisible && b._lmMbTwin === a);
    b.targetX = 1000 + 12 * 1.4; /* tolerance 12 for radius 100, not moving */
    run(ctx.window.legendmod.cells, 1, ctx);
    check('kept link within 1.5 tolerance: still hidden', b.invisible);
    const c = cell({ spectator: 2, x: 3000 + 12 * 1.4, color: '#5106e5' });
    const d = cell({ spectator: 1, x: 3000, color: '#7de506' });
    run([c, d], 1, env(2));
    check('new link beyond the tolerance: both drawn', drawn([c, d]) === 2);
}
/* 7. A virus next to an enemy of the same size and colour */
{
    const enemy = cell({ spectator: 0, color: '#33ff33' });
    const virus = cell({ spectator: 1, x: 1004, isVirus: true, color: '#33ff33' });
    run([virus, enemy]);
    check('virus next to an enemy: both drawn', drawn([enemy, virus]) === 2);
}
/* 8. Two enemies with the same colour but different server names (_lmSrvName, not the drawn nick) */
{
    const a = cell({ spectator: 0, color: '#123456', targetNick: 'alpha', _lmSrvName: 'alpha' });
    const b = cell({ spectator: 1, x: 1006, color: '#123456', targetNick: 'beta', _lmSrvName: 'beta' });
    run([b, a]);
    check('different names: both drawn', drawn([a, b]) === 2);
    /* the name is only compared when both copies have one */
    const c = cell({ spectator: 0, color: '#123456', targetNick: 'alpha', _lmSrvName: 'alpha' });
    const d = cell({ spectator: 1, x: 1006, color: '#123456', targetNick: '' });
    run([d, c]);
    check('name on one copy only: still one cell', !c.invisible && d.invisible);
}
/* 9. Tolerance: copies of a big cell 30 apart (radius 300 allows 36) are one cell; a different
 * cell of the same size and colour 60 or 120 apart is not (the old rule, max(1.2 r, 60) on drawn
 * positions, hid it) */
{
    const a = cell({ spectator: 0, x: 1000, size: 300, targetSize: 300, color: '#123456' });
    const b = cell({ spectator: 1, x: 1030, size: 300, targetSize: 300, color: '#123456' });
    run([b, a]);
    check('big cell copies 30 apart: drawn once', !a.invisible && b.invisible);
    const c = cell({ spectator: 0, x: 1000, size: 300, targetSize: 300, color: '#123456' });
    const d = cell({ spectator: 1, x: 1120, size: 300, targetSize: 300, color: '#123456' });
    run([d, c]);
    check('two big cells 120 apart: both drawn', drawn([c, d]) === 2);
    const e = cell({ spectator: 0, x: 1000, size: 100, targetSize: 100, color: '#123456' });
    const f = cell({ spectator: 1, x: 1060, size: 100, targetSize: 100, color: '#123456' });
    run([f, e]);
    check('two cells 60 apart (radius 100): both drawn', drawn([e, f]) === 2);
}
/* 9a. Time-adjusted: a moving cell's copies from packets 80 ms apart (40 units at 0.5 per ms)
 * are one cell; the same two positions without speed are two cells */
{
    const a = cell({ spectator: 0, x: 1000, targetX: 1000, targetY: 1000, updateTime: 100, _lmVX: 0.5, _lmVY: 0 });
    const b = cell({ spectator: 1, x: 1040, targetX: 1040, targetY: 1000, updateTime: 180, _lmVX: 0.5, _lmVY: 0 });
    run([b, a]);
    check('moving cell, packets 80 ms apart: drawn once', !a.invisible && b.invisible);
    const c = cell({ spectator: 0, x: 1000, targetX: 1000, targetY: 1000, updateTime: 100 });
    const d = cell({ spectator: 1, x: 1040, targetX: 1040, targetY: 1000, updateTime: 180 });
    run([d, c]);
    check('same positions, not moving: two cells, both drawn', drawn([c, d]) === 2);
}
/* 9b. Own cells take the player's profile colour (myCustomColor on the main player, the unit's
 * profile on a unit), the other connection's copy keeps the server's colour: matched by the server
 * colour (or, not known yet, without the colour). Each own cell is drawn once, the own copy; both
 * connections, both orders. */
for (const raw of [false, true]) for (const order of ['own first', 'copy first'] as const) {
    const rc = (v: string): Partial<TwinCell> => (raw ? { _lmRawColor: v } : {});
    const mainOwn = cell(Object.assign({ spectator: 0, isPlayerCell: true, size: 42, targetSize: 42, color: '#01d9cc', targetNick: 'Coco' }, rc('#00b4e5')));
    const unitCopyOfMain = cell(Object.assign({ spectator: 1, x: 1004, size: 42, targetSize: 42, color: '#00b4e5', targetNick: 'Coco' }, rc('#00b4e5')));
    const unitOwn = cell(Object.assign({ spectator: 1, isPlayerCell: true, isPlayerCellMulti: true, x: 3000, size: 21, targetSize: 21, color: '#01d9cc', targetNick: 'Coco' }, rc('#e56c00')));
    const mainCopyOfUnit = cell(Object.assign({ spectator: 0, x: 3004, y: 997, size: 21, targetSize: 21, color: '#e56c00', targetNick: 'Coco' }, rc('#e56c00')));
    const cells = order === 'own first' ? [mainOwn, unitOwn, unitCopyOfMain, mainCopyOfUnit] : [mainCopyOfUnit, unitCopyOfMain, unitOwn, mainOwn];
    run(cells);
    const tag = (raw ? 'server colour' : 'no colour yet') + ', ' + order;
    check('profile colour (' + tag + '): main player cell drawn once, the own copy', unitCopyOfMain.invisible && !mainOwn.invisible);
    check('profile colour (' + tag + '): unit cell drawn once, the own copy', mainCopyOfUnit.invisible && !unitOwn.invisible);
}
/* 9c. An enemy over the unit's own cell with another server name is never hidden behind it (the
 * own cell shows the profile nick; its server name is compared) */
{
    const own = cell({ spectator: 1, isPlayerCellMulti: true, color: '#01d9cc', targetNick: 'Coco', _lmSrvName: 'Coco' });
    const enemy = cell({ spectator: 0, x: 1002, color: '#777777', targetNick: 'Rex', _lmSrvName: 'Rex' });
    run([enemy, own]);
    check('enemy over an own cell, other server name: both drawn', drawn([own, enemy]) === 2);
}
/* 12. Raw ids say nothing across connections: the same raw id on two connections, two cells */
{
    const STEP = 4294967296;
    const mainCell = cell({ id: 77, spectator: 0, x: 1000, color: '#123456' });
    const unitCell = cell({ id: 77 + STEP, spectator: 1, x: 5000, color: '#123456' });
    const unitOwn = cell({ id: 78 + STEP, spectator: 1, isPlayerCellMulti: true, x: -3000, color: '#00ff00' });
    const mainOther = cell({ id: 78, spectator: 0, x: 3000, color: '#654321' });
    const ctx = run([mainCell, unitCell, unitOwn, mainOther]);
    check('same raw id, different cells: both drawn, both kept in LM.cells', drawn([mainCell, unitCell]) === 2 && ctx.window.legendmod.cells.includes(unitCell));
    check("main cell with the raw id of a unit's own cell: not hidden", !mainOther.invisible && !unitOwn.invisible);
}
/* 13. One to one (split / merge): a connection's two pieces never hide behind one copy */
{
    /* the main connection sees one piece, the unit both pieces of a split (same colour and size) */
    const a1 = cell({ spectator: 0, x: 1000, size: 40, targetSize: 40, color: '#abcabc' });
    const b1 = cell({ spectator: 1, x: 1002, size: 40, targetSize: 40, color: '#abcabc' });
    const b2 = cell({ spectator: 1, x: 1006, size: 40, targetSize: 40, color: '#abcabc' });
    for (const order of [[b2, b1, a1], [a1, b1, b2]]) {
        for (const c of order) { c.invisible = false; c._lmMbPosDup = false; c._lmMbTwin = null; }
        run(order.slice());
        check('split piece seen by one connection only stays drawn (' + (order[0] === a1 ? 'main first' : 'unit first') + ')', drawn([a1, b1, b2]) === 2 && b1.invisible && !b2.invisible);
    }
    /* merging own pieces of a unit (overlapping) with their main copies: each drawn once, own copy */
    const u1 = cell({ spectator: 1, isPlayerCellMulti: true, x: 2000, size: 80, targetSize: 80, color: '#00ff00', _lmRawColor: '#00aa00' });
    const u2 = cell({ spectator: 1, isPlayerCellMulti: true, x: 2009, size: 80, targetSize: 80, color: '#00ff00', _lmRawColor: '#00aa00' });
    const m1 = cell({ spectator: 0, x: 2001, size: 80, targetSize: 80, color: '#00aa00', _lmRawColor: '#00aa00' });
    const m2 = cell({ spectator: 0, x: 2010, size: 80, targetSize: 80, color: '#00aa00', _lmRawColor: '#00aa00' });
    run([m2, u1, m1, u2]);
    check('merging own pieces: both own copies drawn, both main copies hidden', !u1.invisible && !u2.invisible && m1.invisible && m2.invisible);
}
/* 14. The drawn copy goes: the hidden one is drawn in the very next frame (no frame without it) */
{
    const ctx = env(2);
    const a = cell({ spectator: 0, color: '#123456' });
    const b = cell({ spectator: 1, x: 1003, color: '#123456' });
    const c = cell({ spectator: 2, x: 1004, color: '#123456' });
    run([c, b, a], 2, ctx);
    const before = drawn([a, b, c]);
    a.removed = true;
    run(ctx.window.legendmod.cells, 1, ctx);
    check('representative gone: one survivor drawn at once', before === 1 && drawn([b, c]) === 1 && !b.invisible && c.invisible, before + '/' + drawn([b, c]));
}
/* 14b. Six connections see one cell (the main one and five others, listed in any order): the drawn
 * copy goes while five copies remain, then again while four remain: each time exactly one is drawn
 * in the very next frame, the lowest number left */
{
    const ctx = env(5);
    const copies = [0, 1, 2, 3, 4, 5].map((n) => cell({ spectator: n, x: 1000 + n, color: '#2468ac' }));
    run([copies[3], copies[5], copies[0], copies[1], copies[4], copies[2]], 2, ctx);
    const before = drawn(copies), rep0 = copies.find((c) => !c.invisible);
    copies[0].removed = true;
    run(ctx.window.legendmod.cells, 1, ctx);
    const left5 = copies.slice(1), after1 = drawn(left5), rep1 = left5.find((c) => !c.invisible);
    copies[1].removed = true;
    run(ctx.window.legendmod.cells, 1, ctx);
    const left4 = copies.slice(2), after2 = drawn(left4), rep2 = left4.find((c) => !c.invisible);
    run(ctx.window.legendmod.cells, 2, ctx);
    check('six connections: the drawn copy goes with five left, then with four left: one drawn at once each time, the lowest number',
        before === 1 && rep0 === copies[0] && after1 === 1 && rep1 === copies[1] && after2 === 1 && rep2 === copies[2] && drawn(left4) === 1 && !copies[2].invisible,
        [before, after1, after2, rep1 && rep1.spectator, rep2 && rep2.spectator].join());
}

/* 15. A connection whose transform is not verified (spect.js _lmFeedOk false: PROVISIONAL,
 * CONFLICTED): its cells are not drawn, hide nothing and nothing hides behind them, except its own
 * cells (a multibox unit's), which stay drawn with the main copy hidden behind them (here an older
 * spect.js without transformReady; a CONFLICTED unit keeps its place: 15b; a PROVISIONAL one: 15c) */
{
    const ctx = env(2);
    ctx.window.spects[1]._lmFeedOk = () => false;
    const a = cell({ spectator: 2, x: 1000, color: '#111111' });
    const b = cell({ spectator: 1, x: 1003, color: '#222222' });
    /* its own cell stands in for the main copy only with the same server name on both */
    const own = cell({ spectator: 2, isPlayerCellMulti: true, x: 5000, color: '#333333', _lmSrvName: 'U' });
    const m = cell({ spectator: 0, x: 5002, color: '#444444', _lmSrvName: 'U' });
    /* at a wrong place (mirrored), its own cell lands on other players' unnamed cells */
    const own2 = cell({ spectator: 2, isPlayerCellMulti: true, x: 8000, color: '#333333', _lmSrvName: 'U' });
    const m2 = cell({ spectator: 0, x: 8002, color: '#555555' });
    const v2 = cell({ spectator: 1, x: 8003, color: '#666666' });
    const own3 = cell({ spectator: 2, isPlayerCellMulti: true, x: -3000, color: '#333333', _lmSrvName: 'U' });
    const m3 = cell({ spectator: 0, x: -3002, color: '#777777', _lmSrvName: 'other' });
    run([a, b, own, m, own2, m2, v2, own3, m3], 3, ctx);
    check('unverified connection: its cell not drawn, the verified copy drawn', a.invisible && !b.invisible && !b._lmMbTwin);
    check('unverified unit: its own cell drawn, the main copy (same server name) hidden behind it', !own.invisible && m.invisible);
    check('unverified unit: its own cell hides no unnamed cell of another connection', !own2.invisible && !m2.invisible && drawn([m2, v2]) === 1 && m2._lmMbTwin !== own2 && v2._lmMbTwin !== own2);
    check('unverified unit: its own cell hides no cell of another name', !own3.invisible && !m3.invisible);
    ctx.window.spects[1]._lmFeedOk = () => true;
    run(ctx.window.legendmod.cells, 2, ctx);
    check('verified again: one copy drawn', drawn([a, b]) === 1);
}
/* 15c. A PROVISIONAL unit (not verified yet: no place on this map, transformReady false): its own
 * cell is drawn only where the main connection has a copy of it (same server name) at its place, the
 * main copy hidden behind it; at a place mirrored on x, y or both of the main copy, and with no main
 * copy at all, it is hidden (its place is a guess) and the main copy drawn; a cell a copy hid behind
 * stays drawn. The one place where the main copy is, the same for each of its own cells, is the
 * orientation it shows (_lmOwnCellVote with the mirror: 0 none, 1 x, 2 y, 3 both), voted by the
 * next frame; cells that disagree, or a main copy at two places (near a centre line), vote nothing. */
{
    const votes: string[] = [];
    const ctx = env(4);
    const LM = ctx.window.legendmod;
    LM.mapMinX = LM.mapMinY = -7071; LM.mapMaxX = LM.mapMaxY = 7071;
    for (const u of ctx.window.spects.slice(1)) { u._lmFeedOk = () => false; u.transformReady = () => false; u._lmOwnCellVote = (m: number) => votes.push(u.number + ':' + m); }
    /* unit 2: its own cell where the main copy is */
    const at = cell({ spectator: 2, isPlayerCellMulti: true, x: 3000, y: 2000, color: '#333333', _lmSrvName: 'U2' });
    const atM = cell({ spectator: 0, x: 3002, y: 2000, color: '#444444', _lmSrvName: 'U2' });
    /* unit 3: two own cells, both at the place mirrored on x and y of the main copies */
    const mx = cell({ spectator: 3, isPlayerCellMulti: true, x: -3000, y: -2000, color: '#333334', _lmSrvName: 'U3' });
    const mxM = cell({ spectator: 0, x: 3001, y: 2600, color: '#444445', _lmSrvName: 'U3' });
    const mx2 = cell({ spectator: 3, isPlayerCellMulti: true, x: -1500, y: -4000, size: 60, targetSize: 60, color: '#333335', _lmSrvName: 'U3' });
    const mx2M = cell({ spectator: 0, x: 1500, y: 4000, size: 60, targetSize: 60, color: '#444446', _lmSrvName: 'U3' });
    mxM.y = 2000;
    /* unit 4: one own cell mirrored on x of its main copy, one with no main copy anywhere */
    const dx = cell({ spectator: 4, isPlayerCellMulti: true, x: -5000, y: -900, color: '#333336', _lmSrvName: 'U4' });
    const dxM = cell({ spectator: 0, x: 5000, y: -900, color: '#444447', _lmSrvName: 'U4' });
    const lone = cell({ spectator: 4, isPlayerCellMulti: true, x: 200, y: 6000, size: 40, targetSize: 40, color: '#333337', _lmSrvName: 'U4' });
    run([at, atM, mx, mxM, mx2, mx2M, dx, dxM, lone], 1, ctx);
    check('provisional unit: its own cell where the main copy (same name) is: drawn, the main copy hidden behind it', !at.invisible && atM.invisible);
    check('provisional unit: its own cells at the place mirrored on both axes of the main copies: hidden, the main copies drawn',
        mx.invisible && mx2.invisible && !mxM.invisible && !mx2M.invisible);
    check('provisional unit: its own cell mirrored on x: hidden, the main copy drawn; with no main copy anywhere: hidden', dx.invisible && !dxM.invisible && lone.invisible);
    check('the orientation its own cells show is not voted in the frame that found it (no state change in the hide step)', votes.length === 0, votes.join());
    run(LM.cells, 1, ctx);
    check('... the next frame votes it: unit 2 none, unit 3 both axes (its two cells agree); unit 4 x (its other cell, with no main copy, shows nothing)',
        votes.join() === '2:0,3:3,4:1', votes.join());
    /* a second own cell of unit 4 that shows y: the cells disagree, no vote */
    votes.length = 0;
    const dy = cell({ spectator: 4, isPlayerCellMulti: true, x: -2000, y: 3000, size: 70, targetSize: 70, color: '#333338', _lmSrvName: 'U4' });
    const dyM = cell({ spectator: 0, x: -2000, y: -3000, size: 70, targetSize: 70, color: '#444448', _lmSrvName: 'U4' });
    /* unit 2 at the x centre line: the main copy fits its place and the mirrored one, no vote */
    at.x = 2; atM.x = 4;
    run(LM.cells.concat([dy, dyM]), 1, ctx);
    votes.length = 0;
    run(LM.cells, 1, ctx);
    check('own cells that disagree (x and y), or a main copy at two of its places (centre line): no vote', votes.filter((v) => v[0] === '4' || v[0] === '2').length === 0 && !at.invisible, votes.join());
    /* a copy hid behind an own cell (twin match) that the name test does not find: it stays drawn */
    votes.length = 0;
    const tw = cell({ spectator: 2, isPlayerCellMulti: true, x: -6000, y: 5000, color: '#33333a', _lmSrvName: 'U2' });
    const twM = cell({ spectator: 0, x: -5998, y: 5000, color: '#44444a' });
    run([tw, twM], 2, ctx);
    check('provisional unit: an own cell a copy hid behind stays drawn (else neither is drawn)', drawn([tw, twM]) === 1, [tw.invisible, twM.invisible].join());
    delete LM.mapMinX; delete LM.mapMinY; delete LM.mapMaxX; delete LM.mapMaxY;
}
/* 15d. The main copy drawn for a PROVISIONAL unit's hidden own cell (its one mirrored place) is ours
 * for that frame (_lmOwnProxy = the unit's own cell, set again by every hide step, so the drawing and
 * Dying Light do not take our unit for an enemy) and nothing else: not an own cell (isPlayerCell /
 * isPlayerCellMulti, playerCellsMulti unchanged). Once the unit is verified its own cell is drawn,
 * the main copy hides behind it, the mark goes, and the physical cell keeps its key
 * (lmCellIdentity) across that switch of the drawn copy; another cell has its own key. */
{
    const ctx = env(2);
    const LM = ctx.window.legendmod;
    LM.mapMinX = LM.mapMinY = -7071; LM.mapMaxX = LM.mapMaxY = 7071;
    const u = ctx.window.spects[1];
    u._lmFeedOk = () => false; u.transformReady = () => false; u._lmOwnCellVote = () => { };
    const own = adopt(ctx, cell({ spectator: 2, isPlayerCellMulti: true, x: -5000, y: -900, color: '#123123', _lmSrvName: 'U2' }));
    const ownM = cell({ spectator: 0, x: 5000, y: -900, color: '#321321', _lmSrvName: 'U2' });
    const enemy = cell({ spectator: 0, x: 0, y: 3000, color: '#999999', _lmSrvName: 'E' });
    const enemy2 = cell({ spectator: 2, x: 0, y: -3000, color: '#888888', _lmSrvName: 'E2' });
    LM.playerCellsMulti = [own];
    run([own, ownM, enemy, enemy2], 1, ctx);
    check('provisional unit: its own cell hidden, the main copy drawn instead and marked ours for the frame (_lmOwnProxy)',
        own.invisible && !ownM.invisible && ownM._lmOwnProxy === own && !own._lmOwnProxy && !enemy._lmOwnProxy && !enemy2._lmOwnProxy);
    check('...the mark makes it no own cell: not isPlayerCell / isPlayerCellMulti, playerCellsMulti unchanged',
        !ownM.isPlayerCell && !ownM.isPlayerCellMulti && LM.playerCellsMulti.length === 1 && LM.playerCellsMulti[0] === own);
    check('...lmMbOwnUnitCell ("Eaten by", the death particles) counts it as my unit', ctx.lmMbOwnUnitCell(ownM) === true && ctx.lmMbOwnUnitCell(enemy) === false);
    /* the PixiJS ring meshes read this frame's main copies from LM._lmMbProxyCells (_lmPixiMbRings) */
    check('...and listed once in LM._lmMbProxyCells for the multibox ring pass', !!LM._lmMbProxyCells && LM._lmMbProxyCells.length === 1 && LM._lmMbProxyCells[0] === ownM);
    let every = true;
    for (let f = 0; f < 3; f++) { run(LM.cells, 1, ctx); every = every && ownM._lmOwnProxy === own && !ownM.invisible && LM._lmMbProxyCells!.length === 1; }
    check('...marked again in every frame while unverified', every);
    const idM = ctx.lmCellIdentity(ownM), idE = ctx.lmCellIdentity(enemy), idE2 = ctx.lmCellIdentity(enemy2);
    /* verified: its place is right now, its own cell on the main copy */
    u._lmFeedOk = () => true; u.transformReady = () => true;
    own.x = 5002;
    run(LM.cells, 1, ctx);
    check('verified: its own cell drawn, the main copy hidden behind it, the mark gone', !own.invisible && ownM.invisible && ownM._lmMbTwin === own && !ownM._lmOwnProxy && LM._lmMbProxyCells!.length === 0);
    check('...lmCellIdentity: the physical cell keeps its key across that switch of the drawn copy (main copy -> own cell)',
        idM > 0 && ctx.lmCellIdentity(own) === idM && ctx.lmCellIdentity(ownM) === idM, ctx.lmCellIdentity(own) + ' / ' + idM);
    check('...distinct cells keep distinct keys', new Set([idM, idE, idE2]).size === 3 && ctx.lmCellIdentity(enemy) === idE && ctx.lmCellIdentity(enemy2) === idE2);
    /* no connection left: the marks of the last frame go once */
    u._lmFeedOk = () => false; u.transformReady = () => false; own.x = -5000;
    run(LM.cells, 1, ctx);
    const marked = ownM._lmOwnProxy === own;
    const sps = ctx.window.spects.splice(0);
    run(LM.cells, 1, ctx);
    check('...the last connection closed: the mark is cleared (and the ring pass list)', marked && !ownM._lmOwnProxy && LM._lmMbProxyCells!.length === 0);
    ctx.window.spects.push(...sps);
    delete LM.mapMinX; delete LM.mapMinY; delete LM.mapMaxX; delete LM.mapMaxY;
}
/* 15d'. (spec 4.2) The hide step makes a main copy stand for an unverified unit's own cell
 * (_lmOwnProxy) only when the ownership read (_lmMbOwnLive) accepts that own cell: every reader of
 * (_lmOwnProxy || cell) (lmOwnBodyColor, cell-model, the WebGL batch and labels) takes the owner as
 * checked. An own cell of an older socket, of a removed unit or carrying another unit as its owner
 * leaves the main copy an enemy (own body colour null), the own cell still hidden as before. */
{
    const fnSrc = (n: string): string => { const a = src.indexOf('\nfunction ' + n + '('); return a < 0 ? '' : src.slice(a + 1, src.indexOf('\n}\n', a) + 3); };
    const mk = (spoil: ((u: TwinUnit, own: TwinCell, ctx: TwinCtx) => void) | null) => {
        const ctx = env(2);
        const LM = ctx.window.legendmod;
        LM.mapMinX = LM.mapMinY = -7071; LM.mapMaxX = LM.mapMaxY = 7071;
        ctx.defaultmapsettings = { myCustomColor: true }; ctx.ogarcopythelb = { color: '#abcdef' };
        vm.runInContext(fnSrc('lmOwnColorPlaying') + '\n' + fnSrc('lmOwnBodyColor'), ctx);
        const u = ctx.window.spects[1];
        u._lmFeedOk = () => false; u.transformReady = () => false; u._lmOwnCellVote = () => { };
        const own = adopt(ctx, cell({ spectator: 2, isPlayerCellMulti: true, x: -5000, y: -900, color: '#123123', _lmSrvName: 'U2' }));
        const ownM = cell({ spectator: 0, x: 5000, y: -900, color: '#321321', _lmSrvName: 'U2' });
        LM.playerCellsMulti = [own];
        if (spoil) spoil(u, own, ctx);
        run([own, ownM], 1, ctx);
        return { own, ownM, LM, ctx };
    };
    const ok = mk(null);
    check('4.2 valid owner: the main copy stands for the own cell, drawn in the own colour',
        ok.own.invisible && ok.ownM._lmOwnProxy === ok.own && ok.LM._lmMbProxyCells!.length === 1 && ok.ctx.lmOwnBodyColor(ok.ownM) === '#abcdef');
    const bad: Record<string, (u: TwinUnit, own: TwinCell, ctx: TwinCtx) => void> = {
        'an older socket (stale generation)': (u) => { u.connectionGeneration = 2; },
        'a removed unit': (u) => { u._lmRemoved = true; },
        'another unit as its owner (wrong spectator)': (_u, own, ctx) => { own._lmOwner = ctx.window.spects[0]; ctx.window.spects[0]._lmIdSet.add(own.id); }
    };
    for (const k of Object.keys(bad)) {
        const r = mk(bad[k]);
        check('4.2 own cell of ' + k + ': no proxy, the main copy keeps the enemy rules (no own colour, not my unit)',
            r.own.invisible && !r.ownM.invisible && !r.ownM._lmOwnProxy && r.LM._lmMbProxyCells!.length === 0 &&
            r.ctx.lmOwnBodyColor(r.ownM) === null && r.ctx.lmMbOwnUnitCell(r.ownM) === false,
            [r.own.invisible, r.ownM.invisible, !!r.ownM._lmOwnProxy, r.LM._lmMbProxyCells!.length, r.ctx.lmOwnBodyColor(r.ownM)]);
    }
}
/* 15e. lmCellIdentity across a switch of the drawn copy in the hide step: a copy drawn last frame
 * that hides behind another copy now hands its key to it; a copy hidden behind a drawn one takes the
 * drawn one's key; a new cell never gets a key in use. */
{
    const ctx = env(3);
    const a = cell({ spectator: 1, x: 2000, y: 2000, _lmSrvName: 'P' });
    const lone = cell({ spectator: 0, x: -2000, y: 2000, _lmSrvName: 'Q' });
    run([a, lone], 2, ctx);
    const ka = ctx.lmCellIdentity(a), kl = ctx.lmCellIdentity(lone);
    /* the main connection gets the cell too: whichever copy is drawn now has the key */
    const m = cell({ spectator: 0, x: 2003, y: 2000, _lmSrvName: 'P' });
    run([a, lone, m], 1, ctx);
    const d1 = [a, m].filter((c) => !c.invisible);
    check('identity: the cell seen by a second connection: one copy drawn, both copies carry its key', d1.length === 1 &&
        ctx.lmCellIdentity(d1[0]) === ka && m._lmCanonId === ka && a._lmCanonId === ka, d1.length + ' / ' + m._lmCanonId + ' / ' + ka);
    /* the first copy goes (the other one draws it): the key stays */
    a.removed = true;
    run([lone, m], 1, ctx);
    check('identity: ...the first copy gone, the copy drawn now keeps the key; another cell keeps its own', !m.invisible && ctx.lmCellIdentity(m) === ka && ctx.lmCellIdentity(lone) === kl && kl !== ka);
    const fresh = cell({ spectator: 2, x: 0, y: -4000, _lmSrvName: 'R' });
    run([lone, m, fresh], 1, ctx);
    const kf = ctx.lmCellIdentity(fresh);
    check('identity: a new cell gets a new key (never one in use)', kf > 0 && kf !== ka && kf !== kl);
    check('identity: window.lmCellIdentity is the same function', ctx.window.lmCellIdentity === ctx.lmCellIdentity);
}
/* 15b. A multibox unit not verified yet but steered (transformReady: the camera follows it): the
 * cells only it sees are drawn (the player could be eaten by a cell he does not see), they hide
 * nothing and nothing hides behind them; inside the main server view the main copy draws them
 * where the main connection has a copy (also at a mirrored place: the unit's orientation is a
 * guess); one it has no copy of there is drawn (could see is not did see: it was hidden) */
{
    const ctx = env(2);
    const unit = ctx.window.spects[1];
    unit._lmFeedOk = () => false;
    unit.transformReady = () => true;
    const LM = ctx.window.legendmod;
    LM.srvViewMinX = -1000; LM.srvViewMinY = -1000; LM.srvViewMaxX = 1000; LM.srvViewMaxY = 1000;
    const enemy = cell({ spectator: 2, x: 6000, y: 6000, color: '#123456' });
    const virus = cell({ spectator: 2, x: 6500, y: 6000, isVirus: true, color: '#33ff33' });
    /* a verified spectator's cell at the same place as one of the unit's cells */
    const v = cell({ spectator: 1, x: 7000, y: 6000, color: '#222222' });
    const u = cell({ spectator: 2, x: 7002, y: 6000, color: '#333333' });
    const inMain = cell({ spectator: 2, x: 0, y: 0, color: '#444444' });
    /* centre 50 outside the main view, radius 100: the main connection gets it too */
    const nearMain = cell({ spectator: 2, x: 1050, y: 0, color: '#555555' });
    const inMainM = cell({ spectator: 0, x: 3, y: 0, color: '#444445' });
    const nearMainM = cell({ spectator: 0, x: 1053, y: 0, color: '#555556' });
    /* inside the main view, no main copy anywhere near it or its mirrored places */
    const lone = cell({ spectator: 2, x: -500, y: 300, size: 140, targetSize: 140, color: '#666666' });
    /* inside the main view, the main copy at its place mirrored on both axes (map -7071..7071) */
    LM.mapMinX = LM.mapMinY = -7071; LM.mapMaxX = LM.mapMaxY = 7071;
    const mir = cell({ spectator: 2, x: -600, y: 600, size: 60, targetSize: 60, color: '#777777' });
    const mirM = cell({ spectator: 0, x: 600, y: -600, size: 60, targetSize: 60, color: '#777778' });
    run([enemy, virus, v, u, inMain, nearMain, inMainM, nearMainM, lone, mir, mirM], 3, ctx);
    check('unverified unit: its cell inside the main server view with no main copy there is drawn (was hidden)', !lone.invisible);
    check('unverified unit: its cell inside the main server view whose main copy is at its mirrored place is hidden', mir.invisible && !mirM.invisible);
    check('unverified unit: an enemy only it sees is drawn', !enemy.invisible && !virus.invisible);
    check('unverified unit: its cells hide nothing and hide behind nothing', !v.invisible && !v._lmMbTwin && !u.invisible && !u._lmMbTwin);
    check('unverified unit: its cell inside the main server view is left to the main connection', inMain.invisible);
    check('unverified unit: its cell inside the main server view grown by its radius is left to the main connection', nearMain.invisible);
    /* the verified spectator 1 sees x 6800..7200, y 5800..6200 (fresh view) */
    const sp1 = ctx.window.spects[0];
    sp1._lmServerViewDisplay = (o) => { o[0] = 6800; o[1] = 5800; o[2] = 7200; o[3] = 6200; return o; };
    sp1.isSocketOpen = () => true;
    sp1.time = Date.now();
    run(LM.cells, 1, ctx);
    check('unverified unit: its cell inside a verified spectator\'s fresh view is left to that spectator (drawn once)',
        u.invisible && !v.invisible && drawn([u, v]) === 1 && !enemy.invisible && !virus.invisible);
    sp1.time = Date.now() - 2000;
    run(LM.cells, 1, ctx);
    check('unverified unit: a spectator\'s stalled view (2 s old) does not take its cell', !u.invisible && !v.invisible);
    sp1.time = Date.now();
    sp1._lmCoverageOk = () => false;
    run(LM.cells, 1, ctx);
    check('unverified unit: a spectator whose own coverage test says stale does not take its cell', !u.invisible);
    delete sp1._lmServerViewDisplay;
    unit.transformReady = () => false;
    run(LM.cells, 1, ctx);
    check('unit not steered yet: its cells are not drawn', enemy.invisible && virus.invisible && u.invisible);
    delete LM.mapMinX; delete LM.mapMinY; delete LM.mapMaxX; delete LM.mapMaxY;
}

/* 10. Search against a scan of every cell (same rule, nearest + mutual nearest), frame by frame,
 * on seeded crowded scenes with 3 connections, own cells, viruses, ejected mass, hidden and
 * removed cells; and the candidate tests per frame in a crowded bucket. */
{
    let s = 4242;
    const rnd = (): number => { s = (Math.imul(s, 48271) % 2147483647 + 2147483647) % 2147483647; return (s - 1) / 2147483646; };
    const cols = ['#ff0000', '#00ff00', '#0000ff', '#ffff00'];
    function scene(n: number, crowd: number, own: number): TwinCell[] {
        const cs: TwinCell[] = [];
        const add = (o: Partial<TwinCell>): TwinCell => { cs.push(cell(o)); return cs[cs.length - 1]; };
        for (let i = 0; i < n; i++) {
            const x = (rnd() - 0.5) * 3000, y = (rnd() - 0.5) * 2000, z = 20 + rnd() * 250, col = cols[(rnd() * 4) | 0];
            const kind = rnd(), nick = rnd() < 0.5 ? 'n' + ((rnd() * 5) | 0) : '';
            const o = { x, y, size: z, targetSize: z, color: col, targetNick: nick, _lmSrvName: nick, isVirus: kind < 0.1, isEjected: kind > 0.9 };
            const conns = 1 + ((rnd() * 3) | 0);
            for (let k = 0; k < conns; k++) add(Object.assign({}, o, { spectator: k, x: x + (rnd() - 0.5) * 12, y: y + (rnd() - 0.5) * 12, invisible: rnd() < 0.03, removed: rnd() < 0.02 }));
        }
        for (let i = 0; i < crowd; i++) {
            const x = 50 + rnd() * 200, y = 50 + rnd() * 200;
            for (let k = 0; k < 2; k++) add({ spectator: k, x: x + rnd() * 4, y: y + rnd() * 4, size: 38, targetSize: 38, color: '#00ff00', isEjected: true });
        }
        for (let i = 0; i < own; i++) {
            const x = (rnd() - 0.5) * 600, y = (rnd() - 0.5) * 600, z = 40 + rnd() * 80;
            const unit = 1 + ((rnd() * 2) | 0);
            add({ spectator: unit, isPlayerCellMulti: true, x, y, size: z, targetSize: z, color: '#abcdef' });
            add({ spectator: 0, x: x + 3, y: y - 3, size: z, targetSize: z, color: '#abcdef' });
            if (rnd() < 0.5) add({ spectator: unit === 1 ? 2 : 1, x: x - 3, y, size: z, targetSize: z, color: '#abcdef' });
            add({ spectator: 0, isPlayerCell: true, x: -x, y: -y, size: z, targetSize: z, color: '#fedcba' });
            add({ spectator: 1, x: -x + 4, y: -y, size: z, targetSize: z, color: '#fedcba' });
        }
        return cs;
    }
    /* the scan of every cell, with the real match rule */
    function scanAll(ctx: TwinCtx, cells: TwinCell[], c: TwinCell): TwinCell | null {
        const dist = vm.runInContext('_lmMbTwinDist2', ctx) as (a: TwinCell, b: TwinCell, r: number, rev?: boolean, keep?: boolean) => number;
        const rad = vm.runInContext('_lmMbCellRadius', ctx) as (c: TwinCell) => number;
        if (!c || c.removed || c.isFood) return null;
        if (c.spectator > 0 ? c.isPlayerCellMulti : c.isPlayerCell) return null;
        const r = rad(c);
        if (!r) return null;
        const mine = c.spectator > 0 ? c.spectator : 0;
        let best: TwinCell | null = null, bestD = Infinity;
        if (c._refTwin) { const d = dist(c, c._refTwin, r, false, true); if (d >= 0) { best = c._refTwin; bestD = d; } }
        c._refTwin = null;
        if (!best) for (const o of cells) {
            if (o.removed || o.isFood || (o.spectator > 0 ? o.spectator : 0) === mine) continue;
            if (mine === 0 && !(o.spectator > 0 && o.isPlayerCellMulti)) continue;
            const d = dist(c, o, r);
            if (d >= 0 && (d < bestD || (d === bestD && best && o.id < best.id))) { best = o; bestD = d; }
        }
        if (!best) return null;
        let near: TwinCell | null = null, nearD = Infinity;
        for (const o of cells) {
            if (o.removed || o.isFood || (o.spectator > 0 ? o.spectator : 0) !== mine) continue;
            const d = dist(o, best, rad(o), true);
            if (d >= 0 && (d < nearD || (d === nearD && near && o.id < near.id))) { near = o; nearD = d; }
        }
        if (near && near !== c) return null;
        c._refTwin = best;
        return best;
    }
    let frames = 0, diff = 0, found = 0;
    for (const [n, crowd, own] of [[250, 0, 12], [150, 150, 10], [300, 60, 20]] as const) {
        const cells = scene(n, crowd, own);
        const ctx = env(2);
        ctx.window.legendmod.cells = cells;
        const twin = vm.runInContext('lmMultiboxPositionTwin', ctx) as (c: TwinCell) => TwinCell | null;
        /* the frame's hide step fills which connections feed (both are verified here) */
        vm.runInContext('_lmMbFeed[1] = _lmMbFeed[2] = true;', ctx);
        for (let f = 0; f < 3; f++) {
            /* cells move between world updates; the search indexes them once per update */
            for (const c of cells) if (!c.isPlayerCell && !c.isPlayerCellMulti) { c.x += (rnd() - 0.5) * 6; c.y += (rnd() - 0.5) * 6; }
            ctx.window.legendmod.time++;
            /* as the frame: every copy hidden last frame is shown first */
            for (const c of cells) if (c._lmMbPosDup) { c._lmMbPosDup = false; c.invisible = false; }
            for (const c of cells) {
                if (c.invisible || c.isFood) continue;
                const want = scanAll(ctx, cells, c), got = twin(c);
                if (want !== got) diff++;
                if (got) { found++; c._lmMbPosDup = true; c.invisible = true; }
            }
            frames++;
        }
    }
    check('twins identical to a scan of every cell (' + frames + ' frames, ' + found + ' twins)', diff === 0 && found > 100, diff);

    /* candidate tests per frame in a crowded bucket: 300 ejected blobs on 2 connections */
    const cells = scene(0, 300, 0);
    const ctx = run(cells, 3, env(1));
    vm.runInContext('var _lmTests = 0; var _lmD0 = _lmMbTwinTest; _lmMbTwinTest = function (a, b, o, k, r) { _lmTests++; return _lmD0(a, b, o, k, r); };', ctx);
    run(cells, 1, ctx);
    const tests = vm.runInContext('_lmTests', ctx) as number;
    check('crowded bucket, no own cells: main copies test no candidates (' + tests + ' tests for ' + cells.length + ' cells)', tests <= cells.length * 4, tests);

    /* big cells over a sparse world: the search reads the cells in reach column by column */
    const L = env(1);
    const LM = L.window.legendmod;
    for (let i = 0; i < 40; i++) LM.cells.push(cell({ spectator: i % 2, x: -4000 + i * 200, y: (i % 5) * 900, size: 1500, targetSize: 1500, color: '#0' + (10000 + i) }));
    vm.runInContext('var _lmGets = 0; Map.prototype.get = (function (g) { return function (k) { _lmGets++; return g.call(this, k); }; })(Map.prototype.get);', L);
    const twin = vm.runInContext('lmMultiboxPositionTwin', L) as (c: TwinCell) => TwinCell | null;
    vm.runInContext('_lmMbFeed[1] = true;', L);
    LM.time++;
    for (const c of LM.cells) twin(c);
    vm.runInContext('_lmGets = 0', L);
    for (const c of LM.cells) { c._lmMbTwin = null; twin(c); }
    const gets = vm.runInContext('_lmGets', L) as number;
    check('big cells over a sparse world: no bucket-by-bucket probing (' + gets + ' bucket lookups for 40 searches)', gets <= 40 * 17);
}

/* A split reaches the connections one packet apart: connection 1 has the parent split already
 * (size 71, 100 before that packet), connection 2 not yet (100, its packet 25 ms older): drawn
 * once, not as a second bigger cell for a tick. A cell of 71 next to a cell of 100 that changed
 * no size is not matched. */
{
    const a = cell({ spectator: 1, size: 71, targetSize: 71, startSize: 100, updateTime: 1000 });
    const b = cell({ spectator: 2, x: 1003, size: 100, targetSize: 100, startSize: 100, updateTime: 975 });
    run([a, b], 2);
    check('split one packet apart (71 on one connection, 100 on the other): drawn once', drawn([a, b]) === 1, drawn([a, b]));
    const c = cell({ spectator: 1, size: 71, targetSize: 71, startSize: 71, updateTime: 1000 });
    const d = cell({ spectator: 2, x: 1003, size: 100, targetSize: 100, startSize: 100, updateTime: 975 });
    run([c, d], 2);
    check('  a cell of 71 next to one of 100 (no size change): both drawn', drawn([c, d]) === 2, drawn([c, d]));
}
/* 16. 1 to 6 playing clients (the main player and K - 1 units with the sparse numbers 1, 2, 18, 5,
 * 9) with Full Map off / on (tiles 3, 4, 20, 21 with shifted and mirrored transforms), built by
 * lib/mbplayers.js over this hide step and the units' real beforecalculation: own cells seen by
 * every connection, shared enemies, a virus, ejected mass, cells only one unit or only the tiles
 * see, pellets. Then the last unit dies, respawns (a new life), P2 reconnects (a new socket and
 * new raw ids), the last unit is removed, the drawn copy of a shared enemy leaves and the main
 * player dies (onPlayerDeath's switch). After each: no cell drawn twice or not at all, every own
 * cell drawn (its owner's copy), the drawn copy by the rule (own, main, lowest number), own mass
 * of each player = sum r^2 / 100 of its cells, no cell owned twice. Configurations today's code
 * fails go in KNOWN ('KNOWN N>2: what, why, file:line'); none does. Stacked own cells of two
 * players (below) were KNOWN for every configuration but 2 players without Full Map: an
 * observer's copies were paired greedily and one stayed drawn; they hold now (section 17). */
{
    const KNOWN: Record<string, string> = {};
    const t0 = Date.now();
    for (let K = 1; K <= 6; K++) for (const fm of [false, true]) {
        const s = MB.scene({ players: K, fullMap: fm, v4: process.argv[2] });
        MB.populate(s);
        const bad: string[] = [];
        const at = (what: string): void => { const r = s.audit(); if (!r.ok) bad.push(what + ': ' + r.text); };
        s.step(3); at('start');
        const last = s.players[K - 1]!.slot!;
        if (K > 1) {
            s.kill(last); s.step(2); at('P' + last + ' dies');
            s.respawn(last); s.step(2); at('P' + last + ' respawns');
            s.reconnect(2); s.step(2); at('P2 reconnects');
        }
        if (K > 2) { s.remove(last); s.step(2); at('P' + last + ' removed'); }
        const e = s.ents.find((x) => x.kind === 'enemy' && !x.gone && x.copies.size > 2);
        const rep = e && [...e.copies.values()].find((c) => !c.invisible && s.LM.cells.includes(c));
        if (rep) { s.unobserve(e!, rep._lmSrc); s.step(1); at('the drawn copy of a shared enemy leaves'); }
        s.kill(1); s.step(2); at('P1 dies');
        MB.verdict(check, 'K=' + K + ' (' + K + ' playing, Full Map ' + (fm ? 'on' : 'off') + '): every cell drawn once, own cells drawn, own mass counted once, through death / respawn / reconnect / removal',
            !bad.length, bad.join(' / '), KNOWN[K + (fm ? '/fm' : '')]);
    }
    /* the audit's stats check sees a unit's broken numbers (it holds above for every configuration) */
    {
        const s = MB.scene({ players: 3, v4: process.argv[2] });
        MB.populate(s);
        s.step(2);
        const ok0 = s.audit().ok, u = s.player(3)!.unit!;
        u.playerSize = NaN; const r1 = s.audit();
        u.playerSize = 10; u.playerMinMass = -1; const r2 = s.audit();
        u.playerMinMass = (u.playerMaxMass || 0) + 1; const r3 = s.audit();
        check('scene audit: a unit\'s playerMass / Size / Min / Max must be finite, 0 or more, min <= max (NaN, -1, min > max caught)',
            ok0 && !r1.ok && /playerSize NaN/.test(r1.text) && !r2.ok && /playerMinMass -1/.test(r2.text) && !r3.ok && /> max/.test(r3.text), [r1.text, r2.text, r3.text].join(' / '));
    }
    /* Own cells of the last two players stacked (same server name and size, same place), seen by
     * every connection: each drawn once (two cells, not three or four). With two players only the
     * Full Map tiles see both (the main player owns one), from three players on the main socket
     * and the other units do too. */
    for (let K = 2; K <= 6; K++) for (const fm of [false, true]) {
        const s = MB.scene({ players: K, fullMap: fm, v4: process.argv[2] });
        MB.populate(s);
        for (const p of s.players.slice(-2)) s.own(p!.slot!, { x: 5000, y: 0, size: 70, name: 'Same', seenBy: s.allSources() });
        s.step(3);
        const r = s.audit();
        MB.verdict(check, 'K=' + K + ' (Full Map ' + (fm ? 'on' : 'off') + '): own cells of two players stacked, each drawn once', r.ok, r.text);
    }
    /* K = 2: the same cells give the same result in the two-player harness above */
    {
        const s = MB.scene({ players: 2, v4: process.argv[2] });
        MB.populate(s);
        const copies = s.LM.cells.map((c) => Object.assign({}, c, { _ent: null }) as unknown as TwinCell);
        s.step(3);
        /* the unit in focus there is the one in control here too (its view comes first, GP-02) */
        const e2 = env(1);
        e2.window.multiboxPlayerEnabled = s.focus() || null;
        run(copies, 3, e2);
        const diff = s.LM.cells.filter((c, i) => c.invisible !== copies[i].invisible || c.id !== copies[i].id).length;
        check('K=2: the scene gives the two-player harness\'s result on the same ' + copies.length + ' cells', diff === 0 && copies.length === s.LM.cells.length, diff);
    }
    console.log('info 1 to 6 players x Full Map off / on: ' + (Date.now() - t0) + ' ms');
}
/* Two units' own cells with the same name, size, colour and place: two cells (each has its own
 * authoritative owner), never one drawn for the other; the main copies of them hide behind one each */
{
    const a = cell({ spectator: 1, isPlayerCellMulti: true, isPlayerCell: true, color: '#22ccee', _lmSrvName: 'Twin', targetNick: 'Twin' });
    const b = cell({ spectator: 2, isPlayerCellMulti: true, isPlayerCell: true, x: 1001, color: '#22ccee', _lmSrvName: 'Twin', targetNick: 'Twin' });
    run([a, b]);
    check('two units\' own cells alike in every way: both drawn, neither hidden behind the other',
        !a.invisible && !b.invisible && a._lmMbTwin !== b && b._lmMbTwin !== a);
    const a2 = cell({ spectator: 1, isPlayerCellMulti: true, isPlayerCell: true, color: '#22ccee', _lmSrvName: 'Twin' });
    const b2 = cell({ spectator: 2, isPlayerCellMulti: true, isPlayerCell: true, x: 1001, color: '#22ccee', _lmSrvName: 'Twin' });
    const m1 = cell({ spectator: 0, x: 999, color: '#22ccee', _lmSrvName: 'Twin' });
    const m2 = cell({ spectator: 0, x: 1002, color: '#22ccee', _lmSrvName: 'Twin' });
    run([m1, m2, a2, b2]);
    check('...with the main connection seeing both: both own cells drawn, the two main copies hidden',
        !a2.invisible && !b2.invisible && m1.invisible && m2.invisible);
}
/* Kills (LMEvents 'kill', the replay's "k" bookmark): eating my own multibox unit is no kill. On
 * the main connection the victim is the main copy of the unit's cell, which never carries
 * isPlayerCellMulti (the old test): it is known by the unit cell it hides behind or by the unit's
 * copy under lmUnitCellId (lmMbOwnUnitCell). */
{
    const ctx = env(1);
    const has = vm.runInContext('typeof lmMbOwnUnitCell', ctx) === 'function';
    const own = adopt(ctx, cell({ spectator: 1, isPlayerCellMulti: true, isPlayerCell: true, _lmSrvName: 'me' }));
    const mainCopy = cell({ spectator: 0, x: 1004, _lmSrvName: 'me' });
    const enemy = cell({ spectator: 0, x: 3000, _lmSrvName: 'me' });
    const unitEnemy = cell({ spectator: 1, x: 3003, _lmSrvName: 'me' });
    run([mainCopy, own, enemy, unitEnemy], 3, ctx);
    const f = has ? (vm.runInContext('lmMbOwnUnitCell', ctx) as (c: TwinCell, rawId?: number) => boolean | null) : () => null;
    check('kill check: the main copy of my unit\'s cell (hidden behind it) is my unit, not a kill', has && mainCopy._lmMbTwin === own && f(mainCopy, 11) === true);
    check('kill check: the unit\'s own cell is my unit', f(own, 12) === true);
    check('kill check: an enemy with my nick on either connection is a kill', f(enemy, 13) === false && f(unitEnemy, 14) === false);
    /* not hidden (e.g. the unit's connection not verified yet): found by its id on the unit */
    const LM = ctx.window.legendmod;
    const lone = cell({ spectator: 0, x: 5000 });
    const uid = vm.runInContext('lmUnitCellId(777, 1)', ctx) as number;
    LM.indexedCells[uid] = adopt(ctx, cell({ id: uid, spectator: 1, isPlayerCellMulti: true }));
    check('kill check: a main copy not hidden, my unit\'s cell by its id on the unit', f(lone, 777) === true && f(lone, 778) === false);
    /* both kill sites of the eat handler and the death recap's feed ("ate") use it */
    /* up to the Expanding Land eat effects: inline after the kill sites, or (since 8cc91dd2f, ARCH-A10)
     * the _lmWuEatFx method that follows _lmWuEatEvents, which holds them */
    const eatA = src.indexOf("/* LMEvents 'kill'");
    const fxM = eatA < 0 ? null : /\* EXPANDING LAND CINEMATIC EAT EFFECTS|\n\s*_lmWuEatFx\(/.exec(src.slice(eatA));
    const eatB = fxM ? eatA + fxM.index + 1 : -1;
    const eat = eatA > 0 && eatB > eatA ? src.slice(eatA, src.lastIndexOf('/*', eatB)) : '';
    check('kill check: LMEvents kill, the replay "k" bookmark and the death recap feed ask lmMbOwnUnitCell, the dead isPlayerCellMulti test is gone',
        /emit\('kill'/.test(eat) && /_lmRecEv\('k'/.test(eat) && (eat.match(/!lmMbOwnUnitCell\(victimID, victimRawID\)/g) || []).length === 3 && eat.indexOf('!victimID.isPlayerCellMulti') < 0);
}

/* #80 BH: a live profile look is refreshed when a player's profile index OR its skin URL changed
 * (mb-players.js lmMbProfilesNow / lmMbProfileLooksAgain): an import that replaces the profiles under
 * the same indices refreshes exactly the players whose skin changed, through their existing owners */
{
    const fnSrc = (n: string): string => { const a = src.indexOf('\nfunction ' + n + '('); return a < 0 ? '' : src.slice(a + 1, src.indexOf('\n}\n', a) + 3); };
    const names = ['lmMbSlotOf', 'lmMbProfileIdx', 'lmMbProfilesNow', 'lmMbProfileLooksAgain'];
    const ok = names.every((n) => fnSrc(n));
    check('BH: the profile look snapshot functions found', ok);
    if (ok) {
        type Prof = { nick: string; clanTag: string; color: string; skinURL: string };
        type Was = Array<number | undefined> & { skinURLs?: Array<string | undefined> };
        const log: string[] = [];
        const unit = (sl: number) => ({ slotId: sl, player: true, _lmRefreshProfileSkin() { log.push('P' + sl); } });
        const LM = { playerCells: [{ id: 1 }] as unknown[] };
        const app = { selectedProfile: 0, selectedOldProfile: 1, mbSlots: [0, 1, 2] as Array<number | null>, _lmRefreshP1ProfileSkin() { log.push('P1'); } };
        const reg = { slots: [null, null, unit(2), unit(3), null, null, null] as Array<ReturnType<typeof unit> | null> };
        const prof = (i: number, o?: Partial<Prof>): Prof => Object.assign({ nick: 'n' + i, clanTag: '', color: '#00000' + i, skinURL: 'https://s/' + i + '.png' }, o);
        const fresh = (): Prof[] => [0, 1, 2, 3].map((i) => prof(i));
        const c = vm.createContext({ window: { legendmod: LM, application: app }, lmMbPlayers: reg, profiles: fresh() }) as vm.Context & {
            profiles: Prof[]; lmMbProfilesNow(w: Was): Was; lmMbProfileLooksAgain(w: Was): void;
        };
        vm.runInContext('var LM_MB_MAX_PLAYERS = 6;\n' + names.map(fnSrc).join('\n'), c);
        /* one step: snapshot, change, compare; the refreshed players in order */
        const step = (change: () => void, was?: Was): string => {
            log.length = 0;
            const w = was || c.lmMbProfilesNow([]);
            change();
            c.lmMbProfileLooksAgain(w);
            return log.join();
        };
        const reset = (): void => { c.profiles = fresh(); app.mbSlots = [0, 1, 2]; LM.playerCells = [{ id: 1 }]; reg.slots[2] = unit(2); reg.slots[3] = unit(3); reg.slots[4] = null; };
        reset();
        check('BH: profiles replaced under the same indices with new skins: P1, P2 and P3 refreshed',
            step(() => { c.profiles = [0, 1, 2, 3].map((i) => prof(i, { skinURL: 'https://s/new' + i + '.png' })); }) === 'P1,P2,P3');
        for (const sl of [1, 2, 3]) {
            reset();
            check('BH: only P' + sl + '\'s skin changed (same index): only P' + sl + ' refreshed',
                step(() => { const p = fresh(); p[sl - 1] = prof(sl - 1, { skinURL: 'https://s/other.png' }); c.profiles = p; }) === 'P' + sl);
        }
        reset();
        check('BH: the snapshot keeps the URL string: a skin changed in place on the profile object still refreshes',
            step(() => { c.profiles[1].skinURL = 'https://s/inplace.png'; }) === 'P2');
        reset();
        check('BH: equal replacement objects (same skins) refresh nothing', step(() => { c.profiles = fresh(); }) === '');
        reset();
        check('BH: only nick, tag or colour changed: nothing refreshed (the server keeps nick and colour)',
            step(() => { c.profiles = [0, 1, 2, 3].map((i) => prof(i, { nick: 'x' + i, clanTag: 'T', color: '#ffffff' })); }) === '');
        reset();
        c.profiles[3].skinURL = c.profiles[1].skinURL;
        check('BH: another index with the same skin still refreshes (as before)', step(() => { app.mbSlots = [0, 3, 2]; }) === 'P2');
        reset();
        const bare = [undefined, 0, 1, 2] as Was;
        check('BH: an older bare index snapshot (no skinURLs) still compares indices only',
            step(() => { c.profiles = [0, 1, 2, 3].map((i) => prof(i, { skinURL: 'https://s/new' + i + '.png' })); }, bare) === '' &&
            step(() => { app.mbSlots = [0, 3, 2]; }, [undefined, 0, 1, 2] as Was) === 'P2');
        reset();
        check('BH: no live P1 and a removed unit: neither refreshed',
            step(() => { LM.playerCells = []; reg.slots[3] = null; c.profiles = [0, 1, 2, 3].map((i) => prof(i, { skinURL: 'https://s/new' + i + '.png' })); }) === 'P2');
        reset();
        app.mbSlots = [0, 1, 2, 3];
        check('BH: a unit new since the snapshot is not taken as changed (its adoption sets its look)',
            step(() => { reg.slots[4] = unit(4); }) === '');
        reset();
        const w = c.lmMbProfilesNow([]);
        check('BH: the snapshot is still an index array (numeric entries, JSON) with the URLs beside it',
            JSON.stringify(w) === '[null,0,1,2,null,null,null]' && w.length === 7 && !!w.skinURLs && w.skinURLs[2] === 'https://s/1.png' && w.skinURLs[4] === undefined);
    }
}

/* "My custom colour" and the players' glow (multiBoxShadow), the rules both renderers use */
{
    const fnSrc = (n: string): string => { const a = src.indexOf('\nfunction ' + n + '('); return a < 0 ? '' : src.slice(a + 1, src.indexOf('\n}\n', a) + 3); };
    const names = ['lmOwnColorPlaying', 'lmOwnBodyColor', 'lmMbShadowOn', 'lmMbShadowColor', 'lmMbSlotOf', 'lmMbProfileIdx', '_lmMbOwnLive', 'lmMbUnitValid'];
    const ok = names.every((n) => fnSrc(n));
    /* the units, with their own cells as spect.js _lmAdoptOwn leaves them (the glow asks the ownership read) */
    const gU1 = unitOf(1), gU17 = Object.assign(unitOf(17), { slotId: 3 }), gU18 = Object.assign(unitOf(18), { slotId: 2 });
    const gOwn = (u: TwinUnit, o?: Partial<TwinCell>): TwinCell => {
        const c = cell(Object.assign({ spectator: u.number, isPlayerCell: true, isPlayerCellMulti: true, _lmOwner: u, _lmGen: u.connectionGeneration }, o));
        u._lmIdSet.add(c.id);
        return c;
    };
    const LM: { play: boolean; playerCells: TwinCell[]; playerCellsMulti: TwinCell[]; gameMode: string } = { play: true, playerCells: [], playerCellsMulti: [], gameMode: ':ffa' };
    const app = { selectedProfile: 0, selectedOldProfile: 1, mbSlots: [0, 1] };
    /* (the player registry: the two slotted units are in their slots) */
    const c = vm.createContext({
        window: { legendmod: LM, application: app, spects: [gU1, gU17, gU18] },
        lmMbPlayers: { isCurrent: (sp: TwinUnit) => sp === gU17 || sp === gU18 },
        defaultmapsettings: { myCustomColor: true, multiBoxShadow: true },
        ogarcopythelb: { color: '#123456' },
        profiles: [{ nick: 'Me', color: '#aa0000' }, { nick: 'Me2', color: '#00bb00' }, { nick: 'Me3', color: '#0000cc' }]
    }) as vm.Context & Record<string, (...a: unknown[]) => unknown>;
    if (ok) vm.runInContext('var LM_MB_MAX_PLAYERS = 6;\n' + names.map(fnSrc).join('\n'), c);
    const F = (n: string) => (ok ? c[n] : () => undefined);
    const mainCell = cell({ isPlayerCell: true, targetNick: 'Me' });
    const unitCell = gOwn(gU1, { targetNick: 'Me2' });
    const enemyMe = cell({ targetNick: 'Me' }), enemyMe2 = cell({ spectator: 1, targetNick: 'Me2' });
    LM.playerCells = [mainCell]; LM.playerCellsMulti = [unitCell];
    check('own colour: main player and unit cells, not an enemy', F('lmOwnBodyColor')(mainCell) === '#123456' && F('lmOwnBodyColor')(unitCell) === '#123456' && F('lmOwnBodyColor')(enemyMe) === null);
    LM.play = false; LM.playerCells = [];
    check('own colour: main player dead, a unit alive (none selected): still the own colour', F('lmOwnColorPlaying')() === true && F('lmOwnBodyColor')(unitCell) === '#123456');
    LM.playerCellsMulti = [];
    check('own colour: nobody alive: not playing', F('lmOwnColorPlaying')() === false && F('lmOwnBodyColor')(unitCell) === null);
    LM.play = true; LM.playerCells = [mainCell]; LM.playerCellsMulti = [unitCell];
    check('glow: main player in profile 1\'s colour, the unit in its slot\'s', F('lmMbShadowColor')(mainCell) === '#aa0000' && F('lmMbShadowColor')(unitCell) === '#00bb00');
    check('glow: enemies with my nicks do not glow', F('lmMbShadowColor')(enemyMe) === null && F('lmMbShadowColor')(enemyMe2) === null);
    /* slots, not connection numbers: P3 on connection 17 (Full Map tiles took 1-16) glows in P3's
     * profile, P2 on connection 18 in P2's */
    const unit2 = gOwn(gU17), unitP2 = gOwn(gU18);
    app.mbSlots = [0, 1, 2];
    check('glow: a third player in its own slot\'s colour, whatever its connection number',
        F('lmMbShadowColor')(unit2) === '#0000cc' && F('lmMbShadowColor')(unitP2) === '#00bb00', [F('lmMbShadowColor')(unit2), F('lmMbShadowColor')(unitP2)]);
    /* MB-R23 / MB-R35: the glow asks the ring's ownership read: flags of an ownerless copy, a copy of
     * an older socket of the owner or under an id no longer its own glow in no profile's colour (the
     * glow took getActiveSpect(spectator) for an ownerless one); a main copy whose proxy fails it
     * glows as itself (no guessed unit) */
    const glowNo = [Object.assign({}, unit2, { _lmOwner: null }), Object.assign({}, unit2, { _lmGen: 0 }), Object.assign({}, unit2, { id: 1e9 })];
    check('glow: ownerless, old-generation and not-own-id copies do not glow', glowNo.every((x) => F('lmMbShadowColor')(x) === null), glowNo.map((x) => F('lmMbShadowColor')(x)));
    check('glow: a main copy standing for a valid own cell glows as it, one for an old-generation copy does not',
        F('lmMbShadowColor')(cell({ _lmOwnProxy: unit2 })) === '#0000cc' && F('lmMbShadowColor')(cell({ _lmOwnProxy: glowNo[1] })) === null);
    LM.play = false; LM.playerCells = [];
    check('glow: main player dead, the unit still glows', F('lmMbShadowColor')(unitCell) === '#00bb00');
    LM.playerCellsMulti = [];
    check('glow: no unit alive (no multibox): nothing glows', F('lmMbShadowOn')() === false && F('lmMbShadowColor')(mainCell) === null);
    /* the renderers: Cell.draw by ownership, the WebGL gate per glowing cell on screen */
    const gate = srcAst.span('_glMbShadow', '_glChatMap');
    check('glow: Cell.draw has no nick match left, the WebGL batch falls back only for a glowing cell',
        src.indexOf('this.targetNick === profiles[application.selectedOldProfile].nick') < 0 && /lmMbShadowColor\s*\(this\)/.test(src) &&
        /_glMbShadow && lmMbShadowColor\s*\(cell\)/.test(src) && gate.indexOf('MB_SHADOW') < 0);
}

/* "Simplified cell colors" (setting oneColoredSpectator) and "No colors": the body colour rule
 * both renderers use (lmBodyColorOverride). Only other players' cells seen through another
 * connection (a unit's or a Full Map tile's) take the food colour; own and unit cells, viruses,
 * food, ejected mass, teammates and Teams keep theirs. Nothing is written into the cell. */
{
    const fnSrc = (n: string): string => { const a = src.indexOf('\nfunction ' + n + '('); return a < 0 ? '' : src.slice(a + 1, src.indexOf('\n}\n', a) + 3); };
    const ok = !!fnSrc('lmBodyColorOverride');
    const LM = { gameMode: ':ffa' };
    const ms = { oneColoredSpectator: true, noColors: false };
    const win = { legendmod: LM, _lmTeammateNickSet: new Set(['Mate']) };
    const c = vm.createContext({ window: win, defaultmapsettings: ms, defaultSettings: { foodColor: '#5000ff' } }) as vm.Context & {
        lmBodyColorOverride?: (x: TwinCell) => string | null;
    };
    if (ok) vm.runInContext(fnSrc('lmBodyColorOverride'), c);
    const O = (x: TwinCell): string | null | undefined => (ok ? c.lmBodyColorOverride!(x) : undefined);
    const foe = cell({ spectator: 2, targetNick: 'Foe', color: '#ff0000' });
    const tile = cell({ spectator: 17, targetNick: '', color: '#00ff00' });
    const mainFoe = cell({ spectator: 0, targetNick: 'Foe', color: '#ff0000' });
    const unit = cell({ spectator: 2, isPlayerCell: true, isPlayerCellMulti: true, color: '#0000ff' });
    const virus = cell({ spectator: 2, isVirus: true, color: '#33ff33' });
    const food = cell({ spectator: 2, isFood: true, color: '#33ff33' });
    const ejected = cell({ spectator: 2, isEjected: true, color: '#ff0000' });
    const mate = cell({ spectator: 2, targetNick: 'Mate', color: '#ff0000' });
    check('simplified cell colours: another player\'s cell seen by a unit or a Full Map tile in the food colour', ok && O(foe) === '#5000ff' && O(tile) === '#5000ff', [O(foe), O(tile)]);
    check('simplified cell colours: the main connection\'s cells, unit cells, viruses, food, ejected mass and teammates keep their colour',
        O(mainFoe) === null && O(unit) === null && O(virus) === null && O(food) === null && O(ejected) === null && O(mate) === null);
    LM.gameMode = ':teams';
    check('simplified cell colours: Teams keeps the team colours', O(foe) === null);
    LM.gameMode = ':ffa';
    ms.oneColoredSpectator = false;
    check('simplified cell colours off: every cell its own colour again (nothing was written into it)', O(foe) === null && foe.color === '#ff0000');
    ms.noColors = true;
    check('no colors: every player cell grey (own cells too), viruses, food and ejected mass keep theirs',
        O(foe) === '#808080' && O(mainFoe) === '#808080' && O(unit) === '#808080' && O(virus) === null && O(food) === null && O(ejected) === null);
}

/* 17. Three or more connections, and late, new or stalled copies */
{
    /* connections by number: [number, played unit, extra fields] */
    const envOf = (list: Array<[number, boolean, Partial<TwinUnit>?]>): TwinCtx => {
        const ctx = env(1);
        ctx.window.spects = list.map(([number, player, o]) => Object.assign({ number, player }, o) as TwinUnit);
        return ctx;
    };
    const unverified: Partial<TwinUnit> = { _lmFeedOk: () => false, transformReady: () => true };
    /* Own cells of two players of one nick stacked (units 1 and 2: A and B; the main connection and
     * unit 3 see both, each owner the other's): two cells drawn, and no copy takes the colour of
     * the other player's cell (its connection's other pieces of that player were made in it) */
    const twoOwners = (name: string, dx: number, crossIds?: boolean, rev?: boolean): void => {
        const ctx = envOf([[1, true], [2, true], [3, true]]);
        const A = cell({ spectator: 1, isPlayerCellMulti: true, x: 3000, y: 3000, size: 150, targetSize: 150, _lmSrvName: 'mb', color: '#aa0000', _lmRawColor: '#aa0000' });
        const B = cell({ spectator: 2, isPlayerCellMulti: true, x: 3000 + dx, y: 3000, size: 150, targetSize: 150, _lmSrvName: 'mb', color: '#0000aa', _lmRawColor: '#0000aa' });
        if (crossIds) { const t = A.id; A.id = B.id; B.id = t; }
        const mk = (s: number, ofCell: TwinCell, x: number, rc: string): TwinCell =>
            Object.assign(cell({ spectator: s, x, y: 3000, size: 150, targetSize: 150, _lmSrvName: 'mb', color: rc, _lmRawColor: rc, _lmGen: 1 }), { _of: ofCell });
        const obs = [mk(0, A, 3000, '#110000'), mk(0, B, 3000 + dx, '#000011'), mk(3, A, 3000, '#220000'), mk(3, B, 3000 + dx, '#000022'), mk(1, B, 3000 + dx, '#000033'), mk(2, A, 3000, '#330000')];
        const all = rev ? [B, A].concat(obs.slice().reverse()) : [A, B].concat(obs);
        run(all, 3, ctx);
        const vis = [A, B].concat(obs).filter((c) => !c.invisible);
        const leaked = obs.filter((c) => c._lmMbLook && c._lmMbLook === (c._of === A ? B : A).color);
        check('two players\' own cells stacked (' + name + '): drawn twice, the own cells', vis.length === 2 && !A.invisible && !B.invisible, vis.length);
        check('two players\' own cells stacked (' + name + '): no copy takes the other player\'s colour', leaked.length === 0, leaked.length);
    };
    twoOwners('A first', 0);
    twoOwners('B first', 0, false, true);
    twoOwners('B\'s own cell with the lower id', 0, true);
    twoOwners('3 apart, B\'s own cell with the lower id', 3, true);
    twoOwners('6 apart', 6);
    {
        /* the main player's own cell, unit 1's own cell and unit 2 seeing both, all at one place */
        const ctx = envOf([[1, true], [2, true]]);
        const at = (o: Partial<TwinCell>): TwinCell => cell(Object.assign({ x: 3000, y: 3000, size: 150, targetSize: 150, _lmSrvName: 'mb' }, o));
        const l = [at({ spectator: 0, isPlayerCell: true }), at({ spectator: 1, isPlayerCellMulti: true }), at({ spectator: 0 }), at({ spectator: 1 }), at({ spectator: 2 }), at({ spectator: 2 })];
        run(l, 3, ctx);
        check('the main player\'s and a unit\'s own cells stacked, a third unit sees both: drawn twice', drawn(l) === 2 && !l[0].invisible && !l[1].invisible, drawn(l));
    }
    {
        /* unit 3 is not verified yet (steered), its own cell drawn at a wrong place, right on the
         * main copy of verified unit 2's own cell (one nick): that copy hides behind unit 2's cell */
        const ctx = envOf([[1, true], [2, true], [3, true, unverified]]);
        const O3 = cell({ spectator: 3, isPlayerCellMulti: true, x: 1700, y: 1000, size: 90, targetSize: 90, _lmSrvName: 'mb' });
        const O2 = cell({ spectator: 2, isPlayerCellMulti: true, x: 1705, y: 1000, size: 90, targetSize: 90, _lmSrvName: 'mb' });
        const O2m = cell({ spectator: 0, x: 1700, y: 1000, size: 90, targetSize: 90, _lmSrvName: 'mb' });
        run([O3, O2, O2m], 3, ctx);
        check('an unverified unit\'s own cell hides no verified copy that has its own player\'s cell (behind that one)', O2m.invisible && O2m._lmMbTwin === O2 && !O3.invisible && !O2.invisible,
            O2m._lmMbTwin === O3 ? 'behind the unverified own cell' : String(O2m.invisible));
    }
    {
        /* an unverified unit's own cell at its place mirrored on both axes of the main copy (its
         * orientation guessed wrong): the main copy draws it; at its own place the main copy hides
         * behind it as before; with no main copy it is drawn */
        const ctx = envOf([[2, true, unverified]]);
        Object.assign(ctx.window.legendmod, { mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071 });
        const own = cell({ spectator: 2, isPlayerCellMulti: true, x: -1200, y: 800, size: 90, targetSize: 90, _lmSrvName: 'Me' });
        const m = cell({ spectator: 0, x: 1200, y: -800, size: 90, targetSize: 90, _lmSrvName: 'Me' });
        const own2 = cell({ spectator: 2, isPlayerCellMulti: true, x: 4000, y: 4000, size: 50, targetSize: 50, _lmSrvName: 'Me' });
        const own3 = cell({ spectator: 2, isPlayerCellMulti: true, x: 300, y: 300, size: 70, targetSize: 70, _lmSrvName: 'Me' });
        const m3 = cell({ spectator: 0, x: 302, y: 300, size: 70, targetSize: 70, _lmSrvName: 'Me' });
        run([own, m, own2, own3, m3], 3, ctx);
        check('unverified unit, its own cell mirrored from the main copy: not drawn twice (the main copy drawn)', own.invisible && !m.invisible);
        check('  with no main copy: its own cell drawn; at its own place: the main copy hidden behind it', !own2.invisible && !own3.invisible && m3.invisible);
    }
    {
        /* a cell grows by an eat: connection 1 has the new size (328, 256 before), connection 2's
         * newer packet is a tick behind (256): drawn once */
        const a = cell({ spectator: 1, size: 328, targetSize: 328, startSize: 256, updateTime: 1000 });
        const b = cell({ spectator: 2, x: 1003, size: 256, targetSize: 256, startSize: 256, updateTime: 1030 });
        run([a, b], 2);
        check('a cell that grew by an eat on one connection, the other\'s newer packet a tick behind: drawn once', drawn([a, b]) === 1, drawn([a, b]));
    }
    {
        /* a copy with one packet so far (no speed yet) next to a copy moving at 0.45 units/ms, 30
         * apart; two such copies 20 apart: drawn once */
        const a = cell({ spectator: 1, x: 3000, y: 3000, size: 35, targetSize: 35, _lmVX: 0.45, _lmVY: 0 });
        const b = cell({ spectator: 2, x: 3030, y: 3000, size: 35, targetSize: 35, _lmVX: undefined, _lmVY: undefined });
        const c = cell({ spectator: 1, x: 5000, y: 3000, size: 35, targetSize: 35, _lmVX: undefined, _lmVY: undefined });
        const d = cell({ spectator: 2, x: 5020, y: 3000, size: 35, targetSize: 35, _lmVX: undefined, _lmVY: undefined });
        run([a, b, c, d], 2);
        check('a new copy (no speed yet) 30 from a copy moving at 0.45 units/ms: drawn once', drawn([a, b]) === 1, drawn([a, b]));
        check('two new copies 20 apart: drawn once', drawn([c, d]) === 1, drawn([c, d]));
    }
    {
        /* Full Map tiles 3 and 4, unit 5, the main server view -1000..1000 with fresh world
         * updates on agar.io: a tile copy that matches nothing, well inside that view, is late or
         * stale (the main socket has every cell there) */
        const ctx = envOf([[3, false], [4, false], [5, true]]);
        const LM = ctx.window.legendmod;
        Object.assign(LM, { srvViewMinX: -1000, srvViewMinY: -1000, srvViewMaxX: 1000, srvViewMaxY: 1000, integrity: true, _lmLastWorldUpdate: Date.now() });
        const stale = cell({ spectator: 3, x: 0, y: 0, size: 100, targetSize: 100, _lmSrvName: 'Me' });
        const edge = cell({ spectator: 3, x: 950, y: 0, size: 60, targetSize: 60 });
        const unitC = cell({ spectator: 5, x: -300, y: 0, size: 80, targetSize: 80 });
        const m = cell({ spectator: 0, x: 400, y: 400, size: 70, targetSize: 70 });
        const t4 = cell({ spectator: 4, x: 402, y: 400, size: 70, targetSize: 70 });
        const far = cell({ spectator: 4, x: 3000, y: 0, size: 70, targetSize: 70 });
        const l = [stale, edge, unitC, m, t4, far];
        run(l, 2, ctx);
        check('tile copy matching nothing well inside the fresh main view (agar.io): not drawn (a frozen or pre-split own cell was drawn twice)', stale.invisible === true);
        check('  near the main view\'s edge, a played unit\'s copy, outside the view, a copy with its main twin: as before', !edge.invisible && !unitC.invisible && !far.invisible && t4.invisible && t4._lmMbTwin === m && !m.invisible);
        LM._lmLastWorldUpdate = Date.now() - 2000;
        run(l, 1, ctx);
        const oldMain = !stale.invisible;
        LM._lmLastWorldUpdate = Date.now();
        LM.integrity = false;
        run(l, 1, ctx);
        check('  the main socket\'s updates not fresh, or not agar.io: drawn', oldMain && !stale.invisible);
        /* a tile 500 ms behind the fresh main socket: stalled, its cells not drawn; every socket
         * late (the main one 450 ms too, a busy page): drawn */
        LM.integrity = true;
        ctx.window.spects[1]._lmWorldStamp = () => Date.now() - 500;
        LM._lmLastWorldUpdate = Date.now();
        run(l, 1, ctx);
        const stalled = far.invisible === true;
        LM._lmLastWorldUpdate = Date.now() - 450;
        run(l, 1, ctx);
        check('a tile 500 ms behind the fresh main socket: its cells not drawn; with every socket late: drawn', stalled && !far.invisible, stalled + ' / ' + far.invisible);
    }
}

/* 18. The search index kept between world packets (_lmMbGridFor) against a new build in every
 * hide step (the reference: _lmMbGridBuilt cleared before each frame), frame by frame on the same
 * cells: what each copy shows (hidden, twin, colour, look time, proxy, key, place in LM.cells)
 * must be the same. The steps change what the index holds without a world packet (a stall and its
 * end, a tile verified, an own cell adopted, Rotate Map, a tile's offset corrected, a cell listed
 * under another connection,
 * removed, taken out, made, LM.cells sorted again), its age (at and after the limit, the clock
 * going back, two frames at one time with a packet between them, a jump) and the speeds (moving
 * copies across buckets, copies at the exact tolerance, equal matches, a speed no cell has). */
{
    const T0 = 100000, specs: TwinCell[] = [];
    const mk = (o: Partial<TwinCell>): number => { const c = cell(Object.assign({ updateTime: T0 }, o)); c.targetX = c.x; c.targetY = c.y; specs.push(c); return specs.length - 1; };
    /* moving copies on the main connection, unit 1 and tiles 2, 3 starting a unit before bucket
     * edges (up to 0.6 units/ms: 60 at the age limit, within LM_MB_GRID_MAX_DRIFT), two of them
     * drifting apart */
    for (let k = 0; k < 6; k++) {
        const x = -2500 + 640 * k - 1, y = 1279 - 128 * k, vx = [0.3, -0.25, 0.2, 0, 0.15, -0.3][k], vy = [0.25, 0.1, -0.2, 0.3, -0.35, 0][k], r = 40 + 25 * k;
        mk({ spectator: 0, x, y, size: r, targetSize: r, _lmVX: vx, _lmVY: vy, _lmSrvName: 'p' + k });
        mk({ spectator: 1 + (k % 3), x: x + 3, y: y - 2, size: r, targetSize: r, _lmVX: vx + (k === 2 ? 0.2 : 0), _lmVY: vy, _lmSrvName: 'p' + k });
        mk({ spectator: 2 + (k % 2), x: x - 2, y: y + 4, size: r, targetSize: r, _lmVX: vx, _lmVY: vy + (k === 4 ? -0.1 : 0), _lmSrvName: 'p' + k });
    }
    /* copies exactly at the tolerance (radius 100, standing: 12) */
    mk({ spectator: 0, x: 640, y: -640, _lmSrvName: 'edge' }); mk({ spectator: 3, x: 652, y: -640, _lmSrvName: 'edge' });
    /* Y (unit 1) with X1 (tile 3) behind it; X2 (tile 3, nearer to Y) comes with a packet at the time of the frame before */
    mk({ spectator: 1, x: 2000, y: 2000 }); mk({ spectator: 3, x: 2006, y: 2000 });
    const X2 = mk({ spectator: 3, x: 2002, y: 2000, _later: true });
    /* equal matches (distance and id): Q (tile 3) between two main cells of one bucket */
    mk({ spectator: 3, x: 5000, y: 5000 });
    const M1 = mk({ spectator: 0, x: 4997, y: 5000, id: 777777 }), M2 = mk({ spectator: 0, x: 5003, y: 5000, id: 777777 });
    /* unit 4 placed, not verified: its own cell mirrored from two main copies of one bucket (one is its proxy), a draw-only cell */
    mk({ spectator: 4, isPlayerCellMulti: true, x: -1200, y: 800, size: 90, targetSize: 90, _lmSrvName: 'Me' });
    const M3 = mk({ spectator: 0, x: 1200, y: -800, size: 90, targetSize: 90, _lmSrvName: 'Me' }), M4 = mk({ spectator: 0, x: 1203, y: -800, size: 90, targetSize: 90, _lmSrvName: 'Me' });
    mk({ spectator: 4, x: 500, y: 500, size: 60, targetSize: 60 }); mk({ spectator: 0, x: 502, y: 500, size: 60, targetSize: 60 });
    /* tile 5 not verified yet; tile 2 stalls; unit 1's cell adopted as its own */
    mk({ spectator: 5, x: -2000, y: -2000 }); mk({ spectator: 0, x: -2003, y: -2000 });
    mk({ spectator: 2, x: 3000, y: -3000 }); mk({ spectator: 0, x: 3004, y: -3000 });
    const O1 = mk({ spectator: 1, x: -4000, y: 3000, size: 70, targetSize: 70, _lmSrvName: 'u1' }); mk({ spectator: 0, x: -4003, y: 3000, size: 70, targetSize: 70, _lmSrvName: 'u1' });
    /* R1 and Z (tile 3) at a main cell, R1 the nearer; R1 is then listed under tile 2 (same packet
     * data: an object used again without the reset), removed and taken out; N comes */
    mk({ spectator: 0, x: 0, y: -5000 });
    const R1 = mk({ spectator: 3, x: 2, y: -5000 }), N = (mk({ spectator: 3, x: 7, y: -5000 }), mk({ spectator: 2, x: 1, y: -5001, _later: true }));
    /* tile 2's offset corrected (+60 after the flip, its speeds kept): its copy comes onto tile 3's */
    mk({ spectator: 3, x: -5000, y: 5500 }); mk({ spectator: 2, x: -4940, y: 5500 });
    /* V (tile 3, its packet 150 ms old) turns without a packet (a reprojection about its place) onto P (unit 1), nearer than V2 */
    mk({ spectator: 1, x: -104, y: 6500 }); mk({ spectator: 3, x: -96, y: 6500 });
    const V = mk({ spectator: 3, x: -45, y: 6500, _lmVX: 0.3, updateTime: T0 - 150 });
    const fast = mk({ spectator: 2, x: -6000, y: -6000, size: 30, targetSize: 30 });
    interface ReplayWorld {
        ctx: TwinCtx;
        LM: TwinLm;
        fresh: boolean;
        stall: boolean;
        feed5: boolean;
        log: string[];
        most?: number;
        all: TwinCell[];
        c: (i: number) => TwinCell;
    }
    const world = (fresh: boolean): ReplayWorld => {
        const ctx = env(1), LM = ctx.window.legendmod;
        const w: ReplayWorld = { ctx, LM, fresh, stall: false, feed5: false, log: [], all: [], c: (i: number) => w.all[i] };
        ctx.window.spects = [
            { number: 1, player: true },
            { number: 2, player: false, _lmWorldStamp: () => Date.now() - (w.stall ? 1500 : 0) },
            { number: 3, player: false },
            { number: 4, player: true, _lmFeedOk: () => false, transformReady: () => true },
            { number: 5, player: false, _lmFeedOk: () => w.feed5 }
        ] as unknown as TwinUnit[];
        Object.assign(LM, { mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071, srvViewMinX: -3000, srvViewMinY: -3000, srvViewMaxX: 3000, srvViewMaxY: 3000 });
        w.all = specs.map((s) => Object.assign({}, s));
        LM.cells = w.all.filter((c) => !c._later);
        for (const c of w.all) LM.indexedCells[c.id] = c;
        return w;
    };
    const A = world(false), B = world(true);
    const snap = (w: ReplayWorld): string[] => w.all.map((c) => [c.invisible ? 1 : 0, c._lmMbPosDup ? 1 : 0, w.all.indexOf(c._lmMbTwin!), c.color, c._lmMbAmb ? 1 : 0, c._lmMbLookT || 0,
        w.all.indexOf(c._lmOwnProxy!), c._lmCanonId || 0, w.LM.cells.indexOf(c)].join(':'));
    const frame = (w: ReplayWorld, t: number): void => {
        const id0 = vm.runInContext('_lmMbGridId', w.ctx) as number;
        w.LM.time = T0 + t;
        if (w.fresh) vm.runInContext('_lmMbGridBuilt = false', w.ctx);
        w.ctx._frame();
        /* b: built in this hide step, k: kept (searched with its drift) */
        w.log.push((vm.runInContext('_lmMbGridId', w.ctx) as number) !== id0 ? 'b' : vm.runInContext('_lmMbBuildT === window.legendmod.time && _lmMbStale', w.ctx) ? 'k' : '-');
        /* builds in this hide step (each one a new _lmMbGridId): never more than one, whatever
         * searches it (twins, draw-only and unverified own cells) */
        w.most = Math.max(w.most || 0, (vm.runInContext('_lmMbGridId', w.ctx) as number) - id0);
    };
    const packet = (w: ReplayWorld): unknown => vm.runInContext('lmMbWorldPacket()', w.ctx);
    const swap = (w: ReplayWorld, i: number, j: number): void => { const l = w.LM.cells, a = l.indexOf(w.c(i)), b = l.indexOf(w.c(j)); l[a] = w.c(j); l[b] = w.c(i); };
    const flip = (w: ReplayWorld): void => { for (const c of w.all) { c.x = -c.x; c.targetX = -c.targetX!; if (c._lmVX) c._lmVX = -c._lmVX; } };
    /* [time (ms after T0), what changes before the frame] */
    type StepEntry = readonly [number] | readonly [number, (w: ReplayWorld) => void];
    const steps: StepEntry[] = [[0], [16], [32], [48, (w) => swap(w, M1, M2)], [64], [100], [101], [99], [99, (w) => { packet(w); w.LM.cells.push(w.c(X2)); }],
        [99, (w) => { swap(w, M1, M2); swap(w, M3, M4); }], [115, (w) => { w.stall = true; }], [131, (w) => { w.c(V)._lmVX = -0.3; }], [147, (w) => { w.stall = false; }],
        [163, (w) => { w.feed5 = true; }], [179, (w) => { w.c(O1).isPlayerCellMulti = w.c(O1).isPlayerCell = true; }], [195, flip],
        [203, (w) => { for (const c of w.all) if (c.spectator === 2) { c.x += 60; c.targetX! += 60; } }],
        [211, (w) => { w.c(R1).spectator = 2; }], [227, (w) => { w.c(R1).removed = true; }],
        [243, (w) => { w.LM.cells.splice(w.LM.cells.indexOf(w.c(R1)), 1); w.LM.cells.push(w.c(N)); }],
        [259, (w) => { packet(w); for (const c of w.all) if (c._lmVX || c._lmVY) { c.targetX! += (c._lmVX || 0) * 259; c.targetY! += (c._lmVY || 0) * 259; c.updateTime = T0 + 259; } }],
        [275], [291], [307, (w) => swap(w, M3, M4)], [323], [339], [355, (w) => { packet(w); w.c(fast)._lmVX = 300; }], [371], [387], [5387], [5403]];
    let bad: string | null = null;
    steps.forEach(([t, fn], s) => {
        for (const w of [A, B]) { if (fn) fn(w); frame(w, t); }
        const a = snap(A), b = snap(B);
        if (!bad && a.join() !== b.join()) bad = 'step ' + s + ' t=' + t + ': ' + a.map((x, i) => (x === b[i] ? '' : 'cell ' + i + ' kept ' + x + ' new ' + b[i])).filter(Boolean).join(' | ');
    });
    const at = (t: number): string => A.log[steps.findIndex((s) => s[0] === t)];
    check('kept search index: every frame the result of a new build in every hide step (' + steps.length + ' frames)', !bad, bad);
    check('search index: built at most once per hide step (not per cell or per connection)', A.most === 1 && B.most === 1, A.most + ' / ' + B.most);
    check('kept search index: kept between packets up to its age limit (also with the clock going back), the reference never',
        A.log.filter((x) => x === 'k').length >= 8 && at(100) === 'k' && at(101) === 'b' && A.log[7] === 'k' && B.log.every((x) => x === 'b'), A.log.join(''));
    check('kept search index: a packet between two frames at one time, an own cell adopted, a cell listed under another connection: built again',
        A.log[8] === 'b' && at(179) === 'b' && at(211) === 'b', A.log.join(''));
    /* world packets that only move cells (every packet: with Full Map about 8 per frame, so it was
     * built every frame): kept, its drift measured cell by cell */
    check('kept search index: kept across a world packet that only moves cells', at(259) === 'k', A.log.join(''));
    /* a speed far beyond any cell's (300 units/ms: a raw id taken by a cell elsewhere) moves a
     * cell's matching position past the bound, or a clock jump: built again, not searched
     * thousands of buckets wide; the frames after it, that cell held at its 200 ms limit, kept */
    check('kept search index: built again while its drift would pass LM_MB_GRID_MAX_DRIFT, and after a clock jump',
        at(355) === 'b' && at(371) === 'k' && at(5387) === 'b', A.log.join(''));
}

/* 19. Which copy is drawn (handoff 2026-11-30 GP-01 / 02 / 07 / 10 / 03): the identity matching stays
 * as it is, the drawn copy of a matched cell is chosen by source quality. A source whose world
 * updates are decisively behind the freshest source's (more than LM_SRC_STALE_MS) draws a cell only
 * where no fresh copy does (a stale main copy hid the fresh tile copy behind it, or stayed drawn
 * frozen next to it); every socket late at once (a busy page) changes nothing. The controlled unit's
 * fresh view comes before the main connection's and the copies drawn last frame (a lower-numbered
 * tile's copy drawn first stayed). A switch of the drawn copy keeps the drawn trajectory. */
{
    const now = (): number => Date.now();
    const envOf = (list: Array<[number, boolean, Partial<TwinUnit>?]>): TwinCtx => {
        const ctx = env(1);
        ctx.window.spects = list.map(([number, player, o]) => Object.assign({ number, player }, o) as TwinUnit);
        return ctx;
    };
    /* a tile or unit with a world update `lag` ms ago and a fresh server view -5000..5000 */
    const live = (lag: number, o?: Partial<TwinUnit>): Partial<TwinUnit> => Object.assign({
        _lmWorldStamp: () => now() - (lag || 0), _lmCoverageOk: () => true,
        _lmServerViewDisplay: (out: number[]) => { out[0] = out[1] = -5000; out[2] = out[3] = 5000; return out; }
    }, o);
    const go = (ctx: TwinCtx, cells: TwinCell[], frames?: number): TwinCtx => { ctx.window.spects.forEach((sp) => { sp.time = now(); }); return run(cells, frames, ctx); };
    {
        /* GP-01: the main socket 2 s behind tile 3 */
        const ctx = envOf([[3, false, live(0)]]), LM = ctx.window.legendmod;
        LM._lmLastWorldUpdate = now() - 2000;
        const m = cell({ spectator: 0, _lmSrvName: 'E' }), t = cell({ spectator: 3, x: 1004, _lmSrvName: 'E' });
        /* a moving cell: the main copy frozen where it was, the tile's copy where it is now */
        const mf = cell({ spectator: 0, x: 2000, y: 0, _lmSrvName: 'F' }), tf = cell({ spectator: 3, x: 2600, y: 0, _lmSrvName: 'F' });
        /* a main copy near the tile view's edge: no fresh view says it is gone */
        const me = cell({ spectator: 0, x: 4950, y: 0, size: 40, targetSize: 40 });
        const own = cell({ spectator: 0, isPlayerCell: true, x: -2000, y: 0 }), ownT = cell({ spectator: 3, x: -1996, y: 0 });
        const all = [m, t, mf, tf, me, own, ownT];
        go(ctx, all, 3);
        check('GP-01 main socket 2 s behind a fresh tile: the tile\'s copy drawn, the stale main copy hidden behind it', !t.invisible && m.invisible && m._lmMbTwin === t,
            [m.invisible, t.invisible]);
        check('GP-01  a stale main copy matching nothing well inside the fresh tile view: not drawn; near its edge, P1\'s own cell: drawn',
            mf.invisible && !tf.invisible && !me.invisible && !own.invisible && ownT.invisible, [mf.invisible, tf.invisible, me.invisible, own.invisible, ownT.invisible]);
        LM._lmLastWorldUpdate = now();
        go(ctx, all, 2);
        check('GP-01  the main socket fresh again: the main copy drawn first', !m.invisible && t.invisible && !mf.invisible);
        LM._lmLastWorldUpdate = now() - 450;
        ctx.window.spects[0]._lmWorldStamp = () => now() - 450;
        go(ctx, all, 2);
        check('GP-07 every socket 450 ms late at once: nothing behind, the main copy drawn, nothing hidden for it', !m.invisible && t.invisible && !mf.invisible && !tf.invisible);
    }
    {
        /* GP-02: tile 1 and unit 2 (alive) see a cell; tile 1 drew it first */
        const mk = (ctl: number | null, lag: number) => {
            const ctx = envOf([[1, false, live(0)], [2, true, live(lag, { active: true })]]), LM = ctx.window.legendmod;
            LM._lmLastWorldUpdate = now();
            ctx.window.multiboxPlayerEnabled = ctl;
            const t = cell({ spectator: 1, x: 3000, _lmSrvName: 'G' });
            go(ctx, [t], 2);
            const u = cell({ spectator: 2, x: 3004, _lmSrvName: 'G' });
            const m = cell({ spectator: 0, x: -3000, _lmSrvName: 'H' }), um = cell({ spectator: 2, x: -2996, _lmSrvName: 'H' });
            const p1 = cell({ spectator: 0, isPlayerCell: true, x: 0, y: 2000 }), up = cell({ spectator: 2, x: 4, y: 2000 });
            go(ctx, [t, u, m, um, p1, up], 3);
            return { t, u, m, um, p1, up };
        };
        let r = mk(2, 0);
        check('GP-02 unit 2 controlled: its copies drawn (not tile 1\'s drawn first, not the main copy)', !r.u.invisible && r.t.invisible && !r.um.invisible && r.m.invisible,
            [r.t.invisible, r.u.invisible, r.m.invisible, r.um.invisible]);
        check('GP-02  P1\'s own cell stays drawn (the controlled unit\'s copy of it hidden)', !r.p1.invisible && r.up.invisible);
        r = mk(null, 0);
        check('GP-02  P1 controlled: the copy drawn first stays, the main copy first, as before', !r.t.invisible && r.u.invisible && !r.m.invisible && r.um.invisible);
        r = mk(2, 600);
        check('GP-07  unit 2 controlled, its updates 600 ms behind the main socket\'s: no priority, as before', !r.t.invisible && r.u.invisible && !r.m.invisible && r.um.invisible);
        /* hysteresis of _lmMbSrcQ.low: unit 2 (controlled) hovering at LM_SRC_STALE_MS (420 / 380 ms
         * by turns) is behind from its first 420 and stays so until its lag is clearly under the
         * bound: the drawn copy does not switch between tile 1 and unit 2 every frame */
        const ctx = envOf([[1, false, live(0)], [2, true, live(0, { active: true })]]), LM = ctx.window.legendmod, u2 = ctx.window.spects[1];
        ctx.window.multiboxPlayerEnabled = 2;
        const t = cell({ spectator: 1, x: 3000, _lmSrvName: 'G' }), u = cell({ spectator: 2, x: 3004, _lmSrvName: 'G' });
        LM.cells = [t, u];
        const step = (lag: number): string => {
            u2._lmWorldStamp = () => now() - lag;
            LM._lmLastWorldUpdate = now();
            ctx.window.spects.forEach((sp) => { sp.time = now(); });
            LM.time++;
            ctx._frame();
            return !u.invisible && t.invisible ? 'u' : !t.invisible && u.invisible ? 't' : '?';
        };
        const seq = [0, 0, 0, 420, 380, 420, 380, 420, 380, 420, 380, 420, 380].map(step).join('');
        const flips = seq.split('').filter((ch, i, arr) => i > 0 && ch !== arr[i - 1]).length;
        check('GP-07  unit 2 hovering at the bound (420 / 380 ms by turns): behind from its first 420, the drawn copy switches once, not every frame (' + seq + ')',
            seq.slice(0, 3) === 'uuu' && seq.slice(3) === 'tttttttttt' && flips === 1, seq);
        const back = [250, 250].map(step).join(''), far = [600].map(step).join('') + [0].map(step).join('') + [600].map(step).join('');
        check('GP-07  clearly fresh again (250 ms): in step, its copy drawn; clearly behind (600 ms) / fresh (0) as before (' + back + ' ' + far + ')',
            back === 'uu' && far === 'tut', back + ' ' + far);
    }
    {
        /* GP-03: a cell moving at 0.5 units/ms seen by tile 1 (its packets 20 ms old on arrival) and
         * unit 2 (80 ms old: its copy 30 units behind), a packet every 40 ms, each copy interpolated as
         * moveCell does (from where it is drawn to the packet's place over 120 ms), a frame every
         * 16 ms; unit 2 takes the control at 400 ms. nat: unit 2's copy as it moves by itself;
         * plain: the same without the trajectory kept (the control: the jump the check must see). */
        const trace = (switchAt: number, plain?: boolean) => {
            const ctx = envOf([[1, false, live(0)], [2, true, live(0, { active: true })]]), LM = ctx.window.legendmod;
            LM._lmLastWorldUpdate = now();
            if (plain) vm.runInContext('lmMbHandoff = function () {};', ctx);
            const a = cell({ spectator: 1, y: 0, _lmSrvName: 'V', _lmVX: 0.5 }), b = cell({ spectator: 2, y: 0, _lmSrvName: 'V', _lmVX: 0.5 });
            const nat: { x?: number | undefined; y?: number | undefined; startX?: number | undefined; startY?: number | undefined; targetX?: number | undefined; targetY?: number | undefined; updateTime?: number | undefined } = {};
            const pk = (c: typeof nat, t: number, age: number): void => { c.startX = c.x; c.startY = c.y; c.targetX = 0.5 * (t - age); c.targetY = 0; c.updateTime = t; };
            const mv = (c: typeof nat, t: number): void => { const d = Math.max(0, Math.min(1, (t - c.updateTime!) / 120)); c.x = c.startX! + (c.targetX! - c.startX!) * d; c.y = c.startY! + (c.targetY! - c.startY!) * d; };
            for (const c of [a, b, nat]) { c.x = c.startX = c.targetX = c.y = c.startY = c.targetY = 0; c.updateTime = 0; }
            LM.cells = [a, b];
            const out: { shown: number[]; by: Array<TwinCell | null>; nat: number[]; b?: TwinCell } = { shown: [], by: [], nat: [] };
            for (let t = 16; t <= 1200; t += 16) {
                if (t % 40 < 16) { pk(a, t, 20); pk(b, t, 80); pk(nat, t, 80); }
                mv(a, t); mv(b, t); mv(nat, t);
                ctx.window.multiboxPlayerEnabled = switchAt && t >= switchAt ? 2 : null;
                ctx.window.spects.forEach((sp) => { sp.time = now(); });
                LM.time = t;
                ctx._frame();
                const d = [a, b].filter((c) => !c.invisible);
                out.shown.push(d.length === 1 ? d[0].x : NaN);
                out.by.push(d.length === 1 ? d[0] : null);
                out.nat.push(nat.x!);
            }
            out.b = b;
            return out;
        };
        const ref = trace(0), sw = trace(400), plain = trace(400, true);
        /* the step of the drawn position in a frame off the steady motion (8 units a frame; a frame
         * with a packet does not move: moveCell starts there), after the first 10 frames */
        const jumpOf = (s: number[], from: number): number => { let j = 0; for (let i = Math.max(10, from); i < s.length; i++) j = Math.max(j, Math.abs(s[i] - s[i - 1] - 8)); return j; };
        const at = 400 / 16 - 1, base = jumpOf(ref.shown, 1), jump = jumpOf(sw.shown, at), jump0 = jumpOf(plain.shown, at);
        /* the gap to unit 2's own trajectory: at the switch, never more after it, and when it stays
         * under 5 and under 1 unit */
        const gap = (i: number): number => Math.abs(sw.shown[i] - sw.nat[i]), g0 = Math.abs(sw.shown[at - 1] - sw.nat[at - 1]);
        let grows = false, t5 = -1, t1 = -1;
        for (let i = at; i < sw.shown.length; i++) if (gap(i) > g0 + 1e-9) grows = true;
        for (let i = sw.shown.length - 1; i >= at; i--) { if (t1 < 0 && gap(i) >= 1) t1 = (i + 1 - at) * 16; if (t5 < 0 && gap(i) >= 5) t5 = (i + 1 - at) * 16; }
        check('GP-03 the drawn copy switches (tile 1 to the controlled unit 2, ' + g0.toFixed(1) + ' units apart): drawn once every frame, no jump (largest step off the motion ' +
            jump.toFixed(1) + ', ' + base.toFixed(1) + ' without a switch, ' + jump0.toFixed(1) + ' with the switch drawn as it was), on the unit\'s own trajectory within 5 units ' +
            t5 + ' ms and 1 unit ' + t1 + ' ms after, never farther from it',
        sw.shown.every(Number.isFinite) && sw.by[sw.by.length - 1] === sw.b && plain.by[plain.by.length - 1] === plain.b && jump <= base + 2 && jump0 > base + 15 &&
            !grows && t5 >= 0 && t5 <= 400 && t1 >= 0 && t1 <= 800, [jump.toFixed(1), base.toFixed(1), jump0.toFixed(1), grows, t5, t1]);
    }
    {
        /* GQ-R03 / R04 (re-audit 2026-11-30): the drawn copy switches (tile 1 to the controlled unit 2)
         * at 400 ms while unit 2's copy is `age` ms past its last packet (moveCell's interpolation of
         * 120 ms: done from 120 on) and 20 apart in place and drawn size (one cell, radius 200 on both:
         * tile 1's copy still shrinking from 240, unit 2's done; its place 20 off). Each copy as moveCell
         * draws it (size from startSize, "Suck animation" off). Then (move) the next packets at 448 ms
         * move the cell 30 on: the drawn cell reaches unit 2's packet place when moveCell would (the
         * easing does not slow a real move). plain: the switch drawn as it was (the control). */
        const late = (age: number, plain?: boolean, move?: boolean) => {
            const ctx = envOf([[1, false, live(0)], [2, true, live(0, { active: true })]]), LM = ctx.window.legendmod;
            LM._lmLastWorldUpdate = now();
            if (plain) vm.runInContext('lmMbHandoff = function () {};', ctx);
            const a = cell({ spectator: 1, x: 3000, y: 0, startX: 3000, startY: 0, targetX: 3000, targetY: 0, size: 240, startSize: 240, targetSize: 200, updateTime: 340, _lmSrvName: 'R' });
            const b = cell({ spectator: 2, x: 3020, y: 0, startX: 3020, startY: 0, targetX: 3020, targetY: 0, size: 200, startSize: 200, targetSize: 200, updateTime: 400 - age, _lmSrvName: 'R' });
            const nat: { x: number; startX: number; targetX: number; size: number; startSize: number; targetSize: number; updateTime: number } = {
                x: 3020, startX: 3020, targetX: 3020, size: 200, startSize: 200, targetSize: 200, updateTime: b.updateTime!
            };
            const mv = (c: typeof nat, t: number): void => { const d = Math.max(0, Math.min(1, (t - c.updateTime) / 120)); c.x = c.startX + (c.targetX - c.startX) * d; c.size = c.startSize + (c.targetSize - c.startSize) * d; };
            LM.cells = [a, b];
            const out: { x: number[]; s: number[]; nx: number[]; ns: number[]; by: Array<TwinCell | null>; b?: TwinCell } = { x: [], s: [], nx: [], ns: [], by: [] };
            for (let t = 352; t <= 800; t += 16) {
                if (move && t === 448) for (const c of [a as typeof nat, b as typeof nat, nat]) { c.startX = c.x; c.startSize = c.size; c.targetX += 30; c.updateTime = t; }
                mv(a as typeof nat, t); mv(b as typeof nat, t); mv(nat, t);
                ctx.window.multiboxPlayerEnabled = t >= 400 ? 2 : null;
                ctx.window.spects.forEach((sp) => { sp.time = now(); });
                LM.time = t;
                ctx._frame();
                const d = [a, b].filter((c) => !c.invisible);
                out.x.push(d.length === 1 ? d[0].x : NaN); out.s.push(d.length === 1 ? d[0].size : NaN); out.by.push(d.length === 1 ? d[0] : null);
                out.nx.push(nat.x); out.ns.push(nat.size);
            }
            out.b = b;
            return out;
        };
        /* the largest step a frame of the drawn place and size from the switch frame on (unit 2's own
         * copy stands: every step is the switch's), the frame from which it is on unit 2's own copy */
        const at = (400 - 352) / 16;
        const big = (s: number[]): number => { let j = 0; for (let i = at; i < s.length; i++) j = Math.max(j, Math.abs(s[i] - s[i - 1])); return j; };
        const onAt = (r: { x: number[]; s: number[]; nx: number[]; ns: number[] }): number => {
            for (let i = r.x.length - 1; i >= at; i--) if (Math.abs(r.x[i] - r.nx[i]) > 1e-6 || Math.abs(r.s[i] - r.ns[i]) > 1e-6) return (i + 1 - at) * 16;
            return 0;
        };
        const rows = [40, 89, 90, 120, 500].map((age) => { const r = late(age), p = late(age, true); return { age, r, p, x: big(r.x), s: big(r.s), x0: big(p.x), s0: big(p.s), on: onAt(r) }; });
        const txt = rows.map((w) => w.age + ' ms: step ' + w.x.toFixed(1) + ' / size ' + w.s.toFixed(1) + ' (as drawn before ' + w.x0.toFixed(1) + ' / ' + w.s0.toFixed(1) + '), on its copy ' + w.on + ' ms').join('; ');
        /* tile 1's copy shrinks 40 in 120 ms: 5.3 a frame; the gap of 20 eased out over at least 60 ms */
        check('GQ-R03/R04 the drawn copy switches to a copy 20 apart in place and size, its last packet 40 to 500 ms old: drawn once every frame, no step over 5.4 in place or size, on that copy\'s own within 80 ms (' + txt + ')',
            rows.every((w) => w.r.x.slice(at).every(Number.isFinite) && w.r.by[w.r.by.length - 1] === w.r.b && w.x <= 5.4 && w.s <= 5.4 && w.on > 0 && w.on <= 80) &&
            rows.every((w) => w.s0 >= 19.9 && w.x0 >= 19.9), txt);
        const mvR = late(500, false, true), mvN = mvR.nx, i448 = (448 - 352) / 16, i568 = (568 - 352) / 16;
        let ok = true;
        for (let i = i568; i < mvR.x.length; i++) if (Math.abs(mvR.x[i] - mvN[i]) > 1e-6) ok = false;
        check('GQ-R04  packets during the easing (448 ms, the cell moves 30): drawn on from where it was, at that packet\'s place when moveCell gets there (568 ms), no step over 5.4',
            ok && big(mvR.x) <= 5.4 && mvR.x[i448] < mvR.x[i448 + 1], [ok, big(mvR.x).toFixed(1), mvR.x.slice(i448 - 1, i448 + 3).map((v) => v.toFixed(1))]);
        /* the exceptions, the production function itself: a size the other copy does not have yet (a
         * split, a merge or an eat one packet apart: the server sizes differ past the twin test's
         * tolerance), an own cell and a death animation are drawn as they are (immediate) */
        const ctx = envOf([[1, false, live(0)], [2, true, live(0, { active: true })]]);
        ctx.window.legendmod.time = 1000;
        const pair = (o: Partial<TwinCell>): [TwinCell, TwinCell] => [
            cell({ spectator: 1, x: 3000, startX: 3000, targetX: 3000, y: 0, startY: 0, targetY: 0, size: 220, startSize: 240, targetSize: 200, updateTime: 940 }),
            cell(Object.assign({ spectator: 2, x: 3020, startX: 3020, targetX: 3020, y: 0, startY: 0, targetY: 0, size: 200, startSize: 200, targetSize: 200, updateTime: 900 }, o))
        ];
        const res = [{}, { size: 141, startSize: 141, targetSize: 141 }, { isPlayerCellMulti: true }, { _deathSlowMo: true }, { x: 3600, startX: 3600, targetX: 3600 }, { x: 3000 }].map((o) => { const [f, t] = pair(o); const ok = ctx.lmMbHandoff(f, t); return [t.x, t.size, ok]; });
        check('GQ-R03  carried: place and size, also past the interpolation; not the size for a split one packet apart (200 / 141: the place only), nothing for an own cell or a death animation (' + JSON.stringify(res) + ')',
            res[0][0] === 3000 && res[0][1] === 220 && res[1][0] === 3000 && res[1][1] === 141 && res[2][0] === 3020 && res[2][1] === 200 && res[3][0] === 3020 && res[3][1] === 200, JSON.stringify(res));
        /* #112 C04-A: the outcome is explicit: true prepared (or no gap to ease), false not available
         * (an own cell, a death animation, a gap past twice the twin tolerance: drawn where it is) */
        check('FM-C04-A hand-over outcome: prepared / prepared (place only) / own cell / death / real move / nothing to ease = ' + JSON.stringify(res.map((r) => r[2])),
            JSON.stringify(res.map((r) => r[2])) === '[true,true,false,false,false,true]' && res[4][0] === 3600, JSON.stringify(res));
    }
    {
        /* #112 FM-C04-A: the presentation is decided before the switch. The drawn copy would switch
         * (tile 1 to the controlled unit 2) at 400 ms while unit 2's copy (matched: its packets 20
         * off) is drawn 120 from tile 1's (its interpolation from where it was drawn, 3120, to its
         * packet's place 3020 over 120 ms starts then), past what a hand-over eases. Tile 1's verified copy stays drawn until the hand-over
         * can ease the switch; the controls: the old behaviour (switch drawn as it is), a transform
         * change at the switch (never kept) and a clock that does not move (kept a bounded number of
         * frames, then the switch drawn as it is and counted). */
        const keepRun = (mode: 'keep' | 'plain' | 'xf' | 'frozen') => {
            const ctx = envOf([[1, false, live(0)], [2, true, live(0, { active: true })]]), LM = ctx.window.legendmod as TwinLm & { vnr?: number };
            LM._lmLastWorldUpdate = now();
            if (mode === 'plain') vm.runInContext('_lmMbKeepDrawn = function () { return false; };', ctx);
            const counts: Record<string, number> = {};
            (ctx.window as { lmCounters?: { inc(n: string): void } }).lmCounters = { inc: (n: string) => { counts[n] = (counts[n] || 0) + 1; } };
            const a = cell({ spectator: 1, x: 3000, y: 0, startX: 3000, startY: 0, targetX: 3000, targetY: 0, size: 200, startSize: 200, targetSize: 200, updateTime: 300, _lmSrvName: 'K' });
            const b = cell({ spectator: 2, x: 3020, y: 0, startX: 3020, startY: 0, targetX: 3020, targetY: 0, size: 200, startSize: 200, targetSize: 200, updateTime: 300, _lmSrvName: 'K' });
            const mv = (c: TwinCell, t: number): void => { const d = Math.max(0, Math.min(1, (t - c.updateTime!) / 120)); c.x = c.startX! + (c.targetX! - c.startX!) * d; };
            LM.cells = [a, b];
            LM.vnr = 1;
            const out: { x: number[]; by: Array<TwinCell | null> } = { x: [], by: [] };
            for (let i = 0, t = 352; i < 30; i++, t += mode === 'frozen' && t >= 400 ? 0 : 16) {
                /* unit 2's packet at 400 ms: its place 20 from tile 1's (matched), drawn from 3120 */
                if (t === 400 && b.updateTime === 300) { b.startX = b.x = 3120; b.updateTime = 400; }
                if (mode !== 'frozen' || t < 400) { mv(a, t); mv(b, t); }
                ctx.window.multiboxPlayerEnabled = t >= 400 ? 2 : null;
                if (mode === 'xf' && t === 400) LM.vnr = 2;
                ctx.window.spects.forEach((sp) => { sp.time = now(); });
                LM.time = t;
                ctx._frame();
                const d = [a, b].filter((c) => !c.invisible);
                out.x.push(d.length === 1 ? d[0].x : NaN);
                out.by.push(d.length === 1 ? d[0] : null);
            }
            const at = (400 - 352) / 16;
            let step = 0, kept = 0;
            for (let i = at; i < out.x.length; i++) {
                step = Math.max(step, Math.abs(out.x[i] - out.x[i - 1]));
                if (out.by[i] === a) kept++;
            }
            return { once: out.x.every(Number.isFinite), last: out.by[out.by.length - 1] === b, step, kept, gaps: counts.mbHandoffGaps || 0 };
        };
        const r = { keep: keepRun('keep'), plain: keepRun('plain'), xf: keepRun('xf'), frozen: keepRun('frozen') };
        const txt = JSON.stringify(r);
        check('FM-C04-A a switch the hand-over cannot ease yet keeps the verified old copy drawn (' + r.keep.kept + ' frames), then eases it: drawn once every frame, no step over 30 (' +
            r.keep.step.toFixed(1) + ', ' + r.plain.step.toFixed(1) + ' drawn as before), nothing counted',
        r.keep.once && r.keep.last && r.keep.kept >= 1 && r.keep.kept <= 120 / 16 && r.keep.step <= 30 && !r.keep.gaps &&
            r.plain.once && r.plain.last && !r.plain.kept && r.plain.step >= 100 && r.plain.gaps === 1, txt);
        check('FM-C04-A  never kept after a transform change (switched at once, counted); with a clock that does not move kept at most 15 frames, then switched and counted',
            r.xf.once && r.xf.last && !r.xf.kept && r.xf.gaps === 1 && r.frozen.once && r.frozen.last && r.frozen.kept >= 1 && r.frozen.kept <= 15 && r.frozen.gaps === 1, txt);
    }
}

/* #95: a retained owned twin at the latest packet time, but the two velocity
 * estimates diverge when extrapolated to a later render frame. */
for (const mode of ['skew', 'static', 'competitor', 'other-competitor', 'generation', 'size', 'expired', 'different-name', 'different-account', 'unverified', 'legacy', 'missing-speed', 'p1'] as const) {
    const ctx = proven(env(1)), LM = ctx.window.legendmod, sp = ctx.window.spects[0];
    Object.assign(LM, { integrity: true, serverType: 'agario', play: true, _connectSeq: 1, socket: { readyState: 1 }, playerCellIDs: [] });
    Object.assign(sp, { integrity: true, active: true, socket: { readyState: 1 }, _lmFeedOk: () => true });
    const p1 = mode === 'p1', own = cell({ spectator: p1 ? 0 : 1, isPlayerCell: true, isPlayerCellMulti: !p1, _lmGen: 1, _lmSrvName: 'Profile #8', size: 30, targetSize: 30, startSize: 30, skin: '', _lmProfileSkin: true, targetX: 1000, targetY: 1000, updateTime: 980, _lmVelocityAt: 980, _lmVX: .05 });
    if (p1) LM.playerCellIDs!.push(own.id); else adopt(ctx, own);
    const copy = cell({ spectator: p1 ? 1 : 0, _lmGen: 1, _lmSrvName: 'Profile #8', size: 30, targetSize: 30, startSize: 30, skin: 'diagnostic.png', x: 1000, targetX: 1000, targetY: 1000, updateTime: 980, _lmVelocityAt: 980, _lmVX: .05 });
    const cells = [own, copy]; LM.time = 980; run(cells, 1, ctx);
    check('#95 ' + mode + ': established twin', copy.invisible && copy._lmMbTwin === own);
    ctx.window.multiboxPlayerEnabled = 1;
    LM.time = 1099; copy.updateTime = 1000; copy._lmVelocityAt = 1000; copy._lmVX = .6; copy.targetX = 1000; ctx._lmMbPktRev++;
    if (mode === 'static') { copy._lmVX = own._lmVX = 0; copy.targetX = 1018; }
    if (mode === 'competitor') cells.push(cell({ spectator: copy.spectator, _lmGen: 1, _lmSrvName: 'Profile #8', size: 30, targetSize: 30, x: 1005, targetX: 1005, targetY: 1000 }));
    if (mode === 'other-competitor') cells.push(cell({ spectator: own.spectator, _lmGen: 1, _lmSrvName: 'Profile #8', size: 30, targetSize: 30, x: 1058, targetX: 1058, targetY: 1000 }));
    if (mode === 'generation') copy._lmGen = 0;
    if (mode === 'different-account') { own.accID = 123; copy.accID = 456; }
    if (mode === 'legacy') LM.serverType = 'private';
    if (mode === 'missing-speed') copy._lmVelocityAt = 0;
    if (mode === 'size') copy.targetSize = copy.size = 40;
    if (mode === 'expired') LM.time = 1100;
    if (mode === 'different-name') copy._lmSrvName = 'Other';
    if (mode === 'unverified') sp._lmFeedOk = () => false;
    run(cells, 1, ctx);
    const keep = mode === 'skew' || mode === 'p1';
    check('#95 ' + mode + ': ' + (keep ? 'retain supported twin' : 'do not extend unsupported twin'), keep ? copy.invisible && copy._lmMbTwin === own : copy._lmMbTwin !== own || !copy.invisible);
    if (mode === 'competitor') check('#95 competing observation remains represented', drawn(cells) >= 2);
    if (keep) {
        check('#95 ' + mode + ': no appearance or packet mutation', own.skin === '' && own._lmProfileSkin === true && copy.skin === 'diagnostic.png' && copy.targetX === 1000 && copy._lmVX === .6);
        LM.time = 1200; run(cells, 1, ctx);
        check('#95 ' + mode + ': retained link expires without another packet', !copy.invisible);
    }
}
/* #95: packet-time retention must work between any two current played sources,
 * without turning passive spectators or stale units into identity evidence. */
for (const mode of ['p2-p3', 'p6-p4', 'main-dead', 'full-map', 'passive-copy', 'closed-copy', 'old-copy-generation', 'old-own-generation', 'lost-own-id', 'static', 'competitor-copy', 'competitor-own', 'expired', 'different-account'] as const) {
    const ctx = proven(env(mode === 'p6-p4' ? 5 : mode === 'full-map' ? 3 : 2)), LM = ctx.window.legendmod;
    Object.assign(LM, { integrity: true, serverType: 'agario', play: true, _connectSeq: 1, socket: { readyState: 1 }, playerCellIDs: [] });
    for (const sp of ctx.window.spects) Object.assign(sp, { integrity: true, active: true, socket: { readyState: 1 }, _lmFeedOk: () => true });
    const from = mode === 'p6-p4' ? 5 : 1, to = mode === 'p6-p4' ? 3 : 2, source = ctx.window.spects[from - 1], dest = ctx.window.spects[to - 1];
    const own = adopt(ctx, cell({ spectator: to, isPlayerCell: true, isPlayerCellMulti: true, _lmGen: 1, _lmSrvName: 'shared', size: 30, targetSize: 30, startSize: 30, skin: '', _lmProfileSkin: true, targetX: 1000, targetY: 1000, updateTime: 980, _lmVelocityAt: 980, _lmVX: .05 }));
    const copy = cell({ spectator: from, _lmGen: 1, _lmSrvName: 'shared', size: 30, targetSize: 30, startSize: 30, skin: 'foreign.png', targetX: 1000, targetY: 1000, updateTime: 980, _lmVelocityAt: 980, _lmVX: .05 });
    const cells = [own, copy]; LM.time = 980; run(cells, 1, ctx);
    check('#95 batch ' + mode + ' established match', copy.invisible && copy._lmMbTwin === own);
    ctx.window.multiboxPlayerEnabled = from; LM.time = 1099; copy.updateTime = 1000; copy._lmVelocityAt = 1000; copy._lmVX = .6; ctx._lmMbPktRev++;
    if (mode === 'main-dead') LM.play = false;
    if (mode === 'full-map') { const tile = ctx.window.spects[2]; tile.player = false; tile.active = false; cells.push(cell({ spectator: 3, _lmGen: 1, _lmSrvName: 'shared', size: 30, targetSize: 30, startSize: 30, targetX: 1000, targetY: 1000, updateTime: 980, _lmVelocityAt: 980, _lmVX: .05 })); }
    if (mode === 'passive-copy') source.player = false;
    if (mode === 'closed-copy') source.socket!.readyState = 3;
    if (mode === 'old-copy-generation') source.connectionGeneration++;
    if (mode === 'old-own-generation') dest.connectionGeneration++;
    if (mode === 'lost-own-id') dest._lmIdSet.delete(own.id);
    if (mode === 'static') { copy._lmVX = own._lmVX = 0; copy.targetX = 1018; }
    if (mode === 'competitor-copy') cells.push(cell({ spectator: from, _lmGen: 1, _lmSrvName: 'shared', size: 30, targetSize: 30, x: 1005, targetX: 1005, targetY: 1000 }));
    if (mode === 'competitor-own') cells.push(cell({ spectator: to, _lmGen: 1, _lmSrvName: 'shared', size: 30, targetSize: 30, x: 1058, targetX: 1058, targetY: 1000 }));
    if (mode === 'expired') LM.time = 1100;
    if (mode === 'different-account') { own.accID = 123; copy.accID = 456; }
    run(cells, 1, ctx);
    const keep = (['p2-p3', 'p6-p4', 'main-dead', 'full-map'] as const).includes(mode as 'p2-p3');
    check('#95 batch ' + mode + ' ' + (keep ? 'retains packet-supported link' : 'rejects unsupported link'), keep ? copy.invisible && copy._lmMbTwin === own : copy._lmMbTwin !== own);
    if (keep) check('#95 batch ' + mode + ' owner unchanged', !own.invisible && own.skin === '' && own._lmProfileSkin && copy.skin === 'foreign.png' && copy.targetX === 1000);
    if (mode === 'full-map') check('#95 batch passive tile ordinary match remains functional', cells[2].invisible);
}
/* #95: account IDs are negative identity evidence only. They are never used
 * to discover a match or to replace geometry, names or ownership. */
for (const mode of ['conflict', 'unknown', 'same', 'legacy', 'late-conflict', 'nameless-conflict', 'tile-conflict'] as const) {
    const ctx = proven(env(1)), LM = ctx.window.legendmod, sp = ctx.window.spects[0];
    Object.assign(LM, { integrity: true, serverType: mode === 'legacy' ? 'private' : 'agario', play: true, _connectSeq: 1, socket: { readyState: 1 } });
    Object.assign(sp, { active: true, integrity: true, socket: { readyState: 1 }, _lmFeedOk: () => true });
    const a = cell({ spectator: 0, _lmGen: 1, _lmSrvName: mode === 'nameless-conflict' ? '' : 'same-name', x: 1000, size: 30, targetSize: 30, color: '#123456', accID: 111 });
    const b = cell({ spectator: 1, _lmGen: 1, _lmSrvName: a._lmSrvName!, x: 1002, size: 30, targetSize: 30, color: '#abcdef', accID: ['same', 'late-conflict'].includes(mode) ? 111 : mode === 'unknown' ? 0 : 222 });
    if (mode === 'tile-conflict') sp.player = false;
    LM.time = 1000; run([a, b], 1, ctx);
    if (mode === 'late-conflict') { check('#95 batch late identity starts matched', b._lmMbTwin === a && b.invisible); b.accID = 222; ctx._lmMbPktRev++; run([a, b], 1, ctx); }
    const conflict = ['conflict', 'late-conflict', 'nameless-conflict', 'tile-conflict'].includes(mode);
    check('#95 batch account ' + mode + ' comparator', ctx._lmMbTwinTest(b, a, true, false) === !conflict);
    check('#95 batch account ' + mode + ' look identity', ctx._lmMbSameCell(a, b) === !conflict);
    if (conflict && mode !== 'tile-conflict') check('#95 batch account ' + mode + ' both bodies remain drawn', drawn([a, b]) === 2 && b._lmMbTwin !== a && a._lmMbTwin !== b);
    if (conflict) { a.color = '#123456'; b.color = '#abcdef'; ctx.lmMbShareLook(b, a); check('#95 batch account ' + mode + ' does not share conflicting colours', a.color === '#123456' && b.color === '#abcdef'); }
    if (mode === 'conflict') {
        ctx._lmMbGridFor(LM);
        check('#95 batch mirrored-copy search rejects conflicting account', !ctx._lmMbCopyAt(b, b._lmSrvName!, 30, 1000, 1000, 20, 0));
        const rc = cell({ spectator: 0, _lmSrvName: a._lmSrvName!, x: 1000, size: 30, targetSize: 30, removed: true, _lmMbGoneT: 1000, accID: 222 }); a.time = 1001;
        check('#95 batch resent fade search rejects conflicting account', !ctx._lmMbResent(rc));
        a.removed = true; a._lmEaten = true; a._lmEatenT = LM.time; b._lmMbTwin = a;
        check('#95 batch contradictory identity cannot prolong eat hold', ctx.lmMultiboxPositionTwin(b) !== a);
    }
}
/* #95: a retired/eaten observation is not a source of new appearance evidence. */
{
    const ctx = proven(env(1)), LM = ctx.window.legendmod;
    const live = cell({ spectator: 1, _lmSrvName: 'shared', color: '#abcdef', _lmMbLookT: 100 });
    const dead = cell({ spectator: 0, _lmSrvName: 'shared', color: '#123456', _lmMbLookT: 1, removed: true, _lmEaten: true });
    LM.time = 100; run([live], 1, ctx);
    ctx.lmMbShareLook(live, dead);
    check('#95 eaten representative cannot recolour a living observation', live.color === '#abcdef' && !live._lmMbLookE);
}
/* #95: calibration orientation evidence is not proof of a unique appearance proxy. */
for (const mode of ['two-main', 'two-owners', 'three-owners', 'unique', 'account-distinguishes'] as const) {
    const ctx = env(3), LM = ctx.window.legendmod;
    Object.assign(LM, { mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071, integrity: true, serverType: 'agario' });
    for (const u of ctx.window.spects) Object.assign(u, { _lmFeedOk: () => false, transformReady: () => false, _lmOwnCellVote: () => { } });
    const owner = adopt(ctx, cell({ spectator: 1, isPlayerCellMulti: true, x: -5000, y: -900, _lmSrvName: 'shared', accID: 111 }));
    const main = cell({ spectator: 0, x: 5000, y: -900, _lmSrvName: 'shared', accID: 111 });
    const cells = [owner, main];
    if (mode === 'two-main' || mode === 'account-distinguishes') cells.push(cell({ spectator: 0, x: 5002, y: -900, _lmSrvName: 'shared', accID: mode === 'two-main' ? 0 : 222 }));
    if (mode === 'two-owners' || mode === 'three-owners') cells.push(adopt(ctx, cell({ spectator: 2, isPlayerCellMulti: true, x: -5002, y: -900, _lmSrvName: 'shared' })));
    if (mode === 'three-owners') cells.push(adopt(ctx, cell({ spectator: 3, isPlayerCellMulti: true, x: -5004, y: -900, _lmSrvName: 'shared' })));
    const unique = mode === 'unique' || mode === 'account-distinguishes';
    for (let i = 0; i < 2; i++) {
        run(cells, 1, ctx);
        check('#95 mirror ' + mode + ' appearance attribution ' + i, unique ? main._lmOwnProxy === owner && LM._lmMbProxyCells!.length === 1 : !main._lmOwnProxy && LM._lmMbProxyCells!.length === 0);
        check('#95 mirror ' + mode + ' main remains visible ' + i, !main.invisible);
        cells.reverse();
    }
}
/* #95 developer trace on the real hide step: distinguish a transient unmatched
 * body from a texture-only failure. The renderer is a test double here. */
{
    interface HideTraceFrame {
        trigger?: boolean;
        cells: Array<{ hidden: boolean; skin: number; matchPosition: [number | null, number | null] | null }>;
    }
    interface HideTraceHandle {
        stop(): { frames: HideTraceFrame[] };
    }
    interface TraceWinExt {
        lmMbFrameHide?: () => void;
        lmWorldSkinKey?: (c: TwinCell, k: string) => string;
        _lmMbPosAt?: (c: TwinCell, t: number, o: { x: number; y: number }) => { x: number; y: number };
        _lmMbBuildT?: number;
        performance?: { now: () => number };
        setTimeout?: () => number;
        clearTimeout?: () => void;
        lmMbPlayers?: { focusSeq: number };
        drawRender?: {
            _lmCellPack: () => number;
            _lmJellyPack: () => number;
            drawLegendWorldDeformedCanvasCell: () => void;
            renderFrame: () => void;
        };
    }
    const ctx = proven(env(1)), w = ctx.window as typeof ctx.window & TraceWinExt, LM = w.legendmod;
    const ctxFns = ctx as TwinCtx & {
        lmMbFrameHide: () => void;
        _lmMbPosAt: (c: TwinCell, t: number, o: { x: number; y: number }) => { x: number; y: number };
        _lmMbBuildT: number;
    };
    const own = adopt(ctx, cell({ spectator: 1, isPlayerCellMulti: true, isPlayerCell: true, size: 30, targetSize: 30, _lmSrvName: 'TraceName', targetNick: 'TraceName', skin: '', _lmProfileSkin: true, targetX: 1000, targetY: 1000 }));
    const copy = cell({ spectator: 0, x: 1002, size: 30, targetSize: 30, _lmSrvName: 'TraceName', targetNick: 'TraceName', skin: 'trace-secret.png', targetX: 1002, targetY: 1000 });
    LM.cells = [own, copy]; LM.playerCellsMulti = [own]; LM.indexedCells[own.id] = own; LM.indexedCells[copy.id] = copy;
    w.lmMbFrameHide = ctxFns.lmMbFrameHide; w.lmWorldSkinKey = (_c, k) => k; w._lmMbPosAt = ctxFns._lmMbPosAt;
    Object.defineProperty(w, '_lmMbBuildT', { get: () => ctxFns._lmMbBuildT });
    w.performance = { now: () => LM.time }; w.setTimeout = () => 1; w.clearTimeout = () => { }; w.lmMbPlayers = { focusSeq: 0 };
    w.drawRender = {
        _lmCellPack: () => 0,
        _lmJellyPack: () => 0,
        drawLegendWorldDeformedCanvasCell() { },
        renderFrame() { LM.time++; LM._lmLastWorldUpdate = Date.now(); ctx.window.spects[0].time = Date.now(); w.lmMbFrameHide!(); }
    };
    const installTrace = require('../tools/mb-tab-trace') as (win: object) => HideTraceHandle;
    const trace = installTrace(w);
    w.drawRender.renderFrame();
    w.multiboxPlayerEnabled = 1; w.lmMbPlayers.focusSeq++; copy.x = copy.targetX = 1018; ctx._lmMbPktRev++; w.drawRender.renderFrame();
    copy.x = copy.targetX = 1002; ctx._lmMbPktRev++; w.drawRender.renderFrame();
    const r = trace.stop(), counts = r.frames.map((f) => f.cells.filter((c) => !c.hidden).length);
    check('#95 trace captures real hide-step 1 -> 2 -> 1 static offset',
        JSON.stringify(counts) === '[1,2,1]' && !!r.frames[1].trigger && r.frames[1].cells[1].matchPosition![0] === 1018 && r.frames[1].cells[1].skin > 0);
    check('#95 trace releases real hide-step hook and exports no original names/URLs',
        w.lmMbFrameHide === ctxFns.lmMbFrameHide && !JSON.stringify(r).includes('TraceName') && !JSON.stringify(r).includes('trace-secret.png'));
}
/* 18. Cell source identity (#114 Batch Z). cell.spectator is false (the main parser), 0 (a pellet
 * spect.js put back in its pool), undefined (a new or renewed cell) or the connection's number;
 * cell._lmSrc is a connection number (0: the main one) or undefined. A positive check tests the type
 * first and never turns false or undefined into 0: as an index they read the key "false" or
 * "undefined", and the excluded connection of _lmMbNearest compares strictly. Part 1: the rewritten
 * expressions against the coercing ones they replaced, over the sentinels and numeric edge values
 * (plain JavaScript in a vm: the old forms do not type-check). Part 2: the real functions with
 * sentinel cells. */
{
    const oracle = `(() => {
        const values = [undefined, false, 0, 1, 2, 6, 7, 17, 128, -1, -0, NaN, Infinity, -Infinity];
        const tables = [[], [true, false, true], Object.assign([false, true], { false: true, undefined: true, NaN: true, '-1': true })];
        const numeric = [[], [true, false, true], [false, true, undefined, true]];
        const bad = [];
        let count = 0;
        const eq = (what, a, b) => { count++; if (!Object.is(a, b)) bad.push(what + ': ' + String(a) + ' != ' + String(b)); };
        const positive = (s) => typeof s === 'number' && s > 0;
        for (const s of values) {
            const k = String(s);
            eq('positive ' + k, s > 0, positive(s));
            eq('source ' + k, s > 0 ? s : 0, positive(s) ? s : 0);
            eq('slot ' + k, s > 0 ? s | 0 : 0, positive(s) ? s | 0 : 0);
            eq('collected ' + k, s > 0, Number(s) > 0);
            eq('transform offset ' + k, s * 5, Number(s) * 5);
            for (const p of values) eq('pellet source ' + k + '/' + String(p), p > 0 ? p : (s > 0 ? s : 0), positive(p) ? p : (positive(s) ? s : 0));
            for (const t of tables) eq('feeds ' + k, !(s > 0) || t[s] === true, !positive(s) || t[s] === true);
            /* a tile flag is written only at a connection's number (checked on the source below) */
            for (const t of numeric) eq('tile ' + k, t[s] === true, typeof s === 'number' && t[s] === true);
        }
        return { count: count, bad: bad };
    })()`;
    const r = vm.runInNewContext(oracle) as { count: number; bad: string[] };
    check('source identity: ' + r.count + ' sentinel and edge cases, the typed checks equal the coercing ones they replaced', r.count === 350 && r.bad.length === 0, r.bad.slice(0, 5).join('; '));
    const tileWrites = src.match(/_lmMbTile\[[^\]]*\]\s*=(?!=)/g) || [];
    check('source identity: the Full Map tile flags are written only at a connection number (a sentinel key is never set)',
        tileWrites.length > 0 && tileWrites.every((w) => /^_lmMbTile\[sp\.number\]\s*=$/.test(w)), tileWrites.join(', '));

    const ctx = env(2);
    const R = (js: string): string => String(vm.runInContext('JSON.stringify(' + js + ')', ctx));
    vm.runInContext('_lmMbFeed[1] = true; _lmMbTile[1] = true; _lmMbSrcGen[1] = 5; window.legendmod._connectSeq = 4;' +
        '_lmMbXfVnrPrev = _lmMbXfVnrCur = 3; _lmMbXfPrev = [1, 0, 0, 0, 0]; _lmMbXfCur = [2, 0, 0, 0, 0];', ctx);
    check('source identity: _lmMbFeeds: false, undefined and 0 are the main connection (always fed), 1 fed, 2 not',
        R('[false, undefined, 0, 1, 2].map(function (s) { return _lmMbFeeds({ spectator: s }); })') === '[true,true,true,true,false]');
    check('source identity: _lmMbGenCurrent: false, undefined and 0 read the main socket generation, 1 its own',
        R('[false, undefined, 0, 1].map(function (s) { return [4, 5].map(function (g) { return _lmMbGenCurrent({ spectator: s, _lmGen: g }, window.legendmod); }); })') ===
        '[[true,false],[true,false],[true,false],[false,true]]');
    check('source identity: _lmMbXfChanged: false reads the main connection\'s transform as before, undefined none',
        R('[_lmMbXfChanged(Number(false)), _lmMbXfChanged(0), _lmMbXfChanged(Number(undefined)), _lmMbXfChanged(1)]') === '[true,true,false,false]');
    check('source identity: _lmMbCanonTileCurrent: only a positive connection number is a passive tile',
        R('[false, undefined, 0, 1].map(function (s) { var c = { id: 900 + (s === 1 ? 1 : 0), spectator: s, _lmGen: 5, removed: false, isFood: false, _cellsIdx: 0 };' +
            ' window.legendmod.indexedCells[c.id] = c; return _lmMbCanonTileCurrent(c, window.legendmod); })') === '[false,false,false,true]');

    const fnSrc = (n: string): string => { const a = src.indexOf('\nfunction ' + n + '('); return a < 0 ? '' : src.slice(a + 1, src.indexOf('\n}\n', a) + 3); };
    const food = vm.createContext({});
    vm.runInContext(fnSrc('_lmFoodSrcOf'), food);
    check('source identity: _lmFoodSrcOf: the recorded source first, else a positive spectator, else the main connection',
        String(vm.runInContext('JSON.stringify([[undefined, false], [undefined, undefined], [0, 3], [5, false], [undefined, 0], [0, 0]].map(function (p) {' +
            ' return _lmFoodSrcOf({ _lmSrc: p[0], spectator: p[1] }); }))', food)) === '[0,0,3,5,0,0]');
}
if (failed) {
    console.log(failed + ' check(s) failed');
    process.exit(1);
}
console.log('all multibox twin checks passed');
