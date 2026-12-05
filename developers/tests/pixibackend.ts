/* The PixiJS backends (#74 WP-B, R: PixiJS is the only game renderer): the backend chain of a page,
 * one candidate canvas per backend, the per-backend check of the renderer PixiJS made (P.backend), the
 * failure chain (rebuild once on a fresh canvas, then the next backend, ending with the canvas backend
 * and then the Canvas2D painters, one toast; never a custom WebGL renderer), the canvases shown in the
 * stage, the WebGPU candidate (?renderer=pixi-webgpu, opt-in), the canvas backend (?renderer=canvas or
 * =pixi-canvas, #74 B6), the start at boot (#74 B3), a change of the renderer setting on the page, and
 * the renderer the page asks for (renderBackend, ?renderer=, an old localStorage.lmRenderer: PM-4).
 * Quick: render-pixi-init.js alone (with lmRenderBackendPref of render-backend-pref.js) in a vm with a
 * stand-in PixiJS, no browser.
 *   node developers/tests/pixibackend.js
 */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');

const root = path.join(__dirname, '..', '..');
const R = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let failed = 0;
const check = (name: string, ok: unknown, extra?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  (' + String(extra) + ')' : ''));
    if (!ok) failed++;
};

interface El {
    tagName: string; id?: string; width: number; height: number;
    style: { cssText: string; filter: string; display: string; zIndex: string; visibility: string };
    children: El[]; parentNode: El | null; listeners: Record<string, Array<(e: unknown) => void>>;
    ctxKind?: string; nextElementSibling?: El | null;
    appendChild(c: El): El; removeChild(c: El): void;
    addEventListener(k: string, f: (e: unknown) => void): void;
    removeEventListener(k: string, f: (e: unknown) => void): void;
    getContext(kind: string, attrs?: unknown): unknown;
}
interface FakeGl { lost: boolean; isContextLost(): boolean; getContextAttributes(): { antialias: boolean }; getExtension(): null; getParameter(): number }
interface PState {
    state: string; kind?: string; backend?: string; canvas: El; err: string; renderer: FakeRenderer | null;
    promise: Promise<unknown> | null; lost: boolean; gl?: unknown; linkFail?: string; [k: string]: unknown;
}
interface FakeRenderer {
    name: string; gl?: FakeGl; context?: { webGLVersion: number }; destroyed: number;
    gpu?: { device: FakeDevice }; canvasContext?: { rootContext: unknown } | null;
    init(o: Record<string, unknown>): Promise<void>; destroy(): void; resize(): void; render(): void; resetState(): void;
}
interface FakeDevice { lost: Promise<{ message: string }>; loseNow(m: string): void; listeners: Record<string, Array<(e: unknown) => void>>; addEventListener(k: string, f: (e: unknown) => void): void; removeEventListener(k: string, f: (e: unknown) => void): void }
interface Dr {
    canvas: El | null; gl: unknown; glCanvas: unknown;
    _lmPixi: PState | null; _lmPixiWait: PState | null; _lmPixiOff?: boolean; _lmPixiStep?: number;
    _lmPixiChain(): string[]; _lmPixiKind(): string;
    _lmPixiSetCanvas(kind?: string): boolean; _lmPixiStart(): Promise<unknown> | null;
    _lmPixiTick(now: number): void; _lmPixiFail(e: unknown): void; _lmPixiSettingChanged(): void;
    _lmPixiBackendBad(P: PState, R: FakeRenderer): string; _lmPixiCtxGone(P: PState): boolean;
    _lmPixiCan(): number; _lmPixiExtras(P: PState, on: boolean): void;
    [k: string]: unknown;
}
interface Page { dr: Dr; win: Record<string, unknown>; ctx: vm.Context; main: El; parent: El; notes: string[]; toasts: string[]; timers: Array<[() => void, number]> }

function el(tag: string): El {
    const e: El = {
        tagName: tag.toUpperCase(), width: 0, height: 0,
        style: { cssText: '', filter: '', display: '', zIndex: '', visibility: '' },
        children: [], parentNode: null, listeners: {},
        appendChild(c: El): El { c.parentNode = e; e.children.push(c); return c; },
        removeChild(c: El): void { e.children.splice(e.children.indexOf(c), 1); c.parentNode = null; },
        addEventListener(k: string, f: (ev: unknown) => void): void { (e.listeners[k] = e.listeners[k] || []).push(f); },
        removeEventListener(k: string, f: (ev: unknown) => void): void { const L = e.listeners[k] || []; if (L.indexOf(f) >= 0) L.splice(L.indexOf(f), 1); },
        getContext(kind: string): unknown {
            if (e.ctxKind && e.ctxKind !== kind) return null;
            e.ctxKind = kind;
            return kind === 'webgl2' ? fakeGl() : null;
        }
    };
    return e;
}
function fakeGl(): FakeGl {
    return { lost: false, isContextLost() { return this.lost; }, getContextAttributes: () => ({ antialias: true }), getExtension: () => null, getParameter: () => 4096 };
}
function fakeDevice(): FakeDevice {
    let fire: (v: { message: string }) => void = () => { };
    const d: FakeDevice = {
        lost: new Promise((res) => { fire = res; }), listeners: {},
        loseNow(m: string) { fire({ message: m }); },
        addEventListener(k: string, f: (ev: unknown) => void) { (d.listeners[k] = d.listeners[k] || []).push(f); },
        removeEventListener(k: string, f: (ev: unknown) => void) { const L = d.listeners[k] || []; if (L.indexOf(f) >= 0) L.splice(L.indexOf(f), 1); }
    };
    return d;
}
/* a PixiJS stand-in: WebGLRenderer on the context it is given (name / version as asked), WebGPURenderer
 * with a device, isWebGPUSupported as asked */
