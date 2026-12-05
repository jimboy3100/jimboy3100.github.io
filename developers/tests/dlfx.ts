/* Dying Light effects (extras/dyinglight.js with the real LMEvents and _spawnDeathBurst of
 * ogario/ogario.v4.js): the six zombie designs (one per name, files present), the themed death
 * particle colours inside the existing count and cap, the spawn burst through
 * drawRender.startSpawnBurst, the Game Over card class, each effect suppressible on its own and
 * nothing left after the theme is turned off. Also the Expanding Land death cinematic of
 * render-pixi-deathfx.js (snapshot, surviving eater and its pulse, fallback, replay guard). node developers/tests/dlfx.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import vm = require('vm');
import path = require('path');
const { readSource: _lmReadSource } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const rd = (f: string): string => _lmReadSource(f).replace(/\r\n/g, '\n');
const main = rd('ogario/ogario.v4.js'), dl = rd('extras/dyinglight.js');
const cutIn = (src: string, a: string, b: string): string => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error('not found: ' + a); return src.slice(i, j); };
let fail = 0;
const check = (n: string, c: boolean, why?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || why === undefined ? '' : ' (' + why + ')')); if (!c) fail++; };
const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

interface Particle { color: string }
interface BurstCtx {
    Math: Math;
    Date: DateConstructor;
    defaultmapsettings: { deathParticles: boolean; reducedMotion: boolean };
    _elDeathVisual: null;
    _isExpandingLandClient: () => boolean;
    LM: Record<string, unknown>;
    _lmDl: boolean;
    _lmDlApi: { particlePalette(): string[] | null } | null;
    _deathParticles?: Particle[];
}

/* 1. the death particles: the real _spawnDeathBurst */
function burstHarness(dlApi: { particlePalette(): string[] | null } | null): BurstCtx {
    const c: BurstCtx = { Math, Date, defaultmapsettings: { deathParticles: true, reducedMotion: false }, _elDeathVisual: null,
        _isExpandingLandClient: () => true, LM: {}, _lmDl: !!dlApi, _lmDlApi: dlApi || null };
    vm.createContext(c);
    vm.runInContext('var _DEATH_PARTICLE_COUNT = 10, _DEATH_PARTICLE_SPEED = 350, _DEATH_PARTICLE_DURATION = 350, _DEATH_PARTICLE_SIZE_RATIO = 0.18, _deathParticles = [];' +
        cutIn(main, 'function _spawnDeathBurst(', '\nwindow._lmCore_render_pixi_deathfx'), c);
    return c;
}
let h = burstHarness(null);
vm.runInContext('_spawnDeathBurst(0, 0, 100, "#00ff00")', h);
check('particles off: the victim\'s colour, 10 particles', h._deathParticles!.length === 10 && h._deathParticles!.every(p => p.color === '#00ff00'));
const pal = ['#a12b30', '#6e1a1d', '#3b0d10'];
h = burstHarness({ particlePalette: () => pal });
vm.runInContext('_spawnDeathBurst(0, 0, 100, "#00ff00"); _spawnDeathBurst(0, 0, 100, "#33ff33", true)', h);
check('Dying Light on: its colours, same count; a virus keeps its colour',
    h._deathParticles!.length === 20 && h._deathParticles!.slice(0, 10).every(p => pal.includes(p.color)) &&
    new Set(h._deathParticles!.slice(0, 10).map(p => p.color)).size === 3 && h._deathParticles!.slice(10).every(p => p.color === '#33ff33'));
