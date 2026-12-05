/* More than 128 skins on screen: the WebGL skin texture array holds 128 skins; when every layer
 * was drawn in this or the previous frame, a second array of 128 layers is made (layers
 * 128-255, sampled from u_skinArray2) instead of leaving the other skins body-only.
 *
 * Without a browser: lmSkinLayersGrow and the layer pick over both arrays.
 * In headless Chrome (skipped without Chrome), the real drawRender:
 *   - 160 different skins drawn in every frame: every one gets its own layer (the version in git
 *     before the second array, 49b0ccf1^ or --ref REV or --old FILE, gives 128 and leaves 32
 *     body-only), with the same texels as the previous version uploads for that skin;
 *   - the cell shader and the jelly shader: cells whose skins are in the second array give the
 *     same frame, to the bit, as the same cells with the same skins in the first array;
 *   - 100 skins (fewer than 128): no second array is made (no extra GPU memory);
 *   - a context lost while it had a second array: the next context never makes one.
 * The frames of 128 skins or fewer are compared with the previous version by glbatch.js
 * (node developers/tests/glbatch.js --ref HEAD).
 * Usage: node developers/tests/skinbanks.js [--ref REV] [--old FILE] [--new FILE] */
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

interface SkinLayersState {
    max: number;
    used: number[];
    owner: unknown[];
}
interface LayerVmCtx {
    lmSkinLayersNew: (n: number) => SkinLayersState;
    lmSkinLayerPick: (st: SkinLayersState, frame: number) => number;
    lmSkinLayerTake: (st: SkinLayersState, layer: number, entry: { keys: string[] }, frame: number) => void;
    lmSkinLayerTouch: (st: SkinLayersState, layer: number, frame: number) => void;
    lmSkinLayersGrow: (st: SkinLayersState, n: number) => void;
}
interface SbCanvas2D {
    fillStyle: string;
    font: string;
    globalCompositeOperation: string;
    fillRect(x: number, y: number, w: number, h: number): void;
    fillText(txt: string, x: number, y: number): void;
}
interface SbCanvas {
    width: number;
    height: number;
    getContext(kind: '2d'): SbCanvas2D;
    addEventListener(type: string, fn: (e: { preventDefault(): void }) => void, opts?: { once?: boolean }): void;
}
interface SbGl {
    READ_FRAMEBUFFER: number;
    COLOR_ATTACHMENT0: number;
    TEXTURE_2D_ARRAY: number;
    RGBA: number;
    UNSIGNED_BYTE: number;
    createFramebuffer(): unknown;
    deleteFramebuffer(fb: unknown): void;
    bindFramebuffer(target: number, fb: unknown): void;
    framebufferTextureLayer(target: number, att: number, tex: unknown, lvl: number, layer: number): void;
    readPixels(x: number, y: number, w: number, h: number, fmt: number, typ: number, dst: Uint8Array): void;
    bindTexture(target: number, tex: unknown): void;
    texSubImage3D(t: number, lvl: number, x: number, y: number, z: number, w: number, h: number, d: number, fmt: number, typ: number, src: SbCanvas): void;
    getError(): number;
    getExtension(name: string): { loseContext(): void; restoreContext(): void };
}
interface SbRenderer {
    gl: SbGl | null;
    glCanvas: SbCanvas;
    canvasWidth: number;
    canvasHeight: number;
    glSkinArray: unknown;
    glSkinArray2: unknown;
    glSkinMap: Record<string, number | undefined>;
    _glSkinLayers: SkinLayersState | null;
    _glSkinFrame?: number;
    initWebGL(): void;
    _lmLegacyMainLost(cv: SbCanvas): void;
    uploadSkinTexture(url: string, cv: SbCanvas): number;
    _lmSkinLayerUsed(l: number): void;
    _lmSkinBankAdd(): boolean;
    _lmSkinLayers(): SkinLayersState;
}
interface SbEnv {
    application: { customSkinsMap: Record<string, string | undefined>; customSkinsCache: Record<string, SbCanvas> };
}
interface SbManyRes {
    frames: number;
    mapped: number;
    distinct: number;
    high: number;
    second: boolean;
    hashes: number[];
    glError: number;
}
interface SbOracleRes {
    okHi: boolean;
    okLo: boolean;
    differing: number;
    lit: number;
    skinnedDiff: number;
    glError: number;
}
interface SbLostRes {
    made: boolean;
    secondAfter: boolean;
    addAfter: boolean;
    layers: number;
}
interface CdpMsg {
    id?: number;
    method?: string;
    params?: { exceptionDetails?: { exception?: { description?: string }; text?: string } };
    error?: { message: string };
    result?: { result?: { value: unknown }; exceptionDetails?: { exception?: { description?: string }; text?: string } };
}
interface GlbPageHelper {
    setup(src: string, defaults: Record<string, unknown>, cfg: Record<string, unknown>, scene: unknown[]): { R: SbRenderer; env: SbEnv };
    frame(o: { R: SbRenderer; env: SbEnv }): boolean;
    pixels(R: SbRenderer): Uint8Array;
}

