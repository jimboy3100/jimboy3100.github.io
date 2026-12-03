/* Multibox off-screen arrows (Settings > Multibox, mbOffscreenArrows / mbOffscreenDistance), with the
 * real code: lmMbOffscreen of engine/core/multibox/mb-camera-hud.js (which players, where on the
 * screen) over the real player registry and lifecycle state of mb-players.js (lmMbPlayers.unitState),
 * the stall rule of mb-food-dedup.js (_lmMbStalled), and the drawing of modules/hudhelpers.js on its
 * edge canvas (the 2D layer above the game canvas in Canvas2D and WebGL alike).
 *   - an off-screen living player gets one arrow on the edge toward it, in its slot colour, with P<n>;
 *   - an on-screen player, the one you control, a dead unit, a unit in RESET_WAIT, a stalled one, a
 *     unit whose orientation is not known yet, a Full Map tile and the in-game spectator get none;
 *   - the setting off, or no multibox: none, and the core is not asked;
 *   - the frame's own transform (camera, zoom) decides on / off the screen; a mirrored map is already
 *     in the drawn frame (a unit's place once its orientation is known), so its arrow points there;
 *   - with the distance on: "P2 3.0k", the label made again only when the distance changes;
 *   - nothing allocated per frame (entries reused), nothing drawn and the canvas hidden with none off.
 * node developers/tests/mboffscreen.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import i18n = require('./lib/i18n-env');
const { readSource: _lmReadSource } = sourcePaths;

let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const near = (a: number, b: number, e?: number): boolean => Math.abs(a - b) <= (e || 1e-6);

interface ArrowRec { color: string; x: number; y: number; a: number }
interface TextRec { t: string; color: string }
interface OffscreenEntry { slot: number; x: number; y: number; color: string; label: string }
interface OffscreenResult { n: number; list: OffscreenEntry[] }
interface UnitMock {
    number: number;
    slotId?: number;
    player: boolean;
    active: boolean;
    connectionGeneration?: number;
    _lmLife?: number;
    _lmResetGen?: number;
    socket: { readyState: number };
    isSocketOpen(): boolean;
    connectionOpened?: boolean;
    ready?: boolean;
    stamp?: () => number;
    playerCellIDs: number[];
    playerX: number;
    playerY: number;
    playerSize?: number;
    playerMass?: number;
    cells: Array<{ x: number; y: number; size: number }>;
    getOwnPlayerCells(): Array<{ x: number; y: number; size: number }>;
    transformReady: () => boolean;
    _lmWorldStamp?: () => number;
}
interface OffscreenCtx {
    console: Console;
    Math: Math;
    Number: NumberConstructor;
    JSON: JSON;
    Map: MapConstructor;
    Set: SetConstructor;
    Array: ArrayConstructor;
    Object: ObjectConstructor;
    String: StringConstructor;
    Date: DateConstructor;
    isFinite: typeof isFinite;
    performance: { now(): number };
    localStorage: { getItem(): null; setItem(): void };
    setInterval: () => number;
    clearInterval: () => void;
    window?: OffscreenCtx;
    document?: { body: { appendChild(): void }; getElementById(): null; createElement(): typeof edgeCv };
    LMHudHelpers?: { frame(r: typeof R, n: null, lm: typeof LM): void };
    lmMbPlayers?: {
        ST: { ALIVE: unknown; RESET_WAIT: unknown };
        slots: Record<number, UnitMock | null>;
        bySource: Map<number, UnitMock>;
        _rebuild(): void;
        unitState(p: unknown): unknown;
    };
    LM_MB_RING_DEFAULT_COLORS?: Record<number, string>;
    drawRender?: typeof R;
    legendmod?: typeof LM;
    legendmod5?: { mbOffscreenArrows: boolean; mbOffscreenDistance: boolean };
    spects?: UnitMock[];
    multiboxPlayerEnabled?: number | null;
    lmMbOffscreen?: (w: number, h: number, d: boolean) => OffscreenResult;
    defaultSettings?: Record<string, string>;
}

const ctx: OffscreenCtx = { console, Math, Number, JSON, Map, Set, Array, Object, String, Date, isFinite, performance: { now: () => 0 },
    localStorage: { getItem: () => null, setItem() {} }, setInterval: () => 0, clearInterval() {} };
ctx.window = ctx;
vm.createContext(ctx);
i18n(ctx);
const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
/* the registry and lifecycle state (whole file), the camera / HUD core (whole file) */
vm.runInContext(read('LMexpress/engine/core/multibox/mb-players.js'), ctx);
vm.runInContext(read('LMexpress/engine/core/multibox/mb-camera-hud.js'), ctx);
/* the stall rule of the camera and the hide step */
{
    const g = read('LMexpress/engine/core/multibox/mb-ghosts.js'), fd = read('LMexpress/engine/core/multibox/mb-food-dedup.js');
    const st = /\nvar LM_MB_STALL_MS = [^\n]*/.exec(g), a = fd.indexOf('\nfunction _lmMbStalled(');
    if (!st || a < 0) throw new Error('missing LM_MB_STALL_MS / _lmMbStalled');
    vm.runInContext(st[0] + fd.slice(a, fd.indexOf('\n}\n', a) + 3), ctx);
}
/* the HUD module draws on its own edge canvas: record it */
const arrows: ArrowRec[] = [], texts: TextRec[] = [];
let fillStyle = '', rot = 0, at: [number, number] = [0, 0], clears = 0;
const g2: {
    save(): void; restore(): void; beginPath(): void; closePath(): void; moveTo(): void; lineTo(): void; stroke(): void; setTransform(): void;
    clearRect(): void; translate(x: number, y: number): void; rotate(a: number): void; strokeText(): void;
    fill(): void; fillText(t: string): void;
    fillStyle?: string;
} = {
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, stroke() {}, setTransform() {},
    clearRect() { clears++; }, translate(x, y) { at = [x, y]; }, rotate(a) { rot = a; }, strokeText() {},
    fill() { arrows.push({ color: fillStyle, x: at[0], y: at[1], a: rot }); }, fillText(t) { texts.push({ t, color: fillStyle }); }
};
Object.defineProperty(g2, 'fillStyle', { configurable: true, get: () => fillStyle, set: (v: string) => { fillStyle = v; } });
const edgeCv = { style: {} as Record<string, string>, width: 0, height: 0, getContext: () => g2 };
let made = 0;
ctx.document = { body: { appendChild() {} }, getElementById: () => null, createElement: () => { made++; return edgeCv; } };
vm.runInContext(read('LMexpress/modules/hudhelpers.js'), ctx);
const H = ctx.LMHudHelpers!, reg = ctx.lmMbPlayers!, COLORS = ctx.LM_MB_RING_DEFAULT_COLORS!;

