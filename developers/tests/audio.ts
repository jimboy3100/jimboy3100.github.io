/* Legend Audio 2.0 (#144) unit & regression suite: runs real compiled app-audio.js plus
 * world/chat/metrics producer checks in an isolated VM with mock Web Audio & HTMLAudioElement.
 * node developers/tests/audio.js */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');

const ROOT = path.resolve(__dirname, '..', '..');
let failed = 0;

function check(name: string, ok: unknown, detail?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || detail === undefined ? '' : '  [' + String(detail) + ']'));
    if (!ok) failed++;
}

interface MockParam {
    value: number;
    setValueAtTime(v: number): void;
    exponentialRampToValueAtTime(v: number): void;
}
interface MockAudioNode {
    kind: string;
    connected: boolean;
    disconnected: boolean;
    connectCount: number;
    targets: string[];
    pan?: MockParam;
    gain?: MockParam;
    frequency?: MockParam;
    positionX?: MockParam;
    positionY?: MockParam;
    positionZ?: MockParam;
    panningModel?: string;
    distanceModel?: string;
    refDistance?: number;
    rolloffFactor?: number;
    type?: string;
    channelCount?: number;
    channelCountMode?: string;
    onended?: (() => void) | null;
    connect(target: unknown): unknown;
    disconnect(): void;
    start?(): void;
    stop?(): void;
}
interface MockAudioEl {
    src: string;
    currentSrc: string;
    crossOrigin: string | null;
    volume: number;
    currentTime: number;
    duration: number;
    paused: boolean;
    ended: boolean;
    playCalls: number;
    pauseCalls: number;
    _listeners: Record<string, Array<() => void>>;
    play(): Promise<void>;
    pause(): void;
    removeAttribute(attr: string): void;
    addEventListener(ev: string, fn: () => void): void;
    emitEnded(): void;
}

function makeParam(initial: number): MockParam {
    return {
        value: initial,
        setValueAtTime(v: number) { this.value = v; },
        exponentialRampToValueAtTime(v: number) { this.value = v; }
    };
}

function createAudioEnv(opts?: {
    withHrtf?: boolean;
    ctxState?: 'running' | 'suspended';
    profile?: string;
    pack?: string;
    listener?: string;
    mono?: boolean;
    noStereo?: boolean;
}) {
    const o = opts || {};
    const nodes: MockAudioNode[] = [];
    const mediaSources: MockAudioEl[] = [];
    let failPlay = false;

    class MockAudio implements MockAudioEl {
        src = '';
        get currentSrc() { return this.src; }
        crossOrigin: string | null = null;
        volume = 1;
        currentTime = 5;
        duration = 0.25;
        paused = true;
        ended = false;
        playCalls = 0;
        pauseCalls = 0;
        _listeners: Record<string, Array<() => void>> = {};
        play() {
            this.playCalls++;
            if (failPlay) return Promise.reject(new Error('blocked'));
            this.paused = false;
            this.ended = false;
            return Promise.resolve();
        }
        pause() {
            this.pauseCalls++;
            this.paused = true;
        }
        removeAttribute(attr: string) {
            if (attr === 'crossorigin') this.crossOrigin = null;
        }
        addEventListener(ev: string, fn: () => void) {
            (this._listeners[ev] = this._listeners[ev] || []).push(fn);
        }
        removeEventListener(ev: string, fn: () => void) {
            const arr = this._listeners[ev];
            if (arr) { const idx = arr.indexOf(fn); if (idx !== -1) arr.splice(idx, 1); }
        }
        emitEnded() {
            this.ended = true;
            this.paused = true;
            for (const fn of (this._listeners['ended'] || []).splice(0)) fn();
        }
    }

    function makeNode(kind: string, extra?: Partial<MockAudioNode>): MockAudioNode {
        const node: MockAudioNode = Object.assign({
            kind,
            connected: false,
            disconnected: false,
            connectCount: 0,
            targets: [] as string[],
            connect(target: unknown) {
                this.connected = true;
                this.connectCount++;
                const tKind = target && typeof target === 'object' && 'kind' in target ? String((target as { kind: unknown }).kind) : 'unknown';
                this.targets.push(tKind);
                return target;
            },
            disconnect() {
                this.disconnected = true;
                this.connected = false;
                this.targets.length = 0;
            }
        }, extra);
        nodes.push(node);
        return node;
    }

    const ctxStateRef = { state: o.ctxState || 'running', resumed: false };
    class MockAudioContext {
        destination = makeNode('destination');
        get state() { return ctxStateRef.state; }
        currentTime = 1.5;
        resume() {
            ctxStateRef.resumed = true;
            ctxStateRef.state = 'running';
            return Promise.resolve();
        }
        createMediaElementSource(el: MockAudioEl) {
            mediaSources.push(el);
            return makeNode('mediaSrc');
        }
        createGain() {
            return makeNode('gain', { gain: makeParam(1) });
        }
        createStereoPanner() {
            return makeNode('stereo', { pan: makeParam(0) });
        }
        createBiquadFilter() {
            return makeNode('filter', { frequency: makeParam(1000) });
        }
        createOscillator() {
            const osc = makeNode('osc', {
                frequency: makeParam(440),
                type: 'sine',
                start() { },
                stop() { if (this.onended) this.onended(); }
            });
            return osc;
        }
    }
    /* a browser without StereoPannerNode (fallback: plain playback) */
    if (o.noStereo) delete (MockAudioContext.prototype as unknown as { createStereoPanner?: unknown }).createStereoPanner;
    if (o.withHrtf !== false) {
        (MockAudioContext.prototype as unknown as { createPanner(): MockAudioNode }).createPanner = function () {
            return makeNode('hrtf', {
                panningModel: 'equalpower',
                distanceModel: 'inverse',
                refDistance: 1,
                rolloffFactor: 1,
                positionX: makeParam(0),
                positionY: makeParam(0),
                positionZ: makeParam(-1)
            });
        };
    }

    const app: Record<string, unknown> = {};
    const defaults: Record<string, unknown> = {
        menuSounds: true,
        virusSound: true,
        virusFeedSound: true,
        x16Sound: true,
        non16Sound: true,
        hudMergeSound: true,
        audioDucking: false,
        audioProfile: o.profile || 'classic',
        audioPack: o.pack || 'classic',
        audioListener: o.listener || 'camera',
        audioMono: !!o.mono,
        splitMergeSound: false,
        eatKillSound: false,
        gameOverSound: false,
        questCompletionSound: false,
        massMilestoneSound: false,
        teammatePingSound: false,
        directionalTeamAlerts: true,
        volMaster: 1,
        volChat: 1,
        volCommands: 1,
        volGameplay: 1,
        volNotifications: 1,
        messageSound: 'data:audio/wav;base64,AA==',
        commandSound: 'data:audio/wav;base64,AA==',
        virusSoundurl: 'https://www.legendmod.ml/LMexpress/assets/sounds/sound-gunshot.mp3'
    };
    const duckCalls: string[] = [];
    const fetchQueue: Array<{ resolve: (v: unknown) => void; reject: (e: unknown) => void }> = [];

    const ctxObj: Record<string, unknown> = {
        console,
        Date,
        Math,
        Map,
        WeakMap,
        Promise,
        Number,
        Array,
        Object,
        String,
        RegExp,
        Error,
        setTimeout,
        clearTimeout,
        Audio: MockAudio,
        AudioContext: MockAudioContext,
        location: { origin: 'https://www.legendmod.ml' },
        navigator: { userActivation: { hasBeenActive: true, isActive: true } },
        application: app,
        defaultmapsettings: defaults,
        LM_SETTINGS_DEFAULTS: Object.freeze(Object.assign({}, defaults)),
        lmSoundVolume(k: string) {
            const m = Number(defaults['volMaster']);
            const c = k && k in defaults ? Number(defaults[k]) : 1;
            return Math.max(0, Math.min(1, m * c));
        },
        LMNotifications: {
            soundVolume(c: string) {
                const map: Record<string, string> = { chat: 'volChat', commands: 'volCommands', gameplay: 'volGameplay', notifications: 'volNotifications' };
                const kv = Number(defaults[map[c] || 'volNotifications']);
                return Math.max(0, Math.min(1, kv * Number(defaults['volMaster'])));
            },
            duckPlayback(_a: unknown, ch: string) {
                duckCalls.push(ch);
            }
        },
        legendmod: { viewX: 0, viewY: 0, viewXTrue: 0, viewYTrue: 0, playerX: 0, playerY: 0, play: true, playerCells: [{ x: 0, y: 0 }] },
        drawRender: { camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080, scale: 1 },
        spects: [],
        multiboxPlayerEnabled: 0,
        _lmReplayQuiet: false,
        _lmMergeDescriptors(target: Record<string, unknown>, src: Record<string, unknown>) {
            for (const k of Object.keys(src)) target[k] = src[k];
        },
        _lmFetchWithin() {
            return new Promise((resolve, reject) => fetchQueue.push({ resolve, reject }));
        },
        addEventListener() { },
        setFailPlay(v: boolean) { failPlay = v; }
    };
    ctxObj['window'] = ctxObj;
    vm.createContext(ctxObj);
    const audioJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'app', 'app-audio.js'), 'utf8');
    vm.runInContext(audioJs, ctxObj);
    return { ctx: ctxObj, app: app as Record<string, Function>, defaults, nodes, mediaSources, duckCalls, ctxStateRef, fetchQueue, MockAudio };
}

/* 1. Classic backward compatibility & edge inputs */
{
    const e = createAudioEnv({ profile: 'classic' });
    const sfx = new e.MockAudio();
    sfx.src = 'data:audio/wav;base64,AA==';
    (e.app as unknown as { virusSoundurl: unknown }).virusSoundurl = sfx;
    const lg = e.ctx['legendmod'] as Record<string, unknown>;
    (e.ctx['drawRender'] as Record<string, unknown>)['camX'] = 1000;
    (e.ctx['drawRender'] as Record<string, unknown>)['canvasWidth'] = 1920;
    (e.ctx['drawRender'] as Record<string, unknown>)['scale'] = 1;
    const pLeft = e.app['_lmComputeStereoPan'](1000 - 480);
    const pClamp = e.app['_lmComputeStereoPan'](1000 + 99999);
    const pNan = e.app['_lmComputeStereoPan'](NaN);
    e.app['playSound'](sfx, 1000 + 2000, 5000);
    const sp = e.nodes.filter((n) => n.kind === 'stereo');
    const hrtf = e.nodes.filter((n) => n.kind === 'hrtf');
    check('classic mode: exact stereo pan (-0.5), clamped (+0.85), NaN (0), zero distance attenuation & single StereoPannerNode',
        Math.abs(pLeft - (-0.5)) < 0.001 && pClamp === 0.85 && pNan === 0 &&
        sfx.playCalls === 1 && sfx.pauseCalls === 1 && sfx.currentTime === 0 &&
        sp.length === 1 && hrtf.length === 0 && lg !== undefined);
}

/* 2. Spatial 2D distance attenuation, zoom independence & non-positional alert stability */
{
    const e = createAudioEnv({ profile: 'spatial' });
    const sAt0 = e.app['_lmComputeSpatial'](0, 0);
    const sAt1200 = e.app['_lmComputeSpatial'](1200, 0);
    const sDiag = e.app['_lmComputeSpatial'](1200, 1200);
    const sFar = e.app['_lmComputeSpatial'](20000, 0);
    const sUi = e.app['_lmComputeSpatial'](undefined, undefined);
    /* Change camera zoom drastically: spatial radius must stay zoom-independent */
    (e.ctx['drawRender'] as Record<string, unknown>)['scale'] = 4;
    const sZoomed = e.app['_lmComputeSpatial'](550, 0);
    check('spatial 2D: inverse-square attenuation, off-range cutoff, UI non-positional unaffected & zoom-independent pan/gain',
        sAt0.distGain === 1 &&
        Math.abs(sAt1200.distGain - 0.5) < 0.001 &&
        Math.abs(sDiag.distGain - (1 / 3)) < 0.01 &&
        sFar.distGain === 0 &&
        sUi.distGain === 1 && sUi.pan === 0 && !sUi.positional &&
        Math.abs(sZoomed.pan - 0.5) < 0.001);
}

/* 3. Multibox listener perspective ('camera' vs 'unit', fallback when unit dead/absent) */
{
    const e = createAudioEnv({ profile: 'spatial', listener: 'unit' });
    (e.ctx['drawRender'] as Record<string, unknown>)['camX'] = 1000;
    (e.ctx['drawRender'] as Record<string, unknown>)['camY'] = 1000;
    (e.ctx as Record<string, unknown>)['multiboxPlayerEnabled'] = 2;
    (e.ctx as Record<string, unknown>)['spects'] = [
        { number: 2, player: true, playerCellIDs: [10], playerX: -2000, playerY: -500 }
    ];
    const uLive = e.app['_lmGetAudioListener']();
    const sNearUnit = e.app['_lmComputeSpatial'](-2000, -500);
    /* Unit dies (empty cells) and main player dead -> falls back to camera */
    ((e.ctx['spects'] as Array<Record<string, unknown>>)[0])['playerCellIDs'] = [];
    (e.ctx['legendmod'] as Record<string, unknown>)['play'] = false;
    (e.ctx['legendmod'] as Record<string, unknown>)['playerCells'] = [];
    const uFallback = e.app['_lmGetAudioListener']();
    check('multibox listener: unit perspective follows controlled alive unit and falls back to camera when dead/empty',
        uLive.mode === 'unit' && uLive.x === -2000 && uLive.y === -500 && sNearUnit.distGain === 1 && sNearUnit.pan === 0 &&
        uFallback.mode === 'camera' && uFallback.x === 1000 && uFallback.y === 1000);
}

/* 4. Immersive HRTF vs StereoPanner fallback, never stacked, and Mono accessibility */
{
    const eH = createAudioEnv({ profile: 'immersive', withHrtf: true });
    const a = new eH.MockAudio();
    a.src = 'data:audio/wav;base64,AA==';
    (eH.app as unknown as { virusSoundurl: unknown }).virusSoundurl = a;
    eH.app['playSound'](a, 600, -300);
    a.emitEnded();
    const gains = eH.nodes.filter((n) => n.kind === 'gain');
    const hrtfs = eH.nodes.filter((n) => n.kind === 'hrtf');
    /* Switch dynamically to spatial, play again on finished element: createMediaElementSource called ONCE, no stacked panners */
    eH.defaults['audioProfile'] = 'spatial';
    eH.app['playSound'](a, -600, 0);
    a.emitEnded();
    const stereos = eH.nodes.filter((n) => n.kind === 'stereo');
    /* Switch to mono: centered explicit channelCount = 1 */
    eH.defaults['audioMono'] = true;
    eH.app['playSound'](a, 900, 0);
    const monoGain = gains[0];
    const eNoHrtf = createAudioEnv({ profile: 'immersive', withHrtf: false });
    const a2 = new eNoHrtf.MockAudio();
    a2.src = 'data:audio/wav;base64,AA==';
    eNoHrtf.app['playSound'](a2, 600, 0);
    check('HRTF / fallback / single source / mono: single MediaElementSource, HRTF active in immersive, StereoPanner fallback when unsupported, Mono centers channel',
        eH.mediaSources.length === 1 &&
        hrtfs.length === 1 && hrtfs[0].panningModel === 'HRTF' &&
        stereos.length === 1 && !stereos[0].connected && !hrtfs[0].connected &&
        monoGain.channelCount === 1 && monoGain.channelCountMode === 'explicit' && monoGain.connected &&
        eNoHrtf.nodes.filter((n) => n.kind === 'stereo' && n.connected).length === 1);
}

/* 5. Suspended context / no-CORS fallback, replay quiet guard, and stale setSound invalidation */
{
    const eSusp = createAudioEnv({ profile: 'spatial', ctxState: 'suspended' });
    const aCors = new eSusp.MockAudio();
    aCors.src = 'https://cdn.third-party.example/boom.mp3';
    eSusp.app['playSound'](aCors, 500, 0);
    /* Stale setMessageSound race */
    eSusp.defaults['messageSound'] = 'https://www.legendmod.ml/old.mp3';
    const fakeStore: Array<(v: string | null) => void> = [];
    eSusp.ctx['LMSkinStorage'] = { getAudio(_u: string, cb: (v: string | null) => void) { fakeStore.push(cb); } };
    eSusp.app['setMessageSound']();
    const firstMsg = (eSusp.app as unknown as { messageSound: MockAudioEl }).messageSound;
    eSusp.defaults['messageSound'] = 'https://www.legendmod.ml/new.mp3';
    eSusp.app['setMessageSound']();
    fakeStore[0]('data:audio/mpeg;base64,OLD');
    fakeStore[1]('data:audio/mpeg;base64,NEW');
    /* _lmReplayQuiet suppresses */
    eSusp.ctx['_lmReplayQuiet'] = true;
    const quietPlayed = eSusp.app['_lmPlayAudioCue']('split', 0, 0);
    check('lifecycle hardening: suspended/non-CORS still plays element directly without trapping, stale URL fetch ignored, _lmReplayQuiet blocks playback',
        eSusp.mediaSources.length === 0 && aCors.playCalls === 1 && aCors.volume < 1 &&
        firstMsg.src === '' && ((eSusp.app as unknown as { messageSound: MockAudioEl }).messageSound).src === 'data:audio/mpeg;base64,NEW' &&
        quietPlayed === false);
}

/* 6. Bounded polyphony (max 8), priority stealing, node disconnect & session reset */
{
    const e = createAudioEnv({ profile: 'spatial' });
    let lowRan = 0;
    for (let i = 0; i < 4; i++) {
        if (e.app['_lmPlayAudioCue']('split', 100 * i, 0, { priority: 40, family: 'f' + i })) lowRan++;
    }
    for (let i = 4; i < 12; i++) {
        e.app['_lmPlayAudioCue']('kill', 100 * i, 0, { priority: 85, family: 'k' + i });
    }
    const statsMid = e.app['_lmAudioStats']();
    const stBeforeReset = statsMid.active;
    const ep0 = statsMid.epoch;
    e.app['_lmResetAudioSession']('disconnect');
    const statsAfter = e.app['_lmAudioStats']();
    const disconnectedCount = e.nodes.filter((n) => n.kind === 'osc' && n.disconnected).length;
    check('polyphony & cleanup: active voices never exceed max 8, higher priority steals/limits bursts, session reset cleans all nodes and bumps epoch',
        lowRan === 4 && stBeforeReset <= 8 && statsMid.stolen + statsMid.dropped >= 4 &&
        statsAfter.active === 0 && statsAfter.epoch === ep0 + 1 && disconnectedCount >= stBeforeReset);
}

/* 7. Sound packs preserve custom URLs */
{
    const e = createAudioEnv({ profile: 'spatial', pack: 'retro' });
    e.defaults['virusSoundurl'] = 'https://my.custom.example/pop.mp3';
    const customEl = new e.MockAudio();
    customEl.src = 'https://my.custom.example/pop.mp3';
    (e.app as unknown as { virusSoundurl: unknown }).virusSoundurl = customEl;
    e.app['playSound'](customEl, 200, 100);
    e.app['_lmEnsureAudioCtx'](true);
    const previewOk = e.app['_lmPlayAudioCue']('test', undefined, undefined, { channel: 'notifications', priority: 95 });
    const oscTypes = e.nodes.filter((n) => n.kind === 'osc').map((n) => n.type);
    check('sound packs: switching to retro preserves custom virusSoundurl element playback while the test cue synthesizes retro square',
        e.defaults['virusSoundurl'] === 'https://my.custom.example/pop.mp3' &&
        customEl.playCalls === 1 && previewOk === true && oscTypes.indexOf('square') >= 0);
}

