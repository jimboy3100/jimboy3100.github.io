/* Batching checks in Node (no browser). The shared code PixiJS draws with: the index lists of the
 * jelly batch (lmJellyFanIndices / lmJellyBandIndices: the same triangles, in the same order, as one
 * TRIANGLE_FAN per body and six band vertices per edge), and the jelly pack (_lmJellyPack) from
 * ogario/ogario.v4.js drawn by the PixiJS jelly meshes (_lmPixiJellySubmit, on stand-ins for
 * PixiJS) over many frames of a changing world (points added and removed, cells hidden, shown,
 * added and removed, skins and viruses with bands, buffer growth, a batch stopped halfway): what the
 * mesh buffers hold on the GPU after each frame must draw exactly every visible body, in order,
 * with no stale indices. The label atlas: its shelf allocator, and the renderer's text methods with
 * it on PixiJS's context (slots, mass drawn again in place, frees, banks, a full atlas, draw order
 * with a label that keeps its own texture). The helper rings PixiJS draws (_lmRingsPack).
 * A separate last part checks the custom WebGL renderer only (drawWebGLCellBatch, the WebGL label
 * draw, gridGl); it goes with that renderer.
 * The pixel comparison with real WebGL is developers/tests/glbatch.js.
 * node developers/tests/renderbatch.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import util = require('util');
import crypto = require('crypto');
import glbatch = require('./glbatch');
import benchDense = require('./bench-dense');
import diff = require('./lib/differential');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { rendererFactory } = glbatch;
const { makeRng, loadJelly } = benchDense;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
let failed = 0;
const check = (name: string, ok: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };

interface GlBufferStub {
    id: number;
    data: Float32Array | Uint32Array | null;
}
interface GlVaoStub {
    id?: number;
    elem: GlBufferStub | null;
}
interface GlDrawCall {
    kind: string;
    mode: number;
    count?: number;
    first?: number;
    type?: number;
    offset?: number;
    vao: GlVaoStub | null;
}
interface StubTex {
    id?: string;
}
interface StubSync {
    id: string;
}
interface StubGL {
    ARRAY_BUFFER: number;
    ELEMENT_ARRAY_BUFFER: number;
    TEXTURE0: number;
    TEXTURE_2D_ARRAY: number;
    MAX_ARRAY_TEXTURE_LAYERS: number;
    READ_FRAMEBUFFER_BINDING: number;
    SIGNALED: number;
    UNSIGNALED: number;
    vao: GlVaoStub | null;
    array: GlBufferStub | null;
    draws: GlDrawCall[];
    uploads: number;
    idxBytes: number;
    defaultVao: GlVaoStub;
    [key: string]: unknown;
}
interface RbPoint {
    x: number;
    y: number;
    rl?: number;
}
interface RbCell {
    id: number;
    x: number;
    y: number;
    size: number;
    isVirus: boolean;
    isFood: boolean;
    isEjected: boolean;
    invisible: boolean;
    removed: boolean;
    color: string;
    targetNick: string;
    skin: string;
    points: RbPoint[];
    pointsVel?: number[];
    maxPointRad: number;
    inView?: boolean;
    _saved?: RbPoint[];
    _webglRendered?: boolean;
    isInView?(): boolean;
    movePoints?(): void;
}
interface AtlasSlot {
    x: number;
    y: number;
    cw: number;
    h: number;
    page: number;
    freed?: boolean;
}
interface AtlasBank {
    start: number;
    tex: StubTex;
    /* the PixiJS texture source of the bank (_lmPixiTexArray) */
    src?: unknown;
    sync: StubSync | null;
}
interface AtlasPage {
    shelves: unknown[];
    top: number;
}
interface AtlasAlloc {
    pages: AtlasPage[];
    maxPages: number;
}
interface AtlasState {
    alloc: AtlasAlloc;
    layers: number;
    banks: AtlasBank[];
    code: number[];
    unsure: boolean;
}
interface TextEntry {
    w: number;
    h: number;
    bytes: number;
    frame: number;
    slot: AtlasSlot | null;
    tex: StubTex | null;
}
interface RendererObj {
    gl: StubGL | null;
    _lmPixi: PxState | null;
    glJellyProgram: unknown;
    glJellyVBO: GlBufferStub;
    glJellyIBO: GlBufferStub;
    glJellyVAO: GlVaoStub;
    glJellyStride: number;
    glJellyIndexCapacity: number;
    glJellyStrokeProgram: unknown;
    glJellyStrokeVBO: GlBufferStub;
    glJellyStrokeIBO: GlBufferStub;
    glJellyStrokeVAO: GlVaoStub;
    glJellyStrokeStride: number;
    glJellyVertexData: Float32Array;
    glJellyIndexData: Uint32Array;
    _glJellyIdxCells: number;
    glSkinArray: { id: string };
    glSkinMap: Record<string, number>;
    _glSkinLayers: { max: number; next: number; used: number[]; owner: Array<unknown> };
    scale: number;
    camX: number;
    camY: number;
    canvasWidth: number;
    canvasHeight: number;
    glTextProgram: unknown;
    glTextVAO: unknown;
    glTextAtlasProgram: unknown;
    glTextCache: Map<string, TextEntry>;
    glTextCacheMaxSize: number;
    glTextAtlasBanks: number;
    glTextAtlasData: Float32Array;
    _lmTextAtlas: AtlasState | null;
    _lmTextAtlasOff: boolean;
    _lmTextBytes: number;
    _lmMassTex: Map<unknown, TextEntry> | null;
    _lmMassBytes: number;
    _lmTextFrame: number;
    _lmTextIdleTimer: number;
    _lmTextBatchOn: boolean;
    _lmTextBatchN: number;
    _lmTextPassAt: number;
    initWebGLJellyRenderer(gl: StubGL, fn: () => Record<string, unknown>): void;
    drawWebGLCellBatch(cells: RbCell[]): boolean;
    _lmJellyPack(cells: RbCell[]): number;
    _lmPixiJellyBuild(P: PxState): void;
    _lmPixiJellySubmit(P: PxState, ord: boolean): void;
    _lmPixiTextBuild(P: PxState): void;
    _lmTextQuadAt(e: TextEntry, x: number, y: number, halfW: number, halfH: number, offsetY: number, z: number, alpha: number): void;
    _textCanvas: { width: number; height: number };
    _textCtx: Record<string, unknown>;
    initWebGLTextAtlas(gl: StubGL, fn: () => Record<string, unknown>, opts: Record<string, unknown>): void;
    _lmTextFrameBegin(): void;
    getOrCreateTextTexture(txt: string, fn: string, fg: string, stroke: string, sw: number): TextEntry;
    _lmMassTexture(cell: unknown, txt: string, fn: string, fg: string, stroke: string, sw: number): TextEntry;
    drawWebGLTextQuad(e: TextEntry, x: number, y: number, a: number, s: number, alpha: number): void;
    _lmTextFlush(): void;
    _lmTextIdle(): void;
    _lmTextRelease(e: TextEntry): void;
    _lmTextAtlasGet(): AtlasState;
    _lmTextAtlasBankOf(a: AtlasState, page: number): AtlasBank;
}
interface AtlasHelpers {
    New(w: number, h: number, maxPages: number): AtlasAlloc;
    Alloc(a: AtlasAlloc, w: number, h: number): AtlasSlot | null;
    Free(a: AtlasAlloc, s: AtlasSlot): void;
    Layers(a: AtlasAlloc): number;
    Step(n: number, max: number): number;
    MaxPages(b: number, w: number, h: number, limit: number): number;
}

const F = rendererFactory(src);
const defaults = (new Function('return ' + F.defaults) as () => { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> })();

