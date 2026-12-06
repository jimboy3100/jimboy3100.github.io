/* The Dying Light director (extras/dyinglight.js, the part after LMDyingLight) with the real
 * LMEvents and the real theme override of ogario/ogario.v4.js, on a fake clock and fake timers:
 * phase selection, scenes by phase, cooldowns and the gap between events, a hidden tab (paused, no
 * burst after), death / spawn / replay, competitive, teardown (no timer, listener, sound, figure,
 * style or theme colour left after the turn-off) and the theme colours over the player's theme;
 * six players with Full Map through the core's own multibox lifecycle; on / off 50 times with
 * nothing growing. On phones (headless Chrome): dlphones.js.
 * node developers/tests/dyinglightdirector.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import testHelpers = require('./lib/test-helpers');

const { readSource: _lmReadSource } = sourcePaths;
const rd = (f: string): string => _lmReadSource(f).replace(/\r\n/g, '\n');
const main = rd('ogario/ogario.v4.js'), dl = rd('extras/dyinglight.js');
/* an end marker written as a block comment may now be a JSDoc comment (the checked engine files): '/* X' also finds '/** X' */
const cutIn = (src: string, a: string, b: string): string => {
    const i = src.indexOf(a);
    let j = src.indexOf(b, i + a.length);
    if (j < 0 && b.indexOf('/* ') >= 0) j = src.indexOf(b.replace('/* ', '/** '), i + a.length);
    if (i < 0 || j < 0) throw new Error('not found: ' + a);
    return src.slice(i, j);
};
let fail = 0;
const check = (n: string, c: unknown, why?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || why === undefined ? '' : ' (' + String(why) + ')'));
    if (!c) fail++;
};

interface TimerEntry {
    fn: () => void;
    due: number;
}
interface FakeStyle {
    props: Record<string, string>;
    top?: string;
    zIndex?: string;
    backgroundImage?: string;
    opacity?: string;
    cssText?: string;
    transition?: string;
    setProperty(k: string, v: string): void;
}
interface FakeElement {
    tag: string;
    id?: string;
    className?: string;
    textContent?: string;
    width?: number;
    height?: number;
    attrs: Record<string, string>;
    style: FakeStyle;
    ls: Record<string, () => void>;
    parentNode: FakeContainer | null;
    getContext?: () => {
        fills: number;
        createRadialGradient(): { addColorStop(): void };
        fillRect(): void;
    };
    setAttribute(k: string, v: string): void;
    addEventListener(n: string, f: () => void): void;
    removeEventListener(n: string, f: () => void): void;
}
interface FakeContainer {
    kids: FakeElement[];
    appendChild(n: FakeElement): FakeElement;
    removeChild(n: FakeElement): void;
}
interface RectObj {
    left: number;
    right: number;
    top: number;
    bottom: number;
}
interface ThemeMap {
    menuMainColor: string;
    menuPanelColor: string;
    menuPanelColor2: string;
    menuTextColor: string;
    menuTextColor2: string;
    hudMainColor: string;
    hudColor: string;
    hudTextColor: string;
    chatColor: string;
    [key: string]: string;
}
interface DlLook {
    url: string;
    grade?: string | null;
    gradeA?: number;
    fog?: FakeElement | null;
    fogA?: number;
    fogStill?: boolean;
}
interface DlInfo {
    running: boolean;
    on: boolean;
    phase: string;
    clock: number;
    listeners: number;
    toasts: number;
    sounds: number;
    busy: boolean;
    loading: unknown;
    scene: unknown;
    ghost: unknown;
    threat: {
        timer: boolean;
        listeners: number;
        asked: boolean;
        shown: boolean;
        level: number;
    };
    audio: {
        ctx: string | null;
        bed: string | null;
        fading: number;
        fx: boolean;
        heart: {
            beats: number;
            level: number;
            bpm: number;
            vol: number;
        };
        events: Record<string, number>;
    };
}
interface DlApi {
    enable(opt?: { confirm?: boolean }): Promise<void>;
    disable(): Promise<void>;
    isEnabled(): boolean;
    getBackground(): DlLook | null;
    setIntensity(v: string): void;
    intensity(): string;
    setEffect(k: string, on: boolean): void;
    needsThreatData(): boolean;
    lite(): boolean;
    getFallbackSkinKey(c: Record<string, unknown>): string | null;
}
interface DlDirectorApi {
    phaseAt(ms: number): string;
    info(): DlInfo;
}
interface AudioParamMock {
    value: number;
    target?: number;
    ev: Array<Array<string | number>>;
    setValueAtTime(x: number, t: number): void;
    linearRampToValueAtTime(x: number, t: number): void;
    exponentialRampToValueAtTime(x: number, t: number): void;
    setTargetAtTime(x: number, t: number, c: number): void;
    cancelScheduledValues(t: number): void;
}
interface FakeAudioNode {
    kind: string;
    type?: string;
    to: FakeAudioNode[];
    off?: boolean;
    at?: number | null;
    end?: number | null;
    gain?: AudioParamMock;
    frequency?: AudioParamMock;
    Q?: AudioParamMock;
    delayTime?: AudioParamMock;
    pan?: AudioParamMock;
    buffer?: unknown;
    loop?: boolean;
    connect(d: FakeAudioNode): FakeAudioNode;
    disconnect(): void;
    start?(t: number): void;
    stop?(t: number): void;
}
interface FakeAcInstance {
    state: string;
    sampleRate: number;
    _acc: number;
    _t0: number;
    nodes: FakeAudioNode[];
    destination: FakeAudioNode;
    readonly currentTime: number;
}
interface UnitPlayer {
    player: boolean;
    number: number;
    slotId?: number;
    slotEpoch?: number;
    active: boolean;
    _lmLife?: number;
    connectionGeneration?: number;
    cells?: Array<{ x: number; y: number; size: number }>;
    play?: boolean;
    getOwnPlayerCells?(): Array<{ x: number; y: number; size: number }>;
    transformReady?(): boolean;
}
interface DlVmContext extends vm.Context {
    window: DlVmContext;
    document: {
        hidden: boolean;
        head: FakeContainer;
        body: FakeContainer;
        activeElement: { tagName: string } | null;
        documentElement: { classList: { add(): void; remove(): void } };
        createElement: (tag: string) => FakeElement;
        getElementById: (id: string) => unknown;
        addEventListener(n: string, f: (e?: { type: string }) => void): void;
        removeEventListener(n: string, f: (e?: { type: string }) => void): void;
    };
    Image: typeof Img;
    Audio: typeof Aud;
    LMNotifications: {
        soundVolume(ch: string): number;
        play(a: Aud, ch: string, g: number): void;
    };
    toastr: {
        info(m: string, t?: unknown, o?: { toastClass?: string }): Array<{ parentNode: FakeContainer }>;
        warning(): void;
        clear(el: unknown, o: { force?: boolean }): void;
    };
    legendmod: UnitPlayer & { _isReplay?: boolean; playerCells?: Array<{ x: number; y: number; size: number }> };
    lmT: (k: string) => string;
    /* the toast owner's escaper (utils/html-escape.js, loaded below) */
    LM?: { utils: { escapeBasic?: ((v: unknown) => string) | undefined } };
    LMEvents: {
        _has(n: string): boolean;
        emit(n: string, d?: Record<string, unknown>): void;
        on(n: string, f: (d: { scope: string; role: string; active: boolean; living: number }) => void): void;
        off(n: string, f: (d: { scope: string; role: string; active: boolean; living: number }) => void): void;
    };
    defaultmapsettings: {
        dyingLight: boolean;
        dyingLightIntensity: string;
        dyingLightVolume: number;
        dyingLightCycle: boolean;
        dyingLightScares: boolean;
        volGameplay: number;
        volMaster: number;
        reducedMotion: boolean;
        streamMode: boolean;
        [key: string]: unknown;
    };
    defaultSettings: ThemeMap;
    Settings: {
        setMenuMainColor(): void;
        setMenuPanelColor(): void;
        setMenuTextColor(): void;
        setHudColors(): void;
    };
    LMDyingLight: DlApi;
    LMDyingLightDirector: DlDirectorApi;
    lmThemeOverride(owner: string, patch: Partial<ThemeMap> | null): boolean;
    lmThemeEffective(): ThemeMap;
    __r: () => number;
    LMPractice?: { on: boolean } | undefined;
    _lmEvReplayOn?: boolean | undefined;
    isMobile?: boolean | undefined;
    getComputedStyle?: (() => { transform: string }) | undefined;
    matchMedia?: ((q: string) => { matches: boolean }) | undefined;
    drawRender?: {
        backgroundCanvas?: unknown;
        startSpawnBurst?(x: number, y: number, color?: string): void;
    } | undefined;
    innerWidth?: number | undefined;
    innerHeight?: number | undefined;
    lmDlThreat?: (() => { t: number; unit: number; level: number; valid: boolean } | null) | undefined;
    AudioContext?: (new () => FakeAcInstance) | (() => never) | undefined;
    navigator?: { deviceMemory?: number; userActivation?: { hasBeenActive: boolean } } | undefined;
    __t?: {
        analytics(b: boolean): { mc: string };
        gamepad(b: boolean): { mc: string };
        practice(): string;
        studio(): string;
        shop(): { mc: string };
    };
    lmThemeData(): { mc: string; pc: string };
    $: (() => { val(): string } | Array<{ value: string }> | { css(k: string, v: string): void }) | undefined;
    __hud?: { setHudColors(): void };
    hudCss?: string;
    spects: UnitPlayer[];
    multiboxPlayerEnabled: number | null;
    lmMbPlayers: {
        reserve(): { slotId: number; slotEpoch: number };
        attach(u: UnitPlayer): void;
    };
    lmMbPlayerEvent?: ((ev: string, p: UnitPlayer, why?: string, data?: Record<string, unknown>) => void) | undefined;
    lmDeathScope(n: number): string;
    lmMbAlive?: ((q: UnitPlayer | undefined | null) => boolean) | undefined;
    lmMbUnits?: ((out: UnitPlayer[]) => UnitPlayer[]) | undefined;
    lmSetMbUnit(n: number): void;
    lmMbFallbackUnit(p: UnitPlayer, why: string): number;
    lmMbFocused(): UnitPlayer | null;
    getActiveSpect(n: number): UnitPlayer | null;
    lmDlSkinCell(c: Record<string, unknown>): boolean;
    _lmCanonCarry(dst: Record<string, unknown>, src: Record<string, unknown>): void;
    lmCellIdentity(c: Record<string, unknown>): unknown;
    screen?: { width: number; height: number } | undefined;
    devicePixelRatio?: number | undefined;
}

/* fake clock and one-shot timers */
let T = 0, seq = 0;
const timers = new Map<number, TimerEntry>();
const setTimeout_ = (fn: () => void, ms?: number): number => { const id = ++seq; timers.set(id, { fn, due: T + (Number(ms) || 0) }); return id; };
const clearTimeout_ = (id: number): void => { timers.delete(id); };
function advance(ms: number, lateBy?: number): void {
    const end = T + ms;
    for (;;) {
        let best: [number, TimerEntry] | null = null;
        for (const [id, t] of timers) if (t.due <= end && (!best || t.due < best[1].due)) best = [id, t];
        if (!best) break;
        timers.delete(best[0]);
        T = Math.max(T, best[1].due + (lateBy || 0));
        best[1].fn();
    }
    T = Math.max(T, end);
}