/* 8. Check active player swap audio hook + pooled round-robin + bounded dense workload */
{
    const e = createAudioEnv({ profile: 'spatial' });
    let swapCb: ((d: { unit?: number; previous?: number }) => void) | null = null;
    e.ctx['LMEvents'] = { on(ev: string, fn: (d: { unit?: number; previous?: number }) => void) { if (ev === 'multiboxSwap') swapCb = fn; } };
    e.ctx['lmMyPosition'] = () => ({ x: 400, y: 100 });
    e.app['_lmBindSwapAudio']();
    const oscBefore = e.nodes.filter((n) => n.kind === 'osc').length;
    if (swapCb) (swapCb as (d: { unit?: number; previous?: number }) => void)({ unit: 1, previous: 0 });
    const oscOff = e.nodes.filter((n) => n.kind === 'osc').length;
    e.defaults['playerSwapSound'] = true;
    if (swapCb) (swapCb as (d: { unit?: number; previous?: number }) => void)({ unit: 2, previous: 1 });
    const oscOn = e.nodes.filter((n) => n.kind === 'osc').length;
    /* Pooled element round-robin stays bounded at 3 cloned elements for 10 rapid hits */
    const poolBase = new e.MockAudio();
    poolBase.src = 'data:audio/wav;base64,POOL==';
    (e.app as unknown as { virusSoundurl: unknown }).virusSoundurl = poolBase;
    const seen = new Set<unknown>();
    for (let i = 0; i < 10; i++) seen.add(e.app['_lmAcquirePooledAudio'](poolBase));
    poolBase.play();
    for (let i = 0; i < 10; i++) seen.add(e.app['_lmAcquirePooledAudio'](poolBase));
    /* Dense 500-cue stress test: active voice cap never exceeds max 8 */
    for (let i = 0; i < 500; i++) e.app['_lmPlayAudioCue']('virusFeed', i * 10, 0, { family: 'vf' + (i % 5), priority: 45 });
    const st = e.app['_lmAudioStats']();
    /* Round-robin pooled element reuse cleanly replaces previous ended listener rather than leaking handlers */
    const rrEl = new e.MockAudio();
    rrEl.src = 'data:audio/wav;base64,POOL2==';
    (e.app as unknown as { virusSoundurl: unknown }).virusSoundurl = rrEl;
    for (let i = 0; i < 6; i++) e.app['playSound'](rrEl, 100, 50, { family: 'virusPop', priority: 85 });
    const listenerCapped = (rrEl._listeners['ended'] || []).length <= 1;
    /* Classic mode honors cross-tab dedupKey (e.g., Full Map / Multibox observing same virus pop) */
    const cEnv = createAudioEnv({ profile: 'classic' });
    const cEl = new cEnv.MockAudio();
    cEl.src = 'data:audio/wav;base64,CVIR==';
    (cEnv.app as unknown as { virusSoundurl: unknown }).virusSoundurl = cEl;
    cEnv.app['playSound'](cEl, 100, 50, { dedupKey: 'vir:777', cooldownMs: 300 });
    cEnv.app['playSound'](cEl, 100, 50, { dedupKey: 'vir:777', cooldownMs: 300 });
    check('swap cue, bounded element pool, listener cleanup, classic dedup & dense stress: pool <= 3, listeners <= 1, dedup skips duplicate hit, active <= 8',
        oscOff === oscBefore && oscOn === oscBefore + 1 && seen.size <= 3 && listenerCapped && cEl.playCalls === 1 && st.active <= 8);
}

/* #311: Game Over uses existing sound packs/mixer, only on the last living official player. */
{
    const e = createAudioEnv({ profile: "spatial" });
    const lm = e.ctx["legendmod"] as Record<string, unknown>;
    lm["serverType"] = "agario";
    let scope = "all";
    const seen: number[] = [];
    e.ctx["lmDeathScope"] = (unit: number) => { seen.push(unit); return scope; };
    const cue = (unit: number) => e.app["_lmPlayGameOverCue"]!(unit);
    const count = () => e.nodes.filter(n => n.kind === "osc").length;
    const before = count();
    const off = cue(0) === false && count() === before;
    e.defaults["gameOverSound"] = true;
    scope = "unit"; const partial = cue(0) === false;
    scope = "all";
    e.ctx["_lmReplayQuiet"] = true; const quiet = cue(0) === false; e.ctx["_lmReplayQuiet"] = false;
    e.ctx["_lmEvReplayOn"] = true; const replay = cue(0) === false; e.ctx["_lmEvReplayOn"] = false;
    e.ctx["LMPractice"] = { on: true }; const practice = cue(0) === false; e.ctx["LMPractice"] = { on: false };
    (e.app as Record<string, unknown>)["_lmQuickReq"] = {}; const quick = cue(0) === false; delete e.app["_lmQuickReq"];
    lm["serverType"] = "expandingland"; const privateServer = cue(0) === false; lm["serverType"] = "agario";
    lm["isLegendWorld"] = true; const privateWorld = cue(0) === false; lm["isLegendWorld"] = false;
    e.defaults["volGameplay"] = 0; const muted = cue(0) === false; e.defaults["volGameplay"] = 1;
    const filtered = count() === before;
    const p1 = cue(0) === true && count() === before + 1;
    const unit = cue(2) === true && count() === before + 2 && seen[seen.length - 1] === 2;
    const packs = (e.app as unknown as { _lmPackSpecs: Record<string, Record<string, { f0: number; f1: number }>> })._lmPackSpecs;
    const allPacks = Object.keys(packs).length === 5 && Object.values(packs).every(p => !!p["gameOver"] && p["gameOver"]!.f0 > p["gameOver"]!.f1);
    e.app["_lmPlayAudioCue"] = () => { throw Error("audio failure"); }; const failureSafe = cue(0) === false;
    check("#311 Game Over: opt-in, last player only, official scope, replay/Practice/quick suppression, volume, P1/P2 and five packs; failure cannot block death",
        off && partial && quiet && replay && practice && quick && privateServer && privateWorld && muted && filtered && p1 && unit && allPacks && failureSafe);
}

/* #311: quest completion is a separate, opt-in, notification-mixer cue for the main official account. */
{
    const e = createAudioEnv({ profile: "spatial" });
    const lm = e.ctx["legendmod"] as Record<string, unknown>;
    lm["serverType"] = "agario";
    e.ctx["loggedIn"] = true;
    const cue = (owner: unknown = lm) => e.app["_lmPlayQuestCompletionCue"]!(owner);
    const count = () => e.nodes.filter(n => n.kind === "osc").length;
    const before = count();
    const off = cue() === false;
    e.defaults["questCompletionSound"] = true;
    const foreign = cue({ serverType: "agario" }) === false;
    e.ctx["loggedIn"] = false; const loggedOut = cue() === false; e.ctx["loggedIn"] = true;
    e.ctx["_lmReplayQuiet"] = true; const quiet = cue() === false; e.ctx["_lmReplayQuiet"] = false;
    e.ctx["_lmEvReplayOn"] = true; const replay = cue() === false; e.ctx["_lmEvReplayOn"] = false;
    e.ctx["LMPractice"] = { on: true }; const practice = cue() === false; e.ctx["LMPractice"] = { on: false };
    lm["serverType"] = "expandingland"; const privateServer = cue() === false; lm["serverType"] = "agario";
    lm["isLegendWorld"] = true; const privateWorld = cue() === false; lm["isLegendWorld"] = false;
    e.defaults["volNotifications"] = 0; const muted = cue() === false; e.defaults["volNotifications"] = 1;
    e.defaults["volMaster"] = 0; const masterMuted = cue() === false; e.defaults["volMaster"] = 1;
    const filtered = count() === before;
    e.defaults["volGameplay"] = 0;
    const valid = cue() === true && count() === before + 1;
    const packs = (e.app as unknown as { _lmPackSpecs: Record<string, Record<string, { f0: number; f1: number }>> })._lmPackSpecs;
    const allPacks = Object.keys(packs).length === 5 && Object.values(packs).every(p => !!p["questComplete"] && p["questComplete"]!.f1 > p["questComplete"]!.f0);
    e.app["_lmPlayAudioCue"] = () => { throw Error("audio failure"); };
    const failureSafe = cue() === false;
    check("#311 quest cue: opt-in, main confirmed official account, replay/Practice suppression, notification/master mixer, five packs, failure isolation",
        off && foreign && loggedOut && quiet && replay && practice && privateServer && privateWorld && muted && masterMuted && filtered && valid && allPacks && failureSafe);
}

/* 9. Check compiled main engine / producer contracts */
{
    const wuJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'world', 'agar-world-updates.js'), 'utf8');
    const pmJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'world', 'player-metrics.js'), 'utf8');
    const pxJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-cell-pack.js'), 'utf8');
    const chJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'app', 'app-chat-upload.js'), 'utf8');
    const wsJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'world', 'world-session.js'), 'utf8');
    const clJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'world', 'cell-labels.js'), 'utf8');
    const hhJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8');
    const mbJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'multibox', 'mb-camera-hud.js'), 'utf8');
    check('producer integration: 2D coords passed (Canvas2D & Pixi), confirmed kill/split/merge/milestone/ping guards and session audio reset compiled',
        wuJs.includes('victimID.y') && wuJs.includes('eatKillSound') && !wuJs.includes('lmMbOwnUnitCell(victimID, victimRawID)) === false') &&
        pmJs.includes('splitMergeSound') && pmJs.includes('massMilestoneSound') && pmJs.includes('_lmSndSpawnAt') && pmJs.includes('_lmSndVirusPopAt') &&
        pxJs.includes("dedupKey: 'vir:'") && pxJs.includes('playVirusFeedSound(cell.x, cell.y, cell.id)') &&
        chJs.includes('teammatePingSound') && chJs.includes('_lmTeammateAlertPos(plId)') &&
        /* directional team alerts: the command sound and the ping carry the teammate's point */
        chJs.split('this.playSound(this.commandSound, _lmAlertX, _lmAlertY, { teamAlert: true })').length === 3 &&
        chJs.includes("this._lmPlayAudioCue('ping', _lmAlertX, _lmAlertY,") &&
        wsJs.includes('_lmResetAudioSession') &&
        clJs.includes('this.x, this.y') &&
        /* merge ready: a notification of any owner, not positional (Classic parity) */
        hhJs.includes("app.playSound(app._lmOptSound('mergeReady'));") && !hhJs.includes('LM.viewX, LM.viewY') &&
        mbJs.includes('wx, wy'));
}

/* 10. Audit A02-A14 behaviors: non-Classic pack + dedup, delayed rejection, burst drop on reuse, 10s lifetime, Classic menu parity, HRTF sign, secondary unit fallback, bounded cueAt */
{
    /* A12: Retro pack with default virusSoundurl + dedupKey must synthesize retro cue on 1st hit and suppress both retro & HTML fallback on 2nd */
    const pEnv = createAudioEnv({ profile: 'spatial', pack: 'retro' });
    pEnv.defaults['virusSoundurl'] = (pEnv.ctx['LM_SETTINGS_DEFAULTS'] as { virusSoundurl?: string }).virusSoundurl || 'https://www.legendmod.ml/virus.mp3';
    const virEl = new pEnv.MockAudio();
    virEl.src = 'data:audio/wav;base64,DEFVIR';
    (pEnv.app as unknown as { virusSoundurl: unknown }).virusSoundurl = virEl;
    pEnv.app['playSound'](virEl, 100, 100, { dedupKey: 'vir:900', cooldownMs: 300 });
    pEnv.app['playSound'](virEl, 100, 100, { dedupKey: 'vir:900', cooldownMs: 300 });
    const retroOscCount = pEnv.nodes.filter((n) => n.kind === 'osc').length;
    const htmlNotFallback = virEl.playCalls === 0;

    /* A13: delayed promise rejection from play A on reused element must be a no-op on play B */
    const dEnv = createAudioEnv({ profile: 'spatial' });
    const rejList: Array<(e: unknown) => void> = [];
    const elA = new dEnv.MockAudio();
    elA.src = 'data:audio/wav;base64,REJ';
    let callIdx = 0;
    elA.play = function () {
        elA.playCalls++;
        elA.paused = false;
        elA.ended = false;
        callIdx++;
        if (callIdx === 1) return { catch(fn: (e: unknown) => void) { rejList.push(fn); return this; } } as unknown as Promise<void>;
        return Promise.resolve();
    };
    dEnv.app['playSound'](elA, 100, 50, { bypassClassicRestart: true, channel: 'notifications', family: 'notif1' });
    const elB = new dEnv.MockAudio();
    elB.src = 'data:audio/wav;base64,B2';
    dEnv.app['playSound'](elA, 200, 50, { bypassClassicRestart: true, channel: 'notifications', family: 'notif2' });
    if (rejList[0]) rejList[0](new Error('abort A'));
    const bStillActive = dEnv.app['_lmAudioStats']().active === 1;

    /* A14 + A02: rejected acquisition stops previous playback; 10s asset stays tracked */
    const eLong = createAudioEnv({ profile: 'spatial' });
    const longEl = new eLong.MockAudio();
    longEl.src = 'https://www.legendmod.ml/long.mp3';
    longEl.duration = 10;
    eLong.app['playSound'](longEl, 0, 0, { priority: 95 });
    const trackedLong = eLong.app['_lmAudioStats']().active === 1 && !longEl.paused;
    /* Trigger burst limit so next play on longEl rejects; previous playback must be stopped (paused = true) */
    for (let b = 0; b < 7; b++) eLong.app['_lmPlayAudioCue']('split', b * 10, 0, { priority: 20, family: 'b' + b });
    eLong.app['playSound'](longEl, 0, 0, { priority: 10 });
    const pausedAfterRejectedReuse = longEl.paused === true;

    /* A08: Missing secondary multibox unit falls back to camera, NOT P1 viewXTrue */
    const uEnv = createAudioEnv({ profile: 'spatial', listener: 'unit' });
    (uEnv.ctx['legendmod'] as { play: boolean; playerCells: unknown[]; viewXTrue: number; viewYTrue: number }) = {
        play: true, playerCells: [{}], viewXTrue: 9999, viewYTrue: 9999
    };
    uEnv.ctx['multiboxPlayerEnabled'] = 2;
    uEnv.ctx['spects'] = [{ number: 2, player: true, playerCellIDs: [] }];
    const secDeadFallback = uEnv.app['_lmGetAudioListener']('spatial');

    /* A06 + A05 + A07: cueAt bounded <= 128; Classic menu not dropped under 20 calls; HRTF signed front/back */
    for (let k = 0; k < 200; k++) uEnv.app['_lmCheckCueDedup']('key-' + k, 300);
    const boundedCue = Object.keys(uEnv.app['_lmAudioState']().cueAt).length <= 128;
    const cMenu = createAudioEnv({ profile: 'classic' });
    for (let m = 0; m < 15; m++) cMenu.app['playMenuSound']();
    const classicMenuAll = cMenu.nodes.filter((n) => n.kind === 'osc').length === 15;
    const hEnv = createAudioEnv({ profile: 'immersive', withHrtf: true });
    const pNode = { positionX: { vals: [] as number[], setValueAtTime(v: number) { this.vals.push(v); } }, positionY: { setValueAtTime() { } }, positionZ: { vals: [] as number[], setValueAtTime(v: number) { this.vals.push(v); } } };
    const applyCoords = (hEnv.app as unknown as { _lmApplyPannerCoords: (p: unknown, s: unknown) => void })._lmApplyPannerCoords.bind(hEnv.app);
    applyCoords(pNode, { dx: 0, dy: -600, refRange: 1200 });
    applyCoords(pNode, { dx: 0, dy: 600, refRange: 1200 });
    const hrtfSigned = pNode.positionZ.vals[0] < 0 && pNode.positionZ.vals[1] > 0;

    void elB;
    check('audio audit A01-A14: non-classic pack dedup, stale promise no-op, transactional reuse pause, 10s duration, unit camera fallback, bounded cueAt, classic menu parity, signed HRTF',
        retroOscCount === 1 && htmlNotFallback && bStillActive && trackedLong && pausedAfterRejectedReuse &&
        secDeadFallback.mode === 'camera' && secDeadFallback.x === 0 &&
        boundedCue && classicMenuAll && hrtfSigned);
}

/* 10b. A12, the rest: a pack cue the voice limits drop is handled, not unavailable. With Classic
 * listening and the Retro pack, a burst played the original virus sound instead (outside the
 * limits); without a running audio context the original sound still plays. */
{
    const bEnv = createAudioEnv({ profile: 'classic', pack: 'retro' });
    bEnv.ctx['Date'] = { now: () => 50000 }; /* one instant: the burst window does not depend on the machine */
    bEnv.defaults['virusSoundurl'] = (bEnv.ctx['LM_SETTINGS_DEFAULTS'] as { virusSoundurl: string }).virusSoundurl;
    const bVir = new bEnv.MockAudio();
    bVir.src = 'data:audio/wav;base64,BURST';
    (bEnv.app as unknown as { virusSoundurl: unknown }).virusSoundurl = bVir;
    for (let b = 0; b < 6; b++) bEnv.app['_lmPlayAudioCue']('split', b * 10, 0, { priority: 20, family: 'bu' + b });
    const droppedBefore = bEnv.app['_lmAudioStats']().dropped;
    bEnv.app['playSound'](bVir, 100, 100, { family: 'virusPop', priority: 85, cooldownMs: 300, dedupKey: 'vir:77' });
    const burstNoFallback = bVir.playCalls === 0 && bEnv.app['_lmAudioStats']().dropped === droppedBefore + 1;

    const nEnv = createAudioEnv({ profile: 'classic', pack: 'retro' });
    nEnv.ctx['AudioContext'] = undefined; /* no Web Audio: the pack cannot play it */
    nEnv.defaults['virusSoundurl'] = (nEnv.ctx['LM_SETTINGS_DEFAULTS'] as { virusSoundurl: string }).virusSoundurl;
    const nVir = new nEnv.MockAudio();
    nVir.src = 'data:audio/wav;base64,NOCTX';
    (nEnv.app as unknown as { virusSoundurl: unknown }).virusSoundurl = nVir;
    nEnv.app['playSound'](nVir, 100, 100, { family: 'virusPop', priority: 85, cooldownMs: 300, dedupKey: 'vir:78' });
    const unavailableFallsBack = nVir.playCalls === 1;
    check('audio audit A12: a pack cue dropped by the voice limits plays no original sound instead; without Web Audio the original still plays',
        burstNoFallback && unavailableFallsBack, 'burst playCalls=' + bVir.playCalls + ' noCtx playCalls=' + nVir.playCalls);
}

