/* Label raster size, per-frame label work and frame state of the real renderer (window.drawRender
 * cut out of ogario/ogario.v4.js, as glbatch.js does), with a recording stand-in context. The
 * shared label code PixiJS draws with (labels made for the PixiJS label meshes, on its context):
 *   - nick textures are drawn at the canvas pixel ratio (sharp on phones / High DPI);
 *   - the label pass allocates (almost) nothing per frame when every label is cached, and a
 *     changed nick, font or colour still gets its own texture key;
 *   - new labels of the text pass are staged and go to the GPU together (_lmTextStageFlush);
 *   - the frame's local hour matches Date.getHours() without a Date every frame;
 *   - the program cache of the raw context PixiJS lends to the skin and label uploads (_lmGlProgram).
 * node developers/tests/gltextstate.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import inspector = require('inspector');
const { readSource: _lmReadSource } = sourcePaths;
const glbatch = require('./glbatch.js') as {
    rendererFactory(src: string): { factory: string; defaults: string };
};

const src = _lmReadSource('ogario/ogario.v4.js');
const F = glbatch.rendererFactory(src);
let failed = 0;
function check(ok: boolean, what: string): void { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed++; }

interface RendererEnv {
    window: Record<string, unknown>;
    LM: Record<string, unknown>;
    application: Record<string, unknown>;
    defaultSettings: Record<string, unknown>;
    defaultmapsettings: Record<string, unknown>;
    ogarcopythelb?: { color: string };
    ogario?: { viewScale: number };
}
interface TextEntry { w: number; h: number; tex?: unknown; slot?: { x: number; y: number } }
interface RendererInst {
    gl: unknown;
    _lmPixi?: Record<string, unknown>;
    canvasWidth: number; canvasHeight: number; scale: number; camX: number; camY: number; dpr: number;
    glTextAtlasBanks?: number;
    glTextCache: Map<string, TextEntry>; glTextCacheMaxSize: number; _lmTextBytes: number;
    _textCanvas: unknown; _textCtx: unknown; _lmTextFrame: number;
    _lmTextBatchOn: boolean;
    _lmTextAtlas: { gl?: unknown; banks?: unknown[]; code?: number[]; layers?: number; w?: number; h?: number; stage: { n: number; list: unknown[] } };
    getOrCreateTextTexture(text: string, font: string, fg?: string, bg?: string, lw?: number): TextEntry | null;
    _lmMassTexture(cell: unknown, text: string, font: string, fg?: string, bg?: string, lw?: number): TextEntry | null;
    _lmTextCached(key: string, img?: unknown): TextEntry | null;
    _lmRasterImage(): number[];
    _lmTextRelease(e: TextEntry | null): void;
    _lmTextFlush(): void;
    _lmTextAtlasSlot(): unknown;
    _lmTextFrameBegin(): void;
    drawWebGLTextQuad(): void;
    drawWebGLCellText(cell: unknown): void;
    _lmFrameHours(t: number): number;
    _lmGlStReset(gl: unknown): void;
    _lmGlProgram(gl: unknown, prog: unknown): void;
}
function make(win?: Record<string, unknown> | null, LM?: Record<string, unknown>) {
    const defs = new Function('return ' + F.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
    const lmObj = LM || { cells: [] };
    const app = { getCustomSkin: () => null, setAutoHideCellInfo: () => false };
    const env: RendererEnv = { window: Object.assign({ legendmod: lmObj }, win || {}), LM: lmObj, application: app, defaultSettings: defs.defaultSettings, defaultmapsettings: defs.defaultmapsettings };
    const fn = new Function('env', F.factory.replace(/^function \(env\) \{/, '').replace(/\}$/, '')) as (e: RendererEnv) => RendererInst;
    const R = fn(env);
    return { R, env };
}
const GL = { SRC_ALPHA: 0x302, ONE_MINUS_SRC_ALPHA: 0x303, ONE: 1, BLEND: 0xbe2, DEPTH_TEST: 0xb71, LEQUAL: 0x203, ARRAY_BUFFER: 0x8892, TRIANGLE_STRIP: 5, COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x100, TEXTURE_2D_ARRAY: 0x8c1a };
type GLCall = [string, unknown[]];
function recGL(log: GLCall[], extra?: Record<string, unknown>): Record<string, unknown> {
    return new Proxy(Object.assign({}, GL, extra || {}), {
        get(t: Record<string, unknown>, k: string) { if (k in t) return t[k]; return (...a: unknown[]) => { log.push([k, a]); return k === 'createTexture' ? { tex: log.length } : k === 'createFramebuffer' ? { fb: log.length } : undefined; }; }
    });
}
/* labels as PixiJS makes them: no custom WebGL context, the PixiJS label meshes ready (_lmTextOk) on its context */
function pixiLabels(R: RendererInst, gl?: unknown): void {
    R.gl = null;
    R._lmPixi = { text: true, lost: false, gl: gl || {}, frameN: 1, renderer: { texture: { getGlSource: (x: { glt?: { texture: unknown } }) => x.glt || (x.glt = { texture: { pixi: true } }) } } };
}