/* page stand-ins */
const mkEl = (tag: string): FakeElement => {
    const el: FakeElement = {
        tag, attrs: {},
        style: { props: {}, setProperty(k: string, v: string) { this.props[k] = v; } },
        ls: {}, parentNode: null,
        setAttribute(k: string, v: string) { this.attrs[k] = v; },
        addEventListener(n: string, f: () => void) { this.ls[n] = f; },
        removeEventListener(n: string, f: () => void) { if (this.ls[n] === f) delete this.ls[n]; }
    };
    return el;
};
const parent = (): FakeContainer => ({
    kids: [],
    appendChild(n: FakeElement) { n.parentNode = this; this.kids.push(n); return n; },
    removeChild(n: FakeElement) { this.kids.splice(this.kids.indexOf(n), 1); n.parentNode = null; }
});
const head = parent(), body = parent();
const docLs: Record<string, Array<(e?: { type: string }) => void>> = {};
const document: DlVmContext['document'] = {
    hidden: false, head, body, activeElement: null,
    documentElement: { classList: { add() { }, remove() { } } },
    createElement: mkEl, getElementById: () => null,
    addEventListener(n: string, f: (e?: { type: string }) => void) { (docLs[n] = docLs[n] || []).push(f); },
    removeEventListener(n: string, f: (e?: { type: string }) => void) {
        const a = docLs[n] || [];
        const i = a.indexOf(f);
        if (i >= 0) a.splice(i, 1);
    }
};
const docCount = (): number => Object.values(docLs).reduce((n, a) => n + a.length, 0);
const fireVis = (): void => (docLs.visibilitychange || []).slice().forEach((f) => f());
const pics: Img[] = [];
class Img {
    _src = '';
    naturalWidth = 0;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(u: string) { this._src = u; pics.push(this); }
    get src(): string { return this._src; }
}
const flushPics = (ok = true): void => {
    while (pics.length) {
        const im = pics.shift()!;
        if (ok) { im.naturalWidth = 64; if (im.onload) im.onload(); }
        else if (im.onerror) im.onerror();
    }
};
const audios: Aud[] = [];
class Aud {
    paused = true;
    ended = false;
    volume = 1;
    srcSet: string[] = [];
    _src: string | undefined = undefined;
    constructor() { audios.push(this); }
    set src(u: string | undefined) { this._src = u; if (u !== undefined) this.srcSet.push(u); }
    get src(): string | undefined { return this._src; }
    play(): Promise<void> { this.paused = false; return Promise.resolve(); }
    pause(): void { this.paused = true; }
    removeAttribute(k: string): void { if (k === 'src') this._src = undefined; }
    load(): void { }
}
const plays: Array<{ t: number; id: string; ch: string; g: number }> = [];
const toasts: Array<{ t: number; m: string; o?: { toastClass?: string } | undefined; j: Array<{ parentNode: FakeContainer }> }> = [];
const warns: string[] = [];
const cleared: Array<{ el: unknown; o?: { force?: boolean } | undefined }> = [];
/* the sounds playing come to their end */
const endSounds = (): void => audios.forEach((a) => { a.paused = true; });
const ctx = {
    document, Image: Img, Audio: Aud,
    console: { warn: (m: string, e?: { message?: string }) => warns.push(m + ' ' + (e && e.message)), log() { } },
    Promise, Object, JSON, Array, String, Number, Error, Map,
    setTimeout: setTimeout_, clearTimeout: clearTimeout_, performance: { now: () => T },
    /* the mixer: Gameplay channel x master x the sound's gain, as ogario/modules/notifications.js */
    LMNotifications: {
        soundVolume: (ch: string) => ch === 'gameplay' ? ctx.defaultmapsettings.volGameplay * ctx.defaultmapsettings.volMaster : 1,
        play: (a: Aud, ch: string, g: number) => {
            plays.push({ t: T, id: /([\w-]+)\.mp3$/.exec(a.src || '')![1], ch, g });
            a.volume = ctx.LMNotifications.soundVolume(ch) * g;
            a.play();
        }
    },
    /* a toast is a jQuery set of one element on the page; clear(toast, opts) records what goes */
    toastr: {
        info: (m: string, _t?: unknown, o?: { toastClass?: string }) => {
            const j = [{ parentNode: body }];
            toasts.push({ t: T, m, o, j });
            return j;
        },
        warning() { },
        clear: (el: unknown, o?: { force?: boolean }) => { cleared.push({ el, o }); }
    },
    legendmod: { play: true, player: true, number: 0, active: true },
    lmT: (k: string) => k
} as unknown as DlVmContext;
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(cutIn(main, '(function () {\n    if (window.LMEvents && window.LMEvents._lm === 1)', '\nwindow.spects'), ctx);
vm.runInContext(cutIn(main, 'var defaultmapsettings = {', '\n};') + '\n};', ctx);
/* the real theme override, with the theme setters reporting the colours they paint */
const painted: ThemeMap[] = [];
vm.runInContext('var defaultSettings = { menuMainColor: "#01d9cc", menuPanelColor: "#00243e", menuPanelColor2: "#002f52", menuTextColor: "#ffffff", menuTextColor2: "#8096a7", hudMainColor: "#01d9cc", hudColor: "rgba(0,0,0,0.4)", hudTextColor: "#ffffff", chatColor: "#abc" };\n' +
    cutIn(main, 'var LM_THEME_OV_KEYS', '\nvar defaultSettings = {'), ctx);
ctx.Settings = { setMenuMainColor() { painted.push(ctx.lmThemeEffective()); }, setMenuPanelColor() { }, setMenuTextColor() { }, setHudColors() { } };
let R = 0;
vm.runInContext('Math.random = function () { return __r(); };', Object.assign(ctx, { __r: () => R }));
/* the story lines go through the toast owner, LM.ui.toast (utils/html-escape.js, theme/ui-kit.js) */
for (const f of ['utils/html-escape.js', 'theme/ui-kit.js']) vm.runInContext(rd('LMexpress/modules/' + f), ctx);
vm.runInContext(dl, ctx);
const D = ctx.defaultmapsettings, L = ctx.LMDyingLight, Dir = ctx.LMDyingLightDirector, info = (): DlInfo => Dir.info();

/* ═══ phases of the 10 minute cycle ═══ */
check('phases: day 0-3 min, dusk 3-4, night 4-8, deep night 8-9, dawn 9-10, then day again',
    ([[0, 'day'], [179999, 'day'], [180000, 'dusk'], [239999, 'dusk'], [240000, 'night'], [479999, 'night'], [480000, 'deepNight'],
        [540000, 'dawn'], [599999, 'dawn'], [600000, 'day'], [1080000, 'deepNight']] as Array<[number, string]>).every(([ms, id]) => Dir.phaseAt(ms) === id));
check('the new settings: off by default with Dying Light, immersive, full sound, cycle and scares on',
    D.dyingLight === false && D.dyingLightIntensity === 'immersive' && D.dyingLightVolume === 1 && D.dyingLightCycle === true && D.dyingLightScares === true);

