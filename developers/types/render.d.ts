/* The renderer: window.drawRender (alias window.legendmod2). The files under engine/core/render/
 * build it, each with one window._lmMergeDescriptors(drawRender, { ... }) call; DrawRender below is
 * the whole object: the members those literals declare and the fields their methods add on `this`
 * (grouped by the file that declares or first writes them). The merge call is typed here so that
 * every method of a literal sees `this` as DrawRender and takes its parameter types from the
 * interface (Partial<DrawRender> & ThisType<DrawRender>); any other target keeps the old untyped
 * call (the source is `any`).
 *
 * WebGL: the custom WebGL renderers (cells and the gridGl grid layer), with their context, programs,
 * buffers and uniforms, were retired (#74 R: PixiJS draws cells, skins, labels, rings, grid, food
 * and land). DrawRender has no gl; render-scene-gate.js keeps drawRender.gl null for addons that
 * still read it. The raw context is PixiJS's (_lmSkinGl / _lmTextGl); its program cache:
 * _lmGlStMain, render-scene-gate.js _lmGlSt. Cells and the page
 * objects the renderer reads (LM, Settings, application ...) stay `any` where their own files are
 * unchecked: see LmCell; defaultSettings is LmThemeValues (settings.generated.d.ts).
 *
 * Every render .ts is checked with these types (tsconfig.check.json); render-2d-overlays' frame drawers
 * see this.ctx set (DrawRender2D) and the page globals it reads by their bare name (render-overlays.d.ts). */
/* never target: the old fallback shape; else the target's own type (DrawRender here, LmApplication in app.d.ts),
 * every member optional. hasOwnProperty is left out: no literal defines it, and TypeScript >= 5.5 checks the
 * literal's inherited Object.prototype.hasOwnProperty (boolean) against a target that narrows it to a type
 * predicate (LmConnection, connection.d.ts). The mapped type keeps T's index signature, as Partial did. */
type LmMergeSource<T> = 0 extends (1 & T) ? Record<string, unknown>
    : { [K in keyof T as K extends 'hasOwnProperty' ? never : K]?: T[K] } & ThisType<T>;
interface Window {
    /* engine/core/boot/lib-guard.js: Object.defineProperties(target, getOwnPropertyDescriptors(source)) */
    _lmMergeDescriptors<T>(target: T, source: NoInfer<LmMergeSource<T>>): T;
    /* runtime-globals.js (#74 PX-70): one more each time the document's fonts finish loading,
     * and the FontFaceSet whose loadingdone listener counts it (added once per page) */
    _lmFontRev?: number;
    _lmFontWatch?: FontFaceSet;
    /* runtime-globals.js: the families (lower case, unquoted) of the canvas text the revision
     * matters for; only a load with a face of one of them counts */
    _lmFontFams?: Set<string>;
    /* the PixiJS renderer object: engine/core/boot/lib-guard.js creates it, the render files merge
     * their parts into it; legendmod2 is the old name scripts read, the same object */
    drawRender: DrawRender;
    legendmod2: DrawRender;
    LmSpawnEffectController?: { new(): LmSpawnEffectController };
    /* the part timers of the bench (developers/tests/lib/bench-scene.js; the page leaves it unset):
     * renderFrame times its grid, jelly and rings/HUD parts with b(name) -> id (-1: not timed), e(id) */
    _lmScope?: LmRenderScope | null;
    /* render-2d-overlays.js: Date.now() when the tab was last hidden or shown */
    _tabHiddenAt?: number;
    _tabShownAt?: number;
    /* modules/replaystudio.js: performance.now() until which drawRender.render keeps the last frame
     * (a seek rebuilds the world in slices); 0 when no rebuild runs */
    _lmReplayHoldUntil?: number;
    /* #222: Replay Studio's played-world epoch (a start, seek, stop or rebuild adds one; replaystudio.js nextEpoch) */
    _lmReplayEpoch?: number;
    /* modules/smalltools.js afterFrame: run by drawRender.render right after the next frame */
    _lmAfterFrame?: (() => void) | undefined;
    /* world/cell-model.js: true once the animated WhiteArrow special skin has drawn (its reach drops) */
    testAnimatCells?: boolean;
    /* render-scene-gate.js: the device pixel ratio the text sprites are rasterized at */
    LM_DPR?: number;
    /* modules/replaystudio.js applyFx: the colour effect of a replay (at most one is true) */
    replayGreyScale?: boolean;
    replaySepia?: boolean;
    replayHueRotate?: boolean;
    /* world/leaderboard.js: window.teammatenicks as a Set for the label colour lookups */
    _lmTeammateNickSet?: Set<string>;
    /* spectator/follow-target.js and modules/chat/chat-embeds.js: the map point of the targeting line
     * (render-2d-borders-food.js draws it) */
    targetingLeadX?: number;
    targetingLeadY?: number;
}
/* window._lmScope: the bench's part timers */
interface LmRenderScope {
    b(name: string): number;
    e(id: number): void;
}

type LmSpecialSkinPreview = (name: string | null, source: LmSkinPic | null | undefined, width: number, height: number, filter: string) => void;
/* Internal stand-in path state; marker objects are not DOM gradients or matrices. */
interface LmFxGradient {
    _lmPx: 'lin' | 'rad';
    x0: number; y0: number; x1: number; y1: number;
    r0?: number; r1?: number;
    /* PX-32: the transform when it was created */
    gm: number[];
    stops: (number | string)[];
    addColorStop(o: number, c: string): void;
}
interface LmFxPattern { _lmPx: 'pat'; img: LmFxPicture; rep: string | null }
type LmFxPaint = string | LmFxGradient | LmFxPattern;
interface LmFxPaintState {
    globalAlpha: number; strokeStyle: LmFxPaint; fillStyle: LmFxPaint;
    lineWidth: number; font: string; textAlign: CanvasTextAlign;
    textBaseline: CanvasTextBaseline; direction: CanvasDirection;
    lineCap: CanvasLineCap; lineJoin: CanvasLineJoin; miterLimit: number;
    lineDashOffset: number; shadowBlur: number; shadowColor: string;
    shadowOffsetX: number; shadowOffsetY: number;
    globalCompositeOperation: GlobalCompositeOperation; filter: string;
    imageSmoothingEnabled: boolean; imageSmoothingQuality: ImageSmoothingQuality;
}
interface LmFxTransform { a: number; b: number; c: number; d: number; e: number; f: number }
interface LmFxSavedState extends LmFxPaintState { m: number[]; dash: number[]; clip: number[] | null | undefined }
interface LmFxSubpath {
    s: number; e: number; closed: boolean; circ: number[] | null; lazyN: number;
    only: boolean; pre: number; lazyAt: number; lazyStart: number; lazySweep: number;
}
interface LmFxPathContext extends LmFxPaintState {
    R: DrawRender;
    m: number[]; _dash: number[]; _st: LmFxSavedState[]; _sn: number;
    _clip?: number[] | null | undefined; _p: number[]; _pn: number;
    _sub: LmFxSubpath[]; _subN: number; _cur: LmFxSubpath | null;
    _lmRemovedDone(): void;
    save(): void; restore(): void; _reset(): void;
    translate(x: number,y: number): void; scale(x: number,y: number): void; rotate(a: number): void;
    transform(a: number,b: number,c: number,d: number,e: number,f: number): void;
    setTransform(a: number | LmFxTransform,b?: number,c?: number,d?: number,e?: number,f?: number): void;
    resetTransform(): void; getTransform(): LmFxTransform;
    setLineDash(d: ArrayLike<number>): void; getLineDash(): number[];
    measureText(t: string): TextMetrics | {width: number};
    createLinearGradient(x0: number,y0: number,x1: number,y1: number): LmFxGradient;
    createRadialGradient(x0: number,y0: number,r0: number,x1: number,y1: number,r1: number): LmFxGradient;
    createPattern(img: LmFxPicture | null,rep: string | null): LmFxPattern | null;
    clip(): void; clearRect(): void; isPointInPath(): boolean;
    _tx(x: number,y: number): number; _ty(x: number,y: number): number;
    _k(): number; _axis(): boolean; _miss(why: string): void;
    /* O1 (#74 PX-12D): a feature of _lmPixiFeature is being drawn; one of its draws missed; a
     * missed picture WebGL may not read; the state it started with (_lmFeatSnap), given to the
     * 2D context it is painted on instead (_lmFeatApply) */
    _lmFeat?: boolean; _fMiss?: boolean; _fTaint?: boolean; _fs?: LmFxSavedState;
    _lmFeatSnap(): void; _lmFeatApply(x: CanvasRenderingContext2D): void;
    beginPath(): void; _newSub(): LmFxSubpath; _pt(x: number,y: number): void;
    _lmArcPoints(s: LmFxSubpath | null): void; _lmResumeClosed(c: LmFxSubpath): LmFxSubpath;
    moveTo(x: number,y: number): void; lineTo(x: number,y: number): void; closePath(): void;
    rect(x: number,y: number,w: number,h: number): void;
    quadraticCurveTo(cx: number,cy: number,x: number,y: number): void;
    bezierCurveTo(c1x: number,c1y: number,c2x: number,c2y: number,x: number,y: number): void;
    ellipse(x: number,y: number,rx: number,ry: number,rot: number,a0: number,a1: number,ccw?: boolean): void;
    arc(x: number,y: number,r: number,a0: number,a1: number,ccw?: boolean): void;
}
interface LmFxDrawLayer extends LmFxPictureLayer, LmPixiFxBatchLayer {
    c: LmPixiWorldContainer;
    groups?: LmFxUnionGroup[];
    groupN?: number;
    removedMasked?: (LmFxSprite | LmFxGraphic)[];
    removedFiltered?: (LmFxSprite | LmFxGraphic)[];
}
interface LmFxDrawContext extends LmFxPathContext {
    L: LmFxDrawLayer;
    into: LmPixiWorldContainer | null;
    _removedLooks?: Map<LmCell, LmRemovedLook>;
    _removedShadow?: LmRemovedShadowSpec | null | undefined;
    /* O3: the replay colour filter the removed pass prepared, a scratch colour of it */
    _removedTint?: LmRemovedTint | null | undefined;
    _tintRgba?: number[];
    _gradA0: number; _gradA1: number; _gradGX: number; _gradGY: number; _gradX: number; _gradY: number; _radX: number; _radY: number; _radR: number; _radK: number;
    _rectTmp?: {p: number[]; sub: LmFxSubpath[]};
    _borderAxes?: Float64Array; _borderLens?: Float64Array; _borderBoxes?: Float64Array;
    _borderSegs?: Float64Array; _borderPoly?: Float64Array;
    _b(kind: LmPixiFxKind, key: number): LmPixiFxBatch;
    _room(b: LmPixiFxBatch, n: number): Float32Array;
    _close(): void;
    _pattern(pat: LmFxPattern, x: number, y: number, w: number, h: number): void;
    _placeSprite(sp: LmFxSprite, x: number, y: number, w: number, h: number, a: number): void;
    _color(style: LmFxPaint, what: string): number[] | null;
    stroke(): void;
    _ring(x: number, y: number, r: number, hw: number, c: number[], a: number): void;
    _lmWaveStroke(x: number, y: number, r: number, width: number, g0: number, g1: number, c0: number[], c1: number[]): void;
    _lmDangerRect(x: number, y: number, r: number, minX: number, minY: number, w: number, h: number, color: string, alpha: number): void;
    _seg(b: LmPixiFxBatch, x0: number, y0: number, x1: number, y1: number, c: number[], a: number): void;
    _poly(s: LmFxSubpath, hw: number, c: number[], a: number, dash: number[] | null): void;
    _ext(s: LmFxSubpath, j: number, ux: number, uy: number, hw: number, ml: number, before: boolean): number;
    fill(): void;
    _gradColor(g: LmFxGradient): number[] | null;
    _radColor(g: LmFxGradient): number[] | null;
    _rdisc(x: number, y: number, r: number, c: number[], a: number): void;
    _disc(x: number, y: number, r: number, c: number[], a: number, sphere?: boolean): void;
    _sdisc(x: number, y: number, r: number, c: number[], a: number, blur: number, lin: LmFxGradient | null): void;
    _lmDeathParticle3d(x: number, y: number, r: number, color: string, spawnFlash?: boolean): boolean;
    _fan(s: LmFxSubpath, c: number[], a: number, grad?: boolean): void;
    _rectPaint(x: number, y: number, w: number, h: number, stroke: boolean): void;
    fillRect(x: number, y: number, w: number, h: number): void;
    strokeRect(x: number, y: number, w: number, h: number): void;
    _lmBorderShadow(x0: number, y0: number, x1: number, y1: number): boolean;
    _lmBorderPolyGlow(s: LmFxSubpath, hw: number, sh: number[], a: number, blur: number): boolean;
    _lmRemovedSkinLook(cell: LmCell): LmRemovedLook | null;
    _lmBorderStroke(): boolean;
    _lmRemovedPictureGlow(entry: LmFxPictureGlow | null | undefined, x: number, y: number, w: number, h: number): void;
    _lmRemovedK(): number;
    _lmRemovedTintRgba(c: number[]): number[] | null;
    _lmRemovedTintOk(): boolean;
    _lmRemovedTintSprite(sp: LmFxSprite): void;
    _lmRemovedPictureDraw(cell: LmCell, img: LmFxPicture | null | undefined, x: number, y: number, w: number, h: number, kind: "skin" | "badge" | "mark"): boolean;
    _lmRemovedSkinDraw(cell: LmCell, node: LmFxPicture, x: number, y: number, r: number): boolean;
    _lmSpherePicture(cell: LmCell, sp: LmFxSprite, x: number, y: number, r: number, sx: number, sy: number, circle?: boolean, glow?: LmFxPictureGlow | null, mask?: LmFxGraphic | null): boolean;
    _lmRemovedSpecialDraw(cell: LmCell, name: string, img: LmFxPicture, x: number, y: number, w: number, h: number): boolean;
    _lmRemovedVideoDraw(cell: LmCell, video: LmFxVideo, x: number, y: number, r: number, sx: number, sy: number): boolean;
    _lmRemovedClippedSprite(sp: LmFxSprite, mask: LmFxGraphic, x: number, y: number, r: number, sx: number, sy: number, glow?: LmFxPictureGlow | null): boolean;
    _lmRemovedShadow(x: number, y: number, r: number, a: number, inner?: number): void;
    _lmRemovedContour(x: number, y: number, r: number, width: number, color: LmFxPaint): boolean;
    _lmSolidAnnulus(wx: number, wy: number, outer: number, inner: number, c: number[], a: number): boolean;
    _lmRemovedVirusShape(cell: LmCell, stroke: boolean): boolean;
    _lmRemovedVirusFill(cell: LmCell): boolean;
    _lmRemovedVirusStroke(cell: LmCell): void;
    _lmRemovedBand(x: number, y: number, r: number, color: string): boolean;
    _lmRemovedBody(x: number, y: number, r: number, color: string, fallbackGradient: boolean, cell?: LmCell): boolean;
}
/* B20: preserve the text sentinel as a distinct batch type. */
interface LmFxTextBatch { kind: 'text'; key: number; into: LmPixiWorldContainer | null }
interface LmFxTextOwner { tAlpha: number; _close(): void }
interface LmFxAdapterLayer extends LmFxDrawLayer { tgt: LmPixiTextTarget; textB?: LmFxTextBatch | null }
interface LmFxAdapterContext extends LmFxDrawContext, LmFxTextOwner {
    L: LmFxAdapterLayer;
    b: LmPixiFxBatch | LmFxTextBatch | null;
    _b(kind: 'text', key: number): LmFxTextBatch;
    _b(kind: LmPixiFxKind, key: number): LmPixiFxBatch;
    fillText(t: unknown, x: number, y: number): void;
    strokeText(t: unknown, x: number, y: number): void;
    _text(t: unknown, x: number, y: number, stroke: boolean): void;
    drawImage(img: LmFxPicture | null | undefined, x: number, y: number, w?: number, h?: number): void;
    _big(img: LmFxPicture, x: number, y: number, w: number, h: number, a: number): void;
}
interface LmFxDiscEntry { c: HTMLCanvasElement & LmMarkSource; v: number; u: string; w: number; h: number; valid: boolean }
/* B21: typed FX context constructor, builder and frame/layer lifecycle contracts. */
type LmFxLayerName = 'bg' | 'map' | 'help' | 'under' | 'over';
/* a union group's AlphaFilter kept on it (render-2d-pixi-ctx.js) */
type LmFxUnionGroup = LmPixiInitContainer & { _lmAf: LmFxAlphaFilter; filterArea: LmPixiReplayArea };
interface LmFxRuntimeLayer extends LmFxAdapterLayer {
    name: LmFxLayerName;
    c: LmPixiInitContainer;
    groups: LmFxUnionGroup[];
    groupN: number;
    tgt: LmPixiTextTarget & { depth: boolean };
    ctx: LmFxRuntimeContext;
    frame: number | undefined;
    open: boolean;
}
interface LmFxRuntimeContext extends LmFxAdapterContext {
    L: LmFxRuntimeLayer;
    k: number;
    canvas: HTMLCanvasElement | null;
    _lmGhostFill(): boolean;
}
interface LmFxContextCtor {
    new(R: DrawRender, k: number): LmFxRuntimeContext;
    prototype: LmFxRuntimeContext;
}
interface LmFxRuntimeState extends LmPixiState {
    fx?: LmFxRuntimeLayer[] | null;
    ghostMask?: { readyFrame: number } | null;
    zoomS?: number;
    fxTrimAt?: number;
    mbRing?: LmPixiFxBatch | null;
    text?: boolean;
}
type LmFxBuildState = LmFxRuntimeState & LmPixiFxBatchState & {
    layers: Record<LmPixiInitLayer, LmPixiInitContainer>;
    parts: LmPixiWorldNode[];
};
/* B22: ghost mask raster/GPU state separation and specialized FX owner contracts. */
type LmGhostCanvas = HTMLCanvasElement & { _lmCtx?: CanvasRenderingContext2D | null; _lmDrawn?: number };
interface LmGhostRasterState {
    gpu?: false;
    readyFrame: number;
    fbCanvas: LmGhostCanvas | null;
}
type LmGhostUniformGroup = LmPixiWorldUniformGroup<Record<string, Float32Array | number>>;
type LmGhostRenderTarget = import('pixi.js').Texture;
type LmGhostShader = LmPixiWorldShader;
type LmGhostMeshNode = LmPixiWorldMesh;
interface LmGhostGpuState extends Omit<LmPixiGhostOwned, 'maskB' | 'hMesh' | 'fMesh' | 'maskRT' | 'hRT' | 'fbCanvas' | 'hProg' | 'fProg'> {
    gpu: true;
    readyFrame: number;
    maskRT: LmGhostRenderTarget | null;
    hRT: LmGhostRenderTarget | null;
    fbCanvas: LmGhostCanvas | null;
    rect: Float64Array;
    maskB: LmPixiFxBatch & { mesh: LmGhostMeshNode; geom: LmPixiWorldGeometry; buf: LmPixiDestroyable };
    maskU: LmGhostUniformGroup;
    hU: LmGhostUniformGroup;
    fU: LmGhostUniformGroup;
    hProg: LmPixiWorldProgram & LmPixiDestroyable;
    fProg: LmPixiWorldProgram & LmPixiDestroyable;
    hMesh: LmGhostMeshNode;
    fMesh: LmGhostMeshNode;
    maskContainer: LmPixiInitContainer;
    hContainer: LmPixiInitContainer;
}
type LmGhostMaskState = LmGhostRasterState | LmGhostGpuState;
interface LmFxGhostState extends LmPixiState {
    fx?: LmFxRuntimeLayer[] | null;
    fxQuad?: LmPixiWorldBuffer<Float32Array> | null;
    fxProg?: Record<Exclude<LmPixiFxKind, 'sphere' | 'spherePic'>, LmPixiWorldProgram> | null;
    fxView?: unknown;
    fxViewF?: unknown;
    renderer: LmPixiInitRenderer | null;
    gl?: WebGL2RenderingContext | null;
    ghostMask?: LmGhostMaskState | null;
    mbRing?: LmPixiFxBatch | null;
    ringOne?: (LmPixiTextBaseRun & { n: number })[] | null;
    ringOneN?: number;
    ring1Sh?: LmPixiTextShader[] | null;
    textPool?: LmPixiWorldContainer | null;
}
interface LmRemovedRequest {
    index: number;
    virus: boolean;
    polyFill: boolean;
    polyStroke: boolean;
    glow: LmRemovedShadowSpec | null;
    physical: number;
    color: string;
    skin: boolean;
    special: boolean;
    pictureGlow: number[] | null;
    radius: number;
    mark: boolean;
    polygonFillShadow?: LmPolygonShadowPlan | null;
    polygonStrokeShadow?: LmPolygonShadowPlan | null;
    volumetric?: boolean;
}
/* B23/B24: removed-virus polygon fill/stroke shadow planning and slot reservation. */
type LmPolygonShadowKind = 'fill' | 'stroke';
interface LmPolygonShadowPlan {
    kind: LmPolygonShadowKind;
    spec: LmRemovedShadowSpec;
    width: number;
    miter: number;
    sigma: number;
    rad: number;
    pad: number;
    dpr: number;
    ydpr: number;
    cost: number;
}
interface LmPolygonShadowPairPlan {
    fill: LmPolygonShadowPlan | null;
    stroke: LmPolygonShadowPlan | null;
    count: number;
    pixels: number;
}
interface LmPolygonShadowSlot {
    h: LmFxGlowPass;
    v: LmFxGlowPass;
    filters: LmFxFilter[];
}
interface LmPolygonShadowReserve {
    shape: LmFxGraphic;
    slot: LmPolygonShadowSlot;
    filters: LmFxFilter[];
    plan: LmPolygonShadowPlan;
}
interface LmRemovedSphereSlot {
    mesh: LmPixiWorldMesh;
    u: LmPixiWorldUniformGroup<{ u_center: Float32Array; u_q: Float32Array; u_uvScale: Float32Array; u_radius: number; u_alpha: number }>;
}
interface LmRemovedSphereOwner extends LmGlLinkSet {
    prog: LmPixiWorldProgram;
    slots: LmRemovedSphereSlot[];
    used: number;
    polled: number;
}
interface LmRemovedVirusUniforms {
    u_virusPhase: number;
    u_center: Float32Array;
    u_radius: number;
    u_fill: Float32Array;
    u_stroke: Float32Array;
    u_glow: Float32Array;
    u_virusStrokeWidth: number;
    u_virusSpikesEnabled: number;
    u_virusSpikesRatio: number;
    u_virusSpikesSize: number;
    u_virusGlowEnabled: number;
    u_virusGlowSize: number;
    u_glowShift: Float32Array;
}
interface LmRemovedVirusSlot {
    fillMesh: LmPixiWorldMesh;
    strokeMesh: LmPixiWorldMesh;
    u: LmPixiWorldUniformGroup<LmRemovedVirusUniforms>;
    geom?: LmPixiWorldGeometry;
    fillSh?: LmPixiWorldShader;
    strokeSh?: LmPixiWorldShader;
}
interface LmRemovedVirusOwner extends LmGlLinkSet {
    prog: LmPixiWorldProgram;
    pass0: LmPixiWorldUniformGroup<{ u_pass: number }>;
    pass1: LmPixiWorldUniformGroup<{ u_pass: number }>;
    slots: (LmRemovedVirusSlot | undefined)[];
    used: number;
    polled: number;
}
interface LmRemovedLook {
    sphereSkin?: LmRemovedSphereSlot;
    virusVolumetric?: LmRemovedVirusSlot | null;
    key: string | null;
    node: LmSkinPic | null;
    fallback: boolean;
    skinPrepared: boolean;
    skinSprite: LmFxSprite | null;
    badge: LmSkinPic | null;
    badgeSprite: LmFxSprite | null;
    mark: HTMLImageElement | null;
    markSprite: LmFxSprite | null;
    virus?: boolean;
    glow?: LmRemovedShadowSpec | null;
    virusFill?: LmFxGraphic | null;
    virusStroke?: LmFxGraphic | null;
    polygonFillShadow?: LmPolygonShadowReserve | null;
    polygonShadow?: LmPolygonShadowReserve | null;
    skinMask?: LmFxGraphic | null;
    video?: LmFxVideo;
    videoSprite?: LmFxSprite | null;
    videoMask?: LmFxGraphic | null;
    skinGlow?: LmFxPictureGlow | null;
    videoGlow?: LmFxPictureGlow | null;
    badgeGlow?: LmFxPictureGlow | null;
    markGlow?: LmFxPictureGlow | null;
    special?: Map<string, LmFxSpecialPicture> | null;
}
interface LmPixiCtx2D extends CanvasRenderingContext2D {
    m?: ArrayLike<number>;
    _clip?: boolean;
    _dash?: number[];
    L?: LmFxPictureLayer;
    _removedRequests?: LmRemovedRequest[];
    _removedLooks?: Map<LmCell, LmRemovedLook>;
    _removedShadow?: LmRemovedShadowSpec | null;
    _removedTint?: LmRemovedTint | null;
    _lmWaveStroke?: (x: number, y: number, r: number, width: number, g0: number, g1: number, c0: number[], c1: number[]) => void;
    _lmDangerRect?: (x: number, y: number, r: number, minX: number, minY: number, w: number, h: number, color: string, alpha: number) => void;
    _lmBorderStroke?: () => boolean;
    _lmBorderShadow?: (x0: number, y0: number, x1: number, y1: number) => boolean;
    _lmGhostFill?: () => boolean;
    _lmRemovedBody?: (x: number, y: number, r: number, color: string, fallbackGradient: boolean, cell?: LmCell) => boolean;
    _lmDeathParticle3d?: (x: number, y: number, r: number, color: string, spawnFlash?: boolean) => boolean;
    _lmRemovedVirusFill?: (cell: LmCell) => boolean;
    _lmRemovedVirusStroke?: (cell: LmCell) => void;
    _lmRemovedContour?: (x: number, y: number, r: number, width: number, color: string) => boolean;
    _lmRemovedBand?: (x: number, y: number, r: number, color: string) => boolean;
    _lmRemovedSkinLook?: (cell: LmCell) => { key: string | null; node: LmSkinPic | null; fallback: boolean; badge: LmSkinPic | null } | null;
    _lmRemovedPictureDraw?: (cell: LmCell, img: CanvasImageSource, x: number, y: number, w: number, h: number, kind: "skin" | "badge" | "mark") => boolean;
    _lmRemovedVideoDraw?: (cell: LmCell, video: HTMLVideoElement, x: number, y: number, r: number, sx: number, sy: number) => boolean;
    _lmRemovedSpecialDraw?: (cell: LmCell, name: string, img: LmSkinPic, x: number, y: number, w: number, h: number) => boolean;
    _lmRemovedSkinDraw?: (cell: LmCell, node: LmSkinPic, x: number, y: number, r: number) => boolean;
    _lmRemovedDone?: () => void;
}
/* A cell (LmCell): core.d.ts and the constructor of engine/core/world/cell-model.js */
/* a compareCells cache record (LM.biggerCellsCache ...: { x, y, targetX, targetY, size } of its cell,
 * pooled): the threat level lmDlThreatLevel judged with the observed speeds followed LM_THR_HORIZON ms
 * (0-2; 0 when not judged) and the trust of a speed that brings it into split reach (0: static,
 * unknown or moving away). The ring and bubble lists hold these records. */
interface LmThreatRec {
    x: number;
    y: number;
    size: number;
    threatLevel?: number;
    motionConfidence?: number;
}
/* what the helper rings and bubbles draw (x, y, size): a cell, or a pooled record of the threat ring
 * caches (player-metrics.js, LmThreatCache) */