/* ---- the index helpers on their own ---- */
const helpers = (new Function('env', F.factory.replace(/^function \(env\) \{/, '').replace(/var R = [\s\S]*$/, '') +
    'return { fan: lmJellyFanIndices, band: lmJellyBandIndices };') as (e: Record<string, unknown>) => {
        fan: (out: Uint32Array, off: number, c: number, n: number) => number;
        band: (out: Uint32Array, off: number, base: number, n: number) => void;
    })({});
{
    const n = 7, c = 10, out = new Uint32Array(3 * n + 5);
    const end = helpers.fan(out, 5, c, n);
    const fan = [c]; for (let i = 0; i < n; i++) fan.push(c + 1 + i); fan.push(c + 1);
    const want: number[] = []; for (let k = 0; k + 2 < fan.length; k++) want.push(fan[0], fan[k + 1], fan[k + 2]);
    check('fan indices: the triangles of one TRIANGLE_FAN with the first point repeated, same order', end === 5 + 3 * n && Array.from(out.slice(5, end)).join() === want.join());
    const bo = new Uint32Array(6 * n);
    helpers.band(bo, 0, 100, n);
    const bw: number[] = [];
    for (let e = 0; e < n; e++) {
        const j = (e + 1) % n, i0 = 100 + 2 * e, o0 = i0 + 1, i1 = 100 + 2 * j, o1 = i1 + 1;
        bw.push(i0, o0, o1, i0, o1, i1);
    }
    check('band indices: (inner i, outer i, outer i+1), (inner i, outer i+1, inner i+1) per edge, closing on point 0', Array.from(bo).join() === bw.join());
}

/* ---- recording stub WebGL2 ---- */
function stubGL(): StubGL {
    let nextId = 1;
    const gl: StubGL = {
        ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, DYNAMIC_DRAW: 0x88e8, FLOAT: 0x1406, TRIANGLES: 4, TRIANGLE_FAN: 6,
        UNSIGNED_INT: 0x1405, DEPTH_TEST: 0xb71, LEQUAL: 0x203, BLEND: 0xbe2, SRC_ALPHA: 0x302, ONE_MINUS_SRC_ALPHA: 0x303, ONE: 1,
        TEXTURE0: 0x84c0, TEXTURE_2D_ARRAY: 0x8c1a, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff, READ_FRAMEBUFFER_BINDING: 0x8caa,
        SIGNALED: 0x9119, UNSIGNALED: 0x9118,
        vao: null, array: null, draws: [], uploads: 0, idxBytes: 0, defaultVao: { elem: null },
        createVertexArray(): GlVaoStub { return { id: nextId++, elem: null }; },
        bindVertexArray(v: GlVaoStub) { this.vao = v; },
        createBuffer(): GlBufferStub { return { id: nextId++, data: null }; },
        bindBuffer(t: number, b: GlBufferStub) { if (t === this.ARRAY_BUFFER) this.array = b; else (this.vao || this.defaultVao).elem = b; },
        target(t: number): GlBufferStub { return (t === this.ARRAY_BUFFER ? this.array : (this.vao || this.defaultVao).elem)!; },
        bufferData(t: number, size: number) {
            const b = (this.target as (t: number) => GlBufferStub)(t);
            b.data = t === this.ARRAY_BUFFER ? new Float32Array(size / 4).fill(NaN) : new Uint32Array(size / 4).fill(0xffffffff);
        },
        bufferSubData(t: number, off: number, d: Float32Array | Uint32Array, from: number = 0, length: number = 0) {
            d = d.subarray(from, length ? from + length : undefined);
            const b = (this.target as (t: number) => GlBufferStub)(t);
            if (off / 4 + d.length > b.data!.length) throw new Error('bufferSubData past the end');
            b.data!.set(d, off / 4);
            gl.uploads++;
            if (t === gl.ELEMENT_ARRAY_BUFFER) gl.idxBytes += d.byteLength;
        },
        getAttribLocation() { return 0; }, enableVertexAttribArray() { }, vertexAttribPointer() { }, getUniformLocation() { return {}; },
        enable() { }, disable() { }, depthFunc() { }, depthMask() { }, blendFuncSeparate() { }, activeTexture() { }, bindTexture() { },
        useProgram() { }, uniform2f() { }, uniform1i() { },
        drawElements(mode: number, count: number, type: number, offset: number) { gl.draws.push({ kind: 'elements', mode, count, type, offset, vao: gl.vao }); },
        drawArrays(mode: number, first: number, count: number) { gl.draws.push({ kind: 'arrays', mode, first, count, vao: gl.vao }); }
    };
    return gl;
}

/* ---- PixiJS stand-ins ----
 * The PixiJS 8 classes the render-pixi methods construct, each with only what those methods use.
 * A buffer keeps the copy the GPU would hold: the whole array at its first draw or when its array
 * is replaced, afterwards only the byte ranges update() names (as PixiJS 8.23 uploads them), so a
 * draw reads stale data where an upload was left out. */
type PxArray = Float32Array | Uint32Array;
class PxBuffer {
    private arr: PxArray;
    gpu: PxArray | null = null;
    upBytes = 0;
    constructor(o: { data: PxArray }) { this.arr = o.data; }
    get data(): PxArray { return this.arr; }
    set data(v: PxArray) { this.arr = v; if (this.gpu) this.upload(); }
    update(size?: number, offset: number = 0): void {
        if (!this.gpu) return;
        const n = size === undefined ? this.arr.byteLength : size;
        this.gpu.set(this.arr.subarray(offset / 4, (offset + n) / 4), offset / 4);
        this.upBytes += n;
    }
    unload(): void { this.gpu = null; }
    private upload(): void { this.gpu = this.arr.slice(); this.upBytes += this.arr.byteLength; }
    /* what a draw from it reads */
    drawn(): PxArray { if (!this.gpu) this.upload(); return this.gpu!; }
}
interface PxGeometry { indexBuffer?: PxBuffer; indexCount: number; instanceCount: number; unload(): void }
interface PxShader { glProgram: unknown; resources: Record<string, unknown> }
interface PxMesh { geometry: PxGeometry; shader: PxShader; visible: boolean }
interface PxNode { render(r: unknown): void }
interface PxContainer { children: PxNode[]; addChild(c: PxNode): PxNode; removeChildren(i?: number): PxNode[] }
interface PxSource { id: string; destroyed: boolean; destroy(): void }
interface PxJelly { mesh: PxMesh; geom: PxGeometry; vb: PxBuffer; ib: PxBuffer }
interface PxState {
    lost: boolean;
    state: string;
    gl: StubGL;
    renderer: { texture: { getGlSource(s: PxSource): { texture: { id: string } } }; resetState(): void };
    frameN: number;
    canvas: { width: number; height: number };
    layers: { cells: PxContainer; text: PxContainer };
    parts: unknown[];
    skinNone: unknown;
    skins?: boolean;
    text?: boolean;
    textN?: number;
    textOwnN?: number;
    textPool?: PxContainer;
    textOwnProg?: unknown;
    arenas?: Record<string, unknown> | null;
    jelly?: boolean;
    jellyFill?: PxJelly;
    jellyBand?: PxJelly;
}
/* log: 'storage n' for each texture array PixiJS makes (n layers), 'del id' for each source destroyed */
function pixiStub(log?: string[]) {
    let texN = 0;
    const meshes: PxMesh[] = [];
    class Geometry implements PxGeometry {
        indexCount = 0;
        instanceCount = 0;
        indexBuffer?: PxBuffer;
        constructor(o: { indexBuffer?: PxBuffer }) { if (o.indexBuffer) this.indexBuffer = o.indexBuffer; }
        unload(): void { }
    }
    class GlProgram {
        /* the instance attribute the label runs point at their offset (_lmPxRunDraw) */
        _attributeData = { a_quad: { location: 0 } };
        constructor(readonly o: unknown) { }
    }
    class Shader implements PxShader {
        glProgram: unknown;
        resources: Record<string, unknown>;
        constructor(o: { glProgram: unknown; resources: Record<string, unknown> }) { this.glProgram = o.glProgram; this.resources = o.resources; }
    }
    class Mesh implements PxMesh {
        geometry: PxGeometry;
        shader: PxShader;
        visible = true;
        constructor(o: { geometry: PxGeometry; shader: PxShader }) { this.geometry = o.geometry; this.shader = o.shader; meshes.push(this); }
    }
    class RenderContainer implements PxNode {
        render: (r: unknown) => void;
        constructor(o: { render: (r: unknown) => void }) { this.render = o.render; }
    }
    class Container implements PxContainer {
        children: PxNode[] = [];
        addChild(c: PxNode): PxNode { this.children.push(c); return c; }
        removeChildren(i: number = 0): PxNode[] { return this.children.splice(i); }
    }
    class UniformGroup {
        uniforms: Record<string, unknown> = {};
        constructor(o: Record<string, { value: unknown }>) { for (const k in o) this.uniforms[k] = o[k].value; }
        update(): void { }
    }
    class TextureSource implements PxSource {
        id = 't' + (++texN);
        destroyed = false;
        constructor(o: { viewDimension?: string; arrayLayerCount?: number }) { if (log && o.viewDimension === '2d-array') log.push('storage ' + o.arrayLayerCount); }
        destroy(): void { if (!this.destroyed && log) log.push('del ' + this.id); this.destroyed = true; }
    }
    const X = {
        Buffer: PxBuffer, BufferUsage: { VERTEX: 1, INDEX: 2, COPY_DST: 4 }, Geometry, GlProgram, Shader, Mesh, State: { for2d: () => ({}) },
        RenderContainer, Container, UniformGroup, TextureSource
    };
    /* the GL texture of a source: its id, so a log names the same texture either way */
    const renderer = { texture: { getGlSource: (s: PxSource) => ({ texture: { id: s.id } }) }, resetState() { } };
    return { X, renderer, meshes };
}

/* ---- the renderer, as the page has it ---- */
const LM = { cells: [] as RbCell[], playerCells: [], playerCellsMulti: [], play: false, showCustomSkins: true, gameMode: ':ffa', hideSmallBots: false };
const application = {
    gameMode: ':ffa', customSkinsMap: { skinned: 'https://skins.test/a.png' } as Record<string, string>, customSkinsCache: { 'https://skins.test/a.png': { width: 512 } },
    loadSkin() { }, _lmTouchSkin() { }, customSkinKey(nick: string) { return (nick && this.customSkinsMap[nick]) || null; }, setVirusColor() { return '#33ff33'; }, setVirusStrokeColor() { return '#33ff33'; }, playSound() { },
    setAutoHideCellInfo() { return false; }
};
const env = {
    window: { legendmod: LM } as Record<string, unknown>, LM, application, defaultSettings: Object.assign({}, defaults.defaultSettings),
    defaultmapsettings: Object.assign({}, defaults.defaultmapsettings, { jellyPhisycs: true, customSkins: true, virusGlow: true }),
    ogarcopythelb: { color: '#01d9cc' }, ogario: { viewScale: 0.35 }
};
type RbEnv = typeof env;
/* a renderer of its own settings (window.drawRender cut out of the source) */
function rendererOf(win?: Record<string, unknown>): RendererObj {
    const e: RbEnv = Object.assign({}, env, {
        window: Object.assign({}, env.window, win || {}), defaultSettings: Object.assign({}, env.defaultSettings), defaultmapsettings: Object.assign({}, env.defaultmapsettings)
    });
    return (new Function('return (' + F.factory + ')') as () => (e: RbEnv) => RendererObj)()(e);
}
/* a renderer drawing with PixiJS (no WebGL renderer: gl null), glx the raw context of PixiJS's renderer */
function pixiRenderer(glx: StubGL, log?: string[]) {
    const S = pixiStub(log);
    const R = rendererOf({ PIXI: S.X });
    const P: PxState = {
        lost: false, state: 'ready', gl: glx, renderer: S.renderer, frameN: 1, canvas: { width: 1920, height: 1080 },
        layers: { cells: new S.X.Container(), text: new S.X.Container() }, parts: [], skinNone: { none: true }
    };
    R.gl = null;
    R._lmPixi = P;
    return { R, P, S };
}

/* ---- the jelly batch over 160 frames of a changing world ----
 * Points added and removed, cells hidden, shown, added and removed, skins and viruses with bands,
 * buffer growth, a batch stopped halfway: what the GPU holds after each frame must draw exactly
 * every visible body, in order, with no stale indices. A side is a backend drawing the frame:
 * PixiJS here (the shared _lmJellyPack and the jelly meshes), the custom WebGL renderer below. */
interface JellyDraw { count: number; idx: Uint32Array; vtx: Float32Array }
interface JellySide {
    R: RendererObj;
    /* the bodies of one frame; false: the frame goes to Canvas2D */
    frame(cells: RbCell[]): boolean;
    /* the fill and band draws of the frame: their index counts and the arrays the GPU holds */
    fill(): JellyDraw[];
    band(): JellyDraw[];
    /* the index bytes uploaded so far; a draw made for one cell */
    idxBytes(): number;
    perCell(): boolean;
    /* the renderer set up again (a restored context) */
    rebuild(): void;
}
function jellyFrames(name: string, side: JellySide): void {
    const R = side.R;
    R.glSkinArray = { id: 'skins' };
    R.glSkinMap = { 'https://skins.test/a.png': 3 };
    R._glSkinLayers = { max: 128, next: 0, used: new Array<number>(128).fill(-1), owner: new Array<unknown>(128).fill(null) };
    R.scale = 0.35; R.camX = 0; R.camY = 0; R.canvasWidth = 1920; R.canvasHeight = 1080;
    const rng = makeRng(31337);
    let nextId = 1;
    const addPoint = (c: RbCell): void => {
        const a = rng() * Math.PI * 2, r = c.size * (0.9 + rng() * 0.2);
        c.points.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
    };
    const makeCell = (kind: string): RbCell => {
        const size = kind === 'virus' ? 100 : 20 + rng() * 300;
        const n = kind === 'virus' ? 100 : 5 + ((rng() * 116) | 0);
        const c: RbCell = {
            id: nextId++, x: (rng() - 0.5) * 5000, y: (rng() - 0.5) * 3000, size, isVirus: kind === 'virus', isFood: false, isEjected: false,
            invisible: false, removed: false, color: '#3388ff', targetNick: kind === 'skin' ? 'skinned' : (rng() < 0.5 ? 'plain' : ''), skin: '',
            points: [], maxPointRad: size, inView: true, isInView() { return !!this.inView; }
        };
        for (let i = 0; i < n; i++) addPoint(c);
        return c;
    };
    const kinds = (): string => { const r = rng(); return r < 0.1 ? 'virus' : r < 0.35 ? 'skin' : 'plain'; };
    const cells: RbCell[] = [];
    for (let i = 0; i < 300; i++) cells.push(makeCell(kinds()));
    const sortCells = (): void => { cells.sort((a, b) => a.size - b.size || a.id - b.id); };
    const expected = (): Array<{ c: RbCell; z: number; bands: number }> => {
        const out: Array<{ c: RbCell; z: number; bands: number }> = [];
        for (let i = 0; i < cells.length; i++) {
            const c = cells[i];
            if (!c || c.invisible || c.removed || c.isFood || !c.isInView!()) continue;
            const z = cells.length > 1 ? 0.9 - (i / (cells.length - 1)) * 0.89 : 0.45;
            const bands = c.isVirus ? 2 : c.targetNick === 'skinned' ? 1 : 0;
            out.push({ c, z: Math.fround(z), bands });
        }
        return out;
    };
    const verifyFrame = (): string[] => {
        const exp = expected();
        const fill = side.fill(), stroke = side.band();
        const errs: string[] = [];
        if (side.perCell()) errs.push('per-cell draws used');
        if (fill.length !== 1) { errs.push('fill draws: ' + fill.length); return errs; }
        const idx = fill[0].idx, vtx = fill[0].vtx, st = R.glJellyStride;
        let k = 0, nTri = 0;
        const totalPts = exp.reduce((a, e) => a + e.c.points.length, 0);
        if (fill[0].count !== totalPts * 3) errs.push('fill index count ' + fill[0].count + ' != ' + totalPts * 3);
        for (const e of exp) {
            const pts = e.c.points, n = pts.length;
            for (let t = 0; t < n && errs.length < 5; t++, nTri++) {
                const a = idx[k++], b = idx[k++], cc = idx[k++];
                const want = [[e.c.x, e.c.y], [pts[t].x, pts[t].y], [pts[(t + 1) % n].x, pts[(t + 1) % n].y]];
                [a, b, cc].forEach((v, m) => {
                    if (!(v * st < vtx.length) || vtx[v * st] !== Math.fround(want[m][0]) || vtx[v * st + 1] !== Math.fround(want[m][1]) || vtx[v * st + 10] !== e.z) {
                        errs.push('fill triangle ' + nTri + ' vertex ' + m + ' (index ' + v + ') does not match cell ' + e.c.id);
                    }
                });
            }
        }
        const bandPts = exp.reduce((a, e) => a + e.c.points.length * e.bands, 0);
        if (bandPts && (stroke.length !== 1 || stroke[0].count !== bandPts * 6)) errs.push('stroke draw ' + (stroke[0] && stroke[0].count) + ' != ' + bandPts * 6);
        if (!bandPts && stroke.length) errs.push('stroke drawn without bands');
        if (bandPts && stroke[0]) {
            const si = stroke[0].idx, sv = stroke[0].vtx, ss = R.glJellyStrokeStride;
            let q = 0;
            for (const e of exp) {
                for (let b = 0; b < e.bands && errs.length < 5; b++) {
                    const n = e.c.points.length;
                    for (let t = 0; t < n * 6; t++) {
                        const v = si[q++];
                        if (!(v * ss < sv.length) || sv[v * ss + 6] !== e.z) { errs.push('band index ' + (q - 1) + ' -> vertex ' + v + ' not of cell ' + e.c.id); break; }
                    }
                }
            }
        }
        if (R._glJellyIdxCells !== exp.length) errs.push('_glJellyIdxCells ' + R._glJellyIdxCells + ' != ' + exp.length);
        return errs;
    };

    const frameErrs: string[] = [];
    let frames = 0, idxBytesStatic = -1, aborted = 0, grew = false;
    const capFill0 = R.glJellyIndexCapacity;
    for (let f = 0; f < 160; f++) {
        const r = rng();
        if (f > 0 && f % 40 === 0) { /* static frame */ }
        else if (r < 0.25) { for (let m = 0; m < 5; m++) { const c = cells[(rng() * cells.length) | 0]; if (rng() < 0.5 && c.points.length > 5) c.points.pop(); else addPoint(c); } }
        else if (r < 0.4) { const c = cells[(rng() * cells.length) | 0]; c.invisible = !c.invisible; }
        else if (r < 0.5) { const c = cells[(rng() * cells.length) | 0]; c.inView = !c.inView; }
        else if (r < 0.6) { cells.splice((rng() * cells.length) | 0, 1); }
        else if (r < 0.7) { cells.push(makeCell(kinds())); sortCells(); }
        else if (r < 0.75) { const c = cells[(rng() * cells.length) | 0]; c.targetNick = c.targetNick === 'skinned' ? 'plain' : 'skinned'; }
        if (f === 90) { for (let i = 0; i < 1500; i++) cells.push(makeCell('virus')); sortCells(); }
        if (f === 100) cells.splice(0, 1600);
        let broken: RbCell | null = null;
        if (f % 23 === 11) { broken = cells[(cells.length / 2) | 0]; broken._saved = broken.points; broken.points = [broken.points[0]]; }
        const before = side.idxBytes();
        const ok = side.frame(cells);
        if (broken) {
            if (ok) frameErrs.push('frame ' + f + ': a body without points did not stop the batch');
            aborted++;
            broken.points = broken._saved!;
            continue;
        }
        frames++;
        if (R.glJellyIndexCapacity > capFill0) grew = true;
        const errs = verifyFrame();
        if (errs.length) frameErrs.push('frame ' + f + ': ' + errs.join('; '));
        if (f > 0 && f % 40 === 0) idxBytesStatic = Math.max(idxBytesStatic, side.idxBytes() - before);
    }
    check(name + ': 160 frames of a changing world (' + frames + ' drawn, ' + aborted + ' stopped halfway): every frame draws each visible body once, in cell order, from the uploaded indices', frameErrs.length === 0);
    if (frameErrs.length) console.log('  ' + frameErrs.slice(0, 6).join('\n  '));
    check(name + ': one draw for all bodies and one for all bands (no per-cell draws)', frameErrs.every((e) => e.indexOf('draws') < 0));
    check(name + ': index buffers grew for 1500 extra viruses (and the frame after still matched)', grew);
    check(name + ': a frame with the same point counts uploads no indices', idxBytesStatic === 0);
    side.rebuild();
    side.frame(cells);
    check(name + ': after the renderer is set up again (context restore) every index is uploaded again', verifyFrame().length === 0);
}
/* PixiJS: the jelly half of drawPixiCellScene on the stand-ins: the frame start hides the meshes,
 * the shared _lmJellyPack writes the frame, _lmPixiJellySubmit uploads what changed */
function pixiJelly(): { side: JellySide; P: PxState } {
    const { R, P, S } = pixiRenderer(stubGL());
    P.skins = true;
    let made = 0, retired = 0;
    const jelly = (): { fill: PxJelly; band: PxJelly } => ({ fill: P.jellyFill!, band: P.jellyBand! });
    const build = (): void => {
        if (P.jelly) retired += jelly().fill.ib.upBytes + jelly().band.ib.upBytes;
        R._lmPixiJellyBuild(P);
        made = S.meshes.length;
    };
    build();
    const drawOf = (m: PxJelly): JellyDraw[] => (m.mesh.visible ? [{ count: m.geom.indexCount, idx: m.ib.drawn() as Uint32Array, vtx: m.vb.drawn() as Float32Array }] : []);
    const side: JellySide = {
        R,
        frame(cells) {
            jelly().fill.mesh.visible = jelly().band.mesh.visible = false;
            const n = R._lmJellyPack(cells);
            if (n > 0) R._lmPixiJellySubmit(P, false);
            return n >= 0;
        },
        fill: () => drawOf(jelly().fill),
        band: () => drawOf(jelly().band),
        idxBytes: () => retired + jelly().fill.ib.upBytes + jelly().band.ib.upBytes,
        perCell: () => S.meshes.length !== made,
        rebuild: build
    };
    return { side, P };
}
{
    const { side, P } = pixiJelly();
    check('PixiJS jelly meshes made on the stand-ins (fill and band, on the arrays of the shared capacity)', !!(P.jelly && P.jellyFill && P.jellyBand && side.R.glJellyVertexData && side.R.glJellyIndexData));
    jellyFrames('PixiJS jelly meshes', side);
}

/* ---- jelly bodies in the server view but off screen (the shared _lmJellyPack, drawn by PixiJS) ---- */
{
    const J = loadJelly();
    const LMj = J.LM;
    LMj.camMinX = -8000; LMj.camMaxX = 8000; LMj.camMinY = -5000; LMj.camMaxY = 5000;
    const { side } = pixiJelly(), R = side.R;
    R.scale = 0.35; R.camX = 0; R.camY = 0; R.canvasWidth = 1920; R.canvasHeight = 1080;
    let id = 900000;
    interface JCell {
        id: number; x: number; y: number; size: number; isVirus: boolean; isFood: boolean; isEjected: boolean;
        removed: boolean; invisible: boolean; color: string; targetNick: string; skin: string;
        points: RbPoint[]; pointsVel: number[]; maxPointRad: number; vx: number; vy: number;
        _webglRendered?: boolean;
        lmChatLine(): null;
        movePoints(): void;
    }
    const body = (x: number, y: number, size: number): JCell => {
        const c = new J.Cell() as unknown as JCell;
        Object.assign(c, {
            id: id++, x, y, size, isVirus: false, isFood: false, isEjected: false, removed: false, invisible: false, color: '#3388ff',
            targetNick: '', skin: '', points: [], pointsVel: [], maxPointRad: 0, vx: 0, vy: 0, lmChatLine() { return null; }
        });
        return c;
    };
    const on = body(0, 0, 100), edge = body(2743 + 300, 0, 100), off = body(6000, 0, 100), out = body(9000, 0, 100);
    const jcells = [on, edge, off, out];
    LMj.cells = jcells as unknown as typeof LMj.cells;
    const scratch: JCell[] = [];
    let stepped = true, rl0 = '';
    const prepare = LMj.prepareJellyCells as unknown as (cells: typeof LMj.cells, scratch: JCell[], hold: boolean, zero: number) => JCell[];
    for (let f = 0; f < 6; f++) {
        J.drawRender._jellyFrameId++;
        off.size += 20;
        const jc = prepare(LMj.cells, scratch, false, 0);
        if (jc.indexOf(off) < 0 || jc.indexOf(on) < 0 || jc.indexOf(out) >= 0) stepped = false;
        if (jc.length) LMj.updateQuadtree(jc as unknown as typeof LMj.cells); else LMj.quadtree = null;
        for (const c of jc) c.movePoints();
        if (f === 0) rl0 = off.points.map((p) => p.rl).join();
        for (const c of jcells) c._webglRendered = false;
        side.frame(jcells as unknown as RbCell[]);
    }
    check('jelly off screen in the server view: its perimeter is prepared and stepped every frame (one past the server view is not)',
        stepped && off.points.length >= 3 && off.points.map((p) => p.rl).join() !== rl0);
    const fill = side.fill();
    const want = (on.points.length + edge.points.length) * 3;
    check('jelly off screen in the server view: not packed or drawn (only the bodies reaching the screen: ' + want / 3 + ' points)',
        !off._webglRendered && !out._webglRendered && R._glJellyIdxCells === 2 && fill.length === 1 && fill[0].count === want);
    check('jelly on screen, and off screen with its rings reaching the screen: packed and drawn', on._webglRendered === true && edge._webglRendered === true);
}

/* ---- label atlas: the shelf allocator ---- */
const A = (new Function('env', F.factory.replace(/^function \(env\) \{/, '').replace(/var R = [\s\S]*$/, '') +
    'return { New: lmTextAtlasNew, Alloc: lmTextAtlasAlloc, Free: lmTextAtlasFree, Layers: lmTextAtlasLayers, Step: lmTextAtlasStep, MaxPages: lmTextAtlasMaxPages };') as (e: Record<string, unknown>) => AtlasHelpers)({});
{
    const steps = [1, 2, 3, 5, 9, 16, 17, 21, 25, 33, 41].map((n) => A.Step(n, 1000));
    check('atlas layers: powers of two up to 16, then steps of a quarter (' + steps.join(',') + ')', steps.join() === '1,2,4,8,16,16,20,24,28,40,48' && A.Step(30, 24) === 24);
    const MB = 1048576;
    check('atlas pages: twice the text + mass budgets (64 MB: 24 pages, no longer held to 16), within the GPU layer limit, at least 2',
        A.MaxPages(64 * MB, 2048, 1024, 2048) === 24 && A.MaxPages(64 * MB, 2048, 1024, 20) === 20 && A.MaxPages(32 * MB, 2048, 1024, 2048) === 12 &&
        A.MaxPages(16 * MB, 2048, 1024, 2048) === 6 && A.MaxPages(1 * MB, 2048, 1024, 2048) === 2);
}
{
    const arng = makeRng(99);
    const at = A.New(2048, 1024, 6);
    const live: Array<{ s: AtlasSlot; w: number; h: number }> = [];
    let bad = 0;
    const overlap = (a: AtlasSlot, b: AtlasSlot): boolean => a.page === b.page && a.x < b.x + b.cw && b.x < a.x + a.cw && a.y < b.y + b.h && b.y < a.y + a.h;
    for (let step = 0; step < 6000; step++) {
        if (live.length && arng() < 0.45) {
            const k = (arng() * live.length) | 0;
            A.Free(at, live[k].s);
            live.splice(k, 1);
            continue;
        }
        const w = 1 + ((arng() < 0.1 ? 2047 : 400) * arng() | 0), h = arng() < 0.5 ? 140 : 9 + ((arng() * 120) | 0);
        const s = A.Alloc(at, w, h);
        if (!s) continue;
        if (s.cw < w || s.h < h || s.x + s.cw > 2048 || s.y + s.h > 1024 || s.page >= 6) bad++;
        for (const o of live) if (overlap(o.s, s)) bad++;
        live.push({ s, w, h });
    }
    check('atlas: 6000 random allocations / frees: slots inside their page, big enough, never overlapping', bad === 0 && live.length > 50);
    check('atlas: at most maxPages pages', at.pages.length <= 6);
    for (const o of live) A.Free(at, o.s);
    check('atlas: everything freed: every page empty again (shelves removed, free spans merged)', at.pages.every((p) => !p.shelves.length && p.top === 0) && A.Layers(at) === 0);
    const at2 = A.New(2048, 1024, 1);
    check('atlas: too big for a page: no slot', A.Alloc(at2, 2049, 10) === null && A.Alloc(at2, 10, 1025) === null);
    let n = 0;
    while (A.Alloc(at2, 2048, 512)) n++;
    check('atlas: a full atlas gives no slot (the label then keeps its own texture)', n === 2 && A.Alloc(at2, 8, 8) === null);
    const at3 = A.New(2048, 1024, 4);
    const s1 = A.Alloc(at3, 300, 140)!, s2 = A.Alloc(at3, 300, 140)!;
    check('atlas: labels of one height share a shelf side by side', s1.y === s2.y && s2.x === s1.x + 304);
    A.Free(at3, s1);
    const s3 = A.Alloc(at3, 290, 140)!;
    check('atlas: a freed span is used again', s3.x === s1.x && s3.y === s1.y);
}

/* ---- the label atlas and the label pass with PixiJS ----
 * The atlas, its banks and the labels' own textures live on PixiJS's raw context (P.gl, here a
 * stub): the banks are PixiJS texture array sources (_lmPixiTexArray), an own texture a PixiJS
 * source (_lmPixiTextOwnPut), and the queued labels a run of the label arena (_lmPixiTextSeg),
 * drawn here as _lmPxRunDraw draws it. */
interface PxTextDraw { own: boolean; n: number; data: Float32Array; res: Record<string, unknown> }
/* a renderer whose labels PixiJS draws (_lmPixiTextBuild), with the text raster context textCtx */
function pixiText(tg: StubGL, log: string[], textCtx: Record<string, unknown>): { T: RendererObj; P: PxState } {
    const { R: T, P } = pixiRenderer(tg, log);
    T._textCanvas = { width: 0, height: 0 };
    T._textCtx = textCtx;
    T._lmPixiTextBuild(P);
    log.length = 0;
    return { T, P };
}
/* the label draws of the pass in their order, each run as _lmPxRunDraw draws it: its instances as
 * the arena buffer holds them on the GPU, its samplers */
function pxTextDraws(P: PxState): PxTextDraw[] {
    return P.textPool!.children.map((rc) => {
        const got: { sh?: PxShader; buf?: PxBuffer; n: number; off: number } = { n: 0, off: 0 };
        rc.render({
            gl: { FLOAT: 0x1406, vertexAttribPointer(_l: number, _s: number, _t: number, _n: boolean, _st: number, o: number) { got.off = o; } },
            shader: { bind(sh: PxShader) { got.sh = sh; } },
            geometry: { bind() { }, draw(_t: string, count: number, _s: number, inst?: number) { got.n = inst === undefined ? count : inst; } },
            state: { set() { } }, buffer: { bind(b: PxBuffer) { got.buf = b; } }
        });
        const base = got.off / 44;
        return { own: got.sh!.glProgram === P.textOwnProg, n: got.n, data: (got.buf!.drawn() as Float32Array).slice(base * 11, (base + got.n) * 11), res: got.sh!.resources };
    });
}
/* the batch of drawPixiTextPass around the labels fill queues, from an empty label pool */
function pxTextPass(T: RendererObj, P: PxState, fill: () => void): PxTextDraw[] {
    P.textN = 0;
    P.textOwnN = 0;
    P.textPool!.children.length = 0;
    T._lmTextBatchN = 0;
    T._lmTextBatchOn = true;
    try {
        fill();
        T._lmTextFlush();
    } finally { T._lmTextBatchOn = false; }
    return pxTextDraws(P);
}
/* a label of world height h, as drawWebGLTextQuad gives it to the shared quad writer */
const labelQuad = (T: RendererObj, e: TextEntry, x: number, y: number, oy: number, h: number, z: number): void => {
    T._lmTextQuadAt(e, x, y, h * e.w / e.h / 2, h / 2, oy, z, -1);
};

/* ---- label atlas in the renderer ---- */
{
    const tg = stubGL();
    let texN = 0;
    const log: string[] = [];
    Object.assign(tg, {
        TEXTURE_2D: 0xde1, TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE_2D_ARRAY: 0x8c1a, RGBA: 0x1908, RGBA8: 0x8058, UNSIGNED_BYTE: 0x1401, NO_ERROR: 0, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff,
        READ_FRAMEBUFFER: 0x8ca8, READ_FRAMEBUFFER_BINDING: 0x8caa, COLOR_ATTACHMENT0: 0x8ce0, TRIANGLE_STRIP: 5, LESS: 0x201,
        TEXTURE_MIN_FILTER: 1, TEXTURE_MAG_FILTER: 2, TEXTURE_WRAP_S: 3, TEXTURE_WRAP_T: 4, LINEAR: 5, CLAMP_TO_EDGE: 6,
        getError() { return 0; }, getParameter(p: number) { return p === this.MAX_ARRAY_TEXTURE_LAYERS ? 2048 : null; }, isContextLost() { return false; },
        createTexture() { return { id: 'g' + (++texN) }; }, deleteTexture(t: StubTex | null) { log.push('del ' + (t && t.id)); },
        texStorage3D(_t: unknown, _l: number, _f: number, _w: number, _h: number, d: number) { log.push('storage ' + d); }, texParameteri() { }, texSubImage3D(_t: unknown, _l: number, _x: number, _y: number, z: number) { log.push('sub3d ' + z); },
        texImage2D() { log.push('img'); }, texSubImage2D() { log.push('sub'); }, pixelStorei() { },
        createFramebuffer() { return {}; }, bindFramebuffer() { }, deleteFramebuffer() { }, framebufferTextureLayer() { }, framebufferTexture2D() { },
        copyTexSubImage3D(_t: unknown, _l: number, _x: number, _y: number, z: number) { log.push('copy ' + z); }, copyTexSubImage2D() { log.push('copy2d'); },
        vertexAttribDivisor() { }, uniform1f() { }, uniform1i() { }
    });
    const textCtx = { font: '', measureText: (t: string) => ({ width: t.length * 50 }), setTransform() { }, clearRect() { }, scale() { }, strokeText() { }, fillText() { } };
    const { T, P } = pixiText(tg, log, textCtx);
    check('PixiJS label meshes made on the stand-ins (atlas and own-texture programs, the label pool)', !!(P.text && P.textOwnProg && P.textPool && T.glTextAtlasBanks === 8));
    Object.assign(T, {
        glTextCache: new Map(), glTextCacheMaxSize: 500, _lmTextBytes: 0, _lmMassTex: null, _lmMassBytes: 0, _lmTextFrame: 0, _lmTextIdleTimer: 1,
        _textCanvas: { width: 0, height: 0 }, scale: 1, camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080,
        _textCtx: textCtx,
        getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y })
    });
    const Fn = 'bold 100px Ubuntu';
    T._lmTextFrameBegin();
    const e1 = T.getOrCreateTextTexture('nick', Fn, '#fff', '#000', 10);
    check('nick texture goes into the atlas (no texture of its own, 2D upload + GPU copy), bytes counted as before', !!e1.slot && !e1.tex && T._lmTextBytes === e1.w * e1.h * 4 && log.join() === 'storage 1,img,copy 0');
    const cell = {};
    const m1 = T._lmMassTexture(cell, '1234', Fn, '#fff', '#000', 10), slot1 = m1.slot!;
    log.length = 0;
    T._lmMassTexture(cell, '1235', Fn, '#fff', '#000', 10);
    check('mass value of the same width: drawn again in its own slot', m1.slot === slot1 && log.join() === 'img,copy 0');
    T._lmMassTexture(cell, '123456789', Fn, '#fff', '#000', 10);
    check('mass value wider than its slot: a new slot, the old one freed', m1.slot !== slot1 && slot1.freed === true);
    T._lmTextAtlas!.alloc.maxPages = T._lmTextAtlas!.alloc.pages.length;
    let big: TextEntry | null = null;
    for (let i = 0; i < 40 && !(big && big.tex); i++) big = T.getOrCreateTextTexture('x'.repeat(40) + i, 'bold 360px Ubuntu', '#fff', '#000', 10);
    check('atlas full: the label keeps its own texture', !!(big && big.tex && !big.slot));
    const draws = pxTextPass(T, P, () => {
        labelQuad(T, e1, 0, 0, 0, 30, 0.5);
        labelQuad(T, m1, 0, 0, 10, 20, 0.5);
        labelQuad(T, big!, 5, 5, 0, 30, 0.4);
        labelQuad(T, e1, 9, 9, 0, 30, 0.3);
    });
    check('labels keep their order: queued atlas labels are drawn before a label with its own texture', draws.map((x) => (x.own ? 'one' : 'inst ' + x.n)).join() === 'inst 2,one,inst 1' &&
        draws[1].data[0] === 5 && draws[1].data[5] === Math.fround(0.4));
    const d = draws[2].data;
    check('instance data drawn: world position, half size, offset, depth, texel rectangle and page', d[0] === 9 && d[5] === Math.fround(0.3) && d[6] === e1.slot!.x && d[8] === e1.w && d[9] === e1.h && d[10] === e1.slot!.page);
    T._lmTextPassAt = -1e9;
    for (let k = 0; k < 20 && (T.glTextCache.size || (T._lmMassTex && T._lmMassTex.size)); k++) T._lmTextIdle();
    check('idle: every label freed and the atlas texture deleted', !T.glTextCache.size && !T._lmMassTex!.size && T._lmTextAtlas === null && T._lmTextBytes === 0 && T._lmMassBytes === 0);

    const T2 = pixiText(tg, log, textCtx).T;
    Object.assign(T2, {
        glTextCache: new Map(), glTextCacheMaxSize: 100000, _lmTextBytes: 0, _lmMassTex: null, _lmMassBytes: 0, _lmTextFrame: 0, _lmTextIdleTimer: 1,
        _lmTextBudget: 1 << 30, _textCanvas: { width: 0, height: 0 }, scale: 1, camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080,
        _textCtx: textCtx, getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y })
    });
    const nick = (i: number) => T2.getOrCreateTextTexture('n' + String(i).padStart(3, '0'), Fn, '#fff', '#000', 10);
    T2._lmTextFrameBegin();
    nick(0);
    T2._lmTextAtlas!.alloc.maxPages = 2;
    const made: TextEntry[] = [];
    let fallback: { i: number; e: TextEntry } | null = null;
    for (let i = 0; i < 400 && !fallback; i++) { const e = nick(i); if (e.tex) fallback = { i, e }; else made.push(e); }
    check('full atlas of labels drawn this frame: nothing is evicted, the new label keeps its own texture', !!fallback && made.length > 50 && made.every((e) => e.slot && !e.slot.freed) && T2.glTextCache.size === made.length + 1);
    T2._lmTextFrameBegin();
    for (let i = 10; i < 20; i++) nick(i);
    T2._lmTextFrameBegin();
    for (let i = 0; i < 10; i++) nick(i);
    const before = T2.glTextCache.size;
    log.length = 0;
    const fresh = T2.getOrCreateTextTexture('zzzz', Fn, '#fff', '#000', 10);
    const sumBytes = (): number => { let b = 0; T2.glTextCache.forEach((e) => (b += e.bytes)); return b; };
    check('full atlas: a new label takes the slot of the least recently drawn one (not drawn this or last frame)', !!fresh.slot && !fresh.tex && !T2.glTextCache.has('n020|' + Fn + '|#fff|#000|10') &&
        T2.glTextCache.size === before && T2._lmTextBytes === sumBytes());
    let keptRecent = true;
    for (let i = 0; i < 20; i++) { const e = T2.glTextCache.get('n' + String(i).padStart(3, '0') + '|' + Fn + '|#fff|#000|10'); if (!e || !e.slot || e.slot.freed) keptRecent = false; }
    check('full atlas: labels drawn this or last frame keep their slots', keptRecent);
    log.length = 0;
    nick(fallback!.i);
    check('label with its own texture and no free slot: stays as it is', !!fallback!.e.tex && !fallback!.e.slot && log.indexOf('copy 0') < 0 && log.indexOf('copy 1') < 0);
    const gone = T2.glTextCache.get('n021|' + Fn + '|#fff|#000|10')!;
    T2._lmTextRelease(gone);
    T2._lmTextBytes -= gone.bytes;
    T2.glTextCache.delete('n021|' + Fn + '|#fff|#000|10');
    log.length = 0;
    const back = nick(fallback!.i);
    check('a slot freed: the label with its own texture is copied into the atlas on the GPU and its texture deleted', back === fallback!.e && !!back.slot && !back.tex &&
        log.some((l) => /^copy /.test(l)) && log.some((l) => /^del /.test(l)) && !log.some((l) => l === 'img'));
    T2._lmMassTex = new Map();
    T2._lmTextFrameBegin();
    for (let i = 0; i < 20; i++) nick(i);
    const t2Cells: Array<{ id: number }> = [];
    let massSlots = 0;
    for (let i = 0; i < 40; i++) { const c = { id: i }; t2Cells.push(c); const m = T2._lmMassTexture(c, String(1000 + i), Fn, '#fff', '#000', 10); if (m && m.slot) massSlots++; }
    T2._lmTextFrameBegin();
    T2._lmTextFrameBegin();
    T2.glTextCache.forEach((e) => (e.frame = T2._lmTextFrame));
    const massBefore = T2._lmMassTex.size;
    let fresh2 = 0;
    for (let i = 0; i < 6; i++) { const e = T2.getOrCreateTextTexture('m' + i, Fn, '#fff', '#000', 10); if (e.slot) fresh2++; }
    let massBytes = 0;
    T2._lmMassTex.forEach((e) => (massBytes += e.bytes));
    check('full atlas: mass texts of cells not drawn lately give their slots (' + massSlots + ' mass slots, ' + fresh2 + '/6 new labels in the atlas, pool ' + massBefore + ' -> ' + T2._lmMassTex.size + ')',
        massSlots === 40 && fresh2 === 6 && T2._lmMassTex.size < massBefore && T2._lmMassTex.size >= massBefore - 6 && T2._lmMassBytes === massBytes && T2._lmTextBytes === sumBytes());
}