(async () => {
    /* ═══ on: the clock runs, its colours over the theme ═══ */
    const lsBefore = docCount(), eventsBefore = ['death', 'spawn', 'disconnect', 'serverChange'].filter((n) => ctx.LMEvents._has(n)).length;
    let p = L.enable({ confirm: false });
    flushPics(true);
    await p;
    check('on: the director runs with one timer (and the threat look its own)', L.isEnabled() && info().running && timers.size === 2 && info().listeners === 6 &&
        info().threat.timer && info().threat.listeners === 6);
    check('theme: its colours painted over the player\'s, the player\'s theme unchanged',
        painted.length === 1 && painted[0].menuMainColor === '#db5a5f' && painted[0].hudColor === 'rgba(9,12,13,0.8)' && painted[0].chatColor === '#abc' &&
        ctx.defaultSettings.menuMainColor === '#01d9cc' && !Object.prototype.hasOwnProperty.call(ctx.defaultSettings, 'hudColor') === false);
    /* readable (WCAG AA, 4.5:1): the menu texts and the main colour (a text colour too: tabs,
     * titles) on both panel colours, the panel colour on the main colour (quick buttons), the HUD
     * texts on the HUD colour over anything (a white or a black cell under it) */
    {
        const rgb = (h: string): number[] => /^#/.test(h) ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : h.match(/[\d.]+/g)!.map(Number);
        const lum = (c: number[]): number => {
            const l = c.slice(0, 3).map((v) => v / 255).map((v) => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
            return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
        };
        const cr = (a: number[], b: number[]): number => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
        const over = (c: number[], under: number[]): number[] => c.slice(0, 3).map((v, i) => v * c[3] + under[i] * (1 - c[3]));
        const P = painted[0], panels = [rgb(P.menuPanelColor), rgb(P.menuPanelColor2)], hud = rgb(P.hudColor);
        const menu = ['menuTextColor', 'menuTextColor2', 'menuMainColor'].every((k) => panels.every((pn) => cr(rgb(P[k]), pn) >= 4.5)) && cr(rgb(P.menuPanelColor2), rgb(P.menuMainColor)) >= 4.5;
        const hudOk = ['hudTextColor', 'hudMainColor'].every((k) => [[255, 255, 255], [0, 0, 0]].every((u) => cr(rgb(P[k]), over(hud, u)) >= 4.5));
        check('theme: its menu and HUD texts readable on its colours (4.5:1)', menu && hudOk);
    }
    const fixed = L.getBackground()!;
    check('the fixed scene until the first phase scene is there', fixed && /back0-1920\.webp$/.test(fixed.url));

    advance(1000);
    check('day: its scene loads (small screen: the small copy)', pics.length === 1 && /backgrounds\/back9-1280\.webp$/.test(pics[0].src) && L.getBackground() === fixed);
    flushPics(true);
    advance(1000);
    check('day: its scene shown once loaded', /back9-1280\.webp$/.test(L.getBackground()!.url) && info().phase === 'day');

    /* the next scene in the last 30 s of a phase, shown at the change */
    advance(145000);
    check('no next scene before the last 30 s', pics.length === 0);
    advance(5000);
    check('dusk scene loads in the last 30 s of day', pics.length === 1 && /back7-1200\.webp$/.test(pics[0].src) && /back9/.test(L.getBackground()!.url));
    flushPics(true);
    advance(30000);
    check('dusk: its scene at the change', info().phase === 'dusk' && /back7-1200\.webp$/.test(L.getBackground()!.url));

    /* ═══ events: cooldowns, the gap between any two, nightfall once a cycle ═══ */
    plays.length = 0; toasts.length = 0;
    const figures: Array<{ t: number; cls: FakeElement | null; clock: number }> = [];
    const bodyAppend = body.appendChild.bind(body);
    body.appendChild = (n: FakeElement) => { figures.push({ t: T, cls: n.attrs && n.tag === 'div' ? n : null, clock: info().clock }); return bodyAppend(n); };
    /* a fixed pseudo-random sequence (mulberry32) */
    let seed = 7;
    ctx.__r = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const log: Array<{ E: number; ph: string; n: number; plays: string[] }> = [];
    /* Legend's Reduced motion (on by default) for the first half, then off */
    D.reducedMotion = true;
    let calmFigures: Array<{ t: number; cls: FakeElement | null; clock: number }> = [];
    for (let i = 0; i < 4500; i++) {
        if (i === 3000) { calmFigures = figures.slice(); D.reducedMotion = false; }
        const before = plays.length + figures.length;
        endSounds();
        advance(1000);
        flushPics(true);
        const E = info().clock;
        if (plays.length + figures.length > before) {
            const newPlays = plays.slice(plays.length - (plays.length + figures.length - before)).map((x) => x.id);
            log.push({ E, ph: info().phase, n: plays.length + figures.length - before, plays: newPlays });
        }
    }
    const radios = plays.filter((x) => /^radio-/.test(x.id)), chimes = plays.filter((x) => x.id === 'chime');
    const rare = [...radios.map((x) => x.t), ...figures.map((x) => x.t)].sort((a, b) => a - b);
    const gaps = rare.slice(1).map((t, i) => t - rare[i]);
    check('rare events happen (radio and figures), each at most one at a time', radios.length >= 2 && figures.length >= 2 && log.every((l) => l.n <= 1 || (l.n === 2 && l.plays.includes('chime'))));
    check('at least 150 s between two rare events (immersive)', gaps.length > 0 && gaps.every((g) => g >= 150000));
    const sameGaps = (arr: number[], cd: number): boolean => arr.slice(1).every((t, i) => t - arr[i] >= cd);
    check('radio cooldown 120 s, figures 120 s / 180 s', sameGaps(radios.map((x) => x.t), 120000) && sameGaps(figures.map((x) => x.t), 120000));
    const order = ['radio-join', 'radio-spectate', 'radio-profile'];
    check('radio calls rotate and carry a story line', radios.slice(1).every((x, i) => order.indexOf(x.id) === (order.indexOf(radios[i].id) + 1) % 3) &&
        toasts.some((x) => x.m === 'pkg.dlv3dir.radio1' && x.o && /lm-dl-toast/.test(x.o.toastClass || '')));
    /* 75 minutes from 3:02 into the cycle: 8 nights begin */
    check('nightfall: once per cycle, a quiet chime and a scenery note', chimes.length === 8 && toasts.filter((x) => x.m === 'pkg.dlv3dir.nightfall').length === 8 &&
        sameGaps(chimes.map((x) => x.t), 600000) && chimes.every((x) => Math.abs(x.g - 0.24 * 0.38) < 1e-9));
    const radioGains: Record<string, number> = { 'radio-join': 0.5, 'radio-spectate': 0.39, 'radio-profile': 0.87 };
    check('sounds: gameplay channel, gains inside 0..1 (suggested x kind), at most 2 elements', plays.every((x) => x.ch === 'gameplay' && x.g > 0 && x.g <= 1) &&
        radios.every((x) => Math.abs(x.g - radioGains[x.id] * 0.32) < 1e-9) && audios.length <= 2);
    const kind = (f: { cls: FakeElement | null }): string => (f.cls && f.cls.className) || '';
    check('Reduced motion: only the slow watcher, then also the sudden shadow', calmFigures.length >= 1 && calmFigures.every((f) => /lm-dl-watcher/.test(kind(f))) &&
        figures.slice(calmFigures.length).some((f) => !/lm-dl-watcher/.test(kind(f)) && /lm-dl-ghost-[lr]/.test(kind(f))));
    ctx.matchMedia = (q: string) => ({ matches: /reduce/.test(q) });
    const nFig = figures.length;
    for (let i = 0; i < 1200; i++) { endSounds(); advance(1000); flushPics(true); }
    check('the system reduced motion: no figures', figures.length === nFig && radios.length > 0);
    delete ctx.matchMedia;
    check('a figure goes away after its time', !info().ghost || body.kids.length <= 1);
    body.appendChild = bodyAppend;

    /* ═══ hidden tab: paused, no catch-up ═══ */
    advance(3000);
    const cl = info().clock, ph = info().phase, nPlays = plays.length, nToasts = toasts.length;
    audios.forEach((a) => { a.paused = false; });
    document.hidden = true; fireVis();
    check('hidden: no timer, sounds paused, clock stopped', timers.size === 0 && !info().running && audios.every((a) => a.paused));
    T += 25 * 60000;
    document.hidden = false; fireVis();
    check('back: same clock and phase as when hidden', Math.abs(info().clock - cl) < 1 && info().phase === ph && timers.size === 2);
    advance(1000); flushPics(true); advance(1000);
    check('back: no burst of events', plays.length === nPlays && toasts.length === nToasts);

    /* ═══ death, spawn, replay, volume ═══ */
    plays.length = 0;
    ctx.LMEvents.emit('death', { scope: 'unit', unit: 0 });
    check('a multibox unit lost (no Game Over): no death signal', plays.length === 0);
    ctx.LMEvents.emit('death', { scope: 'all', unit: 0 });
    check('death: its signal once', plays.length === 1 && plays[0].id === 'death-1' && Math.abs(plays[0].g - 0.15 * 0.42) < 1e-9);
    ctx.LMEvents.emit('death', { scope: 'all' });
    check('a second death within 10 s: no repeat', plays.length === 1);
    ctx.LMEvents.emit('spawn', {});
    check('a quick respawn stops it', audios.every((a) => a.paused));
    advance(11000);
    ctx.legendmod._isReplay = true;
    ctx.LMEvents.emit('death', { scope: 'all' });
    check('replay: no death signal', plays.length === 1);
    ctx.legendmod._isReplay = false;
    ctx.LMPractice = { on: true };
    ctx.LMEvents.emit('death', { scope: 'all' });
    ctx.LMEvents.emit('disconnect', { playing: true });
    check('practice arena: no death or signal-lost sound', plays.length === 1);
    ctx.LMPractice = { on: false };
    ctx._lmEvReplayOn = true;
    ctx.LMEvents.emit('death', { scope: 'all' });
    check('Replay Studio replay: no death sound', plays.length === 1);
    ctx._lmEvReplayOn = false;
    D.dyingLightVolume = 0.5;
    ctx.LMEvents.emit('death', { scope: 'all' });
    check('its sound level halves the gain', plays.length === 2 && plays[1].id === 'death-2' && Math.abs(plays[1].g - 1 * 0.42 * 0.5) < 1e-9);
    {
        /* a volume change while it plays: the sound goes on at the new volume (no restart) */
        const a = audios.find((x) => !x.paused)!, v0 = a && a.volume;
        const set = (k: string, v: number): void => { D[k] = v; ctx.LMEvents.emit('settingsChange', { key: k, value: v }); };
        set('volGameplay', 0.5);
        const v1 = a.volume;
        set('dyingLightVolume', 1);
        const v2 = a.volume;
        set('volMaster', 0);
        const v3 = a.volume;
        set('volMaster', 1); set('volGameplay', 1); set('dyingLightVolume', 0.5);
        check('volume: a playing sound follows the Gameplay, master and Dying Light levels live', a && Math.abs(v0 - 0.21) < 1e-9 &&
            Math.abs(v1 - 0.105) < 1e-9 && Math.abs(v2 - 0.21) < 1e-9 && v3 === 0 && Math.abs(a.volume - 0.21) < 1e-9 && !a.paused &&
            plays.length === 2, [v0, v1, v2, v3, a && a.volume].join());
        a.paused = true;
        set('volGameplay', 0.2);
        check('volume: a sound that ended is left alone', Math.abs(a.volume - 0.21) < 1e-9);
        set('volGameplay', 1);
    }
    D.dyingLightVolume = 0;
    advance(11000);
    ctx.LMEvents.emit('death', { scope: 'all' });
    check('sound level 0: nothing played', plays.length === 2);
    D.dyingLightVolume = 1;
    ctx.LMEvents.emit('disconnect', { playing: false });
    ctx.LMEvents.emit('disconnect', { playing: true });
    check('a dropped connection while playing: signal lost once', plays.length === 3 && plays[2].id === 'signal-lost');

    /* ═══ a busy page: late ticks ═══ */
    advance(6000, 600);
    check('three late ticks: busy (no scares, scene kept)', info().busy === true);
    advance(12000);
    check('ten on time: not busy', info().busy === false);

    /* ═══ competitive: fixed scene, no surprises ═══ */
    L.setIntensity('competitive');
    plays.length = 0; toasts.length = 0;
    const kids = body.kids.length;
    advance(1000);
    check('competitive: the fixed scene', L.getBackground() === fixed);
    advance(20 * 60000);
    check('competitive: no rare events or nightfall in 20 min', plays.length === 0 && toasts.length === 0 && body.kids.length === kids);
    ctx.LMEvents.emit('death', { scope: 'all' });
    check('competitive: the death signal stays', plays.length === 1);
    L.setIntensity('immersive');
    D.dyingLightCycle = false;
    advance(1000);
    check('day and night off: the fixed scene', L.getBackground() === fixed);
    D.dyingLightCycle = true;

    /* ═══ Stream mode: no figures and no story lines (the sounds stay) ═══ */
    D.streamMode = true;
    plays.length = 0; toasts.length = 0;
    {
        const n0 = body.kids.length;
        let added = 0;
        const bodyAppend2 = body.appendChild.bind(body);
        body.appendChild = (n: FakeElement) => { added++; return bodyAppend2(n); };
        /* each sound comes to its end before the next roll */
        for (let i = 0; i < 180; i++) { endSounds(); advance(10000); }
        body.appendChild = bodyAppend2;
        check('Stream mode: no figure or toast in 30 min, the radio still heard', added === 0 && toasts.length === 0 && body.kids.length === n0 && plays.some((pl) => /^radio-/.test(pl.id)));
    }
    D.streamMode = false;

    /* ═══ a phone: the story lines take no taps and show at the top centre (the popups sit at the
     * bottom left over the phone buttons), unless the HUD layout gave the popups a place ═══ */
    {
        /* the later checks keep their pseudo-random sequence */
        const seed0 = seed;
        const lines = () => { toasts.length = 0; for (let i = 0; i < 180 && !toasts.length; i++) { endSounds(); advance(10000); } return toasts.slice(); };
        ctx.isMobile = true;
        const ph2a = lines();
        /* the top centre is one spot: a story line still there goes for the next one */
        cleared.length = 0;
        const ph2b = lines();
        const swap = cleared.slice();
        const gid = document.getElementById;
        document.getElementById = (id: string) => id === 'toast-container' ? { id } : gid(id);
        ctx.getComputedStyle = () => ({ transform: 'matrix(0.8, 0, 0, 0.8, 0, 0)' });
        const placed = lines();
        delete ctx.getComputedStyle;
        document.getElementById = gid;
        ctx.isMobile = false;
        const desk = lines();
        const later = cleared.length - swap.length;
        const cl = (x: { o?: { toastClass?: string } | undefined }): string[] => (x.o!.toastClass || '').split(' ');
        check('phone: story lines take no taps, at the top centre', ph2a.length > 0 && ph2a.every((x) => cl(x).includes('lm-dl-toast-ph') && cl(x).includes('lm-dl-toast-top')));
        check('...a new one at the top centre replaces the one still there (force, only that one)', ph2b.length > 0 && swap.length === 1 && swap[0].el === ph2a[ph2a.length - 1].j && swap[0].o && swap[0].o.force === true);
        check('...placed by the HUD layout or not a phone: none dismissed for the next', later === 0);
        check('...popups placed by the HUD layout: no taps, left where they are', placed.length > 0 && placed.every((x) => cl(x).includes('lm-dl-toast-ph') && !cl(x).includes('lm-dl-toast-top')));
        check('...not a phone: as before', desk.length > 0 && desk.every((x) => x.o!.toastClass === 'toast lm-dl-toast'));
        seed = seed0;
    }

    /* ═══ the toast owner without its escaper: no story line (LM.ui.toast fails closed), the sounds stay ═══ */
    {
        const seed0 = seed, u = ctx.LM && ctx.LM.utils, esc = u ? u.escapeBasic : undefined;
        if (u) u.escapeBasic = undefined;
        toasts.length = 0; plays.length = 0;
        for (let i = 0; i < 180; i++) { endSounds(); advance(10000); }
        if (u) u.escapeBasic = esc;
        check('no escaper (LM.utils.escapeBasic): no story line in 30 min, the radio still heard', !!u && toasts.length === 0 && plays.some((pl) => /^radio-/.test(pl.id)));
        seed = seed0;
    }

    /* ═══ the light of the hour: gradual, darker towards deep night, the background's only ═══ */
    {
        /* a fresh activation (the scenes failed above are not asked again in that one) */
        await L.disable(); p = L.enable(); flushPics(true); await p;
        const samples: Array<{ ph: string; a: number; g: string | null | undefined; b: DlLook }> = [];
        for (let i = 0; i < 600; i++) {
            endSounds(); advance(1000); flushPics(true);
            const b = L.getBackground();
            if (b && b.grade !== undefined) samples.push({ ph: info().phase, a: b.gradeA!, g: b.grade, b });
        }
        const avg = (ph3: string): number => { const s = samples.filter((x) => x.ph === ph3); return s.reduce((n, x) => n + x.a, 0) / (s.length || 1); };
        const steps = samples.slice(1).map((x, i) => Math.abs(x.a - samples[i].a));
        check('light: a whole cycle of scenes with their light', samples.length >= 590 && ['day', 'dusk', 'night', 'deepNight', 'dawn'].every((ph3) => samples.some((x) => x.ph === ph3)));
        check('light: gradual (at most 0.015 a second), never more than half dark', Math.max(...steps) <= 0.015 && samples.every((x) => x.a >= 0 && x.a <= 0.5));
        check('light: darker from day to dusk to night to deep night, dawn lifts it', avg('day') < avg('dusk') && avg('dusk') < avg('night') && avg('night') < avg('deepNight') &&
            avg('dawn') < avg('deepNight') && samples.filter((x) => x.ph === 'night').some((x) => x.a > samples.find((y) => y.ph === 'night')!.a + 0.05));
        check('light: a colour with it, a new look only when it changed (one a second at most)', samples.every((x) => x.a === 0 ? x.g === null : /^rgb\(\d+,\d+,\d+\)$/.test(x.g || '')) &&
            L.getBackground() === L.getBackground() && Object.isFrozen(L.getBackground()));
        L.setIntensity('competitive');
        advance(1000);
        check('light: none on the fixed scene (Competitive)', /back0-1920\.webp$/.test(L.getBackground()!.url) && !L.getBackground()!.grade);
        L.setIntensity('immersive');
        advance(1000); flushPics(true); advance(1000);
    }

    /* ═══ the moving fog: one small texture per activation, by phase, the background's only ═══ */
    {
        /* a page that can make the texture (a 2d canvas with gradients) */
        const made: FakeElement[] = [];
        const mk0 = document.createElement;
        document.createElement = (tag: string) => {
            const el = mkEl(tag);
            if (tag === 'canvas') {
                made.push(el);
                el.getContext = () => ({ fills: 0, createRadialGradient() { return { addColorStop() { } }; }, fillRect() { this.fills++; } });
            }
            return el;
        };
        const cycle = (): Array<{ ph: string; a: number; f: FakeElement | null | undefined; still: boolean | undefined }> => {
            const out: Array<{ ph: string; a: number; f: FakeElement | null | undefined; still: boolean | undefined }> = [];
            for (let i = 0; i < 600; i++) {
                endSounds(); advance(1000); flushPics(true);
                const b = L.getBackground();
                if (b && b.grade !== undefined) out.push({ ph: info().phase, a: b.fogA!, f: b.fog, still: b.fogStill });
            }
            return out;
        };
        D.reducedMotion = false;
        await L.disable(); p = L.enable(); flushPics(true); await p;
        const fs = cycle();
        const avg = (ph3: string): number => { const s = fs.filter((x) => x.ph === ph3); return s.reduce((n, x) => n + x.a, 0) / (s.length || 1); };
        const tex = fs.filter((x) => x.f).map((x) => x.f);
        check('fog: none by day, from dusk thicker to deep night, thinning at dawn', fs.length >= 590 && fs.filter((x) => x.ph === 'day').every((x) => x.a === 0 && x.f === null) &&
            avg('dusk') > 0 && avg('dusk') < avg('night') && avg('night') < avg('deepNight') && avg('dawn') < avg('deepNight') && fs.every((x) => x.a >= 0 && x.a <= 0.25), JSON.stringify([avg('dusk'), avg('night'), avg('deepNight'), avg('dawn')]));
        check('fog: one 256 px texture made once for the activation, drifting (not still)', made.length === 1 && tex.length > 300 && tex.every((t) => t === made[0]) &&
            made[0].width === 256 && made[0].height === 256 && fs.filter((x) => x.f).every((x) => x.still === false), made.length + ' ' + tex.length);
        /* Reduced motion: still */
        for (let i = 0; i < 600 && !(L.getBackground() || {} as Partial<DlLook>).fog; i++) { endSounds(); advance(1000); flushPics(true); }
        D.reducedMotion = true;
        advance(1000);
        check('fog with Reduced motion: still', L.getBackground()!.fog === made[0] && L.getBackground()!.fogStill === true);
        D.reducedMotion = false;
        L.setIntensity('competitive');
        advance(1000);
        check('fog: none on the fixed scene (Competitive)', !L.getBackground()!.fog && !L.getBackground()!.fogA);
        L.setIntensity('immersive');
        D.dyingLightCycle = false;
        advance(1000);
        check('fog: none with Day and night off', !L.getBackground()!.fog && !L.getBackground()!.fogA);
        D.dyingLightCycle = true;
        await L.disable();
        check('fog: released on disable (no look, no fog)', L.getBackground() === null);
        /* the next activation makes its own texture */
        p = L.enable(); flushPics(true); await p;
        for (let i = 0; i < 600 && !(L.getBackground() || {} as Partial<DlLook>).fog; i++) { endSounds(); advance(1000); flushPics(true); }
        check('fog: a new activation makes its own texture once', made.length === 2 && L.getBackground()!.fog === made[1]);
        /* a weak device (decided at the enable): no fog */
        ctx.navigator = { deviceMemory: 2 };
        await L.disable(); p = L.enable(); flushPics(true); await p;
        const weak = cycle();
        check('fog: none on a weak device', weak.length >= 590 && weak.every((x) => !x.f && x.a === 0) && made.length === 2);
        delete ctx.navigator;
        document.createElement = mk0;
        await L.disable(); p = L.enable(); flushPics(true); await p;
        const none = cycle();
        check('fog: none where no texture can be made (the light stays)', none.every((x) => !x.f && x.a === 0) && none.some((x) => x.ph === 'night'));
    }

    /* ═══ the figures: drawn silhouettes, placed clear of the HUD, in the scene's layer ═══ */
    {
        interface LayerNode {
            style: { zIndex: string };
            parentNode?: unknown;
            nextSibling?: LayerNode | null;
        }
        const layer: {
            kids: Array<LayerNode | FakeElement>;
            insertBefore(n: FakeElement, ref: LayerNode): FakeElement;
            removeChild(n: FakeElement): void;
        } = {
            kids: [],
            insertBefore(n: FakeElement, ref: LayerNode) {
                n.parentNode = this as unknown as FakeContainer;
                const i = this.kids.indexOf(ref);
                this.kids.splice(i < 0 ? this.kids.length : i, 0, n);
                return n;
            },
            removeChild(n: FakeElement) { this.kids.splice(this.kids.indexOf(n), 1); n.parentNode = null; }
        };
        const bgc: LayerNode = { style: { zIndex: '3' }, parentNode: layer, get nextSibling() { return (layer.kids[layer.kids.indexOf(this) + 1] as LayerNode) || null; } };
        const grid: LayerNode = { style: { zIndex: '4' } };
        layer.kids.push(bgc, grid);
        ctx.drawRender = { backgroundCanvas: bgc };
        ctx.innerWidth = 1000; ctx.innerHeight = 600;
        /* the minimap at the bottom right, the chat at the bottom left, the leaderboard top right */
        const hud: Record<string, RectObj> = {
            'minimap-hud': { left: 800, right: 1000, top: 400, bottom: 600 },
            'chat-box': { left: 0, right: 300, top: 380, bottom: 600 },
            'leaderboard-hud': { left: 820, right: 1000, top: 0, bottom: 260 }
        };
        document.getElementById = (id: string) => hud[id] ? { getBoundingClientRect: () => Object.assign({ width: 1, height: 1 }, hud[id]) } : null;
        const got: Array<{ n: FakeElement; after: LayerNode | FakeElement }> = [];
        const ins = layer.insertBefore.bind(layer);
        layer.insertBefore = (n: FakeElement, ref: LayerNode) => { got.push({ n, after: layer.kids[layer.kids.indexOf(ref) - 1] }); return ins(n, ref); };
        D.reducedMotion = false;
        for (let i = 0; i < 3600 && got.length < 6; i++) { endSounds(); advance(1000); flushPics(true); }
        const css = (head.kids.find((n) => n.id === 'lm-dl-director-style') || {} as Partial<FakeElement>).textContent || '';
        const box = (n: FakeElement): { x0: number; x1: number; y0: number; y1: number } => {
            const w = /lm-dl-watcher/.test(n.className || ''), top = parseInt(n.style.top || '0', 10), h = w ? 102 : 204, ww = w ? 46.2 : 122.4;
            const x0 = /ghost-l/.test(n.className || '') ? (w ? 30 : 0) : 1000 - (w ? 30 + ww : ww * 0.8);
            return { x0, x1: x0 + ww, y0: top, y1: top + h };
        };
        const hits = got.filter((g) => { const b = box(g.n); return Object.values(hud).some((r) => r.left < b.x1 && r.right > b.x0 && r.top < b.y1 && r.bottom > b.y0); });
        check('figures: drawn silhouettes (SVG made here), no zombie skin picture, no filter', got.length >= 2 &&
            got.every((g) => /^url\("data:image\/svg\+xml,/.test(g.n.style.backgroundImage || '') && !/webp|png/.test(g.n.style.backgroundImage || '')) && !/filter:/.test(css));
        check('figures: both kinds, each moving its own way (lurker leans in from its side, watcher breathes)', got.some((g) => /lm-dl-watcher/.test(g.n.className || '')) &&
            got.some((g) => !/lm-dl-watcher/.test(g.n.className || '')) && /@keyframes lm-dl-pass-l/.test(css) && /@keyframes lm-dl-pass-r/.test(css) && /@keyframes lm-dl-watch/.test(css));
        check('figures: sized for phones too (at most 34 % of the short side, 240 px)', /height:min\(34vmin,240px\)/.test(css) && /height:min\(17vmin,120px\)/.test(css));
        check('figures: placed clear of the HUD parts on the screen', got.every((g) => /^\d+px$/.test(g.n.style.top || '')) && hits.length === 0);
        check('figures: in the scene\'s layer, right above the map background canvas (under the grid and the cells), no clicks',
            got.every((g) => g.after === bgc && g.n.style.zIndex === '3') && /pointer-events:none/.test(css) && got.every((g) => g.n.attrs['aria-hidden'] === 'true'));
        /* Legend's Reduced motion: only a fade */
        D.reducedMotion = true;
        const n1 = got.length;
        for (let i = 0; i < 3600 && got.length < n1 + 1; i++) { endSounds(); advance(1000); flushPics(true); }
        check('Reduced motion: the watcher only fades (no movement)', got.length > n1 && got.slice(n1).every((g) => /lm-dl-calm/.test(g.n.className || '') && /lm-dl-watcher/.test(g.n.className || '')) &&
            /\.lm-dl-ghost\.lm-dl-calm\{animation-name:lm-dl-fade\}/.test(css) && !/@keyframes lm-dl-fade\{[^}]*transform/.test(css));
        /* the whole side covered: no figure at all */
        hud['chat-box'] = { left: 0, right: 1000, top: 0, bottom: 600 };
        const n2 = got.length;
        for (let i = 0; i < 1800; i++) { endSounds(); advance(1000); flushPics(true); }
        check('no free place: no figure', got.length === n2);
        layer.insertBefore = ins;
        document.getElementById = () => null;
        delete ctx.drawRender; delete ctx.innerWidth; delete ctx.innerHeight;
        D.reducedMotion = true;
        advance(5000);
    }

    /* ═══ the threat look: compareCells' level, 4 Hz, up after 250 ms, down after 1.5 s ═══ */
    {
        let snap: { t: number; unit: number; level: number; valid: boolean } | null = null;
        ctx.lmDlThreat = () => snap;
        const thr = () => info().threat;
        const vig = () => body.kids.find((n) => n.className === 'lm-dl-threat');
        /* a fresh level from the frames before each tick */
        const run = (ms: number, level: number, unit?: number, valid?: boolean): void => {
            for (let e = 0; e < ms; e += 250) { snap = { t: T, unit: unit || 0, level, valid: valid !== false }; advance(250); }
        };
        check('threat: asked while on (Immersive)', thr().asked && L.needsThreatData() === true && !thr().shown);
        run(250, 2);
        check('threat: not shown before it held 250 ms', thr().level === 0 && !vig());
        run(250, 2);
        const v = vig()!;
        check('threat: shown after 250 ms, decorative (no clicks, under the HUD)', thr().level === 2 && v && v.style.opacity === '0.85' &&
            /pointer-events:none/.test(v.style.cssText || '') && /z-index:1;/.test(v.style.cssText || '') && v.attrs['aria-hidden'] === 'true');
        run(500, 0); run(500, 2);
        check('threat: a short gap keeps it (hysteresis)', thr().level === 2);
        run(1250, 0);
        check('threat: still shown 1.25 s after the danger', thr().level === 2);
        run(500, 0);
        check('threat: gone 1.5 s after the danger', thr().level === 0 && v.style.opacity === '0');
        run(500, 1);
        check('threat: a bigger player near is level 1', thr().level === 1 && v.style.opacity === '0.45');
        snap = { t: T - 5000, unit: 0, level: 2, valid: true };
        advance(2000);
        check('threat: the level of an old frame is not used', thr().level === 0);
        run(2000, 2, 0, false);
        check('threat: not valid (spectating, menu) shows nothing', thr().level === 0);
        run(500, 2);
        ctx.LMEvents.emit('death', { scope: 'all' });
        check('threat: a death resets it at once', thr().level === 0 && v.style.opacity === '0' && v.style.transition === 'none');
        run(500, 2);
        run(250, 2, 4);
        check('threat: another player to control starts from zero', thr().level === 0);
        run(250, 2, 4);
        check('...and shows its own level after 250 ms', thr().level === 2);
        /* photosensitivity: the edge covers a large part of the screen. The player you control
         * switched quickly while in danger (each switch takes it down at once): whatever the
         * pace (260-600 ms) and its phase against the 4 Hz reading, it comes up at most twice in
         * any second (a new rise needs a reading to start the 250 ms hold), under 3 flashes */
        {
            let worst = 0;
            for (let gap = 260; gap <= 600; gap += 20) {
                for (let ph3 = 0; ph3 < 250; ph3 += 50) {
                    advance(ph3);
                    const at: number[] = [];
                    let was = thr().level;
                    for (let e = 0; e < 4000; e += 10) {
                        if (e % gap === 0) ctx.LMEvents.emit('multiboxSwap', {});
                        snap = { t: T, unit: 4, level: 2, valid: true };
                        advance(10);
                        if (thr().level > was) at.push(T);
                        was = thr().level;
                    }
                    for (let i = 0; i < at.length; i++) worst = Math.max(worst, at.filter((t) => t >= at[i] && t < at[i] + 1000).length);
                }
            }
            check('threat: quick switches in danger: at most 2 flashes in any second', worst > 0 && worst <= 2, 'worst ' + worst);
        }
        ['spawn', 'serverChange', 'multiboxSwap', 'disconnect'].forEach((n) => { run(500, 2, 4); ctx.LMEvents.emit(n, {}); check('threat: reset by ' + n, thr().level === 0); });
        run(500, 2, 4);
        const shownBefore = thr().level;
        L.setIntensity('competitive');
        check('threat: Competitive: its timer stops at once and the look goes', shownBefore === 2 && !thr().timer && thr().level === 0 && timers.size === 1);
        run(1000, 2, 4);
        check('threat: not in Competitive (not asked, no timer)', thr().level === 0 && L.needsThreatData() === false && !thr().timer);
        L.setIntensity('immersive');
        check('threat: back to Immersive: its timer again at once', thr().timer && timers.size === 2);
        D.dyingLightIntensity = 'competitive'; ctx.LMEvents.emit('settingsChange', { key: 'dyingLightIntensity', value: 'competitive' });
        check('threat: the intensity setting changed to Competitive: no timer', !thr().timer && L.intensity() === 'competitive');
        D.dyingLightIntensity = 'immersive'; ctx.LMEvents.emit('settingsChange', { key: 'dyingLightIntensity', value: 'immersive' });
        check('...and back: its timer', thr().timer);
        L.setEffect('threat', false);
        check('threat: suppressed: no timer', !thr().timer);
        run(1000, 2, 4);
        check('threat: suppressed on its own', thr().level === 0 && L.needsThreatData() === false);
        L.setEffect('threat', true);
        check('threat: allowed again: its timer', thr().timer);
        /* a busy page (the director's late ticks): the level is not asked for, the look fades */
        run(500, 2, 4);
        advance(6000, 600);
        check('threat: a busy page: not asked (no threat work in the frames)', info().busy === true && L.needsThreatData() === false && thr().timer);
        run(2000, 2, 4);
        check('...the look gone meanwhile', thr().level === 0);
        run(12000, 2, 4);
        check('...asked again once the page is not busy', info().busy === false && L.needsThreatData() === true && thr().level === 2);
        run(2000, 0, 4);
        ctx._lmEvReplayOn = true;
        run(1000, 2, 4);
        check('threat: nothing in a replay', thr().level === 0 && L.needsThreatData() === false);
        ctx._lmEvReplayOn = false;
        run(500, 2, 4);
        document.hidden = true; fireVis();
        check('threat: a hidden tab stops it (no timer, nothing shown)', thr().level === 0 && !thr().timer);
        document.hidden = false; fireVis();
        check('threat: back, its timer again', thr().timer);
        run(500, 2, 4);
        check('threat: shown again before the turn-off', thr().level === 2 && !!vig());
        delete ctx.lmDlThreat;
    }

    /* ═══ teardown ═══ */
    advance(1000);
    const late = pics.slice();
    /* its own toasts still on the page (the last few); one that went by itself is not kept */
    toasts.length = 0; cleared.length = 0;
    const ownToasts = info().toasts;
    await L.disable();
    check('off: only its own toasts are dismissed (each with force, never a clear of all)', ownToasts >= 1 && ownToasts <= 4 && cleared.length === ownToasts &&
        cleared.every((c) => Array.isArray(c.el) && c.el.length === 1 && c.o && c.o.force === true) && info().toasts === 0);
    check('off: no timer, no listener, no style, no figure', timers.size === 0 && docCount() === lsBefore &&
        ['death', 'spawn', 'disconnect', 'serverChange'].filter((n) => ctx.LMEvents._has(n)).length === eventsBefore &&
        !head.kids.some((n) => n.id === 'lm-dl-director-style') && body.kids.length === 0 && info().on === false && info().listeners === 0);
    check('off: sounds stopped and let go', info().sounds === 0 && audios.every((a) => a.paused && a.src === undefined));
    check('off: the player\'s theme painted again, no background', painted[painted.length - 1] === ctx.defaultSettings && L.getBackground() === null);
    late.forEach((im) => { im.naturalWidth = 64; if (im.onload) im.onload(); });
    plays.length = 0;
    ctx.LMEvents.emit('death', { scope: 'all' });
    advance(60000);
    check('off: a late picture or event does nothing', L.getBackground() === null && plays.length === 0 && timers.size === 0);

    /* ═══ the players' lifecycle (lmMbPlayerEvent, lmMbAlive, lmMbUnits of the core) ═══ */
    {
        const unit: UnitPlayer = { player: true, number: 99, active: false };
        ctx.lmMbPlayerEvent = () => { };
        ctx.lmMbAlive = (q) => q === ctx.legendmod ? !!q.play : !!q && q.player === true && q.active === true;
        ctx.lmMbUnits = (out) => { out.length = 0; out.push(unit); return out; };
        D.dyingLightIntensity = 'immersive'; L.setIntensity('immersive');
        p = L.enable(); flushPics(true); await p;
        const E = ctx.LMEvents;
        check('lifecycle: listens to playerDied / playerSpawned, not death / spawn', info().listeners === 6 && E._has('playerDied') && E._has('playerSpawned'));
        {
            /* the threat look of the unit you control: only its own death or spawn resets it */
            let snap: { t: number; unit: number; level: number; valid: boolean } | null = null;
            ctx.lmDlThreat = () => snap;
            const run = (ms: number): void => { for (let e = 0; e < ms; e += 250) { snap = { t: T, unit: 4, level: 2, valid: true }; advance(250); } };
            const lvl = (): number => info().threat.level;
            check('lifecycle: the threat look neither on death nor on spawn', !E._has('death') && !E._has('spawn') && info().threat.listeners === 6);
            run(750);
            const shown = lvl();
            E.emit('playerDied', { scope: 'unit', role: 'main', living: 1, active: false });
            E.emit('playerSpawned', { role: 'main', living: 2, active: false });
            check('lifecycle: the main player dying or spawning keeps the threat look of the unit you control', shown === 2 && lvl() === 2);
            E.emit('playerDied', { scope: 'unit', role: 'unit', living: 1, active: true });
            check('lifecycle: the death of the unit you control resets it at once', lvl() === 0);
            run(750);
            E.emit('playerSpawned', { role: 'unit', living: 2, active: true });
            check('lifecycle: the spawn of the player you control resets it at once', lvl() === 0);
            delete ctx.lmDlThreat;
        }
        const rWas = ctx.__r;
        ctx.__r = () => 0; plays.length = 0; toasts.length = 0;
        ctx.legendmod.play = false;
        advance(31000);
        check('lifecycle: nobody of yours alive: no rare event', plays.length === 0);
        unit.active = true;
        advance(25000);
        check('lifecycle: the main player dead, a multibox unit alive: the game goes on, the radio comes', plays.length === 1 && /^radio-/.test(plays[0].id));
        plays.length = 0;
        E.emit('playerDied', { scope: 'unit', role: 'unit', living: 1 });
        check('lifecycle: a player lost while another lives: no death signal', plays.length === 0);
        unit.active = false;
        E.emit('playerDied', { scope: 'all', role: 'unit', living: 0 });
        check('lifecycle: the last of your players (the main player died first): the death signal', plays.length === 1 && /^death-/.test(plays[0].id));
        advance(11000);
        ctx.legendmod.play = false;
        E.emit('death', { scope: 'all', unit: 0 });
        E.emit('playerDied', { scope: 'all', role: 'main', living: 0 });
        check('lifecycle: the main player last: one death signal (death and playerDied together)', plays.length === 2);
        const mine = audios.filter((a) => a.src);
        mine.forEach((a) => { a.paused = false; });
        E.emit('playerSpawned', { role: 'unit', living: 2, active: false });
        check('lifecycle: another unit spawning while one lives: the sound goes on', mine.length > 0 && mine.every((a) => !a.paused));
        E.emit('playerSpawned', { role: 'unit', living: 1, active: true });
        check('lifecycle: the first of your players alive again: the sound stops (a new game)', mine.every((a) => a.paused));
        await L.disable();
        check('lifecycle: off: no listener left', info().listeners === 0 && !E._has('playerDied') && !E._has('playerSpawned') && timers.size === 0);
        ctx.legendmod.play = true;
        delete ctx.lmMbPlayerEvent; delete ctx.lmMbAlive; delete ctx.lmMbUnits;
        ctx.__r = rWas;
    }
    /* Competitive from the start: the threat look's timer never runs */
    L.setIntensity('competitive');
    p = L.enable(); flushPics(true); await p;
    check('Competitive from the start: no threat timer (only the director\'s)', !info().threat.timer && timers.size === 1);
    L.setIntensity('immersive');
    check('...Immersive: its timer', info().threat.timer && timers.size === 2);
    await L.disable();

    /* ═══ made sounds (Web Audio): ambience by phase, heartbeat, live volume, rests, teardown ═══ */
    {
        const acs: FakeAC[] = [];
        const prm = (v: number): AudioParamMock => ({
            value: v, ev: [],
            setValueAtTime(x: number, t: number) { this.ev.push(['set', x, t]); this.value = x; },
            linearRampToValueAtTime(x: number, t: number) { this.ev.push(['lin', x, t]); },
            /* as the browsers: these throw on values they cannot take */
            exponentialRampToValueAtTime(x: number, t: number) { if (!(x > 0) || !(t >= 0)) throw new RangeError('exp ' + x); this.ev.push(['exp', x, t]); },
            setTargetAtTime(x: number, t: number, c: number) { if (!(c > 0) || !(t >= 0) || x !== x) throw new RangeError('tgt'); this.ev.push(['tgt', x, t, c]); this.target = x; },
            cancelScheduledValues(t: number) { this.ev.push(['cancel', t]); }
        });
        class FakeAC implements FakeAcInstance {
            state = 'running';
            sampleRate = 8000;
            _acc = 0;
            _t0 = T;
            nodes: FakeAudioNode[] = [];
            destination: FakeAudioNode;
            constructor() { this.destination = this.node('dest'); acs.push(this); }
            get currentTime(): number { return (this._acc + (this.state === 'running' ? T - this._t0 : 0)) / 1000; }
            node(kind: string, extra?: Record<string, unknown>): FakeAudioNode {
                const n = Object.assign({
                    kind, to: [] as FakeAudioNode[],
                    connect(this: FakeAudioNode, d: FakeAudioNode) { this.to.push(d); return d; },
                    disconnect(this: FakeAudioNode) { this.to = []; this.off = true; }
                }, extra || {}) as FakeAudioNode;
                this.nodes.push(n);
                return n;
            }
            src(kind: string, extra: Record<string, unknown>): FakeAudioNode {
                return this.node(kind, Object.assign({
                    start(this: FakeAudioNode, t: number) { if (this.at != null || !(t >= 0)) throw new Error('start'); this.at = t; },
                    stop(this: FakeAudioNode, t: number) { if (this.at == null || !(t >= 0)) throw new Error('stop'); this.end = t; }
                }, extra));
            }
            createGain(): FakeAudioNode { return this.node('gain', { gain: prm(1) }); }
            createBiquadFilter(): FakeAudioNode { return this.node('filter', { type: 'lowpass', frequency: prm(350), Q: prm(1) }); }
            createOscillator(): FakeAudioNode { return this.src('osc', { type: 'sine', frequency: prm(440) }); }
            createBufferSource(): FakeAudioNode { return this.src('buf', { buffer: null, loop: false }); }
            createDelay(): FakeAudioNode { return this.node('delay', { delayTime: prm(0) }); }
            createStereoPanner(): FakeAudioNode { return this.node('pan', { pan: prm(0) }); }
            createBuffer(_ch: number, n: number): { getChannelData: () => Float32Array; length: number } {
                const d = new Float32Array(n);
                return { getChannelData: () => d, length: n };
            }
            suspend(): Promise<void> { if (this.state === 'running') { this._acc += T - this._t0; this.state = 'suspended'; } return Promise.resolve(); }
            resume(): Promise<void> { if (this.state === 'suspended') { this._t0 = T; this.state = 'running'; } return Promise.resolve(); }
            close(): Promise<void> { if (this.state === 'running') this._acc += T - this._t0; this.state = 'closed'; return Promise.resolve(); }
        }
        const A = () => info().audio, ac0 = (): FakeAC => acs[acs.length - 1];
        const outOf = (ac: FakeAcInstance): FakeAudioNode | undefined => ac.nodes.find((n) => n.kind === 'gain' && n.to.includes(ac.destination));
        /* the sources of the bed sounding now (started, not given an end) */
        const bedSrcs = (ac: FakeAcInstance): FakeAudioNode[] => ac.nodes.filter((n) => (n.kind === 'buf' || (n.kind === 'osc' && n.type !== 'triangle')) && n.at != null && n.end == null);
        ctx.AudioContext = FakeAC;
        ctx.navigator = { userActivation: { hasBeenActive: false } };
        p = L.enable(); flushPics(true); await p;
        advance(3000);
        check('made sounds: no context before the page was touched (the browser would keep it silent)', acs.length === 0 && A().ctx === null);
        ctx.navigator.userActivation!.hasBeenActive = true;
        advance(1000);
        const c = ac0(), out = outOf(c)!;
        check('ambience: one context, the phase\'s bed fading in over 4 s through one output at the mixer\'s Gameplay volume x Dying Light level',
            acs.length === 1 && A().ctx === 'running' && A().bed === 'day' && out && out.gain!.target === 1 &&
            c.nodes.some((n) => n.kind === 'gain' && n.to.includes(out) && n.gain!.ev.some((e) => e[0] === 'lin' && Math.abs((e[1] as number) - 0.12) < 1e-9 && Math.abs((e[2] as number) - c.currentTime - 4) < 1.01)));
        const daySrcs = bedSrcs(c).length;
        {
            const set = (k: string, v: number): void => { D[k] = v; ctx.LMEvents.emit('settingsChange', { key: k, value: v }); };
            set('volGameplay', 0.5);
            const g1 = out.gain!.target!;
            set('dyingLightVolume', 0.4);
            const g2 = out.gain!.target!;
            set('volMaster', 0.5);
            const g3 = out.gain!.target!;
            set('volMaster', 1); set('volGameplay', 1); set('dyingLightVolume', 1);
            check('ambience: the output follows Gameplay, Dying Light level and master at once', g1 === 0.5 && Math.abs(g2 - 0.2) < 1e-9 && Math.abs(g3 - 0.1) < 1e-9 && out.gain!.target === 1);
            const nev = out.gain!.ev.length;
            advance(10000);
            check('ambience: an unchanged volume is not handed to the audio clock every tick', out.gain!.ev.length === nev);
            set('volGameplay', 0);
            advance(1000);
            check('volume 0: the context rests, nothing sounds', c.state === 'suspended' && A().bed === null && bedSrcs(c).length === 0);
            set('volGameplay', 1);
            advance(1000);
            check('volume back: the bed again', c.state === 'running' && A().bed === 'day');
        }
        /* the next phase: cross-faded, the old bed let go once silent */
        advance(180000 - info().clock % 600000);
        advance(1000);
        const fadingAt = A().fading;
        const old = c.nodes.filter((n) => n.kind === 'buf' && n.at != null && n.end != null && n.end > c.currentTime);
        check('ambience: dusk cross-fades from day (no cut: the old bed fades for 4 s)', A().bed === 'dusk' && fadingAt === 1 && old.length >= 1 &&
            old.every((n) => n.end! - c.currentTime > 3 && n.end! - c.currentTime < 5.2));
        advance(6000);
        check('ambience: the faded bed is let go', A().fading === 0);
        advance(240000 - info().clock % 600000 + 1000);
        check('ambience: the night has its own bed (a drone under the wind)', A().bed === 'night' && bedSrcs(c).length > daySrcs);

        /* the heartbeat from the threat level */
        let snap: { t: number; unit: number; level: number; valid: boolean } | null = null;
        ctx.lmDlThreat = () => snap;
        const run = (ms: number, level: number): Array<DlInfo['audio']['heart']> => {
            const outH: Array<DlInfo['audio']['heart']> = [];
            for (let e = 0; e < ms; e += 250) { snap = { t: T, unit: 0, level, valid: true }; advance(250); if (e % 1000 === 750) outH.push(A().heart); }
            return outH;
        };
        run(5000, 0);
        check('heartbeat: silent without a threat', A().heart.beats === 0 && A().heart.level === 0);
        let tr = run(10000, 1);
        const b1 = A().heart.beats;
        run(20000, 1);
        const rate1 = (A().heart.beats - b1) / 20 * 60;
        check('heartbeat: a bigger player near: about 82 BPM, quiet', A().heart.level === 1 && A().heart.bpm >= 75 && A().heart.bpm <= 90 &&
            rate1 >= 72 && rate1 <= 92 && A().heart.vol > 0.09 && A().heart.vol <= 0.3, rate1);
        tr = run(10000, 2);
        const steps = tr.slice(1).map((h, i) => Math.abs(h.bpm - tr[i].bpm));
        const b2 = A().heart.beats;
        run(20000, 2);
        const rate2 = (A().heart.beats - b2) / 20 * 60;
        check('heartbeat: one can split onto you: about 124 BPM, the tempo glides there (no jump, no restart)', A().heart.bpm >= 110 && A().heart.bpm <= 135 &&
            rate2 >= 108 && rate2 <= 137 && steps.every((x) => x <= 10) && tr[0].bpm < 100 && A().heart.vol > 0.16 && A().heart.vol <= 0.3, rate2 + ' ' + steps.join());
        /* the threat look falls after 1.5 s, the heartbeat fades for 2.5 s more */
        run(5000, 0);
        const b3 = A().heart.beats;
        run(8000, 0);
        check('heartbeat: the danger gone: fades out, then nothing is scheduled', A().heart.level === 0 && A().heart.vol === 0 && A().heart.beats === b3);
        run(3000, 2);
        const lvlBefore = A().heart.level;
        snap = null;
        ctx.LMEvents.emit('death', { scope: 'all' });
        const b4 = A().heart.beats;
        advance(3000);
        check('heartbeat: a death ends it at once', lvlBefore === 2 && A().heart.level === 0 && A().heart.beats === b4);
        L.setEffect('threat', false);
        run(4000, 2);
        check('heartbeat: off with the threat look', A().heart.beats === b4 && A().heart.level === 0);
        L.setEffect('threat', true);
        run(3000, 0);

        /* rests: hidden tab, replay, Competitive */
        document.hidden = true; fireVis();
        check('hidden: the context rests (no audio work), the bed ends', c.state === 'suspended' && A().bed === null);
        T += 60000;
        document.hidden = false; fireVis();
        advance(1000);
        check('back: the bed of the phase again, fading in', c.state === 'running' && /night/.test(A().bed || ''));
        ctx._lmEvReplayOn = true;
        advance(1000);
        check('replay: silent', c.state === 'suspended' && A().bed === null);
        ctx._lmEvReplayOn = false;
        advance(1000);
        L.setIntensity('nightmare');
        advance(1000);
        check('Nightmare: a richer bed (whine and whispers on top)', /\+$/.test(A().bed || '') && bedSrcs(c).length > daySrcs + 4);
        L.setIntensity('competitive');
        advance(1000);
        check('Competitive: no ambience or heartbeat (the context rests)', c.state === 'suspended' && A().bed === null);
        L.setIntensity('immersive');
        advance(1000);

        /* the made event sounds: kinds by intensity, cooldowns and the gap between any two, suppressed */
        {
            let seed2 = 11;
            ctx.__r = () => { seed2 = (seed2 + 0x6D2B79F5) | 0; let t = Math.imul(seed2 ^ (seed2 >>> 15), 1 | seed2); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
            let figs = 0;
            const bodyAppend3 = body.appendChild.bind(body);
            body.appendChild = (n: FakeElement) => { figs++; return bodyAppend3(n); };
            const made = (): number => Object.entries(A().events).reduce((n, [k, v]) => n + (k === 'radioStatic' ? 0 : v), 0);
            const radioCount = (): number => plays.filter((x) => /^radio-/.test(x.id)).length;
            const total = (): number => made() + radioCount() + figs;
            /* secs of play; the times (director clock) of every rare event */
            const sim = (secs: number, lateBy?: number): number[] => {
                const at: number[] = [];
                let n = total();
                for (let i = 0; i < secs; i++) { endSounds(); advance(1000, lateBy); flushPics(true); const m = total(); if (m > n) at.push(info().clock); n = m; }
                return at;
            };
            const gapsOk = (at: number[], g: number): boolean => at.slice(1).every((t, i) => t - at[i] >= g);
            const ev0 = Object.assign({}, A().events), r0 = radioCount();
            const atI = sim(90 * 60);
            const evI = A().events;
            const kindsI = Object.keys(evI).filter((k) => k !== 'radioStatic');
            check('events (Immersive): distant screams, growls, footsteps and static among the radio calls and figures, never two at once',
                kindsI.length >= 3 && kindsI.every((k) => ['scream', 'growl', 'footsteps', 'static'].includes(k)) && atI.length >= 10 && gapsOk(atI, 150000), JSON.stringify(evI) + ' ' + atI.length);
            check('events: a radio call comes through a moment of static', (evI.radioStatic || 0) - (ev0.radioStatic || 0) === radioCount() - r0 && radioCount() > r0);
            L.setIntensity('nightmare');
            advance(1000);
            const before = Object.assign({}, A().events);
            const atN = sim(90 * 60);
            const evN = A().events, kindsN = Object.keys(evN).filter((k) => k !== 'radioStatic' && evN[k] > (before[k] || 0));
            check('events (Nightmare): richer, not only more often: breathing and impacts too, more kinds, the 75 s gap kept',
                kindsN.length >= 5 && (kindsN.includes('breathing') || kindsN.includes('impact')) && atN.length > atI.length && gapsOk(atN, 75000), JSON.stringify(evN) + ' ' + atN.length);
            /* suppressed */
            {
                D.dyingLightScares = false;
                const b = Object.assign({}, A().events);
                sim(60 * 60);
                const grew = Object.keys(A().events).filter((k) => A().events[k] > (b[k] || 0));
                D.dyingLightScares = true;
                check('events: the Scares switch off silences the startling ones (scream, growl, impact), the others stay',
                    grew.length >= 2 && grew.every((k) => ['footsteps', 'static', 'breathing', 'radioStatic'].includes(k)), grew.join());
            }
            document.activeElement = { tagName: 'INPUT' };
            let m0 = total();
            sim(20 * 60);
            check('events: none while typing', total() === m0);
            document.activeElement = null;
            ctx.matchMedia = (q: string) => ({ matches: /reduce/.test(q) });
            m0 = made();
            sim(20 * 60);
            check('events: no made sound with the system\'s reduced motion', made() === m0);
            delete ctx.matchMedia;
            m0 = made();
            sim(20 * 60, 600);
            check('events: no made sound on a busy page', info().busy === true && made() === m0);
            sim(15);
            m0 = made();
            ctx._lmEvReplayOn = true;
            sim(10 * 60);
            check('events: none in a replay', made() === m0);
            ctx._lmEvReplayOn = false;
            /* a respawn cuts the one playing */
            let gotFx = false;
            for (let i = 0; i < 3600 && !gotFx; i++) { endSounds(); advance(1000); gotFx = A().fx; }
            const bus = gotFx ? c.nodes.filter((n) => n.kind === 'gain' && n.to.includes(out)).pop() : undefined;
            ctx.LMEvents.emit('spawn', {});
            check('events: a spawn cuts the sound playing (faded at once, let go)', gotFx && !A().fx && bus && bus.gain!.target === 0);
            advance(2000);
            check('...its bus let go', bus!.off === true);
            body.appendChild = bodyAppend3;
            L.setIntensity('immersive');
            advance(1000);
        }

        check('made sounds: none of them failed (the fake throws where the browsers do)', !warns.some((w) => /\] (audio|sound|director)/.test(w)), warns.join('; '));
        await L.disable();
        check('off: the context closed and let go', c.state === 'closed' && A().ctx === null && A().bed === null);
        L.setIntensity('competitive');
        p = L.enable(); flushPics(true); await p;
        advance(5000);
        check('Competitive from the start: no context made', acs.length === 1);
        await L.disable();
        L.setIntensity('immersive');
        /* on / off 50 times, with a death sound in each: nothing grows (listeners of the page and of
         * LMEvents, timers, sound elements, Web Audio contexts, its toasts, elements): while on the
         * same counts every time, after it what was there before */
        {
            const E = ctx.LMEvents, names = ['playerDied', 'death', 'playerSpawned', 'spawn', 'disconnect', 'serverChange', 'settingsChange', 'multiboxSwap', 'dyingLightChange'];
            const has = (): string => names.map((n) => E._has(n) ? 1 : 0).join('');
            const has0 = has(), ls0 = docCount(), kids0 = head.kids.length + body.kids.length, au0 = audios.length, ac0n = acs.length, plays0 = plays.length;
            const seen = new Set<string>();
            let maxAc = 0;
            for (let i = 0; i < 50; i++) {
                p = L.enable(); flushPics(true); await p;
                advance(2000);
                E.emit('death', { scope: 'all' });
                advance(1000);
                const I = info();
                seen.add([I.listeners, I.threat.listeners, timers.size, docCount(), head.kids.length + body.kids.length, I.sounds, I.toasts].join());
                maxAc = Math.max(maxAc, acs.filter((a) => a.state !== 'closed').length);
                await L.disable();
            }
            const madeAudios = audios.slice(au0), on1 = [...seen][0].split(',').map(Number);
            check('on / off x50: one context per activation, every one closed, at most one open at a time', acs.length === ac0n + 50 && acs.every((a) => a.state === 'closed') && maxAc === 1);
            check('on / off x50: while on the same listeners, timers, elements and sounds each time', seen.size === 1 && on1[0] === 6 && on1[1] === 6 && on1[2] === 2 && on1[5] >= 1 && on1[5] <= 2,
                [...seen].slice(0, 3).join(' | '));
            check('on / off x50: after it no listener (page or LMEvents), timer, element or toast left; every sound played and let go',
                has() === has0 && docCount() === ls0 && timers.size === 0 && head.kids.length + body.kids.length === kids0 && info().toasts === 0 && info().listeners === 0 &&
                info().threat.listeners === 0 && info().sounds === 0 && plays.length - plays0 >= 50 && madeAudios.length <= 100 && madeAudios.every((a) => a.paused && a.src === undefined),
                has() + '/' + has0 + ' ' + docCount() + '/' + ls0 + ' ' + timers.size + ' ' + madeAudios.length + ' ' + (plays.length - plays0));
        }
        /* the browser refuses a context: asked once in the activation, not every second (each with a warning) */
        let tries = 0;
        ctx.AudioContext = function () { tries++; throw new Error('refused'); };
        const w0 = warns.length;
        p = L.enable(); flushPics(true); await p;
        advance(10000);
        check('a refused context: asked once, one warning, no sound, not every second', tries === 1 && warns.length - w0 === 1 && A().ctx === null, tries + ' tries');
        await L.disable();
        p = L.enable(); flushPics(true); await p;
        advance(2000);
        check('...asked again by the next activation', tries === 2);
        await L.disable();
        warns.length = w0;
        /* a phone's browser (iOS Safari): a context made or resumed outside a touch stays
         * suspended (or interrupted); the first touch, click or key press while sound is wanted starts it */
        {
            let gesture = false;
            class GestureAC extends FakeAC {
                constructor() { super(); if (!gesture) this.state = 'suspended'; }
                override resume() { if (gesture && (this.state === 'suspended' || this.state === 'interrupted')) { this._t0 = T; this.state = 'running'; } return Promise.resolve(); }
            }
            ctx.AudioContext = GestureAC;
            const touch = (n: string): void => { gesture = true; try { (docLs[n] || []).slice().forEach((f) => f({ type: n })); } finally { gesture = false; } };
            const nAc = acs.length;
            p = L.enable(); flushPics(true); await p;
            advance(3000);
            const before = A().ctx;
            touch('touchend');
            check('phone audio: made by the tick, the context stays suspended; the first touch starts it', before === 'suspended' && A().ctx === 'running' && acs.length === nAc + 1,
                before + ' -> ' + A().ctx);
            ac0().state = 'interrupted';
            advance(2000);
            const still = A().ctx;
            touch('keydown');
            check('...interrupted (a call, another app): the next key press or touch resumes it', still === 'interrupted' && A().ctx === 'running');
            /* resting (volume 0): a touch does not wake it */
            D.volGameplay = 0; ctx.LMEvents.emit('settingsChange', { key: 'volGameplay', value: 0 });
            advance(1000);
            touch('pointerup');
            check('...resting (volume 0): a touch does not start it', A().ctx === 'suspended');
            D.volGameplay = 1; ctx.LMEvents.emit('settingsChange', { key: 'volGameplay', value: 1 });
            await L.disable();
            check('...off: no touch listener left', ['touchend', 'pointerup', 'mousedown', 'keydown'].every((n) => !(docLs[n] || []).length));
            /* not made before the first touch: the touch makes it, running */
            ctx.navigator!.userActivation!.hasBeenActive = false;
            p = L.enable(); flushPics(true); await p;
            advance(2000);
            const none = A().ctx;
            ctx.navigator!.userActivation!.hasBeenActive = true;
            touch('mousedown');
            check('...not made before the page was touched: the first touch makes it running', none === null && A().ctx === 'running');
            await L.disable();
            ctx.navigator!.userActivation!.hasBeenActive = true;
        }
        delete ctx.lmDlThreat;
        delete ctx.AudioContext;
        delete ctx.navigator;
    }
    /* a scene that never comes: skipped after 8 s like a failed one, by the tick (no timer of its own) */
    p = L.enable(); flushPics(true); await p;
    advance(1000);
    const stalled = pics.slice();
    advance(5000);
    const waiting = info().loading !== null && timers.size === 2;
    advance(4000);
    check('a stalled scene: skipped after 8 s, not asked again, the fixed scene stays, no extra timer', stalled.length === 1 && waiting && info().loading === null &&
        pics.length === 1 && info().scene === null && /back0-1920\.webp$/.test(L.getBackground()!.url) && timers.size === 2 && stalled[0].onload === null);
    advance(5000);
    check('...and not loaded again this activation', pics.length === 1);
    pics.length = 0;
    await L.disable();

    /* ═══ theme override (ogario.v4.js) ═══ */
    painted.length = 0;
    check('theme: only colours of the known keys, one owner at a time', ctx.lmThemeOverride('a', { menuMainColor: 'url(x)', menuBg: '#000' } as unknown as Partial<ThemeMap>) === false &&
        ctx.lmThemeOverride('a', { menuMainColor: '#123' }) === true && ctx.lmThemeOverride('b', { menuMainColor: '#456' }) === false &&
        ctx.lmThemeOverride('b', null) === false && ctx.lmThemeEffective().menuMainColor === '#123' && ctx.defaultSettings.menuMainColor === '#01d9cc');
    check('theme: one view per override (canvas painters ask every frame, nothing made per call)', ctx.lmThemeEffective() === ctx.lmThemeEffective());
    {
        /* the windows that paint canvas / SVG / their own CSS with resolved colours show it too */
        const fn = (file: string, a: string, end: string): string => { const s = rd(file), i = s.indexOf(a); if (i < 0) throw new Error('not found: ' + a); return s.slice(i, s.indexOf(end, i) + end.length); };
        vm.runInContext('var __t = {' +
            'analytics: (function () {' + fn('ogario/modules/analytics.js', 'function theme(raw) {', '\n    }\n') + 'return theme; })(),' +
            'gamepad: (function () {' + fn('ogario/modules/gamepad-ui.js', 'function colors(raw) {', '\n    }\n') + 'return colors; })(),' +
            'practice: (function () {' + fn('ogario/modules/practice.js', 'function accent() {', '\n') + 'return accent; })(),' +
            'studio: (function () {' + fn('ogario/modules/replaystudio.js', 'function accent() {', '\n') + 'return accent; })(),' +
            'shop: (function () {' + fn('LMexpress/modules/shop/shop-theme.js', '    function getShopTheme() {', '\n    }\n') + 'return getShopTheme; })()' +
            '};', ctx);
        const t = ctx.__t!, mc = (): string[] => [t.analytics(true).mc, t.gamepad(true).mc, t.practice(), t.studio(), t.shop().mc];
        check('theme: Analytics, gamepad stick, practice and Replay Studio canvas, shop colours follow the override', mc().every((c) => c === '#123'), mc().join());
        ctx.lmThemeOverride('a', null);
        check('...and the player theme once it is cleared', mc().every((c) => c === '#01d9cc'), mc().join());
        ctx.lmThemeOverride('a', { menuMainColor: '#123' });
        painted.length = 1;
    }
    {
        /* a Legend page opened from the mod (link token / message) gets the colours as shown, for
         * that page only: the saved theme stays the player's, the player's colours once cleared */
        testHelpers.loadNamespace(ctx);
        vm.runInContext(rd('LMexpress/modules/utils/css-color.js') + '\n' + rd('LMexpress/modules/theme/theme-data.js'), ctx);
        ctx.$ = () => ({ val: () => '' });
        const saved = JSON.stringify(ctx.defaultSettings);
        const on = ctx.lmThemeData();
        ctx.lmThemeOverride('a', null);
        const off = ctx.lmThemeData();
        ctx.lmThemeOverride('a', { menuMainColor: '#123' });
        painted.length = 1;
        check('theme: a Legend page opened while overridden gets those colours, the player\'s once cleared, the saved theme unchanged',
            on.mc === '#123' && on.pc === '#00243e' && off.mc === '#01d9cc' && JSON.stringify(ctx.defaultSettings) === saved, on.mc + ',' + off.mc);
    }
    ctx.defaultSettings.menuPanelColor = '#222';
    check('theme: a change to the player\'s theme while overridden shows when cleared', ctx.lmThemeEffective().menuPanelColor === '#222' &&
        ctx.lmThemeOverride('a', null) === true && ctx.lmThemeEffective() === ctx.defaultSettings && painted.length === 2);
    {
        /* the repaint of the HUD colours gives the team top 5 bars the effective colour, never reading #hudMainColor DOM */
        const s = rd('ogario/ogario.v4.js').replace(/\r\n/g, '\n'), i = s.indexOf('        setHudColors() {'), j = s.indexOf('\n        },\n', i);
        let bar: string | null = null;
        ctx.$ = (q?: string) => q === '#hudMainColor' ? [{ value: '#0f0' }] : { css: (_k: string, v: string) => { bar = v; } };
        vm.runInContext('var __hud = ({' + s.slice(i, j) + '\n        }, addCustomCSS(n, c) { if (n === "hudCSS") hudCss = c; } }); var hudCss = ""; var _lmCssVal = function (v, d) { return v || d; };', ctx);
        ctx.defaultSettings.hudColor = 'rgba(255,0,0,1)';
        ctx.lmThemeOverride('a', { hudMainColor: '#a12b30' });
        ctx.__hud!.setHudColors();
        const on = bar;
        ctx.lmThemeOverride('a', null);
        ctx.__hud!.setHudColors();
        check('theme: team top 5 bars use effective theme even with a stale picker, plus .hud-c',
            on === '#a12b30' && bar === ctx.defaultSettings.hudMainColor && bar !== '#0f0' &&
            /\.hud,\s*\.hud-b,\s*\.hud-c,\s*\.emoji-picker\{background-color:rgba\(255,0,0,1\)\}/.test(ctx.hudCss || ''), on + ',' + bar);
    }

    /* ═══ six players with Full Map: the core's own lifecycle (lmMbPlayers, lmMbPlayerEvent,
     * lmDeathScope, lmMbAlive, lmMbUnits, lmSetMbUnit, lmMbFallbackUnit of ogario.v4.js) in the
     * order spect.js terminate / updateCells and application.onPlayerDeath / onPlayerSpawn call
     * them; 15 Full Map spectators (player false) take the numbers 1-15, the units 16-20 ═══ */
    {
        if (L.isEnabled()) await L.disable();
        vm.runInContext(cutIn(main, '\nwindow.spects = window.spects || [];', '\n/* Closes one unit for good'), ctx);
        vm.runInContext(cutIn(main, 'function lmDlSkinCell(', '\n/* The customSkinsCache key'), ctx);
        const E = ctx.LMEvents, LM = ctx.legendmod, reg = ctx.lmMbPlayers, rm = D.reducedMotion, rWas = ctx.__r;
        for (let n = 1; n <= 15; n++) ctx.spects.push({ player: false, number: n, active: n % 2 === 1 });
        const P: UnitPlayer[] = [LM];
        for (let k = 0; k < 5; k++) {
            const r = reg.reserve();
            const u: UnitPlayer = {
                player: true, number: 16 + k, slotId: r.slotId, slotEpoch: r.slotEpoch, active: false, _lmLife: 0, connectionGeneration: 1, cells: [],
                getOwnPlayerCells() { return this.cells!; }, transformReady() { return true; }
            };
            reg.attach(u); ctx.spects.push(u); P.push(u);
        }
        LM.play = false; LM._lmLife = 0; LM.playerCells = []; ctx.multiboxPlayerEnabled = null;
        /* what the core does: a spawn (LM.play, then onPlayerSpawn; a unit's first own cell), a death */
        const spawn = (i: number, x: number, y: number): void => {
            const pl = P[i], c = [{ x, y, size: 100 }, { x: x + 20, y: y - 20, size: 50 }];
            if (pl === LM) { LM.playerCells = c; LM.play = true; LM._lmLife = (LM._lmLife || 0) + 1; } else { pl.cells = c; pl.active = true; pl._lmLife = (pl._lmLife || 0) + 1; }
            ctx.lmMbPlayerEvent!('playerSpawned', pl);
        };
        const die = (i: number): void => {
            const pl = P[i];
            if (pl === LM) {
                const scope = ctx.lmDeathScope(0);
                E.emit('death', { unit: 0, scope });
                ctx.lmMbPlayerEvent!('playerDied', LM, 'death', { scope });
                LM.play = false; LM.playerCells = [];
                /* Auto-switch focus after death: the living unit you control keeps it, else the first living one */
                if (!ctx.lmMbAlive!(ctx.getActiveSpect(+ctx.multiboxPlayerEnabled! || 0))) {
                    const u = ctx.lmMbUnits!([]).find((s) => ctx.lmMbAlive!(s));
                    if (u) ctx.lmSetMbUnit(u.number);
                }
            } else {
                const was = ctx.multiboxPlayerEnabled === pl.number;
                pl.active = false; pl.cells = [];
                ctx.lmMbPlayerEvent!('playerDied', pl, 'death', { scope: ctx.lmDeathScope(pl.number) });
                if (was) ctx.lmSetMbUnit(ctx.lmMbFallbackUnit(pl, 'death'));
            }
        };
        /* compareCells' snapshot: the player you control, valid while it lives */
        const thrLvl = 2;
        ctx.lmDlThreat = () => ({ t: T, unit: +ctx.multiboxPlayerEnabled! || 0, level: thrLvl, valid: ctx.lmMbAlive!(ctx.lmMbFocused()) });
        const bursts: Array<{ x: number; y: number }> = [];
        ctx.drawRender = {
            startSpawnBurst(this: { _spawnEffect?: Record<string, unknown> }, x: number, y: number, color?: string) {
                this._spawnEffect = { active: true, x, y, color, startTime: T, el: false };
                bursts.push({ x, y });
            }
        };
        const died: Array<{ scope: string; role: string; active: boolean; living: number }> = [];
        const onDied = (d: { scope: string; role: string; active: boolean; living: number }): void => { died.push(d); };
        E.on('playerDied', onDied);
        const deaths = (): number => plays.filter((q) => /^death-/.test(q.id)).length;
        const thr = (): number => info().threat.level;
        D.reducedMotion = false; D.dyingLightIntensity = 'immersive'; L.setIntensity('immersive');
        ctx.__r = () => 0;
        p = L.enable(); flushPics(true); await p;
        plays.length = 0;
        for (let i = 0; i < 6; i++) spawn(i, 1000 * i, -500 * i);
        check('matrix: six players spawned, the bursts at each one\'s own cells', bursts.length === 6 && bursts.every((b, i) => b.x === 1000 * i + 10 && b.y === -500 * i - 10),
            JSON.stringify(bursts));
        advance(31000);
        check('matrix: the main player alive (controlled): a game (the rare event comes), its threat look', plays.some((q) => /^radio-/.test(q.id)) && thr() === 2);
        /* the main player dies, P2-P6 live: the focus goes to P2 */
        plays.length = 0;
        die(0);
        const thrAfter = thr();
        check('matrix: main dead, P2 alive: scope unit, no death signal, the focus on P2, the threat look from zero',
            died.length === 1 && died[0].scope === 'unit' && died[0].role === 'main' && deaths() === 0 && ctx.multiboxPlayerEnabled === 16 && thrAfter === 0);
        advance(750);
        check('...P2\'s own threat level after 250 ms', thr() === 2);
        /* the next roll past the 150 s gap after the first event */
        advance(190000);
        check('matrix: main dead, P2 alive: the game goes on (rare events still come)', plays.some((q) => /^radio-/.test(q.id)) && deaths() === 0);
        /* switch P2 -> P3 */
        ctx.lmSetMbUnit(17);
        check('matrix: switch P2 -> P3 resets the threat look at once', thr() === 0 && info().threat.level === 0);
        advance(750);
        check('...P3\'s own level after', thr() === 2);
        /* P4 dies while P3 is controlled and others live */
        audios.forEach((a) => { if (a.src) a.paused = false; });
        const playing = audios.filter((a) => a.src && !a.paused).length;
        die(3);
        check('matrix: P4 dies, others alive: scope unit, no global death sequence, P3 keeps its threat look and the sounds play on',
            died[died.length - 1].scope === 'unit' && died[died.length - 1].active === false && deaths() === 0 && thr() === 2 && ctx.multiboxPlayerEnabled === 17 &&
            playing > 0 && audios.filter((a) => a.src && !a.paused).length === playing);
        /* P5 dies and spawns again elsewhere (not controlled) */
        die(4);
        bursts.length = 0;
        spawn(4, 7000, -2500);
        check('matrix: P5 spawns: the burst at P5\'s own cells (not at P3 nor the main player), P3\'s threat look kept',
            bursts.length === 1 && bursts[0].x === 7010 && bursts[0].y === -2510 && thr() === 2 && deaths() === 0);
        /* the Full Map's drawn copy of one opponent switches from the main connection to a tile */
        {
            const a: Record<string, unknown> = { x: 500, y: 0, size: 200, targetNick: 'walker', color: '#f00', spectator: 0 };
            const b: Record<string, unknown> = { x: 500, y: 0, size: 200, targetNick: 'walker', color: '#0f0', spectator: 5, _lmMbPosDup: true, invisible: true };
            const drawn = () => [a, b].filter((c) => ctx.lmDlSkinCell(c)).map((c) => L.getFallbackSkinKey(c));
            const k1 = drawn();
            Object.assign(a, { _lmMbPosDup: true, invisible: true }); Object.assign(b, { _lmMbPosDup: false, invisible: false });
            const k2 = drawn();
            const own = { x: 1, y: 1, size: 200, targetNick: 'me', spectator: 17, isPlayerCell: true, isPlayerCellMulti: true };
            const ownMain = { x: 1, y: 1, size: 200, targetNick: 'me', spectator: 0, _lmMbPosDup: true, invisible: true };
            check('matrix: representation switch: one drawn copy each frame, the same zombie design; a unit\'s own cell and the main copy hidden behind it: none',
                k1.length === 1 && k2.length === 1 && k1[0] && k1[0] === k2[0] && !ctx.lmDlSkinCell(own) && L.getFallbackSkinKey(own) === null && !ctx.lmDlSkinCell(ownMain));
        }
        /* the design is kept for the physical cell (lmCellIdentity of the core, carried by its hide
         * step from the copy drawn last frame to the copy drawn now), also when the new copy's name
         * differs; another cell has its own key and the design of its name (one design per name) */
        {
            vm.runInContext('var _lmMbFrame = 7;\n' + cutIn(main, 'var _lmCanonNext = 0;', '\n/* May this connection'), ctx);
            const keyOf = (c: Record<string, unknown>): string | null => (ctx.lmDlSkinCell(c) ? L.getFallbackSkinKey(c) : null);
            const kA = keyOf({ x: 0, y: 0, size: 200, targetNick: 'walker', spectator: 0 });
            let n2: string | null = null;
            for (let i = 0; i < 60 && !n2; i++) if (keyOf({ x: 0, y: 0, size: 200, targetNick: 'w' + i, spectator: 0 }) !== kA) n2 = 'w' + i;
            const a: Record<string, unknown> = { x: 500, y: 0, size: 200, targetNick: 'walker', spectator: 0, _lmMbSticky: 7 };
            const b: Record<string, unknown> = { x: 500, y: 0, size: 200, targetNick: n2, spectator: 5 };
            const k1 = keyOf(a);
            /* this frame a hides behind b (one physical cell) */
            ctx._lmCanonCarry(b, a);
            Object.assign(a, { _lmMbPosDup: true, invisible: true });
            const k2 = keyOf(b), k3 = keyOf(b);
            const other = { x: 900, y: 0, size: 200, targetNick: n2, spectator: 0 };
            check('matrix: the drawn copy switches (lmCellIdentity carried): the same design, also when its name differs; another cell keeps its own key and its name\'s design',
                n2 && k1 === kA && k2 === k1 && k3 === k1 && ctx.lmCellIdentity(b) === ctx.lmCellIdentity(a) && ctx.lmCellIdentity(other) !== ctx.lmCellIdentity(b) &&
                keyOf(other) !== k1 && keyOf({ x: 0, y: 0, size: 200, targetNick: 'walker', spectator: 3 }) === kA);
            /* an unverified unit: its own cell hidden, the main copy drawn for it (_lmOwnProxy) */
            const unitOwn = { x: -500, y: 0, size: 200, targetNick: 'me', spectator: 17, isPlayerCellMulti: true, invisible: true, _lmMbPosDup: true };
            const proxy = { x: 500, y: 0, size: 200, targetNick: 'me', spectator: 0, _lmOwnProxy: unitOwn };
            const plain = { x: 500, y: 0, size: 200, targetNick: 'me', spectator: 0 };
            check('matrix: an unverified unit: the main copy drawn for its hidden own cell is never zombified (the same cell unmarked would be)',
                !ctx.lmDlSkinCell(proxy) && L.getFallbackSkinKey(proxy) === null && keyOf(plain) !== null);
            /* #112 C02-C: distinct visible same-source pieces keep independent canonical keys in Dying Light without cache flush */
            const c2 = { x: 1800, y: 0, size: 200, targetNick: n2, spectator: 5 };
            const kb1 = ctx.lmCellIdentity(b), kc1 = ctx.lmCellIdentity(c2), kb2 = ctx.lmCellIdentity(b);
            check('matrix: distinct visible same-source cells hold independent canonical keys for Dying Light designs',
                kb1 !== kc1 && kb2 === kb1 && keyOf(b) === k2);
        }
        /* all six die (the controlled P3 in the middle: the focus moves on) */
        advance(11000);
        died.length = 0; plays.length = 0;
        audios.forEach((a) => { if (a.src) a.paused = false; });
        let early = 0;
        /* P4 is dead already, the main player too: P5, P3 (controlled), P2 die, P6 lives on */
        [4, 2, 1].forEach((i) => { die(i); early += deaths(); });
        check('matrix: all but the last die: no death signal yet, the focus moved on to P6', early === 0 && died.length === 3 && died.every((d) => d.scope === 'unit') &&
            ctx.multiboxPlayerEnabled === 20, died.map((d) => d.scope).join());
        const last = ctx.lmMbUnits!([]).concat([LM]).filter((s: UnitPlayer) => ctx.lmMbAlive!(s));
        die(P.indexOf(last[0]));
        check('matrix: all six dead: exactly one global death sequence, at the last death', last.length === 1 && deaths() === 1 &&
            died.filter((d) => d.scope === 'all').length === 1 && died[died.length - 1].scope === 'all' && thr() === 0);
        /* rapid respawn: the death sound and the threat look of the last life go at the first spawn */
        audios.forEach((a) => { if (a.src) a.paused = false; });
        bursts.length = 0;
        advance(100);
        spawn(3, 300, 300);
        const stopped = audios.filter((a) => a.src).every((a) => a.paused);
        [0, 1, 2, 4, 5].forEach((i, k) => { advance(100); spawn(i, 100 * k, 0); });
        check('matrix: rapid respawn: the previous sounds stopped at the first spawn, no figure, one burst per spawn at its player',
            stopped && !info().ghost && bursts.length === 6 && bursts[0].x === 310 && bursts[5].x === 410, JSON.stringify(bursts));
        plays.length = 0;
        advance(5000);
        check('...a short calm after (no rare event at once)', plays.length === 0);
        /* again, the main player last: one death signal (the core's death and playerDied together) */
        advance(11000);
        died.length = 0; plays.length = 0;
        [1, 2, 3, 4, 5].forEach(die);
        const before = deaths();
        die(0);
        check('matrix: all six dead, the main player last: exactly one death sequence, at its death', before === 0 && deaths() === 1 &&
            died.filter((d) => d.scope === 'all').length === 1 && died[died.length - 1].role === 'main');
        await L.disable();
        check('matrix: off: no listener, timer or threat look left', info().listeners === 0 && info().threat.listeners === 0 && timers.size === 0 &&
            !body.kids.some((n) => n.className === 'lm-dl-threat'));
        E.off('playerDied', onDied);
        delete ctx.lmDlThreat; delete ctx.drawRender;
        D.reducedMotion = rm; ctx.__r = rWas;
    }

    /* ═══ a phone with a sharp screen (915 x 412 at 2.6: over 1500 px): the small scenes, as its
     * first scene and its skins; the threat look wakes half as often; a desktop of that size: large ═══ */
    {
        ctx.screen = { width: 915, height: 412 }; ctx.devicePixelRatio = 2.625;
        const scene = async (mob: boolean) => {
            ctx.isMobile = mob;
            pics.length = 0;
            p = L.enable(); flushPics(true); await p;
            /* the threat look's next wake-up (the director's is a second away) */
            const thrTime = Math.min(...[...timers.values()].map((t) => t.due - T));
            advance(1000);
            const u = pics.map((i) => i.src).find((s) => /backgrounds\/back\d+-\d+\.webp$/.test(s)) || '';
            advance(1000);
            const thr2 = Math.min(...[...timers.values()].map((t) => t.due - T));
            const lite = L.lite();
            await L.disable();
            return { u, lite, thr: thrTime, thr2 };
        };
        const ph = await scene(true), dk = await scene(false);
        check('phone: the small scenes also with a sharp screen; a desktop: the large', ph.lite === true && /-1280\.webp$/.test(ph.u) && dk.lite === false && /-1920\.webp$/.test(dk.u), ph.u + ' ' + dk.u);
        check('phone: the threat look wakes every 0.5 s (a desktop 0.25 s)', ph.thr === 500 && ph.thr2 <= 500 && ph.thr2 > 250 && dk.thr === 250, JSON.stringify([ph.thr, ph.thr2, dk.thr]));
        check('off: LMDyingLight.lite() false', L.lite() === false);
        delete ctx.isMobile; delete ctx.screen; delete ctx.devicePixelRatio;
    }

    /* ═══ the phase word on the clock: a data attribute of the time HUD set by the 1 s tick ═══ */
    {
        D.dyingLightIntensity = 'immersive'; L.setIntensity('immersive'); D.streamMode = false; D.dyingLightCycle = true;
        p = L.enable(); flushPics(true); await p;
        let sets = 0;
        const th: { attrs: Record<string, string>; setAttribute(k: string, v: string): void; removeAttribute(k: string): void } = {
            attrs: {},
            setAttribute(k: string, v: string) { sets++; this.attrs[k] = v; },
            removeAttribute(k: string) { delete this.attrs[k]; }
        };
        document.getElementById = (id: string) => id === 'time-hud' ? th : null;
        const word = () => th.attrs['data-lm-dl-phase'], seen = new Set<string | undefined>();
        let follows = true;
        for (let i = 0; i < 600; i++) {
            endSounds(); advance(1000); flushPics(true);
            if (word() !== 'pkg.dluiww.' + info().phase) follows = false;
            seen.add(word());
        }
        check('phase word: follows the clock through the whole cycle', follows && seen.size === 5);
        check('phase word: written only when the phase changes (no work in between)', sets >= 5 && sets <= 7);
        L.setIntensity('competitive'); advance(1000);
        check('phase word: none in Competitive', word() === undefined);
        L.setIntensity('immersive'); advance(1000); flushPics(true);
        check('...back with Immersive', word() === 'pkg.dluiww.' + info().phase);
        D.dyingLightCycle = false; advance(1000);
        check('phase word: none on the fixed scene (Day and night off)', word() === undefined);
        D.dyingLightCycle = true; advance(1000); flushPics(true);
        D.streamMode = true; advance(1000);
        check('phase word: none in Stream mode', word() === undefined);
        D.streamMode = false; advance(1000);
        check('...back without Stream mode', word() === 'pkg.dluiww.' + info().phase);
        await L.disable();
        check('phase word: gone at the turn-off', word() === undefined && !('data-lm-dl-phase' in th.attrs));
        document.getElementById = () => null;
    }
    if (fail) { console.log(fail + ' failure(s)'); process.exit(1); }
    console.log('all Dying Light director checks passed');
})().catch((e: unknown) => { console.log('FAIL threw: ' + ((e as { stack?: string }) && (e as { stack?: string }).stack)); process.exit(1); });