interface PixiOpts { glName?: string; glVersion?: number; gpu?: boolean; gpuName?: string; no2d?: boolean }
function fakePixi(o: PixiOpts, made: FakeRenderer[]): Record<string, unknown> {
    class WebGLRenderer implements FakeRenderer {
        name = o.glName || 'webgl'; gl?: FakeGl; context?: { webGLVersion: number }; destroyed = 0;
        constructor() { made.push(this); }
        init(a: Record<string, unknown>): Promise<void> { this.gl = a.context as FakeGl; this.context = { webGLVersion: o.glVersion || 2 }; return Promise.resolve(); }
        destroy() { this.destroyed++; } resize() { } render() { } resetState() { }
    }
    class WebGPURenderer implements FakeRenderer {
        name = o.gpuName || 'webgpu'; destroyed = 0; gpu?: { device: FakeDevice };
        constructor() { made.push(this); }
        init(): Promise<void> { this.gpu = { device: fakeDevice() }; return Promise.resolve(); }
        destroy() { this.destroyed++; } resize() { } render() { } resetState() { }
    }
    class CanvasRenderer implements FakeRenderer {
        name = 'canvas'; destroyed = 0; canvasContext?: { rootContext: unknown } | null; opts?: Record<string, unknown>;
        constructor() { made.push(this); }
        init(a: Record<string, unknown>): Promise<void> { this.opts = a; this.canvasContext = { rootContext: o.no2d ? null : {} }; return Promise.resolve(); }
        destroy() { this.destroyed++; } resize() { } render() { } resetState() { }
    }
    return { VERSION: '8.23.0', WebGLRenderer, WebGPURenderer, CanvasRenderer, isWebGPUSupported: () => Promise.resolve(!!o.gpu) };
}
const PIXI_INIT = R('LMexpress/engine/core/render/render-pixi-init.js');
/* the raw WebGL2 calls render-pixi-init.js makes through (context queries, loss, instance pointers) */
const PIXI_GL = R('LMexpress/engine/core/render/render-pixi-gl.js');
/* the renderer the page asks for (lmRenderBackendPref of render-backend-pref.js, with its page state) */
const RB_PREF_SRC = R('LMexpress/engine/core/settings/render-backend-pref.js');
const RB_PREF = RB_PREF_SRC.slice(RB_PREF_SRC.indexOf('var _lmRenderBackend = '), RB_PREF_SRC.indexOf('function lmRenderBackendNote('));
function page(query: string, settings?: Record<string, unknown>, stored?: Record<string, string>): Page {
    const parent = el('div'), main = el('canvas');
    main.id = 'canvas';
    parent.appendChild(main);
    const notes: string[] = [], toasts: string[] = [], timers: Array<[() => void, number]> = [];
    const store = new Map<string, string>(Object.entries(stored || {}));
    const win: Record<string, unknown> = {
        drawRender: {},
        getParameterByName2: (n: string): string => { const m = new RegExp('[?&]' + n + '=([^&#]*)').exec(query || ''); return m ? m[1] : ''; },
        _lmMergeDescriptors: (t: object, s: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
        innerWidth: 640, innerHeight: 400
    };
    const ctx = vm.createContext({
        window: win, document: { createElement: el },
        localStorage: { getItem: (k: string) => (store.has(k) ? store.get(k)! : null), setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } },
        defaultmapsettings: Object.assign({ renderBackend: 'auto', glAntialias: true }, settings || {}),
        console: { warn: (...a: unknown[]) => { notes.push(a.join(' ')); }, error: (...a: unknown[]) => { notes.push(a.join(' ')); }, log() { } },
        toastr: { warning: (m: string) => { toasts.push(m); }, info: (m: string) => { toasts.push(m); } },
        lmT: (k: string, v?: Record<string, string>) => k + (v ? JSON.stringify(v) : ''),
        setTimeout: (f: () => void, ms: number) => { timers.push([f, ms]); return timers.length; },
        clearTimeout: () => { },
        Promise, Map, Set, WeakMap, Error, String, Math, Number, JSON, Object
    });
    win.localStorage = ctx.localStorage;
    vm.runInContext(RB_PREF, ctx, { filename: 'render-backend-pref.js' });
    vm.runInContext(PIXI_GL, ctx, { filename: 'render-pixi-gl.js' });
    vm.runInContext(PIXI_INIT, ctx, { filename: 'render-pixi-init.js' });
    const dr = win.drawRender as Dr;
    dr.canvas = main;
    /* the custom WebGL renderer (render-scene-gate.js, retired by #74 R): recorded, never to be set up */
    const setup: string[] = [];
    (['initWebGL', 'initGridWebGL', 'initOverlayCanvas', 'resizeCanvas'] as const).forEach((k) => { dr[k] = () => { setup.push(k); }; });
    dr._lmTestSetup = setup;
    /* a made candidate is adopted at once (the adoption itself is pixiscene's): recorded, the
     * candidate stays waiting in state made */
    const adopted: PState[] = [];
    dr._lmPixiAdopt = (P: PState) => { adopted.push(P); };
    dr._lmTestAdopted = adopted;
    return { dr, win, ctx, main, parent, notes, toasts, timers };
}
const flush = (): Promise<void> => new Promise((res) => setImmediate(res));