/* #265 MED-AUDIO-STALE-END: an 'ended' still queued from the element's earlier playback, delivered while it
 * plays again, keeps the new playback's tracking (Classic: the session reset still stops it; Spatial: its
 * voice stays counted); its real end still releases it */
{
    const stale = (el: { _listeners: Record<string, Array<() => void>> }): void => { for (const fn of (el._listeners['ended'] || []).slice()) fn(); };
    const cEnv = createAudioEnv({ profile: 'classic', mono: true });
    const cEl = new cEnv.MockAudio();
    cEl.src = 'https://www.legendmod.ml/stale.mp3';
    cEnv.app['playSound'](cEl, 0, 0); cEnv.app['playSound'](cEl, 0, 0);
    stale(cEl);
    const cTracked = !cEl.paused && cEnv.app['_lmAudioState']().classicMedia.length === 1;
    cEnv.app['_lmResetAudioSession']('left');
    const cStopped = cEl.paused && cEnv.app['_lmAudioState']().classicMedia.length === 0;
    const sEnv = createAudioEnv({ profile: 'spatial' });
    const sEl = new sEnv.MockAudio();
    sEl.src = 'https://www.legendmod.ml/stale2.mp3';
    sEnv.app['playSound'](sEl, 0, 0, { channel: 'chat' }); sEnv.app['playSound'](sEl, 0, 0, { channel: 'chat' });
    stale(sEl);
    const sHeld = !sEl.paused && sEnv.app['_lmAudioStats']().active === 1;
    sEl.emitEnded();
    const sReleased = sEnv.app['_lmAudioStats']().active === 0;
    check('#265 MED-AUDIO-STALE-END: a stale queued ended of an earlier playback keeps the new one tracked (Classic reset stops it, Spatial voice held); its real end releases it',
        cTracked && cStopped && sHeld && sReleased, JSON.stringify({ cTracked, cStopped, sHeld, sReleased }));
}

/* DCE-25-A6-04: synchronous media failure must retire only its own playback. */
{
    for (const profile of ['classic', 'spatial']) {
        const e = createAudioEnv({ profile });
        const el = new e.MockAudio();
        el.src = 'data:audio/wav;base64,AA==';
        el.play = () => { throw new Error('synthetic media failure'); };
        let escaped = false;
        try { e.app['playSound'](el, 0, 0, { channel: 'chat' }); } catch (_) { escaped = true; }
        const st = e.app['_lmAudioState']();
        const clean = st.classicMedia.length === 0 && e.app['_lmAudioStats']().active === 0 &&
            Object.values(el._listeners).every((a) => a.length === 0) && e.duckCalls.length === 0;
        el.play = e.MockAudio.prototype.play;
        e.app['playSound'](el, 0, 0, { channel: 'chat' });
        const restarted = !el.paused && e.duckCalls.length === 1;
        el.emitEnded();
        check('DCE-25-A6-04: ' + profile + ' synchronous play failure releases its playback and permits a later cue',
            !escaped && clean && restarted && st.classicMedia.length === 0 && e.app['_lmAudioStats']().active === 0,
            JSON.stringify({ escaped, clean, restarted }));
    }
}

/* #265 MED-AUDIO-CLOCK-03: a wall clock set back does not hold a cue in its cooldown or ordinary sounds in a
 * burst until the clock catches up (before: refused for the whole 100 s); a real cooldown and burst still refuse */
{
    let t = 500000;
    const kEnv = createAudioEnv({ profile: 'spatial' });
    kEnv.ctx['Date'] = { now: () => t };
    const dd = (k: string) => kEnv.app['_lmCheckCueDedup'](k, 180) as boolean;
    const inWindow = dd('k') && !dd('k');
    t -= 100000;
    const afterBack = dd('k');
    const st = kEnv.app['_lmAudioState']();
    const acq = () => kEnv.app['_lmVoiceAcquire'](st, 'f' + Math.random(), 70, 100, () => { }, () => true) as { release(): void } | null;
    const burst: boolean[] = [];
    for (let i = 0; i < 6; i++) { const a = acq(); burst.push(!!a); if (a) a.release(); }
    t -= 100000;
    const a2 = acq(); const burstAfterBack = !!a2; if (a2) a2.release();
    check('#265 MED-AUDIO-CLOCK-03: a clock set back neither holds a cue in its cooldown nor ordinary sounds in a burst; a real cooldown and the 6th cue of a burst still refuse',
        inWindow && afterBack && burst.join() === 'true,true,true,true,true,false' && burstAfterBack, JSON.stringify({ inWindow, afterBack, burst, burstAfterBack }));
}

/* 11. Audit A15-A18: LRU Map cooldown eviction, Classic+Mono reset tracking, Classic->Spatial transition safety, identity-based Full Map dedup */
{
    /* A15: re-inserting previously evicted keys never leaves orphans outside the 128-entry Map */
    const mEnv = createAudioEnv({ profile: 'spatial' });
    for (let i = 0; i < 128; i++) mEnv.app['_lmCheckCueDedup']('c-' + i, 5000);
    mEnv.app['_lmCheckCueDedup']('c-0', 5000);
    for (let j = 128; j < 260; j++) mEnv.app['_lmCheckCueDedup']('c-' + j, 5000);
    const stM = mEnv.app['_lmAudioState']();
    const a15Bounded = stM.cueMap && stM.cueMap.size <= 128 && Object.keys(stM.cueAt).length === stM.cueMap.size;

    /* A16: Classic + Mono playback is registered in classicMedia and stopped/cleared on _lmResetAudioSession */
    const monoEnv = createAudioEnv({ profile: 'classic', mono: true });
    const monoEl = new monoEnv.MockAudio();
    monoEl.src = 'https://www.legendmod.ml/mono.mp3';
    monoEnv.app['playSound'](monoEl, 120, 40);
    const monoPlayingAndTracked = !monoEl.paused && monoEnv.app['_lmAudioState']().classicMedia.length === 1;
    monoEnv.app['_lmResetAudioSession']('left');
    const monoResetClean = monoEl.paused && monoEl.currentTime === 0 && monoEnv.app['_lmAudioState']().classicMedia.length === 0;

    /* A17: Switching Classic -> Spatial stops prior Classic playback when Spatial acquisition is rejected */
    const trEnv = createAudioEnv({ profile: 'classic', mono: false });
    const trEl = new trEnv.MockAudio();
    trEl.src = 'https://www.legendmod.ml/trans.mp3';
    trEnv.app['playSound'](trEl, 0, 0);
    const wasPlayingClassic = !trEl.paused && trEnv.app['_lmAudioState']().classicMedia.length === 1;
    trEnv.defaults['audioProfile'] = 'spatial';
    for (let b = 0; b < 7; b++) trEnv.app['_lmPlayAudioCue']('split', b * 10, 0, { priority: 20, family: 'tr' + b });
    trEnv.app['playSound'](trEl, 0, 0, { priority: 10 });
    const a17Clean = wasPlayingClassic && trEl.paused === true && trEnv.app['_lmAudioState']().classicMedia.length === 0;

    /* A18: Full Map mirror sharing lmRawCellId dedups even when moved across 120u boundary, while distinct nearby virus ID stays audible */
    const fmEnv = createAudioEnv({ profile: 'spatial' });
    fmEnv.app['playVirusFeedSound'](500, 500, 4242);
    const osc1 = fmEnv.nodes.filter((n) => n.kind === 'osc').length;
    fmEnv.app['playVirusFeedSound'](590, 590, 4242 + 4294967296); /* same raw cell ID on Full Map unit */
    const oscAfterMirror = fmEnv.nodes.filter((n) => n.kind === 'osc').length;
    fmEnv.app['playVirusFeedSound'](505, 505, 9999); /* different virus adjacent in same spatial region */
    const oscAfterDistinct = fmEnv.nodes.filter((n) => n.kind === 'osc').length;
    const a18Identity = osc1 === 1 && oscAfterMirror === 1 && oscAfterDistinct === 2;

    check('audio audit A15-A18: bounded Map LRU dedup, Classic+Mono reset cleanup, Classic->Spatial rejection stops audio, cell-ID Full Map dedup',
        a15Bounded && monoPlayingAndTracked && monoResetClean && a17Clean && a18Identity);
}

/* 12. Split cue across a Multibox focus change (the real player-metrics.js): pieces the main player
 * gained while a unit was controlled (a virus pop) are no split when the focus comes back; a real
 * split afterwards still sounds. The slot reset sat behind the main-player gate, so it never ran. */
{
    let now = 10000;
    const cues: string[] = [];
    const LMo: Record<string, unknown> = {
        play: true, playerCells: [] as unknown[], playerMass: 0
    };
    const pmCtx: Record<string, unknown> = {
        console, Math, Number, Object, Array, String, Infinity, isFinite,
        Date: { now: () => now },
        legendmod: LMo,
        multiboxPlayerEnabled: 0,
        _lmReplayQuiet: false,
        defaultmapsettings: { splitMergeSound: true, massMilestoneSound: false },
        LMEvents: { _has: () => false, emit() { } },
        application: { _lmPlayAudioCue(cue: string) { cues.push(cue); return true; } },
        lmPieceSound() { },
        _lmMergeDescriptors(target: Record<string, unknown>, src: Record<string, unknown>) {
            Object.defineProperties(target, Object.getOwnPropertyDescriptors(src));
        }
    };
    pmCtx['window'] = pmCtx;
    vm.createContext(pmCtx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'world', 'player-metrics.js'), 'utf8'), pmCtx);
    /* the mass thresholds and the unit positions are other owners: stubbed after the merge */
    LMo['recalculatePlayerMass'] = function () { };
    LMo['updateMultiboxUnitPositions'] = function () { };
    const pieces = (n: number) => { const a = []; for (let i = 0; i < n; i++) a.push({ x: i * 10, y: 0, size: 40, targetSize: 40 }); LMo['playerCells'] = a; };
    const frame = () => (LMo['calculatePlayerMassAndPosition'] as () => void).call(LMo);
    pieces(2); frame();                          /* spawned with 2 pieces */
    now = 11000; frame();
    pmCtx['multiboxPlayerEnabled'] = 3;             /* a unit takes the focus */
    now = 12000; pieces(6); frame();             /* the main player's virus pop meanwhile */
    pmCtx['multiboxPlayerEnabled'] = 0;             /* back on the main player */
    now = 13000; frame(); now = 13100; frame();
    const noFalseSplit = cues.length === 0;
    now = 14000; pieces(7); frame();             /* a real split now */
    check('split cue on a focus change: pieces gained while a unit was controlled are no split; a later real split still sounds',
        noFalseSplit && cues.length === 1 && cues[0] === 'split', cues.join(','));
}

/* #146 B57, B60: the real notifications.js mixer and store. A paused chat sound ends its duck (the
 * video skins come back at once, not after the sound's whole length); a pause seen after the element
 * plays again keeps the new duck. A stored fractional nextId no longer repeats the last id. */
{
    let now = 1000;
    type DuckAudio = { muted: boolean; volume: number; paused: boolean; ended: boolean; duration: number; currentTime: number;
        _on: Record<string, Array<() => void>>; addEventListener(n: string, f: () => void): void; fire(n: string): void };
    const mkAudio = (): DuckAudio => {
        const a: DuckAudio = {
            muted: false, volume: 1, paused: false, ended: false, duration: 8, currentTime: 0, _on: {},
            addEventListener(n, f) { (a._on[n] = a._on[n] || []).push(f); },
            fire(n) { (a._on[n] || []).forEach((f) => f()); }
        };
        return a;
    };
    const nCtx: Record<string, unknown> = {
        console, Date: { now: () => now },
        defaultmapsettings: { audioDucking: true, volMaster: 1, notificationCentre: false },
        _lmVol01: (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1; },
        lmUtil: testHelpers.realLmUtil(),
        setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { }
    };
    nCtx['window'] = nCtx;
    vm.createContext(nCtx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'notifications.js'), 'utf8'), nCtx, { filename: 'notifications.js' });
    const NA = nCtx['LMNotifications'] as {
        duckPlayback(a: unknown, ch: string, p?: unknown): void; videoVolume(b: number): number;
        _core: { parseStore(raw: unknown): { items: Array<{ id: number }>; nextId: number } };
    };
    const a1 = mkAudio();
    NA.duckPlayback(a1, 'chat');
    const ducked = NA.videoVolume(1);
    now = 1100; a1.paused = true; a1.fire('pause');
    const afterPause = NA.videoVolume(1);
    /* played again at once: the late pause event of the old playback keeps the new duck */
    const a2 = mkAudio();
    NA.duckPlayback(a2, 'chat');
    a2.fire('pause');
    const lateKept = NA.videoVolume(1);
    a2.fire('ended');
    const ended = NA.videoVolume(1);
    check('#146 B57: a paused chat sound releases its video-skin duck at once (0.3 -> 1), a late pause after a replay keeps the new duck, ended still releases',
        ducked === 0.3 && afterPause === 1 && lateKept === 0.3 && ended === 1, [ducked, afterPause, lateKept, ended].join(','));
    /* #146 RA-15-05: a queued ended callback from an earlier playback on the same element must not release
     * a replacement playback that is actively running */
    const a3 = mkAudio();
    NA.duckPlayback(a3, 'chat');
    const a3Ducked1 = NA.videoVolume(1);
    a3.ended = true;
    a3.ended = false;
    a3.paused = false;
    a3.currentTime = 0;
    NA.duckPlayback(a3, 'chat');
    a3.fire('ended');
    const staleEndedKept = NA.videoVolume(1);
    a3.ended = true;
    a3.fire('ended');
    const realEndedCleared = NA.videoVolume(1);
    check('#146 RA-15-05: stale ended event after restarting same audio element preserves ducking until real end',
        a3Ducked1 === 0.3 && staleEndedKept === 0.3 && realEndedCleared === 1, [a3Ducked1, staleEndedKept, realEndedCleared].join(','));
    const item = (id: number) => ({ id, t: 5, ty: 'info', c: 'other', m: 'x' + id });
    const st = (nextId: unknown) => NA._core.parseStore(JSON.stringify({ items: [item(6), item(7)], nextId }));
    const ids = [st(7.5).nextId, st(7).nextId, st(8).nextId, st(9.9).nextId, st(-1).nextId, st('x').nextId, st(9e15).nextId];
    check('#146 B60: parseStore gives a nextId above every stored id after flooring (7.5 -> 8, 7 -> 8, 8, 9.9 -> 9, bad -> 8)',
        ids.join(',') === '8,8,8,9,8,8,8', ids.join(','));
    const unsafe = NA._core.parseStore(JSON.stringify({ items: [item(7), item(Number.MAX_SAFE_INTEGER + 1)], nextId: Number.MAX_SAFE_INTEGER + 1 }));
    check('#146 RA-16-06: invalid unsafe IDs do not poison the valid notification sequence', unsafe.items.length === 1 && unsafe.nextId === 8);
    /* #146 LM-C10, LM-C11: the bell's place (notifications.js pickSpot, what ui.place writes) */
    type Spot = { x: number; y: number; free: boolean } | null;
    type Rc = { left: number; top: number; right: number; bottom: number };
    const pickSpot = (NA._core as unknown as { pickSpot?: (w: number, h: number, size: number, rects: Rc[], prev: { x: number; y: number; w: number; h: number } | null) => Spot }).pickSpot;
    const S = (s: Spot) => (s ? s.x + ',' + s.y + (s.free ? '' : ' covered') : 'kept');
    if (!pickSpot) check('#146 LM-C10 / C11: notifications.js has pickSpot (the bell\'s place)', false);
    else {
        const p32 = pickSpot(300, 200, 32, [], null);
        const same = pickSpot(300, 200, 32, [], { x: p32!.x, y: p32!.y, w: 300, h: 200 });
        const grown = pickSpot(300, 200, 48, [], { x: p32!.x, y: p32!.y, w: 300, h: 200 });
        check('#146 LM-C10: a bell grown from 32 to 48px on the same 300x200 screen leaves a spot that runs past the edge (' + [S(p32), S(same), S(grown)].join(' / ') + ')',
            !!p32 && p32.x + 32 <= 292 && same === null && !!grown && grown.free && grown.x + 48 <= 292 && grown.y + 48 <= 192);
        /* the auditor's case: a 6px-clear gap at x 96..104 of the top edge, between the 36px steps */
        const rects: Rc[] = [{ left: 0, top: 0, right: 90, bottom: 200 }, { left: 142, top: 0, right: 300, bottom: 200 }, { left: 90, top: 50, right: 142, bottom: 200 }];
        const gapSpot = pickSpot(300, 200, 32, rects, null);
        const clear = !!gapSpot && rects.every((r) => !(gapSpot.x < r.right + 6 && gapSpot.x + 32 > r.left - 6 && gapSpot.y < r.bottom + 6 && gapSpot.y + 32 > r.top - 6));
        const blocked = pickSpot(300, 200, 32, [{ left: 0, top: 0, right: 300, bottom: 200 }], null);
        check('#146 LM-C11: a free gap the 36px steps miss is found (' + S(gapSpot) + ', it took 260,8 over an obstacle); a fully covered screen still says covered (' + S(blocked) + ')',
            !!gapSpot && gapSpot.free && clear && gapSpot.x >= 96 && gapSpot.x <= 104 && gapSpot.y === 8 && !!blocked && !blocked.free);
    }
}
/* #179 A06-M02: nonqualifying newer playback on the same element invalidates pending duck promises and releases active duck */
let duckA06Run: Promise<void> = Promise.resolve();
{
    const mkDuckCtx = () => {
        const dCtx: Record<string, unknown> = {
            console, Date: { now: () => 1000 },
            defaultmapsettings: { audioDucking: true, volMaster: 1, notificationCentre: false },
            _lmVol01: (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1; },
            lmUtil: testHelpers.realLmUtil(),
            setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { }
        };
        dCtx['window'] = dCtx;
        vm.createContext(dCtx);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'notifications.js'), 'utf8'), dCtx, { filename: 'notifications.js' });
        return dCtx;
    };
    const mkAud = () => {
        const a: { muted: boolean; volume: number; paused: boolean; ended: boolean; duration: number; currentTime: number; _on: Record<string, Array<() => void>>; addEventListener(n: string, f: () => void): void } = {
            muted: false, volume: 1, paused: false, ended: false, duration: 8, currentTime: 0, _on: {},
            addEventListener(n, f) { (a._on[n] = a._on[n] || []).push(f); }
        };
        return a;
    };
    duckA06Run = (async () => {
        // 1. Muted newer playback invalidates old eligible promise (even if unmuted before old resolves)
        {
            const dCtx = mkDuckCtx();
            const NA2 = dCtx['LMNotifications'] as { duckPlayback(a: unknown, ch: string, p?: unknown): void; videoVolume(b: number): number };
            let resolveOld: () => void = () => { };
            const oldPlay = new Promise<void>((r) => { resolveOld = r; });
            const a = mkAud();
            NA2.duckPlayback(a, 'chat', oldPlay);
            a.muted = true;
            NA2.duckPlayback(a, 'chat', new Promise<void>(() => { }));
            a.muted = false;
            resolveOld();
            await Promise.resolve();
            check('#179 A06-M02: superseded eligible promise cannot duck after muted newer play', NA2.videoVolume(1) === 1, String(NA2.videoVolume(1)));
        }
        // 2. Audio ducking disabled for newer play, re-enabled before old settles
        {
            const dCtx = mkDuckCtx();
            const NA2 = dCtx['LMNotifications'] as { duckPlayback(a: unknown, ch: string, p?: unknown): void; videoVolume(b: number): number };
            let resolveOld: () => void = () => { };
            const oldPlay = new Promise<void>((r) => { resolveOld = r; });
            const a = mkAud();
            NA2.duckPlayback(a, 'chat', oldPlay);
            (dCtx['defaultmapsettings'] as { audioDucking: boolean }).audioDucking = false;
            NA2.duckPlayback(a, 'chat', Promise.resolve());
            (dCtx['defaultmapsettings'] as { audioDucking: boolean }).audioDucking = true;
            resolveOld();
            await Promise.resolve();
            check('#179 A06-M02: superseded eligible promise cannot duck after audioDucking-off newer play', NA2.videoVolume(1) === 1, String(NA2.videoVolume(1)));
        }
        // 3. Same element reused on non-duck channel ('effects') invalidates pending chat duck
        {
            const dCtx = mkDuckCtx();
            const NA2 = dCtx['LMNotifications'] as { duckPlayback(a: unknown, ch: string, p?: unknown): void; videoVolume(b: number): number };
            let resolveOld: () => void = () => { };
            const oldPlay = new Promise<void>((r) => { resolveOld = r; });
            const a = mkAud();
            NA2.duckPlayback(a, 'chat', oldPlay);
            NA2.duckPlayback(a, 'effects', Promise.resolve());
            resolveOld();
            await Promise.resolve();
            check('#179 A06-M02: reusing element for non-duck channel invalidates pending chat duck', NA2.videoVolume(1) === 1, String(NA2.videoVolume(1)));
        }
        // 4. Active duck is released on newer muted play, while an independent second duck keeps video ducked
        {
            const dCtx = mkDuckCtx();
            const NA2 = dCtx['LMNotifications'] as { duckPlayback(a: unknown, ch: string, p?: unknown): void; videoVolume(b: number): number };
            const a1 = mkAud(), a2 = mkAud();
            NA2.duckPlayback(a1, 'chat');
            const v1 = NA2.videoVolume(1);
            a1.muted = true;
            NA2.duckPlayback(a1, 'chat');
            const vAfterMute1 = NA2.videoVolume(1);
            a1.muted = false;
            NA2.duckPlayback(a1, 'chat');
            NA2.duckPlayback(a2, 'chat');
            a1.muted = true;
            NA2.duckPlayback(a1, 'chat');
            const vWithSecond = NA2.videoVolume(1);
            a2.muted = true;
            NA2.duckPlayback(a2, 'chat');
            const vAfterBothMuted = NA2.videoVolume(1);
            check('#179 A06-M02: newer muted playback releases active duck on same element without prematurely clearing other elements',
                v1 === 0.3 && vAfterMute1 === 1 && vWithSecond === 0.3 && vAfterBothMuted === 1,
                JSON.stringify({ v1, vAfterMute1, vWithSecond, vAfterBothMuted }));
        }
    })().catch((e) => check('#179 A06-M02: duckPlayback run', false, String(e)));
}