type LmRingPoint = LmCell | (LmThreatRec & { targetX: number; targetY: number });
/* a point getLegendWorldMapRenderPoint / getLegendWorldAttachedRenderPoint fills (render-el-map.js) */
interface LmElMapPoint {
    x: number;
    y: number;
    localScale?: number;
    weight?: number;
}
/* one Expanding Land map-edge debris particle (render-el-map.js spawnLegendWorldMapDebris) */
interface LmElDebris {
    x: number; y: number; vx: number; vy: number;
    life: number; decay: number; size: number;
    r: number; g: number; b: number;
}
/* the Expanding Land map deformation state (render-el-map.js _elMapDeform) */
interface LmElMapDeform {
    lastFrameTime: number; lastMapSize: number; filteredVelocity: number;
    strain: number; strainVelocity: number; targetStrain: number;
    wavePhase: number; waveEnergy: number;
    /* 0 normal, 1 expansion, 2 contraction warning, 3 contraction danger, 4 shrinking */
    phase: number;
    /* +1 expanding, -1 contracting, 0 settled */
    direction: number;
    visible: boolean;
    joinTriggered: boolean;
    joinDebrisPending: number; joinDebrisDirection: number; joinDebrisStrength: number;
    centerX: number; centerY: number; halfW: number; halfH: number;
    debrisCarry: number;
}
interface LmSpawnPointIdentity {
    slot: number;
    source: number;
    slotEpoch: number;
    socketGeneration: number;
    life: number;
}
interface LmSpawnPoint extends LmSpawnPointIdentity {
    x: number;
    y: number;
    color: string;
}
interface LmSpawnPendingState extends LmSpawnPointIdentity {
    isEl: boolean;
    pendingAt: number;
    rawX?: number | undefined;
    rawY?: number | undefined;
    rawColor?: string | undefined;
}
interface LmSpawnEffectOptions {
    slot?: number | undefined;
    source?: number | undefined;
    slotEpoch?: number | undefined;
    socketGeneration?: number | undefined;
    life?: number | undefined;
    numRays?: number | undefined;
    duration?: number | undefined;
    el?: boolean | undefined;
    practiceOrReplay?: boolean | undefined;
}
interface LmSpawnBurstRenderOpts {
    numRays?: number | undefined;
    duration?: number | undefined;
    el?: boolean | undefined;
}
interface LmSpawnEffectController {
    readonly duration: number;
    readonly numRays: number;
    readonly maxEffects: number;
    readonly pendingMaxAge: number;
    spawn(p: LmSpawnPoint, enabled: boolean, now?: number, opts?: LmSpawnBurstRenderOpts): boolean;
    spawnManual(worldX: number, worldY: number, color?: string, now?: number, opts?: LmSpawnBurstRenderOpts): LmSpawnEffect;
    setPending(p: LmSpawnPointIdentity & { isEl?: boolean; rawX?: number | undefined; rawY?: number | undefined; rawColor?: string | undefined }, now?: number): boolean;
    getPending(slot: number, now?: number): LmSpawnPendingState | null;
    clearPending(slot: number, match?: Partial<LmSpawnPointIdentity>): boolean;
    clearPendingAll(): void;
    prune(now?: number): void;
    hasActive(now?: number): boolean;
    getEffects(): readonly LmSpawnEffect[];
    draw(paint: (fx: LmSpawnEffect, t: number) => void, now?: number): void;
    rotate(transform: (x: number, y: number) => { x: number; y: number }): void;
    reset(): void;
}
/* the spawn burst (render-el-map.js _spawnEffect / _spawnEffects); el: Expanding Land's own
 * burst, whose first frame also ends that server's death cinematic */
interface LmSpawnEffect {
    active: boolean; startTime: number; x: number; y: number;
    color: string; duration: number; numRays: number;
    el?: boolean;
    slot?: number; source?: number; slotEpoch?: number; socketGeneration?: number; life?: number;
    glow?: boolean;
}

/* settings/theme-presets.js: the Expanding Land death cinematic (null: none); LmElDeathVisual is
 * typed in config.d.ts */
declare var _elDeathVisual: LmElDeathVisual | null;
/* LM.mapEvent (world/world-state.js; opcode 200, packet-dispatcher.js) */
interface LmElMapEvent {
    active: boolean;
    phase: number;
    currentSize: number;
    targetSize: number;
    centerX: number;
    centerY: number;
    /* the transition and warning (ms), when it started (Date.now()) and the border before the
     * resize (map-event.js) */
    transitionDuration: number;
    warningDuration: number;
    startTime: number;
    prevMinX: number;
    prevMinY: number;
    prevMaxX: number;
    prevMaxY: number;
}

/* ---- WebGL helpers shared by the render files ---- */
/* render-pixi-gl.js _lmGlLinkProgram, handed to the init functions as createAndLinkProgram */
type LmGlLinkProgram = (gl: WebGL2RenderingContext, vsSource: string, fsSource: string, label?: string, throws?: boolean) => WebGLProgram | null;
/* the program cache of the PixiJS raw context (render-scene-gate.js _lmGlSt); undefined: not known yet */
interface LmGlState {
    gl: WebGL2RenderingContext;
    prog: WebGLProgram | null | undefined;
}
/* multibox/mb-camera-hud.js lmMultiboxRing: the ring of the player you control (one reused object) */
interface LmMbRing {
    player: PlayerSlotId;
    color: string;
    width: number;
}
/* ---- the text texture cache (render-pixi-shape-pack.js / render-pixi-label-atlas.js) ---- */
/* the last key of getOrCreateTextTexture, kept by the caller (null text / font / fill: an empty
 * memo that matches no text yet) */
interface LmTextMemo {
    text: string | null; font: string | null; fill: string | null; stroke: string | null; sw: number; key: string;
    /* the font revision of key (window._lmFontRev) */
    rev?: number;
    /* the raster font size of key (a nick memo, _lmNickTexture; 0: not known) */
    px?: number;
}
/* an image or canvas drawn as a mark (_lmGlMarkQuad): the mod keeps its cache keys on it */
type LmMarkSource = (HTMLImageElement | (HTMLCanvasElement & { naturalWidth?: undefined; naturalHeight?: undefined; src?: undefined; crossOrigin?: undefined })) & {
    currentSrc?: string | undefined; readyState?: number | undefined; videoWidth?: number | undefined; videoHeight?: number | undefined; complete?: boolean | undefined;
    _lmDrawn?: number; _lmMkKey?: string; _lmMkId?: number; _lmMkV?: number; _lmMkU?: string; _lmMkW?: number; _lmMkH?: number;
    _lmCl?: boolean; _lmClV?: number; _lmClU?: string; _lmClW?: number; _lmClH?: number; _lmCircle?: boolean; _failed?: boolean;
    /* a game skin canvas: the picture it was drawn from (_lmBuildSkinRaster; _lmMkClean asks that picture) */
    _lmVariant?: LmSkinVariant | undefined;
};
/* one label / mark texture: its own texture (tex) or a slot of the label atlas */
interface LmTextEntry {
    tex: WebGLTexture | null;
    slot: LmAtlasSlot | null;
    atlas?: LmTextAtlas;
    w: number;
    h: number;
    bytes: number;
    frame: number;
    lastUsed?: number;
    premul?: boolean;
    pxSrc?: LmPixiSource | null;
    pxGen?: number;
    pxW?: number;
    pxH?: number;
    pxPinned?: number;
    /* the last adoption that found no slot (_lmTextAdopt): its atlas, its free serial, the size
     * and the page limit then; not tried again while all are the same */
    _lmAdoptFailAtlas?: LmTextAtlas | null; _lmAdoptFailFreed?: number;
    _lmAdoptFailW?: number; _lmAdoptFailH?: number; _lmAdoptFailMax?: number;
}
/* a mass label texture (_lmMassTex, by cell) */
interface LmMassEntry extends LmTextEntry {
    txt: string; style: string; at: number; due: number;
}
/* one character of the mass glyph atlas (_lmMassGlyph): its advance width in raster pixels,
 * its fill raster and (a stroked style) its stroke raster, current in text frame at */
interface LmMassGlyph {
    ch: string; adv: number; at: number;
    fill: LmTextEntry | null; line: LmTextEntry | null; both?: LmTextEntry | null;
    fillKey: string; lineKey: string; bothKey?: string;
}
/* the mass glyphs of one font, colours, stroke and font revision; sep: stroke rasters apart
 * from the fills; g: by character code */
interface LmMassGlyphSet {
    font: string; fill: string; stroke: string | null; sw: number; rev: number; sep: boolean;
    g: (LmMassGlyph | undefined)[];
}
/* app/app-helpers.js lmTextAtlasNew / lmTextAtlasAlloc: the shelf allocator of the atlas pages */
interface LmAtlasShelf { y: number; h: number; used: number; free: number[]; }
interface LmAtlasPage { top: number; shelves: LmAtlasShelf[]; }
interface LmAtlasAlloc { w: number; h: number; maxPages: number; pages: LmAtlasPage[]; freed: number; }
interface LmAtlasSlot { page: number; x: number; y: number; cw: number; h: number; shelf: LmAtlasShelf; freed?: boolean; }
/* one texture array of the atlas (pages start .. start + n - 1) */
interface LmTextAtlasBank {
    tex: WebGLTexture | null; start: number; n: number; idle: number;
    sync: WebGLSync | null; due: number;
    /* the PixiJS texture array source that holds tex (render-pixi-text.js) */
    src?: { destroy(): void } | null;
}
/* the label atlas of one context (render-pixi-label-atlas.js _lmTextAtlasGet) */
interface LmTextAtlas {
    gl: WebGL2RenderingContext;
    banks: LmTextAtlasBank[];
    /* per page: bank * 4096 + page in the bank */
    code: number[];
    layers: number; w: number; h: number;
    alloc: LmAtlasAlloc;
    reclaimFrame: number; adoptFrame: number; adoptN: number;
    unsure?: boolean;
    walkFrame?: number; walkLeftC?: number; walkLeftM?: number;
    /* the size and alloc.freed of the reclaim that found nothing in frame reclaimFrame */
    reclaimW?: number; reclaimH?: number; reclaimFreed?: number;
    /* the map each walk belongs to (glTextCache / _lmMassTex), compared by identity only */
    walkCache?: Iterator<[unknown, LmTextEntry]> | null; walkCacheMap?: Map<unknown, LmTextEntry>;
    walkMass?: Iterator<[unknown, LmTextEntry]> | null; walkMassMap?: Map<unknown, LmTextEntry>;
    upTex?: WebGLTexture | null; upFb?: WebGLFramebuffer | null;
    upUnpremul?: { preTex?: WebGLTexture | null | undefined; preW?: number | undefined; preH?: number | undefined; unpremulOk?: boolean | undefined; unpremulFb?: WebGLFramebuffer | null | undefined; unpremulTex?: WebGLTexture | null | undefined } | null;
    /* the staging canvas of the text pass (_lmTextStageAt); null: no 2D context for it */
    stage?: LmTextStage | null;
}
/* labels drawn on the staging canvas, uploaded together by _lmTextStageFlush: the shelf cursor
 * (x, y, rowH), the width in use (w), labels drawn since the last flush (n), the slots they go
 * to (list) and the flush time per label so far (cost, ms) */
interface LmTextStage {
    canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D;
    tex: WebGLTexture | null; fb: WebGLFramebuffer | null;
    preTex?: WebGLTexture | null | undefined; preW?: number | undefined; preH?: number | undefined; unpremulOk?: boolean | undefined; unpremulFb?: WebGLFramebuffer | null | undefined; unpremulTex?: WebGLTexture | null | undefined;
    x: number; y: number; rowH: number; w: number; n: number;
    list: { slot: LmAtlasSlot | null; ownTex?: WebGLTexture | null; ownEntry?: LmTextEntry | null; x: number; y: number; w: number; h: number }[];
    cost: number;
}

/* ---- page globals the render files use by their bare name ---- */
/* multibox/mb-camera-hud.js (checked): LM_MB_RING_DEFAULT_COLORS, lmMbSlotColor, lmMultiboxRing and
 * lmMultiboxRingPlayer are typed by its JSDoc */
/* boot/runtime-globals.js: the split reach of the indicators (a ring of radius r * mult + offset);
 * the ring batches take its (offset, mult) pairs */
interface LmPhysicsRules {
    SPLIT_DISTANCE: number; TWO_SPLIT_DISTANCE: number;
    SINGLE_SPLIT_MULT: number; QUICK_DOUBLE_SPLIT_MULT: number; SLOW_DOUBLE_SPLIT_MULT: number; TRIPLE_SPLIT_MULT: number;
    singleSplitReach(r: number): number; quickDoubleSplitReach(r: number): number;
    slowDoubleSplitReach(r: number): number; tripleSplitReach(r: number): number;
}
declare var lmPhysicsRules: LmPhysicsRules;
/* app/app-helpers.js */
/* Navigator.deviceMemory (GB), Chromium only */
interface Navigator { readonly deviceMemory?: number; }
/* ---- the GPU food (render-pixi-land-pack.js) ---- */
/* a pellet list as flat arrays (_lmFoodFlat): position, radius and colour group per pellet, made
 * again when the list, its pellet box revision or the food settings change (ok: made) */
interface LmFoodFlat {
    ver: number;
    ok?: boolean;
    arr?: ArrayLike<LmCell | null | undefined> | null;
    len?: number; rev?: number; rb?: boolean; fs?: number; fc?: string;
    px?: Float64Array; py?: Float64Array; pr?: Float32Array; pg?: Int32Array;
    /* colour -> group, and each group's [r, g, b, alpha] */
    map?: Map<string, number>;
    cols?: number[][];
    n?: number;
    /* a colour of alpha < 1 among cols (the instances have alpha 1: _lmPixiFoodRuns) */
    tr?: boolean;
    visibleOnly?: boolean;
    bx0?: number; by0?: number; bx1?: number; by1?: number;
    /* an unboxed flatten (LM.food): the extrema of its drawn pellets (+/-Infinity: none); NaN for a boxed list */
    fullX0?: number; fullY0?: number; fullX1?: number; fullY1?: number;
}
/* the instances of one food list in the cull box x0..x1, y0..y1 (_lmFoodInst / _lmFoodFill): a
 * PixiJS food mesh slot (render-pixi-world.js) */
interface LmFoodInstSlot {
    ver: number; n: number;
    data: Float32Array | null;
    x0?: number; y0?: number; x1?: number; y1?: number;
    cnt?: Int32Array; at?: Int32Array; ord?: Int32Array;
    /* the colours in the box (ord, cnt); 0: one colour */
    gk?: number;
}
/* multibox/mb-food-dedup.js (checked): the pellets of every connection drawn once (_lmFood, its
 * entries LmFoodEntry: food.d.ts), LM_FOOD_TOL and LM.food's pellet box _lmFoodBox are typed by its JSDoc */
/* rooms/private-rooms.js: the map border colour (#rrggbb, rainbow borders cycle) */
/* an LmFoodFlat that _lmFoodFlat made (ok) */
interface LmFoodFlatOk extends LmFoodFlat {
    px: Float64Array; py: Float64Array; pr: Float32Array; pg: Int32Array;
    map: Map<string, number>; cols: number[][]; n: number;
    fullX0: number; fullY0: number; fullX1: number; fullY1: number;
}
/* the stand-in 2D context the GL marks are drawn with (render-pixi-label-atlas.js _lmMarkCtxMake): only
 * save / restore / drawImage, each drawImage a quad at depth z (dx, dy: the moved cell centre) */
interface LmMarkCtx {
    globalAlpha: number; dx: number; dy: number; z: number; filter: string;
    /* check each image (filter, taint) and note a failure in _lmMkFail */
    chk: boolean;
    /* the cell whose badge is being drawn: printed on its ball in 3D */
    cell: LmCell | null;
    _sn: number; _sa: number[]; _sf: string[];
    save(): void;
    restore(): void;
    drawImage(img: LmMarkSource, x: number, y: number, w?: number, h?: number): void;
}
/* what drawTeammatesInd draws on: a 2D context or the GL mark context */
interface LmDrawImageCtx {
    drawImage(img: HTMLImageElement, x: number, y: number, w?: number, h?: number): void;
}
/* settings/theme-presets.js */
declare var _EAT_PULSE_DURATION: number;
declare var _EAT_PULSE_MAGNITUDE: number;
/* agar-config/agar-actions.js: special effect source by nick */
declare var SpecialEffectPlayers: Record<string, string | null>;
/* render-scene-gate.js GLW: why WebGL did not draw a frame */
/* the PixiJS renderer (render-pixi-*.js): its objects are typed by the pixi.js declarations of the
 * vendored bundle (pixi-global.d.ts; the bundle itself stays lazy, L.load('pixi')) */
/* a PixiJS texture source as LM code holds it */
type LmPixiSource = import('pixi.js').TextureSource;
type LmFxVideo = HTMLVideoElement & Pick<LmMarkSource,
    '_lmDrawn' | '_lmCl' | '_lmClV' | '_lmClU' | '_lmClW' | '_lmClH' | '_failed'> &
    { naturalWidth?: never; naturalHeight?: never; complete?: never; _lmVariant?: undefined };
type LmFxPicture = LmMarkSource | LmFxVideo;
interface LmFxVideoClock { presented: boolean; serial: number; epoch: number }
/* quality: a video's net playback count (_lmPixiVideoQuality; null unknown), as the live video layer reads it */
interface LmFxFrameVersion { kind: 'canvas' | 'decoded' | 'time'; stamp: number; clock: LmFxVideoClock | null; epoch: number; quality?: number | null }
/* PixiJS 8.23 keeps no destroyed flag on a GlProgram or a Filter (a Shader's is _destroyed and
 * Shader.destroy returns when it is set), so LM keeps no destroyed guard on them */
type LmFxProgram = import('pixi.js').GlProgram;
type LmFxFilter = import('pixi.js').Filter;
type LmFxAlphaFilter = import('pixi.js').AlphaFilter;
type LmFxUniformGroup<K extends string> = LmPixiWorldUniformGroup<Record<K, Float32Array>>;
type LmFxImageSource = import('pixi.js').ImageSource;
type LmFxTexture = import('pixi.js').Texture;
/* a picture's Sprite, or the TilingSprite of a pattern (its tileScale tells them apart) */
type LmFxSprite = (import('pixi.js').Sprite & { tileScale?: undefined; tilePosition?: undefined }) | import('pixi.js').TilingSprite;
/* a virus's Graphics with its AlphaFilter and filter list kept on it (render-2d-pixi-removed.js) */
type LmFxGraphic = import('pixi.js').Graphics & { _lmVirusAlpha?: LmFxAlphaFilter | null; _lmVirusFilters?: LmFxFilter[] | null };
interface LmFxTextureEntry {
    tex: LmFxTexture; src: LmFxImageSource; w: number; h: number; v: number; u: string; tile: boolean; at: number;
    vc?: LmFxVideoClock | null | undefined; vk?: LmFxFrameVersion['kind'] | undefined; ve?: number | undefined;
    vq?: number | null | undefined;
}
interface LmFxPictureLayer { sprites: LmFxSprite[]; tiles: LmFxSprite[]; spriteN: number; tileN: number; virusGraphics?: LmFxGraphic[]; virusGraphicN?: number }
/* O3: Cell.paint's replay colour filter (its CSS), its 3x3 matrix on straight RGB and the picture filter */
interface LmRemovedTint { css: string; m: number[]; filters: LmFxFilter[] | null }
interface LmFxHue { program: LmFxProgram; filter: LmFxFilter; uniforms: LmFxUniformGroup<'uHueR' | 'uHueG' | 'uHueB'>; filters: LmFxFilter[]; frame: number | undefined; key: string }
interface LmFxGlowPass { filter: LmFxFilter; uniforms: LmFxUniformGroup<'uAxis' | 'uGlowColor' | 'uKernel'> }
interface LmFxGlowSlot extends LmFxGlowPass { key: string; filters: LmFxFilter[] }
interface LmFxGlow {
    program: LmFxProgram;
    h: LmFxGlowPass;
    slots: LmFxGlowSlot[];
    frame: number | undefined;
    n: number;
    polySlots?: LmPolygonShadowSlot[] | null;
    polyN?: number;
    polyFrame?: number | undefined;
}
interface LmFxEffectBudget { n: number; pixels: number; glows?: number; glowPixels?: number }
interface LmFxPictureGlow { sp: LmFxSprite; filters: LmFxFilter[] }
interface LmFxSpecialPicture { img: LmFxPicture; sp: LmFxSprite; filter: string; hue: LmFxFilter[] | null; glow: LmFxPictureGlow | null }
interface LmFxPreviewStyle { globalAlpha: number; filter: string; save(): void; restore(): void }
type LmFxPreviewDraw = (this: LmCell, style: LmFxPreviewStyle, radius: number, preview: (name: string | null, img: LmFxPicture | null | undefined, w: number, h: number, filter: string) => void) => void;
/* EXT_disjoint_timer_query_webgl2 (not in this TypeScript's lib.dom): the constants used (render-pixi-gl.js) */
interface LmTimerQueryExt { readonly TIME_ELAPSED_EXT: number; readonly GPU_DISJOINT_EXT: number; }
/* one PixiJS state's GPU timer queries (115 P22, render-pixi-gl.js _lmTimerBegin): the context generation
 * (_lmGlGen) and extension they were made for, one query per clientProfiler.gpu ring slot (made at its
 * first use, then reused), own: a bit per slot its query holds, the open slot (-1 none), the frame last polled */
interface LmGpuTimerState { gen: number; ext: LmTimerQueryExt | null; q: (WebGLQuery | null)[]; own: number; open: number; polledF: number; sn: number[]; }
interface LmPixiState {
    zoomStill?: boolean;
    /* the pool a mirror finish is committing into (_lmPixiMirrorFinish); _lmPxRestart of it meanwhile clears it */
    mirrorPool?: unknown;
    textTo?: LmPixiTextTarget | null;
    textOwner?: LmFxTextOwner | null;
    state: 'idle' | 'loading' | 'made' | 'adopting' | 'ready' | 'failed' | 'off';
    canvas: HTMLCanvasElement;
    lost: boolean;
    renderer: unknown;
    food?: unknown;
    prepareErr?: number;
    /* frames _lmPixiPresent submitted: drawRender.render's witness of a submitted frame (D-14) */
    frames?: number;
    initContext?: WebGL2RenderingContext | null;
    frameN?: number;
    fxMiss?: number;
    fxMissWhy?: string;
    /** opt-in count of each reason fxMiss counted (set to {} by a diagnostic; null or absent: off) */
    fxMissBy?: Record<string, number> | null;
    /* O1: features drawn whole by Canvas2D after a miss (_lmPixiFeature); of them on #canvas itself */
    fxRouted?: number; fxBridge?: number;
    fxOk?: boolean;
    fxProg?: Partial<Record<string, unknown>> | null;
    bigTex?: Map<LmFxPicture, LmFxTextureEntry | number> | null;
    bigTexAt?: number;
    bigTexRetire?: LmFxTexture[] | null;
    removedTex?: Map<LmFxPicture, number> | null;
    removedTexBytes?: number;
    removedSphere?: LmRemovedSphereOwner | null;
    removedSphereBad?: number | undefined;
    removedVirus?: LmRemovedVirusOwner | null;
    removedVirusBad?: number | undefined;
    removedHue?: LmFxHue | null;
    removedReplay?: LmFxHue | null;
    removedGlow?: LmFxGlow | null;
    specialMaxTextureSize?: number;
    textBadFrame?: number;
    textOwnPreparing?: boolean;
    textOwnN?: number;
    textOwnRetire?: LmPixiSource[] | null;
    textEpochF?: number;
    textEpochError?: unknown;
    videoLayers?: WeakMap<HTMLVideoElement, LmVideoLayerState> | null;
    videoCrop?: Float64Array | null;
    videoScratch?: LmSkinCanvas | null;
    initPending?: boolean;
    /* the WebGL2 context of a WebGL2 backend; its GPU timer queries while clientProfiler.gpu captures (115 P22, render-pixi-gl.js) */
    gl?: WebGL2RenderingContext | null;
    timerQ?: LmGpuTimerState | null;
    /* 2D calls on #canvas this frame (the bridge is uploaded only with some); drawImage calls outside the canvas of cells with the centre off screen (render-frame.js: inkClip, inkOff) */
    ink?: number;
    inkOff?: number;
    inkClip?: boolean;
    /* Anti-aliasing its context was asked for and was given (lmGlAAState) */
    aa?: boolean;
    aaGot?: boolean;
    [k: string]: unknown;
}
/* PixiJS 8 world-renderer types: the vendor classes of pixi-global.d.ts. LM keeps its own typing only
 * where PixiJS is loose: a buffer's typed array, a uniform group's values, a shader's resources. */
type LmPixiWorldFormat = 'float32' | 'float32x2' | 'float32x3' | 'float32x4';
type LmPixiWorldData = Float32Array | Uint32Array;
/* a Buffer whose data is the typed array it was made with (LmPixiApi.Buffer) */
type LmPixiWorldBuffer<T extends LmPixiWorldData> = import('pixi.js').Buffer & { data: T };
type LmPixiWorldAttribute = import('pixi.js').Attribute;
type LmPixiWorldGeometry = import('pixi.js').Geometry;
/* every PixiJS 8 scene node is a Container */
type LmPixiWorldNode = import('pixi.js').Container;
type LmPixiWorldContainer = import('pixi.js').Container;
type LmPixiWorldTexture = import('pixi.js').Texture;
type LmPixiWorldSprite = import('pixi.js').Sprite;
/* a Mesh LM made: it always has its shader (LmPixiApi.Mesh); _lmPxRT: drawn into the grid's render
 * texture (render-pixi-world.js) */
type LmPixiWorldMesh = import('pixi.js').Mesh<import('pixi.js').Geometry, import('pixi.js').Shader> &
    { shader: import('pixi.js').Shader; _lmPxRT?: boolean };
type LmPixiWorldDrawState = import('pixi.js').State;
type LmPixiWorldProgram = import('pixi.js').GlProgram;
type LmPixiWorldShader = import('pixi.js').Shader;
/* a UniformGroup with the value types of its definitions (PixiJS's default type argument is any) */
type LmPixiWorldUniformGroup<U> = import('pixi.js').UniformGroup<{}> & { uniforms: U };
type LmPixiWorldUniformDefs = Record<string, { value: Float32Array | number; type: string; size?: number }>;
type LmPixiWorldUniformValues<D extends LmPixiWorldUniformDefs> = { [K in keyof D]: NonNullable<D[K]>['value'] };
/* window.PIXI as LM uses it: the vendor namespace, four constructors typed closer than PixiJS's own: a
 * Buffer keeps its typed array, a UniformGroup the values of its definitions, a Mesh its shader (LM
 * always gives one), and a RenderContainer's render gets the WebGLRenderer (LM makes RenderContainers
 * only for the raw-GL passes of the WebGL backend) */
type LmPixiApi = Omit<LmPixiNs, 'Buffer' | 'UniformGroup' | 'Mesh' | 'RenderContainer'> & {
    Buffer: new <T extends LmPixiWorldData>(options: { data: T; usage: number }) => LmPixiWorldBuffer<T>;
    UniformGroup: new <D extends LmPixiWorldUniformDefs>(defs: D) => LmPixiWorldUniformGroup<LmPixiWorldUniformValues<D>>;
    Mesh: new (options: { geometry: LmPixiWorldGeometry; shader: LmPixiWorldShader }) => LmPixiWorldMesh;
    RenderContainer: new (options: { render(r: LmPixiRunRenderer): void }) => import('pixi.js').RenderContainer;
};
interface LmPixiWorldView { u_viewCenter: Float32Array; u_viewScale: Float32Array; }
interface LmPixiWorldFoodUniforms extends LmPixiWorldView { u_pad: number; u_px: number; }
interface LmPixiWorldRingUniforms extends LmPixiWorldView { u_lmPad?: number; u_lmVp?: Float32Array; }
interface LmPixiWorldGridUniforms {
    u_viewScale: Float32Array; u_gridPhase: Float32Array; u_gridSpacing: number;
    u_gridScreenSpacing: number; u_gridColor: Float32Array; u_mapBoundsRelative: Float32Array; u_mapCircle: number;
}
interface LmPixiWorldBatch {
    buf: LmPixiWorldBuffer<Float32Array>;
    geom: LmPixiWorldGeometry;
    mesh: LmPixiWorldMesh;
}
/* a list with a translucent colour (_lmPixiFoodRuns): its runs in box, in its mesh's place; a run is
 * one translucent colour's pellets under an AlphaFilter of its alpha, or the opaque colours between */
interface LmPixiWorldFoodRun {
    data: Float32Array; buf: LmPixiWorldBuffer<Float32Array>; geom: LmPixiWorldGeometry; mesh: LmPixiWorldMesh & { shader: LmPixiWorldShader };
    ctr: LmPixiCellContainer; af: LmFxAlphaFilter | null;
}
/* sh0 / sh3 (#222): the mesh's classic shader and its 3D food one (made when first drawn 3D) */
interface LmPixiWorldFoodBatch extends LmPixiWorldBatch { S: LmFoodInstSlot; box?: LmPixiWorldContainer; runs?: LmPixiWorldFoodRun[]; runsOk?: boolean; sh0?: LmPixiWorldShader; sh3?: LmPixiWorldShader; }
interface LmPixiWorldLandBatch extends LmPixiWorldBatch { ib: LmPixiWorldBuffer<Uint32Array>; }
interface LmPixiWorldRingBatch {
    buf: LmPixiWorldBuffer<Float32Array>; data: Float32Array; cap: number;
    geom: LmPixiWorldGeometry; u: LmPixiWorldUniformGroup<LmPixiWorldRingUniforms>; meshes: LmPixiWorldMesh[];
}
/* Built world resources; init and teardown still live in legacy PixiJS
 * modules. Draw entry points retain their existing readiness checks. */
