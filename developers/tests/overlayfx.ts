/* Overlay marks above WebGL cells (teammate indicator, chat bubble, FB friend badge and
 * arrow, special effects) in Node, with real code cut out of ogario/ogario.v4.js:
 *   - the frame block of renderFrame from the renderer label to the pings (overlay
 *     preparation, cell pass, post-cell effects, FB arrow) and its late overlay pass
 *     (pie / death cinematic);
 *   - window.drawRender (canUseWebGLScene and its helpers, drawTeammatesInd, drawMiscRings,
 *     drawPostCellOverlays, drawLegendWorldDeformedCanvasCell);
 *   - the cell methods draw (its WebGL branch), drawChat, drawSpecialSkin, the nick layout
 *     and label rules, and the text raster class.
 * Everything draws on a small software 2D canvas (affine transform without rotation,
 * globalAlpha, clearRect, drawImage, source-over, resize clears). Each frame is composed
 * like the page (main canvas, GL canvas, overlay canvas when shown) and compared pixel by
 * pixel with the same scene painted in Canvas2D order (body, FB badge, special effects,
 * multibox ring, teammate indicator, nick and mass, chat bubble, one cell after the other,
 * then the FB arrow). Bodies and labels are test models (discs, label boxes about 0.6 em
 * per character) painted the same way in both; the GL layer is that model painted per cell
 * (body, ring, labels) in cell order, which is what its depth order gives; the marks of the GL
 * text pass (FB badge, special effect and then the ring; teammate indicator; chat bubble) are
 * painted there by the real _lmGlMarks. A cell whose FB badge or effect stays on the overlay
 * (beyond the GL view, Gladiator, an image without CORS) has its real nick / mass rasters and
 * ring there (the GL ring and text passes skip it), so its reference uses the same rasters. So
 * a difference is always a mark: lost, misplaced, wrong alpha, or above something it is under
 * in Canvas2D. It does not run a GPU: the renderer is a stand-in PixiJS state (ready, jelly and
 * labels on, no FX layer: fxOk false), drawPixiCellScene and the GPU draw of the text pass are
 * not executed here (glbatch.js compares those pixels).
 * Also the Canvas2D gradient bubbles (opponents, cursor) on a recording context, and which look
 * of Cursor tracking draws (line, bubble, none) for its two switches.
 * Cases: teammate only, chat only, FB badge (with its nick and mass, multibox ring, text and
 * skin alpha, agar.io Teams, no skin, no CORS), FB arrow, special effects (custom skins off, an
 * effect of a cell outside the frame, Hero1 alpha, Gladiator, an image without CORS), the
 * agar.io Teams pie, the chat bubble of a cell outside the GL view, overlapping cells (later cell over a mark or the moved labels,
 * earlier cell under it, own labels), Canvas/WebGL transitions, frames with no marks (no
 * clear, overlay hidden), high DPI, resize between frames, WebGL context loss, the order of
 * the overlay calls, and the frame counters by Canvas2D reason.
 * node developers/tests/overlayfx.js [ogario.v4.js] */
import fs = require('fs');
import path = require('path');
import sourcePaths = require('./lib/source-paths');
import glbatch = require('./glbatch');
import sourceAst = require('./lib/source-ast');

void fs;
void path;

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { rendererFactory } = glbatch;
const G = globalThis as Record<string, unknown>;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + 'ogario.v4.js')).replace(/\r\n/g, '\n');
let failed = 0;
const check = (name: string, ok: unknown, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!ok) failed++;
};

interface ImgLike {
    _id?: number;
    name?: string;
    width: number;
    height: number;
    naturalWidth?: number;
    naturalHeight?: number;
    complete?: boolean;
    color?: number[];
    alpha?: number | null;
    tainted?: boolean;
    _failed?: boolean;
    boom?: boolean;
    _src?: string;
    _lmDrawn?: number;
    _lmCircle?: boolean;
    tagName?: string;
    videoWidth?: number;
    videoHeight?: number;
    readyState?: number;
    currentTime?: number;
    seeking?: boolean;
    [k: string]: unknown;
}

type PixelBuffer = Float64Array & { mismatch?: string };

/* ---------------- software canvas ---------------- */
let nextId = 1;
const strokes = { on: false };
const oplog: string[] = [];
function colorFor(id: number): number[] {
    /* distinct, stable colours per source */
    const h = (id * 0.618033988749895) % 1;
    return [0.2 + 0.8 * h, 0.2 + 0.8 * ((h * 7.31) % 1), 0.2 + 0.8 * ((h * 3.17) % 1)];
}
class SoftCanvas {
    _id: number;
    name: string;
    color: number[];
    style: { display: string };
    _w: number;
    _h: number;
    _ctx: SoftCtx | null;
    px!: PixelBuffer;
    tainted?: boolean;
    _drawn?: number;
    _lmDrawn?: number;
    _src?: string;
    _failed?: boolean;
    constructor(w: number, h: number, name?: string) {
        this._id = nextId++;
        this.name = name || ('c' + this._id);
        this.color = colorFor(this._id);
        this.style = { display: '' };
        this._w = w | 0; this._h = h | 0;
        this._ctx = null;
        this._alloc();
    }
    _alloc(): void { this.px = new Float64Array(Math.max(0, this._w * this._h * 4)); if (this._ctx) this._ctx._reset(); }
    get width(): number { return this._w; }
    set width(v: number) { this._w = v | 0; this._alloc(); oplog.push(this.name + ':resize'); }
    get height(): number { return this._h; }
    set height(v: number) { this._h = v | 0; this._alloc(); oplog.push(this.name + ':resize'); }
    getContext(): SoftCtx { return this._ctx || (this._ctx = new SoftCtx(this)); }
}
interface MatrixObj { a: number; b: number; c: number; d: number; e: number; f: number }
class SoftCtx {
    canvas: SoftCanvas;
    m!: number[];
    _alpha!: number;
    stack!: Array<{ m: number[]; a: number }>;
    font!: string;
    fillStyle!: string;
    strokeStyle!: string;
    lineWidth!: number;
    _arc: [number, number, number] | null = null;
    shadowBlur = 0;
    shadowOffsetX = 0;
    shadowOffsetY = 0;
    filter = 'none';
    L?: { spriteN: number; virusGraphicN?: number };
    _removedLooks?: Map<CellObj, Record<string, unknown>>;
    _removedShadow?: { blur: number; ox: number; oy: number } | null;
    _lmRemovedContour?: (x: number, y: number, r: number, width: number, color: string) => boolean;
    _lmRemovedBand?: (x: number, y: number, r: number, color: string) => boolean;
    _lmRemovedBody?: ((x: number, y: number, r: number, color: string, fallback: boolean, c?: CellObj) => boolean) | undefined;
    _lmRemovedSkinLook?: (c: CellObj) => Record<string, unknown> | null;
    _lmRemovedSkinDraw?: (c: CellObj, node: unknown, x: number, y: number, r: number) => boolean;
    _lmRemovedVideoDraw?: (c: CellObj, node: unknown, x: number, y: number, r: number, sx: number, sy: number) => boolean;
    _lmRemovedPictureDraw?: (c: CellObj, node: unknown, x: number, y: number, w: number, h: number, kind: string) => boolean;
    _lmRemovedVirusFill?: (c: CellObj) => boolean;
    _lmRemovedVirusStroke?: (c: CellObj) => void;
    _lmRemovedSpecialDraw?: (c: CellObj, name: string, source: unknown, x: number, y: number, w: number, h: number) => boolean;
    _lmRemovedDone?: () => void;
    constructor(canvas: SoftCanvas) { this.canvas = canvas; this._reset(); }
    _reset(): void { this.m = [1, 0, 0, 1, 0, 0]; this._alpha = 1; this.stack = []; this.font = '10px sans-serif'; this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; }
    get globalAlpha(): number { return this._alpha; }
    set globalAlpha(v: number) { if (typeof v === 'number' && v >= 0 && v <= 1) this._alpha = v; }
    save(): void { this.stack.push({ m: this.m.slice(), a: this._alpha }); }
    restore(): void { const s = this.stack.pop(); if (s) { this.m = s.m; this._alpha = s.a; } }
    setTransform(a: number | MatrixObj, b?: number, c?: number, d?: number, e?: number, f?: number): void {
        if (a && typeof a === 'object') { this.m = [a.a, a.b, a.c, a.d, a.e, a.f]; } else this.m = [a, b || 0, c || 0, d || 0, e || 0, f || 0];
        if (this.canvas.name === 'overlay') oplog.push('overlay:transform');
    }
    getTransform(): MatrixObj { const m = this.m; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; }
    translate(x: number, y: number): void { const m = this.m; m[4] += m[0] * x + m[2] * y; m[5] += m[1] * x + m[3] * y; }
    scale(x: number, y: number): void { const m = this.m; m[0] *= x; m[1] *= x; m[2] *= y; m[3] *= y; }
    _rect(x: number, y: number, w: number, h: number): [number, number, number, number] {
        const m = this.m;
        if (m[1] || m[2]) throw new Error('rotation not supported by the test canvas');
        const xa = m[0] * x + m[4], xb = m[0] * (x + w) + m[4], ya = m[3] * y + m[5], yb = m[3] * (y + h) + m[5];
        return [Math.min(xa, xb), Math.min(ya, yb), Math.max(xa, xb), Math.max(ya, yb)];
    }
    _paint(r: [number, number, number, number], col: number[], a: number, shape?: (px: number, py: number) => boolean): void {
        const c = this.canvas, W = c._w, H = c._h, px = c.px;
        const i0 = Math.max(0, Math.ceil(r[0] - 0.5)), i1 = Math.min(W - 1, Math.ceil(r[2] - 0.5) - 1);
        const j0 = Math.max(0, Math.ceil(r[1] - 0.5)), j1 = Math.min(H - 1, Math.ceil(r[3] - 0.5) - 1);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            if (shape && !shape(i + 0.5, j + 0.5)) continue;
            const o = (j * W + i) * 4, k = 1 - a;
            px[o] = col[0] * a + px[o] * k; px[o + 1] = col[1] * a + px[o + 1] * k; px[o + 2] = col[2] * a + px[o + 2] * k; px[o + 3] = a + px[o + 3] * k;
        }
    }
    clearRect(x: number, y: number, w: number, h: number): void {
        const r = this._rect(x, y, w, h), c = this.canvas, W = c._w, H = c._h;
        for (let j = Math.max(0, Math.floor(r[1])); j < Math.min(H, Math.ceil(r[3])); j++) for (let i = Math.max(0, Math.floor(r[0])); i < Math.min(W, Math.ceil(r[2])); i++) c.px.fill(0, (j * W + i) * 4, (j * W + i) * 4 + 4);
        oplog.push(c.name + ':clear');
    }
    drawImage(img: ImgLike | SoftCanvas | null, ...rest: number[]): void {
        const aLen = 1 + rest.length;
        let x: number, y: number, w: number, h: number;
        if (aLen >= 9) { x = rest[4]; y = rest[5]; w = rest[6]; h = rest[7]; } else if (aLen >= 5) { x = rest[0]; y = rest[1]; w = rest[2]; h = rest[3]; } else { x = rest[0]; y = rest[1]; w = img ? img.width : 0; h = img ? img.height : 0; }
        if (!img || !(img.width > 0) || !(img.height > 0)) return;
        /* an image without CORS taints the canvas for good (getImageData then throws) */
        if (img.tainted) this.canvas.tainted = true;
        oplog.push(this.canvas.name + ':draw:' + (img.name || img._id));
        const imgAlpha = 'alpha' in img && img.alpha != null ? img.alpha : 1;
        this._paint(this._rect(x, y, w, h), img.color || colorFor(img._id || 0), this._alpha * imgAlpha);
    }
    /* test-side bodies */
    disc(x: number, y: number, r: number, col: number[]): void {
        const m = this.m, cx = m[0] * x + m[4], cy = m[3] * y + m[5], pr = Math.abs(m[0]) * r;
        this._paint([cx - pr, cy - pr, cx + pr, cy + pr], col, this._alpha, (px, py) => (px - cx) * (px - cx) + (py - cy) * (py - cy) <= pr * pr);
    }
    box(x: number, y: number, w: number, h: number, col: number[]): void { this._paint(this._rect(x, y, w, h), col, this._alpha); }
    getImageData(): { data: number[] } { if (this.canvas.tainted) throw new Error('SecurityError: tainted canvas'); return { data: [0, 0, 0, 0] }; }
    measureText(t: string): { width: number } { const m = /(\d+(?:\.\d+)?)px/.exec(this.font); return { width: (m ? +m[1] : 10) * 0.6 * String(t).length }; }
    /* a full circle stroked (the multibox ring), only in the cases that turn it on */
    arc(x: number, y: number, r: number): void { this._arc = [x, y, r]; }
    beginPath(): void { this._arc = null; }
    stroke(): void {
        if (!strokes.on || !this._arc || typeof this.strokeStyle !== 'string') return;
        const m = this.m, cx = m[0] * this._arc[0] + m[4], cy = m[3] * this._arc[1] + m[5], k = Math.abs(m[0]);
        /* (a line wider than twice the radius covers the centre too) */
        const r0 = Math.max(0, k * (this._arc[2] - this.lineWidth / 2)), r1 = k * (this._arc[2] + this.lineWidth / 2);
        let h = 0; for (const ch of this.strokeStyle) h = (h * 31 + ch.charCodeAt(0)) % 9973;
        oplog.push(this.canvas.name + ':stroke');
        this._paint([cx - r1, cy - r1, cx + r1, cy + r1], colorFor(h), this._alpha, (px, py) => { const d = (px - cx) * (px - cx) + (py - cy) * (py - cy); return d <= r1 * r1 && d >= r0 * r0; });
    }
    fillText(): void { }
    strokeText(): void { }
    closePath(): void { }
    moveTo(_x?: number, _y?: number): void { }
    lineTo(_x?: number, _y?: number): void { }
    fill(): void { }
    clip(): void { }
    setLineDash(): void { }
    fillRect(): void { }
    strokeRect(): void { }
    rect(): void { }
}
function composite(layers: Array<SoftCanvas | null>, W: number, H: number): PixelBuffer {
    const out: PixelBuffer = new Float64Array(W * H * 4);
    for (const c of layers) {
        if (!c) continue;
        /* a layer of another size than the frame is shown stretched: counted as all wrong */
        if (c._w !== W || c._h !== H) { out.mismatch = c.name + ' ' + c._w + 'x' + c._h; continue; }
        const px = c.px;
        for (let o = 0; o < out.length; o += 4) {
            const a = px[o + 3], k = 1 - a;
            out[o] = px[o] + out[o] * k; out[o + 1] = px[o + 1] + out[o + 1] * k; out[o + 2] = px[o + 2] + out[o + 2] * k; out[o + 3] = a + out[o + 3] * k;
        }
    }
    return out;
}
function diff(a: PixelBuffer, b: PixelBuffer): { n: number; max: number; mismatch?: string } {
    if (a.mismatch) return { n: a.length / 4, max: 1, mismatch: a.mismatch };
    let n = 0, max = 0;
    for (let o = 0; o < a.length; o += 4) {
        let p = 0;
        for (let k = 0; k < 4; k++) { const d = Math.abs(a[o + k] - b[o + k]); if (d > p) p = d; }
        if (p > 1e-6) n++;
        if (p > max) max = p;
    }
    return { n, max };
}
/* pixels whose colour is the colour of this source painted at alpha a over anything */
function marked(px: PixelBuffer, col: number[]): number {
    let n = 0;
    for (let o = 0; o < px.length; o += 4) if (px[o + 3] > 0 && Math.abs(px[o] / px[o + 3] - col[0]) < 1e-6 && Math.abs(px[o + 1] / px[o + 3] - col[1]) < 1e-6 && Math.abs(px[o + 2] / px[o + 3] - col[2]) < 1e-6) n++;
    return n;
}

/* ---------------- code from ogario.v4.js ---------------- */
function block(s: string, i: number): string {
    let d = 0;
    const j = s.indexOf('{', i);
    for (let k = j; k < s.length; k++) {
        if (s[k] === '{') d++;
        else if (s[k] === '}' && !--d) return s.slice(i, k + 1);
    }
    throw new Error('unbalanced block at ' + i);
}
const cellStart = src.indexOf('function ogarbasicassembly(');
const cellEnd = src.indexOf('}).call(ogarbasicassembly.prototype)');
function cellMethod(name: string): string | null {
    /* (a JSDoc comment may sit between "=" and "function") */
    const re = new RegExp('\\n\\s*this\\.' + name + ' = (?:\\/\\*\\*[^]*?\\*\\/ )?function', 'g');
    re.lastIndex = cellStart;
    /* the last one: an old copy of setMass sits in a comment above the real one */
    let m: RegExpExecArray | null = null;
    for (let x: RegExpExecArray | null; (x = re.exec(src)) && x.index < cellEnd;) m = x;
    if (!m) return null;
    const at = src.indexOf('function', m.index);
    /* drawMerge has a brace in a // comment: it ends at the first line that is only "        };" */
    if (name === 'drawMerge') {
        const end = src.indexOf('\n        };', at);
        return end < 0 ? null : src.slice(at, end + 10);
    }
    return block(src, at);
}
const CELL_METHODS = ['draw', 'tick', 'paint', 'lmPaintNormalSkinKey', 'lmStaticVirusBodyPath', 'lmVirusSpikePath', 'drawChat', 'lmChatLine', 'lmChatBubble', 'drawMass', 'drawMerge', 'drawSpecialSkin', 'drawImageSpecialSkin', 'lmDrawSpecialArrow', 'layoutNick', 'drawNick', 'lmLabels', 'lmFbBadge',
    'setNick', 'setMass', 'setDrawing', 'setDrawingScale', 'setScale', 'setFontSize', 'setStrokeSize'];
const haveMethods = CELL_METHODS.filter((n) => cellMethod(n));
/* the helpers the label methods close over in cell-labels.js's IIFE (since ac59270b1): the chat line
 * rule lmBubbleLine and labelPainter, the drawRender view the chat / merge / mass labels call. The
 * rebuilt ogario.v4.js keeps only the prototype block of that IIFE, so they are read from
 * cell-labels.js itself (absent in older versions) */
const labelHelpersSrc = (() => {
    const file = _lmResolvePath('LMexpress/engine/core/world/cell-labels.js');
    const from = (s: string): string => {
        const at = s.indexOf('\n    function lmBubbleLine(');
        const painter = /\n {4}var labelPainter = [^\n]*/.exec(s);
        return (painter ? painter[0].trim() + '\n' : '') + (at < 0 ? '' : block(s, at + 1).trim() + '\n');
    };
    return from(src) || (fs.existsSync(file) ? from(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')) : '');
})();
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
/* a phase of renderFrame (POSTR-FRAME-C): its body without the return of its result, whose variable
 * the body declares as renderFrame did; its parameters have the names of renderFrame's variables */
const framePhase = (name: string): string => srcAst.body(name).replace(/\n\s*return \w+;\s*$/, '\n');
/* the frame block, its phases in renderFrame's order: the end of the cell scene from the renderer
 * label, the PixiJS layer over the cells, the overlay preparation, the cell pass and what goes over
 * the cells up to the pings */
const frameScene = framePhase('_lmFrameCellScene'), frameOver = framePhase('_lmFrameOverCells');
const frameSrc = frameScene.slice(frameScene.indexOf('/* whether this frame was drawn by WebGL (the pie overlay below, the benches) */')) + '\n' +
    srcAst.symbol('renderFrame/_pxO') + '\n' + framePhase('_lmFrameFgPrep') + framePhase('_lmFrameCells') +
    frameOver.slice(0, frameOver.indexOf('\n', frameOver.indexOf('this.drawLmPings(_lmFxCtx);')));
/* the late overlay pass (pie / death cinematic) */
const lateSrc = framePhase('_lmFrameTopOverlay');
/* the text class with the label font family it takes (lmLabelFamily, absent in older versions) */
const labelFamilyAt = src.indexOf('\nfunction lmLabelFamily(');
const textClassSrc = block(src, src.indexOf('function irenderfromagario()')) +
    (labelFamilyAt < 0 ? '' : '\n' + block(src, labelFamilyAt + 1));
const autoHideSrc = block(src, src.indexOf('setAutoHideCellInfo(t) {'));
/* the multibox ring rule and the skin gate cell.draw uses (absent in older versions) */
const ringSrc = ['lmMultiboxRingPlayer', '_lmMbOwnLive', 'lmMbUnitValid', 'lmMbSlotColor', 'lmMultiboxRing', 'lmSkinsShown', 'lmOwnColorPlaying', 'lmOwnBodyColor', 'lmBodyColorOverride', 'lmMbShadowOn', 'lmMbShadowColor', 'lmColorInt', 'lmDlSync', 'lmDlSkinCell', 'lmDlSkinKey', 'lmDlVirusKey', 'lmDlVirusDraw', 'lmWorldSkinKey'].map((n) => {
    const i = src.indexOf('\nfunction ' + n + '(');
    return i < 0 ? '' : block(src, i + 1);
}).join('\n') + '\n' + ['LM_MB_RING_DEFAULT_COLORS', '_lmMbSlotCol', 'LM_MB_RING_MIN_SCREEN_PX', 'LM_MB_RING_SIZE', '_lmMbRingOut', '_lmColorIntCache', '_lmDl', '_lmDlVirus'].map((n) => {
    const m = new RegExp('\\nvar ' + n + ' = [^\\n]*').exec(src);
    return m ? m[0].slice(1) : '';
}).join('\n');

interface TextRaster {
    txtCanvas: SoftCanvas;
    txt?: string;
    setTxt(s: string): void;
    drawTxt(): void;
}
interface ChatEntry { message: string; time: number }
interface ArrowEntry { x: number; y: number; visible: boolean; seq: number }
interface CellObj {
    id: number;
    x: number;
    y: number;
    size: number;
    startX?: number;
    startY?: number;
    targetX?: number;
    targetY?: number;
    startSize?: number;
    targetSize?: number;
    targetNick: string;
    nick: string;
    color: string;
    skin: string;
    isPlayerCell: boolean;
    isPlayerCellMulti: boolean;
    spectator?: number;
    isVirus: boolean;
    isFood: boolean;
    isEjected: boolean;
    invisible: boolean;
    removed: boolean;
    alpha: number;
    redrawed: number;
    updateTime?: number;
    _eatPulseTime: number;
    _removedIdx?: number;
    margin: number;
    chatCanvas: TextRaster | null;
    nickCanvas: TextRaster | null;
    massCanvas: TextRaster | null;
    mergeCanvas: TextRaster | null;
    mass: number;
    scale: number;
    redrawNick: boolean;
    redrawMass: boolean;
    redrawChat: boolean;
    massTxt?: string;
    pi2: number;
    virMassSize: number;
    virusColor?: string;
    virusStroke?: string;
    oppColor?: string;
    nickScale: number;
    massScale: number;
    strokeScale: number;
    body: number[];
    labelCol: number[];
    shortMass?: boolean;
    maxPointRad?: number;
    points?: Array<{ x: number; y: number }>;
    _lmJp?: number[];
    _jellyFrameId?: number;
    jellySync?: () => number;
    createStrokeVirusPath?: () => void;
    _webglRendered?: boolean;
    _webglCellIdx?: number | undefined;
    _webglZ?: number | undefined;
    _lmDrawNoText?: boolean;
    _lmGlowFg?: number;
    _lmFgOk?: number;
    _lmMkOk?: number;
    _lmMgOk?: number;
    _lmMgAt?: number;
    _lmMgF?: number | undefined;
    _lmMgDy: number;
    _lmMgH: number;
    _lmChatAt?: number | undefined;
    _lmChatW?: number;
    _lmChatH?: number;
    _lmChatDy?: number;
    _lmOwner?: unknown;
    _lmGen?: number;
    _lmFadeLook?: Record<string, unknown> | null;
    _deathSlowMo?: boolean;
    _moves?: number;
    fbID?: string;
    SpecialEffect?: string;
    SpecialEffect2?: string;
    _specialEffectRaw?: string;
    _specialEffectNick?: string;
    draw(ctx: SoftCtx, moved?: boolean): void;
    moveCell?: () => void;
    _lmFadeDone?: () => boolean;
    _lmDropRemoved?: () => void;
    setDrawing(): void;
    setDrawingScale(): void;
    setNick(n: string): boolean;
    drawNick(ctx: { drawImage(im: ImgLike | SoftCanvas | null, ...args: number[]): void }): void;
    setMass(r: number): boolean;
    drawMass(ctx: { drawImage(im: ImgLike | SoftCanvas | null, ...args: number[]): void }): void;
    drawMerge?(ctx: SoftCtx): void;
    drawSpecialSkin(ctx: unknown, y: number, visit?: (n: string, src: ImgLike, w: number, h: number, f: string) => void): void;
    drawImageSpecialSkin(name: string, x: number, y: number, w: number, h: number, ctx: unknown): void;
    lmVirusSpikePath(p: { lineTo(x: number, y: number): void }, x: number, y: number, r: number, sp: number): void;
    lmFbBadge?(): ImgLike | null;
    lmChatLine(): ChatEntry | null;
    lmChatBubble(ctx: SoftCtx, ce: ChatEntry, on: boolean, hasNick: boolean): void;
    drawSpecialSkinDancer?: () => void;
    [k: string]: unknown;
}
interface LMObj {
    cells: CellObj[];
    playerCells: Array<CellObj | { x: number; y: number; size: number; isInView?: () => boolean }>;
    playerCellsMulti: Array<Record<string, unknown>>;
    removedCells?: CellObj[] | undefined;
    play: boolean;
    showCustomSkins: boolean;
    gameMode: string;
    hideSmallBots: boolean;
    indexedCells: Record<string, CellObj>;
    selected: number | null;
    time: number;
    arrowFB: ArrowEntry[] | null;
    cursorX: number;
    cursorY: number;
    multiBoxPlayerExists?: boolean;
    _connectSeq?: number | undefined;
    _elWorldEntrance?: { active: boolean } | null;
    pieChart?: unknown;
    customMidPic?: ImgLike | null;
    _lmMidFadeAt?: number;
    _lmMidPicNext?: ImgLike | null;
    _lmMidDl?: boolean;
    _lmMidPicTheme?: ImgLike | null;
    _lmMidAskAt?: number;
    _lmDlFog?: unknown;
    _lmDlFogPat?: unknown;
    _lmUnitPlaying?: boolean | undefined;
    lineSplitTarget?: { x: number; y: number };
    getLineSplitCell?: () => { x: number; y: number; size: number };
    biggerSTECellsCache?: unknown[];
    biggerSTEDCellsCache?: unknown[];
    biggerTSTECellsCache?: unknown[];
    selectBiggestCell?: boolean;
    [k: string]: unknown;
}
interface AppObj {
    customSkinsMap: Record<string, string>;
    customSkinsCache: Record<string, ImgLike>;
    skins?: Record<string, ImgLike>;
    selectedProfile?: number | undefined;
    mbSlots?: number[];
    chatHistory?: unknown;
    commandHistory?: unknown;
    lastSentNick?: string | null;
    _lmWaveStats?: { rendered: number; expired: number };
    getCustomSkin(nick: string): ImgLike | null;
    customSkinKey(nick: string, ...rest: unknown[]): string | null;
    getCachedSkin(cache: Record<string, ImgLike>, key: string): ImgLike | null;
    _lmTouchSkin(): void;
    loadSkin(cache?: unknown, url?: unknown): void;
    setAutoHideCellInfo(sz: number): boolean;
    setVirusColor?: ((r: number) => string) | undefined;
    setVirusStrokeColor?: ((r: number) => string) | undefined;
    playSound?: () => void;
    _lmSkinCacheKey?: (u: string) => string;
    [k: string]: unknown;
}
interface WinObj {
    /* the font revision (runtime-globals.js, PX-70) */
    _lmFontRev?: number;
    teammatenicks: string[];
    _lmTeammateNickSet: Set<string>;
    LM_DPR: number;
    legendmod5: Record<string, unknown>;
    innerWidth: number;
    innerHeight: number;
    legendmod: LMObj;
    iconSpecialSkinEffectsHat3?: ImgLike;
    iconSpecialSkinEffectsGladiator?: ImgLike;
    iconSpecialSkinEffectsSplash?: ImgLike;
    iconSpecialSkinEffectsHero1?: ImgLike;
    iconSpecialSkinEffectsCoffee?: ImgLike | undefined;
    _lmTestCtl?: number;
    ExternalScripts?: boolean;
    MergeTimerController?: { seconds: (c: CellObj) => number | null };
    playerCellsId?: Record<number, { mergeTime: number; historyMass: unknown[] }> | null;
    spects?: Array<Record<string, unknown>>;
    application?: unknown;
    multiboxPlayerEnabled?: number;
    videoSkinPlayer?: Record<string, ImgLike> | undefined;
    _testCheckVideos?: (url: string, nick: string, slot: number) => void;
    _testLoadSpecial?: (name: string) => void;
    _lmTeammateNickSet_unused?: unknown;
    [k: string]: unknown;
}
interface RingOut { player: number; color: string; width: number }
interface DrawRenderObj {
    canvas: SoftCanvas;
    ctx: SoftCtx;
    overlayCanvas: SoftCanvas;
    overlayCtx: SoftCtx;
    glCanvas: SoftCanvas;
    glJellyDrawRings?: Int32Array | undefined;
    indicator: ImgLike;
    heartIndicator: ImgLike;
    smileIndicator: ImgLike;
    canvasWidth: number;
    canvasHeight: number;
    dpr: number;
    scale: number;
    camX: number;
    camY: number;
    _glSkinFrame: number;
    _lmFrameGL?: boolean;
    _lmGlWhy: number;
    _lmGlWhyN: number[] | null;
    _lmGlLost?: boolean;
    /* the PixiJS canvas backend draws this frame (render-pixi-init.js) */
    _lmPixiCanvasActive(): boolean;
    _glFbArrowActive?: boolean;
    _elEntranceAlpha?: number;
    _frameSeconds?: number;
    _jellyFrameId?: number;
    _lmPieOverlayShown?: boolean;
    _lmPieDrawn?: unknown;
    _textCanvas?: SoftCanvas;
    _textCtx?: { font: string; measureText(t: string): { width: number } } | undefined;
    _lmEmGen?: number;
    _lmEmFont?: string;
    _lmFxBoxes: number[];
    _lmFxKinds: number[];
    _lmExtW: number;
    _lmExtH: number;
    _lmFgFxN: number;
    _chatLookup: Map<string, ChatEntry>;
    _foregroundCtx?: unknown;
    cellsColored: Record<string, ImgLike>;
    GLW: Record<string, number>;
    GLW_IDS: string[];
    pieChart: (ImgLike & { width?: number; _lmDrawn?: number }) | null;
    _lmPixi?: { canvas?: { width: number }; state?: string; text?: boolean; jelly?: boolean; fxOk?: boolean; lost?: boolean; rings?: boolean } | null | undefined;
    _lmPixiCan(): number;
    _lmPixiIdentityCtx?: ((k: number) => SoftCtx | null) | undefined;
    _lmPixiRemovedCtx: (cells: CellObj[]) => SoftCtx | null;
    _lmPixiFxSprite?: ((ly: unknown, source: unknown) => { src: unknown; slot: number }) | undefined;
    _lmPixiRemovedGraphic?: ((ly: unknown) => { slot: number }) | undefined;
    _lmPixiRemovedHue?: (() => Array<Record<string, unknown>>) | undefined;
    _lmPixiRemovedGlowFilters?: (() => Array<Record<string, unknown>>) | undefined;
    _lmPixiTextBeginOnce?: (() => boolean) | undefined;
    _lmMkClean?: ((source: ImgLike) => boolean) | undefined;
    _lmEatPulseK: (c: CellObj, t: number) => number;
    _lmTeammatesIndImage?: () => ImgLike;
    _lmLabelsOnFg: (c: CellObj) => boolean;
    _lmGlMarks: (c: CellObj, phase: number) => void;
    _lmGlMerge: (c: CellObj) => void;
    _lmGlFgDone: (c: CellObj) => boolean;
    _lmGlMerged: (c: CellObj) => boolean;
    _lmGlMarkQuad: (src: unknown, x: number, y: number, w?: number, h?: number, z?: number, a?: number) => void;
    _lmGlRingOne: (c: CellObj) => void;
    _lmMbRingPut: (c: CellObj, d: Float32Array | Float64Array, off: number, pulse?: number) => boolean;
    _lmCellGlow: (c: CellObj, n: number, a?: unknown, b?: unknown, d?: unknown, e?: unknown, f?: boolean) => number;
    _lmCellMerge: (c: CellObj, n: number) => number;
    _lmMarkCtx: () => { _sn: number };
    _lmFxPush: (n: number, x0: number, y0: number, x1: number, y1: number, kind: number) => number;
    _lmLabelExt: (c: CellObj) => void;
    _lmFxCovered: (c: CellObj, n: number) => number;
    _lmFxGridSync: (m: number) => number;
    canUseWebGLScene: (cells: CellObj[]) => boolean;
    buildWebGLMultiboxRingData: (lists: unknown[], out: Float32Array, max: number) => number;
    strokeMultiboxRing: (ctx: SoftCtx, x: number, y: number, r: number, ring: RingOut) => void;
    drawTeammatesInd: (ctx: SoftCtx, x: number, y: number, r: number) => void;
    drawRings: (ctx: SoftCtx) => void;
    drawFBTracking: (ctx: unknown, players: unknown[], x: number, y: number) => void;
    drawPieChart: () => void;
    drawLegendWorldDeformedCanvasCell: (cell: CellObj, ctx: SoftCtx) => void;
    isLegendWorldMapDeformationVisible: () => boolean;
    preDrawCellsColors: () => void;
    drawMergeProgressRings: (ctx: unknown, cells: unknown[]) => void;
    drawSplitVectorGuide: () => void;
    drawBCursorTracking: (ctx: unknown, cells: unknown[], cx?: number, cy?: number) => void;
    drawBubbleCircles: (ctx: unknown, cells: unknown[], a: number, b: number, alpha: number, col: string) => void;
    _lmDrawGradBubble: (ctx: unknown, cell: { x: number; y: number; size: number }, ang: number, col: string, alpha: number) => void;
    drawRings_orig?: unknown;
    drawRings_line?: unknown;
    drawLineSplitGuide: (ctx: unknown) => void;
    getLegendWorldAttachedRenderPoint: (x: number, y: number, out?: Record<string, number>) => Record<string, number>;
    drawPostCellOverlays: (ctx: unknown) => void;
    drawMiscRings: () => void;
    drawCustomBackgrounds: (ctx: unknown) => void;
    drawHelpers: () => void;
    _lmGridRingsBatch: (dashed: boolean, players: unknown, off: number, color: string, alpha: number, mult: number, lw: number) => unknown;
    drawSplitRange: (...a: unknown[]) => unknown;
    drawDoubleSplitRange: (...a: unknown[]) => unknown;
    [k: string]: unknown;
}

/* ---------------- environment ---------------- */
const F = rendererFactory(src);
const D = new Function('return ' + F.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
const ds = D.defaultSettings, ms = D.defaultmapsettings;
function img(name: string, w: number, h: number): ImgLike { return { _id: nextId++, name, width: w, height: h, naturalWidth: w, naturalHeight: h, complete: true, color: colorFor(nextId * 13) }; }
const LM: LMObj = { cells: [], playerCells: [], playerCellsMulti: [], play: false, showCustomSkins: true, gameMode: ':ffa', hideSmallBots: false, indexedCells: {}, selected: null, time: 100000, arrowFB: null, cursorX: 0, cursorY: 0 };
const ogario = { viewScale: 1 };
const windowObj: WinObj = { teammatenicks: [], _lmTeammateNickSet: new Set(), LM_DPR: 1, legendmod5: {}, innerWidth: 240, innerHeight: 160, legendmod: LM };
/* an Array, as SpecialEffectPlayers in ogario.v4.js */
const SEP: string[] & Record<string, unknown> = [] as unknown as string[] & Record<string, unknown>;
const docStub = { createElement: () => new SoftCanvas(0, 0, 'txt') };
/* (the renderer makes its 1x1 CORS probe canvas with it, _lmMkClean) */
G.document = docStub;
const fbImage = img('fbBadge', 40, 40);
const application: AppObj = {
    customSkinsMap: {}, customSkinsCache: {},
    getCustomSkin(nick: string) { return (this.skins && this.skins[nick]) || null; },
    /* Cell.draw: getCustomSkin in two steps (the key also names a video skin) */
    customSkinKey(nick: string) { return this.skins && this.skins[nick] ? nick : null; },
    getCachedSkin(_cache: Record<string, ImgLike>, key: string) { return (this.skins && this.skins[key]) || null; },
    /* lmFbBadge touches the badge picture for the cache trim and loads a dropped one again (FB-1) */
    _lmTouchSkin() { }, loadSkin() { },
    setAutoHideCellInfo: new Function('ogario', 'return function ' + autoHideSrc.replace(/^setAutoHideCellInfo/, ''))(ogario) as (sz: number) => boolean
};
const env = { window: windowObj, LM, application, defaultSettings: ds, defaultmapsettings: ms, ogarcopythelb: {}, ogario };
G.SpecialEffectPlayers = SEP;
G._EAT_PULSE_MAGNITUDE = 0.08;
G._EAT_PULSE_DURATION = 150;
G._elDeathVisual = null;
G.dyinglight1load = 'no';
G._lmElTeamsActive = () => false;
const R = new Function('env', F.factory.replace(/^function \(env\) \{/, '').replace(/\}$/, ''))(env) as DrawRenderObj;
const TextClass = new Function('document', 'window', textClassSrc + '\nreturn irenderfromagario;')(docStub, windowObj) as new() => TextRaster;
const proto = new Function('env', 'var window = env.window, LM = env.LM, legendmod = env.LM, application = env.application, defaultSettings = env.defaultSettings,' +
    ' defaultmapsettings = env.defaultmapsettings, drawRender = env.drawRender, ogario = env.ogario, ogarcopythelb = env.ogarcopythelb, SpecialEffectPlayers = env.SEP,' +
    ' irenderfromagario = env.TextClass, _EAT_PULSE_DURATION = 150, _EAT_PULSE_MAGNITUDE = 0.08;' +
    ' function loadIconSpecialSkins(name) { if(window._testLoadSpecial)window._testLoadSpecial(name); } function checkVideos(url,nick,slot) { if(window._testCheckVideos)window._testCheckVideos(url,nick,slot); } function lmMultiboxControlledPlayer() { return 1; } function CellTimerTrigger() { }\n' +
    ringSrc + '\n' + labelHelpersSrc +
    'return {' + haveMethods.map((n) => n + ': ' + cellMethod(n)).join(',\n') + '};')(Object.assign({ drawRender: R, SEP, TextClass }, env)) as CellObj;
windowObj.iconSpecialSkinEffectsHat3 = img('hat', 64, 64);
/* drawn with a hue-rotate filter: an effect the GL text pass leaves to the overlay */
windowObj.iconSpecialSkinEffectsGladiator = img('gladiator', 64, 64);

/* renderer state */
/* the real selected-cell ring (the frame block calls it; stubbed by default) */
const realDrawRings = R.drawRings;
function stubRings(): void { }
const main = new SoftCanvas(0, 0, 'main'), glc = new SoftCanvas(0, 0, 'gl'), overlay = new SoftCanvas(0, 0, 'overlay');
Object.assign(R, {
    canvas: main, ctx: main.getContext(), overlayCanvas: overlay, overlayCtx: overlay.getContext(), glCanvas: glc,
    /* the PixiJS renderer, ready (its scene is the GL layer modelled below); no FX layer (fxOk
     * false): the marks over the cells go on the overlay; lost: its context loss (LOST) */
    _lmPixi: { state: 'ready', text: true, jelly: true, fxOk: false, lost: false },
    _lmPixiCan(this: DrawRenderObj) { return this._lmPixi && this._lmPixi.lost ? this.GLW.LOST : 0; },
    indicator: img('teamInd', 90, 50), heartIndicator: img('heartInd', 50, 50), smileIndicator: img('smileInd', 150, 150),
    isLegendWorldMapDeformationVisible: () => false, drawRings: stubRings, drawRMB() { }, drawViewPorts() { },
    drawFBTracking(ctx: SoftCtx, _players: unknown[], x: number, y: number) { ctx.drawImage(fbArrow, x - 10, y - 10, 20, 20); }
});
const fbArrow = img('fbArrow', 20, 20);
/* a quad of the GL text pass: the image painted on the GL layer at that place and alpha (the
 * texture cache and the GPU draw are not run here) */
R._lmGlMarkQuad = function (srcImg: unknown, x: number, y: number, w?: number, h?: number, _z?: number, a?: number): void {
    const g = glc.getContext(), p = g.globalAlpha;
    g.globalAlpha = a ?? 1;
    if (w === undefined) g.drawImage(srcImg as ImgLike, x, y); else g.drawImage(srcImg as ImgLike, x, y, w, h ?? 0);
    g.globalAlpha = p;
};
/* the multibox ring the text pass draws after a cell's FB badge / effect: the ring model on the
 * GL layer (the GPU draw is not run here) */
R._lmGlRingOne = function (c: CellObj): void {
    const ring = lmRing(c, c.size, R.scale);
    if (ring) R.strokeMultiboxRing(glc.getContext(), c.x, c.y, c.size, ring);
};
const realDeformed = R.drawLegendWorldDeformedCanvasCell;
/* Canvas2D cells: the test model painter; WebGL cells: the real cell.draw (its WebGL branch) */
R.drawLegendWorldDeformedCanvasCell = function (cell: CellObj, ctx: SoftCtx): void {
    if (cell._webglRendered) realDeformed.call(this, cell, ctx);
    else paintCellCanvas(cell, ctx, !!(R._lmFrameGL && R._lmLabelsOnFg(cell)));
};
/* the "Player 1 & 2" glow of the model (lmMbShadowColor: own cells while a unit plays): a disc
 * as far as the blur reaches (60 canvas pixels) under the body, in its own colour */
const glowCol = [0.98, 0.02, 0.97];
const glowModel = (c: CellObj): boolean => !!(ms.multiBoxShadow && LM.playerCellsMulti.length && ((c.spectator || 0) > 0 ? c.isPlayerCellMulti : c.isPlayerCell));

function setSettings(over?: { map?: Record<string, unknown>; set?: Record<string, unknown> }): void {
    const base = new Function('return ' + F.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
    for (const k of Object.keys(ms)) delete ms[k];
    Object.assign(ms, base.defaultmapsettings, {
        jellyPhisycs: true, renderBackend: 'auto', cellContours: false, transparentCells: false, transparentSkins: false, myTransparentSkin: false,
        spawnSpecialEffects: false, multiBoxShadow: false, customSkins: true, noNames: false, showMass: true, showChat: true, teammatesInd: true,
        FBTracking: false, cursorTracking: false, bubbleCursorTracker: false, autoHideNames: false, autoHideMass: false, hideMyName: false, hideMyMass: false,
        hideEnemiesMass: false, hideTeammatesNames: false, oppColors: false, oppRings: false, debug: false, namesStroke: false, massStroke: false
    }, over && over.map);
    Object.assign(ds, base.defaultSettings, { indicators: 'normal', textAlpha: 1, namesScale: 1, massScale: 3, skinsAlpha: 0.7 }, over && over.set);
}

let cellIds = 1;
function makeCell(o: Partial<CellObj>): CellObj {
    const c = Object.create(proto) as CellObj;
    Object.assign(c, {
        id: cellIds++, x: 0, y: 0, size: 50, targetNick: '', nick: '', color: '#888', skin: '', isPlayerCell: false, isPlayerCellMulti: false,
        isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, alpha: 0, redrawed: 0, _eatPulseTime: 0, margin: 0,
        chatCanvas: null, nickCanvas: null, massCanvas: null, mergeCanvas: null, mass: 0, scale: 1, redrawNick: true, redrawMass: true, redrawChat: true,
        pi2: 2 * Math.PI, virMassSize: 0, nickScale: 1, massScale: 3, strokeScale: 1, body: colorFor(nextId++ * 7), labelCol: colorFor(nextId++ * 11)
    }, o);
    return c;
}

/* ---- the Canvas2D order of cell.draw, with model bodies and labels ---- */
interface LabelFlags { on: boolean; nick?: boolean; mass?: boolean }
function labelFlags(c: CellObj): LabelFlags {
    if ((ms.noNames && !ms.showMass) || c._lmDrawNoText) return { on: false };
    let rec = false;
    if (!c.isPlayerCell && (rec = application.setAutoHideCellInfo(c.size)) && ms.autoHideNames && ms.autoHideMass) return { on: false };
    const node = ms.customSkins && LM.showCustomSkins && !c.isEjected ? application.getCustomSkin(c.targetNick) : null;
    return {
        on: true,
        nick: !(ms.noNames || (rec && ms.autoHideNames) || (c.isPlayerCell && ms.hideMyName) || (node && ms.hideTeammatesNames)),
        mass: !(!ms.showMass || (rec && ms.autoHideMass) || (c.isPlayerCell && ms.hideMyMass) || (ms.hideEnemiesMass && !c.isPlayerCell && !c.isVirus))
    };
}
function paintLabels(ctx: SoftCtx, c: CellObj, fl: LabelFlags): void {
    const f = Math.max(c.size * 0.3, 26) * (Number(ds.namesScale) || 1);
    if (fl.nick && c.targetNick && !c.isVirus) { const w = 0.6 * f * c.targetNick.length; ctx.box(c.x - w / 2, c.y - 0.7 * f, w, 1.4 * f, c.labelCol); }
    if (fl.mass && c.size > 40) {
        const mf = f * 0.85 * (Number(ds.massScale) || 3) / 3, t = String(~~(c.size * c.size / 100)), w = 0.6 * mf * t.length;
        ctx.box(c.x - w / 2, c.y + 0.7 * f, w, 1.4 * mf, c.labelCol);
    }
}
function paintSkin(ctx: SoftCtx, c: CellObj): ImgLike | null {
    const node = ms.customSkins && LM.showCustomSkins && !c.isEjected ? application.getCustomSkin(c.targetNick) : null;
    if (node) ctx.disc(c.x, c.y, c.size, node.color || colorFor(node._id || 0));
    return node;
}
const nullCtx = { drawImage() { } };
/* the player you control: 1, or the slot a check puts in window._lmTestCtl; the theme (ds) holds the
 * slot colours (lmMbSlotColor) */
const lmRing = new Function('window', 'defaultmapsettings', 'defaultSettings', 'function lmMultiboxControlledPlayer() { return window._lmTestCtl || 1; }\n' + ringSrc +
    '\nreturn typeof lmMultiboxRing === "function" ? lmMultiboxRing : function () { return null; };')(windowObj, ms, ds) as (c: Partial<CellObj>, r: number, sc: number) => RingOut | null;
/* realText: the cell's real nick / mass rasters (drawNick, drawMass), as the overlay has them
 * for a WebGL cell with an FB badge or effect; otherwise the label model of the GL layer */
function paintCellCanvas(c: CellObj, ctx: SoftCtx, realText: boolean): void {
    if ((LM.hideSmallBots && c.size <= 36) || c.invisible) return;
    ctx.save();
    const y = c.size;
    if (glowModel(c)) ctx.disc(c.x, c.y, y + 60 / (R.scale * (R.dpr || 1)), glowCol);
    ctx.disc(c.x, c.y, y, c.body);
    const pre = ctx.globalAlpha;
    if ((ms.transparentSkins && !(c.isPlayerCell && !ms.myTransparentSkin)) || (c.isPlayerCell && ms.myTransparentSkin && Number(ds.skinsAlpha) < 0.99)) ctx.globalAlpha *= Number(ds.skinsAlpha);
    const node = paintSkin(ctx, c);
    if (node && LM.gameMode != ':teams' && ms.FBTracking) {
        const k = application.customSkinsMap[c.targetNick + 'facebookskin'];
        const im = k && application.customSkinsCache[k + '_cached4'];
        if (im) ctx.drawImage(im, c.x - y / 2, c.y - y, y, y);
    }
    ctx.globalAlpha = pre;
    if (typeof SEP[c.targetNick] === 'string' && SEP[c.targetNick] && ms.customSkins && LM.showCustomSkins) c.drawSpecialSkin(ctx, y);
    const ring = lmRing(c, y, R.scale);
    if (ring) R.strokeMultiboxRing(ctx, c.x, c.y, y, ring);
    if (ms.teammatesInd && !c.isPlayerCell && y <= 800 && windowObj.teammatenicks && c.targetNick != '' && windowObj._lmTeammateNickSet.has(c.targetNick)) R.drawTeammatesInd(ctx, c.x, c.y, y);
    const fl = labelFlags(c);
    if (fl.on) {
        c.setDrawing(); c.setDrawingScale();
        if (Number(ds.textAlpha) != 1) ctx.globalAlpha *= Number(ds.textAlpha);
        if (fl.nick && c.setNick(c.targetNick)) c.drawNick(realText ? ctx : nullCtx);
        if (realText) {
            if (fl.mass && c.setMass(c.size)) c.drawMass(ctx);
        } else paintLabels(ctx, c, fl);
        /* the seconds merge timer after the mass (the real drawMerge, placed from the nick layout) */
        if (fl.mass && c.drawMerge && windowObj.ExternalScripts && windowObj.legendmod5.mergeTimer && c.setMass(c.size)) c.drawMerge(ctx);
    }
    /* the chat bubble last, on its own setting (not tied to the labels) */
    const ce = c.lmChatLine();
    if (ce) c.lmChatBubble(ctx, ce, fl.on, !!(fl.on && fl.nick && c.targetNick && !c.isVirus));
    ctx.restore();
}
interface ViewSpec { W: number; H: number; dpr: number; zoom: number; camX: number; camY: number; glOk?: boolean; batchFail?: boolean; cull?: number; fgLate?: boolean }
interface FrameRes { gl: boolean; shown: boolean; out: PixelBuffer; ref: PixelBuffer; d: { n: number; max: number; mismatch?: string }; ops: string[] }
function worldTransform(ctx: SoftCtx, s: ViewSpec): void {
    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    ctx.translate(s.W / 2, s.H / 2);
    ctx.scale(s.zoom, s.zoom);
    ctx.translate(-s.camX, -s.camY);
}
function drawable(c: CellObj): boolean { return !!(c && !c.invisible && !c.removed && !c.isFood && !(LM.hideSmallBots && c.size <= 36)); }

/* ---- one frame through the real frame block and late pass ---- */
const runFrameBlock = new Function('LM', 'defaultmapsettings', 'defaultSettings', 'drawRender', 'window', 'unifiedWebGLWorldOK', '_elEntranceRunning',
    '_elDeathVisual', '_deathParticles', '_getParticleBlob', 'application', frameSrc) as (...a: unknown[]) => void;
/* renderFrame: the Canvas2D reason before canUseWebGLScene and the frame count after the
 * WebGL world pass (absent in older versions) */
function frameLines(from: string, to: string): string | null {
    const i = src.indexOf(from);
    if (i < 0) return null;
    const j = src.indexOf(to, i);
    return j < 0 ? null : src.slice(i, j);
}
const whySrc = frameLines('/* the reason when canUseWebGLScene is not reached', 'var unifiedWebGLAllowed =');
const countSrc = frameLines('/* frames by renderer and Canvas2D reason', '/* whether this frame was drawn by WebGL');
const runWhy = whySrc ? new Function('defaultmapsettings', whySrc) as (m: Record<string, unknown>) => void : null;
const runCount = countSrc ? new Function('unifiedWebGLWorldOK', 'unifiedWebGLAllowed', countSrc) as (gl: boolean, allowed: boolean) => void : null;
const runLatePass = new Function('LM', 'window', '_lmPieOnOverlay', '_elDeathVisual', '_getParticleBlob', '_drawExpandingLandDeathSnapshotCell', '_lmPieX', lateSrc) as (...a: unknown[]) => void;
/* PX-63 / PX-64: the team pings (drawLmPings) and the death particles of renderFrame expire
 * before they paint, so a paint that throws (the second live one here) neither duplicates
 * entries nor leaves the list at its old length, and the save stack and alpha are restored */
{
    const now = 10000;
    const fakeDate = { now: () => now };
    const faultCtx = (failAt: number) => {
        let alpha = 0.75, depth = 0, draws = 0;
        const stack: number[] = [];
        const paint = () => { if (++draws === failAt) throw new Error('injected paint'); };
        return {
            get globalAlpha() { return alpha; },
            set globalAlpha(v: number) { if (v >= 0 && v <= 1) alpha = v; },
            get depth() { return depth; },
            save() { stack.push(alpha); depth++; },
            restore() { alpha = stack.pop() as number; depth--; },
            beginPath() { }, arc() { }, strokeText() { }, fillText() { },
            fill: paint, drawImage: paint
        };
    };
    const thrown = (f: () => void): boolean => { try { f(); } catch (e) { return (e as Error).message === 'injected paint'; } return false; };
    const p0 = src.indexOf('drawLmPings(fxCtx) {');
    const ping = p0 < 0 ? null : new Function('LM', 'Date', 'return ({' + block(src, p0) + '}).drawLmPings;') as (lm: unknown, d: unknown) => (this: unknown, c?: unknown) => void;
    const pings = [5000, 100, 3500, 5000, 200].map((age, i) => ({ x: i + 1, y: 0, time: now - age, label: 'x', color: '#ffffff' }));
    const a = faultCtx(2);
    const pingThrew = !!ping && thrown(() => ping({ _lmPings: pings }, fakeDate).call({
        ctx: a, scale: 1, pi2: Math.PI * 2, _elMapScratch: {},
        deformWorldPoint(x: number, y: number, out: { x: number; y: number }) { out.x = x; out.y = y; return out; }
    }));
    check('PX-63: a ping paint that throws keeps the pruned list (2,3,5), no duplicate, save depth 0 and alpha .75',
        pingThrew && pings.map((p) => p.x).join(',') === '2,3,5' && a.depth === 0 && a.globalAlpha === 0.75,
        pings.map((p) => p.x).join(',') + ' depth ' + a.depth + ' alpha ' + a.globalAlpha);
    const partSrc = frameLines('if (_deathParticles.length > 0) {', 'var _tMini =');
    const particle = partSrc ? new Function('_deathParticles', '_lmFxCtx', '_getParticleBlob', 'Date', partSrc) as (...a: unknown[]) => void : null;
    const parts = [500, 100, 250, 500, 30].map((age, i) => ({ x: i + 1, y: 0, vx: 3, vy: -2, r: 20, born: now - age, duration: 350, color: '#ffffff' }));
    const b = faultCtx(2);
    const partThrew = !!particle && thrown(() => particle(parts, b, () => ({}), fakeDate));
    check('PX-64: a death particle draw that throws keeps the pruned list (2,3,5), no duplicate, save depth 0 and alpha .75',
        partThrew && parts.map((p) => p.x).join(',') === '2,3,5' && b.depth === 0 && b.globalAlpha === 0.75,
        parts.map((p) => p.x).join(',') + ' depth ' + b.depth + ' alpha ' + b.globalAlpha);
}
/* PX-50: the dedicated background canvas of renderFrame (its real branch). A transform or a
 * drawCustomBackgrounds that throws still leaves the save stack at depth 0, the identity transform
 * and _lmBgDirty true (so the no-background branch clears it later), and the exception goes on to
 * the frame's catch. Every clear is at the identity over the canvas backing size, which a
 * fractional DPR (1.5 here: 667 x 501 CSS px, 1001 x 752 backing) makes differ from
 * canvasWidth * dpr; a clear that throws in the no-background branch leaves it dirty to retry */
{
    type M6 = [number, number, number, number, number, number];
    const bgCtx = (fail?: string) => {
        let m: M6 = [1, 0, 0, 1, 0, 0];
        const stack: M6[] = [], clears: string[] = [];
        const mul = (a: number, b: number, c: number, d: number, e: number, f: number): void => {
            const [A, B, C, D, E, F] = m;
            m = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
        };
        const thrower = (op: string): void => { if (fail === op) throw new Error('injected ' + op); };
        return {
            canvas: { width: 1001, height: 752 },
            get m(): M6 { return m; },
            get depth(): number { return stack.length; },
            clears,
            setTransform(a: number, b: number, c: number, d: number, e: number, f: number) { m = [a, b, c, d, e, f]; },
            save() { stack.push(m.slice() as M6); },
            restore() { const top = stack.pop(); if (top) m = top; },
            scale(x: number, y: number) { thrower('scale'); mul(x, 0, 0, y, 0, 0); },
            translate(x: number, y: number) { thrower('translate'); mul(1, 0, 0, 1, x, y); },
            clearRect(x: number, y: number, w: number, h: number) { thrower('clear'); clears.push([x, y, w, h].join() + '@' + m.join()); }
        };
    };
    type BgCtx = ReturnType<typeof bgCtx>;
    const bgSrc = framePhase('_lmFrameBackground');
    const bgRun = bgSrc ? new Function('defaultSettings', '_lmDl', 'lmDlBackground', 'legendmod', bgSrc) as
        (this: unknown, ds: unknown, dl: boolean, dlBg: () => unknown, lm: unknown) => void : null;
    const ident = (c: BgCtx): boolean => c.m.join() === '1,0,0,1,0,0';
    const fullClear = '0,0,1001,752@1,0,0,1,0,0';
    const run = (go: NonNullable<typeof bgRun>, custom: boolean, fail?: string, opts?: { stale?: boolean; dirty?: boolean }) => {
        const c = bgCtx(fail === 'draw' ? undefined : fail);
        if (opts && opts.stale) c.setTransform(2, 0, 0, 2, 7, 7);
        let seen: M6 | null = null, err = '';
        const R0 = {
            backgroundCtx: c, dpr: 1.5, canvasWidth: 667, canvasHeight: 501, camX: 100, camY: 50, scale: 0.8,
            _lmBgDirty: opts && opts.dirty !== undefined ? opts.dirty : false,
            drawCustomBackgrounds(g: BgCtx) { seen = g.m.slice() as M6; if (fail === 'draw') throw new Error('injected draw'); }
        };
        try { go.call(R0, { customBackground: custom }, false, () => null, {}); } catch (e) { err = (e as Error).message; }
        return { c, seen: seen as M6 | null, err, dirty: R0._lmBgDirty };
    };
    check('PX-50: renderFrame has the dedicated background branch', !!bgRun);
    if (bgRun) {
        const ok = run(bgRun, true);
        const s = ok.seen;
        check('PX-50: a background frame clears the 1001 x 752 backing at the identity (DPR 1.5), draws at DPR x camera x zoom, ends at depth 0 and identity, dirty',
            !ok.err && ok.c.clears.join('|') === fullClear && !!s && Math.abs(s[0] - 1.2) < 1e-12 && Math.abs(s[3] - 1.2) < 1e-12 &&
            Math.abs(s[4] - 1.5 * (667 / 2 - 80)) < 1e-9 && Math.abs(s[5] - 1.5 * (501 / 2 - 40)) < 1e-9 && ok.c.depth === 0 && ident(ok.c) && ok.dirty === true,
            JSON.stringify({ err: ok.err, clears: ok.c.clears, seen: s, depth: ok.c.depth, m: ok.c.m, dirty: ok.dirty }));
        for (const f of ['draw', 'translate', 'scale']) {
            const r = run(bgRun, true, f);
            check('PX-50: a ' + (f === 'draw' ? 'drawCustomBackgrounds' : f) + ' that throws reaches the frame\'s catch, leaves depth 0, the identity and _lmBgDirty true, after one backing-size clear',
                r.err === 'injected ' + f && r.c.depth === 0 && ident(r.c) && r.dirty === true && r.c.clears.join('|') === fullClear,
                JSON.stringify({ err: r.err, depth: r.c.depth, m: r.c.m, dirty: r.dirty, clears: r.c.clears }));
        }
        const stale = run(bgRun, true, undefined, { stale: true });
        const ss = stale.seen;
        check('PX-50: a transform left on the background canvas (x2, +7) is not compounded: the clear is at the identity, the draw at DPR x zoom',
            stale.c.clears.join('|') === fullClear && !!ss && Math.abs(ss[0] - 1.2) < 1e-12 && ident(stale.c),
            JSON.stringify({ clears: stale.c.clears, seen: ss }));
        const off = run(bgRun, false, undefined, { stale: true, dirty: true });
        const again = run(bgRun, false, undefined, { dirty: false });
        check('PX-50: no background: one clear at the identity over the backing size, then _lmBgDirty false and no clear the next frame',
            !off.err && off.c.clears.join('|') === fullClear && off.dirty === false && again.c.clears.length === 0 && again.dirty === false,
            JSON.stringify({ clears: off.c.clears, dirty: off.dirty, next: again.c.clears }));
        const failClr = run(bgRun, false, 'clear', { dirty: true });
        check('PX-50: no background and a clear that throws: _lmBgDirty stays true so the next frame clears again',
            failClr.err === 'injected clear' && failClr.dirty === true, JSON.stringify({ err: failClr.err, dirty: failClr.dirty }));
    }
}
function frame(s: ViewSpec): FrameRes {
    oplog.length = 0;
    const pw = Math.round(s.W * s.dpr), ph = Math.round(s.H * s.dpr);
    windowObj.LM_DPR = s.dpr; ogario.viewScale = s.zoom;
    Object.assign(R, { canvasWidth: s.W, canvasHeight: s.H, dpr: s.dpr, scale: s.zoom, camX: s.camX, camY: s.camY });
    if (main.width !== pw || main.height !== ph) { main.width = pw; main.height = ph; glc.width = pw; glc.height = ph; }
    /* resizeCanvas sizes the overlay at start; later size changes are left to the frame code */
    if (!overlay.width) { overlay.width = pw; overlay.height = ph; }
    oplog.length = 0;
    const mctx = main.getContext(), gctx = glc.getContext();
    mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.clearRect(0, 0, pw, ph);
    gctx.setTransform(1, 0, 0, 1, 0, 0); gctx.clearRect(0, 0, pw, ph);
    oplog.length = 0;
    mctx.save(); worldTransform(mctx, s);
    for (const c of LM.cells) c._webglRendered = false;
    if (runWhy) runWhy.call(R, ms);
    /* batchFail: allowed, but drawPixiCellScene failed (Canvas2D frame) */
    const allowed = s.glOk !== false && !!R._lmPixi && R.canUseWebGLScene(LM.cells);
    const gl = allowed && !s.batchFail;
    if (gl) {
        /* the GL layer: bodies and labels in cell order */
        gctx.save(); worldTransform(gctx, s);
        /* the GL batch leaves out bodies outside the view and 200 around it, as
         * the cell packers (cell.draw then draws them in its Canvas2D branch) */
        const cull = s.cull != null ? s.cull : 200;
        const vx = s.W / 2 / s.zoom + cull, vy = s.H / 2 / s.zoom + cull;
        for (const c of LM.cells) {
            if (!drawable(c)) continue;
            if (c.x + c.size < s.camX - vx || c.x - c.size > s.camX + vx || c.y + c.size < s.camY - vy || c.y - c.size > s.camY + vy) continue;
            /* and the glowing own cells (_lmCellGlow: cell.draw draws them on the overlay) */
            if ((c._lmGlowFg || 0) > 0 && c._lmGlowFg === R._glSkinFrame) continue;
            c._webglRendered = true;
            gctx.disc(c.x, c.y, c.size, c.body);
            const pre = gctx.globalAlpha;
            if ((ms.transparentSkins && !(c.isPlayerCell && !ms.myTransparentSkin)) || (c.isPlayerCell && ms.myTransparentSkin && Number(ds.skinsAlpha) < 0.99)) gctx.globalAlpha *= Number(ds.skinsAlpha);
            paintSkin(gctx, c);
            gctx.globalAlpha = pre;
            /* the GL ring and text passes leave out the cells whose ring and labels cell.draw
             * puts on the overlay (above their FB badge / effect) */
            const fg = R._lmLabelsOnFg && R._lmLabelsOnFg(c);
            /* the FB badge, special effect and then the multibox ring of the GL text pass (the
             * real _lmGlMarks 0 and drawSpecialSkin); s.fgLate: after the labels (wrong order,
             * to show the comparison sees it) */
            const fgOk = !fg && !!R._lmGlMarks && c._lmFgOk === R._glSkinFrame;
            if (fgOk && !s.fgLate) R._lmGlMarks(c, 0);
            const ring = fg || fgOk ? null : lmRing(c, c.size, R.scale);
            if (ring) R.strokeMultiboxRing(gctx, c.x, c.y, c.size, ring);
            /* the teammate indicator and chat bubble of the GL text pass: the real _lmGlMarks
             * (and the Canvas2D code it runs), its quads painted here (_lmGlMarkQuad), before
             * and after the cell's labels */
            const mk = !fg && !!R._lmGlMarks && c._lmMkOk === R._glSkinFrame;
            if (mk) R._lmGlMarks(c, 1);
            gctx.globalAlpha = pre * (ds.textAlpha != null ? Number(ds.textAlpha) : 1);
            const fl = labelFlags(c);
            if (fl.on && !fg) paintLabels(gctx, c, fl);
            gctx.globalAlpha = pre;
            if (fgOk && s.fgLate) R._lmGlMarks(c, 0);
            /* the merge timer of the GL text pass: the real _lmGlMerge (and drawMerge) */
            if (!fg && R._lmGlMerge && c._lmMgOk === R._glSkinFrame) R._lmGlMerge(c);
            if (mk) R._lmGlMarks(c, 2);
        }
        gctx.restore();
    }
    if (runCount) runCount.call(R, gl, allowed);
    runFrameBlock.call(R, LM, ms, ds, R, windowObj, gl, false, G._elDeathVisual, [], null, application);
    mctx.restore();
    runLatePass.call(R, LM, windowObj, false, null, null, null, null);
    const shown = overlay.style.display === 'block';
    const out = composite([main, gl ? glc : null, shown ? overlay : null], pw, ph);
    /* reference: the same scene in Canvas2D order */
    const ref = new SoftCanvas(pw, ph, 'ref'), rctx = ref.getContext();
    worldTransform(rctx, s);
    for (const c of LM.cells) if (drawable(c)) paintCellCanvas(c, rctx, !!(gl && R._lmLabelsOnFg && R._lmLabelsOnFg(c)));
    /* drawRings: after the whole cell pass, over every cell */
    if (R.drawRings !== stubRings) R.drawRings(rctx);
    if ((LM.play || LM.playerCellsMulti.length) && ms.FBTracking && LM.arrowFB && LM.arrowFB[0] && LM.arrowFB[0].visible && LM.arrowFB[0].seq === (LM._connectSeq || 0)) R.drawFBTracking(rctx, LM.playerCells, LM.arrowFB[0].x, LM.arrowFB[0].y);
    const ops = oplog.slice();
    return { gl, shown, out, ref: composite([ref], pw, ph), d: diff(out, composite([ref], pw, ph)), ops };
}
function scene(cells: CellObj[]): void { LM.cells = cells.slice().sort((a, b) => a.size - b.size || a.id - b.id); }
function team(nicks: string[]): void { windowObj.teammatenicks = nicks.slice(); windowObj._lmTeammateNickSet = new Set(nicks); }
function chat(nick: string, ago?: number): void { R._chatLookup = new Map([[nick, { message: 'hello there', time: LM.time - (ago == null ? 3000 : ago) }]]); }
function reset(): void { setSettings(); team([]); if (R._lmPixi) R._lmPixi.fxOk = false; R._chatLookup = new Map(); for (const k of Object.keys(SEP)) Reflect.deleteProperty(SEP, k); application.customSkinsMap = {}; application.customSkinsCache = {}; application.skins = {}; LM.play = false; LM.arrowFB = null; }
const S1: ViewSpec = { W: 240, H: 160, dpr: 1, zoom: 1, camX: 0, camY: 0 };
/* overlay calls of a frame: cleared before its first mark, never after it */
function orderOk(ops: string[]): boolean {
    const first = ops.findIndex((o) => /^overlay:draw:/.test(o));
    if (first < 0) return false;
    const lastClear = ops.reduce((k, o, i) => (o === 'overlay:clear' || o === 'overlay:resize') ? i : k, -1);
    return lastClear < first;
}
const marks = (res: FrameRes, im: ImgLike): number => marked(res.out, im.color!);

console.log('methods from ogario.v4.js: ' + haveMethods.join(', '));
{
    const labelSrc = haveMethods.map((n) => cellMethod(n)).join('\n');
    check('the label methods\' closure helpers are read from the source (lmBubbleLine, labelPainter)',
        (!/\blmBubbleLine\(/.test(labelSrc) || /function lmBubbleLine\(/.test(labelHelpersSrc)) &&
        (!/\blabelPainter\./.test(labelSrc) || /var labelPainter = /.test(labelHelpersSrc)), labelHelpersSrc || 'none found');
}

/* ---- teammate indicator only ---- */
reset(); team(['mate']);
scene([makeCell({ x: -20, y: 30, size: 40, targetNick: 'mate' }), makeCell({ x: 90, y: -50, size: 25, targetNick: 'zz' })]);
let r = frame(S1);
check('teammate only: WebGL frame', r.gl);
check('teammate only: the indicator survives the frame', marks(r, R.indicator) > 0, 'ind px ' + marks(r, R.indicator) + ' order ' + r.ops.filter((o) => /^overlay/.test(o)).join(' > '));
check('teammate only: drawn by the GL text pass at the cell\'s depth, no overlay', !r.shown && r.ops.includes('gl:draw:teamInd') && !r.ops.includes('overlay:draw:teamInd'), r.ops.filter((o) => /teamInd|^overlay/.test(o)).join(' > '));
check('teammate only: pixels equal the Canvas2D order', r.d.n === 0, r.d.n + ' px, max ' + r.d.max.toFixed(3));
r = frame(S1);
check('teammate only, next frame: still equal (no stale marks, no double draw)', r.gl && r.d.n === 0, r.d.n + ' px');

/* ---- chat bubble only ---- */
reset(); chat('talk');
const talker = makeCell({ x: 10, y: -10, size: 60, targetNick: 'talk' });
scene([talker, makeCell({ x: -90, y: 40, size: 30, targetNick: 'b' })]);
r = frame(S1);
check('chat only, first frame of a line: WebGL (the GL text pass lays the bubble out itself), equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
r = frame(S1);
const chatCol = talker.chatCanvas && talker.chatCanvas.txtCanvas ? talker.chatCanvas.txtCanvas.color : [9, 9, 9];
check('chat only, next frame: WebGL, the bubble survives on the GL layer', r.gl && marked(r.out, chatCol) > 0 && !r.shown, 'gl ' + r.gl + ' chat px ' + marked(r.out, chatCol) + ' shown ' + r.shown);
check('chat only: pixels equal the Canvas2D order', r.d.n === 0, r.d.n + ' px, max ' + r.d.max.toFixed(3));
setSettings({ set: { textAlpha: 0.6 } });
r = frame(S1);
check('chat with textAlpha 0.6: same alpha as Canvas2D', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px, max ' + r.d.max.toFixed(3));
setSettings({ map: { showMass: false } });
r = frame(S1);
check('chat with mass labels off: the bubble stays (its own setting), WebGL, equal', r.gl && marked(r.out, chatCol) > 0 && r.d.n === 0, 'gl ' + r.gl + ' chat px ' + marked(r.out, chatCol) + ' ' + r.d.n + ' px');
setSettings({ map: { showMass: false, noNames: true } });
r = frame(S1);
check('chat with names and mass off: the bubble stays, WebGL, equal', r.gl && marked(r.out, chatCol) > 0 && r.d.n === 0, 'gl ' + r.gl + ' chat px ' + marked(r.out, chatCol) + ' ' + r.d.n + ' px');
setSettings({ map: { showChat: false } });
r = frame(S1);
check('showChat off: no bubble in either renderer, WebGL, equal', r.gl && marked(r.out, chatCol) === 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');

/* ---- FB friend badge ---- */
const why = (): string => R.GLW_IDS ? R.GLW_IDS[R._lmGlWhy] : '-';
const fgOps = (res: FrameRes): string[] => res.ops.filter((o) => /^overlay:(draw|stroke)/.test(o)).map((o) => o.replace(/^overlay:(draw:)?/, ''));
const glOps = (res: FrameRes): string[] => res.ops.filter((o) => /^gl:(draw|stroke)/.test(o)).map((o) => o.replace(/^gl:(draw:)?/, ''));
/* drawn by the GL text pass: nothing on the overlay, not drawn on the main canvas */
const onGl = (res: FrameRes, name: string): boolean => !res.shown && glOps(res).includes(name) && !fgOps(res).length && !res.ops.includes('main:draw:' + name);
reset(); setSettings({ map: { FBTracking: true } });
application.customSkinsMap = { friendfacebookskin: 'fbk' }; application.customSkinsCache = { fbk_cached4: fbImage };
application.skins = { friend: img('friendSkin', 64, 64) };
const friend = makeCell({ x: 0, y: 0, size: 70, targetNick: 'friend' });
scene([friend]);
r = frame(S1);
check('FB badge: WebGL frame, badge visible, pixels equal the Canvas2D order (badge under the nick and mass)', r.gl && marks(r, fbImage) > 0 && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') badge px ' + marks(r, fbImage) + ' ' + r.d.n + ' px');
check('  badge drawn by the GL text pass (no overlay, cell.draw leaves it out), the labels stay on the GL layer', onGl(r, 'fbBadge') && !R._lmLabelsOnFg(friend) && R._lmGlFgDone(friend),
    glOps(r).join(' ') + ' | ' + fgOps(r).join(' ') + ' shown ' + r.shown);
{
    /* sensitivity: the badge drawn after the cell's labels covers its nick */
    const bad = frame(Object.assign({}, S1, { fgLate: true }));
    check('  (the comparison sees it when the badge is drawn over the nick)', bad.gl && bad.d.n > 0, bad.d.n + ' px');
}
r = frame(S1);
check('FB badge, next frame: equal (none left over, none drawn twice)', r.gl && r.d.n === 0 && onGl(r, 'fbBadge') && glOps(r).filter((o) => o === 'fbBadge').length === 1, r.d.n + ' px ' + glOps(r).join(' '));
{
    /* a badge that is not CORS-clean would taint the text canvas: it keeps the overlay */
    const keepImg = application.customSkinsCache.fbk_cached4, dirty = img('fbDirty', 40, 40);
    dirty.tainted = true;
    application.customSkinsCache.fbk_cached4 = dirty;
    const g = frame(S1);
    check('  a badge that is not CORS-clean: WebGL, on the overlay as before (badge, nick, mass), never on the GL layer, equal',
        g.gl && g.d.n === 0 && fgOps(g).join(' ') === 'fbDirty txt txt' && !glOps(g).includes('fbDirty'), g.d.n + ' px ' + fgOps(g).join(' ') + ' | ' + glOps(g).join(' '));
    application.customSkinsCache.fbk_cached4 = keepImg;
}
setSettings({ map: { FBTracking: true }, set: { textAlpha: 0.6 } });
r = frame(S1);
check('FB badge with textAlpha 0.6: labels with the same alpha, drawn once, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px, max ' + r.d.max.toFixed(3));
setSettings({ map: { FBTracking: true, transparentSkins: true } });
r = frame(S1);
check('FB badge with transparent skins (jelly on): WebGL, badge with the skin alpha as Canvas2D, equal', r.gl && marks(r, fbImage) > 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
setSettings({ map: { FBTracking: true, transparentSkins: true, jellyPhisycs: false } });
r = frame(S1);
check('  jelly off (fixed circles keep the old alpha rule): Canvas2D, reason "alpha", equal', !r.gl && why() === 'alpha' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
/* cell contours: the PixiJS meshes stroke the bodies themselves (glbatch.js compares their pixels
 * with Canvas2D), so they keep WebGL; jelly without its ring table stays on Canvas2D (the circle
 * shader always has u_contour) */
for (const jelly of [true, false]) {
    setSettings({ map: { cellContours: true, jellyPhisycs: jelly } });
    R.glJellyDrawRings = new Int32Array(8);
    const withRes = R.canUseWebGLScene(LM.cells), whyWith = why();
    Reflect.deleteProperty(R, 'glJellyDrawRings');
    const without = R.canUseWebGLScene(LM.cells), whyWithout = why();
    check('cell contours (jelly ' + (jelly ? 'on' : 'off') + '): WebGL; Canvas2D (reason "contours") only for jelly without its ring table',
        withRes && whyWith === 'webgl' && (jelly ? !without && whyWithout === 'contours' : without && whyWithout === 'webgl'), whyWith + ' / ' + whyWithout);
}
/* cell shadows: Canvas2D (reason "cellShadows") while cell.draw's shadow paints something;
 * WebGL when the canvas would paint none (a fully transparent colour, or blur 0 and no offset) */
{
    const cases: Array<[Record<string, unknown>, boolean]> = [
        [{}, false], [{ cellShadowColor: 'rgba(0,0,0,0)' }, true], [{ cellShadowColor: 'transparent' }, true], [{ cellShadowColor: '#0000' }, true],
        [{ cellShadowColor: '#000000ff' }, false], [{ cellShadowColor: '#00000000' }, true], [{ cellShadowColor: 'hsla(0, 0%, 0%, 0%)' }, true],
        [{ cellShadowColor: 'rgb(0 0 0 / 0)' }, true], [{ cellShadowColor: 'rgba(0,0,0,0.01)' }, false], [{ cellShadowColor: '' }, false], [{ cellShadowColor: 'bogus(0)' }, false],
        [{ cellShadowBlur: 0, cellShadowOffsetX: 0, cellShadowOffsetY: 0 }, true], [{ cellShadowBlur: '0', cellShadowOffsetX: '0', cellShadowOffsetY: 0 }, true],
        [{ cellShadowBlur: 0, cellShadowOffsetX: 0, cellShadowOffsetY: 3 }, false], [{ cellShadowBlur: 0, cellShadowOffsetX: -2, cellShadowOffsetY: 0 }, false],
        [{ cellShadowBlur: 5, cellShadowOffsetX: 0, cellShadowOffsetY: 0 }, false], [{ cellShadowBlur: '', cellShadowOffsetX: 0, cellShadowOffsetY: 0 }, false]
    ];
    const bad: string[] = [];
    for (const [set, gl] of cases) {
        setSettings({ map: { showCellShadows: true }, set });
        const ok = R.canUseWebGLScene(LM.cells), w = why();
        if (ok !== gl || w !== (gl ? 'webgl' : 'cellShadows')) bad.push(JSON.stringify(set) + ' -> ' + w);
    }
    setSettings({ map: { showCellShadows: false }, set: { cellShadowBlur: 20 } });
    const off = R.canUseWebGLScene(LM.cells), wOff = why();
    check('cell shadows: Canvas2D (reason "cellShadows") only when the canvas shadow paints something (colour alpha > 0 and a blur or offset); off: WebGL',
        bad.length === 0 && off && wOff === 'webgl', bad.join('; ') + ' / off ' + wOff);
    /* a virus with Virus glow: cell.draw keeps the shadow offsets under the glow colour and
     * blur, so a transparent shadow colour still shifts its glow (the GL band is not shifted) */
    const keep = LM.cells, vir = makeCell({ x: 40, y: 20, size: 100, isVirus: true });
    LM.cells = keep.concat([vir]);
    const vbad: string[] = [];
    const vcases: Array<[Record<string, unknown>, boolean, boolean]> = [[{ cellShadowColor: 'transparent' }, true, false], [{ cellShadowColor: 'transparent', cellShadowOffsetX: 0, cellShadowOffsetY: 0 }, true, true],
        [{ cellShadowColor: 'transparent' }, false, true], [{ cellShadowBlur: 0, cellShadowOffsetX: 0, cellShadowOffsetY: 0 }, true, true]];
    for (const [set, glow, gl] of vcases) {
        setSettings({ map: { showCellShadows: true, virusGlow: glow }, set });
        const ok = R.canUseWebGLScene(LM.cells), w = why();
        if (ok !== gl || w !== (gl ? 'webgl' : 'cellShadows')) vbad.push(JSON.stringify(set) + ' glow ' + glow + ' -> ' + w);
    }
    LM.cells = keep;
    check('  a virus with Virus glow and a transparent shadow colour: Canvas2D while an offset shifts its glow; WebGL without offset or glow',
        vbad.length === 0, vbad.join('; '));
}
setSettings({ map: { FBTracking: true } });
LM.gameMode = ':teams';
r = frame(S1);
check('FB badge in agar.io Teams: WebGL (no "teams" reason any more), no badge as in Canvas2D, equal', r.gl && marks(r, fbImage) === 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
LM.gameMode = ':ffa';
application.skins = {};
r = frame(S1);
check('FB friend without a custom skin: no badge in Canvas2D, none in WebGL, labels stay on the GL layer', r.gl && marks(r, fbImage) === 0 && !(R._lmLabelsOnFg && R._lmLabelsOnFg(friend)) && r.d.n === 0, 'gl ' + r.gl);
application.skins = { friend: img('friendSkin', 64, 64) };
/* overlapping cells */
scene([friend, makeCell({ x: 20, y: -80, size: 72, targetNick: 'cover' })]);
r = frame(S1);
check('later bigger cell over the badge: WebGL, it covers the GL badge as in Canvas2D, equal', r.gl && marks(r, fbImage) > 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
scene([friend, makeCell({ x: 0, y: 105, size: 72, targetNick: 'low' })]);
r = frame(S1);
check('later bigger cell over the cell\'s labels: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
scene([makeCell({ x: 25, y: -45, size: 30, targetNick: 'under' }), friend]);
r = frame(S1);
check('earlier smaller cell under the badge: WebGL, badge and labels above it, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
/* multibox ring: over the badge, under the labels (the PixiJS ring meshes: its FX layer, fxOk) */
strokes.on = true; windowObj.legendmod = LM; LM.multiBoxPlayerExists = true; R._lmPixi!.fxOk = true;
setSettings({ map: { FBTracking: true } });
friend.isPlayerCell = true;
scene([friend]);
r = frame(S1);
check('FB badge on an own cell with a multibox ring: WebGL, badge > ring in the GL text pass (labels after them), equal', r.gl && onGl(r, 'fbBadge') && glOps(r).join(' ') === 'fbBadge stroke' && r.d.n === 0,
    'gl ' + r.gl + ' ' + why() + ' ' + glOps(r).join(' ') + ' | ' + fgOps(r).join(' ') + ' ' + r.d.n + ' px');
{
    const bad = frame(Object.assign({}, S1, { fgLate: true }));
    check('  (the comparison sees a ring drawn before the badge)', bad.d.n > 0, bad.d.n + ' px');
    frame(S1);
    friend._webglRendered = true;
    const d9 = new Float32Array(64);
    check('  the GL ring pass leaves that cell out, the text pass gets the same ring instance (_lmMbRingPut)',
        R.buildWebGLMultiboxRingData([LM.cells], d9, 4) === 0 && R._lmMbRingPut(friend, d9, 0) === true && d9[2] === friend.size && d9[0] === friend.x, Array.from(d9.subarray(0, 9)).join(','));
    /* a frame where it has no GL badge: back in the ring pass */
    R._glSkinFrame++;
    check('  a frame where the cell has no GL badge: in the ring pass again', R.buildWebGLMultiboxRingData([LM.cells], d9, 4) === 1);
}
/* the ring: only on the player you control (player 1 here), 6% of the radius, in that player's
 * colour (Theme > Basic theming mbRingColorP1..P6 through lmMbSlotColor, the default when unset or
 * invalid); old gameplay ring settings do nothing */
(function () {
    const keep = Object.assign({}, ms), keepC = ds.mbRingColorP1;
    const defs = new Function(ringSrc + '\nreturn LM_MB_RING_DEFAULT_COLORS;')() as Record<number, string>;
    check('slot colours: the theme defaults are the ring defaults (P1-P6)',
        [1, 2, 3, 4, 5, 6].every((n) => typeof ds['mbRingColorP' + n] === 'string' && ds['mbRingColorP' + n] === defs[n]), JSON.stringify(defs));
    Object.assign(ms, { mbRingsP1: false, mbRingsP2: true, mbRingSizeP1: 50, mbRingColorP1: '#000000' });
    const own = Object.assign({}, lmRing({ isPlayerCell: true }, 100, 1)), unit = lmRing({ spectator: 1, isPlayerCellMulti: true }, 100, 1);
    LM.multiBoxPlayerExists = false;
    const solo = lmRing({ isPlayerCell: true }, 100, 1);
    LM.multiBoxPlayerExists = true;
    /* another player controlled: player 1's cells have no ring */
    windowObj._lmTestCtl = 2;
    const other = lmRing({ isPlayerCell: true }, 100, 1);
    windowObj._lmTestCtl = 0;
    /* a colour of the player's choice, then a #rgb one, then invalid stored values */
    ds.mbRingColorP1 = '#123abc';
    const custom = lmRing({ isPlayerCell: true }, 100, 1)!.color;
    ds.mbRingColorP1 = '#a0b';
    const short = lmRing({ isPlayerCell: true }, 100, 1)!.color;
    const bad = ['red', 'rgba(1,2,3,1)', '#12345', '#fff" x="', 5, null, undefined].map((v) => { ds.mbRingColorP1 = v; return lmRing({ isPlayerCell: true }, 100, 1)!.color; });
    ds.mbRingColorP1 = keepC;
    Object.keys(ms).forEach((k) => { if (!(k in keep)) delete ms[k]; });
    Object.assign(ms, keep);
    check('multibox ring: on the player you control only, its default colour and fixed width; none without multibox',
        own.player === 1 && own.color === '#FF2FD6' && Math.abs(own.width - 6) < 1e-9 && unit === null && solo === null && other === null, JSON.stringify([own, unit, solo, other]));
    check('multibox ring: the colour chosen in the theme (#rgb as #rrggbb), the default for an invalid stored value',
        custom === '#123abc' && short === '#aa00bb' && bad.every((c) => c === '#FF2FD6'), JSON.stringify([custom, short, bad]));
    /* the WebGL ring instance takes the chosen colour, parsed once per colour, and follows a change */
    friend.isPlayerCell = true;
    const d9 = new Float32Array(9), rgb = (): string => Array.from(d9.subarray(4, 7)).map((v) => Math.round(v * 255)).join(',');
    R._glSkinFrame++;
    ds.mbRingColorP1 = '#102030';
    const put1 = R._lmMbRingPut(friend, d9, 0), c1 = rgb();
    ds.mbRingColorP1 = '#405060';
    const put2 = R._lmMbRingPut(friend, d9, 0), c2 = rgb();
    ds.mbRingColorP1 = keepC;
    const put3 = R._lmMbRingPut(friend, d9, 0), c3 = rgb();
    check('multibox ring (WebGL instance): the chosen colour, a change shown at once, back to the default',
        put1 && put2 && put3 && c1 === '16,32,48' && c2 === '64,80,96' && c3 === '255,47,214', [c1, c2, c3].join(' | '));
})();
friend._webglRendered = false; friend.isPlayerCell = false; strokes.on = false; LM.multiBoxPlayerExists = false;
/* high DPI, resize */
setSettings({ map: { FBTracking: true } });
const S4: ViewSpec = { W: 200, H: 140, dpr: 2, zoom: 0.8, camX: 10, camY: 5 };
scene([friend]);
r = frame(S4);
check('FB badge at DPR 2, zoom 0.8: WebGL, equal', r.gl && marks(r, fbImage) > 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px, max ' + r.d.max.toFixed(3));
r = frame(Object.assign({}, S4, { W: 230, H: 120 }));
check('FB badge, resized frame: WebGL, badge on the GL layer, equal', r.gl && onGl(r, 'fbBadge') && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
/* WebGL > Canvas2D > WebGL */
const b1 = frame(S1), b2 = frame(Object.assign({}, S1, { glOk: false })), b3 = frame(S1);
check('FB badge, WebGL > Canvas2D > WebGL: every frame equal, badge once', b1.gl && !b2.gl && b3.gl && b1.d.n === 0 && b2.d.n === 0 && b3.d.n === 0 && onGl(b3, 'fbBadge') &&
    glOps(b3).filter((o) => o === 'fbBadge').length === 1, [b1.d.n, b2.d.n, b3.d.n].join('/') + ' ' + glOps(b3).join(' '));

/* ---- FB arrow ---- */
reset(); setSettings({ map: { FBTracking: true } });
LM.play = true; LM.arrowFB = [{ x: 60, y: -30, visible: true, seq: 0 }];
scene([makeCell({ x: 0, y: 0, size: 50, targetNick: 'me' })]);
r = frame(S1);
check('FB arrow: WebGL frame, arrow on the overlay survives the late pass, equal', r.gl && r.shown && marks(r, fbArrow) > 0 && r.d.n === 0, 'gl ' + r.gl + ' arrow px ' + marks(r, fbArrow) + ' ' + r.d.n + ' px');
/* AP-17: opcode 160 stores the connection (_connectSeq) on the arrow; one of an older
 * connection is not drawn (WebGL and Canvas2D), one of this connection is */
LM._connectSeq = 3; LM.arrowFB = [{ x: 60, y: -30, visible: true, seq: 2 }];
r = frame(S1);
check('FB arrow: older connection, WebGL frame: no arrow', r.gl && marks(r, fbArrow) === 0 && !R._glFbArrowActive && r.d.n === 0, 'gl ' + r.gl + ' arrow px ' + marks(r, fbArrow));
r = frame(Object.assign({}, S1, { glOk: false }));
check('FB arrow: older connection, Canvas2D frame: no arrow', !r.gl && marks(r, fbArrow) === 0 && r.d.n === 0, 'gl ' + r.gl + ' arrow px ' + marks(r, fbArrow));
LM.arrowFB[0].seq = 3;
r = frame(S1);
check('FB arrow: this connection, WebGL frame: drawn', r.gl && r.shown && !!R._glFbArrowActive && marks(r, fbArrow) > 0 && r.d.n === 0, 'gl ' + r.gl + ' arrow px ' + marks(r, fbArrow));
r = frame(Object.assign({}, S1, { glOk: false }));
check('FB arrow: this connection, Canvas2D frame: drawn', !r.gl && marks(r, fbArrow) > 0 && r.d.n === 0, 'gl ' + r.gl + ' arrow px ' + marks(r, fbArrow));
LM.play = false; LM.arrowFB = null; delete LM._connectSeq;
/* the minimap's friend dot (the real block of the minimap draw): the same connection rule */
{
    const mi = src.indexOf('if (LM.arrowFB && LM.arrowFB[0]) {'), mj = src.indexOf('/* optional own trail: a point every 500 ms', mi);
    const mmBlock = new Function('LM', 'application', 'defaultSettings', 'r', 'l', 'n', src.slice(mi, mj)) as (lm: unknown, app: unknown, ds: unknown, r: number, l: number, n: number) => void;
    const mmDots = (lm: unknown): Array<string | [string, unknown, unknown?]> => {
        const ops: Array<string | [string, unknown, unknown?]> = [], c = { save() { }, restore() { }, beginPath() { }, closePath() { }, stroke() { }, strokeText() { }, arc(x: number, y: number) { ops.push(['arc', x, y]); }, fill() { ops.push('fill'); }, fillText(t: string) { ops.push(['text', t]); } };
        mmBlock.call({ miniMapCtx: c, pi2: 2 * Math.PI }, lm, { top5: [] }, { miniMapMyCellSize: 5, miniMapMyCellStrokeSize: 1, miniMapNickStrokeSize: 0, miniMapTeammatesSize: 5, miniMapNickSize: 9 }, 100, 100, 0.01);
        return ops;
    };
    const old = mmDots({ _connectSeq: 3, arrowFB: [{ x: 60, y: -30, nick: 'pal', visible: true, seq: 2 }] });
    const cur = mmDots({ _connectSeq: 3, arrowFB: [{ x: 60, y: -30, nick: 'pal', visible: true, seq: 3 }] });
    const first = mmDots({ arrowFB: [{ x: 60, y: -30, nick: 'pal', visible: true, seq: 0 }] });
    check('FB arrow, minimap: older connection, no dot', mi > 0 && mj > mi && old.length === 0, JSON.stringify(old));
    check('FB arrow, minimap: this connection, dot and nick', cur.some((o) => Array.isArray(o) && o[0] === 'arc') && cur.some((o) => Array.isArray(o) && o[0] === 'text' && String(o[1]).indexOf('pal') >= 0) && first.some((o) => Array.isArray(o) && o[0] === 'arc'), JSON.stringify(cur));
}

/* ---- special effects only ---- */
reset(); SEP.hatter = 'Hat';
const hatter = makeCell({ x: 0, y: 10, size: 50, targetNick: 'hatter' });
scene([hatter]);
r = frame(S1);
const hat = windowObj.iconSpecialSkinEffectsHat3!;
check('special effect: WebGL frame, hat visible, equal (under the cell\'s nick as in Canvas2D)', r.gl && marks(r, hat) > 0 && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') hat px ' + marks(r, hat) + ' ' + r.d.n + ' px');
check('  hat drawn by the GL text pass, labels on the GL layer', onGl(r, 'hat') && !R._lmLabelsOnFg(hatter), glOps(r).join(' ') + ' | ' + fgOps(r).join(' '));
setSettings({ map: { customSkins: false } });
r = frame(S1);
check('special effect with custom skins off: Canvas2D draws none, WebGL none either, equal', r.gl && marks(r, hat) === 0 && r.d.n === 0, 'gl ' + r.gl + ' hat px ' + marks(r, hat) + ' ' + r.d.n + ' px');
setSettings();
scene([hatter, makeCell({ x: 30, y: -60, size: 55, targetNick: 'cover' })]);
r = frame(S1);
check('later bigger cell over the hat: WebGL, it covers the GL hat as in Canvas2D, equal', r.gl && marks(r, hat) > 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
scene([makeCell({ x: 20, y: -45, size: 25, targetNick: 'under' }), hatter]);
r = frame(S1);
check('earlier smaller cell under the hat: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
/* an effect drawn by a cell outside the frame: Splash reaches 1.6 radii to the right */
windowObj.iconSpecialSkinEffectsSplash = img('splash', 64, 64);
SEP.splasher = 'Splash';
const splasher = makeCell({ x: -880, y: 0, size: 500, targetNick: 'splasher' });
scene([makeCell({ x: 80, y: 50, size: 20, targetNick: 'dot' }), splasher]);
r = frame(S1);
check('effect of a cell outside the frame reaching in: WebGL, equal', r.gl && marks(r, windowObj.iconSpecialSkinEffectsSplash) > 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
/* a big cell below the screen (beyond the GL view, the batch leaves its body out): its hat reaches in over
 * an earlier small cell and lies above it, as in Canvas2D */
{
    SEP.lowhat = 'Hat';
    const lowHat = makeCell({ x: 0, y: 790, size: 500, targetNick: 'lowhat' }), small = makeCell({ x: 0, y: 60, size: 25, targetNick: 's' });
    scene([small, lowHat]);
    const g = frame(S1);
    check('hat of a cell below the screen over an earlier cell: WebGL, hat above that cell, equal', g.gl && marks(g, hat) > 0 && g.d.n === 0,
        'gl ' + g.gl + ' ' + why() + ' hat px ' + marks(g, hat) + ' ' + g.d.n + ' px');
    delete SEP.lowhat;
}
/* (a teammate on screen: the overlay is in use this frame; no labels on the big cell, whose
 * label box would reach the teammate's indicator) */
team(['dot']); setSettings({ map: { showMass: false } });
scene([makeCell({ x: 80, y: 50, size: 20, targetNick: 'dot' }), splasher, makeCell({ x: -600, y: 0, size: 520, targetNick: '' })]);
r = frame(S1);
check('  a later cell over that effect: Canvas2D, reason "coveredEffect", equal', !r.gl && why() === 'coveredEffect' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
delete SEP.splasher; team([]); setSettings();
/* effect + teammate indicator + chat on one cell, at high DPI */
team(['hatter']); chat('hatter'); hatter._lmChatAt = undefined; hatter.size = 60;
const S5: ViewSpec = { W: 200, H: 140, dpr: 2, zoom: 0.8, camX: 0, camY: -40 };
scene([hatter]);
frame(S5);
r = frame(S5);
check('effect + teammate indicator + chat bubble on one cell, DPR 2: WebGL, equal', r.gl && marks(r, hat) > 0 && marks(r, R.indicator) > 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
check('  order on the GL layer: hat > indicator > (labels) > bubble, no overlay', !r.shown && glOps(r).join(' ') === 'hat teamInd txt', glOps(r).join(' ') + ' | ' + fgOps(r).join(' '));
hatter.size = 50;
/* an effect that fades with save / globalAlpha / restore (Hero1, its alpha from the frame clock):
 * the mark context keeps the alpha stack as Canvas2D does */
reset();
{
    windowObj.iconSpecialSkinEffectsHero1 = img('hero1', 64, 64);
    SEP.hero = 'Hero1';
    R._frameSeconds = 12;
    const hero = makeCell({ x: 0, y: 20, size: 55, targetNick: 'hero' });
    scene([hero, makeCell({ x: -40, y: -70, size: 60, targetNick: 'cover' })]);
    const g = frame(S1);
    check('Hero1 (alpha 0.4 inside save / restore) under a later cell: WebGL, same alpha as Canvas2D, labels after it at full alpha, equal',
        g.gl && onGl(g, 'hero1') && marks(g, windowObj.iconSpecialSkinEffectsHero1) > 0 && g.d.n === 0 && R._lmMarkCtx()._sn === 0, 'gl ' + g.gl + ' onGl ' + onGl(g, 'hero1') + ' marks ' + marks(g, windowObj.iconSpecialSkinEffectsHero1) + ' sn ' + R._lmMarkCtx()._sn + ' ' + glOps(g).join(' ') + ' ' + why() + ' ' + g.d.n + ' px, max ' + g.d.max.toFixed(3));
    delete SEP.hero;
}
/* Gladiator: its helmet is drawn with a hue-rotate canvas filter the GL text pass does not
 * have, so it keeps the overlay (and a later cell over it keeps the frame on Canvas2D) */
reset();
{
    SEP.glad = 'Gladiator';
    const glad = makeCell({ x: 0, y: 20, size: 55, targetNick: 'glad' });
    scene([glad]);
    let g = frame(S1);
    check('Gladiator: WebGL, helmet on the overlay, then the nick and mass, equal', g.gl && g.shown && fgOps(g).join(' ') === 'gladiator txt txt' && !glOps(g).includes('gladiator') && g.d.n === 0,
        'gl ' + g.gl + ' ' + fgOps(g).join(' ') + ' | ' + glOps(g).join(' ') + ' ' + g.d.n + ' px');
    scene([glad, makeCell({ x: 0, y: -60, size: 60, targetNick: 'cover' })]);
    g = frame(S1);
    check('  a later cell over it: Canvas2D (coveredEffect), equal', !g.gl && why() === 'coveredEffect' && g.d.n === 0, 'gl ' + g.gl + ' ' + why() + ' ' + g.d.n + ' px');
    /* a later cell's hat reaching that overlay helmet: the hat goes on the overlay after it
     * (above it, as in Canvas2D) instead of the GL layer under the overlay */
    SEP.later = 'Hat';
    const later = makeCell({ x: 300, y: 20, size: 70, targetNick: 'later' });
    scene([glad, later]);
    g = frame(S1);
    check('  a later cell whose hat reaches it: WebGL, the hat on the overlay after the helmet, equal', g.gl && fgOps(g).join(' ') === 'gladiator txt txt hat txt txt' && R._lmLabelsOnFg(later) && g.d.n === 0,
        'gl ' + g.gl + ' ' + why() + ' ' + fgOps(g).join(' ') + ' ' + g.d.n + ' px');
    delete SEP.glad;
    g = frame(S1);
    check('  without the helmet: the hat on the GL layer again, equal', g.gl && glOps(g).includes('hat') && !R._lmLabelsOnFg(later) && g.d.n === 0, 'gl ' + g.gl + ' ' + fgOps(g).join(' ') + ' | ' + glOps(g).join(' ') + ' ' + g.d.n + ' px');
    delete SEP.later;
    delete SEP.glad;
}
/* an effect image that is not CORS-clean: never drawn into the text canvas (it would taint it
 * and every later label upload would fail); the effect goes back to the overlay from the next
 * frame on, and the image stays usable for Canvas2D */
reset();
{
    const dirtyHat = img('dirtyHat', 64, 64);
    dirtyHat.tainted = true;
    const keepHat = windowObj.iconSpecialSkinEffectsHat3;
    windowObj.iconSpecialSkinEffectsHat3 = dirtyHat;
    SEP.dirty = 'Hat;Smoke';
    const dc = makeCell({ x: 0, y: 20, size: 55, targetNick: 'dirty' });
    scene([dc]);
    const tc = R._textCanvas;
    const g1 = frame(S1);
    const g2 = frame(S1);
    check('effect image without CORS: not drawn on the GL layer, text canvas not tainted, the image not marked failed',
        !glOps(g1).includes('dirtyHat') && !(tc && tc.tainted) && !dirtyHat._failed, glOps(g1).join(' ') + ' tainted ' + !!(tc && tc.tainted) + ' failed ' + dirtyHat._failed);
    check('  next frame: WebGL, on the overlay as before (hat, nick, mass), equal', g2.gl && fgOps(g2).join(' ') === 'dirtyHat txt txt' && g2.d.n === 0, 'gl ' + g2.gl + ' ' + fgOps(g2).join(' ') + ' ' + g2.d.n + ' px');
    windowObj.iconSpecialSkinEffectsHat3 = keepHat;
    delete SEP.dirty;
}
/* agar.io (and Agar2) Teams draws with WebGL too: the team pie goes on the overlay above the
 * GL cells, as in Expanding Land Teams (the real renderFrame lines and late overlay pass) */
reset();
{
    const pieSrc = framePhase('_lmFramePie');
    LM.gameMode = ':teams';
    R.pieChart = img('pie', 40, 40);
    scene([makeCell({ x: 0, y: 0, size: 50, targetNick: 'a' }), makeCell({ x: 60, y: 30, size: 40, targetNick: 'b' })]);
    const g = frame(S1);
    let onOv: boolean | null = null;
    if (pieSrc) {
        R._lmFrameGL = g.gl;
        onOv = new Function('LM', pieSrc + '\nreturn _lmPieOnOverlay;').call(Object.assign(Object.create(R), { ctx: { save() { }, restore() { }, setTransform() { }, drawImage() { } } }), LM) as boolean;
        oplog.length = 0;
        runLatePass.call(R, LM, windowObj, onOv, null, null, null, (x: unknown) => x);
    }
    check('agar.io Teams: WebGL frame (no "teams" reason), equal; the pie goes on the overlay above the GL layer', g.gl && why() === 'webgl' && g.d.n === 0 && onOv === true &&
        oplog.includes('overlay:draw:pie') && overlay.style.display === 'block', 'gl ' + g.gl + ' ' + why() + ' ' + g.d.n + ' px pie on overlay ' + onOv + ' ' + oplog.join(' '));
    LM.gameMode = ':ffa';
    R.pieChart = null;
    R._lmPieOverlayShown = false;
}
/* OVL-06: the Agar2 Teams frame calls drawPieChart every frame; setting the canvas size
 * reallocates it, so it is drawn again only when the shares, their colours or the size changed,
 * or the canvas is empty */
{
    const pieSt = { sized: 0, slices: 0, fail: true };
    const pieCanvas = () => {
        const dim = { w: 0, h: 0 };
        return {
            get width() { return dim.w; }, set width(v: number) { dim.w = v; pieSt.sized++; },
            get height() { return dim.h; }, set height(v: number) { dim.h = v; },
            getContext: () => ({ scale() { }, beginPath() { }, moveTo() { }, arc() { }, fill() { pieSt.slices++; } })
        };
    };
    G.document = { createElement: () => pieCanvas() };
    const keep = [R.canvasWidth, R.canvasHeight, LM.pieChart] as const;
    R.pieChart = null; R.canvasWidth = 800; R.canvasHeight = 600;
    LM.pieChart = [0.5, 0.3, 0.2];
    for (let i = 0; i < 5; i++) R.drawPieChart();
    check('OVL-06 the same pie five frames: drawn once (one canvas resize)', pieSt.sized === 1 && pieSt.slices === 3, pieSt.sized + ' resizes ' + pieSt.slices + ' slices');
    LM.pieChart = [0.4, 0.4, 0.2]; /* opcode 50: a new list */
    R.drawPieChart(); R.drawPieChart();
    check('  new shares: drawn again once', pieSt.sized === 2, pieSt.sized);
    R.canvasWidth = 400;
    R.drawPieChart(); R.drawPieChart();
    check('  another canvas size: drawn again once', pieSt.sized === 3, pieSt.sized);
    R.pieChart!.width = 0;
    R.drawPieChart();
    check('  an empty canvas: drawn again', pieSt.sized === 5 && R.pieChart!.width! > 0, pieSt.sized); /* (5: the test's own width = 0 counts) */
    const okList = [0.6, 0.4];
    LM.pieChart = { length: 1, get 0() { if (pieSt.fail) throw new Error('pie boom'); return okList[0]; } };
    const v0 = R.pieChart!._lmDrawn || 0;
    try { R.drawPieChart(); } catch (_e) { }
    const afterBoomSized = pieSt.sized;
    const boomHidden = R.pieChart!._failed === true && R._lmPieDrawn === null && (R.pieChart!._lmDrawn || 0) === v0;
    pieSt.fail = false;
    R.drawPieChart();
    check('  PX-51 failed pie draw does not poison cache and retries on next call', R._lmPieDrawn === LM.pieChart && pieSt.sized > afterBoomSized && (R.pieChart!._lmDrawn || 0) >= 1, [R._lmPieDrawn === LM.pieChart, pieSt.sized, afterBoomSized, R.pieChart!._lmDrawn]);
    check('  PX-51 a partly painted pie is marked failed (not drawn, no new version) until a paint completes',
        boomHidden && R.pieChart!._failed === false && R.pieChart!._lmDrawn === v0 + 1, [boomHidden, R.pieChart!._failed, R.pieChart!._lmDrawn, v0]);
    R.pieChart!._failed = true; /* a drawImage of it failed in renderFrame */
    let s0 = pieSt.sized;
    R.drawPieChart();
    check('  PX-51 a pie whose draw failed is painted again for the same shares', pieSt.sized === s0 + 1 && (R.pieChart!._failed as boolean | undefined) === false, pieSt.sized - s0);
    s0 = pieSt.sized;
    const v1 = R.pieChart!._lmDrawn;
    R.canvasWidth = 0;
    R.drawPieChart();
    R.canvasWidth = NaN;
    R.drawPieChart();
    R.canvasWidth = 800;
    const keepShares = LM.pieChart;
    LM.pieChart = null;
    R.drawPieChart();
    LM.pieChart = keepShares;
    check('  PX-51 a zero or non-finite size, or no shares: nothing cleared, resized or published', pieSt.sized === s0 && R.pieChart!._lmDrawn === v1 && R._lmPieDrawn === keepShares, [pieSt.sized - s0, R.pieChart!._lmDrawn, v1]);
    R.canvasWidth = keep[0]; R.canvasHeight = keep[1]; LM.pieChart = keep[2];
    R.pieChart = null;
    delete G.document;
}

/* nicks that name an Array member ("at", "map"...) or an effect that is not a string: no
 * effect, no draw error, the labels stay where they are (they were moved to the overlay and
 * then lost when drawSpecialSkin threw on a method of the list) */
reset();
{
    const stErr = { errs: 0 };
    let ok = true, info = '';
    const ce = console.error;
    console.error = function () { stErr.errs++; };
    SEP.num = 5;
    for (const nick of ['at', 'map', 'num']) {
        const c = makeCell({ x: 0, y: 10, size: 60, targetNick: nick });
        scene([c]);
        const g = frame(S1);
        if (!(g.gl && !R._lmLabelsOnFg(c) && g.d.n === 0)) { ok = false; info += ' [' + nick + ': gl ' + g.gl + ' ' + why() + ' onFg ' + R._lmLabelsOnFg(c) + ' ' + g.d.n + ' px]'; }
    }
    console.error = ce;
    delete SEP.num;
    check('nicks "at" / "map", an effect that is not a string: WebGL, no effect, labels kept on the GL layer, equal', ok, info);
    check('  no cell draw errors', stErr.errs === 0, stErr.errs + ' errors');
}

/* The teammate indicator and chat bubble of a cell whose body the GL batch leaves out: the
 * cell is drawn in the Canvas2D branch, on the main canvas under the GL layer, so a mark of it
 * reaching the screen was under the GL cells drawn before it; it goes on the overlay with the
 * cell, as in Canvas2D. A chat bubble keeps its size on screen, so zoomed out it reaches far. */
{
    reset();
    const S4z = Object.assign({}, S1, { zoom: 0.25 });
    R._chatLookup = new Map([['far', { message: 'a chat line long enough to reach well across the edge of the screen, and then some more words', time: LM.time - 3000 }]]);
    const far = makeCell({ x: 480 + 200 + 80, y: 0, size: 45, targetNick: 'far' }), under = makeCell({ x: 450, y: -66, size: 30, targetNick: '' });
    scene([under, far]);
    let g = frame(S4z);
    g = frame(S4z);
    const col = far.chatCanvas && far.chatCanvas.txtCanvas ? far.chatCanvas.txtCanvas.color : [9, 9, 9];
    check('chat bubble of a cell beyond the GL view reaching in over an earlier cell: WebGL, bubble above that cell, equal', g.gl && R._lmLabelsOnFg(far) &&
        marked(g.out, col) > 0 && g.d.n === 0, 'gl ' + g.gl + ' ' + why() + ' far w ' + far._lmChatW + ' h ' + far._lmChatH + ' dy ' + far._lmChatDy + ' chat px ' + marked(g.out, col) + ' ' + g.d.n + ' px');
    /* a later cell over that bubble: Canvas2D */
    const big = makeCell({ x: 470, y: -66, size: 50, targetNick: '' });
    scene([under, far, big]);
    g = frame(S4z);
    check('  a later cell over it: Canvas2D (coveredChat), equal', !g.gl && why() === 'coveredChat' && g.d.n === 0, 'gl ' + g.gl + ' ' + why() + ' ' + g.d.n + ' px');
    /* the bubble off screen: WebGL, nothing on the overlay for it */
    far.x = 480 + 200 + 2000;
    scene([under, far]);
    frame(S4z);
    g = frame(S4z);
    check('  the bubble wholly off screen: WebGL, no overlay mark for it, equal', g.gl && R._lmFgFxN === 0 && !R._lmLabelsOnFg(far) && g.d.n === 0, 'gl ' + g.gl + ' ' + why() + ' boxes ' + R._lmFgFxN + ' ' + g.d.n + ' px');
    /* a teammate just below the screen: inside the GL view, its indicator on the overlay */
    reset(); team(['mate']);
    const mateCell = makeCell({ x: 0, y: 80 + 45, size: 40, targetNick: 'mate' }), dot = makeCell({ x: 0, y: 60, size: 20, targetNick: '' });
    scene([dot, mateCell]);
    g = frame(S1);
    check('teammate just below the screen, indicator over an earlier cell: WebGL, equal', g.gl && !R._lmLabelsOnFg(mateCell) && marks(g, R.indicator) > 0 && g.d.n === 0,
        'gl ' + g.gl + ' ' + why() + ' ind px ' + marks(g, R.indicator) + ' ' + g.d.n + ' px');
}
/* label widths (the mark boxes): the font check runs once per frame, not for every later cell
 * (two document.fonts reads per cell); a web font load or a font change in a later frame still
 * measures again */
{
    /* (the Gladiator helmet (a canvas filter, overlay only) puts mate's marks and labels on the overlay: boxes for the later cells) */
    reset(); team(['mate']); SEP.mate = 'Gladiator';
    const saved = G.document;
    const fntSt = { reads: 0, st: 'loading' };
    G.document = { fonts: { get status() { fntSt.reads++; return fntSt.st; } } };
    /* the text canvas the widths are measured on */
    const savedTc = R._textCtx;
    R._textCtx = { font: '', measureText: (t: string) => ({ width: 55 * String(t).length }) };
    try {
        const cs = [makeCell({ x: -100, y: -40, size: 15, targetNick: 'mate' })];
        for (let i = 0; i < 20; i++) cs.push(makeCell({ x: -60 + i * 9, y: 40, size: 16 + i * 0.1, targetNick: 'n' + i }));
        scene(cs);
        let g = frame(S1);
        fntSt.reads = 0;
        const gen0 = R._lmEmGen!;
        g = frame(S1);
        check('label widths: the font check reads document.fonts once in a frame with marks and 20 later cells', g.gl && R._lmFgFxN > 0 && fntSt.reads === 1 && R._lmEmGen === gen0,
            'gl ' + g.gl + ' ' + why() + ' boxes ' + R._lmFgFxN + ' reads ' + fntSt.reads);
        fntSt.st = 'loaded';
        g = frame(S1);
        check('  web fonts loaded in a later frame: measured again', R._lmEmGen === gen0 + 1);
        /* PX-70: more fonts finished loading between two frames, the status 'loaded' in both */
        windowObj._lmFontRev = 1;
        g = frame(S1);
        const genRev = R._lmEmGen;
        g = frame(S1);
        check('  fonts loaded between two frames with the same status (the font revision): measured again, once', genRev === gen0 + 2 && R._lmEmGen === gen0 + 2);
        ds.namesFontFamily = 'Arial';
        g = frame(S1);
        check('  a nick font change in a later frame: measured again (new font)', R._lmEmGen === gen0 + 3 && /* (the family with the labels' fallbacks, lmLabelFamily) */
            String(R._lmEmFont).startsWith((ds.namesFontWeight || 'bold') + ' 100px Arial'));
        check('  still equal', g.gl && g.d.n === 0, 'gl ' + g.gl + ' ' + g.d.n + ' px');
    } finally {
        G.document = saved;
        R._textCtx = savedTc;
        delete windowObj._lmFontRev;
        setSettings();
    }
}
/* ---- overlapping cells ---- */
reset(); team(['mate']);
const mate = makeCell({ x: 0, y: 40, size: 40, targetNick: 'mate' });
scene([mate, makeCell({ x: 10, y: -70, size: 60, targetNick: 'big' })]);
r = frame(S1);
check('later bigger cell over the indicator: WebGL, it covers the GL indicator as in Canvas2D, equal', r.gl && r.d.n === 0 && marks(r, R.indicator) > 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
scene([mate, makeCell({ x: 15, y: -40, size: 20, targetNick: 'small' })]);
r = frame(S1);
check('earlier smaller cell under the indicator: WebGL, indicator above it as in Canvas2D, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
scene([mate, makeCell({ x: -100, y: 40, size: 60, targetNick: 'farbig' })]);
r = frame(S1);
check('later bigger cell away from the indicator: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
scene([mate, makeCell({ x: 200, y: -60, size: 45, targetNick: 'a very long nickname here' })]);
r = frame(S1);
check('later cell whose long nick may reach the indicator: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
setSettings({ set: { namesScale: 3 } });
scene([makeCell({ x: 0, y: 40, size: 41, targetNick: 'mate' })]);
r = frame(S1);
check('indicator that may meet its own big nick (drawn after it in Canvas2D): WebGL, nick over it, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
reset(); chat('talk'); talker._lmChatAt = undefined;
scene([talker, makeCell({ x: 15, y: 40, size: 90, targetNick: 'cover' })]);
frame(S1);
r = frame(S1);
check('later bigger cell over a chat bubble: WebGL, it covers the GL bubble as in Canvas2D, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
/* an overlay mark of an earlier cell (its labels with an effect) under a later GL indicator */
reset(); team(['mate2']); SEP.hatty = 'Gladiator';
{
    const hatty = makeCell({ x: 0, y: 30, size: 30, targetNick: 'hatty' });
    const m2 = makeCell({ x: 20, y: 60, size: 35, targetNick: 'mate2' });
    scene([hatty, m2]);
    r = frame(S1);
    check('later teammate whose GL indicator reaches an earlier overlay effect: Canvas2D (the overlay is above the GL layer), equal', !r.gl && /^covered/.test(why()) && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    m2.x = 200;
    r = frame(S1);
    check('  away from it: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
}

/* ---- selected-cell ring (sticky cells) ----
 * drawRings strokes it after the whole cell pass, over every cell and label: in a WebGL frame
 * on the overlay at that point (the main canvas is under the GL cells). Only with Sticky cell on. */
reset(); setSettings({ map: { stickyCell: true } }); strokes.on = true; R.drawRings = realDrawRings;
{
    const sel = makeCell({ x: -10, y: 0, size: 60, targetNick: 'sel' });
    const over = makeCell({ x: 40, y: 10, size: 70, targetNick: 'over' });
    scene([sel, over]);
    LM.indexedCells = {}; LM.indexedCells[sel.id] = sel; LM.selected = sel.id;
    LM.selected = null;
    const none = frame(S1);
    LM.selected = sel.id;
    r = frame(S1);
    /* pixels the ring changes (it is under the later cell when it is on the main canvas) */
    const ringPx = diff(r.out, none.out).n;
    check('selected-cell ring: WebGL frame, the ring on the overlay over the later cell too, equal', r.gl && r.shown && ringPx > 0 && r.d.n === 0,
        'gl ' + r.gl + ' (' + why() + ') shown ' + r.shown + ' ring px ' + ringPx + ' ' + r.d.n + ' px');
    r = frame({ W: 200, H: 140, dpr: 2, zoom: 0.8, camX: 0, camY: 0 });
    check('  DPR 2, zoom 0.8: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px, max ' + r.d.max.toFixed(3));
    team(['over']);
    r = frame(S1);
    check('  with a teammate indicator: WebGL, ring over the indicator, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') ' + r.d.n + ' px');
    team([]);
    /* the entrance while it fades the world in keeps the overlay (_lmFgHeld) */
    LM._elWorldEntrance = { active: true };
    R._elEntranceAlpha = 0.5;
    r = frame(S1);
    /* (no PixiJS FX layer to stroke it in, the overlay taken: the ring needs Canvas2D, #74 R) */
    check('  join entrance fading in (keeps the overlay), no PixiJS FX layer: Canvas2D, reason selRing, the ring drawn, equal',
        !r.gl && why() === 'selRing' && !r.shown && r.d.n === 0 && r.ops.includes('main:stroke'),
        'gl ' + r.gl + ' ' + why() + ' shown ' + r.shown + ' ' + r.d.n + ' px ' + r.ops.filter((o) => /stroke/.test(o)).join(' '));
    G._elDeathVisual = { active: true };
    LM._elWorldEntrance = null;
    r = frame({ W: 200, H: 140, dpr: 2, zoom: 0.8, camX: 0, camY: 0 });
    /* the death cinematic is drawn over the overlay later: the ring on the overlay, under it */
    check('  death cinematic, DPR 2, zoom 0.8: WebGL, the ring on the overlay, equal', r.gl && r.shown && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' shown ' + r.shown + ' ' + r.d.n + ' px, max ' + r.d.max.toFixed(3));
    G._elDeathVisual = null;
    LM._elWorldEntrance = { active: true };
    R._elEntranceAlpha = 1;
    r = frame(S1);
    check('  join entrance faded in: WebGL, the ring on the overlay (it turns with the world), equal', r.gl && r.shown && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' shown ' + r.shown + ' ' + r.d.n + ' px');
    G._elDeathVisual = { active: true };
    r = frame({ W: 200, H: 140, dpr: 2, zoom: 0.8, camX: 0, camY: 0 });
    check('  join entrance with the death cinematic (the overlay stays still): Canvas2D, reason selRing, equal', !r.gl && why() === 'selRing' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    G._elDeathVisual = null;
    R._elEntranceAlpha = 0.5;
    team(['over']);
    r = frame(S1);
    check('  join entrance with a teammate indicator: Canvas2D, reason selRing, ring over it, equal', !r.gl && why() === 'selRing' && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') ' + r.d.n + ' px');
    team([]);
    sel.size = 15;
    r = frame(S1);
    check('  join entrance, selected cell smaller than the ring width: Canvas2D, reason selRing, equal', !r.gl && why() === 'selRing' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    sel.size = 60;
    LM._elWorldEntrance = null;
    r = frame(S1);
    check('  entrance over: WebGL, the overlay ring again', r.gl && r.shown && r.d.n === 0, 'gl ' + r.gl + ' shown ' + r.shown + ' ' + r.d.n + ' px');
    LM.selected = null;
    r = frame(S1);
    check('  no cell selected: WebGL, overlay hidden, equal', r.gl && !r.shown && r.d.n === 0, 'gl ' + r.gl + ' shown ' + r.shown + ' ' + r.d.n + ' px');
    LM.selected = 999999;
    r = frame(S1);
    check('  selected id of a cell that is gone: WebGL, no ring, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
    /* OVL-04: a target kept from before Sticky cell was turned off: no ring (overlay or GL) */
    LM.selected = sel.id; ms.stickyCell = false;
    r = frame(S1);
    const offPx = diff(r.out, none.out).n;
    check('  OVL-04 Sticky cell off, a cell still selected: no ring (overlay hidden), equal', r.gl && !r.shown && offPx === 0 && r.d.n === 0,
        'gl ' + r.gl + ' shown ' + r.shown + ' ring px ' + offPx + ' ' + r.d.n + ' px');
    LM._elWorldEntrance = { active: true }; R._elEntranceAlpha = 0.5;
    r = frame(S1);
    check('  OVL-04 ...also while the join entrance holds the overlay: no ring, WebGL', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    LM._elWorldEntrance = null;
    LM.selected = null; LM.indexedCells = {};
}
R.drawRings = stubRings; strokes.on = false;

/* ---- seconds merge timer (ogario/mergetimer.js) ---- */
windowObj.MergeTimerController = { seconds: (c: CellObj) => { const e = windowObj.playerCellsId && c && windowObj.playerCellsId[c.id]; return e && e.mergeTime > 0 ? e.mergeTime : null; } };
if (R._lmGlMerge) {
    const mergeOn = (map?: Record<string, unknown>): void => { reset(); setSettings({ map: Object.assign({ mergeTimer: true }, map) }); windowObj.ExternalScripts = true; windowObj.legendmod5 = ms; };
    const own = (o: Partial<CellObj>): CellObj => makeCell(Object.assign({ targetNick: 'me', isPlayerCell: true }, o));
    const a = own({ x: -50, y: 20, size: 55 }), b = own({ x: 55, y: 25, size: 48 });
    const timers = (cells: CellObj[], t: number): void => { windowObj.playerCellsId = {}; for (const c of cells) windowObj.playerCellsId[c.id] = { mergeTime: t, historyMass: [] }; LM.playerCells = cells.slice(); };
    const mpx = (res: FrameRes, c: CellObj): number => c.mergeCanvas && c.mergeCanvas.txtCanvas ? marked(res.out, c.mergeCanvas.txtCanvas.color) : 0;
    mergeOn(); timers([a, b], 25);
    scene([a, b]);
    r = frame(S1);
    check('merge timer on two own cells: WebGL (was Canvas2D "merge"), drawn by the GL text pass, no overlay, equal',
        r.gl && !r.shown && mpx(r, a) > 0 && mpx(r, b) > 0 && R._lmGlMerged(a) && R._lmGlMerged(b) && r.d.n === 0,
        'gl ' + r.gl + ' (' + why() + ') shown ' + r.shown + ' px ' + mpx(r, a) + '/' + mpx(r, b) + ' ' + r.d.n + ' px');
    r = frame(S1);
    check('  next frame: equal (drawn once, cell.draw leaves it out)', r.gl && !r.shown && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
    {
        /* sensitivity: without the GL timer the frame misses it */
        const keep = R._lmGlMerge;
        R._lmGlMerge = function (this: DrawRenderObj, c: CellObj) { c._lmMgAt = this._glSkinFrame; };
        const bad = frame(S1);
        R._lmGlMerge = keep;
        check('  (the comparison sees a missing timer)', bad.gl && bad.d.n > 0, bad.d.n + ' px');
    }
    windowObj.playerCellsId![a.id].mergeTime = 7;
    r = frame(S1);
    check('  another number (redrawn raster): WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
    setSettings({ map: { mergeTimer: true }, set: { textAlpha: 0.6 } });
    r = frame({ W: 200, H: 140, dpr: 2, zoom: 0.8, camX: 0, camY: 0 });
    check('  textAlpha 0.6, DPR 2, zoom 0.8: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px, max ' + r.d.max.toFixed(3));
    /* a taller view: the timer sits above the nick, or under the centre without names */
    const S2: ViewSpec = { W: 240, H: 260, dpr: 1, zoom: 1, camX: 0, camY: 0 };
    setSettings({ map: { mergeTimer: true, noNames: true } });
    r = frame(S2);
    check('  names off (timer under the centre): WebGL, equal', r.gl && mpx(r, a) > 0 && r.d.n === 0, 'gl ' + r.gl + ' px ' + mpx(r, a) + ' ' + r.d.n + ' px');
    setSettings({ map: { mergeTimer: true, hideMyMass: true } });
    r = frame(S1);
    check('  own mass hidden: no timer in both, WebGL, equal', r.gl && mpx(r, a) === 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
    mergeOn(); timers([a], 25);
    r = frame(S1);
    check('  one own cell (nothing to merge): no timer, WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
    timers([a, b], 25);
    /* a later bigger cell over the timer of a */
    const big = makeCell({ x: -20, y: -95, size: 70, targetNick: 'big' });
    scene([a, b, big]);
    r = frame(S1);
    check('  a later bigger cell over a timer: WebGL, it covers the GL timer as in Canvas2D, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    /* an earlier cell's hat (on the overlay, above the GL layer) over a's timer only: names off
     * and big mass text put the timer well under a's body; b is drawn elsewhere */
    mergeOn(); setSettings({ map: { mergeTimer: true, noNames: true }, set: { massScale: 9 } }); timers([a, b], 25);
    const S3: ViewSpec = { W: 240, H: 420, dpr: 1, zoom: 1, camX: 0, camY: 0 };
    a.y = -100;
    scene([a]);
    frame(S3);
    /* (Gladiator: an effect that stays on the overlay; the GL text pass draws a hat at its
     * cell's depth under the timer, as Canvas2D) */
    SEP.hatty = 'Gladiator';
    /* the helmet (y - 1.2 r to y - 0.53 r) over the middle of the timer */
    const hatty = makeCell({ x: a.x + 8, y: a.y + a._lmMgDy + a._lmMgH / 2 + 14, size: 16, targetNick: 'hatty' });
    check('  (test layout: the effect box stays clear of the body of a)', hatty.y - 2.5 * 16 * 1.08 - 4 > a.y + a.size * 1.15 + 4, a._lmMgDy + ' ' + a._lmMgH);
    scene([hatty, a]);
    a._lmMgF = undefined;
    r = frame(S3);
    check('  an earlier overlay effect over the timer, its place not known yet: Canvas2D, reason merge, equal', !r.gl && why() === 'merge' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    r = frame(S3);
    check('  next frame (place known): Canvas2D (the effect is under the timer in Canvas2D), reason coveredEffect, equal', !r.gl && why() === 'coveredEffect' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    {
        /* sensitivity: kept on WebGL there, the effect covers the timer */
        const keep = R._lmCellMerge;
        R._lmCellMerge = function (this: DrawRenderObj, c: CellObj, n: number) { c._lmMgOk = this._glSkinFrame; return n; };
        const bad = frame(S3);
        R._lmCellMerge = keep;
        check('  (the comparison sees the effect over the GL timer)', bad.gl && bad.d.n > 0, 'gl ' + bad.gl + ' ' + bad.d.n + ' px');
    }
    hatty.x = a.x + 150;
    r = frame(S3);
    check('  effect away from it: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    /* own mass hidden: no timer is drawn, so its place never becomes known; it needs no box */
    setSettings({ map: { mergeTimer: true, noNames: true, hideMyMass: true }, set: { massScale: 9 } });
    hatty.x = a.x;
    a._lmMgF = undefined;
    frame(S3);
    r = frame(S3);
    check('  own mass hidden, effect where the timer would be: WebGL (no timer, no box), equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    setSettings({ map: { mergeTimer: true, noNames: true }, set: { massScale: 9 } });
    hatty.x = a.x + 150;
    frame(S3);
    a.size = 50;
    hatty.x = a.x;
    r = frame(S3);
    check('  the cell changed size since its timer was placed (a split), effect near: Canvas2D, reason merge, equal', !r.gl && why() === 'merge' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    a.size = 55; a.y = 20;
    delete SEP.hatty;
    /* an own cell with an FB badge the GL text pass draws: badge, labels and timer on the GL layer */
    mergeOn({ FBTracking: true }); timers([a, b], 25);
    application.customSkinsMap = { mefacebookskin: 'fbk' }; application.customSkinsCache = { fbk_cached4: fbImage };
    application.skins = { me: img('meSkin', 64, 64) };
    scene([a]);
    frame(S1);
    r = frame(S1);
    check('  own cell with an FB badge: WebGL, badge, labels and timer on the GL layer, equal', r.gl && !r.shown && R._lmGlFgDone(a) && R._lmGlMerged(a) && mpx(r, a) > 0 && r.d.n === 0,
        'gl ' + r.gl + ' ' + why() + ' shown ' + r.shown + ' px ' + mpx(r, a) + ' ' + r.d.n + ' px');
    /* a badge that keeps the overlay (not CORS-clean): its labels and its timer go there too */
    const fbDirty = img('fbDirty2', 40, 40);
    fbDirty.tainted = true;
    application.customSkinsCache = { fbk_cached4: fbDirty };
    frame(S1);
    r = frame(S1);
    check('  own cell with an FB badge on the overlay: WebGL, its timer on the overlay with its labels, equal', r.gl && r.shown && mpx(r, a) > 0 && !R._lmGlMerged(a) && r.d.n === 0,
        'gl ' + r.gl + ' ' + why() + ' shown ' + r.shown + ' px ' + mpx(r, a) + ' ' + r.d.n + ' px');
    const late = makeCell({ x: a.x, y: a.y + a._lmMgDy - 66, size: 60, targetNick: 'late' });
    scene([a, late]);
    r = frame(S1);
    check('  a later cell over the overlay timer: Canvas2D (the overlay is above it), equal', !r.gl && /^covered/.test(why()) && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    reset(); windowObj.ExternalScripts = false; windowObj.playerCellsId = null; LM.playerCells = [];
}

/* ---- no PixiJS FX layer (it failed to build): no multibox ring mesh ---- */
reset(); strokes.on = true; windowObj.legendmod = LM; LM.multiBoxPlayerExists = true;
{
    const me = makeCell({ x: -20, y: 0, size: 60, targetNick: 'me', isPlayerCell: true });
    const other = makeCell({ x: 80, y: 30, size: 40, targetNick: 'zz' });
    scene([other, me]);
    r = frame(S1);
    check('no ring program, the ringed own cell on screen: Canvas2D, reason mbRingProg, ring drawn, equal', !r.gl && why() === 'mbRingProg' && r.ops.includes('main:stroke') && r.d.n === 0,
        'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    me.x = 3000;
    r = frame(S1);
    check('  that cell far outside the view: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    me.x = -20;
    R._lmPixi!.fxOk = true;
    r = frame(S1);
    R._lmPixi!.fxOk = false;
    check('  with the FX layer: WebGL (PixiJS ring meshes), equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
}
LM.multiBoxPlayerExists = false; strokes.on = false;

/* ---- marks during the Expanding Land death cinematic and join entrance ---- */
reset(); SEP.hatter2 = 'Gladiator';
{
    scene([makeCell({ x: 0, y: 10, size: 50, targetNick: 'hatter2' }), makeCell({ x: -80, y: -40, size: 30, targetNick: 'b' })]);
    G._elDeathVisual = { active: true };
    r = frame(S1);
    check('death cinematic, helmet on the overlay: WebGL, helmet drawn there, equal', r.gl && r.shown && r.ops.includes('overlay:draw:gladiator') && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') shown ' + r.shown + ' ' + r.d.n + ' px');
    G._elDeathVisual = null;
    LM._elWorldEntrance = { active: true };
    R._elEntranceAlpha = 1;
    r = frame(S1);
    check('join entrance faded in, helmet: WebGL, on the overlay, equal', r.gl && r.shown && r.ops.includes('overlay:draw:gladiator') && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') ' + r.d.n + ' px');
    R._elEntranceAlpha = 0.4;
    r = frame(S1);
    check('join entrance fading in, helmet: Canvas2D, reason cinematic, equal', !r.gl && why() === 'cinematic' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    R._elEntranceAlpha = 1;
    G._elDeathVisual = { active: true };
    r = frame(S1);
    check('join entrance with the death cinematic, helmet: Canvas2D, reason cinematic, equal', !r.gl && why() === 'cinematic' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    G._elDeathVisual = null;
    LM._elWorldEntrance = null;
    r = frame(S1);
    check('entrance over: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    delete SEP.hatter2;
    {
        scene([makeCell({ x: 0, y: 10, size: 50, targetNick: 'plain' })]);
        r = frame(S1);
        const hidden0 = !r.shown;
        const dv = { active: true, startTime: Date.now(), duration: 60000, pieces: [], particles: [], targetX: 0, targetY: 0 };
        const late = (): void => runLatePass.call(R, LM, windowObj, false, dv, () => null, () => { }, (x: unknown) => x);
        G._elDeathVisual = dv;
        frame(S1); late();
        const shown1 = overlay.style.display === 'block';
        /* the next frame without marks keeps it shown for the cinematic */
        frame(S1);
        const kept = overlay.style.display === 'block';
        late();
        check('death cinematic without overlay marks: the overlay it is drawn on is shown, also the next frame',
            hidden0 && shown1 && kept && overlay.style.display === 'block', 'hidden before ' + hidden0 + ' shown ' + shown1 + ' kept ' + kept);
        dv.active = false;
        G._elDeathVisual = null;
        r = frame(S1);
        check('  cinematic over: the overlay hidden again', !r.shown);
    }
    /* the overlay's place in renderFrame (its phase _lmFrameOverlayCss): it is drawn in the PixiJS canvas
     * (or on #canvas), which take the world layers' CSS: with them during the entrance; while the
     * cinematic plays the entrance's turn and scale are taken back around the map centre (POSTR-RETIRE-B) */
    const cssSrc = framePhase('_lmFrameOverlayCss');
    check('overlay place lines found', cssSrc.indexOf('var _elOverlayBack =') > 0);
    if (cssSrc.indexOf('var _elOverlayBack =') > 0) {
        const css = new Function('_elEntranceRunning', '_elDeathVisual', '_elOriginX', '_elOriginY', cssSrc) as (e: boolean, d: unknown, x: number, y: number) => void;
        const o: { _elEntranceRotation: number; _elEntranceScale: number; _lmOvRot?: number; _lmOvScale?: number; _lmOvX?: number; _lmOvY?: number } = { _elEntranceRotation: 0.1, _elEntranceScale: 0.8 };
        const got = (): string => [o._lmOvRot, o._lmOvScale, o._lmOvX, o._lmOvY].join(',');
        css.call(o, true, null, 10, 20);
        check('  entrance: the overlay turns and fades with the world layers (nothing taken back)', got() === '0,1,10,20', got());
        css.call(o, true, { active: true }, 10, 20);
        check('  entrance with the death cinematic: the entrance taken back around the map centre (only the shake left)', got() === '-0.1,1.25,10,20', got());
        css.call(o, false, { active: true }, 30, 40);
        check('  no entrance: the shake only, nothing taken back', got() === '0,1,30,40', got());
        /* the canvas's entrance (turn r, scale s around the origin O) after the overlay layer's place
         * (around O, turned by its rotation, scaled by its scale) leaves a point where it was */
        const r = 0.1, s = 0.8, Ox = 10, Oy = 20, px = 123, py = -45;
        css.call(o, true, { active: true }, Ox, Oy);
        const rb = o._lmOvRot || 0, sb = o._lmOvScale || 1, qx = px - Ox, qy = py - Oy;
        const ax = sb * (Math.cos(rb) * qx - Math.sin(rb) * qy), ay = sb * (Math.sin(rb) * qx + Math.cos(rb) * qy);
        const bx = Ox + s * (Math.cos(r) * ax - Math.sin(r) * ay), by = Oy + s * (Math.sin(r) * ax + Math.cos(r) * ay);
        check('  the entrance and the overlay place together leave a point of the overlay where it was', Math.abs(bx - px) < 1e-9 && Math.abs(by - py) < 1e-9, bx + ',' + by);
    }
    /* a frame without PixiJS: the shown overlay drawn on #canvas last, in its place; with PixiJS (its top
     * layer) or hidden: not */
    const outSrc = framePhase('_lmFrameOverlayOut');
    check('overlay out lines found', outSrc.indexOf('x.drawImage(c, 0, 0, W, H);') > 0);
    if (outSrc.indexOf('x.drawImage(c, 0, 0, W, H);') > 0) {
        const out = new Function('force', outSrc);
        const ops: string[] = [];
        const ov = { width: 200, height: 100, style: { display: 'none' } };
        const x = {
            canvas: { width: 400, height: 200 }, globalAlpha: 0.5, globalCompositeOperation: 'lighter', fillStyle: '',
            save() { ops.push('save'); }, restore() { ops.push('restore'); },
            setTransform(...a: number[]) { ops.push('set ' + a.join(' ')); }, translate(a: number, b: number) { ops.push('tr ' + a + ' ' + b); },
            rotate(a: number) { ops.push('rot ' + a); }, scale(a: number, b: number) { ops.push('sc ' + a + ' ' + b); },
            fillRect(...a: number[]) { ops.push('fill ' + x.fillStyle + ' ' + a.join(' ') + ' ' + x.globalAlpha + ' ' + x.globalCompositeOperation); },
            drawImage(c: unknown, ...a: number[]) { ops.push('draw ' + (c === ov) + ' ' + a.join(' ') + ' ' + x.globalAlpha + ' ' + x.globalCompositeOperation); }
        };
        let pixi = false;
        const D: { overlayCanvas: typeof ov; ctx: typeof x; canvasWidth: number; _lmOvRot: number; _lmOvScale: number; _lmOvX: number; _lmOvY: number; _lmOvFade?: number; _lmOvPend?: boolean; _lmPixiActive: () => boolean } =
            { overlayCanvas: ov, ctx: x, canvasWidth: 200, _lmOvRot: 0, _lmOvScale: 1, _lmOvX: 50, _lmOvY: 25, _lmPixiActive: () => pixi };
        const run = (force?: boolean): string => { ops.length = 0; out.call(D, force); return ops.join(';'); };
        const hidden = run();
        ov.style.display = 'block';
        const shown = run();
        const notPending = D._lmOvPend === false;
        D._lmOvRot = -0.1; D._lmOvScale = 2;
        const back = run();
        pixi = true;
        const withPixi = run();
        const pending = D._lmOvPend === true;
        check('  hidden: nothing; shown without PixiJS: drawn over #canvas at its pixel size, opaque, source-over; the entrance taken back around the origin in #canvas pixels; PixiJS draws: nothing',
            hidden === '' && shown === 'save;set 1 0 0 1 0 0;draw true 0 0 400 200 1 source-over;restore' &&
            back === 'save;set 1 0 0 1 0 0;tr 100 50;rot -0.1;sc 2 2;tr -100 -50;draw true 0 0 400 200 1 source-over;restore' && withPixi === '',
            [hidden, shown, back, withPixi].join(' | '));
        /* POSTR-RETIRE-B2: with PixiJS on, the frame's overlay is pending (_lmOvPend); the present that fails
         * draws it (force) as a frame without PixiJS does */
        const forced = run(true);
        const forcedKeeps = D._lmOvPend === true;
        check('  POSTR-RETIRE-B2: with PixiJS the overlay left pending (none without); forced (a present that failed): drawn on #canvas as without PixiJS',
            notPending && pending && forcedKeeps && forced === back, [notPending, pending, forcedKeeps, forced].join(' | '));
        /* POSTR-RETIRE-B2: the death cinematic during the entrance's fade (_lmOvFade): #canvas faded first
         * (destination-out at 1 - fade over all of it; its CSS opacity stays 1), then the overlay opaque on
         * it; the fade alone while the overlay is hidden */
        pixi = false;
        D._lmOvFade = 0.25;
        const fadeShown = run();
        ov.style.display = 'none';
        const fadeHidden = run();
        check('  POSTR-RETIRE-B2: in the entrance\'s fade with the death cinematic, #canvas times the fade (destination-out 0.75), then the overlay at alpha 1, source-over; hidden overlay: the fade alone',
            fadeShown === 'save;set 1 0 0 1 0 0;fill #000 0 0 400 200 0.75 destination-out;tr 100 50;rot -0.1;sc 2 2;tr -100 -50;draw true 0 0 400 200 1 source-over;restore' &&
            fadeHidden === 'save;set 1 0 0 1 0 0;fill #000 0 0 400 200 0.75 destination-out;restore', [fadeShown, fadeHidden].join(' | '));
    }
    /* POSTR-RETIRE-B2: renderFrame's world layer CSS (_lmFrameLayerCss with its _lmFrameOverlayCss) when the
     * player dies in the first 15% of the join entrance: as at 7b7c60618 (overlay a layer of its own at
     * opacity 1 over #canvas, the PixiJS canvas and the background at the entrance's opacity), the
     * background keeps the entrance's opacity, #canvas and the PixiJS canvas (the overlay drawn in them)
     * stay opaque and fade what is under the overlay themselves (_lmOvFade, the entrance's alpha) */
    const layerSrc = framePhase('_lmFrameLayerCss');
    check('layer CSS lines found', layerSrc.indexOf('this._lmFrameOverlayCss(_elEntranceRunning, _elOriginX, _elOriginY);') > 0);
    if (layerSrc.indexOf('this._lmFrameOverlayCss(_elEntranceRunning, _elOriginX, _elOriginY);') > 0 && cssSrc.indexOf('var _elOverlayBack =') > 0) {
        const layerCss = new Function('LM', '_shakeCssTransform', '_elEntranceRunning', layerSrc);
        const ovCss = new Function('_elEntranceRunning', '_elDeathVisual', '_elOriginX', '_elOriginY', cssSrc);
        let dv: { active: boolean } | null = null;
        const st = (): { transform: string; transformOrigin: string; opacity: string } => ({ transform: '', transformOrigin: '', opacity: '1' });
        type LcSt = ReturnType<typeof st>;
        const L: { backgroundCanvas: { style: LcSt }; canvas: { style: LcSt }; glCanvas: { style: LcSt }; canvasWidth: number; canvasHeight: number; camX: number; camY: number; scale: number;
            _elEntranceRotation: number; _elEntranceScale: number; _elEntranceAlpha: number; _lmOvFade?: number; _lmOvRot?: number; _lmFrameOverlayCss(e: boolean, x: number, y: number): void } = {
            backgroundCanvas: { style: st() }, canvas: { style: st() }, glCanvas: { style: st() },
            canvasWidth: 800, canvasHeight: 600, camX: 0, camY: 0, scale: 1, _elEntranceRotation: 0.1, _elEntranceScale: 0.5, _elEntranceAlpha: 1,
            _lmFrameOverlayCss(e: boolean, x: number, y: number) { ovCss.call(this, e, dv, x, y); } };
        const LMm = { mapMinX: -7000, mapMaxX: 7000, mapMinY: -7000, mapMaxY: 7000 };
        const at = (): string => [L.backgroundCanvas.style.opacity, L.canvas.style.opacity, L.glCanvas.style.opacity, L._lmOvFade].join(',');
        /* 10% into the entrance: alpha (0.1 / 0.15)^2 */
        const a10 = (0.1 / 0.15) ** 2;
        L._elEntranceAlpha = a10;
        layerCss.call(L, LMm, '', true);
        const alive = at();
        dv = { active: true };
        layerCss.call(L, LMm, '', true);
        const died = at(), diedRot = L._lmOvRot, diedTr = L.glCanvas.style.transform;
        /* past 15%: alpha 1, nothing to keep */
        L._elEntranceAlpha = 1;
        layerCss.call(L, LMm, '', true);
        const late = at();
        /* the cinematic over while the entrance still fades: the fade with the world again */
        dv = null;
        L._elEntranceAlpha = a10;
        layerCss.call(L, LMm, '', true);
        const over = at();
        const s = String(a10);
        check('  POSTR-RETIRE-B2: died in the first 15% of the entrance: the background at the entrance\'s opacity, #canvas and the PixiJS canvas opaque, the fade under the overlay (_lmOvFade = the entrance\'s alpha), the overlay\'s turn taken back; alive, past 15% or the cinematic over: as before',
            alive === [s, s, s, 1].join(',') && died === [s, '1', '1', a10].join(',') && diedRot === -0.1 && /rotate\(0\.100000rad\) scale\(0\.500000\)/.test(diedTr) &&
            late === '1,1,1,1' && over === alive, [alive, died, diedRot, diedTr, late, over].join(' | '));
    }
}

/* ---- the "Player 1 & 2" glow (multiBoxShadow) ---- */
reset();
{
    const keepApp = windowObj.application;
    G.profiles = [{ color: '#ff00ff' }, { color: '#00ffff' }];
    windowObj.application = { selectedProfile: 0, mbSlots: [0, 1] };
    setSettings({ map: { multiBoxShadow: true } });
    LM.playerCellsMulti = [{}];
    const me = makeCell({ x: -40, y: 0, size: 40, targetNick: 'me', isPlayerCell: true });
    const under = makeCell({ x: 5, y: 30, size: 20, targetNick: 'u' });
    const far = makeCell({ x: 90, y: -60, size: 30, targetNick: 'far' });
    scene([under, far, me]);
    r = frame(S1);
    const glowPx = marked(r.out, glowCol);
    check('glow: WebGL frame, the glowing cell on the overlay over the earlier cell, equal', r.gl && r.shown && glowPx > 0 && r.d.n === 0,
        'gl ' + r.gl + ' (' + why() + ') shown ' + r.shown + ' glow px ' + glowPx + ' ' + r.d.n + ' px');
    {
        /* sensitivity: drawn by the GL batch (no glow, under nothing) the frame differs */
        const keep = R._lmCellGlow;
        R._lmCellGlow = function (_cell: CellObj, n: number) { return n; };
        const bad = frame(S1);
        R._lmCellGlow = keep;
        check('  (the comparison sees a glowing cell left to the GL batch)', bad.gl && bad.d.n > 0, bad.d.n + ' px');
    }
    r = frame({ W: 200, H: 140, dpr: 2, zoom: 0.8, camX: 0, camY: 0 });
    check('  DPR 2, zoom 0.8: WebGL, equal', r.gl && r.shown && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') ' + r.d.n + ' px');
    /* a later bigger cell over the glow only (not the body) */
    const meS = makeCell({ x: -40, y: 0, size: 30, targetNick: 'me', isPlayerCell: true });
    const big = makeCell({ x: 55, y: 20, size: 38, targetNick: '' });
    scene([under, meS, big]);
    r = frame(S1);
    check('later bigger cell over the glow: Canvas2D, reason mbShadow, equal', !r.gl && why() === 'mbShadow' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
    /* two glowing players overlapping: both on the overlay, in the cell order */
    const owner = { player: true, number: 1, connectionGeneration: 1, _lmOwnsId: () => true };
    windowObj.spects = [owner];
    const unit = makeCell({ x: 20, y: 10, size: 45, targetNick: 'unit', isPlayerCellMulti: true, spectator: 1, _lmOwner: owner, _lmGen: 1 });
    scene([under, me, unit]);
    r = frame(S1);
    check('two glowing players overlapping: WebGL, equal', r.gl && r.shown && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') ' + r.d.n + ' px');
    /* after an overlay mark of an earlier cell: over it, as in Canvas2D */
    SEP.u = 'Gladiator';
    scene([under, me]);
    r = frame(S1);
    check('glowing cell over an earlier helmet (overlay mark): WebGL, the helmet on the overlay under the glow, equal', r.gl && r.ops.includes('overlay:draw:gladiator') && r.d.n === 0, 'gl ' + r.gl + ' (' + why() + ') ' + r.d.n + ' px');
    delete SEP.u;
    /* far off screen: nothing of it reaches the screen, no overlay for it */
    const away = makeCell({ x: 900, y: 0, size: 40, targetNick: 'me2', isPlayerCell: true });
    scene([under, away]);
    r = frame(S1);
    check('glowing cell far off screen: WebGL, no overlay, equal', r.gl && !r.shown && r.d.n === 0, 'gl ' + r.gl + ' shown ' + r.shown + ' ' + r.d.n + ' px');
    /* far off screen, split, with the merge timer */
    {
        setSettings({ map: { multiBoxShadow: true, mergeTimer: true } });
        windowObj.ExternalScripts = true; windowObj.legendmod5 = ms;
        const s1 = makeCell({ x: 900, y: 0, size: 55, targetNick: 'me2', isPlayerCell: true });
        const s2 = makeCell({ x: 1000, y: 40, size: 50, targetNick: 'me2', isPlayerCell: true });
        windowObj.playerCellsId = { [s1.id]: { mergeTime: 25, historyMass: [] }, [s2.id]: { mergeTime: 25, historyMass: [] } };
        LM.playerCells = [s1, s2];
        scene([under, s1, s2]);
        r = frame(S1);
        const r2 = frame(S1);
        check('glowing split cells far off screen with the merge timer: WebGL, no overlay, equal', r.gl && r2.gl && !r2.shown && r2.d.n === 0,
            'gl ' + r.gl + '/' + r2.gl + ' (' + why() + ') shown ' + r2.shown + ' ' + r2.d.n + ' px');
        const o1 = makeCell({ x: -40, y: 0, size: 55, targetNick: 'me2', isPlayerCell: true });
        const o2 = makeCell({ x: 60, y: 20, size: 50, targetNick: 'me2', isPlayerCell: true });
        windowObj.playerCellsId = { [o1.id]: { mergeTime: 25, historyMass: [] }, [o2.id]: { mergeTime: 25, historyMass: [] } };
        LM.playerCells = [o1, o2];
        scene([under, o1, o2]);
        frame(S1);
        r = frame(S1);
        check('  on screen with the merge timer: WebGL, both on the overlay, equal', r.gl && r.shown && r.d.n === 0 && (o1._lmMgF || 0) > 0,
            'gl ' + r.gl + ' (' + why() + ') shown ' + r.shown + ' ' + r.d.n + ' px');
        o1._lmMgF = undefined;
        r = frame(S1);
        check('  on screen, timer place unknown: Canvas2D, reason merge, equal', !r.gl && why() === 'merge' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');
        windowObj.ExternalScripts = false; windowObj.playerCellsId = null; LM.playerCells = [];
        setSettings({ map: { multiBoxShadow: true } });
    }
    setSettings();
    scene([under, far, me]);
    r = frame(S1);
    check('glow off: WebGL, the cell in the GL batch, no overlay, equal', r.gl && !r.shown && me._lmGlowFg !== R._glSkinFrame && r.d.n === 0, 'gl ' + r.gl + ' shown ' + r.shown + ' ' + r.d.n + ' px');
    LM.playerCellsMulti = [];
    windowObj.application = keepApp;
    delete G.profiles;
}

/* ---- the cell packers of the PixiJS scene (_lmCellPack, _lmJellyPack) leave out the glowing cells of this frame ---- */
for (const jelly of [false, true]) {
    const LMs = { cells: [], playerCells: [], playerCellsMulti: [], play: false, showCustomSkins: true, gameMode: ':ffa' };
    const app = { gameMode: ':ffa', customSkinsCache: {}, customSkinsMap: {}, customSkinKey() { return null; }, loadSkin() { }, _lmTouchSkin() { }, _lmSkinCacheKey(u: string) { return u; },
        setVirusColor() { return '#33ff33'; }, setVirusStrokeColor() { return '#33ff33'; }, playSound() { } };
    const Db = new Function('return ' + F.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
    const envB = { window: { legendmod: LMs, application: app }, LM: LMs, application: app, defaultSettings: Db.defaultSettings,
        defaultmapsettings: Object.assign(Db.defaultmapsettings, { jellyPhisycs: jelly, customSkins: false }), ogarcopythelb: { color: '#01d9cc' }, ogario: { viewScale: 1 } };
    const B = new Function('return (' + F.factory + ')')()(envB) as Record<string, unknown> & {
        _lmCellPack(cs: unknown[], data: Float32Array, max: number, noSkins: boolean): number; _lmJellyPack(cs: unknown[]): number };
    Object.assign(B, { _lmPixi: { state: 'ready', jelly: true }, glCellInstanceData: new Float32Array(64 * 32), glCellMaxInstances: 64, glJellyStride: 11, glJellyStrokeStride: 7,
        glJellyVertexCapacity: 4096, glJellyVertexData: new Float32Array(4096 * 11), glJellyStrokeCapacity: 4096, glJellyStrokeData: new Float32Array(4096 * 7),
        glJellyIndexCapacity: 16384, glJellyIndexData: new Uint32Array(16384), glJellyDrawCapacity: 0, glSkinArray: {}, glSkinMap: {},
        _glSkinLayers: { max: 128, next: 0, used: new Array(128).fill(-1), owner: new Array(128).fill(null) },
        scale: 1, camX: 0, camY: 0, canvasWidth: 1920, canvasHeight: 1080, _glSkinFrame: 7 });
    /* the jelly arrays as the PixiJS scene has them (ensureWebGLJellyCapacity) */
    (B as unknown as { ensureWebGLJellyCapacity(...a: unknown[]): boolean }).ensureWebGLJellyCapacity(1, 1, 1, 1, 1, false);
    const pts = (n: number, rr: number): Array<{ x: number; y: number }> => Array.from({ length: n }, (_, i) => ({ x: Math.cos(i / n * 2 * Math.PI) * rr, y: Math.sin(i / n * 2 * Math.PI) * rr }));
    const mk = (o: Record<string, unknown>): { _webglRendered?: boolean; [k: string]: unknown } => Object.assign({ x: 0, y: 0, size: 60, color: '#3388ff', targetNick: 'a', skin: '', isPlayerCell: false, isPlayerCellMulti: false,
        isFood: false, isEjected: false, isVirus: false, removed: false, invisible: false, isInView() { return true; }, points: pts(24, 60), maxPointRad: 60 }, o);
    const cs = [mk({}), mk({ isPlayerCell: true, _lmGlowFg: 7 }), mk({ isPlayerCell: true, _lmGlowFg: 6 })];
    let okB: boolean;
    try { okB = (jelly ? B._lmJellyPack(cs) : B._lmCellPack(cs, B.glCellInstanceData as Float32Array, 64, false)) >= 0; } catch (e) { okB = false; console.log('     ' + (e instanceof Error ? e.message : String(e))); }
    check('cell batch, jelly ' + (jelly ? 'on' : 'off') + ': the glowing cell of this frame left out, the others drawn', okB && cs[0]._webglRendered === true && !cs[1]._webglRendered && cs[2]._webglRendered === true,
        okB + ' ' + cs.map((c) => c._webglRendered).join());
}

/* ---- no marks: no clear, overlay hidden ---- */
reset(); SEP.mate = 'Gladiator';
scene([makeCell({ x: 0, y: 40, size: 40, targetNick: 'mate' })]);
frame(S1);
delete SEP.mate;
r = frame(S1);
check('marks gone: WebGL frame without the overlay (hidden)', r.gl && !r.shown && r.d.n === 0, 'gl ' + r.gl + ' shown ' + r.shown);
check('  it was cleared once (it held marks)', r.ops.filter((o) => o === 'overlay:clear').length === 1, r.ops.join(' '));
r = frame(S1);
check('  next frame: no overlay clear at all', r.ops.filter((o) => o === 'overlay:clear').length === 0, r.ops.join(' '));

/* ---- Canvas2D / WebGL transitions ---- */
reset(); team(['mate']);
scene([makeCell({ x: -30, y: 30, size: 40, targetNick: 'mate' }), makeCell({ x: 80, y: 20, size: 30, targetNick: 'o' })]);
const t1 = frame(S1), t2 = frame(Object.assign({}, S1, { glOk: false })), t3 = frame(S1);
check('WebGL > Canvas2D > WebGL: every frame equal to Canvas2D', t1.gl && !t2.gl && t3.gl && t1.d.n === 0 && t2.d.n === 0 && t3.d.n === 0, [t1.d.n, t2.d.n, t3.d.n].join('/'));
check('  the Canvas2D frame hides the overlay', !t2.shown);

/* ---- high DPI ---- */
reset(); team(['mate']); chat('talk'); talker._lmChatAt = undefined;
const S2: ViewSpec = { W: 200, H: 140, dpr: 2, zoom: 0.8, camX: 20, camY: -10 };
talker.x = 90; talker.y = 30;
scene([makeCell({ x: -40, y: 30, size: 40, targetNick: 'mate' }), talker]);
frame(S2);
r = frame(S2);
check('DPR 2, zoom 0.8: WebGL, indicator and bubble survive, equal', r.gl && marks(r, R.indicator) > 0 && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px, max ' + r.d.max.toFixed(3));

/* ---- resize between frames ---- */
const S3: ViewSpec = Object.assign({}, S2, { W: 260, H: 150 });
SEP.talk = 'Gladiator';
r = frame(S3);
check('resized frame: overlay resized before its marks, marks kept, equal', r.gl && overlay.width === 520 && orderOk(r.ops) && r.d.n === 0, 'gl ' + r.gl + ' ' + overlay.width + 'x' + overlay.height + ' ' + r.d.n + ' px ' + r.ops.filter((o) => /^overlay/.test(o)).join(' > '));
r = frame(S3);
check('  next frame at the new size: equal', r.gl && r.d.n === 0, r.d.n + ' px');

/* ---- WebGL context loss ---- */
reset(); team(['mate']);
scene([makeCell({ x: -30, y: 30, size: 40, targetNick: 'mate' })]);
frame(S1);
R._lmPixi!.lost = true;
r = frame(S1);
check('context lost: Canvas2D, overlay hidden, equal', !r.gl && !r.shown && r.d.n === 0, 'gl ' + r.gl + ' shown ' + r.shown + ' ' + r.d.n + ' px');
R._lmPixi!.lost = false;
r = frame(S1);
check('context back: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');

/* ---- OVL-02: merge rings of split own cells ---- */
{
    const keepRings = R.drawMergeProgressRings;
    let ringCtx: string[] = [];
    R.drawMergeProgressRings = (c: unknown, _cells: unknown[]) => { ringCtx.push(c === overlay.getContext() ? 'overlay' : c === main.getContext() ? 'main' : 'other'); };
    const split = (): void => { reset(); LM.play = true; const a = makeCell({ x: -40, y: 0, size: 40, isPlayerCell: true }), b = makeCell({ x: 40, y: 0, size: 40, isPlayerCell: true }); scene([a, b]); LM.playerCells = [a, b]; };
    split();
    ringCtx = []; r = frame(S1);
    check('OVL-02 split own cells, Cursor tracking off: merge rings drawn on the shown overlay (above the GL cells)', r.gl && r.shown && ringCtx.join() === 'overlay', 'gl ' + r.gl + ' shown ' + r.shown + ' ' + ringCtx.join());
    setSettings({ map: { mergeTimer: true } }); windowObj.ExternalScripts = true;
    ringCtx = []; r = frame(S1);
    check('  with the seconds merge timer: no rings, no overlay for them', r.gl && !r.shown && ringCtx.length === 0, 'shown ' + r.shown + ' ' + ringCtx.join());
    delete windowObj.ExternalScripts;
    split(); LM.playerCells = LM.playerCells.slice(0, 1); scene(LM.playerCells as CellObj[]);
    ringCtx = []; r = frame(S1);
    check('  one own cell: no overlay', r.gl && !r.shown, 'shown ' + r.shown);
    const keepSp = G.spects, keepGas = G.getActiveSpect;
    const ownOf = (n: number) => LM.playerCellsMulti.filter((c) => c.spectator === n);
    G.spects = [{ number: 2, player: true }, { number: 3, player: true }];
    G.getActiveSpect = (n: number) => (n === 2 || n === 3) ? { number: n, player: true, getOwnPlayerCells: () => ownOf(n) } : null;
    const unitCell = (n: number, x: number): CellObj => Object.assign(makeCell({ x, y: 60, size: 40 }), { spectator: n, isPlayerCellMulti: true });
    R.drawMergeProgressRings = (c: unknown, cells: unknown[]) => { if (cells.length > 1) ringCtx.push(c === overlay.getContext() ? 'overlay' : c === main.getContext() ? 'main' : 'other'); };
    LM.play = false; LM.playerCells = []; scene([makeCell({ x: 0, y: -60, size: 40 })]);
    LM.playerCellsMulti = [unitCell(2, -60), unitCell(3, 60)];
    ringCtx = []; r = frame(S1);
    const oneEach = r.gl && !r.shown && ringCtx.length === 0;
    LM.playerCellsMulti.push(unitCell(2, -20));
    ringCtx = []; r = frame(S1);
    check('  multibox, two units of one cell each: no overlay; one unit split: its rings on the shown overlay',
        oneEach && r.gl && r.shown && ringCtx.join() === 'overlay', 'one each ' + oneEach + ' / shown ' + r.shown + ' ' + ringCtx.join());
    LM.playerCellsMulti = []; G.spects = keepSp; G.getActiveSpect = keepGas;
    R.drawMergeProgressRings = keepRings;
    LM.playerCells = []; reset();
}

/* ---- the real cell.draw, both branches: the chat bubble follows showChat only ---- */
windowObj.drawRender = R;
if (!R.cellsColored) R.cellsColored = {};
R.preDrawCellsColors = function () { };
G.lmMultiboxRing = () => null;
interface DrawCallRec { im: ImgLike | SoftCanvas | null; x: number; y: number; w: number; h: number; a: number }
class RecCtx extends SoftCtx {
    calls: DrawCallRec[];
    constructor(c: SoftCanvas) { super(c); this.calls = []; }
    override drawImage(im: ImgLike | SoftCanvas | null, ...args: number[]): void {
        this.calls.push({ im, x: args[0], y: args[1], w: args[2], h: args[3], a: this.globalAlpha });
        return super.drawImage(im, ...args);
    }
}
const recCv = new SoftCanvas(240, 160, 'rec'), recCtx = new RecCtx(recCv);
recCv._ctx = recCtx;
const errLog = console.error;
const drawErrSt = { count: 0 };
console.error = function (...args: unknown[]) { drawErrSt.count++; errLog.apply(console, args); };
function drawReal(c: CellObj, gl: boolean, zoom: number, moved?: boolean): DrawCallRec[] {
    const s: ViewSpec = Object.assign({}, S1, { zoom });
    ogario.viewScale = zoom; R.scale = zoom; windowObj.LM_DPR = 1; R._foregroundCtx = null;
    recCtx.setTransform(1, 0, 0, 1, 0, 0); recCtx.clearRect(0, 0, 240, 160); recCtx.calls.length = 0;
    worldTransform(recCtx, s);
    c._webglRendered = gl;
    c.draw(recCtx, moved);
    return recCtx.calls.filter((k) => c.chatCanvas && k.im === c.chatCanvas.txtCanvas);
}
const variants: Array<[string, Record<string, unknown>]> = [
    ['names and mass shown', {}],
    ['names off', { noNames: true }],
    ['mass off', { showMass: false }],
    ['names and mass off', { noNames: true, showMass: false }],
    ['own name and mass hidden', { hideMyName: true, hideMyMass: true }],
    ['enemy mass hidden', { hideEnemiesMass: true }],
    ['auto-hide names and mass', { autoHideNames: true, autoHideMass: true }]
];
let mtxOk = true, mtxInfo = '', mtxN = 0;
for (const own of [false, true]) {
    for (const zoom of [1, 0.4]) {
        const who = (own ? 'own' : 'enemy') + ' cell, zoom ' + zoom;
        const c = makeCell({ x: 5, y: 8, size: 60, targetNick: 'talk', isPlayerCell: own });
        let ref: string | null = null;
        for (const sc of [true, false]) {
            for (const [vn, vmap] of variants) {
                for (const gl of [false, true]) {
                    reset(); chat('talk');
                    setSettings({ map: Object.assign({ showChat: sc }, vmap), set: { textAlpha: 0.8 } });
                    LM.cells = [c];
                    const b = drawReal(c, gl, zoom);
                    mtxN++;
                    const tag = who + ', showChat ' + sc + ', ' + vn + ', ' + (gl ? 'WebGL' : 'Canvas2D');
                    if (!sc) { if (b.length) { mtxOk = false; mtxInfo += ' [' + tag + ': ' + b.length + ' bubbles]'; } continue; }
                    if (b.length !== 1) { mtxOk = false; mtxInfo += ' [' + tag + ': ' + b.length + ' bubbles]'; continue; }
                    const k = b[0], key = [k.x, k.y, k.w, k.h, k.a.toFixed(6)].join(',');
                    if (ref === null) ref = key;
                    else if (key !== ref) { mtxOk = false; mtxInfo += ' [' + tag + ': ' + key + ' vs ' + ref + ']'; }
                }
            }
        }
    }
}
check('real cell.draw, ' + mtxN + ' cases: showChat on = one bubble, off = none, same place and alpha whatever names/mass show (own/enemy, zoom 1/0.4, Canvas2D/WebGL)', mtxOk, mtxInfo);
reset(); chat('talk'); setSettings({ map: { noNames: true, showMass: false } });
{
    const c = makeCell({ x: 5, y: 8, size: 60, targetNick: 'talk', nick: 'stale' });
    LM.cells = [c];
    const b = drawReal(c, false, 1);
    check('names off with a stale this.nick: the bubble of targetNick', b.length === 1, b.length + ' bubbles');
    const ref = drawReal(makeCell({ x: 5, y: 8, size: 60, targetNick: 'talk' }), false, 1);
    check('  placed above where the nick would be (not on the cell centre)', b.length === 1 && ref.length === 1 && b[0].y === ref[0].y && b[0].y < c.y, b.length && (b[0].y + ' vs ' + (ref[0] && ref[0].y)));
    c._lmDrawNoText = true;
    const n1 = drawReal(c, false, 1).length, n2 = drawReal(c, true, 1).length;
    c._lmDrawNoText = false;
    check('removed cell drawn without text (_lmDrawNoText): no bubble in either branch', n1 === 0 && n2 === 0, n1 + '/' + n2);
    c.moveCell = function () { };
    const n3 = drawReal(c, false, 1, true).length;
    check('cell drawn with cellMoved: no bubble', n3 === 0, n3);
    const sm = makeCell({ x: 5, y: 8, size: 40, targetNick: 'talk' });
    const n4 = drawReal(sm, false, 1).length + drawReal(sm, true, 1).length;
    check('cell of size 40 or less: no bubble (as before)', n4 === 0, n4);
}
{
    const hatImg = windowObj.iconSpecialSkinEffectsHat3;
    let ok = true, info = '';
    for (const cs of [true, false]) {
        const n: number[] = [], f: number[] = [];
        for (const gl of [false, true]) {
            reset(); SEP.hatty = 'Hat';
            setSettings({ map: { customSkins: cs, vanillaSkins: true, ownVanillaSkin: true, FBTracking: true } });
            application.customSkinsMap = { hattyfacebookskin: 'fbk' }; application.customSkinsCache = { fbk_cached4: fbImage };
            application.skins = { hatty: img('hattySkin', 64, 64) };
            const c = makeCell({ x: 5, y: 8, size: 60, targetNick: 'hatty' });
            LM.cells = [c];
            drawReal(c, gl, 1);
            n.push(recCtx.calls.filter((k) => k.im === hatImg).length);
            f.push(recCtx.calls.filter((k) => k.im === fbImage).length);
        }
        info += ' [custom skins ' + cs + ': hat Canvas2D ' + n[0] + ' / WebGL ' + n[1] + ', badge ' + f[0] + ' / ' + f[1] + ']';
        if (n[0] !== n[1] || n[0] !== (cs ? 1 : 0) || f[0] !== f[1] || f[0] !== (cs ? 1 : 0)) ok = false;
    }
    check('real cell.draw: hat and FB badge in both branches with custom skins on, in neither with them off (vanilla skins on)', ok, info);
}
check('real cell.draw: no draw errors', drawErrSt.count === 0, drawErrSt.count);
console.error = errLog;

/* frames with names and mass hidden: one bubble per frame, equal to Canvas2D, zoom changes */
reset(); chat('talk'); setSettings({ map: { noNames: true, showMass: false } });
{
    const t2 = makeCell({ x: 10, y: -10, size: 60, targetNick: 'talk' });
    scene([t2, makeCell({ x: -90, y: 40, size: 30, targetNick: 'b' })]);
    frame(S1);
    t2.chatCanvas!.txtCanvas.name = 'chatTxt';
    let ok = true, info = '';
    for (const zoom of [1, 0.7, 1.3]) {
        const fr = frame(Object.assign({}, S1, { zoom }));
        const fr2 = frame(Object.assign({}, S1, { zoom }));
        const n = fr2.ops.filter((o) => /^(main|overlay|gl):draw:chatTxt$/.test(o)).length;
        if (!(fr.d.n === 0 && fr2.d.n === 0 && fr2.gl && n === 1)) { ok = false; info += ' [zoom ' + zoom + ': gl ' + fr2.gl + ' ' + fr.d.n + '/' + fr2.d.n + ' px, ' + n + ' bubbles]'; }
    }
    check('names and mass off, zoom 1/0.7/1.3: WebGL, exactly one bubble per frame, equal to Canvas2D', ok, info);
    scene([t2, makeCell({ x: 15, y: 40, size: 90, targetNick: 'cover' })]);
    frame(S1);
    r = frame(S1);
    check('names and mass off, later bigger cell over the bubble: WebGL, equal', r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
}

/* ---- the per-frame chat lookup (lmWorldChatLookup of the world frame step, core/world/frame-step.js;
 * renderFrame reads the nick field and hands it in): built only for showChat, stops at expiry ---- */
const lookA = src.indexOf('function lmWorldChatLookup(');
if (lookA < 0) throw new Error('lmWorldChatLookup not found in ogario.v4.js');
const makeLookup = new Function('window', 'defaultmapsettings', block(src, lookA) + '\nreturn lmWorldChatLookup;') as
    (w: unknown, dms: unknown) => (map: Map<string, ChatEntry>, now: number, myNick: string | null) => void;
let histReads = 0;
interface ChatRec { nick: string; message: string; time: number }
function history(lines: ChatRec[]): ChatRec[] {
    return new Proxy(lines, { get(t, k) { if (typeof k === 'string' && /^\d+$/.test(k)) histReads++; return (t as unknown as Record<string | symbol, unknown>)[k]; } });
}
function lookup(mapOver: Record<string, unknown>, chatLines: ChatRec[], cmdLines: ChatRec[], myNick: string, host?: { _chatLookup: Map<string, ChatEntry> | null }): Map<string, ChatEntry> {
    setSettings({ map: mapOver });
    const app = { chatHistory: history(chatLines), commandHistory: history(cmdLines), lastSentNick: null };
    const h = host || { _chatLookup: null };
    const map = h._chatLookup || (h._chatLookup = new Map());
    histReads = 0;
    makeLookup({ application: app }, ms)(map, LM.time, myNick || null);
    return map;
}
{
    const now = LM.time, old: ChatRec[] = [];
    for (let i = 0; i < 2000; i++) old.push({ nick: 'p' + (i % 50), message: 'old ' + i, time: now - 600000 + i });
    const live: ChatRec[] = [{ nick: 'a', message: 'hi', time: now - 9000 }, { nick: 'me', message: 'mine', time: now - 5000 }, { nick: 'a', message: 'newer', time: now - 1000 }];
    const cmds: ChatRec[] = [{ nick: 'p1', message: 'old cmd', time: now - 60000 }, { nick: 'b', message: 'cmd', time: now - 2000 }];
    let m = lookup({ showChat: false }, old.concat(live), cmds, 'me');
    check('chat lookup with showChat off: empty, no history line read', m.size === 0 && histReads === 0, m.size + ' entries, ' + histReads + ' reads');
    m = lookup({ showChat: true, showChatMyOwn: false }, old.concat(live), cmds, 'me');
    check('chat lookup: live lines only, newest per nick, own line left out (showChatMyOwn off)', m.size === 2 && m.get('a')!.message === 'newer' && m.get('b')!.message === 'cmd' && !m.has('me'), [...m.keys()].join(','));
    check('  the scans stop at the first expired line (not at 2000 old ones)', histReads <= live.length + cmds.length + 2, histReads + ' reads');
    m = lookup({ showChat: true, showChatMyOwn: true }, old.concat(live), cmds, 'me');
    check('chat lookup with showChatMyOwn on: own line in', m.has('me') && m.get('me')!.message === 'mine', [...m.keys()].join(','));
    const dr: { _chatLookup: Map<string, ChatEntry> | null } = { _chatLookup: null };
    const mine: ChatRec[] = [{ nick: 'p2nick', message: 'mine', time: now - 1000 }];
    lookup({ showChat: true, showChatMyOwn: false }, mine, [], 'p1nick', dr);
    m = lookup({ showChat: true, showChatMyOwn: false }, mine, [], 'p2nick', dr);
    check('chat lookup: a nick set in code (profile switch) is your own nick from the next frame (no stale copy)', !m.has('p2nick'), [...m.keys()].join(','));
    m = lookup({ showChat: true }, [{ nick: 'a', message: 'chat', time: now - 3000 }], [{ nick: 'a', message: 'cmd later', time: now - 1000 }], 'me');
    check('chat lookup: a later command line replaces the chat line of that nick', m.get('a')!.message === 'cmd later', m.get('a') && m.get('a')!.message);
}

/* ---- why a frame is Canvas2D: the frame counters by reason ---- */
reset(); team(['mate']);
const mate2 = makeCell({ x: 0, y: 40, size: 40, targetNick: 'mate' });
scene([mate2]);
R._lmGlWhyN = null;
for (let i = 0; i < 3; i++) frame(S1);
const counts = R._lmGlWhyN;
SEP.mate = 'Gladiator';
scene([mate2, makeCell({ x: 10, y: -70, size: 60, targetNick: 'big' })]);
frame(S1); frame(S1);
delete SEP.mate;
scene([mate2]);
frame(Object.assign({}, S1, { batchFail: true }));
R._lmPixi!.lost = true;
r = frame(S1);
check('context lost (no context): Canvas2D, equal', !r.gl && r.d.n === 0, 'gl ' + r.gl + ' ' + r.d.n + ' px');
/* the PixiJS canvas backend drawing: the Canvas2D painters draw its frame (OFF) */
const canvasActive = R._lmPixiCanvasActive;
R._lmPixiCanvasActive = () => true;
team(['mate']);
frame(S1);
R._lmPixiCanvasActive = canvasActive;
setSettings(); team(['mate']);
R._lmPixi!.lost = false;
frame(S1);
const C = R._lmGlWhyN as number[] | null, GLW = R.GLW || {};
check('renderer counters exist (real renderFrame lines)', !!(runWhy && runCount && C && C.length === 32), 'why ' + !!runWhy + ' count ' + !!runCount);
if (C) {
    const named = (k: string): number => C[GLW[k]];
    check('  4 PixiJS frames, 2 coveredEffect, 1 batch, 1 contextLost, 1 off (the PixiJS canvas backend), no reset (the cooldown is gone)', named('PIXI') === 4 && named('WEBGL') === 0 && named('COVER_FX') === 2 && named('BATCH') === 1 &&
        named('LOST') === 1 && named('OFF') === 1 && named('RESET') === 0, Array.from(C).map((v, i) => v ? R.GLW_IDS[i] + ' ' + v : '').filter(Boolean).join(', '));
    check('  context back: the gate passes again', R._lmGlWhy === GLW.WEBGL, R.GLW_IDS[R._lmGlWhy]);
    check('  one counter array for all frames (no per-frame allocation)', C === counts);
    check('  every reason has a name', Object.keys(GLW).every((k) => typeof R.GLW_IDS[GLW[k]] === 'string') && new Set(R.GLW_IDS).size === R.GLW_IDS.length);
}

/* ---- Dying Light: no WebGL fallback of its own (the BODY_FX gate is gone) ---- */
reset();
scene([makeCell({ x: 0, y: 0, size: 70, targetNick: 'zed' })]);
G.dyinglight1load = 'yes';
r = frame(S1);
G.dyinglight1load = 'no';
check('Dying Light saved on: the frame stays WebGL (no "bodyFx" Canvas2D frame), equal', r.gl && why() !== 'bodyFx' && r.d.n === 0, 'gl ' + r.gl + ' ' + why() + ' ' + r.d.n + ' px');

/* ---- the mark box check of later cells: same first hit as the full scan, far cells skip it ---- */
reset(); setSettings();
{
    const fullScan = (cell: CellObj, n: number): number => {
        const rb = cell.size * 1.15 + 4, x = cell.x, y = cell.y, b = R._lmFxBoxes;
        R._lmLabelExt(cell);
        const lw = R._lmExtW, lh = R._lmExtH;
        for (let k = 0; k < n; k += 4) {
            const x0 = b[k], y0 = b[k + 1], x1 = b[k + 2], y1 = b[k + 3];
            let hit = lw > 0 && x - lw < x1 && x + lw > x0 && y - lh < y1 && y + lh > y0;
            if (!hit) {
                const ddx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0, ddy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
                hit = ddx * ddx + ddy * ddy < rb * rb;
            }
            if (hit) return R._lmFxKinds[k >> 2] || R.GLW.COVERED;
        }
        return 0;
    };
    let s = 11;
    const rnd = (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const kinds = [R.GLW.COVER_TEAM, R.GLW.COVER_CHAT, R.GLW.COVER_FB, R.GLW.COVER_FX, R.GLW.COVER_LABELS];
    let same = true, hits = 0, misses = 0, info = '';
    for (let round = 0; round < 40 && same; round++) {
        let n = 0;
        const boxes = 1 + (rnd() * 30 | 0), cx = (rnd() - 0.5) * 8000, cy = (rnd() - 0.5) * 8000;
        for (let k = 0; k < boxes; k++) {
            const x0 = cx + (rnd() - 0.5) * 1500, y0 = cy + (rnd() - 0.5) * 1500;
            const m = R._lmFxPush(n, x0, y0, x0 + rnd() * 300, y0 + rnd() * 200, kinds[rnd() * kinds.length | 0]);
            n = round % 3 === 0 && k === boxes - 1 && boxes > 1 ? n : m;
        }
        for (let t = 0; t < 200; t++) {
            const near = rnd() < 0.5;
            const cell = makeCell({ x: (near ? cx : 0) + (rnd() - 0.5) * (near ? 2500 : 14000), y: (near ? cy : 0) + (rnd() - 0.5) * (near ? 2500 : 14000),
                size: 10 + rnd() * 600, targetNick: rnd() < 0.6 ? 'cell' + t : '' });
            const want = fullScan(cell, n), got = R._lmFxCovered(cell, n);
            if (want) hits++; else misses++;
            if (want !== got) { same = false; info = 'round ' + round + ' cell ' + t + ' want ' + want + ' got ' + got; break; }
        }
    }
    check('mark boxes: a later cell gets the same first covering box as the full scan (8000 cells, hits and misses)', same && hits > 100 && misses > 100, info || hits + ' hits ' + misses + ' misses');
    {
        const realSync = R._lmFxGridSync;
        let grid = 0, same2 = true, hits2 = 0, misses2 = 0, info2 = '', glows = 0, drops = 0;
        R._lmFxGridSync = function (this: DrawRenderObj, m: number) { grid++; return realSync.call(this, m); };
        const keepScale = R.scale;
        R.scale = 0.3;
        for (let round = 0; round < 30 && same2; round++) {
            let m = 0;
            const boxes = 40 + (rnd() * 400 | 0), spread = round % 2 ? 9000 : 2500, cx = (rnd() - 0.5) * 4000, cy = (rnd() - 0.5) * 4000;
            R.camX = cx; R.camY = cy;
            for (let k = 0; k < boxes && same2; k++) {
                const x0 = cx + (rnd() - 0.5) * spread, y0 = cy + (rnd() - 0.5) * spread, r2 = rnd();
                if (r2 < 0.08) {
                    const gc = makeCell({ x: x0, y: y0, size: 20 + rnd() * 300, targetNick: rnd() < 0.5 ? 'g' + k : '', isPlayerCell: true });
                    m = R._lmCellGlow(gc, m, null, null, null, null, false);
                    glows++;
                } else if (r2 < 0.13 && m >= 12) {
                    m -= 4 * (1 + (rnd() * 3 | 0));
                    drops++;
                } else {
                    const w = rnd() < 0.03 ? 6000 : rnd() * 300, h = rnd() < 0.03 ? 6000 : rnd() * 200;
                    m = R._lmFxPush(m, x0, y0, x0 + w, y0 + h, kinds[rnd() * kinds.length | 0]);
                }
                if (k % 7) continue;
                for (let t = 0; t < 12; t++) {
                    const cell = makeCell({ x: cx + (rnd() - 0.5) * spread * 1.2, y: cy + (rnd() - 0.5) * spread * 1.2,
                        size: 10 + rnd() * (rnd() < 0.1 ? 1500 : 200), targetNick: rnd() < 0.6 ? 'cell' + t : '' });
                    const want = fullScan(cell, m), got = R._lmFxCovered(cell, m);
                    if (want) hits2++; else misses2++;
                    if (want !== got) { same2 = false; info2 = 'round ' + round + ' box ' + k + ' (' + m / 4 + ' boxes) want ' + want + ' got ' + got; break; }
                }
            }
        }
        R._lmFxGridSync = realSync;
        R.scale = keepScale; R.camX = 0; R.camY = 0;
        check('  many boxes (grid): the same first covering box as the full scan, with glowing cells, dropped boxes and boxes over many squares',
            same2 && grid > 100 && hits2 > 500 && misses2 > 500 && glows > 50 && drops > 50, info2 || hits2 + ' hits ' + misses2 + ' misses, ' + grid + ' grid asks, ' + glows + ' glows, ' + drops + ' drops');
    }
    let n = 0;
    for (let k = 0; k < 200; k++) n = R._lmFxPush(n, k * 3, 0, k * 3 + 20, 20, R.GLW.COVER_TEAM);
    const real = R._lmFxBoxes;
    let reads = 0;
    R._lmFxBoxes = new Proxy(real, { get(t, p) { if (typeof p === 'string' && /^\d+$/.test(p)) reads++; return t[Number(p)]; } });
    const far = makeCell({ x: 5000, y: 5000, size: 80, targetNick: 'far' });
    const got = R._lmFxCovered(far, n);
    R._lmFxBoxes = real;
    check('  a cell far from all 200 marks: no hit, no box read', got === 0 && reads === 0, reads + ' reads');
}

/* section: gradient bubbles with the real drawRender on a recording 2D context */
{
    const Fb = rendererFactory(src);
    const Db = new Function('return ' + Fb.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
    const LMb: { play: boolean; playerCells: Array<Record<string, unknown>>; playerCellsMulti: Array<Record<string, unknown>>; cursorX: number; cursorY: number; integrity: boolean; indexedCells?: Record<number, unknown> | undefined; selected?: number | null | undefined; lineSplitTarget?: { x: number; y: number } | undefined; getLineSplitCell?: (() => unknown) | undefined } =
        { play: true, playerCells: [], playerCellsMulti: [], cursorX: 0, cursorY: 0, integrity: true };
    const envB = { window: { navigator: {}, devicePixelRatio: 1, legendmod: {} as Record<string, unknown>, multiboxPlayerEnabled: 0 }, LM: LMb, application: {}, defaultSettings: Db.defaultSettings,
        defaultmapsettings: Db.defaultmapsettings, ogarcopythelb: {}, ogario: {} };
    const Rb = new Function('return (' + Fb.factory + ')')()(envB) as DrawRenderObj;

    interface RecCanvasCtx {
        save(): void;
        restore(): void;
        translate(x: number, y: number): void;
        rotate(a: number): void;
        createLinearGradient(...a: number[]): { addColorStop(o: number, c: string): void };
        fillStyle: unknown;
        globalAlpha: number;
        beginPath(): void;
        arc(...a: unknown[]): void;
        fill(): void;
    }
    function recorder(): { ctx: RecCanvasCtx; log: string[] } {
        const log: string[] = [];
        const n = (v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
        const grad = (args: number[]) => ({ addColorStop: (...a: unknown[]) => log.push('stop ' + a.map(n).join(',')), _a: args });
        const ctx = new Proxy({}, {
            get(_t, k) {
                if (k === 'createLinearGradient') return (...a: number[]) => { log.push('grad ' + a.map(n).join(',')); return grad(a); };
                return (...a: unknown[]) => log.push(String(k) + ' ' + a.map(n).join(','));
            },
            set(_t, k, v) { log.push(String(k) + '=' + (v && typeof v === 'object' && '_a' in v ? 'grad' : n(v))); return true; }
        }) as RecCanvasCtx;
        return { ctx, log };
    }
    const clearOf = (c: string): string => 'rgba(' + [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(',') + ',0)';
    interface BubbleCell { x: number; y: number; size: number; targetX: number; targetY: number }
    function reference(cellsList: Array<BubbleCell | null>, angleOf: (t: BubbleCell) => number, color: string, alpha: number, resetAlpha: boolean): string[] {
        const { ctx, log } = recorder();
        for (const t of cellsList) {
            if (!t) continue;
            const r2 = t.size / 3;
            ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(angleOf(t));
            const g = ctx.createLinearGradient(0, -t.size, 0, r2 * 2 - t.size);
            g.addColorStop(0, color); g.addColorStop(1, clearOf(color));
            ctx.fillStyle = g; ctx.globalAlpha = alpha; ctx.beginPath();
            ctx.arc(0, -(t.size - r2), r2, 0, Math.PI * 2, false); ctx.fill();
            if (resetAlpha) ctx.globalAlpha = 1;
            ctx.restore();
        }
        return log;
    }
    const cellsList: Array<BubbleCell | null> = [{ x: 100, y: -40, size: 90, targetX: 130, targetY: 10 }, null, { x: -300, y: 250, size: 33, targetX: -300, targetY: 250 },
        { x: 7, y: 9, size: 400, targetX: -50, targetY: -80 }];
    const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
    const noReset = (log: string[]): string[] => log.filter((x, i) => !(x === 'globalAlpha=1' && log[i + 1] === 'restore '));

    {
        const { ctx, log } = recorder();
        Rb.drawBubbleCircles(ctx, cellsList, 15, 13, 0.75, '#ff0000');
        const ref = reference(cellsList, (t) => Math.atan2(t.targetX - t.x, t.y - t.targetY), '#ff0000', 0.75, true);
        check('opponent bubbles: the same canvas calls as before (direction of movement)', same(noReset(log), noReset(ref)), log.length + ' vs ' + ref.length);
        check('opponent bubbles: one gradient per cell', log.filter((x) => x.startsWith('grad ')).length === 3);
    }
    {
        const recs = cellsList.map((c, i) => c && Object.assign({}, c, i === 0 ? { threatLevel: 2, motionConfidence: 0.92 } : i === 2 ? { threatLevel: 2, motionConfidence: 0 } : { threatLevel: 1, motionConfidence: 0.5 }));
        const { ctx, log } = recorder();
        Rb.drawBubbleCircles(ctx, recs, 15, 13, 0.75, '#ff0000');
        const alphas = log.filter((x) => x.startsWith('globalAlpha=') && x !== 'globalAlpha=1').join();
        check('opponent bubbles: an approaching player\'s bubble up to full alpha by the motion trust (0.98), the others 0.75', alphas === 'globalAlpha=0.98,globalAlpha=0.75,globalAlpha=0.75', alphas);
        const strip = (l: string[]): string[] => l.filter((x) => !x.startsWith('globalAlpha='));
        const ref = recorder();
        Rb.drawBubbleCircles(ref.ctx, cellsList, 15, 13, 0.75, '#ff0000');
        check('...the same place, direction and gradient as without it', same(strip(log), strip(ref.log)));
    }
    {
        Db.defaultmapsettings.renderBackend = 'canvas';
        Db.defaultSettings.darkTheme = true;
        Db.defaultSettings.cursorTrackingColor = '#00ccff';
        const { ctx, log } = recorder();
        Rb.drawBCursorTracking(ctx, cellsList, 500, -200);
        const ref = reference(cellsList, (t) => Math.atan2(-200 - t.y, 500 - t.x) + Math.PI / 2, '#00ccff', 0.75, false);
        check('cursor bubble (Canvas2D): the same canvas calls as before (toward the cursor)', same(noReset(log), noReset(ref)), log.length + ' vs ' + ref.length);
        Db.defaultSettings.darkTheme = false;
        const r2 = recorder();
        Rb.drawBCursorTracking(r2.ctx, cellsList, 500, -200);
        check('cursor bubble: light theme alpha 0.35', r2.log.indexOf('globalAlpha=0.35') >= 0);
    }
    {
        const names: Record<string, string> = { red: '#ff0000' };
        G.document = { createElement: () => ({ getContext: () => {
            let fs = '#000000';
            return { get fillStyle() { return fs; }, set fillStyle(v: unknown) { const c = String(v).toLowerCase(); if (/^#[0-9a-f]{6}$/.test(c)) fs = c; else if (names[c]) fs = names[c]; else if (/^rgba?\(/.test(c)) fs = c; } };
        } }) };
        const isColour = (c: string): boolean => /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) || /^rgba?\([\d.,\s%]+\)$/i.test(c) || !!names[c];
        const strictCtx = () => {
            const st: { depth: number; stops: string[]; fills: number; ctx: { save(): void; restore(): void; translate(): void; rotate(): void; beginPath(): void; arc(): void; fill(): void; createLinearGradient(): { addColorStop(o: number, c: string): void } } } = {
                depth: 0, stops: [], fills: 0,
                ctx: null as unknown as { save(): void; restore(): void; translate(): void; rotate(): void; beginPath(): void; arc(): void; fill(): void; createLinearGradient(): { addColorStop(o: number, c: string): void } }
            };
            st.ctx = { save() { st.depth++; }, restore() { st.depth--; }, translate() { }, rotate() { }, beginPath() { }, arc() { }, fill() { st.fills++; },
                createLinearGradient() { return { addColorStop(_o: number, c: string) { if (!isColour(c)) throw new SyntaxError('addColorStop: ' + c); st.stops.push(c); } }; } };
            return st;
        };
        const cell = { x: 10, y: 20, size: 90 };
        const want: Record<string, string> = { '#f0f': 'rgba(255,0,255,0)', red: 'rgba(255,0,0,0)', '#8000ffcc': 'rgba(128,0,255,0)', 'rgba(0, 200, 10, 0.5)': 'rgba(0,200,10,0)' };
        const keep = Db.defaultSettings.splitRangeColor;
        for (const col of Object.keys(want)) {
            for (const fn of ['bubble', 'FB arrow']) {
                const st = strictCtx();
                let err = '';
                try {
                    if (fn === 'bubble') Rb._lmDrawGradBubble(st.ctx, cell, 0.5, col, 0.75);
                    else { Db.defaultSettings.splitRangeColor = col; Rb.drawFBTracking(st.ctx, [cell], 500, 500); }
                } catch (e) { err = e instanceof Error ? e.message : String(e); }
                check('OVL-01 ' + fn + ' in ' + JSON.stringify(col) + ': no throw, save stack balanced, fades to ' + want[col],
                    !err && st.depth === 0 && st.fills === 1 && st.stops[1] === want[col], err || ('depth ' + st.depth + ' stops ' + st.stops.join(' ')));
            }
        }
        {
            const st = strictCtx();
            let err = '';
            try { Rb._lmDrawGradBubble(st.ctx, cell, 0, 'notacolour', 0.75); Db.defaultSettings.splitRangeColor = 'notacolour'; Rb.drawFBTracking(st.ctx, [cell], 500, 500); } catch (e) { err = e instanceof Error ? e.message : String(e); }
            check('OVL-01 a string that is no colour: nothing drawn, no throw, save stack balanced', !err && st.depth === 0 && st.fills === 0, err || ('depth ' + st.depth));
        }
        {
            const st = strictCtx();
            st.ctx.arc = () => { throw new Error('arc'); };
            try { Rb._lmDrawGradBubble(st.ctx, cell, 0, '#00ff00', 0.75); } catch (_e) { }
            try { Db.defaultSettings.splitRangeColor = '#00ff00'; Rb.drawFBTracking(st.ctx, [cell], 500, 500); } catch (_e) { }
            check('OVL-01 a canvas call that throws: save/restore still balanced (try/finally)', st.depth === 0, 'depth ' + st.depth);
        }
        Db.defaultSettings.splitRangeColor = keep;
        delete G.document;
    }
    {
        const keepPt = Rb.getLegendWorldAttachedRenderPoint;
        Rb.getLegendWorldAttachedRenderPoint = (x: number, y: number, out?: Record<string, number>) => { const o = out || {}; o.x = x + 1000; o.y = y + 2000; o.localScale = 1; o.weight = 1; return o; };
        const cell = { x: 10, y: 20, size: 90 };
        const a = recorder();
        Rb._lmDrawGradBubble(a.ctx, cell, 0, '#ff0000', 0.75);
        check('OVL-05 bubble: on the cell as the map event draws it', a.log.includes('translate 1010,2020'), a.log.filter((x) => x.startsWith('translate')).join());
        const keepSel = [LMb.indexedCells, LMb.selected, Db.defaultmapsettings.stickyCell] as const;
        LMb.indexedCells = { 7: cell }; LMb.selected = 7; Db.defaultmapsettings.stickyCell = true;
        const b = recorder();
        Rb.drawRings(b.ctx as unknown as SoftCtx);
        check('OVL-05 Sticky cell ring (Canvas2D): on the cell as the map event draws it', b.log.some((x) => x.startsWith('arc 1010,2020,')), b.log.filter((x) => x.startsWith('arc')).join());
        LMb.indexedCells = keepSel[0]; LMb.selected = keepSel[1]; Db.defaultmapsettings.stickyCell = keepSel[2];
        const keepLs = [LMb.lineSplitTarget, LMb.getLineSplitCell, Db.defaultmapsettings.renderBackend] as const;
        LMb.lineSplitTarget = { x: 500, y: -300 }; LMb.getLineSplitCell = () => cell; Db.defaultmapsettings.renderBackend = 'canvas';
        const c = recorder();
        Rb.drawLineSplitGuide(c.ctx);
        check('OVL-05 line split guide (Canvas2D): both ends as the map event draws them', c.log.includes('moveTo 1010,2020') && c.log.includes('lineTo 1500,1700'), c.log.filter((x) => /^(moveTo|lineTo)/.test(x)).join());
        LMb.lineSplitTarget = keepLs[0]; LMb.getLineSplitCell = keepLs[1]; Db.defaultmapsettings.renderBackend = keepLs[2];
        Rb.getLegendWorldAttachedRenderPoint = keepPt;
    }
    {
        const calls: string[] = [];
        Rb.drawSplitVectorGuide = () => calls.push('line');
        Rb.drawMergeProgressRings = () => { };
        Rb.drawBCursorTracking = () => calls.push('bubble');
        Rb.drawFBTracking = () => { };
        Rb.ctx = recorder().ctx as unknown as SoftCtx;
        LMb.playerCells = [{ x: 1, y: 1, size: 50, isInView: () => true }];
        LMb.cursorX = 300; LMb.cursorY = 300;
        const S = Db.defaultmapsettings;
        S.FBTracking = false;
        const run = (ct: boolean, bubble: boolean): string => {
            calls.length = 0; S.cursorTracking = ct; S.bubbleCursorTracker = bubble;
            Rb.drawPostCellOverlays(Rb.ctx); Rb.drawMiscRings();
            return calls.join(',') || 'nothing';
        };
        check('Cursor tracking off, line look: nothing', run(false, false) === 'nothing', run(false, false));
        check('Cursor tracking on, line look: the line only', run(true, false) === 'line', run(true, false));
        check('Cursor tracking on, bubble look: the bubble only', run(true, true) === 'bubble', run(true, true));
        check('Cursor tracking off, bubble look chosen: nothing (the bubble is a look of Cursor tracking)', run(false, true) === 'nothing', run(false, true));
        const bHolder: { cells: Array<Record<string, unknown>> | null } = { cells: null };
        Rb.drawBCursorTracking = (_c: unknown, cellsArg: unknown[]) => { bHolder.cells = cellsArg as Array<Record<string, unknown>>; };
        envB.window.legendmod.playerCellsMulti = [{ x: 5, y: 5, size: 40, spectator: 2 }, { x: 9, y: 9, size: 40, spectator: 3 }];
        const ownOf = (n: number) => (envB.window.legendmod.playerCellsMulti as Array<Record<string, unknown>>).filter((c) => c.spectator === n);
        G.getActiveSpect = (n: number) => (n === 2 || n === 3) ? { number: n, player: true, getOwnPlayerCells: () => ownOf(n) } : null;
        envB.window.multiboxPlayerEnabled = 2;
        S.cursorTracking = true; S.bubbleCursorTracker = true;
        Rb.drawMiscRings();
        check('bubble look, unit 2 selected: drawn on unit 2\'s own cells only', !!bHolder.cells && bHolder.cells.length === 1 && bHolder.cells[0].spectator === 2,
            bHolder.cells && bHolder.cells.map((x) => x.spectator).join('+'));
        envB.window.multiboxPlayerEnabled = 0;
        Rb.drawMiscRings();
        check('bubble look, main player selected: drawn on the main player\'s cells', bHolder.cells === LMb.playerCells);
        delete envB.window.legendmod.playerCellsMulti;
        delete G.getActiveSpect;
        S.cursorTracking = false; S.bubbleCursorTracker = false;
    }
}

/* the cell mass text always shows the current mass */
if (haveMethods.includes('setMass')) {
    reset();
    ms.massFormat = 1; ms.hudRelativeMass = false;
    const c = makeCell({ size: 400, shortMass: false });
    c.setMass(400); c.drawMass(main.getContext());
    c.setMass(402); c.drawMass(main.getContext());
    check('mass text: a 1% change is drawn at once', c.redrawMass === true && c.massTxt === '1616' && c.massCanvas!.txt === '1616', c.redrawMass + ' ' + c.massTxt + ' ' + (c.massCanvas && c.massCanvas.txt));
    const k = makeCell({ size: 400, shortMass: true });
    k.setMass(400);
    const kTxt = k.massTxt;
    k.shortMass = false;
    k.setMass(401);
    check('mass text: 12.3k -> exact redraws the exact number at once', kTxt === '1.6k' && k.redrawMass === true && k.massTxt === '1608', kTxt + ' ' + k.redrawMass + ' ' + k.massTxt);
}

/* section: Dying Light in the world renderers with the real code */
if (src.includes('\nfunction lmWorldSkinKey(')) {
    const Fd = rendererFactory(src);
    const Dd = new Function('return ' + Fd.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
    const LMd: LMObj = { cells: [], playerCells: [], playerCellsMulti: [], play: false, showCustomSkins: true, gameMode: ':ffa', hideSmallBots: false, indexedCells: {}, selected: null, time: 0, arrowFB: null, cursorX: 0, cursorY: 0, mapMinX: -500, mapMinY: -500, mapMaxX: 500, mapMaxY: 500 };
    const loads: string[] = [];
    const OWN = 'https://own.test/a.png', PEND = 'https://own.test/pending.png', ZOMBIE = 'https://www.legendmod.ml/LMexpress/assets/icons/icondyinglightzombie.png';
    const app: AppObj = { customSkinsMap: {}, customSkinsCache: { [OWN]: { width: 9, height: 9 } }, _lmSkinCacheKey(u: string) { return u; }, loadSkin(_c: unknown, u: unknown) { loads.push(String(u)); },
        getCustomSkin() { return null; }, customSkinKey() { return null; }, getCachedSkin() { return null; }, _lmTouchSkin() { }, setAutoHideCellInfo() { return false; } };
    const win: { legendmod: LMObj; application: AppObj; LMDyingLight?: unknown } = { legendmod: LMd, application: app };
    const envD = { window: win, LM: LMd, application: app, defaultSettings: Dd.defaultSettings, defaultmapsettings: Dd.defaultmapsettings, ogarcopythelb: {}, ogario: {} };
    const Rd = new Function('return (' + Fd.factory.replace(/return R;\n\}$/, 'R.__dl = { sync: lmDlSync, key: lmWorldSkinKey, virus: function () { return _lmDlVirus; }, vdraw: lmDlVirusDraw }; return R;\n}') + ')')()(envD) as DrawRenderObj & {
        __dl: { sync(): boolean; key(c: Record<string, unknown>, k: string | null): string | null; virus(): string | null; vdraw(c: unknown, vir: unknown, r: number, j: boolean): void };
    };
    const X = Rd.__dl;
    const cell = (o: Record<string, unknown>): Record<string, unknown> => Object.assign({ x: 0, y: 0, size: 60, targetNick: 'enemy', isPlayerCell: false, isPlayerCellMulti: false, isFood: false, isEjected: false, isVirus: false, removed: false, invisible: false }, o);
    const enemy = cell({});
    const dlState = { asked: 0, vtOn: true };
    const dl: { on: boolean; bg?: { img: ImgLike; alpha?: number; grade?: string; gradeA?: number; fog?: ImgLike; fogA?: number; fogStill?: boolean } | null; isEnabled(): boolean; getFallbackSkinKey(): string; getBackground(): unknown; virusTexture?: () => string | null } = {
        on: false, isEnabled() { return this.on; }, getFallbackSkinKey() { dlState.asked++; return ZOMBIE; }, getBackground() { return this.bg || null; }
    };

    check('Dying Light off: lmDlSync says off', X.sync() === false);
    check('  a cell keeps its own key, no key stays none', X.key(enemy, OWN) === OWN && X.key(enemy, null) === null && X.key(enemy, PEND) === PEND);
    win.LMDyingLight = dl;
    check('  LMDyingLight off: the same keys, its skin never asked', X.sync() === false && X.key(enemy, null) === null && X.key(enemy, OWN) === OWN && dlState.asked === 0 && loads.length === 0, dlState.asked + ' ' + loads.length);

    dl.on = true;
    check('Dying Light on: lmDlSync says on', X.sync() === true);
    check('  another player without a skin gets the Dying Light skin, loaded once through loadSkin', X.key(enemy, null) === ZOMBIE && loads.length === 1 && loads[0] === ZOMBIE, loads.join());
    app.customSkinsCache[ZOMBIE] = { width: 9, height: 9 };
    X.key(enemy, null);
    check('  ... and not loaded again once in the skin cache', loads.length === 1, loads.length);
    check('  the own skin wins', X.key(enemy, OWN) === OWN);
    check('  a skin still loading (or failed) wins too: no Dying Light skin over it', X.key(enemy, PEND) === PEND);
    const no: Record<string, Record<string, unknown>> = {
        'the own cell': cell({ isPlayerCell: true }), 'a multibox unit cell': cell({ isPlayerCellMulti: true }), food: cell({ isFood: true }),
        'ejected mass': cell({ isEjected: true }), virus: cell({ isVirus: true }), 'a removed cell': cell({ removed: true }),
        'a hidden cell': cell({ invisible: true }), 'a copy hidden behind another connection': cell({ _lmMbPosDup: true }),
        'mass 9': cell({ size: 30 }), 'no name': cell({ targetNick: '' }), 'a blank name': cell({ targetNick: '   ' })
    };
    const wrong = Object.keys(no).filter((k) => X.key(no[k], null) !== null);
    check('  none for ' + Object.keys(no).join(', '), wrong.length === 0, wrong.join());
    LMd.gameMode = ':teams';
    check('  none in Teams (no skins there)', X.key(enemy, null) === null);
    LMd.gameMode = ':ffa';

    {
        const VT = 'https://www.legendmod.ml/LMexpress/assets/dyinglight/effects/virus-150.webp';
        const n0 = loads.length;
        check('virus picture: none while LMDyingLight has none to give', X.sync() === true && X.virus() === null && loads.length === n0);
        dl.virusTexture = () => (dlState.vtOn ? VT : null);
        check('  Dying Light on: its key, loaded once through loadSkin', X.sync() === true && X.virus() === VT && loads.length === n0 + 1 && loads[n0] === VT, loads.join());
        app.customSkinsCache[VT] = { width: 9, height: 9 };
        X.sync();
        check('  ... and not loaded again once in the skin cache', loads.length === n0 + 1);
        dlState.vtOn = false;
        check('  suppressed (setEffect virus): none', X.sync() === true && X.virus() === null);
        dlState.vtOn = true;
        X.sync();
        const tex: ImgLike = { width: 256, height: 256, name: 'virusTex' };
        interface RecBg {
            ops: string[]; globalAlpha: number; shadowColor: string; shadowBlur: number; st: Array<[number, string, number]>;
            save(): void; restore(): void; clip(): void; drawImage(im: ImgLike, x: number, y: number, w: number, h: number): void;
        }
        const rec = (): RecBg => {
            const c: RecBg = {
                ops: [], globalAlpha: 0.4, shadowColor: 'rgba(0,0,0,0.35)', shadowBlur: 20, st: [],
                save() { this.st.push([this.globalAlpha, this.shadowColor, this.shadowBlur]); this.ops.push('save'); },
                restore() { const t = this.st.pop()!; this.globalAlpha = t[0]; this.shadowColor = t[1]; this.shadowBlur = t[2]; this.ops.push('restore'); },
                clip() { this.ops.push('clip'); },
                drawImage(im, x, y, w, h) { this.ops.push('draw ' + im.name + ' ' + [x, y, w, h].join(',') + ' a' + Math.round(this.globalAlpha * 1000) / 1000 + ' ' + this.shadowColor + ' ' + this.shadowBlur); }
            };
            return c;
        };
        app.getCachedSkin = (_cache, key) => (key === VT ? tex : null);
        const vir = cell({ x: 100, y: -50, size: 120, isVirus: true, maxPointRad: 128 });
        let c = rec();
        X.vdraw(c, vir, 120, false);
        const A = Math.round(0.4 * 0.55 * 1000) / 1000;
        check('  Cell.draw: clipped to the body path, the picture over the whole body at the body alpha x 0.55, no shadow, state back',
            c.ops.join('|') === 'save|clip|draw virusTex -20,-170,240,240 a' + A + ' rgba(0,0,0,0) 0|restore' && c.globalAlpha === 0.4 && c.shadowBlur === 20, c.ops.join('|'));
        c = rec();
        X.vdraw(c, vir, 120, true);
        check('  jelly perimeter: across its largest point (maxPointRad), as a jelly skin', c.ops.join('|') === 'save|clip|draw virusTex -28,-178,256,256 a' + A + ' rgba(0,0,0,0) 0|restore', c.ops.join('|'));
        app.getCachedSkin = () => null;
        c = rec();
        X.vdraw(c, vir, 120, false);
        check('  not loaded yet: nothing drawn, no clip', c.ops.length === 0, c.ops.join('|'));
        app.getCachedSkin = function () { return (this.skins && this.skins['']) || null; };
        delete dl.virusTexture;
        delete app.customSkinsCache[VT];
    }

    dl.on = false;
    dlState.asked = 0;
    check('Dying Light off again: the same keys as before it was on', X.sync() === false && X.key(enemy, null) === null && X.key(enemy, OWN) === OWN && dlState.asked === 0);
    delete win.LMDyingLight;
    G.dyinglight1load = 'yes';
    check('old expansion script (no LMDyingLight), saved on: its zombie icon', X.sync() === true && X.key(enemy, null) === Dd.defaultSettings.commanderImageDyingLight && X.key(enemy, OWN) === OWN);
    G.dyinglight1load = 'no';
    check('  saved off: none', X.sync() === false && X.key(enemy, null) === null);

    const pic = (name: string, ok: boolean): ImgLike => ({ name, naturalWidth: ok ? 64 : 0, naturalHeight: ok ? 64 : 0, width: ok ? 64 : 0, height: ok ? 64 : 0 });
    interface BgCtx {
        globalAlpha: number; depth: number; draws: string[]; fillStyle?: unknown; ops?: string[];
        save(): void; restore(): void;
        drawImage(im: ImgLike, x: number, y: number, w: number, h: number): void;
        fillRect(x: number, y: number, w: number, h: number): void;
        createPattern?: (im: ImgLike, rep: string) => unknown;
        translate?: (x: number, y: number) => void;
        scale?: (x: number, y: number) => void;
    }
    function bgCtx(): BgCtx {
        return {
            globalAlpha: 1, depth: 0, draws: [],
            save() { this.depth++; }, restore() { this.depth--; this.globalAlpha = 1; },
            drawImage(im, x, y, w, h) { if (im.boom) throw new Error('boom'); this.draws.push(im.name + '@' + Math.round(this.globalAlpha * 100) / 100 + ' ' + [x, y, w, h].join(',')); },
            fillRect(x, y, w, h) { this.draws.push('fill ' + String(this.fillStyle) + '@' + Math.round(this.globalAlpha * 100) / 100 + ' ' + [x, y, w, h].join(',')); }
        };
    }
    const keepLm = G.legendmod, keepImage = G.Image;
    G.legendmod = LMd;
    G.Image = function () { };
    try {
        const dsD = envD.defaultSettings;
        dsD.customBackground = 'https://bg.test/theme.png'; dsD.backgroundAlpha = 0.8;
        win.LMDyingLight = dl; dl.on = false; X.sync();
        let ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        const themePic = LMd.customMidPic!;
        check('background, Dying Light off: the Theme image is the one loaded', !!themePic && themePic._src === dsD.customBackground);
        Object.assign(themePic, pic('theme', true));
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  drawn over the map at the Theme alpha, save / restore balanced', ctx.draws.join('|') === 'theme@0.8 -500,-500,1000,1000' && ctx.depth === 0, ctx.draws.join('|'));
        const night = pic('night', false);
        dl.on = true; dl.bg = { img: night, alpha: 0.5 }; X.sync();
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('Dying Light on, its scene not loaded yet: the Theme image stays', ctx.draws.join('|') === 'theme@0.8 -500,-500,1000,1000' && LMd.customMidPic === themePic, ctx.draws.join('|'));
        Object.assign(night, pic('night', true));
        Rd.drawCustomBackgrounds(bgCtx());
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 1500;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        const half = ctx.draws.map((d) => d.split(' ')[0]);
        check('  scene loaded: the two cross-fade (old under new, only these two)', half.length === 2 && /^theme@0\.[34]/.test(half[0]) && /^night@0\.2[45]/.test(half[1]) && ctx.depth === 0, ctx.draws.join('|'));
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 5000;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  after the fade: only the scene, at its alpha; the Theme setting unchanged', ctx.draws.join('|') === 'night@0.5 -500,-500,1000,1000' && dsD.customBackground === 'https://bg.test/theme.png' && !LMd._lmMidPicNext, ctx.draws.join('|'));
        dl.bg = { img: night, alpha: 0.5, grade: 'rgb(6,10,18)', gradeA: 0.3 };
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  the light of the hour: its colour laid over the scene only, at its strength, context restored',
            ctx.draws.join('|') === 'night@0.5 -500,-500,1000,1000|fill rgb(6,10,18)@0.3 -500,-500,1000,1000' && ctx.depth === 0, ctx.draws.join('|'));
        dl.bg = { img: night, alpha: 0.5 };
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  a scene without light: nothing laid over it', ctx.draws.join('|') === 'night@0.5 -500,-500,1000,1000', ctx.draws.join('|'));
        {
            const fogSt = { pt: 1000, pats: 0 };
            Object.defineProperty(performance, 'now', { value: () => fogSt.pt, configurable: true, writable: true });
            let fc: BgCtx | null = null;
            const fogCtx = (): BgCtx => {
                if (fc) { fc.draws = []; fc.ops = []; return fc; }
                const c = fc = bgCtx();
                c.ops = [];
                c.createPattern = function (im, rep) { fogSt.pats++; return { toString() { return 'pat:' + im.name + ':' + rep; } }; };
                c.translate = function (x, y) { this.ops!.push('t' + Math.round(x) + ',' + Math.round(y)); };
                c.scale = function (x, y) { this.ops!.push('s' + x + ',' + y); };
                const sv = c.save, rs = c.restore;
                c.save = function () { this.ops!.push('save'); sv.call(this); };
                c.restore = function () { this.ops!.push('restore'); rs.call(this); };
                return c;
            };
            const fog: ImgLike = { name: 'fog', width: 256, height: 256 };
            const fogs = (c: BgCtx): string[] => c.draws.filter((d) => /^fill pat:/.test(d));
            dl.bg = { img: night, alpha: 0.5, grade: 'rgb(6,10,18)', gradeA: 0.3, fog, fogA: 0.2 };
            ctx = fogCtx();
            Rd.drawCustomBackgrounds(ctx);
            const f1 = fogs(ctx);
            check('  fog: two pattern layers after the scene and its light, at fogA (and 0.6 of it), context restored',
                ctx.draws.length === 4 && ctx.draws[0] === 'night@0.5 -500,-500,1000,1000' && /^fill rgb/.test(ctx.draws[1]) &&
                f1.length === 2 && /^fill pat:fog:repeat@0\.2 /.test(f1[0]) && /^fill pat:fog:repeat@0\.12 /.test(f1[1]) &&
                ctx.depth === 0 && ctx.globalAlpha === 1 && ctx.ops!.filter((o) => o === 'save').length === ctx.ops!.filter((o) => o === 'restore').length, ctx.draws.join('|'));
            const t1d = ctx.ops!.filter((o) => /^t/.test(o)).join();
            fogSt.pt += 2000;
            ctx = fogCtx();
            Rd.drawCustomBackgrounds(ctx);
            const t2d = ctx.ops!.filter((o) => /^t/.test(o)).join();
            check('  fog: it drifts with the clock, the pattern made once', t1d !== t2d && fogSt.pats === 1 && fogs(ctx).length === 2, t1d + ' / ' + t2d + ' ' + fogSt.pats);
            const m = /^fill pat:fog:repeat@[\d.]+ (.*)$/.exec(fogs(ctx)[0])![1].split(',').map(Number), tr = /^t(-?\d+),(-?\d+)$/.exec(ctx.ops!.find((o) => /^t/.test(o))!)!;
            check('  fog: the drifted layer still covers the whole map', Math.abs(+tr[1] + m[0] * 9 + 500) < 1 && Math.abs(+tr[2] + m[1] * 9 + 500) < 1 && Math.abs(m[2] * 9 - 1000) < 1e-6, m.join() + ' ' + tr[0]);
            dl.bg = { img: night, alpha: 0.5, fog, fogA: 0.2, fogStill: true };
            ctx = fogCtx(); Rd.drawCustomBackgrounds(ctx);
            const s1 = ctx.ops!.filter((o) => /^t/.test(o)).join();
            fogSt.pt += 2000;
            ctx = fogCtx(); Rd.drawCustomBackgrounds(ctx);
            check('  fog with Reduced motion: still (no drift)', s1 === ctx.ops!.filter((o) => /^t/.test(o)).join() && s1 === 't-500,-500,t-500,-500', s1);
            dl.bg = { img: night, alpha: 0.5, fog, fogA: 0 };
            ctx = fogCtx(); Rd.drawCustomBackgrounds(ctx);
            check('  no fog at fogA 0, none without one', fogs(ctx).length === 0 && !LMd._lmDlFog, ctx.draws.join('|'));
            const keepFog = ['customMidPic', '_lmMidPicTheme', '_lmMidPicNext', '_lmMidDl', '_lmMidNextDl', '_lmMidFadeAt', '_lmMidAskAt'].map((k) => [k, LMd[k]] as const);
            dl.bg = { img: night, alpha: 0.5, fog, fogA: 0.2 };
            Rd.drawCustomBackgrounds(fogCtx());
            dl.on = false; X.sync();
            ctx = fogCtx(); Rd.drawCustomBackgrounds(ctx);
            const o1 = fogs(ctx).map((d) => d.split(' ')[1].split('@')[1]).join();
            LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 400;
            ctx = fogCtx(); Rd.drawCustomBackgrounds(ctx);
            const o2 = fogs(ctx).map((d) => +d.split(' ')[1].split('@')[1]);
            LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 5000;
            ctx = fogCtx(); Rd.drawCustomBackgrounds(ctx);
            check('  turned off: the fog fades out with the scene, then none and the texture let go',
                o1 === '0.2,0.12' && o2.length === 2 && o2[0] > 0.05 && o2[0] < 0.15 && fogs(ctx).length === 0 && !LMd._lmDlFog && !LMd._lmDlFogPat, o1 + ' ' + o2 + ' ' + ctx.draws.join('|'));
            keepFog.forEach(([k, v]) => { LMd[k] = v; });
            dl.on = true; X.sync();
            Reflect.deleteProperty(performance, 'now');
        }
        dl.bg = { img: night, alpha: 0.5 };
        const bad = pic('bad', false); bad._failed = true;
        dl.bg = { img: bad };
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  a next scene that failed is skipped: the shown one stays', ctx.draws.join('|') === 'night@0.8 -500,-500,1000,1000', ctx.draws.join('|'));
        const boom = pic('boom', true); boom.boom = true;
        dl.bg = { img: boom, alpha: 1 };
        LMd.customMidPic = boom; LMd._lmMidPicNext = null;
        ctx = bgCtx();
        let threw = false;
        try { Rd.drawCustomBackgrounds(ctx); } catch (_e) { threw = true; }
        check('  a draw that throws: no error, the context restored', !threw && ctx.depth === 0 && ctx.globalAlpha === 1, threw + ' ' + ctx.depth);
        dl.bg = { img: night, alpha: 0.5 }; LMd.customMidPic = night; LMd._lmMidDl = true;
        Rd.drawCustomBackgrounds(bgCtx());
        check('  the Theme image the scene replaced is kept loaded for the way back', LMd._lmMidPicTheme === themePic);
        dl.on = false; X.sync();
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        const back = LMd._lmMidPicNext!;
        check('Dying Light off: the Theme image shown before comes back at once (the kept one, no new download), its fade starts',
            back === themePic && !LMd._lmMidPicTheme && ctx.draws.join('|') === 'night@0.5 -500,-500,1000,1000|theme@0 -500,-500,1000,1000', ctx.draws.join('|'));
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 400;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        const backHalf = ctx.draws.map((d) => d.split(' ')[0]);
        check('  a short fade: half way after 0.4 s', backHalf.length === 2 && /^night@0\.2[45]/.test(backHalf[0]) && /^theme@0\.[34]/.test(backHalf[1]), ctx.draws.join('|'));
        Object.assign(back, pic('theme2', true));
        Rd.drawCustomBackgrounds(bgCtx());
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 5000;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  after its fade: the Theme image alone at the Theme alpha, as before Dying Light', ctx.draws.join('|') === 'theme2@0.8 -500,-500,1000,1000' && LMd.customMidPic === back && !LMd._lmMidDl && !LMd._lmMidPicNext, ctx.draws.join('|'));
        LMd.customMidPic = night; LMd._lmMidDl = true; LMd._lmMidPicNext = null; dsD.customBackground = 'https://bg.test/broken.png';
        Rd.drawCustomBackgrounds(bgCtx());
        LMd._lmMidPicNext!._failed = true;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  the Theme image failing to come back: nothing drawn, as without Dying Light (no scene left over)', ctx.draws.length === 0 && !LMd._lmMidDl && LMd.customMidPic && LMd.customMidPic._src === dsD.customBackground, ctx.draws.join('|'));
        LMd.customMidPic = night; LMd._lmMidDl = true; LMd._lmMidPicNext = null; dsD.customBackground = 'https://bg.test/slow.png';
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        const slow = LMd._lmMidPicNext!;
        check('Dying Light off, the Theme image stalls: the scene shown while it is asked for', !!slow && slow._src === dsD.customBackground && ctx.draws.join('|') === 'night@0.5 -500,-500,1000,1000', ctx.draws.join('|'));
        LMd._lmMidAskAt = (LMd._lmMidAskAt || 0) - 2000;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  still the scene 2 s later', ctx.draws.join('|') === 'night@0.5 -500,-500,1000,1000' && LMd._lmMidDl, ctx.draws.join('|'));
        LMd._lmMidAskAt = (LMd._lmMidAskAt || 0) - 1000;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  after the wait (2.5 s): the plain background, no scene left over', ctx.draws.length === 0 && !LMd._lmMidDl && LMd.customMidPic === slow && !LMd._lmMidPicNext, ctx.draws.join('|'));
        Object.assign(slow, pic('slow', true));
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  the image drawn when it comes, at the Theme alpha', ctx.draws.join('|') === 'slow@0.8 -500,-500,1000,1000', ctx.draws.join('|'));
        dl.on = true; dl.bg = { img: night, alpha: 0.5 }; X.sync();
        Rd.drawCustomBackgrounds(bgCtx());
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 1500;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        const fadingIn = ctx.draws.length;
        dl.on = false; X.sync();
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('turned off while the scene fades in: only the Theme image, no scene kept', fadingIn === 2 && ctx.draws.join('|') === 'slow@0.8 -500,-500,1000,1000' &&
            !LMd._lmMidPicNext && !LMd._lmMidDl && !LMd._lmMidPicTheme && LMd.customMidPic === slow, fadingIn + ' ' + ctx.draws.join('|'));
        dl.on = true; X.sync();
        Rd.drawCustomBackgrounds(bgCtx());
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 5000;
        Rd.drawCustomBackgrounds(bgCtx());
        const night2 = pic('night2', true);
        dl.bg = { img: night2, alpha: 0.5 };
        Rd.drawCustomBackgrounds(bgCtx());
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 1500;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        const sceneFade = ctx.draws.map((d) => d.split('@')[0]).join();
        dl.on = false; X.sync();
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('turned off while one scene fades into the next: the Theme image comes back at once, the next scene dropped',
            sceneFade === 'night,night2' && LMd._lmMidPicNext === slow && ctx.draws.join('|') === 'night@0.5 -500,-500,1000,1000|slow@0 -500,-500,1000,1000', sceneFade + ' ' + ctx.draws.join('|'));
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 1000;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  after the short fade: the Theme image alone, nothing of the theme kept', ctx.draws.join('|') === 'slow@0.8 -500,-500,1000,1000' &&
            LMd.customMidPic === slow && !LMd._lmMidPicNext && !LMd._lmMidDl && !LMd._lmMidPicTheme, ctx.draws.join('|'));
        const toScene = (bg: typeof dl.bg): void => { dl.on = true; dl.bg = bg; X.sync(); Rd.drawCustomBackgrounds(bgCtx()); LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 5000; Rd.drawCustomBackgrounds(bgCtx()); };
        const offHalf = (): void => { dl.on = false; X.sync(); Rd.drawCustomBackgrounds(bgCtx()); LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 400; Rd.drawCustomBackgrounds(bgCtx()); };
        toScene({ img: night2, alpha: 0.5 });
        offHalf();
        dl.on = true; X.sync();
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('on again during the fade back: the scene alone, the Theme image kept for the way back',
            ctx.draws.join('|') === 'night2@0.5 -500,-500,1000,1000' && !LMd._lmMidPicNext && LMd._lmMidDl && LMd._lmMidPicTheme === slow, ctx.draws.join('|'));
        dl.on = false; X.sync();
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  off again: the kept Theme image comes back at once', LMd._lmMidPicNext === slow && ctx.draws.join('|') === 'night2@0.5 -500,-500,1000,1000|slow@0 -500,-500,1000,1000', ctx.draws.join('|'));
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 400;
        Rd.drawCustomBackgrounds(bgCtx());
        const night3 = pic('night3', true);
        dl.on = true; dl.bg = { img: night3, alpha: 0.5 }; X.sync();
        Rd.drawCustomBackgrounds(bgCtx());
        check('on again during the fade back with a new scene: it fades in, the Theme image kept', LMd._lmMidPicNext === night3 && LMd._lmMidPicTheme === slow);
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 5000;
        Rd.drawCustomBackgrounds(bgCtx());
        dl.on = false; X.sync();
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  off after it: the kept Theme image comes back at once', LMd.customMidPic === night3 && LMd._lmMidPicNext === slow && ctx.draws.join('|') === 'night3@0.5 -500,-500,1000,1000|slow@0 -500,-500,1000,1000', ctx.draws.join('|'));
        LMd._lmMidFadeAt = (LMd._lmMidFadeAt || 0) - 1000;
        ctx = bgCtx();
        Rd.drawCustomBackgrounds(ctx);
        check('  after its fade: the Theme image alone, nothing kept', ctx.draws.join('|') === 'slow@0.8 -500,-500,1000,1000' &&
            LMd.customMidPic === slow && !LMd._lmMidPicNext && !LMd._lmMidDl && !LMd._lmMidPicTheme, ctx.draws.join('|'));
    } finally {
        G.legendmod = keepLm;
        G.Image = keepImage;
        delete win.LMDyingLight;
    }
}

/* section: split range rings (drawHelpers) through both ring writers */
{
    const Fr = rendererFactory(src);
    const Dr = new Function('return ' + Fr.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
    interface RingCell { x: number; y: number; targetX?: number; targetY?: number; size: number; targetSize?: number }
    /* (ringsLive: compareCells judged that the player plays this frame, RINGS-STATE) */
    const LMr: {
        play: boolean; ringsLive: boolean; playerMass: number; playerCells: RingCell[]; playerCellsMulti: RingCell[]; selectBiggestCell: boolean; isLegendWorld: boolean;
        biggerSTECellsCache: RingCell[]; biggerSTEDCellsCache: RingCell[]; biggerTSTECellsCache: RingCell[];
    } = { play: true, ringsLive: true, playerMass: 2000, playerCells: [], playerCellsMulti: [], selectBiggestCell: false, isLegendWorld: false,
        biggerSTECellsCache: [], biggerSTEDCellsCache: [], biggerTSTECellsCache: [] };
    /* a living unit of ours (lmMbAlive, lmMbUnitValid: in window.spects) */
    const ringUnits = [null, { player: true, active: true, playerMass: 2000, playerCellIDs: [5, 6], getOwnPlayerCells: () => ownUnit }];
    const envR = { window: { navigator: {}, devicePixelRatio: 1, legendmod: LMr, spects: ringUnits }, LM: LMr, application: {}, defaultSettings: Dr.defaultSettings,
        defaultmapsettings: Dr.defaultmapsettings, ogarcopythelb: {}, ogario: {} };
    const Rr = new Function('return (' + Fr.factory + ')')()(envR) as DrawRenderObj;
    const S = Dr.defaultmapsettings, T = Dr.defaultSettings;
    S.oppRings = false; S.jellyPhisycs = false;
    T.enemyBSTEColor = '#ff1100'; T.enemyBSTEDColor = '#11ff00'; T.splitRangeColor = '#ffffff';
    const RULE: Record<string, [number, number]> = { 'single #ff1100 solid': [1.0, 760], 'single #ffffff solid': [1.0, 760], 'double #11ff00 solid': [2.0, 760],
        'double #11ff00 dashed': [1.5, 1520], 'double #ffffff solid': [2.0, 760], ' #4000ff solid': [3.0, 760] };
    interface RingOutRec { kind: string; x: number; y: number; outer?: number; r?: number; lw: number }
    const ringSt: { phase: string; cur: { kind: string; lw: number } | null; out: RingOutRec[]; mode: string; upload: number[] | null; lineWidth: number } = {
        phase: '', cur: null, out: [], mode: 'pixi', upload: null, lineWidth: 0
    };
    for (const [k, p] of [['drawSplitRange', 'single'], ['drawDoubleSplitRange', 'double']] as const) {
        const orig = Rr[k] as (...a: unknown[]) => unknown;
        Rr[k] = function (this: DrawRenderObj, ...args: unknown[]) { ringSt.phase = p; try { return orig.apply(this, args); } finally { ringSt.phase = ''; } };
    }
    const origBatch = Rr._lmGridRingsBatch;
    /* pixi: the batch goes to the PixiJS ring meshes (a stage with rings), whose instances are
     * _lmRingsPack's (drawPixiRings, render-pixi-world.js); canvas: the Canvas2D painters */
    Rr._lmGridRingsBatch = function (this: DrawRenderObj, dashed: boolean, players: unknown, off: number, color: string, alpha: number, mult: number, lw: number) {
        ringSt.cur = { kind: ringSt.phase + ' ' + color + ' ' + (dashed ? 'dashed' : 'solid'), lw };
        const keep = this._lmPixi;
        if (ringSt.mode === 'pixi') this._lmPixi = { rings: true };
        try { return origBatch.call(this, dashed, players, off, color, alpha, mult, lw); } finally { this._lmPixi = keep; }
    };
    Rr._lmPixiActive = () => !!Rr._lmPixi;
    const ringData = new Float32Array(5000 * 8);
    Rr.drawPixiRings = function (this: DrawRenderObj, dashed: boolean, players: unknown, off: number, color: string, alpha: number, mult: number, lw: number, urgent?: boolean) {
        const n = (this._lmRingsPack as (...a: unknown[]) => number)(ringData, 5000, players, off, color, alpha, mult, lw, urgent, dashed);
        if (n < 0) return false;
        for (let i = 0; i < n; i++) ringSt.out.push({ kind: ringSt.cur!.kind, x: ringData[i * 8], y: ringData[i * 8 + 1], outer: ringData[i * 8 + 2], lw: ringSt.cur!.lw });
        return true;
    };
    Rr.scale = 0.1; Rr.canvasWidth = 1920; Rr.canvasHeight = 1080;
    Rr.ctx = { save() { }, restore() { }, beginPath() { }, moveTo() { }, stroke() { }, setLineDash() { },
        set lineWidth(v: number) { ringSt.lineWidth = v; }, set globalAlpha(_v: number) { }, set strokeStyle(_v: string) { },
        arc(x: number, y: number, radius: number) { ringSt.out.push({ kind: ringSt.cur!.kind, x, y, r: radius, lw: ringSt.lineWidth }); } } as unknown as SoftCtx;

    const SIZES = [10, 32.5, 87.3, 150, 263.7, 399.99, 400, 400.01, 612.7, 1000, 1500.25];
    const pool = (n: number, k: number): RingCell[] => { const a: RingCell[] = []; for (let i = 0; i < n; i++) a.push({ x: 0, y: 0, targetX: 0, targetY: 0, size: SIZES[(i + k) % SIZES.length] }); return a; };
    const place = (a: RingCell[], k: number, flip: boolean): void => a.forEach((c, i) => {
        const x = -2900 + (i * 571 + k * 137) % 5800 + 0.37, y = -2800 + (i * 389 + k * 211) % 5600 + 0.61;
        c.x = flip ? 4142 - x : x; c.y = flip ? 2142 - y : y;
    });
    const ownMain: RingCell[] = [{ x: 0, y: 0, size: 120.5, targetSize: 121 }, { x: 0, y: 0, size: 399.5, targetSize: 401 }, { x: 0, y: 0, size: 64, targetSize: 64.2 }];
    const ownUnit: RingCell[] = [{ x: 0, y: 0, size: 812.25, targetSize: 812 }, { x: 0, y: 0, size: 233, targetSize: 233.5 }];
    const pick = (list: RingCell[], big: boolean): RingCell => list.reduce<RingCell | null>((s, c) => (!s || ((big ? (c.targetSize || 0) > (s.targetSize || 0) : (c.targetSize || 0) < (s.targetSize || 0))) ? c : s), null)!;
    const bad: string[] = [];
    let runs = 0, total = 0;
    const keepSpects = G.spects;
    G.spects = ringUnits;
    try {
        for (let bits = 0; bits < 16; bits++) for (const dark of [false, true]) for (const big of [false, true]) for (const flip of [false, true]) for (const m of ['pixi', 'canvas']) {
            S.splitRange = !!(bits & 1); S.qdsplitRange = !!(bits & 2); S.sdsplitRange = !!(bits & 4); S.tripleSplitRange = !!(bits & 8);
            T.darkTheme = dark; LMr.selectBiggestCell = big; ringSt.mode = m;
            const STE = pool(3, bits), STED = pool(4, bits + 3), TSTE = pool(2, bits + 7);
            place(STE, 1, flip); place(STED, 2, flip); place(TSTE, 3, flip); place(ownMain, 4, flip); place(ownUnit, 5, flip);
            LMr.biggerSTECellsCache = STE; LMr.biggerSTEDCellsCache = STED; LMr.biggerTSTECellsCache = TSTE; LMr.playerCells = ownMain;
            Rr.camX = flip ? 4142 : 0; Rr.camY = flip ? 2142 : 0;
            ringSt.out = [];
            Rr.drawHelpers();
            runs++;
            const want: Array<{ kind: string; c: RingCell }> = [];
            const add = (kind: string, list: RingCell[]): void => list.forEach((c) => want.push({ kind, c }));
            if (S.splitRange) {
                for (const own of [ownMain, ownUnit]) {
                    const first = own === ownMain, sel = pick(own, big);
                    if (first) add('single #ff1100 solid', STE);
                    add('single #ffffff solid', [sel]);
                    if (first) add('single #ff1100 solid', STED);
                    if (first && S.qdsplitRange) add('double #11ff00 solid', STED);
                    if (first && S.sdsplitRange) add('double #11ff00 dashed', STED);
                    if (sel.size >= 400 && S.qdsplitRange) add('double #ffffff solid', [sel]);
                }
            }
            if (S.tripleSplitRange) add(' #4000ff solid', TSTE);
            const tag = [bits, dark, big, flip, m].join('/');
            if (ringSt.out.length !== want.length) { bad.push(tag + ' rings ' + ringSt.out.length + ' vs ' + want.length); continue; }
            for (let i = 0; i < want.length; i++) {
                const w = want[i], o = ringSt.out[i], rule = RULE[w.kind], rpath = w.c.size * rule[0] + rule[1];
                total++;
                const ok = o.kind === w.kind && (m === 'pixi' ?
                    o.x === Math.fround(w.c.x) && o.y === Math.fround(w.c.y) && o.outer === Math.fround(rpath + o.lw * 0.5) :
                    o.x === w.c.x && o.y === w.c.y && o.r === rpath);
                if (!ok) { bad.push(tag + ' #' + i + ' ' + w.kind + ' size ' + w.c.size + ': ' + JSON.stringify(o) + ' want ' + rpath); break; }
            }
        }
    } finally { G.spects = keepSpects; }
    check('split range rings: ' + total + ' rings in ' + runs + ' frames (PixiJS and Canvas2D, every switch, both themes, smallest / biggest, a unit, Rotate Map) have their rule\'s radius at their cell',
        bad.length === 0 && total > 1000, bad.slice(0, 3).join(' | '));
    const rm = /\nvar lmPhysicsRules = \{/.exec(src);
    if (rm) {
        const P = new Function(block(src, rm.index + 1) + '; return lmPhysicsRules;')() as {
            SPLIT_DISTANCE: number; TWO_SPLIT_DISTANCE: number; SINGLE_SPLIT_MULT: number; QUICK_DOUBLE_SPLIT_MULT: number; SLOW_DOUBLE_SPLIT_MULT: number; TRIPLE_SPLIT_MULT: number;
            singleSplitReach(r: number): number; quickDoubleSplitReach(r: number): number; slowDoubleSplitReach(r: number): number; tripleSplitReach(r: number): number;
        };
        const off: number[] = [];
        for (let k = 0; k < 2000; k++) {
            const rad = k === 0 ? 0 : (k * 7.31 + k * k * 0.0137) % 2300 + (k % 7) / 3;
            if (P.singleSplitReach(rad) !== rad + 760 || P.quickDoubleSplitReach(rad) !== 2 * rad + 760 || P.slowDoubleSplitReach(rad) !== 1.5 * rad + 1520 ||
                P.tripleSplitReach(rad) !== 3 * rad + 760 || P.singleSplitReach(rad) !== rad * 1.0 + 760 || P.quickDoubleSplitReach(rad) !== rad * 2.0 + 760) off.push(rad);
        }
        check('lmPhysicsRules: the reach of single / quick / slow / triple split is r + 760, 2r + 760, 1.5r + 1520, 3r + 760 exactly (the rings, the waves)', off.length === 0, off.slice(0, 5).join());
        check('lmPhysicsRules: the ring parameters are the old literals', P.SPLIT_DISTANCE === 760 && P.TWO_SPLIT_DISTANCE === 1520 && P.SINGLE_SPLIT_MULT === 1 &&
            P.QUICK_DOUBLE_SPLIT_MULT === 2 && P.SLOW_DOUBLE_SPLIT_MULT === 1.5 && P.TRIPLE_SPLIT_MULT === 3);
    }
}

/* A cell the last frame drew by WebGL and that is removed before the next frame */
{
    reset(); setSettings({});
    const rmA = src.indexOf('var _removedCtx =');
    const rmFor = src.indexOf('for (var i = LM.removedCells.length - 1; i >= 0; i--) {', rmA);
    check('removed cells: renderFrame has the removedCells pass', rmA > 0 && rmFor > rmA);
    if (rmA > 0 && rmFor > rmA) {
        const doneAt = src.indexOf('if (_removedCtx !== this.ctx)', rmFor);
        const runRemoved = new Function('LM', src.slice(rmA, rmFor) + block(src, rmFor) +
            (doneAt >= 0 ? '\n' + block(src, doneAt) : '')) as (lm: unknown) => void;
        class BodyCtx extends RecCtx {
            fills: number;
            constructor(c: SoftCanvas) { super(c); this.fills = 0; }
            override fill(): void { this.fills++; }
        }
        const bc = new BodyCtx(recCv);
        const keepDeformed = R.drawLegendWorldDeformedCanvasCell, keepCtx = R.ctx;
        R.drawLegendWorldDeformedCanvasCell = realDeformed;
        R.ctx = bc;
        try {
            const res: Array<{ left: boolean; fills: number; gl: boolean | undefined; idx: number | undefined; z: number | undefined }> = [];
            for (const left of [false, true]) {
                const c = makeCell({ x: 5, y: 8, size: 60, removed: true, alpha: 0.9, _removedIdx: 0, _webglRendered: left, _webglCellIdx: left ? 3 : undefined, _webglZ: left ? 0.5 : undefined });
                c.moveCell = function () { };
                c._lmFadeDone = () => false;
                c._lmDropRemoved = function () { };
                bc.fills = 0;
                bc.setTransform(1, 0, 0, 1, 0, 0); worldTransform(bc, S1);
                runRemoved.call(R, { removedCells: [c], cells: [], hideSmallBots: false, playerCellsMulti: [], play: false });
                res.push({ left, fills: bc.fills, gl: c._webglRendered, idx: c._webglCellIdx, z: c._webglZ });
            }
            check('removed cells: the first fade frame of a cell the last frame drew by WebGL draws its body like any removed cell (' + JSON.stringify(res) + ')',
                res[0].fills > 0 && res[1].fills === res[0].fills && res[1].gl === false && res[1].idx === undefined && res[1].z === undefined);
            const previous = { identity: R._lmPixiIdentityCtx, pixi: R._lmPixi, scale: R.scale, width: R.canvasWidth, time: LM.time, list: LM.removedCells };
            const oldA = R.cellsColored['#ff3030'], oldB = R.cellsColored['#00bbff'];
            const bodyA = img('fadeA', 256, 256), bodyB = img('fadeB', 256, 256);
            R.cellsColored['#ff3030'] = bodyA; R.cellsColored['#00bbff'] = bodyB;
            const native = new BodyCtx(recCv);
            const emitted: Array<{ x: number; y: number; r: number; color: string; alpha: number; fallback: boolean }> = [];
            native._lmRemovedBody = function (x, y, rad, color, fallback) {
                emitted.push({ x, y, r: rad, color, alpha: this.globalAlpha, fallback });
                return true;
            };
            const moveReal = new Function('LM', 'defaultmapsettings', '_DEATH_SLOWMO_ANIM', 'return ' + cellMethod('moveCell'))(LM, ms, 600) as (this: CellObj) => void;
            try {
                setSettings({ map: { customSkins: false, vanillaSkins: false, ownVanillaSkin: false,
                    cellContours: false, showCellShadows: false, multiBoxShadow: false, transparentCells: true,
                    teammatesInd: false, oppColors: false, animation: 120, suckAnimation: false }, set: { cellsAlpha: 0.6 } });
                R._lmPixi = { canvas: { width: 240 } }; R.scale = 1; R.canvasWidth = 240;
                R._lmPixiIdentityCtx = (k: number) => k === 3 ? native : null;
                LM.time = 100000;
                const exercise = (mixed: boolean, skins: boolean): void => {
                    ms.customSkins = skins;
                    const rows: Array<[number, number, string, string]> = skins ? [[32, 0, '', '#ff3030'], [20, 16, '', '#00bbff']] : [[96, 0, 'Enemy', '#ff3030'], [32, 16, 'Enemy2', '#00bbff']];
                    const list = rows.map((d, i) => {
                        const c = makeCell({ x: 10 * i, y: 8, size: d[0], startX: 10 * i, startY: 8, targetX: 10 * i + 20, targetY: 18,
                            startSize: d[0], targetSize: d[1], targetNick: d[2], color: d[3], removed: true, alpha: 0,
                            updateTime: LM.time - 60, _removedIdx: i, _webglRendered: true, _webglCellIdx: i, _webglZ: 0.5,
                            _eatPulseTime: mixed && i === 1 ? Infinity : 0 });
                        c._moves = 0; c.moveCell = function () { this._moves!++; return moveReal.call(this); };
                        c._lmFadeDone = () => false; c._lmDropRemoved = () => { };
                        return c;
                    });
                    LM.removedCells = list;
                    emitted.length = 0; bc.calls.length = 0; native.calls.length = 0;
                    bc.globalAlpha = 1; native.globalAlpha = 1;
                    const route = R._lmPixiRemovedCtx(list);
                    runRemoved.call(R, LM);
                    const expected = list.slice().reverse();
                    const stable = list.every((c, i) => c._moves === 1 && c.redrawed === 1 && c.alpha === 0.5 &&
                        c.x === 10 * i + 10 && c.y === 13 && c.size === (rows[i][0] + rows[i][1]) / 2 &&
                        !c._webglRendered && c._webglCellIdx === undefined && c._webglZ === undefined && !c._lmDrawNoText);
                    const nativeOk = route === native && emitted.length === 2 && bc.calls.length === 0 && native.calls.length === 0 &&
                        emitted.every((e, i) => e.x === expected[i].x && e.y === expected[i].y && e.r === expected[i].size &&
                            e.color === expected[i].color && !e.fallback && Math.abs(e.alpha - 0.3) < 1e-9);
                    const fallbackOk = route === null && emitted.length === 0 && bc.calls.length === 2 &&
                        bc.calls.every((e, i) => e.im === (expected[i].color === '#ff3030' ? bodyA : bodyB) &&
                            e.x === expected[i].x - expected[i].size && e.y === expected[i].y - expected[i].size &&
                            e.w === expected[i].size * 2 && Math.abs(e.a - 0.3) < 1e-9);
                    check('removed cells real pass: ' + (mixed ? 'mixed fallback' : skins ? 'skins-on tiny' : 'named larger native') +
                        ' preserves reverse order, one movement/tick, alpha and GL retirement', stable && (mixed ? fallbackOk : nativeOk),
                    JSON.stringify({ stable, nativeOk, fallbackOk, emitted, draws: bc.calls.length, rows: list.map((c) => [c._moves, c.redrawed, c.alpha, c.size]) }));
                };
                exercise(false, false); exercise(false, true); exercise(true, false);
                const savedNow14 = Date.now, savedPulse14 = R._lmEatPulseK;
                try {
                    const now = 1000000; Date.now = () => now;
                    const pSt = { calls: 0 };
                    R._lmEatPulseK = function (this: DrawRenderObj, c: CellObj, t: number) { pSt.calls++; return savedPulse14.call(this, c, t); };
                    for (const elapsed of [0, 30, 149, 150, 300]) {
                        const c = makeCell({ x: 10, y: 20, size: 90, startSize: 90, targetSize: 70, startX: 10, startY: 20, targetX: 30, targetY: 40,
                            removed: true, alpha: 0, updateTime: LM.time - 60, _eatPulseTime: now - elapsed, _webglRendered: true });
                        c.moveCell = function () { return moveReal.call(this); }; c._lmFadeDone = () => false; c._lmDropRemoved = () => { };
                        const orig = c._eatPulseTime; pSt.calls = 0; emitted.length = 0; bc.calls.length = 0;
                        const route = R._lmPixiRemovedCtx([c]), unchanged = c._eatPulseTime === orig && pSt.calls === 0;
                        if (route && route._lmRemovedDone) route._lmRemovedDone();
                        LM.removedCells = [c]; runRemoved.call(R, LM);
                        const kp = elapsed < 150 ? 1 + 0.08 * (1 - elapsed / 150) ** 2 : 1;
                        check('removed F10 actual pulse ' + elapsed + 'ms: preflight read-only, draw once, visual radius only',
                            route === native && unchanged && pSt.calls === 1 && c.size === 80 && c.alpha === 0.5 &&
                            c._eatPulseTime === (elapsed < 150 ? orig : 0) && emitted.length === 1 &&
                            Math.abs(emitted[0].r - 80 * kp) < 1e-8 && bc.calls.length === 0);
                    }
                } finally { Date.now = savedNow14; R._lmEatPulseK = savedPulse14; }
                const saved = { app: windowObj.application, key: application.customSkinKey, get: application.getCachedSkin,
                    sprite: R._lmPixiFxSprite, clean: R._lmMkClean, body: native._lmRemovedBody };
                const fPic = img('fadeSkin', 256, 256); fPic._lmCircle = true;
                const keys: Array<[string, unknown, unknown, unknown]> = [];
                interface OrderRec { kind: string; color?: string; r?: number; x?: number; y?: number; a: number; texture?: unknown; shadow?: number; ox?: number; oy?: number; node?: unknown; glow?: boolean; width?: number; sx?: number; sy?: number; w?: number; h?: number; filter?: string }
                const order: OrderRec[] = [];
                const gSt = { gets: 0 };
                native.L = { spriteN: 0 };
                native._lmRemovedDone = function () { if (this._removedLooks) this._removedLooks.clear(); this._removedShadow = null; };
                native._lmRemovedSkinLook = function (c) { const p = this._removedLooks && this._removedLooks.get(c); return p && p.skinPrepared ? p : null; };
                native._lmRemovedBody = function (x, y, rad, color, _fallback, c) {
                    const look = this._removedLooks && this._removedLooks.get(c!);
                    const bs = look && (look.bodySprite as { src?: unknown } | undefined);
                    order.push({ kind: 'body', color, r: rad, x, y, a: this.globalAlpha, texture: bs && bs.src,
                        shadow: this.shadowBlur, ox: this.shadowOffsetX, oy: this.shadowOffsetY }); return true;
                };
                native._lmRemovedSkinDraw = function (c, node, x, y, rad) {
                    const look = this._removedLooks && this._removedLooks.get(c);
                    if (!look || look.node !== node || !look.skinSprite) return false;
                    order.push({ kind: 'skin', node, r: rad, x, y, a: this.globalAlpha, shadow: this.shadowBlur, glow: !!look.skinGlow }); return true;
                };
                try {
                    windowObj.application = application;
                    application.customSkinKey = function (nick, color, skin, _only, own) { keys.push([nick, color, skin, own]); return 'skin'; };
                    application.getCachedSkin = function () { gSt.gets++; return fPic; };
                    R._lmMkClean = () => true;
                    const bigTex = new Map<unknown, unknown>();
                    R._lmPixiFxSprite = (ly: unknown, source: unknown) => {
                        const px = R._lmPixi as unknown as { bigTex?: Map<unknown, unknown> };
                        px.bigTex = px.bigTex || bigTex;
                        px.bigTex.set(source, { at: 0, tex: {} });
                        return { src: source, slot: (ly as { spriteN: number }).spriteN++ };
                    };
                    const makeF3 = (large: boolean, mixed: boolean): CellObj[] => {
                        const rows: Array<[number, string, string]> = [[large ? 400 : 96, 'Enemy', '#ff3030'], [80, 'Enemy2', '#00bbff']];
                        return rows.map((d, i) => {
                            const c = makeCell({ x: 10 * i, y: 8, size: d[0], startX: 10 * i, startY: 8, targetX: 10 * i + 20, targetY: 18,
                                startSize: d[0], targetSize: 0, targetNick: d[1], color: d[2], removed: true, alpha: 0,
                                updateTime: LM.time - 60, _removedIdx: i, _webglRendered: true, _webglCellIdx: i, _webglZ: 0.5,
                                _lmFadeLook: i === 0 ? { targetNick: 'Captured', color: '#abcdef', skin: 'profileSkin', isPlayerCell: true, bodyColor: '#ff3030' } : null,
                                _eatPulseTime: mixed && i === 1 ? Infinity : 0 });
                            c._moves = 0; c.moveCell = function () { this._moves!++; return moveReal.call(this); };
                            c._lmFadeDone = () => false; c._lmDropRemoved = () => { }; return c;
                        });
                    };
                    const f3 = (large: boolean, shadows: boolean, mixed: boolean): void => {
                        setSettings({ map: { customSkins: true, vanillaSkins: false, ownVanillaSkin: false,
                            FBTracking: false, videoSkins: false, cellContours: false, showCellShadows: shadows, multiBoxShadow: false,
                            transparentCells: true, transparentSkins: true, teammatesInd: false, oppColors: false, animation: 120, suckAnimation: false },
                        set: { cellsAlpha: 0.6, skinsAlpha: 0.7, cellShadowColor: '#112233', cellShadowBlur: 20, cellShadowOffsetX: 13, cellShadowOffsetY: -7 } });
                        keys.length = 0; gSt.gets = 0; order.length = 0; bc.calls.length = 0; native.calls.length = 0;
                        native.globalAlpha = bc.globalAlpha = 1;
                        native.shadowBlur = bc.shadowBlur = 0; native.shadowOffsetX = bc.shadowOffsetX = 0; native.shadowOffsetY = bc.shadowOffsetY = 0;
                        const list = makeF3(large, mixed); LM.removedCells = list;
                        runRemoved.call(R, LM);
                        const stable = list.every((c) => c._moves === 1 && c.redrawed === 1 && c.alpha === 0.5 && !c._webglRendered && !c._lmDrawNoText);
                        const orderOkRes = order.length === 4 && order.map((e) => e.kind).join() === 'body,skin,body,skin' &&
                            order[0].color === '#00bbff' && order[2].color === '#ff3030' && order[1].node === fPic && order[3].node === fPic &&
                            order.every((e, i) => Math.abs(e.a - (i % 2 ? 0.35 : 0.3)) < 1e-9) &&
                            (!shadows || (order[0].shadow === 20 && order[2].shadow === 20 && order[0].ox === 13 && order[1].shadow === 0 && order[3].shadow === 0)) &&
                            (!large || order[2].texture === bodyA);
                        const lookupOk = keys.length === 2 && gSt.gets === 2 && keys.some((k) => k[0] === 'Captured' && k[1] === '#abcdef' && k[2] === 'profileSkin' && k[3] === true);
                        const fallbackOk = order.length === 0 && bc.calls.length === 4 && bc.calls.every((e, i) => e.im === [bodyB, fPic, bodyA, fPic][i]);
                        check('removed F3 real pass: ' + (mixed ? 'mixed fallback' : large ? 'large body/skin' : shadows ? 'shadow/skin' : 'skin') +
                            ' one authoritative lookup, movement and ordered independent alphas',
                        stable && lookupOk && (mixed ? fallbackOk : orderOkRes && bc.calls.length === 0 && native.calls.length === 0) &&
                            (!native._removedLooks || native._removedLooks.size === 0),
                        JSON.stringify({ stable, lookupOk, orderOk: orderOkRes, fallbackOk, keys, gets: gSt.gets, order, canvas: bc.calls.length, remaining: native._removedLooks && native._removedLooks.size }));
                    };
                    f3(false, false, false); f3(true, false, false); f3(false, true, false); f3(false, false, true);
                    native._lmRemovedContour = function (x, y, rad, width, color) {
                        order.push({ kind: 'contour', x, y, r: rad, width, color, a: this.globalAlpha, shadow: this.shadowBlur }); return true;
                    };
                    native._lmRemovedBand = function (x, y, rad, color) {
                        order.push({ kind: 'band', x, y, r: rad, color, a: this.globalAlpha, shadow: this.shadowBlur }); return true;
                    };
                    const oldProfileColor = env.ogarcopythelb as { color?: string };
                    const keepProfCol = oldProfileColor.color, oldPlay = LM.play, oldUnit = LM._lmUnitPlaying, oldMulti = LM.playerCellsMulti;
                    try {
                        oldProfileColor.color = '#01d9cc';
                        const runF4 = (mode: string): void => {
                            const contour = mode === 'contour', unit = mode === 'unit', death = mode === 'death', own = unit || death;
                            setSettings({ map: { customSkins: true, vanillaSkins: false, ownVanillaSkin: false,
                                FBTracking: false, videoSkins: false, cellContours: contour, showCellShadows: true, multiBoxShadow: false,
                                transparentCells: true, transparentSkins: true, myTransparentSkin: false, myCustomColor: true,
                                teammatesInd: false, oppColors: true, oppRings: false, animation: 120, suckAnimation: false },
                            set: { cellsAlpha: 0.6, skinsAlpha: 0.7, cellShadowColor: '#112233', cellShadowBlur: 20, cellShadowOffsetX: 13, cellShadowOffsetY: -7 } });
                            LM.play = !unit; LM._lmUnitPlaying = unit; LM.playerCellsMulti = unit ? [{}] : [];
                            keys.length = 0; gSt.gets = 0; order.length = 0; bc.calls.length = 0; native.calls.length = 0;
                            native.globalAlpha = bc.globalAlpha = 1;
                            native.shadowBlur = bc.shadowBlur = 0; native.shadowOffsetX = bc.shadowOffsetX = 0; native.shadowOffsetY = bc.shadowOffsetY = 0;
                            const list = makeF3(false, false);
                            list[0]._lmFadeLook = null;
                            list[0].isPlayerCell = death; list[0].isPlayerCellMulti = unit; list[0].spectator = unit ? 1 : 0;
                            list[0]._deathSlowMo = death;
                            list[0].updateTime = LM.time - (death ? 300 : 60);
                            list.forEach((c) => { c.oppColor = '#4fd317'; });
                            LM.removedCells = list;
                            runRemoved.call(R, LM);
                            const expected = contour ? ['contour', 'skin', 'contour', 'skin'] :
                                own ? ['band', 'body', 'skin', 'body', 'skin'] : ['band', 'body', 'skin', 'band', 'body', 'skin'];
                            const ownBody = order[3], ownSkin = order[4];
                            const shapeOk = order.map((e) => e.kind).join() === expected.join() &&
                                (contour ? order[0].width === 20 && order[2].width === 20 && order[0].shadow === 20 && order[2].shadow === 20 :
                                    order[0].color === '#4fd317' && Math.abs(order[0].a - 0.135) < 1e-9 && order[0].r === list[1].size + 10 && order[0].shadow === 20 &&
                                 (!own || (ownBody.color === '#01d9cc' && ownBody.r === 48 && Math.abs(ownBody.a - 0.3) < 1e-9 && Math.abs(ownSkin.a - (death ? 0.5 : 0.35)) < 1e-9)));
                            const stateOk = list.every((c) => c._moves === 1 && c.redrawed === 1 && c.alpha === 0.5 && !c._webglRendered && !c._lmDrawNoText) &&
                                list[0].size === 48 && list[0].color === '#ff3030' && list[0].isPlayerCell === death && list[0].isPlayerCellMulti === unit;
                            check('removed F4 actual pass: ' + mode + ' keeps the original geometry, alpha and ownership',
                                shapeOk && stateOk && keys.length === 2 && gSt.gets === 2 && bc.calls.length === 0 && native.calls.length === 0,
                                JSON.stringify({ shapeOk, stateOk, order, keys, gets: gSt.gets, canvas: bc.calls.length }));
                        };
                        for (const mode of ['contour', 'opponent', 'death', 'unit']) runF4(mode);
                    } finally {
                        if (keepProfCol === undefined) delete oldProfileColor.color; else oldProfileColor.color = keepProfCol;
                        LM.play = oldPlay; LM._lmUnitPlaying = oldUnit; LM.playerCellsMulti = oldMulti;
                        delete native._lmRemovedContour; delete native._lmRemovedBand;
                    }
                    const badge = img('friendBadge', 128, 128), beforeSkins = application.skins, beforeCache = application.customSkinsCache;
                    const markerSpec: Record<string, [ImgLike, number, number]> = { normal: [R.indicator, 45, 90], heart: [R.heartIndicator, 25, 90], smile: [R.smileIndicator, 55, 150] };
                    const keepClean = R._lmMkClean;
                    native._lmRemovedPictureDraw = function (c, node, x, y, w, h, kind) {
                        const look = this._removedLooks && this._removedLooks.get(c);
                        if (!look || look[kind] !== node || !look[kind + 'Sprite']) return false;
                        order.push({ kind, node, x, y, w, h, a: this.globalAlpha }); return true;
                    };
                    try {
                        application.skins = { Enemy: fPic, Enemy2: fPic };
                        const keysFb = ['12345', '67890'].map((id) => 'https://graph.facebook.com/' + id + '/picture?type=square&width=720&height=720_cached4');
                        const runF5 = (mode: string, reject: boolean, pending: boolean): void => {
                            setSettings({ map: { customSkins: true, vanillaSkins: false, ownVanillaSkin: false,
                                FBTracking: true, videoSkins: false, cellContours: false, showCellShadows: false, multiBoxShadow: false,
                                transparentCells: true, transparentSkins: true, teammatesInd: true, oppColors: false, animation: 120, suckAnimation: false },
                            set: { cellsAlpha: 0.6, skinsAlpha: 0.7, indicators: mode } });
                            team(['Enemy', 'Enemy2']);
                            application.customSkinsCache = {};
                            if (!pending) for (const k of keysFb) application.customSkinsCache[k] = badge;
                            R._lmMkClean = (source: ImgLike) => !reject || source !== badge;
                            keys.length = 0; gSt.gets = 0; order.length = 0; bc.calls.length = 0; native.calls.length = 0;
                            native.globalAlpha = bc.globalAlpha = 1;
                            native.shadowBlur = bc.shadowBlur = 0; native.shadowOffsetX = bc.shadowOffsetX = 0; native.shadowOffsetY = bc.shadowOffsetY = 0;
                            const list = makeF3(false, false);
                            const bSt = { calls: 0 };
                            list[0]._lmFadeLook = null;
                            list.forEach((c, i) => {
                                c.fbID = i === 0 ? '12345' : '67890';
                                c.lmFbBadge = function () { bSt.calls++; return proto.lmFbBadge!.call(this); };
                            });
                            LM.removedCells = list;
                            runRemoved.call(R, LM);
                            const spec = markerSpec[mode], step = pending ? 3 : 4, expect = pending ? ['body', 'skin', 'mark'] : ['body', 'skin', 'badge', 'mark'];
                            const stable = list.every((c) => c._moves === 1 && c.redrawed === 1 && c.alpha === 0.5 && !c._webglRendered && !c._lmDrawNoText);
                            let orderOkRes = order.length === step * 2 && order.map((e) => e.kind).join() === expect.concat(expect).join();
                            if (orderOkRes) for (let j = 0; j < 2; j++) {
                                const c = list[1 - j], at = j * step, mkRec = order[at + step - 1], s = order[at + 1];
                                orderOkRes = orderOkRes && Math.abs(order[at].a - 0.3) < 1e-9 && Math.abs(s.a - 0.35) < 1e-9 &&
                                    mkRec.node === spec[0] && mkRec.x === c.x - spec[1] && mkRec.y === c.y - c.size - spec[2] &&
                                    mkRec.w === spec[0].width && mkRec.h === spec[0].height && Math.abs(mkRec.a - 0.5) < 1e-9;
                                if (!pending) {
                                    const bRec = order[at + 2];
                                    orderOkRes = orderOkRes && bRec.node === badge && bRec.x === c.x - c.size * 0.5 && bRec.y === c.y - c.size &&
                                        bRec.w === c.size && bRec.h === c.size && Math.abs(bRec.a - 0.35) < 1e-9;
                                }
                            }
                            const fallbackOk = order.length === 0 && bc.calls.length === 8 &&
                                bc.calls.every((e, i) => e.im === [bodyB, fPic, badge, spec[0], bodyA, fPic, badge, spec[0]][i]);
                            check('removed F5 actual pass: ' + mode + (reject ? ' rejected texture' : pending ? ' pending badge' : ' ready badge') +
                                ' preserves marks, alpha, lookup and paint order',
                            stable && (reject ? fallbackOk && bSt.calls >= 2 : orderOkRes && bSt.calls === 2 && bc.calls.length === 0 && native.calls.length === 0) &&
                                (!native._removedLooks || native._removedLooks.size === 0),
                            JSON.stringify({ stable, orderOk: orderOkRes, fallbackOk, badgeCalls: bSt.calls, order, canvas: bc.calls.map((e) => e.im && e.im.name) }));
                        };
                        for (const mode of ['normal', 'heart', 'smile']) runF5(mode, false, false);
                        runF5('normal', false, true); runF5('heart', true, false);
                    } finally {
                        application.skins = beforeSkins; application.customSkinsCache = beforeCache;
                        R._lmMkClean = keepClean; delete native._lmRemovedPictureDraw; team([]);
                    }
                    const oldGraphic = R._lmPixiRemovedGraphic, oldTextBegin = R._lmPixiTextBeginOnce;
                    const oldVirusColor = application.setVirusColor, oldVirusStroke = application.setVirusStrokeColor;
                    const oldPathFns = [native.beginPath, native.arc, native.moveTo, native.lineTo] as const;
                    const vSt: { points: Array<[number, number]>; arc: [number, number, number] | null; virusOps: Array<{ kind: string; arc: [number, number, number] | null; points: Array<[number, number]>; a: number; color: string; blur: number; ox: number }> } = {
                        points: [], arc: null, virusOps: []
                    };
                    native.beginPath = function () { vSt.points = []; vSt.arc = null; };
                    native.arc = function (x, y, rad) { vSt.arc = [x, y, rad]; };
                    native.moveTo = function (x?: number, y?: number) { vSt.points.push([x || 0, y || 0]); };
                    native.lineTo = function (x?: number, y?: number) { vSt.points.push([x || 0, y || 0]); };
                    native._lmRemovedVirusFill = function (c) {
                        const look = this._removedLooks && this._removedLooks.get(c);
                        if (!look || !look.virus) return false;
                        vSt.virusOps.push({ kind: 'fill', arc: vSt.arc, points: vSt.points.slice(), a: this.globalAlpha, color: this.fillStyle, blur: this.shadowBlur, ox: this.shadowOffsetX }); return true;
                    };
                    native._lmRemovedVirusStroke = function (c) {
                        const look = this._removedLooks && this._removedLooks.get(c);
                        if (!look || !look.virus) throw Error('virus stroke unprepared');
                        vSt.virusOps.push({ kind: 'stroke', arc: vSt.arc, points: vSt.points.slice(), a: this.globalAlpha, color: this.strokeStyle, blur: this.shadowBlur, ox: this.shadowOffsetX });
                    };
                    R._lmPixiRemovedGraphic = (ly: unknown) => { const o = ly as { virusGraphicN?: number }; return { slot: o.virusGraphicN = (o.virusGraphicN || 0) + 1 }; };
                    R._lmPixiTextBeginOnce = () => true;
                    try {
                        let dynamicCalls: Array<[string, number]> = [];
                        application.setVirusColor = (rad: number) => { dynamicCalls.push(['body', rad]); return '#c80000'; };
                        application.setVirusStrokeColor = (rad: number) => { dynamicCalls.push(['stroke', rad]); return '#ffdc00'; };
                        const runVirus = (mode: string): void => {
                            const jelly = mode === 'jelly' || mode === 'mass', spikes = mode === 'spikes' || mode === 'mass',
                                mass = mode === 'mass' || mode === 'missing label', glow = mode === 'glow', dynamic = mode === 'dynamic';
                            setSettings({ map: { customSkins: false, vanillaSkins: false, ownVanillaSkin: false,
                                jellyPhisycs: jelly, virusSpikes: spikes, virusGlow: glow, virColors: dynamic, virusSound: false,
                                showMass: mass, virMassShots: true, showCellShadows: glow, transparentCells: true, transparentViruses: true,
                                multiBoxShadow: false, oppColors: false, animation: 120, suckAnimation: false },
                            set: { cellsAlpha: 0.6, virusAlpha: 0.7, virusStrokeSize: 11, virusColor: '#33ff33', virusStrokeColor: '#2ca52c',
                                virusGlowSize: 14, virusGlowColor: '#33cc55', virusSpikesSize: 6, virusSpikesRatio: 0.46,
                                cellShadowBlur: 15, cellShadowOffsetX: 13, cellShadowOffsetY: -7, cellShadowColor: '#112233', virMassScale: 3 } });
                            LM.play = dynamic;
                            ogario.viewScale = 1; windowObj.LM_DPR = 1;
                            native.globalAlpha = bc.globalAlpha = 1;
                            native.shadowBlur = bc.shadowBlur = 0; native.shadowOffsetX = bc.shadowOffsetX = 0; native.shadowOffsetY = bc.shadowOffsetY = 0;
                            native.calls.length = bc.calls.length = 0; bc.fills = 0; vSt.virusOps = []; dynamicCalls = [];
                            const c = makeCell({ isVirus: true, x: 10, y: 20, size: 90, startX: 10, startY: 20, targetX: 30, targetY: 40,
                                startSize: 90, targetSize: 80, removed: true, alpha: 0, updateTime: LM.time - 60, virMassSize: 26,
                                virusColor: '#553388', virusStroke: '#224466', _removedIdx: 0, _webglRendered: true, _webglCellIdx: 0, _webglZ: 0.5 });
                            const vCnt = { moves: 0, massCalls: 0 };
                            c.moveCell = function () { vCnt.moves++; return moveReal.call(this); }; c._lmFadeDone = () => false; c._lmDropRemoved = () => { };
                            c.setMass = function (rad: number) { vCnt.massCalls++; return proto.setMass.call(this, rad); };
                            if (mode === 'mass') { c.massCanvas = new TextClass(); c.massCanvas.setTxt('old'); c.massCanvas.drawTxt(); }
                            LM.removedCells = [c];
                            runRemoved.call(R, LM);
                            const state = vCnt.moves === 1 && c.redrawed === 1 && c.x === 20 && c.y === 30 && c.size === 85 && c.alpha === 0.5 && !c._webglRendered && !c._lmDrawNoText;
                            let ok = false;
                            if (mode === 'missing label') {
                                ok = vSt.virusOps.length === 0 && vCnt.massCalls === 1 && bc.fills === 1 && bc.calls.length === 1;
                            } else {
                                const fv = vSt.virusOps[0], stv = vSt.virusOps[1];
                                const expectPts: Array<[number, number]> = []; if (spikes) c.lmVirusSpikePath({ lineTo(x, y) { expectPts.push([x, y]); } }, 20, 30, 83, 6);
                                ok = vSt.virusOps.length === 2 && fv.kind === 'fill' && stv.kind === 'stroke' && Math.abs(fv.a - 0.21) < 1e-9 && Math.abs(stv.a - 0.5) < 1e-9 &&
                                    fv.color === (dynamic ? '#c80000' : '#553388') && stv.color === (dynamic ? '#ffdc00' : '#224466') &&
                                    (jelly ? fv.points.length === 121 && fv.points[0][0] === 20 && fv.points[0][1] === 118 : JSON.stringify(fv.arc) === '[20,30,85]') &&
                                    (spikes ? JSON.stringify(stv.points) === JSON.stringify(expectPts) : jelly ? stv.points.length === 121 : JSON.stringify(stv.arc) === '[20,30,85]') &&
                                    (!glow || (fv.blur === 15 && stv.blur === 14 && fv.ox === 13 && stv.ox === 13)) &&
                                    (!dynamic || JSON.stringify(dynamicCalls) === '[["body",85],["stroke",85]]') &&
                                    (mass ? vCnt.massCalls === 1 && c.massTxt === '9' && native.calls.length === 1 && native.calls[0].im === c.massCanvas!.txtCanvas && Math.abs(native.calls[0].a - 0.5) < 1e-9 :
                                        vCnt.massCalls === 0 && native.calls.length === 0) && bc.calls.length === 0;
                            }
                            check('removed F6 actual pass: ' + mode + ' preserves path, independent alpha, movement and mass state',
                                state && ok && (!native._removedLooks || native._removedLooks.size === 0),
                                JSON.stringify({ state, ok, ops: vSt.virusOps.map((e) => ({ kind: e.kind, arc: e.arc, n: e.points.length, a: e.a, color: e.color, blur: e.blur, ox: e.ox })), dynamicCalls, massCalls: vCnt.massCalls, massTxt: c.massTxt, native: native.calls.length, legacy: bc.calls.length }));
                        };
                        for (const mode of ['circle', 'jelly', 'spikes', 'glow', 'dynamic', 'mass', 'missing label']) runVirus(mode);
                    } finally {
                        R._lmPixiRemovedGraphic = oldGraphic; R._lmPixiTextBeginOnce = oldTextBegin;
                        application.setVirusColor = oldVirusColor; application.setVirusStrokeColor = oldVirusStroke;
                        native.beginPath = oldPathFns[0]; native.arc = oldPathFns[1]; native.moveTo = oldPathFns[2]; native.lineTo = oldPathFns[3];
                        delete native._lmRemovedVirusFill; delete native._lmRemovedVirusStroke; LM.play = false;
                    }
                    const raw = img('rawSkin', 320, 160), vid = img('videoSkin', 320, 180);
                    Object.assign(vid, { tagName: 'VIDEO', videoWidth: 320, videoHeight: 180, readyState: 2, currentTime: 1, seeking: false });
                    const oldGraphic7 = R._lmPixiRemovedGraphic, oldKey7 = application.customSkinKey, oldGet7 = application.getCachedSkin;
                    const oldSkinDraw7 = native._lmRemovedSkinDraw, oldVideoMap = windowObj.videoSkinPlayer;
                    const oldGlow7 = R._lmPixiRemovedGlowFilters, oldPr7 = G.profiles, oldSel7 = application.selectedProfile, oldMulti7 = LM.playerCellsMulti;
                    R._lmPixiRemovedGlowFilters = () => [{}, {}];
                    const reg7: { list: Array<[string, string, number]> } = { list: [] };
                    windowObj._testCheckVideos = (url, nick, slot) => { reg7.list.push([url, nick, slot]); };
                    R._lmPixiRemovedGraphic = (ly: unknown) => { const o = ly as { virusGraphicN?: number }; return { slot: o.virusGraphicN = (o.virusGraphicN || 0) + 1 }; };
                    native._lmRemovedSkinDraw = function (c, node, x, y, rad) {
                        const look = this._removedLooks && this._removedLooks.get(c);
                        if (!look || look.node !== node || !look.skinSprite || !look.skinMask) return false;
                        order.push({ kind: 'raw', node, x, y, r: rad, a: this.globalAlpha, glow: !!look.skinGlow, shadow: this.shadowBlur }); return true;
                    };
                    native._lmRemovedVideoDraw = function (c, node, x, y, rad, sx, sy) {
                        const look = this._removedLooks && this._removedLooks.get(c);
                        if (!look || look.video !== node || !look.videoSprite || !look.videoMask) return false;
                        order.push({ kind: 'video', node, x, y, r: rad, a: this.globalAlpha, sx, sy, glow: !!look.videoGlow, shadow: this.shadowBlur });
                        return true;
                    };
                    try {
                        const run7 = (mode: string): void => {
                            const isVideo = mode !== 'raw' && mode !== 'glow-raw', pending = mode === 'pending', cover = mode === 'cover' || mode === 'glow-cover', glow = mode.startsWith('glow');
                            setSettings({ map: { customSkins: true, vanillaSkins: false, ownVanillaSkin: false,
                                videoSkins: isVideo, videoDestorted: cover, FBTracking: false, showMass: false, cellContours: false,
                                showCellShadows: false, multiBoxShadow: glow, transparentCells: true, transparentSkins: true, myTransparentSkin: glow,
                                teammatesInd: false, oppColors: false, animation: 120, suckAnimation: false },
                            set: { cellsAlpha: 0.6, skinsAlpha: 0.7 } });
                            application.customSkinKey = () => isVideo ? 'local.webm' : 'raw';
                            application.getCachedSkin = () => { gSt.gets++; return isVideo ? null : raw; };
                            windowObj.videoSkinPlayer = pending ? {} : { 'local.webm': vid };
                            keys.length = 0; gSt.gets = 0; order.length = 0; reg7.list = [];
                            native.calls.length = bc.calls.length = 0;
                            native.globalAlpha = bc.globalAlpha = 1;
                            native.shadowBlur = bc.shadowBlur = 0; native.shadowOffsetX = bc.shadowOffsetX = 0; native.shadowOffsetY = bc.shadowOffsetY = 0;
                            const list = makeF3(false, false);
                            list.forEach((c, i) => { c._lmFadeLook = null; if (glow) c.isPlayerCell = i === 0; });
                            if (glow) { G.profiles = [{ color: '#00ffcc' }]; application.selectedProfile = 0; LM.playerCellsMulti = [{}]; }
                            LM.removedCells = list;
                            runRemoved.call(R, LM);
                            const state = list.every((c) => c._moves === 1 && c.redrawed === 1 && c.alpha === 0.5 && !c._webglRendered && !c._lmDrawNoText);
                            const kind = isVideo ? 'video' : 'raw';
                            const orderOkRes = order.length === 4 && order.map((e) => e.kind).join() === ['body', kind, 'body', kind].join() &&
                                [1, 3].every((i, j) => {
                                    const c = list[1 - j], e = order[i];
                                    return e.node === (isVideo ? vid : raw) && e.r === c.size && e.x === c.x && e.y === c.y &&
                                        Math.abs(e.a - (isVideo ? 0.5 : 0.35)) < 1e-9 && (!isVideo || (e.sx === (cover ? 320 / 180 : 1) && e.sy === 1)) &&
                                        e.glow === (glow && j === 1) && (!e.glow || e.shadow === 40);
                                });
                            const regOk = isVideo ? reg7.list.length === 2 && reg7.list.every((e, i) => e[0] === 'local.webm' && e[1] === list[1 - i].targetNick && e[2] === 0) : reg7.list.length === 0;
                            const fallbackOk = order.length === 0 && bc.calls.length === 2 && bc.calls[0].im === bodyB && bc.calls[1].im === bodyA;
                            check('removed F7 actual pass: ' + mode + ' keeps one scheduler registration, movement, geometry and original alpha',
                                state && regOk && (pending ? fallbackOk : orderOkRes && gSt.gets === 2 && bc.calls.length === 0 && native.calls.length === 0) &&
                                (!native._removedLooks || native._removedLooks.size === 0),
                                JSON.stringify({ state, regOk, orderOk: orderOkRes, fallbackOk, gets: gSt.gets, registrations: reg7.list, order: order.map((e) => [e.kind, e.a, e.r]), legacy: bc.calls.length }));
                        };
                        for (const mode of ['raw', 'stretch', 'cover', 'pending', 'glow-raw', 'glow-cover']) run7(mode);
                    } finally {
                        R._lmPixiRemovedGraphic = oldGraphic7; application.customSkinKey = oldKey7; application.getCachedSkin = oldGet7;
                        native._lmRemovedSkinDraw = oldSkinDraw7; delete native._lmRemovedVideoDraw; delete windowObj._testCheckVideos;
                        windowObj.videoSkinPlayer = oldVideoMap;
                        R._lmPixiRemovedGlowFilters = oldGlow7; G.profiles = oldPr7; application.selectedProfile = oldSel7; LM.playerCellsMulti = oldMulti7;
                    }
                    const oldHue8 = R._lmPixiRemovedHue, oldClean8 = R._lmMkClean, oldSec8 = R._frameSeconds;
                    const oldGlow9 = R._lmPixiRemovedGlowFilters, oldProfile9 = application.selectedProfile, oldProfiles9 = G.profiles, oldMulti9 = LM.playerCellsMulti;
                    const oldFilters8 = [native.save, native.restore, bc.save, bc.restore] as const;
                    for (const ctx of [native, bc]) {
                        const save = ctx.save, restore = ctx.restore, filters: string[] = [];
                        ctx.save = function () { filters.push(this.filter); save.call(this); };
                        ctx.restore = function () { restore.call(this); this.filter = filters.pop()!; };
                        ctx.filter = 'none';
                    }
                    const rawMethod = cellMethod('drawSpecialSkin')!;
                    const iconNames = Array.from(new Set(Array.from(rawMethod.matchAll(/this\.drawImageSpecialSkin\("([^"]+)"/g), (m) => m[1])));
                    const savedIcons = new Map(iconNames.map((n) => [n, windowObj[n]]));
                    iconNames.forEach((n) => { windowObj[n] = img(n, 64, 64); });
                    const oldMap8 = application.skins, oldCache8 = application.customSkinsCache;
                    const badge8 = img('specialBadge', 128, 128);
                    const f8St = { loads: [] as string[], dancerCalls: 0 };
                    windowObj._testLoadSpecial = (n) => { f8St.loads.push(n); };
                    R._lmPixiRemovedHue = () => [{}]; R._lmPixiRemovedGlowFilters = () => [{}, {}]; R._lmMkClean = (source: ImgLike) => !source.tainted;
                    native._lmRemovedSpecialDraw = function (c, name, source, x, y, w, h) {
                        const look = this._removedLooks && this._removedLooks.get(c);
                        const spMap = look && (look.special as Map<string, { img: unknown; filter: string; glow?: boolean }> | undefined);
                        const e = spMap && spMap.get(name);
                        if (!e || e.img !== source || e.filter !== this.filter) return false;
                        order.push({ kind: name, node: source, x, y, w, h, a: this.globalAlpha, filter: this.filter, glow: !!e.glow, shadow: this.shadowBlur }); return true;
                    };
                    native._lmRemovedPictureDraw = function (c, source, x, y, w, h, kind) {
                        const look = this._removedLooks && this._removedLooks.get(c);
                        if (!look || look[kind] !== source || !look[kind + 'Sprite']) return false;
                        order.push({ kind, node: source, x, y, w, h, a: this.globalAlpha, filter: this.filter, glow: !!look[kind + 'Glow'], shadow: this.shadowBlur }); return true;
                    };
                    try {
                        application.skins = { Enemy: fPic, Enemy2: fPic };
                        application.customSkinsCache = {};
                        for (const id of ['12345', '67890']) application.customSkinsCache['https://graph.facebook.com/' + id + '/picture?type=square&width=720&height=720_cached4'] = badge8;
                        const run8 = (mode: string): void => {
                            const pending = mode === 'missing', dancer = mode === 'dancer', dirty = mode === 'tainted', glow = mode.startsWith('glow'), hue = mode === 'hue' || mode === 'glow-hue';
                            /* O3: the WhiteArrow startup (one second in): its cimg5 picture through lmDrawSpecialArrow */
                            const arrow = mode === 'arrow', arrowPic = img('cimg5', 64, 64), arrowStart = Date.now() / 1000 - 1, oldAnimat = windowObj.testAnimatCells;
                            if (arrow) { G.cimg5 = arrowPic; delete windowObj.testAnimatCells; windowObj.abam = arrowStart; windowObj.abah = 7; (R as unknown as Record<string, unknown>)._frameHours = 7; }
                            setSettings({ map: { customSkins: true, vanillaSkins: false, ownVanillaSkin: false,
                                FBTracking: true, videoSkins: false, cellContours: false, showCellShadows: false, multiBoxShadow: glow,
                                transparentCells: true, transparentSkins: true, myTransparentSkin: glow, teammatesInd: true, oppColors: false, animation: 120, suckAnimation: false },
                            set: { cellsAlpha: 0.6, skinsAlpha: 0.7, indicators: 'normal' } });
                            team(['Enemy', 'Enemy2']);
                            R._frameSeconds = 12;
                            if (glow) { G.profiles = [{ color: '#ff00ff' }]; application.selectedProfile = 0; LM.playerCellsMulti = [{}]; }
                            SEP.Enemy = pending ? 'Coffee' : dancer ? 'PanicAtDisco' : arrow ? 'WhiteArrow' : hue ? 'Hat;Gladiator' : 'Hat;Hero1';
                            SEP.Enemy2 = 'King;Mask';
                            const oldCoffee = windowObj.iconSpecialSkinEffectsCoffee;
                            if (pending) delete windowObj.iconSpecialSkinEffectsCoffee;
                            if (dirty) windowObj.iconSpecialSkinEffectsHat3!.tainted = true;
                            keys.length = 0; gSt.gets = 0; order.length = 0; f8St.loads = []; f8St.dancerCalls = 0;
                            native.calls.length = bc.calls.length = 0; native.filter = bc.filter = 'none';
                            native.globalAlpha = bc.globalAlpha = 1;
                            native.shadowBlur = bc.shadowBlur = 0; native.shadowOffsetX = bc.shadowOffsetX = 0; native.shadowOffsetY = bc.shadowOffsetY = 0;
                            const list = makeF3(false, false);
                            list.forEach((c, i) => {
                                c._lmFadeLook = null; c.fbID = i ? '67890' : '12345';
                                if (glow) { c.isPlayerCell = i === 0; c.isPlayerCellMulti = i === 1; c.spectator = i === 1 ? 1 : 0; }
                                c.SpecialEffect = 'old'; c.SpecialEffect2 = 'old2'; c._specialEffectRaw = 'old'; c._specialEffectNick = c.targetNick;
                                c.drawSpecialSkinDancer = function () { f8St.dancerCalls++; };
                            });
                            LM.removedCells = list;
                            const route = R._lmPixiRemovedCtx(list);
                            const readOnly = list.every((c) => c.SpecialEffect === 'old' && c.SpecialEffect2 === 'old2' && c._specialEffectRaw === 'old') && f8St.loads.length === 0 && f8St.dancerCalls === 0;
                            if (route) { route._lmRemovedDone!(); native.L!.spriteN = 0; }
                            runRemoved.call(R, LM);
                            const state = list.every((c) => c._moves === 1 && c.redrawed === 1 && c.alpha === 0.5 && !c._webglRendered && !c._lmDrawNoText && c._specialEffectRaw === SEP[c.targetNick]);
                            const e0 = order[9], e1 = order[10], heroName = hue ? 'iconSpecialSkinEffectsGladiator' : 'iconSpecialSkinEffectsHero1';
                            /* O3: PanicAtDisco is native: its picture prepared, the dancer run once by the paint */
                            const expected = ['body', 'skin', 'badge', 'iconSpecialSkinEffectsCrown', 'iconSpecialSkinEffectsMask', 'mark',
                                'body', 'skin', 'badge'].concat(dancer ? ['iconSpecialSkinEffectsPanicAtDisco'] : arrow ? ['cimg5'] : ['iconSpecialSkinEffectsHat3', heroName], ['mark']);
                            if (glow) expected.pop();
                            const glowOrder = !glow || (order.slice(0, 6).every((e) => !e.glow) && [7, 8, 9, 10].every((i) => order[i] && order[i].glow && order[i].shadow === 40) && order[6].shadow === 0);
                            const ordered = glowOrder && order.map((e) => e.kind).join() === expected.join() && Math.abs(e0.a - 0.5) < 1e-9 &&
                                (dancer ? e0.x === list[0].x - list[0].size && e0.y === list[0].y - list[0].size && e0.w === list[0].size && e0.h === list[0].size / 4 :
                                    arrow ? e0.node === arrowPic && Math.abs(e0.w! - 7 * list[0].size) < 0.5 * list[0].size && e0.w === e0.h &&
                                        Math.abs(e0.x! + e0.w! / 2 - list[0].x) < 1e-6 && windowObj.testAnimatCells === undefined && windowObj.abam === arrowStart :
                                    Math.abs(e1.a - (hue ? 0.5 : 0.2)) < 1e-9 &&
                                    e0.x === list[0].x - 0.5 * list[0].size && e0.y === list[0].y - 1.5 * list[0].size &&
                                    e1.filter === (hue ? 'hue-rotate(-0.2turn)' : 'none') && (glow || order[11].filter === 'none'));
                            const fallback = pending || dirty;
                            check('removed F8 actual pass: ' + mode + ' preview is read-only and paint keeps effect priority/alpha/order',
                                readOnly && state && (fallback ? route === null && order.length === 0 && bc.calls.length > 0 && f8St.loads.length === (pending ? 1 : 0) && f8St.dancerCalls === (dancer ? 1 : 0) :
                                    route === native && ordered && bc.calls.length === 0 && native.calls.length === 0 && f8St.loads.length === 0 && f8St.dancerCalls === (dancer ? 1 : 0)) &&
                                (!native._removedLooks || native._removedLooks.size === 0),
                                JSON.stringify({ readOnly, state, ordered, fallback, route: !!route, loads: f8St.loads, dancerCalls: f8St.dancerCalls, order: order.map((e) => [e.kind, e.a, e.filter]), legacy: bc.calls.length }));
                            windowObj.iconSpecialSkinEffectsCoffee = oldCoffee; delete windowObj.iconSpecialSkinEffectsHat3!.tainted;
                            if (arrow) { delete G.cimg5; delete windowObj.abam; delete windowObj.abah; if (oldAnimat === undefined) delete windowObj.testAnimatCells; else windowObj.testAnimatCells = oldAnimat; }
                        };
                        for (const mode of ['static', 'hue', 'missing', 'tainted', 'dancer', 'arrow', 'glow', 'glow-hue']) run8(mode);
                        const bad = makeCell({ removed: true });
                        const shared = windowObj.iconSpecialSkinEffectsHat3!;
                        let thrown = false; try { bad.drawImageSpecialSkin('iconSpecialSkinEffectsHat3', 0, 0, 10, 10, { _lmRemovedSpecialDraw() { throw Error('GPU'); } }); } catch (_e) { thrown = true; }
                        check('removed F8: native submission failure cannot mark the original icon as failed', thrown && !shared._failed);
                        const names = Array.from(new Set(Array.from(rawMethod.matchAll(/first === "([^"]+)"/g), (m) => m[1])))
                            .filter((n) => !['PanicAtDisco', 'WhiteArrow', 'RedArrow'].includes(n));
                        let pairs = 0, parity = true;
                        const c = makeCell({ targetNick: 'SpecialAll', size: 80, mass: 4000 });
                        for (const one of names) for (const two of names) {
                            SEP.SpecialAll = one + ';' + two;
                            const seen: Array<[string | undefined, number, number, string]> = [], drawn: Array<[string | undefined, number, number, string]> = [], st: Array<[number, string]> = [];
                            const style = {
                                globalAlpha: 0.5, filter: 'none',
                                save() { st.push([this.globalAlpha, this.filter]); },
                                restore() { const x = st.pop()!; this.globalAlpha = x[0]; this.filter = x[1]; },
                                drawImage(source: ImgLike, _x: number, _y: number, w: number, h: number) { drawn.push([source.name, w, h, this.filter]); }
                            };
                            const before = [c.SpecialEffect, c.SpecialEffect2, c._specialEffectRaw, c._specialEffectNick];
                            c.drawSpecialSkin(style, 80, (_n, source, w, h, f) => { seen.push([source && source.name, w, h, f]); });
                            parity = parity && before.every((v, i) => v === [c.SpecialEffect, c.SpecialEffect2, c._specialEffectRaw, c._specialEffectNick][i]) && style.globalAlpha === 0.5 && style.filter === 'none';
                            c.drawSpecialSkin(style, 80);
                            parity = parity && JSON.stringify(seen) === JSON.stringify(drawn) && style.globalAlpha === 0.5 && style.filter === 'none' && !st.length;
                            pairs++;
                        }
                        check('removed F8: ' + pairs + ' static-effect pairs preserve preview/draw source order and cached effect state', parity && pairs > 2000);
                        delete SEP.SpecialAll;
                    } finally {
                        R._lmPixiRemovedHue = oldHue8; R._lmMkClean = oldClean8; R._frameSeconds = oldSec8;
                        R._lmPixiRemovedGlowFilters = oldGlow9; application.selectedProfile = oldProfile9; G.profiles = oldProfiles9; LM.playerCellsMulti = oldMulti9;
                        native.save = oldFilters8[0]; native.restore = oldFilters8[1]; bc.save = oldFilters8[2]; bc.restore = oldFilters8[3];
                        delete native._lmRemovedSpecialDraw; delete native._lmRemovedPictureDraw; delete windowObj._testLoadSpecial;
                        savedIcons.forEach((v, n) => { if (v === undefined) delete windowObj[n]; else windowObj[n] = v; });
                        delete SEP.Enemy; delete SEP.Enemy2; application.skins = oldMap8; application.customSkinsCache = oldCache8; team([]);
                    }
                } finally {
                    windowObj.application = saved.app; application.customSkinKey = saved.key; application.getCachedSkin = saved.get;
                    R._lmPixiFxSprite = saved.sprite; R._lmMkClean = saved.clean; native._lmRemovedBody = saved.body;
                    native._lmRemovedDone!();
                }
            } finally {
                R._lmPixiIdentityCtx = previous.identity; R._lmPixi = previous.pixi; R.scale = previous.scale; R.canvasWidth = previous.width;
                LM.time = previous.time; LM.removedCells = previous.list;
                if (oldA) R.cellsColored['#ff3030'] = oldA; else delete R.cellsColored['#ff3030'];
                if (oldB) R.cellsColored['#00bbff'] = oldB; else delete R.cellsColored['#00bbff'];
                reset();
            }
        } finally { R.drawLegendWorldDeformedCanvasCell = keepDeformed; R.ctx = keepCtx; }
    }
}

/* Eat pulse (Expanding Land, eatPulse) */
{
    reset(); setSettings({});
    windowObj.legendmod = LM; LM.multiBoxPlayerExists = true;
    const t0 = Date.now() - 30, k = 1 + 0.08 * (1 - 30 / 150) * (1 - 30 / 150), eps = 0.01, keepNow = Date.now;
    Date.now = () => t0 + 30;
    const own = (o: Partial<CellObj>): CellObj => makeCell(Object.assign({ x: 5, y: 8, size: 60, isPlayerCell: true, _eatPulseTime: t0, _webglZ: 0.5, _lmDrawNoText: true }, o));
    const kOf = (c: CellObj): number => R._lmEatPulseK(c, t0 + 30);
    const batch = srcAst.symbol('_lmCellPack');
    check('eat pulse: the cell packer of the PixiJS scene (_lmCellPack) pulses its bodies by _lmEatPulseK (the rule the rings use)', /r \*=\s*this\._lmEatPulseK\s*\(\s*cell,\s*_eatPulseRenderNow\s*\)/.test(batch));
    const d9 = new Float32Array(9), glR: Record<string, number> = {};
    for (const jelly of [false, true]) {
        ms.jellyPhisycs = jelly;
        const c = own({});
        R._lmMbRingPut(c, d9, 0, 1);
        glR[jelly ? 'jelly' : 'circle'] = d9[2];
    }
    check('eat pulse: the WebGL ring follows the pulsed circle body (size x ' + k.toFixed(4) + '), stays at the size of a jelly body (' + JSON.stringify(glR) + ')',
        Math.abs(glR.circle - 60 * k) < 0.05 && glR.jelly === 60);
    class ArcCtx extends RecCtx {
        arcs: number[];
        constructor(c: SoftCanvas) { super(c); this.arcs = []; }
        override arc(x: number, y: number, rad: number): void { this.arcs.push(rad); super.arc(x, y, rad); }
    }
    const ac = new ArcCtx(recCv);
    const keepStroke = R.strokeMultiboxRing;
    const ringRSt: { r: number | null } = { r: null };
    R.strokeMultiboxRing = function (_ctx: SoftCtx, _x: number, _y: number, radius: number) { ringRSt.r = radius; };
    function draw2d(c: CellObj): { body: number; ring: number | null } {
        ringRSt.r = null; ac.arcs.length = 0;
        ac.setTransform(1, 0, 0, 1, 0, 0); worldTransform(ac, S1);
        c._webglRendered = false;
        c.draw(ac, false);
        return { body: ac.arcs[0], ring: ringRSt.r };
    }
    try {
        ms.jellyPhisycs = false;
        const circ = draw2d(own({}));
        ms.jellyPhisycs = true;
        const jc = own({ maxPointRad: 60 }), n = 12;
        jc.points = [];
        for (let i = 0; i < n; i++) jc.points.push({ x: 5 + 60 * Math.cos(i / n * 2 * Math.PI), y: 8 + 60 * Math.sin(i / n * 2 * Math.PI) });
        jc._jellyFrameId = R._jellyFrameId = (R._jellyFrameId || 0) + 1;
        jc.jellySync = function () { this._lmJp = []; for (const p of this.points!) this._lmJp.push(p.x, p.y, 0); return this.points!.length; };
        const jel = draw2d(jc);
        ms.jellyPhisycs = false;
        const vir = own({ isPlayerCell: false, isVirus: true, size: 100, createStrokeVirusPath() { } });
        const virus = draw2d(vir);
        check('eat pulse: Canvas2D circle body and its ring at the pulsed radius (' + JSON.stringify(circ) + ')',
            Math.abs(circ.body - 60 * k) < eps && Math.abs((circ.ring || 0) - circ.body) < eps);
        check('eat pulse: Canvas2D jelly body: its ring at the size, as the perimeter (' + JSON.stringify(jel) + ')', jel.ring === 60);
        check('eat pulse: a virus does not pulse (Canvas2D body ' + virus.body + ', the rule ' + kOf(vir) + ', as the WebGL batch)',
            kOf(vir) === 1 && Math.abs(virus.body - 100) < eps);
        const old = own({ _eatPulseTime: t0 - 1000 });
        check('eat pulse: an expired pulse is 1 and cleared', kOf(old) === 1 && old._eatPulseTime === 0);
    } finally { R.strokeMultiboxRing = keepStroke; ms.jellyPhisycs = true; LM.multiBoxPlayerExists = false; Date.now = keepNow; }
}

/* O1 / O2 / O5 (#74): the PixiJS stand-in context's text, run on the real installers of
 * render-2d-overlays.js with stand-ins of the atlas and the sprites. A label the atlas cannot take is
 * drawn from a raster of its own (not dropped, not counted); text over 256 raster pixels is a raster of
 * its own up to 2048 px (in the atlas quad's box); the ghost arc-label raster cap grows with the DPR. */
{
    const vm = require('vm') as typeof import('vm');
    const renderDir = path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render');
    const read = (f: string): string => fs.readFileSync(path.join(renderDir, f), 'utf8').replace(/\r\n/g, '\n');
    const method = (s: string, name: string): string => {
        const a = s.indexOf('\n        ' + name + '(');
        const b = s.indexOf('\n        },\n', a);
        if (a < 0 || b < 0) throw new Error('method not found: ' + name);
        return s.slice(a + 9, b + 11);
    };
    const ov = sourcePaths.readSource('LMexpress/engine/core/render/render-2d-overlays.js'), fx = read('render-pixi-fx.js'), wt = read('render-pixi-label-atlas.js');
    interface FakeCanvas { width: number; height: number; ops: string[]; getContext(): Record<string, unknown> }
    const made: FakeCanvas[] = [];
    const doc = {
        createElement(): FakeCanvas {
            const ops: string[] = [];
            const o: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
                get(t, k) {
                    if (typeof k !== 'string') return undefined;
                    if (k in t) return t[k];
                    return (...a: unknown[]) => { ops.push(k + '(' + a.map((v) => typeof v === 'number' ? Math.round(v * 100) / 100 : String(v)).join(',') + ')'); };
                },
                set(t, k, v) { if (typeof k === 'string') t[k] = v; return true; }
            });
            const cv: FakeCanvas = { width: 0, height: 0, ops, getContext() { return o; } };
            made.push(cv);
            return cv;
        }
    };
    const win: Record<string, unknown> = { innerHeight: 600, _lmFontRev: 0 };
    const sandbox = { window: win, document: doc, Map, Math, Number, JSON, Float64Array, Float32Array, Proxy };
    const R = vm.runInNewContext('({' + ['_lmPixiRgba', '_lmPixiCtxClass', '_lmPixiInstallPath', '_lmPixiInstallDraw', '_lmPixiInstallAdapters']
        .map((n) => method(ov, n)).join('\n') + '\n' + method(fx, '_lmPixiArcText') + '\n' + method(wt, '_lmLabelBase') + '})', sandbox) as Record<string, unknown> & {
        _lmPixiCtxClass(): new (r: unknown, k: number) => Record<string, unknown> & { fillText(t: string, x: number, y: number): void; strokeText(t: string, x: number, y: number): void; _close(): void };
        _lmPixiArcText(...a: unknown[]): void;
    };
    const quads: number[][] = [], sprites: Array<{ img: FakeCanvas; x: number; y: number; width: number; height: number; alpha: number }> = [];
    let atlas: 'ok' | 'full' | 'throw' = 'ok';
    const P: Record<string, unknown> = { fxMiss: 0, zoomStill: true, specialMaxTextureSize: 4096 };
    Object.assign(R, {
        scale: 1, dpr: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600, _lmPixi: P,
        _textCtx: { font: '', measureText(t: string) { return { width: t.length * 10 }; } },
        _lmPixiTextOff() { return [0, 0]; },
        _lmPixiTextBeginOnce() { if (atlas === 'throw') throw new Error('text maintenance failed'); return true; },
        _lmTextOk() { return true; },
        _lmTextCached(_k: string, _s: unknown, t: string, font: string) {
            const px = +/(\d+)px/.exec(font)![1], e: Record<string, unknown> = { w: Math.ceil(t.length * 10 + 2), h: Math.ceil(px * 1.4) };
            if (atlas === 'ok') e.slot = { page: 0 };
            return e;
        },
        _lmTextQuadAt(_e: unknown, x: number, y: number, hw: number, hh: number) { quads.push([x, y, hw, hh]); return true; },
        _lmTextFlush() { R._lmTextBatchN = 0; },
        _lmPixiFxSprite(_L: unknown, img: FakeCanvas) { const sp = { img, x: 0, y: 0, width: 0, height: 0, alpha: 1 }; sprites.push(sp); return sp; },
        _lmPxAdd() { },
        _lmPixiFxBatch(_L: unknown, kind: string) { return { kind, data: new Float32Array(64), n: 0, mesh: {} }; },
        _lmPixiFxSubmit() { }
    });
    const Ctor = R._lmPixiCtxClass();
    const cx = new Ctor(R, 4);
    cx.L = { c: {}, tgt: { segs: [], n: 0 } };
    cx.fillStyle = '#ffffff';
    cx.textAlign = 'center';
    cx.textBaseline = 'alphabetic';
    const run = (font: string, label: string) => {
        quads.length = 0; sprites.length = 0;
        const m0 = P.fxMiss as number;
        cx.font = font;
        cx.fillText(label, 100, 50);
        cx._close();
        return { quads: quads.slice(), sprites: sprites.slice(), miss: (P.fxMiss as number) - m0 };
    };
    const ok = run('bold 20px Ubuntu', 'ab');
    check('O1: a label the atlas takes is one atlas quad, no picture, nothing counted', ok.quads.length === 1 && ok.sprites.length === 0 && ok.miss === 0, JSON.stringify(ok));
    atlas = 'full';
    const full = run('bold 20px Ubuntu', 'ab');
    const fs0 = full.sprites[0];
    /* the raster as _lmRasterText makes it (2 letters x 10 + 2 x 1 px, 1.4 x 20), in the atlas quad's box */
    check('O1: atlas full: the label is drawn from a raster of its own in the atlas quad\'s box, nothing counted (was dropped and counted)',
        full.quads.length === 0 && full.sprites.length === 1 && full.miss === 0 && fs0.img.height === 28 && fs0.img.width === 22 &&
        Math.abs(fs0.width - 22) < 1e-9 && Math.abs(fs0.height - 28) < 1e-9 && Math.abs(fs0.x - (400 + 100 - 11)) < 1e-9 &&
        fs0.img.ops.some((o) => o.indexOf('fillText(ab,11,') === 0), JSON.stringify({ q: full.quads.length, s: full.sprites.length, miss: full.miss, w: fs0 && fs0.img.width, h: fs0 && fs0.img.height, x: fs0 && fs0.x }));
    atlas = 'throw';
    const thr = run('bold 20px Ubuntu', 'ab');
    check('O1: text maintenance failing: the label still drawn from its own raster, the error not thrown out of the painter', thr.sprites.length === 1 && thr.miss === 0);
    atlas = 'ok';
    const big = run('bold 600px Ubuntu', 'ab');
    const b0 = big.sprites[0];
    check('O2: a 600 px label (over the atlas\'s 256 px) is a raster of its own at 600 px (840 high), not a 256 px raster scaled up',
        big.quads.length === 0 && big.sprites.length === 1 && big.miss === 0 && b0.img.height === 840 && Math.abs(b0.height - 840) < 1e-9,
        JSON.stringify({ q: big.quads.length, h: b0 && b0.img.height, sh: b0 && b0.height }));
    const huge = run('bold 3000px Ubuntu', 'ab');
    const h0 = huge.sprites[0];
    check('O2: a 3000 px label: its raster at most 2048 px high (1462 px font), shown at the full size',
        huge.sprites.length === 1 && h0.img.height === Math.ceil(1462 * 1.4) && Math.abs(h0.height - Math.ceil(1462 * 1.4) * 3000 / 1462) < 1e-6,
        JSON.stringify({ h: h0 && h0.img.height, sh: h0 && h0.height }));
    const again = run('bold 600px Ubuntu', 'ab');
    check('O2: the same large label again reuses its raster', again.sprites.length === 1 && again.sprites[0].img === b0.img);
    /* 25 large labels drawn in every frame (the 5 x 5 sector labels): the second frame makes no raster
     * (past the LRU's 24, the rasters of the frame stay); a large label off the view makes none */
    const sectorFrame = (): number => {
        const n0 = made.length;
        for (let i = 0; i < 25; i++) run('bold 600px Ubuntu', String.fromCharCode(65 + (i / 5 | 0)) + (i % 5 + 1));
        return made.length - n0;
    };
    P.frameN = 1;
    const sf1 = sectorFrame();
    P.frameN = 2;
    const sf2 = sectorFrame();
    check('O2: 25 large labels in every frame: made once, not again in the next frame', sf1 === 25 && sf2 === 0, JSON.stringify([sf1, sf2]));
    const nOff = made.length;
    quads.length = 0; sprites.length = 0;
    const mOff = P.fxMiss as number;
    cx.font = 'bold 600px Ubuntu';
    cx.fillText('far', 100000, 50);
    cx._close();
    check('O2: a large label off the view: no raster, nothing drawn, nothing counted', made.length === nOff && sprites.length === 0 && quads.length === 0 && P.fxMiss === mOff);
    delete P.frameN;
    /* O5: the ghost arc-label raster: 1024 px a side at DPR 1, twice that at DPR 2 (within the texture size) */
    const arcCtx = new Ctor(R, 3) as Record<string, unknown>;
    Object.assign(arcCtx, { font: '20px Ubuntu', fillStyle: '#ffffff', strokeStyle: '#000000', lineWidth: 2, drawImage() { } });
    const orig = function () { };
    const arcSide = (dpr: number, radius: number): number => {
        R.dpr = dpr;
        const n = made.length;
        R._lmPixiArcText(orig, arcCtx, 'Ghost', 0, 0, radius, 1.2, true);
        return made.length > n ? made[made.length - 1].width : -1;
    };
    const s1 = arcSide(1, 600), s2 = arcSide(2, 600);
    P.specialMaxTextureSize = 1536;
    const s3 = arcSide(2, 601);
    check('O5: the arc-label raster cap: 1024 at DPR 1, 2048 at DPR 2, the texture size below that', s1 === 1024 && s2 === 2048 && s3 === 1536, JSON.stringify([s1, s2, s3]));
    P.specialMaxTextureSize = 4096;
    for (let i = 0; i < 30; i++) arcSide(2, 700 + i);
    let bytes = 0;
    (R._lmPxArcs as Map<string, FakeCanvas>).forEach((c) => { bytes += c.width * c.height * 4; });
    check('O5: the arc-label rasters stay within 64 MiB', bytes <= 64 * 1048576 && (R._lmPxArcs as Map<string, unknown>).size >= 1, String(bytes));
    R.dpr = 1;
}

/* O3 (#74 PX-15B): the removed-cell planner (_lmPixiRemovedCtx of render-2d-overlays.js) admits
 * replays (also with their colour filter), Expanding Land (also with its jelly deformation), opponent-colour
 * viruses (their band with the cell shadow) and the Dying Light virus picture on a circle virus;
 * the cases it cannot draw keep the whole list on the Canvas2D bridge (null). */
{
    const vm = require('vm') as typeof import('vm');
    const src = sourcePaths.readSource('LMexpress/engine/core/render/render-2d-overlays.js');
    const pick = (name: string): string => {
        const a = src.indexOf('\n        ' + name + '(');
        const b = src.indexOf('\n        },\n', a);
        if (a < 0 || b < 0) throw new Error('method not found: ' + name);
        return src.slice(a + 9, b + 11);
    };
    const ms: Record<string, unknown> = {}, ds: Record<string, unknown> = {};
    const LMo: Record<string, unknown> = {};
    let dlPicture: Record<string, unknown> | null = null;
    const app = { customSkinsCache: {}, getCachedSkin() { return dlPicture; } };
    const sb: Record<string, unknown> = {
        window: { legendmod: LMo, application: app }, defaultmapsettings: ms, defaultSettings: ds, ogario: { viewScale: 1 },
        _lmDlVirus: null, Math, Number, Map, Infinity, NaN,
        lmSkinsShown() { return false; }, lmMbShadowColor() { return null; }, lmBodyColorOverride() { return ''; }, lmColorInt() { return 1; }
    };
    const R = vm.runInNewContext('({' + pick('_lmPixiRemovedCtx') + pick('_lmPixiRgba') + pick('_lmPixiRemovedShadowSpec') + '})', sb) as Record<string, unknown> & {
        _lmPixiRemovedCtx(list: unknown[]): unknown;
    };
    let replayMatrix: number[] | null = null, replayCss = '', replayFilters: unknown[] | null = [{ filter: 'replay' }], deformVisible = false, oppBand: string | null = null, discs = 0;
    const ctx: Record<string, unknown> = { L: { spriteN: 0, virusGraphicN: 0 }, shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0 };
    Object.assign(R, {
        scale: 1, canvasWidth: 800, canvasHeight: 600, _lmPixi: { canvas: { width: 800, height: 600 } },
        _lmPixiIdentityCtx() { return ctx; },
        _lmPixiReplayMatrix() { return replayMatrix; },
        _lmReplayFilterCss() { return LMo._isReplay ? replayCss : ''; },
        _lmPixiRemovedMatrix(replay: boolean, key: string, m: number[]) { return replay && key === 'replay ' + replayCss && m === replayMatrix ? replayFilters : null; },
        isLegendWorldMapDeformationVisible() { return deformVisible; },
        _lmPaintOppColor(cell: Record<string, unknown>) { return cell.isVirus ? oppBand : null; },
        _lmPaintBodyColor() { return '#ff0000'; },
        _lmRemovedShadowCost() { return 1000; },
        _lmRemovedPaintRadiusBound(_a: unknown, r: number) { return r; },
        _lmMkClean(img: Record<string, unknown>) { return !img.tainted; },
        _lmPixiDiscImg() { discs++; return {}; },
        _lmPixiFxSprite() { return {}; },
        _lmPixiRemovedGraphic() { return {}; },
        _lmPixiPolygonShadowMark() { return 0; },
        _lmPixiPolygonShadowRollback() { },
        _lmPixiPublishRemovedEffectBudget() { }
    });
    Object.assign(ds, { virusStrokeSize: 4, virusColor: '#33ff33', virusStrokeColor: '#2ca52c', cellShadowBlur: 20, cellShadowColor: '#00000059', foodSize: 5 });
    const body = () => ({ removed: true, x: 10, y: 20, size: 60, nick: '', color: '#ff0000' });
    const virus = () => ({ removed: true, isVirus: true, x: 10, y: 20, size: 100, nick: '' });
    const route = (...cells: unknown[]): boolean => { ctx._removedShadow = null; return R._lmPixiRemovedCtx(cells) === ctx; };
    const base = route(body()) && route(virus());
    LMo._isReplay = true;
    const replayPlain = route(body(), virus());
    /* the replay colour filter: prepared for the stand-in (its CSS, matrix and picture filter) */
    replayMatrix = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131]; replayCss = 'sepia(100%)';
    const tintOf = () => ctx._removedTint as { css: string; m: number[]; filters: unknown } | null;
    const replayFilter = route(body()) && tintOf()!.css === 'sepia(100%)' && tintOf()!.m === replayMatrix && tintOf()!.filters === null &&
        route(body(), virus()) && tintOf()!.filters === replayFilters;
    replayFilters = null;
    const replayNoPictureFilter = route(body()) && !route(body(), virus()) && !tintOf();
    replayFilters = [{ filter: 'replay' }];
    ms.showMass = true;
    const replayVirusMass = !route(virus()) && route(Object.assign(virus(), { size: 40 }));
    ms.showMass = false;
    replayMatrix = null;
    const replayNoMatrix = !route(body());
    replayCss = '';
    const replayNone = route(body()) && !tintOf();
    LMo._isReplay = false;
    LMo.isLegendWorld = true;
    const elPlain = route(body(), virus());
    ms.jellyPhisycs = true; deformVisible = false;
    const elJellyStill = route(body());
    deformVisible = true;
    const elJellyDeformed = route(body());
    ms.jellyPhisycs = false; deformVisible = false; LMo.isLegendWorld = false;
    check('O3: removed fades in a replay (also with its colour filter, prepared for the stand-in) and in Expanding Land (also with its jelly deformation) are native; a virus mass label under the filter, no picture filter or no colour matrix keep the Canvas2D list',
        base && replayPlain && replayFilter && replayNoPictureFilter && replayVirusMass && replayNoMatrix && replayNone && elPlain && elJellyStill && elJellyDeformed,
        JSON.stringify({ base, replayPlain, replayFilter, replayNoPictureFilter, replayVirusMass, replayNoMatrix, replayNone, elPlain, elJellyStill, elJellyDeformed }));
    ms.oppColors = true; oppBand = '#ff8800';
    const oppPlain = route(virus());
    ms.showCellShadows = true;
    const oppShadow = route(virus()) && !!ctx._removedShadow;
    oppBand = 'not a colour';
    const oppBad = !route(virus());
    oppBand = '#ff8800';
    const oppHuge = !route(Object.assign(virus(), { size: 600 }));
    ms.oppColors = false; ms.showCellShadows = false; oppBand = null;
    check('O3: an opponent-colour virus fade is native (its band with the cell shadow prepared); a band colour that is no colour or too large keeps Canvas2D',
        oppPlain && oppShadow && oppBad && oppHuge, JSON.stringify({ oppPlain, oppShadow, oppBad, oppHuge }));
    sb._lmDlVirus = 'dl-virus-key';
    dlPicture = { naturalWidth: 256, naturalHeight: 256 };
    discs = 0;
    const dlCircle = route(virus(), virus()) && discs === 1;
    ms.virusSpikes = true;
    const dlSpikes = !route(virus());
    ms.virusSpikes = false;
    dlPicture = { naturalWidth: 256, naturalHeight: 256, tainted: true };
    const dlTainted = !route(virus());
    dlPicture = { naturalWidth: 256, naturalHeight: 256 };
    LMo._isReplay = true; replayMatrix = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131]; replayCss = 'sepia(100%)';
    const dlReplay = !route(virus());
    LMo._isReplay = false; replayMatrix = null; replayCss = '';
    dlPicture = null;
    const dlNone = route(virus());
    sb._lmDlVirus = null;
    check('O3: a Dying Light virus fade on a circle virus is native (its picture disc prepared once); spikes, a tainted picture or a replay colour filter (the label atlas has none) keep Canvas2D; no picture yet draws none',
        dlCircle && dlSpikes && dlTainted && dlReplay && dlNone, JSON.stringify({ dlCircle, dlSpikes, dlTainted, dlReplay, dlNone }));
}

/* O3 (#74 PX-15B): the replay colour filter Cell.paint sets (_lmReplayFilterCss, its one owner)
 * and the colour matrix PixiJS draws it with (_lmPixiReplayMatrix) are the same filter: the
 * matrix of the CSS function (Filter Effects 1), for each Replay Studio effect; '' outside a replay */
{
    const vm = require('vm') as typeof import('vm');
    const read = (f: string): string => fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render', f), 'utf8').replace(/\r\n/g, '\n');
    const pick = (src: string, name: string): string => {
        const a = src.indexOf('\n        ' + name + '(');
        const b = src.indexOf('\n        },\n', a);
        if (a < 0 || b < 0) throw new Error('method not found: ' + name);
        return src.slice(a + 9, b + 11);
    };
    const win: Record<string, unknown> = { legendmod: { _isReplay: true } };
    const R = vm.runInNewContext('({' + pick(sourcePaths.readSource('LMexpress/engine/core/render/render-2d-overlays.js'), '_lmReplayFilterCss') + pick(read('render-pixi-cells.js'), '_lmPixiReplayMatrix') + '})', { window: win }) as {
        _lmReplayFilterCss(): string; _lmPixiReplayMatrix(): number[] | null;
    };
    const spec = (css: string): number[] | null => {
        let m = /^grayscale\(100%\)$/.exec(css);
        if (m) return [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722];
        if (/^sepia\(100%\)$/.test(css)) return [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131];
        m = /^hue-rotate\((-?[0-9.]+)deg\)$/.exec(css);
        if (!m) return null;
        const a = +m[1] * Math.PI / 180, c = Math.cos(a), t = Math.sin(a);
        return [0.213 + 0.787 * c - 0.213 * t, 0.715 - 0.715 * c - 0.715 * t, 0.072 - 0.072 * c + 0.928 * t,
            0.213 - 0.213 * c + 0.143 * t, 0.715 + 0.285 * c + 0.140 * t, 0.072 - 0.072 * c - 0.283 * t,
            0.213 - 0.213 * c - 0.787 * t, 0.715 - 0.715 * c + 0.715 * t, 0.072 + 0.928 * c + 0.072 * t];
    };
    const rows: string[] = [];
    let same = true;
    for (const fx of ['replayGreyScale', 'replaySepia', 'replayHueRotate']) {
        win.replayGreyScale = win.replaySepia = win.replayHueRotate = false;
        win[fx] = true;
        const css = R._lmReplayFilterCss(), m = R._lmPixiReplayMatrix(), want = spec(css);
        rows.push(fx + ' ' + css);
        if (!css || !m || !want || !want.every((v, i) => Math.abs(v - m[i]) < 1e-6)) same = false;
    }
    (win.legendmod as Record<string, unknown>)._isReplay = false;
    const outside = R._lmReplayFilterCss() === '' && R._lmPixiReplayMatrix() === null;
    (win.legendmod as Record<string, unknown>)._isReplay = true;
    win.replayHueRotate = false;
    const noEffect = R._lmReplayFilterCss() === '' && R._lmPixiReplayMatrix() === null;
    check('O3: the replay filter Cell.paint sets and the PixiJS colour matrix are the same CSS filter for grey, sepia and hue; none outside a replay or without an effect',
        same && outside && noEffect && rows.length === 3, JSON.stringify({ rows, same, outside, noEffect }));
}

/* O3 (#74 PX-15B): the picture filters of a removed fade under the replay colour filter
 * (render-2d-pixi-removed.js): the replay matrix is a clamped colour matrix filter of its own role
 * (_lmPixiRemovedMatrix), so an effect picture's own hue (Gladiator, _lmPixiRemovedHue) keeps its
 * filter in the same frame; the effect preview starts with the painter's filter (tint), an effect
 * that sets its own filter (Gladiator) gets its hue, the others the replay filter */
{
    const vm = require('vm') as typeof import('vm');
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render', 'render-2d-pixi-removed.js'), 'utf8').replace(/\r\n/g, '\n');
    const pick = (name: string): string => {
        const a = src.indexOf('\n        ' + name + '(');
        const b = src.indexOf('\n        },\n', a);
        if (a < 0 || b < 0) throw new Error('method not found: ' + name);
        return src.slice(a + 9, b + 11);
    };
    let programs = 0;
    const PIXI = {
        defaultFilterVert: 'v',
        GlProgram: class { constructor() { programs++; } destroy() { } },
        UniformGroup: class { uniforms: Record<string, Float32Array>; constructor(spec: Record<string, { value: Float32Array }>) { this.uniforms = {}; for (const k in spec) this.uniforms[k] = spec[k].value; } update() { } },
        Filter: class { o: unknown; constructor(o: unknown) { this.o = o; } destroy() { } }
    };
    const sb: Record<string, unknown> = { window: { PIXI }, Math, Number, Map, Float32Array, Array };
    const R = vm.runInNewContext('({' + pick('_lmPixiRemovedHue') + pick('_lmPixiRemovedMatrix') + pick('_lmPixiRemovedSpecial') + '})', sb) as Record<string, unknown> & {
        _lmPixiRemovedHue(v: string): unknown[] | null;
        _lmPixiRemovedMatrix(replay: boolean, key: string, m: number[]): unknown[] | null;
        _lmPixiRemovedSpecial(Ly: unknown, cell: unknown, r: number, px: number, budget: { n: number; pixels: number }, glow: null, tint?: unknown): Map<string, { filter: string; hue: unknown }> | null;
    };
    const P: Record<string, unknown> & { frameN: number; removedReplay?: { uniforms: { uniforms: Record<string, Float32Array> } } } = { frameN: 1 };
    Object.assign(R, {
        _lmPixi: P,
        _lmMkClean() { return true; },
        _lmPixiRemovedRawRevision() { return undefined; },
        _lmPixiRemovedReserve(_Ly: unknown, img: unknown) { return { img }; },
        _lmPixiRemovedGlowReserve() { return null; }
    });
    const sepia = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131];
    const hue = R._lmPixiRemovedHue('hue-rotate(-0.25turn)');
    const rep = R._lmPixiRemovedMatrix(true, 'replay sepia(100%)', sepia);
    const u = P.removedReplay && P.removedReplay.uniforms.uniforms;
    const roles = !!hue && !!rep && hue !== rep && programs === 2 && !!u &&
        [u.uHueR, u.uHueG, u.uHueB].every((row, i) => [0, 1, 2].every((j) => Math.abs(row[j] - sepia[3 * i + j]) < 1e-6)) &&
        R._lmPixiRemovedMatrix(true, 'replay sepia(100%)', sepia) === rep && R._lmPixiRemovedMatrix(true, 'replay grayscale(100%)', sepia) === null &&
        R._lmPixiRemovedHue('hue-rotate(-0.25turn)') === hue && R._lmPixiRemovedMatrix(true, 'replay x', [1, 0, 0, 0, NaN, 0, 0, 0, 1]) === null;
    const icon = { width: 64, height: 64 }, glad = { width: 64, height: 64 };
    const cell = {
        drawSpecialSkin(st: { filter: string; save(): void; restore(): void }, r: number, visit: (n: string, img: unknown, w: number, h: number, f: string) => void) {
            st.save(); st.filter = 'hue-rotate(-0.25turn)'; visit('glad', glad, r, r, st.filter); st.restore();
            visit('hat', icon, r, r, st.filter);
        }
    };
    const tint = { css: 'sepia(100%)', m: sepia, filters: rep };
    const budget = { n: 0, pixels: 0 };
    const fx = R._lmPixiRemovedSpecial({}, cell, 50, 1, budget, null, tint);
    const plainBudget = { n: 0, pixels: 0 };
    const fxPlain = R._lmPixiRemovedSpecial({}, cell, 50, 1, plainBudget, null);
    check('O3: the replay picture filter is its own clamped matrix role beside an effect hue in the same frame (its matrix fixed for the frame); under the replay filter an effect picture gets the replay filter, Gladiator its own hue, both counted as filter passes',
        roles && !!fx && fx.get('hat')!.filter === 'sepia(100%)' && fx.get('hat')!.hue === rep && fx.get('glad')!.hue === hue &&
        budget.pixels === 2 * 52 * 52 && !!fxPlain && fxPlain.get('hat')!.filter === 'none' && fxPlain.get('hat')!.hue === null && plainBudget.pixels === 52 * 52,
        JSON.stringify({ roles, programs, budget, plainBudget }));
}

/* O1 (#74 PX-12D): a feature drawn on a PixiJS stand-in context whose ink would hit LP._miss is
 * drawn whole by Canvas2D (_lmPixiFeature): none of its stand-in ink stays in the layer, the whole
 * feature is painted once on a picture of the screen in its layer (_lmPxRasterIn) or on #canvas
 * (the bridge), with the state it started with; P.fxMiss still counts. Run on the real stand-in
 * installers, _lmPixiFeature / _lmPixiFeatureOut, _lmPxRasterIn and _lmPxAdd, one case per reason. */
{
    const vm = require('vm') as typeof import('vm');
    const renderDir = path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render');
    const read = (f: string): string => fs.readFileSync(path.join(renderDir, f), 'utf8').replace(/\r\n/g, '\n');
    const method = (s: string, name: string): string => {
        const a = s.indexOf('\n        ' + name + '(');
        const b = s.indexOf('\n        },\n', a);
        if (a < 0 || b < 0) throw new Error('method not found: ' + name);
        return s.slice(a + 9, b + 11);
    };
    const ov = sourcePaths.readSource('LMexpress/engine/core/render/render-2d-overlays.js'), rfr = read('render-frame.js'), pin = read('render-pixi-init.js'), wt = read('render-pixi-label-atlas.js');
    const fmt = (a: unknown[]): string => a.map((v) => typeof v === 'number' ? Math.round(v * 100) / 100 : Array.isArray(v) ? '[' + v.join(' ') + ']' : v && typeof v === 'object' ? 'obj' : String(v)).join(',');
    /* a 2D context that records its calls and property sets */
    const recCtx = (ops: string[], extra?: Record<string, unknown>): Record<string, unknown> => new Proxy(Object.assign({}, extra), {
        get(t: Record<string, unknown>, k) {
            if (typeof k !== 'string') return undefined;
            if (k in t) return t[k];
            if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') {
                return (...a: unknown[]) => { ops.push(k + '(' + fmt(a) + ')'); return { addColorStop(o: number, c: string) { ops.push('stop(' + o + ',' + c + ')'); } }; };
            }
            if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
            return (...a: unknown[]) => { ops.push(k + '(' + fmt(a) + ')'); };
        },
        set(t: Record<string, unknown>, k, v) {
            if (typeof k === 'string') { t[k] = v; ops.push(k + '=' + (v && typeof v === 'object' ? 'obj' : String(v))); }
            return true;
        }
    });
    interface FakeCanvas { width: number; height: number; ops: string[]; x: Record<string, unknown>; getContext(): Record<string, unknown> }
    const made: FakeCanvas[] = [];
    const doc = {
        createElement(): FakeCanvas {
            const ops: string[] = [], x = recCtx(ops);
            const cv: FakeCanvas = { width: 0, height: 0, ops, x, getContext() { return x; } };
            made.push(cv);
            return cv;
        }
    };
    const LMo: Record<string, unknown> = {};
    const ds: Record<string, unknown> = { sectorsFontWeight: 'bold', sectorsFontSize: 200, sectorsFontFamily: 'Ubuntu' };
    const sb = { window: { innerHeight: 600, _lmFontRev: 0 }, document: doc, LM: LMo, defaultSettings: ds, defaultmapsettings: {}, Map, Math, Number, JSON, String, Float64Array, Float32Array, Proxy, Date, Error, TypeError };
    const R = vm.runInNewContext('({' + ['_lmPixiRgba', '_lmPixiCtxClass', '_lmPixiInstallPath', '_lmPixiInstallDraw', '_lmPixiInstallAdapters', '_lmPixiFeature', '_lmPixiFeatureOut', 'drawSectors', 'drawLmPings']
        .map((n) => method(ov, n)).join('\n') + '\n' + method(rfr, '_lmPxRasterIn') + '\n' + method(pin, '_lmPxAdd') + '\n' + method(wt, '_lmLabelBase') + '})', sb) as Record<string, unknown> & {
        _lmPixiCtxClass(): new (r: unknown, k: number) => Record<string, unknown>;
        _lmPixiFeature(ctx: unknown, paint: (c: Record<string, unknown>) => void): boolean;
        drawSectors(...a: unknown[]): void;
        drawLmPings(c: unknown): void;
        _lmPxAdd(c: unknown, ch: unknown): unknown;
    };
    const P: Record<string, unknown> = { fxMiss: 0, zoomStill: true, specialMaxTextureSize: 4096, frameN: 1, ink: 0 };
    const mainOps: string[] = [];
    const main = recCtx(mainOps, { _lmPxInk: true, _lmPxInkOwner: P, getTransform: () => ({ a: 2, b: 0, c: 0, d: 2, e: 400, f: 300 }) });
    P.inkCtx = main;
    let spriteOk = true;
    Object.assign(R, {
        scale: 1, dpr: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600, _lmPixi: P, ctx: main, canvas: { width: 1600, height: 1200 },
        pi2: Math.PI * 2, _elMapScratch: { x: 0, y: 0 },
        deformWorldPoint(x: number, y: number, o: { x: number; y: number }) { o.x = x; o.y = y; return o; },
        _lmPxStride: { line: 8, gline: 8, ring: 9, disc: 7, sdisc: 13, tri: 6, bub: 9, ann: 14, danger: 11, bglow: 4 },
        _textCtx: { font: '', measureText(t: string) { return { width: t.length * 10 }; } },
        _lmPixiTextOff() { return [0, 0]; },
        _lmPixiTextBeginOnce() { return true; },
        _lmTextOk() { return true; },
        _lmTextCached(_k: string, _s: unknown, t: string, font: string) { const px = +/(\d+)px/.exec(font)![1]; return { w: t.length * 10 + 2, h: Math.ceil(px * 1.4), slot: { page: 0 } }; },
        _lmTextQuadAt() { R._lmTextBatchN = ((R._lmTextBatchN as number) || 0) + 1; return true; },
        _lmTextFlush() { const T = P.textTo as { into: { children: unknown[] } } | null; if (T && R._lmTextBatchN) R._lmPxAdd(T.into, { label: true }); R._lmTextBatchN = 0; },
        _lmGlMarkQuad() { R._lmTextBatchN = ((R._lmTextBatchN as number) || 0) + 1; return true; },
        _lmMkClean(img: { tainted?: boolean }) { return !img.tainted; },
        _lmPixiFxSprite(_L: unknown, img: unknown) { return spriteOk ? { sprite: true, img, x: 0, y: 0, width: 0, height: 0, alpha: 1 } : null; },
        _lmPixiFxBatch(_L: unknown, kind: string) { return { kind, data: new Float32Array(64), n: 0, mesh: { mesh: kind } }; },
        _lmPixiFxSubmit() { }
    });
    const Ctor = R._lmPixiCtxClass();
    type Box = { children: unknown[]; _lmPxReg: boolean; _lmPxN: number; addChild(ch: unknown): unknown; removeChildren(i: number): void };
    const box = (): Box => ({ children: [], _lmPxReg: true, _lmPxN: 0, addChild(ch: unknown) { this.children.push(ch); return ch; }, removeChildren(i: number) { this.children.length = i; } });
    const img = { width: 16, height: 16 }, tainted = { width: 16, height: 16, tainted: true };
    /* one frame: layer k's stand-in, the ink of before (a disc, its batch still open), then the feature */
    const frame = (k: number, paint: (c: Record<string, unknown>) => void, opts?: { ink?: number; before?: boolean; start?: (c: Record<string, unknown>) => void; keepFrame?: boolean; direct?: boolean }) => {
        const o = opts || {};
        if (!o.keepFrame) P.frameN = (P.frameN as number) + 1;
        P.ink = o.ink || 0;
        const B = box(), cx = new Ctor(R, k);
        cx.L = { c: B, tgt: { segs: [], n: 0, into: null }, spriteN: 0 };
        if (o.before !== false) { cx.fillStyle = '#0000ff'; (cx.beginPath as () => void)(); (cx.arc as (...a: number[]) => void)(-50, -50, 4, 0, Math.PI * 2); (cx.fill as () => void)(); }
        if (o.start) o.start(cx);
        const m0 = P.fxMiss as number, r0 = (P.fxRouted as number) || 0, b0 = (P.fxBridge as number) || 0, n0 = made.length, mo = mainOps.length;
        const opsAt = new Map(made.map((cv) => [cv, cv.ops.length] as [FakeCanvas, number]));
        /* (direct: the painter itself makes the feature) */
        let handled = true;
        if (o.direct) paint(cx);
        else handled = R._lmPixiFeature(cx, paint);
        (cx._close as () => void)();
        const kept = B.children.slice(0, B._lmPxN) as Array<Record<string, unknown>>;
        const last = kept[kept.length - 1], pic = last && last.sprite ? last.img as FakeCanvas : null;
        return {
            handled, miss: (P.fxMiss as number) - m0, routed: ((P.fxRouted as number) || 0) - r0, bridge: ((P.fxBridge as number) || 0) - b0,
            kept, made: made.slice(n0), pic, picOps: pic ? pic.ops.slice(opsAt.get(pic) || 0) : [], main: mainOps.slice(mo), ctx: R.ctx === main, cx
        };
    };
    type Run = ReturnType<typeof frame>;
    /* the feature: a red disc (drawn by the stand-in), then what misses */
    const disc = (c: Record<string, unknown>) => { c.fillStyle = '#ff0000'; (c.beginPath as () => void)(); (c.arc as (...a: number[]) => void)(10, 10, 5, 0, Math.PI * 2); (c.fill as () => void)(); };
    const call = (c: Record<string, unknown>, name: string, ...a: unknown[]) => (c[name] as (...x: unknown[]) => unknown)(...a);
    const circleClip = (c: Record<string, unknown>) => { call(c, 'beginPath'); call(c, 'arc', 0, 0, 30, 0, Math.PI * 2); call(c, 'clip'); };
    /* routed: the disc of before kept, then one picture of the screen (a new canvas) and nothing else;
     * that canvas got the whole feature (the red disc and the op of the miss) */
    const routed = (r: Run, op: string): boolean => {
        const pic = r.pic, ops = r.picOps;
        return r.handled && r.miss >= 1 && r.routed === 1 && r.bridge === 0 && r.ctx && r.kept.length === 2 && r.kept[0].mesh === 'disc' &&
            !!pic && pic.width === 1600 && pic.height === 1200 && ops.indexOf('clearRect(0,0,1600,1200)') >= 0 &&
            ops.indexOf('fillStyle=#ff0000') >= 0 && ops.some((s) => s.indexOf('arc(10,10,5') === 0) && ops.some((s) => s.indexOf(op) === 0) &&
            r.main.length === 0;
    };
    const info = (r: Run) => JSON.stringify({ h: r.handled, miss: r.miss, routed: r.routed, bridge: r.bridge, made: r.made.length, kept: r.kept.map((k) => k.mesh || (k.sprite ? 'sprite' : k.label ? 'label' : '?')), ops: r.picOps.slice(0, 40) });
    const cases: Array<[string, string, (c: Record<string, unknown>) => void]> = [
        ['rotated text', 'fillText(ab,0,0)', (c) => { disc(c); call(c, 'save'); call(c, 'translate', 100, 50); call(c, 'rotate', 0.5); c.font = '20px Ubuntu'; c.fillStyle = '#ffffff'; call(c, 'fillText', 'ab', 0, 0); call(c, 'restore'); }],
        ['clipped text', 'fillText(ab,5,5)', (c) => { disc(c); call(c, 'save'); circleClip(c); c.font = '20px Ubuntu'; call(c, 'fillText', 'ab', 5, 5); call(c, 'restore'); }],
        ['clipped fill', 'fillRect(-40,-40,80,80)', (c) => { disc(c); call(c, 'save'); circleClip(c); call(c, 'fillRect', -40, -40, 80, 80); call(c, 'restore'); }],
        ['clipped stroke', 'stroke()', (c) => { disc(c); call(c, 'save'); circleClip(c); c.strokeStyle = '#00ff00'; call(c, 'beginPath'); call(c, 'moveTo', -40, 0); call(c, 'lineTo', 40, 0); call(c, 'stroke'); call(c, 'restore'); }],
        ['clipped pattern', 'fillRect(-40,-40,80,80)', (c) => { disc(c); call(c, 'save'); circleClip(c); c.fillStyle = call(c, 'createPattern', img, 'repeat'); call(c, 'fillRect', -40, -40, 80, 80); call(c, 'restore'); }],
        ['a clip of another shape', 'clip()', (c) => { disc(c); call(c, 'save'); call(c, 'beginPath'); call(c, 'rect', 0, 0, 20, 20); call(c, 'clip'); call(c, 'fillRect', -40, -40, 80, 80); call(c, 'restore'); }],
        ['composite', 'globalCompositeOperation=lighter', (c) => { disc(c); c.globalCompositeOperation = 'lighter'; call(c, 'fillRect', 0, 0, 20, 20); c.globalCompositeOperation = 'source-over'; }],
        ['filter', 'filter=blur(2px)', (c) => { disc(c); c.filter = 'blur(2px)'; c.strokeStyle = '#00ff00'; call(c, 'strokeRect', 0, 0, 20, 20); c.filter = 'none'; }],
        ['9-argument drawImage', 'drawImage(obj,0,0,8,8,0,0,20,20)', (c) => { disc(c); call(c, 'drawImage', img, 0, 0, 8, 8, 0, 0, 20, 20); }],
        ['pattern repeat', "createPattern(obj,no-repeat)", (c) => { disc(c); c.fillStyle = call(c, 'createPattern', img, 'no-repeat'); call(c, 'fillRect', 0, 0, 40, 40); }],
        ['gradient (three stops)', 'stop(0.5,#00ff00)', (c) => { disc(c); const g = call(c, 'createLinearGradient', 0, 0, 0, 20) as { addColorStop(o: number, s: string): void }; g.addColorStop(0, '#ff0000'); g.addColorStop(0.5, '#00ff00'); g.addColorStop(1, '#0000ff'); c.fillStyle = g; call(c, 'beginPath'); call(c, 'arc', 0, 0, 10, 0, Math.PI * 2); call(c, 'fill'); }],
        ['radial gradient (inner radius)', 'createRadialGradient(0,0,4,0,0,10)', (c) => { disc(c); const g = call(c, 'createRadialGradient', 0, 0, 4, 0, 0, 10) as { addColorStop(o: number, s: string): void }; g.addColorStop(0, '#ff0000'); g.addColorStop(1, '#ff000000'); c.fillStyle = g; call(c, 'beginPath'); call(c, 'arc', 0, 0, 10, 0, Math.PI * 2); call(c, 'fill'); }],
        ['gradient stroke', 'stroke()', (c) => { disc(c); const g = call(c, 'createLinearGradient', 0, 0, 0, 20) as { addColorStop(o: number, s: string): void }; g.addColorStop(0, '#ff0000'); g.addColorStop(1, '#ff000000'); c.strokeStyle = g; call(c, 'beginPath'); call(c, 'moveTo', 0, 0); call(c, 'lineTo', 20, 0); call(c, 'stroke'); }]
    ];
    for (const [name, op, paint] of cases) {
        const r = frame(4, paint);
        check('O1: ' + name + ': the whole feature painted by Canvas2D in its layer (its disc too), none of its stand-in ink kept, the ink before it kept, counted', routed(r, op), info(r));
    }
    const clean = frame(4, (c) => { disc(c); c.font = '20px Ubuntu'; call(c, 'fillText', 'ab', 0, 0); });
    check('O1: a feature without a miss stays native: its disc and label kept, no picture, nothing counted',
        clean.handled && clean.miss === 0 && clean.routed === 0 && clean.made.length === 0 && clean.kept.length === 3 && clean.kept[1].mesh === 'disc' && clean.kept[2].label === true, info(clean));
    const taint = frame(4, (c) => { disc(c); call(c, 'drawImage', tainted, 0, 0, 20, 20); });
    check('O1: a picture WebGL may not read (no CORS): counted, the rest of the feature stays native, no Canvas2D picture (it would taint it)',
        taint.handled && taint.miss === 1 && taint.routed === 0 && taint.made.length === 0 && taint.kept.length === 2 && taint.kept[1].mesh === 'disc', info(taint));
    /* the state the feature started with: a circle clip in world units, then the transform and paint state */
    const st = frame(4, (c) => { call(c, 'rotate', 0.3); c.font = '20px Ubuntu'; call(c, 'fillText', 'ab', 0, 0); }, {
        start: (c) => { circleClip(c); call(c, 'scale', 2, 2); c.fillStyle = '#00ff00'; c.globalAlpha = 0.5; call(c, 'setLineDash', [4, 2]); }
    });
    const sOps = st.picOps;
    const iClip = sOps.indexOf('clip()'), iTr = sOps.indexOf('transform(2,0,0,2,0,0)'), iRot = sOps.indexOf('rotate(0.3)');
    check('O1: the Canvas2D painting starts with the stand-in\'s state: #canvas\'s transform, the clip circle, the transform, the paint state, the dash',
        sOps.indexOf('setTransform(obj)') >= 0 && sOps.some((s) => s.indexOf('arc(0,0,30') === 0) && iClip > 0 && iTr > iClip && iRot > iTr &&
        sOps.indexOf('fillStyle=#00ff00') > iTr && sOps.indexOf('globalAlpha=0.5') > iTr && sOps.indexOf('setLineDash([4 2])') > iTr, info(st));
    /* a feature within a feature is a part of it: one transaction, one picture */
    let inner = false;
    const nest = frame(4, (c) => { disc(c); inner = R._lmPixiFeature(c, () => { }) === false; call(c, 'rotate', 0.2); call(c, 'fillText', 'x', 0, 0); });
    check('O1: a feature inside a feature is drawn as a part of it (one picture)', inner && nest.routed === 1 && nest.kept.length === 2 && !!nest.pic, info(nest));
    /* under the cells with ink on #canvas already: on #canvas itself (the bridge), as Canvas2D orders it */
    const rot = cases[0][2];
    const br = frame(1, rot, { ink: 2 });
    check('O1: under the cells with ink on #canvas: the whole feature painted on #canvas (the bridge), none of its stand-in ink kept',
        br.routed === 1 && br.bridge === 1 && br.made.length === 0 && br.kept.length === 1 && br.kept[0].mesh === 'disc' &&
        br.main.indexOf('save()') === 0 && br.main.some((s) => s.indexOf('arc(10,10,5') === 0) && br.main.indexOf('rotate(0.5)') > 0 && br.main[br.main.length - 1] === 'restore()' && br.ctx, info(br) + JSON.stringify(br.main));
    const over = frame(4, rot, { ink: 2 });
    check('O1: over the cells with ink on #canvas: still a picture in the layer over the cells (it lies over the bridge)', routed(over, 'fillText(ab,0,0)'), info(over));
    /* at most 3 pictures of a layer in a frame: the 4th feature on #canvas */
    const four = [frame(4, rot), frame(4, rot, { keepFrame: true }), frame(4, rot, { keepFrame: true }), frame(4, rot, { keepFrame: true })];
    check('O1: 3 pictures of a layer in a frame, each a canvas of its own; the 4th feature on #canvas',
        four.slice(0, 3).every((r) => r.bridge === 0 && r.kept.length === 2 && !!r.pic) && four[3].bridge === 1 && four[3].routed === 1 && four[3].kept.length === 1 &&
        new Set(four.slice(0, 3).map((r) => r.pic)).size === 3, four.map(info).join(' | '));
    spriteOk = false;
    const noSp = frame(4, rot);
    spriteOk = true;
    check('O1: no texture for the picture: the feature on #canvas', noSp.bridge === 1 && noSp.kept.length === 1 && noSp.main.indexOf('rotate(0.5)') > 0, info(noSp));
    /* the real painters: the sector grid on a rotated stand-in (its labels rotated) whole on the picture */
    const sect = frame(1, (c) => R.drawSectors(c, true, 2, 2, 0, 0, 1000, 1000, '#ffffff', '#ff0000', 4, true), { before: false, direct: true, start: (c) => call(c, 'rotate', 0.1) });
    const so = sect.picOps;
    check('O1: drawSectors on a rotated stand-in: its lines and all 4 labels on the picture, nothing of it native',
        sect.routed === 1 && sect.kept.length === 1 && !!sect.pic && so.filter((s) => s.indexOf('fillText(') === 0).length === 4 &&
        so.filter((s) => s.indexOf('lineTo(') === 0).length === 6 && so.indexOf('stroke()') > 0, info(sect));
    const now = Date.now();
    LMo._lmPings = [{ x: 1, y: 0, time: now - 5000, label: 'old', color: '#ffffff' }, { x: 2, y: 0, time: now - 100, label: 'a', color: '#ffffff' }, { x: 3, y: 0, time: now - 200, label: 'b', color: '#ffffff' }];
    const pg = frame(4, (c) => R.drawLmPings(c), { before: false, direct: true, start: (c) => call(c, 'rotate', 0.1) });
    const po = pg.picOps;
    check('O1: drawLmPings: the expired ping taken out once, the live ones painted whole on the picture',
        pg.routed === 1 && (LMo._lmPings as unknown[]).length === 2 && po.filter((s) => s.indexOf('fillText(') === 0).length === 2 && po.indexOf('fillText(old,1,-10)') < 0, info(pg));
    /* O3 (#74 PX-15B): Expanding Land's jelly deformation translates the context around Cell.draw
     * (drawLegendWorldDeformedCanvasCell): the reserved removed pictures, the clip circle of a
     * video and a circle virus contour are placed through it, as drawImage and arc place theirs */
    {
        const B = box(), cx = new Ctor(R, 3) as Record<string, unknown>;
        cx.L = { c: B, tgt: { segs: [], n: 0, into: null }, spriteN: 0 };
        type Sp = { x: number; y: number; width: number; height: number; alpha: number; mask?: unknown };
        const sp = (): Sp => ({ x: 0, y: 0, width: 0, height: 0, alpha: 1 });
        const skinSp = sp(), hatSp = sp(), vidSp = sp(), circles: number[][] = [];
        const mask = { filters: null as unknown, clear() { return this; }, circle(x: number, y: number, r: number) { circles.push([x, y, r]); return this; }, fill() { return this; } };
        const cell = { id: 1 }, vcell = { id: 2 }, vid = { tagName: 'VIDEO', videoWidth: 32, videoHeight: 32 };
        cx._removedLooks = new Map<unknown, unknown>([
            [cell, { node: img, skinSprite: skinSp, video: vid, videoSprite: vidSp, videoMask: mask,
                special: new Map([['hat', { img, sp: hatSp, filter: 'none', hue: null, glow: null }]]) }],
            [vcell, { virus: true }]]);
        let annulus: number[] = [];
        cx._lmSolidAnnulus = (wx: number, wy: number, o: number, i: number) => { annulus = [wx, wy, o, i]; return true; };
        call(cx, 'translate', 30, -20);
        const pic = call(cx, '_lmRemovedPictureDraw', cell, img, 10, 10, 40, 40, 'skin') === true;
        const hat = call(cx, '_lmRemovedSpecialDraw', cell, 'hat', img, 5, 5, 10, 10) === true;
        const vd = call(cx, '_lmRemovedVideoDraw', cell, vid, 0, 0, 20, 1, 1) === true;
        cx.strokeStyle = '#2ca52c'; cx.lineWidth = 4;
        call(cx, 'beginPath'); call(cx, 'arc', 0, 0, 50, 0, Math.PI * 2);
        const vir = call(cx, '_lmRemovedVirusShape', vcell, true) === true;
        call(cx, 'rotate', 0.3);
        const turned = call(cx, '_lmRemovedPictureDraw', cell, img, 10, 10, 40, 40, 'skin') === false;
        const got = { skin: [skinSp.x, skinSp.y, skinSp.width], hat: [hatSp.x, hatSp.y, hatSp.width], vid: [vidSp.x, vidSp.y, vidSp.width], circles, annulus };
        check('O3: under a translated context (Expanding Land jelly deformation) the removed skin, effect picture, video and its clip circle and a circle virus contour are placed through the translation; a rotated context keeps the painter\'s route',
            pic && hat && vd && vir && turned && skinSp.x === 440 && skinSp.y === 290 && skinSp.width === 40 && hatSp.x === 435 && hatSp.y === 285 &&
            vidSp.x === 410 && vidSp.y === 260 && vidSp.width === 40 && circles.length === 1 && circles[0].join() === '430,280,20' &&
            annulus[0] === 30 && annulus[1] === -20 && annulus[2] === 52 && annulus[3] === 48, JSON.stringify(got));
    }
    /* O3: Cell.paint's replay colour filter on the stand-in (the removed pass prepared it,
     * _removedTint): solid ink in the colour the filter makes of it (straight RGB, clamped, as
     * Canvas2D: sepia of white is 255,255,239), pictures through the prepared filter; another
     * filter is refused before any ink, no filter leaves the colour as it is */
    {
        const B = box(), cx = new Ctor(R, 3) as Record<string, unknown>;
        const L: { c: Box; tgt: unknown; spriteN: number; removedFiltered?: unknown[] } = { c: B, tgt: { segs: [], n: 0, into: null }, spriteN: 0 };
        cx.L = L;
        type Sp = { x: number; y: number; width: number; height: number; alpha: number; filters?: unknown };
        const skinSp: Sp = { x: 0, y: 0, width: 0, height: 0, alpha: 1 }, bodySp: Sp = { x: 0, y: 0, width: 0, height: 0, alpha: 1 };
        const F = [{ filter: 'replay' }], cell = { id: 3 }, big = { id: 4 };
        const sepia = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131];
        cx._removedLooks = new Map<unknown, unknown>([[cell, { node: img, skinSprite: skinSp }], [big, { bodySprite: bodySp }]]);
        cx._removedTint = { css: 'sepia(100%)', m: sepia, filters: F };
        const discs: number[][] = [];
        let ann: number[] = [];
        cx._disc = (_x: number, _y: number, _r: number, c: number[], a: number) => { discs.push([c[0], c[1], c[2], c[3], a]); };
        cx._lmSolidAnnulus = (_x: number, _y: number, _o: number, _i: number, c: number[], a: number) => { ann = [c[0], c[1], c[2], c[3], a]; return true; };
        const near = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
        const tinted = (r: number, g: number, b: number) => [0, 1, 2].map((i) => Math.min(1, Math.max(0, sepia[3 * i] * r + sepia[3 * i + 1] * g + sepia[3 * i + 2] * b)));
        cx.filter = 'sepia(100%)'; cx.globalAlpha = 0.5;
        const b1 = call(cx, '_lmRemovedBody', 0, 0, 10, '#ffffff', false) === true;
        const b2 = call(cx, '_lmRemovedBody', 0, 0, 10, '#ff3030', false) === true;
        const ct = call(cx, '_lmRemovedContour', 0, 0, 10, 4, '#2040ff') === true;
        const pd = call(cx, '_lmRemovedPictureDraw', cell, img, 0, 0, 20, 20, 'skin') === true;
        const bd = call(cx, '_lmRemovedBody', 0, 0, 200, '#ff3030', false, big) === true;
        const white = discs[0] && near(discs[0], [1, 1, 0.937, 1, 0.5]);
        const red = discs[1] && near(discs[1], tinted(1, 48 / 255, 48 / 255).concat([1, 0.5]));
        const blue = near(ann, tinted(32 / 255, 64 / 255, 1).concat([1, 0.5]));
        const pics = skinSp.filters === F && bodySp.filters === F && !!L.removedFiltered && L.removedFiltered.indexOf(skinSp) >= 0 && L.removedFiltered.indexOf(bodySp) >= 0 && discs.length === 2;
        const n0 = discs.length, s0 = { x: skinSp.x };
        cx.filter = 'blur(2px)';
        const other = call(cx, '_lmRemovedBody', 0, 0, 10, '#ffffff', false) === false && call(cx, '_lmRemovedPictureDraw', cell, img, 5, 5, 20, 20, 'skin') === false &&
            call(cx, '_lmRemovedContour', 0, 0, 10, 4, '#2040ff') === false && discs.length === n0 && skinSp.x === s0.x;
        cx.filter = 'none';
        const plain = call(cx, '_lmRemovedBody', 0, 0, 10, '#ff3030', false) === true && near(discs[discs.length - 1], [1, 48 / 255, 48 / 255, 1, 0.5]);
        call(cx, '_lmRemovedDone');
        const done = cx._removedTint === null;
        check('O3: under the replay colour filter the removed bodies and contours take the colour the filter makes of theirs (clamped, alpha kept), skins and enlarged bodies go through the prepared picture filter; another filter is refused before any ink; none leaves colours as they are',
            b1 && b2 && ct && pd && bd && white && red && blue && pics && other && plain && done, JSON.stringify({ b1, b2, ct, pd, bd, white, red, blue, pics, other, plain, done, discs, ann }));
    }
}

console.log(failed ? failed + ' overlay check(s) FAILED' : 'overlayfx ok');
process.exit(failed ? 1 : 0);