/* ---- label atlas banks ---- */
{
    const tg = stubGL();
    let texN = 0, unit = 0;
    const log: string[] = [], bound: Record<number, StubTex> = {};
    Object.assign(tg, {
        TEXTURE_2D: 0xde1, TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE_2D_ARRAY: 0x8c1a, RGBA: 0x1908, RGBA8: 0x8058, UNSIGNED_BYTE: 0x1401, NO_ERROR: 0, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff,
        READ_FRAMEBUFFER: 0x8ca8, READ_FRAMEBUFFER_BINDING: 0x8caa, COLOR_ATTACHMENT0: 0x8ce0, TRIANGLE_STRIP: 5, LESS: 0x201,
        TEXTURE_MIN_FILTER: 1, TEXTURE_MAG_FILTER: 2, TEXTURE_WRAP_S: 3, TEXTURE_WRAP_T: 4, LINEAR: 5, CLAMP_TO_EDGE: 6,
        getError() { return 0; }, getParameter(p: number) { return p === this.MAX_ARRAY_TEXTURE_LAYERS ? 2048 : null; }, isContextLost() { return false; },
        createTexture() { return { id: 'g' + (++texN) }; }, deleteTexture(t: StubTex | null) { log.push('del ' + (t && t.id)); },
        activeTexture(u: number) { unit = u - this.TEXTURE0; }, bindTexture(t: number, x: StubTex) { if (t === this.TEXTURE_2D_ARRAY) bound[unit] = x; },
        texStorage3D(_t: unknown, _l: number, _f: number, _w: number, _h: number, d: number) { log.push('storage ' + d); }, texParameteri() { }, texSubImage3D(_t: unknown, _l: number, _x: number, _y: number, z: number) { log.push('sub3d ' + z); },
        texImage2D() { }, texSubImage2D() { },
        createFramebuffer() { return {}; }, bindFramebuffer() { }, deleteFramebuffer() { }, framebufferTextureLayer(_t: unknown, _at: unknown, _tex: unknown, _lv: unknown, l: number) { log.push('fblayer ' + l); }, framebufferTexture2D() { },
        copyTexSubImage3D(_t: unknown, _l: number, _x: number, _y: number, z: number) { log.push('copy ' + bound[1].id + ':' + z); },
        vertexAttribDivisor() { }, uniform1f() { }, uniform1i() { }, pixelStorei() { }
    });
    const textCtx = { font: '', measureText: (t: string) => ({ width: t.length * 50 }), setTransform() { }, clearRect() { }, scale() { }, strokeText() { }, fillText() { } };
    const { T, P } = pixiText(tg, log, textCtx);
    let clock = 1e6, sys = 1e12;
    const realNow = Date.now, realPerf = performance.now;
    Date.now = () => sys;
    performance.now = () => clock;
    try {
        Object.assign(T, {
            glTextCache: new Map(), glTextCacheMaxSize: 100000, _lmTextBytes: 0, _lmMassTex: null, _lmMassBytes: 0, _lmTextFrame: 0, _lmTextIdleTimer: 1,
            _lmTextBudget: 1 << 30, _textCanvas: { width: 0, height: 0 }, scale: 1, camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080,
            _textCtx: textCtx, getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y })
        });
        const F3 = 'bold 360px Ubuntu', txt = (i: number) => 'x'.repeat(39) + String.fromCharCode(65 + i), key = (i: number) => txt(i) + '|' + F3 + '|#fff|#000|10';
        const big = (i: number) => T.getOrCreateTextTexture(txt(i), F3, '#fff', '#000', 10);
        T._lmTextFrameBegin();
        const a = T._lmTextAtlasGet();
        check('atlas banks: no more pages than 8 banks hold (28 with the step sizes), when the budget allows more', a.alloc.maxPages === 28 && T.glTextAtlasBanks === 8);
        const es: TextEntry[] = [];
        for (let i = 0; i < 18; i++) es.push(big(i));
        const pages = es.map((e) => e.slot && e.slot.page);
        check('atlas banks: 18 labels on pages 0..8, two to a page (' + pages.join(',') + ')', pages.join() === '0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8');
        check('atlas banks: growing makes banks of the step sizes (1, 1, 2, 4, 8 pages: 16), the pages in use are never copied (one copy per label, no page read)',
            log.filter((l) => /^storage/.test(l)).join() === 'storage 1,storage 1,storage 2,storage 4,storage 8' && a.layers === 16 && a.banks.length === 5 &&
            log.filter((l) => /^copy/.test(l)).length === 18 && !log.some((l) => /^fblayer|^del/.test(l)));
        const e10 = es[10];
        check('atlas banks: a label goes into the layer of its bank (page 5 = bank 3 layer 1), a_layer = bank * 4096 + layer',
            a.code[5] === 3 * 4096 + 1 && a.banks[3].start === 4 && log.indexOf('copy ' + a.banks[3].tex.id + ':1') >= 0 && T._lmTextAtlasBankOf(a, 5) === a.banks[3]);
        const drawn = pxTextPass(T, P, () => { labelQuad(T, e10, 0, 0, 0, 30, 0.5); labelQuad(T, es[0], 0, 0, 0, 30, 0.5); });
        check('atlas banks: instance layer codes, and every atlas sampler of the label draw holds the source of its bank (bank 0 where there is no bank)',
            drawn.length === 1 && drawn[0].n === 2 && drawn[0].data[10] === 3 * 4096 + 1 && drawn[0].data[21] === 0 &&
            [0, 1, 2, 3, 4, 5, 6, 7].every((b) => drawn[0].res['u_atlas' + b] === (a.banks[b] || a.banks[0]).src));
        const release = (i: number) => { const e = T.glTextCache.get(key(i))!; T._lmTextRelease(e); T._lmTextBytes -= e.bytes; T.glTextCache.delete(key(i)); };
        for (let i = 4; i < 18; i++) release(i);
        const lastTex = a.banks[4].tex.id;
        log.length = 0;
        const toCheck = () => { do T._lmTextFrameBegin(); while (T._lmTextFrame % 60); };
        toCheck();
        clock += 5000;
        sys -= 3600e3;
        toCheck();
        check('atlas banks: banks without labels are kept for 10 s (no make-and-delete while the scene keeps changing)', a.banks.length === 5 && !log.some((l) => /^del/.test(l)));
        clock += 5000;
        toCheck();
        check('atlas banks: after 10 s the last empty bank is given back (also with the system clock set back), nothing copied', a.banks.length === 4 && a.layers === 8 && log.join() === 'del ' + lastTex && a.code.length === 8 && a.alloc.pages.length <= 8);
        toCheck();
        check('atlas banks: one bank per check; the next empty one follows', a.banks.length === 3 && a.layers === 4 && a.alloc.pages.length <= 4);
        const back = big(20);
        clock += 20000;
        toCheck(); toCheck();
        check('atlas banks: a bank holding a label again stays (page ' + (back.slot && back.slot.page) + ')', a.banks.length === 3 && !!back.slot && back.slot.page === 2);
        log.length = 0;
        for (let i = 21; i < 34; i++) big(i);
        check('atlas banks: growing again only adds banks (no page copied)', a.banks.length === 5 && log.filter((l) => /^storage/.test(l)).join() === 'storage 4,storage 8' && !log.some((l) => /^fblayer|^del/.test(l)));
        for (let i = 0; i < 4; i++) release(i);
        for (let i = 20; i < 34; i++) release(i);
        for (let k = 0; k < 8; k++) { clock += 11000; toCheck(); }
        check('atlas banks: with no label left, every bank but bank 0 (one page) is given back', a.banks.length === 1 && a.layers === 1);
        T.getOrCreateTextTexture('last', F3, '#fff', '#000', 10);
        log.length = 0;
        T._lmTextPassAt = 0;
        const finalBankId = a.banks[0].tex.id;
        for (let k = 0; k < 20 && T.glTextCache.size; k++) T._lmTextIdle();
        check('atlas banks: the text pass stops: the atlas and its banks are deleted', T._lmTextAtlas === null && a.banks.length === 0 && log.indexOf('del ' + finalBankId!) >= 0);
    } finally { Date.now = realNow; performance.now = realPerf; }
}

