/* The PixiJS renderer (the only game renderer, #74 R): its backend choice, its load at boot, the
 * adoption and the failure chain (quick, no Chrome, no PixiJS run). Checks
 * - the vendored bundle (LMexpress/vendor/pixi-8.23.0.min.js: pinned bytes, no source map line,
 *   its MIT notice) is loaded by no <script> tag, only by L.load('pixi') in _lmPixiStart, and the
 *   render-pixi-*.js files are in every load list in the same place (between render-pixi-cell-pack.js
 *   and render-frame.js);
 * - the choice: the backend chain of the Settings choice (renderBackend) read live, ?renderer=pixi /
 *   webgl / canvas over it for its page only (lmRenderBackendPref of render-backend-pref.js: not stored, the
 *   setting changed on the page decides again; an old stored lmRenderer counts once);
 * - setCanvas starts PixiJS's load at boot for every choice and sets up no custom WebGL renderer
 *   (#74 B3: Canvas2D draws until PixiJS is adopted, which then sets the layers up); PixiJS waits on a
 *   hidden canvas (taps pass: pointer-events none) and is adopted (any WebGL context of the page lost,
 *   its canvas removed, its GL objects and caches dropped, that frame drawn by PixiJS);
 * - the gate reasons (_lmPixiCan, GLW ids), the frame start (layers hidden), the present (#canvas seen
 *   through the bridge only while PixiJS draws), the #canvas ink counter;
 * - PixiJS let go: another backend chosen (no reload), a lost context not restored within 5 s of
 *   frames (time in the background not counted), a failed load, init or present (one console note,
 *   the failure chain; the Canvas2D painters draw meanwhile, never a custom WebGL renderer);
 * - one instance writer and one shader for both backends (_lmCellPack, _lmGlslCell / Grid / Food).
 * node developers/tests/pixiscene.js */
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import crypto = require('crypto');
import sourceAstMod = require('./lib/source-ast');
import sourcePaths = require('./lib/source-paths');

const root = path.join(__dirname, '..', '..');
const R = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
/* cell-model.js with the cell files split out of it (#80 B2, A7: cell-index, cell-pool, cell-entity,
 * cell-jelly, cell-motion, cell-labels) put back where they were, as one text (lib/source-paths.js) */
const RCM = (): string => sourcePaths.readSource('LMexpress/engine/core/world/cell-model.js');
/* render-2d-overlays.js with the render-2d-*.js files split out of it (ARCH-OVERLAYS-SPLIT) put back at the
 * head of its merge call, as one text (lib/source-paths.js) */
const ROV = (): string => sourcePaths.readSource('LMexpress/engine/core/render/render-2d-overlays.js');
let failed = 0;
const check = (name: string, ok: unknown, extra?: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  (' + String(extra) + ')' : '')); if (!ok) failed++; };

/* ---- the vendored bundle ---- */
const VENDOR = 'LMexpress/vendor/pixi-8.23.0.min.js';
/* (as committed and served: LF line ends; a checkout with core.autocrlf has CRLF in the working tree) */
const bundle = Buffer.from(fs.readFileSync(path.join(root, VENDOR)).toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
/* dist/pixi.min.js of pixi.js@8.23.0 (npm integrity sha512-RkWSwo+mAR0d...) without its last line
 * "//# sourceMappingURL=pixi.min.js.map" */
check('vendored PixiJS 8.23.0: the pinned bytes', crypto.createHash('sha256').update(bundle).digest('hex') === '53b3b4e1f362ab1d4a3ba3cc0c09c225ca7169e7e570d6ce82937a94fab8477e');
/* its top level: the esbuild helpers mL, L2, gL, _L, $2, k2 (also page globals of a classic script)
 * and var PIXI = (function (d) { ... })({}) */
const head = bundle.toString('latin1').slice(0, bundle.toString('latin1').indexOf('var PIXI=(function(d){'));
/* (the head only defines those helpers: run alone, it leaves them in an empty context) */
const headCtx = vm.createContext({ Object: Object });
vm.runInContext(head, headCtx);
const tops = Object.keys(headCtx).filter((k) => k !== 'Object');
check('vendored PixiJS: no source map line; its globals PIXI and the 6 bundler helpers', !/sourceMappingURL/.test(bundle.toString('latin1')) && head.length > 0 && head.length < 700 &&
    JSON.stringify(tops) === JSON.stringify(['mL', 'L2', 'gL', '_L', '$2', 'k2']), tops.join(' '));
/* no Legend Mod script uses those names (a page global of LM would be overwritten when PixiJS loads) */
const lmJs = [];
(function walk(d) {
    for (const f of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
        const p = d + '/' + f.name;
        if (f.isDirectory()) { if (!/^(vendor|bots|node_modules)$/.test(f.name)) walk(p); } else if (/\.js$/.test(f.name) && !/\.min\.js$/.test(f.name)) lmJs.push(p);
    }
})('LMexpress');
const clash = lmJs.filter((p) => /(^|[^\w$.'"])(mL|L2|gL|_L|\$2|k2)\s*(=[^=]|\()/.test(R(p)));
check('no Legend Mod script defines or calls those helper names', clash.length === 0, clash.join(' '));
/* PM-8: PixiJS is the default renderer, not a branch: no comment still names the old branch */
{
    const BR = /branch\s+(\*\s+)?pixi-renderer/i, docs = lmJs.slice();
    for (const d of ['developers/types', 'developers/tests', 'developers/tests/lib']) {
        for (const f of fs.readdirSync(path.join(root, d))) if (/\.(js|ts)$/.test(f)) docs.push(d + '/' + f);
    }
    const stale = docs.filter((p) => BR.test(R(p)));
    check('PM-8: no comment in the scripts, tests and types names the old PixiJS branch', stale.length === 0, stale.join(' '));
}

const lic = R('LMexpress/vendor/pixi-8.23.0.LICENSE.txt');
check('its MIT notice is shipped', /The MIT License/.test(lic) && /Copyright \(c\) 2013-2023 Mathew Groves, Chad Engler/.test(lic));
check('lib/README lists it', /pixi-8\.23\.0\.min\.js/.test(R('lib/README.md')));

/* ---- load lists ---- */
const FILES = ['render-pixi-cell-pack.js', 'render-pixi-init.js', 'render-pixi-cells.js', 'render-pixi-text.js', 'render-pixi-world.js', 'render-pixi-fx.js', 'render-frame.js'];
for (const page of ['play.html', 'LMexpress/LMexpress.html', 'LMexpress/engine/ogario.v4.js']) {
    const s = R(page);
    const at = FILES.map((f) => s.indexOf('render/' + f));
    check(page + ': render-pixi-init, -cells, -text, -world, -fx between render-pixi-cell-pack.js and render-frame.js', at.every((v, i) => v > 0 && (i === 0 || v > at[i - 1])));
    check(page + ': no <script> tag for the PixiJS bundle (lazy only)', s.indexOf('pixi-8.23.0') < 0);
}

/* ---- the lazy load: only _lmPixiStart, through the feature loader (at boot from setCanvas, #74 B3, or at a frame start) ---- */
const fl = R('LMexpress/engine/core/loader/feature-loaders.js');
const pinit = R('LMexpress/engine/core/render/render-pixi-init.js');
check('PixiJS is loaded only by _lmPixiStart through the feature loader (L.load(\'pixi\')), not at boot by feature-loaders.js',
    fl.indexOf("'pixi'") < 0 && pinit.split("L.load('pixi', self._lmPixiUrl)").length === 2);

/* ---- the render-pixi-*.js methods in a stand-in drawRender ---- */
interface StorageMock {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
    _m?: Map<string, string>;
}
type StorageMapMock = StorageMock & { _m: Map<string, string> };
interface ElCtxMock {
    canvas?: ElNode | { width: number; height: number; getContext?: () => ElCtxMock };
    shadowBlur?: number;
    shadowOffsetX?: number;
    shadowOffsetY?: number;
    globalCompositeOperation?: string;
    filter?: string;
    _lmPxInk?: boolean;
    _wrappedClear?: boolean;
    _clip?: boolean;
    fill?: (...a: unknown[]) => unknown;
    drawImage?: (...a: unknown[]) => unknown;
    setTransform?: (...a: unknown[]) => unknown;
    clearRect?: (...a: unknown[]) => unknown;
    getTransform?: () => Record<string, number>;
    getImageData?: (...a: unknown[]) => unknown;
    [k: string]: unknown;
}
interface ElStyleMock {
    cssText: string;
    filter: string;
    display: string;
    zIndex?: string;
    [k: string]: unknown;
}
interface ElNode {
    tagName: string;
    id?: string;
    style: ElStyleMock;
    children: ElNode[];
    parentNode: ElNode | null;
    nextElementSibling?: ElNode | null;
    listeners: Record<string, Array<(e: unknown) => void>>;
    _ctx?: ElCtxMock;
    width: number;
    height: number;
    appendChild(c: ElNode): ElNode;
    removeChild(c: ElNode): void;
    addEventListener(k: string, f: (e: unknown) => void): void;
    removeEventListener?(k: string, f: (e: unknown) => void): void;
    getContext(k?: string): ElCtxMock | null;
}
interface PixiPartMock {
    visible: boolean;
    c?: unknown;
    sprites?: unknown[];
    tiles?: unknown[];
    spriteN?: number;
    tileN?: number;
    virusGraphics?: unknown[];
    virusGraphicN?: number;
    [k: string]: unknown;
}
interface PixiRendererMock {
    render(o?: unknown): void;
    resize(w?: number, h?: number): void;
    destroy?(arg?: unknown): void;
    [k: string]: unknown;
}
interface PixiSlotMock {
    cw: number;
    ch: number;
    uw: number;
    uh: number;
    src: { up?: number; updates?: number; [k: string]: unknown };
    sprite: { visible: boolean; [k: string]: unknown };
    ctx: ElCtxMock & { clearRect: (...a: unknown[]) => unknown };
    canvas?: Record<string, unknown>;
    [k: string]: unknown;
}
interface PixiStateMock {
    state?: string;
    kind?: string;
    canvas: ElNode;
    renderer?: PixiRendererMock | undefined;
    parts: PixiPartMock[];
    layers?: Record<string, unknown> | null;
    stage?: { destroy?: (o?: unknown) => void; addChildAt?: (...a: unknown[]) => unknown; removeChild?: (...a: unknown[]) => unknown; children?: unknown[]; [k: string]: unknown } | null;
    bridge?: { sprite: { visible: boolean; parent?: unknown; [k: string]: unknown }; [k: string]: unknown } | null;
    cells?: { visible?: boolean; [k: string]: unknown } | null;
    lost?: boolean;
    ink?: number;
    inkOff?: number;
    inkClip?: boolean;
    inkCtx?: ElCtxMock | null;
    frameN?: number;
    fxOk?: boolean;
    fx?: Array<PixiPartMock | null>;
    extras?: Map<unknown, { tex: { dead?: boolean; [k: string]: unknown }; sprite: { visible: boolean; destroyed?: boolean; [k: string]: unknown }; [k: string]: unknown }> | null | undefined;
    text?: unknown;
    textTo?: unknown;
    textOwner?: unknown;
    textBadFrame?: number;
    textOwnPreparing?: boolean;
    textOwnRetire?: unknown[];
    textSegs?: unknown[];
    textOwnSegs?: unknown[] | null;
    videoScratch?: unknown | null;
    textPool?: Record<string, unknown> & { children: unknown[]; _lmPxN?: number; addChildAt?: (...a: unknown[]) => unknown; removeChild?: (...a: unknown[]) => unknown };
    textEpochF?: number;
    textEpochError?: number;
    bigTex?: Map<unknown, unknown> | null | undefined;
    bigTexRetire?: unknown;
    bigTexAt?: number;
    removedTex?: Map<unknown, unknown>;
    removedTexBytes?: number;
    removedHue?: { uniforms: { uniforms: { uHueR: Float32Array; [k: string]: unknown }; [k: string]: unknown }; [k: string]: unknown } | null | undefined;
    removedGlow?: unknown;
    gridRT?: ({ resized?: unknown; resize?: (a: number, b: number) => void; destroy?: (arg?: unknown) => void; source?: { pixelWidth: number; pixelHeight: number; resized?: boolean; resize?: (a: number, b: number) => void; dead?: boolean; destroy?: () => void }; [k: string]: unknown }) | null | undefined;
    fxView?: { uniforms: { u_viewCenter?: Float32Array; u_viewScale?: Float32Array; u_px?: Float32Array; [k: string]: unknown }; [k: string]: unknown } | null;
    fxViewCam?: Record<string, unknown>;
    fxViewF?: number;
    gl?: Record<string, unknown> | null;
    rawGl?: Record<string, unknown> | null;
    linkFail?: number | boolean | string;
    unwatchLink?: (() => void) | null;
    unwatchLoss?: (() => void) | null;
    resolve?: unknown;
    all?: unknown;
    slots?: PixiSlotMock[];
    liveSuffixJournal?: Set<unknown> | Map<unknown, unknown> | unknown[];
    frames?: number;
    band?: unknown;
    jellyBand?: unknown;
    jellyFill?: unknown;
    mbRing?: unknown;
    food?: Array<{ S: { n: number; data: unknown; ver?: number }; buf: { data: unknown; update: () => void }; geom: { instanceCount: number }; mesh: { visible: boolean }; [k: string]: unknown }>;
    foodU?: Record<string, unknown>;
    fxDisc?: unknown;
    skins?: unknown;
    gridGroup?: unknown;
    gridSprite?: { destroyed?: boolean; texture?: ({ destroy?: (all?: boolean) => void } | NonNullable<PixiStateMock['gridRT']>) | undefined; destroy?: (arg?: unknown) => void; [k: string]: unknown } | null | undefined;
    landSegs?: unknown[];
    landN?: number | number[];
    [k: string]: unknown;
}
interface DrawRenderMock {
    GLW: Record<string, number>;
    GLW_IDS?: string[];
    canvas?: ElNode | null;
    glCanvas?: ElNode | null;
    pixiCanvas?: ElNode | null;
    gl?: Record<string, unknown> | null;
    glCellProgram?: unknown;
    glSkinArray?: unknown;
    glSkinArray2?: unknown;
    glSkinMap?: Record<string, unknown>;
    glSkinNodeMap?: unknown;
    glTextCache?: Map<unknown, unknown>;
    glTextAtlasData?: unknown;
    glTextAtlasBanks?: unknown;
    glJellyDrawCapacity?: number;
    glJellyDrawCounts?: unknown;
    glJellyIndexCapacity?: number;
    glJellyIndexData?: unknown;
    glJellyStrokeIdxStarts?: unknown;
    glJellyStrokeIndexCapacity?: number;
    glJellyStrokeVertexCapacity?: number;
    glJellyVAO?: unknown;
    glJellyVertexCapacity?: number;
    glJellyVertexData?: unknown;
    _glSkinFrame?: number;
    _glSkinLayers?: unknown;
    _glJellyIdxCells?: number;
    _gpuSceneActive?: boolean;
    _lmGlWhy?: number;
    _lmGlLost?: boolean;
    _lmGlSkinRelease?: () => void;
    _lmPixi?: PixiStateMock | null | undefined;
    _lmPixiWait?: PixiStateMock | null | undefined;
    _lmPixiInitFlight?: PixiStateMock | null | undefined;
    _lmPixiOff?: boolean;
    _lmSkinPut?: unknown;
    _lmSkinPutGl?: unknown;
    _lmTextAtlas?: unknown;
    _lmTextAtlasOff?: boolean;
    _lmPixiSettingChanged(): void;
    _lmNoGL?: (why: number) => boolean;
    canUseWebGLScene: (...a: unknown[]) => boolean;
    _lmPixiTick(t: number): void;
    _lmPixiCan(): number;
    _lmPixiPresent(): boolean;
    _lmPixiSetCanvas(): void;
    _lmPixiStart(): Promise<unknown> | void;
    _lmPixiChain(): string[];
    _lmPixiBuild?: (P: PixiStateMock) => void;
    _lmPixiInk(P: Partial<PixiStateMock>): void;
    _lmPixiBridgeSync?: () => void;
    _lmPixiActive?: () => boolean;
    _lmPxSettle?: () => void;
    _lmPixiExtras?: () => void;
    _lmPixiFxSprite(ly: unknown, im: unknown, ...rest: unknown[]): { texture: { source: Record<string, unknown> & { dead?: boolean; destroyed?: boolean; update?: () => void; destroy?: () => void; resize?: (a: number, b: number) => void; pixelWidth?: number; pixelHeight?: number; style?: Record<string, unknown>; resource?: unknown }; destroyed?: boolean; destroy: (all?: boolean) => void }; [k: string]: unknown } | null;
    _lmAbortCellBatch(...a: unknown[]): number;
    _lmBorderStrips(...a: unknown[]): number;
    _lmDropSkinJob(...a: unknown[]): unknown;
    _lmFoodInst(...a: unknown[]): number;
    _lmFoodPrep?: (...a: unknown[]) => unknown;
    _lmFoodFill?: (...a: unknown[]) => boolean;
    _lmFoodMain?: boolean;
    _lmGhostMaskRect(...a: unknown[]): boolean;
    _lmGlSkinArrayMake(...a: unknown[]): unknown;
    _lmJellyBuildIndices(...a: unknown[]): Uint32Array & { fillFrom?: number; strokeFrom?: number };
    _lmPixiAbortCellScene(...a: unknown[]): unknown;
    _lmPixiBattleCtx(...a: unknown[]): ElCtxMock | null;
    _lmPixiBigTexSweep(...a: unknown[]): unknown;
    _lmPixiBorderCtx(...a: unknown[]): boolean | null;
    _lmPixiBridgeFree(...a: unknown[]): unknown;
    _lmPixiCanScene(...a: unknown[]): boolean;
    _lmPixiCtxClass(...a: unknown[]): new (...a: unknown[]) => ElCtxMock;
    _lmPixiDiscImg(...a: unknown[]): unknown;
    _lmPixiDrop(...a: unknown[]): unknown;
    _lmPixiFail(...a: unknown[]): unknown;
    _lmPixiFoodMesh?: (...a: unknown[]) => unknown;
    _lmPixiFrameEffectBudget(): Record<string, number>;
    _lmPixiFrameStart(...a: unknown[]): unknown;
    _lmPixiFxFrame(...a: unknown[]): unknown;
    _lmPixiFxSubmit(...a: unknown[]): unknown;
    _lmPixiFxTrim(...a: unknown[]): unknown;
    _lmPixiFxUsage(...a: unknown[]): unknown;
    _lmPixiFxView(...a: unknown[]): unknown;
    _lmPixiGridDraw(...a: unknown[]): unknown;
    _lmPixiJellySnapshot(...a: unknown[]): unknown;
    _lmPixiJellyUpload(...a: unknown[]): unknown;
    _lmPixiLandFlush(...a: unknown[]): unknown;
    _lmPixiJellySubmit(...a: unknown[]): unknown;
    _lmJellyU?: (...a: unknown[]) => unknown;
    _lmPixiLinkWatch(...a: unknown[]): unknown;
    _lmPixiLossWatch(...a: unknown[]): unknown;
    _lmPixiOrdAdd(...a: unknown[]): unknown;
    _lmPixiOrdBegin(...a: unknown[]): unknown;
    _lmPixiOrdFlush(...a: unknown[]): unknown;
    _lmPixiOrdPass(...a: unknown[]): unknown;
    _lmPixiOrdText(...a: unknown[]): unknown;
    _lmPixiOwnRetire(...a: unknown[]): unknown;
    _lmPixiPinRaster(...a: unknown[]): unknown;
    _lmPixiPlanOpShadow(...a: unknown[]): { valid: boolean; [k: string]: unknown };
    _lmPixiPolygonShadowMark(...a: unknown[]): unknown;
    _lmPixiPublishRemovedEffectBudget(...a: unknown[]): unknown;
    _lmPixiRemovedCtx(...a: unknown[]): unknown;
    _lmPixiRemovedFiltersFree(...a: unknown[]): unknown;
    _lmPixiRemovedGlowFilters(...a: unknown[]): Array<Record<string, unknown>> | null;
    _lmPixiRemovedGlowReserve(...a: unknown[]): unknown;
    _lmPixiRemovedGraphic(...a: unknown[]): unknown;
    _lmPixiRemovedHue(...a: unknown[]): Record<string, unknown> | null;
    _lmPixiRemovedReserve(...a: unknown[]): unknown;
    _lmPixiRgba(...a: unknown[]): unknown;
    _lmPixiSlotAdd(...a: unknown[]): unknown;
    _lmPixiSlotBounds(...a: unknown[]): boolean;
    _lmPixiSlotFree(...a: unknown[]): unknown;
    _lmPixiSlotOf(...a: unknown[]): unknown;
    _lmPixiSlotsSync(...a: unknown[]): unknown;
    _lmPixiLiveBudgetFits(...a: unknown[]): boolean;
    _lmPixiLivePictureCommit(...a: unknown[]): boolean;
    _lmPixiLiveRectPlacement(...a: unknown[]): unknown;
    _lmPixiLiveSourceValid(...a: unknown[]): boolean;
    _lmPixiLiveTailInsert(...a: unknown[]): unknown;
    _lmPixiSuffixBand(...a: unknown[]): unknown;
    _lmPixiSuffixBarrier(...a: unknown[]): unknown;
    _lmPixiSuffixBody(...a: unknown[]): unknown;
    _lmPixiSuffixFinish(...a: unknown[]): unknown;
    _lmPixiSuffixJelly(...a: unknown[]): unknown;
    _lmPixiSuffixMark(...a: unknown[]): boolean;
    _lmPixiSuffixLabel(...a: unknown[]): unknown;
    _lmPixiSuffixRecord(...a: unknown[]): boolean;
    _lmPixiSuffixReplay(...a: unknown[]): unknown;
    _lmPixiSuffixRing(...a: unknown[]): unknown;
    _lmPixiSuffixSkin(...a: unknown[]): unknown;
    _lmPixiSuffixTarget(...a: unknown[]): unknown;
    _lmPixiTexArray(...a: unknown[]): unknown;
    _lmPixiTextBeginOnce(...a: unknown[]): boolean;
    _lmPixiVideoLayer(...a: unknown[]): unknown;
    _lmPixiVideoQuality(...a: unknown[]): unknown;
    _lmUploadVideoJob(...a: unknown[]): unknown;
    _lmPxArenaPut(...a: unknown[]): unknown;
    _lmPxArenaReset(...a: unknown[]): unknown;
    _lmPxBoxHit(...a: unknown[]): boolean;
    _lmPxBoxPut(...a: unknown[]): unknown;
    _lmQueueSkinUpload(...a: unknown[]): unknown;
    _lmSkinBankAdd(...a: unknown[]): unknown;
    _lmSkinLayerOwned(...a: unknown[]): unknown;
    _lmSkinLayerStore(...a: unknown[]): unknown;
    _lmSkinPurge(...a: unknown[]): unknown;
    _lmSkinReady?: unknown[];
    _lmTextAtlasBank(...a: unknown[]): unknown;
    _lmTextAtlasBankOf(...a: unknown[]): unknown;
    _lmTextCached(...a: unknown[]): unknown;
    _lmTextIdle(...a: unknown[]): unknown;
    _lmTextOwnFree(...a: unknown[]): unknown;
    _lmTextPassCells(...a: unknown[]): unknown;
    _lmTextRecoverStage(...a: unknown[]): unknown;
    _lmTextStageFlush(...a: unknown[]): unknown;
    _lmVideoCrop(...a: unknown[]): unknown;
    _lmLabelBase?: ((...a: unknown[]) => unknown) | undefined;
    _lmMkClean?: (...a: unknown[]) => boolean;
    _lmTeammatesIndImage?: ((...a: unknown[]) => unknown) | undefined;
    heartIndicator?: unknown;
    smileIndicator?: unknown;
    drawBattleArea(...a: unknown[]): unknown;
    drawPixiFood(...a: unknown[]): unknown;
    drawPixiTextPass(...a: unknown[]): unknown;
    drawWaves(...a: unknown[]): unknown;
    drawPixiCellText(...a: unknown[]): unknown;
    ensureWebGLJellyCapacity(...a: unknown[]): boolean;
    render(...a: unknown[]): unknown;
    canvasWidth?: number;
    canvasHeight?: number;
    dpr?: number;
    scale?: number;
    camX?: number;
    camY?: number;
    ctx?: ElCtxMock;
    _foregroundCtx?: ElCtxMock | Record<string, unknown>;
    _textCanvas?: ElNode | null;
    _lmFrameGL?: boolean;
    _lmExtW?: number;
    _lmExtH?: number;
    _lmPxO?: Record<string, unknown>;
    _lmPxOrd?: boolean;
    _lmPxOrdOn?: boolean;
    _lmPxSlots?: unknown;
    _lmPxStride?: Record<string, number>;
    _lmSkinQBytes?: number;
    _lmSkinQueueBytesMax?: number;
    _lmSkinBmpN?: number;
    _lmTextBatchN?: number;
    _lmTextBatchOn?: boolean;
    _lmTextBytes?: number;
    _lmTextOk(...a: unknown[]): boolean;
    _lmTextPassAt?: number;
    _lmTextStageBad?: { slots: Set<unknown>; [k: string]: unknown } | null;
    _lmTextIdleTimer?: unknown;
    indicator?: unknown;
    fps?: number;
    now?: number;
    renderTime?: number;
    renderingDelay?: number;
    lastRenderingDelay?: number;
    counterTime?: number;
    renderStarted?: boolean;
    cellsColored?: Record<string, unknown>;
    initWebGL?: () => void;
    initGridWebGL?: () => void;
    initOverlayCanvas?: () => void;
    resizeCanvas?: () => void;
    _lmPixiResize?: () => void;
    _lmPixiIdentityCtx?: (...a: unknown[]) => unknown;
    [k: string]: unknown;
}
interface WinMock {
    localStorage: StorageMock;
    WebGLProgram: new () => FakeProgram;
    getParameterByName2(n: string): string;
    drawRender: DrawRenderMock;
    _lmMergeDescriptors(t: object, s: object): object;
    __sc?: (this: DrawRenderMock) => void;
    _lmLoader?: { load: (k: string) => Promise<unknown> };
    HTMLCanvasElement?: unknown;
    PIXI?: Record<string, unknown>;
    application?: Record<string, unknown>;
    legendmod?: Record<string, unknown>;
    videoSkinPlayer?: Record<string, unknown>;
    performance?: { now: () => number };
    requestAnimationFrame?: (fn: (t: number) => void) => number;
    clientProfiler?: Record<string, unknown>;
    _lmAfterFrame?: unknown;
    lmPlayGate?: unknown;
    lmLabelFamily?: (f?: string) => string;
    LM_DPR?: number;
    [k: string]: unknown;
}
interface VmCtxMock extends vm.Context {
    window: WinMock;
    document: { createElement: (tag: string) => ElNode; getElementById: (id: string) => ElNode | null };
    localStorage: StorageMock;
    defaultmapsettings: Record<string, unknown>;
    defaultSettings?: Record<string, unknown>;
    console: { warn: (...a: unknown[]) => void; error: (...a: unknown[]) => void; log: () => void };
    Promise: PromiseConstructor;
    performance: { now: () => number };
    LM: Record<string, unknown>;
    WeakMap: WeakMapConstructor;
    Map: MapConstructor;
    setTimeout?: (fn: (...a: unknown[]) => void, ms?: number) => number;
    clearTimeout?: (id: number) => void;
    requestAnimationFrame?: (fn: (t: number) => void) => number;
    drawRender?: DrawRenderMock;
    application?: Record<string, unknown>;
    ogario?: Record<string, unknown>;
    Path2D?: new () => unknown;
    irenderfromagario?: new () => { setTxt(t: string): void; drawTxt(): { _lmDrawn?: number; [k: string]: unknown }; txtCtx: { ogarioCtx: boolean; [k: string]: unknown }; txtCanvas: unknown; [k: string]: unknown };
    lmLabelFamily?: (f?: string) => string;
    lmPlayGate?: unknown;
    clientProfiler?: Record<string, unknown>;
    L?: unknown;
    [k: string]: unknown;
}
interface PageHandle {
    win: WinMock;
    ctx: VmCtxMock;
    dr: DrawRenderMock;
    main: ElNode;
    parent: ElNode;
    ls: StorageMock;
    notes: string[];
}
interface WebglPageHandle {
    pg: PageHandle;
    D: DrawRenderMock;
    calls: string[];
    lost: string[];
    starts: number[];
    notes: string[];
}

function makeStorage(init?: Record<string, string>): StorageMapMock {
    const m = new Map<string, string>(Object.entries(init || {}));
    return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, _m: m };
}
function el(tag: string): ElNode {
    const e: ElNode = { tagName: tag.toUpperCase(), style: { cssText: '', filter: '', display: '' }, children: [], parentNode: null, listeners: {},
        appendChild(c: ElNode): ElNode { c.parentNode = e; e.children.push(c); return c; },
        removeChild(c: ElNode): void { e.children.splice(e.children.indexOf(c), 1); c.parentNode = null; },
        addEventListener(k: string, f: (ev: unknown) => void): void { (e.listeners[k] = e.listeners[k] || []).push(f); },
        getContext(): ElCtxMock | null { return e._ctx || (e._ctx = Object.assign(Object.create({ fill() { }, drawImage() { }, setTransform() { }, clearRect() { } }) as ElCtxMock, { canvas: e })); }, width: 0, height: 0 };
    return e;
}
/* (a WebGL class of the page) */
class FakeProgram { }
const init = R('LMexpress/engine/core/render/render-scene-gate.js');
/* the renderer the page asks for (lmRenderBackendPref of render-backend-pref.js, with its page state) */
const rbPrefFile = R('LMexpress/engine/core/settings/render-backend-pref.js');
const rbPrefSrc = rbPrefFile.slice(rbPrefFile.indexOf('var _lmRenderBackend = '), rbPrefFile.indexOf('function lmRenderBackendNote('));
/* a fresh page: window, document with #canvas in a parent, the render-pixi files merged */
function page(query: string, storage?: StorageMock | null, settings?: Record<string, unknown>): PageHandle {
    const parent = el('div'), main = el('canvas');
    main.id = 'canvas';
    parent.appendChild(main);
    const ls = storage || makeStorage();
    const win: WinMock = {
        localStorage: ls, WebGLProgram: FakeProgram,
        getParameterByName2: (n: string): string => { const m = new RegExp('[?&]' + n + '=([^&#]*)').exec(query || ''); return m ? m[1] : ''; },
        drawRender: {} as DrawRenderMock,
        _lmMergeDescriptors: (t: object, s: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s))
    };
    const notes: string[] = [];
    const ctx = vm.createContext({ window: win, document: { createElement: el, getElementById: (id: string) => (id === 'canvas' ? main : null) }, localStorage: ls,
        defaultmapsettings: Object.assign({ renderBackend: 'auto', glAntialias: true }, settings || {}),
        console: { warn: (...a: unknown[]) => { notes.push(a.join(' ')); }, error: (...a: unknown[]) => { notes.push(a.join(' ')); }, log() { } }, Promise, performance: { now: () => 0 }, LM: {}, WeakMap, Map }) as VmCtxMock;
    vm.runInContext(rbPrefSrc, ctx, { filename: 'render-backend-pref.js' });
    for (const f of ['render-pixi-gl.js', 'render-pixi-glsl.js', 'render-pixi-skin-gpu.js', 'render-pixi-skin-upload.js', ...sourcePaths.RENDER_2D_FAMILY.map((n) => n + '.js'), 'render-2d-overlays.js', 'render-pixi-init.js', 'render-pixi-cells.js', 'render-pixi-text.js', 'render-pixi-world.js', 'render-pixi-fx.js']) vm.runInContext(R('LMexpress/engine/core/render/' + f), ctx, { filename: f });
    return { win, ctx, dr: win.drawRender, main, parent, ls, notes };
}

/* the choice: PixiJS is the only game renderer (#74 R); the setting and ?renderer= choose its backend */
const chainOf = (pg: PageHandle): string => JSON.stringify(pg.dr._lmPixiChain());
let p = page('');
check('no query, nothing remembered: PixiJS WebGL2, then the canvas backend (the default renderer)', chainOf(p) === '["webgl","canvas"]');
p = page('', null, { renderBackend: 'canvas' });
check('the Settings choice canvas: the PixiJS canvas backend', chainOf(p) === '["canvas"]');
p.ctx.defaultmapsettings.renderBackend = 'auto';
check('the choice is read live (no reload)', chainOf(p) === '["webgl","canvas"]');
/* PM-4: ?renderer= chooses for its page only (never stored: it does not override the switch later) */
const ls = makeStorage();
p = page('?renderer=canvas', ls);
check('PM-4: ?renderer=canvas: the canvas backend over the setting, for this page only (nothing stored)', chainOf(p) === '["canvas"]' && ls._m.size === 0);
p = page('', ls);
check('PM-4: next page without a query: the setting (PixiJS WebGL2) again', chainOf(p) === '["webgl","canvas"]');
p = page('?renderer=canvas', ls, { renderBackend: 'webgl' });
chainOf(p);
p.ctx.defaultmapsettings.renderBackend = 'auto';
vm.runInContext('lmRenderBackendPref(true)', p.ctx);
p.dr._lmPixiSettingChanged();
check('the Settings choice changed: it decides over the query of the page', chainOf(p) === '["webgl","canvas"]' && ls._m.size === 0);
p = page('?renderer=webgl', ls, { renderBackend: 'canvas' });
check('PM-4: ?renderer=webgl: PixiJS WebGL2 over the setting, nothing stored', chainOf(p) === '["webgl","canvas"]' && ls._m.size === 0);
p = page('?renderer=pixi', ls, { renderBackend: 'canvas' });
check('PM-4: ?renderer=pixi: PixiJS WebGL2 over the setting, nothing stored', chainOf(p) === '["webgl","canvas"]' && ls._m.size === 0);
p = page('?renderer=PIXI-CANVAS&x=1', ls, { renderBackend: 'webgl' });
check('?renderer= read in any case; an unknown value: the setting', chainOf(p) === '["canvas"]' && chainOf(page('?renderer=gpu', ls, { renderBackend: 'canvas' })) === '["canvas"]');
/* a choice an older version stored: honoured for one page, then removed (nobody stays stuck on it) */
const oldLs = makeStorage({ lmRenderer: 'canvas' });
p = page('', oldLs);
check('PM-4: an old stored localStorage.lmRenderer=canvas: the canvas backend for that page once, then removed', chainOf(p) === '["canvas"]' && oldLs.getItem('lmRenderer') === null);
check('PM-4: the page after it: the setting (PixiJS WebGL2)', chainOf(page('', oldLs)) === '["webgl","canvas"]');
const oldLs2 = makeStorage({ lmRenderer: 'canvas' });
p = page('?renderer=pixi', oldLs2);
check('PM-4: an old stored value under a query: the query decides, the old value removed', chainOf(p) === '["webgl","canvas"]' && oldLs2._m.size === 0);
const badLs = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
check('storage blocked: the query decides, else the setting', chainOf(page('?renderer=canvas', badLs)) === '["canvas"]' && chainOf(page('', badLs)) === '["webgl","canvas"]' &&
    chainOf(page('', badLs, { renderBackend: 'canvas' })) === '["canvas"]');

/* setCanvas: the real method of render-scene-gate.js with stand-ins for what it calls */
const scA = init.indexOf('        setCanvas() {'), scB = init.indexOf('\n        },\n', scA);
const setCanvasSrc = init.slice(scA + 8, scB + 10);
function runSetCanvas(query: string, settings?: Record<string, unknown>): { pg: PageHandle; calls: string[] } {
    const pg = page(query, makeStorage(), settings);
    const calls: string[] = [];
    ['initWebGL', 'initGridWebGL', 'initOverlayCanvas', 'resetDeathScreen'].forEach((k) => { pg.dr[k] = () => calls.push(k); });
    pg.dr._lmPixiStart = function (this: DrawRenderMock) { calls.push('_lmPixiStart'); this._lmPixiWait!.state = 'loading'; };
    vm.runInContext('window.__sc = ({' + setCanvasSrc + '}).setCanvas;', pg.ctx);
    pg.win.__sc!.call(pg.dr);
    return { pg, calls };
}
let r = runSetCanvas('');
const bootW = r.pg.dr._lmPixiWait;
check('setCanvas (#74 B3, R): PixiJS\'s load starts at boot on its hidden canvas, no custom WebGL renderer set up (Canvas2D draws until it is adopted), #canvas transparent',
    r.calls.join() === '_lmPixiStart,initOverlayCanvas,resetDeathScreen' && !r.pg.dr._lmPixi && !!bootW && bootW.state === 'loading' && /display:none/.test(bootW.canvas.style.cssText) &&
    r.pg.main.style.background === 'transparent' && r.pg.parent.children.length === 2, r.calls.join());
for (const [name, q, st, kind] of [['?renderer=webgl', '?renderer=webgl', {}, 'webgl'], ['the renderer setting on WebGL', '', { renderBackend: 'webgl' }, 'webgl'],
    ['?renderer=canvas', '?renderer=canvas', {}, 'canvas'], ['the renderer setting on canvas', '', { renderBackend: 'canvas' }, 'canvas']] as Array<[string, string, Record<string, unknown>, string]>) {
    const rs = runSetCanvas(q, st);
    const W = rs.pg.dr._lmPixiWait;
    check('setCanvas: ' + name + ': PixiJS ' + kind + ' loads at boot, never the custom WebGL renderer',
        rs.calls.join() === '_lmPixiStart,initOverlayCanvas,resetDeathScreen' && !!W && W.kind === kind && rs.pg.main.style.background === 'transparent' && rs.pg.parent.children.length === 2, rs.calls.join());
}
/* booted for PixiJS: adopted with no WebGL canvas to take over from, the layers' z order and sizes set
 * up all the same (initOverlayCanvas, resizeCanvas), nothing of WebGL retired */
{
    const D = r.pg.dr, calls = r.calls;
    calls.length = 0;
    D._lmGlSkinRelease = () => calls.push('skinRelease');
    D._lmPixiBuild = (P: PixiStateMock) => { calls.push('build'); P.parts = []; };
    D._lmPixiResize = () => calls.push('_lmPixiResize');
    D.resizeCanvas = () => calls.push('resizeCanvas');
    bootW!.renderer = { gl: { isContextLost: () => false }, render() { }, resize() { }, destroy() { } };
    bootW!.state = 'made';
    (D._lmPixiAdopt as (P: PixiStateMock) => void)(bootW!);
    check('B3: the PixiJS booted for is adopted without a WebGL renderer: glCanvas, shown and ready; its z order and size set as setCanvas does (no WebGL set up)',
        D._lmPixi === bootW && bootW!.state === 'ready' && D.glCanvas === bootW!.canvas && bootW!.canvas.style.display === '' &&
        calls.join() === 'build,initOverlayCanvas,resizeCanvas,_lmPixiResize', calls.join());
}

/* #74 PX-BRIDGE-EXACT-WORK A: _lmFitOverlay (the real method) assigns only the backing axis that differs (each
 * assignment resets and clears the canvas); the 1 px tolerance, the final size and the dirty flag as before */
{
    const foA = init.indexOf('        _lmFitOverlay() {'), foB = init.indexOf('\n        },\n', foA);
    const fitCtx = vm.createContext({ window: { innerWidth: 800, innerHeight: 600 } }) as vm.Context & { __fit?: (this: unknown) => void };
    vm.runInContext('__fit = ({' + init.slice(foA + 8, foB + 10) + '})._lmFitOverlay;', fitCtx);
    const fit = (w0: number, h0: number, cw: number, chh: number, dpr: number): string => {
        let bw = w0, bh = h0, sets = 0;
        const c = { get width() { return bw; }, set width(v: number) { bw = v; sets++; }, get height() { return bh; }, set height(v: number) { bh = v; sets++; } };
        const D = { overlayCanvas: c, dpr, canvasWidth: cw, canvasHeight: chh, _lmOverlayDirty: true };
        fitCtx.__fit!.call(D);
        return bw + 'x' + bh + ' ' + sets + ' ' + D._lmOverlayDirty;
    };
    const got = [fit(800, 600, 900, 600, 1), fit(800, 600, 800, 700, 1), fit(1600, 600, 800, 600, 2), fit(800, 600, 900, 700, 1),
        fit(800, 600, 800, 600, 1), fit(800, 600, 801, 600, 1), fit(800, 600, 801, 700, 1)];
    check('PX-BRIDGE-EXACT-WORK A: _lmFitOverlay sets only the differing backing axis (width only, height only, one axis by DPR: 1 assignment; both: 2; unchanged or within 1 px: none, dirty kept; one axis within 1 px while the other is beyond: both)',
        got.join('|') === '900x600 1 false|800x700 1 false|1600x1200 1 false|900x700 2 false|800x600 0 true|800x600 0 true|801x700 2 false', got.join('|'));
}

/* PM-3 (#74 R): ?renderer=canvas is the PixiJS canvas backend: PixiJS is loaded for it (its canvas
 * candidate), canUseWebGLScene (render-scene-gate.js) gives OFF while that backend draws (the Canvas2D
 * painters draw the whole frame, PixiJS shows it), the saved renderBackend is not changed */
{
    const ast = sourceAstMod, ts = ast.loadCompiler();
    const sfInit = ast.sourceAst(ts, init, 'render-scene-gate.js');
    const canUseSrc = ast.slice(sfInit, ast.unique(ast.all(ts, sfInit, n => ts.isMethodDeclaration(n) && ast.ident(ts, n.name, 'canUseWebGLScene')), 'canUseWebGLScene'));
    const glwIds = vm.runInNewContext('({' + init.slice(init.indexOf('        GLW: {'), init.indexOf('        _lmNoGL(why) {')) + '})');
    const canvasPage = (query: string) => {
        const pg = page(query, makeStorage()), D3 = pg.dr, loads: string[] = [];
        const M = vm.runInContext('({' + canUseSrc + '})', pg.ctx) as Record<string, unknown>;
        Object.defineProperties(D3, Object.getOwnPropertyDescriptors(M));
        D3.GLW = glwIds.GLW;
        D3._lmNoGL = function (this: DrawRenderMock, why: number) { this._lmGlWhy = why; return false; };
        D3.canvas = pg.main;
        pg.win._lmLoader = { load: (k: string) => { loads.push(k); return new Promise(() => { }); } };
        pg.ctx.setTimeout = () => 0;
        D3._lmPixiTick(0);
        D3._lmPixiTick(16);
        const W = D3._lmPixiWait;
        /* the canvas backend adopted and drawing (a stand-in state: the adoption itself is checked below) */
        D3._lmPixiWait = null;
        D3._lmPixi = { state: 'ready', backend: 'canvas', lost: false } as unknown as PixiStateMock;
        let gate: string;
        try { gate = D3.canUseWebGLScene([]) + ' ' + D3._lmGlWhy; } catch (_e) { gate = 'threw'; }
        return { pg, D3, gate, loads, kind: W ? W.kind : '' };
    };
    const cv = canvasPage('?renderer=canvas');
    check('PM-3: ?renderer=canvas: PixiJS loaded for its canvas backend; while it draws canUseWebGLScene gives OFF (the Canvas2D painters draw the frame), the saved renderBackend still auto',
        cv.gate === 'false ' + glwIds.GLW.OFF && cv.kind === 'canvas' && cv.loads.join() === 'pixi' && cv.pg.ctx.defaultmapsettings.renderBackend === 'auto' &&
        cv.pg.parent.children.length === 2, cv.gate + ' / ' + cv.kind + ' / ' + cv.loads.join());
    check('PM-3: no query, ?renderer=webgl or =pixi: PixiJS WebGL2 loaded first',
        canvasPage('').kind === 'webgl' && canvasPage('?renderer=webgl').kind === 'webgl' && canvasPage('?renderer=pixi').kind === 'webgl');
    check('PM-3: the renderer files read the renderer setting only through lmRenderBackendPref (in _lmPixiChain); no "acceleration off" test (_lmGlOff) is left, the GPU-part tests ask _lmPixiCanvasActive',
        ['render-frame.js', 'render-pixi-glsl.js', 'render-pixi-skin-gpu.js', 'render-pixi-world.js', 'render-pixi-land-pack.js', 'render-2d-overlays.js', 'render-pixi-init.js', 'render-scene-gate.js'].every((f) => {
            const s = f === 'render-2d-overlays.js' ? ROV() : R('LMexpress/engine/core/render/' + f);
            return !/_lmGlOff\b/.test(s) && !/defaultmapsettings\.(?:webgl2Acceleration|pixiRenderer|renderBackend)\b/.test(s) &&
                (f === 'render-pixi-init.js' ? s.indexOf('var b = lmRenderBackendPref();') >= 0 : !/lmRenderBackendPref\(/.test(s));
        }) && ['render-frame.js', 'render-pixi-land-pack.js', 'render-2d-overlays.js', 'render-scene-gate.js'].every((f) => /this\._lmPixiCanvasActive\(\)/.test(f === 'render-2d-overlays.js' ? ROV() : R('LMexpress/engine/core/render/' + f))));
}

/* C11: a PixiJS frame without cells, or with no body to draw (pellets only), is a PixiJS frame
 * (world layers and marks drawn by PixiJS), not a whole Canvas2D frame seen through the bridge;
 * without a PixiJS stage the gate refuses (NOT_READY: there is no WebGL batch any more, #74 R) */
{
    const ast = sourceAstMod, ts = ast.loadCompiler();
    const sfInit = ast.sourceAst(ts, init, 'render-scene-gate.js');
    const canUseSrc = ast.slice(sfInit, ast.unique(ast.all(ts, sfInit, n => ts.isMethodDeclaration(n) && ast.ident(ts, n.name, 'canUseWebGLScene')), 'canUseWebGLScene'));
    const glwIds = vm.runInNewContext('({' + init.slice(init.indexOf('        GLW: {'), init.indexOf('        _lmNoGL(why) {')) + '})');
    const gatePages = new Map<Record<string, unknown>, PageHandle>();
    const gatePage = (pixi: boolean) => {
        const pg = page(pixi ? '?renderer=pixi' : '?renderer=webgl', makeStorage());
        const D11 = pg.dr as DrawRenderMock & Record<string, unknown>;
        Object.defineProperties(D11, Object.getOwnPropertyDescriptors(vm.runInContext('({' + canUseSrc + '})', pg.ctx) as Record<string, unknown>));
        Object.assign(pg.ctx, { defaultSettings: {}, LM: { indexedCells: {} }, lmMbShadowOn: () => false, application: {} });
        Object.assign(D11, {
            GLW: glwIds.GLW, _lmNoGL(this: DrawRenderMock, why: number) { this._lmGlWhy = why; return false; },
            glCanvas: el('canvas'), overlayCtx: {}, overlayCanvas: el('canvas'), ctx: { getTransform() { return {}; } },
            _lmPixiTextReady: () => true, _lmFgHeld: () => false, _isCellInsideFrame: () => true
        });
        if (pixi) D11._lmPixi = { state: 'ready', cells: {}, fxOk: true, jelly: true } as unknown as PixiStateMock;
        gatePages.set(D11, pg);
        return D11;
    };
    const run = (D11: Record<string, unknown>, cells: unknown[]): string => {
        try { return (D11.canUseWebGLScene as (c: unknown[]) => boolean)(cells) + ' ' + D11._lmGlWhy; } catch (e) { return 'threw ' + (e as Error).message; }
    };
    const pellets = [{ isFood: true, size: 10, x: 0, y: 0 }];
    const px = gatePage(true), wg = gatePage(false);
    check('C11: PixiJS, no cells: a PixiJS frame (not NO_CELLS)', run(px, []) === 'true ' + glwIds.GLW.WEBGL, run(px, []));
    check('C11: PixiJS, pellets only (no body): a PixiJS frame (not NO_BODIES)', run(px, pellets) === 'true ' + glwIds.GLW.WEBGL, run(px, pellets));
    check('C11: without PixiJS the gate is NOT_READY, with or without bodies (#74 R)', run(wg, []) === 'false ' + glwIds.GLW.NOT_READY && run(wg, pellets) === 'false ' + glwIds.GLW.NOT_READY,
        run(wg, []) + ' / ' + run(wg, pellets));
    check('C11: drawPixiCellScene draws a frame without cells (no early false for an empty list)',
        /if \(!P \|\| !P\.cells \|\| !this\._lmPixiActive\(\) \|\| !cellsArray\)\s*return false;/.test(R('LMexpress/engine/core/render/render-pixi-cells.js')));
    /* C1 (#74 B40.6): jelly on (the default), Cell shadows with offsets and Virus glow. The jelly glow
     * band has no u_glowShift, so in the PixiJS ordered mode the virus goes whole to its ordered slot
     * (_lmFgLab and _lmGlowFg of this frame; Cell.draw paints it, shifted glow included) when
     * _lmPixiVirusSlotSafe proves it; else, and outside the ordered mode, the frame stays on Canvas2D
     * (SHADOWS). A circle virus keeps the native u_glowShift (no slot). Also with a visible shadow. */
    {
        const vd = gatePage(true), vpg = gatePages.get(vd)!, ms = vpg.ctx.defaultmapsettings as Record<string, unknown>;
        Object.assign(ms, { showCellShadows: true, virusGlow: true, jellyPhisycs: true, virusSpikes: false });
        vpg.ctx.defaultSettings = { cellShadowOffsetX: 4, cellShadowOffsetY: -5, cellShadowColor: 'rgba(0,0,0,0)', virusGlowSize: 15, virusStrokeSize: 6 };
        let shColour = false;
        vd._lmShadowSeen = (virus?: boolean) => (virus ? true : shColour);
        vd._jellyFrameId = 7;
        const pts = [{ x: 0, y: -100 }, { x: 87, y: 50 }, { x: -87, y: 50 }];
        const vir = { id: 1, isVirus: true, x: 0, y: 0, size: 100, points: pts, _jellyFrameId: 7, _lmFgLab: 0, _lmGlowFg: 0, targetNick: '' };
        const S = glwIds.GLW.SHADOWS;
        const vrun = (ord: boolean): string => { vd._lmPxOrd = ord; vir._lmFgLab = vir._lmGlowFg = 0; return run(vd, [vir]); };
        const stamped = () => vir._lmFgLab === vd._glSkinFrame && vir._lmGlowFg === vd._glSkinFrame;
        const slotOrd = vrun(true), slotStamped = stamped();
        const plain = vrun(false), plainStamped = vir._lmFgLab !== 0 || vir._lmGlowFg !== 0;
        vir._jellyFrameId = 6;
        const stale = vrun(true);
        vir._jellyFrameId = 7;
        (vpg.ctx.defaultSettings as Record<string, unknown>).cellShadowOffsetX = 40;
        const far = vrun(true);
        (vpg.ctx.defaultSettings as Record<string, unknown>).cellShadowOffsetX = 4;
        shColour = true;
        const visible = vrun(true), visibleStamped = stamped();
        shColour = false;
        ms.jellyPhisycs = false;
        const circle = vrun(true), circleStamped = vir._lmFgLab !== 0 || vir._lmGlowFg !== 0;
        ms.jellyPhisycs = true;
        const got = [slotOrd, slotStamped, plain, plainStamped, stale, far, visible, visibleStamped, circle, circleStamped].join(' | ');
        check('C1 (B40.6): ordered PixiJS, jelly on, shifted virus glow: the virus goes to its ordered slot (this frame\'s _lmFgLab / _lmGlowFg), not the whole frame to Canvas2D',
            slotOrd === 'true ' + glwIds.GLW.WEBGL && slotStamped, got);
        check('C1 (B40.6): outside the ordered mode, or when _lmPixiVirusSlotSafe refuses (points of an earlier frame, offset over 32 px), the frame stays on Canvas2D (SHADOWS), no stamp outside the ordered mode',
            plain === 'false ' + S && !plainStamped && stale === 'false ' + S && far === 'false ' + S, got);
        check('C1 (B40.6): with a visible cell shadow too the jelly virus takes its slot; a circle virus stays native (u_glowShift, no slot)',
            visible === 'true ' + glwIds.GLW.WEBGL && visibleStamped && circle === 'true ' + glwIds.GLW.WEBGL && !circleStamped, got);
    }
}
/* what render-webgl-shaders.js held before POSTR-RETIRE-A split it: the GLSL (render-pixi-glsl.js), the skin
 * pipeline (render-pixi-skin-gpu.js), the FX picture sprites, removed-cell FX and polygon shadows (render-2d-pixi-ctx,
 * -removed, -draw) and the grid uniforms (render-pixi-world.js) */
const SHADERS_SPLIT = (): string => ['render-pixi-glsl.js', 'render-pixi-skin-gpu.js', 'render-2d-pixi-ctx.js', 'render-2d-pixi-removed.js', 'render-2d-pixi-draw.js', 'render-pixi-world.js']
    .map((f) => R('LMexpress/engine/core/render/' + f)).join('\n');
const shadersSrc = SHADERS_SPLIT();
/* a canvas's listeners of kind k called, as the browser does */
const fire = (c: ElNode, k: string): void => (c.listeners[k] || []).forEach((f) => f({ preventDefault() { } }));
/* a page before the PixiJS adoption: the Canvas2D painters draw on #canvas, its layers set up by
 * setCanvas (_lmPixiLayers); no WebGL context of the page (the custom WebGL renderers, the main one
 * and gridGl, are retired, #74 R). lost: the contexts a loseContext let go (none expected) */
function webglPage(query?: string, settings?: Record<string, unknown>): WebglPageHandle {
    const pg = page(query || '', makeStorage(), settings);
    const D = pg.dr, calls: string[] = [], lost: string[] = [];
    D.canvas = pg.main;
    D._lmPixiLayers = true;
    D.glSkinArray = { id: 'skins of a context that went away' };
    D._lmGlSkinRelease = function (this: DrawRenderMock) { calls.push('skinRelease'); this.glSkinArray = null; };
    D._lmPixiBuild = (P: PixiStateMock) => { calls.push('build'); P.parts = [{ visible: true }]; };
    (['initWebGL', 'initGridWebGL', 'initOverlayCanvas', 'resizeCanvas', '_lmPixiResize'] as const).forEach((k) => { D[k] = () => calls.push(k); });
    const starts: number[] = [];
    D._lmPixiStart = function (this: DrawRenderMock) { starts.push(1); this._lmPixiWait!.state = 'loading'; };
    return { pg, D, calls, lost, starts, notes: pg.notes };
}
let w = webglPage('');
w.D._lmPixiTick(1032);
let W = w.D._lmPixiWait!;
w.D._lmPixiTick(1040);
check('the PixiJS canvas added hidden (taps pass) and loaded once',
    W && w.starts.length === 1 && W.state === 'loading' && /display:none/.test(W.canvas.style.cssText) && /pointer-events:none/.test(W.canvas.style.cssText) &&
    w.D.glCanvas !== W.canvas && !w.D._lmPixi);
/* PM-5: no WebGL2 (old iOS / Android, WebGL1 only or none): no PixiJS WebGL context was lost before; a
 * scratch canvas asked once; the PixiJS canvas backend is given instead (#74 B6) */
{
    const pn = page('', makeStorage()), Dn = pn.dr, probes: Array<string | undefined> = [];
    let starts = 0;
    pn.ctx.document.createElement = (tag: string) => { const e = el(tag); e.getContext = (k?: string) => { probes.push(k); return null; }; return e; };
    Dn.canvas = pn.main;
    Dn._lmPixiStart = function (this: DrawRenderMock) { starts++; this._lmPixiWait!.state = 'loading'; };
    for (let t = 0; t < 5; t++) Dn._lmPixiTick(t * 16);
    check('PM-5: no WebGL2: the PixiJS canvas backend loaded once on a canvas of its own (no WebGL2 backend tried); WebGL2 asked of a scratch canvas once per page',
        starts === 1 && !!Dn._lmPixiWait && Dn._lmPixiWait.kind === 'canvas' && pn.parent.children.length === 2 && probes.join() === 'webgl2' &&
        JSON.stringify(Dn._lmPixiChain()) === '["canvas"]', probes.join());
}
{
    const pn = page('', makeStorage()), Dn = pn.dr, probes: Array<string | undefined> = [];
    let starts = 0;
    pn.ctx.document.createElement = (tag: string) => { const e = el(tag); e.getContext = (k?: string) => { probes.push(k); return null; }; return e; };
    Dn.canvas = pn.main;
    Dn._lmPixiStart = function (this: DrawRenderMock) { starts++; this._lmPixiWait!.state = 'loading'; };
    Dn._lmGlLost = true;
    Dn._lmPixiTick(100);
    check('PM-5: a PixiJS WebGL context lost since (_lmGlLost): PixiJS WebGL2 loads again (no scratch canvas asked)',
        starts === 1 && !!Dn._lmPixiWait && Dn._lmPixiWait.kind === 'webgl' && probes.length === 0);
}
/* its init done: the next frame start adopts it */
W.renderer = { gl: { isContextLost: () => false }, render() { }, resize() { }, destroy() { } };
W.state = 'made';
w.D._lmPixiTick(1048);
const D = w.D, P = D._lmPixi!;
check('adopted at a frame start: PixiJS is glCanvas (shown), the stage built, the layers set up, this frame drawn by it; no WebGL context retired (none is made, #74 R)',
    P === W && P.state === 'ready' && D.glCanvas === W.canvas && D.pixiCanvas === W.canvas && W.canvas.style.display === '' && !D._lmPixiWait &&
    !D.gl && !w.lost.length && w.pg.parent.children.length === 2 &&
    w.calls[0] === 'build' && w.calls.indexOf('skinRelease') < 0 && w.calls.indexOf('initOverlayCanvas') > 0 && w.calls.indexOf('initWebGL') < 0 && P.parts.every((m) => !m.visible),
    w.calls.join());
check('adopted: the caches of what lived in a GPU context (skins, labels) start empty',
    D.glSkinArray === null && D._lmSkinPut === null && D._lmTextAtlas === null && D.glTextCache instanceof w.pg.ctx.Map);
/* PM-1: adopting PixiJS is not a loss of the renderer: no Canvas2D frames */
check('PM-1: adopting PixiJS: not taken as a loss of the renderer, no Canvas2D frames',
    !D._lmGlLost && D._gpuSceneActive === undefined, String(D._lmGlLost));

/* the gate reasons and the GLW ids */
const glw = vm.runInNewContext('({' + init.slice(init.indexOf('        GLW: {'), init.indexOf('        _lmNoGL(why) {')) + '})') as { GLW: Record<string, number>; GLW_IDS: string[] };
check('GLW: PIXI_LOADING, PIXI, PIXI_TODO named (pixiLoading, pixi, pixiTodo), every id one name',
    glw.GLW_IDS[glw.GLW.PIXI_LOADING] === 'pixiLoading' && glw.GLW_IDS[glw.GLW.PIXI] === 'pixi' && glw.GLW_IDS[glw.GLW.PIXI_TODO] === 'pixiTodo' &&
    Object.keys(glw.GLW).every((k) => typeof glw.GLW_IDS[glw.GLW[k]] === 'string') && new Set(glw.GLW_IDS).size === glw.GLW_IDS.length && glw.GLW_IDS.length <= 31);
D.GLW = glw.GLW;
P.state = 'loading';
check('gate: loading -> pixiLoading', D._lmPixiCan() === glw.GLW.PIXI_LOADING);
P.state = 'ready';
check('gate: ready without the body mesh -> notReady', D._lmPixiCan() === glw.GLW.NOT_READY);
P.cells = {};
check('gate: ready -> 0 (the rules of canUseWebGLScene decide)', D._lmPixiCan() === 0);
P.lost = true;
check('gate: context lost -> contextLost', D._lmPixiCan() === glw.GLW.LOST);
P.lost = false;
P.parts = [{ visible: true }, { visible: true }];
D._lmPixiTick(1064);
check('frame start: every layer hidden until drawn', P.parts.every((m) => !m.visible));

/* present: #canvas through the bridge only while PixiJS draws */
const renders: Array<string | { container?: unknown; clear?: boolean }> = [];
P.renderer = { render: (o?: unknown) => renders.push(o as { container?: unknown; clear?: boolean }), resize() { } };
P.bridge = { sprite: { visible: true } };
D._lmPixiBridgeSync = () => renders.push('sync');
D.canvas = w.pg.main;
P.state = 'loading';
D._lmPixiPresent();
check('present while loading: nothing drawn, #canvas shown as it is', renders.length === 0 && D.canvas.style.filter === '');
P.state = 'ready';
/* (a frame that drew on #canvas) */
P.ink = 3;
D._lmPixiPresent();
check('present when ready: bridge then one stage render; #canvas seen through the bridge (filter opacity(0), taps kept)',
    renders.length === 2 && renders[0] === 'sync' && typeof renders[1] === 'object' && renders[1].container === P.stage && renders[1].clear === true && D.canvas.style.filter === 'opacity(0)');
P.state = 'adopting';
D._lmPixiPresent();
check('present while PixiJS does not draw (not ready): #canvas shown again for the Canvas2D painters', renders.length === 2 && D.canvas.style.filter === '');
P.state = 'ready';
P.ink = 0;
D._lmPixiPresent();
check('present of a frame that drew nothing on #canvas (it is cleared at the frame start): no upload, the bridge hidden, one stage render',
    renders.length === 3 && typeof renders[2] === 'object' && renders[2].container === P.stage && P.bridge.sprite.visible === false && D.canvas.style.filter === 'opacity(0)');

/* the #canvas counter: a drawImage of an off-screen cell (P.inkClip) that covers no canvas pixel is
 * not ink; anything that may reach the canvas still is (part inside, shadow, rotation, other calls) */
{
    const IP: Partial<PixiStateMock> = {}, M = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 };
    const ic: ElCtxMock & { drawImage: (...a: unknown[]) => unknown; fill: () => void } = {
        shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, globalCompositeOperation: 'source-over', filter: 'none',
        getTransform: () => M, drawImage() { }, fill() { }
    };
    const cv = { width: 200, height: 100, getContext: () => ic };
    ic.canvas = cv;
    D._lmPixiInk.call(Object.assign(Object.create(D), { canvas: cv }) as DrawRenderMock, IP);
    const img = { width: 10, height: 10 };
    const ink = (fn: () => void): string => { IP.ink = 0; IP.inkOff = 0; fn(); return String(IP.ink) + '/' + String(IP.inkOff); };
    const res = [
        ink(() => { IP.inkClip = true; ic.drawImage(img, -20, 5, 10, 10); }),
        ink(() => { IP.inkClip = false; ic.drawImage(img, -20, 5, 10, 10); }),
        ink(() => { IP.inkClip = true; ic.drawImage(img, -8, 5, 10, 10); }),
        ink(() => { IP.inkClip = true; ic.drawImage(img, 101, 5); }),
        ink(() => { IP.inkClip = true; ic.drawImage(img, 0, 0, 10, 10, 50, 51, 10, 10); }),
        ink(() => { IP.inkClip = true; ic.drawImage(img, -12, 5, 10, 10); }),
        ink(() => { IP.inkClip = true; ic.shadowBlur = 4; ic.drawImage(img, -12, 5, 10, 10); ic.shadowBlur = 0; }),
        ink(() => { IP.inkClip = true; ic.shadowBlur = 4; ic.drawImage(img, -20, 5, 10, 10); ic.shadowBlur = 0; }),
        ink(() => { IP.inkClip = true; ic.shadowOffsetX = 30; ic.drawImage(img, -20, 5, 10, 10); ic.shadowOffsetX = 0; }),
        ink(() => { IP.inkClip = true; ic.globalCompositeOperation = 'copy'; ic.drawImage(img, -20, 5, 10, 10); ic.globalCompositeOperation = 'source-over'; }),
        ink(() => { IP.inkClip = true; M.c = 4; ic.drawImage(img, -20, 5, 10, 10); M.c = 0; }),
        ink(() => { IP.inkClip = true; ic.fill(); })
    ].join(' ');
    check('#canvas ink: a drawImage off the canvas while P.inkClip is not counted; partly inside, without the flag, a shadow or composite reaching it, a rotation onto it, a fill are',
        res === '0/1 1/0 1/0 0/1 0/1 0/1 1/0 0/1 1/0 1/0 1/0 1/0', res);
}
/* the transform read once per change (the calls that change it are counted), and a drawImage found off
 * the canvas is not made when its source cannot throw (a canvas with pixels, a decoded image) */
{
    const IP: Partial<PixiStateMock> = {};
    let M: Record<string, number> = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }, reads = 0;
    const stack: Array<Record<string, number>> = [], drawn: string[] = [];
    const ic: ElCtxMock & { drawImage: (...a: unknown[]) => unknown; fill: () => void; setTransform: (...a: unknown[]) => void; resetTransform: () => void; transform: () => void; translate: (x: number, y: number) => void; scale: () => void; rotate: () => void; save: () => void; restore: () => void } = {
        shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, globalCompositeOperation: 'source-over', filter: 'none',
        getTransform: () => (reads++, M), drawImage: (i: unknown) => drawn.push((i as { id: string }).id), fill() { },
        setTransform: (a: unknown, b?: unknown, c?: unknown, d?: unknown, e?: unknown, f?: unknown) => { M = { a: a as number, b: b as number, c: c as number, d: d as number, e: e as number, f: f as number }; }, resetTransform: () => { M = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
        transform() { }, translate: (x: number, y: number) => { M = Object.assign({}, M, { e: M.e + M.a * x, f: M.f + M.d * y }); }, scale() { }, rotate() { },
        save: () => stack.push(M), restore: () => { if (stack.length) M = stack.pop()!; }
    };
    const cv = { width: 200, height: 100, getContext: () => ic };
    ic.canvas = cv;
    const D2 = Object.assign(Object.create(D), { canvas: cv }) as DrawRenderMock;
    D2._lmPixiInk(IP);
    class Cv { width: number; height: number; id: string; constructor(w: number, h: number, id: string) { this.width = w; this.height = h; this.id = id; } }
    const win = w.pg.win, had = win.HTMLCanvasElement;
    win.HTMLCanvasElement = Cv;
    const img = new Cv(10, 10, 'c'), empty = new Cv(0, 10, 'e'), plain = { width: 10, height: 10, id: 'p' };
    const ink = (fn: () => void): string => { IP.ink = 0; IP.inkOff = 0; IP.inkClip = true; fn(); IP.inkClip = false; return String(IP.ink) + '/' + String(IP.inkOff); };
    const res = [
        ink(() => { ic.drawImage(img, -20, 5, 10, 10); ic.drawImage(img, -30, 5, 10, 10); ic.drawImage(img, 120, 5, 10, 10); }),
        /* (a translate: read again; save / restore without a change in between: the same) */
        ink(() => { ic.translate(30, 0); ic.drawImage(img, -20, 5, 10, 10); ic.save(); ic.restore(); ic.drawImage(img, -45, 5, 10, 10); }),
        /* (a restore after a change: read again, back where save was) */
        ink(() => { ic.save(); ic.setTransform(1, 0, 0, 1, 0, 0); ic.drawImage(img, -20, 5, 10, 10); ic.restore(); ic.drawImage(img, -20, 5, 10, 10); }),
        /* (the canvas a new size: read again) */
        ink(() => { cv.width = 300; ic.drawImage(img, -45, 5, 10, 10); cv.width = 200; }),
        /* (a source that would throw, or of another kind: drawn) */
        ink(() => { ic.drawImage(empty, -45, 5, 10, 10); ic.drawImage(plain, -45, 5, 10, 10); })
    ].join(' ');
    const r1 = reads;
    IP.inkClip = true;
    reads = 0;
    D2._lmPixiFrameStart.call(Object.assign(Object.create(D2), { _lmPixi: Object.assign(IP, { parts: [] }) }));
    IP.inkClip = true;
    ic.drawImage(img, -45, 5, 10, 10);
    IP.inkClip = false;
    win.HTMLCanvasElement = had;
    check('#canvas ink: the transform read once per change (translate, setTransform, a restore after a change, a new canvas size, a new frame), not per drawImage; off-canvas canvases with pixels not drawn, a 0-size canvas and other sources still drawn',
        res === '0/3 1/1 1/1 0/1 0/2' && r1 === 6 && reads === 1 && drawn.join() === 'c,c,e,p', res + ' reads ' + r1 + '/' + reads + ' drawn ' + drawn.join());
}

/* PixiJS let go: another backend chosen, a lost context not restored, a failed adoption */
function adopted(settings?: Record<string, unknown>): WebglPageHandle {
    const a = webglPage('', settings);
    a.D._lmPixiTick(0);
    a.D._lmPixiWait!.renderer = { gl: { isContextLost: () => false }, render() { }, resize() { }, destroy: () => a.calls.push('destroy') };
    /* (the library loaded: a failure is the backend's, _lmPixiFailStep) */
    a.D._lmPixiWait!.libOk = true;
    a.D._lmPixiWait!.state = 'made';
    a.D._lmPixiTick(16);
    a.calls.length = 0;
    return a;
}
/* PX-ADOPT-TRANSACTION: the candidate is checked first (its context, its canvas beside #canvas); then
 * it owns the failure before the caches are reset, and it is shown and ready only after its stage
 * and size. A failure: _lmPixiFail (the failure chain, the Canvas2D painters
 * meanwhile), never the custom WebGL renderer */
{
    const realResize = page('', makeStorage()).dr._lmPixiResize!;
    for (const mode of ['ok', 'lost', 'detached', 'cache', 'build', 'resize', 'lostDuring']) {
        const a = webglPage('');
        a.D._lmPixiTick(0);
        const Wa = a.D._lmPixiWait!;
        let destroyed = 0, glLost = mode === 'lost', hiddenBuild = false, inBuild = false, failAt = '';
        Wa.renderer = { gl: { isContextLost: () => glLost }, destroy() { destroyed++; }, render() { },
            resize() { if (mode === 'resize') throw new Error('resize failure'); } };
        Wa.state = 'made';
        if (mode === 'detached') a.pg.parent.removeChild(Wa.canvas);
        if (mode === 'cache') a.D._lmPixiCachesReset = () => { throw new Error('cache reset'); };
        const build = a.D._lmPixiBuild!;
        a.D._lmPixiBuild = (P: PixiStateMock) => {
            hiddenBuild = P.state === 'adopting' && a.D._lmPixi === P && P.canvas.style.display === 'none';
            inBuild = true;
            if (mode === 'build') throw new Error('build failure');
            build(P);
            if (mode === 'lostDuring') glLost = true;
        };
        a.D._lmPixiResize = realResize;
        a.D.canvasWidth = 640; a.D.canvasHeight = 400; a.D.dpr = 1;
        const fail = a.D._lmPixiFail;
        a.D._lmPixiFail = function (this: DrawRenderMock, e: unknown) { failAt = Wa.state + '/' + Wa.canvas.style.display; return fail.call(this, e); };
        a.D._lmPixiTick(16);
        const info = JSON.stringify({ destroyed, hiddenBuild, inBuild, failAt, state: Wa.state, calls: a.calls, lost: a.lost });
        if (mode === 'ok') {
            check('PX-ADOPT-TRANSACTION: adopted hidden and not ready while its stage is built, then ready and shown (size as asked)',
                a.D._lmPixi === Wa && Wa.state === 'ready' && Wa.canvas.style.display === '' && hiddenBuild && !failAt && Wa.w === 640 &&
                !a.lost.length && a.calls.indexOf('skinRelease') < 0, info);
            continue;
        }
        const preflight = mode === 'lost' || mode === 'detached';
        const base = !a.D._lmPixi && !a.D._lmPixiWait && Wa.state === 'failed' && destroyed === 1 && !Wa.canvas.parentNode && a.D._lmPixiOff === true;
        check('PX-ADOPT-TRANSACTION: ' + mode + (preflight ? ': the candidate let go, nothing reset' : ': no throw escapes, the Canvas2D painters draw (no custom WebGL renderer set up)'),
            base && !a.lost.length && a.calls.indexOf('initWebGL') < 0 && a.calls.indexOf('initGridWebGL') < 0 && (preflight ?
                !inBuild && a.calls.indexOf('skinRelease') < 0 :
                failAt === 'adopting/none' && (mode === 'cache' ? !inBuild : hiddenBuild)), info);
    }
}
/* PX-ADOPT-TRANSACTION: a resize outside the adoption (window, phone, settings) that throws: PixiJS
 * let go with the sizes it had, never kept at sizes it does not have; a good one is recorded */
{
    const p = page('?renderer=pixi', makeStorage()), D = p.dr;
    D.canvas = p.main;
    const c = p.parent.appendChild(el('canvas'));
    let bad = true;
    const P = { state: 'ready', canvas: c, parts: [], w: 1, h: 1, res: 1,
        renderer: { render() { }, resize() { if (bad) throw new Error('device resize'); }, destroy() { } } } as unknown as PixiStateMock;
    D._lmPixi = P;
    D.glCanvas = c; D.canvasWidth = 640; D.canvasHeight = 400; D.dpr = 1;
    const calls: string[] = [];
    (['initWebGL', 'initGridWebGL', 'initOverlayCanvas', 'resizeCanvas'] as const).forEach((k) => { D[k] = () => calls.push(k); });
    bad = false;
    D._lmPixiResize!();
    const okSize = P.w === 640 && P.h === 400 && D._lmPixi === P;
    bad = true;
    D.canvasWidth = 800;
    D._lmPixiResize!();
    check('PX-ADOPT-TRANSACTION: a resize outside the adoption: recorded when done; one that throws lets PixiJS go (sizes not recorded), the Canvas2D painters draw (no custom WebGL renderer)',
        okSize && !D._lmPixi && P.w === 640 && !c.parentNode && calls.join() === '',
        JSON.stringify({ okSize, w: P.w, calls }));
}
/* the renderer setting changed on the page (app-menu.js: lmRenderBackendPref(true), _lmPixiSettingChanged) */
const setRb = (h: WebglPageHandle, v: string): void => {
    h.pg.ctx.defaultmapsettings.renderBackend = v;
    vm.runInContext('lmRenderBackendPref(true)', h.pg.ctx);
    h.D._lmPixiSettingChanged();
};
let b = adopted();
let bc = b.D.pixiCanvas!;
setRb(b, 'webgl');
b.D._lmPixiTick(32);
check('R: the renderer setting changed to webgl (PixiJS WebGL2 as auto): the PixiJS that draws is kept', b.D._lmPixi && b.D.pixiCanvas === bc && b.calls.length === 0, b.calls.join());
setRb(b, 'canvas');
b.D._lmPixiTick(48);
check('R: the renderer setting changed to canvas: at the next frame PixiJS WebGL2 goes (skins freed, renderer destroyed, canvas removed) and the canvas backend loads on a canvas of its own; no custom WebGL renderer, no reload',
    !b.D._lmPixi && !b.D.pixiCanvas && !bc.parentNode && b.calls.join() === 'skinRelease,destroy' && !!b.D._lmPixiWait && b.D._lmPixiWait.kind === 'canvas' &&
    b.starts.length === 2 && b.notes.length === 0, b.calls.join());
setRb(b, 'auto');
b.D._lmPixiTick(64);
check('R: switched back to auto before the canvas backend was adopted: that candidate let go, PixiJS WebGL2 loads again',
    !!b.D._lmPixiWait && b.D._lmPixiWait.kind === 'webgl' && b.starts.length === 3);

b = adopted();
b.D._lmPixi!.lost = true;
for (let t = 1000; t <= 5900; t += 100) b.D._lmPixiTick(t);
check('context lost: frames wait for its restore (Canvas2D meanwhile)', b.D._lmPixi && b.calls.indexOf('initWebGL') < 0);
/* a phone app in the background: no frames for a minute, then back */
b.D._lmPixiTick(65000);
b.D._lmPixiTick(65100);
check('time without frames (app or tab in the background) is not counted', b.D._lmPixi && b.calls.indexOf('initWebGL') < 0);
b.D._lmPixi!.lost = false;
b.D._lmPixiTick(65200);
b.D._lmPixi!.lost = true;
for (let t = 65300; t <= 70400; t += 100) b.D._lmPixiTick(t);
check('lost and not restored within 5 s of frames: let go, the Canvas2D painters draw (no custom WebGL renderer), one console note (made again once)',
    !b.D._lmPixi && b.calls.indexOf('initWebGL') < 0 && b.notes.length === 1 && /not available, Canvas2D draws: WebGL context lost and not restored \(made again once\)/.test(b.notes[0]), b.notes.join(' | '));
b.D._lmPixiTick(70500);
const lostWait = !b.D._lmPixiWait && !b.D._lmPixi;
b.D._lmPixiTick(72600);
check('made again on a fresh canvas the retry time of frames later, the same backend', lostWait && !!b.D._lmPixiWait && b.D._lmPixiWait.kind === 'webgl' && b.starts.length === 2);

/* PX-2: PixiJS let go after it drew (another backend chosen): nothing of it is left for the Canvas2D
 * painters or the next backend (the #canvas counter wrappers, the stage, skin layers and upload program
 * of its context, label atlas state) */
b = adopted();
{
    const ctx2d = b.D.canvas!.getContext('2d')!, protoFill = ctx2d.fill, P2 = b.D._lmPixi!;
    b.D._lmPixiInk(P2);
    const wrapped = ctx2d.fill !== protoFill && ctx2d._lmPxInk === true;
    P2.stage = { destroy: (o?: unknown) => b.calls.push('stage ' + JSON.stringify(o)) };
    b.D.glSkinMap = { k: 3 }; b.D._lmSkinPut = {}; b.D._lmSkinPutGl = {}; b.D._lmTextAtlasOff = true; b.D._lmTextAtlas = {};
    setRb(b, 'canvas');
    b.D._lmPixiTick(32);
    check('PixiJS WebGL2 let go: #canvas 2D methods unwrapped, the stage destroyed, skin layers / upload program / label atlas of the PixiJS context gone',
        wrapped && ctx2d.fill === protoFill && !Object.prototype.hasOwnProperty.call(ctx2d, 'fill') && !ctx2d._lmPxInk &&
        b.calls.indexOf('stage {"children":true}') >= 0 && JSON.stringify(b.D.glSkinMap) === '{}' && b.D._lmSkinPut === null && b.D._lmSkinPutGl === null &&
        (b.D._lmTextAtlasOff as boolean) === false && b.D._lmTextAtlas === null && b.calls.indexOf('initWebGL') < 0, b.calls.join());
}

/* PX-3: a canvas a module puts right after #canvas at its z-index (Practice, Replay Studio overlays) is
 * shown in the stage above the #canvas bridge and under the cells, as with WebGL (above gridCanvas and
 * #canvas, under glCanvas); PixiJS's grid, food and sectors no longer cover it */
b = adopted();
{
    const P3 = b.D._lmPixi!, ups: Array<string | undefined> = [];
    class CanvasSourceMock { resource!: ElNode; constructor(o: Record<string, unknown>) { Object.assign(this, o); } update() { ups.push(this.resource.id); } }
    class TextureMock { source: unknown; dead?: boolean; destroyed?: boolean; constructor(o: { source: unknown }) { this.source = o.source; } destroy() { this.dead = this.destroyed = true; } }
    class SpriteMock { texture: unknown; parent: unknown; visible: boolean; destroyed?: boolean; constructor(t: unknown) { this.texture = t; this.parent = null; this.visible = true; } destroy() { this.destroyed = true; } }
    b.pg.win.PIXI = {
        CanvasSource: CanvasSourceMock,
        Texture: TextureMock,
        Sprite: SpriteMock
    };
    const layer = { children: [] as Array<Record<string, unknown>>, getChildIndex(c: Record<string, unknown>) { return this.children.indexOf(c); },
        addChildAt(c: Record<string, unknown>, i: number) { c.parent = this; this.children.splice(i, 0, c); return c; }, removeChild(c: Record<string, unknown>) { this.children.splice(this.children.indexOf(c), 1); c.parent = null; } };
    P3.layers = { bridge: layer };
    P3.bridge = { sprite: { parent: layer, visible: false } };
    layer.children.push(P3.bridge.sprite);
    P3.renderer!.render = () => { };
    b.D.canvasWidth = 800; b.D.canvasHeight = 600;
    b.D.canvas!.style.zIndex = '12';
    const parent = b.pg.parent, ov = el('canvas'), other = el('canvas');
    ov.id = 'lm-pr-overlay'; ov.width = 1600; ov.height = 1200; ov.style.zIndex = '12';
    other.id = 'x'; other.width = 10; other.height = 10; other.style.zIndex = '30';
    /* after #canvas: the overlay, then a canvas at another z */
    parent.children.splice(parent.children.indexOf(b.D.canvas!) + 1, 0, ov, other);
    ov.parentNode = other.parentNode = parent;
    parent.children.forEach((c, i) => { c.nextElementSibling = parent.children[i + 1] || null; });
    b.D._lmPixiPresent();
    const E = P3.extras && P3.extras.get(ov);
    const exTex = E && E.tex, exSp = E && E.sprite;
    check('PX-3: the Practice / Replay Studio overlay canvas shown in the stage right above the #canvas bridge (under the cells), uploaded, its element opacity(0); a canvas at another z left alone',
        !!E && layer.children[1] === E.sprite && E.sprite.visible && ups.join() === 'lm-pr-overlay' && ov.style.filter === 'opacity(0)' && P3.extras!.size === 1 && other.style.filter === '');
    /* the module removes its overlay (Practice ends) */
    parent.children.splice(parent.children.indexOf(ov), 1); ov.parentNode = null;
    parent.children.forEach((c, i) => { c.nextElementSibling = parent.children[i + 1] || null; });
    b.D._lmPixiPresent();
    check('PX-3: an overlay that left the page leaves the stage (its texture freed, its element as it was)', P3.extras!.size === 0 && layer.children.length === 1 && exTex!.dead === true && exSp!.destroyed === true && ov.style.filter === '');
    parent.children.splice(parent.children.indexOf(b.D.canvas!) + 1, 0, ov); ov.parentNode = parent;
    parent.children.forEach((c, i) => { c.nextElementSibling = parent.children[i + 1] || null; });
    b.D._lmPixiPresent();
    setRb(b, 'canvas');
    b.D._lmPixiTick(48);
    check('PX-3: PixiJS WebGL2 let go (another backend chosen): the overlay element shown again', ov.style.filter === '' && !b.D._lmPixi);
}

/* PX-4: every food list of a frame shows: with multibox food the units' pellets, then a not yet verified
 * unit's draw-only list (two lists that are not LM.food); gridGl drew each at once */
b = adopted();
{
    const P4 = b.D._lmPixi!, mk = () => ({ S: { n: 0, data: null as Float32Array | null }, buf: { data: null as Float32Array | null, update() { } }, geom: { instanceCount: 0 }, mesh: { visible: false } });
    P4.food = [mk(), mk()];
    P4.canvas.width = 1000;
    P4.foodU = { uniforms: { u_viewCenter: [0, 0], u_viewScale: [0, 0] }, update() { } };
    Object.assign(b.D, { canvasWidth: 1000, canvasHeight: 500, scale: 1, camX: 0, camY: 0 });
    b.D._lmPixiFoodMesh = () => mk();
    const LMfood: unknown[] = [];
    b.D._lmFoodPrep = (list: unknown) => { b.D._lmFoodMain = list === LMfood; return { list }; };
    b.D._lmFoodFill = (T: unknown, S: unknown) => { const sr = S as { n: number; data: Float32Array | null }; sr.n = (T as { list: unknown[] }).list.length; sr.data = new Float32Array(sr.n * 7); return true; };
    const shown = () => P4.food!.reduce((n, F) => n + (F.mesh.visible ? F.geom.instanceCount : 0), 0);
    b.D.drawPixiFood(new Array(900).fill(0));
    b.D.drawPixiFood(new Array(12).fill(0));
    const f1 = shown();
    P4.parts = P4.food!.map((F) => F.mesh);
    b.D._lmPixiTick(40);
    b.D.drawPixiFood(new Array(900).fill(0));
    b.D.drawPixiFood(new Array(12).fill(0));
    check('PX-4: two food lists that are not LM.food in a frame: both drawn (900 + 12 pellets), again in the next frame (no mesh more)',
        f1 === 912 && shown() === 912 && P4.food!.length === 3, f1 + ' / ' + shown() + ' / ' + P4.food!.length);
}

/* PX-5: a shader PixiJS cannot link (it only logs and draws nothing): let go at once, the Canvas2D painters from the next frame */
b = adopted();
{
    const P5 = b.D._lmPixi!, gl = { LINK_STATUS: 0x8B82, isContextLost: () => false, linkProgram(_p: { ok?: boolean }) { }, getProgramParameter: (p: { ok?: boolean }) => p.ok, getProgramInfoLog: () => 'ERROR: 0:12: syntax error' };
    P5.gl = gl;
    P5.bridge = { sprite: { visible: false } };
    P5.renderer!.render = () => { gl.linkProgram({ ok: true }); gl.linkProgram({ ok: false }); };
    if (typeof b.D._lmPixiLinkWatch === 'function') b.D._lmPixiLinkWatch(P5);
    b.D._lmPixiPresent();
    check('PX-5: a PixiJS shader that does not link: fails fast on the first error (the Canvas2D painters, no custom WebGL renderer), one console note naming it',
        !b.D._lmPixi && b.calls.indexOf('initWebGL') < 0 && b.notes.length === 1 && /shader link failed: ERROR: 0:12/.test(b.notes[0]), b.notes.join(' | '));
}

/* PX-6: the canvas of an ordered-mode slot follows the box it needs: one made full screen (a chat line not
 * laid out yet) is made small again, so the frames after it do not upload the whole screen; slots not
 * used for a while are let go */
{
    const p6 = page('', makeStorage()), D6 = p6.dr, made: Array<{ width: number; height: number; up?: number; dead?: boolean }> = [];
    class CanvasSource6 { width = 0; height = 0; up?: number; dead?: boolean; destroyed?: boolean; constructor(o: Record<string, unknown>) { Object.assign(this, o); made.push(this); } update() { this.up = this.width * this.height; } destroy() { this.dead = this.destroyed = true; } }
    class Texture6 { source: { destroy: () => void }; destroyed?: boolean; constructor(o: { source: { destroy: () => void } }) { this.source = o.source; } destroy(all?: boolean) { this.destroyed = true; if (all && this.source) this.source.destroy(); } }
    class Sprite6 { texture: Texture6; destroyed?: boolean; constructor(t: Texture6) { this.texture = t; } destroy() { this.destroyed = true; } }
    p6.win.PIXI = {
        CanvasSource: CanvasSource6,
        Texture: Texture6,
        Sprite: Sprite6
    };
    const cv6 = el('canvas'); cv6.width = 2160; cv6.height = 1080;
    const P6: PixiStateMock = { canvas: cv6, parts: [], textPool: { children: [], addChild() { }, removeChild() { } } };
    D6._lmPixi = P6;
    Object.assign(D6, { canvasWidth: 1080, canvasHeight: 540, scale: 1, _glSkinFrame: 1, _lmPixiOrdFlush() { }, _lmSpFxReach: () => 1,
        _lmLabelExt2D() { D6._lmExtW = 0; D6._lmExtH = 0; } });
    const pxO6 = { t: { a: 2, b: 0, c: 0, d: 2, e: 1080, f: 540 }, slotN: 0, px: 2 };
    D6._lmPxO = pxO6;
    const cell: { x: number; y: number; size: number; targetNick: string; lmChatLine: (() => { time: number }) | null; _lmChatAt: number; _lmChatW: number; _lmChatDy?: number; _lmChatH?: number } =
        { x: 0, y: 0, size: 40, targetNick: 'a', lmChatLine: () => ({ time: 5 }), _lmChatAt: 0, _lmChatW: 0 };
    D6._lmPixiSlotAdd(cell);
    const S = P6.slots![0], big = S.cw * S.ch;
    const unpaintedHidden = S.sprite.visible === false;
    let clears = 0;
    const wrapCtx = (slot: PixiSlotMock): void => {
        const raw = slot.ctx;
        if (!raw || raw._wrappedClear) return;
        raw._wrappedClear = true;
        const origClear = raw.clearRect.bind(raw);
        raw.clearRect = (...a: unknown[]) => { clears++; return origClear(...a); };
    };
    wrapCtx(S);
    D6._lmPixiSlotsSync(P6);
    check('PX-6 / B25: unpainted reserved slot stays hidden with zero clear or texture upload',
        unpaintedHidden && clears === 0 && !S.src.up);
    cell._lmChatAt = 5; cell._lmChatW = 60; cell._lmChatDy = -60; cell._lmChatH = 20;
    let up = 0;
    for (let f = 2; f < 5; f++) {
        pxO6.slotN = 0; D6._glSkinFrame = f;
        D6._lmPixiSlotAdd(cell);
        wrapCtx(S);
        const beforeClears = clears;
        const slotCtx1 = D6._lmPixiSlotOf(cell);
        const slotCtx2 = D6._lmPixiSlotOf(cell);
        if (!(slotCtx1 && slotCtx2 === slotCtx1 && S.sprite.visible === true && clears === beforeClears + 1)) {
            check('PX-6 / B25: first acquisition clears full backing once and exposes sprite', false);
        }
        D6._lmPixiSlotsSync(P6);
        up = S.src.up || 0;
    }
    check('PX-6: first acquisition clears once and a slot canvas made full screen shrinks for a small box',
        clears >= 3 && big >= 2160 * 1080 && S.cw * S.ch * 4 <= big && up === S.cw * S.ch && S.cw >= S.uw && S.ch >= S.uh,
        big + ' -> ' + S.cw + 'x' + S.ch + ' (box ' + S.uw + 'x' + S.uh + ')');
    /* B25: affine projection and current-frame vs stale dynamic jelly point expansion (without jellySync). */
    {
        const box = new Float64Array(4);
        let syncCalls = 0;
        const jCell = { x: 0, y: 0, size: 40, targetNick: '', points: [{ x: 300, y: 0 }, { x: -40, y: 20 }, { x: 0, y: -40 }],
            _jellyFrameId: 4, jellySync() { syncCalls++; return 3; } };
        D6._jellyFrameId = 4;
        const origJelly = p6.ctx.defaultmapsettings.jellyPhisycs;
        p6.ctx.defaultmapsettings.jellyPhisycs = true;
        const origT = pxO6.t;
        pxO6.t = { a: 0, b: 1, c: -1, d: 0, e: 1080, f: 540 };
        const affOk = D6._lmPixiSlotBounds(Object.assign({}, cell, { lmChatLine: null }), P6, pxO6, box) &&
            box[0] < 1080 && box[2] > 1080 && box[1] < 540 && box[3] > 540;
        pxO6.t = { a: 1, b: 0, c: 0, d: 1, e: 1080, f: 540 };
        D6._lmPixiSlotBounds(jCell, P6, pxO6, box);
        const curRight = box[2];
        jCell._jellyFrameId = 3;
        D6._lmPixiSlotBounds(jCell, P6, pxO6, box);
        const staleRight = box[2];
        pxO6.t = origT;
        p6.ctx.defaultmapsettings.jellyPhisycs = origJelly;
        check('PX-6 / B25: affine transform & current vs stale dynamic jelly points expand bounds without calling jellySync',
            affOk && syncCalls === 0 && curRight > staleRight + 100);
    }
    /* a second slot used once, then not for a long time: let go while S stays */
    pxO6.slotN = 1; D6._glSkinFrame = 9;
    const c2 = Object.assign({}, cell, { x: 100 });
    D6._lmPixiSlotAdd(c2);
    D6._lmPixiSlotOf(c2);
    D6._lmPixiSlotsSync(P6);
    const S2 = P6.slots![1], s2Src = S2.src, s2Tex = S2.sprite.texture as Texture6, s2Sp = S2.sprite as unknown as Sprite6;
    for (let f = 10; f < 400; f++) { pxO6.slotN = 0; D6._glSkinFrame = f; D6._lmPixiSlotAdd(cell); D6._lmPixiSlotOf(cell); D6._lmPixiSlotsSync(P6); }
    const keptActive = P6.slots!.length === 1 && s2Src.dead === true && s2Tex.destroyed === true && s2Sp.destroyed === true && P6.slots![0] === S;
    /* even with _lmPxO = null (no ordered pass for >300 frames), remaining stale trailing slots are still freed */
    delete D6._lmPxO;
    for (let f = 401; f < 750; f++) { D6._glSkinFrame = f; D6._lmPixiSlotsSync(P6); }
    check('PX-6: stale trailing slot is released after >300 idle frames (with and without _lmPxO)',
        keptActive && P6.slots!.length === 0 && S.src === null, keptActive + ' / len=' + P6.slots!.length);
}

/* PX-7: the textures of big pictures (a background or Dying Light scene, a fog pattern) shown once are let go */
{
    const p7 = page('', makeStorage()), D7 = p7.dr, made: Array<{ dead?: boolean }> = [];
    class ImageSource7 { style: Record<string, unknown> = {}; dead?: boolean; constructor(o: Record<string, unknown>) { Object.assign(this, o); made.push(this); } destroy() { this.dead = true; } }
    class Texture7 { source: ImageSource7; destroyed?: boolean; constructor(o: { source: ImageSource7 }) { this.source = o.source; } destroy(all?: boolean) { this.destroyed = true; if (all) this.source.destroy(); } }
    class Sprite7 { texture: Texture7; constructor(t: Texture7) { this.texture = t; } }
    class TilingSprite7 { texture: Texture7; constructor(o: { texture: Texture7 }) { this.texture = o.texture; } }
    p7.win.PIXI = { ImageSource: ImageSource7, Texture: Texture7, Sprite: Sprite7, TilingSprite: TilingSprite7 };
    const P7: PixiStateMock = { canvas: el('canvas'), parts: [] };
    D7._lmPixi = P7 as unknown as PixiStateMock;
    const Ly = { sprites: [], tiles: [], spriteN: 0, tileN: 0 }, pics: Array<{ naturalWidth: number; naturalHeight: number; width: number; height: number }> = [];
    for (let i = 0; i < 12; i++) {
        pics.push({ naturalWidth: 1920, naturalHeight: 1080, width: 1920, height: 1080 });
        D7._glSkinFrame = 10 * (i + 1);
        Ly.spriteN = 0;
        D7._lmPixiFxSprite(Ly, pics[i], false);
        if (typeof D7._lmPixiBigTexSweep === 'function') D7._lmPixiBigTexSweep(P7);
    }
    D7._glSkinFrame = 300;
    if (typeof D7._lmPixiBigTexSweep === 'function') D7._lmPixiBigTexSweep(P7);
    const kept = made.filter((s) => !s.dead).length;
    Ly.spriteN = 0;
    const again = D7._lmPixiFxSprite(Ly, pics[11], false);
    check('PX-7: 12 big pictures shown one after the other: the textures not drawn for 120 frames are destroyed (GPU memory freed); one drawn again is uploaded again',
        kept === 0 && made.length === 13 && again && again.texture.source === (made[12] as unknown), 'kept ' + kept + ' of ' + made.length);
}

/* PX-8: a restored PixiJS context may make the label atlas again (an atlas bank out of memory in the lost
 * context turned it off: labels then took their own textures, which send the frame to Canvas2D) */
b = adopted();
{
    const P8 = b.D._lmPixi!, c8 = P8.canvas;
    if (typeof b.D._lmPixiLossWatch === 'function') b.D._lmPixiLossWatch(P8);
    const fire8 = (k: string) => (c8.listeners[k] || []).forEach((f) => f({ preventDefault() { } }));
    fire8('webglcontextlost');
    b.D._lmTextAtlasOff = true;
    fire8('webglcontextrestored');
    check('PX-8: PixiJS context restored: the label atlas may be made again (_lmTextAtlasOff reset), not lost any more', (P8.lost as boolean) === false && (b.D._lmTextAtlasOff as boolean) === false && (b.D._lmGlLost as boolean) === false);
}

/* PX-9: Settings > Anti-aliasing under PixiJS: its context's state, not "reload" every time */
{
    const ms = R('LMexpress/engine/core/settings/render-backend-pref.js');
    const aaSrc = ms.slice(ms.indexOf('function lmGlAAState()'), ms.indexOf('function lmGlAAPending()'));
    const aaRun = (dr: Record<string, unknown>, want: boolean) => { const c = vm.createContext({ window: { drawRender: dr }, defaultmapsettings: { glAntialias: want } }); vm.runInContext(aaSrc, c); return vm.runInContext('lmGlAAState()', c); };
    const px = (aa: boolean, got: boolean) => ({ gl: null, _lmPixi: { renderer: {}, aa, aaGot: got } });
    const res = [aaRun(px(true, true), true), aaRun(px(true, true), false), aaRun(px(false, false), true), aaRun(px(true, false), true),
        aaRun({ gl: {}, _lmGlAA: true, _lmGlAAGot: true }, true), aaRun({ gl: null, _lmPixi: null }, true)].join(',');
    check('PX-9: Anti-aliasing with PixiJS: applied as made, reload when changed, refused when the GPU gave none; a drawRender.gl without PixiJS is no context (#74 R)',
        res === ',reload,reload,refused,reload,reload' && /P\.aa = aa;/.test(pinit) && /P\.aaGot = ca\.antialias/.test(pinit), res);
}

/* PX-10: the PixiJS library not loaded in 15 s (a request that stalls): let go, WebGL keeps drawing */
{
    const p10 = page('', makeStorage()), D10 = p10.dr, timers: Array<[() => void, number]> = [];
    p10.ctx.setTimeout = (f: (...a: unknown[]) => void, ms?: number) => { timers.push([f as () => void, ms || 0]); return timers.length; };
    p10.win._lmLoader = { load: () => new Promise(() => { }) };
    D10.canvas = p10.main;
    D10.gl = {};
    D10._lmPixiSetCanvas();
    const W10 = D10._lmPixiWait!;
    D10._lmPixiStart();
    timers.filter((t) => t[1] < 15000).forEach((t) => t[0]());
    const early = W10.state;
    timers.filter((t) => t[1] === 15000).forEach((t) => t[0]());
    check('PX-10: the PixiJS library not loaded within 15 s (request stalled): its canvas let go, not tried again on the page, one console note; WebGL untouched',
        early === 'loading' && W10.state === 'failed' && !D10._lmPixiWait && !W10.canvas.parentNode && D10._lmPixiOff === true && p10.notes.length === 1 &&
        /not loaded within 15 s/.test(p10.notes[0]), p10.notes.join(' | '));
}

/* W-1 (phones): the gridGl layers' render texture after the canvas changed size (a phone turned 915x412 ->
 * 412x915): a texture of the new size, not the old one resized (it drew the grid, food and rings squashed
 * into the old rows) */
{
    const pw = page('', makeStorage()), DW = pw.dr;
    interface RtMock { source: { pixelWidth: number; pixelHeight: number; resized?: boolean; resize(a: number, b2: number): void }; dead?: boolean; destroy(): void; [k: string]: unknown }
    const rts: RtMock[] = [];
    const mkRT = (w: number, h: number): RtMock => { const T: RtMock = { source: { pixelWidth: w, pixelHeight: h, resize(a: number, b2: number) { this.pixelWidth = a; this.pixelHeight = b2; this.resized = true; } }, destroy() { this.dead = true; } }; rts.push(T); return T; };
    pw.win.PIXI = { RenderTexture: { create: (o: { width: number; height: number }) => mkRT(o.width, o.height) } };
    const targets: unknown[] = [];
    const cvW = el('canvas'); cvW.width = 1830; cvW.height = 824;
    const PW: PixiStateMock = { msaa: true, ringPx: 1e9, parts: [], canvas: cvW, gridInRT: true, gridGroup: {},
        gridSprite: { visible: false, texture: null as unknown as { destroy?: (all?: boolean) => void }, scale: { x: 1, y: 1, set(this: { x: number; y: number }, x: number, y: number) { this.x = x; this.y = y; } } },
        renderer: { render: (o?: unknown) => targets.push((o as { target?: unknown }).target), resize() { } } };
    PW.gridRT = mkRT(1830, 824);
    PW.gridSprite!.texture = PW.gridRT;
    Object.assign(DW, { canvasWidth: 915, canvasHeight: 412, _lmPixiGridPlace() { } });
    DW._lmPixiGridDraw(PW);
    const first = PW.gridRT!;
    PW.canvas.width = 824; PW.canvas.height = 1830; DW.canvasWidth = 412; DW.canvasHeight = 915;
    DW._lmPixiGridDraw(PW);
    const T2 = PW.gridRT!;
    check('W-1: phone turned: the gridGl layers go into a new render texture of the new size (the sprite shows it, the old one freed), not the old one resized',
        T2 !== first && T2.source!.pixelWidth === 824 && T2.source!.pixelHeight === 1830 && !first.source!.resized && first.dead === true &&
        PW.gridSprite!.texture === T2 && targets[1] === T2);
    /* FM-1: a big multisampled canvas (a desktop at DPR 2) draws the grid through the texture: the grid
     * and rings on every sample of 5.8 M pixels kept the GPU behind the frames (Full Map 16 sockets:
     * bufferSubData waited 0.5-4 s). Phones, DPR 1 desktops, a canvas without the grid or without
     * multisampling stay straight (few rings) */
    const rtOf = (w: number, h: number, grid: boolean, msaa: boolean, ringPx?: number) => {
        let got: unknown = null;
        const cvQ = el('canvas'); cvQ.width = w; cvQ.height = h;
        const Q = Object.assign({}, PW, { msaa: msaa, ringPx: ringPx || 0, canvas: cvQ, grid: { visible: grid }, gridInRT: null, parts: [] });
        Q.gridRT = mkRT(w, h);
        DW._lmPixiGridPlace = (_P: unknown, rt: unknown) => { got = rt; };
        DW._lmPixiGridDraw(Q);
        return got;
    };
    check('FM-1: grid through the render texture on a multisampled canvas over _lmPixiGridRtPx (3200x1800, 3840x2160); straight at 1830x824, 1600x900, 2560x1440, without the grid or MSAA',
        rtOf(3200, 1800, true, true) === true && rtOf(3840, 2160, true, true) === true && rtOf(1830, 824, true, true) === false && rtOf(1600, 900, true, true) === false &&
        rtOf(2560, 1440, true, true) === false && rtOf(3200, 1800, false, true) === false && rtOf(3200, 1800, true, false) === false &&
        rtOf(1830, 824, true, true, 3 * 1830 * 824) === true);
}

/* W-4: a restored PixiJS context: the PixiJS sources of the lost one (label atlas banks, skin arrays) are
 * destroyed, not only dropped (PixiJS's texture list grew by 6 at each restore) */
b = adopted();
{
    const P9 = b.D._lmPixi!, c9 = P9.canvas, dead: string[] = [];
    b.D._lmPixiLossWatch(P9);
    P9.text = true; P9.skins = true;
    b.D._lmTextAtlas = { banks: [{ src: { destroy: () => dead.push('bank0') } }, { src: { destroy: () => dead.push('bank1') } }] };
    b.D._lmSkinSrc = [{ destroy: () => dead.push('skin0') }, { destroy: () => dead.push('skin1') }];
    const fire9 = (k: string) => (c9.listeners[k] || []).forEach((f) => f({ preventDefault() { } }));
    fire9('webglcontextlost');
    fire9('webglcontextrestored');
    check('W-4: PixiJS context restored: the label atlas banks and skin arrays of the lost context destroyed (not left in PixiJS\'s texture list), caches empty',
        dead.sort().join() === 'bank0,bank1,skin0,skin1' && b.D._lmTextAtlas === null && b.D._lmSkinSrc === null, dead.join());
}

/* W-6: a WebGL2 candidate whose canvas gives no WebGL2 context: PixiJS builds no renderer at all
 * (autoDetectRenderer made a WebGL1 / WebGPU / canvas one and it was destroyed); a device without WebGL2
 * is given the canvas backend instead (PM-5, #74 B6). With WebGL2 the WebGLRenderer gets that context,
 * failIfMajorPerformanceCaveat left false (a software GL still runs PixiJS WebGL2) (async: checked at the end) */
const asyncChecks: Array<Promise<void>> = [];
{
    const p11 = page('', makeStorage()), D11 = p11.dr;
    let built = 0;
    const inits: Array<{ context: unknown }> = [];
    class WebGLRenderer11 { name: string; context?: unknown; gl?: unknown; constructor() { built++; this.name = 'webgl'; } init(o: { context: unknown }) { inits.push(o); this.context = { webGLVersion: 2 }; this.gl = o.context; return Promise.resolve(); } destroy() { } }
    p11.win.PIXI = {
        VERSION: '8.23.0',
        WebGLRenderer: WebGLRenderer11,
        autoDetectRenderer: () => { built++; return Promise.resolve({ name: 'webgl', context: { webGLVersion: 1 }, destroy() { } }); }
    };
    p11.ctx.setTimeout = () => 0;
    D11.canvas = p11.main;
    /* (made: adopted at once; the adoption itself is checked above) */
    D11._lmPixiAdopt = () => { };
    D11._lmPixiSetCanvas();
    const W11 = D11._lmPixiWait!;
    W11.canvas.getContext = () => null;
    asyncChecks.push((D11._lmPixiStart() as Promise<unknown>).then(() => {
        check('W-6: no WebGL2: no PixiJS renderer built at all, let go with one note naming it', built === 0 && W11.state === 'failed' && p11.notes.length === 1 && /no WebGL2/.test(p11.notes[0]), built + ' ' + p11.notes.join(' | '));
        /* with WebGL2: the WebGLRenderer on that context, with the attributes PixiJS asks for */
        D11._lmPixiOff = false;
        const ctx2 = { getContextAttributes: () => ({ antialias: true }) };
        let attrs: [string, Record<string, unknown>] | null = null;
        D11._lmPixiSetCanvas();
        const W12 = D11._lmPixiWait!;
        W12.canvas.getContext = (k?: string, a?: unknown) => { attrs = [k || '', a as Record<string, unknown>]; return ctx2 as unknown as ElCtxMock; };
        return (D11._lmPixiStart() as Promise<unknown>).then(() => {
            check('W-6: WebGL2: the PixiJS WebGLRenderer made on a webgl2 context (alpha, premultiplied, stencil, antialias as set)',
                built === 1 && W12.state === 'made' && inits[0].context === ctx2 && attrs![0] === 'webgl2' && attrs![1].stencil === true && attrs![1].antialias === true && attrs![1].premultipliedAlpha === true &&
                !attrs![1].failIfMajorPerformanceCaveat);
        });
    }));
}

/* PM-6: a window.PIXI already on the page (a userscript's) is used only when it is our version; another
 * version is left as it is (ours is not loaded over it) and the Canvas2D painters draw */
{
    const pinitSrc = R('LMexpress/engine/core/render/render-pixi-init.js');
    const pmPage = (theirs: string | null, onLoad?: string) => {
        const pg = page('', makeStorage()), D6 = pg.dr, loads: string[] = [];
        let built = 0;
        class PmWebGLRenderer { name: string; context?: unknown; gl?: unknown; constructor() { built++; this.name = 'webgl'; } init(o: { context: unknown }) { this.context = { webGLVersion: 2 }; this.gl = o.context; return Promise.resolve(); } destroy() { } }
        const mk = (v: string) => ({ VERSION: v, WebGLRenderer: PmWebGLRenderer });
        if (theirs) pg.win.PIXI = mk(theirs);
        pg.win._lmLoader = { load: (k: string) => { loads.push(k); if (onLoad) pg.win.PIXI = mk(onLoad); return Promise.resolve(); } };
        pg.ctx.setTimeout = () => 0;
        D6.canvas = pg.main;
        /* (made: adopted at once; the adoption itself is checked above) */
        D6._lmPixiAdopt = () => { };
        D6._lmPixiSetCanvas();
        const W6 = D6._lmPixiWait!, before = pg.win.PIXI;
        W6.canvas.getContext = () => ({ getContextAttributes: () => ({ antialias: true }) }) as unknown as ElCtxMock;
        return (D6._lmPixiStart() as Promise<unknown>).then(() => ({ pg, W6, loads, built: () => built, before }));
    };
    asyncChecks.push(Promise.all([pmPage('7.4.2'), pmPage('8.23.0'), pmPage(null, '8.23.0'), pmPage(null, '8.1.0')]).then(([o, s, n, x]) => {
        check('PM-6: another PixiJS version on the page: not used, ours not loaded over it (window.PIXI still theirs), the Canvas2D painters draw, one note',
            o.W6.state === 'failed' && o.loads.length === 0 && o.built() === 0 && o.pg.win.PIXI === o.before && o.pg.win.PIXI!.VERSION === '7.4.2' &&
            o.pg.notes.length === 1 && /another PixiJS on the page \(7\.4\.2\)/.test(o.pg.notes[0]), o.W6.state + ' ' + o.loads.length + ' ' + o.pg.notes.join(' | '));
        check('PM-6: PixiJS 8.23.0 already on the page: used as it is (nothing loaded)', s.W6.state === 'made' && s.loads.length === 0 && s.built() === 1 && s.pg.win.PIXI === s.before);
        check('PM-6: no PIXI on the page: ours loaded and used', n.W6.state === 'made' && n.loads.join() === 'pixi' && n.built() === 1);
        check('PM-6: a PIXI of another version after our load: not used, the Canvas2D painters draw', x.W6.state === 'failed' && x.built() === 0 && /8\.1\.0/.test(x.pg.notes.join()));
    }));
    check('PM-6: the version accepted is the one of the vendored bundle (_lmPixiVer in _lmPixiUrl and the file name)',
        /_lmPixiVer: '8\.23\.0'/.test(pinitSrc) && /_lmPixiUrl: '[^']*\/pixi-8\.23\.0\.min\.js'/.test(pinitSrc) && VENDOR === 'LMexpress/vendor/pixi-8.23.0.min.js');
}

/* PX-1 / PX-FRAME-RECOVERY / PX-CONTEXT-RECOVERY:
 * Non-loss submission failure falls back immediately from the next frame; lost context keeps Canvas fallback without destructive drop until 5s timeout */
b = adopted();
{
    const P1 = b.D._lmPixi!;
    P1.bridge = { sprite: { visible: false } };
    const foodS: { n: number; data: unknown; ver?: number } = { n: 0, data: null, ver: 9 };
    P1.food = [{ S: foodS, buf: { data: null, update() { } }, geom: { instanceCount: 0 }, mesh: { visible: false } }];
    b.D._glJellyIdxCells = 4;
    let isLost = true, renders = 0;
    P1.gl = { isContextLost: () => isLost };
    P1.renderer!.render = () => { renders++; isLost = true; };
    b.D._lmPixiPresent();
    const skippedLost = renders === 0 && P1.lost === true && b.D.canvas!.style.filter === '' && b.notes.length === 0;
    isLost = false; P1.lost = false;
    P1.renderer!.render = () => { renders++; isLost = true; };
    b.D._lmPixiPresent();
    const midLossOk = renders === 1 && !!b.D._lmPixi && (P1.lost as boolean) === true && foodS.ver === -1 &&
        b.D._glJellyIdxCells === 0 && b.notes.length === 0;
    isLost = false; P1.lost = false;
    P1.renderer!.render = () => { throw new Error('draw failed'); };
    b.D._lmPixiPresent();
    check('PX-1 / PX-FRAME-RECOVERY: context loss avoids destructive drop & resets upload caches; non-loss GPU throw fails fast once',
        skippedLost && midLossOk && !b.D._lmPixi && b.calls.indexOf('initWebGL') < 0 && b.D.canvas!.style.filter === '' &&
        b.notes.length === 1 && /draw failed/.test(b.notes[0]) && b.D._lmPixiOff === true,
        b.notes.join(' | '));
}

/* the library does not load (blocked, offline) or its init throws before an adoption: nothing set up (the Canvas2D painters draw) */
b = webglPage('');
b.D._lmPixiTick(0);
const wc = b.D._lmPixiWait!.canvas;
b.D._lmPixiFail(new Error('script load failed'));
check('PixiJS fails before its adoption: its waiting canvas removed, no custom WebGL renderer set up, one console note',
    !b.D._lmPixiWait && !b.D._lmPixi && !wc.parentNode && !b.D.gl && b.calls.length === 0 && b.notes.length === 1);

/* PixiJS failing before its adoption: no custom WebGL renderer is set up (the Canvas2D painters draw, #74 R) */
{
    const pg = page('', makeStorage());
    const D2 = pg.dr, calls: string[] = [];
    D2.canvas = pg.main;
    (['initWebGL', 'initGridWebGL', 'initOverlayCanvas', 'resizeCanvas'] as const).forEach((k) => { D2[k] = () => calls.push(k); });
    D2._lmPixiSetCanvas();
    D2._lmPixiFail(new Error('PixiJS gave no WebGL2 renderer'));
    check('PixiJS fails with nothing else drawing: its canvas removed, glCanvas free, no custom WebGL renderer set up (the Canvas2D painters draw)',
        !D2._lmPixi && !D2._lmPixiWait && !D2.glCanvas && pg.parent.children.length === 1 && calls.join() === '', calls.join());
}

/* ---- one implementation: shaders and instance writers shared ---- */
const cells = R('LMexpress/engine/core/render/render-pixi-cell-pack.js'), pcells = R('LMexpress/engine/core/render/render-pixi-cells.js');
/* shaders: the split render-webgl-shaders.js (SHADERS_SPLIT) with the skin upload queue it hands its skins to (render-pixi-skin-upload.js) */
const pworld = R('LMexpress/engine/core/render/render-pixi-world.js'),
    shaders = shadersSrc + R('LMexpress/engine/core/render/render-pixi-skin-upload.js');
const land = R('LMexpress/engine/core/render/render-pixi-land-pack.js');
check('the PixiJS scene uses the one instance writer (_lmCellPack); the custom WebGL cell batch is gone (#74 R)',
    !/drawWebGLCellBatch\(|initWebGLJellyRenderer\(/.test(cells) && /this\._lmCellPack\(cellsArray, P\.cellData, P\.cellMax, /.test(pcells));
check('one GLSL: the body mesh (_lmGlslCell), the grid quad (_lmGlslGrid), the food mesh (_lmGlslFood); no gridGl programs (initGridWebGL, #74 R)',
    !/initWebGL\(\)|_lmLegacyMain/.test(shaders) && /this\._lmGlslCell\(\)/.test(pcells) && !/initGridWebGL\(\)|this\._lmGlslGrid\(\)/.test(init) && /this\._lmGlslGrid\(\)/.test(pworld) &&
    !/_lmGlslFood\(\)\.vs|_lmGlLinkProgram\(/.test(land) && /this\._lmGlslFood\(\)/.test(pworld) && !/#version 300 es/.test(pcells + pworld));
check('the grid uniforms (_lmGridUniforms) and food instances (_lmFoodPrep / _lmFoodFill) drawn by PixiJS; the grid and food entries go to it (else Canvas2D)',
    /_lmGridUniforms\(\) \{/.test(shaders) && /this\._lmGridUniforms\(\)/.test(pworld) &&
    /drawPixiGridShader\(\) \{\s+return this\._lmPixi \? this\.drawPixiGrid\(\) : false;/.test(shaders) &&
    /drawPixiFoodList\(list\) \{\s+return this\._lmPixi \? this\.drawPixiFood\(list\) : false;/.test(land) &&
    /this\._lmFoodPrep\(list\)/.test(pworld) && /this\._lmFoodFill\(T, S\)/.test(pworld));
check('the render-pixi files touch PIXI only inside methods (nothing at load time)',
    [R('LMexpress/engine/core/render/render-pixi-init.js'), pcells, pworld, R('LMexpress/engine/core/render/render-pixi-text.js')].every((s) => !/^\s{0,4}(var|const|let)?\s*\w*\s*=?\s*(window\.)?PIXI\b/m.test(s)));

/* ---- P3: the labels and marks ---- */
const text = R('LMexpress/engine/core/render/render-pixi-label-atlas.js'), ptext = R('LMexpress/engine/core/render/render-pixi-text.js');
check('labels: the atlas GLSL (_lmGlslTextAtlas) and the cell pass (_lmTextPassCells) of the PixiJS label meshes; no legacy text pass (#74 R)',
    !/initWebGLTextAtlas\(|drawWebGLTextPass\(/.test(text) && /this\._lmGlslTextAtlas\(banks\)/.test(ptext) &&
    /this\._lmTextPassCells\(cellsArray\)/.test(ptext) && !/#version 300 es/.test(ptext));
/* _lmTextGl / _lmTextOk / _lmTextFlush of render-pixi-label-atlas.js on stand-ins */
const method = (s: string, name: string): string => { const a = s.indexOf('        ' + name + '('), bEnd = s.indexOf('\n        },\n', a); return s.slice(a + 8, bEnd + 10); };
interface TMock extends DrawRenderMock {
    glTextProgram?: Record<string, unknown> | null;
    _lmTextGl(peek?: boolean): unknown;
    _lmTextOk(): boolean;
    _lmTextFlush(a?: number): void;
    _lmPixiTextSeg(n: number, al: number): void;
    _lmSkinGl(peek?: boolean): unknown;
    _lmSkinSrc?: Array<{ n?: number; destroy: () => void }> | null;
    glSkinMaxLayers?: number;
}
/* the label atlas's raw GL (the context, the stage upload and copies) is in render-pixi-gl.js */
const pgl = R('LMexpress/engine/core/render/render-pixi-gl.js');
/* every _lmRawGl* primitive of render-pixi-gl.js, for the vm objects whose methods call them */
const RAWGL = (pgl.match(/^ {8}_lmRawGl\w+\(/gm) || []).map((h) => method(pgl, h.trim().slice(0, -1)));
const T = vm.runInNewContext('({' + [method(pgl, '_lmTextGl'), method(pgl, '_lmRawGlLost'), method(pgl, '_lmRawGlStageCopy'), method(text, '_lmTextOk'), method(text, '_lmTextFlush'), method(text, '_lmTextStageFlush'), method(text, '_lmTextAtlasBankOf')].join(',') + '})',
    { defaultSettings: {}, lmTextAtlasUnit: (bk: unknown) => bk, lmClockMs: () => 0 }) as TMock;
const fakeGl = { id: 'gl' };
T.gl = fakeGl; T.glTextProgram = {};
check('labels: a gl / text program of the retired WebGL renderer is never used (#74 R)', T._lmTextGl() === null && T._lmTextOk() === false);
T.gl = null; T.glTextProgram = null;
check('labels, no renderer: no context, no labels', T._lmTextGl() === null && T._lmTextOk() === false);
const segs: Array<[number, number]> = [];
T._lmPixi = { text: true, lost: false, gl: { id: 'pixi' } } as unknown as PixiStateMock;
T._lmPixiTextSeg = (n: number, al: number) => { segs.push([n, al]); };
T._lmPixi.rawGl = false as unknown as Record<string, unknown>;
check('labels, PixiJS: asking for the context only (peek: queries, the frame begin, a quad) marks no state reset', T._lmTextGl(true) === T._lmPixi.gl && (T._lmPixi.rawGl as unknown) === false);
check('labels, PixiJS: the atlas on its context (marked for a state reset before PixiJS draws)', T._lmTextGl() === T._lmPixi.gl && (T._lmPixi.rawGl as unknown) === true && T._lmTextOk() === true);
check('labels / skins, PixiJS: the per-frame callers only peek (atlas lookup, frame begin, atlas check, quads, skin layer lookup, decoded skin check)',
    /_lmTextAtlasGet\(\) \{\n\s+var gl = this\._lmTextGl\(true\);/.test(text) && /_lmTextQuadAt\([^)]*\) \{\n\s+var gl = this\._lmTextGl\(true\);/.test(text) &&
    (text.match(/this\._lmTextGl\(true\)/g) || []).length === 4 && /if \(!this\._lmSkinGl\(true\) \|\| !this\.glSkinArray \|\| !sourceNode\)\s+return -1;/.test(R('LMexpress/engine/core/render/render-pixi-skin-gpu.js')));
T._lmTextBatchN = 3;
T._lmTextFlush(0.5);
check('labels, PixiJS: a flushed batch becomes a label mesh of the frame (nothing drawn on a raw program)', JSON.stringify(segs) === '[[3,0.5]]' && T._lmTextBatchN === 0);
/* the staged labels (the text pass draws new ones on the atlas's staging canvas) go into the atlas on
 * PixiJS's context before its batch is drawn: one upload, one GPU copy per label */
{
    const calls: string[] = [], pg = Object.assign({}, T._lmPixi.gl, {
        TEXTURE1: 1, TEXTURE0: 0, TEXTURE_2D: 2, TEXTURE_2D_ARRAY: 3, READ_FRAMEBUFFER: 4, RGBA: 5, UNSIGNED_BYTE: 6, NEAREST: 7, TEXTURE_MIN_FILTER: 8, TEXTURE_MAG_FILTER: 9, COLOR_ATTACHMENT0: 10,
        activeTexture() { }, createTexture: () => ({}), bindTexture() { }, texImage2D() { }, texParameteri() { }, createFramebuffer: () => ({}), bindFramebuffer() { }, framebufferTexture2D() { },
        texSubImage2D: () => calls.push('upload'), copyTexSubImage3D: () => calls.push('copy'), isContextLost: () => false });
    T._lmPixi.gl = pg;
    const bank = { tex: {}, start: 0 };
    T._lmTextAtlas = { gl: pg, banks: [bank], code: [0], stage: { canvas: { width: 1024, height: 512 }, tex: null, fb: null, x: 30, y: 0, rowH: 12, w: 30, n: 2, cost: 0,
        list: [{ slot: { page: 0, x: 0, y: 0 }, x: 0, y: 0, w: 15, h: 12 }, { slot: { page: 0, x: 20, y: 0 }, x: 15, y: 0, w: 15, h: 12 }] } };
    T._lmTextBatchN = 1;
    segs.length = 0;
    T._lmTextFlush(0.5);
    check('labels, PixiJS: the staged labels go into the atlas on PixiJS\'s context before the batch (one upload, a copy each)',
        calls.join() === 'upload,copy,copy' && (T._lmTextAtlas as { stage: { n: number } }).stage.n === 0 && (T._lmPixi.rawGl as unknown) === true && JSON.stringify(segs) === '[[1,0.5]]', calls.join());
    T._lmTextAtlas = null;
}
T._lmPixi.lost = true;
check('labels, PixiJS with its context lost: none', T._lmTextGl() === null && T._lmTextOk() === false);
check('labels, PixiJS: own textures render cleanly or mark miss when unavailable; the pass resets PixiJS state after its raw uploads',
    /this\._lmPixiTextOwnQuad\(/.test(text) && /if \(this\._lmPixi\)\s+this\._lmPixiTextMiss = true;/.test(text) && /P\.renderer\.resetState\(\)/.test(ptext) && /if \(this\._lmPixiTextReady\(\) && !this\.drawPixiTextPass\(cellsArray(, ordJ)?\)\)/.test(pcells));
/* _lmPixiTextSeg: a positive batch without the current atlas (layers, banks with sources, PixiJS's
 * live context) fails closed before any mesh, arena write or counter; zero is nothing */
{
    interface SegRun { u: { uniforms: Record<string, unknown>; update(): void }; shader: { resources: Record<string, unknown> }; rc: object; base: number; n: number }
    interface SegMock {
        _lmPixi: Record<string, unknown>; _lmTextAtlas: Record<string, unknown> | null; _lmPixiTextMiss: boolean;
        _lmPixiTextSeg(n: number, alpha?: number): void;
    }
    const seg = (setup: (M: SegMock) => void, n = 3): { threw: boolean; miss: boolean; meshes: number; adds: number; arena: number; textN: unknown; fxN: number } => {
        const st = { meshes: 0, adds: 0, arena: 0 }, gl = { id: 'pixi' };
        const run = (): SegRun => ({ u: { uniforms: { u_viewCenter: [0, 0], u_viewScale: [0, 0], u_res: [0, 0], u_atlasInv: [0, 0], u_alpha: 0 }, update() { } }, shader: { resources: {} }, rc: {}, base: 0, n: 0 });
        const M = vm.runInNewContext('({' + method(ptext, '_lmPixiTextSeg') + '})', { defaultSettings: { textAlpha: 1 } }) as SegMock;
        Object.assign(M, {
            _lmPixi: { text: true, lost: false, gl, textTo: null, textN: 0, textSegs: [], textPool: {}, canvas: { width: 800, height: 600 }, textNone: { none: true } },
            _lmTextAtlas: { gl, layers: 2, w: 2048, h: 1024, banks: [{ src: { b: 0 } }, { src: { b: 1 } }] },
            _lmPixiTextMiss: false, glTextAtlasBanks: 2, glTextAtlasData: new Float32Array(33), scale: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600,
            _lmPixiTextMesh: () => { st.meshes++; return run(); }, _lmPixiOrdBefore() { }, _lmPxAdd: () => { st.adds++; }, _lmPxArenaPut: () => { st.arena++; return 0; }
        });
        setup(M);
        let threw = false;
        try { M._lmPixiTextSeg(n, 0.5); } catch (e) { threw = (e as Error).message === 'native text atlas unavailable'; }
        const T = M._lmPixi.textTo as { n: number } | null;
        return { threw, miss: M._lmPixiTextMiss, meshes: st.meshes, adds: st.adds, arena: st.arena, textN: M._lmPixi.textN, fxN: T ? T.n : 0 };
    };
    const live = seg(() => { });
    check('text segment: a valid positive batch becomes one label mesh of the pass', !live.threw && !live.miss && live.meshes === 1 && live.adds === 1 && live.arena === 1 && live.textN === 1);
    const fx = seg((M) => { M._lmPixi.textTo = { segs: [], n: 0, into: {} }; });
    check('text segment: a valid FX batch goes to its stand-in layer', !fx.threw && !fx.miss && fx.fxN === 1 && fx.adds === 1 && fx.textN === 0);
    const zero = seg(() => { }, 0);
    check('text segment: an empty batch adds nothing and is no miss', !zero.threw && !zero.miss && zero.meshes + zero.adds + zero.arena === 0);
    const invalid: Record<string, (M: SegMock) => void> = {
        'no atlas': (M) => { M._lmTextAtlas = null; },
        'no layers': (M) => { M._lmTextAtlas!.layers = 0; },
        'no banks': (M) => { M._lmTextAtlas!.banks = []; },
        'another context': (M) => { M._lmTextAtlas!.gl = { id: 'old' }; },
        'context lost': (M) => { M._lmPixi.lost = true; },
        'bank 0 without source': (M) => { (M._lmTextAtlas!.banks as Array<{ src: unknown }>)[0]!.src = null; },
        'bank 1 without source': (M) => { (M._lmTextAtlas!.banks as Array<{ src: unknown }>)[1]!.src = null; },
        'FX target, no source': (M) => { M._lmPixi.textTo = { segs: [], n: 0, into: {} }; (M._lmTextAtlas!.banks as Array<{ src: unknown }>)[1]!.src = null; }
    };
    const bad: string[] = [];
    for (const k of Object.keys(invalid)) {
        const r2 = seg(invalid[k]!);
        if (!(r2.threw && r2.miss && r2.meshes + r2.adds + r2.arena === 0 && r2.textN === 0 && r2.fxN === 0)) bad.push(k);
    }
    check('text segment: a positive batch without its atlas, layers, banks, bank sources, current or live context fails closed (miss + throw, nothing added)' + (bad.length ? ': ' + bad.join(', ') : ''), bad.length === 0);
}
/* the FX text offsets (_lmPixiTextOff): nothing cached while the 2D context or finite metrics are
 * missing, the shared context back on center / alphabetic after a measure that throws */
{
    interface OffMock { _textCtx: unknown; _lmPxOff?: Map<string, number[]>; _lmPixiTextOff(t: string, f: string, a: string, b: string): number[] | null }
    /* (the last method of its object: it ends without a comma) */
    const offAt = pinit.indexOf('        _lmPixiTextOff('), offSrc = pinit.slice(offAt + 8, pinit.indexOf('\n        }', offAt) + 10);
    const offWin: { _lmFontRev?: number } = {};
    const O = vm.runInNewContext('({' + offSrc + '})', { Map, Number, window: offWin }) as OffMock;
    let measures = 0, fault = 0, metrics: Record<string, number> | null = null;
    const ctx = { font: '', textAlign: 'center', textBaseline: 'alphabetic',
        measureText() {
            if (++measures === fault) throw Error('injected measure');
            if (metrics) return metrics;
            return ctx.textAlign === 'center' ? { actualBoundingBoxLeft: 20, actualBoundingBoxAscent: 10 } : { actualBoundingBoxLeft: 32, actualBoundingBoxAscent: 16 };
        } };
    O._textCtx = null;
    const noCtx = O._lmPixiTextOff('ab', '10px A', 'right', 'bottom');
    O._textCtx = ctx;
    const ready = O._lmPixiTextOff('ab', '10px A', 'right', 'bottom');
    const n1 = measures, hit = O._lmPixiTextOff('ab', '10px A', 'right', 'bottom');
    check('FX text offsets: no 2D context gives null and is not cached; once it exists the offsets are measured, then a cache hit',
        noCtx === null && !!ready && ready.join() === '-12,-6' && hit === ready && measures === n1 && n1 === 2);
    metrics = { actualBoundingBoxLeft: NaN, actualBoundingBoxAscent: 3 };
    const missing = O._lmPixiTextOff('cd', '10px A', 'right', 'bottom');
    metrics = { actualBoundingBoxLeft: Infinity, actualBoundingBoxAscent: 3 };
    const inf = O._lmPixiTextOff('cd', '10px A', 'right', 'bottom');
    const cached = O._lmPxOff!.size;
    metrics = null;
    const later = O._lmPixiTextOff('cd', '10px A', 'right', 'bottom');
    check('FX text offsets: missing or infinite metrics give null, not cached; a later call measures again',
        missing === null && inf === null && !!later && later.join() === '-12,-6' && cached === 1);
    fault = measures + 2;
    let threw = false;
    try { O._lmPixiTextOff('ef', '10px A', 'right', 'bottom'); } catch (e) { threw = true; }
    check('FX text offsets: a second measure that throws leaves the shared context on center / alphabetic',
        threw && ctx.textAlign === 'center' && ctx.textBaseline === 'alphabetic' && O._lmPxOff!.size === 2);
    /* PX-71: fonts finished loading (window._lmFontRev, runtime-globals.js): the offsets measured
     * with the fallback font are dropped once and measured again, then hit in that revision */
    const nRev = measures, before = O._lmPixiTextOff('ab', '10px A', 'right', 'bottom'), nBefore = measures;
    offWin._lmFontRev = 1;
    metrics = { actualBoundingBoxLeft: 5, actualBoundingBoxAscent: 2 };
    const after = O._lmPixiTextOff('ab', '10px A', 'right', 'bottom'), nAfter = measures;
    const again = O._lmPixiTextOff('ab', '10px A', 'right', 'bottom');
    metrics = null;
    check('FX text offsets: a new font revision measures the cached offsets again, once (same revision: a hit)',
        nBefore === nRev && before!.join() === '-12,-6' && nAfter === nBefore + 2 && after!.join() === '0,0' && again === after && measures === nAfter && O._lmPxOff!.size === 1);
    const ov = ROV();
    check('FX text: both offset consumers miss on null metrics, non-finite positions miss before the quad',
        (ov.match(/if \(!off(U)?\)\s+return this\._miss\('text metrics'\);/g) || []).length === 2 &&
        /if \(!\(Number\.isFinite\(wx\) && Number\.isFinite\(wy\) && Number\.isFinite\(ratio\) && ratio > 0\)\)\s+return this\._miss\('text geometry'\);/.test(ov));
}

/* ---- P5: the helper rings ---- */
const shapes = R('LMexpress/engine/core/render/render-pixi-shape-pack.js');
check('helper rings: one GLSL (_lmGlslHelperRings) and one instance writer (_lmRingsPack), drawn by the PixiJS ring meshes; no gridGl ring programs (#74 R)',
    !/ensureGridHelperRings|this\._lmGlslHelperRings\(\)/.test(shapes) && /this\._lmGlslHelperRings\(\)/.test(pworld) &&
    !/this\._lmRingsPack\(/.test(shapes) && /this\._lmRingsPack\(P\.ringData, 5000,/.test(pworld));
check('helper rings: drawn by PixiJS under the food while it draws (food can stay on it), else Canvas2D',
    /if \(this\._lmPixi && this\._lmPixi\.rings && this\._lmPixiActive\(\)\) \{\n\s+return this\.drawPixiRings\([^;]*;\n\s+\}\n(\s+\/\*[^\n]*\*\/\n)?\s+return this\._drawCanvasRingsFallback\(/.test(shapes.replace(/\r\n/g, '\n')) &&
    /\['bg', 'grid', 'map', 'rings', 'help', 'food', 'debris', 'under', 'bridge', 'bands', 'cells', 'text', 'over', 'top'\]/.test(R('LMexpress/engine/core/render/render-pixi-init.js')));
check('grid layers (grid, rings, debris; the food layer stays after the help layer, W1): each mesh (and the translucent food runs) with the premultiplied blend the retired gridGl had (normal-npm) into one render texture shown premultiplied (normal)',
    /'grid', 'rings', 'debris'\]\.forEach/.test(pworld) && (pworld.match(/blendMode = 'normal-npm'/g) || []).length === 6 &&
    /sp\.blendMode = 'normal';/.test(pworld) && /RenderTexture\.create/.test(pworld) && !/blendMode = 'lm-|blendModesMap/.test(pworld));
/* ---- P2: the skins ---- */
const S2 = vm.runInNewContext('({' + [method(pgl, '_lmSkinGl'), method(shaders, '_lmGlSkinArrayMake'), method(shaders, '_lmGlSkinRelease'), ...RAWGL].join(',') + '})', { lmSkinLayersNew: (n: number) => ({ max: n }), WeakMap }) as TMock;
const glCalls: string[] = [];
const fakeGl2 = new Proxy({ TEXTURE_2D_ARRAY: 1, RGBA8: 2, TEXTURE_MIN_FILTER: 3, TEXTURE_MAG_FILTER: 4, TEXTURE_WRAP_S: 5, TEXTURE_WRAP_T: 6, LINEAR: 7, CLAMP_TO_EDGE: 8 } as Record<string, unknown>,
    { get: (t, k: string) => (k in t ? t[k] : (..._a: unknown[]) => { glCalls.push(k); return k === 'createTexture' ? { raw: true } : undefined; }) });
S2.gl = fakeGl2;
check('skins: a gl of the retired WebGL renderer is never used (#74 R)', S2._lmSkinGl() === null);
S2.gl = null;
glCalls.length = 0;
const destroyed: number[] = [];
S2._lmPixi = { skins: true, lost: false, gl: fakeGl2 } as unknown as PixiStateMock;
S2._lmPixiTexArray = (w: unknown, h: unknown, n: unknown) => ({ src: { w, h, n, destroy() { destroyed.push(n as number); } }, tex: { pixi: true } });
S2._lmGlSkinArrayMake(S2._lmSkinGl());
check('skins, PixiJS: the first array a PixiJS texture array source (its GL texture, no texStorage3D), marked for a state reset',
    (S2.glSkinArray as { pixi?: boolean }).pixi === true && !glCalls.includes('texStorage3D') && S2._lmSkinSrc![0].n === 128 && (S2._lmPixi.rawGl as unknown) === true);
S2._lmGlSkinRelease!();
check('skins, PixiJS: released by PixiJS (the source destroyed), the maps emptied', destroyed.join() === '128' && S2.glSkinArray === null && S2._lmSkinSrc === null);
check('skins, PixiJS: the body mesh takes skins once the arrays exist (same _lmCellPack, both samplers bound to the sources)',
    /this\._lmCellPack\(cellsArray, P\.cellData, P\.cellMax, !this\.glSkinArray\)/.test(pcells) && /res\.u_skinArray = s0/.test(pcells) && /res\.u_skinArray2 = s1/.test(pcells));
/* C7: the body instance buffer grows with the scene: more than 8192 cells (Full Map has no culling)
 * are packed into a larger buffer instead of the whole frame going to Canvas2D; the ordered runs'
 * borrowed arena follows the new array; a smaller scene keeps the grown buffer */
{
    const pg = page('');
    const D7 = pg.dr as DrawRenderMock & Record<string, unknown>;
    const packs: Array<{ data: Float32Array; max: number }> = [];
    const buf = { data: new Float32Array(8192 * 10), update() { } };
    const arena = { data: buf.data };
    const P7 = { cells: {}, cellMax: 8192, cellData: buf.data, cellBuf: buf, arenas: { cells: arena } };
    D7._lmPixi = P7 as unknown as PixiStateMock;
    D7._lmPixiActive = () => true;
    D7._lmCellPack = (_c: unknown, data: Float32Array, max: number) => { packs.push({ data, max }); return -1; };
    const many = Array.from({ length: 9000 }, (_v, i) => ({ id: i + 1 }));
    (D7.drawPixiCellScene as (c: unknown[]) => boolean)(many);
    const a = packs[0];
    check('C7: 9000 cells: the body instance buffer grows (no 8192 cap), the packer gets the grown capacity and array',
        !!a && P7.cellMax >= 9000 && P7.cellData.length === P7.cellMax * 10 && buf.data === P7.cellData && a.data === P7.cellData && a.max === P7.cellMax,
        a && [a.max, P7.cellMax, P7.cellData.length].join());
    check('C7: the ordered runs\' borrowed arena reads the grown array', arena.data === P7.cellData);
    const grown = P7.cellData;
    (D7.drawPixiCellScene as (c: unknown[]) => boolean)(many.slice(0, 100));
    check('C7: a smaller scene after it keeps the grown buffer (no reallocation per frame)', P7.cellData === grown && packs[1] && packs[1].max === P7.cellMax);
}
/* C3 (PX-04a/B41): a cell whose skin only Canvas2D can draw (here a tainted one, glSkinMap -1) no
 * longer sends the whole PixiJS frame to Canvas2D: in an ordered frame the real _lmCellPack leaves it
 * out of the batch and marks it for a canvas of its own in its place (_lmFgLab); in another frame it
 * asks for the ordered one (P.packSlot), and drawPixiCellScene checks the frame again as ordered;
 * the WebGL batch keeps the atomic fallback */
{
    const pc = page('?renderer=pixi', makeStorage());
    const app = { gameMode: ':ffa', customSkinsCache: { 'https://s.test/t.png': { width: 64, height: 64 } } as Record<string, unknown>,
        customSkinKey: (nick: string) => (nick === 'Tainted' ? 'https://s.test/t.png' : null), loadSkin() { }, _lmTouchSkin() { } };
    Object.assign(pc.win, { legendmod: { gameMode: ':ffa', hideSmallBots: false }, application: app });
    Object.assign(pc.ctx, {
        defaultSettings: { virusStrokeSize: 0, virusSpikesSize: 0, virusSpikesRatio: 0.46, cellsAlpha: 1, skinsAlpha: 1 },
        defaultmapsettings: { virusGlow: false, transparentCells: false, cellContours: false, virusSpikes: false, videoSkins: false },
        lmSkinsShown: () => true, lmOwnColorPlaying: () => false, lmOwnBodyColor: () => null, lmBodyColorOverride: () => null,
        lmColorInt: (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : -1), lmWorldSkinKey: (_c: unknown, k: unknown) => k,
        _lmDlVirus: null, application: app, Date
    });
    vm.runInContext(R('LMexpress/engine/core/render/render-pixi-cell-pack.js'), pc.ctx, { filename: 'render-pixi-cell-pack.js' });
    const D3 = pc.dr as DrawRenderMock & Record<string, unknown>;
    Object.assign(D3, {
        scale: 1, canvasWidth: 800, canvasHeight: 600, camX: 0, camY: 0, _glSkinFrame: 41, glSkinArray: { id: 'skins' },
        glSkinMap: { 'https://s.test/t.png': -1 } as Record<string, number>,
        parseWebGLOverlayColor: () => [0, 1, 0], getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y }),
        _lmSkinFades: () => false, _lmSkinLayerUsed() { }, uploadSkinTexture: () => -1
    });
    const mk = () => [{ id: 1, x: 0, y: 0, size: 60, color: '#ff0000', targetNick: 'Plain' }, { id: 2, x: 100, y: 0, size: 80, color: '#00ff00', targetNick: 'Tainted' }] as Array<Record<string, unknown>>;
    const data = new Float32Array(100);
    const pack = (cs: unknown[]) => (D3._lmCellPack as (c: unknown[], d: Float32Array, m: number, n: boolean) => number)(cs, data, 10, false);
    D3.gl = null;
    D3._lmPixi = { frameN: 1 } as unknown as PixiStateMock;
    D3._lmPxOrd = true;
    let cs = mk();
    const nOrd = pack(cs);
    const P3 = D3._lmPixi as unknown as { packSlot?: boolean };
    check('C3: PixiJS ordered frame: a tainted skin\'s cell is left out of the batch with a canvas of its own in its place, the rest drawn',
        nOrd === 1 && cs[0]._webglRendered === true && cs[1]._webglRendered !== true && cs[1]._lmFgLab === 41 && P3.packSlot === false, [nOrd, cs[1]._lmFgLab, P3.packSlot].join());
    D3._lmPxOrd = false;
    cs = mk();
    const nPlain = pack(cs);
    check('C3: PixiJS, not ordered: the pack asks for the ordered frame (packSlot) instead of a silent Canvas2D one',
        nPlain === -1 && P3.packSlot === true && cs[1]._lmFgLab !== 41, [nPlain, P3.packSlot].join());
    D3.gl = {};
    D3._lmPixi = null;
    cs = mk();
    check('C3: the WebGL batch keeps its atomic fallback for that skin', pack(cs) === -1 && cs[1]._lmFgLab !== 41);
    check('C3: drawPixiCellScene checks a packSlot frame again as an ordered one (both body packs)',
        (pcells.match(/P\.packSlot === true && this\._lmPixiOrdOk\(\)\)/g) || []).length === 2);
}
/* #74 gate 5 (circles + contours): the PixiJS circle pack culls as the Canvas2D cell pass does
 * (_lmCellOffScreen). A cell outside the batch box (the screen + 200) that the Canvas2D pass keeps
 * (its rings and hats reach 4 radii) was left to Canvas2D and painted whole on #canvas: its contour
 * stroke counted as bridge ink, a full #canvas upload in every frame. It is packed now; a cell of
 * which nothing reaches the screen is still left out, and the WebGL batch keeps its box. */
{
    const pq = page('?renderer=pixi', makeStorage());
    const app = { gameMode: ':ffa', customSkinsCache: {} as Record<string, unknown>, customSkinKey: () => null, loadSkin() { }, _lmTouchSkin() { }, top5: [] };
    Object.assign(pq.win, { legendmod: { gameMode: ':ffa', hideSmallBots: false }, application: app });
    Object.assign(pq.ctx, {
        defaultSettings: { virusStrokeSize: 0, virusSpikesSize: 0, virusSpikesRatio: 0.46, cellsAlpha: 1, skinsAlpha: 1, namesScale: 1 },
        defaultmapsettings: { virusGlow: false, transparentCells: false, cellContours: true, virusSpikes: false, videoSkins: false, noNames: false, autoHideNames: false },
        lmSkinsShown: () => true, lmOwnColorPlaying: () => false, lmOwnBodyColor: () => null, lmBodyColorOverride: () => null,
        lmColorInt: (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : -1), lmWorldSkinKey: (_c: unknown, k: unknown) => k,
        _lmDlVirus: null, application: app, Date, LM: { gameMode: ':ffa', hideSmallBots: false }
    });
    vm.runInContext(R('LMexpress/engine/core/render/render-pixi-cell-pack.js'), pq.ctx, { filename: 'render-pixi-cell-pack.js' });
    const frameJs = R('LMexpress/engine/core/render/render-frame.js');
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' + method(frameJs, '_lmCellCullFrame') + ',' + method(frameJs, '_lmCellOffScreen') + '});', pq.ctx);
    const D = pq.dr as DrawRenderMock & Record<string, unknown>;
    Object.assign(D, {
        scale: 1, canvasWidth: 800, canvasHeight: 600, camX: 0, camY: 0, _glSkinFrame: 7, glSkinArray: { id: 'skins' }, glSkinMap: {} as Record<string, number>,
        parseWebGLOverlayColor: () => [0, 1, 0], getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y }),
        _lmSkinFades: () => false, _lmSkinLayerUsed() { }, uploadSkinTexture: () => -1
    });
    /* on screen; centre 750: out of the box (650 > 600) but its 4-radius reach (350 < 400) on the screen; centre 2000: neither */
    const mk = () => [{ id: 1, x: 0, y: 0, size: 60, color: '#ff0000', targetNick: '', lmChatLine: () => null },
        { id: 2, x: 750, y: 0, size: 100, color: '#00ff00', targetNick: '', lmChatLine: () => null },
        { id: 3, x: 2000, y: 0, size: 100, color: '#0000ff', targetNick: '', lmChatLine: () => null }] as Array<Record<string, unknown>>;
    const data = new Float32Array(100);
    const pack = (cs: unknown[]) => (D._lmCellPack as (c: unknown[], d: Float32Array, m: number, n: boolean) => number)(cs, data, 10, false);
    D.gl = null;
    D._lmPixi = { frameN: 1 } as unknown as PixiStateMock;
    D._lmPxOrd = false;
    let cs = mk();
    const nPx = pack(cs);
    const offs = cs.map((c) => (D._lmCellOffScreen as (c: unknown, st: unknown) => boolean)(c, (D._lmCellCullFrame as () => unknown)()));
    check('gate 5: PixiJS circle pack: a cell the Canvas2D pass keeps (4-radius reach on screen) is packed though out of the batch box; one wholly off screen is not',
        nPx === 2 && cs[0]._webglRendered === true && cs[1]._webglRendered === true && cs[2]._webglRendered !== true && offs.join() === 'false,false,true', [nPx, offs.join()].join(' '));
    D.gl = {};
    D._lmPixi = null;
    cs = mk();
    const nGl = pack(cs);
    check('gate 5: the WebGL batch keeps its box cull (only the on-screen cell packed)', nGl === 1 && cs[1]._webglRendered !== true, String(nGl));
}
/* Native video skins in both body geometries, on the real _lmCellPack and the jelly packer's skin
 * step (_resolveWebGLJellySkin, whose result the jelly pack follows): V0 with cell contours and
 * transparent skins (the video layer kept, its opacity Canvas2D's, a static skin faded); C91 with
 * videoSkins off (a .mp4 URL is no skin: the body drawn) and Teams with a cached video (no skins):
 * every cell packed natively, no ordered frame asked for, no video layer requested */
{
    const pv = page('?renderer=pixi', makeStorage());
    const urls: Record<string, string> = { Vid: 'https://s.test/v.mp4', Stat: 'https://s.test/s.png' };
    const app = { gameMode: ':ffa', customSkinsCache: { 'https://s.test/s.png': { width: 64, height: 64 }, 'https://s.test/v.mp4': { videoWidth: 64, videoHeight: 64 } } as Record<string, unknown>,
        customSkinKey: (nick: string) => urls[nick] || null, loadSkin() { }, _lmTouchSkin() { } };
    const LMv = { gameMode: ':ffa', hideSmallBots: false };
    Object.assign(pv.win, { legendmod: LMv, application: app });
    const dm: Record<string, unknown> = { virusGlow: false, transparentCells: false, cellContours: false, virusSpikes: false, videoSkins: true, transparentSkins: false, myTransparentSkin: false };
    Object.assign(pv.ctx, {
        defaultSettings: { virusStrokeSize: 0, virusSpikesSize: 0, virusSpikesRatio: 0.46, cellsAlpha: 1, skinsAlpha: 0.5 },
        defaultmapsettings: dm,
        lmSkinsShown: () => true, lmOwnColorPlaying: () => false, lmOwnBodyColor: () => null, lmBodyColorOverride: () => null,
        lmColorInt: (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : -1), lmWorldSkinKey: (_c: unknown, k: unknown) => k,
        _lmDlVirus: null, application: app, Date
    });
    vm.runInContext(R('LMexpress/engine/core/render/render-pixi-cell-pack.js'), pv.ctx, { filename: 'render-pixi-cell-pack.js' });
    const Dv = pv.dr as DrawRenderMock & Record<string, unknown>;
    const videoAsks: string[] = [];
    Object.assign(Dv, {
        scale: 1, canvasWidth: 800, canvasHeight: 600, camX: 0, camY: 0, _glSkinFrame: 51, glSkinArray: { id: 'skins' }, _lmSkinPut: {},
        glSkinMap: { 'https://s.test/s.png': 3 } as Record<string, number>, gl: null, _lmPxOrd: false,
        parseWebGLOverlayColor: () => [0, 1, 0], getLegendWorldAttachedRenderPoint: (x: number, y: number) => ({ x, y }),
        _lmSkinLayerUsed() { }, uploadSkinTexture: () => -1, _lmPixiActive: () => true,
        _lmPixiVideoLayer: (url: string) => { videoAsks.push(url); return 5; }
    });
    Dv._lmPixi = { frameN: 1, skins: true, lost: false } as unknown as PixiStateMock;
    const Pv = Dv._lmPixi as unknown as { packSlot?: boolean };
    const mk = () => [{ id: 1, x: 0, y: 0, size: 60, color: '#ff0000', targetNick: 'Vid' }, { id: 2, x: 100, y: 0, size: 80, color: '#00ff00', targetNick: 'Stat' },
        { id: 3, x: 200, y: 0, size: 50, color: '#0000ff', targetNick: 'Plain' }] as Array<Record<string, unknown>>;
    const data = new Float32Array(100);
    const run = () => {
        videoAsks.length = 0;
        const cs = mk();
        data.fill(0);
        const n = (Dv._lmCellPack as (c: unknown[], d: Float32Array, m: number, ns: boolean) => number)(cs, data, 10, false);
        const at = (x: number) => { for (let i = 0; i < Math.max(n, 0); i++) if (data[i * 10] === x) return [data[i * 10 + 7], data[i * 10 + 8]]; return null; };
        const jelly = cs.map((c) => {
            const r = (Dv._resolveWebGLJellySkin as (c: unknown, p: boolean, a: unknown) => { requested: boolean; layer: number; alpha: number; video: boolean; canvasOnly: boolean })(c, false, Dv.glSkinArray);
            return [r.requested, r.layer, r.alpha, r.video, r.canvasOnly].join('/');
        });
        return { n, native: cs.every((c) => c._webglRendered === true && c._lmFgLab !== 51), slot: Pv.packSlot, vid: at(0), stat: at(100), plain: at(200), jelly, asks: videoAsks.length };
    };
    /* V0: contours and transparent skins on */
    dm.cellContours = true; dm.transparentSkins = true;
    const v0 = run();
    const v0Can = (Dv._lmPixiVideoCan as () => boolean)();
    check('V0: native video with cell contours and transparent skins: _lmPixiVideoCan holds, every cell packed natively, the video layer kept at Canvas2D\'s opacity (1) while a static skin fades (0.5); the jelly skin step gives the same',
        v0Can && v0.n === 3 && v0.native && v0.slot === false && v0.vid !== null && v0.vid[0] === 5 && v0.vid[1] === 1 && v0.stat !== null && v0.stat[0] === 3 && v0.stat[1] === 0.5 &&
        v0.plain !== null && v0.plain[0] === -1 && v0.jelly.join() === 'true/5/1/true/false,true/3/0.5/false/false,false/-1/1/false/false' && v0.asks > 0, JSON.stringify(v0));
    dm.cellContours = false; dm.transparentSkins = false;
    /* C91: video skins off */
    dm.videoSkins = false;
    const off = run();
    check('C91: a .mp4 skin with videoSkins off is no skin in both geometries: every cell packed natively (the video cell body only, the static skin kept), no ordered frame asked for, no video layer requested',
        off.n === 3 && off.native && off.slot === false && off.vid !== null && off.vid[0] === -1 && off.stat !== null && off.stat[0] === 3 &&
        off.jelly.join() === 'false/-1/1/false/false,true/3/1/false/false,false/-1/1/false/false' && off.asks === 0, JSON.stringify(off));
    dm.videoSkins = true;
    /* C91: Teams with the video cached (Teams shows no skins) */
    LMv.gameMode = ':teams';
    const teams = run();
    check('C91: Teams with a cached video skin: every cell packed natively without a skin in both geometries, no ordered frame asked for, no video layer requested',
        teams.n === 3 && teams.native && teams.slot === false && [teams.vid, teams.stat, teams.plain].every((s) => s !== null && s[0] === -1) &&
        teams.jelly.every((j) => j === 'false/-1/1/false/false') && teams.asks === 0, JSON.stringify(teams));
    LMv.gameMode = ':ffa';
    /* the jelly pack aborts or asks for a slot only for a requested video / canvas-only skin */
    check('C91: the jelly pack leaves the whole-frame fallback to a requested skin that is a video or canvas-only (a skin it does not request packs natively)',
        /if \(\s*skinRes\s*\.requested &&\s*skinRes\.layer <\s*0 &&\s*\(skinRes\.video \|\| skinRes\.canvasOnly\)\s*\)/.test(R('LMexpress/engine/core/render/render-pixi-cell-pack.js')));
}
/* C4 (PX-05): the slot of a cell with a chat line not drawn yet is bounded by the size its raster
 * will have (measured in the mass font before drawChat makes it), not the whole screen; a cell
 * whose layout is unknown (no nick height yet) keeps the full-screen slot */
{
    const pg = page('');
    const D4 = pg.dr as DrawRenderMock & Record<string, unknown>;
    const msg = 'hello world, this is a chat line';
    Object.assign(pg.ctx, {
        document: { createElement: () => ({ getContext: () => ({ font: '', measureText: (t: string) => ({ width: t.length * 6 }) }) }) },
        lmLabelFamily: (f: string | null) => f || 'sans-serif',
        defaultSettings: { massFontWeight: 'bold', massFontFamily: 'Ubuntu' },
        defaultmapsettings: {}
    });
    D4._lmLabelExt2D = function (this: Record<string, unknown>) { this._lmExtW = 0; this._lmExtH = 0; };
    D4._glSkinFrame = 7;
    const P4 = { canvas: { width: 800, height: 600 } };
    const O4 = { t: { a: 1, b: 0, c: 0, d: 1, e: 400, f: 300 } };
    const cell = (nickH: number | undefined) => ({ size: 100, x: 0, y: 0, targetNick: 'A', scale: 1, massSize: 40, massStrokeSize: 4, _lmNickH: nickH,
        lmChatLine: () => ({ time: 5, message: msg }) });
    const box = new Float64Array(4);
    const bounds = D4._lmPixiSlotBounds as (c: unknown, P: unknown, O: unknown, out: Float64Array) => boolean;
    bounds.call(D4, cell(30), P4, O4, box);
    /* the bubble drawChat will draw: 2 * stroke + the text at font size 20, centred on the cell */
    const half = (20 / 10 * msg.length * 6 + 2 * 4) / 2;
    check('C4: a chat line not drawn yet: its slot is bounded (not the whole screen) and holds the bubble it will draw',
        !(box[0] === 0 && box[1] === 0 && box[2] === 800 && box[3] === 600) && box[0] <= 400 - half && box[2] >= 400 + half && box[1] > 0 && box[3] < 600, Array.from(box).join());
    bounds.call(D4, cell(undefined), P4, O4, box);
    check('C4: no nick layout known yet: the full-screen slot as before', box[0] === 0 && box[1] === 0 && box[2] === 800 && box[3] === 600, Array.from(box).join());
}
/* C10 (PX-12D): with PixiJS a label its atlas slot could not take (a failed GPU copy) goes to its
 * own texture: no label miss, the frame is not marked bad for a fresh slot (it stays quarantined
 * until the next frame start); when the own texture fails too it is a miss as before */
{
    const pt = page('?renderer=pixi', makeStorage()), Dt = pt.dr as DrawRenderMock & Record<string, unknown>;
    vm.runInContext('var lmTextAtlasFree = function (al, sl) { if (sl) sl.freed = true; };' +
        'window._lmMergeDescriptors(window.drawRender, {' + ['_lmTextStore', '_lmTextAtlasPut', '_lmTextStageQuarantine'].map((n) => method(text, n).replace(/,\s*$/, '')).join(',\n') + '});', pt.ctx);
    const glT = { TEXTURE1: 1, TEXTURE0: 0, TEXTURE_2D: 2, READ_FRAMEBUFFER: 3, isContextLost: () => false, activeTexture() { }, bindTexture() { }, bindFramebuffer() { } };
    const atlas = { gl: glT, alloc: {}, stage: undefined as unknown };
    const own: unknown[] = [];
    let ownOk = true;
    Object.assign(Dt, {
        gl: null, _lmPixi: { frameN: 9, textBadFrame: 3 }, _lmPixiTextMiss: false,
        _lmTextGl: () => glT, _lmTextAtlasGet: () => atlas, _lmTextStageFlush() { },
        _lmTextAtlasSlot: () => ({ page: 0, x: 0, y: 0, cw: 64, h: 16 }),
        /* no bank for the slot: the copy throws inside _lmTextAtlasPut */
        _lmTextAtlasBankOf: () => null,
        _lmPixiTextOwnPut: (e: Record<string, unknown>, w: number, h: number, at: unknown, st: unknown) => { own.push([w, h, at, st]); if (ownOk) { e.pxSrc = {}; e.tex = {}; } return ownOk; }
    });
    const entry: Record<string, unknown> = { tex: null, slot: null, w: 0, h: 0 };
    const stored = (Dt._lmTextStore as (e: unknown, w: number, h: number, at: unknown) => boolean)(entry, 40, 16, [40, 16]);
    const P10 = Dt._lmPixi as { textBadFrame?: number };
    check('C10: a label its fresh atlas slot could not take: its own texture (no miss, frame not marked bad, slot left quarantined)',
        stored === true && own.length === 1 && entry.slot === null && !!entry.tex && Dt._lmPixiTextMiss === false && P10.textBadFrame === 3 &&
        !!Dt._lmTextStageBad && (Dt._lmTextStageBad as { slots: Set<unknown> }).slots.size === 1, JSON.stringify({ stored, own: own.length, miss: Dt._lmPixiTextMiss, bad: P10.textBadFrame }));
    ownOk = false;
    Dt._lmTextStageBad = null;
    const entry2: Record<string, unknown> = { tex: null, slot: null, w: 0, h: 0 };
    const stored2 = (Dt._lmTextStore as (e: unknown, w: number, h: number, at: unknown) => boolean)(entry2, 40, 16, [40, 16]);
    check('C10: its own texture failing too: the label miss as before (the frame goes to Canvas2D)', stored2 === false && Dt._lmPixiTextMiss === true);
}
/* #74 B4: a label's own texture is one transaction. Each of the 4 GL state restores that throws fails it: a
 * fresh texture is destroyed and the entry keeps its previous one; a reused texture (maybe half written) is
 * retired from the entry. A failed fresh upload keeps the previous texture too; success publishes as before */
{
    type Src = { destroyed: boolean; destroy(): void };
    type OwnE = { pxSrc: Src | null; tex: object | null; pxGen: number; pxW: number; pxH: number; pxPinned: number };
    const ptextSrc = R('LMexpress/engine/core/render/render-pixi-text.js');
    let failAt = '', made: Src | null = null;
    const mk = (): Src => ({ destroyed: false, destroy() { this.destroyed = true; } });
    /* getParameter hands out 'saved': a call with it is a restore of the finally */
    const glO = new Proxy({} as Record<string, unknown>, { get: (_t, k: string) => /^[A-Z]/.test(k) ? k : (...a: unknown[]) => {
        if (k === 'getParameter') return 'saved';
        if (k === 'isContextLost') return false;
        if (k === failAt && (failAt === 'texSubImage2D' || a.indexOf('saved') >= 0)) throw new Error(k + ' fixture');
        return undefined;
    } });
    const T = vm.runInNewContext('({' + [...['_lmPixiTextOwnPut', '_lmTextOwnFree'].map((n) => method(ptextSrc, n)), ...RAWGL, method(pgl, '_lmGlStReset')].join(',') + '})', {
        window: { PIXI: { TextureSource: function () { made = mk(); return made; } } }
    }) as { _lmPixiTextOwnPut(e: OwnE, w: number, h: number, at: unknown, st: unknown): boolean };
    Object.assign(T, { _lmPixi: { lost: false, frameN: 5, rawGl: false, renderer: { texture: { getGlSource: () => ({ texture: {} }) } } },
        _lmTextGl: () => glO, _lmGlGen: 1, _lmUpPremul: false, _textCanvas: {} });
    const bad: string[] = [];
    for (const site of ['bindFramebuffer', 'pixelStorei', 'bindTexture', 'activeTexture', 'texSubImage2D', '']) {
        for (const reuse of [false, true]) {
            const oldSrc = mk(), oldTex = {}, e: OwnE = { pxSrc: oldSrc, tex: oldTex, pxGen: 1, pxW: 20, pxH: reuse ? 10 : 8, pxPinned: -1 };
            made = null; failAt = site;
            const r = T._lmPixiTextOwnPut(e, 20, 10, null, null);
            failAt = '';
            const fresh = made as Src | null;
            const ok = site === ''
                ? r === true && (reuse ? e.pxSrc === oldSrc && !oldSrc.destroyed && !fresh : e.pxSrc === fresh && !!fresh && !fresh.destroyed && oldSrc.destroyed && e.pxH === 10)
                : r === false && (reuse ? e.pxSrc === null && e.tex === null && oldSrc.destroyed && !fresh
                    : !!fresh && fresh.destroyed && e.pxSrc === oldSrc && e.tex === oldTex && !oldSrc.destroyed && e.pxH === 8);
            if (!ok) bad.push((site || 'success') + (reuse ? ' reused' : ' fresh'));
        }
    }
    check('B4: a throwing restore (read framebuffer, premultiply, texture binding, active unit) or upload fails the own label texture: a fresh one destroyed with the previous kept, a reused one retired; success publishes',
        bad.length === 0, bad.join(', '));
}
/* PX-LINK-UPLOAD B: the shared linker deletes its temporary shaders and a failed program whatever throws,
 * null for an optional program, an Error for a mandatory one */
{
    const LK = vm.runInNewContext('({' + method(pgl, '_lmGlLinkProgram') + '})', { console: { warn() { /* not counted */ } } }) as
        { _lmGlLinkProgram(gl: unknown, vs: string, fs: string, label: string, throws?: boolean): unknown };
    interface LinkOpt { at?: string; nth?: number; bad?: 'compile' | 'link'; lost?: boolean; throws?: boolean; delThrow?: boolean }
    const linkRun = (opt: LinkOpt) => {
        let made = 0, nulls = 0;
        const live = new Set<number>(), seen: Record<string, number> = {}, tried: number[] = [];
        const hit = (k: string): boolean => { seen[k] = (seen[k] || 0) + 1; return opt.at === k && seen[k] === (opt.nth || 1); };
        const gl: Record<string, unknown> = {
            VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
            createShader() { if (opt.at === 'createShader' && ++nulls === (opt.nth || 1)) return null; const id = ++made; live.add(id); return { id }; },
            createProgram() { if (opt.at === 'createProgram') return null; const id = ++made; live.add(id); return { id }; },
            deleteShader(o: { id: number }) { tried.push(o.id); if (opt.delThrow) throw new Error('deleteShader threw'); live.delete(o.id); },
            deleteProgram(o: { id: number }) { tried.push(o.id); if (opt.delThrow) throw new Error('deleteProgram threw'); live.delete(o.id); },
            isContextLost() { return !!opt.lost; },
            getShaderParameter() { if (hit('getShaderParameter')) throw new Error('status threw'); return opt.bad !== 'compile'; },
            getProgramParameter() { if (hit('getProgramParameter')) throw new Error('status threw'); return opt.bad !== 'link'; }
        };
        for (const k of ['shaderSource', 'compileShader', 'getShaderInfoLog', 'attachShader', 'linkProgram', 'detachShader', 'getProgramInfoLog']) {
            gl[k] = () => { if (hit(k)) throw new Error(k + ' threw'); return 'log'; };
        }
        let out: unknown, thrown: unknown = null;
        try { out = LK._lmGlLinkProgram(gl, 'vs', 'fs', 'T', opt.throws); } catch (e) { thrown = e; }
        const outId = out ? (out as { id: number }).id : -1;
        return { out, thrown, made, left: Array.from(live).filter((id) => id !== outId).length, tried: tried.slice().sort((a, b) => a - b).join(), outId };
    };
    const ok1 = linkRun({});
    const cases: [string, LinkOpt][] = [
        ['fragment compile throws', { at: 'compileShader', nth: 2 }], ['vertex source throws', { at: 'shaderSource' }],
        ['null fragment shader', { at: 'createShader', nth: 2 }], ['compile log lookup throws', { bad: 'compile', at: 'getShaderInfoLog' }],
        ['compile status false', { bad: 'compile' }], ['null program', { at: 'createProgram' }],
        ['second attach throws', { at: 'attachShader', nth: 2 }], ['link throws', { at: 'linkProgram' }],
        ['link status false', { bad: 'link' }], ['second detach throws', { at: 'detachShader', nth: 2 }],
        ['context lost during link', { lost: true }]
    ];
    const bad = cases.filter(([, o]) => { const r = linkRun(o); return r.out !== null || r.thrown !== null || r.left !== 0 || r.made === 0; }).map(([k]) => k);
    const mand = linkRun({ at: 'linkProgram', throws: true });
    check('PX-LINK-UPLOAD B: the linker keeps only a linked program (3 made, both shaders deleted); a throw, null object, failed status or loss deletes all it made and returns null',
        ok1.made === 3 && ok1.left === 0 && !!ok1.out && ok1.thrown === null && bad.length === 0, bad.join(', '));
    check('PX-LINK-UPLOAD B: a mandatory program throws one Error after the same cleanup',
        mand.out === undefined && mand.left === 0 && mand.made === 3 && /linkProgram threw/.test(String((mand.thrown as Error | null)?.message)));
    /* PX-LINK-UPLOAD E: deleteShader and deleteProgram that throw: every other object is still deleted (each
     * delete tried once), no delete error escapes or replaces the original one, a linked program is kept */
    const delOk = linkRun({ delThrow: true });
    const delBad = ([['fragment compile throws', { at: 'compileShader', nth: 2 }, '1,2'], ['link status false', { bad: 'link' }, '1,2,3'], ['link throws', { at: 'linkProgram' }, '1,2,3'],
        ['second detach throws', { at: 'detachShader', nth: 2 }, '1,2,3'], ['context lost during link', { lost: true }, '1,2,3']] as [string, LinkOpt, string][])
        .filter(([, o, want]) => { const r = linkRun(Object.assign({ delThrow: true }, o)); return r.out !== null || r.thrown !== null || r.tried !== want; }).map(([k]) => k);
    const delMand = linkRun({ at: 'linkProgram', throws: true, delThrow: true });
    check('PX-LINK-UPLOAD E: throwing deleteShader / deleteProgram: cleanup continues over every object (shaders after the failed program), null returned, the linked program kept; a mandatory one throws its original Error',
        delOk.outId === 3 && delOk.thrown === null && delOk.tried === '1,2' && delBad.length === 0 &&
        delMand.out === undefined && delMand.tried === '1,2,3' && /linkProgram threw/.test(String((delMand.thrown as Error | null)?.message)), delBad.join(', '));
}
/* PX-30: the skin upload program is published only whole; a failure deletes the program, VAO, FBO and textures it made */
{
    const putRun = (failAt: string) => {
        const live = new Set<string>(), used: unknown[] = [];
        let n = 0;
        const make = (k: string) => () => { if (k === failAt) throw new Error(k + ' threw'); const id = k + (++n); live.add(id); return { id }; };
        const gl = new Proxy({ TEXTURE0: 0, TEXTURE2: 2, TEXTURE3: 3 } as Record<string, unknown>, { get: (t, k: string) => k in t ? t[k] :
            /^create/.test(k) ? make(k) : /^delete/.test(k) ? (o: { id: string }) => { live.delete(o.id); } : () => { if (k === failAt) throw new Error(k + ' threw'); } });
        const P = vm.runInNewContext('({' + method(pgl, 'initWebGLSkinPut') + '})', { console: { warn() { /* expected */ } }, lmSkinUnpremulLut: () => new Uint8Array(1) }) as
            { initWebGLSkinPut(gl: unknown, link: unknown): void; _lmSkinPut: { prog: { id: string }; lut: { id: string } } | null; _lmGlProgram(gl: unknown, p: unknown): void };
        P._lmGlProgram = (_g: unknown, p: unknown) => { used.push(p); };
        P.initWebGLSkinPut(gl, () => { if (failAt === 'link') return null; const id = 'prog' + (++n); live.add(id); return { id }; });
        return { put: P._lmSkinPut, live: live.size, last: used[used.length - 1] };
    };
    const okPut = putRun('');
    const fails = ['createVertexArray', 'createTexture', 'texImage2D', 'uniform1i', 'link'].map((k) => [k, putRun(k)] as const)
        .filter(([, r]) => r.put !== null || r.live !== 0 || r.last !== undefined && r.last !== null).map(([k]) => k);
    check('PX-30: initWebGLSkinPut publishes the whole upload program; a throw part way deletes every handle it made and leaves _lmSkinPut null',
        !!okPut.put && okPut.live === 5 && !!okPut.put.prog && !!okPut.put.lut && fails.length === 0, fails.join(', '));
}
/* ---- P4: jelly ---- */
check('jelly: the GLSL (_lmGlslJelly) and the vertex/index writer (_lmJellyPack) of the PixiJS meshes; no WebGL jelly submit (#74 R)',
    !/initWebGLJellyRenderer\(|drawWebGLCellBatch\(/.test(cells) && /this\._lmGlslJelly\(\)/.test(pcells) && /var jn = this\._lmJellyPack\(cellsArray\);/.test(pcells) && !/#version 300 es/.test(pcells));
check('jelly: capacity changes are CPU only (PixiJS meshes take the arrays), no raw GL buffer resize',
    /if \(!this\._lmPixi\)\s+return false;/.test(method(cells, 'ensureWebGLJellyCapacity')) && !/gl\.(bindBuffer|bufferData)\(/.test(method(cells, 'ensureWebGLJellyCapacity')));
check('jelly: PixiJS draws it with LEQUAL around its meshes and the bands without depth writes',
    /_lmRawGlDepth\(r\.gl, true\)[\s\S]*P\.jellyFill = make\(false\)[\s\S]*_lmRawGlDepth\(r\.gl, false\)/.test(pcells) && /st\.depthMask = !stroke;/.test(pcells));
/* ---- the opponent-colour bands off #canvas ---- */
const cm = RCM();
check('opponent bands: one rule (_lmOppBand) for Cell.draw and the PixiJS band mesh; Cell.draw leaves them out in a frame PixiJS drew them',
    /var _lmBand = drawRender\._lmOppBand\(this\);\s+if \(_lmBand && drawRender\._lmOppBandsAt !== drawRender\._glSkinFrame\)/.test(cm) &&
    /var col = this\._lmOppBand\(c\);/.test(pcells) && /this\._lmOppBandsAt = frame;/.test(pcells) && !/oppColors && !defaultmapsettings\.oppRings && !this\.isFood && !defaultmapsettings\.cellContours && LM\.gameMode != ":teams" && this\.oppColor\) \{\s+style\.save\(\);\s+style\.beginPath\(\);\s+style\.arc\(this\.x, this\.y, y \+ 5/.test(cm));
/* ---- P5 / P6 / P8: what Canvas2D drew around the cells, the background and the land ---- */
/* renderFrame and its phases: render-frame.js and the page layer phases of render-frame-layers.js (POSTR-FRAME-C) */
const pfx = R('LMexpress/engine/core/render/render-pixi-fx.js'), ov = ROV(), fxOwners = pfx + ov,
    frameSrc = R('LMexpress/engine/core/render/render-frame.js') + R('LMexpress/engine/core/render/render-frame-layers.js');
check('one GLSL each: the line (_lmGlslLine), bubble (_lmGlslBubble), multibox ring (_lmGlslMbRing) and land material (_lmGlslElMap) programs (PixiJS meshes; no main-context programs, #74 R)',
    !/var lineGlsl = |var bubbleGlsl = /.test(shaders) && /this\._lmGlslMbRing\(\)/.test(pfx) &&
    !/var materialGlsl = /.test(land) && /this\._lmGlslElMap\(\)/.test(pworld) && ['_lmGlslLine', '_lmGlslMbRing', '_lmGlslFood', '_lmGlslElMap', '_lmGlslBubble'].every((g) => ov.indexOf('this.' + g + '()') > 0) &&
    [ '_lmGlslSoftDisc', '_lmGlslWaveAnnulus', '_lmGlslDangerRect', '_lmGlslBorderShadow', '_lmGlslGhostBlur' ].every(g => shadersSrc.includes(g+'() {') && !fxOwners.includes(g+'() {') && fxOwners.includes('this.'+g+'()')));
check('one instance writer each: cursor bubbles (_lmBubblePack), lines (_lmLinePack), multibox rings (buildWebGLMultiboxRingData / _lmMbRingPut) for the PixiJS meshes',
    /this\._lmBubblePack\(players, /.test(pfx) && /this\._lmLinePack\(players, /.test(pfx) && !/drawWebGLMultiboxRings\(|drawWebGLSelectedRing\(/.test(shapes) &&
    /this\.buildWebGLMultiboxRingData\(lists, B\.data, max\)/.test(pfx) && /this\._lmMbRingPut\(cell, (B\.data|one), 0\)/.test(pfx));
check('bubbles, lines and the label pass ring go to PixiJS only (no WebGL batch, #74 R)',
    /if \(!this\._lmPixi\)\s+return false;\s+return !!\(players && players\.length\) && this\.drawPixiBubbles\(/.test(shapes) && /if \(!this\._lmPixi\)\s+return false;\s+return !!\(players && players\.length\) && this\.drawPixiLines\(/.test(shapes) &&
    /if \(this\._lmPixi\)\s+this\._lmPixiRingOne\(cell\);/.test(text));
check('renderFrame: the callers of #canvas under the cells and over the cells (P8: the spawn burst) draw on the stand-in contexts when PixiJS draws (else as before)',
    /this\.drawSectors\(\s*_pxU \|\| this\.ctx,/.test(frameSrc) && /defaultmapsettings\.borderGlow[\s\S]{0,220}this\._lmPixiBorderCtx\([\s\S]{0,260}var _bDraw = \(bc\) => this\.drawMapBorders\(bc,[\s\S]{0,400}if \(_bBorderCtx\)\s+_bDraw\(_bBorderCtx\);\s+else if \(!\(this\._lmPixi && this\._lmPxRasterIn\(1, _bDraw\)\)\)\s+_bDraw\(this\.ctx\);/.test(frameSrc) && /this\.drawVirusesRange\(_pxU \|\| this\.ctx, LM\.viruses\)/.test(frameSrc) &&
    /if \(!\(_pxU && this\._lmPixiWith\(2, 'drawHelpers'\)\)\)\s+this\.drawHelpers\(\);/.test(frameSrc) && /if \(!\(_pxU && this\._lmPixiGhosts\(\)\)\)\s+this\.drawGhostCells\(\);/.test(frameSrc) &&
    /if \(_pxO\)\s+_lmFxCtx = _pxO;/.test(frameSrc) && /this\.drawSpawnEffect\(_pxO \|\| _lmFxReal\);/.test(frameSrc));
/* PM-7: the team pie and the Expanding Land death cinematic stay on overlayCanvas (over the marks
 * Cell.draw puts there) under PixiJS as under WebGL (master's order), not in a layer under those marks;
 * PixiJS shows the whole overlay above everything of its stage (POSTR-RETIRE-B, below) */
{
    const ov = frameSrc.slice(frameSrc.indexOf('            if (this.overlayCanvas) {\n                var oCtx'));
    check('PM-7: under PixiJS the team pie and the death cinematic are drawn on overlayCanvas as with WebGL (no PixiJS route for them)',
        !/\b_pxS\b|_lmPixiScreen|_lmPixiPie/.test(frameSrc) && !/_lmPixiPie|P\.pieDirty|drawPieChart/.test(pfx) &&
        /oCtx\.drawImage\(this\.pieChart, _lmPieX\(/.test(ov) && /_drawExpandingLandDeathSnapshotCell\(oCtx, pCell, curX, curY, curR, alpha\);/.test(ov) &&
        /oCtx\.drawImage\(blob, ptX - ptR, ptY - ptR, ptR \* 2, ptR \* 2\);/.test(ov) && /this\._lmOverlayFxShown = true;/.test(ov));
}
/* POSTR-RETIRE-B: the overlay is a 2D canvas off the page (no DOM layer over the PixiJS canvas): PixiJS
 * shows it in the top layer of its stage, after the layer over the cells; a frame without PixiJS draws
 * it on #canvas last (_lmFrameOverlayOut) */
{
    const sgOv = init.slice(init.indexOf('            if (!this.overlayCanvas) {'), init.indexOf('             * ABSOLUTE RENDER STACK'));
    check('POSTR-RETIRE-B: the scene gate makes the overlay canvas without putting it on the page (no parent, no z-index)',
        /document\.createElement\(\s*'canvas'\s*\)/.test(sgOv) && !/appendChild|insertBefore|zIndex/.test(sgOv) &&
        !/overlayCanvas\.style\.(zIndex|width|height)/.test(init));
    check('POSTR-RETIRE-B: the top layer is the last of the stage; _lmPixiPresent shows the overlay there after the #canvas overlays, _lmPixiDrop frees it; renderFrame draws it on #canvas last without PixiJS',
        /\['bg', 'grid', 'map', 'rings', 'help', 'food', 'debris', 'under', 'bridge', 'bands', 'cells', 'text', 'over', 'top'\]/.test(pinit) &&
        /\/\*[^\n]*the overlay on top \*\/\s+this\._lmPixiExtras\(P, true\);\s+if \(typeof this\._lmPixiOverlay === 'function'\)\s+this\._lmPixiOverlay\(P\);/.test(pinit) &&
        /this\._lmPixiBridgeFree\(P\.bridge\);\s+if \(typeof this\._lmPixiOverlayFree === 'function'\)\s+this\._lmPixiOverlayFree\(P\);\s+P\.bridge = null;/.test(pinit) &&
        /_lmPixiOverlayFree\(P\) \{\s+this\._lmPixiBridgeFree\(P\.overlay\);\s+this\._lmPixiBridgeFree\(P\.ovFade\);\s+P\.overlay = P\.ovFade = null;/.test(frameSrc) &&
        /if \(typeof this\._lmPixiOverlayMissed === 'function'\)\s+this\._lmPixiOverlayMissed\(on\);\s+if \(failed && this\._lmPixi === P/.test(pinit) &&
        /this\._lmFrameTopOverlay\(this\._lmFramePie\(\)\);\s+this\._lmFrameOverlayOut\(\);/.test(frameSrc));
    interface OvPt { x: number; y: number; set(x: number, y: number): void }
    const pt = (): OvPt => { const p: OvPt = { x: 0, y: 0, set(x: number, y: number) { p.x = x; p.y = y; } }; return p; };
    const kids: unknown[] = [];
    const top = { visible: true, rotation: 0, scale: pt(), pivot: pt(), position: pt(), kids, addChild(s: unknown) { kids.push(s); } };
    top.scale.set(1, 1);
    const cv = { width: 0, height: 0, style: { display: 'none' } };
    let made = 0, syncs = 0;
    type OvD = { overlayCanvas: typeof cv; _lmOvRot?: number; _lmOvScale?: number; _lmOvX?: number; _lmOvY?: number; _lmPixiOverlay(P: unknown): void;
        _lmPixiBridge(c: unknown): unknown; _lmPixiBridgeSync(): void; _lmPixiBridgeFree(): void };
    const D: OvD = {
        overlayCanvas: cv, _lmPixiOverlay() { },
        _lmPixiBridge(c: unknown) { made++; return { canvas: c, sprite: { n: made } }; },
        _lmPixiBridgeSync() { syncs++; },
        _lmPixiBridgeFree() { }
    };
    /* the real methods over the stand-in */
    const ovM: object = vm.runInNewContext('({' + method(frameSrc, '_lmPixiOverlay') + ',' + method(frameSrc, '_lmPixiOverlayFade') + '})');
    Object.assign(D, ovM);
    const P = { layers: { top } };
    const at = (): string => [top.visible, made, syncs, top.kids.length, +top.rotation.toFixed(3), +top.scale.x.toFixed(3), top.pivot.x, top.pivot.y, top.position.x, top.position.y].join(',');
    const seen: string[] = [];
    D._lmPixiOverlay(P); seen.push(at());
    cv.width = 800; cv.height = 600; cv.style.display = 'block';
    D._lmPixiOverlay(P); seen.push(at());
    D._lmPixiOverlay(P); seen.push(at());
    D._lmOvRot = -0.1; D._lmOvScale = 1 / 0.8; D._lmOvX = 300; D._lmOvY = 200;
    D._lmPixiOverlay(P); seen.push(at());
    D._lmOvRot = 0; D._lmOvScale = 1;
    D._lmPixiOverlay(P); seen.push(at());
    cv.style.display = 'none';
    D._lmPixiOverlay(P); seen.push(at());
    check('POSTR-RETIRE-B: _lmPixiOverlay: hidden overlay not drawn (no upload); shown: one sprite made once and uploaded each frame; the entrance taken back around the map centre while the death cinematic plays, then the layer in place again',
        seen.join(' | ') === 'false,0,0,0,0,1,0,0,0,0 | true,1,1,1,0,1,0,0,0,0 | true,1,2,1,0,1,0,0,0,0 | true,1,3,1,-0.1,1.25,300,200,300,200 | true,1,4,1,0,1,0,0,0,0 | false,1,4,1,0,1,0,0,0,0',
        seen.join(' | '));
}
/* POSTR-RETIRE-B2: the death cinematic during the first 15% of the join entrance stays opaque (as its
 * own layer at 7b7c60618): the PixiJS canvas stays opaque and the layers under the top layer are faded
 * in the stage, a black 'erase' sprite at alpha 1 - fade under the overlay, over the whole canvas */
{
    interface FdPt { x: number; y: number; set(x: number, y: number): void }
    const pt = (): FdPt => { const p: FdPt = { x: 0, y: 0, set(x: number, y: number) { p.x = x; p.y = y; } }; return p; };
    type FdSprite = { n: number; visible: boolean; blendMode: string; alpha: number; x: number; y: number; width: number; height: number };
    const sprite = (n: number): FdSprite => ({ n, visible: false, blendMode: 'normal', alpha: 1, x: 0, y: 0, width: 0, height: 0 });
    const kids: FdSprite[] = [];
    const top = { visible: false, rotation: 0, scale: pt(), pivot: pt(), position: pt(), kids,
        addChild(s: FdSprite) { kids.push(s); }, setChildIndex(s: FdSprite, i: number) { kids.splice(kids.indexOf(s), 1); kids.splice(i, 0, s); } };
    top.scale.set(1, 1);
    const cv = { width: 800, height: 600, style: { display: 'block' } };
    let made = 0;
    const fills: string[] = [];
    type FdD = { overlayCanvas: typeof cv; canvasWidth: number; canvasHeight: number; _lmOvRot?: number; _lmOvScale?: number; _lmOvX?: number; _lmOvY?: number; _lmOvFade?: number;
        _lmPixiOverlay(P: unknown): void; _lmPixiBridge(c: unknown): { canvas: unknown; sprite: FdSprite }; _lmPixiBridgeSync(): void; _lmPixiBridgeFree(): void };
    const D: FdD = {
        overlayCanvas: cv, canvasWidth: 800, canvasHeight: 600, _lmPixiOverlay() { },
        _lmPixiBridge(c: unknown) { made++; return { canvas: c, sprite: sprite(made) }; },
        _lmPixiBridgeSync() { },
        _lmPixiBridgeFree() { }
    };
    const doc = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ set fillStyle(v: string) { fills.push(v); }, fillRect(...a: number[]) { fills.push(a.join(' ')); } }) }) };
    Object.assign(D, vm.runInNewContext('({' + method(frameSrc, '_lmPixiOverlay') + ',' + method(frameSrc, '_lmPixiOverlayFade') + '})', { document: doc }));
    const P: { layers: { top: typeof top }; ovFade?: { sprite: FdSprite } } = { layers: { top } };
    /* the entrance at 10% (fade 0.444), turned 0.12 rad and scaled 0.6 around (300, 200); the death cinematic on */
    const fade = (0.1 / 0.15) ** 2, rot = 0.12, sc = 0.6, Ox = 300, Oy = 200;
    D._lmOvFade = fade; D._lmOvRot = -rot; D._lmOvScale = 1 / sc; D._lmOvX = Ox; D._lmOvY = Oy;
    D._lmPixiOverlay(P);
    const F = P.ovFade ? P.ovFade.sprite : sprite(0);
    /* every canvas corner, through the inverse of the top layer's place (pivot = position = O), falls in the sprite */
    const covers = !!P.ovFade && [[0, 0], [800, 0], [0, 600], [800, 600]].every(([px, py]) => {
        const s = top.scale.x, r = top.rotation, qx = (px - Ox) / s, qy = (py - Oy) / s;
        const lx = Ox + Math.cos(-r) * qx - Math.sin(-r) * qy, ly = Oy + Math.sin(-r) * qx + Math.cos(-r) * qy;
        return lx >= F.x && ly >= F.y && lx <= F.x + F.width && ly <= F.y + F.height;
    });
    const on = !!P.ovFade && F.visible === true && F.blendMode === 'erase' && Math.abs(F.alpha - (1 - fade)) < 1e-12 && kids.length === 2 && kids[0] === F && kids[1].n === 2 &&
        kids[1].visible === true && top.visible && Math.abs(top.rotation + rot) < 1e-12 && fills.join(';') === '#000;0 0 1 1';
    D._lmPixiOverlay(P);
    const once = made === 2 && kids.length === 2;
    /* the overlay hidden (between the cinematic's frames): the fade still drawn, the overlay sprite not */
    cv.style.display = 'none';
    D._lmPixiOverlay(P);
    const fadeOnly = top.visible && F.visible === true && kids[1].visible === false;
    /* the entrance's fade over (or no cinematic): no fade sprite; a hidden overlay hides the layer */
    D._lmOvFade = 1;
    D._lmPixiOverlay(P);
    const off = !top.visible && F.visible === false;
    cv.style.display = 'block';
    D._lmPixiOverlay(P);
    const back = top.visible && F.visible === false && kids[1].visible === true;
    check('POSTR-RETIRE-B2: _lmPixiOverlayFade: during the entrance\'s fade with the death cinematic, one black 1x1 sprite (made once) with blend erase at alpha 1 - fade, first in the top layer (under the overlay), covering every canvas corner through the layer\'s place; the overlay hidden: the fade alone; fade over: hidden',
        on && covers && once && fadeOnly && off && back, JSON.stringify({ on, covers, once, fadeOnly, off, back, F, fills }));
}
/* PX-3: the background picture is never moved into the PixiJS canvas (it would cover Dying Light's side
 * figures above backgroundCanvas and the overlays at #canvas's place, Practice and Replay Studio) */
check('PixiJS: the background picture stays on backgroundCanvas (no PixiJS background route)',
    !/_lmPixiBackground|_pxBgOk|_lmBgPx/.test(frameSrc + R('LMexpress/engine/core/render/render-pixi-fx.js') + R('LMexpress/engine/core/render/render-pixi-init.js')) &&
    /if \(\s*this\.backgroundCtx &&\s+\/\* the same background drawCustomBackgrounds draws/.test(frameSrc));
/* the stand-in 2D context on stand-ins of its batches (no PixiJS) */
const fxPage = page('?renderer=pixi', makeStorage());
const FD = fxPage.dr, batches: Array<{ kind: string; data: Float32Array; n: number; mesh: Record<string, unknown> }> = [], groups: Array<{ a: number; children: unknown[]; addChild(m: unknown): void }> = [], quads: Array<[number, number, number, number, unknown, { premul?: boolean; font?: string; h: number }]> = [];
Object.assign(FD, { scale: 1, dpr: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600, _lmPixi: { fxMiss: 0 } });
FD._lmPixiFxBatch = (_L: unknown, kind: unknown) => { const bk = { kind: kind as string, data: new Float32Array(64), n: 0, mesh: { kind } }; batches.push(bk); return bk; };
FD._lmPixiFxSubmit = () => { };
FD._lmPixiFxGroup = (_L: unknown, a: unknown) => { const g = { a: a as number, children: [] as unknown[], addChild(m: unknown) { this.children.push(m); } }; groups.push(g); return g; };
FD._textCtx = { font: '', textAlign: 'center', textBaseline: 'middle', measureText(this: { textAlign: string; textBaseline: string }, t: string) {
    /* 10 px per letter, ascent 8 / descent 2 around the alphabetic baseline */
    const ln = t.length * 10, al = this.textAlign, bl = this.textBaseline;
    return { width: ln, actualBoundingBoxLeft: al === 'center' ? ln / 2 : al === 'end' || al === 'right' ? ln : 0, actualBoundingBoxAscent: bl === 'middle' ? 5 : bl === 'top' ? 0 : 8 };
} };
FD.getOrCreateTextTexture = (t: string, font: string, fill: string, stroke: string, sw: number) => ({ w: t.length * 10 + 2, h: 14, slot: { x: 0, y: 0, page: 0 }, font, fill, stroke, sw });
/* the stand-in's own text entries (premultiplied texels); h as _lmRasterText makes it (1.4 x the font size) */
FD._lmPixiTextBeginOnce = () => true;
FD._lmTextOk = () => true;
FD._lmTextCached = (_key: unknown, _s: unknown, t: unknown, font: unknown, fill: unknown, stroke: unknown, sw: unknown, premul: unknown) => ({ w: String(t).length * 10 + 2, h: Math.ceil(1.4 * +/(\d+)px/.exec(String(font))![1]), slot: { x: 0, y: 0, page: 0 }, font, fill, stroke, sw, premul });
FD._lmTextQuadAt = (e: { fill: unknown; premul?: boolean; font?: string; h: number }, x: number, y: number, hw: number, hh: number) => { quads.push([x, y, hw, hh, e.fill, e]); return true; };
/* where the label rasterizer puts the alphabetic baseline: its own method (render-pixi-label-atlas.js) */
const lbSrc = /\n {8}_lmLabelBase\(px\) \{[\s\S]*?\n {8}\},/.exec(R('LMexpress/engine/core/render/render-pixi-label-atlas.js'));
FD._lmLabelBase = lbSrc ? (vm.runInNewContext('({' + lbSrc[0].slice(0, -1) + '})') as { _lmLabelBase: (...a: unknown[]) => unknown })._lmLabelBase : undefined;
check('render-pixi-label-atlas.js: _lmLabelBase found', !!FD._lmLabelBase);
FD._lmTextFlush = () => { FD._lmTextBatchN = 0; };
interface FakePixiCtx2D extends ElCtxMock {
    L: unknown;
    lineWidth: number;
    strokeStyle: string;
    fillStyle: unknown;
    globalAlpha: number;
    shadowColor: string;
    shadowBlur: number;
    textAlign: string;
    textBaseline: string;
    font: string;
    m: number[];
    _close(): void;
    beginPath(): void;
    arc(...a: unknown[]): void;
    closePath(): void;
    stroke(): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    setLineDash(a: number[]): void;
    fill(): void;
    save(): void;
    restore(): void;
    translate(x: number, y: number): void;
    rotate(a: number): void;
    createLinearGradient(x0: number, y0: number, x1: number, y1: number): { addColorStop(o: number, c: string): void };
    fillText(t: string, x: number, y: number): void;
}
const Ctx = FD._lmPixiCtxClass() as unknown as new (dr: DrawRenderMock, k: number) => FakePixiCtx2D, fxL = { c: { kids: [] as unknown[], addChild(m: unknown) { this.kids.push(m); } }, tgt: { segs: [], n: 0 } };
const cx = new Ctx(FD, 1);
cx.L = fxL;
const near = (a: number, b0: number, e?: number): boolean => Math.abs(a - b0) <= (e || 1e-3);
/* a full circle stroke: one ring instance, edges half a device pixel out (as the retired WebGL selected ring did) */
cx.lineWidth = 20; cx.strokeStyle = '#ffffff'; cx.globalAlpha = 0.75;
cx.beginPath(); cx.arc(100, 50, 90, 0, Math.PI * 2, false); cx.closePath(); cx.stroke(); cx._close();
let rb = batches[batches.length - 1];
check('stand-in: a full circle stroke (drawRing) is one ring instance: centre, outer r + w/2 + 0.5 px, inner ratio, colour x alpha',
    rb.kind === 'ring' && rb.n === 1 && rb.data[0] === 100 && rb.data[1] === 50 && near(rb.data[2], 100.5) && near(rb.data[3], 80.5 / 100.5) && near(rb.data[7], 0.75));
/* a closed rectangle: four segments, each lengthened by w/2 at both miter joints */
cx.globalAlpha = 1; cx.lineWidth = 10; cx.strokeStyle = '#ff0000';
cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(100, 0); cx.lineTo(100, 50); cx.lineTo(0, 50); cx.closePath(); cx.stroke(); cx._close();
rb = batches[batches.length - 1];
check('stand-in: a closed rectangle stroke is 4 line instances, miter joints closed (each end lengthened by w/2)',
    rb.kind === 'line' && rb.n === 4 && near(rb.data[0], -5) && near(rb.data[2], 105) && near(rb.data[4], 1) && near(rb.data[5], 0));
/* dashes along the whole path, as Canvas2D: [8, 6] over 30 units */
cx.setLineDash([8, 6]); cx.lineWidth = 2;
cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(30, 0); cx.stroke(); cx._close();
rb = batches[batches.length - 1];
check('stand-in: a dashed line [8, 6] of 30 units: dashes 0-8, 14-22, 28-30', rb.n === 3 && near(rb.data[0], 0) && near(rb.data[2], 8) && near(rb.data[8], 14) && near(rb.data[10], 22) && near(rb.data[16], 28) && near(rb.data[18], 30));
cx.setLineDash([]);
/* virus ranges: several circles in one path at alpha 0.1, filled once (their union) */
cx.fillStyle = '#33ff33'; cx.globalAlpha = 0.1;
cx.beginPath(); cx.moveTo(110, 0); cx.arc(0, 0, 110, 0, Math.PI * 2); cx.moveTo(150, 0); cx.arc(50, 0, 100, 0, Math.PI * 2); cx.fill(); cx._close();
rb = batches[batches.length - 1];
check('stand-in: a fill of several circles at alpha 0.1 is drawn once into a group at that alpha (Canvas2D fills the union), the discs at full alpha',
    groups.length === 1 && near(groups[0].a, 0.1) && rb.kind === 'disc' && rb.n === 2 && rb.data[2] === 110 && near(rb.data[6], 1) && groups[0].children[0] === rb.mesh);
/* ghosts: moveTo(centre) + arc, with a shadow of the same colour */
cx.globalAlpha = 0.3; cx.fillStyle = '#ffffff'; cx.shadowColor = '#ffffff'; cx.shadowBlur = 40;
cx.beginPath(); cx.moveTo(0, 0); cx.arc(0, 0, 200, 0, Math.PI * 2); cx.fill(); cx._close(); cx.shadowBlur = 0;
rb = batches[batches.length - 1];
check('stand-in: a ghost (moveTo its centre, arc, shadow) is one soft disc with that blur, alpha 0.3, no gradient',
    rb.kind === 'sdisc' && rb.n === 1 && rb.data[2] === 200 && near(rb.data[6], 0.3) && rb.data[7] === 40 && rb.data[11] === 1 && rb.data[12] === 1);
/* a gradient bubble as _lmDrawGradBubble draws it: alpha 1 at the top of the disc, 0 at the bottom */
cx.globalAlpha = 0.75;
cx.save(); cx.translate(500, 300); cx.rotate(0);
const grad = cx.createLinearGradient(0, -90, 0, 60 - 90); grad.addColorStop(0, '#00e6ff'); grad.addColorStop(1, '#00e6ff00');
cx.fillStyle = grad; cx.beginPath(); cx.arc(0, -60, 30, 0, Math.PI * 2, false); cx.fill(); cx.restore(); cx._close();
rb = batches[batches.length - 1];
const gAt = (dy: number): number => rb.data[11] + (rb.data[12] - rb.data[11]) * Math.min(1, Math.max(0, dy * rb.data[9] + rb.data[10]));
check('stand-in: a two-stop linear gradient fill of a disc (opponent / cursor bubble, FB arrow): soft disc, alpha 1 at its top, 0.5 at its centre, 0 at its bottom',
    rb.kind === 'sdisc' && rb.data[0] === 500 && rb.data[1] === 240 && near(gAt(-30), 1) && near(gAt(0), 0.5) && near(gAt(30), 0) && cx.m[4] === 0);
/* PX-32: a gradient lies in the space it was created in, not the one of the fill */
{
    const gc = cx as unknown as FakePixiCtx2D & { scale(x: number, y: number): void; createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): { addColorStop(o: number, c: string): void } };
    const discAt = (fs: unknown, x: number, y: number, r: number) => { gc.fillStyle = fs; gc.beginPath(); gc.arc(x, y, r, 0, Math.PI * 2, false); gc.fill(); gc._close(); return batches[batches.length - 1]; };
    const lin = (x0: number, y0: number, x1: number, y1: number) => { const g = gc.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, '#00e6ff'); g.addColorStop(1, '#00e6ff00'); return g; };
    gc.globalAlpha = 1;
    gc.save(); gc.translate(100, 50); const g1 = lin(0, 0, 20, 0); gc.restore();
    const b1 = discAt(g1, 110, 50, 5);
    gc.save(); gc.translate(100, 50); gc.scale(2, 1); const g2 = lin(0, 0, 10, 10); gc.restore();
    const b2 = discAt(g2, 120, 50, 5);
    gc.save(); gc.translate(100, 50); gc.scale(2, 2); const g3 = gc.createRadialGradient(0, 0, 0, 0, 0, 10); g3.addColorStop(0, '#ffffff'); g3.addColorStop(1, '#ffffff00'); gc.restore();
    const b3 = discAt(g3, 100, 50, 20);
    check('stand-in PX-32: a linear gradient made under translate / translate+scale(2, 1) and filled after restore: t 0.5 at the middle (the creation transform, its inverse transpose)',
        b1.kind === 'sdisc' && near(b1.data[10], 0.5) && b2.kind === 'sdisc' && near(b2.data[10], 0.5), [b1.data[10], b2.data[10]]);
    check('stand-in PX-32: a radial gradient made under translate+scale(2): centre 100, 50 and radius 20 in world units', b3.kind === 'sdisc' && near(b3.data[9], 1 / 20) && b3.data[10] === -2, [b3.data[9], b3.data[10]]);
    const miss0 = FD._lmPixi!.fxMiss as number, n0 = batches.length;
    gc.save(); gc.scale(2, 1); const g4 = gc.createRadialGradient(0, 0, 0, 0, 0, 10); g4.addColorStop(0, '#ffffff'); g4.addColorStop(1, '#ffffff00'); gc.restore();
    discAt(g4, 0, 0, 10);
    discAt(lin(5, 5, 5, 5), 0, 0, 10);
    gc.save(); gc.scale(0, 1); const g5 = lin(0, 0, 10, 0); gc.restore();
    discAt(g5, 0, 0, 10);
    check('stand-in PX-32: a radial gradient under a non uniform scale, a zero length or singular linear one: not drawn, counted', (FD._lmPixi!.fxMiss as number) === miss0 + 3 && batches.length === n0, [(FD._lmPixi!.fxMiss as number) - miss0, batches.length - n0]);
}
/* PX-39 / PX-40 on the real stand-in (LP of _lmPixiCtxClass) */
interface PathSubMock { s: number; e: number; closed: boolean; circ: number[] | null; lazyN: number; only: boolean }
type PathCtxMock = FakePixiCtx2D & Record<string, unknown> & {
    _reset(): void; _sn: number; _dash: number[]; _subN: number; _cur: PathSubMock | null; _sub: PathSubMock[]; _p: number[];
    _lmArcPoints(s: PathSubMock): void; clip(): void; setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
    quadraticCurveTo(cx: number, cy: number, x: number, y: number): void; bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void;
};
const pathBatches = (from: number): string => batches.slice(from).map((b) => b.kind + ':' + b.n + ':' + Array.from(b.data).map((v) => v.toFixed(3)).join(',')).join('|');
/* PX-39: a frame start (LP._reset) leaves the stand-in as a fresh context: every paint state key
 * (custom values first), the transform, the save stack, the dash, the clip and the path; the next
 * frame then draws what a fresh context draws */
{
    const keys = ['globalAlpha', 'strokeStyle', 'fillStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline', 'direction', 'lineCap', 'lineJoin', 'miterLimit',
        'lineDashOffset', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY', 'globalCompositeOperation', 'filter', 'imageSmoothingEnabled', 'imageSmoothingQuality'];
    const custom: Record<string, unknown> = { globalAlpha: 0.4, strokeStyle: '#123456', fillStyle: '#654321', lineWidth: 7, font: 'bold 30px Ubuntu', textAlign: 'center',
        textBaseline: 'middle', direction: 'rtl', lineCap: 'round', lineJoin: 'bevel', miterLimit: 3, lineDashOffset: 5, shadowBlur: 12, shadowColor: '#ff0000',
        shadowOffsetX: 4, shadowOffsetY: -4, globalCompositeOperation: 'lighter', filter: 'blur(2px)', imageSmoothingEnabled: false, imageSmoothingQuality: 'high' };
    const fresh = new Ctx(FD, 1) as unknown as PathCtxMock, used = new Ctx(FD, 1) as unknown as PathCtxMock;
    fresh.L = fxL; used.L = fxL;
    /* frame N: custom state, a saved level, a transform, a dash, a circle clip, an open path */
    Object.assign(used, custom);
    used.save(); used.translate(30, 40); used.rotate(0.5); used.setLineDash([4, 2]);
    used.beginPath(); used.arc(0, 0, 10, 0, Math.PI * 2, false); used.clip();
    const clipped = Array.isArray(used._clip);
    used.save(); used.beginPath(); used.moveTo(1, 2); used.lineTo(3, 4);
    used._reset();
    const left = keys.filter((k) => used[k] !== fresh[k]);
    const allCustom = keys.every((k) => custom[k] !== fresh[k]);
    check('PX-39: LP._reset after custom state equals a fresh _lmPixiCtxClass context (20 paint keys, transform, save stack, dash, clip, path)',
        clipped && allCustom && left.length === 0 && used.m.join() === fresh.m.join() && used._sn === 0 && fresh._sn === 0 &&
        used._dash.length === 0 && !used._clip && !fresh._clip && used._subN === 0 && used._cur === null, left.join(' '));
    /* frame N + 1: an ordinary line stroke, a disc fill and a dashed-free border stroke as a fresh context */
    const frameN1 = (c: PathCtxMock): string => {
        const b0 = batches.length;
        c.strokeStyle = '#00ff00'; c.lineWidth = 4;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(50, 0); c.lineTo(50, 30); c.stroke(); c._close();
        c.fillStyle = '#0000ff';
        c.beginPath(); c.arc(20, 20, 10, 0, Math.PI * 2, false); c.fill(); c._close();
        return pathBatches(b0);
    };
    const miss0 = FD._lmPixi!.fxMiss as number;
    const outUsed = frameN1(used), outFresh = frameN1(fresh);
    check('PX-39: frame N custom dash / font / shadow / composite state, frame N+1 after _reset draws exactly what a fresh context draws, nothing missed',
        outUsed.length > 0 && outUsed === outFresh && (FD._lmPixi!.fxMiss as number) === miss0);
}
/* PX-40: after a closed subpath, a quadratic, cubic or arc continues from that subpath's start in
 * world units (not transformed again under the current transform), exactly as an explicit moveTo
 * there (identity) followed by the same call under the same transform: the subpaths, their points,
 * the stroke, the dashed stroke, the fill and the clip of both paths are equal. Prior paths: a
 * closed triangle, a deferred (lazy) full circle, several closed subpaths, a path closed under a
 * rotation; each continuation under translate + rotate */
{
    const pc = new Ctx(FD, 1) as unknown as PathCtxMock;
    pc.L = fxL;
    const r7 = 0.7, r3 = 0.3;
    const prefixes: Array<[string, (c: PathCtxMock) => void, number, number, number]> = [
        ['closed triangle', (c) => { c.moveTo(10, 20); c.lineTo(30, 20); c.lineTo(20, 40); c.closePath(); }, 10, 20, 6],
        ['deferred full circle', (c) => { c.arc(60, 70, 15, 0, Math.PI * 2, false); c.closePath(); }, 75, 70, -1],
        ['several closed subpaths', (c) => { c.moveTo(0, 0); c.lineTo(5, 0); c.lineTo(5, 5); c.closePath(); c.moveTo(40, 10); c.lineTo(50, 10); c.lineTo(45, 20); c.closePath(); }, 40, 10, 6],
        ['closed under a rotation', (c) => { c.translate(5, 5); c.rotate(r7); c.moveTo(10, 0); c.lineTo(20, 0); c.lineTo(15, 10); c.closePath(); }, 5 + 10 * Math.cos(r7), 5 + 10 * Math.sin(r7), 6]
    ];
    const ops: Array<[string, (c: PathCtxMock) => void]> = [
        ['quadratic', (c) => c.quadraticCurveTo(15, 25, 40, 5)],
        ['cubic', (c) => c.bezierCurveTo(5, 30, 35, -10, 50, 10)],
        ['arc', (c) => c.arc(20, 10, 12, 0.2, 2.0, false)],
        ['full arc', (c) => c.arc(20, 10, 12, 0, Math.PI * 2, false)]
    ];
    const build = (prefix: (c: PathCtxMock) => void, op: (c: PathCtxMock) => void, explicitStart: [number, number] | null) => {
        pc.setTransform(1, 0, 0, 1, 0, 0);
        pc.setLineDash([]);
        (pc as unknown as { _clip: unknown })._clip = null;
        pc.beginPath();
        prefix(pc);
        pc.translate(100, 200); pc.rotate(r3);
        if (explicitStart) {
            const m = pc.m.slice();
            pc.setTransform(1, 0, 0, 1, 0, 0);
            pc.moveTo(explicitStart[0], explicitStart[1]);
            pc.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
        }
        op(pc);
        const subs: string[] = [];
        for (let i = 0; i < pc._subN; i++) {
            const s = pc._sub[i];
            pc._lmArcPoints(s);
            subs.push([s.closed, s.only, s.circ ? s.circ.map((v) => v.toFixed(4)).join(';') : '-', pc._p.slice(s.s, s.e).map((v) => v.toFixed(4)).join(';')].join('/'));
        }
        const last = pc._sub[pc._subN - 1], prev = pc._sub[pc._subN - 2];
        const head = [pc._p[last.s], pc._p[last.s + 1]], prevLen = prev ? prev.e - prev.s : -1, prevClosed = !!(prev && prev.closed);
        const miss0 = FD._lmPixi!.fxMiss as number, b0 = batches.length;
        pc.strokeStyle = '#ff00ff'; pc.lineWidth = 3; pc.globalAlpha = 1;
        pc.stroke(); pc._close();
        const stroke = pathBatches(b0), b1 = batches.length;
        pc.setLineDash([6, 4]); pc.stroke(); pc._close(); pc.setLineDash([]);
        const dash = pathBatches(b1), b2 = batches.length;
        pc.fillStyle = '#20a040'; pc.fill(); pc._close();
        const fill = pathBatches(b2);
        pc.clip();
        const clip = String(pc._clip) + ':' + ((FD._lmPixi!.fxMiss as number) - miss0);
        (pc as unknown as { _clip: unknown })._clip = null;
        return { subs: subs.join('|'), n: pc._subN, head, prevLen, prevClosed, stroke, dash, fill, clip };
    };
    const bad: string[] = [];
    for (const [pn, prefix, sx, sy, len] of prefixes) {
        for (const [on, op] of ops) {
            const a = build(prefix, op, null), b = build(prefix, op, [sx, sy]);
            const near4 = (v: number, w: number) => Math.abs(v - w) < 1e-9;
            const ok = a.n === b.n && a.subs === b.subs && a.stroke === b.stroke && a.dash === b.dash && a.fill === b.fill && a.clip === b.clip &&
                a.stroke.length > 0 && a.dash.length > 0 && a.fill.length > 0 &&
                near4(a.head[0], sx) && near4(a.head[1], sy) && a.prevClosed && (len < 0 || a.prevLen === len);
            if (!ok) bad.push(pn + ' + ' + on + (a.subs !== b.subs ? ' (subpaths)' : '') + (a.stroke !== b.stroke ? ' (stroke)' : '') + (a.dash !== b.dash ? ' (dash)' : '') +
                (a.fill !== b.fill ? ' (fill)' : '') + (a.clip !== b.clip ? ' (clip)' : '') + ' head ' + a.head.map((v) => v.toFixed(3)).join(','));
        }
    }
    check('PX-40: a cubic, arc or quadratic after a closed subpath (triangle, deferred circle, several subpaths, closed under rotation) continues from its world start under translate + rotate: subpaths, stroke, dash, fill and clip equal an explicit moveTo there (16 cases)',
        bad.length === 0, bad.join(' | '));
}
/* PX-53: a repeating pattern (Dying Light fog): a negative width or height moves the rectangle, not
 * the pattern origin; another repetition, bounds that are not finite or a tainted source send nothing */
{
    const FDx = FD as unknown as Record<string, unknown>;
    const keep = [FDx._lmPixiFxSprite, FDx._lmMkClean, FDx._lmPxAdd];
    const tiles: Array<Record<string, number>> = [];
    let clean = true;
    FDx._lmMkClean = () => clean;
    FDx._lmPixiFxSprite = () => {
        const t: Record<string, number> = { x: 0, y: 0, width: 0, height: 0, alpha: 0, tsx: 0, tsy: 0, tpx: 0, tpy: 0 };
        tiles.push(t);
        return Object.assign(t, { tileScale: { set(a: number, b: number) { t.tsx = a; t.tsy = b; } }, tilePosition: { set(a: number, b: number) { t.tpx = a; t.tpy = b; } } });
    };
    FDx._lmPxAdd = () => { };
    try {
        const pc = cx as unknown as { fillStyle: unknown; globalAlpha: number; createPattern(i: unknown, r: string | null): unknown; fillRect(x: number, y: number, w: number, h: number): void };
        const pimg = { width: 64, height: 64, naturalWidth: 64, naturalHeight: 64, src: 'data:fog' };
        pc.globalAlpha = 1;
        pc.fillStyle = pc.createPattern(pimg, 'repeat');
        pc.fillRect(10, 20, 90, 40);
        pc.fillRect(100, 60, -90, -40);
        const [pos, neg] = tiles;
        check('stand-in PX-53: a pattern fill with a negative width and height: the same rectangle (positive size) and tile origin',
            tiles.length === 2 && neg.width === 90 && neg.height === 40 && neg.x === pos.x && neg.y === pos.y && neg.tpx === pos.tpx && neg.tpy === pos.tpy && neg.tpx === -10, JSON.stringify(tiles));
        const miss0 = FD._lmPixi!.fxMiss as number;
        pc.fillRect(10, 20, 0, 40);
        pc.fillRect(10, 20, NaN, 40);
        pc.fillStyle = pc.createPattern(pimg, 'no-repeat');
        pc.fillRect(10, 20, 90, 40);
        pc.fillStyle = pc.createPattern(pimg, 'repeat');
        clean = false;
        pc.fillRect(10, 20, 90, 40);
        check('stand-in PX-53: zero width: nothing; not finite, no-repeat, a tainted source: counted, nothing sent', tiles.length === 2 && (FD._lmPixi!.fxMiss as number) === miss0 + 3, [tiles.length, (FD._lmPixi!.fxMiss as number) - miss0]);
        pc.fillStyle = '#ffffff';
    } finally {
        [FDx._lmPixiFxSprite, FDx._lmMkClean, FDx._lmPxAdd] = keep;
    }
}
/* text: the label raster centred, its alphabetic baseline (_lmLabelBase below its middle) moved to where
 * Canvas2D puts the alphabetic baseline for this align and baseline */
cx.globalAlpha = 1; cx.fillStyle = '#ffffff'; cx.font = '64px sans-serif'; cx.textAlign = 'end'; cx.textBaseline = 'top';
cx.fillText('Viewport', 1000, 500); cx._close();
const q = quads[quads.length - 1];
check('stand-in: fillText (align end, baseline top) is one atlas quad left of x, its baseline below y (text metrics of its font)', q && near(q[0], 1000 - 40) && near(q[1], 500 + 8 - (FD._lmLabelBase!(64) as number)) && q[4] === '#ffffff');
check('stand-in: its text rasters are kept with premultiplied texels (filtered as Canvas2D filters them)', q && q[5].premul === true);
/* zoom standing still: the raster at the whole pixel size of the text on screen, its baseline on a pixel row */
FD._lmPixi!.zoomStill = true; FD.scale = 0.984; cx.font = '100px sans-serif'; cx.textBaseline = 'top';
cx.fillText('Abc', 0, 500); cx._close();
const qs = quads[quads.length - 1], qk = 98.4 / 98, qrb = Math.round(qs[5].h / 2 + (FD._lmLabelBase!(98) as number)), dev = qs[1] * 0.984 + 300 - (qs[5].h / 2 - qrb) * qk;
check('stand-in: while the zoom stands still, text is rastered at its whole pixel size (98 px for 98.4) with its baseline on a pixel row',
    qs[5].font === '98px sans-serif' && Math.abs(dev - Math.round(dev)) < 1e-6 && Math.round(dev) === Math.round(500 * 0.984 + 300 + 8 * 0.984));
FD._lmPixi!.zoomStill = false; FD.scale = 1; cx.font = '64px sans-serif'; cx.textBaseline = 'top';
const miss0 = FD._lmPixi!.fxMiss as number, nq0 = quads.length;
cx.save(); cx.rotate(0.5); cx.fillText('x', 0, 0); cx.restore();
check('stand-in: what it cannot draw (rotated text) is counted, not drawn', FD._lmPixi!.fxMiss === miss0 + 1 && quads.length === nq0);
/* PX-12D: the count of each reason only while a diagnostic opted in (an empty map) */
const missBy: Record<string, number> = {};
FD._lmPixi!.fxMissBy = missBy;
cx.save(); cx.rotate(0.5); cx.fillText('x', 0, 0); cx.fillText('y', 0, 0); cx.drawImage!({ width: 8, height: 8 }, 0, 0); cx.restore();
FD._lmPixi!.fxMissBy = null;
cx.save(); cx.rotate(0.5); cx.fillText('x', 0, 0); cx.restore();
check('stand-in PX-12D: per-reason miss counts while opted in, none kept after (fxMiss still counts every one)',
    JSON.stringify(missBy) === '{"rotated text":2,"rotated image":1}' && FD._lmPixi!.fxMiss === miss0 + 5 && FD._lmPixi!.fxMissWhy === 'rotated text' && quads.length === nq0,
    [JSON.stringify(missBy), (FD._lmPixi!.fxMiss as number) - miss0]);
check('stand-in: save / restore keep the transform and the styles', (cx.save(), cx.translate(5, 6), cx.fillStyle = '#123456', cx.restore(), cx.m[4] === 0 && cx.fillStyle === '#ffffff'));
check('stand-in: colours with their alpha (#rrggbbaa, rgba())', JSON.stringify((FD._lmPixiRgba('#ff000080') as number[]).map((v) => Math.round(v * 100))) === '[100,0,0,50]' &&
    JSON.stringify((FD._lmPixiRgba('rgba(0, 230, 255, 0.4)') as number[]).map((v) => Math.round(v * 100))) === '[0,90,100,40]');
/* the land (P6): the triangles of the material / debris flushed into a mesh of its layer */
const LD = page('?renderer=pixi', makeStorage()).dr;
const upd: number[] = [];
const fakeSeg = () => ({ buf: { data: new Float32Array(64), update(bn: number) { upd.push(bn); } }, ib: { data: new Uint32Array(64) }, geom: { indexCount: 0 }, mesh: { visible: false } });
Object.assign(LD, { scale: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600 });
LD._lmPixi = { canvas: el('canvas'), parts: [], land: true, landSegs: [[fakeSeg()], [fakeSeg()]], landN: [0, 0], landTo: 1, landU: { uniforms: { u_viewCenter: [0, 0], u_viewScale: [0, 0] }, update() { } } } as PixiStateMock;
LD._elMapTriangleData = new Float32Array([1, 2, 1, 0, 0, 1, 3, 4, 0, 1, 0, 1, 5, 6, 0, 0, 1, 1]);
LD._elMapTriangleWrite = 18;
LD._lmPixiLandFlush();
const landSegs2 = LD._lmPixi.landSegs as Array<Array<ReturnType<typeof fakeSeg>>>;
const ls2 = landSegs2[1][0];
check('land: a flush of the material / debris triangles copies them into the next mesh of its layer (debris), indexCount = vertices',
    (LD._lmPixi.landN as number[])[1] === 1 && ls2.buf.data[12] === 5 && ls2.geom.indexCount === 3 && ls2.mesh.visible === true && upd[0] === 72 && (LD._lmPixi.landN as number[])[0] === 0);
check('land: ensureLegendWorldMapMaterialWebGL / _flushLegendWorldMapTriangleBatch / _drawLegendWorldMapFoodInstances go to PixiJS (else false: Canvas2D draws the land, no gridGl, #74 R)',
    /ensureLegendWorldMapMaterialWebGL\(\) \{\s+return this\._lmPixi \? this\._lmPixiLandReady\(\) : false;/.test(land) && /return this\._lmPixiLandFlush\(\);/.test(land) &&
    /return this\._lmPixiElFood\(instanceCount\);/.test(land) && !/gridGl/.test(land));
/* JI-1: the jelly index lists go up from where they changed (master's bufferSubData from fillFrom /
 * strokeFrom), the vertices whole; a pack whose frame went to Canvas2D builds all lists again */
const JD = page('?renderer=pixi', makeStorage()).dr, jup: string[] = [];
const jbuf = (name: string, data: Float32Array | Uint32Array) => ({ data, update(n: number, o: number) { jup.push(name + ':' + n + '@' + o); } });
const jpart = (vb: ReturnType<typeof jbuf>, ib: ReturnType<typeof jbuf>) => ({ vb, ib, geom: { indexCount: 0 }, mesh: { visible: false, shader: { resources: {} } } });
const jfv = new Float32Array(64), jfi = new Uint32Array(64), jsv = new Float32Array(64), jsi = new Uint32Array(64);
const JP = { jellyFill: jpart(jbuf('fv', jfv), jbuf('fi', jfi)), jellyBand: jpart(jbuf('sv', jsv), jbuf('si', jsi)), skinNone: {},
    jellyU: { uniforms: { u_viewCenter: [0, 0], u_viewScale: [0, 0] }, update() { } } };
const jellyU = { idx: { fillFrom: 12, fillTo: 30, strokeFrom: 6, strokeTo: 18, fillTotal: 30, strokeTotal: 18 }, viewScale: 1, draws: 4 };
Object.assign(JD, { scale: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600, _lmSkinSrc: null,
    glJellyVertexData: jfv, glJellyIndexData: jfi, glJellyStrokeVertexData: jsv, glJellyStrokeIndexData: jsi,
    glJellyStride: 11, glJellyStrokeStride: 7, _glJellyVertexCount: 2, _glJellyStrokeVertexCount: 3,
    _lmJellyU: jellyU });
JD._lmPixiJellySubmit(JP, false);
const ji1 = jup.join(' ');
jup.length = 0;
jellyU.idx = { fillFrom: 30, fillTo: 30, strokeFrom: 18, strokeTo: 18, fillTotal: 30, strokeTotal: 18 };
JD._lmPixiJellySubmit(JP, false);
const ji2 = jup.join(' ');
jup.length = 0;
JD.glJellyIndexData = new Uint32Array(128);
jellyU.idx = { fillFrom: 0, fillTo: 40, strokeFrom: 18, strokeTo: 18, fillTotal: 40, strokeTotal: 18 };
JD._lmPixiJellySubmit(JP, false);
check('JI-1: jelly index lists uploaded from fillFrom / strokeFrom to fillTo / strokeTo only (Buffer.update(size, offset)), none when unchanged, a new array whole; vertices from 0',
    ji1 === 'fv:88@0 fi:72@48 sv:84@0 si:48@24' && ji2 === 'fv:88@0 sv:84@0' && jup.join(' ') === 'fv:88@0 sv:84@0' && JP.jellyFill.ib.data === JD.glJellyIndexData &&
    JP.jellyFill.geom.indexCount === 40 && JD._glJellyIdxCells === 4,
    ji1 + ' | ' + ji2 + ' | ' + jup.join(' '));
check('JI-1: a jelly pack whose labels send the frame to Canvas2D (PIXI_TODO) is not submitted: every index list is built and uploaded again next frame',
    /var jn = this\._lmJellyPack\(cellsArray\);[\s\S]{0,1200}?this\._lmGlWhy = this\.GLW\.PIXI_TODO;\s+(?:\/\*[^*]*\*\/\s+)?this\._glJellyIdxCells = 0;\s+return false;\s+\}\s+if \(jn > 0\)\s+this\._lmPixiJellySubmit\(P, ordJ\);/.test(pcells));
/* the ordered mode (P7, render-pixi-cells.js): tried only for the reasons of the cell order */
const OD = page('?renderer=pixi', makeStorage()).dr;
OD.GLW = { ALPHA: 8, CONTOURS: 6, REPLAY: 9, SHADOWS: 27, COVERED: 14, COVER_TEAM: 22, COVER_LABELS: 26, MB_SHADOW: 11, MERGE: 13, CHAT_NEW: 15, OWN_LABEL: 16, CINEMATIC: 18 };
const tries: boolean[] = [];
const gate = (first: number): boolean => { OD.canUseWebGLScene = function (this: DrawRenderMock) { tries.push(!!this._lmPxOrd); if (this._lmPxOrd) return true; this._lmGlWhy = first; return false; }; tries.length = 0; return OD._lmPixiCanScene([]); };
OD._lmPixiOrdOk = () => true;
check('ordered mode: a frame kept on Canvas2D for transparency is checked again as an ordered one, and drawn so',
    gate(8) === true && JSON.stringify(tries) === '[false,true]' && OD._lmPxOrd === true);
check('ordered mode: also for shadows, the replay filter and the overlay marks (COVER_*, MB_SHADOW, MERGE, CHAT_NEW, OWN_LABEL, CINEMATIC)',
    [27, 9, 14, 22, 26, 11, 13, 15, 16, 18].every((wv) => gate(wv) === true));
check('ordered mode: not for another reason (cell contours)', gate(6) === false && JSON.stringify(tries) === '[false]' && OD._lmPxOrd === false);
OD._lmPixiOrdOk = () => false;
check('ordered mode: not where it cannot draw (jelly, labels not ready)', gate(8) === false && JSON.stringify(tries) === '[false]');
const bl = new Float64Array(8), un = [0, 0, 0, 0];
OD._lmPxBoxPut(bl, 0, un, 0, 0, 10, 10);
OD._lmPxBoxPut(bl, 1, un, 100, 100, 110, 110);
check('ordered mode: a body reaching a box of the run starts a new run, one between the boxes does not',
    OD._lmPxBoxHit(bl, 2, un, 5, 5, 20, 20) && !OD._lmPxBoxHit(bl, 2, un, 50, 50, 60, 60) && !OD._lmPxBoxHit(bl, 0, un, 5, 5, 20, 20));
/* C1 (B40.6/B40.7): Virus glow with Cell shadows and shadow offsets. Cell.draw strokes a virus with
 * the glow as the stroke's shadow, moved by the offsets; the cell GLSL moves its glow by u_glowShift
 * (0 for the WebGL batch, which never sets it; the quad of a virus grows by it), PixiJS sets it from
 * the offsets in canvas pixels, and canUseWebGLScene admits such a frame as an ordered PixiJS frame
 * (circle bodies natively; a jelly virus, whose glow has no shift, through its ordered slot) instead of
 * sending it whole to Canvas2D */
{
    const g1 = method(shaders, '_lmGlslCell'), g1f = g1.indexOf('fs: `');
    const G1 = { vs: g1.slice(0, g1f), fs: g1.slice(g1f) };
    check('C1: the cell GLSL moves the virus glow by u_glowShift (both stages), its quad grows by it',
        /uniform vec2 u_glowShift;/.test(G1.vs) && /uniform vec2 u_glowShift;/.test(G1.fs) &&
        /\(u_virusExtraRadius \+ length\(u_glowShift\)\)/.test(G1.vs.replace(/\s+/g, ' ')) &&
        /vec2 glowLocal = v_localWorld - u_glowShift;/.test(G1.fs.replace(/\s+/g, ' ')) &&
        /smoothstep\( halfStroke, halfStroke \+ u_virusGlowSize, glowDistance \)/.test(G1.fs.replace(/\s+/g, ' ')));
    check('C1: PixiJS gives the body meshes u_glowShift and sets it each frame from the shadow offsets (canvas pixels to world)',
        /u_glowShift: \{ value: new Float32Array\(2\), type: 'vec2<f32>' \}/.test(pcells) &&
        /this\._lmPixiVirusGlowShift\(u\.u_glowShift, s \* \(P\.canvas\.width \/ \(this\.canvasWidth \|\| P\.canvas\.width\)\)\);/.test(pcells) &&
        /ms\.showCellShadows && ms\.virusGlow && px > 0/.test(pcells));
    check('C1: canUseWebGLScene keeps a shifted virus glow on Canvas2D only outside the PixiJS ordered mode; a jelly virus takes its ordered slot there (_lmPixiVirusSlotSafe, run in the C11 block)',
        /\(_glShadowVir && cell\.isVirus && !_ord\)/.test(init) && /if \(_ord && _glVirShift && cell\.isVirus && defaultmapsettings\.jellyPhisycs\) \{\s+if \(!this\._lmPixiVirusSlotSafe\(cell\)\)/.test(init) &&
        !/jellyPhisycs\)\)\) \{/.test(init));
}
{
    /* GLSL-PACKED (#115): no GLSL ES 1.00 / 3.00 reserved or layout-qualifier word is declared as an identifier
     * in the GLSL of the PixiJS meshes (Mesa rejects 'packed'; ANGLE accepts it). The regex matches declarations
     * (a type followed by the word), not bare tokens, since JS ${...} interpolations sit inside the literals */
    const glslSrc = R('LMexpress/engine/core/render/render-pixi-glsl.js');
    const bodies = (glslSrc.match(/`[^`]*`/g) || []).filter((b) => /#version|void main/.test(b))
        .map((b) => b.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' '));
    const RESERVED = 'packed|shared|input|output|filter|sample|common|partition|active|superp|half|fixed|long|short|double|unsigned|union|enum|typedef|template|class|goto|inline|noinline|public|static|extern|external|interface|namespace|using|sizeof|cast|asm|resource|patch|subroutine|hvec2|hvec3|hvec4|fvec2|fvec3|fvec4|dvec2|dvec3|dvec4';
    const decl = new RegExp('\\b(?:float|int|uint|bool|[iu]?vec[234]|mat[234](?:x[234])?)\\s+(?:' + RESERVED + ')\\b');
    check('GLSL-PACKED: no reserved GLSL word is declared as an identifier in the PixiJS GLSL (unpackRgb24 uses packedRgb)',
        bodies.length > 0 && !bodies.some((b) => decl.test(b)) && /float packedRgb =/.test(glslSrc));
}
const wlm = OD;
check('ordered mode: the replay colour filter only in a replay, the CSS grayscale / sepia / hue-rotate(90deg) matrices',
    (function (): boolean {
        const g = vm.createContext({ window: { legendmod: { _isReplay: false }, replayGreyScale: true } }) as vm.Context & { window: { legendmod: { _isReplay: boolean }; replayGreyScale: boolean; replaySepia?: boolean } };
        const fn = vm.runInContext('(' + String(wlm._lmPixiReplayMatrix).replace(/^_lmPixiReplayMatrix/, 'function') + ')', g) as () => number[] | null;
        if (fn.call({}) !== null) return false;
        g.window.legendmod._isReplay = true;
        const m = fn.call({});
        g.window.replayGreyScale = false; g.window.replaySepia = true;
        const sp = fn.call({});
        return !!(m && Math.abs(m[0] + m[1] + m[2] - 1) < 1e-9 && sp && sp[0] === 0.393 && sp[8] === 0.131);
    })());
check('Cell.draw: its state (tick: redrawed, moveCell) and its Canvas2D paint split, draw calls both',
    /this\.tick\(cellMoved\);\n\s+this\.paint\(style, cellMoved\);/.test(cm) &&
    /this\.tick = [^\n]*function \(cellMoved\) \{\n\s+this\.redrawed\+\+;\n\s+if \(cellMoved\) \{\n\s+this\.moveCell\(\);/.test(cm));

/* PX-14A: _lmPixiPresent runs resetState AFTER fxClose/slotsSync and BEFORE gridDraw/render */
{
    const bp = adopted(), Dp = bp.D, P = Dp._lmPixi!, seq: string[] = [];
    P.rawGl = false as unknown as Record<string, unknown>;
    P.fx = true as unknown as PixiPartMock[];
    P.slots = true as unknown as PixiSlotMock[];
    P.gridGroup = true;
    P.bridge = { sprite: { visible: false } };
    P.renderer!.resetState = () => { seq.push('reset'); };
    Dp._lmPixiFxClose = () => { seq.push('close'); P.rawGl = true as unknown as Record<string, unknown>; };
    Dp._lmPixiSlotsSync = () => { seq.push('slots'); };
    Dp._lmPxSettle = () => { seq.push('settle:' + P.rawGl); };
    Dp._lmPixiGridDraw = () => { seq.push('grid:' + P.rawGl); };
    Dp._lmPixiExtras = () => { };
    P.renderer!.render = () => { seq.push('render:' + P.rawGl); };
    Dp._lmPixiPresent();
    check('PX-14A: _lmPixiPresent runs resetState after fxClose/slotsSync and before settle/grid/render',
        JSON.stringify(seq) === JSON.stringify(['close', 'slots', 'reset', 'settle:false', 'grid:false', 'render:false']),
        JSON.stringify(seq));
}

/* PX-14B: drawPixiTextPass finally clears batch flags even when _lmTextStageFlush throws */
{
    const tp = page('?renderer=pixi', makeStorage()), Dt = tp.dr;
    Dt._lmPixi = { canvas: el('canvas'), parts: [], textPool: { children: [], n: 0 }, fxView: { uniforms: {} }, textSegs: [] } as unknown as PixiStateMock;
    Dt._lmPixiTextReady = () => true;
    Dt._lmPxRestart = () => { };
    Dt._lmTextFrameBegin = () => { };
    Dt._lmTextPassCells = () => { Dt._lmTextBatchN = 4; };
    Dt._lmTextFlush = () => { };
    Dt._lmTextStageFlush = () => { throw new Error('upload failed'); };
    let caught = '';
    try { Dt.drawPixiTextPass([], false); } catch (e: unknown) { caught = (e as Error).message; }
    check('PX-14B: drawPixiTextPass clears _lmTextBatchOn/_lmTextBatchN/_lmPxOrdOn even if _lmTextStageFlush throws',
        caught === 'upload failed' && Dt._lmTextBatchOn === false && Dt._lmTextBatchN === 0 && Dt._lmPxOrdOn === false,
        JSON.stringify({ caught, on: Dt._lmTextBatchOn, n: Dt._lmTextBatchN, ord: Dt._lmPxOrdOn }));
}

/* PX-13B: _lmPixiDiscImg fail-then-retry same size, cache hit, resize invalidation */
{
    const dp = page('?renderer=pixi', makeStorage()), Dd = dp.dr;
    let shouldFail = true, restores = 0, draws = 0, probes = 0, taint = false;
    const realCreate = dp.ctx.document.createElement;
    dp.ctx.document.createElement = (tag: string) => {
        const node = realCreate(tag);
        if (tag === 'canvas') {
            node.getContext = () => ({
                save() { },
                restore() { restores++; },
                beginPath() { },
                arc() { },
                clip() { },
                drawImage() { if (shouldFail) throw new Error('decode err'); draws++; },
                getImageData() { probes++; if (taint) throw new Error('tainted'); }
            });
        }
        return node;
    };
    const img = { naturalWidth: 64, naturalHeight: 64, src: 'https://legendmod.ml/skin.png', _lmDrawn: 1 };
    const rFail = Dd._lmPixiDiscImg(img);
    shouldFail = false;
    const rRetry = Dd._lmPixiDiscImg(img) as { _lmDrawn?: number } | null;
    const drawn1 = rRetry && rRetry._lmDrawn;
    const rHit = Dd._lmPixiDiscImg(img);
    img.naturalWidth = 128;
    const rResize = Dd._lmPixiDiscImg(img) as { _lmDrawn?: number } | null;
    check('PX-13B: _lmPixiDiscImg recovers on retry after failed drawImage, hits cache cleanly, and redraws on size change',
        rFail === null && !!rRetry && rHit === rRetry && draws === 2 && drawn1 === 1 && rResize!._lmDrawn === 2 && restores === 3,
        JSON.stringify({ rFail, draws, drawn1, r2: rResize && rResize._lmDrawn, restores }));
    /* PX-52: the effective address (currentSrc, else src) is in the key: a responsive image that
     * loaded another file at the same src, size and version is drawn again */
    const imgR: { naturalWidth: number; naturalHeight: number; src: string; currentSrc: string; _lmDrawn: number } = { naturalWidth: 64, naturalHeight: 64, src: 'https://legendmod.ml/r.png', currentSrc: 'https://legendmod.ml/r-1x.png', _lmDrawn: 1 };
    const rA = Dd._lmPixiDiscImg(imgR) as { _lmDrawn?: number } | null, vA = rA && rA._lmDrawn;
    const rSame = Dd._lmPixiDiscImg(imgR);
    imgR.currentSrc = 'https://legendmod.ml/r-2x.png';
    const rB = Dd._lmPixiDiscImg(imgR) as { _lmDrawn?: number } | null;
    check('PX-52: _lmPixiDiscImg keys on currentSrc: the same address hits, another currentSrc at the same src redraws',
        !!rA && rSame === rA && rB === rA && vA === 1 && rB!._lmDrawn === 2, JSON.stringify({ vA, v2: rB && rB._lmDrawn }));
    /* PX-52: crossOrigin = 'anonymous' alone does not make a picture clean: it is probed (once per
     * version, address and size), a tainted one is refused */
    const mkHost = vm.runInNewContext('({' + method(R('LMexpress/engine/core/render/render-pixi-label-atlas.js'), '_lmMkClean').replace(/,\s*$/, '') + '})',
        { document: { createElement: dp.ctx.document.createElement } }) as { _lmMkClean(src: unknown): boolean };
    const clean = mkHost._lmMkClean;
    const pic = (u: string) => ({ complete: true, naturalWidth: 32, naturalHeight: 32, width: 32, height: 32, src: u, currentSrc: u, crossOrigin: 'anonymous', _lmDrawn: 0 });
    taint = true; probes = 0;
    const tainted = clean.call(mkHost, pic('https://cdn.example/t.png'));
    taint = false;
    const ok = pic('https://cdn.example/c.png');
    const ok1 = clean.call(mkHost, ok), ok2 = clean.call(mkHost, ok);
    check('PX-52: _lmMkClean probes an image with crossOrigin anonymous: tainted refused, clean accepted once then cached',
        tainted === false && ok1 === true && ok2 === true && probes === 2, JSON.stringify({ tainted, ok1, ok2, probes }));
}

/* PX-13C: _lmPixiInk / _lmPixiInkOff detaches P.inkCtx cleanly after canvas swap */
{
    const ip = page('?renderer=pixi', makeStorage()), Di = ip.dr;
    const mkCtx = () => {
        let origCount = 0;
        const c: ElCtxMock & { origCount: () => number } = {
            globalCompositeOperation: 'source-over', filter: 'none', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
            fillRect() { origCount++; }, stroke() {}, fill() {}, strokeRect() {}, fillText() {}, strokeText() {}, drawImage() {}, putImageData() {},
            setTransform() {}, resetTransform() {}, transform() {}, translate() {}, scale() {}, rotate() {}, save() {}, restore() {},
            getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
            origCount: () => origCount
        };
        return c;
    };
    const ctxA = mkCtx(), ctxB = mkCtx();
    const cvA = el('canvas'), cvB = el('canvas');
    cvA.getContext = () => ctxA; cvB.getContext = () => ctxB;
    ctxA.canvas = cvA; ctxB.canvas = cvB;
    const P: PixiStateMock = { ink: 0, parts: [], extras: null, stage: null, canvas: el('canvas') };
    Di.canvas = cvA;
    Di._lmPixi = P;
    Di._lmPixiInk(P);
    (ctxA.fillRect as (x: number, y: number, w: number, h: number) => void)(0, 0, 10, 10);
    Di.canvas = cvB; /* canvas swapped before drop */
    Di.initWebGL = () => {}; Di.initGridWebGL = () => {}; Di.initOverlayCanvas = () => {}; Di.resizeCanvas = () => {};
    Di._lmPixiDrop();
    Di.canvas = cvA;
    const Q: PixiStateMock = { ink: 0, canvas: el('canvas'), parts: [] };
    Di._lmPixi = Q;
    Di._lmPixiInk(Q);
    (ctxA.fillRect as (x: number, y: number, w: number, h: number) => void)(0, 0, 10, 10);
    check('PX-13C: _lmPixiInkOff(P) detaches old P.inkCtx after canvas swap so canvas A reuse attaches cleanly to Q',
        P.ink === 1 && Q.ink === 1 && ctxA.origCount() === 2 && P.inkCtx === null,
        JSON.stringify({ pInk: P.ink, qInk: Q.ink, orig: ctxA.origCount(), inkCtx: P.inkCtx }));
}

/* PX-13D: setLineDash rejects invalid lists & _poly terminates cleanly under singular transform and zero dashes */
{
    cx.setLineDash([8, 6]);
    cx.setLineDash([-2, 4]);
    const keepNeg = JSON.stringify((cx as unknown as { getLineDash: () => number[] }).getLineDash());
    cx.setLineDash([NaN]);
    const keepNan = JSON.stringify((cx as unknown as { getLineDash: () => number[] }).getLineDash());
    cx.setLineDash([0, 0]);
    const allZero = JSON.stringify((cx as unknown as { getLineDash: () => number[] }).getLineDash());
    const batchBefore = batches.length, missBefore = FD._lmPixi!.fxMiss as number;
    cx.save();
    (cx as unknown as { scale: (x: number, y: number) => void }).scale(1, 0);
    cx.setLineDash([8, 6]);
    cx.lineWidth = 2;
    cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(30, 0); cx.stroke();
    cx.restore();
    const afterSing = batches.length, missAfter = FD._lmPixi!.fxMiss as number;
    const b0Zero = batches.length;
    cx.setLineDash([0, 6]);
    cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(18, 0); cx.stroke(); cx._close();
    const zeroEntryN = batches.length === b0Zero ? 0 : batches[batches.length - 1].n;
    cx.setLineDash([]);
    check('PX-13D: setLineDash rejects negative/NaN, singular scale(1,0) avoids hang and emits no partial batch, [0,6] progresses cleanly',
        keepNeg === '[8,6]' && keepNan === '[8,6]' && allZero === '[]' && afterSing === batchBefore && missAfter === missBefore + 1 && zeroEntryN === 0,
        JSON.stringify({ keepNeg, keepNan, allZero, batchBefore, afterSing, missBefore, missAfter, zeroEntryN }));
}

/* PX-14D & PX-14E: drawWaves (ann) and drawBattleArea (danger + dashed safe circle) native routing + Canvas fallback */
{
    const wg = page('?renderer=pixi', makeStorage()), Dw = wg.dr;
    const ovSrc = ROV();
    wg.ctx.defaultSettings = { splitRangeColor: '#00e6ff', dangerAreaColor: '#ff0000', safeAreaColor: '#00ff00', darkTheme: false };
    wg.ctx.application = wg.win.application = {};
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' +
        ['drawWaves', 'drawDangerArea', 'drawSafeArea', 'drawDashedCircle', 'drawBattleArea'].map((n) => method(ovSrc, n).replace(/,\s*$/, '')).join(',\n') +
        '});', wg.ctx);
    const fxBatches: Array<{ kind: string; data: Float32Array; n: number; mesh: { kind: string; visible: boolean } }> = [];
    Object.assign(Dw, {
        scale: 1, dpr: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600, pi2: Math.PI * 2,
        ctx: { globalAlpha: 1, strokeCalls: 0, save() {}, restore() {}, beginPath() {}, closePath() {}, rect() {}, moveTo() {}, arc() {}, clip() {}, fill() {}, stroke(this: { strokeCalls: number }) { this.strokeCalls++; }, setLineDash() {}, createRadialGradient() { return { addColorStop() {} }; } },
        deformWorldPoint: (x: number, y: number, out: { x: number; y: number }) => { out.x = x; out.y = y; return out; },
        _elMapScratch: { x: 0, y: 0 },
        _lmPixi: { state: 'on', gl: { isContextLost: () => false }, ready: true, text: true, fxOk: true, ink: 0, frameN: 1, fxProg: { ann: {}, danger: {} }, canvas: { width: 800, height: 600 }, parts: [] }
    });
    Dw._lmPixiActive = () => true;
    Dw._lmPixiFxBatch = (_L: unknown, kind: unknown) => { const bk = { kind: kind as string, data: new Float32Array(128), n: 0, mesh: { kind: kind as string, visible: true } }; fxBatches.push(bk); return bk; };
    Dw._lmPixiFxSubmit = () => {};
    Dw._lmPxAdd = () => {};
    Dw._lmPixiRgba = (c: unknown) => (typeof c === 'string' && c.charAt(0) === '#' ? [1, 0.5, 0, 1] : c === 'rgba(0,0,0,0)' ? [0, 0, 0, 0] : null);
    const C2 = Dw._lmPixiCtxClass() as unknown as new (dr: DrawRenderMock, k: number) => FakePixiCtx2D;
    const ly1 = { c: {}, tgt: { segs: [], n: 0 }, ctx: new C2(Dw, 1), frame: 0, open: false };
    ly1.ctx.L = ly1;
    Dw._lmPixi!.fx = [null, ly1 as unknown as PixiPartMock];
    const tNow = Date.now();
    wg.ctx.LM.Waves = [
        { x: 100, y: 200, time: tNow - 1000, wavelength: 1000, color: '#ff00aa', _lmTeam: 1 },
        { x: 50, y: 60, time: tNow - 4000, wavelength: 1000, color: '#00ff00', _lmTeam: 1 } /* expired */
    ];
    const waveStats = { rendered: 0, expired: 0 };
    wg.ctx.application!._lmWaveStats = waveStats;
    Dw.drawWaves();
    ly1.ctx._close();
    const annB = fxBatches.find((bx) => bx.kind === 'ann');
    const waveOk = !!(annB && annB.n === 2 && Dw.ctx!.strokeCalls === 0 && (wg.ctx.LM.Waves as unknown[]).length === 1 &&
        waveStats.rendered === 1 && waveStats.expired === 1 && ly1.ctx.globalAlpha === 1);

    /* Invalid wave color falls back cleanly to Canvas2D once and resets globalAlpha */
    wg.ctx.LM.Waves = [{ x: 10, y: 20, time: tNow - 400, wavelength: 1000, color: 'not-a-color' }];
    Dw.drawWaves();
    const waveFallbackOk = Dw.ctx!.strokeCalls === 2 && Dw.ctx!.globalAlpha === 1;

    /* Battle Royale: active danger + safe circle via _lmPixiBattleCtx */
    wg.win.legendmod = wg.ctx.LM;
    wg.ctx.LM.battleRoyale = { state: 1, x: 100, y: 200, radius: 3000, maxRadius: 7071, targetX: 120, targetY: 220, targetRadius: 1500 };
    wg.ctx.LM.mapMinX = -7071; wg.ctx.LM.mapMinY = -7071; wg.ctx.LM.mapMaxX = 7071; wg.ctx.LM.mapMaxY = 7071;
    const brCtx = Dw._lmPixiBattleCtx() as FakePixiCtx2D;
    Dw.drawBattleArea(brCtx);
    brCtx._close();
    const danB = fxBatches.find((bx) => bx.kind === 'danger');
    const lineB = fxBatches.find((bx) => bx.kind === 'line');
    const brOk = !!(danB && danB.n === 1 && danB.data[0] === 0 && danB.data[1] === 0 &&
        danB.data[2] === 7071 && danB.data[3] === 7071 && danB.data[4] === 100 && danB.data[5] === 200 && danB.data[6] === 3000 &&
        Math.abs(danB.data[10] - 0.25) < 1e-6 && lineB && lineB.n > 10);
    check('PX-14D/E: native waves (ann) and Battle Royale (danger + dashed safe line) emit exact batches and preserve Canvas fallback',
        waveOk && waveFallbackOk && brOk,
        JSON.stringify({ waveOk, waveFallbackOk, brOk, annN: annB && annB.n, danN: danB && danB.n, lineN: lineB && lineB.n, strokes: Dw.ctx!.strokeCalls }));
}

/* PX-01 / PX-FRAME-RECOVERY: outer RAF render() timing + transactional presentation + RAF liveness */
{
    const gt = page('?renderer=pixi', makeStorage()), Dt = gt.dr;
    gt.ctx.drawRender = Dt;
    const frSrc = R('LMexpress/engine/core/render/render-frame.js');
    const ovSrc = ROV();
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' +
        ['_lmFinishRenderTiming'].map((n) => method(frSrc, n).replace(/,\s*$/, '')).join(',\n') + ',\n' +
        method(ovSrc, 'render').replace(/,\s*$/, '') +
        '});', gt.ctx);
    let nowT = 1000, rafs = 0, fails = 0;
    const recorded: number[] = [], seq: string[] = [];
    gt.ctx.performance = gt.win.performance = { now: () => nowT };
    gt.win.requestAnimationFrame = () => { rafs++; return rafs; };
    gt.ctx.requestAnimationFrame = gt.win.requestAnimationFrame;
    gt.win.clientProfiler = gt.ctx.clientProfiler = { recordFrame: (ms: number) => { seq.push('rec:' + ms); recorded.push(ms); } };
    gt.ctx.defaultmapsettings = { fpsLimit: 0 };
    Dt.countFps = () => {};
    Dt._lmPixiFail = () => { fails++; };
    Dt._lmPixi = { state: 'ready', lost: false, canvas: el('canvas'), parts: [] };
    Dt._lmPixiPresent = () => { nowT += 5; seq.push('present'); return true; };
    gt.win._lmAfterFrame = () => { seq.push('after'); };
    Dt.renderStarted = 0 as unknown as boolean; Dt.renderingDelay = 0; Dt.lastRenderingDelay = 0; Dt.renderTime = 0; Dt.counterTime = 0; Dt.fps = 60;
    Dt.renderFrame = () => { Dt.renderStarted = nowT as unknown as boolean; nowT += 3; seq.push('frame'); };
    Dt.render(0);
    const seqOk = seq.join(',') === 'frame,present,rec:8,after' && Dt.lastRenderingDelay === 8 && Dt.counterTime === 1 && !Dt._lmOuterTiming;

    /* Thrown renderFrame skips _lmPixiPresent() and _lmFinishRenderTiming, increments prepareErr; 3 failures invoke _lmPixiFail */
    seq.length = 0;
    Dt.renderFrame = () => { Dt.renderStarted = 900 as unknown as boolean; nowT += 4; throw new Error('boom'); };
    Dt.render(0);
    const throwOk = seq.join(',') === 'after' && Dt.counterTime === 1 && recorded.length === 1 && !Dt._lmOuterTiming && Dt._lmPixi.prepareErr === 1 && fails === 0;
    Dt.render(0); Dt.render(0);
    const threePrepFails = Dt._lmPixi.prepareErr === 3 && fails === 1;

    /* Throwing lmPlayGate & unexpected _lmPixiPresent throw must still schedule RAF & trigger _lmPixiFail */
    const appObj = { _lmTouchNow: 123 };
    gt.win.application = gt.ctx.application = appObj;
    gt.win.lmPlayGate = gt.ctx.lmPlayGate = () => { throw new Error('gate boom'); };
    Dt.renderFrame = () => { Dt.renderStarted = nowT as unknown as boolean; seq.push('frame'); };
    Dt._lmPixiPresent = () => { throw new Error('present boom'); };
    const r0 = rafs;
    Dt.render(0);
    const livenessOk = rafs === r0 + 1 && appObj._lmTouchNow === 0 && fails === 2;
    /* Returning false from _lmPixiPresent (discarded GPU submission) skips _lmFinishRenderTiming */
    gt.win.lmPlayGate = gt.ctx.lmPlayGate = null;
    const recBeforeFalse = recorded.length, cntBeforeFalse = Dt.counterTime;
    Dt._lmPixiPresent = () => false;
    Dt.render(0);
    const discardedNoTiming = recorded.length === recBeforeFalse && Dt.counterTime === cntBeforeFalse && !Dt._lmOuterTiming;
    check('PX-01 / PX-FRAME-RECOVERY: timing preserves prepare-skip, 3-prep fallback, discarded-present skip, present fail-fast & RAF liveness',
        seqOk && throwOk && threePrepFails && livenessOk && discardedNoTiming,
        JSON.stringify({ seqOk, throwOk, threePrepFails, livenessOk, discardedNoTiming, seq, err: Dt._lmPixi.prepareErr, fails }));
}

/* PX-11A: bridge extras reorder existing siblings, preserve/guard CSS filters, and present failure hides stale P.canvas */
b = adopted();
{
    const P11a = b.D._lmPixi!;
    class CanvasSource11a { constructor(o: Record<string, unknown>) { Object.assign(this, o); } update() {} }
    class Texture11a { source: unknown; dead?: boolean; destroyed?: boolean; constructor(o: { source: unknown }) { this.source = o.source; } destroy() { this.dead = this.destroyed = true; } }
    class Sprite11a { texture: unknown; parent: unknown = null; visible = true; destroyed?: boolean; constructor(t: unknown) { this.texture = t; } destroy() { this.destroyed = true; } }
    b.pg.win.PIXI = { CanvasSource: CanvasSource11a, Texture: Texture11a, Sprite: Sprite11a };
    const reorders: number[] = [];
    const layer = {
        children: [] as Array<Record<string, unknown>>,
        getChildIndex(c: Record<string, unknown>) { return this.children.indexOf(c); },
        addChildAt(c: Record<string, unknown>, i: number) { c.parent = this; this.children.splice(i, 0, c); return c; },
        setChildIndex(c: Record<string, unknown>, i: number) {
            const cur = this.children.indexOf(c);
            if (cur >= 0) this.children.splice(cur, 1);
            this.children.splice(i, 0, c);
            reorders.push(i);
        },
        removeChild(c: Record<string, unknown>) { const idx = this.children.indexOf(c); if (idx >= 0) this.children.splice(idx, 1); c.parent = null; }
    };
    P11a.layers = { bridge: layer };
    P11a.bridge = { sprite: { parent: layer, visible: false } };
    layer.children.push(P11a.bridge.sprite);
    let failRender = false;
    P11a.renderer!.render = () => { if (failRender) throw new Error('boom'); };
    b.D.canvas!.style.zIndex = '12';
    const parent = b.pg.parent;
    const cA = el('canvas'), cB = el('canvas'), cFilt = el('canvas');
    cA.id = 'ovA'; cB.id = 'ovB'; cFilt.id = 'ovF';
    [cA, cB, cFilt].forEach((cx0) => { cx0.width = 400; cx0.height = 300; cx0.style.zIndex = '12'; cx0.parentNode = parent; });
    cFilt.style.filter = 'brightness(0.7)';
    const setOrder = (arr: ElNode[]) => {
        parent.children = [b.D.canvas!].concat(arr);
        parent.children.forEach((cx0, i) => { cx0.nextElementSibling = parent.children[i + 1] || null; });
    };
    setOrder([cA, cB, cFilt]);
    b.D._lmPixiPresent();
    const sA = P11a.extras!.get(cA)!.sprite, sB = P11a.extras!.get(cB)!.sprite;
    const firstOrder = layer.children[1] === sA && layer.children[2] === sB && !P11a.extras!.has(cFilt) && cFilt.style.filter === 'brightness(0.7)';
    setOrder([cB, cA, cFilt]);
    b.D._lmPixiPresent();
    const swapOrder = layer.children[1] === sB && layer.children[2] === sA && reorders.length > 0;
    /* External filter mutation while hidden detaches sibling instead of overwriting */
    cA.style.filter = 'blur(4px)';
    b.D._lmPixiPresent();
    const extFilterOk = !P11a.extras!.has(cA) && cA.style.filter === 'blur(4px)';
    /* Temporary context loss hides stale P.canvas & restores extras CSS, then recovers cleanly */
    P11a.lost = true;
    b.D._lmPixiPresent();
    const hidOnLoss = P11a.canvas.style.display === 'none' && b.D.canvas!.style.filter === '' && cB.style.filter === '';
    P11a.lost = false;
    b.D._lmPixiPresent();
    const recOnOk = P11a.canvas.style.display === '' && b.D.canvas!.style.filter === 'opacity(0)' && cB.style.filter === 'opacity(0)';
    /* Non-loss present error fails fast and cleans up bridge */
    failRender = true;
    b.D._lmPixiPresent();
    const failDropped = !b.D._lmPixi && P11a.canvas.style.display === 'none' && cB.style.filter === '';
    check('PX-11A: bridge extras reorder siblings, protect external CSS filters, hide/restore around loss, and restore on fail-fast',
        firstOrder && swapOrder && extFilterOk && hidOnLoss && recOnOk && failDropped,
        JSON.stringify({ firstOrder, swapOrder, extFilterOk, hidOnLoss, recOnOk, failDropped }));
}

/* PX-11B / PX-INIT-OWNERSHIP: another backend chosen cancels W.state==='made', pending async init settles before disposal & releases owned context */
{
    const pb = page('', makeStorage()), Db = pb.dr;
    let destroyed = 0, adoptedCalled = 0, rejInit: ((e: unknown) => void) | null = null;
    Db.canvas = pb.main;
    Db._lmPixiAdopt = () => { adoptedCalled++; };
    Db._lmPixiSetCanvas();
    const Wb = Db._lmPixiWait!;
    Wb.renderer = { render() { }, resize() { }, destroy() { destroyed++; } };
    Wb.state = 'made';
    const setPb = (v: string): void => {
        pb.ctx.defaultmapsettings.renderBackend = v;
        vm.runInContext('lmRenderBackendPref(true)', pb.ctx);
        Db._lmPixiSettingChanged();
    };
    const realStart = Db._lmPixiStart;
    Db._lmPixiStart = function (this: DrawRenderMock) { this._lmPixiWait!.state = 'loading'; };
    setPb('canvas');
    Db._lmPixiTick(100);
    const next = Db._lmPixiWait;
    const madeCancelOk = Wb.state === 'off' && destroyed === 1 && adoptedCalled === 0 && !Db._lmPixiOff && !!next && next !== Wb && next.kind === 'canvas';
    if (next) (Db._lmPixiWaitEnd as (P: PixiStateMock) => void)(next);
    Db._lmPixiStart = realStart;

    setPb('auto');
    Db.gl = {};
    let candDestroyed = 0, ctxLost = 0, initStarted!: () => void;
    const waitInit = new Promise<void>((r) => { initStarted = r; });
    class WebGLRenderer11b { name = 'webgl'; context?: unknown; gl?: unknown; init(o: { context: unknown }) { this.context = { webGLVersion: 2 }; this.gl = o.context; return new Promise((_, r) => { rejInit = r; initStarted(); }); } destroy() { candDestroyed++; } }
    pb.win.PIXI = { VERSION: '8.23.0', WebGLRenderer: WebGLRenderer11b };
    pb.ctx.setTimeout = () => 99;
    pb.ctx.clearTimeout = () => {};
    Db._lmPixiSetCanvas();
    const Wc = Db._lmPixiWait!;
    Wc.canvas.getContext = () => ({
        isContextLost: () => false,
        getExtension: (n: string) => (n === 'WEBGL_lose_context' ? { loseContext() { ctxLost++; } } : null),
        getContextAttributes: () => ({ antialias: true })
    }) as unknown as ElCtxMock;
    const pInit = Db._lmPixiStart() as Promise<unknown>;
    asyncChecks.push(waitInit.then(() => {
        setPb('canvas');
        Db._lmPixiTick(200);
        const beforeSettle = candDestroyed === 0 && ctxLost === 0 && Db._lmPixiInitFlight === Wc && !Db._lmPixiWait;
        /* Re-enable immediately while old flight still unsettled: single-flight guard blocks second canvas/init */
        setPb('auto');
        Db._lmPixiTick(210);
        const gatedFlight = !Db._lmPixiWait;
        if (rejInit) (rejInit as (e: unknown) => void)(new Error('late reject'));
        return pInit.then(() => ({ beforeSettle, gatedFlight }));
    }).then(({ beforeSettle, gatedFlight }) => {
        check('PX-11B / PX-INIT-OWNERSHIP: single-flight init serializes retry, defers destroy until settlement, and loses owned waiting ctx',
            madeCancelOk && beforeSettle && gatedFlight && candDestroyed === 1 && ctxLost === 1 && !Db._lmPixiInitFlight && !Db._lmPixiOff && !Db._lmPixiWait,
            JSON.stringify({ madeCancelOk, beforeSettle, gatedFlight, candDestroyed, ctxLost, flight: !!Db._lmPixiInitFlight, off: Db._lmPixiOff, wait: !!Db._lmPixiWait }));
    }));
}

/* PX-11C: P.bigTex tracks dimensions/version/URL without touching DOM img and retires swapped textures cleanly */
{
    const pc = page('?renderer=pixi', makeStorage()), Dc = pc.dr;
    const updates: unknown[] = [];
    class ImageSource11c { style: Record<string, unknown> = {}; resource: unknown; width = 0; height = 0; dead?: boolean; constructor(o: Record<string, unknown>) { Object.assign(this, o); } update() { updates.push(this.resource); } destroy() { this.dead = true; } }
    class Texture11c { source: ImageSource11c; destroyed?: boolean; constructor(o: { source: ImageSource11c }) { this.source = o.source; } destroy(all?: boolean) { this.destroyed = true; if (all && this.source) this.source.destroy(); } }
    class Sprite11c { texture: Texture11c; constructor(t: Texture11c) { this.texture = t; } }
    class TilingSprite11c { texture: Texture11c; constructor(o: { texture: Texture11c }) { this.texture = o.texture; } }
    pc.win.PIXI = {
        ImageSource: ImageSource11c,
        Texture: Texture11c,
        Sprite: Sprite11c,
        TilingSprite: TilingSprite11c
    };
    const Pc: PixiStateMock = { canvas: el('canvas'), bridge: { sprite: { visible: false } }, renderer: { render() {}, resize() {} }, state: 'ready', parts: [], layers: {}, textTo: null };
    Dc._lmPixi = Pc;
    Dc.canvas = pc.main;
    Dc._lmPixiActive = () => true;
    Dc._lmPxSettle = () => {};
    Dc._lmPixiExtras = () => {};
    const Lyc = { sprites: [], tiles: [], spriteN: 0, tileN: 0 };
    const im = { naturalWidth: 200, naturalHeight: 100, src: 'a.png', _lmDrawn: 0 };
    const sp1 = Dc._lmPixiFxSprite(Lyc, im, false)!;
    const t1 = sp1.texture;
    im._lmDrawn = 1;
    Lyc.spriteN = 0;
    const sp2 = Dc._lmPixiFxSprite(Lyc, im, false)!;
    const sameReuse = sp2.texture === t1 && updates.length === 1 && !('_lmPxTex' in im);
    im.src = 'b.png';
    im.naturalHeight = 200;
    Lyc.spriteN = 0;
    const sp3 = Dc._lmPixiFxSprite(Lyc, im, false)!;
    const deferredBeforePresent = t1.destroyed !== true && sp3.texture !== t1;
    Dc._lmPixiPresent();
    const freedAfterPresent = t1.destroyed === true && t1.source.dead === true;
    check('PX-11C: _lmPixiFxSprite tracks size/src/_lmDrawn on P.bigTex, calls source.update(), and retires swapped texture after present',
        sameReuse && deferredBeforePresent && freedAfterPresent,
        JSON.stringify({ sameReuse, deferredBeforePresent, freedAfterPresent }));
    /* B15: the real typed picture owner handles partial allocations without
     * consuming a slot or bypassing the extra residency cap. */
    const origSprite15 = Sprite11c, origTex15 = Texture11c, origSrc15 = ImageSource11c;
    const P15: PixiStateMock = Dc._lmPixi = { canvas: el('canvas'), parts: [], bigTex: new Map() };
    const L15 = { sprites: [], tiles: [], spriteN: 0, tileN: 0 };
    const failedPic15 = { width: 1024, height: 1024 };
    class FailSprite15 { constructor() { throw Error('sprite allocation failed'); } }
    pc.win.PIXI.Sprite = FailSprite15;
    check('B15: failed sprite allocation retains charged texture but consumes no slot',
        !Dc._lmPixiRemovedReserve(L15, failedPic15) && L15.spriteN === 0 &&
        P15.bigTex!.has(failedPic15) && P15.removedTexBytes === 4 * 1024 * 1024 && P15.removedTex!.size === 1);
    const retained15 = (P15.bigTex!.get(failedPic15) as { tex: unknown }).tex;
    pc.win.PIXI.Sprite = origSprite15;
    check('B15: successful retry reuses retained texture and charges only once',
        (Dc._lmPixiRemovedReserve(L15, failedPic15) as { texture: unknown }).texture === retained15 && L15.spriteN === 1 && P15.removedTexBytes === 4 * 1024 * 1024);
    let freedSource15 = 0;
    class FailSrc15 extends origSrc15 { override destroy() { freedSource15++; super.destroy(); } }
    class FailTex15 { constructor() { throw Error('texture allocation failed'); } }
    pc.win.PIXI.ImageSource = FailSrc15;
    pc.win.PIXI.Texture = FailTex15;
    const nextPic15 = { width: 32, height: 32 };
    check('B15: failed texture allocation frees source, no cache entry/slot/charge',
        !Dc._lmPixiRemovedReserve(L15, nextPic15) && freedSource15 === 1 && !P15.bigTex!.has(nextPic15) &&
        !P15.removedTex!.has(nextPic15) && P15.removedTexBytes === 4 * 1024 * 1024 && L15.spriteN === 1);
    pc.win.PIXI.Texture = origTex15; pc.win.PIXI.ImageSource = origSrc15;
    const failedGraphics15 = { virusGraphicN: 0 };
    class FailGraphics15 { constructor() { throw Error('graphics allocation failed'); } }
    class OkGraphics15 { }
    pc.win.PIXI.Graphics = FailGraphics15;
    check('B15: failed graphics constructor does not consume reservation slot',
        !Dc._lmPixiRemovedGraphic(failedGraphics15, false) && failedGraphics15.virusGraphicN === 0);
    pc.win.PIXI.Graphics = OkGraphics15;
    check('B15: graphics reservation succeeds on retry',
        !!Dc._lmPixiRemovedGraphic(failedGraphics15, false) && failedGraphics15.virusGraphicN === 1);
    const dpr15 = Dc._lmPixi!;
    let disposed15 = 0;
    const program15 = { destroy() { disposed15++; } }, filter15 = { destroy() { disposed15++; throw Error('test disposal'); } };
    dpr15.removedHue = { program: program15, filter: filter15 } as unknown as PixiStateMock['removedHue'];
    dpr15.removedGlow = { program: { destroy() { disposed15++; } }, h: { filter: { destroy() { disposed15++; } } }, slots: [{ filter: { destroy() { disposed15++; } } }] };
    Dc._lmPixiRemovedFiltersFree(dpr15); Dc._lmPixiRemovedFiltersFree(dpr15);
    check('B15: failed filter disposal cannot skip other resources, repeated teardown is harmless',
        disposed15 === 5 && dpr15.removedHue === null && dpr15.removedGlow === null);
    /* F7: the same texture is reused within a decoded epoch. A new serial,
     * seek epoch or fallback media clock updates exactly once. */
    Dc._lmPixi = { canvas: el('canvas'), parts: [], bigTex: new Map() }; // independent of the preceding presentation/retirement fixture
    const vid = { tagName: 'VIDEO', videoWidth: 320, videoHeight: 180, src: 'clip.webm' };
    const clock = {}, rev = { clock, kind: 'decoded', stamp: 3, epoch: 1 };
    const n0 = updates.length;
    const a = Dc._lmPixiFxSprite(Lyc, vid, false, rev)!.texture;
    const b0 = Dc._lmPixiFxSprite(Lyc, vid, false, rev)!.texture;
    const c = Dc._lmPixiFxSprite(Lyc, vid, false, { ...rev, stamp: 4 })!.texture;
    const d = Dc._lmPixiFxSprite(Lyc, vid, false, { ...rev, epoch: 2, stamp: 4 })!.texture;
    const e = Dc._lmPixiFxSprite(Lyc, vid, false, { clock: null, kind: 'time', stamp: .5, epoch: 0 })!.texture;
    check('PX-15B F7: video frame revision, seek epoch and fallback clock share one texture and update once per change',
        a === b0 && b0 === c && c === d && d === e && updates.length - n0 === 3 && a.source.resource === vid && a.source.width === 320 && a.source.height === 180, JSON.stringify({ same: a === b0 && b0 === c && c === d && d === e, updates: updates.length - n0, resource: a.source.resource === vid, width: a.source.width, height: a.source.height }));
}

/* PX-12A & PX-13A: shared P.textOwner across interleaved FX layers + fillRect/strokeRect path preservation */
{
    const pm = page('?renderer=pixi', makeStorage()), Dm = pm.dr;
    const flushes: Array<[string, number | undefined]> = [];
    const Pm: PixiStateMock = { canvas: el('canvas'), parts: [], textTo: null, textOwner: null, fx: [] };
    Dm._lmPixi = Pm;
    Dm.scale = 1; Dm.dpr = 1; Dm.canvasWidth = 800; Dm.canvasHeight = 600; Dm.camX = 0; Dm.camY = 0;
    Dm._lmPixiRgba = (c: unknown) => (c === '#ff0000' ? [1, 0, 0, 1] : [0, 0, 0, 1]);
    Dm._lmTextFlush = () => { if (Pm.textTo) flushes.push([(Pm.textTo as { id: string }).id, Dm._lmTextBatchN]); };
    Dm._lmPixiFxBatch = () => ({ data: new Float32Array(128), n: 0, mesh: { visible: false } });
    Dm._lmPixiFxSubmit = () => {};
    Dm._lmPxAdd = () => {};
    interface PmCtx extends FakePixiCtx2D {
        _p: number[];
        _pn: number;
        _subN: number;
        _sub: Array<{ closed: boolean }>;
        _b(k: string, t: number): void;
        fillRect(x: number, y: number, w: number, h: number): void;
        strokeRect(x: number, y: number, w: number, h: number): void;
    }
    const Cm = Dm._lmPixiCtxClass() as unknown as new (dr: DrawRenderMock, k: number) => PmCtx;
    const la = { id: 'A', c: {}, tgt: { id: 'A', segs: [], n: 0 } };
    const lb = { id: 'B', c: {}, tgt: { id: 'B', segs: [], n: 0 } };
    const ca = new Cm(Dm, 0); ca.L = la;
    const cb = new Cm(Dm, 1); cb.L = lb;
    ca._b('text', 0); Dm._lmTextBatchN = 1;
    cb._b('text', 0); Dm._lmTextBatchN = 1;
    ca._b('text', 0); Dm._lmTextBatchN = 1;
    ca._close(); cb._close();
    const textOwnerInterleaveOk = JSON.stringify(flushes) === '[["A",1],["B",1],["A",1]]' && Pm.textOwner === null && Pm.textTo === null;

    flushes.length = 0;
    ca._b('text', 0); Dm._lmTextBatchN = 2;
    cb._b('line', 1); cb._close();
    const crossKindCloseOk = JSON.stringify(flushes) === '[["A",2]]' && Pm.textOwner === null;

    /* PX-13A: fillRect / strokeRect keep open subpath intact, even when paint throws */
    ca.beginPath(); ca.moveTo(1, 2); ca.lineTo(3, 4);
    ca.fillStyle = '#ff0000'; ca.strokeStyle = '#ff0000';
    ca.fillRect(10, 20, 30, 40);
    ca.strokeRect(10, 20, 30, 40);
    ca.lineTo(5, 6);
    const keepPts = ca._p.slice(0, ca._pn).join(',');
    const singleSub = ca._subN === 1 && !ca._sub[0].closed && keepPts === '1,2,3,4,5,6';
    const origFill = ca.fill;
    let rectCaught = false;
    ca.fill = () => { throw new Error('paint fail'); };
    try { ca.fillRect(9, 9, 9, 9); } catch (e: unknown) { rectCaught = (e as Error).message === 'paint fail'; }
    ca.fill = origFill;
    const restoreOnThrowOk = rectCaught && ca._subN === 1 && ca._pn === 6 && ca._p.slice(0, 6).join(',') === '1,2,3,4,5,6';
    check('PX-12A & PX-13A: interleaved FX text batches flush per-owner cleanly and fillRect/strokeRect preserve open paths',
        textOwnerInterleaveOk && crossKindCloseOk && singleSub && restoreOnThrowOk,
        JSON.stringify({ textOwnerInterleaveOk, crossKindCloseOk, singleSub, restoreOnThrowOk, flushes, keepPts }));
}

/* PX-12B, PX-12C & PX-12E: cell scene abort rollback, single-epoch atlas begin, and shifted _lmPixiOrdText box */
{
    const pb2 = page('?renderer=pixi', makeStorage()), Db2 = pb2.dr;
    let restarted = false, gridTouched = false;
    const Pb2 = {
        canvas: el('canvas'),
        parts: [],
        frameN: 5, textTo: { id: 'leftover' }, textOwner: {},
        textPool: { children: ['partial'] },
        slots: [{ used: true }, { used: false }],
        cells: { visible: true }, cellsGlow: { visible: true },
        jellyFill: { mesh: { visible: true } }, jellyBand: { mesh: { visible: true } },
        bands: { visible: true }, mbRing: { mesh: { visible: true } },
        layers: { grid: { mark() { gridTouched = true; } }, text: { filters: ['f'], filterArea: { x: 0, y: 0, width: 64, height: 32 } as unknown }, bands: { filters: ['f'], filterArea: { x: 4, y: 4, width: 8, height: 8 } as unknown } }
    };
    Db2._lmPxRestart = (_: unknown, pool: unknown) => { if (pool === Pb2.textPool) { restarted = true; (pool as { children: unknown[] }).children.length = 0; } };
    Db2._lmPxOrdOn = true; Db2._lmPxOrd = true; Db2._lmPxSlots = true; Db2._lmPxFlip = true;
    Db2._lmTextBatchOn = true; Db2._lmTextBatchN = 3; Db2._glJellyIdxCells = 9;
    Db2._glSkinFrame = 7; Db2._lmOppBandsAt = 7;
    Db2._lmPixiAbortCellScene(Pb2);
    /* PX-62: the replay filter's area goes with its filter (both layers back to neutral) */
    check('PX-62: _lmPixiAbortCellScene clears the filterArea of the text and band layers with their filters',
        Pb2.layers.text.filterArea === null && Pb2.layers.bands.filterArea === null && !Pb2.layers.text.filters && !Pb2.layers.bands.filters);
    const abortOk = restarted && !gridTouched && Pb2.textPool.children.length === 0 && !Pb2.slots[0].used &&
        !Pb2.cells.visible && !Pb2.cellsGlow.visible && !Pb2.jellyFill.mesh.visible && !Pb2.jellyBand.mesh.visible &&
        !Pb2.bands.visible && !Pb2.mbRing.mesh.visible && !Pb2.layers.text.filters && !Pb2.layers.bands.filters &&
        !Db2._lmPxOrdOn && !Db2._lmPxOrd && !Db2._lmPxSlots && !Db2._lmPxFlip &&
        !Db2._lmTextBatchOn && Db2._lmTextBatchN === 0 && Pb2.textTo === null && Db2._glJellyIdxCells === 0 && Db2._lmOppBandsAt === 0;

    /* PX-45 (supersedes PX-12C): _lmPixiTextBeginOnce invokes maintenance once per P.frameN even if _glSkinFrame changes */
    let begins = 0;
    Db2._lmPixi = Pb2 as unknown as PixiStateMock;
    Pb2.frameN = 1;
    (Pb2 as Record<string, unknown>).textEpochF = -1;
    (Pb2 as Record<string, unknown>).textEpochError = null;
    Db2._lmPixiTextReady = () => true;
    Db2._lmTextFrameBegin = () => { begins++; };
    Db2._lmTextStageFlush = () => {};
    Db2._lmTextPassCells = () => {};
    Db2._lmTextFlush = () => {};
    Db2._lmPixiTextBeginOnce();
    Db2._glSkinFrame = 8;
    Db2.drawPixiTextPass([], false);
    const sameFrameOne = begins === 1;
    Pb2.frameN = 2;
    Db2.drawPixiTextPass([], false);
    const nextFrameTwo = begins === 2;

    /* PX-12E: _lmPixiOrdText uses centerY + offsetY with conservative pixel pad */
    Db2._lmTextBatchN = 1;
    Db2.glTextAtlasData = new Float32Array([100, 100, 10, 5, 50, 0, 0, 0, 0, 0, 0]);
    const O5 = { tb: new Float64Array(16), tn: 0, tu: [0, 0, 0, 0], px: 2 };
    Db2._lmPixiOrdText(O5, 0);
    const noFalseHit = !Db2._lmPxBoxHit(O5.tb, O5.tn, O5.tu, 95, 50, 105, 60);
    const realHit = Db2._lmPxBoxHit(O5.tb, O5.tn, O5.tu, 95, 145, 105, 154);
    check('PX-12B/C/E: abort rolls back partial cell scene cleanly, text maintenance runs once per epoch, and OrdText shifts offsetY',
        abortOk && sameFrameOne && nextFrameTwo && noFalseHit && realHit,
        JSON.stringify({ abortOk, sameFrameOne, nextFrameTwo, noFalseHit, realHit, box: Array.from(O5.tb.subarray(0, 4)) }));
}

/* PX-13E: preculled single-color food fast path is bit-exact against slow path across sizes */
{
    const pf = page('?renderer=pixi', makeStorage()), Df = pf.dr;
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' +
        method(land, '_lmFoodInst').replace(/,\s*$/, '') + '});', pf.ctx);
    let bitExact = true;
    for (const cnt of [0, 1, 16, 1500, 10000]) {
        const Tf = {
            n: cnt, px: new Float64Array(cnt), py: new Float64Array(cnt),
            pr: new Float32Array(cnt), pg: new Int32Array(cnt),
            cols: [[0.2, 0.6, 0.9, 1]], visibleOnly: true, bx0: -500, by0: -500, bx1: 500, by1: 500
        };
        for (let i = 0; i < cnt; i++) {
            Tf.px[i] = (i % 900) - 450;
            Tf.py[i] = ((i * 7) % 900) - 450;
            Tf.pr[i] = 10 + (i % 5);
        }
        const S1 = { data: null as unknown as Float32Array }, S2 = { data: null as unknown as Float32Array };
        const n1 = Df._lmFoodInst(Tf, S1, -500, -500, 500, 500);
        Tf.visibleOnly = false;
        const n2 = Df._lmFoodInst(Tf, S2, -500, -500, 500, 500);
        if (n1 !== n2 || n1 !== cnt) { bitExact = false; break; }
        for (let i = 0; i < n1 * 7; i++) {
            if (S1.data[i] !== S2.data[i]) { bitExact = false; break; }
        }
        if (!bitExact) break;
    }
    check('PX-13E: preculled single-color _lmFoodInst fast path matches slow path bit-for-bit across 0..10000 pellets', bitExact);
}

/* PX-57: a boxed food list (Full Map, other units) keeps flat arrays for the pellets in the view
 * only (1024 to start, doubled when the view holds more, at most the whole-list room); LM.food (no
 * box) room for the whole list */
{
    const pf = page('?renderer=pixi', makeStorage()), Df = pf.dr as unknown as {
        _lmFoodFlat(T: Record<string, unknown>, list: unknown[], rb: boolean, fs: number, fc: string, box: number[] | null): boolean;
    };
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' +
        ['_lmFoodFlat', '_lmFoodFlatGrow', '_lmFoodRGB'].map((m) => method(land, m).replace(/,\s*$/, '')).join(',\n') + '});', pf.ctx);
    type Flat = { n: number; px: Float64Array; py: Float64Array; pr: Float32Array; pg: Int32Array; cols: number[][] };
    const list = Array.from({ length: 25000 }, (_, i) => ({ x: i < 1200 ? i % 50 : 100000, y: i < 1200 ? i % 60 : 100000, size: 10, color: '#ff0000' }));
    const T = {} as Record<string, unknown>, F = T as unknown as Flat;
    const ok = Df._lmFoodFlat(T, list, false, 3, '#ff0000', [-100, -100, 100, 100]);
    check('PX-57: a boxed list keeps only its visible pellets (1200 of 25000: 2048 slots, not 31250)',
        ok && F.n === 1200 && F.px.length === 2048 && F.py.length === 2048 && F.pr.length === 2048 && F.pg.length === 2048, F.n + ' / ' + F.px.length);
    let order = true;
    for (let i = 0; i < F.n; i++) if (F.px[i] !== list[i]!.x || F.py[i] !== list[i]!.y || F.pr[i] !== 13 || F.pg[i] !== 0) order = false;
    check('PX-57: ... in list order, with their radius and colour group', order);
    const prior = F.px;
    Df._lmFoodFlat(T, list, false, 3, '#ff0000', [-100, -100, 100, 100]);
    check('PX-57: ... the same view again reuses the arrays', F.px === prior && F.n === 1200);
    Df._lmFoodFlat(T, list, false, 3, '#ff0000', null);
    check('PX-57: a list without a box (LM.food) still has room for every pellet', F.n === list.length && F.px.length >= list.length && F.pg.length === F.px.length);
    /* rainbow, invisible and missing pellets, a dense view: the boxed arrays grown in the loop hold
     * what one big allocation held */
    const cols = ['#ff0000', '#00ff00', '#0000ff', '#abc'];
    const mixed = Array.from({ length: 5000 }, (_, i) => i % 97 === 0 ? null : { x: (i * 37) % 900 - 450, y: (i * 53) % 900 - 450, size: 5 + (i % 7), color: cols[i % 4], invisible: i % 41 === 0 });
    const Tb = {} as Record<string, unknown>, Tu = {} as Record<string, unknown>;
    const okb = Df._lmFoodFlat(Tb, mixed, true, 2, '#ff0000', [-1000, -1000, 1000, 1000]);
    const oku = Df._lmFoodFlat(Tu, mixed, true, 2, '#ff0000', null);
    const B = Tb as unknown as Flat, U = Tu as unknown as Flat;
    let same = okb && oku && B.n === U.n && B.n > 4096 && JSON.stringify(B.cols) === JSON.stringify(U.cols) && B.px.length === 6250 && U.px.length === 6250;
    for (let i = 0; same && i < B.n; i++) same = Object.is(B.px[i], U.px[i]) && Object.is(B.py[i], U.py[i]) && Object.is(B.pr[i], U.pr[i]) && B.pg[i] === U.pg[i];
    check('PX-57: a dense boxed list grown in the loop (1024 -> 6250, never past the whole-list room) gives the pellets the whole-list arrays give (rainbow, null, invisible)', same, B.n + ' / ' + B.px.length);
}

/* PX-36: a PixiJS food mesh's buffer array is its slot's first instance array (one 8192-pellet array,
 * not a second one at the first fill), and the renderer makes only slot 0 (LM.food) at build; the
 * other lists' meshes come with the first frame that needs them (drawPixiFood, PX-4) */
{
    const pf = page('?renderer=pixi', makeStorage());
    let made = 0;
    class FakeBuffer { data: Float32Array; constructor(o: { data: Float32Array }) { this.data = o.data; made++; } update(): void { } }
    const X = {
        Buffer: FakeBuffer, BufferUsage: { VERTEX: 32, COPY_DST: 8 },
        Geometry: class { instanceCount = 1; constructor(public o: unknown) { } },
        Shader: class { constructor(public o: unknown) { } },
        Mesh: class { label = ''; visible = true; blendMode = ''; state: unknown = null; constructor(public o: unknown) { } },
        State: { for2d: () => ({}) }
    };
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' +
        ['_lmPixiFoodMesh', '_lmFoodInst'].map((m) => method(m === '_lmFoodInst' ? land : pworld, m).replace(/,\s*$/, '')).join(',\n') + '});', pf.ctx);
    (vm.runInContext('window', pf.ctx) as { PIXI: unknown }).PIXI = X;
    const Dm = pf.dr as unknown as {
        _lmPixiFoodMesh(P: unknown, k: number): { S: { data: Float32Array | null; n: number }; buf: FakeBuffer };
        _lmFoodInst(T: unknown, S: unknown, x0: number, y0: number, x1: number, y1: number): number;
    };
    const layer = { kids: [] as unknown[], addChild(c: unknown) { this.kids.push(c); } };
    const Fd = Dm._lmPixiFoodMesh({ foodQuad: {}, foodProg: {}, foodU: {}, layers: { food: layer }, parts: [] }, 0);
    const first = Fd.S.data;
    const n = 3000, Tf = { n, px: new Float64Array(n), py: new Float64Array(n), pr: new Float32Array(n).fill(10), pg: new Int32Array(n), cols: [[0.1, 0.2, 0.3, 1]], visibleOnly: false };
    for (let i = 0; i < n; i++) { Tf.px[i] = i % 400 - 200; Tf.py[i] = (i * 3) % 400 - 200; }
    const packed = Dm._lmFoodInst(Tf, Fd.S, -500, -500, 500, 500);
    check('PX-36: the food mesh buffer and its slot share one array, the first fill writes into it (upload by update, no new array)',
        made === 1 && !!first && first.BYTES_PER_ELEMENT === 4 && first.length === 8192 * 7 && Fd.buf.data === first && packed === n && Fd.S.data === first && first[0] === Tf.px[0] && first[2] === 10);
    check('PX-36: the PixiJS world build makes the LM.food mesh only (the other slots when a frame first draws one)',
        /P\.food = \[this\._lmPixiFoodMesh\(P, 0\)\];/.test(pworld) && /P\.food\[fk\] \|\| \(P\.food\[fk\] = this\._lmPixiFoodMesh\(P, fk\)\)/.test(pworld));
}

/* PX-58: the helper rings' pixel estimate (P.ringPx, the render-texture choice of _lmPixiGridDraw)
 * follows the geometry drawn: the annulus its bands as before, the quad fallback its whole square
 * (each at most the canvas); the shipped ring GLSL takes the annulus */
{
    const pf = page('?renderer=pixi', makeStorage());
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' + method(shapes, '_lmGlslHelperRings').replace(/,\s*$/, '') + '});', pf.ctx);
    type RingDr = {
        _lmGlslHelperRings(): { vs: string; solid: string; dashed: string };
        _lmPixiRingPad(R: { vs: string; solid: string; dashed: string }): unknown;
        drawPixiRings(dashed: boolean, players: unknown[], so: number, c: string, a: number, sm: number, lw: number, urgent: boolean): boolean;
        _lmRingsPack: (data: Float32Array, max: number, players: { r: number }[]) => number;
        _lmPixi: unknown; _lmPixiActive: () => boolean; scale: number; camX: number; camY: number; canvasWidth: number; canvasHeight: number; dpr: number;
    };
    const Dr = pf.dr as unknown as RingDr;
    check('PX-58: the shipped helper ring GLSL is drawn as the annulus (_lmPixiRingPad finds its lines: the quad is only a fallback)',
        !!Dr._lmPixiRingPad(Dr._lmGlslHelperRings()));
    /* rings of r device pixels with a 5 px band (rd[7]: the band's share of the radius) */
    Dr._lmRingsPack = (data, _max, players) => { players.forEach((p, i) => { data[i * 8 + 2] = p.r; data[i * 8 + 7] = 5 / p.r; }); return players.length; };
    Object.assign(Dr, { scale: 1, camX: 0, camY: 0, canvasWidth: 1000, canvasHeight: 800, dpr: 1 });
    const est = (ann: boolean, count: number, r: number): number => {
        const seg = { cap: 100, data: new Float32Array(800), buf: { data: null as unknown, update() { } }, geom: { instanceCount: 0 },
            u: { uniforms: { u_viewCenter: [0, 0], u_viewScale: [0, 0] }, update() { } }, meshes: [{ visible: false }, { visible: false }] };
        Dr._lmPixi = { ringData: new Float32Array(5000 * 8), ringSegs: [seg], ringN: 0, ringPx: 0, ringPad: false, ringAnn: ann ? {} : null, canvas: { width: 1000, height: 800 } };
        Dr.drawPixiRings(false, Array.from({ length: count }, () => ({ r: r })), 0, '#fff', 1, 1, 5, false);
        return (Dr._lmPixi as { ringPx: number }).ringPx;
    };
    const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
    const annOk = [1, 3, 20].every((c) => [100, 1000].every((r) => near(est(true, c, r), c * Math.min(800000, 2 * Math.PI * r * (5 + 6)))));
    const quadOk = [1, 3, 20].every((c) => [100, 1000].every((r) => near(est(false, c, r), c * Math.min(800000, 4 * r * r))));
    check('PX-58: annulus rings keep their band estimate; quad rings count their square (3 rings of r 1000: 207345 -> 2400000 px on a 1000 x 800 canvas)',
        annOk && quadOk && Math.round(est(true, 3, 1000)) === 207345 && est(false, 3, 1000) === 2400000, Math.round(est(true, 3, 1000)) + ' / ' + est(false, 3, 1000));
}

/* PX-11D / PX-31 / PX-OWNED-DRAWS: _lmPixiDrop disposes owned draws once without shared-buffer cascade or external texture release, plus context recovery */
{
    const pd = page('?renderer=pixi', makeStorage()), Dd = pd.dr;
    const calls: Array<[string, unknown]> = [];
    interface ResNode {
        destroyed: boolean;
        destroy(arg?: unknown): void;
        buffers?: ResNode[];
        texture?: unknown;
        _lmVirusAlpha?: unknown;
        filters?: unknown[] | null;
        mask?: unknown;
        [k: string]: unknown;
    }
    function mkRes(name: string, kind: string, extra?: Record<string, unknown>): ResNode {
        return Object.assign({
            destroyed: false,
            destroy(this: ResNode, arg?: unknown) {
                if (this.destroyed && kind !== 'geometry') throw new Error('double destroy ' + name);
                calls.push([name, arg]);
                if (kind === 'geometry' && arg && this.buffers) this.buffers.forEach((bx) => bx.destroy());
                if (kind !== 'geometry') this.destroyed = true;
            }
        }, extra || {});
    }
    const gGroup = mkRes('gridGroup', 'group'), gRt = mkRes('gridRT', 'tex'), brTex = mkRes('bridgeTex', 'tex'), brSp = mkRes('bridgeSp', 'node');
    const slSrc = mkRes('slotSrc', 'tex'), slTex = { destroyed: false, destroy(a?: unknown) { calls.push(['slotTex', a]); this.destroyed = true; if (a) slSrc.destroy(); } };
    const slSp = mkRes('slotSp', 'node', { texture: slTex }), sNone = mkRes('skinNone', 'tex');
    const quad = mkRes('cellQuad', 'buffer'), inst = mkRes('cellBuf', 'buffer');
    const geom = mkRes('bodyGeom', 'geometry', { buffers: [quad, inst] });
    const arena = mkRes('arenaGeom', 'geometry', { buffers: [quad, inst] });
    const shader = mkRes('bodyShader', 'shader'), mesh = mkRes('bodyMesh', 'mesh', { geometry: geom, shader });
    const ordRc = mkRes('orderedRun', 'node'), textRc = mkRes('textRun', 'node'), textSh = mkRes('textSh', 'shader');
    const ownRc = mkRes('ownTextRun', 'node'), ownSh = mkRes('ownTextShader', 'shader');
    const fxOwnRc = mkRes('fxOwnTextRun', 'node'), fxOwnSh = mkRes('fxOwnTextShader', 'shader');
    const scratch = { width: 512, height: 512 };
    const fxGeom = mkRes('fxGeom', 'geometry', { buffers: [quad] }), fxIb = mkRes('fxIb', 'buffer'), fxSh = mkRes('fxShader', 'shader');
    const fxMesh = mkRes('fxMesh', 'mesh', { geometry: fxGeom, shader: fxSh }), fxC = mkRes('fxC', 'group');
    const foreign = mkRes('foreignTex', 'tex'), fxSp = mkRes('fxSp', 'node', { texture: foreign });
    const virusAlpha = mkRes('virusAlpha', 'filter'), virusFill = mkRes('virusFill', 'node'), virusOutline = mkRes('virusOutline', 'node', { _lmVirusAlpha: virusAlpha, filters: [virusAlpha] });
    fxSp.mask = virusFill;
    const hueFilter = mkRes('removedHueFilter', 'filter'), hueProgram = mkRes('removedHueProgram', 'shader'); fxSp.filters = [hueFilter];
    const glowH = mkRes('removedGlowH', 'filter'), glowV1 = mkRes('removedGlowV1', 'filter'), glowV2 = mkRes('removedGlowV2', 'filter'), glowProgram = mkRes('removedGlowProgram', 'shader');
    const exCanvas = { style: { filter: 'opacity(0)' }, parentNode: null }, exTex = mkRes('extraTex', 'tex'), exSp = mkRes('extraSp', 'node');
    const extrasMap = new Map([[exCanvas, { filterOwned: true, beforeFilter: '', sprite: exSp, tex: exTex }]]);
    const gmMaskRt = mkRes('gmMaskRT', 'tex'), gmHRt = mkRes('gmHRT', 'tex');
    const gmHProg = mkRes('gmHProg', 'shader'), gmFProg = mkRes('gmFProg', 'shader');
    const gmHMesh = mkRes('gmHMesh', 'mesh', { geometry: mkRes('gmHGeom', 'geometry', { buffers: [quad] }), shader: mkRes('gmHSh', 'shader') });
    const gmFMesh = mkRes('gmFMesh', 'mesh', { geometry: mkRes('gmFGeom', 'geometry', { buffers: [quad] }), shader: mkRes('gmFSh', 'shader') });
    const gmMaskB = { geom: mkRes('gmBGeom', 'geometry', { buffers: [quad, inst] }), buf: inst, mesh: mkRes('gmBMesh', 'mesh') };
    const gmMC = mkRes('gmMC', 'group'), gmHC = mkRes('gmHC', 'group');
    const st = mkRes('stage', 'group'), ren = mkRes('renderer', 'ren');
    Dd._lmPixi = {
        state: 'ready', stage: st, renderer: ren as unknown as PixiRendererMock, canvas: { style: { cssText: '', filter: '', display: '' }, parentNode: null } as unknown as ElNode,
        extras: extrasMap as unknown as PixiStateMock['extras'], bigTexRetire: null, bigTex: null, removedHue: { filter: hueFilter, program: hueProgram } as unknown as PixiStateMock['removedHue'], removedGlow: { h: { filter: glowH }, slots: [{ filter: glowV1 }, { filter: glowV2 }], program: glowProgram },
        gridGroup: gGroup, gridRT: gRt as unknown as PixiStateMock['gridRT'], gridSprite: mkRes('gridSprite', 'node') as unknown as PixiStateMock['gridSprite'],
        bridge: { tex: brTex, sprite: brSp as unknown as { visible: boolean; parent?: unknown; [k: string]: unknown } },
        slots: [{ canvas: { width: 64, height: 64 }, src: slSrc, sprite: slSp }] as unknown as PixiSlotMock[], skinNone: sNone,
        cells: mesh, cellGeom: geom, cellQuad: quad, cellBuf: inst,
        arenas: { a: { geom: arena, buf: inst, own: false } },
        ordSegs: [{ body: { A: { geom: arena }, shader, rc: ordRc } }],
        textSegs: [{ shader: textSh, rc: textRc }],
        textOwnSegs: [{ shader: ownSh, rc: ownRc, A: { geom: arena } }], videoScratch: scratch,
        fx: [{ pools: { tri: [{ geom: fxGeom, buf: quad, ib: fxIb, mesh: fxMesh }] }, sprites: [fxSp], tiles: [], removedMasked: [fxSp], removedFiltered: [fxSp], virusGraphics: [virusFill, virusOutline], c: fxC, tgt: { ownSegs: [{ shader: fxOwnSh, rc: fxOwnRc, A: { geom: arena } }] } }] as unknown as PixiPartMock[],
        ghostMask: { readyFrame: 3, maskRT: gmMaskRt, hRT: gmHRt, hProg: gmHProg, fProg: gmFProg, hMesh: gmHMesh, fMesh: gmFMesh, maskB: gmMaskB, maskContainer: gmMC, hContainer: gmHC, fbCanvas: { width: 64, height: 64 } },
        pxSeq: [fxC], parts: [mesh as unknown as PixiPartMock], mbRing: { mesh: mkRes('mbMesh', 'mesh'), geom: mkRes('mbGeom', 'geometry', { buffers: [] }), buf: mkRes('mbBuf', 'buffer') },
        grid: mkRes('gridMesh', 'mesh'),
        bandGeom: mkRes('bandGeom', 'geometry', { buffers: [quad] }), bandBuf: mkRes('bandBuf', 'buffer'), fxQuad: quad
    };
    Dd.initWebGL = () => {}; Dd.initGridWebGL = () => {}; Dd.initOverlayCanvas = () => {}; Dd.resizeCanvas = () => {};
    const retired = Dd._lmPixi!;
    Dd._lmPixiDrop();
    const count = (n: string) => calls.filter((cx0) => cx0[0] === n).length;
    check('PX-11D / PX-OWNED-DRAWS: _lmPixiDrop frees slots/extras/draws/ghostMask once without shared-buffer cascade or foreign texture loss',
        Dd._lmPixi === null && !exCanvas.style.filter && count('cellQuad') === 1 && count('cellBuf') === 1 &&
        count('bodyGeom') === 1 && count('arenaGeom') === 1 && count('bodyMesh') === 1 && count('orderedRun') === 1 &&
        count('textRun') === 1 && count('slotTex') === 1 && count('slotSrc') === 1 && count('extraTex') === 1 &&
        count('extraSp') === 1 && count('foreignTex') === 0 && count('gmMaskRT') === 1 && count('gmHRT') === 1 &&
        count('gmHProg') === 1 && count('gmFProg') === 1 && gmMaskRt.destroyed && gmHRt.destroyed &&
        calls.find((cx0) => cx0[0] === 'bodyGeom')![1] === false,
        JSON.stringify({ quad: count('cellQuad'), buf: count('cellBuf'), foreign: count('foreignTex'), slotTex: count('slotTex') }));

    check('retirement: both private text draw pools release their shaders and containers without double-freeing geometry',
        count('ownTextRun') === 1 && count('ownTextShader') === 1 && count('fxOwnTextRun') === 1 && count('fxOwnTextShader') === 1 &&
        count('arenaGeom') === 1 && retired.textOwnSegs === null);
    check('retirement: all shared alpha-glow filter passes and private program destroyed once', count('removedGlowH') === 1 && count('removedGlowV1') === 1 && count('removedGlowV2') === 1 && count('removedGlowProgram') === 1 && retired.removedGlow === null);
    check('retirement: shared hue program/filter destroyed once and sprite detached', count('removedHueFilter') === 1 && count('removedHueProgram') === 1 && fxSp.filters === null);
    check('retirement: detached virus polygon contexts and alpha filter destroyed once', count('virusAlpha') === 1 && count('virusFill') === 1 && count('virusOutline') === 1 && virusOutline.filters === null && virusOutline._lmVirusAlpha === null && fxSp.mask === null);
    check('retirement: private video scratch backing store and context references released',
        scratch.width === 0 && scratch.height === 0 && retired.videoScratch === null && retired.gl === null && retired.layers === null);

    /* PX-CONTEXT-RECOVERY: silent isContextLost, duplicate loss, premature/throwing restore, obsolete renderer */
    const pr = page('?renderer=pixi', makeStorage()), Dr = pr.dr;
    let lostFlag = false, tResets = 0, sResets = 0, throwText = false, rFails = 0;
    const evL: Record<string, (ev?: unknown) => void> = {}, cvR = { style: {}, addEventListener(t: string, f: (ev?: unknown) => void) { evL[t] = f; } };
    const Pr: PixiStateMock = { state: 'ready', lost: false, text: true, skins: true, parts: [], canvas: cvR as unknown as ElNode, gl: { isContextLost: () => lostFlag }, food: [{ S: { n: 0, data: null, ver: 5 }, buf: { data: null, update() { } }, geom: { instanceCount: 0 }, mesh: { visible: false } }] };
    Dr._lmPixi = Pr;
    Dr._lmGlGen = 10;
    Dr._lmPixiTextReset = () => { tResets++; if (throwText) throw new Error('text reset boom'); };
    Dr._lmPixiSkinsReset = () => { sResets++; };
    Dr._lmPixiFail = () => { rFails++; };
    Dr._lmPixiFrameStart = () => {};
    Dr._lmPixiLossWatch(Pr);
    lostFlag = true;
    Dr._lmPixiTick(100);
    const silentLost = Pr.lost === true && Dr._lmGlLost === true && Dr._lmGlGen === 11;
    let prevDef = 0;
    evL.webglcontextlost({ preventDefault() { prevDef++; } });
    const dupLostOk = prevDef === 1 && Dr._lmGlGen === 11;
    evL.webglcontextrestored();
    const prematureOk = Pr.lost === true && tResets === 0 && Dr._lmGlGen === 11;
    lostFlag = false; throwText = true;
    evL.webglcontextrestored();
    const throwRestoreOk = Pr.lost === true && sResets === 0 && rFails === 1;
    throwText = false; Pr._lmTestGen = Dr._lmGlGen;
    evL.webglcontextrestored();
    evL.webglcontextrestored();
    const healthyRestoreOk = Pr.lost === false && Dr._lmGlLost === false && tResets === 2 && sResets === 1 && (Pr.rawGl as unknown) === true && (Pr.food![0].S as { ver?: number }).ver === -1;
    Dr._lmPixi = { state: 'ready', canvas: el('canvas'), parts: [] };
    evL.webglcontextlost({ preventDefault() { prevDef++; } });
    const staleIgnored = prevDef === 1 && Dr._lmPixi.lost !== true;
    check('PX-CONTEXT-RECOVERY: poll loss, deduped lost events, premature/failing restore safety, and stale-renderer guard pass',
        silentLost && dupLostOk && prematureOk && throwRestoreOk && healthyRestoreOk && staleIgnored,
        JSON.stringify({ silentLost, dupLostOk, prematureOk, throwRestoreOk, healthyRestoreOk, staleIgnored }));
}

/* Resource lifecycle fault injection: no live server or GPU driver required. */
{
    const p = page('', makeStorage()), D = p.dr;
    const c = el('canvas');
    c.removeEventListener = (name: string, fn: (ev: unknown) => void) => { c.listeners[name] = (c.listeners[name] || []).filter((f) => f !== fn); };
    const link = (_p?: unknown) => {};
    const gl: Record<string, unknown> = { linkProgram: link, isContextLost: () => false, getProgramParameter: () => false, getProgramInfoLog: () => 'fixture' };
    const P: PixiStateMock = { canvas: c, gl, state: 'ready', lost: false, parts: [] };
    D._lmPixi = P;
    D._lmPixiLossWatch(P); D._lmPixiLossWatch(P);
    const oldLost = c.listeners.webglcontextlost[0];
    check('retirement: loss watcher is registered once per renderer', c.listeners.webglcontextlost.length === 1 && c.listeners.webglcontextrestored.length === 1);
    D._lmPixiLinkWatch(P);
    const wrapper = gl.linkProgram as (p: unknown) => void, oldUnlink = P.unwatchLink!, oldUnwatch = P.unwatchLoss!;
    P.unwatchLoss!(); P.unwatchLink!();
    oldLost({ preventDefault() { throw Error('obsolete loss'); } }); wrapper({});
    check('retirement: detach both context listeners and restore original link function, obsolete callbacks inert',
        c.listeners.webglcontextlost.length === 0 && c.listeners.webglcontextrestored.length === 0 && gl.linkProgram === link && !P.lost && !P.linkFail);
    D._lmPixiLossWatch(P); D._lmPixiLinkWatch(P);
    const newUnwatch = P.unwatchLoss, newUnlink = P.unwatchLink;
    oldUnwatch(); oldUnlink(); oldLost({ preventDefault() { throw Error('obsolete loss'); } }); wrapper({});
    check('retirement: old disposers cannot detach a reinstalled listener or link wrapper on the same state',
        P.unwatchLoss === newUnwatch && P.unwatchLink === newUnlink && !P.lost && !P.linkFail);
    P.unwatchLoss!();
    const foreign = () => {}; gl.linkProgram = foreign; P.unwatchLink!();
    check('retirement: externally replaced link wrapper is not overwritten', gl.linkProgram === foreign);
    let freed = 0;
    const source = { destroyed: false, destroy() { this.destroyed = true; freed++; } };
    const B = { canvas: c, src: source, tex: { destroy() { throw Error('fixture'); } }, sprite: { destroyed: false, destroy() { this.destroyed = true; } } };
    D._lmPixiBridgeFree(B); D._lmPixiBridgeFree(B);
    check('retirement: bridge cleanup releases source after texture destruction throws, once', freed === 1 && B.canvas === null && B.sprite === null && B.src === null);
    const canvas = { width: 64, height: 64 }, slotSource = { destroyed: false, destroy() { this.destroyed = true; freed++; } };
    const S = { canvas, src: slotSource, sprite: { texture: { destroy() { throw Error('fixture'); } }, destroyed: false, destroy() { this.destroyed = true; } }, used: true };
    D._lmPixiSlotFree(S); D._lmPixiSlotFree(S);
    check('retirement: slot cleanup releases source and backing store after texture failure', freed === 2 && canvas.width === 0 && canvas.height === 0 && S.canvas === null && !S.used);
    const made: Array<{ destroyed?: boolean }> = [];
    class TextureSource2370 { destroyed?: boolean; constructor() { made.push(this); } destroy() { this.destroyed = true; } }
    p.win.PIXI = { TextureSource: TextureSource2370 };
    P.renderer = { render() { }, resize() { }, texture: { getGlSource() { throw Error('allocation fixture'); } } };
    let rejected = false; try { D._lmPixiTexArray(1, 1, 1); } catch (_e) { rejected = true; }
    check('allocation: failed Pixi texture source creation path releases source', rejected && !!made[0].destroyed && (P.rawGl as unknown) === true);
    (P.renderer.texture as { getGlSource: () => unknown }).getGlSource = () => ({ texture: null });
    rejected = false; try { D._lmPixiTexArray(1, 1, 1); } catch (_e) { rejected = true; }
    check('allocation: missing GPU handle releases created source', rejected && !!made[1].destroyed);
}
{
    const Ds = vm.runInNewContext('({' + [method(pgl, '_lmSkinGl'), ...['_lmGlSkinArrayMake', '_lmGlSkinRelease', '_lmSkinBankAdd', '_lmSkinBankCan'].map((n) => method(shaders, n)), ...RAWGL].join(',') + '})',
        { lmSkinLayersNew: (n: number) => ({ max: n }), WeakMap }) as TMock & { _lmSkinBankAdd(): boolean; _lmSkinBankNo?: boolean };
    let failure = true;
    const destroyed: unknown[] = [], binds: unknown[] = [];
    const gl = { TEXTURE_2D_ARRAY: 1, createTexture() { return {}; }, bindTexture(_t: unknown, x: unknown) { binds.push(x); }, texStorage3D() {}, texParameteri() { if (failure) throw Error('fixture'); },
        deleteTexture(x: unknown) { destroyed.push(x); }, isContextLost: () => false };
    /* the arrays are texture array sources of PixiJS (_lmPixiTexArray) on its raw context */
    Ds._lmPixi = { skins: true, lost: false, gl, canvas: el('canvas'), parts: [] };
    Ds._lmPixiTexArray = () => { const src = { destroy() { destroyed.push(src); } }; return { src, tex: {} }; };
    let rejected = false; try { Ds._lmGlSkinArrayMake(gl); } catch (_e) { rejected = true; }
    check('allocation: first-bank failure releases its source and leaves ownership unpublished', rejected && destroyed.length === 1 && !Ds.glSkinArray && binds[binds.length - 1] === null);
    failure = false; Ds._lmGlSkinArrayMake(gl); const first = Ds.glSkinArray;
    failure = true;
    check('allocation: second-bank failure preserves first bank and releases the failed source', !Ds._lmSkinBankAdd() && Ds.glSkinArray === first && !Ds.glSkinArray2 && destroyed.length === 2 && binds[binds.length - 1] === null);
    const bankOffAfterFailure = !!Ds._lmSkinBankNo;
    /* PX-30: a context lost during the allocation does not keep the second bank off for later generations */
    Ds._lmSkinBankNo = false;
    let lostCalls = 0;
    gl.isContextLost = () => ++lostCalls > 1;
    const lostRejected = !Ds._lmSkinBankAdd();
    gl.isContextLost = () => false;
    check('PX-30: a real second-bank failure keeps it off; a failure on a context lost meanwhile does not', bankOffAfterFailure && lostRejected && !Ds._lmSkinBankNo && !Ds.glSkinArray2);
    Ds._lmGlSkinRelease!();
    Ds._lmSkinBankNo = false;
    const sources: Array<{ destroyed?: boolean }> = [];
    Ds._lmPixiTexArray = () => { const src = { destroyed: false, destroy() { this.destroyed = true; } }; sources.push(src); return { src, tex: {} }; };
    failure = false; Ds._lmGlSkinArrayMake(gl);
    failure = true;
    check('allocation: failed Pixi second bank releases only its new source', !Ds._lmSkinBankAdd() && !!sources[1].destroyed && !sources[0].destroyed && Ds._lmSkinSrc![1] === null);
    let firstFreed = false;
    Ds._lmSkinSrc = [{ destroy() { firstFreed = true; } }, { destroy() { throw Error('fixture'); } }];
    Ds._lmGlSkinRelease!();
    check('retirement: one failing source destructor cannot prevent releasing the other bank and maps', firstFreed && Ds._lmSkinSrc === null && Ds.glSkinArray === null && Ds.glSkinArray2 === null && Ds._glSkinLayers === null);
}

/* PX-45..49 + PX-18B + PX-34/38/40/15A/15B regression checks */
{
    const pb = page('?renderer=pixi', makeStorage()), Db = pb.dr;
    vm.runInContext(
        'var lmClockMs = function(){ return 0; }, lmTextAtlasFree = function(al, sl){ if (sl) sl.freed = true; };' +
        'window._lmMergeDescriptors(window.drawRender, {' + [
            method(shapes, '_lmTextCached'),
            method(pgl, '_lmTextGl'),
            ...RAWGL,
            method(text, '_lmTextAtlasBank'),
            method(text, '_lmTextAtlasBankOf'),
            method(text, '_lmTextStageFlush'),
            method(text, '_lmTextStageQuarantine'),
            method(text, '_lmTextRecoverStage'),
            method(land, '_lmFoodInst')
        ].map((s) => s.replace(/,\s*$/, '')).join(',\n') + '});',
        pb.ctx
    );

    /* PX-46 + PX-47: premul text skips straight stage; failed store never caches zombie entry */
    const stageArgs: boolean[] = [];
    Db.glTextCache = new Map();
    Db._lmTextAtlasGet = () => ({ stage: true });
    Db._lmTextBatchOn = true;
    Db._lmRasterText = (_t: unknown, _f: unknown, _fill: unknown, _sc: unknown, _sw: unknown, st: unknown) => { stageArgs.push(!!st); return [16, 16]; };
    Db._lmTextStore = () => false;
    const missPremul = Db._lmTextCached('pm', null, 'Hi', '10px sans-serif', '#fff', null, 0, true);
    const missStraight = Db._lmTextCached('st', null, 'Hi', '10px sans-serif', '#fff', null, 0, false);
    check('PX-46/47: premul bypasses straight stage and failed _lmTextStore publishes nothing',
        missPremul === null && missStraight === null && stageArgs[0] === false && stageArgs[1] === true && (Db.glTextCache as Map<unknown, unknown>).size === 0,
        JSON.stringify({ stageArgs, size: (Db.glTextCache as Map<unknown, unknown>).size }));

    /* PX-48 + PX-49: transactional atlas bank + quarantine & recovery */
    let delTex = 0;
    const mockGl: {
        TEXTURE1: number; TEXTURE0: number; TEXTURE_2D: number; TEXTURE_2D_ARRAY: number; READ_FRAMEBUFFER: number; COLOR_ATTACHMENT0: number;
        RGBA: number; UNSIGNED_BYTE: number; RGBA8: number; NEAREST: number; LINEAR: number; CLAMP_TO_EDGE: number;
        TEXTURE_MIN_FILTER: number; TEXTURE_MAG_FILTER: number; TEXTURE_WRAP_S: number; TEXTURE_WRAP_T: number;
        UNPACK_PREMULTIPLY_ALPHA_WEBGL: number;
        activeTexture(): void; bindTexture(): void; texStorage3D(): void;
        texParameteri(): void; createTexture: () => { id: string }; deleteTexture: () => void;
        isContextLost: () => boolean;
        createFramebuffer?: () => unknown; texImage2D?: () => void;
    } = {
        TEXTURE1: 1, TEXTURE0: 0, TEXTURE_2D: 2, TEXTURE_2D_ARRAY: 3, READ_FRAMEBUFFER: 4, COLOR_ATTACHMENT0: 5,
        RGBA: 6, UNSIGNED_BYTE: 7, RGBA8: 8, NEAREST: 9, LINEAR: 10, CLAMP_TO_EDGE: 11,
        TEXTURE_MIN_FILTER: 12, TEXTURE_MAG_FILTER: 13, TEXTURE_WRAP_S: 14, TEXTURE_WRAP_T: 15,
        UNPACK_PREMULTIPLY_ALPHA_WEBGL: 16,
        activeTexture() {}, bindTexture() {}, texStorage3D() { throw new Error('oom'); },
        texParameteri() {}, createTexture: () => ({ id: 't' }), deleteTexture: () => { delTex++; },
        isContextLost: () => false
    };
    /* the atlas banks are texture array sources of PixiJS (_lmPixiTexArray) on its raw context; the
     * allocation fails at its first parameter (out of memory) */
    Db._lmPixi = { text: true, lost: false, gl: mockGl } as unknown as PixiStateMock;
    Db._lmPixiTexArray = () => ({ src: { destroy() { delTex++; } }, tex: { id: 'bank' } });
    const texParam = mockGl.texParameteri;
    mockGl.texParameteri = () => { throw new Error('oom'); };
    Db.glTextAtlasBanks = 4;
    const atl: { gl: typeof mockGl; layers: number; w: number; h: number; banks: Array<Record<string, unknown>>; code: number[]; alloc: Record<string, unknown>; stage?: Record<string, unknown> } = { gl: mockGl, layers: 1, w: 2048, h: 1024, banks: [{ start: 0, n: 1, tex: {} }], code: [0], alloc: { maxPages: 4, pages: [{}], freed: 0 } };
    const bankOk = Db._lmTextAtlasBank(atl, 2);
    mockGl.texParameteri = texParam;
    check('PX-48/49: failed bank allocation cleans candidate without mutating atlas; invalid page returns null',
        bankOk === false && atl.layers === 1 && delTex === 1 && Db._lmTextAtlasBankOf(atl, 5) === null && Db._lmTextAtlasBankOf(atl, 0) === atl.banks[0]);

    /* PX-49 stage quarantine & recover */
    let freedSlots = 0;
    const fakeSlot = { page: 0, x: 0, y: 0, freed: false };
    Db._lmTextAtlas = atl;
    Db._textCanvas = null;
    Db._lmTextStageBad = null;
    const px49 = { frameN: 7, textBadFrame: -1 } as unknown as PixiStateMock;
    Db._lmPixi = px49;
    Db.gl = null;
    px49.text = true; px49.lost = false; px49.gl = mockGl;
    atl.gl = mockGl;
    atl.stage = { canvas: { width: 64, height: 64 }, tex: null, fb: null, x: 0, y: 0, rowH: 10, w: 10, n: 1, list: [{ slot: fakeSlot, x: 0, y: 0, w: 10, h: 10 }] };
    mockGl.createFramebuffer = () => null;
    mockGl.texImage2D = () => {};
    let threw = false;
    try { Db._lmTextStageFlush(); } catch (_e: unknown) { threw = true; }
    const stageBad = Db._lmTextStageBad as { slots: Set<unknown> } | null;
    const quarantined = threw && stageBad && stageBad.slots.has(fakeSlot) && px49.textBadFrame === 7;
    Db._lmTextRelease = (e: unknown) => { const e0 = e as { slot: unknown }; if (e0.slot) freedSlots++; e0.slot = null; };
    Db.glTextCache = new Map([['q', { atlas: atl, slot: fakeSlot, bytes: 64, w: 4, h: 4, frame: 1, tex: null }]]);
    Db._lmTextBytes = 64;
    Db._lmTextRecoverStage();
    check('PX-49: stage flush failure quarantines slots and recovers cleanly on next frame',
        quarantined && !Db._lmTextStageBad && Db.glTextCache.size === 0 && Db._lmTextBytes === 0 && freedSlots === 1);

    /* PX-18B: deferred retire during prepare, immediate outside prepare */
    let destroyed = 0;
    const src1 = { destroyed: false, destroy() { destroyed++; this.destroyed = true; } };
    const src2 = { destroyed: false, destroy() { destroyed++; this.destroyed = true; } };
    Db._lmGlGen = 3;
    const px18 = { frameN: 5, textOwnPreparing: true, textOwnRetire: [] as unknown[] } as unknown as PixiStateMock;
    Db._lmPixi = px18;
    Db._lmTextOwnFree({ pxSrc: src1, pxGen: 3, pxPinned: 5, tex: {} });
    const deferOk = destroyed === 0 && px18.textOwnRetire!.length === 1;
    Db._lmPixiOwnRetire(px18);
    px18.textOwnPreparing = false;
    Db._lmTextOwnFree({ pxSrc: src2, pxGen: 3, pxPinned: 5, tex: {} });
    check('PX-18B: standalone Pixi sources defer retire during active prepare and destroy immediately when idle or retired',
        deferOk && destroyed === 2 && px18.textOwnRetire!.length === 0);

    /* PX-34 non-preculled G===1 food fast path */
    const Tfood = {
        n: 4, visibleOnly: false,
        px: new Float64Array([0, 500, 10, 20]), py: new Float64Array([0, 0, 10, -20]),
        pr: new Float32Array([5, 5, 6, 7]), pg: new Int32Array([0, 0, 0, 0]),
        cols: [[0.25, 0.5, 0.75, 1]]
    };
    const Sf: { ver: number; n: number; data: Float32Array | Float64Array | null } = { ver: 1, n: 0, data: null };
    const fn = Db._lmFoodInst(Tfood, Sf, -100, -100, 100, 100);
    check('PX-34: single-colour non-preculled food packs visible instances cleanly',
        fn === 3 && Sf.data![0] === 0 && Sf.data![7] === 10 && Sf.data![14] === 20 && Sf.data![3] === 0.25);

    /* PX-38 / PX-40: lazy circle materialization and closed continuation */
    interface LazyCtxMock extends ElCtxMock {
        _cur: { lazyN: number; circ: unknown; closed?: boolean; s: number; e: number };
        _pn: number;
        _p: Float64Array | number[];
        _subN: number;
        beginPath(): void;
        arc(...a: unknown[]): void;
        quadraticCurveTo(...a: unknown[]): void;
        moveTo(...a: unknown[]): void;
        lineTo(...a: unknown[]): void;
        closePath(): void;
    }
    const ctx = new (Db._lmPixiCtxClass())(Db, 0) as LazyCtxMock;
    ctx.beginPath(); ctx.arc(100, 200, 50, 0, Math.PI * 2, false);
    const lazySet = ctx._cur && ctx._cur.lazyN > 0 && ctx._cur.circ && ctx._pn === ctx._cur.e;
    ctx.quadraticCurveTo(120, 210, 140, 220);
    const materializedOk = ctx._cur.lazyN === 0 && Number.isFinite(ctx._p[ctx._cur.s]);
    ctx.beginPath(); ctx.moveTo(10, 20); ctx.lineTo(30, 20); ctx.lineTo(20, 40); ctx.closePath();
    ctx.quadraticCurveTo(50, 60, 70, 80);
    const resumedClosedOk = ctx._subN === 2 && !ctx._cur.closed && ctx._p[ctx._cur.s] === 10 && ctx._p[ctx._cur.s + 1] === 20;
    check('PX-38/PX-40: lazy circles reserve indices until polygon consumers and closed curve resumes at subpath start',
        lazySet && materializedOk && resumedClosedOk);

    /* PX-15A / PX-15B source guards + runtime ink-owner gate */
    const landSrc = R('LMexpress/engine/core/render/render-pixi-land-pack.js');
    const cellSrc = R('LMexpress/engine/core/render/render-pixi-cell-pack.js');
    check('PX-15A/15B: _lmFoodGpuOk checks ink owner for waves/BR and early raw-map video veto removed',
        /!ink\._lmPxInk \|\| ink\._lmPxInkOwner !== P/.test(landSrc) && !/_vsUrl/.test(cellSrc));

    /* PX-41..44 + PX-18C + PX-19: native video layer, ownership, purge, raw GPU put, jelly sentinel */
    const shSrc = shadersSrc + R('LMexpress/engine/core/render/render-pixi-skin-upload.js');
    const cSrc = R('LMexpress/engine/core/render/render-pixi-cell-pack.js');
    vm.runInContext(
        'var lmClockMs = function(){ return 1000; }, checkVideos = function(){ return true; }, _lmVideoSkins = { frameClock: function(u, v){ return v._clk || null; } };' +
        'window.videoSkinPlayer = window.videoSkinPlayer || {}; window.legendmod = { gameMode: ":ffa" };' +
        'var lmSkinLayerPick = window.lmSkinLayerPick = function(){ return 2; };' +
        'var lmSkinLayersGrow = window.lmSkinLayersGrow = function(){};' +
        'var lmSkinLayersNew = window.lmSkinLayersNew = function(m){ return { max: m, next: 0, used: [], owner: new Array(m).fill(null) }; };' +
        'var lmSkinLayerTake = window.lmSkinLayerTake = function(st, l, o){ var old = st.owner[l]; st.owner[l] = o; return old; };' +
        'var lmSkinLayerTouch = window.lmSkinLayerTouch = function(){};' +
        'window._lmMergeDescriptors(window.drawRender, {' + [
            method(shSrc, '_lmSkinLayerOwned'),
            method(shSrc, '_lmSkinLayerStore'),
            method(shSrc, '_lmSkinLayers'),
            method(shSrc, '_lmPixiVideoCan'),
            method(shSrc, '_lmVideoCrop'),
            method(shSrc, '_lmPixiVideoQuality'),
            method(shSrc, '_lmPixiVideoLayer'),
            method(shSrc, '_lmVideoJobCurrent'),
            method(shSrc, '_lmUploadVideoJob'),
            method(shSrc, '_lmDropSkinJob'),
            method(shSrc, '_lmSkinPurge'),
            method(shSrc, '_lmSkinStale')
        ].map((s) => s.replace(/,\s*$/, '')).join(',\n') + '});',
        pb.ctx
    );
    Db.gl = null;
    Db._lmGlGen = 4;
    Db._glSkinFrame = 10;
    Db.glSkinArray = { id: 'arr' };
    Db._lmSkinPut = {};
    Db._lmPixi = { state: 'ready', lost: false, skins: true } as unknown as PixiStateMock;
    Db._lmPixiActive = () => true;
    Db._lmScheduleSkinUploads = () => {};
    pb.ctx.defaultmapsettings = { videoSkins: true, jellyPhisycs: false, videoDestorted: true };
    const vidEl = { readyState: 3, seeking: false, videoWidth: 1920, videoHeight: 1080, currentSrc: 'clip.mp4', currentTime: 1.5, _clk: { presented: true, serial: 5 } };
    pb.ctx.window.videoSkinPlayer!['clip.mp4'] = vidEl;
    Db._lmSkinReady = [];
    const reqLayer1 = Db._lmPixiVideoLayer('clip.mp4', { targetNick: 'v1' }, false);
    const reqLayer2 = Db._lmPixiVideoLayer('clip.mp4', { targetNick: 'v1' }, false);
    const cropOut = new Float64Array(4);
    Db._lmVideoCrop(1920, 1080, true, cropOut);
    Db.glSkinMap = { 'clip.mp4': 2 };
    Db.glSkinNodeMap = new WeakMap([[vidEl, 2]]);
    Db._lmSkinLayerStore(2, vidEl, ['clip.mp4']);
    const ownsClip = Db._lmSkinLayerOwned(2, vidEl, 'clip.mp4');
    const ownsOther = Db._lmSkinLayerOwned(2, vidEl, 'other.mp4');
    check('PX-41/18C: native video deduplicates queued job, computes centered cover crop, and checks allocator ownership',
        reqLayer1 === -1 && reqLayer2 === -1 && Db._lmSkinReady.length === 1 && cropOut[0] === 420 && cropOut[2] === 1080 &&
        ownsClip && !ownsOther && /bool video = v_skinAlpha == -2\.0;/.test(cSrc));
    Db._lmGlGen = 5;
    Db._lmSkinPurge(Db._lmSkinReady);
    check('PX-43: _lmSkinPurge evicts old-generation pending video job immediately', Db._lmSkinReady.length === 0);
    /* #74 freshness: a layer kept by its clock's serial alone could stay on an old picture. With the
     * serial unchanged, a changed (or fallen) net playback count of a file video (total less dropped
     * frames, read once per element and frame) refreshes it; the count is sampled before the picture
     * is taken and kept only after a successful upload. #74 NV-V1: a cell wider on screen than the
     * 512 px layer declines it (its ordered slot draws the video at full resolution) */
    {
        type Pq = { totalVideoFrames: number; droppedVideoFrames: number };
        let q: Pq | null = { totalVideoFrames: 10, droppedVideoFrames: 2 }, qReads = 0, putOk = true;
        const fv = { readyState: 3, seeking: false, videoWidth: 640, videoHeight: 480, currentSrc: 'fresh.mp4', currentTime: 1, _clk: { presented: true, serial: 7 },
            srcObject: null as unknown, getVideoPlaybackQuality(): Pq { qReads++; if (!q) throw new Error('no counters'); return q; } };
        pb.ctx.window.videoSkinPlayer!['fresh.mp4'] = fv;
        const puts: number[] = [];
        Object.assign(Db, {
            _lmGlGen: 6, _glSkinFrame: 20, _lmSkinReady: [], scale: 1, dpr: 1,
            _lmPixiVideoSized: () => ({ width: 512, height: 512 }), _lmSkinLayerFree: () => 3,
            _lmSkinGpuPut: (_c: unknown, layer: number) => { puts.push(layer); return putOk; },
            _lmSkinGl: () => ({ isContextLost: () => false })
        });
        const cell = { targetNick: 'f', size: 50 };
        const ask = (c: unknown = cell): number => Db._lmPixiVideoLayer('fresh.mp4', c, false) as number;
        const queued = (): number => (Db._lmSkinReady as unknown[]).length;
        const upload = (): void => { const j = (Db._lmSkinReady as unknown[]).shift(); if (j) Db._lmUploadVideoJob(j); };
        const entry = (): { quality?: number | null; valid: boolean } => (Db._lmPixi as unknown as { videoLayers: WeakMap<object, { quality?: number | null; valid: boolean }> }).videoLayers.get(fv)!;
        const next = (): void => { Db._glSkinFrame = (Db._glSkinFrame as number) + 1; };
        const r: Record<string, unknown> = {};
        r.first = ask(); upload();
        r.firstPut = puts.join() + ' q' + entry().quality + ' reads' + qReads;
        r.same = ask() + ' ' + ask() + ' queued' + queued() + ' reads' + qReads;
        next(); q = { totalVideoFrames: 12, droppedVideoFrames: 4 };
        r.dropOnly = ask() + ' queued' + queued();
        next(); q = { totalVideoFrames: 14, droppedVideoFrames: 4 };
        r.changed = ask() + ' queued' + queued(); upload();
        r.changedPut = puts.join() + ' q' + entry().quality;
        next(); q = { totalVideoFrames: 5, droppedVideoFrames: 1 }; putOk = false;
        r.fell = ask() + ' queued' + queued(); upload();
        r.failed = puts.length + ' q' + entry().quality + ' valid' + entry().valid;
        vm.runInContext('lmClockMs = function(){ return 2500; };', pb.ctx);
        next(); putOk = true;
        r.retry = ask() + ' queued' + queued(); upload();
        r.retried = puts.length + ' q' + entry().quality + ' valid' + entry().valid;
        next(); q = null;
        r.unknown = ask() + ' queued' + queued();
        next(); fv.srcObject = {}; q = { totalVideoFrames: 100, droppedVideoFrames: 0 };
        r.stream = ask() + ' queued' + queued() + ' ' + Db._lmPixiVideoQuality(fv);
        fv.srcObject = null;
        const qv = (o: unknown): unknown => Db._lmPixiVideoQuality({ srcObject: null, getVideoPlaybackQuality: () => o });
        r.invalid = [qv({ totalVideoFrames: NaN, droppedVideoFrames: 0 }), qv({ totalVideoFrames: 1, droppedVideoFrames: 2 }), qv({ totalVideoFrames: 2.5, droppedVideoFrames: 0 }),
            qv(null), Db._lmPixiVideoQuality({ srcObject: null }), qv({ totalVideoFrames: 9, droppedVideoFrames: 9 })].join();
        q = { totalVideoFrames: 100, droppedVideoFrames: 96 };
        next();
        const big = { targetNick: 'f', size: 300 }, mid = { targetNick: 'f', size: 200 };
        r.big = ask(big) + ' queued' + queued();
        Db.dpr = 0.5;
        r.bigLowDpr = ask(big);
        Db.dpr = 2;
        r.midDpr2 = ask(mid) + ' ' + ask(cell);
        Db.dpr = 1;
        vm.runInContext('lmClockMs = function(){ return 1000; };', pb.ctx);
        delete pb.ctx.window.videoSkinPlayer!['fresh.mp4'];
        const got = JSON.stringify(r);
        check('freshness: same serial, same net count: the layer is kept, the count read once per element and frame (the upload sampled it before)',
            r.first === -1 && r.firstPut === '3 q8 reads1' && r.same === '3 3 queued0 reads2', got);
        check('freshness: dropped frames alone (net unchanged) keep the layer; a changed net count with the same serial refreshes it (upload, count kept)',
            r.dropOnly === '3 queued0' && r.changed === '3 queued1' && r.changedPut === '3,3 q10', got);
        check('freshness: a fallen count refreshes too; a failed upload publishes no count (entry retired), the retry does',
            r.fell === '3 queued1' && r.failed === '3 q10 validfalse' && r.retry === '-1 queued1' && r.retried === '4 q4 validtrue', got);
        check('freshness: no counters (throwing), a stream (srcObject) or invalid counters give no hint and keep the layer',
            r.unknown === '3 queued0' && r.stream === '3 queued0 null' && r.invalid === ',,,,,0', got);
        check('NV-V1: a cell wider on screen than glSkinTexSize (2 size x scale x DPR > 512) declines the video layer (no upload queued); a smaller one keeps it',
            r.big === '-1 queued0' && r.bigLowDpr === 3 && r.midDpr2 === '-1 3', got);
    }

    /* PX-15B (G1/G2 + PX-21) & PX-15B (F1) & PX-35 (ghost rect & analytic vs union mask + raster fallback) */
    const pfx = page('?renderer=pixi', makeStorage()), Dfx = pfx.dr;
    const fxRaw = R('LMexpress/engine/core/render/render-pixi-fx.js');
    vm.runInContext(
        'var _EAT_PULSE_MAGNITUDE = .08; var defaultSettings = { bordersColor: "#ff0000", borderGlowColor: "#00ff00", borderGlowSize: 15, foodSize: 5, cellShadowBlur: 100 };' +
        'var defaultmapsettings = { cellContours: false, showCellShadows: false, multiBoxShadow: false };' +
        'var window = window || globalThis; window.legendmod = { isLegendWorld: false, _isReplay: false };' +
        'function lmSkinsShown() { return false; } function lmMbShadowColor(a) { return a.glow || null; } function lmBodyColorOverride() { return ""; } function lmColorInt() { return 1; }' +
        'window._lmMergeDescriptors(window.drawRender, {' + [
            method(ROV(), '_lmPixiRgba'),
            method(ROV(), '_lmPixiCtxClass'),
            method(ROV(), '_lmPixiInstallPath'),
            method(ROV(), '_lmPixiInstallDraw'),
            method(ROV(), '_lmPixiInstallAdapters'),
            method(fxRaw, '_lmPixiInstallGhost'),
            method(ROV(), '_lmBorderStrips'),
            method(ROV(), '_lmPixiBorderCtx'),
            method(ROV(), '_lmPixiRemovedCtx'),
            method(shadersSrc, '_lmPixiRemovedReserve'),
            method(shadersSrc, '_lmPixiRemovedGraphic'),
            method(shadersSrc, '_lmPixiRemovedVideoFrame'),
            method(shadersSrc, '_lmPixiRemovedRawRevision'),
            method(shadersSrc, '_lmPixiRemovedHue'),
            method(shadersSrc, '_lmGlslAlphaBlur'),
            method(shadersSrc, '_lmPixiRemovedGlowOwner'),
            method(shadersSrc, '_lmPixiRemovedGlowPass'),
            method(shadersSrc, '_lmPixiRemovedGlowFilters'),
            method(shadersSrc, '_lmPixiPolygonShadowPlan'),
            method(shadersSrc, '_lmPixiRemovedVirusShadowPair'),
            method(shadersSrc, '_lmPixiPolygonShadowMark'),
            method(shadersSrc, '_lmPixiPolygonShadowRollback'),
            method(shadersSrc, '_lmPixiShadowSlotReserve'),
            method(shadersSrc, '_lmPixiPolygonShadowReserve'),
            method(shadersSrc, '_lmPixiPolygonShadowDraw'),
            method(shadersSrc, '_lmPixiRemovedGlowReserve'),
            method(shadersSrc, '_lmPixiRemovedSpecial'),
            method(ROV(), '_lmPixiRemovedShadowSpec'),
            method(ROV(), '_lmRemovedPaintRadiusBound'),
            method(ROV(), '_lmRemovedShadowCost'),
            method(shadersSrc, '_lmPixiBigTexSweep'),
            method(ROV(), '_lmGhostMaskRect'),
            method(fxRaw, '_lmPixiGhostRaster'),
            method(fxRaw, '_lmPixiGhostMaskQueue')
        ].map((s) => s.replace(/,\s*$/, '')).join(',\n') + '});',
        pfx.ctx
    );
    const bOut = new Float64Array(16);
    const nBig = Dfx._lmBorderStrips(-500, -500, 500, 500, 10, bOut);
    const nOverlap = Dfx._lmBorderStrips(0, 0, 100, 100, 50, bOut);
    check('PX-15B G1/G2: _lmBorderStrips packs 4 non-overlapping strips or 1 collapsed rect', nBig === 4 && nOverlap === 1 && /lmRectBlurAxis/.test(shadersSrc));

    Dfx.scale = 1; Dfx.camX = 0; Dfx.camY = 0;
    Dfx.canvasWidth = 1600; Dfx.canvasHeight = 900;
    Dfx._lmPixi = { fxOk: true, fxProg: { bglow: {} }, ink: 0, canvas: { width: 1600, height: 900 } as ElNode, frameN: 2, layers: {} } as unknown as PixiStateMock;
    Dfx._lmPixiActive = () => true;
    Dfx._lmPaintBodyColor = (a: { color?: unknown; _lmFadeLook?: { bodyColor?: unknown } }) => a._lmFadeLook ? a._lmFadeLook.bodyColor || a.color : a.color;
    Dfx._lmPaintOppColor = (a: { oppColor?: unknown }) => a.oppColor || null;
    interface RemovedLookMock {
        node?: unknown;
        skinSprite?: { src: unknown; slot: number };
        skinMask?: unknown;
        video?: unknown;
        videoMask?: unknown;
        bodySprite?: { src: unknown };
        virus?: boolean;
        glow?: { blur: number; ox: number };
        mark?: unknown;
        markSprite?: { src: unknown };
        badge?: unknown;
        badgeSprite?: { src: unknown };
        skinPrepared?: boolean;
        special?: Map<string, { img: unknown }>;
        skinGlow?: { sp: { src: unknown } };
        virusFill?: unknown;
        virusStroke?: { _lmVirusAlpha: { options: Record<string, unknown> } };
        polygonShadow?: { shape: unknown };
        polygonFillShadow?: { shape: unknown };
        [k: string]: unknown;
    }
    interface RemovedLayerCtxMock {
        id: string;
        L: { spriteN: number; virusGraphicN: number; virusGraphics: unknown[]; [k: string]: unknown };
        _removedLooks: Map<unknown, RemovedLookMock>;
        _removedShadow: { blur: number; ox: number } | null;
        _lmRemovedDone(): void;
    }
    const removedLayerCtx = { id: 'under' } as RemovedLayerCtxMock;
    const gate16 = Dfx._lmPixiIdentityCtx!, ctx16: { m: number[]; globalCompositeOperation: string; filter: string; _clip?: boolean } = { m: [1, 0, 0, 1, 0, 0], globalCompositeOperation: 'source-over', filter: 'none' };
    Dfx._lmPixiCtxFor = () => ctx16;
    check('B16 typed identity gate: unchanged identity source-over context admitted', gate16.call(Dfx, 3) === ctx16);
    ctx16.m[4] = 1;
    const transform16 = gate16.call(Dfx, 3) === null; ctx16.m[4] = 0; ctx16._clip = true;
    const clip16 = gate16.call(Dfx, 3) === null; ctx16._clip = false; ctx16.filter = 'blur(1px)';
    const filter16 = gate16.call(Dfx, 3) === null; ctx16.filter = 'none'; ctx16.globalCompositeOperation = 'multiply';
    const composite16 = gate16.call(Dfx, 3) === null; ctx16.globalCompositeOperation = 'source-over'; Dfx._lmPixi!.ink = 1;
    const ink16 = gate16.call(Dfx, 3) === null; Dfx._lmPixi!.ink = 0;
    check('B16 typed identity gate: transform, clip, filter, composite and prior ink reject', transform16 && clip16 && filter16 && composite16 && ink16);
    Dfx._lmPixiIdentityCtx = (k: unknown) => k === 1 ? { _dash: [], lineCap: 'butt', shadowOffsetX: 0, shadowOffsetY: 0 } : k === 3 ? removedLayerCtx : null;
    Dfx._lmPixiRgba = (c: unknown) => (typeof c === 'string' && c.startsWith('#')) ? [1, 0, 0, 1] : null;
    const bCtxOk = Dfx._lmPixiBorderCtx(-5000, -5000, 5000, 5000, '#ff0000', 20);
    vm.runInContext('defaultSettings.borderGlowSize = 50;', pfx.ctx);
    const bCtxWide = Dfx._lmPixiBorderCtx(-5000, -5000, 5000, 5000, '#ff0000', 20);
    vm.runInContext('defaultSettings.borderGlowSize = 40;', pfx.ctx);
    const bCtxMax = Dfx._lmPixiBorderCtx(-5000, -5000, 5000, 5000, '#ff0000', 20);
    vm.runInContext('defaultSettings.borderGlowSize = 15;', pfx.ctx);
    check('PX-15B: theme maximum 40px border is native, imported wide border retains fallback', bCtxWide === null && !!bCtxMax);
    pfx.ctx.window.legendmod!.isLegendWorld = true;
    Dfx.isLegendWorldMapDeformationVisible = () => true;
    const bCtxDeform = Dfx._lmPixiBorderCtx(-5000, -5000, 5000, 5000, '#ff0000', 20);
    pfx.ctx.window.legendmod!.isLegendWorld = false;
    const removed = (more?: Record<string, unknown>) => Object.assign({ removed: true, x: 1, y: 2, size: 20, targetSize: 20, nick: '', color: '#ff0000' }, more);
    const route = (...cells: unknown[]) => !!Dfx._lmPixiRemovedCtx(cells);
    check('PX-15B G1/F2: border defers deformed EL; ordinary larger fades and shrink-to-zero are eligible',
        !!bCtxOk && bCtxDeform === null && route(removed()) &&
        route(removed({ size: 90, targetSize: 0, targetNick: 'Enemy' })) &&
        route(removed({ targetSize: 60 })) && !route(removed({ isVirus: true, isFood: true })));
    check('PX-15B: removed fade preflight uses captured body colour and rejects an invalid visible member',
        !route(removed(), removed({ _lmFadeLook: { bodyColor: 'transparent' } })) &&
        route(removed(), removed({ invisible: true, isVirus: true })) &&
        route(removed({ isPlayerCellMulti: true })) && !route(removed({ size: 129 })) &&
        !route(removed({ startSize: 129 })) && !route(removed({ targetSize: NaN })) && !route(removed({ targetX: Infinity })));
    vm.runInContext('lmSkinsShown = function () { return true; };', pfx.ctx);
    check('PX-15B F2: skins on accepts only guaranteed tiny unnamed fades, including food/ejects and zero target',
        route(removed({ isFood: true, targetSize: 0 }), removed({ isEjected: true })) &&
        !route(removed({ size: 39 })) && !route(removed({ startSize: 60 })) &&
        !route(removed({ targetSize: 60 })) && !route(removed({ targetNick: 'Enemy' })) &&
        !route(removed({ nick: 'Old' })) && !route(removed({ isPlayerCell: true })));
    vm.runInContext('lmSkinsShown = function () { return false; }; defaultmapsettings.teammatesInd = true; window.teammatenicks = ["Mate"]; window._lmTeammateNickSet = new Set(window.teammatenicks);', pfx.ctx);
    // The full page fixture now loads the actual typed overlay owner. Exercise
    // the absent-helper branch explicitly rather than depending on a missing file.
    const realMarker16 = Dfx._lmTeammatesIndImage;
    Dfx._lmTeammatesIndImage = undefined;
    check('PX-15B F2: named enemies eligible, missing marker helper rejects mixed list',
        route(removed({ size: 80, targetNick: 'Enemy' })) && !route(removed(), removed({ size: 80, targetNick: 'Mate' })));
    Dfx._lmTeammatesIndImage = realMarker16;
    vm.runInContext('defaultmapsettings.teammatesInd = false; defaultmapsettings.showCellShadows = true; defaultmapsettings.multiBoxShadow = true;', pfx.ctx);
    check('PX-15B F2: enabled shadows do not disqualify food/ejects with no shadow draw',
        route(removed({ isFood: true }), removed({ isEjected: true })) &&
        !route(removed({ isFood: true }), removed()) && route(removed({ isFood: true, size: 70 })));
    vm.runInContext('defaultmapsettings.showCellShadows = false; defaultmapsettings.multiBoxShadow = false;', pfx.ctx);
    Dfx._lmPixi!.canvas.width = 3200;
    check('PX-15B F2: projected radius limit includes physical DPR',
        route(removed({ size: 64 })) && !route(removed({ size: 65 })));
    Dfx._lmPixi!.canvas.width = 1600;

    /* F3 resource admission: the real preflight and resource budget, mocked sprite allocation. */
    removedLayerCtx.L = { spriteN: 7 } as RemovedLayerCtxMock['L'];
    removedLayerCtx._lmRemovedDone = function () { if (this._removedLooks) this._removedLooks.clear(); this._removedShadow = null; };
    interface SkinMock { width: number; height: number; _lmCircle?: boolean; tainted?: boolean; [k: string]: unknown }
    const skinA: SkinMock = { width: 512, height: 512, _lmCircle: true }, skinB: SkinMock = { width: 512, height: 512, _lmCircle: true }, raw: SkinMock = { width: 512, height: 512 };
    let cached: SkinMock | null = skinA, failSrc: unknown = null, lookups = 0;
    pfx.ctx.window.application = { customSkinsCache: {}, getCachedSkin: function () { lookups++; return cached; } };
    vm.runInContext('function lmWorldSkinKey(cell,key){return key;} lmSkinsShown=function(){return true;}; defaultmapsettings.customSkins=true;', pfx.ctx);
    Dfx._lmPixi!.bigTex = new Map();
    Dfx._lmPixiFxSprite = (ly: unknown, src: unknown) => {
        if (src === failSrc) return null;
        const t = { src, slot: (ly as { spriteN: number }).spriteN++ };
        Dfx._lmPixi!.bigTex!.set(src, { at: 0, tex: { destroy() {} } }); return t as unknown as NonNullable<ReturnType<DrawRenderMock['_lmPixiFxSprite']>>;
    };
    Dfx._lmMkClean = (img: unknown) => !(img as SkinMock).tainted;
    Dfx.cellsColored = {};
    Dfx.preDrawCellsColors = (color: unknown) => { const c0 = String(color); Dfx.cellsColored![c0] = { width: 256, height: 256, color: c0 }; };
    const named = (more?: Record<string, unknown>) => removed(Object.assign({ size: 90, targetNick: 'Enemy', lmPaintNormalSkinKey() { return 'static'; } }, more));
    const a3 = named();
    check('PX-15B F3: cached circle skin planned once, sprite reserved without painting',
        route(a3) && lookups === 1 && removedLayerCtx._removedLooks.get(a3)!.node === skinA &&
        removedLayerCtx._removedLooks.get(a3)!.skinSprite!.src === skinA && removedLayerCtx.L.spriteN === 8);
    cached = raw;
    const beforeRaw = removedLayerCtx.L.spriteN;
    const origGraphic = Dfx._lmPixiRemovedGraphic;
    Dfx._lmPixiRemovedGraphic = () => null;
    check('PX-15B F7: raw skin mask allocation failure leaves no plan or consumed sprite slots',
        !route(named()) && removedLayerCtx._removedLooks.size === 0 && removedLayerCtx.L.spriteN === beforeRaw);
    const rawMask = { id: 'mask' };
    Dfx._lmPixiRemovedGraphic = () => rawMask;
    const rawCell = named();
    check('PX-15B F7: raw image reserves its exact texture and native clipping mask',
        route(rawCell) && removedLayerCtx._removedLooks.get(rawCell)!.skinMask === rawMask &&
        removedLayerCtx._removedLooks.get(rawCell)!.skinSprite!.src === raw);
    Dfx._lmPixiRemovedGraphic = origGraphic;
    cached = skinA;
    vm.runInContext('defaultmapsettings.videoSkins=true;', pfx.ctx);
    cached = null;
    check('PX-15B F7: pending video and unsupported visible members reject before allocation',
        !route(named({ lmPaintNormalSkinKey() { return 'clip.mp4'; } })) && !route(named(), removed({ isVirus: true, isFood: true })));
    const readyVid = { tagName: 'VIDEO', videoWidth: 320, videoHeight: 180, readyState: 2, currentTime: 1, seeking: false };
    pfx.ctx.window.videoSkinPlayer = { 'clip.mp4': readyVid };
    Dfx._lmPixiRemovedGraphic = () => rawMask;
    const vc = named({ lmPaintNormalSkinKey() { return 'clip.mp4'; } });
    check('PX-15B F7: ready video reserves original element, not a playback or canvas copy',
        route(vc) && removedLayerCtx._removedLooks.get(vc)!.video === readyVid &&
        removedLayerCtx._removedLooks.get(vc)!.videoMask === rawMask);
    readyVid.seeking = true;
    check('PX-15B F7: seeking video remains on legacy route', !route(vc));
    readyVid.seeking = false;
    Dfx._lmPixiRemovedGraphic = origGraphic;
    delete pfx.ctx.window.videoSkinPlayer;
    vm.runInContext('defaultmapsettings.videoSkins=false;', pfx.ctx);
    cached = skinB; failSrc = skinB;
    const beforeFail = removedLayerCtx.L.spriteN;
    check('PX-15B F3: resource allocation failure rolls reservation slots and lookups back',
        !route(named()) && removedLayerCtx._removedLooks.size === 0 && removedLayerCtx.L.spriteN === beforeFail);
    failSrc = null; cached = null;
    const noSkin = named();
    check('PX-15B F3: pending skin lookup is retained once, ordinary body is not hidden',
        route(noSkin) && removedLayerCtx._removedLooks.get(noSkin)!.skinPrepared && removedLayerCtx._removedLooks.get(noSkin)!.node === null);
    vm.runInContext('lmSkinsShown=function(){return false;}; defaultmapsettings.showCellShadows=false;', pfx.ctx);
    const big = named({ size: 400 });
    check('PX-15B F3: enlarged body uses original colour raster; invalid projected size stays legacy',
        route(big) && removedLayerCtx._removedLooks.get(big)!.bodySprite!.src === Dfx.cellsColored[big.color] && !route(named({ size: 8193 })));
    vm.runInContext('defaultmapsettings.showCellShadows=true; defaultSettings.cellShadowColor="#123456"; defaultSettings.cellShadowBlur=20; defaultSettings.cellShadowOffsetX=13; defaultSettings.cellShadowOffsetY=-7;', pfx.ctx);
    check('PX-15B F3: default cell shadows admitted and bounded',
        route(named()) && removedLayerCtx._removedShadow!.blur === 20 && removedLayerCtx._removedShadow!.ox === 13 && route(big) && !route(named({ size: 513 })));
    vm.runInContext('defaultSettings.cellShadowBlur=100;', pfx.ctx);
    check('PX-15B F10: wide shadows admit stable geometry and reject tiny/shrinking endpoints', route(named({ size: 95, startSize: 95, targetSize: 95 })) && !route(named({ size: 95, targetSize: 0 })) && !route(named({ size: 12 })));
    check('PX-15B F10: expanded shadow coverage budget rejects a dense list', !route(...Array.from({ length: 20 }, () => named({ size: 200, startSize: 200, targetSize: 200 }))));
    vm.runInContext('defaultmapsettings.showCellShadows=false; defaultmapsettings.cellContours=true;', pfx.ctx);
    const beforeContour = removedLayerCtx.L.spriteN;
    check('PX-15B F4: large contour remains analytical and does not reserve a body bitmap',
        route(big) && removedLayerCtx.L.spriteN === beforeContour && !route(named({ size: 503 })));
    Dfx.scale = .04;
    check('PX-15B F4: subpixel contour width remains legacy', !route(named()));
    Dfx.scale = 1;
    vm.runInContext('defaultmapsettings.cellContours=false; defaultmapsettings.multiBoxShadow=true;', pfx.ctx);
    check('PX-15B F4/F9: own and unit death fades route; glow without any image needs no filter',
        route(named({ isPlayerCell: true, _deathSlowMo: true }), named({ isPlayerCellMulti: true, spectator: 2 })) &&
        route(named({ isPlayerCell: true, glow: '#ffffff' })) && !route(named({ _lmOwnProxy: {} })));
    cached = skinA;
    vm.runInContext('lmSkinsShown=function(){return true;};', pfx.ctx);
    const noFilter9 = Dfx._lmPixiRemovedGlowFilters;
    Dfx._lmPixiRemovedGlowFilters = () => null;
    const beforeFilter9 = removedLayerCtx.L.spriteN;
    check('PX-15B F9: real glowing skin without filter capability rejects before ink and rolls back',
        !route(named({ isPlayerCell: true, glow: '#ffffff' })) && removedLayerCtx.L.spriteN === beforeFilter9);
    Dfx._lmPixiRemovedGlowFilters = noFilter9;
    cached = null;
    vm.runInContext('lmSkinsShown=function(){return false;};', pfx.ctx);
    vm.runInContext('defaultmapsettings.multiBoxShadow=false; defaultmapsettings.showCellShadows=true; defaultSettings.cellShadowBlur=20;', pfx.ctx);
    check('PX-15B F4: opponent band shadow bound includes the extra radius',
        route(named({ size: 118, oppColor: '#ff0000' })) && !route(named({ size: 503, oppColor: '#ff0000' })) &&
        !route(named({ oppColor: 'invalid-color' })));
    vm.runInContext('defaultmapsettings.showCellShadows=false;', pfx.ctx);
    /* F5: image reservation is atomic with skins and the rest of the removed list. */
    const badge = { width: 128, height: 128 }, marker: SkinMock = { width: 90, height: 50 }, mate = named({ targetNick: 'Mate' });
    Dfx.indicator = marker; Dfx._lmTeammatesIndImage = () => marker;
    vm.runInContext('defaultmapsettings.teammatesInd=true;', pfx.ctx);
    const beforeMark = removedLayerCtx.L.spriteN;
    check('PX-15B F5: teammate mark has its own prepared image and sprite',
        route(mate) && removedLayerCtx._removedLooks.get(mate)!.mark === marker &&
        removedLayerCtx._removedLooks.get(mate)!.markSprite!.src === marker && removedLayerCtx.L.spriteN === beforeMark + 1);
    marker.tainted = true;
    const beforeTaint = removedLayerCtx.L.spriteN;
    check('PX-15B F5: tainted mark rejects the entire list before drawing',
        !route(named(), mate) && removedLayerCtx._removedLooks.size === 0 && removedLayerCtx.L.spriteN === beforeTaint);
    marker.tainted = false;
    vm.runInContext('lmSkinsShown=function(){return true;}; defaultmapsettings.FBTracking=true;', pfx.ctx);
    cached = skinA;
    let badges = 0; mate.lmFbBadge = () => { badges++; return badge; };
    check('PX-15B F5: skin, badge and mark reserve distinct ordered sprites and one badge lookup',
        route(mate) && badges === 1 && removedLayerCtx._removedLooks.get(mate)!.badgeSprite!.src === badge &&
        new Set(['skinSprite', 'badgeSprite', 'markSprite'].map(k => (removedLayerCtx._removedLooks.get(mate)![k] as { slot: number }).slot)).size === 3);
    failSrc = badge;
    const beforeBadgeFail = removedLayerCtx.L.spriteN;
    check('PX-15B F5: failed badge allocation rolls back earlier skin sprite slots',
        !route(mate) && removedLayerCtx._removedLooks.size === 0 && removedLayerCtx.L.spriteN === beforeBadgeFail);
    failSrc = null; cached = null;
    const priorBadges = badges;
    check('PX-15B F5: missing skin does not resolve a badge or hide teammate mark',
        route(mate) && badges === priorBadges && removedLayerCtx._removedLooks.get(mate)!.badge === null &&
        removedLayerCtx._removedLooks.get(mate)!.markSprite!.src === marker);
    vm.runInContext('lmSkinsShown=function(){return false;}; defaultmapsettings.FBTracking=false; defaultmapsettings.teammatesInd=false;', pfx.ctx);
    /* F6: admission, shared polygon reservation, shadow/label gates and failure rollback. */
    vm.runInContext('defaultmapsettings.jellyPhisycs=false; defaultmapsettings.virusSpikes=false; defaultmapsettings.virusGlow=false; defaultmapsettings.virColors=false; defaultmapsettings.showMass=false; defaultSettings.virusColor="#33ff33"; defaultSettings.virusStrokeColor="#2ca52c"; defaultSettings.virusStrokeSize=11; defaultSettings.virusSpikesSize=6; defaultSettings.virusSpikesRatio=.46; defaultSettings.virusGlowColor="#abcdef"; defaultSettings.virusGlowSize=14; defaultSettings.virMassScale=3;', pfx.ctx);
    const vir = (more?: Record<string, unknown>) => removed(Object.assign({ isVirus: true, size: 95, startSize: 95, targetSize: 95, lmVirusSpikePath() {} }, more));
    const v6 = vir();
    check('PX-15B F6: circle virus admitted independently of ordinary cell body colour',
        route(v6) && removedLayerCtx._removedLooks.get(v6)!.virus && route(vir({ color: 'transparent' })));
    vm.runInContext('defaultmapsettings.showCellShadows=true; defaultSettings.cellShadowBlur=15; defaultmapsettings.virusGlow=true;', pfx.ctx);
    check('PX-15B F6: glow overrides the circular stroke shadow but keeps inherited offsets',
        route(v6) && removedLayerCtx._removedLooks.get(v6)!.glow!.blur === 14 &&
        removedLayerCtx._removedLooks.get(v6)!.glow!.ox === 13 && removedLayerCtx._removedShadow!.blur === 15);
    vm.runInContext('defaultmapsettings.showCellShadows=false; defaultmapsettings.virusGlow=false; defaultmapsettings.showMass=true;', pfx.ctx);
    pfx.ctx.ogario = { viewScale: 1 };
    Dfx._lmPixiTextBeginOnce = () => true;
    const label = { width: 100, height: 40 }, withLabel = vir({ massCanvas: { txtCanvas: label }, virMassSize: 26, drawMass() {} });
    check('PX-15B F6: existing clean virus mass source may use the atlas; missing source stays legacy',
        route(withLabel) && !route(v6) && !route(vir({ massCanvas: { txtCanvas: label }, virMassSize: 500, drawMass() {} })));
    Dfx._lmPixiTextBeginOnce = () => false;
    check('PX-15B F6: unavailable text atlas rejects before reservation', !route(withLabel));
    Dfx._lmPixiTextBeginOnce = () => true;
    vm.runInContext('defaultmapsettings.showMass=false; defaultmapsettings.jellyPhisycs=true; defaultmapsettings.virusSpikes=true;', pfx.ctx);
    const savedPixi = pfx.ctx.window.PIXI!;
    let filterFail = false, filtersMade = 0, filtersDestroyed = 0;
    pfx.ctx.window.PIXI = { Graphics: class {}, AlphaFilter: class { options: unknown; constructor(o: unknown) { this.options = o; filtersMade++; } destroy() { filtersDestroyed++; } },
        Rectangle: class { constructor() { if (filterFail) throw Error('test rectangle failure'); } } };
    const ly6 = removedLayerCtx.L; ly6.virusGraphicN = 0; ly6.virusGraphics = [];
    filterFail = true;
    check('PX-15B F6: partial polygon-filter allocation rolls back slots and disposes the filter',
        !route(v6) && ly6.virusGraphicN === 0 && removedLayerCtx._removedLooks.size === 0 && filtersDestroyed === 1);
    filterFail = false;
    check('PX-15B F6: polygon body and stroke reserve different objects with multisampled union coverage',
        route(v6) && ly6.virusGraphicN === 2 && removedLayerCtx._removedLooks.get(v6)!.virusFill !== removedLayerCtx._removedLooks.get(v6)!.virusStroke &&
        removedLayerCtx._removedLooks.get(v6)!.virusStroke!._lmVirusAlpha.options.antialias === 'on');
    const allocated = ly6.virusGraphics.length; ly6.virusGraphicN = 0;
    check('PX-15B F6: polygon objects are reused, unsafe inverted spikes and excess filter area reject',
        route(v6) && ly6.virusGraphics.length === allocated && !route(vir({ targetSize: 0 })) &&
        !route(...Array.from({ length: 64 }, () => vir({ size: 200, startSize: 200, targetSize: 200 }))));
    vm.runInContext('defaultmapsettings.virusGlow=true;', pfx.ctx);
    check('PX-15B F6: polygon glow rejects when PIXI Filter API is unavailable', !route(v6));
    pfx.ctx.window.PIXI = savedPixi;
    /* F11 & F12: static spike stroke shadow/glow + jelly fill & outline shadows. */
    {
        let f11Fail = false;
        const makeGraphics = () => ({ destroyed: false, clear() { return this; }, moveTo() { return this; }, lineTo() { return this; }, closePath() { return this; }, fill() { return this; }, stroke() { return this; } });
        pfx.ctx.window.PIXI = {
            defaultFilterVert: 'fixture',
            Graphics: class { constructor() { if (f11Fail) throw Error('graphics fail'); Object.assign(this, makeGraphics()); } },
            AlphaFilter: class { options: unknown; constructor(o: unknown) { this.options = o; } destroy() {} },
            Rectangle: class { x: number; y: number; width: number; height: number; constructor(x: number, y: number, w: number, h: number) { this.x = x; this.y = y; this.width = w; this.height = h; } },
            GlProgram: class { o: unknown; constructor(o: unknown) { this.o = o; } destroy() {} },
            UniformGroup: class { uniforms: Record<string, unknown>; constructor(spec: Record<string, { value: unknown }>) { this.uniforms = Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.value])); } update() {} },
            Filter: class { constructor(o: Record<string, unknown>) { Object.assign(this, o); } destroy() {} }
        };
        const lyPoly = removedLayerCtx.L;
        lyPoly.virusGraphicN = 0; lyPoly.virusGraphics = [];
        Dfx._lmPixi!.removedGlow = null;
        vm.runInContext('defaultmapsettings.jellyPhisycs=false; defaultmapsettings.virusSpikes=true; defaultmapsettings.virusGlow=true; defaultmapsettings.showCellShadows=false; defaultSettings.virusGlowSize=14;', pfx.ctx);
        const f11a = vir();
        const ok11 = route(f11a) && !!removedLayerCtx._removedLooks.get(f11a)!.polygonShadow && !removedLayerCtx._removedLooks.get(f11a)!.polygonFillShadow;
        vm.runInContext('defaultSettings.virusGlowSize=40; defaultmapsettings.showCellShadows=true; defaultSettings.cellShadowBlur=15;', pfx.ctx);
        const f11b = vir({ size: 20 });
        const smallBlur40Reject = !route(f11b);
        vm.runInContext('defaultmapsettings.jellyPhisycs=true; defaultmapsettings.virusGlow=false; defaultmapsettings.showCellShadows=true; defaultSettings.cellShadowBlur=15;', pfx.ctx);
        const f12a = vir();
        const look12 = route(f12a) && removedLayerCtx._removedLooks.get(f12a);
        const ok12 = !!(look12 && look12.polygonFillShadow && look12.polygonShadow && look12.polygonFillShadow.shape !== look12.polygonShadow.shape);
        const before12 = lyPoly.virusGraphicN;
        const mark12 = Dfx._lmPixiPolygonShadowMark(Dfx._lmPixi);
        f11Fail = true;
        const rb12 = !route(vir(), vir()) && lyPoly.virusGraphicN === before12 && Dfx._lmPixiPolygonShadowMark(Dfx._lmPixi) === mark12;
        f11Fail = false;
        vm.runInContext('defaultmapsettings.showMass=true; defaultmapsettings.showCellShadows=true;', pfx.ctx);
        const massLabelFallback = !route(vir({ massCanvas: { txtCanvas: label }, virMassSize: 26, drawMass() {} }));
        vm.runInContext('defaultmapsettings.showMass=false; defaultmapsettings.showCellShadows=false; defaultmapsettings.virusGlow=false; defaultmapsettings.jellyPhisycs=false; defaultmapsettings.virusSpikes=false;', pfx.ctx);
        Dfx._lmPixi!.removedGlow = null;
        pfx.ctx.window.PIXI = savedPixi;
        check('PX-15B F11/F12: static spike & jelly fill/outline shadows admit, roll back, and keep shadowed virus mass fallback',
            ok11 && smallBlur40Reject && ok12 && rb12 && massLabelFallback);
    }
    /* F8: read-only selected assets, bounded picture/filter resources, no ink. */
    vm.runInContext('lmSkinsShown=function(){return true;}; defaultmapsettings.customSkins=true; defaultmapsettings.showMass=false; var SpecialEffectPlayers={Enemy:"Hat"};', pfx.ctx);
    cached = null;
    const icon8: SkinMock = { width: 64, height: 64 }, fx8 = named({ drawSpecialSkin(st: { filter?: unknown }, r: number, visit: (...a: unknown[]) => void) { visit('hat', icon8, r, r, st.filter); } });
    check('PX-15B F8: selected icon reserved with ordinary skin plan', route(fx8) && removedLayerCtx._removedLooks.get(fx8)!.special!.get('hat')!.img === icon8);
    const at8 = removedLayerCtx.L.spriteN;
    const unsupported = named({ drawSpecialSkin(_st: unknown, r: number, visit: (...a: unknown[]) => void) { visit('hat', icon8, r, r, 'none'); visit(null, null, 0, 0, 'none'); } });
    check('PX-15B F8: late unsupported effect rolls back all sprite reservations',
        !route(fx8, unsupported) && removedLayerCtx._removedLooks.size === 0 && removedLayerCtx.L.spriteN === at8);
    icon8.tainted = true;
    check('PX-15B F8: tainted selected icon cannot enter native pass', !route(fx8));
    delete icon8.tainted;
    const X8 = pfx.ctx.window.PIXI!;
    let made8 = 0, freed8 = 0, fail8 = true;
    pfx.ctx.window.PIXI = { defaultFilterVert: 'fixture', GlProgram: class { constructor() { made8++; } destroy() { freed8++; } },
        UniformGroup: class { uniforms: Record<string, unknown>; constructor(spec: Record<string, { value: unknown }>) { this.uniforms = Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.value])); } update() {} },
        Filter: class { constructor() { if (fail8) throw Error('allocation failure'); } } };
    check('PX-15B F8: failed hue filter construction releases private program', !Dfx._lmPixiRemovedHue('hue-rotate(-0.25turn)') && made8 === 1 && freed8 === 1);
    fail8 = false;
    const h8 = Dfx._lmPixiRemovedHue('hue-rotate(-0.25turn)');
    check('PX-15B F8: shared filter cannot mutate an already prepared frame', h8 && Dfx._lmPixiRemovedHue('hue-rotate(-0.25turn)') === h8 &&
        !Dfx._lmPixiRemovedHue('hue-rotate(-0.5turn)') && made8 === 2);
    Dfx._lmPixi!.frameN!++;
    const oldR8 = Array.from(Dfx._lmPixi!.removedHue!.uniforms.uniforms.uHueR);
    check('PX-15B F8: new frame changes hue on same program/filter', Dfx._lmPixiRemovedHue('hue-rotate(-0.5turn)') === h8 &&
        JSON.stringify(oldR8) !== JSON.stringify(Array.from(Dfx._lmPixi!.removedHue!.uniforms.uniforms.uHueR)) && made8 === 2);
    pfx.ctx.window.PIXI = X8;
    vm.runInContext('SpecialEffectPlayers={}; defaultmapsettings.multiBoxShadow=true; lmSkinsShown=function(){return true;};', pfx.ctx);
    cached = skinA;
    let glowProgramN = 0, glowDestroyed = 0, glowFilterN = 0, glowFail = true;
    pfx.ctx.window.PIXI = { defaultFilterVert: 'fixture',
        GlProgram: class { constructor() { glowProgramN++; } destroy() { glowDestroyed++; } },
        UniformGroup: class { uniforms: Record<string, unknown>; constructor(spec: Record<string, { value: unknown }>) { this.uniforms = Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.value])); } update() {} },
        Filter: class { constructor(o: Record<string, unknown>) { if (glowFail) throw Error('allocation failure'); Object.assign(this, o); glowFilterN++; } } };
    const rgba = [.1, .3, 1, .7];
    check('PX-15B F9: failed alpha-glow construction releases private program',
        !Dfx._lmPixiRemovedGlowFilters(rgba, 1) && glowProgramN === 1 && glowDestroyed === 1);
    glowFail = false;
    const glow1 = Dfx._lmPixiRemovedGlowFilters(rgba, 1);
    const glow2 = Dfx._lmPixiRemovedGlowFilters([1, .2, 0, 1], 1);
    check('PX-15B F9: one horizontal filter, independent vertical colours, half physical resolution',
        glow1 && glow2 && glow1[0] === glow2[0] && glow1[1] !== glow2[1] && glow1[0].resolution === .5 &&
        glow1[0].padding === 64 && glow1[1].padding === 0 && glow1[0].clipToViewport === false &&
        Dfx._lmPixiRemovedGlowFilters(rgba, 1) === glow1 && glowProgramN === 2 && glowFilterN === 3);
    check('PX-15B F9: same-frame DPR changes reject; six colour slots bounded',
        !Dfx._lmPixiRemovedGlowFilters(rgba, 2) && [1, 2, 3, 4].every(n => Dfx._lmPixiRemovedGlowFilters([n / 10, 0, 0, 1], 1)) &&
        !Dfx._lmPixiRemovedGlowFilters([.9, .9, .9, 1], 1));
    Dfx._lmPixi!.frameN!++;
    const reusedGlow = Dfx._lmPixiRemovedGlowFilters([0, 1, 0, 1], 2);
    check('PX-15B F9: new frame safely reuses colour slots and rescales padding',
        reusedGlow === glow1 && reusedGlow![0].resolution === 1 && reusedGlow![0].padding === 32 &&
        reusedGlow![1].resolution === 1 && glowProgramN === 2 && glowFilterN === 7);
    Dfx._lmPixi!.frameN!++;
    const own9 = named({ isPlayerCell: true, glow: '#ffffff' });
    const before9 = removedLayerCtx.L.spriteN;
    const eligible9 = route(own9), plan9 = removedLayerCtx._removedLooks.get(own9)!;
    check('PX-15B F9: glow reserves one extra sprite with the same original texture source',
        eligible9 && plan9.skinGlow && plan9.skinGlow.sp.src === plan9.skinSprite!.src && plan9.skinGlow.sp !== plan9.skinSprite &&
        removedLayerCtx.L.spriteN === before9 + 2);
    const after9 = removedLayerCtx.L.spriteN;
    check('PX-15B F9: excess filtered coverage rolls back the whole removed list',
        !route(...Array.from({ length: 9 }, () => named({ isPlayerCell: true, glow: '#ffffff' }))) &&
        removedLayerCtx.L.spriteN === after9 && removedLayerCtx._removedLooks.size === 0);
    const bu9 = { pixels: 4 * 1024 * 1024 - 1 };
    check('PX-15B F9: image glow and prior hue/polygon coverage share the same budget',
        !Dfx._lmPixiRemovedGlowReserve(removedLayerCtx.L, skinA, 40, 40, rgba, bu9, 1) && bu9.pixels === 4 * 1024 * 1024 - 1);
    pfx.ctx.window.PIXI = X8;
    vm.runInContext('defaultmapsettings.multiBoxShadow=false; SpecialEffectPlayers={}; lmSkinsShown=function(){return false;};', pfx.ctx);
    const budgetP = Dfx._lmPixi!;
    budgetP.bigTex = new Map(); budgetP.removedTex = new Map(); budgetP.removedTexBytes = 0;
    const fourMB = () => ({ width: 1024, height: 1024 });
    const owned = Array.from({ length: 8 }, fourMB);
    const budgetLy = { spriteN: 0 };
    check('PX-15B F3: 32 MiB extra texture budget reuses existing sources, rejects ninth',
        owned.every(src => Dfx._lmPixiRemovedReserve(budgetLy, src)) && budgetP.removedTexBytes === 32 * 1024 * 1024 &&
        Dfx._lmPixiRemovedReserve(budgetLy, owned[0]) && !Dfx._lmPixiRemovedReserve(budgetLy, fourMB()));
    Dfx._glSkinFrame = 200;
    Dfx._lmPixiBigTexSweep(budgetP);
    check('PX-15B F3: shared sweep retires budget records and permits new source',
        budgetP.removedTex.size === 0 && budgetP.removedTexBytes === 0 && !!Dfx._lmPixiRemovedReserve(budgetLy, fourMB()));

    /* LP helpers runtime validation: _lmBorderShadow fail-before-emit, _lmRemovedBody, _lmGhostFill disjoint vs overlap */
    const emitted: Array<{ kind: string; [k: string]: unknown }> = [];
    Dfx._lmPixiFxBatch = (_ly: unknown, kind: string) => { const b = { kind, n: 0, data: new Float32Array(256), key: 0, mesh: { visible: false }, u: null, shadowU: kind === 'bglow' ? { uniforms: { u_border: new Float32Array(4), u_shadow: new Float32Array(4), u_len0: new Float32Array(4), u_len1: new Float32Array(4), u_seg0: new Float32Array(4), u_seg1: new Float32Array(4), u_seg2: new Float32Array(4), u_seg3: new Float32Array(4), u_seg4: new Float32Array(4), u_seg5: new Float32Array(4), u_seg6: new Float32Array(4), u_seg7: new Float32Array(4) }, update() {} } : null }; emitted.push(b); return b; };
    Dfx._lmPixiFxSubmit = () => {};
    Dfx._lmPxAdd = () => {};
    let maskQueueCalls = 0;
    Dfx._lmPixiGhostMaskQueue = () => { maskQueueCalls++; return true; };
    const lp = new (Dfx._lmPixiCtxClass())(Dfx, 3) as ElCtxMock & { L: unknown; lineWidth: number; strokeStyle: string; shadowColor: string; shadowBlur: number; lineCap: string; fillStyle: string; globalAlpha: number; _lmBorderShadow(...a: unknown[]): boolean; _lmRemovedBody(...a: unknown[]): boolean; _lmGhostFill(...a: unknown[]): boolean; beginPath(): void; arc(...a: unknown[]): void; moveTo(...a: unknown[]): void; _close(): void };
    lp.L = { name: 'under', c: {}, pools: {}, used: {}, tgt: { n: 0, segs: [] } };
    lp.lineWidth = 20; lp.strokeStyle = '#ff0000'; lp.shadowColor = '#00ff00'; lp.shadowBlur = 15;
    lp.lineCap = 'round';
    const bsRound = lp._lmBorderShadow(-5000, -5000, 5000, 5000);
    lp.lineCap = 'butt';
    lp.beginPath(); lp.arc(0, 0, 5000, 0, Math.PI * 2, false);
    const bsCircle = lp._lmBorderShadow(-5000, -5000, 5000, 5000);
    const remFbFalse = lp._lmRemovedBody(10, 20, 15, '#ff0000', true);
    lp.shadowBlur = 0;
    const remBodyOk = lp._lmRemovedBody(10, 20, 15, '#ff0000', false);
    lp.fillStyle = '#ffffff'; lp.shadowColor = '#ffffff'; lp.shadowBlur = 40; lp.globalAlpha = 0.3;
    lp.beginPath();
    lp.moveTo(-1000, 0); lp.arc(-1000, 0, 50, 0, Math.PI * 2, false);
    lp.moveTo(1000, 0); lp.arc(1000, 0, 50, 0, Math.PI * 2, false);
    lp._lmGhostFill();
    lp._close();
    const disjointMaskN = maskQueueCalls;
    lp.beginPath();
    lp.moveTo(0, 0); lp.arc(0, 0, 50, 0, Math.PI * 2, false);
    lp.moveTo(20, 0); lp.arc(20, 0, 50, 0, Math.PI * 2, false);
    lp._lmGhostFill();
    lp._close();
    const overlapMaskN = maskQueueCalls;
    Dfx._lmPixiGhostMaskQueue = () => false;
    const priorBatches = emitted.length;
    const rejected = lp._lmGhostFill();
    check('PX-35: rejected mask returns false before emitting another body', rejected === false && emitted.length === priorBatches);
    check('PX-15B/35 LP: _lmBorderShadow, _lmRemovedBody, and _lmGhostFill enforce gates and route analytic vs union mask',
        bsRound === false && bsCircle === true && remFbFalse === false && remBodyOk === true &&
        disjointMaskN === 0 && overlapMaskN === 1 && emitted.some((b) => b.kind === 'disc') && emitted.some((b) => b.kind === 'sdisc'));

    const gOut = new Float64Array(4);
    const r1 = Dfx._lmGhostMaskRect([{ circ: [0, 0, 50, 1] }], 1, 40, gOut) && JSON.stringify(Array.from(gOut)) === '[640,256,320,384]';
    Dfx._lmPixi!.canvas = { width: 3200, height: 1800 } as ElNode;
    const r2 = Dfx._lmGhostMaskRect([{ circ: [0, 0, 50, 1] }], 1, 40, gOut) && JSON.stringify(Array.from(gOut)) === '[1408,704,384,384]';
    Dfx._lmPixi!.canvas = { width: 1600, height: 900 } as ElNode;
    const r3 = Dfx._lmGhostMaskRect([{ circ: [-850, 0, 20, 1] }], 1, 40, gOut) && JSON.stringify(Array.from(gOut)) === '[-128,320,192,256]';
    const r4 = Dfx._lmGhostMaskRect([{ circ: [3000, 0, 50, 1] }], 1, 40, gOut) === false;
    const beforeInvalid16 = Array.from(gOut).join(',');
    check('B16 ghost geometry rejects invalid radius, coordinates, blur and fractional count without writing output',
        !Dfx._lmGhostMaskRect([{ circ: [0, 0, -1, 1] }], 1, 40, gOut) &&
        !Dfx._lmGhostMaskRect([{ circ: [NaN, 0, 50, 1] }], 1, 40, gOut) &&
        !Dfx._lmGhostMaskRect([{ circ: [0, 0, 50, 1] }], 1, NaN, gOut) &&
        !Dfx._lmGhostMaskRect([{ circ: [0, 0, 50, 1] }], .5, 40, gOut) &&
        Array.from(gOut).join(',') === beforeInvalid16);
    check('PX-35: _lmGhostMaskRect matches DPR1/DPR2/offscreen-shadow/invisible physical bounds', r1 && r2 && r3 && r4,
        JSON.stringify({ r1, r2, r3, r4, last: Array.from(gOut) }));
}

/* PX-PRESENT-LOSS (C96): discarded Pixi present clears GPU + cell ownership and rejects known loss when GPU prepared */
{
    const bp = adopted(), Dp = bp.D, P = Dp._lmPixi!;
    let fails = 0, ctxLostFlag = false;
    P.gl = { isContextLost: () => ctxLostFlag };
    P.bridge = { sprite: { visible: false } };
    P.cells = { visible: true };
    P.renderer!.render = () => {};
    Dp._lmPixiExtras = () => {};
    Dp._lmPxSettle = () => {};
    Dp._lmPixiOwnRetire = () => {};
    const origFail = Dp._lmPixiFail;
    Dp._lmPixiFail = function (e: unknown) { fails++; return origFail.call(this, e); };
    const mkGpuCell = (idx: number, z: number) => ({ _webglRendered: true as boolean | undefined, _webglCellIdx: idx as number | undefined, _webglZ: z as number | undefined });
    const resetPrepared = () => {
        const c0 = mkGpuCell(0, 0.5), c1 = mkGpuCell(1, 0.4);
        bp.pg.win.legendmod = { cells: [c0, c1] };
        Dp._lmFrameGL = true;
        Dp._gpuSceneActive = true;
        Dp._foregroundCtx = { id: 'fg' };
        Dp._lmPxOrd = true;
        Dp._lmPxSlots = true;
        Dp._glJellyIdxCells = 2;
        P.cells!.visible = true;
        return [c0, c1];
    };
    const cleared = (cs: Array<ReturnType<typeof mkGpuCell>>) => !Dp._lmFrameGL && !Dp._gpuSceneActive && !Dp._foregroundCtx &&
        !Dp._lmPxOrd && !Dp._lmPxSlots && Dp._glJellyIdxCells === 0 && (!P.cells || !P.cells.visible) &&
        cs.every((c) => !c._webglRendered && c._webglCellIdx === undefined && c._webglZ === undefined);

    /* 1) Already-reported P.lost with prepared GPU bodies returns false, keeps 5s restore owner, clears ownership */
    const csKnown = resetPrepared();
    P.lost = true; ctxLostFlag = true;
    const g0 = (Dp._lmGlGen as number) || 0, f0 = P.frames || 0;
    const knownLossRes = Dp._lmPixiPresent();
    const knownLossOk = knownLossRes === false && Dp._lmPixi === P && fails === 0 && (P.frames || 0) === f0 && cleared(csKnown);

    /* 2) Already-lost Canvas fallback frame (preparedGPU false) still returns true */
    Dp._lmFrameGL = false;
    const canvasFallbackOk = Dp._lmPixiPresent() === true;

    /* 3) Context lost mid-present during renderer.render rejects submission, increments gen, preserves P, clears ownership */
    P.lost = false; ctxLostFlag = false;
    const csMid = resetPrepared();
    P.renderer!.render = () => { ctxLostFlag = true; };
    const midLossRes = Dp._lmPixiPresent();
    const midLossOk = midLossRes === false && Dp._lmPixi === P && P.lost && ((Dp._lmGlGen as number) || 0) === g0 + 1 && fails === 0 && cleared(csMid);

    /* 4) Non-loss present throw invokes _lmPixiFail, rejects submission, and clears ownership */
    P.lost = false; ctxLostFlag = false;
    const csThrow = resetPrepared();
    P.renderer!.render = () => { throw new Error('present submit boom'); };
    const throwRes = Dp._lmPixiPresent();
    const throwOk = throwRes === false && fails === 1 && Dp._lmPixi === null && cleared(csThrow);

    check('PX-PRESENT-LOSS: _lmPixiPresent discards prepared GPU/cell ownership on known loss, mid-present loss, and throw while preserving Canvas fallback',
        knownLossOk && canvasFallbackOk && midLossOk && throwOk,
        JSON.stringify({ knownLossOk, canvasFallbackOk, midLossOk, throwOk }));
}

/* POSTR-RETIRE-B2: renderFrame's last phase (_lmFrameOverlayOut) leaves the overlay to PixiJS while it is
 * active; a present that throws, or finds the context lost (before or during the render), shows #canvas
 * for that frame and draws the overlay on it there. Exactly once per frame: a normal frame only in the
 * top layer, a frame without PixiJS only on #canvas (not again by the present) */
{
    const bo = adopted(), Do = bo.D, P = Do._lmPixi, Pr = P && P.renderer;
    if (!P || !Pr) throw new Error('POSTR-RETIRE-B2: PixiJS not adopted');
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' +
        ['_lmPixiOverlay', '_lmPixiOverlayFade', '_lmPixiOverlayMissed'].map((n) => method(frameSrc, n)).join(',\n') + ',\n' +
        /* (the last method of render-frame-layers.js: it ends without a comma) */
        frameSrc.slice(frameSrc.indexOf('        _lmFrameOverlayOut(') + 8, frameSrc.indexOf('\n        }\n', frameSrc.indexOf('        _lmFrameOverlayOut(')) + 10) + '});', bo.pg.ctx);
    let lostFlag = false, fails = 0, render: () => void = () => {};
    P.gl = { isContextLost: () => lostFlag };
    P.bridge = { sprite: { visible: false } };
    Pr.render = () => render();
    Do._lmPixiExtras = () => {};
    Do._lmPxSettle = () => {};
    Do._lmPixiOwnRetire = () => {};
    const origFail = Do._lmPixiFail;
    Do._lmPixiFail = function (e: unknown) { fails++; return origFail.call(this, e); };
    interface OtPt { set(x: number, y: number): void; x: number }
    const pt = (): OtPt => { const p: OtPt = { x: 1, set(x: number) { p.x = x; } }; return p; };
    const topKids: unknown[] = [];
    const top = { visible: false, rotation: 0, scale: pt(), pivot: pt(), position: pt(), children: topKids,
        addChild(s: unknown) { topKids.push(s); }, setChildIndex() { } };
    P.layers = { top };
    /* the overlay (shown: the death cinematic) and #canvas's context */
    const ov = el('canvas');
    ov.width = 800; ov.height = 600; ov.style.display = 'block';
    let onCanvas = 0, inTop = 0;
    const x = { canvas: { width: 800, height: 600 }, globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '',
        save() { }, restore() { }, setTransform() { }, translate() { }, rotate() { }, scale() { }, fillRect() { },
        drawImage(c: unknown) { if (c === ov) onCanvas++; } };
    Object.assign(Do, { overlayCanvas: ov, ctx: x, canvasWidth: 800, canvasHeight: 600, _lmOvRot: 0, _lmOvScale: 1, _lmOvFade: 1 });
    Do._lmPixiBridge = (c: unknown) => ({ canvas: c, sprite: { visible: false } });
    Do._lmPixiBridgeSync = (...a: unknown[]) => { const B = a[0]; if (typeof B === 'object' && B !== null && 'canvas' in B && B.canvas === ov) inTop++; };
    /* one frame as render() runs it: renderFrame (its last phase), then the present */
    const frame = (): string => {
        onCanvas = inTop = 0;
        const out = Do._lmFrameOverlayOut;
        if (typeof out === 'function') out.call(Do);
        const res = Do._lmPixiPresent();
        return [onCanvas, inTop, res, (bo.pg.main.style.filter || 'none')].join(',');
    };
    const seen: Record<string, string> = {};
    seen.normal = frame();
    /* the context found lost when the present starts (renderFrame still saw PixiJS active) */
    render = () => {};
    const lostOnce = (): string => { lostFlag = true; return frame(); };
    seen.lostAtStart = lostOnce();
    P.lost = false; lostFlag = false;
    seen.normal2 = frame();
    /* lost during the render */
    render = () => { lostFlag = true; };
    seen.lostDuring = frame();
    P.lost = false; lostFlag = false; render = () => {};
    seen.normal3 = frame();
    /* the presentation throws: PixiJS let go after that frame */
    render = () => { throw new Error('present submit boom'); };
    seen.thrown = frame();
    const dropped = Do._lmPixi === null && fails === 1;
    /* the next frame without PixiJS: drawn once on #canvas by renderFrame */
    seen.noPixi = frame();
    check('POSTR-RETIRE-B2: the overlay of a frame whose present throws or finds the context lost (at its start or during the render) is drawn on #canvas in that frame (#canvas shown); a normal frame draws it once, in the top layer only; a frame without PixiJS once, on #canvas only',
        seen.normal === '0,1,true,opacity(0)' && seen.normal2 === seen.normal && seen.normal3 === seen.normal &&
        seen.lostAtStart.startsWith('1,0,') && seen.lostAtStart.endsWith(',none') &&
        seen.lostDuring.startsWith('1,1,false') && seen.lostDuring.endsWith(',none') &&
        seen.thrown.startsWith('1,1,false') && seen.thrown.endsWith(',none') && dropped &&
        seen.noPixi === '1,0,true,none' && !Do._lmOvPend, JSON.stringify({ seen, dropped, fails }));
}

/* PX-LABEL-ATOMIC (C97/C98/C99): thrown or required-null labels abort Pixi text pass while preserving legacy best effort and mass budget deferrals */
{
    const ast = sourceAstMod, ts = ast.loadCompiler();
    const dueSrc = ast.functionSource(ts, ast.sourceAst(ts, R('LMexpress/engine/core/app/app-helpers.js'), 'app-helpers.js'), 'lmMassTexDue');
    const pt = page('?renderer=pixi', makeStorage()), Dt = pt.dr;
    vm.runInContext(
        dueSrc + '\n' +
        'var defaultSettings = { namesColor: "#ffffff", massColor: "#ffffff", namesStrokeColor: "#000000", massStrokeColor: "#000000", namesFontFamily: "Ubuntu", massFontFamily: "Ubuntu", massScale: 3 };' +
        'var defaultmapsettings = { noNames: false, showMass: false, namesStroke: false, massStroke: false, autoHideNames: false, autoHideMass: false, hideMyName: false, hideMyMass: false, hideEnemiesMass: false, hideTeammatesNames: false, hideOwnSkin: false, shortMass: false, virMassShots: false };' +
        'var application = { setAutoHideCellInfo: function () { return false; }, isTeamPlayer: function () { return false; } };' +
        'var legendmod5 = { mergeTimer: false };' +
        'function lmLabelFamily(f) { return f || "Ubuntu"; }' +
        'window._lmMergeDescriptors(window.drawRender, {' + [
            method(pcells, '_lmPixiOrdPass'),
            method(text, '_lmTextPassCells'),
            method(text, '_lmLabelBase'),
            method(text, 'drawPixiCellText'),
            method(text, '_lmMassTexture')
        ].map((s) => s.replace(/,\s*$/, '')).join(',\n') + '});',
        pt.ctx
    );

    /* 1) _lmTextPassCells + _lmPixiOrdPass atomicity on exception */
    const mkCells = () => [{ _webglRendered: true, _webglZ: 0.5, id: 1 }, { _webglRendered: true, _webglZ: 0.4, id: 2 }, { _webglRendered: true, _webglZ: 0.3, id: 3 }];
    Dt._lmLabelsOnFg = () => false;
    Dt._glSkinFrame = 0;
    Dt._lmGlMarks = () => {};
    Dt._lmPixiOrdBegin = () => ({ fl: 0 });
    Dt._lmPixiOrdAdd = () => {};
    Dt._lmPixiOrdText = () => {};
    Dt._lmPixiOrdFlush = () => {};
    const tried: number[] = [];
    Dt.drawPixiCellText = (c: unknown) => { const c0 = c as { id: number }; tried.push(c0.id); if (c0.id === 2) throw new Error('glyph fail'); };
    Dt.gl = null; Dt._lmPixi = { textSegs: [] } as unknown as PixiStateMock; Dt._lmPixiTextMiss = false;
    Dt._lmTextPassCells(mkCells());
    const pixiOrdAbort = Dt._lmPixiTextMiss === true && tried.join() === '1,2';
    tried.length = 0; Dt._lmPixiTextMiss = false;
    Dt._lmPixiOrdPass(mkCells());
    const pixiOrderedMiss = Dt._lmPixiTextMiss === true && tried.join() === '1,2,3';
    tried.length = 0; Dt.gl = {}; Dt._lmPixi = null; Dt._lmPixiTextMiss = false;
    Dt._lmTextPassCells(mkCells());
    const legacyBestEffort = Dt._lmPixiTextMiss === false && tried.join() === '1,2,3';

    /* 2) drawPixiCellText sets _lmPixiTextMiss when required nickname entry is null in Pixi */
    vm.runInContext('window._lmMergeDescriptors(window.drawRender, {' + method(text, 'drawPixiCellText').replace(/,\s*$/, '') + '});', pt.ctx);
    Dt._lmTextOk = () => true;
    Dt.scale = 1;
    Dt._lmNickFont = () => '700 20px Ubuntu';
    Dt.getOrCreateTextTexture = () => null;
    let quadCalls = 0;
    Dt.drawPixiTextQuad = () => { quadCalls++; };
    const nickCell = { x: 0, y: 0, size: 80, targetNick: 'RequiredNick', _webglRendered: true, _webglZ: 0.5 };
    Dt.gl = null; Dt._lmPixi = { frameN: 1 } as unknown as PixiStateMock; Dt._lmPixiTextMiss = false;
    Dt.drawPixiCellText(nickCell);
    const pixiNickNullMiss = Dt._lmPixiTextMiss === true && quadCalls === 0;
    Dt.gl = {}; Dt._lmPixi = null; Dt._lmPixiTextMiss = false;
    Dt.drawPixiCellText(nickCell);
    const legacyNickNullOk = Dt._lmPixiTextMiss === false && quadCalls === 0;

    /* 3) _lmMassTexture distinguishes intentional budget deferral from scheduled raster failure */
    let massResults = true;
    for (const isPixi of [false, true]) {
        for (const kind of ['deferred', 'new raster failure', 'cached raster failure']) {
            let calls = 0;
            const c = {}, entry = { tex: {}, txt: '80', style: 'old', due: 0, frame: 1, bytes: 32 };
            const Mt: { _lmMassTexture: (...a: unknown[]) => unknown; _lmPixiTextMiss: boolean; _lmMassDeferred: number; [k: string]: unknown } = Object.assign({ _lmMassTexture: Dt._lmMassTexture as (...a: unknown[]) => unknown }, {
                gl: isPixi ? null : {}, _lmPixi: isPixi ? {} : null, _lmPixiTextMiss: false,
                _lmTextOk: () => true,
                _lmMassTex: new Map(kind === 'cached raster failure' ? [[c, entry]] : []),
                _lmMassSpent: kind === 'deferred' ? 3 : 0, _lmMassForced: kind === 'deferred' ? 6 : 0,
                _lmTextFrame: 2, _lmMassDeferred: 0,
                _lmRasterText() { calls++; return null; }, _lmTextAdopt: () => {}
            });
            const r = Mt._lmMassTexture(c, '81', '100px sans-serif', '#fff', '#000', 0);
            const deferred = kind === 'deferred', cached = kind === 'cached raster failure';
            if (!(calls === (deferred ? 0 : 1) && Mt._lmPixiTextMiss === (isPixi && !deferred) &&
                r === (cached && !isPixi ? entry : null) && (!deferred || Mt._lmMassDeferred === 1))) {
                massResults = false;
            }
        }
    }
    check('PX-LABEL-ATOMIC: label exception, null required nick, and scheduled mass raster failures reject Pixi cleanly while preserving legacy and budget deferrals',
        pixiOrdAbort && pixiOrderedMiss && legacyBestEffort && pixiNickNullMiss && legacyNickNullOk && massResults,
        JSON.stringify({ pixiOrdAbort, pixiOrderedMiss, legacyBestEffort, pixiNickNullMiss, legacyNickNullOk, massResults }));
}

/* Async decode accounting and text-bank retirement with controlled completion. */
{
    class ImageFixture {
        _lmBlob?: unknown;
        _lmBmpFail?: boolean;
        complete?: boolean;
        naturalWidth?: number;
        naturalHeight?: number;
        width?: number;
        height?: number;
    }
    interface DecodeReq { from: unknown; resolve: (v: unknown) => void; reject: (e: unknown) => void }
    const requests: DecodeReq[] = [];
    const c = { HTMLImageElement: ImageFixture, WeakMap, createImageBitmap(from: unknown) {
        return new Promise((resolve, reject) => requests.push({ from, resolve, reject }));
    } };
    const D = vm.runInNewContext('({' + ['_lmQueueSkinUpload', '_lmDropSkinJob', '_lmUnlinkSkinJob', '_lmStaticSkinJobCurrent', '_lmSkinStale', '_lmSkinPurge'].map(n => method(shaders, n)).join(',') + '})', c) as DrawRenderMock & {
        _lmSkinPend: { nodes: WeakMap<object, unknown> };
        _lmSkinReady: unknown[];
        _lmSkinQBytes: number;
        _lmSkinBmpN: number;
    };
    Object.assign(D, { _lmGlGen: 1, _glSkinFrame: 1, _lmSkinBmpMax: 8, _lmSkinQueueBytesMax: 1048576,
        _lmSkinGl: () => ({}), _lmScheduleSkinUploads() {} });
    const node = Object.assign(new ImageFixture(), { complete: true, naturalWidth: 512, naturalHeight: 512, width: 512, height: 512 });
    const tick = () => new Promise<void>(r => setImmediate(r));
    asyncChecks.push((async () => {
        D._lmQueueSkinUpload(node, 'first', false);
        const old = D._lmSkinPend.nodes.get(node);
        (D._lmGlGen as number)++;
        D._lmDropSkinJob(old);
        D._lmQueueSkinUpload(node, 'second', false);
        check('decode: abandoned in-flight job keeps byte reservation until settlement',
            D._lmSkinQBytes === 1048576 && D._lmSkinBmpN === 1 && requests.length === 1 && !D._lmSkinPend.nodes.get(node));
        const obsolete = { closed: 0, close() { this.closed++; } };
        requests[0].resolve(obsolete); await tick();
        check('decode: obsolete bitmap closed and reservation released exactly once',
            obsolete.closed === 1 && D._lmSkinQBytes === 0 && D._lmSkinBmpN === 0);
        D._lmDropSkinJob(old);
        check('decode: repeated drop does not double-debit reservation', D._lmSkinQBytes === 0);

        D._lmSkinQueueBytesMax = 32 * 1048576;
        node._lmBlob = { fixture: true };
        D._lmQueueSkinUpload(node, 'blob', false);
        const blobJob = D._lmSkinPend.nodes.get(node);
        (D._lmGlGen as number)++; D._lmDropSkinJob(blobJob);
        delete node._lmBlob;
        D._lmQueueSkinUpload(node, 'replacement', false);
        const current = D._lmSkinPend.nodes.get(node);
        requests[1].reject(Error('obsolete blob')); await tick();
        check('decode: obsolete blob rejection does not retry or poison replacement image',
            requests.length === 3 && !node._lmBmpFail && D._lmSkinPend.nodes.get(node) === current && D._lmSkinQBytes === 1048576);
        const bitmap = { closed: 0, close() { this.closed++; } };
        requests[2].resolve(bitmap); await tick();
        check('decode: current completion retains reservation while bitmap waits for upload',
            D._lmSkinReady.length === 1 && D._lmSkinReady[0] === current && D._lmSkinQBytes === 1048576);
        (D._lmGlGen as number)++; D._lmSkinPurge(D._lmSkinReady);
        check('decode: context retirement releases ready bitmap and mapping immediately',
            bitmap.closed === 1 && D._lmSkinReady.length === 0 && D._lmSkinQBytes === 0 && !D._lmSkinPend.nodes.get(node));

        D._lmQueueSkinUpload(node, 'current-failure', false);
        requests[3].reject(Error('current failure')); await tick();
        check('decode: genuine current failure retains synchronous upload fallback',
            node._lmBmpFail === true && D._lmSkinBmpN === 0 && D._lmSkinQBytes === 0 && !D._lmSkinPend.nodes.get(node));
    })());
}
{
    const callbacks: Array<() => void> = [], gl = { isContextLost: () => true };
    const D = vm.runInNewContext('({' + [...['_lmTextIdle', '_lmTextAtlasDrop'].map(n => method(text, n)), ...RAWGL].join(',') + '})', {
        lmClockMs: () => 1000, setTimeout(fn: () => void) { callbacks.push(fn); return callbacks.length; }
    }) as DrawRenderMock;
    let count = 0;
    Object.assign(D, { _lmTextGl: () => gl, glTextCache: new Map([['label', {}]]), _lmTextPassAt: 1000 });
    D._lmTextIdle(); D._lmTextIdle(); callbacks[0]();
    check('text idle: superseded timer cannot replace current idle timer', D._lmTextIdleTimer === 2 && callbacks.length === 2);
    D.glTextCache!.clear(); D._lmTextPassAt = -5000;
    D._lmTextAtlas = { gl, banks: [{ start: 0, src: { destroy() { count++; } } }, { start: 1, src: { destroy() { throw Error('fixture'); } } }],
        layers: 2, code: [0, 1], alloc: { pages: [{}, {}] } };
    callbacks[1]();
    check('text idle: lost context still releases Pixi sources, one failure cannot prevent other bank cleanup',
        count === 1 && D._lmTextAtlas === null && D._lmTextIdleTimer === 0);
}
/* PX-STATIC-SKIN-OWNERSHIP, PX-SKIN-PENDING-EPOCH, PX-SKIN-SCHEDULER: the static skin upload reserves its layer
 * before the first write and publishes after it, pending identity per node and key, and the upload queues
 * keep their next frame and close every handed-over bitmap when something throws */
{
    type Job = { node: object; keys: string[]; gen: number; sync: boolean; bmp: unknown; seen: number; bytes: number; clip?: boolean; decoding?: boolean };
    interface SkinUp {
        glSkinMap: Record<string, number>; glSkinNodeMap: WeakMap<object, number>; _lmSkinPend: { nodes: WeakMap<object, Job>; keys: Record<string, Job> } | null;
        _lmSkinReady: Job[]; _lmSkinRaf: number; _lmSkinQBytes: number; _lmGlGen: number; glSkinArray: object | null; glSkinArray2: object | null; _dst: object;
        uploadSkinTexture(u: string, node: object): number; _lmUploadSkinJob(job: Job, bmp: unknown): void;
        _lmSkinLayerFree(peek?: boolean): number; _lmQueueSkinUpload(): boolean; _lmSkinArrayOf(l: number): object | null;
        _lmSkinPurge(q: Job[]): void; _lmScheduleSkinUploads(): void; _lmDropSkinJob(job: Job): void; _lmSkinGl(peek?: boolean): unknown;
        _lmSkinSized(n: object): object; _lmSkinGpuPut(): boolean; _lmUploadSkinTick?: unknown; _lmSkinUpTick?: (s: number) => void;
    }
    const raf: Array<(s: number) => void> = [];
    let failAt = '', lost = false, writes = 0, onWrite: (() => void) | null = null;
    const gl = new Proxy({} as Record<string, unknown>, { get: (t, k: string) => k in t ? t[k] : (...a: unknown[]) => {
        if (k === failAt || k === 'bindTexture' && failAt === 'unbind' && a[1] === null) { failAt = ''; throw new Error(k + ' threw'); }
        if (k === 'texSubImage3D') { writes++; if (onWrite) onWrite(); }
        return k === 'isContextLost' ? lost : undefined;
    } });
    const owners: Record<number, unknown> = {};
    const make = (): SkinUp => {
        const S = vm.runInNewContext('({' + ['uploadSkinTexture', '_lmUploadSkinJob', '_lmSkinLayerStore', '_lmDropSkinJob', '_lmUnlinkSkinJob',
            '_lmStaticSkinJobCurrent', '_lmSkinStale', '_lmSkinPurge', '_lmScheduleSkinUploads', '_lmSkinPutSame'].map((n) => method(shaders, n)).concat(RAWGL).join(',') + '})', {
            WeakMap, WeakRef, window: {}, requestAnimationFrame: (f: (s: number) => void) => raf.push(f),
            lmSkinLayerTake: (_st: unknown, layer: number, owner: unknown) => { const old = owners[layer]; owners[layer] = owner; return old; },
            lmSkinJobsRun: (q: Job[], _b: number, ms: number, _c: unknown, _n: number, _s: number, run: (j: Job) => void) => { while (q.length) run(q.shift()!); return ms; },
            lmClockMs: () => 0, lmSkinSlack: () => 0, lmSkinJobPick: () => 0
        }) as SkinUp;
        return Object.assign(S, { glSkinArray: {}, glSkinMap: {}, glSkinNodeMap: new WeakMap(), _lmSkinPend: { nodes: new WeakMap(), keys: {} }, _lmGlGen: 1,
            _glSkinFrame: 1, _lmSkinQBytes: 0, _lmSkinRaf: 0, _lmSkinReady: [], _lmSkinGl: () => gl, _lmSkinLayers: () => ({}), _lmSkinLayerFree: () => 0,
            _lmQueueSkinUpload: () => false, _dst: {}, _lmSkinArrayOf(this: { _dst: object }) { return this._dst; }, _lmSkinSized: (n: object) => n,
            _lmSkinGpuPut: () => false, _lmSkinLayerKey() {} });
    };
    /* the skin on layer 0 before: URL 'old' and its alias 'alias', node oldNode; an unrelated skin on layer 1 */
    const seed = (S: SkinUp) => {
        const oldNode = {}, other = {};
        delete owners[0]; delete owners[1];
        (S as unknown as { _lmSkinLayerStore(l: number, n: object, k: string[]): void })._lmSkinLayerStore(0, oldNode, ['old', 'alias']);
        (S as unknown as { _lmSkinLayerStore(l: number, n: object, k: string[]): void })._lmSkinLayerStore(1, other, ['other']);
        Object.assign(S.glSkinMap, { old: 0, alias: 0, other: 1 }); S.glSkinNodeMap.set(oldNode, 0); S.glSkinNodeMap.set(other, 1);
        return { oldNode, other };
    };
    const own: string[] = [];
    const ownCase = (name: string, asyncPath: boolean, fail: string, kept: boolean) => {
        const S = make(), { oldNode, other } = seed(S), node = { width: 512, height: 512 };
        if (fail === 'prep') S._lmSkinSized = () => { throw new Error('prep'); };
        if (fail === 'gpuPut') S._lmSkinGpuPut = () => { throw new Error('gpu put after a write'); };
        failAt = fail === 'write' ? 'texSubImage3D' : fail === 'unbind' ? 'unbind' : '';
        let r = -2;
        if (asyncPath) S._lmUploadSkinJob({ node, keys: ['new'], gen: 1, sync: fail !== 'gpuPut', bmp: null, seen: 1, bytes: 0 }, null);
        else r = S.uploadSkinTexture('new', node);
        failAt = '';
        const oldKept = S.glSkinMap.old === 0 && S.glSkinMap.alias === 0 && S.glSkinNodeMap.get(oldNode) === 0;
        const oldGone = S.glSkinMap.old === undefined && S.glSkinMap.alias === undefined && S.glSkinNodeMap.get(oldNode) === undefined;
        const ok = (fail ? S.glSkinMap.new === -1 && S.glSkinNodeMap.get(node) === undefined && (asyncPath || r === -1) && (kept ? oldKept : oldGone)
            : S.glSkinMap.new === 0 && S.glSkinNodeMap.get(node) === 0 && (asyncPath || r === 0) && oldGone) &&
            S.glSkinMap.other === 1 && S.glSkinNodeMap.get(other) === 1;
        if (!ok) own.push(name);
    };
    ownCase('sync source failure', false, 'prep', true); ownCase('sync write throws', false, 'write', false);
    ownCase('sync unbind throws', false, 'unbind', false); ownCase('sync success', false, '', false);
    ownCase('async source failure', true, 'prep', true); ownCase('async write throws', true, 'write', false);
    ownCase('async unbind throws', true, 'unbind', false); ownCase('async GPU put throws', true, 'gpuPut', false); ownCase('async success', true, '', false);
    check('PX-STATIC-SKIN-OWNERSHIP: a failed source keeps the old skin; a throw from the write on drops the old URL, alias and node and does not advertise the new owner; success publishes it (sync and queued)',
        own.length === 0, own.join(', '));

    /* #74 PX-STATIC-SKIN-OWNERSHIP D: a write during which the context generation, the first skin array or the
     * layer's array changed, or the context was lost, publishes nothing (and marks nothing failed: the next draw
     * asks again); the reserved layer's old keys stay dropped, an unrelated skin keeps its keys */
    const guard: string[] = [];
    const guardCase = (name: string, asyncPath: boolean, change: (S: SkinUp) => void) => {
        const S = make(), { oldNode, other } = seed(S), node = { width: 512, height: 512 };
        if (asyncPath) S._lmSkinGpuPut = () => { change(S); return true; }; else onWrite = () => change(S);
        let r = -2;
        if (asyncPath) S._lmUploadSkinJob({ node, keys: ['new'], gen: 1, sync: false, bmp: null, seen: 1, bytes: 0 }, null);
        else r = S.uploadSkinTexture('new', node);
        onWrite = null; lost = false;
        const ok = !('new' in S.glSkinMap) && S.glSkinNodeMap.get(node) === undefined && (asyncPath || r === -1) &&
            S.glSkinMap.old === undefined && S.glSkinNodeMap.get(oldNode) === undefined && S.glSkinMap.other === 1 && S.glSkinNodeMap.get(other) === 1;
        if (!ok) guard.push(name);
    };
    for (const a of [false, true]) {
        const p = a ? 'async ' : 'sync ';
        guardCase(p + 'context generation', a, (S) => { S._lmGlGen++; });
        guardCase(p + 'first skin array replaced', a, (S) => { S.glSkinArray = {}; });
        guardCase(p + 'layer array replaced', a, (S) => { S._dst = {}; });
        guardCase(p + 'context lost', a, () => { lost = true; });
    }
    check('PX-STATIC-SKIN-OWNERSHIP D: a skin write across a context generation, a replaced skin array or a lost context publishes neither the new URL nor the node (sync and queued)',
        guard.length === 0, guard.join(', '));

    /* #74 PX-SKIN-BANK-RESIDENCY 2: a layer without a valid array (128 without a second one, -1, 100000) is
     * refused before its owner is reserved or anything is written; the URL is not marked failed */
    const arrOf = (vm.runInNewContext('({' + method(shaders, '_lmSkinArrayOf') + '})', {}) as { _lmSkinArrayOf(l: number): object | null })._lmSkinArrayOf;
    const refused: string[] = [];
    for (const layer of [128, -1, 100000]) {
        for (const a of [false, true]) {
            const S = make(), { oldNode } = seed(S), node = { width: 512, height: 512 };
            Object.assign(S, { glSkinArray2: null, _lmSkinArrayOf: arrOf, _lmSkinLayerFree: () => layer });
            writes = 0;
            let r = -2;
            if (a) S._lmUploadSkinJob({ node, keys: ['new'], gen: 1, sync: true, bmp: null, seen: 1, bytes: 0 }, null);
            else r = S.uploadSkinTexture('new', node);
            if (!(writes === 0 && !('new' in S.glSkinMap) && S.glSkinNodeMap.get(node) === undefined && (a || r === -1) && !(layer in owners) &&
                S.glSkinMap.old === 0 && S.glSkinNodeMap.get(oldNode) === 0)) refused.push((a ? 'async ' : 'sync ') + layer);
        }
    }
    let putCalls = 0;
    const putGl = new Proxy({}, { get: () => () => { putCalls++; } });
    const Gp = vm.runInNewContext('({' + method(shaders, '_lmSkinGpuPut') + '})', {}) as { _lmSkinGpuPut(src: unknown, layer: number, copy: boolean): boolean };
    Object.assign(Gp, { _lmSkinPut: {}, _lmSkinGl: () => putGl, _lmSkinArrayOf: arrOf, glSkinArray: {}, glSkinArray2: null, _lmGlStReset() { } });
    const putRefused = [128, -1, 100000, 0.5].every((l) => Gp._lmSkinGpuPut({}, l, false) === false) && putCalls === 0;
    check('PX-SKIN-BANK-RESIDENCY 2: an upload (sync, queued, GPU put) to a layer with no valid skin array writes nothing, reserves nothing and marks nothing failed',
        refused.length === 0 && putRefused, refused.join(', ') + (putRefused ? '' : ' gpuPut'));

    /* #74 PX-SKIN-BANK-RESIDENCY 1: before a job is admitted only the non-growing layer check runs; the layer
     * (and a second array with it) is taken only by the upload that writes, after its source is ready */
    const order = (asyncPath: boolean, queued: boolean): string => {
        const S = make(), calls: string[] = [];
        S._lmSkinLayerFree = (peek?: boolean) => { calls.push(peek ? 'peek' : 'take'); return 0; };
        S._lmQueueSkinUpload = () => { calls.push('queue'); return queued; };
        S._lmSkinSized = (n: object) => { calls.push('source'); return n; };
        if (asyncPath) S._lmUploadSkinJob({ node: { width: 512, height: 512 }, keys: ['new'], gen: 1, sync: true, bmp: null, seen: 1, bytes: 0 }, null);
        else S.uploadSkinTexture('new', { width: 512, height: 512 });
        return calls.join(' ');
    };
    const orders = [order(false, true), order(false, false), order(true, false)];
    check('PX-SKIN-BANK-RESIDENCY 1: the admission check does not take a layer (no second array for a skin that is not queued); a sync or queued upload takes it after its source',
        orders.join('|') === 'peek queue|peek queue source take|peek source take', orders.join('|') === 'peek queue|peek queue source take|peek source take' ? '' : orders.join(' | '));

    /* pending identity: an obsolete key owner under the current node's job loses only its identity */
    const P = make(), node = { width: 512, height: 512 }, cur: Job = { node, keys: [], gen: 1, sync: false, bmp: null, seen: 1, bytes: 0 };
    const stale: Job = { node: {}, keys: ['u'], gen: 0, sync: false, bmp: null, seen: 1, bytes: 1048576, decoding: true };
    P._lmSkinQBytes = 1048576; P._lmSkinPend!.nodes.set(node, cur); P._lmSkinPend!.nodes.set(stale.node, stale); P._lmSkinPend!.keys.u = stale;
    const pr = P.uploadSkinTexture('u', node);
    const closed: string[] = [];
    const ready = (n: string, j: Job) => Object.assign(j, { bmp: { close() { closed.push(n); } } });
    const replaced: Job = ready('replaced', { node: {}, keys: [], gen: 1, sync: false, bmp: null, seen: 1, bytes: 0 });
    P._lmSkinPend!.nodes.set(replaced.node, { ...replaced });
    const q = [ready('current', cur), replaced];
    P._lmSkinPurge(q);
    check('PX-SKIN-PENDING-EPOCH: an obsolete key job under a current node job is unlinked (its bytes kept) and the key aliases the current job; the purge keeps only jobs that still own their pending node',
        pr === -1 && P._lmSkinPend!.keys.u === cur && cur.keys.join() === 'u' && !P._lmSkinPend!.nodes.get(stale.node) && P._lmSkinQBytes === 1048576 && stale.bytes === 1048576 &&
        q.length === 1 && q[0] === cur && closed.join() === 'replaced');

    /* the bitmap consumer closes what it was handed even when the pending cleanup or the context lookup throws */
    const closes: number[] = [];
    for (const k of ['drop', 'gl', 'none']) {
        const U = make(), bmp = { n: 0, close() { this.n++; } };
        if (k === 'drop') U._lmDropSkinJob = () => { throw new Error('drop'); };
        if (k === 'gl') U._lmSkinGl = () => { throw new Error('gl'); };
        if (k === 'none') U._lmSkinGl = () => null;
        let threw = false;
        try { U._lmUploadSkinJob({ node: {}, keys: [], gen: 1, sync: false, bmp: null, seen: 1, bytes: 0 }, bmp); } catch (e) { threw = true; }
        closes.push(threw ? -1 : bmp.n);
    }
    /* the GPU tick: a purge that throws once still asks for the next frame, which drains the queue */
    const G = make(), job: Job = { node: {}, keys: [], gen: 1, sync: true, bmp: null, seen: 1, bytes: 0 };
    G._lmSkinPend!.nodes.set(job.node, job); G._lmSkinReady = [job];
    let purgeFail = true, uploaded = 0, tickThrew = false;
    const purge = G._lmSkinPurge.bind(G);
    G._lmSkinPurge = (qq: Job[]) => { if (purgeFail) { purgeFail = false; throw new Error('purge'); } purge(qq); };
    G._lmUploadSkinJob = () => { uploaded++; };
    raf.length = 0; G._lmScheduleSkinUploads();
    try { raf.shift()!(1); } catch (e) { tickThrew = true; }
    const rearmed = raf.length === 1 && G._lmSkinRaf === 1;
    raf.shift()!(2);
    check('PX-SKIN-SCHEDULER: _lmUploadSkinJob closes the handed-over bitmap once when the pending cleanup or the context lookup throws, or there is no context',
        closes.join() === '1,1,1', closes.join());
    check('PX-SKIN-SCHEDULER: a GPU tick whose purge throws lets the error out but asks for the next frame, which uploads the waiting job (no frame once empty)',
        tickThrew && rearmed && uploaded === 1 && G._lmSkinReady.length === 0 && raf.length === 0);
    /* the CPU tick: a trim that throws once still asks for the next frame (or timer) */
    const appSrc = R('LMexpress/engine/core/app/app-skin-jobs.js'), cpuRaf: Array<(s: number) => void> = [];
    const C = vm.runInNewContext('({' + method(appSrc, '_lmSkinJobsSchedule') + '})', {
        document: { hidden: false, addEventListener() { /* no visibility change here */ } }, requestAnimationFrame: (f: (s: number) => void) => cpuRaf.push(f),
        lmSkinJobsRun: (q: unknown[], _b: number, ms: number) => { q.length = 0; return ms; }, lmClockMs: () => 0, lmSkinSlack: () => 0
    }) as { _lmSkinJobs: unknown[]; _lmSkinJobRaf: number; _lmSkinJobTrim(): void; _lmSkinJobRun(): void; _lmSkinJobsSchedule(): void };
    let trimFail = true, cpuThrew = false;
    Object.assign(C, { _lmSkinJobs: [{}], _lmSkinJobRaf: 0, _lmSkinJobTrim() { if (trimFail) { trimFail = false; throw new Error('trim'); } }, _lmSkinJobRun() {} });
    C._lmSkinJobsSchedule();
    try { cpuRaf.shift()!(1); } catch (e) { cpuThrew = true; }
    const cpuRearmed = cpuRaf.length === 1;
    cpuRaf.shift()!(2);
    check('PX-SKIN-SCHEDULER: a CPU tick whose trim throws lets the error out but asks for the next frame, which runs the waiting job (no frame once empty)',
        cpuThrew && cpuRearmed && C._lmSkinJobs.length === 0 && cpuRaf.length === 0);
}
/* CPU decode results may outlive their URL reservation as well. */
{
    const appSource = R('LMexpress/engine/core/app/app-skin-jobs.js');
    const A = vm.runInNewContext('({' + ['_lmSkinJobDropOne', '_lmSkinJobRun'].map(n => method(appSource, n)).join(',') + '})') as {
        _lmSkinDecodeWait: unknown[];
        _lmSkinJobs: unknown[];
        _lmSkinJobMap: Map<string, unknown>;
        _pendingSkinLoads: Set<string>;
        _lmSkinCanvases: (u: string) => void;
        _lmSkinJobDropOne: (j: unknown) => void;
        _lmSkinJobRun: (j: unknown) => void;
    };
    const url = 'fixture', cache: Record<string, unknown> = {}, old = { url, img: cache, obj: { old: true } }, current = { url, img: cache, obj: { current: true } };
    const made: unknown[] = [];
    Object.assign(A, { _lmSkinDecodeWait: [old], _lmSkinJobs: [current], _lmSkinJobMap: new Map([[url, current]]),
        _pendingSkinLoads: new Set([url]), _lmSkinCanvases: (u: string) => made.push(u) });
    A._lmSkinJobDropOne(old);
    check('CPU decode: obsolete removal cannot clear replacement URL reservation',
        A._lmSkinDecodeWait.length === 0 && A._lmSkinJobMap.get(url) === current && A._pendingSkinLoads.has(url));
    A._lmSkinJobRun(old);
    check('CPU decode: obsolete ready job cannot publish an image or enqueue its canvases',
        !cache[url] && made.length === 0 && A._pendingSkinLoads.has(url));
    A._lmSkinJobRun(current);
    check('CPU decode: current job publishes once and releases reservation',
        cache[url] === current.obj && made.join() === url && !A._pendingSkinLoads.has(url) && !A._lmSkinJobMap.has(url));
}
/* PX-CPU-SKIN-IDENTITY: an obsolete waiting job takes no decode slot, a decode completion starts the next one even when
 * scheduling throws, and the animated circle ('_cached' + the cache object) is counted and dropped with its URL */
{
    /* _lmSkinDecodeNext: app-skin-jobs.js, _lmTrimSkinCache: app-skin-lookup.js (out of app-skins.js: #80 E2) */
    const appSource = R('LMexpress/engine/core/app/app-skin-jobs.js') + '\n' + R('LMexpress/engine/core/app/app-skin-lookup.js');
    type CJob = { url: string; obj: { decode(): unknown } };
    const settle: Array<() => void> = [], decoded: string[] = [], bytesSeen: string[] = [];
    const job = (u: string, n: string): CJob => ({ url: u, obj: { decode() { decoded.push(n); return new Promise<void>((r) => settle.push(r)); } } });
    const A = vm.runInNewContext('({' + ['_lmSkinDecodeNext', '_lmTrimSkinCache'].map(n => method(appSource, n)).join(',') + '})', {
        lmSkinJobPick: () => 0, Date, window: { navigator: {} },
        /* the decode deadline (8 s, checked in skincache.js) does not fire here */
        setTimeout: () => 0, clearTimeout: () => { },
        lmSkinBytes: (o: Array<{ width: number }>) => o.reduce((s, x) => s + x.width, 0), lmSkinByteBudget: () => 1e12,
        lmSkinCachePickEvict: (held: Array<[string, number, number]>) => {
            held.forEach((h) => bytesSeen.push(h[0] + ':' + h[2]));
            return held.filter((h) => h[0] === 'gone').map((h) => h[0]);
        }
    }) as {
        _lmSkinDecodeWait: CJob[]; _lmSkinJobs: CJob[]; _lmSkinJobMap: Map<string, CJob>; _lmSkinDecoding: number; _lmSkinDecodeMax: number;
        _lmSkinJobsSchedule(): void; _lmSkinDecodeNext(): void; _lmTrimSkinCache(): void; customSkinsCache: Record<string, unknown>; _lmSkinUse: Map<string, number>;
    };
    const stale = job('a', 'stale'), cur = job('a', 'current'), next = job('b', 'next');
    let scheduleFail = true;
    Object.assign(A, { _lmSkinDecodeWait: [stale, cur, next], _lmSkinJobs: [], _lmSkinJobMap: new Map([['a', cur], ['b', next]]), _lmSkinDecoding: 0, _lmSkinDecodeMax: 1,
        _lmSkinJobsSchedule() { if (scheduleFail) { scheduleFail = false; throw new Error('schedule'); } } });
    A._lmSkinDecodeNext();
    const firstOnly = decoded.join() === 'current' && A._lmSkinDecoding === 1 && A._lmSkinDecodeWait.length === 1;
    asyncChecks.push((async () => {
        /* the scheduling error still leaves the completion (an unhandled rejection in a page): seen here, not fatal */
        const rejected: string[] = [], onRej = (e: unknown) => { rejected.push(String((e as Error).message)); };
        process.on('unhandledRejection', onRej);
        settle[0]();
        await new Promise<void>((r) => setTimeout(r, 0));
        process.removeListener('unhandledRejection', onRej);
        check('PX-CPU-SKIN-IDENTITY: an obsolete waiting job is skipped without a decode slot; a completion whose scheduling throws still starts the next decode',
            firstOnly && A._lmSkinJobs[0] === cur && decoded.join() === 'current,next' && A._lmSkinDecoding === 1 && rejected.join() === 'schedule', decoded.join() + ' / ' + rejected.join());
    })());
    const anim = '_cached' + String({}), pic = (w: number) => ({ width: w });
    Object.assign(A, { _lmSkinCacheMax: 10, _lmSkinTrimAt: 0, _lmActiveSkinKeys: () => [], _lmSkinUse: new Map([['gone', 1], ['kept', 1]]),
        customSkinsCache: { gone: pic(1), ['gone' + anim]: pic(10), ['kept' + anim]: pic(100) } });
    A._lmTrimSkinCache();
    const held = Object.keys(A.customSkinsCache).join();
    check('PX-CPU-SKIN-IDENTITY: the animated circle key counts in the bytes of its URL and is dropped with that URL, kept with one that stays (also when it is all the URL holds)',
        anim === '_cached[object Object]' && bytesSeen.join() === 'gone:11,kept:100' && held === 'kept' + anim && A._lmSkinUse.has('kept') && !A._lmSkinUse.has('gone'),
        held + ' / ' + bytesSeen.join());
}
/* Memory pressure must affect only cold, privately owned resources. */
{
    const D = page('', makeStorage()).dr;
    const stride = 11, base = stride * 256;
    const make = (own: boolean) => {
        const data = new Float32Array(base * 16);
        return { stride, data, buf: { data, unloaded: 0, unload() { this.unloaded++; } }, geom: { unloaded: 0, unload() { this.unloaded++; } }, own, n: 64, dirty: false };
    };
    const A = make(true), borrowed = make(false), capacity = A.data.length;
    for (let i = 0; i < 599; i++) { A.n = 64; D._lmPxArenaReset(A); }
    check('arena retention: no shrink before 600 low-use frames', A.data.length === capacity);
    A.n = 64; D._lmPxArenaReset(A);
    check('arena retention: sustained low use shrinks private array and its buffer together',
        A.data.length === base && A.buf.data === A.data && A.buf.unloaded === 1 && A.geom.unloaded === 1 && A.n === 0);
    const input = Float32Array.from({ length: stride * 700 }, (_, i) => i);
    D._lmPxArenaPut(A, input, 0, 700);
    check('arena retention: subsequent burst regrows and preserves instance bytes',
        A.n === 700 && A.data.length >= input.length && input.every((x, i) => A.data[i] === x));
    for (let i = 0; i < 700; i++) { borrowed.n = 0; D._lmPxArenaReset(borrowed); }
    check('arena retention: borrowed cell buffers are never shrunk', borrowed.data.length === capacity && borrowed.buf.unloaded === 0 && borrowed.geom.unloaded === 0);
    const busy = make(true);
    for (let i = 0; i < 1200; i++) { busy.n = i % 300 === 299 ? 2000 : 32; D._lmPxArenaReset(busy); }
    check('arena retention: periodic busy frames prevent shrink churn', busy.data.length === capacity);
    const peak = make(true);
    for (let i = 0; i < 600; i++) { peak.n = i === 50 ? 800 : 64; D._lmPxArenaReset(peak); }
    check('arena retention: shrink target preserves twice recent peak, not only last frame',
        peak.data.length === 800 * stride * 2);
}
/* B43c.7: two special pictures of one cell at the ordered slots 2.70 / 2.75 (the real _lmPixiSuffixSpecial,
 * _lmPixiSpecialOrder and _lmPixiSuffixRecord), then ring / nick; a third, a repeated name, an order regression,
 * an unconfirmed prefix or no mirror is refused with the barrier; hue only for Gladiator, as the sixth argument */
{
    const pg = page('', makeStorage());
    type SpTx = { ops: Array<Record<string, unknown>>; lastOrder: number; bailed: boolean; rasterBacked: boolean; rasterPainted: number };
    const D = pg.dr as unknown as Record<string, unknown> & {
        _lmPixiSuffixSpecial(cell: unknown, style: unknown, name: string, img: unknown, x: number, y: number, w: number, h: number, mirror?: boolean): boolean;
        _lmPixiSpecialOrder(tx: SpTx): number; _lmPixiSuffixRecord(tx: SpTx, order: number, op: unknown): boolean };
    (pg.ctx as Record<string, unknown>).lmSpecialStaticReady = (_n: string, img: { cert?: boolean }) => img.cert === true;
    let barriers = 0, tx: SpTx | null = null;
    const targetArgs: unknown[][] = [];
    const budget = () => ({ n: 0, pixels: 0, glows: 0, glowPixels: 0, polySlots: 0, polyPixels: 0 });
    Object.assign(D, {
        _lmMkClean: () => true,
        _lmPixiSuffixHasBody: () => true,
        _lmPixiSuffixBarrier: () => { barriers++; },
        _lmPixiLiveRectPlacement: () => ({ x: 0, y: 0, w: 10, h: 10, dpr: 1 }),
        _lmPixiSuffixState: (st: { globalAlpha: number; filter: string }) => ({ globalAlpha: st.globalAlpha, filter: st.filter, shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0 }),
        _lmPixiSuffixTarget: (_c: unknown, _s: unknown, ...a: unknown[]) => { targetArgs.push(a); return tx ? { tx, target: { P: {}, S: {}, budget: budget() } } : null; }
    });
    const img = (k: number, cert = true) => ({ naturalWidth: 100, naturalHeight: 100, _lmDrawn: 1, src: 'p' + k + '.png', currentSrc: 'p' + k + '.png', cert });
    const st = (alpha = 0.6, filter = 'none') => ({ imageSmoothingEnabled: true, imageSmoothingQuality: 'low', globalAlpha: alpha, filter });
    const cell = { removed: false };
    const sp = (name: string, im: unknown, s = st(), mirror = true) => D._lmPixiSuffixSpecial(cell, s, 'iconSpecialSkinEffects' + name, im, 0, 0, 10, 10, mirror);
    const mkTx = (ops: Array<Record<string, unknown>>, lastOrder: number): SpTx => ({ ops: ([{ kind: 'jelly' }] as Array<Record<string, unknown>>).concat(ops), lastOrder, bailed: false, rasterBacked: true, rasterPainted: ops.length + 1 });
    const orderOk = D._lmPixiSpecialOrder(mkTx([], 1)) === 2.70 && D._lmPixiSpecialOrder(mkTx([{ kind: 'special' }], 2.70)) === 2.75 &&
        D._lmPixiSpecialOrder(mkTx([{ kind: 'special' }, { kind: 'special' }], 2.75)) === -1 && D._lmPixiSpecialOrder(mkTx([], 2.75)) === -1;
    tx = mkTx([], 1);
    const i1 = img(1), i2 = img(2);
    const first = sp('Hat3', i1, st(0.6));
    tx.rasterPainted = tx.ops.length;
    const second = sp('Mask', i2, st(0.3));
    tx.rasterPainted = tx.ops.length;
    const ring = D._lmPixiSuffixRecord(tx, 3, { kind: 'ring' });
    tx.rasterPainted = tx.ops.length;
    const nick = D._lmPixiSuffixRecord(tx, 3.5, { kind: 'nick' });
    const two = tx.ops.slice(1, 3) as Array<{ specialName: string; img: unknown; state: { globalAlpha: number } }>;
    const pairOk = first && second && ring && nick && tx.lastOrder === 3.5 && tx.ops.length === 5 &&
        two[0].specialName === 'iconSpecialSkinEffectsHat3' && two[1].specialName === 'iconSpecialSkinEffectsMask' && two[0].img === i1 && two[1].img === i2 &&
        two[0].state.globalAlpha === 0.6 && two[1].state.globalAlpha === 0.3 && barriers === 0;
    const refuse = (t: SpTx, name: string, im: unknown, s = st(), mirror = true) => { tx = t; const b0 = barriers, n0 = t.ops.length; return !sp(name, im, s, mirror) && barriers === b0 + 1 && t.ops.length === n0; };
    const refusals = {
        third: refuse(mkTx([{ kind: 'special', specialName: 'a' }, { kind: 'special', specialName: 'b' }], 2.75), 'Smoke', img(3)),
        duplicate: refuse(mkTx([{ kind: 'special', specialName: 'iconSpecialSkinEffectsHat3' }], 2.70), 'Hat3', img(4)),
        regression: refuse(mkTx([{ kind: 'ring' }], 3), 'Hat3', img(5)),
        unconfirmed: refuse(Object.assign(mkTx([], 1), { rasterPainted: 0 }), 'Hat3', img(6)),
        noMirror: refuse(mkTx([], 1), 'Hat3', img(7), st(), false),
        uncertified: refuse(mkTx([], 1), 'Hat3', img(8, false)),
        hueNotGladiator: refuse(mkTx([], 1), 'Mask', img(9), st(0.6, 'hue-rotate(-0.25turn)')),
        otherFilter: refuse(mkTx([], 1), 'Gladiator', img(10), st(0.6, 'sepia(1)'))
    };
    targetArgs.length = 0;
    tx = mkTx([], 1);
    const glad = sp('Gladiator', img(11), st(0.6, 'hue-rotate(-0.25turn)'));
    tx = mkTx([], 1);
    const plain = sp('Mask', img(12));
    const argsOk = glad && plain && targetArgs.length === 2 && targetArgs[0].join() === 'false,true,true,true' && targetArgs[1].join() === 'false,true,true,false';
    check('PX-B43c.7: special pictures at 2.70 / 2.75 then ring / nick; third, duplicate, order regression, unconfirmed prefix, no mirror, uncertified, stray hue refused (barrier); hue only as the sixth argument',
        orderOk && pairOk && Object.values(refusals).every(Boolean) && argsOk,
        JSON.stringify({ orderOk, pairOk, refusals, argsOk, targetArgs }));
}
/* B43c.7: the native special commit (real _lmPixiLiveSpecialCommit, _lmPixiLiveMaskReserveAbort, _lmPixiFxFrame):
 * a same-frame hue key conflict, a source changed before present, a reserve or insert failure: refused, the borrowed
 * sprite hidden and unfiltered, counters and budget unchanged; a committed hue filter is dropped at the next frame */
{
    const pg = page('', makeStorage());
    const D = pg.dr as unknown as Record<string, unknown> & { _lmPixiLiveSpecialCommit(t: unknown, op: unknown): boolean; _lmPixiFxFrame(P: unknown): void };
    type SpSprite = { visible: boolean; filters: unknown[] | null; mask: unknown; parent: unknown; destroyed: boolean; x?: number; alpha?: number };
    const run = (mode: 'hueConflict' | 'sourceChanged' | 'reserveFail' | 'insertFail' | 'ok') => {
        const sprite: SpSprite = { visible: true, filters: null, mask: null, parent: null, destroyed: false };
        const hueFilters = [{ id: 'hue' }];
        let reserves = 0;
        const P = { frameN: 5, linkFail: '' } as Record<string, unknown>;
        const layer = { sprites: [] as unknown[], spriteN: 0, virusGraphicN: 0, removedFiltered: undefined as unknown[] | undefined };
        const budget = { n: 0, pixels: 0, glows: 0, glowPixels: 0, polySlots: 0, polyPixels: 0 };
        const t = { P, S: {}, layer, budget, pool: { children: [] as unknown[], _lmPxN: 0 }, committed: [] as unknown[] };
        Object.assign(D, {
            _lmPixiLiveSpecialSourceValid: () => mode !== 'sourceChanged',
            _lmPixiLiveRectPlacement: () => ({ x: 1, y: 2, w: 10, h: 10, dpr: 1 }),
            _lmPixiRemovedHue: () => mode === 'hueConflict' ? null : hueFilters,
            _lmPixiRemovedReserve: (ly: { spriteN: number }) => { reserves++; if (mode === 'reserveFail') return null; ly.spriteN++; return sprite; },
            _lmPixiLiveTailInsert: (tt: { committed: unknown[] }, ns: unknown[], cfg: () => void) => { if (mode === 'insertFail') return 'failed'; cfg(); tt.committed.push(...ns); return 'committed'; }
        });
        const op = { kind: 'special', specialName: 'iconSpecialSkinEffectsGladiator', x: 0, y: 0, w: 10, h: 10, state: { globalAlpha: 0.6, filter: 'hue-rotate(-0.25turn)' } };
        const ok = D._lmPixiLiveSpecialCommit(t, op);
        return { ok, reserves, sprite, layer, budget, P, hueFilters, op };
    };
    const conflict = run('hueConflict'), changed = run('sourceChanged'), resFail = run('reserveFail'), insFail = run('insertFail'), good = run('ok');
    const refusedClean = (r: ReturnType<typeof run>, reserves: number) => !r.ok && r.reserves === reserves && r.layer.spriteN === 0 && r.budget.n === 0 && r.budget.pixels === 0 &&
        !r.P.linkFail && !(r.layer.removedFiltered && r.layer.removedFiltered.length);
    const refusals = { conflict: refusedClean(conflict, 0), changed: refusedClean(changed, 0), resFail: refusedClean(resFail, 1),
        insFail: refusedClean(insFail, 1) && !insFail.sprite.visible && insFail.sprite.filters === null };
    const goodOk = good.ok && good.sprite.filters === good.hueFilters && good.sprite.alpha === 0.6 && good.layer.removedFiltered!.length === 1 && good.budget.n === 1 &&
        (good.P.liveClipChecks as unknown[]).indexOf(good.op) >= 0;
    const Ly = { removedMasked: [], removedFiltered: good.layer.removedFiltered, c: { children: [] }, used: {}, pools: {}, groupN: 0, spriteN: 1, virusGraphicN: 0, tileN: 0,
        tgt: { n: 0, ownN: 0 }, open: false, ctx: { b: null, into: null } };
    D._lmPixiFxFrame({ frameN: 6, fx: [Ly] });
    check('PX-B43c.7: native special commit: hue key conflict, changed source, reserve and insert failure refused cleanly; the hue filter reference dropped at the next frame',
        Object.values(refusals).every(Boolean) && goodOk && good.sprite.filters === null && Ly.removedFiltered!.length === 0,
        JSON.stringify({ refusals, goodOk, filtersAfter: good.sprite.filters }));
}
/* PX-DRAW-WORKING-SET 2: _lmPxArenaPut checks the caller's range before it changes the arena */
{
    const D = page('', makeStorage()).dr;
    const mk = () => ({ stride: 2, data: Float32Array.from([10, 11, 12, 13, 14, 15]), n: 0, dirty: false, own: true });
    const src = Float32Array.from([1, 2]);
    let bad = 0;
    for (const [from, count] of [[0, 3], [-1, 1], [0.5, 1], [0, -1], [0, NaN]] as [number, number][]) {
        const A = mk();
        let threw = false;
        try { D._lmPxArenaPut(A, src, from, count); } catch (e) { threw = true; }
        if (!(threw && A.n === 0 && !A.dirty && A.data.join() === '10,11,12,13,14,15')) bad++;
    }
    check('PX-DRAW-WORKING-SET: a bad arena range (short source, negative, fractional, NaN) throws before the arena changes', bad === 0, bad);
    const Z = mk(); Z.n = 2;
    check('PX-DRAW-WORKING-SET: count 0 returns the arena end without marking it dirty', D._lmPxArenaPut(Z, src, 1, 0) === 2 && !Z.dirty && Z.n === 2);
    const V = mk(); V.n = 1;
    const vb = D._lmPxArenaPut(V, Float32Array.from([7, 8, 9, 6]), 1, 1);
    check('PX-DRAW-WORKING-SET: a valid range is put at the arena end (base, n, data)', vb === 1 && V.n === 2 && V.dirty && V.data.join() === '10,11,9,6,14,15');
    const G = mk(); G.n = 3;
    D._lmPxArenaPut(G, Float32Array.from([1, 2, 3, 4]), 0, 2);
    check('PX-DRAW-WORKING-SET: growth keeps the arena prefix', G.n === 5 && G.data.length >= 10 && Array.from(G.data.subarray(0, 10)).join() === '10,11,12,13,14,15,1,2,3,4');
}
/* PX-DRAW-WORKING-SET 2b: _lmPxRunDraw draws a run only inside what its producer filled this frame
 * (an own arena: A.n; the borrowed cell buffer: A.live, the frame's packed count; an indexed run: the
 * geometry's index count inside its index buffer); out of range nothing is drawn and the frame fails */
{
    type RunDr = { _lmPixi: { linkFail?: string } | null; _lmPxRunDraw(r: unknown, D: unknown): void; _lmPxArenaReset(A: unknown): void };
    const D = page('', makeStorage()).dr as unknown as RunDr;
    let draws: string[] = [];
    const r = {
        gl: { FLOAT: 5126, vertexAttribPointer() { } },
        shader: { bind() { } }, state: { set() { } }, buffer: { bind() { } },
        geometry: { bind() { }, draw(mode: string, n: number, base: number, inst?: number) { draws.push(mode + ':' + n + ':' + base + ':' + (inst === undefined ? '-' : inst)); } }
    };
    const prog = { _attributeData: { a_x: { location: 0 } } };
    const inst = (o: { own: boolean; n: number; live?: number; len: number; bufLen?: number }) => {
        const data = new Float32Array(o.len), bufData = o.bufLen === undefined ? data : new Float32Array(o.bufLen);
        return { stride: 2, data, buf: { data: bufData, update() { } }, geom: {}, inst: [{ name: 'a_x', off: 0, size: 2 }], n: o.n, live: o.live, own: o.own, dirty: false, lowFrames: 0, lowPeak: 0 };
    };
    const idx = (count: number, len: number | null) => ({ indexed: true, geom: { indexCount: count, indexBuffer: len === null ? null : { data: new Uint32Array(len) } } });
    const draw = (A: unknown, base: number, n: number, fail0?: string) => {
        draws = [];
        const P: { linkFail?: string } = fail0 ? { linkFail: fail0 } : {};
        D._lmPixi = P;
        D._lmPxRunDraw(r, { A, shader: { glProgram: prog }, state: {}, base, n });
        return { drew: draws.join(), fail: P.linkFail || '' };
    };
    const bad = 'Pixi run range out of bounds';
    const cases: [string, ReturnType<typeof draw>, string, string][] = [
        ['own arena inside A.n', draw(inst({ own: true, n: 5, len: 10 }), 3, 2), 'triangle-strip:4:0:2', ''],
        ['own arena past A.n', draw(inst({ own: true, n: 5, len: 20 }), 4, 2), '', bad],
        ['own arena count beyond its data', draw(inst({ own: true, n: 5, len: 8 }), 0, 5), '', bad],
        ['negative base', draw(inst({ own: true, n: 5, len: 10 }), -1, 2), '', bad],
        ['fractional base', draw(inst({ own: true, n: 5, len: 10 }), 0.5, 2), '', bad],
        ['borrowed arena inside the packed count (A.n 0)', draw(inst({ own: false, n: 0, live: 4, len: 40 }), 0, 4), 'triangle-strip:4:0:4', ''],
        ['borrowed arena past the packed count (capacity is no proof)', draw(inst({ own: false, n: 0, live: 4, len: 40 }), 2, 3), '', bad],
        ['borrowed arena without a packed count this frame', draw(inst({ own: false, n: 0, len: 40 }), 0, 1), '', bad],
        ['borrowed arena whose GPU buffer is shorter than the count', draw(inst({ own: false, n: 0, live: 4, len: 40, bufLen: 6 }), 0, 4), '', bad],
        ['indexed inside the index count', draw(idx(12, 12), 6, 6), 'triangle-list:6:6:-', ''],
        ['indexed past the index count', draw(idx(12, 64), 6, 9), '', bad],
        ['indexed count beyond its index buffer', draw(idx(30, 12), 6, 9), '', bad],
        ['indexed without an index buffer', draw(idx(12, null), 0, 3), '', bad],
        ['an earlier failure kept', draw(inst({ own: true, n: 1, len: 2 }), 0, 2, 'first'), '', 'first']
    ];
    const wrong = cases.filter((c) => c[1].drew !== c[2] || c[1].fail !== c[3]).map((c) => c[0] + ' ' + JSON.stringify(c[1]));
    check('PX-DRAW-WORKING-SET 2b: a run draws only inside its producer\'s range of this frame (own, borrowed, indexed); out of range nothing is drawn and the frame fails', wrong.length === 0, wrong.join(' | '));
    const B = inst({ own: false, n: 0, live: 7, len: 40 });
    D._lmPxArenaReset(B);
    const own = inst({ own: true, n: 3, live: 9, len: 4096 });
    D._lmPxArenaReset(own);
    check('PX-DRAW-WORKING-SET 2b: the frame start clears a borrowed arena\'s packed count (an own arena keeps A.n as its count)', B.live === 0 && B.n === 0 && own.n === 0 && own.live === 9);
    /* drawPixiCellScene gives the ordered runs the count it packed, after the pack and before the
     * label pass that emits the runs */
    const scene = R('LMexpress/engine/core/render/render-pixi-cells.ts');
    const sc = scene.slice(scene.indexOf('drawPixiCellScene(cellsArray) {'));
    const pk = sc.indexOf('var n = this._lmCellPack('), lv = sc.indexOf('if (ord) this._lmPixiCellArena(P).live = n;'), tx = sc.indexOf('this.drawPixiTextPass(cellsArray, ord)');
    check('PX-DRAW-WORKING-SET 2b: the ordered frame publishes its packed count to the borrowed cell arena after the pack, before its runs are emitted', pk > 0 && lv > pk && tx > lv && /var A = this\._lmPixiCellArena\(P\);/.test(scene));
}
/* B41.9: the clipped picture of the live suffix on the real methods: the masked tail insert's
 * rollback matrix (_lmPixiLiveTailInsert), the clip commit's failures (_lmPixiLiveClipCommit) and
 * the video source checks of a committed clip before presentation (_lmPixiLiveClipSourceValid) */
{
    const pg = page('?renderer=pixi', makeStorage());
    const D = pg.dr as unknown as Record<string, unknown>;
    interface MNode { label: string; parent: MPool | null; visible: boolean; filters: unknown[] | null; mask: unknown; destroyed?: boolean;
        x?: number; y?: number; width?: number; height?: number; alpha?: number; clear?(): MNode; circle?(...a: number[]): MNode; fill?(c: number): MNode }
    interface MPool { children: MNode[]; _lmPxN: number; addChildAt(n: MNode, k: number): MNode; removeChild(n: MNode): MNode }
    type TailP = { linkFail?: string; liveSuffixQuarantine?: Set<unknown>; frameN?: number; liveClipChecks?: unknown[]; liveClipCheckF?: number };
    const node = (label: string, parent: MPool | null = null): MNode => ({ label, parent, visible: true, filters: null, mask: null });
    const mkPool = (size: number) => {
        const pool: MPool = {
            children: [], _lmPxN: size,
            removeChild(n) { const k = this.children.indexOf(n); if (k < 0) throw Error('missing'); this.children.splice(k, 1); n.parent = null; return n; },
            addChildAt(n, k) { if (n.parent) n.parent.removeChild(n); this.children.splice(k, 0, n); n.parent = this; return n; }
        };
        for (let i = 0; i < size + 1; i++) pool.children.push(node('old' + i, pool));
        return pool;
    };
    const tailInsert = D._lmPixiLiveTailInsert as (t: unknown, nodes: MNode[], cfg: () => void) => 'committed' | 'failed';
    /* 1. mask, then its sprite (masked by it in the configuration, as the clip commit): every failure
     * restores the exact prefix and count, detaches both nodes and the mask link, quarantines nothing;
     * a mask that cannot be detached retires the stage (linkFail) with the sprite quarantined */
    const modes = ['ok', 'configureAfterMask', 'addThrowBefore1', 'addThrowBefore2', 'addThrowAfter1', 'addThrowAfter2', 'publishThrow', 'maskDetachThrows'];
    let mScen = 0;
    const mBad: string[] = [];
    for (const size of [1, 4]) for (const anchorIdx of [0, size - 1]) for (const mode of modes) {
        mScen++;
        const P0: TailP = {}, pool = mkPool(size), old = pool.children.slice(0, size), tail = pool.children[size];
        const mask = node('mask'), sprite = node('sprite');
        let calls = 0;
        const add = pool.addChildAt.bind(pool);
        pool.addChildAt = (n, k) => {
            calls++;
            if (mode === 'addThrowBefore' + calls) throw Error('before');
            add(n, k);
            if (mode === 'addThrowAfter' + calls || mode === 'maskDetachThrows') throw Error('after');
            return n;
        };
        if (mode === 'publishThrow') {
            let v = true;
            Object.defineProperty(sprite, 'visible', { get: () => v, set: (nv: boolean) => { v = nv; if (nv && calls > 0) throw Error('publish'); } });
        }
        if (mode === 'maskDetachThrows') {
            let m: unknown = null;
            Object.defineProperty(sprite, 'mask', { get: () => m, set: (nv: unknown) => { if (nv === null && m !== null) throw Error('cannot detach'); m = nv; } });
        }
        const t = { P: P0, pool, anchor: old[anchorIdx], committed: [] as MNode[] };
        const out = tailInsert.call(D, t, [mask, sprite], () => {
            mask.filters = null;
            sprite.mask = mask;
            if (mode === 'configureAfterMask') throw Error('configure after the mask');
        });
        const fatal = mode === 'maskDetachThrows';
        let ok: boolean;
        if (mode === 'ok') {
            const want = old.slice(); want.splice(anchorIdx + 1, 0, mask, sprite);
            ok = out === 'committed' && pool._lmPxN === size + 2 && want.every((v, i) => pool.children[i] === v) && sprite.mask === mask &&
                t.committed.length === 2 && t.anchor === sprite && !P0.linkFail && !(P0.liveSuffixQuarantine && P0.liveSuffixQuarantine.size);
        } else if (fatal) {
            ok = out === 'failed' && !!P0.linkFail && !!P0.liveSuffixQuarantine && P0.liveSuffixQuarantine.has(sprite) && t.committed.length === 0;
        } else {
            ok = out === 'failed' && !P0.linkFail && !(P0.liveSuffixQuarantine && P0.liveSuffixQuarantine.size) && pool._lmPxN === size &&
                old.every((v, i) => pool.children[i] === v) && pool.children.length === size + 1 && pool.children[size] === tail &&
                [mask, sprite].every((n) => !n.parent && !n.visible && !n.filters && n.mask == null) && t.committed.length === 0 && t.anchor === old[anchorIdx];
        }
        if (!ok) mBad.push(size + '/' + anchorIdx + '/' + mode);
    }
    check('B41.9: masked tail insert: a configuration throw after the mask, addChildAt throwing before / after mutation, a publication throw restore the exact prefix, count and mask links with nothing quarantined; a mask that cannot be detached retires the stage (32 scenarios)',
        mScen === 32 && mBad.length === 0, mBad.join(' '));
    /* 2. the clip commit: a failed insert and a mask that throws after its assignment leave no
     * check, budget or published node and abort the reservation; a throw after the nodes were
     * published retires the stage; success records the frame's source check */
    const aborts: unknown[][] = [];
    const realSourceValid = D._lmPixiLiveClipSourceValid;
    Object.assign(D, {
        _lmPixiLiveClipSourceValid: () => true,
        _lmPixiLiveRectPlacement: (_P: unknown, _S: unknown, _st: unknown, x: number, y: number, w: number, h: number) => ({ x, y, w, h, dpr: 1 }),
        _lmPixiLiveMaskReserveAbort: (...a: unknown[]) => { aborts.push(a); }
    });
    const commit = D._lmPixiLiveClipCommit as (t: unknown, op: unknown) => boolean;
    const clipRun = (mode: 'ok' | 'addThrowAfter2' | 'maskThrowsAfterSet' | 'publishedThenThrow') => {
        aborts.length = 0;
        const P0: TailP = { frameN: 12 }, pool = mkPool(2), old = pool.children.slice(0, 2);
        const sp = node('sprite'), g = node('mask');
        g.clear = () => g; g.circle = () => g; g.fill = () => g;
        if (mode === 'maskThrowsAfterSet') {
            let m: unknown = null;
            Object.defineProperty(sp, 'mask', { get: () => m, set: (nv: unknown) => { m = nv; if (nv !== null) throw Error('after the mask'); } });
        }
        let calls = 0;
        const add = pool.addChildAt.bind(pool);
        pool.addChildAt = (n, k) => { calls++; add(n, k); if (mode === 'addThrowAfter2' && calls === 2) throw Error('after'); return n; };
        const layer: Record<string, unknown> = { spriteN: 3, virusGraphicN: 1, sprites: [], virusGraphics: [] };
        if (mode === 'publishedThenThrow') Object.defineProperty(layer, 'removedMasked', { get: () => { throw Error('bookkeeping'); } });
        Object.assign(D, { _lmPixiRemovedReserve: () => sp, _lmPixiRemovedGraphic: () => g });
        const budget = { n: 0, pixels: 0, glows: 0, glowPixels: 0, polySlots: 0, polyPixels: 0 };
        const t = { P: P0, S: {}, layer, budget, pool, anchor: old[1], committed: [] as MNode[] };
        const op = { kind: 'clippedSkin', img: {}, x: 10, y: 10, w: 40, h: 40, sourceW: 64, sourceH: 64, revision: 1, sourceURL: 's.png',
            state: { globalAlpha: 0.75 }, clip: { x: 30, y: 30, radius: 20 } };
        const r = commit.call(D, t, op);
        return { r, P0, pool, old, sp, g, layer, budget, t, op };
    };
    const cBad: string[] = [];
    const cOk = clipRun('ok');
    if (!(cOk.r === true && cOk.sp.mask === cOk.g && cOk.sp.alpha === 0.75 && cOk.pool._lmPxN === 4 && cOk.pool.children[2] === cOk.g && cOk.pool.children[3] === cOk.sp &&
        cOk.budget.n === 2 && cOk.budget.pixels > 0 && (cOk.layer.removedMasked as unknown[])[0] === cOk.sp && cOk.P0.liveClipCheckF === 12 &&
        cOk.P0.liveClipChecks!.length === 1 && cOk.P0.liveClipChecks![0] === cOk.op && aborts.length === 0)) cBad.push('ok');
    for (const mode of ['addThrowAfter2', 'maskThrowsAfterSet'] as const) {
        const c = clipRun(mode);
        const ab = aborts[0] as [unknown, MNode[], number, number, number] | undefined;
        if (!(c.r === false && !c.P0.linkFail && !c.P0.liveClipChecks && c.budget.n === 0 && c.pool._lmPxN === 2 && c.pool.children.length === 3 &&
            c.old.every((v, i) => c.pool.children[i] === v) && c.sp.mask == null && !c.sp.parent && !c.g.parent && !c.sp.visible &&
            aborts.length === 1 && !!ab && ab[1][0] === c.sp && ab[1][1] === c.g && ab[2] === 3 && ab[3] === 1 && ab[4] === 2)) cBad.push(mode);
    }
    const cPub = clipRun('publishedThenThrow');
    if (!(cPub.r === false && cPub.P0.linkFail === 'B41 clipped picture publication failed' && !cPub.P0.liveClipChecks && cPub.budget.n === 0 && aborts.length === 1)) cBad.push('publishedThenThrow');
    check('B41.9: clip commit: a failed masked insert or a mask throwing after its assignment aborts the reservation with no check, budget or node left; a throw after publication retires the stage; success records the frame\'s source check',
        cBad.length === 0, cBad.join(' '));
    D._lmPixiLiveClipSourceValid = realSourceValid;
    /* 3. a committed clipped video stays valid only with the same element of its URL, size (16:9,
     * 9:16, 1:1), source, a ready non-seeking state and the same decoded frame (clock, stamp, epoch) */
    class FakeVideo { readyState = 4; seeking = false; videoWidth = 0; videoHeight = 0; currentSrc = ''; src = ''; }
    pg.ctx.HTMLVideoElement = FakeVideo;
    const reg: Record<string, unknown> = {};
    (pg.win as unknown as { videoSkinPlayer: Record<string, unknown> }).videoSkinPlayer = reg;
    let frame: { kind: string; clock: number; stamp: number; epoch: number } | null = null;
    D._lmPixiRemovedVideoFrame = () => frame;
    const valid = D._lmPixiLiveClipSourceValid as (op: unknown) => boolean;
    const vBad: string[] = [];
    for (const [w, h] of [[1920, 1080], [1080, 1920], [720, 720]]) {
        const mk = () => {
            const v = new FakeVideo();
            v.videoWidth = w; v.videoHeight = h; v.currentSrc = 'https://s.test/v.mp4';
            reg['https://s.test/v.mp4'] = v;
            frame = { kind: 'decoded', clock: 7, stamp: 3, epoch: 2 };
            const op = { kind: 'clippedVideo', img: v, sourceW: w, sourceH: h, sourceURL: 'https://s.test/v.mp4',
                videoStamp: { url: 'https://s.test/v.mp4', version: { kind: 'decoded', clock: 7, stamp: 3, epoch: 2 } } };
            return { v, op };
        };
        const base = mk();
        if (!valid.call(D, base.op)) vBad.push(w + 'x' + h + ' valid');
        const changes: Array<[string, (v: FakeVideo, op: Record<string, unknown>) => void]> = [
            ['rotated size', (v) => { v.videoWidth = h; v.videoHeight = w; if (w === h) v.videoWidth = w + 2; }],
            ['height only', (v) => { v.videoHeight = h + 1; }],
            ['not ready', (v) => { v.readyState = 1; }],
            ['seeking', (v) => { v.seeking = true; }],
            ['source replaced', (v) => { v.currentSrc = 'https://s.test/other.mp4'; }],
            ['another element for the URL', () => { reg['https://s.test/v.mp4'] = new FakeVideo(); }],
            ['frame pending', () => { frame = { kind: 'pending', clock: 7, stamp: 3, epoch: 2 }; }],
            ['new serial (clock)', () => { frame = { kind: 'decoded', clock: 8, stamp: 3, epoch: 2 }; }],
            ['new stamp', () => { frame = { kind: 'decoded', clock: 7, stamp: 4, epoch: 2 }; }],
            ['new epoch', () => { frame = { kind: 'decoded', clock: 7, stamp: 3, epoch: 3 }; }],
            ['no frame', () => { frame = null; }],
            ['no stamp', (_v, op) => { delete op.videoStamp; }]
        ];
        for (const [name, change] of changes) {
            const c = mk();
            change(c.v, c.op as unknown as Record<string, unknown>);
            if (valid.call(D, c.op)) vBad.push(w + 'x' + h + ' ' + name);
        }
    }
    check('B41.9: a clipped video\'s source check (16:9, 9:16, 1:1) holds for the same element, size, source and decoded frame; a changed size, readiness, seeking, source, element, pending frame, serial, stamp or epoch invalidates it',
        vBad.length === 0, vBad.join(', '));
}
/* PX-60: an ordered jelly body's overlap box covers its packed geometry (contour ring, fan, stroke /
 * glow bands) united with the old radius box, one device pixel wider; ranges not whole fail the frame */
{
    type JD = { _lmPixi: unknown; _lmPxO: unknown; _lmCellU: unknown; _lmPxStrict?: boolean; _lmPixiOrdFlush: () => void; _lmPixiOrdAdd: (c: unknown) => void;
        glJellyDrawCounts: Int32Array; glJellyDrawRings: Int32Array; glJellyDrawBands: Int32Array; glJellyDrawStarts: Int32Array; glJellyDrawStrokeStarts: Int32Array;
        glJellyVertexData: Float32Array; glJellyStrokeVertexData: Float32Array; glJellyStride: number; glJellyStrokeStride: number;
        _glJellyVertexCount: number; _glJellyStrokeVertexCount: number };
    const D = page('', makeStorage()).dr as unknown as JD;
    /* one body: 4 points, a contour ring (8 vertices) before its centre (vertex 8) and fan (9..12), one band (8 stroke vertices) */
    const run = (o: { jelly?: boolean; at?: 'fan' | 'contour' | 'band' | ''; vx?: number; px?: number; n?: number; nan?: boolean; strokeCount?: number }) => {
        const fs = 11, ss = 7, fill = new Float32Array(13 * fs), stroke = new Float32Array(8 * ss);
        for (let i = 0; i < 13; i++) { const a = i * Math.PI / 4; fill[i * fs] = i === 8 ? 0 : 9 * Math.cos(a); fill[i * fs + 1] = i === 8 ? 0 : 9 * Math.sin(a); }
        for (let i = 0; i < 8; i++) { stroke[i * ss] = 11 * Math.cos(i); stroke[i * ss + 1] = 11 * Math.sin(i); }
        const vx = o.vx === undefined ? 31 : o.vx;
        if (o.at === 'fan') fill[10 * fs] = vx;
        if (o.at === 'contour') fill[3 * fs] = vx;
        if (o.at === 'band') stroke[5 * ss] = vx;
        if (o.nan) fill[11 * fs + 1] = NaN;
        Object.assign(D, { glJellyDrawCounts: Int32Array.of(o.n || 4), glJellyDrawRings: Int32Array.of(1), glJellyDrawBands: Int32Array.of(1),
            glJellyDrawStarts: Int32Array.of(8), glJellyDrawStrokeStarts: Int32Array.of(0), glJellyVertexData: fill, glJellyStrokeVertexData: stroke,
            glJellyStride: fs, glJellyStrokeStride: ss, _glJellyVertexCount: 13, _glJellyStrokeVertexCount: o.strokeCount === undefined ? 8 : o.strokeCount });
        const cd = new Float32Array(10);
        cd[2] = 10;
        D._lmPixi = { cellData: cd };
        D._lmCellU = { virusExtraRadius: 0, contour: [0, 0] };
        /* a label of the run at x 30..40 (outside the old box: 10 * 1.25 + 10) */
        const O = { jelly: o.jelly !== false, tb: Float64Array.of(30, -5, 40, 5, 0, 0, 0, 0), tn: 1, tu: [30, -5, 40, 5], bb: new Float64Array(8), bn: 0, bu: [0, 0, 0, 0],
            sh: false, px: o.px === undefined ? 1 : o.px, from: 0, to: 0 };
        D._lmPxO = O;
        D._lmPxStrict = false;
        let flush = 0;
        D._lmPixiOrdFlush = () => { flush++; O.tn = 0; };
        try { D._lmPixiOrdAdd({ _lmJellyI: 0, _lmGpuI: 0, size: 10, isVirus: false }); } catch (e) { return 'throw'; }
        return flush + (O.jelly && O.tn ? ':' + O.tb[(O.tn - 1) * 4 + 2].toFixed(2) : '');
    };
    const res = {
        inside: run({ at: '' }), fan: run({ at: 'fan' }), contour: run({ at: 'contour' }), band: run({ at: 'band' }),
        padHit: run({ at: 'fan', vx: 29.6, px: 2 }), padMiss: run({ at: 'fan', vx: 29.6, px: 0 }),
        plain: run({ jelly: false, at: 'fan' }), fewPoints: run({ n: 2 }), nan: run({ nan: true }), strokeShort: run({ strokeCount: 7 })
    };
    check('PX-60: ordered jelly: a vertex of the fan, the contour or a band past the old radius box reaches the label (a new run); inside it does not',
        res.inside === '0:23.50' && res.fan === '1:32.00' && res.contour === '1:32.00' && res.band === '1:32.00', JSON.stringify(res));
    check('PX-60: the jelly box is one device pixel wider (1 / px); without a scale no pad; a non-jelly body keeps its radius box',
        res.padHit === '1:30.10' && res.padMiss === '0:29.60' && res.plain === '0', JSON.stringify(res));
    check('PX-60: packed jelly ranges that are not whole (under 3 points, a non-finite position, a short stroke stream) throw (the frame falls back)',
        res.fewPoints === 'throw' && res.nan === 'throw' && res.strokeShort === 'throw', JSON.stringify(res));
}
/* PX-DRAW-WORKING-SET 1: the ordered run's glow draw only when the run has virus instances,
 * trimmed to its first .. last virus (packed a_skinLayer < -1.5) */
{
    const D = page('', makeStorage()).dr as unknown as { _lmPixi: unknown; _lmPxO: unknown; _lmCellU: unknown; _lmPxAdd: (pool: unknown, rc: unknown) => void; _lmPixiOrdEmit: () => void };
    const added: unknown[] = [];
    const seg = { body: { base: -1, n: -1, rc: 'body' }, glow: { base: -1, n: -1, rc: 'glow' } };
    const emit = (vir: number[], glowOn: boolean) => {
        const data = new Float32Array(10 * 10);
        for (let i = 0; i < 10; i++) data[i * 10 + 7] = vir.indexOf(i) >= 0 ? -3 - i : i % 2;
        added.length = 0;
        seg.body.base = seg.body.n = seg.glow.base = seg.glow.n = -1;
        D._lmPixi = { textPool: {}, cellData: data, ordSegs: [seg] };
        D._lmPxO = { from: 0, to: 10, shN: 0, jelly: false, segN: 0, bn: 0 };
        D._lmCellU = { virusGlowOn: glowOn, virusGlowSize: glowOn ? 8 : 0 };
        D._lmPxAdd = (_pool, rc) => { added.push(rc); };
        D._lmPixiOrdEmit();
        return added.join() + '|' + seg.body.base + ',' + seg.body.n + '|' + seg.glow.base + ',' + seg.glow.n;
    };
    const none = emit([], true), mid = emit([3, 5], true), ends = emit([0, 9], true), off = emit([3], false);
    check('PX-DRAW-WORKING-SET: no virus in the run: the body only, no glow draw', none === 'body|0,10|0,10', none);
    check('PX-DRAW-WORKING-SET: viruses at 3 and 5: glow from 3, 3 instances (the culled one between kept)', mid === 'body,glow|0,10|3,3', mid);
    check('PX-DRAW-WORKING-SET: viruses at both ends: the whole run glows', ends === 'body,glow|0,10|0,10', ends);
    check('PX-DRAW-WORKING-SET: glow off: unchanged (the body only)', off === 'body|0,10|0,10', off);
}
{
    const D = page('', makeStorage()).dr;
    const entries: unknown[] = [], B = new Map<object, unknown>();
    const P: { bigTex: Map<object, unknown>; removedTex?: Map<object, number>; removedTexBytes?: number; bigTexAt?: number } = { bigTex: B };
    const make = (at: number, w: number, h: number) => {
        const src = { destroyed: false, destroy() { this.destroyed = true; } };
        const tex = { destroyed: false, destroy(all?: boolean) { this.destroyed = true; if (all) src.destroy(); } };
        const img = {}, e = { at, w, h, src, tex };
        B.set(img, e); entries.push(e); return e;
    };
    // 5 x 64 MiB = 320 MiB, oldest expired by normal age.
    const expired = make(1, 4096, 4096), cold1 = make(40, 4096, 4096), cold2 = make(70, 4096, 4096),
        recent = make(145, 4096, 4096), active = make(160, 4096, 4096);
    const imgs = Array.from(B.keys()); P.removedTex = new Map([[imgs[0], 4], [imgs[1], 8], [imgs[2], 16], [imgs[3], 32]]);
    P.removedTexBytes = 60;
    D._glSkinFrame = 160; D._lmPixiBigTexSweep(P);
    check('large textures: expiry plus cold pressure reduces 320 MiB to protected 128 MiB',
        B.size === 2 && expired.src.destroyed && cold1.src.destroyed && cold2.src.destroyed && !recent.src.destroyed && !active.src.destroyed);
    check('removed source accounting follows both age and pressure eviction', P.removedTexBytes === 32 && P.removedTex.size === 1 && P.removedTex.has(imgs[3]));
    const hot = make(160, 4096, 4096);
    D._glSkinFrame = 161; P.bigTexAt = 0; D._lmPixiBigTexSweep(P);
    check('large textures: soft limit never evicts recent working set even over budget', B.size === 3 && !hot.src.destroyed);
    D._glSkinFrame = 221; D._lmPixiBigTexSweep(P);
    check('large textures: later sweep evicts oldest cold resource first',
        B.size === 2 && recent.src.destroyed && !active.src.destroyed && !hot.src.destroyed);
}
{
    const D = page('', makeStorage()).dr;
    D._glSkinFrame = 100;
    const make = (at: number) => ({ canvas: { width: 2048, height: 2048 }, cw: 2048, ch: 2048, lastF: at, used: false });
    const live = make(100), idle = make(10), tail = make(20), P = { slots: [live, idle, tail] };
    const freed: unknown[] = [];
    D._lmPixiSlotFree = (s: unknown) => freed.push(s);
    D._lmPixiSlotsSync(P);
    check('raster retention: under pressure releases only cold trailing slots until 64 MiB',
        P.slots.length === 2 && P.slots[0] === live && P.slots[1] === idle && freed.length === 1 && freed[0] === tail);
    const recent = make(90); P.slots.push(recent);
    D._lmPixiSlotsSync(P);
    check('raster retention: recently used trailing slot is protected even over soft limit',
        P.slots.length === 3 && freed.length === 1);
}
/* FX capacity and camera snapshots: private meshes retain their identity. */
{
    const D = page('', makeStorage()).dr;
    const mkBuf = (data: Float32Array | Uint32Array) => ({ data, unloaded: 0, updates: [] as unknown[], unload() { this.unloaded++; }, update(...args: unknown[]) { this.updates.push(args); } });
    interface FxBatch { kind: 'tri' | 'disc'; data: Float32Array; idx: Uint32Array | null; buf: ReturnType<typeof mkBuf>; ib: ReturnType<typeof mkBuf> | null; geom: { unloaded: number; indexCount?: number; unload(): void }; mesh: { shader: { resources: Record<string, unknown> } }; pooled: boolean; n: number; trimAt?: number }
    const make = (kind: 'tri' | 'disc', cap: number, pooled = true): FxBatch => {
        const data = new Float32Array(D._lmPxStride![kind] * cap);
        const idx = kind === 'tri' ? Uint32Array.from({ length: cap }, (_, i) => i) : null;
        const geom: FxBatch['geom'] = { unloaded: 0, unload() { this.unloaded++; } };
        return { kind, data, idx, buf: mkBuf(data), ib: idx ? mkBuf(idx) : null, geom, mesh: { shader: { resources: {} } }, pooled, n: 0 };
    };
    const B = make('tri', 4096), C = make('disc', 4096);
    const Ly = { pools: { tri: [B], disc: [C] }, used: { tri: 1, disc: 1 }, c: {}, tgt: {}, ctx: {} };
    const P = { fx: [Ly], frameN: 1, mbRing: { mesh: {} }, fxView: {}, fxViewF: {} } as unknown as PixiStateMock;
    D._lmPixi = P; D._lmPxRestart = () => {};
    B.n = 100; D._lmPixiFxSubmit(B);
    C.n = 2000; D._lmPixiFxSubmit(C);
    P.frameN = 600; D._lmPixiFxFrame(P);
    check('FX retention: before elapsed window no vertex or index retirement', B.data.length === 4096 * D._lmPxStride!.tri && B.idx!.length === 4096);
    P.frameN = 660; D._lmPixiFxFrame(P);
    check('FX retention: cold indexed batch trims both allocations with one VAO invalidation',
        B.data.length === 200 * D._lmPxStride!.tri && B.idx!.length === 200 && B.buf.data === B.data && B.ib!.data === B.idx &&
        B.geom.unloaded === 1 && B.buf.unloaded === 1 && B.ib!.unloaded === 1 && B.idx!.every((v, i) => v === i));
    check('FX retention: unused busy batch returns to baseline without replacing mesh', C.data.length === 64 * D._lmPxStride!.disc && Ly.pools.disc[0] === C);
    B.n = 300; B.data = new Float32Array(400 * D._lmPxStride!.tri); D._lmPixiFxSubmit(B);
    check('FX retention: subsequent large submission regrows index buffer and retains draw count',
        B.geom.indexCount === 300 && B.idx!.length >= 300 && B.idx!.every((v, i) => v === i));
    const hot = make('tri', 1024); P.frameN = 1000; hot.n = 700; D._lmPixiFxSubmit(hot);
    for (let i = 1100; i <= 2000; i += 100) { P.frameN = i; hot.n = i % 300 === 0 ? 400 : 32; D._lmPixiFxSubmit(hot); D._lmPixiFxTrim(hot, i); }
    check('FX retention: repeated busy submissions prevent shrinking', hot.idx!.length === 1024 && hot.geom.unloaded === 0);
    const unsubmitted = make('tri', 1024); D._lmPixiFxUsage(unsubmitted, 1, 1);
    unsubmitted.data = new Float32Array(2048 * D._lmPxStride!.tri);
    D._lmPixiFxTrim(unsubmitted, 900);
    check('FX retention: unsubmitted growth starts a new observation window', unsubmitted.trimAt === 900 && unsubmitted.data.length === 2048 * D._lmPxStride!.tri);
    const foreign = make('disc', 1024, false); foreign.n = 10; D._lmPixiFxSubmit(foreign);
    check('FX retention: nonpool standalone mesh does not enter tracking', foreign.trimAt === undefined);
}
{
    const D = page('', makeStorage()).dr;
    const uniform = (): { uniforms: { u_viewCenter: Float32Array; u_viewScale: Float32Array; u_px?: number }; updates: number; update(): void } => ({ uniforms: { u_viewCenter: new Float32Array(2), u_viewScale: new Float32Array(2) }, updates: 0, update() { this.updates++; } });
    const P: { canvas: { width: number }; fxView: ReturnType<typeof uniform>; fxDisc: ReturnType<typeof uniform>; fxViewF: ReturnType<typeof uniform>; fxDiscF: ReturnType<typeof uniform>; fxViewCam?: unknown } = { canvas: { width: 1600 }, fxView: uniform(), fxDisc: uniform(), fxViewF: uniform(), fxDiscF: uniform() };
    Object.assign(D, { camX: 1, camY: 2, scale: 0.5, canvasWidth: 800, canvasHeight: 600, _glSkinFrame: 7 });
    D._lmPixiFxView(P); const snapshot = P.fxViewCam;
    for (let i = 0; i < 100; i++) D._lmPixiFxView(P);
    check('FX camera: identical batch lookup reuses snapshot and skips uniform writes', P.fxViewCam === snapshot && P.fxView.updates === 1);
    D.camY = 3; D._lmPixiFxView(P);
    check('FX camera: same-frame camera changes update both normal and flipped view', P.fxView.updates === 2 && P.fxViewF.uniforms.u_viewCenter[1] === 3);
    P.canvas.width = 2000; D._lmPixiFxView(P);
    check('FX camera: backing width change recomputes pixel scale without new snapshot', P.fxViewCam === snapshot && P.fxDisc.uniforms.u_px === 1.25);
    D._glSkinFrame!++; D._lmPixiFxView(P);
    check('FX camera: new frame retains original uniform update cadence', P.fxView.updates === 4);
    const data = new Uint32Array(100), calls: unknown[][] = [], buf = { data, update(...args: unknown[]) { calls.push(args); } };
    D._lmPixiJellyUpload(buf, data, 5, 10);
    D._lmPixiJellyUpload(buf, data, 10, 10);
    const replacement = new Uint32Array(200);
    D._lmPixiJellyUpload(buf, replacement, 0, 200);
    check('jelly upload: unchanged index range is skipped, changed range uses exact byte offset and replacement gets full upload',
        calls.length === 1 && calls[0].join() === '20,20' && buf.data === replacement);
}
/* Jelly capacity: the policy and prefix invalidation of the CPU arrays the PixiJS jelly meshes take. */
{
    const cells = R('LMexpress/engine/core/render/render-pixi-cell-pack.js');
    const D = vm.runInNewContext('({' + ['_lmJellyCapacityTarget', 'ensureWebGLJellyCapacity'].map(n => method(cells, n)).join(',') + '})',
        { console: { error() {} } }) as DrawRenderMock;
    Object.assign(D, { _lmPixi: {}, glJellyStride: 11, glJellyStrokeStride: 7, glJellyVertexCapacity: 0, glJellyStrokeVertexCapacity: 0,
        glJellyIndexCapacity: 0, glJellyStrokeIndexCapacity: 0, glJellyDrawCapacity: 0, _glSkinFrame: 1 });
    const need = (f: number, s: number, d: number, fi: number, si: number, observe = true) => D.ensureWebGLJellyCapacity(f, s, d, fi, si, observe);
    check('jelly retention: initialization retains original five capacity floors', need(1, 1, 1, 1, 1, false) &&
        D.glJellyVertexCapacity === 65536 && D.glJellyStrokeVertexCapacity === 131072 && D.glJellyDrawCapacity === 8192 &&
        D.glJellyIndexCapacity === 196608 && D.glJellyStrokeIndexCapacity === 393216);
    check('jelly retention: burst grows each storage group independently', need(65537, 131073, 8193, 196609, 393217) &&
        D.glJellyVertexCapacity === 131072 && D.glJellyStrokeVertexCapacity === 262144 && D.glJellyDrawCapacity === 16384 &&
        D.glJellyIndexCapacity === 393216 && D.glJellyStrokeIndexCapacity === 786432);
    const old = D.glJellyIndexData;
    for (let i = 2; i <= 600; i++) { D._glSkinFrame = i; need(1000, 1000, 100, 3000, 6000); }
    check('jelly retention: 599 low-use frames and duplicate call do not trim', need(1000, 1000, 100, 3000, 6000) && D.glJellyIndexData === old);
    D._glJellyIdxCells = 50; D._glSkinFrame = 601; need(1000, 1000, 100, 3000, 6000);
    check('jelly retention: all five groups shrink to floors and invalidate uploaded prefix',
        D.glJellyVertexCapacity === 65536 && D.glJellyStrokeVertexCapacity === 131072 && D.glJellyDrawCapacity === 8192 &&
        D.glJellyIndexCapacity === 196608 && D.glJellyStrokeIndexCapacity === 393216 && D._glJellyIdxCells === 0 &&
        D.glJellyIndexData !== old && (D.glJellyDrawCounts as Int32Array).length === 8192 && (D.glJellyStrokeIdxStarts as Int32Array).length === 8192);
    need(65537, 1, 1, 1, 1); const grown = D.glJellyVertexData;
    D._glSkinFrame = 602; need(1, 1, 1, 1, 1);
    D._glSkinFrame = 1300; need(1, 1, 1, 1, 1);
    check('jelly retention: inactive frame gap resets observation window', D.glJellyVertexData === grown);
    for (let i = 1301; i <= 2000; i++) { D._glSkinFrame = i; need(i % 300 === 0 ? 50000 : 1, 1, 1, 1, 1); }
    check('jelly retention: busy fill frames prevent capacity churn', D.glJellyVertexData === grown);
    const oldCap = D.glJellyIndexCapacity!;
    D._glJellyIdxCells = 10;
    check('jelly allocation: a resize is CPU only (the PixiJS meshes take the arrays) and clears the uploaded prefix',
        need(1, 1, 1, oldCap + 1, 1, false) && D.glJellyIndexCapacity === oldCap * 2 && (D.glJellyIndexData as Uint32Array).length === oldCap * 2 && D._glJellyIdxCells === 0);
}
{
    const D = page('', makeStorage()).dr;
    const calls: unknown[] = [], geom = { unload() { calls.push('vao'); } }, buf = { data: new Uint32Array(512), unload() { calls.push('buffer'); }, update(...args: unknown[]) { calls.push(args); } };
    const small = new Uint32Array(64); D._lmPixiJellyUpload(buf, small, 0, 64, geom);
    check('jelly retention: Pixi shrink unloads shared geometry before its private buffer', calls.join() === 'vao,buffer' && buf.data === small);
    D._lmPixiJellyUpload(buf, small, 3, 7, geom);
    check('jelly retention: unchanged storage keeps incremental range update', (calls[2] as unknown[]).join() === '16,12');
    const larger = new Uint32Array(128); D._lmPixiJellyUpload(buf, larger, 0, 128, geom);
    check('jelly retention: ordinary growth does not unload geometry or buffer', calls.length === 3 && buf.data === larger);
}
/* Shared cell pack CPU reductions: compare exact vertex/index bytes and
 * the number of normal calculations, without relying on a timing threshold. */
{
    const cells = R('LMexpress/engine/core/render/render-pixi-cell-pack.js');
    let roots = 0;
    const countedMath = Object.create(Math);
    countedMath.sqrt = (x: number) => { roots++; return Math.sqrt(x); };
    const D = vm.runInNewContext('({' + method(cells, 'writeWebGLJellyStrokeBand') + '})', { Math: countedMath, isFinite });
    interface CellPackMock { glJellyVertexData: Float32Array; glJellyStrokeVertexData: Float32Array; glJellyStride: number; glJellyStrokeStride: number; _glJellyVertexCount: number; _glJellyStrokeVertexCount: number; _glJellyOffX: number; _glJellyOffY: number; writeWebGLJellyStrokeBand: (...a: unknown[]) => void }
    const init = (): CellPackMock => Object.assign(Object.create(D), {
        glJellyVertexData: new Float32Array(2048), glJellyStrokeVertexData: new Float32Array(2048),
        glJellyStride: 11, glJellyStrokeStride: 7, _glJellyVertexCount: 0, _glJellyStrokeVertexCount: 0,
        _glJellyOffX: 4.5, _glJellyOffY: -7.25
    });
    const pack = (A: CellPackMock, cell: Record<string, unknown>, points: Float64Array, fill: boolean, reuse?: boolean) => {
        A.writeWebGLJellyStrokeBand(cell, points, 2, 8, 0.2, 0.4, 0.7, 0.45, 0, 0.33, fill);
        A.writeWebGLJellyStrokeBand(cell, points, -3, 3, 0.1, 0.9, 0.3, 1, 1, 0.33, false, reuse);
    };
    const exact = (a: Float32Array, b: Float32Array) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
    for (const virus of [true, false]) {
        const n = 100, cell = { x: 100, y: -50, isVirus: virus, points: new Array(n) };
        const points = new Float64Array(n * 3);
        for (let i = 0; i < n; i++) {
            const angle = 2 * Math.PI * i / n, r = virus && i % 2 === 0 ? 112 : 100;
            points[i * 3] = cell.x + r * Math.cos(angle); points[i * 3 + 1] = cell.y + r * Math.sin(angle); points[i * 3 + 2] = r;
        }
        const baseline = init(), fast = init();
        roots = 0; pack(baseline, cell, points, !virus, false); const oldRoots = roots;
        roots = 0; pack(fast, cell, points, !virus, true); const newRoots = roots;
        check('cell CPU: ' + (virus ? 'virus glow + outline' : 'contour + skin outline') + ' vertices remain bit-identical with half the normal square roots',
            exact(baseline.glJellyVertexData, fast.glJellyVertexData) && exact(baseline.glJellyStrokeVertexData, fast.glJellyStrokeVertexData) &&
            baseline._glJellyVertexCount === fast._glJellyVertexCount && baseline._glJellyStrokeVertexCount === fast._glJellyStrokeVertexCount &&
            oldRoots === 200 && newRoots === 100, oldRoots + ' -> ' + newRoots);
        const changed = points.slice(); changed[0] += 17;
        const fresh = init(); fresh.writeWebGLJellyStrokeBand(cell, changed, 2, 8, 0.2, 0.4, 0.7, 0.45, 0, 0.33, !virus);
        fast._glJellyVertexCount = fast._glJellyStrokeVertexCount = 0;
        fast.glJellyVertexData.fill(0); fast.glJellyStrokeVertexData.fill(0);
        fast.writeWebGLJellyStrokeBand(cell, changed, 2, 8, 0.2, 0.4, 0.7, 0.45, 0, 0.33, !virus);
        check('cell CPU: default band call recomputes normals on changed perimeter (' + (virus ? 'virus' : 'cell') + ')',
            exact(fresh.glJellyVertexData, fast.glJellyVertexData) && exact(fresh.glJellyStrokeVertexData, fast.glJellyStrokeVertexData));
    }
}
{
    const cells=R('LMexpress/engine/core/render/render-pixi-cell-pack.js');
    const helpers=R('LMexpress/engine/core/app/app-helpers.js');
    const fn = (n: string) => {const a=helpers.indexOf('function '+n+'(');return helpers.slice(a,helpers.indexOf('\n}',a)+2);};
    const ctx=vm.createContext({});
    vm.runInContext(fn('lmJellyFanIndices')+'\n'+fn('lmJellyBandIndices'),ctx);
    const D=vm.runInContext('({'+['_lmJellyBuildIndices','_lmAbortCellBatch'].map(n=>method(cells,n)).join(',')+'})',ctx);
    Object.assign(D,{glJellyDrawCounts:Int32Array.from([3,5]),glJellyDrawBands:Int32Array.from([1,0]),
        glJellyDrawStarts:Int32Array.from([0,4]),glJellyDrawStrokeStarts:Int32Array.from([0,6]),glJellyDrawRings:new Int32Array(2),
        glJellyFillIdxStarts:new Int32Array(2),glJellyStrokeIdxStarts:new Int32Array(2),
        glJellyIndexData:new Uint32Array(64),glJellyStrokeIndexData:new Uint32Array(64),_glJellyIdxCells:2});
    const first=D._lmJellyBuildIndices(0,2), snapshot=JSON.stringify(first);
    const standalone=D._lmJellyBuildIndices(1,2);
    check('cell CPU: standalone index builder still returns independent range objects',first!==standalone&&JSON.stringify(first)===snapshot);
    const reusable=D._lmJellyBuildIndices(1,2,first);
    check('cell CPU: frame-owned index range reused with exact partial offsets and totals',
        reusable===first&&JSON.stringify(reusable)===JSON.stringify(standalone)&&reusable.fillFrom===9&&reusable.strokeFrom===18);
    const entries=[{_webglRendered:true,_webglZ:.45,_webglCellIdx:0},null,{_webglRendered:true,_webglZ:.12}];
    check('cell CPU: shared abort clears partial draw flags and preserves supplied valid prefix',
        D._lmAbortCellBatch(entries,1)===-1&&D._glJellyIdxCells===1&&entries.filter((c): c is NonNullable<typeof c> => Boolean(c)).every(c=>!c._webglRendered&&c._webglZ===undefined&&c._webglCellIdx===undefined));
    check('cell CPU: preflight/fixed batch abort without prefix retains previously uploaded prefix',
        D._lmAbortCellBatch(entries)===-1&&D._glJellyIdxCells===1);
}
/* C2: the live suffix route as the real _lmPixiBuild of render-pixi-init.js leaves it on a WebGL and on a
 * WebGPU build (its parts, bridge and ink stubbed): the B39 and B43c.7 fixtures below run with the WebGL
 * values, not values of their own */
const pixiBuildProbes = (backend: string): { raster: boolean; native: boolean } => {
    const pg = page('', makeStorage()), D = pg.dr, Dx = D as unknown as Record<string, unknown>;
    class Container { label = ''; children: unknown[] = []; addChild(c: unknown) { this.children.push(c); } }
    pg.win.PIXI = { Container };
    (['_lmPixiWorldBuild', '_lmPixiCellsBuild', '_lmPixiTextBuild', '_lmPixiFxBuild'] as const).forEach((k) => { Dx[k] = () => { }; });
    Dx._lmPixiBridge = () => ({ sprite: {} });
    Dx._lmPixiInk = () => { };
    const bP = { state: 'made', backend, canvas: el('canvas'), renderer: { name: backend, gl: null }, parts: [], lost: false } as unknown as PixiStateMock & { liveJellyRasterProbe?: unknown; liveJellyNativeProbe?: unknown };
    D._lmPixiBuild!(bP);
    return { raster: bP.liveJellyRasterProbe === true, native: bP.liveJellyNativeProbe === true };
};
const prodProbes = pixiBuildProbes('webgl'), gpuProbes = pixiBuildProbes('webgpu');
check('C2: _lmPixiBuild turns the live suffix route on (liveJellyRasterProbe and liveJellyNativeProbe) on WebGL; on WebGPU (no cell part) it stays off',
    prodProbes.raster && prodProbes.native && !gpuProbes.raster && !gpuProbes.native, JSON.stringify({ prodProbes, gpuProbes }));
/* PX-B26-B31: live-cell ordered suffix composition, shared budget, COW pin & barriers */
{
    const ast = sourceAstMod, ts = ast.loadCompiler();
    const txtCtorSrc = ast.functionSource(ts, ast.sourceAst(ts, RCM(), 'cell-model.js'), 'irenderfromagario');
    const ab = adopted(), D = ab.D, P = D._lmPixi!, pg = ab.pg, win = pg.win, ctx = pg.ctx;
    ctx.Path2D = class {
        ops: unknown[];
        constructor() { this.ops = []; }
        moveTo(x: number, y: number) { this.ops.push(['m', x, y]); }
        lineTo(x: number, y: number) { this.ops.push(['l', x, y]); }
        arc(x: number, y: number, r: number) { this.ops.push(['a', x, y, r]); }
        closePath() { this.ops.push(['c']); }
    };
    const mkMock2d = () => ({
        ogarioCtx: false,
        font: '700 16px Ubuntu',
        globalAlpha: 1,
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        miterLimit: 10,
        strokeStyle: '#000',
        fillStyle: '#fff',
        shadowBlur: 0,
        shadowColor: 'rgba(0,0,0,0)',
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        globalCompositeOperation: 'source-over',
        filter: 'none',
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'low',
        saves: 0, fills: 0, strokes: 0, draws: 0,
        _m: { a: 1, b: 0, c: 0, d: 1, e: 400, f: 300 },
        getLineDash() { return [] as number[]; },
        getTransform() { return Object.assign({}, this._m); },
        setTransform(a: number | { a: number; b: number; c: number; d: number; e: number; f: number }, b?: number, c?: number, d?: number, e?: number, f?: number) {
            this._m = typeof a === 'object' && a !== null
                ? { a: a.a, b: a.b, c: a.c, d: a.d, e: a.e, f: a.f }
                : { a, b: b!, c: c!, d: d!, e: e!, f: f! };
        },
        scale() {},
        measureText(t: unknown) { return { width: String(t || '').length * 6 }; },
        strokeText() {},
        fillText() {},
        save() { this.saves++; },
        restore() {},
        beginPath() {},
        closePath() {},
        fill() { this.fills++; },
        stroke() { this.strokes++; },
        drawImage() { this.draws++; },
        getImageData() { return { data: new Uint8ClampedArray(4) }; }
    });
    let failCowCtx = false;
    const origCreateElement = ctx.document.createElement;
    ctx.document.createElement = function (tag: string) {
        const node = origCreateElement(tag);
        if (String(tag).toLowerCase() === 'canvas') {
            node.getContext = function () { return (failCowCtx ? null : mkMock2d()) as unknown as ElCtxMock | null; };
        }
        return node;
    };
    win.lmLabelFamily = ctx.lmLabelFamily = (f?: string) => f || 'Ubuntu';
    ctx.drawRender = D;
    win.LM_DPR = 1;
    vm.runInContext(
        txtCtorSrc + '\nwindow._lmMergeDescriptors(window.drawRender, {' +
        method(R('LMexpress/engine/core/render/render-pixi-label-atlas.js'), '_lmMkClean').replace(/,\s*$/, '') +
        '});',
        ctx
    );
    win.PIXI = {
        defaultFilterVert: 'fixture',
        GlProgram: class { constructor(_o?: unknown) {} destroy() {} },
        UniformGroup: class { uniforms: Record<string, unknown>; constructor(spec: Record<string, { value: unknown }>) { this.uniforms = Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, v.value])); } update() {} },
        Filter: class { constructor(o: Record<string, unknown>) { Object.assign(this, o); } destroy() {} },
        AlphaFilter: class { constructor(o: Record<string, unknown>) { Object.assign(this, o); } destroy() {} },
        Rectangle: class { x: number; y: number; width: number; height: number; constructor(x: number, y: number, w: number, h: number) { this.x = x; this.y = y; this.width = w; this.height = h; } },
        ImageSource: class { style: Record<string, unknown>; destroyed?: boolean; constructor(o: Record<string, unknown>) { Object.assign(this, o); this.style = {}; } update() {} destroy() { this.destroyed = true; } },
        Texture: class { source: unknown; destroyed?: boolean; constructor(o: { source: unknown }) { this.source = o.source; } destroy() { this.destroyed = true; } },
        Sprite: class { texture: unknown; visible: boolean; parent: unknown; destroyed?: boolean; constructor(t: unknown) { this.texture = t; this.visible = true; this.parent = null; } destroy() { this.destroyed = true; } },
        TilingSprite: class { texture: unknown; visible: boolean; destroyed?: boolean; constructor(o: { texture: unknown }) { this.texture = o.texture; this.visible = true; } destroy() { this.destroyed = true; } },
        Graphics: class {
            visible: boolean; parent: unknown; ops: unknown[]; destroyed?: boolean;
            constructor() { this.visible = true; this.parent = null; this.ops = []; }
            clear() { this.ops.length = 0; }
            circle(x: number, y: number, r: number) { this.ops.push(['circle', x, y, r]); }
            moveTo(x: number, y: number) { this.ops.push(['moveTo', x, y]); }
            lineTo(x: number, y: number) { this.ops.push(['lineTo', x, y]); }
            closePath() { this.ops.push(['closePath']); }
            fill() { this.ops.push(['fill']); }
            stroke() { this.ops.push(['stroke']); }
            destroy() { this.destroyed = true; }
        }
    };
    win.legendmod = ctx.LM = { _isReplay: false, isLegendWorld: false };
    Object.assign(ctx.defaultmapsettings, { jellyPhisycs: false, virusGlow: false, customSkins: true, mbRingsP1: true, mbRingsP2: false, noNames: false, showMass: false });
    P.fxOk = true;
    P.renderer = { render() {}, resize() {} };
    P.canvas = { width: 800, height: 600 } as ElNode;
    D.canvasWidth = 800; D.canvasHeight = 600; D.dpr = 1;
    D._lmPxO = { px: 1, slotN: 1 };
    P.frameN = 10; D._glSkinFrame = 10;
    const layer3 = { c: { removeChildren() {} }, sprites: [], tiles: [], spriteN: 0, tileN: 0, virusGraphics: [], virusGraphicN: 0 } as unknown as PixiPartMock;
    P.fx = [null, null, null, layer3];
    const anchor: { visible: boolean; parent: unknown; x: number; y: number; width: number; height: number; alpha: number } = { visible: true, parent: null, x: 0, y: 0, width: 0, height: 0, alpha: 1 };
    P.textPool = {
        children: [anchor], _lmPxN: 1,
        addChildAt(ch: unknown, idx: unknown) { const c0 = ch as { parent?: { removeChild?: (c: unknown) => void } | null }; if (c0.parent && c0.parent.removeChild) c0.parent.removeChild(c0); c0.parent = this; this.children.splice(idx as number, 0, c0); },
        removeChild(ch: unknown) { const c0 = ch as { parent?: unknown }; const k = this.children.indexOf(c0); if (k >= 0) this.children.splice(k, 1); c0.parent = null; }
    };
    anchor.parent = P.textPool;

    // 1. Shared budget publication + polySlots exhaustion gate
    D._lmPixiPublishRemovedEffectBudget({ n: 2, glows: 1, glowPixels: 1000, pixels: 50000 }, 20000, 2, 20000);
    const b26 = D._lmPixiFrameEffectBudget();
    const budgetOk = !!b26 && b26.n === 2 && b26.glows === 3 && b26.glowPixels === 1000 && b26.pixels === 70000 && b26.polySlots === 2 && b26.polyPixels === 20000;
    b26.polySlots = 8;
    const stSh = { a: 1, b: 0, c: 0, d: 1, e: 400, f: 300, globalAlpha: 1, shadowBlur: 15, shadowColor: 'rgba(0,0,0,0.5)', shadowOffsetX: 4, shadowOffsetY: 4, globalCompositeOperation: 'source-over', filter: 'none', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, imageSmoothingEnabled: true, imageSmoothingQuality: 'low' };
    const overSlotReject = !D._lmPixiPlanOpShadow({ kind: 'band', x: 0, y: 0, r: 60, width: 0, color: '#112233', rgba: [0.06, 0.13, 0.2, 1], state: stSh }, 1, 1, b26).valid;
    b26.polySlots = 0; b26.n = 0; b26.glows = 0; b26.pixels = 0; b26.polyPixels = 0;

    // 2. Real irenderfromagario drawTxt COW pin + context-failure preservation
    const rt = new ctx.irenderfromagario!();
    rt.setTxt('COWLabel');
    const c0 = rt.drawTxt();
    const firstDrawn = c0 && c0._lmDrawn === 1;
    D._lmPixiPinRaster(c0);
    rt.setTxt('COWUpdated');
    const c1 = rt.drawTxt();
    const cowRotatedOk = c1 && c1 !== c0 && c0._lmDrawn === 1 && c1._lmDrawn === 1 && rt.txtCtx.ogarioCtx === true;
    D._lmPixiPinRaster(c1);
    rt.setTxt('COWFail');
    const keepCtx = rt.txtCtx;
    failCowCtx = true;
    let cowThrew = false;
    try { rt.drawTxt(); } catch (e: unknown) { cowThrew = /Pinned raster COW 2D context unavailable/.test(String(e)); }
    failCowCtx = false;
    const cowFailPreserveOk = cowThrew && rt.txtCanvas === c1 && rt.txtCtx === keepCtx;

    // 3. Full 7-op ordered journal commit + placeholder hide + zero slot upload in _lmPixiSlotsSync
    const fakeCtx = mkMock2d();
    const slotSrc = { updates: 0, update() { this.updates++; } };
    const S = { used: true, lastF: 10, paintF: 10, bodyAcquireF: 10, nativeBodyF: 0, sprite: anchor, ctx: fakeCtx, src: slotSrc, canvas: {}, cw: 200, ch: 200, ox: 0, oy: 0, scale: 1 };
    P.slots = [S as unknown as PixiSlotMock];
    const cell: { id: number; x: number; y: number; size: number; _lmPxSlotF: number; _lmPxSlotK: number; targetNick: string; points: Array<{ x: number; y: number }>; _lmJp?: Float64Array; _lmJa?: unknown; _lmJn?: number; _jellyFrameId?: number } = { id: 1, x: 0, y: 0, size: 80, _lmPxSlotF: 10, _lmPxSlotK: 0, targetNick: 'Live7', points: [] };
    const mkPic = (w: number, h: number, circle: boolean) => ({ width: w, height: h, naturalWidth: w, naturalHeight: h, src: 'data:image/png;base64,' + w + 'x' + h + (circle ? 'c' : ''), _lmDrawn: 1, _lmCircle: !!circle, getContext() { return null; } });
    const bodyPic = mkPic(256, 256, false);
    D.cellsColored = { '#ff4400': bodyPic };
    /* C5 (#74 B44): replay, Expanding Land and the 'The Dying Light' nick reach the live suffix; a
     * replay colour filter on the slot context (Cell.draw's style.filter) is still refused */
    {
        const lmC5 = win.legendmod as Record<string, unknown>, fc = fakeCtx as unknown as { filter?: string | undefined };
        const tgt = () => !!(D._lmPixiSuffixTarget as (c: unknown, s: unknown, a: boolean, j: boolean) => unknown)(cell, fakeCtx, true, true);
        const prevFilter = fc.filter;
        lmC5._isReplay = true;
        const rp = tgt();
        fc.filter = 'grayscale(100%)';
        const rpFilter = tgt();
        fc.filter = 'hue-rotate(90deg)';
        const rpHue = tgt();
        fc.filter = prevFilter;
        lmC5._isReplay = false; lmC5.isLegendWorld = true;
        const el = tgt();
        lmC5.isLegendWorld = false;
        const nick0 = cell.targetNick;
        cell.targetNick = 'The Dying Light';
        const dl = tgt();
        cell.targetNick = nick0;
        if (P.liveSuffixJournal) (P.liveSuffixJournal as Map<unknown, unknown>).clear();
        check('C5: replay, Expanding Land and the \'The Dying Light\' nick reach the PixiJS live suffix (not a raster slot)', rp && el && dl, [rp, el, dl].join());
        check('C5: a replay colour filter on the slot context still keeps the cell a raster slot', !rpFilter && !rpHue, [rpFilter, rpHue].join());
    }
    const tBand = D._lmPixiSuffixBand(cell, fakeCtx, 0, 0, 90, '#112233');
    const tBody = D._lmPixiSuffixBody(cell, fakeCtx, bodyPic, 0, 0, 80, '#ff4400', true);
    const tSkin = D._lmPixiSuffixSkin(cell, fakeCtx, mkPic(128, 128, true), -80, -80, 160, 160);
    const tRing = D._lmPixiSuffixRing(cell, fakeCtx, 0, 0, 80, { color: '#00ff88', width: 4 });
    const tNick = D._lmPixiSuffixLabel(cell, fakeCtx, 'nick', mkPic(80, 24, false), -40, -12, 80, 24);
    const tMass = D._lmPixiSuffixLabel(cell, fakeCtx, 'mass', mkPic(60, 20, false), -30, 14, 60, 20);
    const tChat = D._lmPixiSuffixLabel(cell, fakeCtx, 'chat', mkPic(90, 22, false), -45, -36, 90, 22);
    const opsOk = tBand && tBody && tSkin && tRing && tNick && tMass && tChat;
    D._lmPixiSuffixFinish(cell);
    const nativeHideOk = opsOk && S.nativeBodyF === 10 && anchor.visible === false && P.textPool!._lmPxN === 8 && (P.liveSuffixJournal as Map<unknown, unknown>).size === 0;
    D._lmPixiSlotsSync(P);
    const zeroUploadOk = slotSrc.updates === 0 && !P.linkFail;

    // 4. Jelly snapshot simple radial proof + barrier replay with Path2D preservation + native fill commit
    ctx.defaultmapsettings.jellyPhisycs = true;
    D._jellyFrameId = 77;
    P.frameN = 11; D._glSkinFrame = 11; cell._lmPxSlotF = 11;
    P.textPool!.children.slice().forEach((ch) => P.textPool!.removeChild!(ch)); P.textPool!.addChildAt!(anchor, 0); P.textPool!._lmPxN = 1;
    layer3.spriteN = 0; layer3.tileN = 0; layer3.virusGraphicN = 0;
    S.used = true; S.lastF = 11; S.paintF = 11; S.bodyAcquireF = 11; S.nativeBodyF = 0; anchor.visible = true;
    cell.points = [];
    cell._lmJp = new Float64Array(24 * 3);
    for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * Math.PI * 2;
        const px = Math.cos(ang) * 70, py = Math.sin(ang) * 70;
        cell.points.push({ x: px, y: py });
        cell._lmJp[k * 3] = px; cell._lmJp[k * 3 + 1] = py; cell._lmJp[k * 3 + 2] = 70;
    }
    cell._lmJa = cell.points; cell._lmJn = 24; cell._jellyFrameId = 77;
    const radialOk = !!D._lmPixiJellySnapshot(cell);
    const badPts = [{ x: 20, y: 0 }, { x: 10, y: 20 }, { x: 15, y: -5 }, { x: -20, y: 0 }];
    const badJp = new Float64Array(4 * 3);
    badPts.forEach((pt, idx) => { badJp[idx * 3] = pt.x; badJp[idx * 3 + 1] = pt.y; badJp[idx * 3 + 2] = 20; });
    const badCell = { x: 0, y: 0, points: badPts, _lmJp: badJp, _lmJa: badPts, _lmJn: 4, _jellyFrameId: 77 };
    const crossedRejectOk = D._lmPixiJellySnapshot(badCell) === null;
    fakeCtx.fills = 0; fakeCtx.strokes = 0; fakeCtx.draws = 0;
    const jJelly = D._lmPixiSuffixJelly(cell, fakeCtx, 8, '#ffffff', true, true);
    const jNick = D._lmPixiSuffixLabel(cell, fakeCtx, 'nick', mkPic(80, 24, false), -40, -12, 80, 24);
    const jPrefixOk = jJelly && jNick;
    D._lmPixiSuffixBarrier(cell);
    D._lmPixiSuffixFinish(cell);
    const barrierReplayOk = jPrefixOk && anchor.visible === true && S.nativeBodyF !== 11 && fakeCtx.strokes === 1 && fakeCtx.draws === 1;
    D._lmPixiSlotsSync(P);
    const fallbackUploadOk = slotSrc.updates === 1 && !P.linkFail;
    P.frameN = 12; D._glSkinFrame = 12; cell._lmPxSlotF = 12;
    P.textPool!.children.slice().forEach((ch) => P.textPool!.removeChild!(ch)); P.textPool!.addChildAt!(anchor, 0); P.textPool!._lmPxN = 1;
    layer3.spriteN = 0; layer3.tileN = 0; layer3.virusGraphicN = 0;
    S.used = true; S.lastF = 12; S.paintF = 12; S.bodyAcquireF = 12; S.nativeBodyF = 0; anchor.visible = true;
    const j2Jelly = D._lmPixiSuffixJelly(cell, fakeCtx, 0, '#ff5500', false, true);
    const j2Ring = D._lmPixiSuffixRing(cell, fakeCtx, 0, 0, 70, { color: '#00ff88', width: 4 });
    const jellyNativeOk = j2Jelly && j2Ring;
    D._lmPixiSuffixFinish(cell);
    const jellyCommitOk = jellyNativeOk && S.nativeBodyF === 12 && (anchor.visible as boolean) === false;
    D._lmPixiSlotsSync(P);
    const jellyZeroUploadOk = slotSrc.updates === 1 && !P.linkFail;
    ctx.document.createElement = origCreateElement;
    check('PX-B26-B31: budget publication, COW raster pins, 7-op ordered suffix commit, zero slot upload, jelly radial check, and barrier Path2D replay',
        budgetOk && overSlotReject && firstDrawn && cowRotatedOk && cowFailPreserveOk && nativeHideOk && zeroUploadOk && radialOk && crossedRejectOk && barrierReplayOk && fallbackUploadOk && jellyCommitOk && jellyZeroUploadOk,
        JSON.stringify({ budgetOk, overSlotReject, firstDrawn, cowRotatedOk, cowFailPreserveOk, nativeHideOk, zeroUploadOk, radialOk, crossedRejectOk, barrierReplayOk, jJelly, jNick, strokes: fakeCtx.strokes, draws: fakeCtx.draws, fallbackUploadOk, jellyCommitOk, j2Jelly, j2Ring, pxN: P.textPool!._lmPxN, nativeBodyF: S.nativeBodyF, jellyZeroUploadOk, linkFail: P.linkFail || '' }));

    // 5. B36 (Comments #158-#161): 352 fault scenarios on real _lmPixiLiveTailInsert, zero Canvas setTransform during native placement,
    // linkFail gating, rewind gating, unexpected native commit/replay throw containment, cell-model finally restore boundary, and B37 budget/zoom!=DPR
    {
        interface TailNodeMock {
            label: string;
            parent: { removeChild(n: TailNodeMock): void; children?: TailNodeMock[] } | null;
            visible: boolean;
            filters: unknown[] | null;
            mask: unknown;
            destroyed?: boolean;
        }
        interface TailPoolMock {
            children: TailNodeMock[];
            _lmPxN: number;
            addChildAt(n: TailNodeMock, k: number): TailNodeMock;
            removeChild(n: TailNodeMock): TailNodeMock;
        }
        let b36Scenarios = 0, b36Bad = 0;
        const tailInsertFn = D._lmPixiLiveTailInsert as (t: { P: PixiPartMock & { linkFail?: string; liveSuffixQuarantine?: Set<unknown> }; pool: TailPoolMock; anchor: TailNodeMock; committed: TailNodeMock[] }, nodes: TailNodeMock[], cfg: () => void) => 'committed' | 'failed';
        for (const size of [2, 3, 7, 32]) {
            for (const anchorIdx of [0, size - 1]) {
                for (const borrowed of [false, true]) {
                    for (const mode of ['ok', 'throwBefore1', 'throwBefore2', 'throwAfter1', 'throwAfter2', 'removeBefore', 'removeAfter', 'filterClearFails', 'swap', 'replace', 'wrongParent', 'wrongCount', 'configureThrow', 'configureSwap', 'publishSwap', 'publishThrow', 'invalidOriginal', 'duplicateOriginal', 'foreign', 'active', 'duplicate', 'retired'] as const) {
                        const P0: { linkFail?: string; liveSuffixQuarantine?: Set<unknown> } = {};
                        const createNode = (label: string, parent: TailPoolMock | null = null): TailNodeMock => ({ label, parent, visible: true, filters: null, mask: null });
                        const pool: TailPoolMock = {
                            children: [],
                            _lmPxN: size,
                            removeChild(n) {
                                const k = this.children.indexOf(n);
                                if (k < 0) throw Error('missing');
                                this.children.splice(k, 1);
                                n.parent = null;
                                return n;
                            },
                            addChildAt(n, k) {
                                if (n.parent) n.parent.removeChild(n);
                                this.children.splice(k, 0, n);
                                n.parent = this;
                                return n;
                            }
                        };
                        for (let i = 0; i < size + 2; i++) pool.children.push(createNode('old' + i, pool));
                        const old = pool.children.slice(0, size), tail = pool.children.slice(size), nodes = [createNode('a'), createNode('b')];
                        if (borrowed) { pool.children.push(nodes[0]); nodes[0].parent = pool; }
                        const t = { P: P0 as PixiPartMock, pool, anchor: old[anchorIdx], committed: [] as TailNodeMock[] };
                        let calls = 0;
                        const origAdd = pool.addChildAt.bind(pool), origRem = pool.removeChild.bind(pool);
                        const swap = (): void => {
                            const ia = pool.children.indexOf(old[0]), ib = pool.children.indexOf(old[size - 1]);
                            [pool.children[ia], pool.children[ib]] = [pool.children[ib], pool.children[ia]];
                        };
                        pool.addChildAt = (n, k) => {
                            calls++;
                            if (mode === 'throwBefore' + calls) throw Error('before');
                            origAdd(n, k);
                            if (mode === 'throwAfter' + calls || mode === 'removeBefore' || mode === 'removeAfter' || mode === 'filterClearFails') throw Error('after');
                            if (calls === 1) {
                                if (mode === 'swap') swap();
                                if (mode === 'wrongParent') n.parent = null;
                                if (mode === 'wrongCount') pool._lmPxN = 999;
                                if (mode === 'replace') {
                                    const j = pool.children.indexOf(old[size - 1]);
                                    pool.children[j] = createNode('stranger', pool);
                                    old[size - 1].parent = null;
                                }
                            }
                            return n;
                        };
                        pool.removeChild = (n) => {
                            if (n === nodes[0] && calls > 0 && mode === 'removeBefore') throw Error('before remove');
                            const r = origRem(n);
                            if (n === nodes[0] && calls > 0 && mode === 'removeAfter') throw Error('after remove');
                            return r;
                        };
                        if (mode === 'publishSwap') {
                            let v = true;
                            Object.defineProperty(nodes[0], 'visible', { get: () => v, set: (nv: boolean) => { v = nv; if (nv && calls > 0) swap(); } });
                        }
                        if (mode === 'publishThrow') {
                            let v = true;
                            Object.defineProperty(nodes[0], 'visible', { get: () => v, set: (nv: boolean) => { v = nv; if (nv && calls > 0) throw Error('publish after mutation'); } });
                        }
                        if (mode === 'invalidOriginal') old[size - 1].parent = null;
                        if (mode === 'duplicateOriginal') pool.children[size - 1] = old[0];
                        if (mode === 'foreign') nodes[1].parent = { removeChild() { throw Error('must not touch'); } };
                        if (mode === 'active') nodes[1] = old[0];
                        if (mode === 'duplicate') nodes[1] = nodes[0];
                        if (mode === 'retired') P0.linkFail = 'earlier failure';
                        if (mode === 'filterClearFails') {
                            let filters: unknown[] | null = null;
                            Object.defineProperty(nodes[0], 'filters', { get: () => filters, set: (nv: unknown[] | null) => { if (nv === null && calls > 0) throw Error('cannot clear'); filters = nv; } });
                        }
                        const out = tailInsertFn.call(D, t, nodes, () => {
                            nodes[0].filters = [{}];
                            if (mode === 'configureThrow') throw Error('configure');
                            if (mode === 'configureSwap') swap();
                        });
                        const fatal = (['swap', 'replace', 'removeBefore', 'configureSwap', 'publishSwap', 'invalidOriginal', 'duplicateOriginal', 'filterClearFails', 'retired'] as readonly string[]).includes(mode);
                        const pre = (['foreign', 'active', 'duplicate', 'retired', 'invalidOriginal', 'duplicateOriginal'] as readonly string[]).includes(mode);
                        const good = mode === 'ok';
                        b36Scenarios++;
                        if (out !== (good ? 'committed' : 'failed')) b36Bad++;
                        if (Boolean(P0.linkFail) !== fatal) b36Bad++;
                        if (good) {
                            const expectArr = old.slice(); expectArr.splice(anchorIdx + 1, 0, ...nodes);
                            if (pool._lmPxN !== size + 2 || !expectArr.every((v, i) => pool.children[i] === v) || t.committed.length !== 2 || t.anchor !== nodes[1]) b36Bad++;
                        } else {
                            if (t.committed.length !== 0 || t.anchor !== old[anchorIdx]) b36Bad++;
                            if (!fatal && (pool._lmPxN !== size || !old.every((v, i) => pool.children[i] === v) || (!pre && !nodes.every((n) => !n.parent && !n.visible && !n.filters)))) b36Bad++;
                        }
                        if (!tail.every((n) => pool.children.includes(n))) b36Bad++;
                    }
                }
            }
        }
        check('PX-B36: real _lmPixiLiveTailInsert passes all 352 fault-matrix scenarios', b36Scenarios === 352 && b36Bad === 0, JSON.stringify({ b36Scenarios, b36Bad }));

        // Companion #159/#160: zero Canvas setTransform mutations during native commit, linkFail gating, and native/replay exception boundaries
        const noSetCtx = mkMock2d();
        let setXformCalls = 0;
        const origSetTf = noSetCtx.setTransform.bind(noSetCtx);
        noSetCtx.setTransform = function (...args: Parameters<typeof origSetTf>) { setXformCalls++; return origSetTf(...args); };
        P.linkFail = '';
        P.frameN = 13; D._glSkinFrame = 13; cell._lmPxSlotF = 13;
        P.textPool!.children.slice().forEach((ch) => P.textPool!.removeChild!(ch)); P.textPool!.addChildAt!(anchor, 0); P.textPool!._lmPxN = 1;
        layer3.spriteN = 0; layer3.tileN = 0; layer3.virusGraphicN = 0;
        S.used = true; S.lastF = 13; S.paintF = 13; S.bodyAcquireF = 13; S.nativeBodyF = 0; S.ctx = noSetCtx; anchor.visible = true;
        ctx.defaultmapsettings.jellyPhisycs = false;
        const cBand = D._lmPixiSuffixBand(cell, noSetCtx, 0, 0, 90, '#112233');
        const cBody = D._lmPixiSuffixBody(cell, noSetCtx, bodyPic, 0, 0, 80, '#ff4400', true);
        const cSkin = D._lmPixiSuffixSkin(cell, noSetCtx, mkPic(128, 128, true), -80, -80, 160, 160);
        const cNick = D._lmPixiSuffixLabel(cell, noSetCtx, 'nick', mkPic(80, 24, false), -40, -12, 80, 24);
        D._lmPixiSuffixFinish(cell);
        const zeroCanvasXformOk = cBand && cBody && cSkin && cNick && setXformCalls === 0 && S.nativeBodyF === 13 && !P.linkFail;

        // Native commit exception after first op + replay exception containment
        P.frameN = 14; D._glSkinFrame = 14; cell._lmPxSlotF = 14;
        P.textPool!.children.slice().forEach((ch) => P.textPool!.removeChild!(ch)); P.textPool!.addChildAt!(anchor, 0); P.textPool!._lmPxN = 1;
        layer3.spriteN = 0; S.used = true; S.lastF = 14; S.paintF = 14; S.bodyAcquireF = 14; S.nativeBodyF = 0; anchor.visible = true;
        noSetCtx.draws = 0; setXformCalls = 0;
        D._lmPixiSuffixBand(cell, noSetCtx, 0, 0, 90, '#112233');
        D._lmPixiSuffixLabel(cell, noSetCtx, 'nick', mkPic(80, 24, false), -40, -12, 80, 24);
        const origLivePicCommit = D._lmPixiLivePictureCommit;
        D._lmPixiLivePictureCommit = () => { throw Error('unexpected commit crash'); };
        D._lmPixiSuffixFinish(cell);
        D._lmPixiLivePictureCommit = origLivePicCommit;
        const nativeThrowCaughtOk = /unexpected live suffix native commit failure/.test(String(P.linkFail || '')) && noSetCtx.draws === 1 && (P.liveSuffixJournal as Map<unknown, unknown>).size === 0 && anchor.visible === true && setXformCalls === 0;
        const gatedAfterFailOk = D._lmPixiSuffixTarget(cell, noSetCtx, true, false) === null;

        // Replay throw inside _lmPixiSuffixFinish is contained cleanly
        P.linkFail = '';
        P.frameN = 15; D._glSkinFrame = 15; cell._lmPxSlotF = 15;
        S.used = true; S.lastF = 15; S.paintF = 15; S.bodyAcquireF = 15; S.nativeBodyF = 0;
        D._lmPixiSuffixBand(cell, noSetCtx, 0, 0, 90, '#112233');
        D._lmPixiSuffixLabel(cell, noSetCtx, 'nick', mkPic(80, 24, false), -40, -12, 80, 24);
        P.linkFail = 'preexisting failure';
        const origReplay = D._lmPixiSuffixReplay;
        D._lmPixiSuffixReplay = () => { throw Error('replay crash'); };
        D._lmPixiSuffixFinish(cell);
        D._lmPixiSuffixReplay = origReplay;
        const replayThrowCaughtOk = /finalization\/replay failed/.test(String(P.linkFail || '')) && (P.liveSuffixJournal as Map<unknown, unknown>).size === 0;

        // cell-model.js finally restore boundary guarantees style.restore() when finish or _fgN.restore() throws
        const cellSrc = RCM();
        const finIdx = cellSrc.indexOf('Restore both contexts even if the native finalizer or overlay restore throws');
        const outerFinIdx = cellSrc.lastIndexOf('finally {', finIdx - 60);
        const finStart = cellSrc.indexOf('try {', outerFinIdx), finEnd = cellSrc.indexOf('style.restore();', finIdx);
        const cellFinallySnippet = cellSrc.slice(finStart, finEnd) + 'style.restore(); } }';
        const runRestoreBoundary = (failFinish: boolean, failFg: boolean): number[] => {
            let fgRest = 0, stRest = 0;
            const bCtx = vm.createContext({
                drawRender: { _lmPixiSuffixFinish: () => { if (failFinish) throw Error('finish boom'); } },
                _fgN: { restore: () => { fgRest++; if (failFg) throw Error('fg boom'); } },
                style: { restore: () => { stRest++; } },
                removed: false
            });
            try { vm.runInContext(cellFinallySnippet.replace(/!this\.removed/, '!removed').replace(/_lmPixiSuffixFinish\(this\)/, '_lmPixiSuffixFinish(null)'), bCtx); } catch (_e) { }
            return [fgRest, stRest];
        };
        const [fg0, st0] = runRestoreBoundary(false, false);
        const [fg1, st1] = runRestoreBoundary(true, false);
        const [fg2, st2] = runRestoreBoundary(false, true);
        const restoreBoundaryOk = finIdx > 0 && fg0 === 1 && st0 === 1 && fg1 === 1 && st1 === 1 && fg2 === 1 && st2 === 1;

        check('PX-B36: zero Canvas setTransform on native commit, linkFail gating, native/replay throw containment & cell-model restore boundary',
            zeroCanvasXformOk && nativeThrowCaughtOk && gatedAfterFailOk && replayThrowCaughtOk && restoreBoundaryOk,
            JSON.stringify({ zeroCanvasXformOk, setXformCalls, nativeThrowCaughtOk, gatedAfterFailOk, replayThrowCaughtOk, restoreBoundaryOk, fg0, st0, fg1, st1, fg2, st2 }));

        // B37 (Comment #162): combined budget preflight + zoom!=DPR glow scale fix
        P.linkFail = '';
        const bFits = D._lmPixiLiveBudgetFits as (b: Record<string, number>, n: number, px: number, glows?: number, glowPx?: number, polySlots?: number, polyPx?: number) => boolean;
        const freshBudget = { n: 0, pixels: 0, glows: 0, glowPixels: 0, polySlots: 0, polyPixels: 0 };
        const n63Reject = !bFits({ ...freshBudget, n: 63 }, 2, 100, 1, 0, 1, 100);
        const glow8Reject = !bFits({ ...freshBudget, glows: 8 }, 2, 100, 1, 100);
        const bodyCombinedReject = !bFits({ ...freshBudget, pixels: 4194304 - 100 }, 2, 240, 1, 0, 1, 120);
        const picCombinedReject = !bFits({ ...freshBudget, pixels: 4194304 - 100 }, 2, 240, 1, 120);
        let reserveCalls = 0, glowScaleSeen = -1;
        const origPicRes = D._lmPixiRemovedReserve, origGlowRes = D._lmPixiRemovedGlowReserve;
        D._lmPixiRemovedReserve = () => { reserveCalls++; return origPicRes.call(D, layer3, bodyPic); };
        D._lmPixiRemovedGlowReserve = (ly: unknown, im: unknown, w: number, h: number, col: unknown, bud: unknown, sc: number) => {
            reserveCalls++; glowScaleSeen = sc; return origGlowRes.call(D, ly, im, w, h, col, bud, sc);
        };
        const overTarget = {
            P, S, layer: layer3, pool: P.textPool!, frame: 16, W: 1600, H: 1200, dpr: 2, px: 0.5, anchor, beforeN: 1, committed: [] as unknown[],
            budget: { n: 63, pixels: 4194304 - 100, glows: 0, glowPixels: 0, polySlots: 0, polyPixels: 0 }
        };
        P.canvas = { width: 1600, height: 1200 } as ElNode; D.canvasWidth = 800; D.canvasHeight = 600;
        const zoomState = { ...stSh, a: 0.5, d: 0.5, shadowBlur: 40, shadowColor: 'rgba(0,255,0,1)', shadowOffsetX: 0, shadowOffsetY: 0 };
        const picRef = mkPic(150, 150, false);
        const picRejectedNoReserve = !D._lmPixiLivePictureCommit(overTarget, { kind: 'nick', img: picRef, x: 0, y: 0, w: 300, h: 300, sourceW: 150, sourceH: 150, revision: 1, sourceURL: picRef.src, state: zoomState }) && reserveCalls === 0;
        const zoomTarget = {
            ...overTarget,
            budget: { frame: 16, n: 0, pixels: 0, glows: 0, glowPixels: 0, polySlots: 0, polyPixels: 0 }
        };
        D._lmPixiRemovedGlowReserve = (_ly: unknown, _im: unknown, _w: number, _h: number, _col: unknown, _bud: unknown, sc: number) => {
            reserveCalls++; glowScaleSeen = sc; return { sp: { x: 0, y: 0, width: 0, height: 0, alpha: 1, filters: null, visible: false, parent: null }, filters: [] };
        };
        layer3.sprites = [{}, {}] as unknown[]; layer3.spriteN = 0;
        P.textPool!.children.slice().forEach((ch) => P.textPool!.removeChild!(ch)); P.textPool!.addChildAt!(anchor, 0); P.textPool!._lmPxN = 1;
        const origTailInsert = D._lmPixiLiveTailInsert;
        D._lmPixiLiveTailInsert = (_t: unknown, _ns: Array<{ visible: boolean; filters: unknown[] | null }>, cfg: () => void) => { cfg(); return 'committed'; };
        const zoomGlowOk = D._lmPixiLivePictureCommit(zoomTarget, { kind: 'nick', img: picRef, x: 0, y: 0, w: 300, h: 300, sourceW: 150, sourceH: 150, revision: 1, sourceURL: picRef.src, state: zoomState });
        D._lmPixiLiveTailInsert = origTailInsert;
        /* B39-C.1: a pooled FX sprite still attached to another owner is refused before any reservation */
        const borrowFn = (D as unknown as Record<string, unknown>)._lmPixiLiveTailBorrowable as (P: unknown, pool: unknown, n: unknown) => boolean;
        const otherOwner = { children: [] as unknown[], removeChild() { throw Error('must not touch'); } };
        const fxAttached = { parent: otherOwner, visible: false, texture: 'old' };
        const borrowOk = borrowFn.call(D, P, P.textPool, { parent: null }) && !borrowFn.call(D, P, P.textPool, fxAttached) &&
            borrowFn.call(D, P, P.textPool, null) && !borrowFn.call(D, P, P.textPool, anchor);
        layer3.sprites = [fxAttached, {}] as unknown[]; layer3.spriteN = 0;
        const reserveBefore = reserveCalls, linkBefore = P.linkFail;
        const foreignRejected = !D._lmPixiLivePictureCommit({ ...zoomTarget, budget: { frame: 16, n: 0, pixels: 0, glows: 0, glowPixels: 0, polySlots: 0, polyPixels: 0 } },
            { kind: 'nick', img: picRef, x: 0, y: 0, w: 300, h: 300, sourceW: 150, sourceH: 150, revision: 1, sourceURL: picRef.src, state: zoomState });
        /* (control: the same commit with unattached pooled sprites goes through) */
        layer3.sprites = [{}, {}] as unknown[]; layer3.spriteN = 0;
        const tailInsertSaved = D._lmPixiLiveTailInsert;
        D._lmPixiLiveTailInsert = (_t: unknown, _ns: unknown, cfg: () => void) => { cfg(); return 'committed'; };
        const controlOk = D._lmPixiLivePictureCommit({ ...zoomTarget, budget: { frame: 16, n: 0, pixels: 0, glows: 0, glowPixels: 0, polySlots: 0, polyPixels: 0 } },
            { kind: 'nick', img: picRef, x: 0, y: 0, w: 300, h: 300, sourceW: 150, sourceH: 150, revision: 1, sourceURL: picRef.src, state: zoomState });
        D._lmPixiLiveTailInsert = tailInsertSaved;
        check('PX-B39C.1: a pooled node of another owner is not borrowable; the commit is refused before a reservation touches it (no linkFail)',
            borrowOk && foreignRejected && controlOk && reserveCalls > reserveBefore && fxAttached.parent === otherOwner && fxAttached.texture === 'old' &&
            fxAttached.visible === false && P.linkFail === linkBefore,
            JSON.stringify({ borrowOk, foreignRejected, controlOk, reserves: reserveCalls - reserveBefore, linkFail: P.linkFail }));
        D._lmPixiRemovedReserve = origPicRes; D._lmPixiRemovedGlowReserve = origGlowRes;
        P.canvas = { width: 800, height: 600 } as ElNode;
        check('PX-B37: combined live effect budget preflight and DPR scale on zoomed glow reserve',
            n63Reject && glow8Reject && bodyCombinedReject && picCombinedReject && picRejectedNoReserve && zoomGlowOk && glowScaleSeen === 2,
            JSON.stringify({ n63Reject, glow8Reject, bodyCombinedReject, picCombinedReject, picRejectedNoReserve, reserveCalls, zoomGlowOk, glowScaleSeen }));

        // B38 (Comments #163/#164): irreversible ordered-slot barrier + failed replay retirement matrix
        let b38Cases = 0, b38Checks = 0, b38Bad = 0, b38OrdinaryOk = false;
        const b38Ck = (ok: boolean): void => { b38Checks++; if (!ok) b38Bad++; };
        const origSuffixReplay = D._lmPixiSuffixReplay;
        const origJelly = ctx.defaultmapsettings.jellyPhisycs;
        let b38Replays = 0, b38ThrowMode = false;
        D._lmPixiSuffixReplay = () => {
            b38Replays++;
            if (b38ThrowMode) throw new Error('injected partial replay');
        };
        try {
            ctx.defaultmapsettings.jellyPhisycs = false;
            P.linkFail = '';
            P.frameN = 10;
            D._glSkinFrame = 10;
            P.canvas = { width: 800, height: 600 } as ElNode;
            D.canvasWidth = 800;
            D.canvasHeight = 600;
            const ordCtx = mkMock2d();
            const ordCell = { id: 1, x: 0, y: 0, size: 80, _lmPxSlotF: 10, _lmPxSlotK: 0, targetNick: '', removed: false, points: [] };
            const ordSlot: Record<string, unknown> = { ctx: ordCtx, sprite: anchor, src: slotSrc, used: true, lastF: 10, paintF: 10, bodyAcquireF: 10, nativeBodyF: 0 };
            P.slots = [ordSlot as unknown as PixiSlotMock];
            (P as unknown as { liveSuffixJournal?: Map<unknown, unknown> | undefined }).liveSuffixJournal = undefined;
            b38OrdinaryOk = Boolean(D._lmPixiSuffixTarget(ordCell, ordCtx, true, true));
            /* B43c.7: the fifth argument (mirror) and the sixth (the certified special hue) are separate
             * permissions: a hue filter passes only with the sixth, a mirror alone never accepts it */
            {
                const jr = P as unknown as { liveSuffixJournal?: Map<unknown, unknown> | undefined };
                const pr = P as unknown as { liveJellyRasterProbe?: boolean | undefined };
                const probeWas = pr.liveJellyRasterProbe;
                pr.liveJellyRasterProbe = prodProbes.raster;
                /* raster: a raster-backed (mirror) transaction of this cell is open */
                const tryT = (filter: string, raster: boolean, ...perm: boolean[]) => {
                    jr.liveSuffixJournal = raster ? new Map([[ordSlot, { cell: ordCell, S: ordSlot, frame: 10, ops: [], lastOrder: -1, bailed: false, pins: [], rasterBacked: true, rasterPainted: 0 }]]) : undefined;
                    (ordCtx as unknown as { filter: string }).filter = filter;
                    return Boolean(D._lmPixiSuffixTarget(ordCell, ordCtx, true, true, ...perm));
                };
                const hue = 'hue-rotate(-0.25turn)';
                const perms = [
                    tryT(hue, false), tryT(hue, true, true), tryT(hue, true, true, false), tryT('none', true, true),
                    tryT(hue, true, true, true), tryT(hue, false, false, true), tryT(hue, true, false, true), tryT('sepia(1)', true, true, true), tryT('none', false)
                ];
                pr.liveJellyRasterProbe = probeWas;
                (ordCtx as unknown as { filter: string }).filter = 'none';
                jr.liveSuffixJournal = undefined;
                check('PX-B43c.7: real _lmPixiSuffixTarget: hue filter only with the special-hue permission (not with mirror alone); other filters never',
                    perms.join() === 'false,false,false,true,true,true,false,false,true', perms.join());
            }
            const b38Modes = [
                'absent', 'empty-map', 'empty-tx', 'recorded', 'bailed',
                'foreign', 'stale-tx', 'throw', 'prior-failure', 'stale-cell',
                'unused', 'unpainted', 'stale-slot', 'missing-context'
            ] as const;
            for (const b38Frame of [1, 17, 100]) {
                for (const b38SkinF of [2, 99, 500]) {
                    for (const b38Mode of b38Modes) {
                        b38Cases++;
                        b38Replays = 0;
                        b38ThrowMode = b38Mode === 'throw';
                        P.linkFail = '';
                        P.frameN = b38Frame;
                        D._glSkinFrame = b38SkinF;
                        P.canvas = { width: 800, height: 600 } as ElNode;
                        D.canvasWidth = 800;
                        D.canvasHeight = 600;
                        const b38Ctx = mkMock2d();
                        const b38Cell: { id: number; x: number; y: number; size: number; _lmPxSlotF: number; _lmPxSlotK: number; targetNick: string; removed: boolean; points: Array<{ x: number; y: number }> } = {
                            id: 1, x: 0, y: 0, size: 80, _lmPxSlotF: b38SkinF, _lmPxSlotK: 0, targetNick: '', removed: false, points: []
                        };
                        const b38Slot: Record<string, unknown> = {
                            ctx: b38Ctx, sprite: anchor, src: slotSrc, used: true,
                            lastF: b38SkinF, paintF: b38SkinF, bodyAcquireF: b38SkinF, nativeBodyF: 0
                        };
                        P.slots = [b38Slot as unknown as PixiSlotMock];
                        const pRec = P as unknown as { liveSuffixJournal?: Map<unknown, { cell: unknown; S: unknown; frame: number; bailed: boolean; ops: unknown[]; lastOrder: number; pins: unknown[] }> | undefined };
                        delete pRec.liveSuffixJournal;
                        if (b38Mode === 'empty-map') pRec.liveSuffixJournal = new Map();
                        if (b38Mode === 'empty-tx' || b38Mode === 'recorded' || b38Mode === 'bailed' || b38Mode === 'foreign' || b38Mode === 'stale-tx' || b38Mode === 'throw' || b38Mode === 'prior-failure') {
                            pRec.liveSuffixJournal = new Map([[b38Slot, {
                                cell: b38Mode === 'foreign' ? {} : b38Cell,
                                S: b38Slot,
                                frame: b38Mode === 'stale-tx' ? b38Frame - 1 : b38Frame,
                                bailed: b38Mode === 'bailed',
                                ops: b38Mode === 'empty-tx' ? [] : [{}],
                                lastOrder: 0,
                                pins: []
                            }]]);
                        }
                        if (b38Mode === 'prior-failure') P.linkFail = 'prior';
                        if (b38Mode === 'stale-cell') b38Cell._lmPxSlotF--;
                        if (b38Mode === 'unused') b38Slot.used = false;
                        if (b38Mode === 'unpainted') b38Slot.paintF = b38SkinF - 1;
                        if (b38Mode === 'stale-slot') b38Slot.lastF = b38SkinF - 1;
                        if (b38Mode === 'missing-context') b38Slot.ctx = null;
                        const b38Valid = b38Mode !== 'stale-cell' && b38Mode !== 'unused' && b38Mode !== 'unpainted' && b38Mode !== 'stale-slot' && b38Mode !== 'missing-context';
                        const b38Tx = pRec.liveSuffixJournal ? pRec.liveSuffixJournal.get(b38Slot) : undefined;
                        D._lmPixiSuffixBarrier(b38Cell);
                        D._lmPixiSuffixBarrier(b38Cell);
                        b38Ck((b38Slot.suffixBarrierF === b38SkinF) === b38Valid);
                        b38Ck(b38Replays === (b38Mode === 'recorded' || b38Mode === 'throw' || b38Mode === 'prior-failure' ? 1 : 0));
                        b38Ck(Boolean(P.linkFail) === (b38Mode === 'foreign' || b38Mode === 'stale-tx' || b38Mode === 'throw' || b38Mode === 'prior-failure'));
                        if (b38Mode === 'prior-failure') b38Ck(P.linkFail === 'prior');
                        if (b38Mode === 'foreign' || b38Mode === 'stale-tx') b38Ck(P.linkFail === 'B38 live suffix barrier owner mismatch');
                        if (b38Mode === 'throw') b38Ck(P.linkFail === 'B38 live suffix barrier replay failed');
                        if (b38Tx && (b38Mode === 'recorded' || b38Mode === 'throw' || b38Mode === 'empty-tx' || b38Mode === 'bailed' || b38Mode === 'prior-failure')) {
                            b38Ck(b38Tx.bailed === true);
                        }
                        if (b38Valid) {
                            b38Ck(D._lmPixiSuffixTarget(b38Cell, b38Ctx, true, true) === null);
                        }
                        if (!P.linkFail) {
                            if (pRec.liveSuffixJournal) pRec.liveSuffixJournal.clear();
                            P.frameN = (P.frameN || 0) + 1;
                            D._glSkinFrame = (D._glSkinFrame || 0) + 1;
                            b38Cell._lmPxSlotF = D._glSkinFrame;
                            b38Slot.used = true;
                            b38Slot.lastF = b38Slot.paintF = D._glSkinFrame;
                            b38Slot.ctx = b38Ctx;
                            b38Ck(Boolean(D._lmPixiSuffixTarget(b38Cell, b38Ctx, true, true)));
                        }
                    }
                }
            }
        } finally {
            D._lmPixiSuffixReplay = origSuffixReplay;
            ctx.defaultmapsettings.jellyPhisycs = origJelly;
            P.linkFail = '';
        }
        check('PX-B38: irreversible ordered-slot barrier and failed replay retirement matrix',
            b38OrdinaryOk && b38Cases === 126 && b38Checks === 630 && b38Bad === 0,
            JSON.stringify({ b38OrdinaryOk, b38Cases, b38Checks, b38Bad }));

        // B39 / B39a (Comments #167, #168, #171, #172): deterministic solid-dash replay,
        // conservative picture sampler admission, 10-slot order, generated PNG indicator marks,
        // and native merge label / no-paint merge barrier elimination
        let b39Cases = 0, b39Checks = 0, b39Bad = 0;
        const b39Ck = (ok: boolean): void => { b39Checks++; if (!ok) b39Bad++; };
        const ctxAny = ctx as unknown as Record<string, unknown>;
        const prevHtmlImg = ctxAny.HTMLImageElement;
        const prevCanvas2d = ctxAny.CanvasRenderingContext2D;
        class FakeHtmlImg {
            complete = true;
            naturalWidth = 90;
            naturalHeight = 50;
            width = 90;
            height = 50;
            src = 'data:image/png;base64,iVBORw0KGgo=';
            currentSrc = 'data:image/png;base64,iVBORw0KGgo=';
            _failed = false;
            tainted = false;
            _lmDrawn: number | undefined = undefined;
            readyState: number | undefined = undefined;
        }
        const savedInd = D.indicator;
        const savedHeart = D.heartIndicator;
        const savedSmile = D.smileIndicator;
        const savedGetInd = D._lmTeammatesIndImage;
        const prevDs = ctx.defaultSettings;
        const ds = prevDs || (ctx.defaultSettings = {});
        const savedIndMode = ds.indicators;
        const origValid = D._lmPixiLiveSourceValid;
        const origPlace = D._lmPixiLiveRectPlacement;
        const origReserve = D._lmPixiRemovedReserve;
        try {
            ctxAny.HTMLImageElement = FakeHtmlImg;
            // 1. Replay solid-dash restoration + drawImage arg arity across kinds
            const baseState = {
                a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, globalAlpha: 0.7,
                shadowBlur: 0, shadowColor: 'transparent', shadowOffsetX: 0, shadowOffsetY: 0,
                globalCompositeOperation: 'source-over', filter: 'none',
                lineWidth: 3, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10,
                imageSmoothingEnabled: true, imageSmoothingQuality: 'low'
            };
            D._lmPixiLiveSourceValid = () => true;
            for (const kind of ['contour', 'ring', 'jelly', 'band', 'skin', 'mass', 'indicator', 'badge', 'merge'] as const) {
                for (const dash of [[], [2, 3], [0, 2, 4, 6]]) {
                    for (const offset of [-9, 0, 7]) {
                        for (const fail of [false, true]) {
                            b39Cases++;
                            let liveDash = dash.slice();
                            const stack: Array<[number[], number]> = [];
                            const calls: Array<{ op: string; argc?: number }> = [];
                            const strokeBox: { v: { dash: number[]; offset: number } | null } = { v: null };
                            const rCtx = {
                                lineDashOffset: offset,
                                getTransform: () => baseState,
                                save() { stack.push([liveDash.slice(), this.lineDashOffset]); },
                                restore() { const sv = stack.pop()!; liveDash = sv[0]; this.lineDashOffset = sv[1]; },
                                getLineDash: () => liveDash.slice(),
                                setLineDash(v: number[]) { liveDash = v.slice(); calls.push({ op: 'set' }); },
                                stroke() {
                                    strokeBox.v = { dash: liveDash.slice(), offset: this.lineDashOffset };
                                    if (fail) throw new Error('injected stroke failure');
                                },
                                fill() { calls.push({ op: 'fill' }); },
                                drawImage(...a: unknown[]) { calls.push({ op: 'draw', argc: a.length }); }
                            };
                            const sp = { visible: false };
                            const op = {
                                kind, state: baseState, x: 10, y: 20, r: 24, width: 3, color: '#ff0000',
                                pts: new Float64Array([0, 0, 10, 0, 0, 10]), count: 3, isContour: kind === 'jelly',
                                img: new FakeHtmlImg(), w: 40, h: 40
                            };
                            let threw = false;
                            try {
                                D._lmPixiSuffixReplay({ S: { ctx: rCtx, sprite: sp }, ops: [op] });
                            } catch (_e) {
                                threw = true;
                            }
                            const strokeState = strokeBox.v;
                            const isStroke = kind === 'contour' || kind === 'ring' || kind === 'jelly';
                            const isPic = kind === 'skin' || kind === 'mass' || kind === 'indicator' || kind === 'badge' || kind === 'merge';
                            b39Ck(JSON.stringify(liveDash) === JSON.stringify(dash));
                            b39Ck(rCtx.lineDashOffset === offset && stack.length === 0 && sp.visible === true);
                            b39Ck(threw === (isStroke && fail));
                            b39Ck(isStroke ? (strokeState !== null && strokeState.dash.length === 0 && strokeState.offset === 0) : strokeState === null);
                            b39Ck(calls.filter(c0 => c0.op === 'set').length === (isStroke && dash.length ? 1 : 0));
                            if (isPic) {
                                const drawCalls = calls.filter(c0 => c0.op === 'draw');
                                b39Ck(drawCalls.length === 1 && drawCalls[0].argc === (kind === 'indicator' ? 3 : 5));
                            }
                        }
                    }
                }
            }

            // 2. Conservative picture smoothing check in _lmPixiLivePictureCommit
            for (const enabled of [false, true]) {
                for (const quality of ['low', 'medium', 'high'] as const) {
                    for (const srcValid of [false, true]) {
                        b39Cases++;
                        let srcCalls = 0, placeCalls = 0, reserveCalls39 = 0;
                        D._lmPixiLiveSourceValid = () => { srcCalls++; return srcValid; };
                        D._lmPixiLiveRectPlacement = () => { placeCalls++; return null; };
                        D._lmPixiRemovedReserve = () => { reserveCalls39++; return {}; };
                        const ok = D._lmPixiLivePictureCommit(
                            { P: {}, S: {}, layer: {}, budget: {} },
                            { kind: 'nick', state: { ...baseState, imageSmoothingEnabled: enabled, imageSmoothingQuality: quality } }
                        );
                        const allowed = enabled && quality === 'low';
                        b39Ck(ok === false && reserveCalls39 === 0);
                        b39Ck(srcCalls === Number(allowed) && placeCalls === Number(allowed && srcValid));
                    }
                }
            }
            D._lmPixiLiveSourceValid = origValid;
            D._lmPixiLiveRectPlacement = origPlace;
            D._lmPixiRemovedReserve = origReserve;

            // 3. 12-slot ordering [0, 1, 2, 2.5, 2.7, 2.75, 3, 3.5, 4, 5, 5.5, 6], capacity cap, and NaN/non-increasing rejection
            const tx12 = { cell: null, S: null, frame: 10, bailed: false, ops: [] as unknown[], lastOrder: -1, pins: [] };
            const expectedOrder = [0, 1, 2, 2.5, 2.7, 2.75, 3, 3.5, 4, 5, 5.5, 6];
            for (let oi = 0; oi < expectedOrder.length; oi++) {
                b39Ck(D._lmPixiSuffixRecord(tx12, expectedOrder[oi], { kind: 'nick' }) === true);
            }
            b39Ck(tx12.ops.length === 12 && D._lmPixiSuffixRecord(tx12, 7, { kind: 'chat' }) === false && tx12.ops.length === 12);
            const txBad = { cell: null, S: null, frame: 10, bailed: false, ops: [] as unknown[], lastOrder: -1, pins: [] };
            b39Ck(D._lmPixiSuffixRecord(txBad, 3.5, { kind: 'indicator' }) === true);
            b39Ck(D._lmPixiSuffixRecord(txBad, 3, { kind: 'ring' }) === false);
            b39Ck(D._lmPixiSuffixRecord(txBad, 3.5, { kind: 'indicator' }) === false);
            b39Ck(D._lmPixiSuffixRecord(txBad, NaN, { kind: 'indicator' }) === false);
            b39Ck(txBad.ops.length === 1);

            // 4. _lmPixiSuffixMark + _lmPixiLiveSourceValid + B39a generated PNG contract + merge label & no-paint barrier
            P.linkFail = '';
            P.frameN = 25;
            D._glSkinFrame = 25;
            P.canvas = { width: 800, height: 600 } as ElNode;
            D.canvasWidth = 800; D.canvasHeight = 600;
            const indCtx = mkMock2d();
            const indNormal = new FakeHtmlImg(); indNormal.naturalWidth = indNormal.width = 90; indNormal.naturalHeight = indNormal.height = 50;
            const indHeart = new FakeHtmlImg(); indHeart.naturalWidth = indHeart.width = 50; indHeart.naturalHeight = indHeart.height = 50;
            const indSmile = new FakeHtmlImg(); indSmile.naturalWidth = indSmile.width = 150; indSmile.naturalHeight = indSmile.height = 150;
            D.indicator = indNormal;
            D.heartIndicator = indHeart;
            D.smileIndicator = indSmile;
            D._lmTeammatesIndImage = () => (ds.indicators === 'heart' ? D.heartIndicator : ds.indicators === 'smile' ? D.smileIndicator : D.indicator);
            const mkIndSlot = (id: number) => {
                const c = { id, x: 0, y: 0, size: 80, _lmPxSlotF: 25, _lmPxSlotK: 0, targetNick: '', removed: false, points: [] };
                const s: Record<string, unknown> = { ctx: indCtx, sprite: anchor, src: slotSrc, used: true, lastF: 25, paintF: 25, bodyAcquireF: 25, nativeBodyF: 0 };
                return { c, s };
            };
            const pMap = P as unknown as { liveSuffixJournal?: Map<unknown, { ops: Array<{ kind: string; img?: unknown }> }> | undefined };
            for (const [mName, imgObj, w39, h39] of [
                ['normal', indNormal, 90, 50],
                ['heart', indHeart, 50, 50],
                ['smile', indSmile, 150, 150]
            ] as const) {
                b39Cases++;
                ds.indicators = mName;
                const { c, s } = mkIndSlot(201);
                P.slots = [s as unknown as PixiSlotMock];
                pMap.liveSuffixJournal = new Map();
                const accepted = D._lmPixiSuffixMark(c, indCtx, 'indicator', imgObj, 10, 20, w39, h39);
                const txInd = pMap.liveSuffixJournal.get(s);
                b39Ck(accepted === true && s.suffixBarrierF !== 25 && !!txInd && txInd.ops.length === 1 && txInd.ops[0].kind === 'indicator');
                b39Ck(D._lmPixiLiveSourceValid(txInd!.ops[0]) === true);
                imgObj.complete = false;
                b39Ck(D._lmPixiLiveSourceValid(txInd!.ops[0]) === false);
                imgObj.complete = true;
                // Merge label immediately after indicator at order 5.5
                const mAccepted = D._lmPixiSuffixLabel(c, indCtx, 'merge', mkPic(48, 20, false), 15, 25, 48, 20);
                b39Ck(mAccepted === true && txInd!.ops.length === 2 && txInd!.ops[1].kind === 'merge');
            }
            // Reject remote badge (compatibility fallback), wrong PNG URL, wrong dims, shadow, bad smoothing
            const badBadgeCell = mkIndSlot(202);
            P.slots = [badBadgeCell.s as unknown as PixiSlotMock];
            pMap.liveSuffixJournal = new Map();
            ds.indicators = 'normal';
            b39Ck(D._lmPixiSuffixMark(badBadgeCell.c, indCtx, 'badge', indNormal, 0, 0, 90, 50) === false && badBadgeCell.s.suffixBarrierF === 25);

            const fakeUrlImg = new FakeHtmlImg();
            fakeUrlImg.src = fakeUrlImg.currentSrc = 'https://example.com/ind.png';
            D.indicator = fakeUrlImg;
            const badUrlCell = mkIndSlot(203);
            P.slots = [badUrlCell.s as unknown as PixiSlotMock];
            pMap.liveSuffixJournal = new Map();
            b39Ck(D._lmPixiSuffixMark(badUrlCell.c, indCtx, 'indicator', fakeUrlImg, 0, 0, 90, 50) === false && badUrlCell.s.suffixBarrierF === 25);

            // Real drawMerge extracted check: no barrier when merge timer absent; uses _lmPixiSuffixLabel when active
            const cmSrc = RCM();
            const dmStart = cmSrc.indexOf('this.drawMerge = function');
            const dmEnd = cmSrc.indexOf('this.drawMass = function', dmStart);
            b39Ck(dmStart >= 0 && dmEnd > dmStart);
            const dmBody = cmSrc.slice(dmStart, dmEnd);
            let dmBarriers = 0, dmLabels = 0, dmDraws = 0, dmSec: number | null = null;
            const dmCtx = { drawImage() { dmDraws++; } };
            const fakeMergeCell: Record<string, unknown> = {
                id: 77, x: 100, y: 120, size: 80, mass: 120, margin: 10, scale: 1,
                massSize: 20, strokeMass: true, massStrokeSize: 3, isPlayerCell: true, isVirus: false,
                removed: false, redrawMerge: true,
                mergeCanvas: {
                    setDrawing() {}, setFontSize() {}, setScale() {}, setTxt() {},
                    drawTxt() { return { width: 40, height: 20 }; }
                }
            };
            const dmFn = new Function('defaultSettings', 'defaultmapsettings', 'drawRender', 'CellTimerTrigger', 'window',
                /* labelPainter: cell-labels.js's typed view of drawRender (the same object), which the label painters are called through */
                'const o = {}; var labelPainter = drawRender; o' + dmBody.slice(dmBody.indexOf('.drawMerge')) + ' return o.drawMerge;') as (
                    ds: unknown, dms: unknown, dr: unknown, ctt: unknown, w: unknown) => (this: unknown, ctx: unknown) => void;
            const mergeHandler = dmFn(
                { massColor: '#fff', massFontFamily: 'sans', massFontWeight: 700, massStrokeColor: '#000' },
                { mergeTimer: true },
                {
                    scale: 1, _glSkinFrame: 25,
                    _lmPixiSuffixBarrier() { dmBarriers++; },
                    _lmPixiSuffixLabel(_c: unknown, _ctx: unknown, kind: unknown) { dmLabels++; return kind === 'merge'; }
                },
                () => {},
                {
                    ExternalScripts: true,
                    playerCellsId: {},
                    LM_DPR: 1,
                    MergeTimerController: { seconds: () => dmSec }
                }
            );
            mergeHandler.call(fakeMergeCell, dmCtx);
            b39Ck(dmBarriers === 0 && dmLabels === 0 && dmDraws === 0);
            dmSec = 12;
            mergeHandler.call(fakeMergeCell, dmCtx);
            b39Ck(dmBarriers === 0 && dmLabels === 1 && dmDraws === 0);
        } finally {
            ctxAny.HTMLImageElement = prevHtmlImg;
            ctxAny.CanvasRenderingContext2D = prevCanvas2d;
            D.indicator = savedInd;
            D.heartIndicator = savedHeart;
            D.smileIndicator = savedSmile;
            D._lmTeammatesIndImage = savedGetInd;
            if (!prevDs) delete ctx.defaultSettings;
            else ds.indicators = savedIndMode;
            D._lmPixiLiveSourceValid = origValid;
            D._lmPixiLiveRectPlacement = origPlace;
            D._lmPixiRemovedReserve = origReserve;
            P.linkFail = '';
        }
        check('PX-B39: deterministic solid-dash replay, sampler guard, 12-op order, generated PNG indicator marks, and native merge label',
            b39Cases === 177 && b39Checks >= 900 && b39Bad === 0,
            JSON.stringify({ b39Cases, b39Checks, b39Bad }));

        // B39-C / B39-D / B39-E (Comments #177-#181): integrated raster observe/confirm matrix + 1088+ mirror finish/rollback matrix
        {
            const tsMod = sourceAstMod.loadCompiler();
            const rcSrc = R('LMexpress/engine/core/render/render-pixi-cells.js');
            const cmSrcAll = RCM();
            const wsSrcAll = shadersSrc;
            const piSrcAll = R('LMexpress/engine/core/render/render-pixi-init.js');
            const tpSrcAll = R('LMexpress/engine/core/settings/theme-presets.js');
            const rcSf = sourceAstMod.sourceAst(tsMod, rcSrc, 'render-pixi-cells.js');
            const wsSf = sourceAstMod.sourceAst(tsMod, wsSrcAll, 'render-pixi-glsl.js');
            const cmSf = sourceAstMod.sourceAst(tsMod, cmSrcAll, 'cell-model.js');
            // The sources are fixed for the whole run, so each method text is sliced once (one AST walk per
            // name) and reused by every matrix case; each case still builds a fresh owner object from the text.
            const sliceMemo = new Map<ReturnType<typeof sourceAstMod.sourceAst>, Map<string, string>>();
            const memoSlice = (sf: ReturnType<typeof sourceAstMod.sourceAst>, name: string, make: () => string): string => {
                let bySf = sliceMemo.get(sf);
                if (!bySf) sliceMemo.set(sf, bySf = new Map<string, string>());
                let text = bySf.get(name);
                if (text === undefined) bySf.set(name, text = make());
                return text;
            };
            const sliceMethod = (sf: ReturnType<typeof sourceAstMod.sourceAst>, name: string): string =>
                memoSlice(sf, 'method ' + name, () => sourceAstMod.slice(sf, sourceAstMod.unique(sourceAstMod.all(tsMod, sf,
                    (n): n is typeof n & { name: unknown } => tsMod.isMethodDeclaration(n) && sourceAstMod.ident(tsMod, n.name, name)),
                    'method ' + name)));
            const sliceCellAssign = (name: string): string => memoSlice(cmSf, 'cell.' + name, () => {
                const st = sourceAstMod.unique(sourceAstMod.all(tsMod, cmSf, (n): n is typeof n & { right: typeof n } =>
                    tsMod.isBinaryExpression(n) && n.operatorToken.kind === tsMod.SyntaxKind.EqualsToken &&
                    tsMod.isPropertyAccessExpression(n.left) && n.left.expression.kind === tsMod.SyntaxKind.ThisKeyword &&
                    n.left.name.text === name), 'cell.' + name);
                return sourceAstMod.slice(cmSf, st.right);
            });

            // 1. PX-B39C: 80-case confirmation + barrier-during-paint + duplicate-confirm matrix using integrated methods
            let b39cCases = 0, b39cChecks = 0, b39cBad = 0;
            const b39cCk = (ok: boolean): void => { b39cChecks++; if (!ok) b39cBad++; };
            const b39cMat = { a: 0.83, b: 0, c: 0, d: 0.83, e: 10, f: 20 };
            const b39cFns: Record<string, (...a: unknown[]) => unknown> = {};
            const mkCellsOwner = (): Record<string, unknown> => {
                const ownerSrc = 'return ({' +
                    ['_lmPixiRasterTx', '_lmPixiRasterTicket', '_lmPixiRasterSameMatrix', '_lmPixiRasterConfirm',
                        '_lmPixiRasterObserve', '_lmPixiSuffixBarrier', '_lmPixiSuffixRecord', '_lmPixiSuffixHasBody',
                        '_lmPixiMirrorOwned', '_lmPixiMirrorReady', '_lmPixiMirrorPrefixIntact', '_lmPixiMirrorRollback',
                        '_lmPixiMirrorFinish', '_lmPixiSuffixFinish'].map(name => sliceMethod(rcSf, name)).join(',\n') + '});';
                return new Function(ownerSrc)() as Record<string, unknown>;
            };
            Object.assign(b39cFns, mkCellsOwner());

            for (const kind of ['jellySkin', 'ring', 'nick', 'mass', 'chat'] as const) {
                for (const mode of [
                    'success', 'reject', 'throwCapture', 'throwAfterRecord',
                    'throwPaint', 'badMatrix', 'sourceInvalid', 'disabled',
                    'foreign', 'frame', 'slotFrame', 'replacement',
                    'wrongContext', 'barrierDuringPaint', 'recordDuringPaint',
                    'duplicateConfirm'
                ] as const) {
                    b39cCases++;
                    const mCtx = { getTransform: () => ({ ...b39cMat }) };
                    const mCell = { _lmPxSlotF: 9, _lmPxSlotK: 0 };
                    const mSlot: Record<string, unknown> = {
                        used: true, lastF: 9, paintF: 9,
                        bodyAcquireF: 4, nativeBodyF: -1,
                        ctx: mCtx, sprite: { visible: true }, src: {}
                    };
                    const bodyOp = { kind: 'jelly', state: b39cMat };
                    const mTx: Record<string, unknown> = {
                        S: mSlot, cell: mCell, frame: 4, rasterBacked: true,
                        rasterBodyPainted: true, rasterPainted: 1,
                        ops: [bodyOp], lastOrder: 1, bailed: false
                    };
                    const mP: Record<string, unknown> = {
                        slots: [mSlot], frameN: 4, liveJellyRasterProbe: prodProbes.raster,
                        liveSuffixJournal: new Map([[mSlot, mTx]])
                    };
                    let replays = 0, painted = 0, capturedTicket: unknown = null, errCaught = false;
                    const Rmock: Record<string, unknown> = {
                        ...b39cFns,
                        _lmPixi: mP,
                        _glSkinFrame: 9,
                        _lmPixiLiveSourceValid: () => true,
                        _lmPixiSuffixReplay: () => { replays++; }
                    };
                    const op = { kind, state: b39cMat, picture: { kind: 'skin', state: b39cMat } };
                    const origTicket = Rmock._lmPixiRasterTicket as (...a: unknown[]) => unknown;
                    Rmock._lmPixiRasterTicket = function (this: unknown, ...a: unknown[]) {
                        capturedTicket = origTicket.apply(this, a);
                        return capturedTicket;
                    };
                    const captureFn = (): boolean => {
                        if (mode === 'reject') return false;
                        if (mode === 'throwCapture') throw Error('capture');
                        const okRec = (Rmock._lmPixiSuffixRecord as (tx: unknown, o: number, p: unknown) => boolean)(mTx, 2, op);
                        if (mode === 'throwAfterRecord') throw Error('after record');
                        return okRec;
                    };
                    const paintFn = (): void => {
                        painted++;
                        if (mode === 'throwPaint') throw Error('paint');
                        if (mode === 'badMatrix') mCtx.getTransform = () => ({ ...b39cMat, e: 99 });
                        if (mode === 'sourceInvalid') Rmock._lmPixiLiveSourceValid = () => false;
                        if (mode === 'disabled') mP.liveJellyRasterProbe = false;
                        if (mode === 'foreign') Rmock._lmPixi = {};
                        if (mode === 'frame') mP.frameN = 5;
                        if (mode === 'slotFrame') Rmock._glSkinFrame = 10;
                        if (mode === 'replacement') (mP.liveSuffixJournal as Map<unknown, unknown>).set(mSlot, {});
                        if (mode === 'wrongContext') mSlot.ctx = {};
                        if (mode === 'barrierDuringPaint') (Rmock._lmPixiSuffixBarrier as (c: unknown) => void)(mCell);
                        if (mode === 'recordDuringPaint') {
                            b39cCk(!(Rmock._lmPixiSuffixRecord as (tx: unknown, o: number, p: unknown) => boolean)(mTx, 3, { kind: 'mass', state: b39cMat }));
                        }
                    };
                    try {
                        (Rmock._lmPixiRasterObserve as (...a: unknown[]) => unknown)(mCell, mCtx, mTx, captureFn, paintFn);
                    } catch (_e) {
                        errCaught = true;
                    }
                    const okCase = mode === 'success' || mode === 'recordDuringPaint' || mode === 'duplicateConfirm' ||
                        (mode === 'sourceInvalid' && kind === 'ring');
                    b39cCk(painted === 1 && replays === 0 && errCaught === (mode === 'throwPaint'));
                    b39cCk(mTx.rasterPainted === (okCase ? 2 : 1));
                    b39cCk((okCase ? !mTx.bailed : !!mTx.bailed) && (mSlot.sprite as { visible: boolean }).visible === true);
                    if (mode === 'duplicateConfirm') {
                        b39cCk(capturedTicket !== null && !(Rmock._lmPixiRasterConfirm as (t: unknown, b: boolean) => boolean)(capturedTicket, true));
                        b39cCk(mTx.bailed === true && mTx.rasterPainted === 2);
                    }
                    if (mode === 'foreign' || mode === 'frame' || mode === 'slotFrame' || mode === 'replacement') {
                        b39cCk(Boolean(mP.linkFail));
                    }
                }
            }
            check('PX-B39C: integrated raster observe/confirm matrix across 80 scenarios',
                b39cCases === 80 && b39cChecks >= 275 && b39cBad === 0,
                JSON.stringify({ b39cCases, b39cChecks, b39cBad }));

            // 2. PX-B39DE: 1088-case integrated _lmPixiSuffixFinish / _lmPixiMirrorFinish / _lmPixiMirrorRollback matrix
            let b39dCases = 0, b39dChecks = 0, b39dBad = 0;
            const b39dCk = (ok: boolean): void => { b39dChecks++; if (!ok) b39dBad++; };
            const mirrorKinds = ['jelly', 'jellySkin', 'ring', 'nick', 'mass', 'chat'] as const;
            const prevAppCert = (globalThis as unknown as { window?: { application?: unknown } }).window;
            /* (the real pool restart of render-pixi-init.js, for a restart while the finish commits) */
            const mirrorRestart = (page('', makeStorage()).dr as unknown as { _lmPxRestart: (P: unknown, c: unknown) => void })._lmPxRestart;
            /* the fixture: the mirror finish of one cell (ops ks, fault mode at commit index), its state after */
            const mirrorFixture = (ks: readonly string[], mode: string, index: number, restoreFailSameOwner = false) => {
                interface MN { parent: unknown; visible: boolean; mask: unknown; filters: unknown[] | null }
                const pool = { children: [] as MN[], _lmPxN: 3 };
                const before: MN = { parent: pool, visible: true, mask: null, filters: null };
                const after: MN = { parent: pool, visible: true, mask: null, filters: null };
                let vis = true, hiddenOnce = false, restoreAttempts = 0, rollbackWrites = 0;
                const mP: Record<string, unknown> = {
                    slots: [] as unknown[], frameN: 4,
                    liveJellyRasterProbe: prodProbes.raster, liveJellyNativeProbe: prodProbes.native,
                    liveSuffixJournal: null as unknown,
                    fx: [null, null, null, {}], canvas: { width: 640, height: 480 }, textPool: pool
                };
                const sprite = {
                    parent: pool,
                    get visible() { return vis; },
                    set visible(v: boolean) {
                        if (v === false) {
                            hiddenOnce = true;
                            if (mode === 'hideThrow') throw Error('hide');
                            if (mode === 'hideNoop') return;
                        }
                        if (v === true && hiddenOnce) {
                            restoreAttempts++;
                            if (mode === 'sameOwnerRestoreThrow') throw Error('restore');
                        }
                        if (v === true && mode === 'restoreThrow' && hiddenOnce) throw Error('restore');
                        vis = v;
                        if (v === false && (mode === 'hideMutate' || (mode === 'restoreThrow' && !restoreFailSameOwner))) {
                            mP.frameN = 5;
                        }
                        if (v === false && mode === 'restoreThrow' && restoreFailSameOwner) {
                            picOp.img.cert = false;
                        }
                        /* B39-E: admission lost while the placeholder is hidden (same frame, same slot) */
                        if (!v) {
                            if (mode === 'hideDisable' || mode === 'sameOwnerRestoreThrow') mP.liveJellyNativeProbe = false;
                            if (mode === 'hideSource') picOp.img.cert = false;
                            if (mode === 'hideBarrier') S.suffixBarrierF = 9;
                            if (mode === 'hideOps') ops.push({ kind: 'chat', state: { a: 1 }, img: { cert: true }, r: 40, width: 5 });
                            if (mode === 'hidePrefix') pool.children[0] = after;
                        }
                    }
                };
                pool.children = [before, sprite as unknown as MN, after];
                const S: Record<string, unknown> = {
                    used: true, lastF: 9, paintF: 9, ctx: {}, src: {}, sprite,
                    bodyAcquireF: 4, nativeBodyF: -1
                };
                mP.slots = [S];
                const mCell = { _lmPxSlotF: 9, _lmPxSlotK: 0, isVirus: false };
                const bodyOp = { kind: 'jelly', state: { a: 1 }, width: 0, isContour: false };
                const picOp = { kind: 'skin', img: { cert: true }, state: { a: 1 } };
                const ops = ks.map((k, ki) => k === 'jelly' ? bodyOp :
                    k === 'jellySkin' ? { kind: k, body: bodyOp, picture: picOp, state: { a: 1 } } :
                        k === 'special' ? { kind: k, specialName: 'special' + ki, state: { a: 1 }, img: { cert: true }, r: 40, width: 5 } :
                            { kind: k, state: { a: 1 }, img: { cert: true }, r: 40, width: 5 });
                const tx: Record<string, unknown> = {
                    S, cell: mCell, frame: 4, ops, rasterBacked: true,
                    rasterBodyPainted: true, rasterPainted: ops.length
                };
                mP.liveSuffixJournal = new Map([[S, tx]]);
                let calls = 0, replays = 0;
                const nodes: MN[] = [], replacement = {};
                const commit = (t: { anchor: MN; committed: MN[] }): boolean => {
                    const n = calls++;
                    if (n === index && mode === 'reject') return false;
                    const mask: MN = { parent: pool, visible: true, mask: null, filters: null };
                    let nv = true, nm: unknown = mask, nf: unknown[] | null = [{}];
                    const node = {
                        parent: pool,
                        get visible() { return nv; },
                        set visible(v: boolean) { if (!v) rollbackWrites++; if (mode === 'nodeHideThrow' && n === 0 && !v) throw Error('hide node'); nv = v; },
                        get mask() { return nm; },
                        set mask(v: unknown) { if (mode === 'maskThrow' && n === 0 && v === null) throw Error('mask'); nm = v; },
                        get filters() { return nf; },
                        set filters(v: unknown[] | null) { if (mode === 'filterThrow' && n === 0 && v === null) throw Error('filter'); nf = v; }
                    } as unknown as MN;
                    const add = ops[n]?.kind === 'jellySkin' ? [mask, node] : [node];
                    pool.children.splice(pool.children.indexOf(t.anchor) + 1, 0, ...add);
                    pool._lmPxN += add.length;
                    t.committed.push(...add);
                    nodes.push(...add);
                    t.anchor = add[add.length - 1];
                    if (n === index) {
                        if (mode === 'throw') throw Error('commit');
                        if (mode === 'linkFail') mP.linkFail = 'injected';
                        if (mode === 'disable') mP.liveJellyNativeProbe = false;
                        if (mode === 'barrier') S.suffixBarrierF = 9;
                        if (mode === 'staleFrame') mP.frameN = 5;
                        if (mode === 'replaceJournal') (mP.liveSuffixJournal as Map<unknown, unknown>).set(S, replacement);
                        if (mode === 'replaceSprite') S.sprite = { visible: true };
                        if (mode === 'mutateSource') picOp.img.cert = false;
                        if (mode === 'mutateOps') ops.push({ kind: 'chat', state: { a: 1 }, img: { cert: true }, r: 40, width: 5 });
                        if (mode === 'prefix' || mode === 'prefixReject' || mode === 'prefixThrow') pool.children[0] = after;
                        if (mode === 'prefixReject') return false;
                        if (mode === 'poolRestart') mirrorRestart(mP, pool);
                        if (mode === 'prefixThrow') throw Error('prefix throw');
                        if (mode === 'nodeHideThrow' || mode === 'maskThrow' || mode === 'filterThrow') return false;
                    }
                    return true;
                };
                const R39d = new Function('window', 'return ({' +
                    ['_lmPixiMirrorOwned', '_lmPixiMirrorReady', '_lmPixiMirrorPrefixIntact', '_lmPixiMirrorRollback',
                        '_lmPixiMirrorFinish', '_lmPixiSuffixFinish', '_lmPixiSuffixCommitOp', '_lmPixiSuffixHasBody',
                        '_lmPixiSuffixReplay'].map(name => sliceMethod(rcSf, name)).join(',\n') + '});')({ application: { _lmIsFinishedGameSkin: (img: { cert?: boolean }) => img.cert === true } }) as Record<string, (...a: unknown[]) => unknown>;
                Object.assign(R39d, {
                    _lmPixi: mP, _glSkinFrame: 9, _lmPxO: { px: 1 },
                    _lmPixiFrameEffectBudget: () => mode === 'noBudget' ? null : {},
                    _lmPixiPlanOpShadow: () => ({ valid: true, plan: null }),
                    _lmPixiLiveCircleCommit: commit,
                    _lmPixiLiveJellySkinCommit: commit,
                    _lmPixiLivePictureCommit: commit,
                    _lmPixiLiveSpecialCommit: commit,
                    _lmPixiLiveSourceValid: (op: { img?: { cert?: boolean } }) => op.img?.cert !== false,
                    _lmPixiLiveSpecialSourceValid: (op: { img?: { cert?: boolean } }) => op.img?.cert !== false,
                    _lmPixiSuffixReplay: () => { replays++; }
                });
                if (mode === 'pending') tx.rasterPainted = (tx.rasterPainted as number) - 1;
                if (mode === 'bailed') tx.bailed = true;
                if (mode === 'noProbe') mP.liveJellyNativeProbe = false;
                if (mode === 'noSource') picOp.img.cert = false;
                if (mode === 'invalidPrefix') pool._lmPxN = 99;
                if (mode === 'badOwner') S.lastF = 8;
                (R39d._lmPixiSuffixFinish as (c: unknown) => void)(mCell);
                return { S, sprite, nodes, mP, replacement, calls, replays, restoreAttempts, rollbackWrites };
            };
            const runMirrorCase = (ks: readonly string[], mode: string, index: number, restoreFailSameOwner = false): void => {
                b39dCases++;
                const { S, sprite, nodes, mP, replacement, calls, replays } = mirrorFixture(ks, mode, index, restoreFailSameOwner);
                const good = mode === 'success';
                b39dCk(replays === 0);
                b39dCk(good ? S.nativeBodyF === 4 : S.nativeBodyF !== 4);
                b39dCk(good ? !sprite.visible : (sprite.visible || Boolean(mP.linkFail)));
                b39dCk(good ? nodes.every(n => n.visible) : (nodes.every(n => !n.visible) || Boolean(mP.linkFail)));
                b39dCk(good ? calls === ks.length : calls <= ks.length);
                b39dCk(mode === 'replaceJournal'
                    ? (mP.liveSuffixJournal as Map<unknown, unknown>).get(S) === replacement
                    : !(mP.liveSuffixJournal as Map<unknown, unknown>).has(S));
                if (good) b39dCk(!mP.linkFail);
                if (['invalidPrefix', 'badOwner', 'hideThrow', 'hideNoop', 'hideMutate', 'restoreThrow', 'throw', 'linkFail',
                    'staleFrame', 'replaceJournal', 'prefix', 'replaceSprite', 'nodeHideThrow', 'maskThrow', 'filterThrow'].includes(mode)) {
                    b39dCk(Boolean(mP.linkFail));
                }
                if (['pending', 'bailed', 'noProbe', 'noBudget', 'noSource', 'invalidPrefix', 'badOwner'].includes(mode)) {
                    b39dCk(calls === 0);
                }
            };
            void prevAppCert;
            for (let bits = 0; bits < 16; bits++) {
                const ks = mirrorKinds.filter((_, idx) => idx < 2 || (bits & (1 << (idx - 2))) !== 0);
                for (const m of ['success', 'pending', 'bailed', 'noProbe', 'noBudget', 'noSource',
                    'invalidPrefix', 'badOwner', 'hideThrow', 'hideNoop', 'hideMutate', 'restoreThrow']) {
                    runMirrorCase(ks, m, -1);
                }
                for (let idx = 0; idx < ks.length; idx++) {
                    for (const m of ['reject', 'throw', 'linkFail', 'disable', 'barrier', 'staleFrame',
                        'replaceJournal', 'replaceSprite', 'mutateSource', 'mutateOps',
                        'prefix', 'nodeHideThrow', 'maskThrow', 'filterThrow']) {
                        runMirrorCase(ks, m, idx);
                    }
                }
            }
            // Also test same-owner restore setter failure (B39-D explicit open edge case)
            runMirrorCase(['jelly', 'jellySkin'], 'restoreThrow', -1, true);
            check('PX-B39DE: integrated mirror finish and rollback matrix across 1089 scenarios',
                b39dCases === 1089 && b39dChecks >= 7300 && b39dBad === 0,
                JSON.stringify({ b39dCases, b39dChecks, b39dBad }));
            /* B39-E supplemental differential (432 cases, 2672 checks): admission lost while the placeholder
             * is hidden, a same-owner restore setter that throws (really called once), the prefix corrupted
             * before a rejected or throwing commit, a stale frame (no rollback writes), a replaced journal
             * or slot sprite; every optional ring / nick / mass / chat combination */
            let b39eCases = 0, b39eChecks = 0;
            const b39eBad: string[] = [];
            const b39eCk = (ok: boolean, tag: string): void => { b39eChecks++; if (!ok) b39eBad.push(tag); };
            for (let bits = 0; bits < 16; bits++) {
                const ks = mirrorKinds.filter((_, idx) => idx < 2 || (bits & (1 << (idx - 2))) !== 0);
                const tests: [string, number][] = ['success', 'hideDisable', 'hideSource', 'hideBarrier', 'hideOps', 'hidePrefix',
                    'sameOwnerRestoreThrow'].map((m) => [m, -1]);
                for (let idx = 0; idx < ks.length; idx++) {
                    for (const m of ['prefixReject', 'prefixThrow', 'staleFrame', 'replaceJournal', 'replaceSprite']) tests.push([m, idx]);
                }
                for (const [mode, index] of tests) {
                    b39eCases++;
                    const f = mirrorFixture(ks, mode, index), good = mode === 'success', tag = bits + '/' + mode + '/' + index;
                    const journal = f.mP.liveSuffixJournal as Map<unknown, unknown>;
                    b39eCk(f.replays === 0, tag + '/replay');
                    b39eCk(good ? f.S.nativeBodyF === 4 : f.S.nativeBodyF !== 4, tag + '/flag');
                    b39eCk(good ? !f.sprite.visible : (f.sprite.visible || Boolean(f.mP.linkFail)), tag + '/raster');
                    b39eCk(good ? f.nodes.every((n) => n.visible) : (f.nodes.every((n) => !n.visible) || Boolean(f.mP.linkFail)), tag + '/nodes');
                    b39eCk(good ? !f.mP.linkFail : Boolean(f.mP.linkFail), tag + '/retirement');
                    b39eCk(mode === 'replaceJournal' ? journal.get(f.S) === f.replacement : !journal.has(f.S), tag + '/journal');
                    if (mode === 'sameOwnerRestoreThrow') b39eCk(f.restoreAttempts === 1, tag + '/restore actually invoked');
                    if (mode === 'staleFrame') b39eCk(f.rollbackWrites === 0, tag + '/no stale writes');
                }
            }
            /* B39-E.5: the pool restarted (_lmPxRestart) while the finish commits into it: no rollback
             * write into the restarted pool, the raster kept, the stage not presented (linkFail) */
            let b39rCases = 0;
            const b39rBad: string[] = [];
            for (let bits = 0; bits < 16; bits++) {
                const ks = mirrorKinds.filter((_, idx) => idx < 2 || (bits & (1 << (idx - 2))) !== 0);
                for (let idx = 0; idx < ks.length; idx++) {
                    b39rCases++;
                    const f = mirrorFixture(ks, 'poolRestart', idx), journal = f.mP.liveSuffixJournal as Map<unknown, unknown>;
                    if (!(f.mP.linkFail === 'B39E pool restarted during mirror finish' && f.rollbackWrites === 0 && f.S.nativeBodyF !== 4 &&
                        f.sprite.visible && f.replays === 0 && f.mP.mirrorPool === null && !journal.has(f.S))) b39rBad.push(bits + '/' + idx + '/' + String(f.mP.linkFail));
                }
            }
            const okRun = mirrorFixture(['jelly', 'jellySkin', 'nick'], 'success', -1);
            check('PX-B39E.5: a pool restart during the mirror finish: no stale rollback writes, raster kept, stage refused; a finished mirror leaves no pool mark',
                b39rCases === 64 && b39rBad.length === 0 && okRun.S.nativeBodyF === 4 && okRun.mP.mirrorPool === null && !okRun.mP.linkFail,
                JSON.stringify({ b39rCases, bad: b39rBad.slice(0, 5) }));
            /* B43c.7: two special pictures in one mirror; the first or the second special commit fails at
             * every insertion stage: the whole raster mirror stays visible, no committed native node left
             * shown (no first native duplicate), nothing replayed */
            const spKinds = ['jelly', 'jellySkin', 'special', 'special', 'ring', 'nick'];
            const spOk = mirrorFixture(spKinds, 'success', -1);
            const spBad: string[] = [];
            for (const idx of [2, 3]) {
                for (const mode of ['reject', 'throw', 'linkFail', 'nodeHideThrow', 'maskThrow', 'filterThrow', 'staleFrame', 'prefixReject', 'prefixThrow', 'mutateSource']) {
                    const f = mirrorFixture(spKinds, mode, idx);
                    if (!(f.replays === 0 && f.S.nativeBodyF !== 4 && f.sprite.visible === true && f.calls === idx + 1 &&
                        (f.nodes.every((n) => !n.visible) || Boolean(f.mP.linkFail)) &&
                        !(f.mP.liveSuffixJournal as Map<unknown, unknown>).has(f.S))) spBad.push(idx + '/' + mode + '/' + String(f.mP.linkFail));
                }
            }
            check('PX-B43c.7: two special pictures in a mirror; a failing first or second special commit keeps the whole raster mirror visible, no native duplicate',
                spOk.S.nativeBodyF === 4 && !spOk.sprite.visible && spOk.calls === 6 && spOk.nodes.every((n) => n.visible) && !spOk.mP.linkFail && spBad.length === 0,
                JSON.stringify({ okFlag: spOk.S.nativeBodyF, okCalls: spOk.calls, bad: spBad.slice(0, 6) }));
            check('PX-B39E: supplemental mirror differential: 432 cases, 2672 checks, 0 failures',
                b39eCases === 432 && b39eChecks === 2672 && b39eBad.length === 0,
                JSON.stringify({ b39eCases, b39eChecks, failed: b39eBad.length, examples: b39eBad.slice(0, 10) }));

            // 3. PX-B40: B40 virus fill/stroke + B40c-1 open spike path + B40c-2 shared 121-vertex static fallback path
            let b40Checks = 0, b40Bad = 0;
            const b40Ck = (ok: boolean): void => { b40Checks++; if (!ok) b40Bad++; };
            const cmVirusMethods = ['lmStaticVirusBodyPath', 'lmVirusSpikePath', 'createStrokeVirusPath'].map(n =>
                'o.' + n + ' = ' + sliceCellAssign(n) + ';'
            ).join('\n');
            const virusWindow: Record<string, unknown> = {};
            class FakePath2D {
                cmds: Array<Array<unknown>> = [];
                moveTo(x: number, y: number): void { this.cmds.push(['M', x, y]); }
                lineTo(x: number, y: number): void { this.cmds.push(['L', x, y]); }
                closePath(): void { this.cmds.push(['Z']); }
            }
            const mkVirusCell = (x: number, y: number, size: number, pi2 = Math.PI * 2): Record<string, unknown> => {
                const o: Record<string, unknown> = { x, y, size, pi2, isVirus: true, removed: false, points: [] };
                new Function('o', 'window', 'Path2D', 'defaultSettings', cmVirusMethods)(
                    o, virusWindow, FakePath2D, { virusSpikesRatio: 0.25 }
                );
                return o;
            };
            // B40c-2 280 static geometry combinations: identical Float32 lookup table coordinates & repeated endpoint
            const radii280 = [0, 1, 3, 4, 12, 15, 20, 50, 100, 180, 253, 254, 256, 1000];
            let staticGeomCount = 0;
            for (const r2 of radii280) {
                for (const vx2 of [-120.75, -0.5, 0, 100.25, 2000]) {
                    for (const vy2 of [-50.5, 0, 20.125, 1500]) {
                        staticGeomCount++;
                        const vc = mkVirusCell(vx2, vy2, r2);
                        const stream: Array<[string, number, number]> = [];
                        (vc.lmStaticVirusBodyPath as (s: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void }) => void)({
                            moveTo(x, y) { stream.push(['M', x, y]); },
                            lineTo(x, y) { stream.push(['L', x, y]); }
                        });
                        b40Ck(stream.length === 121 && stream[0][0] === 'M' && stream[120][0] === 'L' &&
                            stream[0][1] === stream[120][1] && stream[0][2] === stream[120][2] &&
                            stream.every(([, x, y]) => Number.isFinite(x) && Number.isFinite(y)));
                    }
                }
            }
            b40Ck(staticGeomCount === 280);
            // B40c-1 75 open spike generator fixtures: first !== final, repeats kept, <= 512 vertices, cache reuse & >512 cap
            let spikeGeomCount = 0;
            for (const ratio of [0, 0.12, 0.25, 0.5, 1]) {
                for (const sr of [20, 50, 100, 180, 254]) {
                    for (const [sx, sy] of [[0, 0], [-140.4, 220.6], [10.8, -12.3]]) {
                        spikeGeomCount++;
                        const scCell = { x: sx, y: sy, size: sr, pi2: Math.PI * 2 } as Record<string, unknown>;
                        new Function('o', 'window', 'Path2D', 'defaultSettings', cmVirusMethods)(
                            scCell, virusWindow, FakePath2D, { virusSpikesRatio: ratio }
                        );
                        const spPts: Array<[number, number]> = [];
                        (scCell.lmVirusSpikePath as (s: { lineTo(x: number, y: number): void }, x: number, y: number, r: number, d: number) => void)(
                            { lineTo(x, y) { spPts.push([x, y]); } }, sx, sy, sr, 8
                        );
                        b40Ck(spPts.length >= 6 && spPts.length <= 512 &&
                            (spPts[0][0] !== spPts[spPts.length - 1][0] || spPts[0][1] !== spPts[spPts.length - 1][1]) &&
                            spPts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
                    }
                }
            }
            b40Ck(spikeGeomCount === 75);
            // Cache hit recovery without rebuilding Path2D & >512 rejection keeping full Path2D
            const scHitCell = mkVirusCell(50, 60, 100);
            const spNoCap = (scHitCell.createStrokeVirusPath as (x: number, y: number, r: number, d: number, cap?: boolean) => FakePath2D)(50, 60, 98, 6, false);
            b40Ck(scHitCell._virusCachedPathPoints === undefined && spNoCap.cmds.length > 4);
            const spHitCap = (scHitCell.createStrokeVirusPath as (x: number, y: number, r: number, d: number, cap?: boolean) => FakePath2D)(50, 60, 98, 6, true);
            b40Ck(spHitCap === spNoCap && scHitCell._virusCachedPathPoints instanceof Float64Array);
            const giantCell = { x: 0, y: 0, size: 1200, pi2: Math.PI * 2 } as Record<string, unknown>;
            new Function('o', 'window', 'Path2D', 'defaultSettings', cmVirusMethods)(
                giantCell, virusWindow, FakePath2D, { virusSpikesRatio: 0.5 }
            );
            const giantPath = (giantCell.createStrokeVirusPath as (x: number, y: number, r: number, d: number, cap?: boolean) => FakePath2D)(0, 0, 1200, 6, true);
            b40Ck(giantPath.cmds.length > 512 && giantCell._virusCachedPathPoints === undefined);

            // Runtime B40 / B40c-1 / B40c-2 journal, incomplete pair barrier, open/closed Path2D replay, _lmPixiVirusSlotSafe, _lmPixiSlotBounds
            const prevPath2D = ctxAny.Path2D;
            ctxAny.Path2D = FakePath2D;
            const hadDsB40 = Boolean(ctx.defaultSettings);
            if (!ctx.defaultSettings) ctx.defaultSettings = ds;
            const prevTextReadyB40 = D._lmPixiTextReady;
            D._lmPixiTextReady = () => true;
            const prevDsVirusRatio = ds.virusSpikesRatio;
            const prevDsVirGlow = ds.virusGlowSize;
            const prevDsVirStroke = ds.virusStrokeSize;
            const prevDsShOx = ds.cellShadowOffsetX;
            const prevDsShOy = ds.cellShadowOffsetY;
            try {
                ds.virusSpikesRatio = 0.25;
                ds.virusGlowSize = 15;
                ds.virusStrokeSize = 6;
                ds.cellShadowOffsetX = 4;
                ds.cellShadowOffsetY = -5;
                ctx.defaultmapsettings.jellyPhisycs = false;
                ctx.defaultmapsettings.virusSpikes = true;
                ctx.defaultmapsettings.showCellShadows = true;
                ctx.defaultmapsettings.virusGlow = true;
                P.linkFail = '';
                P.frameN = 30;
                D._glSkinFrame = 30;
                P.canvas = { width: 800, height: 600 } as ElNode;
                D.canvasWidth = 800; D.canvasHeight = 600;
                D._lmPxOrd = true;
                const virSlotCell = { id: 301, x: 50, y: 60, size: 80, pi2: Math.PI * 2, isVirus: true, removed: false, targetNick: '', points: [], _lmPxSlotF: 30, _lmPxSlotK: 0, _lmGlowFg: 30 } as Record<string, unknown>;
                b40Ck((D._lmPixiVirusSlotSafe as (c: unknown) => boolean)(virSlotCell) === false); // static spikes vetoed until GPU parity
                ctx.defaultmapsettings.virusSpikes = false;
                b40Ck((D._lmPixiVirusSlotSafe as (c: unknown) => boolean)(virSlotCell) === true);
                /* #74 C5 (B44): the 'The Dying Light' nick, replay and Expanding Land are no exclusion */
                virSlotCell.targetNick = 'The Dying Light';
                b40Ck((D._lmPixiVirusSlotSafe as (c: unknown) => boolean)(virSlotCell) === true);
                virSlotCell.targetNick = '';
                const lmB40 = ctx.window.legendmod as Record<string, unknown>;
                const prevRpB40 = lmB40._isReplay, prevElB40 = lmB40.isLegendWorld;
                lmB40._isReplay = true;
                b40Ck((D._lmPixiVirusSlotSafe as (c: unknown) => boolean)(virSlotCell) === true);
                lmB40._isReplay = prevRpB40; lmB40.isLegendWorld = true;
                b40Ck((D._lmPixiVirusSlotSafe as (c: unknown) => boolean)(virSlotCell) === true);
                lmB40.isLegendWorld = prevElB40;

                // _lmPixiSlotBounds covers shifted virus glow + stroke miter reach when _lmGlowFg === f
                const bOut = new Float64Array(4);
                const prevOrd = D._lmPxO;
                const prevShSeen = D._lmShadowSeen;
                const prevLblExt = D._lmLabelExt2D;
                D._lmPxO = { t: { a: 1, b: 0, c: 0, d: 1, e: 400, f: 300 }, sh: false };
                D._lmShadowSeen = () => true;
                D._lmLabelExt2D = () => { D._lmExtW = 40; D._lmExtH = 40; };
                b40Ck(Boolean((D._lmPixiSlotBounds as (c: unknown, p: unknown, o: unknown, out: Float64Array) => boolean)(virSlotCell, P, D._lmPxO, bOut)));
                b40Ck(bOut[0] < 400 && bOut[2] > 500 && bOut[3] - bOut[1] > 200);
                D._lmPxO = prevOrd;
                D._lmShadowSeen = prevShSeen;
                D._lmLabelExt2D = prevLblExt;

                // _lmPixiSuffixVirus + _lmPixiSuffixVirusSpike + incomplete pair gate + _lmPixiSuffixStaticVirus
                const vCtx = mkMock2d() as unknown as ElCtxMock & { fillStyle?: string; strokeStyle?: string; lineWidth?: number; lineCap?: string; lineJoin?: string; miterLimit?: number; shadowBlur?: number; shadowColor?: string; shadowOffsetX?: number; shadowOffsetY?: number; getLineDash(): number[] };
                vCtx.fillStyle = '#33ff33';
                vCtx.strokeStyle = '#2ca52c';
                vCtx.lineWidth = 6;
                vCtx.lineCap = 'butt';
                vCtx.lineJoin = 'miter';
                vCtx.miterLimit = 10;
                const vSlot: Record<string, unknown> = { ctx: vCtx, sprite: anchor, src: slotSrc, used: true, lastF: 30, paintF: 30, bodyAcquireF: 30, nativeBodyF: 0 };
                P.slots = [vSlot as unknown as PixiSlotMock];
                (P as unknown as { liveSuffixJournal?: Map<unknown, { ops: unknown[] }> }).liveSuffixJournal = new Map();
                const scV = Object.assign(mkVirusCell(50, 60, 80), { _lmPxSlotF: 30, _lmPxSlotK: 0, targetNick: '', points: [] });
                b40Ck((D._lmPixiSuffixVirus as (...a: unknown[]) => boolean)(scV, vCtx, 'fill', 50, 60, 80, false, true) === true);
                const vTx = (P as unknown as { liveSuffixJournal: Map<unknown, { ops: unknown[]; bailed: boolean }> }).liveSuffixJournal.get(vSlot)!;
                b40Ck((D._lmPixiSuffixHasBody as (tx: unknown) => boolean)(vTx) === true);
                // Finish without stroke MUST bail and replay once rather than hiding slot
                let vReplays = 0;
                D._lmPixiSuffixReplay = () => { vReplays++; };
                D._lmPixiSuffixFinish(scV);
                b40Ck(vReplays === 1 && vTx.bailed === true && vSlot.nativeBodyF === 0);
                D._lmPixiSuffixReplay = origSuffixReplay;

                // Static fallback 121-vertex capture + open spike stroke pairing
                P.frameN = 31; D._glSkinFrame = 31;
                scV._lmPxSlotF = 31; vSlot.lastF = vSlot.paintF = vSlot.bodyAcquireF = 31;
                ctx.defaultmapsettings.jellyPhisycs = true;
                ctx.defaultmapsettings.virusSpikes = true;
                (P as unknown as { liveSuffixJournal?: Map<unknown, unknown> }).liveSuffixJournal = new Map();
                const capPts = new Float64Array(242);
                const capPath = new FakePath2D();
                let capIdx = 0;
                (scV.lmStaticVirusBodyPath as (s: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void }) => void)({
                    moveTo(x, y) { capPts[capIdx * 2] = x; capPts[capIdx * 2 + 1] = y; capIdx++; capPath.moveTo(x, y); },
                    lineTo(x, y) { capPts[capIdx * 2] = x; capPts[capIdx * 2 + 1] = y; capIdx++; capPath.lineTo(x, y); }
                });
                capPath.closePath();
                const staticCap = { points: capPts, count: 121, path: capPath, x: 50, y: 60, size: 80 };
                b40Ck((D._lmPixiStaticVirusBounds as (c: unknown, cap: unknown) => { minEdgeDist: number; maxR: number } | null)(scV, staticCap) !== null);
                b40Ck((D._lmPixiSuffixStaticVirus as (...a: unknown[]) => boolean)(scV, vCtx, 'fill', staticCap) === true);
                const spkPath = (scV.createStrokeVirusPath as (x: number, y: number, r: number, d: number, cap?: boolean) => FakePath2D)(50, 60, 78, 6, true);
                b40Ck((D._lmPixiSuffixVirusSpike as (...a: unknown[]) => boolean)(scV, vCtx, spkPath, 78, 6) === true);
                const pairTx = (P as unknown as { liveSuffixJournal: Map<unknown, { ops: Array<{ closed?: boolean; sourcePath?: unknown; staticVirusBody?: boolean }> }> }).liveSuffixJournal.get(vSlot)!;
                b40Ck(pairTx.ops.length === 2 && pairTx.ops[0].staticVirusBody === true && pairTx.ops[0].closed === true && pairTx.ops[1].closed === false && pairTx.ops[1].sourcePath === spkPath);
            } finally {
                if (prevPath2D !== undefined) ctxAny.Path2D = prevPath2D;
                else delete ctxAny.Path2D;
                ds.virusSpikesRatio = prevDsVirusRatio;
                ds.virusGlowSize = prevDsVirGlow;
                ds.virusStrokeSize = prevDsVirStroke;
                ds.cellShadowOffsetX = prevDsShOx;
                ds.cellShadowOffsetY = prevDsShOy;
                ctx.defaultmapsettings.jellyPhisycs = origJelly;
                D._lmPxOrd = false;
                D._lmPixiSuffixReplay = origSuffixReplay;
                D._lmPixiTextReady = prevTextReadyB40;
                if (!hadDsB40) delete ctx.defaultSettings;
                P.linkFail = '';
            }
            check('PX-B40: B40 virus fill/stroke, B40c-1 75 open-spike paths, B40c-2 280 static-fallback paths, and pair gating',
                b40Checks >= 370 && b40Bad === 0, JSON.stringify({ b40Checks, b40Bad }));

            // 4. PX-B41 / B42.6: clipped picture commit, operationActiveN safe rollback, and render-pixi-init pre-present invalidation
            let b41Checks = 0, b41Bad = 0;
            const b41Ck = (ok: boolean): void => { b41Checks++; if (!ok) b41Bad++; };
            {
                const abortFn = D._lmPixiLiveMaskReserveAbort as (t: unknown, nodes: unknown[], sb: number, gb: number, opN: number) => void;
                const abPool = { children: [] as unknown[], _lmPxN: 4, removeChild() {}, addChildAt() {} };
                const activePrior = { parent: abPool, visible: true, mask: null, filters: null };
                let abMask: unknown = {}, abFilters: unknown[] | null = [{}];
                const candidateSp = {
                    parent: null, visible: true,
                    get mask() { return abMask; }, set mask(v: unknown) { abMask = v; },
                    get filters() { return abFilters; }, set filters(v: unknown[] | null) { abFilters = v; }
                };
                const abLayer = { spriteN: 5, virusGraphicN: 2, sprites: [] as unknown[], virusGraphics: [] as unknown[] };
                const abP: Record<string, unknown> = { linkFail: '' };
                const abT = { P: abP, pool: abPool, layer: abLayer, anchor: activePrior, beforeN: 3, committed: [activePrior] };
                // Active prefix already grew by 1 prior op (active === 4 === operationActiveN, != t.beforeN 3): must rewind safely!
                abortFn.call(D, abT, [candidateSp], 4, 1, 4);
                b41Ck(!abP.linkFail && abLayer.spriteN === 4 && abLayer.virusGraphicN === 1 && !candidateSp.visible && abMask === null && abFilters === null);
                // Mismatched operationActiveN or committed node must fail closed via P.linkFail without rewinding!
                abLayer.spriteN = 5; abLayer.virusGraphicN = 2;
                abortFn.call(D, abT, [activePrior], 4, 1, 4);
                b41Ck(Boolean(abP.linkFail) && abLayer.spriteN === 5 && abLayer.virusGraphicN === 2);

                // Verify render-pixi-init.js _lmPixiPresent validates both clipped and special entries via liveClipChecks
                const presentMatch = piSrcAll.includes("chk.kind === 'special'") &&
                    piSrcAll.includes('_lmPixiLiveSpecialSourceValid') &&
                    piSrcAll.includes('_lmPixiLiveClipSourceValid');
                b41Ck(presentMatch);
            }
            check('PX-B41: operationActiveN reserve rollback and pre-present clip/special validation',
                b41Checks === 3 && b41Bad === 0, JSON.stringify({ b41Checks, b41Bad }));

            // 5. PX-B43: shipped PNG binary & SHA1 certificate audit, theme-presets WeakMap owner, Hero1/BabyBoss1 32MiB residency, and real dispatcher order
            let b43Checks = 0, b43Bad = 0;
            const b43Ck = (ok: boolean): void => { b43Checks++; if (!ok) b43Bad++; };
            const pngCertSpec: ReadonlyArray<readonly [string, number, number, string]> = [
                ['Hat3', 640, 640, 'b94b42c3dea7d309db0c35efb9621ec005966a2c'],
                ['Crown', 512, 512, 'f3e5db647f032dbbca3d9aa4c86ecfd1aca1f9d6'],
                ['Gladiator', 969, 914, 'aa3ef9beb1c64c20f85d66a1e04716327fc44c3b'],
                ['BabyBoss', 621, 733, '93a9b398ef768312613df315387749941601c5b9'],
                ['Hero1', 944, 1080, 'a10937f2f6eb88578ee70cc1d251339a9be52006'],
                ['BabyBoss1', 1262, 1812, '299d0916b7559f96976eb17d9ab9a68fb3e4f8a5'],
                ['PanicAtDisco', 835, 442, '5da3448dcb08d2218060ca49bc5d164c6d7d1ba6']
            ];
            for (const [sfx, ew, eh, esha] of pngCertSpec) {
                const rawPng = fs.readFileSync(path.join(root, 'LMexpress/assets/icons/iconSpecialSkinEffects' + sfx + '.png'));
                const blobSha = crypto.createHash('sha1').update('blob ' + rawPng.length + '\0').update(rawPng).digest('hex');
                const pw = rawPng.readUInt32BE(16), ph = rawPng.readUInt32BE(20);
                const noApng = !rawPng.includes(Buffer.from('acTL')) && !rawPng.includes(Buffer.from('fcTL')) && !rawPng.includes(Buffer.from('fdAT'));
                b43Ck(blobSha === esha && pw === ew && ph === eh && noApng && tpSrcAll.includes(esha));
            }
            // Extract real theme-presets loadIconSpecialSkins + lmSpecialStaticReady
            const tpStart = tpSrcAll.indexOf('/* the icon name: window[val] and assets/icons/<val>.png; producer-owned certificate');
            const tpEnd = tpSrcAll.indexOf('})();', tpStart);
            b43Ck(tpStart >= 0 && tpEnd > tpStart);
            const spWin: Record<string, unknown> = {};
            class FakeSpImg {
                crossOrigin = '';
                src = '';
                currentSrc = '';
                complete = true;
                readyState = undefined;
                naturalWidth = 0;
                naturalHeight = 0;
                width = 0;
                height = 0;
            }
            const spLoaderBox = new Function('window', 'Image', 'HTMLImageElement',
                tpSrcAll.slice(tpStart, tpEnd + 5) + ' return { loadIconSpecialSkins, lmSpecialStaticReady };')(
                    spWin, FakeSpImg, FakeSpImg
                ) as { loadIconSpecialSkins: (n: string) => void; lmSpecialStaticReady: (n: string, i: unknown) => boolean };
            spLoaderBox.loadIconSpecialSkins('iconSpecialSkinEffectsHero1');
            const heroImg = spWin.iconSpecialSkinEffectsHero1 as FakeSpImg;
            heroImg.currentSrc = heroImg.src;
            heroImg.naturalWidth = heroImg.width = 944;
            heroImg.naturalHeight = heroImg.height = 1080;
            b43Ck(spLoaderBox.lmSpecialStaticReady('iconSpecialSkinEffectsHero1', heroImg) === true);
            const forgedImg = Object.assign(new FakeSpImg(), {
                crossOrigin: 'anonymous', src: heroImg.src, currentSrc: heroImg.src,
                complete: true, naturalWidth: 944, naturalHeight: 1080
            });
            b43Ck(spLoaderBox.lmSpecialStaticReady('iconSpecialSkinEffectsHero1', forgedImg) === false);

            // Real render-2d-pixi-removed.js _lmPixiLargeSpecialBytes / _lmPixiLargeSpecialReserve / _lmPixiRemovedReserve accounting
            const wsOwner = new Function('lmSpecialStaticReady', 'return ({' +
                ['_lmPixiLargeSpecialBytes', '_lmPixiLargeSpecialReserve', '_lmPixiRemovedReserve'].map(name =>
                    sliceMethod(wsSf, name)
                ).join(',\n') + '});')(spLoaderBox.lmSpecialStaticReady) as Record<string, (...a: unknown[]) => unknown>;
            const wsP: Record<string, unknown> = {
                lost: false, specialMaxTextureSize: 2048,
                bigTex: new Map(), removedTex: new Map(), removedTexBytes: 0
            };
            wsOwner._lmPixi = wsP as unknown as (...a: unknown[]) => unknown;
            wsOwner._lmMkClean = () => true;
            spLoaderBox.loadIconSpecialSkins('iconSpecialSkinEffectsBabyBoss1');
            const boss1Img = spWin.iconSpecialSkinEffectsBabyBoss1 as FakeSpImg;
            boss1Img.currentSrc = boss1Img.src;
            boss1Img.naturalWidth = boss1Img.width = 1262;
            boss1Img.naturalHeight = boss1Img.height = 1812;
            const bLy: Record<string, unknown> = { sprites: [], tiles: [], spriteN: 0, tileN: 0 };
            let fxMode: 'ok' | 'texFail' | 'sprFail' = 'ok';
            const fakeSp = { visible: true, destroyed: false };
            wsOwner._lmPixiFxSprite = ((_ly: unknown, src: FakeSpImg) => {
                if (fxMode === 'texFail') return null;
                const B = wsP.bigTex as Map<unknown, unknown>;
                if (!B.has(src)) B.set(src, { tex: { destroyed: false }, src: { destroyed: false }, w: src.naturalWidth, h: src.naturalHeight, u: src.src, tile: false, v: 0 });
                if (fxMode === 'sprFail') return null;
                bLy.spriteN = (bLy.spriteN as number) + 1;
                return fakeSp;
            }) as (...a: unknown[]) => unknown;
            b43Ck((wsOwner._lmPixiLargeSpecialBytes as (n: string, i: unknown) => number)('iconSpecialSkinEffectsHero1', heroImg) === 4078080);
            b43Ck((wsOwner._lmPixiLargeSpecialBytes as (n: string, i: unknown) => number)('iconSpecialSkinEffectsBabyBoss1', boss1Img) === 9146976);
            b43Ck((wsOwner._lmPixiRemovedReserve as (...a: unknown[]) => unknown)(bLy, heroImg, undefined, 'iconSpecialSkinEffectsHero1') === fakeSp);
            b43Ck(wsP.removedTexBytes === 4078080);
            fxMode = 'sprFail';
            b43Ck((wsOwner._lmPixiRemovedReserve as (...a: unknown[]) => unknown)(bLy, boss1Img, undefined, 'iconSpecialSkinEffectsBabyBoss1') === null);
            b43Ck(wsP.removedTexBytes === 4078080 + 9146976 && bLy.spriteN === 1);
            wsP.specialMaxTextureSize = 1024;
            b43Ck((wsOwner._lmPixiRemovedReserve as (...a: unknown[]) => unknown)(bLy, boss1Img, undefined, 'iconSpecialSkinEffectsBabyBoss1') === null);
            // Non-certified image of same dimensions stays blocked by 4 MiB guard
            b43Ck((wsOwner._lmPixiRemovedReserve as (...a: unknown[]) => unknown)(bLy, forgedImg) === null);

            // B43b.5: large-reserve probe matrix on the real _lmPixiLargeSpecialBytes / _lmPixiLargeSpecialReserve /
            // _lmPixiRemovedReserve / _lmPixiBigTexSweep with a fake _lmPixiFxSprite (the cache publication of the source)
            const b43bBad: string[] = [];
            const b43bCk = (ok: boolean, tag: string): void => { if (!ok) b43bBad.push(tag); };
            const HERO = 'iconSpecialSkinEffectsHero1', BOSS = 'iconSpecialSkinEffectsBabyBoss1', HB = 4078080, BB = 9146976, MIB32 = 32 * 1024 * 1024;
            type ProbeEntry = { tex: { destroyed: boolean; destroy(all?: boolean): void }; src: { destroyed: boolean; destroy(): void }; w: number; h: number; u: string; tile: boolean; v: number; at: number; vc?: number };
            const probeEntry = (img: FakeSpImg, at = 0): ProbeEntry => {
                const src = { destroyed: false, destroy() { this.destroyed = true; } };
                return { tex: { destroyed: false, destroy(all?: boolean) { this.destroyed = true; if (all) src.destroy(); } }, src, w: img.naturalWidth, h: img.naturalHeight, u: img.currentSrc || img.src, tile: false, v: 0, at };
            };
            const largeProbe = (cap: unknown) => {
                const o = new Function('lmSpecialStaticReady', 'return ({' +
                    ['_lmPixiLargeSpecialBytes', '_lmPixiLargeSpecialReserve', '_lmPixiRemovedReserve', '_lmPixiBigTexSweep'].map(name =>
                        sliceMethod(wsSf, name)).join(',\n') + '});')(spLoaderBox.lmSpecialStaticReady) as Record<string, unknown>;
                const P = { lost: false, specialMaxTextureSize: cap, bigTex: new Map<unknown, ProbeEntry>(), removedTex: new Map<unknown, number>(), removedTexBytes: 0, bigTexAt: 0 };
                const Ly = { sprites: [], tiles: [], spriteN: 0, tileN: 0 };
                const st = { mode: 'ok' as 'ok' | 'texFail' | 'sprFail', calls: 0, allocs: 0 };
                Object.assign(o, { _lmPixi: P, _lmMkClean: () => true, _glSkinFrame: 0 });
                o._lmPixiFxSprite = (_ly: unknown, src: FakeSpImg, tile?: boolean, ver?: unknown) => {
                    st.calls++;
                    if (tile || ver !== undefined) throw Error('wrong large-special route');
                    if (st.mode === 'texFail') return null;
                    if (!P.bigTex.has(src)) { st.allocs++; P.bigTex.set(src, probeEntry(src, o._glSkinFrame as number)); }
                    if (st.mode === 'sprFail') return null;
                    Ly.spriteN++;
                    return { visible: true };
                };
                const reserve = (img: unknown, name?: string) => (o._lmPixiRemovedReserve as (...a: unknown[]) => unknown)(Ly, img, undefined, name);
                const sweep = (f: number) => { o._glSkinFrame = f; (o._lmPixiBigTexSweep as (p: unknown) => void)(P); };
                return { o, P, Ly, st, reserve, sweep };
            };
            {
                const a = largeProbe(2048);
                b43bCk(a.reserve(heroImg, HERO) !== null && a.P.removedTexBytes === HB && a.P.removedTex.get(heroImg) === HB && a.st.allocs === 1, 'hero 2048');
                b43bCk(a.reserve(boss1Img, BOSS) !== null && a.P.removedTexBytes === HB + BB && a.P.removedTex.get(boss1Img) === BB && a.st.allocs === 2, 'both: 13,225,056 bytes, two textures');
                const b = largeProbe(2048);
                b43bCk(b.reserve(boss1Img, BOSS) !== null && b.P.removedTexBytes === BB, 'boss 2048');
                for (const cap of [1024, 0, undefined, NaN]) {
                    const c = largeProbe(cap);
                    b43bCk(c.reserve(boss1Img, BOSS) === null && c.reserve(heroImg, HERO) === null && c.st.calls === 0 && c.P.removedTexBytes === 0 && !c.P.bigTex.size, 'capability ' + String(cap));
                }
                const d = largeProbe(2048);
                let got = 0;
                for (let k = 0; k < 50; k++) if (d.reserve(heroImg, HERO)) got++;
                b43bCk(got === 50 && d.Ly.spriteN === 50 && d.st.allocs === 1 && d.P.bigTex.size === 1 && d.P.removedTexBytes === HB && d.P.removedTex.size === 1, '50 draws: one texture, one charge');
                const e = largeProbe(2048);
                e.st.mode = 'texFail';
                b43bCk(e.reserve(heroImg, HERO) === null && e.P.removedTexBytes === 0 && !e.P.removedTex.size, 'texture failure: no charge');
                e.st.mode = 'sprFail';
                b43bCk(e.reserve(heroImg, HERO) === null && e.P.removedTexBytes === HB && e.Ly.spriteN === 0, 'sprite failure after cache commit: charged once');
                e.st.mode = 'ok';
                b43bCk(e.reserve(heroImg, HERO) !== null && e.P.removedTexBytes === HB && e.st.allocs === 1, 'prior charged exact entry: charge kept');
                const g = largeProbe(2048);
                g.P.bigTex.set(heroImg, probeEntry(heroImg));
                b43bCk(g.reserve(heroImg, HERO) !== null && g.P.removedTexBytes === 0 && !g.P.removedTex.size && g.st.allocs === 0, 'exact FX-owned entry: shared, no charge');
                const conflicts: Array<[string, (x: ProbeEntry) => void]> = [['tile', (x) => { x.tile = true; }], ['url', (x) => { x.u = 'other.png'; }],
                    ['width', (x) => { x.w = 943; }], ['version', (x) => { x.v = 1; }], ['video', (x) => { x.vc = 3; }]];
                for (const [tag, mut] of conflicts) {
                    const h = largeProbe(2048), old = probeEntry(heroImg);
                    mut(old);
                    const snap = JSON.stringify(old);
                    h.P.bigTex.set(heroImg, old);
                    b43bCk(h.reserve(heroImg, HERO) === null && h.st.calls === 0 && h.P.bigTex.get(heroImg) === old && JSON.stringify(old) === snap &&
                        !old.tex.destroyed && h.P.removedTexBytes === 0, 'conflict ' + tag);
                }
                b43bCk(largeProbe(2048).reserve(forgedImg, HERO) === null && largeProbe(2048).reserve(boss1Img, HERO) === null, 'not certified or wrong name: refused');
                const edge = (head: number) => {
                    const x = largeProbe(2048), other = {};
                    x.P.removedTex.set(other, MIB32 - HB + 1 - head);
                    x.P.removedTexBytes = MIB32 - HB + 1 - head;
                    return { ok: x.reserve(heroImg, HERO) !== null, x };
                };
                const at = edge(1), over = edge(0);
                b43bCk(at.ok && at.x.P.removedTexBytes === MIB32 && !over.ok && over.x.st.calls === 0 && over.x.P.removedTexBytes === MIB32 - HB + 1, '32 MiB exact boundary');
                const full = largeProbe(2048);
                for (let k = 0; k < 64; k++) full.P.removedTex.set({ k }, 1);
                full.P.removedTexBytes = 64;
                const reuse = largeProbe(2048);
                for (let k = 0; k < 63; k++) reuse.P.removedTex.set({ k }, 1);
                reuse.P.removedTex.set(heroImg, HB);
                reuse.P.removedTexBytes = 63 + HB;
                reuse.P.bigTex.set(heroImg, probeEntry(heroImg));
                b43bCk(full.reserve(heroImg, HERO) === null && full.st.calls === 0 && reuse.reserve(heroImg, HERO) !== null && reuse.P.removedTexBytes === 63 + HB && reuse.st.allocs === 0,
                    '64-entry boundary: no new entry, an exact charged entry still reused');
                const sw = largeProbe(2048);
                sw.reserve(heroImg, HERO);
                sw.reserve(boss1Img, BOSS);
                const heroEntry = sw.P.bigTex.get(heroImg)!;
                sw.P.bigTex.get(boss1Img)!.at = 150;
                sw.sweep(200);
                const once = sw.P.removedTexBytes;
                sw.sweep(230);
                b43bCk(once === BB && sw.P.removedTexBytes === BB && !sw.P.removedTex.has(heroImg) && heroEntry.tex.destroyed && sw.P.bigTex.has(boss1Img), 'sweep removes the charge once');
            }
            {
                const pt = page('?renderer=pixi', makeStorage()), Dt = pt.dr as unknown as DrawRenderMock & Record<string, unknown>;
                Dt.canvas = pt.main;
                const ct = pt.parent.appendChild(el('canvas'));
                (['initWebGL', 'initGridWebGL', 'initOverlayCanvas', 'resizeCanvas'] as const).forEach((k) => { Dt[k] = () => { }; });
                const Pt = { state: 'ready', canvas: ct, parts: [], renderer: { render() { }, resize() { }, destroy() { } }, specialMaxTextureSize: 2048,
                    removedTex: new Map([[heroImg, HB]]), removedTexBytes: HB } as unknown as PixiStateMock;
                Dt._lmPixi = Pt;
                (Dt._lmPixiDrop as () => void)();
                b43bCk(Pt.removedTex === null && Pt.removedTexBytes === 0 && Pt.specialMaxTextureSize === 0, 'teardown clears the map, the total and the capability');
                const pr = page('?renderer=pixi', makeStorage()), Dq = pr.dr as unknown as DrawRenderMock & Record<string, unknown>;
                const cq = el('canvas');
                let cap: unknown = 2048, queries = 0, glLost = false;
                const gq = { MAX_TEXTURE_SIZE: 3379, isContextLost: () => glLost, getParameter(k: number) { queries++; if (cap === 'throw') throw Error('param'); return k === 3379 ? cap : 0; } };
                const Pq = { state: 'ready', canvas: cq, parts: [], lost: true, gl: gq, specialMaxTextureSize: 2048 } as unknown as PixiStateMock;
                Dq._lmPixi = Pq;
                (Dq._lmPixiLossWatch as (p: unknown) => void)(Pq);
                cap = 4096;
                fire(cq, 'webglcontextrestored');
                const restored = Pq.specialMaxTextureSize === 4096 && queries === 1 && Pq.lost === false;
                const refresh = Dq._lmPixiRefreshSpecialMaxTextureSize as (p: unknown) => void;
                glLost = true; refresh(Pq);
                const lostZero = Pq.specialMaxTextureSize === 0 && queries === 1;
                glLost = false; cap = 'throw'; refresh(Pq);
                const throwZero = Pq.specialMaxTextureSize === 0;
                cap = 16384.5; refresh(Pq);
                b43bCk(restored && lostZero && throwZero && Pq.specialMaxTextureSize === 0, 'context restore queries the capability again; lost, throwing or invalid: 0');
            }
            check('PX-B43b.5: large special reserve probes (capability, sharing, failures, conflicts, 32 MiB / 64-entry boundaries, sweep, teardown, restore)',
                b43bBad.length === 0, b43bBad.join(' | '));

            // Real cell-model.js drawSpecialSkin multi-effect extraction (B43c 4-group priority, alpha restore, PanicAtDisco dancer once, WhiteArrow startup)
            const spDispStart = cmSrcAll.indexOf('this.drawSpecialSkin = function');
            const spDispEnd = cmSrcAll.indexOf('this.drawCircle =', spDispStart);
            b43Ck(spDispStart >= 0 && spDispEnd > spDispStart);
            const spDispFn = new Function('SpecialEffectPlayers', 'window', 'drawRender', 'cimg2', 'cimg5', 'Date',
                cmSrcAll.slice(spDispStart, spDispEnd) + 'return this.drawSpecialSkin;');
            const dispRecords: Array<Array<unknown>> = [];
            const dispStyle = {
                globalAlpha: 0.6, filter: 'none', stack: [] as Array<[number, string]>,
                save() { this.stack.push([this.globalAlpha, this.filter]); },
                restore() { const s0 = this.stack.pop()!; this.globalAlpha = s0[0]; this.filter = s0[1]; },
                drawImage(_img: unknown, x: number, y: number, w: number, h: number) { dispRecords.push(['direct', x, y, w, h]); }
            };
            const cimgMock = { complete: true, naturalWidth: 100 };
            const dispCell: Record<string, unknown> = {
                x: 100, y: 200, mass: 3000, targetNick: 'X',
                drawImageSpecialSkin(name: string, x: number, y: number, w: number, h: number, s: { globalAlpha: number; filter: string }) {
                    dispRecords.push([name, x, y, w, h, s.globalAlpha, s.filter]);
                },
                lmDrawSpecialArrow(name: string) { dispRecords.push([name]); },
                drawSpecialSkinDancer() { dispRecords.push(['dancer']); }
            };
            spDispFn.call(dispCell, { X: 'Hat;Hero1' }, { testAnimatCells: true }, { _frameSeconds: 15, _frameHours: 10 }, cimgMock, cimgMock, { now: () => 1000 })
                .call(dispCell, dispStyle, 100);
            b43Ck(dispRecords.length === 2 && dispRecords[0][0] === 'iconSpecialSkinEffectsHat3' && dispRecords[1][0] === 'iconSpecialSkinEffectsHero1' &&
                Math.abs((dispRecords[0][5] as number) - 0.6) < 1e-6 && Math.abs((dispRecords[1][5] as number) - 0.3) < 1e-6 &&
                Math.abs(dispStyle.globalAlpha - 0.6) < 1e-6 && dispStyle.filter === 'none');
            // B43a.6 / B43c.7: the real dispatcher of the generated cell-model.js: the 14 multi-effect cases of B43c,
            // the BabyBoss mass threshold, Hero1 alpha and Gladiator hue over the minute, WhiteArrow startup, preview
            const b43cBad: string[] = [];
            const b43cCk = (ok: boolean, tag: string): void => { if (!ok) b43cBad.push(tag); };
            type SpStyle = { globalAlpha: number; filter: string; stack: Array<[number, string]>; save(): void; restore(): void; drawImage(i: unknown, x: number, y: number, w: number, h: number): void };
            const spRun = (raw: unknown, o: { mass?: number; sec?: number; hour?: number; win?: Record<string, unknown>; now?: () => number; effects?: unknown; preview?: (...a: unknown[]) => void; realImage?: boolean; loads?: string[]; nick?: string } = {}) => {
                const recs: unknown[][] = [];
                const style: SpStyle = {
                    globalAlpha: 0.6, filter: 'none', stack: [],
                    save() { this.stack.push([this.globalAlpha, this.filter]); },
                    restore() { const s0 = this.stack.pop()!; this.globalAlpha = s0[0]; this.filter = s0[1]; },
                    drawImage(_i: unknown, x: number, y: number, w: number, h: number) { recs.push(['direct', x, y, w, h]); }
                };
                let barriers = 0;
                const win = o.win || { testAnimatCells: true };
                const dr = { _frameSeconds: o.sec === undefined ? 15 : o.sec, _frameHours: o.hour === undefined ? 10 : o.hour, _lmPixiSuffixBarrier() { barriers++; } };
                const cell: Record<string, unknown> = {
                    x: 100, y: 200, mass: o.mass === undefined ? 3000 : o.mass, targetNick: o.nick || 'X',
                    drawImageSpecialSkin(name: string, x: number, y: number, w: number, h: number, s: SpStyle) { recs.push([name.replace('iconSpecialSkinEffects', ''), x, y, w, h, s.globalAlpha, s.filter]); },
                    lmDrawSpecialArrow(name: string, _i: unknown, x: number, y: number, w: number, h: number) { recs.push([name, x, y, w, h]); },
                    drawSpecialSkinDancer() { recs.push(['dancer']); }
                };
                if (o.realImage) {
                    const diS = cmSrcAll.indexOf('this.drawImageSpecialSkin = function'), diE = cmSrcAll.indexOf('/** Existing commander pictures', diS);
                    cell.drawImageSpecialSkin = new Function('window', 'loadIconSpecialSkins', 'drawRender', 'CanvasRenderingContext2D', cmSrcAll.slice(diS, diE) + 'return this.drawImageSpecialSkin;')
                        .call(cell, win, (n: string) => { (o.loads || []).push(n); }, dr, undefined);
                }
                const effects = o.effects !== undefined ? o.effects : { X: raw };
                spDispFn.call(cell, effects, win, dr, { complete: true, naturalWidth: 100, id: 'cimg2' }, { complete: true, naturalWidth: 100, id: 'cimg5' }, { now: o.now || (() => 1000) })
                    .call(cell, style, 100, o.preview);
                return { recs, style, win, cell, barriers, names: recs.map((r) => String(r[0])).join(',') };
            };
            const table: Array<[string, string]> = [
                ['Hat;Crown', 'Hat3'], ['Hat;Hero1', 'Hat3,Hero1'], ['Hat;BabyBoss', 'Hat3,BabyBoss1'], ['Hat;Gladiator', 'Hat3,Gladiator'],
                ['King;Hat', 'Hat3'], ['King;BabyBoss', 'Crown,BabyBoss1'], ['JellyFish;Mask', 'JellyFish,Mask'], ['Hat;PanicAtDisco', 'Hat3,PanicAtDisco,dancer'],
                ['Mask;WhiteArrow', 'Mask,cimg2'], ['Hat;Mask', 'Hat3,Mask'], ['Smoke;Mask', 'Smoke,Mask'], ['Hat;Smoke', 'Hat3,Smoke'], ['Hat;Hat', 'Hat3'],
                ['Hat;Hero1;Mask', 'Hat3,Mask']
            ];
            for (const [raw, want] of table) {
                const r = spRun(raw);
                b43cCk(r.names === want && r.style.globalAlpha === 0.6 && r.style.filter === 'none' && !r.style.stack.length, raw + ' -> ' + r.names);
            }
            b43cCk(spRun('Hat;BabyBoss', { mass: 2999 }).names === 'Hat3,BabyBoss', 'BabyBoss under 3000 mass');
            for (const sec of [0, 15, 30, 45, 59]) {
                const e = sec < 30 ? sec / 30 : (60 - sec) / 30;
                const h = spRun('Hero1', { sec }), g = spRun('Gladiator', { sec });
                b43cCk(h.recs.length === 1 && Math.abs((h.recs[0][5] as number) - 0.6 * e) < 1e-9 && h.style.globalAlpha === 0.6, 'Hero1 alpha at ' + sec);
                b43cCk(g.recs.length === 1 && g.recs[0][6] === 'hue-rotate(-' + sec / 60 + 'turn)' && g.recs[0][5] === 0.6 && g.style.filter === 'none', 'Gladiator hue at ' + sec);
            }
            // WhiteArrow startup (wall clock and hour of the original, fake Date)
            const wa = (win: Record<string, unknown>, sec: number, hour: number) => {
                let nows = 0;
                const r = spRun('WhiteArrow', { win, hour, now: () => { nows++; return sec * 1000; } });
                return { r, nows, w: r.recs.length && r.recs[0][0] === 'cimg5' ? r.recs[0][3] as number : NaN };
            };
            const w1 = wa({}, 100, 10);
            // O3: the startup ring through lmDrawSpecialArrow (its own suffix barrier, the removed-fade picture)
            b43cCk(w1.r.win.abam === 100 && w1.r.win.abah === 10 && w1.r.names === 'cimg5' && w1.w === 300 && w1.r.recs[0][1] === -50 && w1.r.barriers === 1 && w1.r.win.testAnimatCells === undefined, 'WhiteArrow: abam / abah set, startup ring drawn');
            const w2 = wa({ abam: 100, abah: 10 }, 104.9, 10);
            b43cCk(w2.r.names === 'cimg5' && Math.abs(w2.w - (1.5 + 2 * (104.9 - 100)) * 200) < 1e-6 && w2.r.win.testAnimatCells === undefined, 'WhiteArrow: t = 104.9 still grows');
            const w3 = wa({ abam: 100, abah: 10 }, 105, 10);
            b43cCk(w3.r.names === '' && w3.r.win.testAnimatCells === true, 'WhiteArrow: t = 105 ends the startup');
            const w4 = wa({ abam: 100, abah: 10 }, 101, 11);
            b43cCk(w4.r.names === '' && w4.r.win.testAnimatCells === true, 'WhiteArrow: an hour change ends the startup');
            const w5 = wa({ abam: 100, abah: 10 }, 90, 10);
            b43cCk(w5.r.names === 'cimg5' && w5.w === (1.5 + 2 * -10) * 200 && w5.r.win.testAnimatCells === undefined, 'WhiteArrow: a clock going back draws the negative size as before');
            const w6 = wa({ testAnimCell: true }, 100, 10);
            b43cCk(w6.r.names === '' && w6.nows === 0 && w6.r.win.testAnimatCells === undefined && w6.r.win.abam === undefined, 'WhiteArrow: testAnimCell set: nothing');
            const w7 = wa({ testAnimatCells: true }, 100, 10);
            b43cCk(w7.r.names === 'cimg2' && w7.nows === 0, 'WhiteArrow: after the startup the cimg2 arrow');
            const w8win: Record<string, unknown> = {};
            const w8a = wa(w8win, 100, 0), w8b = wa(w8win, 101, 1);
            b43cCk(w8a.r.names === 'cimg5' && w8b.r.names === 'cimg5' && w8win.abah === 1 && w8win.testAnimatCells === undefined, 'WhiteArrow: hour 0 (abah falsy) taken again, as before');
            // preview: no loader, no effect cache, no clock, no dancer / waves; a real draw loads a missing icon once
            {
                const loads: string[] = [], pv: unknown[][] = [];
                let nows = 0;
                const p1 = spRun('Hat;Gladiator', { realImage: true, loads, win: {}, now: () => { nows++; return 1000; }, preview: (...a: unknown[]) => { pv.push(a); } });
                b43cCk(loads.length === 0 && pv.length === 2 && pv[0][0] === 'iconSpecialSkinEffectsHat3' && pv[0][1] === undefined && pv[1][0] === 'iconSpecialSkinEffectsGladiator' &&
                    pv[1][4] === 'hue-rotate(-0.25turn)' && p1.style.filter === 'none' && p1.cell.SpecialEffect === undefined && p1.cell._specialEffectNick === undefined && nows === 0, 'preview: no load, no cache');
                const pv2: unknown[][] = [];
                const p2 = spRun('Hat;PanicAtDisco', { realImage: true, loads, win: {}, preview: (...a: unknown[]) => { pv2.push(a); } });
                const p3 = spRun('WhiteArrow', { win: {}, now: () => { nows++; return 1000; }, preview: (...a: unknown[]) => { pv2.push(a); } });
                // O3: PanicAtDisco names its picture, the WhiteArrow startup its cimg5 ring (the clock read, nothing set)
                b43cCk(p2.recs.length === 0 && p3.names === 'cimg5' && p3.recs[0][3] === 300 && pv2.length === 2 && pv2[0][0] === 'iconSpecialSkinEffectsHat3' && pv2[1][0] === 'iconSpecialSkinEffectsPanicAtDisco' &&
                    nows === 1 && loads.length === 0 && p3.win.abam === undefined && p3.win.abah === undefined && p3.win.testAnimatCells === undefined && p3.barriers === 0, 'preview: PanicAtDisco (no dancer) and WhiteArrow startup without action');
                const d1 = spRun('Hat', { realImage: true, loads, win: {} });
                b43cCk(loads.join() === 'iconSpecialSkinEffectsHat3' && d1.recs.length === 0 && d1.cell.SpecialEffect === 'Hat', 'a missing icon: loaded once by the draw');
                const arr = spRun('', { effects: [] as unknown, win: {} });
                const arr2 = spRun('', { effects: Object.assign([] as unknown[], { X: 'Hat' }), win: {} });
                let threw = false, methodRecs = 0;
                try {
                    for (const nick of ['map', 'at', 'constructor', 'toString']) methodRecs += spRun('', { effects: [] as unknown, nick, win: {} }).recs.length;
                } catch (e) { threw = true; }
                b43cCk(arr.recs.length === 0 && arr2.names === 'Hat3' && !threw && methodRecs === 0, 'Array effect list and method-name nicks keep their behaviour');
            }
            // PanicAtDisco with 16 partners: the dancer action once, right after its picture, nothing after it in the
            // dispatcher; a partner earlier in the same chain (Vip, Ddev, BabyBoss, Gladiator, Hero1) keeps the original priority
            for (const partner of ['', 'Hat', 'JellyFish', 'King', 'Smoke', 'USA', 'Mask', 'Heart', 'Vip', 'Ddev', 'Hero1', 'Gladiator', 'BabyBoss', 'WhiteArrow', 'RedArrow', 'Coffee']) {
                const r = spRun(partner ? partner + ';PanicAtDisco' : 'PanicAtDisco');
                const names = r.names.split(','), di = names.indexOf('dancer'), pi = names.indexOf('PanicAtDisco');
                const earlier = ['Vip', 'Ddev', 'Hero1', 'Gladiator', 'BabyBoss'].indexOf(partner) >= 0;
                b43cCk(earlier ? (pi < 0 && di < 0) : (names.filter((x) => x === 'dancer').length === 1 && di === pi + 1 && di === names.length - 1), 'PanicAtDisco with ' + (partner || 'nothing') + ': ' + r.names);
            }
            // the painter of Cell.drawImageSpecialSkin: a GPU-only bookkeeping failure never marks the image failed and
            // paints the original exactly once; only a throwing original drawImage does
            {
                class FakeCtx2D { draws = 0; throwDraw = false; drawImage() { this.draws++; if (this.throwDraw) throw Error('decode'); } }
                const diS = cmSrcAll.indexOf('this.drawImageSpecialSkin = function'), diE = cmSrcAll.indexOf('/** Existing commander pictures', diS);
                const paintCase = (mode: 'throwBefore' | 'throwAfterPaint' | 'native' | 'refuse' | 'drawThrows' | 'notCanvas') => {
                    const icon = { naturalWidth: 10, naturalHeight: 10, _failed: undefined as unknown };
                    let barriers = 0;
                    const P = { linkFail: '' };
                    const dr = {
                        _lmPixi: P, _lmPixiSuffixBarrier() { barriers++; },
                        _lmPixiSuffixPaintSpecial(_c: unknown, _s: unknown, _n: string, _i: unknown, _b: number, _c2: number, _d: number, _e: number, paint: () => void) {
                            if (mode === 'throwBefore') throw Error('gpu');
                            if (mode === 'refuse') return false;
                            paint();
                            if (mode === 'throwAfterPaint') throw Error('gpu');
                            return true;
                        }
                    };
                    const cellP: Record<string, unknown> = { removed: false };
                    const ctx2d = mode === 'notCanvas' ? Object.assign(Object.create({ drawImage() { (this as { draws: number }).draws++; } }), { draws: 0 }) as FakeCtx2D : new FakeCtx2D();
                    if (mode === 'drawThrows') ctx2d.throwDraw = true;
                    const fn = new Function('window', 'loadIconSpecialSkins', 'drawRender', 'CanvasRenderingContext2D', cmSrcAll.slice(diS, diE) + 'return this.drawImageSpecialSkin;')
                        .call(cellP, { iconSpecialSkinEffectsHat3: icon }, () => { throw Error('no load'); }, dr, FakeCtx2D) as (...a: unknown[]) => void;
                    fn.call(cellP, 'iconSpecialSkinEffectsHat3', 1, 2, 3, 4, ctx2d);
                    return [ctx2d.draws, icon._failed === true ? 'failed' : '-', barriers, P.linkFail ? 'link' : '-'].join('/');
                };
                const pc = { throwBefore: paintCase('throwBefore'), throwAfterPaint: paintCase('throwAfterPaint'), native: paintCase('native'), refuse: paintCase('refuse'),
                    drawThrows: paintCase('drawThrows'), notCanvas: paintCase('notCanvas') };
                b43cCk(pc.throwBefore === '1/-/1/link' && pc.throwAfterPaint === '1/-/1/link' && pc.native === '1/-/0/-' && pc.refuse === '1/-/1/-' &&
                    pc.drawThrows === '1/failed/0/-' && pc.notCanvas === '1/-/1/-', 'special painter: ' + JSON.stringify(pc));
            }
            check('PX-B43c.7: real dispatcher: 14 multi-effect cases, BabyBoss threshold, Hero1 alpha and Gladiator hue over the minute, 8 WhiteArrow startup fixtures, preview without side effects, PanicAtDisco dancer with 16 partners, special painter failure ownership',
                b43cBad.length === 0, b43cBad.join(' | '));
            check('PX-B43: certified special PNG manifests, 32MiB residency accounting, and multi-effect dispatcher preservation',
                b43Checks >= 19 && b43Bad === 0, JSON.stringify({ b43Checks, b43Bad }));
        }
    }
}
/* PX-31b: the ghost arc-label raster cache keys every state the raster depends on (alignment,
 * baseline, direction, line join / cap / miter / dash, exact radius and q), copies them into the
 * raster, reuses it for an alpha-only change and keeps its 48-entry LRU */
{
    const made: Array<Record<string, unknown>> = [];
    const doc = {
        createElement() {
            const st: Record<string, unknown> = { dash: [] as number[] };
            const o = new Proxy(st, { get(t, k) { if (k === 'setLineDash') return (d: number[]) => { t.dash = d.slice(); }; return typeof k === 'string' && k in t ? t[k] : () => undefined; }, set(t, k, v) { if (typeof k === 'string') t[k] = v; return true; } });
            const cv = { width: 0, height: 0, getContext() { return o; }, st };
            made.push(st);
            return cv;
        }
    };
    function Lp(this: Record<string, unknown>) {
        Object.assign(this, { font: '20px Ubuntu', fillStyle: '#ffffff', strokeStyle: '#000000', lineWidth: 2, textAlign: 'center', textBaseline: 'middle', direction: 'ltr',
            lineJoin: 'miter', lineCap: 'butt', miterLimit: 10, lineDashOffset: 0, _dash: [] as number[], globalAlpha: 1, draws: 0 });
    }
    (Lp.prototype as { drawImage(): void }).drawImage = function (this: { draws: number }) { this.draws++; };
    const arcR = vm.runInNewContext('({' + method(pfx, '_lmPixiArcText') + '})', { document: doc, Map, Math, Number, JSON }) as Record<string, unknown> & { _lmPixiArcText(...a: unknown[]): void };
    Object.assign(arcR, { scale: 1, dpr: 1, _lmPixiCtxClass() { return Lp; } });
    const orig = function (this: unknown, o: Record<string, unknown>) { (o as { drawn?: number }).drawn = 1; };
    const ctx = new (Lp as unknown as new () => Record<string, unknown> & { draws: number })();
    const draw = (r: number) => arcR._lmPixiArcText(orig, ctx, 'Ghost|1', 100, 100, r, 1.2, true);
    draw(100.01); draw(100.01);
    const reuse = made.length === 1 && ctx.draws === 2;
    ctx.globalAlpha = 0.4; draw(100.01);
    const alphaReuse = made.length === 1;
    ctx.textBaseline = 'alphabetic'; draw(100.01);
    ctx.textAlign = 'left'; draw(100.01);
    ctx.direction = 'rtl'; draw(100.01);
    ctx.lineJoin = 'round'; draw(100.01);
    ctx._dash = [4, 2]; ctx.lineDashOffset = 1; draw(100.01);
    draw(100.04);
    const last = made[made.length - 1];
    const copied = last.direction === 'rtl' && last.textAlign === 'left' && last.textBaseline === 'alphabetic' && last.lineJoin === 'round' &&
        last.lineCap === 'butt' && last.miterLimit === 10 && last.lineDashOffset === 1 && JSON.stringify(last.dash) === '[4,2]';
    const madeN = made.length;
    for (let i = 0; i < 60; i++) draw(200 + i);
    const lru = (arcR._lmPxArcs as Map<string, unknown>).size === 48;
    check('PX-31b: the arc-label raster is reused for the same state and an alpha-only change, made again for each changed alignment, baseline, direction, join, dash and exact radius (copied into the raster), LRU 48',
        reuse && alphaReuse && madeN === 7 && copied && lru, JSON.stringify({ made: madeN, reuse, alphaReuse, copied, lru }));
}
/* #74 gate 5 (ghosts on Full Map): an arc-label raster is text only, so it is marked clean for
 * _lmMkClean (no 1x1 getImageData probe, a GPU readback, per raster), and the cache does not evict
 * a raster drawn in this frame: with more labels in a frame than it holds (30 ghosts of 4 MiB in
 * 64 MiB), LRU evicted each one before its next use and every raster was made again in every frame */
{
    const canv: Array<Record<string, unknown>> = [];
    const doc = { createElement() { const cv: Record<string, unknown> = { width: 0, height: 0, getContext() { return new Proxy({}, { get(_t, k) { return k === 'setLineDash' ? () => undefined : () => undefined; }, set() { return true; } }); } }; canv.push(cv); return cv; } };
    function Lq(this: Record<string, unknown>) {
        Object.assign(this, { font: '20px Ubuntu', fillStyle: '#ffffff', strokeStyle: '#000000', lineWidth: 2, textAlign: 'center', textBaseline: 'middle', direction: 'ltr',
            lineJoin: 'miter', lineCap: 'butt', miterLimit: 10, lineDashOffset: 0, _dash: [] as number[], globalAlpha: 1 });
    }
    (Lq.prototype as { drawImage(): void }).drawImage = function () { };
    const arcF = vm.runInNewContext('({' + method(pfx, '_lmPixiArcText') + '})', { document: doc, Map, Math, Number, JSON }) as Record<string, unknown> & { _lmPixiArcText(...a: unknown[]): void };
    Object.assign(arcF, { scale: 1, dpr: 1, _glSkinFrame: 5, _lmPixiCtxClass() { return Lq; } });
    const ctxF = new (Lq as unknown as new () => Record<string, unknown>)();
    const drawF = (r: number) => arcF._lmPixiArcText(function () { }, ctxF, 'Ghost', 0, 0, r, 2.5, true);
    for (let i = 0; i < 60; i++) drawF(50 + i);
    const f5 = canv.length, kept5 = (arcF._lmPxArcs as Map<string, unknown>).size;
    arcF._glSkinFrame = 6;
    for (let i = 0; i < 60; i++) drawF(50 + i);
    const f6 = canv.length - f5, kept6 = (arcF._lmPxArcs as Map<string, unknown>).size;
    const c0 = canv[0];
    const clean = c0._lmCl === true && c0._lmClV === 0 && c0._lmClU === '' && c0._lmClW === c0.width && c0._lmClH === c0.height && (c0.width as number) > 0;
    check('gate 5: arc-label rasters: text only, marked clean (no taint probe); 60 labels a frame: 48 kept, the next frame makes only the 12 not kept (LRU made all 60 again)',
        clean && f5 === 60 && kept5 === 48 && f6 === 12 && kept6 === 48, JSON.stringify({ clean, f5, kept5, f6, kept6 }));
}
/* PX-59: _lmPixiGridPlace publishes P.gridInRT only after all three layers moved: a throw at any of the
 * remove / add steps leaves it unknown, and the next frame with the same wish finishes the move */
{
    const gp = vm.runInNewContext('({' + method(R('LMexpress/engine/core/render/render-pixi-world.js'), '_lmPixiGridPlace') + '})') as { _lmPixiGridPlace(P: unknown, rt: boolean): void };
    interface Box { name: string; parent: Box | null; children: Box[]; visible?: boolean; removeChild(c: Box): void; addChild(c: Box): void; addChildAt(c: Box, i: number): void; getChildIndex(c: Box): number }
    let ops = 0, failAt = -1;
    const step = () => { if (ops++ === failAt) throw new Error('injected'); };
    const box = (name: string): Box => ({
        name, parent: null, children: [],
        removeChild(c) { step(); this.children.splice(this.children.indexOf(c), 1); c.parent = null; },
        addChild(c) { step(); this.children.push(c); c.parent = this; },
        addChildAt(c, i) { step(); this.children.splice(i, 0, c); c.parent = this; },
        getChildIndex(c) { return this.children.indexOf(c); }
    });
    const KEYS = ['grid', 'rings', 'debris'];
    const scene = (rt: boolean) => {
        const stage = box('stage'), G = box('group'), layers: Record<string, Box> = {};
        const bg = box('bg'), sprite = box('sprite'), body = box('body');
        sprite.visible = true;
        for (const n of [bg, sprite]) { stage.children.push(n); n.parent = stage; }
        for (const k of KEYS) { layers[k] = box(k); const p0 = rt ? G : stage; p0.children.push(layers[k]); layers[k].parent = p0; }
        stage.children.push(body); body.parent = stage;
        return { stage, gridGroup: G, layers, gridSprite: sprite, gridInRT: rt as boolean | null };
    };
    const placed = (P: ReturnType<typeof scene>, rt: boolean) => {
        const names = (b: Box) => b.children.map((c) => c.name).join();
        return P.gridInRT === rt && (rt ? names(P.gridGroup) === KEYS.join() && names(P.stage) === 'bg,sprite,body'
            : names(P.gridGroup) === '' && names(P.stage) === 'bg,sprite,' + KEYS.join() + ',body' && P.gridSprite.visible === false);
    };
    let good = 0, total = 0;
    for (const to of [true, false]) {
        for (let f = -1; f < 6; f++) {
            total++;
            const P = scene(!to);
            ops = 0; failAt = f;
            let threw = false;
            try { gp._lmPixiGridPlace(P, to); } catch (e) { threw = true; }
            const unknownAfterThrow = !threw || P.gridInRT === null;
            ops = 0; failAt = -1;
            gp._lmPixiGridPlace(P, to);
            if (unknownAfterThrow && placed(P, to)) good++;
        }
    }
    check('PX-59: grid layer placement straight <-> render texture recovers after a throw at any of its 6 moves (flag unknown until done, then right parents and order)',
        good === total && total === 14, good + '/' + total);
}
/* #74 gate 5: a run drawn by _lmPxRunDraw binds its shader by hand (r.shader.bind), and PixiJS keeps
 * one uniform sync function per program source (GlShaderSystem._shaderSyncFunctions[glProgram._key]),
 * built for the first shader bound with it. A Mesh's shader gets PixiJS's groups 100 / 101 as well, so
 * a run whose program had the source of a Mesh's threw in that sync ('resources') whenever the Mesh
 * was bound first: the ordered shadow run (_lmPixiOrdShRun) shared fxProg.sdisc with the soft-disc
 * Meshes of the FX layers (removed-cell shadows), and the release-matrix shadow scene failed over to
 * WebGL now and then. Its program must have a source of its own (the soft disc's, with a comment).
 * The same for the two cell Meshes (body and virus glow, _lmPixiCellsBuild): their shaders were two on
 * one program and the ordered runs bind both by hand, so the glow run threw when the body Mesh had
 * been drawn first and the glow Mesh never (Virus glow turned on in ordered frames). */
{
    interface ProgOpts { vertex: string; fragment: string; name: string }
    class GlProgramMock { o: ProgOpts; constructor(o: ProgOpts) { this.o = o; } }
    class ShaderMock { o: { glProgram: GlProgramMock; resources: Record<string, unknown> }; constructor(o: { glProgram: GlProgramMock; resources: Record<string, unknown> }) { this.o = o; } }
    const node = (): Record<string, unknown> => ({ children: [], addChild() {}, addChildAt() {} });
    const sctx = vm.createContext({});
    const sw = vm.runInContext('this', sctx) as Record<string, unknown>;
    sw.window = sw;
    sw.PIXI = {
        GlProgram: GlProgramMock, Shader: ShaderMock, Buffer: class { constructor(_o: unknown) {} }, BufferUsage: { VERTEX: 1, COPY_DST: 8 },
        UniformGroup: class { constructor(_o: unknown) {} }, Container: class { label = ''; constructor() { Object.assign(this, node()); } }, State: { for2d: () => ({}) },
        Geometry: class { instanceCount = 1; constructor(_o: unknown) {} }, TextureSource: class { constructor(_o: unknown) {} },
        Mesh: class { shader: ShaderMock; constructor(o: { shader: ShaderMock }) { this.shader = o.shader; } }
    };
    sw._lmMergeDescriptors = (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s));
    const glsl = ['_lmGlslLine', '_lmGlslMbRing', '_lmGlslFood', '_lmGlslSoftDisc', '_lmGlslElMap', '_lmGlslBubble', '_lmGlslWaveAnnulus', '_lmGlslDangerRect', '_lmGlslBorderShadow', '_lmGlslBorderStrip'];
    const SD: Record<string, unknown> = { canvas: {}, _lmPixiCanvasLine: (fs: string) => fs + '/*canvas*/', _lmPixiCtxClass: () => class { }, _lmPixiFxMesh: () => ({ mesh: {} }),
        _lmPxArena: () => ({ arena: true }), _lmPxRun: (A: unknown, shader: unknown, state: unknown) => ({ A, shader, state }),
        _lmPixiJellyBuild() {}, _lmPixiBandsBuild() {}, _lmPixiSkinsMake() {} };
    glsl.concat(['_lmGlslCell']).forEach((n) => { SD[n] = () => ({ vs: 'void main() { /* vs ' + n + ' */ }', fs: 'void main() { /* fs ' + n + ' */ }' }); });
    sw.drawRender = SD;
    vm.runInContext('window._lmMergeDescriptors(drawRender, {' + method(ROV(), '_lmPixiFxBuild') + ',' +
        method(R('LMexpress/engine/core/render/render-pixi-cells.js'), '_lmPixiOrdShRun') + ',' +
        method(R('LMexpress/engine/core/render/render-pixi-cells.js'), '_lmPixiCellsBuild') + '});', sctx);
    const SP: Record<string, unknown> & { fxProg?: Record<string, GlProgramMock>; ordShSh?: ShaderMock[] } = { layers: new Proxy({}, { get: () => node() }), parts: [] };
    const D2 = SD as { _lmPixiFxBuild(p: unknown): void; _lmPixiOrdShRun(p: unknown): { shader: ShaderMock } };
    D2._lmPixiFxBuild(SP);
    const run1 = D2._lmPixiOrdShRun(SP), run2 = D2._lmPixiOrdShRun(SP);
    const sh = SP.ordShSh || [], prog = sh[0] && sh[0].o.glProgram, fx = SP.fxProg || {};
    const key = (p: GlProgramMock): string => p.o.vertex + '\n--\n' + p.o.fragment;
    const shared = Object.keys(fx).filter((k) => fx[k] === prog || key(fx[k]) === key(prog));
    const sd = (SD._lmGlslSoftDisc as () => { vs: string; fs: string })();
    check('gate 5: the ordered shadow run has a program source of its own (no FX Mesh program shares its PixiJS sync function), drawn by the soft-disc GLSL',
        !!prog && sh.length === 2 && sh[1].o.glProgram === prog && run1.shader === sh[0] && run2.shader === sh[0] && Object.keys(fx).length === 11 && shared.length === 0 &&
        prog.o.fragment === sd.fs && prog.o.vertex.indexOf(sd.vs) === 0 && prog.o.vertex !== sd.vs, shared.join(' '));
    const SC: Record<string, unknown> & { cells?: { shader: ShaderMock }; cellsGlow?: { shader: ShaderMock } } = { layers: new Proxy({}, { get: () => node() }), parts: [] };
    (SD as { _lmPixiCellsBuild(p: unknown): void })._lmPixiCellsBuild(SC);
    const cb = SC.cells && SC.cells.shader.o.glProgram, cg = SC.cellsGlow && SC.cellsGlow.shader.o.glProgram;
    const cs = (SD._lmGlslCell as () => { vs: string; fs: string })();
    check('gate 5: the body and virus-glow cell Meshes (whose shaders the ordered runs bind by hand) have program sources of their own, both the cell GLSL',
        !!cb && !!cg && cb !== cg && key(cb) !== key(cg) && cb.o.vertex === cs.vs && cg.o.vertex.indexOf(cs.vs) === 0 && cb.o.fragment === cs.fs && cg.o.fragment === cs.fs);
}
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
Promise.all(typeof asyncChecks === 'undefined' ? [] : asyncChecks).catch((e: unknown) => { check('async checks ran', false, String((e as { stack?: string })?.stack || e)); }).then(() => {
    console.log(failed ? failed + ' check(s) failed' : 'pixiscene ok');
    process.exit(failed ? 1 : 0);
});