/* the scene: a 1000 x 800 screen around (0, 0) at zoom 1; P1 at (-300, 0), on the screen */
const R = { scale: 1, camX: 0, camY: 0, canvasWidth: 1000, canvasHeight: 800, dpr: 1, canvas: { parentNode: { appendChild() {} } } };
ctx.drawRender = R;
const LM = { play: true, _lmConnState: 'open', multiBoxPlayerExists: true, playerCells: [{ x: -300, y: 0, size: 100 }], playerCellsMulti: [], cells: [],
    viewXTrue: -300, viewYTrue: 0, playerX: 0, playerY: 0, playerSize: 100, playerMass: 100, viewScale: 1, canvasWidth: 1000, canvasHeight: 800, mapOffsetX: 0, mapOffsetY: 0 };
ctx.legendmod = LM;
const S = ctx.legendmod5 = { mbOffscreenArrows: true as boolean, mbOffscreenDistance: false as boolean };
/* a living unit as spect.js keeps it: open socket, a life, own cells, its place known (transformReady) */
const unit = (number: number, slotId: number, x: number, y: number): UnitMock => ({ number, slotId, player: true, active: true, connectionGeneration: 1, _lmLife: 1,
    socket: { readyState: 1 }, isSocketOpen() { return true; }, connectionOpened: true, ready: true, stamp: () => Date.now(),
    playerCellIDs: [number * 10], playerX: x, playerY: y, playerSize: 100, playerMass: 100,
    cells: [{ x, y, size: 100 }], getOwnPlayerCells() { return this.cells; }, transformReady() { return !!this.ready; },
    _lmWorldStamp() { return this.stamp!(); } });
