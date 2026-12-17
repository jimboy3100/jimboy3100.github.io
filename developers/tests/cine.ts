/* Legend Cinematic Studio (#145) unit & lifecycle regression suite: runs real compiled
 * replaystudio-cine.js pure model, math, compositor, guard & MediaRecorder lifecycle checks.
 * node developers/tests/cine.js */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import crypto = require('crypto');
import testHelpers = require('./lib/test-helpers');

const ROOT = path.resolve(__dirname, '..', '..');
let failed = 0;

function check(name: string, ok: unknown, detail?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || detail === undefined ? '' : '  [' + String(detail) + ']'));
    if (!ok) failed++;
}

interface CinePure {
    PRESETS: Record<string, { w: number; h: number; label: string }>;
    MAX_EXPORT_MS: number;
    sanitizeText(raw: unknown, maxLen: number): string;
    makeDefaultProject(recId: string, recDurMs: number): Record<string, unknown>;
    evaluateCameraAt(keys: unknown[], ms: number, fb: { x: number; y: number; zoom: number }, b?: { minX: number; maxX: number; minY: number; maxY: number } | null, resolveCell?: ((id: number, nick?: string) => { x: number; y: number } | null) | null): { x: number; y: number; zoom: number; active: boolean; cut: boolean; clamped: boolean };
    evaluateSpeedAt(keys: unknown[], ms: number): number;
    sourceToOutputMs(keys: unknown[], inMs: number, outMs: number, sMs: number): number;
    outputToSourceMs(keys: unknown[], inMs: number, outMs: number, outTarget: number): number;
    computeOutputDurationMs(keys: unknown[], inMs: number, outMs: number): number;
    computeOutputViewport(sw: number, sh: number, ow: number, oh: number, fit: string, fx: number, fy: number): { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number };
    generateAutoCutKeys(marks: unknown[], side: unknown, durMs: number): Array<{ sourceMs: number; cut?: boolean }>;
    generateAutoSpeedKeys(marks: unknown[], durMs: number): Array<{ sourceMs: number; speed: number }>;
    validateCineProject(raw: unknown, maxDur: number): Record<string, unknown> | null;
    canEnterCinematic(): { ok: boolean; reason: string };
}

function loadCineVm(withDom?: boolean) {
    const coreObj: Record<string, unknown> = {
        REC: { key: 'wss://eu.arena:1', n: 50, endT: 20000, marks: [], side: { s: [] } },
        P: { driving: true, playing: false, pos: 0, speed: 1, dir: 1, inMs: 0, outMs: 20000, ff: null },
        T: (k: string) => k,
        toast: () => { },
        inReplay: () => true,
        tAt: (pos: number) => pos * 40,
        shownPos: () => 0,
        seekTime: () => { },
        setSpeed: (v: number) => { (coreObj['P'] as { speed: number }).speed = v; },
        play: () => { (coreObj['P'] as { playing: boolean }).playing = true; },
        pause: () => { (coreObj['P'] as { playing: boolean }).playing = false; },
        fmtTime: (ms: number) => Math.round(ms) + 'ms'
    };
    const tracked = { tracksStopped: 0, downloads: 0, ctxClosed: 0, recStopped: 0, warnCalls: 0, toasts: [] as Array<{ k: string; text: string }>, bgThrows: true, gameTainted: false, recCtorThrows: false, drawCalls: 0, canvasAlloc: 0, activeCanvasTag: 'none' };
    coreObj['toast'] = (kind: string, text?: unknown) => { if (kind === 'warning') tracked.warnCalls++; tracked.toasts.push({ k: String(kind), text: String(text || '') }); };

    let bgCv: Record<string, unknown> | null = null;
    let gameCv: Record<string, unknown> | null = null;
    let pixiCv: Record<string, unknown> | null = null;
    const listeners: Record<string, Array<() => void>> = {};

    function FakeHTMLCanvasElement() { }
    function makeCanvas(tag: string, w: number, h: number) {
        const ctxOps = { filter: 'none', fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1 };
        const fakeCtx = Object.assign(ctxOps, {
            save() { }, restore() { }, fillRect() { }, strokeRect() { }, setLineDash() { }, fillText() { },
            _lastImg: null as { _tag?: string } | null,
            _tainted: false,
            drawImage(img: { _tag?: string }) {
                tracked.drawCalls++;
                this._lastImg = img || null;
                if (img && img._tag === 'bg' && tracked.bgThrows) { this._tainted = true; throw new Error('SecurityError: tainted'); }
                if (img && (img._tag === 'pixi' || img._tag === 'canvas')) {
                    if (tracked.gameTainted) this._tainted = true;
                    tracked.activeCanvasTag = String(img._tag);
                }
            },
            getImageData() {
                if (this._tainted || (this._lastImg && (this._lastImg._tag === 'bg' && tracked.bgThrows))) throw new Error('SecurityError: tainted bg');
                if (tracked.gameTainted && this._lastImg && (this._lastImg._tag === 'pixi' || this._lastImg._tag === 'canvas')) throw new Error('SecurityError: tainted game');
                return { data: new Uint8ClampedArray(4) };
            }
        });
        const obj = Object.create(FakeHTMLCanvasElement.prototype) as Record<string, unknown>;
        return Object.assign(obj, {
            _tag: tag,
            width: w,
            height: h,
            style: { cssText: '' },
            className: '',
            getContext() { return fakeCtx; },
            captureStream() {
                return {
                    getTracks: () => [{ stop() { tracked.tracksStopped++; } }],
                    getAudioTracks: () => [],
                    addTrack() { }
                };
            }
        });
    }

    class FakeMediaRecorder {
        state = 'inactive';
        ondataavailable: ((e: unknown) => void) | null = null;
        onstop: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor() { if (tracked.recCtorThrows) throw new Error('recorder init blocked'); }
        static isTypeSupported(m: string) { return m.includes('webm'); }
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; tracked.recStopped++; if (this.onstop) this.onstop(); }
    }

    let rafId = 1;
    const rafQueue = new Map<number, () => void>();

    const ctx: Record<string, unknown> = {
        console, Math, Date, JSON, Number, String, Object, Array, RegExp, Error, Promise,
        performance: { now: () => 1000 },
        setTimeout, clearTimeout,
        lmUtil: testHelpers.realLmUtil({ getItem: () => null, setItem() { } }),
        lmSessionType: () => 'replay',
        legendmod: { play: false, mapMinX: -7000, mapMaxX: 7000, mapMinY: -7000, mapMaxY: 7000, viewX: 0, viewY: 0 },
        drawRender: { camX: 0, camY: 0, scale: 1, _lmPixi: null as unknown },
        spects: [],
        multiboxPlayerEnabled: 0,
        LMPractice: { on: false },
        defaultmapsettings: { noNames: false, hideChat: false, fpsLimit: 0 },
        LMReplayStudio: { core: coreObj },
        addEventListener(ev: string, fn: () => void) { (listeners[ev] = listeners[ev] || []).push(fn); }
    };

    if (withDom) {
        bgCv = makeCanvas('bg', 1920, 1080);
        gameCv = makeCanvas('canvas', 1920, 1080);
        pixiCv = makeCanvas('pixi', 1920, 1080);
        ctx['HTMLCanvasElement'] = FakeHTMLCanvasElement;
        ctx['document'] = {
            hidden: false,
            activeElement: null as unknown,
            head: { appendChild() { } },
            body: { appendChild() { } },
            getElementById(id: string) {
                if (id === 'canvas') return gameCv;
                if (id === 'backgroundCanvas') return bgCv;
                return null;
            },
            createElement(tag: string) {
                if (tag === 'canvas') { tracked.canvasAlloc++; return makeCanvas('out', 1280, 720); }
                return {
                    style: {}, children: [] as unknown[], type: '', className: '', textContent: '', title: '', value: '',
                    appendChild(c: unknown) { this.children.push(c); return c; },
                    addEventListener() { },
                    click() { tracked.downloads++; },
                    remove() { }
                };
            },
            addEventListener(ev: string, fn: () => void) { (listeners['doc:' + ev] = listeners['doc:' + ev] || []).push(fn); },
            removeEventListener(ev: string, fn: () => void) { const arr = listeners['doc:' + ev]; if (arr) { const idx = arr.indexOf(fn); if (idx !== -1) arr.splice(idx, 1); } },
            createTextNode: (t: string) => ({ textContent: t })
        };
        ctx['MediaRecorder'] = FakeMediaRecorder;
        ctx['Blob'] = Blob;
        ctx['URL'] = { createObjectURL: () => 'blob:mock', revokeObjectURL: () => { } };
        ctx['requestAnimationFrame'] = (fn: () => void) => { const id = rafId++; rafQueue.set(id, fn); return id; };
        ctx['cancelAnimationFrame'] = (id: number) => { rafQueue.delete(id); };
        ctx['AudioContext'] = class {
            currentTime = 0;
            createMediaStreamDestination() { return { stream: { getAudioTracks: () => [] } }; }
            createGain() { return { gain: { setValueAtTime() { }, linearRampToValueAtTime() { } }, connect() { } }; }
            createBufferSource() { return { buffer: null, connect() { }, start() { }, stop() { }, disconnect() { } }; }
            resume() { return Promise.resolve(); }
            close() { tracked.ctxClosed++; return Promise.resolve(); }
        };
    }

    /* the session override layer the Cinematic tools force their settings through: the real
     * setting-writer.js (lmSettingsOverride / lmSettingsOverrideView), its schema helpers stubbed */
    ctx['lmSettingValue'] = (_k: string, v: unknown) => v;
    ctx['lmSchemaBoolean'] = (v: unknown) => !!v;
    ctx['lmCellPhysicsFromJelly'] = () => undefined;
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'settings', 'setting-writer.js'), 'utf8'), ctx);
    /* the coordinate converter (lmCoords: the recorded camera and the map border), loaded before it on the page */
    testHelpers.loadCoordSpaces(ctx);
    const code = fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'replaystudio', 'replaystudio-cine.js'), 'utf8');
    vm.runInContext(code, ctx);
    const rs = ctx['LMReplayStudio'] as { cine: { _pure: CinePure; mount(h: unknown): void; paint(): void; onDispose(r: string): void; onHide(): void; isBusy(): boolean; cancel(r?: string): void } };
    return { ctx, rs, cine: rs.cine, pure: rs.cine._pure, coreObj, tracked, bgCv, gameCv, pixiCv, rafQueue, makeCanvas };
}

/* 1. Camera track interpolation, cuts, clamping & determinism */
{
    const { pure } = loadCineVm(false);
    const fb = { x: 10, y: 20, zoom: 1 };
    const keys = [
        { sourceMs: 0, x: 0, y: 0, zoom: 1, easing: 'linear' },
        { sourceMs: 1000, x: 1000, y: -500, zoom: 2, easing: 'smoothstep' },
        { sourceMs: 2000, x: 5000, y: 5000, zoom: 0.5, easing: 'hold', cut: true }
    ];
    const mid1 = pure.evaluateCameraAt(keys, 500, fb, { minX: -4000, maxX: 4000, minY: -4000, maxY: 4000 });
    const mid2 = pure.evaluateCameraAt(keys, 500, fb, { minX: -4000, maxX: 4000, minY: -4000, maxY: 4000 });
    const beforeCut = pure.evaluateCameraAt(keys, 1500, fb);
    const atCutClamped = pure.evaluateCameraAt(keys, 2500, fb, { minX: -4000, maxX: 4000, minY: -4000, maxY: 4000 });
    const empty = pure.evaluateCameraAt([], 500, fb);
    check('camera track: deterministic linear interpolation, cut holds prior frame until cut timestamp, bounds clamp safely without fabricating, empty returns fallback',
        mid1.x === 500 && mid1.y === -250 && mid1.zoom === 1.5 && mid1.x === mid2.x &&
        beforeCut.x === 1000 && beforeCut.y === -500 &&
        atCutClamped.x === 4000 && atCutClamped.y === 4000 && atCutClamped.clamped === true &&
        !empty.active && empty.x === 10);
}

/* 2. Bijective continuous speed-ramp time mapping */
{
    const { pure } = loadCineVm(false);
    const fast2x = [{ sourceMs: 0, speed: 2 }, { sourceMs: 4000, speed: 2 }];
    const d2x = pure.computeOutputDurationMs(fast2x, 0, 4000);
    const ramp = [{ sourceMs: 0, speed: 0.5 }, { sourceMs: 4000, speed: 2.0 }];
    let maxErr = 0;
    for (let s = 0; s <= 4000; s += 250) {
        const out = pure.sourceToOutputMs(ramp, 0, 4000, s);
        const back = pure.outputToSourceMs(ramp, 0, 4000, out);
        maxErr = Math.max(maxErr, Math.abs(back - s));
    }
    check('speed ramp: 2x halves duration cleanly and linear ramp source<->output mapping is bijective within < 0.05 ms',
        Math.abs(d2x - 2000) < 0.1 && maxErr < 0.05);
}

/* 3. Compositor uniform aspect viewport across 16:9, 9:16 & 1:1 */
{
    const { pure } = loadCineVm(false);
    const cShorts = pure.computeOutputViewport(1920, 1080, 1080, 1920, 'contain', 0.5, 0.5);
    const kShorts = pure.computeOutputViewport(1920, 1080, 1080, 1920, 'crop', 0.25, 0.5);
    const cSquare = pure.computeOutputViewport(1920, 1080, 1080, 1080, 'contain', 0.5, 0.5);
    const noStretchContain = Math.abs((cShorts.dw / cShorts.sw) - (cShorts.dh / cShorts.sh)) < 0.002;
    const noStretchCrop = Math.abs((kShorts.sw / kShorts.sh) - (1080 / 1920)) < 0.01;
    check('compositor viewport: contain and crop never stretch cells across 9:16 portrait and 1:1 square formats',
        noStretchContain && cShorts.dy > 0 && noStretchCrop && kShorts.dw === 1080 && kShorts.dh === 1920 &&
        kShorts.sx > 0 && cSquare.dw === 1080 && cSquare.dy > 0);
}