/* #146 INT-RUNTIME-06 / RA-16-06: exercise the complete notification module and its persisted preferences. */
{
    const data: Record<string, string> = {
        lmNotificationPrefs: JSON.stringify({ readId: Number.MAX_SAFE_INTEGER - 1, muted: { chat: true } }),
        lmNotifications: JSON.stringify({
            nextId: Number.MAX_SAFE_INTEGER + 1, items: [
                { id: Number.MAX_SAFE_INTEGER - 1, t: 10, ty: 'info', c: 'other', m: 'old read' },
                { id: Number.MAX_SAFE_INTEGER, t: 11, ty: 'info', c: 'other', m: 'old unread' }
            ]
        })
    };
    let blocked = false;
    const nc: Record<string, unknown> = {
        console, defaultmapsettings: { notificationCentre: false },
        lmUtil: testHelpers.realLmUtil(() => nc['localStorage']),
        localStorage: {
            getItem(k: string) { if (blocked && k === 'lmNotificationPrefs') throw new Error('refused'); return data[k] ?? null; },
            setItem(k: string, v: string) { data[k] = String(v); }
        },
        setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { }
    };
    nc['window'] = nc;
    vm.createContext(nc);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress/modules/notifications.js'), 'utf8'), nc);
    const nt = nc['LMNotifications'] as {
        record(t: string, m: string): void; items(): Array<{ id: number; text: string }>; unread(): number;
        isMuted(c: string): boolean; setMuted(c: string, on: boolean): void; reloadPrefs(): void; _core: { saveNow(): void };
    };
    nt.record('info', 'new one'); nt.record('info', 'new two'); nt._core.saveNow();
    const rows = nt.items();
    check('#146 RA-16-06: exhaustion compacts safely, preserves messages and read boundary',
        rows.length === 4 && new Set(rows.map(r => r.id)).size === 4 && rows.every(r => Number.isSafeInteger(r.id)) && nt.unread() === 3);
    blocked = true;
    const before = data['lmNotificationPrefs'];
    let refused = false;
    try { nt.reloadPrefs(); } catch (e) { refused = true; }
    nt._core.saveNow();
    check('#146 INT-RUNTIME-06: refused reload retains live mutes and does not overwrite persisted prefs',
        refused && nt.isMuted('chat') && data['lmNotificationPrefs'] === before);
    nt.setMuted('replay', true);
    data['lmNotificationPrefs'] = JSON.stringify({ readId: 1, muted: { party: true } });
    blocked = false;
    nt._core.saveNow();
    check('#146 INT-RUNTIME-06: recovery preserves peer mute and explicit local edit, without resurrecting stale mute',
        nt.isMuted('party') && nt.isMuted('replay') && !nt.isMuted('chat'));

    /* #146 B56b: two concurrent notification instances sharing storage preserve each other's recorded
     * items with distinct monotonic IDs, and clearAll in one tab is not resurrected by the other */
    const sharedStore: Record<string, string> = {};
    const mkTab = () => {
        const c: Record<string, unknown> = {
            console, defaultmapsettings: { notificationCentre: false },
            lmUtil: testHelpers.realLmUtil(() => c['localStorage']),
            localStorage: {
                getItem: (k: string) => sharedStore[k] ?? null,
                setItem: (k: string, v: string) => { sharedStore[k] = String(v); }
            },
            setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { }
        };
        c['window'] = c;
        vm.createContext(c);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress/modules/notifications.js'), 'utf8'), c);
        return c['LMNotifications'] as {
            record(t: string, m: string): void; items(): Array<{ id: number; text: string }>; clear(): void;
            unread(): number; markAllRead(): void;
            _core: { saveNow(): void };
        };
    };
    const tabA1 = mkTab(), tabB1 = mkTab();
    tabA1.record('info', 'alpha'); tabA1._core.saveNow();
    tabB1.record('info', 'beta'); tabB1._core.saveNow();
    const reload1 = mkTab().items();
    const twoKept = reload1.length === 2 && reload1[0]!.text === 'alpha' && reload1[1]!.text === 'beta' &&
        new Set(reload1.map((x) => x.id)).size === 2;
    delete sharedStore['lmNotifications']; delete sharedStore['lmNotificationPrefs'];
    sharedStore['lmNotifications'] = JSON.stringify({ nextId: 2, items: [{ id: 1, t: 5, ty: 'info', c: 'other', m: 'old' }] });
    const tabA2 = mkTab(), tabB2 = mkTab();
    tabA2.clear();
    tabB2.record('info', 'new'); tabB2._core.saveNow();
    const reload2 = mkTab().items();
    check('#146 B56b: concurrent tabs merge notifications with unique IDs and respect clearAll',
        twoKept && reload2.length === 1 && reload2[0]!.text === 'new',
        JSON.stringify({ reload1, reload2 }));
    /* #265 MED-NOTIF-CLEAR-ID: Clear empties everything stored at the click, whatever ids this tab's unsaved
     * items had (before: another tab's stored items 2-4 went, the same tab's item 5 stayed) */
    {
        delete sharedStore['lmNotifications']; delete sharedStore['lmNotificationPrefs'];
        sharedStore['lmNotifications'] = JSON.stringify({ nextId: 2, items: [{ id: 1, t: 5, ty: 'info', c: 'other', m: 'old' }] });
        const cA = mkTab(), cB = mkTab();
        cA.record('info', 'a1'); cA.record('info', 'a2'); cA.record('info', 'a3');
        for (let i = 1; i <= 4; i++) cB.record('info', 'b' + i);
        cB._core.saveNow();
        cA.clear();
        const afterClear = mkTab().items().map((x) => x.text);
        cB.record('info', 'after'); cB._core.saveNow();
        const afterNew = mkTab().items().map((x) => x.text);
        check('#265 MED-NOTIF-CLEAR-ID: Clear empties every item stored at the click (another tab\'s too), a later item is kept',
            afterClear.length === 0 && afterNew.join() === 'after', JSON.stringify({ afterClear, afterNew }));
    }

    /* #146 NEW-01: Mark All Read must remain 0 unread even when B56b saveNow() reassigns buffered IDs */
    delete sharedStore['lmNotifications']; delete sharedStore['lmNotificationPrefs'];
    sharedStore['lmNotifications'] = JSON.stringify({ nextId: 2, items: [{ id: 1, t: 5, ty: 'info', c: 'other', m: 'one' }] });
    const singleTab = mkTab();
    singleTab.record('info', 'two');
    const singleUnreadBefore = singleTab.unread();
    singleTab.markAllRead();
    const singleUnreadAfter = singleTab.unread();
    const singleUnreadReload = mkTab().unread();
    check('#146 NEW-01: Mark All Read stays 0 unread after saveNow() disk merge',
        singleUnreadBefore === 2 && singleUnreadAfter === 0 && singleUnreadReload === 0,
        JSON.stringify({ singleUnreadBefore, singleUnreadAfter, singleUnreadReload }));

    delete sharedStore['lmNotifications']; delete sharedStore['lmNotificationPrefs'];
    sharedStore['lmNotifications'] = JSON.stringify({ nextId: 2, items: [{ id: 1, t: 5, ty: 'info', c: 'other', m: 'one' }] });
    const mtA = mkTab(), mtB = mkTab();
    mtB.record('info', 'two-local');
    mtA.record('info', 'concurrent-from-a');
    mtA._core.saveNow();
    mtB.markAllRead();
    const mtUnreadAfter = mtB.unread();
    mtB.record('info', 'later-unread');
    mtB._core.saveNow();
    const mtUnreadAfterNew = mkTab().unread();
    check('#146 NEW-01: concurrent ID reassignment preserves read watermark on Mark All Read while leaving subsequent alerts unread',
        mtUnreadAfter === 0 && mtUnreadAfterNew === 1,
        JSON.stringify({ mtUnreadAfter, mtUnreadAfterNew }));

    /* #265 CRIT-NOTIF-READMARK: a save while the stored list cannot be read (its list here is not the stored
     * one) keeps the stored read mark; once the list reads again only the new item is unread (before: a mute
     * change wrote read mark 0, and all 4 read as unread) */
    {
        const rs: Record<string, string> = {
            lmNotifications: JSON.stringify({ nextId: 4, items: [1, 2, 3].map((id) => ({ id, t: id, ty: 'info', c: 'other', m: 'n' + id })) }),
            lmNotificationPrefs: JSON.stringify({ readId: 3, muted: {} })
        };
        let refuseList = true;
        const c: Record<string, unknown> = {
            console, defaultmapsettings: { notificationCentre: false },
            lmUtil: testHelpers.realLmUtil(() => c['localStorage']),
            localStorage: {
                getItem: (k: string) => { if (refuseList && k === 'lmNotifications') throw new Error('refused'); return rs[k] ?? null; },
                setItem: (k: string, v: string) => { rs[k] = String(v); }
            },
            setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { }
        };
        c['window'] = c;
        vm.createContext(c);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress/modules/notifications.js'), 'utf8'), c);
        const rt = c['LMNotifications'] as { record(t: string, m: string): void; unread(): number; setMuted(ch: string, on: boolean): void; _core: { saveNow(): void } };
        rt.setMuted('other', true);
        const stored = JSON.parse(rs['lmNotificationPrefs']!) as { readId: number; muted: Record<string, boolean> };
        refuseList = false;
        rt.record('info', 'four'); rt._core.saveNow();
        const unreadAfter = rt.unread();
        check('#265 CRIT-NOTIF-READMARK: a save while the stored list cannot be read keeps the stored read mark (mute still saved); after recovery only the new item is unread',
            stored.readId === 3 && stored.muted['other'] === true && unreadAfter === 1, JSON.stringify({ stored, unreadAfter }));
    }

    /* #265 MED-NOTIF-DISABLE-PANEL: the Notification Centre turned off while its panel is open closes the
     * panel with the bell (the real ui.sync / ui.close) */
    {
        const nJs = fs.readFileSync(path.join(ROOT, 'LMexpress/modules/notifications.js'), 'utf8').replace(/\r\n/g, '\n');
        const grab = (name: string): string => { const at = nJs.indexOf('        ' + name + ': function ('); return at < 0 ? '' : nJs.slice(at, nJs.indexOf('\n        },\n', at) + 11); };
        let removed = 0, saves = 0, ctlClosed = 0;
        const root = { document: { body: {} }, removeEventListener() { } };
        /* escCtl: the module's window controller (LM.ui.windowControl), set when the panel opened */
        const escCtl = { closed() { ctlClosed++; } };
        const uiObj = (new Function('root', 'enabled', 'saveNow', 'escCtl', 'return ({' + grab('sync') + grab('close') + grab('expanded') + '});') as (...a: unknown[]) => {
            bell: unknown; panel: { style: { display: string } } | null; sync(): void;
        })(root, () => false, () => { saves++; }, escCtl);
        uiObj.bell = { parentNode: { removeChild() { removed++; } } };
        uiObj.panel = { style: { display: '' } };
        uiObj.sync();
        check('#265 MED-NOTIF-DISABLE-PANEL: turned off with its panel open, the bell goes and the panel closes',
            removed === 1 && uiObj.bell === null && uiObj.panel!.style.display === 'none' && saves === 1 && ctlClosed === 1,
            JSON.stringify({ removed, display: uiObj.panel!.style.display, saves, ctlClosed }));
    }

    /* #179 A06-Q01 / Q02: non-quota storage refusal (SecurityError) never evicts committed history, QuotaExceededError truncates cleanly, unchanged history skips redundant write */
    {
        const qStore: Record<string, string> = {};
        let failNextHistory: string | null = null;
        let historyWrites = 0;
        const mkQTab = () => {
            const c: Record<string, unknown> = {
                console, defaultmapsettings: { notificationCentre: false },
                lmUtil: testHelpers.realLmUtil(() => c['localStorage']),
                localStorage: {
                    getItem: (k: string) => qStore[k] ?? null,
                    setItem: (k: string, v: string) => {
                        if (k === 'lmNotifications') {
                            historyWrites++;
                            if (failNextHistory !== null) {
                                const err = new Error('injected refusal');
                                err.name = failNextHistory;
                                failNextHistory = null;
                                throw err;
                            }
                        }
                        qStore[k] = String(v);
                    }
                },
                setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { }
            };
            c['window'] = c;
            vm.createContext(c);
            vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress/modules/notifications.js'), 'utf8'), c);
            return c['LMNotifications'] as {
                record(t: string, m: string): void; items(): Array<{ id: number; text: string }>; unread(): number;
                setMuted(ch: string, on: boolean): void; _core: { saveNow(): void };
            };
        };
        const qa = mkQTab();
        for (let i = 0; i < 6; i++) { qa.record('info', 'old' + i); qa._core.saveNow(); }
        failNextHistory = 'SecurityError';
        qa.record('info', 'new');
        qa._core.saveNow();
        const afterSecErr = mkQTab().items().map((x) => x.text).join(',');
        qa._core.saveNow();
        const afterRetry = mkQTab();
        const afterRetryOk = afterRetry.items().map((x) => x.text).join(',') === 'old0,old1,old2,old3,old4,old5,new' && afterRetry.unread() === 7;
        const writesBeforeMute = historyWrites;
        afterRetry.setMuted('chat', true);
        afterRetry._core.saveNow();
        const q02SkippedUnchanged = historyWrites === writesBeforeMute;

        delete qStore['lmNotifications']; delete qStore['lmNotificationPrefs'];
        const qb = mkQTab();
        for (let i = 0; i < 6; i++) { qb.record('info', 'old' + i); qb._core.saveNow(); }
        failNextHistory = 'QuotaExceededError';
        qb.record('info', 'new');
        qb._core.saveNow();
        const afterQuota = mkQTab().items().map((x) => x.text).join(',');
        check('#179 A06-Q01 / Q02: non-quota refusal preserves history, retry keeps all, quota truncates half, mute skips redundant write',
            afterSecErr === 'old0,old1,old2,old3,old4,old5' && afterRetryOk && q02SkippedUnchanged && afterQuota === 'old3,old4,old5,new',
            JSON.stringify({ afterSecErr, afterRetryOk, q02SkippedUnchanged, afterQuota }));

        /* #179 A08-C3: multi-tab PREFS_KEY delta merge + blocked prefs read refusal */
        delete qStore['lmNotifications']; delete qStore['lmNotificationPrefs'];
        let throwNextPrefsRead = false;
        const mkPrefTab = () => {
            const c: Record<string, unknown> = {
                console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Object, Array, Number, String,
                defaultmapsettings: { notificationCentre: true }, lmUtil: testHelpers.realLmUtil(() => c['localStorage']),
                _lmVol01: () => 1, setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { },
                localStorage: {
                    getItem: (k: string) => {
                        if (k === 'lmNotificationPrefs' && throwNextPrefsRead) {
                            throwNextPrefsRead = false;
                            const err = new Error('prefs read blocked');
                            err.name = 'SecurityError';
                            throw err;
                        }
                        return Object.prototype.hasOwnProperty.call(qStore, k) ? qStore[k] : null;
                    },
                    setItem: (k: string, v: string) => { qStore[k] = String(v); }
                }
            };
            c['window'] = c;
            vm.createContext(c);
            vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress/modules/notifications.js'), 'utf8'), c);
            return c['LMNotifications'] as {
                record(t: string, m: string): void; markAllRead(): void; unread(): number;
                setMuted(ch: string, on: boolean): void; isMuted(ch: string): boolean; _core: { saveNow(): void };
            };
        };
        const tab1 = mkPrefTab();
        const tab2 = mkPrefTab();
        tab1.record('info', 'n1'); tab1._core.saveNow();
        tab1.setMuted('chat', true);
        tab2.setMuted('party', true);
        const tab3Check = mkPrefTab();
        const bothMutesPreserved = tab3Check.isMuted('chat') && tab3Check.isMuted('party');
        tab1.markAllRead();
        tab2.record('info', 'n2'); tab2._core.saveNow();
        const readPreservedOnTab2Save = mkPrefTab().unread() === 1 && tab2.isMuted('chat') && tab2.isMuted('party');
        throwNextPrefsRead = true;
        tab1.setMuted('settings', true);
        const blockedReadKeptDisk = mkPrefTab().isMuted('chat') && mkPrefTab().isMuted('party') && !mkPrefTab().isMuted('settings');
        tab1._core.saveNow();
        const retryAppliesPendingMute = mkPrefTab().isMuted('settings') && mkPrefTab().isMuted('chat') && mkPrefTab().isMuted('party');
        check('#179 A08-C3: multi-tab PREFS_KEY delta merge preserves mutes & readId and refuses overwrite when prefs read fails',
            bothMutesPreserved && readPreservedOnTab2Save && blockedReadKeptDisk && retryAppliesPendingMute,
            JSON.stringify({ bothMutesPreserved, readPreservedOnTab2Save, blockedReadKeptDisk, retryAppliesPendingMute }));
    }
}