interface LmPixiWorldState extends LmPixiState {
    gl: WebGL2RenderingContext | null;
    renderer: { render(options: { container: LmPixiWorldContainer; target: LmPixiWorldTexture; clear: boolean; clearColor: number[] }): void };
    stage: LmPixiWorldContainer;
    layers: Record<'bg' | 'grid' | 'rings' | 'food' | 'debris', LmPixiWorldContainer>;
    gridGroup: LmPixiWorldContainer; gridRT: LmPixiWorldTexture; gridSprite: LmPixiWorldSprite;
    gridInRT: boolean | null; msaa: boolean; backend: string; gridRTFrames?: number;
    parts: (LmPixiWorldNode & { _lmPxRT?: boolean })[];
    grid: LmPixiWorldMesh; gridU: LmPixiWorldUniformGroup<LmPixiWorldGridUniforms>;
    food: LmPixiWorldFoodBatch[]; foodK?: number; foodProg: LmPixiWorldProgram;
    foodQuad: LmPixiWorldBuffer<Float32Array>; foodU: LmPixiWorldUniformGroup<LmPixiWorldFoodUniforms>;
    /* the translucent runs' uniforms (y flipped: drawn into their filter's texture) and the two
     * shaders of the runs [screen, filter] (_lmPixiFoodRuns) */
    foodUF?: LmPixiWorldUniformGroup<LmPixiWorldFoodUniforms> | null; foodSh?: LmPixiWorldShader[] | null;
    /* #222: the runs' two shaders with the 3D food program */
    foodSh3?: LmPixiWorldShader[] | null;
    ringPad: boolean; ringProg: LmPixiWorldProgram[]; ringQuad: LmPixiWorldBuffer<Float32Array>;
    ringAnn: LmPixiWorldBuffer<Float32Array> | null; ringData: Float32Array;
    ringSegs: LmPixiWorldRingBatch[]; ringN: number; ringPx: number; rings: boolean;
    land: boolean; landProg: LmPixiWorldProgram; landU: LmPixiWorldUniformGroup<LmPixiWorldView>;
    landSegs: LmPixiWorldLandBatch[][]; landN: number[]; landTo: number;
    elFood: LmPixiWorldBatch & { sh0?: LmPixiWorldShader; sh3?: LmPixiWorldShader; sh3FailedGen?: number };
    elFoodU: LmPixiWorldUniformGroup<LmPixiWorldFoodUniforms>;
}
/* Text geometry shares the existing instance arena and world-resource
 * interfaces. Only the members consumed by the text pass are modeled. */
interface LmPixiTextUniforms extends LmPixiWorldView {
    u_res: Float32Array; u_atlasInv: Float32Array; u_alpha: number;
}
type LmPixiTextShader = LmPixiWorldShader;
type LmPixiTextDrawState = LmPixiWorldDrawState;
interface LmPixiTextArena {
    stride: number; data: Float32Array; buf: LmPixiWorldBuffer<Float32Array>;
    geom: LmPixiWorldGeometry; n: number; own: boolean; dirty: boolean;
    indexed?: false; inst: LmPixiInstanceAttr[]; lowFrames: number; lowPeak: number;
    /* a borrowed arena (own false, n 0): the instances its owner packed this frame (_lmPxRunDraw) */
    live?: number;
    /* #222: an instance stream of another buffer (the cell orientations), pointed at each run's first instance too */
    ext?: { buf: LmPixiWorldBuffer<Float32Array>; name: string; size: number; stride: number };
}
interface LmPixiTextBaseRun {
    A: LmPixiTextArena; shader: LmPixiTextShader; state: LmPixiTextDrawState;
    base: number; n: number; rc: LmPixiWorldNode;
}
interface LmPixiTextRun extends LmPixiTextBaseRun { u: LmPixiWorldUniformGroup<LmPixiTextUniforms>; }
interface LmPixiTextTarget {
    into: LmPixiWorldContainer; segs: LmPixiTextRun[]; n: number;
    ownSegs?: LmPixiTextRun[] | null; ownN?: number;
}
interface LmPixiTextState extends LmPixiState {
    renderer: {
        texture: { getGlSource(src: LmPixiSource): { texture: WebGLTexture | null } };
        resetState(): void;
    };
    layers: { text: LmPixiWorldContainer };
    text: boolean; rawGl: boolean; textProg: LmPixiWorldProgram; textOwnProg: LmPixiWorldProgram;
    textQuad: LmPixiWorldBuffer<Float32Array>; textNone: LmPixiSource;
    textSegs: LmPixiTextRun[]; textN: number; textPool: LmPixiWorldContainer;
    textOwnSegs: LmPixiTextRun[] | null; textOwnData?: Float32Array | null;
    textTo?: LmPixiTextTarget | null; textOwner?: LmFxTextOwner | null;
    ringOneN: number;
}
/* Shared Pixi cell geometry and resource contracts. */
type LmPixiCellShader = LmPixiWorldShader;
type LmPixiCellMesh = LmPixiWorldMesh;
interface LmPixiCellUniforms extends LmPixiWorldView {
    u_virusExtraRadius: number; u_contour: Float32Array; u_virusStrokeWidth: number;
    u_virusSpikesEnabled: number; u_virusSpikesRatio: number; u_virusSpikesSize: number;
    u_virusGlowEnabled: number; u_virusGlowSize: number; u_virusGlowColor: Float32Array;
}
interface LmPixiSlotContext extends CanvasRenderingContext2D { _lmPxSlot: boolean; _lmPxOx: number; _lmPxOy: number }
type LmPixiSlotSource = import('pixi.js').CanvasSource;
type LmPixiSlotTexture = import('pixi.js').Texture;
type LmPixiSlotSprite = import('pixi.js').Sprite;
interface LmPixiRasterSlot {
    canvas: HTMLCanvasElement | null; ctx: LmPixiSlotContext | null; src: LmPixiSlotSource | null;
    sprite: LmPixiSlotSprite | null; cw: number; ch: number; uw: number; uh: number;
    lastF?: number; paintF?: number; lowFrame?: number; bodyAcquireF?: number; nativeBodyF?: number;
    suffixBarrierF?: number; // _glSkinFrame of irreversible raster barrier
    used?: boolean; ox?: number; oy?: number;
}
/* a virus's cell shadow and glow as Canvas2D draws them, side x side device pixels, the shadow's
 * centre at lx, ly (_lmPixiVirusShadowPic); f: the frame it was last used */
interface LmPixiVirusShadowPic {
    key: string; canvas: HTMLCanvasElement; src: LmPixiSlotSource; tex: LmPixiSlotTexture;
    side: number; lx: number; ly: number; f: number;
}
type LmPixiReplayArea = import('pixi.js').Rectangle;
type LmPixiCellContainer = LmPixiWorldContainer;
/* the write side of a container's filterArea where LM clears it: PixiJS's own FilterEffect starts it at
 * null and only tests it, but declares an optional Rectangle (a clear asserts this view) */
type LmPixiFilterAreaSlot = { filterArea: LmPixiReplayArea | null | undefined };
interface LmPixiIndexedArena { indexed: true; geom: LmPixiWorldGeometry }
interface LmPixiCellRun<A = LmPixiTextArena> {
    A: A; shader: LmPixiCellShader; state: LmPixiTextDrawState;
    base: number; n: number; rc: LmPixiWorldNode;
}
interface LmPixiJellyBatch {
    mesh: LmPixiCellMesh; geom: LmPixiWorldGeometry;
    vb: LmPixiWorldBuffer<Float32Array>; ib: LmPixiWorldBuffer<Uint32Array>;
    /* #222: the fill's orientation stream (named only by the 3D fill program; null for the bands) */
    ori: LmPixiWorldBuffer<Float32Array> | null;
}
interface LmPixiBodyRuns { body: LmPixiCellRun; glow: LmPixiCellRun }
interface LmPixiJellyRuns { fill: LmPixiCellRun<LmPixiIndexedArena>; band: LmPixiCellRun<LmPixiIndexedArena> }
/* the frame's cell shadow values (_lmPixiShadowParams) of the ordered runs and the depth tested shadow
 * pass; sv: _lmPixiShadowDisc's out (x, y, radius, inner radius, reach, alpha); vb: the last virus
 * shadow picture's box (_lmPixiVirusShadowPic) */
interface LmPixiShadowParams {
    jelly?: boolean; px: number; sh: boolean; fo?: boolean; ring: boolean; shC: number[] | null;
    shBlur: number; shOx: number; shOy: number; sv?: Float64Array; vb?: Float64Array;
}
/* #233: the depth tested shadow and glow pass of a normal frame (_lmPixiShadowPass): its soft discs
 * (14 floats each, n of them), the virus picture quads (qn used) and their program, the multibox ring
 * read back (_lmMbRingPut) and the frame's circle-batch viruses */
/* the links of optional programs started without waiting (_lmVariantLink): the context generation
 * (_lmGlGen) they are linked in, the links not handed to PixiJS yet (null: all are), a link failed */
interface LmGlLinkSet {
    gen: number; links: { gp: LmPixiWorldProgram; job: LmGlLinkJob }[] | null; fail: boolean;
}
/* (DLM-R10: prog, the soft disc program, and vProg link before the pass is ready, LmGlLinkSet) */
interface LmPixiShadowPass extends LmGlLinkSet {
    prog: LmPixiWorldProgram;
    O: LmPixiShadowParams; data: Float32Array; buf: LmPixiWorldBuffer<Float32Array>; geom: LmPixiWorldGeometry;
    mesh: LmPixiCellMesh; n: number; vir: LmPixiWorldContainer;
    quads: ({ mesh: LmPixiCellMesh; u: LmPixiWorldUniformGroup<{ u_box: Float32Array; u_z: number }> } | undefined)[]; qn: number;
    vProg: LmPixiWorldProgram; ring: Float32Array; vl: (LmCell | null)[];
}
interface LmPixiOrderedState extends LmPixiShadowParams {
    from: number; to: number; fl: number; tb: Float64Array; tn: number; bb: Float64Array; bn: number;
    tu: number[]; bu: number[]; sh: boolean; ring: boolean; shD: Float32Array; shN: number; shC: number[] | null;
    shBlur: number; shOx: number; shOy: number; px: number; segN: number; sdN: number; slotN: number; slotK: number; slotK2: number; slotCurF: number; slotPrevF: number;
    slotBox?: Float64Array;
    /* the run's virus shadow sprites (vsN of them), its viruses with a picture / a disc, the last
     * picture's box (_lmPixiVirusShadowPic) */
    vs?: (LmPixiSlotSprite | undefined)[]; vsN?: number; vPic?: number; vDisc?: number; vb?: Float64Array;
    t: DOMMatrix | null; jelly?: boolean;
    /* the box of the last jelly body (_lmPixiJellyBounds, reused) */
    jb?: number[];
}
/* Typed FX buffer ownership, independent of the legacy drawing context.
 * The mesh, its private buffers, and the camera uniform groups share the
 * renderer lifetime; an indexed batch additionally owns its index array. */
type LmPixiFxKind = 'line' | 'gline' | 'ring' | 'disc' | 'sphere' | 'spherePic' | 'sdisc' | 'tri' | 'bub' | 'ann' | 'danger' | 'bglow' | 'bstrip';
interface LmPixiFxCamera { x: number; y: number; scale: number; w: number; h: number; cw: number }
interface LmPixiFxLineUniforms {
    u_halfLineWidth: number; u_dashed: number; u_dashLength: number; u_gapLength: number; u_lmHw: number;
}
interface LmPixiFxBatch {
    kind: LmPixiFxKind; key: number; into: LmPixiWorldContainer | null; n: number;
    data: Float32Array; buf: LmPixiWorldBuffer<Float32Array>;
    geom: LmPixiWorldGeometry; mesh: LmPixiCellMesh;
    u: LmPixiWorldUniformGroup<LmPixiFxLineUniforms> | null;
    shadowU: LmPixiWorldUniformGroup<Record<string, Float32Array>> | null;
    ib: LmPixiWorldBuffer<Uint32Array> | null; idx: Uint32Array | null;
    tintCss?: string;
    pooled?: boolean; trimAt?: number | undefined; trimPeak?: number; trimData?: number; trimIndex?: number;
}
interface LmPixiFxBatchLayer {
    pools: Partial<Record<LmPixiFxKind, LmPixiFxBatch[]>>;
    used: Partial<Record<LmPixiFxKind, number>>;
}
interface LmPixiFxBatchState {
    fxQuad: LmPixiWorldBuffer<Float32Array>;
    fxProg: Record<Exclude<LmPixiFxKind, 'sphere' | 'spherePic'>, LmPixiWorldProgram>;
    fxView: LmPixiWorldUniformGroup<LmPixiWorldView>;
    fxViewF: LmPixiWorldUniformGroup<LmPixiWorldView>;
    fxDisc: LmPixiWorldUniformGroup<LmPixiWorldFoodUniforms>;
    fxDiscF: LmPixiWorldUniformGroup<LmPixiWorldFoodUniforms>;
    fxViewAt: number; fxViewCam?: LmPixiFxCamera;
    canvas: HTMLCanvasElement; frameN?: number;
}
/* #222: variant shaders of a PixiJS WebGL2 context (made when first needed), the classic ones they
 * replace and whether a variant is on its mesh now */
interface LmPixiSphere extends LmGlLinkSet {
    cell: LmPixiCellShader; jelly: LmPixiCellShader | null; cell0: LmPixiCellShader; jelly0: LmPixiCellShader | null;
    cellOn: boolean; jellyOn: boolean;
}
/* #201: a program link that does not wait (_lmRawGlLinkStart): its shaders until it is done (null
 * after), par: asked with KHR_parallel_shader_compile, sort: the vertex source is not GLSL ES 3.00, so its
 * attributes are bound in name order and the program linked again before PixiJS takes it (#225), gone:
 * its program and shaders are deleted (_lmRawGlLinkFree, or a failed _lmRawGlLinkPoll: DLM-R12) */
interface LmGlLinkJob { prog: WebGLProgram; vs: WebGLShader | null; fs: WebGLShader | null; par: boolean; sort: boolean; gone?: boolean }
/* #225: PixiJS's WebGL program build as the warm-up uses it (GlShaderSystem: _getProgramData builds a
 * program's data and keeps it by the program's key in _programDataHash) */
interface LmPixiProgramBuild { _getProgramData(program: LmPixiWorldProgram): unknown; _programDataHash?: Record<string, unknown> | null }
/* #225: the stage's programs linked ahead of their first draw (_lmPixiWarmStart): the context generation,
 * KHR_parallel_shader_compile, the programs not started yet, the links pending (oldest first), frames
 * since the last start, and the counts: started, handed to PixiJS, built by PixiJS first, failed */
interface LmPixiWarmCounts { started: number; adopted: number; built: number; failed: number }
interface LmPixiWarm extends LmPixiWarmCounts {
    gen: number; par: boolean; todo: LmPixiWorldProgram[]; jobs: { gp: LmPixiWorldProgram; job: LmGlLinkJob }[]; age: number;
}
/* #222 Legend 3D: the 3D Graphics variants of a context (_lm3dMake): the body and jelly fill programs
 * (LmPixiSphere), the nick program on the label atlas, its uniforms and its run */
interface LmPixiSphere3d extends LmPixiSphere {
    text: LmPixiWorldShader | null; textU: LmPixiWorldUniformGroup<LmPixiTextUniforms> | null; textRun: LmPixiTextBaseRun | null;
    /* the food program (drawPixiFood makes each food mesh's shader with it) */
    food: LmPixiWorldProgram | null;
    picture: LmPixiWorldProgram | null;
}
/* #222: what the 3D Graphics setting asks (want) and what was drawn: on in the last drawn frame, why
 * not ('off', 'backend', 'preparing', 'shader'), frames drawn 3D, left classic and drawn 3D in the
 * ordered mode (their nicks upright), variant makes and links started (once per context generation) */
interface LmLegend3dState { want: boolean; on: boolean; why: string; frames: number; classic: number; ordered: number; attempts: number;
    /* #252 L3D-I02: this frame's food drawn with the lit food program (its own pass, before the cell scene) */
    food: boolean }
/* #222: one ball's roll (_lm3dRoll): the cell id, the frame it was stepped in and the one its life
 * began in (b: a split piece inherits only in its first frames, _lm3dInherit), its time, drawn place
 * and radius, the coordinate revision (Rotate Map), the orientation quaternion (w >= 0) and whether
 * the frame drew it still (an animated skin keeps the upright mapping) */
interface LmRoll3d {
    virusPhase?: number;
    id: CellId | number; f: number; b: number; t: number; x: number; y: number; r: number; rev: number; vnr: number; ep: number; rk: number;
    qx: number; qy: number; qz: number; qw: number; s: boolean;
    /* #252 3D-01: q is the roll since the life began; a the life's starting turn (_lm3dSeed); p the shown turn (q * a, w >= 0 rebuilt: _lm3dShow) */
    ax: number; ay: number; az: number; aw: number; px: number; py: number; pz: number;
    /* #252 L3D-R15/R14: the world key (_lm3dWorld) the life started in */
    wk: number;
    /* GPU generation in which a removed life froze its last presented turn. */
    fadeGen?: number | undefined;
    /* L3D-R07: the radius of the disc inside the jelly outline (_lm3dJellyPut) and the frame it was
     * measured in (-1: never), and whether the nick was printed on the ball last time (np) */
    jr: number; jf: number; np: boolean; mp?: boolean; bp?: boolean;
    /* #252 section 7 (_lm3dAnti): the anti level 0 .. 1 (ak), its hysteresis (ah), the measured ratio (ar), the window's mass and time (am, at), the previous frame's mass (pm), the last clean window (aT) and the last sample (ap) */
    ak?: number; ah?: number; ar?: number; am?: number; at?: number; pm?: number; aT?: number; ap?: number;
    /* #252 section 6: the travel direction of the body (unit vector sx, sy; the launch stretch), the cross-axis scale of its current stretch (sq, 1 none, this frame) */
    sx?: number; sy?: number; sq?: number; sa?: number; sax?: number; say?: number;
    /* #252 mother virus (_lm3dMother): the beat 0 .. 1 (mb), the feed pulse (mf) and the last size it saw (mz) */
    mb?: number; mf?: number; mz?: number | undefined;
}
interface LmPixiCellState extends LmPixiTextState, LmPixiFxBatchState {
    /* #222: the 3D Graphics variants and the body mesh's orientation stream */
    lm3d?: LmPixiSphere3d | null; cellOri?: LmPixiWorldBuffer<Float32Array>;
    /* #222: the context generation whose 3D variants failed (not tried again until a new one) */
    lm3dBad?: number;
    /* #222: PixiJS's program build of the WebGL backend (_lmVariantReady hands it a linked program) */
    renderer: LmPixiTextState['renderer'] & { shader?: { _getProgramData?(program: LmPixiWorldProgram): unknown } };
    fxProg: LmPixiFxBatchState['fxProg'];
    layers: { text: LmPixiCellContainer; cells: LmPixiWorldContainer; bands: LmPixiCellContainer };
    parts: LmPixiWorldNode[]; cellMax: number; cellData: Float32Array; cellQuad: LmPixiWorldBuffer<Float32Array>;
    cellBuf: LmPixiWorldBuffer<Float32Array>; cellGeom: LmPixiWorldGeometry;
    cells: LmPixiCellMesh; cellsGlow: LmPixiCellMesh; cellU: LmPixiWorldUniformGroup<LmPixiCellUniforms>;
    skinNone: LmPixiSource; skins: boolean; jelly: boolean; jellyU: LmPixiWorldUniformGroup<LmPixiWorldView>;
    jellyFill: LmPixiJellyBatch; jellyBand: LmPixiJellyBatch;
    ringQuad: LmPixiWorldBuffer<Float32Array>; bandData: Float32Array; bandBuf: LmPixiWorldBuffer<Float32Array>;
    bandGeom: LmPixiWorldGeometry; bandU: LmPixiWorldUniformGroup<LmPixiWorldView>; bands: LmPixiCellMesh;
    fx?: unknown; fxOk?: boolean;
    ordFrames?: number; ordSh?: LmPixiCellRun[]; ordShSh: LmPixiCellShader[];
    ordSegs?: LmPixiBodyRuns[]; ordJSegs?: LmPixiJellyRuns[];
    replayArea?: LmPixiReplayArea;
    slots?: LmPixiRasterSlot[]; slotBytes?: number; slotHigh?: number; mbRing?: { mesh: LmPixiWorldNode };
    /* the virus shadow pictures by key and the frame's sprites of them (_lmPixiVirusShadowPic) */
    vshPics?: Map<string, LmPixiVirusShadowPic> | null; vshSprites?: LmPixiSlotSprite[] | null; vshSpN?: number;
    /* #233: the depth tested shadow and glow pass (null: it cannot be made) */
    shPass?: LmPixiShadowPass | null;
    /* DLM-R10: the context generation whose shadow pass programs failed to link (not built again in it) */
    shBad?: number;
    liveEffectBudget?: LmLiveEffectBudget | null;
    liveRasterPins?: WeakSet<object>;
    liveRasterPinFrame?: number;
    liveSuffixQuarantine?: Set<LmPixiWorldNode>;
    liveSuffixJournal?: Map<LmPixiRasterSlot, LmLiveSuffixTx> | null;
    liveJellyRasterProbe?: boolean;
    liveJellyNativeProbe?: boolean;
    liveClipChecks?: LmLiveSuffixPicture[] | undefined;
    liveClipCheckF?: number | undefined;
}
/* B26-B31: live-cell ordered suffix composition, COW raster pins and budget publication. */
interface LmLiveEffectBudget {
    frame: number; glows: number; glowPixels: number; n: number; pixels: number; polySlots: number; polyPixels: number;
}
type LmLargeSpecialName = 'iconSpecialSkinEffectsHero1' | 'iconSpecialSkinEffectsBabyBoss1';
interface LmLiveCircleClip {
    x: number;
    y: number;
    radius: number;
    path: Path2D;
}
interface LmLiveVideoStamp {
    url: string;
    version: LmFxFrameVersion;
}
interface LmLiveSuffixState {
    a: number; b: number; c: number; d: number; e: number; f: number;
    globalAlpha: number;
    shadowBlur: number; shadowColor: string; shadowOffsetX: number; shadowOffsetY: number;
    globalCompositeOperation: GlobalCompositeOperation; filter: string;
    lineWidth: number; lineCap: CanvasLineCap; lineJoin: CanvasLineJoin; miterLimit: number;
    imageSmoothingEnabled: boolean; imageSmoothingQuality: ImageSmoothingQuality;
}
interface LmLiveSuffixPicture {
    kind: 'body' | 'skin' | 'clippedSkin' | 'clippedVideo' | 'badge' | 'special' | 'indicator' | 'nick' | 'mass' | 'merge' | 'chat';
    specialName?: string;
    img: LmFxPicture;
    x: number; y: number; w: number; h: number;
    sourceW: number; sourceH: number; revision: number | undefined; sourceURL: string;
    state: LmLiveSuffixState;
    clip?: LmLiveCircleClip;
    videoStamp?: LmLiveVideoStamp;
}
interface LmLiveSuffixCircle {
    kind: 'band' | 'contour' | 'ring' | 'virusFill' | 'virusStroke';
    x: number; y: number; r: number; width: number;
    color: string; rgba: number[];
    ringCopy?: LmMbRing;
    state: LmLiveSuffixState;
}
interface LmLiveSuffixJelly {
    kind: 'jelly';
    isContour: boolean;
    width: number; color: string; rgba: number[];
    pts: Float64Array; count: number; minEdgeDist: number; maxR: number;
    state: LmLiveSuffixState;
    closed?: boolean;
    sourcePath?: Path2D;
    staticVirusBody?: boolean;
}
interface LmLiveSuffixJellySkin {
    kind: 'jellySkin';
    state: LmLiveSuffixState;
    body: LmLiveSuffixJelly;
    picture: LmLiveSuffixPicture;
    width: number;
    rgba: number[];
    color: string;
}
type LmLiveSuffixOp = LmLiveSuffixPicture | LmLiveSuffixCircle | LmLiveSuffixJelly | LmLiveSuffixJellySkin;
interface LmLiveRectPlacement {
    x: number; y: number; w: number; h: number; dpr: number; px: number;
}
type LmLivePoolContainer = LmPixiInitContainer;
interface LmLiveTailTarget {
    P: LmPixiCellState;
    S: LmPixiRasterSlot;
    layer: LmFxDrawLayer;
    pool: LmLivePoolContainer;
    budget: LmLiveEffectBudget;
    frame: number;
    W: number; H: number; dpr: number; px: number;
    anchor: LmPixiWorldNode;
    beforeN: number;
    committed: LmPixiWorldNode[];
}
/* #115 PK-A: the ordered gate hint of the PixiJS cell scene (G01); the video URL test of the packers (G09) */
interface LmPixiCellState {
    /* the last frame took drawPixiCellScene's packSlot retry: _lmPixiCanScene gates ordered first;
     * ordHintF: the gate frame (_glSkinFrame) it did so in */
    ordHint?: boolean; ordHintF?: number;
}
interface DrawRender {
    _lmPixiOrdHintMiss(cellsArray: ArrayLike<LmCell | null | undefined>, jelly: boolean): number;
    /* G09: a skin URL names a video (window._lmVideoUrlCache) */
    _lmVideoUrl(url: string): boolean;
    /* a skin URL names an animated picture format (.gif .webp .apng), cached per URL (_lmGifUrlCache) */
    _lmGifUrl(url: string): boolean;
    _lmGifUrlCache?: Map<string, boolean>;
    /* loads modules/skins/gif-skins.js once (again after a minute when it failed; _lmGifLoadAt: when asked) */
    _lmGifLoad(): void;
    _lmGifLoadAt?: number;
}
interface LmLiveSuffixTx {
    cell: LmCell;
    S: LmPixiRasterSlot;
    frame: number;
    ops: LmLiveSuffixOp[];
    lastOrder: number;
    bailed: boolean;
    pins: object[];
    rasterBacked?: boolean;
    rasterBodyPainted?: boolean;
    rasterPainted?: number;
}
interface LmLiveRasterTicket {
    P: LmPixiCellState;
    tx: LmLiveSuffixTx;
    S: LmPixiRasterSlot;
    style: CanvasRenderingContext2D;
    slotFrame: number;
    ordinal: number;
    op: LmLiveSuffixOp;
}
/* Initialization/retirement views model the actual nullable ownership
 * boundary. Draw modules retain their narrower built-resource views. */
type LmPixiDestroyArg = boolean | { children: boolean } | { context: boolean };
interface LmPixiDestroyable { destroyed?: boolean; destroy?(arg?: LmPixiDestroyArg): void }
interface LmPixiOwnedGeometry extends LmPixiDestroyable { buffers?: LmPixiDestroyable[] }
interface LmPixiOwnedMesh extends LmPixiDestroyable {
    shader?: LmPixiDestroyable | null; geometry?: LmPixiOwnedGeometry;
}
interface LmPixiOwnedRun {
    rc?: LmPixiDestroyable; shader?: LmPixiDestroyable;
    A?: { geom: LmPixiOwnedGeometry };
}
interface LmPixiOwnedPool {
    mesh?: LmPixiOwnedMesh; meshes?: LmPixiOwnedMesh[];
    geom?: LmPixiOwnedGeometry; buf?: LmPixiDestroyable; vb?: LmPixiDestroyable; ib?: LmPixiDestroyable | null; ori?: LmPixiDestroyable | null;
    u?: { buffer?: LmPixiDestroyable | null } | null;
    shadowU?: { buffer?: LmPixiDestroyable | null } | null;
}
interface LmPixiOwnedFx {
    pools?: Record<string, LmPixiOwnedPool[]>;
    tgt?: { segs?: LmPixiOwnedRun[]; ownSegs?: LmPixiOwnedRun[] };
    removedMasked?: (LmPixiDestroyable & { mask: unknown })[];
    removedFiltered?: (LmPixiDestroyable & { filters: unknown })[];
    sprites?: LmPixiDestroyable[]; tiles?: LmPixiDestroyable[];
    virusGraphics?: (LmPixiDestroyable & { filters: unknown; _lmVirusAlpha?: LmPixiDestroyable | null })[];
    groups?: (LmPixiDestroyable & { filters?: unknown; _lmAf?: LmPixiDestroyable | null })[]; c?: LmPixiDestroyable;
}
interface LmPixiGhostOwned {
    readyFrame: number; maskB?: LmPixiOwnedPool;
    maskSh0?: LmPixiWorldShader; maskSh3?: LmPixiWorldShader;
    hMesh?: LmPixiOwnedMesh; fMesh?: LmPixiOwnedMesh;
    maskContainer?: LmPixiDestroyable; hContainer?: LmPixiDestroyable;
    maskRT?: LmPixiDestroyable | null; hRT?: LmPixiDestroyable | null; hProg?: LmPixiDestroyable; fProg?: LmPixiDestroyable;
    fbCanvas?: HTMLCanvasElement | null;
}
/* a layer part (a Mesh or another node): what its teardown destroys, and its visibility hook */
type LmPixiInitPart = LmPixiWorldNode & {
    shader?: LmPixiDestroyable | null; geometry?: LmPixiOwnedGeometry;
    _lmPxVis?: PropertyDescriptor | null; _lmPxWant?: boolean;
};
/* _lmPxN / _lmPxReg: the layer's child count and registration kept on it (render-pixi-init.js) */
type LmPixiInitContainer = LmPixiWorldContainer & { _lmPxN?: number; _lmPxReg?: boolean };
type LmPixiInitLayer = 'bg' | 'grid' | 'map' | 'rings' | 'help' | 'food' | 'debris' | 'under' | 'bridge' | 'bands' | 'cells' | 'text' | 'over' | 'top';
interface LmPixiBridgeState {
    canvas: HTMLCanvasElement | null; src: LmPixiSlotSource | null;
    tex: LmPixiSlotTexture | null; sprite: LmPixiSlotSprite | null;
    w: number; h: number; filterOwned?: boolean; beforeFilter?: string;
    /* the teams pie's sprite (_lmPixiPie): the canvas's _lmDrawn its texture holds */
    rev?: number | undefined;
}
interface LmPixiBridgeLive extends LmPixiBridgeState {
    canvas: HTMLCanvasElement; src: LmPixiSlotSource; tex: LmPixiSlotTexture; sprite: LmPixiSlotSprite;
}
/* a PixiJS backend LM can run on (render-pixi-init.js _lmPixiChain) */
type LmPixiBackendKind = 'webgl' | 'webgpu' | 'canvas';
/* an uncaptured error of the WebGPU device (renderer.gpu.device), as far as LM reads it */
interface LmPixiGpuErrorEvent { error?: { message?: string } }
/* the members of one backend LM reads on any renderer: absent (undefined) on the other two backends */
interface LmPixiBackendParts {
    gl?: import('pixi.js').WebGLRenderer['gl']; context?: import('pixi.js').WebGLRenderer['context'];
    gpu?: import('pixi.js').WebGPURenderer['gpu'];
    canvasContext?: import('pixi.js').CanvasRenderer['canvasContext'];
}
/* one of the three PixiJS backends (WebGLRenderer, WebGPURenderer, CanvasRenderer: the fallback chain) */
type LmPixiInitRenderer = import('pixi.js').Renderer & LmPixiBackendParts;
interface LmPixiInstanceAttr { name: string; off: number; size: number }
type LmPixiRunArena = LmPixiTextArena | LmPixiIndexedArena;
interface LmPixiInitRun<A extends LmPixiRunArena = LmPixiRunArena, S extends LmPixiWorldShader = LmPixiWorldShader> {
    A: A; shader: S; state: LmPixiTextDrawState;
    base: number; n: number; rc: LmPixiWorldNode;
}
/* the renderer a raw-GL RenderContainer pass gets (WebGL backend only, LmPixiApi.RenderContainer) */
type LmPixiRunRenderer = import('pixi.js').WebGLRenderer;
type LmPixiInkMethod = ((...args: unknown[]) => unknown) & { _lmPxInkW?: boolean };
interface LmPixiInkMatrix {
    v: number | undefined; W: number; H: number;
    a: number; b: number; c: number; d: number; e: number; f: number;
}
/* #canvas's last whole clear (_lmPixiInkClear): the ink count then (P.inkN + P.ink), the count of restores with no save (ctx._lmPxRu), the canvas and the clear sizes */
interface LmPixiInkClear { n: number; ru: number; W: number; H: number; w: number; h: number }
interface LmPixiInkContext extends CanvasRenderingContext2D {
    _lmPxInk?: boolean; _lmPxInkOwner?: LmPixiInitState | null;
    _lmPxInkOrig?: Record<string, LmPixiInkMethod> | null;
    _lmPxTv?: number; _lmPxTn?: number; _lmPxTs?: number[] | null; _lmPxT?: LmPixiInkMatrix | null;
    /* the restores made with no save of ours (_lmPixiInkClear) */
    _lmPxRu?: number;
    [k: string]: unknown;
}
interface LmPixiInkImage {
    naturalWidth?: number; naturalHeight?: number; videoWidth?: number; videoHeight?: number;
    displayWidth?: number; displayHeight?: number; width?: number; height?: number;
}
interface LmPixiExtrasState {
    main: HTMLCanvasElement | null; par: ParentNode | null;
    obs: MutationObserver | null; dirty: boolean; list: HTMLCanvasElement[];
}
/* _lmPixiTexMemEstimate (#115 P07): bytes per owner, width x height x 4 of its live textures (an
 * RGBA8 estimate, not measured GPU memory) */