/* 4. Auto-shot and auto-speed dwell/ranking from bookmarks */
{
    const { pure } = loadCineVm(false);
    const marks = [
        { t: 1000, k: 'kill', v: 400, n: 1 },
        { t: 1400, k: 'virus', v: 100, n: 1 }, /* within 1600ms dwell -> skipped */
        { t: 9000, k: 'top1', v: 2000, n: 1 }
    ];
    const autoCam = pure.generateAutoCutKeys(marks, { s: [1000, 500, 1, 0, 9000, 2200, 1, 0] }, 15000);
    const autoFollowed = pure.evaluateCameraAt(autoCam, 1000, { x: -3200, y: 4100, zoom: 1 });
    const autoSpd = pure.generateAutoSpeedKeys(marks, 15000);
    check('auto-shots & auto-ramp: respects 1600 ms dwell, keeps recorded follow coordinates instead of jumping to (0,0), generates 1x/4x speed segments',
        autoCam.length === 2 && autoCam[0].sourceMs === 1000 && autoCam[1].sourceMs === 9000 && autoCam[1].cut === true &&
        autoFollowed.x === -3200 && autoFollowed.y === 4100 &&
        autoSpd.some((k) => k.speed === 1) && autoSpd.some((k) => k.speed === 4));
}

/* 5. Security, sanitization & malformed project rejection */
{
    const { pure } = loadCineVm(false);
    const badProto = pure.validateCineProject({ v: 2 }, 10000);
    const polluted = {
        v: 1,
        recId: '<b>evil</b>\u0007',
        outMs: 999999999,
        cameraTrack: [{ sourceMs: 100, x: NaN, y: 1, zoom: 1 }, { sourceMs: 200, x: 5, y: 6, zoom: 99, easing: 'bad' }],
        overlays: [{ startMs: 0, endMs: 1000, kind: 'title', text: '<script>alert(1)</script>HI', fadeMs: 500 }],
        output: { preset: 'shorts', fps: 144 }
    };
    const clean = pure.validateCineProject(polluted, 12000) as {
        recId: string; outMs: number;
        cameraTrack: Array<{ zoom: number; easing: string }>;
        overlays: Array<{ text: string }>;
        output: { preset: string; fps: number };
    } | null;
    check('validation & sanitization: rejects invalid version, strips markup/control chars, drops NaN keys, clamps zoom/fps/duration',
        badProto === null && !!clean &&
        !clean.recId.includes('<') && clean.outMs === 12000 &&
        clean.cameraTrack.length === 1 && clean.cameraTrack[0].zoom === 4 && clean.cameraTrack[0].easing === 'smoothstep' &&
        clean.overlays[0].text === 'script alert(1) /script HI' &&
        clean.output.preset === 'shorts' && clean.output.fps === 30);
}

/* 6. Authoritative live-play guard */
{
    const { ctx, pure } = loadCineVm(false);
    const okReplay = pure.canEnterCinematic();
    /* in a replay legendmod is the replay connection: play is the recorded life being watched */
    (ctx['legendmod'] as Record<string, unknown>)['play'] = true;
    const okRecordedLife = pure.canEnterCinematic();
    (ctx['legendmod'] as Record<string, unknown>)['play'] = false;
    check('mode guards: a replay whose recorded player is alive (replay connection play) stays usable',
        okRecordedLife.ok === true, okRecordedLife.reason);
    ctx['lmSessionType'] = () => 'live';
    const blkSession = pure.canEnterCinematic();
    ctx['lmSessionType'] = () => 'replay';
    (ctx['legendmod'] as Record<string, unknown>)['play'] = true;
    ctx['LMReplayStudio'] && ((ctx['LMReplayStudio'] as { core: { inReplay: () => boolean } }).core.inReplay = () => false);
    const blkMain = pure.canEnterCinematic();
    (ctx['legendmod'] as Record<string, unknown>)['play'] = false;
    (ctx['spects'] as unknown[]).push({ player: true, playerCellIDs: [1] });
    const blkUnit = pure.canEnterCinematic();
    (ctx['spects'] as unknown[]).length = 0;
    (ctx['LMPractice'] as Record<string, unknown>)['on'] = true;
    const blkPrac = pure.canEnterCinematic();
    check('mode guards: permits pure replay, blocks live session, P1 alive, active multibox unit alive, and Practice arena',
        okReplay.ok && !blkSession.ok && !blkMain.ok && !blkUnit.ok && !blkPrac.ok);
}

/* 7. Compositor source selection (PixiJS vs Canvas2D), CORS taint safety, export cancellation & cleanup */
{
    const env = loadCineVm(true);
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns = new Map<string, { click(): void }>();
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            const origSet = Object.getOwnPropertyDescriptor(node, 'textContent');
            void origSet;
            btns.set(String(btns.size), node);
        }
        return node;
    };
    const host = doc.createElement('div');
    const dr = env.ctx['drawRender'] as { _lmPixi?: unknown };
    dr._lmPixi = { state: 'ready', lost: false, canvas: env.pixiCv };
    (env.coreObj['P'] as { speed: number; dir: number; inMs: number; outMs: number; playing: boolean }).speed = 1.75;
    (env.coreObj['P'] as { dir: number }).dir = -1;
    (env.coreObj['P'] as { inMs: number }).inMs = 1500;
    (env.coreObj['P'] as { outMs: number }).outMs = 9500;
    env.cine.mount(host);
    const firstChildRef = (host as { children: unknown[] }).children[1];
    env.cine.paint();
    const preservedDomOnRepaint = (host as { children: unknown[] }).children[1] === firstChildRef;
    const pickedPixiAfterMount = env.tracked.activeCanvasTag === 'pixi';
    const warnedOnTaint = env.tracked.warnCalls === 1;
    let exportBtn: { click(): void; textContent?: string } | null = null;
    for (const b of btns.values()) {
        if (String((b as { textContent?: string }).textContent || '').includes('cineExportVideo')) exportBtn = b;
    }
    if (exportBtn) exportBtn.click();
    const busyDuringExport = env.cine.isBusy();
    const forcedDirDuringExport = (env.coreObj['P'] as { dir: number }).dir === 1;
    const firstRaf = env.rafQueue.values().next().value as (() => void) | undefined;
    if (firstRaf) firstRaf();
    (env.coreObj['P'] as { speed: number }).speed = 3.5;
    env.cine.cancel('stopped');
    const busyAfterCancel = env.cine.isBusy();
    const pAfter = env.coreObj['P'] as { speed: number; dir: number; inMs: number; outMs: number; playing: boolean };
    const dsAfter = env.ctx['defaultmapsettings'] as { noNames: boolean; hideChat: boolean };
    const restoredTransport = pAfter.speed === 1.75 && pAfter.dir === -1 && pAfter.inMs === 1500 && pAfter.outMs === 9500 &&
        !pAfter.playing && !dsAfter.noNames && !dsAfter.hideChat && env.ctx['_lmReplayCineCam'] === null;
    env.cine.onDispose('left');
    check('compositor & cleanup: PixiJS selected over #canvas, CORS background skipped safely, MediaRecorder export starts/cancels cleanly',
        pickedPixiAfterMount && warnedOnTaint && busyDuringExport && forcedDirDuringExport && !busyAfterCancel &&
        env.tracked.tracksStopped >= 1 && env.tracked.recStopped >= 1 && env.tracked.downloads === 0);
    check('UI repaint & runtime restore: repeated 250ms paint preserves DOM nodes, cancel restores replay dir/speed/inMs/outMs/privacy flags',
        preservedDomOnRepaint && restoredTransport);
}

/* 7b. A session ended mid-export (replay left for a live server, Back to game): the transport is not
 * touched, but the speed the export's clock trim set (not saved) goes back to the player's */
{
    const env = loadCineVm(true);
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    const host = doc.createElement('div');
    const P = env.coreObj['P'] as { speed: number; playing: boolean };
    P.speed = 1.75;
    env.cine.mount(host);
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    if (expBtn) expBtn.click();
    const busy = env.cine.isBusy();
    const firstRaf = env.rafQueue.values().next().value as (() => void) | undefined;
    if (firstRaf) firstRaf();
    P.speed = 1.37; /* the export's trimmed speed */
    let playCalls = 0;
    env.coreObj['play'] = () => { playCalls++; P.playing = true; };
    env.cine.onDispose('left');
    check('session end mid-export: speed set by the export goes back to the player\'s, no play restarted',
        busy && !env.cine.isBusy() && P.speed === 1.75 && playCalls === 0 && !P.playing);
}

/* 8. Stalled seek timeout aborts export instead of recording torn state */
{
    const env = loadCineVm(true);
    let nowMs = 1000;
    (env.ctx['performance'] as { now: () => number }).now = () => nowMs;
    (env.coreObj['P'] as { ff: unknown }).ff = { pending: true };
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    const host = doc.createElement('div');
    env.cine.mount(host);
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    if (expBtn) expBtn.click();
    const busyAtStart = env.cine.isBusy();
    const seekRaf = env.rafQueue.values().next().value as (() => void) | undefined;
    nowMs = 8000; /* > 6000 ms timeout while P.ff is still active */
    if (seekRaf) seekRaf();
    check('seek stall guard: unfinished seek > 6s aborts export with warning and zero downloads',
        busyAtStart && !env.cine.isBusy() && env.tracked.downloads === 0 && env.tracked.warnCalls >= 1);
}

/* 9. Recording switch or deletion cancels active export cleanly */
{
    const env = loadCineVm(true);
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    const host = doc.createElement('div');
    env.cine.mount(host);
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    if (expBtn) expBtn.click();
    const busyBeforeSwitch = env.cine.isBusy();
    env.coreObj['REC'] = { key: 'wss://us.arena:2', n: 80, endT: 12000, marks: [], side: { s: [] } };
    env.cine.paint();
    check('recording switch guard: switching active REC immediately cancels running export with zero downloads',
        busyBeforeSwitch && !env.cine.isBusy() && env.tracked.downloads === 0 && env.tracked.tracksStopped >= 1);
}

/* 9b. The recorded player spawning during an export (play on the replay connection) neither
 * cancels the export nor locks the panel (it did: the guard read it as live play) */
{
    const env = loadCineVm(true);
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    const runRafs = () => { const fns = [...env.rafQueue.values()]; env.rafQueue.clear(); fns.forEach((f) => f()); };
    const host = doc.createElement('div');
    env.cine.mount(host);
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    if (expBtn) expBtn.click();
    runRafs(); /* beginCapture: the recorder starts */
    (env.ctx['legendmod'] as { play: boolean }).play = true; /* the recorded spawn packet */
    runRafs(); /* a composed frame */
    env.cine.paint(); /* Replay Studio's 250 ms repaint */
    const stillExporting = env.cine.isBusy() && env.tracked.recStopped === 0 && env.tracked.drawCalls > 0;
    env.cine.cancel('stopped');
    check('recorded spawn during export: the replay connection\'s play keeps the export and panel running',
        stillExporting, 'busy=' + env.cine.isBusy() + ' recStopped=' + env.tracked.recStopped);
}

/* 9c. A late event of a finished export's recorder (error, data past the byte cap) leaves the next
 * export running: the callbacks checked job.gen against myGen, which is always equal */
{
    const env = loadCineVm(true);
    let nowMs = 1000;
    (env.ctx['performance'] as { now: () => number }).now = () => nowMs;
    type RecLike = { onerror: (() => void) | null; ondataavailable: ((e: unknown) => void) | null };
    const recs: RecLike[] = [];
    const OrigMR = env.ctx['MediaRecorder'] as new (s: unknown, o: unknown) => RecLike;
    env.ctx['MediaRecorder'] = class extends OrigMR {
        constructor(s: unknown, o: unknown) { super(s, o); recs.push(this); }
    };
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    const runRafs = () => { const fns = [...env.rafQueue.values()]; env.rafQueue.clear(); fns.forEach((f) => f()); };
    env.cine.mount(doc.createElement('div'));
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    if (expBtn) expBtn.click(); /* export A (20 s output) */
    runRafs(); /* beginCapture: recorder A starts */
    nowMs += 20001;
    runRafs(); /* past the end: A stops and completes */
    const aDone = !env.cine.isBusy() && recs.length === 1;
    if (expBtn) expBtn.click(); /* export B */
    runRafs();
    const recA = recs[0];
    if (recA && recA.onerror) recA.onerror();
    if (recA && recA.ondataavailable) recA.ondataavailable({ data: { size: 200 * 1024 * 1024 } });
    const bAlive = env.cine.isBusy() && recs.length === 2;
    env.cine.cancel('stopped');
    check('export job identity: a late error or oversized chunk of a finished export leaves the next export running',
        aDone && bAlive, 'aDone=' + aDone + ' bAlive=' + bAlive);
}

/* 9d. The stored projects keep the last edited: with 15 stored, an edit of the first stored one and
 * then of a new recording dropped the one edited a moment ago (assigned in place, it stayed first) */
{
    const env = loadCineVm(true);
    let store: Record<string, unknown> = {};
    const curKey = 'wss://eu.arena:1:50';
    store[curKey] = env.pure.makeDefaultProject(curKey, 20000);
    for (let i = 0; i < 14; i++) store['wss://old.arena:' + i + ':10'] = env.pure.makeDefaultProject('wss://old.arena:' + i + ':10', 20000);
    env.ctx['lmUtil'] = testHelpers.realLmUtil({ getItem: () => JSON.stringify(store), setItem: (_k: string, v: string) => { store = JSON.parse(v) as Record<string, unknown>; } });
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    env.cine.mount(doc.createElement('div'));
    const lbBtn = btns.find((b) => String(b.textContent || '').includes('cineLetterboxFull'));
    if (lbBtn) lbBtn.click(); /* an edit of the first stored project */
    env.coreObj['REC'] = { key: 'wss://new.arena:7', n: 30, endT: 15000, marks: [], side: { s: [] } };
    env.cine.paint();
    if (lbBtn) lbBtn.click(); /* an edit of a new recording: 16 projects, one goes */
    const keys = Object.keys(store);
    const keptRecent = keys.length === 15 && keys.indexOf(curKey) !== -1 && keys.indexOf('wss://new.arena:7:30') !== -1 &&
        keys.indexOf('wss://old.arena:0:10') === -1;
    check('stored projects: the limit drops the project edited longest ago, never the one edited a moment ago',
        keptRecent, keys.join(' '));
}