/* ---- label atlas banks OOM ---- */
{
    const tg = stubGL();
    let texN = 0, syncN = 0, getErrors = 0;
    const errs: number[] = [], signalled = new Set<string>(), log: string[] = [];
    Object.assign(tg, {
        TEXTURE_2D: 0xde1, TEXTURE1: 0x84c1, RGBA: 0x1908, RGBA8: 0x8058, UNSIGNED_BYTE: 0x1401, NO_ERROR: 0, OUT_OF_MEMORY: 0x505, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff,
        READ_FRAMEBUFFER: 0x8ca8, READ_FRAMEBUFFER_BINDING: 0x8caa, COLOR_ATTACHMENT0: 0x8ce0, TRIANGLE_STRIP: 5, LESS: 0x201,
        TEXTURE_MIN_FILTER: 1, TEXTURE_MAG_FILTER: 2, TEXTURE_WRAP_S: 3, TEXTURE_WRAP_T: 4, LINEAR: 5, CLAMP_TO_EDGE: 6,
        SYNC_GPU_COMMANDS_COMPLETE: 0x9117, SYNC_STATUS: 0x9114, SIGNALED: 0x9119, UNSIGNALED: 0x9118,
        getError() { getErrors++; return errs.length ? errs.shift()! : 0; },
        getParameter(p: number) { if (p === this.READ_FRAMEBUFFER_BINDING) log.push('getParameter'); return p === this.MAX_ARRAY_TEXTURE_LAYERS ? 2048 : null; }, isContextLost() { return false; },
        fenceSync() { const s = { id: 's' + (++syncN) }; log.push('fence ' + s.id); return s; }, getSyncParameter(s: StubSync) { return signalled.has(s.id) ? this.SIGNALED : this.UNSIGNALED; }, deleteSync(s: StubSync) { log.push('delsync ' + s.id); },
        createTexture() { return { id: 'g' + (++texN) }; }, deleteTexture(t: StubTex | null) { log.push('del ' + (t && t.id)); },
        activeTexture() { }, bindTexture() { },
        texStorage3D(_t: unknown, _l: number, _f: number, _w: number, _h: number, d: number) { log.push('storage ' + d); }, texParameteri() { }, texSubImage3D() { },
        texImage2D() { }, texSubImage2D() { },
        createFramebuffer() { return {}; }, bindFramebuffer(_t: unknown, fb: unknown) { log.push('bindfb ' + (fb ? 'up' : 'null')); }, deleteFramebuffer() { }, framebufferTextureLayer() { }, framebufferTexture2D() { },
        copyTexSubImage3D() { }, copyTexSubImage2D() { }, pixelStorei() { }, vertexAttribDivisor() { }, uniform1f() { }, uniform1i() { }
    });
    const textCtx = { font: '', measureText: (t: string) => ({ width: t.length * 50 }), setTransform() { }, clearRect() { }, scale() { }, strokeText() { }, fillText() { } };
    const { T } = pixiText(tg, log, textCtx);
    const realWarn = console.warn;
    console.warn = () => { };
    try {
        Object.assign(T, {
            glTextCache: new Map(), glTextCacheMaxSize: 100000, _lmTextBytes: 0, _lmMassTex: null, _lmMassBytes: 0, _lmTextFrame: 0, _lmTextIdleTimer: 1,
            _lmTextBudget: 1 << 30, _textCanvas: { width: 0, height: 0 }, scale: 1, camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080,
            _textCtx: textCtx, getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y })
        });
        const F3 = 'bold 360px Ubuntu', txt = (i: number) => 'x'.repeat(39) + String.fromCharCode(65 + i);
        const big = (i: number) => T.getOrCreateTextTexture(txt(i), F3, '#fff', '#000', 10);
        T._lmTextFrameBegin();
        const a = T._lmTextAtlasGet();
        const es: TextEntry[] = [];
        for (let i = 0; i < 8; i++) es.push(big(i));
        check('atlas check: banks made without asking getError or the read framebuffer, one fence each; the copies leave no read framebuffer bound',
            getErrors === 0 && a.banks.length === 3 && log.filter((l) => /^fence/.test(l)).length === 3 && !log.includes('getParameter') && log.filter((l) => /^bindfb/.test(l)).slice(-1)[0] === 'bindfb null');
        T._lmTextFrameBegin(); T._lmTextFrameBegin();
        check('atlas check: nothing asked while the GPU has not got there', getErrors === 0 && a.unsure === true);
        signalled.add(a.banks[0].sync!.id); signalled.add(a.banks[1].sync!.id);
        T._lmTextFrameBegin();
        check('atlas check: one getError per bank once made, its fence deleted', getErrors === 2 && a.banks[0].sync === null && a.banks[1].sync === null && a.unsure === true);
        const bytesBefore = T._lmTextBytes, lost = es.filter((e) => e.slot!.page >= 2);
        signalled.add(a.banks[2].sync!.id);
        errs.push(0x505);
        T._lmTextFrameBegin();
        const sum = (): number => { let b = 0; T.glTextCache.forEach((e) => { b += e.bytes; }); return b; };
        check('atlas check: out of memory: the bank goes, with its labels (' + lost.length + '), the atlas keeps 2 pages, bytes right',
            a.banks.length === 2 && a.layers === 2 && a.alloc.maxPages === 2 && lost.length === 4 && T.glTextCache.size === 4 && lost.every((e) => !e.slot) &&
            T._lmTextBytes === bytesBefore - lost.reduce((s, e) => s + e.bytes, 0) && T._lmTextBytes === sum() && a.unsure === false && !T._lmTextAtlasOff);
        const again = big(5);
        check('atlas check: a label of the lost bank made again: no new bank, in the pages left (a slot of a label not drawn lately) or its own texture', a.banks.length === 2 && (again.slot ? again.slot.page < 2 : !!again.tex));
        getErrors = 0;
        for (let k = 0; k < 5; k++) T._lmTextFrameBegin();
        check('atlas check: nothing asked once every bank is known', getErrors === 0);
    } finally { console.warn = realWarn; }
}

