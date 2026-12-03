/* Dying Light in a Replay Studio replay (extras/dyinglight.js LMDyingLight.replayLook) with the real
 * LMEvents, settings and theme override of ogario/ogario.v4.js, on a fake clock and fake timers:
 * a replay recorded with the theme on shows its look with the player's switch off (never saved),
 * the scene follows the recorded clock and a seek at once, sounds stay silent, the end gives the
 * normal look back; with the player's own theme on, the replay's intensity and clock only while it
 * plays; a turn-off by the player during the replay holds; a press on the banner makes it the
 * player's own (LMexpress.js lmDyingLightOwnState). The Studio side is in replaystudio.js.
 * node developers/tests/dlreplay.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
const { readSource: _lmReadSource } = sourcePaths;

const rd = (f: string): string => _lmReadSource(f).replace(/\r\n/g, '\n');
const main = rd('ogario/ogario.v4.js'), dl = rd('extras/dyinglight.js');
const cutIn = (src: string, a: string, b: string): string => { const i = src.indexOf(a), j = src.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error('not found: ' + a); return src.slice(i, j); };
let fail = 0;
const check = (n: string, c: boolean, extra?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || extra === undefined ? '' : '  [' + extra + ']')); if (!c) fail++; };

let T = 0, seq = 0;
const timers = new Map<number, { fn: () => void; due: number }>();
const setTimeout_ = (fn: () => void, ms: number): number => { const id = ++seq; timers.set(id, { fn, due: T + (+ms || 0) }); return id; };
const clearTimeout_ = (id: number): void => { timers.delete(id); };
function advance(ms: number): void {
    const end = T + ms;
    for (;;) {
        let best: [number, { fn: () => void; due: number }] | null = null;
        for (const [id, t] of timers) if (t.due <= end && (!best || t.due < best[1].due)) best = [id, t];
        if (!best) break;
        timers.delete(best[0]);
        T = Math.max(T, best[1].due);
        best[1].fn();
    }
    T = Math.max(T, end);
}
interface StubEl {
    tag: string;
    attrs: Record<string, string>;
    style: { setProperty(): void };
    parentNode: ParentNodeStub | null;
    setAttribute(k: string, v: string): void;
    addEventListener(): void;
    removeEventListener(): void;
    getContext?: (() => { createRadialGradient(): { addColorStop(): void }; fillRect(): void }) | undefined;
}
interface ParentNodeStub {
    kids: StubEl[];
    appendChild(n: StubEl): StubEl;
    removeChild(n: StubEl): void;
}
/* a canvas draws nothing (the fog texture is made, its pixels are not looked at) */
const mkEl = (tag: string): StubEl => ({
    tag, attrs: {}, style: { setProperty() { } }, parentNode: null, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() { }, removeEventListener() { },
    getContext: tag === 'canvas' ? () => ({ createRadialGradient: () => ({ addColorStop() { } }), fillRect() { } }) : undefined
});
const mkParent = (): ParentNodeStub => ({ kids: [], appendChild(n) { n.parentNode = this; this.kids.push(n); return n; }, removeChild(n) { this.kids.splice(this.kids.indexOf(n), 1); n.parentNode = null; } });
const head = mkParent(), body = mkParent(), cls = new Set<string>();
const document = {
    hidden: false, head, body, activeElement: null,
    documentElement: { classList: { add(c: string) { cls.add(c); }, remove(c: string) { cls.delete(c); } } },
    createElement: mkEl, getElementById: () => null, addEventListener() { }, removeEventListener() { }
};
const pics: Img[] = [];
class Img {
    private _src = '';
    naturalWidth = 0;
    onload?: () => void;
    set src(u: string) { this._src = u; pics.push(this); }
    get src(): string { return this._src; }
}
const flushPics = (): void => { while (pics.length) { const im = pics.shift()!; im.naturalWidth = 64; if (im.onload) im.onload(); } };
const plays: string[] = [];
class Aud { paused = true; src = ''; play() { this.paused = false; } pause() { this.paused = true; } removeAttribute() { } load() { } }
let saves = 0, asked = 0, answer = true;

