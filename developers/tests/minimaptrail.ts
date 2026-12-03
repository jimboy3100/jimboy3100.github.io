/* Minimap trail (Settings > Minimap, showMiniMapTrail) with the real code of ogario/ogario.v4.js:
 * the setting (off by default, a boolean, in the Minimap group under Show minimap), the drawing of
 * the last ~60 s of the own path on the minimap and its reset (not playing, map size change, jump,
 * switched off); with multibox units: the trail is P1's path in P1's colour, and a dot for P1 and
 * each placed unit in its slot colour (lmMbMiniMapMarkers), the controlled one marked; with the
 * setting each unit's own trail by the same rule in its slot colour, kept by slot (death, jump,
 * slot removal, flip, setting off).
 * node developers/tests/minimaptrail.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
const { readSource: _lmReadSource } = sourcePaths;

const main = _lmReadSource('ogario/ogario.v4.js');
const cut = (a: string, b: string): string => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in ogario.v4.js: ' + a); return main.slice(i, j); };
let fail = 0;
const check = (n: string, c: boolean, extra?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || extra === undefined ? '' : '  [' + extra + ']')); if (!c) fail++; };

/* the setting: default, value check */
const ctx: {
    console: Console;
    JSON: JSON;
    Math: Math;
    Date: DateConstructor;
    Object: ObjectConstructor;
    Array: ArrayConstructor;
    Number: NumberConstructor;
    String: StringConstructor;
    isFinite: typeof isFinite;
    setTimeout(): void;
    clearTimeout(): void;
    window?: unknown;
    localStorage: { getItem(): null; setItem(): void; removeItem(): void };
    LM_SETTINGS_DEFAULTS?: { showMiniMapTrail: boolean };
    lmSettingValue?: (k: string, v: unknown) => unknown;
} = { console, JSON, Math, Date, Object, Array, Number, String, isFinite, setTimeout() { }, clearTimeout() { },
    localStorage: { getItem: () => null, setItem() { }, removeItem() { } } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(cut('function readLocalStorageJSON(', '/* ─── Persistent Skin & Audio Storage'), ctx);
vm.runInContext(cut('var themePresets = {', 'var defaultSettings = {'), ctx);
vm.runInContext(cut('var defaultSettings = {', 'cimg2 = new Image;'), ctx);
vm.runInContext(cut('var defaultmapsettings = {', '/* ─── §3.3 profiles'), ctx);
const D = ctx.LM_SETTINGS_DEFAULTS!, V = ctx.lmSettingValue!;
check('showMiniMapTrail is a setting, off by default', D.showMiniMapTrail === false);
check('a saved value is read (true / "true" kept, other types refused)', V('showMiniMapTrail', true) === true && V('showMiniMapTrail', 'true') === true && V('showMiniMapTrail', 5) === undefined);
check('its switch is in Settings > Minimap', /this\.addOptions\(\[[^\]]*"showMiniMapTrail"[^\]]*\], "miniMapGroup"\)/.test(main));
check('it depends on Show minimap', /showMiniMap: \[[^\]]*'showMiniMapTrail'/.test(main));

interface MiniApp {
    miniMapCtx?: { ops: MiniOp[] };
    _lmTrail: Array<{ x: number; y: number }>;
    _lmTrailMap?: number;
}
type MiniOp = 'save' | 'restore' | 'begin' | ['M' | 'L', number, number] | ['stroke', string, number];
/* the drawing block of the minimap draw (r, l: map offset, n: scale) */
const drawSrc = cut('/* optional own trail: a point every 500 ms', '/* multibox: a dot for each of our players');
const drawRaw = new Function('defaultmapsettings', 'defaultSettings', 'ogario', 'LM', 'Date', 'r', 'l', 'n', 'lmMbSlotColor', 'lmMiniMapTrail', 'LM_MINIMAP_TRAIL_MS', drawSrc) as
    (this: MiniApp, s: unknown, t: unknown, o: unknown, lm: unknown, d: unknown, r: number, l: number, n: number, c: unknown, h1: unknown, h2: unknown) => void;
/* the one trail rule (lmMiniMapTrail) the minimap draw shares with the units' trails */
const H = vm.runInNewContext(cut('var LM_MINIMAP_TRAIL_MS', "/* The units' minimap trails") + '; ({ lmMiniMapTrail, LM_MINIMAP_TRAIL_MS, LM_MINIMAP_TRAIL_MAX })', { Math }) as
    { lmMiniMapTrail: unknown; LM_MINIMAP_TRAIL_MS: number; LM_MINIMAP_TRAIL_MAX: number };