interface MinimalWebSocket {
    onmessage: ((ev: { data: string }) => void) | null;
    onopen: (() => void) | null;
    send(data: string): void;
    close(): void;
}
declare const WebSocket: new (url: string) => MinimalWebSocket;
declare const document: { createElement(tag: 'canvas'): SbCanvas };
declare const window: { __glbSkinned: Record<string, unknown> };
declare function requestAnimationFrame(cb: (t: number) => void): number;

const root = path.join(__dirname, '..', '..');
const args = process.argv.slice(2);
function opt(name: string, def: string): string;
function opt(name: string, def: null): string | null;
function opt(name: string, def: string | null): string | null {
    const i = args.indexOf(name);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
}
const NEW_SRC = _lmReadSource(opt('--new', _lmResolvePath('ogario/' + ('ogario.v4.js')))).replace(/\r\n/g, '\n');
/* the parent of the second-array commit: 49b0ccf1 on origin/master, 5d1381a5 in a checkout that
 * made it before it was rebased. HEAD has held the second array since that commit, so the
 * "previous version" was the new one and gave 160 layers too */
const OLD_REFS = opt('--ref', null) ? [opt('--ref', null)!] : ['49b0ccf1^', '5d1381a5^'];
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

/* a top-level function, or (asMethod) an object method name(...) { ... } */
function grab(src: string, name: string, asMethod?: boolean): string | null {
    const m = new RegExp(asMethod ? '^ +' + name + '\\([\\w, ]*\\) \\{' : '^(?:    )?function ' + name + '\\(', 'm').exec(src);
    if (!m) return null;
    let d = 0;
    for (let k = src.indexOf('{', m.index); k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(m.index, k + 1);
    }
    return null;
}
let failed = 0;
const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };

/* ---- 1. layer bookkeeping ---- */
{
    const C = {} as LayerVmCtx;
    vm.createContext(C);
    vm.runInContext(['lmSkinLayersNew', 'lmSkinLayerPick', 'lmSkinLayerTake', 'lmSkinLayerTouch', 'lmSkinLayersGrow'].map((n) => grab(NEW_SRC, n)).join('\n'), C);
    const st = C.lmSkinLayersNew(4);
    for (let i = 0; i < 4; i++) C.lmSkinLayerTake(st, C.lmSkinLayerPick(st, 10), { keys: ['a' + i] }, 10);
    check('all layers drawn this frame: none free', C.lmSkinLayerPick(st, 10) === -1);
    C.lmSkinLayersGrow(st, 4);
    const got: number[] = [];
    for (let i = 0; i < 4; i++) { const l = C.lmSkinLayerPick(st, 10); got.push(l); C.lmSkinLayerTake(st, l, { keys: ['b' + i] }, 10); }
    check('grown: the new layers are handed out in order after the old ones', got.join() === '4,5,6,7' && st.max === 8 && st.used.length === 8 && st.owner.length === 8);
    check('grown: full again in the same frame', C.lmSkinLayerPick(st, 10) === -1);
    C.lmSkinLayerTouch(st, 6, 12);
    check('grown: the least recently drawn layer over both arrays is reused later', C.lmSkinLayerPick(st, 12) === 0 && (C.lmSkinLayerTouch(st, 7, 12), C.lmSkinLayerTouch(st, 6, 12), true));
    check('touch covers the new layers', st.used[7] === 12);
}

