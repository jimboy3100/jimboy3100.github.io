/* Full Map on / off repeatedly: what the renderer holds on the GPU and for the debug viewports
 * must not grow from round to round. The real window.drawRender methods cut out of
 * ogario/ogario.v4.js (glbatch.js rendererFactory) run on a counting stand-in WebGL2 context:
 *   - labels: per round a Full Map scene (1500 new cell objects, 600 nicks never seen before, mass
 *     texts changing) for 60 frames, then the normal view (30 cells) for 150 frames of 100 ms;
 *     after every round the live textures, framebuffers, buffers, atlas banks and layers, the
 *     nick cache and the per-cell mass pool are counted (the mass textures of cells gone are
 *     freed 64 every 30 frames: all of them 12 s after the last round);
 *   - skins: 300 skins on screen while Full Map is on (a new set each round), 10 after: the two
 *     512 px texture arrays at most, every skin key mapped to a layer that holds it;
 *   - "Show viewports": 15 Full Map spectators per round (numbered from the highest number still
 *     there, as spect.js does, with a multibox unit staying), then none: the boxes drawn per round
 *     and the per-connection boxes and grid entries kept stay the same.
 * node developers/tests/fullmapgpu.js
 * PixiJS: node developers/tests/fullmapgpu.js --pixi runs the same rounds on the PixiJS
 * scene in headless Chrome (its Chrome counterpart: glbatch.js --pixi --only "Full Map rounds"): live
 * GL objects of PixiJS's context, PixiJS textures, the LM meshes and canvases, atlas pages, skin arrays. */
'use strict';
import sourcePaths = require('./lib/source-paths');
import cp = require('child_process');
import path = require('path');
import glbatch = require('./glbatch');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { rendererFactory } = glbatch;

/* --pixi: the Chrome counterpart (no stand-in context: PixiJS needs a real WebGL2 one) */
if (process.argv.indexOf('--pixi') >= 0) {
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'glbatch.js'), '--pixi', '--only', 'Full Map rounds'], { stdio: 'inherit' });
    process.exit(r.status === null ? 1 : r.status);
}

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
let failed = 0;
const check = (name: string, ok: boolean, info?: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + info + ']')); if (!ok) failed++; };
const F = rendererFactory(src);
const defaults = (new Function('return ' + F.defaults)()) as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };

interface GlObj { kind: string; id: number }
interface CountingGl {
    TEXTURE0: number; TEXTURE1: number; TEXTURE_2D: number; TEXTURE_2D_ARRAY: number; RGBA: number; RGBA8: number; UNSIGNED_BYTE: number;
    NO_ERROR: number; MAX_ARRAY_TEXTURE_LAYERS: number; MAX_TEXTURE_SIZE: number; READ_FRAMEBUFFER: number; READ_FRAMEBUFFER_BINDING: number;
    COLOR_ATTACHMENT0: number; TRIANGLE_STRIP: number; LESS: number; LEQUAL: number; DEPTH_TEST: number; ARRAY_BUFFER: number; DYNAMIC_DRAW: number; FLOAT: number;
    TEXTURE_MIN_FILTER: number; TEXTURE_MAG_FILTER: number; TEXTURE_WRAP_S: number; TEXTURE_WRAP_T: number; LINEAR: number; CLAMP_TO_EDGE: number; NEAREST: number; UNPACK_PREMULTIPLY_ALPHA_WEBGL: number;
    live: { texture: Set<GlObj>; framebuffer: Set<GlObj>; buffer: Set<GlObj>; vao: Set<GlObj> };
    layers: Map<GlObj, number>;
    getError(): number;
    isContextLost(): boolean;
    getParameter(p: number): number | null;
    createTexture(): GlObj;
    deleteTexture(t: GlObj | null): void;
    createFramebuffer(): GlObj;
    deleteFramebuffer(f: GlObj | null): void;
    createBuffer(): GlObj;
    deleteBuffer(b: GlObj | null): void;
    createVertexArray(): GlObj;
    deleteVertexArray(v: GlObj | null): void;
    bindTexture(t: number, x: GlObj | null): void;
    texStorage3D(t: number, l: number, f: number, w: number, h: number, d: number): void;
    getAttribLocation(): number;
    getUniformLocation(): Record<string, unknown>;
    [k: string]: unknown;
}