/* 13. #146 group D: the troll effect's sound (modules/ui/effects.js, LM-B79) and the HUD threat arrows
 * (modules/hudhelpers.js: another connection's arrow, LM-B73; an enemy that only shares your nick, LM-B74) */
{
    const silent = { log() { }, warn() { }, error() { } };
    /* LM-B79: the effect twice; the first sound is stopped, an ended event of it changes nothing */
    {
        const audios: Array<{ src: string; paused: boolean; ended: Array<() => void>; pause(): void; play(): Promise<void>; addEventListener(t: string, f: () => void): void }> = [];
        class Audio {
            src: string; paused = true; ended: Array<() => void> = [];
            constructor(src: string) { this.src = src; audios.push(this); }
            pause() { this.paused = true; }
            play() { this.paused = false; return Promise.resolve(); }
            addEventListener(t: string, f: () => void) { if (t === 'ended') this.ended.push(f); }
        }
        /* #266 FX-RENDER-28: the effect's own layer (classes); the theme's inline backgrounds are never written */
        const mkEl = (img: string) => {
            const cls = new Set<string>();
            return { style: { backgroundImage: img, opacity: '0.5' }, cls, classList: { add: (c: string) => { cls.add(c); }, remove: (c: string) => { cls.delete(c); } } };
        };
        const els: Record<string, ReturnType<typeof mkEl>> = { '#canvas': mkEl('url("theme-canvas")'), '#leaderboard-hud': mkEl('url("theme-lb")'), '#minimap-hud': mkEl('url("theme-mm")') };
        const timers: Array<{ id: number; fn: () => void; at: number }> = [];
        let tid = 0;
        const styles: string[] = [];
        const doc = {
            querySelector: (s: string) => els[s] || null, getElementById: (id: string) => (styles.includes(id) ? {} : null),
            createElement: () => ({ id: '', textContent: '' }), head: { appendChild: (n: { id: string }) => { styles.push(n.id); } }
        };
        const jq = (): unknown => { const o = { css: () => o }; return o; };
        const ctx: Record<string, unknown> = { console: silent, Audio, $: jq, setTimeout: (fn: () => void, at: number) => { timers.push({ id: ++tid, fn, at }); return tid; },
            clearTimeout: (id: number) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); }, document: doc };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'ui', 'effects.js'), 'utf8'), ctx);
        const troll = (ctx['LM'] as { ui: { setTrolling(): void } }).ui.setTrolling;
        troll();
        troll();
        const playing = audios.filter((a) => !a.paused).length;
        audios[0].ended.forEach((f) => f());
        troll();
        check('troll effect LM-B79: a repeated effect stops the sound of the one before (' + playing + ' playing of ' + audios.length + '); one sound at a time after an old ended event',
            audios.length === 3 && playing === 1 && audios[0].paused && audios[1].paused && !audios[2].paused, audios.map((a) => a.paused).join());
        const during = [...els['#canvas']!.cls].join() + '|' + [...els['#minimap-hud']!.cls].join();
        els['#leaderboard-hud']!.style.backgroundImage = 'url("theme-lb-new")'; /* the theme changes it meanwhile */
        for (const t of timers.slice().sort((a, b) => a.at - b.at)) t.fn();
        const after = Object.values(els).map((e) => e.cls.size).join();
        check('troll effect #266 FX-RENDER-28: shown by its own layer (classes) and taken away at its end; the theme backgrounds are never written (a theme change meanwhile stays)',
            during === 'lm-troll-a|lm-troll-a' && after === '0,0,0' && styles.length === 1 &&
            els['#canvas']!.style.backgroundImage === 'url("theme-canvas")' && els['#canvas']!.style.opacity === '0.5' &&
            els['#leaderboard-hud']!.style.backgroundImage === 'url("theme-lb-new")' && els['#minimap-hud']!.style.backgroundImage === 'url("theme-mm")',
            during + ' / ' + after + ' / ' + els['#canvas']!.style.backgroundImage);
    }
    /* LM-B73 / LM-B74: the real frame() with the threat arrows on */
    {
        let t = 1000;
        const labels: string[] = [];
        const arrowX: number[] = [];
        const edgeCtx = new Proxy({ fillText: (s: string) => { labels.push(s); }, translate: (x: number) => { arrowX.push(x); } } as Record<string, unknown>, {
            get: (o, k) => (k in o ? o[k as string] : () => { }), set: () => true
        });
        const ctx: Record<string, unknown> = {
            console: silent, Math, Number, Object, performance: { now: () => t }, innerWidth: 500, innerHeight: 500, devicePixelRatio: 1,
            legendmod5: { hudEdgeThreats: true }
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8'), ctx);
        ctx['document'] = { createElement: () => ({ style: {}, width: 0, height: 0, getContext: () => edgeCtx }) };
        const hh = ctx['LMHudHelpers'] as { frame(r: unknown, c: unknown, lm: unknown): void };
        const render = { canvas: { parentNode: { appendChild() { } } }, canvasWidth: 500, canvasHeight: 500, dpr: 1, camX: 0, camY: 0, scale: 1 };
        const own = { id: 1, x: 0, y: 0, size: 100, nick: 'mine', isPlayerCell: true };
        const enemy = (nick: string) => ({ id: 2, x: 1000, y: 0, size: 200, targetSize: 200, nick });
        const conn = { _connectSeq: 1, socket: { id: 1 }, playerCells: [own], playerCellsMulti: [], cells: [own, enemy('enemy')] as unknown[] };
        const draw = (): string => { labels.length = 0; hh.frame(render, null, conn); return labels.join(); };
        const seenA = draw();
        /* a new connection with mass and no enemy yet: the old connection's arrow is not drawn */
        t = 1200;
        conn._connectSeq = 2;
        conn.socket = { id: 2 };
        conn.cells = [own];
        const afterSwitch = draw();
        /* an enemy that only shares your nick (far from your cell) is a threat; a copy of your own cell is not */
        t = 1400;
        conn.cells = [own, enemy('mine')];
        const sameNick = draw();
        /* P2's cell (off the screen) and another socket's copy of it, not marked as yours */
        t = 1600;
        conn._connectSeq = 3;
        const p2 = { id: 8, x: 1000, y: 0, size: 200, nick: 'mine2', isPlayerCellMulti: true, spectator: 2 };
        (conn as { playerCellsMulti: unknown[] }).playerCellsMulti = [p2];
        conn.cells = [own, p2, { id: 9, x: 1001, y: 0, size: 200, targetSize: 200, nick: 'mine2' }];
        const copy = draw();
        check('threat arrows LM-B73 / LM-B74: the arrow of the connection before is not drawn on the new one (' + seenA + ' -> "' + afterSwitch + '"); an enemy sharing your nick is one (' +
            sameNick + '); a copy of your own cell is not ("' + copy + '")',
            seenA === '4.00x' && afterSwitch === '' && sameNick === '4.00x' && copy === '');
        /* #146 RA-09-02: a distinct-ID enemy on the SAME authoritative connection inside your radius
         * and/or larger mass must not be suppressed by ownCopy even when sharing your nick */
        t = 1800;
        const conn2 = {
            _connectSeq: 4, socket: { id: 4 }, vnr: 0, _lmCoordRev: 1,
            translateX: (x: number) => -x, translateY: (y: number) => -y,
            playerCells: [own], playerCellsMulti: [] as unknown[],
            cells: [own, { id: 2, x: 50, y: 0, size: 200, targetSize: 200, nick: 'mine' }] as unknown[]
        };
        const renderZoom = { ...render, scale: 6 };
        labels.length = 0; hh.frame(renderZoom, null, conn2);
        check('#146 RA-09-02: distinct same-source enemy within own radius & same nick is tracked as threat, not ownCopy',
            labels.join() === '4.00x', labels.join());
        /* #146 RA-09-01: Rotate Map X-flip reprojects cached last-seen threat via translateX (no stale
         * wrong-side arrow within the fade/rescan window); without translate fn, frame change clears slot */
        t = 2000;
        conn2.cells = [own, enemy('far-threat')];
        t = 2200; arrowX.length = 0; hh.frame(render, null, conn2);
        const beforeFlipX = arrowX[0]!;
        /* Enemy disappears from active cells; Rotate Map flips X (vnr 0 -> 1, _lmCoordRev 1 -> 2) */
        conn2.cells = [own];
        conn2.vnr = 1;
        conn2._lmCoordRev = 2;
        t = 2300; arrowX.length = 0; hh.frame(render, null, conn2);
        const afterFlipX = arrowX[0]!;
        /* Frame change without translateX clears cached threat instead of keeping wrong coordinates */
        delete (conn2 as { translateX?: unknown }).translateX;
        conn2.vnr = 2;
        conn2._lmCoordRev = 3;
        t = 2400; labels.length = 0; hh.frame(render, null, conn2);
        check('#146 RA-09-01: Rotate Map reprojects cached threat to opposite edge (x: ' + beforeFlipX + ' -> ' + afterFlipX + ') and clears when unconvertible',
            beforeFlipX > 400 && afterFlipX < 100 && labels.length === 0,
            JSON.stringify({ beforeFlipX, afterFlipX, cleared: labels }));
        /* Detached or reparented edge canvas re-attaches; null 2D context skips drawing without throwing */
        const parentB = { children: [] as unknown[], appendChild(el: unknown) { this.children.push(el); (el as { parentNode: unknown; isConnected: boolean }).parentNode = this; (el as { isConnected: boolean }).isConnected = true; } };
        let fakeCv: { style: Record<string, string>; width: number; height: number; parentNode: unknown; isConnected: boolean; getContext: () => unknown } | null = null;
        const docRe = {
            readyState: 'complete',
            addEventListener() { },
            getElementById: () => null,
            createElement: () => {
                fakeCv = { style: {}, width: 0, height: 0, parentNode: null, isConnected: false, getContext: () => edgeCtx };
                return fakeCv;
            }
        };
        const ctxNull: Record<string, unknown> = {
            console: silent, Math, Number, Object, performance: { now: () => t }, innerWidth: 500, innerHeight: 500, devicePixelRatio: 1,
            legendmod5: { hudEdgeThreats: true },
            document: { readyState: 'complete', addEventListener() { }, getElementById: () => null, createElement: () => ({ style: {}, width: 0, height: 0, getContext: () => null }) }
        };
        ctxNull['window'] = ctxNull;
        vm.createContext(ctxNull);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8'), ctxNull);
        let nullCtxNoThrow = true;
        try { (ctxNull['LMHudHelpers'] as { frame(r: unknown, c: unknown, lm: unknown): void }).frame({ canvas: { parentNode: parentB }, canvasWidth: 500, canvasHeight: 500, dpr: 1, camX: 0, camY: 0, scale: 1 }, null, conn); } catch (_e) { nullCtxNoThrow = false; }
        /* New hudhelpers context using fakeCv: initial attach -> detach -> reparent */
        const ctxRe: Record<string, unknown> = {
            console: silent, Math, Number, Object, performance: { now: () => t }, innerWidth: 500, innerHeight: 500, devicePixelRatio: 1,
            legendmod5: { hudEdgeThreats: true }, document: docRe
        };
        ctxRe['window'] = ctxRe;
        vm.createContext(ctxRe);
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8'), ctxRe);
        const parentA = { children: [] as unknown[], appendChild(el: unknown) { this.children.push(el); (el as { parentNode: unknown; isConnected: boolean }).parentNode = this; (el as { isConnected: boolean }).isConnected = true; } };
        const rA = { canvas: { parentNode: parentA }, canvasWidth: 500, canvasHeight: 500, dpr: 1, camX: 0, camY: 0, scale: 1 };
        const rB = { canvas: { parentNode: parentB }, canvasWidth: 500, canvasHeight: 500, dpr: 1, camX: 0, camY: 0, scale: 1 };
        (ctxRe['LMHudHelpers'] as { frame(r: unknown, c: unknown, lm: unknown): void }).frame(rA, null, conn);
        const attachedA = !!(fakeCv && (fakeCv as { parentNode: unknown }).parentNode === parentA);
        (fakeCv as { isConnected: boolean } | null)!.isConnected = false;
        (ctxRe['LMHudHelpers'] as { frame(r: unknown, c: unknown, lm: unknown): void }).frame(rB, null, conn);
        const reparentedB = !!(fakeCv && (fakeCv as { parentNode: unknown }).parentNode === parentB && (fakeCv as { isConnected: boolean }).isConnected === true);
        check('hudhelpers ensureEdgeCanvas re-attaches detached/reparented canvas and handles null 2D context',
            nullCtxNoThrow && attachedA && reparentedB, JSON.stringify({ nullCtxNoThrow, attachedA, reparentedB }));
    }
}

