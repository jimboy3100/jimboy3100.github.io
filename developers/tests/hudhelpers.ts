/* HUD helpers checks: the pure parts of ogario/modules/hudhelpers.js (direction smoothing, ratio and
 * mass formatting, merge timing for the merge sound, edge arrows), the movement and edge arrows
 * drawn, and the mass text it gives the game.
 * node developers/tests/hudhelpers.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import i18n = require('./lib/i18n-env');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + 'hudhelpers.js'));
let nowT = 0;
const store: Record<string, string> = {};
const toasts: string[] = [];

interface DirState { has: boolean; vx?: number; vy?: number; x?: number; y?: number }
interface EdgeOut { x?: number; y?: number; a?: number }
interface MergeOwner { prevCount: number; beep: boolean; seq: number; beepSeq: number; beepReady: boolean }
interface HudPure {
    updateDirection(st: DirState, x: number, y: number, n: number, t: number, half: number): void;
    edgePoint(x0: number, y0: number, x1: number, y1: number, w: number, h: number, m: number, out: EdgeOut): void;
    ratioText(r: number): string;
    formatMass(m: number, mode: number, shortMass?: boolean): string;
    trackMerge(owner: MergeOwner, cells: unknown[], n: number): number;
}
interface HudHelpersApi {
    _pure: HudPure;
    massText(m: number, cell: Record<string, unknown>): string;
    precisionZoom(held: boolean): void;
    frame(R: Record<string, unknown>, g: unknown, LM: Record<string, unknown>): void;
    worldActive(LM: Record<string, unknown>): boolean;
    refUnit(): number;
}
interface MergeTimerApi {
    duration(mass: number): number;
    cellMass(): number;
    onWorldCommit(lm: Record<string, unknown>, cells: unknown[]): void;
    remaining(cell: unknown): number | null;
}
interface HudCtx {
    console: Console; Math: Math; Number: NumberConstructor; JSON: JSON; Map: MapConstructor;
    Array: ArrayConstructor; String: StringConstructor; Date: DateConstructor; isFinite: typeof isFinite;
    performance: { now(): number };
    localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void };
    document: { body: unknown; getElementById(id: string): unknown; createElement(): unknown };
    toastr: { info(m: string): void };
    setInterval(): number; clearInterval(): void;
    window?: HudCtx;
    legendmod5: {
        massFormat: number; shortMass: boolean; hudRelativeMass: boolean;
        hudMergeSound?: boolean; hudMergeCountdown?: boolean; hudMoveDir?: boolean;
        hudEdgeThreats?: boolean; hudEdgeTeammates?: boolean;
        mbOffscreenArrows?: boolean; mbOffscreenDistance?: boolean; hudCellPanel?: boolean;
        [k: string]: unknown;
    };
    legendmod?: {
        zoomValue?: number; play?: boolean; socket?: { id: number };
        playerCellsMulti?: unknown[]; playerNick?: string;
        [k: string]: unknown;
    };
    multiboxPlayerEnabled?: number | null;
    getActiveSpect?: (n: number) => { number: number; playerMaxMass: number } | null;
    application?: { _lmOptSound?(k: string): string; playSound?(k: string): void; teamPlayers?: unknown[] };
    lmMbOffscreen?: (w: number, h: number, dist: boolean) => unknown;
    lmMbUnits?: (out: unknown[]) => unknown[];
    profiles?: Array<{ nick: string }>;
    lmUnitProfileIdx?: (p: { slotId: number }) => number;
    LMHudHelpers?: HudHelpersApi;
    MergeTimerController?: MergeTimerApi;
}

const ctx: HudCtx = {
    console, Math, Number, JSON, Map, Array, String, Date, isFinite,
    performance: { now: () => nowT },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { body: null, getElementById: () => null, createElement: () => ({ style: {} }) },
    toastr: { info: m => toasts.push(m) },
    setInterval: () => 0, clearInterval: () => { },
    legendmod5: { massFormat: 0, shortMass: false, hudRelativeMass: false }
};
ctx.window = ctx;
vm.createContext(ctx);
i18n(ctx);
/* the merge time comes from the merge timer (ogario/mergetimer.js), the one rule of every merge countdown */
vm.runInContext(_lmReadSource(_lmResolvePath('ogario/' + 'mergetimer.js')), ctx);
/* its split launch envelope: the split reach (boot/runtime-globals.js lmPhysicsRules, real code), loaded before it on the page */
{ const rg = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js'), i = rg.indexOf('var lmPhysicsRules = {'); vm.runInContext(rg.slice(i, rg.indexOf('};', i) + 2), ctx); }
vm.runInContext(src, ctx);
vm.runInContext(src, ctx); /* loading twice must keep the first copy */
const H = ctx.LMHudHelpers!, P = H._pure;
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const near = (a: number | null | undefined, b: number, e?: number): boolean => a != null && Math.abs(a - b) <= (e || 1e-6);

// direction smoothing
{
    const st: DirState = { has: false };
    P.updateDirection(st, 0, 0, 1, 0, 150);
    check('direction: first sample has no speed', st.has && st.vx === 0 && st.vy === 0);
    for (let t = 16; t <= 1600; t += 16) P.updateDirection(st, t * 0.5, 0, 1, t, 150); /* 500 units/s to the right */
    check('direction: steady movement converges to its speed', near(st.vx, 500, 5) && near(st.vy, 0, 1e-9));
    const before = st.vx!;
    P.updateDirection(st, st.x! + 3000, 0, 2, 1616, 150); /* split: centre jumps, count changes */
    check('direction: count change re-anchors without a speed spike', st.vx === before && st.x! > 3000);
    P.updateDirection(st, st.x! + 10, 0, 2, 2400, 150); /* 784 ms gap */
    check('direction: long gap starts over', st.vx === 0 && st.vy === 0);
    P.updateDirection(st, st.x!, st.y! + 5000, 2, 2416, 150);
    check('direction: teleport starts over', st.vx === 0 && st.vy === 0);
    const st2: DirState = { has: false };
    P.updateDirection(st2, 0, 0, 1, 0, 150);
    P.updateDirection(st2, 0, -8, 1, 16, 150);
    check('direction: one step moves only part of the way (smoothed)', st2.vy! < 0 && st2.vy! > -500);
    P.updateDirection(st2, NaN, 0, 1, 32, 150);
    check('direction: NaN position ignored', Number.isFinite(st2.vx) && Number.isFinite(st2.vy));
}

// edge arrows
{
    const out: EdgeOut = {};
    P.edgePoint(500, 400, 3000, 400, 1000, 800, 20, out);
    check('edge: right', near(out.x, 980) && near(out.y, 400) && near(out.a, 0));
    P.edgePoint(500, 400, 500, -5000, 1000, 800, 20, out);
    check('edge: top', near(out.x, 500) && near(out.y, 20));
    P.edgePoint(500, 400, -1000, 1900, 1000, 800, 20, out);
    check('edge: corner direction stays inside', out.x! >= 20 - 1e-9 && out.y! <= 780 + 1e-9 && near(out.y! - 400, -(out.x! - 500)));
}

// ratio text
check('ratio 1.75x', P.ratioText(1.75) === '1.75x');
check('ratio 0.40x', P.ratioText(0.4) === '0.40x');
check('ratio = near 1', P.ratioText(1) === '=' && P.ratioText(0.96) === '=' && P.ratioText(1.04) === '=');
check('ratio just outside = band', P.ratioText(1.06) === '1.06x' && P.ratioText(0.94) === '0.94x');
check('ratio 12x whole above 10', P.ratioText(12.4) === '12x' && P.ratioText(9.99) === '9.99x');
check('ratio tiny', P.ratioText(0.004) === '0.00x');
check('ratio invalid is empty', P.ratioText(0) === '' && P.ratioText(-1) === '' && P.ratioText(NaN) === '' && P.ratioText(Infinity) === '');
check('ratio strings cached (same object)', P.ratioText(1.75) === P.ratioText(1.7501));

// mass format
check('mass mode 0 follows Short mass off', P.formatMass(12345, 0, false) === '12345');
check('mass mode 0 follows Short mass on', P.formatMass(12345, 0, true) === '12.3k' && P.formatMass(999, 0, true) === '999');
check('mass exact', P.formatMass(123456, 1, true) === '123456');
check('mass 12.3k', P.formatMass(12345, 2, false) === '12.3k' && P.formatMass(1000, 2) === '1k' && P.formatMass(950, 2) === '950');
check('mass auto: exact below 10000', P.formatMass(9999, 3) === '9999');
check('mass auto: 12.3k', P.formatMass(12345, 3) === '12.3k');
check('mass auto: 123k', P.formatMass(123456, 3) === '123k');
check('mass auto: 1.2M', P.formatMass(1234567, 3) === '1.2M');
check('mass bad values', P.formatMass(-5, 1) === '0' && P.formatMass(NaN, 3) === '0' && P.formatMass(12.9, 1) === '12');

// merge readiness (the merge sound): read from the merge timing state (ogario/mergetimer.js, its
// one writer, fed by accepted world updates); the merge countdown in seconds is removed here
const MT = ctx.MergeTimerController!;
/* the rule itself (duration, cellMass) and the state are checked in mergetimer.js */
check("merge duration and mass: the merge timer's (no copy of the rule here)", typeof MT.duration === 'function' && typeof MT.cellMass === 'function' && !('mergeDuration' in P));
check('the merge countdown in seconds is gone', !('countdownText' in P) && !('mergeLeft' in H));
{
    ctx.legendmod5.hudMergeSound = true; /* a merge feature on: the state is observed */
    const lmo = { ws: 'wss://test', _connectSeq: 1, _lmLife: 1 };
    const newOwner = (): MergeOwner => ({ prevCount: 0, beep: false, seq: -1, beepSeq: 0, beepReady: false });
    const owner = newOwner();
    const big = { id: 1, size: 200, targetSize: 200, targetX: 0, targetY: 0 }; /* mass 400 */
    nowT = 0;
    MT.onWorldCommit(lmo, [big]);
    let r = P.trackMerge(owner, [big], 1);
    check('merge: one cell has nothing to merge', MT.remaining(big) === null && r === 0 && !owner.beep);
    nowT = 1000;
    big.targetSize = big.size = Math.sqrt(20000); /* split: 200 mass each */
    const piece = { id: 2, size: big.size, targetSize: big.size, targetX: 0, targetY: 0 };
    MT.onWorldCommit(lmo, [big, piece]);
    r = P.trackMerge(owner, [big, piece], 2);
    const d = MT.duration(200);
    check('merge: a split of an accepted update arms both pieces, the sound once', near(MT.remaining(big), d) && near(MT.remaining(piece), d) && owner.beep && r === 0);
    nowT = 1000 + d * 500;
    r = P.trackMerge(owner, [big, piece], 2);
    check('merge: half way, not ready', r === 0 && near(MT.remaining(big), d / 2) && !owner.beepReady);
    nowT = 1000 + d * 1000 + 1;
    r = P.trackMerge(owner, [big, piece], 2);
    check("merge: after the time both are ready, the new split's pieces among them", r === 2 && owner.beepReady);
    /* the trackMerge of the sound writes nothing on the cells (no _lmHHEnd / _lmHHDur / _lmHHPm) */
    check('merge: no timing state of its own on the cells', ['_lmHHEnd', '_lmHHDur', '_lmHHPm'].every((k) => !(k in big) && !(k in piece)));
    /* another look (the module turned on later) takes the splits so far as seen: no beep for them */
    const late = newOwner();
    P.trackMerge(late, [big, piece], 2);
    check('merge: a first look beeps for no old split', !late.beep && late.seq > 0);
    /* option turned on mid-game: pieces without a seen split are unknown */
    const lmo2 = { ws: 'wss://test', _connectSeq: 1, _lmLife: 1 };
    const o2 = newOwner();
    const a = { id: 11, size: 100, targetSize: 100, targetX: 0, targetY: 0 }, b = { id: 12, size: 100, targetSize: 100, targetX: 0, targetY: 0 };
    MT.onWorldCommit(lmo2, [a, b]);
    const r2 = P.trackMerge(o2, [a, b], 2);
    check('merge: pieces from before are unknown, never ready', MT.remaining(a) === null && MT.remaining(b) === null && !o2.beep && r2 === 0);
    /* re-split of one piece arms it and its new piece, not the others */
    nowT += 20000;
    a.size = a.targetSize = Math.sqrt(5000);
    const a2 = { id: 13, size: a.size, targetSize: a.size, targetX: 0, targetY: 0 };
    MT.onWorldCommit(lmo2, [a, b, a2]);
    P.trackMerge(o2, [a, b, a2], 3);
    check('merge: re-split re-arms the split piece and the new one, not the others', MT.remaining(a)! > 0 && MT.remaining(a2)! > 0 && MT.remaining(b) === null && o2.beep);
    /* an older split's pieces ready, a new split not yet: no beep until a piece of the new one can merge */
    const lmo3 = { ws: 'wss://test', _connectSeq: 1, _lmLife: 1 };
    const o3 = newOwner();
    const e1 = { id: 21, size: 200, targetSize: 200, targetX: 0, targetY: 0 };
    MT.onWorldCommit(lmo3, [e1]); P.trackMerge(o3, [e1], 1);
    nowT += 40; e1.size = e1.targetSize = Math.sqrt(20000);
    const e2 = { id: 22, size: e1.size, targetSize: e1.size, targetX: 0, targetY: 0 };
    MT.onWorldCommit(lmo3, [e1, e2]); P.trackMerge(o3, [e1, e2], 2);
    nowT += 40; e1.size = e1.targetSize = 100; e2.size = e2.targetSize = 100;
    const e3 = { id: 23, size: 100, targetSize: 100, targetX: 0, targetY: 0 }, e4 = { id: 24, size: 100, targetSize: 100, targetX: 0, targetY: 0 };
    MT.onWorldCommit(lmo3, [e1, e2, e3, e4]); P.trackMerge(o3, [e1, e2, e3, e4], 4);
    o3.beep = false; o3.beepSeq = 0; /* (the beep of that split played) */
    nowT += MT.duration(100) * 1000 + 1;
    MT.onWorldCommit(lmo3, [e1, e2, e3, e4]);
    let r3 = P.trackMerge(o3, [e1, e2, e3, e4], 4);
    const oldReady = r3 === 4;
    nowT += 40; e1.size = e1.targetSize = Math.sqrt(5000);
    const e5 = { id: 25, size: e1.size, targetSize: e1.size, targetX: 0, targetY: 0 };
    MT.onWorldCommit(lmo3, [e1, e2, e3, e4, e5]);
    r3 = P.trackMerge(o3, [e1, e2, e3, e4, e5], 5);
    check('merge: old pieces ready, a new split counting: the beep waits for the new split', oldReady && r3 === 3 && o3.beep && !o3.beepReady);
    nowT += MT.duration(50) * 1000;
    r3 = P.trackMerge(o3, [e1, e2, e3, e4, e5], 5);
    check('merge: then the new split can merge: beep ready', r3 === 5 && o3.beepReady);
    ctx.legendmod5.hudMergeSound = false;
    nowT = 0;
}

// mass text as the game asks for it
{
    ctx.legendmod5.massFormat = 3;
    check('massText: format applies to own cells', H.massText(12345, { isPlayerCell: true }) === '12.3k');
    ctx.legendmod5.hudRelativeMass = true;
    /* no reference (not playing): plain mass */
    check('massText: no own cell, absolute mass', H.massText(700, { isPlayerCell: false }) === '700');
    /* play: biggest own cell mass 400 */
    ctx.legendmod5.massFormat = 0;
    const LM = { play: true, playerCells: [{ x: 0, y: 0, size: 200, targetSize: 200, isPlayerCell: true }], playerCellsMulti: [] };
    H.frame({ scale: 1, camX: 0, camY: 0, canvasWidth: 100, canvasHeight: 100 }, null, LM);
    check('massText: enemy as ratio', H.massText(700, { isPlayerCell: false }) === '1.75x' && H.massText(160, {}) === '0.40x' && H.massText(400, {}) === '=');
    check('massText: own and multibox cells stay absolute', H.massText(700, { isPlayerCell: true }) === '700' && H.massText(700, { isPlayerCellMulti: true }) === '700');
    check('massText: viruses and food stay absolute', H.massText(100, { isVirus: true }) === '100' && H.massText(100, { isFood: true }) === '100');
    ctx.legendmod5.hudRelativeMass = false;
    check('massText: off, as before', H.massText(700, {}) === '700');
}

// precision zoom (the zoom bookmarks / saved zoom levels and camera lock were removed)
{
    ctx.legendmod = { zoomValue: 0.25, play: false, playerCellsMulti: [] };
    check('the saved zoom levels are gone', !('zoomSave' in H) && !('zoomRecall' in H));
    H.precisionZoom(true); H.precisionZoom(true); /* key repeat must not stack */
    check('precision zoom zooms in once', near(ctx.legendmod.zoomValue, 0.625));
    H.precisionZoom(false);
    check('precision zoom release restores', ctx.legendmod.zoomValue === 0.25);
    check('camera lock is gone', !('toggleCamLock' in H) && !('camLockTarget' in H) && !('camLocked' in H));
}

// precision zoom while it is held (audit A6)
{
    ctx.legendmod = { zoomValue: 1, play: true, socket: { id: 1 }, playerCellsMulti: [] };
    H.precisionZoom(true);
    check('precision: held zoom 2.5x', near(ctx.legendmod.zoomValue, 2.5));
    H.precisionZoom(false);
    check('precision: release goes back (1)', near(ctx.legendmod.zoomValue, 1));
    ctx.legendmod.zoomValue = 1;
    H.precisionZoom(true);
    ctx.legendmod.zoomValue = 5; /* wheel while held: returns to 2 */
    H.precisionZoom(false);
    check('precision: wheel change kept on release', near(ctx.legendmod.zoomValue, 2));
    ctx.legendmod.zoomValue = 30;
    H.precisionZoom(true);
    ctx.legendmod.zoomValue = 1e6; /* a broken value while held */
    H.precisionZoom(false);
    check('precision: release clamped to the zoom range', ctx.legendmod.zoomValue <= 40 && ctx.legendmod.zoomValue >= 0.01);
    ctx.legendmod.zoomValue = 1;
    H.precisionZoom(true);
    /* the connection changes while the key is held: the zoom goes back at once */
    ctx.legendmod.socket = { id: 2 };
    H.frame({}, null, ctx.legendmod);
    check('precision: released on a socket change', near(ctx.legendmod.zoomValue, 1));
    ctx.legendmod.zoomValue = 1.5;
    H.precisionZoom(false); /* the key comes up later: nothing more */
    check('precision: the late key up changes nothing', ctx.legendmod.zoomValue === 1.5);
    H.precisionZoom(true);
    ctx.multiboxPlayerEnabled = 2;
    H.frame({}, null, ctx.legendmod);
    check('precision: released on a multibox unit switch', near(ctx.legendmod.zoomValue, 1.5));
    ctx.multiboxPlayerEnabled = null;
}

// the reference unit is the one you control, as compareCells uses it (audit A15)
{
    const s = ctx.legendmod5;
    s.hudRelativeMass = true; s.massFormat = 0;
    const unit = { number: 2, playerMaxMass: 100 };
    ctx.getActiveSpect = n => (n === 2 ? unit : null);
    /* main: one 1000-mass cell, unit 2 (controlled): one 100-mass cell */
    const LM = {
        play: true, playerCells: [{ x: 0, y: 0, size: Math.sqrt(100000), isPlayerCell: true }],
        playerCellsMulti: [{ x: 50, y: 0, size: 100, spectator: 2, isPlayerCellMulti: true }]
    };
    ctx.multiboxPlayerEnabled = 2;
    H.frame({ scale: 1, camX: 0, camY: 0, canvasWidth: 100, canvasHeight: 100 }, null, LM);
    check('A15: relative mass against the controlled unit (200 vs 100 = 2.00x)', H.massText(200, {}) === '2.00x');
    check('A15: reference unit reported', typeof H.refUnit === 'function' && H.refUnit() === 2);
    ctx.multiboxPlayerEnabled = null;
    H.frame({ scale: 1, camX: 0, camY: 0, canvasWidth: 100, canvasHeight: 100 }, null, LM);
    check('A15: main player again without a focused unit (200 vs 1000)', H.massText(200, {}) === '0.20x' && typeof H.refUnit === 'function' && H.refUnit() === 0);
    /* the focused unit has no cells (just died): the main player */
    ctx.multiboxPlayerEnabled = 2;
    LM.playerCellsMulti = [];
    H.frame({ scale: 1, camX: 0, camY: 0, canvasWidth: 100, canvasHeight: 100 }, null, LM);
    check('A15: focused unit without cells -> main player', H.massText(200, {}) === '0.20x');
    /* units are numbered by connection: a unit numbered 12 (past 8) is still an owner and the reference */
    ctx.multiboxPlayerEnabled = 12;
    LM.playerCellsMulti = [{ x: 50, y: 0, size: 100, spectator: 12, isPlayerCellMulti: true }];
    H.frame({ scale: 1, camX: 0, camY: 0, canvasWidth: 100, canvasHeight: 100 }, null, LM);
    check('unit numbered 12 focused: the reference (200 vs 100 = 2.00x; was dropped)', H.massText(200, {}) === '2.00x' && H.refUnit() === 12);
    /* main dead: the biggest unit, whatever its number */
    ctx.multiboxPlayerEnabled = null;
    LM.playerCells = [];
    LM.playerCellsMulti = [{ x: 50, y: 0, size: 100, spectator: 2, isPlayerCellMulti: true }, { x: 90, y: 0, size: 200, spectator: 17, isPlayerCellMulti: true }];
    H.frame({ scale: 1, camX: 0, camY: 0, canvasWidth: 100, canvasHeight: 100 }, null, LM);
    check('main dead: the biggest unit (number 17) is the reference', H.massText(800, {}) === '2.00x' && H.refUnit() === 17);
    ctx.multiboxPlayerEnabled = null;
    delete ctx.getActiveSpect;
    s.hudRelativeMass = false;
}

// merge sound without the removed countdown: a saved hudMergeCountdown draws nothing, the sound still plays
{
    const s = ctx.legendmod5;
    s.hudMergeSound = true; s.hudMergeCountdown = true;
    const sounds: string[] = [];
    ctx.application = { _lmOptSound: (k: string) => k, playSound: (k: string) => { sounds.push(k); } };
    let drawn = 0;
    const g = new Proxy({}, { get() { drawn++; return () => {}; }, set() { drawn++; return true; } });
    const cell = { id: 1, x: 0, y: 0, targetX: 0, targetY: 0, size: 200, targetSize: 200, isPlayerCell: true, isInView: () => true };
    const LM: Record<string, unknown> = { play: true, integrity: true, isLegendWorld: false, playerCells: [cell], playerCellsMulti: [] };
    const R = { scale: 1, getLegendWorldAttachedRenderPoint: (x: number, y: number, o: EdgeOut) => { o.x = x; o.y = y; return o; } };
    nowT = 100000;
    /* the accepted world updates are the merge timing state's input (the parser calls onWorldCommit) */
    MT.onWorldCommit(LM, LM.playerCells as unknown[]);
    H.frame(R, g, LM);
    cell.size = cell.targetSize = Math.sqrt(20000);
    LM.playerCells = [cell, { id: 2, x: 50, y: 0, targetX: 50, targetY: 0, size: cell.size, targetSize: cell.size, isPlayerCell: true, isInView: () => true }];
    nowT += 16; MT.onWorldCommit(LM, LM.playerCells as unknown[]); H.frame(R, g, LM);
    nowT += 5000; H.frame(R, g, LM);
    check('merge sound: not before the merge time', sounds.length === 0);
    nowT += MT.duration(200) * 1000; H.frame(R, g, LM);
    check('merge sound: plays once the cells can merge', sounds.length === 1 && sounds[0] === 'mergeReady');
    nowT += 5000; H.frame(R, g, LM);
    check('merge sound: once per split (not again while they stay ready)', sounds.length === 1);
    check('merge sound: no seconds drawn on the cells (old hudMergeCountdown value ignored)', drawn === 0);
    /* Expanding Land / LegendWorld: the server merges by the same rule, so the sound plays there too;
     * other servers (no agar.io host, not Expanding Land) stay silent */
    const playOn = (lm: Record<string, unknown>): number => {
        const c1 = { id: 1, x: 0, y: 0, targetX: 0, targetY: 0, size: 200, targetSize: 200, isPlayerCell: true, isInView: () => true };
        Object.assign(LM, lm, { playerCells: [c1] });
        sounds.length = 0; nowT += 100000; MT.onWorldCommit(LM, LM.playerCells as unknown[]); H.frame(R, g, LM);
        c1.size = c1.targetSize = Math.sqrt(20000);
        LM.playerCells = [c1, { id: 2, x: 50, y: 0, targetX: 50, targetY: 0, size: c1.size, targetSize: c1.size, isPlayerCell: true, isInView: () => true }];
        nowT += 16; MT.onWorldCommit(LM, LM.playerCells as unknown[]); H.frame(R, g, LM);
        nowT += MT.duration(200) * 1000 + 5000; H.frame(R, g, LM);
        return sounds.length;
    };
    check('merge sound: plays on Expanding Land (same merge rule), not on another server', playOn({ integrity: false, isLegendWorld: true }) === 1 && playOn({ integrity: false, isLegendWorld: false }) === 0);
    s.hudMergeSound = false; delete s.hudMergeCountdown; delete ctx.application;
    nowT = 0;
}

interface EdgeCanvasStub { style: { display?: string }; width: number; height: number; getContext(): Record<string, unknown> }
interface EdgeCanvasHolder { cv: EdgeCanvasStub; g: Record<string, unknown> & { fillStyle?: string } }
// the movement arrow on the world context, the edge arrows on their own canvas
let edgeCanvas: EdgeCanvasHolder | null = null; /* the module keeps the first edge canvas it made: later checks draw on it too */
{
    const s = ctx.legendmod5;
    const ops: Array<[string, ...unknown[]]> = [];
    const g: Record<string, unknown> & { fillStyle?: string } = { save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo(x: number, y: number) { ops.push(['m', x, y]); }, lineTo(x: number, y: number) { ops.push(['l', x, y]); },
        stroke() { ops.push(['s']); }, fill() { ops.push(['f']); }, translate() {}, rotate(a: number) { ops.push(['r', a]); }, setTransform() {}, clearRect() {},
        strokeText() {}, fillText(t: string) { ops.push(['t', t]); } };
    const edgeCv: EdgeCanvasStub = { style: {}, width: 0, height: 0, getContext: () => g };
    edgeCanvas = { cv: edgeCv, g };
    let made = 0;
    ctx.document = { body: { appendChild() {} }, getElementById: () => null, createElement: () => { made++; return edgeCv; } };
    const R = { scale: 1, camX: 0, camY: 0, canvasWidth: 1000, canvasHeight: 800, dpr: 1, canvas: { parentNode: { appendChild() {} } } };
    const LM = { play: true, playerCells: [{ x: 0, y: 0, size: 100 }], playerCellsMulti: [], cells: [] as unknown[], mapOffsetX: 0, mapOffsetY: 0 };
    s.hudMoveDir = true;
    check('movement arrow: the overlay canvas is asked for while playing (worldActive)', H.worldActive(LM) === true && H.worldActive({ play: false, playerCellsMulti: [] }) === false);
    for (let i = 0; i <= 30; i++) { nowT = 1000 + i * 16; LM.playerCells[0].x = i * 16; H.frame(R, g, LM); } /* 1000 units/s to the right */
    const strokes = ops.filter(o => o[0] === 's').length, last = ops.filter(o => o[0] === 'm').pop();
    check('movement arrow: drawn from the cells\' centre toward the movement', strokes > 0 && !!last && (last[1] as number) > LM.playerCells[0].x + 100 && Math.abs(last[2] as number) < 1e-6);
    ops.length = 0; s.hudMoveDir = false;
    s.hudEdgeThreats = true;
    LM.cells = [{ id: 7, x: 3000, y: 0, size: 200, nick: 'Big' }];
    H.frame(R, g, LM);
    check('threat arrow: a big cell off the screen gets an arrow on the edge canvas', made === 1 && edgeCv.style.display === 'block' && ops.some(o => o[0] === 'f') && ops.some(o => o[0] === 't' && o[1] === '4.00x'));
    s.hudEdgeThreats = false;
    H.frame(R, g, LM);
    check('edge arrows off: the canvas is hidden and its memory freed', edgeCv.style.display === 'none' && edgeCv.width === 0);
    ctx.document = { body: null, getElementById: () => null, createElement: () => ({ style: {} }) };
    nowT = 0;
}

// multibox (spec 10.8): an edge arrow toward each of our other players off the screen, in its slot colour.
// Which players and where is the core's (lmMbOffscreen, mb-camera-hud.js: developers/tests/mboffscreen.js
// checks it with the real code); here a stand-in list checks the drawing and the switches.
{
    const s = ctx.legendmod5;
    const arrows: Array<{ color: string; x: number; y: number; a: number }> = [], texts: Array<{ t: string; color: string }> = [];
    let fillStyle = '', rot = 0, at = [0, 0];
    /* the edge canvas the module made in the check above: record what is drawn on it */
    const g = edgeCanvas!.g, saved = Object.assign({}, g), cv = edgeCanvas!.cv;
    Object.assign(g, { moveTo() {}, lineTo() {}, stroke() {}, translate(x: number, y: number) { at = [x, y]; }, rotate(a: number) { rot = a; },
        fill() { arrows.push({ color: fillStyle, x: at[0], y: at[1], a: rot }); }, strokeText() {},
        fillText(t: string) { texts.push({ t, color: fillStyle }); } });
    Object.defineProperty(g, 'fillStyle', { configurable: true, get: () => fillStyle, set: (v: string) => { fillStyle = v; } });
    const R = { scale: 1, camX: 0, camY: 0, canvasWidth: 1000, canvasHeight: 800, dpr: 1, canvas: { parentNode: { appendChild() {} } } };
    const COLORS = { 1: '#FF2FD6', 2: '#00E5FF', 3: '#A855F7', 4: '#10B981', 5: '#FFB020', 6: '#FF5A36' };
    /* the core's result: screen places (CSS px) of the players off the screen, P2 right, P4 above */
    const OFF = { n: 2, list: [{ x: 3500, y: 400, slot: 2, color: COLORS[2], label: 'P2' }, { x: 500, y: -3600, slot: 4, color: COLORS[4], label: 'P4' }] };
    const asked: Array<[number, number, boolean]> = [];
    ctx.lmMbOffscreen = (w, h, dist) => { asked.push([w, h, dist]); return OFF; };
    const prevLM = ctx.legendmod;
    const LM: NonNullable<HudCtx['legendmod']> = { play: true, multiBoxPlayerExists: true, playerCells: [{ x: -3000, y: 0, size: 100 }], playerCellsMulti: [], cells: [], mapOffsetX: 0, mapOffsetY: 0 };
    ctx.legendmod = LM;
    const run = (): void => { arrows.length = 0; texts.length = 0; asked.length = 0; H.frame(R, null, LM); };
    const byColor = (c: string) => arrows.filter(a => a.color === c);
    s.hudEdgeTeammates = false; s.hudEdgeThreats = false; s.hudMoveDir = false;
    s.mbOffscreenArrows = true; s.mbOffscreenDistance = false;
    run();
    check('MB edge: with every HUD helper off, the Multibox switch alone draws an arrow for each off-screen player in its slot colour (P2 right, P4 top)',
        arrows.length === 2 && byColor(COLORS[2]).length === 1 && byColor(COLORS[4]).length === 1 &&
        near(byColor(COLORS[2])[0].a, 0) && near(byColor(COLORS[4])[0].a, -Math.PI / 2) && cv.style.display === 'block');
    check('MB edge: the core is asked with the screen size (CSS px) and the distance switch', asked.length === 1 && asked[0][0] === 1000 && asked[0][1] === 800 && asked[0][2] === false);
    check('MB edge: same arrow size and edge rule as the teammates (12 px, 26 px margin)', near(byColor(COLORS[2])[0].x, 1000 - 26) && near(byColor(COLORS[4])[0].y, 26));
    check('MB edge: labelled with the core\'s label in its colour', texts.some(t => t.t === 'P2' && t.color === COLORS[2]) && texts.some(t => t.t === 'P4' && t.color === COLORS[4]));
    s.mbOffscreenDistance = true;
    OFF.list[0].label = 'P2 3.0k';
    run();
    check('MB edge: the distance switch reaches the core and its label is drawn', asked[0][2] === true && texts.some(t => t.t === 'P2 3.0k'));
    OFF.list[0].label = 'P2'; s.mbOffscreenDistance = false;
    /* none off the screen: nothing drawn, the edge canvas hidden (no full-screen clear each frame) */
    OFF.n = 0;
    run();
    check('MB edge: no player off the screen, nothing drawn and the edge canvas hidden', arrows.length === 0 && cv.style.display === 'none' && cv.width === 0);
    OFF.n = 2;
    /* the switch off: the core is not asked and nothing is drawn */
    s.mbOffscreenArrows = false;
    run();
    check('MB edge: Multibox switch off, no own-player arrows and the core not asked', arrows.length === 0 && asked.length === 0);
    s.hudEdgeThreats = true;
    run();
    check('MB edge: Multibox switch off, another edge helper on: still no own-player arrows', arrows.length === 0 && asked.length === 0);
    s.hudEdgeThreats = false; s.mbOffscreenArrows = true;
    /* without multibox: never asked */
    LM.multiBoxPlayerExists = false;
    run();
    check('MB edge: not multiboxing, the core is not asked and nothing is drawn', arrows.length === 0 && asked.length === 0);
    ctx.application = { teamPlayers: [{ alive: true, x: 0, y: 5000, nick: 'mate', color: '#123456' }] };
    s.hudEdgeTeammates = true;
    run();
    check('MB edge: single player, only the teammate arrow as before', arrows.length === 1 && arrows[0].color === '#123456' && texts.length === 1 && texts[0].t === 'mate');
    LM.multiBoxPlayerExists = true;
    /* the team list dedup reads our units (lmMbUnits) and their nicks */
    const u2 = { number: 5, slotId: 2, player: true, nick: 'Unit2' }, u4 = { number: 7, slotId: 4, player: true };
    const lists = new Set<unknown[]>();
    ctx.lmMbUnits = out => { lists.add(out); out.length = 0; out.push(u2, u4); return out; };
    run();
    check('MB edge: with multibox, the teammate arrow is kept beside the own-player arrows', arrows.length === 3 && byColor('#123456').length === 1);
    /* our own players in the team list (same tag): only their P<n> arrow, no second teammate arrow.
     * The nick each spawned with: P1 LM.playerNick, a unit its sent nick, else its slot's profile nick */
    ctx.profiles = [{ nick: 'Main' }, { nick: 'Prof2' }, { nick: 'Prof3' }, { nick: 'Prof4' }];
    ctx.lmUnitProfileIdx = p => p.slotId - 1;
    LM.playerNick = 'MainNick';
    ctx.application.teamPlayers = [
        { alive: true, x: 3000, y: 10, nick: 'Unit2', color: '#222222' },   /* P2 (sent nick) */
        { alive: true, x: 10, y: -4000, nick: 'Prof4', color: '#444444' },  /* P4 (profile nick, none sent) */
        { alive: true, x: -3000, y: 10, nick: 'MainNick', color: '#111111' }, /* P1 */
        { alive: true, x: 0, y: 5000, nick: 'mate', color: '#123456' }      /* a real teammate */
    ];
    run();
    check('MB edge: an own unit in the team list gets only its P<n> arrow (sent nick and profile nick)',
        byColor('#222222').length === 0 && byColor('#444444').length === 0 && byColor('#111111').length === 0 &&
        byColor(COLORS[2]).length === 1 && byColor(COLORS[4]).length === 1 && !texts.some(t => t.t === 'Unit2' || t.t === 'Prof4' || t.t === 'MainNick'));
    check('MB edge: a real teammate with another nick keeps its arrow', byColor('#123456').length === 1 && texts.some(t => t.t === 'mate') && arrows.length === 3);
    run(); run();
    check('MB edge: the unit list is reused across frames', lists.size === 1);
    LM.multiBoxPlayerExists = false;
    run();
    check('MB edge: without multibox the same team list shows every teammate as before', arrows.length === 4 && byColor('#222222').length === 1 && byColor('#111111').length === 1);
    LM.multiBoxPlayerExists = true;
    delete ctx.profiles; delete ctx.lmUnitProfileIdx; delete LM.playerNick;
    delete ctx.application; delete ctx.lmMbUnits; delete ctx.lmMbOffscreen;
    s.hudEdgeTeammates = false; delete s.mbOffscreenArrows; delete s.mbOffscreenDistance;
    H.frame(R, null, LM);
    delete g.fillStyle; Object.assign(g, saved);
    ctx.legendmod = prevLM;
}

// all off: frame does nothing
{
    const s = ctx.legendmod5;
    Object.keys(s).forEach(k => { if (typeof s[k] === 'boolean') s[k] = false; });
    s.massFormat = 0;
    /* a saved value of the removed cell panel (an older script may still set it) does nothing */
    s.hudCellPanel = true;
    let touched = false;
    const LM = new Proxy({}, { get() { touched = true; return undefined; } });
    H.frame({}, null, LM);
    check('all options off (removed cell panel set): frame reads no game state', !touched);
}

console.log(fail ? fail + ' failed' : 'all HUD helper checks passed');
process.exit(fail ? 1 : 0);