/* ---- full atlas, bounded reclaim search ---- */
{
    const tg = stubGL();
    Object.assign(tg, {
        TEXTURE_2D: 0xde1, TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE_2D_ARRAY: 0x8c1a, RGBA: 0x1908, RGBA8: 0x8058, UNSIGNED_BYTE: 0x1401, NO_ERROR: 0, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff,
        READ_FRAMEBUFFER: 0x8ca8, READ_FRAMEBUFFER_BINDING: 0x8caa, COLOR_ATTACHMENT0: 0x8ce0, TRIANGLE_STRIP: 5, LESS: 0x201,
        TEXTURE_MIN_FILTER: 1, TEXTURE_MAG_FILTER: 2, TEXTURE_WRAP_S: 3, TEXTURE_WRAP_T: 4, LINEAR: 5, CLAMP_TO_EDGE: 6,
        getError() { return 0; }, getParameter(p: number) { return p === this.MAX_ARRAY_TEXTURE_LAYERS ? 2048 : null; }, isContextLost() { return false; },
        createTexture() { return {}; }, deleteTexture() { }, texStorage3D() { }, texParameteri() { }, texSubImage3D() { }, texImage2D() { }, texSubImage2D() { },
        createFramebuffer() { return {}; }, bindFramebuffer() { }, deleteFramebuffer() { }, framebufferTextureLayer() { }, framebufferTexture2D() { }, copyTexSubImage3D() { },
        copyTexSubImage2D() { }, pixelStorei() { }, vertexAttribDivisor() { }, uniform1f() { }, uniform1i() { }
    });
    const textCtx = { font: '', measureText: (t: string) => ({ width: t.length * 9 }), setTransform() { }, clearRect() { }, scale() { }, strokeText() { }, fillText() { } };
    const { T } = pixiText(tg, [], textCtx);
    Object.assign(T, {
        glTextCache: new Map(), glTextCacheMaxSize: 1e9, _lmTextBytes: 0, _lmMassTex: null, _lmMassBytes: 0, _lmTextFrame: 0, _lmTextIdleTimer: 1,
        _lmTextBudget: 1 << 30, _textCanvas: { width: 0, height: 0 }, _textCtx: textCtx
    });
    const Fm = '700 20px Ubuntu';
    T._lmTextFrameBegin();
    const mCells: Array<{ id: number }> = [];
    for (let i = 0; i < 3000; i++) { const c = { id: i }; mCells.push(c); T._lmMassTexture(c, String(1000 + i), Fm, '#fff', '#000', 2); }
    const a = T._lmTextAtlas!;
    a.alloc.maxPages = a.alloc.pages.length;
    let k = 0, own: TextEntry | null = null;
    const name4 = (c: string, i: number) => c + i.toString(36).padStart(3, '0');
    for (; k < 40000 && !own; k++) { const e = T.getOrCreateTextTexture(name4('n', k), Fm, '#fff', '#000', 2); if (e && e.tex) own = e; }
    let scanned = 0;
    const counting = (m: { entries: () => Iterator<unknown> }): void => {
        const en = m.entries;
        m.entries = function () { const it = en.call(m); return { next() { scanned++; return it.next(); } }; };
    };
    counting(T.glTextCache);
    counting(T._lmMassTex!);
    const drawnAll = () => { T._lmMassTex!.forEach((e) => (e.frame = T._lmTextFrame)); T.glTextCache.forEach((e) => (e.frame = T._lmTextFrame)); };
    let maxScan = 0, ownAll = true;
    for (let f = 0; f < 30; f++) {
        T._lmTextFrameBegin();
        drawnAll();
        scanned = 0;
        for (let j = 0; j < 3; j++) { const e = T.getOrCreateTextTexture(name4('q', f * 3 + j), Fm, '#fff', '#000', 2); if (!e || !e.tex) ownAll = false; }
        maxScan = Math.max(maxScan, scanned);
    }
    check('full atlas of labels on screen (3000 mass texts): new labels keep their own textures, the search looks at ' + maxScan + ' entries a frame at most (was the whole pool)',
        !!own && ownAll && maxScan > 0 && maxScan <= 256 && T._lmMassTex!.size === 3000);
    const stale = mCells[2500];
    let got: TextEntry | null = null, reclaimFrames = 0;
    for (; reclaimFrames < 40 && !got; reclaimFrames++) {
        T._lmTextFrameBegin();
        drawnAll();
        T._lmMassTex!.get(stale)!.frame = 0;
        const e = T.getOrCreateTextTexture(name4('r', reclaimFrames), Fm, '#fff', '#000', 2);
        if (e && e.slot) got = e;
    }
    let mb = 0, tb = 0;
    T._lmMassTex!.forEach((e) => (mb += e.bytes));
    T.glTextCache.forEach((e) => (tb += e.bytes));
    check('full atlas: a label not drawn lately anywhere in the pool still gives its slot (after ' + reclaimFrames + ' frames), the pool and byte counts stay right',
        !!got && reclaimFrames <= 30 && !T._lmMassTex!.has(stale) && T._lmMassTex!.size === 2999 && mb === T._lmMassBytes && tb === T._lmTextBytes);
}

/* ---- helper rings with PixiJS ----
 * _lmGridRingsBatch hands the rings to drawPixiRings while PixiJS draws: the shared instance writer
 * (_lmRingsPack) fills the ring data, a ring segment (_lmPixiRingSeg, a stand-in here) takes it. */
interface PxRingSeg {
    cap: number;
    data: Float32Array;
    buf: PxBuffer;
    geom: { instanceCount: number };
    u: { uniforms: { u_viewCenter: number[]; u_viewScale: number[] }; update(): void };
    meshes: Array<{ visible: boolean }>;
}
interface PxRings { rings: boolean; ringData: Float32Array; ringSegs: PxRingSeg[]; ringN: number; ringPx: number; canvas: { width: number; height: number } }
const pixiRings = (): PxRings => ({ rings: true, ringData: new Float32Array(5000 * 8), ringSegs: [], ringN: 0, ringPx: 0, canvas: { width: 1920, height: 1080 } });
const ringSeg = (): PxRingSeg => ({
    cap: 0, data: new Float32Array(0), buf: new PxBuffer({ data: new Float32Array(0) }), geom: { instanceCount: 0 },
    u: { uniforms: { u_viewCenter: [0, 0], u_viewScale: [0, 0] }, update() { } }, meshes: [{ visible: false }, { visible: false }]
});
/* the last ring batch PixiJS drew: its instances (8 floats a ring) as its buffer holds them on the GPU, its view, the dashed mesh */
const ringDrawn = (P: PxRings): { n: number; inst: Float32Array; center: number[]; scale: number[]; dashed: boolean } | null => {
    const S = P.ringSegs[P.ringN - 1];
    if (!S) return null;
    const n = S.geom.instanceCount;
    return { n, inst: (S.buf.drawn() as Float32Array).slice(0, n * 8), center: S.u.uniforms.u_viewCenter.slice(), scale: S.u.uniforms.u_viewScale.slice(), dashed: S.meshes[1].visible };
};
/* the methods of the ring batch with PixiJS on (the dispatch, the PixiJS mesh writer, the shared instance writer) */
const pixiRingMethods = ['drawWebGLRingsBatch', 'drawWebGLDashedRingsBatch', '_lmGridRingsBatch', 'drawPixiRings', '_lmRingsPack', '_lmGridGlView', '_lmThreatAlpha', '_lmOverlayAlpha', '_lmOverlayPositive', '_drawCanvasRingsFallback'];