/* a WebGL2 stand-in that counts what is alive: every create* adds, every delete* removes */
function countingGL(): CountingGl {
    const live = { texture: new Set<GlObj>(), framebuffer: new Set<GlObj>(), buffer: new Set<GlObj>(), vao: new Set<GlObj>() };
    const layers = new Map<GlObj, number>();
    let id = 0, bound: GlObj | null = null;
    const make = (kind: keyof typeof live): GlObj => { const o = { kind, id: ++id }; live[kind].add(o); return o; };
    const drop = (kind: keyof typeof live, o: GlObj | null): void => { if (o) { live[kind].delete(o); layers.delete(o); } };
    const gl: CountingGl = {
        TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE_2D: 0xde1, TEXTURE_2D_ARRAY: 0x8c1a, RGBA: 0x1908, RGBA8: 0x8058, UNSIGNED_BYTE: 0x1401,
        NO_ERROR: 0, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff, MAX_TEXTURE_SIZE: 0xd33, READ_FRAMEBUFFER: 0x8ca8, READ_FRAMEBUFFER_BINDING: 0x8caa,
        COLOR_ATTACHMENT0: 0x8ce0, TRIANGLE_STRIP: 5, LESS: 0x201, LEQUAL: 0x203, DEPTH_TEST: 0xb71, ARRAY_BUFFER: 0x8892, DYNAMIC_DRAW: 0x88e8, FLOAT: 0x1406,
        TEXTURE_MIN_FILTER: 1, TEXTURE_MAG_FILTER: 2, TEXTURE_WRAP_S: 3, TEXTURE_WRAP_T: 4, LINEAR: 5, CLAMP_TO_EDGE: 6, NEAREST: 7, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 8,
        live, layers,
        getError() { return 0; }, isContextLost() { return false; },
        getParameter(p) { return p === this.MAX_ARRAY_TEXTURE_LAYERS ? 2048 : p === this.MAX_TEXTURE_SIZE ? 8192 : null; },
        createTexture() { return make('texture'); }, deleteTexture(t) { drop('texture', t); },
        createFramebuffer() { return make('framebuffer'); }, deleteFramebuffer(f) { drop('framebuffer', f); },
        createBuffer() { return make('buffer'); }, deleteBuffer(b) { drop('buffer', b); },
        createVertexArray() { return make('vao'); }, deleteVertexArray(v) { drop('vao', v); },
        bindTexture(t, x) { if (t === this.TEXTURE_2D_ARRAY) bound = x; },
        texStorage3D(_t, _l, _f, _w, _h, d) { if (bound) layers.set(bound, d); },
        getAttribLocation() { return 0; }, getUniformLocation() { return {}; }
    };
    for (const n of ['activeTexture', 'texParameteri', 'texImage2D', 'texSubImage2D', 'texSubImage3D', 'copyTexSubImage3D', 'pixelStorei', 'bindFramebuffer',
        'framebufferTexture2D', 'framebufferTextureLayer', 'bindVertexArray', 'bindBuffer', 'bufferData', 'bufferSubData', 'enableVertexAttribArray',
        'vertexAttribPointer', 'vertexAttribDivisor', 'useProgram', 'uniform1f', 'uniform1i', 'uniform2f', 'drawArrays', 'drawArraysInstanced',
        'enable', 'disable', 'depthFunc', 'depthMask']) gl[n] = () => { };
    return gl;
}

