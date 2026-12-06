/* Skin queue checks: the frame budget the skin canvases (application._lmSkinJobsSchedule) and the
 * GPU skin uploads (drawRender._lmScheduleSkinUploads) share, and the upload queue of the WebGL
 * renderer (decode cap, byte cap, stale skins, the upload of pictures createImageBitmap cannot
 * decode).
 *
 * Without a browser:
 *   - lmSkinJobsRun without the shared budget runs exactly the jobs the previous version ran
 *     (see below), for random job costs;
 *   - with it: one budget for both queues in a frame, a queue that ran nothing in its previous
 *     frame always moves, a new frame (or a timer) starts with the whole budget;
 *   - a simulated burst (both queues full, random job costs): skin ms per frame p50/p95/p99/max
 *     and frames until both are done, previous version vs this one.
 * In headless Chrome (skipped without Chrome), the real drawRender of both versions (this one on
 * PixiJS, its skin arrays on the raw WebGL2 context of PixiJS; the previous one on its own WebGL
 * renderer):
 *   - 120 new skins on screen at once: createImageBitmap calls running at once, decoded bitmap
 *     bytes held, frames until every skin has its layer, ms of skin work per frame, and the
 *     texels of every layer (must be the same in both versions);
 *   - skins no draw asks for any more: closed without taking a layer, uploaded when asked again;
 *   - an image createImageBitmap cannot decode: not uploaded inside the draw any more, the same
 *     texels from the frame job;
 *   - a decode that finishes after the context was lost: its bitmap is closed at once.
 * The previous version is the one before the shared budget and the queue caps (2c592ae7^), or
 * --ref REV, or --old FILE.
 * Usage: node developers/tests/skinqueue.js [--ref REV] [--old FILE] [--new FILE] [--runs N] */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import os = require('os');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import offline = require('./lib/offline');
import type glbatchMod = require('./glbatch');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { spawn, execFileSync } = cp;

interface SimJob {
    id: number | string;
    c: number;
    seen: number;
    own?: boolean;
    video?: boolean;
}
interface PickJob {
    seen: number;
    own?: boolean;
    video?: boolean;
}
interface LaneState {
    starved: boolean;
    lastVideo?: boolean;
}
interface SlackState {
    stamp: number | null;
    used: number;
}
interface SkinVmCtx {
    lmSkinJobPick: (jobs: PickJob[], now: number, seenMs: number, lane?: LaneState) => number;
    lmSkinJobsRun: (
        q: SimJob[],
        budget: number,
        avg: number,
        clock: () => number,
        now: number,
        seenMs: number,
        runFn: (j: SimJob) => void,
        slack?: SlackState | null,
        stamp?: number | null,
        lane?: LaneState | null,
        picker?: (jobs: PickJob[], now: number, seenMs: number) => number
    ) => number;
    lmSkinSlack?: () => SlackState;
}
interface SqCanvas2D {
    fillStyle: string;
    font: string;
    globalCompositeOperation: string;
    fillRect(x: number, y: number, w: number, h: number): void;
    fillText(txt: string, x: number, y: number): void;
    beginPath(): void;
    arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void;
    clip(): void;
    drawImage(im: SqImg, x: number, y: number, w: number, h: number): void;
}
interface SqCanvas {
    width: number;
    height: number;
    /* the skin variant (app-skin-jobs.js _lmSkinVariantOf): the GPU upload decodes src at depth */
    _lmVariant?: { purpose: string; src: SqImg; crop: number[] | null; depth: number; rev: number; sheet: boolean };
    /* the same picture as the previous version (the oracle) reads it */
    _lmSrc?: SqImg | null;
    _lmCircle?: boolean;
    getContext(kind: '2d'): SqCanvas2D;
    toBlob(cb: (b: Blob) => void, type: string): void;
}
interface SqImg {
    src: string;
    _lmBlob?: Blob;
    _lmBmpFail?: boolean | undefined;
    width?: number | undefined;
    decode(): Promise<void>;
}
interface SqBitmap {
    _c?: number;
    close(): void;
}
interface SqGl {
    READ_FRAMEBUFFER: number;
    COLOR_ATTACHMENT0: number;
    RGBA: number;
    UNSIGNED_BYTE: number;
    createFramebuffer(): unknown;
    deleteFramebuffer(fb: unknown): void;
    bindFramebuffer(target: number, fb: unknown): void;
    framebufferTextureLayer(target: number, att: number, tex: unknown, lvl: number, layer: number): void;
    readPixels(x: number, y: number, w: number, h: number, fmt: number, typ: number, dst: Uint8Array): void;
    texSubImage3D: (...args: unknown[]) => unknown;
    getError(): number;
    getExtension(name: string): { loseContext(): void };
}
interface SqRenderer {
    gl: SqGl | null;
    _lmSkinGl(): SqGl | null;
    _lmPixi?: { renderer: { resetState(): void } } | null;
    glCanvas: SqCanvas;
    canvasWidth: number;
    canvasHeight: number;
    glSkinArray: unknown;
    glSkinMap: Record<string, number | undefined>;
    _glSkinFrame?: number;
    _lmSkinReady?: unknown[];
    /* the previous version's own WebGL renderer */
    initWebGL(): void;
    uploadSkinTexture(url: string, node: SqCanvas | SqImg): number;
    _lmSkinLayerUsed(l: number): void;
    _lmUploadSkinJob: (...args: unknown[]) => unknown;
    _lmSkinGpuPut: (...args: unknown[]) => unknown;
}
interface SqBurstRes {
    frames: number;
    uploaded: number;
    hashes: number[];
    maxInflight: number;
    maxAliveMB: number;
    made: number;
    closed: number;
    jobMs: number[];
    drawMs: number[];
    glError: number;
    up: number[];
    gp: number[];
    warm: number;
}
interface SqStaleRes {
    on: number;
    off: number;
    aliveAfter: number;
    again: number;
    closed: number;
    made: number;
}
interface SqFallbackRes {
    hashes: number[];
    inDraw: number;
    glError: number;
    upMs: number[];
}
interface SqLostRes {
    made: number;
    aliveAtOnce: number;
    alive: number;
}
interface CdpMsg {
    id?: number;
    method?: string;
    params?: { exceptionDetails?: { exception?: { description?: string }; text?: string } };
    error?: { message: string };
    result?: { result?: { value: unknown }; exceptionDetails?: { exception?: { description?: string }; text?: string } };
}

