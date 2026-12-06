/* The stand-in page of the PixiJS renderer tests (pixiscene.ts, pixiscene-deep.ts): the mocks of
 * localStorage, the DOM nodes and canvas contexts, the drawRender and window shapes, and page(): a fresh
 * page (window, document with #canvas in a parent) with render-backend-pref.js and the render-pixi files
 * merged in a vm context. Moved unchanged out of pixiscene.ts (TEST-T7). Nothing is executed when this
 * file is loaded but the reads of the source files page() runs. */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./source-paths');

const root = path.join(__dirname, '..', '..', '..');
const R = (p: string): string => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

export interface StorageMock {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
    _m?: Map<string, string>;
}
export type StorageMapMock = StorageMock & { _m: Map<string, string> };
export interface ElCtxMock {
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
export interface ElStyleMock {
    cssText: string;
    filter: string;
    display: string;
    zIndex?: string;
    [k: string]: unknown;
}
export interface ElNode {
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
export interface PixiPartMock {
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
export interface PixiRendererMock {
    render(o?: unknown): void;
    resize(w?: number, h?: number): void;
    destroy?(arg?: unknown): void;
    [k: string]: unknown;
}
export interface PixiSlotMock {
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
export interface PixiStateMock {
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
export interface DrawRenderMock {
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
export interface WinMock {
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
export interface VmCtxMock extends vm.Context {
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
export interface PageHandle {
    win: WinMock;
    ctx: VmCtxMock;
    dr: DrawRenderMock;
    main: ElNode;
    parent: ElNode;
    ls: StorageMock;
    notes: string[];
}
export interface WebglPageHandle {
    pg: PageHandle;
    D: DrawRenderMock;
    calls: string[];
    lost: string[];
    starts: number[];
    notes: string[];
}

export function makeStorage(init?: Record<string, string>): StorageMapMock {
    const m = new Map<string, string>(Object.entries(init || {}));
    return { getItem: (k: string) => (m.has(k) ? m.get(k)! : null), setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, _m: m };
}
export function el(tag: string): ElNode {
    const e: ElNode = { tagName: tag.toUpperCase(), style: { cssText: '', filter: '', display: '' }, children: [], parentNode: null, listeners: {},
        appendChild(c: ElNode): ElNode { c.parentNode = e; e.children.push(c); return c; },
        removeChild(c: ElNode): void { e.children.splice(e.children.indexOf(c), 1); c.parentNode = null; },
        addEventListener(k: string, f: (ev: unknown) => void): void { (e.listeners[k] = e.listeners[k] || []).push(f); },
        getContext(): ElCtxMock | null { return e._ctx || (e._ctx = Object.assign(Object.create({ fill() { }, drawImage() { }, setTransform() { }, clearRect() { } }) as ElCtxMock, { canvas: e })); }, width: 0, height: 0 };
    return e;
}
/* (a WebGL class of the page) */
export class FakeProgram { }
/* the renderer the page asks for (lmRenderBackendPref of render-backend-pref.js, with its page state) */
const rbPrefFile = R('LMexpress/engine/core/settings/render-backend-pref.js');
const rbPrefSrc = rbPrefFile.slice(rbPrefFile.indexOf('var _lmRenderBackend = '), rbPrefFile.indexOf('function lmRenderBackendNote('));
/* a fresh page: window, document with #canvas in a parent, the render-pixi files merged */
export function page(query: string, storage?: StorageMock | null, settings?: Record<string, unknown>): PageHandle {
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