interface SimCell { id: number; nick: string; mass: number; skin: string }
interface RendererInstance {
    /* the PixiJS renderer's raw context the label atlas, text and skin arrays live in (_lmTextGl, _lmSkinGl) */
    _lmPixi: { text: boolean; skins: boolean; lost: boolean; rawGl: boolean; gl: CountingGl };
    _lmPixiTexArray(w: number, h: number, d: number): { tex: GlObj; src: { destroy(): void } };
    glTextAtlasBanks: number;
    _glSkinFrame: number;
    _lmTextAtlas?: { banks: unknown[]; layers: number };
    glTextCache: Map<string, { tex?: unknown }>;
    _lmMassTex: Map<unknown, { tex?: unknown }> | null;
    glSkinMap: Record<string, number>;
    _glSkinLayers: { owner: Array<{ keys: string[] } | undefined> };
    glSkinArray?: unknown;
    glSkinArray2?: unknown;
    drawViewport: (ctx: unknown, name: string) => void;
    ctx: Record<string, unknown>;
    _lmConnBoxes?: Record<string, unknown>;
    _lmViewGrid?: unknown[];
    _lmGlSkinArrayMake(gl: CountingGl): void;
    _lmTextFrameBegin(): void;
    getOrCreateTextTexture(nick: string, font: string, fill: string, stroke: string, w: number): void;
    _lmMassTexture(c: SimCell, text: string, font: string, fill: string, stroke: string, w: number): void;
    uploadSkinTexture(url: string, node: { width: number; height: number }): number;
    _lmSkinLayerUsed(layer: number): void;
    drawViewPorts(): void;
}

interface GpuSnapshot {
    tex: number;
    fb: number;
    buf: number;
    vao: number;
    banks: number;
    pages: number;
    arrLayers: number;
    nicks: number;
    mass: number;
    skinArrays: number;
    skinKeys: number;
    skinOk: boolean;
}