/* #266 FX-UI-32: the real hudhelpers.js precision zoom is a transient camera multiplier: the player's zoom is not
 * changed by the hold, so a Reset zoom (1) or a wheel zoom while held stays on release (it came back divided: 0.4) */
{
    const conn: Record<string, unknown> = { zoomValue: 2, socket: {} };
    const zCtx: Record<string, unknown> = { console, document: { addEventListener() { }, getElementById: () => null, querySelector: () => null, head: { appendChild() { } }, body: { appendChild() { } },
        createElement: () => ({ style: {}, setAttribute() { }, appendChild() { }, addEventListener() { }, classList: { add() { }, remove() { }, toggle() { } } }) }, performance: { now: () => 0 }, setTimeout: () => 0, clearTimeout() { }, addEventListener() { }, legendmod: conn };
    zCtx['window'] = zCtx;
    vm.createContext(zCtx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8'), zCtx, { filename: 'hudhelpers.js' });
    const pz = (zCtx['LMHudHelpers'] as { precisionZoom(d: boolean): void }).precisionZoom;
    pz(true);
    const held = { zoom: conn['zoomValue'], mul: conn['_lmZoomMul'] };
    conn['zoomValue'] = 1;                                   /* Reset zoom while held */
    pz(false);
    check('#266 FX-UI-32: precision zoom held is a camera multiplier (2.5x, the zoom stays 2); a Reset zoom while held stays 1 on release',
        held.zoom === 2 && held.mul === 2.5 && conn['zoomValue'] === 1 && conn['_lmZoomMul'] === 1, JSON.stringify({ held, after: conn['zoomValue'], mul: conn['_lmZoomMul'] }));
}

/* #146 B65: the real hudhelpers.js PiP: an exit that settles after a newer PiP opened leaves that
 * newer stream, its video and the button alone */
let pipRun: Promise<void> = Promise.resolve();
{
    const flush = () => new Promise<void>((r) => setImmediate(r));
    type Trk = { stopped: number; stop(): void };
    type PipVid = { muted: boolean; playsInline: boolean; srcObject: unknown; paused: number; play(): Promise<void>; pause(): void;
        requestPictureInPicture(): Promise<void>; addEventListener(): void; tracks: Trk[] };
    const vids: PipVid[] = [];
    let btnOn = false;
    let resolveExit: () => void = () => { };
    const btn = { classList: { toggle(_c: string, on: boolean) { btnOn = on; } } };
    const doc: Record<string, unknown> = {
        pictureInPictureEnabled: true,
        pictureInPictureElement: null,
        exitPictureInPicture: () => new Promise<void>((r) => { resolveExit = r; }),
        getElementById: (id: string) => id === 'canvas' ? cv : id === 'lm-pip-btn' ? btn : null,
        createElement: (t: string) => {
            if (t !== 'video') return { style: {}, setAttribute() { }, addEventListener() { }, appendChild() { } };
            const v: PipVid = {
                muted: false, playsInline: false, srcObject: null, paused: 0, tracks: [],
                play: () => Promise.resolve(), pause() { v.paused++; },
                requestPictureInPicture: () => Promise.resolve(), addEventListener() { }
            };
            vids.push(v);
            return v;
        },
        head: { appendChild() { } },
        addEventListener() { }
    };
    const cv = {
        captureStream: () => {
            const tr: Trk = { stopped: 0, stop() { tr.stopped++; } };
            const s = { tr, getTracks: () => [tr] };
            return s;
        }
    };
    const hCtx: Record<string, unknown> = { console, document: doc, performance: { now: () => 0 }, setTimeout: () => 0, clearTimeout() { }, addEventListener() { } };
    hCtx['window'] = hCtx;
    vm.createContext(hCtx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8'), hCtx, { filename: 'hudhelpers.js' });
    const toggle = (hCtx['LMHudHelpers'] as { togglePiP(): void }).togglePiP;
    const run = async () => {
        toggle(); await flush();                                 /* A opens */
        const vA = vids[0];
        doc['pictureInPictureElement'] = vA;
        toggle();                                                /* exit A asked, not settled yet */
        doc['pictureInPictureElement'] = null;
        toggle(); await flush(); await flush();                  /* B opens meanwhile */
        const vB = vids[1];
        const bTrack = (vB.srcObject as { tr: Trk }).tr;
        resolveExit(); await flush(); await flush();             /* A's exit settles late */
        check('#146 B65: a late PiP exit keeps the newer stream (its track running, srcObject set, the button on)',
            !!vB && bTrack.stopped === 0 && vB.srcObject !== null && btnOn === true,
            JSON.stringify({ stopped: bTrack.stopped, src: vB.srcObject !== null, btnOn }));
        /* #146 RA-15-04: rejected exitPictureInPicture while B still owns document.pictureInPictureElement
         * must keep B's active stream and button state alive so the user can retry */
        let rejectExit: (e: unknown) => void = () => { };
        doc['pictureInPictureElement'] = vB;
        doc['exitPictureInPicture'] = () => new Promise<void>((_res, rej) => { rejectExit = rej; });
        toggle();
        rejectExit(new Error('exit refused')); await flush(); await flush();
        check('#146 RA-15-04: rejected PiP exit while stream still owns PiP preserves stream, srcObject and button state',
            bTrack.stopped === 0 && vB.srcObject !== null && btnOn === true,
            JSON.stringify({ stopped: bTrack.stopped, src: vB.srcObject !== null, btnOn }));
        doc['exitPictureInPicture'] = () => Promise.resolve();
        toggle(); await flush(); await flush();
        check('#146 RA-15-04: subsequent successful PiP exit releases stream cleanly',
            bTrack.stopped === 1 && vB.srcObject === null && btnOn === false,
            JSON.stringify({ stopped: bTrack.stopped, src: vB.srcObject !== null, btnOn }));
        /* owner 2026-12-12: PiP streams the canvas the game is shown on: PixiJS's own while it is shown,
         * #canvas (not drawn under PixiJS) only without it */
        let pixiCaptured = 0, mainCaptured = 0;
        const mainCapture = (cv as { captureStream(): unknown }).captureStream;
        (cv as { captureStream(): unknown }).captureStream = () => { mainCaptured++; return mainCapture(); };
        const pixiCv = { isConnected: true, style: { display: '' }, getClientRects: () => [1],
            captureStream: () => { pixiCaptured++; const tr: Trk = { stopped: 0, stop() { tr.stopped++; } }; return { tr, getTracks: () => [tr] }; } };
        hCtx['drawRender'] = { pixiCanvas: pixiCv };
        doc['pictureInPictureElement'] = null;
        toggle(); await flush(); await flush();
        const pixiUsed = pixiCaptured === 1 && mainCaptured === 0;
        doc['pictureInPictureElement'] = vids[vids.length - 1];
        toggle(); await flush(); await flush();
        doc['pictureInPictureElement'] = null;
        pixiCv.style.display = 'none';
        toggle(); await flush(); await flush();
        const mainWhenHidden = mainCaptured === 1 && pixiCaptured === 1;
        doc['pictureInPictureElement'] = vids[vids.length - 1];
        toggle(); await flush(); await flush();
        doc['pictureInPictureElement'] = null;
        delete hCtx['drawRender'];
        (cv as { captureStream(): unknown }).captureStream = mainCapture;
        check('PiP streams the PixiJS canvas while it is shown, #canvas without it',
            pixiUsed && mainWhenHidden, JSON.stringify({ pixiCaptured, mainCaptured }));
        /* #179 A06-M01: synchronous setup failure, rejected/throwing play(), missing PiP after play, and stale continuation supersession */
        const runPipCase = async (mode: 'createThrow' | 'playThrow' | 'playReject' | 'reqVanish' | 'reqThrow' | 'reqReject') => {
            let caseBtnOn = false;
            const caseVids: PipVid[] = [];
            const caseTracks: Trk[] = [];
            const caseBtn = { classList: { toggle(_c: string, on: boolean) { caseBtnOn = on; } } };
            const caseCv = {
                captureStream: () => {
                    const tr: Trk = { stopped: 0, stop() { tr.stopped++; } };
                    caseTracks.push(tr);
                    return { tr, getTracks: () => [tr] };
                }
            };
            const caseDoc: Record<string, unknown> = {
                pictureInPictureEnabled: true,
                pictureInPictureElement: null,
                getElementById: (id: string) => id === 'canvas' ? caseCv : id === 'lm-pip-btn' ? caseBtn : null,
                createElement: (t: string) => {
                    if (t !== 'video') return { style: {}, setAttribute() { }, addEventListener() { }, appendChild() { } };
                    if (mode === 'createThrow') throw new Error('createElement refused');
                    const v: PipVid = {
                        muted: false, playsInline: false, srcObject: null, paused: 0, tracks: [],
                        play: () => {
                            if (mode === 'playThrow') throw new Error('play refused sync');
                            if (mode === 'playReject') return Promise.reject(new Error('play rejected'));
                            if (mode === 'reqVanish') {
                                return Promise.resolve().then(() => {
                                    (v as unknown as { requestPictureInPicture?: unknown }).requestPictureInPicture = undefined;
                                });
                            }
                            return Promise.resolve();
                        },
                        pause() { v.paused++; },
                        requestPictureInPicture: () => {
                            if (mode === 'reqThrow') throw new Error('pip sync refused');
                            if (mode === 'reqReject') return Promise.reject(new Error('pip rejected'));
                            return Promise.resolve();
                        },
                        addEventListener() { }
                    };
                    caseVids.push(v);
                    return v;
                },
                head: { appendChild() { } },
                addEventListener() { }
            };
            const cCtx: Record<string, unknown> = { console, document: caseDoc, performance: { now: () => 0 }, setTimeout: () => 0, clearTimeout() { }, addEventListener() { } };
            cCtx['window'] = cCtx;
            vm.createContext(cCtx);
            vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8'), cCtx, { filename: 'hudhelpers.js' });
            let escaped = false;
            try { (cCtx['LMHudHelpers'] as { togglePiP(): void }).togglePiP(); } catch (e) { escaped = true; }
            await flush(); await flush();
            return {
                escaped,
                stopped: caseTracks.length === 1 && caseTracks[0]!.stopped === 1,
                clearedVideo: caseVids.every((v) => v.srcObject === null),
                btnOff: caseBtnOn === false
            };
        };
        const pipModes: Array<'createThrow' | 'playThrow' | 'playReject' | 'reqVanish' | 'reqThrow' | 'reqReject'> = ['createThrow', 'playThrow', 'playReject', 'reqVanish', 'reqThrow', 'reqReject'];
        for (const m of pipModes) {
            const r = await runPipCase(m);
            check('#179 A06-M01 PiP cleanup (' + m + '): stops captured track cleanly with no leaked stream or active button',
                !r.escaped && r.stopped && r.clearedVideo && r.btnOff,
                JSON.stringify({ m, ...r }));
        }
        /* Stale play() continuation settling after superseding PiP B opens */
        {
            let resolveSlowPlay: () => void = () => { };
            let callN = 0;
            const sBtnState = { on: false };
            const sVids: PipVid[] = [];
            const sTracks: Trk[] = [];
            const sBtn = { classList: { toggle(_c: string, on: boolean) { sBtnState.on = on; } } };
            const sCv = {
                captureStream: () => {
                    const tr: Trk = { stopped: 0, stop() { tr.stopped++; } };
                    sTracks.push(tr);
                    return { tr, getTracks: () => [tr] };
                }
            };
            const sDoc: Record<string, unknown> = {
                pictureInPictureEnabled: true,
                pictureInPictureElement: null,
                getElementById: (id: string) => id === 'canvas' ? sCv : id === 'lm-pip-btn' ? sBtn : null,
                createElement: (t: string) => {
                    if (t !== 'video') return { style: {}, setAttribute() { }, addEventListener() { }, appendChild() { } };
                    const idx = callN++;
                    const v: PipVid = {
                        muted: false, playsInline: false, srcObject: null, paused: 0, tracks: [],
                        play: () => idx === 0 ? new Promise<void>((res) => { resolveSlowPlay = res; }) : Promise.resolve(),
                        pause() { v.paused++; },
                        requestPictureInPicture: () => Promise.resolve(),
                        addEventListener() { }
                    };
                    sVids.push(v);
                    return v;
                },
                head: { appendChild() { } },
                addEventListener() { }
            };
            const sCtx: Record<string, unknown> = { console, document: sDoc, performance: { now: () => 0 }, setTimeout: () => 0, clearTimeout() { }, addEventListener() { } };
            sCtx['window'] = sCtx;
            vm.createContext(sCtx);
            vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8'), sCtx, { filename: 'hudhelpers.js' });
            const stog = (sCtx['LMHudHelpers'] as { togglePiP(): void }).togglePiP;
            stog();
            stog();
            await flush(); await flush();
            resolveSlowPlay();
            await flush(); await flush();
            check('#179 A06-M01 stale play continuation after superseding PiP keeps B alive and stops A exactly once',
                sTracks.length === 2 && sTracks[0]!.stopped === 1 && sTracks[1]!.stopped === 0 && sVids[1]!.srcObject !== null && sBtnState.on === true,
                JSON.stringify({ t0: sTracks[0]?.stopped, t1: sTracks[1]?.stopped, bSrc: sVids[1]?.srcObject !== null, sBtnOn: sBtnState.on }));
        }
        /* #179 A06-H02: Personal Best aura timer cannot clear a replacement pulse */
        {
            const mkClsEl = () => {
                const set = new Set<string>();
                return { set, classList: { add: (c: string) => set.add(c), remove: (c: string) => set.delete(c), toggle: (c: string, on?: boolean) => (on === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (on ? set.add(c) : set.delete(c))) } };
            };
            const lbEl = mkClsEl(), stEl = mkClsEl();
            const pbTimers: Array<() => void> = [];
            const listeners: Record<string, Array<(d?: unknown) => void>> = {};
            const aCtx: Record<string, unknown> = {
                console,
                document: { getElementById: (id: string) => id === 'leaderboard-hud' ? lbEl : id === 'stats-hud' ? stEl : null, head: null, addEventListener() { } },
                performance: { now: () => 0 },
                LMEvents: { on: (ev: string, fn: (d?: unknown) => void) => { (listeners[ev] = listeners[ev] || []).push(fn); } },
                setTimeout: (fn: () => void) => { pbTimers.push(fn); return pbTimers.length; },
                clearTimeout() { },
                addEventListener() { }
            };
            aCtx['window'] = aCtx;
            vm.createContext(aCtx);
            vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'hudhelpers.js'), 'utf8'), aCtx, { filename: 'hudhelpers.js' });
            listeners['personalBest']!.forEach((fn) => fn());
            listeners['personalBest']!.forEach((fn) => fn());
            const onBothInitially = lbEl.set.has('lm-pb-aura') && stEl.set.has('lm-pb-aura') && pbTimers.length === 2;
            pbTimers[0]!(); /* invoke captured stale timer 1 despite clearTimeout no-op */
            const keptAfterStale = lbEl.set.has('lm-pb-aura') && stEl.set.has('lm-pb-aura');
            pbTimers[1]!(); /* invoke current timer 2 */
            const clearedAfterCurrent = !lbEl.set.has('lm-pb-aura') && !stEl.set.has('lm-pb-aura');
            check('#179 A06-H02: stale Personal Best aura timer leaves replacement pulse intact until current timer fires',
                onBothInitially && keptAfterStale && clearedAfterCurrent,
                JSON.stringify({ onBothInitially, keptAfterStale, clearedAfterCurrent }));
        }
    };
    pipRun = run().catch((e) => check('#146 B65: PiP run', false, String(e)));
}

/* #146 LM-MED-AUDIO-READ: the real setSound; a downloaded sound whose FileReader read fails (result
 * null) plays from its address and caches nothing; a successful read still caches the data: URL */
let audioReadRun: Promise<void> = Promise.resolve();
{
    const flush = () => new Promise<void>((r) => setImmediate(r));
    type Rd = { result: string | null; onloadend: (() => void) | null; readAsDataURL(b: unknown): void };
    const readers: Rd[] = [];
    const e = createAudioEnv({ profile: 'classic' });
    const puts: string[] = [];
    e.ctx['FileReader'] = function (this: Rd) { this.result = null; this.onloadend = null; this.readAsDataURL = () => { }; readers.push(this); };
    e.ctx['LMSkinStorage'] = { getAudio(_u: string, cb: (v: string | null) => void) { cb(null); }, putAudio(u: string) { puts.push(u); } };
    const run = async () => {
        const bad = (e.app['setSound'] as (u: string) => MockAudioEl)('https://www.legendmod.ml/bad.mp3');
        e.fetchQueue[0]!.resolve({ type: 'audio/mpeg' }); await flush();
        readers[0]!.onloadend!();                                /* read error/abort: result stays null */
        const good = (e.app['setSound'] as (u: string) => MockAudioEl)('https://www.legendmod.ml/good.mp3');
        e.fetchQueue[1]!.resolve({ type: 'audio/mpeg' }); await flush();
        readers[1]!.result = 'data:audio/mpeg;base64,QQ=='; readers[1]!.onloadend!();
        check('#146 LM-MED-AUDIO-READ: a failed sound read falls back to the address without caching; a good read caches its data: URL',
            bad.src === 'https://www.legendmod.ml/bad.mp3' && good.src === 'data:audio/mpeg;base64,QQ==' && puts.join(',') === 'https://www.legendmod.ml/good.mp3',
            JSON.stringify({ bad: bad.src, good: good.src, puts }));
    };
    audioReadRun = run().catch((err) => check('#146 LM-MED-AUDIO-READ run', false, String(err)));
}

void sourcePaths;
/* #144 observation-time & connection-generation staleness guards */
{
    const e = createAudioEnv({ profile: 'spatial', pack: 'competitive' });
    (e.defaults as Record<string, unknown>)['virusFeedSound'] = true;
    const msgEl = (e.app['messageSound'] as unknown as MockAudioEl) || new e.MockAudio();
    msgEl.src = 'https://www.legendmod.ml/msg.mp3';
    const stFn = e.app['_lmAudioState'] as () => { epoch: number };
    const cueFn = e.app['_lmPlayAudioCue'] as (c: string, x?: number, y?: number, o?: Record<string, unknown>) => boolean;
    const vfFn = e.app['playVirusFeedSound'] as (x?: number, y?: number, cid?: number, o?: Record<string, unknown>) => void;
    const ep1 = stFn().epoch;
    const oscBefore = e.nodes.filter((n) => n.kind === 'osc').length;
    const staleAgeCue = cueFn.call(e.app, 'kill', 100, 100, { obsAt: Date.now() - 5000, epoch: ep1 });
    (e.app['playSound'] as (a: unknown, x?: number, y?: number, o?: Record<string, unknown>) => void)(msgEl, 100, 100, { obsAt: Date.now() - 5000, epoch: ep1 });
    const playCountAfterStale = msgEl.playCalls;
    (e.app['_lmResetAudioSession'] as () => void)();
    const ep2 = stFn().epoch;
    const staleEpochCue = cueFn.call(e.app, 'kill', 100, 100, { obsAt: Date.now(), epoch: ep1 });
    vfFn.call(e.app, 100, 100, 777, { obsAt: Date.now(), epoch: ep1 });
    const freshCue = cueFn.call(e.app, 'kill', 100, 100, { obsAt: Date.now(), epoch: ep2 });
    const oscAfterFresh = e.nodes.filter((n) => n.kind === 'osc').length;
    check('#144 staleness guards: drops old obsAt events and mismatched epoch events while accepting fresh current-epoch cues',
        ep2 > ep1 && !staleAgeCue && playCountAfterStale === 0 && !staleEpochCue && oscAfterFresh === oscBefore + 1 && freshCue,
        JSON.stringify({ ep1, ep2, staleAgeCue, playCountAfterStale, staleEpochCue, freshCue, oscBefore, oscAfterFresh }));
}

/* #144 Dying Light pack tied to Dying Light theme without overriding explicit player pack choice */
{
    const e = createAudioEnv({ profile: 'spatial', pack: 'classic' });
    const packFn = e.app['_lmAudioPack'] as () => string;
    const def = e.defaults as Record<string, unknown>;
    const pBefore = packFn.call(e.app);
    def['dyingLight'] = true;
    e.ctx['_lmDl'] = true;
    const pWhileDl = packFn.call(e.app);
    def['audioPack'] = 'retro';
    const pExplicit = packFn.call(e.app);
    def['audioPack'] = 'classic';
    def['dyingLight'] = false;
    e.ctx['_lmDl'] = false;
    const pAfterOff = packFn.call(e.app);
    /* With LMDyingLightDirector present, explicit user switch back to classic is respected even while theme is active */
    e.ctx['LMDyingLightDirector'] = {};
    def['dyingLight'] = true;
    e.ctx['_lmDl'] = true;
    def['audioPack'] = 'classic';
    const pUserClassic = packFn.call(e.app);
    check('#144 Dying Light theme tie-in: selects dyinglight pack while theme active if on classic, preserves explicit user pack (including explicit classic under director), restores classic when off',
        pBefore === 'classic' && pWhileDl === 'dyinglight' && pExplicit === 'retro' && pAfterOff === 'classic' && pUserClassic === 'classic',
        JSON.stringify({ pBefore, pWhileDl, pExplicit, pAfterOff, pUserClassic }));
}

/* A19. Secondary Multibox players (P2-P6) emit split, merge and mass-milestone cues */
{
    let clockNow = 20000;
    const uCues: Array<{ cue: string; wx?: number | undefined; wy?: number | undefined; dedupKey?: unknown }> = [];
    const uCtx: Record<string, unknown> = {
        console, Math, Number, Object, Array, String, Infinity, isFinite,
        Date: { now: () => clockNow },
        legendmod: { play: false, playerCells: [], playerCellsMulti: [], gameMode: ':ffa', selectBiggestCell: false },
        ogario: null,
        multiboxPlayerEnabled: 0,
        _lmReplayQuiet: false,
        defaultmapsettings: { splitMergeSound: true, massMilestoneSound: true, x16Sound: false, non16Sound: false },
        LMEvents: { _has: () => false, emit() { } },
        application: {
            _lmAudioState: () => ({ epoch: 1 }),
            _lmPlayAudioCue(cue: string, wx?: number, wy?: number, o?: { dedupKey?: unknown }) {
                uCues.push({ cue, wx, wy, dedupKey: o && o.dedupKey });
                return true;
            }
        },
        Spect: { prototype: {} },
        lmPieceSound() { },
        lmApplyMassThresholds() { },
        _lmMergeDescriptors(target: Record<string, unknown>, src: Record<string, unknown>) {
            Object.defineProperties(target, Object.getOwnPropertyDescriptors(src));
        }
    };
    uCtx['ogario'] = uCtx['legendmod'];
    uCtx['window'] = uCtx;
    vm.createContext(uCtx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'world', 'player-metrics.js'), 'utf8'), uCtx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'spect', 'unit-own.js'), 'utf8'), uCtx);
    const UnitProto = (uCtx['Spect'] as { prototype: Record<string, unknown> }).prototype;
    const u2 = Object.assign(Object.create(UnitProto) as Record<string, unknown>, {
        player: true, number: 2, slotId: 2, active: true, _lmLife: 1,
        playerSize: 0, playerMass: 0, playerScore: 0, playerMinMass: 0, playerMaxMass: 0, playerSplitCells: 0,
        _lmOwn: [{ x: 400, y: -300, size: 50, targetSize: 50 }],
        transformReady: () => true
    });
    (u2['calculatePlayerMassAndPosition'] as () => void)();
    clockNow += 300;
    (u2._lmOwn as unknown[]).push({ x: 420, y: -280, size: 50, targetSize: 50 });
    (u2['calculatePlayerMassAndPosition'] as () => void)();
    clockNow += 120;
    (u2._lmOwn as unknown[]).length = 1;
    u2['_lmEvMergeN'] = 1;
    (u2['calculatePlayerMassAndPosition'] as () => void)();
    clockNow += 1500;
    (u2._lmOwn as Array<{ targetSize: number; size: number }>)[0]!.targetSize = 350;
    (u2._lmOwn as Array<{ targetSize: number; size: number }>)[0]!.size = 350;
    (u2['calculatePlayerMassAndPosition'] as () => void)();

    /* Uncalibrated unit emits nothing */
    const u3 = Object.assign(Object.create(UnitProto) as Record<string, unknown>, {
        player: true, number: 3, slotId: 3, active: true, _lmLife: 1,
        playerSize: 0, playerMass: 0, playerScore: 0, playerMinMass: 0, playerMaxMass: 0, playerSplitCells: 0,
        _lmOwn: [{ x: 100, y: 100, size: 400, targetSize: 400 }],
        transformReady: () => false
    });
    (u3['calculatePlayerMassAndPosition'] as () => void)();
    const u2Keys = uCues.map((c) => c.cue + ':' + String(c.dedupKey)).join(',');
    check('A19: secondary Multibox unit (P2) emits split/merge/milestone cues with scoped dedupKey & coordinates; uncalibrated unit stays quiet',
        u2Keys === 'split:u2:split,merge:u2:merge,milestone:u2:milestone' && uCues[0]!.wx === 410 && uCues[0]!.wy === -290,
        u2Keys);
}