interface MinimalWebSocket {
    onmessage: ((ev: { data: string }) => void) | null;
    onopen: (() => void) | null;
    send(data: string): void;
    close(): void;
}
declare const WebSocket: new (url: string) => MinimalWebSocket;
declare const document: { createElement(tag: 'canvas'): SqCanvas };
interface SqSetup { R: SqRenderer; env: unknown }
declare const window: {
    createImageBitmap: (...args: unknown[]) => Promise<SqBitmap>;
    requestAnimationFrame: (cb: (stamp: number) => void) => number;
    __sqOld: string;
    __glb: { pxSetup(src: string, defaults: unknown, cfg: Record<string, unknown>, scene: unknown[]): Promise<SqSetup>; gpuEnd(o: SqSetup): void };
};
declare const Image: new () => SqImg;
declare function requestAnimationFrame(cb: (stamp: number) => void): number;

const root = path.join(__dirname, '..', '..');
const args = process.argv.slice(2);
function opt(name: string, def: string): string;
function opt(name: string, def: null): string | null;
function opt(name: string, def: string | null): string | null {
    const i = args.indexOf(name);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
}
const NEW_SRC = _lmReadSource(opt('--new', _lmResolvePath('ogario/' + ('ogario.v4.js')))).replace(/\r\n/g, '\n');
/* the parent of the shared-budget commit: 2c592ae7 on origin/master, 39df85f4 in a checkout that
 * made it before it was rebased; without either every comparison with the previous version was
 * skipped and the test still passed */
const OLD_REFS = opt('--ref', null) ? [opt('--ref', null)!] : ['2c592ae7^', '39df85f4^'];
let OLD_SRC: string | null = null;
let OLD_FROM = opt('--old', null);
if (OLD_FROM) OLD_SRC = fs.readFileSync(OLD_FROM, 'utf8');
else for (const ref of OLD_REFS) {
    try {
        OLD_SRC = execFileSync('git', ['-C', root, 'show', ref + ':ogario/ogario.v4.js'], { encoding: 'utf8', maxBuffer: 64 * 1048576, stdio: ['ignore', 'pipe', 'ignore'] });
        OLD_FROM = ref;
        break;
    } catch (_e) { }
}
if (OLD_SRC) OLD_SRC = OLD_SRC.replace(/\r\n/g, '\n');