interface ReplayDlApi {
    state: string;
    generation: number;
    replayLook(look: Record<string, unknown> | null, keepOff?: boolean): boolean;
    isEnabled(): boolean;
    replayScoped(): boolean;
    getFallbackSkinKey(c: Record<string, unknown>): string | null;
    getBackground(): { url: string; grade?: boolean; gradeA?: number; fog?: boolean; fogA?: number } | null;
    replay(): { i: string } | null;
    intensity(): string;
    enable(opts?: { confirm?: boolean }): Promise<boolean>;
    disable(): Promise<void>;
}
interface DlReplayCtx {
    document: typeof document;
    Image: typeof Img;
    Audio: typeof Aud;
    console: { warn(): void; log(): void };
    Promise: PromiseConstructor;
    Object: ObjectConstructor;
    JSON: JSON;
    Array: ArrayConstructor;
    String: StringConstructor;
    Number: NumberConstructor;
    Error: ErrorConstructor;
    Map: MapConstructor;
    Math: Math;
    setTimeout: typeof setTimeout_;
    clearTimeout: typeof clearTimeout_;
    performance: { now(): number };
    LMNotifications: { play(a: { src: string }): void };
    toastr: { info(): void; warning(): void };
    legendmod: { play: boolean };
    lmT: (k: string) => string;
    application: { saveSettings(): void };
    confirm: () => boolean;
    localStorage: { removeItem(): void };
    window?: DlReplayCtx;
    defaultSettings?: Record<string, unknown>;
    defaultmapsettings?: { dyingLight: boolean; dyingLightIntensity: string };
    lmThemeEffective?: () => unknown;
    Settings?: Record<string, () => void>;
    LMDyingLight?: ReplayDlApi;
    LMDyingLightDirector?: { info(): { phase: string; replay: boolean; clock: number } };
    LMEvents?: { on(n: string, f: (d: { state: string }) => void): void; emit(n: string, d: Record<string, unknown>): void };
    lmDyingLightOwnState?: (l: ReplayDlApi) => string;
    _lmEvReplayOn?: boolean;
    dyinglight1load?: unknown;
}