/* ---- 1b. #74 PX-SKIN-BANK-RESIDENCY: the layer check before a job is admitted makes no second array; the
 * layer -> array lookup takes only whole layers of an array that exists ---- */
{
    type Bank = { glSkinArray: object | null; glSkinArray2: object | null; glSkinMap: Record<string, number>; _glSkinFrame: number; _glSkinLayers: SkinLayersState | null;
        _lmSkinBankNo?: boolean; _lmSkinLayerFree(peek?: boolean): number; _lmSkinArrayOf(l: number): object | null; _lmSkinBankAdd(): boolean };
    const B = {} as LayerVmCtx & { R: Bank; adds: number; gl: { isContextLost(): boolean } };
    vm.createContext(B);
    vm.runInContext(['lmSkinLayersNew', 'lmSkinLayerPick', 'lmSkinLayerTake', 'lmSkinLayerTouch', 'lmSkinLayersGrow'].map((n) => grab(NEW_SRC, n)).join('\n') +
        '\nvar application = null; var adds = 0; var gl = { isContextLost: function () { return false; } };\nvar R = {' +
        ['_lmSkinLayers', '_lmSkinLayerFree', '_lmSkinBankCan', '_lmSkinArrayOf'].map((n) => grab(NEW_SRC, n, true)).join(',') +
        ', _lmSkinGl: function () { return gl; }, _lmSkinBankAdd: function () { if (!this._lmSkinBankCan()) return false; adds++; this.glSkinArray2 = { second: 1 }; return true; } };', B);
    const R = B.R, A = { first: 1 };
    Object.assign(R, { glSkinArray: A, glSkinArray2: null, glSkinMap: {}, _glSkinFrame: 10, _glSkinLayers: null });
    const st = B.lmSkinLayersNew(128);
    R._glSkinLayers = st;
    for (let i = 0; i < 128; i++) B.lmSkinLayerTake(st, i, { keys: ['k' + i] }, 10);
    const peek = R._lmSkinLayerFree(true);
    check('all 128 layers drawn this frame: the admission check answers yes (a second array could be made) but makes none', peek >= 0 && B.adds === 0 && !R.glSkinArray2 && st.max === 128);
    R._lmSkinBankNo = true;
    const peekOff = R._lmSkinLayerFree(true);
    R._lmSkinBankNo = false;
    check('no second array possible: the admission check answers no, nothing made', peekOff === -1 && B.adds === 0 && st.max === 128);
    const take = R._lmSkinLayerFree();
    check('the upload that takes the layer makes the second array once and gets its first layer', take === 128 && B.adds === 1 && st.max === 256 && !!R.glSkinArray2);
    const B2 = R.glSkinArray2;
    const routes = [0, 127, 128, 255].map((l) => R._lmSkinArrayOf(l));
    const bad = [-1, 256, 100000, 1.5, NaN, -0.5].map((l) => R._lmSkinArrayOf(l));
    R.glSkinArray2 = null;
    const no2 = [128, 255].map((l) => R._lmSkinArrayOf(l));
    R.glSkinArray = null;
    check('layer lookup: 0-127 the first array, 128-255 the second; -1, 256, 100000, a fraction, NaN, 128 without a second array or no first array: none',
        routes[0] === A && routes[1] === A && routes[2] === B2 && routes[3] === B2 && bad.every((x) => x === null) && no2.every((x) => x === null) && R._lmSkinArrayOf(0) === null);
}