// -- 2. nick textures at the canvas pixel ratio
{
    const fonts: Record<number, string> = {};
    for (const dpr of [1, 2]) {
        const { R } = make({ LM_DPR: dpr });
        pixiLabels(R); R.scale = 1; R.dpr = dpr; R.canvasWidth = 800; R.canvasHeight = 600;
        R.getOrCreateTextTexture = (_text, font) => { fonts[dpr] = font; return null; };
        R._lmMassTexture = () => null;
        R.drawWebGLCellText({ id: 1, x: 0, y: 0, size: 100, targetNick: 'Legend', _webglRendered: true, isVirus: false, color: '#ff0000' });
    }
    const px = (f: string) => Number((/(\d+)px/.exec(f || '') || [])[1]);
    check(px(fonts[2]) >= 1.8 * px(fonts[1]), 'nick texture: drawn at about twice the pixels with pixel ratio 2 (' + fonts[1] + ' / ' + fonts[2] + ')');
}

// -- 3. label pass: no per-frame strings while every label is cached; changes still get new keys
const memoOk = (() => {
    const { R, env } = make({ LM_DPR: 1 });
    env.defaultmapsettings.showMass = true;
    pixiLabels(R); R.scale = 1; R.canvasWidth = 800; R.canvasHeight = 600;
    const keys: string[] = [], massFonts: string[] = [];
    R._lmTextCached = (key) => { keys.push(key); return { w: 10, h: 10 }; };
    R._lmMassTexture = (_cell, _text, font) => { massFonts.push(font); return { w: 10, h: 10 }; };
    R.drawWebGLTextQuad = () => {};
    const cell = { id: 1, x: 0, y: 0, size: 100, targetNick: 'Legend', _webglRendered: true, isVirus: false, color: '#ff0000' };
    R.drawWebGLCellText(cell);
    R.drawWebGLCellText(cell);
    cell.targetNick = 'Other';
    R.drawWebGLCellText(cell);
    env.defaultSettings.namesColor = '#123456';
    R.drawWebGLCellText(cell);
    env.defaultSettings.namesFontFamily = 'Arial';
    env.defaultSettings.massFontWeight = '400';
    R.drawWebGLCellText(cell);
    const k = keys.map((s) => s.split('|'));
    check(keys.length === 5 && keys[0] === keys[1], 'label keys: the same key while nothing changed');
    check(k[2][0] === 'Other' && k[3][2] === '#123456' && /px Arial\b/.test(k[4][1]), 'label keys: a new nick, colour or font family gives a new key (' + keys.slice(2).join(' ; ') + ')');
    check(/^400 100px /.test(massFonts[4]) && massFonts[0] === massFonts[3], 'mass font: follows the weight setting (' + massFonts[3] + ' -> ' + massFonts[4] + ')');
    return { R, env };
})();
// -- 3c. the GPU nick and mass fonts are the Canvas2D label's (irenderfromagario) for the same settings:
//        the family with the same fallbacks, so a webfont still loading or a glyph it lacks (emoji,
//        CJK) falls back to the same font in both renderers
function labelFontsCheck(): void {
    const cut = (at: number): string => {
        if (at < 0) return '';
        for (let k = src.indexOf('{', at), d = 0; k < src.length; k++) {
            if (src[k] === '{') d++;
            else if (src[k] === '}' && !--d) return src.slice(at, k + 1);
        }
        return '';
    };
    const Txt = new Function('document', 'window', cut(src.indexOf('function irenderfromagario()')) + '\n' +
        cut(src.indexOf('\nfunction lmLabelFamily(') + 1 || -1) + '\nreturn irenderfromagario;')({}, {}) as new () => {
        font: string;
        setDrawing(c: string, f: string, w: string | number, s: boolean, b: number, sc: string): void;
        setFontSize(px: number): void;
    };
    const c2dFont = (family: string, weight: number, px: number): string => {
        const t = new Txt();
        t.setDrawing('#ffffff', family, weight, false, 0, '#000000');
        t.setFontSize(px + 1);
        t.setFontSize(px);
        return t.font;
    };
    const cases: Array<[string, string]> = [['Ubuntu', 'Ubuntu'], ['Arial', 'Roboto'], ['Comic Sans MS', ''], ['Verdana, sans-serif', 'Ubuntu']];
    const bad: string[] = [];
    for (const [names, mass] of cases) {
        const { R, env } = make({ LM_DPR: 1 });
        Object.assign(env.defaultSettings, { namesFontFamily: names, massFontFamily: mass, namesFontWeight: 700, massFontWeight: 500 });
        env.defaultmapsettings.showMass = true;
        pixiLabels(R); R.scale = 1; R.canvasWidth = 800; R.canvasHeight = 600;
        let nick = '', massF = '';
        /* (a label without a texture is a missed frame with PixiJS: the mass after it is not drawn) */
        R.getOrCreateTextTexture = (_text, font) => { nick = font; return { w: 10, h: 10 }; };
        R._lmMassTexture = (_cell, _text, font) => { massF = font; return { w: 10, h: 10 }; };
        R.drawWebGLTextQuad = () => {};
        R.drawWebGLCellText({ id: 1, x: 0, y: 0, size: 100, mass: 100, targetNick: 'Legend \u{1F600}', _webglRendered: true, isVirus: false, color: '#ff0000' });
        const px = (f: string) => Number((/(\d+)px/.exec(f || '') || [])[1]);
        const n2 = c2dFont(names, 700, px(nick)), m2 = c2dFont(mass, 500, px(massF));
        if (nick !== n2) bad.push('nick GPU "' + nick + '" / Canvas2D "' + n2 + '"');
        if (massF !== m2) bad.push('mass GPU "' + massF + '" / Canvas2D "' + m2 + '"');
    }
    check(bad.length === 0, 'label fonts: the GPU nick and mass font strings equal the Canvas2D ones (fallbacks included) for ' + cases.length + ' family settings' + (bad.length ? ': ' + bad.join(' ; ') : ''));
    /* PX-70: the font revision (runtime-globals.js): one loadingdone listener for the page, also
     * when the classic script loads again; loadingerror is not counted; no FontFaceSet: none */
    const watchAt = src.indexOf('window._lmFontWatch === fs'), iifeAt = src.lastIndexOf('(function () {', watchAt), iifeEnd = src.indexOf('})();', watchAt) + 5;
    const watch = new Function('document', 'window', src.slice(iifeAt, iifeEnd));
    const heard: Record<string, Array<() => void>> = {};
    const fontSet = { addEventListener: (type: string, f: () => void) => { (heard[type] = heard[type] || []).push(f); } };
    const fwin: { _lmFontRev?: number; _lmFontWatch?: unknown } = {};
    watch({ fonts: fontSet }, fwin);
    watch({ fonts: fontSet }, fwin);
    const before = fwin._lmFontRev;
    (heard.loadingdone || []).forEach((f) => f());
    (heard.loadingdone || []).forEach((f) => f());
    const noFonts: { _lmFontRev?: number; _lmFontWatch?: unknown } = {};
    watch({}, noFonts);
    check(watchAt > 0 && iifeAt > 0 && (heard.loadingdone || []).length === 1 && !heard.loadingerror && before === undefined && fwin._lmFontRev === 2 && fwin._lmFontWatch === fontSet &&
        noFonts._lmFontWatch === undefined && noFonts._lmFontRev === undefined,
        'font revision: one loadingdone listener when runtime-globals loads twice, one more per completion (loadingerror not counted), none without FontFaceSet');
}