/* 9e. Manual camera keys override the Auto Shots suggestions (#145 §4): Auto Shots replaced the
 * whole camera track, manual keys included */
{
    const env = loadCineVm(true);
    const curKey = 'wss://eu.arena:1:50';
    const proj = env.pure.makeDefaultProject(curKey, 20000) as { cameraTrack: unknown[] };
    proj.cameraTrack = [
        { sourceMs: 5000, x: 300, y: -200, zoom: 1.2, easing: 'linear' },
        { sourceMs: 9000, x: 0, y: 0, zoom: 0.8, easing: 'smoothstep', followCam: true, auto: true }
    ];
    let store: Record<string, unknown> = { [curKey]: proj };
    env.ctx['lmUtil'] = testHelpers.realLmUtil({ getItem: () => JSON.stringify(store), setItem: (_k: string, v: string) => { store = JSON.parse(v) as Record<string, unknown>; } });
    (env.coreObj['REC'] as { marks: unknown[] }).marks = [
        { k: 'kill', t: 1000, v: 500, n: 1 }, { k: 'virus', t: 5500, v: 0, n: 1 }, { k: 'split', t: 12000, v: 0, n: 2 }
    ];
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    env.cine.mount(doc.createElement('div'));
    const autoBtn = btns.find((b) => String(b.textContent || '').includes('cineAutoShots'));
    if (autoBtn) autoBtn.click();
    if (autoBtn) autoBtn.click(); /* again: the suggestions are replaced, not added twice */
    const track = ((store[curKey] || {}) as { cameraTrack?: Array<{ sourceMs: number; x: number; auto?: boolean }> }).cameraTrack || [];
    const desc = track.map((k) => k.sourceMs + (k.auto ? 'a' : 'm')).join(',');
    check('auto shots: manual camera keys stay, the earlier suggestions are replaced, a suggestion within 1.6 s of a manual key is left out',
        desc === '1000a,5000m,12000a' && track[1].x === 300, desc);
}

/* 8. Live-play boundary contracts in render-frame.js and replaystudio.js */
{
    const rfJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'render', 'render-frame.js'), 'utf8');
    const rsJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'replaystudio.js'), 'utf8');
    const ruiJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'replaystudio', 'replaystudio-ui.js'), 'utf8');
    check('boundary contracts: _lmReplayCineCam strictly replay-gated in render-frame.js, replaystudio dispose clears state, cine module lazy-loaded only on tab click',
        rfJs.includes('_lmReplayCineCam') && rfJs.includes('(!LM.play || (typeof lmIsReplayConn === \'function\' && lmIsReplayConn(LM)))') && rfJs.includes('window._lmEvReplayOn') &&
        rsJs.includes('RS.cine.onDispose') && rsJs.includes('_lmReplayCineCam = null') &&
        ruiJs.includes("Ldr.load('replayStudioCine'") && ruiJs.includes('isRecorderBusy'));
}

/* 10. Audit C02, C06, C09, C11, C12 behavioral guards */
{
    /* C02: Live session (mixed replay + a live multibox unit: the units keep their own live sockets)
     * must do ZERO drawImage calls and ZERO canvas allocations */
    const liveEnv = loadCineVm(true);
    (liveEnv.ctx['spects'] as unknown[]).push({ player: true, playerCellIDs: [7] });
    const host = (liveEnv.ctx['document'] as { createElement: (t: string) => unknown }).createElement('div');
    const allocBefore = liveEnv.tracked.canvasAlloc;
    const drawBefore = liveEnv.tracked.drawCalls;
    liveEnv.cine.mount(host);
    liveEnv.cine.paint();
    const zeroLiveWork = liveEnv.tracked.canvasAlloc === allocBefore && liveEnv.tracked.drawCalls === drawBefore;

    /* C06: Strict import validation rejects out-of-range duration and outMs <= inMs */
    const badDur = (liveEnv.pure as { validateCineProject: (r: unknown, m: number, o?: unknown) => unknown }).validateCineProject({ v: 1, recDurMs: 999999, inMs: 0, outMs: 1000 }, 5000, { strict: true });
    const badRange = (liveEnv.pure as { validateCineProject: (r: unknown, m: number, o?: unknown) => unknown }).validateCineProject({ v: 1, recDurMs: 5000, inMs: 3000, outMs: 2000 }, 5000, { strict: true });

    /* C09 + C11 + C12: tainted game canvas rejected cleanly; shared recorder lock blocks concurrent capture; visibilitychange aborts export */
    const expEnv = loadCineVm(true);
    expEnv.tracked.gameTainted = true;
    const doc = expEnv.ctx['document'] as { createElement: (t: string) => unknown; hidden: boolean };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    const eHost = doc.createElement('div');
    expEnv.cine.mount(eHost);
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    if (expBtn) expBtn.click();
    const blockedTainted = !expEnv.cine.isBusy() && expEnv.tracked.warnCalls >= 1;

    expEnv.tracked.gameTainted = false;
    (expEnv.ctx['LMReplayStudio'] as { isRecorderBusy?: () => boolean }).isRecorderBusy = () => true;
    if (expBtn) expBtn.click();
    const blockedSharedLock = !expEnv.cine.isBusy();

    (expEnv.ctx['LMReplayStudio'] as { isRecorderBusy?: () => boolean }).isRecorderBusy = () => false;
    if (expBtn) expBtn.click();
    const startedNow = expEnv.cine.isBusy();
    doc.hidden = true;
    for (const r of expEnv.rafQueue.values()) r();
    const abortedOnHidden = !expEnv.cine.isBusy() && expEnv.tracked.downloads === 0;

    check('audit guards C02/C06/C09/C11/C12: zero canvas/draw work in mixed live+replay, strict import duration/interval checks, tainted game canvas blocked, shared recorder lock respected, hidden tab cancels',
        zeroLiveWork && badDur === null && badRange === null && blockedTainted && blockedSharedLock && startedNow && abortedOnHidden);
}

/* 11. Stop Preview restores paused state & Export from active Preview keeps pre-preview transport */
{
    const env = loadCineVm(true);
    let playCalls = 0, pauseCalls = 0;
    env.coreObj['play'] = (dir?: number) => {
        playCalls++;
        (env.coreObj['P'] as { playing: boolean; dir: number }).playing = true;
        if (dir) (env.coreObj['P'] as { dir: number }).dir = dir;
    };
    env.coreObj['pause'] = () => {
        pauseCalls++;
        (env.coreObj['P'] as { playing: boolean }).playing = false;
    };
    env.coreObj['seekTime'] = (t: number, autoPlay?: boolean) => {
        (env.coreObj['P'] as { _seekTarget: number; playing: boolean })._seekTarget = t;
        if (autoPlay) (env.coreObj['P'] as { playing: boolean }).playing = true;
    };
    (env.coreObj['P'] as { playing: boolean; dir: number; speed: number; inMs: number; outMs: number }).playing = false;
    (env.coreObj['P'] as { dir: number }).dir = -1;
    (env.coreObj['P'] as { speed: number }).speed = 2.0;
    (env.coreObj['P'] as { inMs: number }).inMs = 1200;
    (env.coreObj['P'] as { outMs: number }).outMs = 8200;

    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    const host = doc.createElement('div');
    env.cine.mount(host);
    const findBtn = (label: string) => btns.find((b) => String(b.textContent || '').includes(label));

    const prevBtn = findBtn('Preview');
    if (prevBtn) prevBtn.click();
    const playingDuringPreview = (env.coreObj['P'] as { playing: boolean }).playing;
    const stopBtn = findBtn('Stop');
    if (stopBtn) stopBtn.click();
    const p1 = env.coreObj['P'] as { playing: boolean; dir: number; speed: number; inMs: number; outMs: number };
    const restoredPausedAfterStop = !p1.playing && p1.dir === -1 && p1.speed === 2.0 && p1.inMs === 1200 && p1.outMs === 8200 && pauseCalls >= 1 && playCalls === 0;

    /* Start Export directly while Preview is active, then cancel -> pre-preview transport survives */
    const prevBtn2 = findBtn('Preview');
    if (prevBtn2) prevBtn2.click();
    const expBtn = findBtn('cineExportVideo');
    if (expBtn) expBtn.click();
    env.cine.cancel('stopped');
    const p2 = env.coreObj['P'] as { playing: boolean; dir: number; speed: number; inMs: number; outMs: number };
    const restoredPrePreviewAfterExport = !p2.playing && p2.dir === -1 && p2.speed === 2.0 && p2.inMs === 1200 && p2.outMs === 8200;

    check('preview/export state machine: Stop Preview pauses when originally paused & Export during Preview keeps pre-preview transport',
        playingDuringPreview && restoredPausedAfterStop && restoredPrePreviewAfterExport);
}

/* 12. Coordinated export clock policy (C24): smooth speed trim + fail-fast desync abort */
{
    const env = loadCineVm(true);
    let nowMs = 1000;
    (env.ctx['performance'] as { now: () => number }).now = () => nowMs;
    let seekCount = 0;
    env.coreObj['seekTime'] = (t: number) => {
        seekCount++;
        (env.coreObj['P'] as { _seekTarget: number })._seekTarget = t;
    };
    env.coreObj['tAt'] = () => 0; /* simulate drift */
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        }
        return node;
    };
    const host = doc.createElement('div');
    env.cine.mount(host);
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    if (expBtn) expBtn.click();
    const drainNextRaf = () => {
        const keys = Array.from(env.rafQueue.keys());
        const last = keys[keys.length - 1];
        if (last !== undefined) {
            const fn = env.rafQueue.get(last)!;
            env.rafQueue.delete(last);
            fn();
        }
    };
    /* beginCapture -> starts rec & schedules first tickFrame */
    drainNextRaf();
    const seeksAtCaptureStart = seekCount;
    nowMs = 1500; /* +500ms moderate drift -> gently speeds up replay without seekTime() or clock split */
    const drawsBeforeTrim = env.tracked.drawCalls;
    drainNextRaf();
    const speedAdjusted = (env.coreObj['P'] as { speed: number }).speed > 1.2 && env.tracked.drawCalls > drawsBeforeTrim && seekCount === 1;

    /* Mid-export P.ff blocking seek > 600ms aborts export cleanly with zero downloads */
    (env.coreObj['P'] as { ff: unknown }).ff = { pending: true };
    nowMs = 1600;
    drainNextRaf();
    nowMs = 2300; /* 700ms stuck in P.ff (> 600ms desync cap) */
    drainNextRaf();
    const abortedOnMidSeek = !env.cine.isBusy() && env.tracked.downloads === 0 && env.tracked.warnCalls >= 1;

    check('coordinated export clock (C24): smooth speed trim avoids seekTime(), blocking mid-export seek > 600ms aborts cleanly',
        seeksAtCaptureStart === 1 && speedAdjusted && abortedOnMidSeek);
}

/* 13. Audit C22/C23/C25/C26/C27: probe isolation, stale backup fix, identity tracking, 60fps capability, audio decoded limit */
{
    /* C25: sticky taint on failed probe does NOT poison subsequent valid export */
    const env = loadCineVm(true);
    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    const sels: Array<{ value: string; dispatch?(e: unknown): void; _ch?: Array<() => void>; addEventListener(ev: string, fn: () => void): void }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as { textContent: string; value: string; click(): void; _cbs?: Array<(ev: unknown) => void>; _ch?: Array<() => void>; addEventListener(ev: string, fn: (ev?: unknown) => void): void };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev?: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        } else if (tag === 'select') {
            node._ch = [];
            node.addEventListener = function (_ev: string, fn: () => void) { node._ch!.push(fn); };
            sels.push(node as unknown as typeof sels[number]);
        }
        return node;
    };
    const host = doc.createElement('div');
    env.cine.mount(host);
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    env.tracked.gameTainted = true;
    if (expBtn) expBtn.click();
    const blocked1 = !env.cine.isBusy();
    env.tracked.gameTainted = false;
    if (expBtn) expBtn.click();
    const recoveredAfterTaint = env.cine.isBusy();
    env.cine.cancel('reset');

    /* C27: failed MediaRecorder construction leaves NO stale backup from earlier attempt */
    (env.coreObj['P'] as { speed: number }).speed = 2.5;
    env.tracked.recCtorThrows = true;
    if (expBtn) expBtn.click();
    const failedCtorNotBusy = !env.cine.isBusy();
    env.tracked.recCtorThrows = false;
    (env.coreObj['P'] as { speed: number }).speed = 1.5;
    if (expBtn) expBtn.click();
    env.cine.cancel('done');
    const c27CurrentSpeedRestored = (env.coreObj['P'] as { speed: number }).speed === 1.5;

    /* C22: 60fps capability check warns on <48 fps & lifts/restores fpsLimit */
    (env.ctx['drawRender'] as { fps?: number }).fps = 30;
    (env.ctx['defaultmapsettings'] as { fpsLimit: number }).fpsLimit = 30;
    const warnBeforeFps = env.tracked.warnCalls;
    const fpsSel = sels[1];
    if (fpsSel && fpsSel._ch) {
        fpsSel.value = '60';
        fpsSel._ch.forEach((fn) => fn());
    }
    const warnedLowFps = env.tracked.warnCalls > warnBeforeFps;
    if (expBtn) expBtn.click();
    const liftedFpsLimitDuring60 = (env.ctx['defaultmapsettings'] as { fpsLimit: number }).fpsLimit === 0;
    /* a settings save during the export (a hotkey toggle, pagehide) stores the player's values:
     * lmSettingsUserView reads the override layer; a direct write of defaultmapsettings stored
     * the forced chat/names/fps limit as the player's for good */
    const savedView = (env.ctx['lmSettingsOverrideView'] as () => { fpsLimit: number; hideChat: boolean; noNames: boolean })();
    const forcedNotSaved = savedView.fpsLimit === 30 && savedView.hideChat === false &&
        (env.ctx['defaultmapsettings'] as { hideChat: boolean }).hideChat === true;
    check('privacy & fps limit during an export: forced through the override layer, a save meanwhile keeps the player\'s values',
        forcedNotSaved, JSON.stringify({ fpsLimit: savedView.fpsLimit, hideChat: savedView.hideChat }));
    env.cine.cancel('done');
    const restoredFpsLimit = (env.ctx['defaultmapsettings'] as { fpsLimit: number }).fpsLimit === 30;

    /* C23: identity-safe cell tracking rejects imposter / missing cell */
    const keysC23 = [{ sourceMs: 0, x: 100, y: 100, zoom: 1, easing: 'linear', followCellId: 77, followNick: 'Hero' }];
    const hitC23 = env.pure.evaluateCameraAt(keysC23, 0, { x: 0, y: 0, zoom: 1 }, null, (id, nk) => id === 77 && nk === 'Hero' ? { x: 320, y: 440 } : null);
    const missC23 = env.pure.evaluateCameraAt(keysC23, 0, { x: 0, y: 0, zoom: 1 }, null, () => null);
    const c23IdentitySafe = hitC23.x === 320 && hitC23.y === 440 && missC23.x === 100 && missC23.y === 100;

    /* C26: decoded audio byte budget and stereo channel cap present in compiled bundle */
    const cineJs = fs.readFileSync(path.join(ROOT, 'LMexpress', 'modules', 'replaystudio', 'replaystudio-cine.js'), 'utf8');
    const c26Guards = cineJs.includes('MAX_AUDIO_DECODED_BYTES') && cineJs.includes('MAX_AUDIO_CHANNELS');

    check('audit guards C22/C23/C25/C26/C27: isolated probe bitmap, clean early failure backup, 60fps capability & fpsLimit restore, identity-safe cell lock, decoded audio limits',
        blocked1 && recoveredAfterTaint && failedCtorNotBusy && c27CurrentSpeedRestored &&
        warnedLowFps && liftedFpsLimitDuring60 && restoredFpsLimit && c23IdentitySafe && c26Guards);
}