/* ---- 2. the renderer in headless Chrome ---- */
function pageLib() {
    function paint(k: number): SbCanvas {
        var c = document.createElement('canvas');
        c.width = c.height = 512;
        var x = c.getContext('2d');
        for (var i = 0; i < 5; i++) {
            x.fillStyle = 'hsl(' + ((k * 23 + i * 71) % 360) + ',80%,' + (28 + i * 11) + '%)';
            x.fillRect(0, i * 103, 512, 104);
        }
        x.fillStyle = '#fff'; x.font = '700 140px Arial'; x.fillText(String(k), 60, 300);
        if (k % 5 === 2) { x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(0, 0, 256, 512); }
        return c;
    }
    function frame(): Promise<number> { return new Promise(function (d) { requestAnimationFrame(d); }); }
    function texels(R: SbRenderer, layer: number): number {
        var gl = R.gl!, fb = gl.createFramebuffer(), b = new Uint8Array(512 * 512 * 4);
        var arr = layer >= 128 ? R.glSkinArray2 : R.glSkinArray;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, 0, layer % 128);
        gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, b);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.deleteFramebuffer(fb);
        var h = 2166136261;
        for (var i = 0; i < b.length; i += 3) h = Math.imul(h ^ b[i], 16777619);
        return h >>> 0;
    }
    var canvases: SbCanvas[] | null = null;
    function skins(n: number): SbCanvas[] {
        if (!canvases || canvases.length < n) { canvases = []; for (var k = 0; k < n; k++) canvases.push(paint(k)); }
        return canvases.slice(0, n);
    }
    function make(factorySrc: string, defaults: { defaultSettings: unknown; defaultmapsettings: unknown }): SbRenderer {
        var env = { window: { navigator: { deviceMemory: 8 }, devicePixelRatio: 1, legendmod: { cells: [] } }, LM: { cells: [] }, application: { customSkinsCache: {} },
            defaultSettings: defaults.defaultSettings, defaultmapsettings: defaults.defaultmapsettings, ogarcopythelb: {}, ogario: {} };
        var R = ((0, eval)('(' + factorySrc + ')') as (e: typeof env) => SbRenderer)(env);
        var canvas = document.createElement('canvas');
        canvas.width = 640; canvas.height = 480;
        R.glCanvas = canvas; R.canvasWidth = 640; R.canvasHeight = 480;
        R.initWebGL();
        if (!R.gl) throw new Error('initWebGL failed');
        return R;
    }
    /* n skins drawn in every frame (each frame asks for the ones without a layer, as the cell
     * batch does) until all have one or nothing changes for 120 frames */
    async function many(factorySrc: string, defaults: { defaultSettings: unknown; defaultmapsettings: unknown }, n: number, from?: number): Promise<SbManyRes> {
        var R = make(factorySrc, defaults), list = skins((from || 0) + n).slice(from || 0);
        var urls = list.map(function (_, i) { return 'https://skins.test/m' + ((from || 0) + i) + '.png'; });
        var last = -1, still = 0;
        for (var f = 0; f < 900 && still < 120; f++) {
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            var have = 0;
            for (var i = 0; i < n; i++) {
                var l = R.glSkinMap[urls[i]];
                if (l === undefined) l = R.uploadSkinTexture(urls[i], list[i]);
                if (l >= 0) { R._lmSkinLayerUsed(l); have++; }
            }
            if (have === n) break;
            if (have === last) still++; else { still = 0; last = have; }
            await frame();
        }
        var layers = urls.map(function (u) { var v = R.glSkinMap[u]; return v !== undefined && v >= 0 ? v : -1; });
        var hashes = layers.map(function (l) { return l >= 0 ? texels(R, l) : -1; });
        var res: SbManyRes = { frames: f, mapped: layers.filter(function (l) { return l >= 0; }).length, distinct: new Set(layers.filter(function (l) { return l >= 0; })).size,
            high: layers.filter(function (l) { return l >= 128; }).length, second: !!R.glSkinArray2, hashes: hashes, glError: R.gl!.getError() };
        R.gl!.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* the same cells drawn with their skins in the second array, then in the first one */
    function drawOracle(glb: GlbPageHelper, factorySrc: string, defaults: Record<string, unknown>, jelly: boolean): SbOracleRes {
        window.__glbSkinned = {};
        var n = 32, scene: unknown[] = [];
        for (var i = 0; i < n; i++) {
            var r = 70 + (i % 4) * 9, cx = -800 + (i % 8) * 220, cy = -390 + Math.floor(i / 8) * 230, pts: number[] = [];
            for (var k = 0; k < 40; k++) pts.push(cx + Math.cos(k / 40 * 2 * Math.PI) * r * (1 + 0.04 * Math.sin(k * 3 + i)), cy + Math.sin(k / 40 * 2 * Math.PI) * r * (1 + 0.04 * Math.cos(k * 2 + i)));
            scene.push({ id: 1000 + i, x: cx, y: cy, size: r, isVirus: false, maxPointRad: r, pts: pts, color: ['#ff3b3b', '#3388ff', '#33ff66', '#ffcc00'][i % 4], nick: 'bank' + i });
        }
        var o = glb.setup(factorySrc, defaults, { scale: 1, jelly: jelly, map: { noNames: true, showMass: false } }, scene), R = o.R, gl = R.gl!;
        var list = skins(n), urls: string[] = [];
        R._lmSkinBankAdd();
        for (i = 0; i < n; i++) {
            var url = 'https://skins.test/o' + i + '.png';
            urls.push(url);
            o.env.application.customSkinsMap['bank' + i] = url;
            o.env.application.customSkinsCache[url] = list[i];
            o.env.application.customSkinsCache[url + '_cached'] = list[i];
            /* the same picture into layer i of the second array and layer 40 + i of the first */
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.glSkinArray2);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 512, 512, 1, gl.RGBA, gl.UNSIGNED_BYTE, list[i]);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.glSkinArray);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 40 + i, 512, 512, 1, gl.RGBA, gl.UNSIGNED_BYTE, list[i]);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        }
        var shot = function (base: number): { ok: boolean; px: Uint8Array } {
            for (var j = 0; j < n; j++) R.glSkinMap[urls[j]] = base + j;
            glb.frame(o);
            var ok = glb.frame(o);
            return { ok: ok, px: glb.pixels(R) };
        };
        var hi = shot(128), lo = shot(40);
        var diff = 0, lit = 0, skinned = 0;
        for (var p = 0; p < hi.px.length; p++) {
            if (hi.px[p] !== lo.px[p]) diff++;
            if ((p & 3) === 3 && hi.px[p]) lit++;
        }
        /* the frame shows the skins: different from the same cells without skins */
        for (var j = 0; j < n; j++) R.glSkinMap[urls[j]] = undefined;
        for (j = 0; j < n; j++) delete o.env.application.customSkinsMap['bank' + j];
        glb.frame(o);
        glb.frame(o);
        var none = glb.pixels(R);
        for (p = 0; p < none.length; p++) if (none[p] !== lo.px[p]) skinned++;
        var err = gl.getError();
        gl.getExtension('WEBGL_lose_context').loseContext();
        return { okHi: hi.ok, okLo: lo.ok, differing: diff, lit: lit, skinnedDiff: skinned, glError: err };
    }
    /* a context lost while it had a second array: none again in the next context */
    async function lostWithBank(factorySrc: string, defaults: { defaultSettings: unknown; defaultmapsettings: unknown }): Promise<SbLostRes> {
        var R = make(factorySrc, defaults);
        var made = R._lmSkinBankAdd() && !!R.glSkinArray2;
        var ext = R.gl!.getExtension('WEBGL_lose_context');
        /* what the loss and restore handlers of initWebGL do (added only to the canvas initWebGL
         * makes; this page gives it its own): _lmLegacyMainLost drops the GL objects and skin
         * caches and marks the canvas lost, so initWebGL rebuilds on the restored context */
        await new Promise<void>(function (done) {
            R.glCanvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); R._lmLegacyMainLost(R.glCanvas); setTimeout(function () { ext.restoreContext(); }, 0); }, { once: true });
            R.glCanvas.addEventListener('webglcontextrestored', function () { R.initWebGL(); done(); }, { once: true });
            ext.loseContext();
        });
        var after = R._lmSkinBankAdd();
        var res: SbLostRes = { made: made, secondAfter: !!R.glSkinArray2, addAfter: after, layers: R._lmSkinLayers().max };
        R.gl!.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    return { many: many, drawOracle: drawOracle, lostWithBank: lostWithBank };
}