interface LmTexMemEstimate {
    labelAtlas: number; labels: number; skins: number; slots: number;
    fx: number; virusShadows: number; renderTargets: number;
    /* #253 A4-R04: the canvas bridges (#canvas, the extra 2D canvases, overlay, its fade, teams pie), each source once */
    bridges: number; total: number;
}
interface LmPixiInitState extends LmPixiState {
    renderer: LmPixiInitRenderer | null;
    /* the backend this candidate was made for (_lmPixiSetCanvas), and its renderer's name once made */
    kind?: LmPixiBackendKind; backend?: string;
    /* the PixiJS library loaded and is ours: a later failure is the backend's (_lmPixiFailStep) */
    libOk?: boolean;
    /* its load or init did not finish within 15 s (the canvas backend next, #74 B3) */
    timedOut?: boolean;
    /* the backend cannot run here at all (no WebGPU adapter): the next one, without making it again */
    unsupported?: boolean;
    /* WebGPU: its device was lost; the watch of its device (_lmPixiGpuWatch) */
    gpuLost?: boolean; unwatchGpu?: (() => void) | null;
    initCandidate?: LmPixiInitRenderer | null;
    promise: Promise<LmPixiInitRenderer | null | void> | null;
    stage: LmPixiInitContainer | null; layers: Record<LmPixiInitLayer, LmPixiInitContainer> | null;
    parts: LmPixiInitPart[];
    bridge: LmPixiBridgeLive | null; extras?: Map<HTMLCanvasElement, LmPixiBridgeLive> | null;
    /* the overlay (overlayCanvas, off the page) in the top layer (_lmPixiOverlay) */
    overlay?: LmPixiBridgeLive | null;
    /* under it, the entrance's fade of the layers below while it stays opaque (_lmPixiOverlayFade) */
    ovFade?: LmPixiBridgeLive | null;
    /* over it, the teams pie of a GPU frame, a sprite of its own canvas (_lmPixiPie) */
    pie?: LmPixiBridgeLive | null;
    gl?: (WebGL2RenderingContext & { _lmPxLink?: boolean }) | null;
    w: number; h: number; res: number; err: string;
    lostAt?: number; tickAt?: number; loadTimer?: number; initTimer?: number;
    unwatchLoss?: (() => void) | null; unwatchLink?: (() => void) | null;
    presentErr?: number; linkFail?: string; frames?: number; bridgeSkip?: number;
    rawGl?: boolean; text?: boolean; skins?: boolean; land?: boolean;
    /* #225: the warm-up of the stage's programs while links are pending, and its counts once done */
    warm?: LmPixiWarm | null; warmDone?: LmPixiWarmCounts | null;
    inkCtx?: LmPixiInkContext | null; inkN?: number;
    /* renderFrame's #canvas clear (_lmPixiInkClear, 115 G04): the last whole clear (null: the next is made), the clears left out */
    inkClear?: LmPixiInkClear | null; inkClearSkip?: number;
    food?: (LmPixiOwnedPool & { S?: LmFoodInstSlot; sh0?: LmPixiDestroyable; sh3?: LmPixiDestroyable; box?: LmPixiDestroyable; runs?: (LmPixiOwnedPool & { ctr: LmPixiDestroyable & { filters: unknown }; af: LmPixiDestroyable | null })[] })[] | null;
    fx?: LmPixiOwnedFx[] | null; arenas?: Record<string, LmPixiTextArena> | null;
    pxSeq?: LmPixiInitContainer[] | null;
    ghostMask?: LmPixiGhostOwned | null;
    slots?: LmPixiRasterSlot[] | null;
    grid?: LmPixiOwnedMesh | null; cells?: LmPixiOwnedMesh | null; cellsGlow?: LmPixiOwnedMesh | null; bands?: LmPixiOwnedMesh | null;
    jellyFill?: LmPixiOwnedPool | null; jellyBand?: LmPixiOwnedPool | null;
    elFood?: (LmPixiOwnedPool & { sh0?: LmPixiDestroyable; sh3?: LmPixiDestroyable }) | null;
    mbRing?: LmPixiOwnedPool | null;
    ringSegs?: LmPixiOwnedPool[] | null; landSegs?: LmPixiOwnedPool[][] | null;
    ordSegs?: { body: LmPixiOwnedRun; glow: LmPixiOwnedRun }[] | null;
    ordJSegs?: { fill: LmPixiOwnedRun; band: LmPixiOwnedRun }[] | null;
    ordSh?: LmPixiOwnedRun[] | null; ringOne?: LmPixiOwnedRun[] | null;
    textSegs?: LmPixiOwnedRun[] | null; textOwnSegs?: LmPixiOwnedRun[] | null;
    ordShSh?: LmPixiDestroyable[] | null; ring1Sh?: LmPixiDestroyable[] | null;
    /* #222: the 3D Graphics variant shaders and the classic ones, the nick program, the raw programs
     * still linking (_lmVariantUnlink lets them go with the state); the orientation stream */
    lm3d?: { cell?: LmPixiDestroyable | null; jelly?: LmPixiDestroyable | null; cell0?: LmPixiDestroyable | null; jelly0?: LmPixiDestroyable | null;
        text?: LmPixiDestroyable | null; textU?: { buffer?: LmPixiDestroyable } | null; textRun?: LmPixiOwnedRun | null; links?: readonly unknown[] | null; food?: LmPixiDestroyable | null; picture?: LmPixiDestroyable | null } | null;
    cellOri?: LmPixiDestroyable | null;
    /* #222: the runs' two shaders with the 3D food program (the classic pair is foodSh) */
    foodSh?: LmPixiDestroyable[] | null; foodSh3?: LmPixiDestroyable[] | null;
    cellGeom?: LmPixiOwnedGeometry | null; bandGeom?: LmPixiOwnedGeometry | null;
    cellBuf?: LmPixiDestroyable | null; cellQuad?: LmPixiDestroyable | null; bandBuf?: LmPixiDestroyable | null;
    fxQuad?: LmPixiDestroyable | null; textQuad?: LmPixiDestroyable | null; foodQuad?: LmPixiDestroyable | null;
    ringQuad?: LmPixiDestroyable | null; ringAnn?: LmPixiDestroyable | null;
    gridGroup?: LmPixiInitContainer | null; gridSprite?: LmPixiDestroyable | null; gridRT?: LmPixiDestroyable | null;
    textPool?: LmPixiInitContainer | null; textProg?: LmPixiDestroyable | null; textOwnProg?: LmPixiDestroyable | null;
    skinNone?: LmPixiDestroyable | null; textNone?: LmPixiDestroyable | null;
    textTo?: LmPixiTextTarget | null; textOwner?: LmFxTextOwner | null; textOwnData?: Float32Array | null;
    landN?: number[]; landTo?: number; ringN?: number; foodK?: number; ringPx?: number;
}
type LmGlWhyCodes = {
    WEBGL: number; OFF: number; RESET: number; NOT_READY: number; SEL_RING: number; NO_CELLS: number; CONTOURS: number;
    TEAMS: number; ALPHA: number; REPLAY: number; BODY_FX: number; MB_SHADOW: number; MB_RING_PROG: number; MERGE: number;
    COVERED: number; CHAT_NEW: number; OWN_LABEL: number; NO_BODIES: number; CINEMATIC: number; BATCH: number; NO_GL: number;
    LOST: number; COVER_TEAM: number; COVER_CHAT: number; COVER_FB: number; COVER_FX: number; COVER_LABELS: number; SHADOWS: number;
    /* PixiJS */
    PIXI_LOADING: number; PIXI: number; PIXI_TODO: number;
};
/* the spatial hash of the mark boxes (render-scene-gate.js _lmFxGridSync) */
interface LmFxGrid {
    cs: number; mask: number; head: Int32Array; stamp: Uint32Array; gen: number;
    next: Int32Array; val: Int32Array; used: number; big: Int32Array; bigN: number;
}
/* ---- skins on the GPU (render-pixi-skin-gpu.js) ---- */
/* a skin image or canvas as the skin cache holds it (application.customSkinsCache) */
type LmSkinNode = LmMarkSource & {
    _lmVariant?: LmSkinVariant; _lmBmpFail?: boolean; _lmCircle?: boolean; _lmBlob?: Blob;
};
/* a scratch canvas with its 2D context kept on it */
type LmSkinCanvas = HTMLCanvasElement & { _lmCtx?: CanvasRenderingContext2D | null };
/* a skin texture array; _lmPutOk: its layers can be drawn into (_lmSkinGpuPut); _lmMipOk: its
 * mip levels can be made (_lmRawGlLayerMips; false: sampled from the base level only) */
type LmSkinArray = WebGLTexture & { _lmPutOk?: boolean; _lmMipOk?: boolean;
    /* #214 (_lmSkinVerify): the read-back check is done (_lmSeen), its base level showed a skin
     * (_lmSeen0), skins asked so far (_lmSeenN, at most 8); _lmSeenBy: how the check ended, 'read'
     * (the base level read back and right), 'unread' (8 skins asked, none could be read back or
     * had an opaque centre: trusted as before #214, not verified) */
    _lmSeen?: boolean; _lmSeen0?: boolean; _lmSeenN?: number; _lmSeenBy?: 'read' | 'unread' };
/* one queued skin upload (_lmQueueSkinUpload) */
interface LmVideoLayerState {
    gen: number; arr: LmSkinArray | null; url: string; layer: number;
    valid: boolean; pending: LmSkinJob | null; retryAt: number;
    failSrc: string; failCover: boolean;
    src: string; w: number; h: number; cover: boolean;
    clock: unknown; clockEpoch: number; frameKind: string; stamp: number; uploadedAt: number;
    /* the net playback count when the layer's picture was taken (_lmPixiVideoQuality; null: unknown),
     * and the one read at the first demand of frame qFrame */
    quality?: number | null; qFrame?: number; qSeen?: number | null;
}
interface LmSkinJob {
    node: LmSkinNode | HTMLVideoElement; keys: string[]; clip: boolean; seen: number; bytes: number;
    sync: boolean; bmp: ImageBitmap | null; own: boolean;
    /* DrawRender._lmGlGen when it was queued: a job of an earlier context is dropped */
    gen: number;
    /* decoding: its createImageBitmap has not settled; at: when it started (Date.now()) */
    decoding?: boolean; at?: number;
    video?: boolean; arr?: LmSkinArray | null; url?: string; e?: LmVideoLayerState; P?: LmPixiState;
    wall?: number; src?: string; w?: number; h?: number; cover?: boolean;
}
/* app/app-helpers.js lmSkinLayersNew: which skin each layer holds and when it was last drawn */
interface LmSkinLayerOwner { node: LmSkinNode | HTMLVideoElement | WeakRef<LmSkinNode | HTMLVideoElement>; keys: string[]; }
interface LmSkinLayers { max: number; next: number; used: number[]; owner: (LmSkinLayerOwner | null)[]; }
/* boot/runtime-globals.js */
declare var _lmDlVirus: string | null;
declare var LM_DL_VIRUS_A: number;
/* ---- jelly bodies (render-pixi-cell-pack.js) ---- */
/* A record of cell.points (cell-model.js jellyPointType, LmJellyPoint): x, y and rl are accessors of
 * slot _i of the cell _c's packed perimeter (_c._lmJp); a detached record (_c null, retired to the
 * pool) keeps its last values in _x / _y / _rl. Arrays put in cell.points from outside may hold
 * plain { x, y, rl } objects until the cell takes them over (jellySync). */
interface LmJellyPoint {
    x: number; y: number; rl: number;
    _c?: LmCell | null; _i?: number; _x?: number; _y?: number; _rl?: number;
    parent?: LmCell | null;
}
/* a packed perimeter: point i at 3 * i (x, y, rl); cell._lmJp, or render-pixi-cell-pack.js
 * _lmJellyScratchXY for bodies made from plain records */
type LmJellyPacked = number[] | Float64Array;
interface LmJellyIndexRange {
    fillFrom: number; strokeFrom: number; fillTo: number; strokeTo: number;
    fillTotal: number; strokeTotal: number;
}
/* the GLSL of one program (_lmGlslCell, _lmGlslGrid, _lmGlslFood): shared by the WebGL builders and
 * the PixiJS meshes */
interface LmGlslGhostPair {
    hVs: string; hFs: string; fVs: string; fFs: string;
}
interface LmRemovedShadowSpec {
    color: number[]; blur: number; ox: number; oy: number; px: number;
}
interface LmGlslPair {
    vs: string;
    fs: string;
}
/* the uniform values of a fixed-circle cell frame (_lmCellPack), read by both submit halves */
/* the grid uniform values of a frame (_lmGridUniforms) */
interface LmGridUniforms {
    phase: number[];
    viewScale: number[];
    spacing: number;
    bounds: number[];
    circle: number;
    color: number[];
    screenSpacing: number;
}
/* the jelly frame of _lmJellyPack: the index ranges to upload and draw, view scale, bodies drawn */
interface LmJellyFrame {
    idx: LmJellyIndexRange;
    viewScale: number;
    draws: number;
}
interface LmCellUniforms {
    viewScale: number;
    virusExtraRadius: number;
    virusStrokeWidth: number;
    virusSpikesOn: number;
    virusSpikesRatio: number;
    virusSpikesSize: number;
    virusGlowOn: number;
    virusGlowSize: number;
    virusGlowRGB: number[];
    contour: number[];
}
interface LmJellySkinResult {
    requested: boolean; layer: number; alpha: number; arrayChanged: boolean; video: boolean; canvasOnly: boolean;
    /* #222: an animated picture skin (asked only in a 3D Graphics frame) */
    anim: boolean;
}
/* ---- the multibox camera (render-frame.js getMultiboxFrame, multibox/mb-camera-hud.js) ---- */
/* one player's box (lmMbBoxCells): its centre (world frame), size and the box around its cells */
interface LmMbBox {
    x: number; y: number; size: number; minX: number; maxX: number; minY: number; maxY: number;
}
/* w: its weight in the shared frame; stall: not moving */
interface LmMbCameraBox extends LmMbBox {
    w: number; stall?: boolean;
}
/* B007: a unit's camera box of its last placed frame (lmMbCameraCollect), valid only for the main session
 * (mainSeq: legendmod._connectSeq) and slot occupancy (slotEpoch) it was taken in */
interface LmMbCameraHold extends LmMbBox { mainSeq: number; slotEpoch: number; }
interface LmMbCameraOut { x: number; y: number; zoom: number; both: number; size: number; }
interface LmMbCamera {
    boxes: LmMbCameraBox[]; who: unknown[]; n: number; units: number; mainSize: number; now: number;
    out: LmMbCameraOut;
}
/* app/app-helpers.js: jelly index runs (they return the next write position) */
/* boot/lib-guard.js: the top-level alias of window.application */
declare var application: Window['application'];
/* ---- page globals of render-frame.js (the camera and renderFrame) ---- */
/* drawRender._lmCellCullFrame: the screen of this frame for _lmCellOffScreen (on: the camera is known;
 * names / auto / ns: the nick rules; noNick: the margin of a nick not laid out; pad: _lmDeformCullPad) */
interface LmCellCull {
    on: boolean; names: boolean; auto: boolean; ns: number; scale: number; noNick: number; pad: number;
    minX: number; maxX: number; minY: number; maxY: number;
    /* the frame (_jellyFrameId), camera, zoom and canvas size the box and pad were made for (made once per frame) */
    fid: number; cx: number; cy: number; cs: number; cw: number; ch: number;
    /* counts the boxes made: a cell's kept "off screen" answer (_lmOffAt) holds only for its gen (#256 RP-05) */
    gen: number;
}
/* multibox/mb-players.js (checked): spects, the spect.js connections, is typed by its JSDoc */
/* multibox/mb-camera-hud.js (checked): LM_MB_CAMERA_NEAR / FAR, lmSmoothstep, lmMbEachPlayer and
 * lmMbCameraCollect are typed by its JSDoc */
/* multibox/mb-food-dedup.js (checked): lmMbFrameHide is typed by its JSDoc */
/* world/cell-model.js: indexed cell lists (lmIdxOf, indexedPush ...): typed where they are defined */
/* (settings/theme-presets.js is checked: its screen shake, death particles, team pie and death
 * cinematic are typed where they are defined) */