function draw(this: MiniApp, s: unknown, t: unknown, o: unknown, lm: unknown, d: unknown, r: number, l: number, n: number, c?: unknown) {
    return drawRaw.call(this, s, t, o, lm, d, r, l, n, c, H.lmMiniMapTrail, H.LM_MINIMAP_TRAIL_MS);
}
check('the trail rule: a point every 500 ms, at most 120', H.LM_MINIMAP_TRAIL_MS === 500 && H.LM_MINIMAP_TRAIL_MAX === 120);
/* the slot colours and their one reader (lmMbSlotColor), reading the theme the draw gets (theme below) */
const slotCtx: { defaultSettings: Record<string, string> | null; C?: Record<number, string>; f?: (slot: number, def?: string) => string } = { defaultSettings: null };
vm.runInNewContext(cut('var LM_MB_RING_DEFAULT_COLORS', 'var LM_MB_RING_SIZE') + '; this.C = LM_MB_RING_DEFAULT_COLORS; this.f = lmMbSlotColor;', slotCtx);
const COLORS = slotCtx.C!;
function makeCtx() {
    const ops: MiniOp[] = [];
    return {
        ops, strokeStyle: '', globalAlpha: 1,
        save() { ops.push('save'); }, restore() { ops.push('restore'); }, beginPath() { ops.push('begin'); },
        moveTo(x: number, y: number) { ops.push(['M', x, y]); }, lineTo(x: number, y: number) { ops.push(['L', x, y]); },
        stroke(this: { strokeStyle: string; globalAlpha: number }) { ops.push(['stroke', this.strokeStyle, this.globalAlpha]); }
    };
}
let now = 100000;
const clock = { now: () => now };
const app: MiniApp = { miniMapCtx: makeCtx(), _lmTrail: [] };
const set = { showMiniMapTrail: true };
const theme: Record<string, string> = { miniMapMyCellColor: '#abcdef' };
slotCtx.defaultSettings = theme;
const og = { play: true, playerX: 0, playerY: 0 };
const LM = { mapSize: 14142 };
const frame = () => draw.call(app, set, theme, og, LM, clock, 7071, 7071, 0.01);

frame();
check('the first frame on a map only notes the map size', app._lmTrail.length === 0 && app._lmTrailMap === 14142);
frame();
check('first point stored, nothing drawn from a single point', app._lmTrail.length === 1 && !app.miniMapCtx!.ops.some(o => Array.isArray(o) && o[0] === 'stroke'));
for (let i = 1; i <= 5; i++) { now += 500; og.playerX = i * 100; frame(); }
check('a point every 500 ms', app._lmTrail.length === 6);
now += 100; og.playerX = 650; app.miniMapCtx = makeCtx(); frame();
check('no point between the 500 ms steps', app._lmTrail.length === 6);
const ops = app.miniMapCtx!.ops;
const st = ops.find((o): o is ['stroke', string, number] => Array.isArray(o) && o[0] === 'stroke');
const lines = ops.filter((o): o is ['L', number, number] => Array.isArray(o) && o[0] === 'L');
const moveOp = ops.find((o): o is ['M', number, number] => Array.isArray(o) && o[0] === 'M')!;
check('the path is drawn in the own dot colour, half transparent', !!st && st[1] === '#abcdef' && st[2] === 0.45 && ops[0] === 'save' && ops[ops.length - 1] === 'restore');
check('the line starts at the oldest point and ends at the player', moveOp[1] === (0 + 7071) * 0.01 && Math.abs(lines[lines.length - 1][1] - (650 + 7071) * 0.01) < 1e-9);
for (let i = 0; i < 200; i++) { now += 500; og.playerX = 650 + i; frame(); }
check('at most 120 points (~60 s)', app._lmTrail.length === 120);

now += 500; og.playerX = 650 + 200 + 5000; frame();
check('a jump (respawn, multibox swap) starts a new trail', app._lmTrail.length === 1);
og.play = false; frame();
check('cleared when not playing (death, spectating)', app._lmTrail.length === 0);
og.play = true; now += 500; frame(); now += 500; og.playerX += 10; frame();
LM.mapSize = 7000; frame();
check('cleared on a map size change (other server)', app._lmTrail.length === 0);
set.showMiniMapTrail = false; app.miniMapCtx = makeCtx(); now += 500; frame();
check('off: nothing stored or drawn', app._lmTrail.length === 0 && app.miniMapCtx!.ops.length === 0);