const move = (u: UnitMock, x: number, y: number) => { u.playerX = x; u.playerY = y; u.cells[0].x = x; u.cells[0].y = y; };
const u2 = unit(5, 2, 3000, 0), u3 = unit(6, 3, 100, 100), u4 = unit(7, 4, 0, -4000);
/* a Full Map tile and the in-game spectator: spect.js connections with player false, never in a slot */
const tile: UnitMock = { number: 16, player: false, active: true, socket: { readyState: 1 }, isSocketOpen: () => true, connectionOpened: true,
    playerCellIDs: [1], playerX: -5000, playerY: 0, cells: [{ x: -5000, y: 0, size: 100 }], getOwnPlayerCells() { return this.cells; }, transformReady: () => true };
const spectator: UnitMock = Object.assign({}, tile, { number: 17, playerX: 0, playerY: 5000, cells: [{ x: 0, y: 5000, size: 100 }] });
const seat = (...us: UnitMock[]) => {
    for (let i = 2; i <= 6; i++) reg.slots[i] = null;
    reg.bySource.clear();
    for (const u of us) { reg.slots[u.slotId!] = u; reg.bySource.set(u.number, u); }
    reg._rebuild();
};
ctx.spects = [u2, u3, u4, tile, spectator];
seat(u2, u3, u4);
ctx.multiboxPlayerEnabled = null; /* P1 controlled */

const core = (): OffscreenResult => ctx.lmMbOffscreen!(1000, 800, !!S.mbOffscreenDistance);
const slots = (o: OffscreenResult) => o.list.slice(0, o.n).map(m => m.slot).sort().join();
const run = () => { arrows.length = 0; texts.length = 0; H.frame(R, null, LM); };
const byColor = (c: string) => arrows.filter(a => a.color === c);

/* the settings: on by default, the distance off (Settings > Multibox) */
{
    const ms = read('LMexpress/engine/core/settings/map-settings.js');
    check('defaults: mbOffscreenArrows on, mbOffscreenDistance off', /\n    mbOffscreenArrows: true,/.test(ms) && /\n    mbOffscreenDistance: false,/.test(ms));
}
check('scene: the registry states (P1 and the units ALIVE, the tile and the spectator not)',
    reg.unitState(LM) === reg.ST.ALIVE && reg.unitState(u2) === reg.ST.ALIVE && reg.unitState(tile) !== reg.ST.ALIVE && reg.unitState(spectator) !== reg.ST.ALIVE);