/* A20. Partial Web Audio graph construction: registers source immediately & recovers downstream failure without re-creating source or leaving silent */
{
    const e = createAudioEnv({ profile: 'spatial', pack: 'classic' });
    const ensure = e.app['_lmEnsureAudioCtx'] as (u: boolean) => Record<string, unknown>;
    const realCtx = ensure.call(e.app, true);
    const origCreateGain = realCtx['createGain'] as () => Record<string, unknown>;
    const origCreateStereo = realCtx['createStereoPanner'] as () => Record<string, unknown>;
    let failGain = true;
    let failStereo = false;
    realCtx['createGain'] = function () {
        if (failGain) throw new Error('gain fail');
        return origCreateGain.call(this);
    };
    realCtx['createStereoPanner'] = function () {
        if (failStereo) throw new Error('stereo fail');
        return origCreateStereo.call(this);
    };
    const el = new e.MockAudio();
    el.src = 'https://www.legendmod.ml/custom.mp3';
    const panFn = e.app['_lmApplyElementPan'] as (a: MockAudioEl, pan: number, wantPan: boolean, dg: number) => void;
    panFn.call(e.app, el, 0.5, true, 0.8); /* throws during createGain AFTER createMediaElementSource */
    const afterFirstFailSources = e.mediaSources.length;
    const gMap = e.app['_lmAudioGraphMap'] as unknown as WeakMap<MockAudioEl, { src?: { connected?: boolean; targets?: string[] }; gain?: { connected?: boolean; targets?: string[] }; mode?: string }>;
    const entry20 = gMap.get(el);
    const directRecovered = !!entry20 && entry20.mode === 'direct' && entry20.src!.connected === true &&
        JSON.stringify(entry20.src!.targets) === '["destination"]';

    /* If transitioning src -> gain fails during src.connect(gain), direct destination fallback is preserved */
    failGain = false;
    let failNextGainConnect = true;
    const origSrcConnect = entry20!.src! && (entry20!.src as unknown as { connect(t: unknown): unknown }).connect;
    (entry20!.src as unknown as { connect(t: { kind?: string }): unknown }).connect = function (t: { kind?: string }) {
        if (failNextGainConnect && t && t.kind === 'gain') { failNextGainConnect = false; throw new Error('connect fail'); }
        return origSrcConnect.call(this, t);
    };
    panFn.call(e.app, el, 0.5, true, 0.8);
    const connectFailFallbackOk = entry20!.mode === 'direct' && JSON.stringify(entry20!.src!.targets) === '["destination"]' && !entry20!.gain;

    failStereo = true;
    panFn.call(e.app, el, 0.5, true, 0.8); /* gain succeeds, stereo throws -> drops direct & recovers gain -> destination (bypass) */
    const afterStereoFailSources = e.mediaSources.length;
    const srcIsolatedToGain = JSON.stringify(entry20!.src!.targets) === '["gain"]';
    const bypassRecovered = !!entry20 && entry20.mode === 'bypass' && entry20.gain!.connected === true &&
        JSON.stringify(entry20.gain!.targets) === '["destination"]';

    failStereo = false;
    panFn.call(e.app, el, 0.5, true, 0.8); /* full recovery without re-calling createMediaElementSource */
    const fullOk = e.mediaSources.length === 1 && entry20!.mode === 'stereo' &&
        JSON.stringify(entry20!.src!.targets) === '["gain"]' && JSON.stringify(entry20!.gain!.targets) === '["stereo"]';
    check('A20: partial Web Audio graph registers MediaElementSource immediately, disconnects direct path on gain recovery, and keeps exact routing without orphaned elements',
        afterFirstFailSources === 1 && directRecovered && connectFailFallbackOk && afterStereoFailSources === 1 && srcIsolatedToGain && bypassRecovered && fullOk,
        JSON.stringify({ afterFirstFailSources, directRecovered, connectFailFallbackOk, srcTargets: entry20?.src?.targets, gainTargets: entry20?.gain?.targets, mode: entry20?.mode }));

    /* #243 _lmMediaSource, the one creator of an element's source node (the pan path above and Music FX's radio):
     * the same entry every time, one createMediaElementSource per element; the pan path takes that entry too */
    const mediaSrc = e.app['_lmMediaSource'] as (a: MockAudioEl) => Record<string, unknown> | null;
    const before = e.mediaSources.length;
    const radio = new e.MockAudio();
    const r1 = mediaSrc.call(e.app, radio), r2 = mediaSrc.call(e.app, radio);
    const again = mediaSrc.call(e.app, el);
    check('#243 _lmMediaSource: one source node per element (the same registered entry each time, also for an element the pan path made)',
        !!r1 && r1 === r2 && r1['ctx'] === realCtx && e.mediaSources.length === before + 1 && again === (entry20 as unknown) && gMap.get(radio) === (r1 as unknown),
        JSON.stringify({ before, after: e.mediaSources.length }));
}

/* A21. Legacy Classic menu & virusFeed oscillators bypass voice limit yet stop cleanly on _lmResetAudioSession */
{
    const e = createAudioEnv({ profile: 'classic', pack: 'classic' });
    const ensure = e.app['_lmEnsureAudioCtx'] as (u: boolean) => Record<string, unknown>;
    const realCtx = ensure.call(e.app, true);
    const origCreateOsc = realCtx['createOscillator'] as () => Record<string, unknown>;
    let forcedStops = 0;
    realCtx['createOscillator'] = function () {
        const osc = origCreateOsc.call(this);
        osc['stop'] = function (when?: number) {
            /* Keep scheduled future stop(now + dur) running; fire onended on immediate reset stop(). */
            if (when === undefined) {
                forcedStops++;
                if (typeof osc['onended'] === 'function') (osc['onended'] as () => void)();
            }
        };
        return osc;
    };
    (e.defaults as Record<string, unknown>)['menuSounds'] = true;
    (e.defaults as Record<string, unknown>)['virusFeedSound'] = true;
    (e.app['playMenuSound'] as () => void)();
    (e.app['playVirusFeedSound'] as (x: number, y: number, id: number) => void)(50, 60, 123);
    const oscs = e.nodes.filter((n) => n.kind === 'osc');
    const st = (e.app['_lmAudioState'] as () => { voices: unknown[]; unmanagedStops?: unknown[] })();
    const runningBeforeReset = oscs.length === 2 && st.voices.length === 0 && (st.unmanagedStops ? st.unmanagedStops.length === 2 : false) && oscs.every((o) => !o.disconnected);
    (e.app['_lmResetAudioSession'] as () => void)();
    const stoppedOnReset = forcedStops === 2 && oscs.every((o) => o.disconnected) && (st.unmanagedStops ? st.unmanagedStops.length === 0 : false);
    check('A21: legacy Classic bypassScheduler oscillators still bypass voice caps and are stopped/disconnected by _lmResetAudioSession',
        runningBeforeReset && stoppedOnReset,
        JSON.stringify({ runningBeforeReset, stoppedOnReset, forcedStops, oscs: oscs.length }));
}

/* #270 AUD-04: a synthesized cue whose start fails after its graph was built retires it through its one cleanup: its
 * nodes disconnected, no voice or unmanaged stop left; the next cue plays */
{
    const e = createAudioEnv({ profile: 'spatial' });
    const ensure = e.app['_lmEnsureAudioCtx'] as (u: boolean) => Record<string, unknown>;
    const realCtx = ensure.call(e.app, true);
    const origCreateOsc = realCtx['createOscillator'] as () => Record<string, unknown>;
    let failStart = true;
    realCtx['createOscillator'] = function () {
        const osc = origCreateOsc.call(this);
        osc['start'] = function () { if (failStart) throw new Error('start refused'); };
        return osc;
    };
    const cue = e.app['_lmPlayAudioCue'] as (c: string, x?: number, y?: number, o?: Record<string, unknown>) => boolean;
    const st = (e.app['_lmAudioState'] as () => { voices: unknown[]; unmanagedStops?: unknown[] })();
    const managed = cue.call(e.app, 'kill', 100, 0, { priority: 80, family: 'f1' });
    const bypass = cue.call(e.app, 'kill', 100, 0, { bypassScheduler: true });
    const left = e.nodes.filter((n) => (n.kind === 'osc' || n.kind === 'gain') && !n.disconnected).length;
    const noVoice = st.voices.length === 0 && (!st.unmanagedStops || st.unmanagedStops.length === 0);
    failStart = false;
    const next = cue.call(e.app, 'kill', 100, 0, { priority: 80, family: 'f2' });
    check('#270 AUD-04: a cue whose oscillator start throws leaves no connected node, voice or unmanaged stop (managed and bypass); the next cue plays',
        managed === false && bypass === false && left === 0 && noVoice && next === true, JSON.stringify({ managed, bypass, left, noVoice, next }));
}

/* #270 AUD-01: a mixer volume saved while a classic sound plays (settingsChange): it takes its channel's new volume;
 * every channel at 0 (Master 0) stops it at once */
{
    const e = createAudioEnv({ profile: 'classic' });
    const on: Record<string, (d: { key: string }) => void> = {};
    e.ctx['LMEvents'] = { on(ev: string, fn: (d: { key: string }) => void) { on[ev] = fn; } };
    e.app['_lmBindSwapAudio']();
    const el = new e.MockAudio();
    el.src = 'https://my.custom.example/long.mp3';
    e.app['playSound'](el);
    const ch = (e.app['_lmSoundChannel'] as (a: unknown) => string).call(e.app, el);
    const key = (e.app['_lmSoundVolKeys'] as unknown as Record<string, string>)[ch]!;
    const st = (e.app['_lmAudioState'] as () => { classicMedia: unknown[] })();
    const playing = !el.paused && st.classicMedia.indexOf(el) >= 0;
    e.defaults[key] = 0.4;
    if (on['settingsChange']) on['settingsChange']({ key });
    const followed = Math.abs(el.volume - 0.4) < 1e-9 && !el.paused;
    e.defaults['volMaster'] = 0;
    if (on['settingsChange']) on['settingsChange']({ key: 'volMaster' });
    const stopped = el.paused && st.classicMedia.indexOf(el) < 0;
    check('#270 AUD-01: a classic sound playing follows its channel volume saved meanwhile, and stops when Master goes to 0',
        playing && followed && stopped, JSON.stringify({ playing, followed, stopped, ch, vol: el.volume }));
}

/* #270 AUD-01 (rest): with another channel still audible, a pooled / spatial element and a synthesized cue playing take
 * their channel's new volume (the element keeps its distance factor; the cue's envelope is scaled from now to its end),
 * and a channel at 0 stops its voices and its cues outside the voice limits */
{
    const e = createAudioEnv({ profile: 'spatial' });
    const on: Record<string, (d: { key: string }) => void> = {};
    e.ctx['LMEvents'] = { on(ev: string, fn: (d: { key: string }) => void) { on[ev] = fn; } };
    e.app['_lmBindSwapAudio']();
    const actx = (e.app['_lmEnsureAudioCtx'] as (u: boolean) => Record<string, unknown>).call(e.app, true);
    /* the scheduled stop (now + dur) keeps the cue sounding; an immediate stop() ends it (as A21) */
    const mkOsc = actx['createOscillator'] as () => Record<string, unknown>;
    actx['createOscillator'] = function () {
        const osc = mkOsc.call(this);
        osc['stop'] = function (when?: number) { if (when === undefined && typeof osc['onended'] === 'function') (osc['onended'] as () => void)(); };
        return osc;
    };
    const st = (e.app['_lmAudioState'] as () => { voices: unknown[]; unmanagedStops?: unknown[] })();
    const save = (key: string, v: number) => { e.defaults[key] = v; if (on['settingsChange']) on['settingsChange']({ key }); };
    const el = new e.MockAudio();
    el.src = 'https://my.custom.example/fx.mp3';
    e.app['playSound'](el, 300, 0, { channel: 'gameplay', family: 'fx', priority: 80 });
    const k0 = el.volume, elVoice = st.voices.length === 1 && !el.paused;
    /* the cue's gain envelope (the last gain node made): what a re-level asks of it */
    const cue = e.app['_lmPlayAudioCue'] as (c: string, x?: number, y?: number, o?: Record<string, unknown>) => boolean;
    const cueOk = cue.call(e.app, 'kill', 0, 0, { priority: 80, family: 'cueF' });
    const gains = e.nodes.filter((n) => n.kind === 'gain');
    const g = gains[gains.length - 1]!.gain as MockParam & { cancelScheduledValues?: (t: number) => void };
    const envCalls: string[] = [];
    g.value = 0.08;
    g.cancelScheduledValues = () => { envCalls.push('cancel'); };
    g.setValueAtTime = (v: number) => { envCalls.push('set:' + v.toFixed(3)); };
    g.exponentialRampToValueAtTime = (v: number) => { envCalls.push('ramp:' + v); };
    save('volGameplay', 0.5);
    const relevelEl = Math.abs(el.volume - 0.5 * k0) < 1e-9 && !el.paused;
    const relevelCue = envCalls.join() === 'cancel,set:0.040,ramp:0.0001';
    const menuOk = cue.call(e.app, 'menu', undefined, undefined, { channel: 'notifications', family: 'menu', priority: 20, bypassScheduler: true });
    const bypassOn = !!st.unmanagedStops && st.unmanagedStops.length === 1;
    save('volGameplay', 0);
    const gameplayStopped = el.paused && st.voices.length === 0 && e.nodes.filter((n) => n.kind === 'osc' && !n.disconnected).length === 1;
    save('volNotifications', 0);
    const bypassStopped = !!st.unmanagedStops && st.unmanagedStops.length === 0;
    check('#270 AUD-01: a pooled / spatial element and a synthesized cue follow a non-zero channel change (distance factor and envelope kept); a channel at 0 stops its voices and its bypass cues',
        elVoice && relevelEl && relevelCue && bypassOn && gameplayStopped && bypassStopped,
        JSON.stringify({ cueOk, menuOk, elVoice, k0, vol: el.volume, envCalls, bypassOn, gameplayStopped, bypassStopped, voices: st.voices.length }));
}

/* #270 AUD-02: the scripts' mixer (LMNotifications.play) starts nothing at an effective volume of 0 (Master, the channel
 * or the gain) and leaves the element as it was; an audible one plays */
{
    const dms: Record<string, unknown> = { notificationCentre: false, volMaster: 0, volNotifications: 1, volGameplay: 1 };
    const c: Record<string, unknown> = {
        console, defaultmapsettings: dms, lmUtil: testHelpers.realLmUtil(() => c['localStorage']),
        _lmVol01: (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1; },
        localStorage: { getItem: () => null, setItem() { } },
        setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { }
    };
    c['window'] = c;
    vm.createContext(c);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress/modules/notifications.js'), 'utf8'), c);
    const nt = c['LMNotifications'] as { play(a: unknown, ch?: string, g?: unknown): void };
    let plays = 0;
    const a = { volume: 0.8, currentTime: 3, muted: false, paused: false, play() { plays++; return undefined; } };
    nt.play(a, 'notifications');
    dms['volMaster'] = 1;
    nt.play(a, 'gameplay', 0);
    const silent = plays === 0 && a.volume === 0.8 && a.currentTime === 3;
    nt.play(a, 'notifications');
    check('#270 AUD-02: the mixer starts no sound at volume 0 (Master 0, a gain of 0) and leaves the element as it was; at a volume it plays',
        silent && plays === 1 && a.volume === 1 && a.currentTime === 0, JSON.stringify({ plays, vol: a.volume, t: a.currentTime }));
}

/* 11. Directional team alerts (directionalTeamAlerts): a teammate's alert sounds from its side of the
 * screen, relative to the player you control (lmMyPosition), clamped to +-0.8, the centre when the
 * point is unknown or the setting is off, plain playback without StereoPannerNode */
{
    type AlertSpatial = { pan: number; dx: number; dy: number; distGain: number; positional: boolean };
    const e = createAudioEnv({ profile: 'classic' });
    const me = { x: 1000, y: 500, mass: 100 };
    e.ctx['lmMyPosition'] = () => me;
    const lg = e.ctx['legendmod'] as Record<string, unknown>;
    lg['mapOffsetX'] = 7071;
    lg['mapOffsetY'] = 7071;
    (e.app as unknown as { teamPlayers: unknown[] }).teamPlayers = [
        { id: 7, alive: true, x: 1000 - 480 + 7071, y: 500 + 7071 },
        { id: 8, alive: false, x: 9000, y: 9000 }
    ];
    const spatial = (x?: number, y?: number) => e.app['_lmTeamAlertSpatial'](x, y) as AlertSpatial;
    const pos7 = e.app['_lmTeammateAlertPos'](7) as { x: number; y: number } | null;
    const left = spatial(pos7 ? pos7.x : undefined, pos7 ? pos7.y : undefined);
    const right = spatial(me.x + 480, me.y);
    const farRight = spatial(me.x + 99999, me.y + 99999);
    check('directional alert: a teammate on the left pans left (-0.5), on the right right (+0.5), far off screen clamped to +0.8 and still audible (>= 0.55)',
        !!pos7 && pos7.x === 520 && pos7.y === 500 && Math.abs(left.pan + 0.5) < 0.001 && left.positional &&
        Math.abs(right.pan - 0.5) < 0.001 && farRight.pan === 0.8 && farRight.distGain >= 0.55 && farRight.distGain < 1 && right.distGain > 0.9,
        JSON.stringify({ pos7, left, right, farRight }));
    /* Rotate Map: the drawn frame is mirrored (LM.translateX on the player and on the drawn point), so the side flips */
    const minX = -7071, maxX = 7071, flipX = (x: number) => maxX - (x - minX);
    const meX = me.x;
    me.x = flipX(meX);
    const flipped = spatial(flipX(meX - 480), me.y);
    me.x = meX;
    check('directional alert: under Rotate Map the same teammate is heard on the other side (left -> right)',
        Math.abs(flipped.pan - 0.5) < 0.001 && left.pan < 0 && flipped.pan > 0, JSON.stringify(flipped));
    const unknownMate = e.app['_lmTeammateAlertPos'](99);
    const deadMate = e.app['_lmTeammateAlertPos'](8);
    const noPoint = spatial(undefined, undefined);
    e.ctx['lmMyPosition'] = () => ({ x: NaN, y: NaN, mass: 0 });
    (e.ctx['drawRender'] as Record<string, unknown>)['camX'] = NaN;
    lg['viewX'] = NaN;
    lg['playerX'] = NaN;
    const noMe = spatial(right.dx + me.x, me.y);
    e.ctx['lmMyPosition'] = () => me;
    check('directional alert: unknown or dead teammate and unknown own position give the centre (no pan)',
        unknownMate === null && deadMate === null && noPoint.pan === 0 && !noPoint.positional && noMe.pan === 0 && !noMe.positional,
        JSON.stringify({ unknownMate, deadMate, noPoint, noMe }));
    e.defaults['directionalTeamAlerts'] = false;
    const off = spatial(me.x - 480, me.y);
    e.defaults['directionalTeamAlerts'] = true;
    e.defaults['audioMono'] = true;
    const mono = spatial(me.x - 480, me.y);
    e.defaults['audioMono'] = false;
    check('directional alert: setting off (and mono) gives the centre', off.pan === 0 && !off.positional && mono.pan === 0 && !mono.positional);

    /* playback: the command sound (an HTMLAudioElement) and the ping cue go through one StereoPannerNode each */
    const e2 = createAudioEnv({ profile: 'classic' });
    e2.ctx['lmMyPosition'] = () => ({ x: 0, y: 0, mass: 100 });
    const cmd = new e2.MockAudio();
    cmd.src = 'data:audio/wav;base64,AA==';
    e2.app['playSound'](cmd, -480, 0, { teamAlert: true });
    const cmdStereo = e2.nodes.filter((n) => n.kind === 'stereo');
    const cmdGain = e2.nodes.filter((n) => n.kind === 'gain');
    const leftPan = cmdStereo.length === 1 && cmdStereo[0]!.pan ? cmdStereo[0]!.pan.value : NaN;
    e2.app['playSound'](cmd, undefined, undefined, { teamAlert: true });
    /* no point: the element's graph is reused and routed past the panner (the centre) */
    const centreBypass = cmdStereo.length === 1 && !cmdStereo[0]!.connected && e2.nodes.filter((n) => n.kind === 'stereo').length === 1;
    const okPing = e2.app['_lmPlayAudioCue']('ping', 960 * 3, 0, { channel: 'commands', family: 'ping', teamAlert: true });
    const pingStereo = e2.nodes.filter((n) => n.kind === 'stereo');
    check('directional alert playback: command sound panned left (-0.5) through one reused StereoPannerNode, back to the centre without a point; ping cue panned right (+0.8)',
        cmd.playCalls === 2 && cmdStereo.length === 1 && cmdGain.length >= 1 && leftPan === -0.5 && centreBypass &&
        okPing === true && pingStereo.length === 2 && !!pingStereo[1]!.pan && pingStereo[1]!.pan.value === 0.8,
        JSON.stringify({ plays: cmd.playCalls, stereo: pingStereo.map((n) => n.pan && n.pan.value), leftPan, centreBypass }));

    /* no StereoPannerNode: normal playback, no throw, no panner */
    const e3 = createAudioEnv({ profile: 'classic', noStereo: true, withHrtf: false });
    e3.ctx['lmMyPosition'] = () => ({ x: 0, y: 0, mass: 100 });
    const cmd3 = new e3.MockAudio();
    cmd3.src = 'data:audio/wav;base64,AA==';
    let threw = false, okPing3: unknown = false;
    try {
        e3.app['playSound'](cmd3, 480, 0, { teamAlert: true });
        okPing3 = e3.app['_lmPlayAudioCue']('ping', 480, 0, { channel: 'commands', family: 'ping', teamAlert: true });
    } catch (eNs) { threw = true; }
    check('directional alert fallback: without StereoPannerNode the command sound and the ping still play, unpanned',
        !threw && cmd3.playCalls === 1 && okPing3 === true && e3.nodes.filter((n) => n.kind === 'stereo').length === 0 &&
        e3.nodes.filter((n) => n.kind === 'osc').length === 1);

    /* opcode 45 typed pings: the existing ping cue at the wave point, gated by teammatePingSound */
    const ppJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'app', 'app-ppv7.js'), 'utf8');
    check('directional alert: typed team pings (opcode 45) play the ping cue at the ping point when teammatePingSound is on',
        /defaultmapsettings\.teammatePingSound && typeof this\._lmPlayAudioCue === 'function'\) \{\s*this\._lmPlayAudioCue\('ping', x, y, \{[^}]*teamAlert: true/.test(ppJs));
}