async function browser(): Promise<void> {
    const glb = require('./glbatch.js') as typeof glbatchMod;
    const chrome = glb.findChrome();
    if (!chrome) { console.log('     (Chrome not found: browser part skipped)'); return; }
    if (!glb.pageLib) { console.log('     (glbatch.js has no pageLib export: browser part skipped)'); return; }
    const NEW = glb.rendererFactory(NEW_SRC), OLD = OLD_SRC ? glb.rendererFactory(OLD_SRC) : null;
    /* 10400-10799: Windows may reserve 10270-10369 (netsh int ipv4 show excludedportrange), where Chrome's
     * debugging server can't start and the browser part was skipped; the other Chrome tests use 9300-10199 */
    const port = 10400 + Math.floor(Math.random() * 400);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-skinbanks-'));
    /* no live server, relay or other internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
    const guard = offline.guard('skinbanks');
    const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run',
        '--no-default-browser-check', '--ignore-gpu-blocklist', '--window-size=1920,1080',
        ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] : []), ...guard.args, 'about:blank'], { stdio: 'ignore' });
    const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
    let ws: MinimalWebSocket | undefined;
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
        await evaluate('window.__glbSkinned = {}; window.__glb = (' + glb.pageLib.toString() + ')(); window.__sb = (' + pageLib.toString() + ')(); window.__sbNew = ' + JSON.stringify(NEW.factory) +
            '; window.__sbOld = ' + JSON.stringify(OLD ? OLD.factory : null) + '; window.__sbDefaults = ' + NEW.defaults + '; true');

        const n = await evaluate<SbManyRes>('__sb.many(__sbNew, __sbDefaults, 160)');
        console.log('     160 skins drawn in every frame: ' + n.mapped + ' with a layer (' + n.distinct + ' layers, ' + n.high + ' in the second array) after ' + n.frames + ' frames');
        check('160 skins on screen: every one has its own layer, 32 of them in the second array, no GL error', n.mapped === 160 && n.distinct === 160 && n.high === 32 && n.second && n.glError === 0);
        check('previous version found (' + (OLD_FROM || OLD_REFS.join(' / ')) + '; else --ref REV or --old FILE)', !!OLD);
        if (OLD) {
            const o = await evaluate<SbManyRes>('__sb.many(__sbOld, __sbDefaults, 160)');
            console.log('     previous version (' + OLD_FROM + '), 160 skins drawn in every frame: ' + o.mapped + ' with a layer, the rest body-only');
            /* a reference that already has the second array would compare the change with itself */
            check('previous version: 128 of 160 skins get a layer, 32 stay body-only', o.mapped === 128 && !o.second);
            const a = await evaluate<SbManyRes>('__sb.many(__sbOld, __sbDefaults, 100)'), b = await evaluate<SbManyRes>('__sb.many(__sbOld, __sbDefaults, 60, 100)');
            const ref = a.hashes.concat(b.hashes);
            check('160 skins: every layer holds the texels the previous version uploads for that skin', n.hashes.every((h, i) => h === ref[i]) && ref.every((h) => h !== -1));
        }
        const few = await evaluate<SbManyRes>('__sb.many(__sbNew, __sbDefaults, 100)');
        check('100 skins: no second array (no extra GPU memory below 129 skins)', few.mapped === 100 && !few.second && few.high === 0);
        for (const jelly of [false, true]) {
            const d = await evaluate<SbOracleRes>('__sb.drawOracle(__glb, __sbNew, __sbDefaults, ' + jelly + ')');
            console.log('     ' + (jelly ? 'jelly' : 'circle') + ' cells, skins in the second array vs the first: ' + d.differing + ' channels differ (' + d.lit + ' lit pixels; ' + d.skinnedDiff + ' channels differ from the same cells without skins)');
            check((jelly ? 'jelly shader' : 'cell shader') + ': skins from the second array give the same frame to the bit as from the first, no GL error',
                d.okHi && d.okLo && d.differing === 0 && d.lit > 100000 && d.skinnedDiff > 100000 && d.glError === 0);
        }
        const l = await evaluate<SbLostRes>('__sb.lostWithBank(__sbNew, __sbDefaults)');
        check('context lost while it had a second array: the next context makes none (it may have been the memory too many)', l.made && !l.secondAfter && !l.addAfter && l.layers === 128);
        if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); failed++; }
    } finally {
        if (ws) console.log('     ' + guard.summary());
        try { if (ws) ws.close(); } catch (_e) { }
        proc.kill();
        setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_e) { } }, 300);
    }
}

browser().then(() => {
    console.log(failed ? failed + ' check(s) failed' : 'all skin bank checks passed');
    setTimeout(() => process.exit(failed ? 1 : 0), 400);
}, (e: unknown) => {
    const err = e as { stack?: unknown };
    console.log('skinbanks error: ' + String((err && err.stack) || e));
    setTimeout(() => process.exit(1), 400);
});