/* 1. off-screen players get a marker on the edge toward them, an on-screen one none */
let o = core();
check('core: P2 (right) and P4 (above) are off the screen, P3 on it, P1 controlled: P2 and P4 only', slots(o) === '2,4');
const m2 = o.list.find(m => m.slot === 2)!, m4 = o.list.find(m => m.slot === 4)!;
check('core: screen places through the frame transform ((x - camX) * zoom + w / 2)', near(m2.x, 3500) && near(m2.y, 400) && near(m4.x, 500) && near(m4.y, -3600));
check('core: the slot colour the ring and the minimap dot use, label P<n>', m2.color === COLORS[2] && m4.color === COLORS[4] && m2.label === 'P2' && m4.label === 'P4');
/* the colours chosen in the theme (Theme > Basic theming), read through lmMbSlotColor as the ring */
{
    ctx.defaultSettings = { mbRingColorP4: '#0a0b0c', mbRingColorP2: 'bad' };
    const ot = core(), t2 = ot.list.find(m => m.slot === 2), t4 = ot.list.find(m => m.slot === 4);
    check('core: the slot colour chosen in the theme (P4), the default for an invalid one (P2)', !!t2 && !!t4 && t4.color === '#0a0b0c' && t2.color === COLORS[2]);
    delete ctx.defaultSettings;
}
o = core();
run();
check('drawn: one arrow each, P2 on the right edge pointing right, P4 on the top edge pointing up',
    arrows.length === 2 && near(byColor(COLORS[2])[0].a, 0) && near(byColor(COLORS[2])[0].x, 1000 - 26) &&
    near(byColor(COLORS[4])[0].a, -Math.PI / 2) && near(byColor(COLORS[4])[0].y, 26));
check('drawn: labels in the slot colour', texts.some(t => t.t === 'P2' && t.color === COLORS[2]) && texts.some(t => t.t === 'P4' && t.color === COLORS[4]) && !texts.some(t => t.t === 'P3'));
check('drawn: on the edge canvas (shown), made once', made === 1 && edgeCv.style.display === 'block');

/* 2. the player you control gets none; P1 off the screen gets one when a unit is controlled */
ctx.multiboxPlayerEnabled = 5;
LM.viewXTrue = LM.playerCells[0].x = -3000;
o = core();
check('controlling P2: P2 none, P1 (left) one, pointing left', slots(o) === '1,4' && o.list.find(m => m.slot === 1)!.x < 0);
run();
check('drawn: P1 arrow on the left edge in its colour', byColor(COLORS[1]).length === 1 && near(Math.abs(byColor(COLORS[1])[0].a), Math.PI) && near(byColor(COLORS[1])[0].x, 26));
LM.play = false;
check('P1 not playing: none for P1', slots(core()) === '4');
LM.play = true;
ctx.multiboxPlayerEnabled = null;
LM.viewXTrue = LM.playerCells[0].x = -300;

/* 3. dead, RESET_WAIT, stalled, orientation unknown: none */
u4.active = false;
check('a dead unit: none', slots(core()) === '2');
u4.active = true; u4._lmResetGen = 1;
check('a unit in RESET_WAIT (unitState, not only alive): none', reg.unitState(u4) === reg.ST.RESET_WAIT && slots(core()) === '2');
delete u4._lmResetGen; u4.socket = { readyState: 3 }; u4.isSocketOpen = () => false;
check('a unit whose socket closed (RECONNECTING): none', slots(core()) === '2');
u4.socket = { readyState: 1 }; u4.isSocketOpen = () => true;
u4.stamp = () => Date.now() - 5000;
check('a stalled unit (no world update for 5 s): none', slots(core()) === '2');
u4.stamp = () => Date.now();
u4.ready = false;
check('a unit whose orientation is not known yet (PROVISIONAL): none', slots(core()) === '2');
u4.ready = true;
check('all back: P2 and P4', slots(core()) === '2,4');

/* 4. Full Map tiles and the in-game spectator: none, also through the spects fallback (no registry) */
seat();
check('no registry (an older spect.js): the spects fallback still skips the tile and the spectator', ctx.spects.length === 5 && !/16|17/.test(slots(core())) && core().n === 2);
seat(u2, u3, u4);
check('the registry back: P2 and P4 only', slots(core()) === '2,4');

