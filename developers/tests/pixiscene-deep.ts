/* The slow part of the PixiJS renderer tests, split from pixiscene.ts (TEST-T7: pixiscene stays a quick
 * structural test): LIFE-PIXI-SOAK, 30 rounds of the whole renderer life (init, skin, label and text churn
 * beyond the caches, a lost and restored context, the canvas backend and back, destroy) with a counting
 * stand-in PixiJS, and its self-test (a destroy call taken out is seen as a leak). The page mocks and page()
 * are lib/pixi-page.ts, shared with pixiscene.ts.
 * node developers/tests/pixiscene-deep.js */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import pixiPage = require('./lib/pixi-page');

const root = path.join(__dirname, '..', '..');
const R = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let failed = 0;
const check = (name: string, ok: unknown, extra?: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  (' + String(extra) + ')' : '')); if (!ok) failed++; };
const asyncChecks: Array<Promise<void>> = [];
type ElNode = pixiPage.ElNode;
type ElCtxMock = pixiPage.ElCtxMock;
const { makeStorage, el, page } = pixiPage;

/* LIFE-PIXI-SOAK (resource-lifecycle LC-11): the PixiJS objects of the renderer over its whole life,
 * with a counting stand-in PixiJS (constructions and destroy() per class, PixiJS 8's destroy rules:
 * a Container's children only with { children: true }, a Mesh keeps its geometry and shader, a Shader
 * its program, a Geometry its buffers and a Texture its source unless asked). Every render file of
 * play.html on one page; each round: init (load, WebGL2 renderer, adoption, the real stage build) ->
 * frames with skin churn beyond the 128-layer cap (the second texture array), labels beyond the 500 of
 * glTextCache (in the atlas and in own textures), text offsets beyond the 1024 of _lmPxOff and arc text
 * beyond the 48 rasters of _lmPxArcs -> webglcontextlost and restored -> switched off (the canvas
 * backend) and on -> destroyed (_lmPixiDrop). The live count of each class is back at its baseline
 * after every round and its peak is the same in every round. Self-test: the same soak with one destroy
 * call taken out of _lmPixiFreeOwnedDraws sees the leak. */
type SoakCat = 'Texture' | 'TextureSource' | 'Sprite' | 'Mesh' | 'Geometry' | 'Shader' | 'GlProgram' | 'RenderTexture' | 'Container' | 'Buffer' | 'Filter';
type SoakCounts = Record<SoakCat, number>;
const SOAK_CATS: SoakCat[] = ['Texture', 'TextureSource', 'Sprite', 'Mesh', 'Geometry', 'Shader', 'GlProgram', 'RenderTexture', 'Container', 'Buffer', 'Filter'];
interface SoakState { state: string; canvas: ElNode; gl: { lost: boolean } | null; lost?: boolean; backend?: string }
interface SoakDr {
    canvas: ElNode | null; canvasWidth: number; canvasHeight: number; dpr: number; scale: number; camX: number; camY: number; ctx: unknown;
    _lmPixi: SoakState | null; _lmPixiWait: { promise: Promise<unknown> | null } | null;
    _glSkinFrame?: number; _lmTextFrame?: number; _lmTextAtlasOff?: boolean; glSkinArray2?: unknown;
    glTextCache?: Map<unknown, unknown>; _lmPxOff?: Map<string, unknown> | null; _lmPxArcs?: Map<string, unknown> | null;
    _lmQueueSkinUpload(): boolean; _lmSoakArcs?: (this: SoakDr) => void;
    _lmPixiTick(t: number): void; _lmPixiPresent(): boolean; _lmPixiDrop(): void; _lmPixiSettingChanged(): void;
    uploadSkinTexture(key: string, node: ElNode, own: boolean): number;
    getOrCreateTextTexture(t: string, font: string, fill: string, stroke: string, sw: number): unknown;
    _lmPixiTextOff(t: string, font: string, align: string, base: string): unknown;
    _lmPixiWith(k: number, name: string): boolean;
    _lmPixiArcText(orig: (c: ElCtxMock, s: string) => void, ctx: unknown, s: string, x: number, y: number, r: number, a: number, stroke: boolean): void;
}
function soakPixi(): { X: Record<string, unknown>; live: SoakCounts } {
    const live: SoakCounts = { Texture: 0, TextureSource: 0, Sprite: 0, Mesh: 0, Geometry: 0, Shader: 0, GlProgram: 0, RenderTexture: 0, Container: 0, Buffer: 0, Filter: 0 };
    class Counted {
        cat: SoakCat; destroyed = false;
        constructor(cat: SoakCat) { this.cat = cat; live[cat]++; }
        gone(): boolean { if (this.destroyed) return false; this.destroyed = true; live[this.cat]--; return true; }
    }
    class Pt { x = 0; y = 0; set(x: number, y?: number) { this.x = x; this.y = y === undefined ? x : y; } copyFrom(p: Pt) { this.x = p.x; this.y = p.y; } }
    type DestroyOpts = boolean | { children?: boolean; texture?: boolean; textureSource?: boolean; context?: boolean } | undefined;
    class Container extends Counted {
        children: Container[] = []; parent: Container | null = null; visible = true; renderable = true; alpha = 1; label = ''; filters: unknown = null; mask: unknown = null;
        position = new Pt(); scale = new Pt(); pivot = new Pt(); x = 0; y = 0; zIndex = 0; blendMode = 'inherit'; state: unknown = null;
        constructor(o?: object, cat?: SoakCat) { super(cat || 'Container'); this.scale.set(1); if (o) Object.assign(this, o); }
        addChild(...cs: Container[]): Container { for (const c of cs) { c.removeFromParent(); c.parent = this; this.children.push(c); } return cs[0]; }
        addChildAt(c: Container, i: number): Container { c.removeFromParent(); c.parent = this; this.children.splice(i, 0, c); return c; }
        removeChild(...cs: Container[]): Container { for (const c of cs) { const i = this.children.indexOf(c); if (i >= 0) { this.children.splice(i, 1); c.parent = null; } } return cs[0]; }
        removeChildren(a?: number, b?: number): Container[] { const out = this.children.splice(a || 0, (b === undefined ? this.children.length : b) - (a || 0)); out.forEach((c) => { c.parent = null; }); return out; }
        removeFromParent(): void { if (this.parent) this.parent.removeChild(this); }
        getChildIndex(c: Container): number { return this.children.indexOf(c); }
        setChildIndex(c: Container, i: number): void { this.removeChild(c); this.addChildAt(c, i); }
        sortChildren(): void { }
        destroy(o?: DestroyOpts): void {
            if (!this.gone()) return;
            const kids = this.removeChildren();
            this.removeFromParent();
            if (typeof o === 'boolean' ? o : o && o.children) kids.forEach((c) => c.destroy(o));
        }
    }
    class Graphics extends Container { clear() { return this; } rect() { return this; } fill() { return this; } stroke() { return this; } circle() { return this; } poly() { return this; } }
    class TextureSource extends Counted {
        width: number; height: number;
        constructor(o?: { width?: number; height?: number }) { super('TextureSource'); Object.assign(this, o || {}); this.width = (o && o.width) || 1; this.height = (o && o.height) || 1; }
        update(): void { } resize(w: number, h: number): boolean { this.width = w; this.height = h; return true; } on(): void { } off(): void { }
        destroy(): void { this.gone(); }
    }
    class Texture extends Counted {
        source: TextureSource | null;
        constructor(o?: { source?: TextureSource }, cat?: SoakCat) { super(cat || 'Texture'); this.source = (o && o.source) || null; }
        get width(): number { return this.source ? this.source.width : 1; }
        get height(): number { return this.source ? this.source.height : 1; }
        update(): void { }
        destroy(all?: boolean): void { if (this.gone() && all && this.source) { this.source.destroy(); this.source = null; } }
    }
    class RenderTexture extends Texture {
        static create(o: { width?: number; height?: number }): RenderTexture { return new RenderTexture({ source: new TextureSource(o) }, 'RenderTexture'); }
        resize(w: number, h: number): RenderTexture { if (this.source) this.source.resize(w, h); return this; }
    }
    class Sprite extends Container {
        texture: Texture | null; anchor = new Pt(); width = 0; height = 0; tint = 0xffffff;
        constructor(t?: Texture | { texture?: Texture }) { super(undefined, 'Sprite'); this.texture = t instanceof Texture ? t : (t && t.texture) || null; }
        override destroy(o?: DestroyOpts): void {
            const tex = this.texture, all = typeof o === 'boolean' ? o : o && o.texture;
            if (this.destroyed) return;
            super.destroy(o);
            if (all && tex) tex.destroy(typeof o === 'boolean' ? o : o && o.textureSource);
            this.texture = null;
        }
    }
    class Mesh extends Container {
        geometry: unknown; shader: unknown;
        constructor(o: { geometry: unknown; shader: unknown }) { super(undefined, 'Mesh'); this.geometry = o.geometry; this.shader = o.shader; }
    }
    class Buffer extends Counted { data: unknown; constructor(o: { data: unknown }) { super('Buffer'); this.data = o.data; } update(): void { } destroy(): void { this.gone(); } }
    class Geometry extends Counted {
        attributes: Record<string, { buffer: Buffer }>; indexBuffer: Buffer | null; buffers: Buffer[]; instanceCount: number;
        constructor(o: { attributes: Record<string, { buffer: Buffer }>; indexBuffer?: Buffer; instanceCount?: number }) {
            super('Geometry');
            this.attributes = o.attributes; this.indexBuffer = o.indexBuffer || null; this.instanceCount = o.instanceCount || 1;
            const bs = new Set<Buffer>(Object.keys(o.attributes).map((k) => o.attributes[k].buffer));
            if (o.indexBuffer) bs.add(o.indexBuffer);
            this.buffers = Array.from(bs);
        }
        getBuffer(n: string): Buffer { return this.attributes[n].buffer; }
        destroy(all?: boolean): void { if (this.gone() && all) this.buffers.forEach((b) => b.destroy()); }
    }
    class GlProgram extends Counted { constructor(_o: unknown) { super('GlProgram'); } destroy(): void { this.gone(); } }
    class Shader extends Counted {
        glProgram: GlProgram | null; resources: Record<string, unknown>;
        constructor(o: { glProgram: GlProgram; resources?: Record<string, unknown> }) { super('Shader'); this.glProgram = o.glProgram; this.resources = o.resources || {}; }
        destroy(progs?: boolean): void { if (this.gone() && progs && this.glProgram) this.glProgram.destroy(); }
    }
    class Filter extends Counted { resources: Record<string, unknown> = {}; constructor(o?: object) { super('Filter'); if (o) Object.assign(this, o); } destroy(): void { this.gone(); } }
    class UniformGroup { uniforms: Record<string, unknown> = {}; constructor(u: Record<string, { value: unknown }>) { for (const k in u) this.uniforms[k] = u[k].value; } update(): void { } }
    class WebGLRenderer {
        name = 'webgl'; context = { webGLVersion: 2 }; texture = { getGlSource: () => ({ texture: {} }) }; gl: unknown = null;
        init(o: { context: unknown }): Promise<void> { this.gl = o.context; return Promise.resolve(); }
        render(): void { } resize(): void { } resetState(): void { } destroy(): void { }
    }
    class CanvasRenderer {
        name = 'canvas'; canvasContext = { rootContext: {} };
        init(): Promise<void> { return Promise.resolve(); }
        render(): void { } resize(): void { } resetState(): void { } destroy(): void { }
    }
    const X: Record<string, unknown> = {
        VERSION: '8.23.0', Container, RenderContainer: class extends Container { }, Graphics, TextureSource, ImageSource: class extends TextureSource { },
        CanvasSource: class extends TextureSource { }, Texture, RenderTexture, Sprite, TilingSprite: class extends Sprite { tilePosition = new Pt(); tileScale = new Pt(); },
        Mesh, Buffer, BufferUsage: { VERTEX: 32, INDEX: 16, COPY_DST: 8, UNIFORM: 64 }, Geometry, GlProgram, Shader, UniformGroup, Filter, AlphaFilter: class extends Filter { },
        Rectangle: class { constructor(public x: number, public y: number, public width: number, public height: number) { } },
        State: { for2d: () => ({ depthTest: false, depthMask: false, blend: true }) }, WebGLRenderer, CanvasRenderer, defaultFilterVert: 'void main() { }'
    };
    /* (made once by PixiJS at its load: in the baseline) */
    Object.assign(Texture, { EMPTY: new Texture({ source: new TextureSource() }), WHITE: new Texture({ source: new TextureSource() }) });
    return { X, live };
}
/* a page element whose 2D context measures text and whose webgl2 context is a stand-in (every call a
 * no-op, constants their names, isContextLost from .lost) */
function soakEl(tag: string): ElNode {
    const e = el(tag);
    const L = e.listeners;
    e.width = 300; e.height = 150;
    e.removeEventListener = (k: string, f: (ev: unknown) => void) => { const i = (L[k] || []).indexOf(f); if (i >= 0) L[k].splice(i, 1); };
    let gl: ElCtxMock | null = null, c2: ElCtxMock | null = null;
    e.getContext = (k?: string): ElCtxMock | null => {
        if (k === 'webgl2') return gl || (gl = new Proxy<ElCtxMock>({ lost: false }, { get(t, p) {
            if (p in t || typeof p === 'symbol') return Reflect.get(t, p);
            if (p === 'isContextLost') return () => t.lost === true;
            if (p === 'getContextAttributes') return () => ({ antialias: true });
            if (p === 'getExtension') return () => ({ loseContext() { } });
            if (p === 'getParameter') return (q: string) => (/^MAX_/.test(q) ? 4096 : 0);
            if (/^(getProgramParameter|getShaderParameter)$/.test(p)) return () => true;
            if (/^create/.test(p)) return () => ({});
            if (/^get/.test(p)) return () => null;
            return /^[A-Z_0-9]+$/.test(p) ? p : () => { };
        } }));
        if (k !== '2d' && k !== undefined) return null;
        return c2 || (c2 = new Proxy<ElCtxMock>({ canvas: e, font: '10px sans-serif', textAlign: 'center', textBaseline: 'alphabetic', fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1,
            globalCompositeOperation: 'source-over', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, filter: 'none' }, { get(t, p) {
            if (p in t || typeof p === 'symbol') return Reflect.get(t, p);
            if (p === 'measureText') return (s: string) => ({ width: s.length * 5, actualBoundingBoxLeft: s.length * 2.5, actualBoundingBoxRight: s.length * 2.5, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
            if (p === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
            if (p === 'getImageData' || p === 'createImageData') return (...a: number[]) => { const w = a.length > 2 ? a[2] : a[0], h = a.length > 2 ? a[3] : a[1]; return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; };
            if (/^create.*(Gradient|Pattern)$/.test(p)) return () => ({ addColorStop() { } });
            return p === 'getLineDash' ? () => [] : () => { };
        } }));
    };
    return e;
}
/* rounds of the renderer's life on one page; initMutate: the text of render-pixi-init.js run over it
 * (the self-test). The live counts after each round and the peaks of each round, the churn seen. */
async function pixiSoak(rounds: number, initMutate?: (s: string) => string): Promise<{ base: string; ends: string[]; peaks: string[]; seen: string[]; errs: string[]; notes: string[] }> {
    const pg = page('', makeStorage()), { X, live } = soakPixi(), ctx = pg.ctx;
    const loaded = ['render-pixi-gl.js', 'render-pixi-glsl.js', 'render-pixi-skin-gpu.js', 'render-pixi-skin-upload.js', ...sourcePaths.RENDER_2D_FAMILY.map((n) => n + '.js'), 'render-2d-overlays.js', 'render-pixi-init.js', 'render-pixi-cells.js', 'render-pixi-text.js', 'render-pixi-world.js', 'render-pixi-fx.js'];
    const dir = 'LMexpress/engine/core/render/';
    const more = (R('play.html').match(/render-[\w-]+\.js/g) || []).filter((f, i, a) => a.indexOf(f) === i && loaded.indexOf(f) < 0 && fs.existsSync(path.join(root, dir + f)));
    ctx.setTimeout = () => 0;
    ctx.clearTimeout = () => { };
    /* (a load-time constant of runtime-globals.js the cell build reads) */
    ctx.LM_DL_VIRUS_A = 0.55;
    ctx.defaultSettings = {};
    vm.runInContext(R('LMexpress/engine/core/app/app-helpers.js'), ctx, { filename: 'app-helpers.js' });
    for (const f of more) vm.runInContext(R(dir + f), ctx, { filename: f });
    if (initMutate) vm.runInContext(initMutate(R(dir + 'render-pixi-init.js')), ctx, { filename: 'render-pixi-init.js (mutated)' });
    ctx.document.createElement = soakEl;
    pg.win.PIXI = X;
    pg.win._lmLoader = { load: () => Promise.resolve() };
    const main = soakEl('canvas');
    main.id = 'canvas'; main.width = 1280; main.height = 720;
    pg.parent.removeChild(pg.main);
    pg.parent.appendChild(main);
    ctx.document.getElementById = (id: string) => (id === 'canvas' ? main : null);
    const D: SoakDr = vm.runInContext('window.drawRender', ctx);
    let t = 0, seq = 0;
    D.canvas = main; D.canvasWidth = 1280; D.canvasHeight = 720; D.dpr = 1; D.scale = 1; D.camX = 0; D.camY = 0; D.ctx = main.getContext('2d');
    /* skins uploaded at once (the decode queue is async; the layers, banks and their reuse are the same) */
    D._lmQueueSkinUpload = () => false;
    D._lmSoakArcs = function (this: SoakDr) {
        for (let i = 0; i < 20; i++) this._lmPixiArcText((c: ElCtxMock, s: string) => { if (typeof c.fillText === 'function') c.fillText(s, 0, 0); }, this.ctx, 'arc' + seq + '-' + i, 100, 100, 40 + (i % 5), 0.5, false);
    };
    const snap = (): string => JSON.stringify(live);
    const base = snap(), ends: string[] = [], peaks: string[] = [], seen: string[] = [], errs: string[] = [];
    const tick = (): void => { t += 16; D._lmPixiTick(t); };
    const tryIt = (n: string, f: () => void): void => { try { f(); } catch (e) { errs.push(n + ': ' + String(e)); } };
    const setRb = (v: string): void => { ctx.defaultmapsettings.renderBackend = v; vm.runInContext('lmRenderBackendPref(true)', ctx); D._lmPixiSettingChanged(); };
    const ready = async (backend: string): Promise<boolean> => {
        const on = (): boolean => !!D._lmPixi && D._lmPixi.state === 'ready' && D._lmPixi.backend === backend;
        for (let k = 0; k < 6 && !on(); k++) {
            tick();
            const Wt = D._lmPixiWait;
            if (Wt && Wt.promise) await Wt.promise;
            await new Promise((r) => setImmediate(r));
        }
        return on();
    };
    for (let r = 0; r < rounds; r++) {
        const peak: SoakCounts = JSON.parse(base);
        const up = (): void => { for (const c of SOAK_CATS) peak[c] = Math.max(peak[c], live[c]); };
        let texts = 0, offs = 0, pxOffMax = 0, cacheMax = 0, bank2 = false;
        const frame = (): void => {
            tick();
            D._glSkinFrame = (D._glSkinFrame || 0) + 1;
            D._lmTextFrame = (D._lmTextFrame || 0) + 1;
            tryIt('skins', () => { for (let i = 0; i < 70; i++) { const c = soakEl('canvas'); c.width = c.height = 512; D.uploadSkinTexture('soak-skin-' + seq + '-' + i, c, false); } });
            bank2 = bank2 || !!D.glSkinArray2;
            /* labels: in the atlas, every third frame in their own textures (an atlas turned off) */
            tryIt('labels', () => {
                D._lmTextAtlasOff = (D._glSkinFrame || 0) % 3 === 0;
                for (let i = 0; i < 90; i++, texts++) D.getOrCreateTextTexture('soak' + seq + '-' + i, '700 20px Ubuntu', '#fff', '#000', 3);
                D._lmTextAtlasOff = false;
                cacheMax = Math.max(cacheMax, D.glTextCache ? D.glTextCache.size : 0);
            });
            tryIt('offsets', () => { for (let i = 0; i < 200; i++, offs++) D._lmPixiTextOff('soak' + seq + '-' + i, '20px Ubuntu', 'left', 'top'); pxOffMax = Math.max(pxOffMax, D._lmPxOff ? D._lmPxOff.size : 0); });
            tryIt('arcs', () => { if (!D._lmPixiWith(3, '_lmSoakArcs')) errs.push('arcs: no stand-in context'); });
            tryIt('present', () => { if (!D._lmPixiPresent()) errs.push('present failed'); });
            seq++;
            up();
        };
        setRb('auto');
        const on1 = await ready('webgl');
        up();
        for (let f = 0; f < 10; f++) frame();
        const P = D._lmPixi;
        let lostOk = false;
        if (P && P.gl) {
            P.gl.lost = true;
            (P.canvas.listeners.webglcontextlost || []).slice().forEach((h) => h({ preventDefault() { } }));
            for (let f = 0; f < 3; f++) { tick(); tryIt('lost present', () => D._lmPixiPresent()); }
            lostOk = !!P.lost;
            P.gl.lost = false;
            (P.canvas.listeners.webglcontextrestored || []).slice().forEach((h) => h({}));
            lostOk = lostOk && !P.lost && D._lmPixi === P;
        }
        for (let f = 0; f < 4; f++) frame();
        setRb('canvas');
        const cv = await ready('canvas');
        up();
        for (let f = 0; f < 2; f++) { tick(); tryIt('canvas present', () => D._lmPixiPresent()); }
        setRb('auto');
        const on2 = await ready('webgl');
        for (let f = 0; f < 3; f++) frame();
        D._lmPixiDrop();
        ends.push(snap());
        peaks.push(JSON.stringify(peak));
        seen.push(JSON.stringify({ on1, lostOk, cv, on2, bank2, texts: texts > 500 && cacheMax <= 500, offs: offs > 1024 && pxOffMax <= 1025, arcs: D._lmPxArcs ? D._lmPxArcs.size : 0 }));
    }
    return { base, ends, peaks, seen, errs, notes: pg.notes };
}
asyncChecks.push(pixiSoak(30).then((s) => {
    const same = (xs: string[], v: string): boolean => xs.length > 0 && xs.every((x) => x === v);
    check('LIFE-PIXI-SOAK: 30 renderer rounds leave no live Pixi object above baseline (Texture, TextureSource, Sprite, Mesh, Geometry, Shader, GlProgram, RenderTexture, Container, Buffer, Filter), the peaks equal in every round',
        s.ends.length === 30 && same(s.ends, s.base) && same(s.peaks, s.peaks[0]) && s.peaks[0] !== s.base,
        'base ' + s.base + ' | ' + s.ends.filter((e) => e !== s.base).slice(0, 2).join(' ') + ' | peaks ' + Array.from(new Set(s.peaks)).join(' '));
    check('LIFE-PIXI-SOAK: every round inits WebGL2, makes the second skin array, churns labels beyond 500 and text offsets beyond 1024, fills the 48 arc rasters, survives a context loss, switches to the canvas backend and back; no throw, no console note',
        same(s.seen, '{"on1":true,"lostOk":true,"cv":true,"on2":true,"bank2":true,"texts":true,"offs":true,"arcs":48}') && !s.errs.length && !s.notes.length,
        Array.from(new Set(s.seen)).join(' ') + ' ' + s.errs.slice(0, 3).join(' | ') + ' ' + s.notes.slice(0, 2).join(' | '));
}));
{
    const cut = 'kill(P.gridRT, true);';
    asyncChecks.push(pixiSoak(2, (src) => src.split(cut).join('')).then((s) => {
        const d = s.ends.map((e) => { const n: SoakCounts = JSON.parse(e), b: SoakCounts = JSON.parse(s.base); return SOAK_CATS.map((c) => n[c] - b[c]); });
        const rt = SOAK_CATS.indexOf('RenderTexture'), ts = SOAK_CATS.indexOf('TextureSource'), k = d.length ? d[0][rt] : 0;
        check('LIFE-PIXI-SOAK self-test: with ' + cut + ' taken out of _lmPixiFreeOwnedDraws the soak sees the grid RenderTextures (and their sources) left live, more after each round, nothing else',
            R('LMexpress/engine/core/render/render-pixi-init.js').indexOf(cut) > 0 && d.length === 2 && k > 0 &&
            d.every((x, i) => x.every((v, j) => v === (j === rt || j === ts ? (i + 1) * k : 0))), JSON.stringify(d));
    }));
}
Promise.all(asyncChecks).catch((e: unknown) => { check('async checks ran', false, String(e instanceof Error ? e.stack || e.message : e)); }).then(() => {
    console.log(failed ? failed + ' check(s) failed' : 'pixiscene-deep ok');
    process.exit(failed ? 1 : 0);
});