/* ---- QA-01 differential (DUP-07) with PixiJS: the ring instances PixiJS draws = what the separate solid / dashed methods uploaded before ---- */
{
    const base = (new Function('return {' + pixiRingMethods.filter((n) => src.indexOf('        ' + n + '(') >= 0).map((n) => diff.method(src, n)).join(',\n') + '};') as () => Record<string, unknown>)();
    const fx = diff.fixture<{ scenes: Array<{ name: string; result: { ret: unknown; log: unknown[][] } }> }>('diff-ringbatch.json');
    const scenes = diff.ringScenes();
    /* the fixture's upload: up to 64 floats as they are, more as their count and the sha1 of their bytes */
    const asUpload = (f: Float32Array): unknown => (f.length > 64 ? { n: f.length, sha1: crypto.createHash('sha1').update(Buffer.from(f.buffer, f.byteOffset, f.byteLength)).digest('hex') } : Array.from(f));
    const bad: string[] = [];
    let compared = 0;
    /* one ring pool for all scenes, twice through: each scene a frame (its segment used again, the
     * meshes hidden at the frame start), so later scenes upload into a segment made before */
    const P = pixiRings();
    for (const pass of [1, 2]) fx.scenes.forEach((f, i) => {
        const sc = scenes[i];
        if (!sc || sc.name !== f.name) { bad.push(f.name + ' (scene changed)'); return; }
        /* gridGl not ready: its own Canvas2D fallback, no PixiJS case */
        if (sc.ready === false) return;
        P.ringN = 0;
        P.ringSegs.forEach((S) => S.meshes.forEach((m) => { m.visible = false; }));
        const r = diff.runRingScene(Object.assign({}, base, { _lmPixi: P, _lmPixiActive() { return true; }, _lmPixiRingSeg: ringSeg }) as unknown as Parameters<typeof diff.runRingScene>[0], sc);
        const log = f.result.log, up = log.find((c) => c[0] === 'bufferSubData'), draw = log.find((c) => c[0] === 'drawArraysInstanced'), un = log.filter((c) => c[0] === 'uniform2f');
        const got = ringDrawn(P);
        const want = { ret: f.result.ret, n: draw ? draw[4] : 0, inst: up ? up[3] : null, center: un[0] ? un[0].slice(2) : null, scale: un[1] ? un[1].slice(2) : null, dashed: !!(draw && sc.dashed) };
        const have = { ret: r.ret, n: got ? got.n : 0, inst: got ? asUpload(got.inst) : null, center: got ? got.center : null, scale: got ? got.scale : null, dashed: !!(got && got.dashed) };
        if (r.log.length || !util.isDeepStrictEqual(want, have)) bad.push(f.name + (pass > 1 ? ' (again)' : ''));
        compared++;
    });
    check('differential: the ring instances and view PixiJS draws = what the separate solid / dashed methods uploaded before DUP-07 (' + compared / 2 + ' scenes twice: styles, culling, invalid input, 5000 cap)' +
        (bad.length ? ' [' + bad.join('; ') + ']' : ''), bad.length === 0 && compared === 2 * (fx.scenes.length - 2));
}

/* ---- Idea 05: opponent rings urgency (the PixiJS ring instances, the Canvas2D fallback) ---- */
{
    const proto = (new Function('return {' + pixiRingMethods.filter((n) => src.indexOf('        ' + n + '(') >= 0).map((n) => diff.method(src, n)).join(',\n') + '};') as () => {
        drawWebGLRingsBatch: (...args: unknown[]) => unknown;
        [key: string]: unknown;
    })();
    type RingDrawn = ReturnType<typeof ringDrawn>;
    /* pixi: PixiJS draws the rings (drawPixiRings); otherwise no ring renderer, the Canvas2D fallback */
    const run = (players: Array<Record<string, unknown>>, alpha: number, urgent: boolean, pixi: boolean): { log: unknown[][]; drawn: RingDrawn } => {
        const log: unknown[][] = [];
        const ctx = new Proxy({} as Record<string, unknown>, {
            get(_t, k) {
                if (typeof k !== 'string') return undefined;
                return (...a: unknown[]) => { log.push((['2d', k] as unknown[]).concat(a)); };
            },
            set(_t, k, v) { log.push(['2d', String(k) + '=', v]); return true; }
        });
        const P = pixi ? pixiRings() : null;
        const own: Record<string, unknown> = {
            ctx, _lmPixi: P, _lmPixiActive() { return true; }, _lmPixiRingSeg: ringSeg,
            _elMapPointA: {}, scale: 0.5, canvasWidth: 1920, canvasHeight: 1080, camX: 1000, camY: 2000,
            parseWebGLOverlayColor() { return [1, 0, 0, 1]; }, ensureGridHelperRings() { return false; },
            getLegendWorldAttachedRenderPoint(x: number, y: number, out: { x: number; y: number }) { out.x = x; out.y = y; return out; }
        };
        const self = new Proxy(own, {
            get(t, k) { return typeof k === 'string' && k in t ? t[k] : typeof k === 'string' && k in proto ? proto[k] : undefined; },
            set(t, k, v) { if (typeof k === 'string') t[k] = v; return true; }
        });
        proto.drawWebGLRingsBatch.call(self, players, 0, '#ff0000', alpha, 1, 14, urgent);
        return { log, drawn: P ? ringDrawn(P) : null };
    };
    /* each ring PixiJS draws: its x and alpha (the instance holds x, y, r, rgba, width) */
    const pxRings = (r: { drawn: RingDrawn }): Array<[number, number]> => {
        const d = r.drawn ? r.drawn.inst : new Float32Array(0), out: Array<[number, number]> = [];
        for (let i = 0; i < d.length; i += 8) out.push([Math.round(d[i]), +d[i + 6].toFixed(5)]);
        return out;
    };
    const cvRings = (r: { log: unknown[][] }): Array<[number, number]> => {
        const out: Array<[number, number]> = []; let a = 1;
        let open: number[] = [];
        for (const c of r.log) {
            if (c[1] === 'globalAlpha=') a = c[2] as number;
            else if (c[1] === 'arc') open.push(c[2] as number);
            else if (c[1] === 'stroke') { for (const x of open) out.push([Math.round(x), +Number(a).toFixed(5)]); open = []; }
        }
        return out.sort((p, q) => p[0] - q[0]);
    };
    const rings = [{ x: 1000, y: 2000, size: 100, threatLevel: 2, motionConfidence: 0.92 }, { x: 1300, y: 2000, size: 80, threatLevel: 2, motionConfidence: 0 },
        { x: 1600, y: 2000, size: 60, threatLevel: 1, motionConfidence: 0.8 }, { x: 1900, y: 2000, size: 120, threatLevel: 2, motionConfidence: 0.2 },
        { x: 2200, y: 2000, size: 90 }];
    const want = [[1000, 0.98], [1300, 0.75], [1600, 0.75], [1900, 0.8], [2200, 0.75]];
    const pxRes = pxRings(run(rings, 0.75, true, true)), cv = cvRings(run(rings, 0.75, true, false));
    check('ring urgency: PixiJS ring instance alpha as expected (0.75 up to 1 by the trust, only threat 2 with motion) ' + JSON.stringify(pxRes), JSON.stringify(pxRes) === JSON.stringify(want));
    check('ring urgency: the Canvas2D fallback strokes the same alpha per ring (parity) ' + JSON.stringify(cv), JSON.stringify(cv) === JSON.stringify(want));
    const pxPos = (r: { drawn: RingDrawn }): string => { const d = r.drawn!.inst, o: number[] = []; for (let i = 0; i < d.length; i += 8) o.push(d[i], d[i + 1], d[i + 2], d[i + 7]); return o.join(); };
    check('ring urgency: the same ring place, radius and width with or without it (never a predicted place)',
        pxPos(run(rings, 0.75, true, true)) === pxPos(run(rings, 0.75, false, true)));
    const still = rings.map((r) => Object.assign({}, r, { motionConfidence: 0 }));
    const same = (a: unknown, b: unknown) => util.isDeepStrictEqual(a, b);
    check('no motion: the PixiJS ring batch is the one without urgency', same(run(still, 0.75, true, true), run(still, 0.75, false, true)) && run(still, 0.75, true, true).drawn!.n === 5);
    check('no motion: the Canvas2D calls are the ones without urgency (one path, one stroke)', same(run(still, 0.75, true, false), run(still, 0.75, false, false)) &&
        run(still, 0.75, true, false).log.filter((c) => c[1] === 'stroke').length === 1);
    check('not urgent (split ranges and others): records with motion change nothing', same(pxRings(run(rings, 0.75, false, true)), want.map((w) => [w[0], 0.75])) &&
        same(cvRings(run(rings, 0.75, false, false)), want.map((w) => [w[0], 0.75])));
    /* #80 J: the one overlay alpha / positive parameter policy of the ring, line and Canvas2D fallback paths */
    const R = proto as unknown as { _lmOverlayAlpha(v: unknown): number; _lmOverlayPositive(v: unknown, fallback: number): number };
    check('overlay alpha policy: missing 0.75, numeric conversion clamped to 0..1, not finite 0.75',
        R._lmOverlayAlpha(undefined) === 0.75 && R._lmOverlayAlpha(null) === 0.75 && R._lmOverlayAlpha(0) === 0 && R._lmOverlayAlpha('0') === 0 &&
        R._lmOverlayAlpha(' ') === 0 && R._lmOverlayAlpha(-1) === 0 && R._lmOverlayAlpha(2) === 1 && R._lmOverlayAlpha(NaN) === 0.75);
    check('overlay positive policy: the caller default unless a finite number above 0',
        R._lmOverlayPositive(null, 4) === 4 && R._lmOverlayPositive(0, 4) === 4 && R._lmOverlayPositive(-1, 8) === 8 &&
        R._lmOverlayPositive('2.5', 4) === 2.5 && R._lmOverlayPositive('invalid', 4) === 4);
    check('overlay policies: the ring, line and Canvas2D fallback paths call the shared helpers (no inline copies)',
        ['_lmRingsPack', '_lmLinePack'].every((n) => /this\._lmOverlayAlpha\(alphaVal\)/.test(diff.method(src, n))) &&
        ['_lmRingsPack', '_drawCanvasRingsFallback'].every((n) => /this\._lmOverlayPositive\(sizeMultiplier, 1\.0\)/.test(diff.method(src, n))) &&
        /this\._lmOverlayPositive\(lineWidth, 4\)/.test(diff.method(src, 'drawWebGLLineBatch')) &&
        /this\._lmOverlayPositive\(lineWidth, 4\)/.test(diff.method(src, 'drawPixiLines')) &&
        /alphaVal \|\| 0\.75/.test(diff.method(src, '_lmBubblePack')));
}

/* ==================================================================================================
 * The custom WebGL renderer only (drawWebGLCellBatch, the WebGL label draw, gridGl): what PixiJS
 * does not run. Retirement package R deletes this part with that renderer; everything above checks
 * the shared code PixiJS draws with and stays.
 * ================================================================================================== */

/* ---- the WebGL jelly batch: drawWebGLCellBatch on the recording stub WebGL2 ---- */
{
    const gl = stubGL();
    const R = rendererOf();
    R.gl = gl;
    R.initWebGLJellyRenderer(gl, () => ({}));
    check('WebGL jelly renderer initialised on the stub (programs, buffers)', !!(R.glJellyProgram && R.glJellyVBO && R.glJellyStrokeVBO));
    const draws = (vao: GlVaoStub, buf: GlBufferStub, ibo: GlBufferStub): JellyDraw[] =>
        gl.draws.filter((d) => d.vao === vao).map((d) => ({ count: d.count!, idx: ibo.data as Uint32Array, vtx: buf.data as Float32Array }));
    jellyFrames('WebGL jelly batch', {
        R,
        frame(cells) { gl.draws.length = 0; return R.drawWebGLCellBatch(cells); },
        fill: () => draws(R.glJellyVAO, R.glJellyVBO, R.glJellyIBO),
        band: () => draws(R.glJellyStrokeVAO, R.glJellyStrokeVBO, R.glJellyStrokeIBO),
        idxBytes: () => gl.idxBytes,
        perCell: () => gl.draws.some((d) => d.kind === 'arrays'),
        rebuild() { R.initWebGLJellyRenderer(gl, () => ({})); }
    });
}