/* 5. the setting off, or no multibox: none and the core not asked */
let asked = 0;
const realCore = ctx.lmMbOffscreen!;
ctx.lmMbOffscreen = (w, h, d) => { asked++; return realCore(w, h, d); };
S.mbOffscreenArrows = false;
run();
check('setting off: no arrow, the core not asked, the edge canvas hidden', arrows.length === 0 && asked === 0 && edgeCv.style.display === 'none');
S.mbOffscreenArrows = true;
LM.multiBoxPlayerExists = false;
run();
check('not multiboxing: no arrow, the core not asked', arrows.length === 0 && asked === 0 && realCore(1000, 800, false).n === 0);
LM.multiBoxPlayerExists = true;
ctx.lmMbOffscreen = realCore;

/* 6. nothing off the screen: nothing drawn, no clear, the canvas stays hidden */
move(u2, 300, 0); move(u4, 0, -300);
run();
const c0 = clears;
run(); run();
check('none off the screen: nothing drawn, no clear of the edge canvas, hidden', arrows.length === 0 && clears === c0 && edgeCv.style.display === 'none');
move(u2, 3000, 0); move(u4, 0, -4000);

/* 7. the frame's transform: zoom and camera decide on / off the screen */
LM.viewScale = 0.1;
check('zoomed out (0.1): P2 at 3000 and P4 at 4000 fit on the screen, none', core().n === 0);
LM.viewScale = 1;
R.camX = 2800;
o = core();
check('camera moved right (camX 2800): P2 on the screen now, P3 (at 100) off the left edge',
    slots(o) === '3,4' && o.list.find(m => m.slot === 3)!.x < 0 && near(o.list.find(m => m.slot === 2 || m.slot === 3)!.x, 100 - 2800 + 500));
R.camX = 0;

/* 8. a mirrored map: the unit's place in the drawn frame (spect.js translates it once its orientation
 * is known), so its arrow points where it is drawn, not where its own server's raw x would be */
u2.ready = false;
move(u2, -3000, 0); /* the mirrored map: drawn on the left (its raw x on its own server: +3000) */
check('mirrored: before its orientation is known, no arrow (no guessed side)', slots(core()) === '4');
u2.ready = true;
run();
check('mirrored: the arrow points to the drawn (mirrored) side, left', byColor(COLORS[2]).length === 1 && near(Math.abs(byColor(COLORS[2])[0].a), Math.PI) && near(byColor(COLORS[2])[0].x, 26));
move(u2, 3000, 0);

/* 9. distance labels, made again only when the distance moves */
S.mbOffscreenDistance = true;
LM.viewXTrue = LM.playerCells[0].x = 0;
o = core();
const lab2 = o.list.find(m => m.slot === 2)!.label;
check('distance: from the player you control (P1 at 0, 0): "P2 3.0k", "P4 4.0k"', lab2 === 'P2 3.0k' && o.list.find(m => m.slot === 4)!.label === 'P4 4.0k');
move(u2, 3020, 0);
check('distance: the same 100-unit step keeps the same string', core().list.find(m => m.slot === 2)!.label === lab2);
move(u2, 650, 0);
check('distance: under 1000 in units', core().list.find(m => m.slot === 2)!.label === 'P2 700');
move(u2, 3000, 0);
run();
check('drawn: the label with the distance', texts.some(t => t.t === 'P2 3.0k'));
S.mbOffscreenDistance = false;
check('distance off: the plain label again', core().list.find(m => m.slot === 2)!.label === 'P2');

/* 10. nothing allocated per frame: the result and its entries are the same objects */
const r1 = core(), e1 = r1.list[0], len = r1.list.length;
const r2 = core();
check('reused: the same result and entries each frame, the list does not grow', r1 === r2 && r2.list[0] === e1 && r2.list.length === len);

/* 11. the off-screen test: the centre, not the edge of the cells */
move(u2, 560, 0); /* centre at x 1060 on screen, cells reaching back on screen */
check('the centre decides: a centre just past the edge gets an arrow', slots(core()) === '2,4');
move(u2, 3000, 0);

console.log(fail ? fail + ' FAILED' : 'all multibox off-screen arrow checks passed');
process.exit(fail ? 1 : 0);