vm.runInContext('for (var k = 0; k < 40; k++) _spawnDeathBurst(0, 0, 100, "#00ff00")', h);
check('the cap stays 300', h._deathParticles!.length === 300);
h = burstHarness({ particlePalette: () => null });
vm.runInContext('_spawnDeathBurst(0, 0, 100, "#00ff00")', h);
check('suppressed (palette null): the victim\'s colour', h._deathParticles!.every(p => p.color === '#00ff00'));
h = burstHarness({ particlePalette: () => { throw new Error('x'); } });
vm.runInContext('_spawnDeathBurst(0, 0, 100, "#00ff00")', h);
check('a throwing palette: the victim\'s colour, no error', h._deathParticles!.length === 10 && h._deathParticles![0].color === '#00ff00');
h = burstHarness({ particlePalette: () => pal });
h.defaultmapsettings.deathParticles = false;
vm.runInContext('_spawnDeathBurst(0, 0, 100, "#00ff00")', h);
check('Death particles setting off: none, also with Dying Light', h._deathParticles!.length === 0);
h = burstHarness({ particlePalette: () => pal });
h.defaultmapsettings.reducedMotion = true;
vm.runInContext('_spawnDeathBurst(0, 0, 100, "#00ff00")', h);
check('Reduced motion: none, also with Dying Light', h._deathParticles!.length === 0);
/* the two callers (eat events, removal fallback) keep a virus's colour and the colour of our own
 * cells and multibox units' cells: only the other players get the themed colours */
{
    const calls = main.split('_spawnDeathBurst(').slice(1).filter(c => /^\s*_(victim|remove)StartX/.test(c)).map(c => c.slice(0, c.indexOf(');')));
    /* the eat caller's keepColour, run: the unit lookup only while Dying Light is on */
    const keepSrc = calls[0] && calls[0].slice(calls[0].indexOf("'#808080',") + 10).replace(/\/\*[\s\S]*?\*\//g, '').trim();
    let looks = 0;
    const keepFn = new Function('_lmDl', 'victimID', 'victimRawID', '_victimWasPlayer', 'lmMbOwnUnitCell', 'return ' + keepSrc) as
        (dlOn: boolean, v: Record<string, unknown>, raw: number, was: boolean, fn: () => boolean) => boolean;
    const keep = (dlOn: boolean, v: Record<string, unknown>, was: boolean, unit: boolean) => keepFn(
        dlOn, v, 7, was, () => { looks++; return unit; });
    check('burst callers: viruses, own cells and multibox unit cells keep their colour', calls.length === 2 &&
        keep(true, { isVirus: true }, false, false) === true && keep(true, {}, true, false) === true && keep(true, { isPlayerCellMulti: true }, false, false) === true &&
        keep(true, {}, false, true) === true && keep(true, {}, false, false) === false &&
        /cell\.isVirus \|\| !!cell\.isPlayerCell \|\| !!cell\.isPlayerCellMulti/.test(calls[1]));
    looks = 0;
    check('...without Dying Light no unit lookup per burst (a virus still says so, as before)', keep(false, {}, true, true) === false &&
        keep(false, { isVirus: true }, false, true) === true && looks === 0);
}

/* 1b. the Expanding Land death cinematic: the real _rememberExpandingLandPlayerVisual and
 * _startExpandingLandDeathVisual of render-pixi-deathfx.js (the snapshot taken while the live world exists, the
 * surviving eater, its pulse only on the indexed live cell, the fallback after 2 s, the replay guard) */
interface ElCellStub {
    id: number; x: number; y: number; size: number; color: string; targetNick: string; skin: string | null;
    removed: boolean; isFood: boolean; isEjected: boolean; isVirus: boolean; invisible: boolean;
    isPlayerCell: boolean; isPlayerCellMulti: boolean; _eatPulseTime: number;
}
interface ElPieceStub { id: number; screenX: number; screenY: number; screenR: number; color: string; skinNode: unknown }
interface ElSnapStub { capturedAt: number; pieces: ElPieceStub[]; eater: ElPieceStub | null }
interface ElClientStub {
    socket: object | null; _lmElTeamsSocket: object | null; serverType: string; isLegendWorld: boolean; gameMode: string; play: boolean;
    playerCells: Array<ElCellStub | null>; cells: Array<ElCellStub | null>; indexedCells: Record<number, ElCellStub | null> | null;
    playerSize: number; playerColor: string | null; _elLastPlayerVisualSnapshot?: ElSnapStub | null;
}
interface ElVisualStub { pieces: ElPieceStub[]; eater: ElPieceStub | null; particles: unknown[]; reason: string }
interface ElDeathCtx {
    env: { now: number; skin: object; quiet: boolean; settings: { deathParticles: boolean; eatPulse: boolean } };
    remember?: (c: ElClientStub) => void;
    start?: (c: ElClientStub, reason?: string) => boolean;
    state?: () => { visual: ElVisualStub | null; shake: number; lock: number; particles: unknown[] };
}
{
    /* _isExpandingLandClient is in world/el-teams.js (its last function), the death cinematic in render-pixi-deathfx.js */
    const elHelpers = cutIn(main, 'function _isExpandingLandClient(', '\nwindow._lmCore_world_el_teams') + '\n' +
        cutIn(main, 'function _elCanDrawImageNode(', 'function _drawExpandingLandDeathSnapshotCell(');
    const elHarness = (o: { pulse?: boolean; quiet?: boolean } = {}): ElDeathCtx => {
        const c: ElDeathCtx = { env: { now: 10000, skin: { naturalWidth: 64 }, quiet: !!o.quiet, settings: { deathParticles: true, eatPulse: o.pulse !== false } } };
        vm.createContext(c);
        vm.runInContext('var env = this.env, window = { drawRender: { scale: 1.5, camX: 10, camY: 20, canvasWidth: 800, canvasHeight: 600 },\n' +
            '    innerWidth: 640, innerHeight: 480, _lmReplayQuiet: env.quiet };\n' +
            'var application = { getCustomSkin: function (nick) { return nick === "player" ? env.skin : null; } };\n' +
            'var Date = { now: function () { return env.now; } }, console = { log: function () { } }, defaultmapsettings = env.settings;\n' +
            'var _deathParticles = [{ x: 1 }], _elDeathVisual = null, _screenShakeStart = 0, _DEATH_SLOWMO_ANIM = 600,\n' +
            '    _DEATH_PARTICLE_SIZE_RATIO = 0.1, _DEATH_PARTICLE_COUNT = 5, _DEATH_PARTICLE_SPEED = 2, _DEATH_PARTICLE_DURATION = 500;\n' +
            elHelpers + '\nthis.remember = _rememberExpandingLandPlayerVisual; this.start = _startExpandingLandDeathVisual;\n' +
            'this.state = function () { return { visual: _elDeathVisual, shake: _screenShakeStart, lock: window._elDeathUiLockedUntil, particles: _deathParticles }; };', c);
        return c;
    };
    const elCell = (id: number, o: Partial<ElCellStub> = {}): ElCellStub => Object.assign({ id, x: 100, y: 100, size: 100, color: '#df0000', targetNick: 'player',
        skin: null, removed: false, isFood: false, isEjected: false, isVirus: false, invisible: false, isPlayerCell: false, isPlayerCellMulti: false, _eatPulseTime: 0 }, o);
    const elClient = (mine: ElCellStub, other: ElCellStub, serverType = 'expandingland'): ElClientStub => {
        const socket = {};
        return { socket, _lmElTeamsSocket: socket, serverType, isLegendWorld: serverType === 'expandingland', gameMode: ':ffa', play: true,
            playerCells: [mine], cells: [mine, other], indexedCells: { [mine.id]: mine, [other.id]: other }, playerSize: mine.size, playerColor: mine.color };
    };
    /* one death: the snapshot while playing, then the death packet after the player cells are gone */
    const elDeath = (o: { pulse?: boolean; index?: 'live' | 'missing' | 'null' | 'none'; serverType?: string; eaterSize?: number; eaterX?: number } = {}) => {
        const h = elHarness(o);
        const mine = elCell(1, { isPlayerCell: true }), other = elCell(2, { size: o.eaterSize || 180, x: o.eaterX || 120 });
        const cl = elClient(mine, other, o.serverType);
        if (o.index === 'missing') delete cl.indexedCells![2];
        if (o.index === 'null') cl.indexedCells![2] = null;
        if (o.index === 'none') cl.indexedCells = null;
        h.remember!(cl);
        const snap = cl._elLastPlayerVisualSnapshot;
        cl.play = false; cl.playerCells = [];
        let threw: unknown = null, started = false;
        try { started = h.start!(cl, 'packet'); } catch (e) { threw = e; }
        return { h, cl, snap, other, started, threw, st: h.state!() };
    };
    let d = elDeath();
    check('EL death: the snapshot of the live player (its skin picture kept by reference) and the surviving eater',
        !!d.snap && d.snap.pieces.length === 1 && d.snap.pieces[0].skinNode === d.h.env.skin && d.snap.pieces[0].screenX === (100 - 10) * 1.5 + 400 &&
        !!d.snap.eater && d.snap.eater.id === 2, JSON.stringify(d.snap));
    check('EL death: the cinematic starts from the snapshot, the eater pulses (its live indexed cell, at the start time)',
        d.started && !d.threw && !!d.st.visual && d.st.visual.reason === 'packet' && d.st.visual.eater!.id === 2 && d.st.visual.pieces[0].id === 1 &&
        d.other._eatPulseTime === d.h.env.now && d.st.shake === d.h.env.now && d.st.lock === d.h.env.now + 650 &&
        d.st.visual.particles.length === 5 && d.st.particles.length === 0 && d.cl._elLastPlayerVisualSnapshot === d.snap, String(d.threw));
    check('EL death: a second start while it plays keeps the same cinematic', d.h.start!(d.cl, 'again') === true && d.h.state!().visual === d.st.visual);
    d = elDeath({ pulse: false });
    check('EL death: "Eat pulse" off: the eater does not pulse', d.started && d.st.visual!.eater!.id === 2 && d.other._eatPulseTime === 0);
    for (const index of ['missing', 'null', 'none'] as const) {
        d = elDeath({ index });
        check('EL death: the eater no longer indexed (' + index + '): the cinematic, no pulse, no error',
            d.started && !d.threw && d.st.visual!.eater!.id === 2 && d.other._eatPulseTime === 0, String(d.threw));
    }
    d = elDeath({ eaterSize: 105 });
    check('EL death: a cell not 10% bigger is no eater (none pulses)', d.started && d.st.visual!.eater === null && d.other._eatPulseTime === 0);
    d = elDeath({ eaterX: 10000 });
    check('EL death: a far cell is no eater', d.started && d.st.visual!.eater === null && d.other._eatPulseTime === 0);
    d = elDeath({ serverType: 'agario' });
    check('EL death: not on an Expanding Land client: no snapshot, no cinematic', !d.started && !d.snap && d.st.visual === null && d.other._eatPulseTime === 0);
    {
        const h = elHarness({ quiet: true }), cl = elClient(elCell(1), elCell(2));
        check('EL death: none while Replay Studio rebuilds (_lmReplayQuiet)', h.start!(cl) === false && h.state!().visual === null);
    }
    /* the fallback at the camera centre: no snapshot, or one older than 2 s (exactly 2 s still counts) */
    for (const age of [null, 2000, 2001]) {
        const h = elHarness(), cl = elClient(elCell(1), elCell(2));
        cl.play = false; cl.playerCells = []; cl.playerSize = 200; cl.playerColor = null;
        const kept: ElSnapStub | null = age === null ? null : { capturedAt: h.env.now - age, pieces: [{ id: 7, screenX: 1, screenY: 2, screenR: 3, color: '#123456', skinNode: null }], eater: null };
        cl._elLastPlayerVisualSnapshot = kept;
        const ok = h.start!(cl), v = h.state!().visual!, fresh = age === 2000;
        check('EL death: ' + (age === null ? 'no snapshot' : 'a snapshot ' + age + ' ms old') + ': ' + (fresh ? 'its pieces' : 'the fallback piece (radius clamped to 140, grey)'),
            ok && (fresh ? v.pieces[0].id === 7 && v.pieces[0].screenR === 3 : v.pieces[0].id === 0 && v.pieces[0].screenR === 140 && v.pieces[0].color === '#808080' &&
                v.pieces[0].screenX === 400) && cl._elLastPlayerVisualSnapshot === kept, JSON.stringify(v.pieces));
    }
}

interface HeadNode {
    id?: string;
    tag: string;
    textContent?: string;
    parentNode: { kids: HeadNode[]; removeChild(n: HeadNode): void } | null;
}
interface DlApi {
    variants: Array<{ id: string; key: string }>;
    isEnabled(): boolean;
    particlePalette(): string[] | null;
    effect(name: string): unknown;
    virusTexture(): string | null;
    enable(opts?: { confirm?: boolean }): Promise<boolean>;
    disable(): Promise<void>;
    getFallbackSkinKey(c: Record<string, unknown>): string | null;
    setEffect(k: string, on: boolean): boolean;
    setIntensity(lvl: string): void;
    getBackground(): unknown;
    needsThreatData?(): boolean;
}
interface EventsApi {
    emit(n: string, d: Record<string, unknown>): void;
    _has(n: string): boolean;
}

/* 2. the theme: dyinglight.js with the real LMEvents */
async function theme(): Promise<void> {
    const pics: Img[] = [];
    class Img {
        private _src = '';
        naturalWidth = 0;
        onload?: () => void;
        set src(u: string) { this._src = u; pics.push(this); }
        get src(): string { return this._src; }
    }
    const flush = (): void => { while (pics.length) { const im = pics.shift()!; im.naturalWidth = 64; if (im.onload) im.onload(); } };
    const cls = new Set<string>();
    const head = {
        kids: [] as HeadNode[],
        appendChild(n: HeadNode) { n.parentNode = head; this.kids.push(n); return n; },
        removeChild(n: HeadNode) { this.kids.splice(this.kids.indexOf(n), 1); n.parentNode = null; }
    };
    const document = { head, documentElement: { classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c) } }, createElement: (t: string): HeadNode => ({ tag: t, parentNode: null }) };
    const fx = { active: false, startTime: 0, x: 0, y: 0, color: '#00ccff', el: false };
    let T = 1000;
    const drawRender = { _spawnEffect: fx, startSpawnBurst(x: number, y: number, c: string) { fx.active = true; fx.startTime = ++T; fx.x = x; fx.y = y; fx.color = c; fx.el = false; } };
    /* the own cells (their own coordinates, the frame the burst is drawn in); getPlayerX() adds
     * the border's offset (mapOffsetX), so it is not the point to draw at */
    const pos = { x: 500, y: -300 }, own: Array<{ x: number; y: number }> = [];
    const setPos = (x: number, y: number): void => { pos.x = x; pos.y = y; own.length = 0; if (x || y) own.push({ x: x - 40, y: y + 10 }, { x: x + 40, y: y - 10 }); };
    setPos(500, -300);
    const ctx: {
        document: typeof document;
        Image: typeof Img;
        console: { warn(): void };
        Promise: PromiseConstructor;
        setTimeout: typeof setTimeout;
        clearTimeout: typeof clearTimeout;
        Object: ObjectConstructor;
        Map: MapConstructor;
        Math: Math;
        String: StringConstructor;
        isFinite: typeof isFinite;
        lmT: (k: string) => string;
        confirm: () => boolean;
        drawRender: typeof drawRender;
        legendmod: { serverType: string; isLegendWorld?: boolean; gameMode: string; playerCells: typeof own; mapOffsetX: number; mapOffsetY: number };
        defaultmapsettings: { dyingLight: boolean; reducedMotion: boolean };
        application: { saveSettings(): void; getPlayerX(): number; getPlayerY(): number };
        localStorage: { removeItem(): void };
        window?: unknown;
        LMDyingLight?: DlApi | Record<string, (...args: unknown[]) => unknown>;
        LMEvents?: EventsApi;
        matchMedia?: (q: string) => { matches: boolean };
        _lmEvReplayOn?: boolean;
        LMPractice?: { on: boolean } | null;
        lmMbPlayerEvent?: () => void;
        lmMbPlayers?: { getBySource(k: number): unknown };
        lmDlSync?: () => boolean;
        lmDlBackground?: () => unknown;
    } = {
        document, Image: Img, console: { warn() { } }, Promise, setTimeout, clearTimeout, Object, Map, Math, String, isFinite,
        lmT: k => k, confirm: () => true, drawRender, legendmod: { serverType: 'agario', gameMode: ':ffa', playerCells: own, mapOffsetX: -6000, mapOffsetY: 2500 },
        defaultmapsettings: { dyingLight: false, reducedMotion: false },
        application: { saveSettings() { }, getPlayerX: () => pos.x - 6000, getPlayerY: () => pos.y + 2500 }, localStorage: { removeItem() { } }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(cutIn(main, '(function () {\n    if (window.LMEvents && window.LMEvents._lm === 1)', '\nwindow.spects'), ctx);
    vm.runInContext(dl, ctx);
    const L = ctx.LMDyingLight as DlApi, E = ctx.LMEvents!;

    check('six designs, their files exist, distinct keys', L.variants.length === 6 &&
        L.variants.map(v => v.id).join() === 'biter,viral,volatile,demolisher,screamer,nightHunter' &&
        new Set(L.variants.map(v => v.key)).size === 6 &&
        L.variants.every(v => fs.existsSync(path.join(root, v.key.replace('https://www.legendmod.ml/', '')))));
    E.emit('spawn', { time: 1 });
    check('off: no palette, no effect, no burst, no class, no spawn listener',
        L.particlePalette() === null && !L.effect('spawn') && !fx.active && !cls.has('lm-dl-go') && !E._has('spawn') && L.virusTexture() === null);

    const p = L.enable({ confirm: false });
    flush();
    check('on', (await p) === true && L.isEnabled());

    /* designs: one per name, the same for every cell and copy of it; several names use several */
    const cell = (nick: string, extra?: Record<string, unknown>) => Object.assign({ size: 80, targetNick: nick }, extra || {});
    const keys = L.variants.map(v => v.key);
    const a1 = L.getFallbackSkinKey(cell('alpha')), a2 = L.getFallbackSkinKey(cell('alpha', { size: 300, id: 9 }));
    const many = new Set<string | null>(); for (let i = 0; i < 60; i++) many.add(L.getFallbackSkinKey(cell('player' + i)));
    check('designs: stable per name (any size or copy), every design used, only design keys', a1 === a2 && a1 !== null && keys.includes(a1) && many.size === 6 && [...many].every(k => k !== null && keys.includes(k)));
    check('designs: still none for own / food / virus / small / nameless cells',
        [cell('me', { isPlayerCell: true }), cell('u', { isPlayerCellMulti: true }), cell('f', { isFood: true }), cell('v', { isVirus: true }), cell('s', { size: 30 }), cell('')]
            .every(c => L.getFallbackSkinKey(c) === null));
    check('designs suppressed: the one zombie for everyone', L.setEffect('variants', false) && many.size === 6 &&
        [...Array(20)].every((_, i) => L.getFallbackSkinKey(cell('player' + i)) === keys[0]));
    L.setEffect('variants', true);
    check('designs back: the same design per name as before', L.getFallbackSkinKey(cell('alpha')) === a1);

    /* particles */
    check('palette while on: three colours, frozen', Array.isArray(L.particlePalette()) && L.particlePalette()!.length === 3 && Object.isFrozen(L.particlePalette()));
    L.setEffect('particles', false);
    check('particles suppressed: palette null, the rest stays on', L.particlePalette() === null && L.isEnabled() && !!L.effect('spawn'));
    L.setEffect('particles', true);
    ctx.legendmod.gameMode = ':teams';
    check('Teams: no themed colours (the team colours tell the sides apart)', L.particlePalette() === null && L.isEnabled());
    ctx.legendmod.gameMode = ':ffa';
    check('...back in FFA: the themed colours', L.particlePalette() !== null);

    /* the infected virus picture (drawn by the renderers inside every virus) */
    const VT = 'https://www.legendmod.ml/LMexpress/assets/dyinglight/effects/virus-150.webp';
    check('virus picture while on: the virus effect of the manifest, the file exists', L.virusTexture() === VT && !!L.effect('virus') &&
        fs.existsSync(path.join(root, 'LMexpress/assets/dyinglight/effects/virus-150.webp')));
    L.setIntensity('competitive');
    check('  also in Competitive (a still look, like the skins and the scene)', L.virusTexture() === VT);
    L.setIntensity('immersive');
    L.setEffect('virus', false);
    check('virus picture suppressed: none, the rest stays on', L.virusTexture() === null && L.isEnabled() && L.particlePalette() !== null);
    L.setEffect('virus', true);
    check('...and back', L.virusTexture() === VT);

    /* Game Over card */
    const css = head.kids.find(n => n.id === 'lm-dl-style')!;
    check('Game Over card: class on, scoped style for the existing modal (no new modal)',
        cls.has('lm-dl-go') && /html\.lm-dl-go #lm-gameover-modal \.lm-go-card\{/.test(css.textContent!) && !/lm-go-value/.test(css.textContent!));
    /* its texts readable (WCAG AA 4.5:1): the title on the header, the killer button's text on the
     * theme's main colour (white on it was 3.7:1) */
    {
        const lum = (hex: string): number => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
        const cr = (a: string, b: string): number => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const title = (/div:last-child\{color:(#[0-9a-f]{6})!important/.exec(css.textContent!) || [])[1], watch = (/#lm-go-watch\{color:(#[0-9a-f]{6})!important/.exec(css.textContent!) || [])[1];
        check('Game Over card: the title and the killer button readable (4.5:1)', !!(title && watch && cr(title, '#171d20') >= 4.5 && cr(title, '#090c0d') >= 4.5 && cr(watch, '#db5a5f') >= 4.5), title + ' ' + watch);
    }
    L.setEffect('gameOver', false);
    check('Game Over card suppressed: class off at once', !cls.has('lm-dl-go') && cls.has('lm-dl'));
    L.setEffect('gameOver', true);
    check('...and back', cls.has('lm-dl-go'));
    check('unknown effect: refused', L.setEffect('nope', false) === false);
    /* the titles' horror type: every rule scoped to the theme's classes, system fonts only (no
     * @font-face / @import / font file), only titles and the clock's phase line (no mass, nick,
     * board position or stat value), body text keeps its size */
    {
        const t = css.textContent!, rules = t.split('}').filter(r => r.indexOf('{') > 0).map(r => r.split('{'));
        const typed = rules.filter(r => /font-family|font-variant-caps|letter-spacing/.test(r[1])).map(r => r[0]);
        check('type: every rule scoped to html.lm-dl / html.lm-dl-go', rules.every(r => r[0].split(',').every(s => /^html\.lm-dl(-go)? /.test(s.trim()))));
        check('type: system fonts only, nothing downloaded', !/@font-face|@import|\.woff|\.ttf|\.otf|fonts\.g/.test(t) && /font-family:Georgia,"Times New Roman",Times,serif/.test(t));
        check('type: the titles (Game Over, leaderboard, top 5, the theme\'s toasts) get it, with a crimson rule',
            typed.some(s => /\.lm-go-card>div:first-child>div:last-child$/.test(s)) && typed.some(s => /#leaderboard-hud>h5/.test(s) && /#top5-hud>h5/.test(s)) &&
            typed.some(s => /\.lm-dl-toast \.toast-title$/.test(s)) && /lm-go-card>div:first-child>div:last-child::after\{content:"";[^}]*#c4383d/.test(t) &&
            /#top5-hud>h5\{[^}]*background-size:100% 1px/.test(t));
        check('type: nothing on masses, nicks, positions, stat values or rows; body text keeps its size',
            !typed.some(s => /mass|nick|positions|lm-go-value|lm-go-label|lm-go-row|#top5-pos|toast-message.*font-size/.test(s)) &&
            !/toast-message\{[^}]*font-size/.test(t) && /#time-hud\[data-lm-dl-phase\]::after\{content:attr\(data-lm-dl-phase\)/.test(t));
    }

    /* spawn burst */
    E.emit('spawn', { time: 2 });
    check('spawn: the existing burst at the own cells centre (not getPlayerX with the border offset), theme colour', fx.active && fx.x === 500 && fx.y === -300 && fx.color === '#a12b30');
    fx.active = false;
    setPos(0, 0);
    E.emit('spawn', { time: 3 });
    check('spawn without an own cell yet: nothing yet', !fx.active);
    setPos(10, 20);
    await wait(170);
    check('...one try later', fx.active && fx.x === 10 && fx.y === 20);
    fx.active = false;
    const guards: Array<[string, () => void, () => void]> = [
        ['Expanding Land', () => { ctx.legendmod.serverType = 'expandingland'; }, () => { ctx.legendmod.serverType = 'agario'; }],
        ['Legend World', () => { ctx.legendmod.isLegendWorld = true; }, () => { ctx.legendmod.isLegendWorld = false; }],
        ['Reduced motion', () => { ctx.defaultmapsettings.reducedMotion = true; }, () => { ctx.defaultmapsettings.reducedMotion = false; }],
        ['reduced motion asked by the system', () => { ctx.matchMedia = q => ({ matches: /prefers-reduced-motion: reduce/.test(q) }); }, () => { delete ctx.matchMedia; }],
        ['a replay', () => { ctx._lmEvReplayOn = true; }, () => { ctx._lmEvReplayOn = false; }],
        ['the practice arena', () => { ctx.LMPractice = { on: true }; }, () => { ctx.LMPractice = null; }],
        ['spawn suppressed', () => L.setEffect('spawn', false), () => L.setEffect('spawn', true)]
    ];
    for (const [name, set, unset] of guards) {
        set(); E.emit('spawn', { time: 4 }); unset();
        check('spawn: no burst with ' + name, !fx.active);
    }

    E.emit('spawn', { time: 4, context: 'practice' });
    check('spawn: no burst for an event of the practice arena (its context)', !fx.active);

    /* off: nothing left */
    E.emit('spawn', { time: 5 });
    const ours = fx.active;
    setPos(0, 0);
    E.emit('spawn', { time: 6 }); /* a later try pending */
    fx.active = true;
    await L.disable();
    setPos(7, 7);
    await wait(170);
    check('off: our burst ended, the pending try cancelled, no listener, no class, no palette, no design',
        ours && !fx.active && !E._has('spawn') && !cls.has('lm-dl-go') && L.particlePalette() === null && L.getFallbackSkinKey(cell('alpha')) === null &&
        L.virusTexture() === null);
    check('off: the theme\'s style (its type with it) and its classes gone', !head.kids.some(n => n.id === 'lm-dl-style') && !cls.has('lm-dl') && !css.parentNode);
    fx.active = true; fx.color = '#00ccff'; fx.startTime = 99;
    E.emit('spawn', { time: 7 });
    check('off: another burst is left alone, a spawn does nothing', fx.active && fx.color === '#00ccff' && fx.startTime === 99);

    /* on again: same designs per name, listener once */
    const q = L.enable({ confirm: false });
    flush();
    await q;
    fx.active = false; setPos(1, 1);
    let n = 0; const orig = drawRender.startSpawnBurst; drawRender.startSpawnBurst = function (...args: [number, number, string]) { n++; return orig.apply(this, args); };
    E.emit('spawn', { time: 8 });
    check('on again: one burst per spawn (one listener), same design per name', n === 1 && L.getFallbackSkinKey(cell('alpha')) === a1);
    await L.disable();
    drawRender.startSpawnBurst = orig;

    /* with the multibox players' events (lmMbPlayerEvent: playerSpawned for every player of ours,
     * its connection number in source): the burst at the cells of the player that spawned */
    ctx.lmMbPlayerEvent = function () { };
    const u17 = { player: true, number: 17, cells: [] as Array<{ x: number; y: number; removed?: boolean }>, ready: true, getOwnPlayerCells() { return this.cells; }, transformReady() { return this.ready; } };
    ctx.lmMbPlayers = { getBySource: k => k === 17 ? u17 : null };
    const q2 = L.enable({ confirm: false });
    flush();
    await q2;
    check('players events: one playerSpawned listener, none on spawn', E._has('playerSpawned') && !E._has('spawn'));
    fx.active = false; setPos(500, -300);
    u17.cells.push({ x: 9000, y: 100 }, { x: 9100, y: 300 }, { x: 0, y: 0, removed: true });
    E.emit('playerSpawned', { slot: 2, source: 17, role: 'unit', life: 1 });
    check('a unit spawning while the main player lives: at the unit\'s own cells, not the main player\'s', fx.active && fx.x === 9050 && fx.y === 200 && fx.color === '#a12b30');
    fx.active = false;
    E.emit('playerSpawned', { slot: 1, source: 0, role: 'main', life: 2 });
    check('the main player spawning: at its own cells', fx.active && fx.x === 500 && fx.y === -300);
    fx.active = false;
    u17.ready = false;
    E.emit('playerSpawned', { slot: 2, source: 17, role: 'unit', life: 2 });
    check('a unit whose cells are not on this map yet: nothing yet', !fx.active);
    u17.ready = true;
    await wait(170);
    check('...one try later at its cells', fx.active && fx.x === 9050 && fx.y === 200);
    fx.active = false;
    E.emit('playerSpawned', { slot: 3, source: 23, role: 'unit', life: 1 });
    await wait(170);
    check('a player that is not in the registry: no burst (never at the main player)', !fx.active);
    E.emit('playerSpawned', { slot: 2, source: 17, role: 'unit', life: 3, context: 'practice' });
    check('a unit in the practice arena (its context): no burst', !fx.active);
    await L.disable();
    check('off: no playerSpawned listener left', !E._has('playerSpawned') && !E._has('spawn'));
    delete ctx.lmMbPlayerEvent; delete ctx.lmMbPlayers;

    /* off (after it was on): a frame of the core's own Dying Light hooks (lmDlSync once, the world
     * skin key of every cell, the map background) asks the theme one thing, isEnabled(), and
     * nothing of it runs between frames (no timer, no listener) */
    {
        /* (from the declaration of _lmDl and _lmDlApi on: the JSDoc type of _lmDlApi sits between them) */
        vm.runInContext(cutIn(main, 'var _lmDl = false, ', '\n/* A background alpha setting'), ctx);
        const asked: string[] = [], real = ctx.LMDyingLight as unknown as Record<string, unknown>, st0 = ctx.setTimeout;
        const worldKey = vm.runInContext('lmWorldSkinKey', ctx) as (c: Record<string, unknown>, b: null) => string | null;
        let timersSet = 0;
        /* the real api (frozen) behind a copy that notes every call */
        const spy: Record<string, unknown> = {};
        for (const k of Object.keys(real)) {
            const v = real[k];
            spy[k] = typeof v === 'function' ? function (...args: unknown[]) { asked.push(k); return (v as (...a: unknown[]) => unknown).apply(real, args); } : v;
        }
        ctx.LMDyingLight = spy as unknown as DlApi;
        ctx.setTimeout = ((f: () => void, ms?: number) => { timersSet++; return st0(f, ms); }) as typeof setTimeout;
        const cells = [...Array(200)].map((_, i) => cell('p' + i, { size: 60 + i }));
        const frame = () => [ctx.lmDlSync!(), cells.filter(c => worldKey(c, null)).length, ctx.lmDlBackground!()];
        const fr = [frame(), frame(), frame()];
        const calls = asked.filter(k => k === 'isEnabled').length;
        check('off: a frame asks only isEnabled() once, no skin, background, virus or threat work, no timer',
            fr.every(f => f[0] === false && f[1] === 0 && f[2] === null) && calls === 3 && asked.length === calls && timersSet === 0 &&
            (vm.runInContext('_lmDl === false && _lmDlApi === null && _lmDlVirus === null && _lmDlThr === false', ctx) as boolean), asked.join() + ' ' + timersSet);
        check('off: nothing of it listens', ['playerDied', 'death', 'playerSpawned', 'spawn', 'disconnect', 'serverChange', 'settingsChange', 'multiboxSwap'].every(n => !E._has(n)));
        /* the same frame while on does its work (so the check above would see it) */
        const q = (real as unknown as DlApi).enable({ confirm: false }); flush(); await q;
        asked.length = 0;
        const fo = frame();
        check('...on: the same frame asks for the skins, the scene, the virus picture and the threat look', fo[0] === true && fo[2] !== null &&
            ['getFallbackSkinKey', 'getBackground', 'virusTexture', 'needsThreatData'].every(k => asked.includes(k)), [...new Set(asked)].join());
        await (real as unknown as DlApi).disable();
        ctx.LMDyingLight = real as unknown as DlApi; ctx.setTimeout = st0;
    }
}

theme().catch(e => check('theme ran: ' + (e && (e as Error).stack), false)).then(() => {
    console.log(fail ? fail + ' failed' : 'all Dying Light effect checks passed');
    process.exit(fail ? 1 : 0);
});