interface DrawRender {
    /* ---- render-el-map.js: the shared canvas / frame fields, Expanding Land map deformation,
     * debris and the spawn burst ---- */
    /* ends the Expanding Land death cinematic (_elDeathVisual = null) */
    resetDeathScreen(): void;
    /* #canvas (setCanvas) and its 2D context (null while WebGL draws the cells) */
    canvas: HTMLCanvasElement | null;
    ctx: CanvasRenderingContext2D | null;
    overlayCanvas: HTMLCanvasElement | null;
    overlayCtx: CanvasRenderingContext2D | null;
    _gpuSceneActive: boolean;
    _webglBackgroundActive: boolean;
    _foregroundCtx: CanvasRenderingContext2D | null;
    _overlayFramePrepared: boolean;
    _retryCanvasFrame: boolean;
    _renderLayerZ: number | null;
    canvasWidth: number;
    canvasHeight: number;
    camX: number;
    camY: number;
    scale: number;
    _lmRecCamX?: number | undefined;
    _lmRecCamY?: number | undefined;
    _lmRecScale?: number | undefined;
    fpsLastRequest: number | null;
    renderedFrames: number;
    fps: number;
    /* #214: when fps was last counted (countFps; null before), what fpsShown checks it against */
    fpsAt: number | null;
    pi2: number;
    battleAreaMap: HTMLCanvasElement | null;
    battleAreaMapCtx: CanvasRenderingContext2D | null;
    /* _failed: drawing it threw (not drawn again); naturalWidth: read defensively (a canvas has none) */
    pieChart: (HTMLCanvasElement & { _failed?: boolean; _lmDrawn?: number; naturalWidth?: number }) | null;
    /* what the pie canvas shows (drawPieChart draws again only when one changed): the shares list, its colours, the scale */
    _lmPieDrawn?: number[] | null;
    _lmPieDrawnRgb?: string[] | null;
    _lmPieDrawnScale?: number;
    pellet: HTMLImageElement | null;
    indicator: HTMLImageElement | null;
    counterTime: number;
    renderTime: number;
    averageRenderTime: number | string;
    renderingDelay: number;
    lastRenderingDelay: number;
    /* the coloured cell sprites (render-2d-overlays.js preDrawCellsColors): an array used as a map,
     * read and written by colour string (render-el-map.js makes it) */
    cellsColored: Record<string, HTMLCanvasElement>;
    _elMapDeform: LmElMapDeform;
    _elMapDebris: LmElDebris[];
    _elMapScratch: LmElMapPoint;
    _elMapPointA: LmElMapPoint;
    _elMapPointB: LmElMapPoint;
    isLegendWorldMapDeformationServer(): boolean;
    isLegendWorldMapDeformationVisible(): boolean;
    resetLegendWorldMapDeformation(): void;
    /* opcode 200 (map-event.js handleMapEvent); eventType 1..5, see _elMapDeform.phase */
    onLegendWorldMapEvent(eventType: number, currentSize: number, targetSize: number, centerX: number, centerY: number): void;
    /* the LW beacon; mapEventSnapshot: LM.mapEvent as the dispatcher saw it (null: read LM.mapEvent) */
    onLegendWorldConnected(mapEventSnapshot?: LmElMapEvent | null): boolean;
    updateLegendWorldMapDeformation(nowMs: number): void;
    deformWorldPoint(wx: number, wy: number, out?: LmElMapPoint): LmElMapPoint;
    getLegendWorldMapRenderPoint(worldX: number, worldY: number, out?: LmElMapPoint): LmElMapPoint;
    _elClamp01(value: number): number;
    _elSmooth01(value: number): number;
    /* materialKind: 'border' | 'grid' | 'food' ... ('border' is always 1) */
    getLegendWorldLandMaterialAlpha(worldX: number, worldY: number, materialKind?: string): number;
    getLegendWorldAttachedRenderPoint(worldX: number, worldY: number, out?: LmElMapPoint): LmElMapPoint;
    /* cellMoved: cell.draw's second argument (none: false) */
    drawLegendWorldDeformedCanvasCell(cell: LmCell, ctx: CanvasRenderingContext2D, cellMoved?: boolean): unknown;
    /* direction +1 / -1 (see _elMapDeform.direction) */
    spawnLegendWorldMapDebris(direction: number, count: number, strength: number): void;
    updateLegendWorldMapDebris(dt: number): void;
    drawLegendWorldMapDebris(ctx: CanvasRenderingContext2D): void;
    _spawnEffect: LmSpawnEffect;
    _spawnEffects: LmSpawnEffectController;
    _lmSpawnFxEnabled(isPracticeOrReplay?: boolean): boolean;
    /* The world -> render spawn-effect notices (#253 A1-05), each with one caller:
     * _lmOnMainSpawnAck from app-life-events.ts onPlayerSpawn, _lmOnMainOwnCell from the connection's
     * _lmOwnCellAdded (own-cell-lifecycle.ts), _lmOnUnitSpawn from a unit's own-cell owner (unit-own.ts,
     * unit-transform.ts). They only read the world; the effect state is _spawnEffects'. */
    _lmOnMainSpawnAck(conn: LmConnection | null | undefined, app?: LmApplication | null): boolean;
    _lmOnMainOwnCell(conn: LmConnection | null | undefined, cell?: LmCell | null): boolean;
    _lmOnUnitSpawn(sp: LmMbUnit | null | undefined): boolean;
    _lmClearPendingSpawn(slot: number): void;
    _lmClearPendingUnit(sp: LmMbUnit | null | undefined): void;
    _lmResetSpawnEffects(): void;
    triggerSpawnEffect(worldX: number, worldY: number, color?: string, opts?: LmSpawnEffectOptions): void;
    startSpawnBurst(worldX: number, worldY: number, color?: string): void;
    drawSpawnEffect(ctx: CanvasRenderingContext2D): void;
    /* ---- render-pixi-shape-pack.js: helper rings, multibox / selected rings, bubbles and
     * cursor lines (gl), the text texture cache ---- */
    /* the GLSL of the helper ring programs (shared with the PixiJS ring meshes) */
    _lmGlslHelperRings(): { vs: string, solid: string, dashed: string };
    /* players: cells or { x, y, size } (alphaVal, sizeMultiplier, canvasLineWidth: null = default) */
    _drawCanvasRingsFallback(players: ArrayLike<LmRingPoint | null | undefined>, scaleOffset: number, colorHex: string, alphaVal: number | null | undefined, sizeMultiplier: number | null | undefined, canvasLineWidth: number | null | undefined, dashed: boolean, urgent?: boolean): boolean;
    strokeMultiboxRing(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, ring: LmMbRing | null): void;
    /* lists: the own cells of each player (null: none) */
    buildWebGLMultiboxRingData(lists: (ArrayLike<LmCell> | null | undefined)[], data: Float32Array, max: number): number;
    _lmMbRingPut(cell: LmCell, data: Float32Array, o: number, scale?: number): boolean;
    /* urgent: the opponent rings, each ring's alpha from its compareCells record (_lmThreatAlpha) */
    drawPixiRingsBatch(players: ArrayLike<LmRingPoint | null | undefined>, scaleOffset: number, colorHex: string, alphaVal?: number | null, sizeMultiplier?: number | null, canvasLineWidth?: number | null, urgent?: boolean): boolean;
    /* rec: a compareCells cache record (threatLevel, motionConfidence) */
    _lmThreatAlpha(rec: LmThreatRec, alpha: number): number;
    drawPixiDashedRingsBatch(players: ArrayLike<LmRingPoint | null | undefined>, scaleOffset: number, colorHex: string, alphaVal?: number | null, sizeMultiplier?: number | null, canvasLineWidth?: number | null): boolean;
    _lmGridRingsBatch(dashed: boolean, players: ArrayLike<LmRingPoint | null | undefined>, scaleOffset: number, colorHex: string, alphaVal?: number | null, sizeMultiplier?: number | null, canvasLineWidth?: number | null, urgent?: boolean): boolean;
    /* the instance writer of the helper ring batch: the count, -1 without a usable view */
    _lmRingsPack(data: Float32Array, max: number, players: ArrayLike<LmRingPoint | null | undefined>, scaleOffset: number, colorHex: string, alphaVal?: number | null, sizeMultiplier?: number | null, canvasLineWidth?: number | null, urgent?: boolean, dashed?: boolean): number;
    /* the overlay alpha (missing 0.75, clamped 0..1) and positive parameter policies of the ring and line paths */
    _lmOverlayAlpha(value: unknown): number;
    _lmOverlayPositive(value: unknown, fallback: number): number;
    /* PixiJS (render-pixi-world.js) */
    drawPixiRings(dashed: boolean, players: ArrayLike<LmRingPoint | null | undefined>, scaleOffset: number, colorHex: string, alphaVal?: number | null, sizeMultiplier?: number | null, canvasLineWidth?: number | null, urgent?: boolean): boolean;
    drawPixiBubbleBatchCursor(players: ArrayLike<LmCell | null | undefined>, cursorX: number, cursorY: number, colorHex: string, alphaVal: number): boolean;
    /* the instance writers of the bubble and line batches (shared with the PixiJS meshes): the
     * count (lines: -1 past max) */
    _lmBubblePack(players: ArrayLike<LmCell | null | undefined>, cursorX: number, cursorY: number, colorHex: string, alphaVal: number, data: Float32Array, max: number): number;
    _lmLinePack(players: ArrayLike<LmCell | null | undefined>, cursorX: number, cursorY: number, colorHex: string, alphaVal: number | null, data: Float32Array, max: number): number;
    /* the GLSL of the bubble, line and multibox ring programs (shared with the PixiJS meshes) */
    _lmGlslBubble(): LmGlslPair;
    _lmGlslLine(): LmGlslPair;
    _lmGlslMbRing(): LmGlslPair;
    drawPixiLineBatch(players: ArrayLike<LmCell | null | undefined>, cursorX: number, cursorY: number, colorHex: string, alphaVal: number | null, lineWidth: number | null): boolean;
    /* memo: an object the caller keeps (per cell) with the last key */
    getOrCreateTextTexture(text: string, font: string, fillStyle: string, strokeStyle: string | null, strokeWidth: number, memo?: LmTextMemo | null): LmTextEntry | null;
    _lmTextKey(text: string, font: string, fillStyle: string, strokeStyle: string | null, strokeWidth: number, rev: number): string;
    _lmNickTexture(text: string, font: string, fillStyle: string, strokeStyle: string | null, strokeWidth: number, memo: LmTextMemo, px: number, weight: number | string, family: string, swK?: number): LmTextEntry | null;
    _lmNickFont(weight: number | string, px: number, family: string): string;
    /* on a miss the entry is made from src (an image or canvas: a mark) or from the text */
    _lmTextCached(cacheKey: string, src: LmMarkSource | null, text?: string, font?: string, fillStyle?: string, strokeStyle?: string | null, strokeWidth?: number, premul?: boolean): LmTextEntry | null;
    /* assigned only */
    _lmFoodUnder: boolean;
    _lmMbRingLists: (ArrayLike<LmCell> | null | undefined)[];
    _lmMbRingRgba: Record<string, number[]>;
    _lmNickFontF: string;
    _lmNickFontW: number | string;
    _lmNickFonts: Map<number, string>;
    _lmNickLatest: Map<string, { key: string; font: string; sw: number; px: number }>;
    _lmTextBudget: number;
    _lmTextBytes: number;
    _lmTextTouched: number;
    _lmUpPremul: boolean;
    /* ---- render-pixi-land-pack.js: Expanding Land map material (border, grid, sectors) and food on
     * the PixiJS land meshes, the GPU food of every server, map debris ---- */
    _lmGlslFood(sphere?: boolean, physicalDepth?: boolean): LmGlslPair;
    /* the GLSL of the Expanding Land map material program (shared with the PixiJS land meshes) */
    _lmGlslElMap(): LmGlslPair;
    ensureLegendWorldMapMaterialWebGL(): boolean;
    /* _elMapTriangleData with room for additionalFloats more after _elMapTriangleWrite */
    _ensureLegendWorldMapTriangleCapacity(additionalFloats: number): Float32Array;
    _writeLegendWorldMapVertex(x: number, y: number, rgba: ArrayLike<number>): void;
    _writeLegendWorldMapSegment(x1: number, y1: number, x2: number, y2: number, lineWidth: number, rgba: ArrayLike<number>, relief?: 'rim' | 'debris'): void;
    /* [r, g, b, a] in 0..1 of an rgb()/rgba()/#hex colour (fallback, else white) */
    _legendWorldMapParseRGBA(value: unknown, fallback: unknown, alphaMultiplier?: number): number[];
    _flushLegendWorldMapTriangleBatch(): boolean;
    drawPixiLegendWorldMapMaterial(): boolean;
    drawLegendWorldSectorLabelsOnly(ctx: CanvasRenderingContext2D | null): void;
    _ensureLegendWorldMapFoodCapacity(instanceCount: number): Float32Array;
    _drawLegendWorldMapFoodInstances(instanceCount: number): boolean;
    drawPixiLegendWorldMapFood(cellsArray: ArrayLike<LmCell | null | undefined> | null): boolean;
    /* the GPU food of a pellet list (LM.food or a draw list), false: draw it on the canvas */
    drawPixiFoodList(list: ArrayLike<LmCell | null | undefined> | null): boolean;
    /* box: [x0, y0, x1, y1] (only those pellets), null: all of them */
    _lmFoodFlat(T: LmFoodFlat, list: ArrayLike<LmCell | null | undefined>, rb: boolean, fs: number, fc: string, box: number[] | null): boolean;
    _lmFoodFlatGrow(T: LmFoodFlat, k: number, n: number): void;
    _lmFoodInst(T: LmFoodFlatOk, S: LmFoodInstSlot, x0: number, y0: number, x1: number, y1: number): number;
    /* the pellets of a list for this frame's box (_lmFoodBoxV) and whether it is LM.food (_lmFoodMain) */
    _lmFoodPrep(list: ArrayLike<LmCell | null | undefined>): LmFoodFlatOk | null;
    /* true when the slot's instances were made again */
    _lmFoodFill(T: LmFoodFlatOk, S: LmFoodInstSlot): boolean;
    _lmFoodBoxV: number[] | undefined;
    _lmFoodMain: boolean;
    /* [r, g, b, alpha] in 0..1 of a CSS colour, null: no such colour */
    _lmFoodRGB(c: unknown): number[] | null;
    /* whether two pellets of one translucent colour of T overlap; its index array */
    /* a CSS colour as #rrggbb or rgba(r, g, b, a), '' for any other; its 1 x 1 canvas (undefined: not made, null: none) */
    _lmFoodCssHex(c: string): string;
    _lmFoodCssCtx?: CanvasRenderingContext2D | null;
    _lmFoodGpuOk(): boolean;
    drawPixiLegendWorldMapDebris(): boolean;
    /* assigned only */
    _elMapFoodColorCache: Map<string, number[]>;
    _elMapFoodData: Float32Array;
    _elMapScratchColor: number[];
    _elMapReliefRGBA?: number[];
    _elMapTriangleData: Float32Array;
    _elMapTriangleWrite: number;
    _lmFoodRgbMap: Map<unknown, number[] | null>;
    /* the flat pellets of LM.food (Tm) and of the other lists (To) */
    _lmFoodTm: LmFoodFlat;
    _lmFoodTo: LmFoodFlat;
    _lmFoodPrepMeta?: { prevList: unknown; foodOn: boolean; foodGen: number; init: boolean };
    _lmMapLogoPic?: LmBgPic | null;
    /* the map background pictures and Dying Light's scene light and fog (render-2d-map.js, #253 A1-08) */
    _lmMapBg: LmMapBackgroundState;
    /* ---- render-pixi-label-atlas.js: the label atlas, nick / mass textures, marks (teammate indicator,
     * chat bubble, FB badge, special effects, merge timer) drawn with the cell labels ---- */
    /* the atlas GLSL for that many banks (texture arrays) */
    _lmGlslTextAtlas(banks: number, sphere?: boolean): LmGlslPair;
    _lmGlslTextOwn(vs: string): LmGlslPair;
    /* the context of the label atlas and text textures: the PixiJS renderer's */
    _lmTextGl(peek?: boolean): WebGL2RenderingContext | null;
    /* labels can be made and drawn (the PixiJS label meshes) */
    _lmTextOk(): boolean;
    /* the atlas of gl (made when first needed), null: labels keep their own textures */
    _lmTextAtlasGet(): LmTextAtlas | null;
    _lmTextAtlasBank(a: LmTextAtlas, layers: number): boolean;
    _lmTextAtlasCheck(a: LmTextAtlas): void;
    _lmTextAtlasDrop(a: LmTextAtlas): void;
    _lmTextAtlasBankOf(a: LmTextAtlas, p: number): LmTextAtlasBank | null;
    /* uploads _textCanvas (w x h) into the entry's atlas slot or its own texture; at: the
     * _lmRasterText result ([w, h, x, y]: the text is on the staging canvas) */
    _lmTextStore(entry: LmTextEntry, w: number, h: number, at?: number[] | null): boolean;
    _lmTextAtlasSlot(a: LmTextAtlas, w: number, h: number, reclaim: boolean): LmAtlasSlot | null;
    _lmTextAtlasReclaim(a: LmTextAtlas, w: number, h: number): LmAtlasSlot | null;
    _lmTextAdopt(e: LmTextEntry): void;
    _lmTextAtlasPut(a: LmTextAtlas, slot: LmAtlasSlot, w: number, h: number): boolean;
    /* [x, y] of a w x h place on the staging canvas of a, null: none */
    _lmTextStageAt(a: LmTextAtlas, w: number, h: number): number[] | null;
    _lmTextStageFlush(): void;
    _lmTextStageQuarantine(a: LmTextAtlas, list: { slot?: LmAtlasSlot | null; ownTex?: WebGLTexture | null; ownEntry?: LmTextEntry | null }[]): void;
    _lmTextRecoverStage(): void;
    _lmTextStageBad?: { atlas: LmTextAtlas; slots: Set<LmAtlasSlot>; ownEntries?: Set<LmTextEntry> } | null;
    _lmTextRelease(e: LmTextEntry): void;
    /* alpha < 0 or none: the text alpha setting */
    _lmTextFlush(alpha?: number): void;
    /* how far below its box middle Canvas2D's label of a font of px pixels has its baseline */
    _lmLabelBase(px: number): number;
    /* the labels and marks of the GPU-drawn cells in cell order (the PixiJS label pass) */
    _lmTextPassCells(cells: ArrayLike<LmCell | null | undefined>): void;
    /* [w, h] of the text drawn on _textCanvas, null: nothing to draw; with stage, when it was
     * drawn on that atlas's staging canvas: [w, h, x, y] */
    _lmRasterText(text: string, font: string, fillStyle: string, strokeStyle: string | null | undefined, strokeWidth: number | undefined, stage?: LmTextAtlas | null): number[] | null;
    _lmRasterImage(src: LmMarkSource): number[] | null;
    _lmMassTexture(cell: LmCell, text: string, font: string, fillStyle: string, strokeStyle: string | null, strokeWidth: number): LmMassEntry | null;
    /* the mass text drawn from the glyph atlas; false: not drawn (the caller uses _lmMassTexture) */
    _lmMassGlyphDraw(text: string, font: string, fillStyle: string, strokeStyle: string | null, strokeWidth: number, worldX: number, worldY: number, offsetY: number, worldH: number, z: number, cell?: LmCell): boolean;
    _lmMassGlyph(gs: LmMassGlyphSet, c: number, frame: number, combo?: boolean): LmMassGlyph | null;
    _lmMassGlyphs: LmMassGlyphSet | null;
    _lmMassGlyphList: (LmMassGlyph | null)[];
    /* the mass text shown per cell and when it was set (massUpdateInterval) */
    _lmMassShown: WeakMap<LmCell, { txt: string; at: number }> | null;
    _lmTextFrameBegin(): void;
    _lmTextIdle(): void;
    /* targetWorldH <= 0: the texture's own height on screen */
    drawPixiTextQuad(texEntry: LmTextEntry | null, worldX: number, worldY: number, offsetY: number, targetWorldH: number, z: number): void;
    _lmMarkCtx(): LmMarkCtx;
    _lmMarkCtxMake(): LmMarkCtx;
    /* the image or canvas may be drawn into the text canvas (not cross-origin tainted) */
    _lmMkClean(src: LmFxPicture | null | undefined): boolean;
    /* w, h: none = the source's own size */
    _lmGlMarkQuad(src: LmMarkSource | null | undefined, x: number, y: number, w: number | undefined, h: number | undefined, z: number, alpha: number, cell?: LmCell | null): boolean;
    /* which: 0 FB badge / special effect (+ multibox ring), 1 teammate indicator, 2 chat bubble */
    _lmGlMarks(cell: LmCell, which: 0 | 1 | 2): void;
    /* true: the Expanding Land map deformation is on (c.dx / dy hold the moved centre) */
    _lmMarkAt(cell: LmCell, c: LmMarkCtx): boolean;
    _lmGlMerge(cell: LmCell): void;
    _lmGlFg(cell: LmCell, c: LmMarkCtx, y: number): void;
    _lmGlFgDone(cell: LmCell): boolean;
    _lmGlRingOne(cell: LmCell): void;
    _lmGlMarked(cell: LmCell): boolean;
    _lmGlMerged(cell: LmCell): boolean;
    /* alpha < 0: the text alpha setting (batched in the atlas) */
    _lmTextQuadAt(texEntry: LmTextEntry, worldX: number, worldY: number, halfW: number, halfH: number, offsetY: number, z: number, alpha: number): boolean;
    drawPixiCellText(cell: LmCell): void;
    /* assigned only */
    _lmClProbe: HTMLCanvasElement | null;
    _lmMassBusy: boolean;
    _lmMassBytes: number;
    _lmMassDeferred: number;
    _lmMassDrawn: number;
    _lmMassFont: string;
    _lmMassFontF: string;
    _lmMassFontW: string | number;
    _lmMassForced: number;
    _lmMassLag: number;
    _lmMassSpent: number;
    /* the nick raster time of this frame (ms) and the nicks drawn from their last raster over it (_lmNickTexture) */
    _lmNickSpent: number;
    _lmNickDeferred: number;
    /* #256: the nicks of this frame kept at a neighbouring raster size while the zoom glides
     * (_lmZoomMoving: setScale, over 1 % left to the target) */
    _lmNickHeld?: number | undefined;
    _lmZoomMoving?: boolean | undefined;
    _lmMassStyleMemo: { font: string | null; fill: string | null; stroke: string | null; sw: number; fontRev: number; style: string };
    _lmMassTex: Map<LmCell, LmMassEntry> | null;
    _lmMassTouched: number;
    _lmMassTrimSize: number;
    _lmMassTrimWait: number;
    _lmMkCtx: LmMarkCtx;
    _lmMkFail: boolean;
    _lmMkIds: number;
    _lmMkPt: LmElMapPoint;
    /* special effect sources that cannot be drawn on the GL marks (their cells fall back to Canvas2D) */
    _lmSpFxNoGl: Record<string, boolean>;
    _lmTextAtlas: LmTextAtlas | null;
    _lmTextAtlasOff: boolean;
    _lmTextBatchN: number;
    _lmTextBatchOn: boolean;
    _lmTextFrame: number;
    _lmTextIdleDraining: boolean;
    _lmTextIdleTimer: number;
    _lmTextPassAt: number;
    _lmTextTrimSize: number;
    _lmTextTrimWait: number;
    glTextAtlasBanks: number;
    glTextAtlasData: Float32Array;
    glTextAtlasMax: number;
    /* ---- render-pixi-gl.js: the raw WebGL2 calls (on the PixiJS renderer's context only):
     * the program cache and link, the skin arrays and put program, the label atlas copies ---- */
    _lmGlSt(gl: WebGL2RenderingContext): LmGlState;
    _lmGlStReset(gl: WebGL2RenderingContext): void;
    _lmGlProgram(gl: WebGL2RenderingContext, prog: WebGLProgram | null): void;
    /* gl is there and lost */
    _lmRawGlLost(gl: WebGL2RenderingContext | null | undefined): boolean;
    /* #201: a program link that does not wait (null: lost context); where it is (0 linking, 1 linked,
     * -1 failed and deleted; wait: ask without the extension); let go before it was adopted */
    _lmRawGlLinkStart(gl: WebGL2RenderingContext, vsSource: string, fsSource: string): LmGlLinkJob | null;
    _lmRawGlLinkPoll(gl: WebGL2RenderingContext, job: LmGlLinkJob, wait: boolean): number;
    _lmRawGlLinkFree(gl: WebGL2RenderingContext, job: LmGlLinkJob): void;
    /* #222: PixiJS takes the linked prog while make runs its program build (false: not taken, deleted) */
    _lmRawGlAdoptProgram(gl: WebGL2RenderingContext, prog: WebGLProgram, make: () => void): boolean;
    /* 115 P19: PixiJS's state cache reset after raw GL calls (P.rawGl), counted in lmCounters pixiResets */
    _lmPixiRawReset(P: { rawGl?: boolean; renderer?: { resetState?: () => void } | null } | null | undefined): void;
    /* MAX_TEXTURE_SIZE (0: not known) / MAX_ARRAY_TEXTURE_LAYERS (0: not known) */
    _lmRawGlMaxTex(gl: WebGL2RenderingContext | null | undefined): number;
    _lmRawGlMaxLayers(gl: WebGL2RenderingContext): number;
    _lmRawGlAttribs(gl: WebGL2RenderingContext | null | undefined): WebGLContextAttributes | null;
    /* why prog did not link (its info log), or null: linked or the context is lost */
    _lmRawGlLinkFail(gl: WebGL2RenderingContext, prog: WebGLProgram): string | null;
    /* lets go of a context PixiJS made and never adopted */
    _lmRawGlRelease(gl: WebGL2RenderingContext): void;
    /* depth function LEQUAL (true) or the GL default LESS */
    _lmRawGlDepth(gl: WebGL2RenderingContext, lequal: boolean): void;
    _lmRawGlInstPointers(gl: WebGL2RenderingContext, prog: LmPixiWorldProgram, inst: readonly LmPixiInstanceAttr[], stride: number, off: number): void;
    /* mips: tex has mip levels, sampled LINEAR_MIPMAP_LINEAR */
    _lmRawGlArrayInit(gl: WebGL2RenderingContext, tex: WebGLTexture, unit1: boolean, mips?: boolean): void;
    _lmRawGlArrayUnbind(gl: WebGL2RenderingContext): void;
    /* src (size x size) into layer z of the texture array dst, from src itself */
    _lmRawGlLayerPut(gl: WebGL2RenderingContext, dst: LmSkinArray, z: number, size: number, src: LmSkinNode): void;
    /* the mip levels 1 .. levels - 1 of layer z of arr from its base level (size x size); false: not made */
    _lmRawGlLayerMips(gl: WebGL2RenderingContext, arr: LmSkinArray, z: number, size: number, levels: number): boolean;
    /* tex sampled from its base level only (linear) */
    _lmRawGlArrayNoMips(gl: WebGL2RenderingContext, tex: WebGLTexture): void;
    /* #214: n x n RGBA texels at (x, y) of a level of layer z, null when not readable */
    _lmRawGlLayerTexels(gl: WebGL2RenderingContext, arr: WebGLTexture, level: number, z: number, x: number, y: number, n: number): Uint8Array | null;
    /* the read / draw framebuffer pair of the skin mip blits, of context gl in generation gen */
    _lmMipFb: { gl: WebGL2RenderingContext; gen: number; r: WebGLFramebuffer; d: WebGLFramebuffer } | null;
    /* the GPU skin put: src into layer z of arr through the put program g; false: not drawn */
    _lmRawGlSkinDraw(gl: WebGL2RenderingContext, g: NonNullable<DrawRender['_lmSkinPut']>, src: LmSkinNode, arr: LmSkinArray, z: number, size: number): boolean;
    _lmRawGlFence(gl: WebGL2RenderingContext): WebGLSync | null;
    _lmRawGlSyncDone(gl: WebGL2RenderingContext, sync: WebGLSync): boolean;
    _lmRawGlSyncFree(gl: WebGL2RenderingContext, sync: WebGLSync): void;
    /* the collected errors (up to 4) include OUT_OF_MEMORY */
    _lmRawGlOom(gl: WebGL2RenderingContext): boolean;
    _lmRawGlUnit0(gl: WebGL2RenderingContext): void;
    /* e's own texture copied into slot of bank; false: a step failed */
    _lmRawGlAdopt(gl: WebGL2RenderingContext, a: LmTextAtlas, e: LmTextEntry, slot: LmAtlasSlot, bank: LmTextAtlasBank): boolean;
    /* _textCanvas (w x h) into slot of bank (null: missing); false: not done */
    _lmRawGlAtlasPut(gl: WebGL2RenderingContext, a: LmTextAtlas, bank: LmTextAtlasBank | null, slot: LmAtlasSlot, w: number, h: number): boolean;
    /* premultiplied 2D canvas -> unpremultiplied tex via _lmSkinPut LUT draw; false: fallback needed */
    _lmRawGlUnpremulToTex(gl: WebGL2RenderingContext, holder: { preTex?: WebGLTexture | null | undefined; preW?: number | undefined; preH?: number | undefined; unpremulOk?: boolean | undefined; unpremulFb?: WebGLFramebuffer | null | undefined; unpremulTex?: WebGLTexture | null | undefined }, fb: WebGLFramebuffer, dstTex: WebGLTexture, src: HTMLCanvasElement, w: number, h: number, fullW: number, fullH: number): boolean;
    /* the stage up once and its labels copied into their slots; throws on a failure */
    _lmRawGlStageCopy(gl: WebGL2RenderingContext, a: LmTextAtlas, st: LmTextStage, list: LmTextStage['list']): void;
    /* the context handed back after a raw GL upload into a (_lmRawGlAtlasPut, _lmRawGlStageCopy) */
    _lmRawGlRestore(gl: WebGL2RenderingContext, a: LmTextAtlas, preSet: boolean, prevPre: number | boolean): void;
    _lmRawGlAtlasFree(gl: WebGL2RenderingContext, atl: LmTextAtlas): void;
    /* a label's own texture written (tex null: make() gives it); the texture, or null */
    _lmRawGlOwnPut(gl: WebGL2RenderingContext, tex: WebGLTexture | null, make: () => WebGLTexture | null | undefined, stage: LmTextStage | null | undefined, at: number[] | null | undefined, w: number, h: number, defer?: boolean): WebGLTexture | null;
    /* 115 P22: GPU timer queries (EXT_disjoint_timer_query_webgl2): the extension (null: none); a
     * TIME_ELAPSED query active on gl (anyone's); a new query (null: not made); begin / end; the
     * disjoint flag (read once per poll); a result in ns (-1: not available yet; never waits); delete */
    _lmRawGlTimerExt(gl: WebGL2RenderingContext): LmTimerQueryExt | null;
    _lmRawGlQueryBusy(gl: WebGL2RenderingContext, ext: LmTimerQueryExt): boolean;
    _lmRawGlQueryNew(gl: WebGL2RenderingContext): WebGLQuery | null;
    _lmRawGlQueryBegin(gl: WebGL2RenderingContext, ext: LmTimerQueryExt, q: WebGLQuery): void;
    _lmRawGlQueryEnd(gl: WebGL2RenderingContext, ext: LmTimerQueryExt): void;
    _lmRawGlDisjoint(gl: WebGL2RenderingContext, ext: LmTimerQueryExt): boolean;
    _lmRawGlQueryResult(gl: WebGL2RenderingContext, q: WebGLQuery): number;
    _lmRawGlQueryFree(gl: WebGL2RenderingContext, q: WebGLQuery): void;
    /* the GPU scopes of the present (clientProfiler.gpu): a scope of label begun (its slot, -1: none;
     * never throws), ended; the results polled (once per frame); P's queries let go */
    _lmTimerBegin(P: LmPixiState, label: LmGpuScope): number;
    _lmTimerEnd(P: LmPixiState, i: number): void;
    _lmTimerPoll(P: LmPixiState, T: LmGpuTimerState, gl: WebGL2RenderingContext, ext: LmTimerQueryExt, g: LmClientGpu): void;
    _lmTimerForget(T: LmGpuTimerState, g: LmClientGpu, why: LmGpuDrop): void;
    _lmTimerDispose(P: LmPixiState): void;
    /* ---- render-scene-gate.js: canvases (setCanvas, initOverlayCanvas, resizeCanvas) and
     * canUseWebGLScene with its overlay mark boxes ---- */
    _lmGridGlView(scale: number, width: number, height: number): boolean;
    setCanvas(): void;
    _lmGlslGrid(): LmGlslPair;
    initOverlayCanvas(): void;
    /* padding: world units around the view (none: 250) */
    _isCellInsideFrame(cell: LmCell | null | undefined, padding?: number): boolean;
    /* the cells of this frame can be drawn by WebGL (else why: _lmGlWhy, a GLW value) */
    canUseWebGLScene(cellsArray: ArrayLike<LmCell | null | undefined>): boolean;
    /* why WebGL did not draw a frame (diagnostics); GLW_IDS: their names */
    GLW: LmGlWhyCodes;
    /* ---- the PixiJS renderer: render-pixi-init.js, render-pixi-cells.js, render-pixi-world.js and the other
     * render-pixi-* files (the PixiJS objects: the pixi.js types of pixi-global.d.ts) ---- */
    _lmPixi: LmPixiState | null | undefined;
    /* the PixiJS candidate loading (the Canvas2D painters draw), until it is adopted (_lmPixiAdopt) */
    _lmPixiWait: LmPixiState | null | undefined;
    _lmPixiInitFlight?: LmPixiState | null;
    _lmPixiCanvasFlight?: LmPixiState | null;
    /* another init in flight holds a candidate of kind back (a timed-out one: not the canvas backend) */
    _lmPixiFlightBlocks(P: LmPixiInitState | null, kind: LmPixiBackendKind | ''): boolean;
    _lmPixiFail(e: unknown, reason?: 'canvas-detached'): void;
    _lmPixiDisposeInit(P: LmPixiState): void;
    _lmPixiMarkLost(P: LmPixiState): boolean;
    _lmPixiPollLost(P: LmPixiState): boolean;
    _lmPixiFreeOwnedDraws(P: LmPixiState): void;
    _lmPixiCanvasTexture(canvas: HTMLCanvasElement, w: number, h: number): { src: LmPixiSlotSource, tex: LmPixiSlotTexture };
    _lmPixiBridgeFree(B: LmPixiBridgeState | null | undefined): void;
    /* a texture and its source released once (the texture with its source, else the source alone) */
    _lmPixiTexFree(tex: LmPixiDestroyable | null | undefined, src: LmPixiDestroyable | null | undefined): void;
    _lmPixiUrl: string;
    _lmPixiStart(): LmPixiInitState['promise'];
    _lmPixiAdopt(P: LmPixiInitState): void;
    _lmPixiCachesReset(): void;
    /* #115 P07: the profiler report's texture memory estimate (render-pixi-init.js); null without PixiJS */
    _lmPixiTexMemEstimate(): LmTexMemEstimate | null;
    _lmPixiWaitEnd(P: LmPixiInitState): void;
    _lmPixiDrop(): void; _lmPixiBuild(P: LmPixiInitState): void;
    _lmPixiRefreshSpecialMaxTextureSize(P: LmPixiInitState): void;
    _lmPixiLossWatch(P: LmPixiInitState): void; _lmPixiLinkWatch(P: LmPixiInitState): void;
    _lmPixiWarmStart(P: LmPixiInitState): void; _lmPixiWarmSys(P: LmPixiInitState): LmPixiProgramBuild | null;
    _lmPixiWarmProgs(P: LmPixiInitState): LmPixiWorldProgram[]; _lmPixiWarmFill(P: LmPixiInitState, gl: WebGL2RenderingContext): void;
    _lmPixiWarmStep(P: LmPixiInitState): void; _lmPixiWarmEnd(P: LmPixiInitState): void;
    _lmPixiWarmOptional(P: LmPixiInitState): LmPixiWorldProgram[]; _lmPixiWarmDrop(P: LmPixiInitState, progs: LmPixiWorldProgram[]): void;
    _lmPxArenaReset(A: LmPixiTextArena): void;
    _lmPxRunDraw(r: LmPixiRunRenderer, D: LmPixiInitRun): void;
    _lmPxSettle(P: LmPixiInitState): void; _lmPxVisDefer(m: LmPixiInitPart): void;
    _lmPixiBridge(canvas: HTMLCanvasElement): LmPixiBridgeLive;
    _lmPixiBridgeSync(B: LmPixiBridgeLive): void;
    _lmPixiInk(P: LmPixiInitState): void; _lmPixiInkSkip(img: unknown): boolean;
    _lmPixiInkOff(P: LmPixiInitState): void; _lmPixiInkOut(ctx: LmPixiInkContext, a: ArrayLike<unknown>): boolean;
    _lmPixiInkClear(w: number, h: number): void; _lmPixiInkHeld(ctx: LmPixiInkContext): boolean;
    _lmPixiExtras(P: LmPixiInitState, on: boolean): void;
    _lmPixiOverlay(P: LmPixiInitState): void;
    _lmPixiOverlayFade(P: LmPixiInitState, L: LmPixiInitContainer): boolean;
    _lmPixiOverlayFree(P: LmPixiInitState): void;
    _lmPixiPie(P: LmPixiInitState, L: LmPixiInitContainer): boolean;
    _lmPixiOverlayMissed(shown: boolean): void;
    _lmPixiExtrasList(main: HTMLCanvasElement): HTMLCanvasElement[];
    /* its computed visibility is hidden (such a canvas is not shown in the stage) */
    _lmPixiElHidden(c: HTMLCanvasElement): boolean;
    _lmPxExS?: LmPixiExtrasState | null;
    _lmPixiFxBuild(P: LmPixiInitState | LmFxBuildState): void; _lmPixiFxFrame(P: LmPixiInitState | LmFxRuntimeState): void;
    _lmPixiSlotFree?(S: LmPixiRasterSlot): void;
    _lmPixiRasterResize?(S: LmPixiRasterSlot, X: LmPixiApi, nw: number, nh: number): void;
    /* PixiJS failed on this page */
    _lmPixiOff: boolean | undefined;
    pixiCanvas: HTMLCanvasElement | null;
    /* PIXI.VERSION of the vendored bundle: a window.PIXI of another version is not used */
    _lmPixiVer: string;
    _lmPixiSetCanvas(kind?: LmPixiBackendKind): boolean;
    /* the PixiJS backends of this page in order; the next one ('' when used up); the one of a state */
    _lmPixiChain(): LmPixiBackendKind[];
    _lmPixiKind(): LmPixiBackendKind | '';
    _lmPixiBackendOf(P: LmPixiState): LmPixiBackendKind;
    /* the step of _lmPixiChain the next candidate is made for (_lmPixiFail moves it) */
    _lmPixiStep?: number;
    _lmPixiCreate(P: LmPixiInitState, X: LmPixiApi, stale: () => boolean): Promise<LmPixiInitRenderer | null> | null;
    _lmPixiInitBegin(P: LmPixiInitState, R: LmPixiInitRenderer | null): void;
    _lmPixiBackendBad(P: LmPixiInitState, R: LmPixiInitRenderer): string;
    _lmPixiCtxGone(P: LmPixiInitState): boolean;
    _lmPixiGpuWatch(P: LmPixiInitState): void;
    /* the failure chain (_lmPixiFail): the current backend made again once (_lmPixiRebuilt), then the
     * next; _lmPixiRetryAt: -1 armed, then the frame time of the next candidate, 0 none */
    _lmPixiFailStep(P: LmPixiInitState): 'rebuild' | 'next' | '';
    _lmPixiRebuilt?: boolean;
    _lmPixiRetryAt?: number;
    /* the renderer setting changed: _lmPixiTick lets a PixiJS of another backend go */
    _lmPixiRechain?: boolean;
    /* setCanvas at boot: PixiJS's load starts now (true), the Canvas2D painters draw until it is adopted (#74 B3) */
    _lmPixiBoot(): boolean;
    /* setCanvas set the page's layers up (_lmPixiBoot): an adopted PixiJS gets their z order and sizes */
    _lmPixiLayers?: boolean;
    _lmPixiRetryMs: number;
    /* 'pixi-webgl', 'pixi-webgpu', 'pixi-canvas' or 'canvas' as its text (the one drawing now without kind) */
    _lmPixiBackendLabel(kind?: string): string;
    /* one toast per page when another backend draws from now on (_lmPixiNoticed) */
    _lmPixiNotice(kind: string): void;
    _lmPixiNoticed?: boolean;
    /* WebGL2 here (a PixiJS context lost since: _lmGlLost, else one test of a scratch canvas: _lmGl2Has) */
    _lmGl2Ok(): boolean;
    _lmGl2Has: boolean | undefined;
    _lmPixiActive(): boolean;
    /* the PixiJS canvas backend draws this frame (no GPU part is asked for) */
    _lmPixiCanvasActive(): boolean;
    /* 0, or the GLW reason the PixiJS scene cannot be tried */
    _lmPixiCan(): number;
    _lmPixiResize(): void;
    _lmPixiFrameStart(): void;
    /* every frame (_lmGlFrameStart): load, adopt, drop PixiJS, or its frame start */
    _lmPixiTick(now: number): void;
    _lmPixiSettingChanged(): void;
    _lmPixiPresent(): boolean;
    drawPixiCellScene(cellsArray: ArrayLike<LmCell | null | undefined>): boolean;
    /* #222 Legend 3D (render-pixi-cells.js): the 3D Graphics setting's mode (see lm3dState there) */
    lm3dState(): LmLegend3dState;
    _lm3dMake(P: LmPixiCellState): LmPixiSphere3d | string;
    _lm3dFree(list: (LmPixiDestroyable | null | undefined)[]): void;
    _lm3dFoodProg(P: LmPixiWorldState): LmPixiWorldProgram | null;
    _lm3dPictureProg(P: LmPixiWorldState): LmPixiWorldProgram | null;
    _lmGlslSpherePicture(): LmGlslPair;
    _lm3dCellArena(P: LmPixiCellState): void;
    _lm3dPut(P: LmPixiCellState): void;
    _lm3dPrep(P: LmPixiCellState, jelly: boolean): boolean;
    _lm3dFrame(P: LmPixiCellState, jelly: boolean, ord: boolean, n: number): void;
    _lm3dRoll(cell: LmCell): LmRoll3d;
    /* #252: a life's starting turn from its id, and the shown turn (roll after start) */
    _lm3dSeed(st: LmRoll3d, id: CellId | number): void;
    _lm3dWorld(): number;
    _lm3dShow(st: LmRoll3d): void;
    /* #252 L3D-I01: the frame's 3D bodies given up with its scene */
    _lm3dAbort(): void;
    _lm3dFoodUnshown(): void;
    /* #252 L3D-R21: the stage let go (_lmPixiDrop) */
    _lm3dDrop(): void;
    _lm3dInherit(piece: LmCell, parent: LmCell): void;
    _lm3dCells(max: number): Float32Array;
    _lm3dJelly(cap: number): Float32Array;
    _lm3dPut4(o: Float32Array, k: number, cell: LmCell, lit: boolean, still: boolean, jelly?: boolean): void;
    _lm3dSqK(cell: LmCell): number;
    _lm3dCrackSeed(cell: LmCell): number;
    _lm3dStretchSet(cell: LmCell, st: LmRoll3d): number;
    _lm3dMother(cell: LmCell, st: LmRoll3d, now: number, dt: number): void;
    _lm3dAnti(cell: LmCell, st: LmRoll3d, now: number, dt: number, rk: number, fresh: boolean): void;
    _lm3dAntiMap(r: number): number;
    _lm3dAntiHold(on: number, r: number): number;
    _lm3dAnt?: { bl: number } | undefined;
    _lm3dJellyPut(o: Float32Array, v0: number, fill: number, v1: number, cell: LmCell, lit: boolean, still: boolean, d: Float32Array, stride: number, tr: number, virusContour?: LmJellyPacked | null): void;
    /* the nick printed on its ball (render-pixi-text.js) */
    _lm3dNick(e: LmTextEntry, cell: LmCell, offY: number, worldH: number, z: number, mass?: boolean): boolean;
    _lm3dCode(e: LmTextEntry): number | undefined;
    _lm3dFit(cell: LmCell, hw: number, hh: number, offY: number, kind: number): number;
    _lm3dOn(st: LmRoll3d, kind: number, on: boolean): void;
    _lm3dPush(e: LmTextEntry, cell: LmCell, px: number, py: number, dx: number, hw: number, hh: number, offY: number, z: number, k: number): boolean;
    _lm3dNickFlush(P: LmPixiCellState): void;
    _lmVariantLink(gl: WebGL2RenderingContext, S: LmGlLinkSet, progs: LmPixiWorldProgram[]): boolean;
    _lmVariantUnlink(S: LmGlLinkSet, gl: WebGL2RenderingContext): void;
    _lmVariantReady(P: LmPixiCellState, S: LmGlLinkSet): number;
    /* the frame (_glSkinFrame) the packers write orientations in and the nicks are printed in (0:
     * none); why the last scene was classic; frames drawn 3D and classic; the one console note */
    _lm3dOnF?: number; _lm3dText?: number; _lm3dWhy?: string; _lm3dN?: { on: number; classic: number; ordered: number; made: number };
    /* the frame (_jellyFrameId) last drawn 3D, and the one _lm3dWhy was decided in */
    _lm3dDrawnF?: number; _lm3dWhyF?: number; _lm3dNoted?: boolean;
    /* #252: whether the frame drawn 3D was ordered (L3D-I01), the frame whose food was lit (L3D-I02), the seed scratch */
    _lm3dDrawnOrd?: boolean; _lm3dFoodF?: number; _lm3dShownF?: number; _lm3dU?: number[]; _lm3dWs?: string; _lm3dWk?: number;
    /* the orientation arrays (body instances, jelly fill vertices) and the queued nicks */
    _lm3dCO?: Float32Array; _lm3dJO?: Float32Array; _lm3dNickN?: number; _lm3dR?: number; _lm3dNickData?: Float32Array;
    _lmPixiAbortCellScene?(P: LmPixiState): void;
    _lmPixiBindBanks(res: Record<string, unknown>, a: LmTextAtlas, P: LmPixiTextState): void;
    _lmPixiTextBeginOnce?(): boolean;
    _lmTextOwnFree(e: LmTextEntry): void;
    _lmPixiOwnRetire?(P: LmPixiState): void;
    _lmPixiTextOwnPut?(e: LmTextEntry, w: number, h: number, at: number[] | null | undefined, stage: LmTextStage | null | undefined): boolean;
    _lmPixiTextOwnQuad?(e: LmTextEntry, x: number, y: number, hw: number, hh: number, oy: number, z: number, alpha: number): boolean;
    /* ordered mode (P7, render-pixi-cells.js): canUseWebGLScene, then the ordered frame where it helps */
    _lmPixiCanScene(cellsArray: ArrayLike<LmCell | null | undefined>): boolean;
    /* this frame is (being checked as) an ordered one; its marks go in their cells' places (slots) */
    _lmPxOrd: boolean | undefined;
    _lmPxSlots: boolean | undefined;
    /* the 2D context of this cell's place in the ordered cell order, null: none */
    _lmPixiSlotOf(cell: LmCell): CanvasRenderingContext2D | null;
    /* _lmFgFor: a slot context's transform moved to its box */
    _lmPixiSlotShift(fg: CanvasRenderingContext2D & { _lmPxOx: number, _lmPxOy: number }): void;
    /* render-pixi-text.js */
    /* the opponent colour band of a GPU cell (Cell.draw, the PixiJS band mesh), null: none */
    _lmOppBand(cell: LmCell): string | null;
    /* its frame-wide half: false when no cell can have a band this frame (#256) */
    _lmOppBandOn(): boolean;
    /* the frame PixiJS drew the bands in (Cell.draw leaves them out then) */
    _lmOppBandsAt: number | undefined;
    _lmPixiCellsBuild(P: LmPixiCellState): void;
    _lmPixiJellyBuild(P: LmPixiCellState): void;
    _lmPixiBandsBuild(P: LmPixiCellState): void;
    _lmPixiBands(cells: ArrayLike<LmCell | null | undefined>, jelly: boolean): void;
    _lmPixiJellyUpload<T extends LmPixiWorldData>(buf: LmPixiWorldBuffer<T>, data: T, from: number, to: number, geom?: LmPixiWorldGeometry): void;
    _lmPxUnloadPrivateBuffers(geom: LmPixiWorldGeometry, vb?: LmPixiWorldBuffer<LmPixiWorldData> | null, ib?: LmPixiWorldBuffer<LmPixiWorldData> | null): void;
    _lmPixiJellySubmit(P: LmPixiCellState, ord: boolean): void;
    _lmPixiSkinsMake(): void; _lmPixiSkinsReset(): void;
    _lmSkinPutGl?: WebGL2RenderingContext | null;
    _lmPixiOrdOk(): boolean; _lmPixiOrdBegin(P: LmPixiCellState): LmPixiOrderedState;
    _lmPxOne?: (LmCell | null)[]; _lmPxStrict?: boolean;
    _lmPixiOrdText(O: LmPixiOrderedState, m0: number): void;
    _lmPxBoxHit(b: Float64Array, n: number, u: number[] | Float64Array, x0: number, y0: number, x1: number, y1: number): boolean;
    _lmPixiJellyBounds(ci: number, O: LmPixiOrderedState, x: number, y: number, R: number): number[];
    _lmPixiOrdAdd(c: LmCell): void; _lmPixiOrdEmit(): void; _lmPixiOrdFlush(): void;
    _lmPixiCellArena(P: LmPixiCellState): LmPixiTextArena;
    _lmPixiOrdSeg(P: LmPixiCellState, k: number): LmPixiBodyRuns;
    _lmPixiOrdJSeg(P: LmPixiCellState, k: number): LmPixiJellyRuns;
    _lmPixiOrdShRun(P: LmPixiCellState): LmPixiCellRun;
    _lmPixiReplayMatrix(): number[] | null; _lmPixiReplayFilters(): LmFxFilter[] | null; _lmPixiReplay(P: LmPixiCellState): void;
    _lmPixiSlotBounds(c: LmCell, P: LmPixiCellState, O: LmPixiOrderedState, out: Float64Array): boolean;
    /* C1: the virus glow's shift by the cell shadow offsets (world units at px canvas pixels per unit),
     * its scratch pair (_lmPixiOrdAdd); C4: the 2D context measuring a chat line not drawn yet */
    _lmPixiVirusGlowShift(out: number[] | Float32Array, px: number): void;
    _lmPixiVirusShadowPic(c: LmCell, P: LmPixiCellState, O: LmPixiShadowParams): LmPixiVirusShadowPic | null;
    /* #233: the cell shadow values and soft discs shared by the ordered runs and the depth tested pass */
    _lmPixiShadowParams(P: LmPixiCellState, O: LmPixiShadowParams): void;
    _lmPixiShadowDisc(O: LmPixiShadowParams, ci: number, jo: number, x: number, y: number, r: number, vir: boolean, out: Float64Array): boolean;
    _lmPixiShadowWrite(O: LmPixiShadowParams, s: Float64Array, D: Float32Array, p: number): void;
    _lmPixiShadowContactWrite(O: LmPixiShadowParams, s: Float64Array, D: Float32Array, p: number): void;
    _lmJellyGlowPx(): number;
    _lmPixiShadowOk(): boolean;
    _lmPixiShadowMake(P: LmPixiCellState): LmPixiShadowPass | null;
    _lmPixiShadowNeed(): boolean;
    _lmPixiShadowReady(need: boolean): boolean;
    /* DLM-R10: both programs of the pass linked and handed to PixiJS in this context generation (false:
     * pending, lost, or failed: the pass retired for the generation) */
    _lmPixiShadowLinked(P: LmPixiCellState, S: LmPixiShadowPass): boolean;
    _lmPixiShadowRetire(P: LmPixiCellState, gen: number): void;
    _lmGlslVirusQuad(): LmGlslPair;
    _lmPixiShadowQuad(P: LmPixiCellState, S: LmPixiShadowPass, e: LmPixiVirusShadowPic, b: Float64Array, z: number): void;
    _lmPixiShadowNext(S: LmPixiShadowPass): number;
    _lmPixiGlowPut(S: LmPixiShadowPass, c: LmCell, rgba: number[], x: number, y: number, r: number, z: number, half: number, skin: number): void;
    _lmPixiShadowPass(cellsArray: ArrayLike<LmCell | null | undefined>, jelly: boolean): boolean;
    _lmPixiVirusShadowSprite(P: LmPixiCellState, e: LmPixiVirusShadowPic, b: Float64Array): LmPixiSlotSprite;
    _lmPixiVirusShadowSweep(P: LmPixiCellState, all: boolean): void;
    _lmPixiVirusShadowDrop(e: LmPixiVirusShadowPic): void;
    _lmPixiVirusShadowFree(P: LmPixiCellState): void;
    _lmPixiGlowAt?: number[];
    _lmPixiChatCtx?: CanvasRenderingContext2D | null;
    _lmPixiSlotShouldResize(S: LmPixiRasterSlot, bw: number, bh: number, nw: number, nh: number, f: number, prevBytes: number): boolean;
    _lmPixiFrameEffectBudget(): LmLiveEffectBudget | null;
    _lmPixiLiveBudgetFits(b: LmLiveEffectBudget, n: number, pixels: number, glows?: number, glowPixels?: number, polySlots?: number, polyPixels?: number): boolean;
    _lmPixiPublishRemovedEffectBudget(specialBudget: LmFxEffectBudget | null, polygonPixels: number, polySlots?: number, polyPixels?: number): void;
    _lmPixiIsRasterPinned(src: object | null | undefined): boolean;
    _lmPixiPinRaster(src: object): boolean;
    _lmPixiUnpinRaster(src: object): void;
    _lmPixiCowCanvas(src: LmTxtCanvas | null | undefined): { canvas: LmTxtCanvas; ctx: LmLabelTextContext } | null;
    _lmPixiLiveRectPlacement(P: LmPixiCellState, S: LmPixiRasterSlot, style: CanvasRenderingContext2D | LmLiveSuffixState, wx: number, wy: number, ww: number, wh: number): LmLiveRectPlacement | null;
    _lmPixiLiveSkinPlacement(P: LmPixiCellState, S: LmPixiRasterSlot, style: CanvasRenderingContext2D, x: number, y: number, r: number): boolean;
    _lmPixiJellySnapshot(cell: LmCell): { pts: Float64Array; count: number; minEdgeDist: number; maxR: number } | null;
    _lmPixiSuffixState(style: CanvasRenderingContext2D): LmLiveSuffixState;
    _lmPixiSuffixHasBody(tx: LmLiveSuffixTx): boolean;
    _lmPixiSuffixTarget(cell: LmCell, style: CanvasRenderingContext2D, allowShadow: boolean, allowJelly: boolean, mirror?: boolean, allowSpecialHue?: boolean): { tx: LmLiveSuffixTx; target: LmLiveTailTarget } | null;
    _lmPixiSpecialOrder(tx: LmLiveSuffixTx): number;
    _lmPixiSuffixRecord(tx: LmLiveSuffixTx, order: number, op: LmLiveSuffixOp): boolean;
    _lmPixiLiveSourceValid(op: LmLiveSuffixPicture): boolean;
    _lmPixiLiveTailBorrowable(P: LmPixiCellState, pool: LmLivePoolContainer, node: LmPixiWorldNode | null | undefined): boolean;
    _lmPixiLiveMaskReserveAbort(t: LmLiveTailTarget, nodes: LmPixiWorldNode[], spriteBefore: number, graphicBefore: number, operationActiveN: number): void;
    _lmPixiLiveTailInsert(t: LmLiveTailTarget, nodes: LmPixiWorldNode[], configure: () => void): 'committed' | 'failed';
    _lmPixiLiveBodyCommit(t: LmLiveTailTarget, op: LmLiveSuffixPicture, shadowPlan: LmPolygonShadowPlan | null): boolean;
    _lmPixiLivePictureCommit(t: LmLiveTailTarget, op: LmLiveSuffixPicture): boolean;
    _lmPixiLiveCircleCommit(t: LmLiveTailTarget, x: number, y: number, r: number, width: number, rgba: number[], st: LmLiveSuffixState, isFill: boolean, shadowPlan: LmPolygonShadowPlan | null, jelly?: LmLiveSuffixJelly): boolean;
    _lmPixiPlanOpShadow(op: LmLiveSuffixOp, px: number, dpr: number, budget: LmLiveEffectBudget): { has: boolean; valid: boolean; plan: LmPolygonShadowPlan | null };
    _lmPixiSuffixReplay(tx: LmLiveSuffixTx): void;
    _lmPixiSuffixBarrier(cell: LmCell): void;
    _lmPixiSuffixFinish(cell: LmCell): void;
    _lmPixiSuffixCommitOp(t: LmLiveTailTarget, op: LmLiveSuffixOp, mirror?: boolean): boolean;
    _lmPixiMirrorOwned(P: LmPixiCellState, S: LmPixiRasterSlot, tx: LmLiveSuffixTx, f: number): boolean;
    _lmPixiMirrorReady(P: LmPixiCellState, S: LmPixiRasterSlot, tx: LmLiveSuffixTx, f: number, expectedVisible?: boolean): boolean;
    _lmPixiMirrorPrefixIntact(t: LmLiveTailTarget, original: readonly LmPixiWorldNode[], slot: LmPixiWorldNode): boolean;
    _lmPixiMirrorRollback(t: LmLiveTailTarget): void;
    _lmPixiMirrorFinish(P: LmPixiCellState, S: LmPixiRasterSlot, tx: LmLiveSuffixTx, f: number): void;
    _lmPixiJellyRasterProbeEnabled(): boolean;
    _lmPixiConfirmJellyRasterBody(cell: LmCell, style: CanvasRenderingContext2D): void;
    _lmPixiRasterTx(cell: LmCell): LmLiveSuffixTx | null;
    _lmPixiRasterTicket(cell: LmCell, style: CanvasRenderingContext2D, tx: LmLiveSuffixTx): LmLiveRasterTicket | null;
    _lmPixiRasterSameMatrix(style: CanvasRenderingContext2D, state: LmLiveSuffixState): boolean;
    _lmPixiRasterConfirm(ticket: LmLiveRasterTicket, painted: boolean): boolean;
    _lmPixiSuffixJellySkinRaster(cell: LmCell, style: CanvasRenderingContext2D, img: LmFxPicture, x: number, y: number, w: number, h: number, width: number, color: string): LmLiveRasterTicket | null;
    _lmPixiLiveJellySkinCommit(t: LmLiveTailTarget, op: LmLiveSuffixJellySkin): boolean;
    _lmPixiRasterObserve(cell: LmCell, style: CanvasRenderingContext2D, tx: LmLiveSuffixTx, capture: () => boolean, paint: () => void): boolean;
    _lmPixiSuffixPaintRing(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, ring: LmMbRing): boolean;
    _lmPixiSuffixPaintLabel(cell: LmCell, style: CanvasRenderingContext2D, kind: 'nick' | 'mass' | 'merge' | 'chat', img: LmFxPicture, x: number, y: number, w: number, h: number): boolean;
    _lmPixiSuffixClipPicture(cell: LmCell, style: CanvasRenderingContext2D, img: LmFxPicture, x: number, y: number, r: number, sx: number, sy: number, videoURL?: string): boolean;
    _lmPixiLiveClipCommit(t: LmLiveTailTarget, op: LmLiveSuffixPicture): boolean;
    _lmPixiLiveClipSourceValid(op: LmLiveSuffixPicture): boolean;
    _lmPixiSuffixBand(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): boolean;
    _lmPixiSuffixBody(cell: LmCell, style: CanvasRenderingContext2D, img: LmFxPicture, x: number, y: number, r: number, color: string, eligible: boolean): boolean;
    _lmPixiSuffixContour(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, width: number, color: string, eligible: boolean): boolean;
    _lmPixiSuffixJelly(cell: LmCell, style: CanvasRenderingContext2D, width: number, color: string, isContour: boolean, eligible: boolean, rasterBacked?: boolean): boolean;
    _lmPixiSuffixVirus(cell: LmCell, style: CanvasRenderingContext2D, phase: 'fill' | 'stroke', x: number, y: number, r: number, dynamic: boolean, eligible: boolean): boolean;
    _lmPixiSuffixVirusSpike(cell: LmCell, style: CanvasRenderingContext2D, path: Path2D, radius: number, depth: number): boolean;
    _lmPixiStaticVirusBounds(cell: LmCell, cap: LmStaticVirusBodyCapture): { minEdgeDist: number; maxR: number } | null;
    _lmPixiSuffixStaticVirus(cell: LmCell, style: CanvasRenderingContext2D, phase: 'fill' | 'stroke', cap: LmStaticVirusBodyCapture): boolean;
    _lmPixiVirusSlotSafe(cell: LmCell): boolean;
    _lmPixiSuffixSkin(cell: LmCell, style: CanvasRenderingContext2D, img: LmFxPicture, x: number, y: number, w: number, h: number): boolean;
    _lmPixiSuffixSpecial(cell: LmCell, style: CanvasRenderingContext2D, name: string, img: LmFxPicture, x: number, y: number, w: number, h: number, mirror?: boolean): boolean;
    _lmPixiSuffixPaintSpecial(cell: LmCell, style: CanvasRenderingContext2D, name: string, img: LmFxPicture, x: number, y: number, w: number, h: number, paint: () => void): boolean;
    _lmPixiLiveSpecialSourceValid(op: LmLiveSuffixPicture): boolean;
    _lmPixiLiveSpecialCommit(t: LmLiveTailTarget, op: LmLiveSuffixPicture): boolean;
    _lmPixiSuffixRing(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, ring: LmMbRing, mirror?: boolean): boolean;
    _lmPixiSuffixMark(cell: LmCell, style: CanvasRenderingContext2D, kind: 'badge' | 'indicator', img: LmFxPicture, x: number, y: number, w: number, h: number): boolean;
    _lmPixiSuffixLabel(cell: LmCell, style: CanvasRenderingContext2D, kind: 'nick' | 'mass' | 'merge' | 'chat', img: LmFxPicture, x: number, y: number, w: number, h: number, mirror?: boolean): boolean;
    _lmPixiSlotAdd(c: LmCell): void; _lmPixiSlotsSync(P: LmPixiCellState): void;
    _lmPxStride: Record<LmPixiFxKind, number>;
    _lmPixiFxMesh(P: LmPixiFxBatchState, kind: LmPixiFxKind, depth: boolean, programOverride?: LmPixiWorldProgram, discOverride?: LmGhostUniformGroup): LmPixiFxBatch;
    _lmPixiFxBatch(Ly: LmPixiFxBatchLayer, kind: LmPixiFxKind): LmPixiFxBatch;
    _lmPixiFxView(P: LmPixiFxBatchState): void;
    _lmPixiFxUsage(b: LmPixiFxBatch, frame: number, n: number): void;
    _lmPixiFxTrim(b: LmPixiFxBatch, frame: number): void;
    _lmPixiFxSubmit(b: LmPixiFxBatch): void;
    _lmPxOff?: Map<string, number[]>;
    /* the font revision (window._lmFontRev) the offsets of _lmPxOff were measured with */
    _lmPxOffRev?: number;
    _lmPixiTextOff(t: string, font: string, align: CanvasTextAlign, base: CanvasTextBaseline): number[] | null;
    _lmPixiFxClose(): void; _lmPixiMbRings(): void;
    _lmPixiTextBuild(P: LmPixiTextState): void;
    _lmPixiTextReset(): void;
    _lmPixiTextMesh(P: LmPixiTextState, depth: boolean, ownSrc?: LmPixiSource): LmPixiTextRun;
    drawPixiTextPass(cellsArray: ArrayLike<LmCell | null | undefined>, ord?: boolean): boolean;
    _lmPxArena(P: LmPixiTextState, name: string, stride: number, attrs: Record<string, [number, LmPixiWorldFormat]>, quad: [string, LmPixiWorldBuffer<Float32Array>], buf?: LmPixiWorldBuffer<Float32Array>, data?: Float32Array): LmPixiTextArena;
    _lmPxRun(A: LmPixiTextArena, shader: LmPixiTextShader, state: LmPixiTextDrawState): LmPixiTextBaseRun;
    _lmPxRun<A extends LmPixiTextArena | LmPixiIndexedArena>(A: A, shader: LmPixiCellShader, state: LmPixiTextDrawState): LmPixiCellRun<A>;
    _lmPxArenaPut(A: LmPixiTextArena, data: Float32Array, from: number, n: number): number;
    _lmPxRestart(P: LmPixiState, container: LmPixiWorldContainer): void;
    _lmPxAdd(container: LmPixiWorldContainer, child: LmPixiWorldNode): void;
    _lmPxOrdOn: boolean; _lmPxFlip?: boolean;
    _lmPxO?: LmPixiOrderedState | null;
    _lmPxBoxPut(b: Float64Array, k: number, u: number[] | Float64Array, x0: number, y0: number, x1: number, y1: number): Float64Array;
    _lmPixiOrdBefore(): void;
    _lmPixiOrdPass(cells: ArrayLike<LmCell | null | undefined>): void;
    _lmPixiTextReady(): boolean;
    /* mips: the mip levels of each layer (none or 1: the base level only) */
    _lmPixiTexArray(w: number, h: number, n: number, mips?: number): { src: LmPixiSource, tex: WebGLTexture | null };
    /* the context of the skin texture arrays: gl, or the PixiJS renderer's */
    _lmSkinGl(peek?: boolean): WebGL2RenderingContext | null;
    /* the PixiJS sources of glSkinArray / glSkinArray2 (PixiJS) */
    _lmSkinSrc: (LmPixiSource | null)[] | null | undefined;
    _lmPixiTextSeg(n: number, alpha?: number): void;
    _lmPixiTextMiss: boolean;
    drawPixiGrid(): boolean;
    drawPixiFood(list: ArrayLike<LmCell | null | undefined> | null): boolean;
    /* render-pixi-fx.js: the stand-in 2D context of layer k (0 background, 1 map, 2 helpers, 3 under
     * the cells, 4 over them) for this frame, null when PixiJS does not draw (the caller draws in
     * Canvas2D); it takes the Canvas2D calls the routed callers make */
    _lmPixiCtxFor(k: number): LmPixiCtx2D | null;
    /* this[name](a, b) with this.ctx the stand-in of layer k; false: not drawn (no stand-in) */
    _lmPixiWith(k: number, name: string, a?: unknown, b?: unknown): boolean;
    /* O1 (#74 PX-12D): paint(ctx) as one feature when ctx is a stand-in (none of it kept and the
     * whole feature painted by Canvas2D when one of its draws missed); false: the caller draws */
    _lmPixiFeature(ctx: unknown, paint: (c: CanvasRenderingContext2D) => void): boolean;
    _lmPixiFeatureOut(c: LmFxRuntimeContext, paint: (x: CanvasRenderingContext2D) => void): void;
    _lmPixiRgba(c: unknown): number[] | null;
    _lmPxRgbaC?: Map<string, number[] | null>;
    _lmPxRgbaX?: CanvasRenderingContext2D | null;
    _lmPxDiscs?: WeakMap<LmFxPicture, LmFxDiscEntry>;
    _lmPixiDiscImg(img: LmFxPicture): LmMarkSource | null;
    _lmPixiPolyImg(img: LmFxPicture, poly: number[], x0: number, y0: number, ww: number, hh: number): LmMarkSource | null;
    _lmPxPolys?: HTMLCanvasElement[]; _lmPxPolyF?: number; _lmPxPolyN?: number;
    _lmPixiInstallAdapters(LP: LmFxAdapterContext): void;
    _lmPixiFxSprite(Ly: LmFxPictureLayer, img: LmFxPicture, tile: boolean, frameVersion?: LmFxFrameVersion): LmFxSprite | null;
    _lmPixiBigTexSweep(P: LmPixiState): void;
    _lmPixiLargeSpecialBytes(name: string, img: LmFxPicture): number;
    _lmPixiLargeSpecialReserve(Ly: LmFxPictureLayer, img: LmFxPicture, name: LmLargeSpecialName): LmFxSprite | null;
    _lmPixiLargeSpecialName(name: string): LmLargeSpecialName | undefined;
    _lmPixiRemovedReserve(Ly: LmFxPictureLayer, img: LmFxPicture, frameVersion?: LmFxFrameVersion, largeSpecial?: LmLargeSpecialName): LmFxSprite | null;
    _lmPixiRemovedRawRevision(img: LmFxPicture): LmFxFrameVersion | undefined;
    _lmPixiRemovedVideoFrame(url: string, video: LmFxVideo): LmFxFrameVersion | null;
    _lmPixiRemovedHue(value: string): LmFxFilter[] | null;
    _lmPixiRemovedMatrix(replay: boolean, key: string, mx: ArrayLike<number>): LmFxFilter[] | null;
    _lmPixiRemovedGlowOwner(): LmFxGlow | null;
    _lmPixiRemovedGlowPass(program: LmFxProgram, axis: number[], rgba: number[], res: number | 'inherit', pad: number, kernel: number[], antialias: 'inherit' | 'off' | 'on'): LmFxGlowPass;
    _lmPixiRemovedGlowFilters(color: number[], dpr: number): LmFxFilter[] | null;
    _lmPixiPolygonShadowPlan(kind: LmPolygonShadowKind, spec: LmRemovedShadowSpec | null, minR: number, maxR: number, width: number, px: number, dpr: number, ydpr: number, miter: number, usedSlots: number, usedPixels: number, usedEffects: number): LmPolygonShadowPlan | null;
    _lmPixiRemovedVirusShadowPair(body: LmRemovedShadowSpec | null, stroke: LmRemovedShadowSpec | null, jelly: boolean, spikes: boolean, minR: number, maxR: number, width: number, px: number, dpr: number, ydpr: number, miter: number, usedSlots: number, usedPixels: number, usedEffects: number): LmPolygonShadowPairPlan | null;
    _lmPixiPolygonShadowMark(P: LmPixiState): number;
    _lmPixiPolygonShadowRollback(P: LmPixiState, mark: number): void;
    _lmPixiShadowSlotReserve(): LmPolygonShadowSlot | null;
    _lmPixiPolygonShadowReserve(Ly: LmFxPictureLayer, plan: LmPolygonShadowPlan): LmPolygonShadowReserve | null;
    _lmPixiPolygonShadowDraw(reserve: LmPolygonShadowReserve, points: ArrayLike<number>, start: number, end: number, closed: boolean, left: number, top: number, scale: number, paintAlpha: number, width: number, join: CanvasLineJoin, cap: CanvasLineCap, miterLimit: number, canvasW: number, canvasH: number, Ly: LmFxDrawLayer): boolean;
    _lmPixiRemovedGlowReserve(Ly: LmFxPictureLayer, img: LmFxPicture, w: number, h: number, glow: number[], budget: LmFxEffectBudget, px: number, revision?: LmFxFrameVersion): LmFxPictureGlow | null;
    _lmPixiRemovedSpecial(Ly: LmFxPictureLayer, cell: LmCell, radius: number, px: number, budget: LmFxEffectBudget, glow: number[] | null, tint?: LmRemovedTint | null): Map<string, LmFxSpecialPicture> | null;
    _lmPixiRemovedGraphic(Ly: LmFxPictureLayer, stroke?: boolean): LmFxGraphic | null;
    _lmPixiRemovedFiltersFree(P: LmPixiState): void;
    _lmGlslSoftDisc(physicalDepth?: boolean): LmGlslPair;
    _lmGlslRemovedSphere(): LmGlslPair;
    _lmGlslVirusStar(): string;
    _lmGlslRemovedVirus(): LmGlslPair;
    _lm3dRemovedTurn(cell: LmCell): LmRoll3d | null;
    _lmPixiRemovedSphereReady(P: LmPixiCellState): LmRemovedSphereOwner | null;
    _lmPixiRemovedSphereReserve(P: LmPixiCellState, cell: LmCell, sp: LmFxSprite): LmRemovedSphereSlot | null;
    _lmPixiPollRemovedShader<T extends LmGlLinkSet & { polled: number }>(P: LmPixiCellState, S: T, onFail: () => void): T | null;
    _lmPixiRemovedVirusReady(P: LmPixiCellState): LmRemovedVirusOwner | null;
    _lmPixiRemovedVirusEligible(P: LmPixiCellState | null | undefined): boolean;
    _lmPixiRemovedVirusCan(P: LmPixiCellState, pendingCount: number, pixels: number, cost: number): boolean;
    _lmPixiRemovedVirusReserve(P: LmPixiCellState): LmRemovedVirusSlot | null;
    _lmPixiCanvasLine(fs: string): string;
    _lmGlslWaveAnnulus(): LmGlslPair;
    _lmGlslDangerRect(): LmGlslPair;
    _lmGlslErf(): string;
    _lmGlslBorderBlur(): string;
    _lmGlslBorderShadow(): LmGlslPair;
    _lmGlslBorderStrip(): LmGlslPair;
    _lmGlslAlphaBlur(clamped: boolean): string;
    _lmGlslGhostBlur(): LmGlslGhostPair;
    _lmPixiRemovedShadowSpec(px: number): LmRemovedShadowSpec | null;
    _lmRemovedShadowCost(spec: LmRemovedShadowSpec, minRadiusPx: number, outerPx: number, draws: number): number;
    _lmRemovedPaintRadiusBound(cell: LmCell, maxRadius: number, foodExtra: number): number;
    _lmPxCtxC?: LmFxContextCtor;
    _lmPixiCtxClass(): LmFxContextCtor;
    _lmPixiInstallPath(LP: LmFxPathContext): void;
    _lmPixiInstallDraw(LP: LmFxDrawContext): void;
    _lmPixiInstallGhost(LP: LmFxRuntimeContext): void;
    _lmPixiFxGroup(Ly: LmFxDrawLayer, a: number): LmPixiInitContainer;
    _lmPixiIdentityCtx(k: number): LmPixiCtx2D | null;
    _lmPixiWaveCtx(waves: ArrayLike<LmWave | null | undefined>, now: number): LmPixiCtx2D | null;
    _lmPixiBattleCtx(): LmPixiCtx2D | null;
    _lmPixiBorderCtx(x0: number, y0: number, x1: number, y1: number, color: string, lw: number): LmPixiCtx2D | null;
    _lmPixiRemovedCtx(list: ArrayLike<LmCell | null | undefined> | null | undefined): LmPixiCtx2D | null;
    _lmBorderStrips(x0: number, y0: number, x1: number, y1: number, p: number, out: Float64Array): number;
    _lmBorderPolyStrips(p: ArrayLike<number>, start: number, end: number, pad: number, segs: Float64Array, out: Float64Array): number;
    _lmPxArcs?: Map<string, HTMLCanvasElement>;
    _lmPxRing1?: Float32Array;
    _lmGhostRectTmp?: Float64Array;
    _lmGhostMaskRect(discs: ArrayLike<{ circ?: number[] | null }>, n: number, blur: number, out: Float64Array): boolean;
    _lmPixiArcText(orig: (ctx: CanvasRenderingContext2D, str: string, x: number, y: number, radius: number, angle: number, stroke: boolean) => void, ctx: CanvasRenderingContext2D | LmFxRuntimeContext | null | undefined, str: string, x: number, y: number, radius: number, angle: number, stroke: boolean): void;
    _lmGhostMaskEnsure(P: LmFxGhostState | LmPixiInitState): LmGhostGpuState | null;
    _lmPixiGhostCan(): boolean;
    _lmPixiGhostRaster(Ly: LmFxDrawLayer, rect: Float64Array, discs: ArrayLike<{ circ?: number[] | null }>, n: number, fillStyle: string, shadowColor: string, a: number, blur: number): boolean;
    _lmPixiGhostMaskQueue(Ly: LmFxDrawLayer, discs: ArrayLike<{ circ?: number[] | null }>, n: number, c: number[], sh: number[], a: number, blur: number, fillStyle: string, shadowColor: string): boolean;
    _lmPixiGhostMaskPresent?(P: LmPixiState | LmFxGhostState): void;
    _lmPixiGhosts(): boolean;
    /* the stand-in of the layer over the cells in screen space (CSS pixels; the caller restores it), null: none */
    _lmPixiScreen(): CanvasRenderingContext2D | null;
    drawPixiBubbles(players: ArrayLike<LmCell | null | undefined>, cursorX: number, cursorY: number, colorHex: string, alphaVal: number): boolean;
    drawPixiLines(players: ArrayLike<LmCell | null | undefined>, cursorX: number, cursorY: number, colorHex: string, alphaVal: number | null, lineWidth: number | null): boolean;
    _lmPixiRingOne(cell: LmCell): void;
    /* render-pixi-world.ts: grid, food, helper rings and land meshes */
    _lmPixiGridGroup(P: LmPixiWorldState): void;
    _lmPixiGridPlace(P: LmPixiWorldState, rt: boolean): void;
    _lmPixiGridDraw(P: LmPixiWorldState): void;
    _lmPixiRingRtAt: number;
    _lmPixiGridRtPx: number;
    _lmPixiRingPad(R: ReturnType<DrawRender['_lmGlslHelperRings']>): ReturnType<DrawRender['_lmGlslHelperRings']> | null;
    _lmPixiWorldBuild(P: LmPixiWorldState): void;
    _lmPixiLandBuild(P: LmPixiWorldState): void;
    _lmPixiViewU(G: LmPixiWorldUniformGroup<LmPixiWorldView>): void;
    _lmPixiRingN: number;
    _lmPixiRingAnn(): LmPixiWorldBuffer<Float32Array>;
    _lmPixiRingSeg(P: LmPixiWorldState): LmPixiWorldRingBatch;
    _lmPixiFoodGeom(X: LmPixiApi, quad: LmPixiWorldBuffer<Float32Array>, buf: LmPixiWorldBuffer<Float32Array>): LmPixiWorldGeometry;
    _lmPixiFoodMesh(P: LmPixiWorldState, k: number): LmPixiWorldFoodBatch;
    _lmPixiFoodRuns(P: LmPixiWorldState, Fd: LmPixiWorldFoodBatch, T: LmFoodFlatOk, fill: boolean): boolean;
    _lmPixiFoodRun(P: LmPixiWorldState, box: LmPixiWorldContainer): LmPixiWorldFoodRun;
    _lmPixiLandReady(): boolean;
    _lmPixiLandFlush(): boolean;
    _lmPixiElFood(n: number): boolean;
    GLW_IDS: string[];
    _lmNoGL(why: number): boolean;
    /* virus: the virus glow shadow (none: a cell body) */
    _lmShadowSeen(virus?: boolean): boolean;
    _lmGlCount(why: number): void;
    /* The mark boxes of the overlay (_lmFxBoxes, 4 numbers each, n = numbers used): each of these
     * returns the new n, or -1 (_lmFxFail: the frame falls back to Canvas2D, why in _lmGlWhy).
     * teamSet / teamList: the teammate nicks, chatMap: nick -> chat line, spFx: special effects. */
    _lmCellFx(cell: LmCell, n: number, teamSet: Set<string> | null, teamList: string[] | null, chatMap: Map<string, unknown> | null, spFx: Record<string, string | null> | null, glMk?: boolean): number;
    _lmFxFail(why: number): number;
    _lmCellMerge(cell: LmCell, n: number): number;
    /* the GLW kind of the first box (of n) the rectangle meets, 0: none */
    _lmFxHit(n: number, x0: number, y0: number, x1: number, y1: number): number;
    _lmOutCellFx(cell: LmCell, n: number, teamSet: Set<string> | null, teamList: string[] | null, chatMap: Map<string, unknown> | null, spFx: Record<string, string | null> | null): number;
    _lmLabelsOnFg(cell: LmCell): boolean;
    _lmFgHeld(): boolean;
    _lmCellGlow(cell: LmCell, n: number, teamSet: Set<string> | null, teamList: string[] | null, chatMap: Map<string, unknown> | null, spFx: Record<string, string | null> | null, merge: boolean): number;
    _lmSpFxReach(raw: unknown): number;
    _lmSpFxGl(raw: string): boolean;
    /* out: the cell is outside the view */
    _lmCellFg(cell: LmCell, n: number, spFx: Record<string, string | null> | null, out: boolean): number;
    _lmFxPush(n: number, x0: number, y0: number, x1: number, y1: number, why: number): number;
    /* the GLW kind of the first mark box over the cell's body or labels, 0: none */
    _lmFxCovered(cell: LmCell, n: number): number;
    _lmFxBoxHit(k: number, x: number, y: number, rb: number, lw: number, lh: number): boolean;
    _lmFxGridMin: number;
    _lmFxIdxN: number;
    _lmFxGridSync(n: number): LmFxGrid;
    /* half width / height of the cell's WebGL (_lmLabelExt) / Canvas2D (_lmLabelExt2D) labels in _lmExtW / _lmExtH */
    _lmLabelExt(cell: LmCell): void;
    _lmLabelExt2D(cell: LmCell): void;
    _lmLabelMask?(cell: LmCell, size: number): number;
    /* nick width / font size in the WebGL nick font, -1: no text canvas */
    _lmNickEm(cell: LmCell): number;
    _lmMassEm(): number;
    _lmEmCheck(): void;
    /* the overlay context set to the transform of style (a cell's context), null: none / the same */
    _lmFgFor(style: CanvasRenderingContext2D): CanvasRenderingContext2D | null;
    _lmFitOverlay(): void;
    resizeCanvas(): void;
    /* assigned only */
    _glFbArrowActive: boolean | number | undefined;
    /* counts canUseWebGLScene calls (attempt identity): a cell's _lm*Ok / _lm*At marks of this
     * attempt equal it. Not an age: a frame may ask the gate more than once (ordinary -> ordered) */
    _glSkinFrame: number;
    /* counts rendered frames (_lmGlFrameStart, once per frame, never reset): the age of skin jobs,
     * skin layers, effect textures, arc rasters and merge boxes (#253 A4-R02) */
    _lmGlAge: number;
    _lmEmFam: string;
    _lmEmFont: string;
    _lmEmFrame: number;
    _lmEmFs: string;
    /* the font revision (window._lmFontRev) of the measured widths */
    _lmEmFontRev: number;
    _lmEmGen: number;
    _lmEmMFam: string;
    _lmEmMWt: string | number;
    _lmEmWt: string | number;
    _lmExtH: number;
    _lmExtW: number;
    _lmFgFxN: number;
    _lmFxBoxes: Float64Array;
    _lmFxGrid: LmFxGrid;
    _lmFxKinds: Uint8Array;
    _lmFxMaxX: number;
    _lmFxMaxY: number;
    _lmFxMinX: number;
    _lmFxMinY: number;
    _lmGlFallback: string;
    _lmGlFgPass: boolean;
    _lmGlStMain: LmGlState | null;
    _lmGlWhy: number;
    _lmGlWhyN: Uint32Array;
    _lmMassEmFont: string;
    _lmMassEmFor: string;
    _lmMassEmGen: number;
    _lmMassEmW: number;
    _lmOverlayDirty: boolean;
    _lmRingFg: boolean;
    _lmShColA0: boolean;
    _lmShColK: unknown;
    backgroundCanvas: HTMLCanvasElement;
    backgroundCtx: CanvasRenderingContext2D | null;
    dpr: number;
    /* ---- render-pixi-gl.js (shader linking), render-pixi-glsl.js (the GLSL of the PixiJS meshes),
     * render-pixi-skin-gpu.js (the skin texture arrays and their uploads), render-pixi-world.js (the grid) ---- */
    _lmGlLinkProgram: LmGlLinkProgram;
    _lmGlslPhysicalWall(): LmGlslPair;
    _lmGlslCell(sphere?: boolean, physicalDepth?: boolean): LmGlslPair;
    /* #222: the GLSL functions of the sphere variants */
    _lmGlsl3d(): string;
    /* #252 3D-02: the volumetric virus surface of the body and jelly fill sphere variants */
    _lmGlsl3dVirus(physicalDepth?: boolean): string;
    /* the skin layer of a node (sourceNode: the node, or its URL with keyNode the node), -1: not
     * (yet) uploaded; own: a skin of one of our players (uploaded first) */
    uploadSkinTexture(sourceNode: LmSkinNode | string, keyNode?: LmSkinNode | null, own?: boolean): number;
    /* node at size x size: itself, or drawn on the scratch canvas */
    _lmSkinSized(node: LmSkinNode, size: number): LmSkinNode;
    _lmSkinBmpMax: number;
    _lmSkinQueueBytesMax: number;
    _lmSkinDecodeMs: number;
    _lmSkinQueueRoom(own?: boolean, video?: boolean): boolean;
    _lmSkinRetireJobs(): void;
    /* generation of gl: one up on every context loss and restore */
    _lmGlGen: number;
    /* true: queued (or waiting for room); false: upload it now */
    _lmQueueSkinUpload(node: LmSkinNode, key: string | null, own?: boolean): boolean;
    _lmDropSkinJob(job: LmSkinJob): void;
    /* a static job's pending identity only (no bytes, decode count or bitmap) */
    _lmUnlinkSkinJob(job: LmSkinJob): void;
    /* a static job of the current context that is still the pending job of its node */
    _lmStaticSkinJobCurrent(job: LmSkinJob): boolean;
    _lmSkinStale(job: LmSkinJob): boolean;
    _lmSkinPurge(q: LmSkinJob[], all?: boolean): void;
    _lmScheduleSkinUploads(): void;
    _lmUploadSkinJob(job: LmSkinJob, bmp: ImageBitmap | null): void;
    /* the Graphics quality's skin canvas size (512 / graphics), 512 when it cannot be read */
    _lmSkinPlanDepth(): number;
    /* the skin arrays' layer size and layer count on this device (lmSkinArrayBudget) */
    _lmSkinArrayPlan(gl: WebGL2RenderingContext | null, depth: number): { size: number; layers: number };
    /* the Graphics quality changed the skin arrays' size since they were made */
    _lmSkinPlanStale(): boolean;
    /* the skin canvas size the arrays were made for */
    _lmSkinPlanAt: number;
    /* #214: a phone or tablet for the skin budget (LM_IS_MOBILE or the boot's isMobile), and the
     * value the arrays were made for */
    _lmSkinPlanMobile(): boolean;
    _lmSkinPlanMob?: boolean;
    _lmGlSkinArrayMake(gl: WebGL2RenderingContext): void;
    _lmGlSkinRelease(): void;
    /* the local hour at now (Date.now()) */
    _lmFrameHours(now: number): number;
    _lmGlFrameStart(now: number): void;
    initWebGLSkinPut(gl: WebGL2RenderingContext, createAndLinkProgram: LmGlLinkProgram): void;
    /* src into the layer on the GPU (copy: src is a CPU canvas), false: not done */
    _lmSkinGpuPut(src: LmSkinNode, layer: number, copy: boolean): boolean;
    /* the mip levels of a skin layer made again from its base level (after every write of it) */
    _lmSkinMips(layer: number): void;
    /* #214: the first skins of arr read back once; false: the array keeps no pictures */
    _lmSkinVerify(gl: WebGL2RenderingContext, arr: LmSkinArray, layer: number, src: LmSkinNode, viaPut: boolean): boolean;
    _lmSkinPublishJob(node: LmSkinNode, keys: string[], layer: number): void;
    _lmSkinVerifyFree(): void;
    _lmSkinVerifyPoll(): boolean;
    /* #268: arr sampled from its base level from now on (its mip levels could not be proven) */
    _lmSkinMipsOff(gl: WebGL2RenderingContext, arr: LmSkinArray): void;
    _lmSkinSrcTexels(src: LmSkinNode, at: number, n: number): Uint8ClampedArray | null;
    _lmSkinTexelsOpaque(px: ArrayLike<number>): boolean;
    _lmSkinTexelsSame(got: ArrayLike<number>, want: ArrayLike<number>): boolean;
    /* #214: the _lmGlGen whose skin array kept no pictures (no array is made again in it) */
    _lmSkinGpuNo?: number;
    _lmSkinLayers(): LmSkinLayers;
    /* the layer the next upload may write, -1: none (peek: only whether there is one, no second array made) */
    _lmSkinLayerFree(peek?: boolean): number;
    _lmSkinBankAdd(): boolean;
    /* whether the second skin array can be made now */
    _lmSkinBankCan(): boolean;
    /* the texture array that holds layer l, null: no valid layer or no array for it */
    _lmSkinArrayOf(l: number): LmSkinArray | null;
    /* after a skin write: same context generation, skin arrays and live context (else nothing is published) */
    _lmSkinPutSame(gl: WebGL2RenderingContext, gen: number, base: LmSkinArray | null, dst: LmSkinArray, layer: number): boolean;
    _lmSkinLayerUsed(layer: number): void;
    /* the skin layer of the Dying Light virus picture, -1: none */
    _lmDlVirusLayer(): number;
    _lmSkinLayerStore(layer: number, node: LmSkinNode | HTMLVideoElement, keys: string[]): void;
    _lmSkinLayerKey(layer: number, key: string): void;
    _lmSkinLayerOwned(layer: number, node: object, key: string): boolean;
    _lmPixiVideoCan(): boolean;
    _lmVideoCrop(w: number, h: number, cover: boolean, out: Float64Array): boolean;
    _lmPixiVideoQuality(v: HTMLVideoElement): number | null;
    _lmPixiVideoSized(P: LmPixiState, v: HTMLVideoElement, cover: boolean): LmSkinCanvas | null;
    _lmPixiVideoLayer(url: string, cell: LmCell, forJelly?: boolean): number;
    _lmVideoJobCurrent(j: LmSkinJob): boolean;
    _lmUploadVideoJob(j: LmSkinJob): void;
    _lmSkinUpPick?: (q: LmSkinJob[], now: number, seenMs: number) => number;
    /* #214: the video jobs only, while the static uploads wait for a fence (_lmSkinQuietWait) */
    _lmSkinUpVideo?: (j: LmSkinJob) => boolean;
    _lmSkinUpPickVideo?: (q: LmSkinJob[], now: number, seenMs: number) => number;
    /* [r, g, b, 1] in 0..1 (fallbackHex, else white, when colorHex is no colour) */
    parseWebGLOverlayColor(colorHex: unknown, fallbackHex?: unknown): number[];
    /* 0xRRGGBB, -1: no colour */
    _lmGlColorInt(c: unknown): number;
    drawPixiGridShader(): boolean;
    /* the grid uniforms of this frame, null without a usable view */
    _lmGridUniforms(): LmGridUniforms | null;
    _lmGridU: LmGridUniforms | undefined;
    clearWebGLGrid(): void;
    /* assigned only */
    _frameHours: number;
    _frameHoursAt: number;
    _frameHoursNext: number;
    _glSkinLayers: LmSkinLayers | null;
    _lmBareHexInt: Map<string, number>;
    _lmGridGlClear: boolean;
    _lmSkinBankNo: boolean;
    _lmSkinBmpN: number;
    /** per GL generation: decodes running, their bytes, and when the last one started or settled (Date.now) */
    _lmSkinGenBmp?: Record<number, { n: number; bytes: number; at: number }> | undefined;
    _lmSkinCpuFbFrame?: number;
    _lmSkinCpuFbN?: number;
    _lmSkinCpuScratch: LmSkinCanvas | null;
    _lmSkinGpuScratch: LmSkinCanvas | null;
    /* queued skin jobs by node and by key */
    _lmSkinPend: { nodes: WeakMap<object, LmSkinJob>; keys: Record<string, LmSkinJob> };
    _lmSkinPut: { prog: WebGLProgram; vao: WebGLVertexArrayObject | null; fb: WebGLFramebuffer | null; src: WebGLTexture | null; lut: WebGLTexture | null; maxTex?: number } | null;
    _lmSkinQBytes: number;
    _lmSkinRaf: number;
    _lmSkinReady: LmSkinJob[];
    _lmSkinScratch: HTMLCanvasElement | null;
    _lmSkinUpRun: (job: LmSkinJob) => void;
    _lmSkinUpTick: (stamp: number) => void;
    _lmSkinLane: { starved: boolean; lastVideo?: boolean };
    _lmSkinJobMs: number;
    /* #214: the static skin uploads wait for this fence while a skin array is not trusted (_lmSkinQuietWait) */
    _lmSkinQuiet?: { gl: WebGL2RenderingContext; gen: number; sync: WebGLSync; at: number } | null;
    _lmSkinPendVerify?: { gl: WebGL2RenderingContext; gen: number; base: LmSkinArray; dst: LmSkinArray; layer: number; src: LmSkinNode; viaPut: boolean; node: LmSkinNode; keys: string[]; sync: WebGLSync; at: number } | null;
    _lmSkinQuietMs: number;
    _lmSkinQuietWait(q: LmSkinJob[]): boolean;
    _lmSkinQuietFree(): void;
    /* the canvas every WebGL label / mark is drawn on before its upload */
    _textCanvas: HTMLCanvasElement;
    _textCtx: CanvasRenderingContext2D | null;
    glCanvas: HTMLCanvasElement | null;
    glCellInstanceData: Float32Array;
    glCellMaxInstances: number;
    glSkinArray: LmSkinArray | null;
    glSkinArray2: LmSkinArray | null;
    /* skin URL / key -> layer (-1: failed) */
    glSkinMap: Record<string, number>;
    glSkinMaxLayers: number;
    glSkinNodeMap: WeakMap<object, number>;
    glSkinTexSize: number;
    /* the mip levels of each skin layer (10: 512 down to 1; 1 or unset: base level only) */
    glSkinMipLevels: number;
    glTextCache: Map<string, LmTextEntry>;
    glTextCacheMaxSize: number;
    /* ---- render-pixi-cell-pack.js: the cell packers of the PixiJS meshes (fixed circles and jelly bodies) ---- */
    /* world units to keep off-screen cells for while the Expanding Land deformation is visible */
    _lmDeformCullPad(): number;
    _lmJellyInView(cell: LmCell, pad: number): boolean;
    ensureWebGLJellyCapacity(needFill: number, needStroke: number, needDraws: number, needFillIdx: number, needStrokeIdx: number, observe?: boolean): boolean;
    _lmJellyCapacityTarget(cap: number, need: number, floor: number, slot: number, observe: boolean): number;
    _lmJellyCapacityWindows?: ({ cap: number; first: number; last: number; peak: number } | undefined)[] | undefined;
    /* the perimeter of a jelly body packed: cell._lmJp while it matches cell.points (Cell.jellySync),
     * else the points copied into _lmJellyScratchXY; read only, the count is cell.points.length */
    _lmJellyPacked(cell: LmCell): LmJellyPacked;
    /* one jelly body's fill vertices (points: _lmJellyPacked); the centre vertex written */
    _lmJellyWriteFill(cell: LmCell, points: LmJellyPacked, textureRadius: number, rgb: ArrayLike<number>, alpha: number, skinLayer: number, skinAlpha: number, z: number): number;
    /* the index ranges of the jelly draws from .. to - 1 */
    _lmJellyBuildIndices(from: number, to: number, reuse?: LmJellyIndexRange): LmJellyIndexRange;
    _lmAbortCellBatch(cellsArray: ArrayLike<LmCell | null | undefined>, prefix?: number): number;
    /* #256 RP-01: the GPU bodies the last successful pack accepted, in the order of its cell array
     * (_lmGpuLSrc) and frame (_lmGpuLAt: _glSkinFrame); _lmGpuLN of them are valid */
    _lmGpuL?: LmCell[] | undefined;
    _lmGpuLN?: number | undefined;
    _lmGpuLSrc?: ArrayLike<LmCell | null | undefined> | null | undefined;
    _lmGpuLAt?: number | undefined;
    /* #256 RP-02: the cells the jelly pack's count accepted and their indices in its cell array (the
     * writer walks these; reused arrays) */
    _lmJCandC?: LmCell[] | undefined;
    _lmJCandI?: number[] | undefined;
    _lmGpuListOpen(): LmCell[];
    _lmGpuListClose(src: ArrayLike<LmCell | null | undefined>, n: number): void;
    _lmGpuListDrop(): void;
    /* #256 PERF256-R02: empties the jelly count's candidates (_lmJCandC/_lmJCandI, the arrays kept) */
    _lmJCandDrop(): void;
    /* the accepted bodies of cells in this frame, or null (walk cells) */
    _lmGpuListFor(cells: ArrayLike<LmCell | null | undefined>): LmCell[] | null;
    /* the GLSL of the jelly fill and band programs (shared with the PixiJS jelly meshes) */
    _lmGlslJelly(sphere?: boolean, physicalDepth?: boolean): { fillVs: string, fillFs: string, strokeVs: string, strokeFs: string };
    /* the vertex / index writer of the jelly batch: 1, 0 (no body), -1 (Canvas2D) */
    _lmJellyPack(cellsArray: ArrayLike<LmCell | null | undefined>): number;
    _lmJellyU: LmJellyFrame | undefined;
    /* a stroke band (points: _lmJellyPacked; toFill: into the fill buffer): 1 when a band was written, 0 when n < 3 (normalsReady: reuse glJellyNormX/Y of the previous band of the same cell and points) */
    writeWebGLJellyStrokeBand(cell: LmCell, points: LmJellyPacked, innerOffset: number, outerOffset: number, r: number, g: number, b: number, innerA: number, outerA: number, z: number, toFill?: boolean, normalsReady?: boolean, lit?: number): number;
    _isDuplicateWebGLSpectatorCell(cell: LmCell | null | undefined): boolean;
    /* the skin of a jelly cell (one reused result object) */
    _resolveWebGLJellySkin(cell: LmCell, isParty: boolean, skinArrayAtStart: LmSkinArray | null): LmJellySkinResult;
    /* the frame of skin url a cell draws now (#74 PX-SKIN-VARIANT-DEMAND 2), the one lookup of both
     * packers and getCachedSkin: its cache and GPU key ('url' or 'url_cached3'); _lmSkinFrameNode: its
     * picture (null: none ready); app: the application of cache (told what the frame needs) */
    _lmSkinFrame(url: string, cache: LmSkinCache, app: LmApplication | null, keys?: { c3: string; c: string }): string;
    _lmSkinFrameNode: LmSkinPic | null;
    /* the switch fade of the frame _lmSkinFrame chose (1 except a 2-frame sheet during its 400 ms switch) */
    _lmSkinFrameFade: number;
    /* the 2-frame sheet clock (renderFrame, once per frame): sets _skinHalf, _skinFade and _skinWant2 */
    _lmSkinSheetClock(now: number): void;
    /* the GPU layer of a skin frame: mapped, uploaded (-1 until up) or, for a skin canvas made again,
     * the new one uploaded on its own while the old layer is drawn */
    _lmSkinLayerOf(key: string, node: LmSkinPic | null, own: boolean): number;
    _lmSkinFades(cell: LmCell): boolean;
    /* the eat pulse scale of a body (1 when none; viruses do not pulse; clears an expired pulse) */
    _lmEatPulseK(cell: LmCell, now: number): number;
    /* [fill, stroke] colours of a virus (one reused array) */
    _lmGlVirus(cell: LmCell): string[];
    /* the instance writer of the fixed-circle batch: the count, -1 when the frame goes to Canvas2D */
    _lmCellPack(cellsArray: ArrayLike<LmCell | null | undefined>, data: Float32Array, max: number, noSkins: boolean): number;
    _lmCellU: LmCellUniforms | undefined;
    /* the last _lmCellPack aborted for a skin the backend cannot draw */
    _lmPackNoSkin: boolean;
    /* assigned only */
    _glJellyIdxCells: number;
    _glJellyOffX: number;
    _glJellyOffY: number;
    _glJellyStrokeVertexCount: number;
    _glJellyVertexCount: number;
    _lmJellySkinRes: LmJellySkinResult;
    _lmVirusHex: string[];
    /* #253 A4-D02: the look of one pack (_lmPackLook), kept between packs */
    _lmPackLk?: LmPackLook;
    _lmPackLook(): LmPackLook;
    _lmJellyScratchXY: Float64Array;
    _lm3dJellyVirusXY?: Float64Array;
    _lm3dJellyPulseXY?: Float64Array;
    _lm3dJellyVirusContour(cell: LmCell, points: LmJellyPacked): Float64Array | null;
    _lm3dJellyPulse(cell: LmCell, points: LmJellyPacked, k: number): Float64Array;
    _lm3dJellyStretch(cell: LmCell, points: LmJellyPacked, st: LmRoll3d): Float64Array;
    _lm3dJellyBeatK(cell: LmCell): number;
    /* the Simple fill ring disc of a jelly virus (#276 A2-GFX-02): its perimeter packed as _lmJellyPacked */
    _lmJellyDiscXY: Float64Array;
    glJellyDrawBands: Int32Array;
    glJellyDrawCapacity: number;
    glJellyDrawCounts: Int32Array;
    glJellyDrawRings: Int32Array;
    glJellyDrawStarts: Int32Array;
    glJellyDrawStrokeStarts: Int32Array;
    glJellyFillIdxStarts: Int32Array;
    glJellyIndexCapacity: number;
    glJellyIndexData: Uint32Array;
    glJellyNormX: Float32Array;
    glJellyNormY: Float32Array;
    glJellyStride: number;
    glJellyStrokeIdxStarts: Int32Array;
    glJellyStrokeIndexCapacity: number;
    glJellyStrokeIndexData: Uint32Array;
    glJellyStrokeStride: number;
    glJellyStrokeVertexCapacity: number;
    glJellyStrokeVertexData: Float32Array;
    glJellyVertexCapacity: number;
    glJellyVertexData: Float32Array;
    /* ---- render-frame.js: the camera (setView, setScale, getMultiboxFrame) and renderFrame ---- */
    /* frameAt: the frame's time (performance.now clock: the requestAnimationFrame timestamp, else
     * renderFrame's start, _lmFrameClock); absent: reads the clock */
    /* snap: the camera goes straight to this frame's target (the frame after a stall, frame-step.js) */
    setView(frameAt?: number, snap?: boolean): void;
    /* unitPlaying: a multibox unit plays (its own zoom rule) */
    getTargetScale(size: number, unitPlaying?: boolean): number;
    /* fit (0..1): zoom out to keep the multibox players on screen */
    setScale(size: number, fit: number, unitPlaying?: boolean): void;
    /* #116 B4 (developer mode, from setScale): a sudden valid zoom change goes to the Full Map fault ring
     * ('camera-jump'); _lmCamJ: its record of the frame before (on: an episode is noted) */
    _lmCamJumpNote(size: number, target: number, fit: number, prev: number): void;
    _lmCamJ?: { size: number; target: number; zoom: number; w: number; h: number; on: boolean } | null;
    /* the multibox camera, null: only the player you control */
    getMultiboxFrame(mainSize: number): LmMbCameraOut | null;
    /* the multibox frame when it owns the camera, with LM.viewX / Y moved onto it (setView, _lmResumeCam) */
    _lmCamFrame(mainSize: number): LmMbCameraOut | null;
    /* the largest valid camera scale (setScale's glide and getMultiboxFrame's fit, #253 ROOT-A09-06) */
    _lmScaleCap(): number;
    getZoom(): number;
    /* the screen cull of a cell (the Canvas2D cell pass, the GL jelly batch): this frame part, and
     * whether nothing of the cell reaches that screen */
    _lmCellCullFrame(): LmCellCull;
    _lmCellOffScreen(cell: LmCell, st: LmCellCull, rs?: number, mv?: number): boolean;
    _lmRemovedOffScreen(cell: LmCell, st: LmCellCull): boolean;
    /* #256 RP-05: _lmCellOffScreen(cell, st), an "off screen" answer kept for st's box (cell._lmOffAt) */
    _lmCellCulled(cell: LmCell, st: LmCellCull): boolean;
    /* #244: the cell's body (its circle) meets the viewport of this frame, no cull pad or margins
     * (checkVideosShown: a video skin drawn on screen) */
    _lmCellOnScreen(cell: LmCell): boolean;
    /* #244: a PixiJS video cell given a layer (layer >= 0) on screen as a candidate of this frame (one per
     * URL and nick, returns layer); the flush lets the ones the batch kept (_webglRendered) be heard
     * (checkVideosShown, PixiJS route) and empties the list; done false: the scene failed (_lmVidFrameBad) */
    _lmVidShownMark(cell: LmCell, url: string, layer: number): number;
    _lmVidShownFlush(ok: boolean, done?: boolean): void;
    /* #244 R244-11: an aborted pack attempt drops its candidates (keeps only cells still _webglRendered) */
    _lmVidCandDrop(): void;
    _lmVidCand?: { fid: number; cells: LmCell[]; urls: string[] };
    /* #244 R244-06: once per frame after its outcome, the registry's frame(): the frame's shows count only
     * as far as it was submitted (PixiJS) or shown by Canvas2D alone */
    _lmVidFrameDone(outcome: 'submitted' | 'canvas' | 'failed' | undefined): void;
    _lmVidFrameBad?: boolean;
    /* the reach of the labels of a cell whose nick was never laid out (world units), -1 without the text canvas */
    _lmCullNickReach(cell: LmCell): number;
    _lmCcSt?: LmCellCull;
    renderFrame(): false | void;
    /* renderFrame's phases, in its order (POSTR-FRAME-C; render-frame-layers.js: the shake, the
     * entrance, the layer and overlay CSS, the background canvas, the overlay prep, the pie and the
     * top overlay pass; render-frame.js the others). pxU / pxO: the PixiJS layer under / over the cells. */
    _lmFrameShake(): string;
    _lmFrameEntrance(): boolean;
    _lmFrameLayerCss(shake: string, entranceRunning: boolean): void;
    _lmFrameOverlayCss(entranceRunning: boolean, originX: number, originY: number): void;
    _lmFrameGrid(): boolean;
    _lmFrameBackground(): void;
    _lmFrameMapLines(materialHandled: boolean, pxU: LmPixiCtx2D | null): void;
    _lmFrameUnderCells(pxU: LmPixiCtx2D | null): void;
    _lmFrameRemoved(): void;
    _lmFrameCompact(): void;
    _lmFrameJelly(): void;
    _lmFrameCellScene(): boolean;
    _lmFrameFgPrep(sceneOK: boolean, pxO: LmPixiCtx2D | null): boolean;
    _lmFrameCells(sceneOK: boolean, fgOn: boolean, fxCtx: CanvasRenderingContext2D): void;
    _lmFrameOverCells(fxCtx: CanvasRenderingContext2D, pxO: LmPixiCtx2D | null): void;
    _lmFrameDebug(sceneOK: boolean): void;
    _lmFramePie(): boolean;
    _lmFrameTopOverlay(pieOnOverlay: boolean): void;
    _lmFrameOverlayOut(force?: boolean): void;
    /* the overlay's place over the world layers (_lmFrameOverlayCss): the entrance's turn and scale taken
     * back around (_lmOvX, _lmOvY), CSS pixels, while the death cinematic plays */
    _lmOvRot?: number;
    _lmOvScale?: number;
    _lmOvX?: number;
    _lmOvY?: number;
    /* the entrance's fade of what is under the overlay while it stays opaque (the death cinematic), 1 when none */
    _lmOvFade?: number;
    /* the frame's overlay left to PixiJS: drawn on #canvas by a present that fails (_lmPixiOverlayMissed) */
    _lmOvPend?: boolean;
    /* a Canvas2D fallback under the cells painted into the PixiJS stand-in layer k (render-frame.js) */
    _lmPxRasterIn(k: number, paint: (ctx: CanvasRenderingContext2D) => void, sc?: LmFxAdapterContext | null): boolean;
    _lmOuterTiming?: boolean;
    _lmFinishRenderTiming(startedAt?: number): void;
    /* the frame's motion time from the requestAnimationFrame timestamp: returns the camera's time
     * (performance.now clock) and sets _lmMoveAt (render-frame.js) */
    _lmFrameClock(rafTs: number, wallNow: number, perfNow: number): number;
    /* the cells' time of the last frame (epoch ms, never past that frame's Date.now()) */
    _lmMoveAt?: number;
    /* Date.now() - performance.now() as last taken, and the last timestamp used (_lmFrameClock) */
    _lmClockOff?: number;
    _lmClockTs?: number;
    /* nick -> its chat line (showChat) */
    /* nick -> its newest chat or command line of the last 15 s (application.chatHistory / commandHistory) */
    _chatLookup: Map<string, { time: number; [key: string]: unknown }>;
    _chatAnchors?: Map<string, LmCell | null>;
    _drawSettings: Record<string, unknown>;
    _elEntranceAlpha: number;
    _elEntranceRotation: number;
    _elEntranceScale: number;
    _elLayersReset: boolean;
    _frameSeconds: number;
    _jellyCellsScratch: LmCell[];
    /* the cell physics of the last frame (render-frame.js _lmFrameJelly: Liquid's start and end) */
    _lmPhysWas?: 'classic' | 'jelly' | 'liquid' | undefined;
    _jellyFrameId: number;
    /* the background layer needs a redraw: the renderer's own flag, which the Theme and settings owners
     * set as their request (app-menu, app-theme-apply, settings-io); render-frame-layers.js clears it */
    _lmBgDirty: boolean;
    markBgDirty(): void;
    resetStallWatch(): void;
    _lmStallRebase(_fl: { _lmBadPktN?: number | undefined; _lmIgnPktN?: number | undefined; _lmAbortedPktN?: number | undefined; _lmWuBadN?: number | undefined }): void;
    _lmCamUnit: number;
    /* #116 B3 (render-frame.js setScale): an invalid zoom episode is on (noted once in the fault ring) */
    _lmCamFault?: boolean;
    /* frames of 60 fps this frame took (the glide speed); 0: no time passed */
    _lmFrameF: number;
    _lmFrameGL: boolean;
    _lmGlLost: boolean;
    _lmGlSceneAt: number;
    _lmMbCam: LmMbCamera;
    _lmOverlayFxFrame: boolean;
    _lmOverlayFxShown: boolean;
    _lmPieOverlayShown: boolean;
    /* the teams pie of this GPU frame is PixiJS's own sprite, not on the overlay (_lmFrameTopOverlay, _lmPixiPie) */
    _lmPiePx?: boolean;
    /* performance.now time of the newest camera step (high-water); undefined before the first */
    _lmViewT?: number;
    /* the next setView snaps the camera onto its target (set by _lmResumeCam on a tab return) */
    _lmCamSnap?: boolean;
    _skinHalf: boolean;
    /* the 2-frame sheet switch fade (1 outside a switch) and whether the second frame is shown now or within 2 s */
    _skinFade: number;
    _skinWant2: boolean;
    _virusesRangeWasOn: boolean;
    renderStarted: number;
    /* ---- render-2d-overlays.js: the Canvas2D helpers and guides (rings, split guides, cursor
     * tracking, grid, backgrounds, viewports, sectors, borders, zone, food, pie, battle area,
     * ghost cells), the sprites made once (pellet, indicators) and drawRender.init ---- */
    drawHelpers(): void;
    drawPostCellOverlays(fxCtx: CanvasRenderingContext2D): void;
    /* owner: LM (or a multibox unit) whose split is predicted */
    markSplitPrediction(owner: LmConnection | LmMbUnit): void;
    drawSplitVectorGuide(ctx: CanvasRenderingContext2D, playerCells: LmCell[]): void;
    drawMergeProgressRings(ctx: CanvasRenderingContext2D, playerCells: LmCell[]): void;
    /* some multibox unit has more than one own cell (merge rings to draw) */
    _lmUnitSplit(): boolean;
    drawMiscRings(): void;
    drawLineSplitGuide(ctx: CanvasRenderingContext2D): void;
    drawRMB(): void;
    drawRings(ctx: CanvasRenderingContext2D): void;
    drawCustomNewGrid(grid: unknown): void;
    drawGrid(ctx: CanvasRenderingContext2D, width?: number, height?: number, scale?: number, camX?: number, camY?: number): void;
    drawCustomBackgrounds(ctx: CanvasRenderingContext2D, ...args: unknown[]): void;
    _lmDrawDlFog(ctx: CanvasRenderingContext2D, a: number): void;
    _lmDrawMidPic(ctx: CanvasRenderingContext2D, pic: LmBgPic, alpha: number): void;
    /* per connection (number): the box of its food in LM.foodMulti; list: the spect.js connections */
    _lmConnFoodBoxes(list: ArrayLike<LmMbUnit | null | undefined>): Record<string, LmViewBox>;
    drawViewPorts(ctx: CanvasRenderingContext2D): void;
    /* the server view of each connection (Show viewports, the minimap's connection views) */
    _lmEachView(emit: LmViewEmit): void;
    _lmViewTrim(g: LmViewGridEntry[], n: number): void;
    drawWaves(): void;
    drawLmPings(fxCtx: CanvasRenderingContext2D): void;
    drawFBTracking(ctx: CanvasRenderingContext2D, players: LmCell[], x: number, y: number): void;
    drawViewport: (ctx: CanvasRenderingContext2D, text: string, minX: number, maxY: number, maxX: number, minY: number, stroke: string, width: number) => void;
    pointInCircle: (x: number, y: number, cx: number, cy: number, radius: number) => boolean;
    drawRing: (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, alpha: number, color: string) => void;
    drawSectors(ctx: CanvasRenderingContext2D, mapOffset: boolean, x: number, y: number, minX: number, minY: number, maxX: number, maxY: number, stroke: string, color: string, width: number, type: boolean): void;
    /* (ctx, mapOffset, minX, minY, maxX, maxY, stroke, width) */
    _lmBorderGlowBlur(): number;
    _lmArena3dReady(): boolean;
    _lmArena3dDepth(width: number, span: number): number;
    _lmWorldProjection(pitch: number): LmWorldProjection | null;
    _lmArena3dBorder(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, color: string, width: number, round: boolean, projection?: LmWorldProjection): void;
    _lmArena3dRaisedWall(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, lip: number, depth: number, rgba: readonly number[], round: boolean, projection: LmWorldProjection): void;
    _lmArena3dContact(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, width: number, depth: number, round: boolean, alpha: number): void;
    _lmArena3dBevel(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, lip: number, depth: number, rgba: readonly number[], round: boolean, alpha: number): void;
    _lmArenaGlowC?: number[];
    _lmArena3dGlow(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, lip: number, depth: number, rgba: readonly number[], round: boolean, alpha: number): void;
    _lmArena3dWallInView(l: number, t: number, r: number, b: number, reach: number): boolean;
    _lmArena3dBand(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, inner: number, outer: number, round: boolean): void;
    _lmArena3dWear(ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, lip: number, depth: number, round: boolean, alpha: number): void;
    _lmArena3dDanger(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, l: number, t: number, r: number, b: number, color: string): void;
    drawMapBorders(ctx: CanvasRenderingContext2D, macros: boolean, text: number, x1: number, x0: number, y0: number, radius: string, canvas: number): void;
    drawVirusesRange(t: CanvasRenderingContext2D, e: LmCell[], i?: boolean): void;
    calMinMax(): void;
    /* Auto hide food by the mass of the player you control (both ways, 950..1000 gap) */
    _lmAutoHideFood(): void;
    drawFood(): void;
    /* reset: empties food after drawing it */
    drawCachedFood(ctx: CanvasRenderingContext2D, food: (LmCell | null | undefined)[] | null, scale: number, reset?: boolean): void;
    drawCircle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void;
    drawCircle2(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void;
    /* [cell] (one reused array) */
    _lmOneCell(cell: LmCell): (LmCell | null)[];
    /* biggestCell: the enemies' list, players: the own cells (null: that part not drawn) */
    drawSplitRange(ctx: CanvasRenderingContext2D, biggestCell: LmRingPoint[] | null, players: LmCell[] | null, currentBiggestCell: LmCell | boolean | null, reset?: boolean): void;
    drawDoubleSplitRange(ctx: CanvasRenderingContext2D, biggestCell: LmRingPoint[] | null, players: LmCell[] | null, currentBiggestCell: LmCell | boolean | null, reset?: boolean): void;
    drawBOppRings(ctx: CanvasRenderingContext2D, scale: number, ip: LmRingPoint[], biggerSte: LmRingPoint[], biggetCell: LmRingPoint[], smallerCell: LmRingPoint[], smallSte: LmRingPoint[], ap: LmRingPoint[], ss: LmRingPoint[], reset?: boolean): void;
    drawOppRings(ctx: CanvasRenderingContext2D, scale: number, ip: LmRingPoint[], biggerSte: LmRingPoint[], biggetCell: LmRingPoint[], smallerCell: LmRingPoint[], smallSte: LmRingPoint[], ap: LmRingPoint[], reset?: boolean): void;
    drawBCursorTracking(ctx: CanvasRenderingContext2D, players: LmCell[], cursorX: number, cursorY: number): void;
    _lmDrawGradBubble(ctx: CanvasRenderingContext2D, t: LmRingPoint, rad: number, color: string, alpha: number): void;
    /* the transparent end of a gradient of colour c ('rgba(r,g,b,0)'), null: c is no colour; cached per string */
    _lmClearStop(c: unknown): string | null;
    _lmClearStops?: Map<unknown, string | null>;
    drawCircles(ctx: CanvasRenderingContext2D, players: LmRingPoint[], scale: number, width: number, alpha: number, stroke: string, forceCanvas2D?: boolean, urgent?: boolean): boolean | void;
    drawBubbleCircles(ctx: CanvasRenderingContext2D, players: LmRingPoint[], scale: number, width: number, alpha: number, stroke: string): void;
    draw2Circles(ctx: CanvasRenderingContext2D, players: LmRingPoint[], scale: number, width: number, alpha: number, color: string): boolean;
    drawDashedCircle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, times: number, width: number, color: string): void;
    _lmPaintBodyColor(cell: LmCell): string;
    _lmPaintOppColor(cell: LmCell): string | null;
    _lmReplayFilterCss(): string;
    _lmTeammatesIndImage(): HTMLImageElement | null;
    drawTeammatesInd(ctx: LmDrawImageCtx, x: number, y: number, size: number, cell?: LmCell): void;
    drawPieChart(): void;
    drawBattleArea(ctx: CanvasRenderingContext2D): void;
    drawBattleAreaOnMinimap(ctx: CanvasRenderingContext2D, width: number, heigth: number, newWidth: number, offsetX: number, offsetY: number): void;
    drawDangerArea(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, minX: number, minY: number, maxX: number, maxY: number, color: string, aplha: number): void;
    drawSafeArea(ctx: CanvasRenderingContext2D, targetX: number, targetY: number, radius: number, width: number, color: string): void;
    drawTextAlongArc(ctx: CanvasRenderingContext2D, str: string, centerX: number, centerY: number, radius: number, angle: number, stroke: boolean): void;
    drawGhostCells(fallbackCtx?: CanvasRenderingContext2D): void;
    preDrawPellet(): void;
    preDrawCellsColors(color: string): void;
    preDrawIndicator(): void;
    preDrawSmileIndicator(): void;
    preDrawHeartIndicator(): void;
    /* one shown frame (submitted or Canvas) into the FPS window */
    countFps(): void;
    fpsShown(): number;
    /* the frame callback's work (rafTs: the time requestAnimationFrame passed) */
    render(rafTs?: number): void;
    /* the game loop's only requestAnimationFrame, one pending at a time, and its callback */
    _lmScheduleFrame(): void;
    _lmRafTick(ts: number): void;
    /* the FPS limit: is the frame of this requestAnimationFrame time due (D-01) */
    _lmFrameDue(ts: number): boolean;
    /* the camera at tab resume: the multibox frame when it owns the camera, else the main view (#146 LM-B43) */
    _lmResumeCam(): void;
    /* paints the registered Practice / Replay Studio overlays of a prepared frame */
    /* returns how many painters ran */
    _lmPaintFrameOverlays(): number;
    init(): void;
    /* assigned only */
    _cellsColoredKeys: string[];
    /* the commander pictures, each with the setting's URL it was made for (_src) */
    _lmConnBoxes: Record<string, LmViewBox>;
    _lmFoodGpuLast: boolean;
    _lmGhostCov: number[];
    _lmGhostCovR: number[];
    /* per labelled ghost: its list index, x, y and size */
    _lmGhostInfo: number[];
    _lmGhostMainCov: boolean;
    _lmGhostS: Int32Array;
    _lmGhostSlot: Int32Array;
    _lmOneCellList: (LmCell | null)[];
    _lmOwnCells: LmCell[];
    _lmLivingUnitCells(sp: LmMbUnit | null | undefined): LmCell[] | null;
    /* #257 FB-R02: a living Multibox unit's cells for the Facebook arrow (kept, filled again per frame) */
    _lmFbCells?: LmCell[];
    _lmRmbSentAt: number;
    _lmSplitDash: number[];
    _lmSplitPred: boolean;
    _lmUnitViewBox: number[];
    _lmViewGrid: LmViewGridEntry[];
    _lmViewRect: number[];
    _rainbowBatchCount: number;
    /* colour -> the pellets of that colour this frame */
    _rainbowBatches: Record<string, LmCell[]>;
    _rainbowUsed: string[];
    _staticGridPattern: CanvasPattern | null;
    _staticGridPatternColor: string | null;
    fontSize: number;
    ghostcellstext: string;
    heartIndicator: HTMLImageElement | null;
    nickScale: number;
    nickSize: number;
    smileIndicator: HTMLImageElement;
    /* written through drawRender.X: render() (render-2d-overlays.js) */
    _lmRafTs: number;
    /* a frame is asked for (the flag, not the handle) / render() runs (calls meanwhile are dropped) */
    _lmRafPending?: boolean;
    _lmRendering?: boolean;
    _lmRenderInitState?: 'starting' | 'scheduled' | 'failed';
    /* the FPS limit: the cap its deadline is for (0: off) and the next due time (null: start again) */
    _lmFpsCap?: number;
    _lmNextDrawAt?: number | null;
    /* the outcome of the last drawn frame (not written on held or skipped refreshes) */
    _lmFrameOutcome?: 'submitted' | 'canvas' | 'failed';
    /* per overlay painter (Practice, Replay): its failure was warned */
    _lmOverlayFail?: boolean[];
    /* the overlay painters of the frame: written by modules/practice.js and modules/replaystudio.js */
    _lmPracticeOverlayFrame?: (() => void) | null;
    _lmReplayOverlayFrame?: (() => void) | null;
    _lastRenderErrorLog: number;
    _lastRenderErrorMsg: string;
    _lmStallCount: number;
    /* ---- written by other files ---- */
    /* input/input-handlers.js: the left / right mouse button is down */
    LMB?: boolean;
    RMB?: boolean;
    /* world/ws-client.js: the stall / freeze reports were logged */
    _lmStallLogged?: number;
    _lmStallLastWorldAt?: number;
    _lmFreezeLogged?: number;
    _lmWorldWatchSince?: number;
    _lmWorldWatchSock?: WebSocket | null;
    _lmStallBaseWorldAt?: number;
    _lmStallBaseWatch?: number;
    _lmStallBaseBad?: number;
    _lmStallBaseIgn?: number;
    _lmStallBaseAbr?: number;
    _lmStallBaseWu?: number;
    /* #264 A2/A7: bounded stall cadence, exposure, and recovery duration */
    _lmStallLastGap?: number;
    _lmStallLastCompletedMs?: number;
    _lmStallRafPrev?: number;
    _lmStallRafGapMax?: number;
    _lmStallRafN?: number;
    _lmStallExposureMs?: number;
    _lmStallExposureLast?: number;
    _lmStallBaseSock?: WebSocket | null;
    _lmStallBaseSeq?: number;
    /* world/proto-account.js: the last pong round trip (ms), approximate, performance.now() of it */
    ping?: number;
    pingApprox?: boolean;
    pingAt?: number;
    /* #125 NET-04: the jitter of the main connection's last round trips (ms, null below two) and their count */
    pingJitter?: number | null;
    pingSamples?: number;
}