/* Heap sampling of the label pass, synchronous (the in-thread inspector session answers inside
 * post), so the allocations of the other parts cannot fall into it (with an await after
 * startSampling, parts 3b, 4 and 5 ran sampled: their label pass added ~1.2 KB per frame).
 * In windows of 100 frames, the lowest reading counts: frames that run before TurboFan installs
 * drawWebGLCellText (compiled on a background thread, so later under load) allocate ~89 KB each
 * unoptimised, which made 1 run in 10-15 read 3.6-8 KB, while an allocation of the code itself is
 * in every window. Windows go on while the reading is over the limit, for up to 3 s. */
{
    const { R } = memoOk;
    const hit = { w: 10, h: 10 };
    R._lmTextCached = () => hit; R._lmMassTexture = () => hit;
    const cells: Array<Record<string, unknown>> = [];
    for (let i = 0; i < 200; i++) cells.push({ id: i + 1, x: i * 50, y: 0, size: 60 + i, mass: 100 + i, targetNick: 'Player' + i, _webglRendered: true, isVirus: false, color: '#ff0000' });
    const frame = () => { for (const c of cells) R.drawWebGLCellText(c); };
    for (let i = 0; i < 300; i++) frame();
    const s = new inspector.Session(); s.connect();
    const post = (m: string, p?: Record<string, unknown>): Record<string, unknown> => {
        let out: { e: Error | null; r: Record<string, unknown> } | null = null;
        s.post(m, p || {}, (e, r) => { out = { e, r: r as Record<string, unknown> }; });
        if (!out) throw new Error('inspector: no synchronous answer to ' + m);
        const res = out as { e: Error | null; r: Record<string, unknown> };
        if (res.e) throw res.e;
        return res.r;
    };
    const fns = ['drawWebGLCellText', 'getOrCreateTextTexture', '_lmNickFont'];
    const N = 100, LIMIT = 2000, end = Date.now() + 3000, readings: number[] = [];
    let per = Infinity;
    interface SampleNode { callFrame: { functionName: string }; selfSize: number; children: SampleNode[] }
    do {
        post('HeapProfiler.startSampling', { samplingInterval: 256, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
        for (let i = 0; i < N; i++) frame();
        const { profile } = post('HeapProfiler.stopSampling') as { profile: { head: SampleNode } };
        let total = 0;
        (function walk(n: SampleNode): void { if (fns.indexOf(n.callFrame.functionName) >= 0) total += n.selfSize; n.children.forEach(walk); })(profile.head);
        readings.push(Math.round(total / N));
        per = Math.min(per, readings[readings.length - 1]);
    } while (per >= LIMIT && Date.now() < end);
    s.disconnect();
    /* the working copy before measured ~22 KB per frame here (key and font strings per cell) */
    check(per < LIMIT, 'label pass: ' + per + ' bytes allocated per frame for 200 cached labels (was ~22 KB; ' +
        readings.length + ' window(s) of ' + N + ' frames' + (readings.length > 1 ? ': ' + readings.slice(0, 8).join(', ') + (readings.length > 8 ? ', ...' : '') : '') + ')');
}

// -- 3b. local hour of the frame without a Date per frame
{
    const { R } = make();
    let bad = 0, dates = 0;
    const RealDate = Date;
    const t0 = new RealDate(2026, 10, 28, 9, 58, 30).getTime();
    const gRec = globalThis as Record<string, unknown>;
    gRec['Date'] = function (t: number) { dates++; return new RealDate(t); };
    try {
        for (let t = t0; t < t0 + 3 * 3600000; t += 997) if (R._lmFrameHours(t) !== new RealDate(t).getHours()) bad++;
        const back = t0 - 7200000; /* the clock set back two hours */
        if (R._lmFrameHours(back) !== new RealDate(back).getHours()) bad++;
    } finally { gRec['Date'] = RealDate; }
    check(bad === 0 && dates <= 6, 'frame hour: matches getHours() over 3 hours and after the clock went back, with ' + dates + ' Dates for ~10800 frames');
}

// -- 6. staged labels: new labels of the text pass are drawn on one staging canvas and go to the GPU
//    together (one canvas upload, one GPU copy per label, in their order); outside the pass each
//    one is uploaded at once as before; a label put into the atlas directly, or one left without a
//    slot, uploads the stage first; a label whose slot was given back is not copied. The atlas and
//    the labels' own textures on PixiJS's context (the shared code PixiJS draws with)
function stagedLabelsCheck(): void {
    const name = 'staged labels: ';
    const log: GLCall[] = [];
    const ctx2d = (tag: string) => {
        const c: { calls: GLCall[]; font: string; tag: string; measureText(t: string): { width: number }; [k: string]: unknown } = {
            calls: [], font: '', tag,
            measureText: (t) => ({ width: t.length * 15 })
        };
        for (const k of ['save', 'restore', 'setTransform', 'beginPath', 'rect', 'clip', 'clearRect', 'scale', 'strokeText', 'fillText', 'drawImage']) c[k] = (...a: unknown[]) => c.calls.push([k, a]);
        return c;
    };
    const canvases: Array<{ width: number; height: number; tag: string; ctx: ReturnType<typeof ctx2d>; getContext(): ReturnType<typeof ctx2d> }> = [];
    const gRec = globalThis as Record<string, unknown>;
    const prevDoc = gRec['document'];
    gRec['document'] = { createElement: () => { const cCtx = ctx2d('stage'); const cv = { width: 0, height: 0, tag: 'stage', ctx: cCtx, getContext: () => cCtx }; canvases.push(cv); return cv; } };
    try {
        /* PixiJS: its texture sources (stand-ins) */
        const PIXI = { TextureSource: class { constructor(o: Record<string, unknown>) { Object.assign(this, o); } destroy() { } } };
        const { R } = make({ LM_DPR: 1, PIXI });
        const gl = recGL(log, { TEXTURE_2D: 0xde1, READ_FRAMEBUFFER: 0x8ca8, MAX_ARRAY_TEXTURE_LAYERS: 0x88ff }) as Record<string, number>;
        const tc = { width: 0, height: 0, tag: 'text' };
        pixiLabels(R, gl);
        Object.assign(R, { glTextAtlasBanks: 1, glTextCache: new Map(), glTextCacheMaxSize: 500, _lmTextBytes: 0, _textCanvas: tc, _textCtx: ctx2d('text'), _lmTextFrame: 5 });
        const F = '700 30px Ubuntu';
        const srcTag = (c: unknown) => (c as { tag?: string } | null | undefined)?.tag;
        const uploads = () => log.filter(([k, a]) => (k === 'texImage2D' || k === 'texSubImage2D') && !!srcTag(a[a.length - 1]));
        const copies = () => log.filter(([k]) => k === 'copyTexSubImage3D');
        R._lmTextBatchOn = true;
        const nicks = [0, 1, 2, 3, 4].map((i) => R.getOrCreateTextTexture('Player' + i, F, '#fff', '#000', 3));
        const mass = [{}, {}, {}].map((c, i) => R._lmMassTexture(c, String(1000 + i * 111), F, '#fff', '#000', 3));
        const all = nicks.concat(mass);
        check(all.every((e) => !!(e && e.slot)) && !uploads().length && !copies().length && tc.width === 0,
            name + '8 new labels in the text pass are drawn on the stage, nothing uploaded yet, _textCanvas not resized');
        R._lmTextFlush();
        const up = uploads(), cp = copies(), st = R._lmTextAtlas.stage;
        check(up.length === 1 && up[0][0] === 'texSubImage2D' && srcTag(up[0][1][8]) === 'stage' && cp.length === 8,
            name + 'then 1 upload of the stage (a sub-rectangle) and 8 GPU copies into the slots (' + up.length + ' upload(s), ' + cp.length + ' copies)');
        check(log.filter(([k, a]) => k === 'bindTexture' && a[0] === gl.TEXTURE_2D_ARRAY).length <= 2,
            name + 'eight same-bank copies reuse one binding (including initial bank allocation, at most two)');
        /* where each label was drawn on the stage: its whole-pixel move (setTransform) */
        const places = canvases[0].ctx.calls.filter(([k, a]) => k === 'setTransform' && a[0] === 1 && a[3] === 1).map(([, a]) => String(a[4]) + ',' + String(a[5]));
        const inOrder = cp.every(([, a], i) => a[2] === all[i]!.slot!.x && a[3] === all[i]!.slot!.y && String(a[5]) + ',' + String(a[6]) === places[i] && a[7] === all[i]!.w && a[8] === all[i]!.h);
        check(inOrder && places.length === 8 && new Set(places).size === 8 && (up[0][1][4] as number) >= Math.max(...cp.map(([, a]) => (a[5] as number) + (a[7] as number))) && (up[0][1][5] as number) >= Math.max(...cp.map(([, a]) => (a[6] as number) + (a[8] as number))),
            name + 'each one copied from its own place on the stage into its slot, in drawing order; the upload covers them all');
        check(st.n === 0 && st.list.length === 0 && !log.some(([k]) => k === 'texSubImage3D'), name + 'the stage is empty after the flush; no texSubImage3D');
        /* outside the pass: one upload per label, from _textCanvas */
        log.length = 0;
        R._lmTextBatchOn = false;
        R.getOrCreateTextTexture('Out1', F, '#fff', '#000', 3);
        R.getOrCreateTextTexture('Out2', F, '#fff', '#000', 3);
        check(uploads().length === 2 && uploads().every(([, a]) => srcTag(a[a.length - 1]) === 'text') && copies().length === 2, name + 'outside the text pass each label is uploaded at once (2 labels: 2 uploads)');
        /* a label put into the atlas directly (a mark image) uploads the staged ones first */
        log.length = 0;
        R._lmTextBatchOn = true;
        const s1 = R.getOrCreateTextTexture('Order1', F, '#fff', '#000', 3);
        R._lmRasterImage = () => { tc.width = 20; tc.height = 20; return [20, 20]; };
        R._lmTextCached('img|1', { width: 20, height: 20 });
        const seq = log.filter(([k]) => k === 'texSubImage2D' || k === 'texImage2D' || k === 'copyTexSubImage3D').map(([k, a]) => k + ':' + (srcTag(a[a.length - 1]) || String(a[2])));
        check(seq.join() === 'texSubImage2D:stage,copyTexSubImage3D:' + s1!.slot!.x + ',texImage2D:text,copyTexSubImage3D:' + R.glTextCache.get('img|1')!.slot!.x,
            name + 'a label put into the atlas directly uploads the staged ones first (' + seq.join(' ') + ')');
        /* a staged label whose slot was given back before the flush is not copied */
        log.length = 0;
        const gone = R.getOrCreateTextTexture('Gone', F, '#fff', '#000', 3);
        R.getOrCreateTextTexture('Kept', F, '#fff', '#000', 3);
        R._lmTextRelease(gone);
        R._lmTextFlush();
        check(uploads().length === 1 && copies().length === 1, name + 'a label released before the flush is not copied (1 of 2)');
        /* no slot for it (atlas full): the stage goes up and the label's own texture is copied from it */
        log.length = 0;
        const slotFn = R._lmTextAtlasSlot;
        R._lmTextAtlasSlot = () => null;
        const own = R.getOrCreateTextTexture('NoRoom', F, '#fff', '#000', 3);
        R._lmTextAtlasSlot = slotFn;
        /* copyTexSubImage2D into its own PixiJS source (width, height at 6, 7) */
        const cti = log.find(([k]) => k === 'copyTexSubImage2D');
        check(!!(own && own.tex && !own.slot && uploads().length === 1 && srcTag(uploads()[0][1][8]) === 'stage' && cti && cti[1][6] === own.w && cti[1][7] === own.h),
            name + 'a label without a slot gets its own texture, copied on the GPU from the uploaded stage');
        R._lmTextBatchOn = false;
    } finally {
        gRec['document'] = prevDoc;
    }
}
stagedLabelsCheck();

// -- 7. the program cache of the raw context PixiJS lends to the skin and label uploads (_lmGlProgram,
//    _lmGlStReset): a program the context already uses is not set again; a reset or another
//    context (a restored or new one) sets it again
{
    const { R } = make();
    const log: GLCall[] = [], other: GLCall[] = [];
    const gl = recGL(log), gl2 = recGL(other);
    const a = {}, b = {};
    const uses = (ls: GLCall[]) => ls.filter((e) => e[0] === 'useProgram').length;
    for (let i = 0; i < 101; i++) R._lmGlProgram(gl, a);
    check(uses(log) === 1, 'program cache: 101 uses of one program set it once (' + uses(log) + ')');
    R._lmGlProgram(gl, b); R._lmGlProgram(gl, a);
    check(uses(log) === 3, 'program cache: another program is set, and the first one again after it');
    R._lmGlStReset(gl); R._lmGlProgram(gl, a);
    check(uses(log) === 4, 'program cache: after a reset (a raw upload, a restored context) the program is set again');
    R._lmGlProgram(gl2, a);
    check(uses(other) === 1, 'program cache: another context does not take the state of the first');
}

// -- 3d. the Canvas2D label raster (irenderfromagario.drawTxt) is published only once it is complete:
//        a measure, stroke or fill that throws leaves it dirty and is tried again; a device pixel
//        ratio change, a new custom value (merge timer, chat line), its baseline mode or a font
//        revision (window._lmFontRev, #74 PX-70) repaints it
function labelRasterCheck(): void {
    const cut = (at: number): string => {
        if (at < 0) return '';
        for (let k = src.indexOf('{', at), d = 0; k < src.length; k++) {
            if (src[k] === '{') d++;
            else if (src[k] === '}' && !--d) return src.slice(at, k + 1);
        }
        return '';
    };
    const win: { LM_DPR: number; _lmFontRev?: number } = { LM_DPR: 1 };
    const fills: Array<[string, number]> = [];
    let fault = '', measured = 0, glyph = 6;
    const ctx = {
        font: '', globalAlpha: 1, lineWidth: 0, strokeStyle: '', fillStyle: '',
        scale() { },
        measureText(t: unknown) { measured++; if (fault === 'measure') throw Error('injected measure'); return { width: String(t).length * glyph }; },
        strokeText() { if (fault === 'stroke') throw Error('injected stroke'); },
        fillText(t: unknown, _x: number, y: number) { if (fault === 'fill') throw Error('injected fill'); fills.push([String(t), y]); }
    };
    const cv: { width: number; height: number; _lmDrawn?: number; getContext(): typeof ctx } = { width: 300, height: 150, getContext: () => ctx };
    interface Label { redraw: boolean; remeasure: boolean; stroke: boolean; setTxt(t: string | number): void; drawTxt(c?: string | number): typeof cv }
    const Txt = new Function('document', 'window', cut(src.indexOf('function irenderfromagario()')) + '\n' +
        cut(src.indexOf('\nfunction lmLabelFamily(') + 1 || -1) + '\nreturn irenderfromagario;')({ createElement: () => cv }, win) as new () => Label;
    const last = (): [string, number] => fills[fills.length - 1] || ['', 0];
    const label = new Txt();
    label.stroke = true;
    label.drawTxt();
    check(fills.length === 0 && cv._lmDrawn === undefined, 'label raster: an initially empty label is not painted');
    label.setTxt('abc');
    label.drawTxt();
    const v1 = cv._lmDrawn, w1 = cv.width, h1 = cv.height;
    label.drawTxt();
    check(fills.length === 1 && cv._lmDrawn === v1 && v1 === 1, 'label raster: an unchanged label is not painted again (cache hit)');
    win.LM_DPR = 2;
    label.drawTxt();
    check(cv.width === w1 * 2 && cv.height === h1 * 2 && measured === 1 && cv._lmDrawn === 2 && !label.redraw, 'label raster: a device pixel ratio change alone repaints it at that ratio (no new measure)');
    win.LM_DPR = 1;
    label.drawTxt();
    const bad: string[] = [];
    for (const what of ['measure', 'stroke', 'fill']) {
        label.setTxt('n' + what);
        const before = cv._lmDrawn || 0;
        fault = what;
        let threw = false;
        try { label.drawTxt(); } catch (e) { threw = (e as Error).message === 'injected ' + what; }
        const notPublished = threw && label.redraw && cv._lmDrawn === before;
        fault = '';
        label.drawTxt();
        const retried = !label.redraw && cv._lmDrawn === before + 1 && last()[0] === 'n' + what;
        if (!(notPublished && retried)) bad.push(what + (notPublished ? '' : ' published') + (retried ? '' : ' not retried'));
    }
    check(bad.length === 0, 'label raster: a measure, stroke or fill that throws is not published and is painted on the next call' + (bad.length ? ' (' + bad.join(', ') + ')' : ''));
    /* custom text (merge timer / chat line): its value and its baseline are part of the raster */
    const merge = new Txt();
    merge.drawTxt(9);
    const vm9 = cv._lmDrawn || 0, wm9 = cv.width, y9 = last()[1];
    check(last()[0] === '9' && !merge.redraw, 'label raster: a first non-empty custom text paints without setTxt');
    merge.drawTxt(9);
    check(cv._lmDrawn === vm9, 'label raster: the same custom text is a cache hit');
    merge.drawTxt(10);
    check(cv._lmDrawn === vm9 + 1 && last()[0] === '10' && cv.width > wm9, 'label raster: a new custom value (9 -> 10) is measured and painted with redraw false (width ' + wm9 + ' -> ' + cv.width + ')');
    merge.setTxt('10');
    merge.redraw = false;
    merge.drawTxt();
    const yN = last()[1];
    check(last()[0] === '10' && yN !== y9 && cv._lmDrawn === vm9 + 2, 'label raster: the same value without custom text is painted again at the normal baseline (y ' + y9 + ' -> ' + yN + ')');
    fault = 'fill';
    try { merge.drawTxt(11); } catch (e) { /* injected */ }
    fault = '';
    const vF = cv._lmDrawn || 0;
    merge.drawTxt(11);
    check(cv._lmDrawn === vF + 1 && last()[0] === '11' && !merge.redraw, 'label raster: a custom value whose fill threw is painted on the next call');
    /* #74 PX-69/PX-70: a raster drawn in a fallback font is measured and painted again once fonts
     * finish loading (window._lmFontRev), for a normal and a custom label, with redraw false */
    const fontLabel = new Txt();
    fontLabel.setTxt('wide');
    fontLabel.drawTxt();
    const empty = new Txt();
    empty.drawTxt();
    const vR = cv._lmDrawn || 0, mR = measured, wR = cv.width, fR = fills.length;
    fontLabel.drawTxt();
    check(cv._lmDrawn === vR && measured === mR, 'label raster: same font revision is a cache hit');
    glyph = 12;
    win._lmFontRev = 1;
    fontLabel.drawTxt();
    const wRev = cv.width;
    check(cv._lmDrawn === vR + 1 && measured === mR + 1 && wRev > wR && last()[0] === 'wide' && !fontLabel.redraw && !fontLabel.remeasure,
        'label raster: a new font revision remeasures and repaints a label drawn before it (width ' + wR + ' -> ' + wRev + ')');
    fontLabel.drawTxt();
    check(cv._lmDrawn === vR + 1 && measured === mR + 1, 'label raster: the next call at that revision is a cache hit');
    merge.drawTxt(11);
    const vMr = cv._lmDrawn || 0;
    check(vMr === vR + 2 && last()[0] === '11' && !merge.redraw, 'label raster: a custom label (merge timer) is painted again at the new font revision');
    const fE = fills.length;
    empty.drawTxt();
    check(fE === fR + 2 && fills.length === fE && cv._lmDrawn === vMr, 'label raster: an initially empty label is still not painted after a font revision');
    win._lmFontRev = 2;
    fault = 'fill';
    try { fontLabel.drawTxt(); } catch (e) { /* injected */ }
    fault = '';
    fontLabel.drawTxt();
    check(cv._lmDrawn === vMr + 1 && last()[0] === 'wide' && !fontLabel.redraw, 'label raster: a repaint for a font revision whose fill threw is done on the next call');
    delete win._lmFontRev;
}

labelFontsCheck();
labelRasterCheck();
if (failed) { console.log(failed + ' check(s) failed'); process.exit(1); }
console.log('all gl text/state checks passed');