/* 14. Audit C28-C32: compositor FPS label, timeout/incomplete non-success, manual Cam mode selector, JSON recId confirmation, missing music warning */
void (async function () {
    const stored: Record<string, unknown> = {
        'wss://eu.arena:1:50': {
            v: 1, recId: 'wss://eu.arena:1:50', recDurMs: 20000, inMs: 0, outMs: 1000,
            cameraTrack: [], speedTrack: [], overlays: [],
            output: { preset: '1080p', fps: 60, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: true, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 },
            audio: { enabled: true, fileName: 'saved-track.mp3', trimMs: 0, fadeInMs: 600, fadeOutMs: 1200, gain: 0.85, mute: false, mixReplaySfx: false }
        }
    };
    const env = loadCineVm(true);
    let nowMs = 1000;
    (env.ctx['performance'] as { now: () => number }).now = () => nowMs;
    (env.ctx['lmUtil'] as { lsGetJson: () => unknown; lsSetJson: (k: string, v: unknown) => void }).lsGetJson = () => stored;
    (env.ctx['lmUtil'] as { lsSetJson: (k: string, v: unknown) => void }).lsSetJson = (_k: string, v: unknown) => {
        Object.assign(stored, v as Record<string, unknown>);
    };
    let confirmAnswer = false;
    const confirmPrompts: string[] = [];
    (env.ctx as { confirm?: (m: string) => boolean }).confirm = (m: string) => {
        confirmPrompts.push(m);
        return confirmAnswer;
    };
    const scheduledTimeouts: Array<() => void> = [];
    const origSetTimeout = env.ctx['setTimeout'] as (fn: () => void, ms: number) => number;
    (env.ctx as { setTimeout: (fn: () => void, ms: number) => number }).setTimeout = (fn: () => void, _ms: number) => {
        scheduledTimeouts.push(fn);
        return origSetTimeout(() => { }, 0);
    };
    (env.ctx['legendmod'] as { playerCells?: unknown[]; indexedCells?: Record<number, unknown> }).playerCells = [{ id: 88, name: 'Alice', isPlayerCell: true, x: 500, y: 600 }];

    const doc = env.ctx['document'] as { createElement: (t: string) => unknown };
    const origCreate = doc.createElement;
    const btns: Array<{ click(): void; textContent?: string }> = [];
    const sels: Array<{ value: string; options: Array<{ value: string }>; _ch?: Array<() => void>; addEventListener(ev: string, fn: () => void): void }> = [];
    const inputs: Array<{ type: string; accept?: string; files?: unknown[]; _ch?: Array<() => void>; addEventListener(ev: string, fn: () => void): void }> = [];
    const spans: Array<{ textContent: string }> = [];
    doc.createElement = function (tag: string) {
        const node = origCreate.call(this, tag) as {
            textContent: string; value: string; type: string; accept?: string; options: Array<{ value: string }>; files?: unknown[];
            appendChild(c: unknown): unknown; click(): void; _cbs?: Array<(ev: unknown) => void>; _ch?: Array<() => void>;
            addEventListener(ev: string, fn: (ev?: unknown) => void): void;
        };
        if (tag === 'button') {
            node._cbs = [];
            node.addEventListener = function (_ev: string, fn: (ev?: unknown) => void) { node._cbs!.push(fn); };
            node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
            btns.push(node);
        } else if (tag === 'select') {
            node._ch = [];
            node.options = [];
            const baseApp = node.appendChild;
            node.appendChild = function (c: unknown) { node.options.push(c as { value: string }); return baseApp.call(this, c); };
            node.addEventListener = function (_ev: string, fn: () => void) { node._ch!.push(fn); };
            sels.push(node);
        } else if (tag === 'input') {
            node._ch = [];
            node.addEventListener = function (_ev: string, fn: () => void) { node._ch!.push(fn); };
            inputs.push(node);
        } else if (tag === 'span') {
            spans.push(node);
        }
        return node;
    };

    const host = doc.createElement('div');
    env.cine.mount(host);
    const infoSpan = spans[spans.length - 1];

    /* C32: missing music clearly surfaced in info span and warned on export */
    const c32InfoShown = String(infoSpan ? infoSpan.textContent : '').includes('cineMusicMissingInfo');
    const warnsBeforeMusicExp = env.tracked.warnCalls;
    const expBtn = btns.find((b) => String(b.textContent || '').includes('cineExportVideo'));
    if (expBtn) expBtn.click();
    const c32WarnOnExport = env.tracked.warnCalls > warnsBeforeMusicExp;

    /* C29: safety timeout firing before endpoint aborts cleanly without downloading */
    const drainLastRaf = () => {
        const ks = Array.from(env.rafQueue.keys());
        const id = ks[ks.length - 1];
        if (id !== undefined) {
            const fn = env.rafQueue.get(id)!;
            env.rafQueue.delete(id);
            fn();
        }
    };
    drainLastRaf(); /* beginCapture starts recorder and schedules safety timeout */
    if (scheduledTimeouts.length) scheduledTimeouts[scheduledTimeouts.length - 1]();
    const c29TimeoutAbortedCleanly = !env.cine.isBusy() && env.tracked.downloads === 0;

    /* C28: completed 60fps export reports compositor FPS wording rather than encoded FPS */
    const OrigMR = env.ctx['MediaRecorder'] as { new(s: unknown, o: unknown): { state: string; ondataavailable?: ((e: unknown) => void) | null; onstop?: (() => void) | null; start(): void; stop(): void } };
    let lastRec: { ondataavailable?: ((e: unknown) => void) | null; onstop?: (() => void) | null; stop(): void } | null = null;
    let terminalBytes = 128;
    env.ctx['MediaRecorder'] = class extends OrigMR {
        constructor(s: unknown, o: unknown) {
            super(s, o);
            lastRec = this;
        }
        override stop() {
            if (this.ondataavailable && terminalBytes) this.ondataavailable({ data: new Blob([new Uint8Array(terminalBytes)]) });
            super.stop();
        }
    };
    nowMs = 2000;
    if (expBtn) expBtn.click();
    drainLastRaf(); /* beginCapture -> first tickFrame */
    nowMs = 2400;
    drainLastRaf(); /* draw frame 1 (<45 compositor fps on 1s clip) */
    nowMs = 3100; /* >= outTotalMs (1000ms) -> clean completion */
    drainLastRaf();
    void lastRec;
    const c28CompFpsLabel = !env.cine.isBusy() && env.tracked.downloads === 1 &&
        String(infoSpan ? infoSpan.textContent : '').includes('cineCompositorFps');

    /* INT-RUNTIME-03: endpoint alone is not success; a failed handoff releases its URL. */
    const completeExport = (start: number) => {
        nowMs = start;
        if (expBtn) expBtn.click();
        drainLastRaf();
        nowMs = start + 400;
        drainLastRaf();
        nowMs = start + 1100;
        drainLastRaf();
    };
    // A duplicated terminal notification must not repeat download or affect the next job.
    const oldStop = (lastRec as unknown as { onstop: () => void }).onstop;
    oldStop();
    check('cinematic duplicate terminal callback is inert', !env.cine.isBusy() && env.tracked.downloads === 1);
    nowMs = 3500;
    if (expBtn) expBtn.click();
    drainLastRaf();
    oldStop();
    check('cinematic obsolete terminal callback preserves replacement export', env.cine.isBusy() && env.tracked.downloads === 1);
    if (scheduledTimeouts.length) scheduledTimeouts[scheduledTimeouts.length - 1]();
    // The animation-frame closures of an obsolete job cannot cancel its replacement.
    const queuedFrame = () => Array.from(env.rafQueue.values()).at(-1)!;
    nowMs = 3550;
    if (expBtn) expBtn.click();
    const oldBegin = queuedFrame();
    env.cine.cancel('stopped');
    if (expBtn) expBtn.click();
    drainLastRaf();
    oldBegin();
    check('cinematic stale beginCapture preserves replacement export', env.cine.isBusy() && env.tracked.downloads === 1);
    env.cine.cancel('stopped');
    if (expBtn) expBtn.click();
    drainLastRaf();
    const oldTick = queuedFrame();
    env.cine.cancel('stopped');
    if (expBtn) expBtn.click();
    drainLastRaf();
    oldTick();
    check('cinematic stale tickFrame preserves replacement export', env.cine.isBusy() && env.tracked.downloads === 1);
    env.cine.cancel('stopped');
    terminalBytes = 0;
    const warnBeforeEmpty = env.tracked.warnCalls;
    completeExport(4000);
    check('cinematic terminal empty recording reports failure without download',
        !env.cine.isBusy() && env.tracked.downloads === 1 &&
        env.tracked.warnCalls > warnBeforeEmpty &&
        String(infoSpan.textContent).includes('cineExportFailed'));
    terminalBytes = 128;
    const createBeforeFailure = doc.createElement;
    let revoked = 0;
    (env.ctx['URL'] as { revokeObjectURL(u: string): void }).revokeObjectURL = () => { revoked++; };
    doc.createElement = function (tag: string) {
        const node = createBeforeFailure.call(this, tag) as { click(): void };
        if (tag === 'a') node.click = () => { throw new Error('injected download failure'); };
        return node;
    };
    completeExport(6000);
    check('cinematic rejected download reports failure and revokes acquired URL',
        !env.cine.isBusy() && env.tracked.downloads === 1 && revoked === 1 &&
        String(infoSpan.textContent).includes('cineExportFailed'));
    doc.createElement = createBeforeFailure;
    completeExport(8000);
    check('cinematic export can restart after empty and rejected downloads',
        !env.cine.isBusy() && env.tracked.downloads === 2 &&
        String(infoSpan.textContent).includes('cineDone'));

    /* C30: manual + Cam Key defaults to Fixed, and supports Track Cell / Recorded explicitly */
    const camModeSel = sels.find((s) => s.options.some((o) => o.value === 'track'))!;
    const addCamBtn = btns.find((b) => String(b.textContent || '').includes('cineAddCam'))!;
    const key = 'wss://eu.arena:1:50';
    (stored[key] as { cameraTrack: unknown[] }).cameraTrack = [];
    camModeSel.value = 'fixed';
    addCamBtn.click();
    const fixedKey = (stored[key] as { cameraTrack: Array<{ followCam?: boolean; followCellId?: number }> }).cameraTrack[0];
    camModeSel.value = 'track';
    addCamBtn.click();
    const trackKey = (stored[key] as { cameraTrack: Array<{ followCam?: boolean; followCellId?: number; followNick?: string }> }).cameraTrack[1];
    camModeSel.value = 'recorded';
    addCamBtn.click();
    const recKey = (stored[key] as { cameraTrack: Array<{ followCam?: boolean; followCellId?: number }> }).cameraTrack[2];
    const c30ModesExplicit = !fixedKey.followCam && !fixedKey.followCellId &&
        trackKey.followCellId === 88 && trackKey.followNick === 'Alice' && !trackKey.followCam &&
        recKey.followCam === true && !recKey.followCellId;

    /* C31: JSON import with different recId rejects without confirmation and imports when confirmed */
    const jsonInp = inputs.find((i) => String(i.accept || '').includes('.json'))!;
    const foreignJson = JSON.stringify({
        v: 1, recId: 'wss://other.arena:99', recDurMs: 20000, inMs: 100, outMs: 4200,
        cameraTrack: [], speedTrack: [], overlays: [],
        output: { preset: '720p', fps: 30, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: true, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 },
        audio: { enabled: false, fileName: '', trimMs: 0, fadeInMs: 600, fadeOutMs: 1200, gain: 0.85, mute: false, mixReplaySfx: false }
    });
    confirmAnswer = false;
    jsonInp.files = [{ size: foreignJson.length, text: () => Promise.resolve(foreignJson) }];
    if (jsonInp._ch) jsonInp._ch.forEach((f) => f());
    await new Promise((r) => origSetTimeout(() => r(undefined), 10));
    const rejectedForeign = (stored[key] as { outMs: number }).outMs === 1000 && confirmPrompts.length === 1;
    confirmAnswer = true;
    jsonInp.files = [{ size: foreignJson.length, text: () => Promise.resolve(foreignJson) }];
    if (jsonInp._ch) jsonInp._ch.forEach((f) => f());
    await new Promise((r) => origSetTimeout(() => r(undefined), 10));
    const acceptedForeignConfirmed = (stored[key] as { outMs: number; recId: string }).outMs === 4200 &&
        (stored[key] as { recId: string }).recId === key && confirmPrompts.length === 2;

    check('audit guards C28-C32: compositor FPS wording, timeout non-success, explicit Cam modes, confirmed recId import, missing music alert',
        c32InfoShown && c32WarnOnExport && c29TimeoutAbortedCleanly && c28CompFpsLabel &&
        c30ModesExplicit && rejectedForeign && acceptedForeignConfirmed);

    /* #146 LM-B29: content digest prevents same-(name,size,duration) collisions and rejects unverified legacy filename match */
    const audInp = inputs.find((i) => String(i.accept || '').includes('audio'))!;
    const undoBtn = btns.find((b) => String(b.textContent || '') === '\u21b6')!;
    const redoBtn = btns.find((b) => String(b.textContent || '') === '\u21b7')!;
    const mkAudFile = (name: string, fill: number, size = 111) => {
        const bytes = new Uint8Array(size);
        bytes.fill(fill);
        return { name, size, lastModified: 1000, arrayBuffer: () => Promise.resolve(bytes.buffer) };
    };
    (env.ctx as { AudioContext?: unknown }).AudioContext = class {
        decodeAudioData() { return Promise.resolve({ duration: 4, length: 176400, numberOfChannels: 2, sampleRate: 44100 }); }
        createBufferSource() { return { buffer: null, connect() { }, start() { }, stop() { } }; }
        createGain() { return { gain: { value: 1, setValueAtTime() { }, linearRampToValueAtTime() { } }, connect() { } }; }
        createMediaStreamDestination() { return { stream: { getAudioTracks: () => [] } }; }
        close() { return Promise.resolve(); }
    };
    audInp.files = [mkAudFile('sameTrack.wav', 1, 111)];
    if (audInp._ch) audInp._ch.forEach((f) => f());
    await new Promise((r) => origSetTimeout(() => r(undefined), 15));
    const afterA = Object.assign({}, (stored[key] as { audio: { fileName: string; assetSig?: string } }).audio);
    audInp.files = [mkAudFile('sameTrack.wav', 2, 111)];
    if (audInp._ch) audInp._ch.forEach((f) => f());
    await new Promise((r) => origSetTimeout(() => r(undefined), 15));
    const afterB = Object.assign({}, (stored[key] as { audio: { fileName: string; assetSig?: string } }).audio);
    const expectedSig = (fill: number) => 'sha256:' + crypto.createHash('sha256').update(Buffer.alloc(111, fill)).digest('hex') + ':111';
    check('RA-11-03 fallback SHA256 agrees with Node oracle', afterA.assetSig === expectedSig(1) && afterB.assetSig === expectedSig(2));
    undoBtn.click();
    const undoMetaA = Object.assign({}, (stored[key] as { audio: { fileName: string; assetSig?: string } }).audio);
    const undoShowsMissing = String(infoSpan ? infoSpan.textContent : '').includes('cineMusicMissingInfo');
    const warnsBeforeUndoExp = env.tracked.warnCalls;
    if (expBtn) expBtn.click();
    const undoExpWarned = env.tracked.warnCalls > warnsBeforeUndoExp;
    drainLastRaf();
    if (scheduledTimeouts.length) scheduledTimeouts[scheduledTimeouts.length - 1]();
    redoBtn.click();
    const redoMatchesB = !String(infoSpan ? infoSpan.textContent : '').includes('cineMusicMissingInfo') &&
        (stored[key] as { audio: { fileName: string } }).audio.fileName === 'sameTrack.wav';
    /* Legacy JSON without assetSig sharing same filename rejects auto-bind when declined */
    const legacyNoSigJson = JSON.stringify({
        v: 1, recId: key, recDurMs: 20000, inMs: 0, outMs: 4200,
        cameraTrack: [], speedTrack: [], overlays: [],
        output: { preset: '720p', fps: 30, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: true, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 },
        audio: { enabled: true, fileName: 'sameTrack.wav', trimMs: 0, fadeInMs: 600, fadeOutMs: 1200, gain: 0.85, mute: false, mixReplaySfx: false }
    });
    confirmAnswer = false;
    jsonInp.files = [{ size: legacyNoSigJson.length, text: () => Promise.resolve(legacyNoSigJson) }];
    if (jsonInp._ch) jsonInp._ch.forEach((f) => f());
    await new Promise((r) => origSetTimeout(() => r(undefined), 15));
    const legacyDeclinedMissing = String(infoSpan ? infoSpan.textContent : '').includes('cineMusicMissingInfo');
    const b29Ok = afterA.fileName === 'sameTrack.wav' && !!afterA.assetSig && afterB.fileName === 'sameTrack.wav' &&
        !!afterB.assetSig && afterA.assetSig !== afterB.assetSig &&
        undoMetaA.fileName === 'sameTrack.wav' && undoShowsMissing && undoExpWarned && redoMatchesB && legacyDeclinedMissing;
    if (!b29Ok) console.log('LM-B29 diag:', JSON.stringify({ afterA, afterB, undoMetaA, undoShowsMissing, undoExpWarned, redoMatchesB, legacyDeclinedMissing, info: infoSpan ? infoSpan.textContent : '', busy: env.cine.isBusy() }));
    check('audit guard LM-B29: content digest prevents same-name/size/duration collisions and legacy import declines unverified filename match', b29Ok);

    // Same import with an unavailable WebCrypto backend still produces the canonical digest.
    env.ctx['crypto'] = { subtle: { digest: () => Promise.reject(new Error('unsupported')) } };
    audInp.files = [mkAudFile('sameTrack.wav', 2, 111)];
    if (audInp._ch) audInp._ch.forEach((f) => f());
    await new Promise((r) => origSetTimeout(() => r(undefined), 15));
    check('RA-11-03 rejected WebCrypto falls back to the same canonical identity',
        (stored[key] as { audio: { assetSig?: string } }).audio.assetSig === expectedSig(2));
    let closed = 0;
    env.ctx['AudioContext'] = class {
        decodeAudioData() { throw new Error('injected sync decode refusal'); }
        close() { closed++; return Promise.reject(new Error('injected close refusal')); }
    };
    const warnsBeforeDecode = env.tracked.warnCalls;
    audInp.files = [mkAudFile('failed.wav', 3, 111)];
    if (audInp._ch) audInp._ch.forEach((f) => f());
    await new Promise((r) => origSetTimeout(() => r(undefined), 15));
    check('RA-11-03 synchronous decode and rejected close settle without replacing current audio',
        closed === 1 && env.tracked.warnCalls > warnsBeforeDecode &&
        (stored[key] as { audio: { assetSig?: string } }).audio.assetSig === expectedSig(2));

    /* 15. Interactive timeline seek/selection, manual Speed key, Keyframe inspector, Audio mix controls, Scoped shortcuts & Bounds warning */
    {
        const stored15: Record<string, unknown> = {
            'wss://eu.arena:1:50': {
                v: 1, recId: 'wss://eu.arena:1:50', recDurMs: 20000, inMs: 0, outMs: 10000,
                cameraTrack: [], speedTrack: [], overlays: [],
                output: { preset: '1080p', fps: 30, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: true, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 },
                audio: { enabled: true, fileName: 'mix.wav', trimMs: 0, fadeInMs: 600, fadeOutMs: 1200, gain: 0.85, mute: false, mixReplaySfx: false }
            }
        };
        const env15 = loadCineVm(true);
        (env15.ctx['lmUtil'] as { lsGetJson: () => unknown; lsSetJson: (k: string, v: unknown) => void }).lsGetJson = () => stored15;
        (env15.ctx['lmUtil'] as { lsSetJson: (k: string, v: unknown) => void }).lsSetJson = (_k: string, v: unknown) => {
            Object.assign(stored15, v as Record<string, unknown>);
        };
        let playheadMs = 2000;
        let seekedMs = -1;
        let seekResumeArg: unknown = 'unset';
        env15.coreObj['tAt'] = () => playheadMs;
        env15.coreObj['seekTime'] = (ms: number, res?: boolean) => { seekedMs = ms; seekResumeArg = res; playheadMs = ms; };

        const doc15 = env15.ctx['document'] as { createElement: (t: string) => unknown };
        const origCreate15 = doc15.createElement;
        const btns15: Array<{ click(): void; textContent?: string; className?: string }> = [];
        const sels15: Array<{ value: string; options: Array<{ value: string }>; _ch?: Array<() => void>; addEventListener(ev: string, fn: () => void): void }> = [];
        const inputs15: Array<{ type: string; value: string; min?: string; max?: string; _ch?: Array<() => void>; addEventListener(ev: string, fn: () => void): void }> = [];
        const divs15: Array<{ className: string; textContent: string; style: Record<string, string>; _cbs?: Record<string, Array<(ev: unknown) => void>>; getBoundingClientRect?: () => { left: number; width: number }; addEventListener(ev: string, fn: (ev: unknown) => void): void }> = [];
        doc15.createElement = function (tag: string) {
            const node = origCreate15.call(this, tag) as {
                textContent: string; className: string; style: Record<string, string>; value: string; type: string;
                min?: string; max?: string; options: Array<{ value: string }>;
                appendChild(c: unknown): unknown; click(): void; _cbs?: Record<string, Array<(ev: unknown) => void>>; _ch?: Array<() => void>;
                addEventListener(ev: string, fn: (ev?: unknown) => void): void; getBoundingClientRect?: () => { left: number; width: number };
            };
            if (tag === 'button') {
                const cbs: Array<(ev: unknown) => void> = [];
                node.addEventListener = function (_ev: string, fn: (ev?: unknown) => void) { cbs.push(fn); };
                node.click = function () { cbs.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
                btns15.push(node);
            } else if (tag === 'select') {
                node._ch = [];
                node.options = [];
                const baseApp = node.appendChild;
                node.appendChild = function (c: unknown) { node.options.push(c as { value: string }); return baseApp.call(this, c); };
                node.addEventListener = function (_ev: string, fn: () => void) { node._ch!.push(fn); };
                sels15.push(node);
            } else if (tag === 'input') {
                node._ch = [];
                node.addEventListener = function (_ev: string, fn: () => void) { node._ch!.push(fn); };
                inputs15.push(node);
            } else if (tag === 'div') {
                node._cbs = {};
                node.addEventListener = function (ev: string, fn: (ev?: unknown) => void) {
                    (node._cbs![ev] = node._cbs![ev] || []).push(fn);
                };
                divs15.push(node);
            }
            return node;
        };

        const host15 = doc15.createElement('div');
        env15.cine.mount(host15);
        const key15 = 'wss://eu.arena:1:50';

        /* Timeline seek by click */
        const trackDiv = divs15.find((d) => d.className === 'lm-rs-track')!;
        trackDiv.getBoundingClientRect = () => ({ left: 10, width: 200 });
        trackDiv._cbs!['click']?.forEach((fn) => fn({ clientX: 110, preventDefault() { }, stopPropagation() { } }));
        const timelineSeekOk = seekedMs === 10000 && seekResumeArg === undefined;

        /* Manual + Speed key and inspector speed/nudge edits */
        const addSpeedBtn = btns15.find((b) => String(b.textContent || '') === 'cineAddSpeed')!;
        addSpeedBtn.click();
        const speedAdded = ((stored15[key15] as { speedTrack: Array<{ sourceMs: number; speed: number }> }).speedTrack || []).length === 1;
        const speedNumInp = inputs15.filter((i) => i.type === 'number').slice(-1)[0];
        speedNumInp.value = '2.5';
        speedNumInp._ch!.forEach((f) => f());
        const speedEdited = (stored15[key15] as { speedTrack: Array<{ speed: number }> }).speedTrack[0].speed === 2.5;
        const nudgeNextBtn = btns15.find((b) => String(b.textContent || '') === 'cineSelNudgeNext')!;
        nudgeNextBtn.click();
        const nudgedOk = (stored15[key15] as { speedTrack: Array<{ sourceMs: number }> }).speedTrack[0].sourceMs === 10200;

        /* Audio mix inputs (Gain, Trim, Fade In, Fade Out) */
        const numInputs = inputs15.filter((i) => i.type === 'number');
        const audGainInp = numInputs[0], audTrimInp = numInputs[1], audInInp = numInputs[2], audOutInp = numInputs[3];
        audGainInp.value = '120'; audGainInp._ch!.forEach((f) => f());
        audTrimInp.value = '2.5'; audTrimInp._ch!.forEach((f) => f());
        audInInp.value = '900'; audInInp._ch!.forEach((f) => f());
        audOutInp.value = '1500'; audOutInp._ch!.forEach((f) => f());
        const audMix = (stored15[key15] as { audio: { gain: number; trimMs: number; fadeInMs: number; fadeOutMs: number } }).audio;
        const audioMixOk = Math.abs(audMix.gain - 1.2) < 1e-6 && audMix.trimMs === 2500 && audMix.fadeInMs === 900 && audMix.fadeOutMs === 1500;

        /* #272: the editor's keys are Hotkeys window commands (RS.cine.key: add camera key, the 1 s nudge, delete key),
         * run only while the editor is shown; the editor binds no key of its own */
        const wrapKeys = divs15.some((d) => !!d._cbs && !!d._cbs['keydown']);
        const cineKey = (a: string): boolean => (env15.cine as unknown as { key(a: string): boolean }).key(a);
        const hostEl15 = host15 as unknown as { isConnected?: boolean; getClientRects?: () => { length: number } };
        hostEl15.isConnected = false;
        const hiddenNoop = !cineKey('addKey') && (stored15[key15] as { cameraTrack: unknown[] }).cameraTrack.length === 0;
        hostEl15.isConnected = true;
        hostEl15.getClientRects = () => ({ length: 1 });
        const dr15 = env15.ctx['drawRender'] as { camX: number; camY: number };
        dr15.camX = 9500; dr15.camY = 200; /* beyond [-7000..7000] map bounds -> triggers out-of-bounds warning */
        let keyPrevented = 0;
        if (cineKey('addKey')) keyPrevented++;
        const camAddedByKey = (stored15[key15] as { cameraTrack: Array<{ sourceMs: number; x: number; easing: string }> }).cameraTrack.length === 1;
        const covDiv = divs15.find((d) => String(d.textContent || '') === 'cineOutOfBounds')!;
        const covWarnShown = covDiv.style['display'] === '';
        /* Easing selector edits selected cam key */
        const easeSel = sels15.find((s) => s.options.some((o) => o.value === 'cubic'))!;
        easeSel.value = 'cubic';
        easeSel._ch!.forEach((f) => f());
        const easeUpdated = (stored15[key15] as { cameraTrack: Array<{ easing: string }> }).cameraTrack[0].easing === 'cubic';
        /* no key listener of its own: a hidden editor and an unknown action do nothing */
        const inputIgnored = !wrapKeys && hiddenNoop && !cineKey('nope') && (stored15[key15] as { cameraTrack: unknown[] }).cameraTrack.length === 1;
        /* the large nudge moves the key -1000 ms */
        if (cineKey('nudgeBackBig')) keyPrevented++;
        const keyNudged = (stored15[key15] as { cameraTrack: Array<{ sourceMs: number }> }).cameraTrack[0].sourceMs === 9000;
        /* delete removes selected camera key and hides bounds warning */
        if (cineKey('deleteKey')) keyPrevented++;
        const keyDeleted = (stored15[key15] as { cameraTrack: unknown[] }).cameraTrack.length === 0;
        const covWarnCleared = covDiv.style['display'] === 'none';

        const ok15 = timelineSeekOk && speedAdded && speedEdited && nudgedOk && audioMixOk &&
            camAddedByKey && covWarnShown && easeUpdated && inputIgnored && keyNudged && keyDeleted && covWarnCleared && keyPrevented >= 3;
        if (!ok15) console.log('Editor test 15 diag:', JSON.stringify({ timelineSeekOk, speedAdded, speedEdited, nudgedOk, audioMixOk, camAddedByKey, covWarnShown, easeUpdated, inputIgnored, keyNudged, keyDeleted, covWarnCleared, keyPrevented }));
        check('editor controls: interactive timeline seek, manual speed key, keyframe easing/nudge/delete, audio mix fields, scoped shortcuts & bounds warning', ok15);
    }

    /* 16. #146 INT-RUNTIME-03 / LM-B55: empty Blob export fails cleanly without success toast, and seekFailed blocks capture startup */
    {
        const env16 = loadCineVm(true);
        let nowMs = 1000;
        (env16.ctx['performance'] as { now: () => number }).now = () => nowMs;
        env16.ctx['Blob'] = function () { return { size: 0 }; };
        const toasts16 = env16.tracked.toasts;
        const doc16 = env16.ctx['document'] as { createElement: (t: string) => unknown };
        const origCreate16 = doc16.createElement;
        const btns16: Array<{ click(): void; textContent?: string }> = [];
        doc16.createElement = function (tag: string) {
            const node = origCreate16.call(this, tag) as { textContent: string; click(): void; _cbs?: Array<(ev: unknown) => void>; addEventListener(ev: string, fn: (ev: unknown) => void): void };
            if (tag === 'button') {
                node._cbs = [];
                node.addEventListener = function (_ev: string, fn: (ev: unknown) => void) { node._cbs!.push(fn); };
                node.click = function () { node._cbs!.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
                btns16.push(node);
            }
            return node;
        };
        const runRafs = () => { const fns = [...env16.rafQueue.values()]; env16.rafQueue.clear(); fns.forEach((f) => f()); };
        env16.cine.mount(doc16.createElement('div'));
        const expBtn16 = btns16.find((b) => String(b.textContent || '').includes('cineExportVideo'))!;
        expBtn16.click();
        runRafs();
        nowMs += 20001;
        runRafs();
        const emptyNoSuccess = env16.tracked.downloads === 0 &&
            toasts16.every((t) => t.k !== 'success') &&
            toasts16.some((t) => t.text.includes('cineExportFailed'));
        (env16.coreObj['P'] as { seekFailed?: boolean }).seekFailed = true;
        expBtn16.click();
        runRafs();
        const seekFailBlocked = !env16.cine.isBusy() && toasts16.some((t) => t.text === 'recNoSup');
        check('#146 INT-RUNTIME-03 / LM-B55: empty Blob export reports failure without recSaved; seekFailed aborts capture startup',
            emptyNoSuccess && seekFailBlocked, JSON.stringify({ emptyNoSuccess, seekFailBlocked, toasts16, downloads: env16.tracked.downloads }));
    }

    /* 17. C33 codec fallback across MediaRecorder ctor rejections + C34 soundtrack failure notifications */
    {
        const env17 = loadCineVm(true);
        const doc17 = env17.ctx['document'] as { createElement(t: string): Record<string, unknown> };
        const origCreate17 = doc17.createElement;
        const btns17: Array<{ click(): void; textContent?: string }> = [];
        const inputs17: Array<{ accept?: string; files?: unknown[]; _ch?: Array<() => void> }> = [];
        doc17.createElement = function (tag: string) {
            const n = origCreate17.call(this, tag) as { textContent?: string; accept?: string; _cbs?: Array<(ev: unknown) => void>; _ch?: Array<() => void>; click(): void; addEventListener(e: string, f: (ev: unknown) => void): void };
            if (tag === 'button') {
                n._cbs = [];
                n.addEventListener = function (_e: string, f: (ev: unknown) => void) { n._cbs!.push(f); };
                n.click = function () { n._cbs!.forEach((f) => f({ type: 'click', preventDefault() { }, stopPropagation() { } })); };
                btns17.push(n);
            } else if (tag === 'input') {
                n._ch = [];
                n.addEventListener = function (_e: string, f: (ev?: unknown) => void) { n._ch!.push(() => f()); };
                inputs17.push(n);
            }
            return n;
        };
        const triedMimes: string[] = [];
        const startedMimes: string[] = [];
        const OrigMR17 = env17.ctx['MediaRecorder'] as { new(s: unknown, o?: { mimeType?: string }): { state: string; start(): void; stop(): void } };
        env17.ctx['MediaRecorder'] = class extends OrigMR17 {
            _mime17 = '';
            static isTypeSupported(m: string) { return m === 'video/mp4;codecs=avc1' || m === 'video/webm;codecs=vp9' || m === 'video/webm;codecs=vp8'; }
            constructor(s: unknown, o?: { mimeType?: string }) {
                super(s, o);
                this._mime17 = o && o.mimeType ? o.mimeType : '(default)';
                triedMimes.push(this._mime17);
                if (this._mime17 === 'video/mp4;codecs=avc1') throw new Error('ctor rejected avc1');
            }
            override start() {
                startedMimes.push(this._mime17);
                if (this._mime17 === 'video/webm;codecs=vp9') throw new Error('start rejected vp9');
                super.start();
            }
        };
        env17.cine.mount(doc17.createElement('div'));
        const expBtn17 = btns17.find((b) => String(b.textContent || '').includes('cineExportVideo'))!;
        expBtn17.click();
        const rafs17 = Array.from(env17.rafQueue.values());
        env17.rafQueue.clear();
        rafs17.forEach((f) => f());
        const c33FallbackOk = env17.cine.isBusy() &&
            triedMimes[0] === 'video/mp4;codecs=avc1' &&
            triedMimes[1] === 'video/webm;codecs=vp9' &&
            triedMimes[2] === 'video/webm;codecs=vp8' &&
            startedMimes.join(',') === 'video/webm;codecs=vp9,video/webm;codecs=vp8';
        env17.cine.cancel();

        /* C34: import real soundtrack so activeMusicBuffer(proj) is active, then force AudioContext ctor failure on export */
        const stored17: Record<string, unknown> = {};
        (env17.ctx['lmUtil'] as { lsGetJson(k: string): unknown; lsSetJson(k: string, v: unknown): void }).lsGetJson = () => stored17;
        (env17.ctx['lmUtil'] as { lsSetJson(k: string, v: unknown): void }).lsSetJson = (_k, v) => { Object.assign(stored17, v as Record<string, unknown>); };
        let throwExportAudio = false;
        env17.ctx['AudioContext'] = function () {
            if (throwExportAudio) throw new Error('AudioContext disabled on export');
            return {
                decodeAudioData: () => Promise.resolve({ duration: 4, length: 176400, numberOfChannels: 2, sampleRate: 44100 }),
                close: () => Promise.resolve()
            };
        };
        const audInp17 = inputs17.find((i) => String(i.accept || '').includes('audio'))!;
        const wavBytes = new Uint8Array(64);
        wavBytes.fill(7);
        audInp17.files = [{ name: 'track.wav', size: 64, lastModified: 1, arrayBuffer: () => Promise.resolve(wavBytes.buffer) }];
        if (audInp17._ch) audInp17._ch.forEach((f) => f());
        await new Promise((r) => setTimeout(r, 20));
        throwExportAudio = true;
        const toastsBefore17 = env17.tracked.toasts.length;
        expBtn17.click();
        const newToasts17 = env17.tracked.toasts.slice(toastsBefore17);
        const c34WarnedOk = newToasts17.some((t) => t.k === 'warning' && t.text === 'cineMusicMissingInfo');
        if (env17.cine.isBusy()) env17.cine.cancel();
        check('#145 C33 + C34: codec fallback recovers across constructor rejection & soundtrack init failures surface warning',
            c33FallbackOk && c34WarnedOk, JSON.stringify({ c33FallbackOk, triedMimes, c34WarnedOk, newToasts17 }));
    }

    /* 18. C35 recorded-area warning + C36 marker pool reuse (preserves focus) + C37 timeline zoom & direct drag */
    {
        const env18 = loadCineVm(true);
        const stored18: Record<string, unknown> = {};
        (env18.ctx['lmUtil'] as { lsGetJson(): unknown; lsSetJson(k: string, v: unknown): void }).lsGetJson = () => stored18;
        (env18.ctx['lmUtil'] as { lsSetJson(k: string, v: unknown): void }).lsSetJson = (_k, v) => { Object.assign(stored18, v as Record<string, unknown>); };
        let playheadMs = 10000;
        const winListeners: Record<string, Array<(e: unknown) => void>> = {};
        (env18.ctx as Record<string, unknown>)['addEventListener'] = (ev: string, fn: (e: unknown) => void) => {
            (winListeners[ev] = winListeners[ev] || []).push(fn);
        };
        (env18.ctx as Record<string, unknown>)['removeEventListener'] = (ev: string, fn: (e: unknown) => void) => {
            const a = winListeners[ev]; if (a) { const i = a.indexOf(fn); if (i !== -1) a.splice(i, 1); }
        };
        env18.coreObj['REC'] = { key: 'wss://eu', n: 2, endT: 20000, side: 14000, marks: [] };
        env18.coreObj['tAt'] = () => playheadMs;
        env18.coreObj['seekTime'] = (ms: number) => { playheadMs = ms; };
        const doc18 = env18.ctx['document'] as { createElement(t: string): Record<string, unknown>; activeElement: unknown };
        const origCreate18 = doc18.createElement;
        const btns18: Array<{ textContent?: string; className?: string; disabled?: boolean; style: Record<string, string>; click(): void; _cbs?: Record<string, Array<(ev?: unknown) => void>> }> = [];
        const divs18: Array<{ className: string; textContent: string; style: Record<string, string>; _cbs?: Record<string, Array<(ev: unknown) => void>>; getBoundingClientRect?: () => { left: number; width: number } }> = [];
        const spans18: Array<{ className: string; textContent: string }> = [];
        let createdMarkerCount = 0;
        doc18.createElement = function (tag: string) {
            const n = origCreate18.call(this, tag) as {
                textContent: string; className: string; style: Record<string, string>;
                click(): void; _cbs?: Record<string, Array<(ev?: unknown) => void>>;
                addEventListener(e: string, f: (ev?: unknown) => void): void; getBoundingClientRect?: () => { left: number; width: number };
            };
            n._cbs = {};
            n.addEventListener = function (e: string, f: (ev?: unknown) => void) { (n._cbs![e] = n._cbs![e] || []).push(f); };
            if (tag === 'button') {
                const origSetCls = Object.getOwnPropertyDescriptor(n, 'className');
                void origSetCls;
                n.click = function () { (n._cbs!['click'] || []).forEach((f) => f({ type: 'click', preventDefault() { }, stopPropagation() { } })); };
                btns18.push(n as unknown as typeof btns18[number]);
            } else if (tag === 'div') {
                divs18.push(n as unknown as typeof divs18[number]);
            } else if (tag === 'span') {
                spans18.push(n as unknown as typeof spans18[number]);
            }
            return n;
        };
        env18.cine.mount(doc18.createElement('div'));
        const lg18 = env18.ctx['legendmod'] as Record<string, unknown>;
        const dr18 = env18.ctx['drawRender'] as Record<string, unknown>;
        /* C35: recorded server viewport is only [-1500..1500], even though mapMin/Max is [-7000..7000] */
        lg18['srvViewMinX'] = -1500; lg18['srvViewMaxX'] = 1500; lg18['srvViewMinY'] = -1500; lg18['srvViewMaxY'] = 1500;
        dr18['camX'] = 2400; dr18['camY'] = 0;
        btns18.find((b) => b.textContent === 'cineAddCam')!.click();
        const covDiv18 = divs18.find((d) => d.textContent === 'cineOutOfBounds')!;
        const c35Ok = covDiv18.style['display'] === '';

        /* C36: focus on marker button stays intact across repaint without recreating DOM marker */
        const markers1 = btns18.filter((b) => b.className === 'lm-rs-mk');
        createdMarkerCount = markers1.length;
        const firstMarker = markers1[0]!;
        doc18.activeElement = firstMarker;
        playheadMs = 12000;
        env18.cine.paint();
        const markers2 = btns18.filter((b) => b.className === 'lm-rs-mk');
        const c36ReuseOk = createdMarkerCount === 1 && markers2.length === 1 && doc18.activeElement === firstMarker;

        /* C37: timeline zoom buttons (+ / -) update zoom tag (1x -> 2x) and direct drag moves keyframe timestamp */
        const trackDiv18 = divs18.find((d) => d.className === 'lm-rs-track')!;
        trackDiv18.getBoundingClientRect = () => ({ left: 0, width: 200 });
        const zoomInBtn = btns18.find((b) => b.textContent === '+')!;
        const zoomOutBtn = btns18.find((b) => b.textContent === '-')!;
        zoomInBtn.click();
        const zoomTag2x = spans18.some((s) => s.textContent === '2x');
        firstMarker._cbs!['mousedown']!.forEach((f) => f({ type: 'mousedown', clientX: 100, preventDefault() { }, stopPropagation() { } }));
        (winListeners['mousemove'] || []).forEach((f) => f({ clientX: 150 })); /* drag right in 2x zoom window */
        (winListeners['mouseup'] || []).forEach((f) => f({}));
        const key18 = stored18['wss://eu:2'] as { cameraTrack: Array<{ sourceMs: number }> };
        const draggedMoved = !!key18 && key18.cameraTrack[0]!.sourceMs > 10000;
        zoomOutBtn.click();
        const zoomBack1x = spans18.some((s) => s.textContent === '1x');
        const c37Ok = zoomTag2x && draggedMoved && zoomBack1x;

        check('#145 C35..C37: recorded viewport bounds warning, marker pool focus preservation, zoom & direct marker drag edit',
            c35Ok && c36ReuseOk && c37Ok, JSON.stringify({ c35Ok, c36ReuseOk, c37Ok, zoomTag2x, draggedMoved, zoomBack1x, winMoves: (winListeners['mousemove'] || []).length, movedTo: key18?.cameraTrack?.[0]?.sourceMs }));

        /* onHide() during active marker drag removes window mousemove/mouseup listeners */
        const beforeHideMs = key18.cameraTrack[0]!.sourceMs;
        firstMarker._cbs!['mousedown']!.forEach((f) => f({ type: 'mousedown', clientX: 100, preventDefault() { }, stopPropagation() { } }));
        env18.cine.onHide();
        (winListeners['mousemove'] || []).forEach((f) => f({ clientX: 180 }));
        const dragCleanedOnHide = (winListeners['mousemove'] || []).length === 0 &&
            (winListeners['mouseup'] || []).length === 0 &&
            key18.cameraTrack[0]!.sourceMs === beforeHideMs;
        check('cine.onHide(): active timeline marker drag listeners removed cleanly without leaking window mousemove',
            dragCleanedOnHide, JSON.stringify({ moves: (winListeners['mousemove'] || []).length, ups: (winListeners['mouseup'] || []).length }));

        /* startPreview() stops rAF loop & clears overrides when short (<1000ms) playback ends or pauses */
        env18.coreObj['REC'] = { key: 'wss://short', n: 1, endT: 560, side: 14000, marks: [] };
        playheadMs = 0;
        (env18.coreObj['P'] as { playing: boolean }).playing = true;
        btns18.find((b) => b.textContent === 'cinePreview')!.click();
        const pvStarted = env18.cine.isBusy() && env18.rafQueue.size === 1;
        playheadMs = 560;
        (env18.coreObj['P'] as { playing: boolean }).playing = false;
        const pvFrame = Array.from(env18.rafQueue.values())[0]!;
        env18.rafQueue.clear();
        pvFrame();
        const pvStoppedAtEnd = !env18.cine.isBusy() && env18.rafQueue.size === 0 && !(env18.ctx as { _lmReplayCineCam?: unknown })._lmReplayCineCam;
        check('cine preview: short recording end / pause stops requestAnimationFrame loop and clears camera/privacy overrides',
            pvStarted && pvStoppedAtEnd, JSON.stringify({ pvStarted, busy: env18.cine.isBusy(), raf: env18.rafQueue.size }));
    }

    /* #270 SET-02: a privacy flag changed during a preview changes the mask at once, both ways (a key or style no longer
     * asked for is released); SET-01: a No names write meanwhile (the hotkey) leaves the names hidden; the end gives the
     * player's values back */
    {
        const envP = loadCineVm(true);
        const storedP: Record<string, unknown> = {};
        (envP.ctx['lmUtil'] as { lsGetJson(): unknown; lsSetJson(k: string, v: unknown): void }).lsGetJson = () => storedP;
        (envP.ctx['lmUtil'] as { lsSetJson(k: string, v: unknown): void }).lsSetJson = (_k, v) => { Object.assign(storedP, v as Record<string, unknown>); };
        let headP = 0;
        envP.coreObj['REC'] = { key: 'wss://eu', n: 3, endT: 20000, side: 14000, marks: [] };
        envP.coreObj['tAt'] = () => headP;
        envP.coreObj['seekTime'] = (ms: number) => { headP = ms; };
        type EvP = { preventDefault(): void; stopPropagation(): void };
        type NodeP = { textContent: string; checked?: boolean; children: NodeP[]; click(): void; remove(): void; _cbs: Record<string, Array<(ev: EvP) => void>>; addEventListener(e: string, f: (ev: EvP) => void): void };
        const evP: EvP = { preventDefault() { }, stopPropagation() { } };
        const docP = envP.ctx['document'] as { createElement(t: string): NodeP; head: { appendChild(c: NodeP): void } };
        const origP = docP.createElement, btnsP: NodeP[] = [], labelsP: NodeP[] = [], stylesP = new Set<NodeP>();
        docP.createElement = function (tag: string) {
            const n = origP.call(this, tag);
            n._cbs = {};
            n.addEventListener = function (e: string, f: (ev: EvP) => void) { (n._cbs[e] = n._cbs[e] || []).push(f); };
            if (tag === 'button') { n.click = function () { (n._cbs['click'] || []).forEach((f) => f(evP)); }; btnsP.push(n); }
            if (tag === 'label') labelsP.push(n);
            return n;
        };
        docP.head = { appendChild(c: NodeP) { stylesP.add(c); c.remove = () => { stylesP.delete(c); }; } };
        envP.cine.mount(docP.createElement('div'));
        const flag = (name: string, on: boolean): void => {
            const lb = labelsP.find((l) => l.children[1] && l.children[1].textContent === name), cb = lb && lb.children[0];
            if (!cb) throw new Error('no flag ' + name);
            cb.checked = on;
            (cb._cbs['change'] || []).forEach((f) => f(evP));
        };
        const dsP = envP.ctx['defaultmapsettings'] as { noNames: boolean; hideChat: boolean };
        const runP = (c: string): unknown => vm.runInContext(c, envP.ctx);
        (envP.coreObj['P'] as { playing: boolean }).playing = true;
        btnsP.find((b) => b.textContent === 'cinePreview')!.click();
        const atStart = [envP.cine.isBusy(), dsP.noNames, dsP.hideChat, stylesP.size].join();
        flag('cineHideNames', true);
        runP("lmSettingSet('noNames', false, 'hotkey', false)");
        const namesOn = [dsP.noNames, (runP('lmSettingsOverrideView()') as { noNames: boolean }).noNames].join();
        flag('cineHideChat', false);
        const chatOff = [dsP.hideChat, stylesP.size].join();
        flag('cineHideHud', true);
        flag('cineHideNames', false);
        const namesOff = [dsP.noNames, stylesP.size].join();
        flag('cineHideNames', true);
        envP.cine.onHide();
        const after = [envP.cine.isBusy(), dsP.noNames, dsP.hideChat, stylesP.size].join();
        check('#270 SET-01/02 Cinematic preview: Hide names / Hide chat / Hide HUD toggled during a preview apply and release at once; a No names write keeps the mask; the end gives back the player\'s values',
            atStart === 'true,false,true,1' && namesOn === 'true,false' && chatOff === 'false,0' && namesOff === 'false,1' && after === 'false,false,false,0',
            JSON.stringify({ atStart, namesOn, chatOff, namesOff, after }));
    }

    /* 16. #179 A04-02: pending decodeAudioData cannot publish into replacement JSON project, Undo state, or replaced REC object */
    {
        const recKey = 'wss://eu.arena:1:50';
        const settle = () => new Promise<void>((r) => setTimeout(r, 10));
        const runDecodeBoundary = async (boundary: 'current' | 'json' | 'undo' | 'rec') => {
            const storedD: Record<string, unknown> = {
                [recKey]: {
                    v: 1, recId: recKey, recDurMs: 20000, inMs: 0, outMs: 1000,
                    cameraTrack: [], speedTrack: [], overlays: [],
                    output: { preset: '720p', fps: 30, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: true, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 },
                    audio: { enabled: false, fileName: '', trimMs: 0, fadeInMs: 600, fadeOutMs: 1200, gain: 0.85, mute: false, mixReplaySfx: false }
                }
            };
            let saves = 0;
            const envD = loadCineVm(true);
            (envD.ctx['lmUtil'] as { lsGetJson: () => unknown; lsSetJson: (k: string, v: unknown) => void }).lsGetJson = () => storedD;
            (envD.ctx['lmUtil'] as { lsSetJson: (k: string, v: unknown) => void }).lsSetJson = (_k: string, v: unknown) => {
                saves++;
                Object.assign(storedD, v as Record<string, unknown>);
            };
            const docD = envD.ctx['document'] as { createElement(t: string): unknown };
            const origD = docD.createElement;
            const dBtns: Array<{ textContent?: string; click(): void }> = [];
            const dInputs: Array<{ accept?: string; files?: unknown[]; _ch?: Array<() => void> }> = [];
            docD.createElement = function (tag: string) {
                const n = origD.call(this, tag) as { textContent: string; accept?: string; files?: unknown[]; _ch?: Array<() => void>; click(): void; addEventListener(ev: string, fn: (ev?: unknown) => void): void };
                if (tag === 'button') {
                    const cbs: Array<(ev: unknown) => void> = [];
                    n.addEventListener = function (_ev: string, fn: (ev?: unknown) => void) { cbs.push(fn); };
                    n.click = function () { cbs.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
                    dBtns.push(n);
                } else if (tag === 'input') {
                    n._ch = [];
                    n.addEventListener = function (_ev: string, fn: () => void) { n._ch!.push(fn); };
                    dInputs.push(n);
                }
                return n;
            };
            envD.cine.mount(docD.createElement('div'));
            const audD = dInputs.find((i) => String(i.accept || '').includes('audio'))!;
            const jsonD = dInputs.find((i) => String(i.accept || '').includes('.json'))!;
            const undoD = dBtns.find((b) => String(b.textContent || '') === '\u21b6')!;
            const applyJson = async (outMs: number) => {
                const body = JSON.stringify({
                    v: 1, recId: recKey, recDurMs: 20000, inMs: 0, outMs,
                    cameraTrack: [], speedTrack: [], overlays: [],
                    output: { preset: '720p', fps: 30, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: true, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 },
                    audio: { enabled: false, fileName: '', trimMs: 0, fadeInMs: 600, fadeOutMs: 1200, gain: 0.85, mute: false, mixReplaySfx: false }
                });
                jsonD.files = [{ size: body.length, text: () => Promise.resolve(body) }];
                jsonD._ch!.forEach((f) => f());
                await settle();
            };
            if (boundary === 'undo') await applyJson(1500);
            let resolveDecode!: (buf: { duration: number; length: number; numberOfChannels: number; sampleRate: number }) => void;
            let opened = 0, closed = 0;
            (envD.ctx as { AudioContext?: unknown }).AudioContext = class {
                constructor() { opened++; }
                decodeAudioData() { return new Promise((r) => { resolveDecode = r; }); }
                close() { closed++; return Promise.resolve(); }
            };
            const bytes = new Uint8Array(100).fill(7);
            audD.files = [{ name: 'pending.wav', size: bytes.length, arrayBuffer: () => Promise.resolve(bytes.slice().buffer as ArrayBuffer) }];
            audD._ch!.forEach((f) => f());
            await settle();
            if (boundary === 'json') await applyJson(1800);
            else if (boundary === 'undo') { undoD.click(); await settle(); }
            else if (boundary === 'rec') { envD.coreObj['REC'] = Object.assign({}, envD.coreObj['REC'] as object); }
            const savesBefore = saves;
            const toastsBefore = envD.tracked.toasts.length;
            resolveDecode({ duration: 2, length: 88200, numberOfChannels: 1, sampleRate: 44100 });
            await settle(); await settle();
            const proj = storedD[recKey] as { outMs: number; audio: { fileName: string } };
            envD.cine.onDispose('left');
            return { opened, closed, savesDelta: saves - savesBefore, toastDelta: envD.tracked.toasts.length - toastsBefore, outMs: proj.outMs, fileName: proj.audio.fileName };
        };
        const rCur = await runDecodeBoundary('current');
        const rJson = await runDecodeBoundary('json');
        const rUndo = await runDecodeBoundary('undo');
        const rRec = await runDecodeBoundary('rec');
        check('#179 A04-02: stale decoded AudioContext never publishes into replacement JSON, Undo state, or replaced REC',
            rCur.opened === 1 && rCur.closed === 1 && rCur.savesDelta === 1 && rCur.fileName === 'pending.wav' &&
            rJson.opened === 1 && rJson.closed === 1 && rJson.savesDelta === 0 && rJson.toastDelta === 0 && rJson.outMs === 1800 && rJson.fileName === '' &&
            rUndo.opened === 1 && rUndo.closed === 1 && rUndo.savesDelta === 0 && rUndo.toastDelta === 0 && rUndo.outMs === 1000 && rUndo.fileName === '' &&
            rRec.opened === 1 && rRec.closed === 1 && rRec.savesDelta === 0 && rRec.toastDelta === 0 && rRec.fileName === '',
            JSON.stringify({ rCur, rJson, rUndo, rRec }));
    }

    /* 17. #179 A04 candidate 5: rejected export AudioContext.close() Promise settles without unhandledRejection across all 5 sites */
    {
        const recKey = 'wss://eu.arena:1:50';
        const settle = () => new Promise<void>((r) => setTimeout(r, 10));
        type ExpScenario = 'setup-throw' | 'no-audio-tracks' | 'ctor-fail' | 'cancel' | 'terminal';
        const scenarios: ExpScenario[] = ['setup-throw', 'no-audio-tracks', 'ctor-fail', 'cancel', 'terminal'];
        for (const scenario of scenarios) {
            const injected = new Error('A04 injected export context close rejection: ' + scenario);
            let exportPhase = false, closeCalls = 0, observed = 0;
            const unexpected: unknown[] = [];
            const observe = (reason: unknown) => {
                if (reason === injected) observed++;
                else unexpected.push(reason);
            };
            process.on('unhandledRejection', observe);
            const envE = loadCineVm(true);
            try {
                const storedE: Record<string, unknown> = {
                    [recKey]: {
                        v: 1, recId: recKey, recDurMs: 20000, inMs: 0, outMs: 1000,
                        cameraTrack: [], speedTrack: [], overlays: [],
                        output: { preset: '720p', fps: 30, fit: 'contain', letterbox: 0, grade: 'none', hideHud: false, hideChat: true, hideNames: false, safeArea: true, cropFocusX: 0.5, cropFocusY: 0.5 },
                        audio: { enabled: false, fileName: '', trimMs: 0, fadeInMs: 600, fadeOutMs: 1200, gain: 0.85, mute: false, mixReplaySfx: false }
                    }
                };
                (envE.ctx['lmUtil'] as { lsGetJson: () => unknown; lsSetJson: (k: string, v: unknown) => void }).lsGetJson = () => storedE;
                (envE.ctx['lmUtil'] as { lsSetJson: (k: string, v: unknown) => void }).lsSetJson = (_k: string, v: unknown) => {
                    Object.assign(storedE, v as Record<string, unknown>);
                };
                (envE.ctx as { removeEventListener?: unknown }).removeEventListener = () => { };
                let clockE = 1000;
                (envE.ctx['performance'] as { now: () => number }).now = () => clockE;
                const docE = envE.ctx['document'] as { createElement(t: string): unknown };
                const origE = docE.createElement;
                const eBtns: Array<{ textContent?: string; click(): void }> = [];
                const eInputs: Array<{ accept?: string; files?: unknown[]; _ch?: Array<() => void> }> = [];
                docE.createElement = function (tag: string) {
                    const n = origE.call(this, tag) as { textContent: string; accept?: string; files?: unknown[]; _ch?: Array<() => void>; click(): void; addEventListener(ev: string, fn: (ev?: unknown) => void): void; captureStream?: (fps: number) => { getTracks(): Array<{ stop(): void }>; addTrack?(tr: unknown): void } };
                    if (tag === 'button') {
                        const cbs: Array<(ev: unknown) => void> = [];
                        n.addEventListener = function (_ev: string, fn: (ev?: unknown) => void) { cbs.push(fn); };
                        n.click = function () { cbs.forEach((f) => f({ preventDefault() { }, stopPropagation() { } })); };
                        eBtns.push(n);
                    } else if (tag === 'input') {
                        n._ch = [];
                        n.addEventListener = function (_ev: string, fn: () => void) { n._ch!.push(fn); };
                        eInputs.push(n);
                    } else if (tag === 'canvas' && typeof n.captureStream === 'function') {
                        const origCap = n.captureStream;
                        n.captureStream = function (fps: number) {
                            const s = origCap.call(this, fps);
                            if (typeof s.addTrack !== 'function') s.addTrack = () => { };
                            return s;
                        };
                    }
                    return n;
                };
                (envE.ctx as { AudioContext?: unknown }).AudioContext = class {
                    private readonly exporting = exportPhase;
                    currentTime = 0;
                    decodeAudioData() { return Promise.resolve({ duration: 2, length: 88200, numberOfChannels: 1, sampleRate: 44100 }); }
                    createMediaStreamDestination() {
                        if (scenario === 'setup-throw') throw new Error('injected setup');
                        return { stream: { getAudioTracks: () => scenario === 'no-audio-tracks' ? [] : [{ stop() { } }] } };
                    }
                    createGain() { return { gain: { setValueAtTime() { }, linearRampToValueAtTime() { } }, connect() { } }; }
                    createBufferSource() { return { connect() { }, start() { }, stop() { }, disconnect() { } }; }
                    resume() { return Promise.resolve(); }
                    close() {
                        if (!this.exporting) return Promise.resolve();
                        closeCalls++;
                        return Promise.reject(injected);
                    }
                };
                envE.cine.mount(docE.createElement('div'));
                const audE = eInputs.find((i) => String(i.accept || '').includes('audio'))!;
                const expE = eBtns.find((b) => String(b.textContent || '').includes('cineExportVideo'))!;
                const bytes = new Uint8Array(100).fill(7);
                audE.files = [{ name: 'loaded.wav', size: bytes.length, arrayBuffer: () => Promise.resolve(bytes.slice().buffer as ArrayBuffer) }];
                audE._ch!.forEach((f) => f());
                await settle(); await settle();
                exportPhase = true;
                if (scenario === 'ctor-fail') envE.tracked.recCtorThrows = true;
                expE.click();
                const started = envE.cine.isBusy();
                if (scenario === 'terminal') {
                    const runLast = () => {
                        const id = Array.from(envE.rafQueue.keys()).at(-1)!;
                        const fn = envE.rafQueue.get(id)!;
                        envE.rafQueue.delete(id);
                        fn();
                    };
                    runLast();
                    clockE += 2000;
                    runLast();
                } else if (scenario !== 'ctor-fail') {
                    envE.cine.cancel();
                }
                await settle(); await settle();
                check('#179 A04 export AudioContext.close() rejection settles (' + scenario + ')',
                    (scenario === 'ctor-fail' ? !started : started) && !envE.cine.isBusy() && closeCalls === 1 && observed === 0,
                    JSON.stringify({ scenario, started, busy: envE.cine.isBusy(), closeCalls, observed }));
                if (unexpected.length) throw unexpected[0];
            } finally {
                process.removeListener('unhandledRejection', observe);
                envE.cine.onDispose('left');
            }
        }
    }

    {
        /* #292 CFG-02 / CFG-12: Cinematic Hide Chat suppresses world chat bubbles / typing / voice marks
         * (leaving ordinary non-cinematic hideChat intact) and clears stale chat maps; Cinematic Hide HUD
         * hides external HUD elements without mutating base classes or hiding replay/cinematic UI. */
        const nowW = 10000;
        const envW = loadCineVm(true);
        const drW = envW.ctx['drawRender'] as Record<string, unknown>;
        const lkMap = new Map<string, unknown>();
        const ancMap = new Map<string, unknown>([['staleNick', { id: 1, at: nowW }]]);
        let lkClears = 0, ancClears = 0;
        const origLkClear = lkMap.clear.bind(lkMap);
        const origAncClear = ancMap.clear.bind(ancMap);
        lkMap.clear = () => { lkClears++; origLkClear(); };
        ancMap.clear = () => { ancClears++; origAncClear(); };
        drW['_chatLookup'] = lkMap;
        drW['_chatAnchors'] = ancMap;
        const stylesW = new Map<string, { id: string; textContent: string; remove(): void }>();
        const docW = envW.ctx['document'] as { head: { appendChild(n: { id: string; textContent: string; remove(): void }): void }; getElementById(id: string): unknown; createElement(t: string): Record<string, unknown>; body: { appendChild(n: unknown): void } };
        const ceOrig = docW.createElement;
        type NodeW = { id?: string; textContent?: string; checked?: boolean; children: NodeW[]; remove?: () => void; _cbs?: Record<string, Array<(e: unknown) => void>>; addEventListener(e: string, fn: (e: unknown) => void): void; click(): void };
        const buttonsW: NodeW[] = [], labelsW: NodeW[] = [];
        docW.head.appendChild = (n) => { if (n.id) stylesW.set(n.id, n); };
        docW.getElementById = (id: string) => stylesW.get(id) || (id === 'canvas' ? envW.gameCv : id === 'backgroundCanvas' ? envW.bgCv : null);
        docW.createElement = function (t: string) {
            const el = ceOrig.call(this, t) as NodeW;
            el._cbs = el._cbs || {};
            const origAdd = el.addEventListener;
            el.addEventListener = function (e: string, fn: (ev: unknown) => void) {
                (el._cbs![e] = el._cbs![e] || []).push(fn);
                if (typeof origAdd === 'function') origAdd.call(this, e, fn);
            };
            if (t === 'style') {
                el.remove = function () { if (this.id) stylesW.delete(this.id); };
            } else if (t === 'button') {
                el.click = function () { (el._cbs!['click'] || []).forEach((fn) => fn({ preventDefault() { }, stopPropagation() { } })); };
                buttonsW.push(el);
            } else if (t === 'label') {
                labelsW.push(el);
            }
            return el;
        };
        /* Wire real frame-step + cell-labels chat suppression inside a shared sandbox */
        const dmsW: Record<string, unknown> = { showChat: true, disableChat: false, hideChat: false, showChatMyOwn: true, voiceShowSpeaking: true, streamMode: false };
        envW.ctx['defaultmapsettings'] = dmsW;
        let ownerNow: string | null = null;
        envW.ctx['lmSettingOverrideOwner'] = (k: string) => k === 'hideChat' ? ownerNow : null;
        envW.ctx['lmSettingsOverride'] = (o: string, m: Record<string, unknown>) => {
            if (m['hideChat'] !== undefined) { ownerNow = o; dmsW['hideChat'] = m['hideChat']; }
        };
        envW.ctx['lmSettingsClearOverrides'] = (o: string, release?: string[]) => {
            if (ownerNow === o && (!release || release.includes('hideChat'))) { ownerNow = null; dmsW['hideChat'] = false; }
        };
        const fsSrc = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'world', 'frame-step.js'), 'utf8');
        const Cell = function (): void { } as unknown as { prototype: { lmChatLine(): { message: string } | null; size?: number; targetNick?: string; isVirus?: boolean; isEjected?: boolean; isPlayerCell?: boolean; _lmOwnProxy?: unknown } };
        const clCtx: Record<string, unknown> = {
            console, Map, Set, Date, Array, Object, Number, String, Boolean, Math,
            ogarbasicassembly: Cell,
            defaultmapsettings: dmsW,
            defaultSettings: {},
            drawRender: drW,
            legendmod: { _isPlaying: true, time: nowW },
            application: { streamingMode: false, lastSentNick: '', chatHistory: [{ nick: 'Player1', message: 'live msg', time: nowW - 100, ownCellChat: false, senderKnown: true }], commandHistory: [] },
            lmSettingOverrideOwner: (k: string) => k === 'hideChat' ? ownerNow : null,
            LMReplayStudio: envW.ctx['LMReplayStudio'],
            _lmMbOwnLive: () => false,
            _lmStreamerModeActive: () => false,
            document: { hidden: false, hasFocus: () => true }
        };
        clCtx['window'] = clCtx;
        vm.createContext(clCtx);
        vm.runInContext(fsSrc, clCtx, { filename: 'frame-step.js' });
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'world', 'cell-labels.js'), 'utf8'), clCtx, { filename: 'cell-labels.js' });
        const sup = clCtx['lmWorldChatSuppressed'] as () => boolean;
        const buildLookup = clCtx['lmWorldChatLookup'] as (m: Map<string, unknown>, now: number, myNick: string | null) => void;
        const cObj = Object.assign(Object.create(Cell.prototype), { size: 100, targetNick: 'Player1', isVirus: false, isEjected: false, isPlayerCell: false });
        /* Outside cinematic with ordinary hideChat=true and showChat=true: world bubble still shows */
        dmsW['hideChat'] = true;
        buildLookup(lkMap, nowW, 'Me');
        const ordSup = sup();
        const ordLine = cObj.lmChatLine();
        const ordBubble = ordLine ? ordLine.message : null;
        /* Mount project, enable hideChat + hideHud flags, start preview */
        dmsW['hideChat'] = false;
        const storedW: Record<string, unknown> = {};
        (envW.ctx['lmUtil'] as { lsGetJson: () => unknown; lsSetJson: (k: string, v: unknown) => void }).lsGetJson = () => storedW;
        (envW.ctx['lmUtil'] as { lsSetJson: (k: string, v: unknown) => void }).lsSetJson = (_k, v) => { Object.assign(storedW, v as Record<string, unknown>); };
        let headW = 0;
        envW.coreObj['REC'] = { key: 'wss://eu', n: 3, endT: 20000, side: 14000, marks: [] };
        envW.coreObj['tAt'] = () => headW;
        envW.coreObj['seekTime'] = (ms: number) => { headW = ms; };
        (envW.coreObj['P'] as { playing: boolean }).playing = true;
        envW.cine.mount(docW.createElement('div'));
        const setFlagW = (name: string, on: boolean): void => {
            const lb = labelsW.find((l) => l.children[1] && l.children[1].textContent === name), cb = lb && lb.children[0];
            if (!cb) throw new Error('no flag ' + name);
            cb.checked = on;
            (cb._cbs!['change'] || []).forEach((f) => f({ preventDefault() { }, stopPropagation() { } }));
        };
        buttonsW.find((b) => b.textContent === 'cinePreview')!.click();
        setFlagW('cineHideChat', true);
        setFlagW('cineHideHud', true);
        const cineActive = (envW.cine as unknown as { isHideChatActive(): boolean }).isHideChatActive() === true;
        const supDuring = sup();
        buildLookup(lkMap, nowW, 'Me');
        const bubbleDuring = cObj.lmChatLine();
        const mapCleared = lkClears >= 1 && ancClears >= 1 && lkMap.size === 0 && ancMap.size === 0;
        const cssText = (stylesW.get('lm-cine-privacy-css') || { textContent: '' }).textContent;
        const extHudCovered = ['#overlays-hud', '#lm-notif-bell', '#lm-dir-bc', '#lm-pr-hud', '#lm-radial', '#lm-shot-chip', '#lm-stats']
            .every((s) => cssText.includes(s)) && !cssText.includes('#lm-replay-bar') && !cssText.includes('#lm-cine');
        envW.cine.onHide();
        const restoredSup = sup();
        buildLookup(lkMap, nowW, 'Me');
        const restoredLine = cObj.lmChatLine();
        const cssCleared = !stylesW.has('lm-cine-privacy-css');
        check('#292 CFG-02 / CFG-12: Cinematic Hide Chat suppresses world bubbles & clears chat maps while leaving ordinary hideChat intact; Hide HUD covers external HUD selectors without breaking replay controls & cleans up on exit',
            !ordSup && ordBubble === 'live msg' && cineActive && supDuring && bubbleDuring === null && mapCleared && extHudCovered && !restoredSup && !!restoredLine && restoredLine.message === 'live msg' && cssCleared,
            JSON.stringify({ ordSup, ordBubble, cineActive, supDuring, bubbleDuring, mapCleared, extHudCovered, restoredSup, restoredMsg: restoredLine && restoredLine.message, cssCleared, cssText }));
    }

    if (failed > 0) {
        console.log('\n' + failed + ' FAILED');
        process.exit(1);
    }
    console.log('\nALL PASSED');
})();