/* switching it off empties the stored path (the case of setSettings) */
const caseSrc = cut("case 'showMiniMapTrail':", 'break;');
const onSet = new Function('id', 'checked', 'lmMbTrailsClear', 'switch (id) { ' + caseSrc + 'break; }') as
    (this: MiniApp, id: string, checked: boolean, clearFn?: () => void) => void;
const app2: MiniApp = { _lmTrail: [{ x: 1, y: 1 }, { x: 2, y: 2 }] };
onSet.call(app2, 'showMiniMapTrail', true);
const keptOn = app2._lmTrail.length === 2;
onSet.call(app2, 'showMiniMapTrail', false);
check('switched off: the stored path is emptied (kept while on)', keptOn && app2._lmTrail.length === 0);

/* multibox: the trail is P1's own path (the camera may be on a unit or between the players) */
{
    set.showMiniMapTrail = true;
    const lmM = { mapSize: 14142, multiBoxPlayerExists: true };
    const o = { play: true, playerX: 3000, playerY: 3000, playerCells: [{ x: 100, y: 0, size: 50 }], viewXTrue: 100, viewYTrue: 0 };
    const app3: MiniApp = { miniMapCtx: makeCtx(), _lmTrail: [] };
    const f3 = () => draw.call(app3, set, theme, o, lmM, clock, 7071, 7071, 0.01, slotCtx.f);
    f3();
    for (let i = 1; i <= 4; i++) { now += 500; o.viewXTrue = 100 + i * 50; f3(); }
    check('multibox: the trail follows P1 (not the camera centre)', app3._lmTrail.length === 4 && app3._lmTrail.every((p, i) => p.x === 150 + i * 50 && p.y === 0));
    now += 500; o.playerX = -6000; o.viewXTrue = 400; app3.miniMapCtx = makeCtx(); f3();
    const st3 = app3.miniMapCtx!.ops.find((x): x is ['stroke', string, number] => Array.isArray(x) && x[0] === 'stroke');
    const ln3 = app3.miniMapCtx!.ops.filter((x): x is ['L', number, number] => Array.isArray(x) && x[0] === 'L');
    check('multibox: the camera jumping to a unit far away keeps the trail', app3._lmTrail.length === 5);
    check('multibox: the trail is drawn in P1\'s colour and ends at P1', !!st3 && st3[1] === COLORS[1] && Math.abs(ln3[ln3.length - 1][1] - (400 + 7071) * 0.01) < 1e-9);
    theme.mbRingColorP1 = '#0a0b0c'; now += 500; o.viewXTrue = 450; app3.miniMapCtx = makeCtx(); f3();
    const st4 = app3.miniMapCtx!.ops.find((x): x is ['stroke', string, number] => Array.isArray(x) && x[0] === 'stroke');
    delete theme.mbRingColorP1;
    check('multibox: the trail takes P1\'s colour chosen in the theme (lmMbSlotColor)', !!st4 && st4[1] === '#0a0b0c', st4 && st4[1]);
    o.play = false; o.playerCells = []; f3();
    check('multibox: P1 dead: its trail is cleared as before', app3._lmTrail.length === 0);
}