function grab(src: string, name: string): string | null {
    const m = new RegExp('^(?:    )?function ' + name + '\\(', 'm').exec(src);
    if (!m) return null;
    let d = 0;
    for (let k = src.indexOf('{', m.index); k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(m.index, k + 1);
    }
    return null;
}
function load(src: string): SkinVmCtx {
    const ctx = {} as SkinVmCtx;
    vm.createContext(ctx);
    vm.runInContext(['lmSkinJobPick', 'lmSkinJobsRun', 'lmSkinSlack'].map((n) => grab(src, n)).filter(Boolean).join('\n'), ctx);
    return ctx;
}
let failed = 0;
const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };
const N = load(NEW_SRC), O = OLD_SRC && grab(OLD_SRC, 'lmSkinJobsRun') ? load(OLD_SRC) : null;
check('previous version found (' + (OLD_FROM || OLD_REFS.join(' / ')) + '; else --ref REV or --old FILE)', !!OLD_SRC);
/* the version with the shared budget as "previous version" would compare the change with itself */
if (OLD_SRC) check('previous version is the one before the shared budget (no lmSkinSlack)', !grab(OLD_SRC, 'lmSkinSlack'));
function rng(seed: number): () => number { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/* ---- 1. without the shared budget: the same jobs as before ---- */
if (O) {
    let same = true;
    for (let seed = 1; seed <= 300 && same; seed++) {
        const r = rng(seed), costs = Array.from({ length: 40 }, () => (r() < 0.1 ? 5 + r() * 25 : r() * 3));
        const mk = (): SimJob[] => costs.map((c, i) => ({ id: i, c, seen: r() < 0.3 ? 4990 : 0 }));
        const a = mk(), b = a.map((j) => Object.assign({}, j));
        let avgA = 0, avgB = 0;
        for (let f = 0; f < 60 && (a.length || b.length); f++) {
            let ta = 0, tb = 0;
            const da: Array<number | string> = [], db: Array<number | string> = [];
            avgA = O.lmSkinJobsRun(a, 4, avgA, () => ta, 5000, 1000, (j) => { da.push(j.id); ta += j.c; });
            avgB = N.lmSkinJobsRun(b, 4, avgB, () => tb, 5000, 1000, (j) => { db.push(j.id); tb += j.c; });
            if (da.join() !== db.join() || avgA !== avgB) same = false;
        }
    }
    check('no shared budget: the same jobs in the same frames and order as the previous version (300 random queues)', same);
} else console.log('     (previous version not available: oracle skipped)');

/* ---- own skins first among the skins on screen ---- */
{
    const P = (jobs: PickJob[]): number => N.lmSkinJobPick(jobs, 5000, 1000);
    check('own skin on screen picked before older skins on screen', P([{ seen: 0 }, { seen: 4990 }, { seen: 4995, own: true }]) === 2);
    check('own skin not on screen: skins on screen first', P([{ seen: 0, own: true }, { seen: 4990 }]) === 1);
    check('no own skin: the oldest on screen, else the oldest (as before)', P([{ seen: 0 }, { seen: 4990 }, { seen: 4995 }]) === 1 && P([{ seen: 0 }, { seen: 1 }]) === 0 && P([]) === -1);
}
{
    const q: SimJob[] = [], lane: LaneState = { starved: false, lastVideo: false };
    let t = 0, avg = 0;
    const done: Array<number | string> = [];
    for (let frame = 1; frame <= 30; frame++) {
        q.push({ id: 's' + frame, seen: frame, own: true, video: false, c: 4 });
        q.push({ id: 'v' + frame, seen: frame, own: false, video: true, c: 4 });
        for (const j of q) j.seen = frame;
        avg = N.lmSkinJobsRun(q, 4, avg, () => t, frame, 2,
            (j) => { done.push(j.id); t += j.c; }, null, frame, lane,
            (jobs, now, seenMs) => N.lmSkinJobPick(jobs, now, seenMs, lane));
    }
    check('PX-42 mixed GPU queue alternates despite endless own static arrivals',
        done.length === 30 && done.every((id, i) => id === (i % 2 ? 's' : 'v') + (1 + (i >> 1))));
    check('static-only picker preserves own priority',
        N.lmSkinJobPick([{ seen: 30 }, { seen: 30, own: true }], 30, 2, lane) === 1);
    check('video-only picker preserves FIFO',
        N.lmSkinJobPick([{ seen: 30, video: true }, { seen: 30, video: true }], 30, 2, lane) === 0);
}

/* ---- 2. the shared budget ---- */
{
    const slack = N.lmSkinSlack!(), laneA: LaneState = { starved: false }, laneB: LaneState = { starved: false };
    check('one shared state', N.lmSkinSlack!() === slack);
    let t = 0;
    const clock = (): number => t;
    const run = (q: SimJob[], stamp: number | null, lane: LaneState): Array<number | string> => {
        const d: Array<number | string> = [];
        N.lmSkinJobsRun(q, 4, 1, clock, 0, 1000, (j) => { d.push(j.id); t += j.c; }, slack, stamp, lane);
        return d;
    };
    const Q = (n: number, c: number): SimJob[] => Array.from({ length: n }, (_, i) => ({ id: i, c, seen: 0 }));
    let qa = Q(30, 1), qb = Q(10, 1);
    let da = run(qa, 100, laneA), db = run(qb, 100, laneB);
    check('same frame: the first queue uses the budget, the second waits', da.length === 4 && db.length === 0 && laneB.starved);
    da = run(qa, 116, laneA); db = run(qb, 116, laneB);
    check('next frame: the queue that waited runs its first job even with the budget used', da.length === 4 && db.length === 1 && !laneB.starved);
    da = run(qa, 132, laneA); db = run(qb, 132, laneB);
    check('...and waits again in the frame after (it moves at least every other frame)', db.length === 0 && laneB.starved);
    qa = Q(1, 1);
    qb = Q(10, 1);
    da = run(qa, 148, laneA); db = run(qb, 148, laneB);
    check('what is left of the budget is used by the second queue', da.length === 1 && db.length === 3);
    qa = Q(3, 1);
    run(qa, null, laneA);
    db = run(Q(5, 1), null, laneB);
    check('from a timer (hidden tab, no frame time): each call has the whole budget, as before', db.length === 4);
    const big: SimJob[] = [{ id: 'big', c: 30, seen: 0 }];
    laneA.starved = false;
    da = run(big, 200, laneA);
    check('the first queue of a frame always runs its first job (as before)', da.join() === 'big');
    check('...and the time is counted for the frame', slack.used === 30 && slack.stamp === 200);
}

/* ---- 3. simulated burst: per-frame skin work, previous version vs shared budget ---- */
function simulate(fns: SkinVmCtx, shared: boolean, seed: number): { per: number[]; frames: number } {
    const r = rng(seed);
    /* canvas jobs: mostly 0.5-3 ms, some 5-25 ms (large images); uploads 0.4-1.5 ms, a few 4-10 ms */
    const cpu: SimJob[] = Array.from({ length: 150 }, (_, i) => ({ id: i, c: r() < 0.08 ? 5 + r() * 20 : 0.5 + r() * 2.5, seen: 0 }));
    const gpu: SimJob[] = Array.from({ length: 150 }, (_, i) => ({ id: i, c: r() < 0.05 ? 4 + r() * 6 : 0.4 + r() * 1.1, seen: 0 }));
    const slack: SlackState | null = shared ? { stamp: null, used: 0 } : null, la: LaneState = { starved: false }, lb: LaneState = { starved: false };
    let avgA = 0, avgB = 0, t = 0;
    const clock = (): number => t, per: number[] = [];
    let f = 0;
    for (; f < 2000 && (cpu.length || gpu.length); f++) {
        const t0 = t;
        if (cpu.length) avgA = fns.lmSkinJobsRun(cpu, 4, avgA, clock, 0, 1000, (j) => { t += j.c; }, slack, f, la);
        if (gpu.length) avgB = fns.lmSkinJobsRun(gpu, 4, avgB, clock, 0, 2, (j) => { t += j.c; }, slack, f, lb);
        per.push(t - t0);
    }
    return { per, frames: f };
}
function pct(a: number[], p: number): number { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; }
function stats(list: number[]): { p50: number; p95: number; p99: number; max: number } { return { p50: pct(list, 50), p95: pct(list, 95), p99: pct(list, 99), max: Math.max.apply(null, list) }; }
{
    const before: number[] = [], after: number[] = [];
    let fb = 0, fa = 0;
    for (let s = 1; s <= 40; s++) {
        const b = simulate(O || N, false, s), a = simulate(N, true, s);
        before.push.apply(before, b.per); after.push.apply(after, a.per);
        fb += b.frames; fa += a.frames;
    }
    const sb = stats(before), sa = stats(after), f2 = (x: number): string => x.toFixed(2);
    console.log('     simulated burst (150 canvas jobs + 150 uploads, 40 seeds, fake clock), skin ms per frame p50/p95/p99/max:');
    console.log('       two budgets (before): ' + [sb.p50, sb.p95, sb.p99, sb.max].map(f2).join(' / ') + ', frames to finish ' + (fb / 40).toFixed(1));
    console.log('       shared budget (now):  ' + [sa.p50, sa.p95, sa.p99, sa.max].map(f2).join(' / ') + ', frames to finish ' + (fa / 40).toFixed(1));
    check('shared budget: p95 and p99 skin work per frame not above the two budgets', sa.p95 <= sb.p95 && sa.p99 <= sb.p99);
    check('shared budget: every skin still done, in at most twice the frames', fa <= 2 * fb);
}

/* ---- 4. the real renderer in headless Chrome ---- */
function pageLib() {
    function paint(k: number, w: number, h: number, alpha: boolean): SqCanvas {
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var x = c.getContext('2d');
        for (var i = 0; i < 6; i++) {
            x.fillStyle = 'hsl(' + ((k * 47 + i * 61) % 360) + ',75%,' + (30 + i * 9) + '%)';
            x.fillRect(i * w / 6, 0, w / 6 + 1, h);
        }
        x.fillStyle = '#fff'; x.font = '700 ' + (h / 4 | 0) + 'px Arial'; x.fillText('S' + k, w / 6, h / 2);
        if (alpha) { x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, 0, w, h / 3); }
        return c;
    }
    function img(c: SqCanvas): Promise<SqImg> {
        return new Promise<Blob>(function (d) { c.toBlob(d, 'image/png'); }).then(function (blob) {
            var im = new Image();
            im.src = URL.createObjectURL(blob);
            return im.decode().then(function () { im._lmBlob = blob; return im; });
        });
    }
    /* what cacheSkin makes: a 512 px canvas cut to a circle, with the image behind it */
    function crop(im: SqImg): SqCanvas {
        var c = document.createElement('canvas');
        c.width = c.height = 512;
        var x = c.getContext('2d');
        x.beginPath(); x.arc(256, 256, 256, 0, 2 * Math.PI, false); x.clip();
        x.drawImage(im, 0, 0, 512, 512);
        c._lmVariant = { purpose: 'cell-first', src: im, crop: null, depth: 512, rev: 512, sheet: false }; c._lmSrc = im; c._lmCircle = true;
        return c;
    }
    var imgs: SqImg[] | null = null;
    async function images(n: number): Promise<SqImg[]> {
        if (imgs && imgs.length >= n) return imgs;
        imgs = [];
        for (var k = 0; k < n; k++) imgs.push(await img(paint(k, k % 3 ? 512 : 400, 512, k % 4 === 1)));
        return imgs;
    }
    /* this version: its PixiJS scene (glbatch.js pxSetup); the previous one: its WebGL renderer */
    async function make(factorySrc: string, defaults: { defaultSettings: unknown; defaultmapsettings: unknown }): Promise<SqSetup> {
        if (factorySrc !== window.__sqOld) return window.__glb.pxSetup(factorySrc, defaults, { scale: 1 }, []);
        var env = { window: { navigator: { deviceMemory: 8 }, devicePixelRatio: 1, legendmod: { cells: [] } }, LM: { cells: [] }, application: { customSkinsCache: {} },
            defaultSettings: defaults.defaultSettings, defaultmapsettings: defaults.defaultmapsettings, ogarcopythelb: {}, ogario: {} };
        var R = ((0, eval)('(' + factorySrc + ')') as (e: typeof env) => SqRenderer)(env);
        var canvas = document.createElement('canvas');
        canvas.width = 640; canvas.height = 480;
        R.glCanvas = canvas; R.canvasWidth = 640; R.canvasHeight = 480;
        R.initWebGL();
        if (!R.gl) throw new Error('initWebGL failed');
        return { R: R, env: env };
    }
    /* the skin context: the previous version's gl, PixiJS's raw context */
    function glOf(R: SqRenderer): SqGl { return (R.gl || R._lmSkinGl())!; }
    /* the renderer gone: PixiJS destroyed, or the previous version's context lost */
    function end(o: SqSetup): void {
        if (o.R._lmPixi) window.__glb.gpuEnd(o);
        else if (o.R.gl) o.R.gl.getExtension('WEBGL_lose_context').loseContext();
    }
    /* counts createImageBitmap calls running at once, bitmaps alive, and times the skin frame jobs */
    function instrument(_R: SqRenderer) {
        var st: {
            inflight: number; maxInflight: number; alive: number; maxAlive: number; made: number; closed: number;
            jobMs: unknown[]; drawUploads3D: number; frameMs: Record<number, number>; stamp: number; firstUp: number;
            restore(): void; restoreRaf(): void;
        } = { inflight: 0, maxInflight: 0, alive: 0, maxAlive: 0, made: 0, closed: 0, jobMs: [], drawUploads3D: 0, frameMs: {}, stamp: 0, firstUp: 0, restore() { }, restoreRaf() { } };
        var cib = window.createImageBitmap;
        window.createImageBitmap = function () {
            st.inflight++; st.made++;
            if (st.inflight > st.maxInflight) st.maxInflight = st.inflight;
            return cib.apply(window, arguments as unknown as unknown[]).then(function (b) {
                st.inflight--; st.alive++;
                if (st.alive > st.maxAlive) st.maxAlive = st.alive;
                var close = b.close;
                b.close = function () { if (!b._c) { b._c = 1; st.alive--; st.closed++; } return close.call(b); };
                return b;
            }, function (e: unknown) { st.inflight--; throw e; });
        };
        st.restore = function () { window.createImageBitmap = cib; };
        var raf = window.requestAnimationFrame;
        st.frameMs = {};
        window.requestAnimationFrame = function (f: (stamp: number) => void): number {
            return raf.call(window, function (stamp: number) {
                var t = performance.now();
                st.stamp = stamp;
                f(stamp);
                st.frameMs[stamp] = (st.frameMs[stamp] || 0) + performance.now() - t;
            });
        };
        st.restoreRaf = function () { window.requestAnimationFrame = raf; };
        return st;
    }
    function frame(): Promise<number> { return new Promise(function (d) { requestAnimationFrame(d); }); }
    function texels(R: SqRenderer, layer: number): Uint8Array {
        var gl = glOf(R), fb = gl.createFramebuffer(), b = new Uint8Array(512 * 512 * 4);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, R.glSkinArray, 0, layer);
        gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, b);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.deleteFramebuffer(fb);
        if (R._lmPixi) R._lmPixi.renderer.resetState();
        return b;
    }
    function hash(b: Uint8Array): number { var h = 2166136261; for (var i = 0; i < b.length; i += 3) h = Math.imul(h ^ b[i], 16777619); return h >>> 0; }
    /* every frame: the draw asks for each skin on screen that has no layer yet (as the cell batch) */
    async function burst(factorySrc: string, defaults: { defaultSettings: unknown; defaultmapsettings: unknown }, n: number): Promise<SqBurstRes> {
        var list = await images(n);
        var o = await make(factorySrc, defaults), R = o.R;
        /* the skin canvases (as cacheSkin made them earlier) and a renderer that has run for a
         * while: the GPU process has drawn the 120 canvases and set up the context (shader
         * compiles, the 128 MB skin array). Made at once right before the burst, the first
         * upload's framebuffer check waited 100-1900 ms for that work, in both versions, longer
         * the sooner it came. */
        var nodes = list.map(crop);
        for (var w = 0; w < 30; w++) await frame();
        var st = instrument(R);
        var up: number[] = [], ou = R._lmUploadSkinJob;
        R._lmUploadSkinJob = function () { if (!up.length) st.firstUp = st.stamp; var t = performance.now(); var r = ou.apply(this, arguments as unknown as unknown[]); up.push(+(performance.now() - t).toFixed(1)); return r; };
        var gp: number[] = [], og = R._lmSkinGpuPut;
        R._lmSkinGpuPut = function () { var t = performance.now(); var r = og.apply(this, arguments as unknown as unknown[]); gp.push(+(performance.now() - t).toFixed(1)); return r; };
        var urls = list.map(function (_, i) { return 'https://skins.test/q' + i + '.png'; });
        var drawMs: number[] = [], frames = 0;
        for (; frames < 600; frames++) {
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            var t = performance.now(), missing = 0;
            for (var i = 0; i < n; i++) {
                var l = R.glSkinMap[urls[i]];
                if (l === undefined) { l = R.uploadSkinTexture(urls[i], nodes[i]); missing++; }
                if (l >= 0) R._lmSkinLayerUsed(l);
            }
            drawMs.push(performance.now() - t);
            if (!missing) break;
            await frame();
        }
        st.restore(); st.restoreRaf();
        var hashes = urls.map(function (u) { var lv = R.glSkinMap[u]; return lv !== undefined && lv >= 0 ? hash(texels(R, lv)) : -1; });
        /* the frame of the first upload into a new context is left out of the per-frame numbers
         * (returned as warm): 20-170 ms in both versions, mostly the first _lmSkinGpuPut */
        var warm = st.frameMs[st.firstUp] || 0;
        var fm = Object.keys(st.frameMs).sort(function (a, b) { return Number(a) - Number(b); }).filter(function (k) { return +k !== st.firstUp; }).map(function (k) { return st.frameMs[Number(k)]; });
        var err = glOf(R).getError();
        end(o);
        return { frames: frames, uploaded: hashes.filter(function (h) { return h !== -1; }).length, hashes: hashes, maxInflight: st.maxInflight,
            maxAliveMB: st.maxAlive, made: st.made, closed: st.closed, jobMs: fm, drawMs: drawMs, glError: err, up: up, gp: gp, warm: warm };
    }
    /* skins asked for once and then no more for over 60 frames: 8 whose decode is running
     * (closed when it finishes) and 6 plain canvases waiting in the ready queue (dropped by the
     * next frame job); 20 others stay on screen. Then all are asked for again. */
    async function stale(factorySrc: string, defaults: { defaultSettings: unknown; defaultmapsettings: unknown }): Promise<SqStaleRes> {
        var list = await images(28);
        var o = await make(factorySrc, defaults), R = o.R, st = instrument(R);
        var nodes = list.map(crop), urls = list.map(function (_, i) { return 'https://skins.test/s' + i + '.png'; });
        var plain: SqCanvas[] = [], purls: string[] = [];
        for (var p = 0; p < 6; p++) {
            var pc = crop(list[p]);
            delete pc._lmVariant; pc._lmSrc = null;
            plain.push(pc);
            purls.push('https://skins.test/p' + p + '.png');
        }
        R._glSkinFrame = 1;
        for (var i = 20; i < 28; i++) R.uploadSkinTexture(urls[i], nodes[i]);
        for (p = 0; p < 6; p++) R.uploadSkinTexture(purls[p], plain[p]);
        /* 100 frames pass before any of them is done (as when the queue is long) */
        R._glSkinFrame += 100;
        var f: number;
        for (f = 0; f < 400; f++) {
            R._glSkinFrame++;
            var miss = 0;
            for (i = 0; i < 20; i++) {
                var l = R.glSkinMap[urls[i]];
                if (l === undefined) { l = R.uploadSkinTexture(urls[i], nodes[i]); miss++; }
                if (l >= 0) R._lmSkinLayerUsed(l);
            }
            await frame();
            if (!miss && !st.inflight && !(R._lmSkinReady || []).length) break;
        }
        var on = 0, off = 0;
        for (i = 0; i < 28; i++) { var lv = R.glSkinMap[urls[i]]; if (lv !== undefined && lv >= 0) { if (i < 20) on++; else off++; } }
        for (p = 0; p < 6; p++) { var pv = R.glSkinMap[purls[p]]; if (pv !== undefined && pv >= 0) off++; }
        var aliveAfter = st.alive;
        /* asked for again: uploaded */
        for (f = 0; f < 300; f++) {
            R._glSkinFrame++;
            var miss2 = 0;
            for (i = 0; i < 34; i++) {
                var u = i < 28 ? urls[i] : purls[i - 28], nd = i < 28 ? nodes[i] : plain[i - 28];
                var l2 = R.glSkinMap[u];
                if (l2 === undefined) { l2 = R.uploadSkinTexture(u, nd); miss2++; }
                if (l2 >= 0) R._lmSkinLayerUsed(l2);
            }
            if (!miss2) break;
            await frame();
        }
        var again = 0;
        for (i = 20; i < 34; i++) { var av = R.glSkinMap[i < 28 ? urls[i] : purls[i - 28]]; if (av !== undefined && av >= 0) again++; }
        st.restore(); st.restoreRaf();
        end(o);
        return { on: on, off: off, aliveAfter: aliveAfter, again: again, closed: st.closed, made: st.made };
    }
    /* an image createImageBitmap could not decode (_lmBmpFail): where its upload happens and its texels */
    async function fallback(factorySrc: string, defaults: { defaultSettings: unknown; defaultmapsettings: unknown }): Promise<SqFallbackRes> {
        var list = await images(3);
        var o = await make(factorySrc, defaults), R = o.R, gl = glOf(R);
        var inDraw = 0, drawing = false, t3 = gl.texSubImage3D, upMs: number[] = [];
        /* upMs: main-thread time of each upload from the picture itself, with the GPU wait it
         * causes (a 1-pixel readback right after it, which waits for the upload to finish) */
        gl.texSubImage3D = function () {
            if (drawing) inDraw++;
            var ts = performance.now(), r = t3.apply(gl, arguments as unknown as unknown[]);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
            upMs.push(+(performance.now() - ts).toFixed(2));
            return r;
        };
        var res: number[] = [];
        for (var k = 0; k < 3; k++) {
            var node = list[k];
            node._lmBmpFail = true;
            /* the second one (512 x 512): a picture whose width reads 0 (it has its natural size) */
            if (k === 1) Object.defineProperty(node, 'width', { configurable: true, get: function () { return 0; } });
            var url = 'https://skins.test/f' + k + '.png', got: number | undefined, f = 0;
            for (; f < 100; f++) {
                R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                drawing = true;
                got = R.glSkinMap[url] === undefined ? R.uploadSkinTexture(url, node) : R.glSkinMap[url];
                drawing = false;
                if (got !== undefined && got >= 0) break;
                await frame();
            }
            res.push(got !== undefined && got >= 0 ? hash(texels(R, got)) : -1);
            delete node._lmBmpFail;
            if (k === 1) delete node.width;
        }
        gl.texSubImage3D = t3;
        var err = gl.getError();
        end(o);
        return { hashes: res, inDraw: inDraw, glError: err, upMs: upMs };
    }
    /* decodes started, then the context is lost before they finish */
    async function lost(factorySrc: string, defaults: { defaultSettings: unknown; defaultmapsettings: unknown }): Promise<SqLostRes> {
        var list = await images(8);
        var o = await make(factorySrc, defaults), R = o.R, st = instrument(R);
        var nodes = list.map(crop);
        R._glSkinFrame = 1;
        for (var i = 0; i < 8; i++) R.uploadSkinTexture('https://skins.test/l' + i + '.png', nodes[i]);
        glOf(R).getExtension('WEBGL_lose_context').loseContext();
        if (R.gl) R.gl = null;
        var t0 = performance.now();
        while (st.inflight && performance.now() - t0 < 5000) await frame();
        var aliveAtOnce = st.alive;
        for (i = 0; i < 5; i++) await frame();
        st.restore(); st.restoreRaf();
        if (R._lmPixi) window.__glb.gpuEnd(o);
        return { made: st.made, aliveAtOnce: aliveAtOnce, alive: st.alive };
    }
    return { burst: burst, stale: stale, fallback: fallback, lost: lost };
}