/* #243 review 7707589970 (MFX-R14, MFX-R16): Music FX's radio (musicfx.js) on the real app-audio graph (_lmEnsureAudioCtx,
 * _lmMediaSource) with native promises: its own gain follows mute, master and radio volume at once while the tab is
 * hidden (sampling stopped); a refused autoplay lets the media go and keeps the element, its one source node and the
 * running context; Play then plays on that same graph (no second source node, no context shut down) */
let mfxRun: Promise<void> = Promise.resolve();
{
    const e = createAudioEnv({ profile: 'classic' });
    const g = e.ctx;
    /* timers the test never runs (no sampling or retry fires on its own); intervals too */
    const timers = new Map<number, () => void>();
    let tid = 0;
    g['setTimeout'] = g['setInterval'] = (fn: () => void) => { timers.set(++tid, fn); return tid; };
    g['clearTimeout'] = g['clearInterval'] = (id: number) => { timers.delete(id); };
    const proto = e.MockAudio.prototype as unknown as Record<string, unknown>;
    const rmOrig = proto['removeAttribute'] as (this: MockAudioEl, a: string) => void;
    const playOrig = proto['play'] as (this: MockAudioEl) => Promise<void>;
    let refuse = false;
    /* the analyser Music FX puts between the source node and its gain (the mock context has none) */
    (g['AudioContext'] as { prototype: Record<string, unknown> }).prototype['createAnalyser'] = function (this: unknown) {
        return { context: this, fftSize: 0, smoothingTimeConstant: 0, minDecibels: 0, maxDecibels: 0, frequencyBinCount: 128, connect() { }, disconnect() { }, getByteFrequencyData() { } };
    };
    proto['load'] = function () { };
    proto['removeAttribute'] = function (this: MockAudioEl, a: string) { if (a === 'src') this.src = ''; else rmOrig.call(this, a); };
    proto['play'] = function (this: MockAudioEl) {
        if (!refuse) return playOrig.call(this);
        const er = new Error('refused');
        er.name = 'NotAllowedError';
        return Promise.reject(er);
    };
    Object.assign(e.defaults, { musicFx: true, musicFxVolume: 0.5, musicFxMuted: false, musicFxShowOthers: true, musicFxStyle: 'spectrum', musicFxColor: 'pink', musicFxIntensity: 0.7 });
    const settingsCbs: Array<(d: { key: string }) => void> = [];
    let visFn: (() => void) | null = null, visLive = 0;
    const doc = {
        hidden: false, head: { appendChild() { } }, getElementById: () => null, createElement: () => ({ canPlayType: () => 'probably' }),
        addEventListener(k: string, fn: () => void) { if (k === 'visibilitychange') { visFn = fn; visLive++; } },
        removeEventListener(k: string) { if (k === 'visibilitychange') visLive--; }
    };
    let fetches = 0;
    Object.assign(g, {
        document: doc,
        fetch: () => (fetches++, Promise.resolve({ ok: true, json: () => Promise.resolve({ serverTime: Date.now(), now: { slug: 'same', title: 'Song', artist: { name: 'Artist' }, durationMs: 180000, positionMs: 1000, streamUrl: 'https://radio.enzonic.com/audio/same.m4a' } }) })),
        LMEvents: { on: (n: string, fn: (d: { key: string }) => void) => { if (n === 'settingsChange') settingsCbs.push(fn); } },
        toastr: { info() { }, warning() { } },
        LM: { utils: { escapeHtml: (s: string) => String(s) } },
        lmT: (k: string) => k,
        lmSessionType: () => 'live',
        /* the real settings model (Music FX's choices, ranges and defaults, #253 Workstream D) */
        lmSetting: testHelpers.realSettingModel().lmSetting
    });
    /* the feature scopes (utils/_namespace.js lmUtil.scope: an attempt's timers and request), as on the page */
    if (!g['lmUtil']) testHelpers.loadNamespace(g);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'musicfx.js'), 'utf8'), g, { filename: 'musicfx.js' });
    type Mfx = { start(): boolean; stop(): void; state(): string; _test: { timers(): { sampler: boolean } } };
    const M = g['LMMusicFx'] as Mfx;
    const mediaSrc = e.app['_lmMediaSource'] as (a: MockAudioEl) => { ctx: unknown; gain: { gain: MockParam } | null } | null;
    const change = (k: string, v: unknown): void => { e.defaults[k] = v; for (const fn of settingsCbs) fn({ key: k }); };
    mfxRun = (async () => {
        const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
        const res: Record<string, boolean> = {};
        M.start();
        await flush();
        const el = e.mediaSources[e.mediaSources.length - 1] as MockAudioEl;
        const entry = el ? mediaSrc.call(e.app, el) : null;
        const gainOf = (): number => (entry && entry.gain ? entry.gain.gain.value : -1);
        const st0 = { st: M.state(), sources: e.mediaSources.length, gain: gainOf() };
        res['playing'] = st0.st === 'playing' && st0.sources === 1 && Math.abs(st0.gain - 0.5) < 1e-6;
        doc.hidden = true;
        (visFn as (() => void) | null)?.();
        res['hiddenNoSampler'] = !M._test.timers().sampler;
        change('musicFxMuted', true); res['muteHidden'] = gainOf() === 0;
        change('musicFxMuted', false); res['unmuteHidden'] = Math.abs(gainOf() - 0.5) < 1e-6;
        change('volMaster', 0.5); res['masterHidden'] = Math.abs(gainOf() - 0.25) < 1e-6;
        change('volMaster', 1); change('musicFxVolume', 0.8); res['volumeHidden'] = Math.abs(gainOf() - 0.8) < 1e-6 && !M._test.timers().sampler;
        doc.hidden = false;
        (visFn as (() => void) | null)?.();
        change('musicFxVolume', 0.5);
        M.stop();
        refuse = true;
        M.start();
        await flush();
        res['blockedReleased'] = M.state() === 'blocked' && el.src === '' && el.paused && e.mediaSources.length === 1 && e.ctxStateRef.state === 'running';
        refuse = false;
        M.start();
        await flush();
        const entry2 = mediaSrc.call(e.app, el);
        res['playRecovers'] = M.state() === 'playing' && /\/audio\/same\.m4a/.test(el.src) && e.mediaSources.length === 1 && entry2 === entry && e.ctxStateRef.state === 'running';
        M.stop();
        check('#243 MFX-R14 / MFX-R16 on the real app-audio graph: the radio\'s gain follows mute, master and radio volume at once with the tab hidden (no sampler); a refused autoplay lets the media go (element, its one source node and the running context kept); Play plays on that same graph',
            Object.keys(res).length === 8 && Object.values(res).every(Boolean), JSON.stringify({ res, st0 }));
        /* #253 A2-V03: three start / stop cycles, each stopped once playing and once with its station request still in
         * flight: every stop takes off its timers (sampler, tick, retry, next track, deadline), the visibility listener
         * and the request (its late answer plays nothing); the element and its source node stay for the next start */
        const base = { timers: timers.size, vis: visLive, sources: e.mediaSources.length };
        const life: string[] = [];
        for (let i = 0; i < 3; i++) {
            M.start();
            await flush();
            const on = M.state() === 'playing' && visLive === base.vis + 1 && timers.size > base.timers;
            M.stop();
            const f0 = fetches;
            M.start();
            const inFlight = fetches === f0 + 1;
            M.stop();
            await flush();
            const t = M._test.timers() as unknown as Record<string, boolean>;
            if (!on || !inFlight || M.state() !== 'off' || timers.size !== base.timers || visLive !== base.vis || el.src !== '' ||
                e.mediaSources.length !== base.sources || Object.keys(t).some((k) => t[k]))
                life.push(i + ': ' + JSON.stringify({ on, inFlight, st: M.state(), timers: timers.size, vis: visLive, src: el.src, t }));
        }
        check('#253 A2-V03 Music FX lifecycle: 3 start / stop cycles (playing, and with the station request in flight) leave the timers (' + base.timers + ') and the visibility listener (' + base.vis + ') as before, the late answer plays nothing, the one element and source node kept',
            life.length === 0, life.join(' | '));
    })();
}

/* #245 CAM-R11: the video skins registry (video-skins.js lmVideoSkinRegistry) keeps a live camera skin's element (a
 * stream its owner made, env.stream) apart from URL media: muted, never a volume write or ramp, no nick gets a say
 * over its sound, never load() (on a media error or when freed), paused once not drawn; a URL video keeps its own
 * handling (sound decisions, load() after an error, unloaded when freed) */
{
    const vsJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'app', 'video-skins.js'), 'utf8').replace(/\r\n/g, '\n');
    const regSrc = testHelpers.needBlock(vsJs, 'function lmVideoSkinRegistry(', 'video-skins.js');
    interface CamVid { muted: boolean; volume: number; vols: number[]; paused: boolean; ended: boolean; readyState: number; videoWidth: number; error: unknown; seeking: boolean;
        loads: number; srcGone: boolean; play(): Promise<void>; pause(): void; load(): void; removeAttribute(n: string): void; addEventListener(): void; removeEventListener(): void }
    const mkVid = (vol: number): CamVid => {
        const v: CamVid = {
            muted: false, volume: vol, vols: [], paused: true, ended: false, readyState: 4, videoWidth: 64, error: null, seeking: false, loads: 0, srcGone: false,
            play() { v.paused = false; return { then(ok: () => void) { ok(); } } as unknown as Promise<void>; },
            pause() { v.paused = true; }, load() { v.loads++; }, removeAttribute(n: string) { if (n === 'src') v.srcGone = true; },
            addEventListener() { }, removeEventListener() { }
        };
        Object.defineProperty(v, 'volume', { get: () => vol, set: (x: number) => { vol = x; v.vols.push(x); } });
        return v;
    };
    const clock = { now: 500000 };
    const vids = new Map<string, CamVid>();
    const retiredSet = new Set<string>();
    const CAMK = 'lmcam:1.webm', URLK = 'https://www.legendmod.ml/skins/a.webm';
    const env = {
        now: () => clock.now,
        createVideo: (url: string) => { const v = mkVid(url === CAMK ? 1 : 0); vids.set(url, v); return v; },
        onFree() { }, keep: (url: string) => url === CAMK && !retiredSet.has(url),
        retired: (url: string) => retiredSet.has(url),
        stream: (url: string) => url.indexOf('lmcam:') === 0,
        startTimer: () => 1, clearTimer() { },
        top5: () => [{ nick: 'Bob', mass: 900 }, { nick: 'Ann', mass: 800 }],
        own: () => ({ nick: 'Me', skinURL: '', unit: null, slot: 1, others: [], otherUrls: [], slots: [{ slot: 1, nick: 'Me' }] }),
        settings: () => ({ music2: true, proportional: false, level: 1 }),
        mixVol: (x: number) => x, hidden: () => true
    };
    const rctx: Record<string, unknown> = { Map, Set, Math, Date, Array, Object, Number, String, Error };
    vm.createContext(rctx);
    vm.runInContext(regSrc + '\nthis.reg = lmVideoSkinRegistry(this.env);', Object.assign(rctx, { env }));
    const reg = rctx['reg'] as { draw(u: string, n: string, s: number): unknown; presented(u: string, n: string, s: number, gpu?: boolean): void; frame(r: number): void; tick(): void;
        state(u: string): { nicks: Map<string, number>; ext: Map<string, number>; ramp: unknown; seen?: unknown } | undefined };
    const step = (ms: number, draw: boolean): void => {
        for (let t = 0; t < ms; t += 250) {
            if (draw) { for (const [u, n] of [[CAMK, 'Bob'], [URLK, 'Ann']]) { reg.draw(u!, n!, 0); reg.presented(u!, n!, 0, true); } reg.frame(2); }
            clock.now += 250;
            if (t % 500 === 250) reg.tick();
        }
    };
    step(2000, true);
    const cv = vids.get(CAMK)!, uv = vids.get(URLK)!;
    const camSt = reg.state(CAMK)!;
    const camQuiet = cv.muted && cv.vols.length === 0 && !cv.paused && camSt.nicks.size === 0 && camSt.ext.size === 0 && !camSt.ramp;
    const urlSound = uv.vols.length > 0 && uv.volume > 0;
    cv.error = { code: 3 }; uv.error = { code: 3 };
    step(3000, true);
    const camNoLoad = cv.loads === 0, urlReload = uv.loads >= 1;
    cv.error = null; uv.error = null;
    step(4000, false);
    const camPausedIdle = cv.paused && cv.vols.length === 0;
    retiredSet.add(CAMK);
    reg.tick();
    const camFreed = !reg.state(CAMK) && cv.loads === 0 && !cv.srcGone;
    check('#245 CAM-R11: a camera skin\'s stream element in the video registry stays muted with no volume decision, no nick say and no load() (error or free), paused when not drawn; a URL video keeps its sound and its reload',
        camQuiet && urlSound && camNoLoad && urlReload && camPausedIdle && camFreed,
        JSON.stringify({ camQuiet, muted: cv.muted, camVols: cv.vols.length, urlSound, camNoLoad, camLoads: cv.loads, urlReload, camPausedIdle, camFreed }));

    /* #270 VIS-05: Video skins off / No skins on / Custom skins off (settingApplied) stop a heard URL video at once
     * (paused, unloaded, no ramp, gone from the registry), not at the idle sweep; a camera stream stays */
    retiredSet.clear(); vids.clear();
    const offCtx: Record<string, unknown> = { Map, Set, Math, Date, Array, Object, Number, String, Error };
    vm.createContext(offCtx);
    vm.runInContext(regSrc + '\nthis.reg = lmVideoSkinRegistry(this.env);', Object.assign(offCtx, { env }));
    const reg2 = offCtx['reg'] as typeof reg & { off?(): void };
    for (let t = 0; t < 2000; t += 250) {
        for (const [u, n] of [[CAMK, 'Bob'], [URLK, 'Ann']]) { reg2.draw(u!, n!, 0); reg2.presented(u!, n!, 0, true); }
        reg2.frame(2); clock.now += 250; if (t % 500 === 250) reg2.tick();
    }
    const heard = vids.get(URLK)!, cam2 = vids.get(CAMK)!;
    const wasHeard = heard.volume > 0 && !heard.paused;
    if (typeof reg2.off === 'function') reg2.off();
    const urlStopped = !reg2.state(URLK) && heard.paused && heard.srcGone, camStays = !!reg2.state(CAMK) && !cam2.srcGone;
    const vis05 = vsJs.indexOf('#270 VIS-05: a setting');
    const hookAt = vis05 < 0 ? -1 : vsJs.indexOf("window._lmHooks.on('settingApplied'", vis05);
    const offs: string[] = [];
    let hook: ((d: { key: string; value: unknown; same?: boolean }) => void) | null = null;
    if (hookAt >= 0) {
        const hookSrc = vsJs.slice(hookAt, vsJs.indexOf('});', hookAt) + 3);
        vm.runInContext(hookSrc, vm.createContext({ window: { _lmHooks: { on: (_n: string, f: typeof hook) => { hook = f; } } }, _lmVideoSkins: { off: () => offs.push('off') } }));
    }
    const fire = (key: string, value: unknown, same = false): void => { if (hook) hook({ key, value, same }); };
    fire('videoSkins', false); fire('noSkins', true); fire('customSkins', false); fire('videoSkins', true); fire('noSkins', false); fire('videoSkins', false, true); fire('gifSkins', false);
    check('#270 VIS-05: turning Video skins off (or No skins on, Custom skins off) stops a heard video skin at once (paused, unloaded, out of the registry); a camera stream stays; turning them on or other settings stop nothing',
        wasHeard && urlStopped && camStays && offs.length === 3, JSON.stringify({ wasHeard, urlStopped, camStays, offs: offs.length }));
}

testHelpers.finishPromise(Promise.all([pipRun, audioReadRun, duckA06Run, mfxRun]), () => {
    if (failed > 0) {
        console.log('\n' + failed + ' FAILED');
        process.exit(1);
    }
    console.log('\nALL PASSED');
}, 'audio pending');