/* #253 A4-D02: the look of one cell or jelly pack (drawRender._lmPackLook): half the cell contour width (0: off),
 * the virus stroke width, spike size and ratio, glow size (0: Virus glow off), the unit quad's extra radius and the glow colour [r, g, b, 1] */
interface LmPackLook {
    contour: number;
    stroke: number;
    spikesSize: number;
    spikesRatio: number;
    glow: number;
    extraRadius: number;
    glowRGB: number[];
}

/* #252 immutable orthographic projection of canonical world coordinates. */
interface LmWorldProjectedPoint {x:number;y:number;depth:number}
interface LmWorldProjectedSphere {x:number;y:number;radius:number;groundY:number;depth:number}
interface LmWorldProjectedDisc {x:number;y:number;rx:number;ry:number}
interface LmWorldProjectionBounds {minX:number;minY:number;maxX:number;maxY:number}
interface LmWorldProjection {readonly cx:number;readonly cy:number;readonly scale:number;readonly width:number;readonly height:number;readonly cp:number;readonly sp:number;projectY(y:number,z:number):number;sphere(x:number,y:number,radius:number,out:LmWorldProjectedSphere):LmWorldProjectedSphere;sphereDepth(x:number,y:number,s:LmWorldProjectedSphere):number;boxDepth(x:number,y:number,l:number,t:number,r:number,b:number,minZ:number,maxZ:number):number;boxTriangles(l:number,t:number,r:number,b:number,minZ:number,maxZ:number):Float32Array;arenaTriangles(l:number,t:number,r:number,b:number,lip:number,thickness:number,height:number,round:boolean):Float32Array;depthInvSpan(minDepth:number,maxDepth:number):number;groundDisc(x:number,y:number,radius:number,out:LmWorldProjectedDisc):LmWorldProjectedDisc;groundBounds(minZ:number,maxZ:number,out:LmWorldProjectionBounds):LmWorldProjectionBounds;project(x:number,y:number,z:number,out:LmWorldProjectedPoint):LmWorldProjectedPoint;unproject(x:number,y:number,z:number,out:{x:number;y:number}):{x:number;y:number}}