/* ---- the WebGL label draw: drawWebGLTextQuad and _lmTextFlush on the custom WebGL program ---- */
{
    const tg = stubGL();
    let texN = 0, unit = 0;
    const log: string[] = [], bound: Record<number, StubTex> = {};
    Object.assign(tg, {
        TEXTURE_2D: 0xde1, TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE_2D_ARRAY: 0x8c1a, RGBA: 0x1908, RGBA8: 0x8058, UNSIGNED_BYTE: 0x1401, NO_ERROR: 0, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff,
        READ_FRAMEBUFFER: 0x8ca8, READ_FRAMEBUFFER_BINDING: 0x8caa, COLOR_ATTACHMENT0: 0x8ce0, TRIANGLE_STRIP: 5, LESS: 0x201,
        TEXTURE_MIN_FILTER: 1, TEXTURE_MAG_FILTER: 2, TEXTURE_WRAP_S: 3, TEXTURE_WRAP_T: 4, LINEAR: 5, CLAMP_TO_EDGE: 6,
        getError() { return 0; }, getParameter(p: number) { return p === this.MAX_ARRAY_TEXTURE_LAYERS ? 2048 : null; }, isContextLost() { return false; },
        createTexture() { return { id: 't' + (++texN) }; }, deleteTexture(t: StubTex | null) { log.push('del ' + (t && t.id)); },
        activeTexture(u: number) { unit = u - this.TEXTURE0; }, bindTexture(t: number, x: StubTex) { if (t === this.TEXTURE_2D_ARRAY) bound[unit] = x; },
        texStorage3D(_t: unknown, _l: number, _f: number, _w: number, _h: number, d: number) { log.push('storage ' + d); }, texParameteri() { }, texSubImage3D() { },
        texImage2D() { }, texSubImage2D() { },
        createFramebuffer() { return {}; }, bindFramebuffer() { }, deleteFramebuffer() { }, framebufferTextureLayer() { }, framebufferTexture2D() { },
        copyTexSubImage3D() { }, vertexAttribDivisor() { }, uniform1f() { }, uniform1i() { },
        drawArraysInstanced(_m: number, _f: number, _c: number, n: number) { log.push('inst ' + n); }, drawArrays() { log.push('one'); }
    });
    const T = rendererOf();
    Object.assign(T, { gl: tg, glTextProgram: {}, glTextVAO: {} });
    T.initWebGLTextAtlas(tg, () => ({}), {});
    check('WebGL atlas program set up on a WebGL2 context', !!T.glTextAtlasProgram);
    Object.assign(T, {
        glTextCache: new Map(), glTextCacheMaxSize: 100000, _lmTextBytes: 0, _lmMassTex: null, _lmMassBytes: 0, _lmTextFrame: 0, _lmTextIdleTimer: 1,
        _lmTextBudget: 1 << 30, _textCanvas: { width: 0, height: 0 }, scale: 1, camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080,
        _textCtx: { font: '', measureText: (t: string) => ({ width: t.length * 50 }), setTransform() { }, clearRect() { }, scale() { }, strokeText() { }, fillText() { } },
        getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y })
    });
    const F3 = 'bold 360px Ubuntu';
    T._lmTextFrameBegin();
    const es: TextEntry[] = [];
    for (let i = 0; i < 18; i++) es.push(T.getOrCreateTextTexture('x'.repeat(39) + String.fromCharCode(65 + i), F3, '#fff', '#000', 10));
    const a = T._lmTextAtlasGet();
    check('WebGL atlas banks: texStorage3D banks of the step sizes (1, 1, 2, 4, 8 pages)', log.filter((l) => /^storage/.test(l)).join() === 'storage 1,storage 1,storage 2,storage 4,storage 8' && a.banks.length === 5);
    a.alloc.maxPages = a.alloc.pages.length;
    let big: TextEntry | null = null;
    for (let i = 0; i < 40 && !(big && big.tex); i++) big = T.getOrCreateTextTexture('y'.repeat(40) + i, F3, '#fff', '#000', 10);
    log.length = 0;
    T._lmTextBatchOn = true;
    T._lmTextBatchN = 0;
    for (const k in bound) delete bound[Number(k)];
    T.drawWebGLTextQuad(es[10], 0, 0, 0, 30, 0.5);
    T.drawWebGLTextQuad(es[0], 0, 0, 10, 20, 0.5);
    T.drawWebGLTextQuad(big!, 5, 5, 0, 30, 0.4);
    T.drawWebGLTextQuad(es[0], 9, 9, 0, 30, 0.3);
    T._lmTextFlush();
    T._lmTextBatchOn = false;
    check('WebGL labels keep their order: queued atlas labels are drawn before a label with its own texture', !!(big && big.tex) && log.filter((l) => /^(inst|one)/.test(l)).join() === 'inst 2,one,inst 1');
    const d = T.glTextAtlasData, e0 = es[0];
    check('WebGL instance data: world position, half size, offset, depth, texel rectangle and page', d[0] === 9 && d[5] === Math.fround(0.3) && d[6] === e0.slot!.x && d[8] === e0.w && d[9] === e0.h && d[10] === e0.slot!.page);
    const units = [1, 4, 5, 6, 7, 8, 9, 10];
    check('WebGL atlas banks: every unit of the program holds its bank (bank 0 where there is no bank)', units.every((u, b) => bound[u] === (a.banks[b] || a.banks[0]).tex));
}

/* ---- QA-01 differential (DUP-07) ---- */
{
    const helpers = ['_lmGridRingsBatch', '_lmRingsPack', '_lmOverlayAlpha', '_lmOverlayPositive', '_lmGridGlBlend', '_lmGridGlView', '_lmGlSt', '_lmGlStReset', '_lmGlProgram', '_lmGlVao', '_lmGlCap', '_lmGlViewport', '_lmGlBlend', '_lmGlDepthMask', '_lmGlPass']
        .filter((n) => src.indexOf('        ' + n + '(') >= 0);
    const proto = (new Function('return {' + ['drawWebGLRingsBatch', 'drawWebGLDashedRingsBatch'].concat(helpers)
        .map((n) => diff.method(src, n)).join(',\n') + '};') as () => {
            drawWebGLRingsBatch(players: unknown[], ...args: unknown[]): unknown;
            drawWebGLDashedRingsBatch(players: unknown[], ...args: unknown[]): unknown;
            [key: string]: unknown;
        })();
    const STATE = /^(useProgram|bindVertexArray|enable|disable|blendFunc|blendFuncSeparate|viewport|depthFunc|depthMask|cullFace)$/;
    const core = (r: { ret: unknown; log: unknown[][] }) => ({ ret: r.ret, log: r.log.filter((c) => !STATE.test(String(c[0]))) });
    const fx = diff.fixture<{ scenes: Array<{ name: string; result: { ret: unknown; log: unknown[][] } }> }>('diff-ringbatch.json');
    const scenes = diff.ringScenes();
    const bad = fx.scenes.filter((f, i) => !scenes[i] || scenes[i].name !== f.name || !util.isDeepStrictEqual(core(JSON.parse(JSON.stringify(diff.runRingScene(proto, scenes[i]))) as { ret: unknown; log: unknown[][] }), core(f.result))).map((f) => f.name);
    check('differential: ring batches = the separate solid / dashed methods before DUP-07 (' + fx.scenes.length + ' scenes: styles, culling, invalid input, fallback, 5000 cap)' + (bad.length ? ' [' + bad.join('; ') + ']' : ''), bad.length === 0);
}

/* ---- #74 PX-PIPELINE-TRANSACTIONS: the helper-ring pair and a food slot are kept whole or not at all ---- */
{
    interface TxGl { lost: boolean; made: number[]; deleted: number[]; [k: string]: unknown }
    /* a recording GL: every created object an id; fail[k] = n: the n-th call of k returns null ('null')
     * or throws ('throw'); the shared quads (ids 900 / 901) are not this builder's */
    const txGl = (fail: Record<string, [number, 'null' | 'throw']>): TxGl => {
        const calls: Record<string, number> = {};
        let id = 0;
        const g: TxGl = { lost: false, made: [], deleted: [], ARRAY_BUFFER: 1, FLOAT: 2, DYNAMIC_DRAW: 3 };
        const hit = (k: string): 'null' | 'throw' | undefined => { calls[k] = (calls[k] || 0) + 1; const f = fail[k]; return f && f[0] === calls[k] ? f[1] : undefined; };
        const mk = (k: string) => () => { const h = hit(k); if (h === 'throw') throw new Error(k); if (h === 'null') return null; const o = ++id; g.made.push(o); return o; };
        const del = (k: string) => (o: number) => { hit(k); if (o) g.deleted.push(o); };
        Object.assign(g, {
            isContextLost() { return g.lost; }, createBuffer: mk('createBuffer'), createVertexArray: mk('createVertexArray'),
            deleteBuffer: del('deleteBuffer'), deleteVertexArray: del('deleteVertexArray'), deleteProgram: del('deleteProgram'),
            getAttribLocation(_p: unknown, n: string) { const h = hit('attr:' + n); if (h === 'throw') throw new Error(n); return h === 'null' ? -1 : 1; },
            getUniformLocation(_p: unknown, n: string) { const h = hit('uniform'); if (h === 'throw') throw new Error(n); return { n }; },
            bindBuffer() { }, bufferData() { if (hit('bufferData') === 'throw') throw new Error('bufferData'); }, enableVertexAttribArray() { }, vertexAttribPointer() { }, vertexAttribDivisor() { }
        });
        return g;
    };
    const ringOwner = (gl: TxGl, fail: Record<string, [number, 'null' | 'throw']>, lostAt?: string) => {
        let links = 0;
        const o = (new Function('return {' + ['ensureGridHelperRings', '_lmGlDispose'].map((n) => diff.method(src, n)).join(',\n') + '};') as () => Record<string, unknown>)();
        Object.assign(o, {
            gridGl: gl, gridGlVBO: 900, _lmGlSets: { rings: ['_gridHelperRingContext', 'gridGlSolidRingProgram', 'gridGlSolidRingVAO', 'gridGlSolidRingInstanceVBO', 'gridGlDashedRingProgram', 'gridGlDashedRingVAO', 'gridGlDashedRingInstanceVBO'] },
            _lmGlslHelperRings() { return { vs: 'v', solid: 's', dashed: 'd' }; }, _lmGlVao() { },
            _lmGlLinkProgram() { links++; const f = fail['link']; if (lostAt === 'link' + links) gl.lost = true; if (f && f[0] === links) { if (f[1] === 'throw') throw new Error('link'); return null; } const p = 500 + links; gl.made.push(p); return p; }
        });
        return o as Record<string, unknown> & { ensureGridHelperRings(): boolean };
    };
    const ring = (fail: Record<string, [number, 'null' | 'throw']>, lostAt?: string) => {
        const gl = txGl(fail), o = ringOwner(gl, fail, lostAt);
        let ret: unknown, threw = false;
        try { ret = o.ensureGridHelperRings(); } catch (e) { threw = true; }
        const released = gl.made.length === gl.deleted.length && gl.made.every((x) => gl.deleted.indexOf(x) >= 0) && gl.deleted.indexOf(900) < 0;
        return { gl, o, ret, threw, released };
    };
    const ok1 = ring({});
    check('PX-PIPELINE: a normal ring pair: 6 objects made, none deleted, both CPU buffers, kept for this context',
        ok1.ret === true && ok1.gl.made.length === 6 && ok1.gl.deleted.length === 0 && ok1.o.gridGlSolidRingData instanceof Float32Array &&
        ok1.o.gridGlDashedRingData instanceof Float32Array && ok1.o._gridHelperRingContext === ok1.gl);
    const bad = [
        ring({ createBuffer: [2, 'throw'] }), ring({ link: [2, 'null'] }), ring({ createVertexArray: [1, 'null'] }),
        ring({ 'attr:a_color': [1, 'null'] }), ring({ uniform: [4, 'throw'] }), ring({ bufferData: [2, 'throw'] })
    ];
    check('PX-PIPELINE: a failed ring build (2nd buffer throws, 2nd program null, VAO null, attribute missing, uniform lookup throws, upload throws) releases all it made, latches, throws nothing, keeps no half pair ' + JSON.stringify(bad.map((r) => [r.ret, r.threw, r.released, r.gl.made.length])),
        bad.every((r) => r.ret === false && !r.threw && r.released && r.o._gridHelperRingFail === r.gl && !r.o.gridGlSolidRingProgram && !r.o.gridGlDashedRingProgram));
    const lost = ring({}, 'link2');
    check('PX-PIPELINE: a context lost while the rings are made: no pair, no failure latch, nothing deleted in the lost context',
        lost.ret === false && !lost.threw && lost.gl.deleted.length === 0 && !lost.o._gridHelperRingFail && !lost.o.gridGlSolidRingProgram);
    const lostGuard = txGl({}); lostGuard.lost = true;
    check('PX-PIPELINE: a lost gridGl builds no rings', ringOwner(lostGuard, {}).ensureGridHelperRings() === false && lostGuard.made.length === 0);

    const foodOwner = (gl: TxGl) => {
        const o = (new Function('return {' + diff.method(src, '_lmFoodSlot') + '};') as () => Record<string, unknown>)();
        Object.assign(o, { gridGlMapFoodProgram: 700, gridGlMapFoodQuadVBO: 901, _lmFoodGl: null, _lmGlVao() { } });
        return o as Record<string, unknown> & { _lmFoodSlot(gl: unknown, i: number): Record<string, unknown> | null };
    };
    const fg = txGl({}), fo = foodOwner(fg), s0 = fo._lmFoodSlot(fg, 0);
    const foodNormal = !!s0 && fo._lmFoodSlot(fg, 0) === s0 && fg.made.length === 2 && fg.deleted.length === 0;
    const fn = txGl({ createVertexArray: [1, 'null'] }), fon = foodOwner(fn);
    const n0 = fon._lmFoodSlot(fn, 0), madeAfter = fn.made.length, n0b = fon._lmFoodSlot(fn, 0), n1 = fon._lmFoodSlot(fn, 1);
    const foodNull = n0 === null && n0b === null && madeAfter === 1 && fn.deleted.length === 1 && fn.made.length === 3 && !!n1 &&
        (fon._lmFoodGl as { s: unknown[] }).s[0] === null;
    fon.gridGlMapFoodProgram = 701;
    const relatch = !!fon._lmFoodSlot(fn, 0);
    const ft = txGl({ bufferData: [1, 'throw'] });
    Object.assign(ft, { vertexAttribDivisor() { throw new Error('divisor'); } });
    const fot = foodOwner(ft);
    let foodThrew = false, ts: unknown;
    try { ts = fot._lmFoodSlot(ft, 1); } catch (e) { foodThrew = true; }
    const foodThrow = !foodThrew && ts === null && ft.made.length === 2 && ft.deleted.length === 2;
    const fl = txGl({}); fl.lost = true;
    const foodLost = foodOwner(fl)._lmFoodSlot(fl, 0) === null && fl.made.length === 0;
    check('PX-PIPELINE: food slots: made once and reused; a null VAO deletes the buffer and latches that slot only (no retry each frame, the other slot still made); a new food program clears the latch; a throw in setup releases both objects; a lost context makes none ' + JSON.stringify({ foodNormal, foodNull, relatch, foodThrow, foodLost }),
        foodNormal && foodNull && relatch && foodThrow && foodLost);
}