async function browser(): Promise<void> {
    let glb: typeof glbatchMod | undefined;
    try { glb = require('./glbatch.js') as typeof glbatchMod; } catch (_e) { console.log('     (glbatch.js not loadable: browser part skipped)'); return; }
    const chrome = glb.findChrome();
    if (!chrome) { console.log('     (Chrome not found: browser part skipped)'); return; }
    if (!OLD_SRC) { console.log('     (previous version not available: browser part skipped)'); return; }
    const NEW = glb.rendererFactory(NEW_SRC), OLD = glb.rendererFactory(OLD_SRC);
    const port = 9800 + Math.floor(Math.random() * 400);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-skinqueue-'));
    /* no live server, relay or other internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
    const guard = offline.guard('skinqueue');
    const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run',
        '--no-default-browser-check', '--ignore-gpu-blocklist', '--window-size=800,600',
        ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] : []), ...guard.args, 'about:blank'], { stdio: 'ignore' });
    const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
    let ws: MinimalWebSocket | undefined;
    const close = (): void => { if (ws) console.log('     ' + guard.summary()); try { if (ws) ws.close(); } catch (_e) { } proc.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_e) { } }, 300); };
    try {
        let ver: unknown;
        for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch (_e) { await sleep(200); } }
        if (!ver) { console.log('     (Chrome did not start: browser part skipped)'); return; }
        const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json() as Array<{ type: string; webSocketDebuggerUrl: string }>;
        const page = list.find((t) => t.type === 'page')!;
        ws = new WebSocket(page.webSocketDebuggerUrl);
        let id = 0;
        const pending = new Map<number, (m: CdpMsg) => void>(), errors: string[] = [];
        ws.onmessage = (ev) => {
            const m = JSON.parse(String(ev.data)) as CdpMsg;
            if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); return; }
            guard.event(m as Parameters<typeof guard.event>[0]);
            if (m.method === 'Runtime.exceptionThrown' && m.params?.exceptionDetails) {
                errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || 'unknown error');
            }
        };
        await new Promise<void>((r) => { ws!.onopen = () => r(); });
        const send = (method: string, params?: Record<string, unknown>, sessionId?: string): Promise<CdpMsg> =>
            new Promise((r) => { const i = ++id; pending.set(i, r); ws!.send(JSON.stringify(sessionId ? { id: i, method, params: params || {}, sessionId } : { id: i, method, params: params || {} })); });
        const evaluate = async <T>(expr: string): Promise<T> => {
            const m = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
            if (m.error) throw new Error(m.error.message);
            if (m.result?.exceptionDetails) throw new Error((m.result.exceptionDetails.exception && m.result.exceptionDetails.exception.description) || m.result.exceptionDetails.text);
            return m.result?.result?.value as T;
        };
        await send('Runtime.enable');
        await guard.install(send, { sessions: true });
        /* PixiJS (the vendored bundle) and glbatch.js's page helpers for this version's renderer */
        await evaluate(fs.readFileSync(path.join(root, 'LMexpress', 'vendor', 'pixi-8.23.0.min.js'), 'utf8') + '\n;typeof PIXI');
        await evaluate('window.__glbSkinned = {}; window.__glb = (' + glb.pageLib.toString() + ')(); window.__sq = (' + pageLib.toString() + ')(); window.__sqOld = ' + JSON.stringify(OLD.factory) + '; window.__sqNew = ' + JSON.stringify(NEW.factory) +
            '; window.__sqDefaults = ' + NEW.defaults + '; true');

        /* alternating runs: the machine may be busy, so old and new take turns */
        const runs = +opt('--runs', '3');
        const res: { old: SqBurstRes[]; new: SqBurstRes[] } = { old: [], new: [] };
        for (let r = 0; r < runs; r++) {
            for (const which of (r % 2 ? ['new', 'old'] : ['old', 'new']) as Array<'old' | 'new'>) {
                res[which].push(await evaluate<SqBurstRes>('__sq.burst(__sq' + (which === 'old' ? 'Old' : 'New') + ', __sqDefaults, 120)'));
            }
        }
        const f2 = (x: number): string => x.toFixed(2);
        const all = <T>(k: 'old' | 'new', f: (x: SqBurstRes) => T[]): T[] => ([] as T[]).concat.apply([], res[k].map(f));
        for (const k of ['old', 'new'] as const) {
            const j = stats(all(k, (x) => x.jobMs)), d = stats(all(k, (x) => x.drawMs));
            console.log('     120 new skins at once, ' + k + ' (' + runs + ' runs): skin frame jobs ms p50/p95/p99/max ' + [j.p50, j.p95, j.p99, j.max].map(f2).join('/') +
                ', draw-side ms p50/p95/p99/max ' + [d.p50, d.p95, d.p99, d.max].map(f2).join('/') + ' (per run max ' + res[k].map((x) => f2(Math.max.apply(null, x.drawMs))).join(',') + ')' + ', frames until all have a layer ' + res[k].map((x) => x.frames).join(',') +
                ', createImageBitmap at once max ' + Math.max.apply(null, res[k].map((x) => x.maxInflight)) +
                ', decoded bitmaps held max ' + Math.max.apply(null, res[k].map((x) => x.maxAliveMB)) + ' (1 MB each)');
        }
        for (const k of ['old', 'new'] as const) {
            const top: Array<[number, number, number]> = [];
            res[k].forEach((x, r) => x.jobMs.forEach((v, i) => top.push([v, r, i])));
            top.sort((a, b) => b[0] - a[0]);
            console.log('       ' + k + ' slowest frame jobs (ms@run:frame): ' + top.slice(0, 8).map((t) => f2(t[0]) + '@' + t[1] + ':' + t[2]).join(' ') +
                '; frames over 16 ms ' + top.filter((t) => t[0] > 16).length + ', over 50 ms ' + top.filter((t) => t[0] > 50).length);
        }
        for (const k of ['old', 'new'] as const) console.log('       ' + k + ' frame of the first upload (left out above) ms: ' + res[k].map((x) => f2(x.warm) + ' (first _lmSkinGpuPut ' + x.gp[0] + ')').join(', '));
        const o = res.old[0];
        check('120 skins: every skin has its layer in both versions, no GL error', res.old.concat(res.new).every((x) => x.uploaded === 120 && x.glError === 0));
        check('120 skins: the same texels in every layer as the previous version', res.new.every((x) => x.hashes.join() === o.hashes.join()));
        check('120 skins: at most 8 decodes at once and at most 32 decoded bitmaps held', res.new.every((x) => x.maxInflight <= 8 && x.maxAliveMB <= 32));
        check('120 skins: every bitmap closed', res.new.every((x) => x.closed === x.made));
        const fo = all('old', (x) => [x.frames]), fn = all('new', (x) => [x.frames]);
        check('120 skins: done in at most 1.5x the frames of the previous version', Math.max.apply(null, fn) <= 1.5 * Math.max.apply(null, fo) + 5);

        const so = await evaluate<SqStaleRes>('__sq.stale(__sqOld, __sqDefaults)'), sn = await evaluate<SqStaleRes>('__sq.stale(__sqNew, __sqDefaults)');
        console.log('     stale skins: previous version ' + JSON.stringify(so) + ', now ' + JSON.stringify(sn));
        check('stale skins: the skins on screen get their layer', sn.on === 20);
        check('stale skins: skins no draw asked for in 60 frames take no layer, their bitmaps are closed', sn.off === 0 && sn.aliveAfter === 0);
        check('stale skins: asked for again later, they are uploaded', sn.again === 14 && sn.closed === sn.made);

        const ko = await evaluate<SqFallbackRes>('__sq.fallback(__sqOld, __sqDefaults)'), kn = await evaluate<SqFallbackRes>('__sq.fallback(__sqNew, __sqDefaults)');
        console.log('     undecodable image: texSubImage3D inside the draw: previous version ' + ko.inDraw + ', now ' + kn.inDraw +
            '; ms per upload with its GPU wait: previous version ' + ko.upMs.join(', ') + ', now ' + kn.upMs.join(', '));
        check('undecodable image: uploaded from the frame job, not inside the draw', kn.inDraw === 0);
        check('undecodable image: the same texels as the synchronous upload, no GL error', kn.hashes.every((h) => h !== -1) && kn.hashes.join() === ko.hashes.join() && kn.glError === 0);

        const lo = await evaluate<SqLostRes>('__sq.lost(__sqOld, __sqDefaults)'), ln = await evaluate<SqLostRes>('__sq.lost(__sqNew, __sqDefaults)');
        console.log('     decodes finishing after a context loss: bitmaps still open, previous version ' + lo.alive + ', now ' + ln.alive);
        check('context lost: bitmaps that finish decoding then are closed at once', ln.made === 8 && ln.aliveAtOnce === 0 && ln.alive === 0);
        if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); failed++; }
    } finally {
        close();
    }
}

browser().then(() => {
    console.log(failed ? failed + ' check(s) failed' : 'all skin queue checks passed');
    setTimeout(() => process.exit(failed ? 1 : 0), 400);
}, (e: unknown) => {
    const err = e as { stack?: unknown };
    console.log('skinqueue error: ' + String((err && err.stack) || e));
    setTimeout(() => process.exit(1), 400);
});