async function main(): Promise<void> {
    /* ---- B1: the chain, one candidate canvas per backend, P.backend, the per-backend check ---- */
    {
        const p = page('');
        check('B1: the default chain is PixiJS WebGL2, then the canvas backend', JSON.stringify(p.dr._lmPixiChain()) === '["webgl","canvas"]' && p.dr._lmPixiKind() === 'webgl');
        const made: FakeRenderer[] = [];
        p.win.PIXI = fakePixi({}, made);
        p.dr._lmPixiSetCanvas();
        const W = p.dr._lmPixiWait!;
        await p.dr._lmPixiStart();
        check('B1: a WebGL2 candidate: made on its own hidden canvas, P.backend = R.name, adopted at once',
            W.kind === 'webgl' && W.state === 'made' && W.backend === 'webgl' && W.canvas.id === 'legendmod-pixi' && W.canvas.ctxKind === 'webgl2' && made.length === 1 &&
            (p.dr._lmTestAdopted as PState[])[0] === W,
            JSON.stringify({ kind: W.kind, state: W.state, backend: W.backend }));
        check('B1: its context is there (_lmPixiCtxGone false), lost: gone', !p.dr._lmPixiCtxGone(W) && ((W.renderer!.gl!.lost = true), p.dr._lmPixiCtxGone(W)));
    }
    for (const [name, o] of [['a WebGL1 renderer', { glVersion: 1 }], ['a renderer of another backend', { glName: 'webgpu' }]] as Array<[string, PixiOpts]>) {
        const p = page('');
        const made: FakeRenderer[] = [];
        p.win.PIXI = fakePixi(o, made);
        p.dr._lmPixiSetCanvas();
        const W = p.dr._lmPixiWait!;
        await p.dr._lmPixiStart();
        check('B1: the per-backend check refuses ' + name + ' for the WebGL2 candidate (disposed, one note)',
            W.state === 'failed' && !W.backend && made[0].destroyed === 1 && p.notes.length === 1 && /PixiJS gave no WebGL2 renderer/.test(p.notes[0]), p.notes.join(' | '));
    }

    /* ---- B2: the failure chain ---- */
    {
        /* a backend that fails: made again once on a fresh canvas _lmPixiRetryMs of frames later, then
         * the next backend (the canvas backend), made again once too, then the Canvas2D painters */
        const p = page('');
        const made: FakeRenderer[] = [];
        p.win.PIXI = fakePixi({}, made);
        p.dr._lmPixiTick(0);
        const W1 = p.dr._lmPixiWait!;
        await W1.promise;
        p.dr._lmPixiFail(new Error('draw failed'));
        const first = { off: p.dr._lmPixiOff, wait: !!p.dr._lmPixiWait, gone: !W1.canvas.parentNode, notes: p.notes.slice(), toasts: p.toasts.length };
        check('B2: a failure: its candidate let go, one console note (Canvas2D draws, made again once), no toast yet',
            first.off === true && !first.wait && first.gone && W1.state === 'failed' && first.notes.length === 1 &&
            /not available, Canvas2D draws: draw failed \(made again once\)/.test(first.notes[0]) && first.toasts === 0, JSON.stringify(first));
        p.dr._lmPixiTick(1000);
        p.dr._lmPixiTick(2900);
        const waited = !p.dr._lmPixiWait;
        p.dr._lmPixiTick(3000);
        const W2 = p.dr._lmPixiWait;
        check('B2: made again ' + String(p.dr._lmPixiRetryMs) + ' ms of frames after the failure (not before), the same backend on a fresh canvas',
            waited && !!W2 && W2 !== W1 && W2.canvas !== W1.canvas && W2.kind === 'webgl' && !!W2.canvas.parentNode && W2.state === 'loading');
        await W2!.promise;
        check('B2: the rebuilt candidate is made (state made, backend webgl)', W2!.state === 'made' && W2!.backend === 'webgl' && made.length === 2);
        p.dr._lmPixiFail(new Error('draw failed again'));
        check('B2: the second failure: the next backend of the chain, the canvas backend, told once in a toast naming it',
            p.dr._lmPixiKind() === 'canvas' && p.notes.length === 2 && /\(next: canvas\)/.test(p.notes[1]) &&
            p.toasts.length === 1 && /pkg\.pixibackend\.changed/.test(p.toasts[0]) && /pkg\.pixibackend\.pixiCanvas/.test(p.toasts[0]), p.notes.join(' | ') + ' / ' + p.toasts.join(' | '));
        p.dr._lmPixiTick(4000);
        p.dr._lmPixiTick(6000);
        const W3 = p.dr._lmPixiWait!;
        await W3.promise;
        check('B2: the canvas backend made ' + String(p.dr._lmPixiRetryMs) + ' ms of frames later on a fresh canvas (no WebGL2 context asked on it)',
            !!W3 && W3.kind === 'canvas' && W3.state === 'made' && W3.backend === 'canvas' && W3.canvas.ctxKind === undefined && made.length === 3);
        p.dr._lmPixiFail(new Error('canvas failed'));
        p.dr._lmPixiTick(7000);
        p.dr._lmPixiTick(9000);
        const W4 = p.dr._lmPixiWait!;
        await W4.promise;
        p.dr._lmPixiFail(new Error('canvas failed again'));
        for (let t = 10000; t <= 30000; t += 1000) p.dr._lmPixiTick(t);
        check('B2: the canvas backend failing twice ends the chain: the Canvas2D painters for the rest of the page (not tried again, no custom WebGL renderer), still one toast',
            W4 !== W3 && W4.kind === 'canvas' && !p.dr._lmPixiWait && !p.dr._lmPixi && p.dr._lmPixiOff === true && p.dr._lmPixiKind() === '' && made.length === 4 &&
            p.notes.length === 4 && /made again once/.test(p.notes[2]) && /Canvas2D draws: canvas failed again$/.test(p.notes[3]) &&
            p.toasts.length === 1 && (p.dr._lmTestSetup as string[]).length === 0, p.notes.join(' | '));
        p.dr._lmPixiSettingChanged();
        p.dr._lmPixiTick(31000);
        check('B2: the Settings choice changed: the chain starts again (PixiJS WebGL2 tried at the next frame)', !!p.dr._lmPixiWait && p.dr._lmPixiWait!.kind === 'webgl' && p.dr._lmPixiStep === 0);
    }
    {
        /* the library itself did not load (blocked, offline, 15 s): no backend can run, nothing made again */
        const p = page('');
        p.win._lmLoader = { load: () => Promise.reject(new Error('script load failed')) };
        p.dr._lmPixiTick(0);
        const W = p.dr._lmPixiWait!;
        await W.promise;
        for (let t = 1000; t <= 10000; t += 1000) p.dr._lmPixiTick(t);
        check('B2: the PixiJS library did not load: not made again, the Canvas2D painters draw for the page, one note and one toast naming Canvas2D',
            W.state === 'failed' && !p.dr._lmPixiWait && p.dr._lmPixiKind() === '' && p.notes.length === 1 && /not available, Canvas2D draws: script load failed$/.test(p.notes[0]) &&
            p.toasts.length === 1 && /pkg\.pixibackend\.canvas/.test(p.toasts[0]) && (p.dr._lmTestSetup as string[]).length === 0, p.notes.join(' | ') + ' / ' + p.toasts.join(' | '));
    }
    {
        /* PixiJS drawing (adopted) fails: dropped (#canvas shown again for the Canvas2D painters), then made again once */
        const p = page('');
        const made: FakeRenderer[] = [];
        p.win.PIXI = fakePixi({}, made);
        p.dr._lmPixiTick(0);
        const W = p.dr._lmPixiWait!;
        await W.promise;
        p.dr._lmPixiWait = null;
        p.dr._lmPixi = W;
        W.state = 'ready';
        p.main.style.filter = 'opacity(0)';
        p.dr._lmPixiFail(new Error('present failed'));
        const setup = (p.dr._lmTestSetup as string[]).join();
        const shown = p.main.style.filter === '';
        p.dr._lmPixiTick(100);
        p.dr._lmPixiTick(2100);
        const W2 = (p.dr as { _lmPixiWait: PState | null })._lmPixiWait;
        check('B2: an adopted PixiJS that fails: dropped (#canvas shown, the Canvas2D painters draw, no custom WebGL renderer set up), then PixiJS made again once on a fresh canvas',
            W.state === 'failed' && !p.dr._lmPixi && setup === '' && shown && W.renderer === null &&
            !!W2 && W2.canvas !== W.canvas && W2.kind === 'webgl' && p.toasts.length === 0 && /Canvas2D draws: present failed \(made again once\)/.test(p.notes[0]), setup + ' / ' + p.notes.join(' | '));
    }
    {
        /* the label of what draws */
        const p = page('');
        const label = (p.dr._lmPixiBackendLabel as (k?: string) => string).bind(p.dr);
        const none = label();
        p.dr._lmPixi = { state: 'ready', backend: 'canvas', lost: false } as unknown as PState;
        const cv = label();
        check('B2: the backend label: the Canvas2D painters without PixiJS, the active PixiJS backend, a PixiJS backend asked by name',
            none === 'pkg.pixibackend.canvas' && cv === 'pkg.pixibackend.pixiCanvas' && label('pixi-webgpu') === 'pkg.pixibackend.pixiWebgpu' && label('pixi-webgl') === 'pkg.pixibackend.pixiWebgl',
            [none, cv].join(' '));
    }
    {
        /* the renderer setting changed on the page (app-menu.js): a backend of the same chain head keeps
         * the PixiJS that draws; another one lets it go at the next frame and makes its own */
        const p = page('');
        const made: FakeRenderer[] = [];
        p.win.PIXI = fakePixi({}, made);
        p.dr._lmPixiTick(0);
        const W = p.dr._lmPixiWait!;
        await W.promise;
        p.dr._lmPixiWait = null;
        p.dr._lmPixi = W;
        W.state = 'ready';
        const set = (v: string): void => {
            (p.ctx.defaultmapsettings as Record<string, unknown>).renderBackend = v;
            vm.runInContext('lmRenderBackendPref(true)', p.ctx);
            p.dr._lmPixiSettingChanged();
        };
        set('webgl');
        p.dr._lmPixiTick(100);
        const kept = p.dr._lmPixi === W && W.state === 'ready';
        set('canvas');
        p.dr._lmPixiTick(200);
        const C = p.dr._lmPixiWait!;
        await C.promise;
        check('R: the renderer setting changed on the page: webgl keeps the PixiJS WebGL2 that draws; canvas lets it go at the next frame and makes the canvas backend (no custom renderer)',
            kept && W.state === 'off' && !p.dr._lmPixi && !!C && C.kind === 'canvas' && C.backend === 'canvas' && made.length === 2 && (p.dr._lmTestSetup as string[]).length === 0 && p.toasts.length === 0,
            JSON.stringify({ kept, w: W.state, c: C && C.kind }));
    }

    /* ---- B4: a canvas a module puts at #canvas's place is shown in the stage only while it is seen ---- */
    {
        const p = page('');
        const hidden = new Set<El>();
        p.win.getComputedStyle = (c: El) => ({ visibility: hidden.has(c) || c.style.visibility === 'hidden' ? 'hidden' : 'visible' });
        const over = el('canvas');
        over.width = over.height = 10;
        over.style.zIndex = p.main.style.zIndex = '3';
        p.parent.appendChild(over);
        p.main.nextElementSibling = over;
        interface Sp { visible: boolean; parent: unknown }
        const layer = {
            children: [] as Sp[],
            getChildIndex(s: Sp): number { return this.children.indexOf(s); },
            addChildAt(s: Sp, i: number): void { s.parent = this; this.children.splice(i, 0, s); },
            setChildIndex(s: Sp, i: number): void { this.children.splice(this.children.indexOf(s), 1); this.children.splice(i, 0, s); }
        };
        const bridge = { sprite: { visible: true, parent: layer } as Sp };
        layer.children.push(bridge.sprite);
        let freed = 0;
        p.dr._lmPixiBridge = () => ({ sprite: { visible: false, parent: null } as Sp });
        p.dr._lmPixiBridgeSync = () => { };
        p.dr._lmPixiBridgeFree = () => { freed++; };
        const P = { state: 'ready', canvas: el('canvas'), err: '', renderer: null, promise: null, lost: false, layers: { bridge: layer }, bridge } as unknown as PState;
        p.dr._lmPixiExtras(P, true);
        const shown = layer.children.length === 2 && layer.children[1].visible && over.style.filter === 'opacity(0)';
        hidden.add(over);
        p.dr._lmPixiExtras(P, true);
        const hiddenOk = over.style.filter === '' && freed === 1 && (P.extras as Map<El, unknown>).size === 0;
        hidden.delete(over);
        over.style.visibility = 'hidden';
        p.dr._lmPixiExtras(P, true);
        const ownHidden = over.style.filter === '' && (P.extras as Map<El, unknown>).size === 0;
        over.style.visibility = '';
        p.dr._lmPixiExtras(P, true);
        check('B4: an overlay canvas (Practice, Replay) is in the stage while seen; hidden (HUD hide: computed or its own visibility): left out, its filter given back',
            shown && hiddenOk && ownHidden && over.style.filter === 'opacity(0)' && (P.extras as Map<El, unknown>).size === 1, JSON.stringify({ shown, hiddenOk, ownHidden }));
    }

    /* ---- B5: the WebGPU candidate (?renderer=pixi-webgpu, opt-in, never stored) ---- */
    {
        const p = page('?renderer=pixi-webgpu', { renderBackend: 'webgl' });
        check('B5: ?renderer=pixi-webgpu: over the setting, WebGPU first then WebGL2 and the canvas backend, nothing stored',
            JSON.stringify(p.dr._lmPixiChain()) === '["webgpu","webgl","canvas"]' && (p.ctx.localStorage as { getItem(k: string): string | null }).getItem('lmRenderer') === null);
        (p.ctx.defaultmapsettings as Record<string, unknown>).renderBackend = 'auto';
        vm.runInContext('lmRenderBackendPref(true)', p.ctx);
        p.dr._lmPixiSettingChanged();
        check('B5: without that query (?renderer=pixi, or the Settings choice changed on the page): WebGL2, then the canvas backend',
            JSON.stringify(page('?renderer=pixi').dr._lmPixiChain()) === '["webgl","canvas"]' && JSON.stringify(p.dr._lmPixiChain()) === '["webgl","canvas"]');
    }

    /* ---- PM-4 (WP-S): renderBackend, ?renderer= over it for one page, an old localStorage.lmRenderer once ---- */
    {
        const ask = (p: Page): string => [JSON.stringify(p.dr._lmPixiChain()), vm.runInContext('lmRenderBackendPref()', p.ctx)].join(' ');
        check('PM-4: the setting: auto and webgl PixiJS WebGL2 then the canvas backend; webgpu (an import; not in the menu) WebGPU first; canvas the canvas backend alone (#74 R)',
            ask(page('')) === '["webgl","canvas"] auto' && ask(page('', { renderBackend: 'webgpu' })) === '["webgpu","webgl","canvas"] webgpu' &&
            ask(page('', { renderBackend: 'webgl' })) === '["webgl","canvas"] webgl' && ask(page('', { renderBackend: 'canvas' })) === '["canvas"] canvas',
            [ask(page('', { renderBackend: 'webgpu' })), ask(page('', { renderBackend: 'canvas' }))].join(' | '));
        check('PM-4: ?renderer= for its page: pixi auto, webgl, canvas and pixi-canvas canvas, webgpu / pixi-webgpu webgpu, any case; an unknown value: the setting',
            ask(page('?renderer=pixi', { renderBackend: 'canvas' })) === '["webgl","canvas"] auto' && ask(page('?renderer=webgl')) === '["webgl","canvas"] webgl' &&
            ask(page('?renderer=canvas')) === '["canvas"] canvas' && ask(page('?renderer=pixi-canvas', { renderBackend: 'webgl' })) === '["canvas"] canvas' &&
            ask(page('?renderer=webgpu')) === '["webgpu","webgl","canvas"] webgpu' &&
            ask(page('?renderer=PIXI-WEBGPU')) === '["webgpu","webgl","canvas"] webgpu' && ask(page('?renderer=gpu', { renderBackend: 'webgl' })) === '["webgl","canvas"] webgl');
        const old = page('', {}, { lmRenderer: 'pixi-webgpu' });
        const oldWas = ask(old), oldLeft = (old.ctx.localStorage as { getItem(k: string): string | null }).getItem('lmRenderer');
        check('PM-4: an old localStorage.lmRenderer: the same values, for that page once (no query), then removed',
            oldWas === '["webgpu","webgl","canvas"] webgpu' && oldLeft === null && ask(page('', {}, { lmRenderer: 'canvas' })) === '["canvas"] canvas' &&
            ask(page('?renderer=pixi', {}, { lmRenderer: 'webgl' })) === '["webgl","canvas"] auto' && ask(page('', {}, { lmRenderer: 'junk' })) === '["webgl","canvas"] auto', oldWas);
        const q = page('?renderer=canvas');
        const before = ask(q);
        (q.ctx.defaultmapsettings as Record<string, unknown>).renderBackend = 'webgpu';
        const written = ask(q);
        vm.runInContext('lmRenderBackendPref(true)', q.ctx);
        check('PM-4: the setting changed on the page (setSettings): it decides from then on (the page choice ends, nothing stored); a value only written (the load) does not end it',
            before === '["canvas"] canvas' && written === before && ask(q) === '["webgpu","webgl","canvas"] webgpu' && (q.ctx.localStorage as { getItem(k: string): string | null }).getItem('lmRenderer') === null);
    }
    {
        const p = page('?renderer=pixi-webgpu');
        const made: FakeRenderer[] = [];
        p.win.PIXI = fakePixi({ gpu: true }, made);
        p.dr._lmPixiTick(0);
        const W1 = p.dr._lmPixiWait!;
        await W1.promise;
        check('B5: an adapter: the WebGPU renderer made on its own canvas (no WebGL context asked on it), P.backend webgpu',
            W1.kind === 'webgpu' && W1.state === 'made' && W1.backend === 'webgpu' && W1.canvas.ctxKind === undefined && made.length === 1 && !p.dr._lmPixiCtxGone(W1),
            JSON.stringify({ kind: W1.kind, state: W1.state, backend: W1.backend, err: W1.err }));
        const dev = W1.renderer!.gpu!.device;
        (dev.listeners.uncapturederror || [])[0]?.({ error: { message: 'bad pipeline' } });
        check('B5: an uncaptured WebGPU error fails the next present (linkFail)', W1.linkFail === 'WebGPU error: bad pipeline', String(W1.linkFail));
        W1.linkFail = '';
        dev.loseNow('gpu reset');
        await flush();
        check('B5: device lost: never restored, PixiJS WebGPU let go (made again once), its error watch removed',
            W1.state === 'failed' && p.notes.length === 1 && /WebGPU device lost: gpu reset \(made again once\)/.test(p.notes[0]) && p.toasts.length === 0 &&
            !(dev.listeners.uncapturederror || []).length, p.notes.join(' | '));
        p.dr._lmPixiTick(100);
        p.dr._lmPixiTick(2100);
        const W2 = p.dr._lmPixiWait!;
        await W2.promise;
        const rebuilt = W2 !== W1 && W2.kind === 'webgpu' && W2.backend === 'webgpu';
        W2.renderer!.gpu!.device.loseNow('again');
        await flush();
        p.dr._lmPixiTick(2200);
        p.dr._lmPixiTick(4200);
        const W3 = p.dr._lmPixiWait!;
        await W3.promise;
        check('B5: lost again: the next backend, PixiJS WebGL2 on a fresh canvas, told once in a toast',
            rebuilt && W3.kind === 'webgl' && W3.backend === 'webgl' && W3.canvas.ctxKind === 'webgl2' && /\(next: webgl\)/.test(p.notes[1]) &&
            p.toasts.length === 1 && /pkg\.pixibackend\.pixiWebgl\b/.test(p.toasts[0]), p.notes.join(' | ') + ' / ' + p.toasts.join(' | '));
    }
    {
        /* no WebGPU adapter: unsupported here, so straight to WebGL2 (not made again first) */
        const p = page('?renderer=pixi-webgpu');
        const made: FakeRenderer[] = [];
        p.win.PIXI = fakePixi({ gpu: false }, made);
        p.dr._lmPixiTick(0);
        const W = p.dr._lmPixiWait!;
        await W.promise;
        check('B5: no WebGPU adapter: no renderer made, the next backend (WebGL2) without a rebuild, one note',
            W.state === 'failed' && made.length === 0 && p.dr._lmPixiKind() === 'webgl' && p.notes.length === 1 && /no WebGPU adapter \(next: webgl\)/.test(p.notes[0]), p.notes.join(' | '));
    }
    {
        /* an adapter request that never answers: the 15 s of init cover the probe, the candidate fails
         * and no init stays in flight to block the next one; a timeout is not made again (#74 B3): the
         * next backend, and the canvas backend ends the chain */
        const p = page('?renderer=pixi-webgpu');
        const made: FakeRenderer[] = [];
        p.win.PIXI = Object.assign(fakePixi({ gpu: true }, made), { isWebGPUSupported: () => new Promise<boolean>(() => { }) });
        p.dr._lmPixiTick(0);
        const W = p.dr._lmPixiWait!, n0 = p.timers.length;
        await flush();
        /* (the load timer came first and was cleared; the init clock starts with the probe) */
        const initT = p.timers.slice(n0).filter((t) => t[1] === 15000);
        initT.forEach((t) => { t[0](); });
        check('B5: a WebGPU probe that never answers: timed out within the 15 s of init, not made again (next: WebGL2, then the canvas backend), nothing left in flight',
            W.state === 'failed' && made.length === 0 && initT.length === 1 && /init timed out within 15 s \(next: webgl\)/.test(p.notes.join(' | ')) &&
            p.dr._lmPixiKind() === 'webgl' && JSON.stringify(p.dr._lmPixiChain()) === '["webgpu","webgl","canvas"]' &&
            !(p.dr as { _lmPixiInitFlight?: unknown })._lmPixiInitFlight, JSON.stringify({ state: W.state, timers: initT.length, notes: p.notes }));
    }
    {
        /* the GLSL parts are WebGL2 only: on WebGPU none is built, the scene declines (Canvas2D through
         * the bridge), raw-GL draws and the state reset are skipped */
        const p = page('?renderer=pixi-webgpu');
        const made: FakeRenderer[] = [];
        class Container { label = ''; children: unknown[] = []; addChild(c: unknown) { this.children.push(c); } }
        p.win.PIXI = Object.assign(fakePixi({ gpu: true }, made), { Container });
        const built: string[] = [];
        (['_lmPixiWorldBuild', '_lmPixiCellsBuild', '_lmPixiTextBuild', '_lmPixiFxBuild'] as const).forEach((k) => { p.dr[k] = () => { built.push(k); }; });
        p.dr._lmPixiBridge = () => ({ sprite: {} });
        p.dr._lmPixiInk = () => { };
        p.dr.GLW = { PIXI_LOADING: 28, LOST: 21, NOT_READY: 3, PIXI_TODO: 30 };
        p.dr._lmPixiTick(0);
        const W = p.dr._lmPixiWait!;
        await W.promise;
        (p.dr._lmPixiBuild as (P: PState) => void)(W);
        const gpuBuilt = built.join();
        p.dr._lmPixi = W;
        W.state = 'ready';
        let threw = '';
        try { (p.dr._lmPxRunDraw as (r: object, D: object) => void)({}, { A: { indexed: true }, n: 1 }); } catch (e) { threw = String(e); }
        const q = page('');
        q.win.PIXI = Object.assign(fakePixi({}, []), { Container });
        const builtGl: string[] = [];
        (['_lmPixiWorldBuild', '_lmPixiCellsBuild', '_lmPixiTextBuild', '_lmPixiFxBuild'] as const).forEach((k) => { q.dr[k] = () => { builtGl.push(k); }; });
        q.dr._lmPixiBridge = () => ({ sprite: {} });
        q.dr._lmPixiInk = () => { };
        q.dr._lmPixiTick(0);
        const Q = q.dr._lmPixiWait!;
        await Q.promise;
        (q.dr._lmPixiBuild as (P: PState) => void)(Q);
        check('B5: on WebGPU no GLSL part is built (stage and bridge only), the cell scene declines (PIXI_TODO), a raw-GL run draw is skipped; WebGL2 builds them all',
            gpuBuilt === '' && W.gl === null && !!W.stage && p.dr._lmPixiCan() === 30 && !threw && builtGl.length === 4 && Q.gl === Q.renderer!.gl,
            JSON.stringify({ gpuBuilt, can: p.dr._lmPixiCan(), threw, builtGl }));
        check('C2: the WebGL2 build turns the live suffix route on (liveJellyRasterProbe, liveJellyNativeProbe); the WebGPU build, with no cell part, leaves it off',
            Q.liveJellyRasterProbe === true && Q.liveJellyNativeProbe === true && W.liveJellyRasterProbe === undefined && W.liveJellyNativeProbe === undefined,
            JSON.stringify({ gl: [Q.liveJellyRasterProbe, Q.liveJellyNativeProbe], gpu: [W.liveJellyRasterProbe, W.liveJellyNativeProbe] }));
    }

    /* ---- B6: the canvas backend (?renderer=canvas or =pixi-canvas): PixiJS's CanvasRenderer shows the
     * frame the Canvas2D painters drew on #canvas (the bridge, every frame), no GPU part and no WebGL2 needed ---- */
    {
        const p = page('?renderer=pixi-canvas', { renderBackend: 'webgl' });
        check('B6: ?renderer=pixi-canvas: over the setting, the canvas backend alone, nothing stored',
            JSON.stringify(p.dr._lmPixiChain()) === '["canvas"]' && (p.ctx.localStorage as { getItem(k: string): string | null }).getItem('lmRenderer') === null);
        const made: FakeRenderer[] = [];
        class Container { label = ''; children: unknown[] = []; addChild(c: unknown) { this.children.push(c); } }
        p.win.PIXI = Object.assign(fakePixi({}, made), { Container });
        /* no WebGL2 here (and no WebGL renderer drawing): the canvas backend is made all the same */
        p.dr.gl = null;
        p.dr._lmGl2Has = false;
        /* (adopted at once with no WebGL renderer drawing: recorded, the adoption itself is pixiscene's) */
        const adopted: unknown[] = [];
        p.dr._lmPixiAdopt = (P: unknown) => { adopted.push(P); };
        p.dr._lmPixiTick(0);
        const W = p.dr._lmPixiWait!;
        await W.promise;
        check('B6: without WebGL2: the CanvasRenderer made on its own canvas (no GPU context asked on it), P.backend canvas',
            !!W && W.kind === 'canvas' && W.state === 'made' && adopted[0] === W && W.backend === 'canvas' && W.canvas.id === 'legendmod-pixi' && W.canvas.ctxKind === undefined && made.length === 1 &&
            (made[0] as unknown as { opts: Record<string, unknown> }).opts.canvas === W.canvas && !p.dr._lmPixiCtxGone(W),
            JSON.stringify(W && { kind: W.kind, state: W.state, backend: W.backend, err: W.err }));
        const built: string[] = [];
        (['_lmPixiWorldBuild', '_lmPixiCellsBuild', '_lmPixiTextBuild', '_lmPixiFxBuild', '_lmPixiInk', '_lmPixiLossWatch'] as const).forEach((k) => { p.dr[k] = () => { built.push(k); }; });
        p.dr._lmPixiBridge = () => ({ sprite: {} });
        p.dr.GLW = { PIXI_LOADING: 28, LOST: 21, NOT_READY: 3, PIXI_TODO: 30, OFF: 1 };
        (p.dr._lmPixiBuild as (P: PState) => void)(W);
        p.dr._lmPixiWait = null;
        p.dr._lmPixi = W;
        W.state = 'ready';
        check('B6: the canvas build: stage and bridge only (no GLSL part, no ink wrapper on #canvas, no live suffix route); every cell scene declines as OFF (Canvas2D draws the frame)',
            built.join() === '' && W.gl === null && !!W.stage && !!W.bridge && p.dr._lmPixiCan() === 1 && W.liveJellyRasterProbe === undefined,
            JSON.stringify({ built, can: p.dr._lmPixiCan() }));
        check('B6: the backend label of the canvas backend', (p.dr._lmPixiBackendLabel as (k: string) => string)('pixi-canvas') === 'pkg.pixibackend.pixiCanvas');
    }
    {
        /* a device without WebGL2 (WebGL1 only, or none): the canvas backend is its PixiJS backend */
        const p = page(''), q = page('?renderer=pixi-webgpu'), r = page('');
        p.dr.gl = q.dr.gl = null;
        p.dr._lmGl2Has = q.dr._lmGl2Has = false;
        r.dr._lmGl2Has = true;
        check('B6: no WebGL2: the default chain is the canvas backend; ?renderer=pixi-webgpu tries WebGPU, then the canvas backend; with WebGL2: PixiJS WebGL2, then the canvas backend',
            JSON.stringify(p.dr._lmPixiChain()) === '["canvas"]' && JSON.stringify(q.dr._lmPixiChain()) === '["webgpu","canvas"]' && JSON.stringify(r.dr._lmPixiChain()) === '["webgl","canvas"]',
            JSON.stringify([p.dr._lmPixiChain(), q.dr._lmPixiChain(), r.dr._lmPixiChain()]));
    }
    {
        const p = page('?renderer=pixi-canvas');
        const made: FakeRenderer[] = [];
        p.win.PIXI = fakePixi({ no2d: true }, made);
        p.dr._lmPixiSetCanvas();
        const W = p.dr._lmPixiWait!;
        await p.dr._lmPixiStart();
        check('B6: the per-backend check refuses a canvas renderer without a 2D context (disposed, one note)',
            W.state === 'failed' && made[0].destroyed === 1 && /PixiJS gave no canvas renderer/.test(p.notes.join(' | ')), p.notes.join(' | '));
    }

    /* ---- B3: the start at boot (setCanvas asks _lmPixiBoot); the custom WebGL renderer is never set up ---- */
    /* a page at boot: WebGL2 found on a scratch canvas, the library loaded by the feature loader
     * (recorded); initWebGL records a call (none may come) */
    const bootPage = (query: string, settings?: Record<string, unknown>, pixi?: Record<string, unknown> | null) => {
        const p = page(query, settings), loads: string[] = [];
        p.dr.gl = null;
        p.win._lmLoader = { load: (k: string) => { loads.push(k); if (pixi === null) return new Promise(() => { }); p.win.PIXI = pixi; return Promise.resolve(); } };
        p.dr.initWebGL = () => { (p.dr._lmTestSetup as string[]).push('initWebGL'); p.dr.gl = {}; };
        const adopted: unknown[] = [];
        p.dr._lmPixiAdopt = (P: PState) => { adopted.push(P); p.dr._lmPixiWait = null; p.dr._lmPixi = P; P.state = 'ready'; };
        return { p, loads, adopted, setup: p.dr._lmTestSetup as string[] };
    };
    const boot = (p: Page): boolean => (p.dr._lmPixiBoot as () => boolean)();
    {
        const made: FakeRenderer[] = [];
        const b = bootPage('', {}, fakePixi({}, made));
        const on = boot(b.p);
        const W = b.p.dr._lmPixiWait!;
        check('B3: at boot: the canvas of the first backend added hidden and L.load(\'pixi\') started now, no custom WebGL renderer set up',
            on === true && !!W && W.kind === 'webgl' && W.state === 'loading' && b.loads.join() === 'pixi' && /display:none/.test(W.canvas.style.cssText) &&
            b.setup.length === 0, JSON.stringify({ on, loads: b.loads, setup: b.setup }));
        await W.promise;
        check('B3: its init done: adopted at once (the Canvas2D painters drew until then), still no custom WebGL renderer',
            b.adopted[0] === W && b.p.dr._lmPixi === W && made.length === 1 && b.setup.length === 0 && !b.p.dr.gl);
    }
    {
        const runs = [bootPage('?renderer=webgl'), bootPage('', { renderBackend: 'webgl' }), bootPage('?renderer=canvas'), bootPage('', { renderBackend: 'canvas' })];
        const res = runs.map((b) => boot(b.p) + ' ' + b.loads.join() + ' ' + (b.p.dr._lmPixiWait ? b.p.dr._lmPixiWait.kind : '-') + ' ' + b.setup.length);
        check('B3: every renderer choice boots PixiJS: webgl (query or setting) PixiJS WebGL2, canvas (query or setting) the canvas backend; never the custom WebGL renderer',
            res.join(' / ') === 'true pixi webgl 0 / true pixi webgl 0 / true pixi canvas 0 / true pixi canvas 0', res.join(' / '));
    }
    {
        /* the WebGL2 init does not answer within 15 s: not made again, the canvas backend next (the
         * Canvas2D painters draw meanwhile), told once */
        const made: FakeRenderer[] = [];
        const X = fakePixi({}, made);
        class Hang { name = 'webgl'; destroyed = 0; constructor() { made.push(this as unknown as FakeRenderer); } init(): Promise<void> { return new Promise(() => { }); } destroy() { this.destroyed++; } }
        X.WebGLRenderer = Hang;
        const b = bootPage('', {}, X);
        boot(b.p);
        const W = b.p.dr._lmPixiWait!;
        await flush();
        const initT = b.p.timers.filter((t) => t[1] === 15000);
        initT[initT.length - 1][0]();
        const first = { state: W.state, setup: b.setup.join(), kind: b.p.dr._lmPixiKind(), chain: b.p.dr._lmPixiChain(), notes: b.p.notes.slice(), toasts: b.p.toasts.slice() };
        check('B3: the init timed out at boot: not made again, the canvas backend next, Canvas2D draws meanwhile, one note and one toast',
            first.state === 'failed' && first.setup === '' && first.kind === 'canvas' && JSON.stringify(first.chain) === '["webgl","canvas"]' &&
            first.notes.length === 1 && /not available, Canvas2D draws: PixiJS init timed out within 15 s \(next: canvas\)/.test(first.notes[0]) &&
            first.toasts.length === 1 && /pkg\.pixibackend\.pixiCanvas/.test(first.toasts[0]), JSON.stringify(first));
        b.p.dr._lmPixiTick(1000);
        b.p.dr._lmPixiTick(3000);
        const W2 = b.p.dr._lmPixiWait!;
        await W2.promise;
        check('B3: ' + String(b.p.dr._lmPixiRetryMs) + ' ms of frames later the canvas backend is made and adopted (the stalled WebGL2 init does not hold it back)',
            W2 !== W && W2.kind === 'canvas' && W2.backend === 'canvas' && b.adopted[0] === W2 && b.setup.length === 0 && !b.p.dr.gl, JSON.stringify({ kind: W2.kind, state: W2.state, err: W2.err }));
    }
    {
        /* the library not loaded within 15 s: no PixiJS backend can run; the Canvas2D painters draw for the page */
        const b = bootPage('', {}, null);
        boot(b.p);
        const W = b.p.dr._lmPixiWait!;
        const loadT = b.p.timers.filter((t) => t[1] === 15000);
        loadT[0][0]();
        for (let t = 1000; t <= 10000; t += 1000) b.p.dr._lmPixiTick(t);
        check('B3: the library not loaded within 15 s at boot: not tried again, Canvas2D draws, one note and one toast naming Canvas2D',
            W.state === 'failed' && !b.p.dr._lmPixiWait && b.p.dr._lmPixiKind() === '' && b.setup.length === 0 && !b.p.dr.gl &&
            b.p.notes.length === 1 && /not available, Canvas2D draws: PixiJS not loaded within 15 s$/.test(b.p.notes[0]) &&
            b.p.toasts.length === 1 && /pkg\.pixibackend\.canvas/.test(b.p.toasts[0]), b.p.notes.join(' | ') + ' / ' + b.p.toasts.join(' | ') + ' / ' + b.setup.join());
    }
    {
        /* a failure that is not a timeout (no WebGL2 renderer given): made again once with Canvas2D
         * drawing meanwhile, then the canvas backend, never the custom WebGL renderer */
        const made: FakeRenderer[] = [];
        const b = bootPage('', {}, fakePixi({ glVersion: 1 }, made));
        boot(b.p);
        await b.p.dr._lmPixiWait!.promise;
        const meanwhile = b.setup.join();
        b.p.dr._lmPixiTick(1000);
        b.p.dr._lmPixiTick(3000);
        const W2 = b.p.dr._lmPixiWait!;
        await W2.promise;
        b.p.dr._lmPixiTick(4000);
        b.p.dr._lmPixiTick(6000);
        const W3 = b.p.dr._lmPixiWait!;
        await W3.promise;
        check('B3: a failed init at boot: made again once (Canvas2D meanwhile), then the canvas backend made and adopted; one toast naming it',
            meanwhile === '' && made.length === 3 && W2.state === 'failed' && W3.kind === 'canvas' && b.adopted[0] === W3 && b.p.dr._lmPixi === W3 && b.setup.join() === '' &&
            /\(next: canvas\)/.test(b.p.notes[1]) && b.p.toasts.length === 1 && /pkg\.pixibackend\.pixiCanvas/.test(b.p.toasts[0]),
            b.setup.join() + ' / ' + b.p.notes.join(' | ') + ' / ' + b.p.toasts.join(' | '));
    }
    {
        /* the renderer setting turned to canvas before PixiJS WebGL2 was adopted: that candidate let go,
         * the canvas backend loads at the next frame */
        const b = bootPage('', {}, null);
        boot(b.p);
        const W = b.p.dr._lmPixiWait!;
        (b.p.ctx.defaultmapsettings as Record<string, unknown>).renderBackend = 'canvas';
        vm.runInContext('lmRenderBackendPref(true)', b.p.ctx);
        b.p.dr._lmPixiSettingChanged();
        b.p.dr._lmPixiTick(100);
        const W2 = b.p.dr._lmPixiWait;
        check('B3: the renderer setting turned to canvas before PixiJS was adopted: the WebGL2 candidate let go, the canvas backend loading, no custom WebGL renderer',
            W.state === 'off' && !!W2 && W2 !== W && W2.kind === 'canvas' && W2.state === 'loading' && b.loads.length === 2 && b.setup.join() === '', b.setup.join());
    }

    console.log(failed ? failed + ' check(s) failed' : 'pixibackend ok');
    process.exit(failed ? 1 : 0);
}
main().catch((e: unknown) => { console.log('FAIL pixibackend threw: ' + String(e && (e as Error).stack || e)); process.exit(1); });