const realNow = Date.now;
let clock = 1e9;
Date.now = () => clock;
try {
    const LM = { cells: [], mapMinX: -7071, mapMinY: -7071, mapMaxX: 7071, mapMaxY: 7071, foodMulti: [] as Array<{ spectator: number; targetX: number; targetY: number }> };
    const win = { legendmod: LM, spects: [] as unknown[] };
    const env = { window: win, LM, application: {}, defaultSettings: Object.assign({}, defaults.defaultSettings),
        defaultmapsettings: Object.assign({}, defaults.defaultmapsettings), ogarcopythelb: {}, ogario: {} };
    const R = (new Function('return (' + F.factory + ')')() as (e: typeof env) => RendererInstance)(env);
    const gl = countingGL();
    R._lmPixi = { text: true, skins: true, lost: false, rawGl: false, gl };
    /* a PixiJS texture array source (render-pixi-text.js): its texture on the counting context */
    R._lmPixiTexArray = (_w, _h, d) => { const t = gl.createTexture(); gl.layers.set(t, d); return { tex: t, src: { destroy() { gl.deleteTexture(t); } } }; };
    /* the label atlas program's banks (_lmPixiTextBuild) */
    R.glTextAtlasBanks = 8;
    R._lmGlSkinArrayMake(gl);
    /* the text idle timer is not started (a real timer would keep node running); the idle free is
     * checked by renderbatch.js */
    Object.assign(R, { glTextCache: new Map(), glTextCacheMaxSize: 500, _lmTextBytes: 0, _lmMassTex: null, _lmMassBytes: 0, _lmTextFrame: 0, _lmTextIdleTimer: 1,
        _textCanvas: { width: 0, height: 0 }, scale: 1, camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080,
        _textCtx: { font: '', measureText: (t: string) => ({ width: t.length * 22 }), setTransform() { }, clearRect() { }, scale() { }, strokeText() { }, fillText() { } } });
    const FN = 'bold 40px Ubuntu', FM = 'bold 30px Ubuntu';
    const own: SimCell[] = [];
    for (let i = 0; i < 30; i++) own.push({ id: i + 1, nick: 'own' + (i % 20), mass: 100 + i, skin: 'https://skins.test/own' + (i % 10) + '.png' });
    const skinNodes = new Map<string, { width: number; height: number }>();
    const skinNode = (url: string): { width: number; height: number } => skinNodes.get(url) || (skinNodes.set(url, { width: 0, height: 0 }), skinNodes.get(url)!);
    function frame(cells: SimCell[], dt: number): void {
        clock += dt;
        R._glSkinFrame = (R._glSkinFrame || 0) + 1;
        R._lmTextFrameBegin();
        for (const c of cells) {
            R.getOrCreateTextTexture(c.nick, FN, '#ffffff', '#000000', 4);
            R._lmMassTexture(c, String(c.mass), FM, '#ffffff', '#000000', 3);
            const layer = R.uploadSkinTexture(c.skin, skinNode(c.skin));
            if (layer >= 0) R._lmSkinLayerUsed(layer);
            c.mass++;
        }
    }
    const count = (): GpuSnapshot => {
        const a = R._lmTextAtlas;
        let skinKeys = 0, skinOk = true;
        for (const k in R.glSkinMap) {
            const l = R.glSkinMap[k];
            if (l < 0) continue;
            skinKeys++;
            const o = R._glSkinLayers.owner[l];
            if (!o || o.keys.indexOf(k) < 0) skinOk = false;
        }
        let arrLayers = 0;
        gl.layers.forEach((n) => (arrLayers += n));
        return { tex: gl.live.texture.size, fb: gl.live.framebuffer.size, buf: gl.live.buffer.size, vao: gl.live.vao.size, banks: a ? a.banks.length : 0, pages: a ? a.layers : 0,
            arrLayers, nicks: R.glTextCache.size, mass: R._lmMassTex ? R._lmMassTex.size : 0, skinArrays: (R.glSkinArray ? 1 : 0) + (R.glSkinArray2 ? 1 : 0), skinKeys, skinOk };
    };
    const show = (c: GpuSnapshot): string => 'textures ' + c.tex + ', framebuffers ' + c.fb + ', buffers ' + c.buf + ', banks ' + c.banks + ' (' + c.pages + ' pages), array layers ' + c.arrLayers +
        ', nicks ' + c.nicks + ', mass ' + c.mass + ', skin arrays ' + c.skinArrays + ', skin keys ' + c.skinKeys;
    const base = count();
    const on: GpuSnapshot[] = [], off: GpuSnapshot[] = [];
    const ROUNDS = 6;
    for (let r = 0; r < ROUNDS; r++) {
        /* Full Map on: other players everywhere, cell objects new for each round */
        const fm = own.slice();
        for (let i = 0; i < 1500; i++) fm.push({ id: 100000 * (r + 1) + i, nick: 'r' + r + 'p' + (i % 600), mass: 50 + i, skin: 'https://skins.test/r' + r + 's' + (i % 300) + '.png' });
        for (let f = 0; f < 60; f++) frame(fm, 16);
        on.push(count());
        /* Full Map off: only the cells around the player, frames 100 ms apart (15 s) */
        for (let f = 0; f < 150; f++) frame(own, 100);
        off.push(count());
    }
    console.log('     before: ' + show(base));
    for (let r = 0; r < ROUNDS; r++) console.log('     round ' + (r + 1) + ' on:  ' + show(on[r]) + '\n     round ' + (r + 1) + ' off: ' + show(off[r]));
    const GPU = ['tex', 'fb', 'buf', 'vao', 'banks', 'pages', 'arrLayers', 'skinArrays'] as const;
    const same = (a: GpuSnapshot, b: GpuSnapshot, keys: readonly (typeof GPU)[number][]) => keys.every((k) => a[k] === b[k]);
    check('Full Map off: the GPU objects are the same after every round (textures, framebuffers, buffers, atlas banks and pages, skin arrays)',
        off.every((c) => same(c, off[0], GPU)), off.map(show).join(' / '));
    check('Full Map on: no more GPU objects in a later round than in the first', on.every((c) => GPU.every((k) => c[k] <= on[0][k])), on.map(show).join(' / '));
    check('Full Map off: the per-cell mass textures left over do not grow from round to round', off.every((c) => c.mass <= off[0].mass) && on.every((c) => c.mass <= on[0].mass),
        off.map((c) => c.mass).join());
    check('nick cache: back to its size (500) once Full Map is off, the same in every round', off.every((c) => c.nicks === 500) && on.every((c) => c.nicks === on[0].nicks), off.map((c) => c.nicks).join());
    check('skins: at most the two texture arrays (256 layers) in every round, every skin key on a layer that holds it',
        on.concat(off).every((c) => c.skinArrays <= 2 && c.skinOk && c.skinKeys <= 256) && off.every((c) => c.skinArrays === off[0].skinArrays));
    /* the mass textures of cells gone are freed 64 every 30 frames: all of them within 12 s at 60 fps */
    for (let f = 0; f < 750; f++) frame(own, 16);
    const drained = count();
    console.log('     12 s later: ' + show(drained));
    check('Full Map off for 12 s: only the mass textures of the cells drawn are left, the GPU objects as after every round', drained.mass === own.length && same(drained, off[0], GPU), show(drained));
    check('labels made through the atlas: no label keeps a texture of its own once Full Map is off', off.every((c) => c.tex === off[0].tex) && (() => {
        let owned = 0; R.glTextCache.forEach((e) => { if (e.tex) owned++; }); R._lmMassTex!.forEach((e) => { if (e.tex) owned++; }); return owned === 0;
    })());

    /* ---- Show viewports over the rounds ---- */
    /* drawViewPorts reads the main client as the global legendmod */
    (global as unknown as Record<string, unknown>).legendmod = LM;
    const drawn: string[] = [];
    R.drawViewport = (_ctx, name) => drawn.push(name);
    R.ctx = {};
    const unit = { number: 1, player: true, playerCellIDs: [] as number[] };
    const VIEW_W = 5200, VIEW_H = 3000;
    function tile(number: number, k: number) {
        const cx = -7071 + VIEW_W / 2 + (k % 5) * (VIEW_W - 400), cy = -7071 + VIEW_H / 2 + Math.floor(k / 5) * (VIEW_H - 300);
        return { number, player: false, staticX: cx, staticY: cy, _lmTileArrived: () => true, _lmFeedOk: () => true, _lmFresh: () => true, _lmCoverageOk: () => true,
            _lmServerViewDisplay(rs: number[]) { rs[0] = cx - VIEW_W / 2; rs[1] = cy - VIEW_H / 2; rs[2] = cx + VIEW_W / 2; rs[3] = cy + VIEW_H / 2; return rs; } };
    }
    const vp: Array<{ onBoxes: number; offBoxes: number; conn: number; grid: number }> = [];
    win.spects.push(unit);
    for (let r = 0; r < ROUNDS; r++) {
        /* spect.js numbers a new connection after the highest one still there */
        for (let k = 0; k < 15; k++) {
            const n = (win.spects as Array<{ number?: number }>).reduce((m, s) => (s && s.number && s.number > m ? s.number : m), 0) + 1;
            win.spects.push(tile(n, k));
        }
        LM.foodMulti = [];
        for (const s of win.spects as Array<{ player: boolean; number: number; staticX: number; staticY: number }>) {
            if (!s.player) for (let i = 0; i < 20; i++) LM.foodMulti.push({ spectator: s.number, targetX: s.staticX + i, targetY: s.staticY - i });
        }
        drawn.length = 0;
        for (let f = 0; f < 30; f++) R.drawViewPorts();
        const onBoxes = drawn.length;
        /* Full Map off: the tiles go, the unit stays */
        win.spects.splice(1);
        LM.foodMulti = [];
        drawn.length = 0;
        for (let f = 0; f < 30; f++) R.drawViewPorts();
        vp.push({ onBoxes, offBoxes: drawn.length, conn: Object.keys(R._lmConnBoxes || {}).length, grid: (R._lmViewGrid || []).length });
    }
    console.log('     viewports: ' + vp.map((v) => v.onBoxes + '/' + v.offBoxes + ' boxes, ' + v.conn + ' connection boxes, ' + v.grid + ' grid').join(' ; '));
    check('Show viewports: the same boxes are drawn in every Full Map round (map + 15 tiles a frame) and only the map once it is off',
        vp.every((v) => v.onBoxes === 30 * 16 && v.offBoxes === 30));
    check('Show viewports: the boxes and grid entries kept for the connections stay the same over the rounds', vp.every((v) => v.conn === vp[0].conn && v.grid === vp[0].grid && v.conn <= 16 && v.grid <= 15),
        vp.map((v) => v.conn + '/' + v.grid).join());
} finally {
    Date.now = realNow;
}
console.log(failed ? 'FAIL: ' + failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