/* ---- #74 PX-GRID-RECOVERY: grid context loss once per loss, restore once, a failed build retired ---- */
{
    interface GrEl { style: { display?: string; cssText?: string }; parentNode: GrEl | null; children: GrEl[]; listeners: Record<string, Array<(e: unknown) => void>>;
        id?: string; addEventListener(k: string, f: (e: unknown) => void): void; appendChild(c: GrEl): GrEl; removeChild(c: GrEl): void; getContext?: (k: string, o: unknown) => unknown }
    const grEl = (): GrEl => ({
        style: {}, parentNode: null, children: [], listeners: {},
        addEventListener(k, f) { (this.listeners[k] = this.listeners[k] || []).push(f); },
        appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
        removeChild(c) { this.children.splice(this.children.indexOf(c), 1); c.parentNode = null; }
    });
    /* opt: noGl (no WebGL2), lostAtInit, lostAtLink (lost at the n-th link), failLink (the n-th link
     * throws), nullBuf (no VBO), nullVao (the n-th vertex array null), ringThrow (the ring build throws) */
    const grid = (opt: { noGl?: boolean; lostAtInit?: boolean; lostAtLink?: number; failLink?: number; nullBuf?: boolean; nullVao?: number; ringThrow?: boolean }) => {
        const parent = grEl(), main = grEl();
        parent.appendChild(main);
        let lost = !!opt.lostAtInit, loseCalls = 0, links = 0, vaos = 0, overlay = 0;
        const gl = new Proxy({ ARRAY_BUFFER: 1, FLOAT: 2, STATIC_DRAW: 3 } as Record<string, unknown>, {
            get(t, k) {
                if (typeof k !== 'string') return undefined;
                if (k in t) return t[k];
                if (k === 'isContextLost') return () => lost;
                if (k === 'getExtension') return () => ({ loseContext() { loseCalls++; lost = true; } });
                if (k === 'createBuffer') return () => (opt.nullBuf ? null : {});
                if (k === 'createVertexArray') return () => (++vaos === opt.nullVao ? null : {});
                if (k === 'getAttribLocation') return () => 0;
                return () => ({});
            }
        });
        const made: GrEl[] = [];
        const doc = { createElement() { const c = grEl(); c.getContext = () => (opt.noGl ? null : gl); made.push(c); return c; } };
        const mainGl = { main: true };
        const o = (new Function('document', 'console', 'return {' + ['initGridWebGL', '_lmGridForget', '_lmGridMarkLost', '_lmGridRetire', '_lmGlDispose', '_lmGlStReset'].map((n) => diff.method(src, n)).join(',\n') + '};') as
            (d: unknown, c: unknown) => Record<string, unknown>)(doc, { log() { }, warn() { }, error() { } });
        Object.assign(o, {
            canvas: main, gl: mainGl, _lmGlGen: 7, _lmGlStMain: { main: true },
            _lmGlSets: {
                grid: ['gridGl', 'gridGlProgram', 'gridGlZoneProgram', 'gridGlVAO', 'gridGlZoneVAO', 'gridGlVBO'], retry: ['_gridHelperRingFail', '_elMapMaterialFail'],
                rings: ['_gridHelperRingContext', 'gridGlSolidRingProgram'], elMap: ['_elMapMaterialContext', 'gridGlMapFoodProgram'], elMapLoc: ['grid_u_elMap_viewCenter'], elMapBytes: ['_elMapFoodGpuBytes']
            },
            _lmGlslGrid() { return { vs: 'v', fs: 'f' }; }, _lmGlVao() { },
            _lmGlLinkProgram() { links++; if (links === opt.lostAtLink) lost = true; if (links === opt.failLink) throw new Error('link'); return { prog: links }; },
            ensureGridHelperRings(this: Record<string, unknown>) { if (opt.ringThrow) throw new Error('rings'); this._gridHelperRingContext = gl; this.gridGlSolidRingProgram = {}; return true; },
            ensureLegendWorldMapMaterialWebGL(this: Record<string, unknown>) { this._elMapMaterialContext = gl; this.gridGlMapFoodProgram = {}; this._lmFoodGl = { gl, s: [] }; return true; },
            initOverlayCanvas() { overlay++; }, resizeCanvas() { }
        });
        const fire = (c: GrEl, k: string) => { let prevented = 0; (c.listeners[k] || []).forEach((f) => f({ preventDefault() { prevented++; } })); return prevented; };
        const ret = (o.initGridWebGL as () => boolean)();
        const mainKept = o.gl === mainGl && o._lmGlGen === 7 && !!o._lmGlStMain;
        const owned = () => ['gridGl', 'gridGlVBO', 'gridGlProgram', 'gridGlZoneVAO', '_gridHelperRingContext', 'gridGlSolidRingProgram', '_elMapMaterialContext', 'gridGlMapFoodProgram', '_lmFoodGl', '_lmGlStGrid'].filter((k) => o[k] != null);
        return { o, ret, made, parent, gl, fire, mainKept, owned, setLost(v: boolean) { lost = v; }, get loseCalls() { return loseCalls; }, get links() { return links; }, get overlay() { return overlay; } };
    };
    const ok = grid({});
    const again = (ok.o.initGridWebGL as () => boolean)();
    check('PX-GRID-RECOVERY: a healthy grid: built once (2 links), visible, again() is ready without a rebuild',
        ok.ret === true && again === true && ok.links === 2 && ok.made.length === 1 && ok.made[0].style.display === '' && ok.mainKept);
    const retired = [grid({ failLink: 2 }), grid({ ringThrow: true }), grid({ nullBuf: true }), grid({ nullVao: 2 })];
    check('PX-GRID-RECOVERY: a failed build in a live context (zone link, optional ring build throwing, null VBO, null zone VAO): false, canvas removed and its context let go once, every grid / ring / land / food owner dropped, main gl untouched',
        retired.every((r) => r.ret === false && r.o.gridCanvas === null && r.parent.children.length === 1 && r.loseCalls === 1 && r.owned().length === 0 && r.mainKept));
    const noGl = grid({ noGl: true });
    check('PX-GRID-RECOVERY: no WebGL2: the grid canvas removed, nothing forced lost', noGl.ret === false && noGl.o.gridCanvas === null && noGl.parent.children.length === 1 && noGl.loseCalls === 0);
    const lostInit = grid({ lostAtInit: true }), lc = lostInit.made[0];
    const prevented = lostInit.fire(lc, 'webglcontextlost') + lostInit.fire(lc, 'webglcontextlost');
    check('PX-GRID-RECOVERY: lost at init and two loss events: the canvas kept hidden for its restore, handles dropped, the events prevented, no forced loss',
        lostInit.ret === false && lostInit.o.gridCanvas === lc && lc.style.display === 'none' && lostInit.o._lmGridLostCanvas === lc && prevented === 2 &&
        lostInit.owned().length === 0 && lostInit.loseCalls === 0 && lostInit.mainKept);
    /* a healthy grid lost and restored (twice each): one rebuild, one overlay / resize */
    const rl = grid({}), rc = rl.made[0];
    rl.setLost(true); rl.fire(rc, 'webglcontextlost'); rl.fire(rc, 'webglcontextlost');
    const droppedOnLoss = rl.owned().length === 0 && rc.style.display === 'none';
    rl.setLost(false); rl.fire(rc, 'webglcontextrestored'); rl.fire(rc, 'webglcontextrestored');
    check('PX-GRID-RECOVERY: loss then restore, each twice: owners dropped once, one rebuild (4 links), one overlay setup, the grid shown again, main untouched',
        droppedOnLoss && rl.links === 4 && rl.overlay === 1 && rc.style.display === '' && !!rl.o.gridGlProgram && rl.o._lmGridLostCanvas === null && rl.mainKept);
    const midLost = grid({ lostAtLink: 1 });
    check('PX-GRID-RECOVERY: lost while built: no success, the canvas kept hidden for its restore, no forced loss',
        midLost.ret === false && midLost.o.gridCanvas === midLost.made[0] && midLost.made[0].style.display === 'none' && midLost.loseCalls === 0 && midLost.owned().length === 0);
    /* lost again while the restore rebuilds (at its zone link, the 4th): a new loss, so what that
     * rebuild made is dropped and the next restore builds again (not "ready" with lost handles) */
    const rr = grid({ lostAtLink: 4 }), rrc = rr.made[0];
    rr.setLost(true); rr.fire(rrc, 'webglcontextlost');
    rr.setLost(false); rr.fire(rrc, 'webglcontextrestored');
    rr.fire(rrc, 'webglcontextlost');
    const rrDropped = rr.owned().length === 0 && rrc.style.display === 'none' && rr.o._lmGridLostCanvas === rrc;
    const rrOverlayBefore: number = rr.overlay;
    rr.setLost(false); rr.fire(rrc, 'webglcontextrestored');
    check('PX-GRID-RECOVERY: lost again during the rebuild of a restore: its members dropped, the next restore rebuilds (6 links) and shows the grid',
        rrDropped && rrOverlayBefore === 0 && rr.links === 6 && rr.overlay === 1 && rrc.style.display === '' && !!rr.o.gridGlProgram && rr.o._lmGridLostCanvas === null && rr.mainKept);
    check('PX-GRID-RECOVERY: renderFrame polls the grid context once before its grid passes (a loss whose event is not seen yet: Canvas draws the layers)',
        /if \(!this\._lmPixi && this\.gridGl && this\.gridGl\.isContextLost\(\)\)\s*this\._lmGridMarkLost\(this\.gridCanvas\);/.test(diff.method(src, 'renderFrame')));
    const late = retired[0], linksBefore = late.links;
    late.fire(late.made[0], 'webglcontextrestored');
    check('PX-GRID-RECOVERY: a restore of a retired canvas is ignored (no link, no overlay setup)', late.links === linksBefore && late.overlay === 0 && late.mainKept);
}

/* ---- RD-3: gridGl composes like Canvas2D ---- */
{
    const ctxAt = src.indexOf('this.gridCanvas.getContext(');
    const opts = ctxAt < 0 ? '' : src.slice(ctxAt, src.indexOf('}', ctxAt));
    check('gridGl: a premultiplied context (no premultipliedAlpha: false)', ctxAt > 0 && /alpha:\s*true/.test(opts) && !/premultipliedAlpha:\s*false/.test(opts));
    const passes: Array<{ prog: string; blend: number }> = [];
    const re = /this\._lmGlPass\(\s*(\w+)\s*,([^;]*?),\s*(\d+)\s*,\s*[^,;]+?(?:,\s*[^,;]+?)?\);/g;
    for (let m: RegExpExecArray | null; (m = re.exec(src));) passes.push({ prog: m[2].trim(), blend: +m[3] });
    const grid = passes.filter((p) => /gridGl/.test(p.prog)), bad = passes.filter((p) => p.blend > 1 || (/gridGl/.test(p.prog) && p.blend !== 1));
    check('every _lmGlPass blends with mode 0 or 1, the ' + grid.length + ' gridGl passes with 1 (' + passes.length + ' passes)' + (bad.length ? ' [' + bad.map((p) => p.prog + ' ' + p.blend).join('; ') + ']' : ''),
        passes.length >= 12 && grid.length >= 6 && bad.length === 0);
    const B = (new Function('return {' + diff.method(src, '_lmGlBlend') + '};') as () => { _lmGlBlend(g: unknown, m: number): void })();
    const factors = (mode: number): string[] => {
        const calls: unknown[][] = [];
        const g = new Proxy({}, { get(_t, k) { return typeof k === 'string' && /^[A-Z_]+$/.test(k) ? k : (...a: unknown[]) => calls.push(([k] as unknown[]).concat(a)); } });
        B._lmGlBlend.call({ _lmGlSt: () => ({}), _lmGlCap() { } }, g, mode);
        const bf = calls.find((c) => /^blendFunc/.test(String(c[0])));
        return bf && bf[0] === 'blendFuncSeparate' ? bf.slice(1) as string[] : bf ? [String(bf[1]), String(bf[2]), String(bf[1]), String(bf[2])] : [];
    };
    const F2: Record<string, (s: number[]) => number> = { ZERO: () => 0, ONE: () => 1, SRC_ALPHA: (s) => s[3], ONE_MINUS_SRC_ALPHA: (s) => 1 - s[3] };
    const modes = Array.from(new Set(grid.map((p) => p.blend)));
    let fac: string[] = [];
    const shown = (frags: number[][], bgc: number[]): number[] => {
        let d = [0, 0, 0, 0];
        for (const s of frags) {
            const rgb = [0, 1, 2].map((i) => s[i] * F2[fac[0]](s) + d[i] * F2[fac[1]](s));
            d = rgb.concat(s[3] * F2[fac[2]](s) + d[3] * F2[fac[3]](s));
        }
        return [0, 1, 2].map((i) => d[i] + bgc[i] * (1 - d[3]));
    };
    const canvas2d = (frags: number[][], bgc: number[]): number[] => frags.reduce((c, s) => c.map((v, i) => s[i] * s[3] + v * (1 - s[3])), bgc.slice());
    const cases = [[[1, 1, 1, 0.6]], [[0.9, 0.1, 0.1, 0.26]], [[0.27, 0.87, 0.4, 0.06]], [[1, 1, 1, 0.6], [0.9, 0.1, 0.1, 0.26]], [[0.31, 0, 1, 0.5], [1, 1, 1, 0.3]]];
    let worst = 0;
    const desc: string[] = [];
    for (const mode of modes) {
        fac = factors(mode);
        desc.push(mode + ': ' + fac.join(', '));
        if (fac.length !== 4) { worst = Infinity; continue; }
        for (const bgc of [[0.07, 0.07, 0.07], [0.95, 0.98, 1]]) for (const fr of cases) {
            const a = shown(fr, bgc), b = canvas2d(fr, bgc);
            worst = Math.max(worst, ...a.map((v, i) => Math.abs(v - b[i])));
        }
    }
    check('gridGl blends (' + desc.join(' | ') + ') over a premultiplied canvas show what Canvas2D shows (grid, zone, zone over grid, food over grid, dark and light): worst ' + worst.toExponential(1),
        modes.length > 0 && worst < 1e-9);
}

if (failed) { console.log(failed + ' check(s) failed'); process.exit(1); }
console.log('renderbatch ok');