const ctx: DlReplayCtx = {
    document, Image: Img, Audio: Aud, console: { warn() { }, log() { } }, Promise, Object, JSON, Array, String, Number, Error, Map, Math,
    setTimeout: setTimeout_, clearTimeout: clearTimeout_, performance: { now: () => T },
    LMNotifications: { play: (a) => plays.push(a.src) },
    toastr: { info() { plays.push('toast'); }, warning() { } },
    legendmod: { play: true }, lmT: k => k,
    application: { saveSettings() { saves++; } },
    confirm: () => { asked++; return answer; },
    localStorage: { removeItem() { } }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(cutIn(main, '(function () {\n    if (window.LMEvents && window.LMEvents._lm === 1)', '\nwindow.spects'), ctx);
vm.runInContext(cutIn(main, 'var defaultmapsettings = {', '\n};') + '\n};', ctx);
const painted: unknown[] = [];
vm.runInContext('var defaultSettings = { menuMainColor: "#01d9cc", menuPanelColor: "#00243e", menuPanelColor2: "#002f52", menuTextColor: "#ffffff", menuTextColor2: "#8096a7", hudMainColor: "#01d9cc", hudColor: "rgba(0,0,0,0.4)", hudTextColor: "#ffffff" };\n' +
    cutIn(main, 'var LM_THEME_OV_KEYS', '\nvar defaultSettings = {'), ctx);
ctx.Settings = { setMenuMainColor() { painted.push(ctx.lmThemeEffective!()); }, setMenuPanelColor() { }, setMenuTextColor() { }, setHudColors() { } };
vm.runInContext(dl, ctx);
/* the banner's view of the switch */
const dlCtrl = rd('LMexpress/modules/dyinglight/dyinglight.js');
vm.runInContext('var dlFetching = false;\n' + cutIn(dlCtrl, '    function ownState(api) {', '\n    function toggle() {') + '\nwindow.lmDyingLightOwnState = ownState;', ctx);
const D = ctx.defaultmapsettings!, L = ctx.LMDyingLight!, info = () => ctx.LMDyingLightDirector!.info();
const cell = { size: 100, targetNick: 'enemy', x: 0, y: 0 };
const flush = (): Promise<void> => new Promise(r => setImmediate(r));
const sceneOf = (): string | null => { const b = L.getBackground(); return b ? /backgrounds\/(back\d+)-/.exec(b.url)![1] : null; };
const states: string[] = [];
ctx.LMEvents!.on('dyingLightChange', d => states.push(d.state));

(async () => {
    check('start: the player\'s switch off, nothing on', D.dyingLight === false && L.state === 'off' && L.getFallbackSkinKey(cell) === null);
    ctx._lmEvReplayOn = true;

    /* ═══ the player's switch off: on for the replay only ═══ */
    check('replay look: asked with the switch off, it loads', L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 250000 }) === true && L.state === 'loading' && asked === 0);
    flushPics(); await flush();
    check('replay look: on with the zombie skins, for the replay only', L.isEnabled() && L.replayScoped() && /dyinglight\/skins\//.test(L.getFallbackSkinKey(cell) || '') && cls.has('lm-dl'));
    check('replay look: the switch stays off and nothing is saved, no question asked', D.dyingLight === false && saves === 0 && asked === 0);
    check('replay look: the banner shows the player\'s switch (off)', ctx.lmDyingLightOwnState!(L) === 'off');
    advance(1000); flushPics(); advance(1000);
    check('replay look: the scene of the recorded clock (night at 4:10)', info().phase === 'night' && info().replay === true && /^back(0|1)$/.test(sceneOf() || ''));
    check('replay look: the recorded intensity, the player\'s untouched', L.replay()!.i === 'nightmare' && L.intensity() === 'immersive' && D.dyingLightIntensity === 'immersive');

    /* a seek: the phase follows at once */
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 30000 });
    check('seek: the phase follows at once (day at 0:30)', info().phase === 'day');
    flushPics(); L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 31000 });
    check('seek: a scene shown less than 4 s ago stays until its cross-fade is over (no flashing)', /^back(0|1)$/.test(sceneOf() || ''));
    advance(4000);
    check('seek: its scene shown once loaded', /^back(9|8)$/.test(sceneOf() || ''));
    /* sought back and forth between deep night and day 8 times a second for 10 s: the scene
     * changes at most once in 4 s, the light of the hour and the fog at most 0.1 a second (flashing) */
    {
        /* the changes of the scene (the one shown before the seeks is no change) */
        let last = L.getBackground() && L.getBackground()!.url;
        const seen: Array<{ t: number; u: string }> = [], lights: Array<{ t: number; a: number; f: number }> = [];
        for (let i = 0; i < 80; i++) {
            L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: i % 2 ? 500000 + i : 30000 + i }); flushPics(); advance(125);
            const b = L.getBackground();
            if (b && b.url !== last) { seen.push({ t: T, u: b.url }); last = b.url; }
            lights.push({ t: T, a: b && b.grade ? b.gradeA! : 0, f: b && b.fog ? b.fogA! : 0 });
        }
        const gaps = seen.slice(1).map((x, i) => x.t - seen[i].t);
        /* over each second (8 samples) at most 0.1 and a step of one tick or seek (0.01 each) */
        const fast = (['a', 'f'] as const).some(k => lights.slice(8).some((x, i) => Math.abs(x[k] - lights[i][k]) > 0.1 + 1e-9) || lights.slice(1).some((x, i) => Math.abs(x[k] - lights[i][k]) > 0.02 + 1e-9));
        check('seek back and forth: the scene at most once in 4 s, the light and the fog eased (at most 0.1 a second)', seen.length >= 2 && gaps.every(g => g >= 4000) && !fast &&
            lights.some(x => x.f > 0) && lights.some(x => x.a > 0.05));
    }
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 31000 }); flushPics(); advance(4000);
    /* from day, deep night given 30 times a second for 3 s (a held seek key, a dragged bar): the
     * light and the fog still follow (a step under the rounding once froze them), eased */
    {
        const lk = () => { const b = L.getBackground(); return { a: b && b.grade ? b.gradeA! : 0, f: b && b.fog ? b.fogA! : 0 }; };
        const s0 = lk(), ls: Array<{ a: number; f: number }> = [];
        for (let i = 0; i < 90; i++) { L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 500000 + i * 33 }); flushPics(); advance(33); ls.push(lk()); }
        const s1 = lk(), fast = (['a', 'f'] as const).some(k => ls.slice(30).some((x, i) => x[k] - ls[i][k] > 0.1 + 1e-9));
        check('seeks 30 times a second: the light and the fog follow, at most 0.1 a second', s1.a - s0.a >= 0.2 && s1.f - s0.f >= 0.15 && !fast, JSON.stringify([s0, s1]));
        L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 31000 }); flushPics(); advance(6000);
    }
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 500000 });
    check('seek: deep night at 8:20', info().phase === 'deepNight');
    L.replayLook({ on: 1, i: 'nightmare', cy: 0, ck: 500000 });
    check('recorded without Day and night: the fixed scene', info().phase === 'night' && sceneOf() === 'back0');
    L.replayLook({ on: 1, i: 'competitive', cy: 1, ck: 30000 });
    check('recorded competitive: the fixed scene', info().phase === 'night' && sceneOf() === 'back0');
    L.replayLook({ on: 1, i: 'immersive', cy: 1 });
    check('no recorded clock: the fixed scene', info().phase === 'night' && sceneOf() === 'back0');

    /* silent: nightfall, rare events, deaths */
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 200000 }); flushPics();
    for (let i = 0; i < 300; i++) { advance(1000); L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 200000 + i * 1000 }); flushPics(); }
    ctx.LMEvents!.emit('death', { scope: 'all' });
    check('replay look: no sound, toast or figure while it plays (night fell and deep night came, a death)', plays.length === 0 && body.kids.length === 0 && info().phase === 'deepNight');

    /* the end */
    const nPaint = painted.length;
    check('end: replayLook(null)', L.replayLook(null) === true);
    check('end: the normal look exactly (off, no skins, no background, no class, no timer)', L.state === 'off' && L.getFallbackSkinKey(cell) === null && L.getBackground() === null &&
        !cls.has('lm-dl') && timers.size === 0 && ctx.dyinglight1load === null && head.kids.length === 0);
    check('end: the player\'s theme painted again', painted.length === nPaint + 1 && painted[painted.length - 1] === ctx.defaultSettings);
    check('end: the switch still off, never saved', D.dyingLight === false && saves === 0);
    check('end: nothing more to end', L.replayLook(null) === false);

    /* the replay ends while it still loads */
    L.replayLook({ on: 1, i: 'immersive', cy: 1, ck: 0 });
    L.replayLook(null);
    flushPics(); await flush();
    check('end while loading: stays off', L.state === 'off' && saves === 0 && timers.size === 0);

    /* the replay stopped while its picture loads, another one started at once (another recording):
     * the first picture coming late changes nothing, the second activation is the only one */
    states.length = 0;
    L.replayLook({ on: 1, i: 'immersive', cy: 1, ck: 0 });
    const slowPic = pics[pics.length - 1];
    L.replayLook(null);
    check('stopped while loading: off at once, the picture let go', L.state === 'off' && !slowPic.onload && L.getBackground() === null && timers.size === 0);
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 250000 });
    const gen2 = L.generation;
    flushPics(); await flush();
    check('stopped while loading, a new replay: on for it only, once, nothing saved', L.isEnabled() && L.replayScoped() && L.generation === gen2 && saves === 0 && D.dyingLight === false &&
        states.join() === 'loading,disabling,off,loading,on', states.join());
    /* seeks across scene changes: the scene of the position, also when the one asked for before
     * comes after the seek back */
    advance(1000); flushPics(); advance(1000);
    const nightScene = sceneOf();
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 30000 });
    const dayPics = pics.length;
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 251000 });
    flushPics(); L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 252000 }); advance(1000);
    check('seek to day and back before its scene came: the night scene stays, the late day picture not shown', info().phase === 'night' && /^back(0|1)$/.test(nightScene || '') && sceneOf() === nightScene && dayPics > 0, nightScene + ' ' + sceneOf());
    advance(4000);
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 500000 }); flushPics(); L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 501000 });
    const deepScene = sceneOf();
    advance(4000);
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 200000 }); flushPics(); L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 201000 });
    check('seek across phases forwards and back: each scene once loaded (deep night, then dusk)', /^back(5|2)$/.test(deepScene || '') && /^back(7|3)$/.test(sceneOf() || '') && info().phase === 'dusk', deepScene + ' ' + sceneOf());
    /* a seek to where the recording had the theme off (the Studio ends the look) and back on */
    L.replayLook(null);
    check('seek to where it was off: the normal look', L.state === 'off' && L.getBackground() === null && !cls.has('lm-dl') && timers.size === 0);
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 260000 }); flushPics(); await flush();
    check('  and back to where it was on: on again for the replay, nothing saved', L.isEnabled() && L.replayScoped() && saves === 0 && D.dyingLight === false);
    L.replayLook(null);

    /* a press on the banner while the replay's activation still loads: the player's own once it is on */
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 0 });
    saves = 0; asked = 0; answer = true;
    const pressed = L.enable({ confirm: true });
    check('press while the replay\'s activation loads: asked, nothing saved yet', asked === 1 && L.state === 'loading' && saves === 0);
    flushPics();
    check('  on, the player\'s own, saved on once', (await pressed) === true && L.isEnabled() && !L.replayScoped() && D.dyingLight === true && saves === 1 && ctx.lmDyingLightOwnState!(L) === 'on');
    L.replayLook(null);
    check('  the replay\'s end leaves it on (back to live play with the player\'s own)', L.state === 'on' && L.replay() === null && saves === 1);
    await L.disable();
    D.dyingLight = false; saves = 0; asked = 0;
    /* answered no: still the replay's only */
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 0 }); flushPics(); await flush();
    answer = false;
    check('press during the replay answered no: still the replay\'s only, nothing saved', (await L.enable({ confirm: true })) === false && asked === 1 && L.replayScoped() && saves === 0 && D.dyingLight === false);
    answer = true;
    L.replayLook(null);
    check('  the replay\'s end: off, never saved', L.state === 'off' && saves === 0 && D.dyingLight === false && timers.size === 0);
    asked = 0;

    /* ═══ the player turns it off during the replay: it stays off for that replay ═══ */
    L.replayLook({ on: 1, i: 'immersive', cy: 1, ck: 0 }); flushPics(); await flush();
    await L.disable();
    check('player off during the replay: off', L.state === 'off');
    check('player off: the next position does not turn it on again', L.replayLook({ on: 1, i: 'immersive', cy: 1, ck: 2000 }) === false && L.state === 'off');
    /* a seek over a recorded off point (replayLook(null, true)) and back to an on point: still off */
    L.replayLook(null, true);
    check('player off, a seek over an off point and back to on: still off', L.replayLook({ on: 1, i: 'immersive', cy: 1, ck: 3000 }) === false && L.state === 'off' && !L.replayScoped() && D.dyingLight === false);
    L.replayLook(null);
    /* the end of that session: the next replay shows its look again */
    L.replayLook({ on: 1, i: 'immersive', cy: 1, ck: 0 }); flushPics(); await flush();
    check('player off: after the end of that session the next replay shows its look again', L.isEnabled() && L.replayScoped());
    L.replayLook(null);

    /* ═══ a press on the banner during the replay: the player's own from then on ═══ */
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 0 }); flushPics(); await flush();
    saves = 0;
    answer = true;
    check('press during the replay: asked, kept on, saved on', (await L.enable({ confirm: true })) === true && asked === 1 && !L.replayScoped() && (D.dyingLight as boolean) === true && saves === 1 &&
        ctx.lmDyingLightOwnState!(L) === 'on');
    L.replayLook(null);
    check('press during the replay: the replay\'s end leaves the player\'s own on', L.state === 'on' && L.replay() === null);
    await L.disable();
    D.dyingLight = false; saves = 0;

    /* ═══ the player's own theme on: the recorded look only while the replay plays ═══ */
    ctx._lmEvReplayOn = false;
    let p = L.enable(); flushPics(); await p;
    saves = 0;
    advance(1000); flushPics(); advance(1000);
    const ownPhase = info().phase, ownClock = info().clock;
    check('own: on, day at its start', L.isEnabled() && ownPhase === 'day' && !L.replayScoped());
    ctx._lmEvReplayOn = true;
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 300000 });
    check('own + DL replay: the recorded phase at once, the switch untouched', info().phase === 'night' && L.isEnabled() && !L.replayScoped() && (D.dyingLight as boolean) === true && saves === 0);
    advance(3000);
    L.replayLook(null);
    ctx._lmEvReplayOn = false;
    plays.length = 0;
    advance(1000); flushPics(); advance(1000);
    check('own after the replay: still on, its own phase and clock, its intensity', L.isEnabled() && info().phase === ownPhase && info().clock >= ownClock + 5000 && L.intensity() === 'immersive' && L.replay() === null);
    check('own after the replay: no nightfall for the phase change back, nothing saved', plays.length === 0 && saves === 0 && (D.dyingLight as boolean) === true);
    await L.disable();

    /* the player's own theme turned off in a replay: off across the recording's off and on points */
    ctx._lmEvReplayOn = false;
    p = L.enable(); flushPics(); await p;
    ctx._lmEvReplayOn = true;
    L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 300000 });
    await L.disable();
    L.replayLook(null, true);
    check('own off in a replay, a seek over an off point and back to on: still off, saved off', L.replayLook({ on: 1, i: 'nightmare', cy: 1, ck: 301000 }) === false && L.state === 'off' && D.dyingLight === false);
    L.replayLook(null);
    ctx._lmEvReplayOn = false;

    if (fail) { console.log(fail + ' failure(s)'); process.exit(1); }
    console.log('all Dying Light replay checks passed');
})().catch(e => { console.log('FAIL threw: ' + (e && (e as Error).stack)); process.exit(1); });