/* multibox: a dot for each of our players (lmMbMiniMapMarkers) with the real camera helpers */
{
    interface DotOp { x: number; y: number; r: number; stroke: string | false; fill: string | null }
    const mctx: {
        console: Console; Math: Math; Number: NumberConstructor; Infinity: number; NaN: number; isFinite: typeof isFinite;
        window?: unknown;
        spects: Array<Record<string, unknown>>;
        legendmod?: Record<string, unknown>;
        defaultSettings?: Record<string, string>;
        multiboxPlayerEnabled?: number | null;
        LM_MB_RING_DEFAULT_COLORS?: Record<number, string>;
        lmMbMiniMapMarkers?: (c: unknown, ox: number, oy: number, sc: number, th: Record<string, unknown>, trail?: boolean) => boolean;
    } = { console, Math, Number, Infinity, NaN, isFinite, spects: [] };
    mctx.window = mctx;
    vm.createContext(mctx);
    vm.runInContext(cut('var LM_MB_RING_DEFAULT_COLORS', 'var LM_MB_RING_SIZE'), mctx);
    vm.runInContext(cut('var LM_MB_CAMERA_NEAR = ', '/* OgVer set above'), mctx);
    vm.runInContext('var spects = []; function getActiveSpect(n) { for (var i = 0; i < spects.length; i++) if (spects[i] && spects[i].number === n && spects[i].player !== false) return spects[i]; return null; }', mctx);
    const lm = { multiBoxPlayerExists: true, play: true, playerCells: [{ x: 10, y: 20, size: 40 }], viewXTrue: 10, viewYTrue: 20 };
    mctx.legendmod = lm;
    const unit = (number: number, x: number, y: number, o?: Record<string, unknown>) => Object.assign({ number, player: true, active: true, playerCellIDs: [1], playerX: x, playerY: y, playerSize: 30,
        transformReady: () => true, getOwnPlayerCells() { return (this as { playerCellIDs: number[] }).playerCellIDs.length ? [{ x, y, size: 30 }] : []; } }, o || {});
    /* unit numbers 5, 2, 18 (slots: 2 -> P2, 5 -> P3, 18 -> P4), 7 a Full Map spectator with cells */
    mctx.spects.push(unit(5, 500, 600), unit(18, 900, 900, { playerCellIDs: [] }), { number: 7, player: false, active: true, playerCellIDs: [1], playerX: -500, playerY: 0, getOwnPlayerCells: () => [{ x: -500, y: 0, size: 30 }] }, unit(2, 200, 300));
    const th = { miniMapMyCellSize: 5, miniMapMyCellStrokeSize: 2, miniMapMyCellStrokeColor: '#ffffff', miniMapMyCellColor: '#abcdef' };
    const dots = () => {
        const ops: DotOp[] = [];
        let cur: DotOp | null = null;
        const c = {
            strokeStyle: '', fillStyle: '',
            beginPath() { cur = { x: 0, y: 0, r: 0, stroke: false, fill: null }; }, closePath() { }, arc(x: number, y: number, rad: number) { cur!.x = x; cur!.y = y; cur!.r = rad; },
            stroke() { cur!.stroke = this.strokeStyle; }, fill() { cur!.fill = this.fillStyle; ops.push(cur!); }
        };
        const drawn = mctx.lmMbMiniMapMarkers!(c, 7071, 7071, 0.01, th);
        return { drawn, ops };
    };
    const at = (x: number) => (x + 7071) * 0.01;
    mctx.multiboxPlayerEnabled = 5;
    let d = dots();
    const byX = (x: number) => d.ops.filter((o) => Math.abs(o.x - at(x)) < 1e-9);
    check('multibox: one dot for P1 and for each placed unit (no dead unit, no spectator)', d.drawn && d.ops.length === 3 && byX(10).length === 1 && byX(200).length === 1 && byX(500).length === 1);
    check('multibox: each dot in its slot colour (P1 #FF2FD6, unit 2 = P2 #00E5FF, unit 5 = P3 #A855F7)', byX(10)[0].fill === '#FF2FD6' && byX(200)[0].fill === '#00E5FF' && byX(500)[0].fill === '#A855F7');
    check('multibox: the player you control drawn last, full size with the own dot\'s stroke; the others smaller', d.ops[2] === byX(500)[0] && d.ops[2].r === 5 && d.ops[2].stroke === '#ffffff' && byX(10)[0].r === 3.75 && !byX(10)[0].stroke && !byX(200)[0].stroke);
    check('multibox: the palette has six slot colours', ['#FF2FD6', '#00E5FF', '#A855F7', '#10B981', '#FFB020', '#FF5A36'].every((c, i) => mctx.LM_MB_RING_DEFAULT_COLORS![i + 1] === c));
    mctx.defaultSettings = { mbRingColorP3: '#010203', mbRingColorP2: 'nope' };
    d = dots();
    check('multibox: the dots take the slot colours chosen in the theme (P3), the default for an invalid one (P2)', byX(500)[0].fill === '#010203' && byX(200)[0].fill === '#00E5FF' && byX(10)[0].fill === '#FF2FD6');
    delete mctx.defaultSettings;
    mctx.multiboxPlayerEnabled = null;
    d = dots();
    check('multibox, P1 controlled: P1 is the full-size dot', d.ops.length === 3 && d.ops[2].fill === '#FF2FD6' && d.ops[2].r === 5);
    lm.playerCells = []; lm.play = false;
    d = dots();
    check('multibox, P1 dead: the units keep their dots', d.drawn && d.ops.length === 2 && d.ops.every((o) => o.fill !== '#FF2FD6'));
    mctx.spects.length = 0;
    d = dots();
    check('nobody placed: nothing drawn, the own dot is drawn as before', !d.drawn && d.ops.length === 0);
    lm.multiBoxPlayerExists = false; lm.playerCells = [{ x: 1, y: 1, size: 9 }];
    d = dots();
    check('no multibox: nothing drawn here (the own dot as before)', !d.drawn && d.ops.length === 0);
    const dotSrc = cut('/* multibox: a dot for each of our players', 'if (this.teamPlayers.length) {');
    check('the minimap draws the own dot only when no multibox dot was drawn (the trail setting passed for the units)', /if \(!lmMbMiniMapMarkers\(this\.miniMapCtx, r, l, n, defaultSettings, defaultmapsettings\.showMiniMapTrail\)\) \{/.test(dotSrc));
}

/* multibox: a trail for each of our players (spec §9.18 / §10.8), sampled where its dot is
 * (lmMbMiniMapMarkers, lmMbCameraBox) by the same rule as P1's (lmMiniMapTrail), in its slot
 * colour, kept by slot (lmMbPlayers: P4 stays P4 without P3), under all the dots */
{
    let tnow = 500000;
    interface UnitSlotRec {
        p: unknown;
        pts: Array<{ x: number; y: number }>;
    }
    interface TrailDotOp { dot?: number; fill?: string | null; trail?: string; alpha?: number; from?: number }
    interface UnitMock {
        number: number; slotId: number; slotEpoch: number; player: boolean; active: boolean;
        playerCellIDs: number[]; playerX: number; playerY: number; playerSize: number;
        transformReady(): boolean; getOwnPlayerCells(): Array<{ x: number; y: number; size: number }>;
    }
    const tctx: {
        console: Console; Math: Math; Number: NumberConstructor; Infinity: number; NaN: number; isFinite: typeof isFinite; Date: { now(): number };
        window?: unknown;
        legendmod?: { multiBoxPlayerExists: boolean; play: boolean; mapSize: number; playerCells: Array<{ x: number; y: number; size: number }>; viewXTrue: number; viewYTrue: number };
        lmMbPlayers?: { ordered: UnitMock[] };
        _lmMbTrails?: Array<UnitSlotRec | null>;
        _lmMbMm?: { dots: unknown[] };
        multiboxPlayerEnabled?: number | null;
        lmMbMiniMapMarkers?: (c: unknown, ox: number, oy: number, sc: number, th: Record<string, unknown>, trail: boolean) => boolean;
        lmMbTrailsClear?: () => void;
    } = { console, Math, Number, Infinity, NaN, isFinite, Date: { now: () => tnow } };
    tctx.window = tctx;
    vm.createContext(tctx);
    vm.runInContext(cut('var LM_MB_RING_DEFAULT_COLORS', 'var LM_MB_RING_SIZE'), tctx);
    vm.runInContext(cut('var LM_MB_CAMERA_NEAR = ', '/* OgVer set above'), tctx);
    vm.runInContext('var lmMbPlayers = { ordered: [] }; function getActiveSpect(n) { for (var i = 0; i < lmMbPlayers.ordered.length; i++) if (lmMbPlayers.ordered[i].number === n) return lmMbPlayers.ordered[i]; return null; }', tctx);
    const lm = { multiBoxPlayerExists: true, play: true, mapSize: 14142, playerCells: [{ x: 10, y: 20, size: 40 }], viewXTrue: 10, viewYTrue: 20 };
    tctx.legendmod = lm;
    const mk = (number: number, slotId: number, x: number, y: number): UnitMock => ({ number, slotId, slotEpoch: 10 + slotId, player: true, active: true, playerCellIDs: [1], playerX: x, playerY: y, playerSize: 30,
        transformReady: () => true, getOwnPlayerCells() { return this.playerCellIDs.length ? [{ x: this.playerX, y: this.playerY, size: 30 }] : []; } });
    const u2 = mk(3, 2, 200, 300), u3 = mk(4, 3, 500, 600), u4 = mk(9, 4, -900, 900);
    tctx.lmMbPlayers!.ordered.push(u2, u3, u4);
    const th = { miniMapMyCellSize: 5, miniMapMyCellStrokeSize: 2, miniMapMyCellStrokeColor: '#ffffff', miniMapMyCellColor: '#abcdef' };
    const T = tctx._lmMbTrails!, at = (x: number) => (x + 7071) * 0.01;
    let ops: TrailDotOp[];
    const run = (trail: boolean) => {
        ops = [];
        let saved = 0, mv: number | null = null;
        const c = {
            fillStyle: '', strokeStyle: '', globalAlpha: 1,
            save() { saved++; }, restore() { saved--; }, beginPath() { }, closePath() { }, arc(x: number) { ops.push({ dot: x, fill: null }); },
            moveTo(x: number) { mv = x; }, lineTo() { }, fill() { ops[ops.length - 1].fill = this.fillStyle; },
            stroke() { if (saved) ops.push({ trail: this.strokeStyle, alpha: this.globalAlpha, from: mv! }); }
        };
        return tctx.lmMbMiniMapMarkers!(c, 7071, 7071, 0.01, th, trail);
    };
    const step = (k: number) => { for (let i = 0; i < k; i++) { tnow += 500; run(true); } };
    const len = (s: number) => (T[s] ? T[s]!.pts.length : 0);
    run(true);
    check('per slot: the first frame stores a point for each placed unit, P1 not here (its own trail)', T[1] === null && len(2) === 1 && len(3) === 1 && len(4) === 1);
    tnow += 100; u2.playerX = 210; run(true);
    check('per slot: no point between the 500 ms steps', len(2) === 1);
    for (let i = 0; i < 4; i++) { tnow += 500; u2.playerX = 220 + i * 10; u3.playerY = 610 + i * 10; run(true); }
    check('per slot: a point every 500 ms for each unit', len(2) === 5 && len(3) === 5 && len(4) === 5 && T[2]!.pts[4].x === 250 && T[3]!.pts[4].y === 640);
    const strokes = ops!.filter((o) => o.trail), dotsAt = ops!.findIndex((o) => o.dot !== undefined);
    check('per slot: each unit\'s trail in its slot colour, half transparent (P2 #00E5FF, P3 #A855F7, P4 #10B981)',
        strokes.length === 3 && strokes.every((o) => o.alpha === 0.45) && strokes.find((o) => o.from === at(200))!.trail === COLORS[2] &&
        strokes.find((o) => o.from === at(500))!.trail === COLORS[3] && strokes.find((o) => o.from === at(-900))!.trail === COLORS[4]);
    check('per slot: the trails are drawn under all the dots, the dots as before (slot order, controlled last)',
        dotsAt === 3 && ops!.slice(3).every((o) => o.dot !== undefined) && ops!.length === 7 && ops![6].fill === COLORS[1]);
    tctx.multiboxPlayerEnabled = 4; run(true);
    check('per slot: the controlled unit keeps its trail colour; its dot drawn last', ops!.filter((o) => o.trail).length === 3 && ops![ops!.length - 1].fill === COLORS[3]);
    tctx.multiboxPlayerEnabled = null;
    const arr2 = T[2]!.pts, e2 = T[2], d0 = tctx._lmMbMm!.dots[0];
    step(200);
    check('per slot: at most 120 points', len(2) === 120 && len(3) === 120);
    const was = new Set(T[2]!.pts);
    tnow += 500; u2.playerX += 1; run(true);
    check('no allocation per frame: same arrays, the oldest point reused once full, the dot places reused',
        T[2] === e2 && T[2]!.pts === arr2 && T[2]!.pts.every((p) => was.has(p)) && len(2) === 120 && tctx._lmMbMm!.dots[0] === d0);
    /* death (no own cells / no life) and a jump (respawn) as P1's rule */
    u3.playerCellIDs = []; tnow += 500; run(true);
    check('death: that unit\'s trail is emptied, the others keep theirs', len(3) === 0 && len(2) === 120 && len(4) === 120);
    u3.playerCellIDs = [1]; tnow += 500; run(true); tnow += 500; run(true);
    check('a new life starts a new trail', len(3) === 2);
    u3.active = false; run(true);
    check('a unit without a life (active false) has no trail', len(3) === 0);
    u3.active = true; tnow += 500; run(true); tnow += 500; run(true);
    u2.playerX += 6000; tnow += 500; run(true);
    check('a jump over a quarter of the map (respawn) starts that trail again', len(2) === 1 && len(3) === 3);
    /* stable identity: the slot keeps its unit's trail; another unit or epoch in it starts again */
    tctx.lmMbPlayers!.ordered.splice(1, 1); run(true);
    check('slot removed (P3): its trail emptied and dropped, P4 keeps its slot and trail', len(3) === 0 && T[3]!.p === null && len(4) === 120 && len(2) === 1);
    const u3b = mk(11, 3, 700, 700); u3b.slotEpoch = 99;
    tctx.lmMbPlayers!.ordered.splice(1, 0, u3b); tnow += 500; run(true); tnow += 500; u3b.playerX = 710; run(true);
    check('a new unit in the slot: a trail of its own from its first point', len(3) === 2 && T[3]!.p === u3b && T[3]!.pts[0].x === 700);
    u3b.slotEpoch = 100; tnow += 500; run(true);
    check('a new slotEpoch in the slot starts the trail again', len(3) === 1);
    lm.mapSize = 7000; tnow += 500; run(true);
    check('a map size change empties every unit trail', len(2) === 1 && len(3) === 1 && len(4) === 1);
    lm.mapSize = 14142; tnow += 500; run(true); tnow += 500; run(true);
    /* P1 dead: the units keep their trails */
    lm.play = false; lm.playerCells = []; tnow += 500; run(true);
    check('P1 dead: the units keep their trails and dots', len(2) > 1 && ops!.filter((o) => o.trail).length === 3 && ops!.every((o) => o.fill !== COLORS[1]));
    lm.play = true; lm.playerCells = [{ x: 10, y: 20, size: 40 }];
    /* the display flip moves the units' trails with P1's (_retranslateAllOnFlip step 5c) */
    const flipSrc = cut('/* 5c. the minimap trails', '/* 6. the reconciled food list');
    const flip = new Function('xFlipped', 'yFlipped', 'legendmod', '_lmMbTrails', flipSrc) as
        (this: MiniApp, xf: boolean, yf: boolean, lm: { translateX(x: number): number; translateY(y: number): number }, trails: unknown) => void;
    const fl: MiniApp = { _lmTrail: [{ x: 100, y: 10 }] }, tl = { translateX: (x: number) => -x, translateY: (y: number) => -y };
    const bx = T[2]!.pts.map((p) => p.x), by = T[4]!.pts.map((p) => p.y);
    flip.call(fl, true, false, tl, T);
    check('flip: P1\'s and every unit\'s trail move with the map (x only)', fl._lmTrail[0].x === -100 && fl._lmTrail[0].y === 10 &&
        T[2]!.pts.every((p, i) => p.x === -bx[i]) && T[4]!.pts.every((p, i) => p.y === by[i]));
    flip.call(fl, false, true, tl, T);
    check('flip: y too', T[4]!.pts.every((p, i) => p.y === -by[i]) && fl._lmTrail[0].y === -10);
    flip.call(fl, true, false, tl, undefined);
    check('flip: without the unit store, P1\'s trail still moves', fl._lmTrail[0].x === 100);
    /* the setting off: every unit trail emptied, nothing sampled or drawn; dots kept */
    tnow += 500; run(false);
    check('setting off: no unit trail stored or drawn, the dots drawn as before', len(2) === 0 && len(3) === 0 && len(4) === 0 && !ops!.some((o) => o.trail) && ops!.length === 4);
    step(3);
    const app4: MiniApp = { _lmTrail: [{ x: 1, y: 1 }, { x: 2, y: 2 }] };
    onSet.call(app4, 'showMiniMapTrail', false, tctx.lmMbTrailsClear);
    check('switched off in Settings: P1\'s and the units\' stored paths are emptied', app4._lmTrail.length === 0 && len(2) === 0 && len(3) === 0 && len(4) === 0);
    /* multibox ends: nothing drawn here, the unit trails emptied; P1's own trail as without multibox */
    step(3);
    lm.multiBoxPlayerExists = false; run(true);
    check('no multibox: nothing drawn here, every unit trail emptied (single-player as before)', ops!.length === 0 && len(2) === 0 && len(3) === 0 && len(4) === 0 && T[2]!.p === null);
}

console.log(fail ? fail + ' minimap trail check(s) FAILED' : 'all minimap trail checks passed');
process.exit(fail ? 1 : 0);
